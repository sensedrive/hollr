# Live lokal – Vertrag der Pakete (Issue #3)

Ein Sprachgespräch mit einer omp-Sitzung, bei dem Erkennen, Verstehen und Sprechen auf dem Gerät laufen. Dieses
Dokument ist der gemeinsame Vertrag aller Pakete: Verhalten, Zeiten, Schnittstellen, Testdaten. Was hier steht,
bauen iOS/Catalyst (Swift) und der Desktop (Tauri: Rust + TS) gleich. Die Regeln mit festen Ein- und Ausgaben
liegen als Testdaten in `fixtures/`; Swift- und TS-Tests lesen dieselben Dateien.

## 1. Gesprächszustände

```
idle ──start──▶ listening
listening ──turnEnded──▶ acknowledging          (Füllsatz sofort, parallel: Modell)
acknowledging ──Modell fertig──▶ waiting | speaking | listening
waiting   (omp arbeitet)  ──neuer Schritt──▶ speaking(Zwischenstand) ──▶ waiting
waiting ──omp fertig / fragt──▶ speaking(Zusammenfassung / Rückfrage)
speaking ──fertig──▶ waiting (omp arbeitet noch) | listening
speaking|waiting|acknowledging ──bargeIn──▶ interrupted ──▶ listening (Äußerung wird normal verarbeitet)
* ──stop / Endwort / Auto-Ende──▶ ending ──▶ idle
```

- Das Mikrofon ist in jedem Zustand außer `idle`/`ending` offen (Echo-Unterdrückung), auch während Hollr spricht.
- `muted` (Tippen) ist ein Schalter neben dem Zustand: Mikrofon-Ereignisse werden verworfen, alles andere läuft.
- Höchstens ein Gespräch gleichzeitig pro Gerät (wie `/live` heute). Ein laufendes `/live` wird vorher beendet.

## 2. Zeiten (fest, nicht einstellbar)

| Name | Wert | Bedeutung |
|---|---|---|
| `turnSilenceMs` | 700 | Stille, nach der ein Satzende geprüft wird |
| `turnMaxSilenceMs` | 2000 | Stille, nach der das Satzende in jedem Fall gilt |
| `ackDeadlineMs` | 300 | Füllsatz beginnt spätestens so lange nach dem Satzende (Abnahme) |
| `duckDeadlineMs` | 200 | Ausgabe wird spätestens so lange nach Stimmbeginn leiser (Abnahme) |
| `duckGainDb` | -18 | Absenkung beim Verdacht auf Dazwischensprechen |
| `bargeConfirmMs` | 350 | Sprechdauer, ab der erkannte Worte als Dazwischensprechen gelten |
| `brainFirstAnswerMs` | 1500 / 2500 | Antwort des Modells spätestens: Aktion (weitergeben, stoppen, beantworten) / Antwort in Worten (Abnahme; der Füllsatz überbrückt) |
| `narrationMinGapMs` | 15000 | Mindestabstand zweier Zwischenstände |
| `narrationStillMs` | 30000 | ohne neuen Schritt so lange → „Dauert noch etwas.“ (einmal je Schritt) |
| `autoEndIdleMs` | 300000 | ohne Sprechen und ohne Arbeit von omp → Gespräch endet mit Ansage |

## 3. Satzende (Turn-Ende)

1. Nach `turnSilenceMs` Stille wird der erkannte Text der laufenden Äußerung geprüft:
   - leer → kein Satzende, weiter zuhören.
   - endet (nach Entfernen von Satzzeichen, klein geschrieben) auf ein **Fortsetzungswort** → unsicher.
   - sonst → sicher.
2. Unsicher → weiter zuhören. Spricht der Nutzer weiter, trägt das nächste Ende den ganzen Text; bleibt es still,
   gilt das Ende nach `turnMaxSilenceMs` als sicher (kein Modell beim Satzende – der Weg zum Server-Modell ist zu lang).
