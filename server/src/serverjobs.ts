/**
 * `hollr gate jobs`: this machine's background jobs in one list (AGENTS.md: slow work runs as a job on the server) –
 * the cleanup queues (worktrees, build folders, Docker, caches, git, processes), the Sandcastle setup and upkeep
 * steps and the tool updates. Nothing is stored here: every job is read from its own store as the apps see it, a
 * job's whole output comes from that store, and `retry` / `dismiss` are the store's own gate ops.
 */
import { readFileSync, statSync } from "node:fs";
import { hostname } from "node:os";
import { type ArtifactsRequest, artifacts } from "./artifacts";
import { type CachesRequest, cachesGate } from "./caches";
import { alive, JobQueue, type Spawn, tail } from "./cleanupjobs";
import { type DockerRequest, dockerGate } from "./docker";
import { type GitCleanRequest, gitclean } from "./gitclean";
import { type ProcsRequest, liveJobs as procJobs, procs } from "./procs";
import { projectCache, spawnDetached } from "./sandcastle";
import { jobBase, jobState, type SetupJob, validSlug } from "./sandcastlesetup";
import { tail as logTail, TOOL_NAMES, files as toolFiles } from "./tools";
import { type WorktreesRequest, liveJobs as worktreeJobs, worktrees } from "./worktrees";

export const JOB_KINDS = [
  "worktrees",
  "artifacts",
  "docker",
  "caches",
  "gitclean",
  "procs",
  "setup",
  "upkeep",
  "tools",
] as const;
export type JobKind = (typeof JOB_KINDS)[number];
/** the kinds whose gate has a `retry`: the failed job again, with what was confirmed for it */
export const RETRY_KINDS = ["worktrees", "artifacts", "docker", "caches", "gitclean"] as const;
/** the kinds whose failed job can be dropped from its entry */
export const DISMISS_KINDS = [...RETRY_KINDS, "procs"] as const;
type StoreKind = (typeof DISMISS_KINDS)[number];

export interface ServerJob {
  kind: JobKind;
  /** unique within its kind: what `output`, `retry` and `dismiss` take */
  id: string;
  /** what it does */
  label: string;
  state: "running" | "done" | "failed";
  /** running: the queue's step (queued, running, removing, ending) or the last line of its log */
  progress?: string;
  /** ISO */
  startedAt: string | null;
  /** setup, upkeep, tools: the exit code once finished (-1: gone without one – killed) */
  exit?: number;
  /** failed: the tail of its output */
  error?: string;
}

export interface JobsRequest {
  op?: "list" | "output" | "retry" | "dismiss";
  kind?: string;
  id?: string;
  /** list: repos this machine may not know yet (a clone that still runs) */
  slugs?: unknown;
}

interface Entry {
  job: ServerJob;
  /** everything its store kept of the output */
  output(): string;
  /** what the store's own retry / dismiss take */
  ref?: Record<string, unknown>;
}

interface Ctx {
  cli: string[];
  now: number;
  spawn: Spawn;
}

/** the output lines a failed job shows in the list */
const TAIL_LINES = 8;
const ALL_LINES = Number.MAX_SAFE_INTEGER;
/** `output` keeps the end of a longer log */
const MAX_OUTPUT = 150_000;
const MAX_SLUGS = 60;

const iso = (ms: number) => new Date(ms).toISOString();

/** A job of one of the queues: a file per job with its phase, the output's tail in `error`. */
function queueEntry(
  kind: StoreKind,
  id: string,
  label: string,
  j: { phase: string; startedAt: number; error?: string },
  ref: Record<string, unknown>,
): Entry {
  const state = j.phase === "failed" ? "failed" : j.phase === "done" ? "done" : "running";
  return {
    job: {
      kind,
      id,
      label,
      state,
      ...(state === "running" ? { progress: j.phase } : {}),
      startedAt: iso(j.startedAt),
      ...(state === "failed" ? { error: tail(j.error ?? "", TAIL_LINES) } : {}),
    },
    output: () => j.error ?? "",
    ref,
  };
}

/** What each cleanupjobs queue's retry / dismiss take, from the job's key. */
const QUEUE_REF = {
  artifacts: (key: string) => ({ root: key.replace(/^artifacts:/, "") }),
  docker: (key: string) => ({ key }),
  caches: (key: string) => ({ id: key.replace(/^cache:/, "") }),
  gitclean: (key: string) => {
    const [kind, repo, ...name] = key.split("|");
    return { kind, repo, name: name.join("|") };
  },
};

