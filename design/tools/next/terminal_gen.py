"""Hollr Next · Terminal frames → pages/next-terminal.html"""
import sys, re, random
sys.path.insert(0, "/tmp/hollr-next")
from next_kit import *  # noqa
import next_kit

# icons the kit v2 still lacks
ICONS.update({
    "square": "M3 3h18v18H3z",
    "map": "M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15",
    "corner": "M9 10l-5 5 5 5M20 4v7a4 4 0 0 1-4 4H4",
    "jump": "M7 17 17 7M7 7h10v10",
    "regex": "M17 3v10M12.67 5.5l8.66 5M12.67 10.5l8.66-5M9 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0z",
    "history": "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2",
})

DARK, LIGHT = "hollr-next", "hollr-next-light"
TERM_BG = {DARK: "var(--color-term-bg)", LIGHT: "var(--color-term-bg)"}

# ---------------------------------------------------------------- terminal text
# ANSI → tokens: syntax roles where the terminal colours code, status colours where it reports a result
C = {"r": "--color-danger", "g": "--color-success", "s": "--color-syntax-string", "y": "--color-hue-yellow", "o": "--color-syntax-number",
     "b": "--color-syntax-function", "m": "--color-syntax-keyword", "c": "--color-syntax-type", "p": "--color-hue-pink",
     "d": "--color-syntax-comment", "u": "--color-ink-muted", "w": "--color-ink", "a": "--color-brand"}
SEG = re.compile(r"‹([a-zA-Z*_]+)\|(.*?)›")


def ansi(s):
    out, pos = [], 0
    for m in SEG.finditer(s):
        out.append(esc(s[pos:m.start()]))
        codes, txt = m.group(1), esc(m.group(2))
        st = []
        for ch in codes:
            if ch in C:
                st.append(f"color: var({C[ch]})")
            elif ch == "*":
                st.append("font-weight: 700")
            elif ch == "_":
                st.append("text-decoration: underline")
            elif ch == "h":
                st.append("background: color-mix(in srgb, var(--color-hue-yellow) 30%, transparent); border-radius: 2px")
            elif ch == "H":
                st.append("background: var(--color-hue-yellow); color: #16130a; border-radius: 2px")
            elif ch == "i":
                st.append("background: var(--color-ink); color: var(--color-surface)")
        out.append(f'<span style="{"; ".join(st)}">{txt}</span>')
        pos = m.end()
    out.append(esc(s[pos:]))
    return "".join(out) or " "


def L(s="", bg=None, mark=None):
    """one terminal line; bg: 'add' | 'del' | 'ref' | 'cur'"""
    st = ""
    if bg == "add":
        st += "background: color-mix(in srgb, var(--color-diff-added) 10%, transparent)"
    elif bg == "del":
        st += "background: color-mix(in srgb, var(--color-diff-removed) 10%, transparent)"
    elif bg == "ref":
        st += "background: var(--color-accent); box-shadow: inset 2px 0 0 var(--color-brand); margin: 0 -16px; padding: 0 16px"
    elif bg == "cur":
        st += "background: var(--color-wash)"
    return f'<div style="{st}">{ansi(s)}</div>' if st else f'<div>{ansi(s)}</div>'


def lines(block, refs=()):
    out = []
    for n, raw in enumerate(block.strip("\n").split("\n")):
        bg = None
        if raw.startswith("+|"):
            bg, raw = "add", raw[2:]
        elif raw.startswith("-|"):
            bg, raw = "del", raw[2:]
        elif raw.startswith("@|"):
            bg, raw = "ref", raw[2:]
        out.append(L(raw, bg))
    return "".join(out)


def tbox(inner, tone="--color-border-strong", pad="8px 12px", extra=""):
    return (f'<div style="display: inline-block; margin: 2px 0 8px; padding: {pad}; border-radius: 8px; '
            f'box-shadow: inset 0 0 0 1px var({tone}); white-space: pre; {extra}">{inner}</div>')


# ---------------------------------------------------------------- small UI parts

def ibtn(icon, active=False, size=28, tone=None):
    bg = "background: var(--color-accent); color: var(--color-brand);" if active else f"color: var({tone or '--color-ink-muted'});"
    return (f'<span role="button" style="display: inline-flex; align-items: center; justify-content: center; width: {size}px; height: {size}px; '
            f'border-radius: var(--radius-sm); flex: none; {bg}">{ic(icon, 15)}</span>')


def seg(options, active, small=False):
    h = 26 if small else 30
    items = []
    for o in options:
        on = o == active
        st = ("background: var(--color-elevated); color: var(--color-ink); box-shadow: var(--shadow-card); font-weight: 600"
              if on else "color: var(--color-ink-muted); font-weight: 500")
        items.append(f'<span style="display: inline-flex; align-items: center; gap: 6px; height: {h - 6}px; padding: 0 12px; border-radius: var(--radius-pill); '
                     f'font-size: var(--text-body-sm); {st}">{o}</span>')
    return (f'<span style="display: inline-flex; align-items: center; height: {h}px; padding: 3px; box-sizing: border-box; border-radius: var(--radius-pill); '
            f'background: var(--color-field); flex: none">{"".join(items)}</span>')


def key(label, wide=False):
    return (f'<span style="display: inline-flex; align-items: center; justify-content: center; min-width: {34 if wide else 26}px; height: 26px; padding: 0 7px; '
            f'box-sizing: border-box; border-radius: 7px; background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border-strong), 0 1px 0 var(--color-border-strong); '
            f'color: var(--color-ink-muted); font: {"500 14px/1 var(--font-body)" if label in "←↑↓→⏎" else "600 11.5px/1 var(--font-mono)"}; flex: none">{label}</span>')


KEYS = ["Esc", "Tab", "⌃C", "↑", "↓", "←", "→", "⏎"]


def spinner(tone="--color-status-waiting", size=14):
    return (f'<span style="display: inline-block; flex: none; width: {size}px; height: {size}px; box-sizing: border-box; border-radius: 50%; '
            f'border: 2px solid color-mix(in srgb, var({tone}) 25%, transparent); border-top-color: var({tone}); border-right-color: var({tone})"></span>')


def crumbs(agent, title, status=None, space="hollr", hue="--color-hue-purple"):
    st = ""
    if status:
        st = pill(*status, with_dot=True)
    return (f'<span style="width: 3px; height: 14px; border-radius: 2px; background: var({hue})"></span>'
            f'<span style="color: var(--color-ink-muted)">{space}</span>{ic("chevron-right", 13)}'
            f'{badge(agent, 20)}<b style="color: var(--color-ink); font-weight: 600; white-space: nowrap">{title}</b>{st}')


def actions(chat_switch=True, panel=None):
    out = seg(["Chat", "Terminal"], "Terminal") if chat_switch else ""
    out += '<span style="width: 6px"></span>'
    out += ibtn("message", panel == "side", 32) + ibtn("git", False, 32) + ibtn("panel-right", False, 32) + ibtn("more", False, 32)
    return out


def tab(agent, title, tone, active=False, closable=True, group=None):
    st = ("background: var(--color-surface-raised); color: var(--color-ink); box-shadow: var(--shadow-card), inset 0 0 0 1px var(--color-border)"
          if active else "color: var(--color-ink-muted)")
    x = f'<span style="color: var(--color-ink-dim); display: inline-flex">{ic("x", 12)}</span>' if active and closable else ""
    return (f'<span style="display: inline-flex; align-items: center; gap: 8px; height: 30px; padding: 0 10px 0 6px; border-radius: var(--radius-md); '
            f'font-size: var(--text-body-sm); font-weight: {600 if active else 500}; white-space: nowrap; flex: none; {st}">'
            f'{badge(agent, 18)}{title}{dot(tone, 6, glow=active and tone in ("working", "waiting"))}{x}</span>')


def tabrow(tabs_html, layout="single", minimap=False, theme=DARK):
    right = (seg([ic("square", 13), ic("columns", 13)], ic("columns" if layout == "split" else "square", 13), small=True)
             + ibtn("map", minimap) + ibtn("search"))
    return (f'<div style="display: flex; align-items: center; gap: 4px; height: 44px; padding: 0 20px; flex: none">{tabs_html}'
            f'<span role="button" style="display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; color: var(--color-ink-dim)">{ic("plus", 15)}</span>'
            f'<span style="flex: 1"></span><span style="display: inline-flex; align-items: center; gap: 4px">{right}</span></div>')


def phead(agent, title, meta, status=None, right="", sub=""):
    st = pill(*status, with_dot=True) if status else ""
    return (f'<div style="display: flex; align-items: center; gap: 9px; height: 38px; padding: 0 8px 0 12px; flex: none; background: var(--color-sidebar); '
            f'box-shadow: 0 1px 0 var(--color-border)">{badge(agent, 20)}'
            f'<b style="font-size: var(--text-note); font-weight: 600; white-space: nowrap">{title}</b>'
            f'<span style="font: 11.5px/1 var(--font-mono); color: var(--color-ink-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0">{meta}</span>'
            f'{st}<span style="flex: 1"></span>{sub}{right}</div>')


def minimap(h, seed=3, view=(0.72, 0.16), marks=(), hits=(), errors=(), tip=None):
    rnd = random.Random(seed)
    paths = {"--color-ink-dim": [], "--color-success": [], "--color-hue-blue": [], "--color-danger": [], "--color-hue-yellow": [], "--color-ink-muted": []}
    y = 5.0
    while y < h - 4:
        if rnd.random() < 0.12:
            y += 3
            continue
        col = rnd.choices(list(paths), weights=[46, 10, 9, 3, 5, 27])[0]
        x = 6 + rnd.choice([0, 0, 0, 4, 8, 12])
        w = rnd.randint(6, 46)
        paths[col].append(f"M{x} {y:.0f}h{w}")
        y += 3
    svg = "".join(f'<path d="{"".join(p)}" style="stroke: var({c}); stroke-width: 1.7; opacity: 0.75"/>' for c, p in paths.items() if p)
    out = (f'<div style="position: relative; width: 76px; flex: none; background: color-mix(in srgb, var(--color-ink) 3%, transparent); '
           f'box-shadow: inset 1px 0 0 var(--color-border); overflow: hidden">'
           f'<svg width="76" height="{h}" viewBox="0 0 76 {h}" fill="none" aria-hidden="true" style="position: absolute; left: 0; top: 0">{svg}</svg>')
    vt, vh = view
    out += (f'<div style="position: absolute; left: 2px; right: 2px; top: {vt * h:.0f}px; height: {vh * h:.0f}px; border-radius: 4px; '
            f'background: color-mix(in srgb, var(--color-brand) 12%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-brand) 60%, transparent)"></div>')
    for t in errors:
        out += f'<div style="position: absolute; right: 0; width: 5px; top: {t * h:.0f}px; height: 4px; border-radius: 2px 0 0 2px; background: var(--color-danger)"></div>'
    for t in hits:
        out += f'<div style="position: absolute; right: 0; width: 9px; top: {t * h:.0f}px; height: 2px; background: var(--color-hue-yellow)"></div>'
    for t in marks:
        out += (f'<div style="position: absolute; left: 0; right: 0; top: {t * h:.0f}px; height: 3px; background: color-mix(in srgb, var(--color-status-waiting) 70%, transparent)"></div>')
    out += '</div>'
    return out


