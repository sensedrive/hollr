<script lang="ts">
  // One repo in the Git tab: its head (name, GitHub slug, what is aufräumbar; click folds it), then what keeps the
  // project tidy – remote branches on origin (aufräumbar first, the rest folded with why they stay), local branches,
  // stashes, .git, GitHub Actions storage, open PRs nobody touched for two weeks (links only). Every delete goes
  // through `onAsk` (one confirmation, a second where something would be lost); jobs and failures show on the rows.
  import { openUrl } from "@tauri-apps/plugin-opener";
  import Icon from "$lib/components/git/Icon.svelte";
  import { t } from "$lib/i18n";
  import { bytes } from "$lib/serverapi";
  import { spaceHue } from "$lib/shellLabels";
  import { elapsed, relTime } from "$lib/views/dashboard/util";
  import { type Ask, type GitFilter, type GitRepo, type Kind, keepCounts, type KeepReason, type RemoteBranch, repoSections, repoTidy, tidyWhy, whyOf } from "./gitclean";
  import GitRow from "./GitRow.svelte";

  let { repo, filter, open, onToggle, onAsk, onRetry, onDismiss }: {
    repo: GitRepo;
    filter: GitFilter;
    open: boolean;
    onToggle: () => void;
    onAsk: (a: Ask) => void;
    onRetry: (kind: Kind, name?: string) => void;
    onDismiss: (kind: Kind, name?: string) => void;
  } = $props();

  /** aufräumbare remote branches shown before „+ N weitere“ */
  const FOLD = 8;
  let allTidy = $state(false);
  let showKeep = $state(false);

  const s = $derived(repoSections(repo, filter));
  const tidy = $derived(repoTidy(repo));
  const remoteShown = $derived(allTidy || s.remoteTidy.length <= FOLD + 1 ? s.remoteTidy : s.remoteTidy.slice(0, FOLD));
  const keep = $derived(keepCounts(s.remoteKeep));
  const home = (p: string) => p.replace(/^\/(Users|home)\/[^/]+/, "~");
  const link = (url?: string) => url && void openUrl(url).catch(() => window.open(url, "_blank"));
  const ghUrl = $derived(repo.slug ? `https://github.com/${repo.slug}` : undefined);

  const KEEP: Record<KeepReason, string> = {
    protected: "{n} geschützt",
    open: "{n} mit offenem PR",
    checkedOut: "{n} hier ausgecheckt",
    young: "{n} mit Commits von heute",
    unmerged: "{n} nicht gemergt ohne PR",
    newCommits: "{n} mit neuen Commits nach dem PR",
  };
  const prPill = (b: RemoteBranch) =>
    !b.pr ? "" : b.pr.state === "merged" ? t("PR #{n} gemergt", { n: b.pr.n }) : b.pr.state === "closed" ? t("PR #{n} geschlossen", { n: b.pr.n }) : t("PR #{n} offen", { n: b.pr.n });
  const artJob = $derived(repo.actions?.jobs.artifacts);
  const cacheJob = $derived(repo.actions?.jobs.caches);
  const artTidy = $derived(repo.actions?.artifacts.filter((a) => a.tidy) ?? []);
  const cacheTidy = $derived(repo.actions?.caches.filter((c) => c.tidy) ?? []);
  const artBytes = $derived((repo.actions?.artifacts ?? []).reduce((n, a) => n + a.size, 0));
  const cacheBytes = $derived((repo.actions?.caches ?? []).reduce((n, c) => n + c.size, 0));
  const nothing = $derived(
    !s.remote.length && !s.local.length && !s.stashes.length && !s.objects && !s.actions && !s.stalePrs.length,
  );
</script>

