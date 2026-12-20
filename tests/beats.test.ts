import { describe, it, expect } from 'vitest';
import {
  beatsPerBar,
  splitBars,
  hasBars,
  beatTokens,
  layoutBeats,
  lastChordOf,
  beatLineText,
  barsToPlain,
  songHasBars,
  formatLyricLine,
  parseLyricLine,
  toSong,
  allChords,
  type BeatLine,
} from '../src/core/chordpro';
import { parseLrc, fitGrid, lineUnits, guessBeatLines } from '../src/core/import/beatguess';
import { SAMPLES, LEGACY_BODY_HASHES, splitSongBody, hashText } from '../src/data/samples';

const counts = (l: BeatLine) => l.bars.map((b) => b.beats.map((x) => x.n).join(''));
const texts = (l: BeatLine) => l.bars.map((b) => b.beats.map((x) => (x.hold ? '_' : x.text)).join(' '));

describe('bar notation', () => {
  it('reads the time signature', () => {
    expect(beatsPerBar('3/4')).toBe(3);
    expect(beatsPerBar('6/8')).toBe(6);
    expect(beatsPerBar(undefined)).toBe(4);
    expect(beatsPerBar('nonsense')).toBe(4);
  });

  it('splits bars outside chord brackets only', () => {
    expect(splitBars('a |[G]b |c')).toEqual(['a ', '[G]b ', 'c']);
    expect(splitBars('[*x|y] z')).toEqual(['[*x|y] z']);
    expect(hasBars('[G]Amazing grace')).toBe(false);
    expect(hasBars('A- |[G]ma- _ zing')).toBe(true);
  });

  it('tokenises beats: holds, joined words, chords', () => {
    expect(beatTokens('[G]ma- _ zing~it')).toEqual([
      { chords: ['G'], text: 'ma-', hold: false },
      { chords: [], text: '', hold: true },
      { chords: [], text: 'zing it', hold: false },
    ]);
    // a chord standing alone attaches to the next token; at the end it is its own beat
    expect(beatTokens('[D] _ [A]')).toEqual([
      { chords: ['D'], text: '', hold: true },
      { chords: ['A'], text: '', hold: false },
    ]);
  });

  it('numbers a pickup from the end of the bar and pads bars', () => {
    const [l] = layoutBeats(['A- |[G]ma- _ zing |[C]sound'], 3) as BeatLine[];
    expect(counts(l)).toEqual(['3', '123', '123']);
    expect(l.bars[0].pickup).toBe(true);
    expect(l.bars[2].beats[1].pad).toBe(true);
    expect(texts(l)).toEqual(['A-', 'ma- _ zing', 'sound _ _']);
  });

  it("shortens a line's last bar by the next line's pickup", () => {
    const [a, b] = layoutBeats(['|[G]sound', "Com- in' for~to |[C]home"], 4) as BeatLine[];
    expect(counts(a)).toEqual(['1']); // "sound" then the 3-beat pickup completes the bar
    expect(counts(b)[0]).toBe('234');
  });

  it('flags over-full bars and leaves unbarred lines alone', () => {
    const [a, b] = layoutBeats(['|a b c d e', null], 4);
    expect(a!.bars[0].over).toBe(true);
    expect(b).toBeNull();
  });

  it('a non-lyric item breaks the pickup link', () => {
    const [a] = layoutBeats(['|x', null, 'p |y'], 4) as BeatLine[];
    expect(counts(a)).toEqual(['1234']);
  });

  it('helpers', () => {
    expect(lastChordOf('|[G]a [*riff] |[D7]b')).toBe('D7');
    expect(lastChordOf('no chords')).toBeNull();
    expect(beatLineText('A- |[G]ma- _ zing |[G7]grace, _ how~it')).toBe('Amazing grace, how it');
  });

  it('chords in barred lines still count for the chord list', () => {
    const song = toSong('{title: T}\n{start_of_verse}\nA- |[G]ma- _ zing |[G7]grace\n{end_of_verse}\n');
    expect(allChords(song)).toEqual(['G', 'G7']);
    const it0 = song.blocks[0].items[0];
    expect(it0.type === 'lyric' && it0.raw).toBe('A- |[G]ma- _ zing |[G7]grace');
  });
});

describe('lyrics view', () => {
  it('turns bar notation back into ordinary chords over lyrics', () => {
    expect(barsToPlain('A- |[G]ma- _ zing |[G7]grace, _ how |[C]sweet _ the |[G]sound _')).toBe(
      'A[G]mazing [G7]grace, how [C]sweet the [G]sound',
    );
    expect(barsToPlain("Com- in' for~to |[Bb7]car- ry me _ |[Eb]home _ _")).toBe("Comin' for to [Bb7]carry me [Eb]home");
    // a chord on a held beat moves to the next word; a trailing chord stays
    expect(barsToPlain('|[G]a _ |[C]_ b |[D]')).toBe('[G]a [C]b[D]');
    expect(formatLyricLine(parseLyricLine(barsToPlain('|[G]hi _')))).toBe('[G]hi');
  });
  it('knows whether a song has bars', () => {
    expect(songHasBars(toSong('{title: T}\n[G]plain line\n'))).toBe(false);
    expect(songHasBars(toSong('{title: T}\n|[G]barred line\n'))).toBe(true);
  });
});

