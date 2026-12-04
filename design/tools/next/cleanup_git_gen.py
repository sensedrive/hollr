"""Hollr Next – „Aufräumen · Git“ (pages/next-cleanup-git.html).

Martin: „gut wäre auch noch remote Branches aufzuräumen, also eine Ansicht dafür“ – „noch weitere Dinge, die ein
Projekt sauber halten?“

A fifth tab of „Aufräumen“ (Worktrees · Docker · Caches · Git · Prozesse), per machine like the rest. One section per
repo the machine knows (the repos of „Worktrees“), the ones with the most to tidy first. In each:
- Remote-Branches on origin (`git fetch --prune` is part of the background scan): last commit, author, PR state
  (one `gh pr list` per repo), merged by ancestry. Aufräumbar = PR gemergt/geschlossen (still at the PR's head) or in
  main by ancestry, no open PR, not protected (main, release, production, what GitHub protects), not checked out in a
  worktree here, last commit older than a day. „Auf GitHub löschen“ = `git push origin --delete`, a background job;
  bulk with one confirmation listing them. Anything else only after a second, loud confirmation; protected never.
- Lokale Branches: gemergt or upstream weg (`[gone]`), not checked out → `git branch -d` (`-D` only after a second
  confirmation when its commits are not in main – the squash-merge case).
- Stashes with age and message; „Verwerfen“ asks once, showing the diffstat.
- .git: `git count-objects`, „Komprimieren“ (`git maintenance run --task=gc`) as a job, before → after.
- GitHub Actions: artifacts and caches eat the repo's storage quota – old ones deleted in bulk (background).
- Offene PRs ohne Aktivität > 14 Tage: only listed, with links.

Numbers: this Mac on 2026-12-04, read-only (`gh`, `git for-each-ref`, `count-objects`): tendr 169 remote branches,
117 aufräumbar; hollr 1.113 artifacts, 41,3 GB.
"""
import sys

sys.path.insert(0, "/Users/martin/projects/hollr/design/tools/next")
from next_kit import *  # noqa
import next_kit as K
import start_gen as SG
import worktrees_gen as W
import worktrees2_gen as W2
import cleanup_gen as C

MONO, DIM, MUTED, ELL, wash = W.MONO, W.DIM, W.MUTED, W.ELL, W.wash
GIT = "--color-hue-green"
GH = "--color-hue-blue"

K.ICONS["archive"] = "M21 8v13H3V8M1 3h22v5H1zM10 12h4"
K.ICONS["upload-cloud"] = "M16 16l-4-4-4 4M12 12v9M20.39 18.39A5 5 0 0 0 18 9h-1.26A8 8 0 1 0 3 16.3"


def tab_items():
    return [("wt", "Worktrees", "branch", "12,4 GB"), ("docker", "Docker", "box", "3,3 GB"), ("caches", "Caches", "folder", "3,4 GB"),
            ("git", "Git", "git", "1.358"), ("procs", "Prozesse", "cpu", "538")]


# ---------------------------------------------------------------- rows

def lead(icon, var, faded=False):
    return (f'<span style="width: 26px; height: 26px; border-radius: 7px; flex: none; display: inline-flex; align-items: center; justify-content: center; '
            f'background: {wash(var, 15)}; color: var({var}); {"opacity: 0.5;" if faded else ""}">{ic(icon, 14)}</span>')


def pr_pill(n, state):
    if state == "merged":
        return W.spill(f"PR #{n} gemergt", "--color-success")
    if state == "closed":
        return W.spill(f"PR #{n} geschlossen", "--color-ink-muted")
    return W.spill(f"PR #{n} offen", "--color-status-working", True)


def job_pill(state, txt=None):
    working = state == "running"
    t = txt or ("wird gelöscht …" if working else "wartet …")
    return (f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 18px; padding: 0 8px 0 6px; border-radius: var(--radius-pill); '
            f'background: {wash("--color-status-working" if working else "--color-ink-dim", 15)}; color: var({"--color-status-working" if working else "--color-ink-muted"}); '
            f'font-size: 11px; font-weight: 550; white-space: nowrap; flex: none">{W2.spinner(size=10) if working else ic("clock", 11)}{t}</span>')


