<script lang="ts">
  import Icon from "$lib/components/git/Icon.svelte";
  // One Inbox entry (next-inbox.html): a question with its answers right here (1–9, an own answer, several questions
  // inline like AskCard), Claude's permission prompt as Erlauben / Immer erlauben / Ablehnen, an agent that waits,
  // a result (Ansehen / Als gesehen) or an error. `expanded` opens the answer panel („Frage beantworten“),
  // `folded` shows the one-line row the other entries become meanwhile.
  import type { AskPick, AskQuestion } from "$lib/api";
  import type { Project, SessionContext } from "$lib/dashboard";
  import { sessionTitle, spaceHue } from "$lib/shellLabels";
  import { t } from "$lib/i18n";
  import { answer, answerPicks, dismiss, inbox, reply, type InboxEntry } from "$lib/inbox.svelte";
  import type { PaneRef } from "$lib/store.svelte";
  import { openSession } from "../dashboard/sessionMenu.svelte";
  import { agentName, relTime } from "../dashboard/util";
  import AgentBadge from "$lib/components/AgentBadge.svelte";
  import CastleMark from "./CastleMark.svelte";
  import Kbd from "./Kbd.svelte";
  import MachinePill from "./MachinePill.svelte";
  import Pill from "./Pill.svelte";
  import { commandOf, permissionOf } from "./parts";

  let { entry, ctx, project, several, castle, now, glow = false, selected = false, expanded = false, folded = false, onSelect, onExpand, onMenu }: {
    entry: InboxEntry & { ref: PaneRef };
    ctx?: SessionContext;
    project: Project;
    /** name the machine (several paired, the switcher on „Alle“) */
    several: boolean;
    /** a Sandcastle run's or a grill's session */
    castle?: "sandcastle" | "grill";
    /** the view's clock, so „vor 3 Min.“ moves on */
    now: number;
    /** the top entry: the only one that glows */
    glow?: boolean;
    selected?: boolean;
    expanded?: boolean;
    folded?: boolean;
    onSelect: () => void;
    /** open (true) or close the answer panel; `field`: put the cursor into „Eigene Antwort …“ */
    onExpand: (open: boolean, field?: boolean) => void;
    onMenu: (e: MouseEvent) => void;
  } = $props();

  const r = $derived(entry.ref);
  const agent = $derived(agentName(r.pane));
  const title = $derived(sessionTitle(r.tab, r.pane, t("Terminal")));
  const when = $derived.by(() => (void now, relTime(entry.since)));
  const isAsk = $derived(entry.kind === "ask");
  /** the whole pending ask (descriptions, several questions) – from the session context once it is fetched */
  const ask = $derived(isAsk && ctx?.ask?.id === entry.turn ? ctx.ask : undefined);
  const oneTap = $derived(!!entry.options?.length);
  const questions = $derived<AskQuestion[]>(
    ask ? (ask.questions ?? [ask]) : isAsk && oneTap ? [{ question: entry.question ?? "", options: entry.options!, recommended: entry.recommended }] : [],
  );
  const single = $derived(questions.length <= 1 && !questions[0]?.multi);
  const perm = $derived(isAsk ? permissionOf(entry.options) : undefined);
  const cmd = $derived(perm ? commandOf(ask?.question ?? entry.question ?? "") : undefined);
  const error = $derived(inbox.errors[entry.key]);

  const tag = $derived(
    entry.kind === "done" ? { text: t("fertig"), color: "var(--accent)" }
    : entry.kind === "error" ? { text: entry.tests?.fail ? t("Tests rot") : t("Fehler"), color: "var(--red)" }
    : perm ? { text: t("Freigabe"), color: "var(--orange)" }
    : isAsk ? { text: ask?.header === "Plan" ? t("Plan") : t("fragt"), color: "var(--orange)" }
    : { text: t("wartet"), color: "var(--orange)" },
  );
  /** one line for the folded row */
  const line = $derived(
    perm && cmd ? `${t("Freigabe")}: ${cmd.command}` : (isAsk ? entry.question : entry.text) ?? ctx?.last ?? "",
  );
  const body = $derived(entry.text ?? ctx?.last);

  // ------------------------------------------------------------ answering

  let picks = $state<{ options: number[]; text: string }[]>([]);
  let own = $state("");
  /** the panel opened from „Eigene Antwort …“: the cursor goes into the field */
  let wantField = $state(false);
  let sending = $state(false);
  $effect(() => {
    if (picks.length !== questions.length) picks = questions.map(() => ({ options: [], text: "" }));
  });
  // closing the panel forgets what was picked
  $effect(() => {
    if (!expanded) {
      own = "";
      wantField = false;
      picks = questions.map(() => ({ options: [], text: "" }));
    }
  });

  /** the question number keys pick in: the first one without an answer */
  const activeQ = $derived(Math.max(0, picks.findIndex((p, i) => !p.options.length && !p.text.trim() && !questions[i]?.multi)));
  const ready = $derived(
    single ? !!own.trim() || !!picks[0]?.options.length
    : questions.every((q, i) => q.multi || !!picks[i]?.options.length || !!picks[i]?.text.trim()),
  );

  function choose(qi: number, i: number) {
    const p = picks[qi];
    if (!p) return;
    if (questions[qi]?.multi) p.options = p.options.includes(i) ? p.options.filter((x) => x !== i) : [...p.options, i];
    else {
      p.options = [i];
      p.text = "";
      if (single) own = "";
    }
  }

  async function run(send: () => Promise<boolean>) {
    sending = true;
    const ok = await send();
    sending = false;
    if (ok) onExpand(false);
  }

  /** ⌘⏎ / „Antworten“: the panel's answer; on a folded-in permission prompt: Erlauben */
  export function send() {
    if (sending) return;
    if (!expanded) {
      if (perm) void run(() => answer(entry, perm.allow));
      return;
    }
    if (!ready) return;
    if (single) {
      // an own text goes as a message (like typing it in the chat), else the picked option
      const text = own.trim();
      if (text) void run(() => reply(entry, text));
      else void run(() => answer(entry, picks[0]!.options[0]!));
      return;
    }
    const id = ask?.id ?? entry.turn;
    void run(() => answerPicks(entry, id, picks.map((p): AskPick => ({ options: p.options, ...(p.text.trim() ? { text: p.text } : {}) }))));
  }

  /** number key n (1–9): picks in the open panel, answers right away otherwise */
  export function key(n: number): boolean {
    if (expanded) {
      if (n > (questions[activeQ]?.options.length ?? 0)) return false;
      choose(activeQ, n - 1);
      return true;
    }
    if (!oneTap || n > entry.options!.length || sending) return false;
    void run(() => answer(entry, n - 1));
    return true;
  }

  function panelKey(e: KeyboardEvent) {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      send();
    } else if (e.key === "Escape") {
      e.preventDefault();
      onExpand(false);
    }
  }

  function focusIn(node: HTMLElement, field: boolean) {
    if (field) node.focus({ preventScroll: true });
  }
  const expand = (field: boolean) => ((wantField = field), onExpand(true, field));
  // the panel takes the keys (1–9, ⌘⏎, esc) unless the cursor goes into the field
  function panelFocus(node: HTMLElement) {
    if (!wantField) node.focus({ preventScroll: true });
    node.scrollIntoView({ block: "nearest" });
  }
