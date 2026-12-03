// The Sandcastle context of a session – its ticket(s), pull request, Sandcastle run or grill and test server – for
// the „Kontext“ tab of the session's side panel (components/context/ContextPanel.svelte); which sessions have one:
// components/context/facts.ts.
//
// Where the data comes from (`SessionContext.load`): the session's machine's `sandcastle` gate (runs and grills
// there), and the Sandcastle plugin's read-only API through the `plugins` gate (JIRA board and ticket, the pull
// request with its checks) on the session's machine, else the first that has the plugin. Never GitHub or JIRA
// directly. Kept per session for this app run; the panel refreshes it every 30 s while it shows.
import { gate } from "./api";
import type { SessionFacts } from "./components/context/facts";
import { boardServer } from "./plugins";
import type { FullSpace } from "./views/spaces/spaces";

// ------------------------------------------------------------ the wire (server/src/sandcastle.ts, plugins/sandcastle)

type RunTest = "none" | "note" | "instructions" | "video";
type Phase = "queued" | "planned" | "building" | "reviewing" | "merged" | "failed" | "no-commits";
interface FlowWire {
  id: string;
  stages: { stage: string; state: string; data: Record<string, unknown> }[];
  current: string | null;
  iteration: { n: number; max: number | null } | null;
  active: { role: "planner" | "implementer" | "reviewer" | "merger"; assignment: number | null }[];
}
interface RunWire {
  slug: string | null;
  pane: string | null;
  status: "running" | "waiting" | "loop-ended" | "ended";
  alive: boolean;
  startedAt: string | null;
  endedAt: string | null;
  config: { test: RunTest | null };
  issues: { n: number; title: string | null; phase: Phase }[];
  progress: { total: number; merged: number };
  pr: number | null;
  flow: FlowWire | null;
  track: { slug: string; id: string } | null;
}
interface GrillWire {
  slug: string | null;
  n: number | null;
  key: string | null;
  mode: string | null;
  pane: string | null;
  status: "running" | "waiting" | "idle" | "done" | "ended";
  steps: { label: string; state: string; done: boolean }[] | null;
  step: number | null;
  paused: string | null;
  startedAt: string | null;
}
interface StatusWire {
  runs?: RunWire[];
  grills?: GrillWire[];
  tracks?: { slug: string; id: string }[];
}
interface PullWire {
  n: number;
  title: string;
  url: string;
  state: "open" | "draft" | "merged" | "closed";
  checks: "success" | "failure" | "pending" | null;
  review: string | null;
  branch: string;
  base: string;
  mergedAt: string | null;
  /** documentation only – a grill's spec/ADR PR (plugins/sandcastle isDocsPull) */
  docs?: boolean;
}
interface PullDetailWire extends PullWire {
  keys: string[];
  additions: number;
  deletions: number;
  files: number;
  checkCount: { total: number; passed: number; pending: number };
  failed: { name: string; url: string | null }[];
}
interface TicketWire {
  key: string;
  summary: string;
  status: string;
  category: "new" | "indeterminate" | "done";
  type: string;
  assignee: { name: string } | null;
  url: string | null;
  family: { children: { n: number; title: string; state: "open" | "closed"; phase?: string }[] };
  prs: PullWire[];
}

// ------------------------------------------------------------ what the panel shows

export interface CtxTicket {
  key: string;
  title: string;
  status: string;
  category: TicketWire["category"];
  type: string;
  assignee: string | null;
  url: string | null;
}

export interface CtxPull extends PullWire {
  /** size and checks by name; null: the plugin is older than /api/pull */
  detail: Pick<PullDetailWire, "additions" | "deletions" | "files" | "checkCount" | "failed"> | null;
}

export type RoundStep = "planner" | "building" | "merge";

export interface CtxRun {
  status: RunWire["status"];
  /** „Spur 2“ when the project has several tracks on that machine */
  track: number | null;
  round: number | null;
  /** what the round does now, while the loop runs */
  step: RoundStep | null;
  /** the loop is over: the stage the run is at (flow stage id), else null */
  stage: string | null;
  /** the loop is over (checks, PR, test server or done) */
  loopOver: boolean;
  children: { n: number; title: string; phase: Phase }[];
  merged: number;
  total: number;
  test: RunTest | null;
  startedAt: string | null;
  endedAt: string | null;
  slug: string | null;
}

export interface CtxGrill {
  status: GrillWire["status"];
  step: number | null;
  steps: { label: string; done: boolean; running: boolean }[];
  n: number | null;
  key: string | null;
  mode: string | null;
  paused: string | null;
  startedAt: string | null;
}

