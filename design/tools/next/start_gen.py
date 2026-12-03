"""Hollr Next – one start tab „Inbox“ instead of Inbox + Übersicht (pages/next-start.html).

Martin's real data (3 machines, ~45 spaces, ~50 sessions) made the Übersicht unusable: a chip cloud of every
space, 51 equal terminal-tail cards, a big usage card. One calm vertical priority list replaces both:
  1. Braucht dich   – questions, Freigaben, agents that wait: answered right here (the Inbox cards)
  2. Neu fertig     – unread results in prose (one or two lines), open / mark read
  3. Arbeitet gerade – one line per session: what it does in words, progress or time, machine
  4. Ruhig          – collapsed („34 weitere Sitzungen“), opens a dense list by space; > 24 h behind „Ältere“
Sandcastle / grill sessions show in 1–3 with their castle / 🔥 mark, never in „Ruhig“ (sidebar „Sandcastle“).
No spaces chip cloud (the sidebar has them), limits as a small element in the header, machine filter as pills.
"""
import sys

sys.path.insert(0, "/Users/martin/projects/hollr/design/tools/next")
from next_kit import *  # noqa
import next_kit as K

MONO = "font-family: var(--font-mono)"
DIM = "color: var(--color-ink-dim)"
MUTED = "color: var(--color-ink-muted)"
ELL = "white-space: nowrap; overflow: hidden; text-overflow: ellipsis"


def wash(var, pct=14):
    return f"color-mix(in srgb, var({var}) {pct}%, transparent)"


# ---------------------------------------------------------------- space hues: the app's spaceSlot (FNV-1a, top 3 bits)

SLOTS = ["--color-brand", "--color-hue-purple", "--color-hue-orange", "--color-hue-cyan", "--color-hue-pink", "--color-hue-green", "--color-hue-blue", "--color-hue-yellow"]


def hue(name):
    h = 0x811C9DC5
    for b in name.lower().encode():
        h = ((h ^ b) * 0x01000193) & 0xFFFFFFFF
    return SLOTS[h >> 29]


# ---------------------------------------------------------------- data (the same as the harness' heavy scenario)

MACHINES = ["MacBook-Pro16", "workr", "MacBook-Pro14"]
# per machine: what needs you there (the pill count)
NEEDS_BY = {"MacBook-Pro16": 2, "workr": 1, "MacBook-Pro14": 0}

FRESH = [
    # agent, title, space, machine, mark, when, text, error
    ("omp", "PR 3809", "Sandcastle tendr · PR 3809", "workr", "castle", "vor 12 Min.",
     "PR #3809 ist gemergt. TENDR-1106 und TENDR-1144 stehen auf „Done“, der Testserver tendr-pr-3809 ist abgebaut.", False),
    ("omp", "Toggl: Connect Toggl MCP", "Chats", "workr", None, "vor 52 Min.",
     "Toggl ist verbunden, die Zeiten vom 29. November sind importiert. Nächster Schritt: die Projekte den Kunden zuordnen.", False),
    ("omp", "Sushi Tickets", "tendr", "MacBook-Pro16", None, "vor 55 Min.",
     "TENDR-1102 und TENDR-1103 sind angelegt und mit der Sushi-Bestellung verlinkt. Die Schätzung fehlt noch – Patrick ist markiert.", False),
    ("omp", "DOWN: Ausfälle des ilims", "ilims", "MacBook-Pro16", None, "vor 2 Std.",
     "3 von 41 Checks rot – api.ilims.de antwortet seit 10:42 mit 502", True),
]

WORKING = [
    # agent, title, space, machine, mark, step, progress (done, total) or None, elapsed
    ("omp", "GRILL: Auto-grill TENDR-1087", "Auto-Grill TENDR-1087 · #3815", "MacBook-Pro16", "grill", "Schritt 4 · Spec/ADR-PR schreiben", (3, 7), "49 Min."),
    ("omp", "QUEUE: Sandcastle-Warteschlange", "Sandcastle tendr · Touren 2", "workr", "castle", "Runde 2 · #3771 im Code-Review", (3, 5), "1 Std. 11 Min."),
    ("omp", "PR 3772 · TENDR-1128", "PR 3772 · TENDR-1128 TENDR-1110", "workr", "castle", "e2e-Tests in Chromium nachstellen", None, "36 Min."),
    ("omp", "AKTE: Kundenakte an Recto", "TENDR-1150-kundenakte-recto", "MacBook-Pro16", None, "Wartet auf die Fixer im Hintergrund", (3, 8), "1 Std. 4 Min."),
    ("omp", "Redesign Hollr", "hollr", "MacBook-Pro14", None, "Wartet auf die Release-Builds", None, "12 Min."),
    ("omp", "Refinement", "tendr", "MacBook-Pro16", None, "JIRA-Board gegen main abgleichen", None, "3 Std. 27 Min."),
    ("claude", "dependency-updater", "dependency-updater", "workr", None, "pnpm outdated lesen", None, "21 Min."),
    ("omp", "Buzz Konfig", "~", "MacBook-Pro16", None, "ssh workr · Alias prüfen", None, "8 Min."),
]

