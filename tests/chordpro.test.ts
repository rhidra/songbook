import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  parse,
  serialize,
  toSong,
  setMeta,
  setDirective,
  setLyricLine,
  replaceLine,
  parseLyricLine,
  formatLyricLine,
  distinctChords,
  allChords,
  buildHeader,
  songFileName,
  slugify,
  parseStrum,
  gridChords,
  STATUSES,
} from '../src/core/chordpro';

const sample = readFileSync(new URL('./fixtures/sample.cho', import.meta.url), 'utf8');

describe('round trip', () => {
  const cases: [string, string][] = [
    ['sample file', sample],
    ['CRLF', 'a\r\nb\r\n{title: X}\r\n'],
    ['mixed eol and no trailing newline', 'a\nb\r\nc'],
    ['empty', ''],
    ['only newline', '\n'],
    ['weird spacing and unknown directives', '  {  weird : yes  }  \n\n\n{x_unknown}\n\t[C]tab\n'],
    ['unclosed block', '{start_of_verse}\n[C]hi\n'],
  ];
  for (const [name, text] of cases) {
    it(`preserves ${name} byte for byte`, () => {
      expect(serialize(parse(text))).toBe(text);
    });
  }
  it('survives metadata edits with unknown directives and comments intact', () => {
    let t = setMeta(sample, 'transpose', 3);
    t = setDirective(t, 'capo', 2);
    t = setMeta(t, 'last_practiced', '2026-12-21');
    expect(t).toContain('{x_custom_thing: keep me}');
    expect(t).toContain('# a hand-written comment   \n');
    expect(t).toContain('{key: G}'); // key never rewritten
    expect(t).toContain('{meta: transpose 3}');
    expect(t).toContain('{capo: 2}');
    expect(t).toContain('{meta: last_practiced 2026-12-21}');
    // everything outside the edited lines is identical
    const strip = (s: string) =>
      s
        .split('\n')
        .filter((l) => !/transpose|capo|last_practiced/.test(l))
        .join('\n');
    expect(strip(t)).toBe(strip(sample));
  });
});

describe('toSong', () => {
  const song = toSong(sample);
  it('reads metadata', () => {
    expect(song.meta).toMatchObject({
      title: 'Amazing Grace',
      artist: 'Traditional',
      key: 'G',
      capo: 0,
      tempo: 72,
      time: '3/4',
      tuning: 'E A D G B E',
      status: 'learning',
      strum: 'D.DU.UDU',
      strumGrid: 8,
      added: '2026-12-20',
    });
    expect(song.warnings).toEqual([]);
  });
  it('builds blocks', () => {
    expect(song.blocks.map((b) => b.kind)).toEqual(['loose', 'grid', 'verse', 'chorus', 'tab']);
    expect(song.blocks[2].label).toBe('Verse 1');
    expect(song.blocks[2].strum).toBe('D.DU.UDU');
    expect(song.blocks[4].label).toBe('Riff');
    expect(song.notes).toBe('Keep the strumming hand moving.');
  });
  it('first block holds the intro comment as a loose block', () => {
    // "{comment: Intro x2}" before the grid is a loose block
    expect(toSong(sample).blocks.length).toBe(5);
  });
  it('lists chords in order of first use', () => {
    expect(distinctChords(song)).toEqual(['G', 'C', 'D', 'G7', 'Em']);
    expect(allChords(song).length).toBeGreaterThan(8);
  });
  it('warns on problems', () => {
    expect(toSong('{start_of_verse}\n[C]x').warnings.length).toBe(2);
    expect(toSong('{title: T}\n{x_notes}\nhi').warnings.some((w) => w.includes('x_notes'))).toBe(true);
  });
  it('clamps transpose, ignores bad status', () => {
    const s = toSong('{meta: transpose 40}\n{meta: status bogus}\n{capo: 99}');
    expect(s.meta.transpose).toBe(11);
    expect(s.meta.status).toBe('learning');
    expect(s.meta.capo).toBe(12);
  });
  it('supports short directive names and defines', () => {
    const s = toSong('{t: Foo}\n{soc}\n[C]la\n{eoc}\n{define: Gadd9 base-fret 1 frets 3 0 0 2 0 3}');
    expect(s.meta.title).toBe('Foo');
    expect(s.blocks[0].kind).toBe('chorus');
    expect(s.meta.defines.Gadd9).toBeTruthy();
  });
});

describe('lyric lines', () => {
  it('parses and formats segments losslessly', () => {
    for (const l of ['[C]Hello [G]world', 'no chords', '[C][G]', 'lead [Am]in', '']) {
      expect(formatLyricLine(parseLyricLine(l))).toBe(l);
    }
    expect(parseLyricLine('lead [Am]in')).toEqual([
      { chord: null, text: 'lead ' },
      { chord: 'Am', text: 'in' },
    ]);
  });
  it('edits a single line', () => {
    const doc = parse(sample);
    const idx = doc.lines.findIndex((l) => l.raw.startsWith('That'));
    const out = setLyricLine(sample, idx, [{ chord: 'A', text: 'changed' }]);
    expect(out).toContain('[A]changed\n');
    expect(replaceLine(out, idx, 'x')).toContain('\nx\n');
    expect(replaceLine(out, 9999, 'x')).toBe(out);
    expect(setLyricLine(out, 9999, [])).toBe(out);
  });
});

