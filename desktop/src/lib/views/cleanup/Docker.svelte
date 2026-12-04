<script lang="ts">
  // „Aufräumen“ › Docker: per machine what Docker holds – the stacks (compose projects, lul-workr's per-PR test
  // servers with their PR and RAM), the build cache, images, volumes, containers – biggest first. Filter: Alle ·
  // Aufräumbar · one kind. Nothing goes by itself: „Entfernen …“, „Leeren …“, „Abbauen …“ and „N Aufräumbare entfernen …“
  // confirm first and list exactly what goes; then each runs as a job on the server and its row says so. What a
  // container uses can't be removed (the row says why). Docker not installed or not running: the machine says so.
  import Icon from "$lib/components/git/Icon.svelte";
  import { t } from "$lib/i18n";
  import { bytes } from "$lib/serverapi";
  import { showError } from "$lib/shared.svelte";
  import { go } from "$lib/store.svelte";
  import { relTime } from "$lib/views/dashboard/util";
  import {
    containerKey, type DockerFilter, type DockerItem, type DockerScan, type DockerStack, dismissDocker, dockerCounts, dockerSections,
    imageKey, removeDocker, retryDocker, runningJobs, stackKey, tidyItems, volumeKey, whyContainer, whyImage, whyStack, whyVolume,
  } from "./cleanup";
  import { cleanup, load, tooOld } from "./data.svelte";
  import DockerDialog from "./DockerDialog.svelte";
  import Row from "./Row.svelte";

  let { machines }: { machines: { id: string; label: string }[] } = $props();

  /** a list shows this many, the rest behind „N weitere“ */
  const FOLD = 8;

  let filter = $state<DockerFilter>("all");
  let open = $state<Record<string, boolean>>({});
  let confirm = $state<{ server: string; items: DockerItem[]; stack?: DockerStack } | null>(null);

  const many = $derived(machines.length > 1);
  const scans = $derived(machines.map((m) => cleanup.docker[m.id]).filter((s): s is DockerScan => !!s && s.state === "ok"));
  const counts = $derived(scans.map(dockerCounts).reduce(
    (a, c) => ({ all: a.all + c.all, tidy: a.tidy + c.tidy, stacks: a.stacks + c.stacks, images: a.images + c.images, containers: a.containers + c.containers, volumes: a.volumes + c.volumes, cache: a.cache + c.cache }),
    { all: 0, tidy: 0, stacks: 0, images: 0, containers: 0, volumes: 0, cache: 0 }));
  const tidyByMachine = $derived(machines.map((m) => ({ m, items: cleanup.docker[m.id]?.state === "ok" ? tidyItems(cleanup.docker[m.id]!) : [] })).filter((x) => x.items.length));
  const tidyCount = $derived(tidyByMachine.reduce((n, x) => n + x.items.length, 0));
  const tidyBytes = $derived(tidyByMachine.reduce((n, x) => n + x.items.reduce((m, i) => m + i.size, 0), 0));
  const going = $derived(machines.reduce((n, m) => n + runningJobs(cleanup.docker[m.id]), 0));
  const scanning = $derived(machines.some((m) => cleanup.docker[m.id]?.scanning));

  const filters = $derived<[DockerFilter, string, number][]>([
    ["all", t("Alle"), counts.all], ["tidy", t("Aufräumbar"), counts.tidy],
    ["stacks", t("Stacks"), counts.stacks], ["images", t("Images"), counts.images], ["containers", t("Container"), counts.containers],
    ["volumes", t("Volumes"), counts.volumes], ["cache", t("Build-Cache"), counts.cache],
  ]);

  async function rescan() {
    await Promise.all(machines.map((m) => load(m.id, "docker", true)));
  }

  /** the dialog closes at once (AGENTS.md), the server queues; the rows show the jobs */
  async function remove(server: string, keys: string[], opts: { force?: boolean; volumes?: boolean } = {}) {
    confirm = null;
    try {
      await removeDocker(server, keys, opts);
    } catch (e) {
      showError(e);
    }
    await load(server, "docker");
  }

  async function bulk(items: { m: { id: string }; items: DockerItem[] }[]) {
    confirm = null;
    // the stacks in it are aufräumbar (PR merged, stopped …): one that still runs goes along, as the list said
    await Promise.all(items.map(({ m, items: list }) => remove(m.id, list.map((i) => i.key), { force: true })));
  }

  async function retry(server: string, key: string) {
    try {
      await retryDocker(server, key);
    } catch (e) {
      showError(e);
    }
    await load(server, "docker");
  }
  async function dismiss(server: string, key: string) {
    await dismissDocker(server, key).catch(showError);
    await load(server, "docker");
  }

  const label = (id: string) => machines.find((m) => m.id === id)?.label;
  const ask = (server: string, items: DockerItem[], stack?: DockerStack) =>
    (confirm = { server, items, ...(stack ? { stack } : {}) });
  const maxOf = (scan: DockerScan) => Math.max(1, scan.cache?.size ?? 0, ...(scan.stacks ?? []).map((s) => s.size), ...(scan.images ?? []).map((i) => i.unique), ...(scan.volumes ?? []).map((v) => v.size));
  const fold = <T,>(server: string, sec: string, list: T[]) => (open[`${server}|${sec}`] || list.length <= FOLD + 1 ? list : list.slice(0, FOLD));
