"""Hollr Next – the sidebar's third mode „Sandcastle“ (pages/next-sandcastle-tab.html).

Spaces · Chats · Sandcastle in the sidebar caption; the Sandcastle mode lists every machine's runs, grills and
leftover Sandcastle sessions in one list, grouped by state, each with a machine pill. The old „Sandcastle & Grills“
group under the Spaces list is gone (frame „Spaces · ohne Sandcastle-Gruppe“). iPhone: the same list as the third
segment of the Spaces tab.
"""
import sys

sys.path.insert(0, "/Users/martin/projects/hollr/design/tools/next")
from next_kit import *  # noqa
import next_kit as K
import chat_gen as C

MONO = "font-family: var(--font-mono)"


def wash(var, pct=14):
    return f"color-mix(in srgb, var({var}) {pct}%, transparent)"


# ---------------------------------------------------------------- data (one list for all machines)

MACHINE_TONE = {"workr": "live", "mac-mini": "live", "build-01": "danger"}

# (kind, pr, keys, issue, summary, machine, state, extra)
#   kind: grill | run | session; state: waiting | working | review | done | closed | older
#   extra: grills (step, label) · runs (round, merged, total)
SECTIONS = [
    ("waiting", "Wartet auf dich", "--color-status-waiting", [
        ("grill", None, ["TENDR-979"], 3278, "Abholzeiten je Standort", "workr", "waiting", (2, "Grill")),
    ]),
    ("working", "Läuft", "--color-status-working", [
        ("grill", None, ["TENDR-1145"], 3776, "Rechnungsexport als CSV", "mac-mini", "working", (4, "Spec/ADR-PR")),
        ("run", None, ["TENDR-1113", "TENDR-1130"], None, "Touren-Übersicht für Fahrer", "workr", "working", (2, 3, 5)),
    ]),
    ("review", "PR offen", "--color-status-result", [
        ("run", 3772, ["TENDR-1128", "TENDR-1110"], None, "Allergene im Bestellformular", "workr", "review", None),
    ]),
    ("done", "Erledigt", "--color-success", [
        ("run", 3809, ["TENDR-1106", "TENDR-1144"], None, "Lieferscheine drucken", "workr", "done", None),
        ("run", 3771, ["TENDR-1120"], None, "Kantinenplan als PDF", "build-01", "done", None),
        ("run", 3663, ["TENDR-1104"], None, "Abweichende Öffnungszeiten", "mac-mini", "closed", None),
    ]),
]
OLDER = 2
BADGE = 3  # waiting + working


# ---------------------------------------------------------------- small parts

def chip(text, kind="key"):
    if kind == "pr":
        return (f'<span style="display: inline-flex; align-items: center; gap: 3px; height: 18px; padding: 0 5px 0 4px; border-radius: 6px; background: var(--color-field); '
                f'color: var(--color-ink); {MONO}; font-size: 10px; font-weight: 600; flex: none; white-space: nowrap">{ic("git", 10, stroke=2)}{text}</span>')
    if kind == "more":
        return f'<span style="{MONO}; font-size: 10.5px; color: var(--color-ink-dim); flex: none">{text}</span>'
    return (f'<span style="display: inline-flex; align-items: center; height: 18px; padding: 0 4px; border-radius: 6px; box-shadow: inset 0 0 0 1px var(--color-border-strong); '
            f'color: var(--color-ink-muted); {MONO}; font-size: 10px; font-weight: 500; flex: none; white-space: nowrap">{text}</span>')


def mpill(name, compact=False):
    """the machine an item runs on: coloured dot by online state + name"""
    tone = MACHINE_TONE[name]
    col = "var(--color-ink-muted)"
    return (f'<span title="{name}" style="display: inline-flex; align-items: center; gap: 4px; height: 16px; padding: 0 6px 0 5px; border-radius: var(--radius-pill); '
            f'background: var(--color-wash); color: {col}; font-size: 10.5px; font-weight: 500; flex: none; white-space: nowrap">{dot(tone, 5)}{name}</span>')


