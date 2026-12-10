/**
 * Board facts derived from the state, shared by Laufplan, Tickets, details panels and Läufe. Cheap: recomputed per
 * render. Issue numbers collide across repos: every map keyed by number stays inside its project's `ProjectView`.
 */
import { grillFamilies, type TicketGrill, ticketGrills } from "./grill";
import { type TicketRun, ticketRuns } from "./model";
import { allTracks, type MachineBlock, machineBlocks, type PlanMachine, type PlanTrack, planMachines } from "./plan";
import { projectOn, projects, queueOf, state, visibleProjects } from "./state";
import type { Family, Issue, Project, TicketFlags } from "./types";

/** One project's board: its issues, its run tracks on every machine, its runs and grills. */
export interface ProjectView {
  slug: string;
  project: Project | undefined;
  issues: Map<number, Issue>;
  /** the project's Laufplan: every machine with its run tracks (own machine first) */
  plan: PlanMachine[];
  /** issue → the track that has it (only what queue files say, plus a live run's children) */
  trackOf: Map<number, PlanTrack>;
  runs: Map<number, TicketRun>;
  open: Set<number>;
  stories: Map<number, string>;
  /** n → the grill to show for it (any machine) */
  grills: Map<number, TicketGrill>;
  /** grill issue n → the GitHub family of its JIRA ticket (the artifacts that say a grill is finished) */
  families: Map<number, Family>;
}

export interface Derived {
  /** every visible project, in `projects()` order */
  views: Map<string, ProjectView>;
  /** every paired machine (lane order) with the visible projects' real tracks and its „Frei“ slots */
  machines: MachineBlock[];
}

/** Paired machines in lane order: own machine first, then by name. */
export const machinesInOrder = () => [...state.servers].sort((a, b) => Number(b.self) - Number(a.self) || a.label.localeCompare(b.label, "de"));

export function projectView(slug: string): ProjectView {
  const board = state.boards.get(slug);
  const jira = state.jiras.get(slug);
  const issues = new Map<number, Issue>();
  for (const i of board?.issues ?? []) issues.set(i.number, i);
  const open = new Set([...issues.values()].filter((i) => i.state === "open").map((i) => i.number));
  const plan = planMachines({
    slug,
    servers: machinesInOrder(),
    checkout: (id) => !!projectOn(id, slug),
    known: (id) => state.fresh.projects.has(id),
    statuses: state.statuses,
    queues: state.queues.get(slug) ?? new Map(),
    issues,
    tickets: jira?.tickets ?? [],
    oldGates: state.oldGates,
  });
  const trackOf = new Map<number, PlanTrack>();
  for (const t of allTracks(plan)) for (const s of t.segments) for (const x of s.stories) for (const n of x.ns) trackOf.set(n, t);
  return {
    slug,
    project: projects().find((p) => p.slug === slug),
    issues,
    plan,
    trackOf,
    runs: ticketRuns(state.statuses, slug),
    open,
    stories: new Map((board?.stories ?? []).map((s) => [s.number, s.title])),
    grills: ticketGrills(state.statuses, slug, new Map([...issues.values()].flatMap((i) => (i.jira ? [[i.jira, i.number] as const] : [])))),
    families: grillFamilies(jira?.tickets ?? []),
  };
}

export function derive(): Derived {
  const views = new Map(visibleProjects().map((p) => [p.slug, projectView(p.slug)]));
  const machines = machineBlocks(
    machinesInOrder(),
    [...views.values()].map((v) => ({ slug: v.slug, name: v.project?.name ?? v.slug, plan: v.plan })),
    // until a machine's project list answers, its „Frei“ says nothing about a missing checkout
    (id) => state.fresh.projects.has(id),
  );
  return { views, machines };
}

/** Per-issue test flags: the run's copy while it has the issue, else its machine's queue file. */
export function flagsOf(v: ProjectView, n: number): TicketFlags | null {
  const fromRun = v.runs.get(n)?.issue.flags;
  if (fromRun) return fromRun;
  const server = v.trackOf.get(n)?.server.id;
  return (server && queueOf(v.slug, server)?.tickets[String(n)]) || null;
}

/** Open tickets this one waits for (the loop skips it until they are closed). */
export const openBlockers = (v: ProjectView, issue: Issue) => issue.blockedBy.filter((b) => b !== issue.number && v.open.has(b));
