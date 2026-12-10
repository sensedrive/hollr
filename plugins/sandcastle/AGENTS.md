# Sandcastle plugin

- Design source of truth: the Recto project in this repo, `design/` (open it in Recto), pages `pages/sandcastle-*.html`
  (the HTML is authoritative; Hollr tokens map to the plugin's variables: `--color-surface` = `--bg`,
  `--color-sidebar` = `--side`, `--color-surface-raised` = `--card`, `--color-field` = `--raised`, `--color-ink*` =
  `--fg`/`--muted`/`--dim`, `--color-brand` = `--accent`):
  - `sandcastle-neu`, `-neu-2`, `-neu-3`, `-neu-iphone`: Laufplan and its Story-Details; `-neu-4`: „Lauf einstellen“ with
    this machine's models
  - `sandcastle-tickets`, `-tickets-2`: Tickets view (board, filter, cards, card menu)
  - `sandcastle-details`, `-details-2`: Ticket-Details and Issue-Details side panels (sheets on the iPhone); `-details-3`:
    the grill start block with this machine's models
  - `sandcastle-laeufe`, `-laeufe-2`, `-laeufe-iphone`: Läufe und Logs
  - `sandcastle-versionen`: Versionen (states of a cell, lanes); `-2`, `-3`, `-iphone`: „Einrichten & Aktualisieren“ –
    each cell's next step, the plan strip and sheet, the migrate preview, a running and a failed plan
  - `sandcastle-alle`, `-alle-tickets`, `-alle-iphone`: every project at once (#14) – project chips instead of the
    project select, the Laufplan grouped by machine with „Frei“ per machine, „Bereit“ grouped by project, unified
    ticket columns, Läufe of all projects; they supersede the single-project head of the pages above
  - `sandcastle-alle-2`: „Lauf einstellen“ as a centred modal and „Aufräumen“ of an ended track run (#16) – the
    confirm and the lane while the machine's background job cleans up (gate `sandcastle` ops `track-cleanup-check`,
    `track-cleanup`, `-retry`, `-dismiss`; the job's state comes with `status.tracks[].cleanup`, whose presence is how
    the board tells a hollr that cleans up from an older one)
  - `sandcastle-alle-3`: the desktop Laufplan without empty columns (#17) – „Karten“ (a band per machine as tall as
    its content: busy tracks as wide cards, free tracks as chips, one drop chip per machine) and „Tabelle“ (a row per
    track), switched by „Karten | Tabelle“ next to the view tabs and kept in the board's prefs; it supersedes the
    desktop columns of `sandcastle-neu*` and `sandcastle-alle` (the iPhone pages stay as they are)
  - `sandcastle-lauf`: the „Lauf-Übersicht“ (#20) – everything about one run in one window (running, waiting for
    you), opened from a busy track's story in Karten and Tabelle, the head's „N laufen“ / „N wartet auf dich“ and the
    Läufe view's run card; on the iPhone a full-height sheet with the same sections stacked. Its „Lauf-Sitzung“ is the
    model the run's session started with (`status.runs[].config.session`, recorded in the run's lock)
  Every visible change goes into these pages first, then into `ui/` to match the frames. Logic without a visual
  effect may be built in parallel.
  Keep each page under 450 KB (Recto stops editing a page above 527 KB); start a `-N` page instead.
- Recto ledger below: every frame with its build status. A new frame is listed as „offen“ right away; building it
  sets it to „gebaut“. Nothing drawn stays invisible as „probably done“.
