# Songbook PWA spec

20 déc. 2026 · @Remy

## Overview

Build a personal, ad-free guitar songbook as an installable web app (PWA) for iPhone. The user types a song name; the app gathers lyrics, key, tempo, tabs, chords and rhythm, and saves everything as plain text files in a private GitHub repo the user owns.

The user is a software engineer who reads standard notation and tab. Optimize for a fast, calm, readable UI while playing, not for beginners.

### Goals

- One screen per song with everything needed to play it: sections, chords over lyrics, chord diagrams, strumming pattern, time signature, tempo, key, capo, tuning, and (optional) rendered tab/notation with playback.
- Add a song from just its name in under a minute.
- Transpose and capo suggestions that persist per song, so the user’s key sticks.
- Data ownership: every song is a human-readable file in the user’s own Git repo, editable by hand. The app is a client, never the source of truth.
- Works offline on the phone after first sync.
- No ads, no tracking, no accounts other than the user’s GitHub.

### Non-goals (v1)

- No native iOS build, App Store, or Capacitor wrapper (planned later; keep the code portable).
- No multi-user features, sharing, or social features.
- No audio chord detection or AI-generated chords.

## Architecture

A static single-page app on GitHub Pages; all song data lives in a separate private GitHub repo that the app reads and writes through the GitHub REST API.

*Diagram: Your private GitHub repo is the source of truth; the phone app is a client (System architecture · app, data repo, lookups)*

- **App repo** (e.g. `songbook-app`): source code, built with Vite and deployed to GitHub Pages by a GitHub Actions workflow on push to `main`.
- **Data repo** (e.g. `songbook-data`, private): only song files and an index. This is the source of truth. Hand edits and commits from any machine must be picked up by the app.
- **Auth:** a GitHub fine-grained personal access token scoped to the data repo only, with Contents read/write. Pasted once in Settings, stored in IndexedDB, never sent anywhere except `api.github.com`. No OAuth in v1 (the web flow needs a server-side secret).
- **Device cache:** IndexedDB mirrors every data-repo file with its Git blob SHA. A service worker caches the app shell for offline launch.
- **External lookups:** LRCLIB is called directly from the browser if it returns CORS headers; otherwise through the proxy. GetSongBPM and Songsterr search always go through the proxy, which holds the GetSongBPM key as a secret.
- **Proxy:** a Cloudflare Worker (free tier) with an allowlist of upstream hosts, an `Origin` check against the Pages domain, no storage, and no logging of request bodies. The app must still work without it (lookups degrade, nothing breaks).

## Data model and file format

Each song is one ChordPro 6 text file, readable and editable by hand; the app never stores song data anywhere it cannot be rebuilt from the repo.

### Repo layout

```
songbook-data/
  README.md                      # explains the format, written by the app on first setup
  songs/
    oasis--wonderwall.cho
    oasis--wonderwall.gp         # optional Guitar Pro / MusicXML attachment
    radiohead--karma-police.cho
  setlists/
    open-mic.txt                 # one song file name per line
```

- File name: `<artist-slug>--<title-slug>.cho`, lowercase ASCII, hyphens. Attachments share the base name with their own extension (`.gp`, `.gp5`, `.gpx`, `.musicxml`, `.mxl`).
- No generated index file is committed (avoids merge conflicts). The app builds its library index from the Git Trees API plus each file’s header, and caches it locally.

### Song file

Use standard ChordPro directives where they exist and `meta` or `x_` directives for app-specific fields. Other ChordPro tools must still render the file.

```
{title: Wonderwall}
{artist: Oasis}
{key: F#m}
{capo: 2}
{tempo: 87}
{time: 4/4}
{meta: tuning E A D G B E}
{meta: transpose 0}
{meta: status learning}
{meta: strum D.DU.UDU}
{meta: strum_grid 8}
{meta: songsterr_url https://www.songsterr.com/...}
{meta: lrclib_id 123456}
{meta: gp_file oasis--wonderwall.gp}
{meta: added 2026-12-20}
{meta: last_practiced 2026-12-20}

{comment: Intro x2}
{start_of_grid}
| Em7 . . . | G . . . | Dsus4 . . . | A7sus4 . . . |
{end_of_grid}

{start_of_verse: Verse 1}
{x_strum: D.DU.UDU}
[Em7]Today is [G]gonna be the day
...
{end_of_verse}

{start_of_chorus}
...
{end_of_chorus}

{start_of_tab: Riff}
e|-----------------|
...
{end_of_tab}

{x_notes}
Keep the strumming hand moving; accent beat 2.
{x_end_notes}
```

