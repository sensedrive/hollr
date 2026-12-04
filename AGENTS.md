# Hollr

- **Slow work runs in the background**, on desktop, iPhone and in plugins: anything that can take longer than a moment (removing worktrees, clones, installs, updates, migrations, image builds, scans, deploys) is confirmed, then runs as a job on the server; the confirming dialog closes at once and the entry itself shows „läuft …“ with progress until it is done. The user keeps working meanwhile; leaving the view or closing the app does not stop the job. A failure stays on its entry with the output and a way to retry.
