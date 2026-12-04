"""Hollr Next – „Aufräumen“, round 2: Build-Ordner (pages/next-cleanup-2.html) and Mole (pages/next-cleanup-3.html).

Martin: „vielleicht könnte man noch Cleanup von node_modules über Mole oder so realisieren … es ist manchmal wichtig.“

1. Worktrees tab: every Hauptordner and worktree row gets „Build-Ordner …“ – the dialog lists the recreatable folders
   the scan measured (node_modules, target, .next, dist, build, .venv, vendor, Pods, DerivedData), each with its kind
   („Abhängigkeiten – kommen mit bun install wieder, Download“ / „Build-Ausgabe – kommt beim nächsten Build wieder“),
   its size and the checks: git-ignoriert, its manifest beside it (package.json, Cargo.toml …). A folder changed in the
   last 24 h starts unticked; ticking it turns the button into „Trotzdem entfernen“. A process working in the folder
   blocks the whole row („erst beenden“). Bulk: „Build-Ordner ruhiger Worktrees …“ – worktrees untouched for 14 days,
   in no space, not aufräumbar (those go whole). Each removal is a job on its row.
2. Caches tab, macOS: a „Mole“ section (tw93/Mole, `mo`). Installed: `mo purge --dry-run` as a list (project, folder,
   kind, size) with „Alle mit Mole entfernen …“ (`mo purge --yes`; Mole's own rule: nothing touched in the last 7 days)
   and `mo clean --dry-run` as groups with „Mit Mole aufräumen …“ – the confirmation says it empties the Trash and that
   system-level parts are skipped (Hollr never runs sudo). Not installed: what Mole would add + „Mole installieren“
   (`brew install mole`, a job).
"""
import sys

sys.path.insert(0, "/Users/martin/projects/hollr/design/tools/next")
from next_kit import *  # noqa
import next_kit as K
import start_gen as SG
import worktrees_gen as W
import worktrees2_gen as W2
import cleanup_gen as CG

MONO, DIM, MUTED, ELL, wash = W.MONO, W.DIM, W.MUTED, W.ELL, W.wash
K.ICONS["package"] = "M16.5 9.4 7.55 4.24M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16zM3.27 6.96 12 12.01l8.73-5.05M12 22.08V12"
K.ICONS["hammer"] = "m15 12-8.5 8.5c-.83.83-2.17.83-3 0 0 0 0 0 0 0a2.12 2.12 0 0 1 0-3L12 9M17.64 15 22 10.64M20.91 11.7l-1.25-1.25c-.6-.6-.93-1.4-.93-2.25v-.86L16.01 4.6a5.56 5.56 0 0 0-3.94-1.64H9l.92.82A6.18 6.18 0 0 1 12 8.4v1.56l2 2h2.47l2.26 1.91"

DEP = ("Abhängigkeiten", "--color-hue-orange")
OUT = ("Build-Ausgabe", "--color-hue-blue")


def kind_pill(k):
    label, var = k
    return W.spill(label, var)


def check_ok(text):
    return (f'<span style="display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; color: var(--color-ink-dim)">'
            f'{ic("check", 11, "var(--color-success)", 2.4)}{text}</span>')


# ---------------------------------------------------------------- the Worktrees tab with the new action

def wt_sub():
    return (f'<div style="display: flex; align-items: center; gap: 8px">'
            f'<div style="flex: 1; display: grid; gap: 3px; font-size: 13px; {MUTED}"><span>31 Worktrees in 3 Repos · von herdr, Sandcastle, orca, buzz, Codex und von Hand</span>'
            f'<span style="font-size: 12px; {DIM}">Hauptordner 17,8 GB · davon Build-Ordner 15,7 GB</span></div>'
            f'{btn("Neu prüfen", "ghost", "refresh")}{btn("Build-Ordner ruhiger Worktrees …", "secondary", "package")}'
            f'{btn("13 Aufräumbare entfernen …", "secondary", "trash")}</div>')


