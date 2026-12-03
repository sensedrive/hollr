<script lang="ts">
  // One machine on the Übersicht: online state, CPU / RAM / disk, how many agents work or wait, uptime. A click
  // opens its server check (Server-Info); `selected` = the machine the Übersicht is narrowed to.
  import { lang, t } from "$lib/i18n";
  import { machineInitials } from "$lib/shellLabels";
  import { allPanes, app, go } from "$lib/store.svelte";
  import type { Server } from "$lib/api";
  import Pill from "../inbox/Pill.svelte";
  import { dataDisk, machines } from "./machines.svelte";

  let { server, selected = false }: { server: Server; selected?: boolean } = $props();

  const info = $derived(machines.info[server.id]);
  const error = $derived(app.errors[server.id]);
  const online = $derived(
    error ? { text: t("offline"), color: "var(--red)", dot: "var(--red)" }
    : app.loaded[server.id] ? { text: t("online"), color: "var(--green)", dot: "var(--green)" }
    : { text: t("verbindet"), color: "var(--dim)", dot: "var(--dim)" },
  );
  const panes = $derived(allPanes(server.id));
  const working = $derived(panes.filter((r) => r.pane.agent && r.pane.status === "working").length);
  const waiting = $derived(panes.filter((r) => r.pane.agent && r.pane.status === "blocked").length);
  const shells = $derived(panes.filter((r) => !r.pane.agent).length);
  const metrics = $derived.by(() => {
    if (!info) return [];
    const disk = dataDisk(info);
    return [
      ["CPU", info.cpu !== undefined ? info.cpu / 100 : (info.load[0] ?? 0) / Math.max(info.cores, 1)],
      ["RAM", info.memory.total ? info.memory.used / info.memory.total : 0],
      ["Disk", disk?.total ? disk.used / disk.total : 0],
    ] as [string, number][];
  });
  /** up for days („12 T. up“), below a day in hours */
  function uptime(seconds: number) {
    const d = Math.floor(seconds / 86400);
    const h = Math.floor(seconds / 3600);
    const en = lang() === "en";
    return d ? (en ? `up ${d} d` : `${d} T. up`) : en ? `up ${h} h` : `${h} Std. up`;
  }
</script>

<button class="machine" class:sel={selected} onclick={() => go({ view: "serverinfo", server: server.id })} title={error ?? t("Server-Info")}>
  <span class="top">
    <span class="av">{machineInitials(server.label)}<i style:background={online.dot}></i></span>
    <span class="names"><b class="ellipsis">{server.label}</b><span class="ver mono ellipsis" title={info ? `Hollr ${info.hollr}` : ""}>{info ? `v${info.hollr}` : error ? "" : "…"}</span></span>
    <Pill text={online.text} color={online.color} />
  </span>
  <span class="mets">
    {#each metrics.length ? metrics : [["CPU", 0], ["RAM", 0], ["Disk", 0]] as [label, v] (label)}
      {@const pct = Math.round(Math.min(1, Math.max(0, v as number)) * 100)}
      <span class="met"><span class="ml"><span class="dim">{label}</span><span class="mono muted">{metrics.length ? `${pct}%` : "–"}</span></span>
        <span class="bar"><span style:width="{pct}%" style:background={pct >= 70 ? "var(--orange)" : "var(--accent)"}></span></span></span>
    {/each}
  </span>
  <span class="foot">
    {#if working}<i style:background="var(--purple)"></i>{t(working === 1 ? "1 arbeitet" : "{n} arbeiten", { n: working })}{/if}
    {#if waiting}<i style:background="var(--orange)"></i>{t(waiting === 1 ? "1 wartet" : "{n} warten", { n: waiting })}{/if}
    {#if !working && !waiting}<i style:background="var(--dim)"></i>{shells ? t(shells === 1 ? "1 Shell" : "{n} Shells", { n: shells }) : t("keine Sitzung")}{/if}
    <span class="grow"></span>
    {#if info}<span class="dim">{uptime(info.uptime)}</span>{/if}
  </span>
</button>

<style>
  .machine { all: unset; box-sizing: border-box; cursor: pointer; flex: 1; min-width: 0; display: grid; gap: 12px; padding: 14px 16px;
    background: var(--card); border-radius: var(--r-lg, 16px); box-shadow: var(--shadow-card); }
  .machine:hover, .machine:focus-visible { box-shadow: 0 0 0 1px var(--border-strong), var(--shadow-card); }
  .machine.sel { box-shadow: 0 0 0 1.5px var(--accent), var(--shadow-card); }
  .top { display: flex; align-items: center; gap: 10px; min-width: 0; }
  .av { position: relative; width: 32px; height: 32px; border-radius: 50%; background: var(--raised); font-size: 12px; font-weight: 650;
    display: inline-grid; place-items: center; flex: none; }
  .av i { position: absolute; right: -1px; bottom: -1px; width: 10px; height: 10px; border-radius: 50%; box-shadow: 0 0 0 2px var(--card); }
  .names { flex: 1; min-width: 0; display: grid; }
  .names b { font-size: 15px; font-weight: 600; }
  .ver { font-size: 11px; color: var(--dim); }
  .mets { display: flex; gap: 10px; }
  .met { flex: 1; display: grid; gap: 4px; min-width: 0; }
  .ml { display: flex; justify-content: space-between; font-size: 11px; }
  .bar { display: block; height: 3px; border-radius: 3px; background: var(--wash); overflow: hidden; }
  .bar span { display: block; height: 100%; border-radius: 3px; }
  .foot { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--muted); white-space: nowrap; min-width: 0; overflow: hidden; }
  .foot i { width: 7px; height: 7px; border-radius: 50%; flex: none; }
  .foot i:not(:first-child) { margin-left: 4px; }
</style>
