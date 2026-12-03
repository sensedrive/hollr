"""Hollr Next – Einstellungen, Server & Geräte, Werkzeuge, Plugins.
Writes pages/next-settings.html, -2, -3 in /Users/martin/projects/hollr/design."""
import sys
sys.path.insert(0, "/tmp/hollr-next")
import next_kit
from next_kit import *

next_kit.ICONS.update({
    "sliders": "M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6",
    "palette": "M12 22a10 10 0 1 1 10-10c0 2.5-2 3.5-4 3.5h-2a2 2 0 0 0-1.5 3.3A1.9 1.9 0 0 1 12 22zM7.5 10.5h.01M10.5 7h.01M15 7.5h.01",
    "key": "M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.78 7.78 5.5 5.5 0 0 1 7.78-7.78zM15.5 7.5l3 3L22 7l-3-3",
    "wrench": "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z",
    "cpu": "M4 4h16v16H4zM9 9h6v6H9zM9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3",
    "gift": "M20 12v10H4V12M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z",
    "activity": "M22 12h-4l-3 9L9 3l-3 9H2",
    "plug": "M12 22v-5M9 8V2M15 8V2M18 8v5a6 6 0 0 1-12 0V8z",
    "network": "M9 2h6v6H9zM2 16h6v6H2zM16 16h6v6h-6zM5 16v-3h14v3M12 12V8",
    "up": "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM16 12l-4-4-4 4M12 16V8",
    "wifi-off": "M1 1l22 22M16.72 11.06A10.94 10.94 0 0 1 19 12.55M5 12.55a10.94 10.94 0 0 1 5.17-2.39M10.71 5.05A16 16 0 0 1 22.58 9M1.42 9a15.91 15.91 0 0 1 4.7-2.88M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01",
    "qr": "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM18 18h3v3h-3zM14 20h2M20 14v2",
    "fingerprint": "M12 11v3a8 8 0 0 1-1 4M8 11a4 4 0 0 1 8 0v1M5 13v-2a7 7 0 0 1 14 0v3M16 16a14 14 0 0 1-1 5M8 15a11 11 0 0 1-2 5",
    "languages": "M5 8l6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6",
    "monitor": "M2 3h20v14H2zM8 21h8M12 17v4",
    "hard-drive": "M22 12H2M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11zM6 16h.01M10 16h.01",
    "rotate": "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5",
    "user": "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
    "grip": "M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01",
})

ROOT = "/Users/martin/projects/hollr/design/pages/"

# ---------------------------------------------------------------- small controls


def toggle(on=True, disabled=False):
    track = "background: var(--color-brand)" if on else "background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border-strong)"
    knob = "#ffffff" if on else "var(--color-ink-muted)"
    op = "; opacity: 0.45" if disabled else ""
    return (f'<span role="switch" style="display: inline-flex; align-items: center; justify-content: {"flex-end" if on else "flex-start"}; box-sizing: border-box; '
            f'width: 38px; height: 22px; padding: 2px; border-radius: var(--radius-pill); flex: none; {track}{op}">'
            f'<span style="width: 18px; height: 18px; border-radius: 50%; background: {knob}; box-shadow: 0 1px 2px rgb(0 0 0 / 30%)"></span></span>')


def seg(options, sel, small=False):
    h = 28 if small else 30
    items = []
    for o in options:
        s = o == sel
        st = ("background: var(--color-elevated); color: var(--color-ink); box-shadow: var(--shadow-card)" if s
              else "color: var(--color-ink-muted)")
        items.append(f'<span style="display: inline-flex; align-items: center; height: {h - 6}px; padding: 0 12px; border-radius: var(--radius-pill); '
                     f'font-size: var(--text-body-sm); font-weight: {600 if s else 500}; white-space: nowrap; {st}">{o}</span>')
    return (f'<span style="display: inline-flex; align-items: center; gap: 2px; height: {h}px; padding: 3px; box-sizing: border-box; '
            f'border-radius: var(--radius-pill); background: var(--color-field); flex: none">{"".join(items)}</span>')


def select(text, mono=False, width=None, muted=False):
    w = f"width: {width}px; " if width else ""
    font = "font-family: var(--font-mono); font-size: var(--text-body-sm)" if mono else "font-size: var(--text-note)"
    col = "var(--color-ink-muted)" if muted else "var(--color-ink)"
    return (f'<span style="display: inline-flex; align-items: center; gap: 8px; {w}height: 32px; padding: 0 10px 0 12px; box-sizing: border-box; '
            f'border-radius: var(--radius-md); background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border); color: {col}; {font}; flex: none">'
            f'<span style="flex: 1; white-space: nowrap">{text}</span>{ic("chevron-down", 14, "var(--color-ink-dim)")}</span>')


def field(text, placeholder=False, mono=False, width=None, focus=False):
    w = f"width: {width}px; " if width else "flex: 1; min-width: 0; "
    col = "var(--color-ink-dim)" if placeholder else "var(--color-ink)"
    ring = ("box-shadow: inset 0 0 0 1px var(--color-brand), 0 0 0 3px color-mix(in srgb, var(--color-brand) 22%, transparent)" if focus
            else "box-shadow: inset 0 0 0 1px var(--color-border)")
    font = "font-family: var(--font-mono); font-size: var(--text-body-sm)" if mono else "font-size: var(--text-note)"
    caret = '<span style="width: 1.5px; height: 16px; margin-left: 1px; background: var(--color-brand)"></span>' if focus else ""
    return (f'<span style="display: inline-flex; align-items: center; {w}height: 36px; padding: 0 12px; box-sizing: border-box; border-radius: var(--radius-md); '
            f'background: var(--color-field); {ring}; color: {col}; {font}; white-space: nowrap">{text}{caret}</span>')


def slider(pct, width=200, tone="--color-brand"):
    fill = int(width * pct / 100)
    return (f'<span style="position: relative; display: inline-block; width: {width}px; height: 18px; flex: none">'
            f'<span style="position: absolute; left: 0; top: 7px; width: {width}px; height: 4px; border-radius: 2px; background: var(--color-wash)"></span>'
            f'<span style="position: absolute; left: 0; top: 7px; width: {fill}px; height: 4px; border-radius: 2px; background: var({tone})"></span>'
            f'<span style="position: absolute; left: {fill - 9}px; top: 0; width: 18px; height: 18px; border-radius: 50%; background: #ffffff; box-shadow: 0 1px 4px rgb(0 0 0 / 35%)"></span></span>')


def bar(pct, tone="--color-status-working", width=None, h=4):
    w = f"width: {width}px; flex: none" if width else "flex: 1"
    return (f'<span style="display: flex; {w}; height: {h}px; border-radius: {h}px; background: var(--color-wash); overflow: hidden">'
            f'<span style="width: {pct}%; height: {h}px; border-radius: {h}px; background: var({tone})"></span></span>')


def mono(t, col="var(--color-ink-muted)", size="var(--text-body-sm)"):
    return f'<span style="font-family: var(--font-mono); font-size: {size}; color: {col}; white-space: nowrap">{t}</span>'


def kbd(t):
    return (f'<span style="display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: 6px; box-shadow: inset 0 0 0 1px var(--color-border-strong); '
            f'font-size: 11px; color: var(--color-ink-muted); white-space: nowrap">{t}</span>')


def code(t, copy=True):
    c = f'<span style="color: var(--color-ink-dim)">{ic("copy", 14)}</span>' if copy else ""
    return (f'<div style="display: flex; align-items: center; gap: 10px; height: 36px; padding: 0 12px; box-sizing: border-box; border-radius: var(--radius-md); '
            f'background: var(--color-field); font-family: var(--font-mono); font-size: var(--text-body-sm); color: var(--color-ink)">'
            f'<span style="color: var(--color-ink-dim)">$</span><span style="flex: 1; white-space: nowrap; overflow: hidden">{t}</span>{c}</div>')


def log(lines, tone=None, h=None):
    body = "<br>".join(lines)
    hh = f"height: {h}px; " if h else ""
    edge = f"box-shadow: inset 2px 0 0 var({tone}); " if tone else ""
    return (f'<div style="{hh}padding: 10px 12px; box-sizing: border-box; border-radius: var(--radius-md); background: var(--color-field); {edge}'
            f'font-family: var(--font-mono); font-size: var(--text-body-sm); line-height: 1.6; color: var(--color-ink-muted); white-space: nowrap; overflow: hidden">{body}</div>')


def tile(icon, hue, size=28, isz=15):
    return (f'<span style="display: inline-flex; align-items: center; justify-content: center; width: {size}px; height: {size}px; border-radius: var(--radius-sm); '
            f'background: color-mix(in srgb, var({hue}) 18%, transparent); color: var({hue}); flex: none">{ic(icon, isz)}</span>')


def avatar(initials, tone, size=40):
    fs = 14 if size >= 40 else 12
    return (f'<span style="position: relative; display: inline-flex; align-items: center; justify-content: center; width: {size}px; height: {size}px; border-radius: 50%; '
            f'background: var(--color-field); color: var(--color-ink); font-size: {fs}px; font-weight: 650; flex: none">{initials}'
            f'<span style="position: absolute; right: -1px; bottom: -1px; width: 11px; height: 11px; border-radius: 50%; background: var({TONES[tone]}); '
            f'box-shadow: 0 0 0 2.5px var(--color-surface-raised)"></span></span>')


def tool_badge(label, var, size=32):
    return (f'<span style="display: inline-flex; align-items: center; justify-content: center; flex: none; width: {size}px; height: {size}px; '
            f'border-radius: var(--radius-sm); background: color-mix(in srgb, var({var}) 16%, transparent); color: var({var}); '
            f'font: 700 11px/1 var(--font-mono)">{label}</span>')