# Ruhig, last 24 h: (space, machine, when of the newest, rows (agent, title, last words, when))
QUIET = [
    ("tendr", "MacBook-Pro16", "vor 3 Std.", [
        ("omp", "Patricks Touren", "Tour-Stopps stehen jetzt im RCS-Format, die Tests sind grün.", "vor 3 Std."),
        ("omp", "Werktag-Begriff", "„Werktag“ heißt in der Oberfläche jetzt „Liefertag“.", "vor 7 Std."),
    ]),
    ("omp", "MacBook-Pro16", "vor 4 Std.", [
        ("omp", "omp", "Schick mir den Screenshot oder die Meldung, dann schaue ich nach.", "vor 4 Std."),
        ("omp", "CANVAS: Optimize magicfink", "Als Nächstes solltest du den Pull machen und dann bauen.", "vor 6 Std."),
    ]),
    ("bpg", "workr", "vor 5 Std.", [
        ("omp", "BPG-515 Linientypen", "Die Linientypen sind französisch übersetzt, zwei Begriffe sind offen.", "vor 5 Std."),
        ("omp", "bpg Import", "Der Import der Linien läuft ohne Fehler durch.", "vor 11 Std."),
    ]),
    ("haccp", "MacBook-Pro16", "vor 8 Std.", [
        ("omp", "Temperaturlog", "Die Export-Spalten passen jetzt zur Vorlage des Amts.", "vor 8 Std."),
    ]),
    ("gourmetta-bestellung", "workr", "vor 10 Std.", [
        ("omp", "Bestellsystem", "Die Bestellfrist ist auf 14 Uhr umgestellt und dokumentiert.", "vor 10 Std."),
    ]),
    ("hollr", "MacBook-Pro14", "vor 13 Std.", [
        ("omp", "workr update", "Die App ist deployt, der Testlauf 41641 steht in JIRA.", "vor 13 Std."),
        ("shell", "Terminal", "~/projects/hollr", "vor 15 Std."),
    ]),
]
QUIET_RECENT = sum(len(g[3]) for g in QUIET)  # 10
QUIET_OLDER = 24
QUIET_TOTAL = QUIET_RECENT + QUIET_OLDER  # 34
QUIET_SPACES = 19


# ---------------------------------------------------------------- small parts

SCOPE = None  # the sidebar switcher: None = Alle (machine pills), else one machine (no pills)


def mpill(name):
    """the machine a session runs on (only while the switcher shows „Alle“)"""
    if SCOPE:
        return ""
    return (f'<span style="display: inline-flex; align-items: center; gap: 4px; height: 18px; padding: 0 7px 0 6px; border-radius: var(--radius-pill); '
            f'background: var(--color-wash); {MUTED}; font-size: 11px; font-weight: 500; flex: none; white-space: nowrap">{dot("live", 5)}{name}</span>')


def mark(kind):
    if kind == "grill":
        return '<span title="Grill" style="flex: none; font-size: 12px; line-height: 1">🔥</span>'
    if kind == "castle":
        return f'<span title="Sandcastle" style="flex: none; display: inline-flex; {DIM}">{ic("castle", 13)}</span>'
    return ""


def space_lbl(name, size=12, shrink=True):
    return (f'<span style="display: inline-flex; align-items: center; gap: 6px; min-width: 0; {"flex: 0 20 auto;" if shrink else "flex: none;"} '
            f'font-size: {size}px; {MUTED}; white-space: nowrap; overflow: hidden">'
            f'<span style="width: 3px; height: 11px; border-radius: 2px; background: var({hue(name)}); flex: none"></span>'
            f'<span style="overflow: hidden; text-overflow: ellipsis">{name}</span></span>')


def kbd(k):
    return (f'<span style="display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 4px; box-sizing: border-box; '
            f'border-radius: 5px; box-shadow: inset 0 0 0 1px var(--color-border-strong); font: 600 11px/1 var(--font-mono); {DIM}">{k}</span>')


def bar(pct, var, w=52, h=3):
    return (f'<span style="display: block; width: {w}px; height: {h}px; border-radius: {h}px; background: var(--color-wash); overflow: hidden; flex: none">'
            f'<span style="display: block; width: {pct}%; height: 100%; border-radius: {h}px; background: var({var})"></span></span>')


def cap(label, n, var, right="", open_=None, top=26):
    chev = "" if open_ is None else f'<span style="display: inline-flex; opacity: 0.8">{ic("chevron-down" if open_ else "chevron-right", 12)}</span>'
    return (f'<div style="display: flex; align-items: center; gap: 7px; margin: {top}px 0 10px; {DIM}; font-size: var(--text-caption); font-weight: 600; '
            f'letter-spacing: 0.6px; text-transform: uppercase">'
            f'<span style="width: 6px; height: 6px; border-radius: 50%; background: var({var}); flex: none"></span>'
            f'<span style="{MUTED}">{label}</span><span style="{MONO}; font-weight: 500; letter-spacing: 0">{n}</span>{chev}'
            f'<span style="flex: 1"></span><span style="display: inline-flex; align-items: center; gap: 6px; text-transform: none; letter-spacing: 0; font-weight: 500">{right}</span></div>')