3. Spätestens nach `turnMaxSilenceMs` gilt jedes nicht-leere Satzende als sicher.

Fortsetzungswörter: siehe `fixtures/turn-end.json` (`continuation`). Testfälle: `cases` (Text → `complete` | `uncertain` | `empty`).

## 4. Schnellregeln vor dem Modell

Jede abgeschlossene Äußerung wird **zuerst** gegen Schnellregeln geprüft (ohne Modell, sofort). Treffer → feste
Aktion, das Modell wird nicht gefragt. Klassen (`fixtures/fast-intents.json`):

| Klasse | Aktion |
|---|---|
| `stop` | eigene Ausgabe stoppen, nichts an omp |
| `stop_agent` | eigene Ausgabe stoppen und omp abbrechen (`keys esc`) |
| `end_call` | Abschiedssatz, Gespräch beenden |
| `mute` | Mikrofon stumm (Tippen hebt auf) |
| `details` | letzte Antwort von omp vollständig vorlesen (aufbereitet, §8) |
| `backchannel` | „okay“, „danke“, „thanks“ …: nichts (kein Füllsatz, kein Modell); nur bei offener Rückfrage weiter an das Modell. Unterbricht Hollr nie |
| `none` | weiter an das Modell |

Abgleich: klein geschrieben, Satzzeichen entfernt, ganze Äußerung oder Anfang der Äußerung laut Liste (`exact`,
`prefix`). Eine Äußerung mit mehr als 6 Wörtern ist nie `stop`/`end_call`/`mute`/`backchannel` (dann redet jemand
weiter).

Ein-Wort-Rauschen: Ein einzelnes Wort ohne Schnellregel, gehört während Hollr spricht oder innerhalb von
`EchoGuard.window` danach, ist Echo oder Geräusch – verworfen (kein Chat-Eintrag, kein Füllsatz, kein Modell) und
keine Unterbrechung (§7 braucht dafür zwei Wörter oder eine Schnellregel).

## 5. Füllsätze

- Liegen je Sprache in mehreren Varianten vor (`fixtures/fillers.json`, Gruppen `ack_task`, `ack_question`,
  `ack_answer`, `still_working`, `goodbye`, `auto_end`, `didnt_catch`). Beim Start des Gesprächs werden alle Sätze
  der aktuellen Sprache **vorab gerendert** (Phonon, sonst Systemstimme) und im Speicher gehalten.
- Auswahl der Gruppe nach dem Satzende, ohne Modell:
  - omp hat eine offene Rückfrage → `ack_answer`
  - Äußerung endet mit „?“ oder beginnt mit einem Fragewort (`fixtures/fillers.json` → `questionWords`) → `ack_question`
  - sonst → `ack_task`
- Variante: zufällig, aber nie zweimal hintereinander dieselbe.
- Kein Füllsatz bei Schnellregel-Treffern (§4) – die haben eigene Rückmeldung.
- Einstellung „Füllsätze aus“ → nur die Gruppen `ack_*` entfallen; alle anderen bleiben.

## 6. Zwischenstände (während omp arbeitet)

Standard: aus (wie `/live`, dessen Zwischenstände still bleiben). Eingeschaltet in Einstellungen › Live gilt dieser
Abschnitt; sonst sieht das Modell die Zwischenstände nur still (§8.2 `progress`).

Quelle: der `follow`-Strom der Sitzung. Ein **Schritt** ist neu, wenn sich eines davon ändert:
- die laufende Todo-Phase (Name der Phase mit `in_progress`-Aufgabe),
- die Absicht (`label`/intent) des zuletzt laufenden Werkzeugaufrufs.

Regeln (`fixtures/narration.json` mit Ereignisfolgen und erwarteten Ansagen):
1. Neuer Schritt und seit der letzten eigenen Ansage ≥ `narrationMinGapMs` → Zwischenstand. Der Satz kommt vom
   Modell (`narrate`); fehlt das Modell oder dauert es > 1 s → Vorlage `Er {intent}.` bzw. `Jetzt: {phase}.`
