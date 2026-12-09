import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  existsSync,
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
import { runTool, toolErrorText } from "../src/mcp";
import { GateError, TOOLS } from "../src/mcptools";
import { fingerprintOfLine, newBootstrapKey, payloadUrl } from "../src/pairing";
import {
  addressOrder,
  enrollLink,
  type KnownMachine,
  linkMachine,
  listMachines,
  loadLinks,
  openSshPrivateKey,
  resolveMachine,
  shortId,
  sshArgv,
} from "../src/remote";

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
    expect(shortId("SHA256:hE05LOlVrKerZYZxM8+2rX9uLxKcm4JXtsUHOsauPLM")).toMatch(/^[0-9a-f]{8}$/);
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

  test("only this hollr's key, host key checked against the pinned one, the command as one last word", () => {
    const argv = sshArgv(base);
    expect(argv[0]).toBe("ssh");
    expect(argv.at(-1)).toBe("screen w1:p2 40");
    expect(argv.at(-2)).toBe("100.81.4.59");
    const opts = argv.flatMap((a, i) => (argv[i - 1] === "-o" ? [a] : []));
    for (const o of [
      "StrictHostKeyChecking=yes",
      "UserKnownHostsFile=/s/remote/known_hosts",
      "GlobalKnownHostsFile=/dev/null",
      "HostKeyAlias=hollr-844d392c",
      "IdentitiesOnly=yes",
      "IdentityAgent=none",
      "BatchMode=yes",
    ])
      expect(opts).toContain(o);
    expect(argv.join(" ")).not.toMatch(/accept-new|StrictHostKeyChecking=no/);
    expect(argv.slice(argv.indexOf("-i"), argv.indexOf("-i") + 2)).toEqual(["-i", base.key]);
    expect(argv.slice(argv.indexOf("-l"), argv.indexOf("-l") + 2)).toEqual(["-l", "martin"]);
    // no config file of the user's (ProxyCommand, other identities)
    expect(argv.slice(1, 3)).toEqual(["-F", "none"]);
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

/**
 * A machine list with this machine, buzz and workr in a temp state dir, and fake `ssh` / `ssh-keyscan` first on the
 * PATH: they log each call and answer from fake.json – `ssh` by "<address> <command>", "<address> *", "<command>" or
 * "*", `ssh-keyscan` by address or "*".
 */
describe("other machines", () => {
  let dir: string;
  let state: string;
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
    writeFileSync(join(dir, "own.pub"), `${own} root@here\n`);
    for (const k of ["HOLLR_STATE_DIR", "HOLLR_HOST_KEY", "PATH", "FAKE_SSH"])
      saved[k] = Bun.env[k];
    Bun.env.HOLLR_STATE_DIR = state;
    Bun.env.HOLLR_HOST_KEY = join(dir, "own.pub");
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
  const linkBuzz = () => {
    mkdirSync(join(state, "remote"), { recursive: true });
    writeFileSync(
      join(state, "remote", "links.json"),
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
  const abort = () => new AbortController().signal;
  const run = async (name: string, args: Record<string, unknown>) => {
    const def = TOOLS.find((t) => t.name === name);
    if (!def) throw new Error(`no tool ${name}`);
    const gate = join(dir, "gate.sh");
    writeFileSync(gate, `#!/bin/sh\necho "{\\"local\\":\\"$SSH_ORIGINAL_COMMAND\\"}"\n`);
    return runTool(def, def.input.parse(args), {
      cli: ["/bin/sh", gate],
      via: "cli",
      signal: abort(),
    });
  };

  test("without a link: a request for the apps; their invite is taken and enrolled with the host key checked", async () => {
    const asked = await linkMachine({ machine: "buzz" });
    expect(asked).toMatchObject({ linked: false, waiting: true, machine: "buzz" });
    expect(String(asked.next)).toContain("hollr pair --link");
    expect(loadMachines().requests).toMatchObject([
      { fp: buzzFp, install, name: `hollr auf ${hostname()}`.slice(0, 60) },
    ]);
    const listed = await listMachines({ probe: false, localHello: async () => ({}) });
    expect(listed.machines.find((m) => m.name === "buzz")).toMatchObject({
      linked: false,
      waiting: true,
    });

    // an app paired with buzz answers the request
    machines({ op: "invite", fp: buzzFp, install, url: pairLink() });
    fake({
      keyscan: { "*": buzzKey },
      ssh: {
        enroll: json({ ok: true, device: "ab12cd34", name: "hollr auf x", user: "martin" }),
        hello: json({ hollr: "0.71.0", host: "buzz" }),
      },
    });
    const linked = await linkMachine({ machine: "buzz" });
    expect(linked).toMatchObject({
      linked: true,
      machine: "buzz",
      device: "ab12cd34",
      address: "100.64.0.9",
      revoke: "auf buzz: hollr revoke ab12cd34",
    });
    const [enroll, hello] = sshCalls();
    expect(enroll?.argv.at(-1)).toBe("enroll");
    expect(enroll?.argv.at(-2)).toBe("100.64.0.9");
    // the link's one-time key, as a key file ssh reads – gone right after
    expect(enroll?.key.startsWith("-----BEGIN OPENSSH PRIVATE KEY-----")).toBe(true);
    expect(enroll?.argv[enroll.argv.indexOf("-i") + 1]).toContain("boot-");
    expect(readdirSync(join(state, "remote")).filter((f) => f.startsWith("boot-"))).toEqual([]);
    // this hollr's own public key is what buzz pins
    const ownPub = readFileSync(join(state, "remote", "id_ed25519.pub"), "utf8");
    expect(JSON.parse(enroll?.stdin ?? "{}")).toEqual({
      pub: ownPub.trim().split(" ").slice(0, 2).join(" "),
      name: `hollr auf ${hostname()}`,
    });
    expect(hello?.argv[hello.argv.indexOf("-i") + 1]).toBe(join(state, "remote", "id_ed25519"));
    expect(statSync(join(state, "remote")).mode & 0o777).toBe(0o700);
    expect(statSync(join(state, "remote", "id_ed25519")).mode & 0o777).toBe(0o600);
    expect(readFileSync(join(state, "remote", "known_hosts"), "utf8")).toBe(
      `hollr-${shortId(buzzFp)} ${buzzKey}\n`,
    );
    expect(loadLinks()).toMatchObject([{ fp: buzzFp, device: "ab12cd34", host: "buzz" }]);
    expect(loadMachines().invites).toEqual([]);
    expect(await linkMachine({ machine: "buzz" })).toMatchObject({ linked: true, already: true });
  });

  test("a host key other than the pairing's: never connects", async () => {
    fake({
      keyscan: { "*": newBootstrapKey().publicLine },
      ssh: { "*": json({ ok: true, device: "x" }) },
    });
    const err = await failure(enrollLink(pairLink()));
    expect(err).toBeInstanceOf(GateError);
    expect(err.message).toContain("anderer Host-Key");
    expect(sshCalls()).toEqual([]);
    expect(loadLinks()).toEqual([]);
    // a link for another machine than the one named
    expect((await failure(linkMachine({ machine: "workr", link: pairLink() }))).code).toBe(
      "wrong_machine",
    );
    expect((await failure(enrollLink(pairLink({ e: 1 })))).code).toBe("link_expired");
  });

  test("list_machines: this machine first, removed ones left out, probed in parallel", async () => {
    linkBuzz();
    fake({ ssh: { hello: json({ hollr: "0.71.0", host: "buzz" }) } });
    const { machines: rows } = await listMachines({
      probe: true,
      localHello: async () => ({ hollr: "0.70.0" }),
    });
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
    const [call] = sshCalls();
    expect(call?.argv.at(-1)).toBe("screen w1:p2 40");
    expect(call?.argv).toContain("StrictHostKeyChecking=yes");
    expect(call?.argv).toContain(`UserKnownHostsFile=${join(state, "remote", "known_hosts")}`);

    // the tool's body goes over as it is – without `machine`
    await run("start_session", { kind: "shell", machine: "BUZ" });
    expect(JSON.parse(sshCalls()[1]?.stdin ?? "{}")).toEqual({ kind: "shell", focus: false });

    expect(await run("read_screen", { pane: "w1:p2" })).toEqual({ local: "screen w1:p2 40" });
    expect(await run("read_screen", { pane: "w1:p2", machine: "macbook-pro16" })).toEqual({
      local: "screen w1:p2 40",
    });
    expect(sshCalls().length).toBe(2);
    expect(
      await run("read_screen", { pane: "w1:p2", machine: "nope" }).catch(toolErrorText),
    ).toContain("Kein Rechner „nope“");
  });

  test("not linked yet: the apps are asked, the call says what happens next", async () => {
    const err = await failure(run("list_sessions", { machine: "buzz" }));
    expect(err.code).toBe("not_linked");
    expect(err.message).toContain("Eine App, die mit buzz gekoppelt ist");
    expect(loadMachines().requests.map((r) => r.fp)).toEqual([buzzFp]);
    expect(sshCalls()).toEqual([]);
  });

  test("an older hollr there: „zu alt“ with its version", async () => {
    linkBuzz();
    fake({ ssh: { jobs: json({ error: "not_allowed" }), hello: json({ hollr: "0.60.0" }) } });
    const err = await failure(run("list_jobs", { machine: "buzz" }));
    expect(toolErrorText(err)).toBe(
      "hollr auf buzz ist zu alt (Version 0.60.0) für diesen Befehl – aktualisieren: hollr update_tool hollr --machine buzz",
    );
  });

  test("an address that does not answer: the next one, remembered for the next call", async () => {
    linkBuzz();
    fake({
      ssh: {
        "100.64.0.9 *": {
          code: 255,
          stderr: "ssh: connect to host 100.64.0.9 port 22: Operation timed out",
        },
        "192.0.2.9 tree": json({ workspaces: [] }),
      },
    });
    expect(await run("list_sessions", { machine: "buzz" })).toEqual({ workspaces: [] });
    expect(sshCalls().map((c) => c.argv.at(-2))).toEqual(["100.64.0.9", "192.0.2.9"]);
    expect(loadLinks()[0]?.address).toBe("192.0.2.9");
    await run("list_sessions", { machine: "buzz" });
    expect(sshCalls()[2]?.argv.at(-2)).toBe("192.0.2.9");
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
    expect(existsSync(join(state, "remote", "links.json"))).toBe(true);
  });
});
