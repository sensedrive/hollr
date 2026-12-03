<script lang="ts">
  // „Worktree entfernen?“ – asks the server first what would be lost (checked live: unsaved files, commits that exist
  // only here). Nothing lost: one plain confirmation (`git worktree remove`). Losses: they are listed and the button
  // says so („Mit Verlust entfernen“) – only that click sends `force`. Can't go at all (a space works in it, locked,
  // folder gone): the reason, no button.
  import { onMount } from "svelte";
  import Icon from "$lib/components/git/Icon.svelte";
  import Modal from "$lib/components/Modal.svelte";
  import { t } from "$lib/i18n";
  import { bytes, errText } from "$lib/serverapi";
  import { checkWorktree, heavySize, removeWorktree, type Worktree, type WorktreeCheck } from "./worktrees";

  let { server, w, onClose, onDone }: { server: string; w: Worktree; onClose: () => void; onDone: (note?: string) => void } = $props();

  let info = $state<WorktreeCheck | null>(null);
  let error = $state("");
  let busy = $state(false);
  let deleteBranch = $state(false);

  const lossy = $derived(!!info && (info.dirty > 0 || info.unpushed > 0));
  const size = $derived(info?.size ?? w.size);
  const heavy = $derived(heavySize(info ?? w));
  const repoName = $derived(w.repo.split("/").pop() ?? "");

  onMount(() => {
    checkWorktree(server, w.path)
      .then((r) => {
        info = r;
        // a branch whose commits are elsewhere goes with it by default; one with own commits only when ticked
        deleteBranch = r.branchDeletable && r.unpushed === 0 && (w.merged || !!w.pr && w.pr.state !== "open");
      })
      .catch((e) => (error = errText(e)));
  });

  async function remove() {
    if (!info || info.blocked) return;
    busy = true;
    error = "";
    try {
      const r = await removeWorktree(server, w.path, { deleteBranch: deleteBranch && info.branchDeletable, ...(lossy ? { force: true } : {}) });
      onDone(r.note);
    } catch (e) {
      error = errText(e);
      busy = false;
    }
  }
</script>

<Modal icon="trash" tone="danger" place="center" width={560} title={t("Worktree entfernen?")} {onClose}>
  <div class="who mono">{[w.branch ?? w.path.split("/").pop(), repoName].filter(Boolean).join(" · ")}</div>
  {#if !info && !error}
    <div class="skeleton" style="height: 64px; margin-top: 12px"></div>
  {:else if info}
    {#if info.blocked}
      <p class="blocked"><Icon name="alert" size={14} /> {info.blocked}</p>
    {:else if lossy}
      <p class="muted">{t("Hier liegt Arbeit, die es nirgends sonst gibt. Nach dem Entfernen ist sie weg – git kann sie nicht zurückholen.")}</p>
      {#if info.dirty}
        <div class="loss">
          <div class="lhead"><Icon name="alert" size={14} />{info.dirty === 1 ? t("1 ungespeicherte Datei") : t("{n} ungespeicherte Dateien", { n: info.dirty })}</div>
          {#each info.files as f (f)}
            {@const [k, ...p] = f.split(" ")}
            <div class="file mono"><span class="k">{k}</span><span class="p">{p.join(" ")}</span></div>
          {/each}
          {#if info.dirty > info.files.length}<div class="small muted">{t("+ {n} weitere", { n: info.dirty - info.files.length })}</div>{/if}
        </div>
      {/if}
      {#if info.unpushed}
        <div class="loss">
          <div class="lhead"><Icon name="alert" size={14} />{info.unpushed === 1 ? t("1 Commit nicht gepusht") : t("{n} Commits nicht gepusht", { n: info.unpushed })}</div>
          {#each info.commits as c (c.hash)}
            <div class="commit"><span class="mono h">{c.hash}</span><span class="p">{c.subject}</span></div>
          {/each}
          {#if info.unpushed > info.commits.length}<div class="small muted">{t("+ {n} weitere", { n: info.unpushed - info.commits.length })}</div>{/if}
        </div>
      {/if}
    {:else}
      <p class="muted">{t("Nichts geht verloren: keine ungespeicherten Dateien, jeder Commit ist gepusht oder gemergt.")}</p>
    {/if}
    {#if !info.blocked}
      {#if size}
        <div class="free"><Icon name="drive" size={15} />{t("Wird frei:")} <b class="mono">{bytes(size)}</b>
          {#if heavy}<span class="dim">· {t("davon {name} {size}", { name: (info.heavy ?? w.heavy)?.[0]?.name ?? "", size: bytes(heavy) })}</span>{/if}</div>
      {/if}
      {#if info.branchDeletable && info.branch}
        <label class="check">
          <input type="checkbox" bind:checked={deleteBranch} />
          <span><span>{t("Branch {branch} auch löschen", { branch: info.branch })}</span>
            {#if info.unpushed}<span class="small dim">{info.unpushed === 1 ? t("Der Branch hat 1 Commit, der nur hier ist") : t("Der Branch hat {n} Commits, die nur hier sind", { n: info.unpushed })}</span>{/if}</span>
        </label>
      {/if}
    {/if}
  {/if}
  {#if error}<div class="err">{error}</div>{/if}
  <div class="buttons">
    <span class="cmd mono">{lossy ? "git worktree remove --force" : "git worktree remove"}</span>
    <button class="btn" onclick={onClose}>{t("Abbrechen")}</button>
    {#if info && !info.blocked}
      <button class="btn solid-danger" disabled={busy} onclick={remove}><Icon name="trash" size={14} />
        {busy ? t("Entferne …") : lossy ? t("Mit Verlust entfernen") : t("Entfernen")}</button>
    {/if}
  </div>
</Modal>

<style>
  .who { font-size: 12px; color: var(--muted); margin-top: -4px; }
  p { margin: 12px 0; font-size: 13px; }
  .blocked { display: flex; gap: 8px; align-items: center; color: var(--orange); }
  .loss { display: grid; gap: 6px; padding: 12px 14px; margin-top: 10px; border-radius: var(--r-row); background: color-mix(in srgb, var(--orange) 9%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--orange) 30%, transparent); }
  .lhead { display: flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 600; color: var(--orange); }
  .file, .commit { display: flex; gap: 10px; font-size: 12px; min-width: 0; }
  .commit { font-size: 12.5px; }
  .file .k { width: 18px; flex: none; color: var(--orange); }
  .commit .h { font-size: 12px; color: var(--dim); flex: none; }
  .p { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .free { display: flex; align-items: center; gap: 8px; margin: 14px 0 10px; font-size: 13px; color: var(--muted); }
  .free b { color: var(--fg); font-size: 12.5px; }
  .check { display: flex; align-items: flex-start; gap: 9px; font-size: 13px; cursor: pointer; }
  .check input { margin-top: 3px; accent-color: var(--accent); }
  .check > span { display: grid; gap: 1px; }
  .err { color: var(--red); font-size: 12.5px; margin-top: 10px; }
  .buttons { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 18px; }
  .cmd { margin-right: auto; font-size: 11.5px; color: var(--dim); }
  .solid-danger { background: var(--red); border-color: var(--red); color: #fff; }
</style>