def skel(w, h=10):
    return f'<span style="display: block; width: {w}px; height: {h}px; border-radius: {h // 2}px; background: var(--color-wash)"></span>'


# ---------------------------------------------------------------- rows and groups


def row(label, desc="", control="", lead="", pad="12px 16px", top=True, align="center", label_extra="", minh=52):
    sep = "box-shadow: inset 0 1px 0 var(--color-border); " if top else ""
    d = f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted); line-height: 1.45">{desc}</span>' if desc else ""
    return (f'<div style="display: flex; align-items: {align}; gap: 14px; min-height: {minh}px; padding: {pad}; box-sizing: border-box; {sep}">'
            f'{lead}<div style="flex: 1; min-width: 0; display: grid; gap: 2px"><span style="display: flex; align-items: center; gap: 8px; '
            f'font-size: var(--text-body); font-weight: 500">{label}{label_extra}</span>{d}</div>'
            f'<div style="display: flex; align-items: center; gap: 8px; flex: none">{control}</div></div>')


def group(cap, rows, right="", note="", style=""):
    inner = "".join(r if i else r.replace("box-shadow: inset 0 1px 0 var(--color-border); ", "", 1) for i, r in enumerate(rows))
    n = f'<p style="margin: 8px 4px 0; font-size: var(--text-body-sm); color: var(--color-ink-dim); line-height: 1.5">{note}</p>' if note else ""
    c = caption(cap, right) if cap else ""
    return f'<section style="{style}">{c}{card(inner, "padding: 0; overflow: hidden")}{n}</section>'


def head(title, desc="", actions=""):
    d = f'<p style="margin: 4px 0 0; font-size: var(--text-note); color: var(--color-ink-muted)">{desc}</p>' if desc else ""
    return (f'<header style="display: flex; align-items: flex-end; gap: 16px; margin-bottom: 22px">'
            f'<div style="flex: 1; min-width: 0"><h2 style="margin: 0; font-size: var(--text-heading); font-weight: 600; letter-spacing: -0.3px; line-height: 1.2">{title}</h2>{d}</div>'
            f'<div style="display: flex; gap: 8px">{actions}</div></header>')


CATS = [
    (None, [("allgemein", "sliders", "Allgemein", "--color-hue-blue", ""), ("design", "palette", "Design", "--color-hue-pink", ""),
            ("benachrichtigungen", "bell", "Benachrichtigungen", "--color-status-waiting", ""), ("kuerzel", "command", "Tastenkürzel", "--color-hue-cyan", ""),
            ("sicherheit", "shield", "Sicherheit", "--color-hue-green", "")]),
    ("Agents", [("agents", "sparkles", "Agents & Modelle", "--color-agent-omp", ""), ("konten", "gauge", "Konten & Limits", "--color-hue-purple", "warn")]),
    ("Stimme", [("diktat", "mic", "Diktat", "--color-hue-green", ""), ("vorlesen", "volume", "Vorlesen", "--color-hue-cyan", ""),
                ("live", "wave", "Live", "--color-live", "")]),
    ("Verbindungen", [("server", "server", "Server & Geräte", "--color-hue-purple", "upd2"), ("zugaenge", "key", "Zugänge", "--color-hue-yellow", ""),
                      ("plugins", "puzzle", "Plugins", "--color-hue-orange", "upd1")]),
    ("Hollr", [("neu", "gift", "Neuigkeiten", "--color-hue-pink", "neu"), ("ueber", "info", "Über", "--color-hue-blue", "upd")]),
]


def cats(sel):
    out = ['<h1 style="margin: 2px 10px 12px; font-size: var(--text-display); line-height: var(--leading-display); letter-spacing: var(--tracking-display); font-weight: 650">Einstellungen</h1>']
    for cap, items in CATS:
        block = []
        for key, icon, label, hue, extra in items:
            s = key == sel
            bg = "background: var(--color-accent); color: var(--color-ink);" if s else "color: var(--color-ink);"
            right = {"upd2": _n("2"),
                     "upd1": _n("1"),
                     "neu": pill("Neu", "result"),
                     "upd": dot("result", 7),
                     "warn": f'<span style="font-size: 11px; font-weight: 600; color: var(--color-status-waiting)">82 %</span>'}.get(extra, "")
            block.append(f'<div style="display: flex; align-items: center; gap: 10px; height: 33px; padding: 0 8px; border-radius: var(--radius-row); {bg} '
                         f'font-size: var(--text-note); font-weight: {600 if s else 500}">{tile(icon, hue, 24, 13)}<span style="flex: 1; white-space: nowrap">{label}</span>{right}</div>')
        c = caption(cap).replace("margin: 0 0 10px", "margin: 0 0 4px; padding: 0 10px") if cap else ""
        out.append(f'<div style="display: grid; gap: 1px; margin-bottom: 12px">{c}{"".join(block)}</div>')
    return ('<nav aria-label="Kategorien" style="width: 236px; flex: none; padding: 4px 14px 0 18px; box-sizing: border-box">' + "".join(out) + '</nav>')


def settings(title, sel, body, theme="hollr-next", crumbs=None, overlay="", actions=""):
    main = (f'<div style="display: flex; height: 768px">{cats(sel)}'
            f'<div style="flex: 1; min-width: 0; padding: 10px 40px 0 28px; box-sizing: border-box; overflow: hidden">'
            f'<div style="width: 680px">{body}</div></div></div>')
    cr = crumbs or f'{ic("settings", 14)}<span>Einstellungen</span>'
    html = desktop(title, main, nav="settings", crumbs=cr, actions=actions, theme=theme)
    if overlay:
        html = html.replace('style="display: flex; box-sizing: border-box; width: 1280px', 'style="position: relative; display: flex; box-sizing: border-box; width: 1280px', 1)
        html = html.replace('</section>\n</main>\n', f'</section>\n{overlay}</main>\n')
    return html


def dialog(inner, width=440, top=190):
    return (f'<div aria-label="Abdunkelung" style="position: absolute; left: 0; top: 0; width: 1280px; height: 820px; background: var(--color-scrim)"></div>'
            f'<div role="dialog" style="position: absolute; left: {640 - width // 2 + 124}px; top: {top}px; width: {width}px; box-sizing: border-box; padding: 24px; '
            f'border-radius: var(--radius-dialog); background: var(--color-elevated); box-shadow: var(--shadow-overlay)">{inner}</div>')


# ================================================================= page 1: App & Stimme

def f_allgemein():
    chips = "".join(
        f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px 0 6px; border-radius: var(--radius-pill); background: var(--color-field); '
        f'font-size: var(--text-body-sm); color: var(--color-ink); white-space: nowrap">{ic("grip", 13, "var(--color-ink-dim)")}{t}</span>'
        for t in ("Lass die Tests laufen und behebe Fehler", "Erklär mir kurz, was du geändert hast", "Commit und Push, bitte", "Mach einen PR auf", "Review: Sicherheit prüfen"))
    chips += (f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border-radius: var(--radius-pill); '
              f'box-shadow: inset 0 0 0 1px var(--color-border-strong); font-size: var(--text-body-sm); color: var(--color-ink-muted)">{ic("plus", 13)}Neuer Baustein</span>')
    body = (
        head("Allgemein", "Sprache, Start und wie Sitzungen aussehen.")
        + '<div style="display: grid; gap: 22px">'
        + group("App", [
            row("App-Sprache", "Unabhängig vom System. Der Server antwortet in derselben Sprache.", seg(["Wie System", "Deutsch", "English"], "Deutsch"), tile("languages", "--color-hue-blue")),
            row("Beim Start öffnen", "Was Hollr als Erstes zeigt.", select("Inbox", width=170), tile("inbox", "--color-status-waiting")),
            row("Symbol in der Menüleiste", "Zeigt wartende Agents auch, wenn das Fenster zu ist.", toggle(True), tile("bell", "--color-hue-purple")),
        ])
        + group("Sitzungen & Composer", [
            row("Shells anzeigen", "Auch Terminals ohne Agent in den Listen.", toggle(False), tile("terminal", "--color-agent-terminal")),
            row("Prompt-Bausteine über dem Eingabefeld", "Ein Klick fügt den Text an der Schreibmarke ein. Ziehen zum Sortieren.", toggle(True), tile("message", "--color-hue-purple")),
            f'<div style="display: flex; flex-wrap: wrap; gap: 6px; padding: 0 16px 16px 58px">{chips}</div>',
        ], right=f'<span style="color: var(--color-ink-dim)">Standard wiederherstellen</span>')
        + '</div>')
    return settings("Einstellungen · Allgemein", "allgemein", body)


