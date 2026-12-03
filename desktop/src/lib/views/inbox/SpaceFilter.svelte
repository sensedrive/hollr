<script lang="ts">
  import Icon from "$lib/components/git/Icon.svelte";
  // The start tab's space filter (next-start.html header): „Space alle ▾“, a pick list with a search field. The
  // machine comes from the sidebar's machine switcher; the choice lives in inboxUi (ui.svelte.ts).
  import { t } from "$lib/i18n";
  import { inboxUi } from "./ui.svelte";

  type Choice = { key: string; label: string; count: number; color: string };
  let { spaces }: { spaces: Choice[] } = $props();

  let open = $state(false);
  let query = $state("");
  const shown = $derived(spaces.filter((c) => !query.trim() || c.label.toLowerCase().includes(query.trim().toLowerCase())));
  const value = $derived(
    inboxUi.spaces.length ? spaces.filter((c) => inboxUi.spaces.includes(c.key)).map((c) => c.label).join(", ") || t("alle") : t("alle"),
  );

  function toggle(key: string) {
    inboxUi.spaces = inboxUi.spaces.includes(key) ? inboxUi.spaces.filter((k) => k !== key) : [...inboxUi.spaces, key];
  }
  function pop() {
    open = !open;
    query = "";
  }
</script>

<svelte:window onkeydown={(e) => { if (open && e.key === "Escape") { e.preventDefault(); open = false; } }} />

<span class="wrap">
  <button class="chip" class:active={inboxUi.spaces.length > 0} class:open aria-expanded={open} onclick={pop}>
    <span class="dim">{t("Space")}</span> <b>{value}</b>
    {#if inboxUi.spaces.length}
      <span class="x" role="button" tabindex="-1" aria-label={t("Zurücksetzen")}
        onclick={(e) => { e.stopPropagation(); inboxUi.spaces = []; }} onkeydown={() => {}}><Icon name="x" size={12} /></span>
    {:else}<Icon name="chevronD" size={12} />{/if}
  </button>
  {#if open}
    <div class="pop">
      <!-- svelte-ignore a11y_autofocus -->
      <input class="search" placeholder={t("Space suchen …")} bind:value={query} autofocus />
      {#each shown as c (c.key)}
        <button class="opt" onclick={() => toggle(c.key)}>
          <span class="check" class:on={inboxUi.spaces.includes(c.key)}>{#if inboxUi.spaces.includes(c.key)}<Icon name="check" size={12} />{/if}</span>
          <i style:background={c.color}></i><span class="grow ellipsis">{c.label}</span><span class="dim">{c.count}</span>
        </button>
      {:else}
        <div class="none dim">{t("Nichts gefunden")}</div>
      {/each}
      <div class="pfoot">
        {#if inboxUi.spaces.length}<button class="reset" onclick={() => (inboxUi.spaces = [])}>{t("Zurücksetzen")}</button>{/if}
        <span class="grow"></span><button class="btn primary small" onclick={() => (open = false)}>{t("Fertig")}</button>
      </div>
    </div>
  {/if}
</span>
{#if open}
  <!-- a click outside closes the pick list -->
  <button class="shade" aria-label={t("Schließen")} onclick={() => (open = false)}></button>
{/if}

<style>
  .wrap { position: relative; }
  .chip { all: unset; box-sizing: border-box; cursor: pointer; display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 10px;
    border-radius: 99px; background: var(--raised); box-shadow: inset 0 0 0 1px var(--border); font-size: 12px; color: var(--muted); white-space: nowrap; }
  .chip b { color: var(--fg); font-weight: 600; max-width: 180px; overflow: hidden; text-overflow: ellipsis; }
  .chip.active { background: var(--accent-soft); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 45%, transparent); }
  .chip.open { box-shadow: inset 0 0 0 1px var(--accent); }
  .x { display: inline-grid; place-items: center; width: 16px; height: 16px; border-radius: 50%; color: var(--muted); }
  .x:hover { background: var(--wash); color: var(--fg); }
  .pop { position: absolute; z-index: 30; top: calc(100% + 6px); right: 0; width: 260px; max-height: 420px; overflow: auto; display: grid; gap: 2px; padding: 8px;
    background: var(--elevated); border-radius: var(--r-row, 12px); box-shadow: var(--shadow-menu); }
  .search { height: 32px; min-height: 32px !important; font-size: 13px; margin-bottom: 4px; }
  .opt { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 8px; border-radius: 8px; font-size: 13px; }
  .opt:hover, .opt:focus-visible { background: var(--wash); }
  .opt i { width: 3px; height: 12px; border-radius: 2px; flex: none; }
  .opt .dim { font-size: 11px; }
  .none { padding: 8px; font-size: 13px; }
  .check { width: 16px; height: 16px; border-radius: 5px; box-shadow: inset 0 0 0 1.5px var(--border-strong); display: grid; place-items: center; flex: none; }
  .check.on { background: var(--accent); box-shadow: none; color: var(--on-accent); }
  .pfoot { display: flex; align-items: center; border-top: 1px solid var(--border); margin-top: 4px; padding-top: 8px; }
  .reset { all: unset; cursor: pointer; font-size: 13px; font-weight: 500; color: var(--accent); }
  .shade { all: unset; position: fixed; inset: 0; z-index: 20; }
</style>
