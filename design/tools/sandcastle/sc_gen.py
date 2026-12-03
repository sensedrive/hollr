"""Generator for the Sandcastle redesign pages (Recto project hollr-design)."""
import re
import subprocess

PROJ = "/Users/martin/projects/hollr/design"


def inst(*a):
    return subprocess.run(["/tmp/hollr-recto/instance.py", *a], capture_output=True, text=True, check=True).stdout.rstrip("\n")


def ic(d, s=14, w=2, extra=""):
    return (f'<svg width="{s}" height="{s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="{w}" '
            f'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex: none{extra}"><path d="{d}"/></svg>')


LOCK = "M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z"
GRIP = "M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01"
LINK = "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"
SLIDERS = "M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"
PLAY = "M7 4l13 8-13 8z"
PAUSE = "M6 4h4v16H6zM14 4h4v16h-4z"
GLOBE = "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20"
NOTE = "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5"
VIDEO = "M23 7l-7 5 7 5zM1 5h15v14H1z"
MSG = "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"
PLUS = "M12 5v14M5 12h14"
CHEVD = "m6 9 6 6 6-6"
CHEVR = "m9 18 6-6-6-6"
REFRESH = "M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6"
OFF = "M2 2l20 20M8.5 16.4a5 5 0 0 1 7 0M2 8.8a15 15 0 0 1 4.2-2.8M10.7 5.1A15 15 0 0 1 22 8.8M5 12.9a10 10 0 0 1 5.2-2.8M19 12.9a10 10 0 0 0-2.4-1.7M12 20h.01"
TOOL = "M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-.5-.5-2.5z"
TERM = "M4 17l6-6-6-6M12 19h8"
X = "M18 6 6 18M6 6l12 12"
CHECK = "M20 6 9 17l-5-5"
ARROW_R = "M5 12h14M13 5l7 7-7 7"
ARROW_D = "M12 5v14M5 13l7 7 7-7"
LOG = "M4 6h16M4 12h16M4 18h10"
MOVE = "M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"
CLOCK = "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2"

FLAG = {"server": (GLOBE, "Testserver"), "note": (NOTE, "Testnotiz"), "video": (VIDEO, "Video")}

ROLE = {"impl": ("🔨", "Implementer"), "review": ("🔍", "Code-Review"), "merge": ("🔀", "Merge")}


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;")


# ---------------------------------------------------------------- atoms

def keyline(key, kids=None, flags=(), extra=""):
    fl = "".join(f'<span title="{FLAG[f][1]}" style="display: inline-flex; color: var(--color-ink-dim)">{ic(FLAG[f][0], 12)}</span>' for f in flags)
    k = f'<span style="color: var(--color-ink-dim); font-size: var(--text-caption)">{kids} Kinder</span>' if kids else ""
    return (f'<span style="display: flex; align-items: center; gap: 6px; min-width: 0">'
            f'<span style="color: var(--color-ink-muted); font: 11px/1.3 var(--font-mono)">{key}</span>{k}'
            f'<span style="display: inline-flex; gap: 4px; margin-left: auto">{fl}</span>{extra}</span>')


def title(t, lines=2):
    return (f'<span style="display: block; overflow: hidden; color: var(--color-ink); font-size: var(--text-note); '
            f'line-height: var(--leading-note); font-weight: 500; max-height: {round(13 * 1.45 * lines)}px">{esc(t)}</span>')


def grip():
    return f'<span aria-label="Ziehen" style="display: inline-flex; color: var(--color-ink-dim); margin: 1px -2px 0 -4px">{ic(GRIP, 14, 2.6)}</span>'


def card(key, t, kids=None, flags=(), state="queued", ghost=False, style=""):
    """A planned story: grip, key line, title."""
    base = ("display: flex; gap: 8px; box-sizing: border-box; width: 100%; padding: 9px 10px; border-radius: var(--radius-row); "
            "background: var(--color-surface-raised); border: 1px solid var(--color-border)")
    if state == "placeholder":
        return (f'<div aria-hidden="true" style="box-sizing: border-box; width: 100%; height: 62px; border-radius: var(--radius-row); '
                f'border: 1px dashed var(--color-border); background: var(--color-wash){style}"></div>')
    if ghost:
        base += "; border-color: var(--color-brand); box-shadow: var(--shadow-overlay)"
    return (f'<article class="story" style="{base}{style}">{grip()}'
            f'<span style="display: flex; flex-direction: column; gap: 3px; flex: 1; min-width: 0">{keyline(key, kids, flags)}{title(t)}</span></article>')


