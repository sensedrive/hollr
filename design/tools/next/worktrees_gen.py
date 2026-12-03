"""Hollr Next – „Worktrees & Speicher“ (pages/next-worktrees.html).

Martin: „Ich möchte eine Übersicht über alle Worktrees auf dem Rechner – herdr, orca, buzz, was auch immer …
Worktrees fressen Speicher und wir müssen irgendwie schauen, was Speicher frisst.“

One page per machine (the sidebar's switcher picks it; „Alle“ = one section per machine): the volume's free/total and
what worktrees take of it (bar), filter chips (Alle · Aufräumbar · per tool), the worktrees grouped by repo and sorted by
size – a size bar (node_modules & Co. darker), the branch, the tool that made it, its age, and status pills (gemergt, PR
offen, ungespeichert, nicht gepusht, verwaist, in Benutzung). Actions: Space öffnen, im Finder zeigen, Entfernen.
Nothing goes automatically: „Entfernen“ is `git worktree remove` after a confirmation that lists what would be lost;
„Aufräumbare entfernen“ lists every one before it starts. Sizes come in the background (`du`), never blocking the list.
"""
import sys

sys.path.insert(0, "/Users/martin/projects/hollr/design/tools/next")
from next_kit import *  # noqa
import next_kit as K
import start_gen as SG

K.ICONS["drive"] = "M22 12H2M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11zM6 16h.01M10 16h.01"
K.ICONS["finder"] = "M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2zM10 13h4"

MONO, DIM, MUTED, ELL = SG.MONO, SG.DIM, SG.MUTED, SG.ELL
wash = SG.wash
HEAVY = "--color-hue-orange"   # node_modules & Co. in the size bars
REST = "--color-ink-dim"


def gb(mb):
    if mb >= 1000:
        return f"{mb / 1024:.1f} GB".replace(".", ",")
    return f"{mb:.0f} MB"


# ---------------------------------------------------------------- data (MacBook-Pro16, the harness' heavy scenario)
# (branch, tool, size MB, heavy MB, age, pills, path)
#   pills: gemergt · pr:<n> (offen) · prz:<n> (geschlossen) · dirty:<n> · ahead:<n> · verwaist · benutzt:<space> · gesperrt
T = "~/.herdr/worktrees/tendr"
TENDR = [
    ("feature/queue-2026-11-30-1318", "sandcastle", 3170, 2660, "vor 2 Std.", ["pr:3812", "benutzt:Sandcastle tendr · PR 3812"], f"{T}/3653"),
    ("TENDR-978-bestellschluss-umstellen", "herdr", 2870, 2540, "vor 1 Tag", ["dirty:3", "ahead:2", "benutzt:TENDR-978-bestellschluss"], f"{T}/3640"),
    ("TENDR-1150-kundenakte-recto", "herdr", 2610, 2310, "vor 5 Std.", ["pr:3820", "benutzt:TENDR-1150-kundenakte-recto"], f"{T}/3661"),
    ("feature/queue-2026-11-27-0912", "sandcastle", 2540, 2310, "vor 6 Tagen", ["gemergt"], f"{T}/3602"),
    ("TENDR-1106-touren-stopps", "herdr", 2480, 2290, "vor 9 Tagen", ["gemergt"], f"{T}/3577"),
    ("bestellschluss-orca", "orca", 2210, 1980, "vor 3 Tagen", ["prz:3790"], "~/orca/workspaces/tendr/bestellschluss"),
    ("feature/queue-2026-11-24-1402", "sandcastle", 2140, 1990, "vor 9 Tagen", ["gemergt"], f"{T}/3561"),
    ("TENDR-1087-auto-grill", "herdr", 1960, 1720, "vor 4 Tagen", ["ahead:5"], f"{T}/3620"),
    ("sc/tendr-1128-e2e", "sandcastle", 1620, 1480, "vor 12 Tagen", ["gemergt"], "~/projects/tendr/.sandcastle/worktrees/tendr-1128"),
    ("hotfix/rechnung-pdf", "manual", 1340, 1210, "vor 23 Tagen", ["gemergt"], "~/projects/tendr-hotfix"),
]
TENDR_MORE = (11, 3880)
MAGIC = [
    ("canvas-optimierung", "buzz", 1180, 960, "vor 2 Tagen", ["dirty:1"], "~/.buzz/worktrees/magicfink/task-41"),
    ("kartenansicht-raster", "herdr", 940, 810, "vor 8 Tagen", ["gemergt"], "~/.herdr/worktrees/magicfink/2215"),
    ("pwa-offline", "buzz", 720, 610, "vor 31 Tagen", ["verwaist"], "~/.buzz/worktrees/magicfink/task-17"),
    ("fix/login-redirect", "manual", 380, 0, "vor 45 Tagen", ["gesperrt"], "~/projects/magicfink-login"),
]
HOLLR = [
    ("codex/inbox-sync", "codex", 610, 520, "vor 3 Tagen", ["prz:241"], "~/.codex/worktrees/a1f3/hollr"),
    ("recto-export", "herdr", 410, 330, "vor 1 Tag", ["benutzt:Recto-Export"], "~/.herdr/worktrees/hollr/1180"),
    ("ios-widgets", "manual", 42, 0, "vor 60 Tagen", [], "~/projects/hollr-widgets"),
]
REPOS = [
    ("tendr", "~/projects/tendr", 4300, TENDR, TENDR_MORE),
    # „Alle“ orders repos by worktrees + main checkout: hollr's 11 GB target puts it second
    ("hollr", "~/projects/hollr", 12000, HOLLR, None),
    ("magicfink", "~/projects/magicfink", 1900, MAGIC, None),
]
# a main checkout's biggest build/dependency folders (the Hauptordner row): path, MB
MAIN_HEAVY = {
    "tendr": [("node_modules", 2610), ("apps/web/.next", 410), ("apps/backoffice/dist", 120)],
    "hollr": [("desktop/src-tauri/target", 11380), ("desktop/node_modules", 184), ("server/node_modules", 72)],
    "magicfink": [("node_modules", 1220), ("dist", 64)],
}
BACK = {"target": "cargo clean / neu bauen", "node_modules": "bun install / npm install", ".next": "neu bauen", "dist": "neu bauen"}