def brow(i, name, pills="", meta="", age="", acts=C.MORE, icon=("branch", GIT), hover=False, state=None, error="", faded=False):
    """a branch, stash or PR row: lead icon, name + pills, meta, age, actions; state None | running | queued | failed"""
    bg = "background: var(--color-field);" if hover else ""
    mark = ""
    if state == "failed":
        bg = f"background: {wash('--color-danger', 6)};"
        mark = '<span style="position: absolute; left: 0; top: 8px; bottom: 8px; width: 3px; border-radius: 2px; background: var(--color-danger)"></span>'
        pills += W.spill("fehlgeschlagen", "--color-danger")
        meta = (f'<div style="display: flex; align-items: flex-start; gap: 6px; font-size: 12px; color: var(--color-danger); min-width: 0">'
                f'{ic("alert", 13, style="margin-top: 2px")}<span style="{MONO}; font-size: 11.5px; line-height: 1.45; white-space: pre-line">{error}</span></div>')
        acts = btn("Erneut versuchen", "secondary", "refresh", True) + btn("Verwerfen", "ghost", None, True)
    elif state in ("running", "queued"):
        pills += job_pill(state)
        acts = ""
        faded = True
    if meta and not meta.startswith("<div"):
        meta = f'<div style="display: flex; align-items: center; font-size: 11.5px; {DIM}; min-width: 0; {ELL}">{meta}</div>'
    nm = f'<span style="{MONO}; font-size: 12.5px; font-weight: 550; {ELL}; min-width: 0; flex: 0 1 auto; {"opacity: 0.6;" if faded else ""}">{name}</span>'
    return (f'<div style="position: relative; display: flex; align-items: {"flex-start" if state == "failed" else "center"}; gap: 12px; min-height: 50px; '
            f'padding: 8px 12px 8px 14px; box-sizing: border-box; {SG.sep(i)} {bg}">{mark}{lead(*icon, faded=faded)}'
            f'<div style="flex: 1; min-width: 0; display: grid; gap: 3px">'
            f'<div style="display: flex; align-items: center; gap: 7px; min-width: 0">{nm}{pills}</div>{meta}</div>'
            f'{C.ago(age) if age else ""}<div style="display: flex; align-items: center; gap: 4px; flex: none">{acts}</div></div>')


def fold(i, text):
    return (f'<div style="display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 14px 0 52px; {SG.sep(i)} font-size: 12.5px; {MUTED}">'
            f'{ic("chevron-down", 13)}{text}</div>')


def sub_head(title, right="", top=14, icon=None):
    i = f'<span style="display: inline-flex; {DIM}">{ic(icon, 14)}</span>' if icon else ""
    return (f'<div style="display: flex; align-items: center; gap: 8px; margin: {top}px 2px 7px">{i}'
            f'<span style="font-size: 13px; font-weight: 600; {MUTED}">{title}</span><span style="flex: 1"></span>'
            f'<span style="display: inline-flex; align-items: center; gap: 8px; font-size: 12px; {MUTED}; white-space: nowrap">{right}</span></div>')


def repo_head(name, slug, tidy_n, note, top=22):
    t = (f'<span style="color: var(--color-success); font-weight: 500">{tidy_n} aufräumbar</span>' + (f'<span style="{DIM}"> · </span>' if note else "")) if tidy_n else ""
    return (f'<div style="display: flex; align-items: center; gap: 9px; margin: {top}px 2px 4px">'
            f'<span style="width: 3px; height: 15px; border-radius: 2px; background: var({SG.hue(name)}); flex: none"></span>'
            f'<span style="font-size: var(--text-subheading); font-weight: 600">{name}</span>'
            f'<span style="display: inline-flex; align-items: center; gap: 4px; {MONO}; font-size: 11.5px; {DIM}">{slug}{ic("external", 11)}</span>'
            f'<span style="display: inline-flex; opacity: 0.7; {DIM}">{ic("chevron-down", 13)}</span>'
            f'<span style="flex: 1"></span>'
            f'<span style="font-size: 12px; {MUTED}; white-space: nowrap">{t}{note}</span></div>')


