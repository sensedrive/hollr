<script lang="ts">
  // A JIRA ticket of the session: key · type, title, status pill and assignee; `compact` = one row (further tickets).
  import { t } from "../../i18n";
  import type { CtxTicket } from "../../sessionContext.svelte";
  import Pill from "../../views/inbox/Pill.svelte";
  import Icon from "../git/Icon.svelte";
  import { ticketTone } from "./labels";

  let { ticket, compact = false, onOpen }: { ticket: CtxTicket; compact?: boolean; onOpen: (url: string) => void } = $props();
  const initials = $derived((ticket.assignee ?? "").split(/\s+/).map((w) => w[0] ?? "").join("").slice(0, 2).toUpperCase());
</script>

{#if compact}
  <button class="row" disabled={!ticket.url} title={ticket.url ? t("In JIRA öffnen") : undefined} onclick={() => ticket.url && onOpen(ticket.url)}>
    <span class="mono key">{ticket.key}</span>
    <span class="title1">{ticket.title}</span>
    <Pill text={ticket.status} color={ticketTone(ticket.category)} dot={false} />
  </button>
{:else}
  <div class="kcard">
    <div class="head">
      <span class="acc"><Icon name="doc" size={13} /></span>
      <span class="mono">{ticket.key}</span><span>· {ticket.type}</span>
      <span class="grow"></span>
      {#if ticket.url}<button class="ext" onclick={() => onOpen(ticket.url!)}>JIRA <Icon name="external" size={12} /></button>{/if}
    </div>
    <b class="title">{ticket.title}</b>
    <div class="foot">
      <Pill text={ticket.status} color={ticketTone(ticket.category)} dot={false} />
      <span class="grow"></span>
      {#if ticket.assignee}<span class="av">{initials}</span><span class="who">{ticket.assignee}</span>{/if}
    </div>
  </div>
{/if}

<style>
  .kcard { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; padding: 14px; border-radius: var(--r-lg); background: var(--raised); box-shadow: var(--shadow-card); }
  .head { display: flex; align-items: center; gap: 7px; font-size: 12px; color: var(--dim); }
  .acc { color: var(--accent); display: inline-flex; }
  .grow { flex: 1; }
  .ext { all: unset; box-sizing: border-box; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; color: var(--accent); font-size: 12px; font-weight: 550; }
  .ext:hover { text-decoration: underline; }
  .title { font-size: 15px; font-weight: 600; line-height: 1.35; }
  .foot { display: flex; align-items: center; gap: 8px; }
  .av { width: 20px; height: 20px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; flex: none;
    background: color-mix(in srgb, var(--blue) 30%, var(--raised)); font-size: 9px; font-weight: 700; }
  .who { font-size: 12px; color: var(--muted); }
  .row { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 10px; width: 100%; min-height: 36px; padding: 0 4px; border-radius: var(--r-sm); text-align: left; }
  .row:not(:disabled):hover { background: var(--wash); }
  .key { font-size: 11.5px; flex: none; }
  .title1 { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 13px; }
</style>
