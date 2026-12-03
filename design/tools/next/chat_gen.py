import sys, re
sys.path.insert(0, "/tmp/hollr-next")
from next_kit import *

OUT = "/Users/martin/projects/hollr/design/pages/"
MONO = "font-family: var(--font-mono)"


def code(s):
    return (f'<code style="{MONO}; font-size: 12.5px; padding: 1px 5px; border-radius: 5px; background: var(--color-field); '
            f'color: var(--color-ink)">{s}</code>')


def mark(s):
    return f'<mark style="background: color-mix(in srgb, var(--color-warning) 34%, transparent); color: inherit; border-radius: 3px; padding: 0 1px">{s}</mark>'


def mark_cur(s):
    return f'<mark style="background: var(--color-warning); color: #1a1200; border-radius: 3px; padding: 0 1px; box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-warning) 35%, transparent)">{s}</mark>'


def meta(s, style=""):
    return f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-dim); {style}">{s}</span>'


# ------------------------------------------------------------- messages

def user_msg(text, time="14:02", voice=None, quote=None):
    v = (f'<span style="display: inline-flex; align-items: center; gap: 6px; color: var(--color-live); font-size: var(--text-body-sm); font-weight: 500">'
         f'{ic("mic", 13)}gesprochen · {voice}</span>') if voice else ""
    q = (f'<div style="margin: 0 0 6px; padding: 0 0 0 10px; box-shadow: inset 2px 0 0 var(--color-border-strong); color: var(--color-ink-muted); font-size: var(--text-note)">{quote}</div>') if quote else ""
    bg = "color-mix(in srgb, var(--color-live) 9%, var(--color-surface-raised))" if voice else "color-mix(in srgb, var(--color-brand) 11%, var(--color-surface-raised))"
    return (
        '<div style="display: flex; flex-direction: column; align-items: flex-end; gap: 5px">'
        f'<div style="display: flex; gap: 10px; align-items: center">{v}{meta(time)}</div>'
        f'<div style="max-width: 560px; padding: 11px 15px; border-radius: 18px 18px 6px 18px; background: {bg}; '
        f'font-size: var(--text-body); line-height: 1.5">{q}{text}</div></div>'
    )


def agent_head(agent, name, model, time, right=""):
    return (
        '<div style="display: flex; align-items: center; gap: 8px">'
        f'{badge(agent, 22)}<b style="font-size: var(--text-note); font-weight: 600">{name}</b>'
        f'<span style="{MONO}; font-size: 11.5px; color: var(--color-ink-dim)">{model}</span>{meta("· " + time)}'
        f'<span style="flex: 1"></span>{right}</div>'
    )


def summary(parts, dur, open_=False, icons=("file", "search", "edit", "terminal")):
    chev = "chevron-down" if open_ else "chevron-right"
    stack = "".join(
        f'<span style="width: 22px; height: 22px; border-radius: 50%; background: var(--color-field); box-shadow: 0 0 0 2px var(--color-surface); '
        f'display: inline-flex; align-items: center; justify-content: center; color: var(--color-ink-muted); margin-left: {0 if i == 0 else -6}px">{ic(n, 12)}</span>'
        for i, n in enumerate(icons))
    sep = '<span style="color: var(--color-ink-dim)">·</span>'
    txt = sep.join(parts)
    bg = "var(--color-surface-raised)" if open_ else "var(--color-wash)"
    return (
        f'<div role="button" style="display: flex; align-items: center; gap: 10px; height: 38px; padding: 0 12px 0 8px; border-radius: var(--radius-row); background: {bg}">'
        f'<span style="display: inline-flex">{stack}</span>'
        f'<span style="flex: 1; display: flex; align-items: center; gap: 8px; font-size: var(--text-note); color: var(--color-ink-muted); white-space: nowrap">{txt}</span>'
        f'{meta(dur)}<span style="color: var(--color-ink-dim)">{ic(chev, 15)}</span></div>'
    )


def ok(s):
    return f'<span style="display: inline-flex; align-items: center; gap: 5px; color: var(--color-success)">{s} {ic("check", 13, stroke=2.25)}</span>'


SYN = {"k": "--color-syntax-keyword", "s": "--color-syntax-string", "n": "--color-syntax-number", "f": "--color-syntax-function", "c": "--color-syntax-comment", "t": "--color-syntax-type"}


def hl(line):
    # tiny markup: {k:const} etc.
    return re.sub(r"\{(\w):([^}]*)\}", lambda m: f'<span style="color: var({SYN[m.group(1)]})">{m.group(2)}</span>', line)


def code_block(lang, path, lines, start=1):
    rows = "".join(
        f'<div style="display: flex; gap: 14px"><span style="width: 22px; flex: none; text-align: right; color: var(--color-ink-dim)">{start + i}</span>'
        f'<span style="white-space: pre">{hl(l)}</span></div>' for i, l in enumerate(lines))
    return (
        '<div style="border-radius: var(--radius-lg); background: var(--color-field); overflow: hidden">'
        f'<div style="display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 10px 0 14px; font-size: var(--text-body-sm); color: var(--color-ink-dim)">'
        f'<span style="{MONO}; color: var(--color-ink-muted)">{path}</span><span style="flex: 1"></span>{lang}'
        f'{btn("", "ghost", "copy", True)}</div>'
        f'<div style="padding: 2px 14px 12px; {MONO}; font-size: 12.5px; line-height: 1.65">{rows}</div></div>'
    )


