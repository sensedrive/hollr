<script lang="ts">
  // The grill of the session: state, step x/7 with its seven „Schritte“, the grill issue and mode.
  import { t } from "../../i18n";
  import type { CtxGrill } from "../../sessionContext.svelte";
  import Pill from "../../views/inbox/Pill.svelte";
  import Icon from "../git/Icon.svelte";
  import { clock, grillState, OK, WAITING, WORKING } from "./labels";

  let { grill, machine, now }: { grill: CtxGrill; machine: string; now: number } = $props();
  const st = $derived(grillState(grill.status));
  const live = $derived(grill.status === "running" || grill.status === "waiting");
  const total = $derived(grill.steps.length || 7);
  const current = $derived(grill.steps.findIndex((s) => !s.done));
  const mode = $derived(grill.mode === "interactive" ? t("interaktiv") : grill.mode === "auto" ? t("automatisch") : grill.mode);
  const meta = $derived(
    [grill.n ? t("Grill-Issue #{n}", { n: grill.n }) : "", mode ? t("Modus: {mode}", { mode }) : "", grill.startedAt ? t("seit {time}", { time: clock(grill.startedAt, now) }) : ""]
      .filter(Boolean).join(" · "),
  );
  const tone = $derived(grill.status === "waiting" ? WAITING : WORKING);
</script>

<div class="kcard" class:live={grill.status === "running"}>
  <div class="head">
    <Pill text={st[0]} color={st[1]} dot={live} />
    <span class="machine"><Icon name="server" size={12} />{machine}<i></i></span>
    <span class="grow"></span>
    {#if grill.step !== null}
      <span class="step">{t("Schritt")} <b>{Math.min(grill.step, total)}/{total}</b></span>
    {/if}
  </div>
  {#if grill.steps.length}
    <div class="bar">
      {#each grill.steps as s, i (i)}<span style:background={s.done ? OK : i === current && live ? tone : null}></span>{/each}
    </div>
  {/if}
  {#if meta}<div class="meta">{meta}</div>{/if}
  {#if grill.paused}<div class="paused" style:color={WAITING}><Icon name="clock" size={13} />{grill.paused}</div>{/if}
  {#if grill.steps.length}
    <div class="cap">{t("Schritte")}</div>
    <div class="steps">
      {#each grill.steps as s, i (i)}
        {@const cur = i === current}
        <div class="srow" class:done={s.done} class:cur>
          <span class="mk">
            {#if s.done}<span style:color={OK}><Icon name="check" size={14} /></span>
            {:else if cur && live}<i style:background={tone} style:box-shadow="0 0 0 3px color-mix(in srgb, {tone} 22%, transparent)"></i>
            {:else}<span class="num mono">{i + 1}</span>{/if}
          </span>
          <span class="sl">{s.label}</span>
          {#if cur && live}<span class="now" style:color={tone}>{grill.status === "waiting" ? t("wartet") : t("läuft")}</span>{/if}
        </div>
      {/each}
    </div>
  {/if}
</div>

<style>
  .kcard { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; padding: 14px; border-radius: var(--r-lg); background: var(--raised); box-shadow: var(--shadow-card); }
  .kcard.live { background: color-mix(in srgb, var(--purple) 7%, var(--raised)); box-shadow: var(--glow-working); }
  .head { display: flex; align-items: center; gap: 8px; font-size: 12px; }
  .machine { display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 9px; border-radius: 99px; background: var(--wash);
    box-shadow: inset 0 0 0 1px var(--border); font-weight: 550; }
  .machine i { width: 6px; height: 6px; border-radius: 50%; background: var(--green); }
  .grow { flex: 1; }
  .step { color: var(--muted); white-space: nowrap; }
  .step b { color: var(--fg); }
  .bar { display: flex; gap: 3px; }
  .bar span { flex: 1; height: 4px; border-radius: 2px; background: var(--wash); }
  .meta { font-size: 12px; color: var(--dim); }
  .paused { display: flex; align-items: center; gap: 6px; font-size: 12px; }
  .cap { color: var(--dim); font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; margin-top: 2px; }
  .steps { display: grid; }
  .srow { display: flex; align-items: center; gap: 10px; min-height: 28px; font-size: 13px; color: var(--dim); }
  .srow.done { color: var(--muted); }
  .srow.cur { color: var(--fg); font-weight: 600; }
  .mk { width: 14px; display: inline-flex; justify-content: center; flex: none; }
  .mk i { width: 8px; height: 8px; border-radius: 50%; }
  .num { font-size: 11px; }
  .sl { flex: 1; }
  .now { font-size: 12px; font-weight: 500; }
</style>
