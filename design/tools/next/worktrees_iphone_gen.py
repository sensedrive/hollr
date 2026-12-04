"""Hollr Next – „Worktrees & Speicher“ on the iPhone (pages/next-worktrees-iphone.html).

The desktop page (next-worktrees.html, worktrees_gen.py) on a 390 pt screen, reached from Mehr › „Worktrees & Speicher“
(iPad and Mac: Einstellungen). Same data, same rules (desktop worktrees.ts): the machine pills on top (Alle · one
machine, like Läufe & Grills on the iPhone), the volume card, filter chips (Alle · Aufräumbar · per tool), the repos by
size with the Hauptordner row first and the worktrees below – each row: branch and size, tool and status pills with the
size bar, the folder and its age.

Actions per row: swipe left (Space öffnen · Entfernen) or hold (context menu). Nothing goes by itself: „Entfernen“ opens
a sheet that asks the server what would be lost; nothing lost → one button. Work only here → listed, and „Mit Verlust
entfernen …“ asks a second time before the app sends `force`. „Aufräumbare entfernen“ lists every one first. A server
without the `worktrees` command (older Hollr) answers not_allowed: the page says so and links to Werkzeuge.
"""
import sys

sys.path.insert(0, "/Users/martin/projects/hollr/design/tools/next")
from next_kit import *  # noqa
import next_kit as K
import start_gen as SG
import worktrees_gen as W

MONO, DIM, MUTED, ELL = SG.MONO, SG.DIM, SG.MUTED, SG.ELL
wash, gb, HEAVY = SG.wash, W.gb, W.HEAVY
K.ICONS["sort"] = "M3 7h12M3 12h8M3 17h4M17 4v16M14 17l3 3 3-3"
K.ICONS["drive"] = W.K.ICONS["drive"]
TIDY_N, TIDY_MB = W.TIDY_N, W.TIDY_MB
MAX = W.MAX


# ---------------------------------------------------------------- chrome

def navrow(right=""):
    return (f'<div style="display: flex; align-items: center; height: 44px; padding: 0 8px 0 6px; flex: none">'
            f'<span style="display: inline-flex; align-items: center; gap: 2px; color: var(--color-brand); font-size: 17px">{ic("chevron-left", 24, stroke=2.2)}Mehr</span>'
            f'<span style="flex: 1"></span><span style="display: inline-flex; gap: 2px">{right}</span></div>')


def tbtn(icon, color="var(--color-brand)"):
    return (f'<span style="width: 40px; height: 40px; display: inline-flex; align-items: center; justify-content: center; color: {color}">'
            f'{ic(icon, 21, stroke=2)}</span>')


def phone(name, body, theme="hollr-next", overlay="", sub=""):
    head = (f'<div style="padding: 0 16px 8px; flex: none">'
            f'<h1 style="margin: 0; font-size: var(--text-display); line-height: var(--leading-display); letter-spacing: var(--tracking-display); font-weight: 700">Worktrees</h1>'
            + (f'<div style="margin-top: 2px; font-size: 13px; {MUTED}; {ELL}">{sub}</div>' if sub else "") + '</div>')
    return (
        f'<main data-artboard="iPhone · {name}" data-design-system="{theme}" style="position: relative; display: flex; flex-direction: column; box-sizing: border-box; '
        'width: 390px; height: 844px; overflow: hidden; background: var(--color-surface); color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body)">\n'
        f'{K.statusbar()}{navrow(tbtn("sort") + tbtn("refresh"))}{head}\n'
        f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: 0 16px 100px">{body}</div>\n'
        f'{K.tabbar("more", 3)}{overlay}</main>\n'
    )


MACHINES = ["MacBook-Pro16", "workr", "MacBook-Pro14"]


def scope(sel="MacBook-Pro16"):
    def p(label, on):
        st = ("background: var(--color-brand); color: var(--color-on-brand)" if on else f"background: var(--color-field); {MUTED}")
        return (f'<span style="flex: none; display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 12px; border-radius: var(--radius-pill); '
                f'font-size: var(--text-note); font-weight: 550; {st}">{label}</span>')
    return ('<div style="display: flex; gap: 6px; margin: 0 -16px 12px; padding: 0 16px; overflow: hidden">'
            + p("Alle", sel is None) + "".join(p(m, m == sel) for m in MACHINES) + '</div>')


def chips(sel="alle", counts=None):
    tools = [("herdr", 12), ("Sandcastle", 8, "castle"), ("orca", 3), ("buzz", 3), ("Codex", 1), ("von Hand", 4)]
    a, t = counts or (31, TIDY_N)
    out = [W.chip("Alle", a, sel == "alle"), W.chip("Aufräumbar", t, sel == "tidy", "check-circle", "--color-success"),
           '<span style="width: 1px; height: 18px; background: var(--color-border-strong); flex: none; margin: 0 2px"></span>']
    out += [W.chip(x[0], x[1], sel == x[0], x[2] if len(x) > 2 else None) for x in tools]
    return f'<div style="display: flex; align-items: center; gap: 6px; margin: 14px -16px 0; padding: 0 16px; overflow: hidden">{"".join(out)}</div>'


