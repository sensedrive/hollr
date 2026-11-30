// The local voice conversation: live bar and pill, the chat's lines, Settings › Live, voice/session.rs messages
// (German source → English).
export default {
  // states (SPEC §12 Live-Leiste)
  "Live · lokal": "Live · local",
  denkt: "thinking",
  "wartet auf omp": "waiting for omp",
  "startet …": "starting …",
  "beendet …": "ending …",
  "Sprachmodell lädt …": "Loading the language model …",
  "hört zu · Sprachmodell lädt …": "listening · loading the language model …",
  "Mikrofon aus – Hollr spricht weiter": "Microphone off – Hollr keeps talking",
  "Gespräch beenden": "End the conversation",
  "Gespräch beendet – es war eine Weile ruhig.": "Conversation ended – it was quiet for a while.",
  // composer, chat, sidebar
  "Live lokal sprechen – Erkennen und Sprechen auf diesem Rechner, Verstehen auf dem Server":
    "Talk live locally – recognition and speech on this computer, understanding on the server",
  "Live lokal – nur auf diesem Rechner, nicht bei omp": "Live locally – only on this computer, not with omp",
  unterbrochen: "interrupted",
  Sprechen: "Talk",
  "Mit dem zuletzt gewählten Chat sprechen – Live lokal": "Talk with the chat you chose last – live locally",
  // what is missing
  "Wird geprüft …": "Checking …",
  "hollr-voice fehlt in dieser Installation.": "hollr-voice is missing from this installation.",
  "Lokale Gespräche gibt es auf diesem System nicht.": "Local conversations aren't available on this system.",
  "Ein Whisper-Modell fehlt – Einstellungen › Diktat.": "A Whisper model is missing – Settings › Dictation.",
  "Keine Stimme für Deutsch und Englisch – ein Phonon-Modell laden (Einstellungen › Vorlesen).":
    "No voice for German and English – download a Phonon model (Settings › Read aloud).",
  "Lade die Phonon-Stimme (148 MB) – bis dahin spricht die Systemstimme.":
    "Downloading the Phonon voice (148 MB) – the system voice speaks until then.",
  // voice/session.rs and the server's model (voice/brain.rs)
  "Keine Stimme für Deutsch und Englisch – Einstellungen › Vorlesen.": "No voice for German and English – Settings › Read aloud.",
  "Lokale Sprachgespräche gibt es auf diesem System nicht": "Local voice conversations aren't available on this system",
  "Kein Gespräch": "No conversation",
  "Keine Verbindung zum Server": "No connection to the server",
  "Unerwartete Antwort vom Server": "Unexpected answer from the server",
  "Das Sprachmodell auf dem Server meldet sich nicht": "The language model on the server doesn't answer",
  "Der Server hat den Kanal zum Sprachmodell geschlossen": "The server closed the channel to the language model",
  "Verbindung zum Sprachmodell verloren": "Lost the connection to the language model",
  "Das Sprachmodell hat nicht rechtzeitig geantwortet": "The language model didn't answer in time",
  "omp ist auf dem Server nicht installiert": "omp isn't installed on the server",
  "omp ist auf dem Server nicht angemeldet – dort einmal omp starten und /login":
    "omp isn't logged in on the server – start omp there once and /login",
  "Das Sprachmodell des Servers ist dort nicht verfügbar (HOLLR_VOICE_MODEL)":
    "The server's language model isn't available there (HOLLR_VOICE_MODEL)",
  // Settings › Live
  Live: "Live",
  Modus: "Mode",
  "Der Live-Knopf im Chat startet": "The chat's Live button starts",
  "Bis dahin startet der Knopf omp /live.": "Until then the button starts omp /live.",
  "Auf diesem Rechner: Erkennen mit Whisper ({model}), Sprechen wie beim Vorlesen. Verstehen: das Modell auf dem Server der Sitzung.":
    "On this computer: recognition with Whisper ({model}), speech as in Read aloud. Understanding: the model on the session's server.",
  "Lokal: Hollr hört zu, versteht und spricht selbst und gibt Aufträge an omp weiter – schnelle Rückmeldung, Zwischenstände, Zusammenfassungen. Erkannte und gesprochene Sätze erscheinen nur hier im Chat, Audio wird nie gespeichert.":
    "Local: Hollr listens, understands and speaks itself and passes tasks on to omp – quick acknowledgements, progress updates, summaries. Recognized and spoken sentences appear only here in the chat; audio is never stored.",
  Sprachmodell: "Language model",
  "Der Server ruft das Modell mit dem Konto auf, mit dem omp dort angemeldet ist – kein Schlüssel auf diesem Rechner. Ohne Modell startet der Live-Knopf dort omp /live.":
    "The server calls the model with the account omp is logged in with there – no key on this computer. Without a model the Live button starts omp /live there.",
  "Lokales Gespräch": "Local conversation",
  Zwischenstände: "Progress updates",
  "Sagt, woran omp gerade arbeitet – höchstens alle 15 Sekunden.": "Says what omp is working on – at most every 15 seconds.",
  "Zusammenfassung, wenn omp fertig ist": "Summary when omp is done",
  kurz: "short",
  Füllsätze: "Fillers",
  "„Okay, gebe ich weiter.“ gleich nach dem Satzende, während das Modell überlegt.":
    "“Okay, passing it on.” right after you finish, while the model thinks.",
  "Stimme und Tempo": "Voice and speed",
  keine: "none",
  "Dieselbe Stimme und dasselbe Tempo wie beim Vorlesen – eine Änderung gilt für beides.":
    "The same voice and speed as Read aloud – a change applies to both.",
};
