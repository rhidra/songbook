<script lang="ts">
  import { app, go, back, syncNow } from './store.svelte';
  import Library from './Library.svelte';
  import Add from './Add.svelte';
  import Settings from './Settings.svelte';
  import SongView from './SongView.svelte';
  import PlayMode from './PlayMode.svelte';
  import Edit from './Edit.svelte';
  import Setup from './Setup.svelte';
  import Conflict from './Conflict.svelte';

  const r = $derived(app.route);
  const tab = $derived(r.name === 'add' ? 'add' : r.name === 'settings' ? 'settings' : 'library');
  const pushed = $derived(['song', 'edit', 'play', 'conflict'].includes(r.name));
  const syncLabel = $derived(
    app.sync.state === 'synced'
      ? 'Synced'
      : app.sync.state === 'syncing'
        ? 'Syncing…'
        : app.sync.state === 'offline'
          ? 'Offline'
          : app.sync.state === 'local'
            ? 'Local only'
            : app.sync.state === 'paused'
              ? 'Rate limited'
              : app.sync.state === 'auth'
                ? 'Token problem'
                : 'Sync error',
  );
  const syncCls = $derived(app.sync.state === 'synced' ? 'ok' : app.sync.state === 'syncing' || app.sync.state === 'local' ? '' : 'bad');

  // edge-swipe back (standalone iOS has no browser back)
  let sx = 0,
    sy = 0,
    edge = false;
  function ts(e: TouchEvent) {
    const t = e.touches[0];
    sx = t.clientX;
    sy = t.clientY;
    edge = t.clientX < 24;
  }
  function te(e: TouchEvent) {
    if (!edge || !pushed || r.name === 'play') return;
    const t = e.changedTouches[0];
    if (t.clientX - sx > 80 && Math.abs(t.clientY - sy) < 60) back();
  }
</script>

<div class="root" ontouchstart={ts} ontouchend={te}>
  {#if !app.ready}
    <div class="boot">♪</div>
  {:else}
    {#if r.name === 'setup'}
      <Setup />
    {:else}
      <main class="main" inert={pushed}>
        {#if tab === 'library'}<Library />{:else if tab === 'add'}<Add />{:else}<Settings />{/if}
      </main>
      <nav class="tabbar" aria-label="Main" inert={pushed}>
        <button class:on={tab === 'library'} onclick={() => go({ name: 'library' })} aria-current={tab === 'library' ? 'page' : undefined}>
          <span class="ic">♫</span>Library
        </button>
        <button class:on={tab === 'add'} onclick={() => go({ name: 'add' })} aria-current={tab === 'add' ? 'page' : undefined}>
          <span class="ic">＋</span>Add
        </button>
        <button
          class:on={tab === 'settings'}
          onclick={() => go({ name: 'settings' })}
          aria-current={tab === 'settings' ? 'page' : undefined}
        >
          <span class="ic">⚙︎</span>Settings
        </button>
      </nav>
      <button
        class="syncpill {syncCls}"
        onclick={() => (app.sync.state === 'auth' ? go({ name: 'settings' }) : syncNow())}
        aria-label="Sync status: {syncLabel}. {app.sync.pending} pending."
      >
        {syncLabel}{app.sync.pending ? ` · ${app.sync.pending} pending` : ''}{app.sync.conflicts ? ' · conflict' : ''}
      </button>
      {#if app.sync.pending && app.sync.state !== 'local'}
        <div class="warnbar" role="status">
          ⚠ {app.sync.pending} change{app.sync.pending === 1 ? '' : 's'} not yet saved to GitHub. Don’t clear Safari data.
        </div>
      {/if}
    {/if}
    {#if r.name === 'song'}{#key r.path}<SongView path={r.path} />{/key}
    {:else if r.name === 'play'}{#key r.path}<PlayMode path={r.path} />{/key}
    {:else if r.name === 'edit'}{#key r.path}<Edit path={r.path} />{/key}
    {:else if r.name === 'conflict'}{#key r.path}<Conflict path={r.path} />{/key}{/if}
  {/if}
  {#if app.toast}<div class="toast" role="status">{app.toast.text}</div>{/if}
</div>

<style>
  .root {
    position: fixed;
    inset: 0;
    display: flex;
    flex-direction: column;
    max-width: 760px;
    margin: 0 auto;
    background: var(--bg);
  }
  .boot {
    margin: auto;
    font-size: 64px;
    color: var(--accent);
  }
  .main {
    flex: 1;
    min-height: 0;
  }
  .tabbar {
    display: flex;
    border-top: 1px solid var(--line);
    background: var(--surface);
    padding-bottom: var(--safe-b);
  }
  .tabbar button {
    flex: 1;
    min-height: var(--tabbar-h);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
    gap: 1px;
  }
  .tabbar button.on {
    color: var(--accent);
  }
  .ic {
    font-size: 22px;
    line-height: 1;
  }
  .syncpill {
    position: fixed;
    top: calc(var(--safe-t) + 18px);
    right: 14px;
    z-index: 5;
    font-size: 11px;
    font-weight: 700;
    padding: 3px 9px;
    border-radius: 99px;
    background: var(--surface2);
    color: var(--muted);
    max-width: 50vw;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .syncpill.ok {
    color: var(--ok);
  }
  .syncpill.bad {
    background: var(--err);
    color: #fff;
  }
  .warnbar {
    position: fixed;
    left: 0;
    right: 0;
    bottom: calc(var(--tabbar-h) + var(--safe-b));
    background: var(--warn);
    color: #000;
    font-size: 13px;
    font-weight: 600;
    padding: 6px 12px;
    text-align: center;
    z-index: 6;
    max-width: 760px;
    margin: 0 auto;
  }
  .toast {
    position: fixed;
    left: 50%;
    transform: translateX(-50%);
    bottom: calc(var(--tabbar-h) + var(--safe-b) + 54px);
    background: var(--text);
    color: var(--bg);
    padding: 10px 16px;
    border-radius: 14px;
    font-size: 14px;
    font-weight: 600;
    z-index: 100;
    max-width: 90vw;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
  }
</style>
