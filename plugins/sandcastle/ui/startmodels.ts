/**
 * Pure logic of „this machine's models“ in the start forms (gate `settings`, Settings › Modelle in the apps): which
 * model and thinking level a grill or a run's session starts with on a machine and where that comes from, what a
 * start sends for a pick of its own, the advisor's choices, and the build agents a run form shows and stores.
 * A machine whose models are not known is `null` everywhere: its forms have no model rows and send no pick.
 */
import type {
  GrillMode,
  GrillStart,
  MachineModels,
  ModelList,
  ModelRole,
  Project,
  RunConfig,
  RunConfigPatch,
  RunPreview,
  SessionFields,
  StartOverride,
  StoredRunConfig,
} from "./types";

/** The roles whose session the board starts. */
export type SessionRole = Exclude<ModelRole, "ticket" | "sandcastleAgents">;

export const grillRole = (mode: GrillMode): SessionRole => (mode === "auto" ? "autoGrill" : "grill");

export const MACHINE_MARK = "Vorgabe dieses Rechners";
export const START_MARK = "nur dieser Start";
export const OMP_DEFAULT = "omp-Standard";

export const noPick = (): StartOverride => ({ model: "", effort: "" });

export interface StartChoice {
  model: string | null;
  level: string | null;
  /** where it comes from: a pick for this start, the machine's setting, or neither – omp's own default */
  source: "start" | "machine" | "omp";
}

/** What a session of `role` starts with on the machine: per field the pick for this start, else the setting. */
export function startChoice(m: MachineModels, role: SessionRole, pick?: StartOverride | null): StartChoice {
  const own = m.settings.models[role];
  const model = pick?.model.trim() || own.model;
  const level = pick?.effort || own.level;
  return { model, level, source: pick?.model.trim() || pick?.effort ? "start" : model || level ? "machine" : "omp" };
}

/**
 * A model as the forms name it: omp's name for what was given – an id, or as the server reads a typed model, the id
 * in any case or its part after the provider – else what was given.
 */
export function modelName(model: string, omp?: ModelList): string {
  const list = omp?.models ?? [];
  const lower = model.toLowerCase();
  const hit =
    list.find((x) => x.id === model) ?? list.find((x) => x.id.toLowerCase() === lower) ?? list.find((x) => x.id.slice(x.id.lastIndexOf("/") + 1).toLowerCase() === lower);
  return hit?.name ?? model;
}

/**
 * „Claude Opus 5.5 · Thinking high“, „omp-Standard · Thinking high“, „omp-Standard“. `auto`: the model the machine
 * starts a session without one on (its omp default while the quota lasts, else the best usable one) – „automatisch:
 * GPT-6.1 Sol“ instead of omp-Standard.
 */
export function choiceText(c: Pick<StartChoice, "model" | "level">, omp?: ModelList, auto?: string | null): string {
  const model = c.model ? modelName(c.model, omp) : auto ? `automatisch: ${modelName(auto, omp)}` : OMP_DEFAULT;
  return [model, c.level ? `Thinking ${c.level}` : ""].filter(Boolean).join(" · ");
}

export const choiceMark = (c: StartChoice) => (c.source === "start" ? START_MARK : c.source === "machine" ? MACHINE_MARK : "");

/**
 * What a start carries for its session: only what was picked – without a pick („Zurück zur Vorgabe“) neither field,
 * so the server applies the machine's setting. A machine whose models are not known is never sent one.
 */
export function sessionFields(m: MachineModels | null, pick: StartOverride | null | undefined): SessionFields {
  const model = pick?.model.trim();
  const effort = pick?.effort;
  return m ? { ...(model ? { model } : {}), ...(effort ? { effort } : {}) } : {};
}

// ---- the `settings` call

/** `no-gate`: the machine's hollr has no `settings` gate – its forms are the ones from before it. null: no answer. */
export type ModelsAnswer = MachineModels | "no-gate" | null;

/** What one answer of `gate settings` says – the reply, or the error of a failed call. */
function readSettings(reply: unknown): ModelsAnswer {
  if (reply instanceof Error) return reply.message.includes("not_allowed") ? "no-gate" : null;
  if (!reply || typeof reply !== "object") return null;
  const r = reply as Partial<MachineModels> & { error?: unknown };
  if (r.error === "not_allowed") return "no-gate";
  return r.settings?.models ? { settings: r.settings, ...(r.omp ? { omp: r.omp } : {}), ...(r.auto ? { auto: r.auto } : {}) } : null;
}

/**
 * Asks a machine for its models through `call` (`omp`: with omp's list). Only `not_allowed` means a hollr without
 * the gate. A timeout or any other failure is asked once more without the list – a cold `omp models` is what can
 * take long – and then answers the settings alone; null when that fails too.
 */
