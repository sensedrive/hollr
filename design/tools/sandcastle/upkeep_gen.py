#!/usr/bin/env python3
"""Generator for pages/sandcastle-versionen-2.html, -versionen-3.html and -versionen-iphone.html (Recto project hollr-design):
the Versionen view as a guided „Einrichten & Aktualisieren“ process – per cell its next step, the plan sheet, the
migrate preview, a running and a failed plan, light. Real data: Martin's 10 projects × 3 machines (2026-12-04)."""
import sys

sys.path.insert(0, "/tmp/hollr-recto")
import sc_gen as g  # noqa: E402
import versions_gen as v  # noqa: E402

PROJ = g.PROJ
LATEST = "1.1.6"
v.LATEST = LATEST
LINK = "M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"
PULL = "M12 3v12M7 10l5 5 5-5M5 21h14"
BOX = "M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8"
PR = "M6 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM6 9v12M18 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM18 15V8a2 2 0 0 0-2-2h-4M14 3l-2 3 2 3"
WARN = "M12 3 2 21h20zM12 10v5M12 18h.01"

LINE = "10 Projekte · 1 auf dem Bundle, 9 noch abgezweigt · nichts startet ohne deinen Klick"
PARTS = ["2 Rechner aktualisieren", "9 umstellen (9 PRs)", "11 einrichten", "1 Image bauen"]
PROJECTS = ["bpg", "gourmetta-bestellsystem", "haccp", "ilims", "lndwhalle", "lul-workr-init", "newenerday-admin", "oneassist", "sportpark", "tendr"]
FORKED = [p for p in PROJECTS if p != "ilims"]
PR_NO = {p: 57 + i * 3 for i, p in enumerate(FORKED)}
ON_WORKR = [p for p in PROJECTS if p not in ("lul-workr-init", "newenerday-admin")]

S = "font-size: var(--text-caption); line-height: var(--leading-caption)"
v.PILL["pr"] = (PR, "background: color-mix(in srgb, var(--color-brand) 12%, transparent); color: var(--color-brand)")
v.PILL["warn"] = (WARN, "background: color-mix(in srgb, var(--color-warning) 14%, transparent); color: var(--color-warning)")
v.PILL["fail"] = (g.X, "background: color-mix(in srgb, var(--color-danger) 14%, transparent); color: var(--color-danger)")
pill = v.pill


def small(variant, label, icon=None):
    return g.btn(variant, label, icon).replace("display: inline-flex", "flex: none; display: inline-flex", 1)


def dim(t, mono=False):
    font = "font: 11px/1.4 var(--font-mono)" if mono else S
    return f'<span style="overflow: hidden; color: var(--color-ink-dim); {font}; white-space: nowrap; text-overflow: ellipsis">{t}</span>'


def check(on=True, mixed=False):
    inner = g.ic(g.CHECK if not mixed else v.MINUS, 11, 3) if (on or mixed) else ""
    look = "background: var(--color-brand); color: var(--color-on-brand, #fff); border: 0" if (on or mixed) else "border: 1.5px solid var(--color-border-strong, var(--color-border)); background: var(--color-field)"
    return (f'<span role="checkbox" aria-checked="{"mixed" if mixed else str(on).lower()}" style="display: grid; place-items: center; box-sizing: border-box; width: 16px; height: 16px; flex: none; '
            f'border-radius: 4px; {look}">{inner}</span>')


# ---------------------------------------------------------------- overview cells

ROW_H = 44
HEAD_H = 62


def cell(main, right="", sub=""):
    """One project × machine: its state (pill) and, when there is one, its next step (button), a dim second line."""
    line2 = f'<span style="display: flex; min-width: 0">{sub}</span>' if sub else ""
    return (f'<div style="display: flex; flex-direction: column; justify-content: center; gap: 3px; width: 100%; min-width: 0">'
            f'<span style="display: flex; align-items: center; gap: 8px; min-width: 0"><span style="display: flex; min-width: 0; overflow: hidden">{main}</span>'
            f'<span style="flex: 1"></span>{right}</span>{line2}</div>')


def lane(name, state, installed, cells, foot=None):
    lab, col = v.LANE_STATE[state]
    rows = "\n".join(
        f'<li style="display: flex; align-items: center; box-sizing: border-box; height: {ROW_H}px; padding: 0 10px; border-top: 1px solid var(--color-border)">{c}</li>'
        for c in cells)
    return f'''<section class="vm-lane" aria-label="Rechner {name}" style="position: relative; display: flex; flex-direction: column; box-sizing: border-box; flex: 1; min-width: 0; border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-sidebar)">
        <header style="display: flex; flex-direction: column; justify-content: center; gap: 4px; box-sizing: border-box; height: {HEAD_H}px; padding: 0 10px 0 12px">
          <span style="display: flex; align-items: center; gap: 7px; min-width: 0">{v.dot(col)}<b style="overflow: hidden; font-size: var(--text-subheading); white-space: nowrap; text-overflow: ellipsis">{name}</b><span style="margin-left: auto; color: {col}; font-size: var(--text-caption); white-space: nowrap">{lab}</span></span>
          {v.version_line(installed, state)}
        </header>
        <ul style="display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none">
          {rows}
        </ul>
        {foot if foot is not None else v.footer(state)}
      </section>'''


