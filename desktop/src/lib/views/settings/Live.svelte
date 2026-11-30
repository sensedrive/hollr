<script lang="ts">
  import Icon from "$lib/components/git/Icon.svelte";
  // Settings → Live (docs/live-local/SPEC.md §11): which conversation the composer's Live button starts – the local
  // one (recognition, understanding and speech on this computer) or omp /live – and the local one's options. Its
  // voice and speed are the Vorlesen settings themselves (shown and linked, not a second set). On Linux the model
  // is downloaded here; omp /live keeps its headphones switch.
  import { t } from "$lib/i18n";
  import { settings } from "$lib/settings.svelte";
  import { setLiveHeadphones } from "$lib/live.svelte";
  import { go } from "$lib/store.svelte";
  import { PHONON_MODELS, refreshSpeech, SPEED, speech, speechState } from "$lib/speech.svelte";
  import { dictation } from "$lib/dictation.svelte";
  import { WHISPER_MODELS } from "$lib/dictationText";
  import { cancelBrainDownload, checkVoice, downloadBrain, voiceMissing, voiceSupport } from "$lib/voice/voice.svelte";

  $effect(() => {
    void checkVoice(true);
    void refreshSpeech();
  });

  const missing = $derived(voiceMissing());
  const whisperName = $derived(WHISPER_MODELS.find((m) => m.id === dictation.whisperModel)?.name ?? dictation.whisperModel);
  function voiceName(l: "de" | "en") {
    const e = speechState.status?.engines[l];
    if (!e) return t("keine");
    if (e.engine === "phonon") return PHONON_MODELS.find((m) => m.id === e.label)?.name ?? "Phonon";
    return e.label ? `${t("Systemstimme")} · ${e.label}` : t("Systemstimme");
  }
  const gb = (bytes: number) => (bytes / 1e9).toLocaleString(undefined, { maximumFractionDigits: 1 });
</script>