def main_row(name, path, mb):
    dirs = MAIN_HEAVY.get(name, [])
    hv = sum(d[1] for d in dirs)
    full = min(72, max(3, round(72 * mb / MAX)))
    h = round(full * hv / mb)
    bar = (f'<span style="display: flex; width: 72px; height: 4px; border-radius: 4px; background: var(--color-wash); overflow: hidden">'
           f'<span style="width: {h}px; background: var({HEAVY})"></span><span style="width: {full - h}px; background: var(--color-hue-blue)"></span></span>')
    chips_ = "".join(f'<span style="display: inline-flex; align-items: center; gap: 5px; white-space: nowrap"><span style="color: var({HEAVY})">●</span>'
                     f'<span style="{MONO}; font-size: 11.5px">{p}</span> <b style="color: var(--color-ink); {MONO}; font-size: 12px">{gb(s)}</b></span>' for p, s in dirs)
    kinds = []
    for p, _ in dirs:
        k = p.split("/")[-1]
        if k in BACK and f"{k} – {BACK[k]}" not in kinds:
            kinds.append(f"{k} – {BACK[k]}")
    return (f'<div style="display: flex; align-items: flex-start; gap: 14px; padding: 9px 12px 9px 14px; background: {wash("--color-hue-blue", 5)}">'
            f'<div style="width: 80px; flex: none; display: grid; justify-items: end; gap: 5px; padding-top: 2px">'
            f'<span style="{MONO}; font-size: 12.5px; font-weight: 600">{gb(mb)}</span>{bar}</div>'
            f'<div style="flex: 1; min-width: 0; display: grid; gap: 4px">'
            f'<div style="display: flex; align-items: baseline; gap: 8px"><span style="font-size: 13px; font-weight: 600">Hauptordner</span>'
            f'<span style="{MONO}; font-size: 11.5px; {DIM}">{path}</span></div>'
            f'<div style="display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 12px; {MUTED}">{chips_}</div>'
            f'<div style="font-size: 11.5px; {DIM}">Build-Ordner, kommen wieder: {" · ".join(kinds)}</div></div></div>')
MAX = 3170

TOOLS = {"herdr": ("herdr", None), "sandcastle": ("Sandcastle", "castle"), "orca": ("orca", None), "buzz": ("buzz", None),
         "codex": ("Codex", None), "manual": ("von Hand", None)}


def tidy(pills):
    """aufräumbar: gemergt or PR geschlossen (or the folder is gone), clean, pushed, not in use, not locked"""
    if any(p.startswith(("dirty", "ahead", "benutzt", "gesperrt", "pr:")) for p in pills):
        return False
    return any(p == "gemergt" or p.startswith("prz") or p == "verwaist" for p in pills)


TIDY = [(r[0], w) for r in REPOS for w in r[3] if tidy(w[5])]
TIDY_N = len(TIDY) + 4          # + 4 of the folded tendr ones
TIDY_MB = sum(w[2] for _, w in TIDY if "verwaist" not in w[5]) + 2150


# ---------------------------------------------------------------- parts

def tool_pill(tool):
    label, icon = TOOLS[tool]
    i = ic(icon, 11) if icon else ""
    return (f'<span style="display: inline-flex; align-items: center; gap: 4px; height: 18px; padding: 0 7px; border-radius: var(--radius-pill); '
            f'box-shadow: inset 0 0 0 1px var(--color-border-strong); {MUTED}; font-size: 11px; font-weight: 500; flex: none; white-space: nowrap">{i}{label}</span>')


def spill(text, var, d=False):
    dd = f'<span style="width: 5px; height: 5px; border-radius: 50%; background: var({var}); flex: none"></span>' if d else ""
    return (f'<span style="display: inline-flex; align-items: center; gap: 4px; height: 18px; padding: 0 7px; border-radius: var(--radius-pill); '
            f'background: {wash(var, 15)}; color: var({var}); font-size: 11px; font-weight: 550; flex: none; white-space: nowrap">{dd}{text}</span>')


def pills(ps):
    out = []
    for p in ps:
        if p == "gemergt":
            out.append(spill("gemergt", "--color-success"))
        elif p.startswith("pr:"):
            out.append(spill(f"PR #{p[3:]} offen", "--color-status-result"))
        elif p.startswith("prz:"):
            out.append(spill(f"PR #{p[4:]} geschlossen", "--color-ink-muted"))
        elif p.startswith("dirty:"):
            out.append(spill(f"{p[6:]} ungespeichert", "--color-status-waiting"))
        elif p.startswith("ahead:"):
            out.append(spill(f"{p[6:]} nicht gepusht", "--color-status-waiting"))
        elif p == "verwaist":
            out.append(spill("verwaist", "--color-danger"))
        elif p.startswith("benutzt:"):
            out.append(spill("in Benutzung", "--color-live", True))
        elif p == "gesperrt":
            out.append(spill("gesperrt", "--color-ink-muted"))
    return "".join(out)


