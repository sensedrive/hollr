import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { encodeFrame, encodeJson, FRAME_AUDIO, FRAME_JSON, FrameDecoder } from "../src/frames";
import { Herdr, toAgent } from "../src/herdr";
import { SpeakerCapture, speakerCaptureCommand } from "../src/macaudio";
import {
  addBootstrap,
  buildPayload,
  ed25519PublicLine,
  enroll,
  listDevices,
  newBootstrapKey,
  parsePayloadUrl,
  payloadUrl,
  revokeDevice,
  upgradeDeviceKeys,
} from "../src/pairing";
import { PulseSession, type Run } from "../src/pulse";
import { parseEntry } from "../src/sessionlog";

describe("frames", () => {
  test("roundtrip across arbitrary chunk boundaries", () => {
    const audio = new Uint8Array([1, 2, 3, 4, 5]);
    const bytes = new Uint8Array([
      ...encodeFrame(FRAME_AUDIO, audio),
      ...encodeJson({ t: "mute", on: true }),
    ]);
    const d = new FrameDecoder();
    const frames = [
      ...d.push(bytes.slice(0, 3)),
      ...d.push(bytes.slice(3, 11)),
      ...d.push(bytes.slice(11)),
    ];
    expect(frames).toEqual([
      { type: FRAME_AUDIO, data: audio },
      { type: FRAME_JSON, data: { t: "mute", on: true } },
    ]);
  });
});

describe("pairing", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "hollr-"));
    Bun.env.HOLLR_AUTHORIZED_KEYS = join(dir, "authorized_keys");
    Bun.env.HOLLR_HOST_KEY = join(dir, "host.pub");
    writeFileSync(
      Bun.env.HOLLR_HOST_KEY,
      `${ed25519PublicLine(new Uint8Array(32).fill(7))} root@test\n`,
    );
    writeFileSync(Bun.env.HOLLR_AUTHORIZED_KEYS, "ssh-ed25519 AAAAexisting user@laptop\n", {
      mode: 0o600,
    });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  test("bootstrap -> enroll -> list -> revoke keeps other keys intact", () => {
    const { seed, publicLine } = newBootstrapKey();
    expect(seed.length).toBe(32);
    const { id, exp } = addBootstrap(publicLine);
    let content = readFileSync(Bun.env.HOLLR_AUTHORIZED_KEYS ?? "", "utf8");
    expect(content).toContain(`enroll ${id}"`);
    expect(content).toContain("restrict,command=");

    const device = enroll(id, newBootstrapKey().publicLine, "Alex's iPhone; rm -rf /");
    expect(device.name).toBe("Alex's iPhone rm -rf");
    content = readFileSync(Bun.env.HOLLR_AUTHORIZED_KEYS ?? "", "utf8");
    expect(content).not.toContain("hollr-pairing");
    expect(content).toContain(' gate" ssh-ed25519');
    expect(content).toContain("user@laptop");
    expect(() => enroll(id, newBootstrapKey().publicLine, "x")).toThrow("unknown_pairing");

    expect(listDevices().map((d) => d.name)).toEqual(["Alex's iPhone rm -rf"]);
    expect(revokeDevice(device.id)).toHaveLength(1);
    expect(listDevices()).toHaveLength(0);
    expect(readFileSync(Bun.env.HOLLR_AUTHORIZED_KEYS ?? "", "utf8")).toContain("user@laptop");

    const payload = buildPayload({ seed, exp, addresses: ["1.2.3.4"], label: "my-server" });
    expect(parsePayloadUrl(payloadUrl(payload))).toEqual(payload);
    expect(payload.fp).toMatch(/^SHA256:[A-Za-z0-9+/]{43}$/);
  });

  test("device keys: forwarding only to loopback, old keys upgraded once", () => {
    const file = Bun.env.HOLLR_AUTHORIZED_KEYS ?? "";
    const key = newBootstrapKey().publicLine;
    writeFileSync(
      file,
      `ssh-ed25519 AAAAother user@laptop\nrestrict,command="/x/hollr gate" ${key} hollr-device:abcd Old Phone\n`,
    );
    expect(upgradeDeviceKeys()).toBe(1);
    const line = readFileSync(file, "utf8").split("\n")[1] ?? "";
    expect(line).toMatch(
      /^restrict,port-forwarding,permitopen="localhost:\*",permitopen="127\.0\.0\.1:\*",permitopen="\[::1\]:\*",command="[^"]+ gate" ssh-ed25519 /,
    );
    expect(line).toEndWith("hollr-device:abcd Old Phone");
    expect(readFileSync(file, "utf8")).toStartWith("ssh-ed25519 AAAAother user@laptop\n");
    expect(upgradeDeviceKeys()).toBe(0);
    expect(listDevices().map((d) => d.name)).toEqual(["Old Phone"]);
  });

  test("device keys run the installed hollr, whichever copy writes them", () => {
    const home = join(dir, "home");
    const installed = join(home, ".local", "bin", "hollr");
    mkdirSync(dirname(installed), { recursive: true });
    writeFileSync(installed, "", { mode: 0o755 });
    const realHome = Bun.env.HOME;
    Bun.env.HOME = home;
    try {
      const file = Bun.env.HOLLR_AUTHORIZED_KEYS ?? "";
      // paired while a build ran the gate: its own path in the forced command
      writeFileSync(
        file,
        `restrict,port-forwarding,permitopen="localhost:*",permitopen="127.0.0.1:*",permitopen="[::1]:*",command="'/tmp/build/hollr-darwin-arm64' gate" ${newBootstrapKey().publicLine} hollr-device:abcd Phone\n`,
      );
      expect(upgradeDeviceKeys()).toBe(1);
      expect(upgradeDeviceKeys()).toBe(0);
      const { id } = addBootstrap(newBootstrapKey().publicLine);
      enroll(id, newBootstrapKey().publicLine, "Pad");
      const commands = readFileSync(file, "utf8")
        .split("\n")
        .filter((l) => l.includes("hollr-device:"))
        .map((l) => l.match(/command="([^"]+)"/)?.[1]);
      expect(commands).toEqual([`'${installed}' gate`, `'${installed}' gate`]);
    } finally {
      Bun.env.HOME = realHome;
    }
  });

  test("expired bootstrap is rejected", () => {
    const { id } = addBootstrap(newBootstrapKey().publicLine, -1);
    expect(() => enroll(id, newBootstrapKey().publicLine, "x")).toThrow();
  });

  test("rejects non-ed25519 device keys", () => {
    const { id } = addBootstrap(newBootstrapKey().publicLine);
    expect(() => enroll(id, 'ssh-rsa AAAA" command="evil', "x")).toThrow("invalid_key");
  });
});

describe("pulse", () => {
  test("moves only the streams of the omp pid, once", async () => {
    const calls: string[][] = [];
    const run: Run = async (args) => {
      calls.push(args);
      if (args.includes("source-outputs")) {
        return {
          code: 0,
          err: "",
          out: JSON.stringify([
            { index: 5, properties: { "application.process.id": "42" } },
            { index: 6, properties: { "application.process.id": "99" } },
          ]),
        };
      }
      if (args.includes("sink-inputs")) return { code: 0, err: "", out: "[]" };
      return { code: 0, err: "", out: "17" };
    };
    const s = new PulseSession("1234", run);
    expect(await s.attach(42)).toEqual({ capturing: true, playing: false });
    await s.attach(42);
    const moves = calls.filter((c) => c[1] === "move-source-output");
    expect(moves).toEqual([["pactl", "move-source-output", "5", "hollr_mic_1234"]]);
  });
});