def spill(state, extra):
    """the status pill at the right of the first line"""
    def p(text, var, with_dot=False):
        d = f'<span style="width: 5px; height: 5px; border-radius: 50%; background: var({var}); flex: none"></span>' if with_dot else ""
        return (f'<span style="display: inline-flex; align-items: center; gap: 4px; height: 18px; padding: 0 7px; border-radius: var(--radius-pill); '
                f'background: {wash(var, 16)}; color: var({var}); font-size: 11px; font-weight: 600; flex: none; white-space: nowrap">{d}{text}</span>')
    if state == "waiting":
        return p("wartet", "--color-status-waiting", True)
    if state == "working":
        return p(f"{extra[0]}/7" if len(extra) == 2 else f"{extra[1]}/{extra[2]}", "--color-status-working", True)
    if state == "review":
        return p("offen", "--color-status-result")
    if state == "done":
        return p("gemergt", "--color-success")
    if state == "closed":
        return p("geschlossen", "--color-ink-dim")
    return ""


def kind_icon(kind):
    if kind == "grill":
        return '<span style="width: 14px; flex: none; text-align: center; font-size: 11px; line-height: 1">🔥</span>'
    return f'<span style="width: 14px; flex: none; display: inline-flex; justify-content: center; color: var(--color-ink-dim)">{ic("castle", 13)}</span>'


def progress(state, extra):
    if state != "working":
        return ""
    if len(extra) == 2:
        pct, label = (extra[0] - 1) / 7, f"Schritt {extra[0]} · {extra[1]}"
    else:
        pct, label = extra[1] / extra[2], f"Runde {extra[0]} · {extra[1]} von {extra[2]} gemergt"
    return (f'<div style="display: flex; align-items: center; gap: 8px">'
            f'<span style="flex: 1; height: 4px; border-radius: 2px; background: var(--color-wash); overflow: hidden">'
            f'<span style="display: block; width: {round(pct * 100)}%; height: 4px; border-radius: 2px; background: var(--color-status-working)"></span></span>'
            f'<span style="font-size: 10.5px; color: var(--color-ink-dim); white-space: nowrap">{label}</span></div>')


def item(it, sel=False):
    kind, pr, keys, issue, summary, machine, state, extra = it
    chips = (chip(str(pr), "pr") if pr else "") + chip(keys[0]) + (chip(f"+{len(keys) - 1}", "more") if len(keys) > 1 else "")
    if issue:
        chips += f'<span style="{MONO}; font-size: 10.5px; color: var(--color-ink-dim); flex: none">#{issue}</span>'
    bg = "background: var(--color-accent);" if sel else ""
    sum_col = "var(--color-ink)" if sel or state in ("waiting", "working") else "var(--color-ink-muted)"
    return (
        f'<div style="display: grid; gap: 4px; padding: 7px 8px 8px; border-radius: var(--radius-md); {bg}">'
        f'<div style="display: flex; align-items: center; gap: 5px; min-width: 0">{kind_icon(kind)}'
        f'<span style="flex: 1; min-width: 0; font-size: 13px; font-weight: 550; color: {sum_col}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{summary}</span>'
        f'{spill(state, extra)}</div>'
        f'<div style="display: flex; align-items: center; gap: 4px; min-width: 0">'
        f'<span style="display: flex; align-items: center; gap: 4px; min-width: 0; overflow: hidden">{chips}</span>'
        f'<span style="flex: 1"></span>{mpill(machine)}</div>'
        f'{progress(state, extra)}</div>'
    )


def sec_head(label, var, n, open_=True):
    chev = ic("chevron-down" if open_ else "chevron-right", 11)
    return (f'<div style="display: flex; align-items: center; gap: 6px; height: 24px; margin-top: 6px; padding: 0 8px 0 10px; color: var(--color-ink-dim); '
            f'font-size: 11px; font-weight: 600; letter-spacing: 0.5px; text-transform: uppercase">'
            f'<span style="width: 6px; height: 6px; border-radius: 50%; background: var({var}); flex: none"></span>'
            f'<span style="color: var(--color-ink-muted)">{label}</span><span style="{MONO}; font-weight: 500; letter-spacing: 0">{n}</span>'
            f'<span style="flex: 1"></span><span style="display: inline-flex; opacity: 0.7">{chev}</span></div>')


