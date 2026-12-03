<script lang="ts">
  // The Live card at the bottom of the sidebar. Idle: „Live starten“ (⌥Space) – Live on the omp session on screen,
  // else the last one opened (liveStart.svelte.ts). Running: green glow, „Live · <space>“ with omp's state, mic and
  // hang up – a click leads to the session. Covers both calls: omp /live (live.svelte.ts, also its lost connection
  // and last error) and the local conversation (voice/voice.svelte.ts). ⌥Space ends a running call.
  import Icon from "./git/Icon.svelte";
  import { t } from "$lib/i18n";
  import { findPane, openAgent, serverById } from "$lib/store.svelte";
  import {
    live, liveActive, liveColor, liveDetail, liveTitle, micMuted, reconnectLive, stopLive, toggleLiveMic,
  } from "$lib/live.svelte";
  import { stopVoice, toggleVoiceMute, voice, voiceActive, voiceColor, voiceStateLabel } from "$lib/voice/voice.svelte";
  import { liveTarget, startLiveAnywhere } from "$lib/liveStart.svelte";

  /** what omp /live has to show: a call, its lost connection, or its last error */
  const liveShown = $derived(!!live.server && (liveActive() || live.phase === "lost" || !!live.error));
  const mode = $derived(voiceActive() ? "voice" : liveShown ? "live" : "idle");

  const spaceOf = (server: string, pane: string, label: string) => findPane(server, pane)?.workspace.label ?? label ?? pane;
  const target = $derived(mode === "idle" ? liveTarget() : undefined);
  let starting = $state(false);
  let error = $state("");

  async function start() {
    if (starting || !target) return;
    starting = true;
    error = "";
    try {
      await startLiveAnywhere();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
    starting = false;
  }

  function onKey(e: KeyboardEvent) {
    if (!e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || e.code !== "Space" || e.repeat) return;
    e.preventDefault();
    if (mode === "voice") void stopVoice();
    else if (mode === "live" && liveActive()) void stopLive();
    else if (mode !== "live") void start();
  }

  const opt = navigator.platform.toLowerCase().includes("mac") ? "⌥" : "Alt+";
</script>

<svelte:window onkeydown={onKey} />

{#if mode === "voice"}
  {@const label = spaceOf(voice.server, voice.pane, voice.label)}
  <div class="card on" style:--live={voiceColor()}>
    <button class="go" title={t("Zur Sitzung „{name}“ ({server})", { name: voice.label || voice.pane, server: serverById(voice.server)?.label ?? voice.server })}
      onclick={() => openAgent(voice.server, voice.pane)}>
      <span class="orb" class:pulse={!voice.muted}></span>
      <span class="text">
        <b>{t("Live · {space}", { space: label })}</b>
        <span class="state">{voiceStateLabel()}</span>
      </span>
    </button>
    <button class="b" class:warn={voice.muted} title={voice.muted ? t("Mikrofon an") : t("Mikrofon aus – Hollr spricht weiter")}
      aria-label={voice.muted ? t("Mikrofon an") : t("Mikrofon aus")} onclick={toggleVoiceMute}><Icon name={voice.muted ? "mic-off" : "mic"} size={14} /></button>
    <button class="b hang" title={`${t("Gespräch beenden")} (${opt}Space)`} aria-label={t("Gespräch beenden")} onclick={() => void stopVoice()}><Icon name="x" size={14} /></button>
  </div>
{:else if mode === "live"}
  {@const label = spaceOf(live.server, live.pane, live.label)}
  {@const running = live.phase === "live"}
  <div class="card on" class:off={!live.phase} style:--live={live.phase === "" ? "var(--red)" : liveColor()}>
    <button class="go" title={t("Zur Sitzung „{name}“ ({server})", { name: live.label || live.pane, server: serverById(live.server)?.label ?? live.server })}
      onclick={() => openAgent(live.server, live.pane)}>
      <span class="orb" class:pulse={running && !micMuted()}></span>
      <span class="text">
        <b>{running ? t("Live · {space}", { space: label }) : `${live.phase ? liveTitle() : t("Live beendet")} · ${label}`}</b>
        <span class="state">{live.phase === "" ? live.error : live.audioError ? live.audioError : liveDetail()}</span>
      </span>
    </button>
    {#if running}
      <button class="b" class:warn={micMuted()} title={micMuted() ? t("Mikrofon an") : t("Mikrofon aus (wie Leertaste) – du hörst weiter zu")}
        aria-label={micMuted() ? t("Mikrofon an") : t("Mikrofon aus")} onclick={toggleLiveMic}><Icon name={micMuted() ? "mic-off" : "mic"} size={14} /></button>
    {:else if live.phase === "lost"}
      <button class="b" title={t("Neu verbinden")} aria-label={t("Neu verbinden")} onclick={reconnectLive}><Icon name="↻" size={14} /></button>
    {/if}
    <button class="b" class:hang={liveActive()} title={liveActive() ? `${t("Live beenden")} (${opt}Space)` : t("Schließen")}
      aria-label={liveActive() ? t("Live beenden") : t("Schließen")} onclick={stopLive}><Icon name="x" size={14} /></button>
  </div>
{:else}
  <button class="card idle" disabled={!target || starting} onclick={() => void start()}
    title={error || (target ? t("Live mit „{name}“ sprechen", { name: target.title }) : t("Öffne eine omp-Sitzung, um Live zu sprechen"))}>
    <span class="mic"><Icon name={starting ? "loader" : "mic"} size={15} spin={starting} /></span>
    <span class="grow">{t("Live starten")}</span>
    <kbd>{opt}Space</kbd>
  </button>
{/if}

<style>
  .card { --live: var(--green); display: flex; align-items: center; gap: 8px; padding: 10px 10px 10px 12px; border-radius: var(--r-lg, 16px);
    background: var(--card); box-shadow: var(--shadow-card, none); min-width: 0; }
  .card.on { background: color-mix(in srgb, var(--live) 10%, var(--card));
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--live) 40%, transparent), 0 0 32px color-mix(in srgb, var(--live) 22%, transparent); }
  .card.off { box-shadow: 0 0 0 1px color-mix(in srgb, var(--live) 40%, transparent); }
  .idle { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: var(--r-lg, 16px);
    background: var(--card); box-shadow: var(--shadow-card, none); font-size: 13px; color: var(--muted); }
  .idle:hover:not(:disabled) { color: var(--fg); background: color-mix(in srgb, var(--fg) 3%, var(--card)); }
  .idle:disabled { cursor: default; }
  .idle:disabled .grow { opacity: .6; }
  .idle:focus-visible { outline: 2px solid var(--accent); }
  .mic { width: 28px; height: 28px; border-radius: 50%; flex: none; display: grid; place-items: center; background: var(--raised); color: var(--green); }
  .grow { flex: 1; min-width: 0; }
  kbd { font: 11px var(--mono); color: var(--dim); }
  .go { all: unset; cursor: pointer; flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; border-radius: 10px; }
  .go:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .orb { width: 28px; height: 28px; border-radius: 50%; flex: none;
    background: radial-gradient(circle at 35% 35%, color-mix(in srgb, var(--live) 70%, white), var(--live)); }
  .orb.pulse { animation: pulse 1.6s ease-in-out infinite; }
  @keyframes pulse { 50% { box-shadow: 0 0 0 5px color-mix(in srgb, var(--live) 22%, transparent); } }
  @media (prefers-reduced-motion: reduce) { .orb.pulse { animation: none; } }
  .text { display: grid; min-width: 0; line-height: 1.3; }
  .text b, .state { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .text b { font-size: 13px; font-weight: 600; color: var(--fg); }
  .state { font-size: 11px; color: var(--live); }
  .b { all: unset; cursor: pointer; width: 28px; height: 28px; display: grid; place-items: center; border-radius: var(--r-md, 10px); flex: none; color: var(--muted); }
  .b:hover { background: var(--wash, color-mix(in srgb, var(--fg) 6%, transparent)); color: var(--fg); }
  .b:focus-visible { outline: 2px solid var(--accent); }
  .b.warn { color: var(--orange); background: color-mix(in srgb, var(--orange) 14%, transparent); }
  .b.hang { color: var(--red); background: color-mix(in srgb, var(--red) 12%, transparent); }
  .b.hang:hover { background: color-mix(in srgb, var(--red) 22%, transparent); }
</style>
