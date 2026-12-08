import { describe, expect, test } from "bun:test";
import {
  advisorStart,
  agentOptions,
  agentsLevel,
  agentValue,
  choiceMark,
  choiceText,
  defaultRunConfig,
  grillRequest,
  grillRole,
  previewFacts,
  sessionFields,
  startChoice,
  storedRunConfig,
  withAgent,
} from "./startmodels";
import type { MachineModels, MachineSettings, ModelList, Project, RunConfig } from "./types";

const OMP: ModelList = {
  kind: "omp",
  models: [
    { id: "anthropic/claude-opus-5-5", name: "Claude Opus 5.5", group: "anthropic" },
    { id: "anthropic/claude-sonnet-5-5", name: "Claude Sonnet 5.5", group: "anthropic" },
  ],
  levels: ["auto", "off", "minimal", "low", "medium", "high", "xhigh", "max"],
  levelName: "Thinking",
  canSwitch: true,
};

const UNSET = { model: null, level: null };

/** A machine's answer; roles left out are not set. */
function machine(models: Partial<MachineSettings["models"]> = {}, advisor: string | null = null): MachineModels {
  return {
    settings: { models: { grill: UNSET, autoGrill: UNSET, ticket: UNSET, sandcastleSession: UNSET, sandcastleAgents: UNSET, ...models }, advisor, updatedAt: null },
    omp: OMP,
  };
}

const PROJECT: Pick<Project, "defaults" | "agents"> = {
  defaults: { agent: "opus", parallel: 3 },
  agents: [
    { key: "opus", label: "Claude Code · Opus", harness: "claudeCode", model: "claude-opus-5-5" },
    { key: "omp-gpt", label: "omp · GPT", harness: "omp", model: "gpt-5.2" },
  ],
};

describe("what a start form shows for a machine and mode", () => {
  const m = machine({ grill: { model: "anthropic/claude-opus-5-5", level: "high" }, sandcastleSession: { model: null, level: "xhigh" } });

  test("the machine's setting is the default of its role, marked as the machine's", () => {
    const c = startChoice(m, grillRole("interactive"));
    expect(c).toEqual({ model: "anthropic/claude-opus-5-5", level: "high", source: "machine" });
    expect(choiceText(c, m.omp)).toBe("Claude Opus 5.5 · Thinking high");
    expect(choiceMark(c)).toBe("Vorgabe dieses Rechners");
  });

  test("a role without a setting starts with omp's default – each mode has its own role", () => {
    const c = startChoice(m, grillRole("auto"));
    expect(c).toEqual({ model: null, level: null, source: "omp" });
    expect(choiceText(c, m.omp)).toBe("omp-Standard");
    expect(choiceMark(c)).toBe("");
  });

  test("a level alone keeps omp's model", () => {
    const c = startChoice(m, "sandcastleSession");
    expect(choiceText(c, m.omp)).toBe("omp-Standard · Thinking xhigh");
    expect(choiceMark(c)).toBe("Vorgabe dieses Rechners");
  });

  test("a pick replaces only its own field and marks the start", () => {
    const model = startChoice(m, "grill", { model: "anthropic/claude-sonnet-5-5", effort: "" });
    expect(model).toEqual({ model: "anthropic/claude-sonnet-5-5", level: "high", source: "start" });
    expect(choiceMark(model)).toBe("nur dieser Start");
    expect(startChoice(m, "grill", { model: "", effort: "low" })).toEqual({ model: "anthropic/claude-opus-5-5", level: "low", source: "start" });
  });

  test("a typed model reads by omp's name once it names one, as typed until then", () => {
    expect(choiceText({ model: "claude-son", level: null }, OMP)).toBe("claude-son");
    expect(choiceText({ model: "Claude-Sonnet-5-5", level: null }, OMP)).toBe("Claude Sonnet 5.5");
    expect(choiceText({ model: "ANTHROPIC/claude-opus-5-5", level: "low" }, OMP)).toBe("Claude Opus 5.5 · Thinking low");
  });
});

describe("what a start sends", () => {
  const m = machine({ grill: { model: "anthropic/claude-opus-5-5", level: "high" } });
  const g = { n: 7, key: "TENDR-1", mode: "interactive" as const, advisor: "openai/gpt-5.2" };

  test("without a pick neither model nor effort – the server applies the machine's setting", () => {
    expect(sessionFields(m, { model: "", effort: "" })).toEqual({});
    expect(sessionFields(m, null)).toEqual({});
    expect(grillRequest(g, m, { model: "  ", effort: "" })).toEqual({ n: 7, key: "TENDR-1", mode: "interactive", advisor: null });
  });

  test("a pick goes along as model / effort, each on its own", () => {
    expect(sessionFields(m, { model: " anthropic/claude-sonnet-5-5 ", effort: "low" })).toEqual({ model: "anthropic/claude-sonnet-5-5", effort: "low" });
    expect(sessionFields(m, { model: "", effort: "max" })).toEqual({ effort: "max" });
    expect(grillRequest({ ...g, mode: "auto" }, m, { model: "claude-sonnet-5-5", effort: "" })).toEqual({
      n: 7,
      key: "TENDR-1",
      mode: "auto",
      advisor: "openai/gpt-5.2",
      model: "claude-sonnet-5-5",
    });
  });

  test("a machine without the gate is never sent a pick", () => {
    expect(sessionFields(null, { model: "anthropic/claude-sonnet-5-5", effort: "low" })).toEqual({});
    expect(grillRequest({ ...g, mode: "auto", advisor: null }, null, { model: "x", effort: "high" })).toEqual({ n: 7, key: "TENDR-1", mode: "auto", advisor: null });
  });
});

