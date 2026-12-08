/**
 * „Aufräumen · Prozesse“ (`hollr gate procs`): what takes the memory of this machine, grouped the way Martin thinks
 * about it – Agenten (omp, Claude, Codex … with the herdr space they work in), Dev-Server (a whole dev stack with its
 * ports and project), Browser für Tests (headless/automated Chromium & Co.), Container (docker) and Sonstige große –
 * and which of them are likely leftovers: a working folder that was deleted (a removed worktree), a test browser whose
 * parent died, an agent without its pane, a dev server of a project no space has open, long-lived zombies.
 *
 * A scan is `ps` (three calls, joined by pid: the numbers, the command name, the arguments – names and arguments both
 * contain spaces), the listening TCP ports (`lsof`/`ss`), the working folders of the interesting processes (`lsof -d
 * cwd` in one call on macOS, `/proc/<pid>/cwd` on Linux), herdr's panes and the memory (`vm_stat` + `sysctl` on macOS,
 * `/proc/meminfo` + PSI on Linux). It takes well under a second, so it answers synchronously; only the docker stats of
 * a Mac (its containers live in a VM, `docker stats` needs ~2 s) are cached for a minute.
 *
 * Every process belongs to exactly one entry: the nearest classified ancestor (or itself) – a dev stack owns the
 * node/turbo/vite processes below it, an agent the tools it runs (but not a dev server it started: that is an entry of
 * its own), a container its processes. What is left forms the „other“ entries (an app with its helpers).
 *
 * Nothing ends by itself. `end` checks at once (a refusal answers right away: hollr itself and its parents, herdr,
 * sshd, docker, system processes, other users' processes, an agent of an open session without `agent: true`, SIGKILL
 * before SIGTERM was tried) and then runs as a background job: a detached worker sends the signal to the entry's
 * processes and waits up to 10 s. Done jobs show for a minute, a failure stays on its entry until dismissed or retried.
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { hostname, platform, totalmem, userInfo } from "node:os";
import { basename, dirname, join } from "node:path";
import { type Exec, execHerdr, Herdr } from "./herdr";
import { stateDir as hollrStateDir } from "./hiddenspaces";
import { log } from "./log";
import { spawnDetached } from "./sandcastle";
import { herdrSpaces } from "./spaces";

// ── types ──────────────────────────────────────────────────────────────────────────────────────────

export type ProcGroup = "agents" | "dev" | "browser" | "containers" | "other";
export const PROC_GROUPS: ProcGroup[] = ["agents", "dev", "browser", "containers", "other"];

/** one line of `ps`, joined from its three calls */
export interface PsProc {
  pid: number;
  ppid: number;
  /** bytes */
  rss: number;
  /** percent */
  cpu: number;
  /** seconds since it started */
  elapsed: number;
  user: string;
  /** R, S, Z … */
  stat: string;
  /** the executable: a full path on macOS, the 15-character name on Linux */
  comm: string;
  args: string;
}

export type Pressure = "normal" | "warn" | "critical";

export interface Memory {
  /** bytes */
  total: number;
  used: number;
  available: number;
  /** macOS: the parts of `used` (Activity Monitor's App, Wired, Compressed) */
  app?: number;
  wired?: number;
  compressed?: number;
  /** file cache, given back on demand */
  cached?: number;
  swapTotal: number;
  swapUsed: number;
  pressure: Pressure;
}

/**
 * Why an entry looks left over: its working folder is gone (`cwd-gone`, a removed worktree), its parent died
 * (`orphan`, a test browser), an agent runs without its pane (`no-pane`), a dev server of a project no herdr space has
 * open (`no-space`), a zombie that lives on.
 */
export type Leftover = "cwd-gone" | "orphan" | "no-pane" | "no-space" | "zombie";

/** Why it has no „Beenden“: these are never offered. */
export type Protection =
  | "self"
  | "hollr"
  | "herdr"
  | "sshd"
  | "docker"
  | "system"
  | "user"
  | "zombie";

export interface ProcMember {
  pid: number;
  rss: number;
  name: string;
}

export interface ProcEntry {
  pid: number;
  /** ms: when it started (identifies it with the pid – pids are reused) */
  started: number;
  group: ProcGroup;
  /** omp, claude, vite, yarn dev, Chromium, Slack … */
  name: string;
  /** its arguments (shortened) */
  command: string;
  /** bytes of all its processes */
  rss: number;
  cpu: number;
  /** seconds */
  uptime: number;
  /** its processes, itself included */
  count: number;
  /** the biggest of them (the confirmation lists them) */
  members: ProcMember[];
  cwd?: string;
  /** „tendr · 3653“: the repo (and worktree) of its folder */
  project?: string;
  /** the herdr space it belongs to (its pane, else the space whose folder holds its cwd) */
  space?: { id: string; label: string };
  pane?: string;
  /** an agent's session title */
  title?: string;
  ports: number[];
  /** a dev stack started as an omp service (`dev-3653`) */
  service?: string;
  /** omp's background worker (`__omp_worker_daemon`), not a session */
  daemon?: boolean;
  /** an agent in an open pane: ending it needs `agent: true` (the app says so loudly) */
  session?: boolean;
  /** runs without a terminal (its parent is gone or it was detached) */
  detached?: boolean;
  leftover?: Leftover;
  protected?: Protection;
  /** its parent, for a zombie (only the parent can reap it) */
  ppid?: number;
  job?: Pick<ProcJob, "phase" | "signal" | "startedAt" | "at" | "error" | "left">;
}

/** a docker compose project (or a single container) with what its containers take */
export interface ContainerStack {
  name: string;
  /** the compose project, when it is one */
  compose?: string;
  containers: number;
  rss: number;
  cpu: number;
  ports: number[];
  /** seconds; Linux only (from the shim processes) */
  uptime?: number;
}

export interface ProcJob {
  pid: number;
  started: number;
  name: string;
  signal: "TERM" | "KILL";
  /** ending: the worker sent the signal and waits; done: all gone (shown for a minute); failed: some still run */
  phase: "ending" | "done" | "failed";
  startedAt: number;
  at: number;
  /** bytes it frees */
  rss: number;
  /** the processes it signals, each with its start (a reused pid is left alone) */
  targets: { pid: number; started: number }[];
  /** pids still running when it gave up */
  left?: number[];
  worker?: number;
  error?: string;
}

export interface ProcsScan {
  host: string;
  at: number;
  platform: "darwin" | "linux" | string;
  memory: Memory;
  /** bytes and process count per group, over every process of the machine */
  groups: Record<ProcGroup, { rss: number; count: number }>;
  entries: ProcEntry[];
  containers: ContainerStack[];
  /** docker's own memory on a Mac (its VM), for the Container group's note */
  dockerVm?: number;
  jobs: ProcJob[];
}

