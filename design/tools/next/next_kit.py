"""Hollr Next – shared shell kit for the Recto redesign pages (project /Users/martin/projects/hollr/design).

Import:  sys.path.insert(0, "/tmp/hollr-next"); from next_kit import *
Every function returns HTML (inline styles with Hollr Next role tokens, no data-node-id – Recto assigns them).

  desktop(title, main, nav="inbox", top=None, theme="hollr-next", inspector=None, space="hollr", session=None)
      → a whole 1280×820 desktop frame: sidebar + top bar + your main content (+ optional 360 px inspector)
  iphone(title, body, tab="inbox", theme="hollr-next", large_title=True, top_right="", sheet=None, tabbar=True)
      → a whole 390×844 iPhone frame: status bar, large title, scrollable body, tab bar with the Live orb
  page(frames, title)  → the full page file text (doctype, theme link, body) around frames
  ic(name, size=16, color="currentColor")   lucide-style line icons; see ICONS
  badge(agent) agent badge · pill(text, tone) status chip · btn(text, kind, icon) · dot(tone) · card(inner, style)
  topbar(crumbs, actions) the 52 px top bar with the ⌘K field (desktop() calls it for you)
"""

ICONS = {
    "inbox": "M22 12h-6l-2 3h-4l-2-3H2M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z",
    "grid": "M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z",
    "search": "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3",
    "puzzle": "M19.4 13a2.5 2.5 0 0 0 0-5H18V5a2 2 0 0 0-2-2h-3v1.5a2.5 2.5 0 0 1-5 0V3H5a2 2 0 0 0-2 2v3h1.5a2.5 2.5 0 0 1 0 5H3v3a2 2 0 0 0 2 2h3v-1.5a2.5 2.5 0 0 1 5 0V21h3a2 2 0 0 0 2-2v-3h1.4z",
    "castle": "M3 21h18M5 21V9l3-2V4h2v2h4V4h2v3l3 2v12M10 21v-4a2 2 0 0 1 4 0v4",
    "settings": "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z",
    "plus": "M12 5v14M5 12h14",
    "mic": "M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3",
    "x": "M18 6 6 18M6 6l12 12",
    "chevron-right": "m9 18 6-6-6-6",
    "chevron-down": "m6 9 6 6 6-6",
    "chevron-left": "m15 18-6-6 6-6",
    "git": "M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9",
    "file": "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6",
    "folder": "M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2z",
    "globe": "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20",
    "info": "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01",
    "terminal": "M4 17l6-6-6-6M12 19h8",
    "message": "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",
    "check": "M20 6 9 17l-5-5",
    "check-circle": "M22 11.08V12a10 10 0 1 1-5.93-9.14M22 4 12 14.01l-3-3",
    "alert": "M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0zM12 9v4M12 17h.01",
    "help": "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3M12 17h.01",
    "shield": "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z",
    "send": "M12 19V5M5 12l7-7 7 7",
    "paperclip": "m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48",
    "slash": "M22 2 2 22",
    "sparkles": "M12 3l1.9 5.8L20 10.7l-5.8 1.9L12 18.5l-1.9-5.9L4.2 10.7l5.9-1.9zM19 3v4M21 5h-4",
    "clock": "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2",
    "play": "M7 4l13 8-13 8z",
    "pause": "M6 4h4v16H6zM14 4h4v16h-4z",
    "refresh": "M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6",
    "more": "M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM19 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM5 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z",
    "branch": "M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9",
    "server": "M2 4h20v6H2zM2 14h20v6H2zM6 7h.01M6 17h.01",
    "laptop": "M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55A1 1 0 0 1 20.38 20H3.62a1 1 0 0 1-.9-1.45L4 16",
    "phone": "M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM12 18h.01",
    "bell": "M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0",
    "lock": "M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z",
    "eye": "M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
    "wave": "M2 12h2M6 8v8M10 5v14M14 8v8M18 10v4M22 12h0",
    "volume": "M11 5 6 9H2v6h4l5 4zM15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14",
    "layers": "M12 2 2 7l10 5 10-5zM2 17l10 5 10-5M2 12l10 5 10-5",
    "download": "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3",
    "link": "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
    "sidebar": "M3 3h18v18H3zM9 3v18",
    "panel-right": "M3 3h18v18H3zM15 3v18",
    "command": "M18 3a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3H6a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3V6a3 3 0 0 0-3-3 3 3 0 0 0-3 3 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 3 3 0 0 0-3-3z",
    "zap": "M13 2 3 14h9l-1 8 10-12h-9z",
    "gauge": "M12 14l4-4M3.34 19a10 10 0 1 1 17.32 0",
    "trash": "M3 6h18M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6M9 6V4h6v2",
    "edit": "M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z",
    "copy": "M9 9h13v13H9zM5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1",
    "external": "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3",
    "filter": "M22 3H2l8 9.46V19l4 2v-8.54z",
    "list": "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
    "star": "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z",
    "moon": "M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z",
    "sun": "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42",
    "tablet": "M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM12 18h.01",
    "maximize": "M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3",
    "columns": "M3 3h18v18H3zM12 3v18",
    "wifi-off": "M2 2l20 20M8.5 16.4a5 5 0 0 1 7 0M2 8.8a15 15 0 0 1 4.2-2.8M10.7 5.1A15 15 0 0 1 22 8.8M5 12.9a10 10 0 0 1 5.2-2.8M19 12.9a10 10 0 0 0-2.4-1.7M12 20h.01",
    "arrow-up": "M12 19V5M5 12l7-7 7 7",
    "arrow-down": "M12 5v14M19 12l-7 7-7-7",
    "arrow-right": "M5 12h14M13 5l7 7-7 7",
    "bookmark": "M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z",
}


