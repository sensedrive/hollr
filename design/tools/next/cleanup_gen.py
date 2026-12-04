"""Hollr Next – „Aufräumen“: Worktrees · Docker · Caches · Prozesse (pages/next-cleanup.html).

Martin: „Gibt es noch andere Dinge, die wir aufräumen könnten? Docker? … wir erreichen ja schnell die Grenze unserer
Festplattenkapazität, oder eben Arbeitsspeicher und Prozesse.“

„Worktrees & Speicher“ becomes „Aufräumen“ with tabs. On top, shared by every tab, the machine's disk: free/total and
what each category takes (Worktrees · Docker · Caches · Rest · frei), the aufräumbar part striped. Docker (per machine,
background scan, cached): compose / lul-workr stacks (the per-PR test servers on workr – PR gemergt → „Stack abbauen“
with lul-workr's own teardown), the build cache, images (dangling, old lul-workr sandbox versions, used by containers),
volumes (attached or not), stopped containers. Caches: the tools' caches with their own clean command (bun, npm, pnpm,
Homebrew, uv, pip, Simulatoren …), shown with the command; DerivedData and Playwright's old browsers only shown.
Nothing goes by itself, everything runs as a job (AGENTS.md): the row says „läuft …“, a failure stays with the output.

Numbers: workr as `docker system df -v` showed it on 2026-12-04 (read-only), the Mac's caches as `du` measured them.
"""
import sys

sys.path.insert(0, "/Users/martin/projects/hollr/design/tools/next")
from next_kit import *  # noqa
import next_kit as K
import start_gen as SG
import worktrees_gen as W
import worktrees2_gen as W2

K.ICONS["box"] = "M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16zM3.3 7 12 12l8.7-5M12 22V12"
K.ICONS["cpu"] = "M9 2v2M15 2v2M9 20v2M15 20v2M2 9h2M2 15h2M20 9h2M20 15h2M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 9h6v6H9z"

MONO, DIM, MUTED, ELL, wash = W.MONO, W.DIM, W.MUTED, W.ELL, W.wash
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


# ---------------------------------------------------------------- shared: header, disk card, tabs

def header(sub, acts=""):
    return (f'<div style="display: flex; align-items: flex-end; gap: 10px; margin-bottom: 16px">'
            f'<div style="flex: 1"><h1 style="margin: 0; font-size: var(--text-display); line-height: var(--leading-display); letter-spacing: var(--tracking-display); font-weight: 650">Aufräumen</h1>'
            f'<div style="margin-top: 6px; font-size: var(--text-note); {MUTED}">{sub}</div></div>'
            f'<div style="display: flex; align-items: center; gap: 8px">{acts}</div></div>')


def disk(total, free, parts, name, at="geprüft vor 3 Min."):
    """parts: (var, label, gb, tidy_gb)"""
    Wd = 920 - 32
    px = lambda x: round(Wd * x / total)  # noqa: E731
    used = total - free
    known = sum(p[2] for p in parts)
    seg = lambda w, bg: f'<span style="width: {w}px; flex: none; background: {bg}"></span>'  # noqa: E731
    bar = '<div style="display: flex; height: 10px; border-radius: 6px; overflow: hidden; background: var(--color-wash)">'
    for var, _, x, tidy in parts:
        bar += seg(px(x - tidy), f"var({var})") + seg(px(tidy), stripe(var))
    bar += seg(px(used - known), "color-mix(in srgb, var(--color-ink-dim) 55%, transparent)") + "</div>"
    tidy_all = sum(p[3] for p in parts)
    leg = "".join(W.legend(var, label, g(x)) for var, label, x, _ in parts)
    leg += (f'<span style="display: inline-flex; align-items: center; gap: 6px; white-space: nowrap"><span style="width: 9px; height: 9px; border-radius: 3px; '
            f'background: {stripe("--color-ink-dim")}; flex: none"></span>davon aufräumbar <b style="color: var(--color-success); font-weight: 600; {MONO}; font-size: 12px">{g(tidy_all)}</b></span>')
    leg += W.legend("--color-ink-dim", "Rest", g(used - known)) + W.legend("--color-wash", "frei", g(free))
    low = free / total < 0.15
    head = (f'<div style="display: flex; align-items: baseline; gap: 10px; margin-bottom: 10px">'
            f'<span style="font-size: var(--text-title); font-weight: 600; letter-spacing: -0.2px">{name}</span>'
            f'<span style="font-size: 13px; {MUTED}"><b style="color: var({"--color-status-waiting" if low else "--color-ink"}); font-weight: 600">{g(free)} frei</b> von {g(total)}</span>'
            f'<span style="flex: 1"></span><span style="font-size: 12px; {DIM}">{at}</span></div>')
    leg = f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px 18px; margin-top: 10px; font-size: 12px; {MUTED}">{leg}</div>'
    return card(head + bar + leg, "padding: 16px 16px 14px")


