<script lang="ts">
  import { app, go, syncNow, setStatus, loadSamples, type IndexItem } from './store.svelte';
  import { search } from '../core/search';
  import { STATUSES, type Status } from '../core/chordpro';
  import Sheet from './Sheet.svelte';
  import Setlists from './Setlists.svelte';

  let mode = $state<'songs' | 'setlists'>('songs');

  let q = $state('');
  let statusFilter = $state<Status | 'all'>('all');
  let sort = $state<'practiced' | 'added' | 'title' | 'artist'>('practiced');
  let keyFilter = $state('');
  let tuningFilter = $state('');
  let scoreOnly = $state(false);
  let filters = $state(false);
  let menuFor = $state<IndexItem | null>(null);
  let pull = $state(0);
  let startY = 0;
  let pressTimer: ReturnType<typeof setTimeout> | undefined;

  const keys = $derived([...new Set(app.library.map((s) => s.soundingKey).filter(Boolean) as string[])].sort());
  const tunings = $derived([...new Set(app.library.map((s) => s.tuning).filter(Boolean) as string[])].sort());

  const list = $derived.by(() => {
    let items = app.library.filter(
      (s) =>
        (statusFilter === 'all' || s.status === statusFilter) &&
        (!keyFilter || s.soundingKey === keyFilter) &&
        (!tuningFilter || s.tuning === tuningFilter) &&
        (!scoreOnly || s.hasScore),
    );
    items = search(q, items);
    if (!q.trim()) {
      const cmp: Record<string, (a: IndexItem, b: IndexItem) => number> = {
        practiced: (a, b) => (b.lastPracticed ?? '').localeCompare(a.lastPracticed ?? '') || (b.added ?? '').localeCompare(a.added ?? ''),
        added: (a, b) => (b.added ?? '').localeCompare(a.added ?? ''),
        title: (a, b) => a.title.localeCompare(b.title),
        artist: (a, b) => a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title),
      };
      items = [...items].sort(cmp[sort]);
    }
    return items;
  });

  const groups = $derived(
    q.trim() || sort !== 'practiced'
      ? [{ title: '', items: list }]
      : STATUSES.slice()
          .reverse()
          .map((s) => ({ title: s, items: list.filter((i) => i.status === s) }))
          .filter((g) => g.items.length),
  );

  function open(s: IndexItem) {
    go({ name: 'song', path: s.path });
  }
  function down(s: IndexItem, e: PointerEvent) {
    startY = e.clientY;
    pressTimer = setTimeout(() => {
      menuFor = s;
      navigator.vibrate?.(10);
    }, 500);
  }
  const cancelPress = () => clearTimeout(pressTimer);

  let scroller: HTMLDivElement;
  function ts(e: TouchEvent) {
    if (scroller.scrollTop <= 0) startY = e.touches[0].clientY;
    else startY = -1;
  }
  function tm(e: TouchEvent) {
    if (startY >= 0 && scroller.scrollTop <= 0) pull = Math.max(0, Math.min(90, (e.touches[0].clientY - startY) / 2));
  }
  async function te() {
    if (pull > 60) await syncNow();
    pull = 0;
    startY = -1;
  }
</script>