def ic(name, size=16, color="currentColor", stroke=1.75, style=""):
    d = ICONS[name]
    return (f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="{color}" stroke-width="{stroke}" '
            f'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex: none{"; " + style if style else ""}"><path d="{d}"/></svg>')


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;")


AGENTS = {"omp": ("omp", "--color-agent-omp"), "claude": ("CC", "--color-agent-claude"), "codex": ("cx", "--color-agent-codex"), "shell": ("&gt;_", "--color-agent-terminal")}


def badge(agent, size=24):
    label, var = AGENTS[agent]
    fs = 10 if size <= 24 else 12
    return (f'<span style="display: inline-flex; align-items: center; justify-content: center; flex: none; width: {size}px; height: {size}px; '
            f'border-radius: var(--radius-sm); background: color-mix(in srgb, var({var}) 16%, transparent); color: var({var}); '
            f'font: 700 {fs}px/1 var(--font-mono)">{label}</span>')


TONES = {"working": "--color-status-working", "waiting": "--color-status-waiting", "result": "--color-status-result",
         "live": "--color-live", "success": "--color-success", "danger": "--color-danger", "idle": "--color-ink-dim",
         "brand": "--color-brand", "neutral": "--color-ink-muted"}


def dot(tone, size=7, glow=False):
    var = TONES[tone]
    g = f"; box-shadow: 0 0 0 3px color-mix(in srgb, var({var}) 22%, transparent)" if glow else ""
    return f'<span style="display: inline-block; flex: none; width: {size}px; height: {size}px; border-radius: 50%; background: var({var}){g}"></span>'


def pill(text, tone="neutral", with_dot=False):
    var = TONES[tone]
    bg = "var(--color-wash)" if tone == "neutral" else f"color-mix(in srgb, var({var}) 14%, transparent)"
    return (f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 9px; border-radius: var(--radius-pill); '
            f'background: {bg}; color: var({var}); font-size: var(--text-body-sm); font-weight: 500; white-space: nowrap; flex: none">'
            f'{dot(tone, 6) if with_dot else ""}{text}</span>')


