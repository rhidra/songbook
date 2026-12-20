<script lang="ts">
  import { onMount } from 'svelte';
  import { engine, back, syncNow, toast, refreshLibrary } from './store.svelte';
  import { sideBySide, merge3 } from '../data/github/merge';
  import type { ConflictRecord } from '../data/cache/db';

  let { path }: { path: string } = $props();
  let c = $state<ConflictRecord | null>(null);
  let merged = $state('');
  let editing = $state(false);

  onMount(async () => {
    c = (await engine.conflicts()).find((x) => x.path === path) ?? null;
    if (c) merged = merge3(c.base, c.mine, c.theirs).text;
  });
  const rows = $derived(c ? sideBySide(c.mine, c.theirs) : []);

  async function choose(text: string) {
    await engine.resolve(path, text);
    await refreshLibrary();
    toast('Conflict resolved');
    void syncNow();
    back();
  }
</script>

<div class="screen">
  <header class="top"><button class="btn ghost" onclick={back}>‹ Back</button><b class="grow">Resolve conflict</b></header>
  {#if !c}
    <div class="pad muted">No conflict for this file.</div>
  {:else}
    <div class="pad stack">
      <p class="muted" style="margin:0">
        {path.replace('songs/', '')} was changed here and elsewhere. Nothing is written until you choose.
      </p>
      {#if !editing}
        <div class="diff" role="table" aria-label="Differences">
          <div class="dh"><span>Mine</span><span>Theirs</span></div>
          {#each rows as r}
            <div class="dr" class:differs={r.differs}>
              <pre class="m">{r.mine}</pre>
              <pre class="t">{r.theirs}</pre>
            </div>
          {/each}
        </div>
      {:else}
        <textarea bind:value={merged} rows="18" spellcheck="false" style="font-family:ui-monospace,monospace;font-size:14px"></textarea>
        <div class="muted" style="font-size:13px">
          Conflict markers (&lt;&lt;&lt;&lt;&lt;&lt;&lt;) show where both sides changed. Remove them to finish.
        </div>
      {/if}
      <div class="row" style="flex-wrap:wrap">
        <button class="btn" onclick={() => choose(c!.mine)}>Keep mine</button>
        <button class="btn" onclick={() => choose(c!.theirs)}>Keep theirs</button>
        {#if !editing}<button class="btn" onclick={() => (editing = true)}>Edit merged</button>
        {:else}<button class="btn primary" onclick={() => choose(merged)}>Save merged</button>{/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .screen {
    position: fixed;
    inset: 0;
    background: var(--bg);
    z-index: 10;
    display: flex;
    flex-direction: column;
  }
  .top {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: calc(var(--safe-t) + 4px) 8px 4px;
    border-bottom: 1px solid var(--line);
  }
  .pad {
    padding: 14px 16px;
    overflow: auto;
  }
  .diff {
    border: 1px solid var(--line);
    border-radius: 12px;
    overflow: hidden;
    font:
      13px/1.4 ui-monospace,
      monospace;
  }
  .dh,
  .dr {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }
  .dh {
    background: var(--surface2);
    font-weight: 700;
    padding: 6px 8px;
    font-family: inherit;
  }
  pre {
    margin: 0;
    padding: 2px 8px;
    white-space: pre-wrap;
    word-break: break-word;
    min-height: 1.4em;
  }
  .dr.differs .m {
    background: color-mix(in srgb, var(--err) 18%, transparent);
  }
  .dr.differs .t {
    background: color-mix(in srgb, var(--ok) 18%, transparent);
  }
</style>
