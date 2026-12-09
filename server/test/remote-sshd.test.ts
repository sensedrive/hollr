// A real round trip over ssh against throwaway sshds as this user, each with its own host key, authorized_keys and
// state dirs: the target on [::1], and on 127.0.0.1 (same port) another machine with another host key. Link with a
// one-time pairing link (`hollr gate pairlink` of the target), run tools there through one shared connection, meet the
// other host key, revoke. Skipped where no sshd can be started as this user; it never touches the machine's own sshd
// or any other machine.
import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { machines } from "../src/machines";
import { gateCall, runTool } from "../src/mcp";
import { GateError, TOOLS } from "../src/mcptools";
import { fingerprintOfLine, newBootstrapKey, parsePayloadUrl, payloadUrl } from "../src/pairing";
import {
  closeConnections,
  controlPath,
  type LocalGate,
  linkMachine,
  listMachines,
  loadLinks,
  remoteTarget,
  shortId,
} from "../src/remote";

const CLI = join(import.meta.dir, "../src/cli.ts");
const IPV6 = "0:0:0:0:0:0:0:1";
const root = mkdtempSync(join(tmpdir(), "hollr-sshd-"));
const target = {
  state: join(root, "target-state"),
  home: join(root, "target-home"),
  keys: join(root, "authorized_keys"),
  hostKey: join(root, "hostkey"),
};

async function freePort(): Promise<number> {
  const server = createServer();
  const { promise, resolve } = Promise.withResolvers<number>();
  server.listen(0, "127.0.0.1", () => {
    const address = server.address();
    resolve(typeof address === "object" && address ? address.port : 0);
  });
  const port = await promise;
  server.close();
  return port;
}

const keygen = (file: string) =>
  Bun.spawnSync(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", file]).exitCode === 0;

/** One sshd on `listen`; resolves once it listens (undefined when it cannot run here). Its log is drained, so a
 *  closed pipe never stops it. */
async function sshd(
  name: string,
  listen: string,
  port: number,
  hostKey: string,
  keys: string,
  env: Record<string, string>,
) {
  const binary = ["/usr/sbin/sshd", "/usr/local/sbin/sshd"].find(existsSync);
  if (!binary) return undefined;
  const config = join(root, `${name}.config`);
  writeFileSync(
    config,
    [
      `Port ${port}`,
      `ListenAddress ${listen}`,
      `HostKey ${hostKey}`,
      `AuthorizedKeysFile ${join(root, "probe_keys")} ${keys}`,
      `PidFile ${join(root, `${name}.pid`)}`,
      "StrictModes no",
      "UsePAM no",
      "PasswordAuthentication no",
      "KbdInteractiveAuthentication no",
      `SetEnv ${Object.entries(env)
        .map(([k, v]) => `${k}=${v}`)
        .join(" ")}`,
      "",
    ].join("\n"),
  );
  const proc = Bun.spawn([binary, "-D", "-e", "-f", config], { stdout: "ignore", stderr: "pipe" });
  const reader = proc.stderr.getReader();
  const decoder = new TextDecoder();
  let said = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return undefined;
    said += decoder.decode(value, { stream: true });
    if (said.includes("Server listening")) break;
  }
  void (async () => {
    while (!(await reader.read()).done);
  })();
  return proc;
}

/** The target and the other machine, both letting this user in (a login with a probe key proves it). */
async function start() {
  if (!Bun.which("ssh") || !Bun.which("ssh-keygen") || !Bun.which("ssh-keyscan")) return undefined;
  for (const d of [target.state, target.home, join(root, "xdg")]) mkdirSync(d, { recursive: true });
  if (!keygen(target.hostKey) || !keygen(join(root, "otherkey")) || !keygen(join(root, "probe")))
    return undefined;
  writeFileSync(target.keys, "");
  writeFileSync(join(root, "probe_keys"), readFileSync(join(root, "probe.pub")));
  const port = await freePort();
  const env = {
    HOLLR_STATE_DIR: target.state,
    HOLLR_AUTHORIZED_KEYS: target.keys,
    HOLLR_HOST_KEY: `${target.hostKey}.pub`,
    HOLLR_GATE_PATH: "1",
    XDG_STATE_HOME: join(root, "xdg"),
    XDG_CONFIG_HOME: join(root, "xdg"),
    HOME: target.home,
  };
  const main = await sshd("target", IPV6, port, target.hostKey, target.keys, env);
  const other = await sshd(
    "other",
    "127.0.0.1",
    port,
    join(root, "otherkey"),
    join(root, "none"),
    env,
  );
  const login = Bun.spawnSync(
    [
      "ssh",
      "-F",
      "none",
      "-i",
      join(root, "probe"),
      "-o",
      "IdentitiesOnly=yes",
      "-o",
      "IdentityAgent=none",
      "-o",
      "BatchMode=yes",
      "-o",
      "StrictHostKeyChecking=no",
      "-o",
      "UserKnownHostsFile=/dev/null",
      "-o",
      "LogLevel=ERROR",
      "-p",
      String(port),
      IPV6,
      "true",
    ],
    { stdout: "ignore", stderr: "ignore" },
  );
  if (main && other && login.exitCode === 0) return { main, other, port, env };
  main?.kill();
  other?.kill();
  return undefined;
}