def by(author, age, subject):
    return C.dotsep(author, f'<span style="{ELL}; min-width: 0">{subject}</span>')


# ---------------------------------------------------------------- tendr: remote branches (real, 2026-12-04)

REMOTE = [
    # name, pills, author, subject, age, tidy
    ("feature/queue-2026-12-01-1623", pr_pill(3771, "merged"), "Martin Fink", "🔧 chore(shop): TENDR-1106 raise provisional page", "vor 2 Tagen", True),
    ("feature/TENDR-1114-arbeitstag", pr_pill(3767, "merged"), "Martin Fink", "Merge remote-tracking branch 'origin/main'", "vor 2 Tagen", True),
    ("feature/TENDR-1112-tour-stopps-rcs", pr_pill(3769, "merged"), "Martin Fink", "Merge remote-tracking branch 'origin/main'", "vor 2 Tagen", True),
    ("docs/TENDR-1108-feiertag-handbuch", pr_pill(3698, "merged"), "Martin Fink", "Merge branch 'main' into docs/TENDR-1108", "vor 2 Tagen", True),
    ("chore/TENDR-1056-bestellen-prod-app-id", pr_pill(3616, "merged"), "Martin Fink", "🔧 chore(scripts): TENDR-1056 app-id der bestell-app", "vor 9 Tagen", True),
    ("feature/TENDR-1063-ratelimit-client-ip", W.spill("in main enthalten", "--color-success"), "Martin Fink", "Merge pull request #3509", "vor 14 Tagen", True),
]
KEEP = [
    ("main", W.spill("geschützt", "--color-ink-muted") + f'<span style="display: inline-flex; {DIM}">{ic("lock", 12)}</span>', "Martin Fink", "Merge pull request #4215", "vor 2 Std."),
    ("fix/TENDR-1153-sperrgrund-toast", pr_pill(4211, "open"), "Martin Fink", "Merge branch 'main' into fix/TENDR-1153", "vor 1 Std."),
    ("feature/PLAYR-1-playr", pr_pill(2624, "merged") + W.spill("Commit von heute", "--color-status-waiting"), "Martin Fink", "✅ test(config-env): PLAYR-2 public api schema test", "vor 23 Std."),
    ("research/ratelimit", W.spill("nicht gemergt · kein PR", "--color-status-waiting"), "Martin Fink", "research: rate limits der Anbieter", "vor 14 Tagen"),
]


def remote_rows(hover=None, jobs=None, only_tidy=False, limit=6):
    jobs = jobs or {}
    rows = []
    for i, (n, p, a, s, age, _) in enumerate(REMOTE[:limit]):
        st = jobs.get(i)
        state, err = (st if isinstance(st, tuple) else (st, ""))
        acts = btn("Auf GitHub löschen", "secondary", "trash", True) if hover == i else C.MORE
        rows.append(brow(i, n, p, by(a, age, s), age, acts, hover=hover == i, state=state, error=err))
    rows.append(fold(len(rows), f'+ 111 weitere aufräumbare · <span style="{DIM}">PR gemergt oder geschlossen, oder in main enthalten</span>'))
    if not only_tidy:
        for j, (n, p, a, s, age) in enumerate(KEEP):
            rows.append(brow(len(rows), n, p, by(a, age, s), age, C.MORE if n != "main" else "", icon=("branch", "--color-ink-dim")))
        rows.append(fold(len(rows), f'+ 48 weitere, die bleiben · <span style="{DIM}">41 nicht gemergt ohne PR, 4 mit neuen Commits nach dem PR, 1 offener PR, release</span>'))
    return rows


def remote_section(hover=None, jobs=None, only_tidy=False, right=None):
    r = right if right is not None else (f'169 auf origin · <span style="color: var(--color-success)">117 aufräumbar</span>'
                                         f'<span style="{DIM}">· geholt vor 3 Min.</span>{btn("117 auf GitHub löschen …", "secondary", "trash", True)}')
    return sub_head("Remote-Branches auf origin", r, icon="upload-cloud") + SG.group(remote_rows(hover, jobs, only_tidy))


# ---------------------------------------------------------------- local, stashes, .git, Actions, stale PRs

