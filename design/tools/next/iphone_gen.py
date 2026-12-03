import sys, random, re
sys.path.insert(0, "/tmp/hollr-next")
from next_kit import *

ICONS.update({
    "arrow-left": "M19 12H5M12 19l-7-7 7-7",
    "delete": "M20 5H9l-7 7 7 7h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zM18 9l-6 6M12 9l6 6",
    "shift": "M9 18v-6H5l7-7 7 7h-4v6H9z",
    "mic-off": "M2 2l20 20M18.89 13.23A7.12 7.12 0 0 0 19 12v-2M5 10v2a7 7 0 0 0 12 5M15 9.34V5a3 3 0 0 0-5.68-1.33M9 9v3a3 3 0 0 0 5.12 2.12M12 19v3",
    "archive": "M21 8v13H3V8M1 3h22v5H1zM10 12h4",
    "user": "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
    "palette": "M12 22a10 10 0 1 1 10-10c0 2.5-2 3-3.5 3H16a2 2 0 0 0-1.5 3.3A2 2 0 0 1 13 22zM7.5 10.5h.01M10.5 7.5h.01M15.5 7.5h.01M17.5 11.5h.01",
    "key": "M15.5 7.5 19 4M21 2l-2 2M18 5l3 3M11.4 11.6a5.5 5.5 0 1 1-7.8 7.8 5.5 5.5 0 0 1 7.8-7.8zM11.4 11.6 15.5 7.5",
    "gift": "M20 12v10H4V12M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z",
    "smile": "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01",
    "camera": "M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
    "flashlight": "M18 6c0 2-2 2-2 4v10a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V10c0-2-2-2-2-4V2h12zM6 6h12M12 12v2",
    "scan": "M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10",
    "at": "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-3.92 7.94",
    "stop": "M6 6h12v12H6z",
    "hash": "M4 9h16M4 15h16M10 3 8 21M16 3l-2 18",
    "globe2": "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20",
    "keyboard": "M2 6h20v12H2zM6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10",
    "corner": "M9 10l-5 5 5 5M20 4v7a4 4 0 0 1-4 4H4",
    "undo": "M3 7v6h6M21 17a9 9 0 0 0-15-6.7L3 13",
})

CARD = "background: var(--color-surface-raised); border-radius: var(--radius-lg); box-shadow: var(--shadow-card)"
MONO = "font-family: var(--font-mono)"
HOME = '<span style="position: absolute; left: 50%; bottom: 8px; width: 134px; height: 5px; margin-left: -67px; border-radius: 3px; background: var(--color-ink)"></span>'


def wash(var, pct=14):
    return f"color-mix(in srgb, var({var}) {pct}%, transparent)"


def frame(artboard, inner, theme="hollr-next", bg="var(--color-surface)", extra=""):
    return (f'<main data-artboard="iPhone · {artboard}" data-design-system="{theme}" style="position: relative; display: flex; flex-direction: column; box-sizing: border-box; '
            f'width: 390px; height: 844px; overflow: hidden; background: {bg}; color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body){extra}">\n'
            f'{inner}</main>\n')


def large_phone(artboard, title, body, tab, theme="hollr-next", top_right="", sub="", sheet="", gap=12):
    head = (f'<div style="display: flex; align-items: flex-end; justify-content: space-between; gap: 10px; padding: 4px 16px 0; flex: none">'
            f'<h1 style="margin: 0; font-size: var(--text-display); line-height: var(--leading-display); letter-spacing: var(--tracking-display); font-weight: 700">{title}</h1>'
            f'<div style="display: flex; gap: 8px; padding-bottom: 4px">{top_right}</div></div>')
    subl = f'<p style="margin: 4px 16px 0; font-size: var(--text-note); color: var(--color-ink-muted); flex: none">{sub}</p>' if sub else ""
    return frame(artboard, f'{statusbar()}{head}{subl}\n<div style="flex: 1; min-height: 0; overflow: hidden; padding: 14px 16px 100px; display: flex; flex-direction: column; gap: {gap}px">{body}</div>\n{tabbar(tab)}{sheet}', theme)


def round_btn(icon, size=34, tone=None, fill="var(--color-field)"):
    col = f"var({TONES[tone]})" if tone else "var(--color-ink)"
    return (f'<span role="button" style="display: inline-flex; align-items: center; justify-content: center; flex: none; width: {size}px; height: {size}px; border-radius: 50%; '
            f'background: {fill}; color: {col}">{ic(icon, int(size * 0.5))}</span>')


def navbar(left="", center="", right=""):
    return (f'<div style="display: flex; align-items: center; gap: 10px; height: 52px; padding: 0 12px; flex: none">'
            f'<div style="display: flex; align-items: center; gap: 2px; min-width: 70px; color: var(--color-brand); font-size: 16px">{left}</div>'
            f'<div style="flex: 1; min-width: 0; display: grid; justify-items: center; text-align: center">{center}</div>'
            f'<div style="display: flex; align-items: center; justify-content: flex-end; gap: 6px; min-width: 70px">{right}</div></div>')


def back(label):
    return f'{ic("chevron-left", 24, stroke=2.2)}<span>{label}</span>'


def segmented(items, sel=0):
    segs = "".join(
        f'<span style="flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 5px; height: 28px; border-radius: var(--radius-pill); font-size: var(--text-note); font-weight: {600 if i == sel else 500}; '
        + ("background: var(--color-elevated); color: var(--color-ink); box-shadow: var(--shadow-card)" if i == sel else "color: var(--color-ink-muted)")
        + f'">{t}</span>' for i, t in enumerate(items))
    return f'<div style="display: flex; padding: 3px; border-radius: var(--radius-pill); background: var(--color-field); flex: none">{segs}</div>'


def count(n, tone):
    var = TONES[tone]
    return (f'<span style="min-width: 18px; height: 18px; padding: 0 5px; box-sizing: border-box; border-radius: 9px; background: {wash(var, 22)}; color: var({var}); '
            f'font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center">{n}</span>')


# ------------------------------------------------------------------ Inbox

def meta_line(agent, space, hue, session, right):
    return (f'<div style="display: flex; align-items: center; gap: 8px">{badge(agent, 22)}'
            f'<span style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; font-size: var(--text-body-sm); color: var(--color-ink-muted); white-space: nowrap; overflow: hidden">'
            f'<span style="width: 3px; height: 12px; border-radius: 2px; background: var({hue}); flex: none"></span><b style="font-weight: 600; color: var(--color-ink)">{space}</b>'
            f'<span style="color: var(--color-ink-dim)">›</span><span style="overflow: hidden; text-overflow: ellipsis">{session}</span></span>{right}</div>')


def chip(text, sel=False):
    s = ("background: var(--color-accent); color: var(--color-ink); box-shadow: inset 0 0 0 1px var(--color-brand)" if sel
         else "background: var(--color-field); color: var(--color-ink); box-shadow: inset 0 0 0 1px var(--color-border)")
    return (f'<span role="button" style="display: inline-flex; align-items: center; height: 30px; padding: 0 12px; border-radius: var(--radius-pill); font-size: var(--text-note); '
            f'font-weight: 500; white-space: nowrap; flex: none; {s}">{text}</span>')


def full_btn(text, kind="primary", icon=None, h=44):
    styles = {
        "primary": "background: var(--color-brand); color: var(--color-on-brand); font-weight: 600",
        "secondary": "background: var(--color-field); color: var(--color-ink); box-shadow: inset 0 0 0 1px var(--color-border); font-weight: 500",
        "danger": f"background: {wash('--color-danger', 12)}; color: var(--color-danger); font-weight: 600",
        "success": "background: var(--color-success); color: #04120b; font-weight: 600",
        "ghost": "color: var(--color-ink-muted); font-weight: 500",
    }[kind]
    return (f'<span role="button" style="flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: {h}px; border-radius: var(--radius-row); '
            f'font-size: var(--text-subheading); {styles}">{ic(icon, 17) if icon else ""}{text}</span>')


def when(t, label, tone):
    return f'<span style="font-size: 11px; color: var(--color-ink-dim); white-space: nowrap">{t}</span>{pill(label, tone, True)}'


