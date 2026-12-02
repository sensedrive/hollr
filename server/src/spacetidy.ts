/**
 * The tidy pass over the spaces Hollr opens for Sandcastle runs and grills – run in the background from the `spaces`
 * gate command, at most once a minute (sandcastle.ts `tidy`):
 * - a grill's space closes once the grill is done (its flow ended ok) and has been quiet for a few minutes – the
 *   space only (sessions end), never a folder; a space the user added tabs to, is looking at or that still works stays;
 * - a run's worktree (its batch flow's `worktree`) counts as a run space: listed under „Sandcastle & Grills“;
 * - run spaces carry their tickets and pull request in the name (`Sandcastle tendr · PR 3772 · TENDR-1110 TENDR-1128`,
 *   `PR 3717 · TENDR-1111-tour-stopps-oben`) – only while they still have the name herdr or Hollr gave them.
 * Pure: the gate gathers spaces, flows, runs and grills and applies the plan.
 */
import { type Flow, flowPr } from "./flows";
import { type Grill, KEY_RE, parseGrillLabel } from "./grills";
import type { SpaceOrigin, SpacePr } from "./spaceorigins";

/** a done grill's space stays this long after its last activity (time to read the report) */
export const GRILL_GRACE_MS = 5 * 60_000;
const LABEL_MAX = 56;
/** herdr labels of new sessions (herdr.ts newChat) */
const START_LABEL_MAX = 40;

export interface TidySpace {
  id: string;
  label: string;
  root: string;
  /** herdr's agent status of the space */
  status: string;
  focused: boolean;
  paneCount: number;
  /** recorded or from the label (spaceorigins.ts) */
  origin?: SpaceOrigin;
  /** a repo's main space with worktree spaces: closing it would close those too */
  group: boolean;
}

export interface TidyFlow {
  project: string;
  slug: string;
  flow: Flow;
}

export interface TidyRun {
  project: string;
  slug: string | null;
  /** the run's omp session */
  pane: string | null;
  pr: number | null;
  flow: Flow | null;
}

export interface TidyInput {
  spaces: TidySpace[];
  /** batch flows of the projects' repos, newest first per repo – also ones days old */
  flows: TidyFlow[];
  runs: TidyRun[];
  grills: Grill[];
  /** the names Hollr last gave spaces */
  labels: Map<string, string>;
  now: number;
}

export interface TidyPlan {
  close: { ws: string; label: string }[];
  rename: { ws: string; label: string }[];
  origins: { ws: string; origin: SpaceOrigin }[];
  prs: { ws: string; pr: SpacePr }[];
}

/** `items` joined with spaces as far as `room` allows, the rest counted: `TENDR-1 TENDR-2 +3`. */
export function fitList(items: string[], room: number): string {
  let out = "";
  for (let i = 0; i < items.length; i++) {
    const next = out ? `${out} ${items[i]}` : (items[i] ?? "");
    const rest = items.length - i - 1;
    if (out && next.length + (rest ? ` +${rest}`.length : 0) > room)
      return `${out} +${items.length - i}`;
    out = next;
  }
  return out;
}

/** The Jira tickets a run builds: the flow's own ticket, else the keys in its tasks' titles („… (TENDR-1128)“);
 *  without any, the issue numbers. */
export function runTickets(f: Flow): string[] {
  if (f.ticket && KEY_RE.test(f.ticket)) return [f.ticket];
  const keys: string[] = [];
  for (const a of f.assignments)
    for (const m of (a.title ?? "").matchAll(/\(([A-Z][A-Z0-9]+-\d+)\)/g))
      if (m[1] && !keys.includes(m[1])) keys.push(m[1]);
  return keys.length ? keys : f.assignments.map((a) => `#${a.id}`);
}