def tabs(sel, items):
    """items: (key, label, icon, right)"""
    out = []
    for key, label, icon, right in items:
        on = key == sel
        r = f'<span style="{MONO}; font-size: 11.5px; color: var({"--color-ink-muted" if on else "--color-ink-dim"})">{right}</span>' if right else ""
        out.append(f'<span style="display: inline-flex; align-items: center; gap: 7px; height: 38px; padding: 0 2px; margin-right: 22px; font-size: 13.5px; '
                   f'font-weight: {600 if on else 500}; color: var({"--color-ink" if on else "--color-ink-muted"}); '
                   f'box-shadow: {"inset 0 -2px 0 var(--color-brand)" if on else "none"}">{ic(icon, 15)}{label}{r}</span>')
    return (f'<div style="display: flex; align-items: center; margin-top: 18px; box-shadow: inset 0 -1px 0 var(--color-border)">{"".join(out)}</div>')


def tab_items(docker="89,1 GB", caches="9,4 GB", wt="18,2 GB", procs="412"):
    return [("wt", "Worktrees", "branch", wt), ("docker", "Docker", "box", docker), ("caches", "Caches", "folder", caches),
            ("procs", "Prozesse", "cpu", procs)]


def chips(items, sel):
    out = []
    for i, (key, label, n, icon, tone) in enumerate(items):
        if i == 2:
            out.append('<span style="width: 1px; height: 18px; background: var(--color-border-strong); flex: none; margin: 0 2px"></span>')
        out.append(W.chip(label, n, key == sel, icon, tone))
    return f'<div style="display: flex; align-items: center; gap: 6px; margin-top: 16px">{"".join(out)}</div>'


def section(title, right="", top=22):
    return (f'<div style="display: flex; align-items: baseline; gap: 9px; margin: {top}px 2px 8px">'
            f'<span style="font-size: 15px; font-weight: 600">{title}</span><span style="flex: 1"></span>'
            f'<span style="font-size: 12px; {MUTED}; white-space: nowrap">{right}</span></div>')


def size_col(x, mx, var=DOCKER, dim=False):
    full = min(72, max(3, round(72 * x / mx)))
    return (f'<div style="width: 80px; flex: none; display: grid; justify-items: end; gap: 5px; opacity: {0.55 if dim else 1}">'
            f'<span style="{MONO}; font-size: 12.5px; font-weight: 600">{g(x)}</span>'
            f'<span style="display: flex; width: 72px; height: 4px; border-radius: 4px; background: var(--color-wash); overflow: hidden; justify-content: flex-end">'
            f'<span style="width: {full}px; background: var({var})"></span></span></div>')


