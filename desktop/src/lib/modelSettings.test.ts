import { describe, expect, test } from "bun:test";
import { advisorValid, emptyModelLabel, levelChoices, levelLocked, modelAvailable, rolePatch } from "./modelSettings";

describe("rolePatch", () => {
  test("a level change carries the role's model along", () => {
    expect(rolePatch("grill", { model: "anthropic/claude-opus-5-5", level: null }, { level: "high" })).toEqual({
      models: { grill: { model: "anthropic/claude-opus-5-5", level: "high" } },
    });
  });
  test("a model change carries the role's level along", () => {
    expect(rolePatch("ticket", { model: null, level: "low" }, { model: "openai/gpt-5.1" })).toEqual({
      models: { ticket: { model: "openai/gpt-5.1", level: "low" } },
    });
  });
  test("empty choices clear the field, only the changed role is in the patch", () => {
    const patch = rolePatch("autoGrill", { model: "a/b", level: "high" }, { model: null });
    expect(patch).toEqual({ models: { autoGrill: { model: null, level: "high" } } });
    expect(rolePatch("autoGrill", { model: "a/b", level: "high" }, { level: "" })).toEqual({
      models: { autoGrill: { model: "a/b", level: null } },
    });
    expect("advisor" in patch).toBe(false);
  });
  test("build agents: no model, no level", () => {
    expect(rolePatch("sandcastleAgents", { model: "a/b", level: "high" }, { model: null })).toEqual({
      models: { sandcastleAgents: { model: null, level: null } },
    });
    expect(rolePatch("sandcastleAgents", { model: null, level: null }, { level: "high" })).toEqual({
      models: { sandcastleAgents: { model: null, level: null } },
    });
    expect(rolePatch("sandcastleAgents", { model: "a/b", level: null }, { level: "high" })).toEqual({
      models: { sandcastleAgents: { model: "a/b", level: "high" } },
    });
  });
});

test("levelLocked: only the build agents without a model", () => {
  expect(levelLocked("sandcastleAgents", { model: null, level: null })).toBe(true);
  expect(levelLocked("sandcastleAgents", { model: "a/b", level: null })).toBe(false);
  expect(levelLocked("sandcastleSession", { model: null, level: null })).toBe(false);
});

test("emptyModelLabel", () => {
  expect(emptyModelLabel("grill")).toBe("omp-Standard");
  expect(emptyModelLabel("sandcastleAgents")).toBe("Vorgabe des Projekts");
});

describe("modelAvailable", () => {
  const models = [{ id: "anthropic/claude-opus-5-5" }, { id: "openai/gpt-5.1" }];
  test("a stored model omp no longer lists is marked", () => {
    expect(modelAvailable(models, "anthropic/claude-opus-4-1")).toBe(false);
    expect(modelAvailable(models, "openai/gpt-5.1")).toBe(true);
  });
  test("nothing stored, or omp did not answer: nothing to mark", () => {
    expect(modelAvailable(models, null)).toBe(true);
    expect(modelAvailable([], "anthropic/claude-opus-4-1")).toBe(true);
  });
});

test("levelChoices keeps a stored level omp no longer lists", () => {
  expect(levelChoices(["low", "high"], "high")).toEqual(["low", "high"]);
  expect(levelChoices(["low", "high"], "ultra")).toEqual(["low", "high", "ultra"]);
  expect(levelChoices(["low", "high"], null)).toEqual(["low", "high"]);
});

test("advisorValid follows the gate's form", () => {
  for (const ok of ["", "openai/gpt-5.1-codex", "a:b_c.d/e-f", "x".repeat(60)]) expect(advisorValid(ok)).toBe(true);
  for (const bad of ["gpt 5", "modell!", "x".repeat(61), "ä"]) expect(advisorValid(bad)).toBe(false);
});