def project_col(rows):
    lis = "\n".join(
        f'''<li style="display: flex; align-items: center; gap: 8px; box-sizing: border-box; height: {ROW_H}px; padding: 0 4px; border-top: 1px solid var(--color-border)">
            <span style="display: flex; flex-direction: column; gap: 1px; flex: 1; min-width: 0"><b style="overflow: hidden; font-size: var(--text-body); font-weight: 600; white-space: nowrap; text-overflow: ellipsis">{n}</b>{dim(hint)}</span>{act}
          </li>''' for n, hint, act in rows)
    return f'''<section class="vm-projects" aria-label="Projekte" style="position: relative; display: flex; flex-direction: column; box-sizing: border-box; width: 200px; flex: none">
        <header style="display: flex; flex-direction: column; justify-content: center; gap: 2px; box-sizing: border-box; height: {HEAD_H}px; padding: 0 4px">
          <span style="display: flex; align-items: baseline; gap: 6px"><b style="font-size: var(--text-subheading)">Projekte</b><span style="color: var(--color-ink-dim); font-size: var(--text-caption)">{len(rows)}</span></span>
          <span style="color: var(--color-ink-dim); font-size: var(--text-caption)">Umstellen = ein PR für alle Rechner</span>
        </header>
        <ul style="display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none">
          {lis}
        </ul>
        <div style="display: flex; flex-direction: column; margin-top: auto; padding-top: 6px; border-top: 1px solid var(--color-border)"><button aria-expanded="false" style="display: flex; align-items: center; gap: 6px; padding: 6px 4px; border: 0; background: none; color: var(--color-ink-muted); font-family: var(--font-body); font-size: var(--text-body-sm); text-align: left">{g.ic(g.CHEVR, 12)}<span>Zustände erklärt</span></button></div>
      </section>'''


def plan_strip(parts, button="Plan ansehen", tone="brand", lead=None):
    chips = "".join(
        f'<span style="display: inline-flex; align-items: center; gap: 6px; white-space: nowrap"><span style="display: grid; place-items: center; width: 18px; height: 18px; border-radius: var(--radius-pill); background: var(--color-wash); color: var(--color-ink-muted); font: 600 11px var(--font-mono)">{i + 1}</span>{p}</span>'
        for i, p in enumerate(parts))
    lead = lead or f"{len(parts)} Schritte bis alles aktuell"
    col = "var(--color-brand)" if tone == "brand" else f"var(--color-{tone})"
    btn = small("primary", button, g.ARROW_R) if button else ""
    return f'''<div class="vm-plan" role="region" aria-label="Plan" style="display: flex; align-items: center; gap: 14px; box-sizing: border-box; margin: 10px 14px 0; padding: 9px 10px 9px 14px; border: 1px solid color-mix(in srgb, {col} 35%, var(--color-border)); border-radius: var(--radius-lg); background: color-mix(in srgb, {col} 7%, var(--color-sidebar))">
        <b style="flex: none; color: {col}; font-size: var(--text-body-sm)">{lead}</b>
        <span style="display: flex; flex-wrap: wrap; gap: 6px 16px; min-width: 0; color: var(--color-ink-muted); font-size: var(--text-body-sm)">{chips}</span>
        <span style="flex: 1"></span>
        {btn}
      </div>'''


def head(line, right=""):
    return f'''<header class="vm-head" style="display: flex; align-items: center; gap: 10px; box-sizing: border-box; padding: 14px 14px 0">
        <span style="display: flex; flex-direction: column; gap: 1px; min-width: 0">
          <span style="display: flex; align-items: baseline; gap: 8px"><b style="font-size: var(--text-subheading)">lul-workr-Versionen</b><span style="color: var(--color-ink-dim); font-size: var(--text-caption)">neueste {LATEST}</span></span>
          <span style="color: var(--color-ink-dim); font-size: var(--text-caption)">{line}</span>
        </span>
        <span style="flex: 1"></span>{right}
      </header>'''


def desktop(title, body, overlay="", light=False):
    ds = ' data-design-system="hollr-light"' if light else ""
    return f'''<main data-artboard="{title}"{ds} style="position: relative; display: flex; box-sizing: border-box; width: 1280px; height: 820px; overflow: hidden; background: var(--color-surface); color: var(--color-ink)">
{v.desktop_shell()}
      {body}
    </div>
  </section>
{overlay}
</main>'''


def grid(rows, lanes):
    return f'''<div class="vm-grid" style="display: flex; gap: 10px; flex: 1; min-height: 0; padding: 10px 14px 14px">
      {project_col(rows)}
      {lanes}
      </div>'''


# ---- the states of a cell

def c_ok(r="^1.1"):
    return cell(pill("ok", r))


def c_forked(sub=True):
    return cell(pill("forked", "abgezweigt"), "", dim("Umstellen über MacBook-Pro16") if sub else "")


def c_migrate():
    return cell(pill("forked", "abgezweigt"), small("secondary", "Umstellen", g.ARROW_R), dim("ein PR für alle Rechner"))


def c_absent(p, machine_dir="~/projects"):
    return cell(pill("absent", "nicht ausgecheckt"), small("secondary", "Einrichten", v.DOWNLOAD), dim(f"→ {machine_dir}/{p}", mono=True))


def c_wait(p):
    return cell(pill("pr", f"wartet auf PR #{PR_NO[p]}"))


def c_pull(p):
    return cell(pill("forked", "abgezweigt"), small("secondary", "Pull", PULL), dim(f"PR #{PR_NO[p]} gemergt · git pull --ff-only"))


def c_running(text, sub=""):
    return cell(pill("running", text), "", dim(sub, mono=True) if sub else "")


def c_fail(text, sub):
    return cell(pill("fail", text), small("ghost", "Log", g.LOG), dim(sub, mono=True))


