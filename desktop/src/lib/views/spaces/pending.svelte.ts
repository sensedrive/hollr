// Space actions that take a while (end a space, remove a worktree with its branch …) run in the background: the
// dialog closes at once and the space shows a spinner in the sidebar until the server is done, so the user can keep
// working. A failure comes back as a message.
import { SvelteMap } from "svelte/reactivity";
import { alertAsk } from "$lib/ask.svelte";
import { t } from "$lib/i18n";
import { refresh, refreshSpaces } from "$lib/store.svelte";

/** `${server}|${ws}` → what is being done to it (the spinner's tooltip, e.g. „Worktree wird entfernt …“) */
export const pendingSpaces = new SvelteMap<string, string>();

/** Runs `op` without waiting for it; `spaces` (the space and what goes with it) spin until the lists are fresh. */
export function runInBackground(
  server: string,
  spaces: { id: string; label: string }[],
  what: string,
  op: () => Promise<unknown>,
): void {
  const keys = spaces.map((s) => `${server}|${s.id}`);
  for (const k of keys) pendingSpaces.set(k, what);
  void op()
    .catch((e) =>
      alertAsk(t("„{name}“ – Fehler", { name: spaces[0]?.label ?? "" }), e instanceof Error ? e.message : String(e)),
    )
    // fresh lists first, so the space doesn't flash back without its spinner before it disappears
    .finally(async () => {
      await Promise.all([refreshSpaces(server), refresh(server)]).catch(() => {});
      for (const k of keys) pendingSpaces.delete(k);
    });
}