2. Kein neuer Schritt seit `narrationStillMs` → einmal `still_working`-Füllsatz.
3. Während der Nutzer spricht oder Hollr schon spricht: Zwischenstand verwerfen (nicht nachholen).
4. Einstellung „Zwischenstände aus“ → Regel 1 entfällt, Regel 2 bleibt.

## 7. Dazwischensprechen

1. Stimme erkannt (VAD) während Hollr spricht → sofort auf `duckGainDb` (≤ `duckDeadlineMs`).
2. Innerhalb von 1 s nach Stimmbeginn keine Worte erkannt → Lautstärke zurück, nichts passiert (Husten, Geräusch).
   Worte lassen sich frühestens nach `bargeConfirmMs` Sprechen plus einer Erkennung bestätigen, daher 1 s.
   Erkannte Worte, die Hollrs eigenem laufenden (oder ≤ 500 ms zuvor beendeten) Satz entsprechen, sind Echo und
   werden verworfen.
3. Worte erkannt → Ausgabe stoppen, Warteschlange leeren, gesprochenen Anteil merken (`SpokenProgress`:
   Äußerungs-Id und Anzahl gesprochener Zeichen). Das Modell bekommt beim nächsten Aufruf, was wirklich gehört wurde.
4. Die neue Äußerung wird normal verarbeitet (§3, §4, Modell). Arbeitet omp gerade und ist die Äußerung kein
   Schnellregel-Treffer und keine Statusfrage (Entscheidung des Modells), geht sie als Korrektur per `prompt` an
   die Sitzung (omp nimmt sie als Steuer-Nachricht in die laufende Arbeit, geprüft).

## 8. Modell („Gehirn“)

### 8.1 Plattformen
- Das Modell läuft **über den Server**: der Gate-Befehl `brain` (§8.5) ruft es mit den Zugängen auf, die omp auf dem
  Server hat (`omp auth-gateway stdio`, OpenAI-kompatible `/v1/chat/completions` mit `tools`). Standard
  `anthropic/claude-haiku-4-5`, auf dem Server umstellbar (`HOLLR_VOICE_MODEL`). Kein Schlüssel auf den Geräten,
  eine Umsetzung für alle Plattformen.
- Gemessen (Mac, Haiku 4.5): Werkzeugaufruf 0,5–1,0 s, kurzer Satz 0,8–1,1 s.
- Der Gesprächsmodus wird angeboten, wenn der Server `brain` kennt und omp dort angemeldet ist; sonst `/live` wie heute.
  Kein lokales Modell (Apple Foundation Models, llama.cpp) – entschieden nach den Messungen.

### 8.2 Kontext je Aufruf
- System-Prompt: `fixtures/brain-prompt.md` (de/en Abschnitt; Sprache = Sprache der Äußerung).
- Gesprächsgedächtnis: die letzten 8 Runden (Nutzer, Hollr – wie wirklich gehört, §7.3).
- Sitzungsstand (`BrainContext`): Titel der Sitzung, Status (`working|blocked|idle|done`), laufende Todo-Phase mit
  erledigt/gesamt, Absicht des laufenden Werkzeugs, offene Rückfrage (Fragen, Optionen, Empfehlung), die letzte
  Antwort von omp (gekürzt auf 1500 Zeichen, aufbereitet), Liste anderer Sitzungen (Titel, Status) für Wechsel/Abfrage,
  `progress`: omps sichtbare Texte nach dem letzten Nutzer-Eintrag (höchstens 3, älteste zuerst, je 300 Zeichen) –
  stille Zwischenstände wie `/live`s „commentary“: Grundlage für Fragen zum Stand, nie vorgelesen.

### 8.3 Werkzeuge (Namen und Argumente identisch auf allen Plattformen)