def segbar(states):
    col = {"m": "var(--color-success)", "r": "var(--color-hue-cyan)", "b": "var(--color-status-working)", "q": "var(--color-border)", "w": "var(--color-status-waiting)"}
    segs = "".join(f'<span style="display: block; flex: 1; height: 4px; border-radius: 2px; background: {col[s]}"></span>' for s in states)
    return f'<span role="img" aria-label="Fortschritt der Kinder" style="display: flex; gap: 3px">{segs}</span>'


def rolepill(role, n):
    e, lab = ROLE[role]
    c = "var(--color-status-working)" if role == "impl" else "var(--color-hue-cyan)"
    return (f'<span title="{lab} an #{n}" style="display: inline-flex; align-items: center; gap: 3px; padding: 1px 7px; border-radius: var(--radius-pill); '
            f'background: color-mix(in srgb, {c} 16%, transparent); color: {c}; font-size: var(--text-caption); white-space: nowrap">{e} #{n}</span>')


def running_card(key, t, segs, merged, total, roles, since, round_text, flags=(), style=""):
    pills = "".join(rolepill(r, n) for r, n in roles)
    return f'''<article class="story running" style="display: flex; flex-direction: column; gap: 7px; box-sizing: border-box; width: 100%; padding: 10px 11px; border-radius: var(--radius-row); background: color-mix(in srgb, var(--color-status-working) 9%, var(--color-surface-raised)); border: 1px solid color-mix(in srgb, var(--color-status-working) 45%, transparent){style}">
          <span style="display: flex; align-items: center; gap: 6px; color: var(--color-status-working); font-size: var(--text-caption)"><span title="Läuft schon – bleibt an seinem Platz" style="display: inline-flex">{ic(LOCK, 12)}</span><span style="font-weight: 600">Läuft</span><span style="color: var(--color-ink-muted)">· {round_text}</span><span style="margin-left: auto; color: var(--color-ink-dim)">{since}</span></span>
          <span style="display: flex; flex-direction: column; gap: 3px">{keyline(key, None, flags)}{title(t)}</span>
          {segbar(segs)}
          <span style="display: flex; align-items: center; gap: 5px; flex-wrap: wrap"><span style="color: var(--color-ink-muted); font-size: var(--text-caption); margin-right: auto">{merged}/{total} gemergt</span>{pills}</span>
        </article>'''


def waiting_card(key, t, question, segs, merged, total, since):
    btn = inst("button", "variant=primary, size=sm", "--text", "label=Antworten", "--hide", "icon")
    return f'''<article class="story waiting" style="display: flex; flex-direction: column; gap: 7px; box-sizing: border-box; width: 100%; padding: 10px 11px; border-radius: var(--radius-row); background: color-mix(in srgb, var(--color-status-waiting) 9%, var(--color-surface-raised)); border: 1px solid color-mix(in srgb, var(--color-status-waiting) 55%, transparent)">
          <span style="display: flex; align-items: center; gap: 6px; color: var(--color-status-waiting); font-size: var(--text-caption)"><span style="display: inline-flex">{ic(LOCK, 12)}</span><span style="font-weight: 600">Wartet auf dich</span><span style="margin-left: auto; color: var(--color-ink-dim)">{since}</span></span>
          <span style="display: flex; flex-direction: column; gap: 3px">{keyline(key)}{title(t)}</span>
          {segbar(segs)}
          <span style="display: flex; gap: 7px; padding: 7px 8px; border-radius: var(--radius-md); background: var(--color-field); color: var(--color-ink); font-size: var(--text-body-sm); line-height: var(--leading-body-sm)"><span style="display: inline-flex; color: var(--color-status-waiting); margin-top: 1px">{ic(MSG, 13)}</span><span>{esc(question)}</span></span>
          <span style="display: flex; align-items: center; gap: 6px"><span style="color: var(--color-ink-muted); font-size: var(--text-caption); margin-right: auto">{merged}/{total} gemergt</span>{btn}</span>
        </article>'''


def group(cards_html, label="Zusammen · ein PR"):
    return (f'<div class="batch" style="display: flex; flex-direction: column; gap: 6px; box-sizing: border-box; width: 100%; padding: 6px; '
            f'border-radius: 12px; border: 1px dashed color-mix(in srgb, var(--color-brand) 55%, transparent); background: color-mix(in srgb, var(--color-brand) 5%, transparent)">'
            f'<span style="display: flex; align-items: center; gap: 5px; padding: 0 3px; color: var(--color-brand); font-size: var(--text-caption)">{ic(LINK, 12)}{label}</span>'
            f'{cards_html}</div>')


