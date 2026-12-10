import { describe, expect, test } from "bun:test";
import {
  advisorModel,
  advisorStart,
  agentOptions,
  agentsLevel,
  agentValue,
  askModels,
  builtAgent,
  choiceMark,
  choiceText,
  defaultFormConfig,
  grillRequest,
  grillRole,
  NO_ADVISOR,
  noPick,
  previewFacts,
  runConfigOn,
  runConfigPatch,
  sessionFields,
  startChoice,
  storedRunConfig,
  withAgent,
} from "./startmodels";
import type { MachineModels, MachineSettings, ModelList, Project, RunConfig, StoredRunConfig } from "./types";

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

  test("a machine that names its automatic model shows it instead of omp-Standard; a set model wins", () => {
    const auto = "anthropic/claude-opus-5-5";
    expect(choiceText(startChoice(m, grillRole("auto")), m.omp, auto)).toBe("automatisch: Claude Opus 5.5");
    expect(choiceText(startChoice(m, "sandcastleSession"), m.omp, auto)).toBe("automatisch: Claude Opus 5.5 · Thinking xhigh");
    expect(choiceText(startChoice(m, "grill"), m.omp, "openai-codex/gpt-5.5")).toBe("Claude Opus 5.5 · Thinking high");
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
  const g = { n: 7, key: "TENDR-1", mode: "interactive" as const };

  test("without a pick – also after „Zurück zur Vorgabe“ – neither model nor effort: the machine's setting applies", () => {
    expect(sessionFields(m, noPick())).toEqual({});
    expect(sessionFields(m, null)).toEqual({});
    expect(grillRequest(g, "", m, { model: "  ", effort: "" })).toEqual({ n: 7, key: "TENDR-1", mode: "interactive" });
  });

  test("a pick goes along as model / effort, each on its own", () => {
    expect(sessionFields(m, { model: " anthropic/claude-sonnet-5-5 ", effort: "low" })).toEqual({ model: "anthropic/claude-sonnet-5-5", effort: "low" });
    expect(sessionFields(m, { model: "", effort: "max" })).toEqual({ effort: "max" });
    expect(grillRequest({ ...g, mode: "auto" }, "openai/gpt-5.2", m, { model: "claude-sonnet-5-5", effort: "" })).toEqual({
      n: 7,
      key: "TENDR-1",
      mode: "auto",
      advisor: "openai/gpt-5.2",
      model: "claude-sonnet-5-5",
    });
  });

  test("a machine whose models are not known is never sent a pick", () => {
    expect(sessionFields(null, { model: "anthropic/claude-sonnet-5-5", effort: "low" })).toEqual({});
    expect(grillRequest({ ...g, mode: "auto" }, "", null, { model: "x", effort: "high" })).toEqual({ n: 7, key: "TENDR-1", mode: "auto" });
  });
});

describe("advisor", () => {
  const own = machine({}, "openai/gpt-5.2");
  const auto = { n: 7, key: null, mode: "auto" as const };

  test("a machine with an advisor offers it first, marked, and „ohne“ next to it", () => {
    expect(advisorStart(null, own)).toEqual({
      value: "",
      head: [
        { value: "", label: "openai/gpt-5.2 · Vorgabe dieses Rechners" },
        { value: NO_ADVISOR, label: "ohne" },
      ],
    });
  });

  test("the user's own remembered advisor wins", () => {
    expect(advisorStart("x/own", own).value).toBe("x/own");
  });

  test("no advisor on the machine, or its models unknown: only „ohne“, as before", () => {
    expect(advisorStart(null, machine())).toEqual({ value: "", head: [{ value: "", label: "ohne" }] });
    expect(advisorStart("x/own", null)).toEqual({ value: "x/own", head: [{ value: "", label: "ohne" }] });
  });

  test("the machine's advisor sends no field, „ohne“ next to it sends null, a model goes along", () => {
    expect(grillRequest(auto, "", own)).toEqual({ n: 7, key: null, mode: "auto" });
    expect(grillRequest(auto, NO_ADVISOR, own)).toEqual({ n: 7, key: null, mode: "auto", advisor: null });
    expect(grillRequest(auto, "x/own", own)).toEqual({ n: 7, key: null, mode: "auto", advisor: "x/own" });
  });

  test("„ohne“ on a machine without an advisor sends no field; an interactive grill never names one", () => {
    expect(grillRequest(auto, "", machine())).toEqual({ n: 7, key: null, mode: "auto" });
    expect(grillRequest({ ...auto, mode: "interactive" }, "x/own", own)).toEqual({ n: 7, key: null, mode: "interactive" });
    expect(advisorModel(NO_ADVISOR)).toBeNull();
    expect(advisorModel("x/own")).toBe("x/own");
  });
});