def c_image():
    return cell(pill("warn", "Image fehlt"), small("secondary", "Image bauen", BOX), dim("^1.1 · Basis 1.1.6-node24 fehlt"))


def c_update(r="^1.1"):
    return cell(pill("update", f"{r} · neu {LATEST}"), "", dim("kommt mit dem Rechner-Update"))


def rows_overview(state="start"):
    out = []
    for p in PROJECTS:
        if p == "ilims":
            out.append((p, "Bundle · ^1.1", ""))
        elif state == "start":
            out.append((p, "abgezweigt · noch kein PR", ""))
        elif state == "merged" and p in ("bpg", "haccp"):
            out.append((p, f"PR #{PR_NO[p]} gemergt", ""))
        else:
            out.append((p, f"PR #{PR_NO[p]} offen · lul-workr/migrate-bundle", ""))
    return out


def overview(light=False):
    m16 = [c_image() if p == "ilims" else c_migrate() for p in PROJECTS]
    m14 = [c_forked() if p == "tendr" else c_absent(p) for p in PROJECTS]
    wk = [c_update() if p == "ilims" else (c_forked() if p in ON_WORKR else c_absent(p, "~/PhpstormProjects")) for p in PROJECTS]
    lanes = "\n".join([lane("MacBook-Pro16", "current", LATEST, m16), lane("MacBook-Pro14", "update", "1.1.5", m14), lane("workr", "update", "1.1.5", wk)])
    body = (head(LINE)
            + plan_strip(PARTS)
            + grid(rows_overview(), lanes))
    return desktop("Versionen · Einrichten & Aktualisieren", body)


def after_prs(light=False):
    """PRs open (bpg and haccp merged): the other machines wait on the PR or pull."""
    def forked_cell(p):
        return c_pull(p) if p in ("bpg", "haccp") else c_wait(p)
    m16 = [c_ok() if p == "ilims" else forked_cell(p) for p in PROJECTS]
    m14 = [c_ok() if p == "ilims" else forked_cell(p) for p in PROJECTS]
    m14[0] = c_running("zieht …", "Updating 3f2a91c..8be0d47")
    wk = [c_ok() if p == "ilims" else (forked_cell(p) if p in ON_WORKR else cell(pill("pr", f"wartet auf PR #{PR_NO[p]}"))) for p in PROJECTS]
    lanes = "\n".join([lane("MacBook-Pro16", "current", LATEST, m16), lane("MacBook-Pro14", "current", LATEST, m14), lane("workr", "current", LATEST, wk)])
    body = (head("10 Projekte · 1 auf dem Bundle, 9 noch abgezweigt · 9 PRs offen")
            + plan_strip(["7 PRs warten auf Merge", "2 gemergt: 6× Pull"], button="Plan ansehen", lead="2 Schritte bis alles aktuell")
            + grid(rows_overview("merged"), lanes))
    return desktop("Versionen · PRs offen · Hell" if light else "Versionen · PRs offen", body, light=light)


# ---------------------------------------------------------------- plan sheet

def step_row(text, sub="", state="todo", on=True, action="", log=None):
    lead = {
        "todo": check(on),
        "wait": f'<span style="display: grid; place-items: center; width: 16px; height: 16px; flex: none; color: var(--color-ink-dim)">{g.ic(g.CLOCK, 13)}</span>',
        "run": f'<span style="display: grid; place-items: center; width: 16px; height: 16px; flex: none; color: var(--color-status-working)">{g.ic(g.REFRESH, 13, 2.4)}</span>',
        "done": f'<span style="display: grid; place-items: center; width: 16px; height: 16px; flex: none; color: var(--color-success)">{g.ic(g.CHECK, 14, 2.6)}</span>',
        "fail": f'<span style="display: grid; place-items: center; width: 16px; height: 16px; flex: none; color: var(--color-danger)">{g.ic(g.X, 14, 2.6)}</span>',
        "off": check(False),
    }[state]
    subcol = {"run": "var(--color-status-working)", "fail": "var(--color-danger)"}.get(state, "var(--color-ink-dim)")
    mono = "font: 11px/1.4 var(--font-mono)" if state in ("run", "fail") else S
    sub_html = f'<span style="overflow: hidden; color: {subcol}; {mono}; white-space: nowrap; text-overflow: ellipsis">{sub}</span>' if sub else ""
    logbox = ""
    if log:
        lines = "".join(f'<span style="display: block; white-space: pre-wrap; overflow-wrap: anywhere">{l}</span>' for l in log)
        logbox = (f'<div style="margin: 6px 0 2px 26px; padding: 8px 10px; border-radius: var(--radius-md); background: var(--color-field); color: var(--color-ink-muted); font: 11px/1.5 var(--font-mono)">{lines}</div>'
                  f'<div style="display: flex; gap: 6px; margin: 4px 0 2px 26px">{small("secondary", "Erneut versuchen", g.REFRESH)}{small("ghost", "Ganzes Log", g.LOG)}</div>')
    op = "; opacity: 0.55" if state == "off" else ""
    bg = "; background: color-mix(in srgb, var(--color-danger) 6%, transparent); border-radius: var(--radius-md)" if state == "fail" else ""
    return f'''<li style="display: flex; flex-direction: column; padding: 5px 8px{bg}{op}">
            <span style="display: flex; align-items: center; gap: 10px; min-height: 24px">{lead}<span style="display: flex; flex-direction: column; flex: 1; min-width: 0"><span style="overflow: hidden; font-size: var(--text-body-sm); white-space: nowrap; text-overflow: ellipsis">{text}</span>{sub_html}</span>{action}</span>{logbox}
          </li>'''


