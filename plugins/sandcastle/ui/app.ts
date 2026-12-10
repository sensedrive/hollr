/**
 * Sandcastle – head bar (project chips, Laufplan | Tickets | Versionen, live pills, drift counter, Wächter, reload),
 * data loading and polling for every visible project at once. First paint comes from the cache of the last visit;
 * every source (servers, each machine's projects/status/queue files, each project's GitHub and JIRA board) then loads
 * on its own and re-renders when it arrives – nothing waits for the slowest machine. The Läufe/log screen is reached
 * only from Story-Details („Logs“).
 */
import { statusAnswered, writing } from "./actions";
import { api, type HostTheme, hostEvents, hostTheme, initToken, peekClose, sc, servers } from "./api";
import { dragging } from "./drag";
import { fill, h, icon, reconcile } from "./dom";
import { readHash } from "./filter";
import { dropOpen, keyProject, type OpenTarget, parseOpen, readOpen, ticketOfIssue } from "./grill";
import { ICON } from "./icons";
import { interruptedOpen } from "./plan";
import {
  cacheGet,
  cacheSet,
  errorText,
  hooks,
  laneServers,
  loadPrefs,
  pickKey,
  prefGet,
  prefSet,
  projectOn,
  projects,
  reloadMachineModels,
  serverLabel,
  setQueue,
  state,
  toast,
  type View,
  visibleProjects,
} from "./state";
import { applyTheme } from "./theme";
import type { BoardData, JiraBoardData, Project, QueueState, Server, Status } from "./types";
import { activeTokens, filterBar, setQuery, toggleToken } from "./views/filterbar";
import { guardControl, loadGuard } from "./views/guard";
import { openFromChip, renderOverview } from "./views/overview";
import { layoutSwitch, planView, renderPlan } from "./views/plan";
import { followLog, renderRuns, runsView } from "./views/runs";
import { closeSidebar, openIssue, renderLive } from "./views/sidebar";
import { clearTicketCards } from "./views/ticketcard";
import { openTicketSide, renderTicketLive } from "./views/ticketside";
import { renderTickets, ticketsCountText, ticketsView, ticketsVisible } from "./views/tickets";
import { loadVersionTools, renderVersions, versionsView } from "./views/versions";

initToken();
await loadPrefs();

// Hollr's palette: the last one at once (no flash), then the live one, then every switch while open
applyTheme(prefGet<HostTheme>("theme"));
const useTheme = (t: HostTheme | null) => {
  if (applyTheme(t)) prefSet("theme", t);
};
hostEvents.onTheme = useTheme;
hostEvents.onOpen = (ticket, repo) => {
  const t = parseOpen(ticket, repo);
  if (t) openTicket(t);
};
// „Logs“ in Hollr's session context: the Läufe view
hostEvents.onShow = (view) => {
  if (view === "runs") show("runs");
};
hostTheme().then(useTheme);

// the project chips (Recto sandcastle-alle): their own row under the head bar, scrolling sideways, faded at the end
const chips = h("div", { class: "pchips", role: "group", "aria-label": "Projekte" });
const chipRow = h("div", { class: "pchips-row" }, chips);
/** the fade at the row's end shows only while chips lie beyond it */
const fadeChips = () => chipRow.classList.toggle("more", chips.scrollLeft + chips.clientWidth < chips.scrollWidth - 1);
chips.addEventListener("scroll", fadeChips, { passive: true });
addEventListener("resize", fadeChips);
const planTab = h("button", { class: "tab", role: "radio", onclick: () => show("plan") }, "Laufplan");
const ticketsTab = h("button", { class: "tab", role: "radio", onclick: () => show("tickets") }, "Tickets");
const versionsTab = h("button", { class: "tab", role: "radio", onclick: () => show("versions") }, "Versionen");
const pills = h("div", { class: "mchips" });
const driftChip = h("button", { class: "drift-chip", hidden: true, title: "Nur Tickets mit Abweichungen zeigen", onclick: () => toggleDrift() });
const reload = h("button", { class: "btn icon", title: "Neu laden", "aria-label": "Neu laden", onclick: () => refreshAll(true) }, "↻");
// JIRA has no create API here yet: the design's button, disabled
const newTicketBtn = h(
  "button",
  { class: "btn primary qf-btn", "aria-label": "Neues Ticket", disabled: true, title: "kommt noch" },
  icon(ICON.plus, "qf-ico"),
  h("span", { class: "wide-only" }, "Neues Ticket"),
);
const bar = filterBar(() => ticketsVisible(), ticketsCountText, [newTicketBtn]);
const ticketsHost = h("div", { class: "view" });
const ticketsWrap = h("div", { class: "view" }, bar.el, ticketsHost);
const planHost = h("div", { class: "view" });
const runsHost = h("div", { class: "view" });
const versionsHost = h("div", { class: "view" });
const main = h("main", {}, planHost, ticketsWrap, runsHost, versionsHost);
const guardEl = guardControl();