export interface ProcsRequest {
  op?: "scan" | "end" | "dismiss" | "work";
  pid?: number;
  /** ms, from the scan: refuses when the pid now belongs to another process */
  started?: number;
  signal?: "TERM" | "KILL";
  /** the app showed that this ends the agent of an open session */
  agent?: boolean;
}

// ── parsers (tested) ───────────────────────────────────────────────────────────────────────────────

/** `ps` elapsed time `[[dd-]hh:]mm:ss` → seconds */
export function parseEtime(text: string): number {
  const m = text.trim().match(/^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/);
  if (!m) return 0;
  return Number(m[1] ?? 0) * 86400 + Number(m[2] ?? 0) * 3600 + Number(m[3]) * 60 + Number(m[4]);
}

/** `ps -axo pid=,ppid=,rss=,%cpu=,etime=,user=,stat=` (rss in KiB) */
export function parsePs(text: string): Omit<PsProc, "comm" | "args">[] {
  const out: Omit<PsProc, "comm" | "args">[] = [];
  for (const line of text.split("\n")) {
    const c = line.trim().split(/\s+/);
    if (c.length < 7) continue;
    const pid = Number(c[0]);
    if (!Number.isInteger(pid) || pid < 0) continue;
    out.push({
      pid,
      ppid: Number(c[1]) || 0,
      rss: (Number(c[2]) || 0) * 1024,
      cpu: Number((c[3] ?? "0").replace(",", ".")) || 0,
      elapsed: parseEtime(c[4] ?? ""),
      user: c[5] ?? "",
      stat: c[6] ?? "",
    });
  }
  return out;
}

/** `ps -axo pid=,comm=` / `ps -axo pid=,args=`: the rest of the line, spaces and all */
export function parsePidText(text: string): Map<number, string> {
  const out = new Map<number, string>();
  for (const line of text.split("\n")) {
    const m = line.match(/^\s*(\d+) (.*)$/);
    if (m) out.set(Number(m[1]), (m[2] ?? "").trim());
  }
  return out;
}

export function joinPs(
  table: Omit<PsProc, "comm" | "args">[],
  comms: Map<number, string>,
  args: Map<number, string>,
): PsProc[] {
  return table.map((p) => {
    const comm = comms.get(p.pid) ?? "";
    return { ...p, comm, args: args.get(p.pid) || comm };
  });
}

/** `vm_stat` → page counts by name (the page size from its header) */
export function parseVmStat(text: string): { pageSize: number; pages: Record<string, number> } {
  const pageSize = Number(text.match(/page size of (\d+) bytes/)?.[1] ?? 4096);
  const pages: Record<string, number> = {};
  for (const line of text.split("\n")) {
    const m = line.match(/^"?([^:"]+)"?:\s+(\d+)\.?$/);
    if (m) pages[(m[1] ?? "").trim()] = Number(m[2]);
  }
  return { pageSize, pages };
}

/** `sysctl -n vm.swapusage`: „total = 8192.00M  used = 6580.25M  free = …“ → bytes */
export function parseSwapUsage(text: string): { total: number; used: number } {
  const val = (k: string) => {
    const m = text.match(new RegExp(`${k} = ([\\d.]+)([KMG])`));
    if (!m) return 0;
    return Number(m[1]) * { K: 1024, M: 1048576, G: 1073741824 }[m[2] as "K" | "M" | "G"];
  };
  return { total: Math.round(val("total")), used: Math.round(val("used")) };
}

/**
 * macOS as Activity Monitor counts it: used = app memory (anonymous pages without the purgeable ones) + wired +
 * compressed; the file cache and purgeable pages count as available. `level` is
 * `kern.memorystatus_vm_pressure_level` (1 normal, 2 warn, 4 critical).
 */
export function macMemory(
  vmStat: string,
  memsize: number,
  swapUsage: string,
  level: number,
): Memory {
  const { pageSize, pages } = parseVmStat(vmStat);
  const p = (k: string) => (pages[k] ?? 0) * pageSize;
  const app = Math.max(0, p("Anonymous pages") - p("Pages purgeable"));
  const wired = p("Pages wired down");
  const compressed = p("Pages occupied by compressor");
  const used = Math.min(memsize, app + wired + compressed);
  const swap = parseSwapUsage(swapUsage);
  return {
    total: memsize,
    used,
    available: memsize - used,
    app,
    wired,
    compressed,
    cached: p("File-backed pages") + p("Pages purgeable"),
    swapTotal: swap.total,
    swapUsed: swap.used,
    pressure: level >= 4 ? "critical" : level >= 2 ? "warn" : "normal",
  };
}

/** `/proc/meminfo` (+ `/proc/pressure/memory`, „some avg10=…“): stalls or little available memory raise the level */
export function linuxMemory(meminfo: string, psi = ""): Memory {
  const kb = (key: string) =>
    Number(meminfo.match(new RegExp(`^${key}:\\s+(\\d+)`, "m"))?.[1] ?? 0) * 1024;
  const total = kb("MemTotal");
  const available = kb("MemAvailable") || kb("MemFree") + kb("Cached");
  const swapTotal = kb("SwapTotal");
  const stall = Number(psi.match(/^some avg10=([\d.]+)/m)?.[1] ?? 0);
  const free = total ? available / total : 1;
  return {
    total,
    used: Math.max(0, total - available),
    available,
    cached: kb("Cached") + kb("Buffers"),
    swapTotal,
    swapUsed: Math.max(0, swapTotal - kb("SwapFree")),
    pressure:
      stall >= 20 || free < 0.05 ? "critical" : stall >= 5 || free < 0.1 ? "warn" : "normal",
  };
}

/** `lsof -a -d cwd -p <pids> -Fn` → pid → folder */
export function parseLsofCwd(text: string): Map<number, string> {
  const out = new Map<number, string>();
  let pid = 0;
  for (const line of text.split("\n")) {
    if (line.startsWith("p")) pid = Number(line.slice(1));
    else if (line.startsWith("n") && pid) out.set(pid, line.slice(1));
  }
  return out;
}

/** `lsof -nP -iTCP -sTCP:LISTEN -Fpn` → pid → its listening ports */
export function parseLsofListen(text: string): Map<number, number[]> {
  const out = new Map<number, number[]>();
  let pid = 0;
  for (const line of text.split("\n")) {
    if (line.startsWith("p")) pid = Number(line.slice(1));
    else if (line.startsWith("n") && pid) {
      const port = Number(line.slice(line.lastIndexOf(":") + 1));
      if (port) addPort(out, pid, port);
    }
  }
  return out;
}