# ---------------------------------------------------------------- the volume card (phone)

def disk(scanning=None, wt=W.WT_GB, tidy_gb=TIDY_MB / 1024, main=W.MAIN_GB, build=W.BUILD_GB):
    total, free = W.DISK_TOTAL, W.DISK_FREE
    used = total - free
    BW = 358 - 28
    px = lambda g: round(BW * g / total)  # noqa: E731
    seg = lambda w, bg: f'<span style="width: {w}px; flex: none; {bg}"></span>'  # noqa: E731
    stripe = lambda v: f"background: repeating-linear-gradient(135deg, var({v}) 0 3px, color-mix(in srgb, var({v}) 40%, transparent) 3px 6px)"  # noqa: E731
    bar = ('<div style="display: flex; height: 10px; border-radius: 6px; overflow: hidden; background: var(--color-wash); margin-top: 10px">'
           + seg(px(wt) - px(tidy_gb), f"background: var({HEAVY})") + seg(px(tidy_gb), stripe(HEAVY))
           + seg(px(build), stripe("--color-hue-blue")) + seg(px(main) - px(build), "background: var(--color-hue-blue)")
           + seg(px(used) - px(wt) - px(main), "background: color-mix(in srgb, var(--color-ink-dim) 55%, transparent)") + '</div>')
    f = lambda g: f"{g:.1f} GB".replace(".", ",")  # noqa: E731
    if scanning:
        done, n = scanning
        status = (f'<div style="display: flex; align-items: center; gap: 7px; margin-top: 8px; font-size: 12px; color: var(--color-status-working)">'
                  f'{SG.dot("working", 6, True)}<span style="flex: 1">Größen werden berechnet … {done} von {n}</span>'
                  f'<span style="display: block; width: 70px; height: 3px; border-radius: 3px; background: var(--color-wash); overflow: hidden">'
                  f'<span style="display: block; width: {round(100 * done / n)}%; height: 100%; background: var(--color-status-working)"></span></span></div>')
    else:
        status = ""
    leg = lambda v, l, x, s=False: W.legend(v, l, x, s)  # noqa: E731
    legend = (f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px 12px; margin-top: 10px; font-size: 12px; {MUTED}">'
              f'{leg(HEAVY, "Worktrees", f(wt))}{leg(HEAVY, "aufräumbar", f(tidy_gb), True)}'
              f'{leg("--color-hue-blue", "Hauptordner", f(main))}{leg("--color-hue-blue", "Build-Ordner", f(build), True)}'
              f'{leg("--color-ink-dim", "Rest", f(used - wt - main))}{leg("--color-wash", "frei", f(free))}</div>')
    at = "" if scanning else f'<span style="font-size: 12px; {DIM}; white-space: nowrap">vor 4 Min.</span>'
    head = (f'<div style="display: flex; align-items: baseline; gap: 8px"><span style="flex: 1; font-size: var(--text-title); font-weight: 600; letter-spacing: -0.2px">'
            f'Worktrees belegen {"bisher " if scanning else ""}{f(wt)}</span>{at}</div>'
            f'<div style="margin-top: 2px; font-size: 13px; {MUTED}">Macintosh HD · <b style="color: var(--color-ink); font-weight: 600">{f(free)} frei</b> von {f(total)}</div>')
    return W.card(head + status + bar + legend, "padding: 14px 14px 12px")


def bulk_btn(n=TIDY_N, mb=TIDY_MB):
    return (f'<div style="display: flex; align-items: center; gap: 10px; margin-top: 10px; padding: 0 12px 0 14px; height: 46px; border-radius: var(--radius-lg); '
            f'background: {wash("--color-success", 10)}; box-shadow: inset 0 0 0 1px {wash("--color-success", 28)}">'
            f'<span style="color: var(--color-success); display: inline-flex">{ic("check-circle", 17)}</span>'
            f'<span style="flex: 1; font-size: 14px"><b style="font-weight: 600">{n} aufräumbar</b> <span style="{MUTED}">· {gb(mb)} frei</span></span>'
            f'<span style="font-size: 14px; font-weight: 600; color: var(--color-brand)">Entfernen …</span></div>')


# ---------------------------------------------------------------- rows

def sizebar(mb, heavy, w=56, pending=False):
    if pending or not mb:
        return f'<span style="display: block; width: {w}px; height: 4px; border-radius: 4px; background: var(--color-wash); flex: none"></span>'
    full = max(3, round(w * mb / MAX))
    hv = round(full * heavy / mb)
    return (f'<span style="display: flex; width: {w}px; height: 4px; border-radius: 4px; background: var(--color-wash); overflow: hidden; flex: none">'
            f'<span style="width: {hv}px; background: var({HEAVY})"></span><span style="width: {full - hv}px; background: color-mix(in srgb, var(--color-ink-dim) 70%, transparent)"></span></span>')


