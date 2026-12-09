import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { loadMachines, type Machine, machines } from "../src/machines";
import { gateCall, runTool, toolErrorText } from "../src/mcp";
import { GateError, peerRefuses, TOOLS } from "../src/mcptools";
import {
  enroll,
  fingerprintOfLine,
  listDevices,
  newBootstrapKey,
  payloadUrl,
  addBootstrap,
} from "../src/pairing";
import {
  addressOrder,
  controlPath,
  enrollLink,
  type KnownMachine,
  type LocalGate,
  linkMachine,
  listMachines,
  loadLinks,
  machinesView,
  openSshPrivateKey,
  ownKey,
  resolveMachine,
  shortId,
  sshArgv,
  sshFailure,
} from "../src/remote";

const CLI = join(import.meta.dir, "../src/cli.ts");

/** The GateError a call fails with (a call that succeeds, or fails otherwise, fails the test). */
const failure = (p: Promise<unknown>): Promise<GateError> =>
  p.then(
    () => {
      throw new Error("did not fail");
    },
    (err: unknown) => {
      if (!(err instanceof GateError)) throw err;
      return err;
    },
  );

const known = (label: string, fp: string, extra: Partial<KnownMachine> = {}): KnownMachine => ({
  fp,
  label,
  addresses: [],
  port: 22,
  user: "martin",
  self: false,
  ...extra,
});

describe("which machine a name means", () => {
  const self = known("MacBook-Pro16", "SHA256:Vrd5Sp+vfjtBjNkUE43hZ5e6YuIaoe/cAkHAvY7Idb4", {
    self: true,
    addresses: ["macbook-pro-von-martin.tail2ee974.ts.net", "100.101.127.82"],
  });
  const mbp14 = known("MacBook-Pro14", "SHA256:lQOAAdViI/l7a858+bon7Rv+H1luCjdH62nZ/lmR3EI", {
    addresses: ["Martins-MacBook-Pro.local", "192.168.1.245"],
  });
  const buzz = known("buzz", "SHA256:hE05LOlVrKerZYZxM8+2rX9uLxKcm4JXtsUHOsauPLM", {
    addresses: ["100.81.4.59", "buzz.tail2ee974.ts.net"],
  });
  const list = [self, mbp14, buzz];

  test("name, host name, address or short id – exactly or a unique prefix, any case", () => {
    expect(resolveMachine("buzz", list)).toBe(buzz);
    expect(resolveMachine("BUZZ", list)).toBe(buzz);
    expect(resolveMachine("bu", list)).toBe(buzz);
    expect(resolveMachine("100.81.4.59", list)).toBe(buzz);
    expect(resolveMachine(shortId(buzz.fp), list)).toBe(buzz);
    expect(resolveMachine("martins-macbook-pro", list)).toBe(mbp14);
    expect(resolveMachine("macbook-pro-von-martin", list)).toBe(self);
    // an exact name wins over a longer name it is the prefix of
    expect(resolveMachine("buzz", [...list, known("buzz2", "SHA256:other")])).toBe(buzz);
  });

  test("ambiguous or unknown: an error naming the candidates", () => {
    const ambiguous = (() => {
      try {
        resolveMachine("macbook", list);
      } catch (err) {
        return err;
      }
    })();
    expect(ambiguous).toBeInstanceOf(GateError);
    expect(ambiguous).toMatchObject({ code: "ambiguous_machine" });
    expect(String(ambiguous)).toContain(`MacBook-Pro16 (${shortId(self.fp)})`);
    expect(String(ambiguous)).toContain("MacBook-Pro14");
    expect(() => resolveMachine("workr", list)).toThrow("bekannt: MacBook-Pro16");
  });

  test("the short id is stable, 8 hex digits", () => {
    expect(shortId("SHA256:hE05LOlVrKerZYZxM8+2rX9uLxKcm4JXtsUHOsauPLM")).toBe("844d392c");
  });
});

