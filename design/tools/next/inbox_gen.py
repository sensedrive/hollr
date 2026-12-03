"""Hollr Next · Inbox, Übersicht, Alle Sitzungen → pages/next-inbox.html + pages/next-inbox-2.html"""
import sys
sys.path.insert(0, "/tmp/hollr-next")
from next_kit import *  # noqa

ROOT = "/Users/martin/projects/hollr/design/pages/"
HUES = {"hollr": "--color-hue-purple", "tendr": "--color-hue-cyan", "magicfink": "--color-hue-pink", "dotfiles": "--color-hue-green"}
MONO = "font-family: var(--font-mono)"
DIM = "color: var(--color-ink-dim)"
MUTED = "color: var(--color-ink-muted)"


def wash(var, pct=14):
    return f"color-mix(in srgb, var({var}) {pct}%, transparent)"


def space_chip(name, machine=None):
    m = f'<span style="{DIM}">{machine} ·</span>' if machine else ""
    return (f'<span style="display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; font-size: var(--text-body-sm); {MUTED}">{m}'
            f'<span style="width: 3px; height: 11px; border-radius: 2px; background: var({HUES[name]})"></span>{name}</span>')


def branch(name):
    return (f'<span style="display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; font-size: var(--text-body-sm); {DIM}; {MONO}">'
            f'{ic("branch", 12)}{name}</span>')


def h1(title, sub="", right=""):
    return (f'<div style="display: flex; align-items: flex-end; gap: 16px; margin: 0 0 18px">'
            f'<div style="flex: 1; min-width: 0"><h1 style="margin: 0; font-size: var(--text-display); line-height: var(--leading-display); '
            f'letter-spacing: var(--tracking-display); font-weight: 650">{title}</h1>'
            + (f'<div style="margin-top: 6px; font-size: var(--text-note); color: var(--color-ink-muted)">{sub}</div>' if sub else "") + '</div>'
            f'<div style="display: flex; align-items: center; gap: 8px">{right}</div></div>')


def segmented(items, sel=0, small=False):
    h = 26 if small else 30
    segs = "".join(
        f'<span style="display: inline-flex; align-items: center; gap: 6px; height: {h - 4}px; padding: 0 11px; border-radius: var(--radius-pill); '
        + ("background: var(--color-elevated); box-shadow: var(--shadow-card); color: var(--color-ink);" if i == sel else "color: var(--color-ink-muted);")
        + f' font-size: var(--text-body-sm); font-weight: 500; white-space: nowrap">{t}</span>' for i, t in enumerate(items))
    return f'<span style="display: inline-flex; align-items: center; gap: 2px; height: {h}px; padding: 0 2px; border-radius: var(--radius-pill); background: var(--color-field); flex: none">{segs}</span>'


def kbd(k):
    return (f'<span style="display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 4px; box-sizing: border-box; '
            f'border-radius: 5px; box-shadow: inset 0 0 0 1px var(--color-border-strong); font: 600 11px/1 var(--font-mono); {DIM}">{k}</span>')


def bar(pct, var, h=4, w="100%"):
    return (f'<span style="display: block; width: {w}; height: {h}px; border-radius: {h}px; background: var(--color-wash); overflow: hidden">'
            f'<span style="display: block; width: {pct}%; height: 100%; border-radius: {h}px; background: var({var})"></span></span>')


def lim_var(pct):
    return "--color-danger" if pct >= 95 else "--color-warning" if pct >= 80 else "--color-success"


# ------------------------------------------------------------------ inbox cards

def card_head(agent, title, space, br, when, tag, machine="workr"):
    return (f'<div style="display: flex; align-items: center; gap: 10px">{badge(agent)}'
            f'<div style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; white-space: nowrap; overflow: hidden">'
            f'<b style="font-size: var(--text-subheading); font-weight: 600">{title}</b>{space_chip(space, machine)}{branch(br)}</div>'
            f'{tag}<span style="font-size: var(--text-body-sm); {DIM}; white-space: nowrap">{when}</span></div>')


def ibox(head, body, glow=None, style=""):
    g = f"box-shadow: var(--glow-{glow}), var(--shadow-card); background: color-mix(in srgb, var(--color-status-{glow}) 5%, var(--color-surface-raised));" if glow else ""
    return card(f'{head}<div style="padding-left: 34px; margin-top: 8px">{body}</div>', f"padding: 14px 18px; {g} {style}")


def choice(n, text, rec=False, sel=False):
    r = f'<span style="font-size: 11px; font-weight: 600; color: var(--color-brand)">empfohlen</span>' if rec else ""
    st = ("background: var(--color-accent); box-shadow: inset 0 0 0 1px var(--color-brand);" if sel
          else "background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border);")
    return (f'<span style="display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 12px 0 8px; border-radius: var(--radius-md); {st} '
            f'font-size: var(--text-note); font-weight: 500; white-space: nowrap">{kbd(n)}{text}{r}</span>')


def q_card(glow=True):
    body = (
        '<div style="font-size: var(--text-body); line-height: 1.5">Soll die Seitenleiste als gemeinsames <b style="font-weight: 600">Fragment</b> abgelegt '
        'oder in jede der 14 Seiten kopiert werden?</div>'
        '<div style="display: flex; align-items: center; gap: 8px; margin-top: 12px">'
        f'{choice("1", "Als Fragment ablegen", rec=True)}{choice("2", "In jede Seite kopieren")}'
        f'<span style="flex: 1; display: inline-flex; align-items: center; gap: 8px; min-width: 0; height: 32px; padding: 0 10px; border-radius: var(--radius-md); white-space: nowrap; '
        f'{DIM}; font-size: var(--text-note)">{ic("message", 14)}Eigene Antwort …</span></div>')
    return ibox(card_head("claude", "Recto-Export", "hollr", "recto-pages", "vor 3 Min.", pill("fragt", "waiting", True)), body, "waiting" if glow else None)


def perm_card():
    body = (
        f'<div style="padding: 9px 12px; border-radius: var(--radius-md); background: var(--color-field); {MONO}; font-size: var(--text-body-sm); '
        f'display: flex; gap: 8px"><span style="{DIM}">$</span><span>bun run db:migrate --env staging</span>'
        f'<span style="flex: 1"></span><span style="font-family: var(--font-body); {DIM}">Migration auf staging</span></div>'
        f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 12px">{btn("Erlauben", "primary", "check")}'
        f'{btn("Immer erlauben in tendr", "secondary")}{btn("Ablehnen", "danger")}<span style="flex: 1"></span>'
        f'<span style="display: inline-flex; gap: 6px; align-items: center; font-size: 11px; {DIM}">{kbd("⌘⏎")} freigeben</span></div>')
    return ibox(card_head("omp", "TENDR-412 Pairing-Code", "tendr", "TENDR-412-pairing", "vor 5 Min.", pill("Freigabe", "waiting", True)), body)


def diffbar(add, rem):
    blocks = "".join(f'<span style="width: 7px; height: 7px; border-radius: 2px; background: var({c})"></span>'
                     for c in ["--color-success"] * 3 + ["--color-danger"] + ["--color-wash"])
    return (f'<span style="display: inline-flex; align-items: center; gap: 8px; {MONO}; font-size: var(--text-body-sm)">'
            f'<span style="color: var(--color-success)">+{add}</span><span style="color: var(--color-danger)">−{rem}</span>'
            f'<span style="display: inline-flex; gap: 2px">{blocks}</span></span>')


def done_card(compact=False):
    files = "".join(f'<span style="height: 22px; padding: 0 8px; display: inline-flex; align-items: center; border-radius: 6px; background: var(--color-field); white-space: nowrap; '
                    f'{MONO}; font-size: 11px; {MUTED}">{f}</span>' for f in ["CardGrid.svelte", "+5"])
    body = (
        '<div style="font-size: var(--text-body); line-height: 1.5">Kartenansicht nutzt jetzt das Raster aus DESIGN.md. '
        '<span style="color: var(--color-success); font-weight: 500">14 Tests grün ✓</span></div>'
        f'<div style="display: flex; align-items: center; gap: 12px; margin-top: 10px">{diffbar(184, 52)}'
        f'<span style="font-size: var(--text-body-sm); {DIM}; white-space: nowrap">6 Dateien · 2 Commits</span><span style="display: inline-flex; gap: 4px">{files}</span>'
        f'<span style="flex: 1"></span>{btn("", "ghost", "check", True)}{btn("Ansehen", "secondary", "eye", True)}</div>')
    return ibox(card_head("codex", "Kartenansicht", "magicfink", "main", "vor 8 Min.", pill("fertig", "result", True)), body)


def fail_card():
    body = (
        f'<div style="padding: 8px 12px; border-radius: var(--radius-md); background: {wash("--color-danger", 9)}; {MONO}; font-size: var(--text-body-sm); line-height: 1.6">'
        f'<span style="color: var(--color-danger)">✕ usage.test.ts › pooled() rundet 7d auf</span><span style="{MUTED}"> · Expected 71, Received 70.6</span></div>'
        f'<div style="display: flex; align-items: center; gap: 10px; margin-top: 10px; font-size: var(--text-note)"><span style="white-space: nowrap">17 von 18 grün</span>'
        f'<span style="width: 90px">{bar(94, "--color-success", 4)}</span><span style="flex: 1"></span>'
        f'{btn("Log", "ghost", "terminal", True)}{btn("Reparieren lassen", "secondary", "sparkles", True)}</div>')
    return ibox(card_head("omp", "Dashboard-Limits", "hollr", "main", "vor 14 Min.", pill("Tests rot", "danger", True)), body)


def folded(agent, title, space, line, tone, tag, when):
    return (f'<div style="display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 14px; border-radius: var(--radius-row); background: var(--color-surface-raised)">'
            f'{badge(agent, 22)}<b style="font-size: var(--text-note); font-weight: 600; white-space: nowrap">{title}</b>{space_chip(space)}'
            f'<span style="flex: 1; min-width: 0; font-size: var(--text-note); {MUTED}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{line}</span>'
            f'{pill(tag, tone, True)}<span style="font-size: var(--text-body-sm); {DIM}; white-space: nowrap">{when}</span></div>')


# ------------------------------------------------------------------ rail

