/**
 * herdr's headless server comes up with Hollr: the watcher (`hollr watch`, launchd / systemd --user, started at
 * login or boot and after every Hollr update) starts `herdr server` when none runs, and again when it stays gone.
 * A server herdr's own TUI started is left alone.
 *
 * The server must outlive the watcher: a Hollr update restarts the watcher, and its supervisor ends the watcher's
 * processes with it – launchd its process group, systemd its whole cgroup. So on systemd the server gets its own
 * transient unit (systemd-run), elsewhere its own session (setsid). It runs with the watcher's environment, which
 * launchd keeps bare: a UTF-8 locale and the login shell are filled in, or the panes would start without them.
 */
import { spawnSync } from "node:child_process";
import { homedir, userInfo } from "node:os";
import { herdrBin } from "./herdr";
import { log } from "./log";
import { spawnDetached } from "./sandcastle";
import { which } from "./tools";

/** after a start, the next one waits this long (the server needs a moment; a broken herdr must not spin) */
export const RETRY_MS = 60_000;
/** the watcher's herdr calls fail this often in a row before it looks (a live handoff takes a moment) */
export const FAILS_BEFORE_CHECK = 3;

/** `herdr status server --json` as printed (no `result` wrapper, unlike herdr's socket answers) */
async function statusJson(): Promise<unknown> {
  const proc = Bun.spawn([herdrBin(), "status", "server", "--json"], {
    stdout: "pipe",
    stderr: "ignore",
  });
  const timer = setTimeout(() => proc.kill(), 10_000);
  const out = await new Response(proc.stdout).text().finally(() => clearTimeout(timer));
  await proc.exited;
  return JSON.parse(out);
}

/** whether herdr's server runs; null when that isn't known (herdr missing, no answer) */
export async function herdrRunning(
  read: () => Promise<unknown> = statusJson,
): Promise<boolean | null> {
  try {
    const s = (await read()) as { running?: unknown } | null;
    return typeof s?.running === "boolean" ? s.running : null;
  } catch {
    return null;
  }
}

/** The locale panes need: the watcher's own, else the Mac's region (AppleLocale „de_DE“ → de_DE.UTF-8), else en_US. */
export function localeOf(
  env: Record<string, string | undefined>,
  appleLocale: string | null,
): string {
  if (env.LANG) return env.LANG;
  const region = appleLocale?.trim().split("@")[0];
  return region && /^[a-z]{2,3}_[A-Z]{2}$/.test(region) ? `${region}.UTF-8` : "en_US.UTF-8";
}

/** The environment the server and its panes start with: the watcher's, with locale, shell and home filled in. */
export function serverEnv(
  env: Record<string, string | undefined>,
  facts: { appleLocale: string | null; shell: string; home: string },
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) if (v !== undefined) out[k] = v;
  out.LANG = localeOf(env, facts.appleLocale);
  if (!env.SHELL && facts.shell) out.SHELL = facts.shell;
  if (!env.HOME) out.HOME = facts.home;
  return out;
}

/** systemd-run's arguments for `herdr server` as a unit of its own, with the environment it needs */
export function systemdRunArgs(bin: string, env: Record<string, string>): string[] {
  const keep = ["PATH", "LANG", "SHELL", "HOME"].filter((k) => env[k]);
  return [
    "--user",
    "--quiet",
    "--collect",
    "--unit=herdr-server",
    `--working-directory=${env.HOME ?? homedir()}`,
    ...keep.map((k) => `--setenv=${k}=${env[k]}`),
    bin,
    "server",
  ];
}

function appleLocale(): string | null {
  if (process.platform !== "darwin") return null;
  const r = spawnSync("defaults", ["read", "-g", "AppleLocale"], {
    encoding: "utf8",
    timeout: 5000,
  });
  return r.status === 0 ? r.stdout : null;
}

/** Starts `herdr server` so that it outlives the watcher; false when no start could be made. */
export function startHerdrServer(): boolean {
  const bin = herdrBin();
  if (bin === "herdr" && !which("herdr")) return false;
  const env = serverEnv(Bun.env, {
    appleLocale: appleLocale(),
    shell: userInfo().shell ?? "",
    home: homedir(),
  });
  // under systemd (the watcher's unit sets INVOCATION_ID): a transient unit, outside the watcher's cgroup
  if (Bun.env.INVOCATION_ID && which("systemd-run")) {
    const r = spawnSync("systemd-run", systemdRunArgs(bin, env), {
      encoding: "utf8",
      timeout: 15_000,
    });
    if (r.status === 0) return true;
    log(
      "watch",
      `herdr: systemd-run failed (${(r.stderr || "").trim() || r.status}), starting it detached`,
    );
  }
  spawnDetached([bin, "server"], { env });
  return true;
}

/**
 * Brings herdr's server up when it isn't running: at the watcher's start, then when its calls keep failing. At most
 * one start per RETRY_MS. Never throws.
 */
export class HerdrKeeper {
  private fails = 0;
  private lastStart = 0;

  constructor(
    private readonly running: () => Promise<boolean | null> = () => herdrRunning(),
    private readonly start: () => boolean = startHerdrServer,
    private readonly now: () => number = Date.now,
  ) {}

  /** the watcher's start: herdr comes up with Hollr */
  async ensure(): Promise<void> {
    this.fails = 0;
    if (this.now() - this.lastStart < RETRY_MS) return;
    // unknown (herdr missing or not answering at all): nothing to start with
    if ((await this.running()) !== false) return;
    this.lastStart = this.now();
    const started = this.start();
    log(
      "watch",
      started
        ? "herdr: server was not running – started"
        : "herdr: not installed, server not started",
    );
  }

  /** after each poll: ok, or its herdr call failed */
  async polled(ok: boolean): Promise<void> {
    if (ok) {
      this.fails = 0;
      return;
    }
    if (++this.fails >= FAILS_BEFORE_CHECK) await this.ensure();
  }
}
