/**
 * Pure logic of „this machine's models“ in the start forms (gate `settings`, Settings › Modelle in the apps): which
 * model and thinking level a grill or a run's session starts with on a machine and where that comes from, what a
 * start sends for a pick of its own, the advisor's start value, and the build agents a run form begins with.
 * A machine without the gate (older hollr) is `null` everywhere: the forms then show and send what they always did.
 */
import type { GrillMode, MachineModels, ModelList, ModelRole, Project, RunConfig, RunPreview, SessionFields, StartOverride } from "./types";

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

/** „Claude Opus 5.5 · Thinking high“, „omp-Standard · Thinking high“, „omp-Standard“ */
export function choiceText(c: Pick<StartChoice, "model" | "level">, omp?: ModelList): string {
  return [c.model ? modelName(c.model, omp) : OMP_DEFAULT, c.level ? `Thinking ${c.level}` : ""].filter(Boolean).join(" · ");
}

export const choiceMark = (c: StartChoice) => (c.source === "start" ? START_MARK : c.source === "machine" ? MACHINE_MARK : "");

/**
 * What a start carries for its session: only what was picked – without a pick neither field, so the server applies
 * the machine's setting. A machine without the gate is never sent one.
 */
export function sessionFields(m: MachineModels | null, pick: StartOverride | null | undefined): SessionFields {
  const model = pick?.model.trim();
  const effort = pick?.effort;
  return m ? { ...(model ? { model } : {}), ...(effort ? { effort } : {}) } : {};
}

/** The arguments of `grill-start`: the advisor only for an auto-grill, model and effort only when picked. */
export function grillRequest(
  g: { n: number; key: string | null; mode: GrillMode; advisor: string | null },
  m: MachineModels | null,
  pick?: StartOverride | null,
): { n: number; key: string | null; mode: GrillMode; advisor: string | null } & SessionFields {
  return { n: g.n, key: g.key, mode: g.mode, advisor: g.mode === "auto" ? g.advisor || null : null, ...sessionFields(m, pick) };
}

/**
 * The advisor field of the grill block. `value`: the user's own remembered advisor, else "" – the empty choice. On a
 * machine with an advisor of its own that choice is the machine's (the server gives it to an auto-grill that names
 * none) and is labelled so; everywhere else it reads „ohne“.
 */
export function advisorStart(remembered: string | null, m: MachineModels | null): { value: string; emptyLabel: string } {
  const machine = m?.settings.advisor;
  return { value: remembered ?? "", emptyLabel: machine ? `${machine} · ${MACHINE_MARK}` : "ohne" };
}

// ---- the build agents of a run

type AgentFields = Pick<RunConfig, "agent" | "provider" | "model">;

/** The machine's build-agent model as a run config's agent; null: none set – the project's default agent builds. */
export function machineAgent(m: MachineModels | null): AgentFields | null {
  const model = m?.settings.models.sandcastleAgents.model;
  return model ? { agent: "custom", provider: "omp", model } : null;
}

/** The settings a start uses while the machine stores none for the project – the server's own fill-in. */
export function defaultRunConfig(p: Pick<Project, "defaults"> | undefined, m: MachineModels | null): RunConfig {
  return { ...(machineAgent(m) ?? { agent: p?.defaults.agent ?? "" }), parallel: p?.defaults.parallel ?? 1, test: "none", split: "batch" };
}

const sameAgent = (a: AgentFields, b: AgentFields) => a.agent === b.agent && (a.agent !== "custom" || (a.provider === b.provider && a.model === b.model));

/**
 * The thinking level the build agents get: the setting's, exactly while the config builds with the setting's model
 * (filled in or stored); another agent or another model gets none.
 */
export function agentsLevel(cfg: AgentFields, m: MachineModels | null): string | null {
  const own = machineAgent(m);
  return own && sameAgent(cfg, own) ? (m?.settings.models.sandcastleAgents.level ?? null) : null;
}

/**
 * What „Übernehmen“ stores: null while the form is the machine's fill-in – the run then follows a later change of
 * the setting – else the config as picked, which pins it. A machine without a build-agent model stores every config,
 * as before.
 */
export function storedRunConfig(cfg: RunConfig, p: Pick<Project, "defaults"> | undefined, m: MachineModels | null): RunConfig | null {
  if (!machineAgent(m)) return cfg;
  const fill = defaultRunConfig(p, m);
  return sameAgent(cfg, fill) && cfg.parallel === fill.parallel && cfg.test === fill.test && !cfg.branch ? null : cfg;
}

export interface AgentOption {
  /** the select's value */
  value: string;
  label: string;
  /** the „Agent“ chip it belongs to */
  harness: string;
  /** what it puts into the run config */
  agent: AgentFields;
}

/** The select value of a config's agent: the project agent's key, a custom agent by provider and model. */
export const agentValue = (a: AgentFields) => (a.agent === "custom" ? `custom\u0001${a.provider ?? ""}\u0001${a.model ?? ""}` : a.agent);

/**
 * The agents of the run form: the project's, the machine's build-agent model (marked „Vorgabe dieses Rechners“) and –
 * so the form always shows what is stored – a stored custom agent that is neither.
 */
export function agentOptions(agents: Project["agents"], cfg: AgentFields, m: MachineModels | null): AgentOption[] {
  const out: AgentOption[] = agents.map((a) => ({ value: a.key, label: a.model || a.label, harness: a.harness, agent: { agent: a.key } }));
  const add = (agent: AgentFields, label: string) => {
    const value = agentValue(agent);
    if (!out.some((o) => o.value === value)) out.push({ value, label, harness: agent.provider ?? "", agent });
  };
  const own = machineAgent(m);
  if (own) add(own, `${modelName(own.model ?? "", m?.omp)} · ${MACHINE_MARK}`);
  if (cfg.agent === "custom" && cfg.model) add({ agent: "custom", provider: cfg.provider, model: cfg.model }, modelName(cfg.model, m?.omp));
  return out;
}

/** The config with another agent: a project agent drops the custom agent's provider and model. */
export function withAgent(cfg: RunConfig, a: AgentFields): RunConfig {
  const { provider: _provider, model: _model, ...rest } = cfg;
  return { ...rest, ...a };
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
