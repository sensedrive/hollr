// The sidebar's chat list (ChatList.svelte): omp chats without a project (`hollr gate chats`) from every server,
// merged into one list like ChatGPT's – pinned ones first, then by day. Pins and own titles are per server in its
// shared doc (chatPins, chatTitles). Pure.

export interface ChatItem {
  server: string;
  /** omp's session id; absent for a fresh chat (open, no first message yet – can't be pinned or renamed) */
  id?: string;
  /** its tab while open */
  pane?: string;
  /** what the row shows: the own title, else omp's */
  title: string;
  /** omp's title (a rename back to it drops the own one) */
  ompTitle: string;
  /** last activity, epoch ms */
  at: number;
}

/** what one server answered (`chats list`) plus its open chats from the tree */
export interface ServerChats {
  server: string;
  chats: { id: string; title: string; at: number; pane?: string }[];
  /** panes of the server's Chats workspace, with the title to show while omp has none */
  open: { pane: string; title: string }[];
  titles: Record<string, string>;
}

/** every chat of these servers; an open pane the list doesn't know yet is a fresh chat */
export function chatItems(servers: ServerChats[]): ChatItem[] {
  const out: ChatItem[] = [];
  for (const { server, chats, open, titles } of servers) {
    const listed = new Set<string>();
    for (const c of chats) {
      if (c.pane) listed.add(c.pane);
      out.push({ server, id: c.id, pane: c.pane, title: titles[c.id] ?? c.title, ompTitle: c.title, at: c.at });
    }
    for (const o of open) if (!listed.has(o.pane)) out.push({ server, pane: o.pane, title: o.title, ompTitle: o.title, at: 0 });
  }
  return out;
}

export type DayGroup = "today" | "yesterday" | "week" | "older";
export type GroupKey = "pinned" | DayGroup;
export interface ChatGroup {
  key: GroupKey;
  items: ChatItem[];
}

const ORDER: GroupKey[] = ["pinned", "today", "yesterday", "week", "older"];

/** local midnight `days` days before `now`'s day */
function dayStart(now: number, days: number): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - days);
  return d.getTime();
}

/** „Heute“, „Gestern“, „Letzte 7 Tage“ (today and the six days before), „Älter“ – by local calendar day */
export function dayGroup(at: number, now: number): DayGroup {
  if (at >= dayStart(now, 0)) return "today";
  if (at >= dayStart(now, 1)) return "yesterday";
  if (at >= dayStart(now, 6)) return "week";
  return "older";
}

/** lower case without accents: „uber“ finds „Über“ */
export const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * The list as shown: matching `query` (display title), pinned ones first – by server (`servers`' order), then in
 * pin order –, the rest by day, newest first; fresh chats lead „Heute“. Empty groups are left out.
 */
export function groupChats(
  items: ChatItem[],
  pins: Record<string, readonly string[]>,
  servers: readonly string[],
  query = "",
  now = Date.now(),
): ChatGroup[] {
  const q = fold(query.trim());
  const rank = new Map(servers.map((s, i) => [s, i]));
  const pinAt = new Map<string, number>();
  for (const [server, ids] of Object.entries(pins)) ids.forEach((id, i) => pinAt.set(`${server}|${id}`, i));
  const pinOf = (c: ChatItem) => (c.id ? pinAt.get(`${c.server}|${c.id}`) : undefined);

  const groups = Object.fromEntries(ORDER.map((k) => [k, [] as ChatItem[]])) as Record<GroupKey, ChatItem[]>;
  for (const c of items) {
    if (q && !fold(c.title).includes(q)) continue;
    groups[pinOf(c) !== undefined ? "pinned" : c.id ? dayGroup(c.at, now) : "today"].push(c);
  }
  groups.pinned.sort((a, b) => (rank.get(a.server) ?? 1e6) - (rank.get(b.server) ?? 1e6) || pinOf(a)! - pinOf(b)!);
  for (const k of ORDER.slice(1)) groups[k].sort((a, b) => Number(!!a.id) - Number(!!b.id) || b.at - a.at);
  return ORDER.filter((k) => groups[k].length).map((key) => ({ key, items: groups[key] }));
}

/** `pins` with `id` pinned (newest first) or unpinned */
export const togglePin = (pins: readonly string[], id: string): string[] =>
  pins.includes(id) ? pins.filter((x) => x !== id) : [id, ...pins];

/** the server takes 1–120 characters, no control characters */
export const TITLE_MAX = 120;

/** what a rename stores: null (omp's title again) for an empty name or omp's own; a pasted tab becomes a space */
export function ownTitle(name: string, ompTitle: string): string | null {
  const v = name.replace(/\p{Cc}/gu, " ").trim().slice(0, TITLE_MAX).trim();
  return v && v !== ompTitle ? v : null;
}
