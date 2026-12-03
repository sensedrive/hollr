"""Hollr Next · macOS menu bar, Sandcastle, multiple windows → pages/next-mac.html"""
import sys
sys.path.insert(0, "/tmp/hollr-next")
from terminal_gen import *  # noqa  (helpers: ibtn, seg, key, chip, hint, tab, pane, phead, lines, composer, spinner, keep_ids, …)

ICONS.update({
    "sliders": "M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6",
    "grip": "M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01",
    "apple": "M16 13.5c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.1-2.8.9-3.5.9-.7 0-1.8-.8-3-.8-1.5 0-3 .9-3.8 2.3-1.6 2.8-.4 7 1.2 9.3.8 1.1 1.7 2.4 2.9 2.3 1.2 0 1.6-.7 3-.7s1.8.7 3 .7c1.3 0 2.1-1.1 2.8-2.3.9-1.3 1.3-2.6 1.3-2.6s-2.5-1-2.5-3.8zM13.8 6.6c.6-.8 1.1-1.9 1-3-.9 0-2.1.6-2.7 1.4-.6.7-1.1 1.8-1 2.9 1 .1 2.1-.5 2.7-1.3z",
    "battery": "M2 7h16v10H2zM22 11v2",
    "wifi": "M5 12.55a11 11 0 0 1 14.08 0M1.42 9a16 16 0 0 1 21.16 0M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01",
    "undock": "M15 3h6v6M10 14 21 3M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5",
    "pr": "M6 3v12M18 15V9a3 3 0 0 0-3-3h-4M14 3l-3 3 3 3M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
})

WALL = ("background: radial-gradient(ellipse at 18% 28%, color-mix(in srgb, var(--color-hue-purple) 55%, #05060d) 0%, transparent 55%), "
        "radial-gradient(ellipse at 82% 76%, color-mix(in srgb, var(--color-hue-blue) 45%, #05060d) 0%, transparent 60%), "
        "radial-gradient(ellipse at 60% 10%, color-mix(in srgb, var(--color-hue-pink) 30%, #05060d) 0%, transparent 45%), "
        "linear-gradient(160deg, #191340, #0a1830 60%, #060c16)")


def root(title, inner, theme="hollr-next"):
    return (f'<main data-artboard="{title}" data-design-system="{theme}" style="position: relative; box-sizing: border-box; width: 1280px; height: 820px; overflow: hidden; '
            f'color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body); {WALL}">\n{inner}</main>\n')


ICON_SRC = "../assets/next/hollr-icon.png"


def hollr_icon(size=26, radius=None):
    r = radius if radius is not None else round(size * 0.24)
    return (f'<img src="{ICON_SRC}" alt="Hollr" width="{size}" height="{size}" style="display: block; flex: none; width: {size}px; height: {size}px; '
            f'border-radius: {r}px; object-fit: cover">')


def hollr_menu_glyph(badge_n=None):
    """monochrome waveform template icon for the macOS menu bar"""
    bars = [(3, 9, 6), (7, 5, 14), (11, 2, 20), (15, 6, 12), (19, 9, 6)]
    svg = ('<svg width="18" height="16" viewBox="0 0 22 24" aria-hidden="true" style="flex: none; fill: currentColor">'
           + "".join(f'<rect x="{x - 1.25}" y="{y}" width="2.5" height="{h}" rx="1.25"/>' for x, y, h in bars) + '</svg>')
    b = (f'<span style="position: absolute; right: -6px; top: -4px; min-width: 13px; height: 13px; padding: 0 3px; box-sizing: border-box; border-radius: 7px; background: var(--color-status-waiting); '
         f'color: #1a1200; font: 700 9px/13px var(--font-body); text-align: center">{badge_n}</span>') if badge_n else ""
    return f'<span style="position: relative; display: inline-flex; align-items: center">{svg}{b}</span>'


def menubar(active_hollr=False):
    left = "".join(f'<span style="font-weight: {700 if i == 0 else 500}">{t}</span>' for i, t in enumerate(["Finder", "Ablage", "Bearbeiten", "Darstellung", "Gehe zu", "Fenster", "Hilfe"]))
    hb = ("background: rgb(255 255 255 / 22%);" if active_hollr else "")
    return ('<div style="position: absolute; left: 0; right: 0; top: 0; height: 28px; display: flex; align-items: center; gap: 18px; padding: 0 14px; box-sizing: border-box; '
            'background: rgb(12 14 26 / 45%); backdrop-filter: blur(20px); color: #f4f5fa; font-size: 13px">'
            f'<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" style="flex: none; fill: currentColor"><path d="{ICONS["apple"]}"/></svg>{left}<span style="flex: 1"></span>'
            f'<span style="display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 22px; border-radius: 5px; {hb}">{hollr_menu_glyph(2)}</span>'
            f'{ic("wifi", 15)}{ic("battery", 18)}{ic("search", 14)}<span style="font-weight: 500">Mi. 3. Dez.  14:12</span></div>')


def dock():
    apps = [("linear-gradient(135deg, #3aa0ff, #1d5fd1)", "F"), ("linear-gradient(135deg, #ff6b6b, #c7254e)", "M"), ("linear-gradient(135deg, #2b2f3a, #12141a)", "&gt;_"),
            (None, None), ("linear-gradient(135deg, #46dc9b, #138a52)", "S"), ("linear-gradient(135deg, #ffb547, #c25e00)", "R")]
    running = '<span style="position: absolute; left: 50%; bottom: -6px; width: 4px; height: 4px; margin-left: -2px; border-radius: 50%; background: rgb(255 255 255 / 80%)"></span>'
    icons = "".join(
        (f'<span style="position: relative; width: 46px; height: 46px; border-radius: 12px; box-shadow: 0 4px 10px rgb(0 0 0 / 35%)">{hollr_icon(46, 12)}{running}</span>' if g is None else
         f'<span style="position: relative; width: 46px; height: 46px; border-radius: 12px; background: {g}; color: white; font: 700 18px/46px var(--font-body); text-align: center; '
         f'box-shadow: 0 4px 10px rgb(0 0 0 / 35%)">{t}</span>') for g, t in apps)
    return ('<div style="position: absolute; left: 50%; bottom: 8px; transform: translateX(-50%); display: flex; gap: 10px; padding: 8px 12px; border-radius: 22px; '
            'background: rgb(255 255 255 / 14%); backdrop-filter: blur(24px); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 18%)">' + icons + '</div>')


