<script lang="ts">
  import type { Segment } from '../core/chordpro';

  let {
    segments,
    show,
    onchord,
    editing = false,
    onpick,
  }: {
    segments: Segment[];
    /** maps stored chord text to displayed chord text */
    show: (c: string) => string;
    onchord?: (chord: string, el: HTMLElement) => void;
    editing?: boolean;
    /** edit mode: user tapped a word or an existing chord */
    onpick?: (pos: number, current: string | null) => void;
  } = $props();

  const hasChords = $derived(segments.some((s) => s.chord !== null));
  // character offset of each segment start, for edit mode
  const starts = $derived(segments.reduce<number[]>((a, s, i) => (a.push(i ? a[i - 1] + segments[i - 1].text.length : 0), a), []));
  const words = (t: string) => t.match(/\S+\s*|\s+/g) ?? [];
</script>

<div class="line" class:plain={!hasChords && !editing}>
  {#each segments as s, i}
    <span class="seg">
      {#if hasChords || editing}
        {#if s.chord !== null}
          {#if editing}
            <button class="ch" onclick={() => onpick?.(starts[i], s.chord)}>{show(s.chord)}</button>
          {:else if !s.chord.startsWith('*')}
            <button class="ch" onclick={(e) => onchord?.(s.chord!, e.currentTarget as HTMLElement)}>{show(s.chord)}</button>
          {:else}
            <span class="ann">{s.chord.slice(1)}</span>
          {/if}
        {:else}<span class="ch empty">&nbsp;</span>{/if}
      {/if}
      {#if editing}
        <span class="tx">
          {#each words(s.text) as w, wi}<button
              class="w"
              onclick={() => onpick?.(starts[i] + words(s.text).slice(0, wi).join('').length, null)}
            >
              {w}
            </button>{/each}
        </span>
      {:else}
        <span class="tx">{s.text || (s.chord !== null ? '\u00a0' : '')}</span>
      {/if}
    </span>
  {/each}
  {#if editing && segments.every((s) => !s.text)}<button class="w addhint" onclick={() => onpick?.(0, null)}>＋ add chord</button>{/if}
</div>

<style>
  .line {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    font-size: var(--lyric-size);
    line-height: 1.25;
    margin: 2px 0;
  }
  .line.plain {
    display: block;
    padding-top: 2px;
  }
  .seg {
    display: inline-flex;
    flex-direction: column;
    white-space: pre;
  }
  .plain .seg {
    display: inline;
  }
  .ch {
    font-weight: 800;
    color: var(--chord);
    font-size: 0.92em;
    line-height: 1.5;
    text-align: left;
    padding: 0 0.45em 0 0;
    min-height: 1.5em;
    min-width: 0;
  }
  .ch.empty {
    padding: 0;
  }
  .ann {
    font-style: italic;
    color: var(--muted);
    font-size: 0.8em;
    padding-right: 0.4em;
  }
  .tx {
    white-space: pre;
  }
  .w {
    white-space: pre;
    padding: 6px 0;
    border-radius: 4px;
  }
  .w:active {
    background: color-mix(in srgb, var(--accent) 30%, transparent);
  }
  .addhint {
    color: var(--muted);
    padding: 6px 4px;
  }
</style>
