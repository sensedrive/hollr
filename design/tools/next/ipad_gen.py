"""Hollr Next · iPad (1180 × 820 landscape) → pages/next-ipad.html"""
import sys
sys.path.insert(0, "/tmp/hollr-next")
from next_kit import *  # noqa
from inbox_gen import (space_chip, branch, kbd, bar, wash, diffbar, run_row, RUNNING, HUES, MONO, DIM, MUTED, choice, pcard, phead, big,
                       keep_ids, ring_pair, THUMBS, term, h1, segmented, toggle)
import inbox_gen
import git_gen

inbox_gen.ROOT = "/Users/martin/projects/hollr/design/pages/"
W, H = 1180, 820


# ------------------------------------------------------------------ chrome

def ipad_status(dark_text=True):
    return ('<div style="display: flex; align-items: center; height: 24px; padding: 0 22px; flex: none; font-size: 13px; font-weight: 600">'
            '<span>9:41</span><span style="margin-left: 8px; font-weight: 500">Do. 3. Dez.</span><span style="flex: 1"></span>'
            '<span style="display: inline-flex; align-items: center; gap: 6px; font-weight: 500">'
            '<svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true"><path d="M8 11.5 1 4.6a10 10 0 0 1 14 0z" style="fill: currentColor"/></svg>100 %'
            '<span style="width: 24px; height: 11px; border-radius: 3px; box-shadow: inset 0 0 0 1.5px currentColor; padding: 2px; box-sizing: border-box; display: inline-flex">'
            '<span style="flex: 1; border-radius: 1px; background: currentColor"></span></span></span></div>')


def ipad(title, inner, theme="hollr-next", status=True, bg="var(--color-surface)"):
    return (f'<main data-artboard="{title}" data-design-system="{theme}" style="position: relative; display: flex; flex-direction: column; box-sizing: border-box; '
            f'width: {W}px; height: {H}px; overflow: hidden; background: {bg}; color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-body); '
            f'line-height: var(--leading-body)">\n{ipad_status() if status else ""}'
            f'<div style="flex: 1; min-height: 0; display: flex; position: relative">{inner}</div>'
            '<span style="position: absolute; left: 50%; bottom: 8px; width: 160px; height: 5px; margin-left: -80px; border-radius: 3px; background: var(--color-ink); opacity: 0.85"></span>'
            '</main>\n')


def rail(sel="inbox"):
    def mach(ini, tone, on):
        ring = "box-shadow: 0 0 0 2px var(--color-sidebar), 0 0 0 4px var(--color-brand);" if on else ""
        return (f'<span style="position: relative; width: 36px; height: 36px; border-radius: 50%; background: var(--color-field); font-size: 12px; font-weight: 650; '
                f'display: inline-flex; align-items: center; justify-content: center; {ring}">{ini}<span style="position: absolute; right: -1px; bottom: -1px; width: 10px; height: 10px; '
                f'border-radius: 50%; background: var({TONES[tone]}); box-shadow: 0 0 0 2px var(--color-sidebar)"></span></span>')

    def item(key, icon, n=None):
        on = key == sel
        st = "background: var(--color-wash); color: var(--color-ink);" if on else "color: var(--color-ink-muted);"
        b = (f'<span style="position: absolute; top: 4px; right: 4px; min-width: 16px; height: 16px; padding: 0 4px; box-sizing: border-box; border-radius: 8px; '
             f'background: var(--color-status-waiting); color: #1a1200; font-size: 10px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center">{n}</span>') if n else ""
        return f'<span style="position: relative; width: 48px; height: 44px; border-radius: var(--radius-row); display: inline-flex; align-items: center; justify-content: center; {st}">{ic(icon, 20)}{b}</span>'
    hues = "".join(f'<span style="width: 28px; height: 6px; border-radius: 3px; background: var({h})"></span>' for h in ("--color-hue-purple", "--color-hue-cyan", "--color-hue-pink", "--color-hue-green"))
    return ('<aside style="width: 72px; flex: none; background: var(--color-sidebar); display: flex; flex-direction: column; align-items: center; gap: 14px; padding: 10px 0 22px; box-sizing: border-box">'
            f'<span style="color: var(--color-ink-muted); height: 32px; display: inline-flex; align-items: center">{ic("sidebar", 20)}</span>'
            f'<div style="display: grid; gap: 12px; justify-items: center">{mach("wk", "live", True)}{mach("mm", "waiting", False)}{mach("b1", "idle", False)}</div>'
            '<span style="width: 28px; height: 1px; background: var(--color-border)"></span>'
            f'<div style="display: grid; gap: 4px">{item("inbox", "inbox", 2)}{item("overview", "grid")}{item("spaces", "layers")}{item("search", "search")}{item("sandcastle", "castle")}</div>'
            f'<div style="display: grid; gap: 8px; justify-items: center; margin-top: 4px">{hues}</div>'
            '<span style="flex: 1"></span>'
            '<span style="width: 44px; height: 44px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--color-live) 65%, white), var(--color-live) 70%); '
            f'box-shadow: var(--shadow-float); display: inline-flex; align-items: center; justify-content: center; color: #04120b">{ic("mic", 20, stroke=2)}</span>'
            '<span style="width: 30px; height: 30px; border-radius: 50%; background: linear-gradient(135deg, var(--color-hue-blue), var(--color-hue-purple)); color: white; font-size: 11px; font-weight: 700; '
            'display: inline-flex; align-items: center; justify-content: center">MF</span></aside>')


