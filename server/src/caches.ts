/**
 * „Aufräumen“ › Caches (`hollr gate caches`): the developer tools' caches on this machine – bun, npm, pnpm, yarn,
 * Homebrew, Xcode's DerivedData and simulators, cargo, pip, uv, Go, Playwright's browsers – with their size. Only
 * what exists here is listed; sizes come from `du` in a detached scan (`{"op":"refresh"}`), cached.
 *
 * A cache is cleared only with its tool's own command (`bun pm cache rm`, `npm cache clean --force`, `brew cleanup
 * -s`, `xcrun simctl delete unavailable` …), shown before it runs, as a background job (cleanupjobs). One without
 * such a command (DerivedData, Playwright's old browsers, cargo without cargo-cache) is only shown – Hollr deletes no
 * folders.
 */
import { existsSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, hostname, platform } from "node:os";
import { join } from "node:path";
import { type CleanJob, JobQueue, readJson, type Spawn, tail, writeJson } from "./cleanupjobs";
import { disk } from "./docker";
import { stateDir as hollrStateDir } from "./hiddenspaces";
import { log } from "./log";
import { type MoleState, preview as molePreview, runMole } from "./mole";
import { claim, run, spawnDetached } from "./sandcastle";
import { jobEnv } from "./sandcastlesetup";

// ── the known caches (pure, tested) ────────────────────────────────────────────────────────────────

export interface CacheDef {
  id: string;
  label: string;
  /** home-relative folders, the first that exists is the cache */
  mac?: string[];
  linux?: string[];
  /** the tool whose own command clears it */
  bin?: string;
  args?: string[];
  /** what clearing costs */
  note: string;
  /** no clear command: why it is only shown */
  showOnly?: string;
  /** clearing needs this tool besides `bin` (cargo cache → cargo-cache) */
  needs?: string;
}

export const CACHES: CacheDef[] = [
  {
    id: "bun",
    label: "bun",
    mac: [".bun/install/cache"],
    linux: [".bun/install/cache"],
    bin: "bun",
    args: ["pm", "cache", "rm"],
    note: "lädt beim nächsten Install neu",
  },
  {
    id: "npm",
    label: "npm",
    mac: [".npm/_cacache"],
    linux: [".npm/_cacache"],
    bin: "npm",
    args: ["cache", "clean", "--force"],
    note: "lädt beim nächsten Install neu",
  },
  {
    id: "pnpm",
    label: "pnpm",
    mac: ["Library/pnpm/store"],
    linux: [".local/share/pnpm/store"],
    bin: "pnpm",
    args: ["store", "prune"],
    note: "nur Pakete, die kein Projekt mehr nutzt",
  },
  {
    id: "yarn",
    label: "yarn",
    mac: [".yarn/berry/cache"],
    linux: [".yarn/berry/cache"],
    bin: "yarn",
    args: ["cache", "clean", "--mirror"],
    note: "lädt beim nächsten Install neu",
  },
  {
    id: "yarn1",
    label: "yarn 1",
    mac: ["Library/Caches/Yarn"],
    linux: [".cache/yarn"],
    bin: "yarn",
    args: ["cache", "clean"],
    note: "lädt beim nächsten Install neu",
  },
  {
    id: "brew",
    label: "Homebrew",
    mac: ["Library/Caches/Homebrew"],
    linux: [".cache/Homebrew"],
    bin: "brew",
    args: ["cleanup", "-s"],
    note: "alte Downloads und Versionen; Installiertes bleibt",
  },
  {
    id: "derived",
    label: "Xcode DerivedData",
    mac: ["Library/Developer/Xcode/DerivedData"],
    note: "Xcode baut es beim nächsten Build neu",
    showOnly: "Xcode hat keinen Befehl dafür – in Xcode: Product › Clean Build Folder",
  },
  {
    id: "simulators",
    label: "Simulatoren",
    mac: ["Library/Developer/CoreSimulator/Devices"],
    bin: "xcrun",
    args: ["simctl", "delete", "unavailable"],
    note: "nur Geräte, die kein installiertes Xcode mehr kennt",
  },
  {
    id: "cargo",
    label: "Cargo-Registry",
    mac: [".cargo/registry"],
    linux: [".cargo/registry"],
    bin: "cargo",
    args: ["cache", "--autoclean"],
    needs: "cargo-cache",
    note: "lädt beim nächsten Build neu",
  },
  {
    id: "pip",
    label: "pip",
    mac: ["Library/Caches/pip"],
    linux: [".cache/pip"],
    bin: "pip3",
    args: ["cache", "purge"],
    note: "lädt beim nächsten Install neu",
  },
  {
    id: "uv",
    label: "uv",
    mac: [".cache/uv", "Library/Caches/uv"],
    linux: [".cache/uv"],
    bin: "uv",
    args: ["cache", "clean"],
    note: "lädt beim nächsten Install neu",
  },
  {
    id: "go",
    label: "Go-Build",
    mac: ["Library/Caches/go-build"],
    linux: [".cache/go-build"],
    bin: "go",
    args: ["clean", "-cache"],
    note: "baut beim nächsten Mal neu",
  },
  {
    id: "playwright",
    label: "Playwright",
    mac: ["Library/Caches/ms-playwright"],
    linux: [".cache/ms-playwright"],
    note: "Browser der Playwright-Versionen",
    showOnly: "Playwright räumt alte Browser beim nächsten „playwright install“ selbst ab",
  },
];

