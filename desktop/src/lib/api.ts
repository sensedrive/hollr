// Calls into the Rust backend (pinned SSH → `hollr gate` on the server).
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { t } from "./i18n";

export interface Server {
  id: string;
  label: string;
  user: string;
  addresses: string[];
  port: number;
  hostFingerprint: string;
  deviceId: string;
  /** lan / tailscale / auto */
  network?: string;
  /** ms: when paired here (1 for records from before) – the machine list keeps the newest per machine */
  updatedAt: number;
}

/** A server removed here lately (Rust tombstone) – its removal spreads to the user's other devices. */
export interface Tombstone {
  fp: string;
  label: string;
  addresses: string[];
  port: number;
  user: string;
  updatedAt: number;
  removed: true;
}

export interface Pane {
  pane: string;
  agent?: string;
  status: string;
  title: string;
  cwd: string;
  focused: boolean;
  live: boolean;
  /** a chat with context (server 0.36.1+ `fork`): the pane whose history it continues, and when (epoch ms) */
  fork?: { of: string; at: number };
  /** server time (ms) the pane entered its current status (newer servers): seen / dismissed results key with it,
   *  the same on every device */
  since?: number;
  /** a Sandcastle run's session herdr still calls working after its run ended (it waits on background jobs);
   *  `runEnded`: server time (ms) the run ended, when known */
  lingering?: { runEnded?: number };
}
export interface Tab {
  id: string;
  label: string;
  number: number;
  panes: Pane[];
}
export interface Workspace {
  id: string;
  label: string;
  number: number;
  status: string;
  tabs: Tab[];
}

export interface ToolCall {
  id: string;
  name: string;
  label: string;
  detail?: string;
  status: "running" | "ok" | "error";
  ms?: number;
  add?: number;
  del?: number;
  result?: string;
  bg?: string;
  out?: string[];
  outTotal?: number;
  exit?: number;
  path?: string;
  // ---- rich tool data (all optional, capped by the server; see the chat contract)
  /** edit/write: the change as hunks (~3 context lines), at most 400 lines; `diffMore` = lines left out */
  diff?: DiffHunk[];
  diffMore?: number;
  /** edit/write/read: absolute or space-relative file path (`detail` may be shortened) */
  file?: string;
  /** grep: matches per file (≤ 20 files × 8 lines); `result` keeps the count summary */
  matches?: MatchFile[];
  /** glob/find/ls: found paths (≤ 50) */
  files?: string[];
  /** read: line range read ("12-80") */
  range?: string;
  /** todo: the full todo state right after this call */
  todo?: TodoPhase[];
  /** web_search/fetch: result links (≤ 10) */
  links?: { title: string; url: string }[];
  /** subagent (task): its final answer (markdown, clipped), tool calls it made, agent name */
  sub?: { answer?: string; calls?: number; agent?: string };
  /** the agent's own tool name when `name` is the canonical one (Claude "MultiEdit" → "edit") */
  tool?: string;
  /** bash/eval: the working directory the call ran in, as the agent passed it (absolute or relative to the space) */
  cwd?: string;
  /** wait: the jobs its result reported – id, what the job did, final status ("completed", "running" on timeout …), run time */
  waited?: { id: string; label: string; status: string; ms?: number }[];
}

/** one line of a diff hunk: " " context, "+" added, "-" removed; `o`/`n` = old/new line number */
export interface DiffLine { t: " " | "+" | "-"; o?: number; n?: number; text: string }
/** `file`: only when one call changed several files (omp multi-file edit) – a file header where it changes */
export interface DiffHunk { lines: DiffLine[]; file?: string }
/** one file's grep matches: line number + text */
export interface MatchFile { file: string; lines: { n: number; text: string }[] }

/** `at`: epoch ms of the session-log entry the item comes from (older servers send it on user items only). */
export type TimelineItem =
  | { k: "user"; id: string; text: string; source?: string; at?: number }
  | { k: "thinking"; id: string; text: string; at?: number }
  | { k: "text"; id: string; text: string; at?: number }
  | { k: "tools"; id: string; calls: ToolCall[]; at?: number }
  | ({
      k: "ask"; id: string; answer?: string; pending?: boolean;
      /** every question when omp asks several at once (the question fields here are the first one) */
      questions?: AskQuestion[];
      at?: number;
    } & AskQuestion)
  | { k: "end"; id: string; ms: number; status: string; error?: string; at?: number }
  | { k: "info"; id: string; text: string; at?: number };