document.body.append(
  chipRow,
  h(
    "header",
    { class: "head" },
    h("div", { class: "tabs", role: "radiogroup", "aria-label": "Ansicht" }, planTab, ticketsTab, versionsTab),
    layoutSwitch(),
    h("span", { class: "grow" }),
    pills,
    driftChip,
    guardEl,
    reload,
  ),
  main,
);

/** The drift counter sets (or drops) the `drift:` token and shows the Tickets. */
function toggleDrift(): void {
  const on = activeTokens().some((t) => t.kind === "drift");
  toggleToken("drift:");
  if (!on) show("tickets");
}

// ---- cache → first paint

state.servers = cacheGet<Server[]>("servers") ?? [];
state.localProjects = cacheGet<Project[]>("localProjects") ?? [];
for (const [k, v] of Object.entries(cacheGet<Record<string, Project[]>>("machineProjects") ?? {})) state.machineProjects.set(k, v);
for (const [k, v] of Object.entries(cacheGet<Record<string, Status>>("statuses") ?? {})) state.statuses.set(k, v);
state.filter = prefGet<string[]>("projects") ?? [];
const VIEWS: readonly View[] = ["plan", "tickets", "versions"];
// the logs are a detour from Story-Details: a reopened page starts in the Laufplan
state.view = VIEWS.find((v) => v === prefGet<View>("view")) ?? "plan";

/** A project's cached copies, the first time it is visible in this page. */
function useCached(slug: string): void {
  if (!state.boards.has(slug)) {
    const board = cacheGet<BoardData>(`board.${slug}`);
    if (board) state.boards.set(slug, board);
  }
  if (!state.jiras.has(slug)) {
    const jira = cacheGet<JiraBoardData>(`jira.${slug}`);
    if (jira) state.jiras.set(slug, jira);
  }
  if (!state.queues.has(slug)) for (const [server, q] of Object.entries(cacheGet<Record<string, QueueState>>(`queues.${slug}`) ?? {})) setQueue(slug, server, q);
}

let visibleSig = "";
/** The visible projects changed (a project list answered, the chips): their cached copies now, their data asked now. */
function syncVisible(): void {
  const slugs = visibleProjects().map((p) => p.slug);
  const sig = slugs.join("\n");
  if (sig === visibleSig) return;
  visibleSig = sig;
  for (const slug of slugs) useCached(slug);
  tick(true);
}

/** The chips: the selected projects (empty: all). */
function setFilter(slugs: string[]): void {
  state.filter = slugs;
  prefSet("projects", slugs);
  closeSidebar();
  clearTicketCards();
  syncVisible();
  hooks.render();
}

// ---- rendering (coalesced into one frame)

let frame = 0;
hooks.render = () => {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    renderHead();
    if (state.view === "plan") renderPlan();
    else if (state.view === "tickets") {
      renderTickets();
      bar.update();
    } else if (state.view === "runs") renderRuns();
    else renderVersions();
    renderTicketLive();
    renderLive();
    renderOverview();
    if (pendingOpen) tryOpen();
    if (peek) peekEmpty.textContent = pendingOpen ? "Ticket wird geladen …" : "Kein Ticket offen.";
  });
};