def local_section(top=14, jobs=None):
    jobs = jobs or {}
    rows = [
        brow(0, "3653", W.spill("gemergt", "--color-success"), C.dotsep("kein Upstream", "in main enthalten"), "vor 2 Tagen",
             btn("Löschen", "ghost", "trash", True), state=jobs.get(0)),
        brow(1, "feature/queue-2026-11-30-1318", W.spill("Upstream weg", "--color-ink-muted") + W.spill("ausgecheckt", "--color-live", True),
             C.dotsep('<span style="font-family: var(--font-mono)">~/.herdr/worktrees/tendr/3653</span>', "bleibt, solange ein Worktree ihn nutzt"),
             "vor 2 Tagen", "", icon=("branch", "--color-ink-dim")),
        brow(2, "main", W.spill("geschützt", "--color-ink-muted"), C.dotsep("ausgecheckt in ~/projects/tendr"), "vor 2 Tagen", "", icon=("branch", "--color-ink-dim")),
    ]
    return sub_head("Lokale Branches", f'3 · <span style="color: var(--color-success)">1 aufräumbar</span>', top, "branch") + SG.group(rows)


def git_row(i, mb, note, state=None, after=None, acts=None):
    if after:
        meta = C.dotsep(f'<b style="color: var(--color-success); font-weight: 600">{after}</b>', "komprimiert vor 4 Min.")
    else:
        meta = note
    a = acts if acts is not None else btn("Komprimieren", "secondary", "archive", True)
    return C.row(i, mb / 1024, 0.2, ".git", W.spill("lohnt sich", "--color-success") if acts is None and not after else "", meta,
                 "wird komprimiert …" if state else "", a, var=GIT, mono=True, state=state)


def actions_rows(kind="hollr", state=None):
    if kind == "hollr":
        art = C.row(0, 41.3, 41.3, "Artifacts", W.spill("1.074 älter als 7 Tage", "--color-success"),
                    C.dotsep("1.113 Stück", "hollr-linux-x64 144 × 14,8 GB · hollr-linux-arm64 144 × 14,4 GB · hollr-mac … ",
                             '<span style="color: var(--color-ink-muted)">belegen das Speicherkontingent des Repos</span>'),
                    "412 von 1.074 gelöscht …" if state else "", btn("1.074 alte löschen …", "secondary", "trash", True), var=GH, mono=False,
                    state=state)
        cache = C.row(1, 9.7, 41.3, "Caches", W.spill("alle in Benutzung", "--color-ink-muted"),
                      C.dotsep("23 Stück", "Rust-Builds und bun, zuletzt heute benutzt", "GitHub verdrängt selbst ab 10 GB"), "", C.MORE, var=GH, mono=False)
        return [art, cache]
    art = C.row(0, 0.032, 41.3, "Artifacts", W.spill("157 aufräumbar", "--color-success"),
                C.dotsep("163 Stück", "dockerbuild, shop-renderer-report, playwright-browser-results"), "", btn("157 alte löschen …", "secondary", "trash", True),
                var=GH, mono=False)
    cache = C.row(1, 0, 41.3, "Caches", "", C.dotsep("keine"), "", "", var=GH, mono=False)
    return [art, cache]


def stale_rows():
    return [brow(0, "#3459", W.spill("Entwurf", "--color-ink-muted"),
                 C.dotsep("chore(deps): Dependency-Wartung 2026-11-19 – 31 Updates, 1 Alerts behoben", "sensedrive"),
                 "seit 15 Tagen still", btn("Auf GitHub öffnen", "ghost", "external", True), icon=("git", "--color-status-result"))]


def tendr_rest(top=14):
    return (local_section(top)
            + sub_head(".git", f'<span style="font-family: var(--font-mono)">count-objects</span>', 14, "archive")
            + SG.group([git_row(0, 158.9, C.dotsep("2 Packs · 19 lose Objekte", "nichts zu holen – git hält es schon klein"), acts=C.MORE)])
            + sub_head("GitHub Actions", '<span style="font-family: var(--font-mono)">32,6 MB</span> vom Kontingent', 14, "zap")
            + SG.group(actions_rows("tendr"))
            + sub_head("Offene PRs ohne Aktivität seit 14 Tagen", "nur zur Info", 14, "clock")
            + SG.group(stale_rows()))


