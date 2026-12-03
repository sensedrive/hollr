"""Recto frames for „Läufe und Logs“ (Sandcastle plugin): pages/sandcastle-laeufe.html (desktop) and
pages/sandcastle-laeufe-iphone.html (iPhone). Run: python3 /tmp/hollr-recto/laeufe_gen.py"""
import re
import sys

sys.path.insert(0, "/tmp/hollr-recto")
import sc_gen  # noqa: E402
from sc_gen import esc, inst  # noqa: E402

PROJ = "/Users/martin/projects/hollr/design"
NODE = re.compile(r' data-node-id="[a-z0-9]{10}"')

# ---------------------------------------------------------------- icons (the plugin's own lucide set)
_src = open("/Users/martin/projects/hollr/plugins/sandcastle/ui/icons.ts").read()
ICONS = {m.group(1): m.group(2) for m in re.finditer(r"^\s+(\w+):\s*\n?\s*'([^']*)'", _src, re.M)}


def ic(name, s=14, extra=""):
    return (f'<svg width="{s}" height="{s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
            f'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex: none{extra}">{ICONS[name]}</svg>')


# ---------------------------------------------------------------- shells copied from the Laufplan pages
_neu2 = open(f"{PROJ}/pages/sandcastle-neu-2.html").read().split("\n")
SIDEBAR = NODE.sub("", "\n".join(_neu2[9:98]))  # lines 10–98: Hollr sidebar
VIEW_HEAD = NODE.sub("", _neu2[99])  # line 100: „‹ Sandcastle workr“ bar
_ip = open(f"{PROJ}/pages/sandcastle-neu-iphone.html").read().split("\n")
IP_STATUS = NODE.sub("", _ip[115])
IP_NAV = NODE.sub("", _ip[116])
IP_TABS = NODE.sub("", _ip[22])

T = {
    "cap": "font-size: var(--text-caption)",
    "dim": "color: var(--color-ink-dim)",
    "mut": "color: var(--color-ink-muted)",
}
W, Wa, OK, BAD, BR = ("var(--color-status-working)", "var(--color-status-waiting)", "var(--color-success)",
                      "var(--color-danger)", "var(--color-brand)")
CY = "var(--color-hue-cyan)"


def mix(c, p, base="transparent"):
    return f"color-mix(in srgb, {c} {p}%, {base})"


def one_path(name):
    """the icon as one path `d` (path, polyline, line) – instance layers keep their single path"""
    out = []
    for tag, attrs in re.findall(r"<(\w+)([^>]*)/>", ICONS[name]):
        a = dict(re.findall(r'(\w+)="([^"]*)"', attrs))
        if tag == "path":
            out.append("M0 0" + a["d"] if a["d"].startswith("m") else a["d"])
        elif tag == "polyline":
            pts = a["points"].split()
            out.append("M" + " L".join(f"{pts[i]} {pts[i + 1]}" for i in range(0, len(pts), 2)))
        elif tag == "line":
            out.append(f'M{a["x1"]} {a["y1"]}L{a["x2"]} {a["y2"]}')
    return "".join(out)


def btn(variant, label, icon=None, size="sm"):
    h = inst("button", f"variant={variant}, size={size}", "--text", f"label={label}", *([] if icon else ["--hide", "icon"]))
    if icon:
        h = h.replace('d="M12 5v14M5 12h14"', f'd="{one_path(icon)}"', 1)
    return h


def pill(tone, label):
    return inst("pill", f"tone={tone}", "--text", f"label={label}")


def badge(color, text):
    return (f'<span style="display: inline-flex; align-items: center; padding: 1px 8px; border-radius: var(--radius-pill); '
            f'background: {mix(color, 16)}; color: {color}; {T["cap"]}; white-space: nowrap">{text}</span>')


def segbar(states, h=4):
    col = {"m": OK, "r": CY, "b": W, "q": "var(--color-border)", "w": Wa, "f": BAD}
    segs = "".join(f'<span style="display: block; flex: 1; height: {h}px; border-radius: 2px; background: {col[s]}"></span>' for s in states)
    return f'<span role="img" aria-label="Fortschritt der Tickets" style="display: flex; gap: 3px">{segs}</span>'


def role(r, n):
    c, i = (W, "hammer") if r == "impl" else (CY, "search")
    return (f'<span style="display: inline-flex; align-items: center; gap: 3px; padding: 1px 7px; border-radius: var(--radius-pill); '
            f'background: {mix(c, 16)}; color: {c}; {T["cap"]}; white-space: nowrap">{ic(i, 11)}#{n}</span>')


def caption(text, extra=""):
    return (f'<span style="display: flex; align-items: center; gap: 6px; padding: 0 2px; {T["mut"]}; {T["cap"]}; '
            f'letter-spacing: var(--tracking-caption); text-transform: uppercase{extra}">{text}</span>')


# ---------------------------------------------------------------- left: machines with their runs

def run_card(state, key, title, segs, merged, total, since, roles=(), round_text=None, question=None, selected=False, project="tendr", answer=True):
    c = W if state == "running" else Wa
    ring = "; box-shadow: 0 0 0 2px var(--color-brand)" if selected else ""
    head = "Läuft" if state == "running" else "Wartet auf dich"
    rt = f'<span style="{T["mut"]}">· {round_text}</span>' if round_text else ""
    q = (f'<span style="display: flex; gap: 7px; padding: 7px 8px; border-radius: var(--radius-md); background: var(--color-field); '
         f'font-size: var(--text-body-sm); line-height: var(--leading-body-sm)"><span style="display: inline-flex; color: {Wa}; margin-top: 1px">{ic("message", 13)}</span>'
         f'<span>{esc(question)}</span></span>') if question else ""
    right = btn("primary", "Antworten") if (state == "waiting" and answer) else "".join(role(r, n) for r, n in roles)
    return f'''<article class="run-card" style="display: flex; flex-direction: column; gap: 7px; box-sizing: border-box; width: 100%; padding: 10px 11px; border-radius: var(--radius-row); background: {mix(c, 9, "var(--color-surface-raised)")}; border: 1px solid {mix(c, 50)}{ring}">
            <span style="display: flex; align-items: center; gap: 6px; color: {c}; {T["cap"]}"><span style="font-weight: 600">{head}</span>{rt}<span style="margin-left: auto; {T["dim"]}">{since}</span></span>
            <span style="display: flex; flex-direction: column; gap: 3px"><span style="{T["mut"]}; font: 11px/1.3 var(--font-mono)">{project} · {key}</span><span style="font-size: var(--text-note); line-height: var(--leading-note); font-weight: 600">{esc(title)}</span></span>
            {segbar(segs)}
            {q}
            <span style="display: flex; align-items: center; gap: 5px; flex-wrap: wrap"><span style="{T["mut"]}; {T["cap"]}; margin-right: auto">{merged}/{total} gemergt</span>{right}</span>
          </article>'''