/** `ss -Hltnp` → pid → its listening ports (every process sharing the socket) */
export function parseSsListen(text: string): Map<number, number[]> {
  const out = new Map<number, number[]>();
  for (const line of text.split("\n")) {
    const local = line.trim().split(/\s+/)[3];
    if (!local) continue;
    const port = Number(local.slice(local.lastIndexOf(":") + 1));
    if (!port) continue;
    for (const m of line.matchAll(/pid=(\d+)/g)) addPort(out, Number(m[1]), port);
  }
  return out;
}

function addPort(map: Map<number, number[]>, pid: number, port: number) {
  const list = map.get(pid) ?? [];
  if (!list.includes(port)) list.push(port);
  map.set(
    pid,
    list.sort((a, b) => a - b),
  );
}

/** docker's „0.0.0.0:38090->80/tcp, :::38090->80/tcp“ → the host ports */
export function parseDockerPorts(text: string): number[] {
  const out = new Set<number>();
  for (const m of text.matchAll(/:(\d+)->/g)) out.add(Number(m[1]));
  return [...out].sort((a, b) => a - b);
}

/** „136MiB / 7.748GiB“ → bytes of the first */
export function parseDockerMem(text: string): number {
  const m = text.match(/^([\d.]+)\s*([KMGT]?i?B)/);
  if (!m) return 0;
  const unit: Record<string, number> = {
    B: 1,
    KiB: 1024,
    KB: 1000,
    MiB: 1048576,
    MB: 1e6,
    GiB: 1073741824,
    GB: 1e9,
    TiB: 1099511627776,
  };
  return Math.round(Number(m[1]) * (unit[m[2] ?? "B"] ?? 1));
}

// ── naming and classification (tested) ─────────────────────────────────────────────────────────────

const RUNTIME = /^(node|nodejs|bun|deno|python[\d.]*|ruby|php|java)$/;
/** flags of a runtime that take the next word as their value */
const VALUE_FLAGS: Record<string, true> = {
  "-r": true,
  "--require": true,
  "--import": true,
  "--loader": true,
};
/** inline code (`node -e …`, `python -c …`): no script to name it after */
const EVAL_FLAGS: Record<string, true> = {
  "-e": true,
  "--eval": true,
  "-c": true,
  "-p": true,
  "--print": true,
};
const GENERIC = /^(main|index|cli|server|worker|app|dispatcher|run|start)$/;
const SUBCOMMAND = /^(dev|start|serve|preview|run|watch|storybook|test|build)$/;
const PKG_AGENT: Record<string, string> = {
  "@anthropic-ai/claude-code": "claude",
  "@openai/codex": "codex",
  "@google/gemini-cli": "gemini",
};
const AGENT_KINDS: Record<string, true> = {
  omp: true,
  claude: true,
  codex: true,
  "cursor-agent": true,
  gemini: true,
  opencode: true,
  aider: true,
  amp: true,
  goose: true,
  crush: true,
};
const SHELL = /^-?(ba|z|fi|da|k|tc|c)?sh$/;
const TERMINAL_HOST =
  /^(herdr|tmux.*|screen|login|sshd.*|Terminal|iTerm2|ghostty|kitty|alacritty|wezterm-gui|WezTerm|Warp|stable|Hyper|Code Helper.*|Cursor Helper.*)$/;
const DOCKER =
  /^(dockerd|containerd|containerd-shim.*|docker-proxy|com\.docker\..*|Docker Desktop.*|Docker|vpnkit.*|com\.apple\.Virtualization\.VirtualMachine)$/;
const SYSTEM_NAME =
  /^(launchd|kernel_task|WindowServer|loginwindow|systemd.*|\(sd-pam\)|dbus-daemon|dbus-broker|init|kthreadd|Xorg|Xwayland|gnome-shell)$/;
const SYSTEM_PATH = /^(\/System\/|\/usr\/libexec\/|\/usr\/sbin\/|\/sbin\/|\/Library\/Apple\/)/;
const BROWSER = /chrom|headless_shell|Chrome for Testing|firefox|webkit|msedge|MiniBrowser/i;
const AUTOMATED =
  /--headless|--remote-debugging|--enable-automation|ms-playwright|puppeteer|chrome-for-testing|agent-browser|--marionette|-juggler/;
const DEV_TOOL =
  /^(vite|next-server.*|turbo|webpack|esbuild|nodemon|tsx|uvicorn|gunicorn|rails|puma|hugo|air|caddy|php-fpm|flask|wrangler|workerd|astro|nuxt)$/;

/** the executable's name: the last path part (inside an .app bundle the binary's name) */
function exeName(p: PsProc): string {
  return basename(p.comm || (p.args.split(" ")[0] ?? ""));
}

/** what a runtime runs: `node …/node_modules/vite/bin/vite.js --port 4022` → vite; `…/bin/yarn dev` → yarn dev */
export function procName(p: Pick<PsProc, "comm" | "args">): string {
  const exe = basename(p.comm || (p.args.split(" ")[0] ?? ""));
  if (!RUNTIME.test(exe)) return exe;
  const words = p.args.split(/\s+/).slice(1);
  let i = 0;
  let module = false;
  for (; i < words.length; i++) {
    const w = words[i] ?? "";
    if (w === "-m") {
      module = true;
      i++;
      break;
    }
    if (EVAL_FLAGS[w]) return exe;
    if (VALUE_FLAGS[w]) i++;
    else if (!w.startsWith("-")) break;
  }
  const script = words[i];
  if (!script) return exe;
  let name: string;
  const nm = script.lastIndexOf("/node_modules/");
  const pkg = nm >= 0 ? script.slice(nm + 14).match(/^(@[^/]+\/[^/]+|[^/]+)/)?.[1] : undefined;
  if (module) name = script;
  else if (pkg && pkg !== ".bin") name = PKG_AGENT[pkg] ?? pkg;
  else {
    name = basename(script)
      .replace(/\.(c|m)?(js|ts)x?$|\.py$|\.rb$/, "")
      .replace(/-\d[\d.]*$/, "");
    if (GENERIC.test(name)) {
      const dir = dirname(script)
        .split("/")
        .filter((d) => d && !/^(dist|build|bin|out|src|lib)$/.test(d))
        .pop();
      if (dir && dir !== ".") name = `${dir}/${name}`;
    }
  }
  const sub: string[] = [];
  for (const w of words.slice(i + 1)) {
    // `yarn run dev:app`: after run/exec the script's name, whatever it is
    const after = sub[sub.length - 1];
    if (
      sub.length === 2 ||
      w.startsWith("-") ||
      (!SUBCOMMAND.test(w) && after !== "run" && after !== "exec")
    )
      break;
    sub.push(w);
  }
  return [name, ...sub].join(" ");
}

