/**
 * Models per agent kind (for "new session" and the in-session model switch).
 *   omp    → `omp models --json` (only providers you are logged in to), thinking levels
 *   claude → aliases + full ids, effort levels
 *   codex  → `codex debug models` (visible models), reasoning efforts
 * Cached for 10 minutes; listing omp's catalog takes a few seconds.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

export interface ModelOption {
  id: string;
  name: string;
  group: string;
  context?: number;
}

export interface ModelList {
  kind: string;
  models: ModelOption[];
  /** thinking / effort levels the agent accepts */
  levels: string[];
  /** level label: "Thinking" (omp) or "Effort" (claude, codex) */
  levelName: string;
  /** whether the model can be switched inside a running session */
  canSwitch: boolean;
  /** a fast, cheap chat model from the list (spoken summaries use it unless one is chosen) */
  fast?: string;
}

// not chat models in practice, even if a provider lists them as such (tested on the model part of
// "provider/model": the provider "openai-codex" itself must not count as a codex model)
const SPECIAL = /tts|audio|transcribe|realtime|search|image|embed|codex|-pro\b|deep-research/i;

/** The list's fast, cheap model: newest Haiku first (the list is newest-first per provider), then
 *  a "mini" / "nano" / "flash" class model, else the first one. */
export function fastModel(models: ModelOption[]): string | undefined {
  const part = (id: string) => id.slice(id.lastIndexOf("/") + 1);
  const usable = models.filter((m) => !SPECIAL.test(part(m.id)));
  // "gemini" must not count as "mini": the class word stands on its own
  for (const re of [/haiku/i, /(^|[-_ ])(mini|nano)\b/i, /flash/i]) {
    const hit = usable.find((m) => re.test(part(m.id)) || re.test(m.name));
    if (hit) return hit.id;
  }
  return (usable[0] ?? models[0])?.id;
}

export const bin = (name: string) => {
  for (const dir of [
    join(homedir(), ".local", "bin"),
    join(homedir(), ".bun", "bin"),
    "/usr/local/bin",
    "/usr/bin",
  ]) {
    if (existsSync(join(dir, name))) return join(dir, name);
  }
  return name;
};

const PROVIDER_ORDER = [
  "anthropic",
  "openai-codex",
  "openai",
  "google",
  "cursor",
  "ollama-cloud",
  "ollama",
];

/** omp's `--thinking` levels */
export const OMP_LEVELS = [
  "auto",
  "off",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
] as const;

function ompModels(): ModelList {
  const res = Bun.spawnSync([bin("omp"), "models", "--json"], {
    stdout: "pipe",
    stderr: "ignore",
    timeout: 40_000,
  });
  let models: ModelOption[] = [];
  try {
    const data = JSON.parse(res.stdout.toString()) as {
      models: Array<{
        provider: string;
        kind: string;
        selector: string;
        name: string;
        contextWindow?: number;
      }>;
    };
    models = data.models
      .filter((m) => m.kind === "chat")
      .map((m) => ({ id: m.selector, name: m.name, group: m.provider, context: m.contextWindow }));
  } catch {}
  const rank = (g: string) => PROVIDER_ORDER.indexOf(g) + 1 || 99;
  // newest version first, then the bigger model (Opus, Sonnet, Haiku …), dated snapshots last
  const version = (name: string) => (name.match(/\d+(\.\d+)?/)?.[0] ?? "0").split(".").map(Number);
  const family = (name: string) => {
    const i = ["opus", "sonnet", "haiku", "fable"].findIndex((f) => name.toLowerCase().includes(f));
    return i === -1 ? 9 : i;
  };
  models.sort((a, b) => {
    const byProvider = rank(a.group) - rank(b.group) || a.group.localeCompare(b.group);
    if (byProvider) return byProvider;
    const [a1 = 0, a2 = 0] = version(a.name);
    const [b1 = 0, b2 = 0] = version(b.name);
    return (
      b1 - a1 ||
      b2 - a2 ||
      family(a.name) - family(b.name) ||
      a.id.length - b.id.length ||
      a.name.localeCompare(b.name)
    );
  });
  return {
    kind: "omp",
    models,
    levels: [...OMP_LEVELS],
    levelName: "Thinking",
    canSwitch: true,
  };
}

