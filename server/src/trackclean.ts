/**
 * „Aufräumen“ of a track run that ended (#16, the board's „Lauf aufräumen“): what the run left behind goes as a
 * background job (AGENTS.md) – its session, the workr test stack, the PR, the worktree with its branch, and the
 * story's place on the track, which then stands in „Bereit“ again.
 *
 * `track-cleanup-check` measures what is left and what would be lost; `track-cleanup` measures again (refusals answer
 * at once), keeps what it found with the chosen steps as one job per track (cleanupjobs.ts, `<slug>#<track>`) and
 * starts the worker (`hollr gate trackclean {"op":"work"}`). Every step looks again before it acts, so a retry runs
 * it once more from the failed step. `status` shows the job on its track (`cleanup`).
 */
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { type CleanJob, JobQueue, readJson, type Spawn, tail } from "./cleanupjobs";
import { closePane } from "./close";
import { type DockerStack, workrConfig, workrTeardown } from "./docker";
import { flowPr } from "./flows";
import { type Exec, execHerdr, Herdr } from "./herdr";
import { log } from "./log";
import {
  cachedPr,
  type Deps,
  lastTrackRun,
  projectBySlug,
  projectCache,
  releaseTrackStory,
  run,
  type SandcastleRequest,
  spawnDetached,
  TRACK_CLEAN_KIND,
  trackCleanKey,
  trackIdOf,
  trackLockId,
} from "./sandcastle";
import { jobEnv } from "./sandcastlesetup";
import { inRunSpace } from "./spaceorigins";
import { herdrSpaces, manageSpace } from "./spaces";

// ── wire format (plugins/sandcastle) ───────────────────────────────────────────────────────────────

export const STEP_IDS = ["session", "stack", "pr", "worktree", "story"] as const;
export type CleanupStepId = (typeof STEP_IDS)[number];

export interface CleanupStep {
  id: CleanupStepId;
  title: string;
  detail: string;
  /** what would be lost and needs „Trotzdem verwerfen“ (force); null: nothing */
  loss: string | null;
}

export interface CleanupCheck {
  endReason: string | null;
  /** only steps with something to do, in the order of STEP_IDS */
  steps: CleanupStep[];
}

export interface TrackCleanup {
  phase: "queued" | "running" | "failed";
  /** 1-based: the current (or failed) step among the chosen ones */
  step: number;
  of: number;
  /** the current step's title and detail */
  label: string;
  /** failed: the step's error, the end of its output */
  error: string | null;
  /** failed: the job's log, readable with the sandcastle gate's `log` */
  log: string | null;
  /** ISO: the last change */
  at: string;
}

export const TRACK_CLEAN_OPS = [
  "track-cleanup-check",
  "track-cleanup",
  "track-cleanup-retry",
  "track-cleanup-dismiss",
] as const;

const TITLES: Record<CleanupStepId, string> = {
  session: "Lauf-Sitzung schließen",
  stack: "Testserver abbauen",
  pr: "Pull Request schließen",
  worktree: "Arbeitsordner und Branch entfernen",
  story: "Story zurück nach „Bereit“",
};

/** What the steps act on, measured by the check and kept with the job: the worker touches nothing beyond it. */
interface CleanupTarget {
  slug: string;
  track: string;
  /** the project's main checkout: git runs there, it is never removed */
  root: string;
  gitCommonDir: string;
  lockId: string;
  pane: string;
  /** the run's own session space (origin sandcastle): it closes whole; null: the pane is not the run's (any more) –
   *  herdr reuses ids – and nothing closes */
  sessionWs: string | null;
  /** the workr teardown of the run's test stack */
  stack: DockerStack["teardown"];
  pr: number | null;
  /** the run's worktree, never the main checkout */
  worktree: string | null;
  /** the run's branch, never a default or target branch */
  branch: string | null;
  /** the story's issues on the track */
  order: number[];
  /** the queue and grill labels the story step takes off those issues */
  labels: string[];
}

