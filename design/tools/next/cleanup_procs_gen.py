"""Hollr Next – „Aufräumen · Prozesse“ (pages/next-cleanup-procs.html).

Martin: „Gibt es noch andere Dinge, die wir aufräumen könnten? … wir erreichen ja schnell die Grenze unserer
Festplattenkapazität, oder eben Arbeitsspeicher und Prozesse.“

The fourth tab of „Aufräumen“ (Worktrees · Docker · Caches · Prozesse), per machine like the rest (the sidebar's
switcher picks it). On top the memory instead of the disk: used / available / swap and the pressure (colour), the bar
split by what takes it. Below, the processes that matter, grouped: Agenten (omp, Claude, Codex … with their space),
Dev-Server (a dev stack with its ports and project), Browser für Tests (headless Chromium/Playwright), Container (docker,
details in the Docker tab) and Sonstige große. Each row: memory with its child processes, name, project/space, ports,
uptime, CPU. Likely leftovers are marked („verwaist“: folder deleted, parent gone, no space open) and filterable.
Nothing ends by itself: „Beenden“ asks first and names exactly what ends (PID, project, ports, memory); it is SIGTERM in
the background („wird beendet …“), and only what still runs after 10 s can be ended hard – after a second question.
Agents of an open session say so loudly; hollr, herdr, sshd, Docker, system processes have no button at all.
"""
import sys

sys.path.insert(0, "/Users/martin/projects/hollr/design/tools/next")
from next_kit import *  # noqa
import next_kit as K
import start_gen as SG
import worktrees_gen as W

K.ICONS["cpu"] = "M9 3v2M15 3v2M9 19v2M15 19v2M3 9h2M3 15h2M19 9h2M19 15h2M7 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM9 9h6v6H9z"
K.ICONS["broom"] = "m13 11 8-8M4 21c1-4 2-6 5-8l2 2c-2 3-4 4-8 5zM9 13l5-5 3 3-5 5"
K.ICONS["power"] = "M12 2v10M18.36 6.64a9 9 0 1 1-12.73 0"

MONO, DIM, MUTED, ELL = SG.MONO, SG.DIM, SG.MUTED, SG.ELL
wash = SG.wash

# group → colour of its bar segment
GROUPS = {
    "agents": ("Agenten", "--color-hue-purple"),
    "dev": ("Dev-Server", "--color-hue-blue"),
    "browser": ("Browser für Tests", "--color-hue-cyan"),
    "containers": ("Container", "--color-hue-pink"),
    "other": ("Sonstige große", "--color-ink-dim"),
}


def gb(mb):
    if mb >= 1000:
        return f"{mb / 1024:.1f} GB".replace(".", ",")
    return f"{mb:.0f} MB"


def spill(text, var, d=False, title=""):
    return W.spill(text, var, d).replace("<span ", f'<span title="{title}" ', 1) if title else W.spill(text, var, d)