# ================================================================ 1 · Menüleiste
def wait_card(agent, space, session, since, body, actions_html):
    return (f'<div style="display: grid; gap: 10px; padding: 12px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card), var(--glow-waiting)">'
            f'<div style="display: flex; align-items: center; gap: 8px">{badge(agent, 22)}<span style="flex: 1; min-width: 0; display: grid; line-height: 1.25">'
            f'<b style="font-size: var(--text-note); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{session}</b>'
            f'<span style="font-size: 11px; color: var(--color-ink-dim)">{space}</span></span>'
            f'<span style="font-size: 11px; color: var(--color-status-waiting); font-weight: 600; white-space: nowrap">{since}</span></div>'
            f'{body}<div style="display: flex; gap: 4px; flex-wrap: wrap">{actions_html}</div></div>')


def run_row(agent, title, meta, tone="working", right=""):
    return (f'<div style="display: flex; align-items: center; gap: 10px; padding: 7px 8px; border-radius: var(--radius-row)">{badge(agent, 22)}'
            f'<span style="flex: 1; min-width: 0; display: grid; line-height: 1.25"><span style="font-size: var(--text-note); font-weight: 550; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</span>'
            f'<span style="font-size: 11px; color: var(--color-ink-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{meta}</span></span>{right}{dot(tone, 7)}</div>')


def segbar(done, work, total, w=64):
    segs = "".join(f'<span style="flex: 1; height: 4px; border-radius: 2px; background: '
                   f'{"var(--color-success)" if i < done else "var(--color-status-working)" if i < done + work else "var(--color-wash)"}"></span>' for i in range(total))
    return f'<span style="display: flex; gap: 2px; width: {w if isinstance(w, str) else str(w) + "px"}; flex: none">{segs}</span>'


def mcap(t, r=""):
    return (f'<div style="display: flex; align-items: center; justify-content: space-between; padding: 0 4px; font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; '
            f'text-transform: uppercase; color: var(--color-ink-dim)"><span>{t}</span><span style="text-transform: none; letter-spacing: 0; font-weight: 500">{r}</span></div>')


opt_btn = lambda n, t: (f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px 0 5px; border-radius: var(--radius-md); background: var(--color-field); '
                        f'box-shadow: inset 0 0 0 1px var(--color-border); font-size: var(--text-body-sm); font-weight: 500">'
                        f'<span style="width: 18px; height: 18px; border-radius: 5px; background: var(--color-wash); font: 600 10.5px/18px var(--font-mono); text-align: center">{n}</span>{t}</span>')
popover = (
    '<div style="position: absolute; right: 196px; top: 34px; width: 392px; display: flex; flex-direction: column; border-radius: var(--radius-dialog); '
    'background: color-mix(in srgb, var(--color-elevated) 94%, transparent); backdrop-filter: blur(30px); box-shadow: var(--shadow-overlay), inset 0 0 0 1px var(--color-border-strong); overflow: hidden">'
    # header
    '<div style="display: flex; align-items: center; gap: 10px; padding: 14px 14px 10px">'
    f'{hollr_icon(28)}<span style="flex: 1; display: grid; line-height: 1.2"><b style="font-size: var(--text-subheading); font-weight: 650">Hollr</b>'
    '<span style="font-size: 11px; color: var(--color-ink-dim)">2 warten · 2 laufen</span></span>'
    + "".join(f'<span style="position: relative; width: 24px; height: 24px; border-radius: 50%; background: var(--color-field); font: 650 10px/24px var(--font-body); text-align: center">{i}'
              f'<span style="position: absolute; right: -1px; bottom: -1px; width: 8px; height: 8px; border-radius: 50%; background: var({TONES[t]}); box-shadow: 0 0 0 2px var(--color-elevated)"></span></span>'
              for i, t in [("wk", "live"), ("mm", "live"), ("b1", "idle")])
    + f'{ibtn("settings")}</div>'
    '<div style="padding: 0 14px 12px"><div style="display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 10px; border-radius: var(--radius-md); background: var(--color-field); '
    f'color: var(--color-ink-dim); font-size: var(--text-note)">{ic("search", 14)}<span style="flex: 1">Suchen, fragen oder Befehl …</span>'
    '<span style="font-size: 11px; padding: 1px 6px; border-radius: 6px; box-shadow: inset 0 0 0 1px var(--color-border-strong)">⌘K</span></div></div>'
    # waiting
    '<div style="display: grid; gap: 8px; padding: 0 10px 12px">'
    + mcap("Wartet auf dich · 2", '<span style="color: var(--color-ink-muted)">Alle in der Inbox</span>')
    + wait_card("omp", "hollr · workr", "Dashboard-Limits", "seit 0:42",
                '<div style="font-size: var(--text-note); line-height: 1.45">Wie soll der Balken aussehen, solange das Limit 0 ist?</div>',
                opt_btn(1, "Grau, „wird aktualisiert“") + opt_btn(2, "Letzter Wert") + opt_btn(3, "Ausblenden"))
    + wait_card("claude", "hollr · workr", "Recto-Export", "seit 3 Min",
                '<div style="display: grid; gap: 4px"><span style="font-size: var(--text-note)"><b style="font-weight: 600; color: var(--color-status-waiting)">Freigabe</b> · Befehl ausführen</span>'
                '<code style="font: 11.5px/1.4 var(--font-mono); padding: 6px 8px; border-radius: var(--radius-sm); background: var(--color-term-bg); color: var(--color-ink-muted)">rm -rf docs/screens &amp;&amp; mkdir -p docs/screens</code></div>',
                btn("Erlauben", "primary", "check", True) + btn("Immer erlauben in hollr", "secondary", None, True) + btn("Ablehnen", "ghost", None, True))
    + '</div>'
    # running
    '<div style="display: grid; gap: 2px; padding: 0 10px 8px">'
    + mcap("Läuft · 2 · Fertig · 1")
    + run_row("codex", "Inbox-Sync", "hollr · workr · 2m 40s")
    + run_row("omp", "TENDR-412 Pairing-Code", "Sandcastle · workr · Runde 3", right=segbar(4, 1, 7) + '<span style="font-size: 11px; color: var(--color-ink-dim); margin-right: 4px">4/7</span>')
    + run_row("claude", "Release-Notes 0.9", "magicfink · mac-mini · Ergebnis bereit", "result",
              '<span style="font-size: 11px; color: var(--color-brand); font-weight: 600; margin-right: 4px">Ansehen</span>')
    + '</div>'
    # footer
    '<div style="display: flex; align-items: center; gap: 10px; padding: 10px 14px 12px; background: var(--color-sidebar); box-shadow: 0 -1px 0 var(--color-border)">'
    '<span style="width: 30px; height: 30px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--color-live) 65%, white), var(--color-live) 70%); '
    f'display: inline-flex; align-items: center; justify-content: center; color: #04120b">{ic("mic", 15, stroke=2)}</span>'
    '<span style="flex: 1; display: grid; line-height: 1.25"><b style="font-size: var(--text-note); font-weight: 600">Live starten</b><span style="font-size: 11px; color: var(--color-ink-dim)">mit hollr sprechen · ⌥Space</span></span>'
    f'{btn("Hollr öffnen", "secondary", None, True)}</div></div>')
