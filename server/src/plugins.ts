/**
 * Plugins: a folder with `hollr-plugin.json` and a Bun script that serves its own web UI on 127.0.0.1.
 * Linked by hand (`hollr plugin link <dir>`), recorded in ~/.config/hollr/plugins.json, started on demand
 * by the gate (`plugins` open) as a detached process – the compiled hollr runs it like bun (BUN_BE_BUN=1),
 * so the server needs neither bun nor node. The apps reach it through their SSH tunnel; every /api call
 * needs the per-start token, which only travels in the URL fragment.
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { toolPathDirs, which } from "./tools";

export interface PluginManifest {
  id: string;
  name: string;
  description?: string;
  version: string;
  entry: string;
  /** Gate commands the host apps may relay for the plugin page (contract B). */
  host?: { gate: string[] };
}

export interface PluginInfo {
  id: string;
  name: string;
  description?: string;
  version?: string;
  host?: { gate: string[] };
  error?: string;
}

interface RegistryEntry {
  id: string;
  dir: string;
}

interface ServerState {
  pid: number;
  port: number;
  token: string;
  startedAt: string;
}

const ID_RE = /^[a-z0-9-]{1,40}$/;
const GATE_RE = /^[a-z][a-z0-9-]{0,30}$/;
const MANIFEST = "hollr-plugin.json";

export const pluginsFile = () =>
  Bun.env.HOLLR_PLUGINS_FILE ?? join(homedir(), ".config", "hollr", "plugins.json");
const stateDir = (id: string) =>
  join(Bun.env.HOLLR_STATE_DIR ?? join(homedir(), ".local", "state", "hollr"), "plugins", id);

export function loadRegistry(file = pluginsFile()): RegistryEntry[] {
  try {
    const data = JSON.parse(readFileSync(file, "utf8")) as { plugins?: unknown };
    return Array.isArray(data.plugins)
      ? data.plugins.filter(
          (e): e is RegistryEntry =>
            typeof e?.id === "string" && ID_RE.test(e.id) && typeof e?.dir === "string",
        )
      : [];
  } catch {
    return [];
  }
}