def row(i, x, mx, name, pills="", meta="", right="", acts="", var=DOCKER, bg="", mono=True, state=None, error=""):
    """state: None | running | queued | failed"""
    lead = ""
    if state == "failed":
        bg = f"background: {wash('--color-danger', 6)};"
        lead = '<span style="position: absolute; left: 0; top: 8px; bottom: 8px; width: 3px; border-radius: 2px; background: var(--color-danger)"></span>'
        pills += W.spill("fehlgeschlagen", "--color-danger")
        meta = (f'<div style="display: flex; align-items: flex-start; gap: 6px; font-size: 12px; color: var(--color-danger); min-width: 0">'
                f'{ic("alert", 13, style="margin-top: 2px")}<span style="{MONO}; font-size: 11.5px; line-height: 1.45">{error}</span></div>')
        acts = btn("Erneut versuchen", "secondary", "refresh", True) + btn("Verwerfen", "ghost", None, True)
    elif state in ("running", "queued"):
        working = state == "running"
        txt = right or ("läuft …" if working else "wartet …")
        pills += (f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 18px; padding: 0 8px 0 6px; border-radius: var(--radius-pill); '
                  f'background: {wash("--color-status-working" if working else "--color-ink-dim", 15)}; color: var({"--color-status-working" if working else "--color-ink-muted"}); '
                  f'font-size: 11px; font-weight: 550; white-space: nowrap">{W2.spinner(size=10) if working else ic("clock", 11)}{txt}</span>')
        if working:
            meta = (f'<div style="display: flex; align-items: center; gap: 10px; font-size: 11.5px; {DIM}; min-width: 0">{meta}'
                    f'<span style="display: block; position: relative; height: 3px; width: 200px; border-radius: 3px; background: var(--color-wash); overflow: hidden; flex: none">'
                    f'<span style="position: absolute; left: 34%; width: 28%; height: 100%; border-radius: 3px; background: var(--color-status-working)"></span></span></div>')
        right = '<span style="font-size: 12px; color: var(--color-ink-dim); white-space: nowrap">seit 12 s</span>' if working else ""
        acts = ""
    if meta and not meta.startswith("<div"):
        meta = f'<div style="display: flex; align-items: center; gap: 0; font-size: 11.5px; {DIM}; min-width: 0; {ELL}">{meta}</div>'
    nm = f'<span style="{MONO if mono else ""}; font-size: 13px; font-weight: 550; {ELL}; min-width: 0; flex: 0 1 auto">{name}</span>'
    return (f'<div style="position: relative; display: flex; align-items: {"flex-start" if state == "failed" else "center"}; gap: 14px; min-height: 52px; '
            f'padding: 8px 12px 8px 14px; box-sizing: border-box; {SG.sep(i)} {bg}">{lead}'
            f'{size_col(x, mx, var, dim=state in ("running", "queued"))}'
            f'<div style="flex: 1; min-width: 0; display: grid; gap: 3px">'
            f'<div style="display: flex; align-items: center; gap: 7px; min-width: 0">{nm}{pills}</div>{meta}</div>'
            f'{right}<div style="display: flex; align-items: center; gap: 4px; flex: none">{acts}</div></div>')


def dotsep(*parts):
    return '<span style="padding: 0 6px">·</span>'.join(p for p in parts if p)


def ago(s):
    return f'<span style="font-size: 12px; {DIM}; white-space: nowrap; flex: none">{s}</span>'


MORE = f'<span title="Mehr" style="width: 28px; text-align: center; {DIM}; font-size: 15px">⋯</span>'


def column(inner):
    return W.column(inner)


# ---------------------------------------------------------------- Docker (workr)

WORKR = dict(total=301, free=74, name="workr · /")
WORKR_PARTS = [(WT, "Worktrees", 18.2, 6.1), (DOCKER, "Docker", 89.1, 61.6), (CACHE, "Caches", 9.4, 0)]
DOCKER_SUB = 'Docker 29.1 · 51 Images · 55 Container · 191 Volumes · <span style="color: var(--color-success)">61,6 GB aufräumbar</span>'
MX = 34.4