export function agentKind(p: Pick<PsProc, "comm" | "args">): string | undefined {
  const name = procName(p).split(" ")[0] ?? "";
  return AGENT_KINDS[name] ? name : undefined;
}

export function isTestBrowser(p: Pick<PsProc, "comm" | "args">): boolean {
  return BROWSER.test(basename(p.comm)) && AUTOMATED.test(p.args);
}

const isShim = (p: PsProc) => basename(p.comm).startsWith("containerd-shim");

export interface Context {
  /** the user whose processes may be ended */
  me: string;
  /** this process and its parents (the gate, its ssh session …) */
  self: Set<number>;
  platform: string;
}

/** Why a process may never be ended from here (undefined: it may). */
export function protection(p: PsProc, ctx: Context): Protection | undefined {
  const name = exeName(p);
  if (p.stat.includes("Z")) return "zombie";
  if (p.pid <= 1 || (ctx.platform === "linux" && (p.pid === 2 || p.ppid === 2))) return "system";
  if (ctx.self.has(p.pid)) return "self";
  if (/^hollr$/i.test(name) || /\/hollr\/server\/src\/cli\.ts\b/.test(p.args)) return "hollr";
  if (name === "herdr") return "herdr";
  if (/^sshd/.test(name) || /^sshd[: ]/.test(p.args)) return "sshd";
  if (DOCKER.test(name)) return "docker";
  // Safari & Co. live under /System as well, but are apps the user opened
  const app = /\/Applications\/[^/]+\.app\//.test(p.comm);
  if (SYSTEM_NAME.test(name) || (SYSTEM_PATH.test(p.comm) && !app) || name.startsWith("com.apple."))
    return "system";
  if (p.user !== ctx.me) return "user";
  return undefined;
}

/** A built picture of the process tree: who is whose, which entry owns which process. */
export interface Attributed {
  entries: ProcEntry[];
  /** entry pid → its processes */
  members: Map<number, PsProc[]>;
  groups: Record<ProcGroup, { rss: number; count: number }>;
  /** container shim pid → its processes (Linux) */
  shims: Map<number, PsProc[]>;
  /** pids of docker's own processes (daemon, Mac VM) */
  dockerHost: PsProc[];
}

/**
 * Groups every process under one entry: agents, dev stacks (a listening runtime and the dev processes above it up to
 * the terminal, agent or service that started it), test browsers and containers are classified; each process belongs
 * to its nearest classified ancestor, the rest to an „other“ entry (an app with its helpers).
 */
export function attribute(
  procs: PsProc[],
  listen: Map<number, number[]>,
  ctx: Context,
): Attributed {
  const byPid = new Map(procs.map((p) => [p.pid, p]));
  const parent = (p: PsProc) => (p.ppid > 0 && p.ppid !== p.pid ? byPid.get(p.ppid) : undefined);
  const shells = new Map<number, boolean>();

  /** the climb from a dev process or an app stops below these (they started it, or are not ours to end) */
  const stopAt = (q: PsProc, depth = 0): boolean => {
    if (q.pid <= 1 || depth > 64) return true;
    if (
      protection(q, ctx) ||
      agentKind(q) ||
      TERMINAL_HOST.test(exeName(q)) ||
      isShim(q) ||
      isTestBrowser(q)
    )
      return true;
    if (SHELL.test(exeName(q))) {
      // a shell right below a terminal, agent or init is the user's (or the agent's tool) shell: it stays
      let s = shells.get(q.pid);
      if (s === undefined) {
        const up = parent(q);
        s = !up || q.comm.startsWith("-") || stopAt(up, depth + 1);
        shells.set(q.pid, s);
      }
      return s;
    }
    return false;
  };
  const climb = (p: PsProc): PsProc => {
    let root = p;
    for (let up = parent(root), n = 0; up && !stopAt(up) && n < 64; up = parent(root), n++)
      root = up;
    return root;
  };

  // classified roots
  const roots = new Map<number, ProcGroup>();
  const inShim = new Set<number>();
  const shims = new Map<number, PsProc[]>();
  for (const p of procs) if (isShim(p)) shims.set(p.pid, []);
  const shimOf = (p: PsProc): number | undefined => {
    for (let q: PsProc | undefined = p, n = 0; q && n < 64; q = parent(q), n++)
      if (shims.has(q.pid)) return q.pid;
    return undefined;
  };
  for (const p of procs) {
    const shim = shimOf(p);
    if (shim !== undefined) {
      inShim.add(p.pid);
      shims.get(shim)?.push(p);
    }
  }
  for (const pid of shims.keys()) roots.set(pid, "containers");
  for (const p of procs) {
    if (inShim.has(p.pid) || p.stat.includes("Z")) continue;
    const up = parent(p);
    if (agentKind(p)) {
      // the topmost agent of a chain (omp's tool processes and its worker shells stay with it)
      let top = true;
      for (let q = up, n = 0; q && n < 64; q = parent(q), n++) if (agentKind(q)) top = false;
      if (top) roots.set(p.pid, "agents");
    } else if (isTestBrowser(p)) {
      if (!up || !isTestBrowser(up)) roots.set(p.pid, "browser");
    }
  }
  for (const [pid, ports] of listen) {
    const p = byPid.get(pid);
    if (!p || !ports.length || inShim.has(pid) || roots.has(pid) || protection(p, ctx)) continue;
    if (agentKind(p) || isTestBrowser(p)) continue;
    const name = exeName(p);
    if (
      !RUNTIME.test(name) &&
      !DEV_TOOL.test(name) &&
      !DEV_TOOL.test(procName(p).split(" ")[0] ?? "")
    )
      continue;
    // an agent's own server (omp listens for its tools) is no dev server: the nearest classified owner decides
    const root = climb(p);
    if (!roots.has(root.pid)) roots.set(root.pid, "dev");
  }

  // owners: the nearest classified ancestor (or itself); nothing classified above – an app tree of its own, its root
  // right below init, a terminal or a shell
  const classified = new Set(roots.keys());
  const ownerOf = (p: PsProc): number => {
    for (let q: PsProc | undefined = p, n = 0; q && n < 128; q = parent(q), n++)
      if (classified.has(q.pid)) return q.pid;
    const o = climb(p).pid;
    if (!roots.has(o)) roots.set(o, "other");
    return o;
  };
  const members = new Map<number, PsProc[]>();
  for (const p of procs) {
    if (p.stat.includes("Z")) continue;
    const o = ownerOf(p);
    const list = members.get(o) ?? [];
    list.push(p);
    members.set(o, list);
  }

  const groups = Object.fromEntries(
    PROC_GROUPS.map((g) => [g, { rss: 0, count: 0 }]),
  ) as Attributed["groups"];
  const dockerHost: PsProc[] = [];
  const entries: ProcEntry[] = [];
  const now = Date.now();
  for (const [pid, list] of members) {
    const root = byPid.get(pid);
    if (!root) continue;
    let group = roots.get(pid) ?? "other";
    const prot = protection(root, ctx);
    if (prot === "docker") {
      group = "containers";
      dockerHost.push(root);
    }
    const rss = list.reduce((n, q) => n + q.rss, 0);
    groups[group].rss += rss;
    groups[group].count += list.length;
    const ports = [...new Set(list.flatMap((q) => listen.get(q.pid) ?? []))].sort((a, b) => a - b);
    const kind = group === "agents" ? agentKind(root) : undefined;
    const top = [...list].sort((a, b) => b.rss - a.rss);
    entries.push({
      pid,
      started: startedAt(root, now),
      group,
      name: group === "browser" ? browserName(root) : (kind ?? procName(root)),
      command: root.args.slice(0, 400),
      rss,
      cpu: Math.round(list.reduce((n, q) => n + q.cpu, 0) * 10) / 10,
      uptime: root.elapsed,
      count: list.length,
      members: top.slice(0, 8).map((q) => ({ pid: q.pid, rss: q.rss, name: procName(q) })),
      ports,
      ...(kind === "omp" && /__omp_worker_daemon/.test(root.args) ? { daemon: true } : {}),
      ...(group === "dev" ? serviceOf(root, byPid) : {}),
      ...(root.ppid === 1 && group !== "other" ? { detached: true } : {}),
      ...(prot ? { protected: prot } : {}),
    });
  }
  // zombies that live on (an hour and more): only their parent can reap them
  for (const p of procs) {
    if (!p.stat.includes("Z") || p.elapsed < 3600 || p.user !== ctx.me) continue;
    entries.push({
      pid: p.pid,
      started: startedAt(p, now),
      group: "other",
      name: procName(p) || "zombie",
      command: p.args.slice(0, 400),
      rss: 0,
      cpu: 0,
      uptime: p.elapsed,
      count: 1,
      members: [],
      ports: [],
      leftover: "zombie",
      protected: "zombie",
      ppid: p.ppid,
    });
  }
  return { entries, members, groups, shims, dockerHost };
}

