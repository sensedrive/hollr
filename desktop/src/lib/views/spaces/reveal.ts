// „Im Seitenleisten-Reiter zeigen“: when you jump to a session or space (from the Inbox, ⌘K, a notification, the
// Kontext panel, …) the sidebar switches to the mode that lists it, unfolds what hides it and scrolls it into view.
// The pure part: which mode, which folded groups. The request (revealState.svelte.ts) comes from the route (Shell).
import type { HollrEntry } from "./hollrGroups";
import type { FullSpace } from "./spaces";

export type SidebarMode = "spaces" | "chats" | "sandcastle";

/** The sidebar mode that lists a space: the chats workspace → Chats; a Sandcastle run, grill or leftover session →
 *  Läufe & Grills – unless it is hidden (`hiddenNow`: hidden and not waiting for you), then only „Versteckt“ under
 *  Spaces has it; everything else → Spaces. */
export function revealMode(sp: Pick<FullSpace, "origin"> | undefined, hiddenNow: boolean): SidebarMode {
  if (sp?.origin === "chat") return "chats";
  if ((sp?.origin === "sandcastle" || sp?.origin === "grill") && !hiddenNow) return "sandcastle";
  return "spaces";
}

/** The groups of „Läufe & Grills“ (SandcastleList's fold keys) that must be open to show the entry. */
export function sandcastleOpens(e: Pick<HollrEntry, "kind" | "section">): string[] {
  const kind = e.kind === "grill" ? "grills" : "runs";
  switch (e.section) {
    case "waiting":
      return ["waiting"];
    case "older":
      return ["older"];
    case "done":
      return [kind, `${kind}Done`];
    default:
      return [kind];
  }
}

/** What the Spaces list must open to show `sp`: „Versteckt“ when it is hidden (`hiddenNow`), else the repo group
 *  (its main space's id) a worktree is folded into. */
export function spacesOpens(sp: FullSpace, spaces: FullSpace[], hiddenNow: boolean): { hidden: boolean; repo?: string } {
  if (hiddenNow) return { hidden: true };
  if (!sp.isWorktree || !sp.repo) return { hidden: false };
  const main = spaces.find((s) => !s.isWorktree && s.repo === sp.repo);
  return main ? { hidden: false, repo: main.id } : { hidden: false };
}

/** Scrolls the first row marked `data-reveal` with one of `keys` (the session first, then its space) in `roots` into
 *  view – nearest, smooth unless the system reduces motion. */
export function scrollToReveal(roots: (ParentNode | undefined)[], keys: string[]) {
  for (const key of keys)
    for (const root of roots) {
      const el = root?.querySelector(`[data-reveal~="${CSS.escape(key)}"]`);
      if (!el) continue;
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
      return;
    }
}