def mode_toggle(mode):
    def seg(key, icon, badge_n=0):
        on = key == mode
        st = "background: var(--color-elevated); color: var(--color-ink); box-shadow: var(--shadow-card);" if on else "color: var(--color-ink-dim);"
        b = (f'<span style="{MONO}; font-size: 10px; font-weight: 700; color: var(--color-status-waiting)">{badge_n}</span>') if badge_n else ""
        w = "padding: 0 6px 0 5px; gap: 3px;" if badge_n else "width: 22px;"
        return (f'<span role="radio" style="display: inline-flex; align-items: center; justify-content: center; {w} height: 18px; border-radius: var(--radius-pill); {st}">'
                f'{ic(icon, 12)}{b}</span>')
    return (f'<span style="display: inline-flex; padding: 2px; gap: 1px; border-radius: var(--radius-pill); background: var(--color-field); text-transform: none; letter-spacing: 0">'
            f'{seg("spaces", "layers")}{seg("chats", "message")}{seg("sandcastle", "castle", BADGE)}</span>')


def cap(label, mode, right=""):
    return (f'<div style="display: flex; align-items: center; gap: 6px; height: 26px; padding: 0 4px 0 10px; color: var(--color-ink-dim); '
            f'font-size: 11px; font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase">'
            f'<span style="flex: 1">{label}</span>{mode_toggle(mode)}{right}</div>')


def sandcastle_list(sel_title="Abholzeiten je Standort"):
    out = []
    for key, label, var, items in SECTIONS:
        out.append(sec_head(label, var, len(items)))
        out.extend(item(it, it[4] == sel_title) for it in items)
    out.append(sec_head("Ältere", "--color-ink-dim", OLDER, open_=False))
    return '<div style="display: grid; gap: 1px">' + "".join(out) + '</div>'


def spaces_list():
    rows = []
    for name, hue, sessions in K.SPACES:
        dots = "".join(dot(s[2], 6) for s in sessions)
        rows.append(f'<div style="display: flex; align-items: center; gap: 9px; height: 30px; padding: 0 10px; border-radius: var(--radius-md)">'
                    f'<span style="width: 3px; height: 14px; border-radius: 2px; background: var({hue}); flex: none"></span>'
                    f'<span style="flex: 1; font-size: var(--text-note); font-weight: 550; color: var(--color-ink)">{name}</span>'
                    f'<span style="display: inline-flex; gap: 4px">{dots}</span></div>')
    hidden = (f'<div style="display: flex; align-items: center; gap: 6px; height: 26px; padding: 0 4px 0 10px; color: var(--color-ink-dim); font-size: 11px; font-weight: 600; '
              f'letter-spacing: 0.6px; text-transform: uppercase"><span style="flex: 1">Versteckt</span>{ic("chevron-right", 12)}</div>')
    return '<div style="display: grid; gap: 2px">' + "".join(rows) + '</div><div style="height: 8px"></div>' + hidden


# ---------------------------------------------------------------- desktop

def side(mode):
    machines = [("wr", "workr", "waiting", True), ("mm", "mac-mini", "live", False), ("b1", "build-01", "danger", False)]
    navs = [("inbox", "Inbox", "inbox", K._count(2, "waiting")), ("grid", "Übersicht", "overview", ""),
            ("layers", "Spaces", "spaces", ""), ("search", "Suche", "search", '<span style="color: var(--color-ink-dim); font-size: 11px">⌘K</span>')]
    nav_html = "".join(K._nav(i, l, False, r) for i, l, key, r in navs)
    if mode == "sandcastle":
        body = cap("Sandcastle", mode, f'<span style="width: 22px; display: inline-flex; justify-content: center">{ic("refresh", 12)}</span>') + sandcastle_list()
    else:
        body = cap("Spaces", mode, f'<span style="width: 22px; display: inline-flex; justify-content: center">{ic("plus", 13)}</span>') + spaces_list()
    plugins = (f'<div style="display: grid; gap: 2px"><div style="padding-left: 10px">{caption("Plugins")}</div>{K._nav("puzzle", "Plugins")}{K._nav("castle", "Sandcastle")}</div>')
    fade = ('<div style="position: absolute; left: 0; right: 0; bottom: 0; height: 28px; background: linear-gradient(transparent, var(--color-sidebar)); pointer-events: none"></div>'
            if mode == "sandcastle" else "")
    return (
        '<aside style="display: flex; flex-direction: column; width: var(--size-sidebar); flex: none; background: var(--color-sidebar); padding: 0 10px 12px; box-sizing: border-box; gap: 12px">'
        '<div style="display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 4px">'
        '<span style="display: inline-flex; gap: 7px">' + "".join(f'<span style="width: 11px; height: 11px; border-radius: 50%; background: {c}"></span>' for c in ("#ff5f57", "#febc2e", "#28c840")) + '</span>'
        f'<span style="flex: 1"></span>{btn("", "ghost", "sidebar", True)}</div>'
        '<div style="display: flex; align-items: center; gap: 10px; padding: 0 6px">'
        + "".join(K._machine(*m) for m in machines)
        + f'<span style="width: 28px; height: 28px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; color: var(--color-ink-dim); box-shadow: inset 0 0 0 1px var(--color-border-strong)">{ic("plus", 14)}</span></div>'
        f'<nav style="display: grid; gap: 2px">{nav_html}</nav>'
        f'<div style="position: relative; flex: 1; min-height: 0; overflow: hidden; display: grid; align-content: start; gap: 14px"><div>{body}</div>{"" if mode == "sandcastle" else plugins}{fade}</div>'
        '<div style="display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
        f'<span style="width: 28px; height: 28px; border-radius: 50%; background: var(--color-field); display: inline-flex; align-items: center; justify-content: center; color: var(--color-live); flex: none">{ic("mic", 15)}</span>'
        '<span style="flex: 1; font-size: var(--text-note); color: var(--color-ink-muted)">Live starten</span><span style="font-size: 11px; color: var(--color-ink-dim)">⌥Space</span></div>'
        '<div style="display: flex; align-items: center; gap: 10px; padding: 0 6px">'
        f'<span style="width: 26px; height: 26px; border-radius: 50%; background: linear-gradient(135deg, var(--color-hue-blue), var(--color-hue-purple)); color: white; display: inline-flex; align-items: center; justify-content: center">{ic("settings", 14)}</span>'
        '<span style="flex: 1; font-size: var(--text-note); color: var(--color-ink-muted)">Einstellungen</span><span style="font-size: 11px; color: var(--color-ink-dim)">⌘,</span></div>'
        '</aside>'
    )