def diff_card(path, lines, plus, minus, lang="TS", collapsed_note=None):
    rows = []
    for kind, n, l in lines:
        if kind == "+":
            bg, sign, col = "background: color-mix(in srgb, var(--color-diff-added) 14%, transparent);", "+", "var(--color-diff-added)"
        elif kind == "-":
            bg, sign, col = "background: color-mix(in srgb, var(--color-diff-removed) 14%, transparent);", "−", "var(--color-diff-removed)"
        else:
            bg, sign, col = "", "", "var(--color-ink-dim)"
        rows.append(f'<div style="display: flex; gap: 12px; padding: 0 14px; {bg}"><span style="width: 24px; flex: none; text-align: right; color: var(--color-ink-dim)">{n}</span>'
                    f'<span style="width: 10px; flex: none; color: {col}">{sign}</span><span style="white-space: pre">{hl(l)}</span></div>')
    note = (f'<div style="padding: 6px 14px 0; color: var(--color-ink-dim); font-family: var(--font-body); font-size: var(--text-body-sm)">{collapsed_note}</div>') if collapsed_note else ""
    return (
        '<div style="border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card); overflow: hidden">'
        f'<div style="display: flex; align-items: center; gap: 9px; height: 40px; padding: 0 10px 0 14px">'
        f'<span style="{MONO}; font-size: 10px; font-weight: 700; padding: 3px 5px; border-radius: 5px; background: color-mix(in srgb, var(--color-hue-blue) 16%, transparent); color: var(--color-hue-blue)">{lang}</span>'
        f'<span style="{MONO}; font-size: 12.5px; color: var(--color-ink)">{path}</span>'
        f'<span style="flex: 1"></span><span style="{MONO}; font-size: 12px; color: var(--color-diff-added)">+{plus}</span>'
        f'<span style="{MONO}; font-size: 12px; color: var(--color-diff-removed)">−{minus}</span>{btn("Öffnen", "ghost", "external", True)}</div>'
        f'<div style="padding: 0 0 10px; {MONO}; font-size: 12.5px; line-height: 1.7">{"".join(rows)}{note}</div></div>'
    )


def test_card(cmd, lines, passed="3/3", dur="1,2 s"):
    rows = "".join(f'<div style="white-space: pre">{l}</div>' for l in lines)
    return (
        '<div style="border-radius: var(--radius-lg); background: var(--color-field); overflow: hidden">'
        f'<div style="display: flex; align-items: center; gap: 9px; height: 38px; padding: 0 12px 0 14px">'
        f'<span style="color: var(--color-ink-dim)">{ic("terminal", 14)}</span><span style="{MONO}; font-size: 12.5px">{cmd}</span><span style="flex: 1"></span>'
        f'{pill("Tests " + passed + " ✓", "success")}{meta(dur)}</div>'
        f'<div style="padding: 0 14px 12px 37px; {MONO}; font-size: 12px; line-height: 1.65; color: var(--color-ink-muted)">{rows}</div></div>'
    )


def answer(title, body):
    return (f'<div style="display: grid; gap: 8px"><h3 style="margin: 0; font-size: var(--text-title); font-weight: 600; letter-spacing: -0.2px">{title}</h3>'
            f'<div style="display: grid; gap: 10px; font-size: var(--text-body); line-height: 1.6; color: var(--color-ink)">{body}</div></div>')


def actions_row(extra=""):
    b = "".join(btn("", "ghost", i, True) for i in ("copy", "volume", "message"))
    return f'<div style="display: flex; align-items: center; gap: 2px; margin-left: -6px">{b}{extra}</div>'


def working(agent_text, step, elapsed, steps_n, plan=None):
    pl = (f'<span style="display: inline-flex; align-items: center; gap: 8px">{meta(plan[0])}'
          f'<span style="width: 64px; height: 4px; border-radius: 2px; background: var(--color-wash); overflow: hidden; display: inline-block">'
          f'<span style="display: block; width: {plan[1]}px; height: 4px; background: var(--color-status-working)"></span></span></span>') if plan else ""
    return (
        '<div style="display: grid; gap: 10px; padding: 14px 16px; border-radius: var(--radius-lg); '
        'background: color-mix(in srgb, var(--color-status-working) 7%, var(--color-surface-raised)); box-shadow: var(--glow-working)">'
        '<div style="display: flex; align-items: center; gap: 10px">'
        f'<span style="width: 18px; height: 18px; border-radius: 50%; box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--color-status-working) 25%, transparent); '
        f'border-top: 2px solid var(--color-status-working); box-sizing: border-box; flex: none"></span>'
        f'<b style="font-size: var(--text-note); font-weight: 600; color: var(--color-status-working)">Arbeitet · {elapsed}</b>{meta("· " + steps_n)}'
        f'<span style="flex: 1"></span>{pl}{btn("Stopp", "secondary", "pause", True)}</div>'
        f'<div style="display: flex; align-items: center; gap: 9px; font-size: var(--text-note); color: var(--color-ink-muted)">'
        f'<span style="color: var(--color-ink-dim)">{ic("edit", 14)}</span>{step}</div>'
        f'<div style="font-size: var(--text-body); color: var(--color-ink); line-height: 1.55">{agent_text}</div></div>'
    )


# ------------------------------------------------------------- composer

