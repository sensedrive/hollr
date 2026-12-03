<script lang="ts">
  // „Neu fertig“ (next-start.html): an unread result in one row – name, space, machine, when, then one or two lines
  // of what the agent said (prose, no terminal) or the error; ✓ marks it seen, „Öffnen“ opens the chat.
  import Icon from "$lib/components/git/Icon.svelte";
  import AgentBadge from "$lib/components/AgentBadge.svelte";
  import type { SessionContext } from "$lib/dashboard";
  import { t } from "$lib/i18n";
  import { dismiss, type InboxEntry } from "$lib/inbox.svelte";
  import { sessionTitle, spaceHue } from "$lib/shellLabels";
  import type { PaneRef } from "$lib/store.svelte";
  import { openSession } from "../dashboard/sessionMenu.svelte";
  import { relTime } from "../dashboard/util";
  import CastleMark from "./CastleMark.svelte";
  import MachinePill from "./MachinePill.svelte";
  import Pill from "./Pill.svelte";

  let { entry, ctx, machine, castle, now, selected = false, onSelect, onMenu }: {
    entry: InboxEntry & { ref: PaneRef };
    ctx?: SessionContext;
    /** the machine's name while the switcher shows „Alle“ */
    machine?: string;
    castle?: "sandcastle" | "grill";
    now: number;
    selected?: boolean;
    onSelect: () => void;
    onMenu: (e: MouseEvent) => void;
  } = $props();

  const r = $derived(entry.ref);
  const failed = $derived(entry.kind === "error");
  const text = $derived(entry.text ?? ctx?.last);
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="res" class:sel={selected} data-fid={entry.id} onpointerdown={onSelect} ondblclick={() => openSession(r)}
  oncontextmenu={(e) => { e.preventDefault(); onMenu(e); }}>
  <AgentBadge agent={r.pane.agent} size={22} />
  <div class="mid">
    <div class="top">
      <button class="title ellipsis" title="{t('Chat öffnen')} (↩)" onclick={() => openSession(r)}>{sessionTitle(r.tab, r.pane, t("Terminal"))}</button>
      {#if castle}<CastleMark kind={castle} />{/if}
      <span class="space"><i style:background={spaceHue(r.workspace.label)}></i><span class="ellipsis">{r.workspace.label}</span></span>
      {#if machine}<MachinePill label={machine} />{/if}
      {#if failed}<Pill text={entry.tests?.fail ? t("Tests rot") : t("Fehler")} color="var(--red)" />{/if}
      <span class="grow"></span>
      <span class="when" title={new Date(entry.since).toLocaleString()}>{(void now, relTime(entry.since))}</span>
    </div>
    {#if failed}
      <div class="text fail mono">✕ {text ?? t("Mit einem Fehler gestoppt")}</div>
    {:else if text}
      <div class="text">{text}</div>
    {/if}
  </div>
  <span class="acts">
    <button class="btn ghost small icon" title="{t('Als gesehen markieren')} (E)" aria-label={t("Als gesehen markieren")} onclick={() => dismiss(entry)}>
      <Icon name="check" size={15} /></button>
    <button class="btn small" onclick={() => openSession(r)}>{t("Öffnen")}</button>
  </span>
</div>

<style>
  .res { display: flex; gap: 10px; padding: 11px 14px 12px; min-width: 0; cursor: default; }
  .res.sel { background: var(--accent-soft); }
  .mid { flex: 1; min-width: 0; display: grid; gap: 3px; }
  .top { display: flex; align-items: center; gap: 8px; min-width: 0; white-space: nowrap; }
  .title { all: unset; cursor: pointer; font-size: 13px; font-weight: 600; flex: 0 1 auto; min-width: 0; max-width: 55%; }
  .title:hover, .title:focus-visible { color: var(--accent); }
  .space { display: inline-flex; align-items: center; gap: 6px; min-width: 0; flex: 0 20 auto; font-size: 12px; color: var(--muted); overflow: hidden; }
  .space i { width: 3px; height: 11px; border-radius: 2px; flex: none; }
  .when { font-size: 12px; color: var(--dim); flex: none; }
  .text { font-size: 13px; line-height: 1.5; color: color-mix(in srgb, var(--fg) 88%, transparent); white-space: pre-line; overflow-wrap: anywhere; user-select: text;
    display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .fail { color: var(--red); font-size: 12px; }
  .acts { display: inline-flex; align-items: center; gap: 4px; flex: none; align-self: center; }
  .btn.icon { width: 28px; padding: 0; }
</style>
