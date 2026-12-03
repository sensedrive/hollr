"""Hollr Next – cover (presentation) and design-system showcase pages.
Writes pages/next-cover.html and pages/next-system.html in /Users/martin/projects/hollr/design."""
import re
import sys

sys.path.insert(0, "/tmp/hollr-next")
from next_kit import *  # noqa: F401,F403
from next_kit import _count, _machine, _nav, sidebar, tabbar

ROOT = "/Users/martin/projects/hollr/design"


# ---------------------------------------------------------------- shared helpers

def frame(title, inner, w=1600, h=1000, theme="hollr-next", bg="var(--color-surface)"):
    return (f'<section data-artboard="{title}" data-design-system="{theme}" style="position: relative; box-sizing: border-box; width: {w}px; height: {h}px; '
            f'overflow: hidden; background: {bg}; color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body)">\n'
            f'{inner}\n</section>\n')


def mini(html, s, w=1280, h=820, radius=14, shadow="var(--shadow-overlay)", style=""):
    """A scaled-down live render of a kit frame (its artboard mark removed so it is not a frame of its own)."""
    html = html.replace('data-artboard="', 'aria-label="')
    return (f'<div style="flex: none; box-sizing: border-box; width: {w * s:.0f}px; height: {h * s:.0f}px; overflow: hidden; border-radius: {radius}px; box-shadow: {shadow}; {style}">'
            f'<div style="width: {w}px; height: {h}px; transform: scale({s}); transform-origin: 0 0">{html}</div></div>')


def phone_mini(html, s, style=""):
    return mini(html, s, 390, 844, round(46 * s), "0 0 0 5px #23252e, 0 0 0 6px rgb(255 255 255 / 10%), var(--shadow-overlay)", style)


def eyebrow(text, tone="var(--color-brand)"):
    return (f'<p style="margin: 0; color: {tone}; font-size: var(--text-note); font-weight: 600; letter-spacing: 1.4px; text-transform: uppercase">{text}</p>')


def mono(text, tone="var(--color-ink)"):
    return (f'<code style="font-family: var(--font-mono); font-size: 0.92em; padding: 1px 6px; border-radius: 6px; background: var(--color-field); color: {tone}">{text}</code>')


def hue_chip(name, hue):
    return (f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: var(--text-body-sm); font-weight: 600; color: var(--color-ink)">'
            f'<span style="width: 3px; height: 12px; border-radius: 2px; background: var({hue})"></span>{name}</span>')


def meta(text):
    return f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-dim); white-space: nowrap">{text}</span>'


def field(placeholder, icon=None, right="", style=""):
    return (f'<div style="display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 12px; box-sizing: border-box; border-radius: var(--radius-md); '
            f'background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border); color: var(--color-ink-dim); font-size: var(--text-note); {style}">'
            f'{ic(icon, 15) if icon else ""}<span style="flex: 1; white-space: nowrap; overflow: hidden">{placeholder}</span>{right}</div>')


def segmented(items, sel=0, style=""):
    segs = "".join(
        f'<span style="display: inline-flex; align-items: center; height: 26px; padding: 0 12px; border-radius: var(--radius-pill); font-size: var(--text-body-sm); font-weight: 500; '
        + ("background: var(--color-elevated); color: var(--color-ink); box-shadow: var(--shadow-card)" if i == sel else "color: var(--color-ink-muted)")
        + f'">{t}</span>' for i, t in enumerate(items))
    return f'<div style="display: inline-flex; gap: 2px; padding: 3px; border-radius: var(--radius-pill); background: var(--color-field); flex: none; {style}">{segs}</div>'


def progress(frac, tone="--color-status-working", w=120):
    return (f'<span style="display: inline-block; flex: none; width: {w}px; height: 4px; border-radius: 2px; background: var(--color-wash); overflow: hidden">'
            f'<span style="display: block; width: {w * frac:.0f}px; height: 4px; border-radius: 2px; background: var({tone})"></span></span>')


def ring(pct, size=22):
    return (f'<span style="display: inline-flex; align-items: center; gap: 6px; font: 500 11px/1 var(--font-mono); color: var(--color-ink-dim)">'
            f'<span style="width: {size}px; height: {size}px; border-radius: 50%; background: conic-gradient(var(--color-brand) {pct * 3.6:.0f}deg, var(--color-wash) 0); '
            f'display: inline-flex; align-items: center; justify-content: center"><span style="width: {size - 6}px; height: {size - 6}px; border-radius: 50%; background: var(--color-elevated)"></span></span>{pct} %</span>')


def composer(agent="omp", width=760, style=""):
    """The one composer of Hollr Next – the chat page's (chat_gen.composer), without suggestion chips, at a fixed width."""
    import chat_gen
    text = f'<span style="color: var(--color-ink-dim)">Nachricht an {agent} … &nbsp;@ Datei &nbsp;/ Befehl</span>'
    return f'<div style="box-sizing: border-box; width: {width}px; {style}">{chat_gen.composer(text, agent=agent, chips=False)}</div>'


def live_orb(size=56, icon=24):
    return (f'<span style="width: {size}px; height: {size}px; border-radius: 50%; flex: none; display: inline-flex; align-items: center; justify-content: center; color: #04120b; '
            f'background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--color-live) 65%, white), var(--color-live) 70%); box-shadow: var(--glow-live), var(--shadow-float)">'
            f'{ic("mic", icon, stroke=2)}</span>')


def cmdk(width=320):
    return (f'<div style="display: flex; align-items: center; gap: 8px; width: {width}px; height: 32px; padding: 0 10px; box-sizing: border-box; border-radius: var(--radius-md); background: var(--color-field); '
            f'color: var(--color-ink-dim); font-size: var(--text-note)">{ic("search", 14)}<span style="flex: 1">Suchen oder Befehl …</span>'
            '<span style="font-size: 11px; padding: 1px 6px; border-radius: 6px; box-shadow: inset 0 0 0 1px var(--color-border-strong)">⌘K</span></div>')


# ---------------------------------------------------------------- new screens used as minis

def inbox_item(agent, title, space, hue, branch, status, tone, when, body, actions, glow=False):
    g = f"box-shadow: var(--glow-{tone}), var(--shadow-card);" if glow else "box-shadow: var(--shadow-card);"
    return (f'<article style="display: grid; gap: 10px; padding: 16px 18px; border-radius: var(--radius-lg); background: var(--color-surface-raised); {g}">'
            f'<div style="display: flex; align-items: center; gap: 10px">{badge(agent)}'
            f'<b style="font-size: var(--text-subheading); font-weight: 600">{title}</b>{hue_chip(space, hue)}'
            f'<span style="display: inline-flex; align-items: center; gap: 4px; font: 12px/1 var(--font-mono); color: var(--color-ink-dim)">{ic("branch", 12)}{branch}</span>'
            f'<span style="flex: 1"></span>{pill(status, tone if tone != "result" else "result", True)}{meta(when)}</div>'
            f'<div style="padding-left: 34px; display: grid; gap: 12px">{body}'
            f'<div style="display: flex; align-items: center; gap: 8px">{actions}</div></div></article>')


