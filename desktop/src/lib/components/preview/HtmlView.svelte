<script lang="ts">
  // An HTML file rendered like a browser would, without JavaScript: `sandbox=""` gives the frame an opaque origin with
  // no scripts, forms, popups or top navigation – it can't reach the app or Tauri's IPC – and previewDocument() adds a
  // CSP so nothing loads from the network (relative images and stylesheets stay away, inline styles and data: work).
  // The page sits on a white sheet like in a browser; its own prefers-color-scheme follows the app's light/dark.
  import { palette } from "../../appearance.svelte";
  import { previewDocument } from "../../htmlPreview";
  import { t } from "../../i18n";

  let { html, name, truncated }: { html: string; name: string; truncated: boolean } = $props();

  const doc = $derived(previewDocument(html));
</script>

<div class="wrap">
  {#if truncated}<div class="note">{t("Gekürzt – nur der Anfang wird angezeigt")}</div>{/if}
  <iframe class="sheet" title={name} sandbox="" srcdoc={doc} referrerpolicy="no-referrer"
    style:color-scheme={palette.current.dark ? "dark" : "light"}></iframe>
</div>

<style>
  .wrap { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 10px; padding: 14px 16px 16px; background: var(--bg); }
  .note { align-self: center; font-size: 12px; color: var(--muted); background: var(--card); border: 1px solid var(--border);
    border-radius: 999px; padding: 3px 12px; }
  .sheet { flex: 1; min-height: 0; width: 100%; border: 1px solid var(--border); border-radius: var(--r-lg); background: #fff;
    background-clip: padding-box; box-shadow: var(--shadow-card); }
</style>
