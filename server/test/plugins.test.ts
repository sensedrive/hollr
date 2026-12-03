import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  linkPlugin,
  listPlugins,
  openPlugin,
  pluginApi,
  pluginUpdates,
  runningPid,
  stopPlugin,
  unlinkPlugin,
  updatePlugin,
} from "../src/plugins";

const root = mkdtempSync(join(tmpdir(), "hollr-plugins-"));
const saved = { ...Bun.env };

const SERVER = `import { renameSync, writeFileSync } from "node:fs";
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch: (req) => new URL(req.url).pathname === "/__hollr/health" ? new Response("ok") : new Response("nope", { status: 404 }),
});
const ready = process.env.HOLLR_PLUGIN_READY_FILE ?? "";
writeFileSync(ready + ".tmp", JSON.stringify({ port: server.port, pid: process.pid }));
renameSync(ready + ".tmp", ready);
`;

/** answers /api/echo with its path and q – only with the plugin token */
const API_SERVER = `import { renameSync, writeFileSync } from "node:fs";
const token = process.env.HOLLR_PLUGIN_TOKEN;
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch: (req) => {
    const url = new URL(req.url);
    if (url.pathname === "/__hollr/health") return new Response("ok");
    if (req.headers.get("authorization") !== "Bearer " + token) return Response.json({ error: "unauthorized" }, { status: 401 });
    if (url.pathname === "/api/echo") return Response.json({ path: url.pathname, q: url.searchParams.get("q"), host: req.headers.get("host") });
    return Response.json({ error: "Unbekannter Pfad." }, { status: 404 });
  },
});
const ready = process.env.HOLLR_PLUGIN_READY_FILE ?? "";
writeFileSync(ready + ".tmp", JSON.stringify({ port: server.port, pid: process.pid }));
renameSync(ready + ".tmp", ready);
`;

async function gateRun(stdin: string): Promise<unknown> {
  const proc = Bun.spawn([process.execPath, join(import.meta.dir, "../src/cli.ts"), "gate"], {
    env: {
      PATH: Bun.env.PATH ?? "/usr/bin:/bin",
      HOME: root,
      HOLLR_GATE_PATH: "1",
      HOLLR_AUTHORIZED_KEYS: join(root, "authorized_keys"),
      HOLLR_STATE_DIR: join(root, "state"),
      HOLLR_PLUGINS_FILE: join(root, "plugins.json"),
      XDG_STATE_HOME: root,
      XDG_CONFIG_HOME: root,
      SSH_ORIGINAL_COMMAND: "plugins",
    },
    stdin: new Blob([`${stdin}\n`]),
    stdout: "pipe",
    stderr: "pipe",
  });
  const out = await new Response(proc.stdout).text();
  expect(await proc.exited).toBe(0);
  return JSON.parse(out);
}

function fixture(name: string, manifest: Record<string, unknown>, server?: string): string {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "hollr-plugin.json"), JSON.stringify(manifest));
  if (server !== undefined) writeFileSync(join(dir, "server.ts"), server);
  return dir;
}

const health = async (port: number) => {
  try {
    return (await fetch(`http://127.0.0.1:${port}/__hollr/health`)).status;
  } catch {
    return 0;
  }
};

beforeAll(() => {
  Bun.env.HOME = root;
  Bun.env.HOLLR_PLUGINS_FILE = join(root, "plugins.json");
  Bun.env.HOLLR_STATE_DIR = join(root, "state");
});

afterAll(() => {
  for (const id of ["demo", "mute", "apidemo"]) stopPlugin(id);
  for (const k of ["HOME", "HOLLR_PLUGINS_FILE", "HOLLR_STATE_DIR"]) {
    if (saved[k] === undefined) delete Bun.env[k];
    else Bun.env[k] = saved[k];
  }
  rmSync(root, { recursive: true, force: true });
});