def stack_row(i, name, pr, apps, mem, gb, tidy, state=None, error="", hover=False):
    pills = W.tool_pill("sandcastle").replace("Sandcastle", "lul-workr")
    if pr[1] == "merged":
        pills += W.spill(f"PR #{pr[0]} gemergt", "--color-success")
    elif pr[1] == "closed":
        pills += W.spill(f"PR #{pr[0]} geschlossen", "--color-ink-dim")
    elif pr[1] == "open":
        pills += W.spill(f"PR #{pr[0]} offen", "--color-status-working", True)
    meta = dotsep(f'{apps[0]} von {apps[1]} Apps laufen', f'RAM&nbsp;<b style="color: var(--color-ink-muted); font-weight: 600; {MONO}">{mem}</b>', f'<span style="{MONO}">{name}.128-140-61-8.nip.io</span>')
    acts = (btn("Stack abbauen", "danger" if not tidy else "secondary", "trash", True) if hover or tidy else MORE)
    return row(i, gb, MX, name, pills, meta, ago("seit 4 Wochen"), acts, state=state, error=error,
               bg="background: var(--color-field);" if hover else "")


def compose_row(i, name, n, mem, gb, gone=False, path="~/projects/bpg"):
    pills = W.tool_pill("manual").replace("von Hand", "compose")
    if gone:
        pills += W.spill("Ordner fehlt", "--color-status-waiting")
    meta = dotsep(f"{n}", f'RAM&nbsp;<b style="color: var(--color-ink-muted); font-weight: 600; {MONO}">{mem}</b>' if mem else "", f'<span style="font-family: var(--font-mono)">{path}</span>')
    return row(i, gb, MX, name, pills, meta, ago("vor 9 Tagen"), btn("Stack abbauen", "secondary", "trash", True) if gone else MORE)


def build_row(i, state=None):
    meta = dotsep("283 Einträge", "nichts davon in Benutzung", '<span style="font-family: var(--font-mono)">docker builder prune</span>')
    return row(i, 34.4, MX, "Build-Cache", W.spill("34,4 GB frei machbar", "--color-success"), meta, "wird geleert …" if state else "",
               btn("Leeren", "secondary", "trash", True), mono=False, state=state)


def image_row(i, name, gb, pills, meta, age, acts=MORE, state=None, error=""):
    return row(i, gb, MX, name, pills, meta, ago(age), acts, state=state, error=error)


def volume_row(i, name, gb, used, meta, tidy=False):
    pills = W.spill("in Benutzung", "--color-status-working", True) if used else W.spill("ungenutzt", "--color-ink-dim")
    return row(i, gb, MX, name, pills, meta, "", btn("Entfernen", "ghost", "trash", True) if tidy else MORE)


def docker_head(acts=None):
    a = acts if acts is not None else btn("Neu prüfen", "ghost", "refresh") + btn("14 Aufräumbare entfernen …", "secondary", "trash")
    return header(DOCKER_SUB, a)


def docker_chips(sel="alle"):
    return chips([("alle", "Alle", 304, None, None), ("tidy", "Aufräumbar", 14, "check-circle", "--color-success"),
                  ("stacks", "Stacks", 4, None, None), ("images", "Images", 51, None, None), ("cont", "Container", 55, None, None),
                  ("vol", "Volumes", 191, None, None), ("cache", "Build-Cache", 1, None, None)], sel)


