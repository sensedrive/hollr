/**
 * Two channels: this plugin's own /api over HTTP (GitHub, with the token Hollr put in the URL fragment) and the
 * host relay to `hollr gate sandcastle` on every paired machine (contract B). Without a Hollr host (plain browser)
 * the relay falls back to /api/host/* of this plugin's own machine.
 */
import { reconnectPolicy } from "./reconnect";
import { askModels, type ModelsAnswer } from "./startmodels";
import type {
  AdvanceResult,
  BranchCheckout,
  CheckoutResult,
  CleanupCheck,
  CleanupStepId,
  Grill,
  GrillStart,
  HeadPull,
  LogChunk,
  Project,
  QueuePatch,
  QueueState,
  RunConfigPatch,
  RunPreview,
  Server,
  SessionFields,
  SetupCheck,
  SetupFileInfo,
  SetupFilePath,
  SetupJob,
  Status,
  ToolState,
  TrackCleanup,
} from "./types";
import type { MigratePreview, UpkeepJob, UpkeepProject } from "./upkeep";

const KEY = "sc.token";
let token = "";

/** Takes the token from `#token=…` (then drops it from the URL, keeping `#f=…`) or the session. */
export function initToken(): void {
  const m = location.hash.match(/token=([0-9a-f]+)/);
  if (m?.[1]) {
    sessionStorage.setItem(KEY, m[1]);
    const rest = location.hash.replace(/^#/, "").split("&").filter((p) => p && !p.startsWith("token=")).join("&");
    history.replaceState(null, "", location.pathname + location.search + (rest ? `#${rest}` : ""));
  }
  token = sessionStorage.getItem(KEY) ?? "";
}

function expired(): void {
  const el = document.createElement("div");
  el.className = "expired";
  el.textContent = "Sitzung abgelaufen – in Hollr neu öffnen";
  document.body.replaceChildren(el);
}

const shouldReopen = reconnectPolicy();

/**
 * A failed fetch can be a blip; the health endpoint (no token) tells whether the server behind our port is gone –
 * the board polls only every 15 s, so waiting for a second failure would leave a dead page standing for long.
 */
async function confirmLost(): Promise<void> {
  try {
    const r = await fetch("/__hollr/health", { signal: AbortSignal.timeout(2500) });
    if (r.ok) return;
  } catch {}
  lostServer("network");
}

/** Inside a host: show „Verbinde neu …“ and let the app reopen us (new port and token, frame reloads). */
function lostServer(kind: "network" | "auth"): void {
  const post = hostPost();
  if (!post) {
    if (kind === "auth") expired();
    return;
  }
  if (!shouldReopen(kind, Date.now())) return;
  const el = document.createElement("div");
  el.className = "expired";
  el.textContent = "Verbinde neu …";
  document.body.replaceChildren(el);
  post({ hollr: 1, type: "reopen" });
}

/** Fire-and-forget POST that survives the page going away (Hollr removes the frame on navigation). */
export function apiKeepalive(path: string, body: unknown): void {
  fetch(path, {
    method: "POST",
    keepalive: true,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => {});
}

export async function api<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (err) {
    if (err instanceof TypeError) void confirmLost();
    throw err;
  }
  if (res.status === 401) {
    lostServer("auth");
    throw new Error("Sitzung abgelaufen");
  }
  const data: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = data && typeof data === "object" && "error" in data ? String(data.error) : `HTTP ${res.status}`;
    throw new Error(error);
  }
  return data as T;
}

// ---- host relay

interface Reply {
  hollr: 1;
  id: string;
  ok: boolean;
  data?: unknown;
  error?: string;
}

declare global {
  interface Window {
    webkit?: { messageHandlers?: { hollr?: { postMessage(msg: unknown): void } } };
    /** iOS replies arrive here (evaluateJavaScript) */
    __hollrHost?: (msg: unknown) => void;
  }
}

/** iOS: only the top-level page may post to the handler; desktop: we live in its iframe. */
function hostPost(): ((msg: unknown) => void) | null {
  const wk = window.webkit?.messageHandlers?.hollr;
  if (wk && window.parent === window) return (msg) => wk.postMessage(msg);
  if (window.parent !== window) return (msg) => window.parent.postMessage(msg, "*");
  return null;
}