def main_row_action(name, path, mb, hover=False, state=None, error=""):
    """the Hauptordner row, now with „Build-Ordner …“ on hover"""
    base = W.main_row(name, path, mb)
    if state == "running":
        base = base.replace('<span style="font-size: 13px; font-weight: 600">Hauptordner</span>',
                            '<span style="font-size: 13px; font-weight: 600">Hauptordner</span>' + running_pill("Build-Ordner werden entfernt …"))
    if hover:
        acts = (f'<div style="display: flex; align-items: center; gap: 4px; flex: none; align-self: center">'
                f'{W.icon_btn("finder", "Im Finder zeigen", "var(--color-ink-muted)")}{btn("Build-Ordner …", "secondary", "package", True)}</div>')
        i = base.rindex("</div>")
        base = base[:i] + acts + base[i:]
    return base


def running_pill(text, working=True):
    return (f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 18px; padding: 0 8px 0 6px; border-radius: var(--radius-pill); '
            f'background: {wash("--color-status-working" if working else "--color-ink-dim", 15)}; color: var({"--color-status-working" if working else "--color-ink-muted"}); '
            f'font-size: 11px; font-weight: 550; white-space: nowrap; margin-left: 6px">{W2.spinner(size=10) if working else ic("clock", 11)}{text}</span>')


def wt_row_action(w, i, hover=False, state=None, error=""):
    row = W.wt_row(w, i, hover=False)
    if hover:
        acts = (btn("Space öffnen", "ghost", "layers", True) + W.icon_btn("finder", "Im Finder zeigen", "var(--color-ink-muted)")
                + btn("Build-Ordner …", "secondary", "package", True) + btn("Entfernen", "danger", "trash", True))
        row = row.replace(f'<span title="Mehr" style="width: 28px; text-align: center; {DIM}; font-size: 15px">⋯</span>', acts)
        row = row.replace(f'{SG.sep(i)} ">', f'{SG.sep(i)} background: var(--color-field);">', 1)
    if state == "running":
        row = row.replace(W.tool_pill(w[1]), W.tool_pill(w[1]) + running_pill("Build-Ordner werden entfernt …"), 1)
        row = row.replace(f'<span title="Mehr" style="width: 28px; text-align: center; {DIM}; font-size: 15px">⋯</span>', "")
    if state == "failed":
        row = row.replace(W.tool_pill(w[1]), W.tool_pill(w[1]) + W.spill("Build-Ordner: fehlgeschlagen", "--color-danger"), 1)
        err = (f'<div style="display: flex; align-items: flex-start; gap: 6px; font-size: 12px; color: var(--color-danger); min-width: 0">'
               f'{ic("alert", 13, style="margin-top: 2px")}<span style="{MONO}; font-size: 11.5px; line-height: 1.45">{error}</span></div>')
        a = row.index('<div style="display: flex; align-items: center; gap: 0; font-size: 11.5px')
        b = row.index("</div>", a) + len("</div>")
        row = row[:a] + err + row[b:]
        row = row.replace(f'<span title="Mehr" style="width: 28px; text-align: center; {DIM}; font-size: 15px">⋯</span>',
                          btn("Erneut versuchen", "secondary", "refresh", True) + btn("Verwerfen", "ghost", None, True))
        row = row.replace(f'{SG.sep(i)} ">', f'{SG.sep(i)} background: {wash("--color-danger", 6)};">', 1)
    return row


def wt_tab(rows_html, repo_head):
    return (CG.header("Was auf MacBook-Pro16 Platte und Speicher belegt – und was davon weg kann")
            + CG.disk(**CG.MAC, parts=CG.MAC_PARTS) + CG.tabs("wt", CG.tab_items(docker="3,3 GB", caches="3,4 GB", wt="12,4 GB", procs="538"))
            + '<div style="height: 16px"></div>' + wt_sub() + W.chips() + repo_head + SG.group(rows_html))


def tab_items_git():
    items = CG.tab_items(docker="3,3 GB", caches="3,4 GB", wt="12,4 GB", procs="538")
    return items[:3] + [("git", "Git", "git", "")] + items[3:]


