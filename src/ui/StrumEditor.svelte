<script lang="ts">
  import Sheet from './Sheet.svelte';
  import StrumRow from './StrumRow.svelte';
  import { parseStrum } from '../core/chordpro';

  export interface Rhythm {
    time: string;
    tempo: number | undefined;
    strum: string;
    grid: 8 | 16;
  }
  let {
    value,
    sections = [],
    onsave,
    onclose,
    onsection,
  }: {
    value: Rhythm;
    sections?: { startLine: number; label: string; strum?: string }[];
    onsave: (r: Rhythm) => void;
    onclose: () => void;
    onsection?: (startLine: number, strum: string | null) => void;
  } = $props();

  const PRESETS: Record<string, string> = {
    'Down strums': 'D...D...',
    Folk: 'D.DU.UDU',
    Pop: 'D.D.DUDU',
    Ballad: 'D.DUDU..',
    Reggae: '.U.U.U.U',
    Waltz: 'D.DUDU',
  };
  let time = $state(value.time || '4/4');
  let tempo = $state<number | ''>(value.tempo ?? '');
  let grid = $state<8 | 16>(value.grid);
  let cells = $state<string[]>(parseStrum(value.strum).length ? parseStrum(value.strum) : Array(value.grid).fill('.'));
  // which target the pattern edits: whole song or one section
  let target = $state<number | 'song'>('song');
  const ORDER = ['D', 'U', '.', 'x'];
  const pattern = $derived(cells.join(''));

  function cycle(i: number) {
    cells[i] = ORDER[(ORDER.indexOf(cells[i]) + 1) % ORDER.length];
  }
  function setGrid(g: 8 | 16) {
    grid = g;
    cells = g > cells.length ? [...cells, ...Array(g - cells.length).fill('.')] : cells.slice(0, g);
  }
  function pickTarget(t: number | 'song') {
    target = t;
    const src = t === 'song' ? value.strum : sections.find((s) => s.startLine === t)?.strum || value.strum;
    const p = parseStrum(src);
    if (p.length) cells = [...p];
  }
  function save() {
    if (target === 'song') onsave({ time, tempo: tempo === '' ? undefined : Number(tempo), strum: pattern, grid });
    else {
      onsave({ time, tempo: tempo === '' ? undefined : Number(tempo), strum: value.strum, grid });
      onsection?.(target, pattern);
    }
    onclose();
  }
</script>

<Sheet title="Rhythm" {onclose}>
  <div class="stack">
    <div class="row">
      <label class="field grow">
        Time signature
        <select bind:value={time}>
          {#each ['4/4', '3/4', '6/8', '2/4', '12/8', '5/4', '7/8'] as t}<option>{t}</option>{/each}
        </select>
      </label>
      <label class="field grow">Tempo (BPM)<input type="number" inputmode="numeric" min="30" max="300" bind:value={tempo} /></label>
    </div>
    {#if sections.length}
      <label class="field">
        Pattern applies to
        <select onchange={(e) => pickTarget(e.currentTarget.value === 'song' ? 'song' : Number(e.currentTarget.value))}>
          <option value="song">Whole song (default)</option>
          {#each sections as s}<option value={s.startLine}>{s.label}{s.strum ? ' (override)' : ''}</option>{/each}
        </select>
      </label>
    {/if}
    <div class="row">
      <span class="muted grow">Grid</span>
      <button class="btn small" class:primary={grid === 8} onclick={() => setGrid(8)}>8th notes</button>
      <button class="btn small" class:primary={grid === 16} onclick={() => setGrid(16)}>16th notes</button>
    </div>
    <div class="cells" style="--n:{grid === 16 ? 8 : 8}">
      {#each cells as c, i}
        <button
          class="cell {c}"
          aria-label="Beat {Math.floor(i / (grid === 16 ? 4 : 2)) + 1}, {c === 'D'
            ? 'down'
            : c === 'U'
              ? 'up'
              : c === 'x'
                ? 'muted'
                : 'rest'}. Tap to change"
          onclick={() => cycle(i)}
        >
          {c === 'D' ? '↓' : c === 'U' ? '↑' : c === 'x' ? '×' : '·'}
        </button>
      {/each}
    </div>
    <div class="muted" style="font-size:13px">Tap a cell to cycle ↓ down · ↑ up · rest · × muted.</div>
    <div class="presets">
      {#each Object.entries(PRESETS) as [n, p]}<button
          class="btn small"
          onclick={() => (cells = [...parseStrum(p), ...Array(Math.max(0, grid - p.length)).fill('.')].slice(0, grid))}
        >
          {n}
        </button>{/each}
    </div>
    <div class="row">
      <StrumRow {pattern} {grid} {time} />{#if value.strum && target !== 'song'}<button
          class="btn small ghost danger"
          onclick={() => {
            onsection?.(target as number, null);
            onclose();
          }}
        >
          Clear override
        </button>{/if}
    </div>
    <button class="btn primary" onclick={save}>Save rhythm</button>
  </div>
</Sheet>

<style>
  .cells {
    display: grid;
    grid-template-columns: repeat(8, 1fr);
    gap: 6px;
  }
  .cell {
    min-height: 48px;
    border-radius: 10px;
    background: var(--surface2);
    font-size: 22px;
    font-weight: 800;
  }
  .cell.D {
    background: color-mix(in srgb, var(--text) 18%, var(--surface2));
  }
  .cell.U {
    background: color-mix(in srgb, var(--chord) 28%, var(--surface2));
    color: var(--chord);
  }
  .cell.x {
    color: var(--muted);
  }
  .presets {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
</style>