describe('header helpers', () => {
  it('inserts into a file without the field, removes on null', () => {
    let t = '{title: A}\n{artist: B}\n\n[C]hi\n';
    t = setDirective(t, 'capo', 3);
    expect(t).toBe('{title: A}\n{artist: B}\n{capo: 3}\n\n[C]hi\n');
    t = setDirective(t, 'capo', null);
    expect(t).toBe('{title: A}\n{artist: B}\n\n[C]hi\n');
    expect(setMeta('{title: A}', 'status', 'polished')).toBe('{title: A}\n{meta: status polished}\n');
    expect(setMeta('', 'x', 1)).toBe('{meta: x 1}\n');
    expect(setMeta('{meta: x 1}\n', 'x', null)).toBe('');
  });
  it('builds a header and file names', () => {
    const h = buildHeader({
      title: 'T',
      artist: 'A',
      key: 'C',
      capo: 2,
      tempo: 90,
      time: '4/4',
      tuning: 'E A D G B E',
      strum: 'D.D',
      songsterrUrl: 'u',
      lrclibId: 5,
      added: '2026-01-01',
    });
    expect(toSong(h).meta).toMatchObject({ title: 'T', capo: 2, tempo: 90, songsterrUrl: 'u', lrclibId: '5' });
    expect(songFileName('Oasis', 'Wonderwall')).toBe('oasis--wonderwall.cho');
    expect(songFileName('Beyoncé', "What's Up? & more")).toBe('beyonce--what-s-up-and-more.cho');
    expect(songFileName('', '')).toBe('unknown--untitled.cho');
    expect(slugify('  --Hi--  ')).toBe('hi');
    expect(parseStrum('D.D U')).toEqual(['D', '.', 'D', 'U']);
    expect(parseStrum(undefined)).toEqual([]);
    expect(gridChords('| Em7 . . . | G . x2 | %')).toEqual(['Em7', 'G']);
    expect(STATUSES).toHaveLength(4);
  });
});

import { lineChords, buildSegments, editChordAt, setSectionStrum, recentChords } from '../src/core/chordpro';
import { search, searchScore, editDistance } from '../src/core/search';

describe('chord editing', () => {
  const t = '{title: x}\n{start_of_verse}\n[C]Hello [G]world again\n{end_of_verse}\n';
  it('round-trips marks', () => {
    const { text, marks } = lineChords(parseLyricLine('[C]Hello [G]world'));
    expect(text).toBe('Hello world');
    expect(formatLyricLine(buildSegments(text, marks))).toBe('[C]Hello [G]world');
    expect(formatLyricLine(buildSegments('abc', []))).toBe('abc');
  });
  it('adds, changes and removes a chord', () => {
    let o = editChordAt(t, 2, 12, 'Am');
    expect(o).toContain('[C]Hello [G]world [Am]again');
    o = editChordAt(o, 2, 0, 'Cmaj7');
    expect(o).toContain('[Cmaj7]Hello');
    o = editChordAt(o, 2, 6, null);
    expect(o).toContain('[Cmaj7]Hello world [Am]again');
    expect(editChordAt(t, 99, 0, 'C')).toBe(t);
    expect(editChordAt('plain', 0, 0, 'C')).toBe('[C]plain');
  });
  it('sets and clears a section strum override', () => {
    const o = setSectionStrum(t, 1, 'D.DU');
    expect(o).toContain('{start_of_verse}\n{x_strum: D.DU}\n[C]Hello');
    expect(setSectionStrum(o, 1, 'UUUU')).toContain('{x_strum: UUUU}');
    expect(setSectionStrum(o, 1, null)).toBe(t);
    expect(setSectionStrum(t, 1, null)).toBe(t);
  });
  it('tracks recent chords', () => {
    expect(recentChords(['A', 'B', 'C'], 'B')).toEqual(['B', 'A', 'C']);
    expect(recentChords(['A'], 'Z', 1)).toEqual(['Z']);
  });
});

describe('search', () => {
  const items = [
    { title: 'Wonderwall', artist: 'Oasis', lyrics: 'maybe you are gonna be the one that saves me' },
    { title: 'Karma Police', artist: 'Radiohead', lyrics: 'this is what you get' },
    { title: 'Amazing Grace', artist: 'Traditional', lyrics: 'how sweet the sound' },
  ];
  it('is typo tolerant and searches lyrics and artists', () => {
    expect(search('wonderwal', items)[0].title).toBe('Wonderwall');
    expect(search('wonderwll', items)[0].title).toBe('Wonderwall');
    expect(search('radiohed', items)[0].artist).toBe('Radiohead');
    expect(search('sweet sound', items)[0].title).toBe('Amazing Grace');
    expect(search('karma police', items)).toHaveLength(1);
    expect(search('zzzz', items)).toHaveLength(0);
    expect(search('', items)).toHaveLength(3);
    expect(searchScore('ab', { title: 'x', artist: 'y' })).toBe(0);
    expect(editDistance('abc', 'acb')).toBe(1);
    expect(editDistance('a', 'abcdefg')).toBeGreaterThan(3);
  });
});
