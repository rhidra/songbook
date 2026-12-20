/**
 * Round-trip-safe ChordPro handling.
 *
 * The document is a list of lines that each keep their raw text and their own
 * line ending, so `serialize(parse(text)) === text` byte for byte. Edits touch
 * only the lines they change; everything else (unknown directives, comments,
 * whitespace) survives untouched.
 */

export * from './beats';
import { hasBars } from './beats';

export type BlockKind = 'verse' | 'chorus' | 'bridge' | 'tab' | 'grid' | 'notes' | 'part';

export interface Line {
  raw: string;
  eol: string;
  kind: 'blank' | 'comment-hash' | 'directive' | 'lyric' | 'verbatim';
  /** directive info (canonical lowercase name) */
  name?: string;
  value?: string;
  /** block this line belongs to (for verbatim/lyric lines inside a block) */
  block?: number;
}

export interface Doc {
  lines: Line[];
}

const DIRECTIVE_RE = /^\s*\{\s*([A-Za-z_][\w-]*)\s*(?:[:\s]\s*([\s\S]*?))?\s*\}\s*$/;

const ALIASES: Record<string, string> = {
  t: 'title',
  st: 'subtitle',
  su: 'subtitle',
  c: 'comment',
  ci: 'comment_italic',
  cb: 'comment_box',
  sov: 'start_of_verse',
  eov: 'end_of_verse',
  soc: 'start_of_chorus',
  eoc: 'end_of_chorus',
  sob: 'start_of_bridge',
  eob: 'end_of_bridge',
  sot: 'start_of_tab',
  eot: 'end_of_tab',
  sog: 'start_of_grid',
  eog: 'end_of_grid',
  define: 'define',
};

const START_KIND: Record<string, BlockKind> = {
  start_of_verse: 'verse',
  start_of_chorus: 'chorus',
  start_of_bridge: 'bridge',
  start_of_tab: 'tab',
  start_of_grid: 'grid',
  x_notes: 'notes',
};
const END_FOR: Record<string, string> = {
  start_of_verse: 'end_of_verse',
  start_of_chorus: 'end_of_chorus',
  start_of_bridge: 'end_of_bridge',
  start_of_tab: 'end_of_tab',
  start_of_grid: 'end_of_grid',
  x_notes: 'x_end_notes',
};

export function splitLines(text: string): { raw: string; eol: string }[] {
  const out: { raw: string; eol: string }[] = [];
  const re = /([^\r\n]*)(\r\n|\n|\r|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) && m.index < text.length) {
    out.push({ raw: m[1], eol: m[2] });
    if (m[2] === '') break;
  }
  return out;
}

export function parse(text: string): Doc {
  const lines: Line[] = [];
  let open: string | null = null; // start directive name of the open block
  let blockId = -1;
  for (const { raw, eol } of splitLines(text)) {
    const line: Line = { raw, eol, kind: 'lyric' };
    const trimmed = raw.trim();
    const dm = DIRECTIVE_RE.exec(raw);
    if (open && !dm && !(trimmed === '')) {
      line.kind = 'verbatim';
      line.block = blockId;
      // lyric blocks keep lyric parsing; tab/grid/notes are verbatim
      if (open === 'start_of_verse' || open === 'start_of_chorus' || open === 'start_of_bridge') line.kind = 'lyric';
    } else if (dm) {
      let name = dm[1].toLowerCase().replace(/-/g, '_');
      name = ALIASES[name] ?? name;
      let value = (dm[2] ?? '').trim();
      line.kind = 'directive';
      line.name = name;
      line.value = value;
      if (name === 'meta') {
        // {meta: key value} keeps the whole payload in value
        line.value = value;
      }
      if (START_KIND[name] && !open) {
        open = name;
        blockId++;
        line.block = blockId;
      } else if (open && name === END_FOR[open]) {
        line.block = blockId;
        open = null;
      } else if (open) {
        line.block = blockId;
      }
    } else if (trimmed === '') {
      line.kind = 'blank';
      if (open) line.block = blockId;
    } else if (trimmed.startsWith('#')) {
      line.kind = 'comment-hash';
      if (open) line.block = blockId;
    } else {
      line.kind = 'lyric';
    }
    lines.push(line);
  }
  return { lines };
}

