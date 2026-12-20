/**
 * Sync engine: mirrors the data repo into IndexedDB by blob SHA, writes through
 * an outbox with optimistic concurrency, and three-way merges on conflicts.
 */
import type { Db, FileRecord, ConflictRecord } from '../cache/db';
import { GitHubError, fromUtf8, utf8, type GitHubApi, type FileChange } from './client';
import { merge3 } from './merge';

export type SyncState = 'local' | 'synced' | 'syncing' | 'offline' | 'error' | 'auth' | 'paused';

export interface SyncStatus {
  state: SyncState;
  pending: number;
  conflicts: number;
  message?: string;
  /** epoch ms when a rate-limit pause ends */
  resumeAt?: number;
  lastSync?: number;
}

export interface Change {
  path: string;
  content: string | Uint8Array | null; // null = delete
}

const TEXT_EXT = /\.(cho|txt|md|crd|chopro)$/i;
export const isTextPath = (p: string) => TEXT_EXT.test(p);
export const isTracked = (p: string) => p.startsWith('songs/') || p.startsWith('setlists/');

type Listener = (s: SyncStatus, ev?: SyncEvent) => void;
export type SyncEvent = { type: 'merged'; path: string } | { type: 'changed'; paths: string[] } | { type: 'conflict'; path: string };

export class SyncEngine {
  status: SyncStatus = { state: 'local', pending: 0, conflicts: 0 };
  private listeners = new Set<Listener>();
  private running: Promise<void> | null = null;
  private pausedUntil = 0;

  constructor(
    private db: Db,
    private api: GitHubApi | null,
    private now: () => number = Date.now,
  ) {}

