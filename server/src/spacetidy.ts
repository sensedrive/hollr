/**
 * The tidy pass over the spaces Hollr opens for Sandcastle runs and grills – run in the background from the `spaces`
 * gate command, at most once a minute (sandcastle.ts `tidy`):
 * - a grill's space closes once the grill is done (its flow ended ok) and has been quiet for a few minutes – the
 *   space only (sessions end), never a folder; a space the user added tabs to, is looking at or that still works stays;
 * - a run's worktree (its batch flow's `worktree`) counts as a run space: listed under „Sandcastle & Grills“;
 * - a run's session and worktree are linked by the run (its flow id), so the apps show them as one entry; the link
 *   carries the flow's outcome once it ended, so the apps file a run that is through – aborted without a PR, or with a
 *   session still spinning on a watcher it never stopped – under done instead of running;
 * - run spaces carry their tickets and pull request in the name (`Sandcastle tendr · PR 3772 · TENDR-1110 TENDR-1128`,
 *   `PR 3717 · TENDR-1111 Stopps als erster Abschnitt`) – only while they still have the name herdr or Hollr gave them;
 * - a day after its PR was merged, a run tidies up: its worktree is removed with its local branch (the gate first
 *   checks nothing unsaved and nothing beyond the PR is in it) and its session space closes.
 * Pure: the gate gathers spaces, flows, runs, grills and PR states and applies the plan.
 */
import { type Flow, flowPr } from "./flows";
import { type Grill, KEY_RE, parseGrillLabel } from "./grills";
import type { SpaceOrigin, SpacePr, SpaceRun } from "./spaceorigins";

/** a done grill's space stays this long after its last activity (time to read the report) */
export const GRILL_GRACE_MS = 5 * 60_000;
/** a merged run's spaces stay this long after the merge */
export const MERGED_GRACE_MS = 24 * 3600_000;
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
  isWorktree: boolean;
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

/** A pull request as GitHub has it (`gh pr view`). */
export interface PrState {
  state: "open" | "merged" | "closed";
  title: string;
  mergedAt: string | null;
  /** the commit the PR ended on: a worktree beyond it holds work the PR doesn't */
  head: string | null;
}

export const prKey = (slug: string, n: number) => `${slug}#${n}`;

export interface TidyInput {
  spaces: TidySpace[];
  /** batch flows of the projects' repos, newest first per repo – also ones days old */
  flows: TidyFlow[];
  runs: TidyRun[];
  grills: Grill[];
  /** the names Hollr last gave spaces */
  labels: Map<string, string>;
  /** the runs spaces were linked to in earlier passes (a session keeps its run after its agent ended) */
  links: Map<string, SpaceRun>;
  /** `prKey` → what GitHub says */
  prStates: Map<string, PrState>;
  now: number;
}

