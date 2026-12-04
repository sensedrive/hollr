"""Hollr Next – „Läufe & Grills“, round 3: calmer (pages/next-sandcastle-tab-3.html).

Martin: „Optisch wuselt das mir noch zu sehr“ and „Ich will diese Läufe und Grills nicht verstecken können“.
Answer: one dense line per entry (title left, state as quiet text right), a second line only when it says something
(progress, PR, ticket, machine as dim text); no kind icon inside „Läufe“/„Grills“ (the header says it) – the kind mark
stays only in the mixed „Wartet auf dich“; colour only where it needs you (amber waits, violet runs); no hide button;
„Ältere Sitzungen“ folded and one dim line each.
"""
import sys

sys.path.insert(0, "/Users/martin/projects/hollr/design/tools/next")
from next_kit import *  # noqa
import next_kit as K
import sandcastle_tab_gen as S
import sandcastle_tab2_gen as T

MONO = S.MONO

# (kind, title, state, meta parts, progress, machine)
#   state: ("waiting"|"working"|"review"|"done"|"closed", text) · progress: ("ticks", step) | ("bar", pct) | None
WAITING = [
    ("grill", "Lieferscheine als PDF an den Fahrer", ("waiting", "wartet"), ["TENDR-979", "#3278"], ("ticks", 2), "workr"),
]
RUNS = [
    ("run", "Touren-Übersicht für Fahrer", ("working", "3/5"), ["Runde 2", "TENDR-1113 +1"], ("bar", 0.6), "workr"),
    ("session", "tendr", ("working", "läuft"), [], None, "MacBook-Pro16"),
]
RUNS_DONE = [
    ("run", "Schnellerfassung – Bestellungen mehrerer Kunden", ("done", "gemergt"), ["#3990", "TENDR-1153"], None, "MacBook-Pro16"),
    ("run", "Abweichende Öffnungszeiten und Feiertage", ("done", "gemergt"), ["#3809", "TENDR-1106 +3"], None, "MacBook-Pro16"),
    ("run", "Tour-Stopps wie im RCS", ("closed", "geschlossen"), ["#3769", "TENDR-1112"], None, "workr"),
]
GRILLS = [
    ("grill", "design-v3: Info-Zeichen mit Link ins Handbuch an Karten", ("working", "4/7"), ["Spec/ADR-PR", "TENDR-1132", "#3695"], ("ticks", 4), "MacBook-Pro16"),
]
GRILLS_DONE = 0
OLDER = [("haccp", "MacBook-Pro16"), ("tendr", "workr"), ("Touren 2 Patrick 26.1", "workr"), ("Touren Patrick 26.11.", "workr"),
         ("tendr", "workr"), ("ilims", "workr")]

STATE_COL = {"waiting": "var(--color-status-waiting)", "working": "var(--color-status-working)", "review": "var(--color-ink-muted)",
             "done": "var(--color-ink-dim)", "closed": "var(--color-ink-dim)"}


def state(st):
    kind, text = st
    d = (f'<span style="width: 6px; height: 6px; border-radius: 50%; background: {STATE_COL[kind]}; flex: none"></span>'
         if kind in ("waiting", "working") else "")
    col = STATE_COL[kind] if kind in ("waiting", "working") else STATE_COL[kind]
    return (f'<span style="display: inline-flex; align-items: center; gap: 5px; flex: none; font-size: 11.5px; font-weight: {600 if kind in ("waiting", "working") else 500}; '
            f'color: {col}; white-space: nowrap">{d}{text}</span>')


def progress(p):
    if not p:
        return ""
    mode, v = p
    if mode == "ticks":
        return ('<span style="flex: none; width: 42px; display: flex; gap: 2px">'
                + "".join(f'<span style="flex: 1; height: 3px; border-radius: 2px; background: '
                          f'{"var(--color-status-working)" if i < v - 1 else ("color-mix(in srgb, var(--color-status-working) 45%, transparent)" if i == v - 1 else "var(--color-wash)")}"></span>'
                          for i in range(7)) + '</span>')
    return (f'<span style="flex: none; width: 42px; height: 3px; border-radius: 2px; background: var(--color-wash); overflow: hidden">'
            f'<span style="display: block; width: {round(v * 100)}%; height: 3px; background: var(--color-status-working)"></span></span>')


def meta_text(parts, machine, pills):
    out = []
    for p in parts:
        mono = p.startswith("#") or p[:1].isupper() and "-" in p and p.split()[0].split("-")[-1].isdigit()
        out.append(f'<span style="{MONO + "; font-size: 10.5px" if mono else ""}">{p}</span>')
    return '<span style="color: var(--color-ink-dim); opacity: 0.6">·</span>'.join(out)