# ---------------------------------------------------------------- data (MacBook-Pro16, numbers from the real Mac)
# row: (name, cmd, space, ports, uptime, rss MB, cpu, kids, pills, action)
#   pills: verwaist:<why> · sitzung (agent of an open session) · ohne-terminal · system
#   action: end · lock (protected) · docker (managed in the Docker tab) · none
AGENTS = [
    ("omp", "„Aufräumen: Prozesse“|PID 99524 · ~/projects/hollr", "hollr", [], "1 T 22 h", 1640, "3,8", 12, ["sitzung"], "end"),
    ("omp", "„CI-Fehler analysieren, JIRA-Ticket anlegen“|PID 99756 · ~/projects/tendr", "tendr", [], "2 T 3 h", 214, "1,6", 3, ["sitzung"], "end"),
    ("omp", "„TENDR-3653 Startseite“|PID 90168 · ~/.herdr/worktrees/tendr/3653", "tendr · 3653", [], "2 T 3 h", 182, "0,4", 2, ["sitzung"], "end"),
    ("omp", "Hintergrunddienste|PID 87234 · __omp_worker_daemon · 1 Dienst (dev-3653)", "", [], "2 T 3 h", 61, "0,0", 0, [], "end"),
]
DEV = [
    ("yarn dev", "omp-Dienst dev-3653 · turbo", "tendr · 3653", [4022, 4471, 4855, 4226, 4210, 4712, 4407, 4448, 4379, 4862, 4095, 4107, 6010, 6012], "2 T 3 h", 1080, "2,1", 21, [], "end"),
    ("next dev", "~/.herdr/worktrees/tendr/3601", "tendr · 3601", [3000], "4 T 2 h", 812, "0,3", 4, ["verwaist:Worktree gelöscht"], "end"),
    ("vite", "apps/superadmin-app", "tendr", [4555], "2 T 4 h", 23, "0,0", 0, [], "end"),
    ("vite dev", "desktop · Testumgebung", "hollr", [1430], "1 T 3 h", 38, "0,0", 1, ["ohne-terminal"], "end"),
]
BROWSER = [
    ("Chromium (headless)", "Playwright · 9 Prozesse", "", [], "6 h 12 min", 1310, "0,0", 8, ["verwaist:Elternprozess beendet"], "end"),
]
CONTAINERS = [
    ("tendr-local", "Compose · 5 Container (postgres, redis, minio …)", "", [5432, 6379, 9000], "2 T 4 h", 512, "1,7", 0, [], "docker"),
    ("tendr-wt-3653", "Compose · 4 Container", "tendr · 3653", [9001, 3041], "2 T 3 h", 380, "0,4", 0, [], "docker"),
]
OTHER = [
    ("Recto", "5 Prozesse", "", [], "8 min", 790, "3,2", 4, [], "end"),
    ("mediaanalysisd", "macOS · Fotos-Analyse", "", [], "3 T 1 h", 609, "19,6", 0, ["system"], "lock"),
    ("Slack", "6 Prozesse", "", [], "2 T 5 h", 268, "0,2", 5, [], "end"),
    ("photolibraryd", "macOS", "", [], "1 T 22 h", 198, "3,1", 0, ["system"], "lock"),
]
MEM_TOTAL, MEM_USED, SWAP_TOTAL, SWAP_USED = 24.0, 20.6, 8.0, 6.4
SUMS = {"agents": 2.1, "dev": 1.9, "browser": 1.3, "containers": 1.3, "other": 3.0}
MAX_MB = 1640


# ---------------------------------------------------------------- parts

def rss_col(mb, var, kids=0, faded=False):
    w = 72
    full = max(3, round(w * min(mb, MAX_MB) / MAX_MB))
    k = f'<span style="font-size: 10.5px; {DIM}; white-space: nowrap">+{kids} Unterproz.</span>' if kids else ""
    op = "opacity: 0.45;" if faded else ""
    return (f'<div style="width: 80px; flex: none; display: grid; justify-items: end; gap: 4px; {op}">'
            f'<span style="{MONO}; font-size: 12.5px; font-weight: 600; white-space: nowrap; font-variant-numeric: tabular-nums">{gb(mb)}</span>'
            f'<span style="display: flex; width: {w}px; height: 4px; border-radius: 4px; background: var(--color-wash); overflow: hidden">'
            f'<span style="width: {full}px; background: var({var})"></span></span>{k}</div>')


def ports(ps, room=3):
    if not ps:
        return f'<span style="{DIM}">—</span>'
    shown = "".join(f'<span style="{MONO}; font-size: 11px; padding: 1px 5px; border-radius: 5px; background: var(--color-wash); {MUTED}">:{p}</span>' for p in ps[:room])
    more = f'<span style="font-size: 11px; {DIM}">+{len(ps) - room}</span>' if len(ps) > room else ""
    return shown + more


def space_link(sp):
    if not sp:
        return f'<span style="{DIM}">—</span>'
    name = sp.split(" · ")[0]
    return (f'<span title="Space öffnen" style="display: inline-flex; align-items: center; gap: 6px; min-width: 0; font-size: 12px; {MUTED}; white-space: nowrap; overflow: hidden">'
            f'<span style="width: 3px; height: 11px; border-radius: 2px; background: var({SG.hue(name)}); flex: none"></span>'
            f'<span style="overflow: hidden; text-overflow: ellipsis; text-decoration: underline; text-decoration-color: var(--color-border-strong); text-underline-offset: 3px">{sp}</span></span>')