- Data contracts: server gate `sandcastle` (`server/src/sandcastle.ts`) for per-machine runs, run tracks („Spuren“,
  queue files with `tracks` and a `rev` every write raises: each `queue-set` sends back the `rev` its patch was made
  from, a machine whose file changed since refuses with „stale: …“ and the board reads it again – a machine without
  `rev` gets none), logs and setup; gate `settings` (`server/src/settings.ts`, read only: `get` with `omp`)
  for this machine's models – asked once per machine and page and again whenever a start form opens, never polled.
  Only the answer `not_allowed` is a hollr without the gate: its forms are the ones from before it, without a
  message, and „Lauf einstellen“ stores a complete config there. A call that fails otherwise is repeated once
  without omp's list (settings alone: the pick has no suggestions and no levels); a machine that still says
  nothing shows no model rows and keeps what it said before;
  and the Versionen steps (`server/src/sandcastleupkeep.ts`: `upkeep-state`,
  `-preview`, `-migrate`, `-pull`, `-image`; cloning is `setup-clone`, lul-workr itself gate `tools`); this plugin's
  server does GitHub and JIRA only (the migration PR by its branch: `/api/upkeep/pulls`). Versionen steps start only on
  the user's click – one cell's button, or the plan sheet's one „Ausführen“ after it listed every step; a migration
  is a PR from branch `lul-workr/migrate-bundle` in its own worktree, never a commit on the default branch. Only the user's own
  action (drag, „Einplanen auf ▾“, the story menu) puts a story into a track – nothing is planned automatically.
- `hollr-plugin.json` `version`: raise it with every change a user would notice. The apps show it in Plugins and
  offer „Aktualisieren“ when the checkout's upstream carries a newer one (gate `plugins` op `updates`/`update`).

## Recto ledger

Decided deviations from the drawings, valid for every frame: no „weiter“ toggle – a track's `auto` is it (running:
„⏸ Anhalten“; running and halting: „⏸ hält danach an“ + „Doch weiter“; stopped with stories waiting: „▷ Fortsetzen“;
a free track has no footer and a drop starts at once). Stories are linked per pair through the story menu („Mit
nächster verbinden“) and split with „Trennen“ on the group; the settings have no „Verbundene Stories“ field. „Nach
dem PR“ is three ladder toggles „Testserver → Testnotiz → Video“ (each one takes the ones before it along; all off =
nothing) and locks them (dashed) when the project has no test server on that machine. iPhone strip: the cards share
the row from 116 px on (a long machine name gets room), and a run of more than 16 children draws its mini bar as one
continuous bar; a strip card and a run card count the run's own issues (the story bars show all children).

This machine's models (gate `settings`, `sandcastle-details-3` and `sandcastle-neu-4`), valid for every frame of them: a
start form shows per session the model and thinking level it starts with – marked „Vorgabe dieses Rechners“ when that is
the machine's setting, plain „omp-Standard“ otherwise – and behind „Für diesen Start ändern ›“ a pick for one start,
marked „nur dieser Start“. The model field is a text field with the browser's own suggestion list of omp's models
(several hundred – no drawn list, no search icon); what is typed is sent as typed, the machine says when it knows no
such model. A pick is never stored: the grill's goes with the start, the run's waits in the board for that machine's
next start from this board („Fortsetzen“, a story dropped on a free track) and is gone after it or with a reload – a
start the machine makes by itself (the next segment of a track) does not get it.

