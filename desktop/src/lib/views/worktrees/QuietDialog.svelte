<script lang="ts">
  // „Build-Ordner ruhiger Worktrees …“: one confirmation for the worktrees untouched for 14 days, in no space and not
  // aufräumbar (those go whole with „Aufräumbare entfernen“) – their node_modules & Co. go, the worktrees stay. Each
  // checkout is checked again on the server (git-ignored, manifest beside it, no process in it, nothing changed in a
  // day; never forced); a refused one fails on its row. Confirming closes at once (AGENTS.md).
  import Icon from "$lib/components/git/Icon.svelte";
  import Modal from "$lib/components/Modal.svelte";
  import { t } from "$lib/i18n";
  import { bytes } from "$lib/serverapi";
  import { relTime } from "$lib/views/dashboard/util";
  import type { QuietItem } from "./worktrees";

  let { items, onClose, onConfirm }: {
    /** with the machine under „Alle“ */
    items: (QuietItem & { server: string; machine?: string })[];
    onClose: () => void;
    onConfirm: () => void;
  } = $props();

  const deps = $derived(items.reduce((n, i) => n + i.deps, 0));
  const build = $derived(items.reduce((n, i) => n + i.build, 0));
</script>

<Modal icon="drive" place="center" width={640} title={t("Build-Ordner von {n} ruhigen Worktrees entfernen?", { n: items.length })} {onClose}>
  <p class="muted">{t("Seit 14 Tagen unberührt, in keinem Space offen, aber nicht aufräumbar. Die Worktrees bleiben – nur node_modules & Co. gehen und kommen beim nächsten Install oder Build wieder. Hollr prüft jeden Ordner vorher noch einmal (git-ignoriert, Manifest daneben, kein Prozess darin).")}</p>
  <div class="list">
    {#each items as i (`${i.server}|${i.w.path}`)}
      <div class="item">
        <span class="mark"><Icon name="check" size={13} /></span>
        <span class="nm mono">{i.w.branch ?? i.w.path.split("/").pop()}</span>
        <span class="why">{[i.machine, i.w.repo.split("/").pop(), i.w.lastChange ? relTime(i.w.lastChange) : "", [...new Set(i.dirs.map((d) => d.name))].join(" · ")].filter(Boolean).join(" · ")}</span>
        <span class="size mono">{bytes(i.size)}</span>
      </div>
    {/each}
  </div>
  <div class="free"><Icon name="drive" size={15} />{t("Wird frei:")} <b class="mono">{bytes(deps + build)}</b>
    <span class="dim">· {[deps ? t("Abhängigkeiten {size} (Download)", { size: bytes(deps) }) : "", build ? t("Build-Ausgabe {size}", { size: bytes(build) }) : ""].filter(Boolean).join(" · ")}</span></div>
  <div class="buttons">
    <span class="cmd">{t("endgültig, nicht im Papierkorb")}</span>
    <button class="btn" onclick={onClose}>{t("Abbrechen")}</button>
    <button class="btn primary" disabled={!items.length} onclick={onConfirm}><Icon name="trash" size={14} />{t("{n} Worktrees entschlacken", { n: items.length })}</button>
  </div>
</Modal>

<style>
  p { margin: 0 0 14px; font-size: 13px; }
  .list { display: grid; padding: 6px 12px; border-radius: var(--r-row); background: var(--raised); max-height: 300px; overflow-y: auto; }
  .item { display: grid; grid-template-columns: 16px minmax(0, 1fr) auto 72px; align-items: center; column-gap: 10px; min-height: 32px; }
  .item + .item { box-shadow: inset 0 1px 0 var(--border); }
  .mark { color: var(--green); display: inline-flex; }
  .nm { font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .why { font-size: 11.5px; color: var(--dim); white-space: nowrap; }
  .size { text-align: right; font-size: 12px; font-weight: 600; }
  .free { display: flex; align-items: center; gap: 8px; margin: 14px 0 0; font-size: 13px; color: var(--muted); flex-wrap: wrap; }
  .free b { color: var(--fg); font-size: 12.5px; }
  .dim { color: var(--dim); }
  .buttons { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 18px; }
  .cmd { margin-right: auto; font-size: 11.5px; color: var(--dim); }
</style>