/** The jobs of one store, as its own view shows them (a job whose worker died has failed). */
function storeEntries(kind: StoreKind | "tools", ctx: Ctx): Entry[] {
  switch (kind) {
    case "worktrees":
      return worktreeJobs(ctx.now, ctx.cli, ctx.spawn).map((j) =>
        queueEntry(
          kind,
          j.path,
          j.op === "prune"
            ? `Verwaiste Worktree-Einträge entfernen: ${j.repo}`
            : `Worktree entfernen: ${j.path}${j.deleteBranch && j.branch ? ` (mit Branch ${j.branch})` : ""}`,
          j,
          { path: j.path },
        ),
      );
    case "procs":
      return procJobs(ctx.now).map((j) =>
        queueEntry(kind, String(j.pid), `Prozess beenden: ${j.name} (PID ${j.pid}, ${j.signal})`, j, {
          pid: j.pid,
        }),
      );
    case "tools":
      return toolEntries();
    default:
      // read only: the worker `live` starts for a queued job is `hollr gate <kind>`, which has the runner
      return new JobQueue(kind, () => Promise.reject(new Error("no runner")))
        .live(ctx.now, ctx.cli, ctx.spawn)
        .map((j) => queueEntry(kind, j.key, j.label, j, QUEUE_REF[kind](j.key)));
  }
}

const STEPS: Record<SetupJob["kind"], { kind: "setup" | "upkeep"; label: string }> = {
  clone: { kind: "setup", label: "Repo klonen" },
  install: { kind: "setup", label: "Abhängigkeiten installieren" },
  migrate: { kind: "upkeep", label: "Schleife aufs Bundle umstellen (PR)" },
  pull: { kind: "upkeep", label: "git pull --ff-only" },
  image: { kind: "upkeep", label: "Sandbox-Image bauen" },
};

/** The Sandcastle setup and upkeep steps that ever ran for these repos (one per repo and step, its log on disk). */
function stepEntries(slugs: string[]): Entry[] {
  const out: Entry[] = [];
  for (const slug of slugs)
    for (const step of Object.keys(STEPS) as SetupJob["kind"][]) {
      const j = jobState(slug, step);
      if (!j) continue;
      const failed = !j.running && j.exit !== 0;
      const lines = (j.log ?? "").split("\n");
      out.push({
        job: {
          kind: STEPS[step].kind,
          id: `${slug}:${step}`,
          label: `${slug}: ${STEPS[step].label}`,
          state: j.running ? "running" : failed ? "failed" : "done",
          ...(j.running && j.log ? { progress: lines.at(-1) } : {}),
          startedAt: j.startedAt,
          ...(j.exit !== null ? { exit: j.exit } : {}),
          ...(failed ? { error: lines.slice(-TAIL_LINES).join("\n") } : {}),
        },
        output: () => logTail(`${jobBase(slug, step)}.log`, ALL_LINES) ?? "",
      });
    }
  return out;
}

/** The tool installs / updates that ever ran (one per tool, its log on disk). */
function toolEntries(): Entry[] {
  const out: Entry[] = [];
  for (const name of TOOL_NAMES) {
    const f = toolFiles(name);
    let pid: number;
    let startedAt: string;
    try {
      pid = Number(readFileSync(f.pid, "utf8"));
      startedAt = iso(statSync(f.pid).mtimeMs);
    } catch {
      continue;
    }
    let exit: number | undefined;
    try {
      exit = Number(readFileSync(f.exit, "utf8").trim());
    } catch {}
    const running = exit === undefined && alive(pid);
    // gone without an exit code: killed (reboot, OOM) – as a setup step reports it
    const code = running ? undefined : (exit ?? -1);
    const failed = code !== undefined && code !== 0;
    out.push({
      job: {
        kind: "tools",
        id: name,
        label: `Werkzeug installieren / aktualisieren: ${name}`,
        state: running ? "running" : failed ? "failed" : "done",
        ...(running ? { progress: logTail(f.log, 1) } : {}),
        startedAt,
        ...(code !== undefined ? { exit: code } : {}),
        ...(failed ? { error: logTail(f.log, TAIL_LINES) ?? "" } : {}),
      },
      output: () => logTail(f.log, ALL_LINES) ?? "",
    });
  }
  return out;
}

