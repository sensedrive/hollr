#!/usr/bin/env python3
"""Generator for pages/sandcastle-versionen.html (Recto project hollr-design): the Versionen view redesign."""
import re
import sys

sys.path.insert(0, "/tmp/hollr-recto")
import sc_gen as g  # noqa: E402

PROJ = g.PROJ
SRC2 = open(f"{PROJ}/pages/sandcastle-neu-2.html").read().split("\n")
SRCI = open(f"{PROJ}/pages/sandcastle-neu-iphone.html").read().split("\n")
NODE = re.compile(r' data-node-id="[a-z0-9]+"')

ARROW_UP = "M12 19V5M5 12l7-7 7 7"
FORK = "M6 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM18 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM6 9v1a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V9M12 12v3"
MINUS = "M5 12h14"
HELP = "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"
DOWNLOAD = "M12 3v12M7 10l5 5 5-5M5 21h14"


def strip(lines):
    return NODE.sub("", "\n".join(lines))


# ---------------------------------------------------------------- shells

def desktop_shell():
    """Sidebar + window header + sc-bar of „Maschinen-Zustände“ (yac3pvgnsj), Versionen selected, no project select."""
    start = next(i for i, l in enumerate(SRC2) if 'data-node-id="yac3pvgnsj"' in l)
    hint = next(i for i in range(start, len(SRC2)) if SRC2[i].startswith('    <p style="display: flex; align-items: center; gap: 8px; margin: 0; padding: 8px 14px 0'))
    s = strip(SRC2[start + 1:hint])
    # select hidden in Versionen (the matrix spans all projects)
    s = re.sub(r'<span data-recto-instance="default/select".*?\n</span>\n', "", s, count=1, flags=re.S)
    return select_versionen(s)


def iphone_parts():
    start = next(i for i, l in enumerate(SRCI) if 'data-node-id="loij2cxxdw"' in l)
    status = strip([SRCI[start + 1]])
    nav = strip([SRCI[start + 2]])
    tabbar = next(strip([SRCI[i]]) for i in range(start, len(SRCI)) if SRCI[i].startswith('  <nav aria-label="Tabs"'))
    return status, nav, tabbar


# ---------------------------------------------------------------- atoms

PILL = {
    "ok": (g.CHECK, "background: color-mix(in srgb, var(--color-success) 14%, transparent); color: var(--color-success)"),
    "update": (ARROW_UP, "background: color-mix(in srgb, var(--color-brand) 16%, transparent); color: var(--color-brand)"),
    "unmet": (g.X, "background: color-mix(in srgb, var(--color-danger) 14%, transparent); color: var(--color-danger); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-danger) 55%, transparent)"),
    "forked": (FORK, "background: var(--color-wash); color: var(--color-ink-muted)"),
    "none": (MINUS, "box-shadow: inset 0 0 0 1px var(--color-border); color: var(--color-ink-dim)"),
    "absent": (None, "color: var(--color-ink-dim)"),
    "offline": (g.OFF, "color: var(--color-ink-dim)"),
    "unknown": (HELP, "background: color-mix(in srgb, var(--color-warning) 12%, transparent); color: var(--color-warning)"),
    "running": (g.REFRESH, "background: color-mix(in srgb, var(--color-status-working) 16%, transparent); color: var(--color-status-working)"),
}


def pill(state, text):
    icon, style = PILL[state]
    i = g.ic(icon, 12, 2.2) if icon else ""
    return (f'<span class="vm-pill" style="display: inline-flex; align-items: center; gap: 4px; box-sizing: border-box; height: 22px; max-width: 100%; padding: 0 8px; '
            f'border-radius: var(--radius-pill); font-size: var(--text-body-sm); font-weight: 500; font-variant-numeric: tabular-nums; white-space: nowrap; {style}">{i}{text}</span>')


def dot(col):
    return f'<span style="display: block; width: 8px; height: 8px; flex: none; border-radius: var(--radius-pill); background: {col}"></span>'


LANE_STATE = {
    "current": ("aktuell", "var(--color-success)"),
    "update": ("Update", "var(--color-brand)"),
    "needed": ("Update nötig", "var(--color-danger)"),
    "running": ("läuft …", "var(--color-status-working)"),
    "failed": ("fehlgeschlagen", "var(--color-danger)"),
    "silent": ("keine Antwort", "var(--color-warning)"),
    "offline": ("offline", "var(--color-ink-dim)"),
}