export interface FoundCache {
  id: string;
  label: string;
  path: string;
  note: string;
  /** the command that clears it, as shown; null = only shown */
  command: string | null;
  /** why there is none */
  showOnly?: string;
  /** Playwright: browser folders older than the newest of their kind */
  old?: string[];
}

/** The caches that exist here, each with its command when the tool (and what it needs) is installed. */
export function findCaches(opts: {
  home: string;
  mac: boolean;
  exists: (path: string) => boolean;
  bin: (name: string) => string | undefined;
  list?: (path: string) => string[];
}): FoundCache[] {
  const out: FoundCache[] = [];
  for (const d of CACHES) {
    const rel = (opts.mac ? d.mac : d.linux)?.find((p) => opts.exists(join(opts.home, p)));
    if (!rel) continue;
    const path = join(opts.home, rel);
    let showOnly = d.showOnly;
    if (!showOnly && d.bin && !opts.bin(d.bin)) showOnly = `${d.bin} ist nicht installiert`;
    if (!showOnly && d.needs && !opts.bin(d.needs))
      showOnly = `${d.needs} ist nicht installiert – nur angezeigt`;
    const old = d.id === "playwright" ? oldBrowsers(opts.list?.(path) ?? []) : undefined;
    out.push({
      id: d.id,
      label: d.label,
      path,
      note: d.note,
      command: showOnly ? null : [d.bin, ...(d.args ?? [])].join(" "),
      ...(showOnly ? { showOnly } : {}),
      ...(old ? { old } : {}),
    });
  }
  return out;
}

/** Playwright's browser folders (`chromium-1155`, `chromium_headless_shell-1169`, `ffmpeg-1011`) that a newer one of
 *  the same kind replaced. */
export function oldBrowsers(names: string[]): string[] {
  const newest = new Map<string, number>();
  const parsed: { name: string; kind: string; rev: number }[] = [];
  for (const name of names) {
    const [, kind, rev] = name.match(/^([a-z_]+)-(\d+)$/) ?? [];
    if (kind) parsed.push({ name, kind, rev: Number(rev) });
  }
  for (const p of parsed) newest.set(p.kind, Math.max(newest.get(p.kind) ?? 0, p.rev));
  return parsed
    .filter((p) => p.rev < (newest.get(p.kind) ?? 0))
    .map((p) => p.name)
    .sort();
}

/** `du -sk` output → KiB of the first line, in bytes; null when unreadable */
export function parseDuK(out: string): number | null {
  const n = Number(out.trim().split(/\s+/)[0]);
  return Number.isFinite(n) && out.trim() ? n * 1024 : null;
}