def group(title, sub, rows, state="todo", count=None):
    lead = check(True) if state == "todo" else ""
    return f'''<section style="display: flex; flex-direction: column; gap: 1px">
          <header style="display: flex; align-items: center; gap: 10px; padding: 10px 8px 4px">{lead}<span style="display: flex; flex-direction: column; min-width: 0"><span style="display: flex; align-items: baseline; gap: 6px"><b style="font-size: var(--text-body-sm)">{title}</b><span style="color: var(--color-ink-dim); font-size: var(--text-caption)">{count if count is not None else len(rows)}</span></span>{dim(sub) if sub else ""}</span></header>
          <ul style="display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none">{"".join(rows)}</ul>
        </section>'''


def sheet(title, sub, groups_html, foot, top="", width=480):
    return f'''<div aria-hidden="true" style="position: absolute; inset: 0; background: rgb(0 0 0 / 38%)"></div>
<aside role="dialog" aria-label="{title}" style="position: absolute; top: 0; right: 0; bottom: 0; display: flex; flex-direction: column; box-sizing: border-box; width: {width}px; border-left: 1px solid var(--color-border); background: var(--color-sidebar); box-shadow: -18px 0 40px rgb(0 0 0 / 35%)">
  <header style="display: flex; align-items: flex-start; gap: 10px; padding: 16px 16px 10px">
    <span style="display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0"><b style="font-size: var(--text-subheading)">{title}</b><span style="color: var(--color-ink-dim); {S}">{sub}</span></span>
    <button aria-label="Schließen" style="display: grid; place-items: center; width: 26px; height: 26px; padding: 0; border: 0; border-radius: var(--radius-md); background: none; color: var(--color-ink-muted)">{g.ic(g.X, 15)}</button>
  </header>
  {top}
  <div style="display: flex; flex-direction: column; gap: 4px; flex: 1; min-height: 0; overflow: hidden; padding: 0 8px 8px; border-top: 1px solid var(--color-border)">
    {groups_html}
  </div>
  <footer style="display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-top: 1px solid var(--color-border)">{foot}</footer>
</aside>'''


def plan_groups(mode="todo"):
    """mode: todo (to choose), run (running), fail (one failed, the rest goes on)."""
    def st(i, total_done, running):
        if mode == "todo":
            return "todo"
        return "done" if i < total_done else ("run" if i < total_done + running else "wait")

    upd_state = ["done", "run"] if mode == "run" else (["done", "done"] if mode == "fail" else ["todo", "todo"])
    upd = [
        step_row("MacBook-Pro14 · 1.1.5 → 1.1.6", "lul-workr 1.1.6 installiert · skills link --fix · doctor ✓" if upd_state[0] == "done" else "install · skills link --fix · doctor", upd_state[0]),
        step_row("workr · 1.1.5 → 1.1.6", "Lade lul-workr-1.1.6.tar.gz …" if upd_state[1] == "run" else ("lul-workr 1.1.6 installiert · skills link --fix · doctor ✓" if upd_state[1] == "done" else "install · skills link --fix · doctor"), upd_state[1]),
    ]
    mig = []
    for i, p in enumerate(FORKED):
        pv = small("ghost", "Vorschau", None)
        if mode == "todo":
            mig.append(step_row(p, "auf MacBook-Pro16 · Branch lul-workr/migrate-bundle → PR", "todo", action=pv))
        elif mode == "run":
            s = st(i, 4, 2)
            sub = {"done": f"PR #{PR_NO[p]} offen", "run": "yarn install --mode=update-lockfile …" if i == 4 else "git push -u origin lul-workr/migrate-bundle", "wait": "wartet (2 gleichzeitig je Rechner)"}[s]
            mig.append(step_row(p, sub, s))
        else:
            if p == "oneassist":
                mig.append(step_row(p, "Exit 128 · Push abgelehnt", "fail", log=[
                    "$ git push -u origin lul-workr/migrate-bundle",
                    "remote: Permission to leicht-luftig/oneassist.git denied to martin-lul.",
                    "fatal: unable to access 'https://github.com/leicht-luftig/oneassist.git/': The requested URL returned error: 403",
                ]))
            else:
                mig.append(step_row(p, f"PR #{PR_NO[p]} offen", "done"))
    absent14 = [p for p in PROJECTS if p != "tendr"]
    ein = []
    for i, p in enumerate(absent14):
        if mode == "todo":
            ein.append(step_row(f"{p} → MacBook-Pro14", f"git clone → ~/projects/{p} · dann project check", "todo" if p != "lul-workr-init" else "off"))
        elif mode == "run":
            s = st(i, 3, 2)
            ein.append(step_row(f"{p} → MacBook-Pro14", {"done": f"~/projects/{p} · project check ✓", "run": "Receiving objects:  64% (5120/8000)", "wait": "wartet"}[s], s))
        else:
            ein.append(step_row(f"{p} → MacBook-Pro14", f"~/projects/{p} · project check ✓" if i < 7 else "Resolving deltas:  91% (4410/4846)", "done" if i < 7 else "run"))
    for p in ("lul-workr-init", "newenerday-admin"):
        ein.append(step_row(f"{p} → workr", f"git clone → ~/PhpstormProjects/{p}", "todo" if mode == "todo" else ("done" if mode == "fail" else "wait")))
    img = [step_row("ilims auf MacBook-Pro16", "lul-workr image build · Basis 1.1.6-node24 + Projekt-Image", "todo" if mode == "todo" else ("run" if mode == "fail" else "wait"))]
    if mode == "fail":
        img = [step_row("ilims auf MacBook-Pro16", "#12 [3/9] RUN apt-get install -y python3 …", "run")]
    return (group("Rechner aktualisieren", "zuerst – die anderen Schritte eines Rechners warten darauf", upd, mode)
            + group("Projekte umstellen", "einmal je Projekt · ein PR, nie direkt auf main", mig, mode)
            + group("Einrichten", "klonen in den Projektordner des Rechners", ein, mode)
            + group("Images bauen", "nach dem Update", img, mode))