STATE = {"running": ("läuft", W), "waiting": ("wartet auf dich", Wa), "free": ("frei", "var(--color-live)"), "offline": ("offline", "var(--color-ink-dim)"),
         "two": ("2 laufen", W)}


def machine(name, state, body, earlier=None, earlier_open=False, earlier_rows=""):
    lab, col = STATE[state]
    fold = ""
    if earlier:
        chev = "chevDown" if earlier_open else "chevRight"
        fold = (f'<button style="display: flex; align-items: center; gap: 6px; box-sizing: border-box; width: 100%; padding: 8px 12px; border: 0; border-top: 1px solid var(--color-border); '
                f'background: none; {T["mut"]}; font-family: var(--font-body); font-size: var(--text-body-sm); text-align: left">{ic(chev, 12)}<span>Frühere Läufe</span>'
                f'<span style="padding: 0 6px; border-radius: var(--radius-pill); background: var(--color-wash); {T["dim"]}; font: 11px var(--font-mono)">{earlier}</span></button>')
        if earlier_open:
            fold += f'<ul style="display: flex; flex-direction: column; gap: 2px; margin: 0; padding: 0 8px 8px; list-style: none">{earlier_rows}</ul>'
    return f'''<section class="machine" aria-label="Maschine {name}" style="display: flex; flex-direction: column; box-sizing: border-box; flex: none; border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-sidebar){"; opacity: 0.55" if state == "offline" else ""}">
        <header style="display: flex; align-items: center; gap: 7px; padding: 9px 12px; border-bottom: 1px solid var(--color-border)">
          <span style="display: block; width: 8px; height: 8px; flex: none; border-radius: var(--radius-pill); background: {col}"></span>
          <b style="font-size: var(--text-subheading)">{name}</b>
          <span style="color: {col}; {T["cap"]}; margin-left: auto">{lab}</span>
        </header>
        <div style="display: flex; flex-direction: column; gap: 8px; padding: 10px">{body}</div>
        {fold}
      </section>'''


def free_body(name):
    return (f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 2px"><span style="{T["mut"]}; font-size: var(--text-body-sm); white-space: nowrap">Hier läuft gerade nichts.</span>'
            f'{btn("ghost", "Einplanen", "arrowRight")}</div>')


def earlier_row(ok, key, title, when, selected=False):
    c, i = (OK, "check") if ok else (BAD, "x")
    bg = f"background: {mix(BR, 14, 'var(--color-sidebar)')}; box-shadow: inset 0 0 0 1px var(--color-brand)" if selected else ""
    return (f'<li style="display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: var(--radius-md); {bg}">'
            f'<span style="display: grid; place-items: center; width: 16px; height: 16px; flex: none; border-radius: var(--radius-pill); background: {mix(c, 18)}; color: {c}">{ic(i, 10)}</span>'
            f'<span style="display: flex; flex-direction: column; min-width: 0; flex: 1"><span style="font-size: var(--text-body-sm); overflow: hidden; text-overflow: ellipsis; white-space: nowrap">'
            f'<span style="{T["mut"]}; font: 11px var(--font-mono)">{key}</span> {esc(title)}</span><span style="{T["dim"]}; {T["cap"]}">{when}</span></span></li>')


def grills(rows, open_=True, count=2):
    chev = "chevDown" if open_ else "chevRight"
    body = f'<ul style="display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 0 8px 8px; list-style: none">{rows}</ul>' if open_ else ""
    return f'''<section class="grills" aria-label="Grills" style="display: flex; flex-direction: column; flex: none; border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-sidebar)">
        <button style="display: flex; align-items: center; gap: 7px; padding: 9px 12px; border: 0; background: none; color: var(--color-ink); font-family: var(--font-body); text-align: left">{ic(chev, 12)}<span style="display: inline-flex; color: {Wa}">{ic("flame", 14)}</span><b style="font-size: var(--text-subheading)">Grills</b><span style="padding: 0 6px; border-radius: var(--radius-pill); background: var(--color-wash); {T["dim"]}; font: 11px var(--font-mono)">{count}</span><span style="margin-left: auto; {T["dim"]}; {T["cap"]}">alle Maschinen</span></button>
        {body}
      </section>'''


def grill_row(key, n, title, where, tone, text, steps, selected=False):
    c = {"waiting": Wa, "running": W, "done": OK, "ended": "var(--color-ink-dim)"}[tone]
    lab = {"waiting": "wartet auf dich", "running": "wird gegrillt", "done": "fertig gegrillt", "ended": "beendet"}[tone]
    col = {"d": OK, "a": W, "w": Wa, "t": "var(--color-border)"}
    bar = "".join(f'<span style="display: block; flex: 1; height: 4px; border-radius: 2px; background: {col[s]}"></span>' for s in steps)
    ring = f"; box-shadow: 0 0 0 2px var(--color-brand)" if selected else ""
    return f'''<li style="display: flex; flex-direction: column; gap: 6px; padding: 9px 10px; border-radius: var(--radius-row); background: var(--color-surface-raised); border: 1px solid var(--color-border){ring}">
          <span style="display: flex; align-items: center; gap: 6px; min-width: 0"><span style="{T["mut"]}; font: 11px/1.3 var(--font-mono); white-space: nowrap">{key} · #{n}</span>{badge(c, lab)}</span>
          <span style="font-size: var(--text-note); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{esc(title)}</span>
          <span style="display: flex; gap: 3px">{bar}</span>
          <span style="{T["dim"]}; {T["cap"]}">{where} · {text}</span>
        </li>'''


