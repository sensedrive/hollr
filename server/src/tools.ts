/**
 * Install / update the tools Hollr builds on (herdr, omp, Claude Code, Codex, lul-workr, hollr itself)
 * from the app. Fixed commands only; each runs detached with a log the app polls.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { type Lang, tr } from "./i18n";

export const TOOL_NAMES = ["herdr", "omp", "claude", "codex", "lul-workr", "hollr"] as const;
export type ToolName = (typeof TOOL_NAMES)[number];

const STATE = () => join(Bun.env.HOME ?? homedir(), ".local", "state", "hollr", "tools");
const BIN = () => join(Bun.env.HOME ?? homedir(), ".local", "bin");
const PATH_DIRS = [
  "$HOME/.local/bin",
  "$HOME/.bun/bin",
  "$HOME/.claude/local",
  "/opt/homebrew/bin",
  "/usr/local/bin",
];
const PATH_PREFIX = `export PATH="${PATH_DIRS.join(":")}:$PATH";`;

/** The directories installers use (what PATH_PREFIX puts in front), with $HOME resolved. */
export const toolPathDirs = () =>
  PATH_DIRS.map((d) => d.replace("$HOME", Bun.env.HOME ?? homedir()));

const TITLES: Record<ToolName, string> = {
  herdr: "herdr",
  omp: "omp (Oh My Pi)",
  claude: "Claude Code",
  codex: "Codex (ChatGPT)",
  "lul-workr": "lul-workr",
  hollr: "Hollr-Server",
};

export function which(name: string): string | undefined {
  for (const dir of [
    BIN(),
    join(Bun.env.HOME ?? "", ".bun", "bin"),
    "/opt/homebrew/bin",
    "/usr/local/bin",
    "/usr/bin",
    ...(Bun.env.PATH ?? "").split(":"),
  ]) {
    if (dir && existsSync(join(dir, name))) return join(dir, name);
  }
  return undefined;
}

function version(name: ToolName, current: string): string | undefined {
  if (name === "hollr") return current;
  const bin = which(name);
  if (!bin) return undefined;
  let text = "";
  try {
    const res = Bun.spawnSync([bin, "--version"], {
      stdout: "pipe",
      stderr: "pipe",
      timeout: 5000,
    });
    text = (res.stdout.toString() || res.stderr.toString()).split("\n")[0]?.trim() ?? "";
  } catch {}
  return text.match(/\d+\.\d+[\w.+-]*/)?.[0] ?? (text || "installiert");
}

/**
 * herdr learns an agent's state (working, waiting, idle) only from its integration (omp extension,
 * Claude/Codex hooks); without it every session reads as idle. After installing or updating herdr or an
 * agent, (re)install the integrations – idempotent, also upgrades outdated ones.
 */
function integrations(agents: string[]): string {
  return agents
    .map(
      (a) =>
        `command -v herdr >/dev/null && command -v ${a} >/dev/null && herdr integration install ${a} || true`,
    )
    .join("\n");
}