def row(w, i, pending=False, lift=False):
    branch, tool, mb, heavy, age, ps, path = w
    gone = "verwaist" in ps
    if gone:
        size = f'<span style="{DIM}">—</span>'
    elif pending:
        size = '<span style="display: inline-block; width: 44px; height: 11px; border-radius: 4px; background: var(--color-wash)"></span>'
    else:
        size = gb(mb)
    used = next((p[8:] for p in ps if p.startswith("benutzt:")), None)
    third = (f'<span style="color: var(--color-danger)">Ordner fehlt</span>' if gone
             else f'Space „{used}“' if used else f'<span style="{MONO}">{path}</span>')
    bg = "background: var(--color-surface-raised);" if lift else ""
    return (f'<div style="display: flex; gap: 12px; padding: 10px 14px; {SG.sep(i)} {bg}">'
            f'<div style="flex: 1; min-width: 0; display: grid; gap: 5px">'
            f'<span style="{MONO}; font-size: 13.5px; font-weight: 550; {ELL}">{branch}</span>'
            f'<span style="display: flex; flex-wrap: wrap; gap: 4px 5px">{W.tool_pill(tool)}{W.pills(ps)}</span>'
            f'<span style="font-size: 11.5px; {DIM}; {ELL}">{third}</span></div>'
            f'<div style="flex: none; display: grid; justify-items: end; align-content: start; gap: 7px; padding-top: 1px">'
            f'<span style="{MONO}; font-size: 13px; font-weight: 600; white-space: nowrap">{size}</span>'
            f'{sizebar(mb, heavy, pending=pending or gone)}'
            f'<span style="font-size: 11.5px; {DIM}; white-space: nowrap">{age}</span></div></div>')


def main_row(name):
    path, mb = next((r[1], r[2]) for r in W.REPOS if r[0] == name)
    dirs = W.MAIN_HEAVY.get(name, [])[:2]
    hv = sum(d[1] for d in W.MAIN_HEAVY.get(name, []))
    full = min(56, max(3, round(56 * mb / MAX)))
    h = round(full * hv / mb)
    bar = (f'<span style="display: flex; width: 56px; height: 4px; border-radius: 4px; background: var(--color-wash); overflow: hidden; flex: none">'
           f'<span style="width: {h}px; background: var({HEAVY})"></span><span style="width: {full - h}px; background: var(--color-hue-blue)"></span></span>')
    ds = "".join(f'<span style="display: inline-flex; align-items: center; gap: 5px; white-space: nowrap"><span style="color: var({HEAVY})">●</span>'
                 f'<span style="{MONO}; font-size: 11.5px">{p}</span><b style="color: var(--color-ink); {MONO}; font-size: 11.5px">{gb(s)}</b></span>' for p, s in dirs)
    kinds = []
    for p, _ in dirs:
        k = p.split("/")[-1]
        if k in W.BACK and f"{k} – {W.BACK[k]}" not in kinds:
            kinds.append(f"{k} – {W.BACK[k]}")
    return (f'<div style="display: grid; gap: 4px; padding: 10px 14px; background: {wash("--color-hue-blue", 6)}">'
            f'<div style="display: flex; align-items: baseline; gap: 10px"><span style="flex: 1; font-size: 13.5px; font-weight: 600">Hauptordner</span>'
            f'<span style="{MONO}; font-size: 13px; font-weight: 600">{gb(mb)}</span></div>'
            f'<div style="display: flex; align-items: center; gap: 8px"><span style="flex: 1; {MONO}; font-size: 11.5px; {DIM}">{path}</span>{bar}</div>'
            f'<div style="display: flex; flex-wrap: wrap; gap: 2px 12px; font-size: 12px; {MUTED}">{ds}</div>'
            f'<div style="font-size: 11.5px; {DIM}">Build-Ordner, kommen wieder: {" · ".join(kinds)}</div></div>')


def fold(n, mb, i, label="weitere Worktrees"):
    return (f'<div style="display: flex; align-items: center; gap: 10px; height: 42px; padding: 0 14px; {SG.sep(i)} font-size: 13px; {MUTED}">'
            f'<span style="flex: 1">{n} {label}</span><span style="{MONO}; font-size: 12px">{gb(mb)}</span>{ic("chevron-down", 14)}</div>')


def rhead(name, n, mb, tidy_n, pending=False, top=18):
    t = f'<span style="color: var(--color-success)">{tidy_n} aufräumbar</span> · ' if tidy_n else ""
    n = f"{n} Worktrees" if not tidy_n else n
    return (f'<div style="display: flex; align-items: center; gap: 8px; margin: {top}px 4px 8px">'
            f'<span style="width: 3px; height: 15px; border-radius: 2px; background: var({SG.hue(name)}); flex: none"></span>'
            f'<span style="font-size: 16px; font-weight: 600">{name}</span><span style="flex: 1"></span>'
            f'<span style="font-size: 12px; {MUTED}; white-space: nowrap">{t}{n} · {"bisher " if pending else ""}<b style="color: var(--color-ink); font-weight: 600">{gb(mb)}</b></span></div>')