/** Written whole and renamed into place: gate calls run in parallel and must never read half a file. */
function saveRegistry(list: RegistryEntry[], file = pluginsFile()): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify({ plugins: list }, null, 1)}\n`);
  renameSync(tmp, file);
}

function writeJson(file: string, data: unknown): void {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(data));
  renameSync(tmp, file);
}

const nonEmpty = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

export function readManifest(dir: string): PluginManifest {
  const file = join(dir, MANIFEST);
  if (!existsSync(file)) throw new Error(`${MANIFEST} fehlt in ${dir}`);
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  } catch {
    throw new Error(`${MANIFEST} ist kein gültiges JSON`);
  }
  if (typeof raw?.id !== "string" || !ID_RE.test(raw.id))
    throw new Error(`${MANIFEST}: id muss aus a-z, 0-9 und - bestehen (höchstens 40 Zeichen)`);
  if (!nonEmpty(raw.name)) throw new Error(`${MANIFEST}: name fehlt`);
  if (!nonEmpty(raw.version)) throw new Error(`${MANIFEST}: version fehlt`);
  const entry = raw.entry;
  if (
    !nonEmpty(entry) ||
    isAbsolute(entry) ||
    entry.split(/[\\/]/).includes("..") ||
    !entry.endsWith(".ts")
  )
    throw new Error(`${MANIFEST}: entry muss ein relativer Pfad zu einer .ts-Datei im Ordner sein`);
  const entryFile = join(dir, entry);
  if (!existsSync(entryFile) || !statSync(entryFile).isFile())
    throw new Error(`${MANIFEST}: entry ${entry} gibt es nicht`);
  let host: PluginManifest["host"];
  if (raw.host !== undefined) {
    const gate = (raw.host as { gate?: unknown } | null)?.gate;
    if (!Array.isArray(gate) || !gate.every((g) => typeof g === "string" && GATE_RE.test(g)))
      throw new Error(
        `${MANIFEST}: host.gate muss eine Liste von Gate-Befehlen sein (a-z, 0-9, -)`,
      );
    host = { gate };
  }
  return {
    id: raw.id,
    name: raw.name,
    description: nonEmpty(raw.description) ? raw.description : undefined,
    version: raw.version,
    entry,
    host,
  };
}

export function linkPlugin(dir: string): PluginManifest {
  const abs = resolve(dir);
  const manifest = readManifest(abs);
  const list = loadRegistry().filter((e) => e.id !== manifest.id);
  saveRegistry([...list, { id: manifest.id, dir: abs }]);
  return manifest;
}

export function unlinkPlugin(id: string): boolean {
  stopPlugin(id);
  const list = loadRegistry();
  const rest = list.filter((e) => e.id !== id);
  if (rest.length === list.length) return false;
  saveRegistry(rest);
  return true;
}

export function listPlugins(): PluginInfo[] {
  return loadRegistry().map(({ id, dir }) => {
    try {
      const m = readManifest(dir);
      return {
        id: m.id,
        name: m.name,
        description: m.description,
        version: m.version,
        host: m.host,
      };
    } catch (err) {
      return { id, name: id, error: err instanceof Error ? err.message : String(err) };
    }
  });
}

function readState(id: string): ServerState | undefined {
  try {
    const s = JSON.parse(readFileSync(join(stateDir(id), "server.json"), "utf8")) as ServerState;
    return typeof s.pid === "number" && typeof s.port === "number" && typeof s.token === "string"
      ? s
      : undefined;
  } catch {
    return undefined;
  }
}

/** The pid is alive and still runs a file of this plugin (`marker`: its folder or entry; pids get reused). */
function ownsPid(pid: number, marker: string): boolean {
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  const ps = Bun.spawnSync(["ps", "-o", "command=", "-p", String(pid)]);
  return ps.stdout.toString().includes(marker);
}

function entryOf(id: string): { dir: string; manifest: PluginManifest } {
  const reg = loadRegistry().find((e) => e.id === id);
  if (!reg) throw new Error(`Plugin ${id} ist nicht verknüpft`);
  return { dir: reg.dir, manifest: readManifest(reg.dir) };
}

/**
 * The running plugin's pid from server.json – checked against the linked folder, not the manifest, so a
 * plugin whose manifest broke while it ran can still be stopped.
 */
export function runningPid(id: string): number | undefined {
  const reg = loadRegistry().find((e) => e.id === id);
  const s = reg && readState(id);
  return reg && s && ownsPid(s.pid, `${reg.dir}/`) ? s.pid : undefined;
}

async function healthy(port: number): Promise<boolean> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/__hollr/health`, {
      signal: AbortSignal.timeout(1000),
    });
    return res.status === 200;
  } catch {
    return false;
  }
}

const urlFor = (s: { port: number; token: string }) => ({
  port: s.port,
  url: `http://localhost:${s.port}/#token=${s.token}`,
});

async function alreadyRunning(id: string, entryFile: string) {
  const s = readState(id);
  if (s && ownsPid(s.pid, entryFile) && (await healthy(s.port))) return urlFor(s);
  return undefined;
}

function tailLines(file: string, n: number): string {
  try {
    return readFileSync(file, "utf8")
      .split("\n")
      .filter((l) => l.trim())
      .slice(-n)
      .join("\n");
  } catch {
    return "";
  }
}

function pluginEnv(id: string, dir: string, state: string, token: string, cli: string[]) {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(Bun.env)) {
    if (v === undefined || k.startsWith("SSH_") || k === "HOLLR_GATE_PATH") continue;
    env[k] = v;
  }
  const path = (env.PATH ?? "/usr/bin:/bin").split(":");
  env.PATH = [...toolPathDirs().filter((d) => !path.includes(d)), ...path].join(":");
  return {
    ...env,
    BUN_BE_BUN: "1",
    HOLLR_PLUGIN_ID: id,
    HOLLR_PLUGIN_DIR: dir,
    HOLLR_PLUGIN_STATE_DIR: state,
    HOLLR_PLUGIN_TOKEN: token,
    HOLLR_PLUGIN_READY_FILE: join(state, "ready.json"),
    HOLLR_CLI: JSON.stringify(cli),
  };
}