/** ms; whole seconds from `ps`, so a comparison allows a little slack */
const startedAt = (p: Pick<PsProc, "elapsed">, now: number) =>
  Math.round((now - p.elapsed * 1000) / 1000) * 1000;

function browserName(p: PsProc): string {
  const exe = basename(p.comm);
  const base = /firefox/i.test(exe)
    ? "Firefox"
    : /webkit|MiniBrowser/i.test(exe)
      ? "WebKit"
      : "Chromium";
  return /--headless|headless_shell/.test(`${p.args} ${exe}`) ? `${base} (headless)` : base;
}

/** a dev stack started by omp's service runner: `__omp_worker_shell_process --source …/services/<id>/<name>/shell.sh` */
function serviceOf(root: PsProc, byPid: Map<number, PsProc>): { service?: string } {
  const up = byPid.get(root.ppid);
  const m = up?.args.match(
    /__omp_worker_shell_process\s+--source\s+\S*\/services\/[^/]+\/([^/\s]+)\/shell\.sh/,
  );
  return m?.[1] ? { service: m[1] } : {};
}

// ── where entries belong: folders, projects, spaces (tested) ───────────────────────────────────────

export interface PaneInfo {
  pane: string;
  workspace: string;
  /** the pane's shell; its descendants run in the pane */
  shellPid?: number;
  title: string;
  agent?: string;
}

export interface SpaceInfo {
  id: string;
  label: string;
  root: string;
}

