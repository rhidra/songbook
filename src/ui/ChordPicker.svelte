<script lang="ts">
  import Sheet from './Sheet.svelte';
  import { noteName } from '../core/music/chord';
  let {
    current,
    recent,
    onpick,
    onclose,
  }: { current: string | null; recent: string[]; onpick: (chord: string | null) => void; onclose: () => void } = $props();

  const roots = [0, 2, 4, 5, 7, 9, 11, 1, 3, 6, 8, 10].map((n) => noteName(n, [1, 3, 8, 10].includes(n) ? 'flat' : 'sharp'));
  const quals = ['', 'm', '7', 'm7', 'maj7', 'sus4', 'sus2', 'add9', '6', '5', 'dim', 'aug'];
  let root = $state(/^[A-G][#b]?/.exec(current ?? '')?.[0] ?? 'C');
  let qual = $state(current ? current.replace(/^[A-G][#b]?/, '').replace(/\/.*$/, '') : '');
  let bass = $state(current?.includes('/') ? current.split('/')[1] : '');
  let custom = $state(current ?? '');
  const built = $derived(root + qual + (bass ? '/' + bass : ''));
</script>

<Sheet title={current ? `Change ${current}` : 'Add chord'} {onclose}>
  <div class="stack">
    {#if recent.length}
      <div>
        <div class="lbl">Recent</div>
        <div class="wrap">
          {#each recent as c}<button class="pill" onclick={() => onpick(c)}>{c}</button>{/each}
        </div>
      </div>
    {/if}
    <div>
      <div class="lbl">Root</div>
      <div class="wrap">
        {#each roots as r}<button class="pill" class:on={root === r} onclick={() => (root = r)}>{r}</button>{/each}
      </div>
    </div>
    <div>
      <div class="lbl">Quality</div>
      <div class="wrap">
        {#each quals as q}<button class="pill" class:on={qual === q} onclick={() => (qual = q)}>{q || 'major'}</button>{/each}
      </div>
    </div>
    <div>
      <div class="lbl">Bass note (optional)</div>
      <div class="wrap">
        <button class="pill" class:on={!bass} onclick={() => (bass = '')}>none</button>{#each roots as r}<button
            class="pill"
            class:on={bass === r}
            onclick={() => (bass = r)}
          >
            {r}
          </button>{/each}
      </div>
    </div>
    <div class="row">
      <input bind:value={custom} placeholder="or type a chord" aria-label="Type a chord" autocapitalize="none" autocomplete="off" />
      <button class="btn" disabled={!custom.trim()} onclick={() => onpick(custom.trim())}>Use</button>
    </div>
    <div class="row">
      {#if current}<button class="btn danger" onclick={() => onpick(null)}>Remove</button>{/if}
      <button class="btn primary grow" onclick={() => onpick(built)}>Use {built}</button>
    </div>
  </div>
</Sheet>

<style>
  .lbl {
    font-size: 12px;
    font-weight: 700;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    margin-bottom: 6px;
  }
  .wrap {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .pill {
    min-width: 44px;
    min-height: 44px;
    padding: 0 12px;
    border-radius: 12px;
    background: var(--surface2);
    font-weight: 700;
  }
  .pill.on {
    background: var(--accent);
    color: var(--accent-ink);
  }
</style>
