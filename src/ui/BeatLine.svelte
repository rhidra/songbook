<script lang="ts">
  import type { BeatBar, BeatLine } from '../core/chordpro';

  let {
    line,
    show,
    carry = null,
    onchord,
  }: {
    line: BeatLine;
    /** maps stored chord text to displayed chord text */
    show: (c: string) => string;
    /** chord still sounding when this line starts */
    carry?: string | null;
    onchord?: (chord: string, el: HTMLElement) => void;
  } = $props();

  interface Group {
    start: number;
    span: number;
    text: string;
    ext: boolean;
  }

  /** a syllable plus the holds after it share one cell that spans their beats */
  function groups(bar: BeatBar): Group[] {
    const out: Group[] = [];
    bar.beats.forEach((b, i) => {
      if (i === 0 || !b.hold) out.push({ start: i, span: 1, text: b.hold ? '' : b.text, ext: b.hold });
      else {
        const g = out[out.length - 1];
        g.span++;
        g.ext = true;
      }
    });
    return out;
  }

  /** chord sounding at the start of each bar, shown faintly when the bar names none */
  const carried = $derived.by(() => {
    let cur = carry;
    return line.bars.map((bar) => {
      const at = bar.pickup ? null : cur;
      for (const b of bar.beats) for (const c of b.chords) if (!c.startsWith('*')) cur = c;
      return at;
    });
  });

  const describe = (bar: BeatBar) =>
    bar.beats
      .map((b) => `${b.n}${b.chords.length ? ' ' + b.chords.map(show).join(' ') : ''}${b.hold ? ' hold' : b.text ? ' ' + b.text : ''}`)
      .join(', ');
</script>

<div class="bl">
  {#each line.bars as bar, bi}
    <div
      class="bar"
      class:pickup={bar.pickup}
      class:over={bar.over}
      class:end={bi === line.bars.length - 1}
      style="grid-template-columns: repeat({bar.beats.length}, minmax({bar.beats.length > 4 ? 1.05 : 1.45}em, 1fr))"
      role="group"
      aria-label="{bar.pickup ? 'Pickup' : 'Bar'}: {describe(bar)}"
    >
      {#each bar.beats as b, i}
        <div class="ch" style="grid-column:{i + 1}">
          {#each b.chords as c}
            {#if c.startsWith('*')}<span class="ann">{c.slice(1)}</span>
            {:else}<button class="chord" onclick={(e) => onchord?.(c, e.currentTarget as HTMLElement)}>{show(c)}</button>{/if}
          {:else}
            {#if i === 0 && carried[bi]}<span class="carry" title="still {show(carried[bi]!)}">{show(carried[bi]!)}</span>{/if}
          {/each}
        </div>
      {/each}
      {#each groups(bar) as g}
        <div class="tx" style="grid-column:{g.start + 1} / span {g.span}">
          {#if g.text}<span class="w">{g.text}</span>{/if}{#if g.ext}<span class="ext"></span>{/if}
        </div>
      {/each}
      {#each bar.beats as b, i}
        <div class="n" class:one={b.n === 1} style="grid-column:{i + 1}">{b.n}</div>
      {/each}
    </div>
  {/each}
</div>

<style>
  .bl {
    display: flex;
    flex-wrap: wrap;
    align-items: stretch;
    row-gap: 8px;
    margin: 4px 0 18px;
    font-size: var(--lyric-size);
    line-height: 1.25;
  }
  .bar {
    display: inline-grid;
    grid-template-rows: auto auto auto;
    padding: 0 6px 0 5px;
    border-left: 2px solid color-mix(in srgb, var(--text) 45%, transparent);
  }
  .bar.pickup {
    border-left-color: transparent;
    padding-left: 0;
  }
  .bar.end {
    border-right: 2px solid color-mix(in srgb, var(--text) 45%, transparent);
  }
  .bar.over {
    border-left-color: var(--warn);
    background: color-mix(in srgb, var(--warn) 10%, transparent);
  }
  .ch {
    grid-row: 1;
    display: flex;
    gap: 0.25em;
    min-height: 1.5em;
    align-items: flex-end;
  }
  .chord {
    font-weight: 800;
    color: var(--chord);
    font-size: 0.92em;
    line-height: 1.5;
    padding: 0;
    text-align: left;
  }
  .carry {
    font-weight: 700;
    font-size: 0.8em;
    line-height: 1.7;
    color: color-mix(in srgb, var(--chord) 40%, transparent);
  }
  .ann {
    font-style: italic;
    color: var(--muted);
    font-size: 0.8em;
  }
  .tx {
    grid-row: 2;
    display: flex;
    align-items: baseline;
    white-space: pre;
    min-width: 0;
  }
  .w {
    padding-right: 0.3em;
  }
  .ext {
    flex: 1;
    min-width: 0.6em;
    align-self: center;
    border-bottom: 2px dotted color-mix(in srgb, var(--muted) 70%, transparent);
    margin-right: 0.3em;
  }
  .n {
    grid-row: 3;
    font-size: 11px;
    line-height: 1.4;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .n.one {
    color: var(--text);
    font-weight: 800;
  }
</style>