### Field rules

| Field | Directive | Rule |
| --- | --- | --- |
| Key | `{key:}` | Key the chords are written in (the original). Never rewritten by transpose. |
| Transpose | `{meta: transpose N}` | User’s preferred shift in semitones, -11 to +11. Applied at display time; chords in the file stay as written. |
| Capo | `{capo:}` | Fret the user plays with. Display shows chord shapes relative to the capo. |
| Tempo, time | `{tempo:}`, `{time:}` | From GetSongBPM or user entry. |
| Strumming | `{meta: strum}` song default, `{x_strum:}` per section | One character per subdivision: `D` down, `U` up, `.` rest or ghost, `x` muted. `strum_grid` is 8 or 16. |
| Status | `{meta: status}` | One of `wishlist`, `learning`, `can-play`, `polished`. |
| Notes | `{x_notes}` block | Free text, shown in the song view. |
| Custom chord shapes | `{define:}` | Standard ChordPro; overrides the built-in diagram for that chord. |

- Lyrics fetched from LRCLIB are written into the file once, at import. The file never depends on LRCLIB again.
- The parser must preserve unknown directives, comments and whitespace on round-trip, so hand edits survive app saves. Write a round-trip test for this.

## Add-a-song flow

The user types a song name, picks a match, and gets a draft with lyrics, key, tempo and a tab link already filled; chords are scraped from Ultimate Guitar. Everything is editable, as a fallback if one step fails.

1. **Search.** One text field. Query LRCLIB search and (via proxy) Songsterr search in parallel. Show candidates as title, artist, album, duration. If the song already exists in the library, show it first with an Open button instead of creating a duplicate.
2. **Auto-fetch on pick.** In parallel, with a visible per-source status (found, not found, failed):
   - LRCLIB: plain lyrics, and synced lyrics if present (kept in memory for the section-detection step only).
   - GetSongBPM: tempo, key and time signature when available. Show the required GetSongBPM credit link in the draft screen and in Settings.
   - Songsterr: best-matching song URL (and tuning if the search result includes it). fetch tab content
   - Ultimate Guitar: scrape the website as best as possible.&#32;
3. **Draft.** Build a ChordPro draft: header directives from step 2, lyrics split into sections at blank lines. Repeated identical blocks are labelled Chorus, others Verse 1, Verse 2... The user can rename, merge or split sections.
4. **Add chords (paste as a fallback if could not scrape).** A large paste box for a chords-over-lyrics sheet copied from any site. The converter must:
   - Detect chord lines (most tokens match a chord regex: root, accidental, quality, extensions, slash bass).
   - Merge each chord line onto the lyric line below by column position, producing inline `[Chord]` markers.
   - Map headers like `[Verse 1]`, `[Chorus]`, `Intro:` to section directives.
   - Detect `Capo N`, `Tuning: ...` and `Key: ...` lines and move them into directives.
   - Keep ASCII tab blocks (lines starting with a string name and `|`) as `{start_of_tab}` blocks.
   - If the paste contains lyrics, it replaces the LRCLIB lyrics as the song body; otherwise chords-only lines become a `{start_of_grid}` progression per section.
   - Show a side-by-side preview (pasted text vs parsed result) before accepting.
5. **Edit chords by hand.** Tap a word or syllable to attach, change or remove a chord, with a chord picker (recently used chords first).
6. **Rhythm.** Set time signature, tempo, and a strumming pattern per song with optional per-section overrides. Presets plus a tap-to-edit grid of D/U/rest/mute cells.
7. **Attach tab or notation (optional).** File picker for `.gp`, `.gp3`-`.gp5`, `.gpx`, `.musicxml`, `.mxl`. Validate by loading it in alphaTab before saving.
8. **Save.** Write the `.cho` (and attachment) to the data repo in one commit: `Add: Artist - Title`. Offline: save to the local outbox and sync later (see Sync).

