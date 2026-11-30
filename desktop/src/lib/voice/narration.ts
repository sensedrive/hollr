// SPEC §6: when Hollr says something while omp works. A step is new when the running todo phase or the intent of
// the running tool call changes. Pure and clocked by its caller (ms) – tested against fixtures/narration.json.

export interface Step {
  phase?: string;
  intent?: string;
}

export type Say = { say: "step"; step: Step } | { say: "still" };

export const NARRATION_MIN_GAP_MS = 15_000;
export const NARRATION_STILL_MS = 30_000;

export class Narration {
  /** Hollr's last own announcement */
  private saidAt = Number.NEGATIVE_INFINITY;
  private stepKey: string | undefined;
  private stepAt = 0;
  private stillSaid = false;
  userSpeaking = false;
  hollrSpeaking = false;

  /** `narrate` false = Settings › Live › Zwischenstände off: only the still-working filler (rule 4) */
  constructor(private narrate: boolean) {}

  /** omp's current step; a progress sentence when it is new and may be said now */
  step(t: number, step: Step): Say | null {
    const key = `${step.phase ?? ""}\u0000${step.intent ?? ""}`;
    if (key === this.stepKey) return null;
    this.stepKey = key;
    this.stepAt = t;
    this.stillSaid = false;
    if (!step.phase && !step.intent) return null;
    // rule 3: dropped while someone speaks, not caught up later; rule 1: not within the gap
    if (!this.narrate || this.userSpeaking || this.hollrSpeaking || t - this.saidAt < NARRATION_MIN_GAP_MS) return null;
    this.saidAt = t;
    return { say: "step", step };
  }

  /** rule 2: no new step for narrationStillMs → "Dauert noch etwas." once per step */
  tick(t: number): Say | null {
    if (this.stepKey === undefined || this.stillSaid || t - this.stepAt < NARRATION_STILL_MS) return null;
    if (this.userSpeaking || this.hollrSpeaking) return null;
    this.stillSaid = true;
    this.saidAt = t;
    return { say: "still" };
  }

  /** Hollr said something else (an answer, a summary): the gap counts from there */
  spoke(t: number) {
    this.saidAt = t;
  }

  /** omp stopped working: the next work starts afresh */
  reset() {
    this.stepKey = undefined;
    this.stillSaid = false;
  }
}
