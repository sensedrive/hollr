/**
 * The tools of `hollr mcp` as CLI commands: `hollr <tool> [value …] [--option value …]`, `hollr tools`. One catalog
 * (mcptools.ts `TOOLS`) and one way to run a tool (mcp.ts `runTool`): this module only turns argv into a tool's
 * arguments by its schema and prints the result, so the CLI and `hollr mcp` cannot drift apart.
 */
import { z } from "zod";
import { runTool, toolErrorText } from "./mcp";
import { type ToolDef, TOOLS } from "./mcptools";
import { wireJson } from "./wire";

/** how a parameter is written on the command line; `json`: anything nested, given as JSON text */
type Kind = "string" | "number" | "boolean" | "strings" | "numbers" | "json";

export interface Param {
  name: string;
  kind: Kind;
  required: boolean;
  /** the literal `null` is a value of its own (e.g. „omp's default even where a setting exists“) */
  nullable: boolean;
  /** `json` that may also be plain text: what is not JSON is taken as the text */
  text: boolean;
  choices?: string[];
  default?: unknown;
  description?: string;
}

/** the part of a tool's JSON Schema this module reads */
interface JsonSchema {
  type?: string;
  enum?: unknown[];
  items?: JsonSchema;
  anyOf?: JsonSchema[];
  description?: string;
  default?: unknown;
  properties?: Record<string, JsonSchema>;
  required?: string[];
}

/** A wrong command line; shown with the tool's usage. English like the catalog: this is the agents' surface. */
class UsageError extends Error {}

/** `--help` / `-h` where an option stands. */
class HelpWanted extends Error {}

export interface ToolCliIo {
  /** argv that runs this hollr again (for the gate children) */
  cli: string[];
  out(text: string): void;
  err(text: string): void;
  /** the text behind `--json -` (stdin) or `--json @file` */
  read(source: "stdin" | { file: string }): string;
}

function kindOf(s: JsonSchema | undefined): Kind {
  const number = (t?: string) => t === "integer" || t === "number";
  if (s?.type === "string" || s?.type === "boolean") return s.type;
  if (number(s?.type)) return "number";
  if (s?.type === "array" && s.items?.type === "string") return "strings";
  if (s?.type === "array" && number(s.items?.type)) return "numbers";
  return "json";
}

/** A tool's parameters in the order of its schema (the order positional values fill them). */
export function paramsOf(def: ToolDef): Param[] {
  // "input": what a caller writes – a field with a default is optional
  const schema = z.toJSONSchema(def.input, { io: "input" }) as JsonSchema;
  const required = new Set(schema.required ?? []);
  return Object.entries(schema.properties ?? {}).map(([name, raw]) => {
    // `.nullable()` on a union nests it: anyOf [anyOf […], null]
    const flat = (s: JsonSchema): JsonSchema[] => (s.anyOf ? s.anyOf.flatMap(flat) : [s]);
    const variants = flat(raw);
    const values = variants.filter((v) => v.type !== "null");
    // a real union has no single command-line form: JSON
    const one = values.length === 1 ? values[0] : undefined;
    return {
      name,
      kind: kindOf(one),
      required: required.has(name),
      nullable: values.length < variants.length,
      text: !one && values.some((v) => v.type === "string"),
      choices: one?.enum?.map(String),
      default: raw.default ?? one?.default,
      description: raw.description ?? one?.description,
    };
  });
}

/** `--from-line`, `--fromLine` and `--from_line` all name `fromLine`. */
const flagKey = (name: string) => name.replace(/[-_]/g, "").toLowerCase();

function fromJson(text: string, what: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new UsageError(`${what}: not valid JSON.`);
  }
}

/** One command-line value as the parameter's type; a list parameter gets a list (one flag may carry several). */
function typed(p: Param, text: string): unknown {
  if (p.nullable && text === "null") return null;
  const number = (t: string) => {
    const n = Number(t);
    if (t.trim() === "" || !Number.isFinite(n))
      throw new UsageError(`--${p.name}: "${t}" is not a number.`);
    return n;
  };
  switch (p.kind) {
    case "string":
      return text;
    case "number":
      return number(text);
    case "boolean":
      if (text !== "true" && text !== "false") throw new UsageError(`--${p.name}: true or false.`);
      return text === "true";
    case "strings":
      // text may hold commas (a path, a key name): several values repeat the flag or come as a JSON list
      return text.startsWith("[") ? fromJson(text, `--${p.name}`) : [text];
    case "numbers":
      return text.startsWith("[") ? fromJson(text, `--${p.name}`) : text.split(",").map(number);
    case "json":
      if (!p.text) return fromJson(text, `--${p.name}`);
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
  }
}