LATEST = "1.6.0"


def version_line(installed, state):
    if state == "offline":
        return '<span style="color: var(--color-ink-dim); font-size: var(--text-caption)">Version unbekannt</span>'
    new = (f'<span style="display: inline-flex; align-items: center; gap: 2px; color: var(--color-brand); font: 600 12px var(--font-mono)">{g.ic(g.ARROW_R, 11, 2.4)}{LATEST}</span>'
           if state in ("update", "needed", "running", "failed") else "")
    return (f'<span style="display: flex; align-items: baseline; gap: 6px; min-width: 0"><span style="color: var(--color-ink-dim); font-size: var(--text-caption)">lul-workr</span>'
            f'<span style="color: var(--color-ink); font: 600 13px var(--font-mono)">{installed}</span>{new}</span>')


def button(variant, label, icon=None, full=True):
    h = g.btn(variant, label, icon)
    if full:
        h = h.replace('style="display: inline-flex', 'style="width: 100%; display: inline-flex', 1)
    return h


def footer(state, phone=False):
    pad = "padding: 12px 14px" if phone else "padding: 9px 10px"
    if state == "offline":
        return ""
    if state in ("update", "needed"):
        body = button("primary", "Aktualisieren", ARROW_UP)
    elif state == "current":
        body = button("ghost", "Aktualisieren", g.REFRESH, full=False).replace("width: 100%; ", "")
    elif state == "running":
        body = f'''<div style="display: flex; flex-direction: column; gap: 6px; width: 100%; min-width: 0">
          <span style="display: flex; align-items: center; gap: 6px; color: var(--color-status-working); font-size: var(--text-caption); font-weight: 600">{g.ic(g.REFRESH, 12, 2.4)}Aktualisiert auf {LATEST} …</span>
          <span role="progressbar" aria-label="Aktualisierung läuft" style="position: relative; display: block; height: 4px; overflow: hidden; border-radius: 2px; background: var(--color-wash)"><span style="position: absolute; left: 18%; top: 0; display: block; width: 42%; height: 4px; border-radius: 2px; background: var(--color-status-working)"></span></span>
          <span style="overflow: hidden; color: var(--color-ink-dim); font: 11px/1.4 var(--font-mono); white-space: nowrap; text-overflow: ellipsis">Lade lul-workr-v{LATEST}-darwin-arm64.tar.gz …</span>
        </div>'''
    elif state == "failed":
        body = f'''<div style="display: flex; flex-direction: column; gap: 6px; width: 100%; min-width: 0">
          <span style="display: flex; align-items: center; gap: 6px; color: var(--color-danger); font-size: var(--text-caption); font-weight: 600">{g.ic(g.X, 12, 2.4)}Fehlgeschlagen · Exit 1</span>
          <span style="display: block; max-height: 31px; overflow: hidden; color: var(--color-ink-muted); font: 11px/1.4 var(--font-mono); overflow-wrap: anywhere">gh: HTTP 404: Not Found (releases/assets/…)</span>
          {button("secondary", "Erneut versuchen", g.REFRESH)}
        </div>'''
    elif state == "silent":
        body = button("secondary", "Erneut abfragen", g.REFRESH)
    return f'<footer style="display: flex; align-items: center; gap: 8px; margin-top: auto; {pad}; border-top: 1px solid var(--color-border)">{body}</footer>'


NOTE = {
    "silent": "Status: Zeitüberschreitung nach 30 s – die Spalte zeigt keinen Stand.",
    "offline": "Offline – der Stand kommt, sobald der Rechner wieder da ist.",
}

ROW_H = 50
ROW_HS = [64]
HEAD_H = 62


def rh(i):
    return ROW_HS[i] if i < len(ROW_HS) else ROW_H


