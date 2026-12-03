import { describe, expect, test } from "bun:test";
import { revealMode, sandcastleOpens, spacesOpens } from "./reveal";
import type { FullSpace } from "./spaces";

const sp = (s: Partial<FullSpace> & { id: string }): FullSpace => ({ label: s.id, root: `/p/${s.id}`, isWorktree: false, ...s });

describe("the sidebar mode that lists a jump's target", () => {
  test("chats workspace → Chats, Sandcastle and grill spaces → Läufe & Grills, the rest → Spaces", () => {
    expect(revealMode(sp({ id: "w9", origin: "chat" }), false)).toBe("chats");
    expect(revealMode(sp({ id: "w5", origin: "grill" }), false)).toBe("sandcastle");
    expect(revealMode(sp({ id: "w6", origin: "sandcastle" }), false)).toBe("sandcastle");
    expect(revealMode(sp({ id: "w1" }), false)).toBe("spaces");
    expect(revealMode(undefined, false)).toBe("spaces");
  });

  test("a hidden Sandcastle space is only under „Versteckt“ in Spaces", () => {
    expect(revealMode(sp({ id: "w5", origin: "grill", hidden: true }), true)).toBe("spaces");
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
