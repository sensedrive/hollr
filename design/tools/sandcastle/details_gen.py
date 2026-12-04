#!/tmp/hollr-recto/venv/bin/python
"""Generator for pages/sandcastle-details.html and -2: Ticket-Details and Issue-Details panel (Sandcastle redesign)."""
import re
import sys

sys.path.insert(0, "/tmp/hollr-recto")
import sc_gen as G  # noqa: E402
from sc_gen import ic, esc  # noqa: E402

PAGES = "/Users/martin/projects/hollr/design/pages"
SRC = open(f"{PAGES}/sandcastle-neu-2.html").read().split("\n")
IPH = open(f"{PAGES}/sandcastle-neu-iphone.html").read().split("\n")
strip = lambda s: re.sub(r' data-node-id="[a-z0-9]+"', "", s)
SIDEBAR = strip("\n".join(SRC[9:98]))
HOLLR_BAR = strip(SRC[99])
IPH_STATUS = strip(IPH[115])
IPH_NAV = strip(IPH[116])

ALERT = "M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"
EXT = "M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"
FLAME = "M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1.1-2.1-.2-4 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3.2.3 1.6 1.3 2.7 2.5 2.7z"
MERGE = "M18 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21V9a9 9 0 0 0 9 9"
HAMMER = "m15 12-8.4 8.4a2.1 2.1 0 0 1-3-3L12 9M17.6 15 22 10.6M20.9 11.7l-1.3-1.3c-.6-.6-.9-1.3-.9-2.1V7.1l-2.3-2.3a5.6 5.6 0 0 0-4-1.6H9l.9.8a6.2 6.2 0 0 1 2 4.6v1.6l2 2h2.3c.8 0 1.5.3 2.1.9l1.2 1.2"
SEARCH = "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3"
FORK = "M12 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9v2c0 .6-.4 1-1 1H7c-.6 0-1-.4-1-1V9M12 12v3"

CAP = "color: var(--color-ink-dim); font-size: var(--text-caption)"
SEC = "color: var(--color-ink-muted); font-size: var(--text-caption); letter-spacing: var(--tracking-caption); text-transform: uppercase"


def wash(c, p=16):
    return f"color-mix(in srgb, {c} {p}%, transparent)"


def pill(text, c="var(--color-ink-dim)", icon=None, extra=""):
    i = f'<span style="display: inline-flex">{ic(icon, 11)}</span>' if icon else ""
    return (f'<span style="display: inline-flex; align-items: center; gap: 4px; padding: 1px 8px; border-radius: var(--radius-pill); '
            f'background: {wash(c)}; color: {c}; font-size: var(--text-caption); line-height: var(--leading-caption); white-space: nowrap{extra}">{i}{text}</span>')


def btn(variant, label, icon=None, disabled=False, big=False):
    h = G.btn(variant, label, icon, size="md" if big else "sm", disabled=disabled)
    return h


def xbtn(label="Schließen"):
    return (f'<button aria-label="{label}" style="display: grid; place-items: center; box-sizing: border-box; width: 26px; height: 26px; padding: 0; border: 0; '
            f'border-radius: var(--radius-md); background: none; color: var(--color-ink-muted)">{ic(G.X, 15)}</button>')


def extlink(text):
    return (f'<a href="#" style="display: inline-flex; align-items: center; gap: 4px; color: var(--color-ink-muted); font-size: var(--text-body-sm); text-decoration: none">'
            f'{text}{ic(EXT, 12)}</a>')


def dot(c, s=7):
    return f'<span style="display: block; width: {s}px; height: {s}px; flex: none; border-radius: var(--radius-pill); background: {c}"></span>'


# ---------------------------------------------------------------- panel parts

CAT = {"new": "var(--color-ink-muted)", "indeterminate": "var(--color-hue-blue)", "done": "var(--color-success)"}


def status_btn(text, cat, open_=False):
    c = CAT[cat]
    ring = f"; box-shadow: 0 0 0 2px {wash('var(--color-brand)', 45)}" if open_ else ""
    return (f'<button aria-haspopup="menu" aria-expanded="{str(open_).lower()}" title="Zustand in JIRA wechseln" style="display: inline-flex; align-items: center; gap: 5px; box-sizing: border-box; '
            f'height: 24px; padding: 0 8px 0 9px; border: 0; border-radius: var(--radius-pill); background: {wash(c)}; color: {c}; font-family: var(--font-body); '
            f'font-size: var(--text-body-sm); font-weight: 600; white-space: nowrap{ring}">{dot(c)}{text}{ic(G.CHEVD, 12)}</button>')


def avatar(name):
    if not name:
        return f'<span style="{CAP}">niemand zugewiesen</span>'
    ini = "".join(p[0] for p in name.split()[:2]).upper()
    return (f'<span style="display: inline-flex; align-items: center; gap: 5px; color: var(--color-ink-muted); font-size: var(--text-body-sm)">'
            f'<span style="display: grid; place-items: center; width: 18px; height: 18px; border-radius: var(--radius-pill); background: {wash("var(--color-hue-cyan)", 22)}; color: var(--color-hue-cyan); font-size: 9px; font-weight: 700">{ini}</span>{name}</span>')


def sep():
    return f'<span aria-hidden="true" style="color: var(--color-border)">·</span>'


def chip(label):
    return (f'<span style="display: inline-flex; align-items: center; gap: 4px; padding: 1px 4px 1px 8px; border-radius: var(--radius-pill); background: var(--color-wash); '
            f'color: var(--color-ink); font-size: var(--text-body-sm)">{label}<button aria-label="{label} entfernen" style="display: grid; place-items: center; width: 16px; height: 16px; '
            f'padding: 0; border: 0; border-radius: var(--radius-pill); background: none; color: var(--color-ink-dim)">{ic(G.X, 10)}</button></span>')


def add_chip(label="Label"):
    return (f'<button style="display: inline-flex; align-items: center; gap: 3px; padding: 1px 8px; border: 1px dashed var(--color-border); border-radius: var(--radius-pill); '
            f'background: none; color: var(--color-ink-dim); font-family: var(--font-body); font-size: var(--text-body-sm)">{ic(G.PLUS, 11)}{label}</button>')


