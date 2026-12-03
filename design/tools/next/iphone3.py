"""Hollr Next – iPhone page 3: onboarding, pairing step 2, notifications, widgets, share extension, Sandcastle, Apple Watch."""
from iphone_gen import *

ICONS.update({
    "image": "M3 3h18v18H3zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 15l-5-5L5 21",
    "share": "M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13",
    "grip": "M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01",
    "git-pr": "M6 3v12M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 15V9a3 3 0 0 0-3-3h-4M13 3l-2 3 2 3",
})


def toggle(on=True):
    bg = "var(--color-brand)" if on else "var(--color-field)"
    x = 22 if on else 2
    return (f'<span style="position: relative; width: 51px; height: 31px; border-radius: 16px; background: {bg}; flex: none; box-shadow: inset 0 0 0 1px var(--color-border)">'
            f'<span style="position: absolute; left: {x}px; top: 2px; width: 27px; height: 27px; border-radius: 50%; background: white; box-shadow: 0 2px 4px rgb(0 0 0 / 25%)"></span></span>')


def dots(n, sel):
    return ('<div style="display: flex; justify-content: center; gap: 7px; flex: none">'
            + "".join(f'<span style="width: {20 if i == sel else 7}px; height: 7px; border-radius: 4px; background: {"var(--color-brand)" if i == sel else "var(--color-border-strong)"}"></span>' for i in range(n))
            + '</div>')


# ------------------------------------------------------------------ Willkommen

def mini_card(agent, where, tone, label, text, extra="", style=""):
    glow = ", var(--glow-waiting)" if label == "fragt" else ""
    return (f'<div style="position: absolute; {style}; width: 286px; box-sizing: border-box; padding: 12px 14px; border-radius: var(--radius-lg); background: var(--color-surface-raised); '
            f'box-shadow: var(--shadow-float){glow}; display: grid; gap: 8px">'
            f'<div style="display: flex; align-items: center; gap: 8px">{badge(agent, 20)}<span style="flex: 1; font-size: var(--text-body-sm); color: var(--color-ink-muted)">{where}</span>{pill(label, tone, True)}</div>'
            f'<span style="font-size: var(--text-note); font-weight: 500; line-height: 1.4">{text}</span>{extra}</div>')


def welcome():
    illu = ('<div aria-label="Illustration" style="position: relative; height: 380px; flex: none; margin-top: 8px">'
            f'<span style="position: absolute; left: 45px; top: 30px; width: 300px; height: 300px; border-radius: 50%; background: radial-gradient(circle, {wash("--color-brand", 22)}, transparent 68%)"></span>'
            + mini_card("codex", "hollr · Inbox-Sync", "result", "fertig", '4 Dateien · <span style="color: var(--color-success)">Tests grün ✓</span>', "",
                        "left: 66px; top: 22px; transform: rotate(4deg); opacity: 0.7")
            + mini_card("omp", "tendr · TENDR-412", "waiting", "Freigabe", f'<span style="{MONO}; font-size: 12px">pnpm prisma migrate deploy</span>',
                        f'<div style="display: flex; gap: 6px">{btn("Ablehnen", "secondary", None, True)}{btn("Erlauben", "primary", None, True)}</div>',
                        "left: 38px; top: 112px; transform: rotate(-3deg)")
            + mini_card("claude", "hollr · Recto-Export", "waiting", "fragt", "Einzelne PNGs oder ein PDF?",
                        f'<div style="display: flex; gap: 6px">{chip("PNGs", True)}{chip("PDF")}</div>',
                        "left: 52px; top: 224px")
            + '<span style="position: absolute; left: 290px; top: 300px; width: 64px; height: 64px; border-radius: 50%; '
              'background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--color-live) 65%, white), var(--color-live) 70%); box-shadow: var(--glow-live), var(--shadow-float); '
              f'display: inline-flex; align-items: center; justify-content: center; color: #04120b">{ic("mic", 26, stroke=2)}</span>'
            + '</div>')
    text = ('<div style="padding: 0 28px; display: grid; gap: 12px; flex: none">'
            '<h1 style="margin: 0; font-size: var(--text-display); line-height: var(--leading-display); letter-spacing: var(--tracking-display); font-weight: 700">Deine Agents arbeiten.<br>Du entscheidest.</h1>'
            '<p style="margin: 0; font-size: var(--text-subheading); line-height: 1.5; color: var(--color-ink-muted)">Fragen, Freigaben und Ergebnisse von all deinen Servern landen in einer Inbox. Antworten geht mit einem Tipp – oder per Stimme.</p></div>')
    foot = (f'<div style="position: absolute; left: 0; bottom: 40px; width: 390px; box-sizing: border-box; padding: 0 20px; display: grid; gap: 14px">{dots(3, 0)}'
            f'<div style="display: flex">{full_btn("Server koppeln", "primary", "scan", 52)}</div>'
            '<span style="justify-self: center; font-size: var(--text-note); color: var(--color-brand); font-weight: 500">Erst umsehen (Demo-Server)</span></div>')
    return frame("Willkommen", statusbar() + illu + text + foot + HOME)