def hollr_section(top=26, state=None):
    return (repo_head("hollr", "sensedrive/hollr", "1.074", "2 Remote-Branches · 17,2 MB .git", top)
            + sub_head("GitHub Actions", '<b style="color: var(--color-ink); font-family: var(--font-mono)">51,0 GB</b> vom Kontingent · '
                       '<span style="color: var(--color-success)">40,3 GB aufräumbar</span>', 8, "zap")
            + SG.group(actions_rows("hollr", state))
            + sub_head("Remote-Branches auf origin", "2 · nichts aufräumbar", 14, "upload-cloud")
            + SG.group([brow(0, "ci-ios-next", W.spill("nicht gemergt · kein PR", "--color-status-waiting"), by("Martin Fink", "", "WIP CI: iOS"), "vor 3 Std.",
                             C.MORE, icon=("branch", "--color-ink-dim"))]))


# ---------------------------------------------------------------- the frame's top

SUB = ('2 Repos · <span style="color: var(--color-success); font-weight: 500">1.358 aufräumbar</span> – Branches, deren Arbeit gemergt ist, '
       'und alte Actions-Artifacts (40,3 GB auf GitHub)')


def top(sub=SUB, sel="alle", acts=None):
    a = acts if acts is not None else btn("Neu prüfen", "ghost", "refresh")
    chips = C.chips([("alle", "Alle", None, None, None), ("tidy", "Aufräumbar", "1.358", "check-circle", "--color-success"),
                     ("remote", "Remote-Branches", 171, None, None), ("local", "Lokal", 4, None, None), ("stash", "Stashes", 0, None, None),
                     ("git", ".git", 2, None, None), ("actions", "Actions", "1.299", None, None), ("prs", "Alte PRs", 1, None, None)], sel)
    return C.header(sub, a) + C.disk(**C.MAC, parts=C.MAC_PARTS) + C.tabs("git", tab_items()) + chips


def main_dark():
    return C.column(top() + repo_head("tendr", "leicht-luftig/tendr", 117 + 1 + 157, "169 Remote-Branches · 158,9 MB .git", 20)
                    + remote_section(hover=1))


def main_more():
    """scrolled down: the rest of tendr, then hollr"""
    return C.column(f'<div style="height: 4px"></div>' + tendr_rest(6) + hollr_section())


def main_tidy():
    sub = ('<span style="color: var(--color-success); font-weight: 500">1.358 aufräumbar</span> · nichts davon hat Arbeit, die es nur hier gibt – '
           'PR gemergt oder geschlossen, in main enthalten, Upstream weg oder älter als 7 Tage')
    return C.column(top(sub, "tidy")
                    + repo_head("tendr", "leicht-luftig/tendr", 275, "", 20)
                    + remote_section(only_tidy=True)
                    + local_section())


def main_jobs():
    acts = btn("Neu prüfen", "ghost", "refresh") + (
        f'<span style="display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 13px; border-radius: var(--radius-md); '
        f'background: {wash("--color-status-working", 12)}; color: var(--color-status-working); font-size: var(--text-note); font-weight: 550; white-space: nowrap">'
        f'{W2.spinner()}118 werden gelöscht … <span style="{DIM}; font-weight: 500">· 3 von 118</span></span>')
    sub = 'Die Löschungen laufen im Hintergrund nacheinander – du kannst weiterarbeiten, auch die App schließen'
    err = ("git push origin --delete feature/TENDR-1112-tour-stopps-rcs:\n"
           "! [rejected] (delete) -> feature/TENDR-1112-tour-stopps-rcs (stale info)\n"
           "Der Branch hat sich auf GitHub geändert – neu prüfen.")
    right = (f'169 auf origin · <span style="color: var(--color-status-working)">117 werden gelöscht</span>')
    return C.column(top(acts=acts, sub=sub) + repo_head("tendr", "leicht-luftig/tendr", 0, "117 Löschungen laufen", 20)
                    + remote_section(jobs={0: "running", 1: "queued", 2: ("failed", err), 3: "queued"}, right=right)
                    + sub_head(".git", "", 14, "archive")
                    + SG.group([git_row(0, 158.9, C.dotsep("vorher 158,9 MB", "git maintenance run --task=gc"), state="running")]))