<div class="page">
  <h1>{t("Live")}</h1>

  <div class="section">{t("Modus")}</div>
  <div class="rows">
    <div class="row">
      <span class="grow">{t("Der Live-Knopf im Chat startet")}</span>
      <div class="seg">
        <button class:on={settings.liveMode === "local"} onclick={() => (settings.liveMode = "local")}>{t("Lokal")}</button>
        <button class:on={settings.liveMode === "omp"} onclick={() => (settings.liveMode = "omp")}>omp /live</button>
      </div>
    </div>
    {#if settings.liveMode === "local"}
      <div class="row">
        <span class="grow small" class:warn={!!missing}>
          {#if missing}
            {missing} {t("Bis dahin startet der Knopf omp /live.")}
          {:else}
            <span class="ok"><Icon name="✓" size={13} /></span>
            {t("Läuft auf diesem Rechner: Erkennen mit Whisper ({model}), Verstehen mit {brain}, Sprechen wie beim Vorlesen.", {
              model: whisperName,
              brain: voiceSupport.platform === "linux" ? "Qwen3 (llama.cpp)" : "Apple Intelligence",
            })}
          {/if}
        </span>
      </div>
    {/if}
  </div>
  <p class="foot">{t("Lokal: Hollr hört zu, versteht und spricht selbst und gibt Aufträge an omp weiter – schnelle Rückmeldung, Zwischenstände, Zusammenfassungen. Erkannte und gesprochene Sätze erscheinen nur hier im Chat, Audio wird nie gespeichert.")}</p>

  {#if voiceSupport.platform === "linux" && voiceSupport.model}
    {@const m = voiceSupport.model}
    <div class="section">{t("Sprachmodell")}</div>
    <div class="rows">
      <div class="row">
        <span class="grow">
          Qwen3-4B-Instruct · {gb(m.bytes)} GB
          <div class="small muted">
            {#if !m.supported}{t("Dieser Rechner kann das Modell nicht ausführen (AVX2 fehlt).")}
            {:else if m.downloaded}{t("Geladen – startet mit jedem Gespräch (etwa 20 s, Füllsätze überbrücken das).")}
            {:else}{t("Läuft auf diesem Rechner (llama.cpp), einmal herunterladen.")}{/if}
          </div>
        </span>
        {#if voiceSupport.progress !== null}
          <progress max="1" value={voiceSupport.progress}></progress>
          <span class="small pct">{Math.round(voiceSupport.progress * 100)} %</span>
          <button class="btn" onclick={cancelBrainDownload}>{t("Abbrechen")}</button>
        {:else if m.supported && !m.downloaded}
          <button class="btn primary" onclick={downloadBrain}>{t("Herunterladen")}</button>
        {:else if m.downloaded}
          <span class="ok"><Icon name="✓" size={13} /></span>
        {/if}
      </div>
    </div>
    {#if voiceSupport.downloadError}<p class="foot warn">{voiceSupport.downloadError}</p>{/if}
  {/if}

  <div class="section">{t("Lokales Gespräch")}</div>
  <div class="rows">
    <label class="row">
      <span class="grow">{t("Zwischenstände")}<div class="small muted">{t("Sagt, woran omp gerade arbeitet – höchstens alle 15 Sekunden.")}</div></span>
      <input type="checkbox" class="toggle" bind:checked={settings.liveNarration} />
    </label>
    <div class="row">
      <span class="grow">{t("Zusammenfassung, wenn omp fertig ist")}</span>
      <div class="seg">
        <button class:on={settings.liveSummary === "short"} onclick={() => (settings.liveSummary = "short")}>{t("kurz")}</button>
        <button class:on={settings.liveSummary === "medium"} onclick={() => (settings.liveSummary = "medium")}>{t("mittel")}</button>
      </div>
    </div>
    <label class="row">
      <span class="grow">{t("Füllsätze")}<div class="small muted">{t("„Okay, gebe ich weiter.“ gleich nach dem Satzende, während das Modell überlegt.")}</div></span>
      <input type="checkbox" class="toggle" bind:checked={settings.liveFillers} />
    </label>
  </div>

  <div class="section">{t("Stimme und Tempo")}</div>
  <div class="rows">
    <div class="row">
      <span class="grow small">{t("Deutsch")}: {voiceName("de")} · {t("Englisch")}: {voiceName("en")}</span>
      <button class="btn" onclick={() => go({ view: "settings", page: "speech" })}>{t("Einstellungen › Vorlesen")}</button>
    </div>
    <label class="row">
      <span class="grow">{t("Tempo")}</span>
      <input type="range" min={SPEED.min} max={SPEED.max} step="0.05" bind:value={speech.speed} />
      <span class="num">{speech.speed.toFixed(2)}×</span>
    </label>
  </div>
  <p class="foot">{t("Dieselbe Stimme und dasselbe Tempo wie beim Vorlesen – eine Änderung gilt für beides.")}</p>

  <div class="section">omp /live</div>
  <div class="rows">
    <label class="row">
      <span class="grow">{t("Kopfhörer: Mikrofon immer an")}</span>
      <input type="checkbox" class="toggle" checked={settings.liveHeadphones} onchange={(e) => setLiveHeadphones(e.currentTarget.checked)} />
    </label>
  </div>
  <p class="foot">{t("Ohne Kopfhörer schaltet Hollr das Mikrofon stumm, solange omp spricht (sonst hört omp sich selbst) – nur deutlich lauteres Reinreden kommt durch. Mit Kopfhörern kannst du jederzeit unterbrechen. Gilt sofort, auch mitten im Gespräch.")}</p>
</div>

<style>
  .foot { color: var(--dim); font-size: 12px; margin: 6px 4px 0; }
  .warn { color: var(--orange); }
  .small { font-size: 12px; }
  .muted { color: var(--muted); }
  .ok { color: var(--green); }
  progress { width: 90px; accent-color: var(--accent); }
  .pct { width: 38px; text-align: right; }
  .num { min-width: 42px; text-align: right; font-variant-numeric: tabular-nums; }
  label.row { cursor: pointer; }
  input[type="range"] { width: 160px; accent-color: var(--accent); }
  .seg { display: inline-flex; background: var(--raised); border: 1px solid var(--border); border-radius: 8px; padding: 2px; }
  .seg button { all: unset; cursor: pointer; padding: 4px 14px; border-radius: 6px; color: var(--muted); }
  .seg button.on { background: var(--card); color: var(--fg); box-shadow: 0 0 0 1px var(--border); }
</style>
