<script lang="ts">
  // „Aufräumbare entfernen“: one confirmation that lists every worktree it would remove (why each is aufräumbar, its
  // size, the machine under „Alle“). Then one by one: `git worktree remove` – the server checks each again and refuses
  // one that got work meanwhile (never forced here) – and `git worktree prune` once per repo for folders already gone.
  import Icon from "$lib/components/git/Icon.svelte";
  import Modal from "$lib/components/Modal.svelte";
  import { t } from "$lib/i18n";
  import { bytes, errText } from "$lib/serverapi";
  import { type BulkItem, pruneRepo, removeWorktree, type Worktree } from "./worktrees";

  let { items, onClose, onDone }: { items: BulkItem[]; onClose: () => void; onDone: () => void } = $props();

  let deleteBranches = $state(true);
  let running = $state(false);
  let finished = $state(false);
  let status = $state<Record<string, "busy" | "ok" | string>>({});

  const total = $derived(items.reduce((n, i) => n + (i.w.missing ? 0 : (i.w.size ?? 0)), 0));
  const failed = $derived(Object.values(status).filter((s) => s !== "ok" && s !== "busy").length);
  const key = (i: BulkItem) => `${i.server}|${i.w.path}`;

  function why(w: Worktree): string {
    if (w.missing) return t("Ordner fehlt – nur git-Eintrag");
    if (w.pr?.state === "closed") return t("PR geschlossen");
    return t("gemergt");
  }

  async function run() {
    running = true;
    const pruned = new Set<string>();
    for (const i of items) {
      const k = key(i);
      status[k] = "busy";
      try {
        if (i.w.missing) {
          // one prune forgets every gone folder of the repo
          if (!pruned.has(`${i.server}|${i.w.repo}`)) await pruneRepo(i.server, i.w.repo);
          pruned.add(`${i.server}|${i.w.repo}`);
        } else await removeWorktree(i.server, i.w.path, { deleteBranch: deleteBranches && !!i.w.branch });
        status[k] = "ok";
      } catch (e) {
        status[k] = errText(e);
      }
    }
    running = false;
    finished = true;
    if (!failed) onDone();
  }
</script>

<Modal icon="trash" place="center" width={600}
  title={items.length === 1 ? t("1 aufräumbaren Worktree entfernen?") : t("{n} aufräumbare Worktrees entfernen?", { n: items.length })}
  onClose={running ? () => {} : finished ? onDone : onClose}>
  <p class="muted">{t("Alle sind gemergt oder ihr PR ist geschlossen, nichts ist ungespeichert oder ungepusht, keiner ist in einem Space offen. Hollr prüft das vor jedem einzelnen noch einmal.")}</p>
  <div class="list">
    {#each items as i (key(i))}
      {@const s = status[key(i)]}
      <div class="item" class:err={s && s !== "ok" && s !== "busy"}>
        <span class="mark">
          {#if s === "busy"}<Icon name="loader" size={13} spin />
          {:else if s && s !== "ok"}<Icon name="x" size={13} />
          {:else}<Icon name="check" size={13} />{/if}
        </span>
        <span class="branch mono">{i.w.branch ?? i.w.path.split("/").pop()}</span>
        <span class="why">{[i.machine, i.w.repo.split("/").pop(), why(i.w)].filter(Boolean).join(" · ")}</span>
        <span class="size mono">{i.w.missing ? "—" : i.w.size !== undefined ? bytes(i.w.size) : "…"}</span>
        {#if s && s !== "ok" && s !== "busy"}<span class="msg">{s}</span>{/if}
      </div>
    {/each}
  </div>
  <div class="free"><Icon name="drive" size={15} />{t("Wird frei:")} <b class="mono">{bytes(total)}</b></div>
  <label class="check">
    <input type="checkbox" bind:checked={deleteBranches} disabled={running || finished} />
    <span><span>{t("Branches mitlöschen")}</span><span class="small dim">{t("Ihre Commits sind gepusht oder gemergt")}</span></span>
  </label>
  <div class="buttons">
    <span class="cmd mono">git worktree remove · git worktree prune</span>
    {#if finished}
      <span class="small" class:red={failed}>{failed ? t("{n} blieben stehen", { n: failed }) : t("Fertig")}</span>
      <button class="btn primary" onclick={onDone}>{t("Schließen")}</button>
    {:else}
      <button class="btn" disabled={running} onclick={onClose}>{t("Abbrechen")}</button>
      <button class="btn primary" disabled={running || !items.length} onclick={run}><Icon name="trash" size={14} />
        {running ? t("Entferne …") : t("{n} entfernen", { n: items.length })}</button>
    {/if}
  </div>
</Modal>

<style>
  p { margin: 0 0 14px; font-size: 13px; }
  .list { display: grid; padding: 6px 12px; border-radius: var(--r-row); background: var(--raised); max-height: 300px; overflow-y: auto; }
  .item { display: grid; grid-template-columns: 16px minmax(0, 1fr) auto 64px; align-items: center; column-gap: 10px; min-height: 30px; }
  .item + .item { box-shadow: inset 0 1px 0 var(--border); }
  .mark { color: var(--green); display: inline-flex; }
  .item.err .mark { color: var(--red); }
  .branch { font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .why { font-size: 11.5px; color: var(--dim); white-space: nowrap; }
  .size { text-align: right; font-size: 12px; font-weight: 600; }
  .msg { grid-column: 2 / -1; font-size: 11.5px; color: var(--red); padding-bottom: 6px; }
  .free { display: flex; align-items: center; gap: 8px; margin: 14px 0 10px; font-size: 13px; color: var(--muted); }
  .free b { color: var(--fg); font-size: 12.5px; }
  .check { display: flex; align-items: flex-start; gap: 9px; font-size: 13px; cursor: pointer; }
  .check input { margin-top: 3px; accent-color: var(--accent); }
  .check > span { display: grid; gap: 1px; }
  .buttons { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 18px; }
  .cmd { margin-right: auto; font-size: 11.5px; color: var(--dim); }
  .red { color: var(--red); }
</style>