/** Why a cache can't be cleared here, or null. */
export function cleanRefusal(c: Pick<FoundCache, "command" | "showOnly">): string | null {
  if (!c.command) return c.showOnly ?? "Kein eigener Befehl zum Leeren.";
  return null;
}

// ── files ──────────────────────────────────────────────────────────────────────────────────────────

interface CacheEntry extends FoundCache {
  /** bytes; absent until measured */
  size?: number;
  /** Playwright: what the old browsers take */
  oldSize?: number;
}

interface ScanFile {
  version: number;
  host: string;
  at: number;
  caches: CacheEntry[];
  /** macOS: Mole's previews, or that it is missing */
  mole?: MoleState;
}

const VERSION = 1;
const TTL = 30 * 60_000;
const JOB_MS = 20 * 60_000;
const dir = () => join(hollrStateDir(), "caches");
const scanFile = () => join(dir(), "scan.json");
const progressFile = () => join(dir(), "progress.json");
const claimFile = () => join(dir(), "refresh.claim");
const home = () => Bun.env.HOME ?? homedir();

function readScan(): ScanFile | null {
  const s = readJson<ScanFile>(scanFile());
  return s?.version === VERSION ? s : null;
}

function mtimeOf(path: string): number {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return 0;
  }
}

/** the tools' PATH: the gate's, the installers' folders and fnm's default Node (npm, pnpm, yarn live there) */
function env(): Record<string, string | undefined> {
  const e = jobEnv();
  const fnm = join(home(), ".local", "share", "fnm", "aliases", "default", "bin");
  return { ...e, PATH: [fnm, e.PATH ?? ""].join(":") };
}

function bin(name: string): string | undefined {
  for (const d of (env().PATH ?? "").split(":"))
    if (d && existsSync(join(d, name))) return join(d, name);
  return undefined;
}

const list = (path: string) => {
  try {
    return readdirSync(path);
  } catch {
    return [];
  }
};

async function du(path: string): Promise<number | null> {
  const r = await run(["du", "-sk", path], { timeoutMs: 15 * 60_000 });
  // du answers with what it could read even when one folder is locked
  return parseDuK(r.out);
}

/** Finds the caches, writes the list at once, then measures one after the other. Runs detached. */
export async function refresh(now = Date.now()): Promise<ScanFile> {
  const found = findCaches({
    home: home(),
    mac: platform() === "darwin",
    exists: existsSync,
    bin,
    list,
  });
  const last = new Map((readScan()?.caches ?? []).map((c) => [c.id, c]));
  // the last sizes stay while the new ones are measured
  const scan: ScanFile = {
    version: VERSION,
    host: hostname(),
    at: now,
    caches: found.map((c) => {
      const before = last.get(c.id);
      return { ...c, ...(before?.size !== undefined ? { size: before.size } : {}) };
    }),
    // Mole's last preview stays while the new one runs
    ...(readScan()?.mole ? { mole: readScan()?.mole } : {}),
  };
  writeJson(scanFile(), scan);
  for (const [i, c] of scan.caches.entries()) {
    writeJson(progressFile(), { done: i, total: scan.caches.length, startedAt: now });
    const size = await du(c.path);
    if (size !== null) c.size = size;
    if (c.old?.length) {
      let oldSize = 0;
      for (const o of c.old) oldSize += (await du(join(c.path, o))) ?? 0;
      c.oldSize = oldSize;
    }
    writeJson(scanFile(), scan);
  }
  if (platform() === "darwin") {
    const mo = bin("mo");
    const brew = !!bin("brew");
    scan.mole = mo
      ? { ...(await molePreview(mo, home(), env())), brew }
      : { installed: false, brew };
    writeJson(scanFile(), scan);
  }
  rmSync(claimFile(), { force: true });
  return scan;
}

