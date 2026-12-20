/**
 * Guess bar lines from LRCLIB synced lyrics.
 *
 * LRC gives the start time of each sung line, nothing finer. With the tempo we put
 * each line start on a beat grid, pick where bar 1 falls, and spread the words of a
 * line evenly over the first ~3/4 of its beats. The result is a starting point for
 * the editor, not a transcription: syllable placement inside a line and the position
 * of beat 1 are guesses.
 */
import { hasBars } from '../chordpro/beats';

export interface LrcLine {
  /** seconds */
  time: number;
  text: string;
}

/** Parse `[mm:ss.xx] text`, several timestamps per line allowed, metadata tags skipped. */
export function parseLrc(src: string): LrcLine[] {
  const out: LrcLine[] = [];
  for (const raw of src.replace(/\r\n?/g, '\n').split('\n')) {
    const stamps: number[] = [];
    let rest = raw;
    let m: RegExpExecArray | null;
    while ((m = /^\s*\[(\d+):(\d{1,2})(?:[.:](\d{1,3}))?\]/.exec(rest))) {
      const frac = m[3] ? parseInt(m[3], 10) / 10 ** m[3].length : 0;
      stamps.push(parseInt(m[1], 10) * 60 + parseInt(m[2], 10) + frac);
      rest = rest.slice(m[0].length);
    }
    // word-level (enhanced LRC) tags: drop them
    const text = rest.replace(/<\d+:\d{1,2}(?:[.:]\d{1,3})?>/g, '').trim();
    for (const t of stamps) out.push({ time: t, text });
  }
  return out.sort((a, b) => a.time - b.time);
}

const words = (s: string) =>
  s
    .replace(/\[[^\]]*\]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9'\s]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

function similarity(a: string, b: string): number {
  const wa = words(a);
  const wb = words(b);
  if (!wa.length || !wb.length) return 0;
  const sb = new Set(wb);
  const common = wa.filter((w) => sb.has(w)).length;
  return (2 * common) / (wa.length + wb.length);
}

/** Fine-tune the tempo (±3%) and find the beat grid offset that best fits the line starts. */
export function fitGrid(times: number[], bpm: number): { period: number; t0: number } {
  // try the stated tempo first, then widen; a nudge must fit clearly better to win
  const steps = [0];
  for (let i = 1; i <= 12; i++) steps.push(i * 0.0025, -i * 0.0025);
  let best = { r: -1, period: 60 / bpm, t0: times[0] ?? 0 };
  for (const s of steps) {
    const period = 60 / (bpm * (1 + s));
    let x = 0;
    let y = 0;
    for (const t of times) {
      const a = (2 * Math.PI * t) / period;
      x += Math.cos(a);
      y += Math.sin(a);
    }
    const r = Math.hypot(x, y) / Math.max(1, times.length);
    if (r > best.r + 0.02) best = { r, period, t0: (Math.atan2(y, x) / (2 * Math.PI)) * period };
  }
  return { period: best.period, t0: best.t0 };
}

interface Unit {
  chords: string[];
  text: string;
}

/** Words of a lyric line with their chords; a chord inside a word splits it into syllables. */
export function lineUnits(raw: string): Unit[] {
  const out: Unit[] = [];
  let pending: string[] = [];
  for (const word of raw.trim().split(/\s+/).filter(Boolean)) {
    const parts = word.split(/(\[[^\]]*\])/).filter(Boolean);
    let cur = null as Unit | null;
    for (const p of parts) {
      if (p.startsWith('[')) {
        if (cur && cur.text) {
          out.push({ ...cur, text: cur.text + '-' });
          cur = null;
        }
        pending.push(p.slice(1, -1));
      } else {
        cur = { chords: pending, text: (cur?.text ?? '') + p };
        pending = [];
      }
    }
    if (cur) out.push(cur);
  }
  // chords after the last word sit on a beat of their own
  if (pending.length) out.push({ chords: pending, text: '' });
  return out;
}

export interface GuessResult {
  lines: string[];
  /** lyric lines that got bar lines */
  matched: number;
  /** lyric lines considered */
  total: number;
}

/**
 * Add bar lines to the lyric lines of a ChordPro body (array of lines). Directives,
 * tab/grid blocks, chord-only lines and lines that already have bars are left alone.
 */