def tendr_block(limit=4, pending_from=None, main=True, lift=None):
    name, _, _, rows, more = W.REPOS[0]
    total = sum(w[2] for w in rows) + more[1]
    if pending_from is not None:
        total = sum(w[2] for w in rows[:pending_from])
    tn = sum(1 for w in rows if W.tidy(w[5])) + 4
    body = [main_row(name)] if main else []
    for j, w in enumerate(rows[:limit]):
        body.append(row(w, len(body), pending=pending_from is not None and j >= pending_from, lift=lift == w[0]))
    return rhead(name, len(rows) + more[0], total, tn, pending_from is not None) + SG.group(body)


SUB = "31 Worktrees in 3 Repos · von herdr, Sandcastle, orca, buzz, Codex und von Hand"


def list_body():
    return scope() + disk() + bulk_btn() + chips() + tendr_block(4)


# ---------------------------------------------------------------- row actions

def swipe_body(swiped=True):
    """filter Aufräumbar, the first one swiped open"""
    name, _, _, rows, more = W.REPOS[0]
    tidy_rows = [w for w in rows if W.tidy(w[5])]
    body = []
    for w in tidy_rows[:5]:
        r = row(w, len(body))
        if swiped and w is tidy_rows[0]:
            act = lambda c, i, t: (f'<span style="width: 78px; display: grid; justify-items: center; align-content: center; gap: 4px; background: {c}; '  # noqa: E731
                                   f'color: white; font-size: 12px; font-weight: 600">{ic(i, 19, stroke=2)}{t}</span>')
            r = (f'<div style="position: relative; overflow: hidden">'
                 f'<div style="transform: translateX(-156px); background: var(--color-surface-raised)">{r}</div>'
                 f'<div style="position: absolute; top: 0; bottom: 0; right: 0; display: flex">'
                 f'{act("var(--color-brand)", "layers", "Space")}{act("var(--color-danger)", "trash", "Entfernen")}</div></div>')
        body.append(r)
    head = rhead(name, len(tidy_rows) + 4, sum(w[2] for w in tidy_rows if "verwaist" not in w[5]) + 2150, 0, top=16)
    return scope() + chips("tidy") + head + SG.group(body + [fold(4, 2150, len(body), "weitere aufräumbare")])


def menu_overlay():
    item = lambda icon, label, color="var(--color-ink)", sep=True: (  # noqa: E731
        f'<div style="display: flex; align-items: center; gap: 12px; height: 44px; padding: 0 16px; color: {color}; font-size: 16px; '
        f'{"box-shadow: inset 0 1px 0 var(--color-border);" if sep else ""}"><span style="flex: 1">{label}</span>{ic(icon, 19)}</div>')
    w = next(x for x in W.REPOS[0][3] if x[0] == "feature/queue-2026-11-27-0912")
    lifted = (f'<div style="position: absolute; left: 16px; right: 16px; top: 250px; border-radius: var(--radius-lg); overflow: hidden; '
              f'background: var(--color-surface-raised); box-shadow: var(--shadow-overlay)">{row(w, 0)}</div>')
    menu = (f'<div style="position: absolute; left: 16px; width: 250px; top: 372px; border-radius: 14px; overflow: hidden; '
            f'background: var(--color-elevated); box-shadow: var(--shadow-overlay)">'
            f'{item("layers", "Space öffnen", sep=False)}{item("copy", "Pfad kopieren")}'
            f'<div style="height: 8px; background: color-mix(in srgb, var(--color-ink) 6%, transparent)"></div>'
            f'{item("trash", "Entfernen …", "var(--color-danger)", False)}</div>')
    return (f'<div style="position: absolute; inset: 0; background: color-mix(in srgb, var(--color-surface) 55%, transparent); backdrop-filter: blur(14px)"></div>'
            + lifted + menu)


# ---------------------------------------------------------------- sheets

def sheet(top, icon, tone, title, who, inner, footer):
    tile = (f'<span style="width: 30px; height: 30px; border-radius: var(--radius-md); flex: none; display: inline-flex; align-items: center; justify-content: center; '
            f'background: {wash(tone, 14)}; color: var({tone})">{ic(icon, 15)}</span>')
    return (f'<div style="position: absolute; inset: 0; background: var(--color-scrim)"></div>'
            f'<div style="position: absolute; left: 0; right: 0; bottom: 0; top: {top}px; display: flex; flex-direction: column; background: var(--color-sidebar); '
            f'border-radius: 20px 20px 0 0; box-shadow: var(--shadow-overlay); overflow: hidden">'
            f'<span style="align-self: center; width: 36px; height: 5px; border-radius: 3px; background: var(--color-border-strong); margin-top: 6px"></span>'
            f'<div style="display: flex; align-items: center; gap: 10px; padding: 10px 12px 8px 18px">{tile}'
            f'<div style="flex: 1; min-width: 0; display: grid"><b style="font-size: var(--text-title); font-weight: 600">{title}</b>'
            + (f'<span style="{MONO}; font-size: 12px; {MUTED}; {ELL}">{who}</span>' if who else "")
            + f'</div><span style="width: 36px; height: 36px; display: inline-flex; align-items: center; justify-content: center; {MUTED}">{ic("x", 15)}</span></div>'
            f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: 4px 18px 0; font-size: 14px">{inner}</div>'
            f'<div style="display: grid; gap: 8px; padding: 12px 18px 34px; box-shadow: inset 0 1px 0 var(--color-border); background: color-mix(in srgb, var(--color-surface) 40%, transparent)">{footer}</div>'
            f'</div>')


