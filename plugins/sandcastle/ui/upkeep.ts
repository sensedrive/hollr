/**
 * Versionen as a guided „Einrichten & Aktualisieren“ (Recto `sandcastle-versionen-2`/`-3`), pure: each project ×
 * machine's next step from the machines' gate `upkeep-state`, the migration PRs (plugin /api/upkeep/pulls) and the
 * machines' lul-workr; the plan of every step to all current; which planned steps may start now. Nothing here
 * starts anything – a step runs only on the user's click (one per cell, or the confirmed plan).
 */
import type { HeadPull, Server } from "./types";
import { newer } from "./versions";

export const MIGRATE_BRANCH = "lul-workr/migrate-bundle";
/** steps of one machine at the same time */
export const PER_MACHINE = 2;

export type JobKind = "clone" | "migrate" | "pull" | "image";

export interface UpkeepJob {
  kind: JobKind | "install";
  running: boolean;
  exit: number | null;
  log: string | null;
  startedAt: string | null;
}

/** `lul-workr project check --json`, reduced (server sandcastleupkeep.ts). */
export interface CheckReport {
  mode: "bundle" | "forked" | "none";
  ok: boolean;
  required: string | null;
  installed: string | null;
  satisfied: boolean | null;
  problems: string[];
  warnings: string[];
}

/** One project on one machine as gate `upkeep-state` answers it. */
export interface UpkeepProject {
  slug: string;
  path: string;
  cloned: boolean;
  check: CheckReport | null;
  checkError?: string;
  image?: string | null;
  imageError?: string;
  git: { branch: string | null; clean: boolean; defaultBranch: string } | null;
  jobs: Partial<Record<JobKind, UpkeepJob>>;
  pr: { number: number; url: string } | null;
}

export interface MigratePreviewFile {
  path: string;
  kind: "add" | "change" | "remove";
  diff: string | null;
  added: number;
  removed: number;
  whitespace: boolean;
}

export interface MigratePreview {
  host: string;
  slug: string;
  branch: string;
  base: { branch: string | null; sha: string; dirty: boolean; defaultBranch: string };
  files: MigratePreviewFile[];
  mapped: string[];
  unmapped: string[];
}

/** What the view knows of one machine for the steps. */
export interface UpkeepMachine {
  server: Server;
  /** lul-workr installed (null = missing, undefined = unknown) */
  installed: string | null | undefined;
  /** a newer lul-workr exists (gate `tools`) */
  behind: boolean;
  /** by lower-cased slug; null = not asked yet or no answer (`error`) */
  projects: Map<string, UpkeepProject> | null;
  /** the machine's hollr has no upkeep ops (older) or did not answer */
  error?: string;
}

export type MigratePullState = HeadPull | null | { error: string } | undefined;

export type CellStep =
  | { kind: "ok" }
  | { kind: "none" }
  | { kind: "offline" }
  | { kind: "unknown"; reason: string }
  | { kind: "update"; reason: "unmet" | "newer" | "missing" }
  | { kind: "clone"; path: string }
  | { kind: "migrate" }
  | { kind: "migrate-elsewhere"; on: string }
  | { kind: "wait-pr"; pr: HeadPull }
  | { kind: "pull"; pr: HeadPull }
  | { kind: "pull-blocked"; pr: HeadPull; reason: string }
  | { kind: "image"; reason: string }
  | { kind: "fix"; problems: string[] }
  | { kind: "running"; job: JobKind | "update"; line: string; on?: string }
  | { kind: "failed"; job: JobKind; exit: number; log: string; retry: CellStep };

const key = (slug: string) => slug.toLowerCase();
/** /Users/martin/projects/x → ~/projects/x */
export const tilde = (p: string) => p.replace(/^\/(?:Users|home)\/[^/]+/, "~");
export const lastLine = (log?: string | null) => log?.trim().split("\n").pop()?.trim() ?? "";

/**
 * The machine that opens a forked project's migration PR – once for all machines: an online one with the checkout
 * still forked; the one whose migrate job exists first, then the newest lul-workr (its migrate knows the most), then
 * this machine, then by name.
 */