/** One of omp's questions: short title, a line per option, the recommended option's index, multi-select. */
export interface AskQuestion {
  question: string;
  options: string[];
  header?: string;
  descriptions?: string[];
  recommended?: number;
  multi?: boolean;
}

/** The answer to one question: picked option indexes and/or an own text (the server types the keys). */
export interface AskPick {
  options?: number[];
  text?: string;
}

export interface TodoTask {
  content: string;
  status: string;
}
export interface TodoPhase {
  name: string;
  tasks: TodoTask[];
}
export interface StatusLine {
  model?: string;
  folder?: string;
  branch?: string;
  dirty?: number;
  context?: string;
  cost?: string;
  /** omp's thinking level id (newer servers): minimal, low, medium, high, xhigh, max */
  thinking?: string;
}
/** An agent's start screen before the first prompt (server/src/startscreen.ts; newer servers, fresh sessions only). */
export interface StartInfo {
  version?: string;
  /** Claude: model and subscription from its banner */
  model?: string;
  plan?: string;
  /** Claude: effort level */
  effort?: string;
  tip?: string;
  /** a newer version the agent announced */
  update?: string;
  mcp?: {
    connected: string[];
    failed: { name: string; error?: string; config?: string }[];
    pending: string[];
    /** Claude only reports a count */
    failedCount?: number;
  };
}
export interface Timeline {
  /** which session log the timeline comes from (older servers: omp only, field missing) */
  agent?: "omp" | "claude";
  title?: string;
  items: TimelineItem[];
  todo?: TodoPhase[];
  jobs: { id: string; type: string; label: string; startedAt: number }[];
  running: boolean;
  waiting: boolean;
  turnStartedAt?: number;
  model?: string;
  status?: string;
  line?: StatusLine;
  /** nothing said yet: what the agent's start screen shows */
  start?: StartInfo;
  /** content fingerprint – sent back on the next poll */
  etag?: string;
}

export interface ModelList {
  kind: string;
  models: { id: string; name: string; group: string; context?: number }[];
  levels: string[];
  levelName: string;
  canSwitch: boolean;
  /** a fast, cheap model from the list (newer servers; spoken summaries use it by default) */
  fast?: string;
}

export const servers = () => invoke<Server[]>("servers");
export const pair = (link: string, deviceName: string) => invoke<Server>("pair", { link, deviceName });
/** Pairing by one-time code; code errors reject with `otp:<kind>` (`otp:unreachable:<ip>`). */
export const pairCode = (code: string, deviceName: string) => invoke<Server>("pair_code", { code, deviceName });
/** `removedAt`: removed on another device at that time (machines sync); without it the removal is now */
export const removeServer = (id: string, removedAt?: number) => invoke<void>("remove_server", { id, removedAt: removedAt ?? null });
/** `updatedAt`: renamed on another device at that time (machines sync); without it the rename is now */
export const renameServer = (id: string, label: string, updatedAt?: number) =>
  invoke<void>("rename_server", { id, label, updatedAt: updatedAt ?? null });
export const tombstones = () => invoke<Tombstone[] | null>("tombstones");
/** this app installation's id (null in the dev bridge, which has no such command) */
export const installId = () => invoke<string | null>("install_id");
/** quiet pairing with an invite another of the user's devices got for this app (machines sync) */
export const pairInvite = (link: string, deviceName: string, label: string, updatedAt: number) =>
  invoke<Server>("pair_invite", { link, deviceName, label, updatedAt });

export async function gate<T>(server: string, command: string, body?: unknown, long = false): Promise<T> {
  const out = await invoke<string>(long ? "gate_long" : "gate", {
    server,
    command,
    stdin: body === undefined ? null : JSON.stringify(body),
  });
  const data = JSON.parse(out.trim().split("\n")[0] || "{}");
  if (data && typeof data === "object" && "error" in data && typeof data.error === "string") throw new Error(data.error);
  return data as T;
}

export const tree = (s: string) => gate<{ workspaces: Workspace[] }>(s, "tree").then((r) => r.workspaces);
/** null = unchanged since `etag` (the server then only answers {"same":true}). */
export const timeline = (s: string, pane: string, etag?: string, limit = 150) =>
  gate<Timeline & { same?: boolean }>(s, `timeline ${pane} ${limit}${etag ? ` ${etag}` : ""}`).then((t) =>
    t.same ? null : t,
  );