caret = ('<span style="position: absolute; right: 314px; top: 29px; width: 14px; height: 14px; transform: rotate(45deg); border-radius: 3px; '
         'background: color-mix(in srgb, var(--color-elevated) 94%, transparent)"></span>')
# faint background window + a system notification to set the scene
bgwin = ('<div style="position: absolute; left: 70px; top: 90px; width: 640px; height: 470px; border-radius: 12px; background: rgb(20 22 32 / 70%); backdrop-filter: blur(10px); '
         'box-shadow: 0 30px 80px rgb(0 0 0 / 45%), inset 0 0 0 1px rgb(255 255 255 / 10%); overflow: hidden">'
         '<div style="display: flex; gap: 7px; padding: 12px">' + "".join(f'<span style="width: 11px; height: 11px; border-radius: 50%; background: {c}"></span>' for c in ("#ff5f57", "#febc2e", "#28c840")) + '</div>'
         '<div style="padding: 10px 28px; display: grid; gap: 12px">' + "".join(f'<span style="height: 10px; width: {w}%; border-radius: 5px; background: rgb(255 255 255 / {o}%)"></span>'
                                                                          for w, o in [(40, 18), (86, 9), (78, 9), (64, 9), (90, 9), (30, 14), (72, 9), (82, 9), (55, 9)]) + '</div></div>')
hint_txt = ('<div style="position: absolute; left: 70px; bottom: 96px; display: grid; gap: 6px; color: rgb(255 255 255 / 80%); max-width: 440px">'
            '<span style="font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; color: rgb(255 255 255 / 55%)">Menüleiste</span>'
            '<span style="font-size: var(--text-title); font-weight: 600; color: white">Antworten, ohne Hollr zu öffnen</span>'
            '<span style="font-size: var(--text-note); line-height: 1.5">Das Wellen-Symbol zählt, was auf dich wartet. Ein Klick zeigt die Fragen mit den Antwort-Knöpfen, was läuft, und startet Live.</span></div>')
f_menu = root("Menüleiste · Hollr", bgwin + hint_txt + menubar(True) + caret + popover + dock())


# ================================================================ 2 · Sandcastle Laufplan
def ticket(id_, title, meta="", state=None, extra="", grip=True):
    glow = {"working": ", var(--glow-working)", "waiting": ", var(--glow-waiting)"}.get(state, "")
    head = ""
    if state == "working":
        head = (f'<div style="display: flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 600; color: var(--color-status-working)">{dot("working", 6, True)}Läuft · Runde 3'
                f'<span style="flex: 1"></span><span style="color: var(--color-ink-dim); font-weight: 500">42 Min</span></div>')
    elif state == "waiting":
        head = (f'<div style="display: flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 600; color: var(--color-status-waiting)">{dot("waiting", 6, True)}Wartet auf dich'
                f'<span style="flex: 1"></span><span style="color: var(--color-ink-dim); font-weight: 500">seit 6 Min</span></div>')
    g = f'<span style="color: var(--color-ink-dim); display: inline-flex">{ic("grip", 12)}</span>' if grip else ""
    return (f'<div style="display: grid; gap: 7px; padding: 11px 12px; border-radius: var(--radius-row); background: var(--color-surface-raised); box-shadow: var(--shadow-card){glow}">{head}'
            f'<div style="display: flex; align-items: center; gap: 6px; font: 600 11px/1 var(--font-mono); color: var(--color-ink-dim)">{g}{id_}'
            f'<span style="font-family: var(--font-body); font-weight: 500">{meta}</span></div>'
            f'<b style="font-size: var(--text-note); font-weight: 600; line-height: 1.35">{title}</b>{extra}</div>')


