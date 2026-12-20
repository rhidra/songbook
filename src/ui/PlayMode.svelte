<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { app, readSong, back } from './store.svelte';
  import { toSong, songHasBars } from '../core/chordpro';
  import SheetBody from './SheetBody.svelte';
  import ViewToggle from './ViewToggle.svelte';
  import { Metronome, beatsPerBar } from './metronome';

  let { path }: { path: string } = $props();
  let text = $state<string | null>(null);
  let controls = $state(true);
  let scrolling = $state(false);
  let speed = $state(1); // multiplier on the tempo-derived speed
  let scroller: HTMLDivElement;
  let metroOn = $state(false);
  let pulse = $state(false);
  let bpm = $state(90);
  let metro: Metronome | null = null;
  let wake: { release: () => Promise<void> } | null = null;
  let raf = 0;
  let size = $state(1.25);

  const song = $derived(text === null ? null : toSong(text));
  const transpose = $derived(song?.meta.transpose ?? 0);
  const capo = $derived(song?.meta.capo ?? 0);

  onMount(async () => {
    text = (await readSong(path)) ?? '';
    bpm = toSong(text).meta.tempo ?? 90;
    await lock();
    document.addEventListener('visibilitychange', onVis);
  });
  onDestroy(() => {
    cancelAnimationFrame(raf);
    metro?.stop();
    void wake?.release();
    document.removeEventListener('visibilitychange', onVis);
  });

  async function lock() {
    try {
      wake = await (navigator as any).wakeLock?.request('screen');
    } catch {
      /* not supported or denied */
    }
  }
  const onVis = () => {
    if (document.visibilityState === 'visible') void lock();
  };

  /** px/s so the song takes roughly (lines × 2 bars) at the song tempo. */
  function basePxPerSec(): number {
    if (!song) return 20;
    const lines = song.blocks.reduce((n, b) => n + b.items.filter((i) => i.type === 'lyric' || i.type === 'grid').length, 0) || 1;
    const secs = lines * 2 * beatsPerBar(song.meta.time) * (60 / (song.meta.tempo ?? 90));
    return Math.max(4, (scroller.scrollHeight - scroller.clientHeight) / secs);
  }
  let last = 0;
  let acc = 0;
  function step(t: number) {
    if (!scrolling) return;
    const dt = last ? (t - last) / 1000 : 0;
    last = t;
    acc += basePxPerSec() * speed * dt;
    if (acc >= 1) {
      scroller.scrollTop += Math.floor(acc);
      acc -= Math.floor(acc);
    }
    raf = requestAnimationFrame(step);
  }
  function toggleScroll() {
    scrolling = !scrolling;
    last = 0;
    if (scrolling) raf = requestAnimationFrame(step);
  }
  function toggleMetro() {
    if (metroOn) {
      metro?.stop();
      metroOn = false;
      return;
    }
    metro = new Metronome(bpm, beatsPerBar(song?.meta.time), () => {
      pulse = true;
      setTimeout(() => (pulse = false), 90);
    });
    metro.start();
    metroOn = true;
  }
  const tapScreen = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest('button, a, .bar')) return;
    controls = !controls;
  };
</script>

<div class="play" style="--lyric-size: calc(var(--lyric-base, 18px) * {size})">
  <div
    class="scroller"
    bind:this={scroller}
    onclick={tapScreen}
    onkeydown={() => {}}
    role="presentation"
    ontouchstart={() => {
      if (scrolling) {
        /* let the user take over briefly */
      }
    }}
  >
    {#if song}
      <div class="inner">
        <h1>{song.meta.title}</h1>
        <div class="muted sub">
          {song.meta.artist}{capo ? ` · capo ${capo}` : ''}{transpose ? ` · ${transpose > 0 ? '+' : ''}${transpose}` : ''}
        </div>
        {#if text !== null}<SheetBody {text} {transpose} {capo} showStrum={true} view={app.settings.view} />{/if}
        <div style="height:60vh"></div>
      </div>
    {/if}
  </div>
  {#if metroOn}<div class="beat" class:on={pulse}></div>{/if}
  {#if controls}
    <div class="bar top">
      <button class="btn" onclick={back}>✕ Close</button>
      {#if song && songHasBars(song)}<ViewToggle />{/if}
    </div>
    <div class="bar bottom">
      <button class="btn" class:primary={scrolling} onclick={toggleScroll} aria-pressed={scrolling}>
        {scrolling ? '❚❚ Scroll' : '▶ Scroll'}
      </button>
      <div class="sp">
        <button class="btn small" onclick={() => (speed = Math.max(0.25, speed - 0.15))} aria-label="Slower">−</button>
        <span>{speed.toFixed(2)}×</span>
        <button class="btn small" onclick={() => (speed = Math.min(3, speed + 0.15))} aria-label="Faster">+</button>
      </div>
      <button class="btn" class:primary={metroOn} onclick={toggleMetro} aria-pressed={metroOn}>♩ {bpm}</button>
      <div class="sp">
        <button class="btn small" onclick={() => (size = Math.max(0.8, size - 0.1))} aria-label="Smaller text">A−</button>
        <button class="btn small" onclick={() => (size = Math.min(2, size + 0.1))} aria-label="Larger text">A+</button>
      </div>
    </div>
  {/if}
</div>

<style>
  .play {
    position: fixed;
    inset: 0;
    z-index: 20;
    background: var(--bg);
  }
  .scroller {
    position: absolute;
    inset: 0;
    overflow-y: auto;
    padding-top: var(--safe-t);
    -webkit-overflow-scrolling: touch;
  }
  .inner {
    max-width: 820px;
    margin: 0 auto;
    padding: 84px 18px 0;
  }
  h1 {
    font-size: 30px;
  }
  .sub {
    margin-bottom: 18px;
  }
  .bar {
    position: fixed;
    left: 0;
    right: 0;
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: center;
    padding: 10px 12px;
    background: color-mix(in srgb, var(--surface) 92%, transparent);
    backdrop-filter: blur(12px);
    z-index: 25;
  }
  .bar.top {
    top: 0;
    padding-top: calc(var(--safe-t) + 8px);
    justify-content: space-between;
  }
  .bar.bottom {
    bottom: 0;
    padding-bottom: calc(var(--safe-b) + 10px);
    flex-wrap: wrap;
  }
  .sp {
    display: flex;
    align-items: center;
    gap: 4px;
    font-variant-numeric: tabular-nums;
  }
  .beat {
    position: fixed;
    top: calc(var(--safe-t) + 10px);
    right: 14px;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: var(--muted);
    z-index: 26;
    opacity: 0.4;
  }
  .beat.on {
    background: var(--accent);
    opacity: 1;
    transform: scale(1.4);
  }
</style>
