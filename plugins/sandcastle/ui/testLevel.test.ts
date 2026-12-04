import { describe, expect, test } from "bun:test";
import { hasStep, toggleStep } from "./testLevel";

describe("Nach dem PR: Testserver → Testnotiz → Video", () => {
  test("switching a step on takes the steps below along", () => {
    expect(toggleStep("none", "video")).toBe("video");
    expect(toggleStep("none", "instructions")).toBe("instructions");
    expect(toggleStep("note", "instructions")).toBe("instructions");
  });

  test("switching a step off drops the steps above with it", () => {
    expect(toggleStep("video", "note")).toBe("none");
    expect(toggleStep("video", "instructions")).toBe("note");
    expect(toggleStep("video", "video")).toBe("instructions");
  });

  test("a level holds itself and every step below", () => {
    expect([
      hasStep("instructions", "note"),
      hasStep("instructions", "instructions"),
      hasStep("instructions", "video"),
    ]).toEqual([true, true, false]);
    expect(hasStep("none", "note")).toBe(false);
  });
});
