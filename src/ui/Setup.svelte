<script lang="ts">
  import { app, saveSettings, go, loadSamples, syncNow } from './store.svelte';
  import { GitHubClient, parseRepoSlug } from '../data/github/client';

  let step = $state(1);
  let repo = $state(app.settings.repo);
  let token = $state('');
  let proxy = $state(app.settings.proxyUrl);
  let msg = $state('');
  let busy = $state(false);

  async function test() {
    const slug = parseRepoSlug(repo);
    if (!slug) {
      msg = 'Enter the repo as owner/name.';
      return;
    }
    busy = true;
    msg = 'Testing connection…';
    try {
      const api = new GitHubClient({ token, ...slug });
      const r = await api.testConnection();
      await saveSettings({ token, repo: `${slug.owner}/${slug.repo}`, proxyUrl: proxy.trim(), setupDone: true });
      // first commit so the repo is never empty and the format is documented
      const tree = await api.getTree();
      if (!tree.some((e) => e.path === 'README.md')) {
        await api.putFile('README.md', README, 'Initialise songbook data repo', null);
      }
      try {
        await navigator.storage?.persist?.();
      } catch {
        /* ignore */
      }
      msg = r.private ? 'Connected.' : 'Connected. Note: this repo is public.';
      step = 4;
      void syncNow();
    } catch (e) {
      msg = `Could not connect: ${(e as Error).message}`;
    }
    busy = false;
  }
  const README = `# Songbook data

Each song is a ChordPro 6 file in \`songs/\`, named \`artist--title.cho\`. Attachments (\`.gp\`, \`.gp5\`, \`.gpx\`, \`.musicxml\`, \`.mxl\`) share the base name.
Setlists are \`setlists/<name>.txt\`, one song file name per line.

Edit freely: unknown directives and comments are preserved by the app. App-specific fields use \`{meta: key value}\` and \`{x_...}\` directives.
`;
  function skip() {
    void saveSettings({ setupDone: true });
    go({ name: 'library' }, { replace: true });
  }
  async function demo() {
    await loadSamples();
    await saveSettings({ setupDone: true });
    go({ name: 'library' }, { replace: true });
  }
</script>

<div class="screen">
  <div class="inner stack">
    <div class="logo">♪</div>
    <h1>Songbook</h1>
    <p class="muted">Your personal, ad-free guitar songbook. Songs live as plain text in a private GitHub repo you own.</p>
    <div class="dots" aria-hidden="true">
      {#each [1, 2, 3, 4] as s}<i class:on={step >= s}></i>{/each}
    </div>

    {#if step === 1}
      <div class="card stack">
        <h2>1 · Create a private repo</h2>
        <p>Create an empty <b>private</b> repository, for example <code>songbook-data</code>.</p>
        <a class="btn" href="https://github.com/new?name=songbook-data&visibility=private" target="_blank" rel="noopener">
          Open github.com/new ↗
        </a>
        <label class="field">
          Repository (owner/name)<input bind:value={repo} placeholder="you/songbook-data" autocapitalize="none" autocorrect="off" />
        </label>
        <button class="btn primary" disabled={!parseRepoSlug(repo)} onclick={() => (step = 2)}>Next</button>
      </div>
    {:else if step === 2}
      <div class="card stack">
        <h2>2 · Create a token</h2>
        <p>Create a <b>fine-grained personal access token</b>:</p>
        <ul>
          <li>Repository access: <b>Only select repositories</b> → your data repo</li>
          <li>Permissions → Repository → <b>Contents: Read and write</b></li>
          <li>Metadata read is added automatically</li>
        </ul>
        <a class="btn" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Open token page ↗</a>
        <div class="row">
          <button class="btn" onclick={() => (step = 1)}>Back</button><button class="btn primary grow" onclick={() => (step = 3)}>
            Next
          </button>
        </div>
      </div>
    {:else if step === 3}
      <div class="card stack">
        <h2>3 · Paste the token</h2>
        <label class="field">
          Token<input type="password" bind:value={token} placeholder="github_pat_…" autocapitalize="none" autocomplete="off" />
        </label>
        <label class="field">
          Proxy URL (optional)<input
            bind:value={proxy}
            placeholder="https://songbook-proxy.you.workers.dev"
            inputmode="url"
            autocapitalize="none"
          />
        </label>
        <div class="row">
          <button class="btn" onclick={() => (step = 2)}>Back</button><button
            class="btn primary grow"
            disabled={!token || busy}
            onclick={test}
          >
            Test connection
          </button>
        </div>
        {#if msg}<div role="status" class="muted">{msg}</div>{/if}
      </div>
    {:else}
      <div class="card stack">
        <h2>Add to Home Screen</h2>
        <p>{msg}</p>
        <p>
          For the full-screen app: in Safari tap the <b>Share</b> button <span class="share" aria-label="Share icon">⬆︎</span> then
          <b>Add to Home Screen</b>.
        </p>
        <button class="btn primary" onclick={skip}>Open my library</button>
      </div>
    {/if}
    {#if step < 4}
      <div class="row" style="justify-content:center">
        <button class="btn ghost" onclick={demo}>Try it with demo songs</button><button class="btn ghost" onclick={skip}>
          Skip for now
        </button>
      </div>
    {/if}
  </div>
</div>

<style>
  .screen {
    height: 100%;
    overflow: auto;
  }
  .inner {
    max-width: 520px;
    margin: 0 auto;
    padding: calc(var(--safe-t) + 28px) 18px 40px;
    text-align: left;
  }
  .logo {
    font-size: 56px;
    color: var(--accent);
    line-height: 1;
  }
  h1 {
    font-size: 36px;
    letter-spacing: -0.03em;
  }
  h2 {
    font-size: 20px;
  }
  ul {
    margin: 0;
    padding-left: 20px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .btn {
    text-decoration: none;
    color: inherit;
  }
  .btn.primary {
    color: var(--accent-ink);
  }
  .dots {
    display: flex;
    gap: 6px;
  }
  .dots i {
    width: 28px;
    height: 4px;
    border-radius: 4px;
    background: var(--line);
  }
  .dots i.on {
    background: var(--accent);
  }
  .share {
    display: inline-block;
    border: 1px solid var(--muted);
    border-radius: 6px;
    padding: 0 6px;
  }
</style>