/** The name a board run's session starts with: its tickets (issue numbers) as far as herdr's 40 characters go. */
export function runStartLabel(project: string, issues: number[]): string {
  const head = `Sandcastle ${project}`;
  const label = issues.length
    ? `${head} · ${fitList(
        issues.map((n) => `#${n}`),
        START_LABEL_MAX - head.length - 3,
      )}`
    : head;
  return label.slice(0, START_LABEL_MAX);
}

export function runSessionLabel(project: string, tickets: string[], pr: number | null): string {
  const base = [`Sandcastle ${project}`, ...(pr ? [`PR ${pr}`] : [])].join(" · ");
  return tickets.length ? `${base} · ${fitList(tickets, LABEL_MAX - base.length - 3)}` : base;
}

/** A run worktree's name: herdr's (the branch) when it names a ticket, else the tickets – with the PR in front. */
export function runWorktreeLabel(branchName: string, tickets: string[], pr: number | null): string {
  const head = pr ? `PR ${pr} · ` : "";
  const body =
    /[A-Z][A-Z0-9]+-\d+/.test(branchName) || !tickets.length
      ? branchName
      : fitList(tickets, LABEL_MAX - head.length);
  return `${head}${body}`.slice(0, LABEL_MAX);
}

function prOf(f: Flow | null, slug: string | null, n: number | null): SpacePr | null {
  const url = f?.stages.find((s) => s.stage === "pr")?.data.url;
  const num = (f && flowPr(f)) ?? n;
  if (!num) return null;
  if (typeof url === "string" && /^https:\/\//.test(url)) return { n: num, url };
  return slug ? { n: num, url: `https://github.com/${slug}/pull/${num}` } : null;
}

export function planTidy(a: TidyInput): TidyPlan {
  const plan: TidyPlan = { close: [], rename: [], origins: [], prs: [] };
  const byId = new Map(a.spaces.map((s) => [s.id, s]));
  const byRoot = new Map(a.spaces.map((s) => [s.root, s]));
  const name = (sp: TidySpace, want: string, defaults: string[]) => {
    const ours = sp.label === a.labels.get(sp.id) || defaults.includes(sp.label);
    if (ours && want && want !== sp.label) plan.rename.push({ ws: sp.id, label: want });
  };

  // finished grills
  for (const sp of a.spaces) {
    const g = parseGrillLabel(sp.label);
    if (!g || (sp.origin && sp.origin !== "grill")) continue;
    if (sp.status === "working" || sp.status === "blocked" || sp.focused || sp.group || sp.paneCount > 1)
      continue;
    const done = a.grills.find(
      (x) =>
        x.status === "done" &&
        (g.n !== null ? x.n === g.n : g.key !== null && x.key === g.key) &&
        (!g.key || !x.key || x.key === g.key),
    );
    if (!done) continue;
    const quiet = Date.parse(done.updatedAt ?? done.startedAt ?? "");
    if (Number.isFinite(quiet) && a.now - quiet >= GRILL_GRACE_MS)
      plan.close.push({ ws: sp.id, label: sp.label });
  }

  // run worktrees: the newest flow per folder
  const seen = new Set<string>();
  const worktreeSpaces = new Set<string>();
  for (const { slug, flow } of a.flows) {
    if (!flow.worktree || seen.has(flow.worktree)) continue;
    seen.add(flow.worktree);
    const sp = byRoot.get(flow.worktree);
    if (!sp || (sp.origin && sp.origin !== "sandcastle")) continue;
    worktreeSpaces.add(sp.id);
    if (sp.origin !== "sandcastle") plan.origins.push({ ws: sp.id, origin: "sandcastle" });
    const pr = prOf(flow, slug, null);
    if (pr) plan.prs.push({ ws: sp.id, pr });
    const branchName = flow.branch?.split("/").pop() ?? "";
    if (branchName) name(sp, runWorktreeLabel(branchName, runTickets(flow), pr?.n ?? null), [branchName]);
  }

  // run sessions: while their agent lives, the run knows its pane
  for (const r of a.runs) {
    const sp = r.pane ? byId.get(r.pane.split(":")[0] ?? "") : undefined;
    if (!sp || sp.origin !== "sandcastle" || worktreeSpaces.has(sp.id)) continue;
    const pr = prOf(r.flow, r.slug, r.pr);
    if (pr) plan.prs.push({ ws: sp.id, pr });
    name(sp, runSessionLabel(r.project, r.flow ? runTickets(r.flow) : [], pr?.n ?? null), [
      `Sandcastle ${r.project}`,
    ]);
  }
  return plan;
}