function kick(cli: string[], force: boolean, now: number): void {
  const last = readScan();
  if (!force && last && now - last.at < TTL) return;
  if (!cli.length || !claim(claimFile(), JOB_MS, now)) return;
  writeJson(progressFile(), { done: 0, total: 0, startedAt: now });
  const req = join(dir(), "refresh-request.json");
  writeFileSync(req, `${JSON.stringify({ op: "refresh" })}\n`);
  spawnDetached([...cli, "gate"], {
    env: { ...Bun.env, SSH_ORIGINAL_COMMAND: "caches", BUN_BE_BUN: undefined },
    stdin: req,
  });
}

// ── jobs ───────────────────────────────────────────────────────────────────────────────────────────

/** Clears one cache with its tool's own command – looked up again, the tool may be gone meanwhile. */
async function runJob(job: CleanJob): Promise<void> {
  const id = job.key.replace(/^cache:/, "");
  if (id.startsWith("mole-"))
    return runMole(id, job.paths ?? [], {
      mo: bin("mo"),
      brew: bin("brew"),
      home: home(),
      env: env(),
    });
  const def = CACHES.find((d) => d.id === id);
  const c = readScan()?.caches.find((x) => x.id === id);
  if (!def || !c) throw new Error("Nicht mehr in der Liste – neu prüfen.");
  const why = cleanRefusal(c);
  if (why) throw new Error(why);
  const exe = def.bin ? bin(def.bin) : undefined;
  if (!exe) throw new Error(`${def.bin} ist nicht installiert`);
  const r = await run([exe, ...(def.args ?? [])], {
    cwd: home(),
    timeoutMs: 45 * 60_000,
    env: env(),
  });
  if (!r.ok) throw new Error(`${c.command}: ${tail(`${r.out}\n${r.err}`)}`);
}

const jobs = new JobQueue("caches", runJob);

/** The clearing jobs as the apps see them (a job whose worker died has failed); queued ones get a worker. */
export const liveJobs = (now: number, cli: string[], spawn: Spawn): CleanJob[] =>
  jobs.live(now, cli, spawn);

/** What `retry` / `dismiss` take for a job's key: the cache's (or Mole job's) id. */
export const jobRef = (key: string) => ({ id: key.replace(/^cache:/, "") });

export interface CachesRequest {
  op?: "scan" | "rescan" | "refresh" | "clean" | "mole" | "retry" | "dismiss" | "work";
  /** clean, retry, dismiss: the cache's id (`bun`, `brew` …); mole: `mole-install` · `mole-purge` · `mole-clean` */
  id?: string;
  /** mole-purge: the preview's paths the confirmation listed – nothing beyond them goes */
  paths?: string[];
}

export const MOLE_JOBS = ["mole-install", "mole-purge", "mole-clean"] as const;

/** Why a Mole job can't start, or null (pure, tested). */
export function moleRefusal(
  id: string,
  mole: MoleState | undefined,
  paths: string[],
  mac: boolean,
): string | null {
  if (!mac) return "Mole gibt es hier nur für macOS.";
  if (!(MOLE_JOBS as readonly string[]).includes(id)) return "Unbekannter Mole-Auftrag.";
  if (id === "mole-install") {
    if (mole?.installed) return "Mole ist schon installiert.";
    return mole?.brew ? null : "Homebrew fehlt – Mole bitte selbst installieren.";
  }
  if (!mole?.installed) return "Mole ist nicht installiert.";
  if (id === "mole-purge") {
    const known = new Set((mole.purge?.items ?? []).filter((i) => !i.cloud).map((i) => i.path));
    if (!paths.length) return "Nichts bestätigt.";
    if (paths.some((p) => !known.has(p)))
      return "Die Liste passt nicht mehr zu Moles Vorschau – neu prüfen.";
    if (paths.length !== known.size)
      return "Mole entfernt alle Kandidaten der Vorschau – die Bestätigung muss alle nennen.";
    return null;
  }
  return mole.clean ? null : "Noch keine Vorschau von mo clean – neu prüfen.";
}