def pane(head, body, *, theme=DARK, mm="", glow="", focused=False, banner="", overlay="", dim=False, font=12.5, lh=19, style=""):
    ring = "inset 0 0 0 1px var(--color-border-strong)"
    if focused:
        ring = "inset 0 0 0 1px color-mix(in srgb, var(--color-brand) 70%, transparent), 0 0 0 3px var(--color-accent)"
    shadow = ", ".join(x for x in (ring, "var(--shadow-card)", glow) if x)
    dimst = "opacity: 0.42; filter: grayscale(1);" if dim else ""
    return (f'<div style="position: relative; display: flex; flex-direction: column; min-width: 0; min-height: 0; flex: 1; border-radius: var(--radius-lg); '
            f'background: {TERM_BG[theme]}; box-shadow: {shadow}; overflow: hidden; {style}">{head}{banner}'
            f'<div style="flex: 1; min-height: 0; display: flex">'
            f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: flex-end; overflow: hidden; padding: 10px 16px 12px; '
            f'font: {font}px/{lh}px var(--font-mono); white-space: pre; color: var(--color-ink); {dimst}">{body}</div>{mm}</div>{overlay}</div>')


def composer(placeholder, target=None, disabled=False, note="", keys=KEYS):
    tgt = ""
    if target:
        tgt = (f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 8px 0 4px; border-radius: var(--radius-pill); '
               f'background: var(--color-field); font-size: var(--text-body-sm); color: var(--color-ink-muted); flex: none">{badge(target[0], 20)}an {target[1]}{ic("chevron-down", 12)}</span>')
    ks = "".join(key(k, len(k) > 2) for k in keys)
    op = "opacity: 0.45;" if disabled else ""
    return (f'<div style="display: flex; align-items: center; gap: 10px; height: 52px; padding: 0 10px 0 14px; box-sizing: border-box; flex: none; '
            f'border-radius: var(--radius-composer); background: var(--color-elevated); box-shadow: var(--shadow-float), inset 0 0 0 1px var(--color-border)">'
            f'{tgt}<span style="font: 700 14px/1 var(--font-mono); color: var(--color-brand); {op}">›</span>'
            f'<span style="flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--color-ink-dim); font-size: var(--text-body)">{placeholder}</span>'
            f'{note}<span style="display: inline-flex; gap: 4px; {op}">{ks}</span>'
            f'<span style="width: 1px; height: 22px; background: var(--color-border-strong); margin: 0 2px"></span>'
            f'<span style="color: var(--color-ink-muted); display: inline-flex; {op}">{ic("mic", 17)}</span>'
            f'<span style="width: 32px; height: 32px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; flex: none; '
            f'background: {"var(--color-field)" if disabled else "var(--color-brand)"}; color: {"var(--color-ink-dim)" if disabled else "var(--color-on-brand)"}">{ic("send", 16, stroke=2.2)}</span></div>')


def stage(top, panes, bottom, gap=12):
    return (f'<div style="position: absolute; inset: 0; display: flex; flex-direction: column">{top}'
            f'<div style="flex: 1; min-height: 0; display: flex; gap: {gap}px; padding: 0 20px">{panes}</div>'
            f'<div style="padding: 12px 20px 16px; display: flex; flex-direction: column; gap: 10px; flex: none">{bottom}</div></div>')


# ---------------------------------------------------------------- content

CODEX_HEAD = ('<div style="display: inline-block; margin: 0 0 10px; padding: 8px 14px; border-radius: 8px; box-shadow: inset 0 0 0 1px var(--color-border-strong); white-space: pre">'
              + ansi("‹*w|>_ OpenAI Codex› ‹d|(v0.63.0)›") + "<br><br>"
              + ansi("‹d|model:›     gpt-5.1-codex high   ‹c|/model› ‹d|to change›") + "<br>"
              + ansi("‹d|directory:› ~/projects/hollr") + "</div>")

CODEX = """
‹d|›› Gleiche wartende Fragen zwischen Mac und iPhone ab: eine Antwort auf einem Gerät
  soll die Karte auf dem anderen sofort schließen.

‹d|•› Ich schaue mir an, wie die Inbox heute Zustände hält, und hänge den Abgleich an den
  bestehenden Event-Stream.

‹g|•› ‹*|Explored›
  ‹d|└› ‹c|Read› inbox.ts, events.ts, InboxView.svelte
    ‹c|Search› answeredAt ‹d|in› desktop/src

‹g|•› ‹*|Edited› desktop/src/lib/inbox/sync.ts ‹d|(›‹g|+41› ‹r|-6›‹d|)›
‹d|    18›  export function applyEvent(state: Inbox, ev: InboxEvent) {
+|‹d|    19› ‹g|+  if (ev.kind === "answered") {›
+|‹d|    20› ‹g|+    state.items = state.items.filter((i) => i.id !== ev.id);›
+|‹d|    21› ‹g|+    state.answeredOn[ev.id] = ev.device;›
+|‹d|    22› ‹g|+  }›
-|‹d|    23› ‹r|-  // TODO: answered events are ignored›

‹g|•› ‹*|Ran› ‹b|pnpm vitest run› src/lib/inbox
  ‹d|└› ‹g|✓› sync.test.ts ‹d|(9 tests) 48ms›
    ‹g|✓› inbox.test.ts ‹d|(14 tests) 61ms›
    ‹r|✗› badge.test.ts ‹d|(1 failed)›
      ‹r|AssertionError: expected 2 to be 1›

‹d|•› Der Badge zählt die beantwortete Frage noch mit. Ich nehme den Zähler aus demselben
  Zustand statt aus der Liste.

‹m*|•› ‹*|Working› ‹d|(1m 12s • esc to interrupt)›
"""

CODEX_TAIL = (
    '<div style="margin-top: 8px; padding: 5px 10px; margin-left: -10px; margin-right: -10px; border-radius: 6px; background: var(--color-wash); white-space: pre">'
    + ansi("‹a|›› ‹d|Ask Codex to do anything›") + '</div>'
    + L("  ‹d|⏎ send   ⇧⏎ newline   ^T transcript   ^C quit›                         ‹d|58% context left›"))


SHELL = """
‹g|martin@workr› ‹b|~/projects/hollr› ‹d|(main *3)› $ git pull --rebase
‹d|remote: Enumerating objects: 23, done.›
Updating 0d7e113..a3f9c21
Fast-forward
 desktop/src/lib/inbox/sync.ts          | 47 ‹g|+++++++++++›‹r|--›
 desktop/src/lib/usage/limits.ts        | 31 ‹g|++++++++›
 desktop/src/lib/pairing/‹h|expiry›.test.ts | 12 ‹g|+++›‹r|-›
 3 files changed, 84 insertions(+), 6 deletions(-)

‹g|martin@workr› ‹b|~/projects/hollr› ‹d|(main *3)› $ pnpm -C desktop test

 ‹*c| RUN › ‹c|v3.2.4› ‹d|/home/martin/projects/hollr/desktop›

 ‹g|✓› src/lib/inbox/sync.test.ts ‹d|(9 tests) 48ms›
 ‹g|✓› src/lib/inbox/inbox.test.ts ‹d|(14 tests) 61ms›
 ‹g|✓› src/lib/usage/limits.test.ts ‹d|(6 tests) 22ms›
 ‹r|✗› src/lib/pairing/‹h|expiry›.test.ts ‹d|>› läuft nach 10 Minuten ab
   ‹r*|AssertionError›‹r|: expected 'valid' to be 'expired'›
   ‹d|❯ src/lib/pairing/›‹h|expiry›‹d|.test.ts:31:24›

 ‹d|Test Files›  ‹r*|1 failed› ‹d||› ‹g|11 passed› ‹d|(12)›
      ‹d|Tests›  ‹r*|1 failed› ‹d||› ‹g|86 passed› ‹d|(87)›
   ‹d|Duration›  2.41s

‹g|martin@workr› ‹b|~/projects/hollr› ‹d|(main *3)› $ rg -n "‹H|expiry›" desktop/src
‹m|desktop/src/lib/pairing/code.ts›
‹g|14›:  return { code, ‹h|expiry›At: now + CODE_TTL_MS, used: false };
‹m|desktop/src/lib/pairing/redeem.ts›
‹g|22›:  if (Date.now() > pair.‹h|expiry›At) return "expired";
‹g|31›:  log.debug("‹h|expiry› check", { id: pair.id });

‹g|martin@workr› ‹b|~/projects/hollr› ‹d|(main *3)› $ git log --oneline -4
‹y|a3f9c21› ‹d|(›‹c*|HEAD -> ›‹g*|main›‹d|)› inbox: Antworten zwischen Geräten abgleichen
‹y|9be04d7› usage: Limits pro Modell auf dem Dashboard
‹y|51c2a80› pairing: Code nach 10 Minuten ungültig
‹y|0d7e113› ‹d|(›‹r|origin/main›‹d|)› recto: Export als PNG

‹g|martin@workr› ‹b|~/projects/hollr› ‹d|(main *3)› $ ‹i| ›
"""

OMP = """
‹o*|omp› ‹d|· claude-opus-4-5 · ~/projects/hollr · main›

‹o|❯› ‹d|Lies die Usage-API der Anbieter: was bekommen wir pro Modell?›
‹d|●› ‹d|Anthropic liefert used/limit je 5 h und Woche, OpenAI den Rest in %.›
‹d|  Beide geben resetAt mit. Details in docs/usage.md.›

‹o|❯› ‹*|Zeig auf dem Dashboard die Limits pro Modell: verbraucht, Rest, Reset-Zeit.›

‹d|●› Ich lese zuerst, woher die Limits kommen.

  ‹g|✓› ‹*|read›   desktop/src/lib/usage/limits.ts             ‹d|212 Zeilen›
  ‹g|✓› ‹*|grep›   resetAt in desktop/src                      ‹d|6 Treffer›

‹d|●› Die Limits kommen pro Anbieter; ich normalisiere sie auf used/limit/resetAt
  und zeichne pro Modell einen Balken.

  ‹g|✓› ‹*|write›  desktop/src/lib/components/LimitBar.svelte  ‹g|+88›
  ‹g|✓› ‹*|edit›   desktop/src/lib/views/Dashboard.svelte      ‹g|+24› ‹r|−9›
  ‹g|✓› ‹*|bash›   pnpm -C desktop check                       ‹d|0 Fehler · 2,1 s›

@|‹d|●› Beim Reset liefert die API kurz ‹c|used: 0› und ‹c|limit: 0›; LimitBar rechnet
@|  dann 0/0 und zeichnet den Balken voll. Ich prüfe das im Test nach.

  ‹*|TODO› ‹d|· Limits 3/5›
  ‹g|☑› ‹d|Limits normalisieren›
  ‹g|☑› ‹d|LimitBar zeichnen›
  ‹g|☑› ‹d|Dashboard einhängen›
  ‹m|◐› ‹*|Reset-Fall abfangen›
  ‹d|☐› Farben nach Rest

‹m|⣾› ‹m|Reset-Fall abfangen› ‹d|· esc zum Unterbrechen›                         ‹d|2m 04s›
‹o|❯› ‹i| ›
‹d|claude-opus-4-5 · 42 % Kontext · $1.84 · main *3 ↑1›
"""

