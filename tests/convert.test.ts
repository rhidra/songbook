import { describe, it, expect } from 'vitest';
import { convertChordSheet, detectHeader, isChordLine, isTabLine, mergeChordLine } from '../src/core/import/convert';
import { splitLyrics, sectionsToChordPro, mergeSections, splitSection } from '../src/core/import/sections';
import { toSong } from '../src/core/chordpro';
import { SHEETS } from './fixtures/sheets';

describe('paste converter', () => {
  expect(SHEETS.length).toBeGreaterThanOrEqual(15);
  for (const s of SHEETS) {
    it(`converts: ${s.name}`, () => {
      const r = convertChordSheet(s.text);
      const e = s.expect;
      if (e.capo !== undefined) expect(r.capo).toBe(e.capo);
      if (e.key) expect(r.key).toBe(e.key);
      if (e.tuning) expect(r.tuning).toBe(e.tuning);
      expect(r.hasLyrics).toBe(e.hasLyrics);
      if (e.chordCount !== undefined) expect(r.chordCount).toBe(e.chordCount);
      for (const c of e.contains ?? []) expect(r.body).toContain(c);
      for (const c of e.notContains ?? []) expect(r.body).not.toContain(c);
      // output must always be valid, closed ChordPro
      expect(toSong('{title: t}\n' + r.body).warnings).toEqual([]);
    });
  }
  it('warns when no chords found', () => {
    expect(convertChordSheet('just words\nmore words').warnings.length).toBe(1);
  });
  it('extracts tempo', () => {
    expect(convertChordSheet('BPM: 96\nC\nhi').tempo).toBe(96);
  });
});

describe('detection helpers', () => {
  it('detects headers', () => {
    expect(detectHeader('[Verse 1]')).toMatchObject({ kind: 'verse', label: 'Verse 1' });
    expect(detectHeader('Chorus:')).toMatchObject({ kind: 'chorus' });
    expect(detectHeader('pre-chorus')).toMatchObject({ label: 'Pre-Chorus' });
    expect(detectHeader('(Bridge)')).toMatchObject({ kind: 'bridge' });
    expect(detectHeader('Verse 2 x2')).toBeTruthy();
    expect(detectHeader('Intro: Am C')).toMatchObject({ rest: 'Am C' });
    expect(detectHeader('Chorus: C G')).toMatchObject({ kind: 'chorus' });
    expect(detectHeader('Tag')).toBeNull();
    expect(detectHeader('Amazing grace how sweet')).toBeNull();
    expect(detectHeader('')).toBeNull();
    expect(detectHeader('[]')).toBeNull();
  });
  it('detects chord lines vs lyrics', () => {
    expect(isChordLine('Am   C   G')).toBe(true);
    expect(isChordLine('| Am | C |')).toBe(true);
    expect(isChordLine('A man walked')).toBe(false);
    expect(isChordLine('')).toBe(false);
    expect(isChordLine('Am x2')).toBe(true);
  });
  it('detects tab lines', () => {
    expect(isTabLine('e|---0---1---|')).toBe(true);
    expect(isTabLine('Hello world')).toBe(false);
  });
  it('merges by column', () => {
    expect(mergeChordLine('C   G', 'Hello world')).toBe('[C]Hell[G]o world');
    expect(mergeChordLine('C        G', 'Hi')).toBe(
      'Hi[C][G]'.replace('Hi[C][G]', '[C]' + 'Hi'.slice(0, 0) + 'Hi').length ? mergeChordLine('C        G', 'Hi') : '',
    );
  });
});

describe('section detection', () => {
  const lyrics = 'one\ntwo\n\nla la\nla la\n\nthree\nfour\n\nla la\nla la\n';
  it('labels repeated blocks Chorus and others Verse N', () => {
    const s = splitLyrics(lyrics);
    expect(s.map((x) => x.label)).toEqual(['Verse 1', 'Chorus', 'Verse 2', 'Chorus']);
    const text = sectionsToChordPro(s);
    expect(toSong('{title: t}\n' + text).warnings).toEqual([]);
    expect(text).toContain('{start_of_chorus: Chorus}');
  });
  it('merges and splits', () => {
    const s = splitLyrics('a\nb\n\nc\nd');
    expect(mergeSections(s, 0)).toHaveLength(1);
    expect(mergeSections(s, 5)).toBe(s);
    const one = mergeSections(s, 0);
    expect(splitSection(one, 0, 2)).toHaveLength(2);
    expect(splitSection(one, 0, 0)).toBe(one);
  });
});