def ctx_ring(pct, size=20):
    deg = int(pct * 3.6)
    inner = size - 6
    return (f'<span title="Kontext {pct} %" style="display: inline-flex; align-items: center; gap: 6px; font-size: var(--text-body-sm); color: var(--color-ink-muted)">'
            f'<span style="width: {size}px; height: {size}px; border-radius: 50%; flex: none; display: inline-flex; align-items: center; justify-content: center; '
            f'background: conic-gradient(var(--color-brand) {deg}deg, var(--color-border-strong) {deg}deg)">'
            f'<span style="width: {inner}px; height: {inner}px; border-radius: 50%; background: var(--color-elevated)"></span></span>{pct} %</span>')


def model_chip(model="claude-opus-4-5", open_=False):
    bg = "var(--color-accent)" if open_ else "var(--color-field)"
    return (f'<span role="button" style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 8px 0 10px; border-radius: var(--radius-pill); '
            f'background: {bg}; {MONO}; font-size: 11.5px; color: var(--color-ink)">{ic("sparkles", 12)}{model}{ic("chevron-down", 12)}</span>')


AGENT_NAMES = {"omp": "omp", "claude": "Claude Code", "codex": "Codex", "shell": "Terminal"}


def composer(text=None, agent="omp", model="claude-opus-4-5",
             pct=38, chips=True, top="", working_=False, model_open=False, send_ready=False, extra_left=""):
    if text is None:
        text = f'<span style="color: var(--color-ink-dim)">Nachricht an {AGENT_NAMES[agent]} …</span>'
    sug = ""
    if chips:
        sug = ('<div style="display: flex; gap: 6px; padding: 0 4px 8px; overflow: hidden">'
               + "".join(f'<span style="flex: none; height: 26px; padding: 0 11px; display: inline-flex; align-items: center; border-radius: var(--radius-pill); '
                         f'background: var(--color-surface-raised); box-shadow: var(--shadow-card); font-size: var(--text-body-sm); color: var(--color-ink-muted)">{c}</span>'
                         for c in ("Tests laufen lassen und Fehler beheben", "Fasse zusammen, was du gemacht hast", "Committen", "Erkläre den Diff"))
               + '</div>')
    send = (f'<span style="width: 32px; height: 32px; border-radius: 50%; background: var(--color-field); color: var(--color-ink); display: inline-flex; align-items: center; justify-content: center; box-shadow: inset 0 0 0 1px var(--color-border-strong)">'
            f'<span style="width: 10px; height: 10px; border-radius: 2px; background: var(--color-ink)"></span></span>') if working_ else (
            f'<span style="width: 32px; height: 32px; border-radius: 50%; background: var(--color-brand); color: var(--color-on-brand); display: inline-flex; align-items: center; justify-content: center; '
            f'opacity: {1 if send_ready else 0.55}">{ic("send", 16, stroke=2.25)}</span>')
    live = (f'<span role="button" style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border-radius: var(--radius-pill); '
            f'background: color-mix(in srgb, var(--color-live) 14%, transparent); color: var(--color-live); font-size: var(--text-body-sm); font-weight: 600">{ic("wave", 13)}Live</span>')
    return (
        f'<div style="display: grid">{sug}'
        '<div style="display: grid; gap: 8px; padding: 12px 12px 10px 16px; border-radius: var(--radius-composer); background: var(--color-elevated); box-shadow: var(--shadow-float)">'
        f'{top}<div style="min-height: 24px; font-size: var(--text-body); line-height: 1.5; padding-right: 4px">{text}</div>'
        '<div style="display: flex; align-items: center; gap: 4px; margin-left: -6px">'
        f'{btn("", "ghost", "plus", True)}{btn("", "ghost", "paperclip", True)}'
        f'<span role="button" style="display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: var(--radius-md); color: var(--color-ink-muted); {MONO}; font-size: 14px">/</span>'
        f'<span role="button" style="display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: var(--radius-md); color: var(--color-ink-muted); {MONO}; font-size: 13px">@</span>'
        f'{extra_left}<span style="flex: 1"></span>{model_chip(model, model_open)}<span style="width: 6px"></span>{ctx_ring(pct)}<span style="width: 6px"></span>'
        f'{btn("", "ghost", "mic", True)}{live}<span style="width: 4px"></span>{send}</div></div></div>'
    )


# ------------------------------------------------------------- layout

def rail(note=False, active=0.78):
    """Übersicht – slim minimap rail at the right edge of the chat."""
    ticks = []
    marks = [(0.08, "u"), (0.12, "a"), (0.2, "s"), (0.31, "a"), (0.38, "u"), (0.44, "s"), (0.52, "a"), (0.6, "u"), (0.66, "s"), (0.74, "a"), (0.86, "u"), (0.92, "w")]
    H = 660
    for p, k in marks:
        col = {"u": "var(--color-brand)", "a": "var(--color-ink-muted)", "s": "var(--color-border-strong)", "w": "var(--color-status-working)"}[k]
        w = {"u": 10, "a": 14, "s": 6, "w": 14}[k]
        ticks.append(f'<span style="position: absolute; right: 4px; top: {int(p * H)}px; width: {w}px; height: 3px; border-radius: 2px; background: {col}"></span>')
    if note:
        ticks.append(f'<span style="position: absolute; right: -2px; top: {int(0.44 * H) - 6}px; width: 22px; height: 14px; border-radius: 4px; background: var(--color-status-waiting); '
                     f'box-shadow: var(--glow-waiting)"></span>')
    win = f'<span style="position: absolute; right: 0; top: {int(active * H) - 60}px; width: 22px; height: 150px; border-radius: 6px; background: var(--color-wash)"></span>'
    return (f'<div aria-label="Übersicht" style="position: absolute; right: 10px; top: 16px; width: 22px; height: {H}px">{win}{"".join(ticks)}</div>')