describe("asking a machine for its models", () => {
  const settings = machine().settings;
  /** answers per call, in order; an Error is a failed call */
  function calls(...answers: unknown[]) {
    const asked: boolean[] = [];
    const call = async (omp: boolean) => {
      asked.push(omp);
      const a = answers[asked.length - 1];
      if (a instanceof Error) throw a;
      return a;
    };
    return { asked, call };
  }

  test("settings with omp's list in one call", async () => {
    const c = calls({ settings, omp: OMP });
    expect(await askModels(c.call)).toEqual({ settings, omp: OMP });
    expect(c.asked).toEqual([true]);
  });

  test("not_allowed – as a reply or as a failure – is a hollr without the gate, and is not asked again", async () => {
    const reply = calls({ error: "not_allowed", hint: "hello | events" });
    expect(await askModels(reply.call)).toBe("no-gate");
    expect(reply.asked).toEqual([true]);
    expect(await askModels(calls(new Error("not_allowed")).call)).toBe("no-gate");
  });

  test("a timeout is not an old hollr: asked once more without the list, the settings come alone", async () => {
    const c = calls(new Error("Hollr antwortet nicht"), { settings });
    const answer = await askModels(c.call);
    expect(answer).toEqual({ settings });
    expect(c.asked).toEqual([true, false]);
    // defaults show, the pick has no suggestions
    expect(answer && answer !== "no-gate" ? choiceText(startChoice(answer, "grill"), answer.omp) : null).toBe("omp-Standard");
  });

  test("any other error retries the same way; nothing at all is no answer", async () => {
    expect(await askModels(calls({ error: "Unbekannte Operation „get“." }, { settings }).call)).toEqual({ settings });
    const none = calls(new Error("Hollr antwortet nicht"), new Error("Hollr antwortet nicht"));
    expect(await askModels(none.call)).toBeNull();
    expect(none.asked).toEqual([true, false]);
  });
});