def big_btn(text, kind, icon=None):
    st = {"danger": "background: var(--color-danger); color: white; font-weight: 600",
          "primary": "background: var(--color-brand); color: var(--color-on-brand); font-weight: 600",
          "secondary": "background: var(--color-field); color: var(--color-ink); box-shadow: inset 0 0 0 1px var(--color-border-strong)"}[kind]
    return (f'<span style="display: flex; align-items: center; justify-content: center; gap: 7px; height: 46px; border-radius: var(--radius-row); font-size: 15px; {st}">'
            f'{ic(icon, 16) if icon else ""}{text}</span>')


def switch(on):
    return (f'<span style="width: 46px; height: 28px; border-radius: 14px; flex: none; position: relative; background: {"var(--color-success)" if on else "var(--color-wash)"}">'
            f'<span style="position: absolute; top: 2px; {"right" if on else "left"}: 2px; width: 24px; height: 24px; border-radius: 50%; background: white; box-shadow: 0 1px 3px rgb(0 0 0 / 30%)"></span></span>')


def toggle_row(label, sub, on):
    return (f'<div style="display: flex; align-items: center; gap: 12px; margin-top: 12px; padding: 10px 14px; border-radius: var(--radius-row); background: var(--color-surface-raised)">'
            f'<span style="flex: 1; min-width: 0; display: grid; gap: 1px"><span style="font-size: 14px">{label}</span>'
            + (f'<span style="font-size: 12px; {DIM}">{sub}</span>' if sub else "") + f'</span>{switch(on)}</div>')


def freed(mb, heavy=None):
    h = f'<span style="{DIM}">· davon node_modules {gb(heavy)}</span>' if heavy else ""
    return (f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 14px; font-size: 13.5px; {MUTED}">{ic("drive", 15)}'
            f'Wird frei: <b style="color: var(--color-ink); {MONO}; font-size: 13px">{gb(mb)}</b>{h}</div>')


def cmd(text):
    return f'<div style="text-align: center; {MONO}; font-size: 11px; {DIM}">{text}</div>'


def remove_clean():
    inner = (f'<p style="margin: 6px 0 0; {MUTED}">Nichts geht verloren: keine ungespeicherten Dateien, jeder Commit ist gepusht oder gemergt.</p>'
             + freed(2540, 2310)
             + toggle_row('Branch <span style="font-family: var(--font-mono); font-size: 12.5px">feature/queue-2026-11-27-0912</span> auch löschen', "", True))
    foot = big_btn("Entfernen", "danger", "trash") + big_btn("Abbrechen", "secondary") + cmd("git worktree remove")
    return sheet(420, "trash", "--color-danger", "Worktree entfernen?", "feature/queue-2026-11-27-0912 · tendr", inner, foot)


LOSS_FILES = [("M", "apps/web/src/bestellung/Bestellschluss.tsx"), ("M", "apps/api/src/orders/deadline.ts"), ("??", "notes/bestellschluss-fragen.md")]
LOSS_COMMITS = [("a41c2e9", "Bestellschluss je Standort aus den Einstellungen lesen"), ("7d03b11", "Tests für die Umstellung um 14 Uhr")]


def loss_box(title, lines):
    return (f'<div style="display: grid; gap: 6px; margin-top: 10px; padding: 11px 13px; border-radius: var(--radius-row); '
            f'background: {wash("--color-status-waiting", 9)}; box-shadow: inset 0 0 0 1px {wash("--color-status-waiting", 30)}">'
            f'<div style="display: flex; align-items: center; gap: 7px; font-size: 13.5px; font-weight: 600; color: var(--color-status-waiting)">{ic("alert", 14)}{title}</div>{lines}</div>')


