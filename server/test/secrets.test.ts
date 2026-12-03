import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { type GhRun, jiraCredentials, secrets, sessionEnv } from "../src/secrets";

let dir: string;
let file: string;
// the run's own secrets file (preload.ts): put back after each test – deleting it would let later test files
// fall back to the machine's real ~/.config/hollr/secrets.json
const preloaded = process.env.HOLLR_SECRETS_FILE;
const calls: { url: string; auth: string }[] = [];
const answer =
  (status: number, body: unknown = {}) =>
  async (url: string, init: RequestInit) => {
    calls.push({ url, auth: (init.headers as Record<string, string>).Authorization ?? "" });
    return new Response(JSON.stringify(body), { status });
  };
const set = {
  op: "set",
  name: "jira",
  site: "https://acme.atlassian.net/",
  email: "a@b.de",
  token: "tok123",
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "hollr-secrets-"));
  file = join(dir, "cfg", "secrets.json");
  process.env.HOLLR_SECRETS_FILE = file;
  calls.length = 0;
});
afterEach(() => {
  if (preloaded === undefined) delete process.env.HOLLR_SECRETS_FILE;
  else process.env.HOLLR_SECRETS_FILE = preloaded;
  rmSync(dir, { recursive: true, force: true });
});

describe("secrets", () => {
  test("validation rejects bad input without calling JIRA", async () => {
    const f = answer(200);
    expect((await secrets({ ...set, site: "evil.com" }, f)).error).toContain("JIRA-Adresse");
    expect((await secrets({ ...set, email: "nope" }, f)).error).toContain("E-Mail");
    expect((await secrets({ ...set, token: "a b" }, f)).error).toContain("Token");
    expect((await secrets({ ...set, token: "" }, f)).error).toContain("Token");
    expect((await secrets({ ...set, token: "x".repeat(401) }, f)).error).toContain("Token");
    expect(calls).toHaveLength(0);
  });

  test("401 stores nothing", async () => {
    const r = await secrets(set, answer(401));
    expect(r.error).toBe("JIRA lehnt die Anmeldung ab (401) – E-Mail oder Token prüfen.");
    expect(jiraCredentials()).toBeNull();
    expect(await secrets({ op: "status" })).toEqual({ jira: null, github: null });
  });

  test("network error", async () => {
    const r = await secrets(set, async () => {
      throw new Error("boom");
    });
    expect(r.error).toBe("JIRA nicht erreichbar: boom");
  });

  test("success stores 0600 in a 0700 dir; status hides the token", async () => {
    const r = await secrets(set, answer(200, { displayName: "Martin" }));
    expect(r).toEqual({ ok: true, account: "Martin" });
    expect(calls[0]?.url).toBe("https://acme.atlassian.net/rest/api/3/myself");
    expect(calls[0]?.auth).toBe(`Basic ${Buffer.from("a@b.de:tok123").toString("base64")}`);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(statSync(dirname(file)).mode & 0o777).toBe(0o700);
    expect(jiraCredentials()).toEqual({
      site: "acme.atlassian.net",
      email: "a@b.de",
      token: "tok123",
    });
    const status = await secrets({ op: "status" });
    expect(JSON.stringify(status)).not.toContain("tok123");
    expect(status.jira).toMatchObject({
      site: "acme.atlassian.net",
      email: "a@b.de",
      account: "Martin",
    });
  });

  test("delete keeps other keys", async () => {
    await secrets(set, answer(200, { displayName: "M" }));
    const data = JSON.parse(readFileSync(file, "utf8"));
    writeFileSync(file, JSON.stringify({ ...data, other: { x: 1 } }));
    expect(await secrets({ op: "delete", name: "jira" })).toEqual({ ok: true });
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ other: { x: 1 } });
    expect(jiraCredentials()).toBeNull();
  });

  test("JIRA reaches new sessions as the environment the skills and tools read", async () => {
    expect(sessionEnv()).toEqual({});
    await secrets(set, answer(200, { displayName: "M" }));
    expect(sessionEnv()).toEqual({
      JIRA_SITE: "acme.atlassian.net",
      JIRA_URL: "https://acme.atlassian.net",
      JIRA_EMAIL: "a@b.de",
      JIRA_USERNAME: "a@b.de",
      JIRA_API_TOKEN: "tok123",
      JIRA_API_KEY: "tok123",
    });
  });
});