def bar_top(crumbs, actions="", search=True):
    s = ('<div style="display: flex; align-items: center; gap: 8px; width: 260px; height: 34px; padding: 0 10px; border-radius: var(--radius-md); background: var(--color-field); '
         f'color: var(--color-ink-dim); font-size: var(--text-note)">{ic("search", 14)}<span style="flex: 1">Suchen oder Befehl …</span>'
         '<span style="font-size: 11px; padding: 1px 6px; border-radius: 6px; box-shadow: inset 0 0 0 1px var(--color-border-strong)">⌘K</span></div>') if search else ""
    return (f'<header style="display: flex; align-items: center; gap: 12px; height: 56px; padding: 0 18px 0 24px; flex: none">'
            f'<div style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; font-size: var(--text-note); color: var(--color-ink-muted); white-space: nowrap; overflow: hidden">{crumbs}</div>'
            f'{s}<div style="display: flex; align-items: center; gap: 4px">{actions}</div></header>')


def tbtn(icon, active=False):
    st = "background: var(--color-accent); color: var(--color-ink)" if active else "color: var(--color-ink-muted)"
    return (f'<span style="display: inline-flex; align-items: center; justify-content: center; width: 40px; height: 40px; border-radius: var(--radius-row); {st}">{ic(icon, 19)}</span>')


# ------------------------------------------------------------------ chat parts

def user_msg(text, time="14:02"):
    return ('<div style="display: flex; flex-direction: column; align-items: flex-end; gap: 4px">'
            f'<span style="font-size: var(--text-body-sm); {DIM}">{time}</span>'
            '<div style="max-width: 460px; padding: 11px 15px; border-radius: 18px 18px 6px 18px; background: color-mix(in srgb, var(--color-brand) 11%, var(--color-surface-raised)); '
            f'font-size: var(--text-body); line-height: 1.5">{text}</div></div>')


def agent_head(agent, name, model, when):
    return (f'<div style="display: flex; align-items: center; gap: 8px">{badge(agent, 22)}<b style="font-size: var(--text-note); font-weight: 600">{name}</b>'
            f'<span style="{MONO}; font-size: 11.5px; {DIM}">{model}</span><span style="font-size: var(--text-body-sm); {DIM}">· {when}</span></div>')


def steps(text):
    return (f'<div style="display: flex; align-items: center; gap: 10px; height: 38px; padding: 0 12px; border-radius: var(--radius-row); background: var(--color-wash); '
            f'font-size: var(--text-note); {MUTED}">{ic("layers", 14)}<span style="flex: 1">{text}</span>'
            f'<span style="color: var(--color-success)">{ic("check", 14, stroke=2.2)}</span>{ic("chevron-right", 14)}</div>')


def opt_row(n, title, desc, rec=False):
    r = pill("empfohlen", "brand") if rec else ""
    return (f'<div style="display: flex; gap: 12px; align-items: flex-start; padding: 12px 14px; border-radius: var(--radius-row); background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border)">'
            f'{kbd(n)}<div style="flex: 1; display: grid; gap: 2px"><span style="display: flex; align-items: center; gap: 8px; font-size: var(--text-body); font-weight: 600">{title}{r}</span>'
            f'<span style="font-size: var(--text-note); {MUTED}; line-height: 1.45">{desc}</span></div></div>')