def sizebar(mb, heavy, w=72, pending=False):
    if pending:
        return f'<span style="display: block; width: {w}px; height: 4px; border-radius: 4px; background: var(--color-wash)"></span>'
    full = max(3, round(w * mb / MAX))
    hv = round(full * heavy / mb) if mb else 0
    return (f'<span style="display: flex; width: {w}px; height: 4px; border-radius: 4px; background: var(--color-wash); overflow: hidden; flex: none">'
            f'<span style="width: {hv}px; background: var({HEAVY})"></span><span style="width: {full - hv}px; background: color-mix(in srgb, var({REST}) 70%, transparent)"></span></span>')


def size_col(mb, heavy, pending=False, gone=False):
    if gone:
        txt = f'<span style="{DIM}">—</span>'
    elif pending:
        txt = '<span style="display: inline-block; width: 46px; height: 11px; border-radius: 4px; background: var(--color-wash)"></span>'
    else:
        txt = gb(mb)
    return (f'<div style="width: 80px; flex: none; display: grid; justify-items: end; gap: 5px">'
            f'<span style="{MONO}; font-size: 12.5px; font-weight: 600; white-space: nowrap; font-variant-numeric: tabular-nums">{txt}</span>'
            f'{sizebar(mb, heavy, pending=pending or gone)}</div>')


def icon_btn(name, title, color="var(--color-ink-dim)"):
    return (f'<span title="{title}" style="width: 28px; height: 28px; border-radius: var(--radius-md); display: inline-flex; align-items: center; '
            f'justify-content: center; color: {color}; flex: none">{ic(name, 15)}</span>')


def wt_row(w, i, hover=False, pending=False, check=None):
    branch, tool, mb, heavy, age, ps, path = w
    gone = "verwaist" in ps
    meta = [f'<span style="{MONO}; {ELL}; min-width: 0; flex: 0 1 auto">{path}</span>']
    if heavy and not pending and not gone:
        meta.append(f'<span style="flex: none; white-space: nowrap"><span style="color: var({HEAVY})">●</span> node_modules {gb(heavy)}</span>')
    if gone:
        meta.append('<span style="flex: none; white-space: nowrap; color: var(--color-danger)">Ordner fehlt</span>')
    used = next((p[8:] for p in ps if p.startswith("benutzt:")), None)
    if used:
        meta.append(f'<span style="flex: none; white-space: nowrap">Space „{used}“</span>')
    meta_html = '<span style="padding: 0 6px">·</span>'.join(meta)
    bg = "background: var(--color-field);" if hover else ""
    if hover:
        acts = (btn("Space öffnen", "ghost", "layers", True) + icon_btn("finder", "Im Finder zeigen", "var(--color-ink-muted)")
                + btn("Entfernen", "danger", "trash", True))
    elif gone:
        acts = btn("Aufräumen", "ghost", None, True)
    else:
        acts = f'<span title="Mehr" style="width: 28px; text-align: center; {DIM}; font-size: 15px">⋯</span>'
    lead = ""
    if check is not None:
        on = check
        lead = (f'<span style="width: 16px; height: 16px; border-radius: 5px; flex: none; display: inline-flex; align-items: center; justify-content: center; '
                f'{"background: var(--color-brand); color: var(--color-on-brand);" if on else "box-shadow: inset 0 0 0 1.5px var(--color-border-strong);"}">'
                f'{ic("check", 11, stroke=3) if on else ""}</span>')
    return (f'<div style="display: flex; align-items: center; gap: 14px; min-height: 52px; padding: 8px 12px 8px 14px; box-sizing: border-box; {SG.sep(i)} {bg}">'
            f'{lead}{size_col(mb, heavy, pending, gone)}'
            f'<div style="flex: 1; min-width: 0; display: grid; gap: 3px">'
            f'<div style="display: flex; align-items: center; gap: 7px; min-width: 0">'
            f'<span style="{MONO}; font-size: 13px; font-weight: 550; {ELL}; min-width: 0; flex: 0 1 auto">{branch}</span>{tool_pill(tool)}{pills(ps)}</div>'
            f'<div style="display: flex; align-items: center; gap: 0; font-size: 11.5px; {DIM}; min-width: 0">{meta_html}</div></div>'
            f'<span style="font-size: 12px; {DIM}; white-space: nowrap; flex: none">{age}</span>'
            f'<div style="display: flex; align-items: center; gap: 4px; flex: none">{acts}</div></div>')


def fold_row(n, mb, i):
    return (f'<div style="display: flex; align-items: center; gap: 14px; height: 40px; padding: 0 12px 0 14px; {SG.sep(i)} font-size: 12.5px; {MUTED}">'
            f'<span style="width: 80px; flex: none; text-align: right; {MONO}; font-size: 12px">{gb(mb)}</span>'
            f'<span style="flex: 1">{n} weitere Worktrees</span><span style="display: inline-flex">{ic("chevron-down", 14)}</span></div>')


