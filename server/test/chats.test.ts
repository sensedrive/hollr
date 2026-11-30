import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chatSessions, listChats } from "../src/chats";
import type { Agent, Herdr } from "../src/herdr";
import { recordOrigin } from "../src/spaceorigins";

let dir: string;
let home: string;
let root: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "hollr-chats-"));
  Bun.env.HOLLR_STATE_DIR = join(dir, "state");
  home = join(dir, "home");
  root = join(home, ".omp", "agent", "sessions");
});
afterEach(() => {
  delete Bun.env.HOLLR_STATE_DIR;
  rmSync(dir, { recursive: true, force: true });
});

/** A session file as omp writes it: title line, session line, the conversation. */
function session(folder: string, name: string, lines: object[], mtime: number): string {
  const d = join(root, folder);
  mkdirSync(d, { recursive: true });
  const file = join(d, `${name}.jsonl`);
  writeFileSync(file, `${lines.map((l) => JSON.stringify(l)).join("\n")}\n`);
  utimesSync(file, mtime / 1000, mtime / 1000);
  return file;
}

const user = (text: string) => ({
  type: "message",
  message: { role: "user", content: [{ type: "text", text }] },
});

test("chats are omp's sessions of ~/chats: titled, else the first prompt; empty ones and other folders left out", () => {
  session(
    "-chats",
    "a",
    [{ type: "title", title: "Rezept" }, { type: "session", id: "s-a" }, user("hi")],
    2000,
  );
  session(
    "-chats",
    "b",
    [{ type: "session", id: "s-b" }, user("<system>x"), user("Wie  spät\nist es?")],
    3000,
  );
  session("-chats", "c", [{ type: "session", id: "s-c" }], 4000);
  session(
    "-PhpstormProjects-x",
    "d",
    [
      { type: "title", title: "Projekt" },
      { type: "session", id: "s-d" },
    ],
    5000,
  );
  mkdirSync(join(root, "-chats", "a"), { recursive: true }); // a subagent folder

  expect(chatSessions(home, root).map(({ id, title, at }) => ({ id, title, at }))).toEqual([
    { id: "s-b", title: "Wie spät ist es?", at: 3000 },
    { id: "s-a", title: "Rezept", at: 2000 },
  ]);
});

test("open chats carry their pane – by herdr's session file, else by omp's title; others' panes don't count", async () => {
  const byFile = session(
    "-chats",
    "a",
    [
      { type: "title", title: "Eins" },
      { type: "session", id: "s-a" },
    ],
    2000,
  );
  session(
    "-chats",
    "b",
    [
      { type: "title", title: "Zwei" },
      { type: "session", id: "s-b" },
    ],
    3000,
  );
  session(
    "-chats",
    "c",
    [
      { type: "title", title: "Drei" },
      { type: "session", id: "s-c" },
    ],
    4000,
  );
  recordOrigin("w9", "chat");
  const agent = (pane: string, workspace: string, title: string, sessionFile?: string): Agent => ({
    pane,
    kind: "omp",
    status: "idle",
    title,
    cwd: join(home, "chats"),
    workspace,
    sessionFile,
  });
  const herdr = {
    agents: async () => [
      agent("w9:p1", "w9", "egal", byFile),
      agent("w9:p2", "w9", "Zwei"),
      agent("w1:p1", "w1", "Drei"), // same title in a project space
    ],
  } as unknown as Herdr;
  const exec = async () => ({
    workspaces: [
      { workspace_id: "w1", number: 1 },
      { workspace_id: "w9", number: 2 },
    ],
  });

  const { workspace, chats } = await listChats(herdr, exec, home, root);
  expect(workspace).toBe("w9");
  expect(chats.map((c) => [c.id, c.pane])).toEqual([
    ["s-c", undefined],
    ["s-b", "w9:p2"],
    ["s-a", "w9:p1"],
  ]);
});