def step(n, body, state="queued"):
    """One step of a lane: number on the spine, then the card(s)."""
    ring = {
        "running": "background: var(--color-status-working); color: var(--color-on-brand); border: 1px solid var(--color-status-working)",
        "waiting": "background: var(--color-status-waiting); color: var(--color-on-brand); border: 1px solid var(--color-status-waiting)",
        "queued": "background: var(--color-sidebar); color: var(--color-ink-muted); border: 1px solid var(--color-border)",
        "drop": "background: var(--color-brand); color: var(--color-on-brand); border: 1px solid var(--color-brand)",
        "ghost": "background: var(--color-sidebar); color: var(--color-ink-dim); border: 1px dashed var(--color-border)",
    }[state]
    return (f'<li style="display: flex; gap: 8px; align-items: flex-start">'
            f'<span style="position: relative; z-index: 1; display: grid; place-items: center; box-sizing: border-box; width: 20px; height: 20px; flex: none; margin-top: 8px; '
            f'border-radius: var(--radius-pill); {ring}; font-size: 10.5px; font-weight: 700; font-variant-numeric: tabular-nums">{n}</span>'
            f'<div style="display: flex; flex-direction: column; flex: 1; min-width: 0">{body}</div></li>')


def dropline(text):
    return (f'<li aria-label="Einfügeposition" style="display: flex; align-items: center; gap: 8px; margin: -3px 0">'
            f'<span style="display: block; box-sizing: border-box; width: 20px; height: 20px; flex: none; border-radius: var(--radius-pill); border: 2px solid var(--color-brand); background: var(--color-sidebar)"></span>'
            f'<span style="display: block; flex: 1; height: 2px; border-radius: 1px; background: var(--color-brand)"></span>'
            f'<span style="color: var(--color-brand); font-size: var(--text-caption); font-weight: 600; white-space: nowrap">{text}</span></li>')


def dropzone(title_, sub, active=False, height=120):
    b = "2px dashed var(--color-brand)" if active else "1px dashed var(--color-border)"
    bg = "color-mix(in srgb, var(--color-brand) 8%, transparent)" if active else "none"
    c = "var(--color-brand)" if active else "var(--color-ink-muted)"
    return (f'<div class="dropzone" style="display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; box-sizing: border-box; '
            f'width: 100%; min-height: {height}px; padding: 14px; border-radius: var(--radius-row); border: {b}; background: {bg}; text-align: center">'
            f'<span style="display: inline-flex; color: {c}">{ic(ARROW_D if active else PLUS, 16)}</span>'
            f'<span style="color: {c}; font-size: var(--text-note); font-weight: 600">{title_}</span>'
            f'<span style="color: var(--color-ink-dim); font-size: var(--text-caption)">{sub}</span></div>')


STATE_LABEL = {
    "running": ("läuft", "var(--color-status-working)"),
    "waiting": ("wartet auf dich", "var(--color-status-waiting)"),
    "free": ("frei", "var(--color-live)"),
    "offline": ("offline", "var(--color-ink-dim)"),
    "setup": ("nicht eingerichtet", "var(--color-ink-dim)"),
    "busy": ("belegt", "var(--color-hue-blue)"),
}


def lane(name, state, config, steps_html, footer, highlight=False, dim=False, note=None):
    lab, col = STATE_LABEL[state]
    border = "1px solid var(--color-brand)" if highlight else "1px solid var(--color-border)"
    shadow = "; box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-brand) 22%, transparent)" if highlight else ""
    op = "; opacity: 0.55" if dim else ""
    gear = inst("icon-button", "state=default").replace(
        'd="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3"', f'd="{SLIDERS}"').replace(
        'aria-label="Suchen"', 'aria-label="Lauf einstellen"').replace("width: var(--size-control); height: var(--size-control)", "width: 26px; height: 26px")
    note_html = (f'<p style="margin: 0; padding: 0 12px 10px; color: var(--color-ink-muted); font-size: var(--text-caption); line-height: var(--leading-caption)">{note}</p>' if note else "")
    return f'''<section class="lane" aria-label="Maschine {name}" style="display: flex; flex-direction: column; box-sizing: border-box; width: 244px; flex: none; min-height: 0; border: {border}; border-radius: var(--radius-lg); background: var(--color-sidebar){shadow}{op}">
      <header style="display: flex; flex-direction: column; gap: 2px; padding: 10px 8px 9px 12px; border-bottom: 1px solid var(--color-border)">
        <span style="display: flex; align-items: center; gap: 7px">
          <span style="display: block; width: 8px; height: 8px; flex: none; border-radius: var(--radius-pill); background: {col}"></span>
          <b style="font-size: var(--text-subheading)">{name}</b>
          <span style="color: {col}; font-size: var(--text-caption); margin-left: auto">{lab}</span>
          {gear}
        </span>
        <span style="color: var(--color-ink-dim); font-size: var(--text-caption); padding-right: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{config}</span>
      </header>
      {note_html}
      <ol class="queue" style="position: relative; display: flex; flex-direction: column; gap: 8px; flex: 1; min-height: 0; margin: 0; padding: 10px 10px 10px 10px; list-style: none; overflow: hidden">
        <li aria-hidden="true" style="position: absolute; left: 19px; top: 18px; bottom: 18px; width: 1px; background: var(--color-border)"></li>
        {steps_html}
      </ol>
      <footer style="display: flex; align-items: center; gap: 8px; padding: 9px 10px; border-top: 1px solid var(--color-border)">{footer}</footer>
    </section>'''