def pills(ps):
    out = []
    for p in ps:
        if p.startswith("verwaist:"):
            out.append(spill(f"verwaist · {p[9:]}", "--color-danger", True))
        elif p == "sitzung":
            out.append(spill("offene Sitzung", "--color-live", True))
        elif p == "ohne-terminal":
            out.append(spill("ohne Terminal", "--color-ink-muted"))
        elif p == "system":
            out.append(spill("System", "--color-ink-muted"))
    return "".join(out)


def badge(group, name):
    if group == "agents":
        return K.badge("omp" if name.startswith("omp") else "claude", 22)
    icon = {"dev": "terminal", "browser": "globe", "containers": "server", "other": "grid"}[group]
    var = GROUPS[group][1]
    return (f'<span style="width: 22px; height: 22px; border-radius: 6px; flex: none; display: inline-flex; align-items: center; justify-content: center; '
            f'background: {wash(var, 16)}; color: var({var})">{ic(icon, 13)}</span>')


def action(kind, hover=False):
    if kind == "lock":
        return f'<span title="Geschützt: gehört zum System" style="width: 82px; display: inline-flex; justify-content: flex-end; {DIM}">{ic("lock", 13)}</span>'
    if kind == "docker":
        return f'<span style="width: 82px; display: inline-flex; justify-content: flex-end; align-items: center; gap: 4px; font-size: 12px; color: var(--color-brand); white-space: nowrap">Docker {ic("arrow-right", 12)}</span>'
    if hover:
        return f'<span style="width: 82px; display: inline-flex; justify-content: flex-end">{btn("Beenden", "danger", "power", True)}</span>'
    return f'<span style="width: 82px; display: inline-flex; justify-content: flex-end; {DIM}; font-size: 15px">⋯</span>'


def job_cell(job):
    kind = job[0]
    if kind == "ending":
        return (f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--color-status-working); white-space: nowrap">'
                f'{SG.dot("working", 6, True)}wird beendet … {job[1]}</span>')
    if kind == "done":
        return f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--color-success); white-space: nowrap">{ic("check", 13)}Beendet · {job[1]} frei</span>'
    return ""


def proc_row(group, r, i, hover=False, job=None):
    name, cmd, sp, ps, up, mb, cpu, kids, pl, act = r
    var = GROUPS[group][1]
    gone = job and job[0] == "done"
    bg = "background: var(--color-field);" if hover else ""
    tail = (f'<span style="width: 66px; text-align: right; font-size: 12px; {DIM}; white-space: nowrap; flex: none">{up}</span>'
            f'<span style="width: 44px; text-align: right; {MONO}; font-size: 11.5px; {MUTED}; flex: none">{cpu} %</span>'
            f'{action(act, hover)}')
    if job:
        tail = (f'<span style="flex: none; width: 216px; display: inline-flex; justify-content: flex-end">{job_cell(job)}</span>')
    title, sub = (cmd.split("|") + [""])[:2] if group == "agents" else ("", cmd)
    main = (f'<div style="flex: 1; min-width: 0; display: grid; gap: 3px">'
            f'<div style="display: flex; align-items: center; gap: 7px; min-width: 0; overflow: hidden">'
            f'<span style="font-size: 13px; font-weight: 600; white-space: nowrap; flex: none">{name}</span>'
            f'<span style="font-size: 12.5px; {MUTED}; {ELL}; min-width: 0; flex: 0 1 auto">{title}</span>{pills(pl)}</div>'
            f'<div style="display: flex; align-items: center; gap: 4px; font-size: 11.5px; {DIM}; min-width: 0">'
            f'<span style="{MONO}; {ELL}; min-width: 0">{sub}</span></div></div>')
    return (f'<div style="display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 8px 12px 8px 14px; box-sizing: border-box; {SG.sep(i)} {bg}'
            f'{"opacity: 0.55;" if gone else ""}">'
            f'{rss_col(mb, var, kids, gone)}{badge(group, name)}{main}'
            f'<div style="width: 132px; flex: none; display: flex; min-width: 0">{space_link(sp)}</div>'
            f'<div style="width: 150px; flex: none; display: flex; align-items: center; gap: 4px; flex-wrap: nowrap; overflow: hidden">{ports(ps)}</div>'
            f'{tail}</div>')


