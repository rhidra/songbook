/**
 * Public-domain demo songs, loaded on request so the app is usable without a repo.
 *
 * Lyric lines use bar lines (see DECISIONS.md, "Beat view"): `|` starts a bar, each
 * token is one beat, `_` holds, `~` joins words on one beat. Words before the first
 * `|` are a pickup that ends the previous bar.
 */
export const SAMPLES: { file: string; text: string }[] = [
  {
    file: 'traditional--amazing-grace.cho',
    text: `{title: Amazing Grace}
{artist: Traditional}
{key: G}
{tempo: 72}
{time: 3/4}
{meta: tuning E A D G B E}
{meta: transpose 0}
{meta: status can-play}
{meta: strum D.DUDU}
{meta: strum_grid 8}
{meta: added 2026-12-20}

{comment: Intro}
{start_of_grid}
| G . . | C . . | G . . | D . . |
{end_of_grid}

{start_of_verse: Verse 1}
A- |[G]ma- _ zing |[G7]grace, _ how |[C]sweet _ the |[G]sound _
That |[G]saved _ a |[Em]wretch _ like |[D]me _ _ |_ _
I |[G]once _ was |[G7]lost, _ but |[C]now _ am |[G]found, _
Was |[G]blind _ but |[D]now _ I |[G]see _ _ |_ _
{end_of_verse}

{start_of_verse: Verse 2}
'Twas |[G]grace _ that |[G7]taught _ my |[C]heart _ to |[G]fear, _
And |[G]grace _ my |[Em]fears _ re- |[D]lieved _ _ |_ _
How |[G]pre- _ cious |[G7]did _ that |[C]grace _ ap- |[G]pear _
The |[G]hour _ I |[D]first _ be- |[G]lieved _ _ |_ _ _
{end_of_verse}

{x_notes}
Slow waltz feel, count 1 2 3. Pluck the bass note on beat 1, strum on 2 and 3.
Each verse line starts with a pickup on beat 3 ("A-", "That", "I", "Was").
{x_end_notes}
`,
  },
  {
    file: 'traditional--house-of-the-rising-sun.cho',
    text: `{title: House of the Rising Sun}
{artist: Traditional}
{key: Am}
{capo: 0}
{tempo: 76}
{time: 6/8}
{meta: tuning E A D G B E}
{meta: transpose 0}
{meta: status learning}
{meta: strum D.DUDU}
{meta: strum_grid 8}
{meta: added 2026-12-20}

{start_of_verse: Verse 1}
There |[Am]is _ _ a _ _ |[C]house _ _ in _ _ |[D]New _ _ Or- _ _ |[F]leans, _ _ _ _
They |[Am]call _ _ the _ _ |[C]Ris- _ _ ing _ _ |[E]Sun _ _ _ _ _ |[E]_ _ _ _
And it's |[Am]been _ _ the _ _ |[C]ru- _ _ in of _ |[D]ma- _ _ ny~a poor _ |[F]boy, _ _ _ _
And |[Am]God, _ _ I _ _ |[E]know _ _ I'm _ _ |[Am]one _ _ _ _ _ |[E]_ _ _ _ _
{end_of_verse}

{start_of_verse: Verse 2}
My |[Am]moth- _ _ er _ _ |[C]was _ _ a _ _ |[D]tai- _ _ _ _ _ |[F]lor, _ _ _ _
She |[Am]sewed _ _ my _ _ |[C]new _ _ blue _ _ |[E]jeans _ _ _ _ _ |[E]_ _ _ _ _
My |[Am]fa- _ _ ther _ was~a |[C]gam- _ _ blin' _ _ |[D]man _ _ _ _ _ |[F]_ _ _ _
Down in |[Am]New _ _ Or- _ _ |[E]leans _ _ _ _ _ |[Am]_ _ _ _ _ _ |[E]_ _ _ _ _ _
{end_of_verse}

{start_of_tab: Arpeggio}
e|-----0-----0-----|
B|---1-----1-------|
G|-2-----2---------|
D|-----------------|
A|0----------------|
E|-----------------|
{end_of_tab}

{x_notes}
6/8: count 1 2 3 4 5 6, with the weight on 1 and 4. One chord per bar.
{x_end_notes}
`,
  },
  {
    file: 'traditional--scarborough-fair.cho',
    text: `{title: Scarborough Fair}
{artist: Traditional}
{key: Em}
{tempo: 96}
{time: 3/4}
{meta: tuning E A D G B E}
{meta: transpose 0}
{meta: status wishlist}
{meta: added 2026-12-20}

{start_of_verse: Verse 1}
Are you |[Em]go- ing to |[D]Scar- bor- ough |[Em]Fair _ _ |_
Pars- ley, |[G]sage, _ rose- |[Em]ma- ry and |[D]thyme _ _ |_ _
Re- |[Em]mem- ber me~to |[G]one _ who~lives |[D]there _ _ |_ _
She |[Em]once _ was~a |[D]true _ love~of |[Em]mine _ _ |_
{end_of_verse}

{start_of_chorus}
[Em]Pars- ley, |[G]sage, _ rose- |[D]ma- ry and |[Em]thyme _ _ |_ _ _
{end_of_chorus}
`,
  },
  {
    file: 'traditional--swing-low-sweet-chariot.cho',
    text: `{title: Swing Low, Sweet Chariot}
{artist: Traditional}
{key: Eb}
{capo: 3}
{tempo: 80}
{time: 4/4}
{meta: tuning E A D G B E}
{meta: transpose 0}
{meta: status polished}
{meta: strum D.DU.UDU}
{meta: strum_grid 8}
{meta: added 2026-12-20}
{meta: last_practiced 2026-12-19}

{start_of_chorus}
{x_strum: D.D..UDU}
|[Eb]Swing _ low, _ |sweet _ [Ab]char- i- |[Eb]ot _ _ _ |_
Com- in' for~to |car- ry me _ |[Bb7]home _ _ _ |
|[Eb]Swing _ low, _ |sweet _ [Ab]char- i- |[Eb]ot _ _ _ |_
Com- in' for~to |[Bb7]car- ry me _ |[Eb]home _ _
{end_of_chorus}

{start_of_verse: Verse 1}
I |[Eb]looked _ o- ver |Jor- dan and [Ab]what |did _ I _ |[Eb]see
Com- in' for~to |car- ry me _ |[Bb7]home _ _ _ |_ _ _
A |[Eb]band _ of an- |gels _ [Ab]com- in' |af- ter [Eb]me _ |_
Com- in' for~to |[Bb7]car- ry me _ |[Eb]home _ _ _ |
{end_of_verse}
`,
  },
];

/** Split a song into its header and body (from the first section or comment). */
export function splitSongBody(text: string): { head: string; body: string } {
  const m = /^[ \t]*\{\s*(start_of_|so[vcbtg]\b|comment|c:|x_notes)/m.exec(text);
  return m ? { head: text.slice(0, m.index), body: text.slice(m.index) } : { head: text, body: '' };
}

/** FNV-1a, hex. */
export function hashText(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * Hashes of the demo song bodies as first shipped (no bar lines). A copy whose body
 * still matches was never edited, so loading the demos again can upgrade it in place,
 * keeping its header (status, transpose, last practiced).
 */
export const LEGACY_BODY_HASHES: Record<string, string> = {
  'traditional--amazing-grace.cho': 'e7acb8fe',
  'traditional--house-of-the-rising-sun.cho': '93fb9fa9',
  'traditional--scarborough-fair.cho': '3ea20e71',
  'traditional--swing-low-sweet-chariot.cho': '5fce4882',
};