export function guessBeatLines(body: string[], synced: string, opts: { bpm: number; perBar: number }): GuessResult {
  const lrc = parseLrc(synced);
  const { perBar } = opts;
  const result = [...body];
  if (!lrc.length || !(opts.bpm > 0)) return { lines: result, matched: 0, total: 0 };
  const { period, t0 } = fitGrid(
    lrc.filter((l) => l.text).map((l) => l.time),
    opts.bpm,
  );
  const beatOf = (t: number) => Math.round((t - t0) / period);

  // 1. match body lyric lines to LRC lines, in order
  const targets: { idx: number; lrc: number }[] = [];
  let verbatim = false;
  let total = 0;
  let ptr = 0;
  body.forEach((raw, idx) => {
    const t = raw.trim();
    if (/^\{\s*(start_of_(tab|grid)|sot|sog|x_notes)\b/i.test(t)) verbatim = true;
    if (/^\{\s*(end_of_(tab|grid)|eot|eog|x_end_notes)\b/i.test(t)) verbatim = false;
    if (verbatim || !t || t.startsWith('{') || t.startsWith('#') || hasBars(t) || !words(t).length) return;
    total++;
    for (let k = ptr; k < Math.min(lrc.length, ptr + 6); k++) {
      if (lrc[k].text && similarity(t, lrc[k].text) >= 0.6) {
        targets.push({ idx, lrc: k });
        ptr = k + 1;
        return;
      }
    }
  });
  if (!targets.length) return { lines: result, matched: 0, total };

  // 2. place the words of each line on beats
  const placed = targets.map(({ idx, lrc: k }) => {
    const units = lineUnits(body[idx]);
    const start = beatOf(lrc[k].time);
    const nextT = lrc.slice(k + 1).find((l) => l.time > lrc[k].time)?.time;
    let next = nextT !== undefined ? beatOf(nextT) : start + Math.max(perBar, units.length * 2);
    if (next <= start) next = start + Math.max(1, units.length);
    const length = next - start;
    const sung = Math.max(1, Math.min(length, Math.round(length * 0.75)));

    const slots = new Map<number, Unit[]>();
    let prev = -1;
    units.forEach((u, j) => {
      let b = start + Math.floor((j * sung) / units.length);
      // a chord change gets its own beat when there is room before the next word
      if (u.chords.length && b === prev) {
        const nb = start + Math.floor(((j + 1) * sung) / units.length);
        if (b + 1 < Math.min(nb, start + length)) b = b + 1;
      }
      if (!slots.has(b)) slots.set(b, []);
      slots.get(b)!.push(u);
      prev = b;
    });
    return { idx, start, next, slots };
  });

  // 3. where does beat 1 fall? Chords mostly change on beat 1, and lines start on it
  //    or just before it (a pickup).
  let phase = 0;
  let bestScore = -1;
  for (let ph = 0; ph < perBar; ph++) {
    const pos = (b: number) => (((b - ph) % perBar) + perBar) % perBar;
    let score = 0;
    for (const { start, slots } of placed) {
      const p = pos(start);
      score += p === 0 ? 3 : p === perBar - 1 ? 2 : p === perBar - 2 && perBar > 2 ? 1 : 0;
      for (const [b, us] of slots) if (pos(b) === 0 && us.some((u) => u.chords.length)) score += 4;
    }
    if (score > bestScore) {
      bestScore = score;
      phase = ph;
    }
  }
  const isDown = (b: number) => (((b - phase) % perBar) + perBar) % perBar === 0;
  const barEndAfter = (b: number) => {
    let x = b + 1;
    while (!isDown(x)) x++;
    return x;
  };

  // 4. write the bars
  for (const { idx, start, next, slots } of placed) {
    const lastWord = Math.max(...slots.keys());
    const barEnd = barEndAfter(lastWord);
    // stop after one empty bar: longer gaps are instrumental breaks
    const end = next <= barEnd + perBar ? next : barEnd;

    const toks: string[] = [];
    for (let b = start; b < end; b++) {
      if (isDown(b)) toks.push('|');
      const us = slots.get(b);
      if (!us) {
        toks.push('_');
        continue;
      }
      const chords = us.flatMap((u) => u.chords);
      const text = us
        .map((u) => u.text)
        .filter(Boolean)
        .join('~');
      // a chord with no word is a chord on a held beat
      toks.push(chords.map((c) => `[${c}]`).join('') + (text || '_'));
    }
    // a line that never crosses beat 1 still needs a bar line to be read as beats
    if (!toks.includes('|')) toks.push('|');
    result[idx] = toks.join(' ').replace(/\| /g, '|');
  }
  return { lines: result, matched: targets.length, total };
}