def inbox_main(compact=False):
    q = inbox_item("claude", "Recto-Export", "hollr", "--color-hue-purple", "recto-pages", "fragt", "waiting", "vor 3 Min.",
                   '<p style="margin: 0; font-size: var(--text-body)">Soll ich die Seitenleiste als gemeinsames Fragment ablegen oder in jede Seite kopieren?</p>',
                   btn("1 · Fragment", "primary") + btn("2 · Kopieren") + field("Eigene Antwort …", None, ic("mic", 15), "flex: 1; height: 32px"), glow=True)
    p = inbox_item("omp", "TENDR-412 Pairing-Code", "tendr", "--color-hue-cyan", "TENDR-412", "Freigabe", "waiting", "vor 6 Min.",
                   '<div style="display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: var(--radius-md); background: var(--color-field); font: 13px/1.4 var(--font-mono)">'
                   '<span style="color: var(--color-ink-dim)">$</span><span style="flex: 1">bun run db:migrate --env=stage</span><span style="font-family: var(--font-body); font-size: 12px; color: var(--color-ink-dim)">auf workr</span></div>',
                   btn("Erlauben", "primary", "check") + btn("Immer erlauben in tendr") + btn("Ablehnen", "ghost"))
    r = inbox_item("omp", "Kartenansicht", "magicfink", "--color-hue-pink", "main", "fertig", "result", "vor 8 Min.",
                   '<p style="margin: 0; font-size: var(--text-body)">Die Kartenansicht nutzt jetzt das Raster aus DESIGN.md. <span style="color: var(--color-ink-muted)">14 Tests grün · 3 Dateien · +182 −40</span></p>',
                   btn("Ansehen", "secondary", "eye") + btn("Erledigt", "ghost", "check"))
    run = []
    for agent, title, space, hue, step, frac, glow in [
        ("omp", "Dashboard-Limits", "hollr", "--color-hue-purple", "Tests für pooled() schreiben", 4 / 7, True),
        ("codex", "Inbox-Sync", "hollr", "--color-hue-purple", "src/lib/inbox.svelte.ts lesen", 2 / 6, False),
    ]:
        g = "box-shadow: var(--glow-working);" if glow else ""
        run.append(f'<div style="display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 10px 14px; border-radius: var(--radius-row); background: var(--color-surface-raised); {g}">'
                   f'{badge(agent)}<b style="font-size: var(--text-note); font-weight: 600">{title}</b>{hue_chip(space, hue)}'
                   f'<span style="flex: 1; color: var(--color-ink-muted); font-size: var(--text-note); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{step}</span>'
                   f'{progress(frac, w=80)}{meta("12 Min.")}</div>')
    head = ('<div style="display: flex; align-items: flex-end; justify-content: space-between; margin: 4px 0 22px">'
            '<div><h1 style="margin: 0; font-size: var(--text-display); line-height: var(--leading-display); letter-spacing: var(--tracking-display); font-weight: 650">Inbox</h1>'
            '<p style="margin: 6px 0 0; color: var(--color-ink-muted); font-size: var(--text-note)">2 warten · 1 fertig · 4 laufen · 6 ruhig</p></div>'
            f'{segmented(["Alle", "workr", "mac-mini"])}</div>')
    return (f'<div style="width: var(--size-reading); margin: 0 auto; padding: 8px 0 28px">{head}'
            f'{caption("Braucht dich", "3")}<div style="display: grid; gap: 12px; margin-bottom: 26px">{q}{p}{r}</div>'
            f'{caption("Läuft", "4")}<div style="display: grid; gap: 8px">{"".join(run)}</div></div>')


def inbox_desktop(theme="hollr-next"):
    return desktop("Inbox", inbox_main(), nav="inbox", theme=theme,
                   actions=btn("", "ghost", "filter") + btn("Neue Sitzung", "primary", "plus"))


def inbox_phone(theme="hollr-next"):
    def c(agent, title, space, status, tone, body, acts, glow=False):
        g = f"box-shadow: var(--glow-{tone}), var(--shadow-card);" if glow else "box-shadow: var(--shadow-card);"
        return (f'<article style="display: grid; gap: 10px; padding: 14px; border-radius: var(--radius-lg); background: var(--color-surface-raised); {g}">'
                f'<div style="display: flex; align-items: center; gap: 8px">{badge(agent)}<span style="flex: 1; display: grid; line-height: 1.25">'
                f'<b style="font-size: var(--text-subheading); font-weight: 600">{title}</b><span style="font-size: 12px; color: var(--color-ink-dim)">{space}</span></span>{pill(status, tone, True)}</div>'
                f'{body}<div style="display: flex; gap: 8px">{acts}</div></article>')
    body = ('<p style="margin: 0 0 12px; color: var(--color-ink-muted); font-size: var(--text-note)">2 warten · 1 fertig · 4 laufen</p><div style="display: grid; gap: 12px">'
            + c("claude", "Recto-Export", "hollr · workr", "fragt", "waiting",
                '<p style="margin: 0">Seitenleiste als Fragment ablegen oder in jede Seite kopieren?</p>',
                btn("1 · Fragment", "primary") + btn("2 · Kopieren"), True)
            + c("omp", "TENDR-412", "tendr · workr", "Freigabe", "waiting",
                '<p style="margin: 0; padding: 8px 10px; border-radius: var(--radius-md); background: var(--color-field); font: 12px/1.4 var(--font-mono)">bun run db:migrate --env=stage</p>',
                btn("Erlauben", "primary") + btn("Ablehnen", "ghost"))
            + c("omp", "Kartenansicht", "magicfink · mac-mini", "fertig", "result",
                '<p style="margin: 0; color: var(--color-ink-muted)">14 Tests grün · 3 Dateien</p>', btn("Ansehen"))
            + '</div>')
    return iphone("Inbox", body, tab="inbox", theme=theme, top_right=btn("", "ghost", "filter"))


def chat_main():
    user = ('<div style="display: flex; justify-content: flex-end; margin-bottom: 22px"><p style="margin: 0; max-width: 480px; padding: 10px 14px; border-radius: 16px 16px 4px 16px; '
            'background: var(--color-field)">Lass Pairing-Codes nach 10 Minuten ablaufen und schreib einen Test dafür.</p></div>')
    who = (f'<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 10px">{badge("omp")}<b style="font-size: var(--text-note)">omp</b>'
           f'<span style="font: 12px/1 var(--font-mono); color: var(--color-ink-dim)">claude-opus-4-5</span>{meta("· 14:06")}</div>')
    steps = ('<div style="display: flex; align-items: center; gap: 10px; height: 38px; padding: 0 12px; margin-bottom: 16px; border-radius: var(--radius-row); background: var(--color-surface-raised); '
             f'color: var(--color-ink-muted); font-size: var(--text-note)">{ic("layers", 15)}<span style="flex: 1">12 Schritte · 3 Dateien gelesen · 2 geändert · '
             '<span style="color: var(--color-success)">Tests grün ✓</span></span><span style="color: var(--color-ink-dim)">1 Min. 48 s</span>'
             f'{ic("chevron-down", 15)}</div>')
    text = ('<h3 style="margin: 0 0 8px; font-size: var(--text-title); line-height: var(--leading-title); font-weight: 600">Ablauf eingebaut</h3>'
            f'<p style="margin: 0 0 10px">Pairing-Codes laufen jetzt nach 10 Minuten ab. Die Dauer steht als {mono("CODE_TTL_MS")} in {mono("server/src/pairing.ts")}; '
            'ein abgelaufener Code wird beim Koppeln abgelehnt und gleich gelöscht.</p>'
            '<ul style="margin: 0 0 14px; padding-left: 20px; display: grid; gap: 4px">'
            f'<li>{mono("createCode")} speichert {mono("expiresAt")} mit dem Code</li>'
            f'<li>{mono("redeemCode")} antwortet mit {mono("410 code_expired")} statt 401</li>'
            '<li>Neuer Test mit Fake-Timern: 3 von 3 grün</li></ul>')
    lines = [(" ", "41", "export function createCode(store: Store) {"), ("-", "42", "  store.codes.set(code, { createdAt: Date.now() });"),
             ("+", "42", "  const now = Date.now();"), ("+", "43", "  store.codes.set(code, { createdAt: now, expiresAt: now + CODE_TTL_MS });"),
             (" ", "44", "  return { code };")]
    def hl(t):
        def rep(m):
            w = m.group(0)
            tok = ("keyword" if w in ("export", "function", "const", "return") else "type" if w in ("Store", "Date") else
                   "number" if w.isupper() or w.isdigit() else "function" if m.end() < len(t) and t[m.end()] == "(" else None)
            return f'<span style="color: var(--color-syntax-{tok})">{w}</span>' if tok else w
        return re.sub(r"[A-Za-z_][A-Za-z0-9_]*|\d+", rep, esc(t))
    rows = ""
    for k, n, t in lines:
        bg = {"-": "color-mix(in srgb, var(--color-diff-removed) 12%, transparent)", "+": "color-mix(in srgb, var(--color-diff-added) 12%, transparent)", " ": "transparent"}[k]
        col = {"-": "var(--color-diff-removed)", "+": "var(--color-diff-added)", " ": "var(--color-ink-dim)"}[k]
        rows += (f'<div style="display: flex; gap: 12px; padding: 0 14px; background: {bg}"><span style="width: 22px; text-align: right; color: var(--color-ink-dim)">{n}</span>'
                 f'<span style="width: 10px; color: {col}">{k}</span><span style="white-space: pre">{hl(t)}</span></div>')
    diff = ('<div style="margin-bottom: 16px; border-radius: var(--radius-row); background: var(--color-surface-raised); box-shadow: var(--shadow-card); overflow: hidden">'
            f'<div style="display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 14px; font-size: var(--text-body-sm); color: var(--color-ink-muted)">{ic("file", 13)}'
            '<span style="font-family: var(--font-mono)">server/src/pairing.ts</span><span style="flex: 1"></span><span style="color: var(--color-success)">+4</span><span style="color: var(--color-danger)">−1</span></div>'
            f'<div style="padding: 4px 0 8px; font: 12.5px/1.7 var(--font-mono)">{rows}</div></div>')
    ask = '<p style="margin: 0">Die iPhone-App zeigt dafür noch die alte Meldung – soll ich <span style="color: var(--color-link)">PairView.swift</span> gleich mit anpassen?</p>'
    col = f'<div style="width: var(--size-reading); margin: 0 auto; padding: 12px 0 0">{user}{who}{steps}{text}{diff}{ask}</div>'
    comp = f'<div style="position: absolute; left: 0; right: 0; bottom: 20px; display: flex; justify-content: center">{composer()}</div>'
    return col + comp