def lane(name, state, installed, cells):
    lab, col = LANE_STATE[state]
    op = "; opacity: 0.55" if state == "offline" else ""
    cell_op = "; opacity: 0.4" if state == "running" else ""
    rows = "\n".join(
        f'<li style="display: flex; align-items: center; box-sizing: border-box; height: {rh(i)}px; padding: 0 10px; border-top: 1px solid var(--color-border){cell_op}">{pill(*c) if c else ""}</li>'
        for i, c in enumerate(cells))
    note = NOTE.get(state)
    note_html = (f'<p style="position: absolute; left: 10px; right: 10px; top: {HEAD_H + 10}px; margin: 0; padding: 8px 10px; border-radius: var(--radius-md); background: var(--color-surface-raised); '
                 f'color: var(--color-ink-muted); font-size: var(--text-caption); line-height: var(--leading-caption)">{note}</p>') if note else ""
    return f'''<section class="vm-lane" aria-label="Rechner {name}" style="position: relative; display: flex; flex-direction: column; box-sizing: border-box; flex: 1; min-width: 0; border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-sidebar){op}">
        <header style="display: flex; flex-direction: column; justify-content: center; gap: 4px; box-sizing: border-box; height: {HEAD_H}px; padding: 0 10px 0 12px">
          <span style="display: flex; align-items: center; gap: 7px; min-width: 0">{dot(col)}<b style="overflow: hidden; font-size: var(--text-subheading); white-space: nowrap; text-overflow: ellipsis">{name}</b><span style="margin-left: auto; color: {col}; font-size: var(--text-caption); white-space: nowrap">{lab}</span></span>
          {version_line(installed, state)}
        </header>
        <ul style="display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none">
          {rows}
        </ul>
        {note_html}
        {footer(state)}
      </section>'''


LEGEND = [
    (("ok", "^1.5"), "passt – erfüllt den Bereich"),
    (("update", "neu 1.6.0"), "passt, eine neuere Version ist da"),
    (("unmet", "hat 1.4.2"), "Bereich nicht erfüllt – aktualisieren"),
    (("forked", "abgezweigt"), "eigene Schleife, noch nicht auf dem Bundle"),
    (("none", "ohne Bereich"), "kein lulWorkr in .lul-workr.json"),
    (("absent", "nicht ausgecheckt"), "Projekt liegt nicht auf dem Rechner"),
    (("unknown", "unbekannt"), "Hollr dort zu alt oder keine Antwort"),
]


def legend_pop():
    rows = "\n".join(
        f'<li style="display: grid; grid-template-columns: 118px 1fr; align-items: center; gap: 10px; min-height: 28px"><span style="display: flex">{pill(*p)}</span>'
        f'<span style="color: var(--color-ink-muted); font-size: var(--text-caption); line-height: var(--leading-caption)">{t}</span></li>' for p, t in LEGEND)
    return f'''<div role="dialog" aria-label="Zustände erklärt" style="position: absolute; left: 0; bottom: 40px; z-index: 2; box-sizing: border-box; width: 340px; padding: 10px 12px; border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-sidebar); box-shadow: 0 12px 34px rgb(0 0 0 / 40%)">
          <ul style="display: flex; flex-direction: column; gap: 2px; margin: 0; padding: 0; list-style: none">{rows}</ul>
        </div>'''


def project_col(projects, legend=False):
    rows = "\n".join(
        f'''<li style="display: flex; flex-direction: column; justify-content: center; gap: 1px; box-sizing: border-box; height: {rh(i)}px; padding: 0 4px; border-top: 1px solid var(--color-border)">
            <b style="overflow: hidden; font-size: var(--text-body); font-weight: 600; white-space: nowrap; text-overflow: ellipsis">{n}</b>
            <span style="color: var(--color-ink-dim); font-size: var(--text-caption); line-height: var(--leading-caption)">{hint}</span>
          </li>''' for i, (n, hint) in enumerate(projects))
    folded = (f'<button aria-expanded="{"true" if legend else "false"}" style="display: flex; align-items: center; gap: 6px; padding: 6px 4px; border: 0; background: none; color: var(--color-ink-muted); '
              f'font-family: var(--font-body); font-size: var(--text-body-sm); text-align: left">{g.ic(g.CHEVD if legend else g.CHEVR, 12)}<span>Zustände erklärt</span></button>')
    return f'''<section class="vm-projects" aria-label="Projekte" style="position: relative; display: flex; flex-direction: column; box-sizing: border-box; width: 200px; flex: none">
        <header style="display: flex; flex-direction: column; justify-content: center; gap: 2px; box-sizing: border-box; height: {HEAD_H}px; padding: 0 4px">
          <span style="display: flex; align-items: baseline; gap: 6px"><b style="font-size: var(--text-subheading)">Projekte</b><span style="color: var(--color-ink-dim); font-size: var(--text-caption)">{len(projects)}</span></span>
          <span style="color: var(--color-ink-dim); font-size: var(--text-caption)">Bereich aus .lul-workr.json</span>
        </header>
        <ul style="display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none">
          {rows}
        </ul>
        <div style="display: flex; flex-direction: column; margin-top: auto; padding-top: 6px; border-top: 1px solid var(--color-border)">{folded}</div>
        {legend_pop() if legend else ""}
      </section>'''