def row(it, pills=True, mark=False, sel=False):
    kind, title, st, parts, p, machine = it
    bg = "background: var(--color-accent);" if sel else ""
    lead = T.kbadge(kind, 16) if mark else ""
    quiet = st[0] in ("done", "closed", "review")
    has_meta = bool(parts or p)
    inline_machine = (f'<span style="flex: none; font-size: 11px; color: var(--color-ink-dim)">{T.short(machine)}</span>'
                      if pills and not has_meta else "")
    line2 = ""
    mach = f'<span style="flex: none">{T.short(machine)}</span>' if pills else ""
    if has_meta:
        line2 = (f'<div style="display: flex; align-items: center; gap: 7px; padding-left: {22 if mark else 0}px; min-width: 0; font-size: 11px; color: var(--color-ink-dim)">'
                 f'{progress(p)}<span style="display: inline-flex; gap: 5px; min-width: 0; white-space: nowrap; overflow: hidden">{meta_text(parts, machine, pills)}</span>'
                 f'<span style="flex: 1"></span>{mach}</div>')
    return (f'<div style="display: grid; grid-template-columns: minmax(0, 1fr); gap: 3px; padding: 6px 8px {7 if has_meta else 6}px 10px; border-radius: var(--radius-md); {bg}">'
            f'<div style="display: flex; align-items: center; gap: 6px; min-width: 0">{lead}'
            f'<span style="flex: 1; min-width: 0; font-size: 13px; font-weight: {500 if quiet else 550}; color: {"var(--color-ink-muted)" if quiet else "var(--color-ink)"}; '
            f'white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</span>{inline_machine}{state(st)}</div>{line2}</div>')


def head(label, n, right="", open_=True, dot=None):
    d = f'<span style="width: 6px; height: 6px; border-radius: 50%; background: var({dot}); flex: none"></span>' if dot else ""
    return (f'<div style="display: flex; align-items: center; gap: 6px; height: 24px; margin-top: 10px; padding: 0 8px 0 10px; color: var(--color-ink-dim); '
            f'font-size: 11px; font-weight: 600; letter-spacing: 0.5px; text-transform: uppercase">{d}'
            f'<span style="color: var(--color-ink-muted)">{label}</span><span style="{MONO}; font-weight: 500; letter-spacing: 0">{n}</span>'
            f'<span style="flex: 1"></span><span style="text-transform: none; letter-spacing: 0; font-weight: 500">{right}</span>'
            f'<span style="display: inline-flex; opacity: 0.6">{ic("chevron-down" if open_ else "chevron-right", 11)}</span></div>')


def fold(n, open_=False):
    return (f'<div style="display: flex; align-items: center; gap: 6px; height: 24px; padding: 0 8px 0 10px; color: var(--color-ink-dim); font-size: 12px">'
            f'<span>Erledigt</span><span style="{MONO}; font-size: 11px">{n}</span><span style="flex: 1"></span>{ic("chevron-down" if open_ else "chevron-right", 11)}</div>')


def older_row(name, machine, pills):
    tail = f'<span style="font-size: 11px; color: var(--color-ink-dim)">{T.short(machine)}</span>' if pills else ""
    return (f'<div style="display: flex; align-items: center; gap: 8px; height: 26px; padding: 0 8px 0 10px; font-size: 12.5px; color: var(--color-ink-muted)">'
            f'<span style="flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{name}</span>'
            f'{tail}</div>')


def calm_list(machine=None, open_done=False, open_older=False):
    pills = machine is None
    out = [head("Wartet auf dich", len(WAITING), dot="--color-status-waiting")]
    out += [row(i, pills, mark=True, sel=True) for i in WAITING]
    out.append(head("Läufe", len(RUNS), right=f"{len(RUNS)} laufen"))
    out += [row(i, pills) for i in RUNS]
    out.append(fold(len(RUNS_DONE), open_done))
    if open_done:
        out += [row(i, pills) for i in RUNS_DONE]
    out.append(head("Grills", len(GRILLS), right="1 läuft"))
    out += [row(i, pills) for i in GRILLS]
    out.append(head("Ältere Sitzungen", len(OLDER), open_=open_older))
    if open_older:
        out += [older_row(n, m, pills) for n, m in OLDER]
    return '<div style="display: grid; grid-template-columns: minmax(0, 1fr); gap: 0">' + "".join(out) + '</div>'


def side(open_done=False, open_older=False, theme_note=""):
    navs = [("inbox", "Inbox", K._count(2, "waiting")), ("layers", "Spaces", ""), ("server", "Worktrees", ""),
            ("search", "Suche", '<span style="color: var(--color-ink-dim); font-size: 11px">⌘K</span>')]
    nav_html = "".join(K._nav(i, l, False, r) for i, l, r in navs)
    body = T.cap("Läufe &amp; Grills", "sandcastle", ic("refresh", 12)) + calm_list(None, open_done, open_older)
    return (
        '<aside style="display: flex; flex-direction: column; width: var(--size-sidebar); flex: none; background: var(--color-sidebar); padding: 0 10px 12px; box-sizing: border-box; gap: 12px">'
        '<div style="display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 4px">'
        '<span style="display: inline-flex; gap: 7px">' + "".join(f'<span style="width: 11px; height: 11px; border-radius: 50%; background: {c}"></span>' for c in ("#ff5f57", "#febc2e", "#28c840")) + '</span>'
        f'<span style="flex: 1"></span>{btn("", "ghost", "sidebar", True)}</div>'
        f'{T.switcher(None)}'
        f'<nav style="display: grid; gap: 2px">{nav_html}</nav>'
        f'<div style="position: relative; flex: 1; min-height: 0; overflow: hidden; display: grid; grid-template-columns: minmax(0, 1fr); align-content: start"><div style="min-width: 0">{body}</div></div>'
        '<div style="display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
        f'<span style="width: 28px; height: 28px; border-radius: 50%; background: var(--color-field); display: inline-flex; align-items: center; justify-content: center; color: var(--color-live); flex: none">{ic("mic", 15)}</span>'
        '<span style="flex: 1; font-size: var(--text-note); color: var(--color-ink-muted)">Live starten</span><span style="font-size: 11px; color: var(--color-ink-dim)">⌥Space</span></div>'
        '</aside>'
    )