function queueMole(id: string, paths: string[], now: number): CleanJob {
  const why = moleRefusal(id, readScan()?.mole, paths, platform() === "darwin");
  if (why) throw new Error(why);
  const label =
    {
      "mole-install": "brew install mole",
      "mole-purge": "mo purge --yes",
      "mole-clean": "mo clean",
    }[id] ?? id;
  log("caches", `Mole eingereiht: ${label}${paths.length ? ` (${paths.length} bestätigt)` : ""}`);
  return jobs.queue(`cache:${id}`, label, now, undefined, id === "mole-purge" ? paths : undefined);
}

function queueClean(id: string, now: number): CleanJob {
  const c = readScan()?.caches.find((x) => x.id === id);
  if (!c) throw new Error("Nicht mehr in der Liste – neu prüfen.");
  const why = cleanRefusal(c);
  if (why) throw new Error(why);
  log("caches", `Leeren eingereiht: ${c.label} (${c.command})`);
  return jobs.queue(`cache:${id}`, `${c.label}: ${c.command}`, now);
}

function view(now: number, list: CleanJob[]) {
  const scan = readScan();
  const byKey = new Map(list.map((j) => [j.key, j]));
  const scanning = now - mtimeOf(claimFile()) < JOB_MS;
  return {
    host: scan?.host ?? hostname(),
    at: scan?.at ?? null,
    scanning: scanning
      ? (readJson<{ done: number; total: number }>(progressFile()) ?? { done: 0, total: 0 })
      : null,
    disk: disk(),
    caches: (scan?.caches ?? []).map((c) => {
      const j = byKey.get(`cache:${c.id}`);
      return {
        ...c,
        tidy: !!c.command && (c.size ?? 0) > 0,
        ...(j
          ? {
              job: {
                phase: j.phase,
                startedAt: j.startedAt,
                ...(j.error ? { error: j.error } : {}),
              },
            }
          : {}),
      };
    }),
    ...(scan?.mole
      ? {
          mole: {
            ...scan.mole,
            jobs: Object.fromEntries(
              list
                .filter((j) => j.key.startsWith("cache:mole-"))
                .map((j) => [
                  j.key.slice(6),
                  {
                    phase: j.phase,
                    startedAt: j.startedAt,
                    ...(j.error ? { error: j.error } : {}),
                  },
                ]),
            ),
          },
        }
      : {}),
    jobs: list,
  };
}

// ── gate entry ─────────────────────────────────────────────────────────────────────────────────────

export async function cachesGate(
  req: CachesRequest,
  deps: { cli: string[]; now?: number; spawn?: Spawn },
): Promise<unknown> {
  const now = deps.now ?? Date.now();
  const spawn = deps.spawn ?? spawnDetached;
  switch (req.op ?? "scan") {
    case "scan":
    case "rescan":
      kick(deps.cli, req.op === "rescan", now);
      return view(now, jobs.live(now, deps.cli, spawn));
    case "refresh":
      await refresh(now);
      return { ok: true };
    case "clean": {
      const job = queueClean(req.id ?? "", now);
      jobs.kick(deps.cli, spawn);
      return { ok: true, job };
    }
    case "mole": {
      const job = queueMole(req.id ?? "", req.paths ?? [], now);
      jobs.kick(deps.cli, spawn);
      return { ok: true, job };
    }
    case "retry": {
      const key = `cache:${req.id ?? ""}`;
      const old = jobs.get(key);
      if (old?.phase !== "failed") throw new Error("Kein fehlgeschlagener Auftrag.");
      jobs.dismiss(key);
      const id = req.id ?? "";
      const job = id.startsWith("mole-")
        ? queueMole(id, old.paths ?? [], now)
        : queueClean(id, now);
      jobs.kick(deps.cli, spawn);
      return { ok: true, job };
    }
    case "dismiss":
      jobs.dismiss(`cache:${req.id ?? ""}`);
      return { ok: true };
    case "work":
      // the sizes after clearing: measured again once the queue is empty
      await jobs.work(async () => void (await refresh()));
      return { ok: true };
    default:
      throw new Error("unbekannte Aktion");
  }
}