def repo_head(name, path, n, total_mb, main_mb, tidy_n, top=22, open_=True, pending=False):
    t = f'<span style="color: var(--color-success)">{tidy_n} aufräumbar</span><span style="{DIM}"> · </span>' if tidy_n else ""
    return (f'<div style="display: flex; align-items: center; gap: 9px; margin: {top}px 2px 8px">'
            f'<span style="width: 3px; height: 15px; border-radius: 2px; background: var({SG.hue(name)}); flex: none"></span>'
            f'<span style="font-size: var(--text-subheading); font-weight: 600">{name}</span>'
            f'<span style="{MONO}; font-size: 11.5px; {DIM}">{path}</span>'
            f'<span style="display: inline-flex; opacity: 0.7; {DIM}">{ic("chevron-down" if open_ else "chevron-right", 13)}</span>'
            f'<span style="flex: 1"></span>'
            f'<span style="font-size: 12px; {MUTED}; white-space: nowrap">{t}{n} Worktrees · {"bisher " if pending else ""}<b style="color: var(--color-ink); font-weight: 600">{gb(total_mb)}</b></span></div>')


def chip(label, n, on=False, icon=None, tone=None):
    st = ("background: var(--color-accent); color: var(--color-ink); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-brand) 45%, transparent);"
          if on else f"background: var(--color-field); {MUTED}; box-shadow: inset 0 0 0 1px var(--color-border);")
    i = ic(icon, 12) if icon else ""
    nn = f'<span style="{MONO}; font-size: 11px; {"color: var(" + tone + ")" if tone else DIM}">{n}</span>' if n is not None else ""
    return (f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 11px; border-radius: var(--radius-pill); '
            f'font-size: 12.5px; font-weight: 500; white-space: nowrap; flex: none; {st}">{i}{label}{nn}</span>')


def chips(sel="alle"):
    tools = [("herdr", 12), ("Sandcastle", 8, "castle"), ("orca", 3), ("buzz", 3), ("Codex", 1), ("von Hand", 4)]
    out = [chip("Alle", 31, sel == "alle"), chip("Aufräumbar", TIDY_N, sel == "tidy", "check-circle", "--color-success"),
           '<span style="width: 1px; height: 18px; background: var(--color-border-strong); flex: none; margin: 0 2px"></span>']
    for t in tools:
        out.append(chip(t[0], t[1], sel == t[0], t[2] if len(t) > 2 else None))
    sort = (f'<span style="display: inline-flex; align-items: center; gap: 5px; font-size: 12.5px; {MUTED}; white-space: nowrap">'
            f'Nach <b style="color: var(--color-ink); font-weight: 550">Größe</b>{ic("chevron-down", 12)}</span>')
    return (f'<div style="display: flex; align-items: center; gap: 6px; margin-top: 18px">{"".join(out)}<span style="flex: 1"></span>{sort}</div>')


# ---------------------------------------------------------------- header: the volume and what worktrees take

DISK_TOTAL, DISK_FREE = 994.7, 212.4
WT_GB, MAIN_GB, BUILD_GB = 30.6, 17.8, 15.7


def legend(var, label, val, stripe=False):
    sw = (f'background: repeating-linear-gradient(135deg, var({var}) 0 3px, color-mix(in srgb, var({var}) 45%, transparent) 3px 6px)' if stripe
          else f'background: var({var})')
    return (f'<span style="display: inline-flex; align-items: center; gap: 6px; white-space: nowrap"><span style="width: 9px; height: 9px; border-radius: 3px; {sw}; flex: none"></span>'
            f'{label} <b style="color: var(--color-ink); font-weight: 600; {MONO}; font-size: 12px">{val}</b></span>')


def disk_card(scanning=None, total=DISK_TOTAL, free=DISK_FREE, wt=WT_GB, main=MAIN_GB, tidy_gb=TIDY_MB / 1024, name="Macintosh HD", compact=False, build=BUILD_GB):
    W = 920 - 32
    used = total - free
    px = lambda g: round(W * g / total)  # noqa: E731
    wt_px, tidy_px, main_px, build_px = px(wt), px(tidy_gb), px(main), px(build)
    other_px = px(used) - wt_px - main_px
    seg = lambda w, bg: f'<span style="width: {w}px; flex: none; {bg}"></span>'  # noqa: E731
    bar = ('<div style="display: flex; height: 10px; border-radius: 6px; overflow: hidden; background: var(--color-wash)">'
           + seg(wt_px - tidy_px, f"background: var({HEAVY})")
           + seg(tidy_px, f"background: repeating-linear-gradient(135deg, var({HEAVY}) 0 3px, color-mix(in srgb, var({HEAVY}) 40%, transparent) 3px 6px)")
           + seg(build_px, "background: repeating-linear-gradient(135deg, var(--color-hue-blue) 0 3px, color-mix(in srgb, var(--color-hue-blue) 40%, transparent) 3px 6px)")
           + seg(main_px - build_px, "background: var(--color-hue-blue)")
           + seg(other_px, "background: color-mix(in srgb, var(--color-ink-dim) 55%, transparent)")
           + '</div>')
    f = lambda g: f"{g:.1f} GB".replace(".", ",")  # noqa: E731
    status = ""
    if scanning:
        done, n = scanning
        status = (f'<span style="display: inline-flex; align-items: center; gap: 7px; font-size: 12px; color: var(--color-status-working)">'
                  f'{SG.dot("working", 6, True)}Größen werden berechnet … {done} von {n}'
                  f'<span style="display: block; width: 80px; height: 3px; border-radius: 3px; background: var(--color-wash); overflow: hidden">'
                  f'<span style="display: block; width: {round(100 * done / n)}%; height: 100%; background: var(--color-status-working)"></span></span></span>')
    else:
        status = f'<span style="font-size: 12px; {DIM}">geprüft vor 4 Min.</span>'
    head = (f'<div style="display: flex; align-items: baseline; gap: 10px; margin-bottom: 10px">'
            f'<span style="font-size: var(--text-title); font-weight: 600; letter-spacing: -0.2px">Worktrees belegen {"bisher " if scanning else ""}{f(wt)}</span>'
            f'<span style="font-size: 13px; {MUTED}">{name} · <b style="color: var(--color-ink); font-weight: 600">{f(free)} frei</b> von {f(total)}</span>'
            f'<span style="flex: 1"></span>{status}</div>')
    leg = (f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px 18px; margin-top: 10px; font-size: 12px; {MUTED}">'
           f'{legend(HEAVY, "Worktrees", f(wt))}{legend(HEAVY, "davon aufräumbar", f(tidy_gb), True)}'
           f'{legend("--color-hue-blue", "Hauptordner der Repos", f(main))}{legend("--color-hue-blue", "davon Build-Ordner", f(build), True)}'
           f'{legend("--color-ink-dim", "Rest der Platte", f(used - wt - main))}'
           f'{legend("--color-wash", "frei", f(free))}</div>')
    return card(head + bar + ("" if compact else leg), "padding: 16px 16px 14px")


