<script lang="ts">
  import Icon from "$lib/components/git/Icon.svelte";
  // "Live läuft hier": the small 〰 on the server tab, the session's tab and its space in the sidebar while an
  // omp /live call or the local conversation (voice.svelte.ts) runs there – pulsing in the live color, dimmed while
  // the microphone is muted.
  import { t } from "$lib/i18n";
  import { findPane } from "$lib/store.svelte";
  import { live, liveActive, micMuted } from "$lib/live.svelte";
  import { voice, voiceActive } from "$lib/voice/voice.svelte";

  /** shown for the call on that server – narrowed to one pane or to one workspace (space) when given */
  let { server, pane, ws }: { server: string; pane?: string; ws?: string } = $props();

  const at = (on: boolean, s: string, p: string) =>
    on && s === server && (pane === undefined || p === pane) && (ws === undefined || findPane(s, p)?.workspace.id === ws);
  const liveHere = $derived(at(liveActive(), live.server, live.pane));
  const here = $derived(liveHere || at(voiceActive(), voice.server, voice.pane));
  const muted = $derived(liveHere ? micMuted() : voice.muted);
  const connecting = $derived(liveHere ? live.phase !== "live" : voice.phase === "starting");
  const title = $derived(
    connecting ? t("Live verbindet …") : muted ? t("Live läuft – Mikrofon stumm") : t("Live läuft hier"),
  );
</script>

{#if here}
  <span class="live" class:muted class:connecting {title} aria-label={title}><Icon name="〰" size={15} /></span>
{/if}

<style>
  .live { --c: var(--green); flex: none; align-self: center; padding: 0 5px; border-radius: 8px; font-size: 11px; font-weight: 700;
    line-height: 15px; color: var(--c); background: color-mix(in srgb, var(--c) 24%, transparent); animation: pulse 1.6s ease-in-out infinite; }
  .live.connecting { --c: var(--accent); }
  .live.muted { --c: var(--dim); animation: none; }
  @keyframes pulse { 50% { background: color-mix(in srgb, var(--c) 8%, transparent); } }
</style>