# ---------------------------------------------------------------- right: the selected run

def detail_head(key, badge_html, title, meta, actions=""):
    return f'''<header style="display: flex; flex-direction: column; gap: 6px; padding: 16px 20px 0">
          <span style="display: flex; align-items: center; gap: 8px"><span style="{T["mut"]}; font: 12px var(--font-mono)">{key}</span>{badge_html}<span style="flex: 1"></span>{actions}</span>
          <b style="font-size: 18px; line-height: 1.3">{esc(title)}</b>
          <span style="{T["dim"]}; {T["cap"]}; line-height: 1.5">{meta}</span>
        </header>'''


def tabs(active, live=True, pad="12px 20px 0"):
    def tab(label, on, extra=""):
        st = ("background: var(--color-field); color: var(--color-ink); box-shadow: 0 0 0 1px var(--color-border)" if on
              else f"background: none; {T['mut']}")
        return (f'<button role="tab" aria-selected="{"true" if on else "false"}" style="display: inline-flex; align-items: center; gap: 6px; border: 0; padding: 4px 14px; '
                f'border-radius: var(--radius-sm); font-family: var(--font-body); font-size: var(--text-body-sm); {st}">{label}{extra}</button>')
    dot = f'<span title="folgt live" style="display: block; width: 6px; height: 6px; border-radius: var(--radius-pill); background: {W}"></span>' if live else ""
    return (f'<div style="display: flex; padding: {pad}"><div role="tablist" aria-label="Ansicht des Laufs" style="display: inline-flex; padding: 2px; border-radius: var(--radius-md); '
            f'background: var(--color-surface-raised); border: 1px solid var(--color-border)">{tab(ic("list", 13) + "Ablauf", active == "ablauf")}{tab(ic("terminal", 13) + "Log", active == "log", dot)}</div></div>')


def now_card(title, sentence, doing=None, say=None, tone=None):
    border = f"1px solid {mix(tone, 45)}" if tone else "1px solid var(--color-border)"
    bg = mix(tone, 7, "var(--color-surface-raised)") if tone else "var(--color-surface-raised)"
    d = (f'<p style="display: flex; gap: 8px; margin: 0; padding: 9px 10px; border-radius: var(--radius-md); background: var(--color-field); {T["mut"]}; font-size: var(--text-body-sm); line-height: 1.45">'
         f'<span style="display: inline-flex; color: {W}; margin-top: 2px">{ic("terminal", 13)}</span><span><b style="color: var(--color-ink); font-weight: 600">Gerade:</b> {doing}</span></p>') if doing else ""
    s = (f'<div style="display: flex; flex-direction: column; gap: 4px; padding: 2px 0 0 10px; border-left: 2px solid var(--color-border)"><span style="{T["dim"]}; {T["cap"]}">{say[0]}</span>'
         f'<p style="margin: 0; font-size: var(--text-note); line-height: 1.5">{esc(say[1])}</p></div>') if say else ""
    return f'''<section aria-label="{title}" style="display: flex; flex-direction: column; gap: 10px; padding: 12px 14px; border: {border}; border-radius: var(--radius-lg); background: {bg}">
            <b style="font-size: var(--text-note)">{title}</b>
            <p style="margin: 0; {T["mut"]}; font-size: var(--text-note); line-height: 1.5">{sentence}</p>
            {d}{s}
          </section>'''


MARK = {
    "done": (f"background: {OK}; border: 1.5px solid {OK}; color: var(--color-surface)", "check"),
    "current": (f"background: {W}; border: 1.5px solid {W}; color: var(--color-surface)", "loader"),
    "waiting": (f"background: {Wa}; border: 1.5px solid {Wa}; color: var(--color-surface)", "hourglass"),
    "failed": (f"background: {mix(BAD, 16)}; border: 1.5px solid {BAD}; color: {BAD}", "x"),
    "skipped": (f"background: none; border: 1.5px dashed {OK}; color: {OK}", None),
    "todo": ("background: var(--color-sidebar); border: 1.5px solid var(--color-border); color: var(--color-ink-dim)", None),
    "unknown": ("background: var(--color-sidebar); border: 1.5px dashed var(--color-border); color: var(--color-ink-dim)", None),
}
STATE_TEXT = {"done": "erledigt", "current": "läuft", "waiting": "wartet auf dich", "failed": "fehlgeschlagen", "skipped": "übersprungen", "todo": "", "unknown": "ohne Angabe"}


def steps(rows, title="Schritte"):
    """rows: (label, state, detail or None, extra html or None)"""
    out = []
    for i, (label, st, detail, extra) in enumerate(rows):
        style, icn = MARK[st]
        inner = ic(icn, 12) if icn else ("–" if st == "skipped" else str(i + 1))
        last = i == len(rows) - 1
        line = "" if last else (f'<span aria-hidden="true" style="position: absolute; left: 10px; top: 26px; bottom: -6px; width: 2px; border-radius: 1px; '
                                f'background: {OK if st == "done" else "var(--color-border)"}"></span>')
        hot = st in ("current", "waiting", "failed")
        c = {"current": W, "waiting": Wa, "failed": BAD}.get(st)
        box = (f"padding: 8px 10px; margin: 2px -10px; border-radius: var(--radius-md); background: {mix(c, 10)}" if hot else "padding: 5px 0")
        lab_c = "var(--color-ink)" if st in ("done", "current", "waiting", "failed") else "var(--color-ink-muted)"
        stc = c or (OK if st == "done" else "var(--color-ink-dim)")
        det = f'<span style="{T["mut"]}; font-size: var(--text-body-sm); line-height: 1.45">{detail}</span>' if detail else ""
        out.append(f'''<li style="position: relative; display: flex; gap: 10px; {box}">
              {line}<span style="position: relative; z-index: 1; display: grid; place-items: center; box-sizing: border-box; width: 22px; height: 22px; flex: none; border-radius: var(--radius-pill); {style}; font-size: 11px; font-weight: 700">{inner}</span>
              <span style="display: flex; flex-direction: column; gap: 4px; flex: 1; min-width: 0; padding-top: 2px"><span style="display: flex; align-items: baseline; gap: 8px"><span style="color: {lab_c}; font-size: var(--text-note); font-weight: {"600" if hot else "400"}">{label}</span><span style="margin-left: auto; color: {stc}; {T["cap"]}; white-space: nowrap">{STATE_TEXT[st]}</span></span>{det}{extra or ""}</span>
            </li>''')
    return f'''<section aria-label="{title}" style="display: flex; flex-direction: column; gap: 6px; min-width: 0">
            {caption(title)}
            <ol style="display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 0 2px; list-style: none">{"".join(out)}</ol>
          </section>'''