def prchip(n, tone):
    return pill(f"#{n}", tone)


def col_head(init, name, tone, status, sub):
    return (f'<div style="display: grid; gap: 4px; padding: 12px 12px 10px">'
            f'<div style="display: flex; align-items: center; gap: 8px"><span style="position: relative; width: 24px; height: 24px; border-radius: 50%; background: var(--color-field); font: 650 10px/24px var(--font-body); text-align: center">{init}'
            f'<span style="position: absolute; right: -1px; bottom: -1px; width: 8px; height: 8px; border-radius: 50%; background: var({TONES[tone]}); box-shadow: 0 0 0 2px var(--color-sidebar)"></span></span>'
            f'<b style="flex: 1; font-size: var(--text-subheading); font-weight: 650">{name}</b>{status}{ibtn("sliders", size=26)}</div>'
            f'<span style="font-size: 11px; color: var(--color-ink-dim)">{sub}</span></div>')


def lane(head, body, foot=True):
    f = (f'<div style="display: flex; align-items: center; gap: 6px; padding: 10px 12px; color: var(--color-ink-dim); font-size: var(--text-body-sm)">{ic("pause", 13)}Anhalten</div>' if foot else "")
    return (f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; border-radius: var(--radius-lg); background: var(--color-sidebar)">{head}'
            f'<div style="flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 10px; padding: 0 10px; overflow: hidden">{body}</div>{f}</div>')


def num(n, tone=None):
    st = (f"background: var({TONES[tone]}); color: var(--color-on-brand)" if tone else "background: var(--color-field); color: var(--color-ink-dim)")
    return f'<span style="width: 20px; height: 20px; border-radius: 50%; flex: none; font: 650 11px/20px var(--font-body); text-align: center; {st}">{n}</span>'


def slot(n, inner, tone=None):
    return f'<div style="display: flex; gap: 8px; align-items: flex-start">{num(n, tone)}<div style="flex: 1; min-width: 0; display: grid; gap: 8px">{inner}</div></div>'


run_extra = (f'<div style="display: flex; align-items: center; gap: 8px">{segbar(4, 1, 7, 84)}<span style="font-size: 11px; color: var(--color-ink-muted)">4/7 gemergt</span></div>'
             f'<div style="display: flex; gap: 5px">{pill("#421 baut", "working", True)}{pill("#422 Review", "neutral")}</div>')
ask_extra = (f'<div style="display: flex; align-items: center; gap: 8px">{segbar(2, 0, 5, 100)}<span style="font-size: 11px; color: var(--color-ink-muted)">2/5 gemergt</span></div>'
             '<div style="padding: 8px 10px; border-radius: var(--radius-md); background: var(--color-field); font-size: var(--text-body-sm); line-height: 1.45">'
             f'<span style="color: var(--color-status-waiting); font-weight: 600">#431 fragt:</span> Filter in der URL merken oder pro Gerät speichern?</div>'
             f'<div style="display: flex; gap: 6px">{btn("Antworten", "primary", "message", True)}{btn("Öffnen", "ghost", None, True)}</div>')
group = ('<div style="display: grid; gap: 8px; padding: 8px; border-radius: var(--radius-row); '
         'outline: 1.5px dashed color-mix(in srgb, var(--color-brand) 45%, transparent); outline-offset: -1.5px; background: color-mix(in srgb, var(--color-brand) 5%, transparent)">'
         f'<div style="display: flex; align-items: center; gap: 6px; font-size: 11px; color: var(--color-brand); font-weight: 600">{ic("link", 12)}Zusammen · ein PR<span style="flex: 1"></span>'
         '<span style="color: var(--color-ink-dim); font-weight: 500">Trennen</span></div>'
         + ticket("TENDR-413", "Admin: Pairing-Code zurücksetzen", "3 Kinder", grip=False)
         + ticket("TENDR-414", "Rate-Limit für die Code-Eingabe", "2 Kinder", grip=False) + '</div>')
bereit = ('<div style="width: 214px; flex: none; display: flex; flex-direction: column">'
          '<div style="display: grid; gap: 2px; padding: 12px 4px 10px"><div style="display: flex; align-items: baseline; gap: 6px"><b style="font-size: var(--text-subheading); font-weight: 650">Bereit</b>'
          '<span style="font-size: 12px; color: var(--color-ink-dim)">4</span></div><span style="font-size: 11px; color: var(--color-ink-dim)">gegrillt, noch keiner Maschine zugeteilt</span></div>'
          '<div style="flex: 1; display: grid; align-content: start; gap: 8px">'
          + ticket("TENDR-415", "QR-Code im Kopplungsdialog anzeigen", "4 Kinder")
          + ticket("TENDR-418", "Kopplungscode läuft nach 10 Minuten ab", "2 Kinder")
          + ticket("TENDR-421", "Geräte nach der Kopplung umbenennen", "3 Kinder")
          + ticket("TENDR-423", "Audit-Log für Kopplungen", "5 Kinder") + '</div>'
          '<div style="display: grid; gap: 2px; padding: 8px 4px 0; font-size: var(--text-body-sm); color: var(--color-ink-muted)">'
          f'<span style="display: flex; align-items: center; gap: 6px">{ic("chevron-right", 13)}Zu grillen <span style="color: var(--color-ink-dim)">2</span></span>'
          f'<span style="display: flex; align-items: center; gap: 6px">{ic("chevron-right", 13)}Ohne Story <span style="color: var(--color-ink-dim)">3</span></span></div></div>')
drop = ('<div style="display: grid; justify-items: center; gap: 6px; padding: 34px 14px; border-radius: var(--radius-row); text-align: center; '
        'outline: 1.5px dashed var(--color-border-strong); outline-offset: -1.5px; color: var(--color-ink-dim)">'
        f'{ic("plus", 18)}<b style="font-size: var(--text-note); color: var(--color-ink-muted); font-weight: 600">Story hierher ziehen</b>'
        '<span style="font-size: 11px">build-01 schläft – wacht beim Start auf</span></div>')
