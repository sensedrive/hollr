import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  availableModels,
  fallbackOverlay,
  type ModelLimit,
  type ModelList,
  OMP_LEVELS,
  ompConfig,
  sessionModel,
} from "../src/models";

const dir = mkdtempSync(join(tmpdir(), "hollr-models-test-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const m = (id: string, name = id) => ({ id, name, group: id.slice(0, id.indexOf("/")) });
// omp's order: Anthropic, OpenAI Codex, …, Cursor last
const list: ModelList = {
  kind: "omp",
  models: [
    m("anthropic/claude-opus-5-5", "Claude Opus 5.5"),
    m("anthropic/claude-haiku-5", "Claude Haiku 5"),
    m("openai-codex/gpt-6.1-sol", "GPT-6.1 Sol"),
    m("openai-codex/gpt-6.1-mini", "GPT-6.1 mini"),
    m("cursor/claude-opus-5-5", "Claude Opus 5.5 (Cursor)"),
    m("cursor/composer-2.5", "Composer 2.5"),
  ],
  levels: [...OMP_LEVELS],
  levelName: "Thinking",
  canSwitch: true,
};
// workr on 10.12.: Cursor's „Other Models“ used up, its own models and Codex fine
const workr: ModelLimit[] = [
  { provider: "cursor", id: "cursor:usd:individual-auto", label: "Cursor Models", status: "ok" },
  { provider: "cursor", id: "cursor:usd:individual-api", label: "Other Models", status: "exhausted" },
  { provider: "openai-codex", id: "openai-codex:primary", label: "5 hours", status: "ok" },
];
const ids = (limits: ModelLimit[]) => availableModels(list.models, limits).map((x) => x.id);

describe("availableModels", () => {
  test("Cursor's two meters: Claude via Cursor is out, Composer stays", () => {
    expect(ids(workr)).toEqual([
      "anthropic/claude-opus-5-5",
      "anthropic/claude-haiku-5",
      "openai-codex/gpt-6.1-sol",
      "openai-codex/gpt-6.1-mini",
      "cursor/composer-2.5",
    ]);
  });

  test("a provider limit counts all its models, a tier only its family; another account with quota keeps them", () => {
    const opus = [{ provider: "anthropic", id: "anthropic:7d", label: "Claude 7 Day", status: "exhausted" }];
    expect(ids(opus)).not.toContain("anthropic/claude-opus-5-5");
    expect(ids(opus)).not.toContain("anthropic/claude-haiku-5");
    expect(
      ids([{ provider: "anthropic", id: "anthropic:7d:haiku", tier: "haiku", label: "7 Day (Haiku)", status: "exhausted" }]),
    ).toContain("anthropic/claude-opus-5-5");
    expect(ids([...opus, { provider: "anthropic", id: "anthropic:7d", label: "Claude 7 Day", status: "ok" }])).toContain(
      "anthropic/claude-opus-5-5",
    );
  });
});

describe("sessionModel", () => {
  test("nothing configured: the first usable model of a session's class, the fallbacks one per provider first", () => {
    const codexOnly = [...workr, { provider: "anthropic", label: "Claude 7 Day", status: "exhausted" }];
    expect(sessionModel(list, codexOnly, null, null)).toEqual({
      model: "openai-codex/gpt-6.1-sol",
      fallbacks: ["cursor/composer-2.5"],
    });
  });

  test("omp's default while its quota lasts, with its level; else the best usable one", () => {
    expect(sessionModel(list, workr, null, "openai-codex/gpt-6.1-sol:high")).toEqual({
      model: "openai-codex/gpt-6.1-sol",
      level: "high",
      fallbacks: ["anthropic/claude-opus-5-5", "cursor/composer-2.5"],
    });
    // the default workr's omp fell back on: a Cursor-billed Opus whose quota is used up
    expect(sessionModel(list, workr, null, "cursor/claude-opus-5-5:high")).toMatchObject({
      model: "anthropic/claude-opus-5-5",
    });
    expect(sessionModel(list, workr, null, "cursor/claude-opus-5-5:high").level).toBeUndefined();
  });

  test("a chosen model is kept as chosen; the fallbacks leave it out", () => {
    expect(sessionModel(list, workr, "cursor/claude-opus-5-5", "anthropic/claude-opus-5-5:high")).toEqual({
      model: "cursor/claude-opus-5-5",
      fallbacks: ["anthropic/claude-opus-5-5", "openai-codex/gpt-6.1-sol", "cursor/composer-2.5"],
    });
  });

  test("an empty list: omp picks itself, no fallbacks", () => {
    expect(sessionModel({ ...list, models: [] }, [], null, "anthropic/claude-opus-5-5")).toEqual({ fallbacks: [] });
  });
});

describe("omp config and overlay", () => {
  test("reads the default model and whether omp has a default chain of its own", () => {
    const file = join(dir, "config.yml");
    writeFileSync(file, "modelRoles:\n  default: anthropic/claude-opus-5-5:high\nretry:\n  fallbackChains:\n    advisor:\n      - x/y\n");
    expect(ompConfig(file)).toEqual({ defaultModel: "anthropic/claude-opus-5-5:high", ownChain: false });
    writeFileSync(file, "retry:\n  fallbackChains:\n    default: []\n");
    expect(ompConfig(file)).toEqual({ defaultModel: null, ownChain: true });
    expect(ompConfig(join(dir, "missing.yml"))).toEqual({ defaultModel: null, ownChain: false });
  });

  test("the overlay is a config omp reads: the default chain in order; none without fallbacks", () => {
    const file = fallbackOverlay(["openai-codex/gpt-6.1-sol", "cursor/composer-2.5"], join(dir, "omp"));
    expect(file).not.toBeNull();
    expect(Bun.YAML.parse(readFileSync(file as string, "utf8"))).toEqual({
      retry: { fallbackChains: { default: ["openai-codex/gpt-6.1-sol", "cursor/composer-2.5"] } },
    });
    expect(fallbackOverlay(["openai-codex/gpt-6.1-sol", "cursor/composer-2.5"], join(dir, "omp"))).toBe(file);
    expect(fallbackOverlay([], join(dir, "omp"))).toBeNull();
  });
});