def preview(theme, label, sel, split=None):
    def mini(th, w=196, extra=""):
        return (f'<div data-design-system="{th}" style="position: relative; width: {w}px; height: 116px; flex: none; overflow: hidden; background: var(--color-surface); {extra}">'
                f'<div style="position: absolute; left: 0; top: 0; width: 52px; height: 116px; background: var(--color-sidebar)"></div>'
                f'<span style="position: absolute; left: 8px; top: 12px; width: 7px; height: 7px; border-radius: 50%; background: #ff5f57"></span>'
                f'<span style="position: absolute; left: 8px; top: 28px; width: 36px; height: 8px; border-radius: 3px; background: var(--color-wash)"></span>'
                f'<span style="position: absolute; left: 8px; top: 42px; width: 28px; height: 5px; border-radius: 3px; background: var(--color-ink-dim)"></span>'
                f'<span style="position: absolute; left: 8px; top: 53px; width: 32px; height: 5px; border-radius: 3px; background: var(--color-ink-dim)"></span>'
                f'<span style="position: absolute; left: 8px; top: 96px; width: 36px; height: 12px; border-radius: 6px; background: color-mix(in srgb, var(--color-live) 30%, var(--color-surface-raised))"></span>'
                f'<span style="position: absolute; left: 64px; top: 14px; width: 56px; height: 9px; border-radius: 3px; background: var(--color-ink)"></span>'
                f'<div style="position: absolute; left: 64px; top: 32px; width: 120px; height: 40px; box-sizing: border-box; padding: 8px; border-radius: 7px; background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
                f'<span style="display: block; width: 74px; height: 5px; border-radius: 3px; background: var(--color-ink-muted)"></span>'
                f'<span style="display: block; width: 52px; height: 5px; margin-top: 6px; border-radius: 3px; background: var(--color-ink-dim)"></span>'
                f'<span style="position: absolute; right: 8px; top: 8px; width: 7px; height: 7px; border-radius: 50%; background: var(--color-status-waiting)"></span></div>'
                f'<div style="position: absolute; left: 64px; top: 82px; width: 120px; height: 22px; box-sizing: border-box; border-radius: 11px; background: var(--color-elevated); box-shadow: var(--shadow-card)">'
                f'<span style="position: absolute; right: 4px; top: 4px; width: 14px; height: 14px; border-radius: 50%; background: var(--color-brand)"></span></div></div>')
    if split:
        pic = (f'<div style="position: relative; width: 196px; height: 116px; overflow: hidden; border-radius: 10px">'
               f'<div style="position: absolute; left: 0; top: 0; width: 98px; height: 116px; overflow: hidden">{mini("hollr-next")}</div>'
               f'<div style="position: absolute; left: 98px; top: 0; width: 98px; height: 116px; overflow: hidden"><div style="margin-left: -98px">{mini("hollr-next-light")}</div></div></div>')
    else:
        pic = f'<div style="width: 196px; height: 116px; overflow: hidden; border-radius: 10px">{mini(theme)}</div>'
    ring = ("box-shadow: 0 0 0 2px var(--color-brand), var(--shadow-card)" if sel else "box-shadow: inset 0 0 0 1px var(--color-border), var(--shadow-card)")
    radio = (f'<span style="display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; border-radius: 50%; background: var(--color-brand); color: var(--color-on-brand)">{ic("check", 11, stroke=3)}</span>'
             if sel else '<span style="width: 16px; height: 16px; border-radius: 50%; box-sizing: border-box; box-shadow: inset 0 0 0 1.5px var(--color-border-strong)"></span>')
    return (f'<div style="display: grid; gap: 10px; padding: 8px; border-radius: 16px; background: var(--color-surface-raised); {ring}">{pic}'
            f'<div style="display: flex; align-items: center; gap: 8px; padding: 0 4px 2px">{radio}<span style="font-size: var(--text-note); font-weight: 600">{label}</span></div></div>')


ACCENTS = [("Periwinkle", "--color-brand"), ("Violett", "--color-hue-purple"), ("Cyan", "--color-hue-cyan"), ("Grün", "--color-hue-green"),
           ("Pink", "--color-hue-pink"), ("Orange", "--color-hue-orange")]


def f_design(theme="hollr-next", title="Einstellungen · Design", which="Dunkel"):
    sw = "".join(
        f'<span title="{n}" style="width: 26px; height: 26px; border-radius: 50%; background: var({v}); flex: none; '
        f'{"box-shadow: 0 0 0 2px var(--color-surface-raised), 0 0 0 4px var(--color-ink)" if i == 0 else ""}"></span>'
        for i, (n, v) in enumerate(ACCENTS))
    more = "".join(
        f'<span style="display: inline-flex; align-items: center; gap: 7px; height: 28px; padding: 0 10px 0 7px; border-radius: var(--radius-pill); background: var(--color-field); '
        f'font-size: var(--text-body-sm); white-space: nowrap; {"box-shadow: inset 0 0 0 1.5px var(--color-brand)" if n == "Hollr Next" else ""}">'
        f'<span style="display: inline-flex"><span style="width: 9px; height: 14px; border-radius: 7px 0 0 7px; background: {a}"></span>'
        f'<span style="width: 9px; height: 14px; border-radius: 0 7px 7px 0; background: {b}"></span></span>{n}</span>'
        for n, a, b in (("Hollr Next", "#0b0c10", "#8ea2ff"), ("Moshi", "#14161c", "#e8b86c"), ("Dracula", "#282a36", "#bd93f9"), ("Nord", "#2e3440", "#88c0d0"),
                        ("Gruvbox", "#282828", "#fabd2f"), ("Catppuccin Mocha", "#1e1e2e", "#cba6f7"), ("Solarized", "#002b36", "#268bd2"),
                        ("Catppuccin Latte", "#eff1f5", "#8839ef"), ("GitHub Light", "#ffffff", "#0969da")))
    body = (
        head("Design", "Wie Hollr aussieht. Gilt für dieses Gerät.")
        + caption("Erscheinungsbild")
        + f'<div style="display: flex; gap: 14px; margin-bottom: 24px">{preview("hollr-next", "Dunkel", which == "Dunkel")}'
          f'{preview("hollr-next-light", "Hell", which == "Hell")}{preview(None, "Wie System", which == "System", split=True)}</div>'
        + '<div style="display: grid; gap: 22px">'
        + group(None, [
            row("Akzentfarbe", "Für Aktionen, Links und Auswahl – nie für Status.", f'<div style="display: flex; gap: 10px">{sw}</div>', tile("palette", "--color-hue-pink")),
            row("Dichte", "Kompakt zeigt mehr Zeilen in Listen und im Chat.", seg(["Kompakt", "Normal", "Luftig"], "Normal"), tile("list", "--color-hue-blue")),
            row("Ansicht skalieren", '100 %',
                f'<span style="font-size: 11px; color: var(--color-ink-dim)">A</span>{slider(40, 150)}<span style="font-size: 16px; color: var(--color-ink-dim)">A</span>',
                tile("monitor", "--color-hue-cyan")),
        ])
        + group("Terminal & Code", [
            f'<div style="display: flex; flex-wrap: wrap; gap: 6px; padding: 14px 16px">{more}</div>',
        ], note="Farbschema für Terminals, Diffs und Code-Blöcke. „Hollr Next“ folgt Hell und Dunkel automatisch.")
        + '</div>')
    return settings(title, "design", body, theme=theme)


def f_live():
    srv = (row("workr", "omp angemeldet · Anthropic-Konto", select("gemini-3-flash", mono=True, width=200), avatar("wk", "live", 30))
           + row("mac-mini", '<span style="color: var(--color-warning)">omp ist dort nicht angemeldet</span> – Live startet dort omp /live.',
                 btn("Anmelden …", "secondary", None, True), avatar("mm", "waiting", 30)))
    mode = ('<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 18px">'
            + "".join(
                f'<div style="display: grid; gap: 6px; padding: 14px 16px; border-radius: var(--radius-lg); background: var(--color-surface-raised); '
                f'{"box-shadow: 0 0 0 2px var(--color-live), var(--glow-live)" if s else "box-shadow: var(--shadow-card)"}">'
                f'<div style="display: flex; align-items: center; gap: 10px">{tile(i, "--color-live" if s else "--color-ink-muted", 28, 15)}'
                f'<b style="flex: 1; font-size: var(--text-subheading); font-weight: 600">{t}</b>{pill("Aktiv", "live", True) if s else ""}</div>'
                f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted); line-height: 1.5">{d}</span></div>'
                for t, i, d, s in (("Lokal", "zap", "Hollr hört zu, versteht, spricht selbst und gibt Aufträge an omp weiter.", True),
                                   ("omp /live", "terminal", "Der Live-Knopf startet omp /live direkt in der Sitzung.", False)))
            + '</div>')
    body = (
        head("Live", "Mit Agents sprechen. Audio wird nie gespeichert; Sätze stehen nur im Chat.",
             btn("Live testen", "secondary", "mic"))
        + mode
        + '<div style="display: grid; gap: 18px">'
        + group("Verstehen · Modell pro Server", [srv])
        + group("Gespräch", [
            row("Zwischenstände", "Sagt, woran omp gerade arbeitet – höchstens alle 15 s.", toggle(True)),
            row("Zusammenfassung, wenn omp fertig ist", "", seg(["Aus", "Kurz", "Mittel"], "Kurz", True), minh=48),
            row("Füllsätze", "„Okay, mach ich.“ gleich nach dem Satzende, während das Modell überlegt.", toggle(False)),
        ])
        + '<section>' + caption("Hören & Sprechen")
        + '<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px">'
        + card(f'<div style="display: flex; align-items: center; gap: 12px">{tile("mic", "--color-hue-green", 30, 15)}<div style="flex: 1; display: grid; gap: 1px">'
               f'<b style="font-weight: 500">Erkennen</b><span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">Whisper Large v3 Turbo · lokal</span></div>'
               f'{ic("chevron-right", 16, "var(--color-ink-dim)")}</div>', "padding: 12px 14px")
        + card(f'<div style="display: flex; align-items: center; gap: 12px">{tile("volume", "--color-hue-cyan", 30, 15)}<div style="flex: 1; display: grid; gap: 1px">'
               f'<b style="font-weight: 500">Stimme</b><span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">Lena · Samantha · 1,10×</span></div>'
               f'{ic("chevron-right", 16, "var(--color-ink-dim)")}</div>', "padding: 12px 14px")
        + '</div></section>'
        + '</div>')
    return settings("Einstellungen · Live & Stimme", "live", body)


