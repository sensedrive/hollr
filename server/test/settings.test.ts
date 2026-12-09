import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type ModelList, OMP_LEVELS } from "../src/models";
import { loadSettings, SETTINGS_FILE, type SettingsRequest, settings } from "../src/settings";

const saved = Bun.env.HOLLR_STATE_DIR;
const dir = mkdtempSync(join(tmpdir(), "hollr-settings-"));
const file = join(dir, SETTINGS_FILE);
let asked = 0;
const omp = (): ModelList => {
  asked++;
  return {
    kind: "omp",
    models: [
      { id: "anthropic/claude-opus-5-5", name: "Claude Opus 5.5", group: "anthropic" },
      { id: "openai-codex/gpt-5.5", name: "GPT-5.5", group: "openai-codex" },
      { id: "local/qwen@q4", name: "Qwen", group: "local" },
    ],
    levels: [...OMP_LEVELS],
    levelName: "Thinking",
    canSwitch: true,
  };
};
const call = (req: SettingsRequest, now?: number) => settings(req, omp, now);
const unset = { model: null, level: null };

beforeAll(() => {
  Bun.env.HOLLR_STATE_DIR = dir;
});
beforeEach(() => {
  rmSync(file, { force: true });
  asked = 0;
});
afterAll(() => {
  if (saved === undefined) delete Bun.env.HOLLR_STATE_DIR;
  else Bun.env.HOLLR_STATE_DIR = saved;
  rmSync(dir, { recursive: true, force: true });
});

describe("settings", () => {
  test("nothing stored: every role unset, omp's list only on request", () => {
    expect(call({ op: "get" })).toEqual({
      settings: {
        models: {
          grill: unset,
          autoGrill: unset,
          ticket: unset,
          sandcastleSession: unset,
          sandcastleAgents: unset,
        },
        advisor: null,
        updatedAt: null,
      },
    });
    expect(asked).toBe(0);
    expect(call({ op: "get", omp: true }).omp?.models).toHaveLength(3);
  });

  test("set is a patch per role: a model by name is stored by id, other roles stay", () => {
    const first = call(
      {
        op: "set",
        models: { grill: { model: "claude-opus-5-5", level: "high" }, autoGrill: { level: "xhigh" } },
        advisor: "gpt-5.5",
      },
      Date.parse("2026-12-08T10:00:00Z"),
    ).settings;
    expect(first.models.grill).toEqual({ model: "anthropic/claude-opus-5-5", level: "high" });
    expect(first.models.autoGrill).toEqual({ model: null, level: "xhigh" });
    expect(first.advisor).toBe("gpt-5.5");
    expect(first.updatedAt).toBe("2026-12-08T10:00:00.000Z");
    // one role replaced whole, the rest and the advisor untouched
    const second = call({ op: "set", models: { grill: { model: "openai-codex/gpt-5.5" } } }).settings;
    expect(second.models.grill).toEqual({ model: "openai-codex/gpt-5.5", level: null });
    expect(second.models.autoGrill).toEqual({ model: null, level: "xhigh" });
    expect(second.advisor).toBe("gpt-5.5");
    expect(loadSettings()).toEqual(second);
  });

  test("null or empty fields put a role back to the default, without asking omp", () => {
    call({ op: "set", models: { ticket: { model: "gpt-5.5" }, grill: { level: "low" } } });
    asked = 0;
    const s = call({
      op: "set",
      models: { ticket: null, grill: { model: "", level: null } },
      advisor: "",
    }).settings;
    expect(s.models.ticket).toEqual(unset);
    expect(s.models.grill).toEqual(unset);
    expect(s.advisor).toBeNull();
    expect(asked).toBe(0);
  });

  test("an unchanged patch writes nothing", () => {
    const at = Date.parse("2026-12-08T10:00:00Z");
    call({ op: "set", models: { grill: { level: "high" } } }, at);
    const again = call({ op: "set", models: { grill: { level: "high" } } }, at + 60_000).settings;
    expect(again.updatedAt).toBe("2026-12-08T10:00:00.000Z");
    // and a first patch that changes nothing creates no file
    rmSync(file);
    call({ op: "set", models: { grill: null } });
    expect(existsSync(file)).toBe(false);
  });

  test("refuses what omp does not offer, unknown roles, and build agents without a usable model", () => {
    const bad = (req: Record<string, unknown>) => () =>
      call({ op: "set", ...req } as SettingsRequest);
    expect(bad({ models: { grill: { model: "gpt-9" } } })).toThrow("gibt es für omp");
    expect(bad({ models: { grill: { level: "turbo" } } })).toThrow("Unbekannte Stufe");
    expect(bad({ models: { review: { level: "high" } } })).toThrow("Unbekannte Rolle „review“");
    expect(bad({ models: { sandcastleAgents: { level: "high" } } })).toThrow("braucht die Stufe");
    // a run config's model takes no `@`
    expect(bad({ models: { sandcastleAgents: { model: "local/qwen@q4" } } })).toThrow(
      "Bau-Agenten",
    );
    expect(bad({ advisor: "a b" })).toThrow("Advisor");
    expect(() => call({ op: "reset" } as unknown as SettingsRequest)).toThrow(
      "Unbekannte Operation „reset“",
    );
    // nothing of a refused patch is stored
    expect(existsSync(file)).toBe(false);
  });

  test("a damaged file reads as nothing stored", () => {
    call({ op: "set", models: { grill: { level: "high" } } });
    expect(JSON.parse(readFileSync(file, "utf8")).models.grill.level).toBe("high");
    writeFileSync(file, "{ not json");
    expect(loadSettings().models.grill).toEqual(unset);
  });
});