HOLLR_HEAD = W.repo_head("hollr", "~/projects/hollr", 3, 1062, 12000, 1)
TENDR_HEAD = W.repo_head("tendr", "~/projects/tendr", 21, 26200, 4300, 10)


def frame_main_dialog():
    rows = [main_row_action("hollr", "~/projects/hollr", 12000, hover=True)] + [W.wt_row(w, i + 1) for i, w in enumerate(W.HOLLR)]
    return CG.column(wt_tab(rows, HOLLR_HEAD))


def frame_rows_jobs():
    T = W.TENDR
    rows = [main_row_action("tendr", "~/projects/tendr", 4300, state="running"),
            W.wt_row(T[0], 1), W.wt_row(T[1], 2), wt_row_action(T[3], 3, hover=True), wt_row_action(T[4], 4, state="running"),
            wt_row_action(T[6], 5, state="failed", error="node_modules: rm: …/node_modules/.bin/vite: Permission denied – 1,9 GB blieben stehen"),
            W.wt_row(T[7], 6), W.wt_row(T[8], 7)]
    return CG.column(wt_tab(rows, TENDR_HEAD))


# ---------------------------------------------------------------- the Build-Ordner dialog

def folder_line(i, path, mb, kind, back, checks, on=True, recent=None):
    box = (f'<span style="width: 16px; height: 16px; border-radius: 5px; flex: none; display: inline-flex; align-items: center; justify-content: center; '
           f'{"background: var(--color-brand); color: var(--color-on-brand);" if on else "box-shadow: inset 0 0 0 1.5px var(--color-border-strong);"}">'
           f'{ic("check", 11, stroke=3) if on else ""}</span>')
    rec = (f'<span style="display: inline-flex; align-items: center; gap: 4px; color: var(--color-status-waiting); white-space: nowrap">{ic("clock", 11)}{recent}</span>'
           if recent else "")
    return (f'<div style="display: flex; align-items: flex-start; gap: 10px; padding: 9px 2px; {SG.sep(i)}">'
            f'<span style="margin-top: 1px; display: inline-flex">{box}</span>'
            f'<div style="flex: 1; min-width: 0; display: grid; gap: 3px">'
            f'<div style="display: flex; align-items: center; gap: 7px; min-width: 0"><span style="{MONO}; font-size: 12.5px; font-weight: 550; {ELL}">{path}</span>{kind_pill(kind)}</div>'
            f'<div style="display: flex; flex-wrap: wrap; gap: 2px 10px; font-size: 11.5px; {DIM}"><span>{back}</span>{"".join(check_ok(c) for c in checks)}{rec}</div></div>'
            f'<span style="width: 64px; text-align: right; {MONO}; font-size: 12.5px; font-weight: 600; flex: none">{W.gb(mb)}</span></div>')


def artifacts_dialog():
    lines = [
        folder_line(0, "desktop/src-tauri/target", 12030, OUT, "kommt beim nächsten cargo build wieder", ["git-ignoriert", "Cargo.toml daneben"]),
        folder_line(1, "desktop/node_modules", 190, DEP, "kommt mit bun install wieder – Download", ["git-ignoriert", "package.json daneben"]),
        folder_line(2, "plugins/sandcastle/node_modules", 70, DEP, "kommt mit bun install wieder – Download", ["git-ignoriert", "package.json daneben"]),
        folder_line(3, "server/node_modules", 70, DEP, "kommt mit bun install wieder – Download", ["git-ignoriert", "package.json daneben"],
                    on=False, recent="geändert vor 2 Std. – läuft gerade ein Install?"),
    ]
    inner = (f'<div style="display: flex; align-items: center; gap: 10px"><span style="width: 32px; height: 32px; border-radius: var(--radius-md); '
             f'background: {wash("--color-hue-orange", 16)}; color: var(--color-hue-orange); display: inline-flex; align-items: center; justify-content: center">{ic("package", 16)}</span>'
             f'<div style="display: grid"><b style="font-size: var(--text-title); font-weight: 600">Build-Ordner von hollr entfernen?</b>'
             f'<span style="{MONO}; font-size: 12px; {MUTED}">~/projects/hollr · Hauptordner</span></div></div>'
             f'<p style="margin: 14px 0 10px; font-size: 13px; {MUTED}">Nur Ordner, die git ignoriert und die ihr Projekt neu erzeugt. Abhängigkeiten kommen mit dem nächsten Install '
             f'wieder (Download), Build-Ausgabe mit dem nächsten Build. Kein Prozess arbeitet gerade in hollr.</p>'
             f'<div style="padding: 0 12px; border-radius: var(--radius-row); background: var(--color-field)">{"".join(lines)}</div>'
             f'<div style="display: flex; align-items: center; gap: 8px; margin: 14px 0 0; font-size: 13px; {MUTED}">{ic("drive", 15)}'
             f'Wird frei: <b style="color: var(--color-ink); {MONO}; font-size: 12.5px">12,3 GB</b><span style="{DIM}">· 3 Ordner · danach misst Hollr neu</span></div>'
             f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 20px"><span style="font-size: 11.5px; {DIM}">endgültig gelöscht, nicht im Papierkorb</span>'
             f'<span style="flex: 1"></span>{btn("Abbrechen", "secondary")}{btn("3 Ordner entfernen", "primary", "trash")}</div>')
    return W.scrim(W.dialog(620, inner))


