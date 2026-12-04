"""Hollr Next – „Worktrees & Speicher“, round 2: removing runs in the background (pages/next-worktrees-2.html).

Martin: „Das hier wieder bitte asynchron … solche Dinge immer, die Zeit kosten können.“ (AGENTS.md: slow work is a job
on the server). Confirming closes the dialog at once; the row itself says „wird entfernt …“ (an indeterminate bar, its
actions gone) or „wartet …“ behind another one of its repo; the header counts what is still going („3 werden entfernt …
· 7,1 GB werden frei“). A failed removal stays on its row in red with git's message and „Erneut versuchen“ / „Verwerfen“.
"""
import sys

sys.path.insert(0, "/Users/martin/projects/hollr/design/tools/next")
from next_kit import *  # noqa
import start_gen as SG
import worktrees_gen as W

MONO, DIM, MUTED, ELL, wash = W.MONO, W.DIM, W.MUTED, W.ELL, W.wash


def spinner(var="--color-status-working", size=12):
    return (f'<span style="width: {size}px; height: {size}px; border-radius: 50%; flex: none; box-sizing: border-box; '
            f'border: 2px solid {wash(var, 25)}; border-top-color: var({var})"></span>')


def job_row(w, i, state, since="", error=""):
    """state: removing | queued | failed"""
    branch, tool, mb, heavy, age, ps, path = w
    if state == "failed":
        pill = W.spill("fehlgeschlagen", "--color-danger")
        meta = (f'<div style="display: flex; align-items: flex-start; gap: 6px; font-size: 12px; color: var(--color-danger); min-width: 0">'
                f'{ic("alert", 13, style="margin-top: 2px")}<span style="{MONO}; font-size: 11.5px; line-height: 1.45">{error}</span></div>')
        acts = btn("Erneut versuchen", "secondary", "refresh", True) + btn("Verwerfen", "ghost", None, True)
        right = ""
        bg = f"background: {wash('--color-danger', 6)};"
        lead_bar = '<span style="position: absolute; left: 0; top: 8px; bottom: 8px; width: 3px; border-radius: 2px; background: var(--color-danger)"></span>'
    else:
        working = state == "removing"
        pill = (f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 18px; padding: 0 8px 0 6px; border-radius: var(--radius-pill); '
                f'background: {wash("--color-status-working" if working else "--color-ink-dim", 15)}; color: var({"--color-status-working" if working else "--color-ink-muted"}); '
                f'font-size: 11px; font-weight: 550; white-space: nowrap">{spinner(size=10) if working else ic("clock", 11)}{"wird entfernt …" if working else "wartet …"}</span>')
        bar = (f'<span style="display: block; position: relative; height: 3px; width: 260px; border-radius: 3px; background: var(--color-wash); overflow: hidden">'
               f'<span style="position: absolute; left: 34%; width: 28%; height: 100%; border-radius: 3px; background: var(--color-status-working)"></span></span>') if working else ""
        meta = (f'<div style="display: flex; align-items: center; gap: 10px; font-size: 11.5px; {DIM}; min-width: 0">'
                f'<span style="{MONO}; {ELL}; min-width: 0">{path}</span>{bar}</div>')
        acts = ""
        right = f'<span style="font-size: 12px; {DIM}; white-space: nowrap">{since}</span>'
        bg = ""
        lead_bar = ""
    size = (f'<div style="width: 80px; flex: none; display: grid; justify-items: end; gap: 5px; opacity: {1 if state == "failed" else 0.55}">'
            f'<span style="{MONO}; font-size: 12.5px; font-weight: 600">{W.gb(mb)}</span>{W.sizebar(mb, heavy)}</div>')
    return (f'<div style="position: relative; display: flex; align-items: {"flex-start" if state == "failed" else "center"}; gap: 14px; min-height: 52px; '
            f'padding: 8px 12px 8px 14px; box-sizing: border-box; {SG.sep(i)} {bg}">{lead_bar}{size}'
            f'<div style="flex: 1; min-width: 0; display: grid; gap: 4px">'
            f'<div style="display: flex; align-items: center; gap: 7px; min-width: 0; opacity: {1 if state == "failed" else 0.75}">'
            f'<span style="{MONO}; font-size: 13px; font-weight: 550; {ELL}; min-width: 0">{branch}</span>{W.tool_pill(tool)}{pill}</div>{meta}</div>'
            f'{right}<div style="display: flex; align-items: center; gap: 6px; flex: none">{acts}</div></div>')


