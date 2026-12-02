/** Pure board logic: which run has a ticket, phase texts, branch colours, test flags, durations. */
import type { Phase, Run, RunIssue, Status, TicketFlags } from "./types";

export interface TicketRun {
  server: string;
  run: Run;
  issue: RunIssue;
}

/** n → its newest run on any machine for this repo; a live run beats an ended one. */
export function ticketRuns(statuses: Map<string, Status>, slug: string): Map<number, TicketRun> {
  const out = new Map<number, TicketRun>();
  const rank = (r: Run) => (r.status !== "ended" ? 1e15 : 0) + Date.parse(r.startedAt ?? r.endedAt ?? "0");
  for (const [server, status] of statuses)
    for (const run of status.runs) {
      if (run.slug !== slug) continue;
      for (const issue of run.issues) {
        const cur = out.get(issue.n);
        if (!cur || rank(run) > rank(cur.run)) out.set(issue.n, { server, run, issue });
      }
    }
  return out;
}

export const PHASE_TEXT: Record<Phase, string> = {
  queued: "wartet",
  planned: "geplant",
  building: "baut",
  reviewing: "Review",
  merged: "gemergt",
  failed: "fehlgeschlagen",
  "no-commits": "ohne Commits",
};

/** building/reviewing tickets must not be moved or reflagged – the loop has them. */
export const isBusy = (phase: Phase | undefined) => phase === "building" || phase === "reviewing";

const BRANCH_COLOURS = ["--blue", "--orange", "--green", "--pink", "--cyan", "--yellow", "--purple", "--red"];

/** Stable colour per branch name, so tickets of one batch branch share it on every machine. */
export function branchColour(branch: string): string {
  let h = 0;
  for (const c of branch) h = (h * 31 + (c.codePointAt(0) ?? 0)) >>> 0;
  return `var(${BRANCH_COLOURS[h % BRANCH_COLOURS.length]})`;
}

/** `video` implies `testnote`, either implies `deploy` (as the gate stores it). */
export function normaliseFlags(f: TicketFlags, changed: keyof TicketFlags): TicketFlags {
  const next = { ...f };
  if (changed === "video" && next.video) next.testnote = true;
  if ((changed === "video" || changed === "testnote") && (next.video || next.testnote)) next.deploy = true;
  if (changed === "deploy" && !next.deploy) {
    next.testnote = false;
    next.video = false;
  }
  if (changed === "testnote" && !next.testnote) next.video = false;
  return next;
}

/** "vor 5 Min." style durations for start times. */
export function since(iso: string | null, now = Date.now()): string {
  if (!iso) return "";
  const min = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (min < 60) return `${min} Min.`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h} Std. ${min % 60} Min.` : `${Math.floor(h / 24)} T.`;
}