# ------------------------------------------------------------------ Koppeln Schritt 2

def numpad():
    keys = [("1", ""), ("2", "ABC"), ("3", "DEF"), ("4", "GHI"), ("5", "JKL"), ("6", "MNO"), ("7", "PQRS"), ("8", "TUV"), ("9", "WXYZ"), ("", ""), ("0", ""), ("del", "")]
    cells = []
    for k, sub in keys:
        if k == "":
            cells.append('<span></span>')
        elif k == "del":
            cells.append(f'<span style="display: inline-flex; align-items: center; justify-content: center; height: 46px; color: var(--color-ink)">{ic("delete", 24)}</span>')
        else:
            cells.append(f'<span style="display: grid; justify-items: center; align-content: center; height: 46px; border-radius: 7px; background: var(--color-elevated); box-shadow: 0 1px 0 rgb(0 0 0 / 35%); line-height: 1.05">'
                         f'<span style="font-size: 24px">{k}</span><span style="font-size: 9px; font-weight: 600; letter-spacing: 1.5px; color: var(--color-ink-muted); min-height: 9px">{sub}</span></span>')
    return (f'<div aria-label="Ziffernblock" style="position: absolute; left: 0; bottom: 0; width: 390px; box-sizing: border-box; padding: 8px 6px 40px; background: var(--color-sidebar); box-shadow: 0 -1px 0 var(--color-border); '
            f'display: grid; grid-template-columns: repeat(3, 1fr); gap: 7px">{"".join(cells)}{HOME}</div>')


def pair_code():
    head = navbar(back("QR"), '<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted); font-weight: 500">Schritt 2 von 3</span>', "")
    digits = "48291"
    boxes = []
    for i in range(6):
        d = digits[i] if i < len(digits) else ""
        cur = i == len(digits)
        ring = "box-shadow: inset 0 0 0 2px var(--color-brand), 0 0 0 4px var(--color-accent)" if cur else "box-shadow: inset 0 0 0 1px var(--color-border)"
        inner = d or ('<span style="width: 2px; height: 26px; background: var(--color-brand)"></span>' if cur else "")
        boxes.append(f'<span style="width: 46px; height: 58px; border-radius: var(--radius-row); background: var(--color-field); {ring}; display: inline-flex; align-items: center; justify-content: center; {MONO}; font-size: 26px; font-weight: 600">{inner}</span>')
        if i == 2:
            boxes.append('<span style="width: 10px; height: 2px; background: var(--color-ink-dim); align-self: center"></span>')
    body = ('<div style="padding: 8px 24px 0; display: grid; gap: 10px; flex: none">'
            '<h1 style="margin: 0; font-size: var(--text-heading); line-height: var(--leading-heading); font-weight: 700">Code eingeben</h1>'
            f'<p style="margin: 0; font-size: var(--text-body); line-height: 1.5; color: var(--color-ink-muted)">Auf dem Server zeigt <span style="{MONO}; font-size: 13px; color: var(--color-ink)">hollr pair</span> einen 6-stelligen Code. Er gilt 5 Minuten.</p></div>'
            f'<div style="display: flex; justify-content: center; gap: 8px; margin-top: 26px; flex: none">{"".join(boxes)}</div>'
            f'<div style="display: flex; justify-content: center; align-items: center; gap: 6px; margin-top: 12px; font-size: var(--text-body-sm); color: var(--color-ink-dim); flex: none">{ic("clock", 13)}noch 4:12</div>'
            f'<div style="margin: 24px 16px 0; padding: 12px 14px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card); display: flex; align-items: center; gap: 12px; flex: none">'
            f'<span style="width: 40px; height: 40px; border-radius: 12px; background: {wash("--color-success", 16)}; color: var(--color-success); display: inline-flex; align-items: center; justify-content: center; flex: none">{ic("server", 20)}</span>'
            f'<span style="flex: 1; display: grid"><b style="font-size: var(--text-body); font-weight: 600">workr</b><span style="{MONO}; font-size: 11.5px; color: var(--color-ink-muted)">workr.tail3f2.ts.net</span></span>{pill("erreichbar", "success", True)}</div>'
            f'<div style="display: flex; margin: 16px 16px 0; opacity: 0.45">{full_btn("Koppeln", "primary", "link", 50)}</div>')
    return frame("Server koppeln · Schritt 2", statusbar() + head + body + numpad())