def head(key, typ, link, phone=False):
    grab = '<span style="display: block; align-self: center; width: 36px; height: 5px; margin-bottom: 4px; border-radius: 3px; background: var(--color-border)"></span>' if phone else ""
    return (f'{grab}<span style="display: flex; align-items: center; gap: 8px">'
            f'<span style="color: var(--color-ink-muted); font: 12px var(--font-mono)">{key}</span>'
            f'<span style="{CAP}">{typ}</span><span style="flex: 1"></span>{extlink(link)}{xbtn()}</span>')


def title(t, phone=False):
    return f'<b style="font-size: {18 if phone else 17}px; line-height: 1.3">{esc(t)}</b>'


def meta(*parts):
    return f'<span style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px">{sep().join(parts)}</span>'


def labels(*ls, add="Label"):
    return f'<span style="display: flex; flex-wrap: wrap; align-items: center; gap: 5px">{"".join(chip(x) for x in ls)}{add_chip(add)}</span>'


# lifecycle stepper
STAGES = ["Grillen", "Einplanen", "Bauen", "Fertig"]


def stepper(at, tone="var(--color-status-working)", done_all=False):
    out = []
    for i, s in enumerate(STAGES):
        if done_all or i < at:
            c, d = "var(--color-success)", (f'<span style="display: grid; place-items: center; box-sizing: border-box; width: 16px; height: 16px; border-radius: var(--radius-pill); '
                                            f'background: var(--color-success); color: var(--color-surface)">{ic(G.CHECK, 10, 3)}</span>')
        elif i == at:
            c, d = tone, f'<span style="display: block; box-sizing: border-box; width: 16px; height: 16px; border-radius: var(--radius-pill); background: {tone}"></span>'
        else:
            c, d = "var(--color-ink-dim)", '<span style="display: block; box-sizing: border-box; width: 16px; height: 16px; border-radius: var(--radius-pill); border: 1.5px solid var(--color-ink-dim)"></span>'
        out.append(f'<span style="display: flex; align-items: center; gap: 5px; color: {c}; font-size: var(--text-body-sm); white-space: nowrap; font-weight: {600 if i == at and not done_all else 400}">{d}{s}</span>')
    line = '<span style="flex: 1; min-width: 6px; height: 1px; background: var(--color-border)"></span>'
    return f'<span aria-label="Lebenslauf des Tickets" style="display: flex; align-items: center; gap: 6px">{line.join(out)}</span>'


def card(body, tone=None):
    b = f"1px solid {wash(tone, 45)}" if tone else "1px solid var(--color-border)"
    bg = f"color-mix(in srgb, {tone} 7%, var(--color-surface-raised))" if tone else "var(--color-surface-raised)"
    return (f'<section aria-label="Nächster Schritt" style="display: flex; flex-direction: column; gap: 10px; padding: 12px; border: {b}; '
            f'border-radius: var(--radius-lg); background: {bg}">{body}</section>')


def row(*items, gap=8, wrap=False, extra=""):
    return f'<span style="display: flex; align-items: center; gap: {gap}px{"; flex-wrap: wrap" if wrap else ""}{extra}">{"".join(items)}</span>'


def card_title(text, right=""):
    return row(f'<b style="font-size: var(--text-note)">{text}</b>', '<span style="flex: 1"></span>', right)


def hint(text, c="var(--color-ink-muted)"):
    return f'<p style="margin: 0; color: {c}; font-size: var(--text-body-sm); line-height: var(--leading-body-sm)">{text}</p>'


def segbar(states, h=4):
    col = {"m": "var(--color-success)", "r": "var(--color-hue-cyan)", "b": "var(--color-status-working)", "q": "var(--color-border)", "w": "var(--color-status-waiting)"}
    segs = "".join(f'<span style="display: block; flex: 1; height: {h}px; border-radius: 2px; background: {col[s]}"></span>' for s in states)
    return f'<span role="img" style="display: flex; gap: 3px">{segs}</span>'


def machines(sel, phone=False):
    items = [("workr", True), ("mac-mini", True), ("build-01", False)]
    out = []
    for name, online in items:
        on = name == sel
        st = ("background: var(--color-field); color: var(--color-ink); box-shadow: 0 0 0 1px var(--color-border); font-weight: 500" if on
              else "background: none; color: var(--color-ink-muted)" if online else "background: none; color: var(--color-ink-dim); text-decoration: line-through")
        out.append(f'<button role="radio" aria-checked="{str(on).lower()}" style="flex: 1; padding: {7 if phone else 4}px 8px; border: 0; border-radius: var(--radius-sm); '
                   f'font-family: var(--font-body); font-size: var(--text-body-sm); {st}">{name}{"" if online else " · offline"}</button>')
    return (f'<span style="display: flex; flex-direction: column; gap: 4px"><span style="{CAP}">Rechner</span>'
            f'<span role="radiogroup" aria-label="Rechner" style="display: flex; padding: 2px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface-raised)">{"".join(out)}</span></span>')


def advisor():
    return (f'<button title="Gegenprüfung durch ein zweites Modell – nur beim Auto-Grillen" style="display: inline-flex; align-items: center; gap: 4px; padding: 0; border: 0; background: none; '
            f'font-family: var(--font-body); font-size: var(--text-body-sm); color: var(--color-ink-muted)">Advisor: <span style="color: var(--color-ink)">ohne</span>{ic(G.CHEVD, 12)}</button>')