/** The repos whose steps `list` shows: every project and checkout of this machine, and the asked ones. */
async function stepSlugs(asked: unknown, ctx: Ctx): Promise<string[]> {
  if (asked !== undefined && (!Array.isArray(asked) || asked.length > MAX_SLUGS))
    throw new Error(`slugs muss eine Liste mit höchstens ${MAX_SLUGS} Repos sein.`);
  const cache = await projectCache({ cli: ctx.cli, now: ctx.now });
  const all = [
    ...cache.projects.filter((p) => p.slug && !p.error).map((p) => p.slug),
    ...cache.checkouts.map((c) => c.slug),
    ...((asked as unknown[] | undefined) ?? []).map(validSlug),
  ];
  // one job store per repo, whatever the case of its name
  const seen = new Set<string>();
  return all.filter((s) => !seen.has(s.toLowerCase()) && !!seen.add(s.toLowerCase()));
}

function find(kind: JobKind, id: string, ctx: Ctx): Entry {
  const all =
    kind === "setup" || kind === "upkeep"
      ? // `<owner/repo>:<step>` names its repo itself
        id.includes(":")
        ? stepEntries([validSlug(id.slice(0, id.lastIndexOf(":")))])
        : []
      : storeEntries(kind, ctx);
  const entry = all.find((e) => e.job.kind === kind && e.job.id === id);
  if (!entry) throw new Error("Diesen Auftrag gibt es nicht (mehr).");
  return entry;
}

const isStoreKind = (kind: JobKind, kinds: readonly string[]): kind is StoreKind =>
  kinds.includes(kind);

/** `retry` / `dismiss` of the job's own gate, with the fields that gate takes. */
function storeGate(
  kind: StoreKind,
  req: Record<string, unknown>,
  deps: { cli: string[]; now: number; spawn: Spawn },
): Promise<unknown> {
  switch (kind) {
    case "worktrees":
      return worktrees(req as WorktreesRequest, deps);
    case "artifacts":
      return artifacts(req as ArtifactsRequest, deps);
    case "docker":
      return dockerGate(req as DockerRequest, deps);
    case "caches":
      return cachesGate(req as CachesRequest, deps);
    case "gitclean":
      return gitclean(req as GitCleanRequest, deps);
    case "procs":
      return procs(req as ProcsRequest, deps);
  }
}

export async function serverJobs(
  req: JobsRequest,
  deps: { cli: string[]; now?: number; spawn?: Spawn },
): Promise<unknown> {
  const ctx: Ctx = {
    cli: deps.cli,
    now: deps.now ?? Date.now(),
    spawn: deps.spawn ?? spawnDetached,
  };
  const op = req.op ?? "list";
  if (op === "list") {
    const slugs = await stepSlugs(req.slugs, ctx);
    const entries = [
      ...DISMISS_KINDS.flatMap((kind) => storeEntries(kind, ctx)),
      ...stepEntries(slugs),
      ...toolEntries(),
    ];
    return { host: hostname(), jobs: entries.map((e) => e.job) };
  }
  const kind = req.kind as JobKind;
  if (!JOB_KINDS.includes(kind))
    throw new Error(`Unbekannte Auftragsart „${String(req.kind ?? "")}“.`);
  const entry = find(kind, String(req.id ?? ""), ctx);
  switch (op) {
    case "output": {
      const text = entry.output();
      const cut = text.length > MAX_OUTPUT;
      return {
        job: entry.job,
        output: cut ? text.slice(-MAX_OUTPUT) : text,
        ...(cut ? { truncated: true } : {}),
      };
    }
    case "retry":
      if (!isStoreKind(kind, RETRY_KINDS))
        throw new Error(
          `Aufträge der Art „${kind}“ haben kein eigenes „Erneut versuchen“ – denselben Schritt neu starten.`,
        );
      if (entry.job.state !== "failed") throw new Error("Kein fehlgeschlagener Auftrag.");
      return storeGate(kind, { op, ...entry.ref }, ctx);
    case "dismiss":
      if (!isStoreKind(kind, DISMISS_KINDS))
        throw new Error(`Aufträge der Art „${kind}“ lassen sich nicht verwerfen.`);
      if (entry.job.state === "running") throw new Error("Der Auftrag läuft noch.");
      return storeGate(kind, { op, ...entry.ref }, ctx);
    default:
      throw new Error("unbekannte Aktion");
  }
}