def chat_desktop(theme="hollr-next"):
    crumbs = (f'{hue_chip("tendr", "--color-hue-cyan")}{ic("chevron-right", 13)}{badge("omp", 20)}'
              f'<b style="color: var(--color-ink); font-weight: 600">TENDR-412 Pairing-Code</b>{dot("working", 7, True)}')
    actions = btn("", "ghost", "git") + btn("", "ghost", "terminal") + btn("", "ghost", "panel-right")
    return desktop("Chat", chat_main(), nav="space", space="tendr", session="TENDR-412 Pairing-Code", crumbs=crumbs, actions=actions, theme=theme)


# ---------------------------------------------------------------- COVER PAGE

def cover_title():
    glow = ('<div style="position: absolute; left: 0; top: 0; width: 1600px; height: 1000px; '
            'background: radial-gradient(900px 600px at 78% 62%, color-mix(in srgb, var(--color-brand) 16%, transparent), transparent 70%), '
            'radial-gradient(600px 500px at 30% 85%, color-mix(in srgb, var(--color-status-working) 12%, transparent), transparent 70%), '
            'radial-gradient(500px 360px at 8% 0%, color-mix(in srgb, var(--color-live) 7%, transparent), transparent 70%)"></div>')
    head = ('<header style="position: absolute; left: 96px; top: 84px; width: 1408px; display: flex; align-items: flex-start; justify-content: space-between">'
            '<div>'
            f'{eyebrow("Redesign · Dezember 2026")}'
            '<div style="display: flex; align-items: center; gap: 32px; margin-top: 14px">'
            '<img src="../assets/next/hollr-icon.png" width="124" height="124" alt="Hollr-App-Icon" style="display: block; width: 124px; height: 124px; flex: none; border-radius: 28px; box-shadow: 0 0 0 1px var(--color-border-strong), 0 0 48px color-mix(in srgb, var(--color-live) 22%, transparent), var(--shadow-float)">'
            '<h1 style="margin: 0; font-size: 132px; line-height: 0.95; letter-spacing: -4px; font-weight: 700">Hollr <span style="color: var(--color-brand)">Next</span></h1></div>'
            '<p style="margin: 22px 0 0; font-size: 26px; line-height: 1.35; color: var(--color-ink-muted); white-space: nowrap">Erst das, was dich braucht. Dann in Ruhe lesen, was deine Agenten getan haben.</p>'
            '<p style="margin: 10px 0 0; font-size: var(--text-note); color: var(--color-ink-dim)">Das App-Icon ist der Live-Orb: grüne Kugel, weiße Wellenform – dasselbe Zeichen wie der Orb in Seitenleiste und Tab-Leiste.</p>'
            '</div>'
            '<div style="display: grid; justify-items: end; gap: 8px; padding-top: 6px">'
            f'{pill("Desktop 1280 × 820", "neutral")}{pill("iPhone 390 × 844", "neutral")}{pill("dunkel + hell", "neutral")}</div></header>')
    facts = []
    for icon, tone, big, small in [("inbox", "--color-status-waiting", "1 Inbox", "für alles, was auf dich wartet – Fragen, Freigaben, Ergebnisse"),
                                   ("file", "--color-brand", "760 px", "ruhige Lesespalte, Werkzeug-Schritte in einer Zeile"),
                                   ("mic", "--color-live", "⌘K + Live", "Tastatur und Stimme auf jedem Bildschirm")]:
        facts.append(f'<div style="display: grid; gap: 6px"><span style="display: inline-flex; align-items: center; gap: 10px; color: var({tone}); font-size: 22px; font-weight: 650">'
                     f'{ic(icon, 20, stroke=2)}{big}</span><span style="max-width: 240px; color: var(--color-ink-muted); font-size: var(--text-note)">{small}</span></div>')
    facts_html = f'<div style="position: absolute; left: 96px; top: 470px; display: grid; gap: 30px">{"".join(facts)}</div>'
    hero = (mini(inbox_desktop(), 0.74, shadow="0 0 0 1px var(--color-border-strong), var(--shadow-overlay)", style="position: absolute; left: 420px; top: 372px")
            + phone_mini(inbox_phone(), 0.66, style="position: absolute; left: 1252px; top: 404px"))
    foot = (f'<p style="position: absolute; left: 96px; bottom: 56px; width: 260px; margin: 0; display: flex; align-items: flex-start; gap: 10px; color: var(--color-ink-dim); font-size: var(--text-note)">'
            f'{dot("live", 7, True)}omp · Claude Code · Codex · Shell – auf workr, mac-mini, build-01</p>')
    return frame("Hollr Next · Titel", glow + head + facts_html + hero + foot)


def principle(n, title, text, visual):
    return (f'<article style="display: flex; flex-direction: column; box-sizing: border-box; height: 344px; padding: 12px; border-radius: var(--radius-dialog); '
            f'background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
            f'<div style="height: 176px; flex: none; box-sizing: border-box; border-radius: 12px; background: var(--color-sidebar); display: flex; flex-direction: column; justify-content: center; '
            f'align-items: center; gap: 8px; padding: 16px; overflow: hidden">{visual}</div>'
            f'<div style="padding: 16px 8px 4px"><p style="margin: 0; font: 600 12px/1 var(--font-mono); color: var(--color-brand)">0{n}</p>'
            f'<h3 style="margin: 8px 0 6px; font-size: var(--text-title); line-height: var(--leading-title); font-weight: 650">{title}</h3>'
            f'<p style="margin: 0; color: var(--color-ink-muted); font-size: var(--text-body); line-height: 1.5">{text}</p></div></article>')


def vis_inbox():
    def r(tone, label, sub, glow=False):
        g = f"box-shadow: var(--glow-{tone});" if glow else ""
        return (f'<div style="display: flex; align-items: center; gap: 8px; width: 260px; height: 30px; padding: 0 10px; box-sizing: border-box; border-radius: 9px; '
                f'background: var(--color-surface-raised); {g} font-size: 12px">{dot(tone, 7)}<b style="font-weight: 600">{label}</b>'
                f'<span style="flex: 1; text-align: right; color: var(--color-ink-dim)">{sub}</span></div>')
    return (r("waiting", "Recto-Export", "fragt", True) + r("waiting", "TENDR-412", "Freigabe") + r("result", "Kartenansicht", "fertig")
            + '<span style="font-size: 11px; color: var(--color-ink-dim)">4 laufen · 6 ruhig</span>')


def vis_read():
    return ('<div style="width: 270px; display: grid; gap: 8px">'
            f'<div style="display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 10px; border-radius: 9px; background: var(--color-surface-raised); font-size: 11.5px; color: var(--color-ink-muted)">'
            f'{ic("layers", 13)}<span style="flex: 1">12 Schritte · 3 Dateien · <span style="color: var(--color-success)">Tests grün ✓</span></span>{ic("chevron-down", 13)}</div>'
            '<b style="font-size: 14px">Ablauf eingebaut</b>'
            f'<span style="font-size: 12px; line-height: 1.5; color: var(--color-ink-muted)">Codes laufen nach 10 Minuten ab, Dauer in {mono("CODE_TTL_MS")}.</span></div>')


def vis_depth():
    layers = [("surface", "var(--color-surface)"), ("sidebar", "var(--color-sidebar)"), ("raised", "var(--color-surface-raised)"),
              ("field", "var(--color-field)"), ("elevated", "var(--color-elevated)")]
    out = '<div style="position: relative; width: 280px; height: 128px">'
    for i, (name, c) in enumerate(layers):
        sh = "var(--shadow-float)" if i == 4 else "var(--shadow-card)" if i >= 2 else "inset 0 0 0 1px var(--color-border)"
        out += (f'<div style="position: absolute; left: {i * 26}px; top: {i * 16}px; width: 168px; height: 62px; box-sizing: border-box; padding: 8px 10px; border-radius: 10px; '
                f'background: {c}; box-shadow: {sh}; font: 500 10.5px/1 var(--font-mono); color: var(--color-ink-muted)">{name}</div>')
    return out + '</div>'


