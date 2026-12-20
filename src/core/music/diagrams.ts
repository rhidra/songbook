import { parseChord, formatChord, type Chord } from './chord';

/** frets per string, low E → high e. -1 muted, 0 open, n = absolute fret. */
export interface Voicing {
  frets: number[];
  /** lowest fret shown in the diagram window (1 = nut) */
  baseFret: number;
  barre?: { fret: number; from: number; to: number };
  label: string; // "open", "E-shape barre"...
  approx?: boolean; // quality approximated
}

const x = -1;
const OPEN_SHAPES: Record<string, number[]> = {
  C: [x, 3, 2, 0, 1, 0],
  C7: [x, 3, 2, 3, 1, 0],
  Cmaj7: [x, 3, 2, 0, 0, 0],
  Cadd9: [x, 3, 2, 0, 3, 0],
  D: [x, x, 0, 2, 3, 2],
  Dm: [x, x, 0, 2, 3, 1],
  D7: [x, x, 0, 2, 1, 2],
  Dmaj7: [x, x, 0, 2, 2, 2],
  Dm7: [x, x, 0, 2, 1, 1],
  Dsus2: [x, x, 0, 2, 3, 0],
  Dsus4: [x, x, 0, 2, 3, 3],
  E: [0, 2, 2, 1, 0, 0],
  Em: [0, 2, 2, 0, 0, 0],
  E7: [0, 2, 0, 1, 0, 0],
  Em7: [0, 2, 0, 0, 0, 0],
  Emaj7: [0, 2, 1, 1, 0, 0],
  Esus4: [0, 2, 2, 2, 0, 0],
  F: [1, 3, 3, 2, 1, 1],
  Fmaj7: [x, x, 3, 2, 1, 0],
  G: [3, 2, 0, 0, 0, 3],
  G7: [3, 2, 0, 0, 0, 1],
  Gmaj7: [3, 2, 0, 0, 0, 2],
  G6: [3, 2, 0, 0, 0, 0],
  A: [x, 0, 2, 2, 2, 0],
  Am: [x, 0, 2, 2, 1, 0],
  A7: [x, 0, 2, 0, 2, 0],
  Am7: [x, 0, 2, 0, 1, 0],
  Amaj7: [x, 0, 2, 1, 2, 0],
  Asus2: [x, 0, 2, 2, 0, 0],
  Asus4: [x, 0, 2, 2, 3, 0],
  B7: [x, 2, 1, 2, 0, 2],
};

type Family = '' | 'm' | '7' | 'm7' | 'maj7' | 'sus4' | 'sus2' | '5' | '6' | 'm6';

/** relative offsets: E-shape (root on low E) and A-shape (root on A) */
const E_SHAPE: Record<Family, number[]> = {
  '': [0, 2, 2, 1, 0, 0],
  m: [0, 2, 2, 0, 0, 0],
  '7': [0, 2, 0, 1, 0, 0],
  m7: [0, 2, 0, 0, 0, 0],
  maj7: [0, 2, 1, 1, 0, 0],
  sus4: [0, 2, 2, 2, 0, 0],
  sus2: [0, 2, 4, 4, 0, 0],
  '5': [0, 2, 2, x, x, x],
  '6': [0, 2, 2, 1, 2, 0],
  m6: [0, 2, 2, 0, 2, 0],
};
const A_SHAPE: Record<Family, number[]> = {
  '': [x, 0, 2, 2, 2, 0],
  m: [x, 0, 2, 2, 1, 0],
  '7': [x, 0, 2, 0, 2, 0],
  m7: [x, 0, 2, 0, 1, 0],
  maj7: [x, 0, 2, 1, 2, 0],
  sus4: [x, 0, 2, 2, 3, 0],
  sus2: [x, 0, 2, 2, 0, 0],
  '5': [x, 0, 2, 2, x, x],
  '6': [x, 0, 2, 2, 2, 2],
  m6: [x, 0, 2, 2, 1, 2],
};

const E_PC = 4;
const A_PC = 9;