let chipsSig = "";
function renderChips(): void {
  const list = projects();
  const sig = JSON.stringify([list.map((p) => [p.slug, p.name]), state.filter]);
  if (sig === chipsSig) return;
  chipsSig = sig;
  const picked = new Set(visibleProjects().length === list.length ? [] : state.filter);
  const names = list.map((p) => p.name);
  const chip = (label: string, on: boolean, title: string, onclick: () => void) =>
    h("button", { class: `pchip${on ? " on" : ""}`, "aria-pressed": String(on), title, onclick }, label);
  fill(
    chips,
    ...(list.length
      ? [
          chip("Alle", !picked.size, "Alle Projekte zeigen", () => setFilter([])),
          ...list.map((p) =>
            chip(names.indexOf(p.name) !== names.lastIndexOf(p.name) ? `${p.name} (${p.slug})` : p.name, picked.has(p.slug), p.slug, () =>
              setFilter(picked.has(p.slug) ? [...picked].filter((s) => s !== p.slug) : [...picked, p.slug]),
            ),
          ),
        ]
      : [h("span", { class: "pchip wait" }, "Projekte werden gesucht …")]),
    h("button", { class: "pchip", title: "Projekte neu suchen", "aria-label": "Projekte neu suchen", onclick: rescanProjects }, "↻"),
  );
  fadeChips();
}

async function rescanProjects(): Promise<void> {
  toast("Projekte werden neu gesucht …", "info");
  await loadProjects(true);
}

function renderHead(): void {
  renderChips();
  // live runs on every machine (all projects): „N laufen“, „N wartet auf dich“
  const live = state.servers.flatMap((s) => (state.statuses.get(s.id)?.runs ?? []).filter((r) => r.status !== "ended").map((r) => ({ s, r })));
  const waiting = live.filter((x) => x.r.status === "waiting");
  const running = live.length - waiting.length;
  const title = (list: typeof live) => list.map((x) => `${x.s.label}: ${x.r.project} · ${x.r.branch}`).join("\n");
  // tracks the server stopped after a run ended without a word (a restart): „N unterbrochen“
  const cut = visibleProjects().flatMap((p) =>
    [...(state.queues.get(p.slug)?.entries() ?? [])].flatMap(([server, q]) =>
      (q.tracks ?? []).filter((t) => interruptedOpen(t.halt)).map((t) => `${serverLabel(server)}: ${p.name} · Spur ${t.id}`),
    ),
  );
  reconcile(pills, [
    // a click opens the run's Lauf-Übersicht, several runs a menu of them
    running
      ? h(
          "button",
          { class: "mchip st-running", title: title(live.filter((x) => x.r.status !== "waiting")), onclick: (e: Event) => openFromChip(e.currentTarget as Element, "running") },
          `${running} ${running === 1 ? "läuft" : "laufen"}`,
        )
      : null,
    waiting.length
      ? h(
          "button",
          { class: "mchip st-waiting", title: title(waiting), onclick: (e: Event) => openFromChip(e.currentTarget as Element, "waiting") },
          h("span", { class: "chip-long" }, `${waiting.length} wartet auf dich`),
          h("span", { class: "chip-short" }, `${waiting.length} wartet`),
        )
      : null,
    cut.length ? h("span", { class: "mchip st-interrupted", title: cut.join("\n") }, `${cut.length} unterbrochen`) : null,
  ].filter((x): x is HTMLElement => !!x));
  // the drift counter: actionable drift items of the visible projects' tickets
  let drift = 0;
  let driftTickets = 0;
  for (const p of visibleProjects()) {
    const counts = state.jiras.get(p.slug)?.counts;
    drift += counts?.drift ?? 0;
    driftTickets += counts?.tickets ?? 0;
  }
  driftChip.hidden = !drift;
  driftChip.classList.toggle("on", activeTokens().some((t) => t.kind === "drift"));
  // phones: „⚠ 1“, the word only where there is room
  const driftWord = ` ${drift === 1 ? "Abweichung" : "Abweichungen"}`;
  if (driftChip.textContent !== `${drift}${driftWord}`) fill(driftChip, icon(ICON.alert, "drift-ico"), String(drift), h("span", { class: "wide-only" }, driftWord));
  driftChip.title = `${driftTickets} Tickets mit Abweichungen zeigen (drift:)`;
}

