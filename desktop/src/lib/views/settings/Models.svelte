<script lang="ts">
  // Settings → Modelle: the omp model and thinking level this machine's Hollr starts grills, auto-grills, JIRA-ticket
  // sessions and Sandcastle runs with (`settings` gate, server/src/settings.ts). Per machine, never synced: with
  // several paired machines the switch on top picks the one shown (first the current one). Every change is saved at
  // once as a patch of that one role; the row then shows what the gate stored.
  import { SvelteSet } from "svelte/reactivity";
  import { gate, type ModelList } from "$lib/api";
  import Icon from "$lib/components/git/Icon.svelte";
  import ModelDialog from "$lib/components/ModelDialog.svelte";
  import { currentServer } from "$lib/currentServer.svelte";
  import { t } from "$lib/i18n";
  import {
    advisorValid, emptyModelLabel, levelChoices, levelLocked, MODEL_ROLES, modelAvailable, ROLE_HINT, ROLE_LABEL, rolePatch,
    type ModelRole, type ModelSettings, type ModelSettingsPatch,
  } from "$lib/modelSettings";
  import { errText, modelSettings, setModelSettings } from "$lib/serverapi";
  import { app } from "$lib/store.svelte";

  type Row = { settings: ModelSettings; omp: ModelList } | { error: string } | { offline: true } | { old: true };
  type Slot = ModelRole | "advisor";

  let picked = $state("");
  const server = $derived(app.servers.some((s) => s.id === picked) ? picked : currentServer());
  let rows = $state<Record<string, Row>>({});
  /** `${server}|${slot}` → the gate's refusal of the last change there */
  let errors = $state<Record<string, string>>({});
  /** every `${server}|${slot}` being saved – saves of different rows overlap */
  const saving = new SvelteSet<string>();
  let reloading = $state(false);
  /** the role whose model picker is open */
  let picking = $state<ModelRole | null>(null);

  /** `refresh`: omp is asked anew instead of answering from the server's cache */
  async function load(id: string, refresh = false) {
    if (app.errors[id]) {
      rows[id] = { offline: true };
      return;
    }
    try {
      if (refresh) await gate(id, "models omp refresh");
      rows[id] = await modelSettings(id);
    } catch (e) {
      const text = errText(e);
      rows[id] = text === "not_allowed" ? { old: true } : { error: text };
    }
  }

  $effect(() => {
    if (server) void load(server);
  });

  async function reload() {
    reloading = true;
    await load(server, true);
    reloading = false;
  }

  const stored = (id: string) => {
    const r = rows[id];
    return r && "settings" in r ? r.settings : undefined;
  };

  async function save(id: string, slot: Slot, patch: ModelSettingsPatch) {
    const key = `${id}|${slot}`;
    saving.add(key);
    delete errors[key];
    try {
      const { settings } = await setModelSettings(id, patch);
      const r = rows[id];
      if (r && "settings" in r) r.settings = settings;
    } catch (e) {
      errors[key] = errText(e);
    }
    saving.delete(key);
  }

  function pickModel(role: ModelRole, model: string | null, level?: string) {
    const current = stored(server)?.models[role];
    picking = null;
    if (current) void save(server, role, rolePatch(role, current, { model, level: level ?? null }));
  }

  /** the picker asked omp anew: the marks of this view follow the same list */
  function listReloaded(id: string, omp: ModelList) {
    const r = rows[id];
    if (r && "omp" in r) r.omp = omp;
  }

  /** afterwards the control shows what is stored – after a refusal the old value */
  async function changeLevel(role: ModelRole, el: HTMLSelectElement) {
    const id = server;
    const current = stored(id)?.models[role];
    if (current) await save(id, role, rolePatch(role, current, { level: el.value }));
    el.value = stored(id)?.models[role].level ?? "";
  }

  async function changeAdvisor(el: HTMLInputElement) {
    const id = server;
    const text = el.value.trim();
    if (advisorValid(text)) await save(id, "advisor", { advisor: text || null });
    else errors[`${id}|advisor`] = t("Advisor: nur Buchstaben, Ziffern und . : / - _ (höchstens 60 Zeichen).");
    el.value = stored(id)?.advisor ?? "";
  }

  const row = $derived(rows[server]);
  const label = $derived(app.servers.find((s) => s.id === server)?.label ?? "");