def chat_main(stream, comp, col=760, rail_on=True, overlay="", top_pad=0, pad=None):
    pad = pad or (186 if "Tests laufen lassen" in comp else 136)
    return (
        f'<div style="position: absolute; left: 0; top: 0; right: 0; bottom: 0; display: flex; flex-direction: column; justify-content: {"flex-start" if top_pad else "flex-end"}; align-items: center; '
        f'padding: {top_pad}px 0 0">'
        f'<div style="width: {col}px; display: grid; gap: 22px; padding: 0 0 {pad}px">{stream}</div></div>'
        '<div style="position: absolute; left: 0; right: 0; top: 0; height: 40px; background: linear-gradient(var(--color-surface), transparent)"></div>'
        '<div style="position: absolute; left: 0; right: 0; bottom: 0; height: 150px; background: linear-gradient(transparent, var(--color-surface) 45%)"></div>'
        f'<div style="position: absolute; left: 50%; bottom: 18px; width: {col}px; margin-left: -{col // 2}px">{comp}</div>'
        f'{rail() if rail_on is True else (rail_on or "")}{overlay}'
    )


def crumbs(space, hue, agent, title, extra=""):
    return (f'<span style="width: 3px; height: 14px; border-radius: 2px; background: var({hue}); flex: none"></span>'
            f'<span>{space}</span>{ic("chevron-right", 13)}{badge(agent, 20)}'
            f'<b style="color: var(--color-ink); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</b>{extra}')


def seg(items, sel):
    return ('<span style="display: inline-flex; padding: 2px; border-radius: var(--radius-pill); background: var(--color-field)">'
            + "".join(f'<span style="height: 26px; padding: 0 11px; display: inline-flex; align-items: center; border-radius: var(--radius-pill); font-size: var(--text-body-sm); font-weight: 550; '
                      + ("background: var(--color-elevated); box-shadow: var(--shadow-card); color: var(--color-ink)" if i == sel else "color: var(--color-ink-muted)") + f'">{t}</span>'
                      for i, t in enumerate(items)) + '</span>')


def top_actions(active=None):
    def ib(name):
        st = "background: var(--color-accent); color: var(--color-ink)" if name == active else "color: var(--color-ink-muted)"
        return (f'<span role="button" style="display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; border-radius: var(--radius-md); {st}">{ic(name, 16)}</span>')
    return seg(["Chat", "Terminal"], 0) + '<span style="width: 4px"></span>' + "".join(ib(n) for n in ("search", "git", "globe", "panel-right", "more"))


TENDR = dict(nav="space", space="tendr", session="TENDR-412 Pairing-Code")
TENDR_CRUMBS = crumbs("tendr", "--color-hue-cyan", "omp", "TENDR-412 Pairing-Code")

# ------------------------------------------------------------- shared content

U1 = user_msg("Der Pairing-Code soll nach 10 Minuten ablaufen. Bau das bitte ein und schreib einen Test dafür.", "14:02")

DIFF = diff_card("server/src/pairing.ts", [
    (" ", 41, "{k:export function} {f:createCode}() {"),
    (" ", 42, "  {k:const} code = {f:randomDigits}({n:6});"),
    ("-", 43, "  store.codes.{f:set}(code, { createdAt: Date.{f:now}() });"),
    ("+", 43, "  {k:const} now = Date.{f:now}();"),
    ("+", 44, "  store.codes.{f:set}(code, { createdAt: now, expiresAt: now + CODE_TTL_MS });"),
], 4, 1)

ANSWER = answer("Ablauf eingebaut", (
    f'<p style="margin: 0">Pairing-Codes laufen jetzt nach <b>10 Minuten</b> ab. Die Dauer steht als {code("CODE_TTL_MS")} in {code("server/src/config.ts")}; '
    f'ein abgelaufener Code wird beim Koppeln mit {code("410 code_expired")} abgelehnt.</p>'
    + code_block("TypeScript", "server/src/pairing.ts", [
        "{k:if} (entry.expiresAt &lt; Date.{f:now}()) {",
        "  store.codes.{f:delete}(code);",
        "  {k:throw new} {t:PairError}({s:\"code_expired\"}, {n:410});",
        "}"], 58)
    + '<p style="margin: 0; color: var(--color-ink-muted)">Der neue Test prüft das mit Fake-Timern: Code nach 9:59 gültig, nach 10:01 abgelehnt.</p>'))

SUMMARY = summary(["14 Schritte", "3 Dateien", ok("Tests 3/3")], "2:41 min")

TURN1 = (f'<div style="display: grid; gap: 14px">{agent_head("omp", "omp", "claude-opus-4-5", "14:06")}{SUMMARY}{DIFF}{ANSWER}'
         f'{actions_row()}</div>')

U2 = user_msg("Super. Jetzt noch die Meldung in der iPhone-App anpassen – statt „Pairing failed (401)“ soll da auf Deutsch stehen, dass der Code abgelaufen ist.", "14:09")

WORK = (f'<div style="display: grid; gap: 12px">{agent_head("omp", "omp", "claude-opus-4-5", "14:09")}'
        f'{summary(["5 Schritte", "1 Datei"], "0:42 min", icons=("file", "search", "edit"))}'
        + working("Ich habe die Stelle gefunden: <b>PairView.swift</b> zeigt bei jedem Fehler den HTTP-Status. Ich ergänze einen eigenen Fall für "
                  + code("code_expired") + " und passe den Text an.", 'Bearbeitet <span style="' + MONO + '; font-size: 12.5px; color: var(--color-ink)">ios/Sources/Hollr/Pair/PairView.swift</span>',
                  "0:42", "Schritt 6", ("Plan 3/4", 48)) + '</div>')


