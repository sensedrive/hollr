// The sidebar's „Sandcastle“ mode across machines: every paired server's run, grill and leftover Sandcastle spaces
// (app.spaces holds them for all servers) in one list (hollrGroups.ts), with what each server's `sandcastle` gate
// reports about its runs and grills (step, progress, waiting) and the grill's ticket title from the Sandcastle plugin.
import { gate } from "$lib/api";
import { dotStatus, resultSeen } from "$lib/inbox.svelte";
import { boardServer } from "$lib/plugins";
import { allPanes, app, refreshSpaces } from "$lib/store.svelte";
import { statusRank } from "$lib/views/dashboard/util";
import { bySection, type HollrEntry, hollrEntries, type SandcastleLive } from "./hollrGroups";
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

/** Every machine's entries by section; hidden spaces only while they wait for you, like the Spaces list. */
export function sandcastleSections() {
  const entries: HollrEntry[] = app.servers.flatMap((s) => {
    const spaces = ((app.spaces[s.id] ?? []) as FullSpace[])
      .filter((sp) => sp.origin && sp.origin !== "chat" && (!sp.hidden || spaceStatus(s.id, sp) === "blocked"));
    if (!spaces.length) return [];
    return hollrEntries(s.id, spaces, (sp) => spaceStatus(s.id, sp), live[s.id], (sp) => panesOf(s.id, sp.id).map((r) => r.pane.pane));
  });
  return bySection(entries);
}

// ---- a grill's ticket title: its GitHub issue, asked once per app session from a server with the Sandcastle plugin

const titles = $state<Record<string, string>>({});
/** asked already (not reactive: written while the list renders) */
const asked = new Set<string>();

async function lookUpTitle(key: string, slug: string, n: number) {
  const ids = app.servers.filter((s) => !app.errors[s.id]).map((s) => s.id);
  const server = ids.length ? await boardServer(ids[0]!, ids) : undefined;
  if (!server) return;
  const r = await gate<{ title?: string }>(server, "plugins", {
    op: "api",
    id: "sandcastle",
    path: `/api/issue?slug=${encodeURIComponent(slug)}&n=${n}`,
  });
  if (typeof r.title === "string") titles[key] = r.title;
}

/** `slug#n`'s title once known; the first call looks it up */
export function issueTitle(slug: string, n: number): string | undefined {
  const key = `${slug}#${n}`;
  if (!asked.has(key)) {
    asked.add(key);
    void lookUpTitle(key, slug, n).catch(() => {});
  }
  return titles[key];
}
