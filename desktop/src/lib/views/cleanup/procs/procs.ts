// „Aufräumen · Prozesse“: memory and the processes that take it (`procs` gate, server/src/procs.ts; the calls in
// api.ts). The JSON shapes mirror the server; the grouping, the filter and the bar's parts live here.

export type ProcGroup = "agents" | "dev" | "browser" | "containers" | "other";
export const GROUPS: ProcGroup[] = ["agents", "dev", "browser", "containers", "other"];

export type Pressure = "normal" | "warn" | "critical";

export interface Memory {
  total: number;
  used: number;
  available: number;
  app?: number;
  wired?: number;
  compressed?: number;
  cached?: number;
  swapTotal: number;
  swapUsed: number;
  pressure: Pressure;
}

/** cwd-gone: its folder was deleted (a removed worktree) · orphan: its parent died · no-pane: an agent without its
 *  pane · no-space: a dev server no space has open · zombie: lives on, only its parent can reap it */
export type Leftover = "cwd-gone" | "orphan" | "no-pane" | "no-space" | "zombie";
export type Protection = "self" | "hollr" | "herdr" | "sshd" | "docker" | "system" | "user" | "zombie";

export interface ProcJobView {
  phase: "ending" | "done" | "failed";
  signal: "TERM" | "KILL";
  startedAt: number;
  at: number;
  error?: string;
  left?: number[];
}

export interface ProcEntry {
  pid: number;
  started: number;
  group: ProcGroup;
  name: string;
  command: string;
  rss: number;
  cpu: number;
  uptime: number;
  count: number;
  members: { pid: number; rss: number; name: string }[];
  cwd?: string;
  project?: string;
  space?: { id: string; label: string };
  pane?: string;
  title?: string;
  ports: number[];
  service?: string;
  daemon?: boolean;
  /** the agent of an open session: ending it is said loudly */
  session?: boolean;
  detached?: boolean;
  leftover?: Leftover;
  protected?: Protection;
  ppid?: number;
  job?: ProcJobView;
}

export interface ContainerStack {
  name: string;
  compose?: string;
  containers: number;
  rss: number;
  cpu: number;
  ports: number[];
  uptime?: number;
}

export interface ProcJob extends ProcJobView {
  pid: number;
  started: number;
  name: string;
  rss: number;
}

export interface ProcsScan {
  host: string;
  at: number;
  platform: string;
  memory: Memory;
  groups: Record<ProcGroup, { rss: number; count: number }>;
  entries: ProcEntry[];
  containers: ContainerStack[];
  dockerVm?: number;
  jobs: ProcJob[];
}

/** Alle · Verwaist · one group */
export type ProcFilter = "all" | "leftover" | ProcGroup;

export const matches = (e: ProcEntry, f: ProcFilter) => f === "all" || (f === "leftover" ? !!e.leftover : e.group === f);

/** the rows of a group (biggest first) and its numbers over the whole machine (rows show only the big „other“ ones);
 *  the groups by what they take – on workr the containers come first – „Sonstige“ always last */
export interface GroupView {
  id: ProcGroup;
  rows: ProcEntry[];
  rss: number;
  count: number;
}

export function groupsOf(scan: Pick<ProcsScan, "entries" | "groups">, filter: ProcFilter): GroupView[] {
  return GROUPS.map((id) => ({
    id,
    rows: scan.entries.filter((e) => e.group === id && matches(e, filter)).sort((a, b) => b.rss - a.rss),
    rss: scan.groups[id]?.rss ?? 0,
    count: scan.groups[id]?.count ?? 0,
  })).sort((a, b) => Number(a.id === "other") - Number(b.id === "other") || b.rss - a.rss);
}

/** the chips' counts: rows per group, leftovers */
export function filterCounts(entries: ProcEntry[]): Record<ProcFilter, number> {
  const out = { all: entries.length, leftover: 0, agents: 0, dev: 0, browser: 0, containers: 0, other: 0 } as Record<ProcFilter, number>;
  for (const e of entries) {
    out[e.group]++;
    if (e.leftover) out.leftover++;
  }
  return out;
}

/** bytes the leftovers would free */
export const leftoverRss = (entries: ProcEntry[]) => entries.reduce((n, e) => n + (e.leftover ? e.rss : 0), 0);

/**
 * The memory bar: the groups' RSS, then what the system itself holds (used minus the groups: kernel, wired, compressed
 * – RSS counts shared pages more than once, so the groups are scaled down when they add up to more than used), then
 * what is available.
 */
export function memoryParts(m: Memory, groups: ProcsScan["groups"]): { id: ProcGroup | "system" | "available"; bytes: number }[] {
  const sum = GROUPS.reduce((n, g) => n + (groups[g]?.rss ?? 0), 0);
  const scale = sum > m.used && sum > 0 ? m.used / sum : 1;
  const parts: { id: ProcGroup | "system" | "available"; bytes: number }[] = GROUPS.map((g) => ({ id: g, bytes: (groups[g]?.rss ?? 0) * scale }));
  parts.push({ id: "system", bytes: Math.max(0, m.used - sum * scale) });
  parts.push({ id: "available", bytes: m.available });
  return parts;
}

/** a ports list for a line: the first few and how many more */
export function portsText(ports: number[], room = 3): { shown: number[]; more: number } {
  return { shown: ports.slice(0, room), more: Math.max(0, ports.length - room) };
}

/** where an entry belongs, for its row and the confirmation: „tendr · 3653“ */
export const placeOf = (e: Pick<ProcEntry, "project" | "space">) => e.project ?? e.space?.label ?? "";
