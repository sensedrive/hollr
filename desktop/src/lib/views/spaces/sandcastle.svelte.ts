// The sidebar's „Läufe & Grills“ mode across machines: the run, grill and leftover Sandcastle spaces of every machine
// in the switcher's scope (machineScope.svelte.ts; app.spaces holds them for all servers) in one list (hollrGroups.ts),
// with what each server's `sandcastle` gate reports about its runs and grills (step, progress, waiting), and titles
// looked up in the Sandcastle plugin: a ticket's JIRA summary, a grill's GitHub issue.
import { gate } from "$lib/api";
import { dotStatus, resultSeen } from "$lib/inbox.svelte";
import { machineFilter } from "$lib/machineScope.svelte";
import { boardServer } from "$lib/plugins";
import { allPanes, app, refreshSpaces } from "$lib/store.svelte";
import { statusRank } from "$lib/views/dashboard/util";
import { bySection, entryTitle, type HollrEntry, hollrEntries, type SandcastleLive } from "./hollrGroups";
import type { FullSpace } from "./spaces";

/** the space's sessions, the one that needs you first */
export const panesOf = (server: string, ws: string) =>
  allPanes(server).filter((r) => r.workspace.id === ws).sort((a, b) => statusRank(a) - statusRank(b));

/** live status from the sessions (fresher than the space list), else what the server reported */
export function spaceStatus(server: string, sp: FullSpace): string {
  const panes = panesOf(server, sp.id);
  for (const s of ["blocked", "working", "done", "idle"])
    if (panes.some((r) => dotStatus(server, r.pane) === s)) return s;
  const reported = sp.status ?? "unknown";
  if (reported === "done" && panes.length && panes.every((r) => r.pane.status !== "done" || resultSeen(server, r.pane))) return "idle";
  return reported;
}

/** per server: the `sandcastle` gate's runs and grills (absent: not loaded, or a server without that gate) */
const live = $state<Record<string, SandcastleLive>>({});

async function loadLive(server: string) {
  try {
    const r = await gate<Partial<SandcastleLive>>(server, "sandcastle", { op: "status" }, true);
    if (r.runs && r.grills) live[server] = { runs: r.runs, grills: r.grills };
  } catch {
    // offline or an older server: the list still shows what the spaces know
  }
}

/** Reloads the runs and grills of every reachable server (and, with `spaces`, their spaces too). */
export async function refreshSandcastle(spaces = false) {
  const reachable = app.servers.filter((s) => !app.errors[s.id]).map((s) => s.id);
  await Promise.all([...reachable.map(loadLive), spaces && refreshSpaces()]);
}

/** The entries of the machines in scope by section; hidden spaces only while they wait for you, like the Spaces list. */
export function sandcastleSections() {
  const only = machineFilter();
  const entries: HollrEntry[] = app.servers.filter((s) => !only || s.id === only).flatMap((s) => {
    const spaces = ((app.spaces[s.id] ?? []) as FullSpace[])
      .filter((sp) => sp.origin && sp.origin !== "chat" && (!sp.hidden || spaceStatus(s.id, sp) === "blocked"));
    if (!spaces.length) return [];
    return hollrEntries(s.id, spaces, (sp) => spaceStatus(s.id, sp), live[s.id], (sp) => panesOf(s.id, sp.id).map((r) => r.pane.pane));
  });
  return bySection(entries);
}

// ---- titles from the Sandcastle plugin, asked once per app session from a server that has it

const looked = $state<Record<string, string>>({});
/** asked already (not reactive: written while the list renders) */
const asked = new Set<string>();
/** the plugin's projects: name → owner/repo */
let slugs: Promise<Map<string, string>> | undefined;

async function pluginApi<T>(path: string): Promise<T | undefined> {
  const ids = app.servers.filter((s) => !app.errors[s.id]).map((s) => s.id);
  const server = ids.length ? await boardServer(ids[0]!, ids) : undefined;
  return server ? gate<T>(server, "plugins", { op: "api", id: "sandcastle", path }) : undefined;
}

function slugOf(project: string): Promise<string | undefined> {
  slugs ??= pluginApi<{ projects?: { slug: string; name: string }[] }>("/api/projects")
    .then((r) => new Map((r?.projects ?? []).map((p) => [p.name, p.slug])))
    .catch(() => {
      slugs = undefined; // offline: ask again next time
      return new Map();
    });
  return slugs.then((m) => m.get(project));
}

async function lookUp(key: string, find: () => Promise<string | undefined>) {
  const title = await find();
  if (title) looked[key] = title;
}

/** `key`'s title once known; the first call starts `find` */
function lookedUp(key: string, find: () => Promise<string | undefined>): string | undefined {
  if (!asked.has(key)) {
    asked.add(key);
    void lookUp(key, find).catch(() => {});
  }
  return looked[key];
}

/** What the list shows of an entry (hollrGroups `entryTitle`); a name without words of its own takes its first
 *  ticket's JIRA summary, a grill's also its GitHub issue's title – looked up once, shown when they arrive. */
export function sandcastleTitle(e: HollrEntry) {
  const own = entryTitle(e);
  if (own.summary) return own;
  const slug = e.grill?.slug ?? e.run?.slug ?? null;
  const key = own.keys[0];
  const ticket = key
    ? lookedUp(`jira:${key}`, async () => {
      const s = slug ?? (e.project ? await slugOf(e.project) : undefined);
      if (!s) return undefined;
      const r = await pluginApi<{ ticket?: { summary?: string } }>(`/api/jira/issue?slug=${encodeURIComponent(s)}&key=${encodeURIComponent(key)}`);
      return r?.ticket?.summary;
    })
    : undefined;
  const g = e.grill;
  const issue = g?.slug && g.n !== null
    ? lookedUp(`issue:${g.slug}#${g.n}`, async () =>
      (await pluginApi<{ title?: string }>(`/api/issue?slug=${encodeURIComponent(g.slug!)}&n=${g.n}`))?.title)
    : undefined;
  return entryTitle(e, { ticket, issue });
}