export function serialize(doc: Doc): string {
  return doc.lines.map((l) => l.raw + l.eol).join('');
}

// --- chord/lyric segments ----------------------------------------------------

export interface Segment {
  chord: string | null;
  text: string;
}

export function parseLyricLine(raw: string): Segment[] {
  const segs: Segment[] = [];
  const re = /\[([^\]]*)\]/g;
  let last = 0;
  let pending: string | null = null;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const text = raw.slice(last, m.index);
    if (pending !== null || text) segs.push({ chord: pending, text });
    pending = m[1];
    last = m.index + m[0].length;
  }
  const tail = raw.slice(last);
  if (pending !== null || tail || !segs.length) segs.push({ chord: pending, text: tail });
  return segs;
}

export function formatLyricLine(segs: Segment[]): string {
  return segs.map((s) => (s.chord !== null ? `[${s.chord}]` : '') + s.text).join('');
}

// --- semantic song model ---------------------------------------------------------

export interface SongMeta {
  title: string;
  subtitle?: string;
  artist: string;
  key?: string;
  capo: number;
  tempo?: number;
  time?: string;
  tuning?: string;
  transpose: number;
  status: Status;
  strum?: string;
  strumGrid: 8 | 16;
  songsterrUrl?: string;
  lrclibId?: string;
  gpFile?: string;
  added?: string;
  lastPracticed?: string;
  /** all `{meta: k v}` pairs, raw */
  meta: Record<string, string>;
  defines: Record<string, string>;
}

export type Status = 'wishlist' | 'learning' | 'can-play' | 'polished';
export const STATUSES: Status[] = ['wishlist', 'learning', 'can-play', 'polished'];

export type Item =
  | { type: 'lyric'; line: number; segments: Segment[]; raw: string }
  | { type: 'comment'; line: number; text: string }
  | { type: 'tab'; line: number; text: string }
  | { type: 'grid'; line: number; text: string }
  | { type: 'note'; line: number; text: string }
  | { type: 'blank'; line: number };

export interface Block {
  kind: BlockKind | 'loose';
  label: string;
  strum?: string;
  startLine: number;
  items: Item[];
}

export interface Song {
  meta: SongMeta;
  blocks: Block[];
  /** free-text notes block */
  notes: string;
  warnings: string[];
}

export function metaFrom(doc: Doc): SongMeta {
  const m: SongMeta = {
    title: '',
    artist: '',
    capo: 0,
    transpose: 0,
    status: 'learning',
    strumGrid: 8,
    meta: {},
    defines: {},
  };
  for (const l of doc.lines) {
    if (l.kind !== 'directive') continue;
    const v = l.value ?? '';
    switch (l.name) {
      case 'title':
        m.title ||= v;
        break;
      case 'subtitle':
        m.subtitle ||= v;
        break;
      case 'artist':
        m.artist ||= v;
        break;
      case 'key':
        m.key ||= v;
        break;
      case 'capo':
        m.capo = clampInt(parseInt(v, 10), 0, 12) ?? 0;
        break;
      case 'tempo': {
        const n = parseInt(v, 10);
        if (n > 0) m.tempo = n;
        break;
      }
      case 'time':
        m.time ||= v;
        break;
      case 'define': {
        const k = v.split(/\s+/)[0];
        if (k) m.defines[k] = v;
        break;
      }
      case 'meta': {
        const mm = /^(\S+)\s*([\s\S]*)$/.exec(v);
        if (!mm) break;
        const [, k, val] = mm;
        m.meta[k] = val;
        switch (k) {
          case 'tuning':
            m.tuning = val;
            break;
          case 'transpose':
            m.transpose = clampInt(parseInt(val, 10), -11, 11) ?? 0;
            break;
          case 'status':
            if ((STATUSES as string[]).includes(val)) m.status = val as Status;
            break;
          case 'strum':
            m.strum = val;
            break;
          case 'strum_grid':
            m.strumGrid = val === '16' ? 16 : 8;
            break;
          case 'songsterr_url':
            m.songsterrUrl = val;
            break;
          case 'lrclib_id':
            m.lrclibId = val;
            break;
          case 'gp_file':
            m.gpFile = val;
            break;
          case 'added':
            m.added = val;
            break;
          case 'last_practiced':
            m.lastPracticed = val;
            break;
        }
        break;
      }
    }
  }
  return m;
}