def composer(agent, hints=""):
    """Same component as the chat pages: „Nachricht an <agent> …“ + full toolbar (+ / @ · model · context ring · mic · Live · send)."""
    ring = ('<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true" style="flex: none"><circle cx="11" cy="11" r="8" fill="none" stroke-width="3" style="stroke: var(--color-wash)"/>'
            '<circle cx="11" cy="11" r="8" fill="none" stroke-width="3" stroke-linecap="round" stroke-dasharray="19 50.3" transform="rotate(-90 11 11)" style="stroke: var(--color-brand)"/></svg>')
    glyph = lambda g, fs: (f'<span style="display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: var(--radius-md); {MUTED}; {MONO}; font-size: {fs}px">{g}</span>')
    live = (f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border-radius: var(--radius-pill); background: {wash("--color-live", 14)}; '
            f'color: var(--color-live); font-size: var(--text-body-sm); font-weight: 600">{ic("wave", 13)}Live</span>')
    model = "gpt-5.1-codex" if agent == "Codex" else "claude-opus-4-5"
    return ('<div style="display: grid; gap: 8px; padding: 12px 12px 10px 16px; border-radius: var(--radius-composer); background: var(--color-elevated); box-shadow: var(--shadow-float)">'
            f'<div style="min-height: 24px; font-size: var(--text-body); line-height: 1.5; {DIM}">Nachricht an {agent} … &nbsp;@ Datei &nbsp;/ Befehl</div>'
            f'<div style="display: flex; align-items: center; gap: 4px; margin-left: -6px">{btn("", "ghost", "plus", True)}{btn("", "ghost", "paperclip", True)}{glyph("/", 14)}{glyph("@", 13)}'
            f'<span style="flex: 1"></span>{hints}<span style="display: inline-flex; align-items: center; height: 26px; padding: 0 9px; border-radius: var(--radius-pill); background: var(--color-field); font: 500 11.5px/1 var(--font-mono)">{model}</span>'
            f'<span style="width: 6px"></span>{ring}<span style="width: 6px"></span>{btn("", "ghost", "mic", True)}{live}<span style="width: 4px"></span>'
            f'<span style="width: 32px; height: 32px; border-radius: 50%; background: var(--color-brand); color: var(--color-on-brand); display: inline-flex; align-items: center; justify-content: center; opacity: 0.55">{ic("send", 16, stroke=2.25)}</span></div></div>')


def crumbs_chat(space, agent, title, tone):
    return (f'<span style="width: 3px; height: 14px; border-radius: 2px; background: var({HUES[space]})"></span><span>{space}</span>{ic("chevron-right", 13)}'
            f'{badge(agent, 20)}<b style="color: var(--color-ink); font-weight: 600">{title}</b>{dot(tone, 6)}')


# ------------------------------------------------------------------ 1 · Inbox + Chat

def inbox_item(agent, title, space, text, tag, tone, when, sel=False, extra=""):
    st = ("background: var(--color-accent); box-shadow: inset 3px 0 0 var(--color-brand);" if sel else "")
    return (f'<div style="display: grid; gap: 4px; padding: 12px 14px; border-radius: var(--radius-row); {st}">'
            f'<div style="display: flex; align-items: center; gap: 8px">{badge(agent, 22)}<b style="flex: 1; min-width: 0; font-size: var(--text-note); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</b>'
            f'<span style="font-size: var(--text-body-sm); {DIM}">{when}</span></div>'
            f'<div style="display: flex; align-items: center; gap: 8px; padding-left: 30px">{space_chip(space)}<span style="flex: 1"></span>{pill(tag, tone, True)}</div>'
            f'<div style="padding-left: 30px; font-size: var(--text-note); {MUTED}; line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden">{text}</div>{extra}</div>')


def inbox_column(width=360, sel_first=True):
    items = (inbox_item("claude", "Recto-Export", "hollr", "Seitenleiste als gemeinsames Fragment ablegen oder in jede der 14 Seiten kopieren?", "fragt", "waiting", "3 Min.", sel_first)
             + inbox_item("omp", "TENDR-412 Pairing-Code", "tendr", f'<span style="{MONO}; font-size: 12px">bun run db:migrate --env staging</span>', "Freigabe", "waiting", "5 Min.",
                          extra=f'<div style="display: flex; gap: 6px; padding: 6px 0 0 30px">{btn("Erlauben", "primary", "check", True)}{btn("Ablehnen", "danger", None, True)}</div>')
             + inbox_item("codex", "Kartenansicht", "magicfink", f'Raster aus DESIGN.md übernommen · 14 Tests grün · {diffbar(184, 52)}', "fertig", "result", "8 Min.")
             + inbox_item("omp", "Dashboard-Limits", "hollr", "17/18 Tests · pooled() rundet 7d auf", "Tests rot", "danger", "14 Min."))
    run = "".join(run_row(*r, show_line=False) for r in RUNNING[:3])
    return (f'<section style="width: {width}px; flex: none; display: flex; flex-direction: column; background: color-mix(in srgb, var(--color-sidebar) 55%, var(--color-surface)); box-sizing: border-box">'
            f'<div style="display: flex; align-items: flex-end; gap: 10px; padding: 14px 18px 12px"><div style="flex: 1"><h1 style="margin: 0; font-size: 28px; line-height: 1.1; letter-spacing: var(--tracking-display); font-weight: 650">Inbox</h1>'
            f'<div style="font-size: var(--text-body-sm); margin-top: 4px"><span style="color: var(--color-status-waiting); font-weight: 500">2 warten</span><span style="{DIM}"> · 2 neue Ergebnisse</span></div></div>{tbtn("filter")}</div>'
            f'<div style="padding: 0 18px 10px">{segmented(["Alle", "Fragen", "Freigaben", "Ergebnisse"], 0, True)}</div>'
            f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: 0 8px; display: grid; align-content: start; gap: 2px">{items}'
            f'<div style="padding: 14px 10px 0">{caption("Läuft gerade · 4")}<div style="margin: 0 -10px">{run}</div></div></div></section>')