function show(view: View): void {
  state.view = view;
  if (VIEWS.includes(view)) prefSet("view", view);
  planTab.classList.toggle("active", view === "plan");
  ticketsTab.classList.toggle("active", view === "tickets");
  versionsTab.classList.toggle("active", view === "versions");
  for (const [tab, v] of [[planTab, "plan"], [ticketsTab, "tickets"], [versionsTab, "versions"]] as const) tab.setAttribute("aria-checked", String(view === v));
  if (view === "plan" && !planHost.firstChild) planHost.append(planView());
  if (view === "tickets" && !ticketsHost.firstChild) ticketsHost.append(ticketsView());
  if (view === "runs" && !runsHost.firstChild) runsHost.append(runsView());
  if (view === "versions" && !versionsHost.firstChild) versionsHost.append(versionsView());
  planHost.hidden = view !== "plan";
  ticketsWrap.hidden = view !== "tickets";
  runsHost.hidden = view !== "runs";
  versionsHost.hidden = view !== "versions";
  // the Versionen matrix spans all projects: no project chips or Wächter there (design v36)
  for (const el of [chipRow, guardEl]) el.hidden = view === "versions";
  layoutSwitch().hidden = view !== "plan";
  if (view === "versions" || view === "runs") closeSidebar();
  hooks.render();
  tick(true);
}
// a jump out of the details (Logs, Laufplan) while Hollr shows them as an overlay goes into the board
hooks.show = (view: View) => {
  if (peek) askPeekEnd(true);
  show(view);
};
hooks.openTicket = (slug: string, key: string) => {
  if (!key) return;
  show("tickets");
  openTicketSide(slug, key);
};

// ---- loading

const inflight = new Set<string>();
/** Runs a load once at a time per key; errors become toasts unless `quiet`. */
async function once(key: string, fn: () => Promise<void>, quiet = false): Promise<void> {
  if (inflight.has(key)) return;
  inflight.add(key);
  try {
    await fn();
  } catch (err) {
    if (!quiet) toast(errorText(err));
  } finally {
    inflight.delete(key);
  }
}

const saveMap = <T>(key: string, m: Map<string, T>) => cacheSet(key, Object.fromEntries(m));
const saveQueues = (slug: string) => saveMap(`queues.${slug}`, state.queues.get(slug) ?? new Map());

async function loadServers(): Promise<void> {
  await once("servers", async () => {
    const list = await servers();
    // data of machines no longer paired (or ids from the other channel) would show as ghost lanes
    const ids = new Set(list.map((s) => s.id));
    for (const m of [state.statuses, state.machineProjects, state.statusErrors, state.machineModels, ...state.queues.values()])
      for (const k of m.keys()) if (!ids.has(k)) m.delete(k);
    for (const k of state.runSessionPicks.keys()) if (!ids.has(k.split("\u0001")[0] ?? "")) state.runSessionPicks.delete(k);
    state.servers = list;
    cacheSet("servers", list);
    hooks.render();
  });
}

async function loadMachineProjects(s: Server, refresh = false): Promise<void> {
  if (!s.online) return;
  await once(`projects:${s.id}`, async () => {
    try {
      state.machineProjects.set(s.id, await sc.projects(s.id, refresh));
      state.fresh.projects.add(s.id);
      state.statusErrors.delete(s.id);
    } catch (err) {
      // [] hides its lanes; the board must not take that for "has no checkout" (adoption waits for an answer)
      state.fresh.projects.delete(s.id);
      state.machineProjects.set(s.id, []);
      state.statusErrors.set(s.id, `Projekte: ${errorText(err)}`);
    }
    saveMap("machineProjects", state.machineProjects);
    syncVisible();
    // this machine may have become a lane of a visible project
    const slugs = visibleProjects().map((p) => p.slug).filter((slug) => projectOn(s.id, slug));
    if (slugs.some((slug) => !state.queues.get(slug)?.has(s.id))) loadMachineQueues(s, slugs);
    hooks.render();
  });
}