def auto_toggle(on=True):
    t = inst("toggle", "state=on" if on else "state=off")
    return (f'<span style="display: flex; align-items: center; gap: 7px; margin-right: auto; color: var(--color-ink-muted); font-size: var(--text-caption)" '
            f'title="Nach einer Story sofort mit der nächsten weitermachen">{t}weiter</span>')


def btn(variant, label, icon=None, size="sm", disabled=False):
    h = inst("button", f"variant={variant}, size={size}", "--text", f"label={label}", *([] if icon else ["--hide", "icon"]))
    if icon:
        h = h.replace('d="M12 5v14M5 12h14"', f'd="{icon}"')
    if disabled:
        h = h.replace('style="display: inline-flex', 'disabled style="opacity: 0.45; display: inline-flex', 1)
    return h


def ready_column(cards, extra=""):
    body = "\n".join(f'<li style="display: flex">{c}</li>' for c in cards)
    folded = "".join(
        f'<button style="display: flex; align-items: center; gap: 6px; padding: 6px 4px; border: 0; background: none; color: var(--color-ink-muted); font-family: var(--font-body); font-size: var(--text-body-sm); text-align: left">{ic(CHEVR, 12)}<span>{lab}</span><span style="padding: 0 6px; border-radius: var(--radius-pill); background: var(--color-wash); color: var(--color-ink-dim); font: 11px var(--font-mono)">{n}</span></button>'
        for lab, n in (("Zu grillen", 2), ("Ohne Story", 3)))
    return f'''<section class="ready" aria-label="Bereit zum Bauen" style="display: flex; flex-direction: column; gap: 8px; box-sizing: border-box; width: 220px; flex: none; min-height: 0">
      <header style="display: flex; flex-direction: column; gap: 1px; padding: 10px 2px 2px">
        <span style="display: flex; align-items: baseline; gap: 6px"><b style="font-size: var(--text-subheading)">Bereit</b><span style="color: var(--color-ink-dim); font-size: var(--text-caption)">{len(cards)}</span></span>
        <span style="color: var(--color-ink-dim); font-size: var(--text-caption)">gegrillt, noch keiner Maschine zugeteilt</span>
      </header>
      <ul style="display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; list-style: none">
        {body}
      </ul>
      {extra}
      <div style="display: flex; flex-direction: column; margin-top: auto; padding-top: 6px; border-top: 1px solid var(--color-border)">{folded}</div>
    </section>'''


def topbar(waiting=1, running=2):
    seg = inst("segmented", "style=ring", "--text", "first=Laufplan", "--text", "second=Tickets", "--text", "third=Versionen")
    sel = inst("select", "size=sm", "--text", "value=tendr")
    pr = inst("pill", "tone=working", "--text", f"label={running} " + ("läuft" if running == 1 else "laufen")) if running else ""
    pw = inst("pill", "tone=waiting", "--text", f"label={waiting} wartet auf dich") if waiting else ""
    refresh = inst("icon-button", "state=default").replace('d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3"', f'd="{REFRESH}"').replace('aria-label="Suchen"', 'aria-label="Aktualisieren"')
    return f'''<div class="sc-bar" style="display: flex; align-items: center; gap: 10px; box-sizing: border-box; padding: 10px 14px; border-bottom: 1px solid var(--color-border); flex: none">
      {sel}
      {seg}
      <span style="flex: 1"></span>
      {pr}
      {pw}
      {refresh}
    </div>'''


def hint_row(text):
    return (f'<p style="display: flex; align-items: center; gap: 8px; margin: 0; padding: 8px 14px 0; color: var(--color-ink-dim); font-size: var(--text-caption)">'
            f'<span style="display: inline-flex">{ic(ARROW_R, 12)}</span>{text}</p>')