def code(t):
    return f'<code style="font: 11px var(--font-mono); color: var(--color-ink-muted)">{t}</code>'


PROJECTS = [
    ("kasse", f"abgezweigt – umstellen: {code('lul-workr project migrate')}"),
    ("lulwerk-site", "ohne Schleife, ohne Bereich"),
    ("magicfink", f"Bundle · {code('^1.4')}"),
    ("tendr", f"Bundle · {code('^1.5')}"),
]


def head(summary_pills, line, ok=False):
    pills = "".join(summary_pills)
    lead = (f'<span style="display: inline-flex; align-items: center; gap: 6px; color: var(--color-success); font-size: var(--text-body-sm); font-weight: 600">{g.ic(g.CHECK, 13, 2.4)}Alles aktuell</span>' if ok else "")
    return f'''<header class="vm-head" style="display: flex; align-items: center; gap: 10px; box-sizing: border-box; padding: 14px 14px 0">
        <span style="display: flex; flex-direction: column; gap: 1px; min-width: 0">
          <span style="display: flex; align-items: baseline; gap: 8px"><b style="font-size: var(--text-subheading)">lul-workr-Versionen</b><span style="color: var(--color-ink-dim); font-size: var(--text-caption)">neueste {LATEST}</span></span>
          <span style="color: var(--color-ink-dim); font-size: var(--text-caption)">{line}</span>
        </span>
        <span style="flex: 1"></span>
        {lead}
        <span style="display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px">{pills}</span>
      </header>'''


def desktop(title, lanes_html, summary, line, light=False, ok=False, legend=False, hint="Jeder Rechner hat sein eigenes lul-workr – ein Update gilt für alle Projekte darauf."):
    ds = ' data-design-system="hollr-light"' if light else ""
    return f'''<main data-artboard="{title}"{ds} style="display: flex; box-sizing: border-box; width: 1280px; height: 820px; overflow: hidden; background: var(--color-surface); color: var(--color-ink)">
{desktop_shell()}
      {head(summary, line, ok)}
      {g.hint_row(hint)}
      <div class="vm-grid" style="display: flex; gap: 10px; flex: 1; min-height: 0; padding: 10px 14px 14px">
      {project_col(PROJECTS, legend) if lanes_html[0] else ""}
      {lanes_html[1]}
      </div>
    </div>
  </section>
</main>'''


# ---------------------------------------------------------------- frames

def mixed(light=False):
    lanes = "\n".join([
        lane("workr", "current", "1.6.0", [("forked", "abgezweigt"), ("none", "ohne Bereich"), ("ok", "^1.4"), ("ok", "^1.5")]),
        lane("build-01", "update", "1.5.1", [("unknown", "unbekannt"), ("none", "ohne Bereich"), ("absent", "nicht ausgecheckt"), ("update", "^1.5 · neu 1.6.0")]),
        lane("mac-mini", "needed", "1.4.2", [("forked", "abgezweigt"), ("absent", "nicht ausgecheckt"), ("update", "^1.4 · neu 1.6.0"), ("unmet", "^1.5 · hat 1.4.2")]),
        lane("pi-kasse", "offline", "1.3.0", [None] * 4),
    ])
    summary = [pill("unmet", "tendr auf mac-mini"), pill("update", "Update: build-01, mac-mini"), pill("offline", "offline: pi-kasse")]
    return desktop("Versionen · Hell" if light else "Versionen · Überblick", (True, lanes), summary,
                   "4 Projekte · 2 auf dem Bundle, 1 noch abgezweigt, 1 ohne Bereich", light=light)


