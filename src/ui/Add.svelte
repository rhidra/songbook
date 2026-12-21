<script lang="ts">
  import { app, go, uniquePath, saveSong, syncSoon, toast, getDb } from './store.svelte';
  import { searchLrclib, type LrcTrack } from '../services/lrclib';
  import { searchSongsterr } from '../services/proxy';
  import { gather, GETSONGBPM_CREDIT, type Gathered, type SourceId } from '../services/gather';
  import { cachedLookup } from '../data/cache/db';
  import { searchScore } from '../core/search';
  import { splitLyrics, sectionsToChordPro, mergeSections, splitSection, type DraftSection } from '../core/import/sections';
  import { convertChordSheet } from '../core/import/convert';
  import { buildHeader, slugify, beatsPerBar, type Status } from '../core/chordpro';
  import { guessBeatLines } from '../core/import/beatguess';
  import SheetBody from './SheetBody.svelte';
  import StrumEditor from './StrumEditor.svelte';
  import StrumRow from './StrumRow.svelte';
  import type { Result } from '../services/types';

  interface Candidate {
    title: string;
    artist: string;
    album?: string;
    duration?: number;
    lrc?: LrcTrack;
    songsterrUrl?: string;
  }

  let step = $state<'search' | 'draft'>('search');
  let query = $state('');
  let searching = $state(false);
  let candidates = $state<Candidate[]>([]);
  let searched = $state(false);
  let status = $state<Partial<Record<SourceId, Result<unknown>['status'] | 'loading' | 'skipped'>>>({});

  // draft
  let title = $state('');
  let artist = $state('');
  let key = $state('');
  let tempo = $state<number | ''>('');
  let time = $state('4/4');
  let capo = $state(0);
  let tuning = $state('E A D G B E');
  let songsterrUrl = $state('');
  let lrclibId = $state<number | undefined>();
  let sections = $state<DraftSection[]>([]);
  let chordsText = $state('');
  let strum = $state('D.DU.UDU');
  let grid = $state<8 | 16>(8);
  let rhythmOpen = $state(false);
  let ugUrl = $state('');
  let attachment = $state<{ name: string; bytes: Uint8Array } | null>(null);
  let attachErr = $state('');
  let saving = $state(false);
  let showSource = $state(false);
  let showPreview = $state(false);
  /** LRCLIB synced lyrics, for guessing bar lines */
  let synced = $state('');
  let guessBeats = $state(true);

  const cfg = $derived({ proxyUrl: app.settings.proxyUrl || undefined });
  const converted = $derived(chordsText.trim() ? convertChordSheet(chordsText) : null);

  const duplicates = $derived(
    query.trim().length > 1 ? app.library.filter((s) => searchScore(query, { title: s.title, artist: s.artist }) > 0).slice(0, 3) : [],
  );

  let timer: ReturnType<typeof setTimeout> | undefined;
  function onInput() {
    clearTimeout(timer);
    searched = false;
    if (query.trim().length < 3) {
      candidates = [];
      return;
    }
    timer = setTimeout(runSearch, 450);
  }

  async function runSearch() {
    const q = query.trim();
    if (!q) return;
    searching = true;
    const db = getDb();
    const [lrc, ster] = await Promise.all([
      cachedLookup(
        db,
        'lrcsearch2:' + q.toLowerCase(),
        () => searchLrclib(q, cfg),
        (r) => r.status === 'found',
      ),
      app.settings.proxyUrl
        ? cachedLookup(
            db,
            'sterr2:' + q.toLowerCase(),
            () => searchSongsterr(q, cfg),
            (r) => r.status === 'found',
          )
        : Promise.resolve({ status: 'not_found' } as Result<never[]>),
    ]);
    const out: Candidate[] = [];
    for (const t of lrc.data ?? []) {
      // LRCLIB has many near-duplicate uploads: keep one row per title + artist, preferring synced lyrics.
      const dup = out.find((c) => slugify(c.title) === slugify(t.title) && slugify(c.artist) === slugify(t.artist));
      if (dup) {
        if (!dup.lrc?.synced && t.synced) dup.lrc = t;
        continue;
      }
      out.push({ title: t.title, artist: t.artist, album: t.album, duration: t.duration, lrc: t });
    }
    for (const h of (ster.data as { title: string; artist: string; url: string }[] | undefined) ?? []) {
      const mate = out.find((c) => slugify(c.title) === slugify(h.title) && slugify(c.artist) === slugify(h.artist));
      if (mate) mate.songsterrUrl = h.url;
      else out.push({ title: h.title, artist: h.artist, songsterrUrl: h.url });
    }
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const score = (c: Candidate) =>
      words.filter((w) => `${c.title} ${c.artist}`.toLowerCase().includes(w)).length * 2 +
      (c.songsterrUrl ? 3 : 0) +
      (c.lrc?.synced ? 1 : 0);
    candidates = out.sort((a, b) => score(b) - score(a)).slice(0, 6);
    searching = false;
    searched = true;
  }

  async function pick(c: Candidate) {
    if (!c.lrc) {
      // Songsterr-only row: look for lyrics on LRCLIB by title + artist.
      const r = await searchLrclib(`${c.artist} ${c.title}`, cfg);
      const key = (x: string) => slugify(x);
      const hit = (r.data ?? []).find((t) => key(t.title) === key(c.title) && key(t.artist) === key(c.artist) && t.plain);
      if (hit) c = { ...c, lrc: hit };
    }
    title = c.title;
    artist = c.artist;
    lrclibId = c.lrc?.id;
    songsterrUrl = c.songsterrUrl ?? '';
    sections = c.lrc?.plain ? splitLyrics(c.lrc.plain) : [];
    synced = c.lrc?.synced ?? '';
    step = 'draft';
    status = { lyrics: c.lrc?.plain ? 'found' : 'not_found' };
    why = {};
    if (!app.settings.proxyUrl) {
      status = { ...status, bpm: 'skipped', songsterr: c.songsterrUrl ? 'found' : 'skipped', chords: 'skipped' };
      return;
    }
    status = { ...status, bpm: 'loading', songsterr: 'loading', chords: 'loading' };
    const g: Gathered = await cachedLookup(
      getDb(),
      `gather2:${slugify(c.artist)}|${slugify(c.title)}`,
      () => gather({ title: c.title, artist: c.artist, lrc: c.lrc }, cfg, (id, r) => (status = { ...status, [id]: r.status })),
      (v) => [v.bpm, v.songsterr, v.chords].some((r) => r?.status === 'found'),
    );
    status = { lyrics: c.lrc?.plain ? 'found' : 'not_found', bpm: g.bpm?.status, songsterr: g.songsterr?.status, chords: g.chords?.status };
    why = { bpm: g.bpm?.error, songsterr: g.songsterr?.error, chords: g.chords?.error };
    if (g.bpm?.data) {
      if (g.bpm.data.tempo && tempo === '') tempo = g.bpm.data.tempo;
      if (g.bpm.data.key && !key) key = g.bpm.data.key;
      if (g.bpm.data.time && g.bpm.data.time !== time) time = g.bpm.data.time;
    }
    if (g.songsterr?.data && !songsterrUrl) songsterrUrl = g.songsterr.data.url;
    if (g.chords?.data) {
      ugUrl = g.chords.data.url;
      if (!chordsText) chordsText = (g.chords.data.capo ? `Capo ${g.chords.data.capo}\n` : '') + g.chords.data.text;
    }
  }

  function manual() {
    title = query.trim();
    artist = '';
    sections = [];
    synced = '';
    status = {};
    step = 'draft';
  }

  // Fill header fields from the pasted sheet (never overwrite what the user typed)
  $effect(() => {
    const c = converted;
    if (!c) return;
    if (c.capo !== undefined && capo === 0) capo = c.capo;
    if (c.key && !key) key = c.key;
    if (c.tuning && tuning === 'E A D G B E') tuning = c.tuning;
    if (c.tempo && tempo === '') tempo = c.tempo;
  });

  const body = $derived.by(() => {
    if (converted?.hasLyrics) return converted.body;
    const lyr = sections.length ? sectionsToChordPro(sections) : '';
    return (converted?.chordCount ? converted.body + (lyr ? '\n' : '') : '') + lyr;
  });

  // bar lines guessed from line timings + tempo (a starting point, fixed up in the editor)
  const guess = $derived(
    synced && guessBeats && tempo !== '' && Number(tempo) > 0
      ? guessBeatLines(body.split('\n'), synced, { bpm: Number(tempo), perBar: beatsPerBar(time) })
      : null,
  );
  const finalBody = $derived(guess?.matched ? guess.lines.join('\n') : body);

  const text = $derived(
    buildHeader({
      title: title.trim() || 'Untitled',
      artist: artist.trim() || 'Unknown',
      key: key.trim() || undefined,
      capo: capo || undefined,
      tempo: tempo === '' ? undefined : Number(tempo),
      time,
      tuning: tuning.trim() || undefined,
      strum,
      songsterrUrl: songsterrUrl || undefined,
      lrclibId,
      status: 'learning' as Status,
    }).replace('{meta: strum_grid 8}', `{meta: strum_grid ${grid}}`) +
      (attachment ? `{meta: gp_file ${attachFileName()}}\n` : '') +
      '\n' +
      finalBody,
  );

  function attachFileName() {
    const ext = attachment!.name.split('.').pop()!.toLowerCase();
    return uniquePath(artist || 'Unknown', title || 'Untitled')
      .replace(/^songs\//, '')
      .replace(/\.cho$/, '.' + ext);
  }

  async function onFile(e: Event) {
    const f = (e.currentTarget as HTMLInputElement).files?.[0];
    attachErr = '';
    if (!f) return;
    if (!/\.(gp[345x]?|musicxml|mxl)$/i.test(f.name)) {
      attachErr = 'Unsupported file type.';
      return;
    }
    const bytes = new Uint8Array(await f.arrayBuffer());
    try {
      const { validateScore } = await import('./alphatab');
      await validateScore(bytes);
      attachment = { name: f.name, bytes };
    } catch (err) {
      attachErr = `Could not read this file: ${(err as Error).message}`;
    }
  }

  async function save() {
    saving = true;
    const path = uniquePath(artist.trim() || 'Unknown', title.trim() || 'Untitled');
    const extra = attachment ? [{ path: 'songs/' + attachFileName(), content: attachment.bytes }] : [];
    await saveSong(path, text, `Add: ${artist.trim() || 'Unknown'} - ${title.trim() || 'Untitled'}`, extra);
    syncSoon(300);
    toast('Song saved');
    saving = false;
    go({ name: 'song', path }, { replace: true });
  }

  const fmtDur = (s?: number) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '');
  const sIcon = (s?: string) => (s === 'found' ? '✓' : s === 'loading' ? '…' : s === 'error' ? '!' : '–');
  const sCls = (s?: string) => (s === 'found' ? 'ok' : s === 'error' ? 'err' : s === 'loading' ? '' : 'warn');
  let why = $state<Partial<Record<SourceId, string>>>({});
  const sLabel = (s?: string) =>
    (
      ({ found: 'found', not_found: 'not found', error: 'failed', loading: 'looking…', skipped: 'needs proxy (Settings)' }) as Record<
        string,
        string
      >
    )[s ?? ''] ?? '';
