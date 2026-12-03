import { describe, expect, test } from "bun:test";
import type { LinkInfo } from "../../issueLinks";
import type { FullSpace } from "../../views/spaces/spaces";
import { parseContextPanel, sessionFacts } from "./facts";

const TENDR: LinkInfo = { repo: "leicht-luftig/tendr", jira: { baseUrl: "https://x.atlassian.net", keys: ["TENDR"] } };
const space = (over: Partial<FullSpace>): FullSpace => ({ id: "w1", label: "tendr", root: "/p/tendr", isWorktree: false, ...over });

describe("sessionFacts", () => {
  test("an ordinary session without ticket keys has no context, even with a JIRA project", () => {
    expect(sessionFacts({ space: space({ git: { branch: "main", ahead: 0, behind: 0, dirty: 0 } }), paneTitle: "Dashboard-Limits", links: TENDR })).toBe(null);
  });

  test("key-like words count only for the pane's JIRA project outside Sandcastle spaces", () => {
    const sp = space({ git: { branch: "TENDR-412-pairing-code", ahead: 0, behind: 0, dirty: 0 } });
    expect(sessionFacts({ space: sp, paneTitle: "Upgrade auf GPT-5 und UTF-8" })).toBe(null);
    expect(sessionFacts({ space: sp, paneTitle: "Upgrade auf GPT-5", links: TENDR })).toMatchObject({ kind: "session", keys: ["TENDR-412"], pr: null });
  });

  test("a run's session: keys from labels, PR title and branch once each; PR from the space, else its label", () => {
    const run = space({
      label: "Sandcastle tendr · PR 3809 · TENDR-1106 TENDR-1144", origin: "sandcastle",
      run: { id: "flow-3809", project: "tendr", kind: "session" },
      git: { branch: "sandcastle/tendr-1106-oeffnungszeiten", ahead: 0, behind: 0, dirty: 0 },
    });
    expect(sessionFacts({ space: run, tabLabel: "PR 3809 · TENDR-1106 TENDR-1144", paneTitle: "omp" })).toEqual({
      kind: "run", keys: ["TENDR-1106", "TENDR-1144"], pr: 3809, grill: null, runId: "flow-3809",
      branch: "sandcastle/tendr-1106-oeffnungszeiten", repo: null,
    });
    expect(sessionFacts({ space: { ...run, pr: { n: 3810, url: "u" } }, paneTitle: "omp" })?.pr).toBe(3810);
  });

  test("a grill: its ticket and issue from the tab label, the key first", () => {
    expect(sessionFacts({ space: space({ label: "Grill TENDR-979 · #3278", origin: "grill" }), tabLabel: "Grill TENDR-979 · #3278", paneTitle: "omp" }))
      .toMatchObject({ kind: "grill", keys: ["TENDR-979"], grill: { key: "TENDR-979", n: 3278 } });
    expect(sessionFacts({ space: space({ label: "Auto-Grill #12", origin: "grill" }), paneTitle: "omp" }))
      .toMatchObject({ kind: "grill", keys: [], grill: { key: null, n: 12 } });
  });
});

describe("parseContextPanel", () => {
  test("never chosen or junk opens Kontext; a closed panel stays closed", () => {
    expect(parseContextPanel(null)).toBe("context");
    expect(parseContextPanel("nonsense")).toBe("context");
    expect(parseContextPanel("")).toBe("");
    expect(parseContextPanel("git")).toBe("git");
  });
});