def inbox_body(swiped=True):
    q = (f'<article aria-label="Frage" style="{CARD}; padding: 14px; display: grid; gap: 10px; box-shadow: var(--shadow-card), var(--glow-waiting)">'
         + meta_line("claude", "hollr", "--color-hue-purple", "Recto-Export", when("2 Min", "fragt", "waiting"))
         + '<p style="margin: 0; font-size: var(--text-subheading); line-height: 1.4; font-weight: 500">Soll der Export die Frames als einzelne PNGs oder als ein PDF schreiben?</p>'
         + f'<div style="display: flex; gap: 8px; flex-wrap: wrap">{chip("Einzelne PNGs")}{chip("Ein PDF")}{chip("Beides …")}</div></article>')
    p = (f'<article aria-label="Freigabe" style="{CARD}; padding: 14px; display: grid; gap: 10px">'
         + meta_line("omp", "tendr", "--color-hue-cyan", "TENDR-412", when("5 Min", "Freigabe", "waiting"))
         + f'<code style="display: block; padding: 10px 12px; border-radius: var(--radius-md); background: var(--color-field); {MONO}; font-size: 13px; color: var(--color-ink)"><span style="color: var(--color-ink-dim)">$ </span>pnpm prisma migrate deploy</code>'
         + f'<div style="display: flex; gap: 8px">{full_btn("Ablehnen", "secondary", h=38)}{full_btn("Erlauben", "primary", h=38)}</div></article>')
    res_inner = (meta_line("codex", "hollr", "--color-hue-purple", "Inbox-Sync", when("12 Min", "fertig", "result"))
                 + '<p style="margin: 0; font-size: var(--text-note); line-height: 1.45; color: var(--color-ink-muted)">Sync merkt sich gelesene Einträge pro Gerät. 4 Dateien, +186 −42 · <span style="color: var(--color-success)">Tests grün ✓</span></p>')
    if swiped:
        res = ('<div aria-label="Ergebnis · gewischt" style="position: relative; height: 96px; flex: none; border-radius: var(--radius-lg); overflow: hidden">'
               '<div style="position: absolute; left: 0; top: 0; width: 358px; height: 96px; display: flex; justify-content: flex-end">'
               f'<span style="width: 72px; display: grid; place-content: center; justify-items: center; gap: 4px; background: var(--color-status-waiting); color: #1a1200; font-size: 12px; font-weight: 600">{ic("clock", 20)}Später</span>'
               f'<span style="width: 80px; display: grid; place-content: center; justify-items: center; gap: 4px; background: var(--color-success); color: #04120b; font-size: 12px; font-weight: 600">{ic("check", 20)}Erledigt</span></div>'
               f'<article style="position: absolute; left: -152px; top: 0; width: 358px; height: 96px; box-sizing: border-box; {CARD}; padding: 14px; display: grid; gap: 8px; align-content: start">{res_inner}</article></div>')
    else:
        res = f'<article aria-label="Ergebnis" style="{CARD}; padding: 14px; display: grid; gap: 8px">{res_inner}</article>'
    working = (f'<div style="{CARD}; padding: 4px 0">'
               + "".join(
                   f'<div style="display: flex; align-items: center; gap: 10px; padding: 7px 14px{"; box-shadow: inset 0 1px 0 var(--color-border)" if i else ""}">{badge(a, 22)}'
                   f'<span style="flex: 1; min-width: 0; display: grid"><span style="font-size: var(--text-note); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{t}</span>'
                   f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{s}</span></span>{dot("working", 7, i == 0)}</div>'
                   for i, (a, t, s) in enumerate([("omp", "hollr · Dashboard-Limits", "Schritt 14 · Tests laufen"), ("omp", "tendr · TENDR-412", "bearbeitet pairing.ts")]))
               + '</div>')
    return (segmented(["Alle 3", "Fragen", "Freigaben", "Ergebnisse"])
            + q + p + res
            + (f'<p style="margin: -4px 0 0; text-align: center; font-size: 11px; color: var(--color-ink-dim)">← wischen: erledigt / später · → wischen: antworten</p>' if swiped else "")
            + f'<div style="margin-top: 4px">{caption("Arbeitet gerade", "2")}{working}</div>')


def inbox(theme="hollr-next", artboard="Inbox", swiped=True, sheet=""):
    tr = round_btn("filter", 34)
    return large_phone(artboard, "Inbox", inbox_body(swiped), "inbox", theme, tr, "2 brauchen dich · 1 Ergebnis · 2 arbeiten", sheet)


def sheet(inner, height):
    return ('<div aria-label="Abdunkelung" style="position: absolute; left: 0; top: 0; width: 390px; height: 844px; background: var(--color-scrim)"></div>'
            f'<section aria-label="Sheet" style="position: absolute; left: 0; bottom: 0; width: 390px; height: {height}px; box-sizing: border-box; padding: 8px 20px 34px; '
            'background: var(--color-elevated); border-radius: var(--radius-xl) var(--radius-xl) 0 0; box-shadow: var(--shadow-overlay); display: flex; flex-direction: column; gap: 14px">'
            '<span style="align-self: center; width: 36px; height: 5px; border-radius: 3px; background: var(--color-border-strong); flex: none"></span>'
            f'{inner}{HOME}</section>')


