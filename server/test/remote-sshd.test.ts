// A real round trip over ssh against a throwaway sshd on 127.0.0.1 with its own host key, authorized_keys and state
// dirs: link with a one-time pairing link (`hollr gate pairlink` of the target), run a tool there, revoke. Skipped
// where no sshd can be started as this user (it never touches the machine's own sshd or any other machine).
import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { machines } from "../src/machines";
import { runTool } from "../src/mcp";
import { GateError, TOOLS } from "../src/mcptools";
import { fingerprintOfLine, newBootstrapKey, parsePayloadUrl, payloadUrl } from "../src/pairing";
import { linkMachine, listMachines, loadLinks } from "../src/remote";

const CLI = join(import.meta.dir, "../src/cli.ts");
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

/** sshd as this user on a free port; undefined when that cannot work here (no sshd, or no login with a test key). */
async function startSshd() {
  const sshd = ["/usr/sbin/sshd", "/usr/local/sbin/sshd"].find(existsSync);
  if (!sshd || !Bun.which("ssh") || !Bun.which("ssh-keygen") || !Bun.which("ssh-keyscan"))
    return undefined;
  for (const d of [target.state, target.home, join(root, "xdg")]) mkdirSync(d, { recursive: true });
  const keygen = (file: string) =>
    Bun.spawnSync(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", file]).exitCode === 0;
  if (!keygen(target.hostKey) || !keygen(join(root, "probe"))) return undefined;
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
  writeFileSync(
    join(root, "sshd_config"),
    [
      `Port ${port}`,
      "ListenAddress 127.0.0.1",
      `HostKey ${target.hostKey}`,
      `AuthorizedKeysFile ${join(root, "probe_keys")} ${target.keys}`,
      `PidFile ${join(root, "sshd.pid")}`,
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
  const proc = Bun.spawn([sshd, "-D", "-e", "-f", join(root, "sshd_config")], {
    stdout: "ignore",
    stderr: "pipe",
  });
  // up: sshd says so on stderr (or ends, when it cannot run as this user); the rest of its log is drained, so a
  // closed pipe never stops it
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
  // and lets this user in: a login with the probe key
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
      "127.0.0.1",
      "true",
    ],
    { stdout: "ignore", stderr: "ignore" },
  );
  if (login.exitCode === 0) return { proc, port, env };
  proc.kill();
  return undefined;
}

const sshd = await startSshd();
afterAll(() => {
  sshd?.proc.kill();
  rmSync(root, { recursive: true, force: true });
});

/** `hollr <args>` as the target machine runs it. */
async function targetHollr(args: string[], command?: string): Promise<string> {
  const proc = Bun.spawn([process.execPath, CLI, ...args], {
    env: {
      ...Bun.env,
      ...sshd?.env,
      ...(command ? { SSH_ORIGINAL_COMMAND: command } : {}),
    },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const out = await new Response(proc.stdout).text();
  await proc.exited;
  return out;
}

const saved: Record<string, string | undefined> = {};
let client: string;
beforeEach(() => {
  client = mkdtempSync(join(tmpdir(), "hollr-sshd-client-"));
  for (const k of ["HOLLR_STATE_DIR", "HOLLR_HOST_KEY"]) saved[k] = Bun.env[k];
  Bun.env.HOLLR_STATE_DIR = client;
  writeFileSync(join(client, "own.pub"), `${newBootstrapKey().publicLine}\n`);
  Bun.env.HOLLR_HOST_KEY = join(client, "own.pub");
});
afterEach(() => {
  for (const [k, v] of Object.entries(saved))
    if (v === undefined) delete Bun.env[k];
    else Bun.env[k] = v;
  rmSync(client, { recursive: true, force: true });
});

test.skipIf(!sshd)(
  "link with a pairing link, run a tool there, revoked there: linked no more",
  async () => {
    if (!sshd) return;
    const fp = fingerprintOfLine(readFileSync(`${target.hostKey}.pub`, "utf8"));
    machines({
      op: "merge",
      machines: [
        {
          fp,
          label: "sandbox",
          addresses: ["127.0.0.1"],
          port: sshd.port,
          user: "nobody",
          updatedAt: 1,
        },
      ],
    });
    // the target's one-time link, pointed at the throwaway sshd
    const { url } = JSON.parse(await targetHollr(["gate"], "pairlink")) as { url: string };
    const payload = parsePayloadUrl(url);
    expect(payload.fp).toBe(fp);
    const link = payloadUrl({ ...payload, a: ["127.0.0.1"], p: sshd.port });

    const linked = await linkMachine({ machine: "sandbox", link });
    expect(linked).toMatchObject({ linked: true, machine: "sandbox", address: "127.0.0.1" });
    // the target keeps this hollr's key as a device that only runs `hollr gate`
    const line = readFileSync(target.keys, "utf8")
      .split("\n")
      .find((l) => l.includes(`hollr-device:${linked.device}`));
    expect(line).toContain(`hollr auf ${hostname()}`.slice(0, 40));
    expect(line).toContain(' gate"');
    expect(line).toContain(
      readFileSync(join(client, "remote", "id_ed25519.pub"), "utf8").split(" ")[1],
    );
    expect(line?.startsWith("restrict,")).toBe(true);
    // the one-time key is gone there
    expect(readFileSync(target.keys, "utf8")).not.toContain("hollr-pairing:");

    const def = TOOLS.find((t) => t.name === "list_jobs");
    if (!def) throw new Error("no list_jobs");
    const run = () =>
      runTool(def, def.input.parse({ machine: "sandbox" }), {
        cli: ["/bin/false"],
        via: "cli",
        signal: new AbortController().signal,
      });
    expect(await run()).toMatchObject({ jobs: [] });

    const { machines: rows } = await listMachines({ probe: true, localHello: async () => ({}) });
    const version = (await targetHollr(["version"])).trim();
    expect(rows.find((r) => r.name === "sandbox")).toMatchObject({
      linked: true,
      online: true,
      version,
    });

    await targetHollr(["revoke", String(linked.device)]);
    const err = await run().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GateError);
    expect(err).toMatchObject({ code: "not_linked" });
    expect(loadLinks()).toEqual([]);
  },
  30_000,
);
