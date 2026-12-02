// Credentials stored on this machine (`secrets` gate, Settings › Zugänge in the apps): one JIRA and one GitHub access
// per machine. Tokens are written once by an app and never sent back: status answers without them, and nothing here
// logs them.
// - GitHub goes where gh looks for it: `gh auth login --with-token --insecure-storage` (the file, not the macOS
//   keychain an SSH session can't open) and `gh auth setup-git` for https pushes. gh reads it on every call, so
//   running sessions use a new token at once.
// - JIRA reaches the sessions Hollr starts as environment variables (sessionEnvArgs → herdr `--env`).
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { which } from "./tools";

export interface JiraSecret {
  site: string;
  email: string;
  token: string;
  account: string | null;
  updatedAt: string;
}

export interface GithubSecret {
  token: string;
  account: string;
  /** classic tokens: their scopes; fine-grained ones have none to show */
  scopes: string | null;
  /** ISO; null: no expiry or GitHub doesn't say */
  expiresAt: string | null;
  updatedAt: string;
}

export interface SecretsRequest {
  op?: string;
  name?: string;
  site?: string;
  email?: string;
  token?: string;
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;
/** runs gh with `args` (and `stdin`); null when gh isn't installed */
export type GhRun = (
  args: string[],
  stdin?: string,
) => Promise<{ ok: boolean; out: string; err: string }>;

const runGh: GhRun = async (args, stdin) => {
  const gh = which("gh");
  if (!gh) return { ok: false, out: "", err: "gh fehlt" };
  const proc = Bun.spawn([gh, ...args], {
    stdin: stdin === undefined ? "ignore" : new TextEncoder().encode(stdin),
    stdout: "pipe",
    stderr: "pipe",
  });
  const timer = setTimeout(() => proc.kill(), 30_000);
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  clearTimeout(timer);
  return { ok: code === 0, out, err };
};

export const secretsFile = () =>
  Bun.env.HOLLR_SECRETS_FILE ?? join(homedir(), ".config", "hollr", "secrets.json");

function load(): Record<string, unknown> {
  try {
    const data = JSON.parse(readFileSync(secretsFile(), "utf8"));
    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
  } catch {
    return {};
  }
}

function save(data: Record<string, unknown>) {
  const file = secretsFile();
  const dir = dirname(file);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, file);
}

function jira(): JiraSecret | null {
  const j = load().jira as JiraSecret | undefined;
  return j && typeof j.token === "string" && j.token ? j : null;
}

function github(): GithubSecret | null {
  const g = load().github as GithubSecret | undefined;
  return g && typeof g.token === "string" && g.token ? g : null;
}

/** JIRA access for plugins and jobs on this machine, or null when none is stored. */
export function jiraCredentials(): { site: string; email: string; token: string } | null {
  const j = jira();
  return j ? { site: j.site, email: j.email, token: j.token } : null;
}

/** The JIRA access as the environment of a new session – the names the skills, jira-cli and the Atlassian MCP
 *  server read; empty without a stored access. */
export function sessionEnv(): Record<string, string> {
  const j = jiraCredentials();
  if (!j) return {};
  return {
    JIRA_SITE: j.site,
    JIRA_URL: `https://${j.site}`,
    JIRA_EMAIL: j.email,
    JIRA_USERNAME: j.email,
    JIRA_API_TOKEN: j.token,
    JIRA_API_KEY: j.token,
  };
}

/** `sessionEnv` as herdr arguments for `workspace create` / `tab create` / `pane split`. */
export const sessionEnvArgs = (): string[] =>
  Object.entries(sessionEnv()).flatMap(([k, v]) => ["--env", `${k}=${v}`]);