# ------------------------------------------------------------------ Benachrichtigungen

def notifications():
    def bubble(title, body, style):
        return (f'<div style="position: absolute; {style}; width: 300px; box-sizing: border-box; padding: 10px 12px; border-radius: 18px; background: var(--color-elevated); box-shadow: var(--shadow-float); display: flex; gap: 10px">'
                f'{app_icon(32)}<span style="flex: 1; display: grid; gap: 1px"><span style="display: flex; justify-content: space-between"><b style="font-size: var(--text-note); font-weight: 600">{title}</b>'
                f'<span style="font-size: 11px; color: var(--color-ink-dim)">jetzt</span></span><span style="font-size: var(--text-body-sm); color: var(--color-ink-muted); line-height: 1.35">{body}</span></span></div>')
    illu = ('<div aria-label="Illustration" style="position: relative; height: 236px; flex: none">'
            f'<span style="position: absolute; left: 95px; top: 18px; width: 200px; height: 200px; border-radius: 50%; background: radial-gradient(circle, {wash("--color-status-waiting", 20)}, transparent 68%)"></span>'
            f'<span style="position: absolute; left: 167px; top: 20px; width: 56px; height: 56px; border-radius: 18px; background: {wash("--color-status-waiting", 18)}; color: var(--color-status-waiting); display: inline-flex; align-items: center; justify-content: center; box-shadow: var(--glow-waiting)">{ic("bell", 28)}</span>'
            + bubble("Claude Code fragt", "hollr › Recto-Export: PNGs oder PDF?", "left: 45px; top: 96px")
            + bubble("Freigabe nötig", "omp in tendr: prisma migrate deploy", "left: 45px; top: 166px; transform: scale(0.96); opacity: 0.8")
            + '</div>')

    def reason(icon, tone, title, sub, on=True, first=False):
        sep = "" if first else "; box-shadow: inset 0 1px 0 var(--color-border)"
        return (f'<div style="display: flex; align-items: center; gap: 12px; padding: 11px 14px{sep}">'
                f'<span style="width: 32px; height: 32px; border-radius: 10px; background: {wash(TONES[tone], 16)}; color: var({TONES[tone]}); display: inline-flex; align-items: center; justify-content: center; flex: none">{ic(icon, 17)}</span>'
                f'<span style="flex: 1; display: grid"><b style="font-size: var(--text-body); font-weight: 600">{title}</b><span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">{sub}</span></span>{toggle(on)}</div>')
    text = ('<div style="padding: 0 24px; display: grid; gap: 8px; flex: none">'
            '<h1 style="margin: 0; font-size: var(--text-heading); line-height: var(--leading-heading); font-weight: 700">Nur, wenn dich jemand braucht</h1>'
            '<p style="margin: 0; font-size: var(--text-body); line-height: 1.5; color: var(--color-ink-muted)">Agents warten sonst, bis du zufällig reinschaust. Hollr meldet sich nur bei dem, was du hier einschaltest.</p></div>')
    rows = (f'<div style="margin: 18px 16px 0; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card); overflow: hidden; flex: none">'
            + reason("help", "waiting", "Fragen", "sofort, mit Antwort-Knöpfen", True, True)
            + reason("shield", "waiting", "Freigaben", "Befehle, Dateien, Netzwerk")
            + reason("check-circle", "result", "Ergebnisse", "gesammelt, höchstens alle 15 Min", True)
            + reason("sparkles", "working", "Live-Aktivität", "laufender Agent im Sperrbildschirm", True)
            + '</div>')
    foot = (f'<div style="position: absolute; left: 0; bottom: 40px; width: 390px; box-sizing: border-box; padding: 0 20px; display: grid; gap: 12px">{dots(3, 2)}'
            f'<div style="display: flex">{full_btn("Benachrichtigungen erlauben", "primary", "bell", 52)}</div>'
            '<span style="justify-self: center; font-size: var(--text-note); color: var(--color-ink-muted); font-weight: 500">Später</span></div>')
    return frame("Benachrichtigungen erlauben", statusbar() + illu + text + rows + foot + HOME)


# ------------------------------------------------------------------ Widgets

