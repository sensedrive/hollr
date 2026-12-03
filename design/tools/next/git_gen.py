"""Hollr Next · Git & Dateien (Git, Dateien, Browser) → pages/next-git.html, -2, -3"""
import re
import sys

sys.path.insert(0, "/tmp/hollr-next")
from next_kit import *  # noqa: F401,F403
import chat_gen as cg  # shared chat top bar + composer

ROOT = "/Users/martin/projects/hollr/design/pages/"
MONO = "font-family: var(--font-mono)"
WASH = lambda var, pct=14: f"color-mix(in srgb, var({var}) {pct}%, transparent)"  # noqa: E731

# ---------------------------------------------------------------- small parts


def tabs_seg(items, sel, size="md"):
    """Segmented control. items: (key, icon, label, count)"""
    h = 32 if size == "md" else 28
    out = []
    for key, icon, label, count in items:
        on = key == sel
        st = ("background: var(--color-elevated); color: var(--color-ink); box-shadow: var(--shadow-card)" if on
              else "color: var(--color-ink-muted)")
        cnt = (f'<span style="font-size: 11px; font-weight: 650; color: {"var(--color-brand)" if on else "var(--color-ink-dim)"}">{count}</span>'
               if count else "")
        out.append(f'<span style="display: inline-flex; align-items: center; gap: 7px; height: {h - 6}px; padding: 0 12px; border-radius: var(--radius-pill); '
                   f'font-size: var(--text-note); font-weight: 550; white-space: nowrap; {st}">{ic(icon, 15) if icon else ""}{label}{cnt}</span>')
    return (f'<div style="display: inline-flex; align-items: center; gap: 2px; height: {h}px; padding: 3px; box-sizing: border-box; border-radius: var(--radius-pill); '
            f'background: var(--color-field); flex: none">{"".join(out)}</div>')


GLYPH = {"M": "--color-hue-yellow", "A": "--color-success", "D": "--color-danger", "R": "--color-hue-blue", "U": "--color-success"}


def glyph(s, size=20):
    var = GLYPH[s]
    return (f'<span style="display: inline-flex; align-items: center; justify-content: center; flex: none; width: {size}px; height: {size}px; '
            f'border-radius: 6px; background: {WASH(var, 16)}; color: var({var}); font: 700 11px/1 var(--font-mono)">{s}</span>')


def stat(add, rem, size=12):
    return (f'<span style="display: inline-flex; gap: 6px; font: 600 {size}px/1 var(--font-mono); flex: none">'
            f'<span style="color: var(--color-diff-added)">+{add}</span><span style="color: var(--color-diff-removed)">−{rem}</span></span>')


def chip_mono(text, tone="brand", dashed=False):
    var = TONES.get(tone, tone)
    border = f"box-shadow: inset 0 0 0 1px {WASH(var, 45)}" if dashed else ""
    bg = "transparent" if dashed else WASH(var, 14)
    return (f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 20px; padding: 0 7px; border-radius: 6px; background: {bg}; {border}; '
            f'color: var({var}); font: 600 11px/1 var(--font-mono); white-space: nowrap; flex: none">{text}</span>')


def avatar(who, size=20):
    if who in ("omp", "claude", "codex"):
        return badge(who, size)
    return (f'<span style="display: inline-flex; align-items: center; justify-content: center; flex: none; width: {size}px; height: {size}px; border-radius: 50%; '
            f'background: linear-gradient(135deg, var(--color-hue-blue), var(--color-hue-purple)); color: white; font-size: {max(9, size // 2 - 1)}px; font-weight: 700">MF</span>')


WHO = {"omp": "omp", "claude": "Claude Code", "codex": "Codex", "martin": "Martin"}


def iconbtn(icon, active=False, title=""):
    st = "background: var(--color-accent); color: var(--color-ink)" if active else "color: var(--color-ink-muted)"
    return (f'<span role="button" title="{title}" style="display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; '
            f'border-radius: var(--radius-md); flex: none; {st}">{ic(icon, 16)}</span>')


def crumbs_wb(view):
    return (f'<span style="width: 3px; height: 14px; border-radius: 2px; background: var(--color-hue-purple)"></span>'
            f'<span style="color: var(--color-ink); font-weight: 600">hollr</span>{ic("chevron-right", 13)}'
            f'<span>Git &amp; Dateien</span>{ic("chevron-right", 13)}<span style="color: var(--color-ink)">{view}</span>')


TOP_ACTIONS = iconbtn("refresh", title="Aktualisieren") + iconbtn("message", title="Chat daneben") + iconbtn("more")


def wb_header(sel, right=None):
    items = [("changes", "edit", "Änderungen", "7"), ("log", "clock", "Verlauf", ""), ("branches", "branch", "Branches", ""),
             ("files", "folder", "Dateien", ""), ("browser", "globe", "Browser", "")]
    if right is None:
        right = branch_switch() + btn("Pull", "ghost", "download", True) + btn("Push · 3", "secondary", "send", True)
    return (f'<div style="display: flex; align-items: center; gap: 10px; height: 56px; padding: 0 24px; box-sizing: border-box">'
            f'{tabs_seg(items, sel)}<span style="flex: 1"></span>{right}</div>')


def branch_switch():
    return (f'<span role="button" style="display: inline-flex; align-items: center; gap: 8px; height: 28px; padding: 0 10px; border-radius: var(--radius-md); '
            f'background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border); flex: none">'
            f'<span style="color: var(--color-hue-purple)">{ic("branch", 14)}</span>'
            f'<span style="font: 600 12px/1 var(--font-mono)">feat/git-graph</span>'
            f'<span style="font: 600 11px/1 var(--font-mono); color: var(--color-success)">↑3</span>'
            f'<span style="color: var(--color-ink-dim)">{ic("chevron-down", 13)}</span></span>')


# ---------------------------------------------------------------- syntax highlighting

KW = set("export const function return if else let for while new import from type interface switch case default async await of in as break".split())
TOK = re.compile(r'(//.*$|/\*.*?\*/|`[^`]*`|"[^"]*"|\'[^\']*\'|\b\d+(?:\.\d+)?\b|[A-Za-z_$][\w$]*|\s+|.)')


def hl(src):
    out, plain = [], ""
    for m in TOK.finditer(src):
        t = m.group(0)
        col = None
        if t.startswith("//") or t.startswith("/*"):
            col = "var(--color-syntax-comment); font-style: italic"
        elif t[0] in "`\"'":
            col = "var(--color-syntax-string)"
        elif t[0].isdigit():
            col = "var(--color-syntax-number)"
        elif re.match(r"[A-Za-z_$]", t):
            if t in KW:
                col = "var(--color-syntax-keyword)"
            elif t[0].isupper():
                col = "var(--color-syntax-type)"
            elif src[m.end():m.end() + 1] == "(" or src[m.end():m.end() + 4] == " = (":
                col = "var(--color-syntax-function)"
        if col:
            if plain:
                out.append(esc(plain))
                plain = ""
            out.append(f'<span style="color: {col}">{esc(t)}</span>')
        else:
            plain += t
    if plain:
        out.append(esc(plain))
    return "".join(out)


def code_line(n, src, mark=None, current=False, lh=20, fs=12.5, numw=44):
    gut = {"add": "var(--color-diff-added)", "mod": "var(--color-hue-yellow)", None: "transparent"}[mark]
    bg = "background: var(--color-accent); " if current else ""
    return (f'<div style="display: flex; {bg}height: {lh}px; line-height: {lh}px">'
            f'<span style="width: {numw}px; flex: none; text-align: right; padding-right: 12px; box-sizing: border-box; color: {"var(--color-ink)" if current else "var(--color-ink-dim)"}">{n}</span>'
            f'<span style="width: 3px; flex: none; background: {gut}; margin-right: 14px"></span>'
            f'<span style="white-space: pre; overflow: hidden">{hl(src)}</span></div>')


def diff_line(o, n, kind, src, lh=20, numw=36, compact=False):
    if kind == "+":
        bg, sign_c = f"background: {WASH('--color-diff-added', 13)}; ", "var(--color-diff-added)"
    elif kind == "-":
        bg, sign_c = f"background: {WASH('--color-diff-removed', 13)}; ", "var(--color-diff-removed)"
    else:
        bg, sign_c = "", "var(--color-ink-dim)"
    nums = "" if compact else (f'<span style="width: {numw}px; flex: none; text-align: right; color: var(--color-ink-dim)">{o}</span>')
    return (f'<div style="display: flex; {bg}height: {lh}px; line-height: {lh}px">{nums}'
            f'<span style="width: {numw}px; flex: none; text-align: right; color: var(--color-ink-dim)">{n}</span>'
            f'<span style="width: 26px; flex: none; text-align: center; color: {sign_c}">{kind if kind != " " else ""}</span>'
            f'<span style="white-space: pre; overflow: hidden">{hl(src)}</span></div>')


def fold_row(text, numw=72):
    return (f'<div style="display: flex; align-items: center; gap: 8px; height: 28px; padding-left: {numw - 46}px; color: var(--color-ink-dim); '
            f'background: var(--color-wash); font: 500 11.5px/1 var(--font-body)">{ic("chevron-down", 13)}{text}</div>')


# ---------------------------------------------------------------- content data

STAGED = [("M", "git.ts", "desktop/src/lib", 14, 3), ("A", "GraphCell.svelte", "desktop/src/lib/components/git", 47, 0)]
UNSTAGED = [("M", "HistoryTab.svelte", "desktop/src/lib/components/git", 38, 11), ("M", "de.json", "desktop/src/lib/i18n", 4, 0),
            ("D", "OldGraph.svelte", "desktop/src/lib/components/git", 0, 62), ("A", "gitRefs.ts", "desktop/src/lib", 31, 0),
            ("R", "git-panel.md", "docs", 6, 2)]

HUNK1 = [
    (93, 93, " ", "  return `${v.toFixed(v < 10 ? 1 : 0)} ${units[i]}`;"),
    (94, 94, " ", "}"),
    (95, 95, " ", ""),
    (96, 96, " ", "export const baseName = (p: string) => p.split(\"/\").pop() ?? p;"),
    (97, 97, " ", "export const dirName = (p: string) => p.split(\"/\").slice(0, -1).join(\"/\");"),
    (99, "", "-", "/** Status letter → color. */"),
    ("", 99, "+", "/** Status letter → color; untracked files count as added. */"),
    (100, 100, " ", "export const statusLabel = (s: string) => (s === \"?\" ? \"A\" : s);"),
    (101, 101, " ", "export const statusColor = (s: string) =>"),
    (102, "", "-", "  ({ A: \"var(--green)\", D: \"var(--red)\" })[s] ?? \"var(--purple)\";"),
    ("", 102, "+", "  ({ A: \"var(--green)\", \"?\": \"var(--green)\", D: \"var(--red)\", R: \"var(--blue)\" })[s];"),
    (103, 103, " ", ""),
]
HUNK2 = [
    (280, 280, " ", "export const LANE_COLORS = [\"var(--purple)\", \"var(--orange)\", \"var(--pink)\"];"),
    (281, "", "-", "export const laneColor = (i: number) => LANE_COLORS[i];"),
    ("", 281, "+", "export const laneColor = (i: number) => LANE_COLORS[i % LANE_COLORS.length];"),
    ("", 282, "+", ""),
    ("", 283, "+", "/** One row of the history graph: lanes before / after, the node lane. */"),
    ("", 284, "+", "export type GraphRow = {"),
    ("", 285, "+", "  commit: GraphCommit;"),
    ("", 286, "+", "  node: number;"),
    ("", 287, "+", "  before: (string | null)[];"),
    ("", 288, "+", "  after: (string | null)[];"),
    ("", 289, "+", "  outgoing: number[];"),
    ("", 290, "+", "};"),
    (282, 291, " ", ""),
]


def file_row(s, name, dirn, add, rem, selected=False, staged=False, compact=False):
    bg = "background: var(--color-accent); " if selected else ""
    act = (f'<span style="display: inline-flex; gap: 2px; color: var(--color-ink-muted)">'
           f'{btn("", "ghost", "x" if staged else "plus", True)}</span>') if not compact else ""
    sub = (f'<span style="font-size: 11.5px; color: var(--color-ink-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{dirn}</span>'
           if not compact else "")
    h = 36 if compact else 46
    return (f'<div style="display: flex; align-items: center; gap: 10px; min-height: {h}px; padding: 0 6px 0 10px; border-radius: var(--radius-row); {bg}">'
            f'{glyph(s)}<span style="flex: 1; min-width: 0; display: grid; gap: 1px">'
            f'<span style="font-size: var(--text-note); font-weight: 550; white-space: nowrap; overflow: hidden; text-overflow: ellipsis{"; text-decoration: line-through; color: var(--color-ink-muted)" if s == "D" else ""}">{name}'
            f'</span>{sub}</span>'
            f'{stat(add, rem, 11.5)}{act}</div>')


def group_head(label, n, action):
    return (f'<div style="display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 10px; margin-top: 6px; color: var(--color-ink-dim); '
            f'font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase">'
            f'<span>{label}</span><span style="color: var(--color-ink-muted)">{n}</span><span style="flex: 1"></span>'
            f'<span style="text-transform: none; letter-spacing: 0; font-size: var(--text-body-sm); font-weight: 500; color: var(--color-brand)">{action}</span></div>')


