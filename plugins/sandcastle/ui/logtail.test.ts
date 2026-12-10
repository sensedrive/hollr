import { describe, expect, test } from "bun:test";
import { isErrorLine, logLabel, logTail, pickLogFiles } from "./logtail";
import type { LogFile } from "./types";

const file = (path: string, active: boolean, mtime: number, issue: number | null = null, role: LogFile["role"] = "implementer"): LogFile => ({
  path,
  name: path,
  role,
  issue,
  size: 1,
  mtime,
  active,
});

describe("pickLogFiles", () => {
  test("files still written first, newest first, at most three", () => {
    const files = [file("a", false, 9), file("b", true, 1), file("c", true, 5), file("d", false, 3), file("e", true, 2)];
    expect(pickLogFiles(files).map((f) => f.path)).toEqual(["c", "e", "b"]);
    expect(pickLogFiles([file("a", false, 1), file("b", false, 2)]).map((f) => f.path)).toEqual(["b", "a"]);
    expect(logLabel(file("x", true, 1, 4370))).toBe("implementer #4370");
    expect(logLabel(file("x", true, 1, null, "planner"))).toBe("planner");
  });
});

describe("logTail", () => {
  test("the newest lines, the most recently written file last, each file its share", () => {
    const { lines } = logTail(
      [
        { label: "reviewer #2", text: "r1\nr2\nr3\nr4\n", mtime: 2 },
        { label: "implementer #1", text: "i1\ni2\ni3\ni4\n", mtime: 1 },
      ],
      4,
    );
    expect(lines.map((l) => `${l.label} ${l.text}`)).toEqual(["implementer #1 i3", "implementer #1 i4", "reviewer #2 r3", "reviewer #2 r4"]);
  });

  test("a short file leaves its share to the others; blank lines and terminal colours go", () => {
    const { lines } = logTail(
      [
        { label: "a", text: "a1\n\n   \n", mtime: 2 },
        { label: "b", text: "b1\nb2\n\u001b[31mb3\u001b[0m\nb4\n", mtime: 1 },
      ],
      4,
    );
    expect(lines.map((l) => l.text)).toEqual(["b2", "b3", "b4", "a1"]);
  });

  test("error lines are marked and counted over everything read – a check mark up front is no error", () => {
    const { lines, errors } = logTail([{ label: "i", text: "yarn check-types: 2 errors\n✓ keine Fehler\nTests failed\nok\n", mtime: 1 }], 2);
    expect(lines.map((l) => [l.text, l.error])).toEqual([
      ["Tests failed", true],
      ["ok", false],
    ]);
    expect(errors).toBe(2);
    expect(isErrorLine("✓ keine Fehler")).toBe(false);
  });
});