def remove_loss():
    fl = "".join(f'<div style="display: flex; gap: 10px; {MONO}; font-size: 12px; min-width: 0"><span style="width: 18px; flex: none; color: var(--color-status-waiting)">{k}</span>'
                 f'<span style="{ELL}; min-width: 0">{p}</span></div>' for k, p in LOSS_FILES)
    cl = "".join(f'<div style="display: flex; gap: 10px; font-size: 13px; min-width: 0"><span style="{MONO}; font-size: 12px; {DIM}; flex: none">{h}</span>'
                 f'<span style="{ELL}; min-width: 0">{s}</span></div>' for h, s in LOSS_COMMITS)
    inner = (f'<p style="margin: 6px 0 0; {MUTED}">Hier liegt Arbeit, die es nirgends sonst gibt. Nach dem Entfernen ist sie weg – git kann sie nicht zurückholen.</p>'
             + loss_box("3 ungespeicherte Dateien", fl) + loss_box("2 Commits nicht gepusht", cl) + freed(2870, 2540)
             + toggle_row('Branch <span style="font-family: var(--font-mono); font-size: 12.5px">TENDR-978-…</span> auch löschen', "Der Branch hat 2 Commits, die nur hier sind", False))
    foot = big_btn("Mit Verlust entfernen …", "danger", "trash") + big_btn("Abbrechen", "secondary") + cmd("git worktree remove --force")
    return sheet(150, "trash", "--color-danger", "Worktree entfernen?", "TENDR-978-bestellschluss-umstellen · tendr", inner, foot)


def force_alert():
    return (remove_loss() + '<div style="position: absolute; inset: 0; background: rgb(0 0 0 / 35%)"></div>'
            '<div style="position: absolute; left: 50%; top: 300px; width: 270px; margin-left: -135px; border-radius: 14px; overflow: hidden; '
            'background: var(--color-elevated); box-shadow: var(--shadow-overlay); text-align: center">'
            '<div style="padding: 18px 16px 14px"><b style="display: block; font-size: 17px; font-weight: 600">Arbeit endgültig verwerfen?</b>'
            f'<div style="margin-top: 4px; font-size: 13px; line-height: 1.35">3 ungespeicherte Dateien und 2 Commits, die es nur hier gibt, gehen verloren. git kann sie nicht zurückholen.</div></div>'
            '<div style="height: 44px; display: flex; align-items: center; justify-content: center; box-shadow: inset 0 1px 0 var(--color-border); color: var(--color-danger); font-size: 17px">Endgültig entfernen</div>'
            '<div style="height: 44px; display: flex; align-items: center; justify-content: center; box-shadow: inset 0 1px 0 var(--color-border); color: var(--color-brand); font-size: 17px; font-weight: 600">Abbrechen</div>'
            '</div>')


def bulk_sheet():
    rows = [(r[0], w) for r in W.REPOS for w in r[3] if W.tidy(w[5])]
    lines = []
    for i, (repo, w) in enumerate(rows[:5]):
        why = ("Ordner fehlt – nur git-Eintrag" if "verwaist" in w[5] else "gemergt" if "gemergt" in w[5] else "PR geschlossen")
        lines.append(f'<div style="display: flex; align-items: center; gap: 10px; padding: 7px 0; {SG.sep(i)}">'
                     f'{ic("check", 14, "var(--color-success)", 2.2)}<span style="flex: 1; min-width: 0; display: grid">'
                     f'<span style="{MONO}; font-size: 12.5px; {ELL}">{w[0]}</span><span style="font-size: 11.5px; {DIM}">{repo} · {why}</span></span>'
                     f'<span style="{MONO}; font-size: 12.5px; font-weight: 600; flex: none">{"—" if "verwaist" in w[5] else gb(w[2])}</span></div>')
    lines.append(f'<div style="font-size: 12.5px; {MUTED}; padding: 6px 0 2px; box-shadow: inset 0 1px 0 var(--color-border)">+ {TIDY_N - 5} weitere</div>')
    inner = (f'<p style="margin: 6px 0 10px; {MUTED}; font-size: 13.5px">Alle sind gemergt oder ihr PR ist geschlossen, nichts ist ungespeichert oder ungepusht, '
             f'keiner ist in einem Space offen. Hollr prüft das vor jedem einzelnen noch einmal.</p>'
             f'<div style="padding: 2px 12px; border-radius: var(--radius-row); background: var(--color-surface-raised)">{"".join(lines)}</div>'
             + freed(TIDY_MB) + toggle_row("Branches mitlöschen", "Ihre Commits sind gepusht oder gemergt", True))
    foot = big_btn(f"{TIDY_N} entfernen", "primary", "trash") + big_btn("Abbrechen", "secondary") + cmd("git worktree remove · git worktree prune")
    return sheet(70, "trash", "--color-brand", f"{TIDY_N} aufräumbare Worktrees entfernen?", "", inner, foot)


# ---------------------------------------------------------------- states

def too_old():
    card_ = W.card(
        f'<div style="display: grid; justify-items: center; gap: 10px; text-align: center; padding: 10px 6px 4px">'
        f'<span style="width: 44px; height: 44px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; '
        f'background: {wash("--color-status-waiting", 14)}; color: var(--color-status-waiting)">{ic("alert", 20)}</span>'
        f'<b style="font-size: var(--text-title); font-weight: 600">Hollr ist dort zu alt</b>'
        f'<span style="font-size: 14px; {MUTED}">Hollr auf diesem Rechner ist zu alt für die Worktree-Übersicht. '
        f'Aktualisiere Hollr auf MacBook-Pro14, dann erscheinen seine Worktrees hier.</span>'
        f'<span style="margin-top: 4px">{btn("Hollr aktualisieren …", "primary", "download")}</span></div>')
    return scope("MacBook-Pro14") + card_