RUNNING = [
    ("omp", "Dashboard-Limits", "hollr", "Tests für pooled() schreiben", 4, 7, "12 Min."),
    ("codex", "Inbox-Sync", "hollr", "src/lib/inbox.ts lesen", 2, 5, "4 Min."),
    ("omp", "TENDR-412 Pairing-Code", "tendr", "Migration vorbereiten", 6, 9, "42 Min."),
    ("shell", "cargo build --release", "hollr", "workr · 1.204 / 1.890 Crates", 64, 100, "6 Min."),
]


def run_row(agent, title, space, line, a, b, t, show_line=True):
    pct = int(a / b * 100)
    l2 = (f'<span style="font-size: var(--text-body-sm); {DIM}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{line}</span>' if show_line else "")
    frac = f"{a}/{b}" if b != 100 else f"{a} %"
    return (f'<div style="display: flex; align-items: center; gap: 10px; min-height: 46px; padding: 4px 10px; border-radius: var(--radius-row)">'
            f'{badge(agent, 22)}<div style="flex: 1; min-width: 0; display: grid">'
            f'<span style="display: flex; align-items: center; gap: 7px; white-space: nowrap; overflow: hidden"><b style="font-size: var(--text-note); font-weight: 600; overflow: hidden; text-overflow: ellipsis">{title}</b>'
            f'<span style="width: 3px; height: 10px; border-radius: 2px; background: var({HUES[space]}); flex: none"></span></span>{l2}</div>'
            f'<div style="display: grid; justify-items: end; gap: 4px; width: 52px; flex: none">'
            f'<span style="font: 500 11px/1 var(--font-mono); {MUTED}">{frac}</span>{bar(pct, "--color-status-working", 3)}</div></div>')


def limits_mini():
    def prov(name, a, b):
        def one(lbl, p):
            return (f'<div style="display: grid; gap: 4px; flex: 1"><span style="display: flex; justify-content: space-between; font-size: 11px">'
                    f'<span style="{DIM}">{lbl}</span><b style="font-weight: 600; color: var({lim_var(p)})">{p} %</b></span>{bar(p, lim_var(p), 4)}</div>')
        return (f'<div style="display: flex; align-items: center; gap: 12px"><span style="width: 58px; font-size: var(--text-note); font-weight: 500">{name}</span>'
                f'{one("5 h", a)}{one("Woche", b)}</div>')
    return card(f'<div style="display: grid; gap: 12px">{prov("ChatGPT", 12, 71)}{prov("Claude", 34, 82)}</div>'
                f'<div style="margin-top: 12px; font-size: var(--text-body-sm); {DIM}">Claude Woche: zurückgesetzt in 1 T. 4 Std.</div>', "padding: 14px 16px")


def today_stats():
    def st(n, l):
        return (f'<div style="display: grid; gap: 2px"><b style="font-size: var(--text-title); font-weight: 650; letter-spacing: -0.2px">{n}</b>'
                f'<span style="font-size: var(--text-body-sm); {DIM}">{l}</span></div>')
    return f'<div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; padding: 0 10px">{st("7", "Ergebnisse")}{st("23", "Commits")}{st("4:12 h", "Agent-Zeit")}</div>'


def rail(n_running=4):
    rows = "".join(run_row(*r) for r in RUNNING[:n_running])
    return (f'<div style="width: 312px; flex: none; display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 26px">'
            f'<div>{caption("Läuft gerade · " + str(n_running), "Alle Sitzungen")}<div style="display: grid; gap: 2px; margin: 0 -10px">{rows}</div></div>'
            f'<div>{caption("Limits", "Nutzung →")}{limits_mini()}</div>'
            f'<div>{caption("Heute")}<div style="margin: 0 -10px">{today_stats()}</div></div></div>')


INBOX_ACTIONS = btn("", "ghost", "filter") + btn("", "ghost", "bell") + btn("Neue Sitzung", "primary", "plus")


def inbox_head():
    return h1("Inbox", f'<span style="color: var(--color-status-waiting); font-weight: 500">2 warten auf dich</span> · 2 neue Ergebnisse · 4 laufen',
              segmented(["Alle", "Fragen", "Freigaben", "Ergebnisse"]) + btn("", "ghost", "check-circle"))


def inbox_main(theme_note=""):
    left = (f'<div style="flex: 1; min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 12px">'
            f'{caption("Wartet auf dich · 2", kbd("1") + " " + kbd("2") + " antworten")}{q_card()}{perm_card()}'
            f'<div style="height: 0"></div>{caption("Neu · 2")}{done_card()}{fail_card()}</div>')
    return (f'<div style="padding: 16px 28px 28px">{inbox_head()}'
            f'<div style="display: flex; gap: 32px">{left}{rail()}</div></div>')


def frame_inbox(theme="hollr-next", title="Inbox · Standard"):
    return desktop(title, inbox_main(), nav="inbox", crumbs="", actions=INBOX_ACTIONS, theme=theme)


def frame_answer():
    ctx = (f'<div style="padding: 12px 14px; border-radius: var(--radius-md); background: var(--color-field); font-size: var(--text-note); line-height: 1.55; {MUTED}">'
           f'<div style="display: flex; align-items: center; gap: 6px; font-size: 11px; {DIM}; margin-bottom: 4px">{ic("message", 12)}Claude · zuletzt</div>'
           'Ich habe 14 Seiten gefunden, die dieselbe Seitenleiste enthalten (je ~180 Zeilen). Recto kann Fragmente per '
           f'<span style="{MONO}; color: var(--color-ink)">data-recto-include</span> einbinden – dann ändert sich die Leiste an einer Stelle.</div>')

    def opt(n, title, desc, sel=False, rec=False):
        st = ("background: var(--color-accent); box-shadow: inset 0 0 0 1.5px var(--color-brand);" if sel
              else "background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border);")
        radio = (f'<span style="display: block; width: 18px; height: 18px; border-radius: 50%; flex: none; box-sizing: border-box; '
                 + ("border: 5px solid var(--color-brand); background: var(--color-on-brand)" if sel else "border: 1.5px solid var(--color-border-strong)")
                 + '"></span>')
        r = pill("empfohlen", "brand") if rec else ""
        return (f'<div style="display: flex; gap: 12px; align-items: flex-start; padding: 12px 14px; border-radius: var(--radius-row); {st}">'
                f'<span style="padding-top: 1px">{radio}</span><div style="flex: 1; display: grid; gap: 3px">'
                f'<span style="display: flex; align-items: center; gap: 8px; font-size: var(--text-body); font-weight: 600">{title}{r}</span>'
                f'<span style="font-size: var(--text-note); {MUTED}; line-height: 1.5">{desc}</span></div>{kbd(n)}</div>')

    field = (f'<div style="display: flex; align-items: center; gap: 10px; height: 40px; padding: 0 6px 0 12px; border-radius: var(--radius-md); background: var(--color-field); '
             f'box-shadow: inset 0 0 0 1px var(--color-brand), 0 0 0 3px var(--color-accent); font-size: var(--text-body)">'
             f'<span style="flex: 1">Fragment, aber den Live-Orb unten in der Leiste lassen<span style="display: inline-block; width: 1.5px; height: 16px; margin-left: 1px; vertical-align: -3px; background: var(--color-brand)"></span></span>'
             f'{btn("", "ghost", "mic", True)}</div>')
    DESC1 = f'<span style="{MONO}">pages/_fragments/sidebar.html</span>, jede Seite bindet es ein. Eine Stelle zum Ändern.'
    body = (f'{ctx}<div style="font-size: var(--text-subheading); font-weight: 600; line-height: 1.45; margin: 14px 0 10px">Soll die Seitenleiste als gemeinsames Fragment abgelegt '
            'oder in jede der 14 Seiten kopiert werden?</div>'
            f'<div style="display: grid; gap: 8px">'
            f'{opt("1", "Als Fragment ablegen", DESC1, True, True)}'
            f'{opt("2", "In jede Seite kopieren", "14 eigenständige Kopien, frei pro Seite editierbar – Änderungen später 14 ×.")}</div>'
            f'<div style="margin-top: 12px">{field}</div>'
            f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 12px">'
            f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: var(--text-body-sm); {DIM}">{kbd("1")}{kbd("2")} wählen · {kbd("⌘⏎")} senden · {kbd("esc")} schließen</span>'
            f'<span style="flex: 1"></span>{btn("Im Chat öffnen", "ghost", "external")}{btn("Antworten", "primary", "send")}</div>')
    top = ibox(card_head("claude", "Recto-Export", "hollr", "recto-pages", "vor 3 Min.", pill("fragt", "waiting", True)), body, "waiting")
    rest = (folded("omp", "TENDR-412 Pairing-Code", "tendr", "Freigabe: bun run db:migrate --env staging", "waiting", "Freigabe", "5 Min.")
            + folded("codex", "Kartenansicht", "magicfink", "+184 −52 · 14 Tests grün", "result", "fertig", "8 Min.")
            + folded("omp", "Dashboard-Limits", "hollr", "17/18 Tests · pooled() rundet 7d auf", "danger", "Tests rot", "14 Min."))
    left = (f'<div style="flex: 1; min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 8px">'
            f'{caption("Wartet auf dich · 2", kbd("1") + " " + kbd("2") + " antworten")}{top}<div style="height: 6px"></div>{rest}</div>')
    main = f'<div style="padding: 16px 28px 28px">{inbox_head()}<div style="display: flex; gap: 32px">{left}{rail(3)}</div></div>'
    return desktop("Inbox · Frage beantworten", main, nav="inbox", actions=INBOX_ACTIONS)