/** The shell command for install (missing) or update (present). */
export function toolCommand(name: ToolName, installed: boolean, repo = "sensedrive/hollr"): string {
  switch (name) {
    case "herdr":
      // --handoff keeps running sessions alive across the update
      return [
        "set -e",
        installed ? "herdr update --handoff" : "curl -fsSL https://herdr.dev/install.sh | sh",
        integrations(["omp", "claude", "codex"]),
      ].join("\n");
    case "omp":
      return [
        "set -e",
        installed ? "omp update" : "curl -fsSL https://omp.sh/install | sh -s -- --binary",
        integrations(["omp"]),
      ].join("\n");
    case "claude":
      return [
        "set -e",
        installed ? "claude update" : "curl -fsSL https://claude.ai/install.sh | bash",
        integrations(["claude"]),
      ].join("\n");
    case "codex":
      return [
        "set -e",
        'case "$(uname -s)-$(uname -m)" in Linux-x86_64|Linux-amd64) T=x86_64-unknown-linux-musl;; Linux-aarch64|Linux-arm64) T=aarch64-unknown-linux-musl;; Darwin-arm64) T=aarch64-apple-darwin;; Darwin-x86_64) T=x86_64-apple-darwin;; *) echo "Architektur nicht unterstützt"; exit 1;; esac',
        'TMP="$(mktemp -d)"',
        'curl -fsSL "https://github.com/openai/codex/releases/latest/download/codex-$T.tar.gz" -o "$TMP/codex.tgz"',
        'tar -xzf "$TMP/codex.tgz" -C "$TMP"',
        'mkdir -p "$HOME/.local/bin"',
        'install -m 755 "$TMP/codex-$T" "$HOME/.local/bin/.codex.new"',
        'mv -f "$HOME/.local/bin/.codex.new" "$HOME/.local/bin/codex"',
        'rm -rf "$TMP"',
        "codex --version",
        integrations(["codex"]),
      ].join("\n");
    case "lul-workr":
      // private repo: download via the machine's gh login; `skills link --fix` only moves into a backup.
      // Over SSH gh can't read a token kept in the macOS keychain: then it asks GitHub anonymously and gets a 404 –
      // say what is wrong instead.
      return [
        "set -e",
        "if ! gh auth status >/dev/null 2>&1; then",
        `  if [ "$(uname -s)" = Darwin ] && grep -q "user:" "\${GH_CONFIG_DIR:-$HOME/.config/gh}/hosts.yml" 2>/dev/null && ! grep -q "oauth_token:" "\${GH_CONFIG_DIR:-$HOME/.config/gh}/hosts.yml"; then`,
        `    echo ${shellQuote(GH_KEYCHAIN)}`,
        "  else",
        `    echo ${shellQuote(GH_LOGGED_OUT)}`,
        "  fi",
        "  exit 1",
        "fi",
        `TAG="$(gh api repos/${LUL_WORKR_REPO}/releases/latest --jq .tag_name)"`,
        `V="$(echo "$TAG" | sed 's/^v//')"`,
        'TMP="$(mktemp -d)"',
        `gh release download "$TAG" --repo ${LUL_WORKR_REPO} -p 'lul-workr-*.tar.gz' -D "$TMP"`,
        'tar -xzf "$TMP/lul-workr-$V.tar.gz" -C "$TMP"',
        'node "$TMP/lul-workr-$V/bin/lul-workr.mjs" install --from "$TMP/lul-workr-$V"',
        'rm -rf "$TMP"',
        '"$HOME/.local/bin/lul-workr" skills link --fix',
        '"$HOME/.local/bin/lul-workr" doctor',
      ].join("\n");
    case "hollr":
      return [
        "set -e",
        `curl -fsSL https://raw.githubusercontent.com/${repo}/main/install.sh -o /tmp/hollr-install.sh`,
        "HOLLR_SKIP_DEPS=1 bash /tmp/hollr-install.sh",
        "rm -f /tmp/hollr-install.sh",
      ].join("\n");
  }
}

export interface ToolState {
  name: ToolName;
  title: string;
  version?: string;
  /** newest available version (cached 1 h; undefined = unknown) */
  latest?: string;
  /** latest is newer than the installed version */
  updateAvailable?: boolean;
  installed: boolean;
  running: boolean;
  exit?: number;
  log?: string;
  /** why latest is unknown (lul-workr: gh missing / not logged in) */
  latestError?: string;
}

function files(name: ToolName) {
  const dir = STATE();
  return {
    log: join(dir, `${name}.log`),
    exit: join(dir, `${name}.exit`),
    pid: join(dir, `${name}.pid`),
  };
}