| Page | Frame | Status |
| --- | --- | --- |
| sandcastle-neu | Konzept | – (explanation, not a screen) |
| sandcastle-neu | Laufplan | ersetzt durch sandcastle-alle-3 (desktop; the phone keeps `sandcastle-neu-iphone`) |
| sandcastle-neu | Reihenfolge ändern | gebaut (Abweichung: the drop position is a line „wird Nr. N“; the locked running card says why in its tooltip instead of a bubble; on desktop now inside a track card of sandcastle-alle-3) |
| sandcastle-neu | Auf Maschine ziehen | ersetzt durch sandcastle-alle-3 (the machine's drop chip or table cell, a free track's chip or row) |
| sandcastle-neu | Sofort gestartet | gebaut („Rückgängig“ in the toast for 8 s: stops the track's run and takes the story back to „Bereit“) |
| sandcastle-neu | Lauf einstellen | gebaut (Abweichungen above; agent chips = the project's agent harnesses, „Modell“ = its agents of that harness; „Befehl anzeigen“ shows the gate's `preview`) |
| sandcastle-neu-3 | Zwei Spuren | ersetzt durch sandcastle-alle-3 (desktop) |
| sandcastle-neu-3 | Neue Spur | ersetzt durch sandcastle-alle-3 (desktop: ＋ on the project's last track card, chip or row) |
| sandcastle-neu-2 | Story-Details | gebaut (Abweichung: a waiting or planned story shows its children and „Ticket öffnen“ / „Aus dem Plan nehmen“ instead of the run box) |
| sandcastle-neu-2 | Maschinen-Zustände | gebaut (Abweichungen: „belegt“ is gone – tracks run at the same time, another project's run blocks none; offline without „seit …“ (unknown); an older hollr shows „hollr auf … aktualisieren“ and starts nothing) |
| sandcastle-neu-2 | Erster Start | gebaut (Abweichung: step 3 „Anhalten, wann du willst“ instead of „„weiter“ anlassen“) |
| sandcastle-neu-2 | Angehalten | gebaut |
| sandcastle-neu-2 | Story-Menü | gebaut („Auf andere Spur ›“ lists every track of every machine plus „Neue Spur auf …“) |
| sandcastle-neu-iphone | Laufplan | gebaut |
| sandcastle-neu-iphone | Bereit | gebaut |
| sandcastle-neu-iphone | Auf Maschine ziehen | gebaut (Abweichung: no „Loslassen: … startet sofort“ banner; the track card under the finger lights up) |
| sandcastle-neu-iphone | Reihenfolge ändern | gebaut |
| sandcastle-neu-iphone | Wartet auf dich | gebaut |
| sandcastle-neu-iphone | Maschine einstellen | gebaut |
| sandcastle-neu-iphone | Story-Details | gebaut |
| sandcastle-neu-iphone | Angehalten | gebaut |
| sandcastle-neu-iphone | Story-Menü | gebaut (long press without moving opens it; long press and move drags) |
| sandcastle-neu-iphone | Zwei Spuren | gebaut |
| sandcastle-neu-4 | Lauf einstellen · Modelle | gebaut (the machine's build-agent model is one more choice under the „omp“ chip, „<Modell> · Vorgabe dieses Rechners“, and the form's start while no agent is pinned; it pins nothing – „Übernehmen“ stores an agent only when the user picked one here or one was stored, so parallelism or „Nach dem PR“ alone let the run follow a later change of the setting, and the defaults entirely store no config; a pinned model that happens to be the machine's is listed by its plain name; the track's line reads „omp · <Modell> · n parallel“) |
| sandcastle-neu-4 | Lauf einstellen · Sitzung für diesen Start | gebaut (a toast confirms the pick on „Übernehmen“; „Befehl anzeigen“ adds „Lauf-Sitzung“ and „Bau-Agenten“ as the gate's `preview` resolved them; the popover moves up when it grows) |
| sandcastle-neu-4 | iPhone · Maschine einstellen · Modelle | gebaut |
| sandcastle-tickets | Tickets · Übersicht | gebaut (Abweichung: Backlog and Done are folded only as an example; in the app the user folds columns, saved once for all projects – the columns are the unified ones of `sandcastle-alle-tickets`) |
| sandcastle-tickets | Tickets · Filter und gespeicherte Filter | gebaut |
| sandcastle-tickets | Tickets · Ziehen zwischen Spalten | gebaut (Abweichung: drop hint without arrow icon; the source column does not light up) |
| sandcastle-tickets | Tickets · Karten-Menü | gebaut (Abweichung: every row names the status it sets on the right, „kein Status“ greyed out where the card's project has none) |
| sandcastle-tickets | Tickets · Kartenzustände | gebaut (Abweichung: a live grill shows the machine in the head and „Schritt 3/7 · …“ in the foot) |
| sandcastle-tickets-2 | Tickets · Hell | gebaut |
| sandcastle-tickets-2 | iPhone · Tickets | gebaut |
| sandcastle-tickets-2 | iPhone · Filter | gebaut („?“ hides while typing) |
| sandcastle-tickets-2 | iPhone · Gespeicherte Filter | gebaut |
| sandcastle-tickets-2 | iPhone · Karten-Menü | gebaut |
| sandcastle-details | Ticket-Details · nicht gegrillt | gebaut |
| sandcastle-details | Ticket-Details · Grill läuft | gebaut |
| sandcastle-details | Ticket-Details · Grill läuft (hell) | gebaut |
| sandcastle-details | Ticket-Details · Einplanen | gebaut |
| sandcastle-details | Ticket-Details · Läuft im Plan | gebaut (Abweichung: „Gerade:“ shows only what the agent does, without the roles) |
| sandcastle-details-2 | Ticket-Details · Abweichung und Zustand | gebaut (Abweichung: the built card shows „Stand: …“; the merged PR is only in „Pull Requests“) |
| sandcastle-details-2 | Ticket-Details · Eingeplant | gebaut (Abweichung: no „Startet, wenn … davor fertig ist“ hint) |
| sandcastle-details-2 | Issue-Details · Kind im Lauf | gebaut (Abweichung: siblings on their own line „Mit auf dem Branch: …“) |
| sandcastle-details-2 | iPhone · Ticket-Details | gebaut |
| sandcastle-details-2 | iPhone · Ticket-Details · nicht gegrillt | gebaut (the advisor wraps to its own line) |
| sandcastle-details-2 | iPhone · Issue-Details | gebaut |
| sandcastle-details-2 | Ticket-Details · Auschecken | gebaut (on phones the menu is a bottom sheet) |
| sandcastle-details-3 | Ticket-Details · nicht gegrillt · Modelle | gebaut (one line per button – „Grillen“ and „Auto-Grillen“ are two settings; on a machine with an advisor the select opens with „<Modell> · Vorgabe dieses Rechners“ – the start names none – and offers „ohne“ next to it, which starts without one; elsewhere „ohne“ is the first choice as before) |
| sandcastle-details-3 | Ticket-Details · nicht gegrillt · Modell für diesen Start | gebaut (one pick serves both buttons) |
| sandcastle-details-3 | iPhone · Ticket-Details · nicht gegrillt · Modelle | gebaut |
| next-overlays-3 | Chat · Ticket als Overlay | gebaut (the page's peek mode: only the details panel, its own ✕ hidden – the host drawer has it) |
| sandcastle-laeufe | Läufe · Lauf läuft | gebaut |
| sandcastle-laeufe | Läufe · Log folgt live | gebaut (Abweichung: no time column – real logs have none) |
| sandcastle-laeufe | Läufe · Wartet auf dich | gebaut |
| sandcastle-laeufe | Läufe · Grill | gebaut (Abweichung: the status pill is the grill pill) |
| sandcastle-laeufe | Läufe · Fehlgeschlagen | gebaut |
| sandcastle-laeufe-2 | Läufe · Leer | gebaut |
| sandcastle-laeufe-2 | Läufe · Lauf läuft · hell | gebaut |
| sandcastle-laeufe-iphone | iPhone · Läufe | gebaut |
| sandcastle-laeufe-iphone | iPhone · Lauf | gebaut |
| sandcastle-laeufe-iphone | iPhone · Log | gebaut |
| sandcastle-versionen | Versionen · Überblick | gebaut |
| sandcastle-versionen | Versionen · Update läuft | gebaut |
| sandcastle-versionen | Versionen · Alles aktuell | gebaut |
| sandcastle-versionen | Versionen · Hell | gebaut |
| sandcastle-versionen | iPhone · Versionen | gebaut (Abweichung: an offline machine's card says only „offline“) |
| sandcastle-versionen-2 | Versionen · Einrichten & Aktualisieren | gebaut (Abweichungen: no hint row – „nichts startet ohne deinen Klick“ ends the summary line; a cell whose only need is the machine's update keeps its „^1.1 · neu …“ pill without a second line) |
| sandcastle-versionen-2 | Versionen · Plan | gebaut |
| sandcastle-versionen-2 | Versionen · Umstellen-Vorschau | gebaut |
| sandcastle-versionen-3 | Versionen · Plan läuft | gebaut (a migration running on its machine shows „stellt um auf <Rechner> …“ in the other machines' cells) |
| sandcastle-versionen-3 | Versionen · Schritt fehlgeschlagen | gebaut (Abweichung: the failed row shows the log's last 12 lines and „Erneut versuchen“; the whole tail is the cell's „Log“) |
| sandcastle-versionen-3 | Versionen · PRs offen | gebaut |
| sandcastle-versionen-3 | Versionen · PRs offen · Hell | gebaut |
| sandcastle-versionen-iphone | iPhone · Einrichten & Aktualisieren | gebaut (Abweichung: the project name has its own line, pill and button below it) |
| sandcastle-versionen-iphone | iPhone · Plan läuft | gebaut |
| sandcastle-alle | Alle Projekte · Laufplan | ersetzt durch sandcastle-alle-3 on desktop (kept from it: this machine's block comes first, as everywhere on the board; the interrupted note says „hörte ohne Meldung auf – meist ein Neustart“ – the server ends a killed session the same way; the chip row ends with „↻“, which scans the machines for projects again; a machine whose project list has not answered says „Projekte auf <Rechner> werden geladen …“ on its drop chip) |
| sandcastle-alle | Alle Projekte · Gefiltert | gebaut (desktop in the layouts of sandcastle-alle-3) |
| sandcastle-alle | Alle Projekte · Ziehen | ersetzt durch sandcastle-alle-3 (desktop: other projects' cards, chips and rows fade, what takes the story lights up; the machine's drop chip says „Hier ablegen – startet sofort als <projekt> · Spur N“) |
| sandcastle-alle | Alle Projekte · Lauf einstellen | gebaut (Abweichung: the subtitle says „für jede Spur von <projekt> auf <rechner>“ – the settings are stored per project and machine; a paused track keeps „angehalten“ and „▷ Fortsetzen“, no „▷ Starten“; „Lauf-Sitzung“ without a model of the machine reads „automatisch: <Modell>“ – the model the server starts it on, never a used-up one – instead of „omp-Standard“, and the model lists offer only models whose quota lasts; the popover became the modal of `sandcastle-alle-2`) |
| sandcastle-alle-tickets | Alle Projekte · Tickets | gebaut (Abweichung: a column the card's project has no status for is no drop target and says „<projekt> hat dafür keinen Status“; the JIRA link covers every visible project – one link per JIRA site, the toast says „N Links, einer je JIRA“ when there are several) |
| sandcastle-alle-tickets | Alle Projekte · Tickets · Hell | gebaut |
| sandcastle-alle-tickets | Alle Projekte · Ticket-Details | gebaut |
| sandcastle-alle-tickets | Alle Projekte · Läufe | gebaut (Abweichung: an interrupted track comes from its halt in the queue file, so its card shows no reason in the head and no in-work segment once the machine no longer lists the run; filtered, the bar's subtitle reads „alle Maschinen · <projekte>“) |
| sandcastle-alle-iphone | iPhone · Alle Projekte · Laufplan | gebaut (Abweichung: no „＋ Spur“ in the strip – „Frei“ does it; the head keeps pills, then tabs) |
| sandcastle-alle-iphone | iPhone · Alle Projekte · Bereit | gebaut |
| sandcastle-alle-iphone | iPhone · Alle Projekte · Auf Maschine ziehen | gebaut (Abweichung: no „Loslassen …“ banner, as decided before) |
| sandcastle-alle-iphone | iPhone · Alle Projekte · Tickets | gebaut |
| sandcastle-alle-2 | Lauf einstellen · Fenster | gebaut (Abweichungen: the Lauf-Sitzung pick keeps the shared model part – its field says „Modell suchen …“ and „Zurück zur Vorgabe“ empties it; the tool chips are the project's agent harnesses and the model select lists their agents as `.lul-workr.json` names them; the text under „Nach dem PR“ follows the ladder („Kein Testserver – abgenommen wird lokal am PR.“ when it is off); one column below 720 px; no „Kontingent reicht“ chip – „automatisch: <Modell>“ already names only a model whose quota lasts) |
| sandcastle-alle-2 | Lauf aufräumen · Nachfrage | gebaut (Abweichungen: „Trotzdem verwerfen“ starts unticked, as decided – the drawing shows it ticked; native checkboxes in the drawn colours; the story step names the run's issues („#451, #452 verlassen Spur 1 samt Queue-Label“) – the machine knows no JIRA key; while the machine checks, the list says „Prüft, was der Lauf angelegt hat …“, a refusal stands in the modal; the confirm also opens from the Läufe view's „Unterbrochen“ card, whose foot shows „Räumt auf · N von M“ while the job lives) |
| sandcastle-alle-2 | Lauf aufräumen · Zustände | gebaut (Abweichungen: „Log“ opens the job's log in the log modal of Versionen, with „Erneut versuchen“; a queued job shows „Räumt auf · 1 von N“ with its first step; the toast names the story only when this board queued the job with „Story zurück nach „Bereit““ – otherwise „<projekt> · Spur N aufgeräumt.“) |
| sandcastle-alle-3 | Laufplan · Karten | gebaut (Abweichungen: the stories after the running one are one line each – the drop line needs rows – the first three, then „+ N weitere Stories“, which opens the rest; busy cards come first, the chips start a line of their own; a free chip also carries ✕ „Spur entfernen“ (from Spur 2 on) and ＋ „Weitere Spur“ (the project's last track) next to ⚙; what is at work shows as the role pills („🔨 #3871“), else the round or „Vorbereitung“; a waiting card shows the question and „Antworten“; an interrupted track shows its note, its story with the children's bar and „Fortsetzen“/„Aufräumen“; a machine without tracks is one line – head and drop chip –, the drawing has two; the own machine's summary starts „dieser Mac“) |
| sandcastle-alle-3 | Laufplan · Tabelle | gebaut (Abweichungen: the Rechner cell spans its machine's rows and takes a drop like the drop chip – while a story hangs it names the track („＋ Spur 2“); a machine without tracks is a row of the table, not a line below it; the actions are icons – ⚙, ⏸ Anhalten / ▷ Doch weiter, ▷ Fortsetzen (accent), 🗑 Aufräumen, 💬 Antworten, ✕ Spur entfernen, ＋ Weitere Spur –, a cleanup job shows its own foot; Story shows the running story with its bar, „gemergt/alle“ and the role pills, else the next waiting one (draggable) and an interrupted run's „offen: #…“; the Zustand cell's tooltip carries the track's note (halt reason, the agent's question); „Danach“ reads „–“ on a busy track with nothing after it, nothing on a free one; the switch is kept in the board's prefs – on the plugin's machine, like the folded „Bereit“ groups – and hidden on phones) |
| sandcastle-lauf | Lauf-Übersicht · läuft | gebaut (Abweichungen: the log has no time column – real logs have none –, each line starts with its file's role and ticket, the last six lines of the run's (at most three) newest logs; „Nur Fehler (n) ›“ shows only with error lines and opens the Läufe log of the newest file with one, errors only; the PR names its state („Entwurf“) only when the board knows the PR, else „#4701 ↗“; a hand-started run or one from an older hollr says „–“ for its Lauf-Sitzung; the children of a story in the family's order; „+ N weitere Stories“ after the first four keeps the current story among them; the window sits centred; an ended run shows how it ended („unterbrochen · vor 3 Std.“, „fertig“, „fehlgeschlagen“) and its track's „Fortsetzen“ / „Aufräumen“ instead of „Anhalten“ / „Lauf stoppen“; „N laufen“ / „N wartet auf dich“ with several runs open a menu of them first; on the iPhone the sheet scrolls as a whole, the stages are a 3×2 grid and the actions stay at its bottom) |
| sandcastle-lauf | Lauf-Übersicht · wartet auf dich | gebaut (Abweichungen: waiting is the board's amber, not the drawn yellow – also Bau's mark while the run waits; „Antworten“ and „Sitzung öffnen“ both open the run's session, where the answer is given) |