def group(rows):
    return (f'<div style="display: grid; grid-template-columns: minmax(0, 1fr); background: var(--color-surface-raised); border-radius: var(--radius-lg); box-shadow: var(--shadow-card); overflow: hidden">'
            + "".join(rows) + '</div>')


def sep(i):
    return "" if i == 0 else "box-shadow: inset 0 1px 0 var(--color-border);"


# ---------------------------------------------------------------- Braucht dich (the Inbox cards)

def card_head(agent, title, space, machine, tag, when, mark_=None, br=None):
    b = (f'<span style="display: inline-flex; align-items: center; gap: 4px; font-size: 12px; {DIM}; {MONO}; white-space: nowrap; overflow: hidden; flex: 0 100 auto; min-width: 0">'
         f'{ic("branch", 12)}{br}</span>') if br else ""
    return (f'<div style="display: flex; align-items: center; gap: 10px; min-width: 0">{badge(agent)}'
            f'<div style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 9px; white-space: nowrap; overflow: hidden">'
            f'<b style="font-size: var(--text-subheading); font-weight: 600; flex: none">{title}</b>{mark(mark_)}{space_lbl(space)}{mpill(machine)}{b}</div>'
            f'{tag}<span style="font-size: 12px; {DIM}; white-space: nowrap; flex: none">{when}</span></div>')


def ibox(head, body, glow=False):
    g = (f"box-shadow: var(--glow-waiting), var(--shadow-card); background: color-mix(in srgb, var(--color-status-waiting) 5%, var(--color-surface-raised));" if glow else "")
    return card(f'{head}<div style="padding-left: 34px; margin-top: 8px">{body}</div>', f"padding: 14px 18px; {g}")


def choice(n, text, rec=False):
    r = '<span style="font-size: 11px; font-weight: 600; color: var(--color-brand)">empfohlen</span>' if rec else ""
    return (f'<span style="display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 12px 0 8px; border-radius: var(--radius-md); '
            f'background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border); font-size: var(--text-note); font-weight: 500; white-space: nowrap">{kbd(n)}{text}{r}</span>')


def own(text="Eigene Antwort …"):
    return (f'<span style="flex: 1; display: inline-flex; align-items: center; gap: 8px; min-width: 0; height: 32px; padding: 0 10px; white-space: nowrap; overflow: hidden; '
            f'{DIM}; font-size: var(--text-note)">{ic("message", 14)}{text}</span>')


def perm_card(glow=True, narrow=False):
    note = "" if narrow else f'<span style="flex: 1"></span><span style="font-family: var(--font-body); {DIM}">Migration 0981 auf staging</span>'
    always = "" if narrow else btn("Immer erlauben in TENDR-978-…", "secondary")
    body = (f'<div style="padding: 9px 12px; border-radius: var(--radius-md); background: var(--color-field); {MONO}; font-size: 12px; display: flex; gap: 8px; white-space: nowrap; min-width: 0; overflow: hidden">'
            f'<span style="{DIM}">$</span><span style="overflow: hidden; text-overflow: ellipsis">pnpm prisma migrate deploy --env staging</span>{note}</div>'
            f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 12px">{btn("Erlauben", "primary", "check")}{always}{btn("Ablehnen", "danger")}'
            f'<span style="flex: 1"></span><span style="display: inline-flex; gap: 6px; align-items: center; font-size: 11px; {DIM}; white-space: nowrap">{kbd("⌘⏎")} freigeben</span></div>')
    return ibox(card_head("claude", "Bestellschluss umstellen", "TENDR-978-bestellschluss-umstellen", "workr", pill("Freigabe", "waiting", True), "vor 4 Min."), body, glow)


