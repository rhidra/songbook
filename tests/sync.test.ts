import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { openDb, type Db } from '../src/data/cache/db';
import { SyncEngine } from '../src/data/github/sync';
import { GitHubError, GitHubClient, parseRepoSlug, toBase64, gitBlobSha } from '../src/data/github/client';
import { merge3, sideBySide } from '../src/data/github/merge';
import { FakeGitHub } from './fakeGithub';

let n = 0;
let db: Db;
let gh: FakeGitHub;
let sync: SyncEngine;
const P = 'songs/a--b.cho';

beforeEach(async () => {
  db = await openDb('test-' + n++);
  gh = new FakeGitHub();
  sync = new SyncEngine(db, gh);
});

const song = (extra = '') => `{title: B}\n{artist: A}\n{meta: transpose 0}\n\n[C]one line\n[G]two line\n[Am]three line\n${extra}`;

describe('reading', () => {
  it('mirrors the remote and fetches only changed blobs', async () => {
    await gh.seed(P, song());
    await gh.seed('songs/c--d.cho', song());
    await gh.seed('README.md', 'ignored');
    await sync.sync();
    expect((await sync.list()).map((f) => f.path).sort()).toEqual([P, 'songs/c--d.cho']);
    expect(gh.calls.filter((c) => c.startsWith('blob')).length).toBe(1 + 1);
    gh.calls = [];
    await sync.sync();
    expect(gh.calls).toEqual(['tree']); // nothing changed: no blob fetches
    await gh.seed(P, song('{x_edit: laptop}\n'));
    gh.calls = [];
    await sync.sync();
    expect(gh.calls.filter((c) => c.startsWith('blob')).length).toBe(1);
    expect((await sync.read(P))!.text).toContain('laptop');
  });
  it('drops files deleted remotely', async () => {
    await gh.seed(P, song());
    await sync.sync();
    gh.files.delete(P);
    await sync.sync();
    expect(await sync.read(P)).toBeUndefined();
  });
  it('local-only mode keeps data and reports local state', async () => {
    const local = new SyncEngine(db, null);
    await local.write([{ path: P, content: song() }], 'Add: A - B');
    await local.sync();
    expect(local.status.state).toBe('local');
    expect(local.status.pending).toBe(1);
    expect((await local.read(P))!.text).toBe(song());
    // connecting later pushes what was written
    local.setApi(gh);
    await local.sync();
    expect(gh.text(P)).toBe(song());
    expect(local.status.state).toBe('synced');
    expect(local.status.pending).toBe(0);
  });
});

describe('writing', () => {
  it('pushes a single file with the commit message and base sha', async () => {
    await sync.write([{ path: P, content: song() }], 'Add: A - B');
    await sync.sync();
    expect(gh.commits).toEqual([{ message: 'Add: A - B', paths: [P] }]);
    expect((await sync.read(P))!.dirty).toBe(false);
    await sync.write([{ path: P, content: song('x\n') }], 'Update: A - B');
    await sync.sync();
    expect(gh.commits[1].message).toBe('Update: A - B');
  });
  it('coalesces repeated edits before sync into one commit', async () => {
    await sync.write([{ path: P, content: song() }], 'Add: A - B');
    await sync.write([{ path: P, content: song('later\n') }], 'Update: A - B');
    await sync.sync();
    expect(gh.commits).toHaveLength(1);
    expect(gh.commits[0].message).toBe('Add: A - B');
    expect(gh.text(P)).toContain('later');
  });
  it('lands song + attachment as one atomic commit', async () => {
    await sync.write(
      [
        { path: P, content: song() },
        { path: 'songs/a--b.gp', content: new Uint8Array([1, 2, 3]) },
      ],
      'Add: A - B',
    );
    await sync.sync();
    expect(gh.calls).toContain('commit');
    expect(gh.commits).toHaveLength(1);
    expect([...gh.files.get('songs/a--b.gp')!.data]).toEqual([1, 2, 3]);
    const rec = await sync.read('songs/a--b.gp');
    expect(rec!.dirty).toBe(false);
    expect(rec!.sha).toBe(await gitBlobSha(new Uint8Array([1, 2, 3])));
  });
  it('deletes a synced song, and an unsynced one just disappears', async () => {
    await gh.seed(P, song());
    await sync.sync();
    await sync.write([{ path: P, content: null }], 'Delete: A - B');
    expect(await sync.read(P)).toBeUndefined();
    await sync.sync();
    expect(gh.files.has(P)).toBe(false);
    expect(gh.commits.at(-1)!.message).toBe('Delete: A - B');
    await sync.write([{ path: 'songs/x.cho', content: 'x' }], 'Add: x');
    await sync.write([{ path: 'songs/x.cho', content: null }], 'Delete: x');
    expect(sync.status.pending).toBe(0);
  });
});