# ------------------------------------------------------------- frames

def f_working(theme="hollr-next", title="Chat · Arbeitet"):
    stream = U1 + TURN1 + U2 + WORK
    comp = composer(working_=True, chips=False)
    return desktop(title, chat_main(stream, comp), crumbs=TENDR_CRUMBS, actions=top_actions(), theme=theme, **TENDR)


STEPS = [
    ("file", "Read", "server/src/pairing.ts", "142 Zeilen", "14:02:11", None),
    ("file", "Read", "server/test/pairing.test.ts", "88 Zeilen", "14:02:13", None),
    ("search", "Grep", "createdAt", "4 Treffer in server/", "14:02:20", None),
    ("edit", "Edit", "server/src/pairing.ts", '<span style="color: var(--color-diff-added)">+4</span> <span style="color: var(--color-diff-removed)">−1</span>', "14:03:02", "diff"),
    ("edit", "Edit", "server/src/config.ts", '<span style="color: var(--color-diff-added)">+1</span>', "14:03:15", None),
    ("plus", "Write", "server/test/pairing-expiry.test.ts", '<span style="color: var(--color-diff-added)">+38</span> · neu', "14:03:58", None),
    ("terminal", "Bash", "bun test server/test/pairing", "1,2 s", "14:04:30", "test"),
]


def timeline():
    rows = []
    for i, (icn, verb, target, m, t, exp) in enumerate(STEPS):
        last = i == len(STEPS) - 1
        line = "" if last else '<span style="position: absolute; left: 13px; top: 30px; bottom: -6px; width: 2px; background: var(--color-wash)"></span>'
        tone = "var(--color-success)" if icn == "terminal" else "var(--color-ink-muted)"
        node = (f'<span style="position: absolute; left: 2px; top: 6px; width: 24px; height: 24px; border-radius: 50%; background: var(--color-field); '
                f'display: inline-flex; align-items: center; justify-content: center; color: {tone}">{ic(icn, 12)}</span>')
        body = ""
        if exp == "diff":
            body = '<div style="padding: 8px 0 6px">' + diff_card("server/src/pairing.ts", [
                ("-", 43, "  store.codes.{f:set}(code, { createdAt: Date.{f:now}() });"),
                ("+", 43, "  {k:const} now = Date.{f:now}();"),
                ("+", 44, "  store.codes.{f:set}(code, { createdAt: now, expiresAt: now + CODE_TTL_MS });")], 4, 1) + '</div>'
        if exp == "test":
            body = '<div style="padding: 8px 0 4px">' + test_card("bun test server/test/pairing", [
                '<span style="color: var(--color-success)">✓</span> pairing › accepts a fresh code <span style="color: var(--color-ink-dim)">[0.4ms]</span>',
                '<span style="color: var(--color-success)">✓</span> pairing › rejects a used code <span style="color: var(--color-ink-dim)">[0.2ms]</span>',
                '<span style="color: var(--color-success)">✓</span> pairing › rejects a code after 10 minutes <span style="color: var(--color-ink-dim)">[0.18ms]</span>',
                '<span style="color: var(--color-ink-dim)">3 pass · 0 fail · Exit 0</span>']) + '</div>'
        sel = "background: var(--color-wash);" if exp else ""
        rows.append(
            f'<div style="position: relative; padding: 0 0 0 38px">{line}{node}'
            f'<div style="display: flex; align-items: center; gap: 9px; height: 36px; padding: 0 10px; margin-left: -8px; border-radius: var(--radius-md); {sel}">'
            f'<b style="font-size: var(--text-note); font-weight: 600; width: 40px; flex: none">{verb}</b>'
            f'<span style="{MONO}; font-size: 12.5px; color: var(--color-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{target}</span>'
            f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-dim); white-space: nowrap">{m}</span><span style="flex: 1"></span>'
            f'<span style="{MONO}; font-size: 11px; color: var(--color-ink-dim)">{t}</span>'
            f'<span style="color: var(--color-ink-dim)">{ic("chevron-down" if exp else "chevron-right", 13)}</span></div>{body}</div>')
    more = ('<div style="display: flex; align-items: center; gap: 8px; padding: 2px 0 0 38px; font-size: var(--text-body-sm); color: var(--color-ink-dim)">'
            f'{ic("plus", 12)}7 weitere Schritte · Read ×4 · Grep ×3 <span style="color: var(--color-brand)">einblenden</span></div>')
    return f'<div style="display: grid; gap: 4px; padding: 6px 4px 4px 8px">{"".join(rows)}{more}</div>'


def f_steps():
    head = summary(["14 Schritte", "3 Dateien", ok("Tests 3/3")], "2:41 min", open_=True)
    filt = ('<div style="display: flex; gap: 6px; padding: 10px 0 0 8px">'
            + pill("Alle 14", "brand") + pill("Dateien 3") + pill("Befehle 2") + pill("Suchen 5") + pill("Lesen 4")
            + '<span style="flex: 1"></span>' + btn("Alle aufklappen", "ghost", "chevron-down", True) + '</div>')
    turn = (f'<div style="display: grid; gap: 12px">{agent_head("omp", "omp", "claude-opus-4-5", "14:06")}'
            f'<div style="border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card); padding: 4px 4px 12px">{head}{filt}{timeline()}</div>'
            + answer("Ablauf eingebaut", f'<p style="margin: 0">Pairing-Codes laufen jetzt nach <b>10 Minuten</b> ab. Die Dauer steht als {code("CODE_TTL_MS")} in {code("server/src/config.ts")}.</p>')
            + '</div>')
    stream = turn
    comp = composer(chips=False)
    return desktop("Chat · Schritte offen", chat_main(stream, comp, top_pad=12), crumbs=TENDR_CRUMBS, actions=top_actions(), **TENDR)