ZSH_SPLIT = """
‹g|martin@workr› ‹b|~/p/hollr› $ git switch -c inbox-sync
‹d|Switched to a new branch 'inbox-sync'›

‹g|martin@workr› ‹b|~/p/hollr› $ git status --short
 ‹r|M› desktop/src/lib/inbox/sync.ts
 ‹r|M› desktop/src/lib/inbox/badge.ts
‹r|??› desktop/src/lib/inbox/sync.test.ts

‹g|martin@workr› ‹b|~/p/hollr› $ pnpm -C desktop vitest --watch
 ‹*c| DEV › ‹c|v3.2.4› ‹d|desktop›

 ‹g|✓› inbox/sync.test.ts ‹d|(9) 48ms›
 ‹g|✓› inbox/inbox.test.ts ‹d|(14) 61ms›
 ‹r|✗› inbox/badge.test.ts ‹d|(3)›
   ‹r|✗› zählt nur offene Fragen
     ‹r|AssertionError: expected 2 to be 1›
     ‹d|❯ badge.test.ts:18:31›

 ‹d|Tests›  ‹r*|1 failed› ‹d||› ‹g|25 passed›
 ‹d|Watching for file changes …›

 ‹*y| RERUN › ‹d|src/lib/inbox/badge.ts›

 ‹g|✓› inbox/sync.test.ts ‹d|(9) 47ms›
 ‹g|✓› inbox/inbox.test.ts ‹d|(14) 60ms›
 ‹g|✓› inbox/badge.test.ts ‹d|(3) 9ms›

 ‹d|Test Files›  ‹g*|3 passed› ‹d|(3)›
      ‹d|Tests›  ‹g*|26 passed› ‹d|(26)›
   ‹d|Duration›  1.12s

 ‹*g| PASS › ‹d|Waiting for file changes …›
 ‹d|press› ‹*|h› ‹d|to show help, press› ‹*|q› ‹d|to quit›
"""

CODEX_SPLIT = """
‹*w|>_ OpenAI Codex› ‹d|(v0.63.0)›
‹d|  model: gpt-5.1-codex high · ~/projects/hollr›

‹d|›› Antworten zwischen Mac und iPhone abgleichen.

‹g|•› ‹*|Explored›
  ‹d|└› ‹c|Read› inbox.ts, events.ts
    ‹c|Search› answeredAt ‹d|in› desktop/src

‹g|•› ‹*|Edited› sync.ts ‹d|(›‹g|+41› ‹r|-6›‹d|)›
+|‹d| 19› ‹g|+ if (ev.kind === "answered") {›
+|‹d| 20› ‹g|+   state.items = state.items.filter(›
+|‹d| 21› ‹g|+     (i) => i.id !== ev.id);›
+|‹d| 22› ‹g|+   state.answeredOn[ev.id] = ev.device;›
+|‹d| 23› ‹g|+ }›

‹g|•› ‹*|Ran› ‹b|pnpm vitest run› src/lib/inbox
  ‹d|└› ‹r|✗› badge.test.ts ‹d|(1 failed)›

‹d|•› Der Badge zählt die beantwortete Frage
  noch mit. Ich nehme den Zähler aus dem
  Zustand statt aus der Liste.

‹g|•› ‹*|Edited› badge.ts ‹d|(›‹g|+6› ‹r|-4›‹d|)›
-|‹d|  7› ‹r|- return items.length;›
+|‹d|  7› ‹g|+ return items.filter((i) =>›
+|‹d|  8› ‹g|+   !state.answeredOn[i.id]).length;›

‹d|•› Watch-Lauf rechts ist grün: 26 von 26.
  Soll ich committen?

‹m*|•› ‹*|Working› ‹d|(2m 40s • esc to interrupt)›
"""

CC = """
‹*|>› Exportiere die Recto-Seiten als PNG nach docs/screens, ein Bild pro Frame.

‹w|⏺› Ich nutze get_picture aus dem Recto-MCP und schreibe ein Bild pro Frame.

‹g|⏺› ‹*|Read›(scripts/export.ts)
  ‹d|⎿  Read 64 lines›

‹g|⏺› ‹*|Update›(scripts/export.ts)
  ‹d|⎿  Updated› ‹*|scripts/export.ts› ‹d|with› ‹g|18 additions› ‹d|and› ‹r|3 removals›
+|‹d|      31› ‹g|+  for (const frame of await listFrames(page)) {›
+|‹d|      32› ‹g|+    const png = await mcp("get_picture", { file: page, node: frame.id });›
+|‹d|      33› ‹g|+    await writeFile(`${out}/${slug(frame.title)}.png`, png);›
+|‹d|      34› ‹g|+  }›
-|‹d|      35› ‹r|-  await writeFile(`${out}/${slug(page)}.png`, await shot(page));›

‹o|⏺› ‹*|Bash›(rm -rf docs/screens && mkdir -p docs/screens)
  ‹d|⎿  Wartet auf Erlaubnis …›
"""


def cc_box():
    return ('<div style="margin: 8px 0 0; padding: 10px 14px; border-radius: 8px; box-shadow: inset 0 0 0 1px var(--color-status-waiting); white-space: pre">'
            + ansi("‹o*|Bash command›") + "<br><br>"
            + ansi("  rm -rf docs/screens && mkdir -p docs/screens") + "<br>"
            + ansi("  ‹d|Alte Exporte löschen und Ordner neu anlegen›") + "<br><br>"
            + ansi("Do you want to proceed?") + "<br>"
            + ansi("‹a*|❯ 1. Yes›") + "<br>"
            + ansi("  2. Yes, and don't ask again for ‹*|rm› commands in ‹*|~/projects/hollr›") + "<br>"
            + ansi("  3. No, and tell Claude what to do differently ‹d|(esc)›") + "</div>")


CC_HEAD = ('<div style="display: inline-block; margin: 0 0 10px; padding: 8px 14px; border-radius: 8px; box-shadow: inset 0 0 0 1px var(--color-agent-claude); white-space: pre">'
           + ansi("‹p|✻› ‹*|Welcome to Claude Code!›") + "<br><br>"
           + ansi("  ‹d|cwd: /home/martin/projects/hollr›") + "</div>")


# ---------------------------------------------------------------- frames
frames = []
pane_icons = ibtn("search") + ibtn("map") + ibtn("maximize")
TABS = lambda act, split=False: (
    tab("codex", "Inbox-Sync", "working", act == "codex")
    + tab("omp", "Dashboard-Limits", "working", act == "omp")
    + tab("claude", "Recto-Export", "waiting", act == "claude")
    + tab("shell", "zsh", "idle", act == "shell"))

# 1 · Codex
f1 = stage(
    tabrow(TABS("codex")),
    pane(phead("codex", "Codex", "gpt-5.1-codex · workr:~/projects/hollr", ("arbeitet · 1m 12s", "working"), pane_icons),
         CODEX_HEAD + lines(CODEX) + CODEX_TAIL, glow="var(--glow-working)"),
    composer("Nachricht an Codex …"))
frames.append(desktop("Terminal · Codex", f1, nav="space", space="hollr", session="Inbox-Sync",
                      crumbs=crumbs("codex", "Inbox-Sync", ("arbeitet", "working")), actions=actions()))

# 2 · Shell with minimap + scrollback search
search = (f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 6px 0 9px; margin-right: 4px; border-radius: var(--radius-sm); '
          f'background: var(--color-field); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-brand) 60%, transparent), 0 0 0 3px var(--color-accent); font-size: var(--text-body-sm)">'
          f'{ic("search", 13, "var(--color-ink-dim)")}<span style="font-family: var(--font-mono); width: 120px">expiry</span>'
          f'<span style="color: var(--color-ink-dim); font-variant-numeric: tabular-nums">3 / 7</span>{ibtn("arrow-up", size=22)}{ibtn("arrow-down", size=22)}</span>')
tip = ('<div style="position: absolute; right: 86px; top: 268px; display: grid; gap: 2px; padding: 8px 10px; border-radius: var(--radius-row); background: var(--color-elevated); '
       'box-shadow: var(--shadow-menu), inset 0 0 0 1px var(--color-border); font-size: var(--text-body-sm); white-space: nowrap">'
       f'<span style="display: inline-flex; align-items: center; gap: 6px; font-weight: 600">{ic("bookmark", 13, "var(--color-status-waiting)")}Notiz · Pairing-Test rot</span>'
       '<span style="color: var(--color-ink-dim); font-size: 11px">14:09 · Klick springt hin · Rechtsklick setzt Notiz</span></div>')
legend = ('<div style="position: absolute; right: 86px; bottom: 12px; display: flex; gap: 12px; padding: 5px 10px; border-radius: var(--radius-pill); background: var(--color-elevated); '
          'box-shadow: var(--shadow-menu); font-size: 11px; color: var(--color-ink-muted)">'
          '<span style="display: inline-flex; align-items: center; gap: 5px"><span style="width: 8px; height: 3px; background: var(--color-status-waiting)"></span>Notizen 2</span>'
          '<span style="display: inline-flex; align-items: center; gap: 5px"><span style="width: 8px; height: 3px; background: var(--color-danger)"></span>Fehler 3</span>'
          '<span style="display: inline-flex; align-items: center; gap: 5px"><span style="width: 8px; height: 3px; background: var(--color-hue-yellow)"></span>Treffer 7</span>'
          '<span style="color: var(--color-ink-dim)">4 812 Zeilen</span></div>')
mm2 = minimap(540, seed=7, view=(0.77, 0.23), marks=(0.12, 0.47), hits=(0.08, 0.31, 0.33, 0.74, 0.80, 0.82, 0.84), errors=(0.27, 0.55, 0.76))
f2 = stage(
    tabrow(TABS("shell"), minimap=True),
    pane(phead("shell", "zsh", "workr:~/projects/hollr", None, ibtn("map", True) + ibtn("maximize"), sub=search),
         lines(SHELL), mm=mm2, overlay=tip + legend),
    composer("Nachricht an zsh …"))
frames.append(desktop("Terminal · Shell mit Minimap", f2, nav="space", space="hollr",
                      crumbs=crumbs("shell", "zsh", ("bereit", "idle")), actions=actions(False)))

# 3 · Nebenchat open (right panel)
def bubble_user(t):
    return (f'<div style="align-self: flex-end; max-width: 270px; padding: 9px 12px; border-radius: 16px 16px 4px 16px; background: var(--color-accent); '
            f'font-size: var(--text-note); line-height: 1.45">{t}</div>')


def code(t):
    return (f'<code style="font: 12px/1 var(--font-mono); padding: 1px 5px; border-radius: 5px; background: var(--color-field); '
            f'box-shadow: inset 0 0 0 1px var(--color-border)">{t}</code>')


side_list = "".join(
    f'<div style="display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 8px; border-radius: var(--radius-md); font-size: var(--text-body-sm); '
    f'{"background: var(--color-wash); color: var(--color-ink); font-weight: 600" if a else "color: var(--color-ink-muted)"}">'
    f'{dot(t, 6)}<span style="flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{n}</span>'
    f'<span style="color: var(--color-ink-dim); font-size: 11px">{tm}</span></div>'
    for n, t, tm, a in [("Warum springt der Balken beim Reset?", "result", "14:11", True),
                        ("Welche Limits liefert die Codex-API?", "idle", "13:52", False),
                        ("Freie Nachfrage", "idle", "13:40", False)])