export const screen = (s: string, pane: string, lines = 80) =>
  gate<{ text: string }>(s, `screen ${pane} ${lines}`).then((r) => r.text);
/** Sends a message. If omp waits on a question, the server makes the text its own answer. */
/** `voice`: the conversation's prompts – the server tells omp its final answer is read aloud */
export const prompt = (s: string, pane: string, text: string, voice = false) =>
  gate(s, `prompt ${pane}`, voice ? { text, voice } : { text }).catch((e) => Promise.reject(answerError(e)));
export const keys = (s: string, pane: string, k: string[]) => gate(s, `keys ${pane} ${k.join(" ")}`);
/** Answers omp's question `ask` (its id): one pick per question – the server works out the keys. */
export const answer = (s: string, pane: string, ask: string | undefined, picks: AskPick[]) =>
  gate(s, `answer ${pane}`, { id: ask, picks }).catch((e) => Promise.reject(answerError(e)));

function answerError(e: unknown): Error {
  const code = e instanceof Error ? e.message : String(e);
  const known: Record<string, string> = {
    no_question: t("omp fragt gerade nichts mehr."),
    stale_question: t("omp fragt inzwischen etwas anderes – bitte neu wählen."),
    bad_answer: t("Diese Antwort passt nicht zur Frage."),
    several_questions: t("omp stellt mehrere Fragen – bitte im Chat beantworten."),
    agent_blocked: t("Der Agent wartet auf eine Eingabe im Terminal – dort antworten."),
    not_allowed: t("Hollr auf dem Server ist zu alt – unter Server › Werkzeuge aktualisieren."),
  };
  return new Error(known[code] ?? code);
}

export const kinds = (s: string) => gate<{ kinds: string[] }>(s, "kinds").then((r) => r.kinds);
export const newChat = (s: string, body: Record<string, unknown>) =>
  gate<{ pane?: string }>(s, "new", body).then((r) => {
    if (!r.pane) throw new Error(t("Die Sitzung ließ sich nicht starten – keine Antwort vom Server."));
    return r.pane;
  });
/** An omp chat without a project (`hollr gate chats`, newer servers; older ones answer "not_allowed"): all of them
 *  live in `~/chats` on the server, each open one a tab of the "Chats" workspace (`pane`); past ones come from
 *  omp's session files. Newest first. */
export interface ChatEntry { id: string; title: string; at: number; pane?: string; status?: string }
export const chats = (s: string) => gate<{ workspace?: string; chats: ChatEntry[] }>(s, "chats", { op: "list" });
const paneOf = (r: { pane?: string }) => {
  if (!r.pane) throw new Error(t("Der Chat ließ sich nicht starten – keine Antwort vom Server."));
  return r.pane;
};
/** a new omp chat in the "Chats" workspace (the server creates it on first use) – starting the agent takes a moment */
export const newChatInChats = (s: string, body: { model?: string; level?: string; label?: string; focus?: boolean } = {}) =>
  gate<{ pane?: string }>(s, "chats", { op: "new", ...body }).then(paneOf);
/** a past chat back (`omp --resume` in a new tab; an open one just answers its pane) – big sessions load a while:
 *  the long path */
export const resumeChat = (s: string, id: string) =>
  gate<{ pane?: string }>(s, "chats", { op: "resume", id }, true)
    .then(paneOf)
    .catch((e) => {
      if (e instanceof Error && e.message === "not_found") throw new Error(t("Diesen Chat gibt es nicht mehr."));
      throw e;
    });
/** Closes a session. Its space stays: for the space's last pane the server opens an empty terminal first.
 *  A refusal rejects – older servers answer nothing then (no `ok`): never a silent no-op. */
export const closePane = (s: string, pane: string) =>
  gate<{ ok?: boolean }>(s, `close ${pane}`).then((r) => {
    if (!r.ok) throw new Error(t("Die Sitzung ließ sich nicht schließen. Hollr auf dem Server aktualisieren (Server › Werkzeuge) und erneut versuchen."));
  });
/** the space's only pane – closing it leaves the space with an empty terminal (`closePane`) */
export const lastPaneOf = (ws: Workspace) => ws.tabs.reduce((n, tb) => n + tb.panes.length, 0) === 1;
/** A new chat that continues with `pane`'s session history (its agent session copied into a new tab next to it).
 *  Older servers answer "not_allowed". Loading a big session takes the agent a while – the long path.
 *  `replace` (reset): that earlier fork of `pane` makes way – the new one takes its tab. */