If every lookup fails, the user can still create the song by typing the title and artist and pasting chords.

## Song view

The song view shows everything needed to play on one scrollable screen, with a second tab for rendered tab and notation when a file is attached.

### Sheet tab (default)

- **Header:** title, artist, sounding key (after transpose), capo, tempo, time signature, tuning, status. Buttons: Play mode, Metronome, Open in Songsterr, Edit.
- **Chord strip:** every distinct chord in the song as a diagram, in order of first use, after transpose and capo. Tap a diagram to cycle voicings. `{define:}` shapes override built-ins.
- **Sections:** label, then the strumming pattern as a row of arrows with beat numbers under them, then chords over lyrics. Chords sit exactly over their syllable (inline layout, not monospace), and never overlap: when two chords collide, push the lyric apart.
- **Grids** render as bar boxes, four per row. **Tab blocks** render monospace and scroll horizontally on their own. **Notes** render as a quiet callout at the end.
- Tap any chord name in the lyrics to show its diagram in a popover.

### Transpose and capo

- Controls: transpose -/+ (semitones) and capo -/+ (frets 0-9), always visible in a bottom toolbar. Show the result as “Sounds in A, play G shapes, capo 2”.
- **Capo suggestion:** for the current sounding key, rank capo positions 0-7 by how playable the shapes are (open chords score high, barre chords low; ties go to the lower fret). Show the top 3 as one-tap options.
- **Key shortcuts:** “Too high” and “Too low” buttons shift by 1 semitone, for finding a singable key quickly.
- Spell chords with the sharps or flats of the target key (Bb in F major, not A#).
- Changes save to `{meta: transpose}` and `{capo:}` automatically (debounced, one commit when leaving the song).

### Score tab (when a file is attached)

- Render with alphaTab: standard notation plus tab, with a track picker that can stack tracks (for example vocals with lyrics above guitar).
- Playback with alphaTab’s synth, cursor following the beat, speed 25-150%, loop a selected bar range, count-in.
- Lazy-load alphaTab and its soundfont only when this tab opens, so the sheet view stays fast.

### Play mode

- Full screen, larger type, controls hidden until tap. Optional auto-scroll whose speed comes from tempo and section length, adjustable live.
- Keep the screen awake with the Screen Wake Lock API while in play mode.
- Metronome built on Web Audio at the song tempo, with accented beat 1 and a visual pulse.

### Edit

- Raw ChordPro editor with syntax highlighting and live preview below it. Invalid input never blocks saving; it shows a warning line.

## Library and practice tracking

The library is the home screen: a searchable list of songs grouped by status, with practice data stored in each song’s own file.

- **List row:** title, artist, sounding key, capo, status, and a small icon when a score file is attached.
- **Search:** instant, client-side, over title, artist, and lyrics. Fuzzy matching tolerant of typos.
- **Filters and sort:** by status, tuning, key, “has score”, date added, last practiced. Default sort: last practiced, newest first.
- **Status:** `wishlist`, `learning`, `can-play`, `polished`; changeable from the list with a swipe or long-press menu.
- **Practice log:** a “Practiced today” button on the song view sets `{meta: last_practiced}`. No separate log file in v1.
- **Setlists (optional, last in v1):** named ordered lists stored as `setlists/<name>.txt`, one song file name per line, so they stay hand-editable.

## Sync, offline and conflicts

The app syncs by comparing Git blob SHAs, writes with optimistic concurrency, and never silently overwrites a change made elsewhere.

### Reading

- On launch, on returning to the foreground, and on pull-to-refresh: one recursive Git Trees API call for the default branch, compare blob SHAs to the cache, fetch only changed or new blobs, drop deleted ones.
- The library opens instantly from cache; sync runs in the background with a small status indicator (synced, syncing, offline, N pending, error).

### Writing

- Single-file change: Contents API `PUT` with the base `sha`.
- Multi-file change (song plus attachment, rename): Git Data API (blobs, tree, commit, update ref) so it lands as one atomic commit.
- Commit messages: `Add: Artist - Title`, `Update: Artist - Title`, `Delete: Artist - Title`.
- Deleting a song asks for confirmation and states that Git history keeps it.

### Offline outbox

- Every write goes to an IndexedDB outbox first (file path, new content, base SHA), then is sent. The outbox replays in order when the network returns.
- Call `navigator.storage.persist()` at setup. iOS can still clear website data, so show a visible warning whenever the outbox is not empty, and never treat the cache as the source of truth.

### Conflicts

- A rejected write (SHA mismatch) triggers: fetch the remote version, three-way merge line by line using the cached base. A clean merge is committed automatically and the user is told in a toast.
- An unclean merge opens a conflict screen: mine and theirs side by side with differences highlighted, and options Keep mine, Keep theirs, or Edit merged. Nothing is written until the user chooses.

### Errors

- 401 or 403 from GitHub: open Settings with the token field focused and a one-line explanation.
- Rate limit (403 with a reset header): pause sync until the reset time and say when it resumes.

## External services

Every external lookup is optional and isolated behind an adapter, so a service that changes or disappears degrades one field instead of breaking the app.

| Service | Used for | Auth | Called from | Constraint |
| --- | --- | --- | --- | --- |
| [GitHub REST API](https://docs.github.com/en/rest) | Read and write song files | Fine-grained token, one repo | Browser | Source of truth; handle rate limits |
| [LRCLIB](https://lrclib.net) | Lyrics (plain and synced) by title and artist | None | Browser, proxy fallback | Free, open; cache results; no bulk requests |
| [GetSongBPM](https://getsongbpm.com/api) | Tempo, key, time signature | API key | Proxy (key kept as a Worker secret) | Free |
| Songsterr search | URL of the matching tab page | None | Proxy |  |
| [alphaTab](https://www.alphatab.net) | Render and play Guitar Pro and MusicXML | n/a (library, MPL-2.0) | Bundled, lazy-loaded | Bundle its soundfont; no CDN at runtime |
| Chord shape data (e.g. an MIT-licensed chord database) | Guitar chord diagrams | n/a (bundled JSON) | Bundled |  |
| Ultimate Guitar | Chords | None | Proxy |  |

- Before implementing each adapter, verify the current endpoint, parameters and response shape against the service’s own docs; do not rely on this table for exact URLs.
- Each adapter returns `{status: "found" | "not_found" | "error", data?}` with a 6-second timeout and no retries in the add-song flow.
- Cache lookup responses in IndexedDB for 30 days so re-adding or re-searching the same song makes no repeat calls.
- No analytics, telemetry, crash reporting, fonts or scripts from third-party CDNs.

## UI and UX on iPhone

The app must feel like a native iOS app when launched from the Home Screen: no browser chrome, iOS navigation patterns, and nothing that slows down reading while playing.

### Native feel

- Web app manifest with `display: standalone`, Apple touch icons, theme color, and `viewport-fit=cover`. Respect `env(safe-area-inset-*)` everywhere.
- Bottom tab bar: Library, Add, Settings. Song view pushes from the right with a back button and an edge-swipe back gesture (standalone mode has no browser back).
- System font stack (SF Pro via `-apple-system`). Text inputs at 16px or larger so iOS does not zoom.
- Light and dark themes following `prefers-color-scheme`, plus a manual override and a high-contrast “stage” theme.
- Primary controls (transpose, capo, play mode) in the bottom third for one-handed use. Touch targets at least 44x44 pt.
- Portrait first; the score tab also works in landscape.

### Reading while playing

- Lyrics default to 18px, chords bold in an accent color. A font-size slider (14-28px) persists per device.
- No layout shift after render, no spinners when cached data exists, no modal interruptions while in play mode.
- Respect `prefers-reduced-motion`; give chord diagrams VoiceOver labels (“G major, open”).

### First run

- A three-step setup: create a private repo (link and instructions), create a fine-grained token (link with the exact scopes to tick), paste the token and test the connection. Optionally add the proxy URL.
- Explain “Add to Home Screen” once, with a picture of the Share button.

### Performance budgets

| Metric | Budget |
| --- | --- |
| App JS, gzip, excluding alphaTab | 200 KB |
| Library visible from cache, cold launch | 1 s on a recent iPhone |
| Song view render, typical song | 100 ms |
| Scrolling in song view | 60 fps, no jank |

## Build plan

Build in six milestones, pure logic first, each one tested and deployable before the next starts.

### Tech stack

- TypeScript (strict), Vite, Svelte 5 for a small bundle. `vite-plugin-pwa` (Workbox) for the service worker and manifest. `idb` for IndexedDB.
- A thin `fetch` wrapper for GitHub instead of Octokit, to stay inside the bundle budget.
- `@coderline/alphatab`, lazy-loaded.
- Vitest for unit tests, Playwright with WebKit and iPhone device emulation for end-to-end tests. ESLint and Prettier.
- GitHub Actions: lint, test, build, deploy to Pages. Proxy deployed with Wrangler from `proxy/`.

### Project structure

```
src/
  core/chordpro/    parse, serialize, round-trip-safe AST
  core/music/       chord model, transpose, enharmonic spelling, capo ranking
  core/import/      chords-over-lyrics converter, section detection
  data/github/      trees, contents, git data API, sync engine, outbox, 3-way merge
  data/cache/       IndexedDB stores
  services/         lrclib, getsongbpm, songsterr adapters
  ui/               screens and components
proxy/              Cloudflare Worker + wrangler.toml
tests/fixtures/     sample pastes and .cho files
```

`core/` has no DOM or network dependencies, so it can move into a Capacitor or native app later unchanged.

### Testing

- `core/` at 90%+ line coverage. Required cases: ChordPro round-trip preserves unknown directives and comments byte for byte; transpose through all 12 keys returns to the original; enharmonic spelling per key; capo ranking; the paste converter on at least 15 differently formatted sheets.
- Use public-domain songs (traditional folk songs, hymns) for fixtures. Do not commit copyrighted lyrics to the app repo.
- Sync engine tested against a mocked GitHub API: clean merge, conflicting merge, offline outbox replay, 401, rate limit.
- End-to-end: first-run setup, add a song from paste, transpose and reload (setting persists), offline edit then reconnect.

### Milestones

1. **Core:** ChordPro parser and serializer, chord model, transpose, capo ranking, paste converter. Pure TypeScript with tests.
2. **Storage and sync:** setup flow, GitHub client, cache, outbox, conflict screen.
3. **Read and play:** library, song view (sheet tab), transpose and capo controls, chord diagrams, play mode, metronome.
4. **Add a song:** search, adapters, proxy, draft builder, chord paste, rhythm editor, save.
5. **Score:** attachments, alphaTab tab with track stacking, playback, speed, loop.
6. **Polish:** install flow, offline audit, performance budgets, accessibility pass, setlists.

### Acceptance criteria for v1

- [ ] Typing a known song name and pasting a chord sheet produces a correct, saved song in under a minute.
- [ ] The saved `.cho` file opens in another ChordPro tool and renders correctly.
- [ ] A hand edit committed from a laptop appears on the phone after pull-to-refresh, and a later app save keeps it.
- [ ] Transpose and capo settings persist across devices.
- [ ] With airplane mode on, the library and every synced song open and are editable; edits sync when the network returns.
- [ ] An attached Guitar Pro file renders notation and tab and plays back on iPhone Safari.
- [ ] No requests go anywhere except GitHub, the proxy, and the listed services.
- [ ] All budgets in the UI section are met.

### Working instructions for Claude Code

- Save this spec as `SPEC.md` at the repo root and treat it as the source of truth. Work one milestone at a time, and stop to ask before changing the file format, adding a dependency over 20 KB gzip, or adding a network destination.
- Keep a short `DECISIONS.md` log of choices the spec leaves open.
- Keep the specs consistent with the state of the app

## Implementation status (kept in sync with the app)

- Milestones 1–6 are implemented; see `README.md` for the feature table and `DECISIONS.md` for deviations and open choices.
- Deviations from this spec: no ESLint (typescript-eslint lacks TypeScript 7 support; `npm run lint` runs strict `svelte-check`); chord diagrams are generated from shape templates rather than a bundled database; Songsterr tab *content* is not fetched, only the page link.
- The LRCLIB, GetSongBPM, Songsterr and Ultimate Guitar adapters have not yet been exercised against the live services (not reachable from the build environment) and are covered by mocked tests only.
- Chords stored in a `.cho` file are the *sounding* chords; `{capo:}` is the user's capo and display shapes are file chord + transpose − capo (DECISIONS.md #1).
