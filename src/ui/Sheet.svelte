<script lang="ts">
  import type { Snippet } from 'svelte';
  let { title, onclose, children }: { title: string; onclose: () => void; children: Snippet } = $props();
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && onclose()} />
<div class="scrim" onclick={onclose} role="presentation"></div>
<div class="sheet" role="dialog" aria-modal="true" aria-label={title}>
  <div class="grab"></div>
  <div class="head row">
    <h3 class="grow">{title}</h3>
    <button class="btn small ghost" onclick={onclose}>Done</button>
  </div>
  <div class="body">{@render children()}</div>
</div>

<style>
  .scrim {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.45);
    z-index: 40;
    animation: fade 0.15s;
  }
  .sheet {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 41;
    background: var(--surface);
    border-radius: 20px 20px 0 0;
    max-height: 85dvh;
    display: flex;
    flex-direction: column;
    padding-bottom: var(--safe-b);
    animation: up 0.2s ease-out;
    box-shadow: 0 -8px 30px rgba(0, 0, 0, 0.3);
    max-width: 720px;
    margin: 0 auto;
  }
  .grab {
    width: 40px;
    height: 4px;
    border-radius: 4px;
    background: var(--line);
    margin: 8px auto 0;
  }
  .head {
    padding: 8px 16px 4px;
  }
  .body {
    overflow: auto;
    padding: 8px 16px 16px;
    -webkit-overflow-scrolling: touch;
  }
  @keyframes up {
    from {
      transform: translateY(40px);
      opacity: 0;
    }
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
</style>