/**
 * argv as the tool's raw arguments (its schema checks them afterwards). `--name value` / `--name=value`, a boolean
 * as `--name` / `--no-name`, a list by repeating the flag (numbers also `3,5,8`), nested values as JSON. Values
 * without a flag fill the required parameters in schema order; a list in the last place takes the rest.
 * `--json` gives the whole object (`'{…}'`, `@file`, `-` for stdin); single flags win over it.
 */
export function parseArgs(
  params: Param[],
  argv: string[],
  read: ToolCliIo["read"],
): Record<string, unknown> {
  const byFlag = new Map(params.map((p) => [flagKey(p.name), p]));
  let whole: Record<string, unknown> = {};
  const args: Record<string, unknown> = {};
  const loose: string[] = [];
  const put = (p: Param, text: string) => {
    const value = typed(p, text);
    const list = p.kind === "strings" || p.kind === "numbers";
    args[p.name] =
      list && Array.isArray(value) && Array.isArray(args[p.name])
        ? [...(args[p.name] as unknown[]), ...value]
        : value;
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? "";
    if (arg === "--") {
      loose.push(...argv.slice(i + 1));
      break;
    }
    // only where an option stands: a value that reads `--help` (after `--`, or after an option that takes it) stays
    if (arg === "--help" || arg === "-h") throw new HelpWanted();
    if (!arg.startsWith("--")) {
      loose.push(arg);
      continue;
    }
    const eq = arg.indexOf("=");
    const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
    const inline = eq === -1 ? undefined : arg.slice(eq + 1);
    if (name === "json") {
      const source = inline ?? argv[++i];
      if (source === undefined) throw new UsageError("--json needs '{…}', @file or -.");
      let text = source;
      if (source === "-" || source.startsWith("@"))
        try {
          text = read(source === "-" ? "stdin" : { file: source.slice(1) });
        } catch {
          throw new UsageError(`--json ${source}: cannot be read.`);
        }
      const value = fromJson(text, "--json");
      if (!value || typeof value !== "object" || Array.isArray(value))
        throw new UsageError("--json: an object with the arguments is needed.");
      whole = value as Record<string, unknown>;
      continue;
    }
    const p = byFlag.get(flagKey(name));
    if (!p) {
      const negated = name.startsWith("no-") ? byFlag.get(flagKey(name.slice(3))) : undefined;
      if (negated?.kind !== "boolean" || inline !== undefined)
        throw new UsageError(`Unknown option --${name}.`);
      args[negated.name] = false;
      continue;
    }
    if (p.kind === "boolean" && inline === undefined) {
      // `--force false` is a value, not `--force` and a stray word that would fill another parameter
      const next = argv[i + 1];
      args[p.name] = next === "false" ? false : true;
      if (next === "true" || next === "false") i++;
      continue;
    }
    const text = inline ?? argv[++i];
    if (text === undefined) throw new UsageError(`--${name} needs a value.`);
    put(p, text);
  }
  const open = params.filter((p) => p.required && !(p.name in args) && !(p.name in whole));
  loose.forEach((text, i) => {
    const p = open[Math.min(i, open.length - 1)];
    const rest = i >= open.length;
    if (!p || (rest && p.kind !== "strings" && p.kind !== "numbers"))
      throw new UsageError(`Too many values without an option ("${text}").`);
    put(p, text);
  });
  return { ...whole, ...args };
}

function typeText(p: Param): string {
  const base =
    p.choices?.join(" | ") ??
    {
      string: "text",
      number: "number",
      boolean: `--${p.name} / --no-${p.name}`,
      strings: "text, repeatable",
      numbers: "numbers: 3,5,8",
      json: "JSON",
    }[p.kind];
  return p.nullable ? `${base} | null` : base;
}

const usageLine = (def: ToolDef, params: Param[]) =>
  [
    "hollr",
    def.name,
    ...params.filter((p) => p.required).map((p) => `<${p.name}>`),
    ...(params.some((p) => !p.required) ? ["[--option value …]"] : []),
  ].join(" ");

