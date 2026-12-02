import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { githubChecks } from "../src/doctor";

type Answer = { ok: boolean; out?: string; err?: string };

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "hollr-doctor-"));
  delete process.env.GH_CONFIG_DIR;
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

/** answers by a part of the command line; `found` is what `which` finds */
const machine = (answers: Record<string, Answer>, found = ["gh"]) => ({
  run: async (cmd: string[]) => {
    const line = cmd.join(" ");
    const a = Object.entries(answers).find(([k]) => line.includes(k))?.[1] ?? { ok: false };
    return { ok: a.ok, out: a.out ?? "", err: a.err ?? "" };
  },
  find: (name: string) => (found.includes(name) ? `/opt/homebrew/bin/${name}` : undefined),
});
const byName = <C extends { name: string }>(checks: C[], name: string) =>
  checks.find((c) => c.name === name);
const ghKnowsGithub = () => {
  mkdirSync(join(home, ".config", "gh"), { recursive: true });
  writeFileSync(join(home, ".config", "gh", "hosts.yml"), "github.com:\n    user: sensedrive\n");
};

test("Mac over SSH: gh's token and git's credentials stuck in the keychain", async () => {
  ghKnowsGithub();
  const m = machine({
    "auth token": { ok: false, err: "no oauth token found for github.com" },
    "credential fill": {
      ok: false,
      err: "fatal: failed to get: -25308\nfatal: could not read Username",
    },
  });
  const checks = await githubChecks(m.run, m.find, true, home);
  expect(byName(checks, "GitHub (gh)")).toMatchObject({
    ok: false,
    detail: "Token liegt im macOS-Schlüsselbund – über SSH nicht lesbar",
    action: "access",
  });
  const git = byName(checks, "git → GitHub");
  expect(git).toMatchObject({
    ok: false,
    detail: "git fragt den macOS-Schlüsselbund – über SSH gesperrt",
  });
  // handing git to gh only helps once gh has a token
  expect(git?.action).toBeUndefined();
});

test("gh never signed in is not blamed on the keychain", async () => {
  const m = machine({ "auth token": { ok: false } });
  const checks = await githubChecks(m.run, m.find, true, home);
  expect(byName(checks, "GitHub (gh)")?.detail).toBe("nicht angemeldet");
});

test("gh readable, git without credentials: one click hands git to gh", async () => {
  const m = machine({
    "auth token": { ok: true, out: "github_pat_x\n" },
    "credential fill": {
      ok: false,
      err: "fatal: could not read Username for 'https://github.com'",
    },
  });
  const checks = await githubChecks(m.run, m.find, false, home);
  expect(byName(checks, "GitHub (gh)")?.ok).toBe(true);
  expect(byName(checks, "git → GitHub")).toMatchObject({
    ok: false,
    detail: "keine Zugangsdaten für https://github.com",
    action: "setup-git",
  });
});

test("git's credential helper answering with a password is enough", async () => {
  const m = machine({
    "auth token": { ok: true, out: "github_pat_x\n" },
    "credential fill": {
      ok: true,
      out: "protocol=https\nhost=github.com\nusername=x\npassword=github_pat_x\n",
    },
  });
  const checks = await githubChecks(m.run, m.find, true, home);
  expect(checks.every((c) => c.ok)).toBe(true);
  // the token never reaches the checklist
  expect(JSON.stringify(checks)).not.toContain("github_pat_x");
});

test("gh missing", async () => {
  const m = machine({}, []);
  const checks = await githubChecks(m.run, m.find, true, home);
  expect(byName(checks, "GitHub (gh)")).toMatchObject({
    ok: false,
    detail: "gh fehlt",
    fix: "brew install gh",
  });
});

test("Docker on a Mac: a keychain credsStore is flagged, none is not checked", async () => {
  mkdirSync(join(home, ".docker"));
  writeFileSync(
    join(home, ".docker", "config.json"),
    JSON.stringify({ credsStore: "osxkeychain" }),
  );
  const locked = machine(
    {
      "auth token": { ok: true, out: "t" },
      list: { ok: false, err: "User interaction is not allowed." },
    },
    ["gh", "docker", "docker-credential-osxkeychain"],
  );
  const flagged = byName(
    await githubChecks(locked.run, locked.find, true, home),
    "Docker-Zugangsdaten",
  );
  expect(flagged?.ok).toBe(false);
  expect(flagged?.detail).toContain("macOS-Schlüsselbund");

  writeFileSync(join(home, ".docker", "config.json"), "{}");
  const plain = machine({ "auth token": { ok: true, out: "t" } }, ["gh", "docker"]);
  expect(
    byName(await githubChecks(plain.run, plain.find, true, home), "Docker-Zugangsdaten"),
  ).toBeUndefined();
});