interface TrackCleanJob extends CleanJob {
  target: CleanupTarget;
  /** the chosen steps, in order */
  steps: CleanupStep[];
  /** the steps whose loss was confirmed */
  force: CleanupStepId[];
  /** 0-based: the current step, where a retry goes on */
  step: number;
}

// ── effects (tests inject them through Deps) ───────────────────────────────────────────────────────

type Result = { ok: boolean; out: string; err: string };
type Sh = (cmd: string[], opts?: { cwd?: string; timeoutMs?: number }) => Promise<Result>;

interface Effects {
  herdr: Exec;
  run: typeof run;
  agents: () => Promise<{ pane: string; status: string }[] | null>;
  sendKeys: (pane: string, keys: string[]) => Promise<void>;
  closePane: (pane: string) => Promise<unknown>;
  closeSpace: NonNullable<Deps["closeSpace"]>;
}

function effectsOf(deps: Deps): Effects {
  const herdr = deps.herdr ?? execHerdr;
  return {
    herdr,
    run: deps.runCmd ?? run,
    agents: () =>
      deps.agents !== undefined
        ? Promise.resolve(deps.agents)
        : new Herdr().agents().catch(() => null),
    sendKeys: deps.sendKeys ?? ((pane, keys) => new Herdr().sendKeys(pane, keys)),
    closePane: deps.closeSession ?? ((pane) => closePane(herdr, pane)),
    closeSpace: deps.closeSpace ?? ((req) => manageSpace(req, herdr)),
  };
}

/** git, gh and the teardown with the installers' PATH and never a prompt; `out` gets command and output (the log). */
const shell =
  (fx: Effects, out?: (text: string) => void): Sh =>
  async (cmd, opts = {}) => {
    out?.(`$ ${cmd.join(" ")}`);
    const r = await fx.run(cmd, { timeoutMs: 60_000, ...opts, env: jobEnv() });
    const text = `${r.out}${r.err}`.trim();
    if (text) out?.(text);
    return r;
  };

const failure = (what: string, r: Result) => new Error(`${what}: ${tail(`${r.out}\n${r.err}`)}`);

async function paneIds(herdr: Exec): Promise<Set<string>> {
  const r = (await herdr(["pane", "list"])) as { panes?: { pane_id?: string }[] };
  return new Set((r.panes ?? []).map((p) => p.pane_id ?? "").filter(Boolean));
}

const hasRef = async (sh: Sh, root: string, ref: string) =>
  (await sh(["git", "-C", root, "rev-parse", "--verify", "--quiet", ref])).ok;

type PrLook = { open: boolean; draft: boolean; title: string } | { error: string };

async function prLook(sh: Sh, slug: string, n: number): Promise<PrLook> {
  const r = await sh([
    "gh",
    "pr",
    "view",
    String(n),
    "--repo",
    slug,
    "--json",
    "state,isDraft,title",
  ]);
  try {
    if (!r.ok) throw new Error();
    const j = JSON.parse(r.out) as { state?: string; isDraft?: boolean; title?: string };
    return { open: j.state === "OPEN", draft: j.isDraft === true, title: j.title ?? "" };
  } catch {
    return { error: tail(`${r.out}\n${r.err}`) || "keine Antwort" };
  }
}