def artifacts_blocked_dialog():
    lines = [
        folder_line(0, "node_modules", 1940, DEP, "kommt mit bun install wieder – Download", ["git-ignoriert", "package.json daneben"]),
        folder_line(1, "apps/backoffice/dist", 40, OUT, "kommt beim nächsten Build wieder", ["git-ignoriert", "package.json daneben"]),
    ]
    procs = "".join(f'<div style="display: flex; gap: 10px; font-size: 12.5px"><span style="{MONO}; font-size: 12px; width: 52px; {DIM}">{pid}</span>'
                    f'<span style="{MONO}; font-size: 12px; {ELL}">{cmd}</span></div>' for pid, cmd in [("48122", "node …/vite --port 5173"), ("48310", "bun test --watch")])
    box = (f'<div style="display: grid; gap: 7px; padding: 12px 14px; border-radius: var(--radius-row); margin-bottom: 12px; '
           f'background: {wash("--color-danger", 8)}; box-shadow: inset 0 0 0 1px {wash("--color-danger", 30)}">'
           f'<div style="display: flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 600; color: var(--color-danger)">{ic("alert", 14)}'
           f'2 Prozesse arbeiten in diesem Worktree – erst beenden</div>{procs}'
           f'<span style="font-size: 12px; {MUTED}">Hollr löscht nichts, worin gerade etwas läuft. Beenden geht unter „Prozesse“.</span></div>')
    inner = (f'<div style="display: flex; align-items: center; gap: 10px"><span style="width: 32px; height: 32px; border-radius: var(--radius-md); '
             f'background: {wash("--color-hue-orange", 16)}; color: var(--color-hue-orange); display: inline-flex; align-items: center; justify-content: center">{ic("package", 16)}</span>'
             f'<div style="display: grid"><b style="font-size: var(--text-title); font-weight: 600">Build-Ordner von TENDR-1106-touren-stopps entfernen?</b>'
             f'<span style="{MONO}; font-size: 12px; {MUTED}">~/.herdr/worktrees/tendr/3577</span></div></div><div style="height: 14px"></div>'
             f'{box}<div style="padding: 0 12px; border-radius: var(--radius-row); background: var(--color-field); opacity: 0.6">{"".join(lines)}</div>'
             f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 20px"><span style="flex: 1"></span>{btn("Zu Prozesse", "ghost", "cpu")}'
             f'{btn("Schließen", "secondary")}<span role="button" style="display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 14px; border-radius: var(--radius-md); '
             f'background: var(--color-brand); color: var(--color-on-brand); font-size: var(--text-note); font-weight: 600; opacity: 0.4">{ic("trash", 15)}2 Ordner entfernen</span></div>')
    return W.scrim(W.dialog(620, inner))