function claudeModels(): ModelList {
  const models: ModelOption[] = [
    { id: "opus", name: "Opus (neuestes)", group: "Aliase" },
    { id: "sonnet", name: "Sonnet (neuestes)", group: "Aliase" },
    { id: "haiku", name: "Haiku (neuestes)", group: "Aliase" },
    { id: "fable", name: "Fable (neuestes)", group: "Aliase" },
    { id: "opusplan", name: "Opus planen, Sonnet ausführen", group: "Aliase" },
    { id: "claude-opus-5-5", name: "Claude Opus 5.5", group: "Modelle" },
    { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", group: "Modelle" },
    { id: "claude-haiku-5-5", name: "Claude Haiku 5.5", group: "Modelle" },
    { id: "claude-fable-5-1", name: "Claude Fable 5.1", group: "Modelle" },
  ];
  return {
    kind: "claude",
    models,
    levels: ["low", "medium", "high", "xhigh", "max"],
    levelName: "Effort",
    canSwitch: true,
  };
}

function codexModels(): ModelList {
  const res = Bun.spawnSync([bin("codex"), "debug", "models"], {
    stdout: "pipe",
    stderr: "ignore",
    timeout: 20_000,
  });
  const text = res.stdout.toString();
  let models: ModelOption[] = [];
  const levels = new Set<string>();
  try {
    const start = text.indexOf("{");
    const data = JSON.parse(text.slice(start)) as {
      models?: Array<{
        slug: string;
        display_name?: string;
        visibility?: string;
        supported_reasoning_levels?: Array<{ effort: string }>;
      }>;
    };
    for (const m of data.models ?? []) {
      if (m.visibility && m.visibility !== "list") continue;
      models.push({ id: m.slug, name: m.display_name ?? m.slug, group: "ChatGPT" });
      for (const l of m.supported_reasoning_levels ?? []) levels.add(l.effort);
    }
  } catch {
    models = [];
  }
  return {
    kind: "codex",
    models,
    levels: levels.size ? [...levels] : ["low", "medium", "high", "xhigh"],
    levelName: "Effort",
    // codex only offers an interactive picker for /model
    canSwitch: false,
  };
}

export function listModels(kind: string, refresh = false): ModelList {
  const dir = join(tmpdir(), "hollr-models");
  const file = join(dir, `${kind}.json`);
  if (!refresh) {
    try {
      const cached = JSON.parse(readFileSync(file, "utf8")) as { at: number; list: ModelList };
      if (Date.now() - cached.at < 600_000 && cached.list.models.length)
        return { ...cached.list, fast: fastModel(cached.list.models) };
    } catch {}
  }
  const list =
    kind === "omp"
      ? ompModels()
      : kind === "claude"
        ? claudeModels()
        : kind === "codex"
          ? codexModels()
          : undefined;
  if (!list) throw new Error(`Keine Modelle für ${kind}`);
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, JSON.stringify({ at: Date.now(), list }));
  } catch {}
  return { ...list, fast: fastModel(list.models) };
}

// ---- what a session Hollr starts itself runs on: omp's models, minus those whose quota is used up

/** One provider limit as `omp usage` reports it (spaces.ts usageLimits): `id` names the meter, `tier` a model
 *  family it alone counts (Anthropic's „Fable“). */
export interface ModelLimit {
  provider: string;
  id?: string;
  tier?: string;
  label: string;
  status?: string;
}

/** Cursor bills its own models („Cursor Models“, meter `…-auto`) apart from the others („Other Models“, `…-api`). */
const CURSOR_OWN = /^(composer|cursor-|default$|auto$)/;