def frame_inbox_chat():
    q = (f'<div style="padding: 16px 18px; border-radius: var(--radius-lg); background: color-mix(in srgb, var(--color-status-waiting) 6%, var(--color-surface-raised)); '
         f'box-shadow: var(--glow-waiting), var(--shadow-card); display: grid; gap: 10px">'
         f'<div style="display: flex; align-items: center; gap: 8px">{pill("Claude fragt", "waiting", True)}<span style="font-size: var(--text-body-sm); {DIM}">vor 3 Min. · wartet auf dich</span></div>'
         '<div style="font-size: var(--text-subheading); font-weight: 600; line-height: 1.45">Soll die Seitenleiste als gemeinsames Fragment abgelegt oder in jede der 14 Seiten kopiert werden?</div>'
         + opt_row("1", "Als Fragment ablegen", f'<span style="{MONO}">pages/_fragments/sidebar.html</span>, eine Stelle zum Ändern.', True)
         + opt_row("2", "In jede Seite kopieren", "14 eigenständige Kopien, frei pro Seite editierbar.") + '</div>')
    stream = (f'<div style="display: grid; gap: 20px; padding: 8px 40px 0; max-width: 700px; margin: 0 auto">'
              + user_msg("Exportier die Hollr-Seiten nach Recto, damit wir dort weiter gestalten können. Gemeinsame Teile bitte nicht doppelt.", "14:02")
              + f'<div style="display: grid; gap: 12px">{agent_head("claude", "Claude Code", "claude-opus-4-5", "vor 6 Min.")}'
              + steps("9 Schritte · 14 Seiten gelesen · 2 Dateien angelegt")
              + '<p style="margin: 0; font-size: var(--text-body); line-height: 1.6">Alle 14 Seiten nutzen dieselbe Seitenleiste (je ~180 Zeilen). Recto kann Fragmente per '
              + f'<code style="{MONO}; font-size: 12.5px; padding: 1px 5px; border-radius: 5px; background: var(--color-field)">data-recto-include</code> einbinden. Bevor ich weitermache:</p>'
              + q + '</div></div>')
    chat = (f'<section style="flex: 1; min-width: 0; display: flex; flex-direction: column; position: relative">'
            + bar_top(crumbs_chat("hollr", "claude", "Recto-Export", "waiting") + branch("recto-pages"), tbtn("columns", True) + tbtn("panel-right") + tbtn("more"), search=False)
            + f'<div style="flex: 1; min-height: 0; overflow: hidden">{stream}</div>'
            + f'<div style="position: absolute; left: 32px; right: 32px; bottom: 22px">{composer("Claude")}</div></section>')
    return ipad("iPad · Inbox + Chat", rail("inbox") + inbox_column() + chat)


# ------------------------------------------------------------------ 2 · Spaces

SPACE_CARDS = [
    ("hollr", "workr", "~/projects/hollr", "main", [("omp", "Dashboard-Limits", "working"), ("claude", "Recto-Export", "waiting"), ("codex", "Inbox-Sync", "working")], (212, 64), "vor 1 Min."),
    ("tendr", "workr", "~/projects/tendr", "TENDR-412-pairing", [("omp", "TENDR-412 Pairing-Code", "working")], (96, 12), "vor 2 Min."),
    ("magicfink", "workr", "~/projects/magicfink", "main", [("codex", "Kartenansicht", "result")], (184, 52), "vor 8 Min."),
    ("hollr", "workr", "~/wt/hollr-git-graph", "feat/git-graph", [("omp", "Git-Verlauf", "idle")], (140, 78), "vor 2 Std.", "Worktree"),
    ("dotfiles", "mac-mini", "~/dotfiles", "main", [("shell", "zsh", "idle"), ("omp", "Neovim-Config", "idle")], (0, 0), "vor 1 Std."),
    ("hollr", "mac-mini", "~/src/hollr", "release-0.9", [("claude", "Release-Notes 0.9", "idle")], (107, 27), "gestern", "Release"),
]


