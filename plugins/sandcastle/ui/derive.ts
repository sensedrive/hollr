/** Board facts derived from the state, shared by Laufplan, Tickets, details panels and Läufe. Cheap: recomputed per render. */
import { grillFamilies, type TicketGrill, ticketGrills } from "./grill";
import { type TicketRun, ticketRuns } from "./model";
import { allTracks, type PlanMachine, type PlanTrack, planMachines } from "./plan";
import { currentProject, projectOn, state } from "./state";
import type { Family, Issue, Project, TicketFlags } from "./types";

export interface Derived {
  project: Project | undefined;
  issues: Map<number, Issue>;
  /** the Laufplan: every machine with its run tracks (own machine first) */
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

/** Paired machines in lane order: own machine first, then by name. */
export const machinesInOrder = () => [...state.servers].sort((a, b) => Number(b.self) - Number(a.self) || a.label.localeCompare(b.label, "de"));

export function derive(): Derived {
  const board = state.board;
  const issues = new Map<number, Issue>();
  for (const i of board?.issues ?? []) issues.set(i.number, i);
  const open = new Set([...issues.values()].filter((i) => i.state === "open").map((i) => i.number));
  const plan = planMachines({
    slug: state.slug,
    servers: machinesInOrder(),
    checkout: (id) => !!projectOn(id),
    known: (id) => state.fresh.projects.has(id),
    statuses: state.statuses,
    queues: state.queues,
    issues,
    tickets: state.jira?.tickets ?? [],
    oldGates: state.oldGates,
  });
  const trackOf = new Map<number, PlanTrack>();
  for (const t of allTracks(plan)) for (const s of t.segments) for (const x of s.stories) for (const n of x.ns) trackOf.set(n, t);
  return {
    project: currentProject(),
    issues,
    plan,
    trackOf,
    runs: ticketRuns(state.statuses, state.slug),
    open,
    stories: new Map((board?.stories ?? []).map((s) => [s.number, s.title])),
    grills: ticketGrills(state.statuses, state.slug, new Map([...issues.values()].flatMap((i) => (i.jira ? [[i.jira, i.number] as const] : [])))),
    families: grillFamilies(state.jira?.tickets ?? []),
  };
}

/** Per-issue test flags: the run's copy while it has the issue, else its machine's queue file. */
export function flagsOf(d: Derived, n: number): TicketFlags | null {
  const fromRun = d.runs.get(n)?.issue.flags;
  if (fromRun) return fromRun;
  const server = d.trackOf.get(n)?.server.id;
  return (server && state.queues.get(server)?.tickets[String(n)]) || null;
}

/** Open tickets this one waits for (the loop skips it until they are closed). */
export const openBlockers = (d: Derived, issue: Issue) => issue.blockedBy.filter((b) => b !== issue.number && d.open.has(b));