def option(title, desc, sel=False):
    ring = (f'<span style="width: 22px; height: 22px; border-radius: 50%; background: var(--color-brand); display: inline-flex; align-items: center; justify-content: center; color: var(--color-on-brand); flex: none">{ic("check", 14, stroke=2.5)}</span>'
            if sel else '<span style="width: 22px; height: 22px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px var(--color-border-strong); flex: none"></span>')
    bg = "background: var(--color-accent); box-shadow: inset 0 0 0 1px var(--color-brand)" if sel else "background: var(--color-field)"
    return (f'<div style="display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: var(--radius-row); {bg}">'
            f'<span style="flex: 1; display: grid; gap: 2px"><b style="font-size: var(--text-subheading); font-weight: 600">{title}</b>'
            f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">{desc}</span></span>{ring}</div>')


def answer_sheet():
    inner = (meta_line("claude", "hollr", "--color-hue-purple", "Recto-Export", round_btn("x", 30))
             + '<h2 style="margin: 0; font-size: var(--text-title); line-height: 1.35; font-weight: 600">Soll der Export die Frames als einzelne PNGs oder als ein PDF schreiben?</h2>'
             + '<p style="margin: -6px 0 0; font-size: var(--text-note); color: var(--color-ink-muted)">Ich habe beide Wege vorbereitet. PDF ist kleiner, PNGs lassen sich einzeln in JIRA anhängen.</p>'
             + '<div style="display: grid; gap: 8px">'
             + option("Einzelne PNGs", "eine Datei pro Frame, 2×", True)
             + option("Ein PDF", "alle Frames, eine Seite pro Frame")
             + option("Beides", "PNGs + PDF im Ordner export/")
             + '</div>'
             + f'<div style="display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 6px 0 14px; border-radius: var(--radius-row); background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border)">'
               f'<span style="flex: 1; color: var(--color-ink-dim); font-size: var(--text-body)">Oder eigene Antwort …</span>{round_btn("mic", 32, "live", "transparent")}</div>'
             + f'<div style="display: flex; gap: 10px; align-items: center"><span style="display: inline-flex; align-items: center; gap: 6px; color: var(--color-brand); font-size: var(--text-note); font-weight: 500">{ic("message", 15)}Chat öffnen</span>'
               f'<span style="flex: 1"></span><span style="width: 180px; display: flex">{full_btn("Antworten", "primary", "send")}</span></div>')
    return inbox(artboard="Inbox · Antworten", swiped=False, sheet=sheet(inner, 600))


def permission_sheet():
    inner = (meta_line("omp", "tendr", "--color-hue-cyan", "TENDR-412 Pairing-Code", round_btn("x", 30))
             + '<div style="display: flex; align-items: center; gap: 14px">'
               f'<span style="width: 52px; height: 52px; border-radius: 16px; background: {wash("--color-status-waiting", 16)}; color: var(--color-status-waiting); display: inline-flex; align-items: center; justify-content: center; flex: none; box-shadow: var(--glow-waiting)">{ic("shield", 26)}</span>'
               '<span style="display: grid; gap: 2px"><b style="font-size: var(--text-title); font-weight: 650; line-height: 1.25">omp möchte einen Befehl ausführen</b>'
               '<span style="font-size: var(--text-note); color: var(--color-ink-muted)">auf workr · in ~/projects/tendr</span></span></div>'
             + f'<div style="border-radius: var(--radius-row); background: var(--color-field); padding: 12px 14px; display: grid; gap: 6px">'
               f'<code style="{MONO}; font-size: 14px; color: var(--color-ink)"><span style="color: var(--color-ink-dim)">$ </span>pnpm prisma migrate deploy</code>'
               f'<span style="{MONO}; font-size: 12px; color: var(--color-ink-muted)">2 Migrationen · 20261203_pairing_codes, …_device_name</span></div>'
             + f'<div style="display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px; border-radius: var(--radius-row); background: {wash("--color-warning", 10)}; color: var(--color-ink-muted); font-size: var(--text-note)">'
               f'<span style="color: var(--color-warning); margin-top: 1px">{ic("alert", 16)}</span><span>Ändert die Datenbank <b style="color: var(--color-ink); font-weight: 600">tendr_dev</b>. Lässt sich mit <span style="{MONO}; font-size: 12px">migrate reset</span> zurücksetzen.</span></div>'
             + '<div style="display: grid; gap: 8px; margin-top: 4px">'
             + f'<div style="display: flex">{full_btn("Erlauben", "primary", "check", 48)}</div>'
             + f'<div style="display: flex">{full_btn("Immer erlauben in tendr", "secondary", None, 44)}</div>'
             + f'<div style="display: flex">{full_btn("Ablehnen", "danger", None, 44)}</div>'
             + '</div>')
    return inbox(artboard="Inbox · Freigabe", swiped=False, sheet=sheet(inner, 560))


# ------------------------------------------------------------------ Spaces

def space_card(name, hue, path, branch, sessions, state, glow=False, dim=False):
    stack = "".join(badge(a, 24) for a in sessions)
    g = ", var(--glow-waiting)" if glow else ""
    op = "; opacity: 0.55" if dim else ""
    return (f'<article aria-label="Space {name}" style="{CARD}{g}; padding: 14px; display: flex; gap: 12px; align-items: center{op}">'
            f'<span style="width: 40px; height: 40px; border-radius: 12px; background: {wash(hue, 18)}; color: var({hue}); display: inline-flex; align-items: center; justify-content: center; font-weight: 700; font-size: 17px; flex: none">{name[0].upper()}</span>'
            f'<span style="flex: 1; min-width: 0; display: grid; gap: 3px"><span style="display: flex; align-items: baseline; gap: 8px"><b style="font-size: var(--text-subheading); font-weight: 600">{name}</b>'
            f'<span style="{MONO}; font-size: 11px; color: var(--color-ink-dim); white-space: nowrap">{branch}</span></span>'
            f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{state}</span></span>'
            f'<span style="display: inline-flex; gap: 4px">{stack}</span>{ic("chevron-right", 18, "var(--color-ink-dim)")}</article>')


def machine_chip(initials, name, tone, sel=False, sub=""):
    s = "background: var(--color-elevated); box-shadow: var(--shadow-card), inset 0 0 0 1px var(--color-brand)" if sel else "background: var(--color-field)"
    return (f'<span style="display: inline-flex; align-items: center; gap: 8px; height: 40px; padding: 0 12px 0 6px; border-radius: var(--radius-pill); {s}; flex: none">'
            f'<span style="position: relative; width: 28px; height: 28px; border-radius: 50%; background: var(--color-surface); display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 650">{initials}'
            f'<span style="position: absolute; right: -1px; bottom: -1px; width: 9px; height: 9px; border-radius: 50%; background: var({TONES[tone]}); box-shadow: 0 0 0 2px var(--color-field)"></span></span>'
            f'<span style="display: grid; line-height: 1.15"><b style="font-size: var(--text-note); font-weight: 600">{name}</b><span style="font-size: 11px; color: var(--color-ink-muted)">{sub}</span></span></span>')


def search_field(text="", placeholder="Suchen", focused=False):
    ring = "box-shadow: inset 0 0 0 1px var(--color-brand), 0 0 0 3px var(--color-accent)" if focused else ""
    t = (f'<span style="flex: 1; color: var(--color-ink)">{text}<span style="display: inline-block; width: 2px; height: 18px; margin-left: 1px; vertical-align: -3px; background: var(--color-brand)"></span></span>'
         if text else f'<span style="flex: 1; color: var(--color-ink-dim)">{placeholder}</span>')
    x = f'<span style="color: var(--color-ink-dim)">{ic("x", 15)}</span>' if text else f'<span style="color: var(--color-ink-dim)">{ic("mic", 16)}</span>'
    return (f'<div style="display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 12px; border-radius: var(--radius-row); background: var(--color-field); '
            f'font-size: var(--text-body); color: var(--color-ink-dim); flex: none; {ring}">{ic("search", 17)}{t}{x}</div>')


def spaces(artboard="Spaces", sheet=""):
    body = (f'<div style="display: flex; gap: 8px; margin: 0 -16px; padding: 2px 16px 4px; overflow: hidden; flex: none">'
            f'{machine_chip("wk", "workr", "live", True, "4 Agents")}{machine_chip("mm", "mac-mini", "live", False, "Update da")}{machine_chip("b1", "build-01", "idle", False, "schläft")}</div>'
            + search_field(placeholder="Spaces & Worktrees suchen")
            + '<div style="display: grid; gap: 10px">'
            + caption("workr · 3 Spaces", "Zuletzt aktiv")
            + space_card("hollr", "--color-hue-purple", "", "main ↑2", ["omp", "claude", "codex"], f'<span style="color: var(--color-status-waiting)">1 wartet</span> · 2 arbeiten', True)
            + space_card("tendr", "--color-hue-cyan", "", "TENDR-412", ["omp"], f'<span style="color: var(--color-status-working)">1 arbeitet</span> · Pairing-Code')
            + space_card("magicfink", "--color-hue-pink", "", "main", [], "ruhig · vor 2 Tagen")
            + '</div><div style="display: grid; gap: 10px">'
            + caption("mac-mini · 1 Space")
            + space_card("dotfiles", "--color-hue-green", "", "main", ["shell"], "Terminal offen · zsh")
            + f'<div style="display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: var(--radius-lg); box-shadow: inset 0 0 0 1px var(--color-border-strong); color: var(--color-ink-muted); font-size: var(--text-note)">'
              f'{ic("server", 18)}<span style="flex: 1; display: grid"><b style="color: var(--color-ink); font-weight: 600">build-01 schläft</b><span style="font-size: var(--text-body-sm)">seit 08:12 · 2 Spaces</span></span>{btn("Aufwecken", "secondary", "zap", True)}</div>'
            + f'<div style="display: flex; align-items: center; gap: 8px; padding: 4px 4px 0; color: var(--color-ink-muted); font-size: var(--text-note)">{ic("archive", 15)}<span style="flex: 1">2 ausgeblendet · 1 Grill</span>{ic("chevron-down", 15)}</div>'
            + '</div>')
    return large_phone(artboard, "Spaces", body, "spaces", sheet=sheet, top_right=round_btn("plus", 34, None, "var(--color-accent)").replace("color: var(--color-ink)", "color: var(--color-brand)"))


def action_tile(icon, label, tone_var="--color-brand"):
    return (f'<span style="flex: 1; display: grid; justify-items: center; gap: 6px; padding: 12px 0 10px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
            f'<span style="color: var({tone_var})">{ic(icon, 22)}</span><span style="font-size: 11px; font-weight: 500; color: var(--color-ink-muted)">{label}</span></span>')


def session_row(agent, title, sub, tone, glow=False, first=False):
    st = {"working": pill("arbeitet", "working", True), "waiting": pill("wartet", "waiting", True), "idle": pill("ruhig", "idle")}[tone]
    sep = "" if first else "; box-shadow: inset 0 1px 0 var(--color-border)"
    return (f'<div style="display: flex; align-items: center; gap: 12px; padding: 12px 14px{sep}">{badge(agent, 30)}'
            f'<span style="flex: 1; min-width: 0; display: grid; gap: 2px"><b style="font-size: var(--text-body); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</b>'
            f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{sub}</span></span>{st}</div>')


def space_detail():
    head = navbar(back("Spaces"), "", round_btn("more", 34))
    title = (f'<div style="padding: 0 16px; display: grid; gap: 8px; flex: none"><div style="display: flex; align-items: center; gap: 12px">'
             f'<span style="width: 44px; height: 44px; border-radius: 13px; background: {wash("--color-hue-purple", 18)}; color: var(--color-hue-purple); display: inline-flex; align-items: center; justify-content: center; font-weight: 700; font-size: 20px">H</span>'
             f'<h1 style="margin: 0; font-size: var(--text-display); line-height: var(--leading-display); letter-spacing: var(--tracking-display); font-weight: 700">hollr</h1></div>'
             f'<div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: var(--text-body-sm); color: var(--color-ink-muted)">'
             f'<span style="display: inline-flex; align-items: center; gap: 5px">{ic("server", 13)}workr</span><span style="color: var(--color-ink-dim)">·</span>'
             f'<span style="{MONO}; font-size: 12px">~/projects/hollr</span></div></div>')
    body = (f'<div style="display: flex; gap: 8px">{action_tile("message", "Chat")}{action_tile("terminal", "Terminal", "--color-agent-terminal")}{action_tile("git", "Git")}{action_tile("folder", "Dateien")}{action_tile("globe", "Browser")}</div>'
            + f'<div style="{CARD}; padding: 12px 14px; display: flex; align-items: center; gap: 12px">'
              f'<span style="color: var(--color-ink-muted)">{ic("branch", 18)}</span><span style="flex: 1; display: grid; gap: 1px"><span style="{MONO}; font-size: 13px; font-weight: 600">main</span>'
              f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">3 geändert · ↑2 nicht gepusht</span></span>{btn("Commit", "secondary", None, True)}</div>'
            + '<div>' + caption("Sitzungen · 3", f'<span style="color: var(--color-brand); font-size: 12px">+ Neu</span>')
            + f'<div style="{CARD}; overflow: hidden">'
            + session_row("claude", "Recto-Export", "fragt: PNGs oder PDF?", "waiting", first=True)
            + session_row("omp", "Dashboard-Limits", "Schritt 14 · Tests laufen", "working")
            + session_row("codex", "Inbox-Sync", "wt/inbox-sync · bearbeitet sync.ts", "working")
            + '</div></div>'
            + '<div>' + caption("Notiz")
            + f'<div style="{CARD}; padding: 12px 14px; font-size: var(--text-note); color: var(--color-ink-muted); line-height: 1.5">Vor Release: Recto-Export an TENDR-418 hängen, Limits-Karten mit Martin durchgehen.</div></div>')
    return frame("Space · hollr", f'{statusbar()}{head}{title}\n<div style="flex: 1; min-height: 0; overflow: hidden; padding: 16px 16px 100px; display: flex; flex-direction: column; gap: 14px">{body}</div>{tabbar("spaces")}')


# ------------------------------------------------------------------ Chat

def chat_nav(agent="omp", title="Dashboard-Limits", sub="hollr · workr", tone="working"):
    center = (f'<span style="display: inline-flex; align-items: center; gap: 7px">{badge(agent, 20)}<b style="font-size: 16px; font-weight: 600">{title}</b></span>'
              f'<span style="display: inline-flex; align-items: center; gap: 5px; font-size: 11px; color: var(--color-ink-muted)">{dot(tone, 6)}{sub}</span>')
    return navbar(back("hollr"), center, round_btn("git", 34) + round_btn("more", 34))


def session_pills(sel=0):
    items = [("omp", "Dashboard-Limits", "working"), ("claude", "Recto-Export", "waiting"), ("codex", "Inbox-Sync", "working")]
    out = []
    for i, (a, t, tone) in enumerate(items):
        s = "background: var(--color-elevated); box-shadow: var(--shadow-card); color: var(--color-ink)" if i == sel else "background: var(--color-field); color: var(--color-ink-muted)"
        out.append(f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 11px 0 5px; border-radius: var(--radius-pill); font-size: var(--text-body-sm); font-weight: 500; white-space: nowrap; flex: none; {s}">{badge(a, 20)}{t}{dot(tone, 6)}</span>')
    out.append(f'<span style="display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; border-radius: 50%; background: var(--color-field); color: var(--color-ink-muted); flex: none">{ic("plus", 15)}</span>')
    return f'<div style="display: flex; gap: 6px; padding: 0 16px 8px; overflow: hidden; flex: none">{"".join(out)}</div>'


def steps(text, tone="ink-muted", ok=False):
    col = "var(--color-success)" if ok else "var(--color-ink-muted)"
    return (f'<div style="display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 12px; border-radius: var(--radius-row); background: var(--color-field); font-size: var(--text-body-sm); color: {col}">'
            f'<span style="color: var(--color-ink-dim)">{ic("layers", 14)}</span><span style="flex: 1">{text}</span>{ic("chevron-right", 15, "var(--color-ink-dim)")}</div>')


def code(t):
    return f'<span style="{MONO}; font-size: 12.5px; padding: 1px 5px; border-radius: 5px; background: var(--color-field)">{t}</span>'


def diff_card():
    lines = [("", "  const left = limit.max - limit.used"), ("-", "  return <Bar value={used} />"), ("+", "  const pct = left / limit.max"), ("+", "  return <Bar value={pct} tone={tone(pct)} />")]
    rows = "".join(
        f'<div style="padding: 1px 12px; white-space: pre; {"background: color-mix(in srgb, var(--color-diff-added) 14%, transparent); " if s == "+" else "background: color-mix(in srgb, var(--color-diff-removed) 14%, transparent); " if s == "-" else ""}'
        f'color: {"var(--color-success)" if s == "+" else "var(--color-danger)" if s == "-" else "var(--color-ink-muted)"}">{esc((s or " ") + l)}</div>' for s, l in lines)
    return (f'<div style="border-radius: var(--radius-row); background: var(--color-surface-raised); box-shadow: var(--shadow-card); overflow: hidden">'
            f'<div style="display: flex; align-items: center; gap: 8px; padding: 8px 12px; font-size: var(--text-body-sm)"><span style="color: var(--color-ink-dim)">{ic("file", 14)}</span>'
            f'<span style="flex: 1; {MONO}; font-size: 12px">LimitCard.tsx</span><span style="color: var(--color-success); {MONO}; font-size: 12px">+42</span><span style="color: var(--color-danger); {MONO}; font-size: 12px">−8</span></div>'
            f'<div style="{MONO}; font-size: 11.5px; line-height: 1.65; padding-bottom: 6px">{rows}</div></div>')


def composer(text="", placeholder="Nachricht an omp …", focused=False, mention=False, bottom=34, agent="omp"):
    if text:
        t = f'<span style="color: var(--color-ink)">{text}<span style="display: inline-block; width: 2px; height: 18px; margin-left: 1px; vertical-align: -3px; background: var(--color-brand)"></span></span>'
    else:
        t = f'<span style="color: var(--color-ink-dim)">{placeholder}</span>'
    ring = "box-shadow: var(--shadow-float), inset 0 0 0 1px var(--color-brand)" if focused else "box-shadow: var(--shadow-float)"
    ctx = (f'<span title="Kontext 38 %" style="width: 22px; height: 22px; border-radius: 50%; background: conic-gradient(var(--color-brand) 0 38%, var(--color-wash) 38% 100%); '
           f'display: inline-flex; align-items: center; justify-content: center; flex: none"><span style="width: 14px; height: 14px; border-radius: 50%; background: var(--color-elevated)"></span></span>')
    send = (f'<span style="width: 34px; height: 34px; border-radius: 50%; background: var(--color-brand); color: var(--color-on-brand); display: inline-flex; align-items: center; justify-content: center; flex: none">{ic("send", 18, stroke=2.2)}</span>'
            if text else
            f'<span style="width: 34px; height: 34px; border-radius: 50%; background: {wash("--color-live", 18)}; color: var(--color-live); display: inline-flex; align-items: center; justify-content: center; flex: none">{ic("mic", 18)}</span>')
    return (f'<div aria-label="Composer" style="position: absolute; left: 10px; bottom: {bottom}px; width: 370px; box-sizing: border-box; padding: 12px 10px 8px 14px; border-radius: var(--radius-composer); '
            f'background: var(--color-elevated); {ring}; display: grid; gap: 8px">'
            f'<div style="font-size: var(--text-body); min-height: 22px">{t}</div>'
            f'<div style="display: flex; align-items: center; gap: 8px; color: var(--color-ink-muted)">{ic("plus", 20)}{ic("slash", 17)}'
            f'<span style="display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 8px; border-radius: var(--radius-pill); background: var(--color-field); {MONO}; font-size: 11px; color: var(--color-ink-muted)">claude-opus-4-5{ic("chevron-down", 12)}</span>'
            f'<span style="flex: 1"></span>{ctx}{send}</div></div>')


def chat_stream(light=False):
    user = ('<div style="align-self: flex-end; max-width: 290px; padding: 10px 14px; border-radius: 18px 18px 6px 18px; background: var(--color-accent); font-size: var(--text-body); line-height: 1.45">'
            'Die Limits-Karten im Dashboard sollen pro Modell zeigen, wie viel vom Kontingent übrig ist. Bitte mit Tests.</div>')
    turn = ('<div style="display: grid; gap: 10px">'
            + steps("9 Schritte · 4 Dateien gelesen")
            + f'<p style="margin: 0; font-size: var(--text-body); line-height: 1.55">Die Zahlen kommen schon aus {code("useLimits()")}. Ich rechne den Rest pro Modell aus und färbe die Karte ab 80 % amber, ab 95 % rot.</p>'
            + diff_card()
            + steps("12 Schritte · 3 Dateien · Tests grün ✓", ok=True)
            + '<p style="margin: 0; font-size: var(--text-body); line-height: 1.55">Fertig für <b style="font-weight: 600">claude-opus-4-5</b> und <b style="font-weight: 600">gpt-5.1-codex</b>. Jetzt noch der leere Zustand, wenn ein Server keine Limits meldet.</p>'
            + '</div>')
    work = (f'<div style="display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: var(--radius-row); background: {wash("--color-status-working", 10)}; box-shadow: var(--glow-working)">'
            f'<span style="color: var(--color-status-working)">{ic("sparkles", 16)}</span><span style="flex: 1; font-size: var(--text-note)"><b style="font-weight: 600; color: var(--color-status-working)">Arbeitet</b>'
            f'<span style="color: var(--color-ink-muted)"> · Schritt 14 · Tests</span></span><span style="{MONO}; font-size: 11px; color: var(--color-ink-dim)">0:42</span>'
            f'<span style="width: 26px; height: 26px; border-radius: 50%; background: var(--color-field); display: inline-flex; align-items: center; justify-content: center; color: var(--color-ink)">{ic("stop", 11)}</span></div>')
    return user + turn + work


def chat(theme="hollr-next", artboard="Chat"):
    inner = (statusbar() + chat_nav() + session_pills(0)
             + f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: 8px 16px 150px; display: flex; flex-direction: column; gap: 14px">{chat_stream()}</div>'
             + f'<div style="position: absolute; left: 0; bottom: 0; width: 390px; height: 150px; background: linear-gradient(to bottom, transparent, var(--color-surface) 45%)"></div>'
             + composer() + HOME)
    return frame(artboard, inner, theme)


# ------------------------------------------------------------------ Keyboard

def key(label, flex="1", special=False, w=None, fs=22):
    bg = "var(--color-field)" if special else "var(--color-elevated)"
    size = f"width: {w}px; flex: none" if w else f"flex: {flex}"
    return (f'<span style="{size}; height: 42px; display: inline-flex; align-items: center; justify-content: center; border-radius: 7px; background: {bg}; '
            f'box-shadow: 0 1px 0 rgb(0 0 0 / 35%); font-size: {fs}px; color: var(--color-ink)">{label}</span>')


def keyboard(top_bar):
    r1 = "".join(key(c) for c in "qwertzuiopü")
    r2 = "".join(key(c) for c in "asdfghjklöä")
    r3 = key(ic("shift", 20), special=True, w=44) + '<span style="width: 6px; flex: none"></span>' + "".join(key(c) for c in "yxcvbnm") + '<span style="width: 6px; flex: none"></span>' + key(ic("delete", 20), special=True, w=44)
    r4 = key("123", special=True, w=44, fs=15) + key(ic("smile", 20), special=True, w=44) + key("Leerzeichen", "1", fs=15) + key("Return", special=True, w=92, fs=15)
    rows = "".join(f'<div style="display: flex; gap: 5px">{r}</div>' for r in (r1, r2, r3, r4))
    return (f'<div aria-label="Tastatur" style="position: absolute; left: 0; bottom: 0; width: 390px; box-sizing: border-box; background: var(--color-sidebar); box-shadow: 0 -1px 0 var(--color-border)">'
            f'{top_bar}<div style="display: grid; gap: 11px; padding: 6px 3px 0">{rows}</div>'
            f'<div style="display: flex; justify-content: space-between; height: 76px; padding: 12px 22px 0; box-sizing: border-box; color: var(--color-ink-muted)">{ic("globe2", 24)}{ic("mic", 24)}</div>{HOME}</div>')


def suggestion_bar(words):
    cells = "".join(f'<span style="flex: 1; text-align: center; font-size: 16px; color: var(--color-ink){"; box-shadow: inset 1px 0 0 var(--color-border)" if i else ""}">{w}</span>' for i, w in enumerate(words))
    return f'<div style="display: flex; align-items: center; height: 42px">{cells}</div>'


def mark_side(p):
    i = p.lower().find("side")
    return p[:i] + f'<b style="color: var(--color-brand); font-weight: 700">{p[i:i + 4]}</b>' + p[i + 4:]


def chat_keyboard():
    mention_items = [("file", "src/components/Sidebar.tsx", "zuletzt geändert", True), ("file", "src/components/SidebarSpaces.tsx", "", False),
                     ("folder", "src/sidebar/", "Ordner · 7 Dateien", False), ("file", "docs/sidebar.md", "", False)]
    rows = "".join(
        f'<div style="display: flex; align-items: center; gap: 10px; height: 40px; padding: 0 10px; border-radius: var(--radius-row); {"background: var(--color-accent)" if sel else ""}">'
        f'<span style="color: var(--color-ink-muted)">{ic(i, 16)}</span><span style="flex: 1; min-width: 0; {MONO}; font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{mark_side(p)}</span>'
        f'<span style="font-size: 11px; color: var(--color-ink-dim); white-space: nowrap">{m}</span></div>' for i, p, m, sel in mention_items)
    tabs = (f'<div style="display: flex; gap: 6px; padding: 2px 4px 6px">{pill("Dateien", "brand")}{pill("Sitzungen")}{pill("Tickets")}{pill("Agents")}</div>')
    pop = (f'<div aria-label="Erwähnen" style="position: absolute; left: 10px; bottom: 478px; width: 370px; box-sizing: border-box; padding: 8px; border-radius: var(--radius-dialog); '
           f'background: var(--color-elevated); box-shadow: var(--shadow-menu); display: grid; gap: 2px">{tabs}{rows}</div>')
    text = f'Mach die Spaces in <span style="color: var(--color-brand); background: var(--color-accent); border-radius: 5px; padding: 0 3px">@side</span>'
    inner = (statusbar() + chat_nav() + session_pills(0)
             + f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: 8px 16px 0; display: flex; flex-direction: column; gap: 14px; opacity: 0.45">{chat_stream()}</div>'
             + composer(text, focused=True, bottom=335) + pop
             + keyboard(suggestion_bar(["Sidebar", "Seite", "sieht"])))
    return frame("Chat · Tastatur & @", inner)


# ------------------------------------------------------------------ Terminal

def terminal():
    def ln(t, c="var(--color-ink-muted)"):
        return f'<div style="white-space: pre; color: {c}">{t}</div>'
    g = "var(--color-success)"; d = "var(--color-ink-dim)"; b = "var(--color-brand)"; w = "var(--color-ink)"
    out = (ln(f'<span style="color: {g}">martin@workr</span> <span style="color: {b}">~/projects/hollr</span> <span style="color: {d}">(wt/inbox-sync)</span>', w)
           + ln('<span style="color: var(--color-ink)">$ pnpm test --filter inbox</span>')
           + ln(' ')
           + ln(f'<span style="color: {d}"> RUN  v3.2.4 ~/projects/hollr</span>')
           + ln(f' <span style="color: {g}">✓</span> inbox/sort.test.ts <span style="color: {d}">(8)</span>')
           + ln(f' <span style="color: {g}">✓</span> inbox/sync.test.ts <span style="color: {d}">(14)</span>')
           + ln(f' <span style="color: {g}">✓</span> inbox/swipe.test.ts <span style="color: {d}">(5)</span>')
           + ln(f' <span style="color: {g}">✓</span> inbox/badge.test.ts <span style="color: {d}">(3)</span>')
           + ln(' ')
           + ln(f' <span style="color: {d}">Test Files</span>  <span style="color: {g}">4 passed</span> (4)')
           + ln(f' <span style="color: {d}">     Tests</span>  <span style="color: {g}">30 passed</span> (30)')
           + ln(f' <span style="color: {d}">  Duration</span>  2.14s')
           + ln(' ')
           + ln(f'<span style="color: {g}">martin@workr</span> <span style="color: {b}">~/projects/hollr</span> <span style="color: {d}">(wt/inbox-sync)</span>', w)
           + ln(f'<span style="color: var(--color-ink)">$ git push -u origin wt/inbox-sync</span><span style="display: inline-block; width: 8px; height: 15px; vertical-align: -3px; background: var(--color-ink)"></span>'))
    center = (f'<span style="display: inline-flex; align-items: center; gap: 7px">{badge("shell", 20)}<b style="font-size: 16px; font-weight: 600">zsh · Inbox-Sync</b></span>'
              f'<span style="display: inline-flex; align-items: center; gap: 5px; font-size: 11px; color: var(--color-ink-muted)">{dot("live", 6)}workr · 52 × 18</span>')
    nav = navbar(back("hollr"), center, round_btn("more", 34))
    keys = ["esc", "tab", "ctrl", "⌥", "~", "/", ic("arrow-up", 15), ic("arrow-down", 15), ic("arrow-left", 15), ic("arrow-right", 15)]
    kb = "".join(
        f'<span style="display: inline-flex; align-items: center; justify-content: center; min-width: 34px; height: 34px; padding: 0 7px; box-sizing: border-box; border-radius: 8px; '
        f'background: {"var(--color-accent)" if k == "ctrl" else "var(--color-elevated)"}; color: {"var(--color-brand)" if k == "ctrl" else "var(--color-ink)"}; {MONO}; font-size: 13px; flex: none; box-shadow: 0 1px 0 rgb(0 0 0 / 35%)">{k}</span>'
        for k in keys)
    keybar = f'<div aria-label="Tastenleiste" style="display: flex; gap: 5px; padding: 6px 6px; overflow: hidden">{kb}</div>'
    term = (f'<div aria-label="Terminal" style="margin: 0 8px; flex: 1; min-height: 0; overflow: hidden; padding: 12px 12px 0; border-radius: var(--radius-lg) var(--radius-lg) 0 0; '
            f'background: var(--color-term-bg); {MONO}; font-size: 12px; line-height: 1.6">{out}</div>')
    return frame("Terminal · Tastenleiste", statusbar() + nav + term + '<div style="height: 344px; flex: none"></div>' + keyboard(keybar))


# ------------------------------------------------------------------ Live

def live():
    bars = [10, 18, 30, 44, 26, 52, 38, 60, 34, 48, 22, 40, 56, 30, 18, 36, 24, 12, 8]
    wave = "".join(f'<span style="width: 4px; height: {h}px; border-radius: 2px; background: var(--color-live); opacity: {0.45 + h / 120:.2f}"></span>' for h in bars)
    head = navbar(f'<span style="color: var(--color-ink)">{ic("chevron-down", 26, stroke=2)}</span>',
                  f'<b style="font-size: 16px; font-weight: 600">Live</b><span style="font-size: 11px; color: var(--color-live)">04:12 · hört zu</span>',
                  round_btn("more", 34))
    target = (f'<div style="align-self: center; display: inline-flex; align-items: center; gap: 8px; height: 36px; padding: 0 12px 0 6px; border-radius: var(--radius-pill); background: var(--color-field)">'
              f'{badge("omp", 24)}<span style="font-size: var(--text-note); font-weight: 500">hollr › Dashboard-Limits</span>{ic("chevron-down", 14, "var(--color-ink-dim)")}</div>')
    orb = ('<div style="position: relative; width: 240px; height: 240px; align-self: center; margin-top: 26px; flex: none">'
           f'<span style="position: absolute; left: 0; top: 0; width: 240px; height: 240px; border-radius: 50%; background: {wash("--color-live", 6)}; box-shadow: inset 0 0 0 1px {wash("--color-live", 20)}"></span>'
           f'<span style="position: absolute; left: 30px; top: 30px; width: 180px; height: 180px; border-radius: 50%; background: {wash("--color-live", 10)}"></span>'
           '<span style="position: absolute; left: 55px; top: 55px; width: 130px; height: 130px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--color-live) 60%, white), var(--color-live) 62%, color-mix(in srgb, var(--color-live) 60%, black)); box-shadow: var(--glow-live), 0 0 80px color-mix(in srgb, var(--color-live) 45%, transparent)"></span>'
           '</div>')
    wave_row = f'<div style="display: flex; align-items: center; justify-content: center; gap: 4px; height: 64px; margin-top: 14px; flex: none">{wave}</div>'
    said = '<p style="margin: 6px 24px 0; text-align: center; font-size: var(--text-title); line-height: 1.4; font-weight: 500; color: var(--color-ink)">„Ja, committe das und schick mir den Link zum PR.“</p>'
    reply = (f'<div style="margin: 18px 16px 0; padding: 12px 14px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card); display: grid; gap: 6px">'
             f'<span style="display: flex; align-items: center; gap: 6px; font-size: var(--text-body-sm); color: var(--color-ink-muted)">{badge("omp", 18)}omp · vor 20 s</span>'
             '<span style="font-size: var(--text-note); line-height: 1.5; color: var(--color-ink-muted)">Die Karten zeigen jetzt den Rest pro Modell, Tests sind grün. Soll ich committen und einen PR aufmachen?</span></div>')
    ctrl = ('<div style="position: absolute; left: 0; bottom: 40px; width: 390px; display: flex; align-items: center; justify-content: center; gap: 28px">'
            f'<span style="display: grid; justify-items: center; gap: 6px; font-size: 11px; color: var(--color-ink-muted)">{round_btn("keyboard", 58)}Tippen</span>'
            f'<span style="display: grid; justify-items: center; gap: 6px; font-size: 11px; color: var(--color-ink-muted)">{round_btn("mic-off", 58)}Stumm</span>'
            f'<span style="display: grid; justify-items: center; gap: 6px; font-size: 11px; color: var(--color-ink-muted)"><span style="width: 72px; height: 72px; border-radius: 50%; background: var(--color-danger); color: white; display: inline-flex; align-items: center; justify-content: center">{ic("x", 30, stroke=2.2)}</span>Beenden</span>'
            f'<span style="display: grid; justify-items: center; gap: 6px; font-size: 11px; color: var(--color-ink-muted)">{round_btn("volume", 58)}Lautspr.</span></div>')
    bg = "radial-gradient(120% 70% at 50% 34%, color-mix(in srgb, var(--color-live) 16%, var(--color-surface)), var(--color-surface) 70%)"
    return frame("Live", statusbar() + head + target + orb + wave_row + said + reply + ctrl + HOME, bg=bg)


# ------------------------------------------------------------------ Suche

def hl(t):
    return f'<span style="color: var(--color-ink); background: {wash("--color-brand", 22)}; border-radius: 4px; padding: 0 2px">{t}</span>'


def search():
    def res(icon_html, title, sub, right=""):
        return (f'<div style="display: flex; align-items: center; gap: 12px; padding: 10px 14px">{icon_html}'
                f'<span style="flex: 1; min-width: 0; display: grid; gap: 2px"><span style="font-size: var(--text-note); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</span>'
                f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{sub}</span></span>{right}</div>')

    def tile(icon, var="--color-ink-muted"):
        return f'<span style="width: 30px; height: 30px; border-radius: 9px; background: var(--color-field); color: var({var}); display: inline-flex; align-items: center; justify-content: center; flex: none">{ic(icon, 16)}</span>'

    body = (search_field("export", focused=True)
            + f'<div style="display: flex; gap: 6px">{chip("Alles", True)}{chip("Sitzungen")}{chip("Nachrichten")}{chip("Dateien")}</div>'
            + '<div>' + caption("Sitzungen")
            + f'<div style="{CARD}; overflow: hidden">' + res(badge("claude", 30), f"Recto-{hl('Export')}", "hollr · wartet auf dich", pill("wartet", "waiting", True)) + '</div></div>'
            + '<div>' + caption("Nachrichten", "12")
            + f'<div style="{CARD}; overflow: hidden">'
            + res(badge("omp", 30), f"… der {hl('Export')} schreibt jetzt nach dist/ …", "tendr · TENDR-412 · gestern")
            + '<div style="height: 1px; margin-left: 56px; background: var(--color-border)"></div>'
            + res(badge("codex", 30), f"PDF-{hl('Export')} braucht pdfkit 0.15", "magicfink · Druckvorlage · Mo")
            + '</div></div>'
            + '<div>' + caption("Dateien")
            + f'<div style="{CARD}; overflow: hidden">'
            + res(tile("file"), f'<span style="{MONO}; font-size: 12.5px">src/{hl("export")}/png.ts</span>', "hollr · workr")
            + '</div></div>'
            + '<div>' + caption("Befehle")
            + f'<div style="{CARD}; overflow: hidden">'
            + res(tile("zap", "--color-brand"), f"Frames {hl('export')}ieren …", "Recto-Plugin · hollr", '<span style="font-size: 11px; color: var(--color-ink-dim)">Befehl</span>')
            + '</div></div>')
    return large_phone("Suche", "Suche", body, "search")


# ------------------------------------------------------------------ Mehr

def row(icon, hue, label, right="", first=False, sub=""):
    sep = "" if first else "; box-shadow: inset 0 1px 0 var(--color-border)"
    t = (f'<span style="flex: 1; min-width: 0; display: grid"><span style="font-size: var(--text-body); font-weight: 500">{label}</span>'
         f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">{sub}</span></span>') if sub else f'<span style="flex: 1; font-size: var(--text-body); font-weight: 500">{label}</span>'
    return (f'<div style="display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 5px 12px 5px 14px; box-sizing: border-box{sep}">'
            f'<span style="width: 30px; height: 30px; border-radius: 9px; background: {wash(hue, 20)}; color: var({hue}); display: inline-flex; align-items: center; justify-content: center; flex: none">{icon}</span>'
            f'{t}<span style="display: inline-flex; align-items: center; gap: 6px; font-size: var(--text-note); color: var(--color-ink-muted)">{right}</span>{ic("chevron-right", 16, "var(--color-ink-dim)")}</div>')


def group(rows_html, cap="", right=""):
    return f'<div>{caption(cap, right) if cap else ""}<div style="{CARD}; overflow: hidden">{rows_html}</div></div>'


def mstat(initials, tone):
    return (f'<span style="position: relative; width: 30px; height: 30px; border-radius: 50%; background: var(--color-field); display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 650; color: var(--color-ink)">{initials}'
            f'<span style="position: absolute; right: -1px; bottom: -1px; width: 9px; height: 9px; border-radius: 50%; background: var({TONES[tone]}); box-shadow: 0 0 0 2px var(--color-surface-raised)"></span></span>')


def srow(initials, tone, name, sub, right, first=False):
    sep = "" if first else "; box-shadow: inset 0 1px 0 var(--color-border)"
    return (f'<div style="display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 4px 12px 4px 14px; box-sizing: border-box{sep}">{mstat(initials, tone)}'
            f'<span style="flex: 1; display: grid"><span style="font-size: var(--text-body); font-weight: 500">{name}</span><span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">{sub}</span></span>'
            f'{right}{ic("chevron-right", 16, "var(--color-ink-dim)")}</div>')


def more():
    prof = (f'<div style="{CARD}; padding: 12px 14px; display: flex; align-items: center; gap: 12px">'
            '<span style="width: 44px; height: 44px; border-radius: 50%; background: linear-gradient(135deg, var(--color-hue-blue), var(--color-hue-purple)); color: white; font-weight: 700; display: inline-flex; align-items: center; justify-content: center">MF</span>'
            '<span style="flex: 1; display: grid"><b style="font-size: var(--text-subheading); font-weight: 600">Martin</b><span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">iPhone · Hollr 2.4.0</span></span>'
            f'{pill("Update", "brand")}</div>')
    servers = group(srow("wk", "live", "workr", "4 Agents · 3 Spaces", "", True)
                    + srow("mm", "live", "mac-mini", "dotfiles · 1 Terminal", pill("Update", "result"))
                    + srow("b1", "idle", "build-01", "schläft seit 08:12", f'<span style="font-size: var(--text-body-sm); color: var(--color-brand); font-weight: 500">Aufwecken</span>')
                    + row(ic("scan", 16), "--color-brand", "Server koppeln", "QR scannen"), "Server", "3")
    plugins = group(row(ic("castle", 16), "--color-hue-orange", "Sandcastle", count(1, "waiting"), True)
                    + row(ic("puzzle", 16), "--color-hue-blue", "Plugins verwalten", "2 aktiv"), "Plugins")
    settings = group(row(ic("settings", 16), "--color-ink-muted", "Allgemein", "", True)
                     + row(ic("palette", 16), "--color-hue-pink", "Design", "Dunkel")
                     + row(ic("mic", 16), "--color-live", "Live, Diktat & Vorlesen", "Deutsch")
                     + row(ic("bell", 16), "--color-status-waiting", "Benachrichtigungen", "4 an")
                     + row(ic("key", 16), "--color-hue-yellow", "Zugänge", "GitHub, JIRA")
                     + row(ic("gift", 16), "--color-brand", "Über Hollr", pill("0.64 bereit", "result")), "Einstellungen")
    return large_phone("Mehr", "Mehr", servers + plugins + settings, "more", gap=10, top_right='<span style="width: 34px; height: 34px; border-radius: 50%; background: linear-gradient(135deg, var(--color-hue-blue), var(--color-hue-purple)); color: white; font-size: 12px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center">MF</span>')


# ------------------------------------------------------------------ Server koppeln

def qr_path(n=25, seed=7):
    random.seed(seed)
    cells = set()
    for y in range(n):
        for x in range(n):
            if random.random() < 0.48:
                cells.add((x, y))
    for ox, oy in ((0, 0), (n - 7, 0), (0, n - 7)):
        for y in range(-1, 8):
            for x in range(-1, 8):
                cells.discard((ox + x, oy + y))
        for y in range(7):
            for x in range(7):
                if x in (0, 6) or y in (0, 6) or (2 <= x <= 4 and 2 <= y <= 4):
                    cells.add((ox + x, oy + y))
    return "".join(f"M{x} {y}h1v1h-1z" for x, y in sorted(cells))


def pair():
    n = 25
    qr = (f'<svg width="150" height="150" viewBox="-2 -2 {n + 4} {n + 4}" aria-hidden="true" style="flex: none; transform: rotate(-4deg)">'
          f'<rect x="-2" y="-2" width="{n + 4}" height="{n + 4}" fill="#f4f4f6"/><path d="{qr_path(n)}" fill="#111"/></svg>')
    corner = lambda pos: f'<span style="position: absolute; {pos}; width: 44px; height: 44px; border-color: var(--color-success); border-style: solid; border-width: 0"></span>'
    corners = "".join([
        '<span style="position: absolute; left: 0; top: 0; width: 44px; height: 44px; border-top: 4px solid var(--color-success); border-left: 4px solid var(--color-success); border-radius: 18px 0 0 0"></span>',
        '<span style="position: absolute; right: 0; top: 0; width: 44px; height: 44px; border-top: 4px solid var(--color-success); border-right: 4px solid var(--color-success); border-radius: 0 18px 0 0"></span>',
        '<span style="position: absolute; left: 0; bottom: 0; width: 44px; height: 44px; border-bottom: 4px solid var(--color-success); border-left: 4px solid var(--color-success); border-radius: 0 0 0 18px"></span>',
        '<span style="position: absolute; right: 0; bottom: 0; width: 44px; height: 44px; border-bottom: 4px solid var(--color-success); border-right: 4px solid var(--color-success); border-radius: 0 0 18px 0"></span>'])
    cam = ('<div aria-label="Kamera" style="position: absolute; left: 0; top: 0; width: 390px; height: 844px; background: radial-gradient(70% 40% at 50% 34%, #3a3f52, #15171d 70%, #0b0c10)">'
           '<span style="position: absolute; left: 40px; top: 150px; width: 310px; height: 220px; border-radius: 14px; background: linear-gradient(160deg, #1f2433, #12141b); box-shadow: 0 0 0 10px #22252e, 0 30px 60px rgb(0 0 0 / 50%)"></span>'
           f'<span style="position: absolute; left: 56px; top: 168px; width: 120px; {MONO}; font-size: 9px; line-height: 1.5; color: #8fd8a8; white-space: pre">$ hollr pair\nScanne den Code\nmit Hollr auf\ndeinem iPhone.\n\nCode: 482 913</span>'
           f'<span style="position: absolute; left: 186px; top: 188px; display: flex">{qr}</span></div>')
    scan = f'<div aria-label="Rahmen" style="position: absolute; left: 165px; top: 165px; width: 190px; height: 190px; box-shadow: 0 0 0 1000px rgb(0 0 0 / 40%); border-radius: 18px">{corners}</div>'
    head = (f'<div style="position: absolute; left: 0; top: 54px; width: 390px; display: flex; align-items: center; justify-content: space-between; padding: 6px 16px; box-sizing: border-box; color: white">'
            f'<span style="width: 36px; height: 36px; border-radius: 50%; background: rgb(255 255 255 / 16%); display: inline-flex; align-items: center; justify-content: center">{ic("x", 18)}</span>'
            '<b style="font-size: 17px; font-weight: 600">Server koppeln</b>'
            f'<span style="width: 36px; height: 36px; border-radius: 50%; background: rgb(255 255 255 / 16%); display: inline-flex; align-items: center; justify-content: center">{ic("flashlight", 17)}</span></div>')
    hint = (f'<div style="position: absolute; left: 0; top: 390px; width: 390px; display: flex; justify-content: center">'
            f'<span style="display: inline-flex; align-items: center; gap: 8px; height: 34px; padding: 0 14px; border-radius: var(--radius-pill); background: rgb(0 0 0 / 55%); color: white; font-size: var(--text-note)">'
            f'Auf dem Server: <span style="{MONO}; font-size: 12px; color: #8fd8a8">hollr pair</span></span></div>')
    found = (f'<section aria-label="Gefunden" style="position: absolute; left: 0; bottom: 0; width: 390px; box-sizing: border-box; padding: 8px 20px 40px; background: var(--color-elevated); '
             'border-radius: var(--radius-xl) var(--radius-xl) 0 0; box-shadow: var(--shadow-overlay); display: grid; gap: 14px">'
             '<span style="justify-self: center; width: 36px; height: 5px; border-radius: 3px; background: var(--color-border-strong)"></span>'
             f'<div style="display: flex; align-items: center; gap: 14px"><span style="width: 52px; height: 52px; border-radius: 16px; background: {wash("--color-success", 16)}; color: var(--color-success); display: inline-flex; align-items: center; justify-content: center; flex: none">{ic("server", 24)}</span>'
             f'<span style="flex: 1; display: grid; gap: 2px"><b style="font-size: var(--text-title); font-weight: 650">workr gefunden</b><span style="font-size: var(--text-note); color: var(--color-ink-muted)">Ubuntu · herdr 0.9.2</span></span>{pill("✓ geprüft", "success")}</div>'
             f'<div style="display: grid; gap: 6px; padding: 12px 14px; border-radius: var(--radius-row); background: var(--color-field)">'
             f'<span style="display: flex; justify-content: space-between; font-size: var(--text-body-sm)"><span style="color: var(--color-ink-muted)">Adresse</span><span style="{MONO}; font-size: 12px">workr.tail3f2.ts.net</span></span>'
             f'<span style="display: flex; justify-content: space-between; font-size: var(--text-body-sm)"><span style="color: var(--color-ink-muted)">Fingerabdruck</span><span style="{MONO}; font-size: 12px">SHA256:4F2a…9c1E</span></span>'
             f'<span style="display: flex; justify-content: space-between; font-size: var(--text-body-sm)"><span style="color: var(--color-ink-muted)">Name auf dem iPhone</span><span style="font-weight: 600">workr</span></span></div>'
             f'<div style="display: flex">{full_btn("Koppeln", "primary", "link", 50)}</div>'
             f'<span style="justify-self: center; font-size: var(--text-note); color: var(--color-brand); font-weight: 500">Code von Hand eingeben</span>{HOME}</section>')
    return frame("Server koppeln", cam + scan + statusbar().replace('font-weight: 600; flex: none"', 'font-weight: 600; flex: none; color: white; position: relative"') + head + hint + found, bg="#0b0c10")


# ------------------------------------------------------------------ Lock screen + Dynamic Island

WALL = ("radial-gradient(90% 60% at 20% 10%, color-mix(in srgb, var(--color-hue-purple) 55%, #0b0c10), transparent 70%), "
        "radial-gradient(80% 60% at 90% 80%, color-mix(in srgb, var(--color-hue-blue) 45%, #0b0c10), transparent 70%), #0d0e14")


def app_icon(size=38):
    return (f'<span style="width: {size}px; height: {size}px; border-radius: {int(size * 0.26)}px; background: linear-gradient(145deg, #2a2f45, #111320); display: inline-flex; align-items: center; justify-content: center; flex: none; box-shadow: inset 0 0 0 1px rgb(255 255 255 / 10%)">'
            f'<span style="width: {int(size * 0.42)}px; height: {int(size * 0.42)}px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #c7d0ff, var(--color-brand) 65%)"></span></span>')


def notif(title, body, time, actions=""):
    return (f'<div style="padding: 12px 14px; border-radius: 22px; background: rgb(30 32 42 / 72%); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 6%); display: flex; gap: 10px; color: white">'
            f'{app_icon(38)}<span style="flex: 1; min-width: 0; display: grid; gap: 1px"><span style="display: flex; justify-content: space-between; gap: 8px"><b style="font-size: 15px; font-weight: 600">{title}</b>'
            f'<span style="font-size: 13px; color: rgb(255 255 255 / 55%)">{time}</span></span><span style="font-size: 14px; line-height: 1.35; color: rgb(255 255 255 / 85%)">{body}</span>{actions}</span></div>')


def activity_bar(pct):
    return (f'<span style="display: block; height: 5px; border-radius: 3px; background: rgb(255 255 255 / 14%); overflow: hidden">'
            f'<span style="display: block; width: {pct}px; height: 5px; border-radius: 3px; background: var(--color-status-working); box-shadow: 0 0 10px var(--color-status-working)"></span></span>')


def lockscreen():
    sb = ('<div style="display: flex; align-items: center; justify-content: space-between; height: 54px; padding: 14px 32px 0; box-sizing: border-box; font-size: 16px; font-weight: 600; color: white; flex: none">'
          f'<span style="display: inline-flex">{ic("lock", 15)}</span><span style="width: 120px; height: 34px; border-radius: 20px; background: #000; margin-top: -10px"></span>'
          '<span style="display: inline-flex; gap: 6px; align-items: center"><span style="font-size: 12px">●●●</span><span style="width: 25px; height: 12px; border-radius: 3px; box-shadow: inset 0 0 0 1.5px currentColor"></span></span></div>')
    clock = ('<div style="display: grid; justify-items: center; color: white; margin-top: 8px; flex: none">'
             '<span style="font-size: 20px; font-weight: 600; color: rgb(255 255 255 / 85%)">Donnerstag, 3. Dezember</span>'
             '<span style="font-size: 96px; line-height: 1; font-weight: 700; letter-spacing: -2px">9:41</span></div>')
    la = ('<div aria-label="Live Activity" style="margin: 0 12px; padding: 14px 16px; border-radius: 24px; background: rgb(18 19 28 / 80%); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 8%); color: white; display: grid; gap: 10px">'
          f'<div style="display: flex; align-items: center; gap: 10px">{app_icon(30)}<span style="flex: 1; display: grid"><b style="font-size: 15px; font-weight: 600">omp arbeitet</b>'
          '<span style="font-size: 12px; color: rgb(255 255 255 / 60%)">hollr › Dashboard-Limits · workr</span></span>'
          f'<span style="{MONO}; font-size: 15px; font-weight: 600; color: var(--color-status-working)">6:12</span></div>'
          f'<div style="display: flex; align-items: center; gap: 8px; font-size: 13px"><span style="color: var(--color-status-working)">{ic("sparkles", 14)}</span><span style="flex: 1">Tests laufen · Schritt 14</span>'
          '<span style="color: var(--color-success)">22/30 ✓</span></div>'
          f'{activity_bar(230)}'
          '<div style="display: flex; gap: 8px; font-size: 12px; color: rgb(255 255 255 / 60%)"><span>+ 2 weitere Agents arbeiten</span><span style="flex: 1"></span><span>tendr · hollr</span></div></div>')
    acts = ('<span style="display: flex; gap: 8px; margin-top: 8px">'
            + "".join(f'<span style="flex: 1; height: 32px; border-radius: 12px; background: rgb(255 255 255 / 14%); display: inline-flex; align-items: center; justify-content: center; font-size: 13px; font-weight: 600">{t}</span>' for t in ("PNGs", "PDF", "Antworten …"))
            + '</span>')
    n1 = notif("Claude Code fragt", "hollr › Recto-Export: Einzelne PNGs oder ein PDF?", "jetzt", acts)
    n2 = notif("Freigabe nötig", "omp möchte in tendr <span style=\"font-family: var(--font-mono); font-size: 12.5px\">pnpm prisma migrate deploy</span> ausführen.", "5 Min")
    n3 = ('<div style="margin: -18px 26px 0; height: 24px; border-radius: 0 0 18px 18px; background: rgb(30 32 42 / 50%)"></div>')
    bottom = ('<div style="position: absolute; left: 0; bottom: 34px; width: 390px; display: flex; justify-content: space-between; padding: 0 44px; box-sizing: border-box; color: white">'
              + "".join(f'<span style="width: 50px; height: 50px; border-radius: 50%; background: rgb(255 255 255 / 14%); display: inline-flex; align-items: center; justify-content: center">{ic(i, 22)}</span>' for i in ("flashlight", "camera"))
              + '</div><span style="position: absolute; left: 50%; bottom: 8px; width: 134px; height: 5px; margin-left: -67px; border-radius: 3px; background: white"></span>')
    stack = f'<div style="display: grid; gap: 10px; margin-top: 28px; padding: 0 12px">{n1}{n2}{n3}</div>'
    return frame("Sperrbildschirm", sb + clock + f'<div style="margin-top: 26px">{la}</div>' + stack + bottom, bg=WALL)


def island():
    expanded = ('<div aria-label="Dynamic Island · groß" style="position: absolute; left: 10px; top: 11px; width: 370px; box-sizing: border-box; padding: 18px 20px 18px; border-radius: 44px; background: #000; color: white; display: grid; gap: 12px; box-shadow: 0 20px 40px rgb(0 0 0 / 45%)">'
                f'<div style="display: flex; align-items: center; gap: 12px">{app_icon(44)}<span style="flex: 1; display: grid"><b style="font-size: 17px; font-weight: 600">omp · Dashboard-Limits</b>'
                '<span style="font-size: 13px; color: rgb(255 255 255 / 60%)">hollr · workr · claude-opus-4-5</span></span>'
                f'<span style="{MONO}; font-size: 17px; font-weight: 600; color: var(--color-status-working)">6:12</span></div>'
                f'<div style="display: flex; align-items: center; gap: 8px; font-size: 14px"><span style="color: var(--color-status-working)">{ic("sparkles", 15)}</span><span style="flex: 1">bearbeitet LimitCard.test.tsx</span><span style="color: rgb(255 255 255 / 55%)">Schritt 14</span></div>'
                f'{activity_bar(260)}'
                '<div style="display: flex; gap: 10px">'
                f'<span style="flex: 1; height: 40px; border-radius: 20px; background: rgb(255 255 255 / 14%); display: inline-flex; align-items: center; justify-content: center; gap: 6px; font-size: 14px; font-weight: 600">{ic("stop", 13)}Stoppen</span>'
                f'<span style="flex: 1; height: 40px; border-radius: 20px; background: var(--color-live); color: #04120b; display: inline-flex; align-items: center; justify-content: center; gap: 6px; font-size: 14px; font-weight: 600">{ic("mic", 15, stroke=2)}Live</span>'
                f'<span style="flex: 1; height: 40px; border-radius: 20px; background: var(--color-brand); color: var(--color-on-brand); display: inline-flex; align-items: center; justify-content: center; gap: 6px; font-size: 14px; font-weight: 600">Öffnen</span></div></div>')
    compact = ('<div aria-label="Dynamic Island · kompakt" style="display: grid; justify-items: center; gap: 10px; color: white">'
               '<span style="font-size: 12px; color: rgb(255 255 255 / 55%); font-weight: 500">kompakt, während du andere Apps nutzt</span>'
               '<span style="display: flex; align-items: center; justify-content: space-between; width: 250px; height: 37px; padding: 0 14px 0 8px; box-sizing: border-box; border-radius: 20px; background: #000">'
               '<span style="width: 22px; height: 22px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--color-status-working) 50%, white), var(--color-status-working)); box-shadow: 0 0 12px var(--color-status-working)"></span>'
               f'<span style="{MONO}; font-size: 14px; font-weight: 600; color: var(--color-status-working)">6:12</span></span>'
               '<span style="display: flex; align-items: center; justify-content: space-between; width: 250px; height: 37px; padding: 0 12px 0 8px; box-sizing: border-box; border-radius: 20px; background: #000">'
               '<span style="width: 22px; height: 22px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--color-status-waiting) 50%, white), var(--color-status-waiting)); box-shadow: 0 0 12px var(--color-status-waiting)"></span>'
               '<span style="font-size: 13px; font-weight: 600; color: var(--color-status-waiting)">2 warten</span></span></div>')
    apps = [("Mail", "--color-hue-blue"), ("Kalender", "--color-hue-orange"), ("Fotos", "--color-hue-pink"), ("Kamera", "--color-ink-dim"),
            ("Slack", "--color-hue-purple"), ("GitHub", "--color-ink-muted"), ("JIRA", "--color-hue-blue"), ("Notizen", "--color-hue-yellow"),
            ("Karten", "--color-hue-green"), ("Musik", "--color-danger"), ("Wetter", "--color-hue-cyan"), ("Safari", "--color-hue-blue")]
    grid = "".join(
        f'<span style="display: grid; justify-items: center; gap: 6px; font-size: 12px; color: white"><span style="width: 62px; height: 62px; border-radius: 16px; background: linear-gradient(160deg, color-mix(in srgb, var({h}) 85%, white), var({h}))"></span>{n}</span>'
        for n, h in apps)
    dock = ('<div style="position: absolute; left: 12px; bottom: 26px; width: 366px; height: 92px; border-radius: 32px; background: rgb(255 255 255 / 12%); display: flex; align-items: center; justify-content: space-around; padding: 0 14px; box-sizing: border-box">'
            + f'<span style="position: relative; display: inline-flex">{app_icon(62)}<span style="position: absolute; right: -6px; top: -6px; min-width: 22px; height: 22px; border-radius: 11px; background: var(--color-danger); color: white; font-size: 13px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center">2</span></span>'
            + "".join(f'<span style="width: 62px; height: 62px; border-radius: 16px; background: linear-gradient(160deg, color-mix(in srgb, var({h}) 85%, white), var({h}))"></span>' for h in ("--color-success", "--color-hue-blue", "--color-hue-orange"))
            + '</div>')
    sb = ('<div style="display: flex; align-items: center; justify-content: space-between; height: 54px; padding: 14px 32px 0; box-sizing: border-box; font-size: 16px; font-weight: 600; color: white; flex: none">'
          '<span>9:41</span><span></span><span style="display: inline-flex; gap: 6px; align-items: center"><span style="font-size: 12px">●●●</span><span style="width: 25px; height: 12px; border-radius: 3px; box-shadow: inset 0 0 0 1.5px currentColor"></span></span></div>')
    body = (sb + f'<div style="height: 168px; flex: none"></div>{compact}'
            f'<div style="display: grid; grid-template-columns: repeat(4, 62px); justify-content: space-between; row-gap: 22px; padding: 30px 28px 0; filter: blur(0.3px); opacity: 0.9">{grid}</div>'
            + dock + expanded + '<span style="position: absolute; left: 50%; bottom: 8px; width: 134px; height: 5px; margin-left: -67px; border-radius: 3px; background: white"></span>')
    return frame("Dynamic Island · Agent arbeitet", body, bg=WALL)



# ------------------------------------------------------------------ Server

def meter(label, val, pct, tone="--color-brand"):
    return (f'<div style="flex: 1; display: grid; gap: 6px; padding: 12px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
            f'<span style="font-size: 11px; font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; color: var(--color-ink-dim)">{label}</span>'
            f'<b style="font-size: var(--text-title); font-weight: 650">{val}</b>'
            f'<span style="display: block; height: 4px; border-radius: 2px; background: var(--color-wash)"><span style="display: block; width: {pct}px; height: 4px; border-radius: 2px; background: var({tone})"></span></span></div>')


def tool_row(agent, name, ver, state, first=False):
    sep = "" if first else "; box-shadow: inset 0 1px 0 var(--color-border)"
    right = {"update": btn("Update", "primary", None, True), "ok": f'<span style="color: var(--color-success); font-size: var(--text-body-sm)">aktuell ✓</span>',
             "run": f'<span style="display: grid; gap: 5px; width: 92px"><span style="font-size: 11px; color: var(--color-status-working); text-align: right">installiert … 64 %</span>'
                    f'<span style="display: block; height: 4px; border-radius: 2px; background: var(--color-wash)"><span style="display: block; width: 59px; height: 4px; border-radius: 2px; background: var(--color-status-working)"></span></span></span>'}[state]
    return (f'<div style="display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 6px 14px; box-sizing: border-box{sep}">{badge(agent, 28)}'
            f'<span style="flex: 1; display: grid"><span style="font-size: var(--text-body); font-weight: 500">{name}</span><span style="{MONO}; font-size: 11.5px; color: var(--color-ink-muted)">{ver}</span></span>{right}</div>')


def server():
    head = navbar(back("Mehr"), "", round_btn("more", 34))
    title = (f'<div style="padding: 0 16px; display: flex; align-items: center; gap: 14px; flex: none">'
             f'<span style="position: relative; width: 52px; height: 52px; border-radius: 50%; background: var(--color-field); display: inline-flex; align-items: center; justify-content: center; font-weight: 700; font-size: 17px">wk'
             f'<span style="position: absolute; right: 0; bottom: 0; width: 13px; height: 13px; border-radius: 50%; background: var(--color-live); box-shadow: 0 0 0 3px var(--color-surface)"></span></span>'
             f'<span style="display: grid; gap: 2px"><h1 style="margin: 0; font-size: var(--text-display); line-height: var(--leading-display); letter-spacing: var(--tracking-display); font-weight: 700">workr</h1>'
             f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">Ubuntu 24.04 · herdr 0.9.2 · Hollr 0.63.1</span></span></div>')
    body = (f'<div style="display: flex; gap: 8px">{meter("CPU", "38 %", 30, "--color-status-working")}{meter("RAM", "21 GB", 44)}{meter("Disk", "71 %", 58, "--color-status-waiting")}</div>'
            + '<div>' + caption("Werkzeuge", f'<span style="color: var(--color-brand); font-size: 12px">Alle aktualisieren</span>')
            + f'<div style="{CARD}; overflow: hidden">'
            + tool_row("omp", "omp", "0.42.1 → 0.43.0", "run", True)
            + tool_row("claude", "Claude Code", "2.0.34 → 2.1.0", "update")
            + tool_row("codex", "Codex", "0.63.0", "ok")
            + tool_row("shell", "herdr", "0.9.2", "ok")
            + '</div></div>'
            + '<div>' + caption("Hintergrund")
            + f'<div style="{CARD}; padding: 12px 14px; display: flex; align-items: center; gap: 12px">'
              f'<span style="color: var(--color-status-working)">{ic("refresh", 18)}</span><span style="flex: 1; display: grid"><span style="font-size: var(--text-note); font-weight: 600">pnpm install · tendr</span>'
              f'<span style="{MONO}; font-size: 11.5px; color: var(--color-ink-muted)">resolved 1 284 · 0:38</span></span>{btn("Log", "secondary", None, True)}</div></div>'
            + '<div>' + caption("Verbindung")
            + f'<div style="{CARD}; padding: 12px 14px; display: grid; gap: 6px; font-size: var(--text-body-sm)">'
              f'<span style="display: flex; justify-content: space-between"><span style="color: var(--color-ink-muted)">Adresse</span><span style="{MONO}; font-size: 12px">workr.tail3f2.ts.net</span></span>'
              f'<span style="display: flex; justify-content: space-between"><span style="color: var(--color-ink-muted)">Latenz</span><span>24 ms</span></span></div></div>')
    return frame("Server · workr", f'{statusbar()}{head}{title}\n<div style="flex: 1; min-height: 0; overflow: hidden; padding: 16px 16px 100px; display: flex; flex-direction: column; gap: 14px">{body}</div>{tabbar("more")}')


# ------------------------------------------------------------------ write

def keep_ids(path, html):
    """Frame roots keep the node id Recto gave them (matched by artboard title)."""
    import os
    if not os.path.exists(path):
        return html
    old = dict(re.findall(r'data-artboard="([^"]*)"[^>]*?data-node-id="([^"]*)"', open(path).read()))
    def add(m):
        nid = old.get(m.group(1))
        return m.group(0) + (f' data-node-id="{nid}"' if nid else "")
    return re.sub(r'data-artboard="([^"]*)"', add, html)

if __name__ == "__main__":
    p1 = [inbox(), answer_sheet(), permission_sheet(), spaces(), space_detail(), chat(), chat_keyboard(), terminal(), live()]
    p2 = [search(), more(), server(), pair(), lockscreen(), island(), inbox("hollr-next-light", "Inbox · hell"), chat("hollr-next-light", "Chat · hell")]
    from iphone3 import frames3
    p3 = frames3()
    from iphone4 import frames4
    p4 = frames4()
    root = "/Users/martin/projects/hollr/design/pages/"
    for name, frames, title in (("next-iphone.html", p1, "iPhone"), ("next-iphone-2.html", p2, "iPhone 2"), ("next-iphone-3.html", p3, "iPhone 3"), ("next-iphone-4.html", p4, "iPhone 4")):
        html = keep_ids(root + name, page(frames, title))
        open(root + name, "w").write(html)
        print(name, len(html.encode()))