export function familyOf(suffix: string): { family: Family; exact: boolean } {
  const s = suffix.replace(/\(.*\)/, '');
  if (s === '') return { family: '', exact: true };
  if (s === 'm' || s === 'min' || s === '-') return { family: 'm', exact: true };
  if (s === '7') return { family: '7', exact: true };
  if (/^(m|min|-)7$/.test(s)) return { family: 'm7', exact: true };
  if (/^(maj7|M7|Δ)$/.test(s)) return { family: 'maj7', exact: true };
  if (s === 'sus4' || s === 'sus') return { family: 'sus4', exact: true };
  if (s === 'sus2') return { family: 'sus2', exact: true };
  if (s === '5') return { family: '5', exact: true };
  if (s === '6') return { family: '6', exact: true };
  if (/^(m|min)6$/.test(s)) return { family: 'm6', exact: true };
  // approximations
  if (/^(maj|M)/.test(s)) return { family: 'maj7', exact: false };
  if (/^(m|min|-|dim|°|ø)/.test(s)) return { family: /7|9|11|13/.test(s) ? 'm7' : 'm', exact: false };
  if (/^sus2/.test(s)) return { family: 'sus2', exact: false };
  if (/^sus/.test(s)) return { family: 'sus4', exact: false };
  if (/7|9|11|13/.test(s)) return { family: '7', exact: false };
  return { family: '', exact: false }; // add9, 6/9, aug, etc.
}

function window(frets: number[]): { baseFret: number } {
  const played = frets.filter((f) => f > 0);
  const max = played.length ? Math.max(...played) : 0;
  const min = played.length ? Math.min(...played) : 1;
  const baseFret = max <= 5 ? 1 : min;
  return { baseFret };
}

function barreOf(frets: number[]): Voicing['barre'] | undefined {
  const min = Math.min(...frets.filter((f) => f > 0));
  if (!isFinite(min)) return undefined;
  const idx = frets.map((f, i) => (f === min ? i : -1)).filter((i) => i >= 0);
  if (idx.length >= 3 && frets.filter((f) => f === 0).length === 0) return { fret: min, from: idx[0], to: idx[idx.length - 1] };
  return undefined;
}

/** All known voicings for a chord, best first. `custom` come from {define:}. */
export function voicingsFor(chordText: string, custom?: Voicing[]): Voicing[] {
  const out: Voicing[] = [...(custom ?? [])];
  const c = parseChord(chordText);
  if (!c) return out;
  const { family, exact } = familyOf(c.suffix);
  const name = formatChord({ root: c.root, suffix: family }, 'sharp');
  const flat = formatChord({ root: c.root, suffix: family }, 'flat');
  const open = OPEN_SHAPES[name] ?? OPEN_SHAPES[flat];
  const slashNote = c.bass !== undefined && c.bass !== c.root;
  if (open && !slashNote) out.push({ frets: open, ...window(open), barre: barreOf(open), label: 'open', approx: !exact });
  for (const [shape, tpl, pc, label] of [
    [E_SHAPE, E_SHAPE[family], E_PC, 'E-shape barre'],
    [A_SHAPE, A_SHAPE[family], A_PC, 'A-shape barre'],
  ] as const) {
    void shape;
    const off = (c.root - pc + 12) % 12;
    // avoid fret 0 duplicates of open shapes and unreachable positions
    if (off === 0 && open) continue;
    let frets = tpl.map((f) => (f < 0 ? f : f + off));
    if (off === 0) frets = tpl.slice();
    if (Math.max(...frets) > 15) continue;
    out.push({ frets, ...window(frets), barre: off > 0 ? barreOf(frets) : undefined, label, approx: !exact });
  }
  return out;
}

/** Parse a ChordPro `{define: Name base-fret N frets x 3 2 0 1 0}` argument. */
export function parseDefine(value: string): { name: string; voicing: Voicing } | null {
  const m = /^(\S+)\s+(?:base-fret\s+(\d+)\s+)?frets\s+((?:[x\d-]+\s*){6})/i.exec(value.trim());
  if (!m) return null;
  const frets = m[3]
    .trim()
    .split(/\s+/)
    .map((t) => (/^[xX-]$/.test(t) ? -1 : parseInt(t, 10)));
  if (frets.length !== 6 || frets.some(Number.isNaN)) return null;
  const baseFret = m[2] ? parseInt(m[2], 10) : 1;
  const abs = baseFret > 1 ? frets.map((f) => (f > 0 ? f + baseFret - 1 : f)) : frets;
  return { name: m[1], voicing: { frets: abs, ...window(abs), barre: barreOf(abs), label: 'custom' } };
}

export function describeChord(chordText: string): string {
  const c = parseChord(chordText);
  if (!c) return chordText;
  const { family } = familyOf(c.suffix);
  const q: Record<string, string> = {
    '': 'major',
    m: 'minor',
    '7': 'dominant 7',
    m7: 'minor 7',
    maj7: 'major 7',
    sus4: 'suspended 4',
    sus2: 'suspended 2',
    '5': 'power chord',
    '6': 'major 6',
    m6: 'minor 6',
  };
  const note = formatChord({ root: c.root, suffix: '' }, 'sharp').replace('#', ' sharp');
  return `${note} ${q[family] ?? c.suffix}`;
}