</script>

<div class="screen">
  {#if step === 'search'}
    <h1>Add a song</h1>
    <div class="scroll stack">
      <input
        type="search"
        placeholder="Song name, e.g. “Wonderwall Oasis”"
        bind:value={query}
        oninput={onInput}
        onkeydown={(e) => e.key === 'Enter' && (clearTimeout(timer), runSearch())}
        aria-label="Song name"
        enterkeyhint="search"
      />
      {#each duplicates as d}
        <div class="card row dup">
          <div class="grow">
            <b>{d.title}</b>
            <div class="muted sm">{d.artist} · already in your library</div>
          </div>
          <button class="btn small primary" onclick={() => go({ name: 'song', path: d.path })}>Open</button>
        </div>
      {/each}
      {#if searching}<div class="muted">Searching…</div>{/if}
      {#each candidates as c}
        <button class="card cand" onclick={() => pick(c)}>
          <div class="grow">
            <b>{c.title}</b>
            <div class="muted sm">{c.artist}{c.album ? ` · ${c.album}` : ''}{c.duration ? ` · ${fmtDur(c.duration)}` : ''}</div>
          </div>
          {#if c.songsterrUrl}<span class="chip">tab</span>{/if}
          <span class="muted">›</span>
        </button>
      {/each}
      {#if searched && !candidates.length}<div class="muted">
          No matches online{app.settings.proxyUrl ? '' : ' (lyrics lookup needs network access)'}.
        </div>{/if}
      {#if !app.settings.proxyUrl}<div class="muted sm">
          Tip: add a proxy URL in Settings to fetch tempo, key, tab links and chord sheets automatically. Without it you can paste chords
          below.
        </div>{/if}
      <button class="btn" onclick={manual} disabled={!query.trim()}>Create “{query.trim() || '…'}” manually</button>
    </div>
  {:else}
    <header class="top">
      <button class="btn ghost" onclick={() => (step = 'search')}>‹ Search</button><b class="grow center">Draft</b><span style="width:70px"
      ></span>
    </header>
    <div class="scroll stack">
      <div class="srcs">
        {#each [['lyrics', 'Lyrics'], ['bpm', 'Tempo & key'], ['songsterr', 'Tab link'], ['chords', 'Chords']] as [id, name]}
          {#if status[id as SourceId]}<span class="chip {sCls(status[id as SourceId])}">
              {sIcon(status[id as SourceId])}
              {name}: {sLabel(status[id as SourceId])}
            </span>{/if}
        {/each}
        {#each Object.entries(why) as [id, msg]}
          {#if msg}<div class="muted sm" style="width:100%">{id}: {msg}</div>{/if}
        {/each}
        {#if status.bpm === 'found'}<a class="credit" href={GETSONGBPM_CREDIT.url} target="_blank" rel="noopener">
            {GETSONGBPM_CREDIT.text}
          </a>{/if}
      </div>

      <section class="card stack">
        <h2>Details</h2>
        <div class="two">
          <label class="field">Title<input bind:value={title} /></label><label class="field">Artist<input bind:value={artist} /></label>
        </div>
        <div class="two">
          <label class="field">Key (original)<input bind:value={key} placeholder="e.g. F#m" autocapitalize="characters" /></label>
          <label class="field">Tempo<input type="number" inputmode="numeric" bind:value={tempo} placeholder="BPM" /></label>
        </div>
        <div class="two">
          <label class="field">Capo<input type="number" inputmode="numeric" min="0" max="12" bind:value={capo} /></label>
          <label class="field">Tuning<input bind:value={tuning} /></label>
        </div>
        {#if songsterrUrl}<div class="muted sm">Tab: <a href={songsterrUrl} target="_blank" rel="noopener">Songsterr ↗</a></div>{/if}
      </section>

      <section class="card stack">
        <h2>Chords</h2>
        <p class="muted sm">
          {#if ugUrl}Fetched from Ultimate Guitar.
          {/if}Paste a chords-over-lyrics sheet from any site. Capo, tuning and key lines are picked up automatically.
        </p>
        <textarea
          bind:value={chordsText}
          rows="8"
          placeholder={'[Verse 1]\nAm       C\nThere is a house…'}
          spellcheck="false"
          style="font-family:ui-monospace,monospace;font-size:14px"
          aria-label="Pasted chord sheet"></textarea>
        {#if converted}
          <div class="row sm">
            <span class="chip ok">{converted.chordCount} chords</span>{#if converted.capo !== undefined}<span class="chip">
                capo {converted.capo}
              </span>{/if}{#if converted.hasLyrics}<span class="chip">replaces lyrics</span>{:else}<span class="chip warn">
                chords only → grid
              </span>{/if}
          </div>
          {#each converted.warnings as w}<div class="warn sm">⚠ {w}</div>{/each}
          <div class="cmp">
            <div>
              <div class="lbl">Pasted</div>
              <pre>{chordsText}</pre>
            </div>
            <div>
              <div class="lbl">Parsed</div>
              <pre>{converted.body}</pre>
            </div>
          </div>
        {/if}
      </section>

      {#if !converted?.hasLyrics}
        <section class="card stack">
          <h2>Sections {sections.length ? `(${sections.length})` : ''}</h2>
          {#if !sections.length}<div class="muted sm">
              No lyrics found. Paste a chord sheet with lyrics above, or add them later in the editor.
            </div>{/if}
          {#each sections as s, i}
            <details class="sec">
              <summary><b>{s.label}</b> <span class="muted">· {s.lines.length} lines</span></summary>
              <div class="two" style="margin:8px 0">
                <label class="field">Name<input bind:value={s.label} /></label>
                <label class="field">
                  Type<select bind:value={s.kind}>
                    <option value="verse">Verse</option><option value="chorus">Chorus</option><option value="bridge">Bridge</option>
                  </select>
                </label>
              </div>
              {#each s.lines as l, li}
                <div class="ln">
                  {#if li > 0}<button
                      class="cut"
                      onclick={() => (sections = splitSection(sections, i, li))}
                      aria-label="Split section before this line"
                    >
                      ✂ split here
                    </button>{/if}
                  <div>{l}</div>
                </div>
              {/each}
              {#if i < sections.length - 1}<button class="btn small" onclick={() => (sections = mergeSections(sections, i))}>
                  Merge with next
                </button>{/if}
            </details>
          {/each}
        </section>
      {/if}

      <section class="card stack">
        <h2>Rhythm</h2>
        <div class="row">
          <StrumRow pattern={strum} {grid} {time} /><span class="muted sm">{time}{tempo ? ` · ${tempo} BPM` : ''}</span>
          <div class="grow"></div>
          <button class="btn small" onclick={() => (rhythmOpen = true)}>Edit</button>
        </div>
        {#if synced}
          <label class="row sm check">
            <input type="checkbox" bind:checked={guessBeats} />
            Guess bar lines from the synced lyrics
          </label>
          {#if guessBeats}
            {#if tempo === '' || !(Number(tempo) > 0)}
              <div class="warn sm">Set the tempo to place the bar lines.</div>
            {:else if guess?.matched}
              <div class="muted sm">
                Bar lines added to {guess.matched} of {guess.total} lyric lines, from when each line starts and the tempo. Where beat 1 falls
                and how words split inside a line are guesses: check them in the sheet preview and fix them in the editor.
              </div>
            {:else if guess}
              <div class="warn sm">The synced lyrics didn't match these lyric lines, so no bar lines were added.</div>
            {/if}
          {/if}
        {/if}
      </section>

      <section class="card stack">
        <h2>Score (optional)</h2>
        <input
          type="file"
          accept=".gp,.gp3,.gp4,.gp5,.gpx,.musicxml,.mxl"
          onchange={onFile}
          aria-label="Attach Guitar Pro or MusicXML file"
        />
        {#if attachment}<div class="chip ok">✓ {attachment.name}</div>{/if}
        {#if attachErr}<div class="warn sm">{attachErr}</div>{/if}
      </section>

      <details class="card" bind:open={showPreview}>
        <summary>Sheet preview</summary>
        {#if showPreview}<div class="prev"><SheetBody {text} /></div>{/if}
      </details>

      <details class="card" bind:open={showSource}>
        <summary>ChordPro preview</summary>
        <pre class="src">{text}</pre>
      </details>
      <div style="height:84px;flex:none"></div>
    </div>
    <div class="savebar">
      <button class="btn primary big" disabled={saving || !title.trim()} onclick={save}>{saving ? 'Saving…' : 'Save to songbook'}</button>
    </div>
    {#if rhythmOpen}
      <StrumEditor
        value={{ time, tempo: tempo === '' ? undefined : Number(tempo), strum, grid }}
        onclose={() => (rhythmOpen = false)}
        onsave={(r) => {
          time = r.time;
          tempo = r.tempo ?? '';
          strum = r.strum;
          grid = r.grid;
        }}
      />
    {/if}
  {/if}
</div>

<style>
  .screen {
    display: flex;
    flex-direction: column;
    height: 100%;
    position: relative;
  }
  h1 {
    font-size: 32px;
    padding: calc(var(--safe-t) + 12px) 16px 8px;
    letter-spacing: -0.02em;
  }
  h2 {
    font-size: 17px;
  }
  .top {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: calc(var(--safe-t) + 4px) 8px 4px;
    border-bottom: 1px solid var(--line);
  }
  .center {
    text-align: center;
  }
  .scroll {
    flex: 1;
    overflow-y: auto;
    padding: 8px 12px 24px;
    -webkit-overflow-scrolling: touch;
  }
  .sm {
    font-size: 14px;
    margin: 0;
  }
  .cand {
    display: flex;
    align-items: center;
    gap: 10px;
    text-align: left;
    width: 100%;
    min-height: 60px;
  }
  .dup {
    border-color: var(--accent);
  }
  .srcs {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }
  .credit {
    font-size: 12px;
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .cmp {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  .cmp pre,
  .src {
    margin: 0;
    font:
      12px/1.35 ui-monospace,
      monospace;
    background: var(--surface2);
    padding: 8px;
    border-radius: 8px;
    overflow: auto;
    max-height: 260px;
    white-space: pre;
  }
  .lbl {
    font-size: 11px;
    text-transform: uppercase;
    color: var(--muted);
    font-weight: 700;
    margin-bottom: 4px;
  }
  .warn {
    color: var(--warn);
  }
  .sec {
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 8px 10px;
  }
  .sec summary {
    min-height: 36px;
    display: flex;
    align-items: center;
    gap: 6px;
    cursor: pointer;
  }
  .ln {
    font-size: 14px;
  }
  .cut {
    font-size: 12px;
    color: var(--accent);
    padding: 4px 0;
    display: block;
  }
  .check {
    gap: 8px;
    align-items: center;
  }
  .prev {
    margin-top: 10px;
  }
  .savebar {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    padding: 10px 14px calc(var(--safe-b) + 10px);
    background: color-mix(in srgb, var(--bg) 92%, transparent);
    backdrop-filter: blur(10px);
    border-top: 1px solid var(--line);
  }
  .big {
    width: 100%;
    min-height: 50px;
    font-size: 17px;
  }
</style>