describe("ssh", () => {
  const base = {
    key: "/s/remote/id_ed25519",
    knownHosts: "/s/remote/known_hosts",
    alias: "hollr-844d392c",
    user: "martin",
    address: "100.81.4.59",
    port: 22,
    connectTimeoutS: 8,
    command: "screen w1:p2 40",
  };
  const options = (argv: string[]) => argv.flatMap((a, i) => (argv[i - 1] === "-o" ? [a] : []));

  test("only this hollr's key, host key checked against the pinned one, the command as one last word", () => {
    const argv = sshArgv(base);
    expect(argv[0]).toBe("ssh");
    expect(argv.at(-1)).toBe("screen w1:p2 40");
    expect(argv.at(-2)).toBe("100.81.4.59");
    for (const o of [
      "StrictHostKeyChecking=yes",
      "UserKnownHostsFile=/s/remote/known_hosts",
      "GlobalKnownHostsFile=/dev/null",
      "HostKeyAlias=hollr-844d392c",
      "IdentitiesOnly=yes",
      "IdentityAgent=none",
      "BatchMode=yes",
      // without a place for a shared connection: none
      "ControlMaster=no",
    ])
      expect(options(argv)).toContain(o);
    expect(argv.join(" ")).not.toMatch(/accept-new|StrictHostKeyChecking=no/);
    expect(argv.slice(argv.indexOf("-i"), argv.indexOf("-i") + 2)).toEqual(["-i", base.key]);
    expect(argv.slice(argv.indexOf("-l"), argv.indexOf("-l") + 2)).toEqual(["-l", "martin"]);
    // no config file of the user's (ProxyCommand, other identities)
    expect(argv.slice(1, 3)).toEqual(["-F", "none"]);
    // one connection per machine address, kept a minute after its last use
    expect(options(sshArgv({ ...base, controlPath: "/s/cm/0123" }))).toEqual(
      expect.arrayContaining([
        "ControlMaster=auto",
        "ControlPersist=60",
        "ControlPath=/s/cm/0123",
        "IdentitiesOnly=yes",
        "IdentityAgent=none",
      ]),
    );
  });

  test("nothing a shell or ssh would read as more than a value gets through", () => {
    for (const command of [
      "screen w1:p2; rm -rf ~",
      "tree $(id)",
      "tree `id`",
      "-oProxyCommand=x",
      "tree\nid",
    ])
      expect(() => sshArgv({ ...base, command })).toThrow(GateError);
    for (const address of ["-oProxyCommand=touch /tmp/x", "host name", "a;b"])
      expect(() => sshArgv({ ...base, address })).toThrow(GateError);
    for (const user of ["-l", "a b", "$(id)"])
      expect(() => sshArgv({ ...base, user })).toThrow(GateError);
  });

  test("Tailscale first, the address that answered last before all", () => {
    const addrs = ["192.168.1.9", "buzz.local", "100.81.4.59", "buzz.tail1.ts.net", "-evil"];
    expect(addressOrder(addrs)).toEqual([
      "100.81.4.59",
      "buzz.tail1.ts.net",
      "192.168.1.9",
      "buzz.local",
    ]);
    expect(addressOrder(addrs, "192.168.1.9")[0]).toBe("192.168.1.9");
  });

  test("another address only when ssh never got a session there", () => {
    for (const stderr of [
      "ssh: connect to host 100.64.0.9 port 22: Operation timed out",
      "ssh: Could not resolve hostname buzz.local: nodename nor servname provided",
      "ssh: connect to host 192.0.2.9 port 22: Connection refused",
      "Connection timed out during banner exchange",
      "kex_exchange_identification: Connection closed by remote host",
      "ssh: connect to host 10.0.0.2 port 22: No route to host",
    ])
      expect(sshFailure(stderr)).toBe("no_session");
    // after the login: the command may have run
    for (const stderr of [
      "Connection to 100.64.0.9 closed by remote host.",
      "client_loop: send disconnect: Broken pipe",
    ])
      expect(sshFailure(stderr)).toBe("other");
    expect(sshFailure("Host key verification failed.")).toBe("host_key");
    expect(sshFailure("martin@buzz: Permission denied (publickey).")).toBe("denied");
  });

  test.skipIf(!Bun.which("ssh-keygen"))("a pairing seed becomes a key file ssh accepts", () => {
    const dir = mkdtempSync(join(tmpdir(), "hollr-key-"));
    try {
      const { seed, publicLine } = newBootstrapKey();
      const file = join(dir, "key");
      writeFileSync(file, openSshPrivateKey(seed, "hollr-link"), { mode: 0o600 });
      const r = Bun.spawnSync(["ssh-keygen", "-y", "-f", file], { stderr: "pipe" });
      expect(r.stderr.toString()).toBe("");
      expect(r.stdout.toString().trim().split(" ").slice(0, 2).join(" ")).toBe(publicLine);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("a peer key (another machine's hollr): tools only", () => {
  test("refused: what no tool sends – app-only commands and ops, the device sync", () => {
    for (const command of ["shell", "term", "attach", "pairlink", "events", "live"] as const)
      expect(peerRefuses(command)).toBe(true);
    for (const op of ["merge", "invite", "take", "request", "withdraw"])
      expect(peerRefuses("machines", { op })).toBe(true);
    for (const op of ["set", "delete"]) expect(peerRefuses("secrets", { op })).toBe(true);
    for (const op of ["setup", "export", "register", "activity", "unregister"])
      expect(peerRefuses("push", { op })).toBe(true);
    expect(peerRefuses("plugins", { op: "open", id: "x" })).toBe(true);
    expect(peerRefuses("file", { path: "/x", offset: 0 })).toBe(true);
  });

  test("allowed: what tools send", () => {
    expect(peerRefuses("hello")).toBe(false);
    expect(peerRefuses("tree")).toBe(false);
    expect(peerRefuses("machines", { op: "get" })).toBe(false);
    expect(peerRefuses("plugins", { op: "list" })).toBe(false);
    expect(peerRefuses("file", { path: "/x" })).toBe(false);
    expect(peerRefuses("push", { op: "test" })).toBe(false);
  });

  test("hollr gate --peer refuses it, the plain gate does not; enrolled as a peer it runs gate --peer", async () => {
    const dir = mkdtempSync(join(tmpdir(), "hollr-peer-"));
    const env = {
      ...Bun.env,
      HOLLR_STATE_DIR: dir,
      HOLLR_AUTHORIZED_KEYS: join(dir, "authorized_keys"),
      HOLLR_GATE_PATH: "1",
      HOME: dir,
    };
    const gate = async (args: string[], command: string, body?: unknown) => {
      const proc = Bun.spawn([process.execPath, CLI, "gate", ...args], {
        env: { ...env, SSH_ORIGINAL_COMMAND: command },
        stdin: body === undefined ? "ignore" : new Blob([`${JSON.stringify(body)}\n`]),
        stdout: "pipe",
      });
      return JSON.parse((await new Response(proc.stdout).text()).split("\n")[0] ?? "{}");
    };
    try {
      expect(await gate(["--peer"], "pairlink")).toEqual({ error: "peer_refused" });
      expect(await gate(["--peer"], "machines", { op: "merge", machines: [] })).toEqual({
        error: "peer_refused",
      });
      // the body read for the check still reaches the command
      expect(await gate(["--peer"], "machines", { op: "get" })).toMatchObject({ machines: [] });
      expect(await gate([], "machines", { op: "request", fp: "X", install: "app" })).toMatchObject({
        requests: [{ fp: "X", install: "app" }],
      });

      const saved = Bun.env.HOLLR_AUTHORIZED_KEYS;
      Bun.env.HOLLR_AUTHORIZED_KEYS = env.HOLLR_AUTHORIZED_KEYS;
      try {
        const { publicLine } = newBootstrapKey();
        const { id } = addBootstrap(newBootstrapKey().publicLine);
        const device = enroll(id, publicLine, "hollr auf buzz", "peer");
        const line = readFileSync(env.HOLLR_AUTHORIZED_KEYS, "utf8").trim();
        expect(line).toMatch(/^restrict,command="[^"]* gate --peer" ssh-ed25519 /);
        expect(line).not.toContain("port-forwarding");
        expect(listDevices()).toMatchObject([{ id: device.id, kind: "peer" }]);
      } finally {
        if (saved === undefined) delete Bun.env.HOLLR_AUTHORIZED_KEYS;
        else Bun.env.HOLLR_AUTHORIZED_KEYS = saved;
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 15_000);
});

/**
 * A machine list with this machine, buzz and workr in a temp state dir; this machine's gate is the real one for the
 * device list (`gate machines`) and an echo for the rest; fake `ssh` / `ssh-keyscan` first on the PATH: they log each
 * call and answer from fake.json – `ssh` by "<address> <command>", "<address> *", "<command>" or "*", `ssh-keyscan`
 * by address or "*".
 */
describe("other machines", () => {
  let dir: string;
  let state: string;
  let local: LocalGate;
  let cli: string[];
  const saved: Record<string, string | undefined> = {};
  const own = newBootstrapKey().publicLine;
  const ownFp = fingerprintOfLine(own);
  const buzzKey = newBootstrapKey().publicLine;
  const buzzFp = fingerprintOfLine(buzzKey);
  const install = `hollr-server:${ownFp}`;
  const entry = (label: string, fp: string, extra: Partial<Machine> = {}): Machine => ({
    fp,
    label,
    addresses: [],
    port: 22,
    user: "martin",
    updatedAt: 1,
    ...extra,
  });

  type Reply = { stdout?: string; stderr?: string; code?: number };
  const fake = (o: { ssh?: Record<string, Reply>; keyscan?: Record<string, string> }) =>
    writeFileSync(
      join(dir, "fake.json"),
      JSON.stringify({ log: join(dir, "calls.jsonl"), ssh: {}, keyscan: {}, ...o }),
    );
  type Call = { mode: string; argv: string[]; stdin: string; key: string };
  const calls = (): Call[] => {
    try {
      return readFileSync(join(dir, "calls.jsonl"), "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l));
    } catch {
      return [];
    }
  };
  const sshCalls = () => calls().filter((c) => c.mode === "ssh");
  const json = (v: unknown): Reply => ({ stdout: JSON.stringify(v) });
  const linksFile = () => join(state, "remote", "links.json");

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "hollr-remote-"));
    state = join(dir, "state");
    const bin = join(dir, "bin");
    mkdirSync(bin);
    writeFileSync(
      join(dir, "fake.ts"),
      `import { appendFileSync, readFileSync } from "node:fs";
const [mode = "", ...argv] = Bun.argv.slice(2);
const cfg = JSON.parse(readFileSync(Bun.env.FAKE_SSH ?? "", "utf8"));
const stdin = mode === "ssh" ? await Bun.stdin.text() : "";
const i = argv.indexOf("-i");
const key = i >= 0 ? readFileSync(argv[i + 1] ?? "", "utf8") : "";
appendFileSync(cfg.log, JSON.stringify({ mode, argv, stdin, key }) + "\\n");
if (mode === "keyscan") {
  const addr = argv.at(-1) ?? "";
  const line = cfg.keyscan[addr] ?? cfg.keyscan["*"];
  if (line) console.log(addr + " " + line);
  process.exit(0);
}
const address = argv.at(-2) ?? "";
const command = (argv.at(-1) ?? "").split(" ")[0];
const r = cfg.ssh[address + " " + command] ?? cfg.ssh[address + " *"] ?? cfg.ssh[command] ?? cfg.ssh["*"] ?? { code: 255, stderr: "ssh: connect to host " + address + " port 22: Connection refused" };
if (r.stderr) process.stderr.write(r.stderr + "\\n");
if (r.stdout) process.stdout.write(r.stdout + "\\n");
process.exit(r.code ?? 0);
`,
    );
    for (const [name, mode] of [
      ["ssh", "ssh"],
      ["ssh-keyscan", "keyscan"],
    ] as const)
      writeFileSync(
        join(bin, name),
        `#!/bin/sh\nexec "${process.execPath}" "${join(dir, "fake.ts")}" ${mode} "$@"\n`,
        { mode: 0o755 },
      );
    // this machine's gate: the real one for the device list, an echo for everything else
    writeFileSync(
      join(dir, "gate.sh"),
      `#!/bin/sh
case "$SSH_ORIGINAL_COMMAND" in
  machines) exec "${process.execPath}" "${CLI}" gate ;;
  hello) echo '{"hollr":"0.70.0","host":"here"}' ;;
  *) echo "{\\"local\\":\\"$SSH_ORIGINAL_COMMAND\\"}" ;;
esac
`,
    );
    cli = ["/bin/sh", join(dir, "gate.sh")];
    local = (command, body, opts) => gateCall(cli, command, body, opts);
    writeFileSync(join(dir, "own.pub"), `${own} root@here\n`);
    for (const k of [
      "HOLLR_STATE_DIR",
      "HOLLR_HOST_KEY",
      "HOLLR_AUTHORIZED_KEYS",
      "PATH",
      "FAKE_SSH",
    ])
      saved[k] = Bun.env[k];
    Bun.env.HOLLR_STATE_DIR = state;
    Bun.env.HOLLR_HOST_KEY = join(dir, "own.pub");
    Bun.env.HOLLR_AUTHORIZED_KEYS = join(dir, "authorized_keys");
    Bun.env.PATH = `${bin}:${saved.PATH ?? "/usr/bin:/bin"}`;
    Bun.env.FAKE_SSH = join(dir, "fake.json");
    // never the real ssh: these tests must not reach any machine
    expect(Bun.which("ssh", { PATH: Bun.env.PATH })).toBe(join(bin, "ssh"));
    expect(Bun.which("ssh-keyscan", { PATH: Bun.env.PATH })).toBe(join(bin, "ssh-keyscan"));
    fake({});
    machines({
      op: "merge",
      machines: [
        entry("MacBook-Pro16", ownFp, { addresses: ["100.101.127.82"] }),
        entry("buzz", buzzFp, { addresses: ["192.0.2.9", "100.64.0.9"] }),
        entry("workr", "SHA256:hE05LOlVrKerZYZxM8+2rX9uLxKcm4JXtsUHOsauPLM", {
          addresses: ["127.0.0.1"],
          port: 1,
          user: "ubuntu",
        }),
        entry("old", "SHA256:gone", { removed: true }),
      ],
    });
  });
  afterEach(() => {
    for (const [k, v] of Object.entries(saved))
      if (v === undefined) delete Bun.env[k];
      else Bun.env[k] = v;
    rmSync(dir, { recursive: true, force: true });
  });

  const pairLink = (extra: Record<string, unknown> = {}) =>
    payloadUrl({
      v: 1,
      a: ["192.0.2.9", "100.64.0.9"],
      p: 22,
      u: "martin",
      fp: buzzFp,
      s: newBootstrapKey().seed.toString("base64url"),
      e: Math.floor(Date.now() / 1000) + 600,
      l: "buzz",
      ...extra,
    });
  const enrolls = (device = "ab12cd34", host = "buzz") => ({
    keyscan: { "*": buzzKey },
    ssh: {
      enroll: json({ ok: true, device, name: "hollr auf x", user: "martin" }),
      hello: json({ hollr: "0.71.0", host }),
    },
  });
  const linkBuzz = () => {
    mkdirSync(join(state, "remote"), { recursive: true });
    writeFileSync(
      linksFile(),
      JSON.stringify({
        links: [
          {
            fp: buzzFp,
            label: "buzz",
            device: "ab12cd34",
            user: "martin",
            port: 22,
            addresses: ["192.0.2.9", "100.64.0.9"],
            linkedAt: 1,
          },
        ],
      }),
    );
  };
  const run = async (name: string, args: Record<string, unknown>, readOnly = false) => {
    const def = TOOLS.find((t) => t.name === name);
    if (!def) throw new Error(`no tool ${name}`);
    return runTool(def, def.input.parse(args), {
      cli,
      via: "cli",
      signal: new AbortController().signal,
      readOnly,
    });
  };
  const view = () => machinesView(local);

  test("without a link: the apps are asked; their invite is taken, enrolled as a peer, nothing left waiting", async () => {
    const asked = await linkMachine({ machine: "buzz" }, { gate: local });
    expect(asked).toMatchObject({ linked: false, requested: true, machine: "buzz" });
    expect(String(asked.next)).toContain("hollr pair --link");
    expect(loadMachines().requests).toMatchObject([
      { fp: buzzFp, install, name: `hollr auf ${hostname()}`.slice(0, 60) },
    ]);
    const before = await listMachines({ probe: false, gate: local });
    expect(before.machines.find((m) => m.name === "buzz")).toMatchObject({
      linked: false,
      requested: true,
    });

    // an app paired with buzz answers the request; listing it leaves it where it is
    machines({ op: "invite", fp: buzzFp, install, url: pairLink() });
    const invited = await listMachines({ probe: false, gate: local });
    expect(invited.machines.find((m) => m.name === "buzz")).toMatchObject({ invited: true });
    expect(loadMachines().invites).toHaveLength(1);

    fake(enrolls());
    const linked = await linkMachine({ machine: "buzz" }, { gate: local });
    expect(linked).toMatchObject({
      linked: true,
      machine: "buzz",
      device: "ab12cd34",
      address: "100.64.0.9",
      revoke: "auf buzz: hollr revoke ab12cd34",
    });
    const [enrollCall] = sshCalls();
    expect(enrollCall?.argv.at(-1)).toBe("enroll");
    // the link's one-time key, as a key file ssh reads – gone right after; its connection never shared
    expect(enrollCall?.key.startsWith("-----BEGIN OPENSSH PRIVATE KEY-----")).toBe(true);
    expect(enrollCall?.argv).toContain("ControlPath=none");
    expect(readdirSync(join(state, "remote")).filter((f) => f.startsWith("boot-"))).toEqual([]);
    // this hollr's own public key, as a peer
    expect(JSON.parse(enrollCall?.stdin ?? "{}")).toEqual({
      pub: ownKey().publicLine,
      name: `hollr auf ${hostname()}`,
      kind: "peer",
    });
    expect(statSync(join(state, "remote")).mode & 0o777).toBe(0o700);
    expect(statSync(join(state, "remote", "id_ed25519")).mode & 0o777).toBe(0o600);
    expect(readFileSync(join(state, "remote", "known_hosts"), "utf8")).toBe(
      `hollr-${shortId(buzzFp)} ${buzzKey}\n`,
    );
    expect(loadLinks()).toMatchObject([{ fp: buzzFp, device: "ab12cd34", host: "buzz" }]);
    expect(loadMachines()).toMatchObject({ requests: [], invites: [] });
    expect(await linkMachine({ machine: "buzz" }, { gate: local })).toMatchObject({
      linked: true,
      already: true,
    });
  });

  test("a link from hollr pair --link: linked at once, the open request goes; a later invite is dropped, never enrolled twice", async () => {
    await linkMachine({ machine: "buzz" }, { gate: local });
    fake(enrolls());
    expect(await linkMachine({ machine: "buzz", link: pairLink() }, { gate: local })).toMatchObject(
      { linked: true },
    );
    expect(loadMachines().requests).toEqual([]);

    // the apps answer the old request anyway
    machines({ op: "invite", fp: buzzFp, install, url: pairLink() });
    await linkMachine({ machine: "workr" }, { gate: local });
    expect(sshCalls().filter((c) => c.argv.at(-1) === "enroll")).toHaveLength(1);
    expect(loadMachines().invites).toEqual([]);
    expect(loadMachines().requests.map((r) => r.fp)).toEqual([
      "SHA256:hE05LOlVrKerZYZxM8+2rX9uLxKcm4JXtsUHOsauPLM",
    ]);
  });

  test("a request an older hollr left after linking goes with the next link_machine", async () => {
    linkBuzz();
    machines({ op: "request", fp: buzzFp, install, name: "hollr auf x" });
    expect(await linkMachine({ machine: "buzz" }, { gate: local })).toMatchObject({
      already: true,
    });
    expect(loadMachines().requests).toEqual([]);
  });

  test("a host key other than the pairing's: never connects", async () => {
    fake({
      keyscan: { "*": newBootstrapKey().publicLine },
      ssh: { "*": json({ ok: true, device: "x" }) },
    });
    const err = await failure(enrollLink(pairLink(), { view: await view() }));
    expect(err.message).toContain("anderer Host-Key");
    expect(sshCalls()).toEqual([]);
    expect(loadLinks()).toEqual([]);
    // a link of another machine than the one named
    expect(
      (await failure(linkMachine({ machine: "workr", link: pairLink() }, { gate: local }))).code,
    ).toBe("wrong_machine");
    expect((await failure(enrollLink(pairLink({ e: 1 }), { view: await view() }))).code).toBe(
      "link_expired",
    );
  });

  test("a new link of a machine with a new host key replaces the old link, its pin and stays the same machine", async () => {
    fake(enrolls("old00001"));
    await linkMachine({ machine: "buzz", link: pairLink() }, { gate: local });
    const newKey = newBootstrapKey().publicLine;
    const newFp = fingerprintOfLine(newKey);
    fake({ ...enrolls("new00002"), keyscan: { "*": newKey } });
    // the remedy the host_key_changed message names: just the link
    await linkMachine({ link: pairLink({ fp: newFp }) }, { gate: local });
    expect(loadLinks()).toMatchObject([{ fp: newFp, replaces: buzzFp, device: "new00002" }]);
    expect(readFileSync(join(state, "remote", "known_hosts"), "utf8")).toBe(
      `hollr-${shortId(newFp)} ${newKey}\n`,
    );
    const { machines: rows } = await listMachines({ probe: false, gate: local });
    expect(rows.filter((r) => r.name === "buzz")).toMatchObject([{ linked: true }]);
    fake({ ssh: { tree: json({ workspaces: [] }) } });
    expect(await run("list_sessions", { machine: "buzz" })).toEqual({ workspaces: [] });
    expect(sshCalls().at(-1)?.argv).toContain(`HostKeyAlias=hollr-${shortId(newFp)}`);
  });

  test("list_machines: this machine first, removed ones left out, probed in parallel", async () => {
    linkBuzz();
    fake({ ssh: { hello: json({ hollr: "0.71.0", host: "buzz" }) } });
    const { machines: rows } = await listMachines({ probe: true, gate: local });
    expect(rows).toEqual([
      {
        name: "MacBook-Pro16",
        id: shortId(ownFp),
        self: true,
        linked: true,
        user: "martin",
        addresses: ["100.101.127.82"],
        online: true,
        version: "0.70.0",
      },
      {
        name: "buzz",
        id: shortId(buzzFp),
        self: false,
        linked: true,
        user: "martin",
        addresses: ["192.0.2.9", "100.64.0.9"],
        online: true,
        version: "0.71.0",
        host: "buzz",
      },
      {
        name: "workr",
        id: "844d392c",
        self: false,
        linked: false,
        user: "ubuntu",
        addresses: ["127.0.0.1"],
        online: false,
        version: null,
      },
    ]);
  });

  test("a tool with machine runs there, without it (or naming this one) here", async () => {
    linkBuzz();
    fake({ ssh: { screen: json({ text: "on buzz" }), new: json({ pane: "w2:p1" }) } });
    expect(await run("read_screen", { pane: "w1:p2", machine: "buzz" })).toEqual({
      text: "on buzz",
    });
    expect(sshCalls()[0]?.argv.at(-1)).toBe("screen w1:p2 40");
    // the tool's body goes over as it is – without `machine`
    await run("start_session", { kind: "shell", machine: "BUZ" });
    expect(JSON.parse(sshCalls()[1]?.stdin ?? "{}")).toEqual({ kind: "shell", focus: false });

    expect(await run("read_screen", { pane: "w1:p2" })).toEqual({ local: "screen w1:p2 40" });
    expect(await run("read_screen", { pane: "w1:p2", machine: "macbook-pro16" })).toEqual({
      local: "screen w1:p2 40",
    });
    expect(sshCalls()).toHaveLength(2);
    expect(
      toolErrorText(await failure(run("read_screen", { pane: "w1:p2", machine: "nope" }))),
    ).toContain("Kein Rechner „nope“");
  });

  test("reading never links: no request, no invite taken – the answer says how to link", async () => {
    let err = await failure(run("list_sessions", { machine: "buzz" }));
    expect(err.code).toBe("not_linked");
    expect(err.message).toContain("hollr link_machine --machine buzz");
    expect(loadMachines().requests).toEqual([]);

    machines({ op: "invite", fp: buzzFp, install, url: pairLink() });
    err = await failure(run("list_sessions", { machine: "buzz" }));
    expect(err.message).toContain("Eine Einladung liegt bereit");
    // a writing tool on a read-only server reads only, too
    err = await failure(run("start_session", { kind: "shell", machine: "buzz" }, true));
    expect(err.code).toBe("not_linked");
    expect(loadMachines().invites).toHaveLength(1);
    expect(sshCalls()).toEqual([]);
  });

  test("a writing call to a machine not linked yet: the apps are asked, the answer says what happens next", async () => {
    const err = await failure(run("start_session", { kind: "shell", machine: "buzz" }));
    expect(err.code).toBe("not_linked");
    expect(err.message).toContain("Eine App, die mit buzz gekoppelt ist");
    expect(loadMachines().requests.map((r) => r.fp)).toEqual([buzzFp]);
    expect(sshCalls()).toEqual([]);
  });

  test("an older hollr there: „zu alt“ with its version", async () => {
    linkBuzz();
    fake({ ssh: { jobs: json({ error: "not_allowed" }), hello: json({ hollr: "0.60.0" }) } });
    expect(toolErrorText(await failure(run("list_jobs", { machine: "buzz" })))).toBe(
      "hollr auf buzz ist zu alt (Version 0.60.0) für diesen Befehl – aktualisieren: hollr update_tool hollr --machine buzz",
    );
  });

  test("an address that never answered: the next one, kept for the run and written once", async () => {
    linkBuzz();
    fake({
      ssh: {
        "100.64.0.9 *": {
          code: 255,
          stderr: "ssh: connect to host 100.64.0.9 port 22: Operation timed out",
        },
        "192.0.2.9 *": json({ workspaces: [], jobs: [] }),
      },
    });
    expect(await run("list_sessions", { machine: "buzz" })).toMatchObject({ workspaces: [] });
    expect(sshCalls().map((c) => c.argv.at(-2))).toEqual(["100.64.0.9", "192.0.2.9"]);
    expect(loadLinks()[0]?.address).toBe("192.0.2.9");
    const written = statSync(linksFile()).ino;
    // several gate calls in one run: the address that answered first, links.json untouched
    await run("hollr_status", { machine: "buzz" });
    expect(
      sshCalls()
        .slice(2)
        .every((c) => c.argv.at(-2) === "192.0.2.9"),
    ).toBe(true);
    expect(statSync(linksFile()).ino).toBe(written);
  });

  test("ssh failing after the session may have started: no second try on another address", async () => {
    linkBuzz();
    fake({
      ssh: {
        "100.64.0.9 *": { code: 255, stderr: "Connection to 100.64.0.9 closed by remote host." },
        "192.0.2.9 *": json({ pane: "w2:p1" }),
      },
    });
    const err = await failure(run("send_prompt", { pane: "w1:p2", text: "hi", machine: "buzz" }));
    expect(err.code).toBe("unreachable");
    expect(sshCalls()).toHaveLength(1);
  });

  test("another host key at one address: the next one; at every address that answers: host_key_changed with the remedy", async () => {
    linkBuzz();
    fake({
      ssh: {
        "100.64.0.9 *": { code: 255, stderr: "Host key verification failed." },
        "192.0.2.9 tree": json({ workspaces: [] }),
      },
    });
    expect(await run("list_sessions", { machine: "buzz" })).toEqual({ workspaces: [] });
    fake({
      ssh: {
        "100.64.0.9 *": { code: 255, stderr: "Host key verification failed." },
        "192.0.2.9 *": {
          code: 255,
          stderr: "ssh: connect to host 192.0.2.9 port 22: Connection refused",
        },
      },
    });
    const err = await failure(run("list_sessions", { machine: "buzz" }));
    expect(err.code).toBe("host_key_changed");
    expect(err.message).toContain(
      "auf buzz `hollr pair --link`, hier `hollr link_machine --link <Link>`",
    );
  });

  test("a key revoked there: the link goes, the error says how to link again", async () => {
    linkBuzz();
    fake({
      ssh: { "*": { code: 255, stderr: "martin@100.64.0.9: Permission denied (publickey)." } },
    });
    const err = await failure(run("list_sessions", { machine: "buzz" }));
    expect(err.code).toBe("not_linked");
    expect(err.message).toContain("hollr link_machine --machine buzz");
    expect(loadLinks()).toEqual([]);
  });

  test("this hollr's key: made once, its public half read from the key itself", () => {
    const first = ownKey();
    expect(ownKey()).toEqual(first);
    if (Bun.which("ssh-keygen", { PATH: "/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin" })) {
      const r = Bun.spawnSync(["ssh-keygen", "-y", "-f", first.file], {
        env: { PATH: "/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin" },
      });
      expect(r.stdout.toString().trim().split(" ").slice(0, 2).join(" ")).toBe(first.publicLine);
    }
  });

  test("the shared connection's socket path stays short enough", () => {
    const path = controlPath(`hollr-${shortId(buzzFp)}`, "martin", "100.64.0.9", 22);
    expect(path).toBeDefined();
    expect(Buffer.byteLength(path ?? "") + 17).toBeLessThan(100);
    expect(statSync(join(path ?? "", "..")).mode & 0o077).toBe(0);
  });

  test("requests of several processes at once: none lost", async () => {
    await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        local("machines", { op: "request", fp: `SHA256:m${i}`, install: `app${i}` }),
      ),
    );
    expect(
      loadMachines()
        .requests.map((r) => r.fp)
        .sort(),
    ).toEqual(Array.from({ length: 8 }, (_, i) => `SHA256:m${i}`));
  }, 15_000);
});
