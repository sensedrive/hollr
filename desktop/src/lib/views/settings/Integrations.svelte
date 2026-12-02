<script lang="ts">
  // Settings → Zugänge: one JIRA and one GitHub access, entered once and stored on every paired machine (`secrets`
  // gate, server/src/secrets.ts). Tokens are only sent, never read back. GitHub goes into gh on each machine (running
  // sessions use it at once), JIRA into the environment of the sessions Hollr starts from then on.
  import { openUrl } from "@tauri-apps/plugin-opener";
  import { gate } from "$lib/api";
  import { confirmAsk } from "$lib/ask.svelte";
  import { lang, t } from "$lib/i18n";
  import { errText } from "$lib/serverapi";
  import { app } from "$lib/store.svelte";

  type Kind = "jira" | "github";
  interface JiraStatus { site: string; email: string; account: string | null; updatedAt: string }
  interface GithubStatus {
    account: string; scopes: string | null; expiresAt: string | null; updatedAt: string;
    /** what gh on that machine uses */
    gh: "ok" | "other" | "none" | "missing";
  }
  /** `github` undefined: a server older than GitHub support */
  interface Status { jira: JiraStatus | null; github?: GithubStatus | null }
  type Row = { status: Status } | { error: string } | { offline: true } | { old: true };

  const JIRA_TOKEN_URL = "https://id.atlassian.com/manage-profile/security/api-tokens";
  const GITHUB_TOKEN_URL = "https://github.com/settings/tokens/new?scopes=repo,read:org,workflow&description=Hollr";
  let site = $state("leicht-luftig.atlassian.net");
  let email = $state("");
  let jiraToken = $state("");
  let githubToken = $state("");
  let saving = $state<Kind | null>(null);
  let rows = $state<Record<string, Row>>({});
  /** `${server}|${kind}` → the last save or removal */
  let results = $state<Record<string, { ok: true } | { error: string }>>({});

  async function load(server: string) {
    if (app.errors[server]) {
      rows[server] = { offline: true };
      return;
    }
    try {
      const status = await gate<Status>(server, "secrets", { op: "status" });
      rows[server] = { status };
      if (!email && status.jira) {
        email = status.jira.email;
        site = status.jira.site;
      }
    } catch (e) {
      const text = errText(e);
      rows[server] = text === "not_allowed" ? { old: true } : { error: text };
    }
  }

  $effect(() => {
    for (const s of app.servers) void load(s.id);
  });

  /** the machine can take this access: reachable, and new enough for GitHub */
  function usable(id: string, kind: Kind) {
    const r = rows[id];
    if (!r || "offline" in r || "old" in r) return false;
    return "error" in r || kind === "jira" || r.status.github !== undefined;
  }

  async function save(kind: Kind) {
    saving = kind;
    const body = kind === "jira" ? { site, email, token: jiraToken } : { token: githubToken.trim() };
    const targets = app.servers.filter((s) => usable(s.id, kind));
    for (const s of targets) delete results[`${s.id}|${kind}`];
    await Promise.all(
      targets.map(async (s) => {
        try {
          await gate(s.id, "secrets", { op: "set", name: kind, ...body });
          results[`${s.id}|${kind}`] = { ok: true };
        } catch (e) {
          results[`${s.id}|${kind}`] = { error: errText(e) };
        }
        await load(s.id);
      }),
    );
    if (targets.length && targets.every((s) => "ok" in (results[`${s.id}|${kind}`] ?? {}))) {
      if (kind === "jira") jiraToken = "";
      else githubToken = "";
    }
    saving = null;
  }

  async function remove(server: string, label: string, kind: Kind) {
    const what = kind === "jira" ? "JIRA" : "GitHub";
    if (!(await confirmAsk(t("{what}-Zugang von {server} entfernen?", { what, server: label }), { ok: t("Entfernen"), danger: true }))) return;
    try {
      await gate(server, "secrets", { op: "delete", name: kind });
      delete results[`${server}|${kind}`];
    } catch (e) {
      results[`${server}|${kind}`] = { error: errText(e) };
    }
    await load(server);
  }

  const date = (iso: string) => new Date(iso).toLocaleDateString(lang() === "en" ? "en-GB" : "de-DE");
  const soon = (iso: string) => Date.parse(iso) - Date.now() < 14 * 24 * 3600_000;
  const open = (url: string) => openUrl(url).catch(() => window.open(url, "_blank"));
  const anyUsable = (kind: Kind) => app.servers.some((s) => usable(s.id, kind));
  const canSaveJira = $derived(!saving && !!site.trim() && email.includes("@") && !!jiraToken && anyUsable("jira"));
  const canSaveGithub = $derived(!saving && githubToken.trim().length >= 20 && anyUsable("github"));
  const GH_STATE: Record<GithubStatus["gh"], string> = {
    ok: "gh nutzt ihn",
    other: "gh nutzt einen anderen Token",
    none: "gh nicht angemeldet",
    missing: "gh fehlt auf diesem Rechner",
  };
</script>