| Name | Argumente | Wirkung |
|---|---|---|
| `send_to_agent` | `text: string` – der vollständige Auftrag mit dem Gesprächsbezug | `prompt {text, voice: true}` an die aktuelle Sitzung (auch während omp arbeitet = Korrektur) |
| `answer_question` | `picks: [{question: int, option?: int, text?: string}]` – **ab 1 gezählt** (wie gesprochen) | `answer` auf die offene Rückfrage (das Gehirn rechnet auf 0-basiert um) |
| `interrupt_agent` | – | `keys esc` |
| `get_status` | – | aktueller Sitzungsstand als Text |
| `read_answer` | `full: bool` | letzte Antwort (gekürzt oder ganz) |
| `switch_session` | `name: string` | Sitzung wechseln (Abgleich über Titel, unscharf) |
| `new_chat` | `prompt?: string` | neuer Chat (`chats new`), optional erster Auftrag |
| `session_status` | `name: string` | Status einer anderen Sitzung lesen (ohne Wechsel) |

Dazu kennt nur der Server `say(text)`: sprechen ohne zu handeln (Statusantwort, Rückfrage), und `stay_silent`:
nichts sagen (Reaktionen, Dank, Satzfetzen, Rauschen, eigenes Echo – nie „Was jetzt?“). Werkzeugaufrufe sind
erzwungen (`tool_choice: required`). `say` und `stay_silent` erreichen nie das Gerät; eine reine Reaktion ohne offene
Rückfrage beantwortet der Server ohne Modell mit nichts (für ältere Apps ohne `backchannel`).

Die Antwort des Modells ist der Satz, den Hollr spricht (leer = nichts sagen). Höchstens 2 Sätze, außer der Nutzer
bittet um mehr.

Wie omp `/live`: Hollr und omp sind für den Nutzer **ein** Assistent. Hollr spricht über die Arbeit in der Ich-Form und
nie von omp oder einem Agenten. Alles, was Arbeit, Nachsehen oder Wissen braucht (auch Fragen zum Code, zu Dateien,
zum Server), geht mit `send_to_agent` an omp; selbst antwortet Hollr nur bei Fragen zum Stand, Begrüßung, Dank und
Small Talk, und behauptet nie Ergebnisse, bevor sie gemeldet sind. Ein `send_to_agent` neben bzw. nach `new_chat` mit
Auftrag und ein `session_status` neben bzw. nach `switch_session` im selben Aufruf führt der Server nicht aus
(derselbe Auftrag sonst zweimal).

Gesprochene Aufträge (`prompt` mit `voice: true`) bekommen auf dem Server `/live`s Hinweis an omp vorangestellt
(`server/src/voicerequest.ts`): seine Schlussantwort wird vorgelesen – kurze gesprochene Prosa, keine Tabellen oder
Listen, Entscheidungen in der Antwort erfragen statt per Formular. Die Timeline zeigt den Auftrag ohne den Hinweis,
mit `source: "voice"`.

### 8.4 Weitere Aufrufe
- `narrate(step, lang) → string` (§6), ein kurzer Satz.
- `summarize(answer, length: short|medium, lang) → string` – short 1–3 Sätze, medium 4–6.
- Rückfrage beantworten: Die offene Rückfrage steht **strukturiert** im Kontext (`ask: [{question, options,
  recommended?, multi}]`, 0-basiert). Frage(n) vorlesen mit Optionen und Empfehlung; Antwort → `answer_question`.
  Bei mehreren Fragen hält das Gehirn die Auswahl zurück, wiederholt („Also: 1 – Variante A, 2 – wie empfohlen.
  Passt?“) und sendet erst nach einem Ja.
- **omps Ergebnis vorlesen** (wie `/live` „Agent Final Message“): Nach einem erfolgreichen `send_to_agent` (oder
  `new_chat` mit Auftrag) merkt sich das Gerät die id des letzten Nutzer-Eintrags der Timeline. Die Antwort ist da,
  wenn ein neuerer Nutzer-Eintrag existiert, die Timeline nicht läuft, keine Rückfrage offen ist, omp nicht von hier
  gestoppt wurde und entweder eine Antwort dasteht oder die Timeline seit dem Auftrag laufend gesehen wurde. Dazu
  bleibt der Weg „arbeitet → fertig“. Beide lesen je Runde (id des Nutzer-Eintrags) genau einmal: bis 600 Zeichen
  wörtlich (omp antwortet dank des Hinweises schon gesprochen), länger über `summarize` (Ich-Form, als eigenes
  Ergebnis), leer = „omp ist fertig.“ (nur wenn laufend gesehen).