side = (
    '<div style="display: flex; flex-direction: column; height: 100%">'
    '<div style="display: flex; align-items: center; gap: 2px; height: 44px; padding: 0 10px 0 12px; flex: none">'
    f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border-radius: var(--radius-sm); background: var(--color-accent); '
    f'color: var(--color-brand); font-size: var(--text-body-sm); font-weight: 600">{ic("message", 14)}Nebenchats</span>'
    f'{ibtn("git")}{ibtn("file")}{ibtn("globe")}{ibtn("info")}<span style="flex: 1"></span>{ibtn("x")}</div>'
    '<div style="padding: 4px 12px 10px; flex: none">'
    f'<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px">'
    f'<span style="font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; color: var(--color-ink-dim)">Zu dieser Sitzung · 3</span>'
    f'<span style="display: inline-flex; align-items: center; gap: 5px; color: var(--color-brand); font-size: var(--text-body-sm); font-weight: 500">{ic("plus", 13)}Neue Frage</span></div>'
    f'{side_list}</div>'
    '<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; flex-direction: column; gap: 12px; padding: 14px 16px; '
    'background: var(--color-surface); margin: 0 8px; border-radius: var(--radius-lg) var(--radius-lg) 0 0">'
    f'<div style="display: flex; align-items: center; gap: 7px; font-size: 11px; color: var(--color-ink-dim)">{badge("claude", 18)}'
    '<span><b style="color: var(--color-ink-muted); font-weight: 600">claude-opus-4-5</b> · liest omp mit · stört die Sitzung nicht</span></div>'
    + bubble_user("Warum springt der Balken kurz auf 100 %, wenn das Limit zurückgesetzt wird?")
    + '<div style="display: grid; gap: 10px; font-size: var(--text-note); line-height: 1.55; color: var(--color-ink)">'
    f'<p style="margin: 0">Beim Reset kommt erst {code("used: 0")} mit {code("limit: 0")}, das echte Limit eine Sekunde später. '
    f'{code("LimitBar")} teilt 0 durch 0 und zeichnet „voll“.</p>'
    f'<div style="display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: var(--radius-row); background: var(--color-surface-raised); box-shadow: var(--shadow-card); font-size: var(--text-body-sm)">'
    f'<span style="width: 3px; align-self: stretch; border-radius: 2px; background: var(--color-brand)"></span>'
    f'<span style="flex: 1; color: var(--color-ink-muted)">omp sieht es auch – Zeile 214 im Terminal</span>'
    f'<span style="display: inline-flex; align-items: center; gap: 4px; color: var(--color-brand); font-weight: 500">Zeigen{ic("jump", 13)}</span></div>'
    f'<p style="margin: 0">Abhilfe: {code("limit === 0")} als „unbekannt“ zeichnen (grauer Balken, „wird aktualisiert“), statt als voll.</p>'
    f'<div style="display: flex; gap: 6px">{btn("An omp übergeben", "primary", "send", True)}{btn("Kopieren", "ghost", "copy", True)}</div></div>'
    '<span style="flex: 1"></span></div>'
    '<div style="padding: 0 8px 12px; background: transparent; flex: none">'
    '<div style="display: flex; align-items: center; gap: 8px; height: 46px; padding: 0 8px 0 14px; border-radius: var(--radius-composer); background: var(--color-elevated); '
    'box-shadow: var(--shadow-float), inset 0 0 0 1px var(--color-border)">'
    '<span style="flex: 1; color: var(--color-ink-dim); font-size: var(--text-note)">Nachricht an Nebenchat …</span>'
    f'<span style="color: var(--color-ink-muted); display: inline-flex">{ic("mic", 16)}</span>'
    f'<span style="width: 30px; height: 30px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; background: var(--color-brand); color: var(--color-on-brand)">{ic("send", 15, stroke=2.2)}</span>'
    '</div></div></div>')
f3 = stage(
    tabrow(tab("codex", "Inbox-Sync", "working") + tab("omp", "Dashboard-Limits", "working", True) + tab("shell", "zsh", "idle")),
    pane(phead("omp", "omp", "claude-opus-4-5 · workr:~/projects/hollr", ("arbeitet · 2m 04s", "working"), ibtn("map") + ibtn("maximize")),
         lines(OMP)),
    composer("Nachricht an omp …", keys=["Esc", "Tab", "⌃C", "↑", "↓"]))
frames.append(desktop("Terminal · Nebenchat offen", f3, nav="space", space="hollr", session="Dashboard-Limits", inspector=side,
                      crumbs=crumbs("omp", "Dashboard-Limits"), actions=actions(True, "side")))

# 4 · Split
split_note = ('<span style="font-size: 11px; color: var(--color-ink-dim); white-space: nowrap">Klick auf ein Pane wählt das Ziel</span>')
grp = ('<span style="display: inline-flex; align-items: center; gap: 2px; padding: 2px; border-radius: 12px; background: var(--color-surface-raised); '
       'box-shadow: var(--shadow-card), inset 0 0 0 1px var(--color-border)">'
       + tab("codex", "Inbox-Sync", "working", True, False).replace("box-shadow: var(--shadow-card), inset 0 0 0 1px var(--color-border)", "box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-brand) 55%, transparent)")
       + f'<span style="color: var(--color-ink-dim); display: inline-flex">{ic("columns", 12)}</span>'
       + tab("shell", "zsh · watch", "live", False).replace("color: var(--color-ink-muted)", "color: var(--color-ink)") + '</span>')
f4 = stage(
    tabrow(grp + tab("omp", "Dashboard-Limits", "working") + tab("claude", "Recto-Export", "waiting"), layout="split"),
    pane(phead("codex", "Codex", "gpt-5.1-codex", ("arbeitet", "working"), ibtn("maximize")), lines(CODEX_SPLIT), focused=True, font=12, lh=18)
    + '<span style="align-self: center; width: 4px; height: 40px; border-radius: 2px; background: var(--color-border-strong); flex: none"></span>'
    + pane(phead("shell", "zsh", "vitest --watch", ("grün · 26/26", "success"), ibtn("maximize")), lines(ZSH_SPLIT), font=12, lh=18),
    composer("Nachricht an Codex …", target=("codex", "Codex"), note=split_note, keys=["Esc", "Tab", "⌃C", "↑", "↓"]), gap=6)
frames.append(desktop("Terminal · Split", f4, nav="space", space="hollr", session="Inbox-Sync",
                      crumbs=crumbs("codex", "Inbox-Sync", ("arbeitet", "working")), actions=actions()))

# 5 · connection lost
SHELL_LOST = SHELL.replace("$ ‹i| ›", "$ pnpm -C desktop dev") + """
 ‹g|VITE› ‹d|v6.0.3  ready in 812 ms›
 ‹g|➜›  ‹*|Local›:   ‹c|http://localhost:5173/›
"""
cut = ('<div style="display: flex; align-items: center; gap: 10px; margin: 10px 0 2px; font: 600 11px/1 var(--font-body); color: var(--color-danger); letter-spacing: 0.3px">'
       '<span style="flex: 1; height: 1px; background: color-mix(in srgb, var(--color-danger) 45%, transparent)"></span>getrennt um 14:32:07'
       '<span style="flex: 1; height: 1px; background: color-mix(in srgb, var(--color-danger) 45%, transparent)"></span></div>')
banner_lost = (
    '<div style="display: flex; align-items: center; gap: 12px; margin: 10px 10px 0; padding: 12px 12px 12px 14px; border-radius: var(--radius-row); flex: none; '
    'background: color-mix(in srgb, var(--color-danger) 12%, var(--color-surface-raised)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-danger) 35%, transparent)">'
    f'<span style="width: 34px; height: 34px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; flex: none; '
    f'background: color-mix(in srgb, var(--color-danger) 18%, transparent); color: var(--color-danger)">{ic("wifi-off", 17)}</span>'
    '<span style="flex: 1; display: grid; gap: 2px; min-width: 0"><b style="font-size: var(--text-subheading); font-weight: 600">Verbindung zu workr verloren</b>'
    '<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">Seit 14:32 · die Shell läuft in herdr weiter, nichts geht verloren. Der Verlauf bleibt lesbar.</span></span>'
    f'{btn("Diagnose", "ghost", "gauge", True)}{btn("Neu verbinden", "primary", "refresh")}</div>')
f5 = stage(
    tabrow(tab("codex", "Inbox-Sync", "idle") + tab("omp", "Dashboard-Limits", "idle") + tab("shell", "zsh", "danger", True)),
    pane(phead("shell", "zsh", "workr:~/projects/hollr", ("getrennt", "danger"), ibtn("map") + ibtn("maximize")),
         f'<div style="opacity: 0.55; filter: grayscale(0.7)">{lines(SHELL_LOST)}</div>' + cut, banner=banner_lost),
    composer("Offline – Eingabe pausiert, bis workr wieder erreichbar ist", disabled=True))
frames.append(desktop("Terminal · Verbindung weg", f5, nav="space", space="hollr", machines=[("wk", "workr", "danger", True), ("mm", "mac-mini", "waiting", False), ("b1", "build-01", "idle", False)], 
                      crumbs=crumbs("shell", "zsh", ("getrennt", "danger")), actions=actions(False)))


# 6 · reconnecting
def step(state, label, meta):
    if state == "done":
        mark = f'<span style="width: 18px; height: 18px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--color-success) 18%, transparent); color: var(--color-success)">{ic("check", 12, stroke=2.4)}</span>'
        col = "var(--color-ink-muted)"
    elif state == "now":
        mark = f'<span style="width: 18px; height: 18px; display: inline-flex; align-items: center; justify-content: center">{spinner("--color-status-waiting", 16)}</span>'
        col = "var(--color-ink)"
    else:
        mark = '<span style="width: 18px; height: 18px; display: inline-flex; align-items: center; justify-content: center"><span style="width: 8px; height: 8px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px var(--color-ink-dim)"></span></span>'
        col = "var(--color-ink-dim)"
    return (f'<div style="display: flex; align-items: center; gap: 10px; font-size: var(--text-note); color: {col}">{mark}<span style="flex: 1; font-weight: {600 if state == "now" else 500}">{label}</span>'
            f'<span style="font: 11.5px/1 var(--font-mono); color: var(--color-ink-dim)">{meta}</span></div>')


overlay_re = (
    '<div style="position: absolute; left: 0; right: 0; top: 38px; bottom: 0; display: flex; align-items: center; justify-content: center; '
    'background: var(--color-scrim)">'
    '<div style="width: 380px; display: grid; gap: 14px; padding: 20px; border-radius: var(--radius-dialog); background: var(--color-elevated); '
    'box-shadow: var(--shadow-overlay), var(--glow-waiting)">'
    f'<div style="display: flex; align-items: center; gap: 12px">{spinner("--color-status-waiting", 28)}'
    '<span style="display: grid; gap: 2px"><b style="font-size: var(--text-title); font-weight: 600">Verbinde neu mit workr …</b>'
    '<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">Versuch 3 · nächster in 4 s · über Tailscale</span></span></div>'
    '<div style="height: 4px; border-radius: 2px; background: var(--color-wash); overflow: hidden"><div style="width: 58%; height: 100%; border-radius: 2px; background: var(--color-status-waiting)"></div></div>'
    '<div style="display: grid; gap: 9px">'
    + step("done", "Netzwerk", "100.64.0.12")
    + step("done", "SSH-Tunnel", "38 ms")
    + step("now", "herdr-Pane „zsh“", "wartet")
    + step("todo", "Verlauf nachladen", "≈ 1 240 Zeilen")
    + '</div>'
    f'<div style="display: flex; gap: 8px; justify-content: flex-end; padding-top: 2px">{btn("Abbrechen", "ghost")}{btn("Jetzt versuchen", "secondary", "refresh")}</div>'
    '</div></div>')