/** Whether a limit counts the model: its provider's, narrowed by a tier or Cursor's two meters. */
function counts(limit: ModelLimit, model: ModelOption): boolean {
  if (limit.provider !== model.group) return false;
  const part = model.id.slice(model.id.lastIndexOf("/") + 1).toLowerCase();
  if (limit.tier) return part.includes(limit.tier.toLowerCase());
  if (limit.provider === "cursor" && limit.id?.endsWith("-auto")) return CURSOR_OWN.test(part);
  if (limit.provider === "cursor" && limit.id?.endsWith("-api")) return !CURSOR_OWN.test(part);
  return true;
}

/**
 * The models whose quota is not used up: a model is out while one of its meters is exhausted on every account that
 * reports it (omp moves to another account of the provider by itself).
 */
export function availableModels(models: readonly ModelOption[], limits: readonly ModelLimit[]): ModelOption[] {
  return models.filter((m) => {
    const meters = new Map<string, boolean>();
    for (const l of limits) {
      if (!counts(l, m)) continue;
      const key = `${l.id ?? l.label}\u0001${l.tier ?? ""}`;
      meters.set(key, (meters.get(key) ?? true) && l.status === "exhausted");
    }
    return ![...meters.values()].some(Boolean);
  });
}

/** Models a session can drive a skill with: chat models, not the fast class (Haiku, mini, nano, flash). */
const sessionClass = (m: ModelOption) => {
  const part = m.id.slice(m.id.lastIndexOf("/") + 1);
  return !SPECIAL.test(part) && !/haiku|(^|[-_ ])(mini|nano)\b|flash/i.test(`${part} ${m.name}`);
};

/** `provider/id`, the id alone, or its part after the provider, as the list names it. */
function inList(models: readonly ModelOption[], want: string): ModelOption | undefined {
  const lower = want.toLowerCase();
  const part = (id: string) => id.slice(id.lastIndexOf("/") + 1).toLowerCase();
  return models.find((m) => m.id === want) ?? models.find((m) => m.id.toLowerCase() === lower) ?? models.find((m) => part(m.id) === lower);
}

export interface SessionModel {
  /** what the session starts with; undefined when omp lists nothing usable (it then picks itself) */
  model?: string;
  /** the thinking level omp's configured default carries (`…:high`), when that default is the pick */
  level?: string;
  /** where omp goes when `model` hits a usage limit mid-run: the next usable models, other meters first */
  fallbacks: string[];
}

/**
 * The model of a session Hollr starts (grill, ticket, the session driving a Sandcastle run): the one asked for,
 * else omp's configured default (`modelRoles.default`) while its quota lasts, else the best usable one in the list's
 * order (Anthropic, OpenAI Codex, …, newest and biggest first). Never left to omp's own pick: that may be a provider
 * whose quota is used up (a Cursor-billed Opus stopped every run on workr).
 */
export function sessionModel(list: ModelList, limits: readonly ModelLimit[], asked: string | null, ompDefault: string | null): SessionModel {
  const usable = availableModels(list.models, limits).filter(sessionClass);
  const [defaultId = "", defaultLevel] = (ompDefault ?? "").split(/:(?=[a-z]+$)/);
  const preferred = asked ? undefined : defaultId ? inList(usable, defaultId) : undefined;
  const model = asked ?? preferred?.id ?? usable[0]?.id;
  // one per provider first, so a used-up provider does not take the whole chain down with it
  const rest = usable.filter((m) => m.id !== model);
  const firsts = rest.filter((m, i) => rest.findIndex((x) => x.group === m.group) === i);
  const fallbacks = [...firsts, ...rest.filter((m) => !firsts.includes(m))].slice(0, 3).map((m) => m.id);
  return { ...(model ? { model } : {}), ...(preferred && defaultLevel ? { level: defaultLevel } : {}), fallbacks };
}

/** omp's own config (`~/.omp/agent/config.yml`): its default model and whether it sets a default fallback chain. */
export function ompConfig(file = join(homedir(), ".omp", "agent", "config.yml")): { defaultModel: string | null; ownChain: boolean } {
  try {
    const cfg = Bun.YAML.parse(readFileSync(file, "utf8")) as {
      modelRoles?: { default?: unknown };
      retry?: { fallbackChains?: { default?: unknown } };
    } | null;
    const def = cfg?.modelRoles?.default;
    return { defaultModel: typeof def === "string" && def ? def : null, ownChain: cfg?.retry?.fallbackChains?.default !== undefined };
  } catch {
    return { defaultModel: null, ownChain: false };
  }
}