function alive(pidFile: string): boolean {
  try {
    const pid = Number(readFileSync(pidFile, "utf8"));
    if (!pid) return false;
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function tail(file: string, lines = 30): string | undefined {
  try {
    const text = readFileSync(file, "utf8")
      .replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[A-Za-z]`, "g"), "")
      .replace(/\r(?!\n)/g, "\n");
    return text
      .split("\n")
      .filter((l) => l.trim())
      .slice(-lines)
      .join("\n");
  } catch {
    return undefined;
  }
}

/** "1.10.2" > "1.9.9"; ignores prefixes like "v" / "rust-v". */
export function newer(a: string, b: string): boolean {
  const parse = (v: string) => (v.match(/\d+(\.\d+)*/)?.[0] ?? "0").split(".").map(Number);
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  }
  return false;
}

async function fetchText(url: string): Promise<string | undefined> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(6000),
      headers: { "user-agent": "hollr" },
    });
    return res.ok ? await res.text() : undefined;
  } catch {
    return undefined;
  }
}

const clean = (v?: string) => v?.match(/\d+(\.\d+)+/)?.[0];

export const LUL_WORKR_REPO = "leicht-luftig/lul-workr-init";

const GH_LOGGED_OUT = "gh ist nicht angemeldet – auf diesem Rechner einmal im Terminal: gh auth login";
/** macOS: `gh auth login` keeps the token in the login keychain, which an SSH session (Hollr) can't open */
const GH_KEYCHAIN =
  "gh ist angemeldet, aber der Token liegt im macOS-Schlüsselbund – über SSH (wie Hollr) nicht lesbar. Einmal im Terminal dieses Macs: gh auth token | gh auth login --with-token --insecure-storage";

const shellQuote = (s: string) => `'${s.replaceAll("'", `'\\''`)}'`;

/** Logged in on this Mac, but only in the keychain: hosts.yml names the user and carries no token. */
export function ghTokenInKeychain(platform: string = process.platform): boolean {
  if (platform !== "darwin") return false;
  const dir = Bun.env.GH_CONFIG_DIR ?? join(Bun.env.HOME ?? homedir(), ".config", "gh");
  try {
    const hosts = readFileSync(join(dir, "hosts.yml"), "utf8");
    return /^\s*user:/m.test(hosts) && !/oauth_token:/.test(hosts);
  } catch {
    return false;
  }
}

/** Latest lul-workr release via gh (the repo is private); error says why it is unknown. */
export function lulWorkrLatest(
  gh: string | undefined,
  platform: string = process.platform,
): { latest?: string; error?: string } {
  if (!gh) return { error: "gh fehlt – neueste lul-workr-Version unbekannt" };
  try {
    const res = Bun.spawnSync(
      [gh, "api", `repos/${LUL_WORKR_REPO}/releases/latest`, "--jq", ".tag_name"],
      {
        stdout: "pipe",
        stderr: "pipe",
        timeout: 15000,
      },
    );
    const latest = clean(res.stdout.toString());
    if (res.exitCode === 0 && latest) return { latest };
  } catch {}
  const auth = Bun.spawnSync([gh, "auth", "status"], {
    stdout: "pipe",
    stderr: "pipe",
    timeout: 10000,
  });
  if (auth.exitCode === 0)
    return { error: `Kein Release von ${LUL_WORKR_REPO} erreichbar – neueste Version unbekannt` };
  return {
    error: `${ghTokenInKeychain(platform) ? GH_KEYCHAIN : GH_LOGGED_OUT} – neueste lul-workr-Version unbekannt`,
  };
}

async function lookupLatest(name: ToolName, repo: string): Promise<string | undefined> {
  switch (name) {
    case "herdr":
      return clean(
        (await fetchText("https://herdr.dev/latest.json"))?.match(/"version"\s*:\s*"([^"]+)"/)?.[1],
      );
    case "omp": {
      const bin = which("omp");
      if (!bin) return undefined;
      let out = "";
      try {
        const res = Bun.spawnSync([bin, "update", "--check"], {
          stdout: "pipe",
          stderr: "pipe",
          timeout: 20000,
        });
        out = res.stdout.toString() + res.stderr.toString();
      } catch {}
      return clean(
        out.match(/New version available:\s*(\S+)/)?.[1] ??
          out.match(/Current version:\s*(\S+)/)?.[1],
      );
    }
    case "claude":
      return clean(
        (await fetchText("https://registry.npmjs.org/@anthropic-ai/claude-code/latest"))?.match(
          /"version"\s*:\s*"([^"]+)"/,
        )?.[1],
      );
    case "codex":
      return clean(
        (await fetchText("https://api.github.com/repos/openai/codex/releases/latest"))?.match(
          /"tag_name"\s*:\s*"([^"]+)"/,
        )?.[1],
      );
    case "lul-workr":
      return lulWorkrLatest(which("gh")).latest;
    case "hollr": {
      return clean(
        (await fetchText(`https://api.github.com/repos/${repo}/releases/latest`))?.match(
          /"tag_name"\s*:\s*"([^"]+)"/,
        )?.[1],
      );
    }
  }
}

