/**
 * Sandcastle – head bar (project, Laufplan | Tickets | Versionen, live pills, drift counter, Wächter, reload), data
 * loading and polling. First paint comes from the cache of the last visit; every source (servers, each machine's
 * projects/status/queue file, the GitHub board, the JIRA board) then loads on its own and re-renders when it arrives –
 * nothing waits for the slowest machine. The Läufe/log screen is reached only from Story-Details („Logs“).
 */
import { writing } from "./actions";
import { api, type HostTheme, hostEvents, hostTheme, initToken, peekClose, sc, servers } from "./api";
import { dragging } from "./drag";
import { fill, h, icon, reconcile } from "./dom";
import { readHash } from "./filter";
import { dropOpen, keyProject, type OpenTarget, parseOpen, readOpen, ticketOfIssue } from "./grill";
import {
  cacheGet,
  cacheSet,
  errorText,
  hooks,
  laneServers,
  loadPrefs,
  prefGet,
  prefSet,
  projects,
  reloadMachineModels,
  state,
  toast,
  type View,
} from "./state";
import { ICON } from "./icons";
import { applyTheme } from "./theme";
import type { BoardData, JiraBoardData, Project, QueueState, Server, Status } from "./types";
import { activeTokens, filterBar, setQuery, toggleToken } from "./views/filterbar";
import { guardControl, loadGuard } from "./views/guard";
import { planView, renderPlan } from "./views/plan";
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

const projectSelect = h("select", { class: "project", "aria-label": "Projekt" });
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
  h(
    "header",
    { class: "head" },
    projectSelect,
    h("div", { class: "tabs", role: "radiogroup", "aria-label": "Ansicht" }, planTab, ticketsTab, versionsTab),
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
const VIEWS: readonly View[] = ["plan", "tickets", "versions"];
// the logs are a detour from Story-Details: a reopened page starts in the Laufplan
state.view = VIEWS.find((v) => v === prefGet<View>("view")) ?? "plan";
const REFRESH = "__refresh__";

function useSlug(slug: string): void {
  state.slug = slug;
  state.board = cacheGet<BoardData>(`board.${slug}`);
  state.jira = cacheGet<JiraBoardData>(`jira.${slug}`);
  state.jiraError = null;
  state.queues = new Map(Object.entries(cacheGet<Record<string, QueueState>>(`queues.${slug}`) ?? {}));
  state.fresh.queues.clear();
  prefSet("slug", slug);
  clearTicketCards();
}

function pickSlug(): void {
  const list = projects();
  const want = state.slug || prefGet<string>("slug") || "";
  const slug = list.find((p) => p.slug === want)?.slug ?? list[0]?.slug ?? "";
  if (slug === state.slug) return;
  useSlug(slug);
  loadBoard();
  loadJira();
  loadQueues();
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
    if (pendingOpen) tryOpen();
    if (peek) peekEmpty.textContent = pendingOpen ? "Ticket wird geladen …" : "Kein Ticket offen.";
  });
};

let projectSig = "";
function renderHead(): void {
  const list = projects();
  const sig = JSON.stringify([list.map((p) => p.slug), state.slug]);
  if (sig !== projectSig) {
    projectSig = sig;
    const names = list.map((p) => p.name);
    fill(
      projectSelect,
      ...(list.length ? [] : [h("option", { value: "" }, "Projekte werden gesucht …")]),
      ...list.map((p) => h("option", { value: p.slug }, names.indexOf(p.name) !== names.lastIndexOf(p.name) ? `${p.name} (${p.slug})` : p.name)),
      h("option", { value: REFRESH }, "↻ Projekte neu suchen …"),
    );
    projectSelect.value = state.slug;
  }
  // live runs on every machine (all projects): „N laufen“, „N wartet auf dich“
  const live = state.servers.flatMap((s) => (state.statuses.get(s.id)?.runs ?? []).filter((r) => r.status !== "ended").map((r) => ({ s, r })));
  const waiting = live.filter((x) => x.r.status === "waiting");
  const running = live.length - waiting.length;
  const title = (list: typeof live) => list.map((x) => `${x.s.label}: ${x.r.project} · ${x.r.branch}`).join("\n");
  reconcile(pills, [
    running ? h("span", { class: "mchip st-running", title: title(live.filter((x) => x.r.status !== "waiting")) }, `${running} ${running === 1 ? "läuft" : "laufen"}`) : null,
    waiting.length ? h("span", { class: "mchip st-waiting", title: title(waiting) }, h("span", { class: "chip-long" }, `${waiting.length} wartet auf dich`), h("span", { class: "chip-short" }, `${waiting.length} wartet`)) : null,
  ].filter((x): x is HTMLElement => !!x));
  // the drift counter: actionable drift items of the project's tickets
  const drift = state.jira?.counts.drift ?? 0;
  driftChip.hidden = !drift;
  driftChip.classList.toggle("on", activeTokens().some((t) => t.kind === "drift"));
  // phones: „⚠ 1“, the word only where there is room
  const driftWord = ` ${drift === 1 ? "Abweichung" : "Abweichungen"}`;
  if (driftChip.textContent !== `${drift}${driftWord}`) fill(driftChip, icon(ICON.alert, "drift-ico"), String(drift), h("span", { class: "wide-only" }, driftWord));
  driftChip.title = `${state.jira?.counts.tickets ?? 0} Tickets mit Abweichungen zeigen (drift:)`;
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
  // the Versionen matrix spans all projects: no project or Wächter there (design v36)
  for (const el of [projectSelect, guardEl]) el.hidden = view === "versions";
  if (view === "versions" || view === "runs") closeSidebar();
  hooks.render();
  tick(true);
}
// a jump out of the details (Logs, Laufplan) while Hollr shows them as an overlay goes into the board
hooks.show = (view: View) => {
  if (peek) askPeekEnd(true);
  show(view);
};
hooks.openTicket = (key: string) => {
  if (!key) return;
  show("tickets");
  openTicketSide(key);
};

