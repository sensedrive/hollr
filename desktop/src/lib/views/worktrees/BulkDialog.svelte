<script lang="ts">
  // „Aufräumbare entfernen“: one confirmation that lists every worktree it would remove – a table (name | repo · why |
  // size) with the biggest first and the folders already gone („nur git-Eintrag“) last, a header that stays, a fade and
  // „+ N weitere“ while more rows wait below, and a summary of what goes and what it frees. Confirming closes it at once
  // (AGENTS.md): the server checks each again – one that got work meanwhile is refused and shows so on its row, never
  // forced – and removes them in the background, `git worktree prune` once per repo for folders already gone.
  import Icon from "$lib/components/git/Icon.svelte";
  import Modal from "$lib/components/Modal.svelte";
  import { t } from "$lib/i18n";
  import { bytes } from "$lib/serverapi";
  import type { BulkItem, Worktree } from "./worktrees";

  let { items, onClose, onConfirm }: { items: BulkItem[]; onClose: () => void; onConfirm: (deleteBranches: boolean) => void } = $props();

  let deleteBranches = $state(true);
  let list = $state<HTMLDivElement>();
  /** rows hidden above / below the visible part of the list */
  let above = $state(false);
  let below = $state(0);

  const rows = $derived([...items].sort((a, b) => Number(a.w.missing) - Number(b.w.missing) || (b.w.size ?? 0) - (a.w.size ?? 0)));
  const folders = $derived(items.filter((i) => !i.w.missing));
  const entries = $derived(items.length - folders.length);
  const total = $derived(folders.reduce((n, i) => n + (i.w.size ?? 0), 0));
  const key = (i: BulkItem) => `${i.server}|${i.w.path}`;

  function why(w: Worktree): string {
    if (w.missing) return t("Ordner schon weg");
    if (w.pr?.state === "closed") return t("PR geschlossen");
    return t("gemergt");
  }

  /** what is out of sight: a shadow under the header, a fade with „+ N weitere“ at the bottom */
  function measure() {
    if (!list) return;
    above = list.scrollTop > 2;
    const row = list.querySelector<HTMLElement>(".item")?.offsetHeight ?? 32;
    below = Math.max(0, Math.ceil((list.scrollHeight - list.scrollTop - list.clientHeight - 2) / row));
  }
  $effect(() => {
    void rows.length;
    queueMicrotask(measure);
  });
</script>

<Modal icon="trash" place="center" width={620}
  title={items.length === 1 ? t("1 aufräumbaren Worktree entfernen?") : t("{n} aufräumbare Worktrees entfernen?", { n: items.length })}
  {onClose}>
  <p class="muted">{t("Alle sind gemergt oder ihr PR ist geschlossen, nichts ist ungespeichert oder ungepusht, keiner ist in einem Space offen. Hollr prüft das vor jedem einzelnen noch einmal.")}</p>
  <div class="wrap">
    <div class="list" class:above bind:this={list} onscroll={measure} role="table" aria-label={t("Aufräumbare Worktrees")}>
      <div class="item head" role="row">
        <span role="columnheader">{t("Worktree")}</span>
        <span role="columnheader">{t("Repo · Grund")}</span>
        <span role="columnheader" class="size">{t("Größe")}</span>
      </div>
      {#each rows as i (key(i))}
        <div class="item" class:gone={i.w.missing} role="row" title={i.w.path}>
          <span class="branch mono" role="cell">{i.w.branch ?? i.w.path.split("/").pop()}</span>
          <span class="why" role="cell">{[i.machine, i.w.repo.split("/").pop(), why(i.w)].filter(Boolean).join(" · ")}</span>
          <span class="size" role="cell">
            {#if i.w.missing}<span class="entry">{t("nur git-Eintrag")}</span>
            {:else}<span class="mono">{i.w.size !== undefined ? bytes(i.w.size) : "…"}</span>{/if}
          </span>
        </div>
      {/each}
    </div>
    {#if below}
      <div class="more" aria-hidden="true"><span>{t("+ {n} weitere", { n: below })} <Icon name="chevronD" size={12} /></span></div>
    {/if}
  </div>
  <div class="free">
    <Icon name="drive" size={15} />{t("Wird frei:")} <b class="mono">{bytes(total)}</b>
    <span class="dim">· {folders.length === 1 ? t("1 Ordner") : t("{n} Ordner", { n: folders.length })}{#if entries}{` · ${entries === 1 ? t("1 nur aus git ausgetragen") : t("{n} nur aus git ausgetragen", { n: entries })}`}{/if}</span>
  </div>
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
  .wrap { position: relative; border-radius: var(--r-row); background: var(--raised); overflow: hidden; }
  /* one grid for all rows: name | repo · why | size line up whatever their length */
  .list { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr) 104px; column-gap: 14px; max-height: 296px; overflow-y: auto;
    padding: 0 14px 4px; overscroll-behavior: contain; }
  .item { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: center; min-height: 32px; }
  .item + .item { box-shadow: inset 0 1px 0 var(--border); }
  .item.head { position: sticky; top: 0; z-index: 1; min-height: 30px; background: var(--raised); font-size: 11px; font-weight: 600; letter-spacing: 0.4px;
    text-transform: uppercase; color: var(--dim); }
  .list.above .item.head { box-shadow: 0 1px 0 var(--border), 0 6px 10px -6px rgb(0 0 0 / 35%); }
  .branch { font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .why { font-size: 11.5px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .size { text-align: right; font-size: 12px; font-weight: 600; white-space: nowrap; }
  .item.head .size { font-weight: 600; }
  .gone .branch { color: var(--muted); }
  .entry { display: inline-block; height: 18px; line-height: 18px; padding: 0 7px; border-radius: 99px; font-size: 10.5px; font-weight: 550;
    background: var(--wash); color: var(--muted); }
  .more { position: absolute; left: 0; right: 0; bottom: 0; height: 46px; display: flex; align-items: flex-end; justify-content: center; padding-bottom: 6px;
    pointer-events: none; background: linear-gradient(to bottom, transparent, var(--raised) 70%); }
  .more span { display: inline-flex; align-items: center; gap: 4px; font-size: 11.5px; font-weight: 550; color: var(--muted); }
  .free { display: flex; align-items: center; gap: 8px; margin: 14px 0 10px; font-size: 13px; color: var(--muted); }
  .free b { color: var(--fg); font-size: 12.5px; }
  .check { display: flex; align-items: flex-start; gap: 9px; font-size: 13px; cursor: pointer; }
  .check input { margin-top: 3px; accent-color: var(--accent); }
  .check > span { display: grid; gap: 1px; }
  .buttons { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 18px; }
  .cmd { margin-right: auto; font-size: 11.5px; color: var(--dim); }
</style>
