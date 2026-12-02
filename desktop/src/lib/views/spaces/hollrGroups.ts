// „Sandcastle & Grills“ in the sidebar: one entry per Sandcastle run (its session and worktree spaces share
// `run.id`), per grill, per leftover session – sorted by where they stand instead of herdr's order:
//   active  – works, waits for you, or a run without its PR yet, a grill still going
//   review  – the run's PR is open
//   done    – the PR is merged or closed, the grill finished (the server tidies these up, spacetidy.ts)
//   older   – „Sandcastle …“ sessions no run is known for any more
import type { FullSpace } from "./spaces";

export type HollrSection = "active" | "review" | "done" | "older";
export const HOLLR_SECTIONS: readonly HollrSection[] = ["active", "review", "done", "older"];

export interface HollrEntry {
  key: string;
  kind: "run" | "grill" | "session";
  /** all its spaces – the session first */
  spaces: FullSpace[];
  /** what a click opens: the session, else the worktree */
  primary: FullSpace;
  /** the run's worktree space, when it has one besides the session */
  worktree?: FullSpace;
  pr?: FullSpace["pr"];
  name: string;
  section: HollrSection;
}

const busy = (status: string) => status === "working" || status === "blocked";
const projectOf = (sp: FullSpace) => sp.run?.project ?? /^Sandcastle (\S+)/.exec(sp.label)?.[1] ?? sp.repo;

/** The entries by section; `statusOf` is the sidebar's live status of a space. */
export function hollrEntries(
  spaces: FullSpace[],
  statusOf: (sp: FullSpace) => string,
): Record<HollrSection, HollrEntry[]> {
  const byRun = new Map<string, FullSpace[]>();
  const single: FullSpace[] = [];
  for (const sp of spaces) {
    if (sp.origin === "sandcastle" && sp.run) byRun.set(sp.run.id, [...(byRun.get(sp.run.id) ?? []), sp]);
    else if (sp.origin === "sandcastle" || sp.origin === "grill") single.push(sp);
  }
  const groups = [...byRun.values(), ...single.map((sp) => [sp])];

  const entries = groups.map((members): HollrEntry & { project?: string } => {
    const sorted = [...members].sort((a, b) => Number(a.run?.kind === "worktree") - Number(b.run?.kind === "worktree"));
    const primary = sorted[0]!;
    const worktree = sorted.find((s) => s.run?.kind === "worktree" || s.isWorktree);
    const pr = sorted.find((s) => s.pr)?.pr;
    const kind = primary.origin === "grill" ? "grill" : primary.run ? "run" : "session";
    const working = sorted.some((s) => busy(statusOf(s)));
    const byPr: HollrSection | null =
      pr?.state === "merged" || pr?.state === "closed" ? "done" : pr ? "review" : null;
    const section: HollrSection = working
      ? "active"
      : kind === "grill"
        ? statusOf(primary) === "done" ? "done" : "active"
        : (byPr ?? (kind === "run" ? "active" : "older"));
    // the worktree's name carries PR and title; „Sandcastle tendr · …“ needs no prefix inside this group
    const project = sorted.map(projectOf).find(Boolean);
    const name = (worktree ?? primary).label
      .replace(/^Sandcastle \S+(?: · )?/, "")
      .replace(/^(?:Auto-)?Grill /, "");
    return { key: primary.id, kind, spaces: sorted, primary, worktree: worktree !== primary ? worktree : undefined, pr, name: name || (project ?? primary.label), section, project };
  });
  // the project only where it tells entries apart: several projects among what still runs or waits
  const live = new Set(entries.filter((e) => e.section !== "older").map((e) => e.project).filter(Boolean));
  for (const e of entries)
    if (live.size > 1 && e.section !== "older" && e.project && !e.name.startsWith(e.project)) e.name = `${e.project} · ${e.name}`;

  const out: Record<HollrSection, HollrEntry[]> = { active: [], review: [], done: [], older: [] };
  for (const e of entries) out[e.section].push(e);
  // newest first: by PR, else by herdr's number
  const rank = (e: HollrEntry) => e.pr?.n ?? 0;
  const num = (e: HollrEntry) => Math.max(...e.spaces.map((s) => s.number ?? 0));
  for (const list of Object.values(out)) list.sort((a, b) => rank(b) - rank(a) || num(b) - num(a));
  return out;
}