# ---------------------------------------------------------------- dialogs

def danger_btn(label, icon="trash"):
    return (f'<span role="button" style="display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 14px; border-radius: var(--radius-md); '
            f'background: var(--color-danger); color: white; font-size: var(--text-note); font-weight: 600; white-space: nowrap; flex: none">{ic(icon, 15)}{label}</span>')


def listbox(lines, more):
    out = []
    for i, (name, why) in enumerate(lines):
        out.append(f'<div style="display: flex; align-items: center; gap: 10px; height: 28px; {SG.sep(i)} padding: 0 2px">'
                   f'{ic("check", 13, "var(--color-success)", 2.2)}'
                   f'<span style="{MONO}; font-size: 12px; {ELL}; flex: 1; min-width: 0">{name}</span>'
                   f'<span style="font-size: 11.5px; {DIM}; white-space: nowrap">{why}</span></div>')
    out.append(f'<div style="font-size: 12px; {MUTED}; padding: 6px 2px 0">{more}</div>')
    return f'<div style="padding: 6px 12px; border-radius: var(--radius-row); background: var(--color-field)">{"".join(out)}</div>'


def bulk_dialog():
    lines = [("feature/queue-2026-12-01-1623", "PR #3771 gemergt"), ("feature/TENDR-1114-arbeitstag", "PR #3767 gemergt"),
             ("feature/TENDR-1112-tour-stopps-rcs", "PR #3769 gemergt"), ("docs/TENDR-1108-feiertag-handbuch", "PR #3698 gemergt"),
             ("chore/TENDR-1056-bestellen-prod-app-id", "PR #3616 gemergt"), ("fix/TENDR-1056-stage-origin", "PR #3615 gemergt"),
             ("feature/TENDR-1063-ratelimit-client-ip", "in main enthalten"), ("feature/TENDR-1064-ip-freigabeliste", "in main enthalten")]
    inner = (f'<div style="display: flex; align-items: center; gap: 10px"><span style="width: 32px; height: 32px; border-radius: var(--radius-md); '
             f'background: {wash("--color-danger", 14)}; color: var(--color-danger); display: inline-flex; align-items: center; justify-content: center">{ic("upload-cloud", 16)}</span>'
             f'<div style="display: grid"><b style="font-size: var(--text-title); font-weight: 600">117 Remote-Branches auf GitHub löschen?</b>'
             f'<span style="font-size: 12.5px; {MUTED}">tendr · leicht-luftig/tendr</span></div></div>'
             f'<p style="margin: 14px 0 12px; font-size: 13px; {MUTED}">Ihre Arbeit ist in main: der PR ist gemergt oder geschlossen, oder main enthält sie schon. '
             f'Keiner hat einen offenen PR, keiner ist hier ausgecheckt, alle sind älter als ein Tag. Hollr prüft vor jedem noch einmal, '
             f'ob er auf GitHub noch so aussieht.</p>'
             f'{listbox(lines, "+ 109 weitere · alle ansehen")}'
             f'<div style="display: flex; align-items: flex-start; gap: 8px; margin: 14px 0 0; font-size: 12.5px; {MUTED}">{ic("info", 15, style="margin-top: 1px; flex: none")}'
             f'<span>Bleiben: main und release (geschützt), 1 mit offenem PR, 2 mit Commits von heute, 41 nicht gemergt ohne PR, 4 mit neuen Commits nach dem PR. '
             f'Ein gelöschter PR-Branch lässt sich auf der PR-Seite wiederherstellen.</span></div>'
             f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 20px"><span style="font-size: 11.5px; {DIM}; {MONO}; white-space: nowrap">git push origin --delete …</span>'
             f'<span style="flex: 1"></span>{btn("Abbrechen", "secondary")}{danger_btn("117 löschen")}</div>')
    return W.scrim(W.dialog(620, inner))