### 8.5 Gehirn-Kanal (`hollr gate brain`)

Ein Kanal je Gespräch (SSH-Exec wie `follow`), JSON-Zeilen; der Server hält die Gehirn-Logik (Prompt aus
`fixtures/brain-prompt.md`, Werkzeugschleife, Zählung ab 1 ↔ 0, Zurückhalten bei mehreren Fragen, gesprochene
Kürzung), das Gerät führt die Werkzeuge aus (sie ändern Gesprächszustand: Bindung, Abbruch, …).

Gerät → Server:
- `{"id":n,"op":"respond","req":BrainRequest}` · `{"id":n,"op":"narrate","step":BrainStep,"lang":"de"}` ·
  `{"id":n,"op":"summarize","answer":"…","length":"short|medium","lang":"de"}` · `{"op":"cancel","id":n}`
- `{"op":"toolResult","call":c,"result":"…"}` bzw. `{"op":"toolResult","call":c,"error":"…"}`

Server → Gerät:
- `{"ready":true,"model":"…"}` sobald das Modell erreichbar ist (oder `{"error":"…"}` und Ende)
- `{"ev":"tool","id":n,"call":c,"name":"send_to_agent","args":{…}}` – Argumente 0-basiert (Server rechnet um)
- `{"id":n,"result":"…"}` (gesprochener Satz, leer = nichts sagen) · `{"id":n,"error":"…"}`

JSON-Felder in camelCase: `BrainRequest {utterance, lang, context, memory}`, `BrainContext {sessionTitle, status,
phase?, todoDone, todoTotal, intent?, ask:[{question, options, recommended?, multi}], lastAnswer?, sessions}`,
`BrainTurn {user, hollr}`, `BrainStep {phase?, intent?}`. Ältere Server antworten `not_allowed` → kein Gesprächsmodus.
Zeitlimits: `narrate` 1 s (sonst Vorlage §6.1), `respond` 8 s, `summarize` 6 s.

## 9. Sprache

Deutsch und Englisch. Sprache je Äußerung aus der Spracherkennung (Parakeet/Whisper liefern sie, sonst
Stoppwort-Erkennung wie `speechText.ts`). Füllsätze, Ansagen und Modell antworten in dieser Sprache.

## 10. Schnittstellen der Pakete

### 10.1 iOS / Catalyst (Swift, Ordner `ios/Sources/Hollr/Voice/`)

