// The sidebar's reveal request (reveal.ts): the Shell sets it when the route moves to another session or space, the
// list of the mode that shows it (SpacesSidebar, SandcastleList, ChatList) unfolds and scrolls to it – once.
import type { SidebarMode } from "./reveal";

export interface RevealRequest {
  seq: number;
  mode: SidebarMode;
  server: string;
  ws: string;
  pane?: string;
  /** a list took care of it (a list that mounts later, after a manual mode switch, leaves it alone) */
  done: boolean;
}

export const reveal = $state<{ req: RevealRequest | null }>({ req: null });

let seq = 0;

export function requestReveal(r: Omit<RevealRequest, "seq" | "done">) {
  reveal.req = { ...r, seq: ++seq, done: false };
}

/** the open request for `mode`, marked as taken; null when there is none */
export function takeReveal(mode: SidebarMode): RevealRequest | null {
  const r = reveal.req;
  if (!r || r.done || r.mode !== mode) return null;
  r.done = true;
  return r;
}

/** the rows a request may point at, the session's first */
export const revealKeys = (r: RevealRequest) => [...(r.pane ? [`${r.server}|${r.pane}`] : []), `${r.server}|${r.ws}`];
