"""Hollr Next – „Läufe & Grills“, round 2 (pages/next-sandcastle-tab-2.html).

Martin's feedback on the built tab: run vs grill only differed by a tiny icon; titles carried noise (emoji,
„feat(scope): batch …“, literal \\u2014, keys only); runs showed „läuft“ without progress; the machine switcher above did
nothing for the list; two machines both „mp“; „Sandcastle“ twice (tab + Plugins nav).

Answer: the list is split by kind – „Wartet auf dich“ across both kinds on top, then „Läufe“ and „Grills“, each in its own
state order with its finished ones folded – every row carries a kind badge (castle blue / flame orange), runs show a
continuous bar (children merged or the stage), grills seven step ticks. The switcher gets „Alle“: the one machine scope
of every list that spans machines; Spaces under „Alle“ is grouped by machine. Unique avatar labels (p16 / p14). The tab
is called „Läufe & Grills“; „Sandcastle“ stays the plugin (the board).
"""
import sys

sys.path.insert(0, "/Users/martin/projects/hollr/design/tools/next")
from next_kit import *  # noqa
import next_kit as K
import chat_gen as C
import sandcastle_tab_gen as S

MONO = S.MONO
wash = S.wash

MACHINES = {"MacBook-Pro16": ("p16", "live"), "MacBook-Pro14": ("p14", "waiting"), "workr": ("wr", "live")}
S.MACHINE_TONE.update({"MacBook-Pro16": "live", "MacBook-Pro14": "live", "workr": "live"})

RUN, GRILL = "--color-hue-blue", "--color-hue-orange"

# (kind, pr, keys, issues, summary, machine, pill(text, tone), progress)
#   progress runs: ("bar", pct, text) · grills: ("ticks", step, text)
WAITING = [
    ("grill", None, ["TENDR-979"], [3278], "Lieferscheine als PDF an den Fahrer", "workr", ("wartet", "waiting"), ("ticks", 2, "Schritt 2 · Grill · Frage 4 von 6")),
]
RUNS = [
    ("run", 3772, ["TENDR-1128", "TENDR-1110"], [], "Allergene im Bestellformular", "workr", ("3/5", "working"), ("bar", 0.6, "Bauen · 3 von 5 Kindern gemergt")),
    ("run", None, ["TENDR-1113", "TENDR-1130"], [], "Touren-Übersicht für Fahrer", "MacBook-Pro14", ("PR", "working"), ("bar", 0.66, "PR wird angelegt · 5 von 5 gemergt")),
    ("run", 3809, ["TENDR-1106", "TENDR-1144"], [], "Abweichende Öffnungszeiten", "workr", ("offen", "result"), None),
]
RUNS_DONE = 6
GRILLS = [
    ("grill", None, ["TENDR-585"], [3816], "ADR 0052 doppelt vergeben — eine Entscheidung", "MacBook-Pro16", ("6/7", "working"), ("ticks", 6, "Schritt 6 · Story & Kinder")),
]
GRILLS_DONE = 1
OLDER = 6
BADGE = 4

TONE = {"waiting": "--color-status-waiting", "working": "--color-status-working", "result": "--color-status-result", "success": "--color-success"}


def kbadge(kind, size=18):
    var = GRILL if kind == "grill" else RUN
    inner = (f'<span style="font-size: {size - 7}px; line-height: 1">🔥</span>' if kind == "grill"
             else ic("castle", size - 6, f"var({var})", stroke=2))
    return (f'<span title="{"Grill" if kind == "grill" else "Sandcastle-Lauf"}" style="width: {size}px; height: {size}px; border-radius: 6px; flex: none; display: inline-flex; '
            f'align-items: center; justify-content: center; background: {wash(var, 18)}">{inner}</span>')


def pill(text, tone):
    var = TONE[tone]
    d = f'<span style="width: 5px; height: 5px; border-radius: 50%; background: var({var}); flex: none"></span>' if tone in ("waiting", "working") else ""
    return (f'<span style="display: inline-flex; align-items: center; gap: 4px; height: 18px; padding: 0 7px; border-radius: var(--radius-pill); '
            f'background: {wash(var, 16)}; color: var({var}); font-size: 11px; font-weight: 600; flex: none; white-space: nowrap">{d}{text}</span>')


