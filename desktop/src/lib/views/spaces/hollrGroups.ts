// The sidebar's „Läufe & Grills“ mode: one entry per Sandcastle run (its session and worktree spaces share `run.id`),
// per grill, per leftover session – of every machine in scope in one list, sorted by where they stand instead of
// herdr's order:
//   waiting – a session of it waits for you (question, Freigabe), or the run/grill reports it waits
//   active  – works, a run without its PR yet, a grill still going
//   review  – the run's PR is open
//   done    – the PR is merged or closed, the grill finished (the server tidies these up, spacetidy.ts)
//   older   – „Sandcastle …“ sessions no run is known for any more
// The list shows them by kind (byKind): what waits for you on top, then the runs, then the grills.
// A run whose flow ended (its spaces' `run.outcome`) is through: a session of it that still works – spinning on a
// watcher it never stopped, a follow-up – no longer makes it run, and without a PR it is done (aborted or not).
// The server's `sandcastle` gate (op status) adds what the spaces don't know: a grill's step, a run's progress.
import type { FullSpace } from "./spaces";

export type HollrSection = "waiting" | "active" | "review" | "done" | "older";
export const HOLLR_SECTIONS: readonly HollrSection[] = ["waiting", "active", "review", "done", "older"];

/** A run as the `sandcastle` gate reports it (server/src/sandcastle.ts `Run`) – the fields used here. */
export interface LiveRun {
  slug: string | null;
  pane: string | null;
  cwd: string;
  branch: string;
  status: "running" | "waiting" | "loop-ended" | "ended";
  progress: { total: number; merged: number };
  issues: { n: number; title: string | null }[];
  pr: number | null;
  /** its batch flow: the stage running now (worktree, sandcastle, checks, pr, deploy, testplan), the loop's round */
  flow: { id: string; file: string; iteration: { n: number } | null; current: string | null; stages: { stage: string }[] } | null;
}

/** A grill as the `sandcastle` gate reports it (server/src/grills.ts `Grill`) – the fields used here. */
export interface LiveGrill {
  slug: string | null;
  n: number | null;
  key: string | null;
  pane: string | null;
  status: "running" | "waiting" | "idle" | "done" | "ended";
  /** the first step not done, 1–7; 8 when all are done; null without a flow */
  step: number | null;
  steps: { label: string }[] | null;
}

export interface SandcastleLive {
  runs: LiveRun[];
  grills: LiveGrill[];
}

export interface HollrEntry {
  key: string;
  /** the machine it runs on */
  server: string;
  kind: "run" | "grill" | "session";
  /** all its spaces – the session first */
  spaces: FullSpace[];
  /** the session first; its row menu acts on it */
  primary: FullSpace;
  /** what a click opens: while the run goes (or a session of it asks you something) the session, once its flow ended
   *  the worktree – the PR's branch; the session sits in the repo's main folder, which is on main */
  opens: FullSpace;
  /** the run's worktree space, when it has one besides the session */
  worktree?: FullSpace;
  pr?: FullSpace["pr"];
  /** the worktree's (else the session's) name without Hollr's „Sandcastle <project> · “ / „Grill “ prefix */
  name: string;
  project?: string;
  section: HollrSection;
  /** the run's flow ended with this; a grill ended before its last step: aborted */
  outcome?: "ok" | "failed" | "aborted";
  run?: LiveRun;
  grill?: LiveGrill;
}

const projectOf = (sp: FullSpace) => sp.run?.project ?? /^Sandcastle (\S+)/.exec(sp.label)?.[1] ?? sp.repo;