HOLLR = dict(nav="space", space="hollr", session="Recto-Export")
HOLLR_CRUMBS = crumbs("hollr", "--color-hue-purple", "claude", "Recto-Export")


def big_choice(n, title, sub, sel=False, rec=False):
    st = ("background: color-mix(in srgb, var(--color-brand) 14%, var(--color-surface-raised)); box-shadow: inset 0 0 0 1.5px var(--color-brand)" if sel
          else "background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border)")
    r = pill("empfohlen", "brand") if rec else ""
    return (f'<div role="button" style="display: flex; align-items: center; gap: 14px; min-height: 58px; padding: 10px 14px; border-radius: var(--radius-row); {st}">'
            f'<span style="width: 26px; height: 26px; border-radius: 8px; flex: none; display: inline-flex; align-items: center; justify-content: center; '
            f'{MONO}; font-size: 12px; font-weight: 700; background: var(--color-elevated); color: var(--color-ink-muted); box-shadow: inset 0 0 0 1px var(--color-border-strong)">{n}</span>'
            f'<span style="flex: 1; display: grid; gap: 2px"><span style="display: flex; align-items: center; gap: 8px; font-size: var(--text-subheading); font-weight: 600">{title}{r}</span>'
            f'<span style="font-size: var(--text-note); color: var(--color-ink-muted)">{sub}</span></span>'
            f'<span style="color: var(--color-ink-dim)">{ic("chevron-right", 16)}</span></div>')


UQ = user_msg("Exportiere die Next-Frames als PNG für das README – Inbox, Chat und Übersicht reichen.", "15:20")
CC_HEAD = agent_head("claude", "Claude Code", "claude-opus-4-5", "15:21")


def waiting_card(icon, label, inner, tabs=""):
    return (
        '<div style="display: grid; gap: 14px; padding: 16px; border-radius: var(--radius-lg); '
        'background: color-mix(in srgb, var(--color-status-waiting) 7%, var(--color-surface-raised)); box-shadow: var(--glow-waiting)">'
        f'<div style="display: flex; align-items: center; gap: 8px; color: var(--color-status-waiting); font-size: var(--text-note); font-weight: 600">'
        f'{ic(icon, 16)}<span>{label}</span><span style="flex: 1"></span>{tabs}</div>{inner}</div>'
    )


def f_question():
    tabs = ('<span style="display: inline-flex; gap: 4px; font-weight: 500">'
            + pill("1 · Auflösung", "waiting") + pill("2 · Ablage") + '</span>')
    q = waiting_card("help", "Claude Code fragt · wartet seit 2 min", (
        '<div style="font-size: var(--text-title); font-weight: 600; line-height: 1.35">In welcher Auflösung soll ich die Frames exportieren?</div>'
        '<div style="display: grid; gap: 8px">'
        + big_choice(1, "@2x · 2560 × 1640", "Scharf auf Retina, etwa 1,2 MB je Bild", sel=True, rec=True)
        + big_choice(2, "@1x · 1280 × 820", "Kleiner, reicht für GitHub")
        + big_choice(3, "Beides", "@2x nach docs/screens, @1x ins README")
        + '<div style="display: flex; align-items: center; gap: 10px; height: 44px; padding: 0 14px; border-radius: var(--radius-row); box-shadow: inset 0 0 0 1px var(--color-border); color: var(--color-ink-dim); font-size: var(--text-note)">'
        + ic("edit", 14) + 'Eigene Antwort …<span style="flex: 1"></span></div></div>'
        '<div style="display: flex; align-items: center; gap: 8px; font-size: var(--text-body-sm); color: var(--color-ink-dim)">'
        '<span>1–3 wählen · ⌘⏎ antworten · Esc schließen</span><span style="flex: 1"></span>' + btn("Antworten", "primary", None, True) + '</div>'), tabs)
    turn = (f'<div style="display: grid; gap: 12px">{CC_HEAD}{summary(["6 Schritte", "Frames gefunden: 3"], "0:31 min", icons=("folder", "search", "file"))}'
            f'<p style="margin: 0; line-height: 1.6">Ich habe die drei Seiten in {code("pages/next-*.html")} gefunden. Bevor ich exportiere, zwei kurze Fragen:</p>{q}</div>')
    choices = ('<div style="display: flex; gap: 6px; flex-wrap: wrap">'
               + "".join(f'<span role="button" style="display: inline-flex; align-items: center; gap: 7px; height: 30px; padding: 0 12px; border-radius: var(--radius-pill); '
                         f'font-size: var(--text-note); font-weight: 500; {st}"><span style="{MONO}; font-size: 11px; opacity: 0.7">{n}</span>{t}</span>'
                         for n, t, st in (("1", "@2x", "background: var(--color-brand); color: var(--color-on-brand)"),
                                          ("2", "@1x", "background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border)"),
                                          ("3", "Beides", "background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border)")))
               + '</div>')
    top = (f'<div style="display: flex; align-items: center; gap: 10px; font-size: var(--text-body-sm); color: var(--color-status-waiting); font-weight: 600">'
           f'{ic("help", 14)}Antwort auf Frage 1 von 2</div>{choices}')
    comp = composer(agent="claude", top=top, chips=False)
    return desktop("Chat · Frage", chat_main(UQ + turn, comp, pad=180), crumbs=HOLLR_CRUMBS, actions=top_actions(), **HOLLR)


