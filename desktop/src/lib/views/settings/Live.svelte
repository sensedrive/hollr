<script lang="ts">
  import Icon from "$lib/components/git/Icon.svelte";
  // Settings → Live (docs/live-local/SPEC.md §11): which conversation the composer's Live button starts – the local
  // one (recognition and speech on this computer, understanding by the model on the session's server) or omp /live –
  // and the local one's options. Its voice and speed are the Vorlesen settings themselves (shown and linked, not a
  // second set). Each server shows whether it has the model; omp /live keeps its headphones switch.
  import { t } from "$lib/i18n";
  import { settings } from "$lib/settings.svelte";
  import { setLiveHeadphones } from "$lib/live.svelte";
  import { app, go } from "$lib/store.svelte";
  import { PHONON_MODELS, refreshSpeech, SPEED, speech, speechState } from "$lib/speech.svelte";
  import { dictation } from "$lib/dictation.svelte";
  import { WHISPER_MODELS } from "$lib/dictationText";
  import { checkVoice, voiceMissing, voiceSupport } from "$lib/voice/voice.svelte";

  $effect(() => {
    void checkVoice(undefined, true);
    for (const s of app.servers) void checkVoice(s.id, true);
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
            {t("Auf diesem Rechner: Erkennen mit Whisper ({model}), Sprechen wie beim Vorlesen. Verstehen: das Modell auf dem Server der Sitzung.", {
              model: whisperName,
            })}
          {/if}
        </span>
      </div>
    {/if}
  </div>
  <p class="foot">{t("Lokal: Hollr hört zu, versteht und spricht selbst und gibt Aufträge an omp weiter – schnelle Rückmeldung, Zwischenstände, Zusammenfassungen. Erkannte und gesprochene Sätze erscheinen nur hier im Chat, Audio wird nie gespeichert.")}</p>

  {#if settings.liveMode === "local" && app.servers.length}
    <div class="section">{t("Sprachmodell")}</div>
    <div class="rows">
      {#each app.servers as s (s.id)}
        {@const brain = voiceSupport.brains[s.id]}
        <div class="row">
          <span class="grow">{s.label}</span>
          {#if !brain}<span class="small muted">{t("Wird geprüft …")}</span>
          {:else if "error" in brain}<span class="small warn">{t(brain.error)}</span>
          {:else}<span class="small">{brain.model}</span><span class="ok"><Icon name="✓" size={13} /></span>{/if}
        </div>
      {/each}
    </div>
    <p class="foot">{t("Der Server ruft das Modell mit dem Konto auf, mit dem omp dort angemeldet ist – kein Schlüssel auf diesem Rechner. Ohne Modell startet der Live-Knopf dort omp /live.")}</p>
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
  .num { min-width: 42px; text-align: right; font-variant-numeric: tabular-nums; }
  label.row { cursor: pointer; }
  input[type="range"] { width: 160px; accent-color: var(--accent); }
  .seg { display: inline-flex; background: var(--raised); border: 1px solid var(--border); border-radius: 8px; padding: 2px; }
  .seg button { all: unset; cursor: pointer; padding: 4px 14px; border-radius: 6px; color: var(--muted); }
  .seg button.on { background: var(--card); color: var(--fg); box-shadow: 0 0 0 1px var(--border); }
</style>
