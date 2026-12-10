/**
 * Shared state of the views plus the last-known data in localStorage, so a reopened board paints at once from the
 * previous answers and only then catches up with the network (no blocking spinner after the first paint).
 */
import { api, apiKeepalive, machineModels } from "./api";
import type { BoardData, JiraBoardData, MachineModels, Project, QueueState, Server, StartOverride, Status } from "./types";

/** Laufplan (default), the JIRA tickets, the lul-workr versions, and the run logs (reached from Story-Details). */
export type View = "plan" | "tickets" | "versions" | "runs";

/** What the Läufe view shows on the right: a ticket's or a run's log. */
export interface LogSelection {
  server: string;
  run: string;
  n: number | null;
  path: string | null;
}

export const state = {
  servers: [] as Server[],
  /** server id → its lul-workr projects (gate `projects`) */
  machineProjects: new Map<string, Project[]>(),
  /** projects of the plugin's own machine (/api/projects), the first source of the project list */
  localProjects: [] as Project[],
  /** the project chips: selected slugs, empty = all projects (`visibleProjects`) */
  filter: [] as string[],
  view: "plan" as View,
  /** slug → its GitHub board */
  boards: new Map<string, BoardData>(),
  statuses: new Map<string, Status>(),
  statusErrors: new Map<string, string>(),
  /** slug → server id → the project's queue file on that machine */
  queues: new Map<string, Map<string, QueueState>>(),
  query: "",
  selection: null as LogSelection | null,
  /** grill shown on the right of „Läufe“ instead of a log (machine + grill id); exclusive with `selection` */
  grillSel: null as { server: string; id: string } | null,
  /** machines whose gate answered „Unbekannte Operation“ for `advance` (older hollr) */
  oldGates: new Set<string>(),
  /** server id → the machine's models as last answered (gate `settings`); null: its hollr has no such gate */
  machineModels: new Map<string, MachineModels | null>(),
  /** machines whose hollr has no `settings` gate: their forms, and what „Lauf einstellen“ stores, are as before it */
  noSettingsGate: new Set<string>(),
  /** `pickKey(server, slug)` → the model and level picked in „Lauf einstellen“ for the session of that machine's next
   *  start of the project from this board – one start, never stored */
  runSessionPicks: new Map<string, StartOverride>(),
  /** slug → its JIRA tickets with their GitHub family and drift */
  jiras: new Map<string, JiraBoardData>(),
  /** no JIRA access stored on this machine (409 jira-missing) */
  jiraMissing: false,
  /** slug → why its last JIRA board load failed (no project key, JIRA down …) */
  jiraErrors: new Map<string, string>(),
  /** this machine's project list was answered in this page's life (the cached one may be stale) */
  localFresh: false,
  /** what this page read from the network (cached copies may be stale): the slugs whose board answered, the
   *  machines whose project list answered, `pickKey(server, slug)` of every queue file that answered, the machines
   *  whose run status answered */
  fresh: { boards: new Set<string>(), projects: new Set<string>(), queues: new Set<string>(), statuses: new Set<string>() },
};

/** All known projects by slug: the own machine's first, then what other machines add. */
export function projects(): Project[] {
  const out = new Map<string, Project>();
  for (const p of state.localProjects) if (!p.error) out.set(p.slug, p);
  for (const list of state.machineProjects.values()) for (const p of list) if (!p.error && !out.has(p.slug)) out.set(p.slug, p);
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name, "de"));
}

/** The projects the chips select, in `projects()` order: all when none is selected or none of the selected exists. */
export function visibleProjects(): Project[] {
  const all = projects();
  const picked = all.filter((p) => state.filter.includes(p.slug));
  return picked.length ? picked : all;
}

/** The project the single-project views (Laufplan, Tickets, details) show until they show every visible one. */
export const viewSlug = (): string => visibleProjects()[0]?.slug ?? "";

/** The project as checked out on a given machine (root, agents and support differ per machine). */
export const projectOn = (server: string, slug: string) =>
  state.machineProjects.get(server)?.find((p) => p.slug === slug && !p.error);

/** Machines that have the repo checked out = its Sandcastle lanes; own machine first. */
export function laneServers(slug: string): Server[] {
  return state.servers
    .filter((s) => projectOn(s.id, slug))
    .sort((a, b) => Number(b.self) - Number(a.self) || a.label.localeCompare(b.label, "de"));
}

