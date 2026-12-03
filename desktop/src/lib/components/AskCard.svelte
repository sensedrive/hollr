<script lang="ts">
  import Icon from "$lib/components/git/Icon.svelte";
  // The agent's question (AskCard in TimelineViews.swift) – omp's ask, Claude's question, permission prompt or
  // trust dialog: one question with one choice answers on click, several questions or multi-select are filled
  // in here and sent together. The server types the keys. A permission prompt (Claude's „Do you want to proceed?“)
  // reads like in the Inbox: „Freigabe“, the command, Erlauben · Immer erlauben in <space> · Ablehnen – each sends
  // the original option's index (the same rule as the Inbox, inbox/parts.ts).
  import type { AskPick, TimelineItem } from "../api";
  import { t } from "../i18n";
  import { findPane, nav } from "../store.svelte";
  import { commandOf, permissionOf } from "../views/inbox/parts";

  let { item, onAnswer, agent = "omp" }: {
    item: Extract<TimelineItem, { k: "ask" }>;
    /** false = not sent (the session view shows why) */
    onAnswer: (ask: string, picks: AskPick[]) => Promise<boolean>;
    /** who asks ("omp", "Claude") */
    agent?: string;
  } = $props();

  const questions = $derived(item.questions ?? [item]);
  const byClick = $derived(questions.length === 1 && !questions[0]?.multi);
  // what you picked, shown right away – omp's confirmation follows with the next refresh
  let picks: { options: number[]; text: string }[] = $state([]);
  let sending = $state(false);
  let sent = $state(false);
  $effect(() => {
    if (picks.length !== questions.length) picks = questions.map(() => ({ options: [], text: "" }));
  });
  const open = $derived(!!item.pending && !sent && !sending);
  /** every single-choice question has its answer (multi-select may stay empty, like in omp) */
  const complete = $derived(questions.every((q, i) => q.multi || !!picks[i]?.options.length || !!picks[i]?.text.trim()));

  function tap(qi: number, index: number) {
    const p = picks[qi];
    if (!p) return;
    if (byClick) {
      p.options = [index];
      void submit();
    } else if (questions[qi]?.multi) {
      p.options = p.options.includes(index) ? p.options.filter((x) => x !== index) : [...p.options, index];
    } else {
      p.options = [index];
      p.text = "";
    }
  }

  function typed(qi: number, text: string) {
    const p = picks[qi];
    if (!p) return;
    p.text = text;
    if (!questions[qi]?.multi && text.trim()) p.options = [];
  }

  async function submit() {
    sending = true;
    const ok = await onAnswer(item.id, picks.map((p) => ({ options: p.options, ...(p.text.trim() ? { text: p.text } : {}) })));
    sending = false;
    sent = ok;
    // not sent: choose again
    if (!ok && byClick) picks = questions.map(() => ({ options: [], text: "" }));
  }

  const chosen = (qi: number, i: number, opt: string) => !!picks[qi]?.options.includes(i) || !!item.answer?.includes(opt);

  const perm = $derived(byClick ? permissionOf(questions[0]?.options) : undefined);
  const cmd = $derived(perm ? commandOf(questions[0]?.question ?? "") : undefined);
  /** the session's space, for „Immer erlauben in <space>“ – the card shows in the session on screen */
  const space = $derived(nav.route.view === "agent" ? findPane(nav.route.server, nav.route.pane)?.workspace.label : undefined);
  /** a permission prompt's answer in the buttons' words: the agent's reported one, else the one just sent */
  const answerLabel = $derived.by(() => {
    const opts = questions[0]?.options ?? [];
    const answer = item.answer ?? (perm && (sending || sent) ? opts[picks[0]?.options[0] ?? -1] : undefined);
    if (!perm || !answer) return answer;
    if (answer === opts[perm.always]) return t("Immer erlaubt");
    if (answer === opts[perm.allow]) return t("Erlaubt");
    if (answer === opts[perm.deny]) return t("Abgelehnt");
    return answer;
  });
</script>