describe("build agents of a run", () => {
  const own = machine({ sandcastleAgents: { model: "anthropic/claude-sonnet-5-5", level: "medium" } });
  const machineModel = { agent: "custom", provider: "omp", model: "anthropic/claude-sonnet-5-5" };
  const form = defaultFormConfig(PROJECT);

  test("nothing stored: no agent pinned – the machine's model builds, else the project's default agent", () => {
    expect(form).toEqual({ agent: null, parallel: 3, test: "none", split: "batch" });
    expect(runConfigOn(null, PROJECT, own)).toEqual({ ...machineModel, parallel: 3, test: "none", split: "batch" });
    const project: RunConfig = { agent: "opus", parallel: 3, test: "none", split: "batch" };
    expect(runConfigOn(null, PROJECT, machine())).toEqual(project);
    expect(runConfigOn(null, PROJECT, null)).toEqual(project);
  });

  test("`agent: null` from the gate reads as the machine's model, or the project's default agent where it has none", () => {
    const stored: StoredRunConfig = { agent: null, provider: null, model: null, parallel: 5, test: "video", split: "batch", branch: null };
    expect(runConfigOn(stored, PROJECT, own)).toEqual({ ...machineModel, parallel: 5, test: "video", split: "batch" });
    expect(runConfigOn(stored, PROJECT, machine())).toEqual({ agent: "opus", parallel: 5, test: "video", split: "batch" });
    expect(agentOptions(PROJECT.agents, stored, own).find((o) => o.value === agentValue(stored, PROJECT, own))?.label).toBe("Claude Sonnet 5.5 · Vorgabe dieses Rechners");
    expect(agentValue(stored, PROJECT, machine())).toBe("opus");
    expect(agentsLevel(builtAgent(stored, PROJECT, own), own)).toBe("medium");
  });

  test("a pinned agent stays what it is, whatever the machine's setting", () => {
    const stored: StoredRunConfig = { agent: "opus", provider: null, model: null, parallel: 2, test: "none", split: "batch", branch: null };
    expect(runConfigOn(stored, PROJECT, own)).toEqual({ agent: "opus", parallel: 2, test: "none", split: "batch" });
    expect(agentValue(stored, PROJECT, own)).toBe("opus");
    expect(agentsLevel(builtAgent(stored, PROJECT, own), own)).toBeNull();
  });

  test("the form offers the machine's model marked, next to the project's agents; picking it pins nothing", () => {
    const options = agentOptions(PROJECT.agents, form, own);
    expect(options.map((o) => [o.harness, o.label])).toEqual([
      ["claudeCode", "claude-opus-5-5"],
      ["omp", "gpt-5.2"],
      ["omp", "Claude Sonnet 5.5 · Vorgabe dieses Rechners"],
    ]);
    expect(options[2]?.agent).toBeNull();
    expect(withAgent({ ...form, agent: "opus" }, null)).toEqual(form);
  });

  test("a pinned custom agent stays selectable as itself; without known models only the project's agents", () => {
    const pinned: StoredRunConfig = { ...form, ...machineModel };
    const options = agentOptions(PROJECT.agents, pinned, own);
    expect(options.map((o) => o.label)).toEqual(["claude-opus-5-5", "gpt-5.2", "Claude Sonnet 5.5 · Vorgabe dieses Rechners", "Claude Sonnet 5.5"]);
    expect(options.find((o) => o.value === agentValue(pinned, PROJECT, own))?.agent).toEqual(machineModel);
    expect(agentOptions(PROJECT.agents, form, null).map((o) => o.value)).toEqual(["opus", "omp-gpt"]);
  });

  test("the machine's level goes with the machine's model only – filled in or pinned", () => {
    expect(agentsLevel(builtAgent(form, PROJECT, own), own)).toBe("medium");
    expect(agentsLevel(machineModel, own)).toBe("medium");
    expect(agentsLevel({ ...machineModel, model: "openai/gpt-5.2" }, own)).toBeNull();
    expect(agentsLevel({ agent: "opus" }, own)).toBeNull();
    expect(agentsLevel(builtAgent(form, PROJECT, null), null)).toBeNull();
  });

  test("the defaults entirely store nothing", () => {
    expect(storedRunConfig(form, PROJECT, false)).toBeNull();
  });

  test("a change of parallelism or test server alone stores no agent – the machine's model is not pinned", () => {
    expect(storedRunConfig({ ...form, parallel: 4 }, PROJECT, false)).toEqual({ parallel: 4, test: "none", split: "batch" });
    expect(storedRunConfig({ ...form, test: "note" }, PROJECT, false)).toEqual({ parallel: 3, test: "note", split: "batch" });
  });

  test("an agent the user picked is stored, also with the defaults around it; so is one that was stored", () => {
    expect(storedRunConfig(withAgent(form, { agent: "opus" }), PROJECT, false)).toEqual({ agent: "opus", parallel: 3, test: "none", split: "batch" });
    const pinned: StoredRunConfig = { agent: "custom", provider: "omp", model: "openai/gpt-5.2", parallel: 4, test: "none", split: "batch", branch: null };
    expect(storedRunConfig(pinned, PROJECT, false)).toEqual({ agent: "custom", provider: "omp", model: "openai/gpt-5.2", parallel: 4, test: "none", split: "batch" });
    expect(storedRunConfig(withAgent(pinned, { agent: "omp-gpt" }), PROJECT, false)).toEqual({ agent: "omp-gpt", parallel: 4, test: "none", split: "batch" });
  });

  test("a hollr without the settings gate gets a complete config, as before", () => {
    expect(storedRunConfig(form, PROJECT, true)).toEqual({ agent: "opus", parallel: 3, test: "none", split: "batch" });
    expect(runConfigPatch({ ...form, parallel: 4 }, PROJECT, true)).toEqual({ agent: "opus", parallel: 4, test: "none", split: "batch" });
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
