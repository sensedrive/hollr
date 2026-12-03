// Plugins on a server (`plugins` gate, server/src/plugins.ts): list them, start one's web UI, update them.
import { gate } from "./api";
import { t } from "./i18n";
import { settings } from "./settings.svelte";

// ---- pinned plugins: shown as their own entries in the sidebar's top navigation

export const isPinned = (server: string, id: string) => settings.pinnedPlugins.some((p) => p.server === server && p.id === id);

export function togglePin(server: string, id: string, name: string): void {
  settings.pinnedPlugins = isPinned(server, id)
    ? settings.pinnedPlugins.filter((p) => !(p.server === server && p.id === id))
    : [...settings.pinnedPlugins, { server, id, name }];
}

export interface PluginInfo {
  id: string;
  name: string;
  description?: string;
  version?: string;
  /** gate commands the app relays for the plugin page */
  host?: { gate: string[] };
  error?: string;
}

export const listPlugins = (server: string) =>
  gate<{ plugins: PluginInfo[] }>(server, "plugins", { op: "list" }).then((r) => r.plugins);

/** Starts the plugin if needed; `url` is http://localhost:<port>/#token=… on the server. */
export const openPlugin = (server: string, id: string) =>
  gate<{ port: number; url: string }>(server, "plugins", { op: "open", id });

/** A plugin's git checkout against its upstream (`plugins` gate, op `updates`/`update`). */
export interface PluginUpdate {
  /** installed manifest version */
  version: string;
  /** manifest version on the upstream branch; null when unknown */
  latest: string | null;
  /** upstream commits touching the plugin folder that are not here yet */
  behind: number;
  /** behind > 0 and nothing blocks the update */
  available: boolean;
  /** German, short: why it can't be updated */
  blocked: string | null;
  /** the upstream, e.g. "origin/main" */
  source: string | null;
}

export const OLD_SERVER = "Hollr auf diesem Server kann Plugins noch nicht aktualisieren – in Werkzeuge aktualisieren.";

/** Fetches every plugin checkout's upstream (slow: git). null = the server's hollr is too old for updates
 *  (it answers unknown ops with the plugin list). */
export const pluginUpdates = (server: string) =>
  gate<{ updates?: Record<string, PluginUpdate> }>(server, "plugins", { op: "updates" }, true).then((r) => r.updates ?? null);

type Updated = (server: string, id: string) => void;
const updatedListeners = new Set<Updated>();

/** Called after every successful update (to reload that plugin's open page); returns the unsubscribe. */
export function onPluginUpdated(fn: Updated): () => void {
  updatedListeners.add(fn);
  return () => updatedListeners.delete(fn);
}

/** Fast-forwards the plugin's checkout and stops it, so the next open runs the new code. Throws the German reason. */
export async function updatePlugin(server: string, id: string): Promise<PluginUpdate> {
  const r = await gate<{ update?: PluginUpdate }>(server, "plugins", { op: "update", id }, true);
  if (!r.update) throw new Error(t(OLD_SERVER));
  for (const fn of updatedListeners) fn(server, id);
  return r.update;
}

/** „Update v0.4.0“, or „Update · 3 Änderungen“ when the upstream's version is unknown or unchanged */
export const updateLabel = (u: PluginUpdate) =>
  u.latest && u.latest !== u.version ? t("Update v{v}", { v: u.latest }) : t("Update · {n} Änderungen", { n: u.behind });

/** per server for this app session: whether it lists the Sandcastle plugin (the board) */
const hasBoard = new Map<string, Promise<boolean>>();

function listsBoard(server: string) {
  let p = hasBoard.get(server);
  if (!p) {
    p = listPlugins(server).then(
      (l) => l.some((x) => x.id === "sandcastle" && !x.error),
      () => {
        hasBoard.delete(server); // offline or too old: ask again next time
        return false;
      },
    );
    hasBoard.set(server, p);
  }
  return p;
}

/** The server whose Sandcastle board to show: `prefer` when it has the plugin, else the first of `servers` that does. */
export async function boardServer(prefer: string, servers: string[]): Promise<string | undefined> {
  if (await listsBoard(prefer)) return prefer;
  for (const s of servers) if (s !== prefer && (await listsBoard(s))) return s;
  return undefined;
}

/** A ticket the Sandcastle plugin's search found (plugins/sandcastle/src/search.ts). */
export interface TicketHit {
  kind: "jira" | "issue";
  /** JIRA key (kind jira) */
  key?: string;
  /** GitHub issue number (kind issue) */
  n?: number;
  title: string;
  status: string;
  type?: string;
  /** owner/repo of the project */
  slug: string;
  project: string;
}

/** JIRA tickets and GitHub issues of every lul-workr project on `server` (the `plugins` gate's read-only api op). */
export const searchTickets = (server: string, q: string) =>
  gate<{ items?: TicketHit[] }>(server, "plugins", {
    op: "api",
    id: "sandcastle",
    path: `/api/search?q=${encodeURIComponent(q)}&limit=20`,
  }).then((r) => r.items ?? []);
