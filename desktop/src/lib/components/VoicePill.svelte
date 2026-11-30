<script lang="ts">
  import Icon from "$lib/components/git/Icon.svelte";
  // The running local conversation while its session isn't on screen (sidebar, next to the omp /live pill): its
  // state, mute, hang up – a click leads back to the session.
  import { t } from "../i18n";
  import { nav, openAgent, serverById } from "../store.svelte";
  import { stopVoice, toggleVoiceMute, voice, voiceActive, voiceColor, voiceStateLabel } from "../voice/voice.svelte";

  const viewing = $derived(nav.route.view === "agent" && nav.route.server === voice.server && nav.route.pane === voice.pane);
  const shown = $derived(voiceActive() && !viewing);
  const serverLabel = $derived(serverById(voice.server)?.label ?? voice.server);
</script>

{#if shown}
  <div class="pill" style:--live={voiceColor()}>
    <button class="go" title={t("Zur Sitzung „{name}“ ({server})", { name: voice.label || voice.pane, server: serverLabel })}
      onclick={() => openAgent(voice.server, voice.pane)}>
      <span class="dot" class:pulse={!voice.muted}></span>
      <span class="text">
        <b>{t("Live · lokal")} · {voice.label || voice.pane}</b>
        <span class="state">{voiceStateLabel()}</span>
      </span>
    </button>
    <button class="b" class:warn={voice.muted} title={voice.muted ? t("Mikrofon an") : t("Mikrofon aus – Hollr spricht weiter")}
      onclick={toggleVoiceMute}><Icon name={voice.muted ? "mic-off" : "mic"} size={14} /></button>
    <button class="b hang" title={t("Gespräch beenden")} aria-label={t("Gespräch beenden")} onclick={stopVoice}><Icon name="✕" size={15} /></button>
  </div>
{/if}

<style>
  .pill { display: flex; align-items: center; gap: 4px; margin-bottom: 6px; padding: 5px 5px 5px 4px; border-radius: 10px;
    background: color-mix(in srgb, var(--live) 14%, var(--card)); border: 1px solid color-mix(in srgb, var(--live) 40%, transparent); }
  .go { all: unset; cursor: pointer; flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; padding: 2px 4px; border-radius: 7px; }
  .go:hover { background: color-mix(in srgb, var(--fg) 6%, transparent); }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--live); flex: none; }
  .dot.pulse { animation: pulse 1.6s ease-in-out infinite; }
  @keyframes pulse { 50% { box-shadow: 0 0 0 4px color-mix(in srgb, var(--live) 25%, transparent); } }
  .text { display: grid; min-width: 0; line-height: 1.3; }
  .text b, .state { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .text b { font-size: 12.5px; }
  .state { font-size: 11.5px; color: var(--live); }
  .b { all: unset; cursor: pointer; width: 26px; height: 26px; display: grid; place-items: center; border-radius: 50%; flex: none; font-size: 12px;
    background: color-mix(in srgb, var(--fg) 10%, transparent); }
  .b:hover { background: color-mix(in srgb, var(--fg) 18%, transparent); }
  .b.warn { background: var(--orange); }
  .b.hang { background: var(--red); color: #fff; }
</style>
