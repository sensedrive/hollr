import { describe, expect, test } from "bun:test";
import { pullNote } from "./pullNote";

describe("pullNote", () => {
  test("a grill: the spec PR comes in step 4, is written in 4, is missing after", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((s) => pullNote("grill", s, null))).toEqual([
      "spec-later", "spec-later", "spec-later", "spec-now", "spec-missing", "spec-missing", "spec-missing", "spec-missing",
    ]);
  });

  test("a grill whose step is unknown says nothing", () => expect(pullNote("grill", null, null)).toBe(null));

  test("a run: after the loop while it loops, missing once the loop is over or the run ended", () => {
    expect(pullNote("run", null, { status: "running", loopOver: false })).toBe("after-loop");
    expect(pullNote("run", null, { status: "loop-ended", loopOver: true })).toBe("pr-missing");
    expect(pullNote("run", null, { status: "ended", loopOver: false })).toBe("pr-missing");
  });

  test("no run known, or an ordinary session: nothing", () => {
    expect(pullNote("run", null, null)).toBe(null);
    expect(pullNote("session", 5, { status: "running", loopOver: false })).toBe(null);
  });
});
