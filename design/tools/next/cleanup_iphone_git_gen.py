"""Hollr Next – „Aufräumen“ on the iPhone, the tabs Git and Prozesse and the build folders (pages/next-cleanup-iphone-2.html).

The desktop pages next-cleanup-git.html and next-cleanup-procs.html (cleanup_git_gen.py, cleanup_procs_gen.py) and the
desktop dialogs ArtifactsDialog / QuietDialog on a 390 pt screen. The shell (title „Aufräumen“, machine chips, the disk
line, the tab bar Worktrees · Docker · Caches · Git · Prozesse) stays on top; the tab fills the rest as one list.

Git: per repo the remote branches (aufräumbar first, the rest folded with why they stay), local branches, stashes, .git,
Actions storage, stale PRs. Every delete is confirmed in a sheet; what is not aufräumbar needs a second, loud step
(„Weiter …“ → „Trotzdem löschen“). Confirming closes the sheet at once, the row shows „wird gelöscht …“ with a moving
bar; a failure stays on the row in red with the output, „Erneut versuchen“ and „Verwerfen“.

Prozesse: the memory card (in use / available, pressure, the bar by group, swap), filter chips (Alle · Verwaist · per
group), the groups by what they take. Swipe a row for „Beenden“ → the sheet names exactly what ends (SIGTERM); a failed
ending stays on its row with „Nochmal“, „Hart beenden …“ (SIGKILL, a second sheet) and „Ausblenden“.

Worktrees: „Build-Ordner …“ (swipe or hold on a worktree or Hauptordner row) and „Build-Ordner ruhiger Worktrees …“.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from next_kit import *  # noqa
import next_kit as K
import start_gen as SG
import worktrees_gen as W
import worktrees_iphone_gen as WI

MONO, DIM, MUTED, ELL = SG.MONO, SG.DIM, SG.MUTED, SG.ELL
wash, gb = SG.wash, W.gb
K.ICONS["cpu"] = "M9 3v2M15 3v2M9 19v2M15 19v2M3 9h2M3 15h2M19 9h2M19 15h2M7 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM9 9h6v6H9z"
K.ICONS["stop"] = "M6 6h12v12H6z"
K.ICONS["key"] = "M21 2l-2 2m-7.6 7.6a5.5 5.5 0 1 1-7.78 7.78 5.5 5.5 0 0 1 7.78-7.78zm0 0L15.5 7.5m0 0 3 3L22 7l-3-3m-3.5 3.5L19 4"
K.ICONS["up"] = "M12 19V5M5 12l7-7 7 7"
K.ICONS["stack"] = "M12 2 2 7l10 5 10-5zM2 17l10 5 10-5M2 12l10 5 10-5"

GIT = "--color-success"
GROUP = {"agents": ("Agenten", "--color-hue-purple", "sparkles"), "dev": ("Dev-Server", "--color-hue-blue", "terminal"),
         "browser": ("Browser für Tests", "--color-hue-cyan", "globe"), "containers": ("Container", "--color-hue-pink", "server"),
         "other": ("Sonstige große", "--color-ink-dim", "grid")}


# ---------------------------------------------------------------- the shell (owned by CleanupView)

TABS = ["Worktrees", "Docker", "Caches", "Git", "Prozesse"]


def phone(name, tab, body, overlay="", theme="hollr-next"):
    head = (f'<div style="padding: 0 16px 8px; flex: none">'
            f'<h1 style="margin: 0; font-size: var(--text-display); line-height: var(--leading-display); letter-spacing: var(--tracking-display); font-weight: 700">Aufräumen</h1></div>')
    chips = WI.scope().replace("margin: 0 -16px 12px", "margin: 0 0 10px")
    disk = (f'<div style="display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
            f'<span style="flex: 1; min-width: 0; font-size: 13px; {MUTED}; {ELL}">Macintosh HD · <b style="color: var(--color-ink); font-weight: 600">48,2 GB frei</b> von 926 GB</span>'
            f'<span style="display: flex; width: 90px; height: 6px; border-radius: 4px; overflow: hidden; background: var(--color-wash)">'
            f'<span style="width: 70%; background: color-mix(in srgb, var(--color-ink-dim) 55%, transparent)"></span></span></div>')
    seg = "".join(
        f'<span style="flex: 1; text-align: center; padding: 6px 0; border-radius: 8px; font-size: 12.5px; font-weight: 550; '
        f'{"background: var(--color-surface-raised); color: var(--color-ink); box-shadow: var(--shadow-card)" if t == tab else MUTED}">{t}</span>'
        for t in TABS)
    bar = f'<div style="display: flex; gap: 2px; margin-top: 10px; padding: 2px; border-radius: 10px; background: var(--color-field)">{seg}</div>'
    shell = f'<div style="padding: 0 16px 6px; flex: none">{chips}{disk}{bar}</div>'
    return (
        f'<main data-artboard="iPhone · {name}" data-design-system="{theme}" style="position: relative; display: flex; flex-direction: column; box-sizing: border-box; '
        'width: 390px; height: 844px; overflow: hidden; background: var(--color-surface); color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body)">\n'
        f'{K.statusbar()}{WI.navrow()}{head}{shell}\n'
        f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: 8px 16px 100px">{body}</div>\n'
        f'{K.tabbar("more", 3)}{overlay}</main>\n'
    )


def sub(text):
    return f'<div style="font-size: 13px; {MUTED}; margin-bottom: 4px">{text}</div>'


def chips(items, sel):
    out = []
    for i, (label, n, tone) in enumerate(items):
        if i == 2:
            out.append('<span style="width: 1px; height: 18px; background: var(--color-border-strong); flex: none; margin: 0 2px"></span>')
        out.append(W.chip(label, n, label == sel, None, tone))
    return f'<div style="display: flex; align-items: center; gap: 6px; margin: 10px -16px 0; padding: 0 16px; overflow: hidden">{"".join(out)}</div>'


def lead(icon, var, faded=False):
    return (f'<span style="width: 26px; height: 26px; border-radius: 7px; flex: none; display: inline-flex; align-items: center; justify-content: center; '
            f'background: {wash(var, 15)}; color: var({var}); {"opacity: 0.55;" if faded else ""}">{ic(icon, 14)}</span>')


def job_pill(state, text="wird gelöscht …"):
    if state == "running":
        return W.spill(f'{WI.spinner(9)}{text}', "--color-status-working")
    if state == "queued":
        return W.spill(f'{ic("clock", 11)}wartet …', "--color-ink-muted")
    return W.spill("fehlgeschlagen", "--color-danger")


def entry(i, name, pills="", meta="", right="", icon=("branch", GIT), mono=True, state=None, error=""):
    failed = state == "failed"
    going = state in ("running", "queued")
    bg = (f"background: {wash('--color-danger', 6)}; box-shadow: inset 3px 0 0 var(--color-danger){', inset 0 1px 0 var(--color-border)' if i else ''};"
          if failed else SG.sep(i))
    nm = f'<span style="{MONO + "; " if mono else ""}font-size: 13px; font-weight: 550; {ELL}; {"opacity: 0.55;" if going else ""}">{name}</span>'
    top = f'<span style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; min-width: 0">{nm}{pills}{job_pill(state) if state else ""}</span>'
    if failed:
        low = (f'<span style="display: flex; gap: 6px; color: var(--color-danger); {MONO}; font-size: 11.5px; line-height: 1.45">'
               f'<span style="flex: none; margin-top: 1px">{ic("alert", 12)}</span><span>{error}</span></span>'
               f'<div style="display: flex; gap: 8px; margin-top: 4px">{btn("Erneut versuchen", "secondary", "refresh", True)}{btn("Verwerfen", "ghost", None, True)}</div>')
    else:
        bar = ('<span style="display: block; position: relative; width: 120px; height: 3px; border-radius: 3px; background: var(--color-wash); overflow: hidden; margin-top: 2px">'
               '<span style="position: absolute; left: 30%; width: 28%; top: 0; bottom: 0; background: var(--color-status-working)"></span></span>') if state == "running" else ""
        low = f'<span style="font-size: 11.5px; {DIM}; {ELL}">{meta}</span>{bar}'
    r = f'<span style="font-size: 11.5px; {DIM}; white-space: nowrap; flex: none">{right}</span>' if right and not failed else ""
    return (f'<div style="display: flex; align-items: {"flex-start" if failed else "center"}; gap: 12px; padding: 9px 14px; {bg}">'
            f'{lead(icon[0], icon[1] if not failed else "--color-danger", going)}'
            f'<div style="flex: 1; min-width: 0; display: grid; gap: 3px">{top}{low}</div>{r}</div>')


def repo_head(name, slug, tidy_n, remote_n, git_mb, open_=True, top=14):
    t = f'<span style="color: var(--color-success)">{tidy_n} aufräumbar</span> · ' if tidy_n else ""
    return (f'<div style="display: flex; align-items: center; gap: 8px; margin: {top}px 4px 6px">'
            f'<span style="width: 3px; height: 15px; border-radius: 2px; background: var({SG.hue(name)}); flex: none"></span>'
            f'<span style="flex: 1; min-width: 0; display: grid"><span style="display: flex; gap: 6px; align-items: baseline">'
            f'<span style="font-size: 16px; font-weight: 600">{name}</span><span style="{MONO}; font-size: 11px; {DIM}">{slug}</span></span>'
            f'<span style="font-size: 12px; {MUTED}">{t}{remote_n} Remote-Branches · {gb(git_mb)} .git</span></span>'
            f'<span style="display: inline-flex; {DIM}">{ic("chevron-down" if open_ else "chevron-right", 14)}</span></div>')


def sub_head(icon, title, meta, action=""):
    a = f'<div style="margin-top: 6px">{action}</div>' if action else ""
    return (f'<div style="margin: 12px 4px 6px"><div style="display: flex; align-items: center; gap: 7px; {DIM}">{ic(icon, 13)}'
            f'<span style="font-size: 13px; font-weight: 600; {MUTED}">{title}</span></div>'
            f'<div style="margin-top: 2px; padding-left: 20px; font-size: 12px; {MUTED}; {ELL}">{meta}</div>{a}</div>')


def pr(n, state):
    return W.spill({"merged": f"PR #{n} gemergt", "closed": f"PR #{n} geschlossen", "open": f"PR #{n} offen"}[state],
                   {"merged": "--color-success", "closed": "--color-ink-muted", "open": "--color-status-working"}[state])


def fold(i, text, note):
    return (f'<div style="display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 6px 14px; {SG.sep(i)} font-size: 12.5px; {MUTED}">'
            f'{ic("chevron-down", 12)}<span>{text} <span style="{DIM}">· {note}</span></span></div>')


# ---------------------------------------------------------------- Git

GIT_SUB = sub('12 Repos · <span style="color: var(--color-success)">31 aufräumbar</span> · nichts geht von selbst – jede Löschung läuft nach Bestätigung im Hintergrund')
GIT_CHIPS = [("Alle", None, None), ("Aufräumbar", 31, "--color-success"), ("Remote-Branches", 84, None), ("Lokal", 23, None),
             ("Stashes", 4, None), (".git", 12, None), ("Actions", 312, None), ("Alte PRs", 2, None)]

REMOTE = [
    ("TENDR-3601-bestellschluss", "merged", 3601, "vor 6 Tagen", "Martin", "Bestellschluss je Standort"),
    ("TENDR-3577-filter", "closed", 3577, "vor 9 Tagen", "Martin", "Filter für Lieferanten"),
    ("fix/login-redirect", None, None, "vor 3 Wochen", "Anna", "Redirect nach Login"),
]


def remote_rows(states=None):
    states = states or {}
    out = []
    for i, (name, st, n, age, who, subj) in enumerate(REMOTE):
        pills = pr(n, st) if st else W.spill("in main enthalten", "--color-success")
        state = states.get(name)
        err = "git push origin --delete: remote rejected (protected branch hook declined)" if state == "failed" else ""
        out.append(entry(len(out), name, pills, f"{who} · {subj}", age, state=state, error=err))
    return out


def remote_section(states=None, fold_tidy=True):
    rows = remote_rows(states)
    if fold_tidy:
        rows.append(fold(len(rows), "+ 9 weitere aufräumbare", "PR gemergt oder geschlossen, oder in main enthalten"))
    rows.append(fold(len(rows), "+ 6, die bleiben", "2 mit offenem PR, 1 hier ausgecheckt, 3 nicht gemergt ohne PR"))
    head = sub_head("up", "Remote-Branches auf origin",
                    '24 auf origin · <span style="color: var(--color-success)">12 aufräumbar</span> · <span style="color: var(--color-ink-dim)">geholt vor 4 Min.</span>',
                    btn("12 auf GitHub löschen …", "secondary", "trash", True))
    return head + SG.group(rows)


def local_section(state=None):
    rows = [entry(0, "TENDR-3540-export", W.spill("gemergt", "--color-success") + W.spill("Upstream weg", "--color-ink-muted"),
                  "origin/TENDR-3540-export · Export als CSV", "vor 2 Wochen", state=state),
            entry(1, "main", W.spill("geschützt", "--color-ink-muted"), "origin/main · Merge PR #3611", "vor 1 Std.", icon=("branch", "--color-ink-dim"))]
    return (sub_head("branch", "Lokale Branches", '7 · <span style="color: var(--color-success)">4 aufräumbar</span>', btn("4 löschen …", "secondary", "trash", True))
            + SG.group(rows))


def git_rest(gc_state=None):
    stash = entry(0, "stash@{0}", "", "WIP vor dem Rebase · TENDR-3490", "vor 2 Monaten", icon=("stack", "--color-status-waiting"))
    gc = entry(0, "1,4 GB", W.spill("lohnt sich", "--color-success"), "38 Packs, 2 114 lose Objekte (212 MB)", "",
               icon=("drive", GIT), state=gc_state)
    if gc_state == "running":
        gc = gc.replace("wird gelöscht …", "wird komprimiert …")
    art = entry(0, "Artifacts", W.spill("14,4 GB", "--color-ink-muted") + W.spill("144 älter als 7 Tage oder erledigt", "--color-success"),
                "151 Stück · 12 abgelaufen (schon frei)", "", icon=("download", "--color-hue-blue"), mono=False)
    return (sub_head("stack", "Stashes", '1 · <span style="color: var(--color-success)">1 älter als 30 Tage</span>') + SG.group([stash])
            + sub_head("drive", ".git", f'<span style="{MONO}">count-objects</span>', btn("Komprimieren …", "secondary", "drive", True)) + SG.group([gc])
            + sub_head("play", "GitHub Actions", '<b style="color: var(--color-ink)">15,1 GB</b> vom Speicherkontingent · <span style="color: var(--color-success)">14,4 GB aufräumbar</span>')
            + SG.group([art]))


def git_body():
    return (GIT_SUB + chips(GIT_CHIPS, "Alle") + repo_head("tendr", "sensedrive/tendr", 19, 24, 1434)
            + remote_section() + local_section())


def git_jobs_body():
    banner = (f'<div style="display: grid; gap: 2px; margin-top: 8px; padding: 10px 14px; border-radius: var(--radius-lg); background: {wash("--color-status-working", 12)}">'
              f'<div style="display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 600; color: var(--color-status-working)">{WI.spinner(13)}3 laufen …</div>'
              f'<div style="padding-left: 21px; font-size: 12px; {DIM}">Läuft im Hintergrund auf dem Server weiter – auch wenn du die App schließt.</div></div>')
    return (GIT_SUB + banner + chips(GIT_CHIPS, "Aufräumbar") + repo_head("tendr", "sensedrive/tendr", 16, 24, 1434)
            + remote_section({"TENDR-3601-bestellschluss": "running", "TENDR-3577-filter": "failed", "fix/login-redirect": "queued"}, False)
            + git_rest("running"))


def listbox(lines, more=0):
    out = []
    for i, (ok, name, why) in enumerate(lines):
        mark = ic("check", 13, "var(--color-success)", 2.2) if ok else ic("alert", 13, "var(--color-status-waiting)")
        out.append(f'<div style="display: flex; align-items: center; gap: 10px; padding: 6px 0; {SG.sep(i)}">{mark}'
                   f'<span style="flex: 1; min-width: 0; display: grid"><span style="{MONO}; font-size: 12.5px; {ELL}">{name}</span>'
                   f'<span style="font-size: 11.5px; {DIM}">{why}</span></span></div>')
    if more:
        out.append(f'<div style="font-size: 12.5px; {MUTED}; padding: 6px 0 2px; box-shadow: inset 0 1px 0 var(--color-border)">+ {more} weitere</div>')
    return f'<div style="margin-top: 10px; padding: 2px 12px; border-radius: var(--radius-row); background: var(--color-surface-raised)">{"".join(out)}</div>'


def git_bulk_sheet():
    lines = [(True, "TENDR-3601-bestellschluss", "PR #3601 gemergt"), (True, "TENDR-3577-filter", "PR #3577 geschlossen"),
             (True, "fix/login-redirect", "in main enthalten"), (True, "TENDR-3512-rechnung", "PR #3512 gemergt"),
             (True, "TENDR-3498-pdf", "PR #3498 gemergt")]
    inner = (f'<p style="margin: 6px 0 0; {MUTED}; font-size: 13.5px">Ihre Arbeit ist in main: der PR ist gemergt oder geschlossen, oder main enthält sie schon. '
             f'Keiner hat einen offenen PR, keiner ist hier ausgecheckt, alle sind älter als ein Tag. Hollr prüft vor jedem noch einmal, ob er auf GitHub noch so aussieht.</p>'
             + listbox(lines, 7)
             + f'<div style="display: flex; gap: 8px; margin-top: 12px; font-size: 13px; {MUTED}"><span style="flex: none; margin-top: 1px">{ic("info", 14)}</span>'
               f'<span>Bleiben: 2 mit offenem PR, 1 hier ausgecheckt, 3 nicht gemergt ohne PR. Ein gelöschter PR-Branch lässt sich auf der PR-Seite wiederherstellen.</span></div>')
    foot = WI.big_btn("12 löschen", "danger", "trash") + WI.big_btn("Abbrechen", "secondary") + WI.cmd("git push origin --delete …")
    return WI.sheet(130, "trash", "--color-danger", "12 Remote-Branches auf GitHub löschen?", "tendr · sensedrive/tendr", inner, foot)


def loud(title, text):
    return (f'<div style="display: grid; gap: 6px; margin-top: 10px; padding: 12px 14px; border-radius: var(--radius-row); font-size: 13px; {MUTED}; '
            f'background: {wash("--color-danger", 10)}; box-shadow: inset 0 0 0 1px {wash("--color-danger", 38)}">'
            f'<div style="display: flex; align-items: center; gap: 7px; font-size: 13.5px; font-weight: 650; color: var(--color-danger)">{ic("alert", 14)}{title}</div>{text}</div>')


def git_force_step1():
    inner = (f'<p style="margin: 6px 0 0; {MUTED}; font-size: 13.5px">Dieser Branch ist nicht aufräumbar: Nicht gemergt, kein PR. '
             f'Auf GitHub löschen geht nur mit einer zweiten Bestätigung.</p>'
             + listbox([(False, "spike/neue-suche", "Nicht gemergt, kein PR")]))
    foot = WI.big_btn("Weiter …", "secondary") + WI.big_btn("Abbrechen", "secondary") + WI.cmd("git push origin --delete spike/neue-suche")
    return WI.sheet(440, "trash", "--color-danger", "spike/neue-suche auf GitHub löschen?", "tendr · sensedrive/tendr", inner, foot)


def git_force_step2():
    inner = (loud("Nicht gemergt, kein PR",
                  "Diese Commits gibt es dann womöglich nirgends mehr: kein PR, über den sich der Branch wiederherstellen ließe.")
             + f'<p style="margin: 12px 0 0; {MUTED}; font-size: 13px">Letzter Commit vor 3 Wochen von Anna: Suche über Elasticsearch</p>')
    foot = WI.big_btn("Trotzdem löschen", "danger", "trash") + WI.big_btn("Abbrechen", "secondary") + WI.cmd("git push origin --delete spike/neue-suche")
    return WI.sheet(440, "trash", "--color-danger", "spike/neue-suche trotzdem löschen?", "tendr · sensedrive/tendr", inner, foot)


# ---------------------------------------------------------------- Prozesse

MEM = (24.0, 20.6, 3.4)
SUMS = [("agents", 2.1), ("dev", 1.9), ("browser", 1.3), ("containers", 1.3), ("other", 3.0)]


def memory_card():
    total, used, avail = MEM
    W_ = 330
    seg = lambda w, bg: f'<span style="width: {w}px; flex: none; {bg}"></span>'  # noqa: E731
    parts = "".join(seg(round(W_ * g / total), f"background: var({GROUP[k][1]})") for k, g in SUMS)
    system = used - sum(g for _, g in SUMS)
    parts += seg(round(W_ * system / total), "background: repeating-linear-gradient(135deg, var(--color-ink-dim) 0 3px, color-mix(in srgb, var(--color-ink-dim) 35%, transparent) 3px 6px)")
    bar = f'<div style="display: flex; height: 10px; border-radius: 6px; overflow: hidden; background: var(--color-wash); margin-top: 10px">{parts}</div>'
    f = lambda g: f"{g:.1f} GB".replace(".", ",")  # noqa: E731
    leg = "".join(f'<span style="display: inline-flex; align-items: center; gap: 6px; white-space: nowrap"><i style="width: 9px; height: 9px; border-radius: 3px; background: var({GROUP[k][1]})"></i>'
                  f'{GROUP[k][0]} <b style="{MONO}; color: var(--color-ink)">{f(g)}</b></span>' for k, g in SUMS)
    leg += (f'<span style="display: inline-flex; align-items: center; gap: 6px"><i style="width: 9px; height: 9px; border-radius: 3px; background: var(--color-ink-dim)"></i>'
            f'System &amp; komprimiert <b style="{MONO}; color: var(--color-ink)">{f(system)}</b></span>'
            f'<span style="display: inline-flex; align-items: center; gap: 6px"><i style="width: 9px; height: 9px; border-radius: 3px; background: var(--color-wash); box-shadow: inset 0 0 0 1px var(--color-border-strong)"></i>'
            f'verfügbar <b style="{MONO}; color: var(--color-ink)">{f(avail)}</b></span>'
            f'<span style="display: inline-flex; align-items: center; gap: 6px">Swap <b style="{MONO}; color: var(--color-ink)">6,4 GB</b>'
            f'<span style="display: block; width: 40px; height: 4px; border-radius: 4px; background: var(--color-wash); overflow: hidden"><span style="display: block; width: 80%; height: 100%; background: var(--color-status-waiting)"></span></span></span>')
    head = (f'<div style="display: flex; align-items: baseline; gap: 8px"><span style="flex: 1; font-size: var(--text-title); font-weight: 600">Arbeitsspeicher {f(used)} belegt</span>'
            f'{W.spill("Druck erhöht", "--color-status-waiting", True)}</div>'
            f'<div style="margin-top: 2px; font-size: 13px; {MUTED}">MacBook-Pro16 · <b style="color: var(--color-ink); font-weight: 600">{f(avail)} verfügbar</b> von {f(total)}</div>')
    grid = f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px 12px; margin-top: 10px; font-size: 12px; {MUTED}">{leg}</div>'
    return W.card(head + bar + grid + f'<div style="margin-top: 8px; font-size: 11px; {DIM}">aktualisiert vor 2 s</div>', "padding: 14px 14px 12px")


PROC_SUB = ('<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px"><span style="flex: 1; font-size: 13px; color: var(--color-ink-muted)">Speicher und Prozesse · '
            '<span style="color: var(--color-danger)">2 verwaist (2,1 GB)</span> · nichts endet von selbst</span>'
            + btn("Pause", "ghost", "pause", True) + '</div>')
PROC_CHIPS = [("Alle", 14, None), ("Verwaist", 2, "--color-danger"), ("Agenten", 4, None), ("Dev-Server", 4, None), ("Browser", 1, None),
              ("Container", 2, None), ("Sonstige", 3, None)]


def proc_row(i, group, name, title, meta, place, ports, mb, kids, up, pills="", state=None, error="", lock=False):
    var, icon = GROUP[group][1], GROUP[group][2]
    failed = state == "failed"
    bg = (f"background: {wash('--color-danger', 6)}; box-shadow: inset 3px 0 0 var(--color-danger){', inset 0 1px 0 var(--color-border)' if i else ''};"
          if failed else SG.sep(i))
    t = f'<span style="font-size: 12.5px; {MUTED}; {ELL}">{title}</span>' if title else ""
    st = ""
    if state == "ending":
        st = W.spill(f'{WI.spinner(9)}wird beendet … 4 s', "--color-status-working")
    elif failed:
        st = W.spill("fehlgeschlagen", "--color-danger")
    top = f'<span style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; min-width: 0"><b style="font-size: 13.5px; font-weight: 600">{name}</b>{t}{pills}{st}</span>'
    if failed:
        low = (f'<span style="display: flex; gap: 6px; color: var(--color-danger); {MONO}; font-size: 11.5px; line-height: 1.45">'
               f'<span style="flex: none; margin-top: 1px">{ic("alert", 12)}</span><span>{error}</span></span>'
               f'<div style="display: flex; gap: 6px; margin-top: 4px; flex-wrap: wrap">{btn("Nochmal", "secondary", "refresh", True)}'
               f'{btn("Hart beenden …", "danger", None, True)}{btn("Ausblenden", "ghost", None, True)}</div>')
    else:
        pl = "".join(f'<span style="{MONO}; font-size: 11px; padding: 1px 5px; border-radius: 5px; background: var(--color-wash)">:{p}</span>' for p in ports[:3])
        place_ = (f'<span style="display: inline-flex; align-items: center; gap: 5px"><span style="width: 3px; height: 11px; border-radius: 2px; background: var({SG.hue(place.split(" ")[0])})"></span>'
                  f'<span style="text-decoration: underline; text-decoration-color: var(--color-border-strong)">{place}</span></span>') if place else ""
        low = (f'<span style="{MONO}; font-size: 11px; {DIM}; {ELL}">{meta}</span>'
               + (f'<span style="display: flex; align-items: center; gap: 6px; font-size: 12px; {MUTED}">{place_}{pl}</span>' if place or ports else ""))
    full = max(3, round(56 * mb / 1640))
    right = (f'<div style="flex: none; display: grid; justify-items: end; align-content: start; gap: 5px">'
             f'<span style="{MONO}; font-size: 13px; font-weight: 600">{gb(mb)}</span>'
             f'<span style="display: flex; width: 56px; height: 4px; border-radius: 4px; background: var(--color-wash); overflow: hidden"><span style="width: {full}px; background: var({var})"></span></span>'
             + (f'<span style="font-size: 10.5px; {DIM}">+{kids} Unterproz.</span>' if kids else "")
             + ("" if failed or state else (f'<span style="{DIM}; display: inline-flex">{ic("key", 12)}</span>' if lock else f'<span style="font-size: 11px; {DIM}; white-space: nowrap">{up}</span>'))
             + '</div>')
    return (f'<div style="display: flex; align-items: flex-start; gap: 12px; padding: 9px 14px; {bg}">'
            f'<span style="width: 24px; height: 24px; border-radius: 6px; flex: none; display: inline-flex; align-items: center; justify-content: center; '
            f'background: {wash(var, 16)}; color: var({var})">{ic(icon, 13)}</span>'
            f'<div style="flex: 1; min-width: 0; display: grid; gap: 3px">{top}{low}</div>{right}</div>')


def group_head(group, count, size, top=16):
    name, var, _ = GROUP[group]
    return (f'<div style="display: flex; align-items: center; gap: 8px; margin: {top}px 4px 8px">'
            f'<span style="width: 3px; height: 15px; border-radius: 2px; background: var({var}); flex: none"></span>'
            f'<span style="font-size: 16px; font-weight: 600">{name}</span><span style="flex: 1"></span>'
            f'<span style="font-size: 12px; {MUTED}; white-space: nowrap">{count} · <b style="color: var(--color-ink); font-weight: 600">{size}</b></span></div>')


def other_rows(state=None):
    return [proc_row(0, "other", "Recto", "", "/Applications/Recto.app", "", [], 790, 4, "8 min · 3,2 %"),
            proc_row(1, "other", "mediaanalysisd", "", "/System/Library/…/mediaanalysisd", "", [], 609, 0, "", lock=True)]


def procs_body(dev_state=None):
    agents = [proc_row(0, "agents", "omp", "„Aufräumen: Prozesse“", "PID 99524 · ~/projects/hollr", "hollr", [], 1640, 12, "1 T 22 h · 3,8 %",
                       W.spill("offene Sitzung", "--color-success", True)),
              proc_row(1, "agents", "omp", "Hintergrunddienste", "PID 87234 · __omp_worker_daemon", "", [], 61, 0, "2 T 3 h · 0,0 %")]
    if dev_state == "failed":
        dev = [proc_row(0, "dev", "next dev", "", "Worktree gelöscht · ~/.herdr/worktrees/tendr/3601", "tendr · 3601", [3000], 812, 4, "",
                        W.spill("verwaist", "--color-danger", True), state="failed", error="läuft nach SIGTERM weiter: PID 41022, 41031"),
               proc_row(1, "dev", "yarn dev", "", "omp-Dienst dev-3653 · ~/.herdr/worktrees/tendr/3653", "tendr · 3653", [4022, 4471, 4855, 4226], 1080, 21,
                        "2 T 3 h · 2,1 %", state="ending")]
    else:
        dev = [proc_row(0, "dev", "yarn dev", "", "omp-Dienst dev-3653 · ~/.herdr/worktrees/tendr/3653", "tendr · 3653", [4022, 4471, 4855, 4226], 1080, 21, "2 T 3 h · 2,1 %"),
               proc_row(1, "dev", "next dev", "", '<span style="color: var(--color-danger)">Worktree gelöscht</span> · ~/.herdr/worktrees/tendr/3601', "tendr · 3601", [3000], 812, 4,
                        "4 T 2 h · 0,3 %", W.spill("verwaist", "--color-danger", True))]
    return (PROC_SUB + memory_card() + chips(PROC_CHIPS, "Alle")
            + group_head("other", "312 Prozesse", "3,0 GB") + SG.group(other_rows())
            + group_head("agents", "21 Prozesse", "2,1 GB") + SG.group(agents)
            + group_head("dev", "30 Prozesse", "1,9 GB") + SG.group(dev))


def procs_leftover_body():
    rows = [proc_row(0, "dev", "next dev", "", '<span style="color: var(--color-danger)">Worktree gelöscht</span> · ~/.herdr/worktrees/tendr/3601', "tendr · 3601", [3000], 812, 4,
                     "4 T 2 h · 0,3 %", W.spill("verwaist", "--color-danger", True))]
    brows = [proc_row(0, "browser", "Chromium (headless)", "", '<span style="color: var(--color-danger)">Elternprozess beendet</span> · Playwright', "", [], 1310, 8,
                      "6 h 12 min · 0,0 %", W.spill("verwaist", "--color-danger", True))]
    return (PROC_SUB + chips(PROC_CHIPS, "Verwaist")
            + group_head("dev", "30 Prozesse", "1,9 GB") + SG.group(rows)
            + group_head("browser", "9 Prozesse", "1,3 GB") + SG.group(brows))


def end_sheet():
    members = "".join(f'<div style="display: flex; gap: 10px"><span style="width: 52px; {DIM}">{p}</span><span style="width: 62px; text-align: right">{m}</span><span>{n}</span></div>'
                      for p, m, n in [(41010, "412 MB", "next-server"), (41022, "198 MB", "node"), (41031, "120 MB", "esbuild")])
    inner = (f'<p style="margin: 6px 0 0; {MUTED}; font-size: 13.5px">4 Prozesse enden mit ihm. Erst freundlich (SIGTERM) – was nach 10 s noch läuft, zeigt Hollr dir an.</p>'
             f'<div style="display: grid; gap: 4px; margin-top: 10px; padding: 10px 12px; border-radius: var(--radius-row); background: var(--color-surface-raised); {MONO}; font-size: 11.5px; {MUTED}">'
             f'{members}<div style="{DIM}">… und 1 weitere</div></div>'
             f'<div style="display: grid; gap: 2px; margin-top: 14px; font-size: 13.5px; {MUTED}"><span style="display: flex; align-items: center; gap: 8px">{ic("cpu", 15)}'
             f'Wird frei: <b style="color: var(--color-ink); {MONO}; font-size: 13px">812 MB</b></span>'
             f'<span style="padding-left: 23px; font-size: 12px; {DIM}">die Ports 3000 werden frei</span></div>')
    foot = WI.big_btn("Beenden", "danger", "stop") + WI.big_btn("Abbrechen", "secondary") + WI.cmd("kill -TERM 41010 41022 41031 …")
    return WI.sheet(300, "stop", "--color-danger", "Dev-Server beenden?", "Beendet PID 41010 next dev (tendr · 3601, Port 3000), 812 MB", inner, foot)


def kill_sheet():
    inner = loud("SIGKILL lässt keine Zeit zum Aufräumen",
                 "Offene Dateien, Sperren und temporäre Profile bleiben liegen. Für einen verwaisten Test-Browser ist das in Ordnung – für eine Datenbank nicht.")
    foot = WI.big_btn("Hart beenden", "danger", "stop") + WI.big_btn("Abbrechen", "secondary") + WI.cmd("kill -KILL 41022 41031")
    return WI.sheet(430, "stop", "--color-danger", "Hart beenden?", "next dev · 2 Prozesse laufen nach SIGTERM weiter, 812 MB", inner, foot)


def session_sheet():
    inner = (loud("Das ist der Agent hinter einer offenen Sitzung",
                  "Was er gerade tut, bricht ab. Der Space hollr bleibt offen, das Pane zeigt danach nur noch die Shell.")
             + f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 10px; font-size: 13px; {MUTED}">Lieber im Space selbst beenden? {btn("Space öffnen", "ghost", "layers", True)}</div>'
             + f'<p style="margin: 10px 0 0; {MUTED}; font-size: 13.5px">13 Prozesse enden mit ihm. Erst freundlich (SIGTERM) – was nach 10 s noch läuft, zeigt Hollr dir an.</p>')
    foot = WI.big_btn("Agent trotzdem beenden", "danger", "stop") + WI.big_btn("Abbrechen", "secondary") + WI.cmd("kill -TERM 99524 99530 99541 …")
    return WI.sheet(290, "stop", "--color-danger", "Agent einer offenen Sitzung beenden?", "Beendet PID 99524 omp (hollr, Sitzung „Aufräumen: Prozesse“), 1,6 GB", inner, foot)


# ---------------------------------------------------------------- Worktrees: Build-Ordner

def checkbox(on, off=False):
    if off:
        return f'<span style="width: 18px; height: 18px; border-radius: 5px; flex: none; box-shadow: inset 0 0 0 1.5px var(--color-border-strong); opacity: 0.5"></span>'
    if on:
        return (f'<span style="width: 18px; height: 18px; border-radius: 5px; flex: none; background: var(--color-brand); color: var(--color-on-brand); '
                f'display: inline-flex; align-items: center; justify-content: center">{ic("check", 12, stroke=3)}</span>')
    return '<span style="width: 18px; height: 18px; border-radius: 5px; flex: none; box-shadow: inset 0 0 0 1.5px var(--color-border-strong)"></span>'


def folder_row(i, path, kind, back, size, on=True, ok=("git-ignoriert", "package.json daneben"), soft="", hard=""):
    k = W.spill("Abhängigkeiten", "--color-status-waiting") if kind == "deps" else W.spill("Build-Ausgabe", "--color-hue-blue")
    marks = "".join(f'<span style="display: inline-flex; align-items: center; gap: 3px">{ic("check", 10, "var(--color-success)", 2.4)}{m}</span>' for m in ok)
    extra = (f'<span style="color: var(--color-status-waiting); display: inline-flex; gap: 4px; align-items: center">{ic("clock", 11)}{soft}</span>' if soft
             else f'<span style="color: var(--color-danger)">{hard}</span>' if hard else "")
    return (f'<div style="display: flex; align-items: flex-start; gap: 10px; padding: 9px 2px; {SG.sep(i)}">{checkbox(on, bool(hard))}'
            f'<span style="flex: 1; min-width: 0; display: grid; gap: 3px"><span style="display: flex; align-items: center; gap: 7px">'
            f'<span style="{MONO}; font-size: 12.5px; font-weight: 550; {ELL}; {"color: var(--color-ink-dim);" if hard else ""}">{path}</span>{k}</span>'
            f'<span style="font-size: 11.5px; {DIM}">{back}</span>'
            f'<span style="display: flex; flex-wrap: wrap; gap: 2px 10px; font-size: 11.5px; {DIM}">{marks}{extra}</span></span>'
            f'<span style="{MONO}; font-size: 12.5px; font-weight: 600; flex: none">{size}</span></div>')


def artifacts_sheet(force=False):
    rows = [folder_row(0, "node_modules", "deps", "kommt mit bun/npm install wieder – Download", "1,8 GB"),
            folder_row(1, "apps/web/.next", "build", "kommt mit next build wieder", "412 MB", on=force, ok=("git-ignoriert", "package.json daneben"),
                       soft="geändert vor 3 Std. – läuft gerade ein Install oder Build?"),
            folder_row(2, "vendor", "deps", "kommt mit composer install wieder – Download", "96 MB", on=False, ok=(),
                       hard="git verfolgt Dateien darin.")]
    warn = (f'<div style="display: flex; gap: 8px; margin-top: 12px; padding: 10px 12px; border-radius: var(--radius-row); font-size: 13px; color: var(--color-status-waiting); '
            f'background: {wash("--color-status-waiting", 9)}; box-shadow: inset 0 0 0 1px {wash("--color-status-waiting", 30)}">'
            f'<span style="flex: none; margin-top: 2px">{ic("alert", 14)}</span>Darunter sind Ordner, die sich in den letzten 24 Stunden geändert haben. Läuft gerade ein Install oder Build, bricht er ab.</div>') if force else ""
    size, n = ("2,2 GB", 2) if force else ("1,8 GB", 1)
    inner = (f'<p style="margin: 6px 0 0; {MUTED}; font-size: 13.5px">Nur Ordner, die git ignoriert und die ihr Projekt neu erzeugt. Abhängigkeiten kommen mit dem nächsten Install wieder (Download), Build-Ausgabe mit dem nächsten Build.</p>'
             f'<div style="display: flex; align-items: center; gap: 6px; margin-top: 10px; font-size: 12px; {MUTED}">{ic("info", 13)}Offen: 2 Shells, omp – stört nicht, sie bauen nichts in diesen Ordnern.</div>'
             f'<div style="margin-top: 10px; padding: 0 12px; border-radius: var(--radius-row); background: var(--color-surface-raised)">{"".join(rows)}</div>'
             + warn
             + f'<div style="display: grid; gap: 2px; margin-top: 12px; font-size: 13.5px; {MUTED}"><span style="display: flex; align-items: center; gap: 8px">{ic("drive", 15)}'
               f'Wird frei: <b style="color: var(--color-ink); {MONO}; font-size: 13px">{size}</b></span>'
               f'<span style="padding-left: 23px; font-size: 12px; {DIM}">{n} Ordner · davon Abhängigkeiten 1,8 GB (Download) · danach misst Hollr neu</span></div>')
    main = WI.big_btn("Trotzdem entfernen", "danger", "trash") if force else WI.big_btn("1 Ordner entfernen", "primary", "trash")
    foot = main + WI.big_btn("Abbrechen", "secondary") + WI.cmd("endgültig gelöscht, nicht im Papierkorb")
    return WI.sheet(90, "folder", "--color-brand", "Build-Ordner von TENDR-3540-export entfernen?", "~/.herdr/worktrees/tendr/3540 · Worktree", inner, foot)


QUIET = [("TENDR-3412-lieferscheine", "tendr", "vor 3 Wochen", "node_modules · .next", 2210), ("TENDR-3388-mwst", "tendr", "vor 4 Wochen", "node_modules", 1640),
         ("feature/ios-widgets", "hollr", "vor 16 Tagen", "node_modules · target", 1320), ("spike/bun-test", "magicfink", "vor 2 Monaten", "node_modules", 610)]


def quiet_sheet():
    lines = "".join(
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 7px 0; {SG.sep(i)}">{ic("check", 13, "var(--color-success)", 2.2)}'
        f'<span style="flex: 1; min-width: 0; display: grid"><span style="{MONO}; font-size: 12.5px; {ELL}">{b}</span>'
        f'<span style="font-size: 11.5px; {DIM}; {ELL}">{r} · {a} · {d}</span></span>'
        f'<span style="{MONO}; font-size: 12.5px; font-weight: 600; flex: none">{gb(mb)}</span></div>'
        for i, (b, r, a, d, mb) in enumerate(QUIET))
    inner = (f'<p style="margin: 6px 0 10px; {MUTED}; font-size: 13.5px">Seit 14 Tagen unberührt, in keinem Space offen, aber nicht aufräumbar. Die Worktrees bleiben – '
             f'nur node_modules &amp; Co. gehen und kommen beim nächsten Install oder Build wieder. Hollr prüft jeden Ordner vorher noch einmal (git-ignoriert, Manifest daneben, kein Prozess darin).</p>'
             f'<div style="padding: 2px 12px; border-radius: var(--radius-row); background: var(--color-surface-raised)">{lines}</div>'
             f'<div style="display: grid; gap: 2px; margin-top: 12px; font-size: 13.5px; {MUTED}"><span style="display: flex; align-items: center; gap: 8px">{ic("drive", 15)}'
             f'Wird frei: <b style="color: var(--color-ink); {MONO}; font-size: 13px">5,6 GB</b></span>'
             f'<span style="padding-left: 23px; font-size: 12px; {DIM}">Abhängigkeiten 4,9 GB (Download) · Build-Ausgabe 720 MB</span></div>')
    foot = WI.big_btn("4 Worktrees entschlacken", "primary", "trash") + WI.big_btn("Abbrechen", "secondary") + WI.cmd("endgültig, nicht im Papierkorb")
    return WI.sheet(150, "folder", "--color-brand", "Build-Ordner von 4 ruhigen Worktrees entfernen?", "", inner, foot)


def quiet_btn():
    return (f'<div style="display: flex; align-items: center; gap: 10px; margin-top: 10px; padding: 0 12px 0 14px; height: 46px; border-radius: var(--radius-lg); '
            f'background: var(--color-surface-raised); box-shadow: inset 0 0 0 1px var(--color-border)">'
            f'<span style="color: var(--color-status-waiting); display: inline-flex">{ic("folder", 16)}</span>'
            f'<span style="flex: 1; font-size: 14px; {ELL}"><b style="font-weight: 600">Build-Ordner ruhiger Worktrees</b> <span style="{MUTED}">· 5,6 GB frei</span></span>'
            f'<span style="font-size: 14px; font-weight: 600; color: var(--color-brand)">Entfernen …</span></div>')


def worktrees_body(build_job=None):
    name, _, _, rows, more = W.REPOS[0]
    body = [WI.main_row(name)]
    for j, w in enumerate(rows[:4]):
        body.append(WI.row(w, len(body)))
    if build_job == "running":
        body[2] = body[2].replace('<span style="display: flex; flex-wrap: wrap; gap: 4px 5px">',
                                  '<span style="display: flex; flex-wrap: wrap; gap: 4px 5px">'
                                  + W.spill(f'{WI.spinner(9)}Build-Ordner werden entfernt …', "--color-status-working"), 1)
    head = WI.rhead(name, len(rows) + more[0], sum(w[2] for w in rows) + more[1], 6)
    return (sub(WI.SUB) + WI.bulk_btn() + quiet_btn() + WI.chips().replace("margin: 14px", "margin: 10px", 1) + head + SG.group(body))


def worktrees_swipe_body():
    name, _, _, rows, more = W.REPOS[0]
    r = WI.row(rows[1], 1)
    act = lambda c, i, t: (f'<span style="width: 78px; display: grid; justify-items: center; align-content: center; gap: 4px; background: {c}; '  # noqa: E731
                           f'color: white; font-size: 12px; font-weight: 600">{ic(i, 19, stroke=2)}{t}</span>')
    swiped = (f'<div style="position: relative; overflow: hidden; box-shadow: inset 0 1px 0 var(--color-border)">'
              f'<div style="transform: translateX(-234px); background: var(--color-surface-raised)">{r}</div>'
              f'<div style="position: absolute; top: 0; bottom: 0; right: 0; display: flex">'
              f'{act("var(--color-danger)", "trash", "Entfernen")}{act("var(--color-status-waiting)", "folder", "Build-Ordner")}{act("var(--color-brand)", "layers", "Space")}</div></div>')
    body = [WI.main_row(name), WI.row(rows[0], 1), swiped, WI.row(rows[2], 3)]
    head = WI.rhead(name, len(rows) + more[0], sum(w[2] for w in rows) + more[1], 6)
    return sub(WI.SUB) + WI.chips().replace("margin: 14px", "margin: 10px", 1) + head + SG.group(body)


def write(name, frames, title):
    path = os.path.join(HERE, "..", "..", "pages", name)
    html = K.page(frames, title)
    open(path, "w").write(html)
    print("wrote", os.path.normpath(path), len(html.encode()))


if __name__ == "__main__":
    write("next-cleanup-iphone-2.html", [
        phone("Aufräumen · Git", "Git", git_body()),
        phone("Aufräumen · Git · läuft und fehlgeschlagen", "Git", git_jobs_body()),
        phone("Aufräumen · Git · Remote-Branches löschen", "Git", git_body(), git_bulk_sheet()),
        phone("Aufräumen · Git · nicht aufräumbar: erste Bestätigung", "Git", git_body(), git_force_step1()),
        phone("Aufräumen · Git · Trotzdem löschen: zweite Bestätigung", "Git", git_body(), git_force_step2()),
        phone("Aufräumen · Prozesse", "Prozesse", procs_body()),
        phone("Aufräumen · Prozesse · Verwaist", "Prozesse", procs_leftover_body()),
        phone("Aufräumen · Prozesse · Beenden (SIGTERM)", "Prozesse", procs_body(), end_sheet()),
        phone("Aufräumen · Prozesse · Agent einer offenen Sitzung", "Prozesse", procs_body(), session_sheet()),
        phone("Aufräumen · Prozesse · läuft und fehlgeschlagen", "Prozesse", procs_body("failed")),
        phone("Aufräumen · Prozesse · Hart beenden (SIGKILL)", "Prozesse", procs_body("failed"), kill_sheet()),
        phone("Aufräumen · Worktrees · Build-Ordner (Wischen)", "Worktrees", worktrees_swipe_body()),
        phone("Aufräumen · Worktrees · Build-Ordner entfernen", "Worktrees", worktrees_body(), artifacts_sheet()),
        phone("Aufräumen · Worktrees · Build-Ordner: Trotzdem entfernen", "Worktrees", worktrees_body(), artifacts_sheet(True)),
        phone("Aufräumen · Worktrees · Build-Ordner ruhiger Worktrees", "Worktrees", worktrees_body(), quiet_sheet()),
        phone("Aufräumen · Worktrees · Build-Ordner werden entfernt", "Worktrees", worktrees_body("running")),
        phone("Aufräumen · Git · hell", "Git", git_body(), theme="hollr-next-light"),
    ], "Aufräumen · Git, Prozesse, Build-Ordner · iPhone")
