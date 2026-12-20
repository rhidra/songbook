# Decisions

Choices the spec left open, or where reality forced a deviation. Newest last.

1. **Chords in the file are *sounding* chords; `{capo}` is the user's capo.** Display = file chord + transpose − capo. When a pasted sheet says `Capo 2`, its chords are shapes, so the importer shifts them up by 2 on import and sets `{capo: 2}`. The sheet then displays exactly what was pasted, and transposing/changing capo stays consistent.
2. **Local-first with an optional remote.** With no token the app is fully usable (IndexedDB mirror + outbox). Connecting a repo later pushes pending writes. This is what makes the demo work with no repo, and "Local only" is shown in the sync pill instead of the data-loss warning.
3. **Outbox stores paths, not content.** Content is read from the file mirror at flush time, so repeated edits to the same song coalesce into one commit (the message of the first write is kept, e.g. `Add:`).
4. **Merge base = content at last synced SHA**, stored on every file record. Conflict screen is shown only for unclean merges; binary attachment conflicts are keep-mine/keep-theirs.
5. **Git blob SHAs are computed locally** (SHA-1 of `blob <len>\0…`) after a push so no re-fetch is needed.
6. **Chord diagrams are generated, not bundled from a database.** ~35 open shapes plus E-shape/A-shape barre templates for ten chord families give a voicing for any root; exotic qualities map to the nearest family and are flagged `approx`. Avoids a large dependency; `{define:}` overrides. (If you want a fuller database, swap `voicingsFor`.)
7. **F♯ vs G♭**: F# major/minor spelled with sharps; Db, Ab, Eb, Bb, F with flats.
8. **Section detection from LRCLIB**: identical blocks → Chorus, others Verse N (blocks are kept in full so the file reads top to bottom).
9. **Songsterr page URL** is built from the search result id and slug (`/a/wsa/<artist>-<title>-tab-s<id>`); tab *content* is not fetched in v1 (the spec's "fetch tab content" is covered by the link plus the optional Guitar Pro attachment).
10. **Ultimate Guitar scraping** reads the `js-store` JSON the page embeds, in the Worker. Fragile by nature; optional; paste is the fallback.
11. **No ESLint.** `typescript-eslint` doesn't support TypeScript 7 yet (peer-dependency conflict). `npm run lint` is `svelte-check` in strict mode over `.ts` and `.svelte`. Prettier is configured. Revisit when typescript-eslint supports TS 7.
12. **alphaTab** is used via `@coderline/alphatab-vite`; its font (Bravura woff2) and soundfont (sonivox.sf2, 1.3 MB) are copied to `public/alphatab/` at install/build time (`scripts/copy-alphatab.mjs`), cached by the service worker at runtime, never fetched from a CDN. The alphaTab chunk (~305 KB gzip) is a dynamic import, loaded only when a score is opened or attached. Added over the 20 KB dependency rule; the spec names it explicitly.
13. **Routing** uses `location.hash` (works on GitHub Pages without rewrites) plus an edge-swipe-back gesture.
14. **Playwright** runs WebKit/iPhone in CI; locally it falls back to the preinstalled Chromium with the same device metrics.
15. **Network destinations** added beyond the spec: none. LRCLIB is called directly with proxy fallback.
