<p align="center">
  <img src="ios/Resources/Assets.xcassets/AppIcon.appiconset/icon.png" width="96" alt="Hollr">
</p>

<h1 align="center">Hollr</h1>

<p align="center">
  <b>Your coding agents on a remote server – from your iPhone, Mac or Linux desktop.</b><br>
  Talk to <code>omp /live</code>, follow and steer omp, Claude Code and Codex sessions in <a href="https://herdr.dev">herdr</a>,<br>
  browse git and files – over plain SSH, with no relay, no VPN and no extra service.
</p>

---

## What it does

- **Live voice with omp.** `omp /live` needs a microphone and speakers, so it normally doesn't work on a server.
  Hollr gives the server a virtual microphone and speaker per session and streams both over SSH to your phone or desktop.
  You talk, omp works on the server, you hear the answer.
- **Sessions like in the terminal.** All herdr sessions (omp, Claude Code, Codex, plain terminals) grouped by machine.
  omp and Claude Code chats are rendered from their session logs: diffs with line numbers, TODO history, grep matches,
  subagent answers, web links, highlighted code – and their questions and permission prompts answerable as cards.
- **Start and steer.** New sessions with model and thinking/effort level, switch models in running sessions,
  send prompts and keys, answer agent questions, open terminals in your home directory.
- **Git and files.** Uncommitted changes with full-context diffs, stage/unstage, history graph, branches with PR checks, file browser.
  File paths the agent prints – in the chat or the terminal (⌘-click) – open a preview: images, code at the line, folders.
- **Spaces.** herdr workspaces grouped by repo and worktree – create worktrees, close them, delete the branch (also on origin).
- **Push notifications** when an agent waits for you, finishes or fails – sent from your own server straight to Apple.
- **On-device dictation** (iPhone) with Parakeet, Whisper or Apple – multilingual, with your technical vocabulary.
- **Server tools.** Server info (load, processes, setup checks), install/update herdr, omp, Claude Code, Codex and Hollr from the app,
  a browser that opens `localhost:3000` on the server through the SSH connection.
- **Recto links.** `hollr recto link <file> [node]` writes a link to a Recto design that names the GitHub repo
  and the file in it, never a local path: `http://127.0.0.1:47811/recto/<owner>/<repo>/<path>?node=<id>`. Clicked on any Mac whose
  Hollr knows the repo (a checkout with `.lul-workr.json`), the watcher opens Recto there, in that machine's checkout, at that frame and node. `hollr recto [path]`
  opens a project or file from the terminal; the installer adds `recto` as a short form.

German and English, light and dark themes, Face ID lock, zen mode.

## How it works

```
iPhone / Mac / Linux ──SSH (your key, pinned host key)──▶ server: hollr gate ──▶ herdr · omp · git
                                                                     └──▶ virtual mic/speaker (PulseAudio) ◀── omp /live
```

There is no Hollr service to run. Paired devices get an SSH key that may only run `hollr gate` (a forced command)
and open TCP connections to the server's own `localhost` – no shell, no other hosts.
Everything else – reading sessions, sending prompts, git, live audio – is a `hollr gate` command over that connection.

## Set up a server

As the user that runs herdr and omp:

```bash
curl -fsSL https://raw.githubusercontent.com/sensedrive/hollr/main/install.sh | bash
```

The installer only adds what's missing and is safe to re-run (that's the update). It sets up PulseAudio (apt, dnf, yum, pacman,
zypper or apk), herdr, omp, the `hollr` binary, a herdr plugin and a small watcher service for push notifications. The
watcher also brings herdr's server up with Hollr: at login or boot, after an update, and again when it stays gone.
Linux x64/arm64 and macOS arm64 are supported.

Then:

```bash
omp            # once: /login → OpenAI Codex (ChatGPT) – needed for /live
hollr pair     # asks how the phone connects, shows a QR code; scan it with the iPhone camera or in Hollr
```

`hollr pair` offers two connection types:

