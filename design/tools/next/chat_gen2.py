import sys
sys.path.insert(0, "/tmp/hollr-next")
from chat_gen import *
from chat_gen import MONO, OUT

def pop(inner, style, pad="6px"):
    return (f'<div style="position: absolute; {style}; box-sizing: border-box; padding: {pad}; border-radius: var(--radius-lg); background: var(--color-elevated); '
            f'box-shadow: var(--shadow-overlay); display: grid; gap: 2px">{inner}</div>')


def mrow(icon, label, right="", sel=False, sub="", danger=False, mono=False):
    bg = "background: var(--color-accent);" if sel else ""
    col = "color: var(--color-danger);" if danger else ""
    lf = f"{MONO}; font-size: 12.5px;" if mono else "font-size: var(--text-note);"
    s = f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{sub}</span>' if sub else ""
    ico = f'<span style="color: {"var(--color-danger)" if danger else "var(--color-ink-muted)"}; display: inline-flex">{ic(icon, 15)}</span>' if icon else ""
    return (f'<div style="display: flex; align-items: center; gap: 10px; min-height: 34px; padding: 0 10px; border-radius: var(--radius-md); {bg} {col}">'
            f'{ico}<span style="{lf} white-space: nowrap">{label}</span>{s}<span style="flex: 1"></span>'
            f'<span style="font-size: 11.5px; color: var(--color-ink-dim); white-space: nowrap">{right}</span></div>')


def sec(t):
    return f'<div style="padding: 8px 10px 4px; font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; color: var(--color-ink-dim)">{t}</div>'


def hint(s):
    return (f'<div style="display: flex; gap: 14px; padding: 8px 10px 4px; margin-top: 4px; box-shadow: 0 -1px 0 var(--color-border); '
            f'font-size: 11.5px; color: var(--color-ink-dim)">{s}</div>')


def caret():
    return '<span style="display: inline-block; width: 2px; height: 18px; margin-left: 1px; vertical-align: -3px; background: var(--color-brand)"></span>'


BG_STREAM = U1 + TURN1
COL_L = 136


def att_chip(kind, name, size):
    if kind == "img":
        th = ('<span style="width: 40px; height: 40px; border-radius: 8px; flex: none; background: linear-gradient(135deg, color-mix(in srgb, var(--color-hue-blue) 45%, var(--color-field)), '
              'color-mix(in srgb, var(--color-hue-purple) 35%, var(--color-field))); box-shadow: inset 0 0 0 1px var(--color-border)"></span>')
    else:
        th = (f'<span style="width: 40px; height: 40px; border-radius: 8px; flex: none; background: var(--color-field); display: inline-flex; align-items: center; justify-content: center; '
              f'color: var(--color-ink-muted)">{ic("file", 18)}</span>')
    return (f'<span style="position: relative; display: inline-flex; align-items: center; gap: 10px; padding: 5px 12px 5px 5px; border-radius: var(--radius-row); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
            f'{th}<span style="display: grid"><span style="font-size: var(--text-note); font-weight: 500">{name}</span>{meta(size)}</span>'
            f'<span style="position: absolute; top: -6px; right: -6px; width: 18px; height: 18px; border-radius: 50%; background: var(--color-border-strong); color: var(--color-ink); '
            f'display: inline-flex; align-items: center; justify-content: center">{ic("x", 10, stroke=2.5)}</span></span>')


def mention(path):
    return (f'<span style="display: inline-flex; align-items: center; gap: 4px; padding: 0 6px; border-radius: 6px; background: var(--color-accent); color: var(--color-brand); '
            f'{MONO}; font-size: 12.5px">{ic("file", 12)}{path}</span>')


