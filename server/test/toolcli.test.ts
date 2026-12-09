import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TOOLS } from "../src/mcptools";
import {
  findTool,
  helpText,
  paramsOf,
  parseArgs,
  type ToolCliIo,
  toolCommand,
  toolsCommand,
} from "../src/toolcli";

const tool = (name: string) => {
  const def = findTool(name);
  if (!def) throw new Error(`no tool ${name}`);
  return def;
};
const noRead: ToolCliIo["read"] = () => {
  throw new Error("must not read");
};
/** argv → what the tool's schema makes of it (defaults included), as `hollr <tool> …` runs it */
const args = (name: string, argv: string[], read = noRead) =>
  tool(name).input.parse(parseArgs(paramsOf(tool(name)), argv, read));

describe("argv to a tool's arguments", () => {
  test("values without an option fill the required parameters in order; a list in the last place takes the rest", () => {
    expect(args("read_screen", ["w1:p2"])).toMatchObject({ pane: "w1:p2" });
    expect(args("send_keys", ["w1:p2", "ctrl+c", "enter"])).toEqual({
      pane: "w1:p2",
      keys: ["ctrl+c", "enter"],
    });
    // an option given by name is not filled a second time
    expect(args("send_prompt", ["--pane", "w1:p2", "Tests, bitte"])).toEqual({
      pane: "w1:p2",
      text: "Tests, bitte",
    });
    expect(() => args("read_screen", ["w1:p2", "extra"])).toThrow("Too many values");
  });

  test("options: --name value, --name=value, any spelling of the name, booleans, numbers, lists", () => {
    expect(args("wait_session", ["w1:p2", "--timeout-s", "30"])).toMatchObject({ timeout_s: 30 });
    expect(args("wait_session", ["w1:p2", "--timeout_s=30"])).toMatchObject({ timeout_s: 30 });
    expect(args("list_models", ["omp", "--refresh"])).toEqual({ kind: "omp", refresh: true });
    expect(args("start_session", ["--kind=omp", "--cwd", "/tmp", "--no-focus"])).toMatchObject({
      focus: false,
    });
    expect(args("sandcastle_queue_add", ["acme/shop", "--issues", "3,5,8"])).toEqual({
      slug: "acme/shop",
      issues: [3, 5, 8],
    });
    expect(args("sandcastle_queue_add", ["acme/shop", "3", "5"])).toEqual({
      slug: "acme/shop",
      issues: [3, 5],
    });
    // a text list repeats the flag or comes as a JSON list; a comma stays part of one value
    expect(args("send_keys", ["w1:p2", "--keys", "ctrl+c", "--keys", "enter"])).toEqual({
      pane: "w1:p2",
      keys: ["ctrl+c", "enter"],
    });
    expect(args("send_keys", ["w1:p2", "--keys", '["up","enter"]'])).toMatchObject({
      keys: ["up", "enter"],
    });
    expect(parseArgs(paramsOf(tool("send_keys")), ["w1:p2", "--keys", "a,b"], noRead)).toEqual({
      pane: "w1:p2",
      keys: ["a,b"],
    });
    expect(() => args("wait_session", ["w1:p2", "--timeout_s", "bald"])).toThrow("is not a number");
    expect(() => args("wait_session", ["w1:p2", "--nope", "1"])).toThrow("Unknown option --nope");
    expect(() => args("wait_session", ["w1:p2", "--timeout_s"])).toThrow("needs a value");
  });

  test("a boolean takes a following true / false as its value, never as another parameter's", () => {
    expect(args("remove_docker", ["img:abc", "--force", "false"])).toMatchObject({
      keys: ["img:abc"],
      force: false,
    });
    expect(args("remove_docker", ["--force", "true", "img:abc"])).toMatchObject({
      keys: ["img:abc"],
      force: true,
    });
    expect(args("hide_space", ["w1", "--hidden", "false"])).toEqual({ ws: "w1", hidden: false });
  });

  test("a union that takes text: plain text works, JSON still does", () => {
    const shared = (argv: string[]) => parseArgs(paramsOf(tool("set_shared_state")), argv, noRead);
    expect(shared(["chatTitles", "Mein Titel", "--entry", "c1"])).toEqual({
      key: "chatTitles",
      value: "Mein Titel",
      entry: "c1",
    });
    expect(shared(["mySessions", '["w1:p2","w3:p1"]'])).toEqual({
      key: "mySessions",
      value: ["w1:p2", "w3:p1"],
    });
    expect(shared(["unread", "true", "--entry", "w1:p2"])).toMatchObject({ value: true });
  });

  test("null is a value of its own, an option left out stays absent", () => {
    const given = args("grill_start", ["acme/shop", "--key", "SHOP-1", "--model", "null"]);
    expect(given.model).toBeNull();
    expect("effort" in given).toBe(false);
    // text that happens to read „null“ stays text where null is no value
    expect(args("send_prompt", ["w1:p2", "null"])).toEqual({ pane: "w1:p2", text: "null" });
  });

  test("--machine on every tool but the two about the machines themselves", () => {
    expect(args("read_screen", ["w1:p2", "--machine", "buzz"])).toEqual({
      pane: "w1:p2",
      lines: 40,
      machine: "buzz",
    });
    // a value without an option never fills it: it is no required parameter
    expect(() => args("list_sessions", ["buzz"])).toThrow("Too many values");
    expect(helpText(tool("start_session"))).toContain("--machine");
    expect(args("list_machines", ["--probe"])).toEqual({ probe: true });
    expect(() => args("list_machines", ["--machine", "buzz"])).toThrow("Unknown option --machine");
    // link_machine's own machine: the one to link
    expect(args("link_machine", ["--machine", "buzz"])).toEqual({ machine: "buzz" });
  });

  test("nested values as JSON, and --json for the whole object: text, @file or stdin; single options win", () => {
    expect(
      args("set_settings", ["--models", '{"grill":{"model":"claude-opus-5-5","level":"high"}}']),
    ).toEqual({ models: { grill: { model: "claude-opus-5-5", level: "high" } } });
    expect(() => args("set_settings", ["--models", "{grill"])).toThrow("not valid JSON");
    const read: ToolCliIo["read"] = (source) =>
      source === "stdin"
        ? '{"slug":"acme/shop","key":"SHOP-1","mode":"auto"}'
        : `{"pane":"${source.file}"}`;
    expect(args("grill_start", ["--json", "-", "--mode", "interactive"], read)).toMatchObject({
      slug: "acme/shop",
      key: "SHOP-1",
      mode: "interactive",
    });
    expect(args("read_screen", ["--json", "@w3:p1"], read)).toMatchObject({ pane: "w3:p1" });
    expect(args("read_screen", ['--json={"pane":"w1:p2"}'])).toMatchObject({ pane: "w1:p2" });
    expect(() => args("read_screen", ["--json", "[1]"])).toThrow("an object");
    // a file that is not there is a wrong command line, not a crash
    const missing: ToolCliIo["read"] = () => {
      throw new Error("ENOENT");
    };
    expect(() => args("read_screen", ["--json", "@nope.json"], missing)).toThrow("cannot be read");
    // a value that starts with -- goes after a lone --
    expect(args("send_prompt", ["w1:p2", "--", "--fix das"])).toEqual({
      pane: "w1:p2",
      text: "--fix das",
    });
    expect(args("send_prompt", ["w1:p2", "--text", "--fix das"])).toMatchObject({
      text: "--fix das",
    });
  });
});