def frame_empty():
    halo = ('<div style="position: relative; width: 132px; height: 132px; margin: 0 auto">'
            f'<span style="position: absolute; inset: 0; border-radius: 50%; background: radial-gradient(circle, {wash("--color-success", 22)}, transparent 70%)"></span>'
            f'<span style="position: absolute; inset: 26px; border-radius: 50%; background: {wash("--color-success", 14)}; box-shadow: inset 0 0 0 1px {wash("--color-success", 35)}; '
            f'display: flex; align-items: center; justify-content: center; color: var(--color-success)">{ic("check", 40, stroke=2.2)}</span></div>')
    hero = (f'<div style="text-align: center; padding-top: 40px">{halo}'
            '<h2 style="margin: 18px 0 6px; font-size: var(--text-heading); font-weight: 650; letter-spacing: -0.3px">Alles erledigt</h2>'
            f'<p style="margin: 0; font-size: var(--text-body); {MUTED}">Kein Agent wartet auf dich. Zuletzt beantwortet: <b style="font-weight: 600; color: var(--color-ink)">Recto-Export</b> vor 2 Min.</p>'
            f'<div style="display: flex; justify-content: center; gap: 8px; margin-top: 20px">{btn("Neue Sitzung", "primary", "plus")}{btn("Live starten", "secondary", "mic")}</div></div>')
    rows = "".join(run_row(*r) for r in RUNNING[:3])
    below = (f'<div style="width: 560px; margin: 44px auto 0; display: grid; gap: 28px">'
             f'<div>{caption("Läuft gerade · 3", "Ich melde mich, wenn jemand fragt")}<div style="margin: 0 -10px">{rows}</div></div>'
             f'<div>{caption("Heute")}<div style="margin: 0 -10px">{today_stats()}</div></div></div>')
    main = f'<div style="padding: 16px 28px 28px">{h1("Inbox", "Nichts offen · 3 laufen", segmented(["Alle", "Fragen", "Freigaben", "Ergebnisse"]))}{hero}{below}</div>'
    return desktop("Inbox · leer", main, nav="inbox", actions=INBOX_ACTIONS, inbox_count=0)


def skel(w, h=12, r=6):
    return f'<span style="display: block; width: {w}; height: {h}px; border-radius: {r}px; background: var(--color-wash)"></span>'


def frame_loading():
    def sk_card(glow=False):
        g = "background: linear-gradient(100deg, var(--color-surface-raised) 30%, color-mix(in srgb, var(--color-ink) 5%, var(--color-surface-raised)) 50%, var(--color-surface-raised) 70%);"
        return card('<div style="display: flex; gap: 10px; align-items: center">' + skel("24px", 24, 8) + skel("160px", 14) + skel("70px", 12)
                    + '<span style="flex: 1"></span>' + skel("54px", 12) + '</div>'
                    + '<div style="padding-left: 34px; margin-top: 14px; display: grid; gap: 9px">' + skel("92%") + skel("64%")
                    + '<div style="display: flex; gap: 8px; margin-top: 6px">' + skel("150px", 32, 10) + skel("150px", 32, 10) + '</div></div>', f"padding: 16px 18px; {g if glow else ''}")

    def mrow(ini, name, state, tone):
        return (f'<div style="display: flex; align-items: center; gap: 10px; height: 36px">'
                f'<span style="width: 24px; height: 24px; border-radius: 50%; background: var(--color-field); font-size: 10px; font-weight: 650; display: inline-flex; align-items: center; justify-content: center">{ini}</span>'
                f'<span style="flex: 1; font-size: var(--text-note); font-weight: 500">{name}</span><span style="font-size: var(--text-body-sm); color: var({TONES[tone]})">{state}</span></div>')
    spinner = (f'<span style="width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--color-wash); border-top-color: var(--color-brand); box-sizing: border-box; flex: none"></span>')
    status = card(f'<div style="display: flex; align-items: center; gap: 8px; font-size: var(--text-note); font-weight: 600; margin-bottom: 6px">{spinner}Verbinde mit 3 Maschinen …</div>'
                  + mrow("wk", "workr", "verbunden · 4 Sitzungen", "success") + mrow("mm", "mac-mini", "verbunden · 1 Sitzung", "success")
                  + mrow("b1", "build-01", "schläft · wird geweckt …", "neutral"), "padding: 14px 16px")
    left = f'<div style="flex: 1; min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 12px">{caption("Wartet auf dich")}{sk_card(True)}{sk_card()}<div style="height: 8px"></div>{caption("Neu")}{sk_card()}</div>'
    right = (f'<div style="width: 312px; flex: none; display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 26px">{status}'
             f'<div>{caption("Läuft gerade")}<div style="display: grid; gap: 14px">'
             + "".join(f'<div style="display: flex; gap: 10px; align-items: center">{skel("22px", 22, 7)}<div style="flex: 1; display: grid; gap: 6px">{skel("70%", 11)}{skel("45%", 10)}</div></div>' for _ in range(3))
             + '</div></div></div>')
    main = (f'<div style="padding: 16px 28px 28px">{h1("Inbox", "Lade Sitzungen von workr, mac-mini und build-01 …", segmented(["Alle", "Fragen", "Freigaben", "Ergebnisse"]))}'
            f'<div style="display: flex; gap: 32px">{left}{right}</div></div>')
    return desktop("Inbox · Lädt", main, nav="inbox", actions=INBOX_ACTIONS)


def pcard(head, body, glow=None, style=""):
    g = f"box-shadow: var(--glow-{glow}), var(--shadow-card); background: color-mix(in srgb, var(--color-status-{glow}) 5%, var(--color-surface-raised));" if glow else ""
    return card(head + body, f"padding: 14px; {g} {style}")


def phead(agent, title, space, tag, when):
    return (f'<div style="display: flex; align-items: center; gap: 9px">{badge(agent)}<div style="flex: 1; min-width: 0; display: grid">'
            f'<b style="font-size: var(--text-body); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</b>'
            f'<span style="display: flex; gap: 6px; align-items: center">{space_chip(space)}<span style="font-size: var(--text-body-sm); {DIM}">· {when}</span></span></div>{tag}</div>')


def big(t, k="secondary"):
    return (f'<span style="flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 38px; border-radius: var(--radius-md); font-size: var(--text-note); font-weight: 600; '
            + {"primary": "background: var(--color-brand); color: var(--color-on-brand)", "secondary": "background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border)",
               "danger": f"background: {wash('--color-danger', 12)}; color: var(--color-danger)", "accent": "background: var(--color-accent); box-shadow: inset 0 0 0 1px var(--color-brand)"}[k] + f'">{t}</span>')


def frame_phone():
    q = pcard(phead("claude", "Recto-Export", "hollr", pill("fragt", "waiting", True), "3 Min."),
              '<div style="margin: 10px 0 12px; font-size: var(--text-body); line-height: 1.45">Seitenleiste als gemeinsames Fragment ablegen oder in jede der 14 Seiten kopieren?</div>'
              f'<div style="display: grid; gap: 8px">{big("1 · Als Fragment ablegen", "accent")}{big("2 · In jede Seite kopieren")}</div>'
              f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 10px; height: 36px; padding: 0 12px; border-radius: var(--radius-md); background: var(--color-field); font-size: var(--text-note); {DIM}">'
              f'<span style="flex: 1">Eigene Antwort …</span>{ic("mic", 16)}</div>', "waiting")
    p = pcard(phead("omp", "TENDR-412 Pairing-Code", "tendr", pill("Freigabe", "waiting", True), "5 Min."),
              f'<div style="margin: 10px 0 10px; padding: 8px 10px; border-radius: var(--radius-md); background: var(--color-field); {MONO}; font-size: var(--text-body-sm)">$ bun run db:migrate --env staging</div>'
              f'<div style="display: flex; gap: 8px">{big("Ablehnen", "danger")}{big("Erlauben", "primary")}</div>')
    d = pcard(phead("codex", "Kartenansicht", "magicfink", pill("fertig", "result", True), "8 Min."),
              f'<div style="margin-top: 8px; font-size: var(--text-note); {MUTED}; line-height: 1.45">Raster aus DESIGN.md übernommen · 14 Tests grün</div>'
              f'<div style="display: flex; align-items: center; gap: 10px; margin-top: 8px">{diffbar(184, 52)}<span style="flex: 1"></span><span style="font-size: var(--text-note); font-weight: 600; color: var(--color-brand)">Ansehen</span></div>')
    body = (f'<div style="display: grid; gap: 12px">{q}{p}{d}<div style="margin-top: 6px">{caption("Läuft gerade · 4")}'
            f'<div style="margin: 0 -10px">{run_row(*RUNNING[0], show_line=False)}{run_row(*RUNNING[2], show_line=False)}</div></div></div>')
    return iphone("Inbox", body, tab="inbox", top_right=btn("", "secondary", "filter"), name="Inbox")


# ------------------------------------------------------------------ Übersicht

def ring_pair(name, sub, a5, a7, extra=""):
    def circ(r, pct, var, w):
        c = 2 * 3.14159 * r
        return (f'<circle cx="44" cy="44" r="{r}" fill="none" style="stroke: var(--color-wash)" stroke-width="{w}"/>'
                f'<circle cx="44" cy="44" r="{r}" fill="none" style="stroke: var({var})" stroke-width="{w}" stroke-linecap="round" '
                f'stroke-dasharray="{c * pct / 100:.1f} {c:.1f}" transform="rotate(-90 44 44)"/>')
    svg = (f'<svg width="88" height="88" viewBox="0 0 88 88" style="flex: none">{circ(38, a7, lim_var(a7), 7)}{circ(27, a5, lim_var(a5), 7)}'
           f'<text x="44" y="49" text-anchor="middle" style="fill: var(--color-ink); font: 650 15px var(--font-body)">{a7}%</text></svg>')
    leg = lambda l, p: (f'<span style="display: flex; align-items: center; gap: 6px; font-size: var(--text-body-sm)">{dot("idle", 6) if False else ""}'
                        f'<span style="width: 6px; height: 6px; border-radius: 50%; background: var({lim_var(p)})"></span><span style="{DIM}">{l}</span>'
                        f'<b style="font-weight: 600; margin-left: auto">{p} %</b></span>')
    return (f'<div style="display: flex; align-items: center; gap: 12px; flex: 1">{svg}<div style="display: grid; gap: 5px; flex: 1; min-width: 0">'
            f'<b style="font-size: var(--text-note); font-weight: 600">{name}</b><span style="font-size: 11px; {DIM}; margin-top: -4px">{sub}</span>'
            f'{leg("Woche", a7)}{leg("5 Std.", a5)}{extra}</div></div>')