def space_card(name, machine, path, br, sessions, diff, when, tag=None):
    hue = HUES[name]
    srows = "".join(f'<div style="display: flex; align-items: center; gap: 8px; height: 28px; font-size: var(--text-note)">{badge(a, 20)}'
                    f'<span style="flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{t}</span>{dot(s, 7, s in ("waiting",))}</div>' for a, t, s in sessions)
    d = diffbar(*diff) if diff[0] else f'<span style="font-size: var(--text-body-sm); {DIM}">sauber</span>'
    glow = "box-shadow: var(--glow-waiting), var(--shadow-card);" if any(s == "waiting" for _a, _t, s in sessions) else ""
    t = pill(tag, "neutral") if tag else ""
    return card(f'<div style="display: flex; align-items: center; gap: 10px"><span style="width: 34px; height: 34px; border-radius: var(--radius-md); background: {wash(hue, 20)}; color: var({hue}); '
                f'display: inline-flex; align-items: center; justify-content: center; font-weight: 700; font-size: 15px">{name[0].upper()}</span>'
                f'<div style="flex: 1; min-width: 0; display: grid"><span style="display: flex; gap: 8px; align-items: center"><b style="font-size: var(--text-subheading); font-weight: 600">{name}</b>{t}</span>'
                f'<span style="{MONO}; font-size: 11px; {DIM}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{machine} · {path}</span></div>{ic("more", 16, "var(--color-ink-dim)")}</div>'
                f'<div style="display: flex; align-items: center; gap: 10px; margin: 12px 0 8px">{branch(br)}<span style="flex: 1"></span>{d}</div>'
                f'<div style="display: grid; padding: 4px 10px; border-radius: var(--radius-row); background: var(--color-field)">{srows}</div>'
                f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 10px; font-size: var(--text-body-sm); {DIM}">{ic("clock", 12)}{when}<span style="flex: 1"></span>'
                f'<span style="color: var(--color-brand); font-weight: 500; display: inline-flex; align-items: center; gap: 4px">{ic("plus", 12)}Sitzung</span></div>',
                f"padding: 14px 16px; {glow}")


def frame_spaces():
    grid = "".join(space_card(*c) for c in SPACE_CARDS)
    main = (f'<section style="flex: 1; min-width: 0; display: flex; flex-direction: column">'
            + bar_top(f'<span style="color: var(--color-ink)">Spaces</span>', tbtn("plus"))
            + f'<div style="padding: 6px 28px 0">{h1("Spaces", "6 Spaces auf 2 Maschinen · 1 wartet auf dich", segmented(["Alle", "workr", "mac-mini", "build-01"]) + segmented(["Raster", "Liste"], 0))}'
            f'<div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px">{grid}</div>'
            f'<div style="display: flex; align-items: center; gap: 10px; margin-top: 22px; flex-wrap: nowrap">'
            f'<span style="font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; {DIM}; margin-right: 4px">Weitere</span>'
            + "".join(f'<span style="display: inline-flex; align-items: center; gap: 8px; height: 34px; padding: 0 12px; border-radius: var(--radius-pill); background: var(--color-surface-raised); font-size: var(--text-note)">{ic(i, 14, "var(--color-ink-dim)")}{t}<span style="{DIM}; font-size: 11px">{n}</span></span>'
                      for i, t, n in [("castle", "Sandcastle & Grills", "3"), ("eye", "Versteckt", "2"), ("server", "build-01 · herdr-ci", "1")])
            + f'<span style="flex: 1"></span><span style="display: inline-flex; align-items: center; gap: 8px; height: 34px; padding: 0 14px; border-radius: var(--radius-pill); box-shadow: inset 0 0 0 1px var(--color-border-strong); font-size: var(--text-note); {MUTED}">{ic("plus", 14)}Neuer Space</span></div></div></section>')
    return ipad("iPad · Spaces", rail("spaces") + main)


# ------------------------------------------------------------------ 3 · Chat + Inspector (Magic Keyboard)

def frame_chat_inspector():
    col = git_gen.chat_column()  # already carries the shared chat composer („Nachricht an omp …“)
    pointer = ('<span style="position: absolute; left: 812px; top: 336px; width: 22px; height: 22px; border-radius: 50%; background: color-mix(in srgb, var(--color-ink) 28%, transparent); '
               'box-shadow: 0 0 0 1px color-mix(in srgb, var(--color-ink) 22%, transparent), 0 2px 8px rgb(0 0 0 / 30%)"></span>')

    def sc(k, label):
        return f'<div style="display: flex; align-items: center; gap: 10px; height: 26px; font-size: var(--text-note)"><span style="flex: 1">{label}</span><span style="display: inline-flex; gap: 3px">{"".join(kbd(x) for x in k)}</span></div>'
    hud = (f'<div style="position: absolute; left: 186px; top: 440px; width: 520px; padding: 16px 20px; box-sizing: border-box; border-radius: var(--radius-dialog); '
           f'background: var(--color-elevated); box-shadow: var(--shadow-overlay); display: grid; grid-template-columns: 1fr 1fr; gap: 2px 28px">'
           f'<div style="grid-column: 1 / -1; display: flex; align-items: center; gap: 8px; margin-bottom: 6px"><b style="font-size: var(--text-note); font-weight: 650">Hollr</b><span style="font-size: var(--text-body-sm); {DIM}">⌘ halten · alle unter ⌘/</span></div>'
           + sc(["⌘", "K"], "Befehle / Suche") + sc(["⌘", "N"], "Neue Sitzung") + sc(["⌘", "⏎"], "Freigeben / Senden") + sc(["⌘", "⇧", "L"], "Nebenchat")
           + sc(["⌥", "Space"], "Live sprechen (halten)") + sc(["⌘", "⇧", "F"], "Live Vollbild") + sc(["⌘", "⇧", "R"], "Vorlesen") + sc(["⌘", "\\"], "Seitenleiste")
           + sc(["⌘", "P"], "Datei öffnen") + sc(["⌘", "/"], "Tastenkürzel") + '</div>')
    chat = (f'<section style="flex: 1; min-width: 0; display: flex; flex-direction: column; position: relative">'
            + bar_top(git_gen.crumbs_session(), tbtn("columns") + tbtn("panel-right", True))
            + f'<div style="flex: 1; min-height: 0; overflow: hidden; position: relative">{col}</div></section>')
    insp = f'<aside style="width: 360px; flex: none; background: var(--color-sidebar); display: flex; flex-direction: column; overflow: hidden">{git_gen.inspector_git()}</aside>'
    return ipad("iPad · Chat + Inspector", rail("spaces") + chat + insp + hud + pointer)