<div class="screen">
  <header class="head">
    <div class="row">
      <h1 class="grow">Library</h1>
      <div class="segm" role="tablist">
        <button role="tab" aria-selected={mode === 'songs'} class:on={mode === 'songs'} onclick={() => (mode = 'songs')}>
          Songs
        </button><button role="tab" aria-selected={mode === 'setlists'} class:on={mode === 'setlists'} onclick={() => (mode = 'setlists')}>
          Setlists
        </button>
      </div>
    </div>
    {#if mode === 'songs'}
      <div class="row">
        <input type="search" placeholder="Search title, artist or lyrics" bind:value={q} aria-label="Search songs" enterkeyhint="search" />
        <button
          class="btn"
          class:primary={filters}
          onclick={() => (filters = !filters)}
          aria-label="Filters and sort"
          aria-expanded={filters}
        >
          Filter
        </button>
      </div>
      <div class="tabs" role="tablist">
        {#each ['all', ...STATUSES] as s}<button
            role="tab"
            aria-selected={statusFilter === s}
            class:on={statusFilter === s}
            onclick={() => (statusFilter = s as any)}
          >
            {s}
          </button>{/each}
      </div>
      {#if filters}
        <div class="filters">
          <label class="field">
            Sort<select bind:value={sort}>
              <option value="practiced">Last practiced</option><option value="added">Date added</option><option value="title">
                Title
              </option><option value="artist">Artist</option>
            </select>
          </label>
          <label class="field">
            Key<select bind:value={keyFilter}>
              <option value="">Any</option>{#each keys as k}<option>{k}</option>{/each}
            </select>
          </label>
          <label class="field">
            Tuning<select bind:value={tuningFilter}>
              <option value="">Any</option>{#each tunings as t}<option>{t}</option>{/each}
            </select>
          </label>
          <label class="row check"><input type="checkbox" bind:checked={scoreOnly} style="width:auto;min-height:0" /> Has score</label>
        </div>
      {/if}
    {/if}
  </header>

  {#if mode === 'setlists'}
    <div class="scroll"><Setlists /></div>
  {:else}
    <div class="scroll" bind:this={scroller} ontouchstart={ts} ontouchmove={tm} ontouchend={te}>
      <div class="ptr" style="height:{pull}px">{pull > 60 ? 'Release to sync' : pull > 10 ? 'Pull to sync' : ''}</div>
      {#if !app.library.length}
        <div class="empty">
          <div class="big">♪</div>
          <h2>No songs yet</h2>
          <p class="muted">Add one by name, or load a few public-domain demo songs to look around.</p>
          <div class="stack" style="max-width:300px;margin:0 auto">
            <button class="btn primary" onclick={() => go({ name: 'add' })}>Add a song</button>
            <button class="btn" onclick={loadSamples}>Load demo songs</button>
          </div>
        </div>
      {:else if !list.length}
        <div class="empty"><p class="muted">No songs match.</p></div>
      {/if}
      {#each groups as g}
        {#if g.title}<h2 class="gh">{g.title} <span class="muted">{g.items.length}</span></h2>{/if}
        <ul>
          {#each g.items as s (s.path)}
            <li>
              <button
                class="rowbtn"
                onclick={() => open(s)}
                onpointerdown={(e) => down(s, e)}
                onpointerup={cancelPress}
                onpointerleave={cancelPress}
                onpointermove={(e) => Math.abs(e.clientY - startY) > 8 && cancelPress()}
                oncontextmenu={(e) => {
                  e.preventDefault();
                  menuFor = s;
                }}
              >
                <div class="grow">
                  <div class="t">{s.title}</div>
                  <div class="muted a">{s.artist || 'Unknown artist'}</div>
                </div>
                <div class="meta">
                  {#if s.hasScore}<span class="chip" title="Has score file">♬</span>{/if}
                  {#if s.soundingKey}<span class="chip">{s.soundingKey}</span>{/if}
                  {#if s.capo}<span class="chip">capo {s.capo}</span>{/if}
                  <span class="chip st {s.status}">{s.status}</span>
                </div>
              </button>
            </li>
          {/each}
        </ul>
      {/each}
      <div style="height:24px"></div>
    </div>
  {/if}

  {#if menuFor}
    <Sheet title={menuFor.title} onclose={() => (menuFor = null)}>
      <div class="stack">
        <div class="muted">Set status</div>
        <div class="row" style="flex-wrap:wrap">
          {#each STATUSES as s}<button
              class="btn small"
              class:primary={menuFor.status === s}
              onclick={async () => {
                await setStatus(menuFor!.path, s);
                menuFor = null;
              }}
            >
              {s}
            </button>{/each}
        </div>
        <button
          class="btn"
          onclick={() => {
            const p = menuFor!.path;
            menuFor = null;
            open({ path: p } as IndexItem);
          }}
        >
          Open
        </button>
      </div>
    </Sheet>
  {/if}
</div>

<style>
  .screen {
    display: flex;
    flex-direction: column;
    height: 100%;
  }
  .head {
    padding: calc(var(--safe-t) + 12px) 16px 8px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    background: var(--bg);
  }
  h1 {
    font-size: 32px;
    letter-spacing: -0.02em;
  }
  .segm {
    display: inline-flex;
    background: var(--surface2);
    border-radius: 10px;
    padding: 2px;
  }
  .segm button {
    padding: 6px 12px;
    border-radius: 8px;
    font-weight: 600;
    font-size: 14px;
    min-height: 32px;
  }
  .segm button.on {
    background: var(--surface);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
  }
  .tabs {
    display: flex;
    gap: 6px;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .tabs button {
    padding: 7px 13px;
    border-radius: 99px;
    background: var(--surface2);
    font-size: 14px;
    font-weight: 600;
    text-transform: capitalize;
    white-space: nowrap;
    min-height: 36px;
  }
  .tabs button.on {
    background: var(--text);
    color: var(--bg);
  }
  .filters {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    align-items: end;
  }
  .check {
    font-size: 15px;
    min-height: 44px;
  }
  .scroll {
    flex: 1;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    padding: 0 12px;
  }
  .ptr {
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--muted);
    font-size: 13px;
    overflow: hidden;
  }
  .gh {
    font-size: 13px;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--muted);
    margin: 14px 6px 6px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    background: var(--surface);
    border-radius: 16px;
    border: 1px solid var(--line);
    overflow: hidden;
  }
  li + li {
    border-top: 1px solid var(--line);
  }
  .rowbtn {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    text-align: left;
    padding: 12px 14px;
    min-height: 60px;
    user-select: none;
    -webkit-touch-callout: none;
  }
  .rowbtn:active {
    background: var(--surface2);
  }
  .t {
    font-weight: 700;
    font-size: 17px;
  }
  .a {
    font-size: 14px;
  }
  .meta {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
    justify-content: flex-end;
    max-width: 45%;
  }
  .st {
    text-transform: capitalize;
  }
  .st.learning {
    color: var(--warn);
  }
  .st.can-play,
  .st.polished {
    color: var(--ok);
  }
  .empty {
    text-align: center;
    padding: 50px 20px;
  }
  .big {
    font-size: 64px;
    color: var(--accent);
  }
</style>
