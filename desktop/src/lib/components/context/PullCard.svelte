<script lang="ts">
  // The session's pull request: number and state, title, branch → base, checks (failed ones by name), review, size.
  import { t } from "../../i18n";
  import type { CtxPull } from "../../sessionContext.svelte";
  import Pill from "../../views/inbox/Pill.svelte";
  import Icon from "../git/Icon.svelte";
  import { BAD, OK, pullState, reviewLabel, WAITING } from "./labels";

  let { pull, onOpen }: { pull: CtxPull; onOpen: (url: string) => void } = $props();
  const ps = $derived(pullState(pull.state));
  const review = $derived(pull.state === "open" || pull.state === "draft" ? reviewLabel(pull.review) : null);
  const d = $derived(pull.detail);
  const failed = $derived(d?.failed ?? []);
</script>

<div class="kcard">
  <div class="head">
    <Icon name="pr" size={13} />
    <span class="mono">#{pull.n}</span>
    <Pill text={ps[0]} color={ps[1]} dot={false} />
    <span class="grow"></span>
    <button class="ext" onclick={() => onOpen(pull.url)}>GitHub <Icon name="external" size={12} /></button>
  </div>
  <b class="title">{pull.title}</b>
  {#if pull.branch}
    <div class="branch">
      <Icon name="branch" size={13} /><span class="mono ellipsis">{pull.branch}</span>
      {#if pull.base}<span class="arrow">→</span><span class="mono">{pull.base}</span>{/if}
    </div>
  {/if}
  {#if pull.state === "open" || pull.state === "draft"}
    {#if d && failed.length}
      <div class="checks" style:color={BAD}>
        <Icon name="alert" size={14} />
        <b>{failed.length === 1 ? t("1 Prüfung fehlgeschlagen") : t("{n} Prüfungen fehlgeschlagen", { n: failed.length })}</b>
        <span class="grow"></span><span class="sub">{t("{ok}/{n} grün", { ok: d.checkCount.passed, n: d.checkCount.total })}</span>
      </div>
      {#each failed as f (f.name)}
        <button class="fail" disabled={!f.url} title={f.url ? t("Auf GitHub öffnen") : undefined} onclick={() => f.url && onOpen(f.url)}>
          <span class="x"><Icon name="x" size={13} /></span><span class="mono ellipsis">{f.name}</span>
          {#if f.url}<span class="grow"></span><Icon name="external" size={11} />{/if}
        </button>
      {/each}
    {:else if d && d.checkCount.pending}
      <div class="checks" style:color={WAITING}><i style:background={WAITING}></i>{t("Prüfungen laufen · {ok}/{n} grün", { ok: d.checkCount.passed, n: d.checkCount.total })}</div>
    {:else if d && d.checkCount.total}
      <div class="checks" style:color={OK}><Icon name="check" size={14} />{t("Alle {n} Prüfungen grün", { n: d.checkCount.total })}</div>
    {:else if pull.checks === "failure"}
      <div class="checks" style:color={BAD}><Icon name="alert" size={14} />{t("Prüfungen fehlgeschlagen")}</div>
    {:else if pull.checks === "pending"}
      <div class="checks" style:color={WAITING}><i style:background={WAITING}></i>{t("Prüfungen laufen")}</div>
    {:else if pull.checks === "success"}
      <div class="checks" style:color={OK}><Icon name="check" size={14} />{t("Prüfungen grün")}</div>
    {/if}
  {/if}
  {#if review || d}
    <div class="foot">
      {#if review}<span class="rv" style:color={review.color}><Icon name={review.icon} size={13} />{review.text}</span>{/if}
      <span class="grow"></span>
      {#if d}
        <span class="mono" style:color={OK}>+{d.additions}</span><span class="mono" style:color={BAD}>−{d.deletions}</span>
        <span class="sub">{d.files === 1 ? t("1 Datei") : t("{n} Dateien", { n: d.files })}</span>
      {/if}
    </div>
  {/if}
</div>

<style>
  .kcard { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; padding: 14px; border-radius: var(--r-lg); background: var(--raised); box-shadow: var(--shadow-card); }
  .head { display: flex; align-items: center; gap: 7px; font-size: 12px; color: var(--dim); }
  .grow { flex: 1; }
  .ext { all: unset; box-sizing: border-box; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; color: var(--accent); font-size: 12px; font-weight: 550; }
  .ext:hover { text-decoration: underline; }
  .title { font-size: 15px; font-weight: 600; line-height: 1.35; }
  .branch { display: flex; align-items: center; gap: 6px; min-width: 0; color: var(--muted); font-size: 11.5px; }
  .branch .ellipsis { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .arrow { color: var(--dim); }
  .checks { display: flex; align-items: center; gap: 8px; font-size: 13px; }
  .checks b { font-weight: 550; }
  .checks i { width: 7px; height: 7px; border-radius: 50%; flex: none; }
  .sub { font-size: 12px; color: var(--dim); font-weight: 400; }
  .fail { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 10px; border-radius: var(--r-sm); text-align: left; min-width: 0;
    background: color-mix(in srgb, var(--red) 9%, transparent); font-size: 11.5px; color: var(--fg); }
  .fail:not(:disabled):hover { background: color-mix(in srgb, var(--red) 15%, transparent); }
  .fail .x { color: var(--red); display: inline-flex; }
  .fail .ellipsis { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .foot { display: flex; align-items: center; gap: 10px; font-size: 12px; color: var(--muted); }
  .rv { display: inline-flex; align-items: center; gap: 5px; }
</style>