def grill_chat():
    u = C.user_msg("/lul-workr-grill-jira-ticket TENDR-979", "09:12")
    q = C.waiting_card("help", "omp fragt · wartet seit 6 min", (
        '<div style="font-size: var(--text-title); font-weight: 600; line-height: 1.35">Gelten die Abholzeiten je Standort auch für Vorbestellungen, oder nur für den Tagesverkauf?</div>'
        '<div style="display: grid; gap: 8px">'
        + C.big_choice(1, "Für beides", "Vorbestellungen prüfen die Abholzeit des Standorts beim Absenden", sel=True, rec=True)
        + C.big_choice(2, "Nur Tagesverkauf", "Vorbestellungen behalten die bisherigen festen Zeiten")
        + '<div style="display: flex; align-items: center; gap: 10px; height: 44px; padding: 0 14px; border-radius: var(--radius-row); box-shadow: inset 0 0 0 1px var(--color-border); color: var(--color-ink-dim); font-size: var(--text-note)">'
        + ic("edit", 14) + 'Eigene Antwort …</div></div>'
        '<div style="display: flex; align-items: center; gap: 8px; font-size: var(--text-body-sm); color: var(--color-ink-dim)">'
        '<span>1–2 wählen · ⌘⏎ antworten</span><span style="flex: 1"></span>' + btn("Antworten", "primary", None, True) + '</div>'),
        pill("Frage 3 von 5", "waiting"))
    turn = (f'<div style="display: grid; gap: 12px">{C.agent_head("omp", "omp", "claude-opus-4-5", "09:18")}'
            f'{C.summary(["9 Schritte", "Ticket und 4 Kommentare gelesen"], "5:40 min", icons=("file", "search", "globe"))}'
            '<p style="margin: 0; line-height: 1.6">Das Ticket will Abholzeiten pro Standort statt einer Zeit für alle Kantinen. Zwei Fragen habe ich schon geklärt; bei der dritten brauche ich dich:</p>'
            f'{q}</div>')
    comp = C.composer(chips=False)
    return C.chat_main(u + turn, comp, pad=150, rail_on=False)


def crumbs_grill():
    return (f'<span style="width: 3px; height: 14px; border-radius: 2px; background: var(--color-hue-cyan); flex: none"></span><span>tendr</span>'
            f'{ic("chevron-right", 13)}{badge("omp", 20)}<b style="color: var(--color-ink); font-weight: 600; white-space: nowrap">Grill TENDR-979 · #3278</b>'
            f'<span style="margin-left: 4px">{mpill("workr")}</span>')


