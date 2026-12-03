# Hollr Next – one data sheet for every frame (decided by the lead)

## Versions
- Hollr (desktop, iPhone, server): installed **0.63.1**, update available **0.64.0** („Hollr 0.64 ist bereit“). Never 0.18/0.19/2.x.
- omp **0.42.1 → 0.43.0** · Claude Code **2.0.34 → 2.1.0** · Codex **0.63.0** (aktuell) · herdr **0.9.2** (aktuell) · lul-workr **1.6.0** · pnpm 10.4.1.
- Sandcastle plugin **0.4.0** (update from 0.3.0 when shown).

## Machines and accounts
- workr (wk, online, selected by default), mac-mini (mm, online · „Update verfügbar“), build-01 (b1, schläft). Offline/connection-lost frames: that machine's avatar tone = danger (kit `machines=`).
- Pair code: **482 913** (6 digits), expires „noch 4:12“. Link `hollr://pair/workr?c=482913`.
- Accounts: Claude Max 20× and ChatGPT Pro, both `martin@sensedrive.de`.
- Limits: Claude 5 h **34 %**, Woche **82 %**; ChatGPT 5 h **12 %**, Woche **71 %**. Warn at 80 %.

## Words
- The approval request is a **„Freigabe“** (never „Berechtigung“ in titles or labels). Buttons: **„Erlauben“ · „Immer erlauben in <space>“ · „Ablehnen“** (primary = Erlauben). Number keys 1/2/3.
- Questions: „<Agent> fragt“; answer button „Antworten“, own text „Eigene Antwort …“.
- Notifications are **„Benachrichtigungen“** (not „Mitteilungen“).
- Composer placeholder: **„Nachricht an <agent> …“** (e.g. „Nachricht an omp …“); while Live: „Sprich oder tippe …“.
- Live off: sidebar card „Live starten · ⌥Space“; Live on: „Live · <space> · hört zu“.

## Shortcuts (only these)
⌘K Befehle/Suche · ⌘N Neue Sitzung · ⌘⇧P Server koppeln · ⌘⇧L Nebenchat · ⌘⇧F Live Vollbild · ⌥Space Live sprechen (halten) · ⌘⇧R Vorlesen · ⌘\ Seitenleiste · ⌘/ Tastenkürzel · ⌘⏎ Freigeben/Senden · Esc schließen · ⌘P Datei öffnen · ⌘R erneut versuchen.

## Colours for states (recap)
- „Updates verfügbar“ pills use `--color-status-result` (accent), not amber (amber = waits for you).
- „gemergt“ = `--color-success`. Working = violet, waiting = amber; glow at most two things per frame.
- iPhone tab-bar orb glows only when Live is on: kit `iphone(..., live_on=True)`.