def prog(p, kind):
    if not p:
        return ""
    mode, v, text = p
    if mode == "ticks":
        ticks = "".join(
            f'<span style="flex: 1; height: 4px; border-radius: 2px; background: {"var(--color-status-working)" if i < v - 1 else ("color-mix(in srgb, var(--color-status-working) 45%, transparent)" if i == v - 1 else "var(--color-wash)")}"></span>'
            for i in range(7))
        bar = f'<span style="flex: none; width: 70px; display: flex; gap: 2px">{ticks}</span>'
    else:
        bar = (f'<span style="flex: none; width: 70px; height: 4px; border-radius: 2px; background: var(--color-wash); overflow: hidden">'
               f'<span style="display: block; width: {round(v * 100)}%; height: 4px; background: var(--color-status-working)"></span></span>')
    return (f'<div style="display: flex; align-items: center; gap: 8px; padding-left: 24px">{bar}'
            f'<span style="min-width: 0; font-size: 10.5px; color: var(--color-ink-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{text}</span></div>')


def short(name):
    """the machine's name in a pill: whole when short, else its unique avatar label (as in the switcher)"""
    return name if len(name) <= 9 else MACHINES[name][0]


def mpill(name):
    return S.mpill(name).replace(f">{name}</span>", f">{short(name)}</span>")


def row(it, pills=True, sel=False):
    kind, pr, keys, issues, summary, machine, (ptext, ptone), p = it
    chips = (S.chip(str(pr), "pr") if pr else "") + S.chip(keys[0]) + (S.chip(f"+{len(keys) - 1}", "more") if len(keys) > 1 else "")
    if issues:
        chips += f'<span style="{MONO}; font-size: 10.5px; color: var(--color-ink-dim); flex: none">#{issues[0]}</span>'
    bg = "background: var(--color-accent);" if sel else ""
    quiet = ptone == "result"
    return (
        f'<div style="display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; padding: 7px 8px 8px; border-radius: var(--radius-md); {bg}">'
        f'<div style="display: flex; align-items: center; gap: 6px; min-width: 0">{kbadge(kind)}'
        f'<span style="flex: 1; min-width: 0; font-size: 13px; font-weight: 550; color: {"var(--color-ink-muted)" if quiet else "var(--color-ink)"}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{summary}</span>'
        f'{pill(ptext, ptone)}</div>'
        f'<div style="display: flex; align-items: center; gap: 4px; padding-left: 24px; min-width: 0">'
        f'<span style="display: flex; flex-wrap: wrap; align-items: center; column-gap: 4px; row-gap: 8px; height: 18px; min-width: 0; overflow: hidden">{chips}</span>'
        f'<span style="flex: 1"></span>{mpill(machine) if pills else ""}</div>'
        f'{prog(p, kind)}</div>'
    )


def head(label, n, icon=None, color="--color-ink-dim", right="", open_=True):
    lead = (f'<span style="width: 6px; height: 6px; border-radius: 50%; background: var({color}); flex: none"></span>' if icon is None
            else (f'<span style="font-size: 10px; line-height: 1">🔥</span>' if icon == "flame" else ic(icon, 12, f"var({color})", stroke=2)))
    return (f'<div style="display: flex; align-items: center; gap: 6px; height: 24px; margin-top: 8px; padding: 0 8px 0 10px; color: var(--color-ink-dim); '
            f'font-size: 11px; font-weight: 600; letter-spacing: 0.5px; text-transform: uppercase">{lead}'
            f'<span style="color: var(--color-ink-muted)">{label}</span><span style="{MONO}; font-weight: 500; letter-spacing: 0">{n}</span>'
            f'<span style="flex: 1"></span><span style="text-transform: none; letter-spacing: 0; font-weight: 500">{right}</span>'
            f'<span style="display: inline-flex; opacity: 0.7">{ic("chevron-down" if open_ else "chevron-right", 11)}</span></div>')


def fold(label, n):
    return (f'<div style="display: flex; align-items: center; gap: 6px; height: 26px; padding: 0 8px 0 32px; color: var(--color-ink-dim); font-size: 12px">'
            f'{ic("check", 12, "var(--color-success)", stroke=2)}<span>{label}</span><span style="{MONO}; font-size: 11px">{n}</span>'
            f'<span style="flex: 1"></span>{ic("chevron-right", 11)}</div>')