def f_diktat():
    models = [
        ("Tiny", "75 MB · am schnellsten, ungenau", btn("Laden", "ghost", "download", True)),
        ("Base", "142 MB · schnell, für kurze Sätze", btn("Laden", "ghost", "download", True)),
        ("Small", "466 MB · guter Kompromiss", btn("Wählen", "secondary", None, True)),
        ("Large v3 Turbo", "1,6 GB · sehr genau und schnell", f'{pill("Empfohlen", "result")}{pill("Aktiv", "success", True)}'),
        ("Large v3", "3,1 GB · am genauesten, langsam", f'{bar(41, "--color-brand", 120)}<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted); width: 34px; text-align: right">41 %</span>{btn("", "ghost", "x", True)}'),
    ]
    rows = [row(n, d, c, pad="8px 16px", minh=46) for n, d, c in models]
    rows[3] = rows[3].replace("min-height: 46px; padding: 8px 16px; box-sizing: border-box; ", "min-height: 46px; padding: 8px 16px; box-sizing: border-box; background: var(--color-accent); ", 1)
    wave = "".join(f'<span style="width: 3px; height: {h}px; border-radius: 2px; background: var(--color-live)"></span>'
                   for h in (6, 12, 20, 14, 26, 18, 30, 22, 12, 18, 8, 14, 24, 16, 10, 6))
    test = card(f'<div style="display: flex; align-items: center; gap: 16px">'
                f'<span style="width: 48px; height: 48px; border-radius: 50%; background: var(--color-live); color: #04120b; display: inline-flex; align-items: center; justify-content: center; box-shadow: var(--glow-live); flex: none">{ic("mic", 22, stroke=2)}</span>'
                f'<div style="flex: 1; min-width: 0; display: grid; gap: 4px"><span style="font-size: var(--text-body-sm); color: var(--color-live); font-weight: 600">Hört zu · 0:04</span>'
                f'<span style="font-size: var(--text-subheading); color: var(--color-ink)">„Lass die Tests in tendr laufen und mach dann einen PR auf …“</span></div>'
                f'<div style="display: flex; align-items: center; gap: 3px; height: 32px">{wave}</div></div>', "margin-bottom: 18px; padding: 14px 16px")
    body = (
        head("Diktat", "Alles bleibt auf diesem Mac – keine Audiodaten verlassen ihn.")
        + test
        + '<div style="display: grid; gap: 18px">'
        + group(None, [
            row("Sprach-Engine", "Parakeet und Apple nur in der iPhone-App.", seg(["Whisper", "Parakeet", "Apple"], "Whisper"), minh=48, pad="8px 16px"),
            row("Sprache", "", select("Deutsch", width=150), minh=48, pad="8px 16px"),
            row("Nach dem Diktieren senden", "„… senden“ am Ende schickt ab.", toggle(True), minh=48, pad="8px 16px"),
        ])
        + group("Whisper-Modelle · mehrsprachig", rows, right='<span style="color: var(--color-ink-dim)">von Hugging Face · ggerganov/whisper.cpp</span>')
        + '</div>')
    return settings("Einstellungen · Diktat", "diktat", body)


def f_vorlesen():
    body = (
        head("Vorlesen", f'Text markieren, dann {kbd("⌘⇧R")} – {kbd("Esc")} stoppt. Code-Blöcke werden übersprungen.',
             btn("Probe hören", "secondary", "play"))
        + '<div style="display: grid; gap: 22px">'
        + group("Wer liest vor", [
            row("Deutsch", "Phonon 40m · natürliche Stimme, auf diesem Mac", select("Lena", width=170), tile("volume", "--color-hue-cyan")),
            row("Englisch", "Systemstimme", select("Samantha", width=170), tile("volume", "--color-hue-blue")),
            row("Tempo", "", f'{slider(55, 180)}<span style="font-family: var(--font-mono); font-size: var(--text-body-sm); color: var(--color-ink-muted); width: 44px; text-align: right">1,10×</span>', tile("gauge", "--color-hue-green")),
        ], note="Die Sprache erkennt Hollr am Text.")
        + group("Zusammenfassen statt vorlesen", [
            row("Modell", "Konto: Anthropic · martin@sensedrive.de", select("Automatisch · claude-haiku-4-5", mono=True, width=270)),
            row("Länge", "", seg(["Kurz · 2–3 Sätze", "Mittel · 5–7 Sätze"], "Kurz · 2–3 Sätze", True)),
            row("Danach das Original", "Liest nach der Zusammenfassung den markierten Text vor.", toggle(False)),
        ])
        + '</div>')
    return settings("Einstellungen · Vorlesen", "vorlesen", body)


# ================================================================= page 2: Server & Geräte, Zugänge, Über

MACHS = [
    ("wk", "workr", "live", "martin@workr.sensedrive.de", "Tailscale · 6 Agents", pill("2 Updates", "result")),
    ("mm", "mac-mini", "waiting", "martin@192.168.1.24", "Lokales Netz · 2 Agents · 1 wartet", pill("Update verfügbar", "result")),
    ("b1", "build-01", "idle", "deploy@build-01", "Tailscale · schläft · weckbar", ""),
]


def machine_row(m, top=True):
    ini, name, tone, addr, meta, extra = m
    return row(f'{name}', f'{mono(addr)} <span style="color: var(--color-ink-dim)">·</span> {meta}',
               f'{extra}{btn("", "ghost", "more", True)}{ic("chevron-right", 16, "var(--color-ink-dim)")}',
               avatar(ini, tone, 40), pad="14px 16px", top=top)


def menu(items, left, top, width=220):
    out = []
    for icon, t, kind in items:
        if kind == "sep":
            out.append('<div style="height: 1px; margin: 4px 6px; background: var(--color-border)"></div>')
            continue
        col = "var(--color-danger)" if kind == "danger" else "var(--color-ink)"
        bg = "background: var(--color-wash); " if kind == "hover" else ""
        out.append(f'<div style="display: flex; align-items: center; gap: 10px; height: 32px; padding: 0 10px; border-radius: var(--radius-md); {bg}color: {col}; font-size: var(--text-note)">'
                   f'{ic(icon, 15)}<span style="flex: 1">{t}</span></div>')
    return (f'<div role="menu" style="position: absolute; left: {left}px; top: {top}px; width: {width}px; box-sizing: border-box; padding: 5px; border-radius: var(--radius-row); '
            f'background: var(--color-elevated); box-shadow: var(--shadow-menu), inset 0 0 0 1px var(--color-border)">{"".join(out)}</div>')


SERVER_MENU = menu([("activity", "Server-Info", ""), ("wrench", "Werkzeuge", "hover"), ("edit", "Umbenennen …", ""), ("x", "", "sep"),
                    ("trash", "Entfernen …", "danger")], 930, 284)


def f_server(title="Einstellungen · Server & Geräte", overlay=""):
    rows = [machine_row(m) for m in MACHS]
    rows.append(row('hetzner-build', f'{mono("deploy@49.12.80.17")} <span style="color: var(--color-ink-dim)">·</span> <span style="color: var(--color-warning)">Nicht erreichbar</span> – wird gekoppelt, sobald ein Gerät ihn erreicht',
                    f'{pill("Wartet", "waiting", True)}{btn("", "ghost", "more", True)}',
                    f'<span style="display: inline-flex; align-items: center; justify-content: center; width: 40px; height: 40px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px var(--color-border-strong); border: 0; color: var(--color-ink-dim); flex: none">{ic("wifi-off", 16)}</span>',
                    pad="14px 16px"))
    devs = [
        row("MacBook Pro von Martin", f'{mono("mbp-martin")} · dieses Gerät', pill("Dieses Gerät", "neutral"), tile("laptop", "--color-hue-blue", 32, 16)),
        row("iPhone von Martin", f'{mono("iphone-martin")} · Push aktiv · zuletzt vor 4 Min', btn("", "ghost", "more", True), tile("phone", "--color-hue-purple", 32, 16)),
    ]
    body = (
        head("Server & Geräte", "Deine Server und die Geräte, die mit ihnen reden. Gilt auf allen deinen Geräten.",
             btn("Server koppeln", "primary", "plus"))
        + '<div style="display: grid; gap: 22px">'
        + group("Server", rows)
        + group("Deine Geräte", devs)
        + card(f'<div style="display: flex; align-items: center; gap: 14px">{tile("terminal", "--color-ink-muted", 32, 16)}'
               f'<div style="flex: 1; display: grid; gap: 2px"><b style="font-weight: 500">Neuen Server einrichten</b>'
               f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">{mono("curl -fsSL hollr.dev/i | sh")} dann {mono("hollr pair")} · Team: jede Person koppelt ihr Gerät selbst</span></div>'
               f'{btn("Anleitung", "secondary", None, True)}</div>')
        + '</div>')
    return settings(title, "server", body, overlay=overlay)


def f_server_menu():
    return f_server("Einstellungen · Server & Geräte", SERVER_MENU)


def f_rename():
    inner = (f'<div style="display: flex; align-items: center; gap: 12px; margin-bottom: 18px">{avatar("wk", "live", 40).replace("var(--color-surface-raised)", "var(--color-elevated)")}'
             f'<div style="display: grid"><b style="font-size: var(--text-title); font-weight: 600">Server umbenennen</b>{mono("martin@workr.sensedrive.de")}</div></div>'
             f'<label style="display: grid; gap: 6px; font-size: var(--text-body-sm); color: var(--color-ink-muted)">Name in Hollr<div style="display: flex">{field("workr-berlin", focus=True)}</div></label>'
             f'<p style="margin: 10px 0 22px; font-size: var(--text-body-sm); color: var(--color-ink-dim); line-height: 1.5">Gilt auf allen deinen Geräten. Spaces, Sitzungen und Zugänge bleiben, wie sie sind.</p>'
             f'<div style="display: flex; justify-content: flex-end; gap: 8px">{btn("Abbrechen", "ghost")}{btn("Umbenennen", "primary")}</div>')
    return f_server("Server & Geräte · Umbenennen", dialog(inner, 420, 200))