/**
 * An omp config overlay (`--config=<file>`) with the session's fallback chain; written once per chain under `dir`.
 * Null without fallbacks.
 */
export function fallbackOverlay(fallbacks: readonly string[], dir: string): string | null {
  if (!fallbacks.length) return null;
  const text = `# written by hollr: where a session goes when its model's quota runs out\nretry:\n  fallbackChains:\n    default:\n${fallbacks.map((m) => `      - ${m}\n`).join("")}`;
  const file = join(dir, `omp-fallback-${Bun.hash(text).toString(36)}.yml`);
  if (!existsSync(file)) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, text);
  }
  return file;
}

const SAFE = /^[\w./:@+-]{1,120}$/;
/** what a Sandcastle run config (`custom` agent) and its skill line accept as a model */
export const RUN_MODEL_RE = /^[\w.:/-]{1,80}$/;

/** CLI args to start an agent with a model / level. */
export function startArgs(kind: string, model?: string, level?: string): string[] {
  const args: string[] = [];
  if (model && !SAFE.test(model)) throw new Error("ungültiges Modell");
  if (level && !/^[a-z]{2,10}$/.test(level)) throw new Error("ungültige Stufe");
  if (kind === "omp") {
    if (model) args.push(`--model=${model}`);
    if (level) args.push(`--thinking=${level}`);
  } else if (kind === "claude") {
    if (model) args.push("--model", model);
    if (level) args.push("--effort", level);
  } else if (kind === "codex") {
    if (model) args.push("-m", model);
    if (level) args.push("-c", `model_reasoning_effort="${level}"`);
  }
  return args;
}

/** Slash command that switches the model in a running session. */
export function switchCommand(kind: string, model: string, level?: string): string {
  if (!SAFE.test(model)) throw new Error("ungültiges Modell");
  if (level && !/^[a-z]{2,10}$/.test(level)) throw new Error("ungültige Stufe");
  // session-only (/model would open omp's role hub and could persist)
  if (kind === "omp") return `/switch ${model}${level ? `:${level}` : ""}`;
  if (kind === "claude") return `/model ${model}`;
  throw new Error("Bei Codex geht der Wechsel nur über die Auswahl im Terminal (/model)");
}

/**
 * A model and level for a session Hollr starts itself (grill, JIRA ticket), checked against the agent's list;
 * German errors. A model is its id (`anthropic/claude-opus-5-5`) or the part after the provider
 * (`claude-opus-5-5`, the first provider in the list's order wins) and comes back as the id. An empty model list
 * (the CLI did not answer) checks the form only.
 */
export function checkModelChoice(
  list: ModelList,
  raw: { model?: unknown; level?: unknown },
): { model?: string; level?: string } {
  const out: { model?: string; level?: string } = {};
  const empty = (v: unknown) => v === undefined || v === null || v === "";
  if (!empty(raw.model)) {
    const want = String(raw.model);
    if (!SAFE.test(want)) throw new Error(`„${want}“ ist kein gültiges Modell.`);
    if (list.models.length) {
      const lower = want.toLowerCase();
      const part = (id: string) => id.slice(id.lastIndexOf("/") + 1).toLowerCase();
      const hit =
        list.models.find((m) => m.id === want) ??
        list.models.find((m) => m.id.toLowerCase() === lower) ??
        list.models.find((m) => part(m.id) === lower);
      if (!hit)
        throw new Error(
          `Modell „${want}“ gibt es für ${list.kind} auf diesem Rechner nicht (list_models zeigt die verfügbaren).`,
        );
      out.model = hit.id;
    } else out.model = want;
  }
  if (!empty(raw.level)) {
    const level = String(raw.level);
    if (!list.levels.includes(level))
      throw new Error(`Unbekannte Stufe „${level}“ für ${list.kind} (${list.levels.join(", ")}).`);
    out.level = level;
  }
  return out;
}
