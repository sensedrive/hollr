# Hollr — Style Reference
> a quiet dark cockpit for coding agents: terminal calm, one periwinkle accent, status in colour

**Theme:** dark · **Source:** derived from the Hollr code (`desktop/src/app.css`, `desktop/src/lib/theme.ts`, `ios/Sources/Hollr/Design/Tokens.swift`, `Palette.swift`, `Components.swift`), which implement the MagicFink `hollr-desktop` v9 design, on 2026-12-02

Values in this file are for reading. `theme.css` is the source of truth.

## Summary

Hollr is a native-feeling desktop and phone client for coding agents running on a remote server. Its look is a near-black
page with slightly lighter sidebar, card and input surfaces separated by 1px hairlines, system type at 14px, and a single
periwinkle accent for the primary action, links, selection and new results. Colour is otherwise spent only on meaning:
violet while an agent works, orange when it waits for you, green for live/connected/success, red for errors and removed
lines, and one fixed hue per agent CLI (omp orange, Claude Code pink, Codex blue). No gradients, no decorative shadows on
cards; only floating layers (dialogs, menus, the palette) carry a soft shadow. The light theme "Hollr Hell" is the
secondary system `hollr-light` (`design-systems/hollr-light/DESIGN.md`).

## Colors

| Name | Token | Value | Role |
|---|---|---|---|
| Page | `--color-hollr-bg` | `#0b0c0f` | The window background and chat canvas; also the text on accent fills |
| Sidebar | `--color-hollr-side` | `#121318` | Sidebar, dialogs, menus, command palette, tab bar |
| Card | `--color-hollr-card` | `#1a1b21` | Cards, row groups, secondary buttons, segmented tracks |
| Raised | `--color-hollr-raised` | `#16171c` | Inputs, the composer, tool output, focus cards |
| Text | `--color-hollr-text` | `#e8e9ec` | Body text, headings, active icons |
| Muted | `--color-hollr-muted` | `#8a8f99` | Secondary text, inactive icons, section labels |
| Dim | `--color-hollr-dim` | `#7d8491` | Hints, times, counts, shortcuts, the idle status ring |
| Border | `--color-hollr-border` | `#2c2f37` | 1px card outlines and dividers |
| Accent | `--color-hollr-accent` | `#7c9cff` | Primary button, links, focus border, selection, "new result" dot |
| Accent soft | `--color-hollr-accent-soft` | `rgb(124 156 255 / 20%)` | Selected option, active icon button, recommended badge |
| On accent | `--color-hollr-on-accent` | `#0b0c0f` | Text and icons on an accent fill |
| Wash | `--color-hollr-wash` | `rgb(232 233 236 / 6%)` | Row hover, pills, key caps, progress tracks |
| Red | `--color-hollr-red` | `#fc3a4b` | Errors, destructive actions, removed diff lines |
| Green | `--color-hollr-green` | `#4fcf8c` | Live call, connected, success, toggles on, added diff lines |
| Yellow | `--color-hollr-yellow` | `#e4c00f` | Warnings in tool output, modified files |
| Orange | `--color-hollr-orange` | `#febc38` | Waits for you (question, permission), the omp badge |
| Purple | `--color-hollr-purple` | `#a07cf0` | An agent is working; italics tint in answers |
| Cyan | `--color-hollr-cyan` | `#5ed3c1` | Workspace identity hue, terminal cyan |
| Pink | `--color-hollr-pink` | `#f286c4` | The Claude Code badge, workspace identity hue |
| Blue | `--color-hollr-blue` | `#5aa9f0` | The Codex badge, workspace identity hue |

## Roles

