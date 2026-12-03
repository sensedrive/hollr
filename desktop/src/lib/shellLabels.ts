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

/** a session's name: its tab's (herdr numbers unnamed ones), else the agent's title, else the agent or „Terminal“ */
export function sessionTitle(tab: Tab, pane: Pane, terminal: string): string {
  // herdr numbers unnamed tabs; a fresh agent's title is just its folder
  if (!/^(Tab )?\d+$/.test(tab.label)) return chatLabel(tab.label);
  const title = pane.title?.trim();
  if (title && !/^\d+$/.test(title) && title !== pane.cwd.replace(/\/+$/, "").split("/").pop()) return title;
  return pane.agent ?? terminal;
}
