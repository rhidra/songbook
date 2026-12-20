<script lang="ts">
  import { onMount, onDestroy, untrack } from 'svelte';
  import { app, readSong, saveSong, go, back, syncSoon, toast, deleteSong, saveSettings, engine } from './store.svelte';
  import {
    toSong,
    setMeta,
    setDirective,
    setSectionStrum,
    editChordAt,
    recentChords,
    distinctChords,
    allChords,
    songHasBars,
    STATUSES,
    type Status,
  } from '../core/chordpro';
  import { parseKey, guessKey, parseChord, displayChord, transposeKey, formatKey, spellingForKey, type Key } from '../core/music/chord';
  import { rankCapo } from '../core/music/capo';
  import { voicingsFor, parseDefine, type Voicing } from '../core/music/diagrams';
  import SheetBody from './SheetBody.svelte';
  import ViewToggle from './ViewToggle.svelte';
  import ChordDiagram from './ChordDiagram.svelte';
  import ChordPicker from './ChordPicker.svelte';
  import StrumEditor from './StrumEditor.svelte';
  import Sheet from './Sheet.svelte';
  import { Metronome, beatsPerBar } from './metronome';
  import { GETSONGBPM_CREDIT } from '../services/gather';

  let { path }: { path: string } = $props();

  let text = $state<string | null>(null);
  let transpose = $state(0);
  let capo = $state(0);
  let tab = $state<'sheet' | 'score'>('sheet');
  let editing = $state(false);
  let picker = $state<{ line: number; pos: number; current: string | null } | null>(null);
  let pop = $state<{ chord: string; x: number; y: number } | null>(null);
  let rhythm = $state(false);
  let menu = $state(false);
  let voicingIdx = $state<Record<string, number>>({});
  let metroOn = $state(false);
  let pulse = $state(false);
  let metroBpm = $state(90);
  let metro: Metronome | null = null;
  let Score = $state<typeof import('./ScoreTab.svelte').default | null>(null);
  let attachment = $state<string | null>(null);

  const song = $derived(text === null ? null : toSong(text));
  const key = $derived<Key | null>(
    song
      ? (parseKey(song.meta.key) ??
          guessKey(
            allChords(song)
              .map(parseChord)
              .filter((c): c is NonNullable<typeof c> => !!c),
          ))
      : null,
  );
  const sounding = $derived(key ? transposeKey(key, transpose) : null);
  const shapes = $derived(key ? transposeKey(key, transpose - capo) : null);
  const fmt = (k: Key | null) => (k ? formatKey(k, spellingForKey(k)) : '–');
  const shift = $derived(transpose - capo);
  const show = (c: string) => displayChord(c, { transpose, capo, key });
  const unshow = (c: string) => displayChord(c, { transpose: -shift, capo: 0, key: shapes });

  const chords = $derived(song ? distinctChords(song) : []);
  const suggestions = $derived.by(() => {
    if (!song) return [];
    const snd = allChords(song).map((c) => displayChord(c, { transpose, capo: 0, key }));
    return rankCapo(snd).slice(0, 3);
  });

  onMount(async () => {
    const t = await readSong(path);
    if (t === undefined) {
      text = '';
      return;
    }
    text = t;
    const m = toSong(t).meta;
    transpose = m.transpose;
    capo = m.capo;
    metroBpm = m.tempo ?? 90;
    attachment = await findAttachment();
  });

  async function findAttachment() {
    const files = await engine.list();
    const base = path.replace(/\.cho$/, '.');
    return files.find((f) => f.path.startsWith(base) && !f.path.endsWith('.cho'))?.path ?? null;
  }

  // ---- persistence of transpose/capo (debounced) -------------------------------------
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  let dirty = false;
  function persist() {
    dirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 600);
  }
  async function flush() {
    clearTimeout(saveTimer);
    if (!dirty || text === null) return;
    dirty = false;
    let t = await readSong(path);
    if (t === undefined) return;
    t = setMeta(t, 'transpose', transpose);
    t = capo ? setDirective(t, 'capo', capo) : setDirective(t, 'capo', null);
    if (t !== text) {
      text = t;
      await saveSong(path, t);
    }
  }
  onDestroy(() => {
    void flush().then(() => syncSoon(200));
    metro?.stop();
    wake?.release?.();
  });

  const setTranspose = (n: number) => {
    transpose = Math.max(-11, Math.min(11, n));
    persist();
  };
  const setCapo = (n: number) => {
    capo = Math.max(0, Math.min(9, n));
    persist();
  };

  // ---- chord popover / strip ----------------------------------------------------------------
  const defineFor = (stored: string): Voicing[] | undefined => {
    const d = song?.meta.defines[stored];
    const p = d ? parseDefine(d) : null;
    return p && shift === 0 ? [p.voicing] : undefined;
  };
  function voicingOf(shown: string, stored?: string) {
    const v = voicingsFor(shown, stored ? defineFor(stored) : undefined);
    return v[(voicingIdx[shown] ?? 0) % Math.max(1, v.length)];
  }
  const cycle = (shown: string, stored?: string) => {
    const n = voicingsFor(shown, stored ? defineFor(stored) : undefined).length || 1;
    voicingIdx[shown] = ((voicingIdx[shown] ?? 0) + 1) % n;
  };
  function openPop(shown: string, stored: string, el: HTMLElement) {
    const r = el.getBoundingClientRect();
    pop = {
      chord: shown,
      x: Math.max(8, Math.min(innerWidth - 150, r.left - 40)),
      y: r.bottom + 6 > innerHeight - 260 ? r.top - 150 : r.bottom + 6,
    };
    void stored;
  }

  // ---- editing chords ------------------------------------------------------------------------------
  async function pickChord(chord: string | null) {
    if (!picker || text === null) return;
    const stored = chord ? unshow(chord) : null;
    const next = editChordAt(text, picker.line, picker.pos, stored);
    picker = null;
    text = next;
    if (chord) await saveSettings({ recentChords: recentChords(app.settings.recentChords, chord) });
    await saveSong(path, next);
    syncSoon();
  }

  // ---- header actions ----------------------------------------------------------------------------------
  async function practiced() {
    if (text === null) return;
    const today = new Date().toISOString().slice(0, 10);
    text = setMeta(text, 'last_practiced', today);
    await saveSong(path, text);
    toast('Logged: practiced today');
    syncSoon();
  }
  async function setStatus(s: Status) {
    if (text === null) return;
    text = setMeta(text, 'status', s);
    await saveSong(path, text);
    menu = false;
    syncSoon();
  }
  async function saveRhythm(r: { time: string; tempo: number | undefined; strum: string; grid: 8 | 16 }) {
    if (text === null) return;
    let t = text;
    t = setDirective(t, 'time', r.time);
    t = setDirective(t, 'tempo', r.tempo ?? null);
    t = setMeta(t, 'strum', r.strum);
    t = setMeta(t, 'strum_grid', r.grid);
    text = t;
    if (r.tempo) metroBpm = r.tempo;
    await saveSong(path, t);
    syncSoon();
  }
  async function sectionStrum(startLine: number, strum: string | null) {
    if (text === null) return;
    text = setSectionStrum(text, startLine, strum);
    await saveSong(path, text);
  }
  async function remove() {
    if (!confirm('Delete this song? Git history will still keep it.')) return;
    await deleteSong(path);
    back();
  }

  // ---- metronome --------------------------------------------------------------------------------------------
  function toggleMetro() {
    if (metroOn) {
      metro?.stop();
      metroOn = false;
      return;
    }
    metro = new Metronome(metroBpm, beatsPerBar(song?.meta.time), (b) => {
      pulse = true;
      void b;
      setTimeout(() => (pulse = false), 90);
    });
    metro.start();
    metroOn = true;
  }
  const bump = (d: number) => {
    metroBpm = Math.max(30, Math.min(300, metroBpm + d));
    metro?.setBpm(metroBpm);
  };

  // ---- score tab -----------------------------------------------------------------------------------------------
  async function openScore() {
    tab = 'score';
    if (!Score) Score = (await import('./ScoreTab.svelte')).default;
  }

  let wake: any = null;
  const strumSections = $derived(
    song
      ? song.blocks
          .filter((b) => b.kind === 'verse' || b.kind === 'chorus' || b.kind === 'bridge')
          .map((b) => ({ startLine: b.startLine, label: b.label, strum: b.strum }))
      : [],
  );