def ask_card(narrow=False):
    body = ('<div style="font-size: var(--text-body); line-height: 1.5">Frage 3 von 6 · Soll der Lieferschein <b style="font-weight: 600">zusätzlich</b> per SMS-Link an den Fahrer '
            'gehen oder <b style="font-weight: 600">statt</b> des Ausdrucks?</div>'
            f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 12px">{choice("1", "Zusätzlich", rec=True)}{choice("2", "Statt des Ausdrucks")}{"" if narrow else own()}</div>')
    return ibox(card_head("omp", "GRILL: Auto-grill TENDR-1129", "Auto-Grill TENDR-1129 · #3693", "MacBook-Pro16", pill("fragt", "waiting", True), "vor 9 Min.", "grill"), body)


def wait_card():
    body = ('<div style="font-size: var(--text-body); line-height: 1.5">16 von Patricks Tickets stehen auf „Testing“. Die letzten drei hängen an TENDR-1131 – soll ich sie bis Freitag einplanen?</div>'
            f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 12px">{own("Antworten …")}{btn("Terminal", "secondary", "terminal", True)}{btn("Ansehen", "secondary", "eye", True)}</div>')
    return ibox(card_head("omp", "Patricks Tickets", "tendr", "MacBook-Pro16", pill("wartet", "waiting", True), "vor 1 Std."), body)


# ---------------------------------------------------------------- Neu fertig

def result_row(r, i, sel=False):
    agent, title, space, machine, mk, when, text, err = r
    t = (f'<span style="color: var(--color-danger); {MONO}; font-size: 12px">✕ {text}</span>' if err else text)
    tag = pill("Fehler", "danger", True) if err else ""
    bg = "background: var(--color-accent);" if sel else ""
    acts = (f'<span style="display: inline-flex; gap: 4px; align-items: center; flex: none">{btn("", "ghost", "check", True)}{btn("Öffnen", "secondary", None, True)}</span>')
    return (f'<div style="display: flex; gap: 10px; padding: 11px 14px 12px; {sep(i)} {bg}">'
            f'<span style="padding-top: 1px">{badge(agent, 22)}</span>'
            f'<div style="flex: 1; min-width: 0; display: grid; gap: 3px">'
            f'<div style="display: flex; align-items: center; gap: 8px; min-width: 0; white-space: nowrap">'
            f'<b style="font-size: var(--text-note); font-weight: 600; flex: none">{title}</b>{mark(mk)}{space_lbl(space)}{mpill(machine)}{tag}'
            f'<span style="flex: 1"></span><span style="font-size: 12px; {DIM}; flex: none">{when}</span></div>'
            f'<div style="font-size: var(--text-note); line-height: 1.5; color: var(--color-ink); opacity: 0.88; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden">{t}</div>'
            f'</div>{acts}</div>')


def fresh_section(rows=FRESH, top=26):
    return (cap("Neu fertig", len(rows), "--color-status-result", f'<span style="{DIM}">{ic("check", 13)}</span><span style="{MUTED}">Alle als gesehen</span>', top=top)
            + group([result_row(r, i, sel=(i == 0 and False)) for i, r in enumerate(rows)]))


# ---------------------------------------------------------------- Arbeitet gerade

def work_row(r, i):
    agent, title, space, machine, mk, step, prog, el = r
    right = (f'<span style="display: inline-flex; align-items: center; gap: 8px; flex: none; width: 104px; justify-content: flex-end">'
             + (f'<span style="font: 500 11px/1 var(--font-mono); {MUTED}">{prog[0]}/{prog[1]}</span>{bar(round(prog[0] / prog[1] * 100), "--color-status-working", 44)}'
                if prog else f'<span style="font: 500 11px/1 var(--font-mono); {MUTED}; white-space: nowrap">{el}</span>') + '</span>')
    return (f'<div style="display: flex; align-items: center; gap: 10px; height: 40px; padding: 0 14px; {sep(i)}">'
            f'{badge(agent, 20)}'
            f'<b style="font-size: var(--text-note); font-weight: 600; flex: 0 1 auto; min-width: 0; max-width: 42%; {ELL}">{title}</b>{mark(mk)}'
            f'<span style="flex: 1 1 0; min-width: 0; font-size: var(--text-note); {DIM}; {ELL}">{step}</span>'
            f'<span style="display: inline-flex; max-width: 190px; min-width: 0">{space_lbl(space)}</span>{mpill(machine)}{right}</div>')


def working_section(rows=WORKING, top=26):
    return cap("Arbeitet gerade", len(rows), "--color-status-working", f'<span style="{MUTED}">Alle Sitzungen →</span>', top=top) + group([work_row(r, i) for i, r in enumerate(rows)])


# ---------------------------------------------------------------- Ruhig

def quiet_collapsed(top=26, total=None, spaces=None, last="vor 3 Std."):
    total = QUIET_TOTAL if total is None else total
    spaces = QUIET_SPACES if spaces is None else spaces
    return (cap("Ruhig", total, "--color-ink-dim", open_=False, top=top)
            + f'<div style="display: flex; align-items: center; gap: 10px; height: 44px; padding: 0 14px; border-radius: var(--radius-lg); box-shadow: inset 0 0 0 1px var(--color-border)">'
            f'<span style="{DIM}">{ic("chevron-right", 14)}</span>'
            f'<span style="font-size: var(--text-note); font-weight: 500">{total} weitere Sitzungen</span>'
            f'<span style="font-size: var(--text-note); {DIM}">in {spaces} Spaces · zuletzt {last}</span><span style="flex: 1"></span>'
            f'<span style="font-size: 12px; {DIM}">ohne Sandcastle</span></div>')


def quiet_row(r):
    agent, title, line, when = r
    return (f'<div style="display: flex; align-items: center; gap: 10px; height: 32px; padding: 0 14px 0 24px">'
            f'{badge(agent, 18)}<span style="font-size: var(--text-note); font-weight: 500; flex: none; max-width: 36%; {ELL}">{title}</span>'
            f'<span style="flex: 1; min-width: 0; font-size: var(--text-note); {DIM}; {ELL}">{line}</span>'
            f'<span style="font-size: 12px; {DIM}; flex: none; white-space: nowrap">{when}</span></div>')


def quiet_group(g, i):
    space, machine, when, rows = g
    head = (f'<div style="display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 14px; {sep(i)}">'
            f'<span style="width: 3px; height: 13px; border-radius: 2px; background: var({hue(space)}); flex: none"></span>'
            f'<b style="font-size: var(--text-note); font-weight: 600">{space}</b>{mpill(machine)}'
            f'<span style="{MONO}; font-size: 11px; {DIM}">{len(rows)}</span></div>')
    return head + "".join(quiet_row(r) for r in rows) + '<div style="height: 4px"></div>'


def quiet_open(top=26):
    older = (f'<div style="display: flex; align-items: center; gap: 10px; height: 40px; padding: 0 14px; margin-top: 10px; border-radius: var(--radius-lg); box-shadow: inset 0 0 0 1px var(--color-border)">'
             f'<span style="{DIM}">{ic("chevron-right", 14)}</span><span style="font-size: var(--text-note); font-weight: 500">Ältere</span>'
             f'<span style="{MONO}; font-size: 11px; {DIM}">{QUIET_OLDER}</span><span style="font-size: var(--text-note); {DIM}">länger als 24 Std. still</span></div>')
    return (cap("Ruhig", QUIET_TOTAL, "--color-ink-dim", f'<span style="{MUTED}">Zuklappen</span>', open_=True, top=top)
            + group([quiet_group(g, i) for i, g in enumerate(QUIET)]) + older)


# ---------------------------------------------------------------- header

def limits_chip():
    def prov(name, a, b):
        col = "--color-warning" if max(a, b) >= 80 else "--color-ink-muted"
        return (f'<span style="display: inline-flex; align-items: center; gap: 7px">'
                f'<span style="font-size: 12px; {MUTED}">{name}</span>'
                f'<span style="display: grid; gap: 2px">{bar(a, "--color-success", 30, 3)}{bar(b, "--color-warning" if b >= 80 else "--color-success", 30, 3)}</span>'
                f'<span style="font: 600 11px/1 var(--font-mono); color: var({col})">{b} %</span></span>')
    return (f'<span title="Nutzungslimits · 5 Std. oben, Woche unten" style="display: inline-flex; align-items: center; gap: 14px; height: 30px; padding: 0 12px; border-radius: var(--radius-pill); '
            f'background: var(--color-field); flex: none">{prov("Claude", 34, 82)}{prov("ChatGPT", 12, 71)}</span>')


def space_chip():
    return (f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border-radius: var(--radius-pill); background: var(--color-field); '
            f'box-shadow: inset 0 0 0 1px var(--color-border); font-size: 12px; {MUTED}; white-space: nowrap; flex: none">Space <b style="color: var(--color-ink); font-weight: 600">alle</b>{ic("chevron-down", 12)}</span>')


def header(sub):
    """title + summary left; the space filter, the limits and the keys right. The machine comes from the sidebar's
    switcher (Alle / one machine) – no own machine filter here."""
    return (f'<div style="display: flex; align-items: flex-end; gap: 10px; flex-wrap: wrap">'
            f'<div style="flex: 1 0 auto"><h1 style="margin: 0; font-size: var(--text-display); line-height: var(--leading-display); letter-spacing: var(--tracking-display); font-weight: 650">Inbox</h1>'
            f'<div style="margin-top: 6px; font-size: var(--text-note); {MUTED}; white-space: nowrap">{sub}</div></div>'
            f'<div style="display: flex; align-items: center; gap: 8px">{space_chip()}{limits_chip()}{btn("", "ghost", "help", True)}</div></div>')


SUB = ('<span style="color: var(--color-status-waiting); font-weight: 500">3 brauchen dich</span> · 4 neu fertig · 8 arbeiten · 34 ruhig')
SUB_CALM = 'Nichts offen · 8 arbeiten · 34 ruhig'
SUB_WORKR = ('<span style="color: var(--color-status-waiting); font-weight: 500">1 braucht dich</span> · 2 neu fertig · 3 arbeiten · 9 ruhig · auf workr')


def column(inner, w=880):
    return f'<div style="height: 100%; overflow: hidden; padding: 12px 28px 28px; box-sizing: border-box"><div style="max-width: {w}px; margin: 0 auto">{inner}</div></div>'


def needs_section(narrow=False):
    return (cap("Braucht dich", 3, "--color-status-waiting", f'{kbd("1")} {kbd("2")} <span style="{MUTED}">antworten</span>', top=24)
            + f'<div style="display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px">{perm_card(narrow=narrow)}{ask_card(narrow)}{wait_card()}</div>')


def main_full(narrow=False):
    return column(header(SUB) + needs_section(narrow) + fresh_section() + working_section() + quiet_collapsed())


def main_workr():
    """the switcher on workr: only workr's sessions, no machine pills"""
    global SCOPE
    SCOPE = "workr"
    pick = lambda rows, k=3: [r for r in rows if r[k] == "workr"]
    html = column(header(SUB_WORKR)
                  + cap("Braucht dich", 1, "--color-status-waiting", f'{kbd("⌘⏎")} <span style="{MUTED}">freigeben</span>', top=24) + perm_card()
                  + fresh_section(pick(FRESH)) + working_section(pick(WORKING)) + quiet_collapsed(total=9, spaces=6, last="vor 5 Std."))
    SCOPE = None
    return html


def main_quiet_open():
    # scrolled down: the end of „Arbeitet gerade“, then „Ruhig“ open
    return (f'<div style="height: 100%; overflow: hidden; padding: 0 28px 28px; box-sizing: border-box"><div style="max-width: 880px; margin: 0 auto">'
            f'<div style="margin-top: -10px">{group([work_row(r, i + 1) for i, r in enumerate(WORKING[5:])])}</div>'
            f'{quiet_open()}</div></div>')


def calm_banner():
    halo = (f'<span style="width: 40px; height: 40px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; flex: none; '
            f'background: {wash("--color-success", 14)}; box-shadow: inset 0 0 0 1px {wash("--color-success", 35)}; color: var(--color-success)">{ic("check", 20, stroke=2.2)}</span>')
    return (f'<div style="display: flex; align-items: center; gap: 14px; margin-top: 24px; padding: 16px 18px; border-radius: var(--radius-lg); '
            f'background: color-mix(in srgb, var(--color-success) 6%, var(--color-surface-raised)); box-shadow: var(--shadow-card)">{halo}'
            f'<div style="flex: 1; min-width: 0"><b style="font-size: var(--text-subheading); font-weight: 600">Alles erledigt</b>'
            f'<div style="font-size: var(--text-note); {MUTED}; margin-top: 2px">Kein Agent wartet auf dich. Zuletzt beantwortet: <b style="color: var(--color-ink); font-weight: 600">Patricks Tickets</b> vor 6 Min.</div></div>'
            f'{btn("Live starten", "secondary", "mic")}{btn("Neue Sitzung", "primary", "plus")}</div>')


def main_calm():
    return column(header(SUB_CALM) + calm_banner() + working_section() + quiet_collapsed())


# ---------------------------------------------------------------- desktop shell (sidebar without „Übersicht“)

SIDE_SPACES = [("tendr", ["working", "working", "waiting"]), ("omp", ["result"]), ("bpg", []), ("haccp", []), ("ilims", ["result"]),
               ("gourmetta-bestellsystem", []), ("TENDR-1150-kundenakte-recto", ["working"]), ("magicfink", []), ("~", ["working"]), ("Chats", [])]


def side(scope=None):
    machines = [("p16", "MacBook-Pro16", "waiting", False), ("wr", "workr", "waiting", scope == "workr"), ("p14", "MacBook-Pro14", "live", False)]
    ring = "box-shadow: 0 0 0 2px var(--color-sidebar), 0 0 0 4px var(--color-brand);" if scope is None else "box-shadow: inset 0 0 0 1px var(--color-border-strong);"
    alle = (f'<span title="Alle Maschinen" style="display: inline-flex; align-items: center; justify-content: center; height: 28px; padding: 0 9px; border-radius: var(--radius-pill); '
            f'background: var(--color-field); color: var(--color-ink); font-size: 11px; font-weight: 650; flex: none; {ring}">Alle</span>')
    navs = ("".join([K._nav("inbox", "Inbox", True, K._count(3, "waiting")), K._nav("layers", "Spaces"),
                     K._nav("search", "Suche", False, '<span style="color: var(--color-ink-dim); font-size: 11px">⌘K</span>')]))
    rows = "".join(
        f'<div style="display: flex; align-items: center; gap: 9px; height: 30px; padding: 0 10px; border-radius: var(--radius-md)">'
        f'<span style="width: 3px; height: 14px; border-radius: 2px; background: var({hue(n)}); flex: none"></span>'
        f'<span style="flex: 1; min-width: 0; font-size: var(--text-note); font-weight: 550; {ELL}">{n}</span>'
        f'<span style="display: inline-flex; gap: 4px">{"".join(dot(d, 6) for d in ds)}</span></div>' for n, ds in SIDE_SPACES)

    def seg(icon, on=False, n=0):
        st = "background: var(--color-elevated); color: var(--color-ink); box-shadow: var(--shadow-card);" if on else "color: var(--color-ink-dim);"
        b = f'<span style="{MONO}; font-size: 10px; font-weight: 700; color: var(--color-status-waiting)">{n}</span>' if n else ""
        w = "padding: 0 6px 0 5px; gap: 3px;" if n else "width: 22px;"
        return f'<span style="display: inline-flex; align-items: center; justify-content: center; {w} height: 18px; border-radius: var(--radius-pill); {st}">{ic(icon, 12)}{b}</span>'
    toggle = (f'<span style="display: inline-flex; padding: 2px; gap: 1px; border-radius: var(--radius-pill); background: var(--color-field)">'
              f'{seg("layers", True)}{seg("message")}{seg("castle", False, 4)}</span>')
    capr = (f'<div style="display: flex; align-items: center; gap: 6px; height: 26px; padding: 0 4px 0 10px; {DIM}; font-size: 11px; font-weight: 600; letter-spacing: 0.6px; '
            f'text-transform: uppercase"><span style="flex: 1">Spaces</span>{toggle}<span style="width: 22px; display: inline-flex; justify-content: center">{ic("plus", 13)}</span></div>')
    return (
        '<aside style="display: flex; flex-direction: column; width: var(--size-sidebar); flex: none; background: var(--color-sidebar); padding: 0 10px 12px; box-sizing: border-box; gap: 14px">'
        '<div style="display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 4px">'
        '<span style="display: inline-flex; gap: 7px">' + "".join(f'<span style="width: 11px; height: 11px; border-radius: 50%; background: {c}"></span>' for c in ("#ff5f57", "#febc2e", "#28c840")) + '</span>'
        f'<span style="flex: 1"></span>{btn("", "ghost", "sidebar", True)}</div>'
        '<div style="display: flex; align-items: center; gap: 10px; padding: 0 6px">' + alle + "".join(K._machine(*m) for m in machines)
        + f'<span style="width: 28px; height: 28px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; color: var(--color-ink-dim); box-shadow: inset 0 0 0 1px var(--color-border-strong)">{ic("plus", 14)}</span></div>'
        f'<nav style="display: grid; gap: 2px">{navs}</nav>'
        f'<div style="position: relative; flex: 1; min-height: 0; overflow: hidden"><div>{capr}<div style="display: grid; gap: 2px">{rows}</div></div>'
        f'<div style="margin-top: 14px; display: grid; gap: 2px"><div style="padding-left: 10px">{caption("Plugins")}</div>{K._nav("puzzle", "Plugins")}{K._nav("castle", "Sandcastle")}</div></div>'
        '<div style="display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
        f'<span style="width: 28px; height: 28px; border-radius: 50%; background: var(--color-field); display: inline-flex; align-items: center; justify-content: center; color: var(--color-live); flex: none">{ic("mic", 15)}</span>'
        '<span style="flex: 1; font-size: var(--text-note); color: var(--color-ink-muted)">Live starten</span><span style="font-size: 11px; color: var(--color-ink-dim)">⌥Space</span></div>'
        '<div style="display: flex; align-items: center; gap: 10px; padding: 0 6px">'
        f'<span style="width: 26px; height: 26px; border-radius: 50%; background: linear-gradient(135deg, var(--color-hue-blue), var(--color-hue-purple)); color: white; display: inline-flex; align-items: center; justify-content: center">{ic("settings", 14)}</span>'
        '<span style="flex: 1; font-size: var(--text-note); color: var(--color-ink-muted)">Einstellungen</span><span style="font-size: 11px; color: var(--color-ink-dim)">⌘,</span></div>'
        '</aside>')


ACTIONS = btn("", "ghost", "bell") + btn("Neue Sitzung", "primary", "plus")


def desk(title, main, theme="hollr-next", w=1280, h=820, scope=None):
    top = K.topbar("", ACTIONS)
    if w < 1200:
        top = top.replace("width: 320px", "width: 240px")
    return (
        f'<main data-artboard="{title}" data-design-system="{theme}" style="position: relative; display: flex; box-sizing: border-box; width: {w}px; height: {h}px; overflow: hidden; '
        'background: var(--color-surface); color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body)">\n'
        f'{side(scope)}\n<section style="flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: hidden">\n{top}\n'
        f'<div style="flex: 1; min-height: 0; overflow: hidden; position: relative">{main}</div>\n</section>\n</main>\n')


# ---------------------------------------------------------------- iPhone: the Inbox tab with the same order

def phone():
    def pcap(label, n, var, right=""):
        return (f'<div style="display: flex; align-items: center; gap: 6px; margin: 12px 4px 6px; {DIM}; font-size: 12px; font-weight: 600; letter-spacing: 0.5px; text-transform: uppercase">'
                f'<span style="width: 6px; height: 6px; border-radius: 50%; background: var({var})"></span><span style="{MUTED}">{label}</span>'
                f'<span style="{MONO}; font-weight: 500">{n}</span><span style="flex: 1"></span><span style="text-transform: none; letter-spacing: 0; font-weight: 500; {MUTED}">{right}</span></div>')

    def phead(agent, title, machine, tag, mk=None):
        return (f'<div style="display: flex; align-items: center; gap: 8px; min-width: 0">{badge(agent, 22)}'
                f'<b style="font-size: 15px; font-weight: 600; flex: 0 1 auto; min-width: 0; {ELL}">{title}</b>{mark(mk)}<span style="flex: 1"></span>{tag}</div>')

    def pcard(inner, glow=False):
        g = (f"box-shadow: var(--glow-waiting), var(--shadow-card); background: color-mix(in srgb, var(--color-status-waiting) 5%, var(--color-surface-raised));" if glow else "")
        return f'<div style="padding: 12px 14px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card); {g}">{inner}</div>'

    def big(text, kind="secondary", icon=None):
        return btn(text, kind, icon).replace("height: 32px", "height: 38px").replace("flex: none", "flex: 1; justify-content: center")
    def mseg(k, n):
        on = k == "Alle"
        st = "background: var(--color-brand); color: var(--color-on-brand)" if on else f"background: var(--color-field); {MUTED}"
        cnt = f' <b style="color: var(--color-status-waiting)">{n}</b>' if n else ""
        return (f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 30px; padding: 0 12px; border-radius: var(--radius-pill); flex: none; '
                f'font-size: 13px; font-weight: 550; {st}">{"" if on else dot("live", 6)}{k}{cnt}</span>')
    segs = ('<div style="display: flex; gap: 6px; margin: 0 0 4px; overflow: hidden">'
            + "".join(mseg(k, n) for k, n in (("Alle", 0), ("MacBook-Pro16", 2), ("workr", 1), ("MacBook-Pro14", 0))) + '</div>')
    perm = pcard(phead("claude", "Bestellschluss umstellen", "workr", pill("Freigabe", "waiting", True))
                 + f'<div style="display: flex; align-items: center; gap: 6px; margin: 6px 0 0 30px">{mpill("workr")}{space_lbl("TENDR-978-bestellschluss…")}</div>'
                 + f'<div style="margin-top: 10px; padding: 8px 10px; border-radius: var(--radius-md); background: var(--color-field); {MONO}; font-size: 12px; {ELL}"><span style="{DIM}">$ </span>pnpm prisma migrate deploy --env staging</div>'
                 + f'<div style="display: flex; gap: 8px; margin-top: 10px">{big("Erlauben", "primary", "check")}{big("Ablehnen", "danger")}</div>', glow=True)
    ask = pcard(phead("omp", "GRILL: Auto-grill TENDR-1129", "MacBook-Pro16", pill("fragt", "waiting", True), "grill")
                + '<div style="margin-top: 8px; font-size: 14px; line-height: 1.45">Soll der Lieferschein zusätzlich per SMS-Link an den Fahrer gehen oder statt des Ausdrucks?</div>'
                + f'<div style="display: flex; gap: 8px; margin-top: 10px">{big("Zusätzlich")}{big("Statt Ausdruck")}</div>')
    wait = (f'<div style="display: flex; align-items: center; gap: 10px; height: 48px; padding: 0 14px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
            f'{badge("omp", 22)}<span style="flex: 1; min-width: 0; display: grid"><b style="font-size: 14px; font-weight: 600; {ELL}">Patricks Tickets</b>'
            f'<span style="font-size: 12px; {DIM}; {ELL}">soll ich die letzten drei bis Freitag einplanen?</span></span>{pill("wartet", "waiting", True)}</div>')

    def prow(agent, title, line, when, mk=None, err=False, last=False):
        s = "" if last else "box-shadow: inset 0 -1px 0 var(--color-border);"
        lc = f"color: var(--color-danger); {MONO}; font-size: 12px" if err else f"{MUTED}; font-size: 13px"
        return (f'<div style="display: flex; gap: 10px; padding: 10px 14px; {s}">{badge(agent, 22)}<div style="flex: 1; min-width: 0; display: grid; gap: 2px">'
                f'<div style="display: flex; align-items: center; gap: 6px"><b style="font-size: 14px; font-weight: 600; {ELL}">{title}</b>{mark(mk)}<span style="flex: 1"></span>'
                f'<span style="font-size: 12px; {DIM}; white-space: nowrap">{when}</span></div>'
                f'<div style="{lc}; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden">{line}</div></div></div>')
    fresh = (f'<div style="border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card); overflow: hidden">'
             + prow("omp", "PR 3809", "PR #3809 ist gemergt, der Testserver ist abgebaut.", "12 Min.", "castle", last=True)
             + '</div>')

    def link_row(label, n, sub, var):
        return (f'<div style="display: flex; align-items: center; gap: 10px; height: 46px; padding: 0 14px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card); margin-top: 6px">'
                f'<span style="width: 6px; height: 6px; border-radius: 50%; background: var({var})"></span><b style="font-size: 14px; font-weight: 600">{label}</b>'
                f'<span style="{MONO}; font-size: 12px; {DIM}">{n}</span><span style="flex: 1; min-width: 0; font-size: 12px; {DIM}; text-align: right; {ELL}">{sub}</span>'
                f'{ic("chevron-right", 15, "var(--color-ink-dim)")}</div>')
    body = (segs + pcap("Braucht dich", 3, "--color-status-waiting") + f'<div style="display: grid; gap: 8px">{perm}{ask}{wait}</div>'
            + pcap("Neu fertig", 4, "--color-status-result", "3 weitere") + fresh
            + link_row("Arbeitet gerade", 8, "Grill TENDR-1087 · Refinement …", "--color-status-working")
            + link_row("Ruhig", QUIET_TOTAL, "in 19 Spaces", "--color-ink-dim"))
    top_right = (f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px; border-radius: var(--radius-pill); background: var(--color-field); '
                 f'font: 600 11px/1 var(--font-mono); color: var(--color-warning)">{bar(82, "--color-warning", 22, 3)}82 %</span>')
    return iphone("Inbox", body, tab="inbox", name="Inbox", top_right=top_right, inbox_count=3)


# ---------------------------------------------------------------- write

def write(name, frames, title):
    import os
    import re
    path = "/Users/martin/projects/hollr/design/pages/" + name
    html = page(frames, title)
    if os.path.exists(path):
        old = open(path).read()
        ids = dict(re.findall(r'<main data-artboard="([^"]*)"[^>]*?data-node-id="([^"]*)"', old))
        for t, nid in ids.items():
            html = html.replace(f'<main data-artboard="{t}"', f'<main data-artboard="{t}" data-node-id="{nid}"', 1)
    open(path, "w").write(html)
    print("wrote", path, len(html.encode()))


if __name__ == "__main__":
    write("next-start.html", [
        desk("Start · Inbox · dunkel", main_full()),
        desk("Start · Inbox · hell", main_full(), "hollr-next-light"),
        desk("Start · Ruhig ausgeklappt", main_quiet_open()),
        desk("Start · nichts offen", main_calm()),
        desk("Start · nur workr", main_workr(), scope="workr"),
        desk("Start · 1024 px", main_full(narrow=True), w=1024),
        phone(),
    ], "Start (Inbox + Übersicht)")