def f_remove():
    inner = (f'<div style="display: flex; align-items: center; gap: 12px; margin-bottom: 14px">'
             f'<span style="display: inline-flex; align-items: center; justify-content: center; width: 40px; height: 40px; border-radius: 50%; background: color-mix(in srgb, var(--color-danger) 16%, transparent); color: var(--color-danger); flex: none">{ic("trash", 18)}</span>'
             f'<b style="font-size: var(--text-title); font-weight: 600">mac-mini aus Hollr entfernen?</b></div>'
             f'<p style="margin: 0 0 12px; font-size: var(--text-note); color: var(--color-ink-muted); line-height: 1.55">Er verschwindet auf allen deinen Geräten, mit seinen 2 Spaces. '
             f'Die Agents auf dem Server laufen weiter.</p>'
             f'<p style="margin: 0 0 8px; font-size: var(--text-body-sm); color: var(--color-ink-dim)">Der Schlüssel bleibt auf dem Server, bis du dort ausführst:</p>'
             f'{code("hollr revoke mbp-martin")}'
             f'<div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 22px">{btn("Abbrechen", "ghost")}{btn("Auf allen Geräten entfernen", "danger", "trash")}</div>')
    return f_server("Server & Geräte · Entfernen", dialog(inner, 460, 190))


def f_pair():
    digits = "".join(f'<span style="display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 52px; border-radius: var(--radius-md); background: var(--color-field); '
                     f'box-shadow: inset 0 0 0 1px var(--color-border); font: 600 22px/1 var(--font-mono)">{d}</span>' for d in "48291")
    digits += "".join('<span style="display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 52px; border-radius: var(--radius-md); background: var(--color-field); '
                      'box-shadow: inset 0 0 0 1px var(--color-brand), 0 0 0 3px color-mix(in srgb, var(--color-brand) 22%, transparent)"><span style="width: 2px; height: 22px; background: var(--color-brand)"></span></span>'
                      if i == 0 else '<span style="width: 44px; height: 52px; border-radius: var(--radius-md); background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border)"></span>' for i in range(1))

    def step(n, t, inner, done=False):
        num = (f'<span style="display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; border-radius: 50%; background: color-mix(in srgb, var(--color-success) 18%, transparent); color: var(--color-success); flex: none">{ic("check", 13, stroke=2.5)}</span>'
               if done else f'<span style="display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; border-radius: 50%; background: var(--color-accent); color: var(--color-brand); font-size: 12px; font-weight: 700; flex: none">{n}</span>')
        return (f'<div style="display: flex; gap: 12px"><div>{num}</div><div style="flex: 1; display: grid; gap: 10px; padding-bottom: 18px">'
                f'<b style="font-size: var(--text-subheading); font-weight: 600; line-height: 24px">{t}</b>{inner}</div></div>')
    inner = (f'<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 20px"><b style="font-size: var(--text-title); font-weight: 600">Server koppeln</b>{btn("", "ghost", "x", True)}</div>'
             + step(1, "Hollr auf dem Server installieren", f'<div>{seg(["Linux", "macOS"], "Linux", True)}</div>{code("curl -fsSL hollr.dev/i | sh")}', done=True)
             + step(2, "Auf dem Server ausführen", code("hollr pair"))
             + step(3, "Den angezeigten Code eingeben", f'<div style="display: flex; gap: 8px">{digits}</div>'
                    f'<span style="display: flex; align-items: center; gap: 8px; font-size: var(--text-body-sm); color: var(--color-status-working)">{dot("working", 6, True)}Warte auf den Server … Code gilt noch 4:12</span>')
             + f'<div style="display: flex; align-items: center; gap: 8px; padding-top: 4px"><span style="flex: 1; display: inline-flex; align-items: center; gap: 6px; font-size: var(--text-body-sm); color: var(--color-ink-dim)">{ic("qr", 14)}Oder mit dem iPhone scannen</span>'
               f'{btn("Abbrechen", "ghost")}{btn("Koppeln", "primary")}</div>')
    return f_server("Server & Geräte · Koppeln", dialog(inner, 500, 120))


def f_zugaenge():
    def acc(icon, hue, name, fields, savebtn):
        return card(f'<div style="display: flex; align-items: center; gap: 10px; margin-bottom: 14px">{tile(icon, hue, 28, 15)}<b style="flex: 1; font-size: var(--text-subheading); font-weight: 600">{name}</b>'
                    f'<span style="font-size: var(--text-body-sm); color: var(--color-brand)">Token anlegen {ic("external", 12)}</span></div>'
                    f'<div style="display: grid; gap: 8px">{fields}</div><div style="display: flex; justify-content: flex-end; margin-top: 14px">{savebtn}</div>')
    jira = acc("layers", "--color-hue-blue", "JIRA",
               f'{field("leicht-luftig.atlassian.net", mono=True)}{field("martin@leicht-luftig.de")}{field("API-Token", placeholder=True)}',
               btn("Auf allen Servern speichern", "secondary", None, True))
    gh = acc("git", "--color-ink-muted", "GitHub",
             f'{field("github_pat_••••••••••••••••3fA9", mono=True, focus=True)}<p style="margin: 2px 2px 0; font-size: var(--text-body-sm); color: var(--color-ink-dim); line-height: 1.5">Fein-granularer Token mit Lese- und Schreibrechten für Repos und PRs. gh nutzt ihn auf jedem Server.</p>',
             btn("Auf allen Servern speichern", "primary", None, True))

    def st(tone, t):
        return f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: var(--text-body-sm); color: var({TONES[tone] if tone in TONES else "--color-warning"})">{dot(tone if tone in TONES else "waiting", 6)}{t}</span>'
    hdr = ('<div style="display: grid; grid-template-columns: 170px 1fr 1fr; gap: 12px; padding: 10px 16px; font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; color: var(--color-ink-dim)">'
           '<span>Server</span><span>JIRA</span><span>GitHub</span></div>')

    def mrow(av, name, j, g):
        return (f'<div style="display: grid; grid-template-columns: 170px 1fr 1fr; gap: 12px; align-items: center; padding: 12px 16px; box-shadow: inset 0 1px 0 var(--color-border)">'
                f'<span style="display: flex; align-items: center; gap: 10px; font-weight: 500">{av}{name}</span><span style="display: grid; gap: 2px">{j}</span><span style="display: grid; gap: 2px">{g}</span></div>')
    sub = lambda t: f'<span style="font-size: 11px; color: var(--color-ink-dim)">{t}</span>'
    matrix = card(hdr
                  + mrow(avatar("wk", "live", 28), "workr", st("success", "Martin Lehmann") + sub("seit 14.11.2026"), st("waiting", "sensedrive · läuft ab 09.12.") + sub("gh nutzt ihn"))
                  + mrow(avatar("mm", "waiting", 28), "mac-mini", st("idle", "nicht hinterlegt"), st("waiting", "sensedrive") + sub("gh nutzt einen anderen Token"))
                  + mrow(avatar("b1", "idle", 28), "build-01", st("success", "Martin Lehmann") + sub("seit 02.12.2026"), st("success", "sensedrive") + sub("gh nutzt ihn")),
                  "padding: 0; overflow: hidden")
    body = (head("Zugänge", "Einmal eingeben – Hollr prüft und speichert auf jedem Server. Tokens werden danach nie wieder angezeigt.")
            + f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 24px">{jira}{gh}</div>'
            + caption("Pro Server", '<span style="color: var(--color-ink-dim)">Entfernen über ⋯ in der Zeile</span>') + matrix)
    return settings("Einstellungen · Zugänge", "zugaenge", body)


def f_neu():
    def ver(v, date, items, tag=""):
        lis = "".join(f'<li style="display: flex; gap: 10px; padding: 5px 0; font-size: var(--text-body); line-height: 1.5">{ic(i, 16, "var(--color-ink-dim)", style="margin-top: 3px")}<span>{t}</span></li>' for i, t in items)
        return (f'<div style="display: grid; grid-template-columns: 120px 1fr; gap: 20px; padding: 18px 0; box-shadow: inset 0 1px 0 var(--color-border)">'
                f'<div style="display: grid; align-content: start; gap: 6px"><b style="font-size: var(--text-title); font-weight: 600">{v}</b>'
                f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-dim)">{date}</span>{tag}</div>'
                f'<ul style="margin: 0; padding: 0; list-style: none">{lis}</ul></div>')
    feat = (f'<div style="display: flex; gap: 20px; align-items: center; padding: 20px; margin-bottom: 6px; border-radius: var(--radius-lg); '
            f'background: color-mix(in srgb, var(--color-live) 9%, var(--color-surface-raised)); box-shadow: var(--shadow-card)">'
            f'<span style="width: 84px; height: 84px; border-radius: 50%; flex: none; background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--color-live) 65%, white), var(--color-live) 70%); '
            f'box-shadow: var(--glow-live); display: inline-flex; align-items: center; justify-content: center; color: #04120b">{ic("wave", 34, stroke=2)}</span>'
            f'<div style="flex: 1; display: grid; gap: 6px"><span style="display: flex; align-items: center; gap: 8px">{pill("Neu in 0.64", "live")}<span style="font-size: var(--text-body-sm); color: var(--color-ink-dim)">Dezember 2026</span></span>'
            f'<b style="font-size: var(--text-title); font-weight: 600">Live lokal – Hollr hört zu und spricht selbst</b>'
            f'<span style="font-size: var(--text-note); color: var(--color-ink-muted); line-height: 1.5">Sag „Mach die Tests in tendr grün“ – Hollr versteht, gibt den Auftrag an omp und meldet Zwischenstände, ohne dass du hinschaust.</span></div>'
            f'{btn("Ausprobieren", "primary", "mic")}</div>')
    body = (head("Neuigkeiten", "Was sich in Hollr geändert hat.", btn("Alle Versionen", "ghost", "external", True))
            + feat
            + ver("0.64", "Dezember 2026", [("key", "Zugänge: JIRA und GitHub einmal für alle Server hinterlegen"),
                                             ("download", "Entwicklerversion von main auf Klick installieren")], f'<span>{pill("Verfügbar", "result")}</span>')
            + ver("0.63", "November 2026", [("volume", "Vorlesen mit Phonon – natürliche Stimmen auf diesem Mac"), ("edit", "Server umbenennen gilt auf allen Geräten"),
                                             ("palette", "Neue Designs: Catppuccin Mocha und Latte")], f'<span>{pill("Installiert", "success")}</span>')
            + ver("0.62", "Oktober 2026", [("mic", "Diktat mit Whisper Large v3 Turbo"), ("monitor", "Ansicht skalieren in zehn Stufen")]))
    return settings("Einstellungen · Neuigkeiten", "neu", body)