def failed_row(group, r, i):
    """still running after SIGTERM: the failure stays on the row, with the hard way behind a second question"""
    name, cmd, sp, ps, up, mb, cpu, kids, pl, act = r
    var = GROUPS[group][1]
    return (f'<div style="display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 10px 12px 12px 14px; {SG.sep(i)} background: {wash("--color-danger", 6)}">'
            f'<div style="display: flex; align-items: center; gap: 12px">{rss_col(mb, var, kids)}{badge(group, name)}'
            f'<div style="flex: 1; min-width: 0; display: grid; gap: 3px"><div style="display: flex; align-items: center; gap: 7px">'
            f'<span style="font-size: 13px; font-weight: 600">{name}</span>{pills(pl)}</div>'
            f'<span style="font-size: 11.5px; {DIM}; {MONO}">{cmd}</span></div>'
            f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--color-danger); white-space: nowrap">{ic("alert", 13)}läuft nach 10 s noch</span></div>'
            f'<div style="margin-left: 92px; display: flex; align-items: center; gap: 8px">'
            f'<span style="flex: 1; min-width: 0; {MONO}; font-size: 11px; {DIM}; {ELL}">SIGTERM an 9 Prozesse · 3 beendet, 6 laufen weiter (PID 51822, 51830, 51831 …)</span>'
            f'{btn("Ausblenden", "ghost", None, True)}{btn("Nochmal", "secondary", "refresh", True)}{btn("Hart beenden …", "danger", "zap", True)}</div></div>')


def group_head(group, n, mb, extra="", top=22, open_=True):
    label, var = GROUPS[group]
    return (f'<div style="display: flex; align-items: center; gap: 9px; margin: {top}px 2px 8px">'
            f'<span style="width: 3px; height: 15px; border-radius: 2px; background: var({var}); flex: none"></span>'
            f'<span style="font-size: var(--text-subheading); font-weight: 600">{label}</span>'
            f'<span style="display: inline-flex; opacity: 0.7; {DIM}">{ic("chevron-down" if open_ else "chevron-right", 13)}</span>'
            f'<span style="flex: 1"></span>'
            f'<span style="font-size: 12px; {MUTED}; white-space: nowrap">{extra}{n} · <b style="color: var(--color-ink); font-weight: 600">{gb(mb)}</b></span></div>')


def block(group, rows, n_label, total_mb, extra="", hover=None, jobs=None, failed=None, top=22, limit=None):
    out = []
    for i, r in enumerate(rows[:limit]):
        if failed == i:
            out.append(failed_row(group, r, i))
        else:
            out.append(proc_row(group, r, i, hover == i, (jobs or {}).get(i)))
    return group_head(group, n_label, total_mb, extra, top) + SG.group(out)


# ---------------------------------------------------------------- the tab bar and the memory card

TABS = [("Worktrees", "drive", "31,4 GB"), ("Docker", "server", "18,2 GB"), ("Caches", "folder", "12,6 GB"), ("Prozesse", "cpu", "20,6 GB RAM")]


def tabs(sel="Prozesse", ram="20,6 GB RAM"):
    out = []
    for name, icon, val in TABS:
        on = name == sel
        val = ram if name == "Prozesse" else val
        st = ("color: var(--color-ink); box-shadow: inset 0 -2px 0 var(--color-brand);" if on else f"{MUTED};")
        out.append(f'<span style="display: inline-flex; align-items: center; gap: 7px; height: 38px; padding: 0 2px; font-size: 13.5px; font-weight: {600 if on else 500}; {st}">'
                   f'{ic(icon, 15)}{name}<span style="{MONO}; font-size: 11px; {DIM}; font-weight: 500">{val}</span></span>')
    return (f'<div style="display: flex; align-items: center; gap: 22px; margin: 0 0 16px; box-shadow: inset 0 -1px 0 var(--color-border)">{"".join(out)}'
            f'<span style="flex: 1"></span></div>')


def legend(var, label, val, stripe=False):
    return W.legend(var, label, val, stripe)


PRESSURE = {"normal": ("--color-success", "Druck normal"), "warn": ("--color-warning", "Druck erhöht"), "critical": ("--color-danger", "Druck kritisch")}