projectSelect.addEventListener("change", async () => {
  if (projectSelect.value === REFRESH) {
    projectSelect.value = state.slug;
    toast("Projekte werden neu gesucht …", "info");
    await loadProjects(true);
    return;
  }
  closeSidebar();
  useSlug(projectSelect.value);
  hooks.render();
  last.board = 0;
  last.jira = 0;
  last.queues = 0;
  tick(true);
});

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

async function loadServers(): Promise<void> {
  await once("servers", async () => {
    const list = await servers();
    // data of machines no longer paired (or ids from the other channel) would show as ghost lanes
    const ids = new Set(list.map((s) => s.id));
    for (const m of [state.statuses, state.machineProjects, state.queues, state.statusErrors, state.machineModels, state.runSessionPicks])
      for (const k of m.keys()) if (!ids.has(k)) m.delete(k);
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
    // this machine may have become a lane of the selected project
    if (state.slug && !state.queues.has(s.id)) loadQueues();
    pickSlug();
    hooks.render();
  });
}

async function loadProjects(refresh = false): Promise<void> {
  const local = once("localProjects", async () => {
    const { projects: list } = await api<{ projects: Project[] }>(`/api/projects${refresh ? "?refresh=1" : ""}`);
    state.localProjects = list;
    state.localFresh = true;
    cacheSet("localProjects", list);
    pickSlug();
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
        state.statuses.set(s.id, await sc.status(s.id));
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
async function loadBoard(full = false): Promise<void> {
  const slug = state.slug;
  if (!slug) return;
  await once(`board:${slug}`, async () => {
    const since = state.board?.etag ? `&since=${encodeURIComponent(state.board.etag)}` : "";
    const res = await api<BoardData | { same: true }>(`/api/board?slug=${encodeURIComponent(slug)}${since}${full ? "&refresh=1" : ""}`);
    last.board = Date.now();
    if (slug === state.slug) state.fresh.board = slug;
    if (slug !== state.slug || "same" in res || writing() || dragging()) return;
    state.board = res;
    cacheSet(`board.${slug}`, res);
    // the server refreshes a stale answer in the background: ask again soon
    if (res.stale) last.board = Date.now() - 12_000;
    hooks.render();
  });
}
hooks.reloadBoard = loadBoard;

/** The JIRA board with etag; `full` refetches JIRA (refresh=1). 409 jira-missing → the Tickets view says so. */
async function loadJira(full = false): Promise<void> {
  const slug = state.slug;
  const p = projects().find((x) => x.slug === slug);
  if (!slug || !p?.jira.projectKey) return;
  await once(
    `jira:${slug}`,
    async () => {
      const since = state.jira?.etag ? `&since=${encodeURIComponent(state.jira.etag)}` : "";
      try {
        const res = await api<JiraBoardData | { same: true }>(`/api/jira/board?slug=${encodeURIComponent(slug)}${since}${full ? "&refresh=1" : ""}`);
        last.jira = Date.now();
        state.jiraMissing = false;
        if (slug !== state.slug) return;
        state.jiraError = null;
        freshJira = slug;
        if ("same" in res || writing() || dragging()) {
          hooks.render();
          return;
        }
        state.jira = res;
        cacheSet(`jira.${slug}`, res);
        if (res.stale) last.jira = Date.now() - 12_000;
      } catch (err) {
        const text = errorText(err);
        if (text === "jira-missing") {
          state.jiraMissing = true;
          state.jira = null;
        } else if (slug === state.slug) state.jiraError = text;
        if (slug === state.slug) freshJira = slug;
      }
      hooks.render();
    },
    true,
  );
}
hooks.reloadJira = () => loadJira();

async function loadQueues(): Promise<void> {
  const slug = state.slug;
  await Promise.all(
    laneServers().map((s) =>
      once(`queue:${s.id}:${slug}`, async () => {
        const q = await sc.queue(s.id, slug);
        if (slug !== state.slug || writing() || dragging()) return;
        state.queues.set(s.id, q);
        state.fresh.queues.add(s.id);
        saveMap(`queues.${slug}`, state.queues);
        hooks.render();
      }, true),
    ),
  );
  last.queues = Date.now();
}
hooks.reloadQueues = loadQueues;

// ---- polling: only what is visible, only while the page is visible

const last = { servers: 0, projects: 0, status: 0, board: 0, jira: 0, queues: 0, guard: 0 };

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
  const boardView = state.view === "plan" || state.view === "tickets";
  if (boardView && (force || now - last.board >= 15_000)) {
    last.board = now;
    loadBoard(full);
  }
  if (boardView && (force || now - last.jira >= 15_000)) {
    last.jira = now;
    loadJira(full);
  }
  if (boardView && (force || now - last.guard >= 30_000)) {
    last.guard = now;
    loadGuard();
  }
  // the Laufplan follows its tracks closely; Tickets only shows where a ticket is planned
  if (boardView && (force || now - last.queues >= (state.view === "plan" ? 5000 : 15_000))) {
    last.queues = now;
    loadQueues();
  }
  if (state.view === "versions") loadVersionTools(force);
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
/** the project switch is decided once per link, as soon as projects are known */
let openSwitched = false;
/** slug whose JIRA board was asked over the network since the page opened (a `:n` link then stops waiting) */
let freshJira = "";

function openTicket(t: OpenTarget): void {
  pendingOpen = t;
  openSwitched = false;
  tryOpen();
}

/**
 * Switches to the link's project (`repo=` slug, else by JIRA project key, else stays) and opens its details once it
 * can. `:n` opens the JIRA ticket whose GitHub family holds n, any other issue in its own details (Tickets view).
 */
function tryOpen(): void {
  const t = pendingOpen;
  if (!t) return;
  if (!openSwitched) {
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
    openSwitched = true;
    if (target && target.slug !== state.slug) {
      closeSidebar();
      useSlug(target.slug);
      last.board = 0;
      last.jira = 0;
      last.queues = 0;
    }
    // KEY:n opens the GitHub issue, `:n` decides below (ticket family or issue), KEY: the ticket – all in Tickets
    if (state.view !== "tickets") show("tickets");
    else tick(true);
  }
  if (t.n !== null && !t.key) {
    const n = t.n;
    const key = state.jira ? ticketOfIssue(state.jira.tickets, n) : null;
    if (key) {
      pendingOpen = null;
      hooks.openTicket(key);
      return;
    }
    // not in the cached families: wait for this page's own JIRA answer before falling back to the issue
    const p = projects().find((x) => x.slug === state.slug);
    if (p?.jira.projectKey && freshJira !== state.slug) return;
    pendingOpen = null;
    openIssue(n);
    return;
  }
  if (t.n !== null) {
    pendingOpen = null;
    openIssue(t.n);
    return;
  }
  if (state.jira?.tickets.some((x) => x.key === t.key) && t.key) {
    pendingOpen = null;
    hooks.openTicket(t.key);
    return;
  }
  const issue = state.board?.issues.find((i) => i.jira === t.key);
  if (issue) {
    pendingOpen = null;
    openIssue(issue.number);
  } else if (state.fresh.board === state.slug) {
    pendingOpen = null;
    toast(`${t.key} ist in diesem Board nicht zu finden.`);
  }
}

// ---- Hollr's overlay (`peek=1`, the `peek` event): a ticket opened from a chat shows over it – only its details,
// the frame's full width. The board stays underneath, hidden, and comes back as it was (project, view) when the
// overlay ends; going to the board instead (`keep`) leaves the ticket open there.

/** the board as it was when the overlay began */
let peek: { slug: string; view: View } | null = null;
/** the overlay's end was asked for (a jump into the board also closes the panel: one request) */
let peekAsked = false;
const peekEmpty = h("div", { class: "peek-empty" }, "Ticket wird geladen …");
document.body.append(peekEmpty);

function startPeek(): void {
  // the board's own details stay out of the overlay (they don't come back with the board: their state is gone)
  if (!peek) closeSidebar();
  peek ??= { slug: state.slug, view: state.view };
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
  if (was.slug && was.slug !== state.slug) {
    useSlug(was.slug);
    last.board = 0;
    last.jira = 0;
    last.queues = 0;
  }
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
pickSlug();
show(showRuns ? "runs" : state.view);
if (initial) setQuery(initial);
if (peekLink) startPeek();
if (linked) openTicket(linked);
