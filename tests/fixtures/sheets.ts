/** Public-domain songs formatted the way different chord sites format them. */
export interface SheetFixture {
  name: string;
  text: string;
  expect: {
    capo?: number;
    key?: string;
    tuning?: string;
    hasLyrics: boolean;
    contains?: string[];
    notContains?: string[];
    chordCount?: number;
  };
}

export const SHEETS: SheetFixture[] = [
  {
    name: 'bracket headers + key line',
    text: `Key: G
[Verse 1]
G            G7       C        G
Amazing grace, how sweet the sound
G                      D
That saved a wretch like me
`,
    expect: {
      key: 'G',
      hasLyrics: true,
      chordCount: 6,
      contains: ['{start_of_verse: Verse 1}', '[G]Amazing grace', '[G]That saved', '{end_of_verse}'],
    },
  },
  {
    name: 'capo 2nd fret converts shapes to sounding chords',
    text: `Capo 2nd fret
Verse 1:
Am       C      D       F
There is a house in New Orleans
`,
    expect: { capo: 2, hasLyrics: true, contains: ['[Bm]There is', '[D]', '[E]', '[G]'], notContains: ['Capo'] },
  },
  {
    name: 'chords-only progression becomes a grid',
    text: `[Intro]
Am C D F
Am E Am Am
`,
    expect: { hasLyrics: false, contains: ['{comment: Intro}', '{start_of_grid}', '| Am | C | D | F |', '{end_of_grid}'] },
  },
  {
    name: 'ascii tab block is kept',
    text: `Tuning: Standard
[Riff]
e|-------0-------|
B|-----1---1-----|
G|---2-------2---|
D|---------------|
A|-3-------------|
E|---------------|
`,
    expect: { tuning: 'E A D G B E', hasLyrics: false, contains: ['{start_of_tab', 'e|-------0-------|', '{end_of_tab}'] },
  },
  {
    name: 'no headers, slash bass chords',
    text: `D        D/F#     G       A
Oh Susanna, don't you cry for me
`,
    expect: { hasLyrics: true, contains: ['[D]Oh', '[D/F#]a, don', '[G]you'], chordCount: 4 },
  },
  {
    name: 'parenthesised and starred headers',
    text: `**Verse**
C            F       C
Oh when the saints go marching in
(Chorus)
G
Oh when the saints
`,
    expect: { hasLyrics: true, contains: ['{start_of_verse: Verse}', '{start_of_chorus: Chorus}', '[G]Oh when'] },
  },
  {
    name: 'custom tuning and bars in chord lines',
    text: `Tuning: D A D G B E
Key: D
| D   | G   | D   | A   |
Should auld acquaintance be forgot
`,
    expect: { tuning: 'D A D G B E', key: 'D', hasLyrics: true, contains: ['[D]', '[G]', '[A]'] },
  },
  {
    name: 'CRLF line endings and tabs',
    text: 'Verse 1\r\n\tD\t\tG\r\n    Oh Danny boy the pipes\r\n',
    expect: { hasLyrics: true, contains: ['{start_of_verse: Verse 1}', '[D]'], notContains: ['\r'] },
  },
  {
    name: 'extended chords, chord beyond end of lyric',
    text: `Cmaj7        Am7      Dsus4   G7sus4
Home, home on the range
                          Fmaj7
Where the deer
`,
    expect: { hasLyrics: true, contains: ['[Cmaj7]Home', '[Am7]', 'rang[Dsus4]e', 'deer[Fmaj7]'], chordCount: 5 },
  },
  {
    name: 'flat key with capo 3',
    text: `Key: Bb
Capo: 3rd fret
Verse 1
G         D        Em
Silent night, holy night
`,
    expect: { capo: 3, key: 'Bb', hasLyrics: true, contains: ['[Bb]Silent', '[F]', '[Gm]'] },
  },
  {
    name: 'lyrics only, no chords',
    text: `Joy to the world
The Lord is come
`,
    expect: { hasLyrics: true, chordCount: 0, contains: ['Joy to the world'] },
  },
  {
    name: 'intro line with inline chords',
    text: `Intro: G C G
Verse 1
G              C
Oh Shenandoah, I long to see you
`,
    expect: { hasLyrics: true, contains: ['{comment: Intro}', '| G | C | G |', '{start_of_verse: Verse 1}', '[G]Oh Shenandoah'] },
  },
  {
    name: 'plain verse/chorus headers',
    text: `Verse 1
E
Gonna lay down my sword and shield
A
Down by the riverside

Chorus
E        B7
Ain't gonna study war no more
`,
    expect: { hasLyrics: true, contains: ['{start_of_verse: Verse 1}', '{start_of_chorus: Chorus}', '[B7]'] },
  },
  {
    name: 'minor key, explicit no capo, repeat marks',
    text: `Capo: no capo
[Verse]
Em        Am       Em   x2
I am a poor wayfaring stranger
`,
    expect: { capo: 0, hasLyrics: true, contains: ['[Em]I am', '[Am]r wayfari', '{start_of_verse: Verse}'] },
  },
  {
    name: 'trailing whitespace and misaligned chords',
    text: `C       G   \n   Row row row your boat   \nC         G\nGently down the stream  \n`,
    expect: { hasLyrics: true, contains: ['[C]', '[G]', 'Gently'] },
  },
  {
    name: 'unicode sharps and flats',
    text: `[Chorus]
E♭    B♭7    E♭
Swing low, sweet chariot
`,
    expect: { hasLyrics: true, chordCount: 3, contains: ['Swing [B♭7]low'] },
  },
  {
    name: 'bridge with bpm and tempo line',
    text: `BPM: 96
[Bridge]
F  C  G
Sing it out
`,
    expect: { hasLyrics: true, contains: ['{start_of_bridge: Bridge}', '[F]Sin'] },
  },
];
