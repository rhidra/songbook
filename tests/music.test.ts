import { describe, it, expect } from 'vitest';
import {
  parseChord,
  formatChord,
  transposeChord,
  displayChord,
  parseKey,
  formatKey,
  spellingForKey,
  guessKey,
  isChord,
  noteName,
  transposeText,
  soundingKey,
  prefFor,
} from '../src/core/music/chord';
import { rankCapo, shapeScore } from '../src/core/music/capo';
import { voicingsFor, parseDefine, describeChord, familyOf } from '../src/core/music/diagrams';

describe('chord parsing', () => {
  it('parses roots, accidentals, qualities and slash bass', () => {
    expect(parseChord('F#m7b5/C')).toEqual({ root: 6, suffix: 'm7b5', bass: 0, written: 'sharp' });
    expect(parseChord('Bbmaj7')?.root).toBe(10);
    expect(parseChord('Gsus4')?.suffix).toBe('sus4');
    expect(parseChord('E♭')?.root).toBe(3);
    expect(parseChord('Hello')).toBeNull();
    expect(parseChord('Am7/G')?.bass).toBe(7);
  });
  it('isChord rejects words', () => {
    expect(isChord('Am')).toBe(true);
    expect(isChord('Oh')).toBe(false);
    expect(isChord('Bad')).toBe(false);
    expect(isChord('Add9')).toBe(false);
  });
});

describe('transpose', () => {
  const chords = ['C', 'Dm7', 'G/B', 'F#m', 'Bbmaj7', 'Esus4', 'A7'];
  it('through all 12 semitones returns to the original', () => {
    for (const t of chords) {
      const c = parseChord(t)!;
      let x = c;
      for (let i = 0; i < 12; i++) x = transposeChord(x, 1);
      expect(x.root).toBe(c.root);
      expect(x.bass).toBe(c.bass);
      expect(x.suffix).toBe(c.suffix);
    }
  });
  it('every key, transposed up and back down, spells back to the same pitch', () => {
    for (let k = 0; k < 12; k++) {
      const key = { root: k, minor: false };
      const up = displayChord(formatChord({ root: k, suffix: '' }), { transpose: 5, capo: 0, key });
      const back = displayChord(up, { transpose: -5, capo: 0, key: { root: (k + 5) % 12, minor: false } });
      expect(parseChord(back)!.root).toBe(k);
    }
  });
  it('spells with flats in flat keys and sharps in sharp keys', () => {
    // C major up 5 -> F major: flats
    expect(displayChord('A#', { transpose: 0, capo: 0 })).toBe('A#');
    expect(transposeText('G', 3, parseKey('G'))).toBe('Bb');
    expect(transposeText('D', 3, parseKey('D'))).toBe('F');
    expect(transposeText('C', 1, parseKey('C'))).toBe('Db'); // Db major is a flat key
    expect(transposeText('G', 2, parseKey('G'))).toBe('A');
    expect(transposeText('E', 2, parseKey('E'))).toBe('F#'); // F# major is a sharp key
    expect(transposeText('Am', 3, parseKey('Am'))).toBe('Cm');
    expect(transposeText('C', 5, parseKey('C'))).toBe('F');
    expect(transposeText('D', 8, parseKey('D'))).toBe('Bb'); // Bb major
  });
  it('capo lowers shapes', () => {
    expect(displayChord('A', { transpose: 0, capo: 2, key: parseKey('A') })).toBe('G');
    expect(displayChord('B', { transpose: 0, capo: 2, key: parseKey('B') })).toBe('A');
    expect(displayChord('C#m', { transpose: 0, capo: 4, key: parseKey('C#m') })).toBe('Am');
    expect(displayChord('Bb', { transpose: 0, capo: 3, key: parseKey('Bb') })).toBe('G');
  });
  it('leaves non-chords alone', () => {
    expect(displayChord('N.C.', { transpose: 3, capo: 0 })).toBe('N.C.');
    expect(displayChord('*Riff', { transpose: 3, capo: 0 })).toBe('*Riff');
  });
});