def vis_status():
    return ('<div style="display: grid; grid-template-columns: auto auto; gap: 10px 12px">'
            f'{pill("arbeitet", "working", True)}<span style="display: inline-flex; border-radius: var(--radius-pill); box-shadow: var(--glow-waiting)">{pill("wartet", "waiting", True)}</span>'
            f'{pill("fertig", "result", True)}<span style="display: inline-flex; border-radius: var(--radius-pill); box-shadow: var(--glow-live)">{pill("live", "live", True)}</span></div>'
            '<span style="font-size: 11px; color: var(--color-ink-dim)">höchstens zwei Dinge leuchten</span>')


def vis_accent():
    return (f'<div style="display: flex; align-items: center; gap: 10px">{btn("Senden", "primary", "send")}{btn("Abbrechen")}</div>'
            f'<div style="display: flex; align-items: center; gap: 8px; width: 240px; height: 30px; padding: 0 10px; box-sizing: border-box; border-radius: 9px; background: var(--color-accent); font-size: 12px">'
            f'{badge("omp", 18)}<span style="flex: 1">TENDR-412 Pairing-Code</span>{dot("working", 6)}</div>'
            '<div style="width: 240px; height: 30px; box-sizing: border-box; border-radius: var(--radius-md); background: var(--color-field); '
            'box-shadow: inset 0 0 0 1px var(--color-brand), 0 0 0 3px var(--color-accent); padding: 0 10px; font-size: 12px; line-height: 30px">Fokus|</div>')


def vis_type():
    return ('<div style="width: 260px; display: grid; gap: 4px">'
            '<span style="font-size: 34px; line-height: 1.05; letter-spacing: -0.6px; font-weight: 650">Inbox</span>'
            '<span style="font-size: 18px; font-weight: 600">Recto-Export</span>'
            '<span style="font-size: 13px; color: var(--color-ink-muted)">wartet seit 3 Min. · hollr</span>'
            '<span style="display: flex; justify-content: space-between; align-items: center"><span style="font-size: 11px; font-weight: 600; letter-spacing: 0.6px; color: var(--color-ink-dim)">SPACES</span>'
            '<span style="font: 12px/1 var(--font-mono); color: var(--color-ink-muted)">feat/pairing-ttl</span></span></div>')


def vis_keys():
    return (f'{cmdk(250)}<div style="display: flex; align-items: center; gap: 12px; margin-top: 6px">{live_orb(44, 20)}'
            '<span style="display: grid; font-size: 12px"><b>Live · hollr</b><span style="color: var(--color-live)">hört zu …</span></span></div>')


def vis_dont():
    def x(t):
        return (f'<div style="display: flex; align-items: center; gap: 8px; width: 250px; font-size: 12.5px; color: var(--color-ink-muted)">'
                f'<span style="color: var(--color-danger)">{ic("x", 14, stroke=2.2)}</span>{t}</div>')
    return x("1-px-Gitter um jede Sektion") + x("Akzentfarbe als Dekoration") + x("Glühen auf ganzen Listen") + x("Werkzeug-Logs als Textwand") + x("Text unter 11 px")


def cover_principles():
    cards = [
        (1, "Inbox zuerst", "„Was braucht mich?“ – Fragen, Freigaben, Ergebnisse in einer Liste. Laufendes danach, Ruhiges leise.", vis_inbox()),
        (2, "Lesen statt scannen", "Agenten-Antworten in einer 760-px-Lesespalte. Werkzeug-Schritte fallen zu einer Zeile pro Runde zusammen.", vis_read()),
        (3, "Tiefe statt Linien", "Flächen steigen in fünf Stufen an, Karten haben Schatten, Schwebendes schwebt. Kaum noch Trennlinien.", vis_depth()),
        (4, "Status ist Licht", "Violett arbeitet, Bernstein wartet, Periwinkle ist fertig, Grün ist live. Nur das Wichtigste glüht.", vis_status()),
        (5, "Ein Akzent", "Periwinkle heißt: Hauptaktion, Link, Fokus, Auswahl. Nie Dekoration, nie Status.", vis_accent()),
        (6, "Große, ruhige Schrift", "Titel 34, Abschnitte 18–24, Text 14, Meta 12–13 gedämpft. Mono für Code, Pfade, Branches, Modelle.", vis_type()),
        (7, "Tastatur und Stimme", "⌘K steht in jeder Kopfzeile. Live hat einen festen Orb – unten in der Seitenleiste, in der Mitte der Tab-Leiste.", vis_keys()),
        (8, "Nicht mehr", "Was Hollr Next bewusst weglässt – damit die Oberfläche ruhig bleibt und Status wieder etwas bedeutet.", vis_dont()),
    ]
    grid = "".join(principle(*c) if c[0] != 8 else principle(*c).replace("08</p>", "—</p>") for c in cards)
    head = ('<header style="position: absolute; left: 80px; top: 72px; width: 1440px; display: flex; align-items: flex-end; justify-content: space-between">'
            f'<div>{eyebrow("Hollr Next")}<h2 style="margin: 10px 0 0; font-size: 56px; line-height: 1; letter-spacing: -1.6px; font-weight: 700">Sieben Prinzipien</h2></div>'
            '<p style="margin: 0; max-width: 520px; color: var(--color-ink-muted); font-size: 17px; line-height: 1.45">Jeder Bildschirm in Hollr Next folgt denselben sieben Regeln. '
            'Sie entscheiden, was groß ist, was leuchtet und was verschwindet.</p></header>')
    return frame("Prinzipien", head + f'<div style="position: absolute; left: 80px; top: 224px; width: 1440px; display: grid; grid-template-columns: repeat(4, 342px); gap: 24px">{grid}</div>')


def note_list(items, ok):
    icon = ic("check", 15, stroke=2.2) if ok else ic("x", 15, stroke=2.2)
    tone = "var(--color-success)" if ok else "var(--color-danger)"
    return ('<ul style="margin: 0; padding: 0; list-style: none; display: grid; gap: 10px">'
            + "".join(f'<li style="display: flex; gap: 10px; font-size: 15px; line-height: 1.45; color: var(--color-ink-muted)"><span style="color: {tone}; padding-top: 2px">{icon}</span>'
                      f'<span><b style="color: var(--color-ink); font-weight: 600">{a}</b> {b}</span></li>' for a, b in items)
            + '</ul>')


def before_after(title, eyebrow_text, lead, img, img_alt, new_html, old_notes, new_notes, keep):
    tag = lambda t, tone: f'<span style="display: inline-flex; align-items: center; gap: 8px; font-size: var(--text-note); font-weight: 650; letter-spacing: 1.2px; text-transform: uppercase; color: {tone}">{t}</span>'
    head = ('<header style="position: absolute; left: 72px; top: 64px; width: 1456px; display: flex; align-items: flex-end; justify-content: space-between">'
            f'<div>{eyebrow(eyebrow_text)}<h2 style="margin: 10px 0 0; font-size: 48px; line-height: 1.05; letter-spacing: -1.4px; font-weight: 700">{title}</h2></div>'
            f'<p style="margin: 0; max-width: 520px; color: var(--color-ink-muted); font-size: 17px; line-height: 1.45">{lead}</p></header>')
    left = (f'<div style="position: absolute; left: 72px; top: 222px; width: 700px; display: grid; gap: 16px">{tag("Vorher", "var(--color-ink-dim)")}'
            f'<img src="../assets/next/{img}" width="700" height="448" alt="{img_alt}" style="display: block; width: 700px; height: 448px; border-radius: 14px; '
            f'box-shadow: var(--shadow-overlay); filter: saturate(0.75)">'
            f'<div style="padding: 8px 4px 0">{note_list(old_notes, False)}</div></div>')
    right = (f'<div style="position: absolute; left: 828px; top: 222px; width: 700px; display: grid; gap: 16px">{tag("Nachher · Hollr Next", "var(--color-brand)")}'
             f'{mini(new_html, 700 / 1280, shadow="0 0 0 1px var(--color-border-strong), var(--shadow-overlay)")}'
             f'<div style="padding: 8px 4px 0">{note_list(new_notes, True)}</div></div>')
    arrow = (f'<span style="position: absolute; left: 780px; top: 428px; width: 40px; height: 40px; border-radius: 50%; background: var(--color-elevated); box-shadow: var(--shadow-float); '
             f'display: inline-flex; align-items: center; justify-content: center; color: var(--color-brand)">{ic("chevron-right", 20, stroke=2.2)}</span>')
    kept = ('<div style="position: absolute; left: 72px; top: 862px; width: 1456px; height: 72px; box-sizing: border-box; display: flex; align-items: center; gap: 10px; padding: 0 20px; '
            'border-radius: var(--radius-lg); background: var(--color-sidebar)">'
            f'<span style="display: inline-flex; align-items: center; gap: 8px; width: 170px; flex: none; color: var(--color-success); font-size: var(--text-note); font-weight: 600">{ic("check-circle", 16)}Bleibt alles da</span>'
            + "".join(pill(k) for k in keep) + '</div>')
    return head + left + right + arrow + kept


