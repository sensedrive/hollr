import { describe, expect, test } from "bun:test";
import { revealMode, sandcastleOpens, spacesOpens } from "./reveal";
import type { FullSpace } from "./spaces";

const sp = (s: Partial<FullSpace> & { id: string }): FullSpace => ({ label: s.id, root: `/p/${s.id}`, isWorktree: false, ...s });

describe("the sidebar mode that lists a jump's target", () => {
  test("chats workspace → Chats, Sandcastle and grill spaces → Läufe & Grills, the rest → Spaces", () => {
    expect(revealMode(sp({ id: "w9", origin: "chat" }))).toBe("chats");
    expect(revealMode(sp({ id: "w5", origin: "grill" }))).toBe("sandcastle");
    expect(revealMode(sp({ id: "w6", origin: "sandcastle" }))).toBe("sandcastle");
    expect(revealMode(sp({ id: "w1" }))).toBe("spaces");
    expect(revealMode(undefined)).toBe("spaces");
  });

  test("a Sandcastle space flagged hidden still lists in Läufe & Grills – those can't be hidden", () => {
    expect(revealMode(sp({ id: "w5", origin: "grill", hidden: true }))).toBe("sandcastle");
  });
});

describe("what has to open", () => {
  test("Läufe & Grills: the kind's group, and its „Erledigt“ for finished ones", () => {
    expect(sandcastleOpens({ kind: "grill", section: "active" })).toEqual(["grills"]);
    expect(sandcastleOpens({ kind: "run", section: "review" })).toEqual(["runs"]);
    expect(sandcastleOpens({ kind: "run", section: "done" })).toEqual(["runs", "runsDone"]);
    expect(sandcastleOpens({ kind: "grill", section: "done" })).toEqual(["grills", "grillsDone"]);
    expect(sandcastleOpens({ kind: "grill", section: "waiting" })).toEqual(["waiting"]);
    expect(sandcastleOpens({ kind: "session", section: "older" })).toEqual(["older"]);
  });

  test("Spaces: „Versteckt“ for a hidden one, the repo group a worktree is folded into", () => {
    const main = sp({ id: "w2", repo: "tendr" });
    const tree = sp({ id: "w8", repo: "tendr", isWorktree: true });
    expect(spacesOpens(tree, [main, tree], false)).toEqual({ hidden: false, repo: "w2" });
    expect(spacesOpens(main, [main, tree], false)).toEqual({ hidden: false });
    expect(spacesOpens(sp({ id: "w4", hidden: true }), [main], true)).toEqual({ hidden: true });
  });
});
