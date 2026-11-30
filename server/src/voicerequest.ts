/**
 * A request spoken in Hollr's conversation (docs/live-local/SPEC.md §8.3): like omp /live's voice-request.md, omp is
 * told that its final answer is read aloud, so it answers in short spoken prose and asks decisions in that answer.
 * The chat shows the request without the notice.
 */

const HEAD = "<system-notice>\nSpoken request, relayed by the Hollr voice";
const TAIL = "</system-notice>\n";

const NOTICE = `${HEAD}; your final answer to it is read aloud, condensed, and markdown structure is not spoken.
- Work as usual with tools; only that final answer changes: short spoken prose, NEVER tables, code blocks, or long bullet lists. Names, numbers, or items asked for MUST appear in the sentences themselves.
- Need a decision? Ask it in that answer, NEVER via interactive forms.
- Your answer is spoken for you: NEVER produce audio files or claim you cannot speak.
${TAIL}`;

/** The text omp gets for a spoken request. */
export function wrapVoiceRequest(text: string): string {
  return NOTICE + text;
}

/** The request without the notice; undefined when `text` is no spoken request. */
export function unwrapVoiceRequest(text: string): string | undefined {
  if (!text.startsWith(HEAD)) return undefined;
  const end = text.indexOf(TAIL);
  return end < 0 ? undefined : text.slice(end + TAIL.length).trim();
}