KID = {
    "impl": (W, "hammer"), "review": (CY, "search"), "merged": (OK, None), "waiting": ("var(--color-ink-dim)", None),
    "failed": (BAD, None), "blocked": ("var(--color-ink-dim)", None),
}


def tickets(rows, title="Tickets", sub="Klick öffnet das Log"):
    """rows: (n, title, kind, label, reason, selected)"""
    out = []
    for n, t, kind, label, reason, sel in rows:
        c, i = KID[kind]
        work = kind in ("impl", "review")
        bg = (f"background: {mix(BR, 14)}; box-shadow: inset 0 0 0 1px var(--color-brand)" if sel else f"background: {mix(W, 8)}" if work else "")
        op = "; opacity: 0.6" if kind == "merged" else ""
        r = f'<span style="grid-column: 2 / 4; color: {BAD}; {T["cap"]}; line-height: 1.4">{esc(reason)}</span>' if reason else ""
        out.append(f'<li style="display: grid; grid-template-columns: 40px 1fr auto; align-items: center; gap: 2px 8px; padding: 7px 10px; border-radius: var(--radius-md); {bg}{op}">'
                   f'<span style="{T["dim"]}; font: 11px var(--font-mono)">#{n}</span><span style="font-size: var(--text-note); overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{esc(t)}</span>'
                   f'<span style="display: inline-flex; align-items: center; gap: 4px; padding: 1px 8px; border-radius: var(--radius-pill); background: {mix(c, 16)}; color: {c}; {T["cap"]}; white-space: nowrap">{ic(i, 11) if i else ""}{label}</span>{r}</li>')
    return f'''<section aria-label="{title}" style="display: flex; flex-direction: column; gap: 6px; min-width: 0">
            {caption(title, "")}
            <ul style="display: flex; flex-direction: column; gap: 2px; margin: 0; padding: 0; list-style: none">{"".join(out)}</ul>
            <span style="padding: 0 2px; {T["dim"]}; {T["cap"]}">{sub}</span>
          </section>'''


def banner(title, text, question=None, button="Antworten"):
    q = (f'<p style="display: flex; gap: 8px; margin: 0; padding: 9px 10px; border-radius: var(--radius-md); background: var(--color-field); font-size: var(--text-note); line-height: 1.45">'
         f'<span style="display: inline-flex; color: {Wa}; margin-top: 2px">{ic("message", 14)}</span><span>{esc(question)}</span></p>') if question else ""
    return f'''<section role="status" aria-label="Wartet auf dich" style="display: flex; flex-direction: column; gap: 10px; margin: 14px 20px 0; padding: 12px 14px; border: 1px solid {mix(Wa, 60)}; border-radius: var(--radius-lg); background: {mix(Wa, 10, "var(--color-surface-raised)")}">
          <span style="display: flex; align-items: center; gap: 10px"><span style="display: grid; place-items: center; width: 28px; height: 28px; flex: none; border-radius: var(--radius-pill); background: {mix(Wa, 20)}; color: {Wa}">{ic("bell", 15)}</span>
            <span style="display: flex; flex-direction: column; flex: 1; min-width: 0"><b style="font-size: var(--text-note)">{title}</b><span style="{T["mut"]}; font-size: var(--text-body-sm)">{text}</span></span>{btn("primary", button, "terminal")}</span>
          {q}
        </section>'''


LOG_LINES = [
    ("d", "10:52:01", "▶ implementer #421 · Code erzeugen und speichern"),
    ("n", "10:52:03", "Lese server/src/pairing.ts (212 Zeilen)"),
    ("n", "10:52:09", "Lese server/src/db/schema.ts"),
    ("n", "10:52:15", "Plan: Code mit crypto.randomInt erzeugen, 10 Min. gültig, in pairing_codes speichern"),
    ("t", "10:52:31", "$ bun test server/src/pairing.test.ts"),
    ("e", "10:52:34", "✗ pairing › erzeugt sechsstelligen Code  (expected 6, got 5)"),
    ("n", "10:52:34", "  1 Fehler · 7 bestanden"),
    ("n", "10:52:40", "Bearbeite server/src/pairing.ts: padStart(6, \"0\") für führende Nullen"),
    ("t", "10:52:58", "$ bun test server/src/pairing.test.ts"),
    ("o", "10:53:01", "✓ 8 bestanden"),
    ("n", "10:53:05", "Bearbeite server/src/routes/devices.ts: POST /devices/pair liest den Code"),
    ("t", "10:53:20", "$ bun run check-types"),
    ("o", "10:53:27", "✓ keine Fehler"),
    ("n", "10:53:30", "Schreibe server/src/pairing.ts"),
    ("n", "10:53:41", "Commit 3f2a9c1 „Pairing-Code erzeugen und speichern“"),
    ("n", "10:53:44", "Lese client/src/kasse/PairDialog.tsx"),
    ("n", "10:53:52", "Bearbeite client/src/kasse/PairDialog.tsx: Eingabe auf 6 Ziffern begrenzen"),
    ("t", "10:54:06", "$ bun test client/src/kasse"),
    ("o", "10:54:12", "✓ 24 bestanden"),
    ("n", "10:54:15", "schreibt server/src/pairing.ts"),
]


