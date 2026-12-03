# Sandcastle plugin

- Design source of truth: Recto project `/Users/martin/projects/hollr-design`, pages `pages/sandcastle-neu.html`,
  `pages/sandcastle-neu-2.html` and `pages/sandcastle-neu-iphone.html` (the HTML is authoritative; Hollr tokens map to
  the plugin's variables: `--color-surface` = `--bg`, `--color-sidebar` = `--side`, `--color-surface-raised` = `--card`,
  `--color-field` = `--raised`, `--color-ink*` = `--fg`/`--muted`/`--dim`, `--color-brand` = `--accent`).
  Every visible change to the Laufplan goes into these pages first, then into `ui/` to match the frames.
  Logic without a visual effect may be built in parallel.
- The views „Tickets“ and „Versionen“ keep their earlier design (magicfink `sandcastle-board`, built through v39);
  they are not redrawn in Recto.
- Recto ledger below: every frame of the Laufplan (Mac and iPhone) with its build status. A new frame is listed as
  „offen“ right away; building it sets it to „gebaut“. Nothing drawn stays invisible as „probably done“.
- Data contracts: server gate `sandcastle` (`server/src/sandcastle.ts`) for per-machine runs, run tracks („Spuren“,
  queue files with `tracks`), logs and setup; this plugin's server does GitHub and JIRA only. Only the user's own
  action (drag, „Einplanen auf ▾“, the story menu) puts a story into a track – nothing is planned automatically.
- `hollr-plugin.json` `version`: raise it with every change a user would notice. The apps show it in Plugins and
  offer „Aktualisieren“ when the checkout's upstream carries a newer one (gate `plugins` op `updates`/`update`).

## Recto ledger (Laufplan)

Decided deviations from the drawings, valid for every frame: no „weiter“ toggle – a track's `auto` is it (running:
„⏸ Anhalten“; running and halting: „⏸ hält danach an“ + „Doch weiter“; stopped with stories waiting: „▷ Fortsetzen“;
a free track has no footer and a drop starts at once). Stories are linked per pair through the story menu („Mit
nächster verbinden“) and split with „Trennen“ on the group; the settings have no „Verbundene Stories“ field. „Nach
dem PR“ offers the choices in rising order „Nichts · Testserver · Testnotiz · Video“ and locks the three test choices
(dashed) when the project has no test server on that machine.

| Page | Frame | Status |
| --- | --- | --- |
| sandcastle-neu | Konzept | – (explanation, not a screen) |
| sandcastle-neu | Laufplan | gebaut |
| sandcastle-neu | Reihenfolge ändern | gebaut (Abweichung: the drop position is a line „wird Nr. N“; the locked running card says why in its tooltip instead of a bubble) |
| sandcastle-neu | Auf Maschine ziehen | gebaut (Abweichung: no extra „hier als Nr. N“ placeholder; the free track's drop zone lights up) |
| sandcastle-neu | Sofort gestartet | gebaut („Rückgängig“ in the toast for 8 s: stops the track's run and takes the story back to „Bereit“) |
| sandcastle-neu | Lauf einstellen | gebaut (Abweichungen above; agent chips = the project's agent harnesses, „Modell“ = its agents of that harness; „Befehl anzeigen“ shows the gate's `preview`) |
| sandcastle-neu | Zwei Spuren | gebaut |
| sandcastle-neu | Neue Spur | gebaut |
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