export function migratorOf(slug: string, machines: UpkeepMachine[]): UpkeepMachine | null {
  const k = key(slug);
  const able = machines.filter(
    (m) => m.server.online && !m.error && m.projects?.get(k)?.check?.mode === "forked",
  );
  // a machine that already migrates (or did: its worktree, its branch) stays the one – an update elsewhere must not
  // hand the next click to a second machine
  const began = (m: UpkeepMachine) => Number(!!m.projects?.get(k)?.jobs.migrate);
  able.sort(
    (a, b) =>
      began(b) - began(a) ||
      (newer(a.installed ?? undefined, b.installed)
        ? -1
        : newer(b.installed ?? undefined, a.installed)
          ? 1
          : 0) ||
      Number(b.server.self) - Number(a.server.self) ||
      a.server.label.localeCompare(b.server.label, "de"),
  );
  return able[0] ?? null;
}

const STEP_JOB: Partial<Record<CellStep["kind"], JobKind>> = {
  clone: "clone",
  migrate: "migrate",
  pull: "pull",
  image: "image",
};

/**
 * The cell's next step. A running job of the project on this machine shows as running; a failed one only while its
 * step is still the next (fixed by hand meanwhile = gone). `migrating`: the project's migrate job on its migrator.
 */
export function cellStep(
  slug: string,
  m: UpkeepMachine,
  migrator: UpkeepMachine | null,
  pr: MigratePullState,
  updating: boolean,
): CellStep {
  if (!m.server.online) return { kind: "offline" };
  if (m.error || !m.projects) return { kind: "unknown", reason: m.error ?? "fragt …" };
  const p = m.projects.get(key(slug));
  if (!p) return { kind: "unknown", reason: "keine Antwort zu diesem Projekt" };
  const running = Object.values(p.jobs).find((j) => j?.running && j.kind !== "install");
  if (running)
    return { kind: "running", job: running.kind as JobKind, line: lastLine(running.log) };
  // the migration happens once, on its migrator: every machine with the forked checkout shows it running there
  const elsewhere =
    migrator && migrator !== m && p.check?.mode === "forked"
      ? migrator.projects?.get(key(slug))?.jobs.migrate
      : undefined;
  if (elsewhere?.running && migrator)
    return {
      kind: "running",
      job: "migrate",
      line: lastLine(elsewhere.log),
      on: migrator.server.label,
    };
  const base = baseStep(p, m, migrator, pr, updating);
  const job = STEP_JOB[base.kind];
  const last = job ? p.jobs[job] : undefined;
  if (job && last && !last.running && last.exit)
    return { kind: "failed", job, exit: last.exit, log: last.log ?? "", retry: base };
  return base;
}

function baseStep(
  p: UpkeepProject,
  m: UpkeepMachine,
  migrator: UpkeepMachine | null,
  pr: MigratePullState,
  updating: boolean,
): CellStep {
  if (!p.cloned) return { kind: "clone", path: p.path };
  if (updating) return { kind: "running", job: "update", line: "lul-workr wird aktualisiert …" };
  if (m.installed === null) return { kind: "update", reason: "missing" };
  const c = p.check;
  if (!c) return { kind: "unknown", reason: p.checkError ?? "project check ohne Antwort" };
  if (c.mode === "none") return { kind: "none" };
  if (c.mode === "forked") {
    const open = pr && !("error" in pr) && pr.state !== "closed" ? pr : null;
    if (open?.state === "merged") {
      if (!p.git) return { kind: "pull-blocked", pr: open, reason: "kein Git-Stand" };
      if (p.git.branch !== p.git.defaultBranch)
        return {
          kind: "pull-blocked",
          pr: open,
          reason: `steht auf ${p.git.branch ?? "keinem Branch"}, nicht ${p.git.defaultBranch}`,
        };
      if (!p.git.clean) return { kind: "pull-blocked", pr: open, reason: "lokale Änderungen" };
      return { kind: "pull", pr: open };
    }
    if (open) return { kind: "wait-pr", pr: open };
    // not asked yet: no „Umstellen“ before it is clear there is no PR (a failed lookup counts as none – the job
    // finds an open PR itself instead of opening a second one)
    if (pr === undefined) return { kind: "unknown", reason: "PR-Stand wird geladen" };
    if (migrator && migrator !== m) return { kind: "migrate-elsewhere", on: migrator.server.label };
    return { kind: "migrate" };
  }
  if (c.satisfied === false) return { kind: "update", reason: "unmet" };
  if (p.image) return { kind: "image", reason: p.image };
  const problems = c.problems.filter((x) => !/erfüllt den Bereich/.test(x));
  if (problems.length) return { kind: "fix", problems };
  if (m.behind) return { kind: "update", reason: "newer" };
  return { kind: "ok" };
}

