// Settings, design, server info, tools, release notes, notifications and pairing (German source → English).
export default {
  "Tailscale / Fernzugriff": "Tailscale / remote access",
  "Lokales Netzwerk": "Local network",
  "1 Werkzeug installieren/aktualisieren": "Install/update 1 tool",
  "{n} Werkzeuge installieren/aktualisieren": "Install/update {n} tools",
  "Entfernte Anmeldung (SSH) einschalten": "Turn on Remote Login (SSH)",
  "Auf dem Server ausführen": "Run on the server",
  // settings navigation
  Einstellungen: "Settings",
  Allgemein: "General",
  Design: "Design",
  "Server & Geräte": "Servers & devices",
  Neuigkeiten: "What's new",
  Neu: "New",
  Über: "About",
  Mehr: "More",
  Zurück: "Back",

  // general
  Ansicht: "Display",
  "Ansicht skalieren": "Scale view",
  Winzig: "Tiny",
  "Sehr klein": "Very small",
  Klein: "Small",
  Groß: "Large",
  "Sehr groß": "Very large",
  Riesig: "Huge",
  Zurücksetzen: "Reset",
  "Skaliert die ganze App. Auch mit {mod}+ / {mod}− / {mod}0.": "Scales the whole app. Also with {mod}+ / {mod}− / {mod}0.",
  "App-Sprache": "App language",
  "Wie System": "Like system",
  "Deutsch oder Englisch – unabhängig von der Systemsprache. Der Server antwortet in derselben Sprache.":
    "German or English – independent of the system language. The server answers in the same language.",
  Mitteilungen: "Notifications",
  "Fragen & Bestätigungen": "Questions & confirmations",
  "Aufgabe fertig": "Task done",
  Fehler: "Error",
  "Test-Mitteilung senden": "Send test notification",
  "Test-Mitteilung – Mitteilungen funktionieren.": "Test notification – notifications work.",
  "Gesendet.": "Sent.",
  "Mitteilungen sind im System nicht erlaubt.": "Notifications are not allowed by the system.",
  "Mitteilungen sind im System nicht erlaubt. In den Systemeinstellungen für Hollr erlauben.":
    "Notifications are not allowed by the system. Allow them for Hollr in the system settings.",
  "Hollr meldet sich auf diesem Computer, wenn ein Agent auf dich wartet, fertig ist oder mit einem Fehler stoppt – solange die App läuft. Die Sitzung, die du gerade ansiehst, bleibt still.":
    "Hollr notifies you on this computer when an agent waits for you, finishes or stops with an error – while the app is running. The session you are looking at stays quiet.",
  "Zeigt auch Terminals ohne Agent in den Listen.": "Also shows terminals without an agent in the lists.",

  // design
  Automatisch: "Automatic",
  "System folgen": "Follow system",
  "Dunkles Design": "Dark theme",
  "Helles Design": "Light theme",
  Dunkel: "Dark",
  Hell: "Light",
  "Wechselt mit dem Hell-/Dunkelmodus des Systems. Unten je ein dunkles und ein helles Design wählen.":
    "Switches with the system's light/dark mode. Pick one dark and one light theme below.",
  "Ein festes Design – oder „System folgen“ für hell am Tag und dunkel in der Nacht.":
    "One fixed theme – or “Follow system” for light by day and dark at night.",

  // servers
  "Server-Info": "Server info",
  Werkzeuge: "Tools",
  "Server aus Hollr entfernen?": "Remove server from Hollr?",
  "Auf dem Server bleibt der Schlüssel bis `hollr revoke {device}`.": "The key stays on the server until `hollr revoke {device}`.",
  "{n} Agents · Gerät {device}": "{n} agents · device {device}",
  "Team: Jede Person koppelt ihr eigenes Gerät mit `hollr pair`. Entfernen auf dem Server mit `hollr revoke <name>`.":
    "Team: everyone pairs their own device with `hollr pair`. Remove on the server with `hollr revoke <name>`.",

  // pairing + setup commands
  "Server einrichten": "Set up a server",
  "Befehl kopieren": "Copy command",
  "1. Entfernte Anmeldung (SSH) einschalten": "1. Turn on Remote Login (SSH)",
  "1. SSH-Server (falls noch nicht da)": "1. SSH server (if not installed yet)",
  "2. Hollr installieren und Kopplungslink anzeigen": "2. Install Hollr and show the pairing link",
  "Schon installiert? Nur koppeln:": "Already installed? Just pair:",
  "Der Installer erkennt apt, dnf, yum, pacman, zypper und apk und lässt alles Vorhandene in Ruhe.":
    "The installer detects apt, dnf, yum, pacman, zypper and apk and leaves everything already installed alone.",
  "So erscheint dieser Computer in `hollr devices` auf dem Server.": "This is how this computer shows up in `hollr devices` on the server.",
  Kopplungslink: "Pairing link",
  Einfügen: "Paste",
  "Kopple …": "Pairing …",
  "{label} ist gekoppelt": "{label} is paired",
  Fertig: "Done",
  "Nochmal versuchen": "Try again",
  "Noch kein Hollr auf dem Server?": "No Hollr on the server yet?",
  Methode: "Method",
  Kopplungscode: "Pairing code",
  "Auf dem Server `hollr pair` ausführen – der Code steht unter dem QR-Code, gilt 10 Minuten und nur einmal. Von unterwegs: am Server „Tailscale / Fernzugriff“ wählen und Tailscale auf diesem Computer verbinden.":
    "Run `hollr pair` on the server – the code is shown below the QR code, valid for 10 minutes and only once. From elsewhere: choose “Tailscale / remote access” on the server and connect Tailscale on this computer.",
  "Der Code hat 16 Zeichen, z. B. K7Q2-M9XA-3PLD-W8RT.": "The code has 16 characters, e.g. K7Q2-M9XA-3PLD-W8RT.",
  "Der Code stimmt nicht. Bitte genau so eingeben, wie er am Server steht.": "The code is wrong. Please enter it exactly as shown on the server.",
  "Zu viele falsche Versuche – der Code ist gesperrt. Am Server einen neuen erzeugen („n“ + Enter).":
    "Too many wrong attempts – the code is locked. Create a new one on the server (“n” + Enter).",
  "Der Code ist abgelaufen oder wurde schon benutzt. Am Server einen neuen erzeugen: hollr pair":
    "The code has expired or was already used. Create a new one on the server: hollr pair",
  "Der Server ({ip}) ist nicht erreichbar. Ist Tailscale auf diesem Computer verbunden und läuft „hollr pair“ am Server noch?":
    "The server ({ip}) can't be reached. Is Tailscale connected on this computer, and is “hollr pair” still running on the server?",
  "Der Server ({ip}) ist nicht erreichbar. Gleiches Netzwerk? Läuft „hollr pair“ am Server noch?":
    "The server ({ip}) can't be reached. Same network? Is “hollr pair” still running on the server?",
  "Die Antwort des Servers passt nicht zum Code.": "The server's answer doesn't match the code.",

  // server info
  Auslastung: "Load",
  Last: "Load avg",
  "{cpu} % · {cores} Kerne": "{cpu} % · {cores} cores",
  "{cores} Kerne": "{cores} cores",
  "Kernel {kernel} · läuft seit {uptime} · Hollr {hollr}": "Kernel {kernel} · up {uptime} · Hollr {hollr}",
  "{d} T {h} h": "{d} d {h} h",
  "{h} h {m} min": "{h} h {m} min",
  "{m} min": "{m} min",
  Einrichtung: "Setup",
  "Einrichtung · alles korrekt": "Setup · all good",
  "Einrichtung · {n} Problem(e)": "Setup · {n} problem(s)",
  "Prozesse · nach CPU": "Processes · by CPU",
  Alle: "All",
  "Hollr & Agents": "Hollr & Agents",
  "Prozess suchen": "Search processes",
  Name: "Name",
  Benutzer: "User",
  "Keine Prozesse gefunden.": "No processes found.",
  "Neu laden": "Reload",
  Aktualisieren: "Update",

  // tools
  "Werkzeuge auf {server}": "Tools on {server}",
  "Nach Updates suchen": "Check for updates",
  "Suche …": "Checking …",
  installiert: "installed",
  "nicht installiert": "not installed",
  Installieren: "Install",
  "{version} installieren": "Install {version}",
  "Auf {version} aktualisieren": "Update to {version}",
  "Installiere …": "Installing …",
  "Aktualisiere …": "Updating …",
  Aktuell: "Up to date",
  "Trotzdem neu installieren": "Reinstall anyway",
  "Fehlgeschlagen (Exit {exit})": "Failed (exit {exit})",
  "Protokoll anzeigen": "Show log",
  "Protokoll ausblenden": "Hide log",
  "Installiert und aktualisiert im Hintergrund auf dem Server – läuft weiter, auch wenn du die App schließt.":
    "Installs and updates in the background on the server – keeps running even if you close the app.",

  // notifications (texts of server/src/push via watch.ts)
  "{agent} wartet auf dich": "{agent} is waiting for you",
  "{agent} ist fertig · {time}": "{agent} is done · {time}",
  "{agent} ist mit einem Fehler gestoppt": "{agent} stopped with an error",
  "Fehler: {error}": "Error: {error}",
  unbekannt: "unknown",
  "Wartet auf dich": "Waiting for you",

  // release notes + about
  Anfang: "Beginning",
  "Version {version}": "Version {version}",
  "Oktober 2026": "October 2026",
  Version: "Version",
  App: "App",
  Lizenz: "License",
  Quellcode: "Source code",
  "Fehler melden oder Wunsch äußern": "Report a bug or request a feature",
  "Deine Agents auf dem Server – per SSH, ohne Zusatzdienst.": "Your agents on the server – over SSH, no extra service.",
  "Hollr ist Open Source (MIT) – github.com/sensedrive/hollr": "Hollr is open source (MIT) – github.com/sensedrive/hollr",
  "Desktop-App mit allen Funktionen der iPhone-App": "Desktop app with all features of the iPhone app",
  "Neuer Worktree: eingefügte Leerzeichen fallen weg. Während er angelegt wird, zeigt das Feld „wird angelegt“ und nimmt keinen zweiten an.":
    "New worktree: pasted whitespace is removed. While it is being created the field says so and will not take another.",
  "Der blaue Punkt an einem Space bleibt weg, nachdem du ihn angesehen hast – auch nach einem Neustart. Ein neues Ergebnis bringt ihn zurück.":
    "The blue dot on a space stays gone after you have looked at it, including after a restart. A new result brings it back.",
  "Neue Sitzung öffnet sofort ein Terminal im aktuellen Space; omp, Claude Code & Co. startest du dort selbst. Der neue Tab wird auch in herdr aktiv.":
    "New session opens a terminal in the current space right away; start omp, Claude Code & co. there yourself. The new tab becomes active in herdr too.",
  "Space-Menü aufgeräumt: „Space beenden“ beendet Tabs und Agenten (Dateien und Branch bleiben), „Ausblenden“ nur aus der Liste, „Worktree löschen …“ auf Wunsch samt Branch. Spaces lassen sich per Ziehen sortieren.":
    "Space menu tidied up: “End space” stops tabs and agents (files and branch stay), “Hide” only takes it off the list, “Delete worktree …” optionally with its branch. Spaces can be reordered by dragging.",
  "Notizen als Sprungmarken: Text markieren, „Notiz erstellen“ – die Stelle leuchtet in der Übersichtsleiste von Chat und Terminal, ein Klick springt hin.":
    "Notes as jump marks: select text, “Create note” – the spot lights up in the overview bar of chat and terminal, a click jumps there.",
  "Das Terminal hat eine echte Übersicht: der Verlauf in Miniatur mit seinen Farben, klicken oder ziehen zum Scrollen. Der Umschalter „Session / Eigene Shell“ ist weg.":
    "The terminal has a real overview: its scrollback in miniature with its colours, click or drag to scroll. The “Session / Own shell” switch is gone.",
  "Nachfragen ohne Markierung, mit oder ohne Kontext des Hauptchats (spart Tokens), „/“ schlägt Skills vor. Die Liste lässt sich einklappen, Nachfragen umbenennen und schließen (gibt Speicher frei).":
    "Side questions without a selection, with or without the main chat's context (saves tokens), “/” suggests skills. The list folds away, side questions can be renamed and closed (frees memory).",
  "Hintergrund-Jobs anklicken: Befehl, Laufzeit und – wenn fertig – die Ausgabe.":
    "Click background jobs: command, run time and – once done – the output.",
  "Spaces und Tabs lassen sich als ungelesen markieren (blauer Punkt).":
    "Spaces and tabs can be marked as unread (blue dot).",
  "„Braucht dich“-Karten ohne Knöpfe: ein Klick auf die Karte öffnet die Sitzung. omp-Artefakte (local://…) öffnen sich in der Vorschau.":
    "“Needs you” cards without buttons: a click on the card opens the session. omp artifacts (local://…) open in the preview.",
  "Chat in Terminal-Farben (fett, Code, Tabellenköpfe). Die Prompt-Bausteine über dem Eingabefeld sind aus – in Einstellungen › Allgemein wieder einschaltbar.":
    "Chat in terminal colours (bold, code, table heads). The prompt snippets above the input field are off – switch them back on in Settings › General.",
  "Behoben: Schließen-Dialog hing, Zahlen der Änderungen im Schließen-Dialog und Git-Panel, verwaiste Worktrees samt Branch löschen, Rückfragen erscheinen wieder (statt stumm „Nein“).":
    "Fixed: the close dialog hung, change counts in the close dialog and git panel, orphaned worktrees can be deleted with their branch, confirmations show again (instead of a silent “no”).",
  "Hollr Next: neue Seitenleiste mit Maschinen-Umschalter und die Inbox als Start – Fragen, Freigaben und fertige Arbeit aller Maschinen an einem Ort. Dazu eine neue Übersicht und das neue helle Theme „Hollr Hell“.":
    "Hollr Next: a new sidebar with a machine switcher and the Inbox as the start – questions, approvals and finished work of all machines in one place. Plus a new overview and the new light theme “Hollr Hell”.",
  "Sandcastle als eigener Tab neben Spaces und Chats: Läufe, Grills und PRs aller Maschinen in einer Liste, jede mit ihrer Maschine als Pill, geordnet nach Wartet auf dich, Läuft, PR offen und Erledigt.":
    "Sandcastle as its own tab next to Spaces and Chats: runs, grills and PRs of all machines in one list, each with its machine as a pill, ordered by Waiting for you, Running, PR open and Done.",
  "Kontext neben der Sitzung: Eine Sandcastle-Sitzung zeigt rechts Ticket, PR mit fehlgeschlagenen Checks, Testserver, Lauf und Grill-Schritte – mit Sprüngen zu PR, Laufplan und Ticket.":
    "Context next to the session: a Sandcastle session shows ticket, PR with failed checks, test server, run and grill steps on the right – with jumps to the PR, run plan and ticket.",
  "Dateivorschau: HTML-Dateien erscheinen als Seite (ohne Skripte, umschaltbar auf den Quelltext), PDFs Seite für Seite mit Zoom. PDFs brauchen Hollr 0.64 auf dem Server.":
    "File preview: HTML files show as a page (without scripts, switchable to the source), PDFs page by page with zoom. PDFs need Hollr 0.64 on the server.",
  "Aufräumen statt Worktrees: Reiter Worktrees, Docker, Caches, Git und Prozesse je Maschine – Docker-Images, Test-Stacks gemergter PRs, Tool-Caches (auch mit Mole), Remote-Branches, GitHub-Actions-Artefakte, Build-Ordner wie node_modules und Prozesse, die Speicher fressen. Alles nur auf deinen Klick und im Hintergrund. Braucht Hollr 0.67 auf dem Server.":
    "Clean-up instead of Worktrees: tabs Worktrees, Docker, Caches, Git and Processes per machine – Docker images, test stacks of merged PRs, tool caches (Mole too), remote branches, GitHub Actions artifacts, build folders like node_modules and processes that eat memory. Only on your click and in the background. Needs Hollr 0.67 on the server.",
  "Läufe & Grills ruhiger: eine Zeile pro Eintrag, Farbe nur wo etwas wartet oder läuft; Sandcastle-Einträge lassen sich nicht mehr verstecken. Im Laufplan steht eine Spur nach ihrem Lauf wieder auf „frei“.":
    "Runs & Grills calmer: one line per entry, colour only where something waits or runs; Sandcastle entries can no longer be hidden. In the run plan a track is „free“ again after its run.",
  "Optisch nachgebessert: Update-Hinweis, schmale Fenster, Inbox wenn eine Maschine nicht erreichbar ist.":
    "Visual touch-ups: update notice, narrow windows, Inbox when a machine is unreachable.",
  "Inbox: Eine Sandcastle-Sitzung, deren Lauf längst fertig ist, steht nicht mehr tagelang unter „Arbeitet gerade“, nur weil sie noch auf einen Hintergrund-Job wartet. Sie erscheint unter „Ruhig“ mit „Lauf fertig · wartet auf Hintergrund-Job“, auf dem Mac wie auf dem iPhone. Wer mit der Sitzung nach dem Lauf weiterredet, sieht sie weiter als arbeitend. Braucht Hollr 0.76.2 auf dem Rechner.":
    "Inbox: a Sandcastle session whose run finished long ago no longer sits under „Working now“ for days just because it still waits on a background job. It shows under „Quiet“ with „Run done · waiting on a background job“, on the Mac and the iPhone alike. Talking to the session after the run still shows it as working. Needs Hollr 0.76.2 on the machine.",
  "Ein fertiger Grill heißt nicht mehr „Grill läuft“, nur weil ein Sandcastle-Lauf seine Tickets baut: Hollr ordnete die Lauf-Sitzung dem Grill zu, weil ihr Name die Ticket-Schlüssel enthält. Ein Grill, dessen Ablauf beendet ist, bleibt fertig. Braucht Hollr 0.76.1 auf dem Rechner.":
    "A finished grill no longer says „Grill running“ just because a Sandcastle run builds its tickets: Hollr took the run's session for the grill because its name contains the ticket keys. A grill whose flow ended stays done. Needs Hollr 0.76.1 on the machine.",
  "Lauf-Übersicht: Ein Klick auf eine laufende Spur, auf „N laufen“ oder „N wartet auf dich“ öffnet alles zum Lauf in einem Fenster – Rechner, Spur, Runde, Bau-Agenten und Modell der Lauf-Sitzung, Branch und Pull Request, den Ablauf mit Dauer je Stufe, alle Stories mit ihren Kindern, wer gerade woran arbeitet, die offene Frage mit „Antworten“, die letzten Log-Zeilen und alle Aktionen. Braucht Hollr 0.76.0 auf dem Rechner.":
    "Run overview: a click on a running track, on „N running“ or „N waiting for you“ opens everything about the run in one window – machine, track, round, build agents and the run session's model, branch and pull request, the stages with their duration, every story with its children, who is working on what, the open question with „Answer“, the last log lines and every action. Needs Hollr 0.76.0 on the machine.",
  "Laufplan-Tabelle: Fortschrittsbalken, Zähler und Agenten überlagern sich nicht mehr – der Balken passt sich der Spalte an, die Agenten rücken bei Platzmangel in die nächste Zeile.":
    "Run plan table: progress bar, count and agents no longer overlap – the bar fits the column, the agents move to the next line when there is no room.",
  "Der Sandcastle-Laufplan hat eine Versionsnummer: Ein Board mit veraltetem Stand kann keine schon fertige Story mehr zurück in eine Spur schreiben, die dann ein zweites Mal läuft. Stattdessen lädt es neu und sagt „Der Laufplan … hat sich gerade geändert – bitte noch einmal.“ Braucht Hollr 0.75.2 auf dem Rechner.":
    "The Sandcastle run plan has a version number: a board with an outdated view can no longer write a finished story back onto a track, where it would run a second time. Instead it reloads and says „The run plan … has just changed – please try again.“ Needs Hollr 0.75.2 on the machine.",
  "Sandcastle zuverlässiger: „Fortsetzen“ und das Ablegen auf eine freie Spur starten den Lauf selbst, statt sich mit dem Autopiloten in die Quere zu kommen; eine gerade gestartete Story lässt sich nicht mehr verschieben oder doppelt starten; Spuren heißen überall gleich, auch nachdem eine entfernt wurde; eine leere erste Spur lässt sich entfernen; offline-Rechner nehmen keine Story mehr an, die dann scheitert. „Aufräumen“ und Neustarts fassen nur noch den eigenen Lauf an. Braucht Hollr 0.75.1 auf dem Rechner.":
    "Sandcastle more reliable: „Resume“ and dropping onto a free track start the run themselves instead of racing the autopilot; a story that just started can no longer be moved or started twice; tracks have the same name everywhere, also after one was removed; an empty first track can be removed; offline machines no longer take a story that would then fail. „Clean up“ and restarts touch only their own run. Needs Hollr 0.75.1 on the machine.",
  "Sandcastle-Laufplan ohne leere Spalten, in zwei Ansichten mit Umschalter: „Karten“ zeigt je Rechner ein Band, nur so hoch wie nötig – laufende Spuren als breite Karten mit Fortschritt und den nächsten Stories, freie Spuren als kleine Chips. „Tabelle“ zeigt eine Zeile je Spur. Ziehen geht wie bisher auf eine freie Spur, einen Rechner oder eine laufende Spur.":
    "Sandcastle run plan without empty columns, in two views with a switch: „Cards“ shows one band per machine, only as tall as needed – running tracks as wide cards with progress and the next stories, free tracks as small chips. „Table“ shows one row per track. Dragging works as before onto a free track, a machine or a running track.",
  "„Erledigt“ räumt sich wieder auf: Gemergte Läufe, deren Arbeitsordner schon weg war, blieben bisher für immer stehen – jetzt schließt Hollr ihren Space. Auch die Sitzung eines abgebrochenen oder fehlgeschlagenen Laufs ohne Pull Request schließt nach einem Tag. Braucht Hollr 0.74.3 auf dem Rechner.":
    "„Done“ tidies itself again: merged runs whose worktree was already gone used to stay forever – now Hollr closes their space. The session of an aborted or failed run without a pull request also closes after a day. Needs Hollr 0.74.3 on the machine.",
  "Ein Sandcastle-Lauf, dessen Sitzung stehen geblieben ist (etwa nach einer abgebrochenen Frage), heißt jetzt „wartet auf dich“ statt „läuft“. Im Terminal bricht ein einzelnes Esc eine offene Frage des Agenten nicht mehr ab – erst ein zweites Esc gleich danach. Braucht Hollr 0.74.2 auf dem Rechner.":
    "A Sandcastle run whose session stopped (say after a cancelled question) now says „waits for you“ instead of „running“. In the terminal a single Esc no longer cancels the agent's open question – only a second Esc right after. Needs Hollr 0.74.2 on the machine.",
  "Sandcastle: „Lauf einstellen“ ist ein großes Fenster mit klaren Abschnitten – Bau-Agenten, Nach dem PR, Lauf-Sitzung – und sagt beim Speichern, wofür es gilt. Ein gestoppter, fehlgeschlagener oder unterbrochener Lauf hat „Aufräumen“: Es schließt Sitzung und Pull Request, baut den Testserver ab, entfernt Arbeitsordner und Branch und stellt die Story zurück nach „Bereit“ – im Hintergrund, mit Fortschritt an der Spur. Braucht Hollr 0.74.0 auf dem Rechner.":
    "Sandcastle: „Configure run“ is a large window with clear sections – build agents, after the PR, run session – and says what saving applies to. A stopped, failed or interrupted run has „Clean up“: it closes the session and pull request, takes down the test server, removes the worktree and branch and puts the story back to „Ready“ – in the background, with progress on the track. Needs Hollr 0.74.0 on the machine.",
  "Sitzungen starten nur noch mit einem Modell, dessen Kontingent reicht: Ohne festgelegtes Modell nimmt Hollr omps Standard, solange er nutzbar ist, sonst das beste verfügbare – nie mehr ein aufgebrauchtes (etwa Claude über Cursor). Läuft das Kontingent mitten im Lauf aus, wechselt omp zum nächsten verfügbaren Modell. Die Modell-Listen zeigen nur noch verfügbare Modelle, das Sandcastle-Board nennt das automatisch gewählte, und ein neu gestarteter Lauf schließt die hängengebliebene Sitzung seines Vorgängers. Braucht Hollr 0.73.0 auf dem Rechner.":
    "Sessions start only on a model whose quota lasts: without a set model Hollr takes omp's default while it is usable, else the best available one – never a used-up one again (such as Claude via Cursor). If the quota runs out mid-run, omp moves on to the next available model. The model lists show only available models, the Sandcastle board names the one picked automatically, and a restarted run closes its predecessor's stuck session. Needs Hollr 0.73.0 on the machine.",
  "Sandcastle-Board für alle Projekte: Statt des Projekt-Umschalters filtern Chips („Alle“ oder einzelne Projekte). Der Laufplan zeigt je Rechner die Spuren aller Projekte und eine Spalte „Frei“, auf der eine Story sofort in der nächsten freien Spur ihres Projekts startet; „Bereit“, Tickets (sechs gemeinsame Spalten) und Läufe zeigen alle Projekte mit Projekt-Etikett. Ein Lauf, den ein Neustart abgeschnitten hat, steht als „Unterbrochen“ mit „▷ Fortsetzen“ da. Braucht Hollr 0.72.0 auf den Rechnern.":
    "Sandcastle board for every project: chips („All“ or single projects) replace the project switch. The run plan shows every project's tracks per machine and a „Free“ column where a story starts at once in its project's next free track; „Ready“, tickets (six shared columns) and runs show every project with a project tag. A run cut off by a restart shows as „Interrupted“ with „▷ Resume“. Needs Hollr 0.72.0 on the machines.",
  "Agenten steuern alle deine Rechner: „hollr machines“ (MCP: list_machines) zeigt sie mit Kurz-ID, und jedes Werkzeug nimmt „--machine“ – Name oder Kurz-ID. Ein Rechner koppelt sich dafür beim anderen wie eine App, nur für Werkzeuge, und ist dort unter Geräte widerrufbar. Braucht Hollr 0.71.0 auf beiden Rechnern.":
    "Agents steer all your machines: „hollr machines“ (MCP: list_machines) lists them with a short id, and every tool takes „--machine“ – a name or short id. For that a machine pairs with the other like an app, for tools only, and can be revoked there under Devices. Needs Hollr 0.71.0 on both machines.",
  "Modelle je Rechner: Unter Einstellungen › Modelle legst du fest, mit welchem omp-Modell und welcher Thinking-Stufe Hollr Grills, Auto-Grills, JIRA-Tickets und Sandcastle-Läufe startet. Das Sandcastle-Board zeigt die Vorgabe und lässt sie für einen Start ändern. Braucht Hollr 0.70.0 auf dem Rechner.":
    "Models per machine: under Settings › Models you choose which omp model and thinking level Hollr starts grills, auto-grills, JIRA tickets and Sandcastle runs with. The Sandcastle board shows the default and lets you change it for one start. Needs Hollr 0.70.0 on the machine.",
  "Agenten steuern Hollr von außen: Jedes MCP-Werkzeug ist auch ein Befehl – „hollr tools“ listet sie, „hollr <werkzeug> --help“ zeigt die Parameter. Neu sind unter anderem „hollr_status“ für alles auf einen Blick, Hintergrundjobs, Spuren, Einrichtung und Pflege, Plugins und der Status der Zugänge (ohne Tokens). Braucht Hollr 0.70.0 auf dem Rechner.":
    "Agents steer Hollr from outside: every MCP tool is also a command – „hollr tools“ lists them, „hollr <tool> --help“ shows the parameters. New among others: „hollr_status“ for everything at a glance, background jobs, tracks, setup and upkeep, plugins and the status of the accesses (without tokens). Needs Hollr 0.70.0 on the machine.",
  "Gekoppelte Geräte bleiben verbunden: Ein hollr, das nicht installiert ist – ein Build, ein Checkout oder „hollr mcp“ von anderswo –, stellt ihre SSH-Schlüssel nicht mehr auf sich selbst um; sie laufen immer über das installierte hollr. „hollr mcp config“ nennt ebenfalls das installierte. Braucht Hollr 0.69.1 auf dem Rechner.":
    "Paired devices stay connected: a hollr that isn't the installed one – a build, a checkout or „hollr mcp“ from elsewhere – no longer points their SSH keys at itself; they always go through the installed hollr. „hollr mcp config“ names the installed one too. Needs Hollr 0.69.1 on the machine.",
  "Hollr als MCP-Server: Claude Code, omp, Cursor und andere Agenten steuern Hollr über „hollr mcp“ – Sitzungen starten, prompten und abwarten, Fragen beantworten, Spaces, Git, Sandcastle-Läufe und Aufräumen. „hollr mcp config“ zeigt die fertigen Einträge, auch für andere Rechner über SSH. Braucht Hollr 0.69.0 auf dem Rechner.":
    "Hollr as an MCP server: Claude Code, omp, Cursor and other agents control Hollr through „hollr mcp“ – start, prompt and wait on sessions, answer questions, spaces, git, Sandcastle runs and cleanup. „hollr mcp config“ shows the ready-made entries, also for other machines over SSH. Needs Hollr 0.69.0 on the machine.",
  "herdr startet mit Hollr: Nach dem Anmelden, nach einem Neustart und nach jedem Hollr-Update bringt Hollr den herdr-Server hoch, wenn er nicht läuft – und wieder, wenn er wegbleibt. Braucht Hollr 0.68.9 auf dem Rechner.":
    "herdr starts with Hollr: after logging in, after a restart and after every Hollr update, Hollr brings the herdr server up when it isn't running – and again when it stays gone. Needs Hollr 0.68.9 on the machine.",
  "Recto-Links öffnen auf dem Rechner, auf dem du klickst: Die App schickt sie nicht mehr über die Verbindung zum Server, sondern direkt an Hollr auf diesem Mac, ohne Rückfrage. Braucht Hollr 0.68.7 auf diesem Mac.":
    "Recto links open on the computer you click them on: the app no longer sends them over the connection to the server but straight to Hollr on this Mac, without asking. Needs Hollr 0.68.7 on this Mac.",
  "Recto-Links: „hollr recto link <datei>“ schreibt einen Link auf einen Entwurf, der auf jedem Mac mit Hollr an derselben Stelle in Recto öffnet – im Checkout dieses Rechners, egal wo er liegt. „recto <ordner>“ öffnet ein Projekt aus dem Terminal. Braucht Hollr 0.68.7 auf dem Rechner.":
    "Recto links: „hollr recto link <file>“ writes a link to a design that opens at the same place in Recto on every Mac with Hollr – in that machine's checkout, wherever it lies. „recto <folder>“ opens a project from the terminal. Needs Hollr 0.68.7 on the machine.",
  "Behoben: Beim Laden der Spaces schrieb die App jedes Mal einen Fehler ins Protokoll, wenn die Seitenleiste schon einmal ein- oder ausgeblendet worden war.":
    "Fixed: loading the spaces wrote an error to the log every time once the sidebar had been shown or hidden.",
  "Videos und Audio spielen direkt in der Dateivorschau. Was Hollr nicht selbst zeigen kann, öffnet es mit dem passenden Programm des Systems; oben gibt es dafür „Mit dem System öffnen“. Braucht Hollr 0.68.5 auf dem Server.":
    "Videos and audio play right in the file preview. What Hollr can't show itself it opens with the system's default app; the header has „Open with the default app“ for that. Needs Hollr 0.68.5 on the server.",
  "Läufe & Grills: Ein fertiger Grill steht nicht mehr unter „läuft“, ein abgebrochener heißt „abgebrochen“, und ein Grill für mehrere Tickets zeigt alle davon.":
    "Runs & Grills: a finished grill no longer shows under „running“, an aborted one says „aborted“, and a grill for several tickets shows all of them.",
  "Sandcastle-Versionen: Ist der Umstellungs-PR gemergt und gezogen, steht das Projekt sofort auf dem Bundle statt weiter auf „abgezweigt“. Jede Zelle ohne nächsten Schritt sagt, warum, und „wartet auf PR“ sagt, was als Nächstes kommt (Sandcastle 0.7.5, Hollr 0.68.4 auf dem Server).":
    "Sandcastle versions: once the migration PR is merged and pulled, the project shows on the bundle at once instead of still „forked“. Every cell without a next step says why, and „waiting for PR“ says what comes next (Sandcastle 0.7.5, Hollr 0.68.4 on the server).",
  "Sandcastle-Laufplan: Das Grill-Issue eines Tickets zählt nicht mehr als Kind seiner Story (Sandcastle 0.7.4).":
    "Sandcastle run plan: a ticket's grill issue no longer counts as a child of its story (Sandcastle 0.7.4).",
  "Sandcastle-Laufplan: Die Liste einer Maschine springt beim Aktualisieren nicht mehr nach oben; auf dem iPhone teilen sich die Maschinen-Karten die Breite, ein Lauf mit vielen Kindern zeigt einen durchgehenden Balken (Sandcastle 0.7.3).":
    "Sandcastle run plan: a machine's list no longer jumps to the top when it refreshes; on the iPhone the machine cards share the width, a run with many children shows one continuous bar (Sandcastle 0.7.3).",
  "Läufe & Grills zeigen dieselbe Runde wie das Board, und ein Lauf heißt nach seinem ersten Ticket statt nach dem Issue, an dem er gerade baut. Board und Läufe & Grills zählen beide die Issues des Laufs (Sandcastle 0.7.2).":
    "Runs & Grills show the same round as the board, and a run is named after its first ticket instead of the issue it is building right now. Board and Runs & Grills both count the run's issues (Sandcastle 0.7.2).",
  "Läufe & Grills: Ein Sandcastle-Lauf steht wieder als ein Eintrag da – seine Sitzung erschien bisher zusätzlich als eigener „tendr · läuft“, sobald der Lauf ein paar Minuten nach dem Start seinen Worktree anlegte. Braucht Hollr 0.68.1 auf dem Server.":
    "Runs & Grills: a Sandcastle run is one entry again – its session also showed up on its own as “tendr · running” once the run set up its worktree a few minutes after the start. Needs Hollr 0.68.1 on the server.",
  "Grills, die ein Agent nach mehreren Tickets benennt („Auto-Grill TENDR-1122 + TENDR-1123 …“), stehen unter Läufe & Grills statt bei deinen Spaces. Braucht Hollr 0.68 auf dem Server.":
    "Grills an agent names after several tickets (“Auto-Grill TENDR-1122 + TENDR-1123 …”) show under Runs & Grills instead of among your spaces. Needs Hollr 0.68 on the server.",
  "iPhone: Aufräumen mit allen Reitern – Worktrees, Docker, Caches (auch Mole), Git, Prozesse und Build-Ordner, wie am Desktop.":
    "iPhone: Clean-up with all tabs – Worktrees, Docker, Caches (Mole too), Git, Processes and build folders, as on the desktop.",
  "Diktat: Die Mikrofon-Freigabe wird vor der Aufnahme geprüft – fehlt sie, fragt macOS sofort bzw. die Meldung kommt, bevor du sprichst, nicht erst danach.":
    "Dictation: the microphone permission is checked before recording – if it's missing, macOS asks right away or the message comes before you speak, not afterwards.",
  "Worktrees: Ist die Liste älter als git (inzwischen entfernt oder von git vergessen), sagt der Entfernen-Dialog das statt „git kennt diesen Worktree nicht“, und die Liste frischt sich auf.":
    "Worktrees: when the list is older than git (removed meanwhile or forgotten by git), the remove dialog says so instead of “git doesn't know this worktree”, and the list refreshes.",
  "Sandcastle 0.6.1: „Nach dem PR“ sind drei Schalter – Testserver, Testnotiz, Video; Video nimmt Testnotiz und Testserver mit.":
    "Sandcastle 0.6.1: “After the PR” is three switches – test server, test note, video; video takes the test note and test server along.",
  "Seitenleiste aufgeräumt: „Spaces“ steht nicht mehr doppelt oben in der Navigation – die Übersicht aller Spaces gibt es weiter mit ⌘2 und über ⌘K.":
    "Sidebar tidied: “Spaces” no longer appears twice in the navigation at the top – the overview of all spaces is still there with ⌘2 and via ⌘K.",
  "Worktrees zeigen ihren Branch nur noch, wenn ihr Name ihn nicht schon sagt (TENDR-978-… neben feature/TENDR-978-… fällt weg).":
    "Worktrees show their branch only when their name doesn't already say it (TENDR-978-… next to feature/TENDR-978-… is gone).",
  "Behoben: Ein fertiger Sandcastle-Lauf öffnete sich in seiner Sitzung im Hauptordner (auf main) statt im Worktree mit dem PR-Branch. Jetzt landest du im Worktree; der Tooltip nennt den Ordner.":
    "Fixed: a finished Sandcastle run opened in its session in the main folder (on main) instead of the worktree with the PR branch. Now you land in the worktree; the tooltip names the folder.",
  "Lange Lauf-Namen enden an einem ganzen Wort mit „…“, die Liste zeigt den vollen PR-Titel. Braucht Hollr 0.66.1 auf dem Server.":
    "Long run names end at a whole word with “…”, the list shows the full PR title. Needs Hollr 0.66.1 on the server.",
  "Sandcastle: „Auschecken“ an jedem offenen PR im Ticket – Maschine wählen, Hollr legt den Worktree an (mit .env und Installation) oder öffnet den, den es dort schon gibt. Braucht Hollr 0.66 auf dem Server.":
    "Sandcastle: “Check out” on every open PR in the ticket – pick the machine, Hollr creates the worktree (with .env and install) or opens the one already there. Needs Hollr 0.66 on the server.",
  "Tickets aus dem Chat (⌘K, Links, Kontext) öffnen sich rechts als Overlay – der Chat bleibt, wo er war; „Im Board öffnen“ wechselt ins Board.":
    "Tickets from the chat (⌘K, links, Context) open as an overlay on the right – the chat stays where it was; “Open in board” switches to the board.",
  "Behoben: Beim Beenden und beim Neustart nach einem Update meldete macOS oft „Hollr Desktop wurde unerwartet beendet“. Das geladene Diktat-Modell wird jetzt vorher freigegeben.":
    "Fixed: on quit and on the restart after an update macOS often reported “Hollr Desktop quit unexpectedly”. The loaded dictation model is now freed first.",
  "Springst du zu einer Sitzung, öffnet sich links der passende Reiter (Spaces, Chats oder Läufe & Grills), der Abschnitt klappt auf und der Eintrag ist markiert.":
    "When you jump to a session, the sidebar opens the matching tab (Spaces, Chats or Runs & Grills), unfolds the section and marks the entry.",
  "Worktrees & Speicher: alle Worktrees eines Rechners – von herdr, Sandcastle, orca, buzz oder von Hand – mit ihrer Größe, dem freien Platz und den Build-Ordnern der Repos. „Aufräumbar“ zeigt, was gemergt und sauber ist; entfernt wird nur auf deinen Klick. Braucht Hollr 0.65.1 auf dem Server.":
    "Worktrees & storage: every worktree on a machine – from herdr, Sandcastle, orca, buzz or by hand – with its size, the free space and the repos' build folders. “Clean-up” shows what is merged and clean; nothing is removed unless you click. Needs Hollr 0.65.1 on the server.",
  "Spaces: der Branch steht dezent hinter Worktrees, hinter Sitzungen in einem anderen Checkout und hinter Spaces, die nicht auf main stehen.":
    "Spaces: the branch shows quietly behind worktrees, behind sessions in another checkout and behind spaces not on main.",
  "Inbox und Übersicht sind ein Tab: Braucht dich, Neu fertig, Arbeitet gerade und Ruhig. Der Maschinen-Umschalter kennt „Alle“ und gilt für Inbox, Läufe & Grills, Chats und Spaces.":
    "Inbox and overview are one tab: Needs you, Newly done, Working now and Quiet. The machine switcher knows “All” and applies to the Inbox, Runs & Grills, Chats and Spaces.",
  "Läufe & Grills: Was auf dich wartet steht oben, darunter Läufe und Grills getrennt, mit Fortschritt und aufgeräumten Titeln.":
    "Runs & Grills: what waits for you is on top, below it runs and grills apart, with progress and tidied titles.",
  "Ein beendeter Lauf steht nicht mehr unter „Läuft“, auch wenn seine Sitzung noch beschäftigt ist. Ein abgebrochener Lauf ohne PR steht als „abgebrochen“ unter den erledigten. Braucht Hollr 0.65 auf dem Server.":
    "A finished run no longer shows as running, even while its session is still busy. An aborted run without a PR shows as “aborted” among the done ones. Needs Hollr 0.65 on the server.",
  "Plugins aktualisieren: Die Plugin-Liste zeigt die Version jedes Plugins; gibt es eine neuere, holt „Aktualisieren“ sie direkt auf den Server. Eine offene Plugin-Seite zeigt das Update auch im Kopf und lädt danach neu.":
    "Update plugins: the plugin list shows each plugin's version; when there is a newer one, “Update” brings it to the server right away. An open plugin page shows the update in its header too and reloads afterwards.",
  "Sandcastle: der neue Laufplan. Jede Spalte ist eine Spur auf einer Maschine – Spalten nebeneinander bauen gleichzeitig, untereinander nacheinander. Stories ziehst du aus „Bereit“ hinein, sortierst sie um oder ziehst sie auf eine andere Spur; auf einer freien startet sie sofort. Eine Maschine kann mehrere Spuren haben (＋ im Spaltenkopf).":
    "Sandcastle: the new run plan. Each column is a track on a machine – columns side by side build at the same time, top to bottom one after another. Drag stories in from “Ready”, reorder them or drag them to another track; on a free one it starts right away. A machine can have several tracks (＋ in the column head).",
  "Sandcastle: zwei Stories verbinden baut sie in einem Lauf mit einem PR. „Anhalten“ lässt die laufende Story fertig bauen, „Fortsetzen“ macht weiter. Agent, Modell, Kinder gleichzeitig und Test nach dem PR stellst du je Maschine ein.":
    "Sandcastle: linking two stories builds them in one run with one PR. “Pause” lets the running story finish, “Resume” carries on. Agent, model, children at once and the test after the PR are set per machine.",
  "Sandcastle plant nichts mehr von selbst: in einer Spur steht nur, was du hineingezogen hast. Werkbank und Lauf-Leiste sind durch den Laufplan ersetzt.":
    "Sandcastle no longer plans anything by itself: a track holds only what you dragged into it. The workbench and the run bar are replaced by the run plan.",
  "Behoben: Ein fertiger Lauf stand weiter auf „Läuft seit 17 Std.“, solange seine Sitzung noch etwas tat (etwa auf einen anderen PR wartete). Hat der Ablauf „fertig“ gemeldet, ist der Lauf beendet; „Sitzung öffnen“ bleibt, solange die Sitzung offen ist.":
    "Fixed: a finished run kept showing “Running for 17 h” while its session was still doing something (e.g. waiting for another PR). Once the flow reports “done”, the run has ended; “Open session” stays while the session is open.",
  "„Zuletzt geschrieben“ zeigt den Text bis zur ersten Tabelle oder zum ersten Codeblock statt roher Markdown-Zeichen.":
    "“Last written” shows the text up to the first table or code block instead of raw Markdown.",
  "Server › Einrichtung prüft GitHub so, wie Hollr den Rechner erreicht – auf dem Mac über SSH, wo der Schlüsselbund gesperrt ist: kann gh seinen Token lesen, bekommt git Zugangsdaten für github.com, hängt Docker am Schlüsselbund? „Zugänge öffnen“ bzw. „git über gh anmelden“ behebt es mit einem Klick (vorher scheiterte etwa der Grill-Start mit „git fetch: failed to get: -25308“).":
    "Server › Setup checks GitHub the way Hollr reaches the computer – on a Mac over SSH, where the keychain is locked: can gh read its token, does git get credentials for github.com, does Docker depend on the keychain? “Open access settings” or “Sign git in through gh” fixes it in one click (before, starting a grill failed with e.g. “git fetch: failed to get: -25308”).",
  "Entwicklerversion: Jeder Push auf main baut Hollr für Apple Silicon. Unter Einstellungen › Über sucht und installiert „Entwicklerversion“ diesen Stand – nur auf Klick, nie automatisch; die nächste reguläre Version löst ihn wieder ab.":
    "Development version: every push to main builds Hollr for Apple Silicon. Under Settings › About, “Development version” looks for and installs that build – only on a click, never automatically; the next regular version replaces it again.",
  "Behoben: In den Einstellungen fehlten die Icons von „Design“ und „Zugänge“.": "Fixed: the icons of “Design” and “Access” were missing in Settings.",
  "Einstellungen › Zugänge (vorher Integrationen): JIRA und neu GitHub einmal eingeben, Hollr prüft und speichert sie auf allen Rechnern. GitHub landet in gh auf jedem Rechner – auch über SSH lesbar, laufende Sitzungen nutzen einen neuen Token sofort, git push über https klappt mit. Die Seite zeigt pro Rechner, wer angemeldet ist, ob gh den Token nutzt und wann er abläuft.":
    "Settings › Access (formerly Integrations): enter JIRA and now GitHub once, Hollr checks and stores them on all machines. GitHub goes into gh on every machine – readable over SSH too, running sessions use a new token at once, git push over https works as well. The page shows per machine who is signed in, whether gh uses the token and when it expires.",
  "Neue Sitzungen, Läufe und Grills bekommen den JIRA-Zugang als Umgebungsvariablen (JIRA_API_TOKEN, JIRA_API_KEY, JIRA_EMAIL, JIRA_SITE, JIRA_URL) – Skills und Werkzeuge finden ihn ohne ~/.zshrc.":
    "New sessions, runs and grills get the JIRA access as environment variables (JIRA_API_TOKEN, JIRA_API_KEY, JIRA_EMAIL, JIRA_SITE, JIRA_URL) – skills and tools find it without ~/.zshrc.",
  "„Sandcastle & Grills“ aufgeräumt: ein Eintrag pro Lauf (Sitzung und Worktree zusammen), sortiert nach Stand – „Läuft“, „PR offen“, „Erledigt“ und zugeklappt „Ältere Sitzungen“. Worktree-Space und PR sind per Rechtsklick erreichbar.":
    "“Sandcastle & grills” tidied up: one entry per run (session and worktree together), sorted by where it stands – “Running”, “PR open”, “Done” and, folded, “Older sessions”. The worktree space and the PR are a right-click away.",
  "Gemergte Läufe räumen sich selbst auf: einen Tag nach dem Merge entfernt Hollr den Worktree samt lokalem Branch und schließt die Lauf-Sitzung – nur wenn nichts Ungespeichertes und nichts über den PR hinaus darin liegt.":
    "Merged runs clean up after themselves: a day after the merge Hollr removes the worktree with its local branch and closes the run's session – only when nothing unsaved and nothing beyond the PR is in it.",
  "Läufe mit einem Ticket heißen nach dem Titel ihres PRs, z. B. „PR 3717 · TENDR-1111 Stopps als erster Abschnitt“.":
    "Single-ticket runs are named after their PR's title, e.g. “PR 3717 · TENDR-1111 Stopps als erster Abschnitt”.",
  "Space beenden, Worktree entfernen oder löschen läuft im Hintergrund: Der Dialog schließt sofort, ein Rädchen am Space zeigt, dass Hollr noch arbeitet – du kannst gleich weitermachen.":
    "Ending a space, removing or deleting a worktree runs in the background: the dialog closes at once, a spinner at the space shows Hollr is still at it – you can carry on right away.",
  "Fertige Grills räumen sich selbst auf: Ihr Space schließt sich ein paar Minuten nach dem Ende von selbst (nur der Space, keine Dateien).":
    "Finished grills clean up after themselves: their space closes a few minutes after the end (only the space, no files).",
  "„Sandcastle & Grills“ sammelt auch die Worktrees der Sandcastle-Läufe (TENDR-…, queue-…, batch-…) und Grills, die Hollr vorher übersah.":
    "“Sandcastle & grills” now also collects the worktrees of Sandcastle runs (TENDR-…, queue-…, batch-…) and grills Hollr missed before.",
  "Sandcastle-Läufe heißen nach ihren Tickets und ihrem Pull Request, z. B. „Sandcastle tendr · PR 3772 · TENDR-1128 TENDR-1110“; Rechtsklick oder das PR-Symbol öffnet den PR auf GitHub. Selbst vergebene Namen bleiben.":
    "Sandcastle runs are named after their tickets and pull request, e.g. “Sandcastle tendr · PR 3772 · TENDR-1128 TENDR-1110”; right-click or the PR icon opens the PR on GitHub. Names you gave stay.",
  "Werkzeuge: Liegt der gh-Token im macOS-Schlüsselbund, sagt Hollr das jetzt – samt dem einen Befehl, der es behebt – statt „nicht angemeldet“.":
    "Tools: when the gh token sits in the macOS keychain, Hollr now says so – with the one command that fixes it – instead of “not logged in”.",
  "Sandcastle-Board: Ein Ticket lässt sich in jedem JIRA-Zustand grillen oder auto-grillen – der Abschnitt „Grillen“ mit Rechner und Advisor steht in der Ticket-Ansicht, sobald es ein offenes Grill-Issue und noch keine Story gibt. Der Link „Grillen“, der ungefragt auf dem ersten Rechner startete, ist weg.":
    "Sandcastle board: a ticket can be grilled or auto-grilled in any JIRA status – the ticket view shows the “Grillen” section with machine and advisor as soon as there is an open grill issue and no story yet. The “Grillen” link that started on the first machine without asking is gone.",
  "Updates kommen jetzt auch an, während Hollr im Hintergrund oder versteckt ist – vorher suchte die App nur, solange ihr Fenster zu sehen war.":
    "Updates now also arrive while Hollr is in the background or hidden – before, the app only checked while its window was visible.",
  "Sicherer: Hollr löscht keine Ordner mehr – „Ordner löschen …“ ist weg, ein Space lässt sich nur noch beenden. Worktrees lassen sich weiter entfernen.":
    "Safer: Hollr no longer deletes folders – “Delete folder …” is gone, a space can only be ended. Worktrees can still be removed.",
  "Hollr aktualisiert sich selbst: beim Start und jede Stunde sucht die App nach einer neuen Version, lädt und installiert sie im Hintergrund – „Neu starten“ in der Seitenleiste wechselt sofort, sonst gilt sie ab dem nächsten Start. Einstellungen › Über: automatisch an/aus, jetzt suchen.":
    "Hollr updates itself: at start and every hour the app checks for a new version, downloads and installs it in the background – “Restart” in the sidebar switches right away, otherwise it applies from the next start. Settings › About: automatic on/off, check now.",
  "Maschinen umbenennen: Rechtsklick auf den Server oben in der Seitenleiste oder unter Einstellungen › Server – der neue Name gilt auf allen deinen Geräten.":
    "Rename machines: right-click the server at the top of the sidebar or under Settings › Servers – the new name applies on all your devices.",
  "Bilder aus der Zwischenablage einfügen geht jetzt auch im Terminal: Hollr lädt sie auf den Server und tippt den Pfad ein (omp kann die Zwischenablage dieses Macs nicht lesen).":
    "Pasting images from the clipboard now works in the terminal too: Hollr uploads them to the server and types the path (omp can't read this Mac's clipboard).",
  "Live-Gespräch mit Bluetooth-Kopfhörern: Das Mikrofon hört jetzt auch durchgehend zu – vorher startete es neu, sobald der Kopfhörer auf Telefonie umschaltete, und blieb stumm.":
    "Live conversation with Bluetooth headphones: the microphone now keeps listening – before, it restarted as soon as the headphones switched to their call mode and stayed silent.",
  "Live-Gespräch mit Bluetooth-Kopfhörern: Das Mikrofon startet wieder (vorher „avfaudio error -10875“).":
    "Live conversation with Bluetooth headphones: the microphone starts again (before: “avfaudio error -10875”).",
  "Seitenleiste: Ein Worktree, dessen Projekt versteckt ist, lässt sich wieder an jede Stelle der Liste ziehen.":
    "Sidebar: a worktree whose project is hidden can be dragged to any place in the list again.",
  "Seitenleiste: „Neuer Space“ steht jetzt unten fest über „Sandcastle & Grills“ und „Versteckt“.":
    "Sidebar: “New space” now stays at the bottom, right above “Sandcastle & Grills” and “Hidden”.",
  "Seitenleiste: „Sandcastle & Grills“ steht jetzt unten direkt über „Versteckt“, beide gleich gestaltet.":
    "Sidebar: “Sandcastle & Grills” now sits at the bottom right above “Hidden”, both styled alike.",
  "Sandcastle: Das Board bleibt nicht mehr bei „Tickets laden …“ stehen, wenn auf dem Rechner ein Ordner wie Dokumente oder ein Cloud-Laufwerk nicht antwortet – die Projektsuche überspringt ihn und ist nach höchstens 20 Sekunden fertig.":
    "Sandcastle: the board no longer gets stuck on “Loading tickets …” when a folder like Documents or a cloud drive on the machine doesn't respond – the project search skips it and is done within 20 seconds.",
  "Live-Gespräch: Hollr redet nicht mehr mit sich selbst – „okay“, „danke“, Satzfetzen und das eigene Echo bleiben unbeantwortet, ein einzelnes Wort unterbricht nicht mehr. Kein falsches „Das hat nicht geklappt“ mehr, wenn der Auftrag doch bei omp ankam.":
    "Live conversation: Hollr no longer talks to itself – “okay”, “thanks”, sentence fragments and its own echo get no answer, and a single word no longer interrupts it. No more false “That didn't work” when the task did reach omp.",
  "Live-Gespräch näher an /live: Hollr spricht als ein Assistent in der Ich-Form, omp weiß, dass seine Antwort vorgelesen wird, und antwortet kurz und gesprochen; Zwischenstände bleiben still.":
    "Live conversation closer to /live: Hollr speaks as one assistant in the first person, omp knows its answer is read aloud and answers briefly in spoken words; progress stays silent.",
  "Live-Gespräch wie /live: Fragen und Aufträge gehen an omp, sein Ergebnis wird kurz zusammengefasst vorgelesen. Die Phonon-Stimme lädt sich beim ersten Gespräch von selbst.":
    "Live conversation like /live: questions and tasks go to omp, and its result is read out as a short summary. The Phonon voice downloads itself on the first conversation.",
  "Live als Gespräch: Hollr hört zu, erkennt, wann du fertig bist, antwortet sofort („Moment, ich schau mal nach“), meldet Zwischenstände, liest Rückfragen und Ergebnisse vor und verstummt, wenn du dazwischensprichst. Erkennen und Sprechen laufen auf dem Rechner, das Verstehen auf deinem Server (Claude Haiku über omp). Braucht Hollr 0.61 auf dem Server, sonst startet /live wie bisher.":
    "Live as a conversation: Hollr listens, notices when you're done, answers right away (“One moment, let me check”), reports progress, reads out questions and results, and goes quiet when you talk over it. Recognition and speech run on this computer, the understanding on your server (Claude Haiku via omp). Needs Hollr 0.61 on the server, otherwise /live starts as before.",
  "Helles Terminal: zu blasser Text (hellgrün, graue Pfade, die Eingabe) wird dunkler gezeichnet und ist lesbar.":
    "Light terminal: text that was too faint (light green, grey paths, the input) is drawn darker and readable.",
  "Das Terminal folgt dem Design der App – hell mit hellem Design, und es wechselt mit, wenn sich das Design ändert. Eigene Farben der Programme (omp) bleiben, wie sie sind.":
    "The terminal follows the app's design – light with a light design, and it switches along when the design changes. Programs' own colours (omp) stay as they are.",
  "Chats wie bei ChatGPT: oben in der Seitenleiste zwischen „Spaces“ und „Chats“ umschalten – eine Liste der Chats aller Server mit „Neuer Chat“, Suche, „Angepinnt“ und Heute / Gestern / Letzte 7 Tage / Älter; Anpinnen und Umbenennen per Rechtsklick, gleich auf iPhone und Mac. Braucht Hollr 0.60 auf dem Server.":
    "Chats like ChatGPT: switch between “Spaces” and “Chats” at the top of the sidebar – one list of every server's chats with “New chat”, search, “Pinned” and Today / Yesterday / Last 7 days / Older; pin and rename with a right-click, the same on iPhone and Mac. Needs Hollr 0.60 on the server.",
  "Chats ohne Projekt: eigener Abschnitt „Chats“ in der Seitenleiste – „+“ startet einen omp-Chat in ~/chats auf dem Server, frühere Chats stehen darunter und lassen sich mit einem Klick fortsetzen.":
    "Chats without a project: a “Chats” section of its own in the sidebar – “+” starts an omp chat in ~/chats on the server, earlier chats are listed below and resume with a click.",
  "Sandcastle „Neuer Lauf“: Testserver-Optionen sind gesperrt (mit Grund), wenn das Projekt keine workr-Deploy-Skripte hat; fehlende Commit-Haken stehen vorab im Dialog – der Agent fragt danach nicht mehr.":
    "Sandcastle “New run”: test-server options are locked (with the reason) when the project has no workr deploy scripts; missing commit hooks show in the dialog up front – the agent no longer asks afterwards.",
  "Behoben: Lauf- und Grill-Start scheiterte mit „pane is not an available shell“, wenn die neue Shell beim Start etwas länger brauchte – Hollr wartet jetzt bis zu ~25 s auf sie.":
    "Fixed: starting a run or grill failed with “pane is not an available shell” when the new shell took a little longer to start – Hollr now waits up to ~25 s for it.",
  "Sandcastle: Ansicht „Versionen“ – welches Projekt auf welchem Rechner mit welcher lul-workr-Version läuft, ob der Bereich passt oder die Schleife noch abgezweigt ist; Aktualisieren je Rechner.":
    "Sandcastle: “Versions” view – which project runs on which computer with which lul-workr version, whether the range fits or the loop is still forked; update per computer.",
  "Sandcastle: Jedes eingereihte Ticket gehört genau einem Rechner – Läufe auf Mac und workr ziehen nie dieselben Tickets.":
    "Sandcastle: every queued ticket belongs to exactly one computer – runs on the Mac and workr never pick the same tickets.",
  "Werkzeuge: neues Werkzeug „lul-workr“ – Skills und Sandcastle als ein versioniertes Paket je Rechner; Installieren und Aktualisieren per Knopf, jeder Skill liegt danach genau einmal vor.":
    "Tools: new tool “lul-workr” – skills and Sandcastle as one versioned package per computer; install and update at a tap, afterwards every skill exists exactly once.",
  "Sandcastle einrichten: geklont wird so, wie der Rechner GitHub erreicht (SSH, wenn seine Projekte SSH nutzen) – sonst scheiterte später jedes Holen am Passwort.":
    "Sandcastle setup: clones the way the computer reaches GitHub (SSH when its projects use SSH) – otherwise every later fetch failed asking for a password.",
  "Sandcastle: „Maschine wechseln“ im Lauf-Panel – die Warteschlange zieht auf einen anderen Rechner um; fehlt dort das Projekt, richtet das Board es ein (klonen, lokale Dateien nach Bestätigung kopieren, Abhängigkeiten, Prüfliste).":
    "Sandcastle: “Switch machine” in the run panel – the queue moves to another computer; if the project is missing there, the board sets it up (clone, copy local files after you confirm, dependencies, checklist).",
  "Sandcastle: Der Grill-Stand stimmt – fertig gegrillt, sobald Story und Kinder auf GitHub stehen; laufende Grills zeigen ihren Schritt aus dem Ablauf-Log, sonst „Stand unbekannt“ statt geratener Zahlen.":
    "Sandcastle: the grill state is right – grilled as soon as the story and its children are on GitHub; running grills show their step from the flow log, otherwise “state unknown” instead of guessed numbers.",
  "Sandcastle: Issues, die auf etwas anderes als ein Issue warten (etwa ein Release), gelten als blockiert und werden nicht mehr in Läufe genommen.":
    "Sandcastle: issues waiting on something other than an issue (a release, say) count as blocked and are no longer taken into runs.",
  "Sandcastle: Lauf-Panel und Lauf-Leiste zeigen den Lauf je Kind-Issue – Runde mit Planer, Kinder bauen und Merge, „3/9 gemergt“ je Story und jedes Kind mit seinem Stand.":
    "Sandcastle: run panel and run dock show the run per child issue – the round with planner, building children and merge, “3/9 merged” per story and every child with its state.",
  "Sandcastle: sichtbar, was gerade läuft – „Implementer an #3605 · Code-Review an #3604“, mit „seit …“ an den laufenden Kindern.":
    "Sandcastle: see what runs right now – “Implementer on #3605 · Code review on #3604”, with “since …” on running children.",
  "Sandcastle auf dem iPhone: Lauf-Leiste als Blatt mit wischbaren Story-Chips, Lauf-Panel im Vollbild.":
    "Sandcastle on the iPhone: the run dock as a sheet with swipeable story chips, the run panel full screen.",
  "Suche (⌘K) merkt sich die letzte Eingabe – markiert, sodass Tippen eine neue beginnt; × im Feld löscht sie.":
    "Search (⌘K) keeps your last query – selected, so typing starts a new one; × in the field clears it.",
  "Spaces: was Hollr für Sandcastle-Läufe und Grills öffnet, steht in einer eigenen Gruppe „Sandcastle & Grills“.":
    "Spaces: what Hollr opens for Sandcastle runs and grills sits in its own group “Sandcastle & grills”.",
  "Grillen holt vorher den neuesten Stand in den Hauptordner (nur Vorspulen, eigene Änderungen bleiben); klappt das nicht, sagt das Board warum.":
    "Grilling first brings the main checkout up to date (fast-forward only, your changes stay); if that fails, the board says why.",
  "Spaces: *4 ↑1 ↓29 erklärt sich beim Darüberfahren – geänderte Dateien, nicht gepushte Commits, Commits hinter dem Server.":
    "Spaces: hover *4 ↑1 ↓29 for what it means – changed files, unpushed commits, commits behind the server.",
  "Plugins bleiben offen: Wer vom Sandcastle-Board in einen Chat wechselt und zurück, findet es genau so wieder – Filter, geöffnetes Ticket, Scrollstand.":
    "Plugins stay open: switching from the Sandcastle board to a chat and back finds it exactly as you left it – filters, open ticket, scroll position.",
  "Sandcastle: Läufe ohne Ablauf-Log zeigen keinen geratenen Schritt mehr (bisher hing er auf „Vorprüfung“), sondern was der Agent zuletzt geschrieben hat und gerade tut.":
    "Sandcastle: runs without a flow log no longer show a guessed step (it used to stick at “Pre-check”), but what the agent last wrote and is doing now.",
  "Sandcastle: neue Läufe-Ansicht – je Rechner ein klarer Status, rechts „Was passiert gerade“ als Zeitleiste von Start bis Bericht, deutlicher Hinweis, wenn der Lauf auf deine Antwort wartet.":
    "Sandcastle: new runs view – a clear status per machine, on the right “What's happening” as a timeline from start to report, a clear note when the run waits for your answer.",
  "Sandcastle: „Neuer Lauf“ stellt alles ein – Agent und Modell, Parallelität, Ziel-Branch, Batch oder einzeln, Testserver und Testanweisung – mit Vorschau des genauen Befehls; der Agent fragt danach nichts mehr.":
    "Sandcastle: “New run” sets everything – agent and model, parallelism, target branch, batch or one by one, test server and test instructions – with a preview of the exact command; the agent asks nothing afterwards.",
  "Sandcastle: Tickets direkt aus ihrer Seitenleiste in einen Lauf einreihen, nach vorne holen oder herausnehmen.":
    "Sandcastle: queue tickets into a run right from their side panel, move them to the front or take them out.",
  "Sandcastle: echter Fortschritt aus dem Ablauf-Log von skippr – welche Rolle gerade an welchem Ticket arbeitet.":
    "Sandcastle: real progress from skippr's flow log – which role is working on which ticket right now.",
  "Behoben: Ein Ticket aus der Suche oder einem Link öffnet sich im Board auch ein zweites Mal, nachdem du es geschlossen hast.":
    "Fixed: a ticket from search or a link opens on the board again after you closed it.",
  "Sandcastle: Läufe starten auch in Projekten, deren Schleife die Warteschlange noch nicht kennt – mit den eingereihten Tickets als feste Liste; „▷ Lauf starten“ direkt in der Rechnerzeile der Lauf-Leiste.":
    "Sandcastle: runs also start in projects whose loop doesn't know the queue yet – with the queued tickets as a fixed list; “▷ Start run” right in the machine's row of the run dock.",
  "Hollrs Tastenkürzel (⌘K, ⌘1, ⌘N, ⌘, …) funktionieren auch, während ein Plugin wie das Sandcastle-Board den Fokus hat.":
    "Hollr's shortcuts (⌘K, ⌘1, ⌘N, ⌘, …) also work while a plugin like the Sandcastle board has the focus.",
  "Suche (⌘K) findet Tickets: JIRA-Schlüssel, #Issue-Nummern oder Wörter aus dem Titel – ↩ öffnet das Ticket im Sandcastle-Board.":
    "Search (⌘K) finds tickets: JIRA keys, #issue numbers or words from the title – ↩ opens the ticket on the Sandcastle board.",
  "Übersicht: „Läuft gerade“ links und startet mit „Arbeitet“, „Braucht dich“ rechts.":
    "Overview: “Running now” on the left and starting with “Working”, “Needs you” on the right.",
  "Tickets (z. B. TENDR-1037) und Issues/PRs (#3575) in Chat und Terminal sind klickbar – öffnet das Sandcastle-Board direkt auf dem Ticket, ohne Board die GitHub- bzw. JIRA-Seite.":
    "Tickets (e.g. TENDR-1037) and issues/PRs (#3575) in chat and terminal are clickable – opens the Sandcastle board right on the ticket, without a board the GitHub or JIRA page.",
  "Übersicht: „Zuletzt“ statt „Alle“ – alle Agenten in einer Liste, wer zuletzt etwas gemeldet hat, steht oben; arbeitende zeigen, seit wann sie arbeiten.":
    "Overview: “Recent” instead of “All” – every agent in one list, the one that reported last on top; working ones show for how long they've been at it.",
  "Behoben: Auch omp-Sitzungen, die schon vor der herdr-Anbindung liefen, zeigen jetzt, dass sie arbeiten – Hollr liest es aus ihrem Fenstertitel.":
    "Fixed: omp sessions that were already running before herdr's hookup now show that they're working too – Hollr reads it from their window title.",
  "Behoben: Sitzungen auf Servern standen immer auf „bereit“, auch während sie arbeiteten – Hollr richtet beim Aktualisieren jetzt die herdr-Anbindung für omp, Claude Code und Codex ein.":
    "Fixed: sessions on servers always showed “ready”, even while working – updating Hollr now sets up herdr's hookup for omp, Claude Code and Codex.",
  "Sandcastle: Läufe als Leiste unter dem Ticket-Board – je Rechner die Tickets in Lauf-Reihenfolge, Karten hineinziehen, umsortieren, „Neuer Lauf“ mit Rechner, Ziel-Branch und Tickets, „Lauf stoppen“.":
    "Sandcastle: runs as a dock under the ticket board – per machine the tickets in run order, drag cards in, reorder, “New run” with machine, target branch and tickets, “Stop run”.",
  "Behoben: Ältere Grills zeigten „Schritt 1/7“, obwohl sie fast fertig waren – Schritte, die die Statusdatei nicht nennt, zählen als erledigt, wenn ein späterer erledigt ist.":
    "Fixed: older grills showed “step 1/7” although they were nearly done – steps the status file doesn't mention count as done when a later one is.",
  "Plugins verbinden sich selbst neu, wenn ihr Dienst auf dem Rechner neu gestartet wurde – kein „Load failed“ mehr, kein Wiederöffnen nötig.":
    "Plugins reconnect by themselves when their service on the machine was restarted – no more “Load failed”, no reopening needed.",
  "Einstellungen › Integrationen: JIRA-Zugang einmal eintragen – Hollr prüft ihn und hinterlegt ihn auf allen gekoppelten Rechnern (nur dort, nie in der App).":
    "Settings › Integrations: enter JIRA access once – Hollr checks it and stores it on every paired machine (only there, never in the app).",
  "Sandcastle-Board: Tickets grillen oder auto-grillen – auf dem Rechner deiner Wahl. Jeder Grill ist eine normale Sitzung in Hollr; das Board zeigt Fortschritt und „wartet auf dich“, auch für von Hand gestartete Grills.":
    "Sandcastle board: grill or auto-grill tickets – on the machine of your choice. Every grill is a normal Hollr session; the board shows progress and “waiting for you”, also for grills started by hand.",
  "Chat-Menü › „Im Board zeigen“ bei Grill-Sitzungen springt zur Karte im Sandcastle-Board.":
    "Chat menu › “Show on board” on grill sessions jumps to the card on the Sandcastle board.",
  "Plugins anpinnen: angepinnte Plugins stehen direkt oben in der Seitenleiste.":
    "Pin plugins: pinned plugins sit right at the top of the sidebar.",
  "Behoben: Das Sandcastle-Board zeigte neue Labels nicht – über die Hollr-Verbindung gestartet, fehlte dem Plugin die GitHub-Anmeldung. „Neu laden“ holt jetzt alles neu.":
    "Fixed: the Sandcastle board didn't show new labels – started over the Hollr connection, the plugin lacked the GitHub login. “Reload” now fetches everything again.",
  "„Plugins“ in der Seitenleiste öffnet direkt das zuletzt genutzte Plugin; der Pfeil zurück führt zur Übersicht.":
    "“Plugins” in the sidebar opens the plugin you used last; the back arrow leads to the overview.",
  "Plugins übernehmen das Farbschema von Hollr samt Hell/Dunkel – auch beim Umschalten, während das Plugin offen ist.":
    "Plugins follow Hollr's colour theme including light/dark – also when you switch while the plugin is open.",
  "Sandcastle-Plugin 2: Schnellfilter (/ – l:label @person s:story #nr), „JIRA-Link“ für das Team, Warteschlange je Rechner, Fortschritt und Einstellungen jedes Laufs, Deploy/Video/Branch an den Karten.":
    "Sandcastle plugin 2: quick filter (/ – l:label @person s:story #nr), “JIRA link” for the team, a queue per machine, progress and settings of every run, deploy/video/branch on the cards.",
  "Neue Ansicht „Läufe“: welche Sandcastle-Läufe auf welchem Rechner laufen – auch von Hand gestartete –, mit den Logs jedes Tickets live.":
    "New view “Runs”: which Sandcastle runs are going on which machine – also ones started by hand – with every ticket's logs live.",
  "Behoben: „Keine Verbindung“ obwohl das Terminal lief – bei vielen offenen Chats und Terminals nahm der Server keine weitere Sitzung an. Hollr öffnet dann eine zweite Verbindung.":
    "Fixed: “No connection” while the terminal kept working – with many open chats and terminals the server refused another session. Hollr now opens a second connection.",
  "Dieselben Rechner auf allen Geräten: wird ein Rechner auf dem iPhone oder einem anderen Mac gekoppelt, koppelt sich Hollr hier selbst damit; Entfernen gilt für alle Geräte.":
    "The same machines on every device: when a machine is paired on the iPhone or another Mac, Hollr pairs with it here by itself; removing applies to all devices.",
  "Prompt-Bausteine und das Diktat-Vokabular sind auf allen Geräten gleich.":
    "Prompt snippets and the dictation vocabulary are the same on every device.",
  "Behoben: Spaces ziehen nahm versteckte Spaces aus der gemerkten Reihenfolge.":
    "Fixed: dragging spaces took hidden spaces out of the remembered order.",
  "Hollr in der Menüleiste: „Zugeklappt wach bleiben“ hält das MacBook auch auf Akku mit geschlossenem Deckel wach – vom iPhone erreichbar. Einmal Admin-Passwort; unter 20 % Akku und beim Beenden von Hollr darf es wieder schlafen.":
    "Hollr in the menu bar: “Stay awake when closed” keeps the MacBook awake with the lid closed, also on battery – reachable from the iPhone. Admin password once; below 20 % battery and when Hollr quits it may sleep again.",
  "„Braucht dich“, gesehene Ergebnisse, „Als ungelesen markieren“, „Meine Sitzungen“ und die Reihenfolge von Spaces, Worktrees und Tabs merkt sich jetzt der Server – Mac und iPhone zeigen dasselbe.":
    "“Needs you”, seen results, “Mark as unread”, “My sessions” and the order of spaces, worktrees and tabs are now kept on the server – Mac and iPhone show the same.",
  "Versteckte Spaces: unten in der Seitenleiste unter „Versteckt“ aufklappen, ohne sie zurückzuholen. Per Ziehen oder Klick zurückholen oder beenden; ein Space, den du auf „Versteckt“ ziehst, verschwindet aus der Liste.":
    "Hidden spaces: expand them at the bottom of the sidebar under “Hidden” without bringing them back. Bring them back or end them by dragging or a click; a space you drag onto “Hidden” leaves the list.",
  "Was versteckt ist, merkt sich jetzt der Server – Mac und iPhone zeigen immer dieselben Spaces.":
    "The server now remembers what is hidden – Mac and iPhone always show the same spaces.",
  "Der Chat bleibt nicht mehr stehen, während das Terminal weiterläuft, und „Arbeitet …“ verschwindet, wenn der Agent wirklich fertig ist (auch nach einem Absturz).":
    "The chat no longer freezes while the terminal keeps going, and “Working …” goes away once the agent is really done (also after a crash).",
  "Terminal: die Übersichtsleiste hängt nicht mehr und kostet weniger Verbindung, Sprung zu Notizen trifft die richtige Stelle, Kopieren über den Rand klappt auch mit Emoji.":
    "Terminal: the overview bar no longer hangs and uses less connection, jumping to notes lands in the right place, copying past the edge works with emoji too.",
  "Behoben: graue „Wird gesendet“-Blasen, die nie verschwanden, Chat oben statt unten nach dem Terminal, „↓ Neu“ ohne Neues, eingefrorene Ansichten nach dem Ruhezustand.":
    "Fixed: grey “sending” bubbles that never went away, the chat at the top instead of the bottom after the terminal, “↓ New” with nothing new, frozen views after sleep.",
  "Sitzungen, deren Verlauf ein abgeschnittenes Emoji enthält, laden im Chat wieder – auf dem iPhone blieb der Chat dann leer.":
    "Sessions whose history contains a cut-off emoji load in the chat again – on the iPhone the chat stayed empty.",
  "Neu: Plugins. Ein Server-Plugin bringt seine eigene Oberfläche mit, Hollr zeigt sie in der Seitenleiste unter „Plugins“. Auf dem Server einschalten mit: hollr plugin link <ordner>":
    "New: plugins. A server plugin brings its own interface; Hollr shows it in the sidebar under “Plugins”. Turn one on on the server with: hollr plugin link <folder>",
  "Erstes Plugin „Sandcastle“: Issue-Board eines lul-workr-Projekts mit Warteschlange zum Ziehen und einer Ansicht für Sandcastle-Läufe.":
    "First plugin “Sandcastle”: an issue board for a lul-workr project with a drag-and-drop queue and a view of Sandcastle runs.",
  "Worktrees in der Seitenleiste lassen sich per Ziehen umsortieren. Die Reihenfolge bleibt auf diesem Mac.":
    "Worktrees in the sidebar can be reordered by dragging. The order stays on this Mac.",
  "Doppelklick auf einen Space öffnet den Space selbst. Ein Klick bleibt beim zuletzt offenen Tab.":
    "Double-clicking a space opens the space itself. One click still returns to the tab you last had open.",
  "Vorlesen-Leiste an der Markierung: ✕ oder ein Klick daneben blendet sie aus. Dieselbe Markierung holt sie nicht zurück.":
    "The read-aloud bar on a selection: ✕ or a click beside it hides it. The same selection does not bring it back.",
  "„Worktrees einklappen“ zeigt einen Pfeil statt des abgeschnittenen Icon-Namens":
    "“Collapse worktrees” shows an arrow instead of the clipped icon name",
  "Der blaue Punkt (fertig) verschwindet, sobald du das Fenster offen hattest. Ein neues Ergebnis danach setzt ihn wieder.":
    "The blue dot (finished) goes away once you had that window open. A new result afterwards brings it back.",
  "Space aus der Liste nehmen oder schließen blendet auch seine offene Session aus. Die Session selbst läuft weiter, wenn du sie nur aus der Liste nimmst.":
    "Removing a space from the list or closing it also leaves its open session. The session keeps running when you only take the space off the list.",
  "Rechtsklick wie in herdr: Umbenennen, Gruppe schließen, Worktree öffnen (alle Checkouts, Tippen filtert) und Worktrees einklappen":
    "Right-click like herdr: rename, close group, open worktree (every checkout, typing filters) and collapse worktrees",
  "Übersicht: ✕ blendet die Meldung aus. Die Sitzung läuft weiter. Beenden geht nur noch über das Menü der Karte.":
    "Overview: ✕ hides the notice. The session keeps running. Ending it is only in the card's menu.",
  "Neuer Space unten in der Seitenleiste: öffnet ein Terminal, die Beschriftung folgt dem Ordner, sobald du das Projekt wechselst":
    "New space at the bottom of the sidebar: opens a terminal, the label follows the folder as soon as you change project",
  "Rechtsklick auf einen Space zeigt nur noch die Aktionen – die Sitzungsliste ist weg, die Tabs bleiben in der Leiste":
    "Right-clicking a space shows only the actions – the session list is gone, the tabs stay in the bar",
  "Neuer Worktree direkt im Rechtsklick eines Space: Branch-Name, Enter – der Worktree entsteht und omp startet darin":
    "New worktree straight from a space's right-click: branch name, Enter – the worktree is created and omp starts in it",
  "Jeder Space merkt sich seinen Tab: Zurück aus einem anderen Space landest du wieder auf dem Tab, den du dort zuletzt offen hattest – auch nach einem Neustart":
    "Every space remembers its tab: coming back from another space lands on the tab you last had open there – also after a restart",
  "Git-Stand sofort aktuell: pull, fetch, commit oder checkout – auch in einem normalen Terminal oder außerhalb von Hollr – zeigen ↑/↓ und Änderungen nach wenigen Sekunden":
    "Git state up to date right away: pull, fetch, commit or checkout – also in a plain terminal or outside Hollr – show ↑/↓ and changes within seconds",
  "Letzte Sitzung eines Space lässt sich schließen – der Space bleibt mit einem leeren Terminal; scheitert das Schließen, siehst du warum":
    "The last session of a space can be closed – the space stays with an empty terminal; if closing fails, you see why",
  "Space schließen mit Worktrees: der Dialog zeigt, welche Worktree-Spaces mit schließen; Spaces mit gelöschtem Ordner sind markiert und lassen sich schließen":
    "Closing a space with worktrees: the dialog shows which worktree spaces close with it; spaces whose folder was deleted are marked and can be closed",
  "Terminal-Links öffnen genau die angezeigte Adresse: lange umgebrochene URLs vollständig, localhost auf diesem Mac unverändert, bei entfernten Servern zeigt der Dialog die Tunnel-Adresse; Emoji verschieben die Zeile nicht mehr":
    "Terminal links open exactly the address shown: long wrapped URLs in full, localhost on this Mac unchanged, for remote servers the dialog shows the tunnel address; emoji no longer shift the line",
  "Neue Sitzung: statt endloser Platzhalter ein Startbild mit Agent und Version, Modell, Kontext, Ordner, Branch, MCP-Status, Update-Hinweis und ersten Schritten – vorher hing der Chat, bis das erste Wort fiel":
    "New session: instead of endless placeholders a start screen with agent and version, model, context, folder, branch, MCP status, update hint and first steps – the chat used to hang until the first word",
  "Git-Verlauf zeigt auch Remote-Branches (abschaltbar), lange Branch-Namen werden gekürzt":
    "Git history also shows remote branches (can be turned off), long branch names are shortened",
  "Seitenbereich, Git-Tab und Chat/Terminal bleiben, wie du sie zuletzt hattest, auch beim Wechsel von Space oder Worktree":
    "Side panel, git tab and chat/terminal stay as you last had them, also when switching space or worktree",
  "iPhone-App im neuen Design: Übersicht mit „Braucht dich“ und „Läuft gerade“ (Alle / Arbeitet / Neu), „neues Ergebnis“ in Blau, flache Werkzeugschritte, Modell und Kontext im Eingabefeld, Linien-Icons, helles Thema „Hollr Hell“":
    "iPhone app in the new design: overview with “Needs you” and “Running now” (All / Working / New), “new result” in blue, flat tool steps, model and context in the composer, line icons, light theme “Hollr Light”",
  "Dialoge, Menüs, App-Sperre, Dateivorschau und Vorlese-Leiste im neuen Overlay-Stil; „Nachfragen“ (⌘⇧K) zu markiertem Text":
    "Dialogs, menus, app lock, file preview and read-aloud bar in the new overlay style; “Ask about it” (⌘⇧K) for selected text",
  "Neuer Chat mit Kontext (⌘⇧L, ⋯, ⌘K): ein leerer Chat im Tab neben der Session, der ihren Verlauf im Hintergrund kennt – ein normaler Chat ohne Sonderfenster; ⋯ › Zurücksetzen und Ergebnis in den Hauptchat":
    "New chat with context (⌘⇧L, ⋯, ⌘K): an empty chat in a tab next to the session that knows its history in the background – an ordinary chat, no extra window; ⋯ › Reset and Result to the main chat",
  "Linien-Icons überall statt Emoji-Zeichen": "Line icons everywhere instead of emoji glyphs",
  "Ruhigere Oberfläche: Server-Wechsel in der Seitenleiste, ⌘K sucht Sessions, Spaces und Befehle (Eingabe fokussieren jetzt ⌘J); keine Kopfzeile mehr – die Werkzeuge sitzen in der Tab-Leiste, Modell und Kontext im Eingabefeld, eine offene Frage hängt über dem Eingabefeld":
    "Calmer interface: server switch in the sidebar, ⌘K searches sessions, spaces and commands (focus input is now ⌘J); no header any more – the tools sit in the tab bar, model and context in the composer, an open question hangs above the composer",
  "Status: „neues Ergebnis“ in Blau statt „fertig“, die Übersicht zeigt „Läuft gerade“ mit Filter Alle / Arbeitet / Neu; Linien-Icons und besser lesbarer gedimmter Text":
    "Status: “new result” in blue instead of “done”, the overview shows “Running now” with an All / Working / New filter; line icons and more legible dim text",
  "Nebengespräch im eigenen Fenster: Chat, Terminal, Live und alles andere – bezogen auf die Haupt-Session, ohne sie zu stören; „↺ Zurücksetzen“ startet es neu vom aktuellen Stand, das Ergebnis geht als Entwurf in den Hauptchat":
    "Side conversation in its own window: chat, terminal, live and everything else – about the main session without disturbing it; “↺ Reset” restarts it from the current state, the result goes into the main chat as a draft",
  "Live auf demselben Mac wie der Server hört und spricht wieder – die App hängte sich an die BlackHole-Geräte des Servers":
    "Live on the same Mac as the server hears and speaks again – the app attached itself to the server's BlackHole devices",
  "Im Chat suchen (⌘F): alle Treffer markiert, ↑/↓ bzw. ⌘G, auch in zugeklappten Karten; rechts eine Übersicht des Chats mit den Fundstellen – klicken oder ziehen zum Scrollen (⋯ › Übersicht)":
    "Search the chat (⌘F): all hits highlighted, ↑/↓ or ⌘G, also inside folded cards; on the right an overview of the chat with the hits – click or drag to scroll (⋯ › Overview)",
  "Pfade öffnen: Dateipfade im Chat (Klick) und im Terminal (⌘-Klick) öffnen eine Vorschau – Bilder mit Zoom, Code an der richtigen Zeile, Ordner zum Durchklicken; mit „Pfad kopieren“ und „Im Git-Panel öffnen“":
    "Open paths: file paths in the chat (click) and terminal (⌘-click) open a preview – images with zoom, code at the right line, folders to browse; with “Copy path” and “Open in the git panel”",
  "Nebengespräch: neben einer Session über sie reden (Live mit omp, ⌘⇧L), ohne sie zu stören – eine schreibgeschützte Abzweigung im Seitenbereich, das Ergebnis auf Wunsch als Entwurf zurück in den Hauptchat":
    "Side conversation: talk about a session next to it (live with omp, ⌘⇧L) without disturbing it – a read-only fork in the side panel, the result optionally as a draft back in the main chat",
  "Vorlesen: Die Leiste zeigt den gelesenen Text (Zusammenfassung oder Original) und bleibt offen, bis du sie schließt – mit Tempo (0,7–1,6×), „Nochmal“, Wechsel zwischen Original und Zusammenfassung und ⚙ zu den Einstellungen":
    "Read aloud: the panel shows the text being read (summary or original) and stays open until you close it – with speed (0.7–1.6×), “Again”, switching between original and summary, and ⚙ to the settings",
  "Zusammenfassung vorlesen: neben markiertem Text oder mit ⌘⌥⇧S fasst omp auf dem Server zusammen (Modell und Konto unter Einstellungen › Vorlesen) – danach ist das Original einen Klick entfernt":
    "Read a summary aloud: next to selected text or with ⌘⌥⇧S omp summarizes on the server (model and account in Settings › Read aloud) – the original is one click away afterwards",
  "Terminal: Eine Markierung bleibt stehen, wenn du die Maus danach bewegst – vorher verschwand sie sofort":
    "Terminal: a selection stays when you move the mouse afterwards – it used to vanish at once",
  "Terminal: Wird eine Session schon woanders angezeigt (iPhone, zweites Fenster, hängende Verbindung), übernimmt die neue Ansicht – statt „already has an attached client“":
    "Terminal: when a session is already shown elsewhere (iPhone, a second window, a stale connection), the new view takes over – instead of “already has an attached client”",
  "Phonon 40m ohne Hugging Face: ein Klick auf „Laden“ unter Einstellungen › Vorlesen holt das Modell (148 MB, Deutsch, Englisch, Französisch, Spanisch, Portugiesisch) – kein Konto, kein Token; über 100 Stimmen sind dabei":
    "Phonon 40m without Hugging Face: one click on “Download” in Settings › Read aloud fetches the model (148 MB, German, English, French, Spanish, Portuguese) – no account, no token; over 100 voices included",
  "Vorlesen: Text im Chat oder Terminal markieren und „Vorlesen“ tippen (⌘⇧S) – mit Phonon 40m auf dem Gerät, bis dahin mit der macOS-Stimme; Einstellungen › Vorlesen":
    "Read aloud: select text in the chat or terminal and tap “Read aloud” (⌘⇧S) – with Phonon 40m on the device, until then with the macOS voice; Settings › Read aloud",
  "Warten auf Hintergrund-Jobs zeigt, worauf: Absicht, Jobs, Laufzeit – und wenn fertig, wie lange es gedauert hat":
    "Waiting on background jobs shows what for: intent, jobs, runtime – and when done, how long it took",
  "Ruhigerer Statusblock über dem Eingabefeld: was der Agent gerade tut, die aktuelle Aufgabe mit Phase, Hintergrund-Jobs mit Absicht und Laufzeit":
    "A calmer status block above the composer: what the agent does right now, the current task with its phase, background jobs with intent and runtime",
  "Bash-Karten zeigen den Ordner, wenn der Befehl außerhalb des Projekts lief; Grep-Bereiche lesbar statt mit Semikolons":
    "Bash cards show the folder when the command ran outside the project; grep scopes readable instead of semicolon-separated",
  "Claude Code im Chat: der ganze Verlauf statt nur des Bildschirms – Fragen, Freigaben und der Ordner-Check als Karten zum Antippen":
    "Claude Code in the chat: the whole conversation instead of just the screen – questions, permission prompts and the folder check as cards to tap",
  "Änderungen als echte Diffs mit Zeilennummern und Syntaxfarben; lange Diffs klappen ein":
    "Changes as real diffs with line numbers and syntax colours; long diffs fold",
  "TODO-Listen im Verlauf: jede Änderung als kompakte Zeile, die neueste offen, Erledigtes durchgestrichen":
    "TODO lists in the conversation: every change as a compact line, the newest open, done items struck through",
  "Grep mit Fundstellen, Dateilisten, Subagenten mit ihrer Antwort, Websuche mit Links, Bash mit mehr Ausgabe und Kopierknöpfen":
    "Grep with matching lines, file lists, subagents with their answer, web search with links, bash with more output and copy buttons",
  "Antworten mit Syntax-Highlighting, Kopierknopf an jedem Codeblock und besseren Tabellen":
    "Answers with syntax highlighting, a copy button on every code block and better tables",
  "Statuszeile sagt „Wartet auf dich“, solange der Agent auf dich wartet – die Arbeitszeit zählt ohne diese Wartezeit":
    "The status line says “Waiting for you” while the agent waits for you – working time no longer counts that wait",
  "Git-Stand in Seitenleiste und Spaces aktualisiert sich nach git pull, Commit oder Checkout – nach Aktivität in einer Session binnen Sekunden, sonst spätestens nach 30 s":
    "Git state in the sidebar and spaces updates after git pull, commit or checkout – within seconds after activity in a session, otherwise within 30 s",
  "Terminal: Beim Markieren über den oberen oder unteren Rand ziehen scrollt die Session mit – die ganze Auswahl landet in der Zwischenablage":
    "Terminal: dragging a selection past the top or bottom edge scrolls the session along – the whole selection goes to the clipboard",
  "iPhone: Das Terminal scrollt leichter – feinere Schritte, und ein schneller Wisch läuft mit Schwung aus":
    "iPhone: the terminal scrolls more easily – finer steps, and a quick flick glides on",
  "iPhone: Powerline- und Nerd-Font-Zeichen in Shell-Prompts werden im Terminal richtig gezeichnet":
    "iPhone: Powerline and Nerd Font characters in shell prompts are drawn properly in the terminal",
  "Terminal: Shift+Enter macht in omp und Claude Code eine neue Zeile, statt abzuschicken":
    "Terminal: Shift+Enter makes a new line in omp and Claude Code instead of sending",
  "Terminal: Powerline- und Nerd-Font-Zeichen in Shell-Prompts (Pfeile, Branch-Symbol) werden richtig gezeichnet statt als Kästchen":
    "Terminal: Powerline and Nerd Font characters in shell prompts (arrows, branch symbol) are drawn properly instead of as boxes",
  "Die Seitenleiste zeigt nur den Rechner, den du oben in den Server-Tabs gewählt hast – auch auf der Übersicht bleibt er gewählt":
    "The sidebar shows only the machine you picked in the server tabs at the top – it stays picked on the overview too",
  "Server-Tabs oben: zwischen deinen Rechnern wechseln – mit Verbindungspunkt, „Braucht dich“-Zähler und ⌘⌥1…9; ein Klick öffnet die zuletzt genutzte Session dort":
    "Server tabs at the top: switch between your machines – with connection dot, “Needs you” count and ⌘⌥1…9; a click opens the session you last used there",
  "Tabs per Drag & Drop umsortieren – Server-Tabs und Session-Tabs (die Reihenfolge gilt in Hollr)":
    "Reorder tabs by drag & drop – server tabs and session tabs (the order applies in Hollr)",
  "Der Space ist jetzt der erste Tab – die Tab-Leiste bleibt auch in der Space-Ansicht stehen":
    "The space is now the first tab – the tab bar stays in the space view too",
  "Live läuft weiter, wenn du Tab oder Session wechselst – die Live-Pille in der Seitenleiste zeigt Zustand, Mikro und Auflegen; Tabs, Server und Seitenleiste markieren, wo gesprochen wird":
    "Live keeps running when you switch tab or session – the live pill in the sidebar shows state, mic and hang up; tabs, servers and sidebar mark where the call is",
  "Live merkt eine abgerissene Verbindung („Verbindung verloren“, neu verbinden) und folgt dem Wechsel von Mikrofon und Lautsprecher (AirPods, Bildschirm)":
    "Live notices a dropped connection (“Connection lost”, reconnect) and follows microphone and speaker changes (AirPods, display)",
  "Neue Einstellung „Kopfhörer: Mikrofon immer an“ – du kannst omp dann jederzeit unterbrechen":
    "New setting “Headphones: mic always on” – you can then interrupt omp any time",
  "Uhrzeiten im Chat und eine Zeitleiste über dem Terminal: wann du was geschrieben hast und wann omp geantwortet hat":
    "Times in the chat and a time strip above the terminal: when you wrote what and when omp answered",
  "Terminal-Modus ohne doppelte TODO-Liste und Statuszeile; „Session / Eigene Shell“ und Zen-Modus merkt sich jede Session":
    "Terminal mode without the duplicate TODO list and status line; every session remembers “Session / Own shell” and zen mode",
  "Space-Ansicht frei anordnen: Spalten ziehen, einklappen (⌘\\), Liste und Detail nebeneinander oder untereinander":
    "Arrange the space view freely: drag columns, collapse them (⌘\\), list and detail side by side or stacked",
  "Aus der Seitenleiste genommene Spaces verschwinden auch aus der Übersicht – bis sie dich brauchen":
    "Spaces removed from the sidebar also disappear from the overview – until they need you",
  "Eine neue omp-Session zeigt nicht mehr den Chat einer anderen Session im selben Ordner (braucht hollr 0.33 auf dem Server)":
    "A new omp session no longer shows the chat of another session in the same folder (needs hollr 0.33 on the server)",
  "Live: nach dem Stummschalten hört omp wieder zu – auch wenn die Stummschaltung in omp selbst (Leertaste) aufgehoben wurde; bisher blieb das Mikrofon stumm, obwohl „hört zu“ angezeigt wurde":
    "Live: omp listens again after muting – also when it was unmuted in omp itself (Space); so far the mic stayed silent although “listening” was shown",
  "Tabs schließen: ✕ am Tab, Mittelklick oder Rechtsklick › Schließen – Sessions mit Agent nach Rückfrage":
    "Close tabs: ✕ on the tab, middle click or right-click › Close – sessions with an agent after asking",
  "„Braucht dich“: eine fertige Session gilt als gesehen, sobald du sie öffnest – Fragen bleiben, bis sie beantwortet sind":
    "“Needs you”: a finished session counts as seen as soon as you open it – questions stay until answered",
  "Mac: ein Klick auf eine Mitteilung öffnet jetzt wirklich die Session, um die es geht":
    "Mac: clicking a notification now really opens the session it is about",
  "Jede Session merkt sich Chat oder Terminal – beim Wechsel der Tabs und nach einem Neustart":
    "Every session remembers chat or terminal – when switching tabs and after a restart",
  "Terminal wie Ghostty: markieren kopiert sofort, „Auswahl kopiert“ bestätigt es – ohne Füll-Leerzeichen und Rand der Oberfläche":
    "Terminal like Ghostty: selecting copies right away, “Selection copied” confirms it – without the interface’s padding and margin",
  "Terminal: Text markieren und mit ⌘C kopieren geht jetzt auch in omp, Claude und anderen Vollbild-Programmen – ⌥-Klick geht an das Programm":
    "Terminal: selecting text and copying with ⌘C now also works in omp, Claude and other full-screen programs – ⌥-click goes to the program",
  "Tabs umbenennen: Doppelklick auf einen Tab (oder Rechtsklick › Umbenennen) – der Name gilt auch in herdr":
    "Rename tabs: double-click a tab (or right-click › Rename) – the name applies in herdr too",
  "Seitenleiste breiter oder schmaler ziehen – am rechten Rand; Doppelklick setzt sie zurück":
    "Drag the sidebar wider or narrower – at its right edge; double-click resets it",
  "Klick auf eine Mitteilung holt Hollr nach vorn und öffnet genau diese Session":
    "Clicking a notification brings Hollr to the front and opens exactly that session",
  "Seitenleiste breiter / schmaler": "Sidebar wider / narrower",
  "Ziehen: Breite ändern · Doppelklick: zurücksetzen": "Drag: change width · double-click: reset",
  "Tabs wie in herdr: über jeder Session alle Tabs ihres Space mit Status – ein Klick wechselt, ＋ startet eine neue Sitzung im selben Space":
    "Tabs like in herdr: above every session all tabs of its space with their status – one click switches, ＋ starts a new session in the same space",
  "Seitenleiste wie herdr: alle Server mit ihren Spaces, Branch darunter, Worktrees eingerückt und einklappbar – ein Klick springt in die Session, die dich am meisten braucht":
    "Sidebar like herdr: every server with its spaces, branch below, worktrees indented and foldable – a click jumps into the session that needs you most",
  "Spaces mit ✕ oder Rechtsklick aus der Seitenleiste nehmen – sie kommen von selbst zurück, sobald sie dich brauchen":
    "Remove spaces from the sidebar with ✕ or right-click – they come back by themselves as soon as they need you",
  "Übersicht: lange laufende Agents lassen sich mit ✓ aus „Braucht dich“ nehmen, bis zur nächsten Runde":
    "Overview: long-running agents can be taken out of “Needs you” with ✓ until their next turn",
  "Neue Übersicht: „Braucht dich“ nach Dringlichkeit mit der konkreten Frage, „Woran ich arbeite“ nach Projekt – antworten, Chat, Terminal, Git und Browser direkt von dort, mit Tastenkürzeln (?)":
    "New overview: “Needs you” by urgency with the actual question, “What I’m working on” by project – answer, chat, terminal, Git and browser right from there, with shortcuts (?)",
  "Echtes Terminal: die Oberfläche der Session live, eigene Shell im Ordner der Session, Links mit ⌘-Klick, verbindet sich selbst neu":
    "Real terminal: the session’s interface live, your own shell in the session’s folder, links with ⌘-click, reconnects by itself",
  "Diktat auf dem Gerät mit Whisper – mit deinem Fachvokabular, Modelle unter Einstellungen › Diktat":
    "On-device dictation with Whisper – with your technical vocabulary, models under Settings › Dictation",
  "Ordner auf dem Server durchsuchen beim Anlegen von Sitzungen und Spaces":
    "Browse server folders when creating sessions and spaces",
  "Koppeln per Einmalcode – ideal von unterwegs über Tailscale": "Pair with a one-time code – ideal on the go via Tailscale",
  "Server-Info: Einrichtungs-Checkliste mit Installieren und Neu starten":
    "Server info: setup checklist with install and restart",
  "App-Sperre mit Touch ID oder Passwort": "App lock with Touch ID or password",
  "Tipps & Tricks beim ersten Start – jederzeit unter Einstellungen › Allgemein":
    "Tips & tricks on first start – any time under Settings › General",
  "Designs: Dracula, Nord, Solarized, Gruvbox, Catppuccin, GitHub und mehr – hell, dunkel oder automatisch":
    "Themes: Dracula, Nord, Solarized, Gruvbox, Catppuccin, GitHub and more – light, dark or automatic",
  "Server-Info: Auslastung, Prozesse und ob der Server korrekt eingerichtet ist":
    "Server info: load, processes and whether the server is set up correctly",
  "herdr, omp, Claude Code, Codex und Hollr direkt aus der App installieren und aktualisieren":
    "Install and update herdr, omp, Claude Code, Codex and Hollr right from the app",
  "Desktop-Mitteilungen, wenn ein Agent auf dich wartet, fertig ist oder einen Fehler hat":
    "Desktop notifications when an agent waits for you, finishes or fails",
  "Ganze App skalieren – auch mit ⌘+ / ⌘− / ⌘0": "Scale the whole app – also with ⌘+ / ⌘− / ⌘0",
  "App-Sprache Deutsch oder Englisch – unabhängig vom System": "App language German or English – independent of the system",
  "Git: Dateien, Änderungen mit Diff, Verlauf-Graph, Branches mit PR-Status":
    "Git: files, changes with diff, history graph, branches with PR status",
  "Spaces: Repos und Worktrees anlegen, öffnen und schließen": "Spaces: create, open and close repos and worktrees",
  "localhost-Seiten des Servers im Browser öffnen – über SSH, ohne Zusatzdienst":
    "Open the server's localhost pages in the browser – over SSH, no extra service",
  "Modell und Thinking/Effort beim Start einer Sitzung wählen und unterwegs wechseln":
    "Pick model and thinking/effort when starting a session and switch on the fly",
  "Skeletons statt Lade-Kreisel": "Skeletons instead of spinners",
  "Server per Link koppeln – nur SSH, kein Zusatzdienst": "Pair servers with a link – SSH only, no extra service",
  "omp, Claude Code, Codex und Terminals öffnen, lesen, schreiben und schließen":
    "Open, read, write to and close omp, Claude Code, Codex and terminals",
  "Übersicht zeigt deine Sitzungen, gruppiert nach Maschine": "Overview shows your sessions, grouped by machine",
  "Prompt-Bausteine über dem Eingabefeld": "Prompt snippets above the composer",
  "Die Chips („Lass die Tests laufen …“ usw.) ein- oder ausblenden.":
    "Show or hide the chips (“Run the tests …”, etc.) above the input field.",
  Composer: "Composer",
  // prompt snippets
  "Nach oben": "Move up",
  "Keine Bausteine.": "No snippets.",
  "Neuer Baustein …": "New snippet …",
  "Hinzufügen": "Add",
  "Erscheinen als Chips über dem Eingabefeld; ein Klick fügt den Text an der Schreibmarke ein.": "Shown as chips above the input field; a click inserts the text at the cursor.",
  "Standard wiederherstellen": "Restore defaults",
  // folder picker
  "Ordner wählen": "Choose folder",
  "Übergeordneter Ordner": "Parent folder",
  "Ordner filtern": "Filter folders",
  "Projekt-Orte": "Project locations",
  "Nichts gefunden.": "Nothing found.",
  "Keine Unterordner.": "No subfolders.",
  "Wählen": "Choose",
  "Klick öffnet den Ordner, „Wählen“ übernimmt ihn direkt. Git-Repos sind markiert.": "Click opens the folder, “Choose” picks it right away. Git repos are marked.",
  "Neuer Unterordner": "New subfolder",
  "Wird beim Anlegen des Space erstellt.": "Created together with the space.",
  "Diesen wählen": "Choose this one",
  "Durchsuchen …": "Browse …",
  // setup checklist
  "Installation läuft – in einer Minute neu prüfen.": "Installing – check again in a minute.",
  "Wächter läuft wieder.": "Watcher is running again.",
  "Neustart hat nicht geklappt.": "Restart failed.",
  "Einrichtung · {ok}/{n} bereit": "Setup · {ok}/{n} ready",
  "Alles eingerichtet": "All set up",
  "Zugänge öffnen": "Open access settings",
  "git über gh anmelden": "Sign git in through gh",
  "Neu starten": "Restart",
  "Push richtest du in der Hollr-App auf dem iPhone ein: Server › Einrichtung › „Push einrichten“.": "Set up push in the Hollr app on your iPhone: Server › Setup › “Set up push”.",
  // tips tour
  "Neu und praktisch": "New and handy",
  "Los geht’s": "Let’s go",
  "Weiter": "Next",
  "Tipps & Tricks": "Tips & tricks",
  "Oben auf der Startseite: Fragen von omp mit einem Klick beantworten, wartenden oder fertigen Agents direkt antworten.": "At the top of the home screen: answer omp's questions with a click, reply directly to waiting or finished agents.",
  "Wartet ein Agent auf dich oder ist fertig, meldet sich Hollr mit einer Mitteilung – ein Klick öffnet den Chat. Abschaltbar unter Einstellungen › Allgemein.": "When an agent waits for you or is done, Hollr sends a notification – a click opens the chat. Turn off under Settings › General.",
  "{mod}K findet jede Sitzung und jeden Befehl. Im Chat: {mod}J Eingabe, {mod}⇧G Git & Dateien, {mod}⇧B Browser, {mod}⇧I Info, {mod}⇧M Modell, {mod}. bricht ab.": "{mod}K finds every session and command. In a chat: {mod}J input, {mod}⇧G Git & files, {mod}⇧B browser, {mod}⇧I info, {mod}⇧M model, {mod}. interrupts.",
  "{mod}⇧T wechselt zwischen Chat und dem Terminal der Session – derselbe Bildschirm wie am Rechner.": "{mod}⇧T switches between the chat and the session's terminal – the same screen as on the computer.",
  "Bausteine und @": "Snippets and @",
  "Über dem Eingabefeld stehen deine Prompt-Bausteine. „@“ schlägt Dateien aus dem Repo vor.": "Your prompt snippets sit above the input field. “@” suggests files from the repo.",
  "Anhänge": "Attachments",
  "Büroklammer, Einfügen oder einfach ins Eingabefeld ziehen: Bilder und Dateien gehen mit an den Agent.": "Paper clip, paste or just drag into the input field: images and files go along to the agent.",
  "Änderungen prüfen": "Review changes",
  "Git & Dateien › Änderungen: Dateien stagen, verwerfen oder kommentieren. Unten: Commit, Push, PR.": "Git & files › Changes: stage, discard or comment on files. At the bottom: commit, push, PR.",
  "Ordner durchsuchen": "Browse folders",
  "Neue Sitzung oder neuer Space: „Durchsuchen …“ zeigt die Ordner des Servers, Git-Repos sind markiert. Tippen geht weiterhin.": "New session or new space: “Browse …” shows the server's folders, git repos marked. Typing still works.",
  "Einrichtung prüfen": "Check setup",
  "Server-Info: was auf dem Server noch fehlt, mit „Installieren“, „Neu starten“ oder einem Befehl zum Kopieren.": "Server info: what's still missing on the server, with “Install”, “Restart” or a command to copy.",
  "{mod}⇧F: nur Verlauf und Eingabe – dein Entwurf bleibt beim Umschalten erhalten.": "{mod}⇧F: only history and input – your draft survives switching.",
  "Unterwegs auf dem iPhone": "On the go with iPhone",
  "Widgets, Siri, Live-Aktivität und Antworten aus der Mitteilung gibt es in der iPhone-App – mit denselben Servern.": "Widgets, Siri, Live Activity and replying from notifications live in the iPhone app – with the same servers.",
  // app lock (Touch ID / password); the reasons finish macOS' "„Hollr“ versucht, …" / "Hollr is trying to …"
  Sicherheit: "Security",
  "Mit {name} sperren": "Lock with {name}",
  "Mit {name} entsperren": "Unlock with {name}",
  "Fragt beim Öffnen und nach mehr als 30 Sekunden im Hintergrund.": "Asks when opening and after more than 30 seconds in the background.",
  "Hollr ist gesperrt": "Hollr is locked",
  "Die Agents arbeiten auf dem Server weiter.": "The agents keep working on the server.",
  Passwort: "Password",
  "Hollr zu entsperren": "unlock Hollr",
  "die Sperre einzuschalten": "turn on the lock",
  "die Sperre auszuschalten": "turn off the lock",
  "Live-Sprache": "Live voice",
  "Kopfhörer: Mikrofon immer an": "Headphones: microphone always on",
  "Ohne Kopfhörer schaltet Hollr das Mikrofon stumm, solange omp spricht (sonst hört omp sich selbst) – nur deutlich lauteres Reinreden kommt durch. Mit Kopfhörern kannst du jederzeit unterbrechen. Gilt sofort, auch mitten im Gespräch.":
    "Without headphones Hollr mutes the microphone while omp speaks (otherwise omp hears itself) – only clearly louder talking gets through. With headphones you can interrupt any time. Applies at once, even mid-call.",
};
