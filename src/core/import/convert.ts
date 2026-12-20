/**
 * Chords-over-lyrics converter. Takes text copied from any chord site and
 * produces ChordPro body lines plus extracted header info.
 */
import { isChord, parseChord, transposeChord, formatChord, parseKey, spellingForKey, type Accidental } from '../music/chord';

export interface ConvertResult {
  /** ChordPro body (no title/artist header) */
  body: string;
  capo?: number;
  tuning?: string;
  key?: string;
  tempo?: number;
  hasLyrics: boolean;
  chordCount: number;
  warnings: string[];
}

const SECTION_WORDS =
  'intro|verse|chorus|refrain|pre[- ]?chorus|prechorus|bridge|outro|solo|interlude|instrumental|hook|coda|tag|riff|ending|break|middle 8|post[- ]?chorus|turnaround|vamp|part';
const HEADER_CORE = new RegExp(`^(${SECTION_WORDS})(?:\\s*(\\d+|[a-d]))?(?:\\s*[-–:]\\s*(.+))?(?:\\s*\\(?x\\s*\\d+\\)?)?$`, 'i');

export interface SectionHeader {
  kind: 'verse' | 'chorus' | 'bridge';
  label: string;
  /** text after the colon when it is a chord line, e.g. "Intro: G C G" */
  rest?: string;
}