export interface ContextData {
  tickets: CtxTicket[];
  pull: CtxPull | null;
  run: CtxRun | null;
  grill: CtxGrill | null;
  testServer: string | null;
  /** owner/repo the plugin knows the work by */
  slug: string | null;
  /** the machine whose Sandcastle plugin answered; null: none has it („nicht verknüpft“) */
  board: string | null;
  /** what could not be loaded (German, short) */
  problems: string[];
  at: number;
}

/** What the round does now, from the flow's active roles (plugins/sandcastle/ui/dock.ts roundStep). */
export function roundStep(flow: FlowWire | null, building: number): RoundStep | null {
  const roles = new Set((flow?.active ?? []).map((r) => r.role));
  if (roles.has("merger")) return "merge";
  if (roles.has("implementer") || roles.has("reviewer") || building > 0) return "building";
  if (roles.has("planner")) return "planner";
  return null;
}

function runView(r: RunWire, tracks: { slug: string; id: string }[]): CtxRun {
  const loop = r.flow?.stages.find((s) => s.stage === "sandcastle")?.state;
  const loopOver = loop === "ok" || loop === "failed" || loop === "skipped";
  const same = r.track ? tracks.filter((t) => t.slug === r.track!.slug) : [];
  const at = r.track ? same.findIndex((t) => t.id === r.track!.id) : -1;
  const building = r.issues.filter((i) => i.phase === "building" || i.phase === "reviewing").length;
  // open work first (building, review, waiting), merged and failed after
  const rank: Record<Phase, number> = { building: 0, reviewing: 1, planned: 2, queued: 3, failed: 4, "no-commits": 5, merged: 6 };
  return {
    status: r.status,
    track: same.length > 1 && at >= 0 ? at + 1 : null,
    round: r.flow?.iteration?.n ?? null,
    step: r.flow && !loopOver && r.alive ? roundStep(r.flow, building) : null,
    stage: loopOver ? (r.flow?.current ?? null) : null,
    loopOver,
    children: r.issues.map((i) => ({ n: i.n, title: i.title ?? `#${i.n}`, phase: i.phase })).sort((a, b) => rank[a.phase] - rank[b.phase]),
    merged: r.progress.merged,
    total: r.progress.total,
    test: r.config.test,
    startedAt: r.startedAt,
    endedAt: r.endedAt,
    slug: r.slug,
  };
}

function grillView(g: GrillWire): CtxGrill {
  return {
    status: g.status,
    step: g.step,
    steps: (g.steps ?? []).map((s) => ({ label: s.label, done: s.done, running: s.state === "running" })),
    n: g.n,
    key: g.key,
    mode: g.mode,
    paused: g.paused,
    startedAt: g.startedAt,
  };
}

const ticketView = (t: TicketWire): CtxTicket => ({
  key: t.key,
  title: t.summary,
  status: t.status,
  category: t.category,
  type: t.type,
  assignee: t.assignee?.name ?? null,
  url: t.url,
});

// ------------------------------------------------------------ loading

const api = <T>(server: string, path: string) => gate<T>(server, "plugins", { op: "api", id: "sandcastle", path });
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** per board machine and project: the JIRA board's last answer (its etag makes the next one `{same:true}`) */
const boards = new Map<string, { etag: string; tickets: TicketWire[] }>();
/** per "server|pane": the last loaded context – the panel shows it at once when the session opens again */
const loaded = new Map<string, ContextData>();

async function jiraTickets(board: string, slug: string, keys: string[]): Promise<TicketWire[]> {
  const id = `${board}|${slug}`;
  const prev = boards.get(id);
  const r = await api<{ same?: boolean; etag?: string; tickets?: TicketWire[] }>(
    board,
    `/api/jira/board?slug=${encodeURIComponent(slug)}${prev ? `&since=${encodeURIComponent(prev.etag)}` : ""}`,
  );
  const tickets = r.same && prev ? prev.tickets : (r.tickets ?? []);
  if (!r.same && r.etag) boards.set(id, { etag: r.etag, tickets });
  const found = keys.map((k) => tickets.find((t) => t.key === k));
  // the board holds the active workflow; a ticket outside it (done long ago, another state) is asked for alone
  return Promise.all(
    found.map(async (t, i) =>
      t ??
      api<{ ticket: TicketWire }>(board, `/api/jira/issue?slug=${encodeURIComponent(slug)}&key=${encodeURIComponent(keys[i]!)}`)
        .then((x) => x.ticket)
        .catch(() => undefined),
    ),
  ).then((list) => list.filter((t): t is TicketWire => !!t));
}

