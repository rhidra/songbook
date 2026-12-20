import { parseChord, transposeChord, formatChord, type Chord } from './chord';

/** Open-position shapes that are easy to play (pitch class root + suffix). */
const OPEN = new Set([
  'C',
  'C7',
  'Cmaj7',
  'Cadd9',
  'D',
  'Dm',
  'D7',
  'Dmaj7',
  'Dm7',
  'Dsus2',
  'Dsus4',
  'E',
  'Em',
  'E7',
  'Em7',
  'Emaj7',
  'Esus4',
  'G',
  'G7',
  'Gmaj7',
  'G6',
  'A',
  'Am',
  'A7',
  'Am7',
  'Amaj7',
  'Asus2',
  'Asus4',
  'B7',
  'Fmaj7',
  'Cmaj9',
  'Dsus',
  'Asus',
  'Esus',
  'A5',
  'E5',
  'D5',
  'G5',
  'C5',
]);

/** Playability of one chord shape, 0 (awkward) to 1 (open). */
export function shapeScore(c: Chord): number {
  const base = formatChord({ ...c, bass: undefined }, 'sharp');
  const flatBase = formatChord({ ...c, bass: undefined }, 'flat');
  if (OPEN.has(base) || OPEN.has(flatBase)) return c.bass !== undefined ? 0.85 : 1;
  // normalise extended qualities to see if an open parent exists
  const simple = simplifySuffix(c.suffix);
  const sBase = formatChord({ root: c.root, suffix: simple }, 'sharp');
  if (OPEN.has(sBase)) return 0.75;
  // barre chords on the E/A string are playable but worse; black-key roots are worst
  const black = [1, 3, 6, 8, 10].includes(c.root);
  return black ? 0.1 : 0.3;
}

function simplifySuffix(s: string): string {
  if (/^m(?!aj)/.test(s)) return 'm';
  if (/^maj/.test(s)) return 'maj7';
  if (/^(sus2|sus4)/.test(s)) return s.slice(0, 4);
  if (/^7|^9|^11|^13/.test(s)) return '7';
  return '';
}

export interface CapoOption {
  capo: number;
  score: number;
  /** shape names for the given chords */
  shapes: string[];
}

/**
 * Rank capo positions 0..maxCapo for sounding chords. Open shapes score high,
 * barre shapes low; ties go to the lower fret.
 */
export function rankCapo(soundingChords: string[], maxCapo = 7): CapoOption[] {
  const parsed = soundingChords.map(parseChord).filter((c): c is Chord => !!c);
  if (!parsed.length) return [{ capo: 0, score: 0, shapes: [] }];
  const counts = new Map<string, { c: Chord; n: number }>();
  for (const c of parsed) {
    const k = formatChord(c);
    const e = counts.get(k);
    if (e) e.n++;
    else counts.set(k, { c, n: 1 });
  }
  const out: CapoOption[] = [];
  for (let capo = 0; capo <= maxCapo; capo++) {
    let total = 0;
    let weight = 0;
    const shapes: string[] = [];
    for (const { c, n } of counts.values()) {
      const shape = transposeChord(c, -capo);
      total += shapeScore(shape) * n;
      weight += n;
      shapes.push(formatChord(shape, [1, 3, 6, 8, 10].includes(shape.root) ? 'flat' : 'sharp'));
    }
    out.push({ capo, score: total / weight, shapes });
  }
  return out.sort((a, b) => b.score - a.score || a.capo - b.capo);
}
