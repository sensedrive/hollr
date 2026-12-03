// The one machine scope of the lists that span machines (Läufe & Grills, Inbox, Chats): „Alle“ in the machine switcher
// shows every machine's entries (with machine pills), a machine picked there only its own. Spaces need one machine:
// under „Alle“ they are grouped by machine. The picked machine is the current server (currentServer.svelte.ts) – it
// follows the open session – so the switcher and the lists below never disagree. Remembered per computer.
import { currentServer } from "./currentServer.svelte";

const KEY = "hollr.machineScope";

const scope = $state({ all: localStorage.getItem(KEY) !== "one" });

/** null = „Alle“; else the id of the one machine the lists show */
export function machineFilter(): string | null {
  return scope.all ? null : currentServer() || null;
}

/** „Alle“ (true) or just the current machine (false) – the switcher's „Alle“ and its machine avatars set it */
export function setAllMachines(all: boolean) {
  scope.all = all;
  try {
    localStorage.setItem(KEY, all ? "all" : "one");
  } catch {}
}