def commit_box(width_full=True):
    """The commit composer with the agent's message suggestion."""
    return (
        '<div style="background: var(--color-elevated); border-radius: var(--radius-lg); box-shadow: var(--shadow-float); padding: 12px; display: grid; gap: 10px">'
        '<div style="display: flex; align-items: center; gap: 8px">'
        f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 8px; border-radius: var(--radius-pill); background: {WASH("--color-agent-omp", 14)}; '
        f'color: var(--color-agent-omp); font-size: 11.5px; font-weight: 600">{ic("sparkles", 13)}Vorschlag von omp</span>'
        '<span style="flex: 1"></span>'
        f'<span style="display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; color: var(--color-ink-muted)">{ic("refresh", 13)}Neu</span></div>'
        '<div style="display: grid; gap: 4px; padding: 10px 12px; border-radius: var(--radius-md); background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border)">'
        '<span style="font-size: var(--text-note); font-weight: 600">Verlauf: Graph mit Remote-Branches</span>'
        '<span style="font-size: 12px; line-height: 17px; color: var(--color-ink-muted)">Remote-Tracking-Branches als gestrichelte Chips, Spuren-Farben rotieren, GraphCell zeichnet S-Kurven.</span></div>'
        '<div style="display: flex; align-items: center; gap: 8px">'
        f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--color-ink-muted)">'
        f'<span style="width: 14px; height: 14px; border-radius: 4px; box-shadow: inset 0 0 0 1.5px var(--color-border-strong)"></span>Amend</span>'
        '<span style="flex: 1"></span>'
        '<span style="display: inline-flex; align-items: center; height: 32px; border-radius: var(--radius-md); background: var(--color-brand); color: var(--color-on-brand); font-size: var(--text-note); font-weight: 600; flex: none">'
        f'<span style="display: inline-flex; align-items: center; gap: 7px; padding: 0 12px">{ic("check", 15)}Commit · 2</span>'
        f'<span style="display: inline-flex; align-items: center; height: 32px; padding: 0 8px; box-shadow: inset 1px 0 0 color-mix(in srgb, var(--color-on-brand) 25%, transparent)">{ic("chevron-down", 14)}</span></span>'
        '</div></div>'
    )


def file_card_head(s, path, name, add, rem, right=""):
    return (f'<div style="display: flex; align-items: center; gap: 10px; height: 44px; padding: 0 10px 0 12px">'
            f'<span style="color: var(--color-ink-dim)">{ic("chevron-down", 14)}</span>{glyph(s)}'
            f'<span style="font-size: var(--text-note); white-space: nowrap"><span style="color: var(--color-ink-muted)">{path}/</span><b style="font-weight: 600">{name}</b></span>'
            f'{pill("Gestaged", "success") if "Gestaged" in right else ""}<span style="flex: 1"></span>{stat(add, rem)}'
            f'{right.replace("Gestaged", "") if right else ""}</div>')


def hunk_head(text, actions=True):
    act = ""
    if actions:
        act = (f'<span style="display: inline-flex; gap: 4px; font-family: var(--font-body)">'
               f'{btn("Kommentieren", "ghost", "message", True)}{btn("Verwerfen", "ghost", "trash", True)}{btn("Hunk entfernen", "secondary", "x", True)}</span>')
    return (f'<div style="display: flex; align-items: center; gap: 10px; height: 36px; padding: 0 8px 0 16px; background: var(--color-wash); color: var(--color-ink-dim); font: 500 11.5px/1 var(--font-mono)">'
            f'<span style="flex: 1; white-space: nowrap; overflow: hidden">{text}</span>{act}</div>')


def agent_comment():
    return (
        '<div style="display: flex; gap: 10px; margin: 6px 16px 8px 88px; padding: 10px 12px; border-radius: var(--radius-row); background: var(--color-elevated); '
        f'box-shadow: var(--shadow-card); font-family: var(--font-body)">{avatar("martin", 22)}'
        '<div style="flex: 1; display: grid; gap: 4px"><span style="font-size: 12px; color: var(--color-ink-muted)"><b style="color: var(--color-ink); font-weight: 600">Kommentar an omp</b> · Zeile 102</span>'
        '<span style="font-size: var(--text-note); line-height: 19px">Fehlt hier nicht der Fallback auf <code style="font-family: var(--font-mono); font-size: 12px; padding: 1px 5px; border-radius: 5px; background: var(--color-field)">var(--purple)</code> für M?</span></div>'
        f'<span style="align-self: flex-end; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 50%; background: var(--color-brand); color: var(--color-on-brand)">{ic("send", 14, stroke=2.2)}</span></div>'
    )


# ---------------------------------------------------------------- frame 1: Änderungen + Diff

def frame_changes(theme="hollr-next", title="Git · Änderungen + Diff"):
    rows = [group_head("Gestaged", 2, "Alle entfernen")]
    rows += [file_row(*f, selected=(i == 0), staged=True) for i, f in enumerate(STAGED)]
    rows.append(group_head("Nicht gestaged", 5, "Alle stagen"))
    rows += [file_row(*f) for f in UNSTAGED]
    left = (
        '<div style="width: 330px; flex: none; display: flex; flex-direction: column; gap: 10px; padding: 4px 12px 16px 16px; box-sizing: border-box">'
        '<div style="display: flex; align-items: baseline; gap: 10px; padding: 0 6px">'
        '<h1 style="margin: 0; font-size: var(--text-title); font-weight: 650; letter-spacing: -0.2px">7 Änderungen</h1>'
        f'<span style="flex: 1"></span>{stat(140, 78, 12.5)}</div>'
        f'<div style="display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 10px; border-radius: var(--radius-md); background: var(--color-field); color: var(--color-ink-dim); font-size: var(--text-note)">{ic("filter", 14)}Dateien filtern …</div>'
        f'<div style="flex: 1; min-height: 0; display: grid; align-content: start; gap: 2px; overflow: hidden">{"".join(rows)}</div>'
        f'{commit_box()}</div>'
    )
    lines1 = "".join(diff_line(*l) for l in HUNK1[:10])
    lines1b = "".join(diff_line(*l) for l in HUNK1[10:])
    lines2 = "".join(diff_line(*l) for l in HUNK2)
    diff_card = (
        f'<div style="background: var(--color-surface-raised); border-radius: var(--radius-lg); box-shadow: var(--shadow-card); overflow: hidden">'
        + file_card_head("M", "desktop/src/lib", "git.ts", 14, 3, "Gestaged" + btn("Datei entfernen", "ghost", "x", True) + btn("", "ghost", "more", True))
        + fold_row("92 unveränderte Zeilen")
        + hunk_head("@@ -93,11 +93,12 @@ export const baseName")
        + f'<div style="font: 12px/20px var(--font-mono)">{lines1}</div>'
        + agent_comment()
        + f'<div style="font: 12px/20px var(--font-mono)">{lines1b}</div>'
        + fold_row("176 unveränderte Zeilen")
        + hunk_head("@@ -280,3 +280,13 @@ export const LANE_COLORS")
        + f'<div style="font: 12px/20px var(--font-mono)">{lines2}</div>'
        + '</div>'
    )
    right = (
        '<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px; padding: 4px 24px 0 8px; box-sizing: border-box">'
        '<div style="display: flex; align-items: center; gap: 8px; height: 32px">'
        '<span style="font-size: var(--text-note); color: var(--color-ink-muted)">Datei 1 von 7</span><span style="flex: 1"></span>'
        + btn("Leerzeichen ignorieren", "ghost", None, True)
        + tabs_seg([("u", None, "Untereinander", ""), ("s", None, "Nebeneinander", "")], "u", "sm")
        + f'</div><div style="flex: 1; min-height: 0; overflow: hidden">{diff_card}</div></div>'
    )
    main = (f'<div style="display: flex; flex-direction: column; height: 100%">{wb_header("changes")}'
            f'<div style="flex: 1; min-height: 0; display: flex">{left}{right}</div></div>')
    return desktop(title, main, nav="space", space="hollr", crumbs=crumbs_wb("Änderungen"), actions=TOP_ACTIONS, theme=theme)


# ---------------------------------------------------------------- frame 2: Chat + Inspector Git

