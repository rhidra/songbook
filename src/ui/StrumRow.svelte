<script lang="ts">
  import { parseStrum } from '../core/chordpro';
  let { pattern, grid = 8, time = '4/4', onclick }: { pattern: string; grid?: number; time?: string; onclick?: () => void } = $props();
  const cells = $derived(parseStrum(pattern));
  // compound time (6/8, 9/8, 12/8) on an eighth-note grid counts every cell: 1 2 3 4 5 6
  const compound = $derived(grid === 8 && /^\s*(6|9|12)\s*\/\s*8/.test(time));
  const perBeat = $derived(compound ? 1 : grid === 16 ? 4 : 2);
  const beatLabel = (i: number) =>
    compound ? String(i + 1) : i % perBeat === 0 ? String(i / perBeat + 1) : grid === 16 ? (i % perBeat === 2 ? '&' : '') : '&';
  const strong = (i: number) => (compound ? i % 3 === 0 : i % perBeat === 0);
  const glyph = (c: string) => (c === 'D' ? '↓' : c === 'U' ? '↑' : c === 'x' ? '×' : '·');
  const name = (c: string) => (({ D: 'down', U: 'up', x: 'muted', '.': 'rest' }) as Record<string, string>)[c] ?? 'rest';
</script>

{#if cells.length}
  <button class="strum" {onclick} aria-label="Strumming pattern, {time}: {cells.map(name).join(', ')}" disabled={!onclick}>
    {#each cells as c, i}
      <span class="cell" class:beat={strong(i)}>
        <span class="g {c}">{glyph(c)}</span>
        <span class="n">{beatLabel(i)}</span>
      </span>
    {/each}
  </button>
{/if}

<style>
  .strum {
    display: inline-flex;
    gap: 2px;
    padding: 4px 6px;
    border-radius: 10px;
    background: var(--surface2);
  }
  .strum:disabled {
    cursor: default;
  }
  .cell {
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 22px;
  }
  .g {
    font-size: 20px;
    line-height: 22px;
    font-weight: 800;
  }
  .g.D {
    color: var(--text);
  }
  .g.U {
    color: var(--chord);
  }
  .g.x,
  .g\. {
    color: var(--muted);
  }
  .n {
    font-size: 10px;
    color: var(--muted);
    height: 12px;
    font-variant-numeric: tabular-nums;
  }
  .beat .n {
    color: var(--text);
    font-weight: 700;
  }
</style>
