# Hollr Next — Style and product reference
> the cockpit grows up: one inbox for everything that needs you, a calm reading column for what agents did, depth instead of lines

**Theme:** dark (`hollr-next`) and light (`hollr-next-light`) · secondary systems in `theme.css` · mark a frame root `data-design-system="hollr-next"` (or `-light`) and style with the role tokens · drafted 2026-12-03 as the redesign of the whole app (desktop 1280 × 820, iPhone 390 × 844).

## What Hollr is
A native desktop + iPhone client for coding agents (omp, Claude Code, Codex, plain shells) that run in herdr panes on the user's servers (workr, mac-mini, …). Spaces = project folders or git worktrees on a server; each space holds sessions (agent chats or terminals). Hollr shows what agents do, lets you answer their questions and permissions, talk to them by voice („Live“), look at git, files, the app in a browser, run tools/updates on servers, and plugins (Sandcastle). German UI.

## Design principles
1. **Inbox first.** The most important question is always „Was braucht mich?“. Waiting agents (question, permission, finished with a result) are one sorted list – the home screen and a badge everywhere. Running work is second, idle is quiet.
2. **Read, don't scan.** Agent output sits in a centred reading column (`--size-reading` 760 px). Tool steps collapse into one summary line per turn („12 Schritte · 3 Dateien · Tests grün ✓“) that opens into a timeline. Diffs and code stay mono and full width of the column.
3. **Depth instead of lines.** Fewer 1 px separators: surfaces step up (`--color-surface` → `--color-sidebar` → `--color-surface-raised` → `--color-field` → `--color-elevated`), cards use `--shadow-card`, floating things (`composer`, menus, dialogs) use `--shadow-float`/`--shadow-overlay`. Borders, when needed, are translucent hairlines (`--color-border`).
4. **Status is light.** Working = violet, waiting = amber, result = accent, live = green. A working or waiting thing may *glow* (`--glow-working`, `--glow-waiting`, `--glow-live`) – only the one or two items that matter right now, never a whole list.
5. **One accent.** `--color-brand` (periwinkle `#8ea2ff`, light `#4f63f0`) is the primary action, link, focus, selection. Never decoration.
6. **Big quiet type.** Page titles at `--text-display` 34/1.1, 650, `--tracking-display`; section titles `--text-heading` 24 or `--text-title` 18 (600); body 14; meta 12–13 in `--color-ink-muted`/`--color-ink-dim`; captions 11 uppercase only for tiny section labels. Mono (`--font-mono`) for code, paths, branches, models, keys.
7. **Keyboard and voice are first class.** ⌘K is always visible in the top bar as a search/command field; Live (voice) has a persistent orb at the bottom of the sidebar (desktop) or in the tab bar centre (iPhone).

## Tokens (see `theme.css`)
Surfaces: `--color-surface` page · `--color-sidebar` sidebar/top bar · `--color-surface-raised` cards · `--color-field` inputs, code, chips · `--color-elevated` menus, dialogs, popovers. Ink: `--color-ink`, `--color-ink-muted`, `--color-ink-dim`. Lines: `--color-border`, `--color-border-strong` (focus-less outlines, dividers that must show). Action: `--color-brand`, `--color-on-brand`, `--color-accent` (soft accent fill for selected). Status: `--color-status-working|waiting|result|idle`, `--color-live`, `--color-success`, `--color-danger`, `--color-warning`. Agents: `--color-agent-omp|claude|codex|terminal`. Hues for space identity: `--color-hue-*`. Washes: `color-mix(in srgb, var(--color-…) 14%, transparent)`.
Type: `--text-caption` 11 · `--text-body-sm` 12 · `--text-note` 13 · `--text-body` 14 · `--text-subheading` 15 · `--text-title` 18 · `--text-heading` 24 · `--text-display` 34.
Radius: `--radius-sm` 8 · `--radius-md` 10 (buttons, inputs) · `--radius-row` 12 (rows, menu items) · `--radius-lg` 16 (cards) · `--radius-dialog` 20 · `--radius-xl` 24 (sheets) · `--radius-composer` 22 · `--radius-pill`.
Shadow: `--shadow-card`, `--shadow-float`, `--shadow-overlay`, `--shadow-menu`; glows `--glow-working|waiting|live`.
Sizes: `--size-sidebar` 248, `--size-control` 32 (buttons, inputs, tabs), `--size-reading` 760.
More tokens (round 2): `--color-scrim` (dimmed backdrop under dialogs, use with `backdrop-filter: blur(4px)`), `--color-term-bg` (terminal panes), `--color-syntax-keyword|string|type|function|number|comment` (code). PR/branch „gemergt“ = `--color-success` (never violet – violet means an agent works).