def plan_sheet():
    foot = (f'<span style="flex: 1; color: var(--color-ink-dim); {S}">22 von 23 Schritten gewählt · kein Ordner wird gelöscht</span>'
            + small("ghost", "Abbrechen") + small("primary", "22 Schritte ausführen", g.PLAY))
    return sheet("Plan: alles auf 1.1.6 und aufs Bundle", "Schritte gleicher Rechner laufen nacheinander (höchstens 2 gleichzeitig), verschiedene Rechner parallel.", plan_groups("todo"), foot)


def progress_top(done, total, failed=0, running=0):
    pct = int(done / total * 100)
    fail = f' · <span style="color: var(--color-danger)">{failed} fehlgeschlagen</span>' if failed else ""
    return f'''<div style="display: flex; flex-direction: column; gap: 6px; padding: 0 16px 12px">
    <span style="display: flex; align-items: baseline; gap: 8px; {S}"><b style="color: var(--color-ink)">{done} von {total} fertig</b><span style="color: var(--color-ink-dim)">{running} laufen{fail}</span></span>
    <span role="progressbar" aria-valuenow="{pct}" style="position: relative; display: block; height: 4px; overflow: hidden; border-radius: 2px; background: var(--color-wash)"><span style="position: absolute; left: 0; top: 0; display: block; width: {pct}%; height: 4px; border-radius: 2px; background: var(--color-status-working)"></span></span>
  </div>'''


def plan_running():
    foot = (f'<span style="flex: 1; color: var(--color-ink-dim); {S}">Läuft auf den Rechnern weiter, auch wenn du die Ansicht schließt.</span>' + small("secondary", "Schließen"))
    return sheet("Plan läuft", "Gestartet 14:12 · 22 Schritte", plan_groups("run"), foot, top=progress_top(5, 22, running=4))


def plan_failed():
    foot = (f'<span style="flex: 1; color: var(--color-ink-dim); {S}">Die anderen Schritte laufen weiter.</span>' + small("secondary", "Schließen"))
    return sheet("Plan läuft · 1 Fehler", "Gestartet 14:12 · 22 Schritte", plan_groups("fail"), foot, top=progress_top(19, 22, failed=1, running=2))


def with_overview(title, overlay, light=False):
    m16 = [c_image() if p == "ilims" else c_migrate() for p in PROJECTS]
    m14 = [c_forked() if p == "tendr" else c_absent(p) for p in PROJECTS]
    wk = [c_update() if p == "ilims" else (c_forked() if p in ON_WORKR else c_absent(p, "~/PhpstormProjects")) for p in PROJECTS]
    lanes = "\n".join([lane("MacBook-Pro16", "current", LATEST, m16), lane("MacBook-Pro14", "update", "1.1.5", m14), lane("workr", "update", "1.1.5", wk)])
    body = (head(LINE)
            + plan_strip(PARTS)
            + grid(rows_overview(), lanes))
    return desktop(title, body, overlay, light=light)


def running_overview(title, overlay, failed=False):
    m16 = [c_running("baut Image …", "#12 [3/9] RUN apt-get …") if p == "ilims" else (c_fail("Umstellen fehlgeschlagen", "Exit 128 · Push abgelehnt (403)") if failed and p == "oneassist" else c_wait(p)) for p in PROJECTS]
    m14 = [c_ok() if p == "ilims" else c_wait(p) for p in PROJECTS]
    wk = [c_ok() if p == "ilims" else (c_wait(p) if p in ON_WORKR else c_running("klont …", "Receiving objects: 40%")) for p in PROJECTS]
    lanes = "\n".join([lane("MacBook-Pro16", "current", LATEST, m16), lane("MacBook-Pro14", "current", LATEST, m14), lane("workr", "current", LATEST, wk)])
    body = (head(LINE)
            + plan_strip(["19 von 22 fertig", "1 fehlgeschlagen"] if failed else ["5 von 22 fertig", "4 laufen"], button="Plan zeigen", lead="Plan läuft", tone="danger" if failed else "status-working")
            + grid(rows_overview("merged" if False else "open"), lanes))
    return desktop(title, body, overlay)


# ---------------------------------------------------------------- migrate preview

def diff_line(kind, text, n=""):
    look = {
        "+": "background: color-mix(in srgb, var(--color-success) 13%, transparent); color: var(--color-ink)",
        "-": "background: color-mix(in srgb, var(--color-danger) 13%, transparent); color: var(--color-ink)",
        " ": "color: var(--color-ink-muted)",
        "@": "color: var(--color-brand); background: var(--color-wash)",
    }[kind]
    t = text.replace("&", "&amp;").replace("<", "&lt;")
    mark = "" if kind == "@" else kind
    return f'<span style="display: flex; gap: 10px; padding: 0 10px; white-space: pre; {look}"><span style="width: 26px; flex: none; color: var(--color-ink-dim); text-align: right">{n}</span><span style="width: 8px; flex: none">{mark}</span>{t}</span>'