def lifecycle(kind, phone=False):
    big = phone
    if kind == "start":
        body = (stepper(0, "var(--color-brand)") +
                hint("Erst grillen – ohne Story und Kinder gibt es nichts zu bauen.") +
                machines("workr", phone) +
                row(btn("primary", "Grillen", FLAME, big=big), btn("secondary", "Auto-Grillen", big=big), '<span style="flex: 1"></span>', advisor(), wrap=True) +
                hint("Grillen: du beantwortest die Fragen im Hollr-Chat. Auto-Grillen entscheidet ohne Rückfrage.", "var(--color-ink-dim)"))
        return card(body)
    if kind == "grill":
        body = (stepper(0) +
                card_title("Auto-Grillen auf MacBook-Pro16", pill("wird gegrillt", "var(--color-status-working)")) +
                segbar("mbqqqqq", 5) +
                row(f'<span style="font-size: var(--text-note); font-weight: 600">Schritt 2/7 · Grill</span>', '<span style="flex: 1"></span>', f'<span style="{CAP}">seit 12 Min.</span>') +
                row(btn("secondary", "Sitzung öffnen", G.TERM, big=big), btn("ghost", "Schritte in Läufe", G.LOG, big=big)))
        return card(body, "var(--color-status-working)")
    if kind == "waiting":
        body = (stepper(0, "var(--color-status-waiting)") +
                card_title("Grillen auf workr", pill("wartet auf dich", "var(--color-status-waiting)")) +
                segbar("mmmwqqq", 5) +
                row(f'<span style="font-size: var(--text-note); font-weight: 600">Schritt 4/7 · Spec/ADR-PR</span>') +
                f'<span style="display: flex; gap: 7px; padding: 8px 10px; border-radius: var(--radius-md); background: var(--color-field); font-size: var(--text-body-sm)"><span style="display: inline-flex; color: var(--color-status-waiting); margin-top: 2px">{ic(G.MSG, 13)}</span>Wartet auf deine Antwort an #247</span>' +
                row(btn("primary", "Sitzung öffnen", G.TERM, big=big), btn("ghost", "Schritte in Läufe", G.LOG, big=big)))
        return card(body, "var(--color-status-waiting)")
    if kind == "ready":
        body = (stepper(1, "var(--color-brand)") +
                card_title(f'<span style="display: inline-flex; align-items: center; gap: 6px"><span style="display: inline-flex; color: var(--color-success)">{ic(G.CHECK, 14, 2.5)}</span>Gegrillt · Story #3814 mit 4 Kindern</span>') +
                row(f'<button aria-haspopup="menu" aria-expanded="true" style="display: inline-flex; align-items: center; gap: 6px; padding: {8 if big else 5}px 12px; border: 1px solid var(--color-brand); border-radius: var(--radius-md); background: var(--color-brand); color: var(--color-on-brand); font-family: var(--font-body); font-size: var(--text-note); font-weight: 600; box-shadow: 0 0 0 3px {wash("var(--color-brand)", 30)}">Einplanen auf{ic("m18 15-6-6-6 6", 13)}</button>',
                    f'<span style="{CAP}">ans Ende der Spur · frei = startet sofort</span>', wrap=True))
        return card(body)
    if kind == "planned":
        body = (stepper(1, "var(--color-brand)") +
                card_title("Eingeplant · Nr. 2 auf workr · Spur 1", f'<span style="{CAP}">0/3 gemergt</span>') +
                segbar("qqq") +
                hint("Startet, wenn TENDR-412 davor fertig ist.", "var(--color-ink-dim)") +
                row(btn("secondary", "Im Laufplan zeigen", G.ARROW_R, big=big), '<span style="flex: 1"></span>', btn("ghost", "Aus dem Plan nehmen", G.X, big=big)))
        return card(body)
    if kind == "running":
        body = (stepper(2) +
                card_title(f'Läuft auf workr · Spur 1 <span style="color: var(--color-ink-dim); font-weight: 400">· Runde 3</span>', f'<span style="{CAP}">4/7 gemergt</span>') +
                segbar("mmmmrbq") +
                f'<span style="display: flex; gap: 7px; padding: 8px 10px; border-radius: var(--radius-md); background: var(--color-field); color: var(--color-ink-muted); font-size: var(--text-body-sm)"><span style="display: inline-flex; color: var(--color-status-working); margin-top: 2px">{ic(G.TERM, 13)}</span><span><b style="color: var(--color-ink); font-weight: 500">Gerade:</b> Implementer an #421 – schreibt <span style="font-family: var(--font-mono); font-size: 11.5px">server/src/pairing.ts</span></span></span>' +
                row(btn("secondary", "Im Laufplan zeigen", G.ARROW_R, big=big)))
        return card(body, "var(--color-status-working)")
    if kind == "built":
        body = (stepper(3, "var(--color-success)") +
                card_title("Gebaut · 4/4 Kinder gemergt", pill("in main", "var(--color-success)", G.CHECK)) +
                row(pill("gemergt", "var(--color-hue-purple)"), f'<span style="font-size: var(--text-note)">PR #3820 Pairing-Code</span>', '<span style="flex: 1"></span>', f'<span style="{CAP}">vor 2 Std.</span>') +
                hint("Noch in keinem Release. Testserver: workr · Testnotiz am PR.", "var(--color-ink-dim)"))
        return card(body)
    raise ValueError(kind)


def drift_banner():
    li = lambda t: f'<li>{t}</li>'
    return (f'<section aria-label="Abgleich" style="display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border: 1px solid {wash("var(--color-warning)", 50)}; '
            f'border-radius: var(--radius-lg); background: {wash("var(--color-warning)", 9)}">'
            f'<span style="display: flex; align-items: center; gap: 7px; color: var(--color-warning); font-size: var(--text-note); font-weight: 600">{ic(ALERT, 14)}JIRA und GitHub weichen ab</span>'
            f'<ul style="display: flex; flex-direction: column; gap: 3px; margin: 0; padding-left: 18px; font-size: var(--text-body-sm); color: var(--color-ink)">'
            f'{li("Alle Kinder gemergt – JIRA steht noch auf „In Arbeit“, erwartet „Testing“")}{li("#422 hat das Label „Sandcastle“, das Ticket in JIRA nicht")}</ul>'
            + row(btn("primary", "Angleichen"), f'<span style="{CAP}">setzt JIRA auf „Testing“, übernimmt das Label</span>', wrap=True) + '</section>')


