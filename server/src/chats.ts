// Chats without a project: omp sessions in one folder of their own (~/chats), each in a tab of one herdr workspace
// marked "chat" (spaceorigins.ts) – the apps list them apart from the spaces. Past chats come from omp's session
// files of that folder and reopen with `omp --resume`.
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  statSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { type Agent, type Exec, type Herdr, newChat } from "./herdr";
import { sessionDirCandidates } from "./sessionlog";
import { unwrapVoiceRequest } from "./voicerequest";
import { loadOrigins, pruneOrigins } from "./spaceorigins";

export const chatsDir = (home = homedir()): string => join(home, "chats");

const sessionsRoot = (home = homedir()) => join(home, ".omp", "agent", "sessions");

export interface Chat {
  /** omp's session id – what `resume` takes */
  id: string;
  title: string;
  /** last change of the session file (ms) */
  at: number;
  /** the pane it is open in, if any */
  pane?: string;
  status?: string;
}

/** What the start of a session file tells: its id, omp's title, else the first thing the user said. */
interface Head {
  id?: string;
  title?: string;
  firstUser?: string;
}

const heads = new Map<string, { mtime: number; head: Head }>();

/** The first 64 KB carry the title line, the session line and (nearly always) the first prompt. */
function readHead(file: string, mtime: number): Head {
  const known = heads.get(file);
  if (known?.mtime === mtime) return known.head;
  const head: Head = {};
  try {
    const fd = openSync(file, "r");
    let text = "";
    try {
      const buf = Buffer.alloc(64 * 1024);
      text = buf.subarray(0, readSync(fd, buf, 0, buf.length, 0)).toString("utf8");
    } finally {
      closeSync(fd);
    }
    for (const line of text.split("\n")) {
      let e: {
        type?: string;
        title?: string;
        id?: string;
        message?: { role?: string; content?: unknown };
      };
      try {
        e = JSON.parse(line);
      } catch {
        continue; // the cut last line
      }
      if (e.type === "title" && e.title?.trim()) head.title = e.title.trim();
      else if (e.type === "session" && e.id) head.id = e.id;
      else if (!head.firstUser && e.type === "message" && e.message?.role === "user") {
        const c = e.message.content;
        const text = (
          typeof c === "string"
            ? c
            : Array.isArray(c)
              ? (c as Array<{ type?: string; text?: string }>)
                  .filter((p) => p?.type === "text" && p.text)
                  .map((p) => p.text)
                  .join(" ")
              : ""
        ).trim();
        // a spoken request without its notice; other injected notices start with a tag
        const shown = unwrapVoiceRequest(text) ?? text;
        if (shown && !shown.startsWith("<")) head.firstUser = shown.replace(/\s+/g, " ");
      }
      if (head.id && head.title && head.firstUser) break;
    }
  } catch {}
  heads.set(file, { mtime, head });
  return head;
}

/** By code points: a cut emoji would leave half a surrogate pair. */
const clip = (s: string, n: number) => {
  const chars = [...s];
  return chars.length > n ? `${chars.slice(0, n - 1).join("")}…` : s;
};

interface SessionFile {
  file: string;
  id: string;
  title: string;
  at: number;
}

/** omp's session files of the chats folder, newest first (subagent logs live in subfolders – skipped). */
export function chatSessions(home = homedir(), root = sessionsRoot(home)): SessionFile[] {
  const out: SessionFile[] = [];
  for (const name of sessionDirCandidates(chatsDir(home), home)) {
    const dir = join(root, name);
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir)) {
      if (!f.endsWith(".jsonl")) continue;
      const file = join(dir, f);
      let at: number;
      try {
        at = Math.round(statSync(file).mtimeMs); // the apps decode whole ms
      } catch {
        continue; // gone meanwhile
      }
      const head = readHead(file, at);
      // a session nobody said anything in is no chat to come back to
      if (!head.id || (!head.title && !head.firstUser)) continue;
      out.push({ file, id: head.id, title: head.title ?? clip(head.firstUser ?? "", 80), at });
    }
  }
  return out.sort((a, b) => b.at - a.at);
}

