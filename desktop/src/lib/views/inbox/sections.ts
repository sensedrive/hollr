// The start tab's order (next-start.html): every session lands in one section – „Braucht dich“ (a question,
// Freigabe or waiting agent), „Neu fertig“ (an unread result), „Arbeitet gerade“, „Ruhig“ – or in none: a
// Sandcastle run or grill that is quiet lives in the sidebar's Sandcastle mode, a plain shell only counts when it
// was opened in Hollr. A run's session that outlived its run (herdr still says working while it waits on background
// jobs) is quiet, not at work. „Ruhig“ lists by space, newest activity first; what is still longer than a day goes to
// „Ältere“.
import type { InboxKind } from "$lib/inbox";

export type StartSection = "needs" | "fresh" | "working" | "quiet";

/** „Braucht dich“: a question or Freigabe, an agent that waits – what the sidebar's Inbox badge counts */
export const needsYou = (kind: InboxKind) => kind === "ask" || kind === "waiting";

/** a quiet session that was still longer than this goes under „Ältere“ */
export const OLDER_MS = 24 * 3_600_000;

export interface SectionInput {
  status: string;
  /** the agent kind; absent for a plain shell */
  agent?: string | null;
  /** its Inbox entry, when it has one (unanswered question, unread result …) */
  entry?: InboxKind;
  /** a space Hollr opened for a Sandcastle run or a grill */
  castle: boolean;
  /** opened or started in Hollr (mySessions) */
  mine: boolean;
  /** a Sandcastle run's session whose run ended, still working on background jobs (the server's `lingering`) */
  lingering?: boolean;
}

export function sectionOf(s: SectionInput): StartSection | null {
  if (s.entry && needsYou(s.entry)) return "needs";
  if (s.entry === "done" || s.entry === "error") return "fresh";
  if (s.lingering) return "quiet";
  if (s.status === "working") return "working";
  if (s.castle) return null;
  return s.agent || s.mine ? "quiet" : null;
}

export interface QuietGroup<T> {
  /** the space's key */
  key: string;
  /** newest activity first */
  items: T[];
  /** its newest activity (ms) */
  at: number;
}

/**
 * „Ruhig“ by space: each session goes to the recent or the older part by its own last activity, then into its
 * space's group there; groups and their sessions newest first.
 */
export function quietGroups<T>(items: T[], space: (t: T) => string, at: (t: T) => number, now: number): { recent: QuietGroup<T>[]; older: QuietGroup<T>[] } {
  const group = (list: T[]) => {
    const by = new Map<string, T[]>();
    for (const t of [...list].sort((a, b) => at(b) - at(a))) by.set(space(t), [...(by.get(space(t)) ?? []), t]);
    return [...by].map(([key, items]) => ({ key, items, at: at(items[0]!) }));
  };
  const old = (t: T) => now - at(t) > OLDER_MS;
  return { recent: group(items.filter((t) => !old(t))), older: group(items.filter(old)) };
}
