<script lang="ts">
  // „Aufräumen“: what eats a machine's disk and memory, and what can go – tabs Worktrees · Docker · Caches · Git · Prozesse
  // under one disk card that every tab shares (free of total, what Worktrees, Docker and the caches take, their
  // aufräumbar part striped). Follows the machine switcher (machineScope): one machine shows its own, „Alle“ one section
  // per machine. The scans run on the servers in the background; this page asks every 2 s while one runs (or a job),
  // else every minute. Nothing goes by itself: every removal is confirmed and then runs as a job on its row.
  import { onDestroy, untrack } from "svelte";
  import Icon from "$lib/components/git/Icon.svelte";
  import { t } from "$lib/i18n";
  import { machineFilter } from "$lib/machineScope.svelte";
  import { bytes } from "$lib/serverapi";
  import { app, go } from "$lib/store.svelte";
  import { ordered } from "$lib/tabOrder";
  import { serverOrder } from "$lib/tabOrders.svelte";
  import Worktrees from "$lib/views/Worktrees.svelte";
  import Caches from "./cleanup/Caches.svelte";
  import { CLEANUP_TABS, type CleanupTab, cleanupTab, rememberCleanupTab, TAB_LABEL } from "./cleanup/cleanup";
  import { busy, diskOf, loadAll, scanning } from "./cleanup/data.svelte";
  import DiskOverview from "./cleanup/DiskOverview.svelte";
  import Docker from "./cleanup/Docker.svelte";
  import GitClean from "./cleanup/Git.svelte";
  import Procs from "./cleanup/Procs.svelte";

  let { tab: routeTab }: { tab?: CleanupTab } = $props();

  const tab = $derived(cleanupTab(routeTab));
  $effect(() => rememberCleanupTab(tab));

  const only = $derived(machineFilter());
  const machines = $derived(ordered(app.servers, serverOrder.ids, (s) => s.id));
  const shown = $derived(only ? machines.filter((s) => s.id === only) : machines);
  const list = $derived(shown.map((s) => ({ id: s.id, label: s.label })));

  let timer: ReturnType<typeof setTimeout> | undefined;
  let gen = 0;
  function schedule() {
    clearTimeout(timer);
    const g = gen;
    const soon = untrack(() => shown.some((s) => busy(s.id)));
    timer = setTimeout(async () => {
      await Promise.all(untrack(() => shown).map((s) => loadAll(s.id)));
      if (g === gen) schedule();
    }, soon ? 2000 : 60_000);
  }
  $effect(() => {
    const ids = shown.map((s) => s.id);
    const g = ++gen;
    untrack(() => void Promise.all(ids.map((id) => loadAll(id))).then(() => g === gen && schedule()));
  });
  onDestroy(() => {
    gen++;
    clearTimeout(timer);
  });
  // an action (a removal queued, a rescan) makes a machine busy: ask again in 2 s, not in a minute
  $effect(() => {
    if (shown.some((s) => busy(s.id))) untrack(schedule);
  });

  const sizes = $derived.by(() => {
    const out: Partial<Record<CleanupTab, number>> = {};
    for (const s of shown) for (const p of diskOf(s.id).parts) {
      const k = p.key as CleanupTab;
      out[k] = (out[k] ?? 0) + p.size;
    }
    return out;
  });
  const one = $derived(only ? diskOf(only) : null);
  const ICON: Record<CleanupTab, string> = { worktrees: "branch", docker: "server", caches: "folder", git: "commit", procs: "cpu" };
</script>

<div class="page cleanpage">
  <div class="col">
    <header class="head">
      <h1>{t("Aufräumen")}</h1>
      <div class="sub">
        {#if only}{t("Was auf {m} Platte und Speicher belegt – und was davon weg kann", { m: shown[0]?.label ?? "" })}
        {:else}{t("{n} Rechner · was Platte und Speicher belegt – und was davon weg kann", { n: shown.length })}{/if}
      </div>
    </header>

    {#if one}
      <DiskOverview disk={one.disk} parts={one.parts} at={one.at} label={shown[0]?.label ?? ""} busy={scanning(only ?? "")} error={app.errors[only ?? ""]} />
    {:else}
      <div class="disks">
        {#each shown as s (s.id)}
          {@const d = diskOf(s.id)}
          <DiskOverview disk={d.disk} parts={d.parts} at={d.at} label={s.label} compact busy={scanning(s.id)} error={app.errors[s.id]} />
        {/each}
      </div>
    {/if}

    <div class="tabs" role="tablist" aria-label={t("Aufräumen")}>
      {#each CLEANUP_TABS as k (k)}
        <button role="tab" class="tab" class:on={tab === k} aria-selected={tab === k} onclick={() => go({ view: "cleanup", tab: k })}>
          <Icon name={ICON[k]} size={15} />{t(TAB_LABEL[k])}
          {#if sizes[k]}<span class="n mono">{bytes(sizes[k] ?? 0)}</span>{/if}
        </button>
      {/each}
    </div>

    <div class="tabbody">
      {#if tab === "worktrees"}
        <Worktrees embedded />
      {:else if tab === "docker"}
        <Docker machines={list} />
      {:else if tab === "caches"}
        <Caches machines={list} />
      {:else if tab === "git"}
        <GitClean machines={list} />
      {:else}
        <Procs />
      {/if}
    </div>
  </div>
</div>

<style>
  .cleanpage { padding: 12px 28px 40px; }
  .col { max-width: 920px; margin: 0 auto; }
  .head { margin-bottom: 16px; }
  .head h1 { margin: 0; font-size: var(--text-display, 34px); line-height: 1.1; letter-spacing: -0.6px; font-weight: 650; }
  .sub { margin-top: 6px; font-size: 13px; color: var(--muted); }
  .disks { display: grid; gap: 8px; }
  .tabs { display: flex; align-items: center; gap: 22px; margin-top: 18px; box-shadow: inset 0 -1px 0 var(--border); }
  .tab { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 7px; height: 38px; padding: 0 2px; font-size: 13.5px; font-weight: 500; color: var(--muted); }
  .tab:hover { color: var(--fg); }
  .tab.on { font-weight: 600; color: var(--fg); box-shadow: inset 0 -2px 0 var(--accent); }
  .tab:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 4px; }
  .tab .n { font-size: 11.5px; color: var(--dim); }
  .tabbody { padding-top: 16px; }
  .tab.on .n { color: var(--muted); }
</style>