def loud_box(title, text):
    return (f'<div style="display: grid; gap: 6px; padding: 12px 14px; border-radius: var(--radius-row); background: {wash("--color-danger", 10)}; '
            f'box-shadow: inset 0 0 0 1px {wash("--color-danger", 38)}">'
            f'<div style="display: flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 650; color: var(--color-danger)">{ic("alert", 14)}{title}</div>'
            f'<div style="font-size: 12.5px; {MUTED}">{text}</div></div>')


def force_dialog():
    commits = [("4be19c2", "research: rate limits der Anbieter"), ("a07d3f1", "research: Messung mit 50 Clients"), ("e21c9b8", "notes: offene Fragen")]
    cl = "".join(f'<div style="display: flex; gap: 10px; {MONO}; font-size: 12px"><span style="color: var(--color-status-waiting)">{h}</span>'
                 f'<span style="{ELL}">{s}</span></div>' for h, s in commits)
    inner = (f'<div style="display: flex; align-items: center; gap: 10px"><span style="width: 32px; height: 32px; border-radius: var(--radius-md); '
             f'background: var(--color-danger); color: white; display: inline-flex; align-items: center; justify-content: center">{ic("alert", 16)}</span>'
             f'<div style="display: grid"><b style="font-size: var(--text-title); font-weight: 600">research/ratelimit trotzdem löschen?</b>'
             f'<span style="font-size: 12.5px; {MUTED}">tendr · letzter Commit vor 14 Tagen von Martin Fink</span></div></div>'
             f'<div style="margin: 14px 0 12px">{loud_box("Nicht gemergt, kein PR", "Diese Commits gibt es nur auf diesem Branch. Auf GitHub ist er danach weg – und es gibt keine PR-Seite, über die er sich wiederherstellen ließe.")}</div>'
             f'<div style="display: grid; gap: 4px; padding: 10px 12px; border-radius: var(--radius-row); background: var(--color-field)">{cl}'
             f'<div style="font-size: 12px; {DIM}">3 Commits, die main nicht hat</div></div>'
             f'<p style="margin: 12px 0 0; font-size: 12.5px; {MUTED}">Lokal hast du ihn nicht – nach dem Löschen hat ihn niemand mehr.</p>'
             f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 20px"><span style="font-size: 11.5px; {DIM}; {MONO}; white-space: nowrap">git push origin --delete research/ratelimit</span>'
             f'<span style="flex: 1"></span>{btn("Abbrechen", "secondary")}{danger_btn("Trotzdem löschen")}</div>')
    return W.scrim(W.dialog(560, inner))


def stash_dialog():
    stat = [("apps/backoffice/src/touren/TourStopps.tsx", 18, 6), ("apps/backoffice/src/touren/useStopps.ts", 4, 1), ("packages/i18n/de.json", 2, 0)]
    mx = 24
    rows = "".join(f'<div style="display: flex; align-items: center; gap: 10px; {MONO}; font-size: 12px"><span style="{ELL}; flex: 1; min-width: 0">{p}</span>'
                   f'<span style="width: 26px; text-align: right; {DIM}">{a + d}</span>'
                   f'<span style="display: inline-flex; width: 60px"><span style="width: {round(60 * a / mx)}px; height: 6px; background: var(--color-success)"></span>'
                   f'<span style="width: {round(60 * d / mx)}px; height: 6px; background: var(--color-danger)"></span></span></div>' for p, a, d in stat)
    inner = (f'<div style="display: flex; align-items: center; gap: 10px">{lead("archive", "--color-status-waiting")}'
             f'<div style="display: grid"><b style="font-size: var(--text-title); font-weight: 600">Stash verwerfen?</b>'
             f'<span style="font-size: 12.5px; {MUTED}">tendr · <span style="{MONO}">stash@{{0}}</span> · „On feature/TENDR-1112: vor dem Rebase“ · vor 41 Tagen</span></div></div>'
             f'<p style="margin: 14px 0 10px; font-size: 13px; {MUTED}">Diese Änderungen liegen nur im Stash:</p>'
             f'<div style="display: grid; gap: 6px; padding: 10px 12px; border-radius: var(--radius-row); background: var(--color-field)">{rows}'
             f'<div style="font-size: 12px; {DIM}; {MONO}">3 files changed, 24 insertions(+), 7 deletions(-)</div></div>'
             f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 20px"><span style="font-size: 11.5px; {DIM}; {MONO}">git stash drop stash@{{0}}</span>'
             f'<span style="flex: 1"></span>{btn("Abbrechen", "secondary")}{danger_btn("Verwerfen")}</div>')
    return W.scrim(W.dialog(560, inner))