/** The ids of herdr's workspaces marked "chat" that still exist, oldest first. */
async function chatWorkspaces(exec: Exec): Promise<string[]> {
  if (![...loadOrigins().values()].includes("chat")) return [];
  const res = (await exec(["workspace", "list"])) as {
    workspaces?: Array<{ workspace_id?: string; number?: number }>;
  };
  const list = (res.workspaces ?? []).filter((w) => w.workspace_id);
  const { origins } = pruneOrigins(list.map((w) => String(w.workspace_id)));
  return list
    .filter((w) => origins.get(String(w.workspace_id)) === "chat")
    .sort((a, b) => (a.number ?? 0) - (b.number ?? 0))
    .map((w) => String(w.workspace_id));
}

/**
 * Past and open chats. An open one is matched by the session file herdr names for its pane, else by omp's title
 * (the pane's terminal title) – the newest file with it. `file` stays on the server (the gate drops it).
 */
export async function listChats(
  herdr: Herdr,
  exec: Exec,
  home = homedir(),
  root = sessionsRoot(home),
): Promise<{ workspace?: string; chats: Array<Chat & { file: string }> }> {
  const [workspaces, sessions] = await Promise.all([
    chatWorkspaces(exec),
    chatSessions(home, root),
  ]);
  const inChats = new Set(workspaces);
  const agents: Agent[] = workspaces.length
    ? (await herdr.agents()).filter((a) => inChats.has(a.workspace) && a.kind === "omp")
    : [];
  const open = new Map<string, Agent>();
  for (const a of agents) {
    const hit =
      sessions.find((s) => a.sessionFile && s.file === a.sessionFile) ??
      sessions.find((s) => !open.has(s.file) && s.title === a.title);
    if (hit && !open.has(hit.file)) open.set(hit.file, a);
  }
  return {
    ...(workspaces[0] ? { workspace: workspaces[0] } : {}),
    chats: sessions.map((s) => {
      const a = open.get(s.file);
      return {
        id: s.id,
        title: s.title,
        at: s.at,
        file: s.file,
        ...(a ? { pane: a.pane, status: a.status } : {}),
      };
    }),
  };
}

export interface OpenChatRequest {
  model?: string;
  level?: string;
  label?: string;
  focus?: boolean;
}

/**
 * A chat in the chats workspace: a new tab there, or – none open – the workspace itself („Chats“), the chat in its
 * first tab. `opts`: as in newChat (resume).
 */
export async function newChatInChats(
  herdr: Herdr,
  exec: Exec,
  req: OpenChatRequest,
  opts: { args?: string[]; timeout?: number } = {},
): Promise<string> {
  const cwd = chatsDir();
  mkdirSync(cwd, { recursive: true });
  const [ws] = await chatWorkspaces(exec);
  const base = { kind: "omp" as const, cwd, model: req.model, level: req.level, focus: req.focus };
  if (ws) return newChat(herdr, exec, { ...base, workspace: ws, label: req.label }, opts);
  const pane = await newChat(herdr, exec, { ...base, label: "Chats", origin: "chat" }, opts);
  // the label went to the workspace – the chat's tab gets its own
  const label = (req.label ?? "").trim();
  if (label) {
    const got = (await exec(["pane", "get", pane]).catch(() => undefined)) as
      | { pane?: { tab_id?: string } }
      | undefined;
    const tab = got?.pane?.tab_id;
    if (tab) await exec(["tab", "rename", tab, clip(label, 40)]).catch(() => {});
  }
  return pane;
}

/**
 * Reopens a past chat (`id` from listChats) – its pane if it is still open. Only sessions of the chats folder:
 * the id is looked up there, never taken as a path.
 */
export async function resumeChat(
  herdr: Herdr,
  exec: Exec,
  id: string,
  req: Pick<OpenChatRequest, "focus"> = {},
): Promise<string> {
  const chat = (await listChats(herdr, exec)).chats.find((c) => c.id === id);
  if (!chat) throw new Error("not_found");
  if (chat.pane) return chat.pane;
  // a big session takes omp a while to load (as in fork.ts)
  return newChatInChats(
    herdr,
    exec,
    { label: chat.title, focus: req.focus },
    { args: [`--resume=${chat.file}`], timeout: 120000 },
  );
}