export async function askModels(call: (omp: boolean) => Promise<unknown>): Promise<ModelsAnswer> {
  for (const omp of [true, false]) {
    const answer = readSettings(await call(omp).catch((err: unknown) => (err instanceof Error ? err : new Error(String(err)))));
    if (answer) return answer;
  }
  return null;
}

// ---- the advisor of an auto-grill

/** The advisor field's value for „ohne“ where the machine has an advisor of its own; no model id reads like it. */
export const NO_ADVISOR = "(ohne)";

/**
 * The advisor field of the grill block. `value`: the user's own remembered advisor, else "" – the first choice. On a
 * machine with an advisor of its own that choice is the machine's, labelled so, and „ohne“ is a second one;
 * everywhere else the first choice is „ohne“.
 */
export function advisorStart(remembered: string | null, m: MachineModels | null): { value: string; head: { value: string; label: string }[] } {
  const machine = m?.settings.advisor;
  return {
    value: remembered ?? "",
    head: machine
      ? [
          { value: "", label: `${machine} · ${MACHINE_MARK}` },
          { value: NO_ADVISOR, label: "ohne" },
        ]
      : [{ value: "", label: "ohne" }],
  };
}

/** The model an advisor choice names; null for the two that name none. */
export const advisorModel = (choice: string) => (choice && choice !== NO_ADVISOR ? choice : null);

/**
 * The arguments of `grill-start`. `advisor` – the field's choice, for an auto-grill only: a model goes along, „ohne“
 * on a machine with an advisor of its own as null, the first choice not at all (the machine's advisor, or none).
 * Model and effort only when picked.
 */
export function grillRequest(g: Pick<GrillStart, "n" | "key" | "mode">, advisor: string, m: MachineModels | null, pick?: StartOverride | null): GrillStart & SessionFields {
  const own = g.mode !== "auto" || !advisor ? {} : { advisor: advisorModel(advisor) };
  return { n: g.n, key: g.key, mode: g.mode, ...own, ...sessionFields(m, pick) };
}

// ---- the build agents of a run

type AgentFields = Pick<RunConfig, "agent" | "provider" | "model">;
type Defaults = Pick<Project, "defaults"> | undefined;

/** The machine's build-agent model as a run config's agent; null: none set – the project's default agent builds. */
export function machineAgent(m: MachineModels | null): AgentFields | null {
  const model = m?.settings.models.sandcastleAgents.model;
  return model ? { agent: "custom", provider: "omp", model } : null;
}

/** The run settings of a machine that stores none: no agent pinned, the project's parallelism, nothing after the PR. */
export function defaultFormConfig(p: Defaults): StoredRunConfig {
  return { agent: null, parallel: p?.defaults.parallel ?? 1, test: "none", split: "batch" };
}

/**
 * The agent a config builds with: its own, else – `agent: null`, not pinned – what every start fills in: the
 * machine's build-agent model, else the project's default agent.
 */
export function builtAgent(cfg: Pick<StoredRunConfig, "agent" | "provider" | "model">, p: Defaults, m: MachineModels | null): AgentFields {
  if (!cfg.agent) return machineAgent(m) ?? { agent: p?.defaults.agent ?? "" };
  return cfg.agent === "custom" ? { agent: "custom", provider: cfg.provider ?? undefined, model: cfg.model ?? undefined } : { agent: cfg.agent };
}

/** The settings a start uses on a machine – its stored ones, else the defaults – with the agent it builds with. */
export function runConfigOn(stored: StoredRunConfig | null | undefined, p: Defaults, m: MachineModels | null): RunConfig {
  const cfg = stored ?? defaultFormConfig(p);
  return { ...builtAgent(cfg, p, m), parallel: cfg.parallel, test: cfg.test, split: cfg.split, ...(cfg.branch ? { branch: cfg.branch } : {}) };
}

const sameAgent = (a: AgentFields, b: AgentFields) => a.agent === b.agent && (a.agent !== "custom" || (a.provider === b.provider && a.model === b.model));

/**
 * The thinking level the build agents get: the setting's, exactly while the run builds with the setting's model
 * (filled in or pinned); another agent or another model gets none.
 */
export function agentsLevel(built: AgentFields, m: MachineModels | null): string | null {
  const own = machineAgent(m);
  return own && sameAgent(built, own) ? (m?.settings.models.sandcastleAgents.level ?? null) : null;
}