```swift
// Paket B – Hören (+ Audio-Ausgabe mit Echo-Referenz)
@MainActor protocol ListeningEngine: AnyObject {
    var events: AsyncStream<ListenEvent> { get }
    var sink: VoiceAudioSink { get }                       // Ausgabe MUSS hierüber laufen (Echo-Unterdrückung)
    func start(language: VoiceLanguage?) async throws      // nil = automatisch de/en
    func stop() async
    func setMuted(_ muted: Bool)
}
enum ListenEvent { case speechStarted, partial(String), wordsConfirmed(String),
                   turnEnded(text: String, language: VoiceLanguage, certain: Bool), levels(input: Float, output: Float),
                   failed(String) }
protocol VoiceAudioSink: AnyObject {                     // PCM s16le, 24 kHz, mono
    func enqueue(_ pcm: Data, tag: UUID)
    func flush()                                          // sofort still, Warteschlange leer
    func setDucked(_ ducked: Bool)                        // duckGainDb
    func playedSamples(tag: UUID) -> Int                  // für SpokenProgress
}
enum VoiceLanguage: String { case de, en }

// Paket A – Sprechen
@MainActor protocol SpeechOutput: AnyObject {
    func prepare(language: VoiceLanguage) async            // Phonon laden, wenn heruntergeladen
    func render(_ text: String, language: VoiceLanguage) async throws -> Data   // ganzer Satz als PCM (Füllsätze)
    func speak(_ text: String, language: VoiceLanguage, id: UUID)               // streamt in den Sink
    func play(_ pcm: Data, id: UUID)                       // vorab gerendert
    func stop() -> SpokenProgress?                          // was zuletzt gesprochen war
    var events: AsyncStream<SpeechEvent> { get }
}
struct SpokenProgress { let id: UUID; let spokenChars: Int; let totalChars: Int }
enum SpeechEvent { case started(UUID), finished(UUID), interrupted(SpokenProgress), failed(UUID, String) }

// Paket C – Gehirn
@MainActor protocol VoiceBrain: AnyObject {              // ServerBrain: Kanal §8.5
    func open(_ paneId: String) async throws               // Server der gebundenen Sitzung; wirft BrainUnavailable → /live
    func close()
    func respond(to utterance: String, language: VoiceLanguage, context: BrainContext,
                 memory: [BrainTurn], tools: BrainTools) async throws -> String
    func narrate(_ step: BrainStep, language: VoiceLanguage) async -> String?
    func summarize(_ answer: String, length: SummaryLength, language: VoiceLanguage) async throws -> String
}
protocol BrainTools: AnyObject {                          // implementiert Paket F gegen die Sitzung
    func sendToAgent(_ text: String) async throws
    func answerQuestion(_ picks: [BrainPick]) async throws
    func interruptAgent() async throws
    func status() async -> String
    func readAnswer(full: Bool) async -> String
    func switchSession(_ name: String) async throws -> String
    func newChat(prompt: String?) async throws -> String
    func sessionStatus(_ name: String) async -> String
}
```
`BrainContext`, `BrainTurn`, `BrainStep`, `BrainPick`, `SummaryLength` definiert Paket C in `Voice/BrainTypes.swift`
nach §8.2/§8.3. Phonon für iOS: Paket A liefert `ios/Frameworks/PhononCore.xcframework`, gebaut von
`ios/scripts/build-phonon.sh` aus der Rust-Crate (§10.3); der Swift-Wrapper ist `Voice/PhononEngine.swift`.

### 10.2 Desktop (Tauri)

Rust, Modul `desktop/src-tauri/src/voice/`:
```rust
pub trait VoiceAudio: Send {            // Mikro mit Echo-Unterdrückung + Ausgabe mit Echo-Referenz
    fn start(&mut self, on_frame: Box<dyn Fn(&[i16]) + Send>) -> anyhow::Result<()>;  // 16 kHz mono Mikro-Frames
    fn enqueue(&mut self, pcm24k: &[i16], tag: u64);
    fn flush(&mut self);
    fn set_ducked(&mut self, ducked: bool);
    fn played_samples(&self, tag: u64) -> usize;
    fn stop(&mut self);
}
pub trait VoiceBrain: Send + Sync {     // ServerBrain über den Kanal §8.5; Werkzeugaufrufe gehen ans Frontend
    fn respond(&self, req: BrainRequest, tools: &dyn BrainToolCaller) -> anyhow::Result<String>;
    fn narrate(&self, step: &BrainStep, lang: Lang) -> Option<String>;
    fn summarize(&self, answer: &str, len: SummaryLength, lang: Lang) -> anyhow::Result<String>;
}
pub trait BrainToolCaller: Sync { fn call(&self, name: &str, args: serde_json::Value) -> anyhow::Result<String>; }
```
- macOS: `voice/mac.rs` spricht mit dem Hilfsprogramm `hollr-voice` (Swift, `desktop/voice-helper/`, als
  Tauri-Sidecar gebündelt) – nur Audio mit Apples Echo-Unterdrückung. Protokoll stdin/stdout, JSON-Zeilen; Audio als
  base64 in `{"ev":"mic","pcm":…}` bzw. `{"m":"play","tag":…,"pcm":…}`.