def desk(title, theme="hollr-next", open_done=False, open_older=False):
    return (
        f'<main data-artboard="{title}" data-design-system="{theme}" style="position: relative; display: flex; box-sizing: border-box; width: 1280px; height: 820px; overflow: hidden; '
        'background: var(--color-surface); color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body)">\n'
        f'{side(open_done, open_older)}\n'
        '<section style="flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: hidden">\n'
        f'{K.topbar(T.crumbs(), T.C.top_actions())}\n'
        f'<div style="flex: 1; min-height: 0; overflow: hidden; position: relative">{S.grill_chat()}</div>\n'
        '</section>\n</main>\n'
    )


def iphone_frame():
    def group(label, items, dot=None, mark=False, done=None):
        rows = "".join(f'<div style="padding: 2px 4px; {"" if i == len(items) - 1 and done is None else "box-shadow: inset 0 -1px 0 var(--color-border);"}">{row(it, True, mark)}</div>'
                       for i, it in enumerate(items))
        if done is not None:
            rows += (f'<div style="display: flex; align-items: center; height: 40px; padding: 0 14px; color: var(--color-ink-muted); font-size: var(--text-note)">'
                     f'<span style="flex: 1">Erledigt</span><span style="{MONO}; font-size: 12px; color: var(--color-ink-dim); margin-right: 6px">{done}</span>{ic("chevron-right", 15, "var(--color-ink-dim)")}</div>')
        d = f'<span style="width: 6px; height: 6px; border-radius: 50%; background: var({dot})"></span>' if dot else ""
        return (f'<div style="display: flex; align-items: center; gap: 6px; margin: 0 4px 6px; color: var(--color-ink-dim); font-size: 12px; font-weight: 600; letter-spacing: 0.5px; text-transform: uppercase">'
                f'{d}<span style="color: var(--color-ink-muted)">{label}</span><span style="{MONO}; font-weight: 500">{len(items)}</span></div>'
                f'<div style="border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card); overflow: hidden; margin-bottom: 14px">{rows}</div>')
    segs = ('<div style="display: flex; padding: 3px; gap: 2px; border-radius: var(--radius-pill); background: var(--color-field); margin: 0 0 14px">'
            + "".join(f'<span style="flex: 1; display: inline-flex; align-items: center; justify-content: center; height: 30px; border-radius: var(--radius-pill); font-size: var(--text-note); font-weight: 550; '
                      + ("background: var(--color-elevated); color: var(--color-ink); box-shadow: var(--shadow-card)" if k == "s" else "color: var(--color-ink-muted)") + f'">{l}</span>'
                      for k, l in (("a", "Spaces"), ("b", "Chats"), ("s", "Läufe &amp; Grills"))) + '</div>')
    older = (f'<div style="display: flex; align-items: center; height: 44px; padding: 0 14px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card); '
             f'color: var(--color-ink-muted); font-size: var(--text-note)"><span style="flex: 1">Ältere Sitzungen</span><span style="{MONO}; font-size: 12px; color: var(--color-ink-dim); margin-right: 6px">{len(OLDER)}</span>{ic("chevron-right", 15, "var(--color-ink-dim)")}</div>')
    body = (segs + group("Wartet auf dich", WAITING, dot="--color-status-waiting", mark=True)
            + group("Läufe", RUNS, done=len(RUNS_DONE)) + group("Grills", GRILLS) + older)
    return iphone("Spaces", body, tab="spaces", name="Läufe & Grills · ruhig", top_right=btn("", "secondary", "refresh"))


IDS = {"Läufe & Grills · ruhig · dunkel": "ruhigdark1", "Läufe & Grills · ruhig · hell · aufgeklappt": "ruhiglight1",
       "iPhone · Läufe & Grills · ruhig": "ruhigphone1"}


def with_ids(frames):
    out = []
    for f in frames:
        for t, nid in IDS.items():
            f = f.replace(f'<main data-artboard="{t}" ', f'<main data-artboard="{t}" data-node-id="{nid}" ', 1)
        out.append(f)
    return out


if __name__ == "__main__":
    S.write("next-sandcastle-tab-3.html", with_ids([
        desk("Läufe & Grills · ruhig · dunkel", open_older=True),
        desk("Läufe & Grills · ruhig · hell · aufgeklappt", theme="hollr-next-light", open_done=True),
        iphone_frame(),
    ]), "Läufe & Grills · ruhig")
