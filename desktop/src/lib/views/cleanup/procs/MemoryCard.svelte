<script lang="ts">
  // The memory of one machine on top of „Prozesse“: what is in use and available, the pressure (green / orange / red),
  // the bar split by what takes it (Agenten, Dev-Server, Test-Browser, Container, Sonstige, then the system's own part:
  // kernel, wired and compressed memory) and the swap. `compact`: one line per machine under „Alle“.
  import { t } from "$lib/i18n";
  import { bytes } from "$lib/serverapi";
  import { relTime } from "$lib/views/dashboard/util";
  import { GROUP_COLOR, GROUP_LABEL } from "./labels";
  import { memoryParts, type Memory, type ProcsScan } from "./procs";

  let { memory, groups, machine, at, linux = false }: {
    memory: Memory;
    groups: ProcsScan["groups"];
    machine: string;
    at: number;
    /** Linux has no compressed memory: the rest is kernel and cache */
    linux?: boolean;
  } = $props();

  const parts = $derived(memoryParts(memory, groups));
  const PRESSURE = { normal: ["Druck normal", "green"], warn: ["Druck erhöht", "orange"], critical: ["Druck kritisch", "red"] } as const;
  const pressure = $derived(PRESSURE[memory.pressure]);
  const swapPct = $derived(memory.swapTotal ? (100 * memory.swapUsed) / memory.swapTotal : 0);
  const systemLabel = $derived(linux ? t("Kernel & Cache") : t("System & komprimiert"));
</script>

<div class="card">
  <div class="head">
    <span class="title">{t("Arbeitsspeicher {size} belegt", { size: bytes(memory.used) })}</span>
    <span class="sub">{machine} · <b>{t("{size} verfügbar", { size: bytes(memory.available) })}</b> {t("von {size}", { size: bytes(memory.total) })}</span>
    <span class="grow"></span>
    <span class="pill {pressure[1]}"><i></i>{t(pressure[0])}</span>
    <span class="when">{t("aktualisiert {when}", { when: relTime(at) })}</span>
  </div>
  <div class="bar" role="img" aria-label={t("Arbeitsspeicher {size} belegt", { size: bytes(memory.used) })}>
    {#each parts as p (p.id)}
      {#if p.id !== "available"}
        <i class={p.id} style:width="{(100 * p.bytes) / memory.total}%" style:background={p.id === "system" ? undefined : GROUP_COLOR[p.id]}></i>
      {/if}
    {/each}
  </div>
  <div class="legend">
    {#each parts as p (p.id)}
      <span class="lg">
        <i class={p.id} style:background={p.id === "system" || p.id === "available" ? undefined : GROUP_COLOR[p.id]}></i>
        {p.id === "system" ? systemLabel : p.id === "available" ? t("verfügbar") : t(GROUP_LABEL[p.id])}
        <b class="mono">{bytes(p.bytes)}</b>
      </span>
    {/each}
    <span class="grow"></span>
    {#if memory.swapTotal}
      <span class="lg">{t("Swap")} <b class="mono">{bytes(memory.swapUsed)}</b> {t("von {size}", { size: bytes(memory.swapTotal) })}
        <span class="swap"><i class:warn={swapPct > 60} style:width="{swapPct}%"></i></span></span>
    {:else}
      <span class="lg">{t("Swap aus")}</span>
    {/if}
  </div>
</div>

<style>
  .card { background: var(--card); border-radius: var(--r-lg, 16px); box-shadow: var(--shadow-card); padding: 16px 16px 14px; }
  .head { display: flex; align-items: baseline; gap: 10px; margin-bottom: 10px; flex-wrap: wrap; }
  .title { font-size: var(--text-title, 17px); font-weight: 600; letter-spacing: -0.2px; }
  .sub { font-size: 13px; color: var(--muted); }
  .sub b { color: var(--fg); font-weight: 600; }
  .grow { flex: 1; }
  .when { font-size: 12px; color: var(--dim); }
  .pill { align-self: center; display: inline-flex; align-items: center; gap: 4px; height: 18px; padding: 0 7px; border-radius: 99px; font-size: 11px; font-weight: 550; }
  .pill i { width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
  .pill.green { background: color-mix(in srgb, var(--green) 15%, transparent); color: var(--green); }
  .pill.orange { background: color-mix(in srgb, var(--orange) 15%, transparent); color: var(--orange); }
  .pill.red { background: color-mix(in srgb, var(--red) 15%, transparent); color: var(--red); }
  .bar { display: flex; height: 10px; border-radius: 6px; overflow: hidden; background: var(--wash); }
  .bar i { display: block; height: 100%; flex: none; }
  .bar .other, .lg .other { background: color-mix(in srgb, var(--dim) 75%, transparent) !important; }
  .bar .system, .lg .system { background: repeating-linear-gradient(135deg, var(--dim) 0 3px, color-mix(in srgb, var(--dim) 35%, transparent) 3px 6px); }
  .legend { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; margin-top: 10px; font-size: 12px; color: var(--muted); }
  .lg { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
  .lg > i { width: 8px; height: 8px; border-radius: 2px; flex: none; }
  .lg .available { background: var(--wash); box-shadow: inset 0 0 0 1px var(--border-strong); }
  .lg b { color: var(--fg); font-weight: 600; font-size: 12px; }
  .swap { display: block; width: 60px; height: 4px; border-radius: 4px; background: var(--wash); overflow: hidden; }
  .swap i { display: block; height: 100%; background: var(--dim); }
  .swap i.warn { background: var(--orange); }
</style>