  setApi(api: GitHubApi | null) {
    this.api = api;
    this.pausedUntil = 0;
  }
  get connected() {
    return !!this.api;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.status);
    return () => this.listeners.delete(fn);
  }

  private emit(patch: Partial<SyncStatus>, ev?: SyncEvent) {
    this.status = { ...this.status, ...patch };
    this.listeners.forEach((l) => l(this.status, ev));
  }

  async refreshCounts() {
    const [pending, conflicts] = await Promise.all([this.db.count('outbox'), this.db.count('conflicts')]);
    this.emit({ pending, conflicts });
  }

  // ---- local reads/writes ---------------------------------------------------

  async list(): Promise<FileRecord[]> {
    return (await this.db.getAll('files')).filter((f) => !f.deleted);
  }

  async read(path: string): Promise<FileRecord | undefined> {
    const r = await this.db.get('files', path);
    return r && !r.deleted ? r : undefined;
  }

  /** Writes locally and queues for sync. All changes land as one commit. */
  async write(changes: Change[], message: string) {
    const tx = this.db.transaction(['files', 'outbox'], 'readwrite');
    const now = this.now();
    for (const c of changes) {
      const prev = await tx.objectStore('files').get(c.path);
      const rec: FileRecord = prev ?? { path: c.path, sha: null, base: null, dirty: true, updatedAt: now };
      rec.dirty = true;
      rec.updatedAt = now;
      if (c.content === null) {
        if (!prev || prev.sha === null) {
          await tx.objectStore('files').delete(c.path);
          await dropFromOutbox(tx.objectStore('outbox'), c.path);
          continue;
        }
        rec.deleted = true;
        delete rec.text;
        delete rec.bytes;
      } else {
        delete rec.deleted;
        if (typeof c.content === 'string') {
          rec.text = c.content;
          delete rec.bytes;
        } else {
          rec.bytes = c.content.buffer.slice(c.content.byteOffset, c.content.byteOffset + c.content.byteLength) as ArrayBuffer;
          delete rec.text;
        }
      }
      await tx.objectStore('files').put(rec);
    }
    // coalesce with a pending entry covering exactly the same paths
    const paths = changes.map((c) => c.path).sort();
    const entries = await tx.objectStore('outbox').getAll();
    const same = entries.find((e) => e.paths.length === paths.length && [...e.paths].sort().every((p, i) => p === paths[i]));
    if (!same) {
      const live = paths.filter(Boolean);
      // a no-op write (e.g. unsynced file created then deleted) leaves nothing to send
      const stillDirty: string[] = [];
      for (const p of live) {
        const r = await tx.objectStore('files').get(p);
        if (r?.dirty) stillDirty.push(p);
      }
      if (stillDirty.length) await tx.objectStore('outbox').add({ message, paths: stillDirty, createdAt: now });
    }
    await tx.done;
    await this.refreshCounts();
  }

  // ---- pull ----------------------------------------------------------------------

  async pull(): Promise<string[]> {
    if (!this.api) return [];
    const tree = (await this.api.getTree()).filter((e) => isTracked(e.path));
    const remote = new Map(tree.map((e) => [e.path, e.sha]));
    const changed: string[] = [];
    const files = await this.db.getAll('files');
    for (const rec of files) {
      if (remote.has(rec.path) || rec.sha === null) continue;
      // the file existed remotely at our last sync but is gone now
      if (!rec.dirty) {
        await this.db.delete('files', rec.path);
        changed.push(rec.path);
      } else if (rec.deleted) {
        await this.db.delete('files', rec.path);
        await this.dropOutboxPath(rec.path);
      } else await this.db.put('files', { ...rec, sha: null, base: null }); // local edit wins: re-create on push
    }
    for (const [path, sha] of remote) {
      const rec = await this.db.get('files', path);
      if (rec && rec.sha === sha) continue;
      const bytes = await this.api.getBlob(sha);
      await this.integrate(path, sha, bytes, rec);
      changed.push(path);
    }
    if (changed.length) this.emit({}, { type: 'changed', paths: changed });
    return changed;
  }

  private async integrate(path: string, sha: string, bytes: Uint8Array, rec?: FileRecord) {
    const text = isTextPath(path);
    const theirs = text ? fromUtf8(bytes) : '';
    if (!rec || !rec.dirty) {
      const fresh: FileRecord = { path, sha, base: text ? theirs : null, dirty: false, updatedAt: this.now() };
      if (text) fresh.text = theirs;
      else fresh.bytes = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      await this.db.put('files', fresh);
      return;
    }
    // local edits exist: reconcile
    if (rec.deleted) {
      // we deleted, they changed: keep theirs, drop our delete
      await this.db.put('files', { path, sha, base: theirs, text: theirs, dirty: false, updatedAt: this.now() });
      await this.dropOutboxPath(path);
      return;
    }
    if (!text) {
      await this.db.put('conflicts', {
        path,
        base: '',
        mine: '(binary file)',
        theirs: '(binary file)',
        theirsSha: sha,
        createdAt: this.now(),
      });
      this.emit({}, { type: 'conflict', path });
      return;
    }
    const mine = rec.text ?? '';
    if (mine === theirs) {
      await this.db.put('files', { ...rec, sha, base: theirs, dirty: false });
      await this.dropOutboxPath(path);
      return;
    }
    const res = merge3(rec.base ?? '', mine, theirs);
    if (res.clean && rec.base !== null) {
      await this.db.put('files', { ...rec, text: res.text, sha, base: theirs, dirty: true });
      this.emit({}, { type: 'merged', path });
    } else {
      const c: ConflictRecord = { path, base: rec.base ?? '', mine, theirs, theirsSha: sha, createdAt: this.now() };
      await this.db.put('conflicts', c);
      this.emit({}, { type: 'conflict', path });
    }
  }

  private async dropOutboxPath(path: string) {
    for (const e of await this.db.getAll('outbox')) {
      if (!e.paths.includes(path)) continue;
      const rest = e.paths.filter((p) => p !== path);
      if (rest.length) await this.db.put('outbox', { ...e, paths: rest });
      else await this.db.delete('outbox', e.id!);
    }
  }

  // ---- push ----------------------------------------------------------------------

  async flush(): Promise<void> {
    if (!this.api) return;
    const entries = (await this.db.getAll('outbox')).sort((a, b) => a.id! - b.id!);
    for (const entry of entries) {
      const conflicted = await Promise.all(entry.paths.map((p) => this.db.get('conflicts', p)));
      if (conflicted.some(Boolean)) continue;
      let attempt = 0;
      for (;;) {
        try {
          await this.pushEntry(entry.paths, entry.message);
          await this.db.delete('outbox', entry.id!);
          break;
        } catch (e) {
          if (e instanceof GitHubError && e.isConflict && attempt++ < 2) {
            await this.pull(); // reconcile with remote, then retry
            const left = await this.db.get('outbox', entry.id!);
            if (!left) break;
            if ((await Promise.all(entry.paths.map((p) => this.db.get('conflicts', p)))).some(Boolean)) break;
            continue;
          }
          throw e;
        }
      }
    }
  }

  private async pushEntry(paths: string[], message: string) {
    const recs = (await Promise.all(paths.map((p) => this.db.get('files', p)))).filter((r): r is FileRecord => !!r && r.dirty);
    if (!recs.length) return;
    const body = (r: FileRecord): string | Uint8Array | null =>
      r.deleted ? null : r.text !== undefined ? r.text : new Uint8Array(r.bytes!);
    if (recs.length === 1) {
      const r = recs[0];
      if (r.deleted) {
        if (r.sha) await this.api!.deleteFile(r.path, r.sha, message);
        await this.db.delete('files', r.path);
      } else {
        const out = await this.api!.putFile(r.path, body(r)!, message, r.sha);
        await this.db.put('files', { ...r, sha: out.sha, base: r.text ?? null, dirty: false });
      }
      return;
    }
    const changes: FileChange[] = recs.map((r) => ({ path: r.path, content: body(r) }));
    const shas = await this.api!.commitFiles(changes, message);
    for (const r of recs) {
      if (r.deleted) await this.db.delete('files', r.path);
      else await this.db.put('files', { ...r, sha: shas[r.path] ?? null, base: r.text ?? null, dirty: false });
    }
  }

  // ---- conflicts -----------------------------------------------------------------------

  async conflicts(): Promise<ConflictRecord[]> {
    return this.db.getAll('conflicts');
  }

  /** Resolve with the final text. Nothing is written remotely until flush. */
  async resolve(path: string, finalText: string) {
    const c = await this.db.get('conflicts', path);
    if (!c) return;
    const rec = await this.db.get('files', path);
    await this.db.put('files', {
      path,
      sha: c.theirsSha,
      base: c.theirs,
      text: finalText,
      dirty: finalText !== c.theirs,
      updatedAt: this.now(),
      ...(rec?.bytes && !finalText ? { bytes: rec.bytes } : {}),
    });
    await this.db.delete('conflicts', path);
    if (finalText === c.theirs) await this.dropOutboxPath(path);
    await this.refreshCounts();
  }

  // ---- orchestration ---------------------------------------------------------------------

  /** Full sync: pull then push. Concurrent calls share one run. */
  sync(): Promise<void> {
    if (this.running) return this.running;
    this.running = this.runSync().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async runSync() {
    if (!this.api) {
      await this.refreshCounts();
      this.emit({ state: 'local' });
      return;
    }
    if (this.now() < this.pausedUntil) {
      this.emit({
        state: 'paused',
        resumeAt: this.pausedUntil,
        message: `Rate limited. Sync resumes at ${new Date(this.pausedUntil).toLocaleTimeString()}.`,
      });
      return;
    }
    this.emit({ state: 'syncing', message: undefined, resumeAt: undefined });
    try {
      await this.pull();
      await this.flush();
      await this.refreshCounts();
      this.emit({ state: 'synced', lastSync: this.now(), message: undefined });
    } catch (e) {
      await this.refreshCounts();
      if (e instanceof GitHubError) {
        if (e.isRateLimit) {
          this.pausedUntil = e.resetAt!;
          this.emit({
            state: 'paused',
            resumeAt: e.resetAt,
            message: `GitHub rate limit reached. Sync resumes at ${new Date(e.resetAt!).toLocaleTimeString()}.`,
          });
        } else if (e.isAuth) this.emit({ state: 'auth', message: 'GitHub rejected the token. Check it in Settings.' });
        else this.emit({ state: 'error', message: `GitHub: ${e.message}` });
      } else if (e instanceof TypeError || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
        this.emit({ state: 'offline', message: 'Offline. Changes will sync when the network returns.' });
      } else this.emit({ state: 'error', message: String((e as Error)?.message ?? e) });
    }
  }
}

async function dropFromOutbox(
  store: { getAll(): Promise<{ id?: number; paths: string[] }[]>; delete(k: number): Promise<void>; put(v: any): Promise<unknown> },
  path: string,
) {
  for (const e of await store.getAll()) {
    if (!e.paths.includes(path)) continue;
    const rest = e.paths.filter((p) => p !== path);
    if (rest.length) await store.put({ ...e, paths: rest });
    else await store.delete(e.id!);
  }
}

export { utf8 };