describe("plugin host", () => {
  test("link and list, a broken manifest shows as an error entry", () => {
    const dir = fixture(
      "demo",
      { id: "demo", name: "Demo", version: "1.0.0", entry: "server.ts" },
      SERVER,
    );
    expect(linkPlugin(dir).id).toBe("demo");
    const broken = fixture(
      "broken",
      { id: "broken", name: "Broken", version: "1", entry: "server.ts" },
      SERVER,
    );
    linkPlugin(broken);
    writeFileSync(join(broken, "hollr-plugin.json"), "{nope");
    const list = listPlugins();
    expect(list.find((p) => p.id === "demo")).toEqual({
      id: "demo",
      name: "Demo",
      description: undefined,
      version: "1.0.0",
      host: undefined,
    });
    const bad = list.find((p) => p.id === "broken");
    expect(bad?.name).toBe("broken");
    expect(bad?.error).toContain("JSON");
  });

  test("host.gate is listed and validated", () => {
    const ok = fixture(
      "hosted",
      { id: "hosted", name: "H", version: "1", entry: "server.ts", host: { gate: ["sandcastle"] } },
      SERVER,
    );
    linkPlugin(ok);
    expect(listPlugins().find((p) => p.id === "hosted")?.host).toEqual({ gate: ["sandcastle"] });
    const bad = fixture(
      "badhost",
      { id: "badhost", name: "B", version: "1", entry: "server.ts", host: { gate: ["Rm -rf"] } },
      SERVER,
    );
    expect(() => linkPlugin(bad)).toThrow("host.gate");
  });

  test("an entry outside the folder or through .. is refused", () => {
    const dir = fixture("escape", {
      id: "escape",
      name: "E",
      version: "1",
      entry: "../demo/server.ts",
    });
    expect(() => linkPlugin(dir)).toThrow("relativer Pfad");
    const sub = fixture(
      "sub",
      { id: "sub", name: "S", version: "1", entry: "sub/../server.ts" },
      SERVER,
    );
    expect(() => linkPlugin(sub)).toThrow("relativer Pfad");
  });

  test("open starts once, a second open reuses the process, stop ends it", async () => {
    const first = await openPlugin("demo", [process.execPath]);
    expect(first.url).toMatch(new RegExp(`^http://localhost:${first.port}/#token=[0-9a-f]{64}$`));
    expect(await health(first.port)).toBe(200);
    const pid = runningPid("demo");
    expect(pid).toBeNumber();

    const second = await openPlugin("demo", [process.execPath]);
    expect(second).toEqual(first);
    expect(runningPid("demo")).toBe(pid as number);

    expect(stopPlugin("demo")).toBe(true);
    // SIGTERM is asynchronous: wait for the port to close, not a guessed duration
    let status = 200;
    for (let i = 0; i < 2000 && status === 200; i++) status = await health(first.port);
    expect(status).toBe(0);
  });

  test("unlink stops a running plugin even after its manifest broke", async () => {
    const dir = fixture(
      "brittle",
      { id: "brittle", name: "Brittle", version: "1", entry: "server.ts" },
      SERVER,
    );
    linkPlugin(dir);
    const { port } = await openPlugin("brittle", [process.execPath]);
    writeFileSync(join(dir, "hollr-plugin.json"), "{nope");
    expect(unlinkPlugin("brittle")).toBe(true);
    let status = 200;
    for (let i = 0; i < 2000 && status === 200; i++) status = await health(port);
    expect(status).toBe(0);
  });

  test("a plugin that never gets ready fails with its log", async () => {
    const dir = fixture(
      "mute",
      { id: "mute", name: "Mute", version: "1", entry: "server.ts" },
      `console.error("kaputt beim Start"); setInterval(() => {}, 1000);\n`,
    );
    linkPlugin(dir);
    const err = await openPlugin("mute", [process.execPath]).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toContain("startet nicht");
    expect((err as Error).message).toContain("kaputt beim Start");
  }, 15_000);

  test("gate `plugins` lists the linked plugins", async () => {
    const res = await gateRun('{"op":"list"}');
    expect(res).toMatchObject({ plugins: expect.arrayContaining([expect.objectContaining({ id: "demo", name: "Demo" })]) });
  });

  test("api: a GET of the plugin's /api with its token, JSON as is", async () => {
    linkPlugin(fixture("apidemo", { id: "apidemo", name: "Api", version: "1", entry: "server.ts" }, API_SERVER));
    const out = await pluginApi("apidemo", "/api/echo?q=a%20b%20%2312", [process.execPath]);
    expect(out).toMatchObject({ path: "/api/echo", q: "a b #12", host: expect.stringMatching(/^127\.0\.0\.1:\d+$/) });
    // the plugin's own errors pass through
    expect(await pluginApi("apidemo", "/api/nope", [process.execPath])).toEqual({ error: "Unbekannter Pfad." });
  });

  test("api: only /api/ paths, no .. (also encoded), no unlinked plugin", async () => {
    for (const bad of ["/__hollr/health", "/api/../x", "/api/%2e%2e/x", "/api/%zz", "api/echo", "/api/echo#x", "/api/a b"])
      await expect(pluginApi("apidemo", bad, [process.execPath])).rejects.toThrow("Ungültiger Plugin-Pfad");
    // `..` in the (encoded) query is just text
    expect(await pluginApi("apidemo", "/api/echo?q=a..b", [process.execPath])).toMatchObject({ q: "a..b" });
    await expect(pluginApi("nichtda", "/api/echo", [process.execPath])).rejects.toThrow("nicht verknüpft");
  });

  test("gate `plugins` op api proxies GETs and refuses other methods", async () => {
    expect(await gateRun('{"op":"api","id":"apidemo","path":"/api/echo?q=TENDR-1037"}')).toMatchObject({
      path: "/api/echo",
      q: "TENDR-1037",
    });
    expect(await gateRun('{"op":"api","id":"apidemo","path":"/api/echo","method":"POST"}')).toEqual({
      error: "Nur GET ist erlaubt",
    });
    expect(await gateRun('{"op":"api","id":"apidemo","path":"/x"}')).toMatchObject({
      error: expect.stringContaining("Ungültiger Plugin-Pfad"),
    });
  });
});