def docker_list(hover_stack=False, jobs=False):
    stacks = [stack_row(0, "tendr-pr-2624", (2624, "merged"), (18, 18), "5,1 GB", 9.3, True, hover=hover_stack,
                        state="running" if jobs else None),
              stack_row(1, "tendr-pr-3809", (3809, "open"), (18, 18), "4,8 GB", 1.2, False),
              compose_row(2, "bpg", "3 Container, alle gestoppt", "", 0.4, gone=False),
              compose_row(3, "haccp-local", "2 Container, gestoppt", "", 0.1, gone=True, path="~/projects/haccp/.docker")]
    imgs = [image_row(0, "sandcastle:tendr", 5.2, W.spill("4 Container", "--color-ink-muted"), dotsep("Projekt-Image von tendr", "lul-workr 1.1.5 · node24"), "vor 3 Wochen"),
            image_row(1, "lul-workr-sandbox:1.0.9-node24", 2.1, W.spill("alte Version", "--color-status-waiting") + W.spill("ungenutzt", "--color-ink-dim"),
                      dotsep("lul-workr ist auf 1.1.5", "kein Projekt nutzt 1.0.9 mehr"), "vor 7 Wochen", btn("Entfernen", "ghost", "trash", True),
                      state="failed" if jobs else None,
                      error="Error response from daemon: conflict: unable to remove repository reference (must force) – container 3f2a9c1e is using its referenced image" if jobs else ""),
            image_row(2, "mysql:9.7.0", 1.3, W.spill("1 Container", "--color-ink-muted"), dotsep("dokku.mysql.ilims-db"), "vor 6 Monaten"),
            image_row(3, "goacme/lego:v4.35.2", 0.12, W.spill("ungenutzt", "--color-ink-dim"), dotsep("seit 7 Monaten kein Container"), "vor 7 Monaten", btn("Entfernen", "ghost", "trash", True))]
    return (section("Stacks", 'Testserver und compose-Projekte · RAM <b style="color: var(--color-ink); font-family: var(--font-mono)">9,9 GB</b> von 30,6 GB')
            + SG.group(stacks)
            + section("Build-Cache", "", 18) + SG.group([build_row(0, "running" if jobs else None)])
            + section("Images", '51 · <span style="color: var(--color-success)">3 aufräumbar</span> · <b style="color: var(--color-ink); font-family: var(--font-mono)">28,4 GB</b>', 18)
            + SG.group(imgs))


def main_docker():
    return column(docker_head() + disk(**WORKR, parts=WORKR_PARTS) + tabs("docker", tab_items()) + docker_chips() + docker_list())


def main_docker_tidy():
    vols = [volume_row(0, "182 anonyme Volumes", 23.9, False, dotsep("an keinem Container", "Hashes wie 50af8f93…"), True),
            volume_row(1, "bpg_mongo_data", 0.33, False, dotsep("an keinem Container", '<span style="color: var(--color-status-waiting)">benannt – Daten gehen verloren</span>'))]
    conts = [row(0, 0.15, MX, "sandcastle-1a626e27", W.spill("gestoppt", "--color-ink-dim"), dotsep("sandcastle:tendr", "seit 3 Wochen gestoppt"), ago("vor 3 Wochen"), btn("Entfernen", "ghost", "trash", True)),
             row(1, 0.15, MX, "sandcastle-49a073e5", W.spill("gestoppt", "--color-ink-dim"), dotsep("sandcastle:tendr", "seit 3 Wochen gestoppt"), ago("vor 3 Wochen"), btn("Entfernen", "ghost", "trash", True))]
    stacks = [stack_row(0, "tendr-pr-2624", (2624, "merged"), (18, 18), "5,1 GB", 9.3, True),
              compose_row(1, "haccp-local", "2 Container, gestoppt", "", 0.1, gone=True, path="~/projects/haccp/.docker")]
    sub_tidy = ('<span style="color: var(--color-success); font-weight: 500">14 aufräumbar</span> · PR gemergt, gestoppt, ungenutzt oder '
                'dangling – nichts, was ein laufender Container braucht')
    return column(header(sub_tidy, btn("Neu prüfen", "ghost", "refresh") + btn("14 Aufräumbare entfernen …", "secondary", "trash"))
                  + disk(**WORKR, parts=WORKR_PARTS) + tabs("docker", tab_items()) + docker_chips("tidy")
                  + section("Stacks", "2 aufräumbar") + SG.group(stacks)
                  + section("Volumes", "183 aufräumbar · 24,2 GB", 18) + SG.group(vols)
                  + section("Container", "2 aufräumbar", 18) + SG.group(conts))


def main_docker_jobs():
    acts = btn("Neu prüfen", "ghost", "refresh") + W2.running_pill(2, "43,7 GB").replace("entfernt", "laufen").replace("werden laufen …", "laufen …")
    sub = 'Docker 29.1 · 2 Aufträge laufen im Hintergrund – du kannst weiterarbeiten, auch die App schließen'
    return column(header(sub, acts) + disk(**WORKR, parts=WORKR_PARTS) + tabs("docker", tab_items()) + docker_chips() + docker_list(jobs=True))