const pending = new Map<string, { resolve(v: unknown): void; reject(e: Error): void; timer: ReturnType<typeof setTimeout> }>();
let seq = 0;

export interface HostTheme {
  dark: boolean;
  vars: Record<string, string>;
}

/** set by app.ts: Hollr pushes the palette when the user switches it, `open` („Im Board zeigen“), `show` (a view,
 *  „Logs“ → Läufe) and `peek` (the page shown as an overlay over a chat, or no longer – `keep`: Hollr went to the
 *  board, which keeps what the overlay showed) while the page is open */
export const hostEvents = {
  onTheme: (_t: HostTheme) => {},
  onOpen: (_ticket: string, _repo?: string) => {},
  onShow: (_view: string) => {},
  onPeek: (_on: boolean, _keep: boolean) => {},
};

function onReply(msg: unknown): void {
  if (!msg || typeof msg !== "object" || !("hollr" in msg)) return;
  const e = msg as { hollr?: unknown; event?: unknown; data?: unknown };
  if (e.hollr === 1 && e.event === "theme" && e.data && typeof e.data === "object") {
    hostEvents.onTheme(e.data as HostTheme);
    return;
  }
  if (e.hollr === 1 && e.event === "open" && e.data && typeof e.data === "object" && "ticket" in e.data) {
    const d = e.data as { ticket: unknown; repo?: unknown };
    hostEvents.onOpen(String(d.ticket), typeof d.repo === "string" ? d.repo : undefined);
    return;
  }
  if (e.hollr === 1 && e.event === "show" && e.data && typeof e.data === "object" && "view" in e.data) {
    hostEvents.onShow(String((e.data as { view: unknown }).view));
    return;
  }
  if (e.hollr === 1 && e.event === "peek" && e.data && typeof e.data === "object" && "on" in e.data) {
    const d = e.data as { on: unknown; keep?: unknown };
    hostEvents.onPeek(d.on === true, d.keep === true);
    return;
  }
  if (!("id" in msg)) return;
  const r = msg as Reply;
  if (r.hollr !== 1 || typeof r.id !== "string") return;
  const p = pending.get(r.id);
  if (!p) return;
  pending.delete(r.id);
  clearTimeout(p.timer);
  if (r.ok) p.resolve(r.data);
  else p.reject(new Error(r.error || "Fehler im Hollr-Host"));
}

// defined before the first call: iOS answers through it
window.__hollrHost = (m) => onReply(typeof m === "string" ? JSON.parse(m) : m);
window.addEventListener("message", (e) => {
  if (e.source === window.parent && window.parent !== window) onReply(e.data);
});

function hostCall<T>(msg: Record<string, unknown>, timeoutMs: number): Promise<T> {
  const post = hostPost();
  if (!post) return Promise.reject(new Error("kein Hollr-Host"));
  const id = `sc${++seq}`;
  const { promise, resolve, reject } = Promise.withResolvers<T>();
  const timer = setTimeout(() => {
    pending.delete(id);
    reject(new Error("Hollr antwortet nicht"));
  }, timeoutMs);
  pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
  post({ hollr: 1, id, ...msg });
  return promise;
}

/** Hollr's current palette; null outside Hollr or with an app that predates the theme request. */
export async function hostTheme(): Promise<HostTheme | null> {
  if (!hostPost()) return null;
  try {
    return await hostCall<HostTheme>({ type: "theme" }, 3000);
  } catch {
    return null;
  }
}

/** "host" = relay through Hollr; "local" = standalone, only this machine via /api/host/*. Decided by `servers()`. */
let mode: "host" | "local" | null = null;
const openedAt = Date.now();

export const hasHost = () => mode === "host";

let detecting: Promise<Server[]> | null = null;
/** ids of the last `servers()` answer: a cached id from another mode must not reach the wrong machine */
let known = new Set<string>();

/** Paired machines. An old Hollr without the relay never answers → standalone mode. */
export function servers(): Promise<Server[]> {
  detecting ??= detect().finally(() => {
    detecting = null;
  });
  return detecting;
}