def gh_row(num, t, right, role=None, dim=False, hl=None):
    r = (f'<span style="padding: 0 5px; border-radius: var(--radius-sm); background: var(--color-wash); color: var(--color-ink-muted); font-size: 10px; '
         f'letter-spacing: var(--tracking-caption); text-transform: uppercase; margin-right: 6px">{role}</span>') if role else ""
    bg = f"background: {wash(hl, 8)}; " if hl else ""
    return (f'<li style="display: grid; grid-template-columns: 44px 1fr auto; align-items: center; gap: 8px; padding: 6px 10px; border-radius: var(--radius-md); {bg}{"opacity: 0.6" if dim else ""}">'
            f'<span style="color: var(--color-ink-dim); font: 11px var(--font-mono)">{num}</span>'
            f'<span style="font-size: var(--text-note); overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{r}{esc(t)}</span>{right}</li>')


def pr_row(n, t, state, ci=None, branch="TENDR-412-pairing-code", meta="", act=""):
    sc = {"offen": "var(--color-success)", "Entwurf": "var(--color-ink-dim)", "gemergt": "var(--color-hue-purple)"}[state]
    cid = {"ok": ("var(--color-success)", "CI ✓"), "fail": ("var(--color-danger)", "CI ✗"), "run": ("var(--color-hue-yellow)", "CI …")}
    cdot = f'<span title="{cid[ci][1]}" style="display: block; width: 8px; height: 8px; border-radius: var(--radius-pill); background: {cid[ci][0]}"></span>' if ci else ""
    return (f'<li style="display: flex; flex-direction: column; gap: 2px; padding: 6px 10px; border-radius: var(--radius-md)">'
            f'<span style="display: flex; align-items: center; gap: 8px">{pill(state, sc)}{cdot}<a href="#" style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--color-ink); font-size: var(--text-note); text-decoration: none">#{n} {esc(t)}</a><span style="display: inline-flex; color: var(--color-ink-dim)">{ic(EXT, 12)}</span>{act}</span>'
            f'<span style="display: flex; align-items: center; gap: 5px; padding-left: 2px; {CAP}">{dot("var(--color-hue-pink)", 6)}<span style="font-family: var(--font-mono)">{branch}</span>{meta}</span></li>')


def section(label, right, items):
    return (f'<div style="display: flex; flex-direction: column; gap: 2px">'
            f'<span style="display: flex; align-items: baseline; gap: 8px; padding: 0 2px 6px"><span style="{SEC}">{label}</span><span style="flex: 1"></span><span style="{CAP}">{right}</span></span>'
            f'<ul style="display: flex; flex-direction: column; gap: 1px; margin: 0; padding: 0; list-style: none">{items}</ul></div>')


def quiet_ok():
    return (f'<p style="display: flex; align-items: center; gap: 6px; margin: 0; padding: 0 2px; {CAP}"><span style="display: inline-flex; color: var(--color-success)">{ic(G.CHECK, 12, 2.5)}</span>'
            f'JIRA und GitHub stimmen überein · geprüft 10:48</p>')


def tabs(active="Beschreibung", n=0, phone=False):
    def tb(lbl, on):
        st = ("background: var(--color-field); color: var(--color-ink); box-shadow: 0 0 0 1px var(--color-border); font-weight: 500" if on else "background: none; color: var(--color-ink-muted)")
        return (f'<button role="tab" aria-selected="{str(on).lower()}" style="{"flex: 1; " if phone else ""}padding: {6 if phone else 3}px 12px; border: 0; border-radius: var(--radius-sm); '
                f'font-family: var(--font-body); font-size: var(--text-body-sm); {st}">{lbl}</button>')
    cnt = f' <span style="color: var(--color-ink-dim)">{n}</span>'
    return (f'<span role="tablist" style="display: {"flex" if phone else "inline-flex"}; align-self: {"stretch" if phone else "flex-start"}; padding: 2px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface-raised)">'
            f'{tb("Beschreibung", active == "Beschreibung")}{tb("Kommentare" + cnt, active == "Kommentare")}</span>')


def desc(paras):
    ps = "".join(f'<p style="margin: 0">{p}</p>' for p in paras)
    return f'<div style="display: flex; flex-direction: column; gap: 8px; font-size: var(--text-note); line-height: var(--leading-note); color: var(--color-ink)">{ps}</div>'


def comment(who, when, text):
    return (f'<div style="display: flex; flex-direction: column; gap: 3px; padding: 8px 10px; border-radius: var(--radius-md); background: var(--color-surface-raised); font-size: var(--text-note)">'
            f'<span style="{CAP}"><b style="color: var(--color-ink); font-weight: 600">{who}</b> · {when}</span><span>{text}</span></div>')


def composer():
    return (f'<div style="display: flex; flex-direction: column; align-items: flex-end; gap: 6px"><span style="box-sizing: border-box; width: 100%; height: 58px; padding: 8px 10px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-field); color: var(--color-ink-dim); font-size: var(--text-note)">Kommentar schreiben …</span>'
            f'{btn("primary", "Kommentieren")}</div>')


DESC_1149 = [
    "Der Seitentest der Artikel im Backoffice wackelt unter Last: Der Fall „setzt Allergene für die Auswahl im gewählten Modus“ in "
    '<span style="font-family: var(--font-mono); font-size: 12px">artikel.page.test.tsx</span> war bei einem langen Testlauf einmal rot und sonst grün.',
    '<b>Was beobachtet wurde</b>',
    'Beim Nachweis für <a href="#" style="color: var(--color-link)">TENDR-1145</a> lief die ganze Testsuite mit einer Uhr, die acht Wochen vorgeht. Dabei war dieser eine Test rot …',
]


