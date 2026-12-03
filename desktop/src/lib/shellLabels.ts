// Names and colors the shell shows for spaces and sessions (sidebar rows, top bar breadcrumb).
import type { Pane, Tab } from "./api";
import { chatLabel } from "./contextChatText";

/** the eight space colors, in the phone's order (Theme.identity) */
const SLOT_VARS = ["--accent", "--purple", "--orange", "--cyan", "--pink", "--green", "--blue", "--yellow"];

/** A space's color slot (0…7), the same on every device (iOS Theme.identity): FNV-1a 32-bit over the UTF-8 bytes of
 *  the lowercased name, then its top 3 bits. Not `hash % 8` – FNV's low bits only see the bytes' low bits (hollr,
 *  tendr, magicfink and kasse all landed on one color). */
export function spaceSlot(name: string): number {
  let h = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(name.toLowerCase())) h = Math.imul(h ^ byte, 0x01000193) >>> 0;
  return h >>> 29;
}

/** a space's color bar (sidebar, top bar, inbox, Übersicht) as a theme color */
export const spaceHue = (name: string) => `var(${SLOT_VARS[spaceSlot(name)]})`;

/** two letters for a machine's avatar: „mac-mini“ → mm, „build-01“ → b1, „workr“ → wr */
export function machineInitials(label: string): string {
  const [a, b] = label.toLowerCase().split(/[-_.\s]+/).filter(Boolean);
  if (!a) return "?";
  if (b) return a[0]! + (b.replace(/^0+(?=.)/, "")[0] ?? "");
  return a[0]! + (a.slice(1).match(/[^aeiouäöü\d]/)?.[0] ?? a[1] ?? "");
}

const kindOf = (c: string | undefined) => (c === undefined ? "" : /\d/.test(c) ? "d" : /\p{L}/u.test(c) ? "l" : "");

/** Avatar labels for all paired machines at once: their initials, and where two share them the part that tells them
 *  apart – „MacBook-Pro16“ / „MacBook-Pro14“ → p16 / p14, „mac-mini“ / „mac-mega“ → mi / me. Same order as `labels`. */
export function machineLabels(labels: string[]): string[] {
  const base = labels.map(machineInitials);
  const told = labels.map((label, i) => {
    const same = labels.filter((_, j) => base[j] === base[i]).map((l) => l.toLowerCase());
    if (same.length < 2) return base[i]!;
    const me = label.toLowerCase();
    // the common beginning, backed off to the start of the token (letters or digits) it ends in
    let n = 0;
    while (n < me.length && same.every((l) => l[n] === me[n])) n++;
    while (n > 0 && kindOf(me[n - 1]) && kindOf(me[n - 1]) === kindOf(me[n])) n--;
    const rest = me.slice(n).replace(/^[^\p{L}\d]+/u, "");
    const digits = /^\d+/.exec(rest)?.[0];
    if (digits) return (/(\p{L})\p{L}*[^\p{L}]*$/u.exec(me.slice(0, n))?.[1] ?? "") + digits.slice(-2);
    return rest.slice(0, 2) || base[i]!;
  });
  // still the same (two machines with one name): numbered
  return told.map((l, i) => (told.filter((x) => x === l).length > 1 ? `${l.slice(0, 2)}${told.slice(0, i + 1).filter((x) => x === l).length}` : l));
}

/** a session's name: its tab's (herdr numbers unnamed ones), else the agent's title, else the agent or „Terminal“ */
export function sessionTitle(tab: Tab, pane: Pane, terminal: string): string {
  // herdr numbers unnamed tabs; a fresh agent's title is just its folder
  if (!/^(Tab )?\d+$/.test(tab.label)) return chatLabel(tab.label);
  const title = pane.title?.trim();
  if (title && !/^\d+$/.test(title) && title !== pane.cwd.replace(/\/+$/, "").split("/").pop()) return title;
  return pane.agent ?? terminal;
}
