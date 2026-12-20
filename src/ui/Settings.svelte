<script lang="ts">
  import { app, saveSettings, syncNow, go, toast, engine, loadSamples, type Theme } from './store.svelte';
  import { GitHubClient, parseRepoSlug } from '../data/github/client';
  import { GETSONGBPM_CREDIT } from '../services/gather';
  import { onMount } from 'svelte';

  let token = $state(app.settings.token);
  let repo = $state(app.settings.repo);
  let proxy = $state(app.settings.proxyUrl);
  let testMsg = $state('');
  let tokenEl: HTMLInputElement;
  let conflicts = $state<string[]>([]);

  onMount(async () => {
    conflicts = (await engine.conflicts()).map((c) => c.path);
    if (app.sync.state === 'auth') tokenEl?.focus();
  });

  async function connect() {
    const slug = parseRepoSlug(repo);
    if (!slug) {
      testMsg = 'Repository should look like owner/songbook-data';
      return;
    }
    testMsg = 'Testing…';
    try {
      const r = await new GitHubClient({ token, ...slug }).testConnection();
      testMsg = `Connected. Branch ${r.defaultBranch}${r.private ? ', private' : ', PUBLIC repo (consider making it private)'}.`;
      await saveSettings({ token, repo: `${slug.owner}/${slug.repo}`, proxyUrl: proxy.trim(), setupDone: true });
      try {
        if (navigator.storage?.persist) await navigator.storage.persist();
      } catch {
        /* ignore */
      }
    } catch (e) {
      testMsg = `Failed: ${(e as Error).message}`;
    }
  }
  async function disconnect() {
    await saveSettings({ token: '', repo: '' });
    token = repo = '';
    testMsg = 'Disconnected. Songs stay on this device.';
  }
</script>

<div class="screen">
  <h1>Settings</h1>
  <div class="scroll stack">
    <section class="card stack">
      <h2>GitHub sync</h2>
      <p class="muted sm">
        Songs are plain ChordPro files in a private repo you own. The token never leaves this device except to <code>api.github.com</code>.
      </p>
      {#if app.sync.state === 'auth'}<div class="alert">
          GitHub rejected the token. Paste a new one with Contents read &amp; write on the data repo.
        </div>{/if}
      <label class="field">
        Data repository<input bind:value={repo} placeholder="you/songbook-data" autocapitalize="none" autocorrect="off" />
      </label>
      <label class="field">
        Fine-grained token<input
          bind:this={tokenEl}
          type="password"
          bind:value={token}
          placeholder="github_pat_…"
          autocapitalize="none"
          autocomplete="off"
        />
      </label>
      <div class="row">
        <button class="btn primary grow" onclick={connect} disabled={!token || !repo}>Test &amp; save</button>
        {#if app.settings.token}<button class="btn danger" onclick={disconnect}>Disconnect</button>{/if}
      </div>
      {#if testMsg}<div class="sm" role="status">{testMsg}</div>{/if}
      <div class="row sm">
        <span class="grow muted">Status</span><span
          class="chip {app.sync.state === 'synced' ? 'ok' : app.sync.state === 'local' ? '' : 'warn'}"
        >
          {app.sync.state}
        </span>
      </div>
      {#if app.sync.message}<div class="sm muted">{app.sync.message}</div>{/if}
      <div class="row">
        <span class="grow muted sm">{app.sync.pending} pending change{app.sync.pending === 1 ? '' : 's'}</span>
        <button class="btn small" onclick={() => syncNow().then(() => toast('Sync finished'))}>Sync now</button>
      </div>
      {#each conflicts as p}<button class="btn" onclick={() => go({ name: 'conflict', path: p })}>
          Resolve conflict: {p.replace('songs/', '')}
        </button>{/each}
    </section>

    <section class="card stack">
      <h2>Lookup proxy (optional)</h2>
      <p class="muted sm">
        Cloudflare Worker URL for tempo, Songsterr and chord-sheet lookups. Without it you can still add songs by pasting chords.
      </p>
      <label class="field">
        Proxy URL<input bind:value={proxy} placeholder="https://songbook-proxy.you.workers.dev" inputmode="url" autocapitalize="none" />
      </label>
      <button class="btn" onclick={() => saveSettings({ proxyUrl: proxy.trim() }).then(() => toast('Saved'))}>Save</button>
      <div class="sm muted">
        <a href={GETSONGBPM_CREDIT.url} target="_blank" rel="noopener">{GETSONGBPM_CREDIT.text}</a> · lyrics from
        <a href="https://lrclib.net" target="_blank" rel="noopener">LRCLIB</a>
      </div>
    </section>

    <section class="card stack">
      <h2>Appearance</h2>
      <div class="row" style="flex-wrap:wrap">
        {#each [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark'], ['stage', 'Stage']] as [v, l]}
          <button class="btn small" class:primary={app.settings.theme === v} onclick={() => saveSettings({ theme: v as Theme })}>
            {l}
          </button>
        {/each}
      </div>
      <label class="field">
        Lyric size: {app.settings.fontSize}px
        <input
          type="range"
          min="14"
          max="28"
          step="1"
          value={app.settings.fontSize}
          oninput={(e) => saveSettings({ fontSize: Number(e.currentTarget.value) }).then(() => {})}
          style="padding:0"
        />
      </label>
      <div class="preview"><span class="pc">Am</span> Preview lyric line</div>
    </section>

    <section class="card stack">
      <h2>Data</h2>
      <button class="btn" onclick={loadSamples}>Load demo songs</button>
      <button class="btn" onclick={() => go({ name: 'setup' })}>Show setup guide</button>
      <p class="muted sm">No analytics, no tracking, no third-party scripts or fonts.</p>
    </section>
  </div>
</div>

<style>
  .screen {
    display: flex;
    flex-direction: column;
    height: 100%;
  }
  h1 {
    font-size: 32px;
    padding: calc(var(--safe-t) + 12px) 16px 8px;
    letter-spacing: -0.02em;
  }
  h2 {
    font-size: 18px;
  }
  .scroll {
    overflow-y: auto;
    padding: 4px 12px 24px;
    flex: 1;
    -webkit-overflow-scrolling: touch;
  }
  .sm {
    font-size: 14px;
    margin: 0;
  }
  .alert {
    background: color-mix(in srgb, var(--err) 18%, var(--surface));
    padding: 10px;
    border-radius: 10px;
    font-size: 14px;
  }
  .preview {
    font-size: var(--lyric-size);
    padding: 8px 4px;
  }
  .pc {
    color: var(--chord);
    font-weight: 800;
  }
</style>
