<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { engine } from './store.svelte';
  import { createApi } from './alphatab';

  let { path, attachment, bpm }: { path: string; attachment: string; bpm?: number } = $props();
  let host: HTMLDivElement;
  let api: any = null;
  let tracks = $state<{ index: number; name: string }[]>([]);
  let selected = $state<number[]>([0]);
  let ready = $state(false);
  let playing = $state(false);
  let speed = $state(100);
  let loop = $state(false);
  let countIn = $state(false);
  let error = $state('');
  let loadingSound = $state(0);
  let score: any = null;
  void path;
  void bpm;

  onMount(async () => {
    try {
      const rec = await engine.read(attachment);
      if (!rec?.bytes) throw new Error('Score file is not on this device yet. Sync first.');
      api = createApi(host);
      api.scoreLoaded.on((s: any) => {
        score = s;
        tracks = s.tracks.map((t: any, i: number) => ({ index: i, name: t.name || `Track ${i + 1}` }));
        const guitar = s.tracks.findIndex((t: any) => !t.isPercussion);
        selected = [guitar >= 0 ? guitar : 0];
        api.renderTracks([s.tracks[selected[0]]]);
      });
      api.soundFontLoad.on((e: any) => (loadingSound = Math.round((e.loaded / e.total) * 100)));
      api.playerReady.on(() => (ready = true));
      api.playerStateChanged.on((e: any) => (playing = e.state === 1));
      api.error.on((e: any) => (error = String(e?.message ?? e)));
      api.load(new Uint8Array(rec.bytes));
    } catch (e) {
      error = (e as Error).message;
    }
  });
  onDestroy(() => {
    try {
      api?.destroy();
    } catch {
      /* ignore */
    }
  });

  function toggleTrack(i: number) {
    selected = selected.includes(i) ? selected.filter((x) => x !== i) : [...selected, i].sort((a, b) => a - b);
    if (!selected.length) selected = [i];
    api.renderTracks(selected.map((x) => score.tracks[x]));
  }
  const toggle = () => api?.playPause();
  const stop = () => api?.stop();
  function setSpeed(v: number) {
    speed = Math.max(25, Math.min(150, v));
    if (api) api.playbackSpeed = speed / 100;
  }
  function toggleLoop() {
    loop = !loop;
    if (api) api.isLooping = loop;
  }
  function toggleCount() {
    countIn = !countIn;
    if (api) api.countInVolume = countIn ? 1 : 0;
  }
  function clearRange() {
    api?.updatePlaybackRange?.(null);
  }
</script>

<div class="score">
  {#if error}<div class="err">⚠ {error}</div>{/if}
  <div class="bar" role="toolbar" aria-label="Playback">
    <button class="btn primary" onclick={toggle} disabled={!ready} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚' : '▶'}</button>
    <button class="btn" onclick={stop} disabled={!ready} aria-label="Stop">■</button>
    <button class="btn small" class:primary={loop} onclick={toggleLoop} aria-pressed={loop}>Loop</button>
    <button class="btn small" class:primary={countIn} onclick={toggleCount} aria-pressed={countIn}>Count-in</button>
    <div class="sp">
      <button class="btn small" onclick={() => setSpeed(speed - 5)} aria-label="Slower">−</button>
      <span>{speed}%</span>
      <button class="btn small" onclick={() => setSpeed(speed + 5)} aria-label="Faster">+</button>
    </div>
  </div>
  <input
    type="range"
    min="25"
    max="150"
    step="5"
    value={speed}
    oninput={(e) => setSpeed(Number(e.currentTarget.value))}
    aria-label="Playback speed"
    style="padding:0"
  />
  {#if !ready && !error}<div class="muted sm">Loading sound{loadingSound ? ` ${loadingSound}%` : ''}…</div>{/if}
  <div class="muted sm">
    Drag across bars on the score to select a range to loop. <button class="lnk" onclick={clearRange}>Clear selection</button>
  </div>
  {#if tracks.length > 1}
    <div class="tracks" role="group" aria-label="Tracks">
      {#each tracks as t}<button
          class="chip pick"
          class:on={selected.includes(t.index)}
          onclick={() => toggleTrack(t.index)}
          aria-pressed={selected.includes(t.index)}
        >
          {t.name}
        </button>{/each}
    </div>
  {/if}
  <div class="at" bind:this={host}></div>
</div>

<style>
  .score {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .sp {
    display: flex;
    gap: 4px;
    align-items: center;
    font-variant-numeric: tabular-nums;
  }
  .sm {
    font-size: 13px;
  }
  .err {
    color: var(--err);
  }
  .lnk {
    color: var(--accent);
    text-decoration: underline;
  }
  .tracks {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }
  .chip.pick {
    min-height: 36px;
    padding: 0 12px;
  }
  .chip.pick.on {
    background: var(--accent);
    color: var(--accent-ink);
  }
  .at {
    background: #fff;
    min-height: 50vh;
    color: #000;
    border-radius: 12px;
    padding: 8px;
    overflow-x: auto;
    min-height: 200px;
  }
  .at :global(.at-cursor-bar) {
    background: rgba(255, 200, 0, 0.25);
  }
  .at :global(.at-cursor-beat) {
    background: rgba(64, 64, 255, 0.75);
    width: 3px;
  }
  .at :global(.at-selection div) {
    background: rgba(64, 64, 255, 0.1);
  }
  .at :global(.at-highlight *) {
    fill: #4040ff;
    stroke: #4040ff;
  }
</style>