def scanning_body():
    return scope() + disk(scanning=(4, 31), wt=11.0, tidy_gb=4.4) + chips() + tendr_block(5, pending_from=2, main=False)


MACHINE_DATA = W.MACHINE_DATA


def machine(m, i, open_repo=None):
    name, lbl, total, free, wt, main, tidy_gb, repos = m
    f = lambda g: f"{g:.1f} GB".replace(".", ",")  # noqa: E731
    BW = 358
    bar = (f'<span style="display: flex; height: 6px; border-radius: 4px; overflow: hidden; background: var(--color-wash); margin: 6px 4px 10px">'
           f'<span style="width: {round(BW * wt / total)}px; background: var({HEAVY})"></span>'
           f'<span style="width: {round(BW * main / total)}px; background: var(--color-hue-blue)"></span>'
           f'<span style="width: {round(BW * (total - free - wt - main) / total)}px; background: color-mix(in srgb, var(--color-ink-dim) 55%, transparent)"></span></span>')
    low = free / total < 0.15
    fr = f'<b style="color: {"var(--color-status-waiting)" if low else "var(--color-ink)"}; font-weight: 600">{f(free)} frei</b>'
    head = (f'<div style="display: flex; align-items: center; gap: 8px; margin: {6 if i == 0 else 20}px 4px 0">'
            f'{SG.dot("live", 7)}<span style="font-size: 16px; font-weight: 600">{name}</span><span style="flex: 1"></span>'
            f'<span style="font-size: 12px; {MUTED}; white-space: nowrap">Worktrees <b style="color: var(--color-ink); font-weight: 600">{f(wt)}</b> · {fr}</span></div>' + bar)
    rws = []
    for j, (rn, n, mb, tn) in enumerate(repos):
        opened = rn == open_repo
        t = f'<span style="color: var(--color-success)">{tn} aufräumbar</span>' if tn else f'<span style="{DIM}">nichts aufräumbar</span>'
        rws.append(f'<div style="display: flex; align-items: center; gap: 10px; height: 52px; padding: 0 12px 0 14px; {SG.sep(len(rws))}">'
                   f'<span style="width: 3px; height: 15px; border-radius: 2px; background: var({SG.hue(rn)}); flex: none"></span>'
                   f'<span style="flex: 1; min-width: 0; display: grid"><span style="font-size: 14.5px; font-weight: 550; {ELL}">{rn}</span>'
                   f'<span style="font-size: 12px; {MUTED}">{n} Worktrees · {t}</span></span>'
                   f'<span style="{MONO}; font-size: 13px; font-weight: 600">{gb(mb)}</span>'
                   f'<span style="display: inline-flex; {DIM}">{ic("chevron-down" if opened else "chevron-right", 14)}</span></div>')
        if opened:
            for w in W.REPOS[0][3][:2]:
                rws.append(row(w, len(rws)))
    return head + SG.group(rws)


def all_body():
    sub_bulk = bulk_btn(19, 17.2 * 1024)
    return (scope(None) + chips(counts=(65, 19)).replace('margin: 14px', 'margin: 0', 1) + sub_bulk
            + "".join(machine(m, i, "tendr" if i == 0 else None) for i, m in enumerate(MACHINE_DATA)))

# ---------------------------------------------------------------- removal in the background (server jobs)

def spinner(size=10, color="var(--color-status-working)"):
    return (f'<span style="width: {size}px; height: {size}px; border-radius: 50%; box-sizing: border-box; flex: none; '
            f'border: 2px solid color-mix(in srgb, {color} 25%, transparent); border-top-color: {color}"></span>')


def running_banner(n=3, mb=6900):
    return (f'<div style="display: grid; gap: 2px; margin-top: 10px; padding: 10px 14px; border-radius: var(--radius-lg); '
            f'background: {wash("--color-status-working", 12)}">'
            f'<div style="display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 600; color: var(--color-status-working)">'
            f'{spinner(13)}{n} werden entfernt …<span style="font-weight: 500; {MUTED}">· {gb(mb)} werden frei</span></div>'
            f'<div style="padding-left: 21px; font-size: 12px; {DIM}">Läuft im Hintergrund auf dem Server weiter – auch wenn du die App schließt.</div></div>')