def cover_ba_chat():
    inner = before_after(
        "Chat: von der Log-Wand zur Lesespalte", "Vorher / Nachher · Sitzung",
        "Dieselbe omp-Sitzung zu TENDR-412. Gleicher Inhalt, gleiche Funktionen – aber die Antwort steht im Mittelpunkt, nicht das Protokoll.",
        "cover-old-chat.png", "Alte Hollr-Sitzung: Chat mit Diff, Testausgabe und Composer",
        chat_desktop(),
        [("Werkzeug-Ausgaben", "füllen den Bildschirm, die eigentliche Antwort muss man suchen."),
         ("Tabs, Minimap, Leisten", "– sechs Bereiche mit 1-px-Linien konkurrieren um Aufmerksamkeit."),
         ("Composer", "klebt am Rand, Vorschläge und Live-Knopf drängen sich in eine Zeile.")],
        [("Eine Zeile pro Runde:", "„12 Schritte · 3 Dateien · Tests grün ✓“ – aufklappbar zur Zeitleiste."),
         ("Lesespalte 760 px", "mit großer Überschrift, Diff nur da, wo er etwas erklärt."),
         ("Schwebender Composer", "mit Modell, Kontext-Ring, Mikrofon; Status steht im Breadcrumb.")],
        ["Diff & Tests", "Modell wechseln", "Kontext-Anzeige", "Vorschläge per /", "Anhänge & @-Dateien", "Chat ↔ Terminal", "Nebenchats", "Suche im Chat", "Live & Vorlesen"])
    return frame("Vorher / Nachher · Chat", inner)


def cover_ba_inbox():
    inner = before_after(
        "Übersicht wird Inbox", "Vorher / Nachher · Startseite",
        "Die alte Übersicht zeigte alles gleich laut. Hollr Next beginnt mit der einen Frage: Was braucht mich gerade?",
        "cover-old-overview.png", "Alte Hollr-Übersicht: Spalten „Läuft gerade“ und „Braucht dich“, darunter Terminal-Kacheln",
        inbox_desktop(),
        [("Zwei Spalten, drei Ebenen", "– Laufendes, Wartendes und Terminal-Kacheln gleichzeitig."),
         ("Antworten", "nur nach einem Klick in die Sitzung; Freigaben versteckt im Chat."),
         ("Rahmen um jede Karte", "machen alles gleich wichtig – auch Ruhiges.")],
        [("Eine sortierte Liste:", "Fragen, Freigaben, Ergebnisse – direkt beantworten, ohne Kontextwechsel."),
         ("Nur zwei Dinge leuchten:", "die wartende Frage und die Sitzung, die gerade arbeitet."),
         ("Übersicht bleibt", "als eigene Seite für Maschinen, Limits und alle Sitzungen.")],
        ["Limits pro Anbieter", "Läuft gerade", "Notizen zur Sitzung", "Terminal-Vorschau", "Fortschritt x/y", "Neue Sitzung", "Browser", "Filter je Maschine"])
    return frame("Vorher / Nachher · Inbox", inner)


def nav_node(icon, hue, name, purpose, children):
    head = (f'<div style="display: grid; gap: 10px; padding: 16px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
            f'<span style="width: 36px; height: 36px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; '
            f'background: color-mix(in srgb, var({hue}) 14%, transparent); color: var({hue})">{ic(icon, 19, stroke=2)}</span>'
            f'<div><h3 style="margin: 0; font-size: var(--text-title); font-weight: 650">{name}</h3>'
            f'<p style="margin: 2px 0 0; font-size: var(--text-body-sm); color: var(--color-ink-muted)">{purpose}</p></div></div>')
    kids = ""
    for c in children:
        depth, label = (c[0], c[1]) if isinstance(c, tuple) else (0, c)
        if depth == "note":
            kids += f'<p style="margin: 6px 4px 0; font-size: 11.5px; line-height: 1.4; color: var(--color-ink-dim)">{label}</p>'
            continue
        pad = 12 + depth * 16
        rule = (f'<span style="position: absolute; left: {depth * 16 - 2}px; top: -4px; width: 2px; height: 22px; border-radius: 1px; background: color-mix(in srgb, var({hue}) 40%, transparent)"></span>'
                if depth else "")
        kids += (f'<div style="position: relative; display: flex; align-items: center; min-height: 31px; padding: 4px 10px 4px {pad}px; box-sizing: border-box; border-radius: 9px; '
                 f'background: {"var(--color-field)" if depth == 0 else "transparent"}; font-size: var(--text-note); line-height: 1.3; color: {"var(--color-ink)" if depth == 0 else "var(--color-ink-muted)"}">{rule}{label}</div>')
    return f'<div style="display: grid; align-content: start; gap: 8px">{head}<div style="display: grid; gap: 4px; padding-top: 4px">{kids}</div></div>'