describe('conflicts', () => {
  it('clean merge: remote hand edit + local transpose merge automatically', async () => {
    await gh.seed(P, song());
    await sync.sync();
    // local edit to the header
    await sync.write([{ path: P, content: song().replace('transpose 0', 'transpose 3') }], 'Update: A - B');
    // someone edits the last lyric line on a laptop
    await gh.seed(P, song().replace('three line', 'three line (laptop)'));
    const events: string[] = [];
    sync.subscribe((_, ev) => ev && events.push(ev.type));
    await sync.sync();
    const text = gh.text(P)!;
    expect(text).toContain('transpose 3');
    expect(text).toContain('three line (laptop)');
    expect(events).toContain('merged');
    expect(sync.status.conflicts).toBe(0);
  });
  it('SHA mismatch at push time triggers fetch + merge + retry', async () => {
    await gh.seed(P, song());
    await sync.sync();
    await sync.write([{ path: P, content: song().replace('transpose 0', 'transpose 5') }], 'Update: A - B');
    gh.beforePut = async () => {
      await gh.seed(P, song().replace('one line', 'one line!'));
    };
    await sync.sync();
    expect(gh.text(P)).toContain('transpose 5');
    expect(gh.text(P)).toContain('one line!');
  });
  it('unclean merge opens a conflict and writes nothing until resolved', async () => {
    await gh.seed(P, song());
    await sync.sync();
    await sync.write([{ path: P, content: song().replace('one line', 'mine') }], 'Update: A - B');
    const theirs = song().replace('one line', 'theirs');
    await gh.seed(P, theirs);
    await sync.sync();
    expect(sync.status.conflicts).toBe(1);
    expect(gh.text(P)).toBe(theirs); // untouched
    const [c] = await sync.conflicts();
    expect(c.mine).toContain('mine');
    expect(sideBySide(c.mine, c.theirs).some((r) => r.differs)).toBe(true);
    await sync.resolve(P, c.mine);
    await sync.sync();
    expect(gh.text(P)).toContain('mine');
    expect(sync.status.conflicts).toBe(0);
  });
  it('keeping theirs drops the pending write', async () => {
    await gh.seed(P, song());
    await sync.sync();
    await sync.write([{ path: P, content: song().replace('one line', 'mine') }], 'Update');
    await gh.seed(P, song().replace('one line', 'theirs'));
    await sync.sync();
    const [c] = await sync.conflicts();
    await sync.resolve(P, c.theirs);
    expect(sync.status.pending).toBe(0);
    await sync.sync();
    expect(gh.commits.filter((x) => x.message === 'Update')).toHaveLength(0);
  });
  it('identical edits on both sides are not a conflict', async () => {
    await gh.seed(P, song());
    await sync.sync();
    await sync.write([{ path: P, content: song('same\n') }], 'u');
    await gh.seed(P, song('same\n'));
    await sync.sync();
    expect(sync.status.conflicts).toBe(0);
    expect(sync.status.pending).toBe(0);
  });
  it('remote deleted + local edit recreates the file', async () => {
    await gh.seed(P, song());
    await sync.sync();
    gh.files.delete(P);
    await sync.write([{ path: P, content: song('mine\n') }], 'Update');
    await sync.sync();
    expect(gh.text(P)).toContain('mine');
  });
  it('local delete + remote edit keeps the remote edit', async () => {
    await gh.seed(P, song());
    await sync.sync();
    await sync.write([{ path: P, content: null }], 'Delete');
    await gh.seed(P, song('remote\n'));
    await sync.sync();
    expect(gh.text(P)).toContain('remote');
    expect(await sync.read(P)).toBeTruthy();
  });
});

describe('merge3', () => {
  it('merges non-overlapping edits and flags overlaps', () => {
    expect(merge3('a\nb\nc', 'A\nb\nc', 'a\nb\nC')).toMatchObject({ clean: true, text: 'A\nb\nC' });
    const r = merge3('a\nb\nc', 'x\nb\nc', 'y\nb\nc');
    expect(r.clean).toBe(false);
    expect(r.text).toContain('<<<<<<< mine');
    expect(merge3('a', 'a', 'a').clean).toBe(true);
    expect(merge3('a\nb', 'a\nb\nc', 'a\nb').text).toBe('a\nb\nc');
    expect(merge3('a', 'a', 'z').text).toBe('z');
  });
  it('handles insertions at both ends', () => {
    expect(merge3('b', 'a\nb', 'b\nc')).toMatchObject({ clean: true, text: 'a\nb\nc' });
  });
});