/** The machine's entries. `statusOf` is the sidebar's live status of a space; `panesOf` its sessions' pane ids. */
export function hollrEntries(
  server: string,
  spaces: FullSpace[],
  statusOf: (sp: FullSpace) => string,
  live?: SandcastleLive,
  panesOf: (sp: FullSpace) => string[] = () => [],
): HollrEntry[] {
  const byRun = new Map<string, FullSpace[]>();
  const single: FullSpace[] = [];
  for (const sp of spaces) {
    if (sp.origin === "sandcastle" && sp.run) byRun.set(sp.run.id, [...(byRun.get(sp.run.id) ?? []), sp]);
    else if (sp.origin === "sandcastle" || sp.origin === "grill") single.push(sp);
  }
  const groups = [...byRun.values(), ...single.map((sp) => [sp])];

  return groups.map((members): HollrEntry => {
    const sorted = [...members].sort((a, b) => Number(a.run?.kind === "worktree") - Number(b.run?.kind === "worktree"));
    const primary = sorted[0]!;
    const worktree = sorted.find((s) => s.run?.kind === "worktree" || s.isWorktree);
    const pr = sorted.find((s) => s.pr)?.pr;
    const kind = primary.origin === "grill" ? "grill" : primary.run ? "run" : "session";
    const panes = new Set(sorted.flatMap(panesOf));
    const label = (worktree ?? primary).label;
    // by the run's flow, its session's pane, its PR; else its worktree's folder or branch (a session sits in the repo's
    // own folder, which every run of that repo shares)
    const runs = kind === "grill" ? [] : (live?.runs ?? []);
    const trees = sorted.filter((s) => s.isWorktree || s.run?.kind === "worktree");
    const run = runs.find((r) => r.flow && sorted.some((s) => s.run && s.run.id === (r.flow!.id || r.flow!.file)))
      ?? runs.find((r) => r.pane && panes.has(r.pane))
      ?? runs.find((r) => r.pr && sorted.some((s) => s.pr?.n === r.pr))
      ?? runs.find((r) => trees.some((s) => s.root === r.cwd || (!!s.git?.branch && s.git.branch === r.branch)));
    // a grill renamed for several tickets carries all their issues („TENDR-1122 + TENDR-1123 · #3688 #3689“)
    const issues = new Set([...label.matchAll(/#(\d+)\b/g)].map((m) => Number(m[1])));
    const grill = kind !== "grill" ? undefined : live?.grills.find((g) => g.pane && panes.has(g.pane))
      ?? live?.grills.find((g) => g.n !== null && issues.has(g.n));

    const statuses = sorted.map(statusOf);
    const outcome = sorted.find((s) => s.run?.outcome)?.run?.outcome;
    const waiting = statuses.includes("blocked") || grill?.status === "waiting" || run?.status === "waiting";
    const working = (!outcome && statuses.includes("working")) || grill?.status === "running" || run?.status === "running";
    const byPr: HollrSection | null =
      pr?.state === "merged" || pr?.state === "closed" ? "done" : pr ? "review" : null;
    // the gate reports every grill that still goes (its flow, label or start) and drops finished ones after a day:
    // a grill session it doesn't know is over, also while that session sits idle
    const grillDone = statusOf(primary) === "done" || grill?.status === "done" || grill?.status === "ended" || (!!live && !grill);
    // a grill whose session ended before its last step (by its flow) is aborted, not finished
    const grillAborted = grill?.status === "ended" && grill.step !== null && grill.step <= 7;
    const section: HollrSection = waiting
      ? "waiting"
      : working
        ? "active"
        : kind === "grill"
          ? grillDone ? "done" : "active"
          : (byPr ?? (kind === "run" ? (outcome ? "done" : "active") : "older"));
    const project = sorted.map(projectOf).find(Boolean);
    const name = label.replace(/^Sandcastle \S+(?: · )?/, "").replace(/^(?:Auto-)?Grill /, "");
    return {
      key: `${server}|${primary.id}`, server, kind, spaces: sorted, primary,
      opens: outcome && worktree && worktree !== primary && statusOf(primary) !== "blocked" ? worktree : primary,
      worktree: worktree !== primary ? worktree : undefined, pr, name: name || (project ?? primary.label), project, section,
      ...(outcome ? { outcome } : grillAborted ? { outcome: "aborted" as const } : {}), run, grill,
    };
  });
}

/** Every machine's entries by section, newest first (by PR, else by herdr's number). */
export function bySection(entries: HollrEntry[]): Record<HollrSection, HollrEntry[]> {
  const out: Record<HollrSection, HollrEntry[]> = { waiting: [], active: [], review: [], done: [], older: [] };
  for (const e of entries) out[e.section].push(e);
  const rank = (e: HollrEntry) => e.pr?.n ?? 0;
  const num = (e: HollrEntry) => Math.max(...e.spaces.map((s) => s.number ?? 0));
  for (const list of Object.values(out)) list.sort((a, b) => rank(b) - rank(a) || num(b) - num(a));
  return out;
}

/** The project only where it tells entries apart: several projects among what still runs or waits. */
export function showsProject(by: Record<HollrSection, HollrEntry[]>): boolean {
  const live = new Set(HOLLR_SECTIONS.filter((s) => s !== "older").flatMap((s) => by[s].map((e) => e.project)).filter(Boolean));
  return live.size > 1;
}

export interface KindGroups {
  /** runs and grills that wait for you */
  waiting: HollrEntry[];
  /** runs (and Sandcastle sessions with work going on) still building or with their PR open; the finished ones */
  runs: HollrEntry[];
  runsDone: HollrEntry[];
  grills: HollrEntry[];
  grillsDone: HollrEntry[];
  /** leftover sessions */
  older: HollrEntry[];
}

/** The list by kind: what waits for you (either kind) on top, then the runs, then the grills – each in its state order
 *  (going, PR open; finished folded) – then the leftover sessions. */
export function byKind(by: Record<HollrSection, HollrEntry[]>): KindGroups {
  const going = [...by.active, ...by.review];
  return {
    waiting: by.waiting,
    runs: going.filter((e) => e.kind !== "grill"),
    runsDone: by.done.filter((e) => e.kind !== "grill"),
    grills: going.filter((e) => e.kind === "grill"),
    grillsDone: by.done.filter((e) => e.kind === "grill"),
    older: by.older,
  };
}

const COMMIT_TYPE = /^(?:feat|fix|chore|docs|refactor|test|perf|build|ci|style|revert)(?:\([^)]*\))?!?:\s*/i;

/** A title as people write it: `\u2014` escapes (lul-workr's issue titles) decoded, a leading emoji, a conventional-commit
 *  type („feat(app): “) and a batch's date („batch 2026-12-01, “) taken off. */
export function cleanTitle(s: string): string {
  return s
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, "")
    .replace(COMMIT_TYPE, "")
    .replace(/^batch \d{4}-\d{2}-\d{2}[,:·\s]*/i, "")
    .trim();
}

// further keys joined with „+“ (an agent's name for a grill of several tickets: „TENDR-1122 + TENDR-1123“)
const KEY = /^([A-Z][A-Z0-9]+-\d+)[\s,]*(?:\+\s*(?=[A-Z][A-Z0-9]+-\d))?/;
const ISSUE = /^(?:·\s*)?#(\d+)[\s,]*/;

export interface EntryTitle {
  pr?: number;
  keys: string[];
  /** tickets the name had no room for („TENDR-1106 TENDR-1144 +2“ → 2) */
  more?: number;
  /** GitHub issues: a grill's (#3278), a run's children when it has no ticket keys (#421 #422) */
  issues: number[];
  summary: string;
}

const MORE = /^\+(\d+)(?![\w.])[\s,]*/;

/** „PR 3809 · TENDR-1106 TENDR-1144 Lieferscheine“ → its PR number, ticket keys, GitHub issues (#3278) and the rest
 *  (cleaned, cleanTitle). */
export function splitTitle(name: string): EntryTitle {
  let rest = cleanTitle(name);
  let pr: number | undefined;
  const p = /^PR (\d+)\s*(?:·\s*)?/.exec(rest);
  if (p) {
    pr = Number(p[1]);
    rest = rest.slice(p[0].length);
  }
  const keys: string[] = [];
  for (let k = KEY.exec(rest); k; k = KEY.exec(rest)) {
    keys.push(k[1]!);
    rest = rest.slice(k[0].length).replace(/^[:–-]\s*/, "");
  }
  const issues: number[] = [];
  for (let i = ISSUE.exec(rest); i; i = ISSUE.exec(rest)) {
    issues.push(Number(i[1]));
    rest = rest.slice(i[0].length);
  }
  // „+2“ after keys or issues counts the ones left out – never a title of its own
  const m = keys.length || issues.length ? MORE.exec(rest) : null;
  if (m) rest = rest.slice(m[0].length);
  return { ...(pr ? { pr } : {}), keys, ...(m ? { more: Number(m[1]) } : {}), issues, summary: rest.replace(/^[·:–-]\s*/, "").trim() };
}

/** What the sidebar shows of an entry: chips (PR, ticket keys, GitHub issues) and one line of what it is about – the
 *  name's own words (a name cut with „…“ the whole title it was cut from), else what was looked up for it (`looked`:
 *  its ticket's summary, its grill's issue title), the PR's title, the run's first issue. A run named by its tickets
 *  never takes an issue's title: the issue the loop works on belongs to any of its tickets, not to the first. */
export function entryTitle(e: HollrEntry, looked: { ticket?: string; issue?: string } = {}): EntryTitle {
  const own = splitTitle(e.name);
  const pr = own.pr ?? e.pr?.n;
  const issues = own.issues.length ? own.issues : e.grill?.n ? [e.grill.n] : [];
  const keys = own.keys.length ? own.keys : e.grill?.key ? [e.grill.key] : [];
  const firstIssue = keys.length ? undefined : e.run?.issues.find((x) => x.title)?.title;
  const others = [looked.ticket, e.pr?.title, firstIssue, looked.issue].map((x) => (x ? splitTitle(x).summary : ""));
  const cut = own.summary.endsWith("…") ? own.summary.slice(0, -1).trimEnd() : "";
  const summary = (cut && others.find((x) => x.length > cut.length && x.startsWith(cut)))
    || own.summary
    || others.find(Boolean)
    || (keys.length || pr || issues.length ? "" : (e.project ?? e.primary.label));
  return { ...(pr ? { pr } : {}), keys, ...(own.more ? { more: own.more } : {}), issues, summary };
}