def btn(text="", kind="secondary", icon=None, small=False):
    h = 28 if small else 32
    pad = "0 10px" if small else "0 14px"
    if not text:
        pad = "0"
    styles = {
        "primary": "background: var(--color-brand); color: var(--color-on-brand); font-weight: 600",
        "secondary": "background: var(--color-field); color: var(--color-ink); box-shadow: inset 0 0 0 1px var(--color-border)",
        "ghost": "background: transparent; color: var(--color-ink-muted)",
        "danger": "background: color-mix(in srgb, var(--color-danger) 12%, transparent); color: var(--color-danger); font-weight: 500",
    }[kind]
    w = f"; width: {h}px; justify-content: center" if not text else ""
    return (f'<span role="button" style="display: inline-flex; align-items: center; gap: 7px; height: {h}px; padding: {pad}; border-radius: var(--radius-md); '
            f'font-size: var(--text-note); font-weight: 500; white-space: nowrap; flex: none; {styles}{w}">'
            f'{ic(icon, 15) if icon else ""}{text}</span>')


def card(inner, style=""):
    return (f'<div style="background: var(--color-surface-raised); border-radius: var(--radius-lg); box-shadow: var(--shadow-card); '
            f'padding: 16px; {style}">{inner}</div>')


def caption(text, right=""):
    return (f'<div style="display: flex; align-items: center; justify-content: space-between; margin: 0 0 10px; color: var(--color-ink-dim); '
            f'font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase">'
            f'<span>{text}</span><span style="text-transform: none; letter-spacing: 0; font-weight: 500">{right}</span></div>')


# ---------------------------------------------------------------- desktop shell

MACHINES = [("wk", "workr", "live", True), ("mm", "mac-mini", "live", False), ("b1", "build-01", "idle", False)]

SPACES = [
    ("hollr", "--color-hue-purple", [("omp", "Dashboard-Limits", "working"), ("claude", "Recto-Export", "waiting"), ("codex", "Inbox-Sync", "working")]),
    ("tendr", "--color-hue-cyan", [("omp", "TENDR-412 Pairing-Code", "working")]),
    ("magicfink", "--color-hue-pink", []),
    ("dotfiles", "--color-hue-green", []),
]


def _machine(initials, name, tone, selected):
    ring = "box-shadow: 0 0 0 2px var(--color-sidebar), 0 0 0 4px var(--color-brand);" if selected else ""
    return (f'<span title="{name}" style="position: relative; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; '
            f'border-radius: 50%; background: var(--color-field); color: var(--color-ink); font-size: 11px; font-weight: 650; {ring} flex: none">{initials}'
            f'<span style="position: absolute; right: -1px; bottom: -1px; width: 9px; height: 9px; border-radius: 50%; background: var({TONES[tone]}); '
            f'box-shadow: 0 0 0 2px var(--color-sidebar)"></span></span>')


def _nav(icon, label, selected=False, right=""):
    bg = "background: var(--color-wash); color: var(--color-ink);" if selected else "color: var(--color-ink-muted);"
    return (f'<div style="display: flex; align-items: center; gap: 10px; height: 32px; padding: 0 10px; border-radius: var(--radius-md); {bg} '
            f'font-size: var(--text-note); font-weight: 500">{ic(icon, 16)}<span style="flex: 1">{label}</span>{right}</div>')


def _count(n, tone):
    var = TONES[tone]
    return (f'<span style="min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: color-mix(in srgb, var({var}) 18%, transparent); '
            f'color: var({var}); font-size: 11px; font-weight: 650; display: inline-flex; align-items: center; justify-content: center">{n}</span>')