/** a folder's repo (and worktree): `~/.herdr/worktrees/tendr/3653/apps/web` → „tendr · 3653“ */
export function projectOf(
  cwd: string,
  exists: (p: string) => boolean = existsSync,
  read = readText,
): string | undefined {
  const wt = cwd.match(/\/\.(?:herdr|claude|codex|cursor|superset)\/worktrees\/([^/]+)\/([^/]+)/);
  if (wt) return `${wt[1]} · ${wt[2]}`;
  const sc = cwd.match(/\/([^/]+)\/\.sandcastle\/worktrees\/([^/]+)/);
  if (sc) return `${sc[1]} · ${sc[2]}`;
  for (let dir = cwd, n = 0; dir && dir !== "/" && n < 40; dir = dirname(dir), n++) {
    const git = join(dir, ".git");
    if (!exists(git)) continue;
    const gitdir = read(git)
      .match(/^gitdir:\s*(.+)$/m)?.[1]
      ?.trim();
    const main = gitdir?.match(/^(.*)\/\.git\/worktrees\//)?.[1];
    return main ? `${basename(main)} · ${basename(dir)}` : basename(dir);
  }
  return undefined;
}

function readText(file: string): string {
  try {
    return statSync(file).isFile() ? readFileSync(file, "utf8") : "";
  } catch {
    return "";
  }
}

/**
 * Fills in folder, project, space, pane and the leftover marks. `cwds`: pid → folder (Linux: a deleted one ends in
 * „ (deleted)“). Spaces are only judged when herdr answered (`spaces` non-empty).
 */
export function place(
  a: Attributed,
  procs: PsProc[],
  cwds: Map<number, string>,
  panes: PaneInfo[],
  spaces: SpaceInfo[],
  exists: (p: string) => boolean = existsSync,
): ProcEntry[] {
  const byPid = new Map(procs.map((p) => [p.pid, p]));
  const shellPane = new Map(panes.filter((p) => p.shellPid).map((p) => [p.shellPid as number, p]));
  const label = new Map(spaces.map((s) => [s.id, s.label]));
  const paneOf = (pid: number): PaneInfo | undefined => {
    for (let q = byPid.get(pid), n = 0; q && n < 64; q = byPid.get(q.ppid), n++) {
      const p = shellPane.get(q.pid);
      if (p) return p;
    }
    return undefined;
  };
  const spaceFor = (cwd: string): SpaceInfo | undefined =>
    spaces
      .filter((s) => s.root && (cwd === s.root || cwd.startsWith(`${s.root.replace(/\/$/, "")}/`)))
      .sort((x, y) => y.root.length - x.root.length)[0];
  for (const e of a.entries) {
    if (e.protected || e.group === "containers") continue;
    const raw = cwds.get(e.pid);
    if (raw) {
      const deleted = raw.endsWith(" (deleted)");
      const cwd = deleted ? raw.slice(0, -10) : raw;
      e.cwd = cwd;
      e.project = projectOf(cwd, exists);
      if (deleted || !exists(cwd)) e.leftover = "cwd-gone";
    }
    const pane = paneOf(e.pid);
    if (pane) {
      e.pane = pane.pane;
      e.space = { id: pane.workspace, label: label.get(pane.workspace) ?? pane.workspace };
      if (e.group === "agents") {
        e.session = true;
        e.title = pane.title;
      }
    } else if (e.cwd) {
      const s = spaceFor(e.cwd);
      if (s) e.space = { id: s.id, label: s.label };
    }
    if (e.leftover) continue;
    const root = byPid.get(e.pid);
    const orphan = !!root && root.ppid === 1;
    if (e.group === "browser" && orphan) e.leftover = "orphan";
    else if (e.group === "agents" && !e.daemon && orphan && !e.pane) e.leftover = "no-pane";
    else if (e.group === "dev" && spaces.length && !e.space) e.leftover = "no-space";
  }
  return a.entries;
}

/** the „other“ entries worth a row: the biggest, the rest only counts in its group */
export function visible(
  entries: ProcEntry[],
  minOther = 100 * 1048576,
  maxOther = 12,
): ProcEntry[] {
  const other = entries
    .filter((e) => e.group === "other" && !e.leftover)
    .sort((a, b) => b.rss - a.rss)
    .slice(0, maxOther)
    .filter((e) => e.rss >= minOther);
  const keep = new Set(other);
  return entries
    .filter((e) => (e.group !== "other" && e.group !== "containers") || keep.has(e) || e.leftover)
    .sort((a, b) => b.rss - a.rss);
}

// ── ending (tested) ────────────────────────────────────────────────────────────────────────────────

const PROTECTED_TEXT: Record<Protection, string> = {
  self: "Das ist Hollr selbst (oder die Verbindung zu ihm).",
  hollr: "Hollr beendet sich nicht selbst.",
  herdr: "herdr trägt alle Spaces – nicht von hier aus.",
  sshd: "Das ist der SSH-Dienst – ohne ihn erreicht niemand mehr diesen Rechner.",
  docker: "Docker räumst du im Docker-Tab auf.",
  system: "Ein Prozess des Systems – nicht von hier aus.",
  user: "Der Prozess gehört einem anderen Benutzer.",
  zombie: "Ein Zombie belegt nichts mehr – nur sein Elternprozess kann ihn abräumen.",
};

/** Why this end request is refused (undefined: it may go ahead). */
export function endRefusal(
  e: ProcEntry | undefined,
  req: Pick<ProcsRequest, "started" | "signal" | "agent">,
  jobs: ProcJob[],
): string | undefined {
  if (!e) return "Dieser Prozess läuft nicht mehr – die Liste war älter.";
  if (req.started !== undefined && Math.abs(e.started - req.started) > 2000)
    return "Unter dieser PID läuft inzwischen ein anderer Prozess – die Liste war älter.";
  if (e.protected) return PROTECTED_TEXT[e.protected];
  if (e.group === "containers") return PROTECTED_TEXT.docker;
  if (e.session && !req.agent)
    return "Das ist der Agent einer offenen Sitzung – das muss ausdrücklich bestätigt sein.";
  const job = jobs.find((j) => j.pid === e.pid && Math.abs(j.started - e.started) <= 2000);
  if (job?.phase === "ending") return "Wird schon beendet.";
  if (req.signal === "KILL" && job?.phase !== "failed")
    return "Hart beenden (SIGKILL) erst, wenn freundliches Beenden (SIGTERM) nicht gereicht hat.";
  return undefined;
}

// ── collecting (this machine) ──────────────────────────────────────────────────────────────────────

function sh(cmd: string[], timeout = 5000): string {
  try {
    const r = Bun.spawnSync(cmd, { stdout: "pipe", stderr: "ignore", timeout });
    return r.stdout.toString();
  } catch {
    return "";
  }
}

const mac = () => platform() === "darwin";

export function readProcs(): PsProc[] {
  return joinPs(
    parsePs(sh(["ps", "-axo", "pid=,ppid=,rss=,%cpu=,etime=,user=,stat="])),
    parsePidText(sh(["ps", "-axo", "pid=,comm="])),
    parsePidText(sh(["ps", "-axww", "-o", "pid=,args="])),
  );
}

export function readMemory(): Memory {
  if (mac()) {
    const memsize = Number(sh(["sysctl", "-n", "hw.memsize"]).trim()) || totalmem();
    const level = Number(sh(["sysctl", "-n", "kern.memorystatus_vm_pressure_level"]).trim()) || 1;
    return macMemory(sh(["vm_stat"]), memsize, sh(["sysctl", "-n", "vm.swapusage"]), level);
  }
  return linuxMemory(readText("/proc/meminfo"), readText("/proc/pressure/memory"));
}

function readListen(): Map<number, number[]> {
  if (mac()) return parseLsofListen(sh(["lsof", "-nP", "-iTCP", "-sTCP:LISTEN", "-Fpn"]));
  const ss = sh(["ss", "-Hltnp"]);
  return ss
    ? parseSsListen(ss)
    : parseLsofListen(sh(["lsof", "-nP", "-iTCP", "-sTCP:LISTEN", "-Fpn"]));
}

/** the working folder of each process (`lsof` on macOS, `/proc/<pid>/cwd` on Linux) */
export function readCwds(pids: number[]): Map<number, string> {
  if (!pids.length) return new Map();
  if (mac()) return parseLsofCwd(sh(["lsof", "-a", "-d", "cwd", "-p", pids.join(","), "-Fn"]));
  const out = new Map<number, string>();
  for (const pid of pids) {
    try {
      out.set(pid, readlinkSync(`/proc/${pid}/cwd`));
    } catch {}
  }
  return out;
}

/** this process and its parents: never offered */
function selfChain(procs: PsProc[]): Set<number> {
  const byPid = new Map(procs.map((p) => [p.pid, p]));
  const out = new Set<number>();
  for (let pid = process.pid, n = 0; pid > 1 && n < 64; n++) {
    out.add(pid);
    pid = byPid.get(pid)?.ppid ?? (pid === process.pid ? process.ppid : 0);
  }
  return out;
}

async function readPanes(exec: Exec): Promise<{ panes: PaneInfo[]; spaces: SpaceInfo[] }> {
  try {
    const [tree, spaces] = await Promise.all([new Herdr(exec).tree(), herdrSpaces(exec)]);
    const panes = tree.flatMap((w) =>
      w.tabs.flatMap((t) => t.panes.map((p) => ({ ...p, workspace: w.id }))),
    );
    const info = await Promise.all(
      panes.map(async (p): Promise<PaneInfo> => {
        let shellPid: number | undefined;
        try {
          const r = (await exec(["pane", "process-info", "--pane", p.pane])) as {
            process_info?: { shell_pid?: number };
          };
          shellPid = r.process_info?.shell_pid;
        } catch {}
        return { pane: p.pane, workspace: p.workspace, shellPid, title: p.title, agent: p.agent };
      }),
    );
    return { panes: info, spaces: spaces.map((s) => ({ id: s.id, label: s.label, root: s.root })) };
  } catch {
    return { panes: [], spaces: [] };
  }
}

// ── docker ─────────────────────────────────────────────────────────────────────────────────────────

interface DockerPs {
  id: string;
  name: string;
  compose: string;
  ports: number[];
}

function dockerPs(): DockerPs[] {
  if (!Bun.which("docker")) return [];
  const out = sh(
    [
      "docker",
      "ps",
      "--no-trunc",
      "--format",
      '{{.ID}}\t{{.Names}}\t{{.Label "com.docker.compose.project"}}\t{{.Ports}}',
    ],
    4000,
  );
  return out
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const [id = "", name = "", compose = "", ports = ""] = l.split("\t");
      return { id, name, compose, ports: parseDockerPorts(ports) };
    });
}