def machine_card(ini, name, os, tone, state, cpu, ram, disk, agents, foot, sel=False):
    def met(l, p):
        v = "--color-warning" if p >= 70 else "--color-brand"
        return (f'<div style="display: grid; gap: 4px; flex: 1"><span style="display: flex; justify-content: space-between; font-size: 11px">'
                f'<span style="{DIM}">{l}</span><span style="{MONO}; {MUTED}">{p}%</span></span>{bar(p, v, 3)}</div>')
    av = (f'<span style="position: relative; width: 32px; height: 32px; border-radius: 50%; background: var(--color-field); font-size: 12px; font-weight: 650; '
          f'display: inline-flex; align-items: center; justify-content: center; flex: none">{ini}<span style="position: absolute; right: -1px; bottom: -1px; width: 10px; height: 10px; '
          f'border-radius: 50%; background: var({TONES[tone]}); box-shadow: 0 0 0 2px var(--color-surface-raised)"></span></span>')
    return card(f'<div style="display: flex; align-items: center; gap: 10px">{av}<div style="flex: 1; min-width: 0; display: grid">'
                f'<b style="font-size: var(--text-subheading); font-weight: 600; white-space: nowrap">{name}</b><span style="font-size: 11px; {DIM}; {MONO}; white-space: nowrap">{os}</span></div>{state}</div>'
                f'<div style="display: flex; gap: 10px; margin-top: 12px">{met("CPU", cpu)}{met("RAM", ram)}{met("Disk", disk)}</div>'
                f'<div style="display: flex; align-items: center; gap: 6px; margin-top: 12px; font-size: var(--text-body-sm); white-space: nowrap; {MUTED}">{agents}<span style="flex: 1"></span><span style="{DIM}">{foot}</span></div>',
                "padding: 14px 16px; flex: 1; min-width: 0")


def term(lines):
    out = []
    for l in lines[:5]:
        c = {"+": "var(--color-success)", "?": "var(--color-status-waiting)", "●": "var(--color-status-working)", "$": "var(--color-ink)", "✕": "var(--color-danger)"}.get(l[:1], "var(--color-ink-muted)")
        out.append(f'<div style="color: {c}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{esc(l)}</div>')
    return ('<div style="height: 84px; padding: 7px 12px; box-sizing: border-box; border-radius: 10px; overflow: hidden; '
            'background: var(--color-term-bg); box-shadow: inset 0 0 0 1px var(--color-border); '
            f'font: 11px/14px var(--font-mono)">{"".join(out)}</div>')


THUMBS = [
    ("omp", "Dashboard-Limits", "hollr", "workr", "working", "arbeitet · 12 Min.", ["● Read src/lib/dashboard.ts", "  └ 212 Zeilen", "● Edit usage.svelte.ts", "+ pooled(caps)", "● bun test dashboard", "  17/18 …"]),
    ("claude", "Recto-Export", "hollr", "workr", "waiting", "wartet · 3 Min.", ["● Write pages/dashboard.html", "", "Soll ich die Seitenleiste als", "gemeinsames Fragment ablegen?", "? 1. Fragment", "? 2. Kopieren"]),
    ("codex", "Inbox-Sync", "hollr", "workr", "working", "arbeitet · 4 Min.", ["● Read src/lib/inbox.ts", "● Search \"waiting\" (14)", "● Edit inbox.ts", "+ export function sortInbox", "+   (items: Item[]) {", "● …"]),
    ("omp", "TENDR-412 Pairing-Code", "tendr", "workr", "working", "arbeitet · 42 Min.", ["● Read db/schema.sql", "● Edit migrations/0412.sql", "+ create table pairing_codes", "+   code text primary key,", "? Freigabe: db:migrate", ""]),
    ("shell", "cargo build", "hollr", "workr", "working", "läuft · 6 Min.", ["$ cargo build --release", "   Compiling serde v1.0.215", "   Compiling tokio v1.42.0", "   Compiling herdr v0.9.2", "   Building [=====>   ] 1204/1890", ""]),
    ("shell", "dotfiles", "dotfiles", "mac-mini", "idle", "ruhig · 1 Std.", ["~/dotfiles main", "$ git status", "nothing to commit,", "working tree clean", "$ ", ""]),
]


def thumb(agent, title, space, machine, tone, state, lines):
    g = "box-shadow: var(--glow-waiting), var(--shadow-card);" if tone == "waiting" else ""
    return card(f'<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 10px">{badge(agent, 20)}'
                f'<b style="font-size: var(--text-note); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</b>'
                f'<span style="flex: 1"></span>{dot(tone, 7, tone in ("working", "waiting"))}</div>{term(lines)}'
                f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 10px">{space_chip(space, machine)}<span style="flex: 1"></span>'
                f'<span style="font-size: var(--text-body-sm); color: var({TONES[tone] if tone != "idle" else "--color-ink-dim"})">{state}</span></div>', f"padding: 12px; {g}")


def overview_main():
    machines = (
        machine_card("wk", "workr", "herdr 0.9.2", "live", pill("online", "success", True), 46, 61, 38,
                     f'{dot("working")}3 arbeiten {dot("waiting")}1 wartet', "12 T. up")
        + machine_card("mm", "mac-mini", "herdr 0.9.2", "live", pill("online", "success", True), 12, 74, 81,
                       f'{dot("idle")}1 Shell', '<span style="color: var(--color-status-result); font-weight: 500">Update verfügbar</span>')
        + machine_card("b1", "build-01", "herdr 0.9.2", "idle", pill("schläft", "idle", True), 0, 18, 64,
                       f'{dot("idle")}keine Sitzung', "seit 2 Std."))
    usage = card(f'<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px">'
                 f'<b style="font-size: var(--text-note); font-weight: 600">Nutzungslimits</b><span style="font-size: var(--text-body-sm); color: var(--color-brand); font-weight: 500">Verlauf →</span></div>'
                 f'<div style="display: flex; gap: 8px">{ring_pair("ChatGPT", "Pro", 12, 71)}</div>'
                 f'<div style="display: flex; gap: 8px; margin-top: 4px">{ring_pair("Claude", "Max 20×", 34, 82)}</div>',
                 "padding: 14px 16px; width: 270px; flex: none; box-sizing: border-box")
    top = (f'<div style="display: flex; gap: 14px; align-items: stretch"><div style="flex: 1; min-width: 0; display: grid; gap: 14px">'
           f'<div style="display: flex; gap: 14px">{machines}</div>'
           f'<div style="display: flex; gap: 10px; align-items: center; padding: 12px 16px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
           f'{ic("layers", 16, "var(--color-ink-dim)")}<span style="font-size: var(--text-note); font-weight: 600">Spaces</span>'
           + "".join(f'<span style="display: inline-flex; align-items: center; gap: 8px; height: 28px; padding: 0 10px; border-radius: var(--radius-pill); background: var(--color-field); font-size: var(--text-note)">'
                     f'<span style="width: 3px; height: 12px; border-radius: 2px; background: var({HUES[s]})"></span>{s}<span style="display: inline-flex; gap: 3px">{"".join(dot(t, 6) for t in ts)}</span>'
                     f'<span style="{DIM}; font-size: 11px">{n}</span></span>' for s, ts, n in
                     [("hollr", ["working", "waiting", "working"], "3"), ("tendr", ["working"], "1"), ("magicfink", ["result"], "1"), ("dotfiles", ["idle", "working"], "2")])
           + '<span style="flex: 1"></span>' + btn("Neuer Space", "ghost", "plus", True) + '</div></div>'
           f'{usage}</div>')
    grid = "".join(thumb(*t) for t in THUMBS)
    return (f'<div style="padding: 16px 28px 28px">'
            f'{h1("Übersicht", "3 Maschinen · 4 Spaces · 7 Sitzungen", segmented(["Alle", "workr", "mac-mini", "build-01"]) + btn("Neue Sitzung", "primary", "plus"))}'
            f'{top}<div style="margin-top: 18px">{caption("Live · 6 Sitzungen", "Raster · Liste")}'
            f'<div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px">{grid}</div></div></div>')


OV_ACTIONS = btn("", "ghost", "refresh") + btn("", "ghost", "globe") + btn("", "ghost", "help")


def frame_overview(theme="hollr-next", title="Übersicht"):
    return desktop(title, overview_main(), nav="overview", actions=OV_ACTIONS, theme=theme)


