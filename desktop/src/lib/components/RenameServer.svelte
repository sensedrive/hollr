<script lang="ts">
  // Renaming a paired server (right-click on its chip, Settings › Server): a small field at the click, prefilled
  // with the name; ↩ saves (on all of the user's devices, machines.svelte.ts), Esc or a click outside closes.
  import { tick, untrack } from "svelte";
  import type { Server } from "$lib/api";
  import { t } from "$lib/i18n";
  import { renameServer } from "$lib/machines.svelte";
  import { LABEL_MAX } from "$lib/machinesSync";

  let { server, x, y, onClose }: { server: Server; x: number; y: number; onClose: () => void } = $props();

  // the name it had when opened (the field is the user's from then on)
  let name = $state(untrack(() => server.label));
  let error = $state("");
  let busy = $state(false);

  async function save() {
    if (busy) return;
    if (name.trim() === server.label) return onClose();
    busy = true;
    error = "";
    try {
      await renameServer(server.id, name);
      onClose();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
    busy = false;
  }

  const focus = (node: HTMLInputElement) => {
    void tick().then(() => node.select());
  };
</script>

<button class="back" aria-label={t("Schließen")} onclick={onClose}></button>
<form class="pop" style="left:{Math.min(x, innerWidth - 300)}px; top:{Math.min(y, innerHeight - 110)}px"
  onsubmit={(e) => { e.preventDefault(); void save(); }}>
  <div class="head">{t("Umbenennen …")}</div>
  <input bind:value={name} disabled={busy} maxlength={LABEL_MAX} aria-label={t("Name des Servers")} use:focus
    onkeydown={(e) => { if (e.key === "Escape") { e.preventDefault(); onClose(); } }} />
  <div class="hint">{t("Gilt auf allen deinen Geräten.")}</div>
  {#if error}<div class="err">{error}</div>{/if}
</form>

<style>
  .back { all: unset; position: fixed; inset: 0; z-index: 40; }
  .pop { position: fixed; z-index: 41; width: 280px; display: grid; gap: 6px; padding: 10px; border-radius: var(--r-md);
    background: var(--card); border: 1px solid var(--border); box-shadow: 0 12px 40px color-mix(in srgb, #000 35%, transparent); }
  .pop input { width: 100%; box-sizing: border-box; font: inherit; font-size: 13px; padding: 6px 8px; border-radius: 7px;
    border: 1px solid var(--border); background: var(--bg); color: var(--fg); }
  .pop input:focus { outline: 2px solid var(--accent); outline-offset: -1px; }
  .hint { font-size: 11.5px; color: var(--dim); }
  .err { font-size: 12px; color: var(--orange); }
</style>