{#snippet result(server: string, kind: Kind)}
  {@const res = results[`${server}|${kind}`]}
  {#if res}
    <br />{#if "ok" in res}<span class="ok">✓ {t("gespeichert")}</span>{:else}<span class="bad">{res.error}</span>{/if}
  {/if}
{/snippet}

<div class="page">
  <h1>{t("Zugänge")}</h1>
  <p class="intro">{t("Ein JIRA- und ein GitHub-Zugang pro Rechner. Einmal hier eingeben – Hollr prüft und speichert sie auf jedem Rechner und zeigt die Tokens danach nie wieder an.")}</p>

  <div class="section">JIRA</div>
  <div class="rows">
    <label class="row"><span class="lbl">{t("Site")}</span><input class="grow" bind:value={site} spellcheck="false" autocomplete="off" /></label>
    <label class="row"><span class="lbl">{t("E-Mail")}</span><input class="grow" type="email" bind:value={email} spellcheck="false" autocomplete="off" /></label>
    <label class="row"><span class="lbl">{t("API-Token")}</span><input class="grow" type="password" bind:value={jiraToken} autocomplete="new-password" /></label>
  </div>
  <div class="actions">
    <button class="link" onclick={() => open(JIRA_TOKEN_URL)}>{t("Token anlegen")}</button>
    <button class="btn primary" disabled={!canSaveJira} onclick={() => save("jira")}>{saving === "jira" ? t("Speichert …") : t("Auf allen Rechnern speichern")}</button>
  </div>
  <p class="foot">{t("Neue Sitzungen, Läufe und Grills bekommen ihn als Umgebungsvariablen: JIRA_API_TOKEN (auch JIRA_API_KEY), JIRA_EMAIL, JIRA_SITE, JIRA_URL. Laufende Sitzungen sehen einen neuen Token erst nach einem Neustart.")}</p>

  <div class="section">GitHub</div>
  <div class="rows">
    <label class="row"><span class="lbl">{t("Token")}</span><input class="grow mono" type="password" bind:value={githubToken} autocomplete="new-password" placeholder="github_pat_… / ghp_…" /></label>
  </div>
  <div class="actions">
    <button class="link" onclick={() => open(GITHUB_TOKEN_URL)}>{t("Token anlegen")}</button>
    <button class="btn primary" disabled={!canSaveGithub} onclick={() => save("github")}>{saving === "github" ? t("Speichert …") : t("Auf allen Rechnern speichern")}</button>
  </div>
  <p class="foot">{t("Hollr meldet gh auf jedem Rechner damit an (in seiner Datei, nicht im macOS-Schlüsselbund – sonst kann Hollr über SSH nicht darauf zugreifen) und richtet git push über https ein. gh liest ihn bei jedem Aufruf: auch laufende Sitzungen nutzen einen neuen Token sofort. Ein klassischer Token braucht repo, read:org und workflow.")}</p>

  <div class="section">{t("Rechner")}</div>
  <div class="rows">
    {#each app.servers as server (server.id)}
      {@const r = rows[server.id]}
      <div class="row machine">
        <span class="lbl">{server.label}</span>
        <div class="grow small lines">
          {#if !r}
            <span class="muted">…</span>
          {:else if "offline" in r}
            <span class="muted">{t("offline")}</span>
          {:else if "old" in r}
            <span class="warn">{t("Hollr zu alt – in Werkzeuge aktualisieren")}</span>
          {:else if "error" in r}
            <span class="bad">{r.error}</span>
          {:else}
            {@const j = r.status.jira}
            {@const g = r.status.github}
            <div class="line">
              <span class="what">JIRA</span>
              <span class="grow">
                {#if j}{t("angemeldet als {account}", { account: j.account ?? "?" })} · {j.email} · {date(j.updatedAt)}{:else}<span class="muted">{t("nicht hinterlegt")}</span>{/if}
                {@render result(server.id, "jira")}
              </span>
              {#if j}<button class="btn" onclick={() => remove(server.id, server.label, "jira")}>{t("Entfernen")}</button>{/if}
            </div>
            <div class="line">
              <span class="what">GitHub</span>
              <span class="grow">
                {#if g === undefined}
                  <span class="warn">{t("Hollr zu alt – in Werkzeuge aktualisieren")}</span>
                {:else if g}
                  {t("angemeldet als {account}", { account: g.account })}
                  · <span class:warn={g.gh !== "ok"}>{t(GH_STATE[g.gh])}</span>
                  {#if g.expiresAt} · <span class:warn={soon(g.expiresAt)}>{t("läuft ab am {date}", { date: date(g.expiresAt) })}</span>{/if}
                {:else}
                  <span class="muted">{t("nicht hinterlegt")}</span>
                {/if}
                {@render result(server.id, "github")}
              </span>
              {#if g}<button class="btn" onclick={() => remove(server.id, server.label, "github")}>{t("Entfernen")}</button>{/if}
            </div>
          {/if}
        </div>
      </div>
    {/each}
  </div>
</div>

<style>
  .lbl { width: 110px; flex: none; }
  .small { font-size: 12px; }
  .intro { font-size: 13px; color: var(--muted); margin: -4px 2px 14px; }
  .actions { display: flex; gap: 12px; align-items: center; justify-content: flex-end; margin: 10px 2px; }
  .link { all: unset; cursor: pointer; color: var(--accent); margin-right: auto; }
  .foot { font-size: 12px; color: var(--dim); margin: 4px 2px 0; }
  .machine { align-items: flex-start; }
  .lines { display: grid; gap: 8px; }
  .line { display: flex; gap: 10px; align-items: center; }
  .what { width: 48px; flex: none; color: var(--muted); }
  .muted { color: var(--muted); }
  .warn { color: var(--orange); }
  .bad { color: var(--red); }
  .ok { color: var(--green); }
</style>