f6 = stage(
    tabrow(tab("codex", "Inbox-Sync", "idle") + tab("omp", "Dashboard-Limits", "idle") + tab("shell", "zsh", "waiting", True)),
    pane(phead("shell", "zsh", "workr:~/projects/hollr", ("verbindet neu", "waiting"), ibtn("map") + ibtn("maximize")),
         f'<div style="opacity: 0.35; filter: grayscale(1)">{lines(SHELL_LOST)}</div>', overlay=overlay_re),
    composer("Wartet auf Verbindung …", disabled=True))
frames.append(desktop("Terminal · Verbindet neu", f6, nav="space", space="hollr", machines=[("wk", "workr", "danger", True), ("mm", "mac-mini", "waiting", False), ("b1", "build-01", "idle", False)], 
                      crumbs=crumbs("shell", "zsh", ("verbindet neu", "waiting")), actions=actions(False)))

# 7 · light – Claude Code waiting for permission, native answer bar
ask = (
    '<div style="display: flex; align-items: center; gap: 12px; padding: 10px 10px 10px 14px; border-radius: var(--radius-lg); background: var(--color-surface-raised); '
    'box-shadow: var(--shadow-float), var(--glow-waiting)">'
    f'<span style="width: 30px; height: 30px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; flex: none; '
    f'background: color-mix(in srgb, var(--color-status-waiting) 14%, transparent); color: var(--color-status-waiting)">{ic("shield", 16)}</span>'
    '<span style="flex: 1; display: grid; gap: 1px; min-width: 0"><b style="font-size: var(--text-note); font-weight: 600">Freigabe · Claude Code möchte einen Befehl ausführen</b>'
    f'<span style="font: 12px/1.4 var(--font-mono); color: var(--color-ink-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">rm -rf docs/screens && mkdir -p docs/screens</span></span>'
    f'{btn("Ablehnen", "ghost")}{btn("Immer erlauben in hollr", "secondary")}{btn("Erlauben", "primary", "check")}</div>')
f7 = stage(
    tabrow(tab("codex", "Inbox-Sync", "working") + tab("omp", "Dashboard-Limits", "working") + tab("claude", "Recto-Export", "waiting", True) + tab("shell", "zsh", "idle"), theme=LIGHT),
    pane(phead("claude", "Claude Code", "claude-opus-4-5 · workr:~/projects/hollr", ("wartet auf dich", "waiting"), pane_icons),
         CC_HEAD + lines(CC) + cc_box(), theme=LIGHT, glow="var(--glow-waiting)"),
    ask + composer("Nachricht an Claude Code …", keys=["Esc", "Tab", "⌃C", "↑", "↓", "1", "2", "3"]), gap=12)
frames.append(desktop("Terminal · Hell", f7, nav="space", space="hollr", session="Recto-Export", theme=LIGHT,
                      crumbs=crumbs("claude", "Recto-Export", ("wartet", "waiting")), actions=actions()))

# 8 · iPhone terminal with key bar + keyboard
IPH = """
‹g|•› ‹*|Edited› sync.ts ‹d|(›‹g|+41› ‹r|-6›‹d|)›
+|‹d| 19› ‹g|+ if (ev.kind === "answered") {›
+|‹d| 20› ‹g|+   state.items = state.items.filter(›
+|‹d| 21› ‹g|+     (i) => i.id !== ev.id);›
+|‹d| 22› ‹g|+ }›

‹g|•› ‹*|Ran› ‹b|pnpm vitest run› src/lib/inbox
  ‹d|└› ‹g|✓› sync.test.ts ‹d|(9 tests) 48ms›
    ‹g|✓› inbox.test.ts ‹d|(14 tests) 61ms›
    ‹r|✗› badge.test.ts ‹d|(1 failed)›
      ‹r|AssertionError: expected 2 to be 1›

‹d|•› Der Badge zählt die beantwortete Frage
  noch mit. Ich nehme den Zähler aus dem
  Zustand statt aus der Liste.

‹g|•› ‹*|Edited› badge.ts ‹d|(›‹g|+6› ‹r|-4›‹d|)›
-|‹d|  7› ‹r|- return items.length;›
+|‹d|  7› ‹g|+ return items.filter((i) =>›
+|‹d|  8› ‹g|+   !state.answeredOn[i.id]).length;›

‹m*|•› ‹*|Working› ‹d|(2m 40s • esc to interrupt)›
"""


def kb():
    def k(t, w=None, dark=False):
        bg = "color-mix(in srgb, var(--color-ink) 10%, var(--color-field))" if dark else "color-mix(in srgb, var(--color-ink) 22%, var(--color-field))"
        ww = f"width: {w}px; flex: none" if w else "flex: 1"
        return (f'<span style="{ww}; height: 42px; border-radius: 6px; background: {bg}; box-shadow: 0 1px 0 rgb(0 0 0 / 35%); display: inline-flex; '
                f'align-items: center; justify-content: center; font-size: {15 if dark else 22}px; font-weight: 400">{t}</span>')
    rows = ["qwertzuiopü", "asdfghjklöä"]
    r1 = "".join(k(c) for c in rows[0])
    r2 = "".join(k(c) for c in rows[1])
    r3 = k("⇧", 44, True) + "".join(k(c) for c in "yxcvbnm") + k("⌫", 44, True)
    r4 = k("123", 92, True) + k("Leerzeichen") + k("⏎", 92, True)
    row = lambda r, pad=3: f'<div style="display: flex; gap: 5px; padding: 0 {pad}px">{r}</div>'
    return ('<div style="flex: none; display: grid; gap: 11px; padding: 8px 3px 40px; background: color-mix(in srgb, var(--color-ink) 6%, var(--color-sidebar)); position: relative">'
            + row(r1) + row(r2) + row(r3) + row(r4)
            + '<span style="position: absolute; left: 50%; bottom: 8px; width: 134px; height: 5px; margin-left: -67px; border-radius: 3px; background: var(--color-ink)"></span></div>')


def mkey(t, on=False, w=None):
    st = ("background: var(--color-brand); color: var(--color-on-brand)" if on
          else "background: var(--color-field); color: var(--color-ink); box-shadow: inset 0 0 0 1px var(--color-border-strong)")
    return (f'<span style="display: inline-flex; align-items: center; justify-content: center; min-width: {w or 38}px; height: 34px; padding: 0 8px; box-sizing: border-box; '
            f'border-radius: 9px; font: {"500 17px/1 var(--font-body)" if t in "←↑↓→" else "600 13px/1 var(--font-mono)"}; flex: none; {st}">{t}</span>')


def keybar(disabled=False):
    op = " opacity: 0.4;" if disabled else ""
    return (f'<div style="display: flex; gap: 6px; padding: 8px 10px; overflow: hidden; flex: none; background: var(--color-sidebar); box-shadow: 0 -1px 0 var(--color-border);{op}">'
            + mkey("Esc") + mkey("Tab") + mkey("⌃", not disabled) + mkey("⌃C") + mkey("←") + mkey("↑") + mkey("↓") + mkey("→") + mkey("~") + mkey("/") + '</div>')


def inputrow(text=None, placeholder="Nachricht an Codex …", disabled=False):
    val = (f'<span style="font-size: 15px">{text}<span style="display: inline-block; width: 2px; height: 18px; margin-left: 1px; vertical-align: -3px; background: var(--color-brand)"></span></span>'
           if text else f'<span style="font-size: 15px; color: var(--color-ink-dim)">{placeholder}</span>')
    ring = "" if (disabled or not text) else "box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-brand) 55%, transparent)"
    send_bg = "var(--color-field); color: var(--color-ink-dim)" if disabled else "var(--color-brand); color: var(--color-on-brand)"
    return ('<div style="display: flex; align-items: center; gap: 8px; padding: 6px 10px 8px; background: var(--color-sidebar); flex: none">'
            f'<span style="flex: 1; display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 12px; border-radius: 19px; background: var(--color-field); {ring}">'
            f'<span style="font: 700 14px/1 var(--font-mono); color: var(--color-brand)">›</span>{val}</span>'
            f'<span style="color: var(--color-ink-muted); display: inline-flex">{ic("mic", 20)}</span>'
            f'<span style="width: 34px; height: 34px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; background: {send_bg}; flex: none">{ic("send", 17, stroke=2.2)}</span></div>')


def phone_nav(status=("arbeitet · 2m 40s", "--color-status-working")):
    return ('<div style="display: flex; align-items: center; gap: 8px; height: 46px; padding: 0 12px 0 8px; flex: none">'
            f'<span style="display: inline-flex; align-items: center; color: var(--color-brand); font-size: 16px">{ic("chevron-left", 24)}hollr</span>'
            '<span style="flex: 1; display: flex; align-items: center; justify-content: center; gap: 7px; min-width: 0">'
            f'{badge("codex", 22)}<span style="display: grid; line-height: 1.15"><b style="font-size: 15px; font-weight: 600">Inbox-Sync</b>'
            f'<span style="font-size: 11px; color: var({status[1]})">{status[0]}</span></span></span>'
            f'{ibtn("message", size=32)}{ibtn("more", size=32)}</div>'
            '<div style="display: flex; justify-content: center; padding: 2px 0 10px; flex: none">'
            + seg(["Chat", "Terminal"], "Terminal") + '</div>')


def phone_term(body, glow="var(--glow-working)", dim=False):
    d = "opacity: 0.4; filter: grayscale(1);" if dim else ""
    return ('<div style="flex: 1; min-height: 0; margin: 0 10px 10px; display: flex; flex-direction: column; justify-content: flex-end; overflow: hidden; padding: 8px 10px; '
            f'border-radius: var(--radius-lg); background: {TERM_BG[DARK]}; box-shadow: inset 0 0 0 1px var(--color-border-strong){", " + glow if glow else ""}; '
            f'font: 10.5px/15px var(--font-mono); white-space: pre; {d}">' + body + '</div>')


HOME = ('<div style="position: relative; height: 34px; flex: none; background: var(--color-sidebar)">'
        '<span style="position: absolute; left: 50%; bottom: 8px; width: 134px; height: 5px; margin-left: -67px; border-radius: 3px; background: var(--color-ink)"></span></div>')


def phone(title, inner, extra=""):
    return (f'<main data-artboard="{title}" data-design-system="hollr-next" style="position: relative; display: flex; flex-direction: column; box-sizing: border-box; '
            'width: 390px; height: 844px; overflow: hidden; background: var(--color-surface); color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body)">\n'
            + statusbar() + inner + extra + '</main>\n')


frames.append(phone("iPhone · Terminal", phone_nav() + phone_term(lines(IPH)) + keybar() + inputrow("ja, commit") + kb()))