def terminal(files, lines, status, following=True, errors_only=False, jump=False, height=None, tools=True, compact=False):
    """files: (label, active, selected)"""
    chips = []
    for label, active, sel in files:
        st = ("background: var(--color-surface-raised); color: var(--color-ink); box-shadow: inset 0 0 0 1px var(--color-border)" if sel
              else f"background: none; {T['mut']}")
        dot = f'<span style="display: block; width: 6px; height: 6px; border-radius: var(--radius-pill); background: {W}"></span>' if active else ""
        chips.append(f'<button style="display: inline-flex; align-items: center; gap: 6px; flex: none; border: 0; padding: 3px 10px; border-radius: var(--radius-sm); font-family: var(--font-body); font-size: var(--text-body-sm); white-space: nowrap; {st}">{label}{dot}</button>')
    col = {"n": "var(--color-ink)", "d": "var(--color-ink-muted)", "t": CY, "e": BAD, "o": OK}
    rows = []
    for kind, time, text in lines:
        if errors_only and kind != "e":
            continue
        bg = f"; background: {mix(BAD, 12)}" if kind == "e" else ""
        rows.append(f'<span style="display: block; padding: 0 12px; color: {col[kind]}; white-space: pre-wrap{bg}">{esc(text)}</span>')
    if following:
        rows.append(f'<span style="display: block; width: 7px; height: 14px; margin: 3px 12px 0; background: {W}"></span>')
    jump_btn = (f'<button style="position: absolute; right: 14px; bottom: 12px; display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; border: 1px solid {mix(W, 60)}; border-radius: var(--radius-pill); '
                f'background: var(--color-surface-raised); color: {W}; font-family: var(--font-body); font-size: var(--text-body-sm); box-shadow: var(--shadow-overlay)">{ic("arrowDown", 13)}12 neue Zeilen · folgen</button>') if jump else ""
    follow = (f'<span style="display: inline-flex; align-items: center; gap: 6px; color: {W}; {T["cap"]}; white-space: nowrap"><span style="display: block; width: 7px; height: 7px; border-radius: var(--radius-pill); background: {W}; box-shadow: 0 0 0 3px {mix(W, 25)}"></span>folgt live</span>'
              if following else f'<span style="display: inline-flex; align-items: center; gap: 6px; {T["dim"]}; {T["cap"]}; white-space: nowrap">{status}</span>')
    toolrow = ""
    if tools:
        nf = (f'<button style="border: 1px solid {"var(--color-danger)" if errors_only else "var(--color-border)"}; padding: 3px 10px; border-radius: var(--radius-md); '
              f'background: {mix(BAD, 16) if errors_only else "var(--color-surface-raised)"}; color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-body-sm)">Nur Fehler</button>')
        search = (f'<span style="display: inline-flex; align-items: center; gap: 6px; box-sizing: border-box; width: {120 if compact else 170}px; padding: 3px 8px; border: 1px solid var(--color-border); border-radius: var(--radius-md); '
                  f'background: var(--color-field); {T["dim"]}; font-size: var(--text-body-sm)">{ic("search", 12)}Im Log suchen</span>')
        copy = (f'<button aria-label="Kopieren" style="display: grid; place-items: center; width: 26px; height: 26px; border: 0; border-radius: var(--radius-md); background: none; {T["mut"]}">'
                f'{ic("fileText", 14)}</button>')
        toolrow = f'{nf}{search}{copy}'
    h = f"height: {height}px; flex: none" if height else "flex: 1; min-height: 0"
    return f'''<section class="log" aria-label="Log" style="display: flex; flex-direction: column; {h}; border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-sidebar); overflow: hidden">
          <div style="display: flex; align-items: center; gap: 4px; padding: 6px 8px; border-bottom: 1px solid var(--color-border); overflow: hidden">{"".join(chips)}</div>
          <div style="position: relative; display: flex; flex-direction: column; flex: 1; min-height: 0; padding: 8px 0; overflow: hidden; font: 12px/1.65 var(--font-mono)">{"".join(rows)}{jump_btn}</div>
          <div style="display: flex; align-items: center; gap: 8px; padding: 6px 10px; border-top: 1px solid var(--color-border)">{follow}<span style="flex: 1; {T["dim"]}; {T["cap"]}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{status if following else ""}</span>{toolrow}</div>
        </section>'''


# ---------------------------------------------------------------- frames

RUNS_BAR = (f'<div class="runs-bar" style="display: flex; align-items: center; gap: 10px; box-sizing: border-box; padding: 7px 14px; border-bottom: 1px solid var(--color-border); flex: none">'
            f'{btn("ghost", "Laufplan", "chevLeft")}<span style="width: 1px; height: 16px; background: var(--color-border)"></span><b style="font-size: var(--text-subheading)">Läufe und Logs</b>'
            f'<span style="{T["dim"]}; {T["cap"]}">alle Maschinen und Projekte</span></div>')


def desktop(title, fid, left, right, running=2, waiting=1, light=False):
    ds = ' data-design-system="hollr-light"' if light else ""
    return f'''<main data-artboard="{title}"{ds} style="position: relative; display: flex; box-sizing: border-box; width: 1280px; height: 820px; overflow: hidden; background: var(--color-surface); color: var(--color-ink)" data-node-id="{fid}">
{SIDEBAR}
  <section class="view" style="display: flex; flex-direction: column; flex: 1; min-width: 0; min-height: 0; overflow: hidden">
    {VIEW_HEAD}
    <div class="sandcastle" style="display: flex; flex-direction: column; flex: 1; min-height: 0; background: var(--color-surface)">
    {sc_gen.topbar(waiting=waiting, running=running)}
    {RUNS_BAR}
    <div class="runs" style="display: flex; flex: 1; min-height: 0">
      <aside class="run-list" aria-label="Läufe je Maschine" style="display: flex; flex-direction: column; gap: 10px; box-sizing: border-box; width: 330px; flex: none; padding: 12px; border-right: 1px solid var(--color-border); overflow: hidden">
      {left}
      </aside>
      <section class="run-detail" aria-label="Gewählter Lauf" style="display: flex; flex-direction: column; flex: 1; min-width: 0; min-height: 0; overflow: hidden">
      {right}
      </section>
    </div>
    </div>
  </section>
</main>'''