async function loadProjects(refresh = false): Promise<void> {
  const local = once("localProjects", async () => {
    const { projects: list } = await api<{ projects: Project[] }>(`/api/projects${refresh ? "?refresh=1" : ""}`);
    state.localProjects = list;
    state.localFresh = true;
    cacheSet("localProjects", list);
    syncVisible();
    hooks.render();
  });
  await Promise.all([local, ...state.servers.map((s) => loadMachineProjects(s, refresh))]);
  last.projects = Date.now();
}

async function loadStatus(s: Server): Promise<void> {
  if (!s.online) return;
  await once(
    `status:${s.id}`,
    async () => {
      try {
        const asked = Date.now();
        const next = await sc.status(s.id);
        state.statuses.set(s.id, statusAnswered(s.id, asked, next));
        state.fresh.statuses.add(s.id);
        if (state.statusErrors.get(s.id)?.startsWith("Status")) state.statusErrors.delete(s.id);
      } catch (err) {
        state.statusErrors.set(s.id, `Status: ${errorText(err)}`);
      }
      saveMap("statuses", state.statuses);
      hooks.render();
    },
    true,
  );
}
hooks.reloadStatus = () => Promise.all(state.servers.map(loadStatus)).then(() => {});

/**
 * A machine's models (gate `settings`), once per machine and page: the plan's config line names the machine's
 * build-agent model. Never polled – a start form asks again when it opens.
 */
async function loadMachineModels(s: Server): Promise<void> {
  if (!s.online) return;
  await once(`models:${s.id}`, async () => {
    await reloadMachineModels(s.id);
    hooks.render();
  });
}

/** `full`: the reload button – the server fetches everything again (new labels, users), not only changed issues. */
async function loadBoard(slug: string, full = false): Promise<void> {
  await once(`board:${slug}`, async () => {
    const etag = state.boards.get(slug)?.etag;
    const since = etag ? `&since=${encodeURIComponent(etag)}` : "";
    const res = await api<BoardData | { same: true }>(`/api/board?slug=${encodeURIComponent(slug)}${since}${full ? "&refresh=1" : ""}`);
    state.fresh.boards.add(slug);
    if ("same" in res || writing() || dragging()) return;
    state.boards.set(slug, res);
    cacheSet(`board.${slug}`, res);
    // the server refreshes a stale answer in the background: ask again soon
    if (res.stale) due.board.set(slug, Date.now() + 3000);
    hooks.render();
  });
}
hooks.reloadBoard = (slug: string) => loadBoard(slug);

/** slugs whose JIRA board was asked over the network since the page opened (a `:n` link then stops waiting) */
const freshJira = new Set<string>();

/** The project's JIRA board with etag; `full` refetches JIRA (refresh=1). 409 jira-missing → the Tickets view says so. */
async function loadJira(slug: string, full = false): Promise<void> {
  const p = projects().find((x) => x.slug === slug);
  if (!p?.jira.projectKey) return;
  await once(
    `jira:${slug}`,
    async () => {
      const etag = state.jiras.get(slug)?.etag;
      const since = etag ? `&since=${encodeURIComponent(etag)}` : "";
      try {
        const res = await api<JiraBoardData | { same: true }>(`/api/jira/board?slug=${encodeURIComponent(slug)}${since}${full ? "&refresh=1" : ""}`);
        state.jiraMissing = false;
        state.jiraErrors.delete(slug);
        freshJira.add(slug);
        if ("same" in res || writing() || dragging()) {
          hooks.render();
          return;
        }
        state.jiras.set(slug, res);
        cacheSet(`jira.${slug}`, res);
        if (res.stale) due.jira.set(slug, Date.now() + 3000);
      } catch (err) {
        const text = errorText(err);
        if (text === "jira-missing") {
          state.jiraMissing = true;
          state.jiras.clear();
        } else state.jiraErrors.set(slug, text);
        freshJira.add(slug);
      }
      hooks.render();
    },
    true,
  );
}
hooks.reloadJira = (slug: string) => loadJira(slug);

