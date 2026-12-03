"""Hollr Next – Spaces area (pages/next-spaces.html + next-spaces-2.html)."""
import sys
sys.path.insert(0, "/tmp/hollr-next")
from next_kit import *  # noqa
import next_kit as K

ROOT = "/Users/martin/projects/hollr/design/pages/"
MONO = "font-family: var(--font-mono)"


def sp(style, text=""):
    return f'<span style="{style}">{text}</span>'


def wash(var, pct=14):
    return f"color-mix(in srgb, var({var}) {pct}%, transparent)"


def mono(t, size=12, color="var(--color-ink-muted)"):
    return f'<span style="{MONO}; font-size: {size}px; color: {color}; white-space: nowrap">{t}</span>'


def counts(changes=0, ahead=0, behind=0):
    out = []
    if changes:
        out.append(f'<span style="color: var(--color-warning)">*{changes}</span>')
    if ahead:
        out.append(f'<span style="color: var(--color-success)">↑{ahead}</span>')
    if behind:
        out.append(f'<span style="color: var(--color-danger)">↓{behind}</span>')
    return f'<span style="display: inline-flex; gap: 6px; {MONO}; font-size: 12px">{"".join(out)}</span>' if out else ""


def branch(name, changes=0, ahead=0, behind=0, color="var(--color-ink-muted)"):
    return (f'<span style="display: inline-flex; align-items: center; gap: 6px; min-width: 0">{ic("branch", 13, "var(--color-ink-dim)")}'
            f'<span style="{MONO}; font-size: 12px; color: {color}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{name}</span>{counts(changes, ahead, behind)}</span>')


def port(p, label="", live=True):
    c = "var(--color-ink)" if live else "var(--color-ink-dim)"
    return (f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 8px; border-radius: var(--radius-pill); background: var(--color-field); '
            f'font-size: 12px; color: {c}; white-space: nowrap; flex: none">{dot("live" if live else "idle", 6)}<span style="{MONO}">:{p}</span>'
            f'{sp("color: var(--color-ink-dim)", label) if label else ""}</span>')


def h1(text):
    return f'<h1 style="margin: 0; font-size: var(--text-display); line-height: var(--leading-display); letter-spacing: var(--tracking-display); font-weight: 650">{text}</h1>'


def seg(items, sel, small=False):
    h = 28 if small else 32
    parts = []
    for it in items:
        on = it == sel
        st = ("background: var(--color-elevated); color: var(--color-ink); box-shadow: var(--shadow-card)" if on else "color: var(--color-ink-muted)")
        parts.append(f'<span style="flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: {h - 6}px; padding: 0 12px; '
                     f'border-radius: var(--radius-pill); font-size: var(--text-note); font-weight: 500; white-space: nowrap; {st}">{it}</span>')
    return (f'<div style="display: inline-flex; align-items: center; gap: 2px; height: {h}px; padding: 3px; box-sizing: border-box; border-radius: var(--radius-pill); '
            f'background: var(--color-field)">{"".join(parts)}</div>')


def server_av(initials, tone, size=28, sel=False):
    ring = "box-shadow: 0 0 0 2px var(--color-elevated), 0 0 0 4px var(--color-brand);" if sel else ""
    return (f'<span style="position: relative; display: inline-flex; align-items: center; justify-content: center; width: {size}px; height: {size}px; border-radius: 50%; '
            f'background: var(--color-field); color: var(--color-ink); font-size: 11px; font-weight: 650; flex: none; {ring}">{initials}'
            f'<span style="position: absolute; right: -1px; bottom: -1px; width: 9px; height: 9px; border-radius: 50%; background: var({K.TONES[tone]}); '
            f'box-shadow: 0 0 0 2px var(--color-surface)"></span></span>')


# ---------------------------------------------------------------- sidebar variant with Spaces groups

def side(sel="hollr", sel_wt=None, groups=False, offline=False, nav="space"):
    """Kit sidebar; hidden spaces and Sandcastle/Grills live on the Spaces page itself."""
    machines = [("wk", "workr", "danger" if offline else "live", True), ("mm", "mac-mini", "waiting", False), ("b1", "build-01", "idle", False)]
    return K.sidebar(nav="space" if sel else nav, space=sel or "hollr", live=False, machines=machines)


def desk(title, main, sb, crumbs="", actions="", theme="hollr-next", overlay=""):
    return (
        f'<main data-artboard="{title}" data-design-system="{theme}" style="position: relative; display: flex; box-sizing: border-box; width: 1280px; height: 820px; overflow: hidden; '
        'background: var(--color-surface); color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body)">\n'
        f'{sb}\n'
        '<section style="flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: hidden">\n'
        f'{K.topbar(crumbs, actions)}\n'
        f'<div style="flex: 1; min-height: 0; overflow: hidden; position: relative">{main}</div>\n'
        f'</section>\n{overlay}</main>\n'
    )


def crumbs(*parts):
    out = []
    for i, p in enumerate(parts):
        if i:
            out.append(f'<span style="color: var(--color-ink-dim)">{ic("chevron-right", 13)}</span>')
        last = i == len(parts) - 1
        out.append(f'<span style="{"color: var(--color-ink); font-weight: 550" if last else ""}">{p}</span>')
    return "".join(out)


# ---------------------------------------------------------------- Overview