def bulk_dialog():
    rows = [("feature/queue-2026-11-24-1402", "tendr", "vor 16 Tagen", 1990, "node_modules"),
            ("sc/tendr-1128-e2e", "tendr", "vor 19 Tagen", 1480, "node_modules · .next"),
            ("hotfix/rechnung-pdf", "tendr", "vor 23 Tagen", 1210, "node_modules"),
            ("TENDR-1044-fahrer-app", "tendr", "vor 26 Tagen", 540, "node_modules"),
            ("codex/inbox-sync", "hollr", "vor 15 Tagen", 520, "node_modules · target"),
            ("kartenansicht-raster", "magicfink", "vor 15 Tagen", 810, "node_modules")]
    lines = "".join(f'<div style="display: flex; align-items: center; gap: 10px; height: 34px; {SG.sep(i)} padding: 0 2px">'
                    f'{ic("check", 13, "var(--color-success)", 2.2)}<span style="{MONO}; font-size: 12px; {ELL}; flex: 1; min-width: 0">{b}</span>'
                    f'<span style="font-size: 11.5px; {DIM}; white-space: nowrap">{r} · {age} · {d}</span>'
                    f'<span style="width: 62px; text-align: right; {MONO}; font-size: 12px; font-weight: 600; flex: none">{W.gb(mb)}</span></div>'
                    for i, (b, r, age, mb, d) in enumerate(rows))
    inner = (f'<b style="font-size: var(--text-title); font-weight: 600">Build-Ordner von 6 ruhigen Worktrees entfernen?</b>'
             f'<p style="margin: 6px 0 14px; font-size: 13px; {MUTED}">Seit 14 Tagen unberührt, in keinem Space offen, aber nicht aufräumbar (offene Arbeit, nicht gemergt). '
             f'Die Worktrees bleiben – nur node_modules & Co. gehen und kommen beim nächsten Install/Build wieder. Hollr prüft jeden Ordner noch einmal '
             f'(git-ignoriert, Manifest daneben, kein Prozess darin).</p>'
             f'<div style="padding: 6px 12px; border-radius: var(--radius-row); background: var(--color-field)">{lines}</div>'
             f'<div style="display: flex; align-items: center; gap: 8px; margin: 14px 0 0; font-size: 13px; {MUTED}">{ic("drive", 15)}'
             f'Wird frei: <b style="color: var(--color-ink); {MONO}; font-size: 12.5px">6,4 GB</b><span style="{DIM}">· Abhängigkeiten 6,1 GB (Download) · Build-Ausgabe 0,3 GB</span></div>'
             f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 20px"><span style="font-size: 11.5px; {DIM}">endgültig, nicht im Papierkorb</span>'
             f'<span style="flex: 1"></span>{btn("Abbrechen", "secondary")}{btn("6 Worktrees entschlacken", "primary", "package")}</div>')
    return W.scrim(W.dialog(640, inner))


# ---------------------------------------------------------------- Caches › Mole

PURGE = [  # project, folder, kind, size, age
    ("~/projects/hollr/desktop/src-tauri", "target", OUT, 12030, "3 Wochen"),
    ("~/projects/tendr", "node_modules", DEP, 1760, "12 Tage"),
    ("~/.herdr/worktrees/tendr/3653", "node_modules", DEP, 1760, "9 Tage"),
    ("~/projects/hollr/desktop", "node_modules", DEP, 190, "2 Wochen"),
    ("~/projects/tendr/apps/backoffice", "dist", OUT, 30, "12 Tage"),
]
CLEAN = [("User essentials", "App-Caches 2,4 GB · Logs 12,8 MB · Papierkorb 9 Einträge", 2470),
         ("Browser", "Brave 1,1 GB · Safari 642 MB", 1740),
         ("Entwickler-Werkzeuge", "npm, Homebrew, Xcode-Archive", 980),
         ("Reste deinstallierter Apps", "4 Apps", 210)]


def mole_box(inner, top=18):
    return f'<div style="margin-top: {top}px">{inner}</div>'