</script>

{#snippet space()}
  {#if castle}<CastleMark kind={castle} />{/if}
  <span class="space"><i style:background={spaceHue(r.workspace.label)}></i><span class="ellipsis">{r.workspace.label}</span></span>
  {#if several}<MachinePill label={r.server.label} />{/if}
{/snippet}

{#if folded}
  <button class="folded" class:sel={selected} data-fid={entry.id} onclick={onSelect} oncontextmenu={(e) => { e.preventDefault(); onMenu(e); }}>
    <AgentBadge agent={r.pane.agent} size={22} />
    <b class="ellipsis">{title}</b>
    {@render space()}
    <span class="line ellipsis">{line}</span>
    <Pill text={tag.text} color={tag.color} />
    <span class="when">{when}</span>
  </button>
{:else}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
  <div class="card" class:glow class:sel={selected} class:open={expanded} data-fid={entry.id} role="group" aria-label={title}
    onpointerdown={onSelect} onfocusin={onSelect} oncontextmenu={(e) => { e.preventDefault(); onMenu(e); }}>
    <div class="head">
      <AgentBadge agent={r.pane.agent} size={24} />
      <span class="names">
        <button class="title ellipsis" title="{t('Chat öffnen')} (↩)" onclick={() => openSession(r)}>{title}</button>
        {@render space()}
        {#if project.branch}<span class="branch mono"><Icon name="branch" size={12} /><span class="ellipsis">{project.branch}</span></span>{/if}
      </span>
      <Pill text={tag.text} color={tag.color} />
      <span class="when" title={new Date(entry.since).toLocaleString()}>{when}</span>
    </div>

    <div class="body">
      {#if expanded}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
        <div class="panel" tabindex="-1" role="group" onkeydown={panelKey} use:panelFocus>
          {#if body && body !== entry.question}
            <div class="said"><span class="who"><Icon name="message" size={12} />{t("{agent} · zuletzt", { agent })}</span>{body}</div>
          {/if}
          {#if isAsk && !questions.length}
            <div class="muted small">{t("Lädt die Fragen …")}</div>
          {/if}
          {#each questions as q, qi}
            <div class="question">{#if questions.length > 1}<span class="qn">{qi + 1}.</span> {/if}{q.question}
              {#if q.multi}<span class="dim small">{t("mehrere möglich")}</span>{/if}</div>
            <div class="opts">
              {#each q.options as opt, i}
                {@const on = !!picks[qi]?.options.includes(i)}
                <button class="opt" class:on onclick={() => choose(qi, i)} disabled={sending}>
                  <span class="radio" class:box={q.multi} class:on></span>
                  <span class="otext"><span class="oname">{opt}{#if i === q.recommended}<span class="rec">{t("empfohlen")}</span>{/if}</span>
                    {#if q.descriptions?.[i]}<span class="desc">{q.descriptions[i]}</span>{/if}</span>
                  {#if qi === activeQ && i < 9}<Kbd k={String(i + 1)} />{/if}
                </button>
              {/each}
            </div>
            {#if !single}
              <input class="field" placeholder={t("Eigene Antwort …")} value={picks[qi]?.text ?? ""} disabled={sending}
                oninput={(e) => { const p = picks[qi]; if (p) { p.text = e.currentTarget.value; if (!q.multi && p.text.trim()) p.options = []; } }} />
            {/if}
          {/each}
          {#if single}
            <input class="field" placeholder={isAsk ? t("Eigene Antwort …") : t("Nachricht an {agent} …", { agent })} bind:value={own}
              disabled={sending} use:focusIn={wantField}
              oninput={() => { if (own.trim() && picks[0]) picks[0].options = []; }} />
          {/if}
          <div class="foot">
            <span class="hints">
              {#if questions[activeQ]?.options.length}<Kbd k="1" />{#if (questions[activeQ]?.options.length ?? 0) > 1}<Kbd k="2" />{/if} {t("wählen")} ·{/if}
              <Kbd k="⌘⏎" /> {t("senden")} · <Kbd k="esc" /> {t("schließen")}
            </span>
            <span class="grow"></span>
            <button class="btn ghost" onclick={() => openSession(r)}><Icon name="external" size={15} /> {t("Im Chat öffnen")}</button>
            <button class="btn primary" disabled={!ready || sending} onclick={send}><Icon name="up" size={15} /> {sending ? "…" : t("Antworten")}</button>
          </div>
        </div>
      {:else if perm && cmd}
        <div class="cmd"><span class="dim mono">$</span><span class="mono ellipsis">{cmd.command}</span>
          {#if cmd.note}<span class="grow"></span><span class="note ellipsis">{cmd.note}</span>{/if}</div>
        <div class="acts">
          <button class="btn primary" disabled={sending} onclick={() => run(() => answer(entry, perm.allow))}><Icon name="check" size={15} /> {t("Erlauben")}</button>
          {#if perm.always >= 0}
            <button class="btn" disabled={sending} title={entry.options?.[perm.always]} onclick={() => run(() => answer(entry, perm.always))}>
              {t("Immer erlauben in {space}", { space: r.workspace.label })}</button>
          {/if}
          {#if perm.deny >= 0}
            <button class="btn deny" disabled={sending} onclick={() => run(() => answer(entry, perm.deny))}>{t("Ablehnen")}</button>
          {/if}
          <span class="grow"></span>
          <span class="hint"><Kbd k="⌘⏎" /> {t("freigeben")}</span>
        </div>
      {:else if isAsk}
        <div class="text q">{entry.question}</div>
        <div class="acts">
          {#if oneTap}
            {#each entry.options! as opt, i}
              <button class="chip" disabled={sending} onclick={() => run(() => answer(entry, i))}>
                {#if i < 9}<Kbd k={String(i + 1)} />{/if}<span class="ellipsis">{opt}</span>{#if i === entry.recommended}<span class="rec">{t("empfohlen")}</span>{/if}
              </button>
            {/each}
            <button class="own" onclick={() => expand(true)}><Icon name="message" size={14} /> {t("Eigene Antwort …")}</button>
          {:else}
            <button class="btn primary" onclick={() => expand(false)}>{t("Frage beantworten")}</button>
            <span class="dim small">{t("Mehrere Fragen oder Mehrfachauswahl")}</span>
          {/if}
        </div>
      {:else if entry.kind === "waiting"}
        <div class="text">{body ?? t("{agent} wartet auf deine Eingabe.", { agent })}</div>
        <div class="acts">
          <button class="own" onclick={() => expand(true)}><Icon name="message" size={14} /> {t("Antworten …")}</button>
          <span class="grow"></span>
          <button class="btn small" onclick={() => openSession(r, "terminal")}><Icon name="terminal" size={14} /> {t("Terminal")}</button>
          <button class="btn small" onclick={() => openSession(r)}><Icon name="eye" size={14} /> {t("Ansehen")}</button>
        </div>
      {:else if entry.kind === "error"}
        <div class="fail mono">✕ {entry.text ?? t("Mit einem Fehler gestoppt")}</div>
        <div class="acts">
          {#if entry.tests}
            {@const total = entry.tests.pass + entry.tests.fail}
            <span class="todo"><span>{t("{pass} von {total} grün", { pass: entry.tests.pass, total })}</span>
              <span class="bar"><span style:width="{(entry.tests.pass / Math.max(1, total)) * 100}%"></span></span></span>
          {:else if ctx?.todo}{@render todo(ctx.todo)}{/if}
          <span class="grow"></span>
          <button class="btn ghost small" onclick={() => openSession(r, "terminal")}><Icon name="terminal" size={14} /> {t("Log")}</button>
          <button class="btn small" disabled={sending}
            onclick={() => run(() => reply(entry, t("Der letzte Lauf ist mit einem Fehler gestoppt. Bitte finde die Ursache und behebe sie.")))}>
            <Icon name="sparkle" size={14} /> {t("Reparieren lassen")}</button>
          <button class="btn small" onclick={() => openSession(r)}><Icon name="eye" size={14} /> {t("Ansehen")}</button>
        </div>
      {:else}
        {#if body}<div class="text">{body}</div>{/if}
        <div class="acts">
          {#if entry.changes}
            {@const c = entry.changes}
            {@const green = Math.round((c.add / Math.max(1, c.add + c.del)) * 4)}
            <span class="diff mono"><span class="add">+{c.add}</span><span class="del">−{c.del}</span>
              <span class="blocks">{#each [0, 1, 2, 3, 4] as i}<i class:a={i < green} class:d={i >= green && i < 4}></i>{/each}</span></span>
            <span class="dim small nowrap">{t(c.files === 1 ? "1 Datei" : "{n} Dateien", { n: c.files })}{#if c.commits} · {t(c.commits === 1 ? "1 Commit" : "{n} Commits", { n: c.commits })}{/if}</span>
          {/if}
          {#if ctx?.todo}{@render todo(ctx.todo)}{/if}
          <span class="grow"></span>
          <button class="btn ghost small icon" title="{t('Als gesehen markieren')} (E)" aria-label={t("Als gesehen markieren")} onclick={() => dismiss(entry)}><Icon name="check" size={15} /></button>
          <button class="btn small" onclick={() => openSession(r)}><Icon name="eye" size={14} /> {t("Ansehen")}</button>
        </div>
      {/if}
      {#if error}<div class="err small">{error}</div>{/if}
    </div>
  </div>
{/if}

{#snippet todo(td: { done: number; total: number; current?: string })}
  <span class="todo" title={td.current ?? ""}><span>{t("{done} von {total}", { done: td.done, total: td.total })}</span>
    <span class="bar"><span style:width="{(td.done / td.total) * 100}%"></span></span>
    {#if td.current}<span class="dim ellipsis">{td.current}</span>{/if}</span>
{/snippet}

<style>
  .card { padding: 14px 18px; border: 0; transition: box-shadow .12s, background .12s; min-width: 0; outline: none; }
  .card.glow { box-shadow: var(--glow-waiting), var(--shadow-card); background: color-mix(in srgb, var(--orange) 5%, var(--card)); }
  .card.sel:not(.glow) { box-shadow: 0 0 0 1px var(--border-strong), var(--shadow-card); }
  .card.sel.glow { box-shadow: var(--glow-waiting), 0 0 0 1px color-mix(in srgb, var(--orange) 60%, transparent), var(--shadow-card); }
  .head { display: flex; align-items: center; gap: 10px; min-width: 0; }
  .names { flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; white-space: nowrap; overflow: hidden; }
  /* the title keeps its width; machine, space and branch give way first (it cuts only when alone too long) */
  .title { all: unset; cursor: pointer; font-size: 15px; font-weight: 600; flex: 0 0 auto; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .title:hover, .title:focus-visible { color: var(--accent); }
  .space { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; font-size: 12px; color: var(--muted); flex: 0 20 auto; min-width: 0; overflow: hidden; }
  .space i { width: 3px; height: 11px; border-radius: 2px; flex: none; }
  .branch { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: var(--dim); flex: 0 100 auto; min-width: 0; }
  .diff { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; }
  .diff .add { color: var(--green); }
  .diff .del { color: var(--red); }
  .blocks { display: inline-flex; gap: 2px; }
  .blocks i { width: 7px; height: 7px; border-radius: 2px; background: var(--wash); }
  .blocks i.a { background: var(--green); }
  .blocks i.d { background: var(--red); }
  .nowrap { white-space: nowrap; }
  .when { font-size: 12px; color: var(--dim); white-space: nowrap; flex: none; }
  .body { padding-left: 34px; margin-top: 8px; display: grid; gap: 12px; min-width: 0; }
  .text { font-size: 14px; line-height: 1.5; white-space: pre-wrap; user-select: text; overflow-wrap: anywhere;
    display: -webkit-box; -webkit-line-clamp: 4; line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
  .acts { display: flex; align-items: center; gap: 8px; min-width: 0; flex-wrap: wrap; }
  .chip { all: unset; box-sizing: border-box; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; height: 32px; max-width: 100%;
    padding: 0 12px 0 8px; border-radius: var(--r-md, 10px); background: var(--raised); box-shadow: inset 0 0 0 1px var(--border);
    font-size: 13px; font-weight: 500; white-space: nowrap; }
  .chip:hover, .chip:focus-visible { box-shadow: inset 0 0 0 1px var(--accent); background: var(--accent-soft); }
  .chip:disabled { opacity: .5; cursor: default; }
  .rec { font-size: 11px; font-weight: 600; color: var(--accent); margin-left: 2px; }
  .own { all: unset; cursor: text; flex: 1; min-width: 80px; display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 10px;
    border-radius: var(--r-md, 10px); color: var(--dim); font-size: 13px; white-space: nowrap; overflow: hidden; }
  .own:hover, .own:focus-visible { background: var(--wash); color: var(--muted); }
  .cmd { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 9px 12px; border-radius: var(--r-md, 10px); background: var(--raised); font-size: 12px; }
  .cmd .note { color: var(--dim); max-width: 45%; }
  .hint { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; color: var(--dim); }
  .btn.deny { background: color-mix(in srgb, var(--red) 12%, transparent); border-color: transparent; color: var(--red); font-weight: 500; }
  .btn.deny:hover { background: color-mix(in srgb, var(--red) 20%, transparent); }
  .btn.icon { width: 28px; padding: 0; }
  .fail { padding: 8px 12px; border-radius: var(--r-md, 10px); background: color-mix(in srgb, var(--red) 9%, transparent); color: var(--red);
    font-size: 12px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; user-select: text;
    display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
  .todo { display: inline-flex; align-items: center; gap: 10px; font-size: 13px; min-width: 0; white-space: nowrap; }
  .bar { width: 90px; height: 4px; border-radius: 4px; background: var(--wash); overflow: hidden; flex: none; }
  .bar span { display: block; height: 100%; border-radius: 4px; background: var(--green); }

  /* the answer panel („Frage beantworten“) */
  .panel { display: grid; gap: 10px; outline: none; min-width: 0; }
  .said { padding: 12px 14px; border-radius: var(--r-md, 10px); background: var(--raised); font-size: 13px; line-height: 1.55; color: var(--muted);
    white-space: pre-wrap; user-select: text; display: -webkit-box; -webkit-line-clamp: 6; line-clamp: 6; -webkit-box-orient: vertical; overflow: hidden; }
  .who { display: flex; align-items: center; gap: 6px; font-size: 11px; color: var(--dim); margin-bottom: 4px; }
  .question { font-size: 15px; font-weight: 600; line-height: 1.45; margin-top: 4px; white-space: pre-wrap; user-select: text; }
  .qn { color: var(--orange); }
  .opts { display: grid; gap: 8px; }
  .opt { all: unset; box-sizing: border-box; cursor: pointer; display: flex; gap: 12px; align-items: flex-start; padding: 12px 14px;
    border-radius: var(--r-row, 12px); background: var(--raised); box-shadow: inset 0 0 0 1px var(--border); }
  .opt:hover, .opt:focus-visible { box-shadow: inset 0 0 0 1px var(--border-strong); }
  .opt.on { background: var(--accent-soft); box-shadow: inset 0 0 0 1.5px var(--accent); }
  .radio { width: 18px; height: 18px; border-radius: 50%; flex: none; box-sizing: border-box; border: 1.5px solid var(--border-strong); margin-top: 1px; }
  .radio.box { border-radius: 5px; }
  .radio.on { border: 5px solid var(--accent); background: var(--on-accent); }
  .otext { flex: 1; display: grid; gap: 3px; min-width: 0; }
  .oname { display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 600; }
  .oname .rec { padding: 2px 8px; border-radius: 99px; background: var(--accent-soft); font-weight: 500; }
  .desc { font-size: 13px; color: var(--muted); line-height: 1.5; }
  .field { width: 100%; box-sizing: border-box; height: 40px; font-size: 14px; }
  .foot { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .hints { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--dim); white-space: nowrap; }

  .folded { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 14px; min-width: 0;
    border-radius: var(--r-row, 12px); background: var(--card); box-shadow: var(--shadow-card); }
  .folded:hover, .folded.sel, .folded:focus-visible { box-shadow: 0 0 0 1px var(--border-strong), var(--shadow-card); }
  .folded b { font-size: 13px; font-weight: 600; flex: 0 1 auto; max-width: 40%; }
  .folded .line { flex: 1; font-size: 13px; color: var(--muted); }
</style>
