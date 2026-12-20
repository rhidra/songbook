import { openDb, kvGet, kvSet, type Db } from '../data/cache/db';
import { SyncEngine, type SyncStatus } from '../data/github/sync';
import { GitHubClient, parseRepoSlug } from '../data/github/client';
import { toSong, setMeta, setDirective, songFileName, type Song, type Status } from '../core/chordpro';
import { parseKey, transposeKey, formatKey, spellingForKey, guessKey, parseChord } from '../core/music/chord';
import { allChords, hasBars, beatLineText } from '../core/chordpro';
import { SAMPLES, LEGACY_BODY_HASHES, splitSongBody, hashText } from '../data/samples';

export type Theme = 'auto' | 'light' | 'dark' | 'stage';

export interface Settings {
  token: string;
  repo: string; // owner/name
  proxyUrl: string;
  theme: Theme;
  fontSize: number;
  setupDone: boolean;
  recentChords: string[];
  /** how barred lyric lines are drawn: chords over lyrics, or beat by beat */
  view: 'lyrics' | 'beats';
}

const DEFAULTS: Settings = {
  token: '',
  repo: '',
  proxyUrl: '',
  theme: 'auto',
  fontSize: 18,
  setupDone: false,
  recentChords: [],
  view: 'beats',
};

export interface IndexItem {
  path: string;
  title: string;
  artist: string;
  key?: string;
  soundingKey?: string;
  capo: number;
  transpose: number;
  status: Status;
  tempo?: number;
  tuning?: string;
  hasScore: boolean;
  added?: string;
  lastPracticed?: string;
  lyrics: string;
}

export const app = $state({
  ready: false,
  settings: { ...DEFAULTS } as Settings,
  library: [] as IndexItem[],
  sync: { state: 'local', pending: 0, conflicts: 0 } as SyncStatus,
  toast: null as null | { text: string; id: number },
  route: parseHash(),
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
});

let db: Db;
export let engine: SyncEngine;
export const getDb = () => db;

// ---- routing --------------------------------------------------------------

export type Route =
  | { name: 'library' }
  | { name: 'add' }
  | { name: 'settings' }
  | { name: 'song'; path: string }
  | { name: 'edit'; path: string }
  | { name: 'play'; path: string }
  | { name: 'conflict'; path: string }
  | { name: 'setup' };