def mole_head(sub, acts=""):
    return (f'<div style="display: flex; align-items: center; gap: 10px; margin: 22px 2px 8px">'
            f'<span style="width: 22px; height: 22px; border-radius: 6px; background: {wash("--color-hue-purple", 18)}; color: var(--color-hue-purple); display: inline-flex; '
            f'align-items: center; justify-content: center; font-size: 13px">🐹</span>'
            f'<span style="font-size: 15px; font-weight: 600">Mole</span><span style="font-size: 12px; {DIM}">{sub}</span><span style="flex: 1"></span>{acts}</div>')


def purge_rows(state=None):
    out = []
    for i, (proj, folder, kind, mb, age) in enumerate(PURGE):
        pills = kind_pill(kind)
        meta = CG.dotsep(f'<span style="{MONO}">{proj}</span>', f"zuletzt geändert vor {age}")
        out.append(CG.row(i, mb / 1024, 12.03, folder, pills, meta, "Mole räumt auf …" if state and i == 0 else "", "", var="--color-hue-purple",
                          state=state if i == 0 else ("queued" if state else None)))
    return out


def clean_rows():
    return [CG.row(i, mb / 1024, 2.47, name, "", f'<span>{detail}</span>', "", "", var="--color-hue-purple", mono=False)
            for i, (name, detail, mb) in enumerate(CLEAN)]


def mole_installed(purge_state=None):
    purge_head = (f'<div style="display: flex; align-items: baseline; gap: 9px; margin: 14px 2px 8px"><span style="font-size: 13.5px; font-weight: 600">Projekt-Artefakte</span>'
                  f'<span style="font-size: 12px; {DIM}">mo purge --dry-run · nur was 7 Tage unberührt ist</span><span style="flex: 1"></span>'
                  f'<span style="font-size: 12px; {MUTED}">5 · <b style="color: var(--color-ink); {MONO}">15,8 GB</b></span>'
                  f'{btn("Alle mit Mole entfernen …", "secondary", "trash", True)}</div>')
    clean_head = (f'<div style="display: flex; align-items: baseline; gap: 9px; margin: 18px 2px 8px"><span style="font-size: 13.5px; font-weight: 600">Caches, Logs, Papierkorb</span>'
                  f'<span style="font-size: 12px; {DIM}">mo clean --dry-run · ohne Systemteile (bräuchten Administrator)</span><span style="flex: 1"></span>'
                  f'<span style="font-size: 12px; {MUTED}"><b style="color: var(--color-ink); {MONO}">5,3 GB</b></span>'
                  f'{btn("Mit Mole aufräumen …", "secondary", "trash", True)}</div>')
    return (mole_head("Mole 1.75.0 · Vorschau vor 6 Min.", btn("Vorschau neu", "ghost", "refresh", True))
            + purge_head + SG.group(purge_rows(purge_state)) + clean_head + SG.group(clean_rows()))


def mole_missing():
    adds = [("package", "Projekt-Artefakte in allen Projektordnern", "node_modules, target, dist … mit Moles eigener Regel: nichts, was in 7 Tagen angefasst wurde"),
            ("folder", "App-Caches, Logs, Browser-Caches", "was Hollrs Liste oben nicht kennt – in Gruppen, mit Vorschau"),
            ("trash", "Reste deinstallierter Apps und der Papierkorb", "Mole leert ihn mit – die Bestätigung sagt es jedes Mal")]
    lis = "".join(f'<div style="display: flex; gap: 10px; align-items: flex-start"><span style="color: var(--color-hue-purple); margin-top: 1px">{ic(i, 15)}</span>'
                  f'<div style="display: grid; gap: 1px"><span style="font-size: 13px; font-weight: 550">{a}</span><span style="font-size: 12px; {DIM}">{b}</span></div></div>'
                  for i, a, b in adds)
    card_ = card(f'<div style="display: flex; gap: 16px; align-items: flex-start"><div style="flex: 1; display: grid; gap: 12px">'
                 f'<span style="font-size: 13px; {MUTED}">Mole (tw93/Mole, frei, GPL) räumt auf dem Mac auf, was Hollrs eigene Liste nicht abdeckt. '
                 f'Hollr zeigt immer erst Moles Vorschau und lässt es nur nach deiner Bestätigung laufen – nie mit sudo.</span>{lis}</div>'
                 f'<div style="display: grid; gap: 6px; justify-items: end">{btn("Mole installieren", "primary", "download")}'
                 f'<span style="{MONO}; font-size: 11.5px; {DIM}">brew install mole</span></div></div>', "padding: 16px 18px")
    return mole_head("nicht installiert") + card_