| Role | Token | Points at | Value |
|---|---|---|---|
| Page background | `--color-surface` | `--color-hollr-bg` | `#0b0c0f` |
| Raised surface | `--color-surface-raised` | `--color-hollr-card` | `#1a1b21` |
| Text | `--color-ink` | `--color-hollr-text` | `#e8e9ec` |
| Muted text | `--color-ink-muted` | `--color-hollr-muted` | `#8a8f99` |
| Border | `--color-border` | `--color-hollr-border` | `#2c2f37` |
| Primary action | `--color-brand` | `--color-hollr-accent` | `#7c9cff` |
| Text on primary | `--color-on-brand` | `--color-hollr-on-accent` | `#0b0c0f` |
| Accent surface | `--color-accent` | `--color-hollr-accent-soft` | `rgb(124 156 255 / 20%)` |
| Link | `--color-link` | `--color-hollr-accent` | `#7c9cff` |
| Danger | `--color-danger` | `--color-hollr-red` | `#fc3a4b` |
| Success | `--color-success` | `--color-hollr-green` | `#4fcf8c` |
| Warning | `--color-warning` | `--color-hollr-orange` | `#febc38` |
| Display face | `--font-display` | `--font-hollr-system` | `-apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", system-ui, sans-serif` |
| Body face | `--font-body` | `--font-hollr-system` | same |
| Mono face | `--font-mono` | `--font-hollr-mono` | `ui-monospace, "SF Mono", "JetBrains Mono", Menlo, Consolas, monospace` |

### Named tokens

| Use | Token | Points at |
|---|---|---|
| Sidebar, dialogs, menus, palette | `--color-sidebar` | `--color-hollr-side` |
| Inputs, composer, tool output | `--color-field` | `--color-hollr-raised` |
| Hints, times, counts | `--color-ink-dim` | `--color-hollr-dim` |
| Hover fills, pills, key caps | `--color-wash` | `--color-hollr-wash` |
| Status: agent works | `--color-status-working` | `--color-hollr-purple` |
| Status: waits for you | `--color-status-waiting` | `--color-hollr-orange` |
| Status: new result | `--color-status-result` | `--color-hollr-accent` |
| Status: ready (ring) | `--color-status-idle` | `--color-hollr-dim` |
| Live call, connected | `--color-live` | `--color-hollr-green` |
| omp badge | `--color-agent-omp` | `--color-hollr-orange` |
| Claude Code badge | `--color-agent-claude` | `--color-hollr-pink` |
| Codex badge | `--color-agent-codex` | `--color-hollr-blue` |
| Terminal badge | `--color-agent-terminal` | `--color-hollr-muted` |
| Added diff line | `--color-diff-added` | `--color-hollr-green` |
| Removed diff line | `--color-diff-removed` | `--color-hollr-red` |
| Yellow hue | `--color-hue-yellow` | `--color-hollr-yellow` |
| Cyan hue | `--color-hue-cyan` | `--color-hollr-cyan` |
| Purple hue | `--color-hue-purple` | `--color-hollr-purple` |
| Pink hue | `--color-hue-pink` | `--color-hollr-pink` |
| Blue hue | `--color-hue-blue` | `--color-hollr-blue` |
| Orange hue | `--color-hue-orange` | `--color-hollr-orange` |
| Green hue | `--color-hue-green` | `--color-hollr-green` |

The hue tokens are for workspace identity bars (same name, same colour on every device: accent, purple, orange, cyan,
pink, green, blue, yellow), syntax and terminal colours. Washes of a hue are written inline as
`color-mix(in srgb, var(--color-…) 14%, transparent)`.

## Typography

The system face throughout (SF Pro on macOS, Inter elsewhere), regular for text, 500 for selected options and labels,
600 for card and dialog titles and primary buttons, 650 for page heads. The mono face (SF Mono) carries branches, paths,
tool names, diff lines, agent badges, key caps and the terminal. Section labels are uppercase caption with
`--tracking-caption`. Counts use tabular numerals.

### Type scale

| Step | Size token | Size | Leading token | Leading | Tracking token | Tracking |
|---|---|---|---|---|---|---|
| caption | `--text-caption` | `11px` | `--leading-caption` | `1.4` | `--tracking-caption` | `0.6px` |
| body-sm | `--text-body-sm` | `12px` | `--leading-body-sm` | `1.45` | — | — |
| note | `--text-note` | `13px` | `--leading-note` | `1.45` | — | — |
| body | `--text-body` | `14px` | `--leading-body` | `1.5` | — | — |
| subheading | `--text-subheading` | `15px` | `--leading-subheading` | `1.4` | — | — |
| heading | `--text-heading` | `22px` | `--leading-heading` | `1.3` | — | — |
| display | `--text-display` | `28px` | `--leading-display` | `1.2` | — | — |