lanes = (
    lane(col_head("wk", "workr", "live", pill("läuft", "working", True), "Claude Code · opus-4-5 · 3 parallel"),
         slot(1, ticket("TENDR-412", "Pairing-Code erzeugen und an der Kasse eingeben", "", "working", run_extra), "working")
         + slot(2, group) + slot(3, ticket("TENDR-419", "Klare Fehlermeldung bei abgelaufenem Code", "2 Kinder")))
    + lane(col_head("mm", "mac-mini", "waiting", pill("wartet", "waiting", True), "omp · gpt-5.1-codex · 2 parallel"),
           slot(1, ticket("TENDR-409", "Bestellübersicht nach Status filtern", "", "waiting", ask_extra), "waiting")
           + slot(2, ticket("TENDR-416", "Bestellungen als CSV exportieren", "3 Kinder")))
    + lane(col_head("b1", "build-01", "idle", pill("schläft", "idle"), "Claude Code · sonnet-4-5 · 2 parallel"), drop, foot=False))
plan_main = ('<div style="position: absolute; inset: 0; display: flex; flex-direction: column; padding: 4px 24px 20px; gap: 10px">'
             '<div style="display: flex; align-items: center; gap: 10px">'
             '<h1 style="margin: 0; font-size: var(--text-heading); letter-spacing: var(--tracking-heading); font-weight: 650">Laufplan</h1>'
             '<span style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border-radius: var(--radius-md); background: var(--color-field); font-size: var(--text-note); font-weight: 600">'
             '<span style="width: 3px; height: 13px; border-radius: 2px; background: var(--color-hue-cyan)"></span>tendr' + ic("chevron-down", 12) + '</span>'
             '<span style="flex: 1; font-size: var(--text-body-sm); color: var(--color-ink-dim)">Maschinen bauen gleichzeitig · jede arbeitet ihre Liste von oben nach unten ab · Ziehen ändert Maschine und Reihenfolge</span>'
             '</div>'
             f'<div style="flex: 1; min-height: 0; display: flex; gap: 12px">{bereit}{lanes}</div></div>')
sc_actions = (seg(["Laufplan", "Tickets", "Versionen"], "Laufplan") + '<span style="width: 6px"></span>' + ibtn("refresh", size=32) + ibtn("more", size=32))
sc_crumbs = (f'<span style="color: var(--color-ink-muted); display: inline-flex">{ic("castle", 15)}</span><b style="color: var(--color-ink); font-weight: 600">Sandcastle</b>'
             f'{pill("1 läuft", "working", True)}{pill("1 wartet auf dich", "waiting", True)}')
f_plan = desktop("Sandcastle · Laufplan in Next", plan_main, nav="sandcastle", space="tendr", crumbs=sc_crumbs, actions=sc_actions)


# ================================================================ 3 · Sandcastle Ticket
def board_col(title, n, cards, tone=None):
    t = f'color: var({TONES[tone]})' if tone else ""
    return (f'<div style="width: 250px; flex: none; display: flex; flex-direction: column; border-radius: var(--radius-lg); background: var(--color-sidebar)">'
            f'<div style="display: flex; align-items: baseline; gap: 6px; padding: 12px 12px 10px"><b style="font-size: var(--text-note); font-weight: 650; {t}">{title}</b>'
            f'<span style="font-size: 12px; color: var(--color-ink-dim)">{n}</span></div>'
            f'<div style="display: grid; align-content: start; gap: 8px; padding: 0 10px 10px">{cards}</div></div>')


def bcard(id_, kind, title, meta, sel=False):
    ring = ", 0 0 0 1.5px var(--color-brand)" if sel else ""
    ki = {"bug": ("alert", "--color-danger"), "story": ("bookmark", "--color-hue-cyan")}[kind]
    return (f'<div style="display: grid; gap: 5px; padding: 10px 12px; border-radius: var(--radius-row); background: var(--color-surface-raised); box-shadow: var(--shadow-card){ring}">'
            f'<div style="display: flex; align-items: center; gap: 6px; font: 600 11px/1 var(--font-mono); color: var(--color-ink-dim)">{ic(ki[0], 12, f"var({ki[1]})")}{id_}</div>'
            f'<b style="font-size: var(--text-note); font-weight: 600; line-height: 1.35">{title}</b><span style="font-size: 11px; color: var(--color-ink-dim)">{meta}</span></div>')


board = (
    '<div style="position: absolute; inset: 0; display: flex; flex-direction: column; padding: 4px 24px 20px; gap: 12px">'
    '<div style="display: flex; align-items: center; gap: 10px">'
    '<h1 style="margin: 0; font-size: var(--text-heading); letter-spacing: var(--tracking-heading); font-weight: 650">Tickets</h1>'
    '<span style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border-radius: var(--radius-md); background: var(--color-field); font-size: var(--text-note); font-weight: 600">'
    '<span style="width: 3px; height: 13px; border-radius: 2px; background: var(--color-hue-cyan)"></span>tendr' + ic("chevron-down", 12) + '</span>'
    '<span style="display: flex; align-items: center; gap: 8px; width: 300px; height: 30px; padding: 0 10px; border-radius: var(--radius-md); background: var(--color-field); color: var(--color-ink-dim); font-size: var(--text-body-sm)">'
    f'{ic("filter", 13)}Filtern: l:label @person s:story #nr</span></div>'
    '<div style="flex: 1; min-height: 0; display: flex; gap: 12px">'
    + board_col("Backlog", 4, bcard("TENDR-1149", "bug", "Seitentest der Artikel wackelt unter Last", "Grill-Issue #3813") + bcard("TENDR-1151", "bug", "Allergene im Export fehlen", "noch nicht auf GitHub")
                + bcard("TENDR-1152", "story", "Druckansicht Lieferschein", ""))
    + board_col("Zu grillen", 3, bcard("TENDR-415", "story", "QR-Code im Kopplungsdialog anzeigen", "gegrillt ✓ · 4 Kinder") + bcard("TENDR-424", "story", "Kassen-Sperre bei falschem Code", "gegrillt 2/7"), "waiting")
    + board_col("In Arbeit", 2, bcard("TENDR-412", "story", "Pairing-Code erzeugen und an der Kasse eingeben", "Kinder 4/7 gemergt", True) + bcard("TENDR-409", "story", "Bestellübersicht nach Status filtern", "Kinder 2/5 gemergt"), "working")
    + '</div></div>')