def caches_list():
    return SG.group([CG.cache_row(i, c) for i, c in enumerate(CG.CACHES)])


def caches_tab(mole, theme_scope="MacBook-Pro16"):
    return CG.column(CG.caches_head() + CG.disk(**CG.MAC, parts=CG.MAC_PARTS) + CG.tabs("caches", tab_items_git())
                     + CG.section("Caches", '<span style="color: var(--color-success)">2,4 GB leerbar</span>', 18) + caches_list() + mole)


def purge_dialog():
    lines = "".join(f'<div style="display: flex; align-items: center; gap: 10px; height: 34px; {SG.sep(i)} padding: 0 2px">'
                    f'<span style="{MONO}; font-size: 12px; {ELL}; flex: 1; min-width: 0">{p}/{f}</span>{kind_pill(k)}'
                    f'<span style="width: 62px; text-align: right; {MONO}; font-size: 12px; font-weight: 600; flex: none">{W.gb(mb)}</span></div>'
                    for i, (p, f, k, mb, _) in enumerate(PURGE))
    warn = (f'<div style="display: flex; align-items: flex-start; gap: 8px; margin: 12px 0 0; padding: 10px 12px; border-radius: var(--radius-row); font-size: 13px; font-weight: 550; '
            f'color: var(--color-status-waiting); background: {wash("--color-status-waiting", 9)}; box-shadow: inset 0 0 0 1px {wash("--color-status-waiting", 30)}">'
            f'{ic("alert", 14, style="margin-top: 2px")}Endgültig – Mole löscht sie direkt, ohne Papierkorb und ohne Rückgängig.</div>')
    inner = (f'<b style="font-size: var(--text-title); font-weight: 600">5 Projekt-Artefakte mit Mole entfernen?</b>'
             f'<p style="margin: 6px 0 14px; font-size: 13px; {MUTED}">Genau diese Liste aus Moles Vorschau. Findet Mole beim Lauf etwas Neues dazu, bricht Hollr ab und zeigt die neue Vorschau. '
             f'Abhängigkeiten (node_modules) brauchen einen Download, Build-Ausgabe (target, dist) baut sich offline neu.</p>'
             f'<div style="padding: 6px 12px; border-radius: var(--radius-row); background: var(--color-field)">{lines}</div>{warn}'
             f'<div style="display: flex; align-items: center; gap: 8px; margin: 14px 0 0; font-size: 13px; {MUTED}">{ic("drive", 15)}'
             f'Wird frei: <b style="color: var(--color-ink); {MONO}; font-size: 12.5px">15,8 GB</b><span style="{DIM}">· Abhängigkeiten 3,6 GB · Build-Ausgabe 12,1 GB</span></div>'
             f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 20px"><span style="font-size: 11.5px; {DIM}; {MONO}">mo purge --yes</span>'
             f'<span style="flex: 1"></span>{btn("Abbrechen", "secondary")}'
             f'<span role="button" style="display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 14px; border-radius: var(--radius-md); background: var(--color-danger); color: white; font-size: var(--text-note); font-weight: 600">'
             f'{ic("trash", 15)}5 endgültig entfernen</span></div>')
    return W.scrim(W.dialog(620, inner))