function clampInt(n: number, lo: number, hi: number): number | undefined {
  return Number.isNaN(n) ? undefined : Math.max(lo, Math.min(hi, n));
}

export function toSong(text: string): Song {
  const doc = parse(text);
  const meta = metaFrom(doc);
  const blocks: Block[] = [];
  const notes: string[] = [];
  const warnings: string[] = [];
  let cur: Block | null = null;
  let loose: Block | null = null;
  let inNotes = false;
  let pendingStrum: string | undefined;
  const HEAD = new Set([
    'title',
    'subtitle',
    'artist',
    'key',
    'capo',
    'tempo',
    'time',
    'meta',
    'define',
    'album',
    'composer',
    'lyricist',
    'year',
    'duration',
    'tag',
    'sorttitle',
  ]);

  doc.lines.forEach((l, i) => {
    if (inNotes) {
      if (l.kind === 'directive' && l.name === 'x_end_notes') {
        inNotes = false;
        cur = null;
        return;
      }
      notes.push(l.raw);
      return;
    }
    if (l.kind === 'directive') {
      const name = l.name!;
      if (START_KIND[name] && l.block !== undefined && !cur) {
        if (name === 'x_notes') {
          inNotes = true;
          return;
        }
        cur = { kind: START_KIND[name], label: l.value || defaultLabel(START_KIND[name]), startLine: i, items: [], strum: pendingStrum };
        pendingStrum = undefined;
        blocks.push(cur);
        loose = null;
        return;
      }
      if (cur && name === END_FOR[`start_of_${cur.kind}`]) {
        cur = null;
        return;
      }
      if (name === 'x_strum') {
        if (cur) cur.strum = l.value;
        else pendingStrum = l.value;
        return;
      }
      if (name === 'x_notes') {
        inNotes = true;
        return;
      }
      if (name === 'comment' || name === 'comment_italic' || name === 'comment_box') {
        pushItem({ type: 'comment', line: i, text: l.value ?? '' });
        return;
      }
      if (HEAD.has(name)) return;
      if (
        name.startsWith('start_of_') ||
        name.startsWith('end_of_') ||
        name === 'new_page' ||
        name === 'column_break' ||
        name === 'x_end_notes'
      )
        return;
      return; // unknown directive: preserved in the file, not shown
    }
    if (l.kind === 'blank') {
      if (cur) pushItem({ type: 'blank', line: i });
      else loose = null;
      return;
    }
    if (l.kind === 'comment-hash') return;
    if (cur?.kind === 'tab') pushItem({ type: 'tab', line: i, text: l.raw });
    else if (cur?.kind === 'grid') pushItem({ type: 'grid', line: i, text: l.raw });
    else pushItem({ type: 'lyric', line: i, segments: parseLyricLine(l.raw), raw: l.raw });
  });

  function pushItem(item: Item) {
    if (cur) {
      cur.items.push(item);
      return;
    }
    if (!loose) {
      loose = { kind: 'loose', label: '', startLine: item.line, items: [], strum: pendingStrum };
      pendingStrum = undefined;
      blocks.push(loose);
    }
    loose.items.push(item);
  }
  if (cur) warnings.push(`Section "${(cur as Block).label}" is never closed.`);
  if (inNotes) warnings.push('{x_notes} is never closed.');
  if (!meta.title) warnings.push('Missing {title:}.');
  // tidy: trim trailing blanks inside blocks
  for (const b of blocks) while (b.items.length && b.items[b.items.length - 1].type === 'blank') b.items.pop();
  return { meta, blocks: blocks.filter((b) => b.items.length || b.kind !== 'loose'), notes: notes.join('\n').trim(), warnings };
}

function defaultLabel(k: BlockKind): string {
  return { verse: 'Verse', chorus: 'Chorus', bridge: 'Bridge', tab: 'Tab', grid: 'Grid', notes: 'Notes', part: '' }[k];
}

/** True when any lyric line uses bar lines (so the Lyrics/Beats switch is worth showing). */
export function songHasBars(song: Song): boolean {
  return song.blocks.some((b) => b.items.some((i) => i.type === 'lyric' && hasBars(i.raw)));
}