## The desktop shell (every desktop frame, 1280 × 820)
Copy the reference markup from `/tmp/hollr-next/shell.html` (dark) – it is the shared skeleton; put the screen's own content into the marked `<main>` slot and set the sidebar's selected item.
- **Sidebar** 248 px, `--color-sidebar`, no right border (the page is darker; the step is the edge). Top: window traffic-light space (28 px), then the **machine switcher** – a row of round 28 px machine avatars (initials, status ring green/amber/grey, the selected one with a 2 px `--color-brand` ring), „+“ to pair. Then nav: **Inbox** (badge with waiting count, amber), **Übersicht**, **Spaces**, **Suche**; then the **Spaces** list (project bar in its hue, name, live agent dots right: violet/amber, count), expandable to its sessions (agent badge + title + status dot); then **Plugins** (Sandcastle). Bottom: **Live orb** card (green glow when active: „Live · hollr · hört zu“, mic + end), then avatar row „Einstellungen“.
- **Top bar** 52 px, inside the content area, `--color-surface` with no border: left the breadcrumb (space › session title, agent badge), centre the **⌘K field** (320 px, `--color-field`, „Suchen oder Befehl …  ⌘K“), right context actions (icon buttons 32 px) and the **session switcher pills** when a space has several sessions.
- **Content**: page padding 28 px; titles big (`--text-display` for top-level pages like Inbox/Übersicht/Einstellungen).
- **Inspector** (optional right panel, 360 px, `--color-sidebar`, radius-less, slides in): tabs Git · Dateien · Browser · Info for the current session.

## The iPhone shell (390 × 844)
Status bar 54 px, large title (34) that collapses, content as inset grouped cards (`--radius-lg`, 16 px side margin). **Tab bar** 84 px, `--color-sidebar` with `--shadow-float` upwards: Inbox (badge) · Spaces · [Live orb, 56 px, centre, raised] · Suche · Mehr. Sheets: `--radius-xl` top corners, grabber 36 × 5. Chat on iPhone: full screen, composer floats above the home indicator.

## Components (inline, no component files yet)
- **Button**: height 32, `--radius-md`, padding 0 14, `--text-note` 500. Primary `--color-brand`/`--color-on-brand`; secondary `--color-field` + `--color-border`; ghost transparent `--color-ink-muted`; danger text `--color-danger`.
- **Icon button**: 32 × 32, `--radius-md`, 16 px lucide-style line icon (stroke 1.75) `--color-ink-muted`; active `--color-accent` fill.
- **Pill / status chip**: height 22, `--radius-pill`, padding 0 9, 12 px 500, wash of its colour + colour text; a 6 px dot before the text for live states.
- **Agent badge**: 24 px rounded square (`--radius-sm`), mono 10 bold: `omp` / `CC` / `cx` / `>_` in agent colour on its 16 % wash.
- **Card**: `--color-surface-raised`, `--radius-lg`, `--shadow-card`, padding 16; hover `--color-field`.
- **Row**: min-height 44, padding 10 12, `--radius-row`, selected `--color-accent`.
- **Input**: height 36, `--color-field`, `--radius-md`, 1 px `--color-border`; focus 1 px `--color-brand` + 3 px accent-soft ring.
- **Composer**: floating card at the bottom of the reading column, `--color-elevated`, `--radius-composer`, `--shadow-float`; text area, then a row: attach, slash, model chip (mono), context ring (% used), mic, send (32 px round, brand).
- **Segmented**: `--color-field` track, `--radius-pill`, selected segment `--color-elevated` + `--shadow-card`.
- **Progress**: 4 px capsule, track `--color-wash`.
- **Toast**: `--color-elevated`, `--radius-row`, `--shadow-menu`, bottom centre.

## Do / Don't
- Do glow at most two things per screen. Do put meta in one quiet line. Do keep German copy short and concrete.
- Don't draw boxes around every section; group by spacing (24/32 px) and a small caption. Don't use `--color-brand` for status. Don't put text below 11 px. Don't copy the old design's 1 px grid of borders.
