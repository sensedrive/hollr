// „Live starten“ outside a session (sidebar Live card, ⌥Space, the empty Inbox): Live on the omp session on screen,
// else the last one opened that can do Live. Same entry points as the session's own Live button (AgentView): the
// local conversation in mode „Lokal“ where it can run, else omp /live.
import { liveActive, startLive } from "./live.svelte";
import { app, findPane, go, mySessions, nav, tabName } from "./store.svelte";
import { checkVoice, startVoice, stopVoice, useLocalLive, voiceActive } from "./voice/voice.svelte";

export interface LiveTarget {
  server: string;
  pane: string;
  title: string;
}

/** a call (omp /live or the local conversation) runs */
export const liveRunning = () => liveActive() || voiceActive();

function target(server: string, pane: string): LiveTarget | undefined {
  const ref = findPane(server, pane);
  if (!ref || ref.pane.agent !== "omp" || !(ref.pane.live || useLocalLive(server))) return undefined;
  return { server, pane, title: tabName(ref.tab.label, ref.workspace.label) };
}

/** where „Live starten“ would talk: the session on screen, else the newest of „my sessions“; none → nothing to start */
export function liveTarget(): LiveTarget | undefined {
  const r = nav.route;
  if (r.view === "agent") {
    const here = target(r.server, r.pane);
    if (here) return here;
  }
  for (const id of mySessions.ids) {
    const i = id.indexOf("|");
    const server = id.slice(0, i);
    if (!app.servers.some((s) => s.id === server)) continue;
    const hit = target(server, id.slice(i + 1));
    if (hit) return hit;
  }
  return undefined;
}

/** opens the target session and starts Live there; a running call stays as it is */
export async function startLiveAnywhere(): Promise<void> {
  if (liveRunning()) return;
  const at = liveTarget();
  if (!at) return;
  go({ view: "agent", server: at.server, pane: at.pane });
  await checkVoice(at.server);
  if (useLocalLive(at.server)) await startVoice(at.server, at.pane, at.title);
  else await stopVoice().then(() => startLive(at.server, at.pane, at.title));
}