<div class="ask" class:pending={item.pending}>
  {#if perm && cmd}
    <div class="hrow"><span class="tag">{t("Freigabe")}</span>{#if item.pending}<span class="small warn">{t("{agent} wartet auf dich", { agent })}</span>{/if}</div>
    <div class="cmd mono"><span class="muted">$</span><span class="cmdtext">{cmd.command}</span></div>
    {#if cmd.note}<div class="small muted">{cmd.note}</div>{/if}
    {#if open}
      <div class="acts">
        <button class="btn primary" onclick={() => tap(0, perm.allow)}><Icon name="check" size={15} /> {t("Erlauben")}</button>
        {#if perm.always >= 0}
          <button class="btn" title={questions[0]?.options[perm.always]} onclick={() => tap(0, perm.always)}>
            {space ? t("Immer erlauben in {space}", { space }) : t("Immer erlauben")}</button>
        {/if}
        <button class="btn deny" onclick={() => tap(0, perm.deny)}>{t("Ablehnen")}</button>
      </div>
    {:else if !item.answer && answerLabel}
      <div class="mono small muted"><Icon name="✔" size={15} /> {answerLabel} …</div>
    {/if}
  {:else}
  <div class="mono hrow"><b class="acc">?</b> <b class="small" class:warn={item.pending}>{item.pending ? t("Ask – {agent} wartet auf dich", { agent }) : t("Ask")}</b>{#if questions.length === 1 && item.header}<span class="small muted"> · {item.header}</span>{/if}</div>
  {#each questions as q, qi}
    {#if questions.length > 1}
      <div class="mono small qhead"><b class="acc">{qi + 1}.</b>{#if q.header} <span class="muted">{q.header}</span>{/if}{#if q.multi} <span class="muted">{t("mehrere möglich")}</span>{/if}</div>
    {:else if q.multi}
      <div class="small muted">{t("mehrere möglich")}</div>
    {/if}
    <div class="q">{q.question}</div>
    {#each q.options as opt, i}
      <button class="opt" class:live={open} disabled={!open} onclick={() => tap(qi, i)}>
        <span class="acc"><Icon name={q.multi ? (chosen(qi, i, opt) ? "☑" : "☐") : chosen(qi, i, opt) ? "◉" : "○"} size={13} /></span>
        <span class="optbody">
          <span>{opt}{#if i === q.recommended}<span class="rec">{t("Empfohlen")}</span>{/if}</span>
          {#if open && q.descriptions?.[i]}<span class="desc">{q.descriptions[i]}</span>{/if}
        </span>
      </button>
    {/each}
    {#if open && !byClick}
      <!-- omp's own last row "Other (type your own)" -->
      <input class="own" placeholder={t("Eigene Antwort …")} value={picks[qi]?.text ?? ""} oninput={(e) => typed(qi, e.currentTarget.value)} />
    {/if}
  {/each}
  {#if item.pending && !sent}
    {#if byClick}
      <div class="small muted"><Icon name="✎" size={15} /> {t("Eigene Antwort? Einfach unten eintippen.")}</div>
    {:else}
      <button class="btn send" disabled={!complete || sending} onclick={submit}>{sending ? "…" : t("Antworten senden")}</button>
    {/if}
  {/if}
  {/if}
  {#if item.answer}<div class="mono small" class:ok={item.answer !== "abgebrochen"} class:warn={item.answer === "abgebrochen"}><Icon name="✔" size={15} /> {answerLabel}</div>{/if}
</div>

<style>
  .mono { font-family: var(--mono); }
  .hrow { display: flex; gap: 6px; align-items: baseline; }
  .acc { color: var(--orange); }
  .ok { color: var(--green); }
  .warn { color: var(--yellow); }
  .muted { color: var(--muted); }
  .optbody { display: inline-flex; flex-direction: column; gap: 2px; text-align: left; }
  .desc { font-size: 12px; color: var(--muted); }
  .rec { margin-left: 8px; font-size: 11px; font-weight: 600; padding: 1px 6px; border-radius: 999px;
    background: color-mix(in srgb, var(--accent) 18%, transparent); color: var(--accent); }
  .small { font-size: 12px; }
  .ask { border: 1px solid color-mix(in srgb, var(--border) 60%, transparent); border-radius: var(--r-md); padding: 12px; background: var(--raised);
    display: flex; flex-direction: column; gap: 8px; }
  .ask.pending { border-color: color-mix(in srgb, var(--yellow) 70%, transparent); }
  .qhead { margin-top: 6px; }
  .q { white-space: pre-wrap; user-select: text; }
  .opt { all: unset; display: flex; gap: 8px; padding: 8px 10px; border-radius: 8px; font-size: 13.5px; cursor: default; }
  .opt.live { cursor: pointer; background: color-mix(in srgb, var(--accent) 8%, transparent); }
  .opt.live:hover { background: color-mix(in srgb, var(--accent) 18%, transparent); }
  .own { font-size: 13.5px; padding: 8px 10px; border-radius: 8px; }
  .send { align-self: stretch; }
  /* the permission prompt, as in the Inbox */
  .tag { display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 9px; border-radius: 999px; font-size: 12px; font-weight: 500;
    color: var(--orange); background: color-mix(in srgb, var(--orange) 14%, transparent); }
  .tag::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
  .hrow:has(.tag) { align-items: center; gap: 10px; }
  .cmd { display: flex; gap: 8px; min-width: 0; padding: 9px 12px; border-radius: var(--r-md, 10px); background: var(--bg); font-size: 12.5px; }
  .cmdtext { white-space: pre-wrap; word-break: break-word; user-select: text; }
  .acts { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .btn.deny { background: color-mix(in srgb, var(--red) 12%, transparent); border-color: transparent; color: var(--red); }
  .btn.deny:hover { background: color-mix(in srgb, var(--red) 20%, transparent); }
</style>