def mem_card(total=MEM_TOTAL, used=MEM_USED, swap=(SWAP_USED, SWAP_TOTAL), sums=SUMS, pressure="warn", name="MacBook-Pro16", note="aktualisiert vor 2 s",
             system_label="System & komprimiert"):
    Wd = 920 - 32
    px = lambda g: round(Wd * g / total)  # noqa: E731
    f = lambda g: f"{g:.1f} GB".replace(".", ",")  # noqa: E731
    seg = lambda w, bg: f'<span style="width: {w}px; flex: none; {bg}"></span>'  # noqa: E731
    parts = [seg(px(sums[g]), f"background: var({GROUPS[g][1]})" if g != "other" else "background: color-mix(in srgb, var(--color-ink-dim) 75%, transparent)") for g in GROUPS]
    system = max(0.0, used - sum(sums.values()))
    parts.append(seg(px(system), "background: repeating-linear-gradient(135deg, var(--color-ink-dim) 0 3px, color-mix(in srgb, var(--color-ink-dim) 35%, transparent) 3px 6px)"))
    bar = '<div style="display: flex; height: 10px; border-radius: 6px; overflow: hidden; background: var(--color-wash)">' + "".join(parts) + '</div>'
    pv, pl = PRESSURE[pressure]
    head = (f'<div style="display: flex; align-items: baseline; gap: 10px; margin-bottom: 10px">'
            f'<span style="font-size: var(--text-title); font-weight: 600; letter-spacing: -0.2px">Arbeitsspeicher {f(used)} belegt</span>'
            f'<span style="font-size: 13px; {MUTED}">{name} · <b style="color: var(--color-ink); font-weight: 600">{f(total - used)} verfügbar</b> von {f(total)}</span>'
            f'<span style="flex: 1"></span>'
            f'<span style="align-self: center">{spill(pl, pv, True)}</span>'
            f'<span style="font-size: 12px; {DIM}">{note}</span></div>')
    leg = "".join(legend(GROUPS[g][1], GROUPS[g][0], f(sums[g])) for g in GROUPS)
    leg += legend("--color-ink-dim", system_label, f(system), True) + legend("--color-wash", "verfügbar", f(total - used))
    sw = ""
    if swap[1]:
        pct = round(100 * swap[0] / swap[1])
        tone = "--color-warning" if pct > 60 else "--color-ink-dim"
        sw = (f'<span style="flex: 1"></span><span style="display: inline-flex; align-items: center; gap: 7px; white-space: nowrap">Swap '
              f'<b style="color: var(--color-ink); font-weight: 600; {MONO}; font-size: 12px">{f(swap[0])}</b> von {f(swap[1])}'
              f'<span style="display: block; width: 60px; height: 4px; border-radius: 4px; background: var(--color-wash); overflow: hidden">'
              f'<span style="display: block; width: {pct}%; height: 100%; background: var({tone})"></span></span></span>')
    else:
        sw = f'<span style="flex: 1"></span><span style="white-space: nowrap">Swap aus</span>'
    leg = (f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; margin-top: 10px; font-size: 12px; {MUTED}">{leg}{sw}</div>')
    return card(head + bar + leg, "padding: 16px 16px 14px")


def chips(sel="alle", counts=(16, 3, 4, 4, 1, 2, 4)):
    a, v, ag, dv, br, co, ot = counts
    out = [W.chip("Alle", a, sel == "alle"), W.chip("Verwaist", v, sel == "verwaist", "alert", "--color-danger"),
           '<span style="width: 1px; height: 18px; background: var(--color-border-strong); flex: none; margin: 0 2px"></span>',
           W.chip("Agenten", ag, sel == "agents"), W.chip("Dev-Server", dv, sel == "dev"), W.chip("Browser", br, sel == "browser"),
           W.chip("Container", co, sel == "containers"), W.chip("Sonstige", ot, sel == "other")]
    sort = (f'<span style="display: inline-flex; align-items: center; gap: 5px; font-size: 12.5px; {MUTED}; white-space: nowrap">'
            f'Nach <b style="color: var(--color-ink); font-weight: 550">Speicher</b>{ic("chevron-down", 12)}</span>')
    return f'<div style="display: flex; align-items: center; gap: 6px; margin-top: 18px">{"".join(out)}<span style="flex: 1"></span>{sort}</div>'


def header(sub):
    acts = f'<div style="display: flex; align-items: center; gap: 8px">{btn("Pause", "ghost", "pause")}</div>'
    return (f'<div style="display: flex; align-items: flex-end; gap: 10px; margin-bottom: 14px">'
            f'<div style="flex: 1"><h1 style="margin: 0; font-size: var(--text-display); line-height: var(--leading-display); letter-spacing: var(--tracking-display); font-weight: 650">Aufräumen</h1>'
            f'<div style="margin-top: 6px; font-size: var(--text-note); {MUTED}">{sub}</div></div>{acts}</div>')


SUB = ('Speicher und Prozesse · <span style="color: var(--color-danger); font-weight: 500">3 verwaist (3,1 GB)</span> · '
       'nichts endet von selbst')


def top(sub=SUB, sel="alle", **kw):
    return header(sub) + tabs() + mem_card(**kw) + chips(sel)


def main_dark():
    return W.column(top() + block("agents", AGENTS, "4 Agenten", 2097, hover=None)
                    + block("dev", DEV, "4 Stacks", 1953, hover=1))


def main_tidy():
    sub = ('<span style="color: var(--color-danger); font-weight: 500">3 verwaist</span> · Ordner gelöscht, Elternprozess beendet oder kein Space mehr offen – '
           'beenden gibt <b style="color: var(--color-ink)">3,1 GB</b> frei')
    return W.column(top(sub, "verwaist") + block("dev", [DEV[1]], "1 Stack", 812, top=22)
                    + block("browser", BROWSER, "9 Prozesse", 1310)
                    + group_head("agents", "1 Agent", 1012, top=22)
                    + SG.group([proc_row("agents", ("claude", "„Kundenakte Recto“|PID 71240 · ~/.herdr/worktrees/tendr/3590 · Space geschlossen", "", [], "3 T 6 h",
                                                    1012, "0,0", 2, ["verwaist:kein Pane"], "end"), 0)]))


def main_jobs():
    return W.column(top() + block("dev", DEV, "4 Stacks", 1953, jobs={1: ("done", "812 MB"), 3: ("ending", "4 s")})
                    + block("browser", BROWSER, "9 Prozesse", 1310, failed=0))


# ---------------------------------------------------------------- dialogs

def end_dialog():
    r = DEV[0]
    kids = (f'<div style="display: grid; gap: 4px; padding: 10px 12px; border-radius: var(--radius-row); background: var(--color-field); {MONO}; font-size: 11.5px; {MUTED}">'
            + "".join(f'<div style="display: flex; gap: 10px"><span style="width: 44px; {DIM}">{p}</span><span style="width: 58px; text-align: right">{m}</span><span style="{ELL}">{c}</span></div>'
                      for p, m, c in [("92426", "38 MB", "yarn dev"), ("93173", "41 MB", "turbo run dev"), ("94729", "222 MB", "node apps/backoffice/dist/worker"),
                                      ("94730", "172 MB", "node apps/backoffice/dist/main"), ("93302", "41 MB", "storybook dev -p 6012")])
            + f'<div style="{DIM}">… und 17 weitere</div></div>')
    inner = (f'<div style="display: flex; align-items: center; gap: 10px"><span style="width: 32px; height: 32px; border-radius: var(--radius-md); '
             f'background: {wash("--color-danger", 14)}; color: var(--color-danger); display: inline-flex; align-items: center; justify-content: center">{ic("power", 16)}</span>'
             f'<div style="display: grid"><b style="font-size: var(--text-title); font-weight: 600">Dev-Server beenden?</b>'
             f'<span style="font-size: 12.5px; {MUTED}">Beendet PID 92426 yarn dev (tendr · 3653, Ports 4022, 4471 + 12), 1,1 GB</span></div></div>'
             f'<p style="margin: 14px 0 10px; font-size: 13px; {MUTED}">Der ganze Stack endet: 22 Prozesse, gestartet als omp-Dienst <span style="{MONO}; font-size: 12px">dev-3653</span>. '
             f'Erst freundlich (SIGTERM) – was nach 10 s noch läuft, zeigt Hollr dir an.</p>{kids}'
             f'<div style="display: flex; align-items: center; gap: 8px; margin: 14px 0 0; font-size: 13px; {MUTED}">{ic("cpu", 15)}'
             f'Wird frei: <b style="color: var(--color-ink); {MONO}; font-size: 12.5px">1,1 GB</b><span style="{DIM}">· die Ports 4022 … 6012 werden frei</span></div>'
             f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 20px"><span style="font-size: 11.5px; {DIM}; {MONO}">kill -TERM 92426 …</span>'
             f'<span style="flex: 1"></span>{btn("Abbrechen", "secondary")}'
             f'<span role="button" style="display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 14px; border-radius: var(--radius-md); background: var(--color-danger); color: white; font-size: var(--text-note); font-weight: 600">'
             f'{ic("power", 15)}Beenden</span></div>')
    return W.scrim(W.dialog(560, inner))


def loud_box(title, text):
    return (f'<div style="display: grid; gap: 6px; padding: 12px 14px; border-radius: var(--radius-row); background: {wash("--color-danger", 10)}; '
            f'box-shadow: inset 0 0 0 1px {wash("--color-danger", 38)}">'
            f'<div style="display: flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 650; color: var(--color-danger)">{ic("alert", 14)}{title}</div>'
            f'<div style="font-size: 12.5px; {MUTED}">{text}</div></div>')


def agent_dialog():
    warn = loud_box("Das ist der Agent hinter einer offenen Sitzung",
                    "Was er gerade tut, bricht ab. Der Space tendr bleibt offen, das Pane zeigt danach nur noch die Shell; "
                    "den Verlauf kannst du mit omp --resume wieder aufnehmen.")
    inner = (f'<div style="display: flex; align-items: center; gap: 10px">{K.badge("omp", 32)}'
             f'<div style="display: grid"><b style="font-size: var(--text-title); font-weight: 600">Agent einer offenen Sitzung beenden?</b>'
             f'<span style="font-size: 12.5px; {MUTED}">Beendet PID 99756 omp (tendr, Sitzung „CI-Fehler analysieren“), 214 MB</span></div></div>'
             f'<div style="margin: 14px 0 12px">{warn}</div>'
             f'<p style="margin: 0; font-size: 13px; {MUTED}">Lieber im Space selbst beenden? {K.btn("Space öffnen", "ghost", "layers", True)}</p>'
             f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 20px"><span style="font-size: 11.5px; {DIM}; {MONO}">kill -TERM 99756</span>'
             f'<span style="flex: 1"></span>{btn("Abbrechen", "secondary")}'
             f'<span role="button" style="display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 14px; border-radius: var(--radius-md); background: var(--color-danger); color: white; font-size: var(--text-note); font-weight: 600">'
             f'{ic("power", 15)}Agent trotzdem beenden</span></div>')
    return W.scrim(W.dialog(560, inner))


def kill_dialog():
    inner = (f'<div style="display: flex; align-items: center; gap: 10px"><span style="width: 32px; height: 32px; border-radius: var(--radius-md); '
             f'background: var(--color-danger); color: white; display: inline-flex; align-items: center; justify-content: center">{ic("zap", 16)}</span>'
             f'<div style="display: grid"><b style="font-size: var(--text-title); font-weight: 600">Hart beenden?</b>'
             f'<span style="font-size: 12.5px; {MUTED}">Chromium (headless) · 6 Prozesse laufen nach SIGTERM weiter, 1,2 GB</span></div></div>'
             f'<div style="margin: 14px 0 0">{loud_box("SIGKILL lässt keine Zeit zum Aufräumen", "Offene Dateien, Sperren und temporäre Profile bleiben liegen. Für einen verwaisten Test-Browser ist das in Ordnung – für eine Datenbank nicht.")}</div>'
             f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 20px"><span style="font-size: 11.5px; {DIM}; {MONO}">kill -KILL 51822 51830 51831 …</span>'
             f'<span style="flex: 1"></span>{btn("Abbrechen", "secondary")}'
             f'<span role="button" style="display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 14px; border-radius: var(--radius-md); background: var(--color-danger); color: white; font-size: var(--text-note); font-weight: 600">'
             f'{ic("zap", 15)}Hart beenden</span></div>')
    return W.scrim(W.dialog(520, inner))


# ---------------------------------------------------------------- workr (Linux): the PR test stacks take the memory

WORKR_CONT = [
    ("tendr-pr-3809", "Compose · 7 Container · tendr-pr-3809.workr.dev", "", [38090], "3 T 2 h", 4710, "4,2", 0, [], "docker"),
    ("tendr-pr-3802", "Compose · 7 Container · tendr-pr-3802.workr.dev", "", [38020], "5 T 7 h", 4420, "1,1", 0, [], "docker"),
    ("tendr-pr-3790", "Compose · 7 Container · PR gemergt", "", [37900], "9 T 1 h", 4180, "0,6", 0, [], "docker"),
    ("sandcastle-TENDR-1106", "Sandcastle · Claude im Container", "tendr", [], "1 h 12 min", 2860, "38,0", 0, [], "docker"),
    ("sandcastle-TENDR-1150", "Sandcastle · omp im Container", "tendr", [], "26 min", 2310, "22,4", 0, [], "docker"),
]


def main_workr():
    sums = {"agents": 3.4, "dev": 1.6, "browser": 2.2, "containers": 38.7, "other": 2.9}
    sub = ('Speicher und Prozesse auf workr · <span style="color: var(--color-danger); font-weight: 500">2 verwaist (2,9 GB)</span> · '
           'Container nehmen das meiste – aufräumen im Docker-Tab')
    agents = [("claude", "„TENDR-1150 Kundenakte“|PID 2214806 · /srv/sandcastle/tendr", "tendr", [], "3 h 40 min", 940, "2,4", 6, ["sitzung"], "end"),
              ("omp", "„Refinement Dezember“|PID 1988031 · ~/projects/tendr", "tendr", [], "1 T 2 h", 610, "0,8", 3, ["sitzung"], "end")]
    head = header(sub) + tabs(ram="54,8 GB RAM") + mem_card(62.7, 54.8, (0, 0), sums, "warn", "workr", "aktualisiert vor 3 s", "Kernel & Cache") + chips(counts=(19, 2, 4, 2, 2, 9, 2))
    cont = (group_head("containers", "9 Stacks", 39630, '<span style="color: var(--color-brand)">im Docker-Tab aufräumen →</span><span style="color: var(--color-ink-dim)"> · </span>')
            + SG.group([proc_row("containers", r, i) for i, r in enumerate(WORKR_CONT)]))
    return W.column(head + cont + block("agents", agents, "4 Agenten", 3480))


# ---------------------------------------------------------------- frames

def side(scope="MacBook-Pro16"):
    return W.side(scope).replace(">Worktrees<", ">Aufräumen<")


def crumbs(scope):
    return (f'<span>{scope or "Alle Rechner"}</span>{ic("chevron-right", 13)}<span>Aufräumen</span>{ic("chevron-right", 13)}'
            f'<b style="color: var(--color-ink); font-weight: 600">Prozesse</b>')


def desk(title, main, theme="hollr-next", scope="MacBook-Pro16", overlay=""):
    top_ = K.topbar(crumbs(scope), btn("", "ghost", "bell") + btn("Neue Sitzung", "primary", "plus"))
    return (
        f'<main data-artboard="{title}" data-design-system="{theme}" style="position: relative; display: flex; box-sizing: border-box; width: 1280px; height: 820px; overflow: hidden; '
        'background: var(--color-surface); color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body)">\n'
        f'{side(scope)}\n<section style="flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: hidden">\n{top_}\n'
        f'<div style="flex: 1; min-height: 0; overflow: hidden; position: relative">{main}</div>\n</section>\n{overlay}</main>\n')


if __name__ == "__main__":
    SG.write("next-cleanup-procs.html", [
        desk("Prozesse · MacBook-Pro16 · dunkel", main_dark()),
        desk("Prozesse · Verwaist · hell", main_tidy(), "hollr-next-light"),
        desk("Prozesse · Beenden bestätigen", main_dark(), overlay=end_dialog()),
        desk("Prozesse · wird beendet / läuft noch", main_jobs()),
        desk("Prozesse · Hart beenden", main_jobs(), overlay=kill_dialog()),
        desk("Prozesse · Agent einer offenen Sitzung", main_dark(), overlay=agent_dialog()),
        desk("Prozesse · workr (Linux)", main_workr(), scope="workr"),
    ], "Aufräumen · Prozesse")
