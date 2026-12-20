# Songbook

A personal, ad-free guitar songbook as an installable PWA (built for iPhone). Type a song name, get lyrics/key/tempo/tab link/chords, and save it as a plain ChordPro file in a private GitHub repo **you own**. The app is a client, never the source of truth. See [`SPEC.md`](SPEC.md) for the full spec and [`DECISIONS.md`](DECISIONS.md) for choices the spec left open.

## Try it (no accounts needed)

```bash
npm install
npm run dev        # http://localhost:5173
```

Open it, tap **Try it with demo songs** (four public-domain songs), and you have a working songbook stored on-device. Everything works offline.

To use it for real: create a private repo (e.g. `songbook-data`), a fine-grained token with **Contents: read & write** on that repo only, and paste both into the first-run guide (or Settings). Songs you already wrote locally are pushed on first connect.

## What's in v1

| Area | Status |
| --- | --- |
| ChordPro 6 parser/serializer, byte-for-byte round trip | ✅ `src/core/chordpro` |
| Transpose, enharmonic spelling, capo ranking, chord diagrams | ✅ `src/core/music` |
| Chord-sheet paste converter (headers, capo/tuning/key, tab blocks, chord/lyric merge) | ✅ `src/core/import` (16 fixtures) |
| GitHub sync by blob SHA, outbox, atomic multi-file commits, 3-way merge, conflict screen, 401 / rate-limit handling | ✅ `src/data` |
| Library: fuzzy search incl. lyrics, status groups, filters, sort, swipe-down sync, long-press status menu | ✅ |
| Song view: chord strip, chords over lyrics, grids, tabs, notes, capo suggestions, too high/low | ✅ |
| Edit chords by tapping words, rhythm editor with per-section override, raw ChordPro editor with live preview | ✅ |
| Play mode: big type, auto-scroll, wake lock, metronome (Web Audio) | ✅ |
| Score tab: alphaTab notation + tab, track stacking, playback, speed, loop, count-in (lazy, bundled soundfont) | ✅ |
| Add-a-song flow with LRCLIB, GetSongBPM, Songsterr, Ultimate Guitar via a proxy | ✅ (see "Unverified" below) |
| Setlists | ✅ `setlists/<name>.txt` |
| Themes: auto / light / dark / high-contrast stage; font size 14–28 | ✅ |

## Architecture

- **App**: Svelte 5 + Vite + TypeScript (strict), `vite-plugin-pwa` for offline, `idb` for IndexedDB. Hosted on GitHub Pages (`.github/workflows/ci.yml`).
- **Data repo**: `songs/artist--title.cho`, optional attachments sharing the base name, `setlists/*.txt`. No generated index.
- **Proxy** (`proxy/`): Cloudflare Worker with an upstream-host allowlist and an `Origin` check. Holds the GetSongBPM key. Optional: without it you can still add songs by pasting chords.

```bash
cd proxy && npx wrangler secret put GETSONGBPM_KEY && npx wrangler deploy
# then set ALLOWED_ORIGINS in proxy/wrangler.toml to your Pages origin, and paste the Worker URL in Settings
```

`src/core/` has no DOM or network dependencies, so it can move into a Capacitor/native app unchanged.

## Commands

| | |
| --- | --- |
| `npm test` / `npm run test:cov` | Vitest unit tests (core, sync against a mocked GitHub, adapters) |
| `npm run e2e` | Playwright end-to-end (WebKit + iPhone emulation in CI; Chromium locally) |
| `npm run lint` | `svelte-check` (strict TypeScript for `.ts` and `.svelte`) |
| `npm run build` | Production build; `node scripts/check-budget.mjs` enforces the 200 KB budget |

## Unverified against the live services

The build environment could not reach `lrclib.net`, Songsterr, GetSongBPM or Ultimate Guitar, so those four adapters were written from their documented/observed response shapes and are covered only by mocked tests. First thing to do on a real network: add a song by name and watch the per-source status chips. If a service changed shape, only that adapter (`src/services/*`, `proxy/src/index.ts`) needs touching, and the app degrades to "paste chords". Ultimate Guitar scraping in particular may break at any time and may be against their terms of service, so it is isolated behind the proxy and optional.

No analytics, telemetry, crash reporting, or third-party fonts/scripts. The only network destinations are `api.github.com`, your proxy, and (directly) LRCLIB.