def step_(label, state):
    if state == "done":
        m = f'<span style="width: 18px; height: 18px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--color-success) 20%, transparent); color: var(--color-success)">{ic("check", 11, stroke=2.6)}</span>'
        c = "var(--color-ink-muted)"
    elif state == "now":
        m = f'<span style="width: 18px; height: 18px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; background: var(--color-status-working); box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-status-working) 25%, transparent)"></span>'
        c = "var(--color-ink)"
    else:
        m = '<span style="width: 18px; height: 18px; border-radius: 50%; box-sizing: border-box; box-shadow: inset 0 0 0 1.5px var(--color-ink-dim)"></span>'
        c = "var(--color-ink-dim)"
    return f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: var(--text-body-sm); font-weight: {600 if state == "now" else 500}; color: {c}">{m}{label}</span>'


def gh(n, kind, title, status):
    k = (f'<span style="font: 600 9.5px/1 var(--font-body); letter-spacing: 0.5px; padding: 3px 5px; border-radius: 4px; background: var(--color-wash); color: var(--color-ink-dim)">{kind}</span>' if kind else "")
    return (f'<div style="display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 8px; border-radius: var(--radius-sm)">'
            f'<span style="font: 500 11.5px/1 var(--font-mono); color: var(--color-ink-dim); width: 40px; flex: none">#{n}</span>{k}'
            f'<span style="flex: 1; min-width: 0; font-size: var(--text-body-sm); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</span>{status}</div>')


panel = (
    '<div style="position: absolute; right: 0; top: 0; bottom: 0; width: 440px; display: flex; flex-direction: column; background: var(--color-sidebar); '
    'box-shadow: var(--shadow-overlay); border-radius: var(--radius-dialog) 0 0 0; overflow: hidden">'
    '<div style="display: flex; align-items: center; gap: 8px; padding: 14px 12px 4px 20px">'
    f'{ic("bookmark", 14, "var(--color-hue-cyan)")}<span style="font: 600 12px/1 var(--font-mono); color: var(--color-ink-muted)">TENDR-412</span>'
    '<span style="font-size: 11px; color: var(--color-ink-dim)">Story</span><span style="flex: 1"></span>'
    f'{btn("JIRA", "ghost", "external", True)}{ibtn("x")}</div>'
    '<div style="display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; padding: 4px 20px 14px">'
    '<h2 style="margin: 0; font-size: var(--text-title); line-height: var(--leading-title); font-weight: 650">Pairing-Code erzeugen und an der Kasse eingeben</h2>'
    '<div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">'
    f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border-radius: var(--radius-pill); background: color-mix(in srgb, var(--color-status-working) 14%, transparent); color: var(--color-status-working); font-size: var(--text-body-sm); font-weight: 600">{dot("working", 6)}In Arbeit{ic("chevron-down", 11)}</span>'
    '<span style="display: inline-flex; align-items: center; gap: 6px; font-size: var(--text-body-sm); color: var(--color-ink-muted)"><span style="width: 20px; height: 20px; border-radius: 50%; background: linear-gradient(135deg, var(--color-hue-blue), var(--color-hue-purple)); color: white; font: 700 9px/20px var(--font-body); text-align: center">ML</span>Martin Lul</span>'
    f'<span style="display: inline-flex; align-items: center; gap: 4px; font-size: var(--text-body-sm); color: var(--color-ink-muted)">{ic("zap", 12, "var(--color-hue-yellow)")}Kopplung</span>'
    + pill("kasse", "neutral") + '</div>'
    # progress card
    '<div style="display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; padding: 14px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card), var(--glow-working)">'
    '<div style="display: flex; align-items: center; justify-content: space-between">'
    + step_("Grillen", "done") + step_("Einplanen", "done") + step_("Bauen", "now") + step_("Fertig", "todo") + '</div>'
    '<div style="display: flex; align-items: baseline; justify-content: space-between"><b style="font-size: var(--text-note); font-weight: 600">Läuft auf workr · Spur 1 · Runde 3</b>'
    '<span style="font-size: 11px; color: var(--color-ink-muted)">4/7 gemergt</span></div>'
    + segbar(4, 1, 7, "100%")
    + f'<div style="display: flex; gap: 8px; padding: 9px 10px; border-radius: var(--radius-md); background: var(--color-term-bg); font: 11.5px/1.5 var(--font-mono); color: var(--color-ink-muted)">'
    f'<span style="color: var(--color-status-working)">›</span><span><span style="color: var(--color-ink)">Implementer an #421</span> schreibt server/src/pairing.ts</span></div>'
    f'<div style="display: flex; gap: 6px">{btn("Im Laufplan zeigen", "secondary", "arrow-right", True)}{btn("Terminal öffnen", "ghost", "terminal", True)}</div></div>'
    '</div>'
    # github list
    '<div style="padding: 0 12px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px">'
    '<div style="display: flex; justify-content: space-between; padding: 0 8px 6px; font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; color: var(--color-ink-dim)">'
    '<span>Auf GitHub</span><span style="text-transform: none; letter-spacing: 0; font-weight: 500">Kinder 4/7 gemergt · nicht in main</span></div>'
    + gh(3814, "STORY", "Pairing-Code erzeugen und an der Kasse eingeben", pill("offen", "neutral"))
    + gh(421, "", "Code erzeugen und speichern", pill("Implementer · workr", "working", True))
    + gh(422, "", "Code-Eingabe im Kassendialog", pill("Review · workr", "brand"))
    + gh(425, "", "Gerät nach Kopplung umbenennen", pill("wartet auf #421", "neutral"))
    + gh(418, "", "Pairing-Tabelle anlegen (Migration)", pill("✓ gemergt", "success"))
    + gh(417, "", "Geräte-Liste im Admin", pill("✓ gemergt", "success"))
    + f'<div style="display: flex; align-items: center; gap: 6px; padding: 6px 8px; font-size: 11px; color: var(--color-ink-dim)">{ic("check", 12, "var(--color-success)")}JIRA und GitHub stimmen überein · geprüft 10:48 · + 2 weitere gemergt</div></div>'
    # comments
    '<div style="display: grid; gap: 10px; padding: 10px 20px 0">'
    + seg(["Beschreibung", "Kommentare 3"], "Kommentare 3", small=True)
    + '<div style="display: grid; gap: 3px; padding: 10px 12px; border-radius: var(--radius-row); background: var(--color-surface-raised)">'
    '<span style="font-size: 11px; color: var(--color-ink-dim)"><b style="color: var(--color-ink-muted)">Martin Lul</b> · vor 3 Std.</span>'
    '<span style="font-size: var(--text-note)">Bitte den Code 10 Minuten gültig lassen, nicht 5.</span></div></div>'
    '</div>')
