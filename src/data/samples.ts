/** Public-domain demo songs, loaded on request so the app is usable without a repo. */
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
[G]Amazing [G7]grace, how [C]sweet the [G]sound
That [G]saved a [Em]wretch like [D]me
I [G]once was [G7]lost, but [C]now am [G]found
Was [G]blind but [D]now I [G]see
{end_of_verse}

{start_of_verse: Verse 2}
'Twas [G]grace that [G7]taught my [C]heart to [G]fear
And [G]grace my [Em]fears re[D]lieved
How [G]precious [G7]did that [C]grace ap[G]pear
The [G]hour I [D]first be[G]lieved
{end_of_verse}

{x_notes}
Slow waltz feel. Pluck the bass note on beat 1, strum on 2 and 3.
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
There [Am]is a [C]house in [D]New Or[F]leans
They [Am]call the [C]Rising [E]Sun
And it's [Am]been the [C]ruin of [D]many a poor [F]boy
And [Am]God, I [E]know [Am]I'm one
{end_of_verse}

{start_of_verse: Verse 2}
My [Am]mother was a [C]tailor[D]
She [F]sewed my new blue [Am]jeans[C]
My [Am]father was a [C]gambling [D]man
Down in [F]New Or[Am]leans [E]
{end_of_verse}

{start_of_tab: Arpeggio}
e|-----0-----0-----|
B|---1-----1-------|
G|-2-----2---------|
D|-----------------|
A|0----------------|
E|-----------------|
{end_of_tab}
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
Are you [Em]going to Scar[D]borough [Em]Fair
Pars[G]ley, sage, [Em]rosemary and [D]thyme
Re[Em]member me to [G]one who lives [D]there
She [Em]once was a [D]true love of [Em]mine
{end_of_verse}

{start_of_chorus}
[Em]Parsley, [G]sage, [D]rosemary and [Em]thyme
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
[Eb]Swing low, sweet [Ab]chari[Eb]ot
Comin' for to carry me [Bb7]home
[Eb]Swing low, sweet [Ab]chari[Eb]ot
Comin' for to [Bb7]carry me [Eb]home
{end_of_chorus}

{start_of_verse: Verse 1}
I [Eb]looked over Jordan and [Ab]what did I [Eb]see
Comin' for to carry me [Bb7]home
A [Eb]band of angels [Ab]comin' after [Eb]me
Comin' for to [Bb7]carry me [Eb]home
{end_of_verse}
`,
  },
];