describe("GitHub", () => {
  const TOKEN = "github_pat_11AAAAAAA0abcdefghijklmnop";
  const gset = { op: "set", name: "github", token: TOKEN };
  /** a gh that remembers its calls; `token` is what `gh auth token` answers */
  const fakeGh = (opts: { login?: boolean; missing?: boolean; token?: string } = {}) => {
    const ghCalls: { args: string[]; stdin?: string }[] = [];
    const run: GhRun = async (args, stdin) => {
      ghCalls.push({ args, stdin });
      if (opts.missing) return { ok: false, out: "", err: "gh fehlt" };
      if (args[1] === "login" && opts.login === false)
        return {
          ok: false,
          out: "",
          err: "error validating token: missing required scope 'read:org'\n",
        };
      if (args[1] === "token")
        return opts.token
          ? { ok: true, out: `${opts.token}\n`, err: "" }
          : { ok: false, out: "", err: "" };
      return { ok: true, out: "", err: "" };
    };
    return { run, ghCalls };
  };
  const github = (status: number) => async (url: string, init: RequestInit) => {
    calls.push({ url, auth: (init.headers as Record<string, string>).Authorization ?? "" });
    return new Response(JSON.stringify({ login: "sensedrive" }), {
      status,
      headers: {
        "x-oauth-scopes": "repo, read:org",
        "github-authentication-token-expiration": "2027-03-01 10:00:00 UTC",
      },
    });
  };

  test("a good token logs gh in (into its file, not the keychain), sets up git and is stored", async () => {
    const gh = fakeGh({ token: TOKEN });
    expect(await secrets(gset, github(200), gh.run)).toEqual({
      ok: true,
      account: "sensedrive",
      gh: "ok",
    });
    expect(calls[0]).toEqual({ url: "https://api.github.com/user", auth: `Bearer ${TOKEN}` });
    expect(gh.ghCalls.slice(0, 2)).toEqual([
      {
        args: ["auth", "login", "--hostname", "github.com", "--with-token", "--insecure-storage"],
        stdin: TOKEN,
      },
      { args: ["auth", "setup-git", "--hostname", "github.com"], stdin: undefined },
    ]);
    const status = await secrets({ op: "status" }, github(200), gh.run);
    expect(JSON.stringify(status)).not.toContain(TOKEN);
    expect(status.github).toMatchObject({
      account: "sensedrive",
      scopes: "repo, read:org",
      expiresAt: "2027-03-01T10:00:00.000Z",
      gh: "ok",
    });
  });

  test("rejected by GitHub or by gh: nothing stored; without gh it is stored and says so", async () => {
    expect((await secrets(gset, github(401), fakeGh().run)).error).toContain(
      "GitHub lehnt den Token ab (401)",
    );
    expect((await secrets({ ...gset, token: "a b" }, github(200), fakeGh().run)).error).toContain(
      "Ungültiger",
    );
    const refused = await secrets(gset, github(200), fakeGh({ login: false }).run);
    expect(refused.error).toBe(
      "gh nimmt den Token nicht an: error validating token: missing required scope 'read:org'",
    );
    expect((await secrets({ op: "status" }, github(200), fakeGh().run)).github).toBeNull();
    expect(await secrets(gset, github(200), fakeGh({ missing: true }).run)).toEqual({
      ok: true,
      account: "sensedrive",
      gh: "missing",
    });
  });

  test("removing logs gh out only when gh uses this token", async () => {
    await secrets(gset, github(200), fakeGh({ token: TOKEN }).run);
    const other = fakeGh({ token: "ghp_someoneelse0000000000000" });
    expect(await secrets({ op: "delete", name: "github" }, github(200), other.run)).toEqual({
      ok: true,
    });
    expect(other.ghCalls.some((c) => c.args[1] === "logout")).toBe(false);
    await secrets(gset, github(200), fakeGh({ token: TOKEN }).run);
    const ours = fakeGh({ token: TOKEN });
    await secrets({ op: "delete", name: "github" }, github(200), ours.run);
    expect(ours.ghCalls.at(-1)?.args).toEqual([
      "auth",
      "logout",
      "--hostname",
      "github.com",
      "--user",
      "sensedrive",
    ]);
    expect((await secrets({ op: "status" }, github(200), ours.run)).github).toBeNull();
  });
});