</script>

<div class="screen">
  <header class="top">
    <button class="btn ghost" onclick={back} aria-label="Back">‹ Library</button>
    <div class="grow"></div>
    {#if attachment}
      <div class="seg" role="tablist">
        <button role="tab" aria-selected={tab === 'sheet'} class:on={tab === 'sheet'} onclick={() => (tab = 'sheet')}>Sheet</button>
        <button role="tab" aria-selected={tab === 'score'} class:on={tab === 'score'} onclick={openScore}>Score</button>
      </div>
    {/if}
    <button class="btn ghost" onclick={() => go({ name: 'edit', path })}>Edit</button>
    <button class="btn ghost" aria-label="More" onclick={() => (menu = true)}>⋯</button>
  </header>

  {#if text === null}
    <div class="center muted">Loading…</div>
  {:else if song}
    <div class="scroll" id="scroller">
      <div class="wrap">
        <div class="titlebar">
          <h1>{song.meta.title || 'Untitled'}</h1>
          <div class="muted artist">{song.meta.artist}</div>
        </div>
        {#if tab === 'sheet'}
          <div class="chips">
            {#if sounding}<span class="chip">Key {fmt(sounding)}</span>{/if}
            <span class="chip">Capo {capo || '–'}</span>
            {#if song.meta.tempo}<span class="chip">♩ {song.meta.tempo}</span>{/if}
            {#if song.meta.time}<span class="chip">{song.meta.time}</span>{/if}
            {#if song.meta.tuning}<span class="chip">{song.meta.tuning === 'E A D G B E' ? 'Standard' : song.meta.tuning}</span>{/if}
            <button class="chip status {song.meta.status}" onclick={() => (menu = true)}>{song.meta.status}</button>
          </div>
          <div class="actions">
            <button class="btn small primary" onclick={() => go({ name: 'play', path })}>▶ Play mode</button>
            <button class="btn small" class:primary={metroOn} onclick={toggleMetro} aria-pressed={metroOn}>
              <span class="dot" class:on={pulse}></span> Metronome
            </button>
            <button class="btn small" onclick={() => (rhythm = true)}>Rhythm</button>
            <button class="btn small" class:primary={editing} onclick={() => (editing = !editing)} aria-pressed={editing}>
              Edit chords
            </button>
            {#if song.meta.songsterrUrl}<a class="btn small" href={song.meta.songsterrUrl} target="_blank" rel="noopener">
                Songsterr ↗
              </a>{/if}
            <button class="btn small" onclick={practiced}>✓ Practiced today</button>
          </div>
          {#if metroOn}
            <div class="metro row">
              <button class="btn small" onclick={() => bump(-5)} aria-label="Slower">−5</button>
              <b class="bpm">{metroBpm} BPM</b>
              <button class="btn small" onclick={() => bump(5)} aria-label="Faster">+5</button>
            </div>
          {/if}
          <p class="summary" aria-live="polite">
            {#if sounding && shapes}Sounds in <b>{fmt(sounding)}</b>, play <b>{fmt(shapes)}</b> shapes{capo
                ? `, capo ${capo}`
                : ', no capo'}{:else}No key set. Add <code>{'{key: C}'}</code> in the editor for spelling and capo hints.{/if}
          </p>
        {/if}

        {#if tab === 'sheet'}
          {#if chords.length}
            <div class="strip" aria-label="Chord diagrams">
              {#each chords as c (c)}
                {@const shown = show(c)}
                <ChordDiagram name={shown} voicing={voicingOf(shown, c)} onclick={() => cycle(shown, c)} />
              {/each}
            </div>
          {/if}
          {#if songHasBars(song) && !editing}<div class="vt"><ViewToggle /></div>{/if}
          {#if editing}<div class="hint">Tap a word to add a chord, or a chord to change or remove it.</div>{/if}
          <SheetBody
            {text}
            {transpose}
            {capo}
            {editing}
            view={app.settings.view}
            onchord={openPop}
            onpick={(line, pos, current) => (picker = { line, pos, current: current ? show(current) : null })}
            onstrum={() => (rhythm = true)}
          />
          {#if song.meta.status && app.settings.proxyUrl}<div class="credit muted">
              <a href={GETSONGBPM_CREDIT.url} target="_blank" rel="noopener">{GETSONGBPM_CREDIT.text}</a>
            </div>{/if}
        {:else if Score && attachment}
          <Score {path} {attachment} bpm={song.meta.tempo} />
        {:else}<div class="center muted">Loading score…</div>{/if}
        <div class="spacer"></div>
      </div>
    </div>

    {#if tab === 'sheet'}
      <footer class="toolbar">
        {#if suggestions.length && tab === 'sheet'}
          <div class="sugg" aria-label="Capo suggestions">
            <span class="muted s">Capo:</span>
            {#each suggestions as s}
              <button class="chip pick" class:on={capo === s.capo} onclick={() => setCapo(s.capo)} title={s.shapes.join(' ')}>
                {s.capo || 'none'} <span class="muted">· {s.shapes.slice(0, 4).join(' ')}</span>
              </button>
            {/each}
          </div>
        {/if}
        <div class="ctl">
          <div class="grp" role="group" aria-label="Transpose">
            <button class="btn" onclick={() => setTranspose(transpose - 1)} aria-label="Transpose down">−</button>
            <div class="val"><small>Transpose</small>{transpose > 0 ? '+' : ''}{transpose}</div>
            <button class="btn" onclick={() => setTranspose(transpose + 1)} aria-label="Transpose up">+</button>
          </div>
          <div class="grp" role="group" aria-label="Capo">
            <button class="btn" onclick={() => setCapo(capo - 1)} aria-label="Capo down">−</button>
            <div class="val"><small>Capo</small>{capo}</div>
            <button class="btn" onclick={() => setCapo(capo + 1)} aria-label="Capo up">+</button>
          </div>
        </div>
        <div class="keys">
          <button class="btn small" onclick={() => setTranspose(transpose - 1)}>Too high ↓</button>
          <button class="btn small" onclick={() => setTranspose(0)} disabled={transpose === 0}>Reset</button>
          <button class="btn small" onclick={() => setTranspose(transpose + 1)}>Too low ↑</button>
        </div>
      </footer>
    {/if}
  {/if}

  {#if pop}
    <div class="popscrim" onclick={() => (pop = null)} role="presentation"></div>
    <div class="pop" style="left:{pop.x}px; top:{pop.y}px">
      <ChordDiagram name={pop.chord} voicing={voicingOf(pop.chord, undefined)} size={110} onclick={() => cycle(pop!.chord)} />
      <div class="muted" style="font-size:11px;text-align:center">tap to cycle</div>
    </div>
  {/if}

  {#if picker}
    <ChordPicker current={picker.current} recent={app.settings.recentChords} onpick={pickChord} onclose={() => (picker = null)} />
  {/if}
  {#if rhythm && song}
    <StrumEditor
      value={{ time: song.meta.time ?? '4/4', tempo: song.meta.tempo, strum: song.meta.strum ?? 'D.DU.UDU', grid: song.meta.strumGrid }}
      sections={strumSections}
      onsave={saveRhythm}
      onsection={sectionStrum}
      onclose={() => (rhythm = false)}
    />
  {/if}
  {#if menu && song}
    <Sheet title="Song" onclose={() => (menu = false)}>
      <div class="stack">
        <div class="lbl">Status</div>
        <div class="row" style="flex-wrap:wrap">
          {#each STATUSES as s}<button class="btn small" class:primary={song.meta.status === s} onclick={() => setStatus(s)}>
              {s}
            </button>{/each}
        </div>
        <button
          class="btn"
          onclick={() => {
            menu = false;
            go({ name: 'edit', path });
          }}
        >
          Edit ChordPro source
        </button>
        <button class="btn danger" onclick={remove}>Delete song…</button>
      </div>
    </Sheet>
  {/if}
</div>

<style>
  .screen {
    position: fixed;
    inset: 0;
    display: flex;
    flex-direction: column;
    background: var(--bg);
    animation: push 0.22s ease-out;
    z-index: 10;
  }
  @keyframes push {
    from {
      transform: translateX(30%);
      opacity: 0.4;
    }
  }
  .top {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: calc(var(--safe-t) + 4px) 8px 4px;
    border-bottom: 1px solid var(--line);
    background: var(--bg);
  }
  .scroll {
    flex: 1;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    contain: content;
  }
  .wrap {
    max-width: 760px;
    margin: 0 auto;
    padding: 14px 16px 0;
  }
  .center {
    padding: 60px 0;
    text-align: center;
  }
  h1 {
    font-size: 28px;
    letter-spacing: -0.02em;
  }
  .artist {
    font-size: 17px;
    margin-top: 2px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 12px 0 8px;
  }
  .status {
    text-transform: capitalize;
  }
  .status.learning {
    color: var(--warn);
  }
  .status.can-play,
  .status.polished {
    color: var(--ok);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 8px 0;
  }
  .actions a.btn {
    text-decoration: none;
    color: var(--text);
  }
  .summary {
    margin: 8px 0 14px;
    padding: 10px 12px;
    background: var(--surface);
    border-radius: 12px;
    border: 1px solid var(--line);
    font-size: 15px;
  }
  .summary b {
    color: var(--chord);
  }
  .strip {
    display: flex;
    gap: 4px;
    overflow-x: auto;
    padding: 4px 0 14px;
    scrollbar-width: none;
    margin: 0 -4px;
  }
  .vt {
    margin-bottom: 12px;
  }
  .hint {
    padding: 8px 12px;
    margin-bottom: 10px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--accent) 18%, var(--surface));
    font-size: 14px;
  }
  .spacer {
    height: 40px;
  }
  .credit {
    font-size: 12px;
    text-align: center;
    margin-top: 20px;
  }
  .toolbar {
    border-top: 1px solid var(--line);
    background: var(--surface);
    padding: 8px 12px calc(var(--safe-b) + 8px);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .sugg {
    display: flex;
    gap: 6px;
    align-items: center;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .sugg .s {
    font-size: 13px;
  }
  .chip.pick {
    min-height: 32px;
    padding: 0 12px;
  }
  .chip.pick.on {
    background: var(--accent);
    color: var(--accent-ink);
  }
  .chip.pick.on .muted {
    color: inherit;
    opacity: 0.8;
  }
  .ctl {
    display: flex;
    gap: 12px;
    justify-content: center;
  }
  .grp {
    display: flex;
    align-items: center;
    gap: 4px;
    flex: 1;
    max-width: 240px;
  }
  .grp .btn {
    width: 52px;
    font-size: 24px;
    flex: none;
  }
  .val {
    flex: 1;
    text-align: center;
    font-weight: 800;
    font-size: 22px;
    font-variant-numeric: tabular-nums;
    display: flex;
    flex-direction: column;
    line-height: 1;
  }
  .val small {
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
    margin-bottom: 2px;
  }
  .keys {
    display: flex;
    gap: 8px;
    justify-content: center;
  }
  .seg {
    display: inline-flex;
    background: var(--surface2);
    border-radius: 10px;
    padding: 2px;
  }
  .seg button {
    padding: 6px 14px;
    border-radius: 8px;
    font-weight: 600;
    font-size: 14px;
  }
  .seg button.on {
    background: var(--surface);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
  }
  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--muted);
    display: inline-block;
    transition: transform 0.08s;
  }
  .dot.on {
    background: var(--accent);
    transform: scale(1.5);
  }
  .metro {
    justify-content: center;
    margin: 4px 0 8px;
  }
  .bpm {
    min-width: 90px;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  .popscrim {
    position: fixed;
    inset: 0;
    z-index: 30;
  }
  .pop {
    position: fixed;
    z-index: 31;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 16px;
    padding: 8px;
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
  }
  .lbl {
    font-size: 12px;
    font-weight: 700;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
</style>