# ------------------------------------------------------------------ 4 · Live

def wave(n=64, h=120):
    import math
    bars = []
    for i in range(n):
        v = abs(math.sin(i * 0.47) * math.cos(i * 0.13)) * 0.85 + 0.12
        if 18 < i < 44:
            v = min(1, v + 0.25)
        bars.append(f'<span style="width: 4px; height: {max(6, int(v * h))}px; border-radius: 2px; background: var(--color-live); opacity: {0.45 + v * 0.55:.2f}"></span>')
    return f'<div style="display: flex; align-items: center; justify-content: center; gap: 4px; height: {h}px">{"".join(bars)}</div>'


def frame_live():
    orb = ('<div style="position: relative; width: 220px; height: 220px; margin: 0 auto">'
           f'<span style="position: absolute; inset: -60px; border-radius: 50%; background: radial-gradient(circle, {wash("--color-live", 26)}, transparent 65%)"></span>'
           f'<span style="position: absolute; inset: -14px; border-radius: 50%; box-shadow: inset 0 0 0 1px {wash("--color-live", 40)}"></span>'
           '<span style="position: absolute; inset: 0; border-radius: 50%; background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--color-live) 60%, white), var(--color-live) 62%, color-mix(in srgb, var(--color-live) 60%, black)); '
           'box-shadow: var(--glow-live)"></span></div>')

    def ctl(icon, label, kind="field"):
        bg = {"field": "background: var(--color-field); color: var(--color-ink)", "danger": "background: var(--color-danger); color: white",
              "on": f"background: {wash('--color-live', 20)}; color: var(--color-live)"}[kind]
        return (f'<div style="display: grid; justify-items: center; gap: 8px; font-size: var(--text-body-sm); {MUTED}">'
                f'<span style="width: 60px; height: 60px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; {bg}">{ic(icon, 24)}</span>{label}</div>')
    left = (f'<section style="flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; padding: 26px 40px 40px; box-sizing: border-box">'
            f'<div style="align-self: stretch; display: flex; align-items: center; gap: 10px">{tbtn("chevron-down")}<span style="flex: 1"></span>'
            f'<span style="display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 12px; border-radius: var(--radius-pill); background: var(--color-field); font-size: var(--text-note)">'
            f'{dot("live", 7, True)}Live · <span style="width: 3px; height: 12px; border-radius: 2px; background: var(--color-hue-purple)"></span>hollr · 4:12</span><span style="flex: 1"></span>{tbtn("more")}</div>'
            f'<div style="margin-top: 70px">{orb}</div>'
            f'<div style="margin-top: 54px; font-size: var(--text-heading); font-weight: 650; letter-spacing: -0.3px">Hört zu …</div>'
            f'<div style="margin-top: 6px; font-size: var(--text-body); {MUTED}">spricht mit {badge("omp", 20)} <b style="color: var(--color-ink); font-weight: 600">Dashboard-Limits</b> auf workr</div>'
            f'<div style="width: 100%; margin-top: 26px">{wave(60, 72)}</div><span style="flex: 1"></span>'
            f'<div style="display: flex; gap: 28px">{ctl("volume", "Lautsprecher", "on")}{ctl("mic", "Stumm")}{ctl("pause", "Pause")}{ctl("x", "Beenden", "danger")}</div></section>')

    def line(who, text, time, kind="you", chip=""):
        if kind == "you":
            head = f'<span style="color: var(--color-live); font-weight: 600">Du</span>'
            body_st = "font-size: var(--text-subheading); line-height: 1.5"
        else:
            head = f'<span style="display: inline-flex; align-items: center; gap: 6px; font-weight: 600">{badge(who, 18)}{"omp" if who == "omp" else "Hollr"}</span>'
            body_st = f"font-size: var(--text-subheading); line-height: 1.5; {MUTED}"
        return (f'<div style="display: grid; gap: 4px"><div style="display: flex; align-items: center; gap: 8px; font-size: var(--text-note)">{head}<span style="font-size: var(--text-body-sm); {DIM}">{time}</span></div>'
                f'<div style="{body_st}">{text}</div>{chip}</div>')

    def act(icon, text, tone="success"):
        return (f'<span style="justify-self: start; display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border-radius: var(--radius-pill); background: {wash(TONES[tone], 14)}; '
                f'color: var({TONES[tone]}); font-size: var(--text-body-sm); font-weight: 500">{ic(icon, 13)}{text}</span>')
    tr = (line("you", "Was wartet gerade auf mich?", "16:38")
          + line("omp", "Zwei Sachen: Claude fragt bei Recto-Export, ob die Seitenleiste ein Fragment wird. Und omp will in tendr die Migration auf staging ausführen.", "16:38", "agent")
          + line("you", "Fragment. Und die Migration darf laufen.", "16:39",
                 chip='<div style="display: flex; gap: 6px; flex-wrap: wrap; margin-top: 2px">' + act("send", "Antwort an Recto-Export: 1 · Fragment") + act("shield", "Freigabe TENDR-412 erteilt") + '</div>')
          + line("omp", "Erledigt. Die Migration läuft, ich sag Bescheid, wenn die Tests durch sind.", "16:39", "agent")
          + line("you", "Und bei den Dashboard-Limits – rundet <span style=\"background: color-mix(in srgb, var(--color-live) 18%, transparent); border-radius: 4px; padding: 0 3px\">pooled() jetzt richtig</span>", "16:40"))
    right = (f'<aside style="width: 470px; flex: none; display: flex; flex-direction: column; background: var(--color-sidebar); padding: 22px 26px 30px; box-sizing: border-box">'
             f'<div style="display: flex; align-items: center; gap: 10px; margin-bottom: 18px"><b style="font-size: var(--text-title); font-weight: 650">Transkript</b><span style="flex: 1"></span>'
             f'{segmented(["Alles", "Nur Aktionen"], 0, True)}</div>'
             f'<div style="flex: 1; min-height: 0; overflow: hidden; display: grid; align-content: start; gap: 20px">{tr}</div>'
             f'<div style="display: flex; align-items: center; gap: 10px; margin-top: 14px; height: 44px; padding: 0 8px 0 14px; border-radius: var(--radius-pill); background: var(--color-field); font-size: var(--text-note); {DIM}">'
             f'{ic("message", 15)}<span style="flex: 1">Sprich oder tippe …</span>{kbd("⌥")}{kbd("Space")}</div></aside>')
    return ipad("iPad · Live", left + right, bg=f"radial-gradient(120% 90% at 30% 40%, {wash('--color-live', 7)}, var(--color-surface) 60%)")


