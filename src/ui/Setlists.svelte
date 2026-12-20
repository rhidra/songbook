<script lang="ts">
  import { app, engine, go, toast, syncSoon } from './store.svelte';
  import { parseSetlist, serializeSetlist, setlistPath, move } from '../core/setlist';
  import Sheet from './Sheet.svelte';
  import { onMount } from 'svelte';

  let lists = $state<{ path: string; name: string; files: string[] }[]>([]);
  let open = $state<string | null>(null);
  let adding = $state(false);
  let newName = $state('');

  async function load() {
    const all = (await engine.list()).filter((f) => f.path.startsWith('setlists/') && f.path.endsWith('.txt'));
    lists = all.map((f) => ({
      path: f.path,
      name: f.path
        .replace('setlists/', '')
        .replace(/\.txt$/, '')
        .replace(/-/g, ' '),
      files: parseSetlist(f.text ?? ''),
    }));
  }
  onMount(load);
  const current = $derived(lists.find((l) => l.path === open));
  const titleOf = (file: string) => app.library.find((s) => s.path === 'songs/' + file);

  async function save(path: string, files: string[], msg: string) {
    await engine.write([{ path, content: serializeSetlist(files) }], msg);
    await load();
    syncSoon();
  }
  async function create() {
    const path = setlistPath(newName);
    await save(path, [], `Add setlist: ${newName.trim()}`);
    newName = '';
    open = path;
  }
  async function remove(path: string) {
    if (!confirm('Delete this setlist? Git history will keep it.')) return;
    await engine.write([{ path, content: null }], `Delete setlist: ${path}`);
    open = null;
    await load();
    toast('Setlist deleted');
    syncSoon();
  }
</script>

{#if !current}
  <div class="stack" style="padding:0 4px">
    <div class="row">
      <input bind:value={newName} placeholder="New setlist name (e.g. Open mic)" aria-label="New setlist name" /><button
        class="btn primary"
        disabled={!newName.trim()}
        onclick={create}
      >
        Create
      </button>
    </div>
    {#if !lists.length}<p class="muted">
        No setlists yet. A setlist is an ordered list of songs, stored as <code>setlists/name.txt</code>.
      </p>{/if}
    {#each lists as l}
      <button class="card row" onclick={() => (open = l.path)}>
        <b class="grow" style="text-align:left;text-transform:capitalize">{l.name}</b><span class="muted">{l.files.length} songs ›</span>
      </button>
    {/each}
  </div>
{:else}
  <div class="stack" style="padding:0 4px">
    <div class="row">
      <button class="btn ghost" onclick={() => (open = null)}>‹ Setlists</button><b class="grow" style="text-transform:capitalize">
        {current.name}
      </b><button class="btn small danger" onclick={() => remove(current.path)}>Delete</button>
    </div>
    <ol class="list">
      {#each current.files as f, i (f)}
        {@const s = titleOf(f)}
        <li class="row">
          <span class="n muted">{i + 1}</span>
          <button class="grow t" onclick={() => s && go({ name: 'song', path: s.path })}>
            {s ? s.title : f}<span class="muted a">{s?.artist ?? 'not in library'}</span>
          </button>
          <button
            class="btn small"
            aria-label="Move up"
            disabled={i === 0}
            onclick={() => save(current.path, move(current.files, i, i - 1), 'Reorder setlist')}
          >
            ↑
          </button>
          <button
            class="btn small"
            aria-label="Move down"
            disabled={i === current.files.length - 1}
            onclick={() => save(current.path, move(current.files, i, i + 1), 'Reorder setlist')}
          >
            ↓
          </button>
          <button
            class="btn small danger"
            aria-label="Remove"
            onclick={() =>
              save(
                current.path,
                current.files.filter((x) => x !== f),
                'Update setlist',
              )}
          >
            ✕
          </button>
        </li>
      {/each}
    </ol>
    <button class="btn" onclick={() => (adding = true)}>＋ Add songs</button>
  </div>
  {#if adding}
    <Sheet title="Add to {current.name}" onclose={() => (adding = false)}>
      <div class="stack">
        {#each app.library.filter((s) => !current.files.includes(s.path.replace('songs/', ''))) as s}
          <button class="card row" onclick={() => save(current.path, [...current.files, s.path.replace('songs/', '')], 'Update setlist')}>
            <span class="grow" style="text-align:left"><b>{s.title}</b> <span class="muted">{s.artist}</span></span>＋
          </button>
        {/each}
      </div>
    </Sheet>
  {/if}
{/if}

<style>
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  li {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 6px 8px;
  }
  .n {
    width: 22px;
    text-align: center;
  }
  .t {
    text-align: left;
    min-height: 44px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    font-weight: 700;
  }
  .a {
    font-weight: 400;
    font-size: 13px;
  }
</style>