export const fork = (s: string, pane: string, label: string, replace?: string) =>
  gate<{ pane: string; tab?: string; kind: string; at: number }>(s, `fork ${pane}`, { label, replace }, true);
/** herdr tab name (`rename <tab id>`, server 0.32.5+) */
export const renameTab = (s: string, tab: string, label: string) => gate(s, `rename ${tab}`, { label });
export const models = (s: string, kind: string) => gate<ModelList>(s, `models ${kind}`);
/** A spoken summary of `text` (older servers lack the command and answer "not_allowed"). The server runs omp – or
 *  Claude Code – with `model` ("" = its fast model) and caps the text; the long path carries big selections. */
export const summarize = (s: string, body: { text: string; model?: string; lang: string; length?: string; style?: "handoff" }) =>
  gate<{ summary: string; model: string }>(s, "summarize", body, true);
/** A file for the agent (base64): lands outside the repo on the server, gives back its absolute path. */
export const upload = (s: string, name: string, data: string) =>
  gate<{ path: string }>(s, "upload", { name, data }, true).then((r) => r.path);
export const switchModel = (s: string, pane: string, model: string, level?: string) =>
  gate(s, `model ${pane}`, { model, level });

/** `hollr gate file` (newer servers): a path from the agent's output, resolved on the server – `~/…`, absolute, or
 *  relative to the pane's folder. Errors: not_found / outside (not in home or /tmp) / secret (keys, .env …) /
 *  unreadable; older servers "not_allowed". Images come along as base64 (≤ 15 MB) – the long path. */
export interface FileInfo {
  path: string;
  name: string;
  size: number;
  mtime: number;
  kind: "image" | "text" | "binary" | "dir";
  mime: string;
  text?: string;
  data?: string;
  truncated: boolean;
  /** relative to the pane's space root ("" = the root) when inside it */
  inSpace?: string;
  entries?: { name: string; dir: boolean; size: number }[];
}
export const file = (s: string, pane: string, path: string) => gate<FileInfo>(s, `file ${pane}`, { path }, true);
/** The server file on this computer (`file_fetch`, src-tauri/src/fetch.rs): fetched in 4 MiB pieces into the app's
 *  cache – the same path, size and mtime comes from there again – and answered with its local path. `id` (letters,
 *  digits, "-") names the download: its `hollr-fetch` progress events carry it and `fileFetchCancel` takes it.
 *  Rejects with the server's error codes, "not_allowed" (server too old), "changed" or "cancelled". */
export const fileFetch = (id: string, s: string, pane: string, f: Pick<FileInfo, "path" | "size" | "mtime">) =>
  invoke<string>("file_fetch", { id, server: s, pane, path: f.path, size: f.size, mtime: f.mtime });
export const fileFetchCancel = (id: string) => invoke<void>("file_fetch_cancel", { id });
export const onFileFetch = (fn: (e: { id: string; done: number; size: number }) => void) =>
  listen<{ id: string; done: number; size: number }>("hollr-fetch", (e) => fn(e.payload));
/** a fetched file (`fileFetch`'s answer) in the system's default app */
export const openLocal = (path: string) => invoke<void>("open_local", { path });

// ---- localhost tunnel: a local port on this computer forwarded to `localhost:<port>` on the server
export const tunnelOpen = (server: string, port: number) => invoke<number>("tunnel_open", { server, port });
export const tunnelClose = (localPort: number) => invoke<void>("tunnel_close", { localPort });

// ---- live change feed (one `hollr gate events` channel per server, see src-tauri/src/feed.rs)
export const feedsSync = (servers: string[]) => invoke<void>("feeds_sync", { servers });
/** `shared`: the doc both apps share (shared.svelte.ts) changed – on another device, or by this app's own patch;
 *  `machines`: the user's machine list, a pairing request or invite changed (machines.svelte.ts) */
export const onChanged = (fn: (e: { server: string; spaces: boolean; shared: boolean; machines: boolean }) => void) =>
  listen<{ server: string; spaces: boolean; shared: boolean; machines: boolean }>("hollr-changed", (e) => fn(e.payload));
export const onFeed = (fn: (e: { server: string; live: boolean }) => void) =>
  listen<{ server: string; live: boolean }>("hollr-feed", (e) => fn(e.payload));
