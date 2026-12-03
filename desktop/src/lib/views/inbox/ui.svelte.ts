// What the Inbox shows beyond its data: the filter row (opened from the top bar's filter button too) and its
// choices. Kept here so the shell's top bar and the Inbox view share it.

export type InboxKindFilter = "all" | "questions" | "permissions" | "results";

export const inboxUi = $state({
  filterOpen: false,
  /** the segmented control: Alle / Fragen / Freigaben / Ergebnisse */
  kind: "all" as InboxKindFilter,
  /** server ids to show (empty = all) */
  machines: [] as string[],
  /** "serverId|workspaceId" to show (empty = all) */
  spaces: [] as string[],
  /** agent kinds to show ("omp", "claude", "codex", "" for a shell; empty = all) */
  agents: [] as string[],
});

export function toggleInboxFilter() {
  inboxUi.filterOpen = !inboxUi.filterOpen;
}

/** any chip narrows the list */
export const inboxFiltered = () =>
  inboxUi.machines.length > 0 || inboxUi.spaces.length > 0 || inboxUi.agents.length > 0 || inboxUi.kind !== "all";

export function resetInboxFilter() {
  inboxUi.kind = "all";
  inboxUi.machines = [];
  inboxUi.spaces = [];
  inboxUi.agents = [];
}