def main_stash():
    rows = [brow(0, "stash@{0}", "", C.dotsep("On feature/TENDR-1112: vor dem Rebase", "3 Dateien"), "vor 41 Tagen", btn("Verwerfen …", "ghost", "trash", True),
                 icon=("archive", "--color-status-waiting"), hover=True),
            brow(1, "stash@{1}", "", C.dotsep("WIP on main: 72c61c8 fix: Sperrgrund", "1 Datei"), "vor 3 Tagen", C.MORE, icon=("archive", "--color-ink-dim"))]
    return C.column(top() + repo_head("tendr", "leicht-luftig/tendr", 275, "", 20)
                    + sub_head("Stashes", f'2 · <span style="color: var(--color-success)">1 älter als 30 Tage</span>', 8, "archive") + SG.group(rows)
                    + local_section())


def artifacts_dialog():
    lines = [("hollr-linux-x64", "144 × · 14,4 GB"), ("hollr-linux-arm64", "142 × · 14,0 GB"), ("hollr-mac-x86", "221 × · 5,8 GB"),
             ("hollr-mac-arm64", "218 × · 5,4 GB"), ("hollr-desktop-mac-intel", "136 × · 1,6 GB")]
    inner = (f'<div style="display: flex; align-items: center; gap: 10px">{lead("zap", GH)}'
             f'<div style="display: grid"><b style="font-size: var(--text-title); font-weight: 600">1.074 Actions-Artifacts löschen?</b>'
             f'<span style="font-size: 12.5px; {MUTED}">hollr · sensedrive/hollr · älter als 7 Tage</span></div></div>'
             f'<p style="margin: 14px 0 12px; font-size: 13px; {MUTED}">Builds aus CI-Läufen, die schon Releases sind oder überholt. '
             f'Die Läufe selbst und ihre Logs bleiben; nur die Downloads gehen.</p>'
             f'{listbox(lines, "+ 2 weitere Arten · 1.074 Artifacts insgesamt")}'
             f'<div style="display: flex; align-items: center; gap: 8px; margin: 14px 0 0; font-size: 13px; {MUTED}">{ic("zap", 15)}'
             f'Wird frei: <b style="color: var(--color-ink); {MONO}; font-size: 12.5px">40,3 GB</b><span style="{DIM}">vom Speicherkontingent auf GitHub · läuft im Hintergrund</span></div>'
             f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 20px"><span style="font-size: 11.5px; {DIM}; {MONO}; white-space: nowrap">gh api -X DELETE …/actions/artifacts/…</span>'
             f'<span style="flex: 1"></span>{btn("Abbrechen", "secondary")}{danger_btn("1.074 löschen")}</div>')
    return W.scrim(W.dialog(580, inner))


def desk(title, main, theme="hollr-next", overlay=""):
    return C.desk(title, main, "Git", theme, scope="MacBook-Pro16", overlay=overlay)


if __name__ == "__main__":
    SG.write("next-cleanup-git.html", [
        desk("Git · MacBook-Pro16 · dunkel", main_dark()),
        desk("Git · lokal, .git, Actions, alte PRs", main_more()),
        desk("Git · 117 Remote-Branches löschen", main_dark(), overlay=bulk_dialog()),
        desk("Git · trotzdem löschen (nicht gemergt)", main_dark(), overlay=force_dialog()),
        desk("Git · läuft und fehlgeschlagen", main_jobs()),
        desk("Git · Stash verwerfen", main_stash(), overlay=stash_dialog()),
        desk("Git · Actions-Artifacts löschen", C.column(f'<div style="height: 4px"></div>' + hollr_section(6)), overlay=artifacts_dialog()),
        desk("Git · Aufräumbar · hell", main_tidy(), "hollr-next-light"),
    ], "Aufräumen · Git")