def frame_usage():
    def lim_row(lbl, p, reset):
        return (f'<div style="display: grid; gap: 6px"><div style="display: flex; align-items: baseline; gap: 8px; font-size: var(--text-note)">'
                f'<span style="font-weight: 500">{lbl}</span><span style="flex: 1"></span><b style="font-weight: 650; color: var({lim_var(p)})">{p} %</b>'
                f'<span style="font-size: var(--text-body-sm); {DIM}; width: 108px; text-align: right">{reset}</span></div>{bar(p, lim_var(p), 6)}</div>')

    def group(title, sub, rows):
        return (f'<div style="display: grid; gap: 12px; padding: 14px 16px; border-radius: var(--radius-lg); background: var(--color-surface-raised)">'
                f'<div style="display: flex; align-items: baseline; gap: 8px"><b style="font-size: var(--text-note); font-weight: 600">{title}</b>'
                f'<span style="font-size: var(--text-body-sm); {DIM}; {MONO}">{sub}</span></div>{"".join(lim_row(*r) for r in rows)}</div>')
    left = (f'<div style="width: 330px; flex: none; display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 10px">{caption("Jetzt")}'
            + group("ChatGPT Pro", "martin@sensedrive.de", [("5 Std.", 12, "in 3 Std. 10 Min."), ("Woche", 71, "in 2 T. 6 Std.")])
            + group("Claude Max 20×", "martin@sensedrive.de", [("5 Std.", 34, "in 1 Std. 48 Min."), ("Woche", 82, "in 1 T. 4 Std.")])
            + f'<div style="font-size: var(--text-body-sm); color: var(--color-ink-dim); padding: 6px 4px; line-height: 1.5">Ab 80 % warnt Hollr in der Inbox und auf dem iPhone.</div>'
            + '</div>')
    # line chart
    W, H = 434, 150

    def poly(vals, var, dash=False):
        n = len(vals)
        pts = " ".join(f"{i * W / (n - 1):.0f},{H - v / 100 * H:.0f}" for i, v in enumerate(vals))
        return f'<polyline points="{pts}" fill="none" style="stroke: var({var})" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>'
    s7 = [40, 44, 47, 50, 53, 56, 59, 63, 67, 70, 74, 77, 80, 82]
    s5 = [20, 48, 12, 35, 62, 8, 40, 71, 22, 55, 30, 68, 15, 34]
    so = [30, 32, 35, 38, 40, 44, 47, 50, 53, 56, 58, 60, 62, 64]
    grid = "".join(f'<line x1="0" x2="{W}" y1="{y}" y2="{y}" style="stroke: var(--color-border)" stroke-width="1"/>' for y in (0, H / 2, H))
    chart = (f'<svg width="{W}" height="{H + 4}" viewBox="0 -2 {W} {H + 4}" style="display: block; overflow: visible">{grid}'
             f'<line x1="0" x2="{W}" y1="{H * 0.15:.0f}" y2="{H * 0.15:.0f}" style="stroke: var(--color-danger)" stroke-width="1" stroke-dasharray="3 4" opacity="0.6"/>'
             f'{poly(s5, "--color-brand")}{poly(so, "--color-warning")}{poly(s7, "--color-success")}'
             f'<circle cx="{W}" cy="{H - 82 / 100 * H:.0f}" r="4" style="fill: var(--color-warning)"/></svg>')
    legend = "".join(f'<span style="display: inline-flex; align-items: center; gap: 6px"><span style="width: 10px; height: 3px; border-radius: 2px; background: var({v})"></span>{l}</span>'
                     for l, v in [("5 Std.", "--color-brand"), ("Woche", "--color-success")])
    days = [("Do", 9), ("Fr", 14), ("Sa", 2), ("So", 0), ("Mo", 23), ("Di", 16), ("Mi", 12)]
    bars_ = "".join(f'<div style="flex: 1; display: grid; justify-items: center; gap: 6px; align-content: end; height: 100%">'
                    f'<span style="font-size: 11px; {DIM}">{v if v else ""}</span>'
                    f'<span style="width: 100%; height: {max(v / 23 * 70, 2):.0f}px; border-radius: 6px 6px 3px 3px; background: {"var(--color-brand)" if d == "Mo" else wash("--color-brand", 45)}"></span>'
                    f'<span style="font-size: 11px; {DIM}">{d}</span></div>' for d, v in days)

    def mt(name, h, pct, var):
        return (f'<div style="display: flex; align-items: center; gap: 10px; font-size: var(--text-body-sm)"><span style="width: 64px">{name}</span>'
                f'<span style="flex: 1">{bar(pct, var, 6)}</span><span style="{MONO}; {MUTED}; width: 40px; text-align: right">{h}</span></div>')
    right = (f'<div style="flex: 1; min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 10px">'
             f'<div style="display: flex; align-items: center; justify-content: space-between; height: 18px">'
             f'<span style="font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; {DIM}">Verlauf</span>'
             f'<span style="display: flex; gap: 8px">{segmented(["24 Std.", "7 Tage", "30 Tage"], 1, True)}</span></div>'
             f'<div style="padding: 14px 16px; border-radius: var(--radius-lg); background: var(--color-surface-raised)">'
             f'<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 12px; white-space: nowrap"><b style="font-size: var(--text-note); font-weight: 600">Auslastung</b>'
             f'<span style="font-size: var(--text-body-sm); {DIM}; {MONO}">Claude Max 20× · martin@sensedrive.de</span>{ic("chevron-down", 13, "var(--color-ink-dim)")}</div>{chart}'
             f'<div style="display: flex; gap: 14px; margin-top: 10px; font-size: 11px; {MUTED}">{legend}<span style="flex: 1"></span><span style="{DIM}">Linie = Warnung bei 80 %</span></div></div>'
             f'<div style="display: flex; gap: 10px">'
             f'<div style="flex: 1.2; padding: 14px 16px; border-radius: var(--radius-lg); background: var(--color-surface-raised)">'
             f'<b style="font-size: var(--text-note); font-weight: 600">Verbrauch pro Tag</b><div style="font-size: 11px; {DIM}; margin-top: 2px">Prozentpunkte am 7-Tage-Limit</div>'
             f'<div style="display: flex; gap: 8px; height: 112px; margin-top: 8px">{bars_}</div></div>'
             f'<div style="flex: 1; padding: 14px 16px; border-radius: var(--radius-lg); background: var(--color-surface-raised); display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 12px">'
             f'<b style="font-size: var(--text-note); font-weight: 600">Agent-Zeit pro Maschine</b>'
             f'{mt("workr", "18:20", 70, "--color-hue-purple")}{mt("mac-mini", "6:05", 24, "--color-hue-cyan")}{mt("build-01", "2:10", 9, "--color-hue-orange")}'
             f'<div style="font-size: 11px; {DIM}">Diese Woche · 26:35 h gesamt</div></div></div></div>')
    dialog = (f'<div style="position: absolute; left: 50%; top: 56px; width: 860px; margin-left: -430px; border-radius: var(--radius-dialog); background: var(--color-elevated); '
              f'box-shadow: var(--shadow-overlay); overflow: hidden">'
              f'<div style="display: flex; align-items: center; gap: 12px; padding: 18px 22px 6px">'
              f'<span style="width: 32px; height: 32px; border-radius: var(--radius-md); background: var(--color-accent); color: var(--color-brand); display: inline-flex; align-items: center; justify-content: center">{ic("gauge", 17)}</span>'
              f'<div style="flex: 1"><b style="font-size: var(--text-title); font-weight: 650">Nutzung</b><div style="font-size: var(--text-body-sm); {DIM}">Limits und Verlauf aller Konten</div></div>{btn("", "ghost", "x")}</div>'
              f'<div style="display: flex; gap: 20px; padding: 14px 22px 20px">{left}{right}</div>'
              f'<div style="display: flex; align-items: center; gap: 8px; padding: 12px 22px; background: var(--color-surface-raised)">'
              f'<span style="font-size: var(--text-body-sm); {DIM}">Stand 16:42 · aktualisiert alle 5 Min.</span><span style="flex: 1"></span>'
              f'{btn("Aktualisieren", "secondary", "refresh")}{btn("Fertig", "primary")}</div></div>')
    overlay = (f'<div style="position: absolute; inset: 0; background: var(--color-scrim)"></div>{dialog}')
    return with_overlay(desktop("Übersicht · Nutzung", overview_main(), nav="overview", actions=OV_ACTIONS), overlay)


def with_overlay(html, overlay):
    i = html.rfind("</main>")
    return html[:i] + overlay + html[i:]


# ------------------------------------------------------------------ Alle Sitzungen

SESS = {
    "waiting": [("claude", "Recto-Export", "hollr", "workr", "recto-pages", "claude-opus-4-5", "Soll ich die Seitenleiste als Fragment ablegen?", "fragt", "3 Min."),
                ("omp", "TENDR-412 Pairing-Code", "tendr", "workr", "TENDR-412-pairing", "claude-opus-4-5", "Freigabe: bun run db:migrate --env staging", "Freigabe", "5 Min.")],
    "working": [("omp", "Dashboard-Limits", "hollr", "workr", "main", "claude-opus-4-5", "Tests für pooled() schreiben · 4/7", "arbeitet", "12 Min."),
                ("codex", "Inbox-Sync", "hollr", "workr", "inbox-sync", "gpt-5.1-codex", "src/lib/inbox.ts lesen · 2/5", "arbeitet", "4 Min."),
                ("shell", "cargo build --release", "hollr", "workr", "main", "", "Building 1204/1890", "läuft", "6 Min.")],
    "result": [("codex", "Kartenansicht", "magicfink", "workr", "main", "gpt-5.1-codex", "+184 −52 · 14 Tests grün", "fertig", "8 Min."),
               ("omp", "Dashboard-Limits · Tests", "hollr", "workr", "main", "claude-opus-4-5", "17/18 Tests · pooled() rundet 7d auf", "Tests rot", "14 Min.")],
    "idle": [("omp", "Neovim-Config aufräumen", "dotfiles", "mac-mini", "main", "claude-opus-4-5", "Fertig vor 1 Std. · 3 Commits", "bereit", "1 Std."),
             ("claude", "Release-Notes 0.9", "hollr", "mac-mini", "release-0.9", "claude-opus-4-5", "Entwurf in CHANGELOG.md", "bereit", "gestern"),
             ("codex", "Onboarding-Texte kürzen", "magicfink", "workr", "copy", "gpt-5.1-codex", "Fertig · 2 Dateien", "bereit", "gestern")],
}
TAGTONE = {"fragt": "waiting", "Freigabe": "waiting", "arbeitet": "working", "läuft": "working", "fertig": "result", "Tests rot": "danger", "bereit": "idle"}


def machine_lbl(m):
    return f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-dim)">{m}</span>'


def srow(agent, title, space, machine, br, model, line, tag, when, show_space=True, sel=False):
    bg = "background: var(--color-accent);" if sel else ""
    return (f'<div style="display: grid; grid-template-columns: 28px minmax(0, 1.25fr) 150px minmax(0, 1.4fr) 96px 64px; align-items: center; gap: 14px; '
            f'min-height: 50px; padding: 0 12px; border-radius: var(--radius-row); {bg}">{badge(agent, 28)}'
            f'<div style="display: grid; min-width: 0"><b style="font-size: var(--text-body); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</b>'
            f'<span style="display: flex; gap: 8px; align-items: center">{space_chip(space, machine) if show_space else machine_lbl(machine)}'
            f'{f"<span style={chr(34)}font-size: 11px; color: var(--color-ink-dim); font-family: var(--font-mono){chr(34)}>{model}</span>" if model else ""}</span></div>'
            f'<span style="min-width: 0; overflow: hidden">{branch(br)}</span>'
            f'<span style="font-size: var(--text-note); {MUTED}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{line}</span>'
            f'<span>{pill(tag, TAGTONE[tag], TAGTONE[tag] != "idle")}</span>'
            f'<span style="font-size: var(--text-body-sm); {DIM}; text-align: right; white-space: nowrap">{when}</span></div>')


def group_cap(label, n, tone=None, hue=None):
    mark = dot(tone, 7) if tone else f'<span style="width: 3px; height: 13px; border-radius: 2px; background: var({hue})"></span>'
    return (f'<div style="display: flex; align-items: center; gap: 8px; margin: 14px 12px 4px; font-size: var(--text-note); font-weight: 600">'
            f'{mark}{label}<span style="{DIM}; font-weight: 500">{n}</span></div>')