/** one stack per compose project (a lone container is its own) */
export function stacks(
  containers: {
    id: string;
    name: string;
    compose: string;
    ports: number[];
    rss: number;
    cpu: number;
    uptime?: number;
  }[],
): ContainerStack[] {
  const out = new Map<string, ContainerStack>();
  for (const c of containers) {
    const key = c.compose || c.name;
    const s = out.get(key) ?? {
      name: key,
      ...(c.compose ? { compose: c.compose } : {}),
      containers: 0,
      rss: 0,
      cpu: 0,
      ports: [],
    };
    s.containers++;
    s.rss += c.rss;
    s.cpu = Math.round((s.cpu + c.cpu) * 10) / 10;
    s.ports = [...new Set([...s.ports, ...c.ports])].sort((a, b) => a - b);
    if (c.uptime !== undefined) s.uptime = Math.max(s.uptime ?? 0, c.uptime);
    out.set(key, s);
  }
  return [...out.values()].sort((a, b) => b.rss - a.rss);
}

/** Linux: the containers' processes hang below their shim (`-id <container id>`) – no `docker stats` needed */
function linuxStacks(a: Attributed): ContainerStack[] {
  if (!a.shims.size) return [];
  const ps = dockerPs();
  const shimId = (p: PsProc | undefined) => p?.args.match(/-id\s+([0-9a-f]{12,})/)?.[1] ?? "";
  const shims = [...a.members.entries()].filter(([pid]) => a.shims.has(pid));
  return stacks(
    shims.map(([pid, list]) => {
      const shim = list.find((p) => p.pid === pid);
      const id = shimId(shim);
      const c = ps.find((d) => id && d.id.startsWith(id));
      return {
        id,
        name: c?.name ?? id.slice(0, 12),
        compose: c?.compose ?? "",
        ports: c?.ports ?? [],
        rss: list.reduce((n, p) => n + p.rss, 0),
        cpu: list.reduce((n, p) => n + p.cpu, 0),
        uptime: shim?.elapsed,
      };
    }),
  );
}

const dir = () => join(hollrStateDir(), "procs");
const statsFile = () => join(dir(), "docker-stats.json");

/** macOS: the containers live in docker's VM; `docker stats` (≈2 s) is cached for a minute */
function macStacks(now: number): ContainerStack[] {
  if (!Bun.which("docker")) return [];
  const cached = readJson<{ at: number; stacks: ContainerStack[] }>(statsFile());
  if (cached && now - cached.at < 60_000) return cached.stacks;
  const ps = dockerPs();
  if (!ps.length) {
    writeJson(statsFile(), { at: now, stacks: [] });
    return [];
  }
  const stats = sh(
    ["docker", "stats", "--no-stream", "--format", "{{.ID}}\t{{.MemUsage}}\t{{.CPUPerc}}"],
    8000,
  )
    .split("\n")
    .filter(Boolean)
    .map((l) => l.split("\t"));
  const out = stacks(
    ps.map((c) => {
      const s = stats.find(([id]) => id && c.id.startsWith(id));
      return {
        ...c,
        rss: parseDockerMem(s?.[1] ?? ""),
        cpu: Number((s?.[2] ?? "0").replace("%", "")) || 0,
      };
    }),
  );
  writeJson(statsFile(), { at: now, stacks: out });
  return out;
}

// ── jobs ───────────────────────────────────────────────────────────────────────────────────────────

/** how long SIGTERM gets before the job counts as failed (SIGKILL: half) */
export const TERM_WAIT_MS = 10_000;
/** a done job stays visible this long („Beendet · 1,2 GB frei“) */
export const DONE_SHOWN_MS = 60_000;

const jobsDir = () => join(dir(), "jobs");
const jobFile = (pid: number) => join(jobsDir(), `${pid}.json`);

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