/** The project of the first key, from the plugin's ticket search (a session whose pane names no repo). */
async function slugOfKey(board: string, key: string): Promise<string | null> {
  const r = await api<{ items?: { key?: string; slug: string }[] }>(board, `/api/search?q=${encodeURIComponent(key)}&limit=5`);
  return r.items?.find((x) => x.key === key)?.slug ?? null;
}

export class SessionContext {
  data = $state<ContextData | null>(null);
  loading = $state(false);
  private seq = 0;

  constructor(private readonly server: string, private readonly pane: string) {
    this.data = loaded.get(`${server}|${pane}`) ?? null;
  }

  /** Loads everything again; `servers`: every paired machine (where else the plugin may live). */
  async load(facts: SessionFacts, servers: string[], space?: FullSpace): Promise<void> {
    const seq = ++this.seq;
    this.loading = true;
    const problems: string[] = [];
    const status = await gate<StatusWire>(this.server, "sandcastle", { op: "status" }).catch(() => null);
    const runs = status?.runs ?? [];
    const grills = status?.grills ?? [];
    const runWire =
      runs.find((r) => r.pane === this.pane) ??
      (facts.runId ? runs.find((r) => r.flow?.id === facts.runId) : undefined) ??
      (facts.pr ? runs.find((r) => r.pr === facts.pr) : undefined) ??
      null;
    const g = facts.grill;
    const grillWire =
      grills.find((x) => x.pane === this.pane) ??
      (g ? grills.find((x) => (g.n !== null && x.n === g.n) || (g.n === null && !!g.key && x.key === g.key)) : undefined) ??
      null;
    const prN = facts.pr ?? runWire?.pr ?? null;
    const deploy = runWire?.flow?.stages.find((s) => s.stage === "deploy")?.data.url;

    const board = await boardServer(this.server, servers);
    let slug = runWire?.slug ?? grillWire?.slug ?? facts.repo;
    let tickets: TicketWire[] = [];
    let pullDetail: PullDetailWire | null = null;
    if (board) {
      if (!slug && facts.keys[0]) slug = await slugOfKey(board, facts.keys[0]).catch(() => null);
      if (slug && prN)
        pullDetail = await api<{ pull: PullDetailWire }>(board, `/api/pull?slug=${encodeURIComponent(slug)}&n=${prN}`)
          .then((r) => r.pull)
          .catch(() => null); // an older plugin has no /api/pull: the ticket's PR list stands in
      const keys = [...new Set([...facts.keys, ...(grillWire?.key ? [grillWire.key] : []), ...(pullDetail?.keys ?? [])])].slice(0, 4);
      if (slug && keys.length)
        tickets = await jiraTickets(board, slug, keys).catch((e) => {
          problems.push(errText(e));
          return [];
        });
    }
    // the PR: its own answer, else the ticket's (number or the session's branch), else what the space knows
    const ticketPulls = tickets.flatMap((t) => t.prs);
    const basic =
      ticketPulls.find((p) => p.n === prN) ??
      // a grill's PR is the spec/ADR PR of its ticket
      (facts.kind === "grill" ? ticketPulls.find((p) => p.docs) : undefined) ??
      (!prN && facts.branch ? ticketPulls.find((p) => p.branch === facts.branch) : undefined) ??
      (space?.pr && space.pr.n === prN
        ? { n: space.pr.n, title: space.pr.title ?? `#${space.pr.n}`, url: space.pr.url, state: space.pr.state ?? "open", checks: null, review: null, branch: facts.branch ?? "", base: "", mergedAt: space.pr.mergedAt ?? null }
        : undefined);
    const pull: CtxPull | null = pullDetail
      ? { ...pullDetail, detail: pullDetail }
      : basic
        ? { ...basic, detail: null }
        : null;
    if (seq !== this.seq) return;
    const data: ContextData = {
      tickets: tickets.map(ticketView),
      pull,
      run: runWire ? runView(runWire, status?.tracks ?? []) : null,
      grill: grillWire ? grillView(grillWire) : null,
      testServer: typeof deploy === "string" && /^https?:\/\//.test(deploy) ? deploy : null,
      slug: slug ?? null,
      board: board ?? null,
      problems,
      at: Date.now(),
    };
    this.data = data;
    this.loading = false;
    loaded.set(`${this.server}|${this.pane}`, data);
  }
}