def f_ueber(state="update"):
    logo = ('<span style="display: inline-flex; align-items: center; justify-content: center; width: 64px; height: 64px; border-radius: 16px; '
            'background: linear-gradient(140deg, var(--color-hue-blue), var(--color-hue-purple)); color: #fff; font-size: 30px; font-weight: 800; box-shadow: var(--shadow-float); flex: none">h</span>')
    hero = (f'<div style="display: flex; align-items: center; gap: 18px; margin-bottom: 24px">{logo}<div style="display: grid; gap: 2px">'
            f'<b style="font-size: var(--text-heading); font-weight: 650; letter-spacing: -0.3px">Hollr {mono("0.63.1", "var(--color-ink-muted)", "var(--text-title)")}</b>'
            f'<span style="font-size: var(--text-note); color: var(--color-ink-muted)">Deine Agents auf dem Server – per SSH, ohne Zusatzdienst.</span></div></div>')
    if state == "update":
        upd = (f'<div style="padding: 20px; border-radius: var(--radius-lg); background: color-mix(in srgb, var(--color-brand) 10%, var(--color-surface-raised)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-brand) 35%, transparent), var(--shadow-card); margin-bottom: 22px">'
               f'<div style="display: flex; align-items: center; gap: 14px">{tile("up", "--color-brand", 36, 18)}<div style="flex: 1; display: grid; gap: 2px">'
               f'<b style="font-size: var(--text-subheading); font-weight: 600">Hollr 0.64 ist bereit</b><span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">48 MB · gilt ab dem nächsten Start</span></div>'
               f'{btn("Was ist neu", "ghost", None, True)}{btn("Installieren", "primary", "download")}</div>'
               f'<ul style="display: grid; gap: 4px; margin: 14px 0 0 50px; padding: 0; list-style: none; font-size: var(--text-note); color: var(--color-ink-muted)">'
               f'<li>Live lokal: Hollr hört zu, versteht und spricht selbst</li><li>Zugänge für JIRA und GitHub auf allen Servern</li><li>Entwicklerversion auf Klick</li></ul></div>')
        status = row("Automatisch installieren", "Sucht beim Start und stündlich. Unter Linux (deb, rpm) erst auf Klick – die Installation fragt nach dem Admin-Passwort.", toggle(False))
        check = row("Zuletzt gesucht", "heute 14:32", btn("Jetzt suchen", "secondary", "refresh", True))
    else:
        upd = (f'<div style="padding: 18px 20px; border-radius: var(--radius-lg); background: color-mix(in srgb, var(--color-success) 10%, var(--color-surface-raised)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-success) 35%, transparent), var(--shadow-card); margin-bottom: 22px">'
               f'<div style="display: flex; align-items: center; gap: 14px">{tile("check-circle", "--color-success", 36, 18)}<div style="flex: 1; display: grid; gap: 2px">'
               f'<b style="font-size: var(--text-subheading); font-weight: 600">0.64.0 ist installiert</b><span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">Neu starten, um sie zu nutzen. Laufende Agents auf den Servern stört das nicht.</span></div>'
               f'{btn("Später", "ghost", None, True)}{btn("Neu starten", "primary", "rotate")}</div></div>')
        status = row("Automatisch installieren", "Lädt und installiert im Hintergrund, gilt ab dem nächsten Start.", toggle(True))
        check = row("Zuletzt gesucht", "heute 14:32 · 0.64.0 geladen", btn("Jetzt suchen", "secondary", "refresh", True))
    body = (hero + upd + '<div style="display: grid; gap: 22px">'
            + group("Updates", [status, check])
            + group("Entwicklerversion", [row(f'Stand von main {mono("0.65.0-dev.412")}', "Jeder Push auf main baut Hollr für Apple Silicon. Nur auf Klick, nie automatisch.",
                                               btn("Installieren", "secondary", None, True))])
            + group(None, [row("Quellcode", f'{mono("github.com/sensedrive/hollr")} · MIT · Tauri 2.9.3', ic("external", 15, "var(--color-ink-dim)")),
                           row("Fehler melden oder Wunsch äußern", "", ic("external", 15, "var(--color-ink-dim)"))])
            + '</div>')
    return settings("Einstellungen · Über (Update)" if state == "update" else "Einstellungen · Über (installiert)", "ueber", body)


# ================================================================= page 3: Server · Info, Werkzeuge, Jobs, Plugins

def machine_head(tab, banner=""):
    tabs = [("Übersicht", ""), ("Werkzeuge", "2"), ("Hintergrund-Jobs", "1"), ("Plugins", "")]
    tb = "".join(
        f'<span style="display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 12px; border-radius: var(--radius-md); font-size: var(--text-note); '
        f'{"background: var(--color-wash); color: var(--color-ink); font-weight: 600" if t == tab else "color: var(--color-ink-muted); font-weight: 500"}">{t}'
        f'{(_n(n)) if n else ""}</span>' for t, n in tabs)
    return (f'<div style="display: flex; align-items: center; gap: 6px; margin-bottom: 14px; font-size: var(--text-note); color: var(--color-ink-muted)">{ic("chevron-left", 15)}Server & Geräte</div>'
            f'<header style="display: flex; align-items: center; gap: 16px; margin-bottom: 16px">{avatar("wk", "live", 52).replace("font-size: 14px", "font-size: 17px")}'
            f'<div style="flex: 1; min-width: 0; display: grid; gap: 3px"><div style="display: flex; align-items: center; gap: 10px"><h2 style="margin: 0; font-size: var(--text-heading); font-weight: 650; letter-spacing: -0.3px">workr</h2>'
            f'{pill("Online · 18 ms", "live", True)}</div>'
            f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">Ubuntu 24.04.1 · x86_64 · seit 12 T online · Hollr-Server 0.63.1</span></div>'
            f'{btn("Umbenennen", "ghost", "edit", True)}{btn("", "ghost", "refresh", True)}{btn("", "ghost", "more", True)}</header>'
            f'{banner}<nav style="display: flex; gap: 4px; margin-bottom: 20px">{tb}</nav>')


def _n(n):
    return f'<span style="min-width: 18px; height: 18px; padding: 0 5px; box-sizing: border-box; border-radius: 9px; background: var(--color-accent); color: var(--color-brand); font-size: 11px; font-weight: 650; display: inline-flex; align-items: center; justify-content: center">{n}</span>'


def mcrumbs(last):
    return (f'{ic("settings", 14)}<span>Einstellungen</span>{ic("chevron-right", 13, "var(--color-ink-dim)")}<span>Server & Geräte</span>'
            f'{ic("chevron-right", 13, "var(--color-ink-dim)")}<span style="color: var(--color-ink)">{last}</span>')


def metric(label, val, sub, pct, tone):
    return card(f'<div style="display: flex; align-items: center; justify-content: space-between; font-size: var(--text-body-sm); color: var(--color-ink-muted); margin-bottom: 6px"><span>{label}</span>'
                f'<span style="color: var(--color-ink-dim)">{sub}</span></div>'
                f'<b style="display: block; font-size: var(--text-title); font-weight: 600; margin-bottom: 10px">{val}</b>{bar(pct, tone)}', "padding: 14px")