describe("mac speaker capture", () => {
  // sshd's children get no microphone permission on macOS: recording BlackHole there is silent
  test("records in a herdr tab next to omp and hands the audio over through a FIFO", async () => {
    const calls: string[][] = [];
    const herdr = new Herdr(async (args) => {
      calls.push(args);
      if (args[0] === "tab" && args[1] === "create")
        return { tab: { tab_id: "w9:t2" }, root_pane: { pane_id: "w9:p2" } };
      return {};
    });
    const dir = mkdtempSync(join(tmpdir(), "hollr-capture-"));
    try {
      const cap = new SpeakerCapture(herdr, "w9", "/opt/homebrew/bin/sox", dir, 0);
      await cap.start();
      expect(statSync(cap.fifo).isFIFO()).toBe(true);
      expect(calls).toEqual([
        ["tab", "create", "--no-focus", "--label", "hollr live audio", "--workspace", "w9"],
        ["pane", "run", "w9:p2", speakerCaptureCommand("/opt/homebrew/bin/sox", cap.fifo)],
      ]);
      // stands in for sox in the tab
      Bun.spawn(["sh", "-c", 'printf voice > "$0"', cap.fifo]);
      expect(await new Response(cap.reader().stdout).text()).toBe("voice");
      await cap.stop();
      expect(calls.at(-1)).toEqual(["tab", "close", "w9:t2"]);
      expect(existsSync(cap.fifo)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("the tab's command records BlackHole 16ch as wire PCM and ends with sox", () => {
    expect(speakerCaptureCommand("/opt/homebrew/bin/sox", "/tmp/it's.fifo")).toBe(
      " exec '/opt/homebrew/bin/sox' '-q' '-t' 'coreaudio' 'BlackHole 16ch' '-t' 'raw' '-r' '24000' '-e' 'signed-integer' '-b' '16' '-c' '1' '/tmp/it'\\''s.fifo' 'remix' '-m' '1-16'",
    );
  });
});

describe("session log", () => {
  test("delegations, tools and answers", () => {
    expect(
      parseEntry(
        JSON.stringify({
          type: "custom_message",
          customType: "live-delegation",
          content: "Lies notiz.txt",
          message: { role: "custom", customType: "live-delegation", content: "Lies notiz.txt" },
        }),
      ),
    ).toEqual([{ t: "delegation", text: "Lies notiz.txt" }]);
    expect(
      parseEntry(
        JSON.stringify({
          type: "message",
          message: {
            role: "assistant",
            stopReason: "toolUse",
            content: [
              { type: "thinking" },
              { type: "toolCall", name: "read", intent: "Datei lesen" },
            ],
          },
        }),
      ),
    ).toEqual([{ t: "tool", name: "read", intent: "Datei lesen" }]);
    expect(
      parseEntry(
        JSON.stringify({
          type: "message",
          message: {
            role: "assistant",
            stopReason: "stop",
            content: [{ type: "text", text: "4711" }],
          },
        }),
      ),
    ).toEqual([{ t: "answer", text: "4711", final: true }]);
  });
});

test("agent title strips omp prefix and icon glyphs", () => {
  expect(
    toAgent({
      pane_id: "wH:p6",
      agent: "omp",
      terminal_title_stripped: "π > \u{F014E} TICKET: Structure the backlog",
    }).title,
  ).toBe("TICKET: Structure the backlog");
});

test("omp without herdr's integration: the spinner in its title means working, a set state wins", () => {
  const omp = (title: string, status = "idle") =>
    toAgent({ pane_id: "wH:p1", agent: "omp", agent_status: status, terminal_title_stripped: title }).status;
  expect(omp("π ⠧ \u{F0339} URL: Improve URL formatting")).toBe("working");
  expect(omp("π > \u{F011A} SAND: Run sandcastle batch")).toBe("idle");
  expect(omp("π ⠧ URL", "blocked")).toBe("blocked");
});

test("session tail only reports entries since the call started", async () => {
  const { SessionTail } = await import("../src/sessionlog");
  const file = join(tmpdir(), `hollr-tail-${Date.now()}.jsonl`);
  const old = {
    type: "custom_message",
    customType: "live-delegation",
    content: "alt",
    timestamp: "2020-01-01T00:00:00Z",
  };
  writeFileSync(file, `${JSON.stringify(old)}\n`);
  const events: unknown[] = [];
  const tail = new SessionTail(file, (e) => events.push(e), Date.now() - 1000);
  const fresh = { ...old, content: "neu", timestamp: new Date().toISOString() };
  writeFileSync(file, `${JSON.stringify(old)}\n${JSON.stringify(fresh)}\n`);
  await tail.poll();
  expect(events).toEqual([{ t: "delegation", text: "neu" }]);
  rmSync(file);
});

test("a pane without herdr's session path gets its own session by title, a fresh omp none", async () => {
  const { findSessionByTitle, sessionDirCandidates } = await import("../src/sessionlog");
  const root = mkdtempSync(join(tmpdir(), "hollr-sessions-"));
  const cwd = "/home/ubuntu/projects/tendr";
  const dir = join(root, sessionDirCandidates(cwd, "/home/ubuntu")[0] ?? "");
  Bun.spawnSync(["mkdir", "-p", dir]);
  const write = (name: string, title: string | undefined, ageS: number) => {
    const file = join(dir, name);
    const head = title === undefined ? { type: "session", cwd } : { type: "title", v: 1, title, pad: "   " };
    writeFileSync(file, `${JSON.stringify(head)}\n${JSON.stringify({ type: "message" })}\n`);
    const t = new Date(Date.now() - ageS * 1000);
    Bun.spawnSync(["touch", "-d", t.toISOString(), file]);
    return file;
  };
  try {
    const mine = write("a_mine.jsonl", "PAT: Patricks gelabelte Tickets auflisten", 120);
    // another omp in the same folder, busy right now – the newest file there
    write("b_other.jsonl", "WTREE: Run sandcastle PRs for nine stories", 1);
    write("c_untitled.jsonl", undefined, 0);
    expect(findSessionByTitle(cwd, "PAT: Patricks gelabelte Tickets auflisten", root)).toBe(mine);
    expect(findSessionByTitle(cwd, "Fresh session title", root)).toBeUndefined();
    // a file whose title is still empty never matches
    write("e_empty.jsonl", "", 0);
    expect(findSessionByTitle(cwd, "", root)).toBeUndefined();
    // herdr's cwd is the shell's home, omp was started in a worktree: found there by its title
    const wt = join(root, "-.herdr-worktrees-tendr-feature-x");
    Bun.spawnSync(["mkdir", "-p", wt]);
    writeFileSync(join(wt, "d_wt.jsonl"), `${JSON.stringify({ type: "title", v: 1, title: "DASH: Navigation" })}\n`);
    expect(findSessionByTitle("/home/ubuntu", "DASH: Navigation", root)).toBe(join(wt, "d_wt.jsonl"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a fresh omp pane (folder name as title, no path from herdr) gets no session file", async () => {
  const { Herdr } = await import("../src/herdr");
  const exec = async (args: string[]) =>
    args[0] === "agent"
      ? { agent: { agent: "omp", pane_id: "wH:pQ", agent_status: "idle", terminal_title_stripped: "π > tendr", cwd: "/home/ubuntu/projects/tendr" } }
      : { process_info: { foreground_processes: [] } };
  expect((await new Herdr(exec).agent("wH:pQ")).sessionFile).toBeUndefined();
});

test("omp live footer state", async () => {
  const { parseLiveState } = await import("../src/herdr");
  expect(parseLiveState("╰─ × muted · 󱁐 mute · 󱊷 end ───")).toBe("muted");
  expect(parseLiveState("╰─ ● listening · 󱁐 mute · 󱊷 end ─")).toBe("listening");
  expect(parseLiveState("normal prompt ❯")).toBeUndefined();
});

describe("timeline", () => {
  const line = (o: unknown) => JSON.stringify(o);
  const t0 = Date.parse("2026-10-13T10:00:00Z");
  const iso = (s: number) => new Date(t0 + s * 1000).toISOString();

  test("turn, grouped tools with duration, todo snapshot, running job, end", async () => {
    const { buildTimeline } = await import("../src/timeline");
    const now = Date.now();
    const jsonl = [
      line({ type: "title", title: "📝 Test" }),
      line({
        type: "message",
        timestamp: iso(0),
        message: { role: "user", content: [{ type: "text", text: "Mach was" }], timestamp: t0 },
      }),
      line({
        type: "message",
        timestamp: iso(1),
        message: {
          role: "assistant",
          stopReason: "toolUse",
          content: [
            { type: "thinking", thinking: "erst lesen" },
            {
              type: "toolCall",
              id: "c1",
              name: "read",
              intent: "Datei lesen",
              arguments: { path: "a.ts" },
            },
            {
              type: "toolCall",
              id: "c2",
              name: "edit",
              intent: "Fix",
              arguments: { input: "[src/b.ts#AB12]\nPUT" },
            },
          ],
        },
      }),
      line({
        type: "custom",
        customType: "tool_execution_start",
        timestamp: iso(1),
        data: { toolCallId: "c1", toolName: "read", startedAt: iso(1) },
      }),
      line({
        type: "message",
        timestamp: iso(3),
        message: {
          role: "toolResult",
          toolCallId: "c1",
          toolName: "read",
          content: [{ type: "text", text: "x" }],
          timestamp: t0 + 3000,
        },
      }),
      line({
        type: "message",
        timestamp: iso(4),
        message: {
          role: "toolResult",
          toolCallId: "c2",
          toolName: "edit",
          details: { diff: "+a\n+b\n-c" },
          content: [],
          timestamp: t0 + 4000,
        },
      }),
      line({
        type: "message",
        timestamp: iso(5),
        message: {
          role: "assistant",
          stopReason: "toolUse",
          content: [
            { type: "toolCall", id: "c3", name: "todo", arguments: { op: "done", task: "A" } },
            {
              type: "toolCall",
              id: "c4",
              name: "bash",
              intent: "Deploy",
              arguments: { command: "yarn deploy", async: true },
            },
          ],
        },
      }),
      line({
        type: "message",
        timestamp: iso(6),
        message: {
          role: "toolResult",
          toolCallId: "c3",
          toolName: "todo",
          details: {
            phases: [
              {
                name: "Welle 2",
                tasks: [
                  { content: "A", status: "completed" },
                  { content: "B", status: "in_progress" },
                ],
              },
            ],
          },
          content: [],
        },
      }),
      line({
        type: "message",
        timestamp: iso(6),
        message: {
          role: "toolResult",
          toolCallId: "c4",
          toolName: "bash",
          details: { async: { state: "running", jobId: "bg_1", type: "bash" } },
          content: [],
          timestamp: now,
        },
      }),
      line({
        type: "message",
        timestamp: iso(8),
        message: {
          role: "assistant",
          stopReason: "stop",
          completedAt: t0 + 134_000,
          content: [{ type: "text", text: "Fertig." }],
        },
      }),
    ].join("\n");
    const t = buildTimeline(jsonl);
    expect(t.title).toBe("📝 Test");
    // consecutive tool calls without text in between form one group (like omp's TUI)
    expect(t.items.map((i) => i.k)).toEqual(["user", "thinking", "tools", "text", "end"]);
    const g = t.items[2] as {
      calls: Array<{ name: string; ms?: number; detail?: string; add?: number; del?: number }>;
    };
    expect(g.calls.map((c) => c.name)).toEqual(["read", "edit", "todo", "bash"]);
    expect(g.calls[0]?.ms).toBe(2000);
    expect(g.calls[1]?.detail).toBe("src/b.ts");
    expect([g.calls[1]?.add, g.calls[1]?.del]).toEqual([2, 1]);
    expect(t.todo?.[0]?.name).toBe("Welle 2");
    expect(t.jobs.map((j) => j.id)).toEqual(["bg_1"]);
    expect((t.items.at(-1) as { ms: number }).ms).toBe(134_000);
    expect(t.running).toBe(false);
    // every item carries the time of the log entry it came from
    expect(t.items.map((i) => i.at)).toEqual([t0, t0 + 1000, t0 + 1000, t0 + 8000, t0 + 134_000]);
  });

  test("no entry timestamp: no `at` (never the read time)", async () => {
    const { buildTimeline } = await import("../src/timeline");
    const t = buildTimeline(
      line({ type: "message", message: { role: "assistant", stopReason: "toolUse", content: [{ type: "text", text: "Hi" }] } }),
    );
    expect(t.items[0]).toEqual({ k: "text", id: "i0", text: "Hi" });
    expect(JSON.stringify(t.items[0])).not.toContain('"at"');
  });

  test("redacts tokens", async () => {
    const { redact } = await import("../src/timeline");
    expect(redact("token ghp_abcdefghijklmnopqrstuvwxyz123456 ok")).toBe("token ••• ok");
  });
});

test("omp footer parsing", async () => {
  const { parseFooter } = await import("../src/spaces");
  const f = parseFooter("─────\n 󰵗 · 󰪣 Opus 5.5 ·  hollr-test ·  1.6%/1M 󰁨 · 󰙺 0.10");
  expect(f.model).toBe("Opus 5.5");
  expect(f.context).toBe("1.6%/1M");
  expect(f.cost).toBe("0.10");
});

describe("ports", () => {
  test("keeps loopback/wildcard listeners with their process", async () => {
    const { parseListeners } = await import("../src/ports");
    const ss = [
      'LISTEN 0 511 127.0.0.1:5173 0.0.0.0:* users:(("node",pid=42,fd=20))',
      "LISTEN 0 4096 0.0.0.0:8082 0.0.0.0:*",
      "LISTEN 0 5 10.0.0.2:15432 0.0.0.0:*",
      "LISTEN 0 4096 0.0.0.0:22 0.0.0.0:*",
      "LISTEN 0 4096 127.0.0.53%lo:53 0.0.0.0:*",
      'LISTEN 0 511 [::1]:3000 [::]:* users:(("bun",pid=7,fd=3))',
    ].join("\n");
    expect(parseListeners(ss)).toEqual([
      { port: 3000, process: "bun", pid: 7 },
      { port: 5173, process: "node", pid: 42 },
      { port: 8082, process: undefined, pid: undefined },
    ]);
  });
});

describe("watch", () => {
  test("waiting at once, done only after idle holds and real work", async () => {
    const { diffStates } = await import("../src/watch");
    const seen = new Map();
    expect(diffStates(seen, [{ pane: "w1:p1", status: "idle" }], 0)).toEqual([]);
    diffStates(seen, [{ pane: "w1:p1", status: "working" }], 1000);
    // short pause between steps: no notification
    expect(diffStates(seen, [{ pane: "w1:p1", status: "idle" }], 9000)).toEqual([]);
    diffStates(seen, [{ pane: "w1:p1", status: "working" }], 10000);
    expect(diffStates(seen, [{ pane: "w1:p1", status: "idle" }], 20000)).toEqual([]);
    expect(diffStates(seen, [{ pane: "w1:p1", status: "idle" }], 24000)).toEqual([
      { pane: "w1:p1", kind: "done", workedMs: 19000 },
    ]);
    expect(diffStates(seen, [{ pane: "w1:p1", status: "idle" }], 30000)).toEqual([]);
    diffStates(seen, [{ pane: "w1:p1", status: "working" }], 31000);
    expect(diffStates(seen, [{ pane: "w1:p1", status: "blocked" }], 33000)).toEqual([
      { pane: "w1:p1", kind: "waiting", workedMs: 2000 },
    ]);
    // a turn under 5s is not worth a push
    diffStates(seen, [{ pane: "w2:p1", status: "working" }], 40000);
    diffStates(seen, [{ pane: "w2:p1", status: "working" }], 40000);
    diffStates(seen, [{ pane: "w2:p1", status: "idle" }], 42000);
    expect(diffStates(seen, [{ pane: "w2:p1", status: "idle" }], 47000)).toEqual([]);
  });
});

describe("push", () => {
  test("devices and ES256 provider token", async () => {
    const dir = mkdtempSync(join(tmpdir(), "hollr-push-"));
    Bun.env.HOLLR_PUSH_DIR = dir;
    const push = await import("../src/push");
    expect(() => push.registerDevice({ token: "nothex" })).toThrow("invalid_token");
    push.registerDevice({ token: "AB".repeat(32), env: "sandbox", name: "Test" });
    push.registerDevice({
      token: "ab".repeat(32),
      env: "production",
      prefs: { done: false } as never,
    });
    expect(push.pushDevices()).toHaveLength(1);
    expect(push.pushDevices()[0]?.prefs).toEqual({ waiting: true, done: false, error: true, activity: true });
    // Live Activity tokens: kept across re-registration, removed when the activity ends
    push.setActivityToken("ab".repeat(32), "w1:p1", "cd".repeat(40));
    push.registerDevice({ token: "ab".repeat(32), env: "production", liveStart: "ef".repeat(40) } as never);
    expect(push.pushDevices()[0]?.activities).toEqual({ "w1:p1": "cd".repeat(40) });
    expect(push.pushDevices()[0]?.liveStart).toBe("ef".repeat(40));
    expect(() => push.setActivityToken("ab".repeat(32), "w1 p1; rm", "cd".repeat(40))).toThrow("invalid_pane");
    push.setActivityToken("ab".repeat(32), "w1:p1", null);
    expect(push.pushDevices()[0]?.activities).toEqual({});
    const { generateKeyPairSync, verify } = await import("node:crypto");
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const jwt = push.providerToken(
      { keyId: "ABC123DEFG", teamId: "TEAM123456", bundleId: "x" },
      pem,
      1_000_000,
    );
    const [h, c, sig] = jwt.split(".");
    expect(JSON.parse(Buffer.from(h ?? "", "base64url").toString())).toEqual({
      alg: "ES256",
      kid: "ABC123DEFG",
    });
    expect(JSON.parse(Buffer.from(c ?? "", "base64url").toString())).toEqual({
      iss: "TEAM123456",
      iat: 1000,
    });
    expect(
      verify(
        "sha256",
        Buffer.from(`${h}.${c}`),
        { key: publicKey, dsaEncoding: "ieee-p1363" },
        Buffer.from(sig ?? "", "base64url"),
      ),
    ).toBe(true);
    expect(push.unregisterDevice("AB".repeat(32))).toBe(true);
    rmSync(dir, { recursive: true, force: true });
  });
});

describe("git views", () => {
  test("graph, changes, stage, commit details, branches on a real repo", async () => {
    const git = await import("../src/git");
    const repo = mkdtempSync(join(tmpdir(), "hollr-git-"));
    const sh = (...cmd: string[]) => {
      const r = Bun.spawnSync(cmd, {
        cwd: repo,
        env: {
          ...Bun.env,
          GIT_AUTHOR_NAME: "T",
          GIT_AUTHOR_EMAIL: "t@x",
          GIT_COMMITTER_NAME: "T",
          GIT_COMMITTER_EMAIL: "t@x",
        },
      });
      if (r.exitCode !== 0) throw new Error(`${cmd.join(" ")}: ${r.stderr}`);
    };
    sh("git", "init", "-q", "-b", "main");
    writeFileSync(join(repo, "a.txt"), "one\ntwo\n");
    sh("git", "add", ".");
    sh("git", "commit", "-qm", "first");
    sh("git", "checkout", "-qb", "feature");
    writeFileSync(join(repo, "b.txt"), "x\n");
    sh("git", "add", ".");
    sh("git", "commit", "-qm", "feat: b");
    sh("git", "checkout", "-q", "main");
    writeFileSync(join(repo, "a.txt"), "one\nTWO\n");
    sh("git", "commit", "-qam", "change a");
    sh("git", "merge", "-q", "--no-ff", "-m", "Merge feature", "feature");

    const g = git.graph(repo);
    expect(g.commits.map((c) => c.subject)).toEqual([
      "Merge feature",
      "feat: b",
      "change a",
      "first",
    ]);
    expect(g.commits[0]?.parents).toHaveLength(2);

    const merge = git.commitDetails(repo, g.commits[0]?.hash ?? "");
    expect(merge.merge).toBe(true);
    expect(merge.files).toEqual([{ path: "b.txt", status: "A", add: 1, del: 0 }]);

    writeFileSync(join(repo, "a.txt"), "one\nTWO\nthree\n");
    writeFileSync(join(repo, "new.md"), "hi\nthere\n");
    let c = git.changes(repo);
    expect(c.branch).toBe("main");
    expect(c.staged).toEqual([]);
    expect(c.unstaged).toEqual([
      { path: "a.txt", status: "M", add: 1, del: 0 },
      { path: "new.md", status: "A", add: 2, del: 0 },
    ]);
    expect(git.fileDiff(repo, "a.txt", false).text).toContain("+three");
    git.stage(repo, "a.txt", true);
    c = git.changes(repo);
    expect(c.staged).toEqual([{ path: "a.txt", status: "M", add: 1, del: 0 }]);
    expect(git.fileDiff(repo, "a.txt", true).text).toContain(" one");
    git.stage(repo, "a.txt", false);
    expect(git.changes(repo).staged).toEqual([]);

    const b = git.branches(repo);
    expect(
      (b.local as Array<{ name: string; current: boolean }>).map((x) => [x.name, x.current]).sort(),
    ).toEqual([
      ["feature", false],
      ["main", true],
    ]);
    rmSync(repo, { recursive: true, force: true });
    // a real repo with many git calls: slow CI runners need more than the 5 s default
  }, 20_000);

  test("graph with remote-tracking branches: remote-only commits, no <remote>/HEAD", async () => {
    const git = await import("../src/git");
    const repo = mkdtempSync(join(tmpdir(), "hollr-git-"));
    const sh = (...cmd: string[]) => {
      const r = Bun.spawnSync(cmd, {
        cwd: repo,
        env: {
          ...Bun.env,
          GIT_AUTHOR_NAME: "T",
          GIT_AUTHOR_EMAIL: "t@x",
          GIT_COMMITTER_NAME: "T",
          GIT_COMMITTER_EMAIL: "t@x",
        },
      });
      if (r.exitCode !== 0) throw new Error(`${cmd.join(" ")}: ${r.stderr}`);
      return r.stdout.toString().trim();
    };
    sh("git", "init", "-q", "-b", "main");
    sh("git", "remote", "add", "origin", "https://example.invalid/repo.git");
    writeFileSync(join(repo, "a.txt"), "one\n");
    sh("git", "add", ".");
    sh("git", "commit", "-qm", "first");
    sh("git", "update-ref", "refs/remotes/origin/main", "HEAD");
    sh("git", "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
    // a commit that only exists on origin/topic (its local branch is gone)
    sh("git", "checkout", "-qb", "topic");
    writeFileSync(join(repo, "b.txt"), "x\n");
    sh("git", "add", ".");
    sh("git", "commit", "-qm", "remote only");
    sh("git", "update-ref", "refs/remotes/origin/topic", "HEAD");
    sh("git", "checkout", "-q", "main");
    sh("git", "branch", "-qD", "topic");
    // a local branch with a slash that isn't a remote
    sh("git", "branch", "feature/x");

    const local = git.graph(repo);
    expect(local.commits.map((c) => c.subject)).toEqual(["first"]);
    expect(local.remotes).toEqual(["origin"]);

    const all = git.graph(repo, 150, true);
    expect(all.commits.map((c) => c.subject)).toEqual(["remote only", "first"]);
    expect(all.commits[0]?.refs).toBe("origin/topic");
    // origin/HEAD stays out of the decorations, origin/main and the local slash branch stay in
    expect(all.commits[1]?.refs).toBe("HEAD -> main, origin/main, feature/x");
    expect(all.remotes).toEqual(["origin"]);
    rmSync(repo, { recursive: true, force: true });
  }, 20_000);
});

describe("space deletion safety", () => {
  test("only folders inside home or /tmp, never home itself or system paths", async () => {
    const { safeToDelete } = await import("../src/spaces");
    const home = Bun.env.HOME ?? "";
    const inside = mkdtempSync(join(home, ".hollr-test-"));
    const tmp = mkdtempSync(join("/tmp", "hollr-del-"));
    expect(safeToDelete(inside)).toBe(true);
    expect(safeToDelete(tmp)).toBe(true);
    expect(safeToDelete(home)).toBe(false);
    expect(safeToDelete("/")).toBe(false);
    expect(safeToDelete("/usr")).toBe(false);
    expect(safeToDelete("/tmp")).toBe(false);
    expect(safeToDelete(`${inside}/../..`)).toBe(false);
    expect(safeToDelete("/does/not/exist")).toBe(false);
    expect(safeToDelete("")).toBe(false);
    rmSync(inside, { recursive: true, force: true });
    rmSync(tmp, { recursive: true, force: true });
  });
});

describe("tools", () => {
  test("version comparison", async () => {
    const { newer } = await import("../src/tools");
    expect(newer("0.9.2", "0.9.1")).toBe(true);
    expect(newer("1.10.0", "1.9.9")).toBe(true);
    expect(newer("rust-v0.162.1", "0.162.1")).toBe(false);
    expect(newer("18.10.1", "18.10.4")).toBe(false);
    expect(newer("2.1.280", "2.1.280")).toBe(false);
  });
});

describe("models", () => {
  test("start args and session switch per agent", async () => {
    const { startArgs, switchCommand } = await import("../src/models");
    expect(startArgs("omp", "anthropic/claude-opus-5-5", "high")).toEqual([
      "--model=anthropic/claude-opus-5-5",
      "--thinking=high",
    ]);
    expect(startArgs("claude", "sonnet", "max")).toEqual(["--model", "sonnet", "--effort", "max"]);
    expect(startArgs("codex", "gpt-5.5", "low")).toEqual([
      "-m",
      "gpt-5.5",
      "-c",
      'model_reasoning_effort="low"',
    ]);
    expect(startArgs("omp")).toEqual([]);
    expect(() => startArgs("omp", "x; rm -rf /")).toThrow();
    expect(switchCommand("omp", "anthropic/claude-haiku-5-5", "low")).toBe(
      "/switch anthropic/claude-haiku-5-5:low",
    );
    expect(switchCommand("claude", "opus")).toBe("/model opus");
    expect(() => switchCommand("codex", "gpt-5.5")).toThrow();
  });

  test("a chosen model and level, checked against the agent's list", async () => {
    const { checkModelChoice, OMP_LEVELS } = await import("../src/models");
    const list = {
      kind: "omp",
      models: [
        { id: "anthropic/claude-opus-5-5", name: "Claude Opus 5.5", group: "anthropic" },
        { id: "cursor/claude-opus-5-5", name: "Claude Opus 5.5", group: "cursor" },
      ],
      levels: [...OMP_LEVELS],
      levelName: "Thinking",
      canSwitch: true,
    };
    expect(checkModelChoice(list, {})).toEqual({});
    expect(checkModelChoice(list, { model: "cursor/claude-opus-5-5", level: "max" })).toEqual({
      model: "cursor/claude-opus-5-5",
      level: "max",
    });
    // by its name: the first provider in the list's order
    expect(checkModelChoice(list, { model: "Claude-Opus-5-5" })).toEqual({
      model: "anthropic/claude-opus-5-5",
    });
    expect(() => checkModelChoice(list, { model: "gpt-9" })).toThrow("gibt es für omp");
    expect(() => checkModelChoice(list, { model: "x; rm" })).toThrow("kein gültiges Modell");
    expect(() => checkModelChoice(list, { level: "turbo" })).toThrow("Unbekannte Stufe");
    // omp did not answer: the form only
    expect(checkModelChoice({ ...list, models: [] }, { model: "some/model" })).toEqual({
      model: "some/model",
    });
  });
});

describe("keys", () => {
  test("keys herdr doesn't know go out as escape sequences, in order", async () => {
    const calls: string[][] = [];
    const herdr = new Herdr(async (args) => {
      calls.push(args);
      return args[1] === "list" ? { agents: [] } : "";
    });
    await herdr.sendKeys("w1:p1", ["a", "b", "home", "x", "delete", "enter"]);
    expect(calls.filter((c) => c[1] !== "list")).toEqual([
      ["pane", "send-keys", "w1:p1", "a", "b"],
      ["pane", "send-text", "w1:p1", "\x1bOH"],
      ["pane", "send-keys", "w1:p1", "x"],
      ["pane", "send-text", "w1:p1", "\x1b[3~"],
      ["pane", "send-keys", "w1:p1", "enter"],
    ]);
  });
});

describe("events", () => {
  test("structure changes always, pane updates only when status/cwd/title change", async () => {
    const { classify } = await import("../src/events");
    const panes = new Map<string, string>();
    const upd = (status: string, rev: number) => ({
      event: "pane_updated",
      data: { pane: { pane_id: "w1:p1", agent_status: status, cwd: "/tmp", revision: rev } },
    });
    expect(classify({ event: "workspace_created" }, panes)).toBe("spaces");
    expect(classify({ event: "pane_created" }, panes)).toBe("tree");
    expect(classify(upd("idle", 1), panes)).toBe("none"); // first sighting: just remembered
    expect(classify(upd("idle", 2), panes)).toBe("none"); // output only
    expect(classify(upd("working", 3), panes)).toBe("tree");
  });
});

describe("usage history", () => {
  test("dedupe, record only when moved or hourly, activity per hour", async () => {
    const dir = mkdtempSync(join(tmpdir(), "hollr-usage-"));
    Bun.env.HOLLR_STATE_DIR = dir;
    const { dedupeLimits, UsageRecorder, usageHistory } = await import("../src/usagehistory");
    const row = (used: number) => ({ provider: "claude", account: "a", label: "5 Hour", window: "5h", used });
    expect(dedupeLimits([row(0.3), row(0.32), { ...row(0.1), label: "7 Day" }])).toHaveLength(2);
    const r = new UsageRecorder();
    const t0 = 1_800_000_000_000;
    r.recordLimits([row(0.3), row(0.3)], t0);
    r.recordLimits([row(0.3)], t0 + 600_000); // unchanged → skipped
    r.recordLimits([row(0.35)], t0 + 1_200_000); // moved → stored
    r.recordLimits([row(0.35)], t0 + 1_200_000 + 3_600_000); // hourly anchor
    r.tick(["omp"], t0);
    r.tick(["omp", "claude"], t0 + 2000);
    r.tick([], t0 + 4000);
    r.flush();
    const h = usageHistory(30, t0 + 5_000_000);
    expect(h.samples.map((s) => s.limits[0]?.u)).toEqual([0.3, 0.35, 0.35]);
    expect(h.activity[0]?.work).toEqual({ omp: 4, claude: 2 });
    rmSync(dir, { recursive: true, force: true });
    delete Bun.env.HOLLR_STATE_DIR;
  });
});

describe("live footer", () => {
  test("recognised in every omp state", async () => {
    const { hasLiveFooter } = await import("../src/herdr");
    expect(hasLiveFooter("╰─ × muted · ␣ mute · ⎋ end ───╯")).toBe(true);
    expect(hasLiveFooter("╰─ ● hearing you · ␣ mute · ⎋ end ─")).toBe(true);
    expect(hasLiveFooter(" π · ◒ Opus 5.5 · 📁 …/my-app · ⑂ main")).toBe(false);
  });
});

describe("network modes", () => {
  test("tailscale first with LAN fallback, lan without tailscale addresses", async () => {
    const { addressesFor, isTailscaleIp } = await import("../src/network");
    const ts = { installed: true, state: "Running", dnsName: "box.tail1.ts.net", ips: ["100.101.1.2"] };
    const t = addressesFor("tailscale", ts);
    expect(t.slice(0, 2)).toEqual(["box.tail1.ts.net", "100.101.1.2"]);
    expect(addressesFor("lan", ts).some(isTailscaleIp)).toBe(false);
    expect(addressesFor("lan", ts)).not.toContain("box.tail1.ts.net");
    expect(addressesFor("tailscale", { ...ts, state: "Stopped" })).not.toContain("box.tail1.ts.net");
    expect(isTailscaleIp("100.64.0.1")).toBe(true);
    expect(isTailscaleIp("100.128.0.1")).toBe(false);
  });
});

describe("gate", () => {
  test("timeline of a closed pane answers not_found instead of nothing", async () => {
    const dir = mkdtempSync(join(tmpdir(), "hollr-gate-"));
    try {
      const herdr = join(dir, "herdr");
      writeFileSync(
        herdr,
        `#!/bin/sh\necho '{"error":{"code":"pane_not_found","message":"no such pane"}}'\nexit 1\n`,
        { mode: 0o755 },
      );
      const proc = Bun.spawn([process.execPath, join(import.meta.dir, "../src/cli.ts"), "gate"], {
        env: {
          PATH: Bun.env.PATH ?? "/usr/bin:/bin",
          HOME: dir,
          HOLLR_GATE_PATH: "1",
          HERDR_BIN_PATH: herdr,
          HOLLR_AUTHORIZED_KEYS: join(dir, "authorized_keys"),
          HOLLR_STATE_DIR: dir,
          XDG_STATE_HOME: dir,
          XDG_CONFIG_HOME: dir,
          SSH_ORIGINAL_COMMAND: "timeline w1:p9 150",
        },
        stdin: "ignore",
        stdout: "pipe",
        stderr: "pipe",
      });
      const out = await new Response(proc.stdout).text();
      expect(await proc.exited).toBe(0);
      expect(JSON.parse(out)).toEqual({ error: "not_found" });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("prompt answers herdr's refusal as a code", async () => {
    const dir = mkdtempSync(join(tmpdir(), "hollr-gate-"));
    try {
      const herdr = join(dir, "herdr");
      writeFileSync(
        herdr,
        `#!/bin/sh
case "$1 $2" in
  "agent list") echo '{"result":{"agents":[{"pane_id":"w1:p1","agent":"omp","agent_status":"idle"}]}}' ;;
  *) echo '{"error":{"code":"agent_not_ready","message":"x"}}' >&2; exit 1 ;;
esac
`,
        { mode: 0o755 },
      );
      const proc = Bun.spawn([process.execPath, join(import.meta.dir, "../src/cli.ts"), "gate"], {
        env: {
          PATH: Bun.env.PATH ?? "/usr/bin:/bin",
          HOME: dir,
          HOLLR_GATE_PATH: "1",
          HERDR_BIN_PATH: herdr,
          HOLLR_AUTHORIZED_KEYS: join(dir, "authorized_keys"),
          HOLLR_STATE_DIR: dir,
          XDG_STATE_HOME: dir,
          XDG_CONFIG_HOME: dir,
          SSH_ORIGINAL_COMMAND: "prompt w1:p1",
        },
        stdin: new Blob(['{"text":"hi"}\n']),
        stdout: "pipe",
        stderr: "pipe",
      });
      const out = await new Response(proc.stdout).text();
      expect(await proc.exited).toBe(1);
      expect(JSON.parse(out)).toEqual({ error: "agent_not_ready" });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("addresses", () => {
  test("public, then .local, then private; no link-local, no bridges", async () => {
    const { orderAddresses } = await import("../src/pairing");
    const v4 = (address: string, internal = false) => ({ family: "IPv4", internal, address });
    const order = orderAddresses(
      {
        lo0: [v4("127.0.0.1", true)],
        en0: [v4("192.168.1.20"), { family: "IPv6", internal: false, address: "fe80::1" }],
        en1: [v4("169.254.10.3")],
        en5: [v4("203.0.113.7")],
        utun4: [v4("100.101.1.2")],
        docker0: [v4("172.17.0.1")],
        "br-1a2b": [v4("172.18.0.1")],
        virbr0: [v4("192.168.122.1")],
        lxdbr0: [v4("10.10.10.1")],
        cni0: [v4("10.88.0.1")],
        "flannel.1": [v4("10.244.0.0")],
      },
      ["mac.local"],
    );
    expect(order).toEqual(["203.0.113.7", "mac.local", "192.168.1.20", "100.101.1.2"]);
  });
});

describe("pairing confirmation", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "hollr-confirm-"));
    Bun.env.HOLLR_STATE_DIR = dir;
    // a denied code drops its bootstrap key: never touch the real ~/.ssh
    Bun.env.HOLLR_AUTHORIZED_KEYS = join(dir, "authorized_keys");
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    delete Bun.env.HOLLR_STATE_DIR;
    delete Bun.env.HOLLR_AUTHORIZED_KEYS;
  });

  test("waits for yes, rejects no, skips when not asked", async () => {
    const p = await import("../src/pairing");
    await p.awaitConfirmation("nobody", "iPhone", 200); // no confirmation requested → returns at once
    p.requireConfirmation("abc");
    const waiting = p.awaitConfirmation("abc", "Alex iPhone", 5000);
    await Bun.sleep(100);
    expect(p.pendingRequest("abc")).toEqual({ name: "Alex iPhone" });
    p.answerRequest("abc", true);
    await waiting;
    p.requireConfirmation("def");
    const denied = p.awaitConfirmation("def", "x", 5000);
    await Bun.sleep(100);
    p.answerRequest("def", false);
    expect(denied).rejects.toThrow("denied");
    p.requireConfirmation("ghi");
    expect(p.awaitConfirmation("ghi", "x", 300)).rejects.toThrow("not_confirmed");
    await Bun.sleep(400);
  });

  for (const outcome of ["denied", "not_confirmed"] as const)
    test(`${outcome}: a second scan of the same code cannot enroll`, async () => {
      const p = await import("../src/pairing");
      const { id } = p.addBootstrap(p.newBootstrapKey().publicLine);
      p.requireConfirmation(id);
      const first = p.awaitConfirmation(id, "Phone", outcome === "denied" ? 5000 : 300);
      if (outcome === "denied") {
        await Bun.sleep(100);
        p.answerRequest(id, false);
      }
      await expect(first).rejects.toThrow(outcome);
      expect(readFileSync(Bun.env.HOLLR_AUTHORIZED_KEYS ?? "", "utf8")).not.toContain(id);
      // second scan: no marker any more, but the key is gone too
      expect(await p.awaitConfirmation(id, "Thief", 300)).toBe(false);
      expect(() => p.enroll(id, p.newBootstrapKey().publicLine, "Thief")).toThrow(
        "unknown_pairing",
      );
    });

  test("yes: marker stays until enrolled, a parallel scan is busy", async () => {
    const p = await import("../src/pairing");
    const { id } = p.addBootstrap(p.newBootstrapKey().publicLine);
    p.requireConfirmation(id);
    const first = p.awaitConfirmation(id, "Phone", 5000);
    await Bun.sleep(100);
    await expect(p.awaitConfirmation(id, "Thief", 300)).rejects.toThrow("busy");
    p.answerRequest(id, true);
    expect(await first).toBe(true);
    expect(p.pendingRequest(id)).toBeUndefined();
    // confirmed but not enrolled yet: another scan still has to ask
    const again = p.awaitConfirmation(id, "Thief", 300);
    await expect(again).rejects.toThrow("not_confirmed");
    expect(() => p.enroll(id, p.newBootstrapKey().publicLine, "x")).toThrow("unknown_pairing");
  });
});

describe("one-time code", () => {
  test("format round-trip, tolerant input", async () => {
    const { decodeCode, encodeCode } = await import("../src/otp");
    const secret = Buffer.from("a1b2c3d4e5f6", "hex");
    const code = encodeCode("100.101.127.82", secret);
    expect(code).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    const back = decodeCode(code.toLowerCase().replaceAll("-", " "));
    expect(back?.ip).toBe("100.101.127.82");
    expect(back?.secret.toString("hex")).toBe("a1b2c3d4e5f6");
    expect(decodeCode("ABCD-EFGH")).toBeUndefined();
  });

  test("phone proves the code, gets the payload once; wrong codes lock it", async () => {
    const { createDecipheriv } = await import("node:crypto");
    const otp = await import("../src/otp");
    const payload = JSON.stringify({ v: 1, a: ["127.0.0.1"], l: "test" });
    const server = otp.serveCode("127.0.0.1", payload, Date.now() / 1000 + 60);
    const url = `http://127.0.0.1:${otp.OTP_PORT}/hollr/pair`;
    const post = (proof: Buffer) =>
      fetch(url, { method: "POST", body: JSON.stringify({ proof: proof.toString("base64") }) });
    // wrong code → 403
    expect((await post(Buffer.alloc(32))).status).toBe(403);
    // right code → sealed payload
    const decoded = otp.decodeCode(server.code);
    if (!decoded) throw new Error("code did not decode");
    const { ip, secret } = decoded;
    const keys = otp.deriveKeys(ip, secret);
    const res = await post(otp.proofFor(keys.auth));
    expect(res.status).toBe(200);
    const box = Buffer.from(((await res.json()) as { box: string }).box, "base64");
    const d = createDecipheriv("aes-256-gcm", keys.enc, box.subarray(0, 12));
    d.setAuthTag(box.subarray(box.length - 16));
    expect(Buffer.concat([d.update(box.subarray(12, box.length - 16)), d.final()]).toString()).toBe(payload);
    expect(await server.done).toBe("served");
    // used → 410 (or closed)
    const again = await post(otp.proofFor(keys.auth)).catch(() => undefined);
    expect(again === undefined || again.status === 410).toBe(true);
    server.stop();
    await Bun.sleep(300);

    const locked = otp.serveCode("127.0.0.1", payload, Date.now() / 1000 + 60);
    for (let i = 0; i < 5; i++) await post(Buffer.alloc(32));
    expect(await locked.done).toBe("failed");
    locked.stop();
    await Bun.sleep(300);
  }, 20_000);
});

describe("live activity", () => {
  test("starts after a while, updates on new steps, alerts when waiting, ends with the turn", async () => {
    const { planActivity, START_AFTER_MS, UPDATE_EVERY_MS } = await import("../src/activity");
    const t0 = 1_000_000;
    const track = { active: false, since: t0, lastAt: 0 };
    const p = { step: "Tests laufen", todoDone: 1, todoTotal: 4 };
    expect(planActivity(track, "working", p, t0 + 5_000)).toBeUndefined(); // short turns stay quiet
    const start = planActivity(track, "working", p, t0 + START_AFTER_MS);
    expect(start?.event).toBe("start");
    expect(start?.state).toEqual({ ...p, status: "working", since: t0 / 1000 });
    const active = { ...track, active: true, lastStatus: "working", lastStep: p.step, lastAt: t0 + START_AFTER_MS };
    expect(planActivity(active, "working", p, t0 + 60_000)).toBeUndefined(); // nothing new
    const next = { ...p, step: "Build" };
    expect(planActivity(active, "working", next, t0 + START_AFTER_MS + 1000)).toBeUndefined(); // too soon
    expect(planActivity(active, "working", next, t0 + START_AFTER_MS + UPDATE_EVERY_MS)?.event).toBe("update");
    const waiting = planActivity(active, "blocked", { ...p, step: "Darf ich pushen?" }, t0 + 70_000);
    expect(waiting).toMatchObject({ event: "update", alert: true, state: { status: "waiting" } });
    expect(planActivity({ ...active, lastStatus: "waiting" }, "blocked", p, t0 + 72_000)).toBeUndefined();
    expect(planActivity(active, "idle", p, t0 + 90_000)).toMatchObject({ event: "end", state: { status: "done" } });
    expect(planActivity(active, "idle", p, t0 + 90_000, true)?.state.status).toBe("error");
    expect(planActivity(track, "idle", p, t0 + 90_000)).toBeUndefined(); // never started
  });

  test("progress from todo, running tool or question", async () => {
    const { describeProgress } = await import("../src/activity");
    const tl = {
      items: [
        { k: "text", id: "1", text: "Ich **schaue** mir das an" },
        { k: "tools", id: "2", calls: [{ id: "a", name: "bash", label: "bun test", status: "running" }] },
      ],
      jobs: [],
      running: true,
      waiting: false,
      todo: [{ name: "P1", tasks: [{ content: "Fix", status: "completed" }, { content: "Deploy", status: "in_progress" }] }],
    } as never;
    expect(describeProgress(tl, "x")).toEqual({ step: "Deploy", todoDone: 1, todoTotal: 2 });
    const noTodo = { ...(tl as object), todo: undefined } as never;
    expect(describeProgress(noTodo, "x").step).toBe("bun test");
    expect(describeProgress(undefined, "omp arbeitet")).toEqual({ step: "omp arbeitet", todoDone: 0, todoTotal: 0 });
  });
});

describe("@ file completion", () => {
  test("name prefix before contains before path before fuzzy, shorter first", async () => {
    const { matchFiles } = await import("../src/spaces");
    const files = [
      "src/live/AgentSession.swift",
      "src/views/Agent.swift",
      "docs/agents.md",
      "src/model/session.ts",
      "README.md",
      "test/agent-session.test.ts",
    ];
    expect(matchFiles(files, "agent")).toEqual([
      "docs/agents.md",
      "src/views/Agent.swift",
      "test/agent-session.test.ts",
      "src/live/AgentSession.swift",
    ]);
    expect(matchFiles(files, "sess")[0]).toBe("src/model/session.ts");
    expect(matchFiles(files, "agsw")).toEqual(["src/views/Agent.swift", "src/live/AgentSession.swift"]);
    expect(matchFiles(files, "")).toEqual(["README.md"]);
    expect(matchFiles(files, "agent", 2)).toHaveLength(2);
  });
});

describe("uploads", () => {
  test("saved outside the repo under a safe name, size limited", async () => {
    const dir = mkdtempSync(join(tmpdir(), "hollr-up-"));
    Bun.env.HOLLR_UPLOAD_DIR = dir;
    try {
      const { saveUpload, safeName } = await import("../src/uploads");
      expect(safeName("../../etc/passwd")).toBe("passwd");
      expect(safeName(".hidden")).toBe("hidden");
      expect(safeName("Bildschirmfoto 2026.png")).toBe("Bildschirmfoto 2026.png");
      expect(safeName("a;rm -rf.png")).toBe("a_rm -rf.png");
      const path = saveUpload("shot.png", Buffer.from("png-bytes").toString("base64"), new Date("2026-10-15T08:30:05Z"));
      expect(path).toBe(join(dir, "2026-10-15", "083005-shot.png"));
      expect(readFileSync(path, "utf8")).toBe("png-bytes");
      expect(() => saveUpload("x", "")).toThrow("empty");
    } finally {
      delete Bun.env.HOLLR_UPLOAD_DIR;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("review actions", () => {
  test("discard, commit (staged or all), nothing to commit", async () => {
    const { commit, discard } = await import("../src/git");
    const repo = mkdtempSync(join(tmpdir(), "hollr-git-"));
    const sh = (...cmd: string[]) => Bun.spawnSync(cmd, { cwd: repo, stdout: "pipe", stderr: "pipe" });
    try {
      sh("git", "init", "-q");
      sh("git", "config", "user.email", "t@example.com");
      sh("git", "config", "user.name", "T");
      writeFileSync(join(repo, "a.txt"), "eins\n");
      sh("git", "add", ".");
      sh("git", "commit", "-qm", "init");
      writeFileSync(join(repo, "a.txt"), "zwei\n");
      writeFileSync(join(repo, "neu.txt"), "neu\n");
      discard(repo, "a.txt");
      expect(readFileSync(join(repo, "a.txt"), "utf8")).toBe("eins\n");
      discard(repo, "neu.txt");
      expect(Bun.file(join(repo, "neu.txt")).size).toBe(0);
      expect(() => commit(repo, "x", false)).toThrow("Nichts gestaged");
      expect(() => commit(repo, "  ", true)).toThrow("Commit-Nachricht fehlt");
      writeFileSync(join(repo, "b.txt"), "b\n");
      const c = commit(repo, "füge b hinzu", true);
      expect(c.hash).toMatch(/^[0-9a-f]{7,}$/);
      expect(sh("git", "log", "-1", "--format=%s").stdout.toString().trim()).toBe("füge b hinzu");
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });
});

describe("terminal", () => {
  test("screen size ignores colors and escape sequences", async () => {
    const { screenSize } = await import("../src/term");
    expect(screenSize("\x1b[38;2;1;2;3mhallo\x1b[0m welt\nab\n\x1b]0;title\x07x")).toEqual({ rows: 3, cols: 10 });
    expect(screenSize("äöü")).toEqual({ rows: 1, cols: 3 });
  });
});

describe("phone shell", () => {
  test("size is clamped to something a terminal can show", async () => {
    const { clampSize } = await import("../src/shell");
    expect(clampSize(72, 30)).toEqual({ cols: 72, rows: 30 });
    expect(clampSize(5, 1)).toEqual({ cols: 20, rows: 5 });
    expect(clampSize(9999, 9999)).toEqual({ cols: 300, rows: 200 });
    expect(clampSize(Number.NaN, Number.NaN)).toEqual({ cols: 80, rows: 24 });
  });
});

describe("ask options", () => {
  test("descriptions and the recommended option, by index or flag", async () => {
    const { askOptions } = await import("../src/timeline");
    const q = {
      header: "Rebase",
      recommended: 1,
      options: [{ label: "Merge", description: "ein Durchgang" }, { label: "Rebase" }, { label: "" }],
    };
    expect(askOptions(q)).toEqual({ options: ["Merge", "Rebase"], descriptions: ["ein Durchgang", ""], recommended: 1, header: "Rebase" });
    expect(askOptions({ options: [{ label: "A" }, { label: "B", recommended: true }] })).toEqual({ options: ["A", "B"], recommended: 1 });
    expect(askOptions({ recommended: 5, options: [{ label: "A" }] })).toEqual({ options: ["A"] });
    expect(askOptions(undefined)).toEqual({ options: [] });
  });
});

describe("answering omp's ask", () => {
  const q = (options: string[], extra: { multi?: boolean; recommended?: number } = {}) => ({
    question: "?",
    options,
    ...extra,
  });

  test("an option is reached from the top, wherever omp put the cursor", async () => {
    const { askSteps } = await import("../src/ask");
    // omp starts on the recommended option (2): ↓ from there would pick the wrong one
    expect(askSteps([q(["Red", "Green", "Blue"], { recommended: 2 })], [{ options: [1] }])).toEqual([
      { keys: ["up", "up", "up", "down", "enter"] },
    ]);
    expect(askSteps([q(["Red", "Green"])], [{ options: [0] }])).toEqual([{ keys: ["up", "up", "enter"] }]);
  });

  test("own text goes through the Other row, then omp's prompt", async () => {
    const { askSteps } = await import("../src/ask");
    expect(askSteps([q(["A", "B"])], [{ text: "  lieber\nC " }])).toEqual([
      { keys: ["up", "up", "down", "down", "enter"] },
      { text: "lieber C" },
    ]);
  });

  test("multi-select toggles with Space; a lone one submits with Enter", async () => {
    const { askSteps } = await import("../src/ask");
    expect(askSteps([q(["A", "B", "C"], { multi: true })], [{ options: [2, 0] }])).toEqual([
      { keys: ["up", "up", "up", "space", "down", "down", "space", "enter"] },
    ]);
    // with an own text it ends on the Submit tab: one more Enter
    expect(askSteps([q(["A", "B"], { multi: true })], [{ options: [1], text: "D" }])).toEqual([
      { keys: ["up", "up", "down", "space", "down", "enter"] },
      { text: "D" },
      { keys: ["enter"] },
    ]);
  });

  test("several questions are answered in turn and end on the Submit tab", async () => {
    const { askSteps } = await import("../src/ask");
    expect(
      askSteps([q(["A", "B"], { recommended: 1 }), q(["X", "Y"], { multi: true })], [{ options: [0] }, { options: [1] }]),
    ).toEqual([{ keys: ["up", "up", "enter", "up", "up", "down", "space", "enter", "enter"] }]);
  });

  test("an answer that doesn't fit the question is refused", async () => {
    const { askSteps } = await import("../src/ask");
    expect(() => askSteps([q(["A"])], [{ options: [1] }])).toThrow();
    expect(() => askSteps([q(["A", "B"])], [{ options: [0, 1] }])).toThrow();
    expect(() => askSteps([q(["A", "B"])], [{}])).toThrow();
    expect(() => askSteps([q(["A"]), q(["B"])], [{ options: [0] }])).toThrow();
  });

  test("timeline: all questions, multi-select, one answer per question", async () => {
    const { buildTimeline } = await import("../src/timeline");
    const ask = {
      type: "message",
      message: {
        role: "assistant",
        stopReason: "toolUse",
        content: [
          {
            type: "toolCall",
            id: "a1",
            name: "ask",
            arguments: {
              questions: [
                { id: "db", question: "DB?", options: [{ label: "SQLite" }, { label: "Postgres" }], recommended: 1 },
                { id: "ex", question: "Extras?", options: [{ label: "Auth" }, { label: "Cache" }], multi: true },
              ],
            },
          },
        ],
      },
    };
    const open = buildTimeline(JSON.stringify(ask)).items[0];
    expect(open).toMatchObject({ k: "ask", question: "DB?", recommended: 1, pending: true });
    expect(open?.k === "ask" && open.questions?.map((x) => [x.question, x.multi])).toEqual([
      ["DB?", undefined],
      ["Extras?", true],
    ]);
    const result = {
      type: "message",
      message: {
        role: "toolResult",
        toolCallId: "a1",
        toolName: "ask",
        content: [{ type: "text", text: "…" }],
        details: {
          results: [
            { selectedOptions: ["Postgres"] },
            { selectedOptions: ["Auth", "Cache"], customInput: "Logs" },
          ],
        },
      },
    };
    const done = buildTimeline([ask, result].map((o) => JSON.stringify(o)).join("\n")).items[0];
    expect(done).toMatchObject({ k: "ask", pending: false, answer: "Postgres · Auth, Cache, Logs" });
  });

  test("answers only the question still open, typing an own text after the prompt opened", async () => {
    const { answerAsk } = await import("../src/ask");
    const dir = mkdtempSync(join(tmpdir(), "hollr-ask-"));
    const file = join(dir, "s.jsonl");
    writeFileSync(
      file,
      JSON.stringify({
        type: "message",
        message: {
          role: "assistant",
          stopReason: "toolUse",
          content: [
            { type: "toolCall", id: "a2", name: "ask", arguments: { questions: [{ question: "?", options: [{ label: "A" }] }] } },
          ],
        },
      }),
    );
    const calls: string[][] = [];
    const herdr = new Herdr(async (args) => {
      if (args[0] === "agent" && args[1] === "get")
        return { agent: { agent: "omp", pane_id: "w1:p1", agent_session: { kind: "path", value: file } } };
      if (args[1] === "list") return { agents: [{ agent: "omp", pane_id: "w1:p1" }] };
      if (args[1]?.startsWith("send-")) calls.push(args);
      return "";
    });
    try {
      await expect(answerAsk(herdr, "w1:p1", { id: "old", picks: [{ options: [0] }] }, 0)).rejects.toThrow();
      expect(calls).toEqual([]);
      await answerAsk(herdr, "w1:p1", { id: "a2", picks: [{ text: "B" }] }, 0);
      expect(calls).toEqual([
        ["agent", "send-keys", "w1:p1", "up", "down", "enter"],
        ["pane", "send-text", "w1:p1", "B"],
        ["agent", "send-keys", "w1:p1", "enter"],
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("follow", () => {
  test("first a full timeline, then only what changed", async () => {
    const { diffTimeline } = await import("../src/follow");
    const a = { k: "text", id: "1", text: "Hallo" } as const;
    const b = { k: "tools", id: "2", calls: [] } as const;
    const first = diffTimeline(undefined, { items: [a, b], running: true } as never);
    expect(first.full).toBe(true);
    expect(first.order).toEqual(["1", "2"]);
    const b2 = { k: "tools", id: "2", calls: [{ id: "x", name: "bash", label: "ls", status: "ok" }] };
    const c = { k: "text", id: "3", text: "fertig" };
    const next = diffTimeline(first.sent, { items: [a, b2, c], running: false } as never);
    expect(next.full).toBe(false);
    expect(next.items.map((i) => i.id)).toEqual(["2", "3"]); // "1" unchanged: not sent again
    expect(next.order).toEqual(["1", "2", "3"]);
    expect(next.head).toEqual({ running: false });
  });

  test("`at` survives into full and delta lines", async () => {
    const { diffTimeline } = await import("../src/follow");
    const { buildTimeline } = await import("../src/timeline");
    const t0 = Date.parse("2026-11-03T17:56:00Z");
    const user = JSON.stringify({
      type: "message",
      id: "u1",
      timestamp: new Date(t0).toISOString(),
      message: { role: "user", content: "Los", timestamp: t0 },
    });
    const reply = JSON.stringify({
      type: "message",
      id: "a1",
      timestamp: new Date(t0 + 88_000).toISOString(),
      message: { role: "assistant", stopReason: "stop", completedAt: t0 + 88_000, content: [{ type: "text", text: "Fertig" }] },
    });
    // runFollow sends the timeline plus status fields as its snapshot
    const a = buildTimeline(user) as never;
    const b = buildTimeline(`${user}\n${reply}`) as never;
    // as the stream sends it: one JSON line per snapshot
    const wire = (o: object) => JSON.parse(JSON.stringify(o));
    const full = diffTimeline(undefined, a);
    expect(wire(full).items).toEqual([{ k: "user", id: "u1", text: "Los", source: "typed", at: t0 }]);
    const delta = wire(diffTimeline(full.sent, b));
    expect(delta.full).toBe(false);
    expect(delta.items.map((i: { k: string; at: number }) => [i.k, i.at])).toEqual([
      ["text", t0 + 88_000],
      ["end", t0 + 88_000],
    ]);
    // the time is stable: rebuilding the same log changes nothing
    expect(diffTimeline(diffTimeline(undefined, b).sent, buildTimeline(`${user}\n${reply}`) as never).items).toEqual([]);
  });

  test("a timeline built as the log grows: changes made in place still go out", async () => {
    const { diffTimeline } = await import("../src/follow");
    const { timelineBuilder } = await import("../src/timeline");
    const call = JSON.stringify({
      type: "message",
      id: "a1",
      timestamp: "2026-11-21T10:00:00Z",
      message: { role: "assistant", stopReason: "toolUse", content: [{ type: "toolCall", id: "t1", name: "bash", arguments: { command: "ls" } }] },
    });
    const result = JSON.stringify({
      type: "message",
      id: "r1",
      timestamp: "2026-11-21T10:00:01Z",
      message: { role: "toolResult", toolCallId: "t1", toolName: "bash", content: [{ type: "text", text: "a" }] },
    });
    const builder = timelineBuilder();
    builder.feed(`${call}\n`);
    const first = diffTimeline(undefined, builder.result() as never);
    builder.feed(`${result}\n`);
    // the group object is the same one the first snapshot held – it changed in place
    const next = diffTimeline(first.sent, builder.result() as never);
    const group = next.items.find((i) => i.k === "tools") as { calls: Array<{ status: string }> } | undefined;
    expect(group?.calls[0]?.status).toBe("ok");
  });

  test("only a pane or agent herdr doesn't know is gone", async () => {
    const { paneGone } = await import("../src/follow");
    const { HerdrError } = await import("../src/herdr");
    expect(paneGone(new HerdrError("agent_not_found", "x"))).toBe(true);
    expect(paneGone(new HerdrError("pane_not_found", "x"))).toBe(true);
    // herdr restarting or busy: tried again, the chat is not closed
    expect(paneGone(new HerdrError("server_unavailable", "x"))).toBe(false);
    expect(paneGone(new HerdrError("herdr_failed", "x"))).toBe(false);
    expect(paneGone(new Error("EACCES"))).toBe(false);
  });

  test("a failing herdr is asked once a second, not on every round, and the stream stays up", async () => {
    const dir = mkdtempSync(join(tmpdir(), "hollr-follow-"));
    try {
      const script = join(dir, "run.ts");
      writeFileSync(
        script,
        `import { runFollow } from ${JSON.stringify(join(import.meta.dir, "../src/follow"))};
import { HerdrError } from ${JSON.stringify(join(import.meta.dir, "../src/herdr"))};
let calls = 0;
const herdr = { agent: async () => { calls++; throw new HerdrError("server_unavailable", "herdr startet neu"); } };
// the follow loop's own pacing (Bun.sleep in a subprocess) is what is measured: no fake clock reaches it
setTimeout(() => { console.error("calls=" + calls); process.exit(0); }, 2500);
await runFollow(herdr as never, "w1:p1", 150, () => "");
console.error("ended");
`,
      );
      const proc = Bun.spawn([process.execPath, script], { stdin: "pipe", stdout: "pipe", stderr: "pipe" });
      const [out, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
      await proc.exited;
      expect(out).toBe(""); // no not_found, no error line
      expect(err).not.toContain("ended");
      const calls = Number(/calls=(\d+)/.exec(err)?.[1]);
      // a retry on every round (60 ms while the log counts as written) asked ~40 times in 2.5 s
      expect(calls).toBeGreaterThanOrEqual(2);
      expect(calls).toBeLessThanOrEqual(4);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