// ── the plan ─────────────────────────────────────────────────────────────────────────────────────

export type StepKind = "update" | "migrate" | "clone" | "pull" | "image";

export interface PlanStep {
  id: string;
  kind: StepKind;
  server: string;
  slug?: string;
  /** what the row says: machine, project, path */
  title: string;
  detail: string;
  /** ids that must be done first (the machine's update before its migrations and images) */
  after: string[];
}

export const GROUPS: { kind: StepKind; title: string; sub: string }[] = [
  {
    kind: "update",
    title: "Rechner aktualisieren",
    sub: "zuerst – die anderen Schritte eines Rechners warten darauf",
  },
  {
    kind: "migrate",
    title: "Projekte umstellen",
    sub: "einmal je Projekt · ein PR, nie direkt auf main",
  },
  { kind: "clone", title: "Einrichten", sub: "klonen in den Projektordner des Rechners" },
  {
    kind: "pull",
    title: "Pull nach dem Merge",
    sub: "nur ein sauberer Checkout auf seinem Hauptbranch",
  },
  { kind: "image", title: "Images bauen", sub: "lul-workr image build – nach dem Update" },
];

export interface PlanInput {
  machines: UpkeepMachine[];
  /** the slugs of the rows, in their order, with their name */
  rows: { slug: string; name: string }[];
  steps: Map<string, Map<string, CellStep>>;
  /** machines whose lul-workr needs the update (Aktualisieren / Installieren) */
  needsUpdate: Set<string>;
  latest?: string;
}

/** Every step to all current, grouped like GROUPS; a machine's update goes before its migrations and images. */
export function buildPlan(input: PlanInput): PlanStep[] {
  const out: PlanStep[] = [];
  const updateId = (server: string) => `update:${server}`;
  for (const m of input.machines)
    if (input.needsUpdate.has(m.server.id))
      out.push({
        id: updateId(m.server.id),
        kind: "update",
        server: m.server.id,
        title: `${m.server.label} · ${m.installed ?? "fehlt"} → ${input.latest ?? "neueste"}`,
        detail: "install · skills link --fix · doctor",
        after: [],
      });
  const after = (server: string) => (input.needsUpdate.has(server) ? [updateId(server)] : []);
  for (const { slug, name } of input.rows)
    for (const m of input.machines) {
      const s = input.steps.get(m.server.id)?.get(key(slug));
      const step = s?.kind === "failed" ? s.retry : s;
      const label = m.server.label;
      if (step?.kind === "migrate")
        out.push({
          id: `migrate:${key(slug)}`,
          kind: "migrate",
          server: m.server.id,
          slug,
          title: name,
          detail: `auf ${label} · Branch ${MIGRATE_BRANCH} → PR`,
          after: after(m.server.id),
        });
      else if (step?.kind === "clone")
        out.push({
          id: `clone:${m.server.id}:${key(slug)}`,
          kind: "clone",
          server: m.server.id,
          slug,
          title: `${name} → ${label}`,
          detail: `git clone → ${tilde(step.path)} · dann project check`,
          after: [],
        });
      else if (step?.kind === "pull")
        out.push({
          id: `pull:${m.server.id}:${key(slug)}`,
          kind: "pull",
          server: m.server.id,
          slug,
          title: `${name} auf ${label}`,
          detail: `PR #${step.pr.number} gemergt · git pull --ff-only`,
          after: [],
        });
      else if (step?.kind === "image")
        out.push({
          id: `image:${m.server.id}:${key(slug)}`,
          kind: "image",
          server: m.server.id,
          slug,
          title: `${name} auf ${label}`,
          detail: step.reason,
          after: after(m.server.id),
        });
    }
  const rank = new Map(GROUPS.map((g, i) => [g.kind, i]));
  // stable: within a group the rows' order
  return out
    .map((s, i) => [s, i] as const)
    .sort((a, b) => (rank.get(a[0].kind) ?? 0) - (rank.get(b[0].kind) ?? 0) || a[1] - b[1])
    .map(([s]) => s);
}