def sess_filters(sel=0):
    chip = lambda t: (f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px; border-radius: var(--radius-md); background: var(--color-field); '
                      f'font-size: var(--text-note); {MUTED}">{t}{ic("chevron-down", 13)}</span>')
    toggle = (f'<span style="display: inline-flex; align-items: center; gap: 8px; font-size: var(--text-note); {MUTED}">'
              '<span style="width: 30px; height: 18px; border-radius: 9px; background: var(--color-brand); position: relative"><span style="position: absolute; right: 2px; top: 2px; '
              'width: 14px; height: 14px; border-radius: 50%; background: white"></span></span>Shells</span>')
    return (f'<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px">'
            f'<span style="display: inline-flex; align-items: center; gap: 8px; width: 240px; height: 32px; padding: 0 10px; border-radius: var(--radius-md); background: var(--color-field); '
            f'box-shadow: inset 0 0 0 1px var(--color-border); font-size: var(--text-note); {DIM}">{ic("filter", 14)}Filtern …</span>'
            f'{segmented(["Status", "Space", "Maschine"], sel)}{chip("Agent: alle")}{chip("Maschine: alle")}<span style="flex: 1"></span>{toggle}'
            f'<span style="font-size: var(--text-note); {DIM}; margin-left: 8px">Archiv (24)</span></div>')


def frame_sessions():
    groups = [("Wartet auf dich", "waiting", "waiting"), ("Arbeitet", "working", "working"), ("Neues Ergebnis", "result", "result"), ("Bereit", "idle", "idle")]
    body = ""
    for label, key, tone in groups:
        rows = SESS[key]
        body += group_cap(label, len(rows), tone) + "".join(srow(*r, sel=(r[1] == "Recto-Export")) for r in rows)
    main = (f'<div style="padding: 16px 28px 28px">{h1("Alle Sitzungen", "10 Sitzungen auf 2 Maschinen · 2 warten", btn("Neue Sitzung", "primary", "plus"))}'
            f'{sess_filters(0)}<div style="margin: 0 -12px">{body}</div></div>')
    return desktop("Alle Sitzungen", main, nav="none", crumbs=f'<span>Übersicht</span>{ic("chevron-right", 13)}<span style="color: var(--color-ink)">Alle Sitzungen</span>',
                   actions=OV_ACTIONS)


def frame_sessions_space():
    allrows = [r for k in ("waiting", "working", "result", "idle") for r in SESS[k]]
    body = ""
    for sp in ("hollr", "tendr", "magicfink", "dotfiles"):
        rows = [r for r in allrows if r[2] == sp]
        body += group_cap(sp, len(rows), hue=HUES[sp]) + "".join(srow(*r, show_space=False) for r in rows)
    main = (f'<div style="padding: 16px 28px 28px">{h1("Alle Sitzungen", "10 Sitzungen auf 2 Maschinen · 2 warten", btn("Neue Sitzung", "primary", "plus"))}'
            f'{sess_filters(1)}<div style="margin: 0 -12px">{body}</div></div>')
    return desktop("Alle Sitzungen · nach Space", main, nav="none", theme="hollr-next-light",
                   crumbs=f'<span>Übersicht</span>{ic("chevron-right", 13)}<span style="color: var(--color-ink)">Alle Sitzungen</span>', actions=OV_ACTIONS)


def frame_phone_overview():
    usage = card(f'<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px">'
                 f'<b style="font-size: var(--text-note); font-weight: 600">Nutzungslimits</b><span style="font-size: var(--text-body-sm); color: var(--color-brand); font-weight: 500">Verlauf</span></div>'
                 f'<div style="display: grid; gap: 6px">{ring_pair("ChatGPT", "Pro", 12, 71)}{ring_pair("Claude", "Max 20×", 34, 82)}</div>', "padding: 14px")

    def mrow(ini, name, tone, line, cpu, last=False):
        sep = "" if last else "box-shadow: 0 1px 0 var(--color-border);"
        return (f'<div style="display: flex; align-items: center; gap: 12px; padding: 9px 0; {sep}">'
                f'<span style="position: relative; width: 32px; height: 32px; border-radius: 50%; background: var(--color-field); font-size: 12px; font-weight: 650; display: inline-flex; align-items: center; justify-content: center; flex: none">{ini}'
                f'<span style="position: absolute; right: -1px; bottom: -1px; width: 10px; height: 10px; border-radius: 50%; background: var({TONES[tone]}); box-shadow: 0 0 0 2px var(--color-surface-raised)"></span></span>'
                f'<div style="flex: 1; min-width: 0; display: grid"><b style="font-size: var(--text-body); font-weight: 600">{name}</b>'
                f'<span style="font-size: var(--text-body-sm); {MUTED}; white-space: nowrap">{line}</span></div>'
                f'<div style="width: 54px; display: grid; gap: 4px; justify-items: end"><span style="font: 500 11px/1 var(--font-mono); {DIM}">CPU {cpu}%</span>{bar(cpu, "--color-warning" if cpu >= 70 else "--color-brand", 3)}</div>'
                f'{ic("chevron-right", 16, "var(--color-ink-dim)")}</div>')
    machines = card(mrow("wk", "workr", "live", "3 arbeiten · 1 wartet", 46) + mrow("mm", "mac-mini", "live", "1 Shell · Update verfügbar", 12)
                    + mrow("b1", "build-01", "idle", "schläft seit 2 Std.", 0, True), "padding: 4px 14px")

    def mini(t):
        agent, title, space, machine, tone, state, lines = t
        g = "box-shadow: var(--glow-waiting), var(--shadow-card);" if tone == "waiting" else ""
        return card(f'<div style="display: flex; align-items: center; gap: 6px; margin-bottom: 8px">{badge(agent, 18)}'
                    f'<b style="flex: 1; min-width: 0; font-size: var(--text-body-sm); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</b>{dot(tone, 6)}</div>{term(lines)}',
                    f"padding: 10px; min-width: 0; {g}")
    body = (f'<div style="display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px">{usage}<div>{caption("Maschinen · 3")}{machines}</div>'
            f'<div>{caption("Live · 6", "Alle")}<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">{mini(THUMBS[1])}{mini(THUMBS[0])}</div></div></div>')
    return iphone("Übersicht", body, tab="more", top_right=btn("", "secondary", "plus"))


# ------------------------------------------------------------------ round 2

def checkbox(on=False, mixed=False, disabled=False):
    if on or mixed:
        mark = ic("check", 12, "var(--color-on-brand)", 3) if on else '<span style="width: 8px; height: 2px; border-radius: 1px; background: var(--color-on-brand)"></span>'
        return (f'<span style="width: 18px; height: 18px; border-radius: 5px; background: var(--color-brand); display: inline-flex; align-items: center; justify-content: center; flex: none">{mark}</span>')
    op = "opacity: 0.4;" if disabled else ""
    return f'<span style="width: 18px; height: 18px; box-sizing: border-box; border-radius: 5px; border: 1.5px solid var(--color-border-strong); flex: none; {op}"></span>'


def toggle(on=True):
    bg = "var(--color-brand)" if on else "var(--color-wash)"
    pos = "right: 2px" if on else "left: 2px"
    return (f'<span style="position: relative; display: inline-block; width: 34px; height: 20px; border-radius: 10px; background: {bg}; flex: none">'
            f'<span style="position: absolute; {pos}; top: 2px; width: 16px; height: 16px; border-radius: 50%; background: white; box-shadow: 0 1px 2px rgb(0 0 0 / 25%)"></span></span>')


RESULTS = [
    ("codex", "Kartenansicht", "magicfink", "Raster aus DESIGN.md übernommen · 14 Tests grün", 184, 52, 6, "8 Min.", True),
    ("omp", "Inbox-Sync · Sortierung", "hollr", "sortInbox() nach Wartezeit und Art · 9 Tests grün", 121, 18, 3, "21 Min.", True),
    ("claude", "Release-Notes 0.9", "hollr", "CHANGELOG.md und Store-Text entworfen", 107, 27, 2, "34 Min.", True),
    ("omp", "Neovim-Config aufräumen", "dotfiles", "lazy.nvim-Plugins entrümpelt · 3 Commits", 38, 211, 9, "1 Std.", False),
    ("codex", "Onboarding-Texte kürzen", "magicfink", "12 Texte gekürzt, Ton vereinheitlicht", 64, 88, 2, "gestern", False),
]


def result_row(agent, title, space, line, add, rem, files, when, sel):
    bg = "background: var(--color-accent);" if sel else "background: var(--color-surface-raised);"
    return (f'<div style="display: flex; align-items: center; gap: 12px; min-height: 58px; padding: 0 14px; border-radius: var(--radius-row); {bg}">'
            f'{checkbox(sel)}{badge(agent)}<div style="flex: 1; min-width: 0; display: grid; gap: 1px">'
            f'<span style="display: flex; align-items: center; gap: 8px; white-space: nowrap"><b style="font-size: var(--text-note); font-weight: 600">{title}</b>{space_chip(space)}</span>'
            f'<span style="font-size: var(--text-body-sm); {MUTED}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{line}</span></div>'
            f'{diffbar(add, rem)}<span style="width: 58px; text-align: right; font-size: var(--text-body-sm); {DIM}; white-space: nowrap">{files} Dat.</span>'
            f'<span style="width: 56px; text-align: right; font-size: var(--text-body-sm); {DIM}; white-space: nowrap">{when}</span></div>')