FILES = [
    ("~", ".lul-workr.json", "+234 −49", True),
    ("~", "package.json", "+2 −3", False),
    ("~", ".sandcastle/Dockerfile", "+9 −31", False),
    ("+", ".sandcastle/prompts/implement.md", "neu", False),
    ("+", ".sandcastle/prompts/plan.md", "neu", False),
    ("+", ".sandcastle/prompts/merge.md", "neu", False),
    ("−", ".sandcastle/main.mts", "entfällt", False),
    ("−", ".sandcastle/queue.mts", "entfällt", False),
    ("−", ".sandcastle/flowlog.mts", "entfällt", False),
    ("−", "4 alte Prompts, scripts/review-context.sh", "entfallen", False),
]


def preview_modal():
    col = {"~": "var(--color-warning)", "+": "var(--color-success)", "−": "var(--color-danger)"}
    files = "".join(
        f'<li style="display: flex; align-items: center; gap: 8px; padding: 5px 10px; border-radius: var(--radius-md){"; background: var(--color-field)" if sel else ""}">'
        f'<span style="width: 10px; flex: none; color: {col[k]}; font: 600 12px var(--font-mono)">{k}</span>'
        f'<span style="flex: 1; min-width: 0; overflow: hidden; font: 12px var(--font-mono); white-space: nowrap; text-overflow: ellipsis">{f}</span>{dim(n)}</li>'
        for k, f, n, sel in FILES)
    diff = "".join([
        diff_line("@", "@@ -1,4 +1,6 @@  (Einrückung Tabs → 2 Leerzeichen ausgeblendet)"),
        diff_line(" ", "{", 1),
        diff_line("+", '  "configVersion": 1,', 2),
        diff_line(" ", '  "project": "tendr",', 3),
        diff_line("+", '  "lulWorkr": "^1.1",', 4),
        diff_line(" ", '  "repo": {', 5),
        diff_line("@", "@@ -612,22 +614,41 @@ \"engine\""),
        diff_line(" ", '    "sandcastle": {', 614),
        diff_line("-", '      "run": "yarn sandcastle",', ""),
        diff_line("+", '      "run": "lul-workr sandcastle run",', 615),
        diff_line("+", '      "maxIterations": 60,', 616),
        diff_line("+", '      "idleTimeoutSeconds": 3600,', 617),
        diff_line("+", '      "planLimit": 500,', 618),
        diff_line("-", '      "image": "sandcastle:tendr",', ""),
        diff_line("+", '      "image": {', 619),
        diff_line("+", '        "name": "sandcastle:tendr",', 620),
        diff_line("+", '        "node": 26,', 621),
        diff_line("+", '        "extras": ["python3", "python3-pip", "poppler-utils", …]', 622),
        diff_line("+", "      },", 623),
        diff_line("+", '      "resources": { "memoryGibPerSandbox": 6, "hostCpuShare": 0.75 },', 624),
        diff_line("+", '      "sandbox": { "dockerSocket": true, "disabledMcpServers": [3] },', 625),
        diff_line(" ", '      "agents": {', 626),
    ])
    manual = "".join(f'<li style="display: flex; gap: 6px"><span style="color: var(--color-warning)">!</span><span>{t}</span></li>' for t in [
        ".sandcastle/Dockerfile: 4 Anweisungen übernommen – deckt das Basis-Image sie schon ab?",
        "Prompts implement, plan, merge: Abschnitte als Projekt-Ergänzung übernommen",
        "checks: nicht abgeleitet – Prüfbefehle stehen in prompts/implement.md",
        "Lockfile: wird im Branch aktualisiert (yarn install --mode=update-lockfile)",
    ])
    mapped = "maxIterations 60 · idleTimeoutSeconds 3600 · Cache ~/.yarn/berry/cache · image.node 26 · planLimit 500 · @ai-hero/sandcastle entfernt · scripts.sandcastle → lul-workr sandcastle run"
    return f'''<div aria-hidden="true" style="position: absolute; inset: 0; background: rgb(0 0 0 / 45%)"></div>
<div role="dialog" aria-label="tendr umstellen – Vorschau" style="position: absolute; left: 110px; top: 44px; display: flex; flex-direction: column; box-sizing: border-box; width: 1060px; height: 732px; overflow: hidden; border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-sidebar); box-shadow: 0 24px 60px rgb(0 0 0 / 45%)">
  <header style="display: flex; align-items: flex-start; gap: 10px; padding: 16px 18px 12px; border-bottom: 1px solid var(--color-border)">
    <span style="display: flex; flex-direction: column; gap: 3px; flex: 1; min-width: 0">
      <b style="font-size: var(--text-subheading)">tendr aufs Bundle umstellen · Vorschau</b>
      <span style="color: var(--color-ink-dim); {S}">{g.esc("lul-workr project migrate")} auf MacBook-Pro16 (1.1.6) · Stand main @ 3f2a91c · noch nichts geschrieben</span>
    </span>
    <button aria-label="Schließen" style="display: grid; place-items: center; width: 26px; height: 26px; padding: 0; border: 0; border-radius: var(--radius-md); background: none; color: var(--color-ink-muted)">{g.ic(g.X, 15)}</button>
  </header>
  <div style="display: flex; flex: 1; min-height: 0">
    <aside style="display: flex; flex-direction: column; gap: 10px; box-sizing: border-box; width: 330px; flex: none; padding: 12px 8px; border-right: 1px solid var(--color-border)">
      <span style="padding: 0 10px; color: var(--color-ink-dim); {S}">10 Dateien · 3 geändert, 3 neu, 8 entfallen</span>
      <ul style="display: flex; flex-direction: column; gap: 1px; margin: 0; padding: 0; list-style: none">{files}</ul>
      <section style="display: flex; flex-direction: column; gap: 6px; margin-top: auto; padding: 10px 10px 0; border-top: 1px solid var(--color-border)">
        <b style="display: flex; align-items: center; gap: 6px; color: var(--color-warning); font-size: var(--text-body-sm)">{g.ic(WARN, 13)}Von Hand prüfen (im PR)</b>
        <ul style="display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 0; list-style: none; color: var(--color-ink-muted); {S}">{manual}</ul>
      </section>
    </aside>
    <section style="display: flex; flex-direction: column; flex: 1; min-width: 0">
      <div style="display: flex; align-items: center; gap: 8px; padding: 10px 14px; border-bottom: 1px solid var(--color-border)"><b style="font: 600 12px var(--font-mono)">.lul-workr.json</b>{dim("+234 −49 · Leerraum ignoriert")}</div>
      <pre style="display: flex; flex-direction: column; flex: 1; min-height: 0; margin: 0; padding: 6px 0; overflow: hidden; font: 12px/1.6 var(--font-mono)">{diff}</pre>
      <p style="margin: 0; padding: 8px 14px; border-top: 1px solid var(--color-border); color: var(--color-ink-dim); {S}"><b style="color: var(--color-ink-muted)">Abgebildet:</b> {mapped}</p>
    </section>
  </div>
  <footer style="display: flex; align-items: center; gap: 10px; padding: 12px 18px; border-top: 1px solid var(--color-border)">
    <span style="display: flex; flex-direction: column; gap: 1px; flex: 1; min-width: 0; {S}">
      <span style="color: var(--color-ink-muted)">Auf MacBook-Pro16: eigener Arbeitsordner, Branch <code style="font: 11px var(--font-mono)">lul-workr/migrate-bundle</code> von origin/main, Commit, Push, PR gegen main.</span>
      <span style="color: var(--color-ink-dim)">main bleibt unberührt · die anderen Rechner warten auf den PR und holen ihn nach dem Merge mit „Pull“.</span>
    </span>
    {small("ghost", "Abbrechen")}{small("primary", "Branch anlegen & PR öffnen", PR)}
  </footer>
</div>'''