/** „2 Rechner aktualisieren · 9 umstellen (9 PRs) · 11 einrichten · 1 Image bauen“, and the PRs still open. */
export function planParts(plan: PlanStep[], waiting: number): string[] {
  const n = (k: StepKind) => plan.filter((s) => s.kind === k).length;
  const parts: string[] = [];
  const u = n("update");
  if (u) parts.push(`${u} Rechner aktualisieren`);
  const mig = n("migrate");
  if (mig) parts.push(`${mig} umstellen (${mig} ${mig === 1 ? "PR" : "PRs"})`);
  const c = n("clone");
  if (c) parts.push(`${c} einrichten`);
  const p = n("pull");
  if (p) parts.push(`${p}× Pull`);
  const i = n("image");
  if (i) parts.push(`${i} ${i === 1 ? "Image" : "Images"} bauen`);
  if (waiting) parts.push(`${waiting} ${waiting === 1 ? "PR wartet" : "PRs warten"} auf Merge`);
  return parts;
}

// ── running the plan ─────────────────────────────────────────────────────────────────────────────

export type RunState = "todo" | "running" | "done" | "failed" | "blocked" | "off";

export interface RunStep {
  step: PlanStep;
  state: RunState;
  /** what the row shows under the title: the log's last line, the result, why it failed */
  note?: string;
  log?: string;
  /** when the step was started (ms) – its job must be at least that young */
  startedAt?: number;
}

/**
 * The steps to start now: chosen, not started, everything before them done, at most PER_MACHINE running per
 * machine. A step whose prerequisite failed is blocked (the rest goes on).
 */
export function startable(run: RunStep[]): { start: RunStep[]; blocked: RunStep[] } {
  const byId = new Map(run.map((r) => [r.step.id, r]));
  const busy = new Map<string, number>();
  /** machines whose lul-workr is being replaced: nothing else of theirs beside it */
  const updating = new Set<string>();
  for (const r of run)
    if (r.state === "running") {
      busy.set(r.step.server, (busy.get(r.step.server) ?? 0) + 1);
      if (r.step.kind === "update") updating.add(r.step.server);
    }
  const start: RunStep[] = [];
  const blocked: RunStep[] = [];
  for (const r of run) {
    if (r.state !== "todo") continue;
    const deps = r.step.after
      .map((id) => byId.get(id))
      .filter((d): d is RunStep => !!d && d.state !== "off");
    if (deps.some((d) => d.state === "failed" || d.state === "blocked")) {
      blocked.push(r);
      continue;
    }
    if (deps.some((d) => d.state !== "done")) continue;
    const n = busy.get(r.step.server) ?? 0;
    if (n >= PER_MACHINE || updating.has(r.step.server) || (r.step.kind === "update" && n > 0))
      continue;
    start.push(r);
    busy.set(r.step.server, n + 1);
    if (r.step.kind === "update") updating.add(r.step.server);
  }
  return { start, blocked };
}

export function progress(run: RunStep[]): {
  done: number;
  failed: number;
  running: number;
  total: number;
  finished: boolean;
} {
  const chosen = run.filter((r) => r.state !== "off");
  const count = (s: RunState) => chosen.filter((r) => r.state === s).length;
  const failed = count("failed") + count("blocked");
  return {
    done: count("done"),
    failed,
    running: count("running"),
    total: chosen.length,
    finished: chosen.every(
      (r) => r.state === "done" || r.state === "failed" || r.state === "blocked",
    ),
  };
}

/**
 * Where a started step stands from the machine's job (started at or after `since`): still running, done, or
 * failed with its exit. undefined = the job is not visible yet (just started) or older than the step.
 */
export function jobOutcome(
  job: UpkeepJob | undefined,
  since: number,
): { state: RunState; note: string; log?: string } | undefined {
  if (!job?.startedAt || Date.parse(job.startedAt) < since - 5000) return undefined;
  if (job.running) return { state: "running", note: lastLine(job.log) || "startet …" };
  if (job.exit)
    return {
      state: "failed",
      note: `Exit ${job.exit}${lastLine(job.log) ? ` · ${lastLine(job.log)}` : ""}`,
      log: job.log ?? "",
    };
  return { state: "done", note: lastLine(job.log) || "fertig" };
}