# ---- page 2: more iPhone states
frames2 = []
IPH_LONG = """
‹*w|>_ OpenAI Codex› ‹d|(v0.63.0)›
‹d|model:›     gpt-5.1-codex high
‹d|directory:› ~/projects/hollr

‹d|›› Gleiche wartende Fragen zwischen Mac und
  iPhone ab: eine Antwort auf einem Gerät soll
  die Karte auf dem anderen sofort schließen.

‹d|•› Ich schaue mir an, wie die Inbox heute
  Zustände hält.

‹d|›› Antworten zwischen Mac und iPhone abgleichen.

‹g|•› ‹*|Explored›
  ‹d|└› ‹c|Read› inbox.ts, events.ts
    ‹c|Search› answeredAt ‹d|in› desktop/src
""" + IPH
sheet = (
    '<div style="position: absolute; left: 0; right: 0; top: 0; bottom: 0; background: var(--color-scrim)"></div>'
    '<div style="position: absolute; left: 0; right: 0; bottom: 0; height: 500px; display: flex; flex-direction: column; border-radius: var(--radius-xl) var(--radius-xl) 0 0; '
    'background: var(--color-elevated); box-shadow: var(--shadow-overlay)">'
    '<span style="align-self: center; width: 36px; height: 5px; border-radius: 3px; background: var(--color-border-strong); margin: 8px 0 6px"></span>'
    '<div style="display: flex; align-items: center; gap: 10px; padding: 4px 16px 12px">'
    f'{badge("claude", 28)}<span style="flex: 1; display: grid; line-height: 1.2"><b style="font-size: 17px; font-weight: 600">Nebenchat</b>'
    '<span style="font-size: 12px; color: var(--color-ink-dim)">claude-opus-4-5 · liest Inbox-Sync mit</span></span>'
    f'{ibtn("plus", size=32)}{ibtn("x", size=32)}</div>'
    '<div style="display: flex; gap: 6px; padding: 0 16px 12px; overflow: hidden">'
    + pill("Warum rot?", "brand") + pill("Was fehlt noch?", "neutral") + pill("Commit-Text", "neutral") + '</div>'
    '<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; flex-direction: column; gap: 12px; padding: 4px 16px">'
    + bubble_user("Warum ist badge.test.ts rot, und ist der Fix von Codex richtig?")
    + '<div style="display: grid; gap: 10px; font-size: 15px; line-height: 1.5">'
    f'<p style="margin: 0">Der Test erwartet 1 offene Frage, gezählt wurden 2 – die beantwortete war noch in der Liste.</p>'
    f'<p style="margin: 0">Der Fix filtert über {code("answeredOn")} und ist richtig. Er fehlt aber in {code("BadgeMenu.svelte")}, dort wird noch {code("items.length")} gezählt.</p>'
    f'<div style="display: flex; gap: 8px">{btn("An Codex übergeben", "primary", "send")}{btn("", "secondary", "copy")}</div></div>'
    '</div>'
    '<div style="padding: 10px 12px 0">'
    '<div style="display: flex; align-items: center; gap: 8px; height: 46px; padding: 0 6px 0 14px; border-radius: var(--radius-composer); background: var(--color-field); '
    'box-shadow: inset 0 0 0 1px var(--color-border)">'
    '<span style="flex: 1; color: var(--color-ink-dim); font-size: 15px">Nachricht an Nebenchat …</span>'
    f'<span style="color: var(--color-ink-muted); display: inline-flex">{ic("mic", 19)}</span>'
    f'<span style="width: 34px; height: 34px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; background: var(--color-brand); color: var(--color-on-brand)">{ic("send", 17, stroke=2.2)}</span>'
    '</div></div>' + HOME.replace("var(--color-sidebar)", "transparent") + '</div>')
frames2.append(phone("iPhone · Terminal · Nebenchat",
                     phone_nav() + phone_term(lines(IPH_LONG)) + keybar() + inputrow() + HOME, sheet))

ph_banner = (
    '<div style="display: grid; gap: 10px; margin: 0 10px 10px; padding: 12px 14px; border-radius: var(--radius-lg); flex: none; '
    'background: color-mix(in srgb, var(--color-danger) 12%, var(--color-surface-raised)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-danger) 35%, transparent)">'
    f'<div style="display: flex; gap: 10px; align-items: center"><span style="color: var(--color-danger); display: inline-flex">{ic("wifi-off", 20)}</span>'
    '<span style="display: grid; line-height: 1.3"><b style="font-size: 15px; font-weight: 600">Verbindung zu workr weg</b>'
    '<span style="font-size: 12px; color: var(--color-ink-muted)">Codex arbeitet in herdr weiter.</span></span></div>'
    f'<div style="display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--color-ink-muted)">{spinner("--color-status-waiting", 13)}'
    '<span style="flex: 1">Versuch 2 · nächster in 4 s</span>'
    f'{btn("Jetzt", "primary", "refresh", True)}</div></div>')
frames2.append(phone("iPhone · Terminal · Verbindung weg",
                     phone_nav(("getrennt seit 14:32", "--color-danger")) + ph_banner
                     + phone_term(lines(IPH_LONG), glow="", dim=True) + keybar(True)
                     + inputrow(placeholder="Offline – Eingabe pausiert", disabled=True) + HOME))

# ================================================================ page 3 (round 2)
frames3 = []


def mark(t):
    return f'<b style="font-weight: 650; color: var(--color-ink); background: color-mix(in srgb, var(--color-hue-yellow) 30%, transparent); border-radius: 3px; padding: 0 1px">{t}</b>'


def chip(label, on=False, icon=None):
    st = ("background: var(--color-accent); color: var(--color-brand); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-brand) 40%, transparent)"
          if on else "background: var(--color-field); color: var(--color-ink-muted)")
    return (f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 9px; border-radius: var(--radius-pill); '
            f'font-size: var(--text-body-sm); font-weight: 500; white-space: nowrap; flex: none; {st}">{ic(icon, 12) if icon else ""}{label}</span>')


def hint(*pairs):
    return ('<div style="display: flex; flex-wrap: wrap; gap: 12px; font-size: 11px; color: var(--color-ink-dim)">'
            + "".join(f'<span style="display: inline-flex; align-items: center; gap: 5px">{"".join(key(k) for k in ks.split())}{t}</span>' for ks, t in pairs) + '</div>')


# 9 · Suche – scrollback search with hit list
SEARCH = """
‹g|martin@workr› ‹b|~/projects/hollr› ‹d|(main *3)› $ git status --short
 ‹r|M› desktop/src/lib/pairing/redeem.ts
‹r|??› desktop/src/lib/pairing/expiry.test.ts

‹g|martin@workr› ‹b|~/projects/hollr› ‹d|(main *3)› $ pnpm -C desktop test

 ‹*c| RUN › ‹c|v3.2.4› ‹d|/home/martin/projects/hollr/desktop›

 ‹g|✓› src/lib/inbox/sync.test.ts ‹d|(9 tests) 48ms›
 ‹g|✓› src/lib/usage/limits.test.ts ‹d|(6 tests) 22ms›
 ‹r|✗› src/lib/pairing/expiry.test.ts ‹d|>› läuft nach 10 Minuten ab
@|   ‹r*|AssertionError›‹r|: expected 'valid' to be '›‹H|expired›‹r|'›
   ‹d|❯ src/lib/pairing/expiry.test.ts:31:24›
     ‹d|29›   const code = newPairingCode(t0);
     ‹d|30›   vi.setSystemTime(t0 + 11 * 60_000);
   ‹r|>› ‹d|31›   expect(redeem(code)).toBe(‹s|"›‹h|expired›‹s|"›);

 ‹d|Test Files›  ‹r*|1 failed› ‹d||› ‹g|11 passed› ‹d|(12)›
      ‹d|Tests›  ‹r*|1 failed› ‹d||› ‹g|86 passed› ‹d|(87)›

‹g|martin@workr› ‹b|~/projects/hollr› ‹d|(main *3)› $ rg -n "‹h|expired›" desktop/src
‹m|desktop/src/lib/pairing/redeem.ts›
‹g|22›:  if (Date.now() > pair.expiresAt) return ‹s|"›‹h|expired›‹s|"›;
‹g|40›:  case ‹s|"›‹h|expired›‹s|"›: return t("pairing.code_abgelaufen");
‹m|desktop/src/lib/pairing/types.ts›
‹g|3›:  ‹m|export type› RedeemResult = ‹s|"ok"› | ‹s|"used"› | ‹s|"›‹h|expired›‹s|"›;

‹g|martin@workr› ‹b|~/projects/hollr› ‹d|(main *3)› $ git log --oneline -3
‹y|a3f9c21› ‹d|(›‹c*|HEAD -> ›‹g*|main›‹d|)› inbox: Antworten zwischen Geräten abgleichen
‹y|51c2a80› pairing: Code nach 10 Minuten ‹h|expired› statt ungültig
‹y|0d7e113› ‹d|(›‹r|origin/main›‹d|)› recto: Export als PNG

‹g|martin@workr› ‹b|~/projects/hollr› ‹d|(main *3)› $ ‹i| ›
"""
search_field = (
    '<span style="display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 4px 0 9px; margin-right: 4px; border-radius: var(--radius-sm); '
    'background: var(--color-field); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-brand) 60%, transparent), 0 0 0 3px var(--color-accent); font-size: var(--text-body-sm)">'
    f'{ic("search", 13, "var(--color-ink-dim)")}<span style="font-family: var(--font-mono); width: 110px">expired</span>'
    '<span style="color: var(--color-ink-dim); font-variant-numeric: tabular-nums">1 / 9</span>'
    '<span style="width: 1px; height: 14px; background: var(--color-border-strong)"></span>'
    '<span style="font: 600 11px/1 var(--font-mono); color: var(--color-ink-dim); padding: 0 3px">Aa</span>'
    f'<span style="display: inline-flex; color: var(--color-ink-dim)">{ic("regex", 13)}</span>'
    f'{ibtn("arrow-up", size=22)}{ibtn("arrow-down", size=22)}</span>')


def hit(line, text, cur=False):
    bg = "background: var(--color-accent); box-shadow: inset 2px 0 0 var(--color-brand);" if cur else ""
    return (f'<div style="display: flex; gap: 10px; padding: 6px 10px; border-radius: var(--radius-sm); {bg} font: 11.5px/1.45 var(--font-mono); color: var(--color-ink-muted)">'
            f'<span style="width: 34px; flex: none; text-align: right; color: var(--color-ink-dim)">{line}</span>'
            f'<span style="flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{text}</span></div>')


def hgroup(cmd, meta, hits_html, tone=None):
    t = dot(tone, 6) if tone else ""
    return (f'<div style="display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px; min-width: 0"><div style="display: flex; align-items: center; gap: 7px; padding: 6px 10px 4px">{t}'
            f'<span style="flex: 1; min-width: 0; font: 600 12px/1.3 var(--font-mono); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">$ {cmd}</span>'
            f'<span style="font-size: 11px; color: var(--color-ink-dim); white-space: nowrap">{meta}</span></div>{hits_html}</div>')


