<script lang="ts">
  // „Worktrees & Speicher“: every git worktree on a machine, whichever tool made it (herdr, Sandcastle, orca, buzz,
  // Codex, by hand …), with what it takes on disk – the volume's free space and the worktrees' share on top, then the
  // worktrees by repo, the biggest first. Follows the machine switcher (machineScope): one machine shows its list, „Alle“
  // one section per machine with its repos folded. Filter: Alle · Aufräumbar (nothing would be lost) · one tool.
  // The server scans in the background (sizes come last); while it does, the page asks every 2 s, else every minute.
  // Nothing goes by itself: „Entfernen“ and „Aufräumbare entfernen“ confirm first and list what goes (and what is lost).
  // „Build-Ordner …“ on a row and „Build-Ordner ruhiger Worktrees …“ remove only node_modules & Co. (artifacts.ts): the
  // checkouts stay. Every removal is a background job its row shows.
  import { onDestroy, untrack } from "svelte";
  import Icon from "$lib/components/git/Icon.svelte";
  import { t } from "$lib/i18n";
  import { machineFilter } from "$lib/machineScope.svelte";
  import { bytes, errText } from "$lib/serverapi";
  import { showError } from "$lib/shared.svelte";
  import { machineLabels, spaceHue } from "$lib/shellLabels";
  import { app, go, lastTabRoute, refresh, refreshSpaces } from "$lib/store.svelte";
  import { ordered } from "$lib/tabOrder";
  import { serverOrder } from "$lib/tabOrders.svelte";
  import { space } from "$lib/views/spaces/spaces";
  import ArtifactsDialog from "./worktrees/ArtifactsDialog.svelte";
  import BulkDialog from "./worktrees/BulkDialog.svelte";
  import DiskCard from "./worktrees/DiskCard.svelte";
  import MainRow from "./worktrees/MainRow.svelte";
  import QuietDialog from "./worktrees/QuietDialog.svelte";
  import RemoveDialog from "./worktrees/RemoveDialog.svelte";
  import WorktreeRow from "./worktrees/WorktreeRow.svelte";
  import {
    type BulkItem, dismissArtifacts, dismissRemoval, filterCounts, groupByRepo, pruneRepo, type QuietItem, quietWorktrees, removeArtifacts,
    removeArtifactsMany, removeMany, removeWorktree, type RepoGroup, retryArtifacts, retryRemoval, revealWorktree, scanWorktrees, TOOL_LABEL,
    totals, type Worktree, type WorktreeFilter, type WorktreeScan,
  } from "./worktrees/worktrees";

  /** inside the „Aufräumen“ page (Cleanup.svelte): no page of its own (padding, scrolling) and no title – the host has
   *  them; the summary line, the buttons and the disk card with the worktrees' share stay */
  let { embedded = false }: { embedded?: boolean } = $props();

  /** a repo shows this many worktrees, the rest behind „N weitere“ */
  const FOLD = 8;

  const only = $derived(machineFilter());
  const machines = $derived(ordered(app.servers, serverOrder.ids, (s) => s.id));
  const labels = $derived(new Map(machineLabels(machines.map((s) => s.label)).map((l, i) => [machines[i]!.id, l])));
  const shown = $derived(only ? machines.filter((s) => s.id === only) : machines);

  let scans = $state<Record<string, WorktreeScan>>({});
  let errors = $state<Record<string, string>>({});
  let filter = $state<WorktreeFilter>("all");
  let byAge = $state(false);
  /** `${server}|${repo}`: a folded repo opened (one machine: its rest, Alle: the repo itself) */
  let open = $state<Record<string, boolean>>({});
  let busy = $state<Record<string, boolean>>({});
  let removing = $state<{ server: string; w: Worktree } | null>(null);
  let bulk = $state<BulkItem[] | null>(null);
  /** „Build-Ordner …“ of one checkout */
  let cleaning = $state<{ server: string; root: string; title: string } | null>(null);
  let quiet = $state<(QuietItem & { server: string; machine?: string })[] | null>(null);
  /** `${server}|${path}` → when it was confirmed: removals the server is being asked to queue, shown as „wartet …“
   *  until its list has the job (the dialog closed at once) */
  let pending = $state<Record<string, number>>({});

  async function load(server: string, rescan = false) {
    try {
      scans[server] = await scanWorktrees(server, rescan);
      delete errors[server];
    } catch (e) {
      errors[server] = errText(e);
    }
  }
  /** an older Hollr on the server lacks the `worktrees` command and answers "not_allowed" */
  const errMsg = (code: string) => (code === "not_allowed" ? t("Hollr auf diesem Rechner ist zu alt für die Worktree-Übersicht.") : code);

  const scanning = $derived(shown.some((s) => scans[s.id]?.scanning));
  /** removals running in the background (queued or removing, the just confirmed ones included), with what they free */
  const active = $derived.by(() => {
    const keys = new Map<string, number>();
    for (const s of shown) {
      for (const j of scans[s.id]?.jobs ?? []) if (j.phase !== "failed") keys.set(`${s.id}|${j.path}`, j.size ?? 0);
      for (const w of scans[s.id]?.worktrees ?? []) if (pending[`${s.id}|${w.path}`]) keys.set(`${s.id}|${w.path}`, w.size ?? 0);
    }
    return { n: keys.size, size: [...keys.values()].reduce((a, b) => a + b, 0) };
  });
  /** build folders being removed (worktrees and main checkouts): the page asks every 2 s meanwhile */
  const artifactsGoing = $derived(shown.some((s) => {
    const sc = scans[s.id];
    const going = (j?: { phase: string }) => !!j && j.phase !== "failed";
    return !!sc && (sc.worktrees.some((w) => going(w.artifacts)) || sc.repos.some((r) => going(r.artifacts)));
  }));
  const jobOf = (server: string, w: Worktree): Worktree["job"] => {
    const at = pending[`${server}|${w.path}`];
    return w.job ?? (at ? { phase: "queued", startedAt: at } : undefined);
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let gen = 0;
  function schedule() {
    clearTimeout(timer);
    const g = gen;
    timer = setTimeout(async () => {
      await Promise.all(untrack(() => shown).map((s) => load(s.id)));
      if (g === gen) schedule();
    }, untrack(() => scanning || active.n > 0 || artifactsGoing) ? 2000 : 60_000);
  }
  $effect(() => {
    const ids = shown.map((s) => s.id);
    const g = ++gen;
    untrack(() => void Promise.all(ids.map((id) => load(id))).then(() => g === gen && schedule()));
  });
  onDestroy(() => {
    gen++;
    clearTimeout(timer);
  });

  async function rescan() {
    const g = ++gen;
    await Promise.all(shown.map((s) => load(s.id, true)));
    if (g === gen) schedule();
  }

  const lists = $derived(shown.map((s) => scans[s.id]?.worktrees ?? []));
  const counts = $derived(filterCounts(lists));
  const sum = $derived(totals(lists.flat()));
  const max = $derived(Math.max(1, ...lists.flat().map((w) => w.size ?? 0)));
  const one = $derived(only ? scans[only] : undefined);
  const mainOf = (s: WorktreeScan) => s.repos.reduce((n, r) => n + (r.size ?? 0), 0);
  /** the main checkouts' build/dependency folders (target, node_modules, …) */
  const buildOf = (s: WorktreeScan) => s.repos.reduce((n, r) => n + (r.heavy ?? []).reduce((m, h) => m + h.size, 0), 0);
  const tidyItems = $derived(shown.flatMap((s) => (scans[s.id]?.worktrees ?? []).filter((w) => w.tidy && !jobOf(s.id, w))
    .map((w): BulkItem => ({ server: s.id, ...(only ? {} : { machine: s.label }), w }))));

  /** the groups of a scan with the chosen order inside each repo */
  function groupsOf(scan: WorktreeScan): RepoGroup[] {
    const gs = groupByRepo(scan, filter);
    if (byAge) for (const g of gs) g.shown.sort((a, b) => (a.lastChange ?? 0) - (b.lastChange ?? 0));
    return gs;
  }

  /** „herdr, Sandcastle und von Hand“ */
  function list(items: string[]): string {
    return items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} ${t("und")} ${items[items.length - 1]}`;
  }

  async function openSpace(server: string, w: Worktree) {
    if (w.space) return go(lastTabRoute(server, w.space.id) ?? { view: "space", server, ws: w.space.id });
    busy[w.path] = true;
    try {
      // through a space of its repo: herdr files it as that repo's worktree; else a space of its own on the folder
      const r = await space(server, w.openVia
        ? { op: "open", ws: w.openVia, cwd: w.path }
        : { op: "create", cwd: w.path, label: (w.branch ?? w.path).split("/").pop() });
      await Promise.all([refreshSpaces(server), refresh(server)]);
      if (r.pane) go({ view: "agent", server, pane: r.pane });
      else if (r.ws) go({ view: "space", server, ws: r.ws });
    } catch (e) {
      showError(e);
    }
    busy[w.path] = false;
  }

  /** asks the server to remove in the background: the rows say „wartet …“ at once, the list then shows the job; a
   *  refusal (it changed since the dialog checked) is said right away */
  async function queue(server: string, paths: string[], send: () => Promise<unknown>) {
    const now = Date.now();
    for (const p of paths) pending[`${server}|${p}`] = now;
    try {
      await send();
    } catch (e) {
      showError(e);
    }
    await load(server);
    for (const p of paths) delete pending[`${server}|${p}`];
    // the list shows the jobs now: poll fast while they run
    schedule();
  }

  function prune(server: string, w: Worktree) {
    void queue(server, [w.path], () => pruneRepo(server, w.repo));
  }

  function confirmRemove(opts: { deleteBranch: boolean; force?: boolean }) {
    const r = removing;
    removing = null;
    if (r) void queue(r.server, [r.w.path], () => removeWorktree(r.server, r.w.path, opts));
  }

  function confirmBulk(deleteBranches: boolean) {
    const items = bulk ?? [];
    bulk = null;
    for (const server of new Set(items.map((i) => i.server))) {
      const paths = items.filter((i) => i.server === server).map((i) => i.w.path);
      void queue(server, paths, () => removeMany(server, paths, deleteBranches));
    }
  }

  /** a failed removal: again (the server checks again first) or off its row. A missing worktree's job is its repo's
   *  prune, filed under the repo's path. */
  async function settle(server: string, w: Worktree, op: typeof retryRemoval) {
    busy[w.path] = true;
    try {
      await op(server, w.missing ? w.repo : w.path);
    } catch (e) {
      showError(e);
    }
    await load(server);
    busy[w.path] = false;
    schedule();
  }

  const quietItems = $derived(shown.flatMap((s) => quietWorktrees(scans[s.id]?.worktrees ?? [], Date.now())
    .map((q) => ({ ...q, server: s.id, ...(only ? {} : { machine: s.label }) }))));

  /** the dialog closes at once (AGENTS.md); the server checks again and queues, the row shows the job */
  async function sendArtifacts(server: string, send: () => Promise<unknown>) {
    try {
      await send();
    } catch (e) {
      showError(e);
    }
    await load(server);
    schedule();
  }

  function confirmArtifacts(dirs: string[], force: boolean) {
    const c = cleaning;
    cleaning = null;
    if (c) void sendArtifacts(c.server, () => removeArtifacts(c.server, c.root, dirs, force));
  }

  function confirmQuiet() {
    const items = quiet ?? [];
    quiet = null;
    for (const server of new Set(items.map((i) => i.server))) {
      const mine = items.filter((i) => i.server === server).map((i) => ({ root: i.w.path, dirs: i.dirs.map((d) => d.path) }));
      void sendArtifacts(server, () => removeArtifactsMany(server, mine));
    }
  }

  const filters = $derived<[WorktreeFilter, string, number][]>([
    ["all", t("Alle"), counts.all],
    ["tidy", t("Aufräumbar"), counts.tidy],
    ...counts.tools.map(([tool, n]): [WorktreeFilter, string, number] => [tool, t(TOOL_LABEL[tool]), n]),
  ]);
</script>

{#snippet row(server: string, w: Worktree, finder: boolean)}
  <WorktreeRow {w} {max} {finder} busy={!!busy[w.path]} job={jobOf(server, w)} onOpen={() => openSpace(server, w)}
    onReveal={() => revealWorktree(server, w.path).catch(showError)} onRemove={() => (removing = { server, w })} onPrune={() => prune(server, w)}
    onRetry={() => settle(server, w, retryRemoval)} onDismiss={() => settle(server, w, dismissRemoval)}
    onArtifacts={() => (cleaning = { server, root: w.path, title: w.branch ?? w.path.split("/").pop() ?? w.path })}
    onArtifactsRetry={() => sendArtifacts(server, () => retryArtifacts(server, w.path))}
    onArtifactsDismiss={() => sendArtifacts(server, () => dismissArtifacts(server, w.path))} />
{/snippet}

{#snippet main(server: string, g: RepoGroup, finder: boolean)}
  <MainRow root={g.root} size={g.mainSize ?? 0} heavy={g.mainHeavy} {max} {finder} onReveal={() => revealWorktree(server, g.root).catch(showError)}
    job={g.mainArtifacts} onArtifacts={() => (cleaning = { server, root: g.root, title: g.name })}
    onRetry={() => sendArtifacts(server, () => retryArtifacts(server, g.root))} onDismiss={() => sendArtifacts(server, () => dismissArtifacts(server, g.root))} />
{/snippet}

{#snippet skeletonRows(n: number)}
  <div class="group">
    {#each Array(n) as _, i (i)}
      <div class="skrow"><div class="skeleton" style="width: 80px; height: 14px"></div><div class="skeleton" style="flex: 1; height: 14px; max-width: {40 + ((i * 17) % 40)}%"></div></div>
    {/each}
  </div>
{/snippet}

{#snippet errorCard(server: string)}
  <div class="card warn">
    <Icon name="alert" size={15} /><span class="grow">{errMsg(errors[server] ?? "")}</span>
    {#if errors[server] === "not_allowed"}
      <button class="btn secondary" onclick={() => go({ view: "tools", server })}>{t("Hollr aktualisieren …")}</button>
    {/if}
  </div>
{/snippet}

<div class:page={!embedded} class:wtpage={!embedded}>
  <div class="col">
    <header class="head">
      <div class="titles">
        {#if !embedded}<h1>{t("Worktrees")}</h1>{/if}
        <div class="sub">
          {#if only}
            {#if !one}
              <!-- an error shows once, in the card below -->
              {errors[only] ? "" : t("Suche Worktrees …")}
            {:else if filter === "tidy"}
              <span class="green">{t("{n} aufräumbar", { n: counts.tidy })}</span> · {t("gemergt oder PR geschlossen, nichts ungespeichert, alles gepusht, in keinem Space offen")}
            {:else}
              {t("{n} Worktrees in {r} Repos", { n: counts.all, r: new Set(one.worktrees.map((w) => w.repo)).size })}
              {#if one.scanning?.phase === "sizes"} · {t("die Liste steht, die Größen folgen")}
              {:else if counts.tools.length} · {t("von {tools}", { tools: list(counts.tools.map(([tool]) => t(TOOL_LABEL[tool]))) })}{/if}
            {/if}
          {:else}
            {t("{n} Rechner", { n: shown.length })} · <b>{bytes(sum.size)}</b> {t("in {n} Worktrees", { n: counts.all })}
            {#if sum.tidyCount} · <span class="green nw">{t("{n} aufräumbar ({size})", { n: sum.tidyCount, size: bytes(sum.tidy) })}</span>{/if}
          {/if}
        </div>
        {#if embedded && only && one}
          <!-- the host's card shows the disk: what only this page's DiskCard says goes here -->
          {@const p = one.scanning}
          {@const build = buildOf(one)}
          <div class="sub">
            {#if p}
              <span class="scan"><i class="spin"></i>
                {#if p.phase === "sizes"}{t("Größen werden berechnet … {done} von {total}", { done: p.done, total: p.total })}
                {:else if p.phase === "git"}{t("Worktrees werden geprüft … {done} von {total}", { done: p.done, total: p.total })}
                {:else}{t("Suche Worktrees …")}{/if}
              </span>
            {:else if mainOf(one)}
              {[t("Hauptordner {size}", { size: bytes(mainOf(one)) }), build ? `${t("davon Build-Ordner")} ${bytes(build)}` : ""].filter(Boolean).join(" · ")}
            {/if}
          </div>
        {/if}
      </div>
      <div class="tools">
        <button class="btn ghost" onclick={rescan} disabled={scanning}><Icon name="reload" size={15} spin={scanning} />{t("Neu prüfen")}</button>
        {#if active.n}
          <span class="running" title={t("Läuft im Hintergrund auf dem Server weiter – auch wenn du die App schließt.")}>
            <i class="spin"></i>{active.n === 1 ? t("1 wird entfernt …") : t("{n} werden entfernt …", { n: active.n })}
            {#if active.size}<span class="dim">· {t("{size} werden frei", { size: bytes(active.size) })}</span>{/if}
          </span>
        {/if}
        {#if quietItems.length && !scanning}
          <button class="btn secondary" title={t("node_modules & Co. von Worktrees, die seit 14 Tagen niemand angefasst hat – die Worktrees bleiben")}
            onclick={() => (quiet = quietItems)}><Icon name="drive" size={15} />{t("Build-Ordner ruhiger Worktrees …")}</button>
        {/if}
        {#if tidyItems.length && !scanning}
          <button class="btn secondary" onclick={() => (bulk = tidyItems)}><Icon name="trash" size={15} />{t("{n} Aufräumbare entfernen …", { n: tidyItems.length })}</button>
        {/if}
      </div>
    </header>

    {#if only && one && !embedded}
      <div class="diskwrap">
        <DiskCard disk={one.disk} worktrees={sum.size} tidy={sum.tidy} main={mainOf(one)} build={buildOf(one)} progress={one.scanning} at={one.at} />
      </div>
    {:else if only && !one && !errors[only] && !embedded}
      <div class="skeleton" style="height: 104px; border-radius: 16px; margin-top: 16px"></div>
    {/if}

    {#if counts.all}
      <div class="chips" role="radiogroup" aria-label={t("Filter")}>
        {#each filters as [f, label, n], i (f)}
          {#if i === 2}<span class="vsep"></span>{/if}
          <button class="chip" class:on={filter === f} role="radio" aria-checked={filter === f} onclick={() => (filter = f)}>
            {#if f === "tidy"}<Icon name="check" size={12} />{:else if f === "sandcastle"}<Icon name="castle" size={12} />{/if}
            {label}<span class="n" class:green={f === "tidy" && n > 0}>{n}</span>
          </button>
        {/each}
        <span class="grow"></span>
        <button class="sort" onclick={() => (byAge = !byAge)} title={t("Sortierung wechseln")}>
          {t("Nach")} <b>{byAge ? t("Alter") : t("Größe")}</b><Icon name="chevronD" size={12} />
        </button>
      </div>
    {/if}

    {#if only}
      {#if errors[only] && !one}
        {@render errorCard(only)}
      {:else if !one || (one.at === null && one.scanning)}
        <div class="rhead"><div class="skeleton" style="width: 160px; height: 16px"></div></div>
        {@render skeletonRows(6)}
      {:else}
        {@const gs = groupsOf(one)}
        {#each gs as g (g.root)}
          {@const k = `${only}|${g.root}`}
          {@const rows = open[k] || g.shown.length <= FOLD + 1 ? g.shown : g.shown.slice(0, FOLD)}
          {@const size = filter === "all" ? g.size : g.shown.reduce((n, w) => n + (w.size ?? 0), 0)}
          <div class="rhead">
            <i class="hue" style:background={g.root ? spaceHue(g.name) : "var(--dim)"}></i>
            <span class="rname">{g.root ? g.name : t("Ohne Repo")}</span>
            {#if g.root}<span class="rpath mono">{g.root.replace(/^\/(Users|home)\/[^/]+/, "~")}</span>{/if}
            <span class="grow"></span>
            <span class="rmeta">
              {#if filter === "all" && g.tidy}<span class="green">{t("{n} aufräumbar", { n: g.tidy })}</span> · {/if}
              {#if g.shown.length}
                {t("{n} Worktrees", { n: g.shown.length })} · {one.scanning?.phase === "sizes" ? `${t("bisher")} ` : ""}<b>{bytes(size)}</b>
              {:else}{t("keine Worktrees")}{/if}
            </span>
          </div>
          <div class="group">
            {#if filter === "all" && g.root && g.mainSize !== undefined}{@render main(only, g, one.finder)}{/if}
            {#each rows as w (w.path)}{@render row(only, w, one.finder)}{/each}
            {#if rows.length < g.shown.length}
              {@const rest = g.shown.slice(rows.length)}
              <button class="fold" onclick={() => (open[k] = true)}>
                <span class="fsize mono">{bytes(rest.reduce((n, w) => n + (w.size ?? 0), 0))}</span>
                <span class="grow">{filter === "tidy" ? t("{n} weitere aufräumbare", { n: rest.length }) : t("{n} weitere Worktrees", { n: rest.length })}</span>
                <Icon name="chevronD" size={14} />
              </button>
            {/if}
          </div>
        {:else}
          <div class="empty">{filter === "all" ? t("Keine Worktrees auf diesem Rechner.") : filter === "tidy" ? t("Nichts aufräumbar – alles ist in Arbeit, ungespeichert oder nicht gemergt.") : t("Keine Worktrees dieser Art.")}</div>
        {/each}
      {/if}
    {:else}
      {@const repoMax = Math.max(1, ...shown.flatMap((s) => (scans[s.id] ? groupByRepo(scans[s.id]!, "all").map((g) => g.size) : [])))}
      {#each shown as s, si (s.id)}
        {@const sc = scans[s.id]}
        <div class="mhead" class:first={si === 0}>
          <i class="mdot" class:bad={!!errors[s.id] || !!app.errors[s.id]}></i>
          <span class="mname">{s.label}</span><span class="mlabel mono">{labels.get(s.id)}</span>
          <span class="grow"></span>
          {#if sc?.scanning}<span class="mscan">{t("prüft …")}</span>{/if}
          {#if sc?.disk}
            {@const wt = totals(sc.worktrees).size}
            {@const low = sc.disk.free / sc.disk.total < 0.15}
            <span class="mmeta">{t("Worktrees")} <b>{bytes(wt)}</b> · <b class:orange={low}>{t("{size} frei", { size: bytes(sc.disk.free) })}</b> {t("von {size}", { size: bytes(sc.disk.total) })}</span>
            <span class="mbar">
              <i class="wt" style:width="{(100 * wt) / sc.disk.total}%"></i>
              <i class="main" style:width="{(100 * mainOf(sc)) / sc.disk.total}%"></i>
              <i class="rest" style:width="{(100 * Math.max(0, sc.disk.total - sc.disk.free - wt - mainOf(sc))) / sc.disk.total}%"></i>
            </span>
          {/if}
        </div>
        {#if errors[s.id] && !sc}
          {@render errorCard(s.id)}
        {:else if !sc || (sc.at === null && sc.scanning)}
          {@render skeletonRows(2)}
        {:else}
          {@const gs = groupsOf(sc)}
          {#if !gs.length}
            <div class="empty small">{sc.worktrees.length ? t("Keine passenden Worktrees.") : t("Keine Worktrees.")}</div>
          {:else}
            <div class="group">
              {#each gs as g (g.root)}
                {@const k = `${s.id}|${g.root}`}
                <button class="repo" aria-expanded={!!open[k]} onclick={() => (open[k] = !open[k])}>
                  <i class="hue" style:background={g.root ? spaceHue(g.name) : "var(--dim)"}></i>
                  <span class="rname">{g.root ? g.name : t("Ohne Repo")}</span>
                  <span class="rcount">{t("{n} Worktrees", { n: g.shown.length })}</span>
                  <span class="rbar"><i style:width="{Math.max(2, (100 * g.size) / repoMax)}%"></i></span>
                  <span class="rsize mono">{bytes(g.size)}</span>
                  <span class="rtidy">{#if g.tidy}<span class="green">{t("{n} aufräumbar", { n: g.tidy })}</span>{:else}<span class="dim">{t("nichts aufräumbar")}</span>{/if}</span>
                  <Icon name={open[k] ? "chevronD" : "chevronR"} size={14} />
                </button>
                {#if open[k]}
                  {#if filter === "all" && g.root && g.mainSize !== undefined}{@render main(s.id, g, sc.finder)}{/if}
                  {#each g.shown as w (w.path)}{@render row(s.id, w, sc.finder)}{/each}
                {/if}
              {/each}
            </div>
          {/if}
        {/if}
      {/each}
    {/if}
  </div>
</div>

{#if removing}
  {@const r = removing}
  <!-- closing reloads: a check may have found the list older than git (the server updated its cache) -->
  <RemoveDialog server={r.server} w={r.w} onClose={() => { removing = null; load(r.server); }} onConfirm={confirmRemove} />
{/if}
{#if cleaning}
  {@const c = cleaning}
  <ArtifactsDialog server={c.server} root={c.root} title={c.title} onClose={() => (cleaning = null)} onConfirm={confirmArtifacts} />
{/if}
{#if quiet}
  <QuietDialog items={quiet} onClose={() => (quiet = null)} onConfirm={confirmQuiet} />
{/if}
{#if bulk}
  <BulkDialog items={bulk} onClose={() => (bulk = null)} onConfirm={confirmBulk} />
{/if}

<style>
  .wtpage { padding: 12px 28px 40px; }
  .col { max-width: 920px; margin: 0 auto; }
  .head { display: flex; align-items: flex-end; gap: 10px; margin-bottom: 16px; }
  .titles { flex: 1; min-width: 0; }
  .head h1 { margin: 0; font-size: var(--text-display, 34px); line-height: 1.1; letter-spacing: -0.6px; font-weight: 650; }
  .sub { margin-top: 6px; font-size: 13px; color: var(--muted); }
  .sub :global(b) { color: var(--fg); font-weight: 600; }
  .tools { display: flex; align-items: center; gap: 8px; flex: none; }
  .green { color: var(--green); }
  .nw { white-space: nowrap; }
  .orange { color: var(--orange) !important; }
  .grow { flex: 1; }
  .warn { color: var(--orange); margin-top: 12px; display: flex; gap: 8px; align-items: center; }
  .empty { margin-top: 22px; padding: 14px; border-radius: var(--r-row); color: var(--muted); font-size: 13px; box-shadow: inset 0 0 0 1px var(--border); }
  .empty.small { margin-top: 0; }

  .chips { display: flex; align-items: center; gap: 6px; margin-top: 18px; flex-wrap: wrap; }
  .chip { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 11px; border-radius: 99px;
    font-size: 12.5px; font-weight: 500; white-space: nowrap; background: var(--raised); color: var(--muted); box-shadow: inset 0 0 0 1px var(--border); }
  .chip:hover { color: var(--fg); }
  .chip.on { background: var(--accent-soft); color: var(--fg); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 45%, transparent); }
  .chip:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .chip .n { font: 11px var(--mono); color: var(--dim); }
  .chip .n.green { color: var(--green); }
  .vsep { width: 1px; height: 18px; background: var(--border-strong); margin: 0 2px; }
  .sort { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 5px; font-size: 12.5px; color: var(--muted); }
  .sort b { color: var(--fg); font-weight: 550; }

  .group { display: grid; grid-template-columns: minmax(0, 1fr); background: var(--card); border-radius: var(--r-lg, 16px); box-shadow: var(--shadow-card); overflow: hidden; }
  .group > :global(* + *) { box-shadow: inset 0 1px 0 var(--border); }
  .skrow { display: flex; align-items: center; gap: 14px; height: 52px; padding: 0 14px; }

  .rhead { display: flex; align-items: center; gap: 9px; margin: 22px 2px 8px; min-width: 0; }
  .hue { width: 3px; height: 15px; border-radius: 2px; flex: none; }
  .rname { font-size: 15px; font-weight: 600; white-space: nowrap; }
  .rpath { font-size: 11.5px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .rmeta { font-size: 12px; color: var(--muted); white-space: nowrap; flex: none; }
  .rmeta b { color: var(--fg); font-weight: 600; }
  .fold { all: unset; cursor: pointer; display: flex; align-items: center; gap: 14px; height: 40px; padding: 0 12px 0 14px; font-size: 12.5px; color: var(--muted); }
  .fold:hover { background: var(--raised); color: var(--fg); }
  .fsize { width: 80px; text-align: right; font-size: 12px; flex: none; }

  .mhead { display: flex; align-items: center; gap: 10px; margin: 26px 2px 10px; }
  .mhead.first { margin-top: 22px; }
  .mdot { width: 7px; height: 7px; border-radius: 50%; background: var(--green); flex: none; }
  .mdot.bad { background: var(--red); }
  .mname { font-size: 15px; font-weight: 600; }
  .mlabel { font-size: 11px; color: var(--dim); }
  .mscan { font-size: 12px; color: var(--purple); }
  .mmeta { font-size: 12px; color: var(--muted); white-space: nowrap; }
  .mmeta b { color: var(--fg); font-weight: 600; }
  .mbar { display: flex; width: 180px; height: 6px; border-radius: 4px; overflow: hidden; background: var(--wash); flex: none; }
  .mbar i { display: block; height: 100%; flex: none; }
  .mbar .wt { background: var(--orange); }
  .mbar .main { background: var(--blue); }
  .mbar .rest { background: color-mix(in srgb, var(--dim) 55%, transparent); }
  .repo { all: unset; cursor: pointer; display: flex; align-items: center; gap: 12px; height: 44px; padding: 0 14px; color: var(--dim); }
  .repo:hover { background: var(--raised); }
  .repo:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .repo .rname { width: 190px; flex: 0 1 190px; min-width: 80px; font-size: 13.5px; font-weight: 550; color: var(--fg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .rcount { width: 92px; flex: none; font-size: 12px; color: var(--muted); white-space: nowrap; }
  /* the bar gives way first in a narrow window, so „n aufräumbar“ stays on one line inside the card */
  .rbar { display: block; width: 240px; height: 5px; border-radius: 4px; background: var(--wash); overflow: hidden; flex: 0 1 240px; min-width: 40px; }
  .rbar i { display: block; height: 100%; background: var(--orange); }
  .rsize { width: 70px; flex: none; text-align: right; font-size: 12.5px; font-weight: 600; color: var(--fg); }
  .rtidy { flex: 1 0 auto; text-align: right; font-size: 12px; white-space: nowrap; }
  .dim { color: var(--dim); }
  .running { display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 13px; border-radius: var(--r-md); white-space: nowrap;
    background: color-mix(in srgb, var(--purple) 12%, transparent); color: var(--purple); font-size: 13px; font-weight: 550; }
  .running .dim { font-weight: 500; }
  .scan { display: inline-flex; align-items: center; gap: 7px; color: var(--purple); }
  .scan .spin { width: 10px; height: 10px; }
  .spin { width: 12px; height: 12px; border-radius: 50%; box-sizing: border-box; border: 2px solid color-mix(in srgb, currentColor 25%, transparent);
    border-top-color: currentColor; animation: spin 0.8s linear infinite; flex: none; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
