// What comes after a story's PR, as the run skill knows it: a ladder, each step taking the ones below along –
// Testserver (deploy) → Testnotiz (testnote, needs the server) → Video (the note is its script). The settings show
// the three steps as toggles; any combination the skill can run is a prefix of the ladder.
import type { RunTest } from "./types";

export const TEST_STEPS: readonly Exclude<RunTest, "none">[] = ["note", "instructions", "video"];
const LADDER: readonly RunTest[] = ["none", ...TEST_STEPS];

/** whether `step` is part of `test` */
export const hasStep = (test: RunTest, step: RunTest): boolean =>
  LADDER.indexOf(test) >= LADDER.indexOf(step);

/** `step` switched: on takes the steps below along, off drops the steps above with it */
export function toggleStep(test: RunTest, step: Exclude<RunTest, "none">): RunTest {
  const at = LADDER.indexOf(step);
  return hasStep(test, step) ? (LADDER[at - 1] ?? "none") : step;
}