def f_at():
    atts = ('<div style="display: flex; gap: 10px; padding: 4px 0 4px">' + att_chip("img", "pairing-fehler.png", "Bild · 184 KB")
            + att_chip("file", "server.log", "Log · 12 KB") + '</div>')
    text = (f'Auf dem iPhone kommt noch „Pairing failed“. Hier Screenshot und Log – der Fehler sitzt wohl in '
            f'<span style="color: var(--color-brand); {MONO}; font-size: 13px">@pairv</span>{caret()}')
    comp = composer(text=text, top=atts, chips=False, send_ready=True)
    b = lambda s: f'<b style="color: var(--color-brand); font-weight: 700">{s}</b>'
    rows = (sec("Dateien · ~/tendr")
            + mrow("file", f"ios/Sources/Hollr/{b('Pair')}/{b('PairV')}iew.swift", "geändert", sel=True, mono=True)
            + mrow("file", f"ios/Sources/Hollr/{b('Pair')}/{b('PairV')}iewModel.swift", "", mono=True)
            + mrow("file", f"ios/Tests/{b('Pair')}{b('V')}iewTests.swift", "", mono=True)
            + mrow("file", f"server/src/{b('pair')}ing.ts", '<span style="color: var(--color-diff-added)">+4</span> <span style="color: var(--color-diff-removed)">−1</span>', mono=True)
            + sec("Ordner")
            + mrow("folder", f"ios/Sources/Hollr/{b('Pair')}/", "6 Dateien", mono=True)
            + sec("Sonst")
            + mrow("terminal", "Terminal-Ausgabe von build-01", "letzte 200 Zeilen")
            + mrow("git", "Diff seit main", "3 Dateien")
            + hint("<span>↑↓ wählen</span><span>Esc schließen</span><span style='flex: 1'></span><span>@ für Dateien, Ausgaben, Diffs</span>"))
    overlay = pop(rows, f"left: {COL_L + 40}px; bottom: 198px; width: 500px")
    return desktop("Composer · @-Datei", chat_main(BG_STREAM, comp, overlay=overlay, pad=200), crumbs=TENDR_CRUMBS, actions=top_actions(), **TENDR)


def kbd(s):
    return (f'<span style="display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: 5px; background: var(--color-field); '
            f'box-shadow: inset 0 0 0 1px var(--color-border-strong); {MONO}; font-size: 11px; color: var(--color-ink-muted)">{s}</span>')


def f_slash():
    text = f'<span style="{MONO}; font-size: 13.5px; color: var(--color-brand)">/co</span>{caret()}'
    comp = composer(text=text, chips=False)
    b = lambda s: f'<b style="color: var(--color-brand)">{s}</b>'
    left = (sec("Befehle von omp")
            + mrow(None, f"/{b('co')}mpact", "", sel=True, sub="Verlauf zusammenfassen, Kontext freimachen", mono=True)
            + mrow(None, f"/{b('co')}mmit", "", sub="Änderungen mit Nachricht committen", mono=True)
            + mrow(None, f"/{b('co')}st", "", sub="Kosten dieser Sitzung", mono=True)
            + mrow(None, "/model", "", sub="Modell wechseln", mono=True)
            + mrow(None, "/plan", "", sub="Plan zeigen und bearbeiten", mono=True)
            + sec("Skills")
            + mrow(None, f"/lul-workr-{b('co')}ntext", "", sub="Ticket-Kontext laden", mono=True)
            + mrow(None, "/lul-deploy-workr", "", sub="PR auf workr bereitstellen", mono=True))
    keys = (sec("Tasten an omp senden")
            + "".join(f'<div style="display: flex; align-items: center; gap: 10px; height: 32px; padding: 0 10px; border-radius: var(--radius-md); font-size: var(--text-note)">'
                      f'{kbd(k)}<span style="color: var(--color-ink-muted)">{d}</span></div>'
                      for k, d in (("Esc", "Abbrechen"), ("⏎", "Bestätigen"), ("⇧Tab", "Modus wechseln"), ("↑", "Letzte Eingabe"), ("Ctrl C", "Unterbrechen"), ("y / n", "Ja / Nein"))))
    inner = (f'<div style="display: flex; gap: 6px"><div style="flex: 1; display: grid; gap: 2px; align-content: start">{left}</div>'
             f'<div style="width: 200px; flex: none; display: grid; gap: 2px; align-content: start; padding-left: 6px; box-shadow: -1px 0 0 var(--color-border)">{keys}</div></div>'
             + hint("<span>↑↓ wählen</span><span>Esc schließen</span><span style='flex: 1'></span><span>/ in leerer Zeile</span>"))
    overlay = pop(inner, f"left: {COL_L}px; bottom: 142px; width: 640px")
    return desktop("Composer · / Befehle", chat_main(BG_STREAM, comp, overlay=overlay), crumbs=TENDR_CRUMBS, actions=top_actions(), **TENDR)