def header(sub, actions=True, tidy_btn=True):
    acts = ""
    if actions:
        t = btn(f"{TIDY_N} Aufräumbare entfernen …", "secondary", "trash") if tidy_btn else ""
        acts = f'<div style="display: flex; align-items: center; gap: 8px">{btn("Neu prüfen", "ghost", "refresh")}{t}</div>'
    return (f'<div style="display: flex; align-items: flex-end; gap: 10px; margin-bottom: 16px">'
            f'<div style="flex: 1"><h1 style="margin: 0; font-size: var(--text-display); line-height: var(--leading-display); letter-spacing: var(--tracking-display); font-weight: 650">Worktrees</h1>'
            f'<div style="margin-top: 6px; font-size: var(--text-note); {MUTED}">{sub}</div></div>{acts}</div>')


SUB = '31 Worktrees in 3 Repos · von herdr, Sandcastle, orca, buzz, Codex und von Hand'


def column(inner):
    return f'<div style="height: 100%; overflow: hidden; padding: 14px 28px 28px; box-sizing: border-box"><div style="max-width: 920px; margin: 0 auto">{inner}</div></div>'


def repo_block(r, hover_branch=None, only_tidy=False, pending_from=None, top=22, limit=None):
    name, path, main_mb, rows, more = r
    rows_ = [w for w in rows if tidy(w[5])] if only_tidy else rows
    if limit:
        rows_ = rows_[:limit]
    total = sum(w[2] for w in rows) + (more[1] if more else 0)
    n = len(rows) + (more[0] if more else 0)
    tn = sum(1 for w in rows if tidy(w[5])) + (4 if more else 0)
    if only_tidy:
        total = sum(w[2] for w in rows_ if "verwaist" not in w[5]) + (2150 if more else 0)
        n = len(rows_) + (4 if more else 0)
    if pending_from is not None:
        total = sum(w[2] for w in rows[:pending_from])
    out = [repo_head(name, path, n, total, main_mb, 0 if only_tidy else tn, top, pending=pending_from is not None)]
    body = [wt_row(w, i, hover=w[0] == hover_branch, pending=pending_from is not None and i >= pending_from) for i, w in enumerate(rows_)]
    if not only_tidy and pending_from is None:
        # the main checkout first: what its build folders take (information only)
        first = [b.replace("box-sizing: border-box; ", "box-sizing: border-box; box-shadow: inset 0 1px 0 var(--color-border); ", 1) for b in body[:1]]
        body = [main_row(name, path, main_mb)] + first + body[1:]
    if more and not only_tidy and not limit:
        body.append(fold_row(more[0], more[1], len(body)))
    if more and only_tidy:
        body.append(fold_row(4, 2150, len(body)).replace("weitere Worktrees", "weitere aufräumbare"))
    out.append(SG.group(body))
    return "".join(out)


def main_list():
    # only what the frame shows: the list goes on below (hollr, magicfink)
    return column(header(SUB) + disk_card() + chips() + repo_block(REPOS[0], hover_branch="TENDR-1106-touren-stopps")
                  + repo_block(REPOS[1], limit=2))


def main_tidy():
    sub = (f'<span style="color: var(--color-success); font-weight: 500">{TIDY_N} aufräumbar</span> · gemergt oder PR geschlossen, '
           'nichts ungespeichert, alles gepusht, in keinem Space offen')
    return column(header(sub) + disk_card() + chips("tidy") + "".join(repo_block(r, only_tidy=True) for r in REPOS))


def main_scanning():
    sub = '31 Worktrees in 3 Repos · die Liste steht, die Größen folgen'
    return column(header(sub, tidy_btn=False) + disk_card(scanning=(4, 31), wt=11.0, tidy_gb=4.4) + chips()
                  + repo_block(REPOS[0], pending_from=4, limit=9))


# ---------------------------------------------------------------- dialogs