def f_permission():
    cmd = ('<div style="border-radius: var(--radius-row); background: var(--color-field); padding: 12px 14px; display: grid; gap: 8px">'
           f'<div style="display: flex; align-items: center; gap: 8px; font-size: var(--text-body-sm); color: var(--color-ink-dim)">{ic("terminal", 13)}Bash'
           f'<span>· in</span><span style="{MONO}; color: var(--color-ink-muted)">~/hollr</span><span>· workr</span><span style="flex: 1"></span>{btn("", "ghost", "copy", True)}</div>'
           f'<div style="{MONO}; font-size: 13px; line-height: 1.7; color: var(--color-ink)">'
           '<span style="color: var(--color-danger)">rm -rf</span> docs/screens <span style="color: var(--color-ink-dim)">&amp;&amp;</span> mkdir -p docs/screens <span style="color: var(--color-ink-dim)">\\</span><br>'
           '&nbsp;&nbsp;<span style="color: var(--color-ink-dim)">&amp;&amp;</span> <span style="color: var(--color-syntax-function)">npx</span> recto export --frames <span style="color: var(--color-syntax-string)">"next-*"</span> --scale <span style="color: var(--color-syntax-number)">2</span> --out docs/screens</div></div>')
    risk = (f'<div style="display: flex; align-items: center; gap: 8px; font-size: var(--text-note); color: var(--color-warning)">{ic("alert", 14)}'
            f'Löscht den Ordner <span style="{MONO}; font-size: 12.5px">docs/screens</span> (24 Dateien, nicht in Git ignoriert)</div>')
    buttons = ('<div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">'
               + '<span role="button" style="display: inline-flex; align-items: center; gap: 8px; height: 38px; padding: 0 16px; border-radius: var(--radius-md); background: var(--color-brand); color: var(--color-on-brand); font-size: var(--text-note); font-weight: 600">'
               + ic("check", 15, stroke=2.25) + 'Erlauben<span style="font-size: 11px; opacity: 0.7">1</span></span>'
               + '<span role="button" style="display: inline-flex; align-items: center; gap: 8px; height: 38px; padding: 0 14px; border-radius: var(--radius-md); background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border); font-size: var(--text-note); font-weight: 500">'
               + ic("shield", 15) + f'Immer erlauben in hollr <span style="{MONO}; font-size: 11px; padding: 1px 6px; border-radius: 5px; background: var(--color-wash); color: var(--color-ink-muted)">npx recto export *</span><span style="font-size: 11px; opacity: 0.7">2</span></span>'
               + '<span style="flex: 1"></span>'
               + '<span role="button" style="display: inline-flex; align-items: center; gap: 8px; height: 38px; padding: 0 14px; border-radius: var(--radius-md); background: color-mix(in srgb, var(--color-danger) 12%, transparent); color: var(--color-danger); font-size: var(--text-note); font-weight: 600">'
               + ic("x", 15) + 'Ablehnen<span style="font-size: 11px; opacity: 0.7">3</span></span></div>')
    perm = waiting_card("shield", "Freigabe · Claude Code möchte einen Befehl ausführen", (
        '<div style="font-size: var(--text-subheading); line-height: 1.5">Alte Screenshots löschen und die Next-Frames neu in <b>@2x</b> exportieren.</div>'
        + cmd + risk + buttons
        + '<div style="display: flex; gap: 6px; align-items: center; font-size: var(--text-body-sm); color: var(--color-ink-dim)">'
        + ic("message", 13) + 'Ablehnen mit Hinweis: einfach unten schreiben.</div>'),
        meta("wartet seit 0:48"))
    turn = (f'<div style="display: grid; gap: 12px">{CC_HEAD}{summary(["8 Schritte", "2 Antworten: @2x · docs/screens"], "1:12 min", icons=("help", "folder", "file"))}{perm}</div>')
    top = (f'<div style="display: flex; align-items: center; gap: 8px; font-size: var(--text-body-sm); color: var(--color-status-waiting); font-weight: 600">'
           f'{ic("shield", 14)}Claude Code wartet auf deine Freigabe<span style="flex: 1"></span>'
           f'{btn("Erlauben", "primary", None, True)}{btn("Ablehnen", "danger", None, True)}</div>')
    comp = composer(agent="claude", top=top, chips=False, model="claude-opus-4-5", pct=21)
    prev = ('<div style="display: flex; align-items: center; gap: 10px; font-size: var(--text-body-sm); color: var(--color-ink-dim)"><span style="flex: 1; height: 1px; background: var(--color-border)"></span>'
            f'Sitzung gestartet · 15:19 · {code("~/hollr")} · workr<span style="flex: 1; height: 1px; background: var(--color-border)"></span></div>') + UQ
    return desktop("Chat · Freigabe", chat_main(prev + turn, comp, pad=176), crumbs=HOLLR_CRUMBS, actions=top_actions(), **HOLLR)