def cover_nav():
    head = ('<header style="position: absolute; left: 64px; top: 60px; width: 1472px; display: flex; align-items: flex-end; justify-content: space-between">'
            f'<div>{eyebrow("Informationsarchitektur")}<h2 style="margin: 10px 0 0; font-size: 52px; line-height: 1; letter-spacing: -1.5px; font-weight: 700">Navigation</h2></div>'
            '<p style="margin: 0; max-width: 560px; color: var(--color-ink-muted); font-size: 17px; line-height: 1.45">Sechs Orte, eine Ebene tief. Alles darunter liegt im Space – '
            'und ⌘K, Live und der Maschinen-Wechsel sind auf jedem Bildschirm da.</p></header>')
    machines = "".join(_machine(*m) for m in [("wk", "workr", "live", True), ("mm", "mac-mini", "waiting", False), ("b1", "build-01", "idle", False)])
    band = ('<div style="position: absolute; left: 64px; top: 196px; width: 1472px; height: 64px; box-sizing: border-box; display: flex; align-items: center; gap: 28px; padding: 0 20px; '
            'border-radius: var(--radius-lg); background: var(--color-sidebar)">'
            '<span style="font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; color: var(--color-ink-dim); width: 120px">Immer da</span>'
            f'<span style="display: inline-flex; align-items: center; gap: 10px">{machines}</span><span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">Maschine wechseln</span>'
            f'<span style="width: 1px; height: 28px; background: var(--color-border-strong)"></span>{cmdk(300)}<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">Suchen, springen, Befehle</span>'
            f'<span style="width: 1px; height: 28px; background: var(--color-border-strong)"></span>{live_orb(34, 16)}<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">Live · ⌥Space halten</span>'
            f'<span style="flex: 1"></span><span style="display: inline-flex; align-items: center; gap: 8px; font-size: var(--text-body-sm); color: var(--color-ink-muted)">{_count(2, "waiting")}Inbox-Zähler überall</span></div>')
    cols = [
        ("inbox", "--color-status-waiting", "Inbox", "Was braucht mich?",
         ["Fragen", "Freigaben", "Ergebnisse", "Filter: Maschine · Space", ("note", "Startseite. Antworten direkt in der Karte, Zähler in Seitenleiste und Tab-Leiste.")]),
        ("grid", "--color-hue-blue", "Übersicht", "Was läuft wo?",
         ["Läuft gerade", "Alle Sitzungen", (1, "nach Status · nach Space"), "Maschinen & Limits", (1, "Nutzungsverlauf"), ("note", "Server-Details liegen unter Einstellungen › Server & Geräte.")]),
        ("layers", "--color-hue-purple", "Spaces", "Projekte auf Servern",
         ["Alle Spaces je Maschine", "Space: hollr · tendr …", (1, "Sitzung: Chat · Terminal"), (2, "Inspector: Git · Dateien · Browser · Info"), (2, "Nebenchat ⌘⇧L"),
          "Neuer Space ⌘N · schließen", (1, "Ordner · Worktree"), ("note", "Seitenleiste: Eintrag „Spaces“, darunter die Liste.")]),
        ("puzzle", "--color-hue-cyan", "Plugins", "Erweiterungen pro Maschine",
         ["Sandcastle", (1, "Tickets"), (1, "Laufplan"), (1, "Läufe · Log"), (1, "Versionen"), ("note", "Installiert je Server: Einstellungen › Server & Geräte › Plugins.")]),
        ("settings", "--color-ink-muted", "Einstellungen", "Einmal einrichten",
         ["Allgemein · Design", "Benachrichtigungen", "Tastenkürzel ⌘/ · Sicherheit", "Agents & Modelle", "Konten & Limits", "Live · Diktat · Vorlesen",
          "Server & Geräte", (1, "workr: Übersicht · Werkzeuge · Hintergrund-Jobs · Plugins"), (1, "Server koppeln ⌘⇧P"), "Neuigkeiten · Über"]),
        ("mic", "--color-live", "Live", "Sprechen statt tippen",
         ["Orb: Seitenleiste · Tab-Leiste", "⌥Space halten zum Sprechen", "Live-Vollbild ⌘⇧F", (1, "Gespräch mit einem Space"), (1, "Transkript im Chat"), "Vorlesen ⌘⇧R"]),
    ]
    colw = 228
    gap = (1472 - 6 * colw) / 5
    xs = [64 + i * (colw + gap) for i in range(6)]
    tree_top = 290
    conn = (f'<span style="position: absolute; left: 760px; top: {tree_top}px; width: 80px; height: 32px; border-radius: var(--radius-pill); background: var(--color-ink); color: var(--color-surface); '
            f'display: inline-flex; align-items: center; justify-content: center; font-weight: 700; font-size: 15px">Hollr</span>'
            f'<span style="position: absolute; left: 799px; top: {tree_top + 32}px; width: 2px; height: 18px; background: var(--color-border-strong)"></span>'
            f'<span style="position: absolute; left: {xs[0] + colw / 2:.0f}px; top: {tree_top + 50}px; width: {xs[5] - xs[0]:.0f}px; height: 2px; background: var(--color-border-strong)"></span>')
    for x in xs:
        conn += f'<span style="position: absolute; left: {x + colw / 2 - 1:.0f}px; top: {tree_top + 50}px; width: 2px; height: 22px; background: var(--color-border-strong)"></span>'
    colhtml = "".join(f'<div style="position: absolute; left: {x:.0f}px; top: {tree_top + 72}px; width: {colw}px">{nav_node(*c)}</div>' for x, c in zip(xs, cols))

    def tab(icon, label, to, tone="var(--color-ink-muted)"):
        return (f'<div style="display: flex; align-items: center; gap: 10px"><span style="display: grid; justify-items: center; gap: 2px; width: 48px; color: {tone}; font-size: 10px; font-weight: 500">'
                f'{ic(icon, 20)}{label}</span>{ic("chevron-right", 14, "var(--color-ink-dim)")}<span style="font-size: var(--text-note); color: var(--color-ink)">{to}</span></div>')
    phone = ('<div style="position: absolute; left: 64px; top: 878px; width: 1472px; height: 76px; box-sizing: border-box; display: flex; align-items: center; gap: 34px; padding: 0 20px; '
             'border-radius: var(--radius-lg); background: var(--color-sidebar)">'
             f'<span style="display: inline-flex; align-items: center; gap: 8px; width: 120px; font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; color: var(--color-ink-dim)">{ic("phone", 14)}iPhone</span>'
             f'{tab("inbox", "Inbox", "Inbox", "var(--color-brand)")}{tab("layers", "Spaces", "Spaces → Sitzung")}'
             f'<div style="display: flex; align-items: center; gap: 10px">{live_orb(40, 18)}{ic("chevron-right", 14, "var(--color-ink-dim)")}<span style="font-size: var(--text-note)">Live, immer in der Mitte</span></div>'
             f'{tab("search", "Suche", "⌘K als Vollbild")}{tab("more", "Mehr", "Übersicht · Plugins · Einstellungen")}</div>')
    return frame("Navigation", head + band + conn + colhtml + phone, theme="hollr-next-light")


# ---------------------------------------------------------------- SYSTEM PAGE

def theme_hex(system):
    css = open(f"{ROOT}/theme.css").read()
    block = re.search(r'\[data-design-system="' + re.escape(system) + r'"\]\s*\{(.*?)\n\}', css, re.S).group(1)
    raw = dict(re.findall(r"--([\w-]+):\s*([^;]+);", block))

    def resolve(v):
        m = re.fullmatch(r"var\(--([\w-]+)\)", v.strip())
        return resolve(raw[m.group(1)]) if m and m.group(1) in raw else v.strip()
    def pretty(v):
        m = re.fullmatch(r"rgb\((\d+) (\d+) (\d+) / (\d+)%\)", v)
        return f"#{int(m[1]):02x}{int(m[2]):02x}{int(m[3]):02x} · {m[4]} %" if m else v
    return {k: pretty(resolve(v)) for k, v in raw.items()}


HEX = {"hollr-next": theme_hex("hollr-next"), "hollr-next-light": theme_hex("hollr-next-light")}


def split(title, render, h=1000):
    """A 1600 px frame: left half dark, right half light, both from the same token markup."""
    def half(theme, label):
        icon = "moon" if theme == "hollr-next" else "sun"
        return (f'<div data-design-system="{theme}" style="box-sizing: border-box; width: 800px; height: {h}px; padding: 48px 48px 40px; background: var(--color-surface); '
                f'color: var(--color-ink); overflow: hidden">'
                f'<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 28px">'
                f'<h2 style="margin: 0; font-size: 30px; line-height: 1.1; letter-spacing: -0.6px; font-weight: 700">{title}</h2>'
                f'<span style="display: inline-flex; align-items: center; gap: 8px; color: var(--color-ink-muted); font-size: var(--text-note)">{ic(icon, 15)}{label} · '
                f'<code style="font-family: var(--font-mono)">{theme}</code></span></div>{render(theme)}</div>')
    return frame(f"System · {title}", f'<div style="display: flex">{half("hollr-next", "Dunkel")}{half("hollr-next-light", "Hell")}</div>', h=h)


def sec(name, inner, mb=26):
    return f'<section style="margin-bottom: {mb}px">{caption(name)}{inner}</section>'


def swatch(token, hexv, w=80, h=44, label=None, ring_=False):
    sh = "inset 0 0 0 1px var(--color-border-strong)" if ring_ else "inset 0 0 0 1px var(--color-border)"
    return (f'<div style="display: grid; gap: 6px; width: {w}px"><span style="display: block; width: {w}px; height: {h}px; border-radius: 10px; background: var(--{token}); box-shadow: {sh}"></span>'
            f'<span style="font-size: 11.5px; font-weight: 600; line-height: 1.2">{label or token.replace("color-", "")}</span>'
            f'<span style="font: 10.5px/1 var(--font-mono); color: var(--color-ink-dim)">{hexv}</span></div>')