Caption: section labels, counts, meta. Body-sm: secondary lines, chips, small buttons. Note: buttons, menu items, tool
steps. Body: text in cards, rows and chat. Subheading: card and dialog titles (600). Heading: page heads (650). Display:
large titles on the phone.

## Spacing & shapes

Base unit 4px; compact desktop density. Page content pads 22px 28px; cards pad 12px 14px; rows are at least 42px tall
and pad 10px 14px.

| Step | Token | Value |
|---|---|---|
| xs | `--space-xs` | `4px` |
| sm | `--space-sm` | `8px` |
| md | `--space-md` | `12px` |
| lg | `--space-lg` | `16px` |
| xl | `--space-xl` | `24px` |
| 2xl | `--space-2xl` | `32px` |
| 3xl | `--space-3xl` | `48px` |

### Radius

| Element | Token | Value |
|---|---|---|
| Key caps, boxed segments | `--radius-sm` | `6px` |
| Buttons, inputs, icon buttons, badges | `--radius-md` | `8px` |
| Option rows, menu items | `--radius-row` | `10px` |
| Cards, row groups, menus | `--radius-lg` | `12px` |
| Dialogs, command palette | `--radius-dialog` | `14px` |
| Large sheets | `--radius-xl` | `16px` |
| The composer | `--radius-composer` | `18px` |
| Pills, segmented tracks, toggles | `--radius-pill` | `999px` |

### Shadows

| Use | Token | Value |
|---|---|---|
| Cards | `--shadow-card` | `none` |
| Dialogs, command palette | `--shadow-overlay` | `0 12px 34px rgb(0 0 0 / 38%)` |
| Menus, popovers | `--shadow-menu` | `0 10px 30px rgb(0 0 0 / 35%)` |

### Layout

| Measure | Token | Value |
|---|---|---|
| Sidebar width | `--size-sidebar` | `260px` |
| Compact control height | `--size-control` | `30px` |

The app window is 1280 × 820 (minimum 900 × 560): sidebar on the left in `--color-sidebar` with a 1px
`--color-border` right edge, the current view on the right on `--color-surface`.

## Components

Component files live in `design-systems/default/components/`; each is a set of variants styled with the tokens above.

### Button (`button.html`)
`--color-surface-raised` fill, 1px `--color-border`, `--radius-md`, padding 6px 12px, `--text-note`. Primary:
`--color-brand` fill and border, `--color-on-brand` text, 600. Danger: card fill, `--color-danger` text. Danger-solid:
`--color-danger` fill, white text, 600 – only for the final confirm of a destructive dialog. Ghost: no fill, no border,
`--color-ink-muted` text. Small: `--text-body-sm`, padding 4px 10px. Hover: border turns `--color-brand`.

### Icon button (`icon-button.html`)
30px square, `--radius-md`, a 16px line icon in `--color-ink-muted`. Active: `--color-accent` fill, `--color-ink` icon.

### Status dot (`status-dot.html`)
9px circle. Working `--color-status-working` (breathes), waiting `--color-status-waiting`, new result
`--color-status-result`, ready a 1.5px `--color-status-idle` ring, no agent a 4px `--color-ink-dim` dot.

### Agent badge (`agent-badge.html`)
28px square (38px large), `--radius-md`, mono bold 10px: `omp`, `CC`, `cx`, `>_` in the agent's colour on a 14 % wash
of it.