const EFFECT = {
  reads: "reads only",
  changes: "changes something",
  destroys: "removes or overwrites",
} as const;
const effectOf = (def: ToolDef) =>
  def.readOnly ? "reads" : def.destructive ? "destroys" : "changes";

/** `hollr <tool> --help`: usage, description and every parameter, from the tool's schema. */
export function helpText(def: ToolDef): string {
  const params = paramsOf(def);
  const width = Math.max(6, ...params.map((p) => p.name.length)) + 4;
  const row = (p: Param) =>
    [
      `  ${`--${p.name}`.padEnd(width)}${typeText(p)}${p.required ? " (required)" : ""}${p.default !== undefined ? ` (default: ${JSON.stringify(p.default)})` : ""}`,
      ...(p.description ? [`  ${" ".repeat(width)}${p.description}`] : []),
    ].join("\n");
  return [
    usageLine(def, params),
    "",
    `${def.title} (${EFFECT[effectOf(def)]})`,
    def.description,
    ...(params.length ? ["", "Parameters", ...params.map(row)] : []),
    "",
    "Values without an option fill the required parameters in this order; a value that starts with -- goes after a lone --.",
    `All arguments as JSON: --json '{…}' | --json @file | --json -   ·   the same tool over MCP: ${def.name}`,
  ].join("\n");
}

/** `hollr tools [group] [--json]`: the catalog, grouped; `--json` with every schema, for agents without MCP. */
export function toolsCommand(args: string[], io: ToolCliIo): number {
  const group = args.find((a) => !a.startsWith("--"));
  const list = group ? TOOLS.filter((t) => t.group === group) : TOOLS;
  if (!list.length) {
    io.err(`No group "${group}" (${[...new Set(TOOLS.map((t) => t.group))].join(", ")}).`);
    return 2;
  }
  if (args.includes("--json")) {
    io.out(
      JSON.stringify(
        list.map((t) => ({
          name: t.name,
          group: t.group,
          title: t.title,
          description: t.description,
          readOnly: t.readOnly,
          destructive: t.destructive === true,
          input: z.toJSONSchema(t.input, { io: "input" }),
        })),
        null,
        2,
      ),
    );
    return 0;
  }
  const width = Math.max(...list.map((t) => t.name.length)) + 2;
  const mark = { reads: " ", changes: "*", destroys: "!" } as const;
  const lines: string[] = [];
  for (const g of new Set(list.map((t) => t.group))) {
    lines.push("", g);
    for (const t of list.filter((x) => x.group === g))
      lines.push(`${mark[effectOf(t)]} ${t.name.padEnd(width)}${t.title}`);
  }
  io.out(
    [
      `hollr <tool> [value …] [--option value …]   ·   hollr <tool> --help   ·   ${list.length} tools, the same as over hollr mcp`,
      ...lines,
      "",
      `* ${EFFECT.changes}   ! ${EFFECT.destroys}`,
    ].join("\n"),
  );
  return 0;
}

/** The tool a command names; dashes read as underscores (`hollr grill-start`). */
export const findTool = (command: string): ToolDef | undefined =>
  TOOLS.find((t) => t.name === command.replaceAll("-", "_"));

/** `hollr <tool> …`: the result as JSON on stdout; exit 1 with the reason on stderr when the tool or the gate
 *  refuses, 2 for a wrong command line. */
export async function toolCommand(def: ToolDef, argv: string[], io: ToolCliIo): Promise<number> {
  const params = paramsOf(def);
  let args: Record<string, unknown>;
  try {
    const checked = def.input.safeParse(parseArgs(params, argv, io.read));
    if (!checked.success)
      throw new UsageError(
        checked.error.issues
          .map((issue) => `${issue.path.join(".") || "arguments"}: ${issue.message}`)
          .join("\n"),
      );
    args = checked.data;
  } catch (err) {
    if (err instanceof HelpWanted) {
      io.out(helpText(def));
      return 0;
    }
    if (!(err instanceof UsageError)) throw err;
    io.err(`${err.message}\n\n${usageLine(def, params)}   (hollr ${def.name} --help)`);
    return 2;
  }
  const abort = new AbortController();
  const stop = () => abort.abort();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  try {
    const result = await runTool(def, args, { cli: io.cli, via: "cli", signal: abort.signal });
    // indented for people, repaired like every reply (wire.ts)
    io.out(wireJson(result, 2));
    return 0;
  } catch (err) {
    io.err(toolErrorText(err));
    return 1;
  } finally {
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
  }
}
