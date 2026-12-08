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
  /** projects of the plugin's own machine (/api/projects), the first source for the select */
  localProjects: [] as Project[],
  slug: "",
  view: "plan" as View,
  board: null as BoardData | null,
  statuses: new Map<string, Status>(),
  statusErrors: new Map<string, string>(),
  /** server id → queue file of the selected repo on that machine */
  queues: new Map<string, QueueState>(),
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
  /** server id → the model and level picked in „Lauf einstellen“ for the session of that machine's next start of
   *  `slug` from this board – one start, never stored */
  runSessionPicks: new Map<string, StartOverride & { slug: string }>(),
  /** JIRA tickets of the selected project with their GitHub family and drift */
  jira: null as JiraBoardData | null,
  /** no JIRA access stored on this machine (409 jira-missing) */
  jiraMissing: false,
  /** the last JIRA board load failed (no project key, JIRA down …) */
  jiraError: null as string | null,
  /** this machine's project list was answered in this page's life (the cached one may be stale) */
  localFresh: false,
  /** what this page read from the network (cached copies may be stale): the slug whose board answered, the
   *  machines whose project list, whose queue file of the selected repo and whose run status answered */
  fresh: { board: "", projects: new Set<string>(), queues: new Set<string>(), statuses: new Set<string>() },
};

/** All known projects by slug: the own machine's first, then what other machines add. */
export function projects(): Project[] {
  const out = new Map<string, Project>();
  for (const p of state.localProjects) if (!p.error) out.set(p.slug, p);
  for (const list of state.machineProjects.values()) for (const p of list) if (!p.error && !out.has(p.slug)) out.set(p.slug, p);
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name, "de"));
}

export const currentProject = () => projects().find((p) => p.slug === state.slug);

/** The project as checked out on a given machine (root, agents and support differ per machine). */
export const projectOn = (server: string, slug = state.slug) =>
  state.machineProjects.get(server)?.find((p) => p.slug === slug && !p.error);

/** Machines that have the selected repo checked out = the Sandcastle lanes; own machine first. */
export function laneServers(): Server[] {
  return state.servers
    .filter((s) => projectOn(s.id))
    .sort((a, b) => Number(b.self) - Number(a.self) || a.label.localeCompare(b.label, "de"));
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
  reloadBoard: async (): Promise<void> => {},
  reloadStatus: async (): Promise<void> => {},
  reloadQueues: async (): Promise<void> => {},
  /** one machine's project list anew (its lul-workr ranges after an update); `rescan`: the machine scans its folders
   *  again (a clone or pull just finished) */
  reloadProjects: async (_server: string, _rescan?: boolean): Promise<void> => {},
  /** the reload button: every source now */
  refresh: () => {},
  show: (_view: View) => {},
  reloadJira: async (): Promise<void> => {},
  /** Tickets view + the ticket's details */
  openTicket: (_key: string) => {},
};

// ---- settings (project, view, filter, column, start form) – on the plugin server, because the page origin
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

// v4: queue files carry run tracks – an older copy would show every machine as „hollr veraltet“ until it answers
const PREFIX = "sc.v4.";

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