def sidebar(nav="inbox", space="hollr", session=None, live=True, inbox_count=2, machines=None, live_label="hollr"):
    """nav: inbox | overview | spaces | search | space | sandcastle | settings | none.
    machines: list of (initials, name, tone, selected) – tone live|waiting|idle|danger (offline = danger)."""
    navs = [("inbox", "Inbox", "inbox", _count(inbox_count, "waiting") if inbox_count else ""), ("grid", "Übersicht", "overview", ""),
            ("layers", "Spaces", "spaces", ""), ("search", "Suche", "search", '<span style="color: var(--color-ink-dim); font-size: 11px">⌘K</span>')]
    nav_html = "".join(_nav(i, l, nav == key, r) for i, l, key, r in navs)
    spaces = []
    for name, hue, sessions in SPACES:
        sel = nav == "space" and name == space and not session
        dots = "".join(dot(s[2], 6) for s in sessions)
        bg = "background: var(--color-wash);" if sel else ""
        spaces.append(
            f'<div style="display: flex; align-items: center; gap: 9px; height: 30px; padding: 0 10px; border-radius: var(--radius-md); {bg}">'
            f'<span style="width: 3px; height: 14px; border-radius: 2px; background: var({hue}); flex: none"></span>'
            f'<span style="flex: 1; font-size: var(--text-note); font-weight: 550; color: var(--color-ink)">{name}</span>'
            f'<span style="display: inline-flex; gap: 4px">{dots}</span></div>')
        if name == space:
            for agent, title, tone in sessions:
                ssel = session == title
                sbg = "background: var(--color-accent); color: var(--color-ink);" if ssel else "color: var(--color-ink-muted);"
                spaces.append(
                    f'<div style="display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 10px 0 22px; border-radius: var(--radius-md); {sbg} font-size: var(--text-body-sm)">'
                    f'{badge(agent, 18)}<span style="flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</span>{dot(tone, 6)}</div>')
    live_html = (
        '<div style="display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: var(--radius-lg); background: color-mix(in srgb, var(--color-live) 10%, var(--color-surface-raised)); box-shadow: var(--glow-live)">'
        '<span style="width: 28px; height: 28px; border-radius: 50%; background: radial-gradient(circle at 35% 35%, color-mix(in srgb, var(--color-live) 70%, white), var(--color-live)); flex: none"></span>'
        f'<span style="flex: 1; display: grid"><b style="font-size: var(--text-note); font-weight: 600">Live · {live_label}</b><span style="font-size: 11px; color: var(--color-live)">hört zu</span></span>'
        f'{btn("", "ghost", "mic", True)}{btn("", "danger", "x", True)}</div>'
        if live else
        '<div style="display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
        f'<span style="width: 28px; height: 28px; border-radius: 50%; background: var(--color-field); display: inline-flex; align-items: center; justify-content: center; color: var(--color-live); flex: none">{ic("mic", 15)}</span>'
        '<span style="flex: 1; font-size: var(--text-note); color: var(--color-ink-muted)">Live starten</span><span style="font-size: 11px; color: var(--color-ink-dim)">⌥Space</span></div>'
    )
    return (
        '<aside style="display: flex; flex-direction: column; width: var(--size-sidebar); flex: none; background: var(--color-sidebar); padding: 0 10px 12px; box-sizing: border-box; gap: 14px">'
        '<div style="display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 4px">'
        '<span style="display: inline-flex; gap: 7px">' + "".join(f'<span style="width: 11px; height: 11px; border-radius: 50%; background: {c}"></span>' for c in ("#ff5f57", "#febc2e", "#28c840")) + '</span>'
        f'<span style="flex: 1"></span>{btn("", "ghost", "sidebar", True)}</div>'
        '<div style="display: flex; align-items: center; gap: 10px; padding: 0 6px">'
        + "".join(_machine(*m) for m in (machines or MACHINES))
        + f'<span style="width: 28px; height: 28px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; color: var(--color-ink-dim); box-shadow: inset 0 0 0 1px var(--color-border-strong)">{ic("plus", 14)}</span></div>'
        f'<nav style="display: grid; gap: 2px">{nav_html}</nav>'
        f'<div style="display: grid; gap: 2px">{caption("Spaces", ic("plus", 13))}{"".join(spaces)}</div>'
        f'<div style="display: grid; gap: 2px">{caption("Plugins")}{_nav("castle", "Sandcastle", nav == "sandcastle", _count(1, "waiting"))}</div>'
        '<span style="flex: 1"></span>'
        f'{live_html}'
        '<div style="display: flex; align-items: center; gap: 10px; padding: 0 6px">'
        '<span style="width: 26px; height: 26px; border-radius: 50%; background: linear-gradient(135deg, var(--color-hue-blue), var(--color-hue-purple)); color: white; font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center">MF</span>'
        '<span style="flex: 1; font-size: var(--text-note); color: var(--color-ink-muted)">Martin</span>'
        f'<span style="color: {"var(--color-ink)" if nav == "settings" else "var(--color-ink-dim)"}">{ic("settings", 16)}</span></div>'
        '</aside>'
    )