/** Changed files and commits nothing else has, in the worktree (or, without it, on the local branch). */
async function lossOf(
  sh: Sh,
  root: string,
  worktree: string | null,
  branch: string | null,
): Promise<string | null> {
  const count = async (cmd: string[]) => Number((await sh(cmd)).out.trim()) || 0;
  let changed = 0;
  let unpushed = 0;
  if (worktree) {
    const st = await sh(["git", "-C", worktree, "status", "--porcelain", "--untracked-files=all"]);
    changed = st.out.split("\n").filter(Boolean).length;
    unpushed = await count([
      "git",
      "-C",
      worktree,
      "rev-list",
      "--count",
      "HEAD",
      "--not",
      "--remotes",
    ]);
  } else if (branch)
    unpushed = await count([
      "git",
      "-C",
      root,
      "rev-list",
      "--count",
      `refs/heads/${branch}`,
      "--not",
      "--remotes",
    ]);
  const parts = [
    changed ? `${changed} ${changed === 1 ? "Datei" : "Dateien"} geändert` : "",
    unpushed ? `${unpushed} ${unpushed === 1 ? "Commit" : "Commits"} nicht gepusht` : "",
  ].filter(Boolean);
  return parts.length ? `${parts.join(" und ")} – geht verloren.` : null;
}

// ── the check ──────────────────────────────────────────────────────────────────────────────────────