def runs_list(machine=None):
    pills = machine is None
    pick = (lambda items: [i for i in items if i[5] == machine]) if machine else (lambda items: items)
    w, r, g = pick(WAITING), pick(RUNS), pick(GRILLS)
    out = []
    if w:
        out.append(head("Wartet auf dich", len(w), color="--color-status-waiting"))
        out.extend(row(i, pills, sel=True) for i in w)
    out.append(head("Läufe", len(r), icon="castle", color=RUN, right=f'{sum(1 for i in r if i[6][1] == "working")} bauen'))
    out.extend(row(i, pills) for i in r)
    out.append(fold("Erledigt", RUNS_DONE if not machine else 2))
    if g or not machine:
        out.append(head("Grills", len(g), icon="flame", right=f'{len(g)} läuft' if g else ""))
        out.extend(row(i, pills) for i in g)
        out.append(fold("Erledigt", GRILLS_DONE))
    out.append(head("Ältere Sitzungen", OLDER if not machine else 2, open_=False))
    return '<div style="display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px">' + "".join(out) + '</div>'


# ---------------------------------------------------------------- switcher with „Alle“

def avatar(label, tone, sel=False, here=False):
    ring = ("box-shadow: 0 0 0 2px var(--color-sidebar), 0 0 0 4px var(--color-brand);" if sel else
            "box-shadow: 0 0 0 2px var(--color-sidebar), 0 0 0 3px var(--color-border-strong);" if here else "")
    fs = 10 if len(label) > 2 else 11
    return (f'<span style="position: relative; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; '
            f'border-radius: 50%; background: var(--color-field); color: var(--color-ink); font-size: {fs}px; font-weight: 650; letter-spacing: -0.2px; {ring} flex: none">{label}'
            f'<span style="position: absolute; right: -1px; bottom: -1px; width: 9px; height: 9px; border-radius: 50%; background: var({K.TONES[tone]}); '
            f'box-shadow: 0 0 0 2px var(--color-sidebar)"></span></span>')


def all_avatar(sel):
    ring = "box-shadow: 0 0 0 2px var(--color-sidebar), 0 0 0 4px var(--color-brand);" if sel else "box-shadow: inset 0 0 0 1px var(--color-border-strong);"
    col = "var(--color-ink)" if sel else "var(--color-ink-muted)"
    return (f'<span title="Alle Maschinen" style="display: inline-flex; align-items: center; justify-content: center; height: 28px; padding: 0 9px; border-radius: var(--radius-pill); '
            f'background: {"var(--color-field)" if sel else "transparent"}; color: {col}; font-size: 11px; font-weight: 650; {ring} flex: none">Alle</span>')


def switcher(scope):
    """scope: None = Alle, else the machine name"""
    avs = "".join(avatar(lbl, tone, sel=scope == name, here=scope is None and name == "workr") for name, (lbl, tone) in MACHINES.items())
    return (f'<div style="display: flex; align-items: center; gap: 9px; padding: 0 4px">{all_avatar(scope is None)}'
            f'<span style="width: 1px; height: 18px; background: var(--color-border-strong); flex: none"></span>{avs}'
            f'<span style="width: 28px; height: 28px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; color: var(--color-ink-dim); box-shadow: inset 0 0 0 1px var(--color-border-strong); flex: none">{ic("plus", 14)}</span></div>')


def toggle(mode):
    def seg(key, icon, n=0):
        on = key == mode
        st = "background: var(--color-elevated); color: var(--color-ink); box-shadow: var(--shadow-card);" if on else "color: var(--color-ink-dim);"
        b = f'<span style="{MONO}; font-size: 10px; font-weight: 700; color: var(--color-status-waiting)">{n}</span>' if n else ""
        w = "padding: 0 6px 0 5px; gap: 3px;" if n else "width: 22px;"
        return f'<span style="display: inline-flex; align-items: center; justify-content: center; {w} height: 18px; border-radius: var(--radius-pill); {st}">{ic(icon, 12)}{b}</span>'
    return (f'<span style="display: inline-flex; padding: 2px; gap: 1px; border-radius: var(--radius-pill); background: var(--color-field); text-transform: none; letter-spacing: 0">'
            f'{seg("spaces", "layers")}{seg("chats", "message")}{seg("sandcastle", "castle", BADGE)}</span>')


def cap(label, mode, right):
    return (f'<div style="display: flex; align-items: center; gap: 6px; height: 26px; padding: 0 4px 0 10px; color: var(--color-ink-dim); '
            f'font-size: 11px; font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase">'
            f'<span style="flex: 1; white-space: nowrap">{label}</span>{toggle(mode)}<span style="width: 22px; display: inline-flex; justify-content: center">{right}</span></div>')