<button class="rhead" onclick={onToggle} aria-expanded={open}>
  <i class="hue" style:background={spaceHue(repo.name)}></i>
  <span class="rname">{repo.name}</span>
  {#if repo.slug}<span class="rpath mono">{repo.slug}</span>{:else}<span class="rpath mono">{home(repo.root)}</span>{/if}
  <Icon name={open ? "chevron-up" : "expand"} size={12} />
  <span class="grow"></span>
  <span class="rmeta">
    {#if tidy.total}<span class="green">{t("{n} aufräumbar", { n: tidy.total })}</span> · {/if}
    {t("{n} Remote-Branches", { n: repo.remote.length })}{#if repo.objects}{" · "}{bytes(repo.objects.size)} .git{/if}
  </span>
</button>

{#if open}
  {#if repo.fetchError || repo.ghError}
    <div class="warn">
      <Icon name="alert" size={14} />
      <span>{#if repo.fetchError}{t("git fetch ging nicht – die Remote-Branches sind vom letzten Mal:")} <span class="mono">{repo.fetchError}</span>{/if}
        {#if repo.ghError}{repo.fetchError ? " · " : ""}{t(repo.ghError)}{/if}</span>
    </div>
  {/if}

  {#if nothing}
    <div class="empty">{filter === "tidy" ? t("Nichts aufzuräumen.") : t("Nichts in dieser Auswahl.")}</div>
  {/if}

  {#if s.remote.length}
    <div class="shead">
      <Icon name="up" size={14} /><span class="stitle">{t("Remote-Branches auf origin")}</span><span class="grow"></span>
      <span class="smeta">{t("{n} auf origin", { n: repo.remote.length })}{#if tidy.remote.length}{" · "}<span class="green">{t("{n} aufräumbar", { n: tidy.remote.length })}</span>{/if}
        {#if !repo.fetchError}<span class="dim"> · {t("geholt {when}", { when: relTime(repo.at) })}</span>{/if}</span>
      {#if tidy.remote.length}
        <button class="btn small secondary" onclick={() => onAsk({ kind: "remote", repo, branches: tidy.remote })}>
          <Icon name="trash" size={13} />{t("{n} auf GitHub löschen …", { n: tidy.remote.length })}</button>
      {/if}
    </div>
    <div class="group">
      {#each remoteShown as b (b.name)}{@render remote(b)}{/each}
      {#if remoteShown.length < s.remoteTidy.length}
        <button class="fold" onclick={() => (allTidy = true)}><Icon name="expand" size={12} />{t("+ {n} weitere aufräumbare", { n: s.remoteTidy.length - remoteShown.length })}
          <span class="dim">· {t("PR gemergt oder geschlossen, oder in main enthalten")}</span></button>
      {/if}
      {#if s.remoteKeep.length}
        {#if showKeep || s.remoteKeep.length <= 2}
          {#each s.remoteKeep as b (b.name)}{@render remote(b)}{/each}
        {:else}
          <button class="fold" onclick={() => (showKeep = true)}><Icon name="expand" size={12} />{t("+ {n}, die bleiben", { n: s.remoteKeep.length })}
            <span class="dim">· {keep.map(([k, n]) => t(KEEP[k], { n })).join(", ")}</span></button>
        {/if}
      {/if}
    </div>
  {/if}

  {#if s.local.length}
    <div class="shead">
      <Icon name="branch" size={14} /><span class="stitle">{t("Lokale Branches")}</span><span class="grow"></span>
      <span class="smeta">{repo.local.length}{#if tidy.local.length}{" · "}<span class="green">{t("{n} aufräumbar", { n: tidy.local.length })}</span>{/if}</span>
      {#if tidy.local.length > 1}
        <button class="btn small secondary" onclick={() => onAsk({ kind: "local", repo, branches: tidy.local })}>
          <Icon name="trash" size={13} />{t("{n} löschen …", { n: tidy.local.length })}</button>
      {/if}
    </div>
    <div class="group">
      {#each s.local as b (b.name)}
        <GitRow name={b.name} tone={b.tidy ? "green" : "dim"} job={b.job} onRetry={() => onRetry("local", b.name)} onDismiss={() => onDismiss("local", b.name)}
          right={relTime(b.date)}>
          {#snippet pills()}
            {#if b.protected}<span class="pill">{t("geschützt")}</span>{/if}
            {#if b.merged && !b.protected}<span class="pill green">{t("gemergt")}</span>{/if}
            {#if b.gone}<span class="pill">{t("Upstream weg")}</span>{/if}
            {#if b.checkedOut}<span class="pill live"><i></i>{t("ausgecheckt")}</span>{/if}
          {/snippet}
          {#snippet meta()}
            {#if b.checkedOut}<span class="mono">{home(b.checkedOut)}</span>
            {:else if b.upstream}<span class="mono">{b.upstream}</span>{:else}<span>{t("kein Upstream")}</span>{/if}
            <span class="subject">{b.subject}</span>
          {/snippet}
          {#snippet actions()}
            {#if !b.protected && !b.checkedOut}
              <button class="btn small {b.tidy ? 'secondary' : 'ghost'}" onclick={() => onAsk({ kind: "local", repo, branches: [b] })}>
                <Icon name="trash" size={13} />{b.tidy ? t("Löschen …") : t("Trotzdem löschen …")}</button>
            {/if}
          {/snippet}
        </GitRow>
      {/each}
    </div>
  {/if}

  {#if s.stashes.length}
    <div class="shead">
      <Icon name="layers" size={14} /><span class="stitle">{t("Stashes")}</span><span class="grow"></span>
      <span class="smeta">{repo.stashes.length}{#if tidy.stashes.length}{" · "}<span class="green">{t("{n} älter als 30 Tage", { n: tidy.stashes.length })}</span>{/if}</span>
    </div>
    <div class="group">
      {#each s.stashes as st (st.sha)}
        <GitRow name={st.ref} icon="layers" tone={st.tidy ? "orange" : "dim"} job={st.job} running="wird verworfen …" right={relTime(st.date)}
          onRetry={() => onRetry("stash", st.sha)} onDismiss={() => onDismiss("stash", st.sha)}>
          {#snippet meta()}<span class="subject">{st.message}</span>{#if st.branch}<span class="mono">{st.branch}</span>{/if}{/snippet}
          {#snippet actions()}
            <button class="btn small ghost" onclick={() => onAsk({ kind: "stash", repo, stash: st })}><Icon name="trash" size={13} />{t("Verwerfen …")}</button>
          {/snippet}
        </GitRow>
      {/each}
    </div>
  {/if}

  {#if s.objects}
    {@const o = s.objects}
    <div class="shead"><Icon name="drive" size={14} /><span class="stitle">.git</span><span class="grow"></span><span class="smeta mono">count-objects</span></div>
    <div class="group">
      <GitRow name={bytes(o.size)} icon="drive" tone={o.tidy ? "green" : "dim"} job={o.job} running="wird komprimiert …"
        onRetry={() => onRetry("gc")} onDismiss={() => onDismiss("gc")}>
        {#snippet pills()}{#if o.tidy}<span class="pill green">{t("lohnt sich")}</span>{/if}{/snippet}
        {#snippet meta()}
          <span>{t("{packs} Packs, {loose} lose Objekte ({size})", { packs: o.packs, loose: o.loose, size: bytes(o.looseSize) })}</span>
          {#if o.garbageSize}<span>{t("{size} Müll", { size: bytes(o.garbageSize) })}</span>{/if}
          {#if repo.gc}<span class="green">{t("zuletzt komprimiert: {before} → {after}", { before: bytes(repo.gc.before), after: bytes(repo.gc.after) })}</span>
            <span>{relTime(repo.gc.at)}</span>
          {:else if !o.tidy}<span>{t("nichts zu holen – git hält es schon klein")}</span>{/if}
        {/snippet}
        {#snippet actions()}
          <button class="btn small {o.tidy ? 'secondary' : 'ghost'}" onclick={() => onAsk({ kind: "gc", repo })}><Icon name="drive" size={13} />{t("Komprimieren …")}</button>
        {/snippet}
      </GitRow>
    </div>
  {/if}

  {#if s.actions}
    {@const a = s.actions}
    <div class="shead">
      <Icon name="play" size={14} /><span class="stitle">{t("GitHub Actions")}</span><span class="grow"></span>
      <span class="smeta"><b class="mono">{bytes(artBytes + cacheBytes)}</b> {t("vom Speicherkontingent")}
        {#if tidy.artifactBytes + tidy.cacheBytes}{" · "}<span class="green">{t("{size} aufräumbar", { size: bytes(tidy.artifactBytes + tidy.cacheBytes) })}</span>{/if}</span>
    </div>
    <div class="group">
      {#if (a.artifacts.length && (filter !== "tidy" || artTidy.length)) || artJob}
      <GitRow name={t("Artifacts")} mono={false} icon="download" tone={artTidy.length ? "blue" : "dim"} job={artJob}
        running={artJob ? t("{done} von {total} gelöscht …", { done: artJob.done, total: artJob.total }) : ""}
        onRetry={() => onRetry("artifacts")} onDismiss={() => onDismiss("artifacts")}>
        {#snippet pills()}
          <span class="pill">{bytes(artBytes)}</span>
          {#if tidy.artifacts.length}<span class="pill green">{t("{n} älter als 7 Tage oder erledigt", { n: tidy.artifacts.length })}</span>{/if}
        {/snippet}
        {#snippet meta()}
          <span>{t("{n} Stück", { n: a.artifacts.length })}</span>
          {#if a.expired}<span>{t("{n} abgelaufen (schon frei)", { n: a.expired })}</span>{/if}
          {#if artJob && artJob.phase !== "failed"}<span>{t("seit {since}", { since: elapsed(artJob.startedAt) })}</span>{/if}
        {/snippet}
        {#snippet actions()}
          {#if tidy.artifacts.length}
            <button class="btn small secondary" onclick={() => onAsk({ kind: "artifacts", repo, items: tidy.artifacts })}>
              <Icon name="trash" size={13} />{t("{n} alte löschen …", { n: tidy.artifacts.length })}</button>
          {/if}
        {/snippet}
      </GitRow>
      {/if}
      {#if (a.caches.length && (filter !== "tidy" || cacheTidy.length)) || cacheJob}
      <GitRow name={t("Caches")} mono={false} icon="layers" tone={cacheTidy.length ? "blue" : "dim"} job={cacheJob}
        running={cacheJob ? t("{done} von {total} gelöscht …", { done: cacheJob.done, total: cacheJob.total }) : ""}
        onRetry={() => onRetry("caches")} onDismiss={() => onDismiss("caches")}>
        {#snippet pills()}
          <span class="pill">{bytes(cacheBytes)}</span>
          {#if tidy.caches.length}<span class="pill green">{t("{n} unbenutzt oder von geschlossenen PRs", { n: tidy.caches.length })}</span>
          {:else if a.caches.length}<span class="pill">{t("alle in Benutzung")}</span>{/if}
        {/snippet}
        {#snippet meta()}
          <span>{a.caches.length ? t("{n} Stück", { n: a.caches.length }) : t("keine")}</span>
          {#if a.caches.length}<span>{t("GitHub verdrängt selbst ab 10 GB")}</span>{/if}
        {/snippet}
        {#snippet actions()}
          {#if tidy.caches.length}
            <button class="btn small secondary" onclick={() => onAsk({ kind: "caches", repo, items: tidy.caches })}>
              <Icon name="trash" size={13} />{t("{n} löschen …", { n: tidy.caches.length })}</button>
          {/if}
        {/snippet}
      </GitRow>
      {/if}
    </div>
  {/if}

  {#if s.stalePrs.length}
    <div class="shead"><Icon name="clock" size={14} /><span class="stitle">{t("Offene PRs ohne Aktivität seit 14 Tagen")}</span><span class="grow"></span>
      <span class="smeta">{t("nur zur Info")}</span></div>
    <div class="group">
      {#each s.stalePrs as p (p.n)}
        <GitRow name={`#${p.n}`} icon="pr" tone="purple" right={t("seit {when} still", { when: relTime(p.updated) })}>
          {#snippet pills()}{#if p.draft}<span class="pill">{t("Entwurf")}</span>{/if}{/snippet}
          {#snippet meta()}<span class="subject">{p.title}</span>{#if p.author}<span>{p.author}</span>{/if}<span class="mono">{p.branch}</span>{/snippet}
          {#snippet actions()}
            {#if p.url}<button class="btn small ghost" onclick={() => link(p.url)}><Icon name="external" size={13} />{t("Auf GitHub öffnen")}</button>{/if}
          {/snippet}
        </GitRow>
      {/each}
    </div>
  {/if}

  {#if ghUrl && filter === "all" && !repo.remote.length && !repo.actions}
    <button class="btn small ghost gh" onclick={() => link(ghUrl)}><Icon name="external" size={13} />{repo.slug}</button>
  {/if}
{/if}

{#snippet remote(b: RemoteBranch)}
  <GitRow name={b.name} tone={b.tidy ? "green" : "dim"} job={b.job} onRetry={() => onRetry("remote", b.name)} onDismiss={() => onDismiss("remote", b.name)}
    right={relTime(b.date)}>
    {#snippet pills()}
      {#if b.protected}<span class="pill">{t("geschützt")}</span>{/if}
      {#if b.pr}
        <button class="pill link {b.pr.state}" onclick={() => link(b.pr?.url)} title={t("PR auf GitHub öffnen")}>{prPill(b)}</button>
      {:else if b.merged && !b.protected}<span class="pill green">{t("in main enthalten")}</span>{/if}
      {#if !b.tidy && !b.protected && !b.job && !(b.pr?.state === "open")}<span class="pill warn">{t(...whyOf(b))}</span>{/if}
    {/snippet}
    {#snippet meta()}<span>{b.author}</span><span class="subject">{b.subject}</span>{/snippet}
    {#snippet actions()}
      {#if !b.protected}
        <button class="btn small {b.tidy ? 'secondary' : 'ghost'}" title={b.tidy ? t(tidyWhy(b), { n: b.pr?.n ?? "" }) : t(...whyOf(b))}
          onclick={() => onAsk({ kind: "remote", repo, branches: [b] })}>
          <Icon name="trash" size={13} />{b.tidy ? t("Auf GitHub löschen") : t("Trotzdem löschen …")}</button>
      {/if}
    {/snippet}
  </GitRow>
{/snippet}

<style>
  .rhead { all: unset; cursor: pointer; display: flex; align-items: center; gap: 9px; margin: 22px 2px 4px; width: calc(100% - 4px); box-sizing: border-box; color: var(--dim); }
  .rhead:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 6px; }
  .hue { width: 3px; height: 15px; border-radius: 2px; flex: none; }
  .rname { font-size: 15px; font-weight: 600; color: var(--fg); }
  .rpath { font-size: 11.5px; color: var(--dim); }
  .rmeta { font-size: 12px; color: var(--muted); white-space: nowrap; }
  .grow { flex: 1; }
  .green { color: var(--green); }
  .dim { color: var(--dim); }
  .warn { display: flex; align-items: flex-start; gap: 8px; margin: 8px 2px 0; font-size: 12px; color: var(--orange); }
  .warn .mono { font-size: 11.5px; }
  .empty { margin-top: 8px; padding: 12px 14px; border-radius: var(--r-row); color: var(--muted); font-size: 13px; box-shadow: inset 0 0 0 1px var(--border); }
  .shead { display: flex; align-items: center; gap: 8px; margin: 14px 2px 7px; color: var(--dim); }
  .stitle { font-size: 13px; font-weight: 600; color: var(--muted); }
  .smeta { font-size: 12px; color: var(--muted); white-space: nowrap; }
  .smeta b { color: var(--fg); font-weight: 600; }
  .group { display: grid; grid-template-columns: minmax(0, 1fr); background: var(--card); border-radius: var(--r-lg, 16px); box-shadow: var(--shadow-card); overflow: hidden; }
  .group > :global(* + *) { box-shadow: inset 0 1px 0 var(--border); }
  .fold { all: unset; cursor: pointer; display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 14px 0 52px; font-size: 12.5px; color: var(--muted);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .fold:hover { color: var(--fg); background: var(--raised); }
  .fold:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .pill { display: inline-flex; align-items: center; gap: 4px; height: 18px; padding: 0 7px; border-radius: 99px; font-size: 11px; font-weight: 550; white-space: nowrap; flex: none;
    color: var(--muted); background: color-mix(in srgb, var(--dim) 16%, transparent); }
  .pill.green, .pill.merged { color: var(--green); background: color-mix(in srgb, var(--green) 15%, transparent); }
  .pill.open { color: var(--purple); background: color-mix(in srgb, var(--purple) 15%, transparent); }
  .pill.warn { color: var(--orange); background: color-mix(in srgb, var(--orange) 15%, transparent); }
  .pill.live { color: var(--green); background: color-mix(in srgb, var(--green) 12%, transparent); }
  .pill.live i { width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
  .pill.link { all: unset; cursor: pointer; display: inline-flex; align-items: center; height: 18px; padding: 0 7px; border-radius: 99px; font-size: 11px; font-weight: 550; white-space: nowrap; flex: none;
    color: var(--muted); background: color-mix(in srgb, var(--dim) 16%, transparent); }
  .pill.link.merged { color: var(--green); background: color-mix(in srgb, var(--green) 15%, transparent); }
  .pill.link.open { color: var(--purple); background: color-mix(in srgb, var(--purple) 15%, transparent); }
  .pill.link:hover { text-decoration: underline; }
  .gh { margin-top: 8px; }
</style>
