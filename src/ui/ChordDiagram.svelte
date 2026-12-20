<script lang="ts">
  import type { Voicing } from '../core/music/diagrams';
  import { describeChord } from '../core/music/diagrams';

  let { name, voicing, size = 64, onclick }: { name: string; voicing: Voicing | undefined; size?: number; onclick?: () => void } = $props();

  const W = 60,
    H = 82,
    L = 10,
    T = 28,
    GW = 8,
    GH = 10; // string spacing 8, fret spacing 10
  const strings = [0, 1, 2, 3, 4, 5];
  const label = $derived(`${describeChord(name)}${voicing ? ', ' + voicing.label : ''}`);
</script>

<button class="diagram" {onclick} aria-label={label} style="width:{size}px">
  <svg viewBox="0 0 {W} {H}" width={size} height={(size * H) / W} role="img" aria-hidden="true">
    <text x={W / 2} y="11" text-anchor="middle" class="nm">{name}</text>
    {#if voicing}
      {#if voicing.baseFret === 1}
        <rect x={L - 1} y={T - 2} width={GW * 5 + 2} height="3" class="nut" />
      {:else}
        <text x="1" y={T + 8} class="bf">{voicing.baseFret}</text>
      {/if}
      {#each [0, 1, 2, 3, 4] as f}
        <line x1={L} x2={L + GW * 5} y1={T + 1 + f * GH} y2={T + 1 + f * GH} class="fret" />
      {/each}
      {#each strings as s}
        <line x1={L + s * GW} x2={L + s * GW} y1={T + 1} y2={T + 1 + GH * 4} class="str" />
      {/each}
      {#if voicing.barre}
        {@const rel = voicing.barre.fret - voicing.baseFret + 1}
        <rect
          x={L + voicing.barre.from * GW - 3}
          y={T + 1 + (rel - 1) * GH + 2}
          width={(voicing.barre.to - voicing.barre.from) * GW + 6}
          height="6"
          rx="3"
          class="dot"
        />
      {/if}
      {#each voicing.frets as f, s}
        {#if f < 0}
          <text x={L + s * GW} y={T - 3} text-anchor="middle" class="mk">×</text>
        {:else if f === 0}
          <circle cx={L + s * GW} cy={T - 6.5} r="2.3" class="open" />
        {:else}
          {@const rel = f - voicing.baseFret + 1}
          {#if rel >= 1 && rel <= 4}<circle cx={L + s * GW} cy={T + 1 + (rel - 1) * GH + GH / 2} r="3.2" class="dot" />{/if}
        {/if}
      {/each}
    {:else}
      <text x={W / 2} y={H / 2 + 6} text-anchor="middle" class="mk">?</text>
    {/if}
  </svg>
</button>

<style>
  .diagram {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    border-radius: 10px;
    padding: 2px;
    flex: none;
  }
  .nm {
    font-size: 10px;
    font-weight: 800;
    fill: var(--chord);
  }
  .bf {
    font-size: 7px;
    fill: var(--muted);
  }
  .nut {
    fill: var(--text);
  }
  .fret,
  .str {
    stroke: var(--muted);
    stroke-width: 0.6;
  }
  .dot {
    fill: var(--text);
  }
  .open {
    fill: none;
    stroke: var(--text);
    stroke-width: 0.9;
  }
  .mk {
    font-size: 8px;
    fill: var(--muted);
  }
</style>