def scope_note(machine):
    return (f'<div style="display: flex; align-items: center; gap: 6px; margin: 2px 4px 0; padding: 5px 8px; border-radius: var(--radius-md); background: var(--color-wash); '
            f'font-size: 11.5px; color: var(--color-ink-muted)">{S.dot("live", 5)}<span style="flex: 1">Nur <b style="font-weight: 600; color: var(--color-ink)">{machine}</b></span>'
            f'<span style="color: var(--color-brand); font-weight: 550">Alle zeigen</span></div>')


SPACES_BY_MACHINE = [
    ("workr", "wr", [("hollr", "--color-hue-purple", ["working", "waiting", "working"]), ("tendr", "--color-hue-cyan", ["working"]), ("magicfink", "--color-hue-pink", [])]),
    ("MacBook-Pro14", "p14", [("tendr", "--color-hue-cyan", ["waiting"]), ("dotfiles", "--color-hue-green", [])]),
    ("MacBook-Pro16", "p16", [("recto", "--color-hue-blue", ["working"])]),
]


def spaces_by_machine():
    out = []
    for name, lbl, spaces in SPACES_BY_MACHINE:
        out.append(f'<div style="display: flex; align-items: center; gap: 7px; height: 24px; margin-top: 8px; padding: 0 8px 0 10px; color: var(--color-ink-muted); font-size: 11.5px; font-weight: 600">'
                   f'{S.dot("live", 6)}<span>{name}</span><span style="{MONO}; font-size: 10.5px; color: var(--color-ink-dim); font-weight: 500">{lbl}</span>'
                   f'<span style="flex: 1"></span><span style="color: var(--color-ink-dim)">{ic("plus", 12)}</span></div>')
        for sp, hue, dots in spaces:
            out.append(f'<div style="display: flex; align-items: center; gap: 9px; height: 30px; padding: 0 10px; border-radius: var(--radius-md)">'
                       f'<span style="width: 3px; height: 14px; border-radius: 2px; background: var({hue}); flex: none"></span>'
                       f'<span style="flex: 1; font-size: var(--text-note); font-weight: 550">{sp}</span>'
                       f'<span style="display: inline-flex; gap: 4px">{"".join(S.dot(d, 6) for d in dots)}</span></div>')
    return '<div style="display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px">' + "".join(out) + '</div>'


def side(mode, scope):
    navs = [("inbox", "Inbox", K._count(2, "waiting")), ("grid", "Übersicht", ""), ("layers", "Spaces", ""),
            ("search", "Suche", '<span style="color: var(--color-ink-dim); font-size: 11px">⌘K</span>')]
    nav_html = "".join(K._nav(i, l, False, r) for i, l, r in navs)
    if mode == "sandcastle":
        body = cap("Läufe &amp; Grills", mode, ic("refresh", 12)) + (scope_note(scope) if scope else "") + runs_list(scope)
    else:
        body = cap("Spaces", mode, ic("plus", 13)) + spaces_by_machine()
    plugins = (f'<div style="display: grid; gap: 2px"><div style="padding-left: 10px">{caption("Plugins")}</div>'
               f'{K._nav("puzzle", "Plugins")}{K._nav("castle", "Sandcastle", right=_board_hint())}</div>')
    return (
        '<aside style="display: flex; flex-direction: column; width: var(--size-sidebar); flex: none; background: var(--color-sidebar); padding: 0 10px 12px; box-sizing: border-box; gap: 12px">'
        '<div style="display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 4px">'
        '<span style="display: inline-flex; gap: 7px">' + "".join(f'<span style="width: 11px; height: 11px; border-radius: 50%; background: {c}"></span>' for c in ("#ff5f57", "#febc2e", "#28c840")) + '</span>'
        f'<span style="flex: 1"></span>{btn("", "ghost", "sidebar", True)}</div>'
        f'{switcher(scope)}'
        f'<nav style="display: grid; gap: 2px">{nav_html}</nav>'
        f'<div style="position: relative; flex: 1; min-height: 0; overflow: hidden; display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 14px"><div style="min-width: 0">{body}</div>{plugins}</div>'
        '<div style="display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
        f'<span style="width: 28px; height: 28px; border-radius: 50%; background: var(--color-field); display: inline-flex; align-items: center; justify-content: center; color: var(--color-live); flex: none">{ic("mic", 15)}</span>'
        '<span style="flex: 1; font-size: var(--text-note); color: var(--color-ink-muted)">Live starten</span><span style="font-size: 11px; color: var(--color-ink-dim)">⌥Space</span></div>'
        '</aside>'
    )


def _board_hint():
    return '<span style="font-size: 11px; color: var(--color-ink-dim)">Board</span>'