/** machines whose gate answered „Unbekannte Operation“ for `queues`: asked per project instead */
const noQueuesOp = new Set<string>();

/**
 * The machine's queue files: every project's in one call (gate op `queues`), or – an older hollr – one call per
 * project of `slugs` checked out there.
 */
async function loadMachineQueues(s: Server, slugs: readonly string[]): Promise<void> {
  if (!s.online) return;
  if (!noQueuesOp.has(s.id)) {
    let old = false;
    await once(
      `queues:${s.id}`,
      async () => {
        try {
          const all = await sc.queues(s.id);
          if (writing() || dragging()) return;
          for (const [slug, q] of Object.entries(all)) {
            setQueue(slug, s.id, q);
            state.fresh.queues.add(pickKey(s.id, slug));
            saveQueues(slug);
          }
          hooks.render();
        } catch (err) {
          if (!errorText(err).includes("Unbekannte Operation")) throw err;
          noQueuesOp.add(s.id);
          old = true;
        }
      },
      true,
    );
    if (!old) return;
  }
  await Promise.all(
    slugs
      .filter((slug) => projectOn(s.id, slug))
      .map((slug) =>
        once(
          `queue:${s.id}:${slug}`,
          async () => {
            const q = await sc.queue(s.id, slug);
            if (writing() || dragging()) return;
            setQueue(slug, s.id, q);
            state.fresh.queues.add(pickKey(s.id, slug));
            saveQueues(slug);
            hooks.render();
          },
          true,
        ),
      ),
  );
}
hooks.reloadQueues = (slug: string) => Promise.all(laneServers(slug).map((s) => loadMachineQueues(s, [slug]))).then(() => {});

// ---- polling: only what is visible, only while the page is visible; active projects often, the rest each minute

const last = { servers: 0, projects: 0, status: 0, guard: 0 };
/** when each source is asked next: slug → time (board, jira), server or `pickKey(server, slug)` → time (queues) */
const due = { board: new Map<string, number>(), jira: new Map<string, number>(), queues: new Map<string, number>() };

/** Polled often: a selected project, or – with „Alle“ – one with a track or a live run on any machine. */
function isActive(slug: string, picked: ReadonlySet<string>): boolean {
  if (picked.size) return picked.has(slug);
  for (const q of state.queues.get(slug)?.values() ?? []) if (q.tracks?.length || q.order.length) return true;
  for (const st of state.statuses.values()) {
    if (st.runs.some((r) => r.slug === slug && r.status !== "ended")) return true;
    if (st.tracks?.some((t) => t.slug === slug && ((t.lock && !t.lock.endedAt) || t.cleanup))) return true;
  }
  return false;
}