describe('errors and offline', () => {
  it('offline: keeps the outbox and replays in order when the network returns', async () => {
    await sync.write([{ path: P, content: song() }], 'Add: A - B');
    await sync.write([{ path: 'songs/c--d.cho', content: song() }], 'Add: C - D');
    let offline = true;
    gh.fail = () => (offline ? new TypeError('Failed to fetch') : null);
    await sync.sync();
    expect(sync.status.state).toBe('offline');
    expect(sync.status.pending).toBe(2);
    offline = false;
    await sync.sync();
    expect(sync.status.state).toBe('synced');
    expect(gh.commits.map((c) => c.message)).toEqual(['Add: A - B', 'Add: C - D']);
  });
  it('401 reports auth state', async () => {
    gh.fail = () => new GitHubError(401, 'Bad credentials');
    await sync.sync();
    expect(sync.status.state).toBe('auth');
  });
  it('rate limit pauses sync until reset', async () => {
    let t = 1_000_000;
    sync = new SyncEngine(db, gh, () => t);
    gh.fail = () => new GitHubError(403, 'rate limit exceeded', t + 60_000);
    await sync.sync();
    expect(sync.status.state).toBe('paused');
    expect(sync.status.resumeAt).toBe(t + 60_000);
    gh.fail = null;
    gh.calls = [];
    await sync.sync();
    expect(gh.calls).toEqual([]); // still paused, no requests
    t += 61_000;
    await sync.sync();
    expect(sync.status.state).toBe('synced');
  });
  it('other errors surface a message', async () => {
    gh.fail = () => new GitHubError(500, 'boom');
    await sync.sync();
    expect(sync.status.state).toBe('error');
    gh.fail = () => new Error('weird');
    await sync.sync();
    expect(sync.status.message).toBe('weird');
  });
});

describe('GitHubClient', () => {
  const mk = (handler: (url: string, init: RequestInit) => Response) =>
    new GitHubClient({ token: 't', owner: 'o', repo: 'r' }, (async (u: string, i: RequestInit) => handler(u, i)) as any);
  it('only talks to api.github.com and sends the token', async () => {
    const urls: string[] = [];
    const c = mk((u, i) => {
      urls.push(u);
      expect((i.headers as any).Authorization).toBe('Bearer t');
      if (u.endsWith('/repos/o/r')) return Response.json({ default_branch: 'main', private: true, permissions: { push: true } });
      return Response.json({
        tree: [
          { path: 'songs/a.cho', sha: 's', type: 'blob' },
          { path: 'songs', sha: 'x', type: 'tree' },
        ],
      });
    });
    expect((await c.getTree()).map((e) => e.path)).toEqual(['songs/a.cho']);
    expect(urls.every((u) => u.startsWith('https://api.github.com/'))).toBe(true);
  });
  it('empty repository yields an empty tree', async () => {
    const c = mk((u) =>
      u.endsWith('/repos/o/r')
        ? Response.json({ default_branch: 'main' })
        : Response.json({ message: 'Git Repository is empty.' }, { status: 409 }),
    );
    expect(await c.getTree()).toEqual([]);
  });
  it('maps rate limits and auth errors', async () => {
    const c = mk(
      () =>
        new Response(JSON.stringify({ message: 'API rate limit exceeded' }), {
          status: 403,
          headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '2000000000' },
        }),
    );
    await expect(c.testConnection()).rejects.toMatchObject({ isRateLimit: true, resetAt: 2_000_000_000_000 });
    const d = mk(() => new Response(JSON.stringify({ message: 'Bad credentials' }), { status: 401 }));
    await expect(d.testConnection()).rejects.toMatchObject({ isAuth: true });
  });
  it('puts, deletes and commits via the right endpoints', async () => {
    const log: string[] = [];
    const c = mk((u, i) => {
      log.push(`${i.method} ${u.replace('https://api.github.com', '')}`);
      if (u.endsWith('/repos/o/r')) return Response.json({ default_branch: 'main' });
      if (i.method === 'PUT') return Response.json({ content: { sha: 'newsha' } });
      if (i.method === 'DELETE') return new Response(null, { status: 204 });
      if (u.includes('/git/ref/')) return Response.json({ object: { sha: 'h' } });
      if (u.includes('/git/commits/h')) return Response.json({ tree: { sha: 't0' } });
      if (u.endsWith('/git/blobs')) return Response.json({ sha: 'b' });
      if (u.endsWith('/git/trees')) return Response.json({ sha: 't1', tree: [] });
      if (u.endsWith('/git/commits')) return Response.json({ sha: 'c1' });
      return Response.json({});
    });
    expect(await c.putFile('songs/a b.cho', 'x', 'm', null)).toEqual({ sha: 'newsha' });
    await c.deleteFile('songs/a.cho', 's', 'm');
    const shas = await c.commitFiles(
      [
        { path: 'songs/a.cho', content: 'x' },
        { path: 'songs/b.cho', content: null },
      ],
      'm',
    );
    expect(Object.keys(shas)).toEqual(['songs/a.cho']);
    expect(log).toContain('PUT /repos/o/r/contents/songs/a%20b.cho');
    expect(log).toContain('PATCH /repos/o/r/git/refs/heads/main');
    expect(toBase64('é')).toBe('w6k=');
  });
  it('parses repo slugs', () => {
    expect(parseRepoSlug('https://github.com/me/songbook-data')).toEqual({ owner: 'me', repo: 'songbook-data' });
    expect(parseRepoSlug('me/songs.git')).toEqual({ owner: 'me', repo: 'songs' });
    expect(parseRepoSlug('nope')).toBeNull();
  });
});
