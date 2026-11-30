// SPEC §12: the local conversation's lines in the chat – what the user said and what Hollr said – kept on this
// computer only and placed between omp's items by time. Pure, tested in transcript.test.ts.
import type { Entry } from "./conversation";

/** at most this many lines per session, and sessions kept */
export const PER_PANE = 200;
export const PANES = 40;

/** `items` in chat order with their times (older servers leave some out): the lines that go before each item, and
 *  those after the last one. */
export function interleave(items: { id: string; at?: number }[], entries: Entry[]): { before: Map<string, Entry[]>; after: Entry[] } {
  const sorted = [...entries].sort((a, b) => a.at - b.at);
  const before = new Map<string, Entry[]>();
  let next = 0;
  for (const item of items) {
    if (item.at === undefined) continue;
    const start = next;
    while (next < sorted.length && sorted[next].at < item.at) next++;
    if (next > start) before.set(item.id, sorted.slice(start, next));
  }
  return { before, after: sorted.slice(next) };
}

/** a line added to the kept transcripts: capped per session, the sessions talked to least recently dropped */
export function append(all: Record<string, Entry[]>, key: string, entry: Entry): Record<string, Entry[]> {
  const out = { ...all, [key]: [...(all[key] ?? []), entry].slice(-PER_PANE) };
  const keys = Object.keys(out);
  if (keys.length <= PANES) return out;
  const last = (k: string) => out[k].at(-1)?.at ?? 0;
  for (const k of keys.sort((a, b) => last(a) - last(b)).slice(0, keys.length - PANES)) delete out[k];
  return out;
}
