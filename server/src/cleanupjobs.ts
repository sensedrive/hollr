/**
 * Background jobs of „Aufräumen“ (Docker, Caches): AGENTS.md – slow work is confirmed, then runs on the server; the
 * entry shows „läuft …“, a failure stays on it with the output until retried or dropped. One file per job in
 * `<state>/<kind>/jobs/`, one detached worker per kind (`hollr gate <kind> {"op":"work"}`) runs them one after the
 * other – the disk is the bottleneck, and docker takes one removal at a time anyway. A finished job is gone.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { stateDir } from "./hiddenspaces";
import { log } from "./log";
import type { spawnDetached } from "./sandcastle";

export interface CleanJob {
  /** the entry it belongs to (`image:sha256:…`, `cache:bun`, …) */
  key: string;
  /** what the log and a failure name */
  label: string;
  phase: "queued" | "running" | "failed";
  startedAt: number;
  /** when the phase last changed */
  at: number;
  pid?: number;
  /** failed: why, with the command's output */
  error?: string;
  /** what the confirmation said yes to (`force`, `volumes`) – kept for a retry */
  opts?: Record<string, boolean>;
  /** the exact entries the confirmation listed (build folders, Mole's candidates) – nothing beyond them goes */
  paths?: string[];
}

export type Spawn = typeof spawnDetached;

/** a job „running“ this long, or whose worker is gone, failed */
export const STALE_MS = 45 * 60_000;

export function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

/** written whole and renamed into place: the gate reads while the worker writes */
export function writeJson(file: string, data: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(data)}\n`);
  renameSync(tmp, file);
}

export function alive(pid: number | undefined): boolean {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    // EPERM: it runs, as another user
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** The last lines of a command's output – what a failed job shows. */
export function tail(out: string, lines = 12): string {
  return out.trim().split("\n").slice(-lines).join("\n").slice(-2000);
}

export class JobQueue {
  constructor(
    /** the gate command and the state folder's name */
    readonly kind: string,
    private readonly runJob: (job: CleanJob) => Promise<void>,
  ) {}

  dir = () => join(stateDir(), this.kind, "jobs");
  private file = (key: string) =>
    join(this.dir(), `${createHash("sha1").update(key).digest("hex").slice(0, 16)}.json`);
  private lock = () => join(this.dir(), "worker.lock");
  private workerPid = () => Number(readJson<number>(this.lock()) ?? 0);

  read(): CleanJob[] {
    let names: string[];
    try {
      names = readdirSync(this.dir()).filter((n) => n.endsWith(".json"));
    } catch {
      return [];
    }
    return names
      .map((n) => readJson<CleanJob>(join(this.dir(), n)))
      .filter((j): j is CleanJob => !!j?.key)
      .sort((a, b) => a.startedAt - b.startedAt);
  }

  get(key: string): CleanJob | undefined {
    return readJson<CleanJob>(this.file(key)) ?? undefined;
  }

  write(job: CleanJob): CleanJob {
    writeJson(this.file(job.key), job);
    return job;
  }

  /** queued for the worker; a job of the same entry that runs is left alone */
  queue(
    key: string,
    label: string,
    now: number,
    opts?: Record<string, boolean>,
    paths?: string[],
  ): CleanJob {
    const old = this.get(key);
    if (old && old.phase !== "failed") return old;
    return this.write({
      key,
      label,
      phase: "queued",
      startedAt: now,
      at: now,
      ...(opts ? { opts } : {}),
      ...(paths ? { paths } : {}),
    });
  }

  /** a refusal found before anything ran: stays on its entry like a failure */
  fail(key: string, label: string, now: number, error: string): CleanJob {
    return this.write({ key, label, phase: "failed", startedAt: now, at: now, error });
  }

  dismiss(key: string): void {
    if (this.get(key)?.phase === "failed") rmSync(this.file(key), { force: true });
  }

  private lockWorker(): boolean {
    mkdirSync(this.dir(), { recursive: true });
    for (let i = 0; i < 2; i++) {
      try {
        writeFileSync(this.lock(), String(process.pid), { flag: "wx" });
        return true;
      } catch {
        if (alive(this.workerPid())) return false;
        rmSync(this.lock(), { force: true });
      }
    }
    return false;
  }

  /** Starts the worker for queued jobs unless one runs. */
  kick(cli: string[], spawn: Spawn): void {
    if (!cli.length || !this.read().some((j) => j.phase === "queued") || alive(this.workerPid()))
      return;
    const req = join(this.dir(), "work-request.json");
    writeJson(req, { op: "work" });
    spawn([...cli, "gate"], {
      env: { ...Bun.env, SSH_ORIGINAL_COMMAND: this.kind, BUN_BE_BUN: undefined },
      stdin: req,
    });
  }

  /** The jobs as the apps see them: a running one whose worker died or that hangs turns into a failure, queued
   *  ones without a worker get one. */
  live(now: number, cli: string[], spawn: Spawn): CleanJob[] {
    const jobs = this.read().map((j) => {
      if (j.phase !== "running" || (alive(j.pid) && now - j.at < STALE_MS)) return j;
      return this.write({
        ...j,
        phase: "failed",
        at: now,
        error: alive(j.pid)
          ? "Abgebrochen: lief länger als 45 Minuten ohne fertig zu werden."
          : "Abgebrochen: der Hintergrundprozess endete vorher (Neustart?). Nochmal versuchen.",
      });
    });
    this.kick(cli, spawn);
    return jobs;
  }

  /** The worker (detached): the queued jobs, oldest first, one at a time; `after` runs once the queue is empty. */
  async work(after?: () => Promise<void>): Promise<void> {
    let did = false;
    for (;;) {
      if (!this.lockWorker()) return;
      try {
        for (;;) {
          const job = this.read().find((j) => j.phase === "queued");
          if (!job) break;
          did = true;
          const running = this.write({
            ...job,
            phase: "running",
            pid: process.pid,
            at: Date.now(),
          });
          try {
            await this.runJob(running);
            rmSync(this.file(job.key), { force: true });
            log(this.kind, `fertig: ${job.label}`);
          } catch (err) {
            const error = err instanceof Error ? err.message : String(err);
            log(this.kind, `fehlgeschlagen: ${job.label}: ${error.split("\n")[0]}`);
            // what the job wrote of itself while it ran (its current step) stays with the failure
            const last = this.get(job.key) ?? running;
            this.write({ ...last, phase: "failed", at: Date.now(), error });
          }
        }
      } finally {
        rmSync(this.lock(), { force: true });
      }
      if (!this.read().some((j) => j.phase === "queued")) break;
    }
    if (did && after) await after();
  }
}
