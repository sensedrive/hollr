// Settings → Zugänge (views/settings/Integrations) – German source → English.
export default {
  Zugänge: "Access",
  "Ein JIRA- und ein GitHub-Zugang pro Rechner. Einmal hier eingeben – Hollr prüft und speichert sie auf jedem Rechner und zeigt die Tokens danach nie wieder an.":
    "One JIRA and one GitHub access per machine. Enter them here once – Hollr checks and stores them on every machine and never shows the tokens again.",
  Site: "Site",
  "E-Mail": "Email",
  "API-Token": "API token",
  Token: "Token",
  "Token anlegen": "Create token",
  "Auf allen Rechnern speichern": "Save on all machines",
  "Speichert …": "Saving …",
  "Neue Sitzungen, Läufe und Grills bekommen ihn als Umgebungsvariablen: JIRA_API_TOKEN (auch JIRA_API_KEY), JIRA_EMAIL, JIRA_SITE, JIRA_URL. Laufende Sitzungen sehen einen neuen Token erst nach einem Neustart.":
    "New sessions, runs and grills get it as environment variables: JIRA_API_TOKEN (also JIRA_API_KEY), JIRA_EMAIL, JIRA_SITE, JIRA_URL. Running sessions only see a new token after a restart.",
  "Hollr meldet gh auf jedem Rechner damit an (in seiner Datei, nicht im macOS-Schlüsselbund – sonst kann Hollr über SSH nicht darauf zugreifen) und richtet git push über https ein. gh liest ihn bei jedem Aufruf: auch laufende Sitzungen nutzen einen neuen Token sofort. Ein klassischer Token braucht repo, read:org und workflow.":
    "Hollr logs gh in with it on every machine (into gh's file, not the macOS keychain – Hollr couldn't reach that over SSH) and sets up git push over https. gh reads it on every call: running sessions use a new token at once. A classic token needs repo, read:org and workflow.",
  Rechner: "Machines",
  offline: "offline",
  "Hollr zu alt – in Werkzeuge aktualisieren": "Hollr too old – update it in Tools",
  "angemeldet als {account}": "signed in as {account}",
  "nicht hinterlegt": "not set up",
  gespeichert: "saved",
  Entfernen: "Remove",
  "{what}-Zugang von {server} entfernen?": "Remove {what} access from {server}?",
  "gh nutzt ihn": "gh uses it",
  "gh nutzt einen anderen Token": "gh uses another token",
  "gh nicht angemeldet": "gh not logged in",
  "gh fehlt auf diesem Rechner": "gh is missing on this machine",
  "läuft ab am {date}": "expires on {date}",
};