const up = await start();
const client = mkdtempSync(join(tmpdir(), "hollr-sshd-client-"));
afterAll(() => {
  up?.main.kill();
  up?.other.kill();
  rmSync(root, { recursive: true, force: true });
  rmSync(client, { recursive: true, force: true });
});

/** `hollr <args>` as the target machine runs it. */
async function targetHollr(args: string[], command?: string): Promise<string> {
  const proc = Bun.spawn([process.execPath, CLI, ...args], {
    env: { ...Bun.env, ...up?.env, ...(command ? { SSH_ORIGINAL_COMMAND: command } : {}) },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const out = await new Response(proc.stdout).text();
  await proc.exited;
  return out;
}

test.skipIf(!up)(
  "link as a peer, tools there over one shared connection, another host key at one address, revoked: linked no more",
  async () => {
    if (!up) return;
    const saved = Object.fromEntries(
      ["HOLLR_STATE_DIR", "HOLLR_HOST_KEY", "HOLLR_AUTHORIZED_KEYS"].map((k) => [k, Bun.env[k]]),
    );
    Bun.env.HOLLR_STATE_DIR = client;
    writeFileSync(join(client, "own.pub"), `${newBootstrapKey().publicLine}\n`);
    Bun.env.HOLLR_HOST_KEY = join(client, "own.pub");
    Bun.env.HOLLR_AUTHORIZED_KEYS = join(client, "authorized_keys");
    const cli = [process.execPath, CLI];
    const local: LocalGate = (command, body, opts) => gateCall(cli, command, body, opts);
    const def = TOOLS.find((t) => t.name === "list_jobs");
    if (!def) throw new Error("no list_jobs");
    const run = () =>
      runTool(def, def.input.parse({ machine: "sandbox" }), {
        cli,
        via: "cli",
        signal: new AbortController().signal,
      });
    try {
      const fp = fingerprintOfLine(readFileSync(`${target.hostKey}.pub`, "utf8"));
      machines({
        op: "merge",
        machines: [
          { fp, label: "sandbox", addresses: [], port: up.port, user: "nobody", updatedAt: 1 },
        ],
      });
      // the target's one-time link, pointed at both: 127.0.0.1 answers with another host key
      const { url } = JSON.parse(await targetHollr(["gate"], "pairlink")) as { url: string };
      const payload = parsePayloadUrl(url);
      expect(payload.fp).toBe(fp);
      const link = payloadUrl({ ...payload, a: ["127.0.0.1", IPV6], p: up.port });

      const linked = await linkMachine({ machine: "sandbox", link }, { gate: local });
      expect(linked).toMatchObject({ linked: true, machine: "sandbox", address: IPV6 });
      // the target keeps this hollr's key as a peer: `hollr gate --peer`, no forwarding
      const line = readFileSync(target.keys, "utf8")
        .split("\n")
        .find((l) => l.includes(`hollr-device:${linked.device}`));
      expect(line).toContain(`hollr auf ${hostname()}`.slice(0, 40));
      expect(line).toMatch(/^restrict,command="[^"]* gate --peer" ssh-ed25519 /);
      expect(readFileSync(target.keys, "utf8")).not.toContain("hollr-pairing:");
      expect(await targetHollr(["devices"])).toContain("nur Werkzeuge");

      expect(await run()).toMatchObject({ jobs: [] });
      // one shared connection to the target, kept for the next calls
      const alias = `hollr-${shortId(fp)}`;
      expect(existsSync(controlPath(alias, payload.u, IPV6, up.port) ?? "")).toBe(true);
      const remote = await remoteTarget("sandbox", { gate: local, mayLink: false });
      expect(await remote?.gate("pairlink").catch((e: GateError) => e.code)).toBe("peer_refused");

      const { machines: rows } = await listMachines({ probe: true, gate: local });
      expect(rows.find((r) => r.name === "sandbox")).toMatchObject({
        linked: true,
        online: true,
        version: (await targetHollr(["version"])).trim(),
      });

      // no address remembered: 127.0.0.1 (another host key) is passed over, [::1] answers
      const [rec] = loadLinks();
      if (!rec) throw new Error("no link");
      const links = join(client, "remote", "links.json");
      closeConnections(rec);
      writeFileSync(links, JSON.stringify({ links: [{ ...rec, address: undefined }] }));
      expect(await run()).toMatchObject({ jobs: [] });
      // only the other machine left to answer: the host key changed, the call stays off
      closeConnections(rec);
      writeFileSync(
        links,
        JSON.stringify({ links: [{ ...rec, addresses: ["127.0.0.1"], address: undefined }] }),
      );
      expect(await run().catch((e: GateError) => e.code)).toBe("host_key_changed");
      writeFileSync(links, JSON.stringify({ links: [rec] }));

      await targetHollr(["revoke", String(linked.device)]);
      // a shared connection outlives a revocation by up to a minute after its last use
      closeConnections(rec);
      const err = await run().catch((e: unknown) => e);
      expect(err).toBeInstanceOf(GateError);
      expect(err).toMatchObject({ code: "not_linked" });
      expect(loadLinks()).toEqual([]);
    } finally {
      for (const [k, v] of Object.entries(saved))
        if (v === undefined) delete Bun.env[k];
        else Bun.env[k] = v;
    }
  },
  60_000,
);