function tick(force = false, full = false): void {
  if (document.hidden) return;
  const now = Date.now();
  if (now - last.servers > 60_000) {
    last.servers = now;
    loadServers().then(() => {
      for (const s of state.servers) {
        if (!state.machineProjects.has(s.id)) loadMachineProjects(s);
        if (!state.statuses.has(s.id)) loadStatus(s);
        if (!state.machineModels.has(s.id)) loadMachineModels(s);
      }
    });
  }
  if (now - last.projects > 10 * 60_000) {
    last.projects = now;
    loadProjects();
  }
  if (force || now - last.status >= 4000) {
    last.status = now;
    hooks.reloadStatus();
  }
  if (state.view !== "plan" && state.view !== "tickets") {
    if (state.view === "versions") loadVersionTools(force);
    return;
  }
  if (force || now - last.guard >= 30_000) {
    last.guard = now;
    loadGuard();
  }
  const visible = visibleProjects().map((p) => p.slug);
  const picked = new Set(visible.length === projects().length ? [] : state.filter);
  const active = new Set(visible.filter((slug) => isActive(slug, picked)));
  const every = (slug: string) => (active.has(slug) ? 15_000 : 60_000);
  for (const slug of visible) {
    if (force || now >= (due.board.get(slug) ?? 0)) {
      due.board.set(slug, now + every(slug));
      loadBoard(slug, full);
    }
    if (force || now >= (due.jira.get(slug) ?? 0)) {
      due.jira.set(slug, now + every(slug));
      loadJira(slug, full);
    }
  }
  // the Laufplan follows its tracks closely; Tickets only shows where a ticket is planned
  const fast = state.view === "plan" ? 5000 : 15_000;
  for (const s of state.servers) {
    const slugs = visible.filter((slug) => projectOn(s.id, slug));
    if (!s.online || !slugs.length) continue;
    if (!noQueuesOp.has(s.id)) {
      if (force || now >= (due.queues.get(s.id) ?? 0)) {
        due.queues.set(s.id, now + fast);
        loadMachineQueues(s, slugs);
      }
      continue;
    }
    const ask = slugs.filter((slug) => force || now >= (due.queues.get(pickKey(s.id, slug)) ?? 0));
    for (const slug of ask) due.queues.set(pickKey(s.id, slug), now + (active.has(slug) ? fast : 60_000));
    if (ask.length) loadMachineQueues(s, ask);
  }
}

/** Reload button / visibility return: everything now, projects re-scanned only on the button. */
function refreshAll(button = false): void {
  last.servers = 0;
  if (button) last.projects = 0;
  reload.classList.add("spin");
  setTimeout(() => reload.classList.remove("spin"), 600);
  tick(true, button);
}
hooks.refresh = () => refreshAll(true);
hooks.reloadProjects = async (server: string, rescan = false) => {
  const s = state.servers.find((x) => x.id === server);
  if (s) await loadMachineProjects(s, rescan);
};

setInterval(() => tick(), 1000);
setInterval(() => {
  if (!document.hidden && state.view === "runs") followLog();
}, 1500);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) refreshAll();
});

// ---- deep link `open=KEY:n` / `:n` / `KEY:` (+ `repo=owner/name`) and Hollr's `open` event („Im Board zeigen“,
// tapped ticket keys and #n in a session)

let pendingOpen: OpenTarget | null = null;
/** the link's project, decided once per link as soon as projects are known */
let openSlug: string | null = null;

function openTicket(t: OpenTarget): void {
  pendingOpen = t;
  openSlug = null;
  tryOpen();
}

/**
 * Narrows the chips to the link's project (`repo=` slug, else by JIRA project key, else the shown one) and opens its
 * details once it can. `:n` opens the JIRA ticket whose GitHub family holds n, any other issue in its own details
 * (Tickets view).
 */
function tryOpen(): void {
  const t = pendingOpen;
  if (!t) return;
  if (openSlug === null) {
    const list = projects();
    if (!list.length) return;
    const key = t.key;
    const repo = t.repo?.toLowerCase();
    const target = repo
      ? list.find((p) => p.slug.toLowerCase() === repo)
      : key
        ? list.find((p) => p.jira.projectKey === keyProject(key))
        : undefined;
    if (repo && !target) {
      // the cached list may predate a checkout (or be an empty scan): only this machine's fresh answer may say no
      if (!state.localFresh) return;
      pendingOpen = null;
      toast(`Projekt ${t.repo} gibt es auf diesem Rechner nicht.`);
      return;
    }
    openSlug = target?.slug ?? visibleProjects()[0]?.slug ?? "";
    if (target && (state.filter.length !== 1 || state.filter[0] !== target.slug)) setFilter([target.slug]);
    // KEY:n opens the GitHub issue, `:n` decides below (ticket family or issue), KEY: the ticket – all in Tickets
    if (state.view !== "tickets") show("tickets");
    else tick(true);
  }
  const slug = openSlug;
  const jira = state.jiras.get(slug);
  if (t.n !== null && !t.key) {
    const n = t.n;
    const key = jira ? ticketOfIssue(jira.tickets, n) : null;
    if (key) {
      pendingOpen = null;
      hooks.openTicket(slug, key);
      return;
    }
    // not in the cached families: wait for this page's own JIRA answer before falling back to the issue
    const p = projects().find((x) => x.slug === slug);
    if (p?.jira.projectKey && !freshJira.has(slug)) return;
    pendingOpen = null;
    openIssue(slug, n);
    return;
  }
  if (t.n !== null) {
    pendingOpen = null;
    openIssue(slug, t.n);
    return;
  }
  if (t.key && jira?.tickets.some((x) => x.key === t.key)) {
    pendingOpen = null;
    hooks.openTicket(slug, t.key);
    return;
  }
  const issue = state.boards.get(slug)?.issues.find((i) => i.jira === t.key);
  if (issue) {
    pendingOpen = null;
    openIssue(slug, issue.number);
  } else if (state.fresh.boards.has(slug)) {
    pendingOpen = null;
    toast(`${t.key} ist in diesem Board nicht zu finden.`);
  }
}