# ---------------------------------------------------------------- iPhone

def phone_row(name, main, right="", sub=""):
    return f'''<li style="display: flex; align-items: center; gap: 8px; box-sizing: border-box; min-height: 44px; padding: 6px 14px; border-top: 1px solid var(--color-border)">
              <span style="display: flex; flex-direction: column; gap: 3px; flex: 1; min-width: 0"><span style="overflow: hidden; font-size: var(--text-body); white-space: nowrap; text-overflow: ellipsis">{name}</span><span style="display: flex; gap: 6px; min-width: 0">{main}</span>{sub}</span>{right}
            </li>'''


def phone_shell(title, body, overlay=""):
    status, nav, tabbar = v.iphone_parts()
    seg = g.inst("segmented", "style=ring", "--text", "first=Laufplan", "--text", "second=Tickets", "--text", "third=Versionen")
    seg = v.select_versionen(seg)
    return f'''<main data-artboard="{title}" style="position: relative; display: flex; flex-direction: column; box-sizing: border-box; width: 390px; height: 844px; overflow: hidden; background: var(--color-surface); color: var(--color-ink)">
  {status}
  {nav}
  <div class="sandcastle" style="display: flex; flex-direction: column; flex: 1; min-height: 0">
    <div style="display: flex; align-items: center; justify-content: flex-end; gap: 8px; padding: 2px 16px 8px; flex: none">{seg}</div>
    <div style="display: flex; flex-direction: column; gap: 10px; flex: 1; min-height: 0; overflow: hidden; padding: 6px 16px 16px; border-top: 1px solid var(--color-border)">
      {body}
    </div>
  </div>
  {tabbar}
  {overlay}
</main>'''


def phone_card(name, state, installed, rows, foot=True):
    lab, col = v.LANE_STATE[state]
    return f'''<section aria-label="Rechner {name}" style="display: flex; flex-direction: column; box-sizing: border-box; border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-sidebar)">
          <header style="display: flex; flex-direction: column; gap: 4px; padding: 11px 14px 10px">
            <span style="display: flex; align-items: center; gap: 7px">{v.dot(col)}<b style="font-size: var(--text-subheading)">{name}</b><span style="margin-left: auto; color: {col}; font-size: var(--text-caption)">{lab}</span></span>
            {v.version_line(installed, state)}
          </header>
          <ul style="display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none">{"".join(rows)}</ul>
          {v.footer(state, phone=True) if foot else ""}
        </section>'''