f_ticket = desktop("Sandcastle · Ticket in Next", board + '<div style="position: absolute; inset: 0; background: var(--color-scrim)"></div>' + panel,
                   nav="sandcastle", space="tendr",
                   crumbs=sc_crumbs, actions=seg(["Laufplan", "Tickets", "Versionen"], "Tickets") + '<span style="width: 6px"></span>' + ibtn("refresh", size=32) + ibtn("more", size=32))


# ================================================================ 4 · Mehrere Fenster
def winbar(title, right="", theme_bg="var(--color-sidebar)"):
    return (f'<div style="display: flex; align-items: center; gap: 10px; height: 38px; padding: 0 10px 0 14px; flex: none; background: {theme_bg}">'
            '<span style="display: inline-flex; gap: 7px">' + "".join(f'<span style="width: 11px; height: 11px; border-radius: 50%; background: {c}"></span>' for c in ("#ff5f57", "#febc2e", "#28c840")) + '</span>'
            f'<span style="flex: 1; display: flex; align-items: center; justify-content: center; gap: 7px; font-size: var(--text-body-sm); font-weight: 600; color: var(--color-ink-muted); min-width: 0; white-space: nowrap">{title}</span>{right}</div>')


def mini_side(sel):
    rows = []
    for name, hue, sess in [("hollr", "--color-hue-purple", [("omp", "Dashboard-Limits", "working"), ("claude", "Recto-Export", "waiting"), ("codex", "Inbox-Sync", "working")]),
                            ("tendr", "--color-hue-cyan", []), ("magicfink", "--color-hue-pink", [])]:
        rows.append(f'<div style="display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 8px; font-size: var(--text-body-sm); font-weight: 600">'
                    f'<span style="width: 3px; height: 12px; border-radius: 2px; background: var({hue})"></span>{name}</div>')
        for a, t, tone in sess:
            s = "background: var(--color-accent);" if t == sel else ""
            torn = (f'<span title="eigenes Fenster" style="color: var(--color-brand); display: inline-flex">{ic("undock", 11)}</span>' if t == "Inbox-Sync" else "")
            rows.append(f'<div style="display: flex; align-items: center; gap: 7px; height: 26px; padding: 0 8px 0 16px; border-radius: var(--radius-sm); font-size: 11.5px; color: var(--color-ink-muted); {s}">'
                        f'{badge(a, 16)}<span style="flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{t}</span>{torn}{dot(tone, 5)}</div>')
    return ('<div style="width: 176px; flex: none; display: flex; flex-direction: column; gap: 10px; padding: 8px; box-sizing: border-box; background: var(--color-sidebar)">'
            + _nav_mini() + '<div style="display: grid; gap: 1px">' + "".join(rows) + '</div></div>')


def _nav_mini():
    return ('<div style="display: grid; gap: 1px">' + "".join(
        f'<div style="display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 8px; border-radius: var(--radius-sm); font-size: var(--text-body-sm); color: var(--color-ink-muted)">'
        f'{ic(i, 14)}<span style="flex: 1">{l}</span>{r}</div>' for i, l, r in [("inbox", "Inbox", pill("2", "waiting")), ("grid", "Übersicht", ""), ("layers", "Spaces", "")]) + '</div>')