describe('demo songs', () => {
  for (const s of SAMPLES) {
    it(`${s.file}: every bar adds up`, () => {
      const song = toSong(s.text);
      const per = beatsPerBar(song.meta.time);
      const seq: (string | null)[] = [];
      for (const b of song.blocks)
        for (const it of b.items) {
          if (it.type === 'lyric') seq.push(it.raw);
          else if (it.type !== 'blank') seq.push(null);
        }
      const lines = layoutBeats(seq, per);
      const lyricLines = seq.filter((x) => x !== null);
      expect(lyricLines.length).toBeGreaterThan(0);
      lines.forEach((l, i) => {
        if (seq[i] === null) return;
        expect(l, `line has bars: ${seq[i]}`).not.toBeNull();
        for (const bar of l!.bars) {
          expect(bar.over, `${seq[i]}`).toBe(false);
          // only padding at the end of a bar, never more beats than the time signature
          expect(bar.beats.length).toBeLessThanOrEqual(per);
        }
        // the beats of a line plus the next pickup make whole bars: no double counting
        const next = lines[i + 1];
        const last = l!.bars[l!.bars.length - 1];
        const nextPickup = next?.bars[0]?.pickup ? next.bars[0].beats.length : 0;
        if (!last.pickup && nextPickup) expect(last.beats.length + nextPickup, `${seq[i]}`).toBe(per);
      });
    });
  }

  it('legacy hashes only match the old bodies, not the new ones', () => {
    for (const s of SAMPLES) expect(hashText(splitSongBody(s.text).body)).not.toBe(LEGACY_BODY_HASHES[s.file]);
    expect(splitSongBody('{title: x}\n\n{start_of_verse}\na\n').head).toBe('{title: x}\n\n');
  });
});

describe('guessing bar lines from synced lyrics', () => {
  it('parses LRC', () => {
    expect(parseLrc('[ar:X]\n[00:01.50]Hello\n[00:03.20][01:00.00]Again\n[00:05.000] <00:05.10>Word')).toEqual([
      { time: 1.5, text: 'Hello' },
      { time: 3.2, text: 'Again' },
      { time: 5, text: 'Word' },
      { time: 60, text: 'Again' },
    ]);
  });

  it('fits a slightly wrong tempo', () => {
    const p = 60 / 102; // real tempo 102, told 100
    const times = [0, 7, 15, 22, 30, 39, 46, 55].map((b) => 2 + b * p);
    const { period } = fitGrid(times, 100);
    expect(60 / period).toBeCloseTo(102, 0);
  });

  it('splits words at chords', () => {
    expect(lineUnits('New Or[F]leans [G]now [C]')).toEqual([
      { chords: [], text: 'New' },
      { chords: [], text: 'Or-' },
      { chords: ['F'], text: 'leans' },
      { chords: ['G'], text: 'now' },
      { chords: ['C'], text: '' },
    ]);
  });

  const body = [
    '{start_of_verse: Verse 1}',
    '[G]Amazing [G7]grace, how [C]sweet the [G]sound',
    'That [G]saved a [Em]wretch like [D]me',
    '',
    '{start_of_tab}',
    'e|--0--|',
    '{end_of_tab}',
    'Not in the synced lyrics at all',
    '{end_of_verse}',
  ];
  // 72 BPM in 3/4, a line every 4 bars, starting 1.3 s in
  const p = 60 / 72;
  const lrc = [
    '',
    '[00:01.30]Amazing grace, how sweet the sound',
    `[00:${(1.3 + 12 * p).toFixed(2).padStart(5, '0')}]That saved a wretch like me`,
  ]
    .filter(Boolean)
    .join('\n');

  it('adds bar lines and keeps chords and words in order', () => {
    const r = guessBeatLines(body, lrc, { bpm: 72, perBar: 3 });
    expect(r.matched).toBe(2);
    expect(r.total).toBe(3);
    for (const i of [1, 2]) {
      expect(hasBars(r.lines[i])).toBe(true);
      expect(beatLineText(r.lines[i])).toBe(beatLineText(body[i]).replace(/\s+/g, ' '));
      expect(lastChordOf(r.lines[i])).toBe(lastChordOf(body[i]));
      const [l] = layoutBeats([r.lines[i]], 3) as BeatLine[];
      for (const bar of l.bars) expect(bar.over).toBe(false);
    }
    expect([...r.lines[1].matchAll(/\[([^\]]+)\]/g)].map((m) => m[1])).toEqual(['G', 'G7', 'C', 'G']);
    // untouched: directives, tab, unmatched line
    expect(r.lines.filter((_, i) => i !== 1 && i !== 2)).toEqual(body.filter((_, i) => i !== 1 && i !== 2));
  });

  it('first line spans its 4 bars (12 beats at 72 BPM)', () => {
    const r = guessBeatLines(body, lrc, { bpm: 72, perBar: 3 });
    const [l] = layoutBeats([r.lines[1]], 3) as BeatLine[];
    const beats = l.bars.reduce((n, b) => n + b.beats.filter((x) => !x.pad).length, 0);
    expect(beats).toBe(12);
  });

  it('does nothing without tempo or synced lyrics', () => {
    expect(guessBeatLines(body, lrc, { bpm: 0, perBar: 3 }).lines).toEqual(body);
    expect(guessBeatLines(body, '', { bpm: 72, perBar: 3 }).matched).toBe(0);
  });
});