describe("the catalog as commands", () => {
  test("every tool of hollr mcp is a command with a help text from its schema", () => {
    for (const def of TOOLS) {
      // dashes read as underscores
      expect(findTool(def.name.replaceAll("_", "-"))).toBe(def);
      const help = helpText(def);
      expect(help).toStartWith(`hollr ${def.name}`);
      const params = paramsOf(def);
      for (const p of params) expect(help).toContain(`--${p.name}`);
      // every parameter can be named: none is shadowed by the CLI's own options or by another one's spelling
      const keys = params.map((p) => p.name.replace(/[-_]/g, "").toLowerCase());
      expect(new Set(keys).size).toBe(keys.length);
      expect(keys.filter((k) => k === "json" || k === "help")).toEqual([]);
    }
    expect(findTool("pair")).toBeUndefined();
    const help = helpText(tool("grill_start"));
    expect(help).toContain("hollr grill_start <slug> [--option value …]");
    expect(help).toContain("interactive | auto");
    expect(help).toContain('(default: "interactive")');
    expect(help).toContain("changes something");
    expect(helpText(tool("close_space"))).toContain("removes or overwrites");
  });

  test("hollr tools: all of them, one group, or as JSON with the schemas", () => {
    const run = (argv: string[]) => {
      const out: string[] = [];
      const err: string[] = [];
      const code = toolsCommand(argv, {
        cli: [],
        out: (t) => out.push(t),
        err: (t) => err.push(t),
        read: noRead,
      });
      return { code, out: out.join("\n"), err: err.join("\n") };
    };
    const all = run([]);
    expect(all.code).toBe(0);
    for (const def of TOOLS) expect(all.out).toContain(def.name);
    const group = run(["sandcastle"]);
    expect(group.out).toContain("grill_start");
    expect(group.out).not.toContain("list_sessions");
    const json = JSON.parse(run(["--json"]).out) as { name: string; input: { type: string } }[];
    expect(json.map((t) => t.name)).toEqual(TOOLS.map((t) => t.name));
    expect(json.every((t) => t.input.type === "object")).toBe(true);
    expect(run(["nope"])).toMatchObject({ code: 2 });
  });
});