| | |
|---|---|
| **Local network** (`--lan`) | iPhone and computer on the same Wi-Fi / behind the same router. Direct, nothing else needed. On a Mac the `.local` name keeps working when the IP changes. |
| **Tailscale / remote access** (`--tailscale`) | Reach the machine from anywhere – e.g. the Mac in the office from your phone on the go. [Tailscale](https://tailscale.com) connects your devices directly (WireGuard), so no port is opened to the internet. `hollr pair` checks that Tailscale runs, offers to start it and explains what's missing. On the iPhone: install the Tailscale app and sign in with the same account. The local addresses stay in as a fallback at home. |

The connection type can be switched later in the app (Settings → Server & Geräte → server → Verbindung) without pairing again.
When `hollr pair` runs in a terminal it asks before a scanned code becomes a device key ("'Alex's iPhone' möchte sich koppeln – erlauben?"),
so a photographed QR code alone is not enough. For the Mac and desktop apps use `hollr pair --link` and paste the link.

**No camera at hand – e.g. on the go?** `hollr pair` also shows a one-time code like `K7Q2-M9XA-3PLD-W8RT`; enter it in Hollr under
"Code eingeben". The code carries the computer's address (its Tailscale IP when remote) and a secret: the app proves it knows the code
and gets the same pairing data as the QR code, encrypted with a key derived from the code. It only works while `hollr pair` runs,
for 10 minutes, once, and 5 wrong tries end it. `n` + Enter in `hollr pair` makes a new code.

| Command | |
|---|---|
| `hollr pair [--lan\|--tailscale] [--code] [--name L] [--host ADDR] [--port N] [--link]` | pair a device (QR code / one-time code valid 10 minutes, single use) |
| `hollr devices` / `hollr revoke <id\|name>` | list / remove paired devices |
| `hollr doctor` | check the setup, with fixes |
| `hollr push status\|test` | push notifications (the key is imported once in the iPhone app) |
| `hollr plugin link <dir>` / `unlink <id>` / `list` / `stop <id>` | Hollr plugins (see below) |
| `hollr session new --kind K --cwd D --label L [--prompt T]` | start an agent session in herdr (prints `{"pane":…}`) |

`--host` is for servers behind NAT or reached by a DNS name.

**Plugins.** A plugin is a folder with `hollr-plugin.json` (`id`, `name`, `version`, `entry`) and a Bun script that serves its own
web UI on `127.0.0.1`. `hollr plugin link <dir>` enables it on that server; the apps list it under *Plugins* and open it through
their SSH tunnel. Hollr starts it on demand – the hollr binary runs the script itself, no Bun or Node needed on the server – and hands
it a per-start token that travels only in the URL fragment. The repo ships one: [`plugins/sandcastle/`](plugins/sandcastle/), an
issue board for lul-workr projects with a Sandcastle queue and run view (`hollr plugin link plugins/sandcastle`).

**MCP server.** `hollr mcp [--read-only]` offers Hollr to Claude Code, omp, Cursor and other agents over stdio – locally or as
`ssh user@host hollr mcp`; `hollr mcp config` prints ready-made entries. Every tool runs `hollr gate` commands – the device
list that `list_machines`, `link_machine` and `machine` read and change included –, so checks, log
and errors are the apps'. 114 tools; `--read-only` registers only the 54 reading ones. `hollr_status` answers in one call
what is going on on the machine: sessions, Sandcastle runs and grills, background jobs, usage limits. What a person can see or
do in the apps has a tool. App-only stays the apps' transport – terminal, live-feed and voice streams, pairing and device
sync, push tokens, app diagnostics – and what is a view on the device itself. No tool takes or returns an access Hollr stores:
`integrations_status` names the stored JIRA and GitHub accesses without their tokens, storing or removing one stays in the
apps. The one credential a tool takes is the one-time pairing link `link_machine` uses at once and keeps nothing of.

**Every machine, from any of them.** `hollr mcp` and the CLI reach every machine of the user, not only the one they run on.
`list_machines {probe?}` lists this machine and every machine the user's apps are paired with – name, a short id, addresses,
whether tools can run there (`linked`), whether this machine asked your apps for a link (`requested`) or one waits for it
(`invited`), and with `probe` whether it answers and its hollr version (`hollr machines` on the command line). Every other
tool takes an optional `machine` – its name, a host name or the short id, a unique prefix is enough – and then runs its gate
command on that machine over ssh; left out, it runs here as before. One ssh connection per machine is kept for a minute
after its last use, so polling tools do not log in every time.

A machine is linked once: this machine gets its own device key (`~/.local/state/hollr/remote/`) and enrolls it there as a
*peer key*. It runs `hollr gate --peer`, which does what the tools do and nothing only an app does – no shell or terminal,
no pairing links or device sync, no stored accesses, push keys or plugin page tokens –, shows in `hollr devices` on that
machine as „hollr auf <host>“ and goes with `hollr revoke <id>` there. The pairing link comes from you – `hollr pair --link`
on the other machine, then `link_machine {machine?, link}`; a new link replaces the machine's old one – or from your apps:
`link_machine {machine}` or a writing tool with `machine` leaves a request in this machine's device list, a running Hollr
app paired with both answers it with a one-time link, and the next such call takes it. Reading tools and `list_machines`
(and everything under `--read-only`) never link: they use the links there are and say how to link. The host key is checked
against the fingerprint the pairing carries and pinned; ssh never accepts a key it has not seen, and an address that
answers with another key is passed over. An older hollr there answers a command it does not know with „hollr auf X ist zu
alt (Version …)“.

| Group | Tools |
|---|---|
| Machines | `list_machines`, `link_machine` |
| Sessions | `list_sessions`, `read_session`, `read_screen`, `wait_session`, `start_session`, `send_prompt`, `answer_question`, `send_keys`, `close_session`, `fork_session`, `switch_model`, `list_models`, `rename_tab`, `list_skills`, `list_chats`, `start_chat`, `resume_chat`, `list_agent_kinds`, `session_links`, `read_session_job`, `upload_file`, `get_shared_state`, `set_shared_state` |
| Spaces | `list_spaces`, `space_info`, `create_space`, `create_worktree`, `list_space_worktrees`, `open_worktree`, `rename_space`, `close_space`, `hide_space`, `list_dirs` |
| Git & files | `git_status`, `git_diff`, `git_log`, `git_show`, `git_commit_diff`, `git_branches`, `git_graph`, `git_stage`, `git_unstage`, `git_discard`, `git_commit`, `git_push`, `git_open_pr`, `list_files`, `find_files`, `read_file` |
| Server | `hollr_status`, `server_info`, `usage_limits`, `usage_history`, `get_settings`, `set_settings`, `list_ports`, `tool_versions`, `update_tool`, `restart_watcher`, `push_test`, `list_jobs`, `read_job`, `retry_job`, `dismiss_job` |
| Plugins & accesses | `list_plugins`, `plugin_updates`, `update_plugin`, `plugin_api`, `integrations_status`, `github_setup_git` |
| Sandcastle | `sandcastle_projects`, `sandcastle_status`, `sandcastle_log`, `sandcastle_queue`, `sandcastle_queues`, `sandcastle_queue_add`, `sandcastle_queue_remove`, `sandcastle_queue_set`, `sandcastle_preview`, `sandcastle_start`, `sandcastle_advance`, `sandcastle_stop_track`, `sandcastle_cleanup_check`, `sandcastle_cleanup`, `sandcastle_stop`, `sandcastle_release` |
| Grills & JIRA | `grill_status`, `grill_start`, `jira_ticket_create` |
| Sandcastle setup & upkeep | `setup_check`, `setup_clone`, `setup_files`, `setup_files_read`, `setup_files_write`, `setup_install`, `branch_checkouts`, `branch_checkout`, `upkeep_state`, `upkeep_preview`, `upkeep_migrate`, `upkeep_pull`, `upkeep_image` |
| Cleanup | `cleanup_scan`, `build_dirs_check`, `worktree_check`, `remove_worktree`, `prune_worktrees`, `remove_build_dirs`, `remove_docker`, `clean_cache`, `run_mole`, `end_process`, `git_cleanup`, `read_stash` |

`get_shared_state` / `set_shared_state` read and change what both apps share about the machine – pinned and renamed chats,
„Meine Sitzungen“, sessions marked unread, the dragged order of spaces and tabs, results looked at or removed –, `hide_space`
hides a space from both apps' lists. `upload_file` puts a file on the machine for an agent and returns the path to send with
`send_prompt`; `plugin_api` reads a plugin's own API (GET only, but it may start the plugin, so not under `--read-only`).

Grills and JIRA tickets run as omp sessions in the project's main checkout and return at once with their pane – follow them
with `wait_session`, `read_session` and `answer_question`:

- `grill_start {slug, n?, key?, mode?, advisor?, model?, effort?}` – grills a ticket (`/skill:lul-workr-grill-jira-ticket`, or
  `-auto-grill-` with `mode: "auto"`); the GitHub issue `n`, the JIRA `key` or both – a key alone works before any GitHub issue
  exists. At most one live grill per ticket.
- `grill_status {slug?}` – the grills on the machine with status, pane and their progress through the 7 steps.
- `jira_ticket_create {slug, description, model?, effort?}` – turns a raw description into a ticket of the project's JIRA
  project (`/skill:lul-workr-jira-ticket`) with the JIRA access stored under Settings › Zugänge.

`model` is an omp model (`anthropic/claude-opus-5-5` or just `claude-opus-5-5`, see `list_models` kind `omp`), `effort` omp's
thinking level (`auto`, `off`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`).

`get_settings` / `set_settings` read and change this machine's model setting (the apps' „Modelle“; not synced between
machines): the omp model and thinking level Hollr starts its own sessions with, per role – `grill`, `autoGrill`, `ticket`
(`jira_ticket_create`), `sandcastleSession` (the session that drives a run), `sandcastleAgents` (the run's build agents when
its config names no agent) – and the auto-grill `advisor`. Precedence everywhere: the value in the call > this setting >
omp's default (build agents: the project's default agent). A call's `model` replaces only the model, its `effort` only the
level; left out, the setting decides, and `null` asks for omp's default (`advisor: null`: no advisor) even where a setting exists.

Slow work runs as background jobs on the server: the cleanup, setup, upkeep and update tools queue or start one and return
at once. `list_jobs` shows them all – kind, id, what they do, state, progress and a failure's output tail –, `read_job` a
job's whole output, `retry_job` runs a failed cleanup job again, `dismiss_job` drops it; a failed setup or upkeep step or
tool update is retried by starting it again.

- `sandcastle_queue_set {slug, tracks?, tickets?, config?, order?}` – the project's run plan on this machine: `tracks`
  („Spuren“) as `{id, segments, auto}`, each segment a list of issue numbers that become one run and one pull request, the
  first one active; the list replaces the stored tracks. `sandcastle_advance` starts a track's active segment. A `config`
  with an `agent` pins the build agents; without one every start follows the machine's `sandcastleAgents` model.
- `setup_*` bring a repo onto the machine for Sandcastle runs (checklist, clone, the untracked setup files, install),
  `branch_checkout` opens a pull request's branch as a worktree space, `upkeep_*` keep a project current (state, migration
  to the lul-workr bundle as a pull request, pull, sandbox image). `setup_files_read` returns file contents with env
  secrets, so it is not a reading tool: `--read-only` never offers it.

**CLI.** Every tool above is also a command of the same name, run the same way – for agents and scripts without an MCP client,
on the machine or as `ssh user@host hollr <tool> …`:

```bash
hollr tools                      # the catalog, grouped (hollr tools sandcastle · hollr tools --json with every schema)
hollr grill_start --help         # usage and parameters, from the tool's schema
hollr hollr_status               # JSON on stdout
hollr read_session w1:p2 --limit 20
hollr machines                   # your machines: online? which hollr? (hollr list_machines --probe)
hollr list_sessions --machine buzz
hollr link_machine --machine buzz --link 'hollr://pair?c=…'   # the link from `hollr pair --link` on buzz
hollr grill_start acme/shop --key SHOP-50 --mode auto --model null
hollr sandcastle_queue_add acme/shop 41 42
hollr set_settings --json '{"models":{"grill":{"model":"claude-opus-5-5","level":"high"}}}'
```

Values without an option fill the required parameters in the order `--help` shows; options are `--name value`, a boolean
`--name` / `--no-name`, a list by repeating the option (numbers also `3,5,8`), nested values as JSON, and `--json '{…}'`,
`--json @file` or `--json -` for the whole arguments object. Dashes work in names (`hollr grill-start`). Exit code 0 with the
result as JSON; 1 with the reason on stderr when the tool or the gate refuses; 2 for a wrong command line. `--machine NAME`
runs a tool on that machine of yours, as `machine` does over MCP – on every tool but `list_machines` and `link_machine`;
`link_machine --machine NAME` names the machine to link.

## Apps

| | |
|---|---|
| **iPhone** | **Hollr** – `ios/`, SwiftUI, SSH via [Citadel](https://github.com/orlandos-nl/Citadel). Build with your own team (see below). |
| **Mac** | **Hollr** – the same app via Mac Catalyst. DMGs for Apple Silicon and Intel on every [release](https://github.com/sensedrive/hollr/releases). |
| **Mac + Linux** | **Hollr Desktop** – `desktop/`, Tauri (Rust + Svelte), same features as the native app: sessions, dashboard, spaces, git, live voice, server info and tools, themes, notifications and the localhost browser. Plus reading selected chat or terminal text aloud with Gradium's on-device Phonon voices (macOS system voice until a model is downloaded). Mac DMGs (Apple Silicon, Intel, macOS 12+) and Linux `.deb`, `.rpm`, AppImage (x64, arm64) on every release. On a Mac it installs as *Hollr Desktop* next to *Hollr*. |

Release builds without a Developer ID are ad-hoc signed: on the Mac, open *Hollr* or *Hollr Desktop* the first time with right-click → Open
(or *System Settings → Privacy & Security → Open Anyway*).

## Security

- Pairing codes are single-use and expire after 10 minutes; in a terminal, `hollr pair` also asks you to confirm the device.
  The device key is created on the device (iOS Keychain) and never leaves it.
- Remote access goes through Tailscale (WireGuard) – no port is opened to the internet; SSH with the pinned host key runs on top.
- The server's host key fingerprint is part of the pairing code and pinned; a different key aborts the connection.
- Device keys are restricted in `authorized_keys`: `restrict,port-forwarding,permitopen="localhost:*",…,command="hollr gate"`.
- A hollr linked to another of your machines (`link_machine`) holds a peer key there: `restrict,command="hollr gate --peer"`,
  tools only. A machine whose hollr is older than that enrolls it as an ordinary device key – the whole gate, like an app –
  until it is updated (`hollr update_tool hollr --machine X`, then link again). A revoked key's shared ssh connection ends at
  most a minute after its last use.
- Secrets in agent output (tokens, keys) are redacted before they leave the server.
- Folder deletion from the app only works inside your home directory or `/tmp`, never for repos with linked worktrees.

## Development

```bash
git config core.hooksPath .githooks     # run the CI checks locally before every push

# server (Bun + TypeScript, compiled to a single binary)
cd server && bun install && bun test && bun run check-types && bun run lint
bun run build linux-x64

# iPhone / Mac app (needs Rust too: the build compiles the Phonon voice from desktop/phonon-core)
cd ios && cp Config/Local.example.xcconfig Config/Local.xcconfig   # your team ID
xcodegen generate && open Hollr.xcodeproj
./scripts/mac-dmg.sh                     # Mac DMG (notarized with a Developer ID, ad-hoc otherwise)

# desktop (Linux, also builds on macOS/Windows)
cd desktop && bun install && bun run tauri dev
```

Protocol: frames `[type u8][length u24][payload]` – `0x01` PCM s16le 24 kHz mono, `0x02` JSON
([`server/src/frames.ts`](server/src/frames.ts)). Releases: `git tag vX.Y.Z && git push --tags` – CI builds the server binaries,
the Mac DMGs and the Linux packages and attaches them to the release.

| Path | |
|---|---|
| `server/` | `hollr` CLI and gate: herdr, sessions, timeline, git, live audio, push watcher |
| `ios/` | iPhone and Mac app |
| `desktop/` | Linux desktop app (Tauri); `phonon-core/`: on-device Phonon voice, shared with the iPhone and Mac app |
| `plugin/` | herdr plugin |
| `plugins/` | Hollr plugins (`sandcastle/`: issue board and Sandcastle runs) |
| `install.sh` | server installer |

## License

[MIT](LICENSE)