/** Latest versions of all tools, cached for an hour (refresh = ignore cache). */
export async function latestVersions(
  refresh = false,
  repo = "sensedrive/hollr",
): Promise<Partial<Record<ToolName, string>>> {
  const file = join(STATE(), "latest.json");
  if (!refresh) {
    try {
      const cached = JSON.parse(readFileSync(file, "utf8")) as {
        at: number;
        v: Partial<Record<ToolName, string>>;
      };
      if (Date.now() - cached.at < 3_600_000) return cached.v;
    } catch {}
  }
  const entries = await Promise.all(
    TOOL_NAMES.map(async (n) => [n, await lookupLatest(n, repo)] as const),
  );
  const v = Object.fromEntries(entries.filter(([, x]) => x)) as Partial<Record<ToolName, string>>;
  mkdirSync(STATE(), { recursive: true });
  writeFileSync(file, JSON.stringify({ at: Date.now(), v }));
  return v;
}

export interface ToolJob {
  running: boolean;
  /** the exit code once it finished; absent while it runs, and when it went without one (killed) */
  exit?: number;
  /** ISO; null: this tool was never installed or updated from Hollr */
  startedAt: string | null;
  /** its log (`tail` reads it) */
  logFile: string;
}

/** The last install / update of a tool: whether it runs, how it ended, where its log is. */
export function toolJob(name: ToolName): ToolJob {
  const f = files(name);
  const running = alive(f.pid) && !existsSync(f.exit);
  let exit: number | undefined;
  try {
    exit = Number(readFileSync(f.exit, "utf8").trim());
  } catch {}
  let startedAt: string | null = null;
  try {
    startedAt = statSync(f.pid).mtime.toISOString();
  } catch {}
  return { running, exit: running ? undefined : exit, startedAt, logFile: f.log };
}

export function toolStates(
  currentHollr: string,
  latest: Partial<Record<ToolName, string>> = {},
  lang: Lang = "de",
  latestErrorFor?: () => { error?: string },
): ToolState[] {
  return TOOL_NAMES.map((name) => {
    const job = toolJob(name);
    const v = version(name, currentHollr);
    const target = latest[name];
    const latestError =
      name === "lul-workr" && !target
        ? (latestErrorFor ?? (() => lulWorkrLatest(which("gh"))))().error
        : undefined;
    return {
      name,
      title: tr(lang, TITLES[name]),
      version: v,
      latest: target,
      updateAvailable: Boolean(v && target && newer(target, v)),
      ...(latestError ? { latestError } : {}),
      installed: v !== undefined,
      running: job.running,
      exit: job.exit,
      log: job.running || job.exit !== undefined ? tail(job.logFile) : undefined,
    };
  });
}

/** Starts install/update in the background (survives the SSH channel closing). */
export function startTool(name: ToolName, currentHollr: string): ToolState {
  if (!TOOL_NAMES.includes(name)) throw new Error("unbekanntes Werkzeug");
  const f = files(name);
  if (alive(f.pid) && !existsSync(f.exit)) throw new Error("läuft bereits");
  mkdirSync(STATE(), { recursive: true });
  const installed = version(name, currentHollr) !== undefined;
  const script = `${PATH_PREFIX}\n( ${toolCommand(name, installed)}\n) > '${f.log}' 2>&1 < /dev/null\necho $? > '${f.exit}'\n`;
  writeFileSync(f.log, "");
  try {
    Bun.spawnSync(["rm", "-f", f.exit]);
  } catch {}
  // own session so it survives the SSH channel closing (macOS has no setsid binary: perl's POSIX::setsid)
  const detach = which("setsid")
    ? ["setsid"]
    : ["perl", "-MPOSIX", "-e", "POSIX::setsid(); exec @ARGV"];
  const proc = Bun.spawn([...detach, "sh", "-c", script], {
    env: process.env,
    stdin: "ignore",
    stdout: "ignore",
    stderr: "ignore",
  });
  writeFileSync(f.pid, String(proc.pid));
  proc.unref();
  return toolStates(currentHollr).find((t) => t.name === name) as ToolState;
}