def running_pill(n, size):
    return (f'<span style="display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 13px; border-radius: var(--radius-md); '
            f'background: {wash("--color-status-working", 12)}; color: var(--color-status-working); font-size: var(--text-note); font-weight: 550; white-space: nowrap">'
            f'{spinner()}{"1 wird" if n == 1 else f"{n} werden"} entfernt … <span style="{DIM}; font-weight: 500">· {size} werden frei</span></span>')


def header(sub, acts):
    return (f'<div style="display: flex; align-items: flex-end; gap: 10px; margin-bottom: 16px">'
            f'<div style="flex: 1"><h1 style="margin: 0; font-size: var(--text-display); line-height: var(--leading-display); letter-spacing: var(--tracking-display); font-weight: 650">Worktrees</h1>'
            f'<div style="margin-top: 6px; font-size: var(--text-note); {MUTED}">{sub}</div></div>'
            f'<div style="display: flex; align-items: center; gap: 8px">{acts}</div></div>')


T = W.REPOS[0][3]
TIDY_T = [w for w in T if W.tidy(w[5])]
FAIL_MSG = "git worktree remove: '…/tendr/3577' contains modified or untracked files, use --force to delete it"


def main_bulk():
    """right after „13 entfernen“: the dialog is gone, three still run (one per repo at a time), the rest are done"""
    rows = [job_row(TIDY_T[0], 0, "removing", "seit 14 s"), job_row(TIDY_T[1], 1, "queued"), job_row(TIDY_T[2], 2, "queued")]
    sub = (f'<span style="color: var(--color-success)">10 entfernt</span> · 3 laufen noch im Hintergrund – du kannst weiterarbeiten, '
           f'auch die App schließen')
    acts = btn("Neu prüfen", "ghost", "refresh") + running_pill(3, "6,9 GB")
    hd = W.repo_head("tendr", "~/projects/tendr", 3, 6810, 4300, 0)
    return W.column(header(sub, acts) + W.disk_card(wt=23.7, tidy_gb=6.7) + W.chips("tidy").replace(">13<", ">3<")
                    + hd + SG.group(rows)
                    + f'<div style="margin-top: 14px; font-size: 12.5px; {DIM}; display: flex; align-items: center; gap: 7px">{ic("check-circle", 14, "var(--color-success)")}'
                      f'magicfink und hollr: fertig, 4 Worktrees entfernt, 2,0 GB frei</div>')


def main_failed():
    """a single removal under „Alle“: one runs, one failed (git refused) – the failure stays until retried or dropped"""
    rows = [W.main_row("tendr", "~/projects/tendr", 4300), W.wt_row(T[0], 1), W.wt_row(T[1], 1), W.wt_row(T[2], 2),
            job_row(T[3], 3, "removing", "seit 4 s"),
            job_row(T[4], 4, "failed", error=FAIL_MSG),
            W.wt_row(T[5], 5), W.wt_row(T[6], 6), W.wt_row(T[7], 7)]
    sub = '31 Worktrees in 3 Repos · von herdr, Sandcastle, orca, buzz, Codex und von Hand'
    acts = btn("Neu prüfen", "ghost", "refresh") + running_pill(1, "2,5 GB")
    hd = W.repo_head("tendr", "~/projects/tendr", 21, 26200, 4300, 10)
    return W.column(header(sub, acts) + W.disk_card() + W.chips() + hd + SG.group(rows))


if __name__ == "__main__":
    SG.write("next-worktrees-2.html", [
        W.desk("Worktrees · Aufräumbare werden entfernt · dunkel", main_bulk()),
        W.desk("Worktrees · Entfernen läuft und fehlgeschlagen · hell", main_failed(), "hollr-next-light"),
        W.desk("Worktrees · Entfernen fehlgeschlagen · dunkel", main_failed()),
    ], "Worktrees: Entfernen im Hintergrund")