- Linux: `voice/linux.rs`: cpal + `webrtc-audio-processing`.
- Gehirn auf beiden: `ServerBrain` über `hollr gate brain` (§8.5) auf dem Server der gebundenen Sitzung.
- Paket G: `voice/mod.rs` (Auswahl der Plattform, Tauri-Befehle, Spracherkennung dauerhaft mit whisper, Phonon-Ausgabe
  über `VoiceAudio`), Ereignis `voice` an das Frontend, Befehle `voice_start/voice_stop/voice_mute/voice_tool_result`.
- TS: `desktop/src/lib/voice/` (Paket G): Zustände, Schnellregeln, Füllsätze, Zwischenstände, UI.

### 10.3 Phonon-Kern (Paket A)

Rust-Crate `desktop/phonon-core/` (Pfad-Abhängigkeit der Desktop-App): Modell-Download aus der Ollama-Registry,
Zusammenführen, Laden, gestreamte Synthese mit Stopp, ohne Tauri/cpal. `speech.rs` nutzt die Crate statt eigenem
Code. Für iOS eine C-Schnittstelle (`phonon_core.h`):
```c
typedef void (*phonon_chunk_cb)(void *ctx, const int16_t *pcm, size_t samples);   // 24 kHz mono
void   *phonon_load(const char *model_dir, char **err);
int     phonon_synth(void *h, const char *text, const char *voice, float speed, void *ctx, phonon_chunk_cb cb, volatile int *stop, char **err);
void    phonon_free(void *h);
void    phonon_string_free(char *s);
```
Download auf iOS: in Swift (URLSession, Fortschritt, Abbrechen), gleiche Registry und Dateien wie `speech.rs`.

## 11. Einstellungen „Live“

Modus (Lokal | `/live`), Stimme je Sprache + Tempo (Desktop: die vorhandenen „Vorlesen“-Einstellungen),
Zwischenstände an/aus, Zusammenfassung kurz/mittel, Füllsätze an/aus.

## 12. Sichtbarkeit und Daten

Erkannte Nutzer-Sätze und gesprochene Hollr-Sätze erscheinen im Chat als eigene, abgesetzte Einträge, nur lokal
auf dem Gerät (nicht Server, nicht omp); die Bestätigungen (`ack_*`) erscheinen nicht. Audio wird nie gespeichert.
Live-Leiste: `hört zu · denkt · wartet auf omp · spricht`.

Protokoll (Gerät, für die Fehlersuche; landet über `gate diag` bzw. das Desktop-Protokoll beim Nutzer): erkannte
Äußerung mit Sprache, jeder Werkzeugaufruf des Gehirns (Name + Argumente, gekürzt), jeder Auslöser einer
Zusammenfassung (Weg, Länge, wörtlich/zusammengefasst) und der Stand des Phonon-Downloads. Der Server protokolliert
nur die Werkzeugnamen.

## 13. Akku und Speicher

Während des Gesprächs bleiben Spracherkennung, Modell und Stimme geladen (auch im Hintergrund). Speicherwarnung →
Phonon entladen, Systemstimme übernimmt, Gespräch läuft weiter.

## 14. Stimme auf Abruf

Spricht beim Gesprächsstart kein heruntergeladenes Phonon-Modell die Sprache des Gesprächs (und ist in den
Einstellungen nicht ausdrücklich die Systemstimme gewählt), lädt das Gerät `phonon-40m-multilingual` (148 MB) im
Hintergrund – höchstens einmal je Gespräch – und schreibt einen Hinweis in den Chat („Lade die Phonon-Stimme
(148 MB) – bis dahin spricht die Systemstimme.“). Bis dahin spricht die beste installierte Systemstimme; ist das
Modell da, spricht Phonon ab dem nächsten Satz, die Füllsätze werden neu gerendert.