### Segmented control (`segmented.html`)
Pill: `--color-surface-raised` track, `--radius-pill`, 2px inset; the selected segment `--color-surface` and 500,
others `--color-ink-muted` (the chat/terminal switch). Ring: `--radius-md` track with a hairline, the selected segment
`--color-field` with a 1px `--color-border` ring (the desktop's sidebar and panel switches). Boxed: like ring, the
selected segment `--color-accent` (the phone's filters). Two options: hide the third with `show-third`.

### Toggle (`toggle.html`)
34 × 20 track, `--radius-pill`; off `--color-border`, on `--color-success`; a 16px white knob.

### Input (`input.html`)
`--color-field` fill, 1px `--color-border`, `--radius-md`, padding 8px 10px. Focus: border `--color-brand`.

### Select, radio, slider (`select.html`, `radio.html`, `slider.html`)
Select: an input box with the value and a muted chevron; small (padding 4px 8px) in settings rows. Radio: 16px circle,
off a 1px `--color-ink-dim` ring on `--color-field`, on a 5px `--color-brand` ring around white. Slider: 4px
`--color-border` track, `--color-brand` fill, a 16px white knob with a small shadow (the native range in accent).

### Pill (`pill.html`)
11px, padding 1px 8px, `--radius-pill`, `--color-wash` fill, `--color-ink-muted` text; tinted variants use a 14 % wash
of a status colour with that colour as text.

### Key cap (`kbd.html`)
Mono 12px `--color-ink-muted`, padding 3px 8px, 1px `--color-wash` outline, `--radius-sm`.

### Section header (`section-header.html`)
Uppercase `--text-caption` `--color-ink-muted` with `--tracking-caption`, an optional dim count on the right.

### Card and rows (`card.html`, `rows.html`)
Card: `--color-surface-raised`, 1px `--color-border`, `--radius-lg`, padding 12px 14px. Rows: the same box, no padding,
rows of at least 42px padded 10px 14px with 1px `--color-border` between them; hover `--color-wash`.

### Progress meter, project bar, recommended badge
Progress: 5px capsule, `--color-wash` track, `--color-success` fill. Project bar: 4 × 13px `--radius-sm`-ish bar in a
workspace hue before a project name. Recommended badge: "Empfohlen", caption 600, `--color-brand` text on
`--color-accent`, pill.

## Do's and Don'ts

### Do
- Put the page on `--color-surface`, chrome (sidebar, dialogs, menus) on `--color-sidebar`, content boxes on
  `--color-surface-raised`, and anything you type into on `--color-field`.
- Separate with 1px `--color-border` hairlines, not shadows; reserve `--shadow-overlay` and `--shadow-menu` for floating
  layers.
- Show state with colour that means it: `--color-status-working`, `--color-status-waiting`, `--color-status-result`,
  `--color-live`.
- Use `--font-mono` for anything that is code, a path, a branch, a model id or a key.

### Don't
- Don't use `--color-brand` as decoration: it is the one action, link, focus and selection colour.
- Don't use `--color-danger` for anything but errors, destructive actions and removed lines.
- Don't invent agent colours: omp is always `--color-agent-omp`, Claude Code `--color-agent-claude`, Codex
  `--color-agent-codex`.
- Don't put text below `--text-caption`.

## Agent prompt guide

| Use | Token | Value |
|---|---|---|
| Window background | `--color-surface` | `#0b0c0f` |
| Sidebar and dialogs | `--color-sidebar` | `#121318` |
| Cards | `--color-surface-raised` | `#1a1b21` |
| Text | `--color-ink` | `#e8e9ec` |
| Secondary text | `--color-ink-muted` | `#8a8f99` |
| Primary action | `--color-brand` | `#7c9cff` |

- "A settings group: a section header, then a rows card (`--color-surface-raised`, 1px `--color-border`,
  `--radius-lg`) with rows of a muted 16px icon, the title in `--color-ink` and a toggle on the right."
- "A session row in the sidebar: status dot, agent badge, the session title at `--text-note` and its time in
  `--color-ink-dim` on the right; selected rows get a `--color-wash` fill and `--radius-md`."
- "A dialog: `--color-sidebar`, 1px `--color-border`, `--radius-dialog`, `--shadow-overlay`, a 15px 600 title, body in
  `--color-ink-muted`, a ghost and a primary button on the right."