def desk(title, mode, theme="hollr-next"):
    return (
        f'<main data-artboard="{title}" data-design-system="{theme}" style="position: relative; display: flex; box-sizing: border-box; width: 1280px; height: 820px; overflow: hidden; '
        'background: var(--color-surface); color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body)">\n'
        f'{side(mode)}\n'
        '<section style="flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: hidden">\n'
        f'{K.topbar(crumbs_grill(), C.top_actions())}\n'
        f'<div style="flex: 1; min-height: 0; overflow: hidden; position: relative">{grill_chat()}</div>\n'
        '</section>\n</main>\n'
    )


# ---------------------------------------------------------------- iPhone

def phone_item(it, last=False):
    kind, pr, keys, issue, summary, machine, state, extra = it
    chips = (chip(str(pr), "pr") if pr else "") + "".join(chip(k) for k in keys[:2])
    if issue:
        chips += f'<span style="{MONO}; font-size: 11px; color: var(--color-ink-dim)">#{issue}</span>'
    sep = "" if last else "box-shadow: inset 0 -1px 0 var(--color-border);"
    prog = progress(state, extra).replace("gap: 8px", "gap: 8px") if state == "working" else ""
    return (f'<div style="display: grid; gap: 5px; padding: 11px 14px; {sep}">'
            f'<div style="display: flex; align-items: center; gap: 6px">{kind_icon(kind)}{chips}<span style="flex: 1"></span>{spill(state, extra)}</div>'
            f'<div style="display: flex; align-items: center; gap: 8px"><span style="flex: 1; min-width: 0; font-size: var(--text-body); font-weight: 550; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{summary}</span>'
            f'{mpill(machine)}</div>{prog}</div>')


def iphone_frame():
    segs = ('<div style="display: flex; padding: 3px; gap: 2px; border-radius: var(--radius-pill); background: var(--color-field); margin: 0 0 14px">'
            + "".join(f'<span style="flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 30px; border-radius: var(--radius-pill); font-size: var(--text-note); font-weight: 550; '
                      + ("background: var(--color-elevated); color: var(--color-ink); box-shadow: var(--shadow-card)" if k == "sandcastle" else "color: var(--color-ink-muted)") + f'">{l}{b}</span>'
                      for k, l, b in (("spaces", "Spaces", ""), ("chats", "Chats", ""),
                                      ("sandcastle", "Sandcastle", f'<span style="min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; background: {wash("--color-status-waiting", 20)}; color: var(--color-status-waiting); font-size: 10.5px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center">{BADGE}</span>')))
            + '</div>')
    groups = []
    for key, label, var, items in SECTIONS[:3]:
        groups.append(f'<div style="display: flex; align-items: center; gap: 6px; margin: 0 4px 6px; color: var(--color-ink-dim); font-size: 12px; font-weight: 600; letter-spacing: 0.5px; text-transform: uppercase">'
                      f'<span style="width: 6px; height: 6px; border-radius: 50%; background: var({var})"></span><span style="color: var(--color-ink-muted)">{label}</span><span style="{MONO}; font-weight: 500">{len(items)}</span></div>'
                      '<div style="border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card); overflow: hidden; margin-bottom: 16px">'
                      + "".join(phone_item(it, i == len(items) - 1) for i, it in enumerate(items)) + '</div>')
    done = SECTIONS[3]
    groups.append(f'<div style="display: flex; align-items: center; gap: 6px; height: 44px; padding: 0 14px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
                  f'<span style="width: 6px; height: 6px; border-radius: 50%; background: var(--color-success)"></span><span style="font-weight: 550">Erledigt</span>'
                  f'<span style="{MONO}; font-size: 12px; color: var(--color-ink-dim)">{len(done[3])}</span><span style="flex: 1"></span>'
                  f'<span style="font-size: 12px; color: var(--color-ink-dim)">Ältere {OLDER}</span>{ic("chevron-right", 15, "var(--color-ink-dim)")}</div>')
    return iphone("Spaces", segs + "".join(groups), tab="spaces", name="Sandcastle", top_right=btn("", "secondary", "refresh"))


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
    write("next-sandcastle-tab.html", [
        desk("Sandcastle-Tab · dunkel", "sandcastle"),
        desk("Sandcastle-Tab · hell", "sandcastle", "hollr-next-light"),
        desk("Spaces · ohne Sandcastle-Gruppe", "spaces"),
        iphone_frame(),
    ], "Sandcastle-Tab")