def frame_multiselect():
    waiting = (f'<div style="opacity: 0.55; display: grid; gap: 6px">'
               + folded("claude", "Recto-Export", "hollr", "Fragment oder kopieren?", "waiting", "fragt", "3 Min.")
               + folded("omp", "TENDR-412 Pairing-Code", "tendr", "bun run db:migrate --env staging", "waiting", "Freigabe", "5 Min.") + '</div>')
    selhead = (f'<div style="display: flex; align-items: center; gap: 12px; height: 36px; padding: 0 14px">{checkbox(mixed=True)}'
               f'<span style="font-size: var(--text-note); font-weight: 600">3 von 5 Ergebnissen ausgewählt</span>'
               f'<span style="font-size: var(--text-note); color: var(--color-brand); font-weight: 500">Alle auswählen</span><span style="flex: 1"></span>'
               f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: var(--text-body-sm); {DIM}">Ergebnisse lassen sich gesammelt abhaken</span></div>')
    left = (f'<div style="flex: 1; min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 6px">'
            f'{caption("Wartet auf dich · 2", "nicht auswählbar")}{waiting}<div style="height: 10px"></div>{caption("Neu · 5")}{selhead}'
            + "".join(result_row(*r) for r in RESULTS) + '</div>')

    def sp(name, n, add, rem):
        return (f'<div style="display: flex; align-items: center; gap: 10px; font-size: var(--text-note)"><span style="width: 3px; height: 14px; border-radius: 2px; background: var({HUES[name]})"></span>'
                f'<span style="flex: 1">{name}</span><span style="{DIM}">{n}</span>{diffbar(add, rem)}</div>')
    panel = card(f'<div style="font-size: var(--text-title); font-weight: 650">3 Ergebnisse</div>'
                 f'<div style="font-size: var(--text-body-sm); {DIM}; margin-top: 2px">aus 2 Spaces · 11 Dateien · 4 Commits</div>'
                 f'<div style="display: flex; align-items: baseline; gap: 10px; margin: 16px 0 6px; {MONO}"><span style="font-size: var(--text-heading); font-weight: 600; color: var(--color-success)">+412</span>'
                 f'<span style="font-size: var(--text-heading); font-weight: 600; color: var(--color-danger)">−97</span></div>'
                 f'<div style="display: flex; height: 6px; border-radius: 3px; overflow: hidden; gap: 2px"><span style="flex: 412; background: var(--color-success)"></span><span style="flex: 97; background: var(--color-danger)"></span></div>'
                 f'<div style="display: grid; gap: 10px; margin-top: 18px">{sp("hollr", 2, 228, 45)}{sp("magicfink", 1, 184, 52)}</div>'
                 f'<div style="display: grid; gap: 8px; margin-top: 20px">{btn("Alle Diffs ansehen", "primary", "eye")}{btn("Alle als gelesen", "secondary", "check")}</div>',
                 "padding: 18px")
    rail_ = (f'<div style="width: 312px; flex: none; display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 14px">{caption("Auswahl")}{panel}'
             f'<div style="font-size: var(--text-body-sm); {DIM}; padding: 0 4px; line-height: 1.5">„Alle Diffs ansehen“ öffnet die drei Diffs untereinander in einer Leseansicht, mit Sprungmarken je Space.</div></div>')
    bar_ = (f'<div style="position: absolute; left: 50%; bottom: 22px; transform: translateX(-50%); display: flex; align-items: center; gap: 8px; padding: 8px 8px 8px 16px; '
            f'border-radius: var(--radius-pill); background: var(--color-elevated); box-shadow: var(--shadow-float); white-space: nowrap">'
            f'<b style="font-size: var(--text-note); font-weight: 600">3 ausgewählt</b><span style="width: 1px; height: 18px; background: var(--color-border-strong); margin: 0 4px"></span>'
            f'{btn("Alle als gelesen", "ghost", "check", True)}{btn("Alle Diffs ansehen", "ghost", "eye", True)}{btn("Später", "ghost", "clock", True)}'
            f'{btn("", "ghost", "x", True)}</div>')
    head = h1("Inbox", "Auswahlmodus · Ergebnisse gesammelt abhaken", btn("Fertig", "secondary"))
    main = f'<div style="padding: 16px 28px 28px">{head}<div style="display: flex; gap: 32px">{left}{rail_}</div></div>{bar_}'
    return desktop("Inbox · Mehrfachauswahl", main, nav="inbox", actions=INBOX_ACTIONS)


def fchip(label, value, active=True, open_=False):
    st = ("background: var(--color-accent); color: var(--color-ink); box-shadow: inset 0 0 0 1px " + ("var(--color-brand)" if open_ else "transparent") + ";") if active else f"background: var(--color-field); {MUTED};"
    x = ic("x", 12) if active and not open_ else ic("chevron-down", 13)
    return (f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px; border-radius: var(--radius-pill); {st} font-size: var(--text-note); white-space: nowrap">'
            f'<span style="{DIM}">{label}</span><b style="font-weight: 550">{value}</b>{x}</span>')


def frame_filter():
    q2 = ibox(card_head("codex", "TENDR-412 Ablaufzeit", "tendr", "TENDR-412-pairing", "vor 11 Min.", pill("fragt", "waiting", True)),
              '<div style="font-size: var(--text-body); line-height: 1.5">Wie lange soll ein Pairing-Code gültig sein?</div>'
              f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 12px">{choice("1", "10 Minuten", rec=True)}{choice("2", "1 Stunde")}{choice("3", "24 Stunden")}</div>')
    bar_ = (f'<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 18px; flex-wrap: nowrap">{ic("filter", 15, "var(--color-ink-dim)")}'
            f'{fchip("Maschine", "workr")}{fchip("Space", "hollr, tendr", open_=True)}{fchip("Agent", "alle", False)}'
            f'<span style="display: inline-flex; align-items: center; gap: 8px; height: 30px; padding: 0 4px 0 10px; font-size: var(--text-note); font-weight: 500">{toggle(True)}nur Fragen</span>'
            f'<span style="flex: 1"></span><span style="font-size: var(--text-note); color: var(--color-brand); font-weight: 500; white-space: nowrap">Zurücksetzen</span></div>')
    left = (f'<div style="flex: 1; min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 12px">'
            f'{caption("2 Fragen", "4 weitere ausgeblendet")}{q_card()}{q2}'
            f'<div style="display: flex; align-items: center; gap: 10px; padding: 14px 16px; border-radius: var(--radius-row); box-shadow: inset 0 0 0 1px var(--color-border); font-size: var(--text-note); {MUTED}">'
            f'{ic("eye", 15)}<span style="flex: 1">1 Freigabe, 2 Ergebnisse und 1 roter Testlauf passen nicht zum Filter.</span><span style="color: var(--color-brand); font-weight: 500">Alle zeigen</span></div></div>')

    def opt(mark, label, n, on, hue=None, ini=None):
        lead = (f'<span style="width: 3px; height: 14px; border-radius: 2px; background: var({hue})"></span>' if hue else
                f'<span style="width: 20px; height: 20px; border-radius: 50%; background: var(--color-field); font-size: 9px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center">{ini}</span>' if ini else mark)
        return (f'<div style="display: flex; align-items: center; gap: 10px; height: 34px; padding: 0 10px; border-radius: var(--radius-md); {"background: var(--color-wash);" if label == "tendr" else ""} font-size: var(--text-note)">'
                f'{checkbox(on)}{lead}<span style="flex: 1">{label}</span><span style="{DIM}; font-size: var(--text-body-sm)">{n}</span></div>')
    pop = (f'<div style="position: absolute; left: 236px; top: 128px; width: 280px; padding: 8px; border-radius: var(--radius-lg); background: var(--color-elevated); box-shadow: var(--shadow-menu)">'
           f'<div style="display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 10px; margin-bottom: 6px; border-radius: var(--radius-md); background: var(--color-field); font-size: var(--text-note); {DIM}">{ic("search", 14)}Space suchen …</div>'
           f'<div style="padding: 6px 10px 4px">{caption("Spaces")}</div>'
           f'{opt("", "hollr", 3, True, HUES["hollr"])}{opt("", "tendr", 2, True, HUES["tendr"])}{opt("", "magicfink", 1, False, HUES["magicfink"])}{opt("", "dotfiles", 0, False, HUES["dotfiles"])}'
           f'<div style="height: 1px; background: var(--color-border); margin: 8px 4px"></div>'
           f'<div style="padding: 2px 10px 4px">{caption("Agent")}</div>'
           f'<div style="display: flex; gap: 6px; padding: 0 10px 8px">{"".join(f"<span style={chr(34)}display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 8px 0 4px; border-radius: var(--radius-md); background: var(--color-field){chr(34)}>{badge(a, 20)}</span>" for a in ("omp", "claude", "codex", "shell"))}</div>'
           f'<div style="display: flex; gap: 8px; padding: 6px 4px 2px">{btn("Als Ansicht merken", "ghost", "bookmark", True)}<span style="flex: 1"></span>{btn("Fertig", "primary", None, True)}</div></div>')
    head = h1("Inbox", f'Gefiltert: <span style="color: var(--color-ink)">2 von 6</span>', segmented(["Alle", "Fragen", "Freigaben", "Ergebnisse"], 1) + btn("", "ghost", "check-circle"))
    main = f'<div style="padding: 16px 28px 28px">{head}{bar_}<div style="display: flex; gap: 32px">{left}{rail()}</div></div>{pop}'
    return desktop("Inbox · Filter", main, nav="inbox", actions=btn("", "secondary", "filter") + btn("", "ghost", "bell") + btn("Neue Sitzung", "primary", "plus"))


def frame_notify():
    spaces = [("Standard für alle", None, "Grundregeln", True), ("hollr", "hollr", "eigene Regeln", False), ("tendr", "tendr", "Standard", False),
              ("magicfink", "magicfink", "nur Inbox", False), ("dotfiles", "dotfiles", "stumm", False)]
    sel = "hollr"
    lst = "".join(
        f'<div style="display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 12px; border-radius: var(--radius-row); '
        f'{"background: var(--color-accent);" if (s or "") == sel else ""}">'
        + (f'<span style="width: 3px; height: 16px; border-radius: 2px; background: var({HUES[s]})"></span>' if s else ic("layers", 15, "var(--color-ink-dim)"))
        + f'<div style="flex: 1; display: grid"><span style="font-size: var(--text-note); font-weight: 600">{t}</span><span style="font-size: 11px; {DIM}">{sub}</span></div></div>'
        for t, s, sub, _ in spaces)

    def rule(icon, tone, title, desc, inbox, push, sound=None):
        def cell(x):
            return f'<span style="width: 84px; display: flex; justify-content: center">{toggle(x) if x is not None else f"<span style={chr(34)}color: var(--color-ink-dim){chr(34)}>–</span>"}</span>'
        return (f'<div style="display: flex; align-items: center; gap: 12px; min-height: 46px; padding: 0 4px; box-shadow: 0 1px 0 var(--color-border)">'
                f'<span style="width: 28px; height: 28px; border-radius: var(--radius-sm); background: {wash(TONES[tone], 16)}; color: var({TONES[tone]}); display: inline-flex; align-items: center; justify-content: center; flex: none">{ic(icon, 15)}</span>'
                f'<div style="flex: 1; min-width: 0; display: grid"><span style="font-size: var(--text-note); font-weight: 600">{title}</span><span style="font-size: var(--text-body-sm); {DIM}">{desc}</span></div>'
                f'{cell(inbox)}{cell(push)}{cell(sound)}</div>')
    colhead = (f'<div style="display: flex; align-items: center; gap: 12px; padding: 0 4px 8px; font-size: 11px; font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; {DIM}">'
               f'<span style="flex: 1">Ereignis</span><span style="width: 84px; text-align: center">Inbox</span><span style="width: 84px; text-align: center">iPhone</span><span style="width: 84px; text-align: center">Ton am Mac</span></div>')
    rules = (rule("help", "waiting", "Frage", "Agent braucht eine Entscheidung", True, True, True)
             + rule("shield", "waiting", "Freigabe", "Befehl, Datei außerhalb des Space, Netzwerk", True, True, True)
             + rule("check-circle", "result", "Ergebnis", "Agent ist fertig und hat etwas geändert", True, False, False)
             + rule("alert", "danger", "Tests rot / Fehler", "Testlauf schlägt fehl oder Agent bricht ab", True, True, False)
             + rule("clock", "idle", "Leerlauf", "Agent ist fertig ohne Änderung", False, False, None)
             + rule("castle", "working", "Sandcastle", "Issue fertig, PR-Entwurf bereit", True, False, False)
             + rule("server", "neutral", "Hintergrund-Job", "Build, Update oder Backup auf einem Server fertig", False, False, False))
    quiet = (f'<div style="display: flex; align-items: center; gap: 12px; margin-top: 16px; padding: 12px 14px; border-radius: var(--radius-row); background: var(--color-surface-raised)">'
             f'{ic("moon", 16, "var(--color-ink-muted)")}<div style="flex: 1; display: grid"><span style="font-size: var(--text-note); font-weight: 600">Ruhezeit 22:00 – 07:30</span>'
             f'<span style="font-size: var(--text-body-sm); {DIM}">Nur Freigaben pingen das iPhone, alles andere wartet in der Inbox.</span></div>{toggle(True)}</div>')
    right = (f'<div style="flex: 1; min-width: 0">'
             f'<div style="display: flex; align-items: center; gap: 10px; margin-bottom: 14px"><span style="width: 3px; height: 18px; border-radius: 2px; background: var({HUES["hollr"]})"></span>'
             f'<b style="font-size: var(--text-title); font-weight: 650">hollr</b>{pill("eigene Regeln", "brand")}<span style="flex: 1"></span>'
             f'<span style="font-size: var(--text-note); color: var(--color-brand); font-weight: 500">Auf Standard zurücksetzen</span></div>'
             f'{colhead}{rules}{quiet}</div>')
    dialog = (f'<div style="position: absolute; left: 50%; top: 48px; width: 880px; margin-left: -440px; border-radius: var(--radius-dialog); background: var(--color-elevated); box-shadow: var(--shadow-overlay); overflow: hidden">'
              f'<div style="display: flex; align-items: center; gap: 12px; padding: 18px 22px 8px">'
              f'<span style="width: 32px; height: 32px; border-radius: var(--radius-md); background: var(--color-accent); color: var(--color-brand); display: inline-flex; align-items: center; justify-content: center">{ic("bell", 17)}</span>'
              f'<div style="flex: 1"><b style="font-size: var(--text-title); font-weight: 650">Benachrichtigungen</b><div style="font-size: var(--text-body-sm); {DIM}">Was in der Inbox landet und was dein iPhone anpingt – pro Space</div></div>{btn("", "ghost", "x")}</div>'
              f'<div style="display: flex; gap: 22px; padding: 14px 22px 20px"><div style="width: 200px; flex: none; display: grid; align-content: start; gap: 2px">{caption("Spaces")}{lst}'
              f'<div style="margin-top: 14px; padding: 12px; border-radius: var(--radius-row); background: var(--color-surface-raised); font-size: var(--text-body-sm); {MUTED}; line-height: 1.5">'
              f'{ic("phone", 14, "var(--color-ink-dim)")}<div style="margin-top: 4px">Push an <b style="font-weight: 600; color: var(--color-ink)">iPhone von Martin</b></div><div style="{DIM}">zuletzt verbunden vor 2 Min.</div></div></div>{right}</div>'
              f'<div style="display: flex; align-items: center; gap: 8px; padding: 12px 22px; background: var(--color-surface-raised)">'
              f'{btn("Test-Benachrichtigung senden", "ghost", "send")}<span style="flex: 1"></span>{btn("Abbrechen", "secondary")}{btn("Sichern", "primary")}</div></div>')
    overlay = f'<div style="position: absolute; inset: 0; background: var(--color-scrim)"></div>{dialog}'
    return with_overlay(desktop("Inbox · Benachrichtigungen einstellen", inbox_main(), nav="inbox", actions=INBOX_ACTIONS), overlay)


def frame_swipe():
    def act(icon, label, var, w=76):
        return (f'<span style="width: {w}px; display: grid; justify-items: center; align-content: center; gap: 4px; color: var(--color-surface); font-size: 11px; font-weight: 650; background: var({var})">'
                f'{ic(icon, 20, "currentColor", 2)}{label}</span>')
    q = pcard(phead("claude", "Recto-Export", "hollr", pill("fragt", "waiting", True), "3 Min."),
              '<div style="margin: 10px 0 12px; font-size: var(--text-body); line-height: 1.45">Seitenleiste als gemeinsames Fragment ablegen oder in jede Seite kopieren?</div>'
              f'<div style="display: grid; gap: 8px">{big("1 · Als Fragment ablegen")}{big("2 · In jede Seite kopieren")}</div>', "waiting")
    # permission card swiped right → Erlauben revealed on the left
    pc = pcard(phead("omp", "TENDR-412 Pairing-Code", "tendr", pill("Freigabe", "waiting", True), "5 Min."),
               f'<div style="margin-top: 10px; padding: 8px 10px; border-radius: var(--radius-md); background: var(--color-field); {MONO}; font-size: var(--text-body-sm); white-space: nowrap; overflow: hidden">$ bun run db:migrate --env staging</div>',
               style="position: relative; transform: translateX(96px); width: 100%; box-sizing: border-box")
    perm = (f'<div style="position: relative; border-radius: var(--radius-lg); overflow: hidden; background: var(--color-brand)">'
            f'<div style="position: absolute; left: 0; top: 0; bottom: 0; display: flex">{act("check", "Erlauben", "--color-brand", 96)}</div>{pc}</div>')
    # result card swiped left → Später / Erledigt revealed on the right
    dc = pcard(phead("codex", "Kartenansicht", "magicfink", pill("fertig", "result", True), "8 Min."),
               f'<div style="margin-top: 8px; font-size: var(--text-note); {MUTED}">Raster übernommen · 14 Tests grün</div>'
               f'<div style="display: flex; align-items: center; gap: 10px; margin-top: 8px">{diffbar(184, 52)}</div>',
               style="position: relative; transform: translateX(-132px); width: 100%; box-sizing: border-box; border-radius: var(--radius-lg) 0 0 var(--radius-lg)")
    done = (f'<div style="position: relative; border-radius: var(--radius-lg); overflow: hidden; background: var(--color-success)">'
            f'<div style="position: absolute; right: 0; top: 0; bottom: 0; display: flex">{act("clock", "Später", "--color-warning", 66)}{act("check", "Erledigt", "--color-success", 66)}</div>{dc}</div>')
    f = pcard(phead("omp", "Dashboard-Limits", "hollr", pill("Tests rot", "danger", True), "14 Min."),
              f'<div style="margin-top: 8px; font-size: var(--text-body-sm); {MONO}; color: var(--color-danger)">✕ pooled() rundet 7d auf</div>')
    hint = (f'<div style="display: flex; justify-content: center; gap: 18px; font-size: var(--text-body-sm); {DIM}; margin: 2px 0">'
            f'<span style="display: inline-flex; align-items: center; gap: 5px">{ic("arrow-right", 13)}Freigeben</span>'
            f'<span style="display: inline-flex; align-items: center; gap: 5px">{ic("arrow-left" if "arrow-left" in ICONS else "chevron-left", 13)}Erledigt · Später</span></div>')
    body = f'<div style="display: grid; gap: 12px">{q}{perm}{done}{f}{hint}</div>'
    return iphone("Inbox", body, tab="inbox", top_right=btn("", "secondary", "filter"), name="Inbox · Wischen")


def keep_ids(name, txt):
    """Re-use the root data-node-id Recto gave each artboard last time."""
    import re
    try:
        old = open(ROOT + name).read()
    except FileNotFoundError:
        return txt
    ids = dict(re.findall(r'data-artboard="([^"]*)"[^>]*?data-node-id="([^"]*)"', old))
    for title, nid in ids.items():
        txt = txt.replace(f'data-artboard="{title}" ', f'data-artboard="{title}" data-node-id="{nid}" ', 1)
    return txt


if __name__ == "__main__":
    p1 = page([frame_inbox(), frame_answer(), frame_multiselect(), frame_filter(), frame_empty(), frame_loading(),
               frame_inbox("hollr-next-light", "Inbox · Hell"), frame_phone(), frame_swipe()], "Inbox")
    p2 = page([frame_overview(), frame_overview("hollr-next-light", "Übersicht · Hell"), frame_usage(), frame_notify(),
               frame_sessions(), frame_sessions_space(), frame_phone_overview()], "Übersicht & Sitzungen")
    for name, txt in (("next-inbox.html", p1), ("next-inbox-2.html", p2)):
        txt = keep_ids(name, txt)
        open(ROOT + name, "w").write(txt)
        print(name, len(txt.encode()) // 1024, "KB")