describe("hollr <tool>", () => {
  /** Runs a tool against a gate that answers `reply`, or echoes what it was asked. */
  async function run(name: string, argv: string[], reply?: unknown) {
    const dir = mkdtempSync(join(tmpdir(), "hollr-toolcli-"));
    try {
      const gate = join(dir, "gate.ts");
      writeFileSync(
        gate,
        reply === undefined
          ? "console.log(JSON.stringify({ command: Bun.env.SSH_ORIGINAL_COMMAND, body: JSON.parse((await Bun.stdin.text()) || 'null') }));"
          : `console.log(${JSON.stringify(JSON.stringify(reply))});`,
      );
      const out: string[] = [];
      const err: string[] = [];
      const code = await toolCommand(tool(name), argv, {
        cli: [process.execPath, gate],
        out: (t) => out.push(t),
        err: (t) => err.push(t),
        read: noRead,
      });
      return { code, out: out.join("\n"), err: err.join("\n") };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  test("runs the tool through the gate and prints its result as JSON", async () => {
    const r = await run("get_settings", ["--omp"]);
    expect(r.code).toBe(0);
    expect(JSON.parse(r.out)).toEqual({ command: "settings", body: { op: "get", omp: true } });
    // the schema's defaults apply as they do over MCP
    const start = await run("sandcastle_start", ["acme/shop", "--effort", "low"]);
    expect(JSON.parse(start.out)).toEqual({
      command: "sandcastle",
      body: { op: "start", slug: "acme/shop", config: {}, effort: "low" },
    });
  });

  test("a refusal of the gate: exit 1, the reason on stderr, nothing on stdout", async () => {
    const r = await run("read_screen", ["w9:p9"], { error: "not_found" });
    expect(r).toEqual({
      code: 1,
      out: "",
      err: "not_found: the pane no longer exists – call list_sessions",
    });
    const german = await run("grill_status", ["--slug", "acme/none"], {
      error: "Projekt acme/none ist auf diesem Rechner nicht ausgecheckt.",
    });
    expect(german).toMatchObject({ code: 1, err: expect.stringContaining("nicht ausgecheckt") });
  });

  test("a wrong command line: exit 2 with the usage, and the gate is never asked", async () => {
    const missing = await run("read_screen", [], { must: "not run" });
    expect(missing.code).toBe(2);
    expect(missing.out).toBe("");
    expect(missing.err).toContain("pane:");
    expect(missing.err).toContain("hollr read_screen <pane>");
    const bad = await run("grill_start", ["acme/shop", "--effort", "huge"], { must: "not run" });
    expect(bad).toMatchObject({ code: 2, out: "" });
    expect(bad.err).toContain("effort:");
    const help = await run("grill_start", ["--help"], { must: "not run" });
    expect(help.code).toBe(0);
    expect(help.out).toStartWith("hollr grill_start <slug>");
    // --help as a value is a value: the prompt is sent, no help is shown
    for (const argv of [
      ["w1:p2", "--", "--help"],
      ["w1:p2", "--text", "-h"],
    ]) {
      const sent = await run("send_prompt", argv);
      expect(sent.code).toBe(0);
      expect(JSON.parse(sent.out)).toMatchObject({ command: "prompt w1:p2" });
    }
  });
});

describe("hollr (the binary)", () => {
  test("a tool by its name, with dashes too; unknown commands still show the help", async () => {
    const dir = mkdtempSync(join(tmpdir(), "hollr-cli-"));
    const hollr = async (...argv: string[]) => {
      const proc = Bun.spawn([process.execPath, join(import.meta.dir, "../src/cli.ts"), ...argv], {
        env: {
          PATH: Bun.env.PATH ?? "/usr/bin:/bin",
          HOME: dir,
          HOLLR_AUTHORIZED_KEYS: join(dir, "authorized_keys"),
          HOLLR_STATE_DIR: dir,
          XDG_STATE_HOME: dir,
          XDG_CONFIG_HOME: dir,
        },
        stdout: "pipe",
        stderr: "pipe",
      });
      const [out, err, code] = await Promise.all([
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
        proc.exited,
      ]);
      return { out, err, code };
    };
    try {
      const settings = await hollr("get-settings");
      expect(settings.code).toBe(0);
      expect(JSON.parse(settings.out).settings.models.grill).toEqual({ model: null, level: null });
      const listed = await hollr("tools", "server");
      expect(listed.out).toContain("get_settings");
      const unknown = await hollr("nope");
      expect(unknown.code).toBe(2);
      expect(unknown.out).toContain("hollr <werkzeug>");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);
});