other = "".join(
    f'<div style="display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 10px; border-radius: var(--radius-sm); font-size: var(--text-body-sm); color: var(--color-ink-muted)">'
    f'{badge(a, 18)}<span style="flex: 1">{n}</span><span style="color: var(--color-ink-dim)">{c} Treffer</span>{ic("chevron-right", 13)}</div>'
    for a, n, c in [("omp", "Dashboard-Limits", 2), ("codex", "Inbox-Sync", 1)])
hits_panel = (
    '<div style="display: flex; flex-direction: column; height: 100%">'
    '<div style="display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 10px 0 16px; flex: none">'
    f'{ic("search", 15, "var(--color-brand)")}<b style="flex: 1; font-size: var(--text-note); font-weight: 600">Suche im Verlauf</b>'
    f'<span style="font-size: 11px; color: var(--color-ink-dim)">9 Treffer · 4 812 Zeilen</span>{ibtn("x")}</div>'
    '<div style="display: grid; gap: 10px; padding: 0 16px 12px; flex: none">'
    + seg(["Diese Sitzung", "Space hollr", "Alle"], "Diese Sitzung", small=True)
    + '<div style="display: flex; gap: 6px; flex-wrap: wrap">' + chip("Alle 9", True) + chip("Fehler 3", icon="alert") + chip("Befehle 2", icon="terminal") + chip("Ausgabe 4") + '</div></div>'
    '<div style="flex: 1; min-height: 0; overflow: hidden; display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 10px; padding: 0 8px">'
    + hgroup("pnpm -C desktop test", "14:06 · 2", hit(1208, f"AssertionError: expected 'valid' to be '{mark('expired')}'", True)
             + hit(1212, f'expect(redeem(code)).toBe("{mark("expired")}");'), "danger")
    + hgroup('rg -n "expired" desktop/src', "14:07 · 4", hit(1219, f'rg -n "{mark("expired")}" desktop/src')
             + hit(1221, f'22: … return "{mark("expired")}";') + hit(1222, f'40: case "{mark("expired")}": return t(…)')
             + hit(1224, f'3: RedeemResult = … | "{mark("expired")}";'))
    + hgroup("git log --oneline -3", "14:08 · 1", hit(1228, f"51c2a80 pairing: Code nach 10 Minuten {mark('expired')} …"))
    + hgroup("pnpm -C desktop dev", "gestern · 2", hit(311, f"[vite] pairing code {mark('expired')} (id 4f2a)") + hit(388, f"[vite] pairing code {mark('expired')} (id 9c10)"), "idle")
    + '</div>'
    '<div style="padding: 10px 16px 6px; flex: none; box-shadow: 0 -1px 0 var(--color-border)">'
    '<div style="font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; color: var(--color-ink-dim); margin-bottom: 4px">Auch in anderen Sitzungen</div>'
    + other + '</div>'
    '<div style="padding: 8px 16px 14px; flex: none">' + hint(("↑ ↓", "springen"), ("⏎", "zur Stelle"), ("Esc", "schließen")) + '</div></div>')
mm9 = minimap(540, seed=11, view=(0.74, 0.26), hits=(0.10, 0.36, 0.77, 0.80, 0.82, 0.83, 0.86, 0.93, 0.95), errors=(0.77,))
f9 = stage(
    tabrow(tab("codex", "Inbox-Sync", "working") + tab("omp", "Dashboard-Limits", "working") + tab("shell", "zsh", "idle", True), minimap=True),
    pane(phead("shell", "zsh", "workr:~/projects/hollr", None, ibtn("maximize"), sub=search_field), lines(SEARCH), mm=mm9),
    composer("Nachricht an zsh …", keys=["Esc", "Tab", "⌃C", "↑", "↓"]))
frames3.append(desktop("Terminal · Suche", f9, nav="space", space="hollr", inspector=hits_panel,
                       crumbs=crumbs("shell", "zsh", ("bereit", "idle")), actions=actions(False)))

# 10 · TUI wartet – omp ask menu mirrored natively
OMP_ASK = """
  ‹g|✓› ‹*|write›  desktop/src/lib/components/LimitBar.svelte  ‹g|+88›
  ‹g|✓› ‹*|edit›   desktop/src/lib/views/Dashboard.svelte      ‹g|+24› ‹r|−9›
  ‹g|✓› ‹*|bash›   pnpm -C desktop check                       ‹d|0 Fehler · 2,1 s›

‹d|●› Beim Reset liefert die API kurz ‹c|used: 0› und ‹c|limit: 0›. Das muss der
  Balken anders zeigen – dafür brauche ich deine Entscheidung.

‹d|  12›  ‹m|const› pct = ‹b|clamp›(used / limit, ‹o|0›, ‹o|1›);
‹d|  13›  ‹m|const› unknown = limit === ‹o|0›;

‹o*|?› ‹*|Wie soll der Balken aussehen, solange das Limit 0 ist?›

  ‹a*|❯ 1. Grau mit „wird aktualisiert“›            ‹d|(empfohlen)›
    2. Letzten bekannten Wert weiter zeigen
    3. Balken ausblenden, bis Daten da sind
    4. Eigene Antwort …

  ‹d|↑↓ wählen · 1–4 direkt · ⏎ bestätigen · esc abbrechen›
"""