def scrim(inner):
    return (f'<div style="position: absolute; inset: 0; background: var(--color-scrim); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center">'
            f'{inner}</div>')


def dialog(w, inner):
    return (f'<div style="width: {w}px; background: var(--color-elevated); border-radius: var(--radius-dialog); box-shadow: var(--shadow-overlay); padding: 22px 24px 20px; box-sizing: border-box">'
            f'{inner}</div>')


def checkbox(label, on=True, sub=""):
    box = (f'<span style="width: 16px; height: 16px; border-radius: 5px; flex: none; display: inline-flex; align-items: center; justify-content: center; '
           f'{"background: var(--color-brand); color: var(--color-on-brand);" if on else "box-shadow: inset 0 0 0 1.5px var(--color-border-strong);"}">'
           f'{ic("check", 11, stroke=3) if on else ""}</span>')
    s = f'<span style="font-size: 12px; {DIM}">{sub}</span>' if sub else ""
    return (f'<div style="display: flex; align-items: flex-start; gap: 9px; font-size: 13px"><span style="margin-top: 2px; display: inline-flex">{box}</span>'
            f'<span style="display: grid; gap: 1px"><span>{label}</span>{s}</span></div>')


def loss_dialog():
    files = [("M", "apps/web/src/bestellung/Bestellschluss.tsx"), ("M", "apps/api/src/orders/deadline.ts"), ("??", "notes/bestellschluss-fragen.md")]
    commits = [("a41c2e9", "Bestellschluss je Standort aus den Einstellungen lesen"), ("7d03b11", "Tests für die Umstellung um 14 Uhr")]
    fl = "".join(f'<div style="display: flex; gap: 10px; {MONO}; font-size: 12px"><span style="width: 18px; color: var(--color-status-waiting)">{k}</span>'
                 f'<span style="{ELL}">{p}</span></div>' for k, p in files)
    cl = "".join(f'<div style="display: flex; gap: 10px; font-size: 12.5px"><span style="{MONO}; font-size: 12px; {DIM}">{h}</span>'
                 f'<span style="{ELL}">{s}</span></div>' for h, s in commits)
    branch_cb = checkbox('Branch <span style="font-family: var(--font-mono); font-size: 12px">TENDR-978-bestellschluss-umstellen</span> auch löschen',
                         False, "Der Branch hat 2 Commits, die nur hier sind")
    box = lambda title, inner: (f'<div style="display: grid; gap: 7px; padding: 12px 14px; border-radius: var(--radius-row); '  # noqa: E731
                                f'background: {wash("--color-status-waiting", 9)}; box-shadow: inset 0 0 0 1px {wash("--color-status-waiting", 30)}">'
                                f'<div style="display: flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 600; color: var(--color-status-waiting)">{ic("alert", 14)}{title}</div>{inner}</div>')
    inner = (f'<div style="display: flex; align-items: center; gap: 10px"><span style="width: 32px; height: 32px; border-radius: var(--radius-md); '
             f'background: {wash("--color-danger", 14)}; color: var(--color-danger); display: inline-flex; align-items: center; justify-content: center">{ic("trash", 16)}</span>'
             f'<div style="display: grid"><b style="font-size: var(--text-title); font-weight: 600">Worktree entfernen?</b>'
             f'<span style="{MONO}; font-size: 12px; {MUTED}">TENDR-978-bestellschluss-umstellen · tendr</span></div></div>'
             f'<p style="margin: 14px 0 12px; font-size: 13px; {MUTED}">Hier liegt Arbeit, die es nirgends sonst gibt. Nach dem Entfernen ist sie weg – '
             f'git kann sie nicht zurückholen.</p>'
             f'<div style="display: grid; gap: 10px">{box("3 ungespeicherte Dateien", fl)}{box("2 Commits nicht gepusht", cl)}</div>'
             f'<div style="display: flex; align-items: center; gap: 8px; margin: 14px 0 12px; font-size: 13px; {MUTED}">{ic("drive", 15)}'
             f'Wird frei: <b style="color: var(--color-ink); {MONO}; font-size: 12.5px">2,8 GB</b><span style="{DIM}">· davon node_modules 2,5 GB</span></div>'
             f'{branch_cb}'
             f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 20px"><span style="font-size: 11.5px; {DIM}; {MONO}">git worktree remove --force</span>'
             f'<span style="flex: 1"></span>{btn("Abbrechen", "secondary")}'
             f'<span role="button" style="display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 14px; border-radius: var(--radius-md); background: var(--color-danger); color: white; font-size: var(--text-note); font-weight: 600">'
             f'{ic("trash", 15)}Mit Verlust entfernen</span></div>')
    return scrim(dialog(560, inner))