describe('keys', () => {
  it('parses and formats', () => {
    expect(parseKey('F#m')).toMatchObject({ root: 6, minor: true });
    expect(parseKey('bb')).toMatchObject({ root: 10, minor: false });
    expect(parseKey('nope')).toBeNull();
    expect(formatKey(parseKey('Bb')!)).toBe('Bb');
    expect(formatKey({ root: 10, minor: false })).toBe('Bb');
    expect(formatKey({ root: 2, minor: true })).toBe('Dm');
  });
  it('spelling per key', () => {
    const flats = ['F', 'Bb', 'Eb', 'Ab', 'Db', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm'];
    const sharps = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'Am', 'Em', 'Bm', 'F#m', 'C#m', 'G#m'];
    flats.forEach((k) => expect(spellingForKey(parseKey(k)!)).toBe('flat'));
    sharps.forEach((k) => expect(spellingForKey(parseKey(k)!)).toBe('sharp'));
    expect(noteName(10, 'flat')).toBe('Bb');
    expect(noteName(10, 'sharp')).toBe('A#');
  });
  it('guessKey and sounding key helpers', () => {
    expect(guessKey([])).toBeNull();
    expect(guessKey([parseChord('Am')!, parseChord('F')!, parseChord('Am')!])).toMatchObject({ root: 9, minor: true });
    expect(guessKey([parseChord('C')!, parseChord('G7')!])).toMatchObject({ root: 0 });
    expect(soundingKey(parseKey('G'), 2)).toMatchObject({ root: 9 });
    expect(soundingKey(null, 2)).toBeNull();
    expect(prefFor(parseKey('F'))).toBe('flat');
    expect(prefFor(null, 'flat')).toBe('flat');
  });
});

describe('capo ranking', () => {
  it('prefers open shapes', () => {
    // Bb F Gm Eb in sounding key: capo 3 -> G D Em C
    const r = rankCapo(['Bb', 'F', 'Gm', 'Eb']);
    expect(r[0].capo).toBe(3);
    expect(r[0].shapes).toEqual(['G', 'D', 'Em', 'C']);
  });
  it('ties go to the lower fret', () => {
    const r = rankCapo(['G', 'C', 'D']);
    expect(r[0].capo).toBe(0);
  });
  it('scores open higher than barre', () => {
    expect(shapeScore(parseChord('G')!)).toBeGreaterThan(shapeScore(parseChord('F#')!));
    expect(shapeScore(parseChord('Bm')!)).toBeLessThan(shapeScore(parseChord('Em')!));
    expect(shapeScore(parseChord('Em9')!)).toBeGreaterThan(0.1);
  });
  it('handles empty input', () => {
    expect(rankCapo([])[0].capo).toBe(0);
  });
});

describe('diagrams', () => {
  it('has an open voicing for G and barre alternates', () => {
    const v = voicingsFor('G');
    expect(v[0].frets).toEqual([3, 2, 0, 0, 0, 3]);
    expect(v.length).toBeGreaterThan(1);
  });
  it('generates barre shapes for arbitrary roots', () => {
    const v = voicingsFor('F#m');
    expect(v[0].frets).toEqual([2, 4, 4, 2, 2, 2]);
    expect(v[0].barre).toBeTruthy();
  });
  it('approximates exotic qualities', () => {
    expect(voicingsFor('Cadd9')[0]).toBeTruthy();
    expect(familyOf('m9').exact).toBe(false);
    expect(familyOf('dim').family).toBe('m');
  });
  it('custom {define:} comes first', () => {
    const d = parseDefine('Gadd9 base-fret 1 frets 3 0 0 2 0 3')!;
    expect(voicingsFor('Gadd9', [d.voicing])[0].label).toBe('custom');
    expect(parseDefine('garbage')).toBeNull();
  });
  it('describes chords for screen readers', () => {
    expect(describeChord('G')).toBe('G major');
    expect(describeChord('F#m')).toBe('F sharp minor');
  });
});