def main_docker_off():
    mac = MAC
    parts = [(WT, "Worktrees", 12.4, 3.1), (DOCKER, "Docker", 0, 0), (CACHE, "Caches", 3.4, 2.4)]
    off = card(
        f'<div style="display: flex; align-items: flex-start; gap: 14px">'
        f'<span style="width: 36px; height: 36px; border-radius: var(--radius-md); background: {wash("--color-ink-dim", 16)}; color: var(--color-ink-muted); '
        f'display: inline-flex; align-items: center; justify-content: center; flex: none">{ic("box", 18)}</span>'
        f'<div style="flex: 1; display: grid; gap: 4px"><b style="font-size: var(--text-title); font-weight: 600">Docker läuft nicht</b>'
        f'<span style="font-size: 13px; {MUTED}">Auf MacBook-Pro16 ist Docker Desktop installiert, aber nicht gestartet. Hollr startet es nicht selbst – '
        f'starte Docker Desktop und prüfe dann neu. Was Docker belegt, liegt solange in der VM-Platte '
        f'<span style="{MONO}; font-size: 12px">~/Library/Containers/com.docker.docker/…/Docker.raw</span> (zuletzt 3,3 GB).</span>'
        f'<span style="{MONO}; font-size: 11.5px; {DIM}; margin-top: 4px">Cannot connect to the Docker daemon at unix:///Users/martin/.docker/run/docker.sock. Is the docker daemon running?</span></div>'
        f'{btn("Neu prüfen", "secondary", "refresh")}</div>', "padding: 18px 18px 16px; margin-top: 16px")
    return column(header('Docker auf MacBook-Pro16', btn("Neu prüfen", "ghost", "refresh"))
                  + disk(**mac, parts=parts) + tabs("docker", tab_items(docker="—", caches="3,4 GB", wt="12,4 GB", procs="538")) + off)


def stack_dialog():
    apps = ["backoffice", "worker", "app", "shop", "public-api", "portal-api", "tackline-api", "render", "mailpit", "minio", "… 8 weitere"]
    lst = "".join(f'<span style="{MONO}; font-size: 11.5px; padding: 2px 7px; border-radius: 6px; background: var(--color-wash)">{a}</span>' for a in apps)
    inner = (f'<div style="display: flex; align-items: center; gap: 10px"><span style="width: 32px; height: 32px; border-radius: var(--radius-md); '
             f'background: {wash("--color-danger", 14)}; color: var(--color-danger); display: inline-flex; align-items: center; justify-content: center">{ic("trash", 16)}</span>'
             f'<div style="display: grid"><b style="font-size: var(--text-title); font-weight: 600">Stack tendr-pr-2624 abbauen?</b>'
             f'<span style="font-size: 12.5px; {MUTED}">Testserver von PR #2624 · <span style="color: var(--color-success)">gemergt vor 3 Wochen</span></span></div></div>'
             f'<p style="margin: 14px 0 10px; font-size: 13px; {MUTED}">lul-workr räumt den ganzen Stack ab: alle 18 Apps, die Datenbank, Redis, '
             f'Postfach und Dateispeicher – mit seinem eigenen Abbau aus <span style="{MONO}; font-size: 12px">~/projects/tendr</span>. Die Testdaten sind danach weg; ein neuer Deploy baut alles frisch.</p>'
             f'<div style="display: flex; flex-wrap: wrap; gap: 5px; padding: 10px 12px; border-radius: var(--radius-row); background: var(--color-field)">{lst}</div>'
             f'<div style="display: flex; align-items: center; gap: 8px; margin: 14px 0 4px; font-size: 13px; {MUTED}">{ic("drive", 15)}'
             f'Wird frei: <b style="color: var(--color-ink); {MONO}; font-size: 12.5px">9,3 GB</b> Platte · <b style="color: var(--color-ink); {MONO}; font-size: 12.5px">5,1 GB</b> RAM</div>'
             f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 18px"><span style="font-size: 11.5px; {DIM}; {MONO}; white-space: nowrap">yarn workr:destroy --pr 2624 --yes</span>'
             f'<span style="flex: 1"></span>{btn("Abbrechen", "secondary")}'
             f'<span role="button" style="display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 14px; border-radius: var(--radius-md); background: var(--color-danger); color: white; font-size: var(--text-note); font-weight: 600; white-space: nowrap; flex: none">'
             f'{ic("trash", 15)}Stack abbauen</span></div>')
    return W.scrim(W.dialog(580, inner))