def clean_dialog():
    lines = "".join(f'<div style="display: flex; align-items: center; gap: 10px; height: 34px; {SG.sep(i)} padding: 0 2px">'
                    f'<span style="font-size: 12.5px; font-weight: 550; flex: none">{n}</span><span style="font-size: 11.5px; {DIM}; {ELL}; flex: 1; min-width: 0">{d}</span>'
                    f'<span style="width: 62px; text-align: right; {MONO}; font-size: 12px; font-weight: 600; flex: none">{W.gb(mb)}</span></div>'
                    for i, (n, d, mb) in enumerate(CLEAN))
    box = lambda var, icon, text: (f'<div style="display: flex; align-items: flex-start; gap: 8px; margin: 10px 0 0; padding: 10px 12px; border-radius: var(--radius-row); font-size: 13px; '  # noqa: E731
                                   f'color: var({var}); background: {wash(var, 9)}; box-shadow: inset 0 0 0 1px {wash(var, 30)}">{ic(icon, 14, style="margin-top: 2px")}<span>{text}</span></div>')
    inner = (f'<b style="font-size: var(--text-title); font-weight: 600">Mit Mole aufräumen?</b>'
             f'<p style="margin: 6px 0 12px; font-size: 13px; {MUTED}">Mole sucht beim Lauf neu – die Gruppen sind seine letzte Vorschau (die ganze Liste: ~/.config/mole/clean-list.txt). '
             f'Was Mole entfernt, ist endgültig weg.</p>'
             f'<div style="padding: 6px 12px; border-radius: var(--radius-row); background: var(--color-field)">{lines}</div>'
             + box("--color-status-waiting", "trash", "<b>Der Papierkorb wird geleert</b> (9 Einträge) – außer du schützt ihn in <span style=\"font-family: var(--font-mono)\">mo clean --whitelist</span>.")
             + box("--color-ink-muted", "lock", "Systemweite Caches lässt Mole aus: sie bräuchten Administrator-Rechte, und Hollr ruft Mole nie mit sudo auf.")
             + f'<div style="display: flex; align-items: center; gap: 8px; margin: 14px 0 0; font-size: 13px; {MUTED}">{ic("drive", 15)}'
               f'Wird frei: etwa <b style="color: var(--color-ink); {MONO}; font-size: 12.5px">5,3 GB</b></div>'
               f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 20px"><span style="font-size: 11.5px; {DIM}; {MONO}">mo clean</span>'
               f'<span style="flex: 1"></span>{btn("Abbrechen", "secondary")}{btn("Mit Mole aufräumen", "primary", "trash")}</div>')
    return W.scrim(W.dialog(600, inner))


if __name__ == "__main__":
    # two pages: each stays well under Recto's size envelope
    SG.write("next-cleanup-2.html", [
        CG.desk("Worktrees · Build-Ordner entfernen", frame_main_dialog(), "Worktrees", scope="MacBook-Pro16", overlay=artifacts_dialog()),
        CG.desk("Worktrees · Build-Ordner: Prozess läuft", frame_rows_jobs(), "Worktrees", scope="MacBook-Pro16", overlay=artifacts_blocked_dialog()),
        CG.desk("Worktrees · Build-Ordner ruhiger Worktrees", frame_rows_jobs(), "Worktrees", scope="MacBook-Pro16", overlay=bulk_dialog()),
        CG.desk("Worktrees · Build-Ordner läuft / fehlgeschlagen", frame_rows_jobs(), "Worktrees", scope="MacBook-Pro16"),
    ], "Aufräumen: Build-Ordner")
    SG.write("next-cleanup-3.html", [
        CG.desk("Caches · Mole installiert", caches_tab(mole_installed()), "Caches", scope="MacBook-Pro16"),
        CG.desk("Caches · Mole fehlt", caches_tab(mole_missing()), "Caches", scope="MacBook-Pro16"),
        CG.desk("Caches · Mole purge bestätigen", caches_tab(mole_installed()), "Caches", scope="MacBook-Pro16", overlay=purge_dialog()),
        CG.desk("Caches · Mole clean bestätigen", caches_tab(mole_installed()), "Caches", scope="MacBook-Pro16", overlay=clean_dialog()),
        CG.desk("Caches · Mole läuft · hell", caches_tab(mole_installed("running")), "Caches", "hollr-next-light", scope="MacBook-Pro16"),
    ], "Aufräumen: Mole")