def f_info():
    metrics = ('<div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 22px">'
               + metric("CPU", "38 %", "8 Kerne", 38, "--color-status-working")
               + metric("RAM", "23,7 GB", "von 32", 74, "--color-status-working")
               + metric("Platte /", "437 GB", "von 468", 93, "--color-warning")
               + metric("Last", "3,28", "2,94 · 2,51", 41, "--color-success") + '</div>')
    setup = group("Einrichtung · 5 / 9 bereit", [
        row("lul-workr", "nicht installiert – Tickets und Deploys gehen nicht", btn("Installieren", "secondary", None, True), tile("alert", "--color-warning", 26, 14), pad="10px 14px"),
        row("Wächter", "hollr watch läuft nicht", btn("Neu starten", "secondary", None, True), tile("alert", "--color-warning", 26, 14), pad="10px 14px"),
        row("gh angemeldet", f'{mono("gh auth login")}', btn("", "ghost", "copy", True), tile("alert", "--color-warning", 26, 14), pad="10px 14px"),
        row("Push", "Am iPhone einrichten", ic("phone", 15, "var(--color-ink-dim)"), tile("alert", "--color-warning", 26, 14), pad="10px 14px"),
    ], right='<span style="color: var(--color-ink-dim)">5 weitere ✓</span>')
    vers = "".join(
        f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 9px; border-radius: var(--radius-pill); background: var(--color-field); font-size: var(--text-body-sm)">'
        f'<span style="color: var(--color-ink-muted)">{n}</span>{mono(v, "var(--color-brand)" if "→" in v else "var(--color-ink)")}</span>'
        for n, v in (("herdr", "0.9.2"), ("omp", "0.42.1 → 0.43.0"), ("claude", "2.0.34 → 2.1.0"), ("codex", "0.63.0"), ("hollr", "0.63.1")))
    tools = (f'<section style="margin-top: 16px">{caption("Werkzeuge", "Alle aktualisieren ›")}'
             + card(f'<div style="display: flex; flex-wrap: wrap; gap: 6px">{vers}</div>', "padding: 12px") + '</section>')
    setup = f'<div>{setup}{tools}</div>'
    procs = [("claude", "48213", "61 %", "612 MB", "claude"), ("node", "48102", "25 %", "388 MB", None), ("omp", "47990", "12 %", "241 MB", "omp"),
             ("herdr", "1022", "4 %", "96 MB", None), ("postgres", "911", "4 %", "184 MB", None)]
    prow = "".join(
        f'<div style="display: grid; grid-template-columns: 22px 1fr 56px 44px 60px; gap: 8px; align-items: center; height: 34px; padding: 0 14px; box-shadow: inset 0 1px 0 var(--color-border); font-size: var(--text-body-sm)">'
        f'{badge(a, 20) if a else f"""<span style="width: 20px; height: 20px; border-radius: 6px; background: var(--color-field)"></span>"""}<span style="font-family: var(--font-mono); color: var(--color-ink)">{n}</span>'
        f'<span style="color: var(--color-ink-dim); font-family: var(--font-mono); font-size: 11px">{p}</span><span style="text-align: right; color: {"var(--color-status-working)" if c == "61 %" else "var(--color-ink-muted)"}">{c}</span>'
        f'<span style="text-align: right; color: var(--color-ink-muted)">{r}</span></div>' for n, p, c, r, a in procs)
    ports = "".join(
        f'<div style="display: flex; align-items: center; gap: 10px; height: 34px; padding: 0 14px; box-shadow: inset 0 1px 0 var(--color-border); font-size: var(--text-body-sm)">'
        f'{mono(pt, "var(--color-ink)")}<span style="flex: 1; color: var(--color-ink-muted)">{w}</span>{dot(t, 6)}</div>'
        for pt, w, t in (("3000", "vite · hollr", "live"), ("4317", "Sandcastle-Plugin", "live"), ("5432", "postgres", "live"), ("8080", "tendr-api · gestoppt", "idle")))
    right = ('<div style="display: grid; gap: 16px">'
             + f'<section>{caption("Prozesse · nach CPU", "Alle ›")}{card(prow.replace("box-shadow: inset 0 1px 0 var(--color-border); ", "", 1), "padding: 0; overflow: hidden")}</section>'
             + f'<section>{caption("Offene Ports")}{card(ports.replace("box-shadow: inset 0 1px 0 var(--color-border); ", "", 1), "padding: 0; overflow: hidden")}</section></div>')
    body = (machine_head("Übersicht") + metrics
            + f'<div style="display: grid; grid-template-columns: 330px 1fr; gap: 18px">{setup}{right}</div>')
    return settings("Server · Info", "server", body, crumbs=mcrumbs("workr"))


TOOLS = [
    ("herdr", "hd", "--color-hue-cyan", "Pane-Manager"),
    ("oh-my-pi", "omp", "--color-agent-omp", "Agent · omp"),
    ("Claude Code", "CC", "--color-agent-claude", "Agent"),
    ("Codex", "cx", "--color-agent-codex", "Agent"),
    ("Hollr-Server", "h", "--color-hue-blue", "Brücke zur App"),
]


def trow(i, state, extra="", top=True):
    name, lab, var, kind = TOOLS[i]
    lead = tool_badge(lab, var, 34)
    return row(name, state, extra, lead, pad="12px 16px", top=top)


def ver(a, b=None):
    if b:
        return f'{mono(a)} <span style="color: var(--color-ink-dim)">→</span> {mono(b, "var(--color-ink)")}'
    return mono(a)


def ok():
    return f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: var(--text-body-sm); color: var(--color-ink-dim)">{ic("check", 14, "var(--color-success)", 2.2)}Aktuell</span>'


def tools_banner(kind):
    if kind == "updates":
        return card(f'<div style="display: flex; align-items: center; gap: 14px">{tile("download", "--color-brand", 36, 18)}<div style="flex: 1; display: grid; gap: 2px">'
                    f'<b style="font-size: var(--text-subheading); font-weight: 600">2 Updates verfügbar</b><span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">oh-my-pi · Claude Code</span></div>'
                    f'{btn("Nach Updates suchen", "ghost", "refresh", True)}{btn("Alle aktualisieren", "primary", "download")}</div>', "margin-bottom: 18px")
    if kind == "running":
        return card(f'<div style="display: flex; align-items: center; gap: 14px; margin-bottom: 14px">{tile("refresh", "--color-status-working", 36, 18)}<div style="flex: 1; display: grid; gap: 2px">'
                    f'<b style="font-size: var(--text-subheading); font-weight: 600">Aktualisiere 2 Werkzeuge · 1 von 2</b><span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">Läuft auf workr weiter, auch wenn du Hollr schließt.</span></div>'
                    f'{btn("Abbrechen", "ghost", None, True)}</div>{bar(32, "--color-status-working", h=6)}',
                    "margin-bottom: 18px; box-shadow: var(--shadow-card), var(--glow-working)")
    return card(f'<div style="display: flex; align-items: center; gap: 14px">{tile("alert", "--color-danger", 36, 18)}<div style="flex: 1; display: grid; gap: 2px">'
                f'<b style="font-size: var(--text-subheading); font-weight: 600">1 aktualisiert · 1 fehlgeschlagen</b><span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">oh-my-pi läuft jetzt mit 0.43.0. Claude Code braucht Schreibrechte.</span></div>'
                f'{btn("Nach Updates suchen", "ghost", "refresh", True)}</div>', "margin-bottom: 18px")


def f_tools(kind):
    if kind == "updates":
        rows = [trow(0, ver("0.9.2"), ok(), False),
                trow(1, ver("0.42.1", "0.43.0") + ' <span style="color: var(--color-ink-dim)">· 6 Agents laufen damit, bleiben offen</span>', btn("Aktualisieren", "secondary", None, True)),
                trow(2, ver("2.0.34", "2.1.0"), btn("Aktualisieren", "secondary", None, True)),
                trow(3, ver("0.63.0"), ok() + btn("", "ghost", "more", True)),
                trow(4, ver("0.63.1"), ok())]
        title = "Werkzeuge · Updates"
    elif kind == "running":
        omp = (row("oh-my-pi", ver("0.42.1", "0.43.0"),
                   f'<span style="font-size: var(--text-body-sm); color: var(--color-status-working); font-weight: 600">64 %</span>{bar(64, "--color-status-working", 120)}',
                   tool_badge("omp", "--color-agent-omp", 34), pad="12px 16px 8px")
               + '<div style="padding: 0 16px 14px 64px">' + log(["<span style=\"color: var(--color-ink-dim)\">$</span> bun install -g @oh-my-pi/pi-coding-agent@0.43.0", "bun add v1.3.2 (b131639c)", "Resolving dependencies", "Resolved, downloaded and extracted [214] <span style=\"color: var(--color-status-working)\">▍</span>"], "--color-status-working") + '</div>')
        rows = [trow(0, ver("0.9.2"), ok(), False), omp,
                trow(2, ver("2.0.34", "2.1.0"), pill("In der Warteschlange", "neutral")),
                trow(3, ver("0.63.0"), ok()), trow(4, ver("0.63.1"), ok())]
        title = "Werkzeuge · Läuft"
    else:
        cc = (row("Claude Code", f'<span style="color: var(--color-danger)">Fehlgeschlagen · Exit 243</span> <span style="color: var(--color-ink-dim)">· 2.0.34 → 2.1.0</span>',
                  f'{btn("Protokoll ausblenden", "ghost", None, True)}{btn("Erneut versuchen", "secondary", "refresh", True)}', tool_badge("CC", "--color-agent-claude", 34), pad="12px 16px 8px")
              + '<div style="padding: 0 16px 14px 64px; display: grid; gap: 8px">' + log(["<span style=\"color: var(--color-ink-dim)\">$</span> npm install -g @anthropic-ai/claude-code@2.1.0", "npm error code EACCES", "npm error path /usr/lib/node_modules/@anthropic-ai", "<span style=\"color: var(--color-danger)\">Error: EACCES: permission denied, mkdir &#39;/usr/lib/node_modules/@anthropic-ai&#39;</span>"], "--color-danger")
                + f'<span style="display: flex; align-items: center; gap: 8px; font-size: var(--text-body-sm); color: var(--color-ink-muted)">{ic("sparkles", 14, "var(--color-brand)")}Tipp: npm-Präfix nach ~/.local legen – {mono("npm config set prefix ~/.local", "var(--color-ink)")}</span></div>')
        rows = [trow(0, ver("0.9.2"), ok(), False),
                trow(1, f'{mono("0.43.0", "var(--color-ink)")} <span style="color: var(--color-success)">· eben aktualisiert</span>', f'{pill("Fertig", "success", True)}{btn("Protokoll", "ghost", None, True)}'),
                cc, trow(3, ver("0.63.0"), ok()), trow(4, ver("0.63.1"), ok())]
        title = "Werkzeuge · Fertig & Fehler"
    body = machine_head("Werkzeuge") + tools_banner(kind) + group(None, rows)
    if kind == "updates":
        body += (f'<section style="margin-top: 18px">{caption("Andere Server")}'
                 + card(f'<div style="display: flex; align-items: center; gap: 12px">{avatar("mm", "waiting", 30)}<div style="flex: 1; display: grid; gap: 1px">'
                        f'<b style="font-weight: 500">mac-mini</b><span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">oh-my-pi {ver("0.42.1", "0.43.0")} · Hollr-Server {ver("0.61.0", "0.63.1")}</span></div>'
                        f'{btn("Dort aktualisieren", "secondary", None, True)}</div>', "padding: 12px 16px")
                 + '<p style="margin: 10px 4px 0; font-size: var(--text-body-sm); color: var(--color-ink-dim)">Installiert im Hintergrund auf dem Server – läuft weiter, auch wenn du Hollr schließt.</p></section>')
    return settings(title, "server", body, crumbs=mcrumbs("workr"))


