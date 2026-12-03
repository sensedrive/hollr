// Spaces = herdr workspaces with repo / worktree info (server: `hollr gate spaces` / `space`).
import { gate } from "$lib/api";
import type { Space } from "$lib/git";
import { t } from "$lib/i18n";
import { confirmAsk } from "$lib/ask.svelte";
import { runInBackground } from "./pending.svelte";

/** the fields the server sends beyond `Space` in git.ts */
export type FullSpace = Space & {
  number?: number;
  focused?: boolean;
  status?: string;
  paneCount?: number;
  /** its folder is gone (a worktree removed outside herdr) – it can only be closed */
  missing?: boolean;
  /** hidden from the lists – kept on the server, the phone shows the same (hiddenSpaces.svelte.ts) */
  hidden?: boolean;
  /** opened by Hollr for a Sandcastle run or a grill: listed apart from the user's own spaces; "chat": the one
   *  workspace of omp chats without a project (sidebar „Chats“) */
  origin?: "sandcastle" | "grill" | "chat";
  /** a Sandcastle space's pull request (its run's); `state` once GitHub answered */
  pr?: { n: number; url: string; state?: "open" | "merged" | "closed"; title?: string; mergedAt?: string };
  /** the Sandcastle run it belongs to: a run's session and worktree share the id (hollrGroups.ts); `outcome` once
   *  the run's flow ended (server spacetidy.ts) */
  run?: { id: string; project: string; kind: "session" | "worktree"; outcome?: "ok" | "failed" | "aborted" };
  git?: Space["git"] & { lastCommit?: { hash: string; subject: string; at: number } };
};

/** repo main checkout first, its worktrees nested below; other workspaces standalone */
export function groupSpaces(spaces: FullSpace[]): { key: string; spaces: FullSpace[] }[] {
  const groups: { key: string; spaces: FullSpace[] }[] = [];
  for (const s of spaces) {
    if (s.isWorktree) continue;
    const worktrees = spaces.filter((w) => w.isWorktree && w.repo && w.repo === s.repo);
    groups.push({ key: s.id, spaces: [s, ...worktrees] });
  }
  const placed = new Set(groups.flatMap((g) => g.spaces.map((s) => s.id)));
  for (const o of spaces) if (!placed.has(o.id)) groups.push({ key: o.id, spaces: [o] });
  return groups;
}

export interface CloseInfo {
  ws: string;
  label: string;
  root: string;
  isWorktree: boolean;
  git: boolean;
  branch?: string;
  changed: number;
  add: number;
  del: number;
  unpushed: number;
  remoteBranch: boolean;
  defaultBranch: boolean;
  agents: number;
  /** the folder is gone: only closing is possible */
  missing?: boolean;
  /** worktree spaces that close with this repo's main space (herdr's group; older servers don't send it) */
  group?: { ws: string; label: string; root: string; agents: number; missing: boolean }[];
}

export interface SpaceRequest {
  op: "create" | "worktree" | "close" | "info" | "rename" | "worktrees" | "open";
  cwd?: string;
  label?: string;
  ws?: string;
  branch?: string;
  base?: string;
  agent?: string;
  removeWorktree?: boolean;
  force?: boolean;
  deleteBranch?: boolean;
  deleteRemote?: boolean;
  /** close the main space together with its worktree spaces (`CloseInfo.group`) */
  group?: boolean;
}

export interface WorktreeCheckout {
  branch: string;
  label: string;
  path: string;
  /** set when that checkout already has a space */
  open?: string;
  linked: boolean;
}

export const space = (server: string, req: SpaceRequest) => gate<{ ws?: string; pane?: string }>(server, "space", req);
export const worktreeCheckouts = (server: string, ws: string) =>
  gate<{ worktrees: WorktreeCheckout[] }>(server, "space", { op: "worktrees", ws });
export const closeInfo = (server: string, ws: string) => gate<CloseInfo>(server, "space", { op: "info", ws });

/** herdr workspace close – all tabs and agents in the space end (and grouped worktrees when needed). Asks first when
 *  agents run; the close itself runs in the background (pending.svelte.ts). False: the user said no. */
export async function ejectSpace(server: string, ws: string, label: string): Promise<boolean> {
  const info = await closeInfo(server, ws);
  const agents = info.agents + (info.group ?? []).reduce((n, g) => n + g.agents, 0);
  const group = info.group ?? [];
  if (agents > 0 || group.length) {
    const ok = await confirmAsk(t("„{name}“ beenden?", { name: label }), {
      text: [
        t("Alle Tabs und Agenten werden beendet, Dateien und Branch bleiben."),
        group.length ? t("Beendet mit: {names}", { names: group.map((g) => g.label).join(", ") }) : "",
      ].filter(Boolean).join("\n"),
      ok: t("Space beenden"),
      danger: true,
    });
    if (!ok) return false;
  }
  runInBackground(server, [{ id: ws, label }, ...group.map((g) => ({ id: g.ws, label: g.label }))], t("Wird beendet …"), () =>
    space(server, { op: "close", ws, ...(group.length ? { group: true } : {}) }));
  return true;
}

export const folderOf = (root: string) => root.split("/").filter(Boolean).pop() ?? root;