/** Detects `[Verse 1]`, `Chorus:`, `(Bridge)`, `**Intro**`, `Verse 2` alone on a line. */
export function detectHeader(line: string): SectionHeader | null {
  const t = line.trim();
  if (!t || t.length > 40) return null;
  const decorated = /^[[({*#=\-_~\s]+.*[\])}*:=\-_~\s]+$/.test(t) || t.endsWith(':');
  const stripped = t
    .replace(/^[[({*#=\-_~\s]+/, '')
    .replace(/[\])}*:=\-_~\s]+$/, '')
    .trim();
  if (!stripped) return null;
  const m = HEADER_CORE.exec(stripped);
  if (!m) return null;
  const word = m[1].toLowerCase();
  // bare words such as "Break" or "Tag" are too ambiguous unless decorated
  if (!decorated && /^(break|tag|part|hook|riff|vamp|ending)$/.test(word) && !m[2]) return null;
  const kind: SectionHeader['kind'] = /^(chorus|refrain|hook|post)/.test(word)
    ? 'chorus'
    : /^(bridge|middle)/.test(word)
      ? 'bridge'
      : 'verse';
  if (m[3] && isChordLine(m[3])) {
    const base = capitalise(stripped.slice(0, stripped.indexOf(m[3])).replace(/[\s:–-]+$/, ''));
    return { kind, label: base, rest: m[3] };
  }
  const label = capitalise(
    stripped
      .replace(/\s*:\s*/, ' ')
      .replace(/^pre[- ]?chorus/i, 'Pre-Chorus')
      .replace(/^prechorus/i, 'Pre-Chorus'),
  );
  return { kind, label };
}

function capitalise(s: string): string {
  return s.replace(/(^|[\s-])([a-z])/g, (_, a, b) => a + b.toUpperCase());
}

const TAB_LINE = /^\s*[A-Ga-g][#b]?\s*[|:](?=[^|]*[-0-9])[-0-9hpbrsx\/\\~^()<>*.|:\s]*[|\s]*$/;
const TAB_PLAIN = /^\s*[|:]?[-0-9hpbrsx\/\\~^()<>*.\s|]{8,}$/;

export function isTabLine(line: string): boolean {
  return TAB_LINE.test(line) && (line.match(/-/g)?.length ?? 0) >= 3;
}

/** A line made only of chords (plus bars, repeat marks and punctuation). */
export function isChordLine(line: string): boolean {
  const toks = line.trim().split(/\s+/).filter(Boolean);
  if (!toks.length) return false;
  let chords = 0;
  for (const raw of toks) {
    const t = raw.replace(/^[|(\[]+|[|)\]:,]+$/g, '');
    if (!t) continue; // bar lines
    if (/^(x\d+|\d+x|%|\/|-|\.|n\.?c\.?|\*)$/i.test(t)) continue;
    if (/^[|:.,~\-()x\d]+$/i.test(t) && !isChord(t)) continue;
    if (isChord(t)) chords++;
    else return false;
  }
  return chords > 0;
}

interface ChordTok {
  chord: string;
  col: number;
}

function chordTokens(line: string): ChordTok[] {
  const out: ChordTok[] = [];
  const re = /\S+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    const t = m[0].replace(/^[|(\[]+|[|)\]:,]+$/g, '');
    if (t && isChord(t)) out.push({ chord: t, col: m.index + (m[0].length - m[0].replace(/^[|(\[]+/, '').length) });
  }
  return out;
}

/** Place chords from `chordLine` onto `lyric` at matching columns. */
export function mergeChordLine(chordLine: string, lyric: string, map: (c: string) => string = (c) => c): string {
  const toks = chordTokens(chordLine);
  let text = lyric.replace(/\s+$/, '');
  let out = '';
  let pos = 0;
  for (const { chord, col } of toks) {
    if (col >= text.length) {
      // beyond end of lyric: attach at end, padding so following chords keep order
      out += text.slice(pos) + `[${map(chord)}]`;
      text = '';
      pos = 0;
      continue;
    }
    out += text.slice(pos, col) + `[${map(chord)}]`;
    pos = Math.max(pos, col);
  }
  out += text.slice(pos);
  return out;
}

function expandTabs(s: string): string {
  return s.replace(/\t/g, '    ');
}

export function convertChordSheet(input: string): ConvertResult {
  const warnings: string[] = [];
  const rawLines = input.replace(/\r\n?/g, '\n').split('\n').map(expandTabs);
  const res: ConvertResult = { body: '', hasLyrics: false, chordCount: 0, warnings };

  // ---- pass 1: extract metadata lines, drop them from the body -------------
  const lines: string[] = [];
  for (const l of rawLines) {
    const t = l.trim();
    let m: RegExpExecArray | null;
    if (
      (m = /^\W*capo\W*[:\-]?\s*(?:fret\s*)?(\d{1,2})(?:st|nd|rd|th)?(?:\s*fret)?\W*$/i.exec(t)) ||
      (m = /^\W*capo\s+on\s+(\d{1,2})(?:st|nd|rd|th)?\b.*$/i.exec(t))
    ) {
      res.capo = parseInt(m[1], 10);
      continue;
    }
    if ((m = /^\W*capo\W*[:\-]?\s*no\s*capo\W*$/i.exec(t)) || /^\W*no\s+capo\W*$/i.test(t)) {
      res.capo = 0;
      continue;
    }
    if ((m = /^\W*tuning\W*[:\-]?\s*(.+)$/i.exec(t))) {
      res.tuning = normaliseTuning(m[1]);
      continue;
    }
    if ((m = /^\W*key\W*[:\-]?\s*([A-G][#b]?\s*(?:m|min|minor|maj|major)?)\W*$/i.exec(t))) {
      res.key = normaliseKey(m[1]);
      continue;
    }
    if ((m = /^\W*(?:tempo|bpm)\W*[:\-]?\s*(\d{2,3})\b.*$/i.exec(t))) {
      res.tempo = parseInt(m[1], 10);
      continue;
    }
    lines.push(l);
  }

  // ---- pass 2: classify lines ---------------------------------------------------
  type Row =
    | { t: 'blank' }
    | { t: 'header'; h: SectionHeader }
    | { t: 'chords'; text: string }
    | { t: 'text'; text: string }
    | { t: 'tab'; text: string };
  const rows: Row[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l.trim()) {
      rows.push({ t: 'blank' });
      continue;
    }
    const hdr = detectHeader(l);
    if (hdr && !isChordLine(l)) {
      rows.push({ t: 'header', h: hdr });
      if (hdr.rest) rows.push({ t: 'chords', text: hdr.rest });
      continue;
    }
    if (isTabLine(l)) {
      rows.push({ t: 'tab', text: l.replace(/\s+$/, '') });
      continue;
    }
    if (/^\s*[|:]?[-0-9hpbrs\/\\~^()x<>*.|]{12,}\s*$/.test(l) && /-{3,}/.test(l)) {
      rows.push({ t: 'tab', text: l.replace(/\s+$/, '') });
      continue;
    }
    if (isChordLine(l)) {
      rows.push({ t: 'chords', text: l });
      continue;
    }
    rows.push({ t: 'text', text: l });
  }

  // ---- pass 3: capo handling: chords on the sheet are shapes; file stores sounding chords
  const capo = res.capo ?? 0;
  const keyParsed = parseKey(res.key);
  const pref: Accidental | undefined = keyParsed ? spellingForKey(keyParsed) : undefined;
  const map = (c: string): string => {
    if (!capo) return c;
    const p = parseChord(c);
    if (!p) return c;
    return formatChord(transposeChord(p, capo), pref ?? p.written ?? 'sharp');
  };

  // ---- pass 4: build sections ---------------------------------------------------------
  interface Sec {
    header?: SectionHeader;
    lines: ({ kind: 'lyric' | 'chordsOnly' | 'tab'; text: string } | { kind: 'blank' })[];
  }
  const secs: Sec[] = [{ lines: [] }];
  const cur = () => secs[secs.length - 1];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r.t === 'header') {
      secs.push({ header: r.h, lines: [] });
      continue;
    }
    if (r.t === 'blank') {
      cur().lines.push({ kind: 'blank' });
      continue;
    }
    if (r.t === 'tab') {
      cur().lines.push({ kind: 'tab', text: r.text });
      continue;
    }
    if (r.t === 'chords') {
      const next = rows[i + 1];
      res.chordCount += chordTokens(r.text).length;
      if (next && next.t === 'text') {
        cur().lines.push({ kind: 'lyric', text: mergeChordLine(r.text, next.text, map) });
        res.hasLyrics = true;
        i++;
      } else {
        cur().lines.push({
          kind: 'chordsOnly',
          text: chordTokens(r.text)
            .map((c) => map(c.chord))
            .join(' '),
        });
      }
      continue;
    }
    cur().lines.push({ kind: 'lyric', text: r.text.replace(/\s+$/, '') });
    res.hasLyrics = true;
  }

  // ---- pass 5: emit ChordPro ---------------------------------------------------------
  const out: string[] = [];
  const trimBlanks = (ls: Sec['lines']) => {
    const a = [...ls];
    while (a.length && a[0].kind === 'blank') a.shift();
    while (a.length && a[a.length - 1].kind === 'blank') a.pop();
    return a;
  };
  for (const sec of secs) {
    const ls = trimBlanks(sec.lines);
    if (!ls.length) continue;
    const startName = sec.header ? `start_of_${sec.header.kind}` : 'start_of_verse';
    const endName = sec.header ? `end_of_${sec.header.kind}` : 'end_of_verse';
    const label = sec.header?.label;
    // split a section into groups: runs of tab lines, runs of chords-only lines, lyric runs
    const hasLyric = ls.some((l) => l.kind === 'lyric');
    const open = () => out.push(label ? `{${startName}: ${label}}` : `{${startName}}`);
    if (!hasLyric && ls.every((l) => l.kind === 'chordsOnly' || l.kind === 'blank')) {
      // progression only → grid
      if (label) out.push(`{comment: ${label}}`);
      out.push('{start_of_grid}');
      for (const l of ls) if (l.kind === 'chordsOnly') out.push('| ' + l.text.split(' ').join(' | ') + ' |');
      out.push('{end_of_grid}', '');
      continue;
    }
    // mixed: emit lyric block, tabs as their own blocks
    let opened = false;
    let tabRun = false;
    const closeLyric = () => {
      if (opened) {
        out.push(`{${endName}}`);
        opened = false;
      }
    };
    const closeTab = () => {
      if (tabRun) {
        out.push('{end_of_tab}');
        tabRun = false;
      }
    };
    for (const l of ls) {
      if (l.kind === 'tab') {
        closeLyric();
        if (!tabRun) {
          out.push(label && !opened ? `{start_of_tab: ${label}}` : '{start_of_tab}');
          tabRun = true;
        }
        out.push(l.text);
        continue;
      }
      closeTab();
      if (!opened) {
        open();
        opened = true;
      }
      if (l.kind === 'blank') {
        out.push('');
        continue;
      }
      out.push(
        l.kind === 'chordsOnly'
          ? l.text
              .split(' ')
              .map((c) => `[${c}] `)
              .join('')
              .trimEnd()
          : l.text,
      );
    }
    closeTab();
    closeLyric();
    out.push('');
  }
  res.body =
    out
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim() + '\n';
  if (!res.chordCount) warnings.push('No chords were detected in the pasted text.');
  if (res.capo) res.body = res.body; // chords already shifted to sounding pitch
  void TAB_PLAIN;
  return res;
}

function normaliseTuning(s: string): string {
  const t = s.trim();
  if (/^standard/i.test(t)) return 'E A D G B E';
  const notes = t.match(/[A-G][#b]?/g);
  if (notes && notes.length === 6 && /^[A-Ga-g#b\s-]+$/.test(t)) return notes.join(' ');
  return t;
}

function normaliseKey(s: string): string {
  const m = /^([A-G][#b]?)\s*(m|min|minor)?/i.exec(s.trim());
  return m ? m[1] + (m[2] ? 'm' : '') : s.trim();
}