def job_row(w, i, phase, since="", error=""):
    branch, tool, mb, heavy, age, ps, path = w
    if phase == "failed":
        pill_ = W.spill("fehlgeschlagen", "--color-danger")
        third = (f'<span style="display: flex; gap: 6px; color: var(--color-danger); {MONO}; font-size: 11.5px; line-height: 1.45">'
                 f'<span style="flex: none; margin-top: 1px">{ic("alert", 12)}</span><span>{error}</span></span>')
        acts = (f'<div style="display: flex; gap: 8px; margin-top: 4px">{btn("Erneut versuchen", "secondary", "refresh", True)}'
                f'{btn("Verwerfen", "ghost", None, True)}</div>')
        right = ""
        bg = f"background: {wash('--color-danger', 6)}; box-shadow: inset 3px 0 0 var(--color-danger){', inset 0 1px 0 var(--color-border)' if i else ''};"
        dim = ""
    else:
        removing = phase == "removing"
        pill_ = (f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 18px; padding: 0 7px; border-radius: var(--radius-pill); '
                 f'background: {wash("--color-status-working" if removing else "--color-ink-muted", 15)}; '
                 f'color: var({"--color-status-working" if removing else "--color-ink-muted"}); font-size: 11px; font-weight: 550; white-space: nowrap">'
                 + (spinner(9) + "wird entfernt …" if removing else ic("clock", 11) + "wartet …") + '</span>')
        bar = (f'<span style="display: block; position: relative; width: 120px; height: 3px; border-radius: 3px; background: var(--color-wash); overflow: hidden; margin-top: 3px">'
               f'<span style="position: absolute; left: 30%; width: 28%; top: 0; bottom: 0; background: var(--color-status-working)"></span></span>') if removing else ""
        third = f'<span style="{MONO}">{path}</span>{bar}'
        acts = ""
        right = f'<span style="font-size: 11.5px; {DIM}; white-space: nowrap">{since}</span>' if removing else ""
        bg = SG.sep(i)
        dim = "opacity: 0.6;"
    return (f'<div style="display: flex; gap: 12px; padding: 10px 14px; {bg}">'
            f'<div style="flex: 1; min-width: 0; display: grid; gap: 5px">'
            f'<span style="{MONO}; font-size: 13.5px; font-weight: 550; {ELL}; {dim}">{branch}</span>'
            f'<span style="display: flex; flex-wrap: wrap; gap: 4px 5px"><span style="{dim}">{W.tool_pill(tool)}</span>{pill_}</span>'
            f'<span style="font-size: 11.5px; {DIM}; display: grid; gap: 2px; min-width: 0">{third}</span>{acts}</div>'
            f'<div style="flex: none; display: grid; justify-items: end; align-content: start; gap: 7px; padding-top: 1px">'
            f'<span style="{MONO}; font-size: 13px; font-weight: 600; white-space: nowrap; {dim}">{gb(mb)}</span>'
            f'<span style="{dim}">{sizebar(mb, heavy)}</span>{right}</div></div>')


def jobs_body():
    name, _, _, rows, more = W.REPOS[0]
    t = [w for w in rows if W.tidy(w[5])]
    body = [job_row(t[0], 0, "removing", "seit 14 s"),
            job_row(t[1], 1, "failed", error="git worktree remove: '…/tendr/3577' contains modified or untracked files, use --force to delete it"),
            job_row(t[2], 2, "queued"), job_row(t[3], 3, "queued")]
    head = rhead(name, len(t) + 4, sum(w[2] for w in t if "verwaist" not in w[5]) + 2150, 0, top=16)
    return scope() + running_banner() + chips("tidy") + head + SG.group(body + [row(t[4], 4)])



if __name__ == "__main__":
    SUB_ALL = '3 Rechner · 55,8 GB in 65 Worktrees · <span style="color: var(--color-success)">19 aufräumbar</span>'
    SG.write("next-worktrees-iphone.html", [
        phone("Worktrees · MacBook-Pro16 · dunkel", list_body(), sub=SUB),
        phone("Worktrees · Wischen: Space · Entfernen", swipe_body(), sub=SUB),
        phone("Worktrees · Halten: Kontextmenü", swipe_body(False), overlay=menu_overlay(), sub=SUB),
        phone("Worktrees · Entfernen, nichts geht verloren", list_body(), overlay=remove_clean(), sub=SUB),
        phone("Worktrees · Entfernen mit Verlust", list_body(), overlay=remove_loss(), sub=SUB),
        phone("Worktrees · Mit Verlust: zweite Bestätigung", list_body(), overlay=force_alert(), sub=SUB),
        phone("Worktrees · Aufräumbare entfernen", list_body(), overlay=bulk_sheet(), sub=SUB),
        phone("Worktrees · Größen werden berechnet", scanning_body(), sub="31 Worktrees in 3 Repos · die Liste steht, die Größen folgen"),
        phone("Worktrees · Hollr zu alt", too_old(), sub=""),
        phone("Worktrees · Alle Rechner", all_body(), sub=SUB_ALL),
        phone("Worktrees · Entfernen läuft im Hintergrund · fehlgeschlagen", jobs_body(),
              sub=f'<span style="color: var(--color-success)">{TIDY_N} aufräumbar</span> · gemergt oder PR geschlossen, nichts ungespeichert, alles gepusht'),
        phone("Worktrees · MacBook-Pro16 · hell", list_body(), theme="hollr-next-light", sub=SUB),
    ], "Worktrees & Speicher · iPhone")