# ------------------------------------------------------------------ 5 · Slide Over (light)

def frame_slide_over():
    # the other app: Safari with tendr staging
    rows = "".join(f'<div style="display: grid; grid-template-columns: 1.2fr 1fr 0.8fr 0.6fr; gap: 16px; align-items: center; height: 46px; padding: 0 18px; box-shadow: 0 1px 0 #e6e8ee; font-size: 13px; color: #3a3f4b">'
                   f'<b style="font-weight: 600; color: #15181f">{a}</b><span>{b}</span><span style="font-family: var(--font-mono); font-size: 12px">{c}</span>'
                   f'<span style="justify-self: start; padding: 2px 8px; border-radius: 10px; background: {e}; font-size: 11px; font-weight: 600">{d}</span></div>'
                   for a, b, c, d, e in [("Kantine Nord", "Gerät 3", "K7Q-2PX", "aktiv", "#dff5e7"), ("Werk Süd", "Kasse 1", "M2C-9TT", "läuft ab", "#fdf0d5"),
                                         ("Zentrale", "Tablet 12", "R4H-7LN", "aktiv", "#dff5e7"), ("Werk Süd", "Kasse 2", "—", "offen", "#eceef3"),
                                         ("Lager Ost", "Scanner", "Z9D-1AW", "aktiv", "#dff5e7"), ("Kantine Nord", "Gerät 4", "—", "offen", "#eceef3")])
    safari = ('<div style="position: absolute; inset: 0; display: flex; flex-direction: column; background: #f6f7f9; color: #15181f; font-family: var(--font-body)">'
              '<div style="display: flex; align-items: center; gap: 14px; height: 52px; padding: 0 18px; background: #fbfbfc; box-shadow: 0 1px 0 #e3e5ea">'
              f'<span style="color: #3478f6; display: inline-flex; gap: 14px">{ic("sidebar", 20)}{ic("chevron-left", 20)}{ic("chevron-right", 20)}</span><span style="flex: 1"></span>'
              f'<span style="display: inline-flex; align-items: center; gap: 8px; width: 420px; height: 34px; justify-content: center; border-radius: 10px; background: #eceef2; font-size: 14px; color: #3a3f4b">{ic("lock", 13)}staging.tendr.app</span>'
              f'<span style="flex: 1"></span><span style="color: #3478f6; display: inline-flex; gap: 16px">{ic("external", 20)}{ic("plus", 20)}{ic("copy", 20)}</span></div>'
              '<div style="padding: 26px 32px; display: grid; gap: 18px">'
              '<div style="display: flex; align-items: center; gap: 12px"><span style="width: 34px; height: 34px; border-radius: 9px; background: #0e9aa7; color: white; font-weight: 800; display: inline-flex; align-items: center; justify-content: center">t</span>'
              '<b style="font-size: 22px; font-weight: 700">Geräte koppeln</b><span style="flex: 1"></span>'
              '<span style="height: 34px; padding: 0 14px; border-radius: 8px; background: #0e9aa7; color: white; font-size: 13px; font-weight: 600; display: inline-flex; align-items: center">Pairing-Code erzeugen</span></div>'
              '<div style="border-radius: 12px; background: white; box-shadow: 0 1px 3px rgb(20 24 31 / 8%); overflow: hidden">'
              '<div style="display: grid; grid-template-columns: 1.2fr 1fr 0.8fr 0.6fr; gap: 16px; height: 38px; align-items: center; padding: 0 18px; font-size: 11px; font-weight: 600; color: #7a808c; text-transform: uppercase; letter-spacing: 0.5px; background: #fafbfc">'
              '<span>Standort</span><span>Gerät</span><span>Code</span><span>Status</span></div>' + rows + '</div></div></div>')
    q = pcard(phead("claude", "Recto-Export", "hollr", pill("fragt", "waiting", True), "3 Min."),
              '<div style="margin: 10px 0 10px; font-size: var(--text-note); line-height: 1.45">Seitenleiste als Fragment ablegen oder in jede Seite kopieren?</div>'
              f'<div style="display: grid; gap: 6px">{big("1 · Als Fragment ablegen")}{big("2 · In jede Seite kopieren")}</div>', "waiting")
    p = pcard(phead("omp", "TENDR-412 Pairing-Code", "tendr", pill("Freigabe", "waiting", True), "5 Min."),
              f'<div style="margin: 10px 0; padding: 8px 10px; border-radius: var(--radius-md); background: var(--color-field); {MONO}; font-size: 11.5px; white-space: nowrap; overflow: hidden">$ bun run db:migrate --env staging</div>'
              f'<div style="display: flex; gap: 6px">{big("Ablehnen", "danger")}{big("Erlauben", "primary")}</div>')
    d = pcard(phead("codex", "Kartenansicht", "magicfink", pill("fertig", "result", True), "8 Min."),
              f'<div style="display: flex; align-items: center; gap: 10px; margin-top: 8px">{diffbar(184, 52)}<span style="flex: 1"></span><span style="font-size: var(--text-note); font-weight: 600; color: var(--color-brand)">Ansehen</span></div>')
    panel = ('<div style="position: absolute; right: 14px; top: 10px; bottom: 26px; width: 360px; border-radius: 26px; background: var(--color-surface); box-shadow: var(--shadow-overlay), 0 0 0 1px var(--color-border); '
             'display: flex; flex-direction: column; overflow: hidden">'
             '<div style="display: flex; justify-content: center; padding: 8px 0 2px"><span style="width: 40px; height: 5px; border-radius: 3px; background: var(--color-border-strong)"></span></div>'
             f'<div style="display: flex; align-items: center; gap: 8px; padding: 6px 16px 10px"><b style="font-size: 26px; letter-spacing: var(--tracking-display); font-weight: 700; flex: 1">Inbox</b>'
             f'{pill("2 warten", "waiting")}{btn("", "secondary", "filter", True)}</div>'
             f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: 0 12px; display: grid; align-content: start; gap: 10px">{q}{p}{d}'
             f'<div style="padding: 4px 4px 0">{caption("Läuft gerade · 4")}<div style="margin: 0 -10px">{run_row(*RUNNING[0], show_line=False)}</div></div></div>'
             '<div style="display: flex; align-items: center; justify-content: space-around; height: 58px; box-shadow: 0 -1px 0 var(--color-border); color: var(--color-ink-dim)">'
             f'<span style="color: var(--color-brand)">{ic("inbox", 22)}</span>{ic("layers", 22)}'
             '<span style="width: 40px; height: 40px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--color-live) 65%, white), var(--color-live) 70%); '
             f'display: inline-flex; align-items: center; justify-content: center; color: #04120b">{ic("mic", 18, stroke=2)}</span>{ic("search", 22)}{ic("more", 22)}</div></div>')
    return ipad("iPad · Slide Over", safari + panel, theme="hollr-next-light", bg="#f6f7f9")


if __name__ == "__main__":
    frames = [frame_inbox_chat(), frame_spaces(), frame_chat_inspector(), frame_live(), frame_slide_over()]
    txt = keep_ids("next-ipad.html", page(frames, "iPad"))
    open(inbox_gen.ROOT + "next-ipad.html", "w").write(txt)
    print("next-ipad.html", len(txt.encode()) // 1024, "KB")