def bulk_dialog():
    rows = [(r[0], w) for r in REPOS for w in r[3] if tidy(w[5])]
    extra = [("tendr", ("feature/queue-2026-11-18-0930", "sandcastle", 640, 590, "vor 15 Tagen", ["gemergt"], "")),
             ("tendr", ("TENDR-1044-fahrer-app", "herdr", 590, 540, "vor 19 Tagen", ["gemergt"], "")),
             ("tendr", ("feature/queue-2026-11-12-1517", "sandcastle", 520, 470, "vor 21 Tagen", ["gemergt"], "")),
             ("tendr", ("TENDR-1010-zahlungslauf", "herdr", 400, 360, "vor 26 Tagen", ["prz:3602"], ""))]
    allr = rows + extra
    lines = []
    for i, (repo, w) in enumerate(allr[:9]):
        why = ("Ordner fehlt – nur git-Eintrag" if "verwaist" in w[5] else
               "gemergt" if "gemergt" in w[5] else "PR geschlossen")
        lines.append(f'<div style="display: flex; align-items: center; gap: 10px; height: 30px; {SG.sep(i)} padding: 0 2px">'
                     f'{ic("check", 13, "var(--color-success)", 2.2)}'
                     f'<span style="{MONO}; font-size: 12px; {ELL}; flex: 1; min-width: 0">{w[0]}</span>'
                     f'<span style="font-size: 11.5px; {DIM}; white-space: nowrap">{repo} · {why}</span>'
                     f'<span style="width: 58px; text-align: right; {MONO}; font-size: 12px; font-weight: 600; flex: none">{"—" if "verwaist" in w[5] else gb(w[2])}</span></div>')
    more = len(allr) - 9
    lines.append(f'<div style="font-size: 12px; {MUTED}; padding: 6px 2px 0">+ {more} weitere · alle ansehen</div>')
    total = sum(w[2] for _, w in allr if "verwaist" not in w[5])
    inner = (f'<b style="font-size: var(--text-title); font-weight: 600">{len(allr)} aufräumbare Worktrees entfernen?</b>'
             f'<p style="margin: 6px 0 14px; font-size: 13px; {MUTED}">Alle sind gemergt oder ihr PR ist geschlossen, nichts ist ungespeichert oder ungepusht, '
             f'keiner ist in einem Space offen. Hollr prüft das vor jedem einzelnen noch einmal.</p>'
             f'<div style="padding: 6px 12px; border-radius: var(--radius-row); background: var(--color-field)">{"".join(lines)}</div>'
             f'<div style="display: flex; align-items: center; gap: 8px; margin: 14px 0 12px; font-size: 13px; {MUTED}">{ic("drive", 15)}'
             f'Wird frei: <b style="color: var(--color-ink); {MONO}; font-size: 12.5px">{gb(total)}</b></div>'
             f'{checkbox("Branches mitlöschen", True, "Nur gemergte; Branches mit eigenen Commits bleiben")}'
             f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 20px"><span style="font-size: 11.5px; {DIM}; {MONO}">git worktree remove · git worktree prune</span>'
             f'<span style="flex: 1"></span>{btn("Abbrechen", "secondary")}{btn(f"{len(allr)} entfernen", "primary", "trash")}</div>')
    return scrim(dialog(600, inner))


# ---------------------------------------------------------------- Alle: one section per machine

MACHINE_DATA = [
    ("MacBook-Pro16", "p16", 994.7, 212.4, 30.6, 7.5, 10.2, [("tendr", 21, 23200, 8), ("magicfink", 4, 3220, 2), ("hollr", 3, 1060, 1)]),
    ("workr", "wr", 1862.0, 904.1, 18.9, 9.8, 6.1, [("tendr", 14, 12400, 5), ("gourmetta-bestellsystem", 6, 4100, 2), ("bpg", 3, 2400, 0)]),
    ("MacBook-Pro14", "p14", 494.4, 61.8, 6.3, 3.1, 0.9, [("hollr", 5, 3900, 1), ("recto", 2, 2400, 0)]),
]


def machine_section(m, i):
    name, lbl, total, free, wt, main, tidy_gb, repos = m
    f = lambda g: f"{g:.1f} GB".replace(".", ",")  # noqa: E731
    W = 220
    bar = (f'<span style="display: flex; width: {W}px; height: 6px; border-radius: 4px; overflow: hidden; background: var(--color-wash); flex: none">'
           f'<span style="width: {round(W * wt / total)}px; background: var({HEAVY})"></span>'
           f'<span style="width: {round(W * main / total)}px; background: var(--color-hue-blue)"></span>'
           f'<span style="width: {round(W * (total - free - wt - main) / total)}px; background: color-mix(in srgb, var(--color-ink-dim) 55%, transparent)"></span></span>')
    low = free / total < 0.15
    fr = f'<span style="color: {"var(--color-status-waiting)" if low else "var(--color-ink)"}; font-weight: 600">{f(free)} frei</span>'
    head = (f'<div style="display: flex; align-items: center; gap: 10px; margin: {22 if i == 0 else 26}px 2px 10px">'
            f'{SG.dot("live", 7)}<span style="font-size: var(--text-subheading); font-weight: 600">{name}</span>'
            f'<span style="{MONO}; font-size: 11px; {DIM}">{lbl}</span><span style="flex: 1"></span>'
            f'<span style="font-size: 12px; {MUTED}; white-space: nowrap">Worktrees <b style="color: var(--color-ink); font-weight: 600">{f(wt)}</b> · {fr} von {f(total)}</span>{bar}</div>')
    rws = []
    mx = 23200
    for j, (rn, n, mb, tn) in enumerate(repos):
        w = max(4, round(240 * mb / mx))
        t = f'<span style="color: var(--color-success)">{tn} aufräumbar</span>' if tn else f'<span style="{DIM}">nichts aufräumbar</span>'
        rws.append(f'<div style="display: flex; align-items: center; gap: 12px; height: 44px; padding: 0 14px; {SG.sep(j)}">'
                   f'<span style="width: 3px; height: 14px; border-radius: 2px; background: var({SG.hue(rn)}); flex: none"></span>'
                   f'<span style="width: 190px; flex: none; font-size: 13.5px; font-weight: 550; {ELL}">{rn}</span>'
                   f'<span style="width: 92px; flex: none; font-size: 12px; {MUTED}">{n} Worktrees</span>'
                   f'<span style="display: block; width: 240px; height: 5px; border-radius: 4px; background: var(--color-wash); flex: none; overflow: hidden">'
                   f'<span style="display: block; width: {w}px; height: 100%; background: var({HEAVY})"></span></span>'
                   f'<span style="width: 70px; flex: none; text-align: right; {MONO}; font-size: 12.5px; font-weight: 600">{gb(mb)}</span>'
                   f'<span style="flex: 1; font-size: 12px; text-align: right">{t}</span>'
                   f'<span style="display: inline-flex; {DIM}">{ic("chevron-right", 14)}</span></div>')
    return head + SG.group(rws)


