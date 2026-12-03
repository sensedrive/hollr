# Hollr Hell — Style Reference
> the same cockpit in daylight: white page, GitHub-like greys, one blue accent

**Theme:** light · **Source:** derived from the Hollr code (`desktop/src/app.css` `prefers-color-scheme: light`, `ios/Sources/Hollr/Design/Palette.swift` `hollrLight`) on 2026-12-02

Values in this file are for reading. `theme.css` (the `[data-design-system="hollr-light"]` block) is the source of truth.

## Summary

The light variant of Hollr ("Hollr Hell" in Settings → Design). Every token name, component and rule of the default
system (`DESIGN.md` at the project root) holds; only the palette changes: a white page, a pale grey sidebar and cards,
ink close to black, and a blue accent. Hues are darker so they read on white. Text on the accent is white. Mark a frame's
root `data-design-system="hollr-light"` and style it with the same roles.

## Colors

| Name | Value | Role |
|---|---|---|
| Page | `#ffffff` | Window background |
| Sidebar | `#f4f5f8` | Sidebar, dialogs, menus |
| Card | `#eef0f4` | Cards, row groups, secondary buttons |
| Raised | `#f7f8fa` | Inputs, composer, tool output |
| Text | `#1f2328` | Body text |
| Muted | `#59636e` | Secondary text |
| Dim | `#6e7781` | Hints, times, counts |
| Border | `#d0d7de` | Hairlines |
| Accent | `#0969da` | Primary action, links, focus, selection |
| Red | `#cf222e` | Errors, removed lines |
| Green | `#1a7f37` | Live, success, added lines |
| Yellow | `#9a6700` | Warnings |
| Orange | `#bc4c00` | Waits for you, omp |
| Purple | `#8250df` | Working |
| Cyan | `#1b7c83` | Identity hue |
| Pink | `#bf3989` | Claude Code |
| Blue | `#0969da` | Codex |

## Roles

The same role and named tokens as the default system, pointing at the palette above.

## Typography

As the default system.

## Spacing & shapes

As the default system. Floating layers use a lighter shadow (`0 12px 34px rgb(31 35 40 / 16%)`).

## Components

The default system's components (`design-systems/default/components/`) re-theme inside a `hollr-light` frame.

## Do's and Don'ts

As the default system.

## Agent prompt guide

Mark the frame root `data-design-system="hollr-light"`, then write exactly what you would write for the dark theme.