/** Starts the plugin unless it already runs; at most one start at a time (a lock dir). */
export async function openPlugin(
  id: string,
  cli: string[],
): Promise<{ port: number; url: string }> {
  const { dir, manifest } = entryOf(id);
  const entryFile = join(dir, manifest.entry);
  const running = await alreadyRunning(id, entryFile);
  if (running) return running;

  const state = stateDir(id);
  mkdirSync(state, { recursive: true });
  const lock = join(state, "start.lock");
  const deadline = Date.now() + 10_000;
  for (;;) {
    try {
      mkdirSync(lock);
      break;
    } catch {
      let age = 0;
      try {
        age = Date.now() - statSync(lock).mtimeMs;
      } catch {
        continue; // just removed – try again
      }
      if (age > 15_000) {
        rmSync(lock, { recursive: true, force: true });
        continue;
      }
      await Bun.sleep(200);
      const now = await alreadyRunning(id, entryFile);
      if (now) return now;
      if (Date.now() > deadline)
        throw new Error(`Plugin ${id} startet gerade – bitte erneut versuchen`);
    }
  }
  try {
    // started by someone else while we waited for the lock
    const now = await alreadyRunning(id, entryFile);
    if (now) return now;
    const old = readState(id);
    if (old && ownsPid(old.pid, entryFile)) {
      try {
        process.kill(old.pid, "SIGTERM");
      } catch {}
    }
    const ready = join(state, "ready.json");
    const log = join(state, "server.log");
    rmSync(ready, { force: true });
    writeFileSync(log, "");
    const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("hex");
    const env = pluginEnv(id, dir, state, token, cli);
    const argv = [process.execPath, entryFile];
    // macOS: a launchd job in the user's GUI session. Started from the SSH gate, a plain child lives in the SSH
    // security session, where the login keychain is out of reach – `gh` (token in the keychain) then runs
    // unauthenticated and hits the per-IP rate limit. Without a GUI login launchd refuses; then detach as before.
    const viaLaunchd = launchdStart(id, argv, env, dir, log);
    let child: { pid: number } | null = null;
    if (!viaLaunchd) {
      // own session so it survives the SSH channel closing (macOS has no setsid binary: perl's POSIX::setsid)
      const detach = which("setsid")
        ? ["setsid"]
        : ["perl", "-MPOSIX", "-e", "POSIX::setsid(); exec @ARGV"];
      const spawned = Bun.spawn([...detach, ...argv], {
        cwd: dir,
        env,
        stdin: "ignore",
        stdout: Bun.file(log),
        stderr: Bun.file(log),
      });
      spawned.unref();
      child = spawned;
    }

    const until = Date.now() + 8000;
    while (Date.now() < until) {
      await Bun.sleep(100);
      let got: { port?: unknown; pid?: unknown } | undefined;
      try {
        got = JSON.parse(readFileSync(ready, "utf8"));
      } catch {}
      if (typeof got?.port === "number" && typeof got.pid === "number") {
        const s: ServerState = {
          pid: got.pid,
          port: got.port,
          token,
          startedAt: new Date().toISOString(),
        };
        writeJson(join(state, "server.json"), s);
        return urlFor(s);
      }
    }
    if (viaLaunchd) launchdStop(id);
    else if (child) {
      try {
        process.kill(child.pid, "SIGKILL");
      } catch {}
    }
    throw new Error(`Plugin ${id} startet nicht: ${tailLines(log, 20)}`);
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}

/**
 * A read-only call of the plugin's own API (`plugins` op `api`) – for app pages that can't reach the plugin
 * themselves (the desktop webview: no CORS). Only GET of `/api/…` paths, started if needed; answers the
 * plugin's JSON as is.
 */
export async function pluginApi(id: string, path: string, cli: string[]): Promise<unknown> {
  const pathname = path.split("?")[0] ?? "";
  let decoded = "..";
  try {
    decoded = decodeURIComponent(pathname);
  } catch {}
  // the query may hold anything (encoded); the path itself stays under /api/ (undecodable counts as `..`)
  if (!pathname.startsWith("/api/") || decoded.includes("..") || /[\s\\#]/.test(path))
    throw new Error(`Ungültiger Plugin-Pfad „${path}“`);
  const { port } = await openPlugin(id, cli);
  const s = readState(id);
  if (s?.port !== port) throw new Error(`Plugin ${id} läuft nicht`);
  let res: Response;
  try {
    res = await fetch(`http://127.0.0.1:${port}${path}`, {
      headers: { Authorization: `Bearer ${s.token}` },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    const timeout = err instanceof Error && err.name === "TimeoutError";
    throw new Error(timeout ? `Plugin ${id} antwortet nicht (Zeitüberschreitung)` : `Plugin ${id} ist nicht erreichbar`);
  }
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Plugin ${id} antwortet ${res.status} ohne JSON`);
  }
}

export function stopPlugin(id: string): boolean {
  if (!ID_RE.test(id)) return false;
  const pid = runningPid(id);
  rmSync(join(stateDir(id), "server.json"), { force: true });
  // a launchd job stays loaded after its process exits; unload it so the next start begins clean
  launchdStop(id);
  if (!pid) return false;
  try {
    process.kill(pid, "SIGTERM");
    return true;
  } catch {
    return false;
  }
}

// ── updates: fast-forward the git checkout a plugin folder lives in ─────────────────────────────────

/** What the apps show per plugin: its version, the upstream's, and whether „Aktualisieren“ can run. */
export interface PluginUpdate {
  version: string;
  /** manifest version on the upstream branch; null when unknown */
  latest: string | null;
  /** upstream commits touching the plugin folder that are not here yet */
  behind: number;
  available: boolean;
  /** why it can't update – German, short */
  blocked: string | null;
  /** the upstream, e.g. "origin/main" */
  source: string | null;
}

async function git(cwd: string, args: string[], timeoutMs = 30_000) {
  const proc = Bun.spawn(["git", ...args], {
    cwd,
    env: { ...Bun.env, GIT_TERMINAL_PROMPT: "0" },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const timer = setTimeout(() => proc.kill(), timeoutMs);
  try {
    const [out, err, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    return { ok: code === 0, out: out.trim(), err: err.trim().split("\n")[0] ?? "" };
  } finally {
    clearTimeout(timer);
  }
}

/** The `version` of a manifest's text; null when it is not a manifest with a version. */
function versionOf(text: string): string | null {
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  const v = parsed && typeof parsed === "object" && "version" in parsed ? parsed.version : undefined;
  return nonEmpty(v) ? v : null;
}

/**
 * The update state of a plugin folder: its checkout's upstream (fetched first when `fetch`), the commits there that
 * touch the folder, the manifest version they bring, and what would stop a fast-forward.
 */
async function checkUpdate(dir: string, version: string, fetch: boolean): Promise<PluginUpdate> {
  const none = (blocked: string, source: string | null = null): PluginUpdate => ({
    version,
    latest: null,
    behind: 0,
    available: false,
    blocked,
    source,
  });
  const prefix = await git(dir, ["rev-parse", "--show-prefix"]);
  if (!prefix.ok) return none("kein Git-Ordner");
  const upstream = await git(dir, ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]);
  if (!upstream.ok || !upstream.out) return none("kein Upstream-Branch");
  const source = upstream.out;
  let blocked: string | null = null;
  if (fetch) {
    const remote = source.split("/")[0] ?? "origin";
    const fetched = await git(dir, ["fetch", "--quiet", "--no-tags", remote]);
    if (!fetched.ok) blocked = `Abruf fehlgeschlagen: ${fetched.err || "keine Antwort"}`;
  }
  const [behind, behindAll, ahead, latest, dirty] = await Promise.all([
    git(dir, ["rev-list", "--count", "HEAD..@{u}", "--", "."]),
    git(dir, ["rev-list", "--count", "HEAD..@{u}"]),
    git(dir, ["rev-list", "--count", "@{u}..HEAD"]),
    git(dir, ["show", `@{u}:${prefix.out}${MANIFEST}`]),
    git(dir, ["status", "--porcelain", "--", "."]),
  ]);
  const behindN = Number(behind.out) || 0;
  if (!blocked && dirty.ok && dirty.out)
    blocked = `lokale Änderungen im Plugin-Ordner (${prefix.out || "."})`;
  if (!blocked && Number(ahead.out) > 0 && Number(behindAll.out) > 0)
    blocked = "Branch weicht vom Upstream ab";
  return {
    version,
    latest: latest.ok ? versionOf(latest.out) : null,
    behind: behindN,
    available: behindN > 0 && !blocked,
    blocked,
    source,
  };
}

/** The update state of every linked plugin, checked in parallel; one plugin's trouble stays in its entry. */
export async function pluginUpdates(): Promise<Record<string, PluginUpdate>> {
  const entries = await Promise.all(
    loadRegistry().map(async ({ id, dir }): Promise<[string, PluginUpdate]> => {
      try {
        return [id, await checkUpdate(dir, readManifest(dir).version, true)];
      } catch (err) {
        const blocked = err instanceof Error ? err.message : String(err);
        return [id, { version: "", latest: null, behind: 0, available: false, blocked, source: null }];
      }
    }),
  );
  return Object.fromEntries(entries);
}

/**
 * Brings a plugin to its upstream: fast-forwards the whole checkout it lives in (never a merge commit, never over
 * local changes in the plugin folder), then stops the plugin so the next open starts the new code.
 */
export async function updatePlugin(id: string): Promise<PluginUpdate> {
  const { dir, manifest } = entryOf(id);
  const before = await checkUpdate(dir, manifest.version, true);
  if (!before.available) throw new Error(before.blocked ?? "Das Plugin ist schon aktuell.");
  const merged = await git(dir, ["merge", "--ff-only", "--quiet", "@{u}"], 120_000);
  if (!merged.ok) throw new Error(`Aktualisieren fehlgeschlagen: ${merged.err || "git merge"}`);
  stopPlugin(id);
  return checkUpdate(dir, readManifest(dir).version, false);
}

// ── macOS: plugins as launchd jobs in the GUI session ───────────────────────────────────────────────

const launchdLabel = (id: string) => `app.hollr.plugin.${id}`;
const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** A one-shot launchd job (no KeepAlive: the plugin quits when idle and starts again on demand). */
export function launchdPlist(label: string, argv: string[], env: Record<string, string>, cwd: string, log: string): string {
  const str = (s: string) => `<string>${xml(s)}</string>`;
  const envXml = Object.entries(env)
    .map(([k, v]) => `<key>${xml(k)}</key>${str(v)}`)
    .join("");
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0"><dict>',
    `<key>Label</key>${str(label)}`,
    `<key>ProgramArguments</key><array>${argv.map(str).join("")}</array>`,
    `<key>WorkingDirectory</key>${str(cwd)}`,
    `<key>EnvironmentVariables</key><dict>${envXml}</dict>`,
    `<key>StandardOutPath</key>${str(log)}`,
    `<key>StandardErrorPath</key>${str(log)}`,
    "<key>RunAtLoad</key><true/>",
    "<key>KeepAlive</key><false/>",
    "<key>ProcessType</key><string>Interactive</string>",
    "</dict></plist>",
    "",
  ].join("\n");
}

function gui(): string | null {
  return process.platform === "darwin" && typeof process.getuid === "function" ? `gui/${process.getuid()}` : null;
}

/** true when launchd took the job; false (not macOS, not from SSH, nobody logged in, launchctl refused) → caller detaches. */
function launchdStart(id: string, argv: string[], env: Record<string, string>, cwd: string, log: string): boolean {
  const domain = gui();
  // a local start already runs in the GUI session (keychain reachable); only the SSH gate needs the detour
  const fromSsh = !!(Bun.env.SSH_CONNECTION || Bun.env.SSH_CLIENT || Bun.env.SSH_ORIGINAL_COMMAND);
  if (!domain || !fromSsh) return false;
  const plist = join(stateDir(id), "launchd.plist");
  // the token is in the environment: only the user may read the file
  writeFileSync(plist, launchdPlist(launchdLabel(id), argv, env, cwd, log), { mode: 0o600 });
  launchdStop(id);
  const r = Bun.spawnSync(["launchctl", "bootstrap", domain, plist], { stdout: "ignore", stderr: "pipe" });
  return r.exitCode === 0;
}

function launchdStop(id: string): void {
  const domain = gui();
  if (!domain) return;
  Bun.spawnSync(["launchctl", "bootout", `${domain}/${launchdLabel(id)}`], { stdout: "ignore", stderr: "ignore" });
}
