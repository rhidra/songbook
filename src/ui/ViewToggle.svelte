<script lang="ts">
  import { app, saveSettings } from './store.svelte';
</script>

<div class="seg" role="tablist" aria-label="Sheet view">
  <button
    role="tab"
    aria-selected={app.settings.view === 'lyrics'}
    class:on={app.settings.view === 'lyrics'}
    onclick={() => saveSettings({ view: 'lyrics' })}
  >
    Lyrics
  </button>
  <button
    role="tab"
    aria-selected={app.settings.view === 'beats'}
    class:on={app.settings.view === 'beats'}
    onclick={() => saveSettings({ view: 'beats' })}
  >
    Beats
  </button>
</div>

<style>
  .seg {
    display: inline-flex;
    background: var(--surface2);
    border-radius: 10px;
    padding: 2px;
  }
  button {
    min-height: 34px;
    padding: 0 14px;
    border-radius: 8px;
    font-weight: 700;
    font-size: 14px;
    color: var(--muted);
  }
  button.on {
    background: var(--surface);
    color: var(--text);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.15);
  }
</style>
