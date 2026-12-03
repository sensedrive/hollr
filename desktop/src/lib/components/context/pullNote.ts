// What the Kontext tab says in „Pull Request“ while it has none to show – pure, so the words match where the run or
// grill really is (a grill's spec PR comes in step 4 of 7; a run's PR after its loop).

export type PullNote =
  /** grill before step 4 */
  | "spec-later"
  /** grill in step 4 */
  | "spec-now"
  /** grill past step 4 and no spec PR found */
  | "spec-missing"
  /** run still in its loop */
  | "after-loop"
  /** run past its loop and no PR found */
  | "pr-missing";

/** The spec PR's step in a grill (STEP_LABELS: Ticket gelesen, Grill, JIRA-Kommentar, Spec/ADR-PR, …). */
export const SPEC_STEP = 4;

/**
 * `grillStep`: the grill's first step not done (1–7, 8 = all done), null when unknown; `run`: the run's state, null
 * without one. Null: nothing worth saying (no grill or run known – the section stays away).
 */
export function pullNote(
  kind: "run" | "grill" | "session",
  grillStep: number | null,
  run: { status: "running" | "waiting" | "loop-ended" | "ended"; loopOver: boolean } | null,
): PullNote | null {
  if (kind === "grill") {
    if (grillStep === null) return null;
    return grillStep < SPEC_STEP ? "spec-later" : grillStep === SPEC_STEP ? "spec-now" : "spec-missing";
  }
  if (kind === "run" && run) return run.status === "ended" || run.loopOver ? "pr-missing" : "after-loop";
  return null;
}