/**
 * The form's settings as the gate takes them (`queue-set`, `preview`): without an agent unless one is pinned – the
 * user picked it in the form, or it was stored – so parallelism or the test server never pin the machine's model.
 * `legacy` (a hollr without the `settings` gate wants a complete config): the agent it builds with, as before.
 */
export function runConfigPatch(cfg: StoredRunConfig, p: Defaults, legacy: boolean): RunConfigPatch {
  const rest = { parallel: cfg.parallel, test: cfg.test, split: cfg.split, ...(cfg.branch ? { branch: cfg.branch } : {}) };
  return cfg.agent || legacy ? { ...builtAgent(cfg, p, null), ...rest } : rest;
}

/** What „Übernehmen“ stores: null while the form is the defaults entirely (not for `legacy`), else `runConfigPatch`. */
export function storedRunConfig(cfg: StoredRunConfig, p: Defaults, legacy: boolean): RunConfigPatch | null {
  const d = defaultFormConfig(p);
  return !legacy && !cfg.agent && cfg.parallel === d.parallel && cfg.test === d.test && !cfg.branch ? null : runConfigPatch(cfg, p, legacy);
}

export interface AgentOption {
  /** the select's value */
  value: string;
  label: string;
  /** the „Agent“ chip it belongs to */
  harness: string;
  /** what picking it pins; null: nothing – the choice that follows the machine's build-agent model */
  agent: AgentFields | null;
}

/** the select value of the choice that follows the machine's build-agent model */
const FOLLOW = "";
const customValue = (a: Pick<StoredRunConfig, "provider" | "model">) => `custom\u0001${a.provider ?? ""}\u0001${a.model ?? ""}`;

/**
 * The select value of the form's settings: a pinned agent by its key (a custom one by provider and model); not
 * pinned, the machine's choice where the machine has a build-agent model, else the project's default agent.
 */
export function agentValue(cfg: Pick<StoredRunConfig, "agent" | "provider" | "model">, p: Defaults, m: MachineModels | null): string {
  if (!cfg.agent) return machineAgent(m) ? FOLLOW : (p?.defaults.agent ?? "");
  return cfg.agent === "custom" ? customValue(cfg) : cfg.agent;
}

/**
 * The agents of the run form: the project's, the machine's build-agent model (marked „Vorgabe dieses Rechners“ –
 * picking it pins nothing) and, so the form always shows what is stored, a pinned custom agent.
 */
export function agentOptions(agents: Project["agents"], cfg: Pick<StoredRunConfig, "agent" | "provider" | "model">, m: MachineModels | null): AgentOption[] {
  const out: AgentOption[] = agents.map((a) => ({ value: a.key, label: a.model || a.label, harness: a.harness, agent: { agent: a.key } }));
  const own = machineAgent(m);
  if (own) out.push({ value: FOLLOW, label: `${modelName(own.model ?? "", m?.omp)} · ${MACHINE_MARK}`, harness: "omp", agent: null });
  if (cfg.agent === "custom" && cfg.model)
    out.push({ value: customValue(cfg), label: modelName(cfg.model, m?.omp), harness: cfg.provider ?? "", agent: { agent: "custom", provider: cfg.provider ?? undefined, model: cfg.model } });
  return out;
}

/** The form's settings with a picked choice: pinned to its agent, or – the machine's choice – to none. */
export function withAgent(cfg: StoredRunConfig, a: AgentFields | null): StoredRunConfig {
  const { provider: _provider, model: _model, ...rest } = cfg;
  return a ? { ...rest, ...a } : { ...rest, agent: null };
}

/** „omp · Claude Sonnet 5.5“ for a custom agent, else the project agent's label. */
export function agentText(a: { agent: string; provider?: string | null; model?: string | null }, agents: Project["agents"], omp?: ModelList): string {
  return a.agent === "custom" ? `${a.provider ?? ""} · ${modelName(a.model ?? "", omp)}` : (agents.find((x) => x.key === a.agent)?.label ?? a.agent);
}

/**
 * What „Befehl anzeigen“ shows with the command: the run's session and its build agents as the gate's `preview`
 * resolved them. Empty with a hollr that reports neither.
 */
export function previewFacts(r: Pick<RunPreview, "session" | "agents">, agents: Project["agents"], omp?: ModelList): { label: string; text: string }[] {
  const out: { label: string; text: string }[] = [];
  if (r.session) out.push({ label: "Lauf-Sitzung", text: choiceText({ model: r.session.model ?? null, level: r.session.level ?? null }, omp) });
  if (r.agents) out.push({ label: "Bau-Agenten", text: [agentText(r.agents, agents, omp), r.agents.thinking ? `Thinking ${r.agents.thinking}` : ""].filter(Boolean).join(" · ") });
  return out;
}