# ---------------------------------------------------------------- Caches (MacBook-Pro16)

MAC = dict(total=460.4, free=284.3, name="Macintosh HD")
MAC_PARTS = [(WT, "Worktrees", 12.4, 3.1), (DOCKER, "Docker", 3.3, 0.7), (CACHE, "Caches", 3.4, 2.4)]
CMX = 1.4

CACHES = [
    # name, gb, command or None, path, note, state – as `du` measured them on this Mac (2026-12-04)
    ("yarn", 1.36, "yarn cache clean --mirror", "~/.yarn/berry/cache", "lädt beim nächsten Install neu", None),
    ("Cargo-Registry", 1.0, None, "~/.cargo/registry", "cargo-cache ist nicht installiert – nur angezeigt", None),
    ("Homebrew", 0.74, "brew cleanup -s", "~/Library/Caches/Homebrew", "alte Downloads und Versionen", None),
    ("bun", 0.27, "bun pm cache rm", "~/.bun/install/cache", "lädt beim nächsten Install neu", "running"),
    ("npm", 0.057, "npm cache clean --force", "~/.npm/_cacache", "lädt beim nächsten Install neu", None),
    ("pip", 0.0054, "pip3 cache purge", "~/Library/Caches/pip", "lädt beim nächsten Install neu", None),
]


def cache_row(i, c, hover=False, failed=False):
    name, gb, cmd, path, note, state = c
    pills = W.spill("nur anzeigen", "--color-ink-dim") if not cmd else ""
    cmdspan = f'<span style="{MONO}; color: var(--color-ink-muted)">{cmd}</span>' if cmd else ""
    meta = dotsep(f'<span style="{MONO}">{path}</span>', note, cmdspan)
    acts = (btn("Leeren …", "secondary", "trash", True) if (hover and cmd) else MORE if cmd else "")
    return row(i, gb, CMX, name, pills, meta, "wird geleert …" if state == "running" else "", acts, var=CACHE, mono=False,
               state="failed" if failed else state,
               error="brew cleanup: Error: Permission denied @ apply2files – /usr/local/lib/node_modules/…" if failed else "",
               bg="background: var(--color-field);" if hover else "")


def caches_head(acts=None):
    sub = ('6 Caches · <b style="color: var(--color-ink); font-weight: 600">3,4 GB</b> · '
           'geleert wird nur mit dem eigenen Befehl des Werkzeugs – was fehlt, lädt es beim nächsten Mal neu')
    return header(sub, acts if acts is not None else btn("Neu prüfen", "ghost", "refresh"))


def main_caches(hover=1):
    rows = [cache_row(i, c, hover=(i == hover)) for i, c in enumerate(CACHES)]
    return column(caches_head() + disk(**MAC, parts=MAC_PARTS) + tabs("caches", tab_items(docker="3,3 GB", caches="3,4 GB", wt="12,4 GB", procs="538"))
                  + chips([("alle", "Alle", 6, None, None), ("tidy", "Leerbar", 5, "check-circle", "--color-success")], "alle")
                  + section("Caches", '<span style="color: var(--color-success)">2,4 GB leerbar</span>', 18) + SG.group(rows))