def sys_colors(theme):
    hx = HEX[theme]
    ladder = [("color-surface", "Seite"), ("color-sidebar", "Seitenleiste"), ("color-surface-raised", "Karte"), ("color-field", "Feld"), ("color-elevated", "Menü, Dialog")]
    lad = '<div style="position: relative; height: 164px; border-radius: var(--radius-lg); background: var(--color-surface); box-shadow: inset 0 0 0 1px var(--color-border-strong)">'
    for i, (tok, lbl) in enumerate(ladder):
        sh = "none" if i < 2 else "var(--shadow-card)" if i < 4 else "var(--shadow-float)"
        sub = (f'<span style="display: block; margin-top: 3px; font: 10.5px/1.45 var(--font-mono); color: var(--color-ink-dim)">{tok.replace("color-", "")}'
               f'<span style="display: block">{hx[tok]}</span></span>')
        if i == 0:
            lad += f'<span style="position: absolute; left: 16px; top: 14px; font-size: 12px; font-weight: 600">{lbl}{sub}</span>'
            continue
        lad += (f'<div style="position: absolute; left: {i * 132 + 4}px; top: {14 + (i - 1) * 18}px; width: {704 - (i * 132 + 4) - 14}px; height: {136 - (i - 1) * 18}px; box-sizing: border-box; padding: 10px 12px; '
                f'border-radius: 12px; background: var(--{tok}); box-shadow: {sh}; font-size: 12px; font-weight: 600">{lbl}{sub}</div>')
    lad += '</div>'
    ink = "".join(
        f'<div style="display: grid; gap: 4px; width: 118px"><span style="font-size: 30px; line-height: 1; font-weight: 650; color: var(--{t})">Aa</span>'
        f'<span style="font-size: 11.5px; font-weight: 600">{t.replace("color-", "")}</span><span style="font: 10.5px/1 var(--font-mono); color: var(--color-ink-dim)">{hx[t]}</span></div>'
        for t in ("color-ink", "color-ink-muted", "color-ink-dim"))
    lines = "".join(swatch(t, hx[t], 104, 44) for t in ("color-border", "color-border-strong"))
    action = "".join(swatch(t, hx[t], 104) for t in ("color-brand", "color-on-brand", "color-accent", "color-wash"))
    status = "".join(swatch(t, hx[t], 76, 36, lbl) for t, lbl in [("color-status-working", "arbeitet"), ("color-status-waiting", "wartet"), ("color-status-result", "fertig"),
                                                                  ("color-status-idle", "ruhig"), ("color-live", "live"), ("color-success", "erfolg"), ("color-danger", "fehler"), ("color-warning", "warnung")])
    agents = "".join(f'<div style="display: flex; align-items: center; gap: 10px; width: 160px">{badge(a, 32)}<span style="display: grid"><span style="font-size: 12px; font-weight: 600">{n}</span>'
                     f'<span style="font: 10.5px/1.4 var(--font-mono); color: var(--color-ink-dim)">{hx[t]}</span></span></div>'
                     for a, n, t in [("omp", "omp", "color-agent-omp"), ("claude", "Claude Code", "color-agent-claude"), ("codex", "Codex", "color-agent-codex"), ("shell", "Shell", "color-agent-terminal")])
    hues = "".join(f'<div style="display: grid; gap: 6px; width: 86px"><span style="display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 10px; border-radius: 10px; '
                   f'background: color-mix(in srgb, var(--color-hue-{h}) 14%, transparent)"><span style="width: 3px; height: 16px; border-radius: 2px; background: var(--color-hue-{h})"></span>'
                   f'<span style="font-size: 11.5px; font-weight: 600; color: var(--color-hue-{h})">{h}</span></span>'
                   f'<span style="font: 10.5px/1 var(--font-mono); color: var(--color-ink-dim)">{hx["color-hue-" + h]}</span></div>'
                   for h in ("purple", "cyan", "pink", "green", "blue", "orange", "yellow"))
    row = lambda x, g=14: f'<div style="display: flex; flex-wrap: wrap; gap: {g}px">{x}</div>'
    return (sec("Flächen · Tiefe in fünf Stufen", lad)
            + '<div style="display: flex; gap: 40px">' + sec("Text", row(ink, 8)) + sec("Linien", row(lines)) + '</div>'
            + sec("Aktion · ein Akzent", row(action))
            + sec("Status", row(status, 9))
            + sec("Agenten", row(agents, 12))
            + sec("Space-Farben", row(hues, 12), 0))


def sys_type(theme):
    scale = [("text-display", "34 / 650", "Inbox", "font-size: var(--text-display); line-height: var(--leading-display); letter-spacing: var(--tracking-display); font-weight: 650"),
             ("text-heading", "24 / 600", "Sitzungen in hollr", "font-size: var(--text-heading); letter-spacing: var(--tracking-heading); font-weight: 600"),
             ("text-title", "18 / 600", "Ablauf eingebaut", "font-size: var(--text-title); font-weight: 600"),
             ("text-subheading", "15 / 600", "Recto-Export", "font-size: var(--text-subheading); font-weight: 600"),
             ("text-body", "14 / 400", "Pairing-Codes laufen jetzt nach 10 Minuten ab.", "font-size: var(--text-body)"),
             ("text-note", "13 / 500", "Seitenleiste, Knöpfe, Meta-Zeilen", "font-size: var(--text-note); font-weight: 500; color: var(--color-ink-muted)"),
             ("text-body-sm", "12 / 400", "vor 3 Min. · workr · 14 Tests grün", "font-size: var(--text-body-sm); color: var(--color-ink-dim)"),
             ("text-caption", "11 / 600", "BRAUCHT DICH", "font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; color: var(--color-ink-dim)"),
             ("font-mono", "13 / 400", "feat/pairing-ttl · claude-opus-4-5", "font: 13px/1.4 var(--font-mono); color: var(--color-ink-muted)")]
    rows = "".join(f'<div style="display: flex; align-items: baseline; gap: 16px; min-height: 30px"><span style="width: 120px; flex: none; font: 11px/1.3 var(--font-mono); color: var(--color-ink-dim)">{t}'
                   f'<span style="display: block">{m}</span></span><span style="{s}; white-space: nowrap">{x}</span></div>' for t, m, x, s in scale)
    radii = "".join(f'<div style="display: grid; justify-items: center; gap: 6px; width: 76px"><span style="width: 60px; height: 44px; border-radius: var(--radius-{r}); background: var(--color-surface-raised); '
                    f'box-shadow: inset 0 0 0 1.5px var(--color-border-strong)"></span><span style="font: 10.5px/1 var(--font-mono); color: var(--color-ink-muted)">{r}</span>'
                    f'<span style="font: 10.5px/1 var(--font-mono); color: var(--color-ink-dim)">{v}</span></div>'
                    for r, v in [("sm", "8"), ("md", "10"), ("row", "12"), ("lg", "16"), ("dialog", "20"), ("composer", "22"), ("xl", "24"), ("pill", "999")])
    shadows = "".join(f'<div style="display: grid; gap: 8px; width: 152px"><span style="height: 64px; border-radius: 12px; background: var(--color-{bg}); box-shadow: var(--shadow-{s})"></span>'
                      f'<span style="font: 10.5px/1.3 var(--font-mono); color: var(--color-ink-muted)">shadow-{s}<span style="display: block; font-family: var(--font-body); color: var(--color-ink-dim)">{use}</span></span></div>'
                      for s, bg, use in [("card", "surface-raised", "Karten, Zeilen"), ("menu", "elevated", "Menüs, Toasts"), ("float", "elevated", "Composer, Tab-Leiste"), ("overlay", "elevated", "Dialoge, Sheets")])
    glows = "".join(f'<div style="display: grid; gap: 10px; width: 216px"><span style="display: flex; white-space: nowrap; align-items: center; gap: 8px; height: 48px; padding: 0 14px; border-radius: var(--radius-row); '
                    f'background: var(--color-surface-raised); box-shadow: var(--glow-{g}); font-size: 12.5px; font-weight: 600">{dot(t, 7)}{lbl}</span>'
                    f'<span style="font: 10.5px/1 var(--font-mono); color: var(--color-ink-muted)">glow-{g}</span></div>'
                    for g, t, lbl in [("working", "working", "Dashboard-Limits arbeitet"), ("waiting", "waiting", "Recto-Export fragt"), ("live", "live", "Live · hört zu")])
    return (sec("Schriftgrößen", f'<div style="display: grid; gap: 8px">{rows}</div>')
            + sec("Radien", f'<div style="display: flex; gap: 10px">{radii}</div>')
            + sec("Schatten", f'<div style="display: flex; gap: 22px; padding: 4px 0 8px">{shadows}</div>')
            + sec("Glühen · höchstens zwei pro Bildschirm", f'<div style="display: flex; gap: 26px; padding: 4px 0">{glows}</div>', 0))