def insp_tabs(sel):
    items = [("git", "git", "Git", "7"), ("files", "folder", "Dateien", ""), ("browser", "globe", "Browser", ""), ("info", "info", "Info", "")]
    t = []
    for key, icon, label, cnt in items:
        on = key == sel
        st = "background: var(--color-wash); color: var(--color-ink)" if on else "color: var(--color-ink-muted)"
        c = f'<span style="font-size: 11px; font-weight: 650; color: var(--color-brand)">{cnt}</span>' if cnt else ""
        t.append(f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 9px; border-radius: var(--radius-md); font-size: var(--text-body-sm); font-weight: 550; {st}">{ic(icon, 14)}{label}{c}</span>')
    return (f'<div style="display: flex; align-items: center; gap: 2px; height: 52px; padding: 0 10px 0 12px; flex: none">{"".join(t)}<span style="flex: 1"></span>'
            f'<span title="Als Vollansicht öffnen" style="color: var(--color-ink-muted)">{iconbtn("external")}</span>{iconbtn("x")}</div>')


def inspector_git():
    mini = [
        (101, 101, " ", "export const statusColor = (s) =>"),
        (102, "", "-", "  ({ A: \"var(--green)\", D: …"),
        ("", 102, "+", "  ({ A: \"var(--green)\", \"?\": …"),
        (103, 103, " ", ""),
    ]
    mini_html = "".join(diff_line(*l, lh=19, numw=30, compact=True) for l in mini)
    body = (
        '<div style="flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 12px; padding: 0 12px 12px; overflow: hidden">'
        # branch + PR
        '<div style="display: flex; align-items: center; gap: 8px; padding: 0 4px">'
        f'<span style="color: var(--color-hue-purple)">{ic("branch", 15)}</span><span style="font: 600 12.5px/1 var(--font-mono)">feat/git-graph</span>'
        f'<span style="font: 600 11px/1 var(--font-mono); color: var(--color-success)">↑3</span><span style="flex: 1"></span>'
        f'{pill("#214 · Checks laufen", "waiting", True)}</div>'
        + commit_box()
        + '<div style="display: grid; gap: 1px">'
        + group_head("Gestaged", 2, "Alle entfernen")
        + file_row("M", "git.ts", "", 14, 3, selected=True, compact=True)
        + '<div style="margin: 2px 0 6px 30px; border-radius: var(--radius-md); background: var(--color-surface); overflow: hidden; font: 11px/19px var(--font-mono)">'
        + mini_html + '</div>'
        + file_row("A", "GraphCell.svelte", "", 47, 0, compact=True)
        + group_head("Nicht gestaged", 5, "Alle stagen")
        + "".join(file_row(s, n, "", a, r, compact=True) for s, n, _d, a, r in UNSTAGED[:4])
        + '</div></div>'
    )
    return insp_tabs("git") + body


def chat_column(user_text=None, steps="14 Schritte · 7 Dateien · Tests grün", para=None, tail=None):
    summary = (
        '<div style="display: flex; align-items: center; gap: 10px; height: 36px; padding: 0 12px; border-radius: var(--radius-row); background: var(--color-surface-raised); '
        f'font-size: var(--text-note); color: var(--color-ink-muted)">{ic("layers", 14)}<span style="flex: 1">14 Schritte · 7 Dateien · Tests grün</span>'
        f'<span style="color: var(--color-success)">{ic("check", 14, stroke=2.2)}</span>{ic("chevron-right", 14)}</div>')
    changed = tail or (
        '<div style="display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: var(--radius-row); background: var(--color-accent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-brand) 35%, transparent)">'
        f'<span style="color: var(--color-brand)">{ic("git", 16)}</span><span style="flex: 1; display: grid; gap: 1px"><b style="font-size: var(--text-note); font-weight: 600">7 Dateien geändert</b>'
        f'<span style="font-size: 12px; color: var(--color-ink-muted)">git.ts, GraphCell.svelte, HistoryTab.svelte +4</span></span>{stat(140, 78)}'
        f'<span style="font-size: 12px; color: var(--color-brand); font-weight: 600">Im Inspector</span></div>')
    user = ('<div style="align-self: flex-end; max-width: 420px; padding: 10px 14px; border-radius: 18px 18px 6px 18px; background: var(--color-surface-raised); font-size: var(--text-body); line-height: 21px">'
            f'{user_text or "Zeig im Verlauf auch die Remote-Branches – gestrichelt, damit man sie von den lokalen unterscheidet."}</div>')
    agent = (
        f'<div style="display: grid; gap: 12px"><div style="display: flex; align-items: center; gap: 8px">{badge("omp")}<b style="font-size: var(--text-note)">omp</b>'
        '<span style="font: 12px/1 var(--font-mono); color: var(--color-ink-dim)">claude-opus-4-5</span><span style="font-size: 12px; color: var(--color-ink-dim)">· vor 4 Min</span></div>'
        + summary.replace("14 Schritte · 7 Dateien · Tests grün", steps)
        + (para or '<p style="margin: 0; font-size: var(--text-body); line-height: 22px">Erledigt. Remote-Tracking-Branches erscheinen jetzt als gestrichelte Chips neben dem Commit, '
          'die Spurfarben rotieren ab der vierten Spur. <code style="font: 12.5px var(--font-mono); padding: 1px 5px; border-radius: 5px; background: var(--color-field)">git.ts</code> '
          'und <code style="font: 12.5px var(--font-mono); padding: 1px 5px; border-radius: 5px; background: var(--color-field)">GraphCell.svelte</code> habe ich schon gestaged, '
          'den Rest kannst du prüfen. Eine Commit-Nachricht liegt bereit.</p>')
        + changed + '</div>')
    composer = f'<div style="position: absolute; left: 32px; right: 32px; bottom: 20px">{cg.composer(chips=False)}</div>'
    return (f'<div style="height: 100%; position: relative"><div style="display: flex; flex-direction: column; gap: 22px; padding: 20px 32px 0">{user}{agent}</div>{composer}</div>')


def crumbs_session(title="Dashboard-Limits", space="hollr", hue="--color-hue-purple"):
    return cg.crumbs(space, hue, "omp", title)


def frame_inspector():
    return desktop("Chat + Inspector Git", chat_column(), nav="space", space="hollr", session="Dashboard-Limits",
                   crumbs=crumbs_session(), actions=cg.top_actions("git"), inspector=inspector_git())


# ---------------------------------------------------------------- frames 3/4: Verlauf + Commit

LOG = [
    # lane, hash, refs, msg, who, age, faded
    (0, "", [], "Nicht committete Änderungen", None, "", False),
    (0, "a3f9c21", [("feat/git-graph", "--color-hue-purple", False), ("origin/feat/git-graph", "--color-hue-purple", True)], "Verlauf: Graph mit Remote-Branches", "martin", "2 Std", False),
    (0, "9b1e04d", [], "GraphCell: S-Kurven zwischen den Spuren", "omp", "5 Std", False),
    (1, "e71c3a8", [("main", "--color-hue-yellow", False), ("origin/main", "--color-hue-yellow", True)], "Sidebar: Spaces nach Server gruppieren", "martin", "gestern", False),
    (0, "4d22f90", [], "Branches-Tab: PR-Checks anzeigen", "claude", "gestern", False),
    (1, "c0a8b17", [], "Merge pull request #212 from martin/files-tab", "martin", "2 T", True),
    (2, "58f3e62", [], "FilesTab: Breadcrumbs und Filter", "codex", "2 T", False),
    (1, "1aa7d0c", [("v0.9.0", "--color-warning", False)], "Diff: unveränderte Zeilen falten", "martin", "3 T", False),
    (2, "77b9e15", [], "FileGlyph: Typ-Badges wie auf iOS", "codex", "3 T", False),
    (1, "f2d4c86", [], "Änderungen: Kommentar an den Agenten", "omp", "4 T", False),
    (1, "3c9e0a2", [], "Commit-Dialog: Agent schreibt die Nachricht", "claude", "5 T", False),
    (1, "b84f611", [("origin/release", "--color-ink-muted", True)], "Splitter: Breite pro Ort merken", "martin", "6 T", False),
    (1, "0e5d7c3", [], "Git-Panel: nebeneinander oder untereinander", "martin", "8 T", False),
    (1, "92ab4e8", [], "Skeletons statt Spinner", "omp", "9 T", False),
    (1, "6fe1b20", [], "DiffPane: Stagen aus der Werkzeugleiste", "martin", "11 T", False),
    (1, "d5c3a97", [], "Icon: eine Linienstärke für beide Raster", "codex", "12 T", False),
    (1, "8a01f4b", [], "Verlauf: Suche über Betreff, Autor und Hash", "martin", "2 Wo", False),
    (1, "471c9ee", [], "git.ts: Graph-Zeilen berechnen", "omp", "2 Wo", False),
]
EDGES = [(0, 0, 1, 0, True), (1, 0, 2, 0, False), (2, 0, 4, 0, False), (4, 0, 5, 1, False), (3, 1, 5, 1, False),
         (5, 1, 6, 2, False), (5, 1, 7, 1, False), (6, 2, 8, 2, False), (8, 2, 9, 1, False), (7, 1, 9, 1, False)]
LANE_COL = ["--color-hue-purple", "--color-hue-yellow", "--color-hue-pink"]
RH = 36


def graph_svg(n_rows, sel=None):
    w = 64
    h = n_rows * RH
    x = lambda l: 14 + l * 16  # noqa: E731
    y = lambda r: r * RH + RH // 2  # noqa: E731
    parts = []
    edges = EDGES + [(r, 1, r + 1, 1, False) for r in range(9, n_rows - 1)] + [(n_rows - 1, 1, n_rows, 1, False)]
    for r1, l1, r2, l2, dashed in edges:
        col = f"var({LANE_COL[l2 if l1 == 0 and l2 == 1 else max(l1, l2) if l1 != l2 else l1]})"
        if l1 != l2:
            col = f"var({LANE_COL[l1 if l2 < l1 else l2]})"
        da = ' stroke-dasharray="3 3"' if dashed else ""
        y2 = y(r2) if r2 < n_rows else h
        if l1 == l2:
            d = f"M{x(l1)} {y(r1)}L{x(l2)} {y2}"
        else:
            ym = y(r2) - RH
            d = f"M{x(l1)} {y(r1)}L{x(l1)} {ym}C{x(l1)} {ym + RH * 0.6} {x(l2)} {ym + RH * 0.4} {x(l2)} {y(r2)}"
        parts.append(f'<path d="{d}" stroke="{col}" stroke-width="2" fill="none"{da}/>')
    for i, (lane, hsh, refs, *_r) in enumerate(LOG[:n_rows]):
        col = f"var({LANE_COL[lane]})"
        if i == 0:
            parts.append(f'<circle cx="{x(lane)}" cy="{y(i)}" r="5" fill="var(--color-surface)" stroke="{col}" stroke-width="2" stroke-dasharray="2 2"/>')
        elif LOG[i][6]:
            parts.append(f'<circle cx="{x(lane)}" cy="{y(i)}" r="5" fill="var(--color-surface)" stroke="{col}" stroke-width="2"/>')
        else:
            ring = f'<circle cx="{x(lane)}" cy="{y(i)}" r="9" fill="none" stroke="{col}" stroke-opacity="0.35" stroke-width="2"/>' if sel == i else ""
            parts.append(f'{ring}<circle cx="{x(lane)}" cy="{y(i)}" r="{6 if refs else 5}" fill="{col}" stroke="var(--color-surface)" stroke-width="2"/>')
    return (f'<svg width="{w}" height="{h}" viewBox="0 0 {w} {h}" aria-hidden="true" style="position: absolute; left: 8px; top: 0">{"".join(parts)}</svg>')


def log_row(i, row, sel=None, narrow=False):
    lane, hsh, refs, msg, who, age, faded = row
    on = sel == i
    bg = "background: var(--color-accent); " if on else ""
    if i == 0:
        tail = "" if narrow else '<span style="font-size: 12px; color: var(--color-brand); font-weight: 600">Committen …</span>'
        return (f'<div style="display: flex; align-items: center; gap: 10px; height: {RH}px; padding: 0 12px 0 80px; border-radius: var(--radius-row)">'
                f'<b style="font-size: var(--text-note); font-weight: 600">{msg}</b>{pill("7 Dateien")}{stat(140, 78)}<span style="flex: 1"></span>{tail}</div>')
    chips = "".join(chip_mono(n, v, d) for n, v, d in refs[: (1 if narrow else 2)])
    color = "var(--color-ink-muted)" if faded else "var(--color-ink)"
    who_html = "" if narrow else (f'<span style="display: inline-flex; align-items: center; gap: 7px; width: 130px; flex: none; font-size: 12px; color: var(--color-ink-muted)">'
                                  f'{avatar(who, 18)}{WHO[who]}</span>')
    return (f'<div style="display: flex; align-items: center; gap: 10px; height: {RH}px; padding: 0 12px 0 80px; border-radius: var(--radius-row); {bg}">'
            f'{chips}<span style="flex: 1; min-width: 0; font-size: var(--text-note); font-weight: {600 if on else 500}; color: {color}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{msg}</span>'
            f'{avatar(who, 18) if narrow else who_html}'
            f'<span style="width: 62px; flex: none; font: 12px/1 var(--font-mono); color: var(--color-ink-dim)">{hsh}</span>'
            + ("" if narrow else f'<span style="width: 52px; flex: none; text-align: right; font-size: 12px; color: var(--color-ink-dim)">{age}</span>') + '</div>')


def log_toolbar(narrow=False):
    search_w = 220 if narrow else 300
    return (f'<div style="display: flex; align-items: center; gap: 10px; height: 44px">'
            f'<div style="display: flex; align-items: center; gap: 8px; width: {search_w}px; height: 32px; padding: 0 10px; box-sizing: border-box; border-radius: var(--radius-md); background: var(--color-field); color: var(--color-ink-dim); font-size: var(--text-note)">'
            f'{ic("search", 14)}Betreff, Autor oder Hash …</div>'
            + tabs_seg([("all", None, "Alle Branches", ""), ("cur", None, "Nur dieser", "")], "all", "sm")
            + ('' if narrow else f'<span style="display: inline-flex; align-items: center; gap: 8px; font-size: var(--text-note); color: var(--color-ink-muted)">'
               f'<span style="width: 30px; height: 18px; border-radius: 9px; background: var(--color-brand); position: relative"><span style="position: absolute; right: 2px; top: 2px; width: 14px; height: 14px; border-radius: 50%; background: white"></span></span>Remote-Branches</span>'
               '<span style="flex: 1"></span>'
               f'<span style="display: inline-flex; gap: 6px">{pill("omp", "neutral")}{pill("Claude Code", "neutral")}{pill("Codex", "neutral")}{pill("Martin", "neutral")}</span>')
            + '</div>')


def frame_log(title="Git · Verlauf", right=None):
    n = 18
    lst = (f'<div style="position: relative">{graph_svg(n)}<div style="display: grid; grid-template-columns: minmax(0, 1fr)">{"".join(log_row(i, r) for i, r in enumerate(LOG[:n]))}</div></div>')
    main = (f'<div style="display: flex; flex-direction: column; height: 100%">{wb_header("log", right)}'
            f'<div style="flex: 1; min-height: 0; display: flex; flex-direction: column; padding: 0 24px; overflow: hidden">{log_toolbar()}{lst}</div></div>')
    return desktop(title, main, nav="space", space="hollr", crumbs=crumbs_wb("Verlauf"), actions=TOP_ACTIONS)


def frame_commit():
    n = 18
    lst = (f'<div style="position: relative">{graph_svg(n, sel=1)}<div style="display: grid; grid-template-columns: minmax(0, 1fr)">{"".join(log_row(i, r, sel=1, narrow=True) for i, r in enumerate(LOG[:n]))}</div></div>')
    left = f'<div style="width: 520px; flex: none; display: flex; flex-direction: column; padding: 0 0 0 24px; overflow: hidden">{log_toolbar(True)}{lst}</div>'
    files = [("A", "gitRefs.ts", "desktop/src/lib", 31, 0), ("M", "HistoryTab.svelte", "desktop/src/lib/components/git", 38, 11),
             ("M", "git.ts", "desktop/src/lib", 22, 4), ("M", "de.json", "desktop/src/lib/i18n", 3, 0), ("M", "en.json", "desktop/src/lib/i18n", 3, 0)]
    frows = "".join(
        f'<div style="display: flex; align-items: center; gap: 10px; height: 40px; padding: 0 10px; border-radius: var(--radius-row){"; background: var(--color-field)" if i == 1 else ""}">'
        f'{glyph(s)}<span style="flex: 1; min-width: 0; font-size: var(--text-note); white-space: nowrap; overflow: hidden; text-overflow: ellipsis"><b style="font-weight: 600">{nm}</b> '
        f'<span style="color: var(--color-ink-dim); font-size: 12px">{d}</span></span>{stat(a, r)}</div>'
        for i, (s, nm, d, a, r) in enumerate(files))
    meta = lambda k, v: (f'<div style="display: flex; gap: 12px; font-size: 12.5px"><span style="width: 74px; flex: none; color: var(--color-ink-dim)">{k}</span>'  # noqa: E731
                         f'<span style="flex: 1; min-width: 0">{v}</span></div>')
    detail = (
        '<div style="flex: 1; min-width: 0; margin: 0 16px 16px 12px; padding: 22px 24px; border-radius: var(--radius-lg); background: var(--color-sidebar); display: flex; flex-direction: column; gap: 18px; overflow: hidden">'
        f'<div style="display: flex; align-items: center; gap: 10px">{avatar("martin", 28)}<span style="display: grid; gap: 1px"><b style="font-size: var(--text-note); font-weight: 600">Martin</b>'
        '<span style="font-size: 12px; color: var(--color-ink-dim)">heute, 14:12 · vor 2 Stunden</span></span><span style="flex: 1"></span>'
        f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 9px; border-radius: var(--radius-md); background: var(--color-field); font: 500 12px/1 var(--font-mono)">a3f9c21{ic("copy", 13)}</span>'
        f'{iconbtn("more")}</div>'
        '<div style="display: grid; gap: 8px"><h2 style="margin: 0; font-size: var(--text-heading); line-height: 30px; font-weight: 650; letter-spacing: -0.3px">Verlauf: Graph mit Remote-Branches</h2>'
        '<p style="margin: 0; font-size: var(--text-body); line-height: 22px; color: var(--color-ink-muted)">Remote-Tracking-Branches erscheinen als gestrichelte Chips, Stand des letzten Fetch. Der Schalter im Kopf merkt sich die Wahl pro Gerät.</p>'
        f'<div style="display: flex; gap: 6px; margin-top: 2px">{chip_mono("feat/git-graph", "--color-hue-purple")}{chip_mono("origin/feat/git-graph", "--color-hue-purple", True)}'
        f'{pill("Co-Autor: omp", "neutral")}</div></div>'
        f'<div style="display: flex; gap: 8px">{btn("Änderungen ansehen", "primary", "eye")}{btn("Im Chat erwähnen", "secondary", "message")}'
        f'<span style="flex: 1"></span>{iconbtn("branch", title="Branch von hier")}{iconbtn("refresh", title="Revert")}</div>'
        f'<div>{caption("Geänderte Dateien · 5", stat(97, 15))}<div style="display: grid; gap: 1px">{frows}</div></div>'
        '<div style="display: grid; gap: 8px; padding: 14px 16px; border-radius: var(--radius-row); background: var(--color-surface-raised)">'
        + meta("Commit", '<span style="font: 12px var(--font-mono)">a3f9c21e8b04d7f1c2e95a6038d4b71f0c9e2a54</span>')
        + meta("Eltern", '<span style="font: 12px var(--font-mono); color: var(--color-brand)">9b1e04d</span>')
        + meta("Autor", 'Martin &lt;martin@hollr.dev&gt;')
        + meta("Signiert", f'<span style="display: inline-flex; align-items: center; gap: 5px; color: var(--color-success)">{ic("shield", 13)}SSH-Schlüssel · workr</span>')
        + '</div></div>'
    )
    main = (f'<div style="display: flex; flex-direction: column; height: 100%">{wb_header("log")}'
            f'<div style="flex: 1; min-height: 0; display: flex">{left}{detail}</div></div>')
    return desktop("Git · Commit", main, nav="space", space="hollr", crumbs=crumbs_wb("Verlauf › a3f9c21"), actions=TOP_ACTIONS)


# ---------------------------------------------------------------- frame 5: Branches & PRs

CHECK_TONE = {"ok": ("--color-success", "check-circle"), "run": ("--color-status-waiting", "clock"), "fail": ("--color-danger", "x"), "wait": ("--color-ink-dim", "clock")}


def check_row(state, name, meta, extra=""):
    var, icon = CHECK_TONE[state]
    spin = (f'<span style="display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; border-radius: 50%; background: {WASH(var, 16)}; color: var({var}); flex: none">'
            f'{ic(icon, 13, stroke=2.2)}</span>')
    return (f'<div style="display: flex; align-items: center; gap: 10px; min-height: 40px; padding: 4px 10px; border-radius: var(--radius-row){"; background: " + WASH("--color-danger", 7) if state == "fail" else ""}">'
            f'{spin}<span style="flex: 1; min-width: 0; display: grid; gap: 1px"><span style="font: 600 12.5px/18px var(--font-mono)">{name}</span>'
            f'<span style="font-size: 12px; color: {"var(--color-danger)" if state == "fail" else "var(--color-ink-dim)"}">{meta}</span></span>{extra}</div>')


def pr_chip(num, state):
    var = {"ok": "--color-success", "run": "--color-status-waiting", "fail": "--color-danger", "draft": "--color-ink-dim", "merged": "--color-success"}[state]
    icon = {"ok": "check", "run": "clock", "fail": "x", "draft": "edit", "merged": "git"}[state]
    return (f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 8px; border-radius: var(--radius-pill); background: {WASH(var, 14)}; '
            f'color: var({var}); font: 600 11.5px/1 var(--font-mono); flex: none">{ic(icon, 12, stroke=2.2)}#{num}</span>')


def branch_row(name, sub, ahead="", pr=None, current=False, remote=False, hue="--color-ink-dim"):
    nm_style = "font: 600 12.5px/18px var(--font-mono)" + ("; color: var(--color-ink-muted)" if remote else "")
    return (f'<div style="display: flex; align-items: center; gap: 10px; min-height: 46px; padding: 0 10px; border-radius: var(--radius-row){"; background: var(--color-accent)" if current else ""}">'
            f'<span style="color: var({hue})">{ic("branch", 15)}</span>'
            f'<span style="flex: 1; min-width: 0; display: grid; gap: 1px"><span style="{nm_style}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{name}</span>'
            f'<span style="font-size: 12px; color: var(--color-ink-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{sub}</span></span>'
            f'<span style="font: 600 11px/1 var(--font-mono)">{ahead}</span>{pr_chip(*pr) if pr else ""}</div>')


def frame_branches(theme="hollr-next", title="Git · Branches & PRs"):
    hero = (
        '<div style="background: var(--color-surface-raised); border-radius: var(--radius-lg); box-shadow: var(--shadow-card); padding: 18px; display: grid; gap: 14px">'
        '<div style="display: flex; align-items: center; gap: 10px">'
        f'<span style="color: var(--color-hue-purple)">{ic("branch", 18)}</span><span style="font: 650 15px/1 var(--font-mono)">feat/git-graph</span>{pill("aktuell", "brand")}'
        '<span style="flex: 1"></span><span style="font: 600 12px/1 var(--font-mono); color: var(--color-success)">↑3 zum Pushen</span></div>'
        '<div style="display: flex; align-items: flex-start; gap: 12px; padding: 14px; border-radius: var(--radius-row); background: var(--color-field)">'
        f'<span style="color: var(--color-status-waiting); margin-top: 2px">{ic("git", 18)}</span>'
        '<div style="flex: 1; display: grid; gap: 4px"><span style="font-size: var(--text-subheading); font-weight: 600">#214 Verlauf: Graph mit Remote-Branches</span>'
        '<span style="font-size: 12.5px; color: var(--color-ink-muted)">feat/git-graph → main · von omp · vor 2 Std</span></div>'
        f'{pill("Checks laufen", "waiting", True)}</div>'
        f'<div>{caption("Checks · 3 von 5 fertig", "GitHub Actions")}<div style="display: grid; gap: 2px">'
        + check_row("ok", "build-macos", "erfolgreich · 3:12")
        + check_row("fail", "lint", "2 Fehler in GraphCell.svelte · Zeile 41, 58", btn("An omp geben", "secondary", "send", True) + btn("Log", "ghost", None, True))
        + check_row("run", "test-unit", "läuft seit 1:40 · 212 von 318 Tests", f'<span style="width: 90px; height: 4px; border-radius: 2px; background: var(--color-wash); overflow: hidden; display: inline-block"><span style="display: block; width: 60px; height: 4px; background: var(--color-status-waiting)"></span></span>')
        + check_row("ok", "review · Claude Code", "keine Einwände · 4 Hinweise")
        + check_row("wait", "e2e-ios", "wartet auf test-unit")
        + '</div></div>'
        f'<div style="display: flex; gap: 8px">{btn("Pushen · 3", "primary", "send")}{btn("Auf GitHub öffnen", "secondary", "external")}{btn("Als bereit markieren", "ghost", "check")}</div>'
        '</div>')
    others = (
        f'<div>{caption("Weitere Pull Requests")}<div style="display: grid; gap: 8px">'
        + "".join(
            f'<div style="display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: var(--radius-row); background: var(--color-surface-raised)">'
            f'{pr_chip(n, st)}<span style="flex: 1; min-width: 0; display: grid; gap: 1px"><span style="font-size: var(--text-note); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{t}</span>'
            f'<span style="font-size: 12px; color: var(--color-ink-dim)">{m}</span></span>{a}</div>'
            for n, st, t, m, a in [
                ("209", "fail", "Diff: Faltung zählt die letzte Zeile mit", "fix/diff-fold-off-by-one · test-unit fehlgeschlagen", avatar("codex", 22)),
                ("207", "draft", "TENDR-412 Pairing-Code: QR und Kurzcode", "Entwurf · 6 Commits · keine Checks", avatar("omp", 22)),
            ])
        + '</div></div>')
    left = f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 22px">{hero}{others}</div>'
    local = [("feat/git-graph", "Verlauf: Graph mit Remote-Branches · 2 Std", '<span style="color: var(--color-success)">↑3</span>', ("214", "run"), True, False, "--color-hue-purple"),
             ("main", "Sidebar: Spaces nach Server gruppieren · 1 T", '<span style="color: var(--color-status-waiting)">↓2</span>', None, False, False, "--color-hue-yellow"),
             ("fix/diff-fold-off-by-one", "Diff: Faltung zählt die letzte Zeile mit · 3 T", '<span style="color: var(--color-success)">↑1</span> <span style="color: var(--color-status-waiting)">↓4</span>', ("209", "fail"), False, False, "--color-ink-dim"),
             ("TENDR-412-pairing-code", "Pairing-Code: QR und Kurzcode · 4 T", '<span style="color: var(--color-success)">↑6</span>', ("207", "draft"), False, False, "--color-ink-dim")]
    remote = [("origin/martin/files-tab", "FilesTab: Breadcrumbs und Filter · 2 T", "", ("212", "merged"), False, True, "--color-ink-dim"),
              ("origin/release", "Splitter: Breite pro Ort merken · 6 T", "", None, False, True, "--color-ink-dim"),
              ("origin/codex/inbox-sync", "Inbox: Zustand über Geräte syncen · 3 Std", "", None, False, True, "--color-ink-dim")]
    right = (
        '<div style="width: 380px; flex: none; display: flex; flex-direction: column; gap: 14px">'
        '<div style="display: flex; align-items: center; gap: 8px">'
        f'<div style="flex: 1; display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 10px; border-radius: var(--radius-md); background: var(--color-field); color: var(--color-ink-dim); font-size: var(--text-note)">{ic("filter", 14)}Branches filtern …</div>'
        f'{btn("Neu", "secondary", "plus", True)}</div>'
        f'<div>{caption("Lokal · 4")}<div style="display: grid; gap: 1px">{"".join(branch_row(*b) for b in local)}</div></div>'
        f'<div>{caption("Remote · origin", "Fetch vor 3 Min")}<div style="display: grid; gap: 1px">{"".join(branch_row(*b) for b in remote)}</div></div>'
        '</div>')
    main = (f'<div style="display: flex; flex-direction: column; height: 100%">{wb_header("branches")}'
            f'<div style="flex: 1; min-height: 0; display: flex; gap: 28px; padding: 6px 28px 0; overflow: hidden">{left}{right}</div></div>')
    return desktop(title, main, nav="space", space="hollr", crumbs=crumbs_wb("Branches"), actions=TOP_ACTIONS, theme=theme)


# ---------------------------------------------------------------- page 2: Dateien, Bild, Browser

TREE = [
    (0, "dir", "desktop", None, True), (1, "dir", "src", None, True), (2, "dir", "lib", None, True),
    (3, "dir", "components", "M", False), (3, "dir", "i18n", "M", False), (3, "dir", "views", None, False),
    (3, "ts", "agent.ts", None, False), (3, "ts", "api.ts", None, False), (3, "ts", "git.ts", "M", False),
    (3, "ts", "gitRefs.ts", "A", False), (3, "ts", "i18n.ts", None, False), (3, "ts", "layoutPrefs.ts", None, False),
    (3, "ts", "store.svelte.ts", None, False), (3, "css", "theme.css", None, False),
    (2, "dir", "routes", None, False), (1, "dir", "src-tauri", None, False),
    (0, "dir", "assets", None, True), (1, "dir", "screens", None, True), (2, "png", "pairing-ios.png", "M", False),
    (2, "png", "inbox-mac.png", None, False), (0, "dir", "docs", None, False), (0, "md", "README.md", None, False),
]
TYPE_BADGE = {"ts": ("TS", "--color-hue-blue"), "css": ("#", "--color-hue-pink"), "png": ("◩", "--color-hue-green"), "md": ("M↓", "--color-ink-muted")}


def tree(sel):
    rows = []
    for depth, kind, name, st, open_ in TREE:
        on = name == sel
        bg = "background: var(--color-accent); color: var(--color-ink); " if on else ""
        if kind == "dir":
            icon = f'<span style="color: var(--color-ink-dim)">{ic("chevron-down" if open_ else "chevron-right", 12)}</span><span style="color: var(--color-hue-blue)">{ic("folder", 15)}</span>'
        else:
            lab, var = TYPE_BADGE[kind]
            icon = (f'<span style="width: 12px"></span><span style="display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; border-radius: 4px; '
                    f'background: {WASH(var, 18)}; color: var({var}); font: 700 8.5px/1 var(--font-mono); flex: none">{lab}</span>')
        mark = (f'<span style="font: 700 11px/1 var(--font-mono); color: var({GLYPH[st]})">{st if kind != "dir" else "●"}</span>' if st else "")
        col = f"color: var({GLYPH[st]})" if st and kind != "dir" else "color: var(--color-ink)"
        rows.append(f'<div style="display: flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px 0 {8 + depth * 14}px; border-radius: var(--radius-md); {bg}font-size: var(--text-note)">'
                    f'{icon}<span style="flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; {col}">{name}</span>{mark}</div>')
    return (
        '<div style="width: 268px; flex: none; display: flex; flex-direction: column; gap: 10px; padding: 0 8px 16px 16px; box-sizing: border-box; overflow: hidden">'
        '<div style="display: flex; align-items: center; gap: 6px; height: 32px; padding: 0 10px; border-radius: var(--radius-md); background: var(--color-field); color: var(--color-ink-dim); font-size: var(--text-note)">'
        f'{ic("search", 14)}<span style="flex: 1">Datei öffnen …</span><span style="font-size: 11px">⌘P</span></div>'
        '<div style="display: flex; align-items: center; gap: 6px; padding: 0 4px; font-size: 12px; color: var(--color-ink-dim)">'
        f'<span style="font: 500 11.5px/1 var(--font-mono)">~/projects/hollr</span><span style="flex: 1"></span>{pill("Nur geänderte", "neutral")}</div>'
        f'<div style="display: grid; gap: 1px">{"".join(rows)}</div></div>')


def file_tabs(active):
    tabs = [("git.ts", "ts", True), ("GraphCell.svelte", "ts", False), ("pairing-ios.png", "png", False)]
    out = []
    for name, kind, dirty in tabs:
        on = name == active
        lab, var = TYPE_BADGE[kind]
        st = "background: var(--color-surface-raised); color: var(--color-ink); box-shadow: var(--shadow-card)" if on else "color: var(--color-ink-muted)"
        out.append(f'<span style="display: inline-flex; align-items: center; gap: 7px; height: 30px; padding: 0 10px; border-radius: var(--radius-md); font-size: var(--text-body-sm); font-weight: 550; {st}">'
                   f'<span style="color: var({var}); font: 700 9px/1 var(--font-mono)">{lab}</span>{name}'
                   f'<span style="color: var(--color-ink-dim)">{ic("x", 12) if on else ""}</span></span>')
    return f'<div style="display: flex; align-items: center; gap: 4px">{"".join(out)}</div>'


CODE = [
    (82, "export function bytes(n: number): string {", None), (83, "  if (n < 1024) return `${n} B`;", None),
    (84, "  const units = [\"KB\", \"MB\", \"GB\"];", None), (85, "  let v = n / 1024;", None), (86, "  let i = 0;", None),
    (87, "  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }", None),
    (88, "  return `${v.toFixed(v < 10 ? 1 : 0)} ${units[i]}`;", None), (89, "}", None), (90, "", None),
    (91, "export const baseName = (p: string) => p.split(\"/\").pop() ?? p;", None),
    (92, "export const dirName = (p: string) => p.split(\"/\").slice(0, -1).join(\"/\");", None),
    (93, "export const joinPath = (dir: string, name: string) => (dir ? `${dir}/${name}` : name);", None),
    (94, "export const extOf = (p: string) => {", None), (95, "  const n = baseName(p).toLowerCase();", None),
    (96, "  if (n === \"dockerfile\" || n.startsWith(\"dockerfile.\")) return \"dockerfile\";", None),
    (97, "  return n.includes(\".\") ? (n.split(\".\").pop() ?? \"\") : \"\";", None), (98, "};", None), (99, "", None),
    (100, "/** M / A / D / R badge text and color (untracked \"?\" shows as A). */", "mod"),
    (101, "export const statusLabel = (s: string) => (s === \"?\" ? \"A\" : s);", None),
    (102, "export const statusColor = (s: string) =>", None),
    (103, "  ({ A: \"var(--green)\", \"?\": \"var(--green)\", D: \"var(--red)\", R: \"var(--blue)\" })[s];", "mod"),
    (104, "", None),
    (105, "export const sumAdd = (files: FileChange[]) => files.reduce((n, f) => n + f.add, 0);", "add"),
    (106, "export const sumDel = (files: FileChange[]) => files.reduce((n, f) => n + f.del, 0);", "add"),
    (107, "", None), (108, "// ------------------------------------------------------------ file icons", None), (109, "", None),
    (110, "/** Small letter/glyph badge + color per file type (FileIcon.symbol on iOS). */", None),
    (111, "export function fileIcon(name: string, dir: boolean): { glyph: string; color: string } {", None),
    (112, "  if (dir) return { glyph: \"dir\", color: \"#6ca6f0\" };", None),
    (113, "  const lower = name.toLowerCase();", None),
    (114, "  if (lower.startsWith(\".env\")) return { glyph: \"≡\", color: \"#e5c07b\" };", None),
    (115, "  switch (extOf(name)) {", None),
    (116, "    case \"ts\": case \"tsx\": return { glyph: \"TS\", color: \"#3b82d6\" };", None),
]


def viewer_head(path, name, meta, actions):
    return (f'<div style="display: flex; align-items: center; gap: 10px; height: 40px; padding: 0 14px 0 16px">'
            f'<span style="font: 12px/1 var(--font-mono); color: var(--color-ink-muted); white-space: nowrap">{path}/<b style="color: var(--color-ink); font-weight: 650">{name}</b></span>'
            f'<span style="font-size: 12px; color: var(--color-ink-dim); white-space: nowrap">{meta}</span><span style="flex: 1"></span>{actions}</div>')


def frame_code(title="Dateien · Code"):
    code = "".join(code_line(n, s, m, current=(n == 101)) for n, s, m in CODE)
    acts = (btn("", "ghost", "copy", True) + btn("Im Chat erwähnen", "ghost", "message", True) + btn("Diff", "secondary", "git", True)
            + btn("", "ghost", "clock", True) + btn("", "ghost", "external", True))
    viewer = (
        '<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px; padding: 0 24px 16px 8px; box-sizing: border-box">'
        f'{file_tabs("git.ts")}'
        '<div style="flex: 1; min-height: 0; background: var(--color-surface-raised); border-radius: var(--radius-lg); box-shadow: var(--shadow-card); overflow: hidden; display: flex; flex-direction: column">'
        + viewer_head("desktop/src/lib", "git.ts", "· Zeile 101 · 329 Zeilen · 14,7 KB · TypeScript", acts)
        + f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: 4px 0; font: 12.5px/20px var(--font-mono)">{code}</div>'
        + '</div></div>')
    main = (f'<div style="display: flex; flex-direction: column; height: 100%">{wb_header("files")}'
            f'<div style="flex: 1; min-height: 0; display: flex">{tree("git.ts")}{viewer}</div></div>')
    return desktop(title, main, nav="space", space="hollr", crumbs=crumbs_wb("Dateien"), actions=TOP_ACTIONS)


def pairing_shot(w=236, h=510):
    """The screenshot content: tendr iPhone pairing screen."""
    qr = "".join(
        f'<span style="width: 14px; height: 14px; border-radius: 3px; background: {"#111" if c == "1" else "transparent"}"></span>'
        for c in "1101011010011101101100110110101101101011101011011011010010110111100110110101")[:0]
    cells = []
    pattern = ["1100111", "1011010", "0110101", "1101011", "0011101", "1010110", "1101011"]
    for r, rowp in enumerate(pattern):
        for c, ch in enumerate(rowp):
            if ch == "1":
                cells.append(f'<span style="position: absolute; left: {12 + c * 16}px; top: {12 + r * 16}px; width: 13px; height: 13px; border-radius: 3px; background: #111"></span>')
    return (
        f'<div style="position: relative; width: {w}px; height: {h}px; border-radius: 30px; background: #0f1115; box-shadow: var(--shadow-overlay), 0 0 0 1px rgb(255 255 255 / 10%); '
        'display: flex; flex-direction: column; align-items: center; color: #f2f3f7; font-family: var(--font-body); overflow: hidden; flex: none">'
        '<span style="margin-top: 14px; font-size: 11px; font-weight: 600">9:41</span>'
        '<span style="margin-top: 46px; font-size: 20px; font-weight: 700">Mac koppeln</span>'
        '<span style="margin-top: 8px; width: 180px; text-align: center; font-size: 11px; line-height: 15px; color: #9aa0ad">Scanne den Code in Hollr auf dem Mac oder tippe den Kurzcode ein.</span>'
        f'<span style="position: relative; margin-top: 22px; width: 136px; height: 136px; border-radius: 14px; background: white">{qr}{"".join(cells)}</span>'
        '<span style="margin-top: 20px; font: 700 24px/1 var(--font-mono); letter-spacing: 3px">482 913</span>'
        '<span style="margin-top: 8px; font-size: 11px; color: #7b8190">gültig noch 4:12</span>'
        '<span style="position: absolute; left: 18px; right: 18px; bottom: 26px; height: 38px; border-radius: 12px; background: #8ea2ff; color: #0b0d1a; font-size: 13px; font-weight: 650; display: flex; align-items: center; justify-content: center">Code erneuern</span>'
        '</div>')


def frame_image():
    checker = ("background-color: var(--color-surface); background-image: linear-gradient(45deg, var(--color-wash) 25%, transparent 25%, transparent 75%, var(--color-wash) 75%), "
               "linear-gradient(45deg, var(--color-wash) 25%, transparent 25%, transparent 75%, var(--color-wash) 75%); background-size: 20px 20px; background-position: 0 0, 10px 10px")
    before = ('<div style="display: grid; justify-items: center; gap: 10px">'
              f'{pill("Vorher · main", "neutral")}<div style="opacity: 0.55">{pairing_shot(220, 476)}</div></div>')
    after = ('<div style="display: grid; justify-items: center; gap: 10px">'
             f'{pill("Jetzt · geändert", "result")}{pairing_shot(220, 476)}</div>')
    acts = (tabs_seg([("fit", None, "Einpassen", ""), ("100", None, "100 %", "")], "fit", "sm")
            + btn("", "ghost", "paperclip", True) + btn("", "ghost", "download", True) + btn("", "ghost", "external", True))
    viewer = (
        '<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px; padding: 0 24px 16px 8px; box-sizing: border-box">'
        f'{file_tabs("pairing-ios.png")}'
        '<div style="flex: 1; min-height: 0; background: var(--color-surface-raised); border-radius: var(--radius-lg); box-shadow: var(--shadow-card); overflow: hidden; display: flex; flex-direction: column">'
        + viewer_head("assets/screens", "pairing-ios.png", "· 1170 × 2532 · 412 KB · PNG", acts)
        + '<div style="display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 16px">'
        + tabs_seg([("single", None, "Bild", ""), ("side", None, "Vorher / Nachher", ""), ("swipe", None, "Überblenden", "")], "side", "sm")
        + '<span style="flex: 1"></span><span style="font-size: 12px; color: var(--color-ink-dim)">Geändert in diesem Space · noch nicht gestaged</span></div>'
        + f'<div style="flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; gap: 56px; {checker}">{before}{after}</div>'
        + '</div></div>')
    main = (f'<div style="display: flex; flex-direction: column; height: 100%">{wb_header("files")}'
            f'<div style="flex: 1; min-height: 0; display: flex">{tree("pairing-ios.png")}{viewer}</div></div>')
    return desktop("Dateien · Bild", main, nav="space", space="hollr", crumbs=crumbs_wb("Dateien"), actions=TOP_ACTIONS)


def tendr_page(w, h, phone=True):
    """Light web app inside the preview (tendr pairing page)."""
    return (
        f'<div style="width: {w}px; height: {h}px; background: #ffffff; color: #15171c; font-family: var(--font-body); display: flex; flex-direction: column; overflow: hidden">'
        '<div style="display: flex; align-items: center; gap: 14px; height: 48px; padding: 0 16px; box-shadow: 0 1px 0 #ececf1; flex: none">'
        '<b style="font-size: 16px; letter-spacing: -0.3px">tendr</b><span style="flex: 1"></span>'
        '<span style="width: 26px; height: 26px; border-radius: 50%; background: #e9ecf8; font-size: 10px; font-weight: 700; color: #4f63f0; display: inline-flex; align-items: center; justify-content: center">MF</span></div>'
        '<div style="padding: 22px 18px; display: grid; gap: 12px">'
        '<b style="font-size: 22px; letter-spacing: -0.4px">Gerät koppeln</b>'
        '<span style="font-size: 13px; line-height: 19px; color: #5b616e">Gib den Kurzcode auf dem Tablet in der Küche ein. Er gilt fünf Minuten.</span>'
        '<div style="display: grid; justify-items: center; gap: 6px; padding: 22px 0; border-radius: 12px; background: #f5f6f9; box-shadow: inset 0 0 0 1px #e7e9ef">'
        '<span style="font: 700 28px/1 var(--font-mono); letter-spacing: 4px">482 913</span><span style="font-size: 12px; color: #8a8f9b">gültig noch 4:12</span></div>'
        '<span style="height: 40px; border-radius: 10px; background: #2f6bea; color: white; font-size: 14px; font-weight: 600; display: flex; align-items: center; justify-content: center">Neuen Code erzeugen</span>'
        '<span style="height: 40px; border-radius: 10px; box-shadow: inset 0 0 0 1px #dfe2e8; font-size: 14px; font-weight: 500; display: flex; align-items: center; justify-content: center">Abbrechen</span>'
        '</div></div>')


def console_panel():
    entries = [
        ("danger", "TypeError: Cannot read properties of undefined (reading 'expiresAt')", "PairCode.svelte:42 · 3×"),
        ("danger", "Failed to load resource: 404 (Not Found)", "GET /api/pair/refresh"),
        ("warning", "[vite] hmr update /src/routes/pair/+page.svelte", "vor 12 s"),
        ("idle", "Pairing-Code erzeugt: 482 913", "pair.ts:18"),
    ]
    rows = []
    for tone, msg, where in entries:
        var = {"danger": "--color-danger", "warning": "--color-warning", "idle": "--color-ink-dim"}[tone]
        icon = {"danger": "x", "warning": "alert", "idle": "chevron-right"}[tone]
        bg = f"background: {WASH(var, 8)}; " if tone != "idle" else ""
        rows.append(f'<div style="display: flex; gap: 10px; padding: 9px 10px; border-radius: var(--radius-md); {bg}">'
                    f'<span style="color: var({var}); margin-top: 2px">{ic(icon, 13, stroke=2.2)}</span>'
                    f'<span style="flex: 1; min-width: 0; display: grid; gap: 3px"><span style="font: 12px/17px var(--font-mono); color: {"var(--color-ink)" if tone != "idle" else "var(--color-ink-muted)"}">{msg}</span>'
                    f'<span style="font: 11px/1 var(--font-mono); color: var(--color-ink-dim)">{where}</span></span></div>')
    return (
        '<div style="width: 340px; flex: none; display: flex; flex-direction: column; gap: 12px; padding: 16px; box-sizing: border-box; border-radius: var(--radius-lg); background: var(--color-sidebar)">'
        '<div style="display: flex; align-items: center; gap: 8px">'
        + tabs_seg([("c", None, "Konsole", '<span style="color: var(--color-danger)">2</span>'), ("n", None, "Netzwerk", "")], "c", "sm")
        + f'<span style="flex: 1"></span>{pill("1 Warnung", "neutral")}{btn("", "ghost", "trash", True)}</div>'
        f'<div style="display: grid; gap: 4px">{"".join(rows)}</div>'
        '<div style="margin-top: auto; display: grid; gap: 10px; padding: 14px; border-radius: var(--radius-row); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
        f'<div style="display: flex; align-items: center; gap: 8px">{badge("omp", 22)}<span style="font-size: var(--text-note); font-weight: 600">Fehler an omp geben</span></div>'
        '<span style="font-size: 12px; line-height: 17px; color: var(--color-ink-muted)">Beide Fehler, die URL und ein Screenshot der Vorschau gehen als Nachricht an „TENDR-412 Pairing-Code“.</span>'
        f'<div style="display: flex; gap: 8px">{btn("Senden", "primary", "send", True)}{btn("Nur Screenshot", "ghost", "paperclip", True)}</div></div>'
        '</div>')


def frame_browser():
    url = (
        '<div style="display: flex; align-items: center; gap: 8px; height: 48px; padding: 0 24px">'
        f'{iconbtn("chevron-left")}{iconbtn("chevron-right")}{iconbtn("refresh")}'
        '<div style="flex: 1; display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 6px 0 12px; border-radius: var(--radius-md); background: var(--color-field); font-size: var(--text-note)">'
        f'<span style="color: var(--color-success)">{ic("lock", 13)}</span><span style="font-family: var(--font-mono); font-size: 12.5px"><span style="color: var(--color-ink-muted)">localhost:3000</span>/pair</span><span style="flex: 1"></span>'
        f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 8px; border-radius: var(--radius-pill); background: var(--color-wash); font-size: 11.5px; color: var(--color-ink-muted)">{dot("live", 6)}workr · Tunnel</span></div>'
        + tabs_seg([("d", "laptop", "", ""), ("t", "tablet", "", ""), ("p", "phone", "iPhone", "")], "p", "sm")
        + btn("", "ghost", "external", True) + '</div>')
    phone = (
        '<div style="position: relative; width: 300px; height: 620px; border-radius: 46px; background: #050507; box-shadow: var(--shadow-overlay), inset 0 0 0 2px rgb(255 255 255 / 12%); padding: 12px; box-sizing: border-box; flex: none">'
        '<div style="width: 276px; height: 596px; border-radius: 36px; overflow: hidden; background: #ffffff; display: flex; flex-direction: column">'
        '<div style="display: flex; align-items: center; justify-content: space-between; height: 40px; padding: 6px 26px 0; box-sizing: border-box; color: #111; font-size: 12px; font-weight: 600; flex: none">'
        '<span>9:41</span><span style="width: 80px; height: 22px; border-radius: 12px; background: #000"></span><span>●●●</span></div>'
        f'{tendr_page(276, 556)}</div></div>')
    stage = (
        '<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; border-radius: var(--radius-lg); '
        'background: radial-gradient(circle at 50% 40%, var(--color-surface-raised), var(--color-surface) 70%)">'
        f'{phone}<span style="font-size: 12px; color: var(--color-ink-dim)">iPhone 16 · 393 × 852 · 100 %</span></div>')
    main = (f'<div style="display: flex; flex-direction: column; height: 100%">{wb_header("browser", right=btn("Dev-Server läuft · :3000", "ghost", "play", True) + btn("Screenshot", "secondary", "paperclip", True))}'
            f'{url}<div style="flex: 1; min-height: 0; display: flex; gap: 16px; padding: 4px 24px 20px">{stage}{console_panel()}</div></div>')
    return desktop("Browser · Vorschau", main, nav="space", space="hollr", crumbs=crumbs_wb("Browser"), actions=TOP_ACTIONS)


# ---------------------------------------------------------------- write

# ---------------------------------------------------------------- extra: Chat + Inspector Browser, iPhone

def inspector_browser():
    url = (
        '<div style="display: flex; align-items: center; gap: 4px; padding: 0 12px">'
        f'{iconbtn("refresh")}'
        '<div style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px; border-radius: var(--radius-md); background: var(--color-field); font: 12px/1 var(--font-mono)">'
        f'{dot("live", 6)}<span><span style="color: var(--color-ink-muted)">localhost:3000</span>/pair</span></div>'
        + tabs_seg([("d", "laptop", "", ""), ("p", "phone", "", "")], "p", "sm") + '</div>')
    preview = (
        '<div style="margin: 0 12px; border-radius: var(--radius-lg); overflow: hidden; box-shadow: var(--shadow-card), 0 0 0 1px var(--color-border)">'
        f'{tendr_page(336, 468)}</div>')
    console = (
        '<div style="margin: 0 12px 12px; display: grid; gap: 10px; padding: 12px; border-radius: var(--radius-row); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
        f'<div style="display: flex; align-items: center; gap: 8px"><b style="font-size: var(--text-note); font-weight: 600">Konsole</b>{pill("2 Fehler", "danger")}'
        f'<span style="flex: 1"></span><span style="font-size: 12px; color: var(--color-brand); font-weight: 600">Alle</span></div>'
        f'<div style="display: flex; gap: 8px; padding: 8px 10px; border-radius: var(--radius-md); background: {WASH("--color-danger", 8)}">'
        f'<span style="color: var(--color-danger); margin-top: 2px">{ic("x", 12, stroke=2.2)}</span>'
        '<span style="font: 11.5px/16px var(--font-mono)">TypeError: Cannot read properties of undefined (reading \'expiresAt\') · PairCode.svelte:42</span></div>'
        f'<div style="display: flex; gap: 8px">{btn("An omp geben", "primary", "send", True)}{btn("Screenshot", "ghost", "paperclip", True)}</div></div>')
    return (insp_tabs("browser") + '<div style="flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 12px">'
            + url + preview + '<span style="flex: 1"></span>' + console + '</div>')


def frame_inspector_browser():
    tail = (
        '<div style="display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: var(--radius-row); background: var(--color-accent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-brand) 35%, transparent)">'
        f'<span style="color: var(--color-brand)">{ic("globe", 16)}</span><span style="flex: 1; display: grid; gap: 1px"><b style="font-size: var(--text-note); font-weight: 600">localhost:3000/pair</b>'
        '<span style="font-size: 12px; color: var(--color-ink-muted)">Dev-Server auf workr · über den Tunnel erreichbar</span></span>'
        '<span style="font-size: 12px; color: var(--color-brand); font-weight: 600">Im Inspector</span></div>')
    para = ('<p style="margin: 0; font-size: var(--text-body); line-height: 22px">Der Dev-Server läuft auf Port 3000. Der Kurzcode steht jetzt in Mono mit Abstand zwischen den Zeichen '
            'und wird nach fünf Minuten neu erzeugt. In der Konsole sind noch zwei Fehler vom Refresh-Endpunkt – soll ich die als Nächstes angehen?</p>')
    chat = chat_column("Starte den Dev-Server und zeig mir die Koppel-Seite.", "6 Schritte · Dev-Server :3000 · 2 Dateien", para, tail)
    return desktop("Chat + Inspector Browser", chat, nav="space", space="tendr", session="TENDR-412 Pairing-Code",
                   crumbs=crumbs_session("TENDR-412 Pairing-Code", "tendr", "--color-hue-cyan"), actions=cg.top_actions("globe"),
                   inspector=inspector_browser())


def frame_iphone_changes():
    seg = ('<div style="display: flex; height: 32px; padding: 3px; box-sizing: border-box; border-radius: var(--radius-pill); background: var(--color-field)">'
           + "".join(f'<span style="flex: 1 1 auto; display: flex; align-items: center; justify-content: center; gap: 4px; padding: 0 8px; border-radius: var(--radius-pill); font-size: 12px; font-weight: 550; white-space: nowrap; '
                     f'{"background: var(--color-elevated); box-shadow: var(--shadow-card); color: var(--color-ink)" if i == 0 else "color: var(--color-ink-muted)"}">{t}</span>'
                     for i, t in enumerate(["Änderungen <b style=\"color: var(--color-brand); font-size: 11px\">7</b>", "Verlauf", "Branches", "Dateien"]))
           + '</div>')
    branch = (
        '<div style="display: flex; align-items: center; gap: 8px; padding: 0 4px">'
        f'<span style="color: var(--color-hue-purple)">{ic("branch", 15)}</span><span style="font: 600 13px/1 var(--font-mono)">feat/git-graph</span>'
        f'<span style="font: 600 11px/1 var(--font-mono); color: var(--color-success)">↑3</span><span style="flex: 1"></span>{pr_chip("214", "run")}</div>')

    def group(rows):
        return f'<div style="background: var(--color-surface-raised); border-radius: var(--radius-lg); padding: 4px; display: grid; gap: 1px">{rows}</div>'
    staged = group("".join(file_row(*f, compact=True) for f in STAGED))
    unstaged = group("".join(file_row(s, n, "", a, r, compact=True) for s, n, _d, a, r in UNSTAGED[:3])
                     + '<div style="display: flex; align-items: center; height: 34px; padding: 0 10px; font-size: var(--text-note); color: var(--color-brand); font-weight: 550">2 weitere anzeigen</div>')
    swipe = (f'<div style="display: flex; align-items: center; justify-content: center; gap: 6px; font-size: 11.5px; color: var(--color-ink-dim)">'
             f'{ic("chevron-left", 12)}Nach links wischen: stagen · verwerfen</div>')
    body = (f'<div style="display: flex; flex-direction: column; gap: 14px">{seg}{branch}{commit_box()}'
            f'<div>{caption("Gestaged · 2", "Alle entfernen")}{staged}</div>'
            f'<div>{caption("Nicht gestaged · 5", "Alle stagen")}{unstaged}</div>{swipe}</div>')
    left = f'<span style="display: inline-flex; align-items: center; gap: 2px; color: var(--color-brand); font-size: 16px">{ic("chevron-left", 22)}hollr</span>'
    return iphone("Git & Dateien", body, tab="spaces", large_title=False, nav_left=left, top_right=f'<span style="color: var(--color-brand)">{ic("more", 22)}</span>')


# ---------------------------------------------------------------- round 2: Konflikt, PR erstellen, Pull/Push, Suche

def overlay(frame_html, inner, scrim=True):
    i = frame_html.rfind("</main>")
    s = ('<div aria-label="Scrim" style="position: absolute; left: 0; top: 0; width: 1280px; height: 820px; background: var(--color-scrim)"></div>' if scrim else "")
    return frame_html[:i] + s + inner + frame_html[i:]


def toggle(on=True):
    bg = "var(--color-brand)" if on else "var(--color-border-strong)"
    pos = "right: 2px" if on else "left: 2px"
    return (f'<span style="position: relative; display: inline-block; width: 34px; height: 20px; border-radius: 10px; background: {bg}; flex: none">'
            f'<span style="position: absolute; {pos}; top: 2px; width: 16px; height: 16px; border-radius: 50%; background: white; box-shadow: 0 1px 2px rgb(0 0 0 / 25%)"></span></span>')


def cline(n, src, var=None, lh=20):
    bg = f"background: {WASH(var, 10)}; " if var else ""
    return (f'<div style="display: flex; {bg}height: {lh}px; line-height: {lh}px">'
            f'<span style="width: 40px; flex: none; text-align: right; padding-right: 12px; box-sizing: border-box; color: var(--color-ink-dim)">{n}</span>'
            f'<span style="white-space: pre; overflow: hidden">{hl(src)}</span></div>')


def conflict_glyph():
    return (f'<span style="display: inline-flex; align-items: center; justify-content: center; flex: none; width: 20px; height: 20px; border-radius: 6px; '
            f'background: {WASH("--color-danger", 16)}; color: var(--color-danger); font: 700 11px/1 var(--font-mono)">!</span>')


def frame_conflict():
    banner = (
        f'<div style="display: flex; align-items: center; gap: 12px; margin: 0 24px 12px 16px; padding: 12px 14px; border-radius: var(--radius-row); background: {WASH("--color-warning", 10)}; '
        f'box-shadow: inset 0 0 0 1px {WASH("--color-warning", 28)}">'
        f'<span style="color: var(--color-warning)">{ic("alert", 18)}</span>'
        '<span style="flex: 1; display: grid; gap: 1px"><b style="font-size: var(--text-note); font-weight: 600">Merge von <code style="font: 600 12.5px var(--font-mono)">main</code> in <code style="font: 600 12.5px var(--font-mono)">feat/git-graph</code> · 3 Konflikte in 2 Dateien</b>'
        '<span style="font-size: 12px; color: var(--color-ink-muted)">5 Dateien wurden sauber zusammengeführt. Löse die Konflikte oder lass omp einen Vorschlag machen.</span></span>'
        f'{btn("Merge abbrechen", "ghost", "x", True)}'
        f'<span role="button" style="display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 14px; border-radius: var(--radius-md); background: var(--color-brand); color: var(--color-on-brand); font-size: var(--text-note); font-weight: 600; flex: none">'
        f'{ic("sparkles", 15)}omp lösen lassen</span></div>')

    def crow(name, d, n, sel=False):
        return (f'<div style="display: flex; align-items: center; gap: 10px; min-height: 46px; padding: 0 10px; border-radius: var(--radius-row){"; background: var(--color-accent)" if sel else ""}">'
                f'{conflict_glyph()}<span style="flex: 1; min-width: 0; display: grid; gap: 1px"><span style="font-size: var(--text-note); font-weight: 550">{name}</span>'
                f'<span style="font-size: 11.5px; color: var(--color-ink-dim)">{d}</span></span>{pill(n, "danger")}</div>')
    clean = "".join(
        f'<div style="display: flex; align-items: center; gap: 10px; height: 34px; padding: 0 10px">{glyph(s)}<span style="flex: 1; font-size: var(--text-note); color: var(--color-ink-muted)">{n}</span>'
        f'<span style="color: var(--color-success)">{ic("check", 14, stroke=2.2)}</span></div>'
        for s, n in [("M", "HistoryTab.svelte"), ("M", "Sidebar.svelte"), ("A", "spacesByServer.ts"), ("M", "en.json"), ("M", "CHANGELOG.md")])
    finish = (
        '<div style="display: grid; gap: 10px; padding: 12px; border-radius: var(--radius-lg); background: var(--color-elevated); box-shadow: var(--shadow-float)">'
        '<span style="font-size: var(--text-note); font-weight: 600">Merge branch \'main\' into feat/git-graph</span>'
        '<div style="display: flex; align-items: center; gap: 8px"><span style="flex: 1; font-size: 12px; color: var(--color-ink-dim)">3 Konflikte offen</span>'
        f'<span style="display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 12px; border-radius: var(--radius-md); background: var(--color-field); color: var(--color-ink-dim); font-size: var(--text-note); font-weight: 600">{ic("check", 15)}Merge abschließen</span></div></div>')
    left = (
        '<div style="width: 320px; flex: none; display: flex; flex-direction: column; gap: 4px; padding: 0 12px 16px 16px; box-sizing: border-box">'
        + group_head("Konflikte", 2, "")
        + crow("git.ts", "desktop/src/lib · Zeile 101, 281", "2", True)
        + crow("de.json", "desktop/src/lib/i18n · Zeile 41", "1")
        + group_head("Sauber zusammengeführt", 5, "")
        + f'<div style="display: grid">{clean}</div><span style="flex: 1"></span>{finish}</div>')

    ours = [(101, "export const statusColor = (s: string) =>"),
            (102, "  ({ A: \"var(--green)\", \"?\": \"var(--green)\", D: \"var(--red)\" })[s];")]
    theirs = [(101, "export const statusColor = (s: GitStatus) =>"),
              (102, "  STATUS_COLORS[s] ?? \"var(--purple)\";")]

    def side(label, branch, var, lines, action):
        return (f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; border-radius: var(--radius-row); overflow: hidden; box-shadow: inset 0 0 0 1px {WASH(var, 35)}">'
                f'<div style="display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 8px 0 12px; background: {WASH(var, 14)}">'
                f'<b style="font-size: var(--text-note); font-weight: 600; color: var({var})">{label}</b><span style="font: 11.5px/1 var(--font-mono); color: var(--color-ink-muted)">{branch}</span>'
                f'<span style="flex: 1"></span>{btn(action, "secondary", "check", True)}</div>'
                f'<div style="padding: 6px 0; font: 12px/20px var(--font-mono)">{"".join(cline(n, s, var) for n, s in lines)}</div></div>')
    suggestion = (
        f'<div style="display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; padding: 14px; border-radius: var(--radius-row); background: var(--color-elevated); box-shadow: var(--shadow-card), inset 0 0 0 1px {WASH("--color-agent-omp", 35)}">'
        f'<div style="display: flex; align-items: center; gap: 8px">{badge("omp", 22)}<b style="font-size: var(--text-note); font-weight: 600">Vorschlag von omp</b>'
        '<span style="font-size: 12px; color: var(--color-ink-dim)">· beide Seiten zusammengeführt</span><span style="flex: 1"></span>'
        f'{btn("Bearbeiten", "ghost", "edit", True)}{btn("Übernehmen", "primary", "check", True)}</div>'
        '<div style="padding: 6px 0; border-radius: var(--radius-md); background: var(--color-surface); font: 12px/20px var(--font-mono)">'
        + cline(101, "export const statusColor = (s: GitStatus) =>", "--color-success")
        + cline(102, "  STATUS_COLORS[s] ?? (s === \"?\" ? \"var(--green)\" : \"var(--purple)\");", "--color-success")
        + '</div><span style="font-size: 12.5px; line-height: 18px; color: var(--color-ink-muted)">main hat die Farben in <code style="font: 12px var(--font-mono)">STATUS_COLORS</code> verschoben; '
          'ich behalte das und ergänze deinen Fall für unversionierte Dateien („?“ → grün).</span></div>')
    card_html = (
        '<div style="background: var(--color-surface-raised); border-radius: var(--radius-lg); box-shadow: var(--shadow-card); padding: 0 14px 14px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px">'
        f'<div style="display: flex; align-items: center; gap: 10px; height: 46px">{conflict_glyph()}'
        '<span style="font-size: var(--text-note)"><span style="color: var(--color-ink-muted)">desktop/src/lib/</span><b style="font-weight: 600">git.ts</b></span>'
        '<span style="font-size: 12px; color: var(--color-ink-dim)">Konflikt 1 von 2 · Zeile 101–102</span><span style="flex: 1"></span>'
        f'{iconbtn("arrow-up")}{iconbtn("arrow-down")}</div>'
        f'<div style="display: flex; gap: 10px">{side("Unsere", "feat/git-graph", "--color-hue-purple", ours, "Unsere")}'
        f'{side("Ihre", "main", "--color-hue-yellow", theirs, "Ihre")}</div>'
        f'<div style="display: flex; justify-content: center; gap: 8px">{btn("Beide übernehmen", "ghost", "layers", True)}{btn("Im Editor lösen", "ghost", "edit", True)}</div>'
        + suggestion + '</div>')
    def other(label, sym, where):
        return ('<div style="display: flex; align-items: center; gap: 10px; height: 46px; padding: 0 14px; border-radius: var(--radius-row); background: var(--color-surface-raised)">'
                f'{conflict_glyph()}<span style="flex: 1; font-size: var(--text-note)">{label} · <span style="font-family: var(--font-mono); font-size: 12px; color: var(--color-ink-muted)">{sym}</span> · {where}</span>'
                f'{pill("ungelöst", "danger")}<span style="color: var(--color-ink-dim)">{ic("chevron-down", 14)}</span></div>')
    second = other("git.ts · Konflikt 2 von 2", "laneColor", "Zeile 281") + other("de.json", "history.graph", "Zeile 41")
    right = f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px; padding: 0 24px 0 8px">{card_html}{second}</div>'
    head_right = pill("Merge läuft", "waiting", True) + branch_switch()
    main = (f'<div style="display: flex; flex-direction: column; height: 100%">{wb_header("changes", head_right)}{banner}'
            f'<div style="flex: 1; min-height: 0; display: flex">{left}{right}</div></div>')
    return desktop("Git · Merge-Konflikt", main, nav="space", space="hollr", crumbs=crumbs_wb("Merge-Konflikt"), actions=TOP_ACTIONS)


def field_label(text, right=""):
    return (f'<div style="display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 600; color: var(--color-ink-muted)">'
            f'<span style="flex: 1">{text}</span>{right}</div>')


def omp_tag(text="von omp"):
    return (f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 20px; padding: 0 7px; border-radius: var(--radius-pill); background: {WASH("--color-agent-omp", 14)}; '
            f'color: var(--color-agent-omp); font-size: 11px; font-weight: 600">{ic("sparkles", 12)}{text}</span>')


def frame_pr_create():
    body_lines = [
        ("h", "## Was"),
        ("p", "Der Verlauf zeigt Remote-Tracking-Branches als gestrichelte Chips. Die Spurfarben rotieren ab der vierten Spur, GraphCell zeichnet S-Kurven."),
        ("h", "## Warum"),
        ("p", "Man sah bisher nicht, welche Commits schon auf origin liegen."),
        ("h", "## Getestet"),
        ("p", "- test-unit lokal grün (318)  - Screenshot hell/dunkel angehängt"),
    ]
    body = "".join(
        f'<span style="font: {"600 12.5px/19px var(--font-mono); color: var(--color-ink)" if k == "h" else "13px/19px var(--font-body); color: var(--color-ink-muted)"}">{esc(t)}</span>'
        for k, t in body_lines)

    def reviewer(av, name):
        return (f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px 0 4px; border-radius: var(--radius-pill); background: var(--color-field); '
                f'font-size: 12.5px; font-weight: 500">{av}{name}<span style="color: var(--color-ink-dim)">{ic("x", 12)}</span></span>')
    lena = ('<span style="display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 50%; '
            'background: linear-gradient(135deg, var(--color-hue-pink), var(--color-hue-orange)); color: white; font-size: 9px; font-weight: 700">LK</span>')
    checks = "".join(
        f'<span style="display: inline-flex; align-items: center; gap: 6px; font: 12px/1 var(--font-mono); color: var(--color-ink-muted)">{dot(t, 6)}{n}</span>'
        for n, t in [("build-macos", "idle"), ("lint", "danger"), ("test-unit", "idle"), ("e2e-ios", "idle"), ("review · CC", "idle")])
    rewrite = '<span style="color: var(--color-ink-dim); font-weight: 500">Neu schreiben</span>'
    dialog = (
        '<div role="dialog" aria-label="Pull Request erstellen" style="position: absolute; left: 330px; top: 40px; width: 620px; box-sizing: border-box; padding: 22px 24px 18px; '
        'border-radius: var(--radius-dialog); background: var(--color-elevated); box-shadow: var(--shadow-overlay); display: flex; flex-direction: column; gap: 16px">'
        '<div style="display: flex; align-items: center; gap: 10px"><h2 style="margin: 0; flex: 1; font-size: var(--text-title); font-weight: 650">Pull Request erstellen</h2>'
        f'{iconbtn("x")}</div>'
        '<div style="display: flex; align-items: center; gap: 8px">'
        f'{chip_mono("feat/git-graph", "--color-hue-purple")}<span style="color: var(--color-ink-dim)">{ic("arrow-right", 14)}</span>'
        f'<span style="display: inline-flex; align-items: center; gap: 4px">{chip_mono("main", "--color-hue-yellow")}<span style="color: var(--color-ink-dim)">{ic("chevron-down", 12)}</span></span>'
        f'<span style="font-size: 12px; color: var(--color-ink-dim)">3 Commits · 7 Dateien</span>{stat(140, 78)}</div>'
        f'<div style="display: grid; gap: 6px">{field_label("Titel", omp_tag())}'
        '<div style="display: flex; align-items: center; height: 38px; padding: 0 12px; border-radius: var(--radius-md); background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-brand), 0 0 0 3px color-mix(in srgb, var(--color-brand) 22%, transparent); font-size: var(--text-body); font-weight: 550">'
        'Verlauf: Graph mit Remote-Branches</div></div>'
        f'<div style="display: grid; gap: 6px">{field_label("Beschreibung", omp_tag("aus 3 Commits und dem Chat") + rewrite)}'
        f'<div style="display: grid; gap: 3px; padding: 12px; border-radius: var(--radius-md); background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border)">{body}</div></div>'
        '<div style="display: flex; gap: 18px">'
        f'<div style="flex: 1; display: grid; gap: 6px">{field_label("Reviewer")}<div style="display: flex; gap: 6px">'
        f'{reviewer(badge("claude", 20), "Claude Code")}{reviewer(lena, "lena")}'
        f'<span style="display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 50%; color: var(--color-ink-dim); box-shadow: inset 0 0 0 1px var(--color-border-strong)">{ic("plus", 13)}</span></div></div>'
        f'<div style="width: 170px; display: grid; gap: 6px">{field_label("Labels")}<div style="display: flex; gap: 6px">{pill("git", "brand")}{pill("ui", "neutral")}</div></div></div>'
        '<div style="display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: var(--radius-row); background: var(--color-surface-raised)">'
        f'{toggle(True)}<span style="flex: 1; display: grid; gap: 1px"><b style="font-size: var(--text-note); font-weight: 600">Als Entwurf erstellen</b>'
        '<span style="font-size: 12px; color: var(--color-ink-dim)">Reviewer werden erst benachrichtigt, wenn du ihn bereit meldest.</span></span></div>'
        '<div style="display: grid; gap: 10px; padding: 12px; border-radius: var(--radius-row); background: var(--color-surface-raised)">'
        '<div style="display: flex; align-items: center; gap: 8px"><b style="font-size: var(--text-note); font-weight: 600; flex: 1">Danach laufen 5 Checks</b><span style="font-size: 12px; color: var(--color-ink-dim)">GitHub Actions</span></div>'
        f'<div style="display: flex; gap: 14px">{checks}</div>'
        f'<div style="display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: var(--radius-md); background: {WASH("--color-danger", 9)}; font-size: 12.5px">'
        f'<span style="color: var(--color-danger)">{ic("alert", 14)}</span><span style="flex: 1">lint schlägt lokal fehl · 2 Fehler in GraphCell.svelte</span>'
        '<span style="color: var(--color-brand); font-weight: 600">Erst von omp fixen lassen</span></div></div>'
        f'<div style="display: flex; align-items: center; gap: 8px">{btn("Auf GitHub weiter", "ghost", "external", True)}<span style="flex: 1"></span>'
        f'{btn("Abbrechen", "ghost")}{btn("Entwurf erstellen", "primary", "git")}</div></div>')
    return overlay(frame_branches(title="Git · PR erstellen"), dialog)


def frame_sync():
    push_btn = (
        '<span role="button" style="position: relative; display: inline-flex; align-items: center; gap: 7px; height: 28px; padding: 0 10px; border-radius: var(--radius-md); overflow: hidden; '
        'background: var(--color-accent); color: var(--color-ink); font-size: var(--text-note); font-weight: 600; flex: none; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-brand) 40%, transparent)">'
        f'<span style="color: var(--color-brand)">{ic("arrow-up", 14, stroke=2.2)}</span>Pushen … 62 %'
        '<span style="position: absolute; left: 0; bottom: 0; width: 62%; height: 2px; background: var(--color-brand)"></span></span>')
    right = branch_switch() + btn("Pull", "ghost", "arrow-down", True) + push_btn
    steps = [("ok", "Objekte zählen", "412 Objekte"), ("ok", "Komprimieren", "8 Threads"), ("run", "Schreiben", "0,8 von 1,2 MB · 2,1 MB/s"),
             ("wait", "Remote aktualisieren", "origin/feat/git-graph"), ("wait", "Checks starten", "PR #214")]
    rows = []
    for st, name, meta in steps:
        if st == "ok":
            mark = (f'<span style="display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; border-radius: 50%; background: {WASH("--color-success", 16)}; '
                    f'color: var(--color-success); flex: none">{ic("check", 11, stroke=2.4)}</span>')
        elif st == "run":
            mark = f'<span style="width: 18px; height: 18px; border-radius: 50%; box-sizing: border-box; border: 2px solid {WASH("--color-brand", 25)}; border-top-color: var(--color-brand); flex: none"></span>'
        else:
            mark = '<span style="width: 18px; height: 18px; border-radius: 50%; box-sizing: border-box; border: 1.5px dashed var(--color-border-strong); flex: none"></span>'
        col = "var(--color-ink)" if st != "wait" else "var(--color-ink-dim)"
        rows.append(f'<div style="display: flex; align-items: center; gap: 10px; height: 30px">{mark}<span style="flex: 1; font-size: var(--text-note); color: {col}; font-weight: {600 if st == "run" else 500}">{name}</span>'
                    f'<span style="font-size: 11.5px; color: var(--color-ink-dim)">{meta}</span></div>')
    pop = (
        '<div aria-label="Push-Fortschritt" style="position: absolute; left: 900px; top: 100px; width: 364px; box-sizing: border-box; padding: 16px; border-radius: var(--radius-lg); '
        'background: var(--color-elevated); box-shadow: var(--shadow-menu); display: grid; gap: 12px">'
        f'<div style="display: flex; align-items: center; gap: 8px"><span style="color: var(--color-brand)">{ic("arrow-up", 16, stroke=2.2)}</span>'
        '<b style="font-size: var(--text-note); font-weight: 600; flex: 1">Push nach origin</b><span style="font: 600 12px/1 var(--font-mono); color: var(--color-ink-muted)">3 Commits</span></div>'
        '<div style="display: grid; gap: 6px"><div style="display: flex; font-size: 12px; color: var(--color-ink-muted)"><span style="flex: 1; font-family: var(--font-mono)">feat/git-graph → origin</span><b style="color: var(--color-ink)">62 %</b></div>'
        '<div style="height: 4px; border-radius: 2px; background: var(--color-wash); overflow: hidden"><div style="width: 226px; height: 4px; border-radius: 2px; background: var(--color-brand)"></div></div></div>'
        f'<div style="display: grid">{"".join(rows)}</div>'
        f'<div style="display: flex; align-items: center; gap: 8px"><span style="flex: 1; font-size: 12px; color: var(--color-ink-dim)">noch etwa 1 s · über workr</span>{btn("Abbrechen", "ghost", None, True)}</div></div>')
    toast = (
        '<div role="status" style="position: absolute; left: 534px; bottom: 24px; width: 460px; box-sizing: border-box; display: flex; align-items: center; gap: 12px; padding: 12px 12px 12px 14px; '
        'border-radius: var(--radius-row); background: var(--color-elevated); box-shadow: var(--shadow-menu)">'
        f'<span style="display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 50%; background: {WASH("--color-success", 16)}; color: var(--color-success); flex: none">{ic("arrow-down", 15, stroke=2.2)}</span>'
        '<span style="flex: 1; display: grid; gap: 1px"><b style="font-size: var(--text-note); font-weight: 600">Pull fertig · 2 neue Commits von main</b>'
        '<span style="font-size: 12px; color: var(--color-ink-dim)">Rebase ohne Konflikte · vor 3 s</span></span>'
        f'{btn("Ansehen", "secondary", None, True)}{iconbtn("x")}</div>')
    return overlay(frame_log("Git · Pull/Push läuft", right), pop + toast, scrim=False)


def mark_q(text, q, mode="file"):
    out, low, i = [], text.lower(), 0
    while True:
        j = low.find(q, i)
        if j < 0:
            out.append(esc(text[i:]))
            break
        out.append(esc(text[i:j]))
        hit = esc(text[j:j + len(q)])
        out.append(f'<span style="color: var(--color-brand); font-weight: 700">{hit}</span>' if mode == "file" else
                   f'<span style="background: color-mix(in srgb, var(--color-brand) 28%, transparent); color: var(--color-ink); border-radius: 3px">{hit}</span>')
        i = j + len(q)
    return "".join(out)


def kbd(k):
    return f'<span style="display: inline-flex; align-items: center; height: 18px; padding: 0 5px; border-radius: 5px; box-shadow: inset 0 0 0 1px var(--color-border-strong); font-size: 11px">{k}</span>'


def frame_search():
    q = "graph"
    files = [("ts", "GraphCell.svelte", "desktop/src/lib/components/git", "A"), ("ts", "HistoryGraph.svelte", "desktop/src/lib/components/git", None),
             ("ts", "graphLayout.ts", "desktop/src/lib", "M"), ("md", "git-graph.md", "docs", None)]
    frows = "".join(
        f'<div style="display: flex; align-items: center; gap: 10px; height: 40px; padding: 0 12px; border-radius: var(--radius-row){"; background: var(--color-accent)" if i == 0 else ""}">'
        f'<span style="display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; border-radius: 4px; background: {WASH(TYPE_BADGE[k][1], 18)}; color: var({TYPE_BADGE[k][1]}); font: 700 8.5px/1 var(--font-mono); flex: none">{TYPE_BADGE[k][0]}</span>'
        f'<span style="font-size: var(--text-note); font-weight: 550">{mark_q(n, q)}</span><span style="flex: 1; min-width: 0; font-size: 12px; color: var(--color-ink-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{d}</span>'
        f'{glyph(st, 18) if st else ""}<span style="width: 20px; text-align: right; font-size: 12px; color: var(--color-ink-dim)">{"⏎" if i == 0 else ""}</span></div>'
        for i, (k, n, d, st) in enumerate(files))
    hits = [("git.ts", 283, "/** One row of the history graph: lanes before / after. */"), ("git.ts", 284, "export type GraphRow = {"),
            ("HistoryTab.svelte", 12, "import GraphCell from \"./GraphCell.svelte\";"), ("HistoryTab.svelte", 88, "<GraphCell row={graph[i]} lanes={maxLanes} />"),
            ("de.json", 41, "\"history.remoteGraph\": \"Remote-Branches im Graph\",")]
    hrows, last = [], None
    for f, n, s in hits:
        if f != last:
            hrows.append(f'<div style="display: flex; align-items: center; gap: 8px; height: 26px; padding: 0 12px; margin-top: 2px; font-size: 12px; font-weight: 600; color: var(--color-ink-muted)">'
                         f'{ic("file", 13)}{f}<span style="font-weight: 500; color: var(--color-ink-dim)">{"1 Treffer" if f == "de.json" else "2 Treffer"}</span></div>')
            last = f
        hrows.append(f'<div style="display: flex; align-items: center; gap: 10px; height: 26px; padding: 0 12px 0 32px; font: 12px/26px var(--font-mono)">'
                     f'<span style="width: 30px; flex: none; text-align: right; color: var(--color-ink-dim)">{n}</span>'
                     f'<span style="flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--color-ink-muted)">{mark_q(s, q, "content")}</span></div>')
    palette = (
        '<div role="dialog" aria-label="Dateien suchen" style="position: absolute; left: 404px; top: 72px; width: 720px; box-sizing: border-box; border-radius: var(--radius-dialog); '
        'background: var(--color-elevated); box-shadow: var(--shadow-overlay); display: flex; flex-direction: column; overflow: hidden">'
        '<div style="display: flex; align-items: center; gap: 10px; height: 56px; padding: 0 16px">'
        f'<span style="color: var(--color-ink-muted)">{ic("search", 18)}</span>'
        '<span style="font-size: var(--text-subheading); font-weight: 500">graph<span style="display: inline-block; width: 2px; height: 18px; margin-left: 1px; vertical-align: -3px; background: var(--color-brand)"></span></span>'
        '<span style="flex: 1"></span>'
        + tabs_seg([("all", None, "Alles", ""), ("f", None, "Dateien", "4"), ("c", None, "Inhalt", "23"), ("s", None, "Symbole", "")], "all", "sm")
        + '</div>'
        '<div style="display: flex; gap: 6px; padding: 0 16px 10px">'
        f'{pill("hollr · feat/git-graph", "neutral")}{pill("Nur geänderte", "neutral")}{pill("+ Filter", "neutral")}</div>'
        '<div style="display: grid; gap: 2px; padding: 6px 8px 10px; box-shadow: inset 0 1px 0 var(--color-border)">'
        f'<div style="padding: 6px 12px 4px">{caption("Dateien · 4", "unscharf, zuletzt geöffnete zuerst")}</div>{frows}'
        f'<div style="padding: 12px 12px 2px">{caption("Im Inhalt · 23 Treffer in 6 Dateien", "ripgrep auf workr · 38 ms")}</div>{"".join(hrows)}'
        '<div style="display: flex; align-items: center; gap: 10px; height: 40px; margin-top: 6px; padding: 0 12px; border-radius: var(--radius-row); background: var(--color-surface-raised)">'
        f'{badge("omp", 22)}<span style="flex: 1; font-size: var(--text-note)">omp fragen: <span style="color: var(--color-ink-muted)">„Wo wird der Graph berechnet?“</span></span>'
        '<span style="font-size: 11px; color: var(--color-ink-dim)">⌘⏎</span></div></div>'
        '<div style="display: flex; align-items: center; gap: 14px; height: 38px; padding: 0 16px; background: var(--color-surface-raised); font-size: 11.5px; color: var(--color-ink-dim)">'
        f'<span style="display: inline-flex; gap: 5px; align-items: center">{kbd("↑")}{kbd("↓")} wählen</span><span style="display: inline-flex; gap: 5px; align-items: center">{kbd("⏎")} öffnen</span>'
        f'<span style="display: inline-flex; gap: 5px; align-items: center">{kbd("⌘⏎")} omp fragen</span>'
        f'<span style="flex: 1"></span>{kbd("esc")}</div></div>')
    return overlay(frame_code("Dateien · Suche"), palette)

def write_keep(name, txt, renames=None):
    """Write a page, carrying each frame root's data-node-id over from the file on disk (matched by artboard title)."""
    renames = renames or {}
    try:
        old = open(ROOT + name).read()
    except FileNotFoundError:
        old = ""
    ids = dict(re.findall(r'<main data-artboard="([^"]*)"[^>]*?data-node-id="([^"]*)"', old))

    def sub(m):
        title = m.group(1)
        nid = ids.get(title) or ids.get(renames.get(title, ""))
        return m.group(0) + (f' data-node-id="{nid}"' if nid else "")
    txt = re.sub(r'<main data-artboard="([^"]*)"', sub, txt)
    open(ROOT + name, "w").write(txt)
    print(name, len(txt.encode()), "kept", len(re.findall(r'<main data-artboard="[^"]*" data-node-id', txt)))



if __name__ == "__main__":
    p1 = page([frame_changes(), frame_inspector(), frame_log(), frame_commit(), frame_branches()], "Git & Dateien · Git")
    p2 = page([frame_code(), frame_image(), frame_browser(), frame_inspector_browser(), frame_iphone_changes(), frame_changes("hollr-next-light", "Git · Hell")],
              "Git & Dateien · Dateien & Browser")
    p3 = page([frame_conflict(), frame_pr_create(), frame_sync(), frame_search()], "Git & Dateien · Konflikt, PR, Sync, Suche")
    write_keep("next-git.html", p1)
    write_keep("next-git-2.html", p2, {"iPhone · Git & Dateien": "iPhone · Werkbank"})
    write_keep("next-git-3.html", p3)