export function normalizeSite(site: string): string {
  return site
    .trim()
    .replace(/^https:\/\//i, "")
    .replace(/\/+$/, "")
    .toLowerCase();
}

/** German error text for bad input, or null. */
export function validateJira(site: string, email: string, token: string): string | null {
  if (!/^[a-z0-9][a-z0-9-]*\.atlassian\.net$/.test(site))
    return "Ungültige JIRA-Adresse – erwartet z. B. firma.atlassian.net.";
  if (!email.includes("@")) return "Ungültige E-Mail-Adresse.";
  if (!token || token.length > 400 || /\s/.test(token))
    return "Ungültiges API-Token (1–400 Zeichen, ohne Leerzeichen).";
  return null;
}

/** gh's state against the stored token: ok (gh uses it), other (gh uses another one), none (gh not logged in),
 *  missing (gh not installed). */
async function ghState(stored: string, gh: GhRun): Promise<"ok" | "other" | "none" | "missing"> {
  const r = await gh(["auth", "token", "--hostname", "github.com"]);
  if (r.err === "gh fehlt") return "missing";
  if (!r.ok) return "none";
  return r.out.trim() === stored ? "ok" : "other";
}

async function setJira(req: SecretsRequest, fetcher: Fetch): Promise<Record<string, unknown>> {
  const site = normalizeSite(req.site ?? "");
  const email = (req.email ?? "").trim();
  const token = req.token ?? "";
  const bad = validateJira(site, email, token);
  if (bad) return { error: bad };
  let res: Response;
  try {
    res = await fetcher(`https://${site}/rest/api/3/myself`, {
      headers: {
        Authorization: `Basic ${Buffer.from(`${email}:${token}`).toString("base64")}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    return { error: `JIRA nicht erreichbar: ${err instanceof Error ? err.message : String(err)}` };
  }
  if (res.status === 401 || res.status === 403)
    return { error: `JIRA lehnt die Anmeldung ab (${res.status}) – E-Mail oder Token prüfen.` };
  if (res.status !== 200) return { error: `JIRA nicht erreichbar: HTTP ${res.status}` };
  let account: string | null = null;
  try {
    const me = (await res.json()) as { displayName?: unknown };
    if (typeof me.displayName === "string") account = me.displayName;
  } catch {}
  const data = load();
  data.jira = {
    site,
    email,
    token,
    account,
    updatedAt: new Date().toISOString(),
  } satisfies JiraSecret;
  save(data);
  return { ok: true, account };
}

/** Checks the token with GitHub, logs gh in with it (when gh is installed) and stores it. */
async function setGithub(
  req: SecretsRequest,
  fetcher: Fetch,
  gh: GhRun,
): Promise<Record<string, unknown>> {
  const token = (req.token ?? "").trim();
  if (!/^[A-Za-z0-9_]{20,300}$/.test(token))
    return { error: "Ungültiger GitHub-Token (z. B. github_pat_… oder ghp_…)." };
  let res: Response;
  try {
    res = await fetcher("https://api.github.com/user", {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "hollr",
      },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    return {
      error: `GitHub nicht erreichbar: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
  if (res.status === 401 || res.status === 403)
    return { error: `GitHub lehnt den Token ab (${res.status}) – abgelaufen oder widerrufen?` };
  if (res.status !== 200) return { error: `GitHub nicht erreichbar: HTTP ${res.status}` };
  let account = "";
  try {
    const me = (await res.json()) as { login?: unknown };
    if (typeof me.login === "string") account = me.login;
  } catch {}
  if (!account) return { error: "GitHub hat kein Konto zum Token genannt." };
  const expiry = Date.parse(
    (res.headers.get("github-authentication-token-expiration") ?? "")
      .replace(" UTC", "Z")
      .replace(" ", "T"),
  );
  // gh takes it into its own file – over SSH it can't read the macOS keychain
  const login = await gh(
    ["auth", "login", "--hostname", "github.com", "--with-token", "--insecure-storage"],
    token,
  );
  const ghResult = login.err === "gh fehlt" ? "missing" : "ok";
  if (ghResult === "ok") {
    if (!login.ok)
      return { error: `gh nimmt den Token nicht an: ${login.err.trim().split("\n")[0] ?? ""}` };
    await gh(["auth", "setup-git", "--hostname", "github.com"]);
  }
  const data = load();
  data.github = {
    token,
    account,
    scopes: res.headers.get("x-oauth-scopes"),
    expiresAt: Number.isFinite(expiry) ? new Date(expiry).toISOString() : null,
    updatedAt: new Date().toISOString(),
  } satisfies GithubSecret;
  save(data);
  return { ok: true, account, gh: ghResult };
}

export async function secrets(
  req: SecretsRequest,
  fetcher: Fetch = fetch,
  gh: GhRun = runGh,
): Promise<Record<string, unknown>> {
  if (req.op === "status" || !req.op) {
    const j = jira();
    const g = github();
    return {
      jira: j
        ? { site: j.site, email: j.email, account: j.account ?? null, updatedAt: j.updatedAt }
        : null,
      github: g
        ? {
            account: g.account,
            scopes: g.scopes,
            expiresAt: g.expiresAt,
            updatedAt: g.updatedAt,
            gh: await ghState(g.token, gh),
          }
        : null,
    };
  }
  // Server › Einrichtung „Beheben“ (doctor's "git → GitHub"): git asks gh for github.com, not the macOS keychain
  if (req.op === "setup-git") {
    const done = await gh(["auth", "setup-git", "--hostname", "github.com"]);
    return done.ok
      ? { ok: true }
      : { error: `gh auth setup-git: ${done.err.trim().split("\n")[0] ?? ""}` };
  }
  if (req.name !== "jira" && req.name !== "github")
    return { error: `Unbekanntes Geheimnis: ${req.name ?? ""}` };
  if (req.op === "delete") {
    const data = load();
    if (req.name === "github") {
      // gh forgets the token too – but only ours, never another login made by hand
      const g = github();
      if (g && (await ghState(g.token, gh)) === "ok")
        await gh(["auth", "logout", "--hostname", "github.com", "--user", g.account]);
    }
    if (req.name in data) {
      delete data[req.name];
      save(data);
    }
    return { ok: true };
  }
  if (req.op !== "set") return { error: `Unbekannte Aktion: ${req.op}` };
  return req.name === "jira" ? setJira(req, fetcher) : setGithub(req, fetcher, gh);
}