def topbar(crumbs="", actions=""):
    return (
        '<header style="display: flex; align-items: center; gap: 12px; height: 52px; padding: 0 16px 0 24px; flex: none">'
        f'<div style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; font-size: var(--text-note); color: var(--color-ink-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{crumbs}</div>'
        '<div style="display: flex; align-items: center; gap: 8px; width: 320px; height: 32px; padding: 0 10px; border-radius: var(--radius-md); background: var(--color-field); '
        f'color: var(--color-ink-dim); font-size: var(--text-note)">{ic("search", 14)}<span style="flex: 1">Suchen oder Befehl …</span>'
        '<span style="font-size: 11px; padding: 1px 6px; border-radius: 6px; box-shadow: inset 0 0 0 1px var(--color-border-strong)">⌘K</span></div>'
        f'<div style="flex: 1; display: flex; justify-content: flex-end; align-items: center; gap: 6px">{actions}</div>'
        '</header>'
    )


def desktop(title, main, nav="inbox", crumbs="", actions="", theme="hollr-next", inspector=None, space="hollr", session=None, live=False, inbox_count=2, machines=None, live_label="hollr"):
    insp = (f'<aside style="width: 360px; flex: none; background: var(--color-sidebar); display: flex; flex-direction: column; overflow: hidden">{inspector}</aside>'
            if inspector else "")
    return (
        f'<main data-artboard="{title}" data-design-system="{theme}" style="position: relative; display: flex; box-sizing: border-box; width: 1280px; height: 820px; overflow: hidden; '
        'background: var(--color-surface); color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body)">\n'
        f'{sidebar(nav, space, session, live, inbox_count, machines, live_label)}\n'
        '<section style="flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: hidden">\n'
        f'{topbar(crumbs, actions)}\n'
        f'<div style="flex: 1; min-height: 0; display: flex; overflow: hidden"><div style="flex: 1; min-width: 0; overflow: hidden; position: relative">{main}</div>{insp}</div>\n'
        '</section>\n</main>\n'
    )


# ---------------------------------------------------------------- iPhone shell