</script>

<div class="page">
  <h1>{t("Modelle")}</h1>
  <p class="intro">{t("Mit welchem omp-Modell Hollr Grills, Tickets und Sandcastle-Läufe auf diesem Rechner startet. Eine Angabe beim Start geht vor.")}</p>

  {#if app.servers.length > 1}
    <div class="machines">
      <div class="seg" role="tablist" aria-label={t("Rechner")}>
        {#each app.servers as s (s.id)}
          <button role="tab" aria-selected={s.id === server} class:on={s.id === server} onclick={() => (picked = s.id)}>{s.label}</button>
        {/each}
      </div>
      <span class="small dim">{t("Jeder Rechner hat seine eigenen Modelle – nichts wird abgeglichen.")}</span>
    </div>
  {/if}

  {#if !row}
    <p class="state muted">{t("Lädt …")}</p>
  {:else if "offline" in row}
    <p class="state muted">{t("{server} ist offline.", { server: label })}</p>
  {:else if "old" in row}
    <p class="state warn">{t("Hollr zu alt – in Werkzeuge aktualisieren")}</p>
  {:else if "error" in row}
    <div class="notice bad">
      <span class="grow">{row.error}</span>
      <button class="btn small" disabled={reloading} onclick={reload}>{reloading ? "…" : t("Neu laden")}</button>
    </div>
  {:else}
    {@const { settings, omp } = row}
    {#if !omp.models.length}
      <div class="notice">
        <span class="grow">{t("omp hat auf diesem Rechner keine Modelle geliefert. Die gespeicherten Werte bleiben.")}</span>
        <button class="btn small" disabled={reloading} onclick={reload}>{reloading ? "…" : t("Neu laden")}</button>
      </div>
    {/if}
    <div class="rows">
      <div class="row cols">
        <span class="grow">{t("Rolle")}</span>
        <span class="model">{t("Modell")}</span>
        <span class="level">{omp.levelName}</span>
      </div>
      {#each MODEL_ROLES as role (role)}
        {@const choice = settings.models[role]}
        {@const key = `${server}|${role}`}
        {@const gone = !modelAvailable(omp.models, choice.model)}
        <div class="row role">
          <div class="grow text">
            <span class="name">{t(ROLE_LABEL[role])}{#if gone}<span class="pill gone">{t("nicht verfügbar")}</span>{/if}</span>
            <span class="small muted">{t(ROLE_HINT[role])}</span>
            {#if gone}<span class="small warn">{t("omp bietet dieses Modell hier nicht mehr an – Hollr startet damit keine Sitzung.")}</span>{/if}
            {#if errors[key]}<span class="small bad">{errors[key]}</span>{/if}
          </div>
          <button class="pick model" class:unset={!choice.model} disabled={saving.has(key)} aria-label={t("Modell")} title={choice.model ?? undefined}
            onclick={() => (picking = role)}>
            <span class="grow ellipsis" class:mono={!!choice.model}>{choice.model ?? t(emptyModelLabel(role))}</span>
            <Icon name="chevronD" size={14} />
          </button>
          <span class="level field">
            <select class:unset={!choice.level} aria-label={omp.levelName} value={choice.level ?? ""}
              disabled={saving.has(key) || levelLocked(role, choice)} onchange={(e) => changeLevel(role, e.currentTarget)}>
              <option value="">{t("Standard")}</option>
              {#each levelChoices(omp.levels, choice.level) as l (l)}<option value={l}>{l}</option>{/each}
            </select>
            <Icon name="chevronD" size={14} />
          </span>
        </div>
        {#if role === "autoGrill"}
          {@const advisorKey = `${server}|advisor`}
          <label class="row role sub">
            <div class="grow text">
              <span class="name">{t("Advisor")}</span>
              <span class="small muted">{t("Wenn der Start eines Auto-Grills keinen nennt.")}</span>
              {#if errors[advisorKey]}<span class="small bad">{errors[advisorKey]}</span>{/if}
            </div>
            <input class="advisor mono" value={settings.advisor ?? ""} maxlength="60" spellcheck="false" autocomplete="off"
              disabled={saving.has(advisorKey)} onchange={(e) => changeAdvisor(e.currentTarget)} />
          </label>
        {/if}
      {/each}
    </div>
  {/if}
</div>

{#if picking}
  {@const role = picking}
  {@const id = server}
  {@const choice = stored(id)?.models[role]}
  <ModelDialog server={id} kind="omp" instant model={choice?.model ?? undefined} level={choice?.level ?? undefined}
    defaultLabel={t(emptyModelLabel(role))} onClose={() => (picking = null)} onReload={(list) => listReloaded(id, list)}
    onPick={(model, level) => pickModel(role, model, level)} onPickDefault={(level) => pickModel(role, null, level)} />
{/if}

<style>
  .intro { font-size: 13px; color: var(--muted); margin: -4px 2px 14px; }
  .machines { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; }
  .seg { display: inline-flex; background: var(--raised); border: 1px solid var(--border); border-radius: 8px; padding: 2px; }
  .seg button { all: unset; cursor: pointer; padding: 4px 14px; border-radius: 6px; color: var(--muted); }
  .seg button.on { background: var(--card); color: var(--fg); box-shadow: 0 0 0 1px var(--border); }
  .state { margin: 4px 2px; }
  .notice { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; padding: 10px 12px 10px 16px; font-size: 13px;
    border-radius: var(--r-lg); background: color-mix(in srgb, var(--orange) 10%, transparent);
    border: 1px solid color-mix(in srgb, var(--orange) 35%, transparent); }
  .notice.bad { background: color-mix(in srgb, var(--red) 10%, transparent); border-color: color-mix(in srgb, var(--red) 35%, transparent); }
  .cols { min-height: 0; padding-block: 10px; gap: 8px; color: var(--dim); font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: .06em; }
  .role { gap: 8px; min-height: 52px; }
  .role.sub { padding-left: 36px; }
  .text { display: grid; gap: 2px; margin-right: 6px; }
  .name { display: flex; align-items: center; gap: 8px; font-weight: 500; }
  .model { width: 250px; flex: none; box-sizing: border-box; }
  .level { width: 112px; flex: none; box-sizing: border-box; }
  /* drawn like the model field beside it, not as the webview's native menu button */
  .field { position: relative; display: inline-flex; }
  .field select { appearance: none; -webkit-appearance: none; cursor: pointer; width: 100%; padding: 0 28px 0 12px; font-size: 13px; }
  .field :global(svg) { position: absolute; right: 10px; top: 50%; transform: translateY(-50%); pointer-events: none; }
  .field:has(select:disabled) :global(svg) { opacity: .45; }
  .pick { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; width: 250px; flex: none; box-sizing: border-box;
    min-height: 36px; padding: 0 10px 0 12px; border-radius: var(--r-md); background: var(--raised); border: 1px solid var(--border); font-size: 12px; }
  .pick:hover:not(:disabled), .pick:focus-visible { border-color: var(--accent); }
  .pick:disabled, select:disabled, input:disabled { opacity: .45; cursor: default; }
  .pick :global(svg), .field :global(svg) { color: var(--dim); flex: none; }
  .pick.unset { color: var(--muted); font-size: 13px; }
  select.unset { color: var(--muted); }
  .advisor { width: 370px; flex: none; box-sizing: border-box; font-size: 12px; }
  .pill.gone { height: 18px; border: 0; background: color-mix(in srgb, var(--orange) 14%, transparent); color: var(--orange); }
  .warn { color: var(--orange); }
  .bad { color: var(--red); }
</style>