WG = "border-radius: 22px; background: color-mix(in srgb, var(--color-surface-raised) 88%, transparent); box-shadow: var(--shadow-float), inset 0 0 0 1px var(--color-border); color: var(--color-ink)"


def widgets():
    small_wait = (f'<div aria-label="Widget · Wartet" style="width: 158px; height: 158px; box-sizing: border-box; padding: 14px; {WG}; display: flex; flex-direction: column; gap: 6px">'
                  f'<div style="display: flex; align-items: center; justify-content: space-between">{app_icon(22)}<span style="font-size: 11px; color: var(--color-ink-dim)">jetzt</span></div>'
                  '<div style="display: flex; align-items: baseline; gap: 6px; margin-top: 2px"><b style="font-size: 40px; line-height: 1; font-weight: 700; color: var(--color-status-waiting)">2</b>'
                  '<span style="font-size: var(--text-note); font-weight: 600">warten</span></div>'
                  f'<span style="display: flex; align-items: center; gap: 6px; font-size: 12px; white-space: nowrap; overflow: hidden">{dot("waiting", 6)}Frage · Recto-Export</span>'
                  f'<span style="display: flex; align-items: center; gap: 6px; font-size: 12px; white-space: nowrap; overflow: hidden">{dot("waiting", 6)}Freigabe · tendr</span></div>')

    def ring(pct, var, label, model):
        return (f'<span style="display: grid; justify-items: center; gap: 4px"><span style="width: 52px; height: 52px; border-radius: 50%; background: conic-gradient(var({var}) 0 {pct}%, var(--color-wash) {pct}% 100%); display: inline-flex; align-items: center; justify-content: center">'
                f'<span style="width: 40px; height: 40px; border-radius: 50%; background: var(--color-surface-raised); display: inline-flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 700">{label}</span></span>'
                f'<span style="{MONO}; font-size: 10px; color: var(--color-ink-muted)">{model}</span></span>')
    small_lim = (f'<div aria-label="Widget · Limits" style="width: 158px; height: 158px; box-sizing: border-box; padding: 14px; {WG}; display: flex; flex-direction: column; gap: 8px">'
                 f'<div style="display: flex; align-items: center; justify-content: space-between"><b style="font-size: var(--text-note); font-weight: 600">Limits · 5 h</b><span style="font-size: 11px; color: var(--color-ink-dim)">genutzt</span></div>'
                 f'<div style="display: flex; justify-content: space-between; margin-top: 4px">{ring(34, "--color-brand", "34 %", "Claude")}{ring(12, "--color-brand", "12 %", "ChatGPT")}</div>'
                 '<span style="font-size: 11px; color: var(--color-ink-muted); text-align: center">Woche <span style="color: var(--color-status-waiting)">82 %</span> · 71 %</span></div>')

    def run_row(agent, title, step, pct, tone="working"):
        return (f'<div style="display: flex; align-items: center; gap: 10px">{badge(agent, 26)}<span style="flex: 1; min-width: 0; display: grid; gap: 4px">'
                f'<span style="display: flex; justify-content: space-between; gap: 6px; font-size: 12.5px"><b style="font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</b><span style="color: var(--color-ink-muted); white-space: nowrap">{step}</span></span>'
                f'<span style="display: block; height: 4px; border-radius: 2px; background: var(--color-wash)"><span style="display: block; width: {pct}px; height: 4px; border-radius: 2px; background: var({TONES[tone]})"></span></span></span></div>')
    medium = (f'<div aria-label="Widget · Agents" style="width: 338px; height: 158px; box-sizing: border-box; padding: 14px 16px; {WG}; display: flex; flex-direction: column; gap: 11px">'
              f'<div style="display: flex; align-items: center; gap: 8px">{app_icon(22)}<b style="flex: 1; font-size: var(--text-note); font-weight: 600">3 Agents arbeiten</b><span style="font-size: 11px; color: var(--color-ink-dim)">auf workr</span></div>'
              + run_row("omp", "hollr · Dashboard-Limits", "Schritt 14", 170)
              + run_row("codex", "hollr · Inbox-Sync", "Tests", 120)
              + run_row("omp", "tendr · TENDR-412", "Runde 3", 70) + '</div>')
    apps = [("Mail", "--color-hue-blue"), ("Kalender", "--color-hue-orange"), ("Fotos", "--color-hue-pink"), ("Slack", "--color-hue-purple"),
            ("GitHub", "--color-ink-muted"), ("JIRA", "--color-hue-blue"), ("Notizen", "--color-hue-yellow"), ("Wetter", "--color-hue-cyan")]
    grid = "".join(
        f'<span style="display: grid; justify-items: center; gap: 6px; font-size: 12px; color: white"><span style="width: 62px; height: 62px; border-radius: 16px; background: linear-gradient(160deg, color-mix(in srgb, var({h}) 85%, white), var({h}))"></span>{n}</span>'
        for n, h in apps)
    dock = ('<div style="position: absolute; left: 12px; bottom: 26px; width: 366px; height: 92px; border-radius: 32px; background: rgb(255 255 255 / 12%); display: flex; align-items: center; justify-content: space-around; padding: 0 14px; box-sizing: border-box">'
            + f'<span style="position: relative; display: inline-flex">{app_icon(62)}<span style="position: absolute; right: -6px; top: -6px; min-width: 22px; height: 22px; border-radius: 11px; background: var(--color-danger); color: white; font-size: 13px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center">2</span></span>'
            + "".join(f'<span style="width: 62px; height: 62px; border-radius: 16px; background: linear-gradient(160deg, color-mix(in srgb, var({h}) 85%, white), var({h}))"></span>' for h in ("--color-success", "--color-hue-blue", "--color-hue-orange"))
            + '</div>')
    sb = statusbar().replace('font-weight: 600; flex: none"', 'font-weight: 600; flex: none; color: white"')
    label = lambda t: f'<span style="font-size: 12px; color: white; text-align: center; margin-top: -6px">{t}</span>'
    body = (sb + '<div style="display: grid; gap: 14px; padding: 18px 26px 0">'
            f'<div style="display: flex; justify-content: space-between"><span style="display: grid; gap: 12px">{small_wait}{label("Hollr")}</span><span style="display: grid; gap: 12px">{small_lim}{label("Hollr · Limits")}</span></div>'
            f'{medium}{label("Hollr · Agents")}'
            f'<div style="display: grid; grid-template-columns: repeat(4, 62px); justify-content: space-between; row-gap: 20px; margin-top: 4px">{grid}</div></div>'
            + dock + '<span style="position: absolute; left: 50%; bottom: 8px; width: 134px; height: 5px; margin-left: -67px; border-radius: 3px; background: white"></span>')
    return frame("Home-Bildschirm · Widgets", body, bg=WALL)


