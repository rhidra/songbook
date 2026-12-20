<script lang="ts">
  import {
    toSong,
    distinctChords,
    layoutBeats,
    beatsPerBar,
    lastChordOf,
    hasBars,
    barsToPlain,
    parseLyricLine,
    type Segment,
    type BeatLine as BeatLineT,
  } from '../core/chordpro';
  import { displayChord } from '../core/music/chord';
  import { parseKey, guessKey, parseChord, type Key } from '../core/music/chord';
  import { allChords } from '../core/chordpro';
  import SongLine from './SongLine.svelte';
  import BeatLine from './BeatLine.svelte';
  import StrumRow from './StrumRow.svelte';

  let {
    text,
    transpose = 0,
    capo = 0,
    editing = false,
    onchord,
    onpick,
    onstrum,
    showStrum = true,
    view = 'beats',
  }: {
    text: string;
    transpose?: number;
    capo?: number;
    editing?: boolean;
    onchord?: (shown: string, stored: string, el: HTMLElement) => void;
    onpick?: (line: number, pos: number, current: string | null) => void;
    onstrum?: (startLine: number | 'song') => void;
    showStrum?: boolean;
    view?: 'lyrics' | 'beats';
  } = $props();

  const song = $derived(toSong(text));
  const key = $derived<Key | null>(
    parseKey(song.meta.key) ??
      guessKey(
        allChords(song)
          .map(parseChord)
          .filter((c): c is NonNullable<typeof c> => !!c),
      ),
  );
  const show = (c: string) => displayChord(c, { transpose, capo, key });

  // Barred lines are laid out over the whole song so a pickup shortens the bar before it,
  // across section boundaries too. Comments, tabs and grids break the count.
  const beats = $derived.by(() => {
    const seq: { line: number; raw: string | null }[] = [];
    for (const b of song.blocks)
      for (const it of b.items) {
        if (it.type === 'lyric') seq.push({ line: it.line, raw: it.raw });
        else if (it.type !== 'blank') seq.push({ line: -1, raw: null });
      }
    const laid = layoutBeats(
      seq.map((s) => s.raw),
      beatsPerBar(song.meta.time),
    );
    const lines = new Map<number, BeatLineT>();
    const carry = new Map<number, string | null>();
    let cur: string | null = null;
    seq.forEach((s, i) => {
      if (s.line < 0) return;
      carry.set(s.line, cur);
      const l = laid[i];
      if (l) lines.set(s.line, l);
      cur = lastChordOf(s.raw!) ?? cur;
    });
    return { lines, carry };
  });

  function bars(line: string): string[][] {
    return line
      .split('|')
      .map((b) => b.trim())
      .filter(Boolean)
      .map((b) => b.split(/\s+/));
  }
  /** lyrics view: barred lines read as ordinary chords over lyrics (edit mode keeps the raw line) */
  const segs = (it: { segments: Segment[]; raw: string }) =>
    !editing && hasBars(it.raw) ? parseLyricLine(barsToPlain(it.raw)) : it.segments;
  export function chordsInOrder() {
    return distinctChords(song);
  }
  const gridDisplay = (t: string) => (/^[A-G]/.test(t) ? show(t) : t);
</script>

<div class="body">
  {#each song.blocks as b (b.startLine)}
    <section class="blk {b.kind}">
      {#if b.kind === 'loose'}
        {#each b.items as it}
          {#if it.type === 'comment'}<div class="comment">{it.text}</div>
          {:else if it.type === 'lyric' && view === 'beats' && !editing && beats.lines.has(it.line)}
            <BeatLine
              line={beats.lines.get(it.line)!}
              {show}
              carry={beats.carry.get(it.line)}
              onchord={(c, el) => onchord?.(show(c), c, el)}
            />
          {:else if it.type === 'lyric'}
            <SongLine
              segments={segs(it)}
              {show}
              {editing}
              onchord={(c, el) => onchord?.(show(c), c, el)}
              onpick={(p, cur) => onpick?.(it.line, p, cur)}
            />
          {/if}
        {/each}
      {:else}
        <header class="bh">
          <span class="lbl">{b.label}</span>
          {#if showStrum && (b.strum || song.meta.strum) && b.kind !== 'tab' && b.kind !== 'grid'}
            <StrumRow
              pattern={b.strum ?? song.meta.strum ?? ''}
              grid={song.meta.strumGrid}
              time={song.meta.time}
              onclick={onstrum ? () => onstrum(b.startLine) : undefined}
            />
            {#if b.strum}<span class="ov">override</span>{/if}
          {/if}
        </header>
        {#if b.kind === 'tab'}
          <pre class="tab">{b.items
              .filter((i) => i.type === 'tab')
              .map((i) => (i.type === 'tab' ? i.text : ''))
              .join('\n')}</pre>
        {:else if b.kind === 'grid'}
          <div class="grid">
            {#each b.items as it}
              {#if it.type === 'grid'}
                {#each bars(it.text) as bar}
                  <div class="bar">
                    {#each bar as t}<span class:dot={t === '.'} class="gc">{t === '.' ? '·' : gridDisplay(t)}</span>{/each}
                  </div>
                {/each}
              {/if}
            {/each}
          </div>
        {:else}
          {#each b.items as it}
            {#if it.type === 'lyric' && view === 'beats' && !editing && beats.lines.has(it.line)}
              <BeatLine
                line={beats.lines.get(it.line)!}
                {show}
                carry={beats.carry.get(it.line)}
                onchord={(c, el) => onchord?.(show(c), c, el)}
              />
            {:else if it.type === 'lyric'}
              <SongLine
                segments={segs(it)}
                {show}
                {editing}
                onchord={(c, el) => onchord?.(show(c), c, el)}
                onpick={(p, cur) => onpick?.(it.line, p, cur)}
              />
            {:else if it.type === 'comment'}<div class="comment">{it.text}</div>
            {:else if it.type === 'blank'}<div class="gap"></div>{/if}
          {/each}
        {/if}
      {/if}
    </section>
  {/each}
  {#if song.notes}
    <aside class="notes">
      <b>Notes</b>
      <div>{song.notes}</div>
    </aside>
  {/if}
</div>

<style>
  .blk {
    margin: 0 0 22px;
  }
  .bh {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 6px;
    flex-wrap: wrap;
  }
  .lbl {
    font-size: 12px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--muted);
  }
  .ov {
    font-size: 11px;
    color: var(--muted);
  }
  .comment {
    font-style: italic;
    color: var(--muted);
    margin: 8px 0 4px;
  }
  .gap {
    height: 10px;
  }
  .tab {
    overflow-x: auto;
    margin: 0;
    padding: 10px 12px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 12px;
    font:
      13px/1.25 ui-monospace,
      SFMono-Regular,
      Menlo,
      monospace;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
  }
  .bar {
    display: flex;
    justify-content: space-around;
    gap: 4px;
    padding: 10px 6px;
    border: 1.5px solid var(--line);
    border-radius: 8px;
    background: var(--surface);
    min-height: 44px;
  }
  .gc {
    font-weight: 800;
    color: var(--chord);
    font-size: calc(var(--lyric-size) * 0.9);
  }
  .gc.dot {
    color: var(--muted);
    font-weight: 400;
  }
  .notes {
    margin-top: 24px;
    padding: 12px 14px;
    border-left: 3px solid var(--accent);
    background: var(--surface);
    border-radius: 0 12px 12px 0;
    color: var(--muted);
    font-size: 15px;
    white-space: pre-wrap;
  }
  .notes b {
    color: var(--text);
    display: block;
    margin-bottom: 2px;
  }
</style>