chat_col = (
    '<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; background: var(--color-surface)">'
    '<div style="display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 16px; font-size: var(--text-body-sm); color: var(--color-ink-muted)">'
    f'{badge("omp", 20)}<b style="color: var(--color-ink); font-weight: 600">Dashboard-Limits</b>{pill("arbeitet", "working", True)}<span style="flex: 1"></span>'
    + seg(["Chat", "Terminal"], "Chat", small=True) + '</div>'
    '<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; flex-direction: column; justify-content: flex-end; gap: 14px; padding: 0 22px 14px">'
    '<div style="align-self: flex-end; max-width: 300px; padding: 9px 12px; border-radius: 16px 16px 4px 16px; background: var(--color-accent); font-size: var(--text-note)">Lies die Usage-API der Anbieter: was bekommen wir pro Modell?</div>'
    '<p style="margin: 0; font-size: var(--text-body); line-height: 1.6">Anthropic liefert used/limit je 5 h und Woche, OpenAI den Rest in Prozent. Beide geben <code style="font: 12.5px var(--font-mono); padding: 1px 5px; border-radius: 5px; background: var(--color-field)">resetAt</code> mit.</p>'
    '<div style="display: flex; align-items: center; gap: 10px; font-size: 11px; color: var(--color-ink-dim)"><span style="flex: 1; height: 1px; background: var(--color-border)"></span>14:02<span style="flex: 1; height: 1px; background: var(--color-border)"></span></div>'
    '<div style="align-self: flex-end; max-width: 300px; padding: 9px 12px; border-radius: 16px 16px 4px 16px; background: var(--color-accent); font-size: var(--text-note)">'
    'Zeig auf dem Dashboard die Limits pro Modell: verbraucht, Rest, Reset-Zeit.</div>'
    f'<div style="display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 12px; border-radius: var(--radius-row); background: var(--color-surface-raised); box-shadow: var(--shadow-card); font-size: var(--text-body-sm); color: var(--color-ink-muted)">'
    f'{ic("layers", 14)}<span style="flex: 1">9 Schritte · 3 Dateien · check grün</span>{ic("check", 13, "var(--color-success)")}{ic("chevron-down", 13)}</div>'
    '<p style="margin: 0; font-size: var(--text-body); line-height: 1.6">Die Limits kommen pro Anbieter; ich normalisiere sie auf <code style="font: 12.5px var(--font-mono); padding: 1px 5px; border-radius: 5px; background: var(--color-field)">used / limit / resetAt</code> und zeichne pro Modell einen Balken.</p>'
    '<div style="padding: 10px 12px; border-radius: var(--radius-md); background: var(--color-term-bg); font: 12px/1.6 var(--font-mono); white-space: pre; overflow: hidden; box-shadow: inset 0 0 0 1px var(--color-border)">'
    + ansi("‹m|const› pct = ‹b|clamp›(used / limit, ‹o|0›, ‹o|1›);") + "<br>" + ansi("‹m|const› label = limit === ‹o|0›") + "<br>" + ansi("  ? ‹s|\"wird aktualisiert\"› : ‹b|formatReset›(resetAt);") + '</div>'
    '<p style="margin: 0; font-size: var(--text-body); line-height: 1.6">Den Reset-Fall fange ich jetzt ab – der Balken springt sonst kurz auf 100 %.</p></div>'
    '<div style="padding: 0 16px 14px"><div style="display: flex; align-items: center; gap: 8px; height: 46px; padding: 0 8px 0 14px; border-radius: var(--radius-composer); background: var(--color-elevated); box-shadow: var(--shadow-float), inset 0 0 0 1px var(--color-border)">'
    f'<span style="flex: 1; color: var(--color-ink-dim); font-size: var(--text-note)">Nachricht an omp …</span>{pill("claude-opus-4-5", "neutral")}'
    f'<span style="width: 30px; height: 30px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; background: var(--color-brand); color: var(--color-on-brand)">{ic("send", 15, stroke=2.2)}</span></div></div></div>')
win_l = ('<div data-design-system="hollr-next-light" style="position: absolute; left: 40px; top: 64px; width: 640px; height: 650px; display: flex; flex-direction: column; border-radius: 12px; overflow: hidden; '
         'background: var(--color-surface); color: var(--color-ink); box-shadow: 0 30px 80px rgb(0 0 0 / 45%), 0 0 0 1px rgb(0 0 0 / 25%)">'
         + winbar(f'{hollr_icon(16, 4)} Hollr — hollr', ibtn("panel-right"))
         + f'<div style="flex: 1; min-height: 0; display: flex">{mini_side("Dashboard-Limits")}{chat_col}</div></div>')
term_win_body = (
    '<div style="flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 10px; padding: 0 12px 12px">'
    + pane(phead("codex", "Codex", "gpt-5.1-codex", ("arbeitet", "working"), ibtn("map")), lines(CODEX_SPLIT), font=11.5, lh=17, glow="var(--glow-working)")
    + composer("Nachricht an Codex …", keys=["Esc", "⌃C", "↑", "↓"]) + '</div>')
win_r = ('<div data-design-system="hollr-next" style="position: absolute; left: 700px; top: 108px; width: 540px; height: 620px; display: flex; flex-direction: column; border-radius: 12px; overflow: hidden; '
         'background: var(--color-surface); color: var(--color-ink); box-shadow: 0 30px 80px rgb(0 0 0 / 55%), 0 0 0 1px rgb(255 255 255 / 12%)">'
         + winbar(f'{badge("codex", 18)} Inbox-Sync <span style="color: var(--color-ink-dim); font-weight: 500">· hollr · Terminal</span>',
                  btn("Andocken", "ghost", "panel-right", True), "var(--color-surface)")
         + term_win_body + '</div>')
note = ('<div style="position: absolute; left: 700px; top: 52px; display: flex; align-items: center; gap: 8px; color: rgb(255 255 255 / 85%); font-size: var(--text-body-sm)">'
        f'{ic("undock", 14)}<span><b style="color: white">Tab herausziehen</b> öffnet die Sitzung im eigenen Fenster · jedes Fenster hat sein Theme</span></div>')
f_windows = root("Hollr · Mehrere Fenster", menubar() + note + win_l + win_r + dock())

OUT = "/Users/martin/projects/hollr/design/pages/next-mac.html"
html = keep_ids(page([f_menu, f_plan, f_ticket, f_windows], "Mac, Sandcastle, Fenster"), OUT)
open(OUT, "w").write(html)
print(len(html.encode()), "bytes")