# ------------------------------------------------------------------ Teilen an Hollr (light)

def share():
    shot = ('<div aria-label="Screenshot" style="position: relative; width: 80px; height: 150px; flex: none; border-radius: 12px; overflow: hidden; background: #0f1015; box-shadow: var(--shadow-card), 0 0 0 1px var(--color-border)">'
            '<span style="position: absolute; left: 7px; top: 12px; width: 40px; height: 8px; border-radius: 3px; background: #e8e8ee"></span>'
            '<span style="position: absolute; left: 7px; top: 26px; width: 66px; height: 26px; border-radius: 6px; background: #1d1f28"></span>'
            '<span style="position: absolute; left: 7px; top: 57px; width: 66px; height: 26px; border-radius: 6px; background: #1d1f28"></span>'
            '<span style="position: absolute; left: 7px; top: 88px; width: 66px; height: 26px; border-radius: 6px; background: #1d1f28"></span>'
            '<span style="position: absolute; left: 16px; top: 124px; width: 48px; height: 14px; border-radius: 9px; background: #1b1d25"></span>'
            '<span style="position: absolute; left: 9px; top: 117px; width: 62px; height: 28px; border-radius: 50%; box-shadow: 0 0 0 2.5px #ff4d4f"></span></div>')
    field = ('<div style="flex: 1; display: grid; align-content: start; gap: 8px">'
             '<span style="font-size: var(--text-body); line-height: 1.5">Der „Speichern“-Knopf ist im Dark-Mode unsichtbar. Bitte fixen und Screenshot vorher/nachher anhängen.<span style="display: inline-block; width: 2px; height: 18px; margin-left: 1px; vertical-align: -3px; background: var(--color-brand)"></span></span>'
             f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: var(--text-body-sm); color: var(--color-ink-muted)">{ic("image", 14)}IMG_2231.png · 1,2 MB</span></div>')

    def space_row(name, hue, server, sel=False, first=False):
        sep = "" if first else "; box-shadow: inset 0 1px 0 var(--color-border)"
        mark = (f'<span style="width: 22px; height: 22px; border-radius: 50%; background: var(--color-brand); color: var(--color-on-brand); display: inline-flex; align-items: center; justify-content: center">{ic("check", 13, stroke=2.5)}</span>'
                if sel else '<span style="width: 22px; height: 22px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px var(--color-border-strong)"></span>')
        return (f'<div style="display: flex; align-items: center; gap: 12px; padding: 10px 14px{sep}">'
                f'<span style="width: 30px; height: 30px; border-radius: 9px; background: {wash(hue, 18)}; color: var({hue}); display: inline-flex; align-items: center; justify-content: center; font-weight: 700; font-size: 14px">{name[0].upper()}</span>'
                f'<span style="flex: 1; display: grid"><b style="font-size: var(--text-body); font-weight: 600">{name}</b><span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">{server}</span></span>{mark}</div>')
    agent_chip = lambda a, label, sel=False: (
        f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 12px 0 6px; border-radius: var(--radius-pill); '
        + ("background: var(--color-accent); box-shadow: inset 0 0 0 1px var(--color-brand)" if sel else "background: var(--color-field)")
        + f'; font-size: var(--text-note); font-weight: 500">{badge(a, 22)}{label}</span>')
    sheet_html = ('<section aria-label="Teilen an Hollr" style="position: absolute; left: 0; top: 64px; width: 390px; height: 780px; box-sizing: border-box; padding: 0 16px; background: var(--color-surface); '
                  'border-radius: var(--radius-xl) var(--radius-xl) 0 0; box-shadow: var(--shadow-overlay); display: flex; flex-direction: column; gap: 12px">'
                  '<div style="display: flex; align-items: center; height: 52px; font-size: 16px">'
                  '<span style="color: var(--color-brand)">Abbrechen</span><b style="flex: 1; text-align: center; font-size: 16px; font-weight: 600">An Hollr</b>'
                  '<span style="height: 32px; padding: 0 14px; border-radius: var(--radius-pill); background: var(--color-brand); color: var(--color-on-brand); font-weight: 600; font-size: var(--text-note); display: inline-flex; align-items: center">Starten</span></div>'
                  f'<div style="display: flex; gap: 14px; padding: 14px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">{shot}{field}</div>'
                  f'{segmented(["Neue Sitzung", "In laufende Sitzung"], 0)}'
                  + '<div>' + caption("Space", f'<span style="color: var(--color-brand); font-size: 12px">Alle</span>')
                  + f'<div style="{CARD}; overflow: hidden">'
                  + space_row("hollr", "--color-hue-purple", "workr · zuletzt benutzt", True, True)
                  + space_row("tendr", "--color-hue-cyan", "workr")
                  + space_row("magicfink", "--color-hue-pink", "workr")
                  + '</div></div>'
                  + '<div>' + caption("Agent", f'<span style="display: inline-flex; align-items: center; gap: 4px; height: 22px; padding: 0 8px; border-radius: var(--radius-pill); background: var(--color-field); {MONO}; font-size: 11px; color: var(--color-ink-muted)">claude-opus-4-5{ic("chevron-down", 12)}</span>')
                  + f'<div style="display: flex; gap: 8px; flex-wrap: wrap">{agent_chip("omp", "omp", True)}{agent_chip("claude", "Claude Code")}{agent_chip("codex", "Codex")}</div>'
                  + '</div>'
                  + f'<div style="{CARD}; overflow: hidden">'
                  + f'<div style="display: flex; align-items: center; gap: 12px; padding: 10px 14px"><span style="flex: 1; display: grid"><b style="font-size: var(--text-body); font-weight: 600">Benachrichtigen, wenn fertig</b><span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">mit Screenshot vorher/nachher</span></span>{toggle(True)}</div>'
                  + f'<div style="display: flex; align-items: center; gap: 12px; padding: 10px 14px; box-shadow: inset 0 1px 0 var(--color-border)"><span style="flex: 1; display: grid"><b style="font-size: var(--text-body); font-weight: 600">An Ticket hängen</b><span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">optional, z. B. TENDR-421</span></span>{ic("chevron-right", 16, "var(--color-ink-dim)")}</div></div>'
                  + HOME + '</section>')
    behind = ('<div style="position: absolute; left: 0; top: 0; width: 390px; height: 844px; background: var(--color-sidebar)"></div>'
              '<div style="position: absolute; left: 0; top: 0; width: 390px; height: 844px; background: var(--color-scrim)"></div>')
    sb = statusbar()
    return frame("Teilen an Hollr", behind + f'<div style="position: relative">{sb}</div>' + sheet_html, theme="hollr-next-light")


# ------------------------------------------------------------------ Sandcastle

def sandcastle():
    head = navbar(back("Mehr"), "", round_btn("plus", 34) + round_btn("more", 34))
    title = (f'<div style="padding: 0 16px; display: grid; gap: 6px; flex: none"><div style="display: flex; align-items: center; gap: 10px">'
             f'<span style="width: 38px; height: 38px; border-radius: 11px; background: {wash("--color-hue-orange", 18)}; color: var(--color-hue-orange); display: inline-flex; align-items: center; justify-content: center">{ic("castle", 20)}</span>'
             '<h1 style="margin: 0; font-size: var(--text-display); line-height: var(--leading-display); letter-spacing: var(--tracking-display); font-weight: 700">Sandcastle</h1></div>'
             f'<div style="display: flex; align-items: center; gap: 8px; font-size: var(--text-note); color: var(--color-ink-muted)"><span style="width: 3px; height: 12px; border-radius: 2px; background: var(--color-hue-cyan)"></span><b style="color: var(--color-ink); font-weight: 600">tendr</b>'
             f'· Laufplan · {pill("1 läuft", "working", True)}{pill("1 wartet", "waiting", True)}</div></div>')

    def story(key, title, state, meta="", extra="", w=236, glow=None):
        tone = {"läuft": "working", "wartet": "waiting", "bereit": "idle", "gemergt": "success"}[state]
        g = f", var(--glow-{glow})" if glow else ""
        return (f'<article style="width: {w}px; flex: none; box-sizing: border-box; padding: 12px 14px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card){g}; display: grid; gap: 8px; align-content: start">'
                f'<div style="display: flex; align-items: center; gap: 8px"><span style="{MONO}; font-size: 12px; font-weight: 600; color: var(--color-ink-muted)">{key}</span><span style="flex: 1"></span>{pill(state, tone, state in ("läuft", "wartet"))}</div>'
                f'<b style="font-size: var(--text-note); font-weight: 600; line-height: 1.35">{title}</b>'
                + (f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">{meta}</span>' if meta else "")
                + extra + '</article>')

    pr = lambda n, t, tone: f'<span style="display: inline-flex; align-items: center; gap: 4px; height: 22px; padding: 0 8px; border-radius: var(--radius-pill); background: {wash(TONES[tone], 14)}; color: var({TONES[tone]}); font-size: 11.5px; font-weight: 600; white-space: nowrap">{ic("git-pr", 12)}#{n} {t}</span>'
    prog = ('<span style="display: grid; gap: 5px"><span style="display: flex; justify-content: space-between; font-size: 11px; color: var(--color-ink-muted)"><span>Runde 3 · 42 Min</span><span>4/7 gemergt</span></span>'
            '<span style="display: flex; gap: 3px">' + "".join(f'<span style="flex: 1; height: 4px; border-radius: 2px; background: {c}"></span>' for c in ["var(--color-success)"] * 4 + ["var(--color-status-working)"] + ["var(--color-wash)"] * 2) + '</span></span>')

    def lane(initials, name, tone, status, cards):
        return (f'<div style="display: grid; gap: 10px; flex: none">'
                f'<div style="display: flex; align-items: center; gap: 10px; padding: 0 16px">{mstat(initials, tone).replace("var(--color-surface-raised)", "var(--color-surface)")}'
                f'<span style="flex: 1; display: grid"><b style="font-size: var(--text-body); font-weight: 600">{name}</b><span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">{status}</span></span>{ic("chevron-right", 16, "var(--color-ink-dim)")}</div>'
                f'<div style="display: flex; gap: 10px; padding: 0 16px; overflow: hidden">{cards}</div></div>')
    l1 = lane("wk", "workr", "working", "Claude Code · opus-4-5 · 3 parallel",
              story("TENDR-412", "Pairing-Code erzeugen und an der Kasse eingeben", "läuft", "", prog + f'<span style="display: flex; gap: 6px">{pr(421, "gemergt", "success")}{pr(422, "Review", "working")}</span>', 250, "working")
              + story("TENDR-413", "Admin: Pairing-Code zurücksetzen", "bereit", "3 Kinder · als Nächstes", "", 180))
    l2 = lane("mm", "mac-mini", "waiting", "wartet auf dich · Codex",
              story("TENDR-418", "Kassen-Display zeigt Gerätenamen", "wartet", "Frage: Name aus JIRA oder vom Gerät?",
                    f'<span style="display: flex; gap: 6px">{btn("Antworten", "primary", None, True)}{btn("Öffnen", "secondary", None, True)}</span>', 250, "waiting")
              + story("TENDR-414", "Rate-Limit für die Code-Eingabe", "bereit", "2 Kinder", "", 180))
    free = (f'<div style="width: 250px; flex: none; box-sizing: border-box; height: 92px; border-radius: var(--radius-lg); box-shadow: inset 0 0 0 1.5px var(--color-border-strong); '
            f'display: grid; place-content: center; justify-items: center; gap: 4px; color: var(--color-ink-muted); font-size: var(--text-note)">{ic("plus", 18)}Story hierher ziehen</div>'
            + story("TENDR-419", "Klare Fehlermeldung bei abgelaufenem Code", "bereit", "2 Kinder", "", 180))
    l3 = lane("b1", "build-01", "idle", "schläft · wacht beim Start auf", free)
    body = (f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: 18px 0 100px; display: flex; flex-direction: column; gap: 20px">{l1}{l2}{l3}</div>')
    return frame("Sandcastle · Laufplan", statusbar() + head + title + body + tabbar("more"))


# ------------------------------------------------------------------ Apple Watch

def watch(name, inner):
    return (f'<main data-artboard="Apple Watch · {name}" data-design-system="hollr-next" style="position: relative; display: flex; flex-direction: column; box-sizing: border-box; width: 198px; height: 242px; '
            'overflow: hidden; border-radius: 46px; background: #000; color: white; font-family: var(--font-body); padding: 10px 14px 12px; gap: 6px">\n'
            f'{inner}</main>\n')


def watch_ask():
    top = (f'<div style="display: flex; align-items: center; justify-content: space-between; height: 22px; flex: none">'
           f'<span style="display: inline-flex; align-items: center; gap: 5px; font-size: 13px; font-weight: 600; color: var(--color-agent-claude)">{badge("claude", 18)}fragt</span>'
           '<span style="font-size: 14px; font-weight: 600">9:41</span></div>')
    q = ('<span style="font-size: 11px; color: rgb(255 255 255 / 55%); flex: none">hollr › Recto-Export</span>'
         '<b style="font-size: 15px; line-height: 1.25; font-weight: 600; flex: none">PNGs oder ein PDF?</b>')
    choice = lambda t, sel=False: (f'<span style="display: flex; align-items: center; justify-content: center; height: 34px; border-radius: 17px; font-size: 14px; font-weight: 600; flex: none; '
                                   + ("background: var(--color-brand); color: var(--color-on-brand)" if sel else "background: rgb(255 255 255 / 14%)") + f'">{t}</span>')
    mic = (f'<div style="display: flex; gap: 6px; flex: none"><span style="flex: 1">{choice("Beides")}</span>'
           f'<span style="width: 34px; height: 34px; border-radius: 50%; background: var(--color-live); color: #04120b; display: inline-flex; align-items: center; justify-content: center; flex: none">{ic("mic", 16, stroke=2)}</span></div>')
    return watch("Agent fragt", top + q + choice("Einzelne PNGs", True) + choice("Ein PDF") + mic)


def watch_live():
    bars = [6, 12, 20, 28, 16, 32, 22, 14, 24, 10, 6]
    wave = "".join(f'<span style="width: 3px; height: {h}px; border-radius: 2px; background: var(--color-live)"></span>' for h in bars)
    top = ('<div style="display: flex; align-items: center; justify-content: space-between; height: 22px; flex: none">'
           '<span style="font-size: 13px; font-weight: 600; color: var(--color-live)">Live</span><span style="font-size: 14px; font-weight: 600">9:41</span></div>')
    orb = ('<div style="display: grid; justify-items: center; gap: 6px; flex: none">'
           '<span style="width: 74px; height: 74px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--color-live) 60%, white), var(--color-live) 62%, color-mix(in srgb, var(--color-live) 60%, black)); box-shadow: 0 0 30px color-mix(in srgb, var(--color-live) 55%, transparent)"></span>'
           f'<span style="display: flex; align-items: center; gap: 3px; height: 32px">{wave}</span>'
           '<span style="font-size: 11px; color: rgb(255 255 255 / 60%)">omp · hollr · 04:12</span></div>')
    ctrl = (f'<div style="display: flex; justify-content: space-between; margin-top: auto; flex: none">'
            f'<span style="width: 40px; height: 40px; border-radius: 50%; background: rgb(255 255 255 / 14%); display: inline-flex; align-items: center; justify-content: center">{ic("mic-off", 18)}</span>'
            f'<span style="width: 40px; height: 40px; border-radius: 50%; background: var(--color-danger); display: inline-flex; align-items: center; justify-content: center">{ic("x", 20, stroke=2.2)}</span></div>')
    return watch("Live", top + orb + ctrl)


def frames3():
    return [welcome(), pair_code(), notifications(), widgets(), share(), sandcastle(), watch_ask(), watch_live()]