def model_row(name, vendor, note, sel=False, speed=""):
    chk = f'<span style="color: var(--color-brand)">{ic("check", 15, stroke=2.25)}</span>' if sel else '<span style="width: 15px"></span>'
    bg = "background: var(--color-accent);" if sel else ""
    return (f'<div style="display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 4px 10px; border-radius: var(--radius-row); {bg}">'
            f'{chk}<span style="flex: 1; display: grid"><span style="{MONO}; font-size: 12.5px">{name}</span>{meta(vendor)}</span>'
            f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">{note}</span></div>')


def f_model():
    comp = composer(model_open=True, chips=False)
    seg_ = seg(["Aus", "Niedrig", "Mittel", "Hoch"], 2)
    bar = ('<div style="display: flex; height: 8px; border-radius: 4px; overflow: hidden; background: var(--color-wash)">'
           '<span style="width: 22px; background: var(--color-ink-dim)"></span><span style="width: 80px; background: var(--color-brand)"></span>'
           '<span style="width: 26px; background: var(--color-hue-cyan)"></span></div>')
    legend = ('<div style="display: flex; gap: 12px; font-size: var(--text-body-sm); color: var(--color-ink-muted)">'
              + "".join(f'<span style="display: inline-flex; align-items: center; gap: 5px"><span style="width: 8px; height: 8px; border-radius: 2px; background: var({v})"></span>{t}</span>'
                        for v, t in (("--color-ink-dim", "System 13k"), ("--color-brand", "Verlauf 48k"), ("--color-hue-cyan", "Dateien 15k")))
              + '</div>')
    inner = (sec("Modell · omp")
             + model_row("claude-opus-4-5", "Anthropic · Claude Max 20×", "am stärksten", sel=True)
             + model_row("claude-sonnet-4-5", "Anthropic · Claude Max 20×", "schneller")
             + model_row("claude-haiku-4-5", "Anthropic · Claude Max 20×", "am schnellsten")
             + model_row("gpt-5.1-codex", "OpenAI · ChatGPT Pro", "gut für Refactors")
             + model_row("gpt-5.1", "OpenAI · ChatGPT Pro", "")
             + '<div style="display: grid; gap: 8px; padding: 12px 10px 6px; margin-top: 6px; box-shadow: 0 -1px 0 var(--color-border)">'
             + f'<div style="display: flex; align-items: center; justify-content: space-between"><span style="font-size: var(--text-note); font-weight: 500">Denken</span>{seg_}</div></div>'
             + '<div style="display: grid; gap: 8px; padding: 12px 10px 8px; margin-top: 4px; box-shadow: 0 -1px 0 var(--color-border)">'
             + f'<div style="display: flex; align-items: center; gap: 10px">{ctx_ring(38, 28)}<span style="flex: 1; display: grid">'
             + '<span style="font-size: var(--text-note); font-weight: 500">Kontext 76k von 200k</span>' + meta("Kompaktieren ab 80 % automatisch") + '</span>'
             + btn("Kompaktieren", "secondary", None, True) + '</div>' + bar + legend + '</div>')
    overlay = pop(inner, f"left: {COL_L + 760 - 470}px; bottom: 74px; width: 400px")
    return desktop("Composer · Modell", chat_main(BG_STREAM, comp, overlay=overlay), crumbs=TENDR_CRUMBS, actions=top_actions(), **TENDR)


def f_search():
    find = ('<div style="position: absolute; left: 50%; top: 10px; width: 540px; margin-left: -270px; display: grid; gap: 8px; padding: 6px 6px 10px 14px; '
            'border-radius: var(--radius-lg); background: var(--color-elevated); box-shadow: var(--shadow-overlay); box-sizing: border-box">'
            '<div style="display: flex; align-items: center; gap: 8px; height: 32px">'
            f'<span style="color: var(--color-ink-dim)">{ic("search", 15)}</span><span style="flex: 1; font-size: var(--text-body)">ablauf{caret()}</span>'
            f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted); white-space: nowrap">2 von 5</span>'
            f'{kbd("Aa")}<span role="button" style="display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; color: var(--color-ink-muted)">{ic("chevron-down", 15, style="transform: rotate(180deg)")}</span>'
            f'{btn("", "ghost", "chevron-down", True)}{btn("", "ghost", "x", True)}</div>'
            '<div style="display: flex; gap: 6px">' + pill("Alles", "brand") + pill("Nur meine") + pill("Nur Antworten") + pill("Auch in Schritten") + '</div></div>')
    filt = ""
    hover_bar = ('<div style="position: absolute; right: 0; top: -18px; display: flex; gap: 2px; padding: 3px; border-radius: var(--radius-md); background: var(--color-elevated); box-shadow: var(--shadow-menu)">'
                 + "".join(f'<span role="button" style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 9px; border-radius: 7px; font-size: var(--text-body-sm); '
                           f'color: {"var(--color-ink)" if i == 1 else "var(--color-ink-muted)"}; {"background: var(--color-wash);" if i == 1 else ""}">{ic(n, 14)}{t}</span>'
                           for i, (n, t) in enumerate((("copy", "Kopieren"), ("message", "Zitieren"), ("volume", "Vorlesen"), ("layers", "Nebenchat"), ("star", "Notiz"))))
                 + f'<span role="button" style="display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; color: var(--color-ink-muted)">{ic("more", 14)}</span></div>')
    u1 = user_msg(f"Der Pairing-Code soll nach 10 Minuten {mark('ablauf')}en. Bau das bitte ein und schreib einen Test dafür.", "14:02")
    ans = (f'<div style="position: relative; display: grid; gap: 8px; padding: 14px 16px; margin: 0 -16px; border-radius: var(--radius-lg); background: var(--color-wash)">{hover_bar}'
           f'<h3 style="margin: 0; font-size: var(--text-title); font-weight: 600">{mark_cur("Ablauf")} eingebaut</h3>'
           f'<p style="margin: 0; line-height: 1.6">Pairing-Codes laufen jetzt nach <b>10 Minuten</b> ab. Die Dauer steht als {code("CODE_TTL_MS")} in {code("server/src/config.ts")}; '
           f'ein abgelaufener Code wird beim Koppeln mit {code("410 code_expired")} abgelehnt.</p>'
           f'<p style="margin: 0; color: var(--color-ink-muted)">Der neue Test prüft den {mark("Ablauf")} mit Fake-Timern: Code nach 9:59 gültig, nach 10:01 abgelehnt.</p></div>')
    turn = (f'<div style="display: grid; gap: 14px">{agent_head("omp", "omp", "claude-opus-4-5", "14:06")}'
            f'{summary(["14 Schritte", "3 Dateien", ok("Tests 3/3"), mark("2 Treffer in Schritten")], "2:41 min")}{DIFF}{ans}</div>')
    u2 = user_msg(f"Und nach dem {mark('Ablauf')} soll das iPhone einen neuen Code anfordern können.", "14:12")
    quote = ('<div style="display: flex; gap: 10px; align-items: flex-start; padding: 8px 10px; border-radius: var(--radius-md); background: var(--color-field)">'
             f'<span style="color: var(--color-ink-dim)">{ic("message", 14)}</span><span style="flex: 1; font-size: var(--text-note); color: var(--color-ink-muted); line-height: 1.45">'
             '„Pairing-Codes laufen jetzt nach 10 Minuten ab. Die Dauer steht als CODE_TTL_MS …“</span>' + btn("", "ghost", "x", True) + '</div>')
    comp = composer(text=f'Kann man die Dauer pro Server einstellen?{caret()}', top=quote, chips=False, send_ready=True)
    toast = ('<div style="position: absolute; left: 50%; bottom: 250px; margin-left: -90px; width: 180px; height: 36px; display: flex; align-items: center; justify-content: center; gap: 8px; '
             f'border-radius: var(--radius-row); background: var(--color-elevated); box-shadow: var(--shadow-menu); font-size: var(--text-note)"><span style="color: var(--color-success)">{ic("check", 14)}</span>Als Zitat übernommen</div>')
    return desktop("Chat · Suche & Aktionen", chat_main(u1 + turn + u2, comp, overlay=find + filt + toast, pad=196), crumbs=TENDR_CRUMBS, actions=top_actions("search"), **TENDR)