def sys_controls(theme):
    r = lambda x, g=10: f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: {g}px">{x}</div>'
    buttons = r(btn("Neue Sitzung", "primary", "plus") + btn("Commit") + btn("Abbrechen", "ghost") + btn("Löschen", "danger", "trash")
                + btn("Erlauben", "primary", small=True) + btn("Ablehnen", "secondary", small=True))
    active = ('<span style="display: inline-flex; width: 32px; height: 32px; border-radius: var(--radius-md); align-items: center; justify-content: center; background: var(--color-accent); color: var(--color-brand)">'
              f'{ic("panel-right", 16)}</span>')
    icons = r("".join(btn("", "ghost", i) for i in ("git", "file", "globe", "info", "more")) + active + btn("", "secondary", "refresh") + btn("", "secondary", "mic"), 6)
    pills = r(pill("main") + pill("arbeitet", "working", True) + pill("wartet", "waiting", True) + pill("fertig", "result", True) + pill("live", "live", True)
              + pill("Tests grün", "success") + pill("Fehler", "danger") + pill("ruhig", "idle", True), 8)
    agents = r("".join(badge(a) for a in ("omp", "claude", "codex", "shell")) + '<span style="width: 12px"></span>'
               + "".join(f'<span style="display: inline-flex; align-items: center; gap: 8px; font-size: var(--text-note)">{badge(a, 20)}{n}</span>'
                         for a, n in [("omp", "omp"), ("claude", "Claude Code"), ("codex", "Codex"), ("shell", "Shell")]), 10)
    focus = ('<div style="display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 12px; box-sizing: border-box; border-radius: var(--radius-md); background: var(--color-field); '
             'box-shadow: inset 0 0 0 1px var(--color-brand), 0 0 0 3px var(--color-accent); font-size: var(--text-note); flex: 1">TENDR-412 Pairing-Code|</div>')
    search_f = field("Dateien durchsuchen …", "search", '<span style="font-size: 11px">⌘P</span>', "flex: 1")
    branch_f = field('<span style="font-family: var(--font-mono); color: var(--color-ink)">feat/pairing-ttl</span>', "branch", ic("chevron-down", 14), "flex: 1")
    inputs = (f'<div style="display: grid; gap: 10px"><div style="display: flex; gap: 10px">{field("Name des Space", style="flex: 1")}{focus}</div>'
              f'<div style="display: flex; gap: 10px">{search_f}{branch_f}</div></div>')
    seg = r(segmented(["Chat", "Terminal"]) + segmented(["Alle", "workr", "mac-mini"], 1) + segmented(["Hell", "Dunkel", "System"], 2), 14)
    prog = ('<div style="display: grid; gap: 12px">'
            + "".join(f'<div style="display: flex; align-items: center; gap: 12px; font-size: var(--text-body-sm); color: var(--color-ink-muted)"><span style="width: 150px">{lbl}</span>{progress(f, t, 260)}<span>{v}</span></div>'
                      for lbl, f, t, v in [("Schritte 4 / 7", 4 / 7, "--color-status-working", "57 %"), ("Tests 14 / 14", 1, "--color-success", "100 %"),
                                           ("Limit Claude · Woche", 0.82, "--color-warning", "82 %")]) + '</div>')
    toast = ('<div style="display: inline-flex; align-items: center; gap: 12px; height: 44px; padding: 0 8px 0 14px; border-radius: var(--radius-row); background: var(--color-elevated); '
             f'box-shadow: var(--shadow-menu); font-size: var(--text-note)"><span style="color: var(--color-success)">{ic("check-circle", 16)}</span>'
             '<span>Commit erstellt · <span style="font-family: var(--font-mono); color: var(--color-ink-muted)">a3f9c1e</span></span>'
             f'<span style="width: 8px"></span>{btn("Rückgängig", "ghost", small=True)}{btn("", "ghost", "x", True)}</div>')
    return (sec("Knöpfe", buttons) + sec("Icon-Knöpfe", icons) + sec("Pills · Status", pills) + sec("Agenten-Badges", agents)
            + sec("Eingaben · normal und Fokus", inputs) + sec("Segmente", seg) + sec("Fortschritt", prog) + sec("Toast", toast, 0))


def sys_blocks(theme):
    rows = ('<div style="display: grid; gap: 4px; width: 704px">'
            f'<div style="display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 10px 12px; box-sizing: border-box; border-radius: var(--radius-row)">{badge("claude")}'
            '<span style="flex: 1; display: grid; line-height: 1.3"><b style="font-size: var(--text-note); font-weight: 600">Recto-Export</b><span style="font-size: 12px; color: var(--color-ink-dim)">Soll ich die Seitenleiste als Fragment teilen?</span></span>'
            f'{pill("wartet", "waiting", True)}{meta("vor 3 Min.")}</div>'
            f'<div style="display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 10px 12px; box-sizing: border-box; border-radius: var(--radius-row); background: var(--color-accent)">{badge("omp")}'
            '<span style="flex: 1; display: grid; line-height: 1.3"><b style="font-size: var(--text-note); font-weight: 600">TENDR-412 Pairing-Code</b><span style="font-size: 12px; color: var(--color-ink-muted)">Migration für pairing_codes</span></span>'
            f'{progress(6 / 9, w=60)}{meta("6/9")}</div>'
            f'<div style="display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 10px 12px; box-sizing: border-box; border-radius: var(--radius-row)">{badge("shell")}'
            f'<span style="flex: 1; font-size: var(--text-note)">dotfiles <span style="color: var(--color-ink-dim)">· ~/dotfiles main</span></span>{dot("idle", 7)}</div></div>')
    card_ = (f'<article style="width: 704px; box-sizing: border-box; display: grid; gap: 10px; padding: 16px 18px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--glow-waiting), var(--shadow-card)">'
             f'<div style="display: flex; align-items: center; gap: 10px">{badge("omp")}<b style="font-size: var(--text-subheading); font-weight: 600">TENDR-412 Pairing-Code</b>{hue_chip("tendr", "--color-hue-cyan")}'
             f'<span style="flex: 1"></span>{pill("Freigabe", "waiting", True)}{meta("vor 6 Min.")}</div>'
             '<div style="padding-left: 34px; display: grid; gap: 12px"><div style="padding: 9px 12px; border-radius: var(--radius-md); background: var(--color-field); font: 13px/1.4 var(--font-mono)">'
             '<span style="color: var(--color-ink-dim)">$ </span>bun run db:migrate --env=stage</div>'
             f'<div style="display: flex; gap: 8px">{btn("Erlauben", "primary", "check")}{btn("Immer erlauben in tendr")}{btn("Ablehnen", "ghost")}</div></div></article>')
    tb = f'<div style="position: relative; width: 390px; height: 108px; border-radius: 0 0 var(--radius-lg) var(--radius-lg); overflow: hidden; flex: none">{tabbar("inbox")}</div>'
    side = ('<div style="width: 248px; box-sizing: border-box; display: grid; gap: 2px; padding: 10px; border-radius: var(--radius-lg); background: var(--color-sidebar); flex: none">'
            + _nav("inbox", "Inbox", True, _count(2, "waiting")) + _nav("grid", "Übersicht")
            + '<div style="display: flex; align-items: center; gap: 9px; height: 30px; padding: 0 10px; margin-top: 6px"><span style="width: 3px; height: 14px; border-radius: 2px; background: var(--color-hue-purple)"></span>'
            f'<span style="flex: 1; font-size: var(--text-note); font-weight: 550">hollr</span><span style="display: inline-flex; gap: 4px">{dot("working", 6)}{dot("waiting", 6)}</span></div>'
            f'<div style="display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 10px 0 22px; border-radius: var(--radius-md); background: var(--color-accent); font-size: var(--text-body-sm)">'
            f'{badge("omp", 18)}<span style="flex: 1">Dashboard-Limits</span>{dot("working", 6)}</div>'
            f'<div style="display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 10px 0 22px; color: var(--color-ink-muted); font-size: var(--text-body-sm)">'
            f'{badge("claude", 18)}<span style="flex: 1">Recto-Export</span>{dot("waiting", 6)}</div></div>')
    live = ('<div style="display: flex; align-items: center; gap: 10px; width: 248px; box-sizing: border-box; padding: 10px 12px; border-radius: var(--radius-lg); '
            'background: color-mix(in srgb, var(--color-live) 10%, var(--color-surface-raised)); box-shadow: var(--glow-live)">'
            '<span style="width: 28px; height: 28px; border-radius: 50%; background: radial-gradient(circle at 35% 35%, color-mix(in srgb, var(--color-live) 70%, white), var(--color-live)); flex: none"></span>'
            '<span style="flex: 1; display: grid"><b style="font-size: var(--text-note); font-weight: 600">Live · hollr</b><span style="font-size: 11px; color: var(--color-live)">hört zu</span></span>'
            f'{btn("", "ghost", "mic", True)}{btn("", "danger", "x", True)}</div>')
    sess = ('<div style="display: inline-flex; gap: 4px; padding: 3px; border-radius: var(--radius-pill); background: var(--color-field)">'
            + "".join(f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px 0 4px; border-radius: var(--radius-pill); font-size: var(--text-body-sm); '
                      + ("background: var(--color-elevated); box-shadow: var(--shadow-card); color: var(--color-ink)" if i == 0 else "color: var(--color-ink-muted)")
                      + f'">{badge(a, 18)}{t}{dot(tone, 6)}</span>'
                      for i, (a, t, tone) in enumerate([("omp", "Limits", "working"), ("claude", "Export", "waiting"), ("codex", "Sync", "working")]))
            + '</div>')
    insp = segmented(["Git", "Dateien", "Browser", "Info"])
    return (sec("Zeilen · normal, ausgewählt, ruhig", rows, 22) + sec("Karte · Inbox mit Freigabe", card_, 22)
            + sec("Composer", composer(width=704), 22)
            + f'<div style="display: flex; gap: 40px; align-items: flex-start">'
            + sec("Seitenleiste", f'<div style="display: grid; gap: 10px">{side}{live}</div>', 0)
            + '<div style="display: grid; gap: 22px">' + sec("Tab-Leiste · iPhone", tb, 0)
            + sec("Sitzungen wechseln · Kopfzeile", sess, 0) + sec("Inspector-Tabs", insp, 0) + '</div></div>')


