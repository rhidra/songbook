/**
 * Bar-line notation for lyric lines (see DECISIONS.md, "Beat view").
 *
 *   A- |[G]ma- _ zing |[G7]grace, _ how |[C]sweet _ the |[G]sound _
 *
 * - `|` starts a bar. Text before the first `|` is a pickup (it ends the bar before).
 * - Inside a bar, whitespace separates beats: one token per beat.
 * - `_` holds the previous syllable through that beat.
 * - `~` joins words sung on the same beat (`was~a` shows "was a").
 * - A chord is placed on the beat of the token it is attached to.
 *
 * A bar with fewer tokens than the time signature is padded with holds, except the
 * last bar of a line, which is shortened by the length of the next line's pickup so
 * the count stays continuous across lines.
 */

export interface Beat {
  chords: string[];
  /** displayed text, '' for a hold */
  text: string;
  hold: boolean;
  /** added by layout to fill the bar */
  pad?: boolean;
  /** beat number within the bar, 1-based */
  n: number;
}

export interface BeatBar {
  beats: Beat[];
  pickup: boolean;
  /** more tokens than the time signature allows */
  over: boolean;
}

export interface BeatLine {
  bars: BeatBar[];
}

/** Beats per bar from a `{time:}` value: the numerator (3/4 → 3, 6/8 → 6). Defaults to 4. */
export function beatsPerBar(time?: string): number {
  const m = /^\s*(\d+)\s*\/\s*\d+/.exec(time ?? '');
  const n = m ? parseInt(m[1], 10) : 4;
  return n >= 1 && n <= 16 ? n : 4;
}

/** Split on `|` outside chord brackets. */
export function splitBars(raw: string): string[] {
  const out: string[] = [];
  let cur = '';
  let depth = 0;
  for (const ch of raw) {
    if (ch === '[') depth++;
    else if (ch === ']') depth = Math.max(0, depth - 1);
    if (ch === '|' && depth === 0) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

/** True when a lyric line uses bar lines. */
export function hasBars(raw: string): boolean {
  return splitBars(raw).length > 1;
}

interface Tok {
  chords: string[];
  text: string;
  hold: boolean;
}

/** One token per beat. A chord standing alone attaches to the next token. */
export function beatTokens(seg: string): Tok[] {
  const words: { chords: string[]; text: string }[] = [];
  let cur: { chords: string[]; text: string } | null = null;
  for (let i = 0; i < seg.length; i++) {
    const ch = seg[i];
    if (ch === '[') {
      const end = seg.indexOf(']', i);
      const chord = end < 0 ? seg.slice(i + 1) : seg.slice(i + 1, end);
      (cur ??= { chords: [], text: '' }).chords.push(chord);
      i = end < 0 ? seg.length : end;
    } else if (/\s/.test(ch)) {
      if (cur) words.push(cur);
      cur = null;
    } else (cur ??= { chords: [], text: '' }).text += ch;
  }
  if (cur) words.push(cur);
  const out: Tok[] = [];
  let pending: string[] = [];
  words.forEach((w, i) => {
    if (!w.text && i < words.length - 1) {
      pending.push(...w.chords);
      return;
    }
    const hold = w.text === '_';
    out.push({ chords: [...pending, ...w.chords], text: hold ? '' : w.text.replace(/~/g, ' '), hold });
    pending = [];
  });
  return out;
}

function parseOne(raw: string): { pickup: Tok[]; bars: Tok[][] } {
  const segs = splitBars(raw);
  const pickup = beatTokens(segs[0]);
  let rest = segs.slice(1);
  if (rest.length && !rest[rest.length - 1].trim()) rest = rest.slice(0, -1);
  return { pickup, bars: rest.map(beatTokens) };
}

const toBeat = (t: Tok, n: number): Beat => ({ chords: t.chords, text: t.text, hold: t.hold, n });
const padBeat = (n: number): Beat => ({ chords: [], text: '', hold: true, pad: true, n });

/**
 * Lay out a run of lyric lines. `null` entries are lines without bars (or anything
 * that breaks the count); they come back as `null`.
 */
export function layoutBeats(raws: (string | null)[], perBar: number): (BeatLine | null)[] {
  const parsed = raws.map((r) => (r !== null && hasBars(r) ? parseOne(r) : null));
  return parsed.map((p, i) => {
    if (!p) return null;
    const next = parsed[i + 1];
    const nextPickup = next ? next.pickup.length : 0;
    const bars: BeatBar[] = [];
    if (p.pickup.length) {
      const k = p.pickup.length;
      bars.push({
        pickup: true,
        over: k >= perBar,
        beats: p.pickup.map((t, j) => toBeat(t, ((((perBar - k + j) % perBar) + perBar) % perBar) + 1)),
      });
    }
    p.bars.forEach((toks, j) => {
      const last = j === p.bars.length - 1;
      const target = last && nextPickup > 0 ? Math.max(1, perBar - nextPickup) : perBar;
      const beats = toks.map((t, b) => toBeat(t, b + 1));
      for (let b = beats.length; b < target; b++) beats.push(padBeat(b + 1));
      bars.push({ pickup: false, over: toks.length > perBar, beats });
    });
    return { bars };
  });
}

/** The last chord written on a lyric line (bars or not), or null. */
export function lastChordOf(raw: string): string | null {
  const all = [...raw.matchAll(/\[([^\]]*)\]/g)].map((m) => m[1]).filter((c) => c && !c.startsWith('*'));
  return all.length ? all[all.length - 1] : null;
}

/** Plain lyric text of a barred line, as it would be sung (for search, previews). */
export function beatLineText(raw: string): string {
  return raw
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\|/g, ' ')
    .split(/\s+/)
    .filter((w) => w && w !== '_')
    .map((w) => w.replace(/~/g, ' '))
    .join(' ')
    .replace(/- /g, '');
}

/**
 * A barred line as an ordinary chords-over-lyrics line: bar lines and holds are dropped,
 * `~` becomes a space and `ma- zing` is rejoined as `mazing`, each chord staying on its
 * syllable. A chord on a held beat moves to the next word.
 */
export function barsToPlain(raw: string): string {
  const parts = splitBars(raw);
  let out = '';
  let pending = '';
  let join = true; // no space needed before the next word
  for (const part of parts)
    for (const t of beatTokens(part)) {
      const chords = t.chords.map((c) => `[${c}]`).join('');
      if (!t.text) {
        pending += chords;
        continue;
      }
      const syl = t.text.endsWith('-');
      const word = syl ? t.text.slice(0, -1) : t.text;
      out += (join ? '' : ' ') + pending + chords + word;
      pending = '';
      join = syl;
    }
  return out + pending;
}