export interface TidyPlan {
  close: { ws: string; label: string }[];
  /** run worktrees to remove with their local branch, once the gate checked them */
  remove: { ws: string; label: string; root: string; head: string }[];
  rename: { ws: string; label: string }[];
  origins: { ws: string; origin: SpaceOrigin }[];
  prs: { ws: string; pr: SpacePr }[];
  runs: { ws: string; run: SpaceRun }[];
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

/** A one-ticket PR's title as `KEY Title` („✨ TENDR-1111: Stopps …“ → „TENDR-1111 Stopps …“); null otherwise. */
export function ticketTitle(prTitle: string | undefined): string | null {
  const m = /^[^A-Za-z]*([A-Z][A-Z0-9]+-\d+):\s*(.+)$/u.exec(prTitle ?? "");
  return m ? `${m[1]} ${m[2]}` : null;
}

/** Text within `max` characters: cut after a whole word with „…“, never mid-word. */
export function cutAtWord(text: string, max: number): string {
  if (text.length <= max) return text;
  const room = text.slice(0, max - 1);
  const at = room.lastIndexOf(" ");
  return `${at > 0 ? room.slice(0, at + 1) : room}…`;
}

/** A run worktree's name, the PR in front: a one-ticket PR's title, else herdr's (the branch) when it names a
 *  ticket, else the tickets. */
export function runWorktreeLabel(
  branchName: string,
  tickets: string[],
  pr: number | null,
  prTitle?: string,
): string {
  const head = pr ? `PR ${pr} · ` : "";
  const body =
    ticketTitle(prTitle) ??
    (/[A-Z][A-Z0-9]+-\d+/.test(branchName) || !tickets.length
      ? branchName
      : fitList(tickets, LABEL_MAX - head.length));
  return cutAtWord(`${head}${body}`, LABEL_MAX);
}

const runId = (f: Flow) => f.id || f.file;
/** A space's link to its run, with the flow's outcome and end once it ended. */
const linkTo = (f: Flow, project: string, kind: SpaceRun["kind"]): SpaceRun => {
  const end = f.endedAt || f.updatedAt;
  return {
    id: runId(f),
    project,
    kind,
    ...(f.outcome ? { outcome: f.outcome } : {}),
    ...(f.outcome && end ? { endedAt: end } : {}),
  };
};

export function planTidy(a: TidyInput): TidyPlan {
  const plan: TidyPlan = { close: [], remove: [], rename: [], origins: [], prs: [], runs: [] };
  const byId = new Map(a.spaces.map((s) => [s.id, s]));
  const byRoot = new Map(a.spaces.map((s) => [s.root, s]));
  const name = (sp: TidySpace, want: string, defaults: string[]) => {
    const ours = sp.label === a.labels.get(sp.id) || defaults.includes(sp.label);
    if (ours && want && want !== sp.label) plan.rename.push({ ws: sp.id, label: want });
  };
  /** not while it works, waits for the user, is in front or got more tabs */
  const quiet = (sp: TidySpace) =>
    sp.status !== "working" && sp.status !== "blocked" && !sp.focused && sp.paneCount <= 1;

  // finished grills
  for (const sp of a.spaces) {
    const g = parseGrillLabel(sp.label);
    if (!g || (sp.origin && sp.origin !== "grill") || !quiet(sp) || sp.group) continue;
    const done = a.grills.find(
      (x) =>
        x.status === "done" &&
        (g.n !== null ? x.n === g.n : g.key !== null && x.key === g.key) &&
        (!g.key || !x.key || x.key === g.key),
    );
    if (!done) continue;
    const last = Date.parse(done.updatedAt ?? done.startedAt ?? "");
    if (Number.isFinite(last) && a.now - last >= GRILL_GRACE_MS)
      plan.close.push({ ws: sp.id, label: sp.label });
  }

  // every run's pull request, with what GitHub says about it
  const prOf = (f: Flow | null, slug: string | null, n: number | null): SpacePr | null => {
    const num = (f && flowPr(f)) ?? n;
    if (!num) return null;
    const url = f?.stages.find((s) => s.stage === "pr")?.data.url;
    const link =
      typeof url === "string" && /^https:\/\//.test(url)
        ? url
        : slug
          ? `https://github.com/${slug}/pull/${num}`
          : null;
    if (!link) return null;
    const st = slug ? a.prStates.get(prKey(slug, num)) : undefined;
    return {
      n: num,
      url: link,
      ...(st ? { state: st.state, title: st.title } : {}),
      ...(st?.mergedAt ? { mergedAt: st.mergedAt } : {}),
    };
  };
  const runPr = new Map<string, { pr: SpacePr; head: string | null }>();
  for (const { slug, flow } of a.flows) {
    const pr = prOf(flow, slug, null);
    if (pr && !runPr.has(runId(flow)))
      runPr.set(runId(flow), { pr, head: a.prStates.get(prKey(slug, pr.n))?.head ?? null });
  }
  const mergedLongAgo = (pr: SpacePr | undefined) =>
    pr?.state === "merged" && !!pr.mergedAt && a.now - Date.parse(pr.mergedAt) >= MERGED_GRACE_MS;
  const handled = new Set<string>();

  // run worktrees: the newest flow per folder
  const seen = new Set<string>();
  for (const { project, flow } of a.flows) {
    if (!flow.worktree || seen.has(flow.worktree)) continue;
    seen.add(flow.worktree);
    const sp = byRoot.get(flow.worktree);
    if (!sp || (sp.origin && sp.origin !== "sandcastle")) continue;
    handled.add(sp.id);
    if (sp.origin !== "sandcastle") plan.origins.push({ ws: sp.id, origin: "sandcastle" });
    plan.runs.push({ ws: sp.id, run: linkTo(flow, project, "worktree") });
    const known = runPr.get(runId(flow));
    if (known) plan.prs.push({ ws: sp.id, pr: known.pr });
    const branchName = flow.branch?.split("/").pop() ?? "";
    if (branchName)
      name(
        sp,
        runWorktreeLabel(branchName, runTickets(flow), known?.pr.n ?? null, known?.pr.title),
        [branchName],
      );
    if (sp.isWorktree && quiet(sp) && mergedLongAgo(known?.pr) && known?.head)
      plan.remove.push({ ws: sp.id, label: sp.label, root: sp.root, head: known.head });
  }

  // run sessions: while their agent lives the run knows its pane; afterwards the link from an earlier pass
  // `ended`: when the run's flow ended (absent: still going, or its flow is older than the flows kept)
  const sessions = new Map<
    string,
    { run: SpaceRun; pr: SpacePr | null; fresh: boolean; ended?: number }
  >();
  const endOf = (f: Flow | null | undefined) => (f?.outcome ? Date.parse(f.updatedAt) : undefined);
  for (const r of a.runs) {
    const sp = r.pane ? byId.get(r.pane.split(":")[0] ?? "") : undefined;
    if (!sp || sp.origin !== "sandcastle" || handled.has(sp.id) || sessions.has(sp.id)) continue;
    const pr = (r.flow && runPr.get(runId(r.flow))?.pr) ?? prOf(r.flow, r.slug, r.pr);
    if (r.flow)
      sessions.set(sp.id, {
        run: linkTo(r.flow, r.project, "session"),
        pr,
        fresh: true,
        ended: endOf(r.flow),
      });
    else if (pr) plan.prs.push({ ws: sp.id, pr });
    name(sp, runSessionLabel(r.project, r.flow ? runTickets(r.flow) : [], pr?.n ?? null), [
      `Sandcastle ${r.project}`,
    ]);
  }
  // a stored link learns its flow's outcome once the flow ended (the session's agent may be long gone)
  const flowById = new Map(a.flows.map(({ flow }) => [runId(flow), flow]));
  for (const [ws, run] of a.links)
    if (run.kind === "session" && byId.has(ws) && !handled.has(ws) && !sessions.has(ws)) {
      const flow = flowById.get(run.id);
      const now = flow ? linkTo(flow, run.project, "session") : run;
      sessions.set(ws, {
        run: now,
        pr: runPr.get(run.id)?.pr ?? null,
        fresh: now.outcome !== run.outcome || now.endedAt !== run.endedAt,
        ended: endOf(flow),
      });
    }
  // a run that ended without a pull request (failed, aborted) a day ago: nothing comes of its session any more –
  // it closes like one whose PR was merged. A link whose flow is gone already ended longer ago than that.
  const endedLongAgo = (s: { run: SpaceRun; pr: SpacePr | null; ended?: number }) =>
    !!s.run.outcome &&
    s.run.outcome !== "ok" &&
    !s.pr &&
    (s.ended === undefined || a.now - s.ended >= MERGED_GRACE_MS);
  for (const [ws, s] of sessions) {
    if (s.fresh) plan.runs.push({ ws, run: s.run });
    if (s.pr) plan.prs.push({ ws, pr: s.pr });
    const sp = byId.get(ws);
    if (sp && quiet(sp) && !sp.group && (mergedLongAgo(s.pr ?? undefined) || endedLongAgo(s)))
      plan.close.push({ ws, label: sp.label });
  }
  return plan;
}