def crumbs():
    return (f'<span style="width: 3px; height: 14px; border-radius: 2px; background: var(--color-hue-cyan); flex: none"></span><span>tendr</span>'
            f'{ic("chevron-right", 13)}{badge("omp", 20)}<b style="color: var(--color-ink); font-weight: 600; white-space: nowrap">Grill TENDR-979 · #3278</b>'
            f'<span style="margin-left: 4px">{S.mpill("workr")}</span>')


def desk(title, mode, scope=None, theme="hollr-next"):
    return (
        f'<main data-artboard="{title}" data-design-system="{theme}" style="position: relative; display: flex; box-sizing: border-box; width: 1280px; height: 820px; overflow: hidden; '
        'background: var(--color-surface); color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body)">\n'
        f'{side(mode, scope)}\n'
        '<section style="flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: hidden">\n'
        f'{K.topbar(crumbs(), C.top_actions())}\n'
        f'<div style="flex: 1; min-height: 0; overflow: hidden; position: relative">{S.grill_chat()}</div>\n'
        '</section>\n</main>\n'
    )


# ---------------------------------------------------------------- iPhone

def iphone_frame():
    scope = ('<div style="display: flex; gap: 6px; margin: 0 0 12px; overflow: hidden">'
             + "".join(f'<span style="flex: none; display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 12px; border-radius: var(--radius-pill); font-size: var(--text-note); font-weight: 550; '
                       + ("background: var(--color-brand); color: var(--color-on-brand)" if i == 0 else "background: var(--color-field); color: var(--color-ink-muted)") + f'">{l}</span>'
                       for i, l in enumerate(["Alle", "workr", "MacBook-Pro14", "MacBook-Pro16"])) + '</div>')
    segs = ('<div style="display: flex; padding: 3px; gap: 2px; border-radius: var(--radius-pill); background: var(--color-field); margin: 0 0 10px">'
            + "".join(f'<span style="flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 30px; border-radius: var(--radius-pill); font-size: var(--text-note); font-weight: 550; '
                      + ("background: var(--color-elevated); color: var(--color-ink); box-shadow: var(--shadow-card)" if k == "s" else "color: var(--color-ink-muted)") + f'">{l}</span>'
                      for k, l in (("a", "Spaces"), ("b", "Chats"), ("s", "Läufe &amp; Grills"))) + '</div>')

    def group(label, lead, items, done=None):
        rows = "".join(f'<div style="padding: 4px 6px; {"" if i == len(items) - 1 and not done else "box-shadow: inset 0 -1px 0 var(--color-border);"}">{row(it)}</div>' for i, it in enumerate(items))
        if done:
            rows += (f'<div style="display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 14px; color: var(--color-ink-muted); font-size: var(--text-note)">'
                     f'{ic("check", 14, "var(--color-success)", stroke=2)}<span style="flex: 1">Erledigt</span><span style="{MONO}; font-size: 12px; color: var(--color-ink-dim)">{done}</span>{ic("chevron-right", 15, "var(--color-ink-dim)")}</div>')
        return (f'<div style="display: flex; align-items: center; gap: 6px; margin: 0 4px 6px; color: var(--color-ink-dim); font-size: 12px; font-weight: 600; letter-spacing: 0.5px; text-transform: uppercase">'
                f'{lead}<span style="color: var(--color-ink-muted)">{label}</span><span style="{MONO}; font-weight: 500">{len(items)}</span></div>'
                f'<div style="border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card); overflow: hidden; margin-bottom: 14px">{rows}</div>')
    body = (segs + scope
            + group("Wartet auf dich", '<span style="width: 6px; height: 6px; border-radius: 50%; background: var(--color-status-waiting)"></span>', WAITING)
            + group("Läufe", ic("castle", 13, f"var({RUN})", stroke=2), RUNS[:2], RUNS_DONE)
            + group("Grills", '<span style="font-size: 11px">🔥</span>', GRILLS, GRILLS_DONE))
    return iphone("Spaces", body, tab="spaces", name="Läufe & Grills", top_right=btn("", "secondary", "refresh"))


if __name__ == "__main__":
    S.write("next-sandcastle-tab-2.html", [
        desk("Läufe & Grills · Alle · dunkel", "sandcastle"),
        desk("Läufe & Grills · Alle · hell", "sandcastle", theme="hollr-next-light"),
        desk("Läufe & Grills · nur MacBook-Pro14", "sandcastle", scope="MacBook-Pro14"),
        desk("Spaces · Alle, nach Maschine", "spaces"),
        iphone_frame(),
    ], "Läufe & Grills")
