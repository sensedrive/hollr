import { describe, expect, test } from "bun:test";
import { checkoutBranch, sessionBranch, spaceBranch } from "./branches";
import type { FullSpace } from "./spaces";

const sp = (id: string, root: string, branch?: string, label = id): FullSpace => ({
  id, label, root, isWorktree: false, ...(branch ? { git: { branch, ahead: 0, behind: 0, dirty: 0 } } : {}),
});

const tendr = sp("w1", "/p/tendr", "main");
const tree = sp("w2", "/p/tendr/.wt/978", "feature/TENDR-978");
const sibling = sp("w3", "/p/tendr-2", "feature/other");
const spaces = [tendr, tree, sibling];

describe("checkoutBranch", () => {
  test("the deepest root holding the folder wins", () => {
    expect(checkoutBranch(spaces, "/p/tendr/.wt/978/src")).toBe("feature/TENDR-978");
    expect(checkoutBranch(spaces, "/p/tendr/src")).toBe("main");
  });
  test("a sibling folder sharing the name's start is not inside", () => {
    expect(checkoutBranch([tendr], "/p/tendr-2/src")).toBeUndefined();
    expect(checkoutBranch(spaces, "/p/tendr-2")).toBe("feature/other");
  });
  test("unknown branch („?“) or no git says nothing", () => {
    expect(checkoutBranch([sp("w9", "/p/x", "?")], "/p/x")).toBeUndefined();
    expect(checkoutBranch([sp("w9", "/p/x")], "/p/x")).toBeUndefined();
  });
});

describe("sessionBranch", () => {
  test("hidden when the session shares its space's checkout", () => {
    expect(sessionBranch(spaces, tendr, "/p/tendr")).toBeUndefined();
  });
  test("shown when the session sits in another checkout", () => {
    expect(sessionBranch(spaces, tendr, "/p/tendr/.wt/978")).toBe("feature/TENDR-978");
  });
});

describe("spaceBranch", () => {
  test("a main checkout on its default branch only while you are in it", () => {
    expect(spaceBranch(tendr, false, false)).toBeUndefined();
    expect(spaceBranch(tendr, false, true)).toBe("main");
    expect(spaceBranch(sp("w4", "/p/h", "feature/x"), false, false)).toBe("feature/x");
  });
  test("a worktree unless its name already says the branch", () => {
    expect(spaceBranch(sp("w5", "/p/a", "TENDR-1-a", "tendr-1-a"), true, false)).toBeUndefined();
    expect(spaceBranch(sp("w5", "/p/a", "feature/TENDR-978-bestellschluss", "TENDR-978-bestellschluss"), true, false)).toBeUndefined();
    expect(spaceBranch(sp("w5", "/p/a", "feature/playr", "feature-playr"), true, false)).toBeUndefined();
    // a name that doesn't say it: the branch shows
    expect(spaceBranch(sp("w5", "/p/a", "chore/PLAYR-2-playr-wurzel", "feature-playr"), true, false)).toBe("chore/PLAYR-2-playr-wurzel");
    expect(spaceBranch(sp("w5", "/p/a", "feature/TENDR-1153-schnellerfassung", "PR 3990 · TENDR-1153 Schnellerfassung"), true, false))
      .toBe("feature/TENDR-1153-schnellerfassung");
  });
});