def cache_dialog():
    inner = (f'<div style="display: flex; align-items: center; gap: 10px"><span style="width: 32px; height: 32px; border-radius: var(--radius-md); '
             f'background: {wash(CACHE, 16)}; color: var({CACHE}); display: inline-flex; align-items: center; justify-content: center">{ic("folder", 16)}</span>'
             f'<div style="display: grid"><b style="font-size: var(--text-title); font-weight: 600">Homebrew-Cache leeren?</b>'
             f'<span style="{MONO}; font-size: 12px; {MUTED}">~/Library/Caches/Homebrew · 737 MB</span></div></div>'
             f'<p style="margin: 14px 0 12px; font-size: 13px; {MUTED}">Hollr ruft Homebrews eigenes Aufräumen auf: alte Downloads und nicht mehr '
             f'verlinkte Versionen gehen, installierte Formeln und Apps bleiben. Was fehlt, lädt brew beim nächsten Update neu.</p>'
             f'<div style="padding: 10px 12px; border-radius: var(--radius-row); background: var(--color-field); {MONO}; font-size: 12.5px">$ brew cleanup -s</div>'
             f'<div style="display: flex; align-items: center; gap: 8px; margin: 14px 0 0; font-size: 13px; {MUTED}">{ic("drive", 15)}'
             f'Wird frei: bis <b style="color: var(--color-ink); {MONO}; font-size: 12.5px">737 MB</b><span style="{DIM}">· läuft im Hintergrund, die Zeile zeigt den Stand</span></div>'
             f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 20px"><span style="flex: 1"></span>{btn("Abbrechen", "secondary")}{btn("Leeren", "primary", "trash")}</div>')
    return W.scrim(W.dialog(540, inner))


# ---------------------------------------------------------------- frames

def side(scope):
    s = W.side(scope)
    return s.replace(">Worktrees<", ">Aufräumen<")


def crumbs(scope, tab):
    return (f'<span>{scope or "Alle Rechner"}</span>{ic("chevron-right", 13)}<span>Aufräumen</span>{ic("chevron-right", 13)}'
            f'<b style="color: var(--color-ink); font-weight: 600">{tab}</b>')


def desk(title, main, tab, theme="hollr-next", scope="workr", overlay=""):
    top = K.topbar(crumbs(scope, tab), btn("", "ghost", "bell") + btn("Neue Sitzung", "primary", "plus"))
    return (
        f'<main data-artboard="{title}" data-design-system="{theme}" style="position: relative; display: flex; box-sizing: border-box; width: 1280px; height: 820px; overflow: hidden; '
        'background: var(--color-surface); color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body)">\n'
        f'{side(scope)}\n<section style="flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: hidden">\n{top}\n'
        f'<div style="flex: 1; min-height: 0; overflow: hidden; position: relative">{main}</div>\n</section>\n{overlay}</main>\n')


if __name__ == "__main__":
    SG.write("next-cleanup.html", [
        desk("Aufräumen · Docker · workr · dunkel", main_docker(), "Docker"),
        desk("Aufräumen · Docker · Stack abbauen", column(docker_head() + disk(**WORKR, parts=WORKR_PARTS) + tabs("docker", tab_items()) + docker_chips() + docker_list(hover_stack=True)),
             "Docker", overlay=stack_dialog()),
        desk("Aufräumen · Docker · läuft und fehlgeschlagen", main_docker_jobs(), "Docker"),
        desk("Aufräumen · Docker · Aufräumbar · hell", main_docker_tidy(), "Docker", "hollr-next-light"),
        desk("Aufräumen · Docker läuft nicht", main_docker_off(), "Docker", scope="MacBook-Pro16"),
        desk("Aufräumen · Caches · MacBook-Pro16", main_caches(), "Caches", scope="MacBook-Pro16"),
        desk("Aufräumen · Caches · leeren bestätigen", main_caches(hover=2), "Caches", scope="MacBook-Pro16", overlay=cache_dialog()),
        desk("Aufräumen · Caches · hell", main_caches(hover=-1), "Caches", "hollr-next-light", scope="MacBook-Pro16"),
    ], "Aufräumen: Worktrees · Docker · Caches")
