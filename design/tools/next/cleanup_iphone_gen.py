"""Hollr Next – „Aufräumen“ on the iPhone (pages/next-cleanup-iphone.html).

The desktop page (next-cleanup*.html, cleanup*_gen.py) on a 390 pt screen, reached from Mehr › „Aufräumen“ (iPad and
Mac: Einstellungen). Pinned on top, shared by every tab: the machine pills (Alle · one machine), the disk card (free of
total, what Worktrees, Docker and the caches take, their aufräumbar part striped; under „Alle“ one line per machine)
and the tab bar (Worktrees · Docker · Caches · Git · Prozesse, each with what it takes). Below, the tab's own list
scrolls: Worktrees as on next-worktrees-iphone, Docker and Caches (with Mole) as here, Git and Prozesse on their own
pages.

Same rules as the desktop: nothing goes by itself. A row's swipe (or hold) offers „Entfernen …“ / „Abbauen …“ /
„Leeren …“, the bulk button „N aufräumbar … Entfernen …“; each opens a sheet that lists exactly what goes and the
command. Confirming closes the sheet at once; the server runs it as a job, the row says „wird entfernt …“ with a moving
bar, a failure stays on the row in red with the output, „Erneut versuchen“ and „Verwerfen“. A stack that still runs or
whose PR is open says so in orange and its button reads „Trotzdem abbauen“ (only that sends `force`). Docker not
running: the machine says so with docker's own message.
"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from next_kit import *  # noqa
import next_kit as K
import start_gen as SG
import worktrees_gen as W
import worktrees_iphone_gen as WI

MONO, DIM, MUTED, ELL, wash = SG.MONO, SG.DIM, SG.MUTED, SG.ELL, SG.wash
K.ICONS["box"] = "M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16zM3.3 7 12 12l8.7-5M12 22V12"
K.ICONS["cpu"] = "M9 2v2M15 2v2M9 20v2M15 20v2M2 9h2M2 15h2M20 9h2M20 15h2M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 9h6v6H9z"
K.ICONS["commit"] = "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 12h6M15 12h6"

DOCKER = "--color-hue-blue"
WT = "--color-hue-orange"
CACHE = "--color-hue-purple"


def g(x):
    """GB with a German comma; below 1 GB in MB"""
    if x < 1:
        return f"{x * 1024:.0f} MB"
    return f"{x:.1f} GB".replace(".", ",")


def stripe(var):
    return f"repeating-linear-gradient(135deg, var({var}) 0 3px, color-mix(in srgb, var({var}) 40%, transparent) 3px 6px)"


# ---------------------------------------------------------------- the shell

MACHINES = ["MacBook-Pro16", "workr", "MacBook-Pro14"]


def navrow(refresh=True):
    right = WI.tbtn("refresh") if refresh else ""
    return WI.navrow(right)


def scope(sel):
    def p(label, on):
        st = ("background: var(--color-brand); color: var(--color-on-brand)" if on else f"background: var(--color-field); {MUTED}")
        return (f'<span style="flex: none; display: inline-flex; align-items: center; height: 30px; padding: 0 12px; border-radius: var(--radius-pill); '
                f'font-size: var(--text-note); font-weight: 550; {st}">{label}</span>')
    return ('<div style="display: flex; gap: 6px; padding: 0 16px 10px; overflow: hidden; flex: none">'
            + p("Alle", sel is None) + "".join(p(m, m == sel) for m in MACHINES) + '</div>')


def disk(name, total, free, parts, at="vor 3 Min.", busy=False):
    """one machine: its volume, free of total, the bar and the legend. parts: (var, label, gb, tidy_gb)"""
    BW = 358 - 28
    px = lambda x: round(BW * x / total)  # noqa: E731
    used = total - free
    known = sum(p[2] for p in parts)
    seg = lambda w, bg: f'<span style="width: {w}px; flex: none; background: {bg}"></span>'  # noqa: E731
    bar = '<div style="display: flex; height: 8px; border-radius: 5px; overflow: hidden; background: var(--color-wash); margin-top: 9px">'
    for var, _, x, tidy in parts:
        bar += seg(px(x - tidy), f"var({var})") + seg(px(tidy), stripe(var))
    bar += seg(px(used - known), "color-mix(in srgb, var(--color-ink-dim) 55%, transparent)") + "</div>"
    tidy_all = sum(p[3] for p in parts)
    leg = "".join(W.legend(var, label, g(x)) for var, label, x, _ in parts if x)
    if tidy_all:
        leg += (f'<span style="display: inline-flex; align-items: center; gap: 6px; white-space: nowrap"><span style="width: 9px; height: 9px; border-radius: 3px; '
                f'background: {stripe("--color-ink-dim")}; flex: none"></span>aufräumbar <b style="color: var(--color-success); font-weight: 600; {MONO}; font-size: 12px">{g(tidy_all)}</b></span>')
    leg += W.legend("--color-ink-dim", "Rest", g(used - known)) + W.legend("--color-wash", "frei", g(free))
    low = free / total < 0.15
    right = (f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--color-status-working)">{SG.dot("working", 6, True)}prüft …</span>'
             if busy else f'<span style="font-size: 12px; {DIM}; white-space: nowrap">{at}</span>')
    head = (f'<div style="display: flex; align-items: baseline; gap: 8px">'
            f'<span style="flex: 1; min-width: 0; font-size: 13px; {MUTED}; {ELL}"><b style="color: var(--color-ink); font-weight: 600; font-size: 15px">{name}</b> · '
            f'<b style="color: var({"--color-status-waiting" if low else "--color-ink"}); font-weight: 600">{g(free)} frei</b> von {g(total)}</span>{right}</div>')
    leg = f'<div style="display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 8px; font-size: 12px; {MUTED}">{leg}</div>'
    return f'<div style="padding: 0 16px; flex: none">{W.card(head + bar + leg, "padding: 12px 14px 11px")}</div>'


def disk_all(rows):
    """„Alle“: one line per machine – its name, free of total, a thin bar"""
    out = []
    for i, (name, total, free, parts) in enumerate(rows):
        BW = 358 - 28
        px = lambda x, t=total: round(BW * x / t)  # noqa: E731
        bar = '<div style="display: flex; height: 5px; border-radius: 3px; overflow: hidden; background: var(--color-wash); margin-top: 6px">'
        for var, _, x, tidy in parts:
            bar += f'<span style="width: {px(x - tidy)}px; background: var({var})"></span><span style="width: {px(tidy)}px; background: {stripe(var)}"></span>'
        bar += f'<span style="width: {px(total - free - sum(p[2] for p in parts))}px; background: color-mix(in srgb, var(--color-ink-dim) 55%, transparent)"></span></div>'
        low = free / total < 0.15
        out.append(f'<div style="padding: {"0" if i == 0 else "9px"} 0 0">'
                   f'<div style="display: flex; align-items: baseline; gap: 8px; font-size: 12.5px; {MUTED}"><b style="flex: 1; color: var(--color-ink); font-weight: 600; font-size: 14px">{name}</b>'
                   f'<span><b style="color: var({"--color-status-waiting" if low else "--color-ink"}); font-weight: 600">{g(free)} frei</b> von {g(total)}</span></div>{bar}</div>')
    return f'<div style="padding: 0 16px; flex: none">{W.card("".join(out), "padding: 11px 14px 12px")}</div>'


def tabs(sel, sizes):
    items = [("wt", "Worktrees", "branch"), ("docker", "Docker", "box"), ("caches", "Caches", "folder"), ("git", "Git", "commit"), ("procs", "Prozesse", "cpu")]
    out = []
    for key, label, icon in items:
        on = key == sel
        r = sizes.get(key)
        n = f'<span style="{MONO}; font-size: 11px; color: var({"--color-ink-muted" if on else "--color-ink-dim"})">{r}</span>' if r else ""
        out.append(f'<span style="flex: none; display: inline-flex; align-items: center; gap: 6px; height: 40px; padding: 0 2px; font-size: 14px; '
                   f'font-weight: {600 if on else 500}; color: var({"--color-ink" if on else "--color-ink-muted"}); '
                   f'box-shadow: {"inset 0 -2px 0 var(--color-brand)" if on else "none"}">{ic(icon, 15)}{label}{n}</span>')
    return (f'<div style="display: flex; gap: 20px; margin-top: 8px; padding: 0 16px; overflow: hidden; flex: none; box-shadow: inset 0 -1px 0 var(--color-border)">'
            + "".join(out) + '</div>')


def phone(name, top, body, theme="hollr-next", overlay="", refresh=True):
    head = ('<div style="padding: 0 16px 8px; flex: none"><h1 style="margin: 0; font-size: var(--text-display); line-height: var(--leading-display); '
            'letter-spacing: var(--tracking-display); font-weight: 700">Aufräumen</h1></div>')
    return (
        f'<main data-artboard="iPhone · {name}" data-design-system="{theme}" style="position: relative; display: flex; flex-direction: column; box-sizing: border-box; '
        'width: 390px; height: 844px; overflow: hidden; background: var(--color-surface); color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body)">\n'
        f'{K.statusbar()}{navrow(refresh)}{head}\n{top}\n'
        f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: 12px 16px 100px">{body}</div>\n'
        f'{K.tabbar("more", 3)}{overlay}</main>\n'
    )


# ---------------------------------------------------------------- machines (as on the desktop pages)

WORKR = ("workr · /", 301, 74, [(WT, "Worktrees", 18.2, 6.1), (DOCKER, "Docker", 89.1, 61.6), (CACHE, "Caches", 9.4, 0)])
MAC = ("Macintosh HD", 460.4, 284.3, [(WT, "Worktrees", 12.4, 3.1), (DOCKER, "Docker", 3.3, 0.7), (CACHE, "Caches", 3.4, 2.4)])
MAC14 = ("MacBook-Pro14", 494.4, 61.2, [(WT, "Worktrees", 8.8, 1.2), (DOCKER, "Docker", 0, 0), (CACHE, "Caches", 6.1, 4.2)])
WORKR_SIZES = {"wt": "18,2 GB", "docker": "89,1 GB", "caches": "9,4 GB"}
MAC_SIZES = {"wt": "12,4 GB", "docker": "3,3 GB", "caches": "3,4 GB"}


def shell(sel, machine, tab, sizes, busy=False):
    return scope(sel) + disk(*machine, busy=busy) + tabs(tab, sizes)


# ---------------------------------------------------------------- shared list pieces

def section(title, right="", top=18):
    return (f'<div style="display: flex; align-items: baseline; gap: 8px; margin: {top}px 4px 8px">'
            f'<span style="font-size: 16px; font-weight: 600">{title}</span><span style="flex: 1"></span>'
            f'<span style="font-size: 12px; {MUTED}; white-space: nowrap">{right}</span></div>')


def chip_row(items, sel):
    out = []
    for i, (key, label, n, icon, tone) in enumerate(items):
        if i == 2:
            out.append('<span style="width: 1px; height: 18px; background: var(--color-border-strong); flex: none; margin: 0 2px"></span>')
        out.append(W.chip(label, n, key == sel, icon, tone))
    return f'<div style="display: flex; align-items: center; gap: 6px; margin: 12px -16px 0; padding: 0 16px; overflow: hidden">{"".join(out)}</div>'


def summary(text):
    return f'<div style="font-size: 13px; {MUTED}; line-height: 1.4">{text}</div>'


def bulk_btn(n, size):
    return (f'<div style="display: flex; align-items: center; gap: 10px; margin-top: 10px; padding: 0 12px 0 14px; height: 46px; border-radius: var(--radius-lg); '
            f'background: {wash("--color-success", 10)}; box-shadow: inset 0 0 0 1px {wash("--color-success", 28)}">'
            f'<span style="color: var(--color-success); display: inline-flex">{ic("check-circle", 17)}</span>'
            f'<span style="flex: 1; font-size: 14px"><b style="font-weight: 600">{n} aufräumbar</b> <span style="{MUTED}">· {size} frei</span></span>'
            f'<span style="font-size: 14px; font-weight: 600; color: var(--color-brand)">Entfernen …</span></div>')


def running_banner(n):
    return (f'<div style="display: grid; gap: 2px; margin-top: 10px; padding: 10px 14px; border-radius: var(--radius-lg); background: {wash("--color-status-working", 12)}">'
            f'<div style="display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 600; color: var(--color-status-working)">{WI.spinner(13)}{n} laufen …</div>'
            f'<div style="padding-left: 21px; font-size: 12px; {DIM}">Läuft im Hintergrund auf dem Server weiter – auch wenn du die App schließt.</div></div>')


def sbar(x, mx, var, w=56):
    full = min(w, max(3, round(w * x / mx)))
    return (f'<span style="display: flex; width: {w}px; height: 4px; border-radius: 4px; background: var(--color-wash); overflow: hidden; flex: none">'
            f'<span style="width: {full}px; background: var({var})"></span></span>')


def row(i, x, mx, name, pills="", meta="", right="", var=DOCKER, mono=True, state=None, error="", since="seit 12 s", running="wird entfernt …", meta2=""):
    """an entry of the Docker and Caches tabs; state: None | running | queued | failed. `meta2`: a second line"""
    bg = SG.sep(i)
    dim = ""
    acts = ""
    bar = ""
    meta = f'<span style="{ELL}">{meta}</span>' if meta else ""
    if meta2:
        meta += f'<span style="{ELL}">{meta2}</span>'
    if state == "failed":
        pills += W.spill("fehlgeschlagen", "--color-danger")
        meta = (f'<span style="display: flex; gap: 6px; color: var(--color-danger); {MONO}; font-size: 11.5px; line-height: 1.45; white-space: normal">'
                f'<span style="flex: none; margin-top: 1px">{ic("alert", 12)}</span><span>{error}</span></span>')
        acts = f'<div style="display: flex; gap: 8px; margin-top: 4px">{btn("Erneut versuchen", "secondary", "refresh", True)}{btn("Verwerfen", "ghost", None, True)}</div>'
        bg = f"background: {wash('--color-danger', 6)}; box-shadow: inset 3px 0 0 var(--color-danger){', inset 0 1px 0 var(--color-border)' if i else ''};"
        right = ""
    elif state in ("running", "queued"):
        working = state == "running"
        pills += (f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 18px; padding: 0 7px; border-radius: var(--radius-pill); '
                  f'background: {wash("--color-status-working" if working else "--color-ink-muted", 15)}; color: var({"--color-status-working" if working else "--color-ink-muted"}); '
                  f'font-size: 11px; font-weight: 550; white-space: nowrap">' + (WI.spinner(9) + running if working else ic("clock", 11) + "wartet …") + '</span>')
        if working:
            bar = ('<span style="display: block; position: relative; width: 120px; height: 3px; border-radius: 3px; background: var(--color-wash); overflow: hidden; margin-top: 3px">'
                   '<span style="position: absolute; left: 30%; width: 28%; top: 0; bottom: 0; background: var(--color-status-working)"></span></span>')
        right = since if working else ""
        dim = "opacity: 0.6;"
    nm = f'<span style="{MONO if mono else ""}; font-size: 13.5px; font-weight: 550; {ELL}; {dim}">{name}</span>'
    return (f'<div style="display: flex; gap: 12px; padding: 10px 14px; {bg}">'
            f'<div style="flex: 1; min-width: 0; display: grid; gap: 5px">{nm}'
            f'<span style="display: flex; flex-wrap: wrap; gap: 4px 5px">{pills}</span>'
            f'<span style="font-size: 11.5px; {DIM}; display: grid; gap: 2px; min-width: 0">{meta}{bar}</span>{acts}</div>'
            f'<div style="flex: none; display: grid; justify-items: end; align-content: start; gap: 7px; padding-top: 1px; {dim}">'
            f'<span style="{MONO}; font-size: 13px; font-weight: 600; white-space: nowrap">{g(x)}</span>{sbar(x, mx, var)}'
            + (f'<span style="font-size: 11.5px; {DIM}; white-space: nowrap">{right}</span>' if right else "") + '</div></div>')


def dots(*parts):
    return " · ".join(p for p in parts if p)


# ---------------------------------------------------------------- Docker (workr)

MX = 34.4
DOCKER_SUB = ('Docker 29.1 · 51 Images · 55 Container · 191 Volumes · <span style="color: var(--color-success)">61,6 GB aufräumbar</span>')


def docker_chips(sel="alle"):
    return chip_row([("alle", "Alle", 304, None, None), ("tidy", "Aufräumbar", 14, "check-circle", "--color-success"),
                     ("stacks", "Stacks", 4, None, None), ("images", "Images", 51, None, None), ("cont", "Container", 55, None, None),
                     ("vol", "Volumes", 191, None, None), ("cache", "Build-Cache", 1, None, None)], sel)


def lulworkr():
    return W.tool_pill("sandcastle").replace("Sandcastle", "lul-workr")


def stack_rows(jobs=False):
    return [
        row(0, 9.3, MX, "tendr-pr-2624", lulworkr() + W.spill("PR #2624 gemergt", "--color-success") + ("" if jobs else W.spill("aufräumbar", "--color-success")),
            dots("18 von 18 laufen", f'RAM <b style="color: var(--color-ink-muted)">5,1 GB</b>'), "vor 4 Wo.",
            state="running" if jobs else None, running="wird abgebaut …"),
        row(1, 1.2, MX, "tendr-pr-3809", lulworkr() + W.spill("PR #3809 offen", "--color-status-working", True),
            dots("18 von 18 laufen", f'RAM <b style="color: var(--color-ink-muted)">4,8 GB</b>')),
        row(2, 0.4, MX, "bpg", W.tool_pill("manual").replace("von Hand", "compose"),
            dots("3 Container, alle gestoppt", f'<span style="{MONO}">~/projects/bpg</span>'), "vor 9 Tagen"),
    ]


def image_rows(jobs=False):
    return [
        row(0, 5.2, MX, "sandcastle:tendr", W.spill("4 Container", "--color-ink-muted"), dots("Projekt-Image von tendr", "Stack tendr-pr-3809"), "vor 3 Wo."),
        row(1, 2.1, MX, "lul-workr-sandbox:1.0.9-node24", W.spill("ungenutzt", "--color-ink-muted") + W.spill("alte Version", "--color-status-waiting"),
            "lul-workr ist auf 1.1.5", "vor 7 Wo.", state="failed" if jobs else None,
            error="docker image rm lul-workr-sandbox:1.0.9-node24: Error response from daemon: conflict: unable to remove repository reference – container 3f2a9c1e is using its referenced image"),
        row(2, 1.3, MX, "mysql:9.7.0", W.spill("1 Container", "--color-ink-muted"), "dokku.mysql.ilims-db", "vor 6 Mon."),
    ]


def build_row(jobs=False):
    return row(0, 34.4, MX, "Build-Cache", W.spill("34,4 GB frei machbar", "--color-success"),
               dots("283 Einträge", f'<span style="{MONO}">docker builder prune</span>'), mono=False,
               state="running" if jobs else None, since="seit 2 Min.", running="wird geleert …")


def docker_body(jobs=False):
    head = summary(DOCKER_SUB) + (running_banner(2) if jobs else bulk_btn(14, "61,6 GB"))
    return (head + docker_chips()
            + section("Stacks", f'RAM <b style="color: var(--color-ink); {MONO}">9,9 GB</b> von 30,6 GB') + SG.group(stack_rows(jobs))
            + section("Build-Cache") + SG.group([build_row(jobs)])
            + section("Images", f'51 · <span style="color: var(--color-success)">3 aufräumbar</span> · <b style="color: var(--color-ink); {MONO}">28,4 GB</b>')
            + SG.group(image_rows(jobs)))


def docker_swipe_body():
    """filter Aufräumbar, the merged stack swiped open"""
    act = lambda c, i, t: (f'<span style="width: 92px; display: grid; justify-items: center; align-content: center; gap: 4px; background: {c}; '  # noqa: E731
                           f'color: white; font-size: 12px; font-weight: 600">{ic(i, 19, stroke=2)}{t}</span>')
    first = row(0, 9.3, MX, "tendr-pr-2624", lulworkr() + W.spill("PR #2624 gemergt", "--color-success") + W.spill("aufräumbar", "--color-success"),
                dots("18 von 18 laufen", 'RAM <b style="color: var(--color-ink-muted)">5,1 GB</b>'), "vor 4 Wo.")
    swiped = (f'<div style="position: relative; overflow: hidden"><div style="transform: translateX(-92px); background: var(--color-surface-raised)">{first}</div>'
              f'<div style="position: absolute; top: 0; bottom: 0; right: 0; display: flex">{act("var(--color-danger)", "trash", "Abbauen …")}</div></div>')
    second = row(1, 0.1, MX, "haccp-local", W.tool_pill("manual").replace("von Hand", "compose") + W.spill("Ordner fehlt", "--color-status-waiting") + W.spill("aufräumbar", "--color-success"),
                 dots("2 Container, alle gestoppt", f'<span style="{MONO}">~/projects/haccp/.docker</span>'), "vor 9 Tagen")
    vols = [row(0, 23.9, MX, "182 anonyme Volumes", W.spill("ungenutzt", "--color-ink-muted") + W.spill("aufräumbar", "--color-success"),
                "an keinem Container – von gelöschten Containern übrig", mono=False),
            row(1, 0.33, MX, "bpg_mongo_data", W.spill("ungenutzt", "--color-ink-muted"),
                '<span style="color: var(--color-status-waiting)">benannt – die Daten gehen beim Entfernen verloren</span>')]
    sub = ('<span style="color: var(--color-success); font-weight: 500">14 aufräumbar</span> · PR gemergt, gestoppt, ungenutzt oder dangling')
    return (summary(sub) + bulk_btn(14, "61,6 GB") + docker_chips("tidy")
            + section("Stacks", "2 aufräumbar") + SG.group([swiped, second])
            + section("Volumes", "183 · <b style=\"color: var(--color-ink)\">24,2 GB</b>") + SG.group(vols))


def docker_off_body():
    off = W.card(
        f'<div style="display: grid; gap: 8px">'
        f'<div style="display: flex; align-items: center; gap: 12px"><span style="width: 36px; height: 36px; border-radius: var(--radius-md); background: {wash("--color-ink-dim", 16)}; '
        f'color: var(--color-ink-muted); display: inline-flex; align-items: center; justify-content: center; flex: none">{ic("box", 18)}</span>'
        f'<b style="font-size: var(--text-title); font-weight: 600">Docker läuft nicht</b></div>'
        f'<span style="font-size: 14px; {MUTED}">Auf MacBook-Pro16 ist Docker installiert, aber nicht gestartet. Hollr startet es nicht selbst – starte Docker (Desktop) und prüfe dann neu.</span>'
        f'<span style="{MONO}; font-size: 11.5px; {DIM}; line-height: 1.45">Cannot connect to the Docker daemon at unix:///Users/martin/.docker/run/docker.sock. Is the docker daemon running?</span>'
        f'<span style="margin-top: 4px">{btn("Neu prüfen", "secondary", "refresh")}</span></div>', "padding: 16px")
    return off


def sheet(top_, icon, tone, title, who, inner, footer):
    return WI.sheet(top_, icon, tone, title, who, inner, footer)


def free_line(text, extra=""):
    return (f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 14px; font-size: 13.5px; {MUTED}">{ic("drive", 15)}'
            f'{text}{extra}</div>')


def warn_box(text, tone="--color-status-waiting", icon="alert"):
    return (f'<div style="display: flex; gap: 8px; margin-top: 12px; padding: 10px 12px; border-radius: var(--radius-row); font-size: 13.5px; font-weight: 550; '
            f'color: var({tone}); background: {wash(tone, 9)}; box-shadow: inset 0 0 0 1px {wash(tone, 30)}"><span style="flex: none; margin-top: 2px">{ic(icon, 14)}</span><span>{text}</span></div>')


def quiet_box(text, icon):
    return (f'<div style="display: flex; gap: 8px; margin-top: 10px; padding: 10px 12px; border-radius: var(--radius-row); font-size: 13px; {MUTED}; '
            f'box-shadow: inset 0 0 0 1px var(--color-border)"><span style="flex: none; margin-top: 2px">{ic(icon, 14)}</span><span>{text}</span></div>')


def stack_sheet():
    apps = ["backoffice", "worker", "app", "shop", "public-api", "portal-api", "tackline-api", "render", "mailpit", "minio", "… 8 weitere"]
    lst = "".join(f'<span style="{MONO}; font-size: 11.5px; padding: 2px 7px; border-radius: 6px; background: var(--color-wash)">{a}</span>' for a in apps)
    inner = (f'<div style="font-size: 12.5px; {MUTED}; margin-top: -4px">Testserver von lul-workr · <span style="color: var(--color-status-waiting)">PR #3809 offen</span></div>'
             f'<p style="margin: 10px 0 0; {MUTED}">lul-workr räumt den ganzen Stack mit seinem eigenen Abbau ab: alle Apps, die Datenbank, Redis, Postfach und Dateispeicher. '
             f'Die Testdaten sind danach weg; ein neuer Deploy baut alles frisch.</p>'
             + warn_box("PR #3809 ist noch offen – nur nach Bestätigung abbauen.")
             + f'<div style="display: flex; flex-wrap: wrap; gap: 5px; margin-top: 12px; padding: 10px 12px; border-radius: var(--radius-row); background: var(--color-field)">{lst}</div>'
             + free_line(f'Wird frei: <b style="color: var(--color-ink); {MONO}; font-size: 13px">1,2 GB</b>', f'<span style="{DIM}">· 4,8 GB RAM</span>'))
    foot = WI.big_btn("Trotzdem abbauen", "danger", "trash") + WI.big_btn("Abbrechen", "secondary") + WI.cmd("yarn workr:destroy --pr 3809 --yes")
    return sheet(170, "trash", "--color-danger", "Stack tendr-pr-3809 abbauen?", "", inner, foot)


def bulk_sheet():
    items = [("tendr-pr-2624", "PR #2624 gemergt", "9,3 GB", True), ("Build-Cache", "nicht in Benutzung", "34,4 GB", False),
             ("182 anonyme Volumes", "anonym, an keinem Container", "23,9 GB", False), ("lul-workr-sandbox:1.0.9-node24", "alte Version", "2,1 GB", True),
             ("<none>:<none>", "ohne Namen", "1,4 GB", True), ("haccp-local", "Ordner fehlt", "102 MB", True)]
    lines = []
    for i, (n, why, s, mono) in enumerate(items):
        lines.append(f'<div style="display: flex; align-items: center; gap: 10px; padding: 7px 0; {SG.sep(i)}">'
                     f'{ic("check", 14, "var(--color-success)", 2.2)}<span style="flex: 1; min-width: 0; display: grid">'
                     f'<span style="{MONO if mono else ""}; font-size: 12.5px; {ELL}">{n}</span><span style="font-size: 11.5px; {DIM}">{why}</span></span>'
                     f'<span style="{MONO}; font-size: 12.5px; font-weight: 600; flex: none">{s}</span></div>')
    lines.append(f'<div style="font-size: 12.5px; {MUTED}; padding: 6px 0 2px; box-shadow: inset 0 1px 0 var(--color-border)">+ 8 weitere</div>')
    inner = (f'<p style="margin: 6px 0 10px; {MUTED}; font-size: 13.5px">Nur mit Dockers eigenen Befehlen, nichts mit Gewalt: was ein Container inzwischen braucht, '
             f'lehnt Hollr ab. Läuft im Hintergrund, die Zeilen zeigen den Stand.</p>'
             f'<div style="padding: 2px 12px; border-radius: var(--radius-row); background: var(--color-surface-raised)">{"".join(lines)}</div>'
             + free_line(f'Wird frei: <b style="color: var(--color-ink); {MONO}; font-size: 13px">61,6 GB</b>'))
    foot = WI.big_btn("14 entfernen", "primary", "trash") + WI.big_btn("Abbrechen", "secondary") + WI.cmd("lul-workr / compose down · docker builder prune · docker volume rm · …")
    return sheet(90, "trash", "--color-danger", "14 Einträge entfernen?", "", inner, foot)


# ---------------------------------------------------------------- Caches + Mole (MacBook-Pro16)

CMX = 1.4
CACHES = [
    ("yarn", 1.36, "yarn cache clean --mirror", "~/.yarn/berry/cache", "lädt beim nächsten Install neu", None),
    ("Cargo-Registry", 1.0, None, "~/.cargo/registry", "cargo-cache ist nicht installiert – nur angezeigt", None),
    ("Homebrew", 0.74, "brew cleanup -s", "~/Library/Caches/Homebrew", "alte Downloads und Versionen", "running"),
    ("bun", 0.27, "bun pm cache rm", "~/.bun/install/cache", "lädt beim nächsten Install neu", None),
]


def cache_rows():
    out = []
    for i, (name, gb, cmd, path, note, state) in enumerate(CACHES):
        pills = W.spill("nur anzeigen", "--color-ink-dim") if not cmd else ""
        meta = dots(f'<span style="{MONO}">{path}</span>', note)
        cmd_line = f'<span style="{MONO}; color: var(--color-ink-muted)">{cmd}</span>' if cmd else ""
        out.append(row(i, gb, CMX, name, pills, meta, var=CACHE, mono=False, state=state, since="seit 40 s", running="wird geleert …", meta2=cmd_line))
    return out


def mole_head(sub):
    return (f'<div style="display: flex; align-items: center; gap: 9px; margin: 22px 4px 8px">'
            f'<span style="width: 22px; height: 22px; border-radius: 6px; display: inline-flex; align-items: center; justify-content: center; font-size: 13px; background: {wash(CACHE, 18)}">🐹</span>'
            f'<span style="font-size: 16px; font-weight: 600">Mole</span><span style="font-size: 12px; {DIM}">{sub}</span></div>')


def mole_sub(title, cmd, right):
    return (f'<div style="display: flex; align-items: center; gap: 8px; margin: 12px 4px 8px"><span style="font-size: 14px; font-weight: 600">{title}</span>'
            f'<span style="{MONO}; font-size: 11px; {DIM}">{cmd}</span><span style="flex: 1"></span><span style="font-size: 12px; {MUTED}; white-space: nowrap">{right}</span></div>')


def action_btn(text):
    return (f'<div style="display: flex; align-items: center; justify-content: center; gap: 7px; height: 40px; margin-top: 8px; border-radius: var(--radius-row); '
            f'background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border-strong); font-size: 14px; font-weight: 550">{ic("trash", 15)}{text}</div>')


PURGE = [("~/projects/tendr/node_modules", "node_modules", "deps", 1.9), ("~/projects/bpg/vendor", "vendor", "deps", 0.62),
         ("~/projects/hollr/desktop/src-tauri/target", "target", "build", 2.8)]


def kind_pill(kind):
    return W.spill("Abhängigkeiten", "--color-status-waiting") if kind == "deps" else W.spill("Build-Ausgabe", DOCKER)


def mole_section():
    purge = [row(i, s, 2.8, n, kind_pill(k), f'<span style="{MONO}">{p[: -len(n) - 1]}</span>', var=CACHE) for i, (p, n, k, s) in enumerate(PURGE)]
    groups = [("App-Caches", 41, 1.2), ("Browser-Caches", 6, 0.84), ("Logs", 18, 0.21), ("Papierkorb", 12, 0.46)]
    clean = [row(i, s, 2.8, n, "", f"{c} Einträge", var=CACHE, mono=False) for i, (n, c, s) in enumerate(groups)]
    return (mole_head("Mole 1.75.0 · Vorschau vor 3 Min.")
            + mole_sub("Projekt-Artefakte", "mo purge --dry-run", f'3 · <b style="color: var(--color-ink); {MONO}">5,3 GB</b>')
            + SG.group(purge) + action_btn("Alle mit Mole entfernen …")
            + mole_sub("Caches, Logs, Papierkorb", "mo clean --dry-run", f'ohne Systemteile · <b style="color: var(--color-ink); {MONO}">2,7 GB</b>')
            + SG.group(clean))


def caches_body():
    sub = ('4 Caches · <b style="color: var(--color-ink); font-weight: 600">3,4 GB</b> · <span style="color: var(--color-success)">2,4 GB leerbar</span> · '
           'geleert nur mit dem eigenen Befehl des Werkzeugs')
    chips_ = chip_row([("alle", "Alle", 4, None, None), ("tidy", "Leerbar", 3, "check-circle", "--color-success")], "alle")
    return summary(sub) + running_banner(1) + chips_ + section("Caches", '<span style="color: var(--color-success)">2,4 GB leerbar</span>') + SG.group(cache_rows()) + mole_section()


def mole_body():
    """scrolled down to Mole"""
    return mole_section().replace("margin: 22px 4px 8px", "margin: 0 4px 8px", 1) + (
        f'<div style="display: grid; gap: 4px; margin: 10px 4px 0; font-size: 12px; {MUTED}">'
        f'<span style="color: var(--color-status-waiting)">Der Papierkorb wird geleert (12 Einträge)</span>'
        f'<span>Systemweite Caches lässt Mole aus – sie bräuchten Administrator-Rechte, Hollr ruft Mole nie mit sudo auf.</span></div>')


def cache_sheet():
    inner = (f'<p style="margin: 6px 0 12px; {MUTED}">Hollr ruft den eigenen Befehl des Werkzeugs auf, nichts sonst wird gelöscht – lädt beim nächsten Install neu.</p>'
             f'<div style="padding: 10px 12px; border-radius: var(--radius-row); background: var(--color-field); {MONO}; font-size: 12.5px">$ yarn cache clean --mirror</div>'
             + free_line(f'Wird frei: bis <b style="color: var(--color-ink); {MONO}; font-size: 13px">1,4 GB</b>',
                         f'<span style="{DIM}">· läuft im Hintergrund, die Zeile zeigt den Stand</span>'))
    foot = WI.big_btn("Leeren", "primary", "trash") + WI.big_btn("Abbrechen", "secondary")
    return sheet(430, "folder", CACHE, "yarn-Cache leeren?", "~/.yarn/berry/cache · 1,4 GB", inner, foot)


def mole_sheet():
    lines = "".join(f'<div style="display: flex; align-items: center; gap: 8px; min-height: 32px; {SG.sep(i)}"><span style="flex: 1; min-width: 0; {MONO}; font-size: 12px; {ELL}">{p}</span>'
                    f'{kind_pill(k)}<span style="width: 58px; text-align: right; {MONO}; font-size: 12px; font-weight: 600">{g(s)}</span></div>' for i, (p, n, k, s) in enumerate(PURGE))
    inner = (f'<p style="margin: 6px 0 10px; {MUTED}; font-size: 13.5px">Genau diese Liste aus Moles Vorschau. Findet Mole beim Lauf etwas Neues dazu, bricht Hollr ab und zeigt die neue Vorschau. '
             f'Abhängigkeiten brauchen einen Download, Build-Ausgabe baut sich offline neu.</p>'
             f'<div style="padding: 4px 12px; border-radius: var(--radius-row); background: var(--color-surface-raised)">{lines}</div>'
             + warn_box("Endgültig – Mole löscht sie direkt, ohne Papierkorb und ohne Rückgängig.")
             + free_line(f'Wird frei: <b style="color: var(--color-ink); {MONO}; font-size: 13px">5,3 GB</b>',
                         f'<span style="{DIM}">· Abhängigkeiten 2,5 GB (Download) · Build-Ausgabe 2,8 GB</span>'))
    foot = WI.big_btn("3 endgültig entfernen", "danger", "trash") + WI.big_btn("Abbrechen", "secondary") + WI.cmd("mo purge --yes")
    return sheet(150, "trash", "--color-danger", "3 Projekt-Artefakte mit Mole entfernen?", "", inner, foot)


# ---------------------------------------------------------------- Worktrees as a tab

def worktrees_body():
    return (summary(WI.SUB) + WI.bulk_btn() + WI.chips().replace("margin: 14px -16px 0", "margin: 12px -16px 0", 1) + WI.tendr_block(4))


# ---------------------------------------------------------------- page

def write(name, frames, title):
    path = os.path.normpath(os.path.join(HERE, "..", "..", "pages", name))
    html = K.page(frames, title)
    if os.path.exists(path):
        old = open(path).read()
        ids = dict(re.findall(r'<main data-artboard="([^"]*)"[^>]*?data-node-id="([^"]*)"', old))
        for t, nid in ids.items():
            html = html.replace(f'<main data-artboard="{t}"', f'<main data-artboard="{t}" data-node-id="{nid}"', 1)
    open(path, "w").write(html)
    print("wrote", path, len(html.encode()))


if __name__ == "__main__":
    workr = lambda tab: shell("workr", WORKR, tab, WORKR_SIZES)  # noqa: E731
    mac = lambda tab, busy=False: shell("MacBook-Pro16", MAC, tab, MAC_SIZES, busy)  # noqa: E731
    all_top = scope(None) + disk_all([(m[0] if m[0] != "workr · /" else "workr", m[1], m[2], m[3]) for m in
                                      [("MacBook-Pro16",) + MAC[1:], WORKR, MAC14]]) + tabs("docker", {"wt": "39,4 GB", "docker": "92,4 GB", "caches": "18,9 GB"})
    write("next-cleanup-iphone.html", [
        phone("Aufräumen · Worktrees · MacBook-Pro16", mac("wt"), worktrees_body()),
        phone("Aufräumen · Docker · workr", workr("docker"), docker_body()),
        phone("Aufräumen · Docker · Wischen: Abbauen", workr("docker"), docker_swipe_body()),
        phone("Aufräumen · Docker · Stack abbauen (PR offen)", workr("docker"), docker_body(), overlay=stack_sheet()),
        phone("Aufräumen · Docker · Aufräumbare entfernen", workr("docker"), docker_body(), overlay=bulk_sheet()),
        phone("Aufräumen · Docker · läuft und fehlgeschlagen", workr("docker"), docker_body(jobs=True)),
        phone("Aufräumen · Docker läuft nicht", shell("MacBook-Pro16", (MAC[0], MAC[1], MAC[2], [MAC[3][0], (DOCKER, "Docker", 0, 0), MAC[3][2]]),
                                                       "docker", {"wt": "12,4 GB", "caches": "3,4 GB"}), docker_off_body()),
        phone("Aufräumen · Docker · Alle Rechner", all_top, docker_body()),
        phone("Aufräumen · Caches · MacBook-Pro16", mac("caches"), caches_body()),
        phone("Aufräumen · Caches · leeren bestätigen", mac("caches"), caches_body(), overlay=cache_sheet()),
        phone("Aufräumen · Caches · Mole", mac("caches", busy=True), mole_body()),
        phone("Aufräumen · Mole · Projekt-Artefakte entfernen", mac("caches"), mole_body(), overlay=mole_sheet()),
        phone("Aufräumen · Docker · workr · hell", workr("docker"), docker_body(), theme="hollr-next-light"),
    ], "Aufräumen · iPhone")
