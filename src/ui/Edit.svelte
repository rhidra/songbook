<script lang="ts">
  import { onMount } from 'svelte';
  import { readSong, saveSong, back, syncSoon, toast } from './store.svelte';
  import { toSong } from '../core/chordpro';
  import SheetBody from './SheetBody.svelte';

  let { path }: { path: string } = $props();
  let text = $state('');
  let original = $state('');
  let loaded = $state(false);
  let pre: HTMLPreElement;
  let ta: HTMLTextAreaElement;

  onMount(async () => {
    text = original = (await readSong(path)) ?? '';
    loaded = true;
  });

  const warnings = $derived(toSong(text).warnings);
  const changed = $derived(text !== original);

  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  function highlight(src: string): string {
    return (
      src
        .split('\n')
        .map((l) => {
          if (/^\s*#/.test(l)) return `<span class="hc">${esc(l)}</span>`;
          if (/^\s*\{.*\}\s*$/.test(l))
            return l.replace(
              /^(\s*\{)([^:}\s]*)(.*)(\})(\s*)$/,
              (_, a, n, v, c, s) => `${esc(a)}<span class="hd">${esc(n)}</span><span class="hv">${esc(v)}</span>${esc(c)}${s}`,
            );
          return esc(l)
            .replace(/\|/g, '<span class="hb">|</span>')
            .replace(/(^|\s)_(?=\s|$)/g, '$1<span class="hb">_</span>')
            .replace(/\[([^\]]*)\]/g, '<span class="hk">[$1]</span>');
        })
        .join('\n') + '\n'
    );
  }
  const html = $derived(highlight(text));
  const sync = () => {
    pre.scrollTop = ta.scrollTop;
    pre.scrollLeft = ta.scrollLeft;
  };

  async function save() {
    await saveSong(path, text);
    original = text;
    toast('Saved');
    syncSoon(400);
    back();
  }
  function cancel() {
    if (changed && !confirm('Discard your changes?')) return;
    back();
  }
</script>

<div class="screen">
  <header class="top">
    <button class="btn ghost" onclick={cancel}>Cancel</button>
    <b class="grow center">Edit ChordPro</b>
    <button class="btn primary small" onclick={save} disabled={!changed}>Save</button>
  </header>
  {#if loaded}
    <div class="edit">
      <div class="ed">
        <pre bind:this={pre} aria-hidden="true">{@html html}</pre>
        <textarea
          bind:this={ta}
          bind:value={text}
          oninput={sync}
          onscroll={sync}
          spellcheck="false"
          autocapitalize="off"
          autocomplete="off"
          autocorrect="off"
          aria-label="ChordPro source"></textarea>
      </div>
      {#if warnings.length}<div class="warn" role="status">⚠ {warnings.join(' ')} You can still save.</div>{/if}
      <div class="preview">
        <div class="pl muted">Preview</div>
        <SheetBody {text} transpose={0} capo={0} />
      </div>
    </div>
  {/if}
</div>

<style>
  .screen {
    position: fixed;
    inset: 0;
    display: flex;
    flex-direction: column;
    background: var(--bg);
    z-index: 10;
    animation: push 0.2s ease-out;
  }
  @keyframes push {
    from {
      transform: translateX(30%);
      opacity: 0.4;
    }
  }
  .top {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: calc(var(--safe-t) + 4px) 8px 4px;
    border-bottom: 1px solid var(--line);
  }
  .center {
    text-align: center;
  }
  .edit {
    flex: 1;
    display: grid;
    grid-template-rows: minmax(160px, 45%) auto 1fr;
    min-height: 0;
  }
  .ed {
    position: relative;
    border-bottom: 1px solid var(--line);
    background: var(--surface);
  }
  pre,
  textarea {
    position: absolute;
    inset: 0;
    margin: 0;
    padding: 12px;
    font:
      14px/1.45 ui-monospace,
      SFMono-Regular,
      Menlo,
      monospace;
    white-space: pre;
    overflow: auto;
    border: 0;
    border-radius: 0;
    tab-size: 4;
  }
  textarea {
    background: transparent;
    color: transparent;
    caret-color: var(--text);
    resize: none;
    min-height: 0;
    outline: none;
    font-size: 14px;
    -webkit-text-fill-color: transparent;
  }
  pre {
    color: var(--text);
    pointer-events: none;
  }
  :global(.hd) {
    color: #9c36b5;
    font-weight: 700;
  }
  :global(.hv) {
    color: #1c7ed6;
  }
  :global(.hb) {
    color: var(--muted);
    font-weight: 700;
  }
  :global(.hk) {
    color: var(--chord);
    font-weight: 700;
  }
  :global(.hc) {
    color: var(--muted);
  }
  .warn {
    padding: 8px 12px;
    background: color-mix(in srgb, var(--warn) 20%, var(--surface));
    font-size: 14px;
  }
  .preview {
    overflow: auto;
    padding: 12px 16px 40px;
  }
  .pl {
    font-size: 12px;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    margin-bottom: 8px;
  }
</style>
