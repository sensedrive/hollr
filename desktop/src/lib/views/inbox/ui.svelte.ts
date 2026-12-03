// What the start tab shows beyond its data: the space filter and whether „Ruhig“ is open. Module state, so it stays
// while the view changes. The machine comes from the sidebar's machine switcher (machineScope.svelte.ts).

export const inboxUi = $state({
  /** "serverId|workspaceId" to show (empty = all) */
  spaces: [] as string[],
  /** „Ruhig“ opened, and in it „Ältere“ */
  quietOpen: false,
  olderOpen: false,
});