describe("plugin updates", () => {
  const sh = (cwd: string, ...args: string[]) => {
    const r = Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd });
    if (r.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr.toString()}`);
    return r.stdout.toString().trim();
  };
  const manifest = (version: string) =>
    JSON.stringify({ id: "upd", name: "Upd", version, entry: "server.ts" });
  let up = "";
  let author = "";
  let here = "";

  beforeAll(() => {
    up = join(root, "up.git");
    author = join(root, "author");
    here = join(root, "here");
    sh(root, "init", "--quiet", "--bare", "-b", "main", up);
    sh(root, "clone", "--quiet", up, author);
    sh(author, "checkout", "--quiet", "-b", "main");
    mkdirSync(join(author, "plugins", "upd"), { recursive: true });
    writeFileSync(join(author, "plugins", "upd", "hollr-plugin.json"), manifest("1.0.0"));
    writeFileSync(join(author, "plugins", "upd", "server.ts"), SERVER);
    writeFileSync(join(author, "README"), "a\n");
    sh(author, "add", ".");
    sh(author, "commit", "--quiet", "-m", "one");
    sh(author, "push", "--quiet", "-u", "origin", "main");
    sh(root, "clone", "--quiet", up, here);
    linkPlugin(join(here, "plugins", "upd"));
  });

  test("up to date: no update; a plugin outside git says so", async () => {
    const all = await pluginUpdates();
    expect(all.upd).toEqual({
      version: "1.0.0",
      latest: "1.0.0",
      behind: 0,
      available: false,
      blocked: null,
      source: "origin/main",
    });
    expect(all.demo?.blocked).toBe("kein Git-Ordner");
    expect(all.demo?.available).toBe(false);
  });

  test("upstream commits to the plugin folder: version, count, available; others don't count", async () => {
    writeFileSync(join(author, "plugins", "upd", "hollr-plugin.json"), manifest("1.1.0"));
    sh(author, "commit", "--quiet", "-am", "bump");
    writeFileSync(join(author, "README"), "b\n");
    sh(author, "commit", "--quiet", "-am", "elsewhere");
    sh(author, "push", "--quiet");
    expect((await pluginUpdates()).upd).toMatchObject({
      version: "1.0.0",
      latest: "1.1.0",
      behind: 1,
      available: true,
      blocked: null,
    });
    // the gate answers the same
    expect(await gateRun('{"op":"updates"}')).toMatchObject({ updates: { upd: { latest: "1.1.0", available: true } } });
  });

  test("local changes in the plugin folder block it", async () => {
    writeFileSync(join(here, "plugins", "upd", "server.ts"), `${SERVER}\n// mine\n`);
    const u = (await pluginUpdates()).upd;
    expect(u?.available).toBe(false);
    expect(u?.blocked).toContain("lokale Änderungen");
    await expect(updatePlugin("upd")).rejects.toThrow("lokale Änderungen");
    sh(here, "checkout", "--quiet", "--", ".");
  });

  test("update fast-forwards the checkout and reports the new version", async () => {
    expect(await updatePlugin("upd")).toEqual({
      version: "1.1.0",
      latest: "1.1.0",
      behind: 0,
      available: false,
      blocked: null,
      source: "origin/main",
    });
    expect(listPlugins().find((p) => p.id === "upd")?.version).toBe("1.1.0");
    await expect(updatePlugin("upd")).rejects.toThrow("schon aktuell");
  });

  test("a diverged branch is not fast-forwarded", async () => {
    writeFileSync(join(author, "plugins", "upd", "hollr-plugin.json"), manifest("1.2.0"));
    sh(author, "commit", "--quiet", "-am", "theirs");
    sh(author, "push", "--quiet");
    writeFileSync(join(here, "README"), "mine\n");
    sh(here, "commit", "--quiet", "-am", "mine");
    const u = (await pluginUpdates()).upd;
    expect(u).toMatchObject({ behind: 1, available: false, blocked: "Branch weicht vom Upstream ab" });
  });
});