def main_all():
    sub = '3 Rechner · <b style="color: var(--color-ink); font-weight: 600">55,8 GB</b> in 65 Worktrees · <span style="color: var(--color-success)">19 aufräumbar (17,2 GB)</span>'
    hdr = header(sub).replace(f"{TIDY_N} Aufräumbare entfernen …", "19 Aufräumbare entfernen …")
    return column(hdr + chips().replace(">31<", ">65<").replace(f">{TIDY_N}<", ">19<") + "".join(machine_section(m, i) for i, m in enumerate(MACHINE_DATA)))


# ---------------------------------------------------------------- frames

def side(scope="MacBook-Pro16"):
    machines = [("p16", "MacBook-Pro16", "waiting", scope == "MacBook-Pro16"), ("wr", "workr", "waiting", scope == "workr"), ("p14", "MacBook-Pro14", "live", False)]
    ring = "box-shadow: 0 0 0 2px var(--color-sidebar), 0 0 0 4px var(--color-brand);" if scope is None else "box-shadow: inset 0 0 0 1px var(--color-border-strong);"
    alle = (f'<span title="Alle Maschinen" style="display: inline-flex; align-items: center; justify-content: center; height: 28px; padding: 0 9px; border-radius: var(--radius-pill); '
            f'background: {"var(--color-field)" if scope is None else "transparent"}; color: {"var(--color-ink)" if scope is None else "var(--color-ink-muted)"}; font-size: 11px; font-weight: 650; flex: none; {ring}">Alle</span>')
    navs = "".join([K._nav("inbox", "Inbox", False, K._count(3, "waiting")), K._nav("layers", "Spaces"),
                    K._nav("drive", "Worktrees", True),
                    K._nav("search", "Suche", False, '<span style="color: var(--color-ink-dim); font-size: 11px">⌘K</span>')])
    s = SG.side(scope)
    a = s.index("<nav")
    b = s.index("</nav>") + len("</nav>")
    s = s[:a] + f'<nav style="display: grid; gap: 2px">{navs}</nav>' + s[b:]
    # the machine row: Alle + avatars as in the app
    a = s.index('<div style="display: flex; align-items: center; gap: 10px; padding: 0 6px">')
    b = s.index("</div>", a) + len("</div>")
    row = ('<div style="display: flex; align-items: center; gap: 10px; padding: 0 6px">' + alle
           + '<span style="width: 1px; height: 18px; background: var(--color-border-strong); flex: none"></span>'
           + "".join(K._machine(*m) for m in machines)
           + f'<span style="width: 28px; height: 28px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; color: var(--color-ink-dim); box-shadow: inset 0 0 0 1px var(--color-border-strong)">{ic("plus", 14)}</span></div>')
    return s[:a] + row + s[b:]


def crumbs(scope):
    return (f'<span>{scope or "Alle Rechner"}</span>{ic("chevron-right", 13)}<b style="color: var(--color-ink); font-weight: 600">Worktrees &amp; Speicher</b>')


def desk(title, main, theme="hollr-next", scope="MacBook-Pro16", overlay=""):
    top = K.topbar(crumbs(scope), btn("", "ghost", "bell") + btn("Neue Sitzung", "primary", "plus"))
    return (
        f'<main data-artboard="{title}" data-design-system="{theme}" style="position: relative; display: flex; box-sizing: border-box; width: 1280px; height: 820px; overflow: hidden; '
        'background: var(--color-surface); color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body)">\n'
        f'{side(scope)}\n<section style="flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: hidden">\n{top}\n'
        f'<div style="flex: 1; min-height: 0; overflow: hidden; position: relative">{main}</div>\n</section>\n{overlay}</main>\n')


if __name__ == "__main__":
    SG.write("next-worktrees.html", [
        desk("Worktrees · MacBook-Pro16 · dunkel", main_list()),
        desk("Worktrees · Aufräumbar · hell", main_tidy(), "hollr-next-light"),
        desk("Worktrees · Entfernen mit Verlust", column(header(SUB) + disk_card() + chips() + repo_block(REPOS[0], limit=7)), overlay=loss_dialog()),
        desk("Worktrees · Aufräumbare entfernen", column(header(SUB) + disk_card() + chips("tidy") + repo_block(REPOS[0], only_tidy=True)), overlay=bulk_dialog()),
        desk("Worktrees · Größen werden berechnet", main_scanning()),
        desk("Worktrees · Alle Rechner", main_all(), scope=None),
    ], "Worktrees & Speicher")
