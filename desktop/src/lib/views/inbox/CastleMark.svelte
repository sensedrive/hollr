<script lang="ts">
  // A Sandcastle run's session (castle) or a grill (🔥), as the sidebar's Sandcastle mode marks them.
  import Icon from "$lib/components/git/Icon.svelte";
  import { t } from "$lib/i18n";

  let { kind }: { kind: "sandcastle" | "grill" } = $props();
</script>

{#if kind === "grill"}
  <span class="mark fire" title={t("Grill")}>🔥</span>
{:else}
  <span class="mark" title={t("Sandcastle")}><Icon name="castle" size={13} /></span>
{/if}

<style>
  .mark { display: inline-flex; align-items: center; flex: none; color: var(--dim); }
  .fire { font-size: 12px; line-height: 1; }
</style>