/** Key of what is per machine and project (`runSessionPicks`, `fresh.queues`). */
export const pickKey = (server: string, slug: string) => `${server}\u0001${slug}`;

/** The project's queue file on a machine as last known. */
export const queueOf = (slug: string, server: string): QueueState | undefined => state.queues.get(slug)?.get(server);

export function setQueue(slug: string, server: string, q: QueueState): void {
  const m = state.queues.get(slug);
  if (m) m.set(server, q);
  else state.queues.set(slug, new Map([[server, q]]));
}

export const serverLabel = (id: string) => state.servers.find((s) => s.id === id)?.label ?? id;

/**
 * Asks a machine for its models (a start form opens) and keeps the answer as the last known one; a machine that
 * did not answer keeps what it said before.
 */
export async function reloadMachineModels(server: string): Promise<void> {
  const answer = await machineModels(server);
  if (answer === null) return;
  if (answer === "no-gate") state.noSettingsGate.add(server);
  else state.noSettingsGate.delete(server);
  state.machineModels.set(server, answer === "no-gate" ? null : answer);
}

// ---- render hook (app.ts) and cache

export const hooks = {
  /** re-renders what is visible, incrementally */
  render: () => {},
  /** one project's GitHub board anew */
  reloadBoard: async (_slug: string): Promise<void> => {},
  reloadStatus: async (): Promise<void> => {},
  /** the queue files of one project on every machine */
  reloadQueues: async (_slug: string): Promise<void> => {},
  /** one machine's project list anew (its lul-workr ranges after an update); `rescan`: the machine scans its folders
   *  again (a clone or pull just finished) */
  reloadProjects: async (_server: string, _rescan?: boolean): Promise<void> => {},
  /** the reload button: every source now */
  refresh: () => {},
  show: (_view: View) => {},
  reloadJira: async (_slug: string): Promise<void> => {},
  /** Tickets view + the ticket's details */
  openTicket: (_slug: string, _key: string) => {},
};

// ---- settings (project chips, view, filter, column, start form) – on the plugin server, because the page origin
// changes with every Hollr tunnel and localStorage would start empty each time

let prefs: Record<string, unknown> = {};
let pending: Record<string, unknown> = {};
let prefTimer: ReturnType<typeof setTimeout> | undefined;

/** Before the first paint; a failure keeps the defaults (the board still works). */
export async function loadPrefs(): Promise<void> {
  try {
    prefs = (await api<{ prefs: Record<string, unknown> }>("/api/prefs")).prefs;
  } catch {
    prefs = {};
  }
}

export const prefGet = <T>(key: string): T | null => (prefs[key] as T | undefined) ?? null;

export function prefSet(key: string, value: unknown): void {
  if (JSON.stringify(prefs[key]) === JSON.stringify(value)) return;
  prefs[key] = value;
  pending[key] = value;
  clearTimeout(prefTimer);
  prefTimer = setTimeout(flushPrefs, 200);
}

function flushPrefs(): void {
  clearTimeout(prefTimer);
  if (!Object.keys(pending).length) return;
  const body = pending;
  pending = {};
  apiKeepalive("/api/prefs", body);
}

// the frame may vanish any moment (view switch in Hollr, reload): write what is pending right away
addEventListener("pagehide", flushPrefs);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) flushPrefs();
});

// v5: every project at once – the copies stay per slug, the single project's keys are gone
const PREFIX = "sc.v5.";

export function cacheGet<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function cacheSet(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // quota or private mode: the cache is only a head start
  }
}

// ---- toast

let toastTimer: ReturnType<typeof setTimeout> | undefined;

/** A short message at the bottom; `action` adds a button („Rückgängig“) and keeps it 8 s. */
export function toast(message: string, kind: "error" | "info" = "error", action?: { label: string; run: () => unknown }): void {
  let el = document.getElementById("toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "toast";
    el.setAttribute("role", "status");
    document.body.append(el);
  }
  const box = el;
  box.textContent = message;
  if (action) {
    const btn = document.createElement("button");
    btn.className = "toast-act";
    btn.textContent = action.label;
    btn.addEventListener("click", () => {
      box.classList.remove("show");
      action.run();
    });
    box.append(btn);
  }
  box.className = `show ${kind}${action ? " has-act" : ""}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove("show"), action ? 8000 : kind === "error" ? 7000 : 4000);
}

export const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));