/** Every chord that appears in the song in order of first use. */
export function distinctChords(song: Song): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (c: string | null) => {
    if (c && !c.startsWith('*') && !seen.has(c)) {
      seen.add(c);
      out.push(c);
    }
  };
  for (const b of song.blocks) {
    for (const it of b.items) {
      if (it.type === 'lyric') it.segments.forEach((s) => add(s.chord));
      else if (it.type === 'grid') gridChords(it.text).forEach(add);
    }
  }
  return out;
}

export function allChords(song: Song): string[] {
  const out: string[] = [];
  for (const b of song.blocks)
    for (const it of b.items) {
      if (it.type === 'lyric') it.segments.forEach((s) => s.chord && !s.chord.startsWith('*') && out.push(s.chord));
      else if (it.type === 'grid') out.push(...gridChords(it.text));
    }
  return out;
}

export function gridChords(text: string): string[] {
  return text.split(/[\s|]+/).filter((t) => t && !/^[.%/~]+$/.test(t) && !/^x\d+$/i.test(t) && /^[A-G]/.test(t));
}

// --- edits (line level, everything else untouched) ---------------------------

function firstEol(doc: Doc): string {
  return doc.lines.find((l) => l.eol)?.eol || '\n';
}

export function directiveText(name: string, value: string): string {
  return value === '' ? `{${name}}` : `{${name}: ${value}}`;
}

/** Set or insert a standard directive such as capo/key/tempo. Empty value removes it. */
export function setDirective(text: string, name: string, value: string | number | null): string {
  return editHeader(
    text,
    (l) => l.kind === 'directive' && l.name === name,
    directiveText(name, String(value ?? '')),
    value === null || value === '',
  );
}

/** Set or insert `{meta: key value}`. null removes it. */
export function setMeta(text: string, key: string, value: string | number | null): string {
  const re = (l: Line) => l.kind === 'directive' && l.name === 'meta' && (l.value ?? '').split(/\s+/)[0] === key;
  return editHeader(text, re, `{meta: ${key} ${value}}`, value === null || value === '');
}

function editHeader(text: string, match: (l: Line) => boolean, replacement: string, remove: boolean): string {
  const doc = parse(text);
  const idx = doc.lines.findIndex(match);
  const eol = firstEol(doc);
  if (idx >= 0) {
    if (remove) {
      // drop the line (and its eol) entirely
      const prevHasEol = doc.lines[idx].eol;
      doc.lines.splice(idx, 1);
      if (!prevHasEol && doc.lines.length) doc.lines[doc.lines.length - 1].eol = '';
    } else doc.lines[idx].raw = replacement;
  } else if (!remove) {
    // insert after the last header directive in the leading directive run
    let at = 0;
    for (let i = 0; i < doc.lines.length; i++) {
      const l = doc.lines[i];
      if (l.kind === 'directive' && !START_KIND[l.name!] && !['comment', 'x_strum'].includes(l.name!)) at = i + 1;
      else if (l.kind === 'blank' || l.kind === 'comment-hash') continue;
      else break;
    }
    if (doc.lines.length && at === doc.lines.length && !doc.lines[at - 1].eol) doc.lines[at - 1].eol = eol;
    doc.lines.splice(at, 0, { raw: replacement, eol, kind: 'directive' });
  }
  return serialize(doc);
}

/** Replace one lyric line (by index) with new segments. */
export function setLyricLine(text: string, lineIndex: number, segments: Segment[]): string {
  const doc = parse(text);
  if (!doc.lines[lineIndex]) return text;
  doc.lines[lineIndex].raw = formatLyricLine(segments);
  return serialize(doc);
}

/** Replace the raw text of a whole line range with new text (line-ending aware). */
export function replaceLine(text: string, lineIndex: number, raw: string): string {
  const doc = parse(text);
  if (!doc.lines[lineIndex]) return text;
  doc.lines[lineIndex].raw = raw;
  return serialize(doc);
}

// --- song construction ---------------------------------------------------------------