def f_jobs():
    timer = (f'<span style="display: inline-flex; align-items: center; gap: 6px; font-family: var(--font-mono); font-size: var(--text-body-sm); color: var(--color-status-working)">'
             f'{dot("working", 7, True)}0:42</span>')
    run = card(f'<div style="display: flex; align-items: center; gap: 12px; margin-bottom: 12px">{tile("terminal", "--color-status-working", 32, 16)}'
               f'<div style="flex: 1; min-width: 0; display: grid; gap: 2px"><b style="font-size: var(--text-subheading); font-weight: 600">omp 0.43.0 auf workr installieren</b>'
               f'<span style="display: flex; align-items: center; gap: 6px; font-size: var(--text-body-sm); color: var(--color-ink-muted)">{mono("bg_3")} · gestartet von {badge("omp", 18)} Dashboard-Limits · 16:42:09</span></div>'
               f'{timer}{btn("Stoppen", "ghost", None, True)}</div>'
               f'{code("bun install -g @oh-my-pi/pi-coding-agent@0.43.0 &amp;&amp; omp --version", False)}'
               f'<p style="margin: 10px 0 0; font-size: var(--text-body-sm); color: var(--color-ink-dim)">Die Ausgabe erscheint, sobald der Job fertig ist – omp hält sie bis dahin im Speicher.</p>',
               "margin-bottom: 14px; box-shadow: var(--shadow-card), var(--glow-working)")
    done = card(f'<div style="display: flex; align-items: center; gap: 12px; margin-bottom: 12px">{tile("check", "--color-success", 32, 16)}'
                f'<div style="flex: 1; min-width: 0; display: grid; gap: 2px"><b style="font-size: var(--text-subheading); font-weight: 600">Tests in tendr laufen lassen</b>'
                f'<span style="display: flex; align-items: center; gap: 6px; font-size: var(--text-body-sm); color: var(--color-ink-muted)">{mono("bg_2")} · {badge("omp", 18)} TENDR-412 Pairing-Code · 16:31 – 16:33</span></div>'
                f'{pill("Fertig · 1:58", "success")}{btn("", "ghost", "copy", True)}</div>'
                + log(["<span style=\"color: var(--color-ink-dim)\">$</span> bun test --filter pairing", "✓ pairing/code.test.ts (14 tests) 412 ms", "✓ pairing/expiry.test.ts (6 tests) 88 ms", "<span style=\"color: var(--color-success)\">20 pass · 0 fail</span> · Ran 20 tests across 2 files [1.94 s]"], "--color-success"),
                "margin-bottom: 14px")
    old = group("Früher heute", [
        row("Docker-Images aufräumen", f'{mono("bg_1")} · 11:02 · 3,4 GB frei', pill("Fertig", "success"), tile("check", "--color-success", 26, 14), pad="10px 14px"),
        row("Migration tendr-api", f'{mono("bg_0")} · 09:15 · Exit 1', pill("Fehlgeschlagen", "danger"), tile("x", "--color-danger", 26, 14), pad="10px 14px"),
    ])
    body = machine_head("Hintergrund-Jobs") + run + done + old
    return settings("Hintergrund-Jobs · läuft & fertig", "server", body, crumbs=mcrumbs("workr"))


def plug_lead(icon, hue):
    return tile(icon, hue, 36, 18)


def f_plugins(variant="list"):
    if variant == "list":
        workr = [
            row(f'Sandcastle {mono("v0.3.0")}', "Board, Läufe und Versionen der Sandcastle-Agenten",
                f'{pill("Update v0.4.0", "result")}{btn("Aktualisieren", "primary", None, True)}{btn("", "ghost", "more", True)}', plug_lead("castle", "--color-hue-orange"), pad="14px 16px"),
            row(f'Grillplatz {mono("v1.2.0")}', "Tickets grillen, Spec und ADRs schreiben", f'{ok()}{btn("", "ghost", "more", True)}', plug_lead("zap", "--color-hue-yellow"), pad="14px 16px"),
            row(f'Deploy-Monitor {mono("v0.1.0")}', f'<span style="color: var(--color-danger)">manifest.json: „entry“ fehlt</span>',
                f'{btn("Manifest öffnen", "secondary", None, True)}{btn("", "ghost", "more", True)}', plug_lead("alert", "--color-danger"), pad="14px 16px"),
        ]
        mm = [row("Keine Plugins", f'Auf dem Server: {mono("hollr plugin link &lt;ordner&gt;", "var(--color-ink)")}', btn("", "ghost", "copy", True), plug_lead("puzzle", "--color-ink-dim"), pad="14px 16px")]
        b1 = [row(skel(140, 12), skel(260, 8), skel(90, 26), '<span style="width: 36px; height: 36px; border-radius: var(--radius-sm); background: var(--color-wash); flex: none"></span>', pad="16px 16px")]
        body = (head("Plugins", "Laufen auf deinen Servern, erscheinen in der Seitenleiste.",
                     f'{btn("Neu laden", "ghost", "refresh", True)}{btn("Alle aktualisieren", "secondary", "download", True)}')
                + '<div style="display: grid; gap: 22px">'
                + group(f'workr', workr, right='<span style="color: var(--color-ink-dim)">3 Plugins · 1 Update</span>')
                + group("mac-mini", mm)
                + group("build-01", b1, right=f'<span style="display: inline-flex; align-items: center; gap: 6px; color: var(--color-status-working)">{dot("working", 6)}lädt …</span>')
                + '</div>')
        return settings("Plugins · Liste mit Update", "plugins", body)
    workr = [
        row(f'Sandcastle {mono("v0.3.0 → v0.4.0")}', f'<span style="display: flex; align-items: center; gap: 10px; margin-top: 4px">{bar(58, "--color-status-working", 220)}<span style="color: var(--color-status-working)">Aktualisiert … 58 %</span></span>',
            btn("Abbrechen", "ghost", None, True), plug_lead("castle", "--color-hue-orange"), pad="14px 16px"),
        row(f'Grillplatz {mono("v1.2.0")}', f'<span style="color: var(--color-warning)">Nicht erreichbar</span> · Tunnel zu {mono("workr:4317")} fehlgeschlagen: connection refused',
            btn("Erneut versuchen", "secondary", "refresh", True), plug_lead("wifi-off", "--color-warning"), pad="14px 16px"),
    ]
    mm = [row("Hollr-Server auf mac-mini ist zu alt für Plugins", f'{mono("0.61.0")} · Plugins brauchen 0.62 oder neuer',
              btn("In Werkzeuge aktualisieren", "primary", None, True), plug_lead("up", "--color-brand"), pad="14px 16px")]
    done = [row(f'Sandcastle {mono("v0.4.0")}', '<span style="color: var(--color-success)">Aktualisiert</span> · neu: Board-Filter, Läufe pausieren',
                f'{pill("Fertig", "success", True)}{btn("Öffnen", "secondary", None, True)}', plug_lead("castle", "--color-hue-orange"), pad="14px 16px")]
    body = (head("Plugins", "Plugins laufen auf deinen Servern und erscheinen in der Seitenleiste.", btn("Neu laden", "ghost", "refresh", True))
            + '<div style="display: grid; gap: 22px">'
            + group("workr · während des Updates", workr)
            + group("workr · danach", done)
            + group("mac-mini", mm)
            + '</div>')
    return settings("Plugins · Läuft, nicht erreichbar, zu alt", "plugins", body)


# ================================================================= write

def light(fn):
    def wrapped():
        h = fn().replace('data-design-system="hollr-next"', 'data-design-system="hollr-next-light"', 1)
        return h.replace('" data-design-system="hollr-next-light"', ' · Hell" data-design-system="hollr-next-light"', 1)
    return wrapped


PAGES = {
    "next-settings.html": ("Einstellungen", [f_allgemein, f_design,
                                             lambda: f_design("hollr-next-light", "Einstellungen · Hell", "Hell"),
                                             f_live, f_diktat, f_vorlesen]),
    "next-settings-2.html": ("Einstellungen · Server & Über", [f_server_menu, f_rename, f_remove, f_pair, f_zugaenge, f_neu,
                                                              lambda: f_ueber("update"), light(lambda: f_ueber("installed"))]),
    "next-settings-3.html": ("Server, Werkzeuge & Plugins", [f_info, lambda: f_tools("updates"), lambda: f_tools("running"), lambda: f_tools("done"),
                                                            f_jobs, lambda: f_plugins("list"), light(lambda: f_plugins("states"))]),
}

if __name__ == "__main__":
    only = sys.argv[1:]
    for fname, (title, fns) in PAGES.items():
        if only and fname not in only:
            continue
        html = page([f() for f in fns], title)
        open(ROOT + fname, "w").write(html)
        print(fname, len(html))