def panel(parts, phone=False, top=45, light_shadow=False):
    inner = "".join(parts)
    if phone:
        return (f'<div aria-hidden="true" style="position: absolute; left: 0; top: 0; width: 390px; height: 844px; z-index: 5; background: rgb(0 0 0 / 45%)"></div>'
                f'<section role="dialog" aria-label="Details" style="position: absolute; left: 0; top: {top}px; z-index: 6; display: flex; flex-direction: column; gap: 12px; box-sizing: border-box; '
                f'width: 390px; height: {844 - top}px; padding: 8px 16px 30px; overflow: hidden; border-radius: 14px 14px 0 0; border-top: 1px solid var(--color-border); background: var(--color-sidebar); box-shadow: var(--shadow-overlay)">{inner}</section>')
    hd, body = parts[0], "".join(parts[1:])
    sh = "rgb(0 0 0 / 12%)" if light_shadow else "rgb(0 0 0 / 35%)"
    return (f'<aside aria-label="Ticket-Details" style="position: absolute; right: 0; top: {top}px; z-index: 6; display: flex; flex-direction: column; box-sizing: border-box; width: 420px; height: {820 - top}px; '
            f'border-left: 1px solid var(--color-border); background: var(--color-sidebar); box-shadow: -10px 0 30px {sh}">'
            f'<header style="display: flex; flex-direction: column; gap: 8px; padding: 12px 14px 12px 16px">{hd}</header>'
            f'<div style="display: flex; flex-direction: column; gap: 14px; flex: 1; min-height: 0; padding: 2px 16px 16px; overflow: hidden">{body}</div></aside>')


# ---------------------------------------------------------------- the view behind

def tcard(key, t, sub="", sel=False, icon="🐞"):
    b = "1px solid var(--color-brand)" if sel else "1px solid var(--color-border)"
    s = f'<span style="{CAP}">{sub}</span>' if sub else ""
    return (f'<article style="display: flex; flex-direction: column; gap: 3px; box-sizing: border-box; width: 100%; padding: 9px 10px; border-radius: var(--radius-row); background: var(--color-surface-raised); border: {b}">'
            f'<span style="display: flex; align-items: center; gap: 6px; font: 11px var(--font-mono); color: var(--color-ink-muted)">{icon} {key}</span>'
            f'<span style="font-size: var(--text-note); line-height: var(--leading-note); font-weight: 500">{esc(t)}</span>{s}</article>')


def column(name, n, cards, c="var(--color-ink)"):
    return (f'<section style="display: flex; flex-direction: column; gap: 6px; box-sizing: border-box; width: 232px; flex: none; padding: 8px; border-radius: var(--radius-lg); border: 1px solid var(--color-border); background: var(--color-sidebar)">'
            f'<span style="display: flex; align-items: baseline; gap: 6px; padding: 2px 4px 4px"><b style="font-size: var(--text-note); color: {c}">{name}</b><span style="{CAP}">{n}</span></span>{"".join(cards)}</section>')


def board(sel="TENDR-1149"):
    cols = [
        column("Backlog", 4, [tcard("TENDR-1149", "Seitentest der Artikel wackelt unter Last", "Grill-Issue #3813", sel == "TENDR-1149"),
                              tcard("TENDR-1151", "Allergene im Export fehlen", "noch nicht auf GitHub"),
                              tcard("TENDR-1152", "Druckansicht Lieferschein", "", icon="🔖")]),
        column("Zu grillen", 3, [tcard("TENDR-415", "QR-Code im Kopplungsdialog anzeigen", "gegrillt ✓ · 4 Kinder", sel == "TENDR-415", "🔖"),
                                 tcard("TENDR-424", "Kassen-Sperre bei falschem Code", "gegrillt 2/7", icon="🔖")], "var(--color-warning)"),
        column("In Arbeit", 2, [tcard("TENDR-412", "Pairing-Code erzeugen und an der Kasse eingeben", "Kinder 4/7 gemergt · läuft", sel == "TENDR-412", "🔖"),
                                tcard("TENDR-409", "Bestellübersicht nach Status filtern", "Kinder 2/5 gemergt", icon="🔖")]),
    ]
    tabs_ = (f'<div role="radiogroup" style="box-sizing: border-box; display: inline-flex; padding: 2px; border-radius: var(--radius-md); background: var(--color-surface-raised); border: 1px solid var(--color-border)">'
             + "".join(f'<button role="radio" aria-checked="{str(x == "Tickets").lower()}" style="border: 0; font-family: var(--font-body); font-size: var(--text-body-sm); padding: 3px 10px; border-radius: var(--radius-sm); '
                       + ("background: var(--color-field); color: var(--color-ink); box-shadow: 0 0 0 1px var(--color-border)" if x == "Tickets" else "background: none; color: var(--color-ink-muted)")
                       + f'">{x}</button>' for x in ("Laufplan", "Tickets", "Versionen")) + "</div>")
    bar = (f'<div class="sc-bar" style="display: flex; align-items: center; gap: 10px; box-sizing: border-box; padding: 10px 14px; border-bottom: 1px solid var(--color-border); flex: none">'
           f'<span style="display: inline-flex; align-items: center; gap: 6px; padding: 4px 8px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-field); font-size: var(--text-body-sm)">tendr{ic(G.CHEVD, 12)}</span>{tabs_}</div>')
    filt = (f'<div style="display: flex; padding: 10px 14px 0"><span style="display: flex; align-items: center; gap: 8px; box-sizing: border-box; width: 560px; padding: 6px 10px; border: 1px solid var(--color-border); '
            f'border-radius: var(--radius-md); background: var(--color-field); {CAP}">{ic(SEARCH, 13)}Filtern: l:label @person s:story #nr</span></div>')
    return (f'<div class="sandcastle" style="display: flex; flex-direction: column; flex: 1; min-height: 0; background: var(--color-surface)">{bar}{filt}'
            f'<div style="display: flex; gap: 10px; flex: 1; min-height: 0; padding: 10px 14px 14px; overflow: hidden">{"".join(cols)}</div></div>')


def desktop(title_, aside, light=False, overlay=""):
    ds = ' data-design-system="hollr-light"' if light else ""
    return (f'<main data-artboard="{title_}"{ds} style="position: relative; display: flex; box-sizing: border-box; width: 1280px; height: 820px; overflow: hidden; background: var(--color-surface); color: var(--color-ink)">\n'
            f'{SIDEBAR}\n<section class="view" style="display: flex; flex-direction: column; flex: 1; min-width: 0; min-height: 0; overflow: hidden">\n{HOLLR_BAR}\n{board()}\n</section>\n{aside}\n{overlay}\n</main>')