S412 = ["m", "m", "m", "m", "r", "b", "q"]
S419 = ["m", "b", "q"]
S409 = ["m", "m", "b", "w", "q"]


def left_std(sel="412", grills_open=False, earlier_open=False, grill_sel=False):
    workr = machine("workr", "two",
                    run_card("running", "TENDR-412", "Pairing-Code erzeugen und an der Kasse eingeben", S412, 4, 7, "42 Min.", [("impl", 421), ("review", 422)], "Spur 1 · Runde 3", selected=sel == "412")
                    + run_card("running", "TENDR-419", "Klare Fehlermeldung bei abgelaufenem Code", S419, 1, 3, "8 Min.", [("impl", 446)], "Spur 2", selected=sel == "419"),
                    earlier=3, earlier_open=earlier_open,
                    earlier_rows=earlier_row(False, "TENDR-405", "Kassen-Login über PIN", "fehlgeschlagen · vor 2 Std. · 5/6 gemergt", selected=sel == "405")
                    + earlier_row(True, "TENDR-402", "Bon-Druck mit QR-Code", "beendet · gestern · PR #88")
                    + earlier_row(True, "TENDR-398", "Geräteliste filtern", "beendet · Mo. · PR #85"))
    mac = machine("mac-mini", "waiting",
                  run_card("waiting", "TENDR-409", "Bestellübersicht nach Status filtern", S409, 2, 5, "seit 6 Min.", question="Frage an #431: Filter in der URL merken oder pro Gerät speichern?", selected=sel == "409"))
    build = machine("build-01", "free", free_body("build-01"))
    g = grills(grill_row("TENDR-424", 474, "Kassen-Sperre bei falschem Code", "Grillen auf workr", "waiting", "Schritt 3/7", "ddwtttt", selected=grill_sel)
               + grill_row("TENDR-425", 475, "Offline-Kopplung", "Auto-Grillen auf mac-mini", "running", "Schritt 5/7", "ddddatt"), open_=grills_open)
    return workr + mac + build + g


META412 = ("tendr · TENDR-412-pairing-code · Claude Code · opus-4-5 · 3 parallel · gestartet heute, 10:10 · danach Testnotiz")
KIDS412 = [
    (421, "Code erzeugen und speichern", "impl", "Implementer · 6 Min.", None, False),
    (422, "Code-Eingabe im Kassendialog", "review", "Code-Review · 2 Min.", None, False),
    (425, "Gerät nach Kopplung umbenennen", "blocked", "wartet auf #421", None, False),
    (418, "Pairing-Tabelle anlegen (Migration)", "merged", "✓ gemergt", None, False),
    (417, "Geräte-Liste im Admin", "merged", "✓ gemergt", None, False),
    (415, "API: POST /devices/pair", "merged", "✓ gemergt", None, False),
    (420, "Ablaufzeit im Schema", "merged", "✓ gemergt", None, False),
]
LOOP_EXTRA = (f'<span style="display: flex; flex-direction: column; gap: 5px; margin-top: 2px">{segbar(S412)}'
              f'<span style="{T["mut"]}; {T["cap"]}">Ticket 5 von 7 · 4 gemergt · Runde 3</span></span>')
STEPS412 = [
    ("Start", "done", None, None),
    ("Vorprüfung", "done", None, None),
    ("Schleife: Ticket für Ticket", "current", "Planer, Implementer, Code-Review, Merge je Ticket", LOOP_EXTRA),
    ("Prüfungen", "todo", None, None),
    ("PR", "todo", None, None),
    ("Testserver", "todo", None, None),
    ("Bericht", "todo", None, None),
]


def head412(sess=True):
    return detail_head("TENDR-412", badge(W, "läuft auf workr · Spur 1"), "Pairing-Code erzeugen und an der Kasse eingeben", META412,
                       btn("secondary", "Sitzung öffnen", "terminal") if sess else "")


def ablauf(now, steps_html, kids_html, pad="14px 20px 20px"):
    return f'''<div style="display: flex; flex-direction: column; gap: 16px; flex: 1; min-height: 0; padding: {pad}; overflow: hidden">
          {now}
          <div style="display: grid; grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.25fr); gap: 24px; align-items: start">{steps_html}{kids_html}</div>
        </div>'''


def f_running(light=False):
    right = head412() + tabs("ablauf") + ablauf(
        now_card("Was passiert gerade", "Der Agent baut Ticket für Ticket: #421 wird gerade gebaut, #422 ist im Code-Review. Danach folgt #425, sobald #421 gemergt ist.",
                 "Implementer an #421 · Code-Review an #422 – schreibt <span style=\"font-family: var(--font-mono); font-size: 11.5px\">server/src/pairing.ts</span>"),
        steps(STEPS412), tickets(KIDS412))
    return right


def f_log():
    files = [("Planer", False, False), ("#421 Implementer", True, True), ("#422 Code-Review", True, False), ("#418 Implementer", False, False), ("#417 Implementer", False, False)]
    return head412() + tabs("log") + (
        f'<div style="display: flex; flex-direction: column; flex: 1; min-height: 0; padding: 12px 20px 16px">'
        f'{terminal(files, LOG_LINES, "1.284 Zeilen · zuletzt vor 2 s")}</div>')