</script>

{#snippet more(server: string, sec: string, rest: number, size: number)}
  <button class="fold" onclick={() => (open[`${server}|${sec}`] = true)}>
    <span class="fsize mono">{bytes(size)}</span><span class="grow">{t("{n} weitere", { n: rest })}</span><Icon name="chevronD" size={14} />
  </button>
{/snippet}

{#snippet pill(text: string, tone: "green" | "orange" | "dim" | "purple" | "red" = "dim", dot = false)}
  <span class="pill {tone}">{#if dot}<i></i>{/if}{text}</span>
{/snippet}

{#snippet machineBody(server: string, scan: DockerScan)}
  {@const sec = dockerSections(scan, filter)}
  {@const max = maxOf(scan)}
  {@const danglingImgs = sec.images.filter((i) => i.dangling && !i.job)}
  {@const images = sec.images.filter((i) => !(i.dangling && !i.job))}
  {@const empty = !sec.stacks.length && !sec.cache && !sec.images.length && !sec.volumes.length && !sec.anon.length && !sec.containers.length}
  {#if empty}
    <div class="empty">{filter === "tidy" ? t("Nichts aufräumbar – Docker braucht gerade alles, was es hat.") : t("Nichts davon auf diesem Rechner.")}</div>
  {/if}

  {#if sec.stacks.length}
    {@const mem = sec.stacks.reduce((n, s) => n + s.memory, 0)}
    <div class="shead"><span class="stitle">{t("Stacks")}</span><span class="grow"></span>
      <span class="smeta">{t("Testserver und compose-Projekte")}{#if mem}{" · "}RAM <b class="mono">{bytes(mem)}</b>{#if scan.memTotal}{" "}{t("von {size}", { size: bytes(scan.memTotal) })}{/if}{/if}</span></div>
    <div class="group">
      {#each sec.stacks as s (s.key)}
        <Row size={s.size} {max} name={s.name} job={s.job} running="wird abgebaut …" right={s.stoppedAt ? relTime(s.stoppedAt) : undefined}
          onRetry={() => retry(server, stackKey(s))} onDismiss={() => dismiss(server, stackKey(s))}>
          {#snippet pills()}
            {@render pill(s.kind === "workr" ? "lul-workr" : "compose")}
            {#if s.pr}{@render pill(s.pr.state === "open" ? t("PR #{n} offen", { n: s.pr.n }) : s.pr.state === "merged" ? t("PR #{n} gemergt", { n: s.pr.n }) : t("PR #{n} geschlossen", { n: s.pr.n }), s.pr.state === "open" ? "purple" : s.pr.state === "merged" ? "green" : "dim", s.pr.state === "open")}{/if}
            {#if s.dirMissing}{@render pill(t("Ordner fehlt"), "orange")}{/if}
            {#if s.tidy && !s.job}{@render pill(t("aufräumbar"), "green")}{/if}
          {/snippet}
          {#snippet meta()}
            <span>{s.running ? t("{n} von {total} laufen", { n: s.running, total: s.total }) : t("{total} Container, alle gestoppt", { total: s.total })}</span>
            {#if s.memory}<span>RAM <b class="mono">{bytes(s.memory)}</b></span>{/if}
            {#if s.dir}<span class="mono">{s.dir.replace(/^\/(Users|home)\/[^/]+/, "~")}</span>{/if}
          {/snippet}
          {#snippet actions()}
            {#if s.blocked}
              <span class="refused" title={s.blocked}><Icon name="info" size={14} /></span>
            {:else}
              <button class="btn small" class:secondary={s.tidy} class:danger={!s.tidy} onclick={() => ask(server, [], s)}><Icon name="trash" size={13} />{t("Abbauen …")}</button>
            {/if}
          {/snippet}
        </Row>
      {/each}
    </div>
  {/if}

  {#if sec.cache && scan.cache}
    {@const c = scan.cache}
    <div class="shead"><span class="stitle">{t("Build-Cache")}</span></div>
    <div class="group">
      <Row size={c.size} {max} name={t("Build-Cache")} mono={false} job={c.job} running="wird geleert …"
        onRetry={() => retry(server, "buildcache")} onDismiss={() => dismiss(server, "buildcache")}>
        {#snippet pills()}{#if c.reclaimable}{@render pill(t("{size} frei machbar", { size: bytes(c.reclaimable) }), "green")}{/if}{/snippet}
        {#snippet meta()}<span>{t("{n} Einträge", { n: c.count })}</span><span class="mono">docker builder prune</span>{/snippet}
        {#snippet actions()}
          {#if c.reclaimable}<button class="btn small secondary" onclick={() => ask(server, [{ key: "buildcache", kind: "cache", name: t("Build-Cache"), size: c.reclaimable, why: "nicht in Benutzung" }])}><Icon name="trash" size={13} />{t("Leeren …")}</button>{/if}
        {/snippet}
      </Row>
    </div>
  {/if}

  {#if sec.images.length}
    {@const shown = fold(server, "images", images)}
    <div class="shead"><span class="stitle">{t("Images")}</span><span class="grow"></span>
      <span class="smeta">{sec.images.length}{#if sec.images.some((i) => i.tidy)}{" · "}<span class="green">{t("{n} aufräumbar", { n: sec.images.filter((i) => i.tidy).length })}</span>{/if}
        · <b class="mono">{bytes(scan.totals?.images ?? 0)}</b></span></div>
    <div class="group">
      {#if danglingImgs.length}
        {@const size = danglingImgs.reduce((n, i) => n + i.unique, 0)}
        <Row {size} {max} name={t("{n} Images ohne Namen", { n: danglingImgs.length })} mono={false} job={scan.dangling ?? undefined} running="wird aufgeräumt …"
          onRetry={() => retry(server, "dangling")} onDismiss={() => dismiss(server, "dangling")}>
          {#snippet pills()}{@render pill(t("dangling"), "green")}{/snippet}
          {#snippet meta()}<span>{t("alte Schichten ohne Tag, kein Container nutzt sie")}</span><span class="mono">docker image prune</span>{/snippet}
          {#snippet actions()}<button class="btn small secondary" onclick={() => ask(server, [{ key: "dangling", kind: "image", name: t("{n} Images ohne Namen", { n: danglingImgs.length }), size, why: "ohne Namen" }])}><Icon name="trash" size={13} />{t("Aufräumen …")}</button>{/snippet}
        </Row>
      {/if}
      {#each shown as i (i.id)}
        <Row size={i.unique} {max} name={i.ref} job={i.job} running="wird entfernt …" right={i.created ? relTime(i.created) : undefined}
          onRetry={() => retry(server, imageKey(i))} onDismiss={() => dismiss(server, imageKey(i))}>
          {#snippet pills()}
            {#if i.used}{@render pill(i.used === 1 ? t("1 Container") : t("{n} Container", { n: i.used }))}{:else}{@render pill(t("ungenutzt"))}{/if}
            {#if i.outdated}{@render pill(t("alte Version"), "orange")}{/if}
            {#if i.tidy && !i.job}{@render pill(t("aufräumbar"), "green")}{/if}
          {/snippet}
          {#snippet meta()}
            {#if i.outdated}<span>{i.outdated}</span>{/if}
            {#if i.sandbox?.kind === "base"}<span>{t("lul-workr-Sandbox {v} · node{n}", { v: i.sandbox.version, n: i.sandbox.node })}</span>
            {:else if i.sandbox?.kind === "project"}<span>{t("Projekt-Image von {p}", { p: i.sandbox.project })}</span>{/if}
            {#if i.stack}<span>{t("Stack {name}", { name: i.stack.replace(/^\w+:/, "") })}</span>
            {:else if i.containers.length}<span>{i.containers.slice(0, 3).join(", ")}{i.containers.length > 3 ? " …" : ""}</span>{/if}
            {#if i.size !== i.unique}<span>{t("{size} mit geteilten Schichten", { size: bytes(i.size) })}</span>{/if}
          {/snippet}
          {#snippet actions()}
            {#if i.refusal}<span class="refused" title={i.refusal}><Icon name="info" size={14} /></span>
            {:else}<button class="btn small" class:secondary={i.tidy} class:ghost={!i.tidy} onclick={() => ask(server, [{ key: imageKey(i), kind: "image", name: i.ref, size: i.unique, why: i.tidy ? whyImage(i) : "ungenutzt" }])}><Icon name="trash" size={13} />{t("Entfernen …")}</button>{/if}
          {/snippet}
        </Row>
      {/each}
      {#if shown.length < images.length}{@render more(server, "images", images.length - shown.length, images.slice(shown.length).reduce((n, i) => n + i.unique, 0))}{/if}
    </div>
  {/if}

  {#if sec.volumes.length || sec.anon.length}
    {@const shown = fold(server, "volumes", sec.volumes)}
    <div class="shead"><span class="stitle">{t("Volumes")}</span><span class="grow"></span>
      <span class="smeta">{sec.volumes.length + sec.anon.length} · <b class="mono">{bytes(scan.totals?.volumes ?? 0)}</b></span></div>
    <div class="group">
      {#if sec.anon.length}
        {@const size = sec.anon.reduce((n, v) => n + v.size, 0)}
        <Row {size} {max} name={t("{n} anonyme Volumes", { n: sec.anon.length })} mono={false} running="wird entfernt …">
          {#snippet pills()}{@render pill(t("ungenutzt"))}{@render pill(t("aufräumbar"), "green")}{/snippet}
          {#snippet meta()}<span>{t("an keinem Container – von gelöschten Containern übrig")}</span>{/snippet}
          {#snippet actions()}<button class="btn small secondary" onclick={() => ask(server, sec.anon.map((v) => ({ key: volumeKey(v), kind: "volume", name: v.name, size: v.size, why: whyVolume(v) })))}><Icon name="trash" size={13} />{t("Entfernen …")}</button>{/snippet}
        </Row>
      {/if}
      {#each shown as v (v.name)}
        <Row size={v.size} {max} name={v.name} job={v.job} running="wird entfernt …"
          onRetry={() => retry(server, volumeKey(v))} onDismiss={() => dismiss(server, volumeKey(v))}>
          {#snippet pills()}
            {#if v.links}{@render pill(t("in Benutzung"), "purple", true)}{:else}{@render pill(t("ungenutzt"))}{/if}
            {#if v.orphanOf}{@render pill(t("{p} abgebaut", { p: v.orphanOf }), "orange")}{/if}
            {#if v.tidy && !v.job}{@render pill(t("aufräumbar"), "green")}{/if}
          {/snippet}
          {#snippet meta()}
            {#if v.containers.length}<span>{t("an {names}", { names: v.containers.slice(0, 3).join(", ") })}</span>{:else}<span>{t("an keinem Container")}</span>{/if}
            {#if !v.anonymous && !v.links}<span class="orange">{t("benannt – die Daten gehen beim Entfernen verloren")}</span>{/if}
          {/snippet}
          {#snippet actions()}
            {#if v.refusal}<span class="refused" title={v.refusal}><Icon name="info" size={14} /></span>
            {:else}<button class="btn small" class:secondary={v.tidy} class:ghost={!v.tidy} onclick={() => ask(server, [{ key: volumeKey(v), kind: "volume", name: v.name, size: v.size, why: v.tidy ? whyVolume(v) : "ungenutzt" }])}><Icon name="trash" size={13} />{t("Entfernen …")}</button>{/if}
          {/snippet}
        </Row>
      {/each}
      {#if shown.length < sec.volumes.length}{@render more(server, "volumes", sec.volumes.length - shown.length, sec.volumes.slice(shown.length).reduce((n, v) => n + v.size, 0))}{/if}
    </div>
  {/if}

  {#if sec.containers.length}
    {@const shown = fold(server, "containers", sec.containers)}
    <div class="shead"><span class="stitle">{t("Container")}</span><span class="grow"></span>
      <span class="smeta">{filter === "containers" ? sec.containers.length : t("{n} ohne Stack", { n: sec.containers.length })}</span></div>
    <div class="group">
      {#each shown as c (c.id)}
        <Row size={c.size} {max} name={c.name} job={c.job} running="wird entfernt …" right={c.stoppedAt ? relTime(c.stoppedAt) : undefined}
          onRetry={() => retry(server, containerKey(c))} onDismiss={() => dismiss(server, containerKey(c))}>
          {#snippet pills()}
            {#if c.state === "running"}{@render pill(t("läuft"), "purple", true)}{:else}{@render pill(c.state === "created" ? t("nie gestartet") : t("gestoppt"))}{/if}
            {#if c.dokku}{@render pill("dokku")}{/if}
            {#if c.tidy && !c.job}{@render pill(t("aufräumbar"), "green")}{/if}
          {/snippet}
          {#snippet meta()}
            <span class="mono">{c.image}</span>
            {#if c.memory}<span>RAM <b class="mono">{bytes(c.memory)}</b></span>{/if}
            {#if c.stack}<span>{t("Stack {name}", { name: c.stack.replace(/^\w+:/, "") })}</span>{/if}
          {/snippet}
          {#snippet actions()}
            {#if c.refusal}<span class="refused" title={c.refusal}><Icon name="info" size={14} /></span>
            {:else}<button class="btn small" class:secondary={c.tidy} class:ghost={!c.tidy} onclick={() => ask(server, [{ key: containerKey(c), kind: "container", name: c.name, size: c.size, why: c.tidy ? whyContainer(c) : "gestoppt" }])}><Icon name="trash" size={13} />{t("Entfernen …")}</button>{/if}
          {/snippet}
        </Row>
      {/each}
      {#if shown.length < sec.containers.length}{@render more(server, "containers", sec.containers.length - shown.length, sec.containers.slice(shown.length).reduce((n, c) => n + c.size, 0))}{/if}
    </div>
  {/if}
{/snippet}

<div class="bar">
  <div class="sub">
    {#if scans.length}
      <!-- each „51 Images“ stays on one line: a narrow window wraps between the parts, not inside one -->
      {#if !many && scans[0]?.server}<span class="nw">{`Docker ${scans[0].server}`}</span>{" · "}{/if}{#each t("{n} Images · {c} Container · {v} Volumes", { n: counts.images, c: counts.containers, v: counts.volumes }).split(" · ") as part, i (i)}{#if i}{" · "}{/if}<span class="nw">{part}</span>{/each}
      {#if tidyCount}{" · "}<span class="green nw">{t("{size} aufräumbar", { size: bytes(tidyBytes) })}</span>{/if}
    {:else}&nbsp;{/if}
  </div>
  <button class="btn ghost" onclick={rescan} disabled={scanning}><Icon name="reload" size={15} spin={scanning} />{t("Neu prüfen")}</button>
  {#if going}
    <span class="running"><Icon name="loader" size={13} spin />{t("{n} laufen …", { n: going })}</span>
  {/if}
  {#if tidyCount && !scanning}
    <button class="btn secondary" onclick={() => (confirm = { server: "", items: tidyByMachine.flatMap((x) => x.items) })}>
      <Icon name="trash" size={15} />{t("{n} Aufräumbare entfernen …", { n: tidyCount })}</button>
  {/if}
</div>

{#if counts.all}
  <div class="chips" role="radiogroup" aria-label={t("Filter")}>
    {#each filters as [f, text, n], i (f)}
      {#if i === 2}<span class="vsep"></span>{/if}
      <button class="chip" class:on={filter === f} role="radio" aria-checked={filter === f} onclick={() => (filter = f)}>
        {#if f === "tidy"}<Icon name="check" size={12} />{/if}{text}<span class="n" class:green={f === "tidy" && n > 0}>{n}</span>
      </button>
    {/each}
  </div>
{/if}

{#each machines as m, mi (m.id)}
  {@const scan = cleanup.docker[m.id]}
  {@const err = cleanup.errors[`docker|${m.id}`]}
  {#if many}<div class="mhead" class:first={mi === 0}><span class="mname">{m.label}</span>{#if scan?.scanning}<span class="mscan">{t("prüft …")}</span>{/if}</div>{/if}
  {#if err && !scan}
    <div class="card note warn"><Icon name="alert" size={15} /><span class="grow">{tooOld(m.id, "docker") ? t("Hollr auf diesem Rechner ist zu alt für „Aufräumen“.") : err}</span>
      {#if tooOld(m.id, "docker")}<button class="btn secondary" onclick={() => go({ view: "tools", server: m.id })}>{t("Hollr aktualisieren …")}</button>{/if}</div>
  {:else if !scan || (scan.at === null && scan.scanning)}
    <div class="group">{#each [0, 1, 2] as i (i)}<div class="skrow"><div class="skeleton" style="width: 80px; height: 14px"></div><div class="skeleton" style="flex: 1; height: 14px; max-width: {40 + i * 15}%"></div></div>{/each}</div>
  {:else if scan.state === "missing"}
    <div class="card note"><span class="nicon"><Icon name="server" size={18} /></span>
      <div class="grow"><b>{t("Docker ist nicht installiert")}</b><span class="muted">{t("Auf {m} gibt es keinen docker-Befehl – hier gibt es nichts aufzuräumen.", { m: m.label })}</span></div></div>
  {:else if scan.state === "stopped"}
    <div class="card note"><span class="nicon"><Icon name="server" size={18} /></span>
      <div class="grow"><b>{t("Docker läuft nicht")}</b>
        <span class="muted">{t("Auf {m} ist Docker installiert, aber nicht gestartet. Hollr startet es nicht selbst – starte Docker (Desktop) und prüfe dann neu.", { m: m.label })}</span>
        {#if scan.daemonError}<span class="mono errline">{scan.daemonError}</span>{/if}</div>
      <button class="btn secondary" onclick={() => load(m.id, "docker", true)} disabled={scan.scanning}><Icon name="reload" size={14} spin={scan.scanning} />{t("Neu prüfen")}</button></div>
  {:else}
    {@render machineBody(m.id, scan)}
  {/if}
{/each}

{#if confirm}
  {@const c = confirm}
  {#if c.server}
    <DockerDialog items={c.items} stack={c.stack} machine={many ? label(c.server) : undefined} onClose={() => (confirm = null)}
      onConfirm={(opts) => remove(c.server, c.stack ? [stackKey(c.stack)] : c.items.map((i) => i.key), opts)} />
  {:else}
    <DockerDialog items={c.items} onClose={() => (confirm = null)} onConfirm={() => bulk(tidyByMachine)} />
  {/if}
{/if}

<style>
  .bar { display: flex; align-items: center; gap: 8px; }
  .sub { flex: 1; min-width: 0; font-size: 13px; color: var(--muted); }
  .nw { white-space: nowrap; }
  .green { color: var(--green); }
  .orange { color: var(--orange); }
  .grow { flex: 1; }
  .running { display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 12px; border-radius: var(--r-md, 8px); font-size: 13px; font-weight: 550; white-space: nowrap;
    color: var(--purple); background: color-mix(in srgb, var(--purple) 12%, transparent); }
  .chips { display: flex; align-items: center; gap: 6px; margin-top: 14px; flex-wrap: wrap; }
  .chip { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 11px; border-radius: 99px;
    font-size: 12.5px; font-weight: 500; white-space: nowrap; background: var(--raised); color: var(--muted); box-shadow: inset 0 0 0 1px var(--border); }
  .chip:hover { color: var(--fg); }
  .chip.on { background: var(--accent-soft); color: var(--fg); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 45%, transparent); }
  .chip:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .chip .n { font: 11px var(--mono); color: var(--dim); }
  .chip .n.green { color: var(--green); }
  .vsep { width: 1px; height: 18px; background: var(--border-strong); margin: 0 2px; }
  .shead { display: flex; align-items: baseline; gap: 9px; margin: 22px 2px 8px; }
  .stitle { font-size: 15px; font-weight: 600; }
  .smeta { font-size: 12px; color: var(--muted); white-space: nowrap; }
  .smeta b { color: var(--fg); font-weight: 600; }
  .group { display: grid; grid-template-columns: minmax(0, 1fr); background: var(--card); border-radius: var(--r-lg, 16px); box-shadow: var(--shadow-card); overflow: hidden; }
  .group > :global(* + *) { box-shadow: inset 0 1px 0 var(--border); }
  .skrow { display: flex; align-items: center; gap: 14px; height: 52px; padding: 0 14px; }
  .fold { all: unset; cursor: pointer; display: flex; align-items: center; gap: 14px; height: 40px; padding: 0 12px 0 14px; font-size: 12.5px; color: var(--muted); }
  .fold:hover { background: var(--raised); color: var(--fg); }
  .fsize { width: 80px; text-align: right; font-size: 12px; flex: none; }
  .pill { display: inline-flex; align-items: center; gap: 4px; height: 18px; padding: 0 7px; border-radius: 99px; font-size: 11px; font-weight: 550; white-space: nowrap; flex: none; }
  .pill i { width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
  .pill.dim { color: var(--muted); background: color-mix(in srgb, var(--dim) 16%, transparent); }
  .pill.green { color: var(--green); background: color-mix(in srgb, var(--green) 15%, transparent); }
  .pill.orange { color: var(--orange); background: color-mix(in srgb, var(--orange) 15%, transparent); }
  .pill.purple { color: var(--purple); background: color-mix(in srgb, var(--purple) 15%, transparent); }
  .refused { display: inline-flex; width: 28px; justify-content: center; color: var(--dim); cursor: help; }
  .empty { margin-top: 22px; padding: 14px; border-radius: var(--r-row); color: var(--muted); font-size: 13px; box-shadow: inset 0 0 0 1px var(--border); }
  .note { display: flex; align-items: flex-start; gap: 14px; margin-top: 16px; padding: 18px 18px 16px; }
  .note.warn { color: var(--orange); align-items: center; gap: 8px; }
  .note .grow { display: grid; gap: 4px; }
  .note b { font-size: var(--text-title, 18px); font-weight: 600; }
  .note .muted { font-size: 13px; }
  .nicon { width: 36px; height: 36px; border-radius: var(--r-md, 8px); display: inline-flex; align-items: center; justify-content: center; flex: none;
    color: var(--muted); background: color-mix(in srgb, var(--dim) 16%, transparent); }
  .errline { font-size: 11.5px; color: var(--dim); margin-top: 4px; }
  .mhead { display: flex; align-items: center; gap: 10px; margin: 26px 2px 0; }
  .mhead.first { margin-top: 20px; }
  .mname { font-size: 16px; font-weight: 650; }
  .mscan { font-size: 12px; color: var(--purple); }
</style>
