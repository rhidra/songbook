/** Chord model: parsing, transposition and enharmonic spelling. Pure, no DOM. */

export type Accidental = 'sharp' | 'flat';

export interface Chord {
  /** pitch class 0-11 (C=0) */
  root: number;
  /** quality / extensions exactly as written, e.g. "m7", "sus4", "maj7(#11)" */
  suffix: string;
  /** slash bass pitch class */
  bass?: number;
  /** accidental style the chord was written with, when it had one */
  written?: Accidental;
}

const LETTER_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

export const CHORD_RE = /^([A-G])([#b♯♭]?)((?:maj|min|dim|aug|sus|add|alt|m|M|[+°ø-]|\d+|[#b♯♭]\d+|\([^)]*\))*)(?:\/([A-G])([#b♯♭]?))?$/;

function accShift(a: string): number {
  if (a === '#' || a === '♯') return 1;
  if (a === 'b' || a === '♭') return -1;
  return 0;
}
const mod12 = (n: number) => ((n % 12) + 12) % 12;

export function parseChord(text: string): Chord | null {
  const m = CHORD_RE.exec(text.trim());
  if (!m) return null;
  const [, letter, acc, suffix, bassLetter, bassAcc] = m;
  const chord: Chord = { root: mod12(LETTER_PC[letter] + accShift(acc)), suffix };
  if (acc) chord.written = accShift(acc) > 0 ? 'sharp' : 'flat';
  if (bassLetter) {
    chord.bass = mod12(LETTER_PC[bassLetter] + accShift(bassAcc));
    if (!chord.written && bassAcc) chord.written = accShift(bassAcc) > 0 ? 'sharp' : 'flat';
  }
  return chord;
}

export function isChord(text: string): boolean {
  return CHORD_RE.test(text.trim());
}

export function noteName(pc: number, pref: Accidental = 'sharp'): string {
  return (pref === 'flat' ? FLAT_NAMES : SHARP_NAMES)[mod12(pc)];
}

export function formatChord(c: Chord, pref: Accidental = 'sharp'): string {
  let s = noteName(c.root, pref) + c.suffix;
  if (c.bass !== undefined) s += '/' + noteName(c.bass, pref);
  return s;
}

export function transposeChord(c: Chord, semitones: number): Chord {
  return { ...c, root: mod12(c.root + semitones), bass: c.bass === undefined ? undefined : mod12(c.bass + semitones) };
}

// --- keys -----------------------------------------------------------------

export interface Key {
  root: number;
  minor: boolean;
  written?: Accidental;
}

export function parseKey(text: string | undefined | null): Key | null {
  if (!text) return null;
  const m = /^\s*([A-G])([#b♯♭]?)\s*(m|min|minor|-)?\s*$/i.exec(text.replace(/^([a-g])/, (x) => x.toUpperCase()));
  if (!m) return null;
  const root = mod12(LETTER_PC[m[1].toUpperCase()] + accShift(m[2]));
  const k: Key = { root, minor: !!m[3] };
  if (m[2]) k.written = accShift(m[2]) > 0 ? 'sharp' : 'flat';
  return k;
}

export function formatKey(k: Key, pref?: Accidental): string {
  return noteName(k.root, pref ?? spellingForKey(k)) + (k.minor ? 'm' : '');
}

// Major keys: flats for F, Bb, Eb, Ab, Db (F# is spelled with sharps). Minor: D, G, C, F, Bb, Eb.
const FLAT_MAJOR = new Set([5, 10, 3, 8, 1]);
const FLAT_MINOR = new Set([2, 7, 0, 5, 10, 3]);

export function spellingForKey(k: Key): Accidental {
  if (k.root === 6 && !k.minor && k.written === 'sharp') return 'sharp';
  return (k.minor ? FLAT_MINOR : FLAT_MAJOR).has(k.root) ? 'flat' : 'sharp';
}

export function transposeKey(k: Key, semitones: number): Key {
  return { root: mod12(k.root + semitones), minor: k.minor };
}

/** Guess a key from a chord sequence (first and last chord vote; last wins ties). */
export function guessKey(chords: Chord[]): Key | null {
  if (!chords.length) return null;
  const pick = (c: Chord): Key => ({ root: c.root, minor: /^m(?!aj)|^min|^-/.test(c.suffix), written: c.written });
  const first = pick(chords[0]);
  const last = pick(chords[chords.length - 1]);
  // Resolution chord is usually the tonic; prefer last unless it is a dominant-ish 7.
  return /^7|^9|^13/.test(chords[chords.length - 1].suffix) ? first : last;
}

// --- display ---------------------------------------------------------------

export interface DisplayOptions {
  transpose: number;
  capo: number;
  /** key the chords in the file are written in (for spelling) */
  key?: Key | null;
}

/** Sounding key after transposition. */
export function soundingKey(key: Key | null, transpose: number): Key | null {
  return key ? transposeKey(key, transpose) : null;
}

/** Accidental style for chords of a key (falls back to what the source used). */
export function prefFor(key: Key | null, fallback: Accidental = 'sharp'): Accidental {
  return key ? spellingForKey(key) : fallback;
}

/**
 * Chord text as displayed: chords in the file are sounding chords; the capo
 * lowers shapes by `capo` semitones, transpose raises everything.
 */
export function displayChord(text: string, opt: DisplayOptions): string {
  const c = parseChord(text);
  if (!c) return text;
  const shift = opt.transpose - opt.capo;
  if (shift === 0) return text;
  const shapesKey = opt.key ? transposeKey(opt.key, shift) : null;
  const pref = shapesKey ? spellingForKey(shapesKey) : (c.written ?? 'sharp');
  return formatChord(transposeChord(c, shift), pref);
}

export function transposeText(text: string, semitones: number, key?: Key | null): string {
  return displayChord(text, { transpose: semitones, capo: 0, key });
}