def running():
    lanes = "\n".join([
        lane("workr", "current", "1.6.0", [("forked", "abgezweigt"), ("none", "ohne Bereich"), ("ok", "^1.4"), ("ok", "^1.5")]),
        lane("build-01", "failed", "1.5.1", [("unknown", "unbekannt"), ("none", "ohne Bereich"), ("absent", "nicht ausgecheckt"), ("update", "^1.5 · neu 1.6.0")]),
        lane("mac-mini", "running", "1.4.2", [("forked", "abgezweigt"), ("absent", "nicht ausgecheckt"), ("update", "^1.4 · neu 1.6.0"), ("unmet", "^1.5 · hat 1.4.2")]),
        lane("pi-kasse", "silent", "1.3.0", [None] * 4),
    ])
    summary = [pill("unmet", "Fehlgeschlagen: build-01"), pill("running", "läuft: mac-mini"), pill("unknown", "keine Antwort: pi-kasse")]
    return desktop("Versionen · Update läuft", (True, lanes), summary, "4 Projekte · 2 auf dem Bundle, 1 noch abgezweigt, 1 ohne Bereich")


def all_good():
    global PROJECTS, ROW_HS
    keep, hs = PROJECTS, ROW_HS
    PROJECTS, ROW_HS = [("kasse", f"Bundle · {code('^1.6')}"), *keep[1:]], []
    lanes = "\n".join([
        lane("workr", "current", "1.6.0", [("ok", "^1.6"), ("none", "ohne Bereich"), ("ok", "^1.4"), ("ok", "^1.5")]),
        lane("build-01", "current", "1.6.0", [("absent", "nicht ausgecheckt"), ("absent", "nicht ausgecheckt"), ("ok", "^1.4"), ("ok", "^1.5")]),
        lane("mac-mini", "current", "1.6.0", [("ok", "^1.6"), ("none", "ohne Bereich"), ("ok", "^1.4"), ("ok", "^1.5")]),
    ])
    out = desktop("Versionen · Alles aktuell", (True, lanes), [], "4 Projekte · 3 auf dem Bundle, 1 ohne Bereich", ok=True, legend=True)
    PROJECTS, ROW_HS = keep, hs
    return out


# ---------------------------------------------------------------- iPhone

def phone_card(name, state, installed, rows):
    lab, col = LANE_STATE[state]
    op = "; opacity: 0.55" if state == "offline" else ""
    if state == "offline":
        return f'''<section aria-label="Rechner {name}" style="display: flex; align-items: center; gap: 8px; box-sizing: border-box; padding: 12px 14px; border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-sidebar){op}">
          {dot(col)}<b style="font-size: var(--text-subheading)">{name}</b><span style="margin-left: auto; color: {col}; font-size: var(--text-caption)">offline · Stand unbekannt</span>
        </section>'''
    lis = "\n".join(
        f'''<li style="display: flex; align-items: center; gap: 8px; box-sizing: border-box; min-height: 40px; padding: 0 14px; border-top: 1px solid var(--color-border)">
              <span style="flex: 1; min-width: 0; overflow: hidden; font-size: var(--text-body); white-space: nowrap; text-overflow: ellipsis">{n}</span>{pill(*c)}
            </li>''' for n, c in rows)
    return f'''<section aria-label="Rechner {name}" style="display: flex; flex-direction: column; box-sizing: border-box; border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-sidebar)">
          <header style="display: flex; flex-direction: column; gap: 4px; padding: 11px 14px 10px">
            <span style="display: flex; align-items: center; gap: 7px">{dot(col)}<b style="font-size: var(--text-subheading)">{name}</b><span style="margin-left: auto; color: {col}; font-size: var(--text-caption)">{lab}</span></span>
            {version_line(installed, state)}
          </header>
          <ul style="display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none">
            {lis}
          </ul>
          {footer(state, phone=True)}
        </section>'''