export interface NewSongHeader {
  title: string;
  artist: string;
  key?: string;
  capo?: number;
  tempo?: number;
  time?: string;
  tuning?: string;
  strum?: string;
  songsterrUrl?: string;
  lrclibId?: string | number;
  status?: Status;
  added?: string;
}

export function buildHeader(h: NewSongHeader): string {
  const out: string[] = [`{title: ${h.title}}`, `{artist: ${h.artist}}`];
  if (h.key) out.push(`{key: ${h.key}}`);
  if (h.capo) out.push(`{capo: ${h.capo}}`);
  if (h.tempo) out.push(`{tempo: ${h.tempo}}`);
  if (h.time) out.push(`{time: ${h.time}}`);
  if (h.tuning) out.push(`{meta: tuning ${h.tuning}}`);
  out.push('{meta: transpose 0}', `{meta: status ${h.status ?? 'learning'}}`);
  if (h.strum) out.push(`{meta: strum ${h.strum}}`, '{meta: strum_grid 8}');
  if (h.songsterrUrl) out.push(`{meta: songsterr_url ${h.songsterrUrl}}`);
  if (h.lrclibId !== undefined) out.push(`{meta: lrclib_id ${h.lrclibId}}`);
  out.push(`{meta: added ${h.added ?? new Date().toISOString().slice(0, 10)}}`);
  return out.join('\n') + '\n';
}

// --- file names ---------------------------------------------------------------------------

export function slugify(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function songFileName(artist: string, title: string): string {
  return `${slugify(artist) || 'unknown'}--${slugify(title) || 'untitled'}.cho`;
}

export function parseStrum(s: string | undefined): string[] {
  return s ? s.replace(/\s+/g, '').split('') : [];
}

// --- chord editing helpers ------------------------------------------------------

export interface ChordMark {
  pos: number;
  chord: string;
}

/** Plain lyric text of a line plus the chords as character offsets. */
export function lineChords(segs: Segment[]): { text: string; marks: ChordMark[] } {
  let text = '';
  const marks: ChordMark[] = [];
  for (const s of segs) {
    if (s.chord !== null) marks.push({ pos: text.length, chord: s.chord });
    text += s.text;
  }
  return { text, marks };
}

export function buildSegments(text: string, marks: ChordMark[]): Segment[] {
  const sorted = [...marks].sort((a, b) => a.pos - b.pos);
  const segs: Segment[] = [];
  let at = 0;
  let pending: string | null = null;
  for (const m of sorted) {
    const pos = Math.max(at, Math.min(text.length, m.pos));
    if (pos > at || pending !== null) segs.push({ chord: pending, text: text.slice(at, pos) });
    pending = pending !== null && pos === at && segs.at(-1)?.text === '' ? pending : m.chord;
    at = pos;
  }
  if (pending !== null || at < text.length || !segs.length) segs.push({ chord: pending, text: text.slice(at) });
  return segs;
}

/** Attach, change (chord string) or remove (null) the chord at an offset of a lyric line. */
export function editChordAt(text: string, lineIndex: number, pos: number, chord: string | null): string {
  const doc = parse(text);
  const line = doc.lines[lineIndex];
  if (!line) return text;
  const { text: plain, marks } = lineChords(parseLyricLine(line.raw));
  const rest = marks.filter((m) => m.pos !== pos);
  if (chord) rest.push({ pos, chord });
  line.raw = formatLyricLine(buildSegments(plain, rest));
  return serialize(doc);
}

/** Set/clear the `{x_strum:}` override of the block that starts at `startLine`. */
export function setSectionStrum(text: string, startLine: number, strum: string | null): string {
  const doc = parse(text);
  const next = doc.lines[startLine + 1];
  const eol = firstEol(doc);
  if (next?.kind === 'directive' && next.name === 'x_strum') {
    if (strum) next.raw = `{x_strum: ${strum}}`;
    else doc.lines.splice(startLine + 1, 1);
  } else if (strum && doc.lines[startLine]) {
    doc.lines.splice(startLine + 1, 0, { raw: `{x_strum: ${strum}}`, eol, kind: 'directive' });
  }
  return serialize(doc);
}

/** Remember most recently used chords (most recent first). */
export function recentChords(existing: string[], used: string, max = 12): string[] {
  return [used, ...existing.filter((c) => c !== used)].slice(0, max);
}