def iphone(title_, sheet, light=False):
    ds = ' data-design-system="hollr-light"' if light else ""
    pb = (f'<div style="display: flex; flex-direction: column; gap: 8px; flex: 1; min-height: 0; padding: 2px 16px; overflow: hidden">'
          f'{tcard("TENDR-1149", "Seitentest der Artikel wackelt unter Last", "Grill-Issue #3813")}{tcard("TENDR-1151", "Allergene im Export fehlen")}</div>')
    return (f'<main data-artboard="{title_}"{ds} style="position: relative; display: flex; flex-direction: column; box-sizing: border-box; width: 390px; height: 844px; overflow: hidden; background: var(--color-surface); color: var(--color-ink)">\n'
            f'{IPH_STATUS}\n{IPH_NAV}\n{pb}\n{sheet}\n</main>')


# ---------------------------------------------------------------- popovers

def menu_box(left, top, title_, rows, w=300):
    return (f'<div role="menu" style="position: absolute; left: {left}px; top: {top}px; z-index: 8; display: flex; flex-direction: column; box-sizing: border-box; width: {w}px; padding: 6px; '
            f'border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-sidebar); box-shadow: var(--shadow-menu)">'
            f'<span style="padding: 4px 8px 6px; {CAP}">{title_}</span>{"".join(rows)}</div>')


def mrow(label, right="", icon=G.ARROW_R, disabled=False, c=None, active=False):
    st = "opacity: 0.45; text-decoration: line-through; " if disabled else ""
    bg = "background: var(--color-surface-raised); " if active else "background: none; "
    lead = f'<span style="display: inline-flex; color: {c or "var(--color-ink-muted)"}">{ic(icon, 14) if icon else dot(c)}</span>'
    return (f'<button role="menuitem" style="display: flex; align-items: center; gap: 10px; padding: 7px 8px; border: 0; border-radius: var(--radius-md); {bg}{st}'
            f'font-family: var(--font-body); font-size: var(--text-note); color: var(--color-ink); text-align: left">{lead}<span style="flex: 1; white-space: nowrap">{label}</span>'
            f'<span style="{CAP}">{right}</span></button>')


def co_btn(open_=False):
    """„Auschecken“ on an open PR's row: opens the machines menu."""
    ring = f"; box-shadow: 0 0 0 3px {wash('var(--color-brand)', 30)}; border-color: var(--color-brand)" if open_ else ""
    return (f'<button aria-haspopup="menu" aria-expanded="{"true" if open_ else "false"}" title="Branch als Worktree auf einem Rechner öffnen" style="display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; '
            f'border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface-raised); color: var(--color-ink); font-family: var(--font-body); '
            f'font-size: var(--text-caption); white-space: nowrap{ring}">{ic(FORK, 12)}Auschecken</button>')


def co_row(machine, act, hint="", c="var(--color-live)", disabled=False, active=False):
    """A machine in the „Auschecken auf …“ menu: dot, name, what is there, what a click does."""
    st = "opacity: 0.45; " if disabled else ""
    bg = "background: var(--color-surface-raised); " if active else "background: none; "
    h_ = f'<span style="{CAP}">{hint}</span>' if hint else ""
    a = (f'<span style="{CAP}">{act}</span>' if disabled else
         f'<span style="color: var(--color-brand); font-size: var(--text-body-sm); font-weight: 600; white-space: nowrap">{act}</span>')
    return (f'<button role="menuitem" style="display: flex; align-items: center; gap: 10px; padding: 7px 8px; border: 0; border-radius: var(--radius-md); {bg}{st}'
            f'font-family: var(--font-body); font-size: var(--text-note); color: var(--color-ink); text-align: left">{dot(c)}'
            f'<span style="display: flex; flex-direction: column; flex: 1; min-width: 0"><span style="white-space: nowrap">{machine}</span>{h_}</span>{a}</button>')


# ---------------------------------------------------------------- frames

def t1149_head(phone=False, status="Backlog", cat="new", open_=False):
    return [head("🐞 TENDR-1149", "Bug", "JIRA", phone) + title("Seitentest der Artikel wackelt unter Last: „Übernehmen“ wird geklickt, solange der Knopf gesperrt ist", phone)
            + meta(status_btn(status, cat, open_), avatar(None), f'<span style="color: var(--color-ink-muted); font-size: var(--text-body-sm)">⚡ Bugs <span style="color: var(--color-ink-dim)">TENDR-663</span></span>')
            + labels()]


def gh_1149(grill_state="offen"):
    return section("Auf GitHub", "noch keine Story", gh_row("#3813", "Seitentest der Artikel wackelt unter Last: \\u201eÜbernehmen\\u201c …", pill(grill_state, "var(--color-success)"), "Grill"))


def frame_start():
    return desktop("Ticket-Details · nicht gegrillt", panel(t1149_head() + [lifecycle("start"), gh_1149(), quiet_ok(), tabs("Beschreibung", 0), desc(DESC_1149)]))


def frame_grill(light=False):
    t = "Ticket-Details · Grill läuft" + (" (hell)" if light else "")
    return desktop(t, panel(t1149_head() + [lifecycle("grill"), gh_1149(), quiet_ok(), tabs("Beschreibung", 0), desc(DESC_1149)], light_shadow=light), light)


def head415(phone=False):
    return [head("🔖 TENDR-415", "Story", "JIRA", phone) + title("QR-Code im Kopplungsdialog anzeigen", phone)
            + meta(status_btn("Selected for Development", "new"), avatar("Martin Lul"), f'<span style="color: var(--color-ink-muted); font-size: var(--text-body-sm)">⚡ Kopplung</span>')
            + labels("kasse", "admin")]