def iphone():
    status, nav, tabbar = iphone_parts()
    seg = g.inst("segmented", "style=ring", "--text", "first=Laufplan", "--text", "second=Tickets", "--text", "third=Versionen")
    seg = select_versionen(seg)
    cards = "\n".join([
        phone_card("workr", "current", "1.6.0", [("kasse", ("forked", "abgezweigt")), ("lulwerk-site", ("none", "ohne Bereich")), ("magicfink", ("ok", "^1.4")), ("tendr", ("ok", "^1.5"))]),
        phone_card("build-01", "update", "1.5.1", [("kasse", ("unknown", "unbekannt")), ("lulwerk-site", ("none", "ohne Bereich")), ("tendr", ("update", "^1.5 · neu 1.6.0"))]),
        phone_card("mac-mini", "needed", "1.4.2", [("kasse", ("forked", "abgezweigt")), ("magicfink", ("update", "^1.4 · neu 1.6.0")), ("tendr", ("unmet", "^1.5 · hat 1.4.2"))]),
        phone_card("pi-kasse", "offline", "1.3.0", []),
    ])
    summary = "".join([pill("unmet", "tendr auf mac-mini"), pill("update", "Update: build-01, mac-mini"), pill("offline", "offline: pi-kasse")])
    return f'''<main data-artboard="iPhone · Versionen" style="position: relative; display: flex; flex-direction: column; box-sizing: border-box; width: 390px; height: 844px; overflow: hidden; background: var(--color-surface); color: var(--color-ink)">
  {status}
  {nav}
  <div class="sandcastle" style="display: flex; flex-direction: column; flex: 1; min-height: 0">
    <div style="display: flex; align-items: center; justify-content: flex-end; gap: 8px; padding: 2px 16px 8px; flex: none">{seg}</div>
    <div style="display: flex; flex-direction: column; gap: 10px; flex: 1; min-height: 0; overflow: hidden; padding: 6px 16px 16px; border-top: 1px solid var(--color-border)">
      <span style="display: flex; flex-direction: column; gap: 2px; padding-top: 6px">
        <span style="display: flex; align-items: baseline; gap: 8px"><b style="font-size: var(--text-subheading)">lul-workr-Versionen</b><span style="color: var(--color-ink-dim); font-size: var(--text-caption)">neueste {LATEST}</span></span>
        <span style="color: var(--color-ink-dim); font-size: var(--text-caption)">4 Projekte · 2 auf dem Bundle, 1 noch abgezweigt</span>
      </span>
      <span style="display: flex; flex-wrap: wrap; gap: 6px">{summary}</span>
      {cards}
    </div>
  </div>
  {tabbar}
</main>'''


def select_versionen(s):
    """Versionen checked in the view switch: aria-checked by label, then the matching look."""
    def one(m):
        b = re.sub(r'aria-checked="(true|false)"', 'aria-checked="%s"' % ("true" if ">Versionen<" in m.group(0) else "false"), m.group(0), count=1)
        return b
    a = s.index('data-recto-instance="default/segmented"')
    b = s.index("</div>", a)
    seg = re.sub(r'<button [^>]*role="radio"[^>]*>.*?</button>', one, s[a:b], flags=re.S)
    return s[:a] + fix_seg_styles(seg) + s[b:]


def fix_seg_styles(seg):
    """Give the checked radio the „on“ look and the others the „off“ look (the instance styles follow position)."""
    btns = re.findall(r'<button [^>]*role="radio"[^>]*>', seg)
    on_style = re.search(r'aria-checked="true" style="([^"]*)"', SRC2[next(i for i, l in enumerate(SRC2) if 'data-node-id="yl2lc2xnil"' in l)]).group(1)
    off_style = "border: 0; font-family: var(--font-body); font-size: var(--text-body-sm); line-height: var(--leading-body-sm); padding: 3px 10px; border-radius: var(--radius-sm); background: none; color: var(--color-ink-muted)"
    for b in btns:
        st = on_style if 'aria-checked="true"' in b else off_style
        nb = re.sub(r'style="[^"]*"', 'style="%s"' % st, b)
        seg = seg.replace(b, nb, 1)
    return seg


def page():
    frames = [mixed(), running(), all_good(), iphone(), mixed(light=True)]
    body = "\n\n".join(frames)
    return f'''<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<title>Hollr · Sandcastle · Versionen</title>
<link rel="stylesheet" href="../theme.css">
</head>
<body style="margin: 0; font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body); color: var(--color-ink); background: var(--color-surface)">
{body}
</body>
</html>
'''


if __name__ == "__main__":
    out = page()
    open(f"{PROJ}/pages/sandcastle-versionen.html", "w").write(out)
    print(len(out.encode()), "bytes")