def kv(k, v, right=""):
    return (f'<div style="display: flex; align-items: center; gap: 10px; min-height: 36px">'
            f'<span style="width: 74px; flex: none; font-size: var(--text-note); color: var(--color-ink-dim)">{k}</span>'
            f'<span style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; font-size: var(--text-note)">{v}</span>{right}</div>')


def info_panel():
    tabs = ('<div style="display: flex; gap: 2px; padding: 10px 12px 0; flex: none">'
            + "".join(f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 11px; border-radius: var(--radius-md); font-size: var(--text-note); font-weight: 500; '
                      + ("background: var(--color-wash); color: var(--color-ink)" if t == "Info" else "color: var(--color-ink-muted)") + f'">{ic(i, 14)}{t}</span>'
                      for i, t in (("git", "Git"), ("folder", "Dateien"), ("globe", "Browser"), ("info", "Info")))
            + f'<span style="flex: 1"></span>{btn("", "ghost", "x", True)}</div>')
    m = lambda s: f'<span style="{MONO}; font-size: 12.5px">{s}</span>'
    head = ('<div style="display: flex; align-items: center; gap: 12px; padding: 18px 20px 6px">' + badge("omp", 40)
            + '<span style="flex: 1; display: grid; gap: 2px"><b style="font-size: var(--text-subheading); font-weight: 600">TENDR-412 Pairing-Code</b>'
            + f'<span style="display: flex; gap: 6px; align-items: center">{pill("arbeitet", "working", True)}{meta("seit 14:02 · 23 Züge")}</span></span></div>')
    ctxbar = ('<span style="flex: 1; height: 6px; border-radius: 3px; background: var(--color-wash); overflow: hidden; display: inline-block">'
              '<span style="display: block; width: 38%; height: 6px; background: var(--color-brand)"></span></span>')
    port = lambda p, n, tone: (f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 9px; border-radius: var(--radius-pill); background: var(--color-field); font-size: var(--text-body-sm)">'
                               f'{dot(tone, 6)}<span style="{MONO}">:{p}</span><span style="color: var(--color-ink-dim)">{n}</span>{ic("external", 11)}</span>')
    group = lambda c, rows: f'<div style="padding: 10px 20px 4px">{caption(c)}<div style="display: grid">{rows}</div></div>'
    body = (head
            + group("Sitzung",
                    kv("Agent", f"{m('omp')} {meta('0.42.1')}")
                    + kv("Modell", m("claude-opus-4-5"), btn("Wechseln", "ghost", None, True))
                    + kv("Kontext", f'{ctxbar}<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">38 %</span>')
                    + kv("Kosten", '<b style="font-weight: 600">$1,84</b>' + meta("heute $12,40 · Claude 5 h 34 %")))
            + group("Ort",
                    kv("Branch", f'{ic("branch", 13)}{m("TENDR-412-pairing-code")}', pill("↑3", "neutral"))
                    + kv("Server", f'{dot("live", 6)} workr {meta("· Pane w3:p2")}')
                    + kv("Ordner", m("~/tendr")))
            + group("Ports", f'<div style="display: flex; flex-wrap: wrap; gap: 6px; padding: 4px 0">{port(3000, "tendr-api", "success")}{port(5173, "vite", "success")}{port(9229, "debug", "idle")}</div>')
            + group("Plan · 3/4",
                    "".join(f'<div style="display: flex; align-items: center; gap: 9px; min-height: 28px; font-size: var(--text-note); color: {c}">{s}{t}</div>'
                            for t, s, c in (("Stelle finden, wo der Code entsteht", ic("check-circle", 14, "var(--color-success)"), "var(--color-ink-dim)"),
                                            ("Ablaufzeit speichern", ic("check-circle", 14, "var(--color-success)"), "var(--color-ink-dim)"),
                                            ("Test mit Fake-Timern", ic("check-circle", 14, "var(--color-success)"), "var(--color-ink-dim)"),
                                            ("Meldung in der iPhone-App", dot("working", 8, True), "var(--color-ink)")))))
    return tabs + f'<div style="flex: 1; overflow: hidden">{body}</div>'