function writeJson(file: string, data: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(data)}\n`);
  renameSync(tmp, file);
}

function alive(pid: number | undefined): boolean {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** the jobs as the app sees them: old done ones go, an ending one whose worker died fails */
export function liveJobs(now: number): ProcJob[] {
  let names: string[] = [];
  try {
    names = readdirSync(jobsDir()).filter((n) => n.endsWith(".json"));
  } catch {}
  const out: ProcJob[] = [];
  for (const n of names) {
    const j = readJson<ProcJob>(join(jobsDir(), n));
    if (!j?.pid) continue;
    if (j.phase === "done" && now - j.at > DONE_SHOWN_MS) {
      rmSync(jobFile(j.pid), { force: true });
      continue;
    }
    if (j.phase === "ending" && !alive(j.worker) && now - j.at > 30_000) {
      const failed: ProcJob = {
        ...j,
        phase: "failed",
        at: now,
        error: "Abgebrochen: der Hintergrundprozess endete vorher.",
      };
      writeJson(jobFile(j.pid), failed);
      out.push(failed);
      continue;
    }
    out.push(j);
  }
  return out.sort((a, b) => a.startedAt - b.startedAt);
}

// ── gate entry ─────────────────────────────────────────────────────────────────────────────────────

interface Snapshot {
  ctx: Context;
  attributed: Attributed;
  entries: ProcEntry[];
}

async function snapshot(exec: Exec): Promise<Snapshot> {
  const procs = readProcs();
  const ctx: Context = { me: userInfo().username, self: selfChain(procs), platform: platform() };
  const attributed = attribute(procs, readListen(), ctx);
  // folders only for what can be a leftover (lsof per pid costs; Linux reads /proc)
  const want = attributed.entries
    .filter(
      (e) => !e.protected && (e.group === "agents" || e.group === "dev" || e.group === "browser"),
    )
    .map((e) => e.pid);
  const pending = readPanes(exec);
  const cwds = readCwds(want);
  const { panes, spaces } = await pending;
  return { ctx, attributed, entries: place(attributed, procs, cwds, panes, spaces) };
}

export async function scan(exec: Exec, now: number): Promise<ProcsScan> {
  const { attributed, entries } = await snapshot(exec);
  const jobs = liveJobs(now);
  const shown = visible(entries).map((e) => {
    const j = jobs.find((x) => x.pid === e.pid && Math.abs(x.started - e.started) <= 2000);
    return j
      ? {
          ...e,
          job: {
            phase: j.phase,
            signal: j.signal,
            startedAt: j.startedAt,
            at: j.at,
            error: j.error,
            left: j.left,
          },
        }
      : e;
  });
  const isMac = mac();
  return {
    host: hostname(),
    at: now,
    platform: platform(),
    memory: readMemory(),
    groups: attributed.groups,
    entries: shown,
    containers: isMac ? macStacks(now) : linuxStacks(attributed),
    ...(isMac && attributed.dockerHost.length
      ? {
          dockerVm: attributed.dockerHost.reduce(
            (n, p) => n + (attributed.members.get(p.pid) ?? [p]).reduce((m, q) => m + q.rss, 0),
            0,
          ),
        }
      : {}),
    jobs,
  };
}

type Spawn = typeof spawnDetached;

async function end(
  req: ProcsRequest,
  exec: Exec,
  now: number,
  cli: string[],
  spawn: Spawn,
): Promise<ProcJob> {
  const pid = Number(req.pid);
  if (!Number.isInteger(pid) || pid <= 1) throw new Error("Welcher Prozess?");
  const signal = req.signal === "KILL" ? "KILL" : "TERM";
  const { ctx, attributed, entries } = await snapshot(exec);
  const jobs = liveJobs(now);
  const e = entries.find((x) => x.pid === pid);
  const why = endRefusal(e, { ...req, signal }, jobs);
  if (why || !e) throw new Error(why);
  // its processes as they are now (after a failed TERM: what is left of it), never a protected one among them
  const targets = (attributed.members.get(pid) ?? [])
    .filter((p) => !protection(p, ctx))
    .map((p) => ({ pid: p.pid, started: startedAt(p, now) }));
  const job: ProcJob = {
    pid,
    started: e.started,
    name: e.name,
    signal,
    phase: "ending",
    startedAt: now,
    at: now,
    rss: e.rss,
    targets,
  };
  writeJson(jobFile(pid), job);
  log(
    "procs",
    `${signal} eingereiht: ${pid} ${e.name} (${targets.length} Prozesse)${e.session ? " – Agent einer offenen Sitzung, bestätigt" : ""}`,
  );
  const reqFile = join(dir(), `work-${pid}.json`);
  writeFileSync(reqFile, `${JSON.stringify({ op: "work", pid })}\n`);
  spawn([...cli, "gate"], {
    env: { ...Bun.env, SSH_ORIGINAL_COMMAND: "procs", BUN_BE_BUN: undefined },
    stdin: reqFile,
  });
  return job;
}

/** The detached worker: signals the targets (the root first, so it can take its children down itself), waits. */
async function work(pid: number): Promise<void> {
  const job = readJson<ProcJob>(jobFile(pid));
  if (!job || job.phase !== "ending") return;
  writeJson(jobFile(pid), { ...job, worker: process.pid, at: Date.now() });
  const sig = job.signal === "KILL" ? "SIGKILL" : "SIGTERM";
  const sameProcess = () => {
    const now = Date.now();
    const procs = new Map(readProcs().map((p) => [p.pid, p]));
    return job.targets.filter((t) => {
      const p = procs.get(t.pid);
      return p && !p.stat.includes("Z") && Math.abs(startedAt(p, now) - t.started) <= 2000;
    });
  };
  const send = (list: { pid: number }[]) => {
    for (const t of list)
      try {
        process.kill(t.pid, sig);
      } catch {}
  };
  send(sameProcess().filter((t) => t.pid === job.pid));
  const wait = job.signal === "KILL" ? TERM_WAIT_MS / 2 : TERM_WAIT_MS;
  const start = Date.now();
  let left = sameProcess();
  let rest = false;
  while (left.length && Date.now() - start < wait) {
    await Bun.sleep(250);
    left = sameProcess();
    // the root gets two seconds to take its children down itself; then (or once it is gone) they get the signal too
    if (!rest && (Date.now() - start > 2000 || !left.some((t) => t.pid === job.pid))) {
      send(left);
      rest = true;
    }
  }
  const at = Date.now();
  if (!left.length) {
    writeJson(jobFile(pid), { ...job, phase: "done", at, worker: undefined });
    log("procs", `beendet: ${pid} ${job.name}`);
    return;
  }
  const failed: ProcJob = {
    ...job,
    phase: "failed",
    at,
    worker: undefined,
    left: left.map((t) => t.pid),
    error: `Läuft nach ${wait / 1000} s noch: ${left.length} von ${job.targets.length} Prozessen (PID ${left
      .slice(0, 5)
      .map((t) => t.pid)
      .join(", ")}${left.length > 5 ? " …" : ""}).`,
  };
  writeJson(jobFile(pid), failed);
  log("procs", `${job.signal} reichte nicht: ${pid} ${job.name}, ${left.length} laufen noch`);
}

export async function procs(
  req: ProcsRequest,
  deps: { cli: string[]; exec?: Exec; now?: number; spawn?: Spawn },
): Promise<unknown> {
  const exec = deps.exec ?? execHerdr;
  const now = deps.now ?? Date.now();
  switch (req.op ?? "scan") {
    case "scan":
      return scan(exec, now);
    case "end":
      return { ok: true, job: await end(req, exec, now, deps.cli, deps.spawn ?? spawnDetached) };
    case "dismiss":
      rmSync(jobFile(Number(req.pid)), { force: true });
      return { ok: true };
    case "work":
      await work(Number(req.pid));
      rmSync(join(dir(), `work-${Number(req.pid)}.json`), { force: true });
      return { ok: true };
    default:
      throw new Error("unbekannte Aktion");
  }
}
