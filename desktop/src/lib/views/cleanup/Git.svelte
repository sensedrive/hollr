<script lang="ts">
  // „Aufräumen“ › Git: per machine, one section per repo it knows (those of „Worktrees“) with what keeps a project
  // tidy – remote branches whose work is done, local branches merged or with their upstream gone, stashes, .git,
  // GitHub Actions storage, open PRs untouched for two weeks. The scan runs on the server in the background
  // (`git fetch --prune`, `gh`); this tab asks every 2 s while it or a job runs, else every minute. Nothing goes by
  // itself: every delete is confirmed, then runs as a job on its row – a failure stays there with the output.
  import { onDestroy, untrack } from "svelte";
  import Icon from "$lib/components/git/Icon.svelte";
  import { t } from "$lib/i18n";
  import { errText } from "$lib/serverapi";
  import { showError } from "$lib/shared.svelte";
  import { go } from "$lib/store.svelte";
  import { type Ask, bulkGit, deleteGit, dismissGit, type GitFilter, type GitScan, gitCounts, interesting, type Kind, repoTidy, retryGit, scanBusy, scanGit, sortRepos } from "./git/gitclean";
  import GitDialog from "./git/GitDialog.svelte";
  import RepoSection from "./git/RepoSection.svelte";

  let { machines }: { machines: { id: string; label: string }[] } = $props();

  let scans = $state<Record<string, GitScan>>({});
  let errors = $state<Record<string, string>>({});
  let filter = $state<GitFilter>("all");
  /** a repo folded or unfolded by hand (`server|root`); otherwise open when something is aufräumbar */
  let toggled = $state<Record<string, boolean>>({});
  let showQuiet = $state(false);
  let ask = $state<{ server: string; a: Ask } | null>(null);

  async function load(server: string, rescan = false) {
    try {
      scans[server] = await scanGit(server, rescan);
      delete errors[server];
    } catch (e) {
      errors[server] = errText(e);
    }
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  let gen = 0;
  function schedule() {
    clearTimeout(timer);
    const g = gen;
    const soon = untrack(() => machines.some((m) => scanBusy(scans[m.id])));
    timer = setTimeout(async () => {
      await Promise.all(untrack(() => machines).map((m) => load(m.id)));
      if (g === gen) schedule();
    }, soon ? 2000 : 60_000);
  }
  $effect(() => {
    const ids = machines.map((m) => m.id);
    const g = ++gen;
    untrack(() => void Promise.all(ids.map((id) => load(id))).then(() => g === gen && schedule()));
  });
  onDestroy(() => {
    gen++;
    clearTimeout(timer);
  });

  const many = $derived(machines.length > 1);
  const all = $derived(machines.flatMap((m) => scans[m.id]?.repos ?? []));
  const counts = $derived(gitCounts(all));
  const scanning = $derived(machines.some((m) => scans[m.id]?.scanning));
  const going = $derived(machines.reduce((n, m) => n + (scans[m.id]?.jobs.filter((j) => j.phase !== "failed").length ?? 0), 0));
  const CHIPS: [GitFilter, string][] = [["remote", "Remote-Branches"], ["local", "Lokal"], ["stash", "Stashes"], ["git", ".git"], ["actions", "Actions"], ["prs", "Alte PRs"]];

  const isOpen = (server: string, root: string, n: number) => toggled[`${server}|${root}`] ?? (filter !== "all" || n > 0);

  async function act(server: string, fn: () => Promise<unknown>) {
    try {
      await fn();
    } catch (e) {
      showError(e);
    }
    await load(server);
    schedule();
  }
  /** the dialog closes at once; the server checks, queues, and the rows show the jobs */
  function run(req: { kind: Kind; name?: string; names?: string[]; ids?: number[]; force?: boolean }) {
    if (!ask) return;
    const { server, a } = ask;
    ask = null;
    const repo = a.repo.root;
    void act(server, async () => {
      if (req.names) {
        const r = await bulkGit(server, { repo, kind: req.kind, names: req.names, force: req.force });
        if (r.refused.length === 1 && req.names.length === 1) throw new Error(r.refused[0]?.why);
      } else await deleteGit(server, { repo, kind: req.kind, name: req.name, ids: req.ids, force: req.force });
    });
  }
</script>

<div class="bar">
  <div class="sub">
    {#if all.length}
      {t("{n} Repos", { n: all.length })}
      {#if counts.tidy}{" · "}<span class="green">{t("{n} aufräumbar", { n: counts.tidy })}</span>{/if}
      · {t("nichts geht von selbst – jede Löschung läuft nach Bestätigung im Hintergrund")}
    {:else}&nbsp;{/if}
  </div>
  <button class="btn ghost" onclick={() => Promise.all(machines.map((m) => load(m.id, true))).then(schedule)} disabled={scanning}>
    <Icon name="reload" size={15} spin={scanning} />{t("Neu prüfen")}</button>
  {#if going}<span class="running"><Icon name="loader" size={13} spin />{t("{n} laufen …", { n: going })}</span>{/if}
</div>

{#if all.length}
  <div class="chips" role="radiogroup" aria-label={t("Filter")}>
    <button class="chip" class:on={filter === "all"} role="radio" aria-checked={filter === "all"} onclick={() => (filter = "all")}>{t("Alle")}</button>
    <button class="chip" class:on={filter === "tidy"} role="radio" aria-checked={filter === "tidy"} onclick={() => (filter = "tidy")}>
      <Icon name="check" size={12} />{t("Aufräumbar")}<span class="n" class:green={counts.tidy > 0}>{counts.tidy}</span></button>
    <span class="sep"></span>
    {#each CHIPS as [k, label] (k)}
      <button class="chip" class:on={filter === k} role="radio" aria-checked={filter === k} onclick={() => (filter = k)}>{t(label)}<span class="n">{counts[k]}</span></button>
    {/each}
  </div>
{/if}

{#each machines as m, mi (m.id)}
  {@const scan = scans[m.id]}
  {@const err = errors[m.id]}
  {@const repos = scan ? sortRepos(scan.repos) : []}
  {@const shown = filter === "all" && !showQuiet ? repos.filter(interesting) : repos.filter((r) => filter !== "tidy" || repoTidy(r).total > 0 || interesting(r))}
  {#if many || scan?.scanning}
    <div class="mhead" class:first={mi === 0}>
      {#if many}<span class="mtitle">{m.label}</span>{/if}<span class="grow"></span>
      {#if scan?.scanning}<span class="scan">{scan.scanning.total
        ? t("prüft {repo} … {done} von {total}", { repo: scan.scanning.repo ?? "", done: scan.scanning.done, total: scan.scanning.total })
        : t("prüft …")}</span>{/if}
    </div>
  {/if}
  {#if err && !scan}
    <div class="card note warn"><Icon name="alert" size={15} /><span class="grow">{err === "not_allowed" ? t("Hollr auf diesem Rechner ist zu alt für „Aufräumen“.") : err}</span>
      {#if err === "not_allowed"}<button class="btn secondary" onclick={() => go({ view: "tools", server: m.id })}>{t("Hollr aktualisieren …")}</button>{/if}</div>
  {:else if !scan || (scan.at === null && !scan.repos.length)}
    <div class="group">{#each [0, 1, 2, 3] as i (i)}<div class="skrow"><div class="skeleton" style="width: 26px; height: 26px"></div><div class="skeleton" style="flex: 1; height: 14px; max-width: {35 + i * 12}%"></div></div>{/each}</div>
  {:else if !repos.length}
    <div class="empty">{t("Keine Git-Repos auf diesem Rechner gefunden.")}</div>
  {:else}
    {#each shown as r (r.root)}
      {@const key = `${m.id}|${r.root}`}
      <RepoSection repo={r} {filter} open={isOpen(m.id, r.root, repoTidy(r).total)}
        onToggle={() => (toggled[key] = !isOpen(m.id, r.root, repoTidy(r).total))}
        onAsk={(a) => (ask = { server: m.id, a })}
        onRetry={(kind, name) => act(m.id, () => retryGit(m.id, r.root, kind, name))}
        onDismiss={(kind, name) => act(m.id, () => dismissGit(m.id, r.root, kind, name))} />
    {/each}
    {#if filter === "all" && shown.length < repos.length}
      <button class="quiet" onclick={() => (showQuiet = true)}>{t("+ {n} Repos ohne Auffälliges", { n: repos.length - shown.length })}</button>
    {/if}
  {/if}
{/each}

{#if ask}
  <GitDialog ask={ask.a} server={ask.server} where={many ? machines.find((x) => x.id === ask?.server)?.label : undefined}
    onClose={() => (ask = null)} onDo={run} />
{/if}

<style>
  .bar { display: flex; align-items: center; gap: 8px; }
  .sub { flex: 1; min-width: 0; font-size: 13px; color: var(--muted); }
  .green { color: var(--green); }
  .grow { flex: 1; }
  .running { display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 12px; border-radius: var(--r-md, 8px); font-size: 13px; font-weight: 550; white-space: nowrap;
    color: var(--purple); background: color-mix(in srgb, var(--purple) 12%, transparent); }
  .chips { display: flex; align-items: center; gap: 6px; margin-top: 14px; flex-wrap: wrap; }
  .sep { width: 1px; height: 18px; background: var(--border-strong); margin: 0 2px; }
  .chip { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 11px; border-radius: 99px;
    font-size: 12.5px; font-weight: 500; white-space: nowrap; background: var(--raised); color: var(--muted); box-shadow: inset 0 0 0 1px var(--border); }
  .chip:hover { color: var(--fg); }
  .chip.on { background: var(--accent-soft); color: var(--fg); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 45%, transparent); }
  .chip:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .chip .n { font: 11px var(--mono); color: var(--dim); }
  .chip .n.green { color: var(--green); }
  .mhead { display: flex; align-items: baseline; gap: 9px; margin: 22px 2px 0; }
  .mtitle { font-size: 15px; font-weight: 600; }
  .scan { font-size: 12px; color: var(--purple); }
  .group { display: grid; grid-template-columns: minmax(0, 1fr); margin-top: 16px; background: var(--card); border-radius: var(--r-lg, 16px); box-shadow: var(--shadow-card); overflow: hidden; }
  .group > :global(* + *) { box-shadow: inset 0 1px 0 var(--border); }
  .skrow { display: flex; align-items: center; gap: 14px; height: 50px; padding: 0 14px; }
  .empty { margin-top: 16px; padding: 14px; border-radius: var(--r-row); color: var(--muted); font-size: 13px; box-shadow: inset 0 0 0 1px var(--border); }
  .note.warn { display: flex; align-items: center; gap: 8px; margin-top: 16px; color: var(--orange); }
  .quiet { all: unset; cursor: pointer; display: block; margin: 18px 2px 0; font-size: 12.5px; color: var(--muted); }
  .quiet:hover { color: var(--fg); }
  .quiet:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 4px; }
</style>