def f_info():
    comp = composer(chips=False, working_=True)
    return desktop("Chat · Info-Panel", chat_main(U2 + WORK, comp, col=600, rail_on=False), crumbs=TENDR_CRUMBS, actions=top_actions("panel-right"),
                   inspector=info_panel(), **TENDR)


def f_more():
    menu = (mrow("edit", "Umbenennen", "")
            + mrow("star", "Notiz an dieser Stelle", "")
            + mrow("layers", "Nebenchat ab hier", "⌘⇧L")
            + mrow("terminal", "Als Terminal zeigen", "")
            + mrow("command", "Tasten senden", "›", sel=True)
            + '<div style="height: 1px; margin: 4px 8px; background: var(--color-border)"></div>'
            + mrow("copy", "Als Markdown kopieren", "")
            + mrow("download", "Exportieren …", "")
            + mrow("folder", "In anderen Space verschieben", "›")
            + mrow("refresh", "Agent neu starten", "")
            + '<div style="height: 1px; margin: 4px 8px; background: var(--color-border)"></div>'
            + mrow("layers", "Archivieren", "")
            + mrow("trash", "Sitzung beenden …", "", danger=True))
    sub = (sec("Tasten an omp")
           + "".join(f'<div style="display: flex; align-items: center; gap: 10px; height: 32px; padding: 0 10px; border-radius: var(--radius-md); {"background: var(--color-accent);" if i == 0 else ""} font-size: var(--text-note)">'
                     f'<span style="flex: 1">{d}</span>{kbd(k)}</div>'
                     for i, (k, d) in enumerate((("Esc", "Abbrechen"), ("⏎", "Enter"), ("Tab", "Tab"), ("⇧Tab", "Modus wechseln"), ("Ctrl C", "Unterbrechen"), ("Ctrl L", "Bildschirm leeren")))))
    overlay = pop(menu, "right: 16px; top: 4px; width: 300px") + pop(sub, "right: 322px; top: 132px; width: 230px")
    stream = BG_STREAM + U2 + WORK
    comp = composer(working_=True, chips=False)
    return desktop("Sitzung · Mehr", chat_main(stream, comp, overlay=overlay), crumbs=TENDR_CRUMBS, actions=top_actions("more"), **TENDR)