// ---- Hollr's overlay (`peek=1`, the `peek` event): a ticket opened from a chat shows over it – only its details,
// the frame's full width. The board stays underneath, hidden, and comes back as it was (project chips, view) when
// the overlay ends; going to the board instead (`keep`) leaves the ticket open there.

/** the board as it was when the overlay began */
let peek: { filter: string[]; view: View } | null = null;
/** the overlay's end was asked for (a jump into the board also closes the panel: one request) */
let peekAsked = false;
const peekEmpty = h("div", { class: "peek-empty" }, "Ticket wird geladen …");
document.body.append(peekEmpty);

function startPeek(): void {
  // the board's own details stay out of the overlay (they don't come back with the board: their state is gone)
  if (!peek) closeSidebar();
  peek ??= { filter: [...state.filter], view: state.view };
  peekAsked = false;
  document.body.classList.add("peek");
}

function endPeek(keep: boolean): void {
  const was = peek;
  if (!was) return;
  peek = null;
  document.body.classList.remove("peek");
  if (keep) return;
  pendingOpen = null;
  closeSidebar();
  if (JSON.stringify(was.filter) !== JSON.stringify(state.filter)) setFilter(was.filter);
  show(was.view);
}
hostEvents.onPeek = (on, keep) => (on ? startPeek() : endPeek(keep));

function askPeekEnd(board: boolean): void {
  if (!peek || peekAsked) return;
  peekAsked = true;
  peekClose(board);
}

/** after a click in the details or an Esc: the user closed them (Esc, the sheet's handle, a jump that closes them) */
function peekPanelGone(): void {
  if (peek && !pendingOpen && !document.querySelector("#sidebar.open")) askPeekEnd(false);
}
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") peekPanelGone();
});
window.addEventListener("click", (e) => {
  if (e.composedPath().some((n) => n instanceof Element && n.id === "sidebar")) peekPanelGone();
});

const initial = readHash(location.hash) || prefGet<string>("filter") || "";
const linked = readOpen(location.hash);
if (linked) history.replaceState(null, "", location.pathname + location.search + dropOpen(location.hash));
// `show=runs` (Hollr's „Logs“): once, a reload keeps the remembered view; `peek=1`: shown as Hollr's overlay
const hashParams = new URLSearchParams(location.hash.replace(/^#/, ""));
const showRuns = hashParams.get("show") === "runs";
const peekLink = hashParams.get("peek") === "1";
if (showRuns || peekLink) {
  const rest = location.hash.replace(/^#/, "").split("&").filter((p) => p && p !== "show=runs" && p !== "peek=1").join("&");
  history.replaceState(null, "", location.pathname + location.search + (rest ? `#${rest}` : ""));
}
syncVisible();
show(showRuns ? "runs" : state.view);
if (initial) setQuery(initial);
if (peekLink) startPeek();
if (linked) openTicket(linked);