def waveform(n=56, h=44, seed=7):
    import math
    bars = []
    for i in range(n):
        v = abs(math.sin(i * 0.47 + seed) * math.cos(i * 0.19)) * 0.85 + 0.12
        if i > n * 0.72:
            v *= 0.35
        bh = max(4, int(v * h))
        op = 1 if i < n * 0.72 else 0.4
        bars.append(f'<span style="width: 3px; height: {bh}px; border-radius: 2px; background: var(--color-live); opacity: {op}; flex: none"></span>')
    return f'<span style="display: flex; align-items: center; gap: 3px; height: {h}px">{"".join(bars)}</span>'


def spoken(text, time, dur):
    return (f'<div style="display: grid; gap: 8px">{agent_head("omp", "omp", "claude-opus-4-5", time, pill(ic("volume", 12) + " vorgelesen · " + dur, "live"))}'
            f'<div style="font-size: var(--text-subheading); line-height: 1.6">{text}</div></div>')


def f_live():
    stream = (
        user_msg("Wie weit bist du mit den Limits auf dem Dashboard?", "16:40", voice="0:03")
        + spoken("Die Abfrage der Claude-Limits steht, pro Server kommt jetzt ein Wert zurück. Offen ist noch die Anzeige: ich würde einen schmalen Balken unter jeden Server legen.", "16:40", "0:11")
        + user_msg("Ja, Balken. Und ab achtzig Prozent bitte gelb, ab fünfundneunzig rot.", "16:41", voice="0:05")
        + f'<div style="display: grid; gap: 12px">{agent_head("omp", "omp", "claude-opus-4-5", "16:41")}'
        + summary(["4 Schritte", "2 Dateien", '<span style="color: var(--color-status-working)">läuft</span>'], "0:18 min", icons=("search", "edit", "terminal"))
        + diff_card("app/Sources/Dashboard/LimitBar.swift", [
            ("+", 12, "    {k:var} tint: {t:Color} {"),
            ("+", 13, "        {k:if} used &gt;= {n:0.95} { {k:return} .red }"),
            ("+", 14, "        {k:if} used &gt;= {n:0.8} { {k:return} .yellow }"),
            ("+", 15, "        {k:return} .accentColor"),
        ], 6, 0, lang="SW") + '</div>')
    dock = (
        '<div style="display: grid; gap: 10px; padding: 14px 16px 12px; border-radius: var(--radius-composer); '
        'background: color-mix(in srgb, var(--color-live) 8%, var(--color-elevated)); box-shadow: var(--glow-live), var(--shadow-float)">'
        '<div style="display: flex; align-items: center; gap: 14px">'
        '<span style="width: 44px; height: 44px; border-radius: 50%; flex: none; background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--color-live) 65%, white), var(--color-live) 70%); '
        f'box-shadow: var(--glow-live); display: inline-flex; align-items: center; justify-content: center; color: #04120b">{ic("mic", 20, stroke=2)}</span>'
        '<span style="display: grid; gap: 1px; flex: none"><b style="font-size: var(--text-subheading); font-weight: 650">Live</b>'
        '<span style="font-size: var(--text-body-sm); color: var(--color-live)">hört zu · 4:12</span></span>'
        f'<span style="flex: 1; min-width: 0; display: flex; justify-content: center; overflow: hidden">{waveform()}</span>'
        f'{btn("", "secondary", "volume")}{btn("", "secondary", "mic")}'
        f'<span role="button" style="width: 36px; height: 36px; border-radius: 50%; background: var(--color-danger); color: white; display: inline-flex; align-items: center; justify-content: center; flex: none">{ic("x", 17, stroke=2.25)}</span></div>'
        '<div style="display: flex; align-items: center; gap: 8px; font-size: var(--text-note); color: var(--color-ink-muted)">'
        f'<span style="color: var(--color-live)">{ic("wave", 14)}</span><span style="font-style: italic">„… und schreib mir kurz, wenn der Build durch ist“</span>'
        '<span style="flex: 1"></span>' + meta("Plan 3/5 · Farben für Limits") + '</div>'
        '<div style="display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 6px 0 12px; border-radius: var(--radius-md); background: var(--color-field); font-size: var(--text-note); color: var(--color-ink-dim)">'
        f'Sprich oder tippe …<span style="flex: 1"></span>{model_chip()}{ctx_ring(46, 16)}</div></div>')
    crumbs_ = crumbs("hollr", "--color-hue-purple", "omp", "Dashboard-Limits")
    return desktop("Chat · Live-Gespräch", chat_main(stream, dock, pad=172), crumbs=crumbs_, actions=top_actions(), nav="space", space="hollr", session="Dashboard-Limits", live=True)



def write_page(name, frames, title, renames=None):
    """Write pages/<name>.html, carrying Recto's existing frame-root node ids over by artboard title."""
    import os
    path = OUT + name + ".html"
    html = page(frames, title)
    if os.path.exists(path):
        old = open(path).read()
        ids = dict(re.findall(r'<main data-artboard="([^"]*)"[^>]*?data-node-id="([^"]*)"', old))
        for new, old_t in (renames or {}).items():
            if old_t in ids and new not in ids:
                ids[new] = ids.pop(old_t)
        for t, nid in ids.items():
            html = html.replace(f'<main data-artboard="{t}"', f'<main data-artboard="{t}" data-node-id="{nid}"', 1)
    open(path, "w").write(html)
    print("wrote", path, len(html))


if __name__ == "__main__":
    write_page("next-chat", [f_working(), f_steps(), f_question(), f_permission(), f_live(), f_working("hollr-next-light", "Chat · Hell")], "Chat",
               renames={"Chat · Freigabe": "Chat · Berechtigung"})