def f_note():
    outline = [("14:02", "Du", "Pairing-Code soll ablaufen", "brand", False),
               ("14:06", "omp", "Ablauf eingebaut · Tests 3/3", "success", False),
               ("14:06", "Notiz", "Hier beginnt der Ablauf-Test", "waiting", True),
               ("14:09", "Du", "Meldung im iPhone anpassen", "brand", False),
               ("14:12", "omp", "Arbeitet · PairView.swift", "working", False)]
    rows = "".join(
        f'<div style="display: flex; align-items: center; gap: 10px; min-height: 40px; padding: 4px 10px; border-radius: var(--radius-md); '
        f'{"background: color-mix(in srgb, var(--color-status-waiting) 12%, transparent);" if n else ""}">'
        f'{ic("star", 13, "var(--color-status-waiting)") if n else dot(t, 7)}'
        f'<span style="flex: 1; display: grid; min-width: 0"><span style="font-size: var(--text-note); font-weight: {600 if n else 500}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; '
        f'{"color: var(--color-status-waiting)" if n else ""}">{tt}</span>{meta(w + " · " + tm)}</span></div>'
        for tm, w, tt, t, n in outline)
    panel = pop(sec("Übersicht · 5 Abschnitte") + rows + hint("<span>Klick springt hin</span><span style='flex: 1'></span><span>Notiz über Mehr ›</span>"),
                "right: 44px; top: 210px; width: 280px")
    note_pop = pop(
        '<div style="display: flex; align-items: center; gap: 8px; padding: 6px 8px 8px">'
        f'{ic("star", 14, "var(--color-status-waiting)")}<b style="flex: 1; font-size: var(--text-note); font-weight: 600">Notiz</b>{meta("14:06")}</div>'
        '<div style="margin: 0 6px 8px; padding: 9px 11px; border-radius: var(--radius-md); background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-brand), 0 0 0 3px var(--color-accent); font-size: var(--text-note)">'
        f'Hier beginnt der Ablauf-Test{caret()}</div>'
        + mrow("chevron-right", "Springen", "") + mrow("edit", "Text bearbeiten", "") + mrow("trash", "Entfernen", "", danger=True),
        "right: 336px; top: 276px; width: 250px")
    # note pin in the stream
    pin = ('<div style="display: flex; align-items: center; gap: 10px; margin: -6px 0">'
           '<span style="flex: 1; height: 1px; background: color-mix(in srgb, var(--color-status-waiting) 45%, transparent)"></span>'
           f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 10px; border-radius: var(--radius-pill); background: color-mix(in srgb, var(--color-status-waiting) 14%, transparent); '
           f'color: var(--color-status-waiting); font-size: var(--text-body-sm); font-weight: 600">{ic("star", 12)}Hier beginnt der Ablauf-Test</span>'
           '<span style="flex: 1; height: 1px; background: color-mix(in srgb, var(--color-status-waiting) 45%, transparent)"></span></div>')
    stream = (U1 + f'<div style="display: grid; gap: 14px">{agent_head("omp", "omp", "claude-opus-4-5", "14:06")}{SUMMARY}{DIFF}</div>' + pin
              + test_card("bun test server/test/pairing", [
                  '<span style="color: var(--color-success)">✓</span> pairing › rejects a code after 10 minutes <span style="color: var(--color-ink-dim)">[0.18ms]</span>',
                  '<span style="color: var(--color-ink-dim)">3 pass · 0 fail · Exit 0</span>']) + ANSWER)
    comp = composer(chips=False)
    return desktop("Chat · Notiz in der Übersicht", chat_main(stream, comp, rail_on=rail(note=True, active=0.5), overlay=panel + note_pop), crumbs=TENDR_CRUMBS, actions=top_actions(), **TENDR)



if __name__ == "__main__":
    write_page("next-chat-2", [f_at(), f_slash(), f_model(), f_search(), f_info(), f_more(), f_note()], "Chat 2")