/** A branch a cleanup never deletes: the default ones, origin's HEAD, the project's own default and the run's target. */
async function protectedBranch(sh: Sh, root: string, branch: string, keep: (string | null)[]) {
  if (["main", "master", "develop", ...keep].includes(branch)) return true;
  const head = await sh(["git", "-C", root, "symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
  return head.out.trim() === `origin/${branch}`;
}

/** What the track's ended run left behind; refuses while it runs or a loop still works in its folder. */
async function inspect(
  req: SandcastleRequest,
  deps: Deps,
): Promise<{ check: CleanupCheck; target: CleanupTarget; label: string }> {
  const cache = await projectCache(deps);
  const project = projectBySlug(cache, req.slug);
  const track = trackIdOf(req.track);
  const now = deps.now ?? Date.now();
  const { last, agents, procs } = await lastTrackRun(cache, project, track, deps, now);
  if (!last) throw new Error(`Auf Spur ${track} gibt es keinen Lauf zum Aufräumen.`);
  if (last.active) throw new Error("Der Lauf dieser Spur läuft noch – erst „Lauf stoppen“.");
  const { lock, flow } = last;
  const fx = effectsOf(deps);
  const sh = shell(fx);
  const folder = flow?.worktree ?? lock.cwd;
  const mains = [lock.root, project.root].map((p) => resolve(p));
  const worktree = folder && !mains.includes(resolve(folder)) ? folder : null;
  if (worktree && procs.some((p) => p.cwd === worktree))
    throw new Error(
      "In seinem Arbeitsordner arbeitet noch eine Sandcastle-Schleife – erst stoppen.",
    );

  const steps: CleanupStep[] = [];
  const step = (id: CleanupStepId, detail: string, loss: string | null = null) =>
    steps.push({ id, title: TITLES[id], detail, loss });

  const [spaces, panes] = await Promise.all([herdrSpaces(fx.herdr), paneIds(fx.herdr)]);
  const ws = lock.pane.split(":")[0] ?? "";
  // only a pane still in the run's own space: herdr reuses ids, another one is someone else's session by now
  const sessionWs = ws && inRunSpace(lock.pane) ? ws : null;
  const own = sessionWs ? spaces.find((s) => s.id === sessionWs) : undefined;
  if (own || (sessionWs && panes.has(lock.pane))) {
    const working = agents?.find((a) => a.pane === lock.pane)?.status === "working";
    step(
      "session",
      `${own ? `die omp-Sitzung „${own.label}“ samt ihrem Space` : `die omp-Sitzung ${lock.pane}`}${working ? " · arbeitet noch" : ""}`,
    );
  }

  const here = !!worktree && existsSync(worktree);
  // only the branch of the run's own worktree: a run in the main checkout leaves its branch alone
  let branch = worktree ? (flow?.branch ?? null) : null;
  if (!branch && here && worktree) {
    const r = await sh(["git", "-C", worktree, "rev-parse", "--abbrev-ref", "HEAD"]);
    branch = r.ok && r.out.trim() && r.out.trim() !== "HEAD" ? r.out.trim() : null;
  }
  if (
    branch &&
    (await protectedBranch(sh, project.root, branch, [project.defaultBranch, lock.config.branch]))
  )
    branch = null;

  const pr =
    (flow && flowPr(flow)) ??
    (branch ? cachedPr(project.slug, project.root, branch, now, false) : null);
  const deploy = flow?.stages.find((s) => s.stage === "deploy")?.state;
  const stack =
    pr && (deploy === "ok" || deploy === "failed" || deploy === "running")
      ? workrTeardown(
          workrConfig(
            readJson(join(project.root, ".lul-workr.json")),
            project.root,
            project.slug,
          ) ?? undefined,
          `pr-${pr}`,
        )
      : null;
  if (stack) step("stack", `Stack pr-${pr} auf workr`);

  if (pr) {
    const s = await prLook(sh, project.slug, pr);
    if ("error" in s)
      step(
        "pr",
        `#${pr} · Zustand auf GitHub nicht lesbar`,
        `#${pr} ließ sich auf GitHub nicht prüfen – wird ohne Merge geschlossen, falls offen.`,
      );
    else if (s.open)
      step(
        "pr",
        `#${pr} „${s.title}“ · ${s.draft ? "Entwurf" : "offen"} · ohne Merge`,
        s.draft ? null : `#${pr} ist kein Entwurf mehr – wird ohne Merge geschlossen.`,
      );
  }

  const local = !!branch && (await hasRef(sh, project.root, `refs/heads/${branch}`));
  const remote = !!branch && (await hasRef(sh, project.root, `refs/remotes/origin/${branch}`));
  if (here || local || remote) {
    const where = [here || local ? "lokal" : "", remote ? "auf GitHub" : ""].filter(Boolean);
    const built = flow?.assignments.filter((a) => a.result === "merged").length ?? 0;
    step(
      "worktree",
      `${branch ?? worktree} · ${where.join(" und ")}${built ? ` · mit ihm ${built === 1 ? "das schon gebaute Kind" : `die ${built} schon gebauten Kinder`}` : ""}`,
      await lossOf(sh, project.root, here ? worktree : null, local ? branch : null),
    );
  }

  const issues = lock.order.map((n) => `#${n}`).join(", ");
  step("story", `${issues} verlassen Spur ${track} samt Queue-Label – zurück nach „Bereit“`);

  return {
    check: { endReason: lock.endReason, steps },
    target: {
      slug: project.slug,
      track,
      root: project.root,
      gitCommonDir: project.gitCommonDir,
      lockId: lock.id,
      pane: lock.pane,
      sessionWs,
      stack,
      pr,
      worktree,
      branch,
      order: lock.order,
      labels: [project.labels.queue, project.labels.grill].filter((l): l is string => !!l),
    },
    label: `Lauf aufräumen: ${project.name} · Spur ${track}`,
  };
}

// ── the steps (each looks again first: a retry runs it once more) ─────────────────────────────────

interface StepCtx {
  fx: Effects;
  sh: Sh;
  force: boolean;
  out: (text: string) => void;
}

const STEPS: Record<CleanupStepId, (t: CleanupTarget, c: StepCtx) => Promise<void>> = {
  async session(t, { fx, out }) {
    // looked at again: the space may have gone and its id gone to someone else's session since the check
    if (!t.sessionWs || !inRunSpace(t.pane))
      return out(`${t.pane} gehört nicht mehr zum Lauf – bleibt offen.`);
    const agents = await fx.agents();
    if (agents?.find((a) => a.pane === t.pane)?.status === "working") {
      out(`Ctrl-C in ${t.pane}`);
      await fx.sendKeys(t.pane, ["ctrl+c"]);
    }
    const [spaces, panes] = await Promise.all([herdrSpaces(fx.herdr), paneIds(fx.herdr)]);
    if (t.sessionWs && spaces.some((s) => s.id === t.sessionWs)) {
      out(`herdr workspace close ${t.sessionWs}`);
      await fx.herdr(["workspace", "close", t.sessionWs]);
    } else if (panes.has(t.pane)) {
      out(`Sitzung ${t.pane} schließen`);
      await fx.closePane(t.pane);
    } else out("Die Sitzung ist schon zu.");
  },

  async stack(t, { sh }) {
    if (!t.stack) return;
    const cwd = t.stack.cwd;
    if (!cwd || !existsSync(cwd)) throw new Error(`Projektordner fehlt: ${cwd ?? "?"}`);
    const r = await sh(["sh", "-c", t.stack.cmd], { cwd, timeoutMs: 45 * 60_000 });
    if (!r.ok) throw failure(t.stack.cmd, r);
  },

  async pr(t, { sh, force, out }) {
    if (!t.pr) return;
    const s = await prLook(sh, t.slug, t.pr);
    if ("error" in s) throw new Error(`#${t.pr} ließ sich auf GitHub nicht prüfen: ${s.error}`);
    if (!s.open) return out(`#${t.pr} ist schon zu.`);
    if (!s.draft && !force)
      throw new Error(`#${t.pr} ist kein Entwurf mehr – erst „Trotzdem verwerfen“ ankreuzen.`);
    const r = await sh([
      "gh",
      "pr",
      "close",
      String(t.pr),
      "--repo",
      t.slug,
      "--comment",
      "Lauf aufgeräumt in Hollr",
    ]);
    if (!r.ok) throw failure(`gh pr close ${t.pr}`, r);
  },

  async worktree(t, { fx, sh, force, out }) {
    const { root, worktree, branch } = t;
    const local = async () => !!branch && (await hasRef(sh, root, `refs/heads/${branch}`));
    if (!force) {
      const here = !!worktree && existsSync(worktree);
      const loss = await lossOf(sh, root, here ? worktree : null, (await local()) ? branch : null);
      if (loss) throw new Error(`Inzwischen: ${loss} Erst „Trotzdem verwerfen“ ankreuzen.`);
    }
    if (worktree) {
      const space = (await herdrSpaces(fx.herdr)).find((s) => s.root === worktree);
      // herdr removes a worktree only through its worktree space; a missing folder or a plain folder space just closes
      if (space?.isWorktree && existsSync(worktree)) {
        out(`Space ${space.id} mit Worktree schließen`);
        // the branches go below, with this step's guards (no default or target branch, lease on origin)
        await fx.closeSpace({
          op: "close",
          ws: space.id,
          removeWorktree: true,
          deleteBranch: false,
          deleteRemote: false,
          force,
        });
      } else if (space) {
        out(`herdr workspace close ${space.id}`);
        await fx.herdr(["workspace", "close", space.id]);
      }
    }
    // what is left: no space on it, or a retry after the space went
    if (worktree && existsSync(worktree)) {
      const r = await sh([
        "git",
        "-C",
        root,
        "worktree",
        "remove",
        ...(force ? ["--force"] : []),
        worktree,
      ]);
      if (!r.ok) throw failure("git worktree remove", r);
    }
    if (!branch) return;
    if (await local()) {
      const r = await sh(["git", "-C", root, "branch", "-D", branch]);
      if (!r.ok) throw failure(`git branch -D ${branch}`, r);
    }
    const sha = await sh([
      "git",
      "-C",
      root,
      "rev-parse",
      "--verify",
      "--quiet",
      `refs/remotes/origin/${branch}`,
    ]);
    if (!sha.ok) return;
    // only while origin still has what this machine saw (gitclean.ts does the same)
    const r = await sh(
      [
        "git",
        "-C",
        root,
        "push",
        `--force-with-lease=refs/heads/${branch}:${sha.out.trim()}`,
        "origin",
        "--delete",
        branch,
      ],
      { timeoutMs: 120_000 },
    );
    if (r.ok) return;
    if (/remote ref does not exist/.test(`${r.out}\n${r.err}`)) {
      // gone on GitHub already: only the tracking ref was left
      await sh(["git", "-C", root, "update-ref", "-d", `refs/remotes/origin/${branch}`]);
      return;
    }
    throw failure(`git push origin --delete ${branch}`, r);
  },

  async story(t, { sh }) {
    // the queue and grill labels go here, not in an app: board, MCP and CLI end the same way
    const labels = t.labels.flatMap((l) => ["--remove-label", l]);
    if (labels.length)
      for (const n of t.order) {
        const r = await sh(["gh", "issue", "edit", String(n), "--repo", t.slug, ...labels]);
        if (!r.ok) throw failure(`gh issue edit ${n}`, r);
      }
    releaseTrackStory(t.gitCommonDir, t.slug, t.track, t.lockId, t.order);
  },
};

// ── the job ────────────────────────────────────────────────────────────────────────────────────────

const logOf = (q: JobQueue, key: string) =>
  join(q.dir(), `${createHash("sha1").update(key).digest("hex").slice(0, 16)}.log`);

function queueOf(deps: Deps): JobQueue {
  const q: JobQueue = new JobQueue(TRACK_CLEAN_KIND, (job) =>
    runJob(job as TrackCleanJob, q, effectsOf(deps)),
  );
  return q;
}

/** The chosen steps from the current one on; the job file always names the step it is at. */
async function runJob(job: TrackCleanJob, q: JobQueue, fx: Effects): Promise<void> {
  const file = logOf(q, job.key);
  const out = (text: string) => appendFileSync(file, `${text}\n`);
  for (let i = job.step; i < job.steps.length; i++) {
    const s = job.steps[i];
    if (!s) continue;
    q.write({ ...job, step: i, at: Date.now() } as TrackCleanJob);
    out(`── ${i + 1}/${job.steps.length} ${s.title}: ${s.detail}`);
    try {
      // a new run on the track (advance waits only for a queued or working cleanup, not for a failed one retried):
      // what the steps found belongs to the run before, the new run's story and session stay untouched
      if (trackLockId(job.target.slug, job.target.track) !== job.target.lockId)
        throw new Error(
          `Auf Spur ${job.target.track} läuft inzwischen ein neuer Lauf – dieses Aufräumen galt dem vorigen und hält an. Verwerfen.`,
        );
      await STEPS[s.id](job.target, {
        fx,
        sh: shell(fx, out),
        force: job.force.includes(s.id),
        out,
      });
    } catch (err) {
      const msg = (err instanceof Error ? err.message : String(err)).trim();
      out(`Fehler: ${msg}`);
      // the lane shows the error as is: it names its step, as drawn („Testserver abbauen: …“), and keeps the
      // output's end
      throw new Error(`${s.title}: ${msg.length > 600 ? `…${msg.slice(-600)}` : msg}`);
    }
  }
  out("── fertig");
  // a finished job leaves nothing behind: its record went with it (cleanupjobs.ts), its log goes too
  rmSync(file, { force: true });
}

function view(q: JobQueue, job: TrackCleanJob): TrackCleanup {
  const at = Math.min(job.step, job.steps.length - 1);
  const s = job.steps[at];
  const failed = job.phase === "failed";
  const file = logOf(q, job.key);
  return {
    phase: job.phase,
    step: at + 1,
    of: job.steps.length,
    label: s ? `${s.title} – ${s.detail}${failed ? "" : " …"}` : job.label,
    error: failed ? (job.error ?? "").trim() : null,
    log: failed && existsSync(file) ? file : null,
    at: new Date(job.at).toISOString(),
  };
}

/** The cleanup jobs by `<slug>#<track>` as the board sees them (a dead worker's job has failed, a queued one gets a
 *  worker): `status` puts them on their tracks. */
export function trackCleanups(deps: Deps & { spawn?: Spawn }): Map<string, TrackCleanup> {
  const q = queueOf(deps);
  const jobs = q.live(deps.now ?? Date.now(), deps.cli ?? [], deps.spawn ?? spawnDetached);
  return new Map(jobs.map((j) => [j.key, view(q, j as TrackCleanJob)]));
}

/** The jobs for the machine's job list (serverjobs.ts). */
export const liveJobs = (now: number, cli: string[], spawn: Spawn): CleanJob[] =>
  queueOf({ cli }).live(now, cli, spawn);

/** What `retry` / `dismiss` take for a job's key. */
export const jobRef = (key: string) => ({ key });

function stepIds(v: unknown, what: string): CleanupStepId[] {
  if (!Array.isArray(v) || v.some((x) => !(STEP_IDS as readonly unknown[]).includes(x)))
    throw new Error(`${what} muss eine Liste aus ${STEP_IDS.join(", ")} sein.`);
  return v as CleanupStepId[];
}

// ── gate entry: the sandcastle gate's track-cleanup* ops, and `hollr gate trackclean` (work, retry, dismiss) ──

export async function trackClean(
  req: SandcastleRequest,
  deps: Deps & { spawn?: Spawn } = {},
): Promise<unknown> {
  const now = deps.now ?? Date.now();
  const cli = deps.cli ?? [];
  const spawn = deps.spawn ?? spawnDetached;
  const q = queueOf(deps);
  const key = () =>
    typeof req.key === "string" && req.key
      ? req.key
      : trackCleanKey(String(req.slug ?? ""), trackIdOf(req.track));
  switch (req.op) {
    case "track-cleanup-check":
      return (await inspect(req, deps)).check;
    case "track-cleanup": {
      const chosen = stepIds(req.steps, "steps");
      const force = stepIds(req.force ?? [], "force");
      const { check, target, label } = await inspect(req, deps);
      const steps = check.steps.filter((s) => chosen.includes(s.id));
      if (!steps.length) throw new Error("Nichts ausgewählt, was noch aufzuräumen ist.");
      for (const s of steps)
        if (s.loss && !force.includes(s.id))
          throw new Error(`${s.title}: erst „Trotzdem verwerfen“ ankreuzen`);
      const k = trackCleanKey(target.slug, target.track);
      const old = q.get(k);
      if (old && old.phase !== "failed") throw new Error("Diese Spur räumt schon auf.");
      const job = q.write({
        key: k,
        label,
        phase: "queued",
        startedAt: now,
        at: now,
        target,
        steps,
        force: steps.filter((s) => force.includes(s.id)).map((s) => s.id),
        step: 0,
      } as TrackCleanJob) as TrackCleanJob;
      writeFileSync(logOf(q, k), `${label} · ${new Date(now).toISOString()}\n`);
      log(TRACK_CLEAN_KIND, `eingereiht: ${label}: ${steps.map((s) => s.id).join(", ")}`);
      q.kick(cli, spawn);
      return { cleanup: view(q, job) };
    }
    case "track-cleanup-retry":
    case "retry": {
      const k = key();
      const old = q.get(k) as TrackCleanJob | undefined;
      if (!old || old.phase !== "failed") throw new Error("Kein fehlgeschlagenes Aufräumen.");
      const { error: _e, pid: _p, ...rest } = old;
      const job = q.write({ ...rest, phase: "queued", at: now } as TrackCleanJob) as TrackCleanJob;
      appendFileSync(logOf(q, k), `── nochmal ab Schritt ${job.step + 1}\n`);
      q.kick(cli, spawn);
      return { cleanup: view(q, job) };
    }
    case "track-cleanup-dismiss":
    case "dismiss": {
      const k = key();
      q.dismiss(k);
      const left = q.get(k) as TrackCleanJob | undefined;
      if (!left) rmSync(logOf(q, k), { force: true });
      return { cleanup: left ? view(q, left) : null };
    }
    case "work":
      await q.work();
      return { ok: true };
    default:
      throw new Error(`Unbekannte Operation „${String(req.op ?? "")}“.`);
  }
}
