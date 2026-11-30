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
  "Live lokal sprechen – Erkennen, Verstehen und Sprechen auf diesem Rechner":
    "Talk live locally – recognition, understanding and speech on this computer",
  "Live lokal – nur auf diesem Rechner, nicht bei omp": "Live locally – only on this computer, not with omp",
  unterbrochen: "interrupted",
  Sprechen: "Talk",
  "Mit dem zuletzt gewählten Chat sprechen – Live lokal": "Talk with the chat you chose last – live locally",
  // what is missing
  "Wird geprüft …": "Checking …",
  "Das lokale Gespräch braucht macOS 27 mit Apple Intelligence.": "The local conversation needs macOS 27 with Apple Intelligence.",
  "Dieser Rechner kann das lokale Sprachmodell nicht ausführen (AVX2 fehlt).": "This computer can't run the local language model (no AVX2).",
  "Das Sprachmodell ist noch nicht geladen – unten herunterladen.": "The language model isn't downloaded yet – download it below.",
  "Lokale Gespräche gibt es auf diesem System nicht.": "Local conversations aren't available on this system.",
  "Ein Whisper-Modell fehlt – Einstellungen › Diktat.": "A Whisper model is missing – Settings › Dictation.",
  "Keine Stimme für Deutsch und Englisch – ein Phonon-Modell laden (Einstellungen › Vorlesen).":
    "No voice for German and English – download a Phonon model (Settings › Read aloud).",
  // voice/session.rs and the Linux model
  "Keine Stimme für Deutsch und Englisch – Einstellungen › Vorlesen.": "No voice for German and English – Settings › Read aloud.",
  "Lokale Sprachgespräche gibt es auf diesem System nicht": "Local voice conversations aren't available on this system",
  "Das lokale Sprachmodell lädt nur Linux herunter": "Only Linux downloads the local language model",
  "Kein Gespräch": "No conversation",
  "Das Sprachmodell lädt noch": "The language model is still loading",
  "Das Sprachmodell ist noch nicht geladen": "The language model isn't downloaded yet",
  "hollr-brain fehlt in dieser Installation": "hollr-brain is missing from this installation",
  "Der Prozessor ist für das lokale Sprachmodell zu alt (AVX2 fehlt)": "The processor is too old for the local language model (no AVX2)",
  // Settings › Live
  Live: "Live",
  Modus: "Mode",
  "Der Live-Knopf im Chat startet": "The chat's Live button starts",
  "Bis dahin startet der Knopf omp /live.": "Until then the button starts omp /live.",
  "Läuft auf diesem Rechner: Erkennen mit Whisper ({model}), Verstehen mit {brain}, Sprechen wie beim Vorlesen.":
    "Runs on this computer: recognition with Whisper ({model}), understanding with {brain}, speech as in Read aloud.",
  "Lokal: Hollr hört zu, versteht und spricht selbst und gibt Aufträge an omp weiter – schnelle Rückmeldung, Zwischenstände, Zusammenfassungen. Erkannte und gesprochene Sätze erscheinen nur hier im Chat, Audio wird nie gespeichert.":
    "Local: Hollr listens, understands and speaks itself and passes tasks on to omp – quick acknowledgements, progress updates, summaries. Recognized and spoken sentences appear only here in the chat; audio is never stored.",
  Sprachmodell: "Language model",
  "Dieser Rechner kann das Modell nicht ausführen (AVX2 fehlt).": "This computer can't run the model (no AVX2).",
  "Geladen – startet mit jedem Gespräch (etwa 20 s, Füllsätze überbrücken das).":
    "Downloaded – starts with each conversation (about 20 s, fillers bridge it).",
  "Läuft auf diesem Rechner (llama.cpp), einmal herunterladen.": "Runs on this computer (llama.cpp), download it once.",
  Herunterladen: "Download",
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
