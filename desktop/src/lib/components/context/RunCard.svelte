<script lang="ts">
  // The Sandcastle run of the session: machine, track and round, the round's step (Planer wählt · Kinder bauen ·
  // Merge), the children with their phase, what follows the PR (Testserver · Testnotiz · Video), Logs.
  import { t } from "../../i18n";
  import type { CtxRun } from "../../sessionContext.svelte";
  import Pill from "../../views/inbox/Pill.svelte";
  import Icon from "../git/Icon.svelte";
  import { BAD, clock, OK, phaseLabel, RESULT, runState, since, stageLabel, testChoice, WORKING } from "./labels";

  let { run, machine, now, onLogs, onPlan }: {
    run: CtxRun; machine: string; now: number; onLogs?: () => void; onPlan?: () => void;
  } = $props();

  const SHOWN = 4;
  const st = $derived(runState(run.status));
  const live = $derived(run.status === "running" || run.status === "loop-ended");
  const steps = $derived([
    { id: "planner", label: t("Planer wählt") },
    { id: "building", label: t("Kinder bauen") },
    { id: "merge", label: t("Merge") },
  ]);
  const at = $derived(steps.findIndex((s) => s.id === run.step));
  const open = $derived(run.children.filter((c) => c.phase !== "merged"));
  const shown = $derived(run.children.slice(0, Math.max(SHOWN, open.length)));
  const moreMerged = $derived(run.children.length - shown.length);
  /** bar: merged first, then what is at work */
  const bar = $derived(
    [...run.children].sort((a, b) => Number(b.phase === "merged") - Number(a.phase === "merged")).map((c) =>
      c.phase === "merged" ? OK : c.phase === "building" ? WORKING : c.phase === "reviewing" ? RESULT : c.phase === "failed" ? BAD : ""),
  );
  const meta = $derived(
    [run.track ? t("Spur {n}", { n: run.track }) : "", run.round ? (live ? t("Runde {n}", { n: run.round }) : run.round === 1 ? t("1 Runde") : t("{n} Runden", { n: run.round })) : ""]
      .filter(Boolean).join(" · "),
  );
</script>

<div class="kcard" class:live={run.status === "running"}>
  <div class="head">
    <Pill text={st[0]} color={st[1]} dot={live} />
    <span class="machine"><Icon name="server" size={12} />{machine}<i></i></span>
    {#if meta}<span class="meta">{meta}</span>{/if}
    <span class="grow"></span>
    <span class="time">{live ? since(run.startedAt, now) : clock(run.endedAt, now)}</span>
  </div>

  {#if run.step}
    <div class="strip" role="list" aria-label={t("Runde")}>
      {#each steps as s, i (s.id)}
        <span role="listitem" class="seg" class:done={i < at} class:cur={i === at}>
          {#if i < at}<Icon name="check" size={12} />{:else}<i></i>{/if}{s.label}
        </span>
      {/each}
    </div>
  {:else if run.stage && run.status !== "ended"}
    <div class="stage">{t("Schleife fertig · jetzt: {stage}", { stage: stageLabel(run.stage) })}</div>
  {/if}

  {#if run.total}
    <div class="prog">
      <div class="pl"><span>{t("Kinder")}</span><b>{t("{n}/{total} gemergt", { n: run.merged, total: run.total })}</b></div>
      <div class="bar">{#each bar as c, i (i)}<span style:background={c || null}></span>{/each}</div>
    </div>
    <div class="kids">
      {#each shown as c (c.n)}
        {@const p = phaseLabel(c.phase)}
        <div class="kid" class:merged={c.phase === "merged"}>
          <span class="mono n">#{c.n}</span>
          <span class="kt">{c.title}</span>
          <span class="ph" style:--c={p.color}>{#if p.icon}<Icon name={p.icon} size={11} />{/if}{p.text}</span>
        </div>
      {/each}
      {#if moreMerged > 0}<div class="more">{moreMerged === 1 ? t("+ 1 weiteres gemergt") : t("+ {n} weitere gemergt", { n: moreMerged })}</div>{/if}
    </div>
  {/if}

  {#if run.test}
    <div class="test">
      <span class="dl">{t("Danach")}</span>
      {#each testChoice(run.test) as c (c.label)}
        <span class="chip" class:on={c.on}><Icon name={c.on ? "check" : c.icon} size={12} />{c.label}</span>
      {/each}
    </div>
  {/if}

  {#if onLogs || onPlan}
    <div class="btns">
      {#if onLogs}<button class="btn small" onclick={onLogs}><Icon name="terminal" size={13} />{t("Logs")}</button>{/if}
      {#if onPlan}<button class="btn small ghost" onclick={onPlan}><Icon name="list" size={13} />{t("Im Laufplan")}</button>{/if}
    </div>
  {/if}
</div>

<style>
  .kcard { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; padding: 14px; border-radius: var(--r-lg); background: var(--raised); box-shadow: var(--shadow-card); }
  .kcard.live { background: color-mix(in srgb, var(--purple) 7%, var(--raised)); box-shadow: var(--glow-working); }
  .head { display: flex; align-items: center; gap: 8px; font-size: 12px; min-width: 0; }
  .machine { display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 9px; border-radius: 99px; background: var(--wash);
    box-shadow: inset 0 0 0 1px var(--border); font-weight: 550; flex: none; }
  .machine i { width: 6px; height: 6px; border-radius: 50%; background: var(--green); }
  .meta { color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .grow { flex: 1; }
  .time { color: var(--dim); white-space: nowrap; }
  .strip { display: flex; gap: 4px; padding: 2px; border-radius: 99px; background: var(--wash); }
  .seg { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 26px; border-radius: 99px; font-size: 12px; color: var(--dim); white-space: nowrap; }
  .seg i { width: 6px; height: 6px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px currentColor; }
  .seg.done { color: var(--muted); }
  .seg.done :global(svg) { color: var(--green); }
  .seg.cur { background: color-mix(in srgb, var(--purple) 16%, transparent); color: var(--purple); font-weight: 600; }
  .seg.cur i { background: var(--purple); box-shadow: none; }
  .stage { font-size: 12px; color: var(--purple); }
  .prog { display: grid; gap: 6px; }
  .pl { display: flex; font-size: 12px; color: var(--muted); }
  .pl span { flex: 1; }
  .pl b { color: var(--fg); font-weight: 600; }
  .bar { display: flex; gap: 3px; }
  .bar span { flex: 1; height: 4px; border-radius: 2px; background: var(--wash); }
  .kids { display: grid; grid-template-columns: minmax(0, 1fr); }
  .kid { display: flex; align-items: center; gap: 10px; min-height: 32px; font-size: 13px; }
  .kid.merged { color: var(--muted); }
  .n { font-size: 11.5px; color: var(--dim); width: 40px; flex: none; }
  .kt { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ph { display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 8px; border-radius: 99px; flex: none; white-space: nowrap;
    font-size: 11.5px; font-weight: 500; color: var(--c); background: color-mix(in srgb, var(--c) 14%, transparent); }
  .more { font-size: 12px; color: var(--dim); padding: 4px 0 0 50px; }
  .test { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .dl { font-size: 12px; color: var(--dim); margin-right: 2px; }
  .chip { display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 9px; border-radius: 99px; font-size: 12px; color: var(--dim);
    box-shadow: inset 0 0 0 1px var(--border); }
  .chip.on { color: var(--fg); background: var(--accent-soft); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 40%, transparent); }
  .btns { display: flex; gap: 6px; }
</style>
