<script lang="ts">
  import Icon from "$lib/components/git/Icon.svelte";
  // The Inbox's filter row („Inbox · Filter“): Maschine / Space / Agent as chips with a pick list, „nur Fragen“,
  // Zurücksetzen. The choices live in inboxUi (ui.svelte.ts), so they stay while the view changes.
  import { t } from "$lib/i18n";
  import AgentBadge from "$lib/components/AgentBadge.svelte";
  import { inboxFiltered, inboxUi, resetInboxFilter } from "./ui.svelte";

  type Choice = { key: string; label: string; count: number; color?: string };
  /** agents: key = the pane's agent kind ("" for a shell), label = its name */
  let { machines, spaces, agents }: { machines: Choice[]; spaces: Choice[]; agents: Choice[] } = $props();

  let open = $state<"machines" | "spaces" | "agents" | null>(null);
  let query = $state("");
  const lists = $derived({ machines, spaces });
  const shown = $derived(
    open === "machines" || open === "spaces"
      ? lists[open].filter((c) => !query.trim() || c.label.toLowerCase().includes(query.trim().toLowerCase()))
      : [],
  );

  function toggle(field: "machines" | "spaces" | "agents", key: string) {
    const cur = inboxUi[field];
    inboxUi[field] = cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key];
  }
  const value = (field: "machines" | "spaces", all: Choice[]) =>
    inboxUi[field].length ? all.filter((c) => inboxUi[field].includes(c.key)).map((c) => c.label).join(", ") || t("alle") : t("alle");
  const pop = (which: typeof open) => {
    open = open === which ? null : which;
    query = "";
  };
</script>

<svelte:window onkeydown={(e) => { if (open && e.key === "Escape") { e.preventDefault(); open = null; } }} />

<div class="bar">
  <span class="dim"><Icon name="filter" size={15} /></span>
  {#each [["machines", t("Maschine"), machines], ["spaces", t("Space"), spaces]] as const as [field, label, all] (field)}
    <span class="wrap">
      <button class="chip" class:active={inboxUi[field].length > 0} class:open={open === field} onclick={() => pop(field)}>
        <span class="dim">{label}</span> <b>{value(field, all)}</b>
        {#if inboxUi[field].length}
          <span class="x" role="button" tabindex="-1" aria-label={t("Zurücksetzen")}
            onclick={(e) => { e.stopPropagation(); inboxUi[field] = []; }} onkeydown={() => {}}><Icon name="x" size={12} /></span>
        {:else}<Icon name="chevronD" size={12} />{/if}
      </button>
      {#if open === field}
        <div class="pop">
          <!-- svelte-ignore a11y_autofocus -->
          <input class="search" placeholder={field === "machines" ? t("Maschine suchen …") : t("Space suchen …")} bind:value={query} autofocus />
          <div class="cap">{label}</div>
          {#each shown as c (c.key)}
            <button class="opt" onclick={() => toggle(field, c.key)}>
              <span class="check" class:on={inboxUi[field].includes(c.key)}>{#if inboxUi[field].includes(c.key)}<Icon name="check" size={12} />{/if}</span>
              {#if c.color}<i style:background={c.color}></i>{/if}<span class="grow ellipsis">{c.label}</span><span class="dim">{c.count}</span>
            </button>
          {/each}
          <div class="pfoot"><span class="grow"></span><button class="btn primary small" onclick={() => (open = null)}>{t("Fertig")}</button></div>
        </div>
      {/if}
    </span>
  {/each}
  <span class="wrap">
    <button class="chip" class:active={inboxUi.agents.length > 0} class:open={open === "agents"} onclick={() => pop("agents")}>
      <span class="dim">{t("Agent")}</span> <b>{inboxUi.agents.length ? agents.filter((a) => inboxUi.agents.includes(a.key)).map((a) => a.label).join(", ") : t("alle")}</b><Icon name="chevronD" size={12} />
    </button>
    {#if open === "agents"}
      <div class="pop">
        <div class="cap">{t("Agent")}</div>
        <div class="agents">
          {#each agents as a (a.key)}
            <button class="ag" class:on={inboxUi.agents.includes(a.key)} title="{a.label} · {a.count}" onclick={() => toggle("agents", a.key)}><AgentBadge agent={a.key} /></button>
          {/each}
        </div>
        <div class="pfoot"><span class="grow"></span><button class="btn primary small" onclick={() => (open = null)}>{t("Fertig")}</button></div>
      </div>
    {/if}
  </span>
  <label class="only"><input type="checkbox" class="toggle" checked={inboxUi.kind === "questions"}
    onchange={(e) => (inboxUi.kind = e.currentTarget.checked ? "questions" : "all")} /> {t("nur Fragen")}</label>
  <span class="grow"></span>
  {#if inboxFiltered()}<button class="reset" onclick={resetInboxFilter}>{t("Zurücksetzen")}</button>{/if}
</div>
{#if open}
  <!-- a click outside closes the pick list -->
  <button class="shade" aria-label={t("Schließen")} onclick={() => (open = null)}></button>
{/if}

<style>
  .bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: -4px 0 18px; }
  .wrap { position: relative; }
  .chip { all: unset; box-sizing: border-box; cursor: pointer; display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 10px;
    border-radius: 99px; background: var(--raised); box-shadow: inset 0 0 0 1px var(--border); font-size: 12px; color: var(--muted); white-space: nowrap; }
  .chip b { color: var(--fg); font-weight: 600; max-width: 180px; overflow: hidden; text-overflow: ellipsis; }
  .chip.active { background: var(--accent-soft); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 45%, transparent); }
  .chip.open { box-shadow: inset 0 0 0 1px var(--accent); }
  .x { display: inline-grid; place-items: center; width: 16px; height: 16px; border-radius: 50%; color: var(--muted); }
  .x:hover { background: var(--wash); color: var(--fg); }
  .pop { position: absolute; z-index: 30; top: calc(100% + 6px); left: 0; width: 236px; display: grid; gap: 2px; padding: 8px;
    background: var(--elevated); border-radius: var(--r-row, 12px); box-shadow: var(--shadow-menu); }
  .search { height: 32px; min-height: 32px !important; font-size: 13px; margin-bottom: 4px; }
  .cap { padding: 6px 6px 4px; font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--dim); }
  .opt { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 8px; border-radius: 8px; font-size: 13px; }
  .opt:hover, .opt:focus-visible { background: var(--wash); }
  .opt i { width: 3px; height: 12px; border-radius: 2px; flex: none; }
  .opt .dim { font-size: 11px; }
  .check { width: 16px; height: 16px; border-radius: 5px; box-shadow: inset 0 0 0 1.5px var(--border-strong); display: grid; place-items: center; flex: none; }
  .check.on { background: var(--accent); box-shadow: none; color: var(--on-accent); }
  .agents { display: flex; gap: 6px; padding: 2px 6px 6px; flex-wrap: wrap; }
  .ag { all: unset; cursor: pointer; padding: 3px; border-radius: 9px; opacity: .55; }
  .ag.on { opacity: 1; box-shadow: inset 0 0 0 1.5px var(--accent); }
  .pfoot { display: flex; align-items: center; border-top: 1px solid var(--border); margin-top: 4px; padding-top: 8px; }
  .only { display: inline-flex; align-items: center; gap: 8px; margin-left: 6px; font-size: 13px; font-weight: 500; cursor: pointer; }
  .reset { all: unset; cursor: pointer; font-size: 13px; font-weight: 500; color: var(--accent); }
  .shade { all: unset; position: fixed; inset: 0; z-index: 20; }
</style>