describe("advisor default", () => {
  test("no advisor of the user's own: the empty choice is the machine's advisor", () => {
    expect(advisorStart(null, machine({}, "openai/gpt-5.2"))).toEqual({ value: "", emptyLabel: "openai/gpt-5.2 · Vorgabe dieses Rechners" });
  });

  test("the user's own remembered advisor wins", () => {
    expect(advisorStart("x/own", machine({}, "openai/gpt-5.2")).value).toBe("x/own");
  });

  test("no advisor on the machine, or no gate: „ohne“ as before", () => {
    expect(advisorStart(null, machine())).toEqual({ value: "", emptyLabel: "ohne" });
    expect(advisorStart("x/own", null)).toEqual({ value: "x/own", emptyLabel: "ohne" });
  });
});

describe("build agents of a run", () => {
  const own = machine({ sandcastleAgents: { model: "anthropic/claude-sonnet-5-5", level: "medium" } });
  const fill: RunConfig = { agent: "custom", provider: "omp", model: "anthropic/claude-sonnet-5-5", parallel: 3, test: "none", split: "batch" };

  test("nothing stored: the machine's model as custom / omp instead of the project's default agent", () => {
    expect(defaultRunConfig(PROJECT, own)).toEqual(fill);
  });

  test("no model on the machine, or no gate: the project's default agent", () => {
    const project: RunConfig = { agent: "opus", parallel: 3, test: "none", split: "batch" };
    expect(defaultRunConfig(PROJECT, machine())).toEqual(project);
    expect(defaultRunConfig(PROJECT, null)).toEqual(project);
  });

  test("the form offers the machine's model marked, next to the project's agents", () => {
    const options = agentOptions(PROJECT.agents, fill, own);
    expect(options.map((o) => [o.harness, o.label])).toEqual([
      ["claudeCode", "claude-opus-5-5"],
      ["omp", "gpt-5.2"],
      ["omp", "Claude Sonnet 5.5 · Vorgabe dieses Rechners"],
    ]);
    expect(options.find((o) => o.value === agentValue(fill))?.agent).toEqual({ agent: "custom", provider: "omp", model: "anthropic/claude-sonnet-5-5" });
  });

  test("a stored custom agent that is not the machine's stays selectable; without the gate only the project's agents", () => {
    const stored: RunConfig = { ...fill, model: "openai/gpt-5.2" };
    expect(agentOptions(PROJECT.agents, stored, own).map((o) => o.label)).toEqual(["claude-opus-5-5", "gpt-5.2", "Claude Sonnet 5.5 · Vorgabe dieses Rechners", "openai/gpt-5.2"]);
    expect(agentOptions(PROJECT.agents, { agent: "opus" }, null).map((o) => o.value)).toEqual(["opus", "omp-gpt"]);
  });

  test("the machine's level goes with the machine's model only", () => {
    expect(agentsLevel(fill, own)).toBe("medium");
    const tuned: RunConfig = { ...fill, parallel: 5, test: "video" };
    expect(agentsLevel(tuned, own)).toBe("medium");
    expect(agentsLevel({ ...fill, model: "openai/gpt-5.2" }, own)).toBeNull();
    expect(agentsLevel({ agent: "opus" }, own)).toBeNull();
    expect(agentsLevel(fill, null)).toBeNull();
  });

  test("an untouched form stores nothing, so the run follows the setting; a change stores the config", () => {
    expect(storedRunConfig(fill, PROJECT, own)).toBeNull();
    const changed = { ...fill, parallel: 4 };
    expect(storedRunConfig(changed, PROJECT, own)).toBe(changed);
    const other = withAgent(fill, { agent: "opus" });
    expect(other).toEqual({ agent: "opus", parallel: 3, test: "none", split: "batch" });
    expect(storedRunConfig(other, PROJECT, own)).toBe(other);
  });

  test("a machine without a build-agent model stores every config, as before", () => {
    const project: RunConfig = { agent: "opus", parallel: 3, test: "none", split: "batch" };
    expect(storedRunConfig(project, PROJECT, machine())).toBe(project);
    expect(storedRunConfig(project, PROJECT, null)).toBe(project);
  });
});

describe("„Befehl anzeigen“", () => {
  test("names the session and the build agents the gate resolved", () => {
    expect(
      previewFacts(
        { session: { model: "anthropic/claude-opus-5-5", level: "xhigh" }, agents: { agent: "custom", provider: "omp", model: "anthropic/claude-sonnet-5-5", thinking: "medium" } },
        PROJECT.agents,
        OMP,
      ),
    ).toEqual([
      { label: "Lauf-Sitzung", text: "Claude Opus 5.5 · Thinking xhigh" },
      { label: "Bau-Agenten", text: "omp · Claude Sonnet 5.5 · Thinking medium" },
    ]);
  });

  test("an empty session is omp's default, a project agent reads by its label", () => {
    expect(previewFacts({ session: {}, agents: { agent: "opus", provider: null, model: null, thinking: null } }, PROJECT.agents, OMP)).toEqual([
      { label: "Lauf-Sitzung", text: "omp-Standard" },
      { label: "Bau-Agenten", text: "Claude Code · Opus" },
    ]);
  });

  test("an older hollr reports neither: only the command", () => {
    expect(previewFacts({}, PROJECT.agents)).toEqual([]);
  });
});