def f_waiting():
    head = detail_head("TENDR-409", badge(Wa, "wartet auf dich · mac-mini"), "Bestellübersicht nach Status filtern",
                       "tendr · TENDR-409-filter · omp · gpt-5.1-codex · 2 parallel · gestartet heute, 10:21")
    kids = [
        (431, "Filter in der URL", "impl", "Implementer · 9 Min.", None, False),
        (432, "Leere Liste", "review", "Code-Review · 7 Min.", None, False),
        (433, "Tests", "waiting", "wartet", None, False),
        (429, "Status-Query im Backend", "merged", "✓ gemergt", None, False),
        (430, "Filter-Leiste", "merged", "✓ gemergt", None, False),
    ]
    st = [("Start", "done", None, None), ("Vorprüfung", "done", None, None),
          ("Schleife: Ticket für Ticket", "waiting", "Planer, Implementer, Code-Review, Merge je Ticket",
           f'<span style="display: flex; flex-direction: column; gap: 5px; margin-top: 2px">{segbar(S409)}<span style="{T["mut"]}; {T["cap"]}">Ticket 3 von 5 · 2 gemergt · Runde 2</span></span>'),
          ("Prüfungen", "todo", None, None), ("PR", "todo", None, None), ("Testserver", "todo", None, None), ("Bericht", "todo", None, None)]
    return (head + banner("Der Lauf wartet auf deine Antwort: Schleife: Ticket für Ticket", "Der Agent steht still, bis du in der Sitzung auf mac-mini antwortest.",
                          "Frage an #431: Filter in der URL merken oder pro Gerät speichern?")
            + tabs("ablauf", live=False) + ablauf(
                now_card("Was passiert gerade", "Der Agent baut Ticket für Ticket: #431 wird gerade gebaut, #432 ist im Code-Review. Danach folgt #433.",
                         "Implementer an #431 · Code-Review an #432"),
                steps(st), tickets(kids)))


def f_grill():
    head = detail_head("TENDR-424 · #474", badge(Wa, "wartet auf dich"), "Kassen-Sperre bei falschem Code",
                       "Grillen auf workr · gestartet 03.12.26, 09:12 · Schritt 3/7 · JIRA-Kommentar")
    st = [("Ticket gelesen", "done", None, None), ("Grill", "done", "3 Fragen beantwortet", None),
          ("JIRA-Kommentar", "waiting", "wartet auf Antworten an #474", None), ("Spec/ADR-PR", "todo", None, None),
          ("Entwürfe", "todo", None, None), ("Story &amp; Kinder", "todo", None, None), ("Bericht", "todo", None, None)]
    src = f'<p style="margin: 0; padding: 0 2px; {T["dim"]}; {T["cap"]}">Aus dem Ablauf-Log · workr · zuletzt vor 4 Min.</p>'
    return (head + banner("Der Grill wartet auf dich", "Antworte in der Sitzung auf workr – danach geht es weiter.", "wartet auf Antworten an #474")
            + f'''<div style="display: flex; flex-direction: column; gap: 16px; flex: 1; min-height: 0; padding: 14px 20px 20px; overflow: hidden">
          <div style="display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 24px; align-items: start">{steps(st, "Die 7 Schritte des Grills")}<div style="display: flex; flex-direction: column; gap: 8px">{caption("Zum Ticket")}
            <div style="display: flex; flex-direction: column; gap: 8px; padding: 12px; border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-surface-raised); font-size: var(--text-body-sm)">
              <span style="display: flex; justify-content: space-between"><span style="{T["mut"]}">Art</span><span>Grillen</span></span>
              <span style="display: flex; justify-content: space-between"><span style="{T["mut"]}">Grill-Issue</span><span>#474 · offen</span></span>
              <span style="display: flex; justify-content: space-between"><span style="{T["mut"]}">Story</span><span style="{T["dim"]}">noch keine</span></span>
              <span style="display: flex; justify-content: space-between"><span style="{T["mut"]}">Projekt</span><span>tendr</span></span>
            </div>{src}</div></div>
        </div>''')


def f_failed():
    head = detail_head("TENDR-405", badge(BAD, "fehlgeschlagen · vor 2 Std."), "Kassen-Login über PIN",
                       "tendr · TENDR-405-pin-login · Claude Code · opus-4-5 · 3 parallel · lief heute, 08:02–08:51 (49 Min.)", btn("secondary", "Sitzung öffnen", "terminal"))
    st = [("Start", "done", None, None), ("Vorprüfung", "done", None, None), ("Schleife: Ticket für Ticket", "done", "5 gemergt, 1 fehlgeschlagen (#396)", None),
          ("Prüfungen", "failed", "2 Tests rot: pin.test.ts, login.e2e.ts", None), ("PR", "todo", None, None), ("Testserver", "todo", None, None), ("Bericht", "todo", None, None)]
    kids = [
        (396, "PIN sperren nach 3 Fehlversuchen", "failed", "fehlgeschlagen", "Review abgelehnt: Sperre greift nicht nach Neustart", False),
        (391, "PIN-Feld im Login", "merged", "✓ gemergt", None, False),
        (392, "PIN-Hash in der DB", "merged", "✓ gemergt", None, False),
        (393, "PIN ändern im Profil", "merged", "✓ gemergt", None, False),
        (394, "API: POST /login/pin", "merged", "✓ gemergt", None, False),
        (395, "Hinweis bei falscher PIN", "merged", "✓ gemergt", None, False),
    ]
    return head + tabs("ablauf", live=False) + ablauf(
        now_card("So ist der Lauf verlaufen", "Der Lauf ist beendet: 5 gemergt, 1 fehlgeschlagen (#396). Prüfungen ist fehlgeschlagen: 2 Tests rot: pin.test.ts, login.e2e.ts.", tone=BAD),
        steps(st), tickets(kids, sub="Klick öffnet das Log des Tickets"))


def f_empty():
    left = (machine("workr", "free", free_body("workr"), earlier=3) + machine("mac-mini", "free", free_body("mac-mini"), earlier=1)
            + machine("build-01", "free", free_body("build-01")))
    right = f'''<div style="display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; flex: 1; padding: 40px; text-align: center">
          <span style="display: grid; place-items: center; width: 56px; height: 56px; border-radius: var(--radius-pill); background: var(--color-surface-raised); border: 1px solid var(--color-border); {T["mut"]}">{ic("server", 24)}</span>
          <b style="font-size: 17px">Gerade läuft nichts</b>
          <p style="margin: 0; max-width: 380px; {T["mut"]}; font-size: var(--text-note); line-height: 1.5">Zieh im Laufplan eine Story auf eine Maschine – frei sind workr, mac-mini und build-01. Frühere Läufe findest du links unter jeder Maschine.</p>
          {btn("primary", "Zum Laufplan", "arrowRight")}
        </div>'''
    return left, right


# ---------------------------------------------------------------- iPhone