def gh_415():
    off = pill("offen")
    items = (gh_row("#3801", "Grill: QR-Code im Kopplungsdialog", pill("geschlossen", "var(--color-hue-purple)"), "Grill", dim=True)
             + gh_row("#3814", "QR-Code im Kopplungsdialog anzeigen", off, "Story")
             + "".join(gh_row(f"#{n}", f"QR-Teil {i + 1}", off) for i, n in enumerate((460, 461, 462, 463))))
    return section("Auf GitHub", "Kinder 0/4 gemergt", items)


def frame_ready():
    rows = [mrow("workr · Spur 1", "läuft · 1 wartend", c="var(--color-status-working)", icon=None),
            mrow("workr · Spur 2", "läuft", c="var(--color-status-working)", icon=None, active=True),
            mrow("mac-mini", "wartet auf dich", c="var(--color-status-waiting)", icon=None),
            mrow("build-01", "frei – startet sofort", c="var(--color-live)", icon=None),
            mrow("alt-mac", "nicht eingerichtet", c="var(--color-ink-dim)", icon=None, disabled=True)]
    pop = menu_box(866, 300, "Einplanen am Ende von …", rows, 310)
    return desktop("Ticket-Details · Einplanen", panel(head415() + [lifecycle("ready"), gh_415(), quiet_ok(), tabs("Beschreibung", 2), desc(["Beim Koppeln zeigt der Dialog zusätzlich einen QR-Code, den die Kasse scannt."])]), overlay=pop)


def head412(phone=False, status="In Arbeit", open_=False):
    return [head("🔖 TENDR-412", "Story", "JIRA", phone) + title("Pairing-Code erzeugen und an der Kasse eingeben", phone)
            + meta(status_btn(status, "indeterminate", open_), avatar("Martin Lul"), f'<span style="color: var(--color-ink-muted); font-size: var(--text-body-sm)">⚡ Kopplung</span>')
            + labels("kasse")]


def kids412(drift=False):
    W = "var(--color-status-working)"
    items = (gh_row("#3814", "Pairing-Code erzeugen und an der Kasse eingeben", pill("offen"), "Story")
             + gh_row("#421", "Code erzeugen und speichern", pill("Implementer · workr", W, HAMMER), hl=W)
             + gh_row("#422", "Code-Eingabe im Kassendialog", pill("Review · workr", "var(--color-hue-cyan)", SEARCH), hl=W)
             + gh_row("#425", "Gerät nach Kopplung umbenennen", pill("wartet auf #421"))
             + gh_row("#418", "Pairing-Tabelle anlegen (Migration)", pill("✓ gemergt", "var(--color-success)"), dim=True)
             + gh_row("#417", "Geräte-Liste im Admin", pill("✓ gemergt", "var(--color-success)"), dim=True))
    return section("Auf GitHub", "Kinder 4/7 gemergt · nicht in main", items + f'<li style="padding: 2px 10px; {CAP}">+ 2 weitere gemergt</li>')


def frame_running():
    return desktop("Ticket-Details · Läuft im Plan", panel(head412() + [lifecycle("running"), kids412(), quiet_ok(), tabs("Kommentare", 3), comment("Martin Lul", "vor 3 Std.", "Bitte den Code 10 Minuten gültig lassen, nicht 5."), comment("lul-workr", "vor 2 Std.", "Grill fertig: Story #3814 mit 7 Kindern."), composer()]))


def frame_planned():
    return desktop("Ticket-Details · Eingeplant", panel([head("🔖 TENDR-414", "Story", "JIRA") + title("Rate-Limit für die Code-Eingabe")
                                                       + meta(status_btn("Selected for Development", "new"), avatar(None)) + labels()]
                                                      + [lifecycle("planned"), section("Auf GitHub", "Kinder 0/2 gemergt", gh_row("#3815", "Rate-Limit für die Code-Eingabe", pill("offen"), "Story") + gh_row("#443", "Limiter-Middleware", pill("wartet · workr")) + gh_row("#444", "Fehlermeldung im Kassendialog", pill("wartet · workr"))), quiet_ok(), tabs("Beschreibung", 0)]))


def frame_drift():
    rows = [mrow("Selected for Development", "", icon=G.ARROW_R),
            mrow("Testing", "von Sandcastle erwartet", icon=G.ARROW_R, c="var(--color-warning)", active=True),
            mrow("Kundenfreigabe", "", icon=G.ARROW_R),
            mrow("Done", "", icon=G.ARROW_R, c="var(--color-success)")]
    pop = menu_box(876, 172, "Zustand in JIRA wechseln", rows, 300)
    built = (gh_row("#3814", "Pairing-Code erzeugen und an der Kasse eingeben", pill("offen"), "Story")
             + "".join(gh_row(f"#{n}", t, pill("✓ gemergt", "var(--color-success)"), dim=True) for n, t in ((421, "Code erzeugen und speichern"), (422, "Code-Eingabe im Kassendialog"), (425, "Gerät nach Kopplung umbenennen"))))
    prs = pr_row(3820, "TENDR-412 Pairing-Code", "gemergt", meta=" · gemergt vor 2 Std.")
    return desktop("Ticket-Details · Abweichung und Zustand", panel(head412(open_=True) + [drift_banner(), lifecycle("built"), section("Auf GitHub", "Kinder 7/7 gemergt · in main", built), section("Pull Requests", "1", prs)]), overlay=pop)


