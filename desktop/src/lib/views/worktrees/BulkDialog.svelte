<script lang="ts">
  // „Aufräumbare entfernen“: one confirmation that lists every worktree it would remove (why each is aufräumbar, its
  // size, the machine under „Alle“). Confirming closes it at once (AGENTS.md): the server checks each again – one
  // that got work meanwhile is refused and shows so on its row, never forced – and removes them in the background,
  // `git worktree prune` once per repo for folders already gone. The rows show „wird entfernt …“ until done.
  import Icon from "$lib/components/git/Icon.svelte";
  import Modal from "$lib/components/Modal.svelte";
  import { t } from "$lib/i18n";
  import { bytes } from "$lib/serverapi";
  import type { BulkItem, Worktree } from "./worktrees";

  let { items, onClose, onConfirm }: { items: BulkItem[]; onClose: () => void; onConfirm: (deleteBranches: boolean) => void } = $props();

  let deleteBranches = $state(true);

  const total = $derived(items.reduce((n, i) => n + (i.w.missing ? 0 : (i.w.size ?? 0)), 0));
  const key = (i: BulkItem) => `${i.server}|${i.w.path}`;

  function why(w: Worktree): string {
    if (w.missing) return t("Ordner fehlt – nur git-Eintrag");
    if (w.pr?.state === "closed") return t("PR geschlossen");
    return t("gemergt");
  }
</script>

<Modal icon="trash" place="center" width={600}
  title={items.length === 1 ? t("1 aufräumbaren Worktree entfernen?") : t("{n} aufräumbare Worktrees entfernen?", { n: items.length })}
  {onClose}>
  <p class="muted">{t("Alle sind gemergt oder ihr PR ist geschlossen, nichts ist ungespeichert oder ungepusht, keiner ist in einem Space offen. Hollr prüft das vor jedem einzelnen noch einmal.")}</p>
  <div class="list">
    {#each items as i (key(i))}
      <div class="item">
        <span class="mark"><Icon name="check" size={13} /></span>
        <span class="branch mono">{i.w.branch ?? i.w.path.split("/").pop()}</span>
        <span class="why">{[i.machine, i.w.repo.split("/").pop(), why(i.w)].filter(Boolean).join(" · ")}</span>
        <span class="size mono">{i.w.missing ? "—" : i.w.size !== undefined ? bytes(i.w.size) : "…"}</span>
      </div>
    {/each}
  </div>
  <div class="free"><Icon name="drive" size={15} />{t("Wird frei:")} <b class="mono">{bytes(total)}</b></div>
  <label class="check">
    <input type="checkbox" bind:checked={deleteBranches} />
    <span><span>{t("Branches mitlöschen")}</span><span class="small dim">{t("Ihre Commits sind gepusht oder gemergt")}</span></span>
  </label>
  <div class="buttons">
    <span class="cmd mono">git worktree remove · git worktree prune</span>
    <button class="btn" onclick={onClose}>{t("Abbrechen")}</button>
    <button class="btn primary" disabled={!items.length} onclick={() => onConfirm(deleteBranches)}><Icon name="trash" size={14} />
      {t("{n} entfernen", { n: items.length })}</button>
  </div>
</Modal>

<style>
  p { margin: 0 0 14px; font-size: 13px; }
  .list { display: grid; padding: 6px 12px; border-radius: var(--r-row); background: var(--raised); max-height: 300px; overflow-y: auto; }
  .item { display: grid; grid-template-columns: 16px minmax(0, 1fr) auto 64px; align-items: center; column-gap: 10px; min-height: 30px; }
  .item + .item { box-shadow: inset 0 1px 0 var(--border); }
  .mark { color: var(--green); display: inline-flex; }
  .branch { font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .why { font-size: 11.5px; color: var(--dim); white-space: nowrap; }
  .size { text-align: right; font-size: 12px; font-weight: 600; }
  .free { display: flex; align-items: center; gap: 8px; margin: 14px 0 10px; font-size: 13px; color: var(--muted); }
  .free b { color: var(--fg); font-size: 12.5px; }
  .check { display: flex; align-items: flex-start; gap: 9px; font-size: 13px; cursor: pointer; }
  .check input { margin-top: 3px; accent-color: var(--accent); }
  .check > span { display: grid; gap: 1px; }
  .buttons { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 18px; }
  .cmd { margin-right: auto; font-size: 11.5px; color: var(--dim); }
</style>