def phone(title, fid, body, light=False, head=True):
    ds = ' data-design-system="hollr-light"' if light else ""
    sel = inst("select", "size=sm", "--text", "value=tendr")
    return f'''<main data-artboard="{title}"{ds} style="position: relative; display: flex; flex-direction: column; box-sizing: border-box; width: 390px; height: 844px; overflow: hidden; background: var(--color-surface); color: var(--color-ink)" data-node-id="{fid}">
  {IP_STATUS}
  {IP_NAV}
  <div class="sandcastle" style="display: flex; flex-direction: column; flex: 1; min-height: 0">
    {f'<div style="display: flex; align-items: center; gap: 8px; padding: 2px 16px 8px; flex: none">{sel}<span style="flex: 1"></span>{pill("working", "2 laufen")}{pill("waiting", "1 wartet")}</div>' if head else ""}
    {body}
  </div>
  {IP_TABS}
</main>'''


def f_phone_list():
    seg = inst("segmented", "style=ring", "--text", "first=Laufplan", "--text", "second=Tickets", "--text", "third=Versionen")
    tabs_row = (f'<div style="display: flex; align-items: center; gap: 8px; padding: 0 16px 8px; flex: none">{seg}<span style="flex: 1"></span>'
                f'<span style="display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border: 1px solid var(--color-border); border-radius: var(--radius-pill); {T["mut"]}; {T["cap"]}">'
                f'<span style="display: block; width: 7px; height: 7px; border-radius: var(--radius-pill); background: var(--color-ink-dim)"></span>Wächter aus</span></div>')
    bar = tabs_row + (f'<div style="display: flex; align-items: center; gap: 8px; padding: 4px 12px 8px; border-bottom: 1px solid var(--color-border); flex: none">'
           f'{btn("ghost", "Laufplan", "chevLeft")}<b style="font-size: 17px">Läufe und Logs</b></div>')
    body = left_std(sel=None)
    return bar + f'<div style="display: flex; flex-direction: column; gap: 10px; flex: 1; min-height: 0; padding: 12px 16px; overflow: hidden">{body}</div>'


def phone_detail(tab):
    bar = (f'<div style="display: flex; align-items: center; gap: 8px; padding: 4px 12px 0; flex: none">{btn("ghost", "Läufe", "chevLeft")}<span style="flex: 1"></span>'
           f'<span style="{T["dim"]}; {T["cap"]}">workr · Spur 1</span></div>')
    head = f'''<header style="display: flex; flex-direction: column; gap: 5px; padding: 6px 16px 0">
          <span style="display: flex; align-items: center; gap: 8px"><span style="{T["mut"]}; font: 12px var(--font-mono)">TENDR-412</span>{badge(W, "läuft auf workr · Spur 1")}</span>
          <b style="font-size: 18px; line-height: 1.3">Pairing-Code erzeugen und an der Kasse eingeben</b>
          <span style="{T["dim"]}; {T["cap"]}">tendr · TENDR-412-pairing-code · Claude Code · opus-4-5 · 3 parallel · gestartet heute, 10:10</span>
        </header>'''
    if tab == "ablauf":
        content = f'''<div style="display: flex; flex-direction: column; gap: 14px; flex: 1; min-height: 0; padding: 12px 16px; overflow: hidden">
          {now_card("Was passiert gerade", "#421 wird gerade gebaut, #422 ist im Code-Review. Danach folgt #425.", "Implementer an #421 – schreibt server/src/pairing.ts")}
          {steps(STEPS412[:5])}
        </div>'''
    else:
        files = [("#421 Implementer", True, True), ("#422 Code-Review", True, False), ("Planer", False, False)]
        content = (f'<div style="display: flex; flex-direction: column; flex: 1; min-height: 0; padding: 10px 12px 10px">'
                   f'{terminal(files, LOG_LINES[3:], "1.284 Zeilen", jump=True, following=False, compact=True)}</div>')
    foot = (f'<div style="display: flex; gap: 8px; padding: 10px 16px; border-top: 1px solid var(--color-border); flex: none">'
            f'{btn("secondary", "Sitzung öffnen", "terminal", size="md")}</div>')
    return bar + head + tabs(tab, pad="10px 16px 0") + content + foot


def page(title, frames):
    return f'''<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<title>{title}</title>
<link rel="stylesheet" href="../theme.css">
</head>
<body style="margin: 0; font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body); color: var(--color-ink); background: var(--color-surface)">
{frames}
</body>
</html>
'''


def main():
    el, er = f_empty()
    desk = "\n".join([
        desktop("Läufe · Lauf läuft", "lfrunning1", left_std("412"), f_running()),
        desktop("Läufe · Log folgt live", "lflogopen1", left_std("412"), f_log()),
        desktop("Läufe · Wartet auf dich", "lfwaiting1", left_std("409"), f_waiting()),
        desktop("Läufe · Grill", "lfgrill001", f'<div style="display: flex; flex-direction: column; gap: 10px; margin-top: -330px">{left_std(None, grills_open=True, grill_sel=True)}</div>', f_grill()),
        desktop("Läufe · Fehlgeschlagen", "lffailed01", left_std("405", earlier_open=True), f_failed()),
    ])
    desk2 = "\n".join([
        desktop("Läufe · Leer", "lfempty001", el, er, running=0, waiting=0),
        desktop("Läufe · Lauf läuft · hell", "lflight0001"[:10], left_std("412"), f_running(), light=True),
    ])
    ip = "\n".join([
        phone("iPhone · Läufe", "lfiplist01", f_phone_list()),
        phone("iPhone · Lauf", "lfipdetai1", phone_detail("ablauf"), head=False),
        phone("iPhone · Log", "lfiplog001", phone_detail("log"), head=False),
    ])
    open(f"{PROJ}/pages/sandcastle-laeufe.html", "w").write(page("Hollr · Sandcastle · Läufe und Logs", desk))
    open(f"{PROJ}/pages/sandcastle-laeufe-2.html", "w").write(page("Hollr · Sandcastle · Läufe und Logs · Leer und hell", desk2))
    open(f"{PROJ}/pages/sandcastle-laeufe-iphone.html", "w").write(page("Hollr · Sandcastle · Läufe und Logs · iPhone", ip))


if __name__ == "__main__":
    main()
