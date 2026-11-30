<script lang="ts">
  import Icon from "$lib/components/git/Icon.svelte";
  // The local conversation's bar for one pane (voice/voice.svelte.ts), in the session's composer like the omp /live
  // bar: level bars, the state (hört zu · denkt · wartet auf omp · spricht), what is being said, mute and hang up –
  // or the call's error / how it ended.
  import { t } from "../i18n";
  import { dismissVoice, stopVoice, toggleVoiceMute, voice, voiceAbout, voiceActive, voiceColor, voiceStateLabel } from "../voice/voice.svelte";

  let { server, pane }: { server: string; pane: string } = $props();

  const mine = $derived(voiceAbout(server, pane));
  const on = $derived(mine && voiceActive());
  const level = $derived(voice.muted ? 0 : Math.min(1, Math.max(voice.levels.input * 6, voice.levels.output * 4)));
</script>

{#if on}
  <div class="voice" style:--live={voiceColor()}>
    <div class="bars">{#each [0.45, 0.8, 1, 0.7, 0.4] as w}<span style:height="{6 + 22 * w * level}px"></span>{/each}</div>
    <div class="grow">
      <b>{t("Live · lokal")}</b>
      <div class="small state ellipsis">{voiceStateLabel()}{#if voice.partial && voice.phase === "listening"}<span class="said"> · „{voice.partial}“</span>{/if}</div>
    </div>
    <button class="round" class:warn={voice.muted} disabled={voice.phase === "starting" || voice.phase === "ending"}
      title={voice.muted ? t("Mikrofon an") : t("Mikrofon aus – Hollr spricht weiter")} onclick={toggleVoiceMute}>
      <Icon name={voice.muted ? "mic-off" : "mic"} size={14} /></button>
    <button class="round hang" title={t("Gespräch beenden")} aria-label={t("Gespräch beenden")} onclick={stopVoice}><Icon name="✕" size={15} /></button>
  </div>
{/if}
{#if mine && voice.error}<div class="err small">{voice.error}{#if !on} <button class="link" onclick={dismissVoice}>{t("Schließen")}</button>{/if}</div>{/if}
{#if mine && voice.note && !on}<div class="muted small">{voice.note}</div>{/if}

<style>
  .voice { display: flex; align-items: center; gap: 12px; }
  .voice b { font-size: 13.5px; }
  .state { color: var(--live); }
  .said { color: var(--muted); }
  .bars { display: flex; gap: 3px; align-items: center; width: 36px; height: 30px; flex: none; }
  .bars span { width: 4px; border-radius: 2px; background: var(--live); transition: height 0.1s; }
  .round { width: 34px; height: 34px; border-radius: 50%; border: 0; background: color-mix(in srgb, var(--fg) 10%, transparent); flex: none;
    display: grid; place-items: center; }
  .round:disabled { opacity: 0.4; }
  .round.warn { background: var(--orange); }
  .round.hang { background: var(--red); color: #fff; }
  .grow { flex: 1; min-width: 0; }
  .ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .small { font-size: 12px; }
  .muted { color: var(--muted); }
  .err { color: var(--red); }
  .link { all: unset; cursor: pointer; color: var(--accent); }
</style>