def frame_checkout():
    branch = "feature/TENDR-1153-schnellerfassung"
    rows = [co_row("workr", "Öffnen", "schon ausgecheckt", active=True),
            co_row("mac-mini", "Auschecken"),
            co_row("build-01", "offline", c="var(--color-ink-dim)", disabled=True),
            f'<span style="padding: 6px 8px 2px; {CAP}">Neu: Worktree vom Stand auf origin, .env kopiert, Installation startet im Space.</span>']
    title_ = f'Auschecken auf …<br><span style="font-family: var(--font-mono); white-space: nowrap">{branch}</span>'
    pop = menu_box(962, 604, title_, rows, 310)
    hd = [head("🔖 TENDR-1153", "Story", "JIRA") + title("Schnellerfassung: Artikel per Scan in die Bestellung übernehmen")
          + meta(status_btn("In Arbeit", "indeterminate"), avatar("Martin Lul"), f'<span style="color: var(--color-ink-muted); font-size: var(--text-body-sm)">⚡ Bestellung</span>')
          + labels("kasse")]
    gh = section("Auf GitHub", "Kinder 1/2 gemergt", gh_row("#3985", "Schnellerfassung per Scan", pill("offen"), "Story")
                 + gh_row("#3986", "Scan-Endpunkt", pill("✓ gemergt", "var(--color-success)"), dim=True)
                 + gh_row("#3987", "Schnellerfassung im Bestelldialog", pill("Review · workr", "var(--color-hue-cyan)", SEARCH)))
    prs = (pr_row(3990, "TENDR-1153 Schnellerfassung im Bestelldialog", "Entwurf", ci="run", branch=branch, act=co_btn(True))
           + pr_row(3962, "TENDR-1153 Scan-Endpunkt", "gemergt", branch="feature/TENDR-1153-scan-endpunkt", meta=" · gemergt vor 1 Tag"))
    return desktop("Ticket-Details · Auschecken", panel(hd + [lifecycle("running"), gh, section("Pull Requests", "2", prs), quiet_ok(), tabs("Beschreibung", 0)]), overlay=pop)


def frame_issue(phone=False):
    W = "var(--color-status-working)"
    hd = (head("#421", pill("offen", "var(--color-success)"), "GitHub", phone) + title("Code erzeugen und speichern", phone)
          + meta(f'<a href="#" style="color: var(--color-ink-muted); font-size: var(--text-body-sm); text-decoration: none">Story <span style="font-family: var(--font-mono)">#3814</span></a>',
                 f'<a href="#" title="Ticket öffnen" style="color: var(--color-link); font: 12px var(--font-mono); text-decoration: none">TENDR-412</a>')
          + labels("Sandcastle"))
    run = card(card_title("Im Lauf auf workr · Spur 1", pill("Implementer · 6 Min.", W, HAMMER))
               + row(dot("var(--color-hue-pink)"), f'<span style="font: 12px var(--font-mono)">TENDR-412-pairing-code</span>', '<span style="flex: 1"></span>', f'<span style="{CAP}">mit #422 #425</span>')
               + row(btn("secondary", "Log Implementer ●", G.LOG, big=phone), btn("secondary", "Log Review", G.LOG, big=phone), wrap=True), W)
    prs = section("Pull Requests", "1", pr_row(3820, "TENDR-412 Pairing-Code", "Entwurf", "run", meta=" · Review offen"))
    blk = (f'<section style="display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border-radius: var(--radius-lg); background: {wash("var(--color-warning)", 9)}; border: 1px solid {wash("var(--color-warning)", 45)}">'
           f'<span style="display: flex; align-items: center; gap: 6px; color: var(--color-warning); font-size: var(--text-note); font-weight: 600">{ic(G.LOCK, 13)}Blockiert von <a href="#" style="color: var(--color-link); font-family: var(--font-mono)">#418</a></span>'
           f'<span style="{CAP}">Der Agent startet erst, wenn #418 geschlossen ist.</span></section>')
    rest = [run, prs, tabs("Beschreibung", 1, phone), desc(["Erzeugt einen 6-stelligen Code, speichert ihn mit Ablaufzeit in der Pairing-Tabelle."])]
    if phone:
        return iphone("iPhone · Issue-Details", panel([hd] + rest, phone=True, top=96))
    return desktop("Issue-Details · Kind im Lauf", panel([hd] + rest[:1] + [blk] + rest[1:]))


def frame_iphone_ticket(light=False):
    t = "iPhone · Ticket-Details" + (" (hell)" if light else "")
    return iphone(t, panel(t1149_head(True) + [lifecycle("grill", True), gh_1149(), quiet_ok(), tabs("Beschreibung", 0, True)], phone=True, top=96), light)


def frame_iphone_start():
    return iphone("iPhone · Ticket-Details · nicht gegrillt", panel(t1149_head(True) + [lifecycle("start", True), gh_1149(), tabs("Beschreibung", 0, True)], phone=True, top=96))


def keep_ids(name, src):
    """Parts unchanged since Recto numbered them (page head, frames) keep their data-node-ids (the page as Recto knows it)."""
    try:
        old = open(f"{PAGES}/{name}.html").read()
    except FileNotFoundError:
        return src
    frame = re.compile(r'<main data-artboard="([^"]*)".*?</main>', re.S)
    kept = {m.group(1): m.group(0) for m in frame.finditer(old)}
    src = frame.sub(lambda m: kept[m.group(1)] if m.group(1) in kept and strip(kept[m.group(1)]) == m.group(0) else m.group(0), src)
    old_head, new_head = old.split("<main ", 1)[0], src.split("<main ", 1)[0]
    return old_head + src[len(new_head):] if strip(old_head) == new_head else src


def page(title_, frames):
    body = "\n".join(frames)
    return (f'<!doctype html>\n<html lang="de">\n<head>\n<meta charset="utf-8">\n<title>{title_}</title>\n<link rel="stylesheet" href="../theme.css">\n</head>\n'
            f'<body style="margin: 0; font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body); color: var(--color-ink); background: var(--color-surface)">\n{body}\n</body>\n</html>\n')


if __name__ == "__main__":
    which = sys.argv[1] if len(sys.argv) > 1 else "all"
    p1 = page("Hollr · Sandcastle · Ticket-Details", [frame_start(), frame_grill(), frame_grill(True), frame_ready(), frame_running()])
    p2 = page("Hollr · Sandcastle · Ticket-Details 2", [frame_drift(), frame_planned(), frame_issue(), frame_iphone_ticket(), frame_iphone_start(), frame_issue(True), frame_checkout()])
    for name, src in (("sandcastle-details", p1), ("sandcastle-details-2", p2)):
        if which in ("all", name):
            src = keep_ids(name, src)
            print(name, len(src.encode()))
            if "--dry" not in sys.argv:
                open(f"{PAGES}/{name}.html", "w").write(src)