def tabbar(tab="inbox", inbox_count=2, live_on=False):
    def item(key, icon, label, badge_n=None):
        col = "var(--color-brand)" if key == tab else "var(--color-ink-dim)"
        b = (f'<span style="position: absolute; top: -4px; left: 50%; margin-left: 6px; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; '
             f'background: var(--color-status-waiting); color: var(--color-surface); font-size: 10px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center">{badge_n}</span>') if badge_n else ""
        return (f'<span style="position: relative; flex: 1; display: grid; justify-items: center; gap: 3px; color: {col}; font-size: 10px; font-weight: 500">'
                f'{ic(icon, 23)}{b}<span>{label}</span></span>')
    orb = ('<span style="flex: 1; display: grid; justify-items: center"><span style="margin-top: -22px; width: 56px; height: 56px; border-radius: 50%; '
           f'background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--color-live) 65%, white), var(--color-live) 70%); box-shadow: {"var(--glow-live), " if live_on else ""}var(--shadow-float); '
           f'display: inline-flex; align-items: center; justify-content: center; color: #04120b">{ic("mic", 24, stroke=2)}</span></span>')
    return (
        '<nav style="position: absolute; left: 0; right: 0; bottom: 0; height: 84px; padding: 8px 8px 0; box-sizing: border-box; display: flex; align-items: flex-start; '
        'background: color-mix(in srgb, var(--color-sidebar) 92%, transparent); box-shadow: 0 -1px 0 var(--color-border)">'
        f'{item("inbox", "inbox", "Inbox", inbox_count or None)}{item("spaces", "layers", "Spaces")}{orb}{item("search", "search", "Suche")}{item("more", "more", "Mehr")}'
        '<span style="position: absolute; left: 50%; bottom: 8px; width: 134px; height: 5px; margin-left: -67px; border-radius: 3px; background: var(--color-ink)"></span></nav>'
    )


def statusbar():
    return ('<div style="display: flex; align-items: center; justify-content: space-between; height: 54px; padding: 14px 32px 0; box-sizing: border-box; '
            'font-size: 16px; font-weight: 600; flex: none"><span>9:41</span><span style="width: 120px; height: 34px; border-radius: 20px; background: #000; margin-top: -10px"></span>'
            '<span style="display: inline-flex; gap: 6px; align-items: center"><span style="font-size: 12px">●●●</span><span style="width: 25px; height: 12px; border-radius: 3px; box-shadow: inset 0 0 0 1.5px currentColor"></span></span></div>')


def iphone(title, body, tab="inbox", theme="hollr-next", large_title=True, top_right="", sheet=None, tabbar_on=True, nav_left="", name=None, inbox_count=2, live_on=False):
    head = (f'<div style="display: flex; align-items: flex-end; justify-content: space-between; gap: 10px; padding: 4px 16px 10px; flex: none">'
            f'<h1 style="margin: 0; font-size: var(--text-display); line-height: var(--leading-display); letter-spacing: var(--tracking-display); font-weight: 700">{title}</h1>'
            f'<div style="display: flex; gap: 6px; padding-bottom: 4px">{top_right}</div></div>') if large_title else (
            f'<div style="display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 12px; flex: none">{nav_left}'
            f'<b style="flex: 1; text-align: center; font-size: 17px; font-weight: 600">{title}</b><div style="display: flex; gap: 6px">{top_right}</div></div>')
    return (
        f'<main data-artboard="iPhone · {name or title}" data-design-system="{theme}" style="position: relative; display: flex; flex-direction: column; box-sizing: border-box; '
        'width: 390px; height: 844px; overflow: hidden; background: var(--color-surface); color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body)">\n'
        f'{statusbar()}{head}\n<div style="flex: 1; min-height: 0; overflow: hidden; padding: 0 16px {100 if tabbar_on else 24}px">{body}</div>\n'
        f'{tabbar(tab, inbox_count, live_on) if tabbar_on else ""}{sheet or ""}</main>\n'
    )


def page(frames, title):
    return (
        '<!doctype html>\n<html lang="de">\n<head>\n<meta charset="utf-8">\n'
        f'<title>Hollr Next · {title}</title>\n<link rel="stylesheet" href="../theme.css">\n</head>\n'
        '<body style="margin: 0; font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body); color: var(--color-ink); background: var(--color-surface)">\n'
        + "".join(frames) + '</body>\n</html>\n'
    )


if __name__ == "__main__":
    demo = desktop("Shell · Referenz", '<div style="padding: 28px"><h1 style="margin: 0; font-size: var(--text-display); letter-spacing: var(--tracking-display); font-weight: 650">Inbox</h1></div>')
    phone = iphone("Inbox", card("Inhalt"))
    open("/tmp/hollr-next/shell.html", "w").write(page([demo, phone], "Shell"))
    print("wrote /tmp/hollr-next/shell.html")
