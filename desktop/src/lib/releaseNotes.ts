// What came when in the desktop app (Settings → Neuigkeiten). Newest first; add an entry with every release.
// `build` is a running number – `settings.seenNotes` remembers the newest one the user has seen.
import { settings } from "./settings.svelte";

export interface ReleaseNote {
  build: number;
  version: string;
  date: string;
  /** German source strings, translated with t() when shown */
  items: { icon: string; text: string }[];
}

export const NOTES: ReleaseNote[] = [
  {
    build: 146,
    version: "0.76.2",
    date: "18.12.2026",
    items: [
      { icon: "⏳", text: "Inbox: Eine Sandcastle-Sitzung, deren Lauf längst fertig ist, steht nicht mehr tagelang unter „Arbeitet gerade“, nur weil sie noch auf einen Hintergrund-Job wartet. Sie erscheint unter „Ruhig“ mit „Lauf fertig · wartet auf Hintergrund-Job“, auf dem Mac wie auf dem iPhone. Wer mit der Sitzung nach dem Lauf weiterredet, sieht sie weiter als arbeitend. Braucht Hollr 0.76.2 auf dem Rechner." },
    ],
  },
  {
    build: 145,
    version: "0.76.1",
    date: "11.12.2026",
    items: [
      { icon: "🔥", text: "Ein fertiger Grill heißt nicht mehr „Grill läuft“, nur weil ein Sandcastle-Lauf seine Tickets baut: Hollr ordnete die Lauf-Sitzung dem Grill zu, weil ihr Name die Ticket-Schlüssel enthält. Ein Grill, dessen Ablauf beendet ist, bleibt fertig. Braucht Hollr 0.76.1 auf dem Rechner." },
    ],
  },
  {
    build: 144,
    version: "0.76.0",
    date: "11.12.2026",
    items: [
      { icon: "🔎", text: "Lauf-Übersicht: Ein Klick auf eine laufende Spur, auf „N laufen“ oder „N wartet auf dich“ öffnet alles zum Lauf in einem Fenster – Rechner, Spur, Runde, Bau-Agenten und Modell der Lauf-Sitzung, Branch und Pull Request, den Ablauf mit Dauer je Stufe, alle Stories mit ihren Kindern, wer gerade woran arbeitet, die offene Frage mit „Antworten“, die letzten Log-Zeilen und alle Aktionen. Braucht Hollr 0.76.0 auf dem Rechner." },
    ],
  },
  {
    build: 143,
    version: "0.75.3",
    date: "10.12.2026",
    items: [
      { icon: "📏", text: "Laufplan-Tabelle: Fortschrittsbalken, Zähler und Agenten überlagern sich nicht mehr – der Balken passt sich der Spalte an, die Agenten rücken bei Platzmangel in die nächste Zeile." },
    ],
  },
  {
    build: 142,
    version: "0.75.2",
    date: "10.12.2026",
    items: [
      { icon: "🔢", text: "Der Sandcastle-Laufplan hat eine Versionsnummer: Ein Board mit veraltetem Stand kann keine schon fertige Story mehr zurück in eine Spur schreiben, die dann ein zweites Mal läuft. Stattdessen lädt es neu und sagt „Der Laufplan … hat sich gerade geändert – bitte noch einmal.“ Braucht Hollr 0.75.2 auf dem Rechner." },
    ],
  },
  {
    build: 141,
    version: "0.75.1",
    date: "10.12.2026",
    items: [
      { icon: "🐞", text: "Sandcastle zuverlässiger: „Fortsetzen“ und das Ablegen auf eine freie Spur starten den Lauf selbst, statt sich mit dem Autopiloten in die Quere zu kommen; eine gerade gestartete Story lässt sich nicht mehr verschieben oder doppelt starten; Spuren heißen überall gleich, auch nachdem eine entfernt wurde; eine leere erste Spur lässt sich entfernen; offline-Rechner nehmen keine Story mehr an, die dann scheitert. „Aufräumen“ und Neustarts fassen nur noch den eigenen Lauf an. Braucht Hollr 0.75.1 auf dem Rechner." },
    ],
  },
  {
    build: 140,
    version: "0.75.0",
    date: "10.12.2026",
    items: [
      { icon: "🗂️", text: "Sandcastle-Laufplan ohne leere Spalten, in zwei Ansichten mit Umschalter: „Karten“ zeigt je Rechner ein Band, nur so hoch wie nötig – laufende Spuren als breite Karten mit Fortschritt und den nächsten Stories, freie Spuren als kleine Chips. „Tabelle“ zeigt eine Zeile je Spur. Ziehen geht wie bisher auf eine freie Spur, einen Rechner oder eine laufende Spur." },
    ],
  },
  {
    build: 139,
    version: "0.74.3",
    date: "10.12.2026",
    items: [
      { icon: "🧹", text: "„Erledigt“ räumt sich wieder auf: Gemergte Läufe, deren Arbeitsordner schon weg war, blieben bisher für immer stehen – jetzt schließt Hollr ihren Space. Auch die Sitzung eines abgebrochenen oder fehlgeschlagenen Laufs ohne Pull Request schließt nach einem Tag. Braucht Hollr 0.74.3 auf dem Rechner." },
    ],
  },
  {
    build: 138,
    version: "0.74.2",
    date: "10.12.2026",
    items: [
      { icon: "⏸️", text: "Ein Sandcastle-Lauf, dessen Sitzung stehen geblieben ist (etwa nach einer abgebrochenen Frage), heißt jetzt „wartet auf dich“ statt „läuft“. Im Terminal bricht ein einzelnes Esc eine offene Frage des Agenten nicht mehr ab – erst ein zweites Esc gleich danach. Braucht Hollr 0.74.2 auf dem Rechner." },
    ],
  },
  {
    build: 137,
    version: "0.74.0",
    date: "10.12.2026",
    items: [
      { icon: "🧹", text: "Sandcastle: „Lauf einstellen“ ist ein großes Fenster mit klaren Abschnitten – Bau-Agenten, Nach dem PR, Lauf-Sitzung – und sagt beim Speichern, wofür es gilt. Ein gestoppter, fehlgeschlagener oder unterbrochener Lauf hat „Aufräumen“: Es schließt Sitzung und Pull Request, baut den Testserver ab, entfernt Arbeitsordner und Branch und stellt die Story zurück nach „Bereit“ – im Hintergrund, mit Fortschritt an der Spur. Braucht Hollr 0.74.0 auf dem Rechner." },
    ],
  },
  {
    build: 136,
    version: "0.73.0",
    date: "10.12.2026",
    items: [
      { icon: "🧠", text: "Sitzungen starten nur noch mit einem Modell, dessen Kontingent reicht: Ohne festgelegtes Modell nimmt Hollr omps Standard, solange er nutzbar ist, sonst das beste verfügbare – nie mehr ein aufgebrauchtes (etwa Claude über Cursor). Läuft das Kontingent mitten im Lauf aus, wechselt omp zum nächsten verfügbaren Modell. Die Modell-Listen zeigen nur noch verfügbare Modelle, das Sandcastle-Board nennt das automatisch gewählte, und ein neu gestarteter Lauf schließt die hängengebliebene Sitzung seines Vorgängers. Braucht Hollr 0.73.0 auf dem Rechner." },
    ],
  },
  {
    build: 135,
    version: "0.72.0",
    date: "10.12.2026",
    items: [
      { icon: "🏰", text: "Sandcastle-Board für alle Projekte: Statt des Projekt-Umschalters filtern Chips („Alle“ oder einzelne Projekte). Der Laufplan zeigt je Rechner die Spuren aller Projekte und eine Spalte „Frei“, auf der eine Story sofort in der nächsten freien Spur ihres Projekts startet; „Bereit“, Tickets (sechs gemeinsame Spalten) und Läufe zeigen alle Projekte mit Projekt-Etikett. Ein Lauf, den ein Neustart abgeschnitten hat, steht als „Unterbrochen“ mit „▷ Fortsetzen“ da. Braucht Hollr 0.72.0 auf den Rechnern." },
    ],
  },
  {
    build: 134,
    version: "0.71.0",
    date: "09.12.2026",
    items: [
      { icon: "🖥️", text: "Agenten steuern alle deine Rechner: „hollr machines“ (MCP: list_machines) zeigt sie mit Kurz-ID, und jedes Werkzeug nimmt „--machine“ – Name oder Kurz-ID. Ein Rechner koppelt sich dafür beim anderen wie eine App, nur für Werkzeuge, und ist dort unter Geräte widerrufbar. Braucht Hollr 0.71.0 auf beiden Rechnern." },
    ],
  },
  {
    build: 133,
    version: "0.70.0",
    date: "09.12.2026",
    items: [
      { icon: "🤖", text: "Modelle je Rechner: Unter Einstellungen › Modelle legst du fest, mit welchem omp-Modell und welcher Thinking-Stufe Hollr Grills, Auto-Grills, JIRA-Tickets und Sandcastle-Läufe startet. Das Sandcastle-Board zeigt die Vorgabe und lässt sie für einen Start ändern. Braucht Hollr 0.70.0 auf dem Rechner." },
      { icon: "🧰", text: "Agenten steuern Hollr von außen: Jedes MCP-Werkzeug ist auch ein Befehl – „hollr tools“ listet sie, „hollr <werkzeug> --help“ zeigt die Parameter. Neu sind unter anderem „hollr_status“ für alles auf einen Blick, Hintergrundjobs, Spuren, Einrichtung und Pflege, Plugins und der Status der Zugänge (ohne Tokens). Braucht Hollr 0.70.0 auf dem Rechner." },
    ],
  },
  {
    build: 132,
    version: "0.69.1",
    date: "08.12.2026",
    items: [
      { icon: "🔑", text: "Gekoppelte Geräte bleiben verbunden: Ein hollr, das nicht installiert ist – ein Build, ein Checkout oder „hollr mcp“ von anderswo –, stellt ihre SSH-Schlüssel nicht mehr auf sich selbst um; sie laufen immer über das installierte hollr. „hollr mcp config“ nennt ebenfalls das installierte. Braucht Hollr 0.69.1 auf dem Rechner." },
    ],
  },
  {
    build: 131,
    version: "0.69.0",
    date: "08.12.2026",
    items: [
      { icon: "🔌", text: "Hollr als MCP-Server: Claude Code, omp, Cursor und andere Agenten steuern Hollr über „hollr mcp“ – Sitzungen starten, prompten und abwarten, Fragen beantworten, Spaces, Git, Sandcastle-Läufe und Aufräumen. „hollr mcp config“ zeigt die fertigen Einträge, auch für andere Rechner über SSH. Braucht Hollr 0.69.0 auf dem Rechner." },
    ],
  },
  {
    build: 130,
    version: "0.68.9",
    date: "08.12.2026",
    items: [
      { icon: "🐑", text: "herdr startet mit Hollr: Nach dem Anmelden, nach einem Neustart und nach jedem Hollr-Update bringt Hollr den herdr-Server hoch, wenn er nicht läuft – und wieder, wenn er wegbleibt. Braucht Hollr 0.68.9 auf dem Rechner." },
    ],
  },
  {
    build: 129,
    version: "0.68.8",
    date: "07.12.2026",
    items: [
      { icon: "🔗", text: "Recto-Links öffnen auf dem Rechner, auf dem du klickst: Die App schickt sie nicht mehr über die Verbindung zum Server, sondern direkt an Hollr auf diesem Mac, ohne Rückfrage. Braucht Hollr 0.68.7 auf diesem Mac." },
    ],
  },
  {
    build: 128,
    version: "0.68.7",
    date: "07.12.2026",
    items: [
      { icon: "🔗", text: "Recto-Links: „hollr recto link <datei>“ schreibt einen Link auf einen Entwurf, der auf jedem Mac mit Hollr an derselben Stelle in Recto öffnet – im Checkout dieses Rechners, egal wo er liegt. „recto <ordner>“ öffnet ein Projekt aus dem Terminal. Braucht Hollr 0.68.7 auf dem Rechner." },
    ],
  },
  {
    build: 127,
    version: "0.68.6",
    date: "07.12.2026",
    items: [
      { icon: "🧹", text: "Behoben: Beim Laden der Spaces schrieb die App jedes Mal einen Fehler ins Protokoll, wenn die Seitenleiste schon einmal ein- oder ausgeblendet worden war." },
    ],
  },
  {
    build: 126,
    version: "0.68.5",
    date: "07.12.2026",
    items: [
      { icon: "🎬", text: "Videos und Audio spielen direkt in der Dateivorschau. Was Hollr nicht selbst zeigen kann, öffnet es mit dem passenden Programm des Systems; oben gibt es dafür „Mit dem System öffnen“. Braucht Hollr 0.68.5 auf dem Server." },
      { icon: "🔥", text: "Läufe & Grills: Ein fertiger Grill steht nicht mehr unter „läuft“, ein abgebrochener heißt „abgebrochen“, und ein Grill für mehrere Tickets zeigt alle davon." },
    ],
  },
  {
    build: 125,
    version: "0.68.4",
    date: "07.12.2026",
    items: [
      { icon: "🏰", text: "Sandcastle-Versionen: Ist der Umstellungs-PR gemergt und gezogen, steht das Projekt sofort auf dem Bundle statt weiter auf „abgezweigt“. Jede Zelle ohne nächsten Schritt sagt, warum, und „wartet auf PR“ sagt, was als Nächstes kommt (Sandcastle 0.7.5, Hollr 0.68.4 auf dem Server)." },
      { icon: "🏰", text: "Sandcastle-Laufplan: Das Grill-Issue eines Tickets zählt nicht mehr als Kind seiner Story (Sandcastle 0.7.4)." },
    ],
  },
  {
    build: 124,
    version: "0.68.3",
    date: "05.12.2026",
    items: [
      { icon: "🏰", text: "Sandcastle-Laufplan: Die Liste einer Maschine springt beim Aktualisieren nicht mehr nach oben; auf dem iPhone teilen sich die Maschinen-Karten die Breite, ein Lauf mit vielen Kindern zeigt einen durchgehenden Balken (Sandcastle 0.7.3)." },
    ],
  },
  {
    build: 123,
    version: "0.68.2",
    date: "05.12.2026",
    items: [
      { icon: "🏰", text: "Läufe & Grills zeigen dieselbe Runde wie das Board, und ein Lauf heißt nach seinem ersten Ticket statt nach dem Issue, an dem er gerade baut. Board und Läufe & Grills zählen beide die Issues des Laufs (Sandcastle 0.7.2)." },
    ],
  },
  {
    build: 122,
    version: "0.68.1",
    date: "05.12.2026",
    items: [
      { icon: "🏰", text: "Läufe & Grills: Ein Sandcastle-Lauf steht wieder als ein Eintrag da – seine Sitzung erschien bisher zusätzlich als eigener „tendr · läuft“, sobald der Lauf ein paar Minuten nach dem Start seinen Worktree anlegte. Braucht Hollr 0.68.1 auf dem Server." },
    ],
  },
  {
    build: 121,
    version: "0.68.0",
    date: "04.12.2026",
    items: [
      { icon: "🔥", text: "Grills, die ein Agent nach mehreren Tickets benennt („Auto-Grill TENDR-1122 + TENDR-1123 …“), stehen unter Läufe & Grills statt bei deinen Spaces. Braucht Hollr 0.68 auf dem Server." },
      { icon: "📱", text: "iPhone: Aufräumen mit allen Reitern – Worktrees, Docker, Caches (auch Mole), Git, Prozesse und Build-Ordner, wie am Desktop." },
    ],
  },
  {
    build: 120,
    version: "0.67.0",
    date: "04.12.2026",
    items: [
      { icon: "🧹", text: "Aufräumen statt Worktrees: Reiter Worktrees, Docker, Caches, Git und Prozesse je Maschine – Docker-Images, Test-Stacks gemergter PRs, Tool-Caches (auch mit Mole), Remote-Branches, GitHub-Actions-Artefakte, Build-Ordner wie node_modules und Prozesse, die Speicher fressen. Alles nur auf deinen Klick und im Hintergrund. Braucht Hollr 0.67 auf dem Server." },
      { icon: "🏰", text: "Läufe & Grills ruhiger: eine Zeile pro Eintrag, Farbe nur wo etwas wartet oder läuft; Sandcastle-Einträge lassen sich nicht mehr verstecken. Im Laufplan steht eine Spur nach ihrem Lauf wieder auf „frei“." },
      { icon: "🎨", text: "Optisch nachgebessert: Update-Hinweis, schmale Fenster, Inbox wenn eine Maschine nicht erreichbar ist." },
    ],
  },
  {
    build: 119,
    version: "0.66.3",
    date: "04.12.2026",
    items: [
      { icon: "🎙️", text: "Diktat: Die Mikrofon-Freigabe wird vor der Aufnahme geprüft – fehlt sie, fragt macOS sofort bzw. die Meldung kommt, bevor du sprichst, nicht erst danach." },
      { icon: "🌿", text: "Worktrees: Ist die Liste älter als git (inzwischen entfernt oder von git vergessen), sagt der Entfernen-Dialog das statt „git kennt diesen Worktree nicht“, und die Liste frischt sich auf." },
      { icon: "🏰", text: "Sandcastle 0.6.1: „Nach dem PR“ sind drei Schalter – Testserver, Testnotiz, Video; Video nimmt Testnotiz und Testserver mit." },
    ],
  },
  {
    build: 118,
    version: "0.66.2",
    date: "04.12.2026",
    items: [
      { icon: "🧹", text: "Seitenleiste aufgeräumt: „Spaces“ steht nicht mehr doppelt oben in der Navigation – die Übersicht aller Spaces gibt es weiter mit ⌘2 und über ⌘K." },
      { icon: "🌿", text: "Worktrees zeigen ihren Branch nur noch, wenn ihr Name ihn nicht schon sagt (TENDR-978-… neben feature/TENDR-978-… fällt weg)." },
    ],
  },
  {
    build: 117,
    version: "0.66.1",
    date: "04.12.2026",
    items: [
      { icon: "🩹", text: "Behoben: Ein fertiger Sandcastle-Lauf öffnete sich in seiner Sitzung im Hauptordner (auf main) statt im Worktree mit dem PR-Branch. Jetzt landest du im Worktree; der Tooltip nennt den Ordner." },
      { icon: "✂️", text: "Lange Lauf-Namen enden an einem ganzen Wort mit „…“, die Liste zeigt den vollen PR-Titel. Braucht Hollr 0.66.1 auf dem Server." },
    ],
  },
  {
    build: 116,
    version: "0.66.0",
    date: "04.12.2026",
    items: [
      { icon: "🌿", text: "Sandcastle: „Auschecken“ an jedem offenen PR im Ticket – Maschine wählen, Hollr legt den Worktree an (mit .env und Installation) oder öffnet den, den es dort schon gibt. Braucht Hollr 0.66 auf dem Server." },
      { icon: "🎫", text: "Tickets aus dem Chat (⌘K, Links, Kontext) öffnen sich rechts als Overlay – der Chat bleibt, wo er war; „Im Board öffnen“ wechselt ins Board." },
    ],
  },
  {
    build: 115,
    version: "0.65.2",
    date: "03.12.2026",
    items: [
      { icon: "🩹", text: "Behoben: Beim Beenden und beim Neustart nach einem Update meldete macOS oft „Hollr Desktop wurde unerwartet beendet“. Das geladene Diktat-Modell wird jetzt vorher freigegeben." },
      { icon: "🧭", text: "Springst du zu einer Sitzung, öffnet sich links der passende Reiter (Spaces, Chats oder Läufe & Grills), der Abschnitt klappt auf und der Eintrag ist markiert." },
    ],
  },
  {
    build: 114,
    version: "0.65.1",
    date: "03.12.2026",
    items: [
      { icon: "💾", text: "Worktrees & Speicher: alle Worktrees eines Rechners – von herdr, Sandcastle, orca, buzz oder von Hand – mit ihrer Größe, dem freien Platz und den Build-Ordnern der Repos. „Aufräumbar“ zeigt, was gemergt und sauber ist; entfernt wird nur auf deinen Klick. Braucht Hollr 0.65.1 auf dem Server." },
      { icon: "🌿", text: "Spaces: der Branch steht dezent hinter Worktrees, hinter Sitzungen in einem anderen Checkout und hinter Spaces, die nicht auf main stehen." },
    ],
  },
  {
    build: 113,
    version: "0.65.0",
    date: "03.12.2026",
    items: [
      { icon: "📥", text: "Inbox und Übersicht sind ein Tab: Braucht dich, Neu fertig, Arbeitet gerade und Ruhig. Der Maschinen-Umschalter kennt „Alle“ und gilt für Inbox, Läufe & Grills, Chats und Spaces." },
      { icon: "🏰", text: "Läufe & Grills: Was auf dich wartet steht oben, darunter Läufe und Grills getrennt, mit Fortschritt und aufgeräumten Titeln." },
      { icon: "✅", text: "Ein beendeter Lauf steht nicht mehr unter „Läuft“, auch wenn seine Sitzung noch beschäftigt ist. Ein abgebrochener Lauf ohne PR steht als „abgebrochen“ unter den erledigten. Braucht Hollr 0.65 auf dem Server." },
    ],
  },
  {
    build: 112,
    version: "0.64.0",
    date: "03.12.2026",
    items: [
      { icon: "📥", text: "Hollr Next: neue Seitenleiste mit Maschinen-Umschalter und die Inbox als Start – Fragen, Freigaben und fertige Arbeit aller Maschinen an einem Ort. Dazu eine neue Übersicht und das neue helle Theme „Hollr Hell“." },
      { icon: "🏰", text: "Sandcastle als eigener Tab neben Spaces und Chats: Läufe, Grills und PRs aller Maschinen in einer Liste, jede mit ihrer Maschine als Pill, geordnet nach Wartet auf dich, Läuft, PR offen und Erledigt." },
      { icon: "🧭", text: "Kontext neben der Sitzung: Eine Sandcastle-Sitzung zeigt rechts Ticket, PR mit fehlgeschlagenen Checks, Testserver, Lauf und Grill-Schritte – mit Sprüngen zu PR, Laufplan und Ticket." },
      { icon: "📄", text: "Dateivorschau: HTML-Dateien erscheinen als Seite (ohne Skripte, umschaltbar auf den Quelltext), PDFs Seite für Seite mit Zoom. PDFs brauchen Hollr 0.64 auf dem Server." },
    ],
  },
  {
    build: 111,
    version: "0.63.1",
    date: "03.12.2026",
    items: [
      { icon: "⬆️", text: "Plugins aktualisieren: Die Plugin-Liste zeigt die Version jedes Plugins; gibt es eine neuere, holt „Aktualisieren“ sie direkt auf den Server. Eine offene Plugin-Seite zeigt das Update auch im Kopf und lädt danach neu." },
    ],
  },
  {
    build: 110,
    version: "0.63.0",
    date: "02.12.2026",
    items: [
      { icon: "🗺️", text: "Sandcastle: der neue Laufplan. Jede Spalte ist eine Spur auf einer Maschine – Spalten nebeneinander bauen gleichzeitig, untereinander nacheinander. Stories ziehst du aus „Bereit“ hinein, sortierst sie um oder ziehst sie auf eine andere Spur; auf einer freien startet sie sofort. Eine Maschine kann mehrere Spuren haben (＋ im Spaltenkopf)." },
      { icon: "🔗", text: "Sandcastle: zwei Stories verbinden baut sie in einem Lauf mit einem PR. „Anhalten“ lässt die laufende Story fertig bauen, „Fortsetzen“ macht weiter. Agent, Modell, Kinder gleichzeitig und Test nach dem PR stellst du je Maschine ein." },
      { icon: "✋", text: "Sandcastle plant nichts mehr von selbst: in einer Spur steht nur, was du hineingezogen hast. Werkbank und Lauf-Leiste sind durch den Laufplan ersetzt." },
    ],
  },
  {
    build: 109,
    version: "0.62.9",
    date: "02.12.2026",
    items: [
      { icon: "🏁", text: "Behoben: Ein fertiger Lauf stand weiter auf „Läuft seit 17 Std.“, solange seine Sitzung noch etwas tat (etwa auf einen anderen PR wartete). Hat der Ablauf „fertig“ gemeldet, ist der Lauf beendet; „Sitzung öffnen“ bleibt, solange die Sitzung offen ist." },
      { icon: "📝", text: "„Zuletzt geschrieben“ zeigt den Text bis zur ersten Tabelle oder zum ersten Codeblock statt roher Markdown-Zeichen." },
    ],
  },
  {
    build: 108,
    version: "0.62.8",
    date: "02.12.2026",
    items: [
      { icon: "🩺", text: "Server › Einrichtung prüft GitHub so, wie Hollr den Rechner erreicht – auf dem Mac über SSH, wo der Schlüsselbund gesperrt ist: kann gh seinen Token lesen, bekommt git Zugangsdaten für github.com, hängt Docker am Schlüsselbund? „Zugänge öffnen“ bzw. „git über gh anmelden“ behebt es mit einem Klick (vorher scheiterte etwa der Grill-Start mit „git fetch: failed to get: -25308“)." },
    ],
  },
  {
    build: 107,
    version: "0.62.7",
    date: "02.12.2026",
    items: [
      { icon: "🧪", text: "Entwicklerversion: Jeder Push auf main baut Hollr für Apple Silicon. Unter Einstellungen › Über sucht und installiert „Entwicklerversion“ diesen Stand – nur auf Klick, nie automatisch; die nächste reguläre Version löst ihn wieder ab." },
      { icon: "🎨", text: "Behoben: In den Einstellungen fehlten die Icons von „Design“ und „Zugänge“." },
    ],
  },
  {
    build: 106,
    version: "0.62.6",
    date: "02.12.2026",
    items: [
      { icon: "🔑", text: "Einstellungen › Zugänge (vorher Integrationen): JIRA und neu GitHub einmal eingeben, Hollr prüft und speichert sie auf allen Rechnern. GitHub landet in gh auf jedem Rechner – auch über SSH lesbar, laufende Sitzungen nutzen einen neuen Token sofort, git push über https klappt mit. Die Seite zeigt pro Rechner, wer angemeldet ist, ob gh den Token nutzt und wann er abläuft." },
      { icon: "🧩", text: "Neue Sitzungen, Läufe und Grills bekommen den JIRA-Zugang als Umgebungsvariablen (JIRA_API_TOKEN, JIRA_API_KEY, JIRA_EMAIL, JIRA_SITE, JIRA_URL) – Skills und Werkzeuge finden ihn ohne ~/.zshrc." },
    ],
  },
  {
    build: 105,
    version: "0.62.5",
    date: "02.12.2026",
    items: [
      { icon: "🏰", text: "„Sandcastle & Grills“ aufgeräumt: ein Eintrag pro Lauf (Sitzung und Worktree zusammen), sortiert nach Stand – „Läuft“, „PR offen“, „Erledigt“ und zugeklappt „Ältere Sitzungen“. Worktree-Space und PR sind per Rechtsklick erreichbar." },
      { icon: "🧹", text: "Gemergte Läufe räumen sich selbst auf: einen Tag nach dem Merge entfernt Hollr den Worktree samt lokalem Branch und schließt die Lauf-Sitzung – nur wenn nichts Ungespeichertes und nichts über den PR hinaus darin liegt." },
      { icon: "⇄", text: "Läufe mit einem Ticket heißen nach dem Titel ihres PRs, z. B. „PR 3717 · TENDR-1111 Stopps als erster Abschnitt“." },
    ],
  },
  {
    build: 104,
    version: "0.62.4",
    date: "02.12.2026",
    items: [
      { icon: "🔥", text: "Sandcastle-Board: Ein Ticket lässt sich in jedem JIRA-Zustand grillen oder auto-grillen – der Abschnitt „Grillen“ mit Rechner und Advisor steht in der Ticket-Ansicht, sobald es ein offenes Grill-Issue und noch keine Story gibt. Der Link „Grillen“, der ungefragt auf dem ersten Rechner startete, ist weg." },
    ],
  },
  {
    build: 103,
    version: "0.62.3",
    date: "02.12.2026",
    items: [
      { icon: "⏳", text: "Space beenden, Worktree entfernen oder löschen läuft im Hintergrund: Der Dialog schließt sofort, ein Rädchen am Space zeigt, dass Hollr noch arbeitet – du kannst gleich weitermachen." },
      { icon: "🔥", text: "Fertige Grills räumen sich selbst auf: Ihr Space schließt sich ein paar Minuten nach dem Ende von selbst (nur der Space, keine Dateien)." },
      { icon: "🏰", text: "„Sandcastle & Grills“ sammelt auch die Worktrees der Sandcastle-Läufe (TENDR-…, queue-…, batch-…) und Grills, die Hollr vorher übersah." },
      { icon: "⇄", text: "Sandcastle-Läufe heißen nach ihren Tickets und ihrem Pull Request, z. B. „Sandcastle tendr · PR 3772 · TENDR-1128 TENDR-1110“; Rechtsklick oder das PR-Symbol öffnet den PR auf GitHub. Selbst vergebene Namen bleiben." },
      { icon: "🔑", text: "Werkzeuge: Liegt der gh-Token im macOS-Schlüsselbund, sagt Hollr das jetzt – samt dem einen Befehl, der es behebt – statt „nicht angemeldet“." },
    ],
  },
  {
    build: 102,
    version: "0.62.2",
    date: "02.12.2026",
    items: [
      { icon: "⬇", text: "Updates kommen jetzt auch an, während Hollr im Hintergrund oder versteckt ist – vorher suchte die App nur, solange ihr Fenster zu sehen war." },
    ],
  },
  {
    build: 101,
    version: "0.62.1",
    date: "02.12.2026",
    items: [
      { icon: "🛡", text: "Sicherer: Hollr löscht keine Ordner mehr – „Ordner löschen …“ ist weg, ein Space lässt sich nur noch beenden. Worktrees lassen sich weiter entfernen." },
    ],
  },
  {
    build: 100,
    version: "0.62.0",
    date: "02.12.2026",
    items: [
      { icon: "⬇", text: "Hollr aktualisiert sich selbst: beim Start und jede Stunde sucht die App nach einer neuen Version, lädt und installiert sie im Hintergrund – „Neu starten“ in der Seitenleiste wechselt sofort, sonst gilt sie ab dem nächsten Start. Einstellungen › Über: automatisch an/aus, jetzt suchen." },
    ],
  },
  {
    build: 99,
    version: "0.61.11",
    date: "02.12.2026",
    items: [
      { icon: "✏️", text: "Maschinen umbenennen: Rechtsklick auf den Server oben in der Seitenleiste oder unter Einstellungen › Server – der neue Name gilt auf allen deinen Geräten." },
      { icon: "📋", text: "Bilder aus der Zwischenablage einfügen geht jetzt auch im Terminal: Hollr lädt sie auf den Server und tippt den Pfad ein (omp kann die Zwischenablage dieses Macs nicht lesen)." },
    ],
  },
  {
    build: 98,
    version: "0.61.10",
    date: "01.12.2026",
    items: [
      { icon: "🎧", text: "Live-Gespräch mit Bluetooth-Kopfhörern: Das Mikrofon hört jetzt auch durchgehend zu – vorher startete es neu, sobald der Kopfhörer auf Telefonie umschaltete, und blieb stumm." },
    ],
  },
  {
    build: 97,
    version: "0.61.9",
    date: "01.12.2026",
    items: [
      { icon: "🎧", text: "Live-Gespräch mit Bluetooth-Kopfhörern: Das Mikrofon startet wieder (vorher „avfaudio error -10875“)." },
    ],
  },
  {
    build: 95,
    version: "0.61.7",
    date: "01.12.2026",
    items: [
      { icon: "↕", text: "Seitenleiste: Ein Worktree, dessen Projekt versteckt ist, lässt sich wieder an jede Stelle der Liste ziehen." },
    ],
  },
  {
    build: 94,
    version: "0.61.6",
    date: "01.12.2026",
    items: [
      { icon: "＋", text: "Seitenleiste: „Neuer Space“ steht jetzt unten fest über „Sandcastle & Grills“ und „Versteckt“." },
    ],
  },
  {
    build: 93,
    version: "0.61.5",
    date: "01.12.2026",
    items: [
      { icon: "🏰", text: "Seitenleiste: „Sandcastle & Grills“ steht jetzt unten direkt über „Versteckt“, beide gleich gestaltet." },
    ],
  },
  {
    build: 92,
    version: "0.61.4",
    date: "01.12.2026",
    items: [
      { icon: "🏰", text: "Sandcastle: Das Board bleibt nicht mehr bei „Tickets laden …“ stehen, wenn auf dem Rechner ein Ordner wie Dokumente oder ein Cloud-Laufwerk nicht antwortet – die Projektsuche überspringt ihn und ist nach höchstens 20 Sekunden fertig." },
    ],
  },
  {
    build: 91,
    version: "0.61.3",
    date: "01.12.2026",
    items: [
      { icon: "🎙", text: "Live-Gespräch: Hollr redet nicht mehr mit sich selbst – „okay“, „danke“, Satzfetzen und das eigene Echo bleiben unbeantwortet, ein einzelnes Wort unterbricht nicht mehr. Kein falsches „Das hat nicht geklappt“ mehr, wenn der Auftrag doch bei omp ankam." },
    ],
  },
  {
    build: 90,
    version: "0.61.2",
    date: "30.11.2026",
    items: [
      { icon: "🎙", text: "Live-Gespräch näher an /live: Hollr spricht als ein Assistent in der Ich-Form, omp weiß, dass seine Antwort vorgelesen wird, und antwortet kurz und gesprochen; Zwischenstände bleiben still." },
    ],
  },
  {
    build: 89,
    version: "0.61.1",
    date: "30.11.2026",
    items: [
      { icon: "🎙", text: "Live-Gespräch wie /live: Fragen und Aufträge gehen an omp, sein Ergebnis wird kurz zusammengefasst vorgelesen. Die Phonon-Stimme lädt sich beim ersten Gespräch von selbst." },
    ],
  },
  {
    build: 88,
    version: "0.61.0",
    date: "30.11.2026",
    items: [
      { icon: "🎙", text: "Live als Gespräch: Hollr hört zu, erkennt, wann du fertig bist, antwortet sofort („Moment, ich schau mal nach“), meldet Zwischenstände, liest Rückfragen und Ergebnisse vor und verstummt, wenn du dazwischensprichst. Erkennen und Sprechen laufen auf dem Rechner, das Verstehen auf deinem Server (Claude Haiku über omp). Braucht Hollr 0.61 auf dem Server, sonst startet /live wie bisher." },
    ],
  },
  {
    build: 87,
    version: "0.60.2",
    date: "30.11.2026",
    items: [
      { icon: ">_", text: "Helles Terminal: zu blasser Text (hellgrün, graue Pfade, die Eingabe) wird dunkler gezeichnet und ist lesbar." },
    ],
  },
  {
    build: 86,
    version: "0.60.1",
    date: "30.11.2026",
    items: [
      { icon: ">_", text: "Das Terminal folgt dem Design der App – hell mit hellem Design, und es wechselt mit, wenn sich das Design ändert. Eigene Farben der Programme (omp) bleiben, wie sie sind." },
    ],
  },
  {
    build: 85,
    version: "0.60.0",
    date: "30.11.2026",
    items: [
      { icon: "💬", text: "Chats wie bei ChatGPT: oben in der Seitenleiste zwischen „Spaces“ und „Chats“ umschalten – eine Liste der Chats aller Server mit „Neuer Chat“, Suche, „Angepinnt“ und Heute / Gestern / Letzte 7 Tage / Älter; Anpinnen und Umbenennen per Rechtsklick, gleich auf iPhone und Mac. Braucht Hollr 0.60 auf dem Server." },
    ],
  },
  {
    build: 84,
    version: "0.59.0",
    date: "30.11.2026",
    items: [
      { icon: "💬", text: "Chats ohne Projekt: eigener Abschnitt „Chats“ in der Seitenleiste – „+“ startet einen omp-Chat in ~/chats auf dem Server, frühere Chats stehen darunter und lassen sich mit einem Klick fortsetzen." },
    ],
  },
  {
    build: 83,
    version: "0.58.3",
    date: "25.11.2026",
    items: [
      { icon: "🧪", text: "Sandcastle „Neuer Lauf“: Testserver-Optionen sind gesperrt (mit Grund), wenn das Projekt keine workr-Deploy-Skripte hat; fehlende Commit-Haken stehen vorab im Dialog – der Agent fragt danach nicht mehr." },
    ],
  },
  {
    build: 82,
    version: "0.58.2",
    date: "25.11.2026",
    items: [
      { icon: "🐚", text: "Behoben: Lauf- und Grill-Start scheiterte mit „pane is not an available shell“, wenn die neue Shell beim Start etwas länger brauchte – Hollr wartet jetzt bis zu ~25 s auf sie." },
    ],
  },
  {
    build: 81,
    version: "0.58.1",
    date: "25.11.2026",
    items: [
      { icon: "🧮", text: "Sandcastle: Ansicht „Versionen“ – welches Projekt auf welchem Rechner mit welcher lul-workr-Version läuft, ob der Bereich passt oder die Schleife noch abgezweigt ist; Aktualisieren je Rechner." },
      { icon: "🧭", text: "Sandcastle: Jedes eingereihte Ticket gehört genau einem Rechner – Läufe auf Mac und workr ziehen nie dieselben Tickets." },
    ],
  },
  {
    build: 80,
    version: "0.58.0",
    date: "25.11.2026",
    items: [
      { icon: "🧰", text: "Werkzeuge: neues Werkzeug „lul-workr“ – Skills und Sandcastle als ein versioniertes Paket je Rechner; Installieren und Aktualisieren per Knopf, jeder Skill liegt danach genau einmal vor." },
    ],
  },
  {
    build: 79,
    version: "0.57.8",
    date: "25.11.2026",
    items: [
      { icon: "🔑", text: "Sandcastle einrichten: geklont wird so, wie der Rechner GitHub erreicht (SSH, wenn seine Projekte SSH nutzen) – sonst scheiterte später jedes Holen am Passwort." },
    ],
  },
  {
    build: 78,
    version: "0.57.7",
    date: "25.11.2026",
    items: [
      { icon: "🖥️", text: "Sandcastle: „Maschine wechseln“ im Lauf-Panel – die Warteschlange zieht auf einen anderen Rechner um; fehlt dort das Projekt, richtet das Board es ein (klonen, lokale Dateien nach Bestätigung kopieren, Abhängigkeiten, Prüfliste)." },
    ],
  },
  {
    build: 77,
    version: "0.57.6",
    date: "25.11.2026",
    items: [
      { icon: "🔥", text: "Sandcastle: Der Grill-Stand stimmt – fertig gegrillt, sobald Story und Kinder auf GitHub stehen; laufende Grills zeigen ihren Schritt aus dem Ablauf-Log, sonst „Stand unbekannt“ statt geratener Zahlen." },
      { icon: "🔒", text: "Sandcastle: Issues, die auf etwas anderes als ein Issue warten (etwa ein Release), gelten als blockiert und werden nicht mehr in Läufe genommen." },
    ],
  },
  {
    build: 76,
    version: "0.57.5",
    date: "24.11.2026",
    items: [
      { icon: "🏰", text: "Sandcastle: Lauf-Panel und Lauf-Leiste zeigen den Lauf je Kind-Issue – Runde mit Planer, Kinder bauen und Merge, „3/9 gemergt“ je Story und jedes Kind mit seinem Stand." },
      { icon: "🔨", text: "Sandcastle: sichtbar, was gerade läuft – „Implementer an #3605 · Code-Review an #3604“, mit „seit …“ an den laufenden Kindern." },
      { icon: "📱", text: "Sandcastle auf dem iPhone: Lauf-Leiste als Blatt mit wischbaren Story-Chips, Lauf-Panel im Vollbild." },
    ],
  },
  {
    build: 75,
    version: "0.57.4",
    date: "24.11.2026",
    items: [
      { icon: "🔎", text: "Suche (⌘K) merkt sich die letzte Eingabe – markiert, sodass Tippen eine neue beginnt; × im Feld löscht sie." },
    ],
  },
  {
    build: 74,
    version: "0.57.3",
    date: "24.11.2026",
    items: [
      { icon: "🏰", text: "Spaces: was Hollr für Sandcastle-Läufe und Grills öffnet, steht in einer eigenen Gruppe „Sandcastle & Grills“." },
      { icon: "⬇️", text: "Grillen holt vorher den neuesten Stand in den Hauptordner (nur Vorspulen, eigene Änderungen bleiben); klappt das nicht, sagt das Board warum." },
      { icon: "ℹ️", text: "Spaces: *4 ↑1 ↓29 erklärt sich beim Darüberfahren – geänderte Dateien, nicht gepushte Commits, Commits hinter dem Server." },
    ],
  },
  {
    build: 73,
    version: "0.57.2",
    date: "24.11.2026",
    items: [
      { icon: "🧩", text: "Plugins bleiben offen: Wer vom Sandcastle-Board in einen Chat wechselt und zurück, findet es genau so wieder – Filter, geöffnetes Ticket, Scrollstand." },
    ],
  },
  {
    build: 72,
    version: "0.57.1",
    date: "24.11.2026",
    items: [
      { icon: "🔧", text: "Sandcastle: Läufe ohne Ablauf-Log zeigen keinen geratenen Schritt mehr (bisher hing er auf „Vorprüfung“), sondern was der Agent zuletzt geschrieben hat und gerade tut." },
    ],
  },
  {
    build: 71,
    version: "0.57.0",
    date: "24.11.2026",
    items: [
      { icon: "🏰", text: "Sandcastle: neue Läufe-Ansicht – je Rechner ein klarer Status, rechts „Was passiert gerade“ als Zeitleiste von Start bis Bericht, deutlicher Hinweis, wenn der Lauf auf deine Antwort wartet." },
      { icon: "⚙️", text: "Sandcastle: „Neuer Lauf“ stellt alles ein – Agent und Modell, Parallelität, Ziel-Branch, Batch oder einzeln, Testserver und Testanweisung – mit Vorschau des genauen Befehls; der Agent fragt danach nichts mehr." },
      { icon: "➕", text: "Sandcastle: Tickets direkt aus ihrer Seitenleiste in einen Lauf einreihen, nach vorne holen oder herausnehmen." },
      { icon: "📈", text: "Sandcastle: echter Fortschritt aus dem Ablauf-Log von skippr – welche Rolle gerade an welchem Ticket arbeitet." },
    ],
  },
  {
    build: 70,
    version: "0.56.2",
    date: "24.11.2026",
    items: [
      { icon: "✓", text: "Behoben: Ein Ticket aus der Suche oder einem Link öffnet sich im Board auch ein zweites Mal, nachdem du es geschlossen hast." },
      { icon: "▷", text: "Sandcastle: Läufe starten auch in Projekten, deren Schleife die Warteschlange noch nicht kennt – mit den eingereihten Tickets als feste Liste; „▷ Lauf starten“ direkt in der Rechnerzeile der Lauf-Leiste." },
    ],
  },
  {
    build: 69,
    version: "0.56.1",
    date: "24.11.2026",
    items: [
      { icon: "⌨️", text: "Hollrs Tastenkürzel (⌘K, ⌘1, ⌘N, ⌘, …) funktionieren auch, während ein Plugin wie das Sandcastle-Board den Fokus hat." },
    ],
  },
  {
    build: 68,
    version: "0.56.0",
    date: "24.11.2026",
    items: [
      { icon: "🔎", text: "Suche (⌘K) findet Tickets: JIRA-Schlüssel, #Issue-Nummern oder Wörter aus dem Titel – ↩ öffnet das Ticket im Sandcastle-Board." },
      { icon: "↔", text: "Übersicht: „Läuft gerade“ links und startet mit „Arbeitet“, „Braucht dich“ rechts." },
    ],
  },
  {
    build: 67,
    version: "0.55.0",
    date: "24.11.2026",
    items: [
      { icon: "🔗", text: "Tickets (z. B. TENDR-1037) und Issues/PRs (#3575) in Chat und Terminal sind klickbar – öffnet das Sandcastle-Board direkt auf dem Ticket, ohne Board die GitHub- bzw. JIRA-Seite." },
    ],
  },
  {
    build: 66,
    version: "0.54.0",
    date: "24.11.2026",
    items: [
      { icon: "🕒", text: "Übersicht: „Zuletzt“ statt „Alle“ – alle Agenten in einer Liste, wer zuletzt etwas gemeldet hat, steht oben; arbeitende zeigen, seit wann sie arbeiten." },
    ],
  },
  {
    build: 65,
    version: "0.53.2",
    date: "24.11.2026",
    items: [
      { icon: "✓", text: "Behoben: Auch omp-Sitzungen, die schon vor der herdr-Anbindung liefen, zeigen jetzt, dass sie arbeiten – Hollr liest es aus ihrem Fenstertitel." },
    ],
  },
  {
    build: 64,
    version: "0.53.1",
    date: "24.11.2026",
    items: [
      { icon: "✓", text: "Behoben: Sitzungen auf Servern standen immer auf „bereit“, auch während sie arbeiteten – Hollr richtet beim Aktualisieren jetzt die herdr-Anbindung für omp, Claude Code und Codex ein." },
    ],
  },
  {
    build: 63,
    version: "0.53.0",
    date: "24.11.2026",
    items: [
      { icon: "🏰", text: "Sandcastle: Läufe als Leiste unter dem Ticket-Board – je Rechner die Tickets in Lauf-Reihenfolge, Karten hineinziehen, umsortieren, „Neuer Lauf“ mit Rechner, Ziel-Branch und Tickets, „Lauf stoppen“." },
    ],
  },
  {
    build: 62,
    version: "0.52.3",
    date: "24.11.2026",
    items: [
      { icon: "✓", text: "Behoben: Ältere Grills zeigten „Schritt 1/7“, obwohl sie fast fertig waren – Schritte, die die Statusdatei nicht nennt, zählen als erledigt, wenn ein späterer erledigt ist." },
    ],
  },
  {
    build: 60,
    version: "0.52.1",
    date: "23.11.2026",
    items: [
      { icon: "↻", text: "Plugins verbinden sich selbst neu, wenn ihr Dienst auf dem Rechner neu gestartet wurde – kein „Load failed“ mehr, kein Wiederöffnen nötig." },
    ],
  },
  {
    build: 59,
    version: "0.52.0",
    date: "23.11.2026",
    items: [
      { icon: "🔑", text: "Einstellungen › Integrationen: JIRA-Zugang einmal eintragen – Hollr prüft ihn und hinterlegt ihn auf allen gekoppelten Rechnern (nur dort, nie in der App)." },
    ],
  },
  {
    build: 58,
    version: "0.51.0",
    date: "23.11.2026",
    items: [
      { icon: "🔥", text: "Sandcastle-Board: Tickets grillen oder auto-grillen – auf dem Rechner deiner Wahl. Jeder Grill ist eine normale Sitzung in Hollr; das Board zeigt Fortschritt und „wartet auf dich“, auch für von Hand gestartete Grills." },
      { icon: "↗", text: "Chat-Menü › „Im Board zeigen“ bei Grill-Sitzungen springt zur Karte im Sandcastle-Board." },
      { icon: "📌", text: "Plugins anpinnen: angepinnte Plugins stehen direkt oben in der Seitenleiste." },
      { icon: "✓", text: "Behoben: Das Sandcastle-Board zeigte neue Labels nicht – über die Hollr-Verbindung gestartet, fehlte dem Plugin die GitHub-Anmeldung. „Neu laden“ holt jetzt alles neu." },
    ],
  },
  {
    build: 57,
    version: "0.50.2",
    date: "23.11.2026",
    items: [
      { icon: "▤", text: "„Plugins“ in der Seitenleiste öffnet direkt das zuletzt genutzte Plugin; der Pfeil zurück führt zur Übersicht." },
    ],
  },
  {
    build: 56,
    version: "0.50.1",
    date: "23.11.2026",
    items: [
      { icon: "◐", text: "Plugins übernehmen das Farbschema von Hollr samt Hell/Dunkel – auch beim Umschalten, während das Plugin offen ist." },
    ],
  },
  {
    build: 55,
    version: "0.50.0",
    date: "23.11.2026",
    items: [
      { icon: "▤", text: "Sandcastle-Plugin 2: Schnellfilter (/ – l:label @person s:story #nr), „JIRA-Link“ für das Team, Warteschlange je Rechner, Fortschritt und Einstellungen jedes Laufs, Deploy/Video/Branch an den Karten." },
      { icon: "≡", text: "Neue Ansicht „Läufe“: welche Sandcastle-Läufe auf welchem Rechner laufen – auch von Hand gestartete –, mit den Logs jedes Tickets live." },
    ],
  },
  {
    build: 54,
    version: "0.49.2",
    date: "23.11.2026",
    items: [
      { icon: "✓", text: "Behoben: „Keine Verbindung“ obwohl das Terminal lief – bei vielen offenen Chats und Terminals nahm der Server keine weitere Sitzung an. Hollr öffnet dann eine zweite Verbindung." },
    ],
  },
  {
    build: 53,
    version: "0.49.0",
    date: "22.11.2026",
    items: [
      { icon: "⇄", text: "Dieselben Rechner auf allen Geräten: wird ein Rechner auf dem iPhone oder einem anderen Mac gekoppelt, koppelt sich Hollr hier selbst damit; Entfernen gilt für alle Geräte." },
      { icon: "✎", text: "Prompt-Bausteine und das Diktat-Vokabular sind auf allen Geräten gleich." },
      { icon: "✓", text: "Behoben: Spaces ziehen nahm versteckte Spaces aus der gemerkten Reihenfolge." },
    ],
  },
  {
    build: 52,
    version: "0.48.1",
    date: "22.11.2026",
    items: [
      { icon: "☾", text: "Hollr in der Menüleiste: „Zugeklappt wach bleiben“ hält das MacBook auch auf Akku mit geschlossenem Deckel wach – vom iPhone erreichbar. Einmal Admin-Passwort; unter 20 % Akku und beim Beenden von Hollr darf es wieder schlafen." },
    ],
  },
  {
    build: 51,
    version: "0.48.0",
    date: "22.11.2026",
    items: [
      { icon: "⇄", text: "„Braucht dich“, gesehene Ergebnisse, „Als ungelesen markieren“, „Meine Sitzungen“ und die Reihenfolge von Spaces, Worktrees und Tabs merkt sich jetzt der Server – Mac und iPhone zeigen dasselbe." },
    ],
  },
  {
    build: 50,
    version: "0.47.0",
    date: "22.11.2026",
    items: [
      { icon: "◌", text: "Versteckte Spaces: unten in der Seitenleiste unter „Versteckt“ aufklappen, ohne sie zurückzuholen. Per Ziehen oder Klick zurückholen oder beenden; ein Space, den du auf „Versteckt“ ziehst, verschwindet aus der Liste." },
      { icon: "⇄", text: "Was versteckt ist, merkt sich jetzt der Server – Mac und iPhone zeigen immer dieselben Spaces." },
    ],
  },
  {
    build: 49,
    version: "0.46.2",
    date: "21.11.2026",
    items: [
      { icon: "💬", text: "Der Chat bleibt nicht mehr stehen, während das Terminal weiterläuft, und „Arbeitet …“ verschwindet, wenn der Agent wirklich fertig ist (auch nach einem Absturz)." },
      { icon: "▥", text: "Terminal: die Übersichtsleiste hängt nicht mehr und kostet weniger Verbindung, Sprung zu Notizen trifft die richtige Stelle, Kopieren über den Rand klappt auch mit Emoji." },
      { icon: "✓", text: "Behoben: graue „Wird gesendet“-Blasen, die nie verschwanden, Chat oben statt unten nach dem Terminal, „↓ Neu“ ohne Neues, eingefrorene Ansichten nach dem Ruhezustand." },
    ],
  },
  {
    build: 48,
    version: "0.46.1",
    date: "21.11.2026",
    items: [
      { icon: "✓", text: "Sitzungen, deren Verlauf ein abgeschnittenes Emoji enthält, laden im Chat wieder – auf dem iPhone blieb der Chat dann leer." },
    ],
  },
  {
    build: 47,
    version: "0.46.0",
    date: "21.11.2026",
    items: [
      { icon: "＋", text: "Neue Sitzung öffnet sofort ein Terminal im aktuellen Space; omp, Claude Code & Co. startest du dort selbst. Der neue Tab wird auch in herdr aktiv." },
      { icon: "⏹", text: "Space-Menü aufgeräumt: „Space beenden“ beendet Tabs und Agenten (Dateien und Branch bleiben), „Ausblenden“ nur aus der Liste, „Worktree löschen …“ auf Wunsch samt Branch. Spaces lassen sich per Ziehen sortieren." },
      { icon: "◆", text: "Notizen als Sprungmarken: Text markieren, „Notiz erstellen“ – die Stelle leuchtet in der Übersichtsleiste von Chat und Terminal, ein Klick springt hin." },
      { icon: "▥", text: "Das Terminal hat eine echte Übersicht: der Verlauf in Miniatur mit seinen Farben, klicken oder ziehen zum Scrollen. Der Umschalter „Session / Eigene Shell“ ist weg." },
      { icon: "💬", text: "Nachfragen ohne Markierung, mit oder ohne Kontext des Hauptchats (spart Tokens), „/“ schlägt Skills vor. Die Liste lässt sich einklappen, Nachfragen umbenennen und schließen (gibt Speicher frei)." },
      { icon: "⚙", text: "Hintergrund-Jobs anklicken: Befehl, Laufzeit und – wenn fertig – die Ausgabe." },
      { icon: "●", text: "Spaces und Tabs lassen sich als ungelesen markieren (blauer Punkt)." },
      { icon: "↗", text: "„Braucht dich“-Karten ohne Knöpfe: ein Klick auf die Karte öffnet die Sitzung. omp-Artefakte (local://…) öffnen sich in der Vorschau." },
      { icon: "Aa", text: "Chat in Terminal-Farben (fett, Code, Tabellenköpfe). Die Prompt-Bausteine über dem Eingabefeld sind aus – in Einstellungen › Allgemein wieder einschaltbar." },
      { icon: "✓", text: "Behoben: Schließen-Dialog hing, Zahlen der Änderungen im Schließen-Dialog und Git-Panel, verwaiste Worktrees samt Branch löschen, Rückfragen erscheinen wieder (statt stumm „Nein“)." },
    ],
  },
  {
    build: 46,
    version: "0.45.0",
    date: "10.11.2026",
    items: [
      { icon: "▤", text: "Neu: Plugins. Ein Server-Plugin bringt seine eigene Oberfläche mit, Hollr zeigt sie in der Seitenleiste unter „Plugins“. Auf dem Server einschalten mit: hollr plugin link <ordner>" },
      { icon: "⛱", text: "Erstes Plugin „Sandcastle“: Issue-Board eines lul-workr-Projekts mit Warteschlange zum Ziehen und einer Ansicht für Sandcastle-Läufe." },
    ],
  },
  {
    build: 45,
    version: "0.44.13",
    date: "10.11.2026",
    items: [
      { icon: "⑂", text: "Neuer Worktree: eingefügte Leerzeichen fallen weg. Während er angelegt wird, zeigt das Feld „wird angelegt“ und nimmt keinen zweiten an." },
      { icon: "●", text: "Der blaue Punkt an einem Space bleibt weg, nachdem du ihn angesehen hast – auch nach einem Neustart. Ein neues Ergebnis bringt ihn zurück." },
    ],
  },
  {
    build: 44,
    version: "0.44.12",
    date: "10.11.2026",
    items: [
      { icon: "↕", text: "Worktrees in der Seitenleiste lassen sich per Ziehen umsortieren. Die Reihenfolge bleibt auf diesem Mac." },
    ],
  },
  {
    build: 43,
    version: "0.44.11",
    date: "10.11.2026",
    items: [
      { icon: "▢", text: "Doppelklick auf einen Space öffnet den Space selbst. Ein Klick bleibt beim zuletzt offenen Tab." },
    ],
  },
  {
    build: 42,
    version: "0.44.10",
    date: "10.11.2026",
    items: [
      { icon: "✕", text: "Vorlesen-Leiste an der Markierung: ✕ oder ein Klick daneben blendet sie aus. Dieselbe Markierung holt sie nicht zurück." },
    ],
  },
  {
    build: 41,
    version: "0.44.9",
    date: "10.11.2026",
    items: [
      { icon: "▾", text: "„Worktrees einklappen“ zeigt einen Pfeil statt des abgeschnittenen Icon-Namens" },
    ],
  },
  {
    build: 40,
    version: "0.44.8",
    date: "10.11.2026",
    items: [
      { icon: "●", text: "Der blaue Punkt (fertig) verschwindet, sobald du das Fenster offen hattest. Ein neues Ergebnis danach setzt ihn wieder." },
    ],
  },
  {
    build: 39,
    version: "0.44.7",
    date: "10.11.2026",
    items: [
      { icon: "✕", text: "Space aus der Liste nehmen oder schließen blendet auch seine offene Session aus. Die Session selbst läuft weiter, wenn du sie nur aus der Liste nimmst." },
    ],
  },
  {
    build: 38,
    version: "0.44.6",
    date: "10.11.2026",
    items: [
      { icon: "⑂", text: "Rechtsklick wie in herdr: Umbenennen, Gruppe schließen, Worktree öffnen (alle Checkouts, Tippen filtert) und Worktrees einklappen" },
    ],
  },
  {
    build: 37,
    version: "0.44.5",
    date: "10.11.2026",
    items: [
      { icon: "✕", text: "Übersicht: ✕ blendet die Meldung aus. Die Sitzung läuft weiter. Beenden geht nur noch über das Menü der Karte." },
    ],
  },
  {
    build: 36,
    version: "0.44.4",
    date: "10.11.2026",
    items: [
      { icon: "＋", text: "Neuer Space unten in der Seitenleiste: öffnet ein Terminal, die Beschriftung folgt dem Ordner, sobald du das Projekt wechselst" },
    ],
  },
  {
    build: 35,
    version: "0.44.3",
    date: "10.11.2026",
    items: [
      { icon: "☰", text: "Rechtsklick auf einen Space zeigt nur noch die Aktionen – die Sitzungsliste ist weg, die Tabs bleiben in der Leiste" },
    ],
  },
  {
    build: 34,
    version: "0.44.2",
    date: "10.11.2026",
    items: [
      { icon: "⑂", text: "Neuer Worktree direkt im Rechtsklick eines Space: Branch-Name, Enter – der Worktree entsteht und omp startet darin" },
    ],
  },
  {
    build: 33,
    version: "0.44.1",
    date: "07.11.2026",
    items: [
      { icon: "▢", text: "Jeder Space merkt sich seinen Tab: Zurück aus einem anderen Space landest du wieder auf dem Tab, den du dort zuletzt offen hattest – auch nach einem Neustart" },
    ],
  },
  {
    build: 32,
    version: "0.44.0",
    date: "06.11.2026",
    items: [
      { icon: "⑂", text: "Git-Stand sofort aktuell: pull, fetch, commit oder checkout – auch in einem normalen Terminal oder außerhalb von Hollr – zeigen ↑/↓ und Änderungen nach wenigen Sekunden" },
      { icon: "✕", text: "Letzte Sitzung eines Space lässt sich schließen – der Space bleibt mit einem leeren Terminal; scheitert das Schließen, siehst du warum" },
      { icon: "▢", text: "Space schließen mit Worktrees: der Dialog zeigt, welche Worktree-Spaces mit schließen; Spaces mit gelöschtem Ordner sind markiert und lassen sich schließen" },
      { icon: "↗", text: "Terminal-Links öffnen genau die angezeigte Adresse: lange umgebrochene URLs vollständig, localhost auf diesem Mac unverändert, bei entfernten Servern zeigt der Dialog die Tunnel-Adresse; Emoji verschieben die Zeile nicht mehr" },
    ],
  },
  {
    build: 31,
    version: "0.43.0",
    date: "06.11.2026",
    items: [
      { icon: "✦", text: "Neue Sitzung: statt endloser Platzhalter ein Startbild mit Agent und Version, Modell, Kontext, Ordner, Branch, MCP-Status, Update-Hinweis und ersten Schritten – vorher hing der Chat, bis das erste Wort fiel" },
      { icon: "⑂", text: "Git-Verlauf zeigt auch Remote-Branches (abschaltbar), lange Branch-Namen werden gekürzt" },
      { icon: "▥", text: "Seitenbereich, Git-Tab und Chat/Terminal bleiben, wie du sie zuletzt hattest, auch beim Wechsel von Space oder Worktree" },
    ],
  },
  {
    build: 30,
    version: "0.42.0",
    date: "06.11.2026",
    items: [
      { icon: "📱", text: "iPhone-App im neuen Design: Übersicht mit „Braucht dich“ und „Läuft gerade“ (Alle / Arbeitet / Neu), „neues Ergebnis“ in Blau, flache Werkzeugschritte, Modell und Kontext im Eingabefeld, Linien-Icons, helles Thema „Hollr Hell“" },
      { icon: "▢", text: "Dialoge, Menüs, App-Sperre, Dateivorschau und Vorlese-Leiste im neuen Overlay-Stil; „Nachfragen“ (⌘⇧K) zu markiertem Text" },
    ],
  },
  {
    build: 29,
    version: "0.41.0",
    date: "05.11.2026",
    items: [
      { icon: "⑂", text: "Neuer Chat mit Kontext (⌘⇧L, ⋯, ⌘K): ein leerer Chat im Tab neben der Session, der ihren Verlauf im Hintergrund kennt – ein normaler Chat ohne Sonderfenster; ⋯ › Zurücksetzen und Ergebnis in den Hauptchat" },
      { icon: "✎", text: "Linien-Icons überall statt Emoji-Zeichen" },
    ],
  },
  {
    build: 28,
    version: "0.40.0",
    date: "05.11.2026",
    items: [
      { icon: "🧭", text: "Ruhigere Oberfläche: Server-Wechsel in der Seitenleiste, ⌘K sucht Sessions, Spaces und Befehle (Eingabe fokussieren jetzt ⌘J); keine Kopfzeile mehr – die Werkzeuge sitzen in der Tab-Leiste, Modell und Kontext im Eingabefeld, eine offene Frage hängt über dem Eingabefeld" },
      { icon: "🔵", text: "Status: „neues Ergebnis“ in Blau statt „fertig“, die Übersicht zeigt „Läuft gerade“ mit Filter Alle / Arbeitet / Neu; Linien-Icons und besser lesbarer gedimmter Text" },
    ],
  },
  {
    build: 27,
    version: "0.39.0",
    date: "05.11.2026",
    items: [
      { icon: "🎙", text: "Nebengespräch im eigenen Fenster: Chat, Terminal, Live und alles andere – bezogen auf die Haupt-Session, ohne sie zu stören; „↺ Zurücksetzen“ startet es neu vom aktuellen Stand, das Ergebnis geht als Entwurf in den Hauptchat" },
      { icon: "🔈", text: "Live auf demselben Mac wie der Server hört und spricht wieder – die App hängte sich an die BlackHole-Geräte des Servers" },
      { icon: "⌕", text: "Im Chat suchen (⌘F): alle Treffer markiert, ↑/↓ bzw. ⌘G, auch in zugeklappten Karten; rechts eine Übersicht des Chats mit den Fundstellen – klicken oder ziehen zum Scrollen (⋯ › Übersicht)" },
    ],
  },
  {
    build: 26,
    version: "0.38.0",
    date: "05.11.2026",
    items: [
      { icon: "📂", text: "Pfade öffnen: Dateipfade im Chat (Klick) und im Terminal (⌘-Klick) öffnen eine Vorschau – Bilder mit Zoom, Code an der richtigen Zeile, Ordner zum Durchklicken; mit „Pfad kopieren“ und „Im Git-Panel öffnen“" },
    ],
  },
  {
    build: 25,
    version: "0.37.0",
    date: "04.11.2026",
    items: [
      { icon: "🎙", text: "Nebengespräch: neben einer Session über sie reden (Live mit omp, ⌘⇧L), ohne sie zu stören – eine schreibgeschützte Abzweigung im Seitenbereich, das Ergebnis auf Wunsch als Entwurf zurück in den Hauptchat" },
      { icon: "🔊", text: "Vorlesen: Die Leiste zeigt den gelesenen Text (Zusammenfassung oder Original) und bleibt offen, bis du sie schließt – mit Tempo (0,7–1,6×), „Nochmal“, Wechsel zwischen Original und Zusammenfassung und ⚙ zu den Einstellungen" },
    ],
  },
  {
    build: 24,
    version: "0.36.0",
    date: "04.11.2026",
    items: [
      { icon: "📝", text: "Zusammenfassung vorlesen: neben markiertem Text oder mit ⌘⌥⇧S fasst omp auf dem Server zusammen (Modell und Konto unter Einstellungen › Vorlesen) – danach ist das Original einen Klick entfernt" },
      { icon: "▭", text: "Terminal: Eine Markierung bleibt stehen, wenn du die Maus danach bewegst – vorher verschwand sie sofort" },
      { icon: "⇄", text: "Terminal: Wird eine Session schon woanders angezeigt (iPhone, zweites Fenster, hängende Verbindung), übernimmt die neue Ansicht – statt „already has an attached client“" },
    ],
  },
  {
    build: 23,
    version: "0.35.1",
    date: "04.11.2026",
    items: [
      { icon: "🔊", text: "Phonon 40m ohne Hugging Face: ein Klick auf „Laden“ unter Einstellungen › Vorlesen holt das Modell (148 MB, Deutsch, Englisch, Französisch, Spanisch, Portugiesisch) – kein Konto, kein Token; über 100 Stimmen sind dabei" },
    ],
  },
  {
    build: 22,
    version: "0.35.0",
    date: "04.11.2026",
    items: [
      { icon: "🔊", text: "Vorlesen: Text im Chat oder Terminal markieren und „Vorlesen“ tippen (⌘⇧S) – mit Phonon 40m auf dem Gerät, bis dahin mit der macOS-Stimme; Einstellungen › Vorlesen" },
      { icon: "⏳", text: "Warten auf Hintergrund-Jobs zeigt, worauf: Absicht, Jobs, Laufzeit – und wenn fertig, wie lange es gedauert hat" },
      { icon: "▤", text: "Ruhigerer Statusblock über dem Eingabefeld: was der Agent gerade tut, die aktuelle Aufgabe mit Phase, Hintergrund-Jobs mit Absicht und Laufzeit" },
      { icon: "$", text: "Bash-Karten zeigen den Ordner, wenn der Befehl außerhalb des Projekts lief; Grep-Bereiche lesbar statt mit Semikolons" },
    ],
  },
  {
    build: 21,
    version: "0.34.0",
    date: "03.11.2026",
    items: [
      { icon: "✦", text: "Claude Code im Chat: der ganze Verlauf statt nur des Bildschirms – Fragen, Freigaben und der Ordner-Check als Karten zum Antippen" },
      { icon: "±", text: "Änderungen als echte Diffs mit Zeilennummern und Syntaxfarben; lange Diffs klappen ein" },
      { icon: "☑", text: "TODO-Listen im Verlauf: jede Änderung als kompakte Zeile, die neueste offen, Erledigtes durchgestrichen" },
      { icon: "⌕", text: "Grep mit Fundstellen, Dateilisten, Subagenten mit ihrer Antwort, Websuche mit Links, Bash mit mehr Ausgabe und Kopierknöpfen" },
      { icon: "</>", text: "Antworten mit Syntax-Highlighting, Kopierknopf an jedem Codeblock und besseren Tabellen" },
      { icon: "⚠", text: "Statuszeile sagt „Wartet auf dich“, solange der Agent auf dich wartet – die Arbeitszeit zählt ohne diese Wartezeit" },
    ],
  },
  {
    build: 20,
    version: "0.33.4",
    date: "03.11.2026",
    items: [
      { icon: "⑂", text: "Git-Stand in Seitenleiste und Spaces aktualisiert sich nach git pull, Commit oder Checkout – nach Aktivität in einer Session binnen Sekunden, sonst spätestens nach 30 s" },
    ],
  },
  {
    build: 19,
    version: "0.33.3",
    date: "03.11.2026",
    items: [
      { icon: "⇕", text: "Terminal: Beim Markieren über den oberen oder unteren Rand ziehen scrollt die Session mit – die ganze Auswahl landet in der Zwischenablage" },
      { icon: "📱", text: "iPhone: Das Terminal scrollt leichter – feinere Schritte, und ein schneller Wisch läuft mit Schwung aus" },
      { icon: "⑂", text: "iPhone: Powerline- und Nerd-Font-Zeichen in Shell-Prompts werden im Terminal richtig gezeichnet" },
    ],
  },
  {
    build: 18,
    version: "0.33.2",
    date: "03.11.2026",
    items: [
      { icon: "⏎", text: "Terminal: Shift+Enter macht in omp und Claude Code eine neue Zeile, statt abzuschicken" },
      { icon: "⑂", text: "Terminal: Powerline- und Nerd-Font-Zeichen in Shell-Prompts (Pfeile, Branch-Symbol) werden richtig gezeichnet statt als Kästchen" },
    ],
  },
  {
    build: 17,
    version: "0.33.1",
    date: "03.11.2026",
    items: [
      { icon: "▤", text: "Die Seitenleiste zeigt nur den Rechner, den du oben in den Server-Tabs gewählt hast – auch auf der Übersicht bleibt er gewählt" },
    ],
  },
  {
    build: 16,
    version: "0.33.0",
    date: "03.11.2026",
    items: [
      { icon: "▭", text: "Server-Tabs oben: zwischen deinen Rechnern wechseln – mit Verbindungspunkt, „Braucht dich“-Zähler und ⌘⌥1…9; ein Klick öffnet die zuletzt genutzte Session dort" },
      { icon: "⇄", text: "Tabs per Drag & Drop umsortieren – Server-Tabs und Session-Tabs (die Reihenfolge gilt in Hollr)" },
      { icon: "❒", text: "Der Space ist jetzt der erste Tab – die Tab-Leiste bleibt auch in der Space-Ansicht stehen" },
      { icon: "〰", text: "Live läuft weiter, wenn du Tab oder Session wechselst – die Live-Pille in der Seitenleiste zeigt Zustand, Mikro und Auflegen; Tabs, Server und Seitenleiste markieren, wo gesprochen wird" },
      { icon: "⚠", text: "Live merkt eine abgerissene Verbindung („Verbindung verloren“, neu verbinden) und folgt dem Wechsel von Mikrofon und Lautsprecher (AirPods, Bildschirm)" },
      { icon: "🎧", text: "Neue Einstellung „Kopfhörer: Mikrofon immer an“ – du kannst omp dann jederzeit unterbrechen" },
      { icon: "🕑", text: "Uhrzeiten im Chat und eine Zeitleiste über dem Terminal: wann du was geschrieben hast und wann omp geantwortet hat" },
      { icon: ">_", text: "Terminal-Modus ohne doppelte TODO-Liste und Statuszeile; „Session / Eigene Shell“ und Zen-Modus merkt sich jede Session" },
      { icon: "⇔", text: "Space-Ansicht frei anordnen: Spalten ziehen, einklappen (⌘\\), Liste und Detail nebeneinander oder untereinander" },
      { icon: "◌", text: "Aus der Seitenleiste genommene Spaces verschwinden auch aus der Übersicht – bis sie dich brauchen" },
      { icon: "✓", text: "Eine neue omp-Session zeigt nicht mehr den Chat einer anderen Session im selben Ordner (braucht hollr 0.33 auf dem Server)" },
    ],
  },
  {
    build: 15,
    version: "0.32.11",
    date: "03.11.2026",
    items: [
      { icon: "〰", text: "Live: nach dem Stummschalten hört omp wieder zu – auch wenn die Stummschaltung in omp selbst (Leertaste) aufgehoben wurde; bisher blieb das Mikrofon stumm, obwohl „hört zu“ angezeigt wurde" },
    ],
  },
  {
    build: 14,
    version: "0.32.10",
    date: "02.11.2026",
    items: [
      { icon: "✕", text: "Tabs schließen: ✕ am Tab, Mittelklick oder Rechtsklick › Schließen – Sessions mit Agent nach Rückfrage" },
      { icon: "✓", text: "„Braucht dich“: eine fertige Session gilt als gesehen, sobald du sie öffnest – Fragen bleiben, bis sie beantwortet sind" },
    ],
  },
  {
    build: 13,
    version: "0.32.9",
    date: "02.11.2026",
    items: [
      { icon: "◉", text: "Mac: ein Klick auf eine Mitteilung öffnet jetzt wirklich die Session, um die es geht" },
    ],
  },
  {
    build: 12,
    version: "0.32.8",
    date: "02.11.2026",
    items: [
      { icon: "⇄", text: "Jede Session merkt sich Chat oder Terminal – beim Wechsel der Tabs und nach einem Neustart" },
    ],
  },
  {
    build: 11,
    version: "0.32.7",
    date: "02.11.2026",
    items: [
      { icon: "⧉", text: "Terminal wie Ghostty: markieren kopiert sofort, „Auswahl kopiert“ bestätigt es – ohne Füll-Leerzeichen und Rand der Oberfläche" },
    ],
  },
  {
    build: 10,
    version: "0.32.6",
    date: "02.11.2026",
    items: [
      { icon: "⌶", text: "Terminal: Text markieren und mit ⌘C kopieren geht jetzt auch in omp, Claude und anderen Vollbild-Programmen – ⌥-Klick geht an das Programm" },
    ],
  },
  {
    build: 9,
    version: "0.32.5",
    date: "02.11.2026",
    items: [
      { icon: "✎", text: "Tabs umbenennen: Doppelklick auf einen Tab (oder Rechtsklick › Umbenennen) – der Name gilt auch in herdr" },
    ],
  },
  {
    build: 8,
    version: "0.32.4",
    date: "02.11.2026",
    items: [
      { icon: "↔", text: "Seitenleiste breiter oder schmaler ziehen – am rechten Rand; Doppelklick setzt sie zurück" },
      { icon: "◉", text: "Klick auf eine Mitteilung holt Hollr nach vorn und öffnet genau diese Session" },
    ],
  },
  {
    build: 7,
    version: "0.32.3",
    date: "02.11.2026",
    items: [
      { icon: "▭", text: "Tabs wie in herdr: über jeder Session alle Tabs ihres Space mit Status – ein Klick wechselt, ＋ startet eine neue Sitzung im selben Space" },
    ],
  },
  {
    build: 6,
    version: "0.32.2",
    date: "02.11.2026",
    items: [
      { icon: "├", text: "Seitenleiste wie herdr: alle Server mit ihren Spaces, Branch darunter, Worktrees eingerückt und einklappbar – ein Klick springt in die Session, die dich am meisten braucht" },
      { icon: "◌", text: "Spaces mit ✕ oder Rechtsklick aus der Seitenleiste nehmen – sie kommen von selbst zurück, sobald sie dich brauchen" },
      { icon: "✓", text: "Übersicht: lange laufende Agents lassen sich mit ✓ aus „Braucht dich“ nehmen, bis zur nächsten Runde" },
    ],
  },
  {
    build: 5,
    version: "0.32",
    date: "02.11.2026",
    items: [
      { icon: "☰", text: "Neue Übersicht: „Braucht dich“ nach Dringlichkeit mit der konkreten Frage, „Woran ich arbeite“ nach Projekt – antworten, Chat, Terminal, Git und Browser direkt von dort, mit Tastenkürzeln (?)" },
      { icon: ">_", text: "Echtes Terminal: die Oberfläche der Session live, eigene Shell im Ordner der Session, Links mit ⌘-Klick, verbindet sich selbst neu" },
      { icon: "🎙", text: "Diktat auf dem Gerät mit Whisper – mit deinem Fachvokabular, Modelle unter Einstellungen › Diktat" },
      { icon: "▢", text: "Ordner auf dem Server durchsuchen beim Anlegen von Sitzungen und Spaces" },
      { icon: "⌗", text: "Koppeln per Einmalcode – ideal von unterwegs über Tailscale" },
      { icon: "☑", text: "Server-Info: Einrichtungs-Checkliste mit Installieren und Neu starten" },
      { icon: "🔒", text: "App-Sperre mit Touch ID oder Passwort" },
      { icon: "✦", text: "Tipps & Tricks beim ersten Start – jederzeit unter Einstellungen › Allgemein" },
    ],
  },
  {
    build: 4,
    version: "0.16",
    date: "14.10.2026",
    items: [
      { icon: "✦", text: "Desktop-App mit allen Funktionen der iPhone-App" },
      { icon: "◐", text: "Designs: Dracula, Nord, Solarized, Gruvbox, Catppuccin, GitHub und mehr – hell, dunkel oder automatisch" },
      { icon: "▤", text: "Server-Info: Auslastung, Prozesse und ob der Server korrekt eingerichtet ist" },
      { icon: "⬢", text: "herdr, omp, Claude Code, Codex und Hollr direkt aus der App installieren und aktualisieren" },
      { icon: "◉", text: "Desktop-Mitteilungen, wenn ein Agent auf dich wartet, fertig ist oder einen Fehler hat" },
      { icon: "Aa", text: "Ganze App skalieren – auch mit ⌘+ / ⌘− / ⌘0" },
      { icon: "⇄", text: "App-Sprache Deutsch oder Englisch – unabhängig vom System" },
    ],
  },
  {
    build: 3,
    version: "0.15",
    date: "14.10.2026",
    items: [
      { icon: "⎇", text: "Git: Dateien, Änderungen mit Diff, Verlauf-Graph, Branches mit PR-Status" },
      { icon: "❒", text: "Spaces: Repos und Worktrees anlegen, öffnen und schließen" },
      { icon: "⌁", text: "localhost-Seiten des Servers im Browser öffnen – über SSH, ohne Zusatzdienst" },
    ],
  },
  {
    build: 2,
    version: "0.14",
    date: "14.10.2026",
    items: [
      { icon: "◆", text: "Modell und Thinking/Effort beim Start einer Sitzung wählen und unterwegs wechseln" },
      { icon: "▭", text: "Skeletons statt Lade-Kreisel" },
    ],
  },
  {
    build: 1,
    version: "0.13",
    date: "Oktober 2026",
    items: [
      { icon: "⛓", text: "Server per Link koppeln – nur SSH, kein Zusatzdienst" },
      { icon: "◉", text: "omp, Claude Code, Codex und Terminals öffnen, lesen, schreiben und schließen" },
      { icon: "▦", text: "Übersicht zeigt deine Sitzungen, gruppiert nach Maschine" },
    ],
  },
];

export const latestBuild = NOTES[0]?.build ?? 0;
export const hasUnseen = () => settings.seenNotes < latestBuild;
export const markSeen = () => {
  if (settings.seenNotes < latestBuild) settings.seenNotes = latestBuild;
};