function parseHash(): Route {
  const h = (typeof location === 'undefined' ? '' : location.hash).replace(/^#\/?/, '');
  const [name, ...rest] = h.split('/');
  const path = decodeURIComponent(rest.join('/'));
  switch (name) {
    case 'add':
      return { name: 'add' };
    case 'settings':
      return { name: 'settings' };
    case 'setup':
      return { name: 'setup' };
    case 'song':
    case 'edit':
    case 'play':
    case 'conflict':
      return path ? ({ name, path } as Route) : { name: 'library' };
    default:
      return { name: 'library' };
  }
}

export function go(r: Route, opts: { replace?: boolean } = {}) {
  const hash = '#/' + (r.name === 'library' ? '' : r.name + ('path' in r ? '/' + encodeURIComponent(r.path) : ''));
  if (opts.replace) history.replaceState(null, '', hash);
  else history.pushState(null, '', hash);
  app.route = r;
}
export function back() {
  if (history.length > 1) history.back();
  else go({ name: 'library' }, { replace: true });
}

// ---- toast ------------------------------------------------------------------

let toastId = 0;
export function toast(text: string, ms = 3500) {
  const id = ++toastId;
  app.toast = { text, id };
  setTimeout(() => {
    if (app.toast?.id === id) app.toast = null;
  }, ms);
}

// ---- init ------------------------------------------------------------------------

export async function initApp() {
  db = await openDb();
  app.settings = { ...DEFAULTS, ...(await kvGet<Partial<Settings>>(db, 'settings', {})) };
  engine = new SyncEngine(db, makeApi());
  engine.subscribe((s, ev) => {
    app.sync = { ...s };
    if (ev?.type === 'merged') toast('A change made elsewhere was merged into your edit.');
    if (ev?.type === 'conflict') toast('A conflict needs your attention.');
    if (ev?.type === 'changed') void refreshLibrary();
  });
  applyTheme();
  window.addEventListener('hashchange', () => {
    app.route = parseHash();
  });
  window.addEventListener('popstate', () => {
    app.route = parseHash();
  });
  window.addEventListener('online', () => {
    app.online = true;
    void syncNow();
  });
  window.addEventListener('offline', () => {
    app.online = false;
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncNow();
  });
  await refreshLibrary();
  await engine.refreshCounts();
  app.ready = true;
  if (!app.settings.setupDone && app.library.length === 0 && app.route.name === 'library') go({ name: 'setup' }, { replace: true });
  void syncNow();
}

function makeApi() {
  const slug = parseRepoSlug(app.settings.repo);
  return app.settings.token && slug ? new GitHubClient({ token: app.settings.token, ...slug }) : null;
}

export async function saveSettings(patch: Partial<Settings>) {
  app.settings = { ...app.settings, ...patch };
  await kvSet(db, 'settings', $state.snapshot(app.settings));
  if ('token' in patch || 'repo' in patch) {
    engine.setApi(makeApi());
    void syncNow();
  }
  if ('theme' in patch) applyTheme();
}

export function applyTheme() {
  document.documentElement.dataset.theme = app.settings.theme;
  document.documentElement.style.setProperty('--lyric-size', app.settings.fontSize + 'px');
  document.documentElement.style.setProperty('--lyric-base', app.settings.fontSize + 'px');
  const dark =
    app.settings.theme === 'dark' ||
    app.settings.theme === 'stage' ||
    (app.settings.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document
    .querySelector('meta[name=theme-color]')
    ?.setAttribute('content', app.settings.theme === 'stage' ? '#000000' : dark ? '#111114' : '#f6f4ef');
}

// ---- library ----------------------------------------------------------------------------

export function indexItem(path: string, text: string, hasAttachment = false): IndexItem {
  const song = toSong(text);
  const m = song.meta;
  const key =
    parseKey(m.key) ??
    guessKey(
      allChords(song)
        .map(parseChord)
        .filter((c): c is NonNullable<typeof c> => !!c),
    );
  const sounding = key ? transposeKey(key, m.transpose) : null;
  const lyrics = song.blocks
    .flatMap((b) =>
      b.items
        .filter((i) => i.type === 'lyric')
        .map((i) => (i.type === 'lyric' ? (hasBars(i.raw) ? beatLineText(i.raw) : i.segments.map((s) => s.text).join('')) : '')),
    )
    .join(' ');
  return {
    path,
    title: m.title || path.replace(/^songs\//, '').replace(/\.cho$/, ''),
    artist: m.artist,
    key: m.key,
    capo: m.capo,
    transpose: m.transpose,
    soundingKey: sounding ? formatKey(sounding, spellingForKey(sounding)) : undefined,
    status: m.status,
    tempo: m.tempo,
    tuning: m.tuning,
    hasScore: !!m.gpFile || hasAttachment,
    added: m.added,
    lastPracticed: m.lastPracticed,
    lyrics,
  };
}

export async function refreshLibrary() {
  const files = await engine.list();
  const attach = new Set(files.filter((f) => /\.(gp[x345]?|musicxml|mxl)$/i.test(f.path)).map((f) => f.path.replace(/\.[^.]+$/, '')));
  app.library = files
    .filter((f) => f.path.startsWith('songs/') && f.path.endsWith('.cho') && f.text !== undefined)
    .map((f) => indexItem(f.path, f.text!, attach.has(f.path.replace(/\.cho$/, ''))));
}

export async function readSong(path: string): Promise<string | undefined> {
  return (await engine.read(path))?.text;
}

let syncTimer: ReturnType<typeof setTimeout> | undefined;
export function syncSoon(ms = 2500) {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => void syncNow(), ms);
}
export async function syncNow() {
  await engine.sync();
  await refreshLibrary();
}

export async function saveSong(path: string, text: string, label?: string, extra: { path: string; content: Uint8Array }[] = []) {
  const s = toSong(text).meta;
  const exists = !!(await engine.read(path));
  const msg = `${exists ? 'Update' : 'Add'}: ${s.artist || 'Unknown'} - ${s.title || path}`;
  await engine.write([{ path, content: text }, ...extra], label ?? msg);
  await refreshLibrary();
}

export async function deleteSong(path: string) {
  const text = await readSong(path);
  const s = text ? toSong(text).meta : null;
  const changes = [{ path, content: null as null }];
  for (const ext of ['gp', 'gp3', 'gp4', 'gp5', 'gpx', 'musicxml', 'mxl']) {
    const a = path.replace(/\.cho$/, '.' + ext);
    if (await engine.read(a)) changes.push({ path: a, content: null });
  }
  await engine.write(changes, `Delete: ${s?.artist ?? ''} - ${s?.title ?? path}`);
  await refreshLibrary();
  syncSoon(300);
}

export async function updateSongMeta(path: string, mut: (t: string) => string) {
  const t = await readSong(path);
  if (t === undefined) return;
  const next = mut(t);
  if (next !== t) await saveSong(path, next);
}

export async function setStatus(path: string, status: Status) {
  await updateSongMeta(path, (t) => setMeta(t, 'status', status));
  syncSoon();
}

export async function loadSamples() {
  let upgraded = 0;
  for (const s of SAMPLES) {
    const path = 'songs/' + s.file;
    const meta = toSong(s.text).meta;
    const existing = await engine.read(path);
    if (!existing) {
      await engine.write([{ path, content: s.text }], `Add: ${meta.artist} - ${meta.title}`);
      continue;
    }
    // an untouched copy of an older demo: swap in the new body, keep the user's header
    if (existing.text === undefined) continue;
    const { head, body } = splitSongBody(existing.text);
    if (LEGACY_BODY_HASHES[s.file] === hashText(body)) {
      await engine.write([{ path, content: head + splitSongBody(s.text).body }], `Update: ${meta.artist} - ${meta.title} (bar lines)`);
      upgraded++;
    }
  }
  await refreshLibrary();
  if (upgraded) toast(`Updated ${upgraded} demo song${upgraded > 1 ? 's' : ''} with bar lines`);
}

export function uniquePath(artist: string, title: string): string {
  const base = 'songs/' + songFileName(artist, title);
  if (!app.library.some((l) => l.path === base)) return base;
  let i = 2;
  const stem = base.replace(/\.cho$/, '');
  while (app.library.some((l) => l.path === `${stem}-${i}.cho`)) i++;
  return `${stem}-${i}.cho`;
}

export { setDirective };
export type { Song };