def opt(n, title, sub, on=False, tag=""):
    st = ("background: var(--color-accent); box-shadow: inset 0 0 0 1.5px var(--color-brand)" if on
          else "background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border)")
    t = f'<span style="font-size: 11px; color: var(--color-brand); font-weight: 600">{tag}</span>' if tag else ""
    return (f'<div style="display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px; border-radius: var(--radius-row); {st}">'
            f'{key(str(n))}<span style="flex: 1; display: grid; gap: 2px; min-width: 0"><span style="display: flex; gap: 8px; align-items: baseline">'
            f'<b style="font-size: var(--text-note); font-weight: 600">{title}</b>{t}</span>'
            f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">{sub}</span></span></div>')


asker = (
    '<div style="display: grid; gap: 12px; padding: 14px; border-radius: var(--radius-dialog); background: var(--color-surface-raised); box-shadow: var(--shadow-float), var(--glow-waiting)">'
    '<div style="display: flex; align-items: center; gap: 10px">'
    f'{badge("omp", 24)}<span style="flex: 1; display: grid; gap: 1px"><span style="font-size: 11px; font-weight: 600; letter-spacing: 0.5px; text-transform: uppercase; color: var(--color-status-waiting)">omp fragt · seit 0:42</span>'
    '<b style="font-size: var(--text-subheading); font-weight: 600">Wie soll der Balken aussehen, solange das Limit 0 ist?</b></span>'
    f'<span style="font-size: 11px; color: var(--color-ink-dim); white-space: nowrap">aus dem Terminal gelesen</span></div>'
    '<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px">'
    + opt(1, "Grau mit „wird aktualisiert“", "Balken bleibt sichtbar, kein Sprung auf 100 %", True, "empfohlen")
    + opt(2, "Letzten Wert weiter zeigen", "Mit kleinem Uhr-Symbol bis neue Daten kommen")
    + opt(3, "Balken ausblenden", "Zeile zeigt nur „Limit wird geladen“")
    + '<div style="display: flex; align-items: center; gap: 10px; padding: 0 12px; border-radius: var(--radius-row); background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border)">'
    + key("4") + '<span style="flex: 1; font-size: var(--text-note); color: var(--color-ink-dim)">Eigene Antwort …</span>'
    + f'<span style="color: var(--color-ink-muted); display: inline-flex">{ic("mic", 15)}</span></div></div>'
    + '<div style="display: flex; align-items: center; gap: 10px">' + hint(("1 2 3", "wählen"), ("⏎", "bestätigen"), ("Esc", "abbrechen"))
    + f'<span style="flex: 1"></span>{btn("Abbrechen", "ghost")}{btn("Antworten", "primary", "check")}</div></div>')
f10 = stage(
    tabrow(tab("codex", "Inbox-Sync", "working") + tab("omp", "Dashboard-Limits", "waiting", True) + tab("shell", "zsh", "idle")),
    pane(phead("omp", "omp", "claude-opus-4-5 · workr:~/projects/hollr", ("wartet auf dich", "waiting"), ibtn("map") + ibtn("maximize")),
         lines(OMP_ASK), glow="var(--glow-waiting)"),
    asker + composer("Nachricht an omp …", keys=["Esc", "↑", "↓", "1", "2", "3", "4", "⏎"]))
frames3.append(desktop("Terminal · TUI wartet", f10, nav="space", space="hollr", session="Dashboard-Limits", inbox_count=3,
                       crumbs=crumbs("omp", "Dashboard-Limits", ("wartet", "waiting")), actions=actions()))


# 11 · Befehlspalette – recent commands, snippets, macros
def prow(icon, title, sub, meta="", on=False, kbd=""):
    st = "background: var(--color-accent);" if on else ""
    ico = (f'<span style="width: 28px; height: 28px; border-radius: var(--radius-sm); display: inline-flex; align-items: center; justify-content: center; flex: none; '
           f'background: {"color-mix(in srgb, var(--color-brand) 18%, transparent)" if on else "var(--color-field)"}; color: {"var(--color-brand)" if on else "var(--color-ink-muted)"}">{ic(icon, 14)}</span>')
    return (f'<div style="display: flex; align-items: center; gap: 10px; padding: 7px 10px; border-radius: var(--radius-row); {st}">{ico}'
            f'<span style="flex: 1; min-width: 0; display: grid; gap: 1px"><span style="font-size: var(--text-note); font-weight: 550; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</span>'
            f'<span style="font: 11.5px/1.3 var(--font-mono); color: var(--color-ink-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{sub}</span></span>'
            f'<span style="font-size: 11px; color: var(--color-ink-dim); white-space: nowrap">{meta}</span>{kbd}</div>')


def sect(t):
    return f'<div style="padding: 8px 10px 4px; font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; color: var(--color-ink-dim)">{t}</div>'


def hl(t):
    return f'<span style="color: var(--color-brand); font-weight: 700">{t}</span>'


palette = (
    '<div style="position: absolute; inset: 0; background: var(--color-scrim)"></div>'
    '<div style="position: absolute; left: 50%; top: 36px; width: 760px; margin-left: -380px; display: flex; flex-direction: column; border-radius: var(--radius-dialog); '
    'background: var(--color-elevated); box-shadow: var(--shadow-overlay), inset 0 0 0 1px var(--color-border); overflow: hidden">'
    '<div style="display: flex; align-items: center; gap: 10px; height: 54px; padding: 0 14px 0 18px; box-shadow: 0 1px 0 var(--color-border)">'
    '<span style="font: 700 16px/1 var(--font-mono); color: var(--color-brand)">›</span>'
    '<span style="flex: 1; font-size: var(--text-subheading)">test<span style="display: inline-block; width: 2px; height: 18px; margin-left: 1px; vertical-align: -3px; background: var(--color-brand)"></span></span>'
    '<span style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 8px 0 4px; border-radius: var(--radius-pill); background: var(--color-field); '
    f'font-size: var(--text-body-sm); color: var(--color-ink-muted)">{badge("shell", 20)}an zsh · workr{ic("chevron-down", 12)}</span></div>'
    '<div style="display: flex; gap: 6px; padding: 10px 18px 4px">' + chip("Alles", True) + chip("Zuletzt", icon="history") + chip("Snippets", icon="file")
    + chip("Makros", icon="zap") + '<span style="flex: 1"></span><span style="font-size: 11px; color: var(--color-ink-dim); align-self: center">⌘K öffnet überall</span></div>'
    '<div style="display: flex; min-height: 0">'
    '<div style="flex: 1; min-width: 0; padding: 4px 8px 10px">'
    + sect("Zuletzt")
    + prow("history", f"pnpm -C desktop {hl('test')}", "hollr · workr · Exit 1", "14:06", True, key("⏎"))
    + prow("history", f"pnpm -C desktop {hl('test')} --run minimap", "hollr · workr · Exit 0", "gestern")
    + prow("history", f"cargo {hl('test')} -p herdr", "herdr · build-01 · Exit 0", "Mo")
    + sect("Snippets")
    + prow("file", f"{hl('Test')}s für geänderte Dateien", "pnpm vitest related $(git diff --name-only)", "hollr")
    + prow("file", f"{hl('Test')}-Watch rechts öffnen", "Split · zsh · pnpm -C desktop vitest --watch", "hollr")
    + sect("Makros")
    + prow("zap", f"Codex: {hl('Test')}s reparieren", "Esc · /review ⏎ · „mach die Tests grün“ ⏎", "Codex")
    + prow("zap", "Agent stoppen und kompakt machen", "Esc · Esc · /compact ⏎", "alle Agenten")
    + '</div>'
    '<div style="width: 290px; flex: none; display: grid; align-content: start; gap: 12px; padding: 14px 16px; background: var(--color-surface-raised); box-shadow: inset 1px 0 0 var(--color-border)">'
    '<div style="display: grid; gap: 3px"><b style="font: 600 13px/1.3 var(--font-mono)">pnpm -C desktop test</b>'
    '<span style="font-size: 11px; color: var(--color-ink-dim)">12× diese Woche · zuletzt 14:06 · Exit 1</span></div>'
    f'<div style="padding: 10px 12px; border-radius: var(--radius-md); background: var(--color-term-bg); box-shadow: inset 0 0 0 1px var(--color-border); font: 11.5px/1.6 var(--font-mono); white-space: pre">'
    + ansi("‹g|$› pnpm -C desktop test") + "<br>" + ansi(" ‹g|✓› ‹d|86 passed›  ‹r|✗ 1 failed›") + "<br>" + ansi(" ‹d|expiry.test.ts:31›") + '</div>'
    '<div style="display: grid; gap: 8px; font-size: var(--text-body-sm)">'
    f'<div style="display: flex; align-items: center; gap: 8px"><span style="flex: 1; color: var(--color-ink-muted)">Ausführen</span>{seg(["Sofort", "Einfügen"], "Sofort", small=True)}</div>'
    f'<div style="display: flex; align-items: center; gap: 8px"><span style="flex: 1; color: var(--color-ink-muted)">Ziel</span><span style="font-family: var(--font-mono)">zsh · workr</span></div>'
    f'<div style="display: flex; align-items: center; gap: 8px"><span style="flex: 1; color: var(--color-ink-muted)">Variablen</span><span style="color: var(--color-ink-dim)">keine</span></div></div>'
    f'<div style="display: flex; gap: 6px">{btn("Als Snippet", "secondary", "bookmark", True)}{btn("Senden", "primary", "send", True)}</div></div></div>'
    '<div style="padding: 10px 18px; box-shadow: 0 -1px 0 var(--color-border)">'
    + hint(("↑ ↓", "wählen"), ("⏎", "senden"), ("Esc", "schließen")) + '</div></div>')
f11 = stage(
    tabrow(tab("codex", "Inbox-Sync", "working") + tab("omp", "Dashboard-Limits", "working") + tab("shell", "zsh", "idle", True)),
    pane(phead("shell", "zsh", "workr:~/projects/hollr", None, ibtn("map") + ibtn("maximize")), lines(SHELL)),
    composer("Nachricht an zsh …  ·  ⌘K Befehlspalette", keys=["Esc", "Tab", "⌃C", "↑", "↓"])) + palette
frames3.append(desktop("Terminal · Befehlspalette", f11, nav="space", space="hollr",
                       crumbs=crumbs("shell", "zsh", ("bereit", "idle")), actions=actions(False)))

# 12 · Hell · Split
OMP_SPLIT = """
‹o*|omp› ‹d|· claude-opus-4-5 · main›

‹o|❯› ‹d|Lies die Usage-API der Anbieter.›
‹d|●› ‹d|Anthropic: used/limit je 5 h und Woche,›
‹d|  OpenAI: Rest in %. Beide mit resetAt.›
‹d|  Details in docs/usage.md.›

‹o|❯› ‹*|Zeig die Limits pro Modell auf dem Dashboard.›

‹d|●› Ich lese zuerst, woher die Limits kommen.
  ‹g|✓› ‹*|read›  usage/limits.ts         ‹d|212 Zeilen›
  ‹g|✓› ‹*|grep›  resetAt in desktop/src  ‹d|6 Treffer›

‹d|●› Ich normalisiere auf used/limit/resetAt
  und zeichne pro Modell einen Balken.
  ‹g|✓› ‹*|write› LimitBar.svelte         ‹g|+88›
  ‹g|✓› ‹*|edit›  Dashboard.svelte        ‹g|+24› ‹r|−9›

‹d|●› LimitBar.svelte, neu:
+|‹d| 12› ‹m|const› pct = ‹b|clamp›(used / limit, ‹o|0›, ‹o|1›);
+|‹d| 13› ‹m|const› label = limit === ‹o|0›
+|‹d| 14›   ? ‹s|"wird aktualisiert"›
+|‹d| 15›   : ‹b|formatReset›(resetAt);

‹d|●› Dev-Server rechts hat neu geladen, der
  Fehler in Zeile 14 ist behoben.

  ‹*|TODO› ‹d|· Limits 4/5›
  ‹g|☑› ‹d|Reset-Fall abfangen›
  ‹m|◐› ‹*|Farben nach Rest›

‹m|⣾› ‹m|Farben nach Rest› ‹d|· esc›         ‹d|3m 10s›
‹o|❯› ‹i| ›
"""
ZSH_DEV = """
‹g|martin@workr› ‹b|~/p/hollr› $ git pull --rebase
‹d|Already up to date.›
‹g|martin@workr› ‹b|~/p/hollr› $ pnpm install
‹d|Lockfile is up to date, resolution step is skipped›
Packages: ‹g|+4›
‹g|++++›
Progress: resolved ‹*|812›, reused ‹*|808›, downloaded ‹*|4›, added ‹*|4›, ‹g|done›

‹*|dependencies:›
‹g|+› @tanstack/svelte-query ‹d|5.62.0›

Done in 3.1s
‹g|martin@workr› ‹b|~/p/hollr› $ pnpm -C desktop dev

  ‹g*|VITE› ‹g|v6.0.3›  ‹d|ready in› ‹*|812› ‹d|ms›
  ‹g|➜›  ‹*|Local›:   ‹c|http://localhost:5173/›
  ‹g|➜›  ‹*|Network›: ‹c|http://100.64.0.12:5173/›

‹d|14:11:02› ‹c*|[vite]› ‹g|hmr update› ‹d|/src/lib/components/LimitBar.svelte›
‹d|14:11:02› ‹c*|[vite]› ‹g|hmr update› ‹d|/src/lib/views/Dashboard.svelte›
‹d|14:11:40› ‹c*|[vite]› ‹g|hmr update› ‹d|/src/lib/components/LimitBar.svelte›
‹d|14:12:05› ‹c*|[vite]› ‹r*|Internal server error:› ‹r|LimitBar.svelte:14:6›
  ‹r|Unterminated string constant›
  ‹d|12 |› ‹m|const› pct = ‹b|clamp›(used / limit, ‹o|0›, ‹o|1›);
  ‹d|13 |› ‹m|const› label = limit === ‹o|0›
‹r|>› ‹d|14 |›   ? ‹s|"wird aktualisiert›
  ‹d|   |›     ‹r|^›
‹d|14:12:09› ‹c*|[vite]› ‹g|hmr update› ‹d|/src/lib/components/LimitBar.svelte›
‹d|14:12:09› ‹c*|[vite]› ‹g|✓ page reload› ‹d|src/lib/views/Dashboard.svelte›
‹d|14:12:11› ‹b|GET› /api/usage ‹g|200› ‹d|41ms›
‹d|14:12:41› ‹b|GET› /api/usage ‹g|200› ‹d|38ms›
‹d|14:13:11› ‹b|GET› /api/usage ‹g|200› ‹d|40ms›
"""
grp_l = ('<span style="display: inline-flex; align-items: center; gap: 2px; padding: 2px; border-radius: 12px; background: var(--color-surface-raised); '
         'box-shadow: var(--shadow-card), inset 0 0 0 1px var(--color-border)">'
         + tab("omp", "Dashboard-Limits", "working", True, False).replace("box-shadow: var(--shadow-card), inset 0 0 0 1px var(--color-border)", "box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-brand) 55%, transparent)")
         + f'<span style="color: var(--color-ink-dim); display: inline-flex">{ic("columns", 12)}</span>'
         + tab("shell", "zsh · dev", "live", False).replace("color: var(--color-ink-muted)", "color: var(--color-ink)") + '</span>')
f12 = stage(
    tabrow(grp_l + tab("codex", "Inbox-Sync", "working") + tab("claude", "Recto-Export", "waiting"), layout="split", theme=LIGHT),
    pane(phead("omp", "omp", "claude-opus-4-5", ("arbeitet", "working"), ibtn("maximize")), lines(OMP_SPLIT), theme=LIGHT, focused=True, font=12, lh=18)
    + '<span style="align-self: center; width: 4px; height: 40px; border-radius: 2px; background: var(--color-border-strong); flex: none"></span>'
    + pane(phead("shell", "zsh", "vite · :5173", ("läuft", "live"), ibtn("globe") + ibtn("maximize")), lines(ZSH_DEV), theme=LIGHT, font=12, lh=18),
    composer("Nachricht an omp …", target=("omp", "omp"), note=split_note, keys=["Esc", "Tab", "⌃C", "↑", "↓"]), gap=6)
frames3.append(desktop("Terminal · Hell · Split", f12, nav="space", space="hollr", session="Dashboard-Limits", theme=LIGHT,
                       crumbs=crumbs("omp", "Dashboard-Limits", ("arbeitet", "working")), actions=actions()))


def keep_ids(html, path):
    try:
        old = open(path).read()
    except FileNotFoundError:
        return html
    for m in re.finditer(r'<main data-artboard="([^"]*)"[^>]*?data-node-id="([^"]*)"', old):
        html = html.replace(f'<main data-artboard="{m.group(1)}"', f'<main data-artboard="{m.group(1)}" data-node-id="{m.group(2)}"', 1)
    return html


if __name__ == "__main__":
    for out, fr, t in (("next-terminal.html", frames, "Terminal"), ("next-terminal-2.html", frames2, "Terminal · iPhone"),
                       ("next-terminal-3.html", frames3, "Terminal · Suche, Palette, Split hell")):
        path = f"/Users/martin/projects/hollr/design/pages/{out}"
        html = keep_ids(page(fr, t), path)
        open(path, "w").write(html)
        print(out, len(html.encode()), "bytes")