async function detect(): Promise<Server[]> {
  let list: Server[] | null = null;
  if (mode !== "local" && hostPost()) {
    try {
      list = await hostCall<Server[]>({ type: "servers" }, 3000);
      mode = "host";
    } catch (err) {
      if (mode === "host") throw err;
    }
  }
  if (!list) {
    // mode only once `known` follows: a gate call in between would otherwise find no machine („Rechner unbekannt“)
    list = (await api<{ servers: Server[] }>("/api/host/servers")).servers;
    mode = "local";
  }
  known = new Set(list.map((s) => s.id));
  return list;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * One `hollr gate <command>` call on a machine (server id exactly as `servers()` returned it); the command must be in
 * the manifest's `host.gate` allowlist (Hollr relay) and in /api/host/gate's (standalone).
 */
export async function gate<T>(server: string, stdin: Record<string, unknown>, timeoutMs = 25_000, command = "sandcastle"): Promise<T> {
  // which channel (and which ids) exist is only known after the first servers answer
  if (mode === null) await servers();
  if (!known.has(server)) throw new Error("Rechner unbekannt");
  if (mode !== "host") return api<T>("/api/host/gate", { command, stdin });
  for (let attempt = 0; ; attempt++) {
    try {
      return await hostCall<T>({ type: "gate", server, command, stdin }, timeoutMs);
    } catch (err) {
      // desktop loads the plugin's allowlist right after opening and refuses until then
      const early = Date.now() - openedAt < 4000 && attempt < 5;
      if (early && /allowlist|nicht erlaubt/i.test(String(err))) await sleep(400);
      else throw err;
    }
  }
}

export const sc = {
  projects: (server: string, refresh = false) =>
    gate<{ projects: Project[] }>(server, refresh ? { op: "projects", refresh: true } : { op: "projects" }).then((r) => r.projects),
  status: (server: string) => gate<Status>(server, { op: "status" }, 10_000),
  /** without `offset` the log's tail (`max` bytes, the machine's default 64 KB), with it what follows from there */
  log: (server: string, path: string, offset?: number, max?: number) =>
    gate<LogChunk>(server, { op: "log", path, ...(offset === undefined ? {} : { offset }), ...(max === undefined ? {} : { max }) }),
  queue: (server: string, slug: string) => gate<QueueState>(server, { op: "queue", slug }),
  /** every project's queue file of the machine by slug; an older hollr answers „Unbekannte Operation“ */
  queues: (server: string) => gate<{ queues: Record<string, QueueState> }>(server, { op: "queues" }).then((r) => r.queues),
  /**
   * each given field replaces the stored one; `tickets` merges (null removes an issue's flags). `rev`: the queue's
   * revision the patch is based on – a file changed since is not written („stale: …“); undefined: none sent
   */
  queueSet: (server: string, slug: string, patch: QueuePatch, rev?: number) =>
    gate<QueueState>(server, { op: "queue-set", slug, ...patch, ...(rev === undefined ? {} : { rev }) }),
  /**
   * starts the track's next segment (`force`: also after a failed run; `session`: model and level of this start's
   * session instead of the machine's setting); an older hollr answers „Unbekannte Operation“
   */
  advance: (server: string, slug: string, track: string, force = false, session: SessionFields = {}) =>
    gate<AdvanceResult>(server, { op: "advance", slug, track, ...(force ? { force: true } : {}), ...session }, 60_000),
  /** Ctrl-C into the track's run, its lock ends „gestoppt“ */
  trackStop: (server: string, slug: string, track: string) => gate(server, { op: "track-stop", slug, track }),
  // ---- „Aufräumen“ of an ended track run (a server background job; `status` reports it per track)
  /** what the run left behind and what would be lost (read-only); refuses while the run is active */
  trackCleanupCheck: (server: string, slug: string, track: string) => gate<CleanupCheck>(server, { op: "track-cleanup-check", slug, track }, 60_000),
  /** queues the job and answers at once; a chosen step with a loss runs only when it is in `force` */
  trackCleanup: (server: string, slug: string, track: string, steps: CleanupStepId[], force: CleanupStepId[]) =>
    gate<{ cleanup: TrackCleanup }>(server, { op: "track-cleanup", slug, track, steps, force }, 60_000),
  /** a failed job again from its failed step */
  trackCleanupRetry: (server: string, slug: string, track: string) => gate<{ cleanup: TrackCleanup | null }>(server, { op: "track-cleanup-retry", slug, track }),
  /** drops a failed job */
  trackCleanupDismiss: (server: string, slug: string, track: string) => gate<{ cleanup: TrackCleanup | null }>(server, { op: "track-cleanup-dismiss", slug, track }),
  /**
   * the exact skill line `start` would send with the same arguments, and what its session and build agents would
   * start with – starts and writes nothing. A config without `agent` is filled in as every start does.
   */
  preview: (server: string, slug: string, config: RunConfigPatch, tickets: number[] = [], session: SessionFields = {}) =>
    gate<RunPreview>(server, { op: "preview", slug, config, ...(tickets.length ? { tickets } : {}), ...session }, 60_000),
  release: (server: string) => gate(server, { op: "release" }),
  /**
   * `note`: why the main checkout stayed behind its upstream (the grill reads the old state). `model` / `effort`
   * only when picked for this start – without them the machine's setting applies.
   */
  grillStart: (server: string, slug: string, g: GrillStart & SessionFields) =>
    gate<{ grill: Grill; note?: string }>(server, { op: "grill-start", slug, ...g }, 120_000),
  // ---- setup of a project on another machine („Maschine wechseln“); file contents only pass through, never kept
  /** checklist of the machine; `expect`: the files the source has (only those are checked) */
  setupCheck: (server: string, slug: string, expect: SetupFilePath[]) => gate<SetupCheck>(server, { op: "setup-check", slug, expect }, 60_000),
  /** starts `gh repo clone` detached; `setupCheck` reports the job */
  setupClone: (server: string, slug: string) => gate<{ path: string; job: SetupJob }>(server, { op: "setup-clone", slug }),
  /** the whitelisted files of the checkout: size and secret key names, no contents */
  setupFiles: (server: string, slug: string) =>
    gate<{ root: string | null; files: SetupFileInfo[] }>(server, { op: "setup-files", slug }).then((r) => r.files),
  setupFilesRead: (server: string, slug: string, paths: SetupFilePath[]) =>
    gate<{ files: { path: SetupFilePath; content: string }[] }>(server, { op: "setup-files-read", slug, paths }).then((r) => r.files),
  setupFilesWrite: (server: string, slug: string, files: { path: SetupFilePath; content: string }[], overwrite: boolean) =>
    gate<{ written: { path: SetupFilePath; size: number; mode: string }[] }>(server, { op: "setup-files-write", slug, files, overwrite }),
  setupInstall: (server: string, slug: string) => gate<{ job: SetupJob }>(server, { op: "setup-install", slug }),
  // ---- a PR's branch as a worktree space („Auschecken“); an older hollr answers „Unbekannte Operation“
  /** the machine's checkouts that have the branch (read-only) */
  branchCheckouts: (server: string, slug: string, branch: string) =>
    gate<{ checkouts: BranchCheckout[] }>(server, { op: "branch-checkouts", slug, branch }).then((r) => r.checkouts),
  /** opens the existing checkout of the branch, else fetches it, makes a worktree and starts its install */
  branchCheckout: (server: string, slug: string, branch: string) => gate<CheckoutResult>(server, { op: "branch-checkout", slug, branch }, 120_000),
  // ---- Versionen „Einrichten & Aktualisieren“ (server sandcastleupkeep.ts); an older hollr answers „Unbekannte Operation“
  /** per project of the machine and per asked slug it lacks: check, image, git, the steps' jobs */
  upkeepState: (server: string, slugs: string[]) =>
    gate<{ host: string; projects: UpkeepProject[] }>(server, { op: "upkeep-state", slugs }, 60_000).then((r) => r.projects),
  /** `project migrate --out <temp>` as diffs – writes nothing into the project */
  upkeepPreview: (server: string, slug: string) => gate<MigratePreview>(server, { op: "upkeep-preview", slug }, 150_000),
  /** worktree, branch lul-workr/migrate-bundle, commit, push, PR – detached */
  upkeepMigrate: (server: string, slug: string) => gate<{ job: UpkeepJob; worktree: string }>(server, { op: "upkeep-migrate", slug }),
  upkeepPull: (server: string, slug: string) => gate<{ job: UpkeepJob }>(server, { op: "upkeep-pull", slug }),
  upkeepImage: (server: string, slug: string) => gate<{ job: UpkeepJob }>(server, { op: "upkeep-image", slug }),
};

/** Each project's migration PR, by its fixed head branch (plugin /api, GitHub). */
export const upkeepPulls = (slugs: string[]) =>
  api<{ pulls: Record<string, HeadPull | null | { error: string }> }>(`/api/upkeep/pulls?slugs=${encodeURIComponent(slugs.join(","))}`).then((r) => r.pulls);

/** Gate `tools` – the Werkzeuge screen's: lul-workr's version, newest release and its update on a machine. */
export const tools = {
  list: (server: string) => toolsGate(server, { op: "list" }),
  /** starts `tools run lul-workr` detached on the machine; `list` then reports `running` and the log */
  updateLulWorkr: (server: string) => toolsGate(server, { op: "run", name: "lul-workr" }),
};

async function toolsGate(server: string, stdin: Record<string, unknown>): Promise<ToolState[]> {
  // the gate answers its errors as {error} with exit 0
  const r = await gate<{ tools?: ToolState[]; error?: string }>(server, stdin, 30_000, "tools");
  if (r.error || !r.tools) throw new Error(r.error ?? "Werkzeuge: keine Antwort");
  return r.tools;
}

/**
 * Gate `settings` – this machine's models (Settings › Modelle) with omp's models and thinking levels; without the
 * list when only the second, plain call answered. `no-gate`: the machine's hollr has no such gate (it answers
 * `not_allowed` – as {error} through the relay, as a failure through /api/host/gate). null: no answer.
 */
export const machineModels = (server: string): Promise<ModelsAnswer> =>
  askModels((omp) => gate<unknown>(server, omp ? { op: "get", omp: true } : { op: "get" }, omp ? 20_000 : 10_000, "settings"));

/** Opens the run's omp session in Hollr. */
export function openSession(server: string, pane: string): void {
  hostPost()?.({ hollr: 1, type: "open-session", server, pane });
}

/** Ends Hollr's overlay (the page shown over a chat): its ticket was closed, or (`board`) the user jumps into the board. */
export function peekClose(board = false): void {
  hostPost()?.({ hollr: 1, type: "peek-close", ...(board ? { board: true } : {}) });
}

/** Public links: Hollr Desktop opens them (postMessage from its iframe), iOS catches window.open. */
export function openExternal(url: string): void {
  if (!/^https?:\/\//i.test(url)) return;
  if (window.parent !== window) window.parent.postMessage({ type: "hollr-open-url", url }, "*");
  else window.open(url, "_blank");
}

/** text editing keeps its own ⌘/Ctrl keys (copy, paste, undo, select all, find) */
const EDITING_KEYS = new Set(["a", "c", "v", "x", "z", "y", "f"]);

// Hollr's shortcuts (⌘K search, ⌘1 overview, ⌘, settings, ⌘N, zoom …) also work while the board has the focus:
// a ⌘/Ctrl key the page didn't use goes to Hollr Desktop, which handles it as if typed there (desktop only –
// iOS has no such shortcuts in a web view)
window.addEventListener("keydown", (e) => {
  if (window.parent === window || e.defaultPrevented || !(e.metaKey || e.ctrlKey)) return;
  // ⌘←, ⌘⌫ … move and delete in text fields: only character keys can be Hollr's shortcuts
  if (e.key.length !== 1) return;
  if (EDITING_KEYS.has(e.key.toLowerCase()) && !e.altKey) return;
  window.parent.postMessage(
    { type: "hollr-key", key: e.key, code: e.code, metaKey: e.metaKey, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey },
    "*",
  );
  e.preventDefault();
});