def sess_line(agent, title, tone, label, glow=False):
    var = K.TONES[tone]
    g = f"box-shadow: var(--glow-{tone});" if glow else ""
    return (f'<div style="display: flex; align-items: center; gap: 9px; min-height: 30px; padding: 4px 8px; margin: 0 -8px; border-radius: var(--radius-sm); {g}">'
            f'{badge(agent, 22)}<span style="flex: 1; min-width: 0; font-size: var(--text-note); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</span>'
            f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var({var}); white-space: nowrap">{dot(tone, 6)}{label}</span></div>')


def space_card(name, hue, br, sessions, ports, meta, wt_of=None, wts=0, glow=False):
    tag = (f'<span style="display: inline-flex; align-items: center; gap: 5px; font-size: 11px; color: var(--color-ink-dim)">{ic("branch", 12)}Worktree von {wt_of}</span>'
           if wt_of else f'<span style="font-size: 11px; color: var(--color-ink-dim)">{wts} Worktrees</span>' if wts else "")
    ports_html = "".join(port(*p) for p in ports)
    return (
        f'<article class="space-card" style="display: flex; flex-direction: column; gap: 12px; box-sizing: border-box; padding: 16px 16px 14px; border-radius: var(--radius-lg); '
        f'background: linear-gradient(180deg, color-mix(in srgb, var({hue}) 9%, var(--color-surface-raised)), var(--color-surface-raised) 72px); box-shadow: var(--shadow-card){", var(--glow-waiting)" if glow else ""}">'
        '<div style="display: flex; align-items: flex-start; gap: 10px">'
        f'<span style="width: 4px; height: 36px; border-radius: 2px; background: var({hue}); flex: none"></span>'
        '<div style="flex: 1; min-width: 0; display: grid; gap: 3px">'
        f'<div style="display: flex; align-items: center; gap: 8px"><b style="font-size: var(--text-subheading); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{name}</b></div>'
        f'{branch(*br)}</div>'
        f'<span style="color: var(--color-ink-dim)">{ic("more", 16)}</span></div>'
        f'<div style="display: grid; gap: 2px">{"".join(sessions)}</div>'
        f'<div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap">{ports_html}<span style="flex: 1"></span>{tag}</div>'
        f'<div style="display: flex; align-items: center; gap: 8px; margin-top: auto; padding-top: 10px; box-shadow: 0 -1px 0 var(--color-border); font-size: 12px; color: var(--color-ink-dim)">'
        f'<span style="flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{meta[0]}</span><span style="white-space: nowrap">{meta[1]}</span></div>'
        '</article>')


def quiet_tile(name, hue, br, meta, wt_of=None, dim=False):
    op = "opacity: 0.5;" if dim else ""
    sub = f'<span style="font-size: 11px; color: var(--color-ink-dim); white-space: nowrap">{ic("branch", 11)} {wt_of}</span>' if wt_of else ""
    return (f'<div class="quiet-space" style="display: flex; align-items: center; gap: 10px; box-sizing: border-box; height: 56px; padding: 0 14px; border-radius: var(--radius-row); '
            f'background: var(--color-surface-raised); {op}">'
            f'<span style="width: 3px; height: 26px; border-radius: 2px; background: var({hue}); flex: none"></span>'
            f'<div style="flex: 1; min-width: 0; display: grid; gap: 1px"><span style="display: flex; align-items: baseline; gap: 8px"><b style="font-size: var(--text-note); font-weight: 600">{name}</b>{sub}</span>'
            f'{branch(*br)}</div><span style="font-size: 12px; color: var(--color-ink-dim); white-space: nowrap">{meta}</span></div>')


def server_head(initials, name, tone, status, right="", text_tone=None):
    return (f'<div style="display: flex; align-items: center; gap: 10px; margin: 0 0 12px">'
            f'{server_av(initials, tone, 24)}<b style="font-size: var(--text-subheading); font-weight: 600">{name}</b>'
            f'<span style="font-size: 12px; color: var({K.TONES[text_tone or tone]})">{status}</span><span style="flex: 1"></span>{right}</div>')


HOLLR_SESS = [("omp", "Dashboard-Limits", "working", "arbeitet"), ("claude", "Recto-Export", "waiting", "fragt"), ("codex", "Inbox-Sync", "working", "arbeitet")]


def workr_cards(dim=False):
    c1 = space_card("hollr", "--color-hue-purple", ("main", 3, 1), [sess_line(*s) for s in HOLLR_SESS],
                    [("5173", "vite"), ("8787", "api")], ("Limits: pooled() rundet 7 Tage", "vor 12 Min."), wts=2)
    c2 = space_card("TENDR-412-pairing-code", "--color-hue-purple", ("TENDR-412-pairing-code", 2, 4),
                    [sess_line("omp", "Pairing-Code: QR + Ablauf", "waiting", "Frage", glow=not dim)],
                    [("5174", "vite")], ("PR #214 · Review angefragt", "vor 1 Std."), wt_of="hollr")
    c3 = space_card("tendr", "--color-hue-cyan", ("main", 1),
                    [sess_line("codex", "Filter nach Lieferdatum", "working", "arbeitet"), sess_line("claude", "TENDR-409 Lieferscheine", "result", "Ergebnis")],
                    [("3000", "next"), ("5432", "pg", False)], ("Bestellungen: Filter-Chips", "vor 3 Std."))
    op = 'style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 16px; align-items: stretch' + ('; opacity: 0.45' if dim else '') + '"'
    return f'<div {op}>{c1}{c2}{c3}</div>'


def overview_main(offline=False):
    head = (
        '<div style="display: flex; align-items: flex-end; gap: 16px; margin: 0 0 26px">'
        f'<div style="flex: 1; display: grid; gap: 6px">{h1("Spaces")}'
        f'<span style="font-size: var(--text-note); color: var(--color-ink-muted)">{"5 Spaces auf mac-mini · workr nicht erreichbar" if offline else "8 Spaces auf 3 Servern · 3 Agents arbeiten · 1 wartet auf dich"}</span></div>'
        f'{seg(["Alle", "Aktiv", "Worktrees"], "Alle")}{btn("Worktree öffnen …", "secondary", "branch")}{btn("Neuer Space", "primary", "plus")}</div>')
    if offline:
        banner = (
            '<div style="display: flex; align-items: center; gap: 16px; padding: 18px 20px; margin: 0 0 16px; border-radius: var(--radius-lg); '
            f'background: color-mix(in srgb, var(--color-danger) 9%, var(--color-surface-raised)); box-shadow: var(--shadow-card), inset 0 0 0 1px {wash("--color-danger", 28)}">'
            f'<span style="width: 40px; height: 40px; border-radius: 12px; background: {wash("--color-danger", 16)}; color: var(--color-danger); display: inline-flex; align-items: center; justify-content: center; flex: none">{ic("server", 20)}</span>'
            '<div style="flex: 1; display: grid; gap: 3px"><b style="font-size: var(--text-subheading); font-weight: 600">workr antwortet nicht</b>'
            '<span style="font-size: var(--text-note); color: var(--color-ink-muted)">Zeitüberschreitung nach 8 s · zuletzt erreicht 11:32 · 3 Agents liefen dort weiter, Hollr holt sie zurück, sobald workr da ist.</span></div>'
            f'<span style="font-size: 12px; color: var(--color-ink-dim); white-space: nowrap">nächster Versuch in 12 s</span>{btn("Diagnose", "ghost", "gauge")}{btn("Erneut verbinden", "primary", "refresh")}</div>')
        workr = (server_head("wk", "workr", "danger", "offline · seit 4 Min.", '<span style="font-size: 12px; color: var(--color-ink-dim)">letzter bekannter Stand</span>')
                 + banner + workr_cards(dim=True))
    else:
        quiet = ('<div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px; margin-top: 12px">'
                 + quiet_tile("recto-export", "--color-hue-purple", ("feat/recto-export", 0, 1), "gestern", wt_of="hollr")
                 + quiet_tile("magicfink", "--color-hue-pink", ("main", 0, 0, 2), "vor 2 Tagen")
                 + quiet_tile("dotfiles", "--color-hue-green", ("main",), "vor 5 Tagen") + '</div>')
        workr = (server_head("wk", "workr", "live", "online · 14 ms", f'<span style="font-size: 12px; color: var(--color-ink-dim)">{mono("~/projects", 12, "var(--color-ink-dim)")}</span>')
                 + workr_cards() + quiet)
    mm = ('<div style="margin-top: 28px">' + server_head("mm", "mac-mini", "waiting" if not offline else "live", "online · Update verfügbar" if not offline else "online · 22 ms", text_tone="result" if not offline else None)
          + '<div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px">'
          + quiet_tile("hollr", "--color-hue-purple", ("main",), "Release 0.14.2 · vor 4 Tagen")
          + quiet_tile("dotfiles", "--color-hue-green", ("main",), "vor 1 Woche")
          + '<div style="display: flex; align-items: center; justify-content: center; gap: 8px; height: 56px; border-radius: var(--radius-row); '
          f'box-shadow: inset 0 0 0 1px var(--color-border-strong); color: var(--color-ink-dim); font-size: var(--text-note)">{ic("plus", 14)}Space auf mac-mini</div>'
          + '</div></div>')
    tile = lambda icon, title, sub, right="": (
        '<div style="display: flex; align-items: center; gap: 12px; height: 56px; padding: 0 14px; border-radius: var(--radius-row); background: var(--color-surface-raised)">'
        f'<span style="width: 30px; height: 30px; border-radius: var(--radius-sm); background: var(--color-field); color: var(--color-ink-muted); display: inline-flex; align-items: center; justify-content: center; flex: none">{ic(icon, 15)}</span>'
        f'<div style="flex: 1; min-width: 0; display: grid"><b style="font-size: var(--text-note); font-weight: 600">{title}</b>'
        f'<span style="font-size: 12px; color: var(--color-ink-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{sub}</span></div>{right}</div>')
    more = ('' if offline else '<div style="margin-top: 28px">' + caption("Weitere")
            + '<div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px">'
            + tile("castle", "Sandcastle &amp; Grills · 4", "2 laufen · 1 PR offen · 1 erledigt", dot("working", 7))
            + tile("eye", "Versteckt · 2", "magicfink-alt, hollr-spike-voice", f'<span style="font-size: 12px; color: var(--color-brand)">Zeigen</span>')
            + tile("moon", "build-01 · schläft", "noch keine Spaces · wird beim Anlegen geweckt", btn("", "ghost", "plus", True))
            + '</div></div>')
    return f'<div style="padding: 8px 28px 28px">{head}{workr}{mm}{more}</div>'


def toast(text, icon="refresh"):
    return ('<div style="position: absolute; left: 50%; bottom: 24px; width: 420px; margin-left: -210px; display: flex; align-items: center; gap: 10px; box-sizing: border-box; '
            'padding: 10px 14px; border-radius: var(--radius-row); background: var(--color-elevated); box-shadow: var(--shadow-menu); font-size: var(--text-note)">'
            f'<span style="color: var(--color-danger)">{ic("alert", 15)}</span><span style="flex: 1">{text}</span>'
            f'<span style="color: var(--color-brand); font-weight: 550">Jetzt</span></div>')


def overview(title="Spaces · Übersicht", theme="hollr-next"):
    return desk(title, overview_main(), side(sel=None, nav="spaces"), crumbs("Spaces"), btn("", "ghost", "refresh"), theme)


def offline_frame():
    main = overview_main(offline=True) + toast("Verbindung zu workr verloren · neuer Versuch in 12 s")
    return desk("Spaces · Server offline", main, side(sel=None, nav="spaces", offline=True), crumbs("Spaces"), btn("", "ghost", "refresh"))


# ---------------------------------------------------------------- Detail

def detail_session(agent, title, model, last, tone, label, when, glow=False):
    var = K.TONES[tone]
    return (f'<div class="session-row" style="display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: var(--radius-row); background: var(--color-surface-raised); '
            f'box-shadow: var(--shadow-card){", var(--glow-" + tone + ")" if glow else ""}">'
            f'{badge(agent, 32)}<div style="flex: 1; min-width: 0; display: grid; gap: 2px">'
            f'<div style="display: flex; align-items: center; gap: 8px"><b style="font-size: var(--text-body); font-weight: 600">{title}</b>{mono(model, 11, "var(--color-ink-dim)")}</div>'
            f'<span style="font-size: var(--text-note); color: var(--color-ink-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{last}</span></div>'
            f'<div style="display: grid; justify-items: end; gap: 4px">{pill(label, tone, True)}<span style="font-size: 11px; color: var(--color-ink-dim)">{when}</span></div></div>')


def wt_row(name, br, pr, sessions, meta, open_=True):
    pr_html = pill(*pr) if pr else ""
    return (f'<div class="worktree-row" style="display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 8px 12px; border-radius: var(--radius-row); background: var(--color-surface-raised)">'
            f'<span style="width: 28px; height: 28px; border-radius: var(--radius-sm); background: var(--color-field); color: var(--color-ink-muted); display: inline-flex; align-items: center; justify-content: center; flex: none">{ic("branch", 14)}</span>'
            f'<div style="flex: 1; min-width: 0; display: grid; gap: 2px"><b style="font-size: var(--text-note); font-weight: 600">{name}</b>{branch(*br)}</div>'
            f'{pr_html}<span style="display: inline-flex; gap: 4px; min-width: 24px; justify-content: flex-end">{"".join(dot(s, 6) for s in sessions)}</span>'
            f'<span style="width: 92px; text-align: right; font-size: 12px; color: var(--color-ink-dim)">{meta}</span>'
            f'<span style="color: var(--color-ink-dim)">{ic("chevron-right", 15)}</span></div>')


def preview_thumb():
    bar = lambda w, c="var(--color-wash)": f'<span style="display: block; height: 6px; width: {w}px; border-radius: 3px; background: {c}"></span>'
    return ('<div style="height: 118px; border-radius: var(--radius-sm); background: var(--color-field); overflow: hidden; display: flex; flex-direction: column">'
            '<div style="display: flex; align-items: center; gap: 5px; height: 20px; padding: 0 8px; background: var(--color-elevated)">'
            + "".join(f'<span style="width: 6px; height: 6px; border-radius: 50%; background: var(--color-border-strong)"></span>' for _ in range(3))
            + f'<span style="margin-left: 8px; {MONO}; font-size: 10px; color: var(--color-ink-dim)">workr:5173</span></div>'
            '<div style="flex: 1; display: flex; gap: 8px; padding: 8px">'
            f'<div style="width: 54px; display: grid; gap: 6px; align-content: start">{bar(40)}{bar(30)}{bar(44, "color-mix(in srgb, var(--color-hue-purple) 50%, transparent)")}{bar(34)}{bar(26)}</div>'
            f'<div style="flex: 1; display: grid; gap: 7px; align-content: start">{bar(90, "var(--color-ink-dim)")}{bar(150)}{bar(130)}'
            '<span style="display: block; height: 26px; border-radius: 6px; background: var(--color-surface-raised)"></span>'
            f'{bar(110)}</div></div></div>')


def side_card(title, inner, right=""):
    return card(f'<div style="display: flex; align-items: center; justify-content: space-between; margin: 0 0 12px"><b style="font-size: var(--text-note); font-weight: 600">{title}</b>{right}</div>{inner}',
                "padding: 14px")


def port_row(p, label, url, live=True):
    return (f'<div style="display: flex; align-items: center; gap: 8px; height: 30px">{dot("live" if live else "idle", 7)}'
            f'<span style="{MONO}; font-size: 12px; width: 44px">:{p}</span><span style="flex: 1; font-size: 12px; color: var(--color-ink-muted)">{label}</span>'
            + (f'<span style="display: inline-flex; align-items: center; gap: 5px; font-size: 12px; color: var(--color-brand); font-weight: 550">{ic("external", 13)}{url}</span>' if live
               else '<span style="font-size: 12px; color: var(--color-ink-dim)">nicht erreichbar</span>') + '</div>')


def detail_main():
    head = (
        '<div style="display: flex; align-items: center; gap: 16px; margin: 0 0 24px">'
        f'<span style="width: 52px; height: 52px; border-radius: 14px; background: {wash("--color-hue-purple", 20)}; color: var(--color-hue-purple); display: inline-flex; align-items: center; justify-content: center; flex: none"><b style="font-size: 22px; font-weight: 700">H</b></span>'
        f'<div style="flex: 1; min-width: 0; display: grid; gap: 6px">{h1("hollr")}'
        '<div style="display: flex; align-items: center; gap: 14px; font-size: 12px; color: var(--color-ink-muted)">'
        f'<span style="display: inline-flex; align-items: center; gap: 6px">{ic("server", 13, "var(--color-ink-dim)")}workr{dot("live", 6)}</span>'
        f'{mono("~/projects/hollr")}{branch("main", 3, 1)}</div></div>'
        f'{btn("Im Browser öffnen", "secondary", "globe")}{btn("Worktree anlegen", "secondary", "branch")}{btn("Neue Sitzung", "primary", "plus")}{btn("", "ghost", "more")}</div>')
    sessions = (caption("Sitzungen · 3", '<span style="color: var(--color-ink-dim)">⌘N neue Sitzung</span>')
                + '<div style="display: grid; gap: 8px; margin: 0 0 26px">'
                + detail_session("omp", "Dashboard-Limits", "claude-opus-4-5", "Schreibt Tests für pooled() – 4 von 7 Schritten", "working", "arbeitet", "jetzt", True)
                + detail_session("claude", "Recto-Export", "claude-opus-4-5", "Fragt: Seitenleiste als Fragment ablegen oder in jede Seite kopieren?", "waiting", "fragt", "vor 3 Min.")
                + detail_session("codex", "Inbox-Sync", "gpt-5.1-codex", "Liest src/lib/inbox.ts – 2 von 5 Schritten", "working", "arbeitet", "jetzt")
                + '</div>')
    wts = (caption("Worktrees · 3", f'<span style="display: inline-flex; align-items: center; gap: 5px; color: var(--color-brand)">{ic("plus", 12)}Worktree anlegen</span>')
           + '<div style="display: grid; gap: 6px">'
           + wt_row("TENDR-412-pairing-code", ("TENDR-412-pairing-code", 2, 4), ("PR #214 · Review", "success"), ["waiting"], "vor 1 Std.")
           + wt_row("recto-export", ("feat/recto-export", 0, 1), ("Entwurf #209", "neutral"), [], "gestern")
           + wt_row("TENDR-398-voice-reconnect", ("TENDR-398-voice-reconnect",), ("gemergt", "success"), [], "vor 3 Tagen")
           + '</div>')
    git_inner = ('<div style="display: flex; align-items: center; gap: 10px; font-size: var(--text-note)"><span style="flex: 1">3 Dateien geändert</span>'
                 f'<span style="{MONO}; font-size: 12px; color: var(--color-diff-added)">+86</span><span style="{MONO}; font-size: 12px; color: var(--color-diff-removed)">−21</span></div>'
                 f'<div style="display: flex; align-items: center; gap: 10px; margin-top: 6px; font-size: 12px; color: var(--color-ink-muted)">'
                 f'<span style="flex: 1">1 Commit nicht gepusht</span><span style="color: var(--color-brand); font-weight: 550">Git öffnen</span></div>')
    right = ('<div style="width: 312px; flex: none; display: grid; gap: 14px; align-content: start">'
             + side_card("Vorschau &amp; Ports", preview_thumb() + '<div style="margin-top: 8px">'
                         + port_row("5173", "vite · Desktop", "Öffnen") + port_row("8787", "api · hollrd", "Öffnen") + port_row("6006", "storybook", "", False) + '</div>',
                         f'<span style="color: var(--color-ink-dim)">{ic("refresh", 14)}</span>')
             + side_card("Git", git_inner, mono("main", 11, "var(--color-ink-dim)"))
             + side_card("Notizen", '<p style="margin: 0; font-size: var(--text-note); color: var(--color-ink-muted); line-height: 1.5">Dashboard-Limits zuerst mergen, dann Recto-Export. '
                         f'5173 ist die Desktop-Vite, nicht stoppen.</p>', f'<span style="color: var(--color-ink-dim)">{ic("edit", 14)}</span>')
             + f'<span style="display: inline-flex; align-items: center; gap: 7px; padding: 0 4px; font-size: var(--text-note); color: var(--color-danger)">{ic("x", 14)}Space schließen …</span>'
             + '</div>')
    return (f'<div style="padding: 8px 28px 28px">{head}<div style="display: flex; gap: 28px; align-items: flex-start">'
            f'<div style="flex: 1; min-width: 0">{sessions}{wts}{activity()}</div>{right}</div></div>')


def activity():
    rows = [("11:42", "omp", "Dashboard-Limits: 3 Dateien geändert, Tests grün ✓"), ("11:30", "claude", "Recto-Export: fragt, ob die Seitenleiste ein Fragment wird"),
            ("gestern", None, "Worktree recto-export angelegt · Branch feat/recto-export")]
    out = "".join(
        f'<div style="display: flex; align-items: center; gap: 10px; height: 28px; font-size: var(--text-note); color: var(--color-ink-muted)">'
        f'<span style="width: 52px; font-size: 12px; color: var(--color-ink-dim); {MONO}">{t}</span>'
        f'{badge(a, 18) if a else sp("width: 18px; display: inline-flex; justify-content: center; color: var(--color-ink-dim)", ic("branch", 13))}'
        f'<span style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{x}</span></div>' for t, a, x in rows)
    return f'<div style="margin-top: 26px">{caption("Verlauf")}{out}</div>'


def detail_frame():
    acts = btn("", "ghost", "git") + btn("", "ghost", "panel-right")
    return desk("Space · Detail", detail_main(), side(sel="hollr", groups=True), crumbs("Spaces", "hollr"), acts)


# ---------------------------------------------------------------- Overlays (page 2)

def scrim(dialog, align="center", top=0):
    pos = "align-items: center" if align == "center" else f"align-items: flex-start; padding-top: {top}px"
    return (f'<div class="scrim" style="position: absolute; left: 0; top: 0; width: 1280px; height: 820px; display: flex; justify-content: center; {pos}; box-sizing: border-box; '
            f'background: var(--color-scrim)">{dialog}</div>')


def dialog(width, inner, footer):
    return (f'<div role="dialog" style="width: {width}px; box-sizing: border-box; border-radius: var(--radius-dialog); background: var(--color-elevated); box-shadow: var(--shadow-overlay); '
            f'overflow: hidden; display: flex; flex-direction: column">'
            f'<div style="padding: 22px 24px 20px; display: grid; gap: 18px">{inner}</div>'
            f'<div style="display: flex; align-items: center; gap: 10px; padding: 14px 24px; background: color-mix(in srgb, var(--color-surface) 35%, transparent)">{footer}</div></div>')


def dlg_head(icon, title, sub="", tone_var="--color-brand"):
    return (f'<div style="display: flex; align-items: center; gap: 12px">'
            f'<span style="width: 36px; height: 36px; border-radius: 11px; background: {wash(tone_var, 16)}; color: var({tone_var}); display: inline-flex; align-items: center; justify-content: center; flex: none">{ic(icon, 18)}</span>'
            f'<div style="flex: 1; display: grid; gap: 2px"><b style="font-size: var(--text-title); line-height: var(--leading-title); font-weight: 600">{title}</b>'
            f'{sp("font-size: 12px; color: var(--color-ink-muted)", sub) if sub else ""}</div>'
            f'{btn("", "ghost", "x", True)}</div>')


def label(t, right=""):
    return (f'<div style="display: flex; align-items: center; justify-content: space-between; margin: 0 0 8px; font-size: 12px; font-weight: 550; color: var(--color-ink-muted)">'
            f'<span>{t}</span><span style="font-weight: 400; color: var(--color-ink-dim)">{right}</span></div>')


def field(content, focus=False, right="", mono_=False, h=36):
    f = "box-shadow: inset 0 0 0 1px var(--color-brand), 0 0 0 3px color-mix(in srgb, var(--color-brand) 22%, transparent);" if focus else "box-shadow: inset 0 0 0 1px var(--color-border);"
    return (f'<div style="display: flex; align-items: center; gap: 8px; height: {h}px; padding: 0 12px; box-sizing: border-box; border-radius: var(--radius-md); background: var(--color-field); {f} '
            f'font-size: var(--text-note); {MONO if mono_ else ""}"><span style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; white-space: nowrap; overflow: hidden">{content}</span>{right}</div>')


def server_tile(initials, name, tone, sub, sel=False):
    st = ("background: var(--color-accent); box-shadow: inset 0 0 0 1px var(--color-brand);" if sel else "background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border);")
    return (f'<div style="flex: 1; display: flex; align-items: center; gap: 10px; height: 52px; padding: 0 12px; box-sizing: border-box; border-radius: var(--radius-row); {st}">'
            f'{server_av(initials, tone, 28)}<div style="display: grid; gap: 1px"><b style="font-size: var(--text-note); font-weight: 600">{name}</b>'
            f'<span style="font-size: 11px; color: var(--color-ink-dim); white-space: nowrap">{sub}</span></div>'
            f'<span style="flex: 1"></span>{ic("check", 15, "var(--color-brand)") if sel else ""}</div>')


def agent_chip(agent, name, sel=False):
    st = "background: var(--color-accent); box-shadow: inset 0 0 0 1px var(--color-brand); color: var(--color-ink);" if sel else "background: var(--color-field); color: var(--color-ink-muted);"
    lead = badge(agent, 20) if agent else ic("slash", 14)
    return (f'<span style="display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 12px 0 6px; border-radius: var(--radius-md); {st} '
            f'font-size: var(--text-note); font-weight: 500; white-space: nowrap">{lead}{name}</span>')


def kbd(t):
    return f'<span style="font-size: 11px; padding: 1px 6px; border-radius: 6px; color: var(--color-ink-dim); box-shadow: inset 0 0 0 1px var(--color-border-strong)">{t}</span>'


def servers_row(compact=False):
    return ('<div style="display: flex; gap: 8px">' + server_tile("wk", "workr", "live", "online · 6 Spaces", True)
            + server_tile("mm", "mac-mini", "waiting", "online · 2 Spaces") + server_tile("b1", "build-01", "idle", "schläft · weckbar") + '</div>')


def agents_row():
    return ('<div style="display: flex; gap: 6px; flex-wrap: wrap">' + agent_chip("omp", "omp", True) + agent_chip("claude", "Claude Code")
            + agent_chip("codex", "Codex") + agent_chip("shell", "Terminal") + agent_chip(None, "Keiner") + '</div>')


def footer(primary, hint="⌘↩ anlegen", danger=False, disabled=False):
    pb = btn(primary, "primary") if not danger else (
        f'<span role="button" style="display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 14px; border-radius: var(--radius-md); background: var(--color-danger); '
        f'color: #fff; font-size: var(--text-note); font-weight: 600; white-space: nowrap{"; opacity: 0.45" if disabled else ""}">{ic("trash", 15)}{primary}</span>')
    return f'<span style="flex: 1; font-size: 12px; color: var(--color-ink-dim)">{hint}</span>{btn("Abbrechen", "ghost")}{pb}'


def new_worktree_dialog():
    tabs = seg([f'{ic("branch", 14)}Worktree', f'{ic("folder", 14)}Ordner'], f'{ic("branch", 14)}Worktree')
    inner = (
        dlg_head("plus", "Neuer Space", "Ein eigener Arbeitsordner für Agents – parallel zu main, ohne Konflikte.")
        + f'<div style="display: grid">{tabs}</div>'
        + f'<div>{label("Server")}{servers_row()}</div>'
        + '<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px">'
        + f'<div>{label("Repo")}{field(sp("width: 3px; height: 14px; border-radius: 2px; background: var(--color-hue-purple)") + sp("font-weight: 550", "hollr") + mono("~/projects/hollr", 12, "var(--color-ink-dim)"), right=ic("chevron-down", 15, "var(--color-ink-dim)"))}</div>'
        + f'<div>{label("Ausgehend von")}{field(ic("branch", 14, "var(--color-ink-dim)") + mono("main", 13, "var(--color-ink)") + sp("font-size: 12px; color: var(--color-ink-dim)", "aktuell · ↑1"), right=ic("chevron-down", 15, "var(--color-ink-dim)"))}</div>'
        + '</div>'
        + f'<div>{label("Neuer Branch", seg(["Neu", "Bestehend"], "Neu", True))}'
        + field(mono("TENDR-431-push-sound", 13, "var(--color-ink)") + '<span style="width: 1.5px; height: 16px; background: var(--color-brand)"></span>', focus=True,
                right=pill("TENDR-431", "brand"))
        + '<div style="display: flex; align-items: center; gap: 8px; margin-top: 8px; font-size: 12px; color: var(--color-ink-muted)">'
        + f'{ic("sparkles", 13, "var(--color-brand)")}<span>Aus Ticket TENDR-431 „Push-Ton bei neuem Ergebnis“ übernommen</span></div></div>'
        + '<div style="display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: var(--radius-row); background: var(--color-field)">'
        + f'{ic("folder", 15, "var(--color-ink-dim)")}<span style="font-size: 12px; color: var(--color-ink-dim)">wird angelegt in</span>{mono("~/projects/hollr-worktrees/TENDR-431-push-sound", 12, "var(--color-ink)")}</div>'
        + f'<div>{label("Danach starten", "Space-Name: TENDR-431-push-sound")}{agents_row()}</div>')
    return dialog(600, inner, footer("Space anlegen", f'{kbd("⌘↩")} anlegen · {kbd("Esc")} abbrechen'))


def folder_row(name, git=None, meta="", sel=False, space=False):
    st = "background: var(--color-accent);" if sel else ""
    icon = ic("branch", 15, "var(--color-brand)") if git else ic("folder", 15, "var(--color-ink-dim)")
    tag = pill("schon ein Space", "neutral") if space else ""
    act = btn("Wählen", "primary", small=True) if sel else f'<span style="color: var(--color-ink-dim)">{ic("chevron-right", 15)}</span>'
    return (f'<div style="display: flex; align-items: center; gap: 10px; height: 38px; padding: 0 6px 0 12px; border-radius: var(--radius-row); {st}">'
            f'{icon}<b style="font-size: var(--text-note); font-weight: 550">{name}</b>{mono(git, 12, "var(--color-ink-dim)") if git else ""}'
            f'<span style="flex: 1; font-size: 12px; color: var(--color-ink-dim)">{meta}</span>{tag}{act}</div>')


def folder_dialog():
    tabs = seg([f'{ic("branch", 14)}Worktree', f'{ic("folder", 14)}Ordner'], f'{ic("folder", 14)}Ordner')
    path_bar = ('<div style="display: flex; align-items: center; gap: 8px">'
                + btn("", "secondary", "chevron-left", True)
                + f'<div style="flex: 1; display: flex; align-items: center; gap: 6px; height: 28px; {MONO}; font-size: 12px; color: var(--color-ink-muted)">'
                + f'{server_av("wk", "live", 20)}<span style="color: var(--color-ink-dim)">workr:</span>/home/martin/<b style="color: var(--color-ink); font-weight: 600">projects</b></div>'
                + '<div style="width: 200px">' + field(ic("search", 13, "var(--color-ink-dim)") + '<span style="color: var(--color-ink-dim)">Ordner filtern</span>', h=30) + '</div></div>')
    favs = ('<div style="display: flex; align-items: center; gap: 6px">'
            + "".join(f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 9px; border-radius: var(--radius-pill); '
                      f'{"background: var(--color-accent); color: var(--color-ink)" if i == 0 else "background: var(--color-field); color: var(--color-ink-muted)"}; font-size: 12px; {MONO}">'
                      f'{ic("star", 11)}{f}</span>' for i, f in enumerate(["~/projects", "~/src", "~/dotfiles"]))
            + f'<span style="font-size: 12px; color: var(--color-ink-dim); margin-left: 4px">Projekt-Orte</span></div>')
    rows = ('<div style="display: grid; gap: 2px; padding: 4px; border-radius: var(--radius-row); background: var(--color-surface-raised)">'
            + folder_row("hollr", "main", "3 Sitzungen", space=True)
            + folder_row("hollr-worktrees", None, "4 Worktrees")
            + folder_row("magicfink", "main", "zuletzt vor 2 Tagen", sel=True)
            + folder_row("notizen", None, "")
            + folder_row("tendr", "main", "2 Sitzungen", space=True)
            + '<div style="display: flex; align-items: center; gap: 10px; height: 38px; padding: 0 12px; border-radius: var(--radius-row); color: var(--color-ink-dim); font-size: var(--text-note)">'
            + f'{ic("plus", 15)}<span style="flex: 1">Neuer Unterordner …</span><span style="font-size: 12px">wird beim Anlegen erstellt</span></div></div>')
    inner = (
        dlg_head("plus", "Neuer Space", "Einen bestehenden Ordner öffnen – Git-Repos sind markiert.")
        + f'<div style="display: grid">{tabs}</div>'
        + f'<div>{label("Server")}{servers_row()}</div>'
        + f'<div style="display: grid; gap: 10px">{label("Ordner wählen", "Klick öffnet · ↩ wählt")}{path_bar}{favs}{rows}</div>'
        + '<div style="display: grid; grid-template-columns: 1fr auto; gap: 16px; align-items: start">'
        + f'<div>{label("Space-Name")}{field(sp("color: var(--color-ink-dim)", "magicfink"))}</div>'
        + f'<div>{label("Danach starten")}<div style="display: flex; gap: 6px">{agent_chip("omp", "omp", True)}{agent_chip("claude", "Claude Code")}{agent_chip("shell", "Terminal")}</div></div></div>')
    foot = (f'<span style="flex: 1; display: inline-flex; align-items: center; gap: 8px; font-size: 12px; color: var(--color-ink-muted)">{ic("folder", 14, "var(--color-brand)")}'
            f'{mono("~/projects/magicfink", 12, "var(--color-ink)")}</span>{btn("Abbrechen", "ghost")}{btn("Space anlegen", "primary")}')
    return (f'<div role="dialog" style="width: 680px; box-sizing: border-box; border-radius: var(--radius-dialog); background: var(--color-elevated); box-shadow: var(--shadow-overlay); overflow: hidden">'
            f'<div style="padding: 20px 24px 18px; display: grid; gap: 16px">{inner}</div>'
            f'<div style="display: flex; align-items: center; gap: 10px; padding: 12px 24px; background: color-mix(in srgb, var(--color-surface) 35%, transparent)">{foot}</div></div>')


def palette_row(br, path, right="", sel=False, sub=""):
    st = "background: var(--color-accent);" if sel else ""
    return (f'<div style="display: flex; align-items: center; gap: 12px; padding: 8px 12px; border-radius: var(--radius-row); {st}">'
            f'<span style="width: 28px; height: 28px; border-radius: var(--radius-sm); background: var(--color-field); color: var(--color-ink-muted); display: inline-flex; align-items: center; justify-content: center; flex: none">{ic("branch", 14)}</span>'
            f'<div style="flex: 1; min-width: 0; display: grid; gap: 1px"><b style="font-size: var(--text-note); font-weight: 600; {MONO}">{br}</b>'
            f'<span style="font-size: 11px; color: var(--color-ink-dim); {MONO}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{path}</span></div>{sub}{right}</div>')


def worktree_palette():
    hl = lambda s: f'<span style="color: var(--color-brand)">{s}</span>'
    rows = ('<div style="padding: 6px; display: grid; gap: 2px">'
            + f'<div style="padding: 6px 12px 4px; font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; color: var(--color-ink-dim)">Nicht offen · hollr auf workr</div>'
            + palette_row(hl("TENDR") + "-398-voice-reconnect", "~/projects/hollr-worktrees/TENDR-398-voice-reconnect", f'{kbd("↩")}', True, pill("gemergt", "success"))
            + palette_row(hl("TENDR") + "-427-ios-widgets", "~/projects/hollr-worktrees/TENDR-427-ios-widgets", "", sub=pill("PR #221 offen", "success"))
            + f'<div style="padding: 10px 12px 4px; font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; color: var(--color-ink-dim)">Schon offen</div>'
            + palette_row(hl("TENDR") + "-412-pairing-code", "~/projects/hollr-worktrees/TENDR-412-pairing-code", f'<span style="font-size: 12px; color: var(--color-ink-dim)">springen</span>', sub=dot("waiting", 7))
            + '</div>')
    new = ('<div style="display: flex; align-items: center; gap: 12px; padding: 10px 18px; box-shadow: 0 -1px 0 var(--color-border); font-size: var(--text-note); color: var(--color-ink-muted)">'
           f'{ic("plus", 15, "var(--color-brand)")}<span style="flex: 1">Neuen Worktree <b style="color: var(--color-ink); {MONO}; font-weight: 550">TENDR</b> anlegen …</span></div>')
    foot = (f'<div style="display: flex; align-items: center; gap: 14px; padding: 9px 18px; background: color-mix(in srgb, var(--color-surface) 35%, transparent); font-size: 11px; color: var(--color-ink-dim)">'
            f'<span>{kbd("↑↓")} wählen</span><span>{kbd("↩")} öffnen</span><span>{kbd("⌘↩")} öffnen + omp starten</span><span style="flex: 1"></span><span>3 von 5 Worktrees</span></div>')
    return ('<div role="dialog" style="width: 640px; border-radius: var(--radius-dialog); background: var(--color-elevated); box-shadow: var(--shadow-overlay); overflow: hidden">'
            '<div style="display: flex; align-items: center; gap: 10px; height: 56px; padding: 0 18px; box-shadow: 0 1px 0 var(--color-border)">'
            f'{ic("branch", 18, "var(--color-ink-dim)")}<span style="font-size: var(--text-subheading)">TENDR</span><span style="width: 1.5px; height: 20px; background: var(--color-brand); margin-left: -8px"></span>'
            f'<span style="flex: 1"></span>{pill("Worktree öffnen", "neutral")}</div>{rows}{new}{foot}</div>')


def option(title, sub, sel=False, danger=False):
    tone = "--color-danger" if danger else "--color-brand"
    st = (f"background: {wash(tone, 10)}; box-shadow: inset 0 0 0 1px var({tone});" if sel else "background: var(--color-field);")
    radio = (f'<span style="width: 16px; height: 16px; border-radius: 50%; box-sizing: border-box; flex: none; '
             + (f'border: 5px solid var({tone})' if sel else 'box-shadow: inset 0 0 0 1.5px var(--color-border-strong)') + '"></span>')
    return (f'<div style="flex: 1; display: grid; gap: 6px; align-content: start; padding: 12px; border-radius: var(--radius-row); box-sizing: border-box; {st}">'
            f'<div style="display: flex; align-items: center; gap: 8px">{radio}<b style="font-size: var(--text-note); font-weight: 600">{title}</b></div>'
            f'<span style="font-size: 12px; line-height: 1.4; color: var(--color-ink-muted)">{sub}</span></div>')


def toggle(on, title, sub):
    track = ("background: var(--color-danger)" if on else "background: var(--color-border-strong)")
    knob = "left: 16px" if on else "left: 2px"
    return (f'<div style="flex: 1; display: flex; align-items: flex-start; gap: 10px">'
            f'<span style="position: relative; width: 32px; height: 18px; border-radius: 9px; flex: none; margin-top: 1px; {track}">'
            f'<span style="position: absolute; top: 2px; {knob}; width: 14px; height: 14px; border-radius: 50%; background: #fff"></span></span>'
            f'<div style="display: grid; gap: 2px"><b style="font-size: var(--text-note); font-weight: 550">{title}</b><span style="font-size: 12px; color: var(--color-ink-dim)">{sub}</span></div></div>')


def outcome(kind, text):
    m = {"go": ("x", "--color-danger"), "keep": ("check", "--color-success"), "stop": ("pause", "--color-ink-muted")}[kind]
    return (f'<div style="display: flex; align-items: center; gap: 10px; min-height: 24px; font-size: var(--text-note)">'
            f'<span style="width: 20px; height: 20px; border-radius: 50%; background: {wash(m[1], 16)}; color: var({m[1]}); display: inline-flex; align-items: center; justify-content: center; flex: none">{ic(m[0], 12, stroke=2.25)}</span>'
            f'<span style="color: var(--color-ink-muted)">{text}</span></div>')


def close_dialog():
    facts = ('<div style="display: flex; gap: 8px; flex-wrap: wrap">'
             + pill(f'2 ungespeicherte Änderungen · <span style="{MONO}">+34 −7</span>', "waiting", True)
             + pill("4 Commits nicht gepusht", "waiting") + pill("1 Sitzung läuft", "working", True)
             + f'<span style="display: inline-flex; align-items: center; gap: 5px; font-size: 12px; color: var(--color-brand); font-weight: 550">{ic("git", 13)}Änderungen ansehen</span></div>')
    opts = ('<div style="display: flex; gap: 8px">'
            + option("Nur schließen", "Sitzungen enden. Worktree und Branch bleiben auf workr.")
            + option("Worktree entfernen", "git worktree remove – der Branch bleibt.")
            + option("Worktree + Branch", "Beides weg – auch der Branch TENDR-412-pairing-code.", sel=True, danger=True) + '</div>')
    toggles = ('<div style="display: flex; gap: 16px">' + toggle(True, "Auch auf origin löschen", "Branch auf GitHub entfernen")
               + toggle(False, "Änderungen verwerfen", "Sonst bricht Hollr ab") + '</div>')
    result = ('<div style="display: grid; gap: 4px; padding: 12px 14px; border-radius: var(--radius-row); background: var(--color-surface-raised)">'
              + outcome("stop", "Sitzung „Pairing-Code“ (omp) wird beendet")
              + outcome("go", f'Worktree {mono("~/projects/hollr-worktrees/TENDR-412-pairing-code", 12, "var(--color-ink)")} wird entfernt')
              + outcome("go", "Branch lokal und auf origin gelöscht · PR #214 wird geschlossen")
              + outcome("keep", f'Hauptordner {mono("~/projects/hollr", 12, "var(--color-ink)")} bleibt – Hollr löscht nie Ordner, nur Worktrees')
              + '</div>')
    blocker = ('<div style="display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: var(--radius-row); '
               f'background: {wash("--color-warning", 12)}; color: var(--color-warning); font-size: 12px">{ic("alert", 15)}'
               '<span style="flex: 1">2 Änderungen sind nicht gespeichert – zum Löschen „Änderungen verwerfen“ einschalten oder vorher committen.</span></div>')
    inner = (dlg_head("trash", "„TENDR-412-pairing-code“ schließen", "Worktree von hollr auf workr · Branch TENDR-412-pairing-code", "--color-danger")
             + facts + f'<div>{label("Was soll passieren?")}{opts}</div>' + toggles
             + f'<div>{label("Das passiert")}{result}</div>' + blocker)
    return dialog(640, inner, footer("Löschen", 'Erst Änderungen verwerfen oder committen', danger=True, disabled=True))


def ov_bg(sb=None):
    return overview_main()


def overlay_frame(title, main, sb, crumbs_, dlg, align="center", top=0):
    return desk(title, main, sb, crumbs_, btn("", "ghost", "refresh"), overlay=scrim(dlg, align, top))


# ---------------------------------------------------------------- iPhone

def phone_card(name, hue, br, sess, meta, wt_of=None, glow=None):
    g = f", var(--glow-{glow})" if glow else ""
    sub = f'<span style="font-size: 11px; color: var(--color-ink-dim)">{ic("branch", 11)} Worktree von {wt_of}</span>' if wt_of else ""
    return (f'<div style="display: grid; gap: 10px; padding: 14px; border-radius: var(--radius-lg); background: linear-gradient(180deg, color-mix(in srgb, var({hue}) 9%, var(--color-surface-raised)), var(--color-surface-raised) 60px); box-shadow: var(--shadow-card){g}">'
            f'<div style="display: flex; align-items: center; gap: 10px"><span style="width: 4px; height: 34px; border-radius: 2px; background: var({hue}); flex: none"></span>'
            f'<div style="flex: 1; min-width: 0; display: grid; gap: 2px"><b style="font-size: 16px; font-weight: 600">{name}</b>{sub or branch(*br)}</div>'
            f'<span style="color: var(--color-ink-dim)">{ic("chevron-right", 16)}</span></div>'
            + (f'<div style="display: grid; gap: 2px">{"".join(sess)}</div>' if sess else "")
            + f'<span style="font-size: 12px; color: var(--color-ink-dim)">{meta}</span></div>')


def iphone_detail():
    back = f'<span style="display: inline-flex; align-items: center; color: var(--color-brand); font-size: 16px">{ic("chevron-left", 22)}Spaces</span>'
    sess = "".join(
        f'<div style="display: flex; align-items: center; gap: 12px; padding: 12px 14px; background: var(--color-surface-raised)">{badge(a, 30)}'
        f'<div style="flex: 1; min-width: 0; display: grid; gap: 1px"><b style="font-size: var(--text-body); font-weight: 600">{t}</b>'
        f'<span style="font-size: 12px; color: var(--color-ink-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{s}</span></div>{pill(l, tone, True)}</div>'
        for a, t, s, tone, l in [("omp", "Dashboard-Limits", "12 Schritte · 3 Dateien", "working", "arbeitet"),
                                 ("claude", "Recto-Export", "fragt: Fragment oder kopieren?", "waiting", "fragt"),
                                 ("codex", "Inbox-Sync", "2 von 5 Schritten", "working", "arbeitet")])
    wts = "".join(
        f'<div style="display: flex; align-items: center; gap: 10px; height: 52px; padding: 0 14px; background: var(--color-surface-raised)">{ic("branch", 16, "var(--color-ink-dim)")}'
        f'<div style="flex: 1; min-width: 0; display: grid"><b style="font-size: var(--text-note); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{n}</b>'
        f'<span style="font-size: 11px; color: var(--color-ink-dim)">{m}</span></div>{pill(*p)}</div>'
        for n, m, p in [("TENDR-412-pairing-code", "↑4 · *2 · 1 Frage offen", ("PR #214", "success")), ("recto-export", "↑1 · gestern", ("Entwurf", "neutral"))])
    group = lambda inner: f'<div style="display: grid; gap: 1px; border-radius: var(--radius-lg); overflow: hidden; background: var(--color-border); box-shadow: var(--shadow-card)">{inner}</div>'
    body = ('<div style="display: grid; gap: 14px">'
            + '<div style="display: flex; align-items: center; gap: 12px">'
            + f'<span style="width: 48px; height: 48px; border-radius: 14px; background: {wash("--color-hue-purple", 20)}; color: var(--color-hue-purple); display: inline-flex; align-items: center; justify-content: center"><b style="font-size: 20px; font-weight: 700">H</b></span>'
            + f'<div style="display: grid; gap: 4px"><span style="display: flex; align-items: center; gap: 8px; font-size: var(--text-note); font-weight: 550">{ic("server", 14, "var(--color-ink-dim)")}workr{dot("live", 6)}{mono("~/projects/hollr", 12)}</span>{branch("main", 3, 1)}</div></div>'
            + f'<div style="display: flex; gap: 8px">{btn("Neue Sitzung", "primary", "plus")}{btn("Vorschau", "secondary", "globe")}{btn("", "secondary", "more")}</div>'
            + f'<div>{caption("Sitzungen · 3")}{group(sess)}</div>'
            + f'<div>{caption("Worktrees · 2", sp("color: var(--color-brand)", "+ Anlegen"))}{group(wts)}</div>'
            + f'<div>{caption("Ports")}<div style="display: flex; gap: 6px">{port("5173", "vite")}{port("8787", "api")}{port("6006", "", False)}</div></div>'
            + f'<div>{caption("Notiz")}<div style="padding: 12px 14px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card); font-size: var(--text-note); line-height: 1.5; color: var(--color-ink-muted)">Dashboard-Limits zuerst mergen, dann Recto-Export. 5173 ist die Desktop-Vite, nicht stoppen.</div></div>'
            + '</div>')
    return iphone("hollr", body, tab="spaces", theme="hollr-next-light", large_title=False, nav_left=back, top_right=btn("", "ghost", "branch"), name="Space · Detail · Hell")


def iphone_frame():
    top = btn("", "secondary", "plus")
    body = ('<div style="display: grid; gap: 12px">'
            + '<div style="display: flex; gap: 8px; overflow: hidden">'
            + "".join(f'<span style="display: inline-flex; align-items: center; gap: 7px; height: 34px; padding: 0 12px 0 4px; border-radius: var(--radius-pill); '
                      f'{"background: var(--color-accent); box-shadow: inset 0 0 0 1px var(--color-brand)" if i == 0 else "background: var(--color-field)"}; font-size: var(--text-note); font-weight: 550; flex: none">'
                      f'{server_av(a, t, 26)}{n}</span>' for i, (a, n, t) in enumerate([("wk", "workr", "live"), ("mm", "mac-mini", "waiting"), ("b1", "build-01", "idle")]))
            + '</div>'
            + phone_card("TENDR-412-pairing-code", "--color-hue-purple", None, [sess_line("omp", "Pairing-Code: QR + Ablauf", "waiting", "Frage")], "PR #214 · vor 1 Std.", wt_of="hollr", glow="waiting")
            + phone_card("hollr", "--color-hue-purple", ("main", 3, 1), [sess_line("omp", "Dashboard-Limits", "working", "arbeitet"), sess_line("claude", "Recto-Export", "waiting", "fragt")],
                         "2 Worktrees · :5173 · vor 12 Min.")
            + phone_card("tendr", "--color-hue-cyan", ("main", 1), [sess_line("codex", "Filter nach Lieferdatum", "working", "arbeitet")], ":3000 · vor 3 Std.")
            + caption("Ruhig · 3")
            + '<div style="display: grid; gap: 1px; border-radius: var(--radius-lg); overflow: hidden; background: var(--color-border)">'
            + "".join(f'<div style="display: flex; align-items: center; gap: 10px; height: 46px; padding: 0 14px; background: var(--color-surface-raised)">'
                      f'<span style="width: 3px; height: 18px; border-radius: 2px; background: var({h}); flex: none"></span><b style="flex: 1; font-size: var(--text-body); font-weight: 550">{n}</b>'
                      f'<span style="font-size: 12px; color: var(--color-ink-dim)">{m}</span></div>' for n, h, m in
                      [("recto-export", "--color-hue-purple", "gestern"), ("magicfink", "--color-hue-pink", "vor 2 Tagen"), ("dotfiles", "--color-hue-green", "vor 5 Tagen")])
            + '</div></div>')
    return iphone("Spaces", body, tab="spaces", top_right=top)


# ---------------------------------------------------------------- write

def write(name, frames, title):
    """Write the page; artboard roots keep the node ids Recto assigned on the previous parse (matched by title)."""
    import os
    import re
    html = page(frames, title)
    path = ROOT + name
    if os.path.exists(path):
        old = open(path).read()
        ids = dict(re.findall(r'data-artboard="([^"]*)"[^>]*?data-node-id="([^"]*)"', old))
        for t, nid in ids.items():
            html = html.replace(f'data-artboard="{t}" ', f'data-artboard="{t}" data-node-id="{nid}" ', 1)
    open(path, "w").write(html)
    print(name, len(html.encode()), "bytes")


# ---------------------------------------------------------------- Round 2: Vorschau & Ports

def chrome(url, live=True):
    return ('<div style="display: flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; background: var(--color-elevated); flex: none">'
            + "".join('<span style="width: 8px; height: 8px; border-radius: 50%; background: var(--color-border-strong)"></span>' for _ in range(3))
            + f'<span style="flex: 1; margin: 0 8px; height: 18px; border-radius: 6px; background: var(--color-field); display: flex; align-items: center; gap: 5px; padding: 0 8px; '
            f'{MONO}; font-size: 11px; color: var(--color-ink-dim)">{ic("lock" if live else "wifi-off", 10)}{url}</span>{ic("refresh", 12, "var(--color-ink-dim)")}</div>')


def bar(w, c="var(--color-wash)", h=6):
    return f'<span style="display: block; flex: none; height: {h}px; width: {w}px; border-radius: {h // 2}px; background: {c}"></span>'


def mock_app():
    side_ = "".join(f'<div style="display: flex; align-items: center; gap: 6px">{dot(t, 5)}{bar(w)}</div>' for t, w in [("working", 52), ("waiting", 40), ("idle", 46), ("idle", 34)])
    rows = "".join(f'<div style="display: flex; gap: 8px; align-items: center; padding: 8px; border-radius: 8px; background: var(--color-surface-raised)">'
                   f'<span style="width: 16px; height: 16px; border-radius: 5px; background: {wash(v, 30)}"></span><div style="display: grid; gap: 4px">{bar(w1, "var(--color-ink-dim)")}{bar(w2)}</div></div>'
                   for v, w1, w2 in [("--color-status-waiting", 120, 180), ("--color-status-working", 90, 150), ("--color-status-result", 110, 130)])
    return ('<div style="flex: 1; display: flex; background: var(--color-surface)">'
            f'<div style="width: 92px; padding: 12px 10px; display: grid; gap: 9px; align-content: start; background: var(--color-sidebar)">{bar(30, "color-mix(in srgb, var(--color-hue-purple) 60%, transparent)")}{side_}</div>'
            f'<div style="flex: 1; padding: 14px; display: grid; gap: 8px; align-content: start">{bar(80, "var(--color-ink-muted)", 10)}{rows}</div></div>')


def mock_storybook():
    tree = "".join(f'<div style="display: flex; align-items: center; gap: 6px; padding-left: {p}px">{ic("chevron-right" if p == 0 else "file", 9, "var(--color-ink-dim)")}{bar(w, "var(--color-brand)" if s else "var(--color-wash)")}</div>'
                   for p, w, s in [(0, 50, 0), (10, 44, 0), (10, 56, 1), (10, 38, 0), (0, 60, 0), (10, 40, 0)])
    return ('<div style="flex: 1; display: flex; background: var(--color-surface)">'
            f'<div style="width: 110px; padding: 12px 10px; display: grid; gap: 9px; align-content: start; background: var(--color-sidebar)">{tree}</div>'
            '<div style="flex: 1; display: grid; place-items: center"><div style="display: grid; gap: 10px; justify-items: center">'
            '<span style="display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 14px; border-radius: 10px; background: var(--color-elevated); box-shadow: var(--shadow-float); font-size: 12px">'
            f'{badge("omp", 18)}Dashboard-Limits{dot("working", 6)}</span>'
            f'{bar(120)}</div></div></div>')


def mock_api():
    q = chr(34)
    k = lambda s: f'<span style="color: var(--color-syntax-keyword)">{q}{s}{q}</span>'
    s = lambda x: f'<span style="color: var(--color-syntax-string)">{q}{x}{q}</span>'
    n = lambda x: f'<span style="color: var(--color-syntax-number)">{x}</span>'
    ind = "&nbsp;&nbsp;"
    lines = ['<span style="color: var(--color-syntax-comment)">GET /api/spaces · 200 · 18 ms</span>', "{",
             f'{ind}{k("server")}: {s("workr")},', f'{ind}{k("spaces")}: [',
             f'{ind}{ind}{{ {k("name")}: {s("hollr")}, {k("sessions")}: {n(3)} }},',
             f'{ind}{ind}{{ {k("name")}: {s("tendr")}, {k("sessions")}: {n(2)} }}', f"{ind}]", "}"]
    return (f'<div style="flex: 1; padding: 12px 14px; background: var(--color-term-bg); {MONO}; font-size: 11px; line-height: 1.6; color: var(--color-ink-muted)">'
            + "".join(f'<div style="white-space: nowrap">{l}</div>' for l in lines) + '</div>')


def mock_down():
    return ('<div style="flex: 1; display: grid; place-items: center; background: var(--color-surface)"><div style="display: grid; gap: 10px; justify-items: center; text-align: center">'
            f'<span style="width: 40px; height: 40px; border-radius: 12px; background: var(--color-field); color: var(--color-ink-dim); display: inline-flex; align-items: center; justify-content: center">{ic("wifi-off", 20)}</span>'
            '<b style="font-size: var(--text-note); font-weight: 600">Nichts hört auf :4173</b>'
            f'<span style="font-size: 12px; color: var(--color-ink-dim)">{mono("pnpm preview", 12, "var(--color-ink-muted)")} lief zuletzt gestern</span>'
            f'<div style="display: flex; gap: 6px">{btn("Im Terminal starten", "secondary", "play", True)}{btn("Ausblenden", "ghost", small=True)}</div></div></div>')


def preview_card(p, label, proc, mock, live=True):
    return (f'<article class="port-preview" style="display: flex; flex-direction: column; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card); overflow: hidden">'
            f'<div style="display: flex; flex-direction: column; height: 230px; margin: 10px 10px 0; border-radius: var(--radius-sm); overflow: hidden; box-shadow: 0 0 0 1px var(--color-border)">'
            f'{chrome("workr:" + p, live)}{mock}</div>'
            '<div style="display: flex; align-items: center; gap: 10px; padding: 12px 14px">'
            f'{dot("live" if live else "idle", 8)}<span style="{MONO}; font-size: var(--text-note); font-weight: 600">:{p}</span>'
            f'<div style="flex: 1; min-width: 0; display: grid"><span style="font-size: var(--text-note); font-weight: 550">{label}</span>'
            f'<span style="font-size: 11px; color: var(--color-ink-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{proc}</span></div>'
            + (f'{btn("", "ghost", "maximize", True)}{btn("", "ghost", "external", True)}' if live else pill("aus", "neutral"))
            + '</div></article>')


def ports_frame():
    devices = seg([f'{ic("laptop", 14)}Desktop', f'{ic("tablet", 14)}Tablet', f'{ic("phone", 14)}iPhone'], f'{ic("laptop", 14)}Desktop', True)
    head = ('<div style="display: flex; align-items: flex-end; gap: 12px; margin: 0 0 20px">'
            f'<div style="flex: 1; display: grid; gap: 6px">{h1("Vorschau &amp; Ports")}'
            '<span style="font-size: var(--text-note); color: var(--color-ink-muted)">hollr auf workr · 3 von 4 Ports antworten · über den Hollr-Tunnel</span></div>'
            f'{devices}{btn("", "secondary", "refresh")}{btn("Port hinzufügen", "secondary", "plus")}</div>')
    grid = ('<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px">'
            + preview_card("5173", "vite · Hollr Desktop", "pnpm dev · Sitzung zsh · seit 40 Min.", mock_app())
            + preview_card("6006", "Storybook", "pnpm storybook · Sitzung Dashboard-Limits (omp)", mock_storybook())
            + preview_card("8787", "api · hollrd", "cargo run -p hollrd · 18 ms", mock_api())
            + preview_card("4173", "vite preview", "zuletzt gestern 18:02", mock_down(), live=False)
            + '</div>')
    return desk("Space · Vorschau & Ports", f'<div style="padding: 8px 28px 28px">{head}{grid}</div>', side(sel="hollr"),
                crumbs("Spaces", "hollr", "Vorschau &amp; Ports"), btn("", "ghost", "columns") + btn("", "ghost", "panel-right"))


# ---------------------------------------------------------------- Round 2: Filter & Suche

def hit(text, q="pair"):
    i = text.lower().find(q)
    if i < 0:
        return text
    return text[:i] + f'<mark style="background: {wash("--color-brand", 26)}; color: var(--color-ink); border-radius: 3px; padding: 0 1px">{text[i:i + len(q)]}</mark>' + text[i + len(q):]


def result_row(lead, title, sub, right="", sel=False):
    st = "background: var(--color-accent);" if sel else ""
    return (f'<div style="display: flex; align-items: center; gap: 12px; min-height: 42px; padding: 4px 12px; border-radius: var(--radius-row); {st}">{lead}'
            f'<div style="flex: 1; min-width: 0; display: grid; gap: 1px"><span style="font-size: var(--text-note); font-weight: 600">{title}</span>'
            f'<span style="font-size: 12px; color: var(--color-ink-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{sub}</span></div>{right}</div>')


def tile_icon(icon, var="--color-ink-muted"):
    return (f'<span style="width: 30px; height: 30px; border-radius: var(--radius-sm); background: {wash(var, 14)}; color: var({var}); display: inline-flex; '
            f'align-items: center; justify-content: center; flex: none">{ic(icon, 15)}</span>')


def fchip(t, on=False, n=""):
    st = ("background: var(--color-accent); color: var(--color-ink); box-shadow: inset 0 0 0 1px var(--color-brand)" if on
          else "background: var(--color-field); color: var(--color-ink-muted)")
    return (f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 11px; border-radius: var(--radius-pill); font-size: 12px; font-weight: 500; {st}">'
            f'{t}{sp("color: var(--color-ink-dim)", n) if n else ""}</span>')


def filter_frame():
    search = ('<div style="display: flex; align-items: center; gap: 10px; height: 48px; padding: 0 16px; border-radius: var(--radius-row); background: var(--color-field); '
              'box-shadow: inset 0 0 0 1px var(--color-brand), 0 0 0 3px color-mix(in srgb, var(--color-brand) 22%, transparent); font-size: var(--text-subheading)">'
              f'{ic("filter", 17, "var(--color-ink-dim)")}<span>pair</span><span style="width: 1.5px; height: 20px; background: var(--color-brand); margin-left: -8px"></span>'
              f'<span style="flex: 1"></span><span style="font-size: 12px; color: var(--color-ink-dim)">7 Treffer · {kbd("↑↓")} wählen · {kbd("↩")} öffnen · {kbd("⌘↩")} + Agent</span>{kbd("Esc")}</div>')
    chips = ('<div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap">'
             + fchip("Alle", True, "7") + fchip("Spaces", n="1") + fchip("Sitzungen", n="2") + fchip("Worktrees", n="2") + fchip("Branches", n="1") + fchip("Ordner", n="1")
             + sp("width: 1px; height: 18px; margin: 0 6px; background: var(--color-border-strong)")
             + fchip(f'{dot("live", 6)}workr', True) + fchip(f'{dot("waiting", 6)}mac-mini') + fchip(f'{dot("idle", 6)}build-01') + '</div>')
    grp = lambda title, rows: f'<div>{caption(title)}<div style="display: grid; gap: 2px">{rows}</div></div>'
    body = ('<div style="display: grid; gap: 12px">'
            + grp("Spaces · 1", result_row(sp("width: 4px; height: 30px; border-radius: 2px; background: var(--color-hue-purple); flex: none"),
                                           hit("TENDR-412-pairing-code"), "Worktree von hollr · workr · omp fragt etwas",
                                           pill("Frage", "waiting", True) + kbd("↩"), sel=True))
            + grp("Sitzungen · 2", result_row(badge("omp", 30), hit("Pairing-Code: QR + Ablauf"), "TENDR-412-pairing-code · fragt: „Ablauf nach 5 oder 10 Minuten?“", pill("wartet", "waiting", True))
                  + result_row(badge("claude", 30), "Recto-Export", f'hollr · „… das {hit("Pair")}ing-Sheet exportiert leer …“ · Treffer im Verlauf', pill("Ergebnis", "result", True)))
            + grp("Worktrees · 2", result_row(tile_icon("branch"), hit("TENDR-427-pairing-ios"), "hollr · nicht offen · PR #221 offen", btn("Öffnen", "secondary", small=True))
                  + result_row(tile_icon("branch"), hit("pairing-v1"), "hollr · nicht offen · vor 3 Wochen gemergt", pill("gemergt", "success")))
            + grp("Branches auf origin · 1", result_row(tile_icon("git", "--color-brand"), mono(hit("fix/pairing-timeout"), 13, "var(--color-ink)"), "tendr · kein Worktree · letzter Commit vor 2 Tagen von Codex",
                                                        btn("Worktree anlegen", "ghost", "plus", True)))
            + grp("Ordner auf workr · 1", result_row(tile_icon("folder"), mono("~/projects/" + hit("pairing-demo"), 13, "var(--color-ink)"), "Git · main · noch kein Space",
                                                     btn("Als Space öffnen", "ghost", "plus", True)))
            + '</div>')
    head = (f'<div style="display: flex; align-items: flex-end; gap: 16px; margin: 0 0 18px"><div style="flex: 1">{h1("Spaces")}</div>'
            f'{btn("Worktree öffnen …", "secondary", "branch")}{btn("Neuer Space", "primary", "plus")}</div>')
    foot = (f'<div style="display: flex; gap: 14px; margin-top: 16px; font-size: 11px; color: var(--color-ink-dim)">'
            f'<span>{kbd("↑↓")} wählen</span><span>{kbd("↩")} öffnen</span><span>{kbd("⌘↩")} öffnen + Agent starten</span><span>{kbd("⇥")} nächste Gruppe</span></div>')
    main = (f'<div style="padding: 8px 28px 28px">{head}<div style="width: 880px; display: grid; gap: 12px">{search}{chips}</div>'
            f'<div style="width: 880px; margin-top: 16px">{body}</div></div>')
    return desk("Spaces · Filter & Suche", main, side(sel=None, nav="spaces"), crumbs("Spaces", "Filter"), btn("", "ghost", "refresh"))


# ---------------------------------------------------------------- Round 2: iPhone · Neuer Space

def iphone_new_space():
    def row(l, v, focus=False):
        f = " box-shadow: inset 0 0 0 1.5px var(--color-brand);" if focus else ""
        return (f'<div style="display: flex; align-items: center; gap: 10px; height: 46px; padding: 0 14px; background: var(--color-surface-raised);{f}">'
                f'<span style="width: 72px; flex: none; font-size: var(--text-body); color: var(--color-ink-muted)">{l}</span>'
                f'<span style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; font-size: var(--text-body); white-space: nowrap; overflow: hidden">{v}</span>'
                f'{"" if focus else ic("chevron-right", 15, "var(--color-ink-dim)")}</div>')
    group = lambda inner: f'<div style="display: grid; gap: 1px; border-radius: var(--radius-lg); overflow: hidden; background: var(--color-border)">{inner}</div>'
    srv = ('<div style="display: flex; gap: 8px">'
           + "".join(f'<span style="flex: 1; display: grid; justify-items: center; gap: 6px; padding: 10px 0; border-radius: var(--radius-row); '
                     f'{"background: var(--color-accent); box-shadow: inset 0 0 0 1px var(--color-brand)" if i == 0 else "background: var(--color-surface-raised)"}">'
                     f'{server_av(a, t, 30)}<span style="font-size: 12px; font-weight: 550">{n}</span></span>'
                     for i, (a, n, t) in enumerate([("wk", "workr", "live"), ("mm", "mac-mini", "waiting"), ("b1", "build-01", "idle")])) + '</div>')
    agents = ('<div style="display: flex; gap: 6px; flex-wrap: wrap">' + agent_chip("omp", "omp", True) + agent_chip("claude", "Claude Code")
              + agent_chip("codex", "Codex") + agent_chip("shell", "Terminal") + '</div>')
    sheet = (
        '<div style="position: absolute; left: 0; top: 0; width: 390px; height: 844px; background: var(--color-scrim)"></div>'
        '<div role="dialog" style="position: absolute; left: 0; top: 60px; width: 390px; height: 784px; box-sizing: border-box; padding: 8px 16px 0; '
        'border-radius: var(--radius-xl) var(--radius-xl) 0 0; background: var(--color-sidebar); box-shadow: var(--shadow-overlay); display: flex; flex-direction: column; gap: 16px">'
        '<span style="align-self: center; width: 36px; height: 5px; border-radius: 3px; background: var(--color-border-strong); flex: none"></span>'
        '<div style="display: flex; align-items: center; height: 28px"><span style="flex: 1; color: var(--color-brand); font-size: 16px">Abbrechen</span>'
        '<b style="font-size: 17px; font-weight: 600">Neuer Space</b><span style="flex: 1"></span></div>'
        + f'<div style="display: grid">{seg([ic("branch", 14) + "Worktree", ic("folder", 14) + "Ordner"], ic("branch", 14) + "Worktree")}</div>'
        + f'<div>{caption("Server")}{srv}</div>'
        + f'<div>{caption("Git-Worktree")}'
        + group(row("Repo", sp("width: 3px; height: 14px; border-radius: 2px; background: var(--color-hue-purple)") + "hollr")
                + row("Von", mono("main", 14, "var(--color-ink)"))
                + row("Branch", mono("TENDR-431-push-sound", 14, "var(--color-ink)") + sp("width: 1.5px; height: 18px; background: var(--color-brand)"), focus=True))
        + f'<div style="display: flex; align-items: center; gap: 6px; margin-top: 8px; font-size: 12px; color: var(--color-ink-muted)">{ic("sparkles", 12, "var(--color-brand)")}aus TENDR-431 „Push-Ton bei neuem Ergebnis“</div></div>'
        + f'<div style="display: flex; gap: 8px; padding: 10px 12px; border-radius: var(--radius-row); background: var(--color-field); font-size: 12px; color: var(--color-ink-dim)">{ic("folder", 14)}'
        f'<span style="{MONO}; color: var(--color-ink-muted); word-break: break-all">~/projects/hollr-worktrees/TENDR-431-push-sound</span></div>'
        + f'<div>{caption("Danach starten")}{agents}</div>'
        + '<span style="flex: 1"></span>'
        + f'<span role="button" style="display: flex; align-items: center; justify-content: center; gap: 8px; height: 50px; border-radius: 14px; background: var(--color-brand); color: var(--color-on-brand); font-size: 16px; font-weight: 600; flex: none">{ic("plus", 18)}Space anlegen</span>'
        + '<span style="align-self: center; width: 134px; height: 5px; margin: 4px 0 8px; border-radius: 3px; background: var(--color-ink); flex: none"></span>'
        '</div>')
    html = iphone_frame().replace('data-artboard="iPhone · Spaces"', 'data-artboard="iPhone · Neuer Space"', 1)
    i = html.rfind("</main>")
    return html[:i] + sheet + html[i:]


# ---------------------------------------------------------------- Round 2: Worktree mit PR

def check_row(tone, icon, name, meta, right):
    var = K.TONES[tone]
    return (f'<div style="display: flex; align-items: center; gap: 10px; height: 34px; padding: 0 4px; font-size: var(--text-note)">'
            f'<span style="width: 20px; height: 20px; border-radius: 50%; background: {wash(var, 16)}; color: var({var}); display: inline-flex; align-items: center; justify-content: center; flex: none">{ic(icon, 12, stroke=2.25)}</span>'
            f'<b style="width: 76px; font-weight: 550; {MONO}; font-size: 12px">{name}</b><span style="flex: 1; font-size: 12px; color: var(--color-ink-dim)">{meta}</span>'
            f'<span style="font-size: 12px; color: var(--color-ink-dim)">{right}</span></div>')


def avatar(initials, hue):
    return (f'<span style="width: 26px; height: 26px; border-radius: 50%; background: var({hue}); color: #fff; font-size: 11px; font-weight: 700; '
            f'display: inline-flex; align-items: center; justify-content: center; flex: none">{initials}</span>')


def review_thread():
    code = [("41", " ", "const expires = Date.now() + PAIRING_TTL;"), ("42", "+", "const qr = await toDataURL(code, { margin: 1 });"), ("43", "+", "setTimeout(refresh, 60_000);")]
    code_html = "".join(
        f'<div style="display: flex; gap: 10px; padding: 0 10px; {"background: color-mix(in srgb, var(--color-diff-added) 12%, transparent)" if m == "+" else ""}">'
        f'<span style="width: 18px; color: var(--color-ink-dim); text-align: right">{n}</span><span style="color: {"var(--color-diff-added)" if m == "+" else "var(--color-ink-dim)"}">{m}</span>'
        f'<span style="white-space: nowrap">{c}</span></div>' for n, m, c in code)
    return ('<div style="display: grid; gap: 10px; padding: 14px; border-radius: var(--radius-row); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
            f'<div style="display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--color-ink-muted)">{ic("file", 13)}{mono("desktop/src/lib/pairing/QrCode.svelte", 12)}'
            f'<span style="color: var(--color-ink-dim)">Zeile 43</span><span style="flex: 1"></span>{pill("offen", "waiting")}</div>'
            f'<div style="padding: 6px 0; border-radius: var(--radius-sm); background: var(--color-term-bg); {MONO}; font-size: 11px; line-height: 1.7; color: var(--color-ink-muted)">{code_html}</div>'
            f'<div style="display: flex; gap: 10px">{avatar("JK", "--color-hue-orange")}<div style="display: grid; gap: 2px">'
            '<span style="font-size: 12px"><b style="font-weight: 600">jonas</b><span style="color: var(--color-ink-dim)"> · vor 25 Min.</span></span>'
            '<span style="font-size: var(--text-note); line-height: 1.45">Der Timer läuft weiter, wenn das Sheet zu ist. Bitte beim Schließen aufräumen – sonst holt der Mac alle 60 s einen neuen Code.</span></div></div>'
            f'<div style="display: flex; gap: 8px; padding-left: 36px">{btn("An omp geben", "secondary", "sparkles", True)}{btn("Antworten", "ghost", small=True)}{btn("Erledigt", "ghost", "check", True)}</div></div>')


def pr_main():
    head = (
        '<div style="display: flex; align-items: center; gap: 16px; margin: 0 0 20px">'
        f'<span style="width: 52px; height: 52px; border-radius: 14px; background: {wash("--color-hue-purple", 20)}; color: var(--color-hue-purple); display: inline-flex; align-items: center; justify-content: center; flex: none">{ic("branch", 24)}</span>'
        f'<div style="flex: 1; min-width: 0; display: grid; gap: 6px"><h1 style="margin: 0; font-size: var(--text-heading); line-height: var(--leading-heading); letter-spacing: var(--tracking-heading); font-weight: 650; {MONO}">TENDR-412-pairing-code</h1>'
        '<div style="display: flex; align-items: center; gap: 14px; font-size: 12px; color: var(--color-ink-muted)">'
        f'<span style="white-space: nowrap">Worktree von <b style="color: var(--color-ink); font-weight: 550">hollr</b></span><span style="display: inline-flex; align-items: center; gap: 6px">{ic("server", 13, "var(--color-ink-dim)")}workr{dot("live", 6)}</span>'
        f'{mono("~/projects/hollr-worktrees/…")}{counts(2, 4)}</div></div>'
        f'{btn("Im Browser öffnen", "secondary", "globe")}{btn("Neue Sitzung", "secondary", "plus")}{btn("", "ghost", "more")}</div>')
    pr = ('<div style="display: grid; gap: 14px; padding: 16px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
          '<div style="display: flex; align-items: flex-start; gap: 12px">'
          f'<span style="color: var(--color-success); margin-top: 2px">{ic("git", 18)}</span>'
          '<div style="flex: 1; display: grid; gap: 4px"><b style="font-size: var(--text-title); line-height: var(--leading-title); font-weight: 600">Pairing-Code: QR und Ablaufzeit <span style="color: var(--color-ink-dim); font-weight: 500">#214</span></b>'
          f'<span style="display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--color-ink-muted)">{mono("TENDR-412-pairing-code", 12)}{ic("arrow-right", 12)}{mono("main", 12)}<span>· 9 Dateien ·</span>'
          f'<span style="{MONO}; color: var(--color-diff-added)">+412</span><span style="{MONO}; color: var(--color-diff-removed)">−38</span><span>· von omp, vor 2 Std.</span></span></div>'
          f'{pill("1 Freigabe", "success", True)}</div>'
          '<div style="display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: var(--radius-row); background: var(--color-field)">'
          f'<span style="color: var(--color-status-waiting)">{ic("clock", 18)}</span>'
          '<div style="flex: 1; min-width: 0; display: grid; gap: 1px"><b style="font-size: var(--text-note); font-weight: 600">Fast bereit: 1 Kommentar offen, e2e läuft</b>'
          '<span style="font-size: 12px; color: var(--color-ink-dim)">Keine Konflikte mit main · danach Worktree + Branch löschen ✓</span></div>'
          '<span style="display: inline-flex; border-radius: var(--radius-md); overflow: hidden; opacity: 0.55; flex: none">'
          f'<span style="display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 14px; background: var(--color-success); color: var(--color-on-brand); font-size: var(--text-note); font-weight: 600">{ic("git", 15)}Squash &amp; Mergen</span>'
          f'<span style="display: inline-flex; align-items: center; height: 32px; padding: 0 8px; background: color-mix(in srgb, var(--color-success) 80%, black); color: var(--color-on-brand)">{ic("chevron-down", 14)}</span></span></div></div>')
    checks = (caption("Checks · 3 / 4", sp("color: var(--color-brand)", "Auf GitHub ansehen"))
              + '<div style="display: grid; padding: 4px 10px; border-radius: var(--radius-row); background: var(--color-surface-raised)">'
              + check_row("success", "check", "lint", "eslint + svelte-check", "42 s")
              + check_row("success", "check", "typecheck", "tsc --noEmit", "1 Min.")
              + check_row("success", "check", "test", "vitest · 412 Tests", "2 Min.")
              + check_row("working", "clock", "e2e", "playwright · 18 / 31 Specs", "läuft seit 3 Min.")
              + '</div>')
    left = f'<div style="flex: 1; min-width: 0; display: grid; gap: 20px; align-content: start">{pr}<div>{checks}</div><div>{caption("Review · 1 offen")}{review_thread()}</div></div>'
    commits = "".join(f'<div style="display: flex; align-items: center; gap: 8px; height: 26px; font-size: 12px">{mono(h, 11, "var(--color-ink-dim)")}'
                      f'<span style="flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--color-ink-muted)">{m}</span>{dot(t, 6) if t else ""}</div>'
                      for h, m, t in [("a41c9e2", "QR-Code mit Rand 1", "waiting"), ("9be03d1", "Ablaufzeit 10 Min.", "waiting"), ("77f2a0c", "Pairing-Sheet", None), ("1d0e5b8", "Code-Generator", None)])
    right = ('<div style="width: 290px; flex: none; display: grid; gap: 14px; align-content: start">'
             + side_card("Sitzung", f'<div style="display: flex; align-items: center; gap: 10px">{badge("omp", 28)}<div style="flex: 1; min-width: 0; display: grid"><b style="font-size: var(--text-note); font-weight: 600">Pairing-Code: QR + Ablauf</b>'
                                   '<span style="font-size: 12px; color: var(--color-status-waiting)">fragt: 5 oder 10 Minuten?</span></div></div>'
                                   f'<div style="display: flex; gap: 6px; margin-top: 12px">{btn("Antworten", "primary", small=True)}{btn("Öffnen", "ghost", small=True)}</div>',
                         pill("wartet", "waiting", True))
             + side_card("Commits · 4", commits + f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 8px; font-size: 12px; color: var(--color-warning)">{ic("arrow-up", 13)}2 nicht gepusht<span style="flex: 1"></span>{btn("Pushen", "secondary", small=True)}</div>')
             + side_card("Aufräumen", '<p style="margin: 0 0 12px; font-size: 12px; line-height: 1.45; color: var(--color-ink-muted)">Nach dem Merge braucht niemand diesen Worktree mehr. Der Hauptordner hollr bleibt.</p>'
                         f'<div style="display: flex; gap: 6px">{btn("Worktree entfernen", "secondary", small=True)}{btn("Branch löschen", "danger", "trash", True)}</div>')
             + '</div>')
    return f'<div style="padding: 8px 28px 28px">{head}<div style="display: flex; gap: 24px; align-items: flex-start">{left}{right}</div></div>'


def pr_frame():
    return desk("Space · Worktree mit PR", pr_main(), side(sel="hollr", sel_wt="TENDR-412-pairing-code"),
                crumbs("Spaces", "hollr", "TENDR-412-pairing-code"), btn("", "ghost", "git") + btn("", "ghost", "panel-right"))


if __name__ == "__main__":
    write("next-spaces.html", [overview(), detail_frame(), offline_frame(), overview("Spaces · Hell", "hollr-next-light"), iphone_detail()], "Spaces")
    ovsb = side(sel=None, nav="spaces")
    write("next-spaces-2.html", [
        overlay_frame("Neuer Space · Worktree", overview_main(), ovsb, crumbs("Spaces"), new_worktree_dialog()),
        overlay_frame("Neuer Space · Ordner wählen", overview_main(), ovsb, crumbs("Spaces"), folder_dialog()),
        overlay_frame("Worktree öffnen", detail_main(), side(sel="hollr"), crumbs("Spaces", "hollr"), worktree_palette(), "top", 64),
        overlay_frame("Space schließen", detail_main(), side(sel="hollr", sel_wt="TENDR-412-pairing-code"), crumbs("Spaces", "hollr", "TENDR-412-pairing-code"), close_dialog()),
    ], "Spaces – Dialoge")
    write("next-spaces-3.html", [ports_frame(), filter_frame(), pr_frame(), iphone_new_space()], "Spaces – Vorschau, Filter, PR")