def iphone_overview():
    strip = f'''<div role="region" aria-label="Plan" style="display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border: 1px solid color-mix(in srgb, var(--color-brand) 35%, var(--color-border)); border-radius: var(--radius-lg); background: color-mix(in srgb, var(--color-brand) 7%, var(--color-sidebar))">
        <b style="color: var(--color-brand); font-size: var(--text-body-sm)">4 Schritte bis alles aktuell</b>
        <span style="color: var(--color-ink-muted); {S}">2 Rechner aktualisieren · 9 umstellen (9 PRs) · 11 einrichten · 1 Image bauen · nichts startet ohne deinen Klick</span>
        {small("primary", "Plan ansehen", g.ARROW_R).replace("display: inline-flex", "justify-content: center; display: inline-flex", 1)}
      </div>'''
    m14 = phone_card("MacBook-Pro14", "update", "1.1.5", [
        phone_row("bpg", pill("absent", "nicht ausgecheckt"), small("secondary", "Einrichten", v.DOWNLOAD)),
        phone_row("gourmetta-bestellsystem", pill("absent", "nicht ausgecheckt"), small("secondary", "Einrichten", v.DOWNLOAD)),
        phone_row("haccp", pill("absent", "nicht ausgecheckt"), small("secondary", "Einrichten", v.DOWNLOAD)),
        phone_row("tendr", pill("forked", "abgezweigt"), "", dim("Umstellen über MacBook-Pro16")),
    ])
    m16 = phone_card("MacBook-Pro16", "current", LATEST, [
        phone_row("ilims", pill("warn", "^1.1 · Image fehlt"), small("secondary", "Image bauen", BOX)),
        phone_row("bpg", pill("forked", "abgezweigt"), small("secondary", "Umstellen", g.ARROW_R), dim("ein PR für alle Rechner")),
    ], foot=False)
    body = f'''<span style="display: flex; flex-direction: column; gap: 2px; padding-top: 6px">
        <span style="display: flex; align-items: baseline; gap: 8px"><b style="font-size: var(--text-subheading)">lul-workr-Versionen</b><span style="color: var(--color-ink-dim); font-size: var(--text-caption)">neueste {LATEST}</span></span>
        <span style="color: var(--color-ink-dim); font-size: var(--text-caption)">10 Projekte · 1 auf dem Bundle, 9 noch abgezweigt</span>
      </span>
      {strip}
      {m14}
      {m16}'''
    return phone_shell("iPhone · Einrichten & Aktualisieren", body)


def iphone_plan():
    upd = [step_row("MacBook-Pro14 · 1.1.5 → 1.1.6", "lul-workr 1.1.6 · doctor ✓", "done"), step_row("workr · 1.1.5 → 1.1.6", "Lade lul-workr-1.1.6.tar.gz …", "run")]
    mig = [step_row("bpg", "PR #57 offen", "done"), step_row("gourmetta-bestellsystem", "PR #60 offen", "done"),
           step_row("haccp", "git push -u origin lul-workr/migrate-bundle", "run"),
           step_row("oneassist", "Exit 128 · Push abgelehnt", "fail", log=["remote: Permission to leicht-luftig/oneassist.git denied to martin-lul.", "fatal: … The requested URL returned error: 403"]),
           step_row("sportpark", "wartet", "wait")]
    groups = group("Rechner aktualisieren", "", upd, "run") + group("Projekte umstellen", "", mig, "run", count=9)
    overlay = f'''<div aria-hidden="true" style="position: absolute; inset: 0; background: rgb(0 0 0 / 40%)"></div>
  <div role="dialog" aria-label="Plan läuft" style="position: absolute; left: 0; right: 0; bottom: 0; display: flex; flex-direction: column; box-sizing: border-box; height: 700px; border-radius: 16px 16px 0 0; background: var(--color-sidebar); box-shadow: 0 -12px 40px rgb(0 0 0 / 40%)">
    <span style="align-self: center; width: 36px; height: 5px; margin: 7px 0 2px; border-radius: 3px; background: var(--color-border)"></span>
    <header style="display: flex; align-items: center; gap: 10px; padding: 8px 16px 8px"><b style="flex: 1; font-size: var(--text-subheading)">Plan läuft · 1 Fehler</b><button aria-label="Schließen" style="display: grid; place-items: center; width: 30px; height: 30px; padding: 0; border: 0; border-radius: var(--radius-md); background: none; color: var(--color-ink-muted)">{g.ic(g.X, 16)}</button></header>
    {progress_top(9, 22, failed=1, running=3)}
    <div style="display: flex; flex-direction: column; gap: 4px; flex: 1; min-height: 0; overflow: hidden; padding: 0 8px; border-top: 1px solid var(--color-border)">{groups}</div>
    <footer style="padding: 12px 16px 30px; border-top: 1px solid var(--color-border); color: var(--color-ink-dim); {S}">Läuft auf den Rechnern weiter, auch wenn du die App schließt.</footer>
  </div>'''
    return phone_shell("iPhone · Plan läuft", iphone_overview_body_dim(), overlay)


def iphone_overview_body_dim():
    return f'''<span style="display: flex; flex-direction: column; gap: 2px; padding-top: 6px"><b style="font-size: var(--text-subheading)">lul-workr-Versionen</b></span>'''


def page(frames, title):
    body = "\n\n".join(frames)
    return f'''<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<title>{title}</title>
<link rel="stylesheet" href="../theme.css">
</head>
<body style="margin: 0; font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body); color: var(--color-ink); background: var(--color-surface)">
{body}
</body>
</html>
'''


if __name__ == "__main__":
    one = page([
        overview(),
        with_overview("Versionen · Plan", plan_sheet()),
        with_overview("Versionen · Umstellen-Vorschau", preview_modal()),
    ], "Hollr · Sandcastle · Versionen · Einrichten & Aktualisieren")
    phone = page([iphone_overview(), iphone_plan()], "Hollr · Sandcastle · Versionen · iPhone")
    two = page([
        running_overview("Versionen · Plan läuft", plan_running()),
        running_overview("Versionen · Schritt fehlgeschlagen", plan_failed(), failed=True),
        after_prs(),
        after_prs(light=True),
    ], "Hollr · Sandcastle · Versionen · Plan läuft, PRs offen")
    for name, out in (("sandcastle-versionen-2", one), ("sandcastle-versionen-3", two), ("sandcastle-versionen-iphone", phone)):
        open(f"{PROJ}/pages/{name}.html", "w").write(out)
        print(name, len(out.encode()), "bytes")
