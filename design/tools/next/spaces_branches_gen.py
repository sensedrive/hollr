"""Hollr Next – branches in the Spaces sidebar (pages/next-spaces-branches.html).

Martin: „Sieht gut aus, ich möchte aber noch die Branch-Namen dahinter … dezent“ – the expanded space (tendr) lists its
sessions and worktrees; each should say which branch it is on.

Answer: the branch sits right of the name in the dim mono caption style (10.5px), and gives way first – a long
worktree name keeps its width, the branch ellipsizes down to a short stub („feature/…“), the tooltip has it whole.
Noise rules: a repo row shows its branch only while you are in it or when it is not the default branch (so 15 × „main“
never line up); a session shows a branch only when its folder sits on another branch than its space (a session cd'd into
a worktree), since every session of one checkout shares that checkout's branch; a worktree hides it when its name already
says it (the branch itself, without its type prefix, or with „/“ as „-“).
"""
import sys

sys.path.insert(0, "/Users/martin/projects/hollr/design/tools/next")
from next_kit import *  # noqa
import next_kit as K
import chat_gen as C
import sandcastle_tab_gen as S
import sandcastle_tab2_gen as T

MONO = S.MONO
WIDTH = 320

# (label, hue, branch, extra)  – top-level spaces of workr
REPOS = [
    ("dependency-updater", "--color-hue-purple", "main", ""),
    ("haccp", "--color-hue-orange", "main", ""),
    ("hollr", "--color-hue-orange", "feature/inbox-batch", ""),
    ("lndwhalle", "--color-hue-green", "main", ""),
]
TENDR_SESSIONS = [
    ("Patricks Feedback to grill", None, None),
    ("Patricks Mail 19.11.2026 9:35", None, None),
    ("Sushi Tickets", None, None),
    ("PR 3809", "feature/TENDR-1106-oeffnungszeiten", "working"),
    ("Refinement", None, "working"),
    ("Kontoverbund", None, "working"),
    ("Workr Läufe", None, "working"),
]
TENDR_TREES = [
    ("PLAYR-2-playr-angleichung", "feature/PLAYR-2-playr-angleichung", None),
    ("TENDR-978-bestellschluss-umstellen", "feature/TENDR-978-bestellschluss-umstellen", None),
    ("TENDR-1091-kontoverbund-rollen", "sandcastle/TENDR-1091", None),
    ("TENDR-1150-kundenakte-recto", "feature/TENDR-1150-kundenakte-recto", "working"),
    ("queue-2026-11-30-1318", "feature/queue-2026-11-30-1318", None),
    ("hotfix", "hotfix", None),
]
AFTER = [
    ("gourmetta-bestellung", "--color-hue-purple", "main", ""),
    ("magicfink", "--color-hue-green", "develop", ""),
    ("bpg", "--color-hue-green", "main", ""),
    ("workr-watchr", "--color-hue-orange", "fix/watch-reconnect", ""),
]

NAME = "min-width: 0; flex: 0 1 auto; white-space: nowrap; overflow: hidden; text-overflow: ellipsis"
# the branch takes only what the name leaves (flex-basis 0), but keeps a stub of up to 9ch („feature/…“)
BR = (f"{MONO}; font-size: 10.5px; color: var(--color-ink-dim); flex: 1 1 0; "
      "white-space: nowrap; overflow: hidden; text-overflow: ellipsis")


def br(b):
    return f'<span title="{b}" style="{BR}; min-width: {min(len(b), 9)}ch">{b}</span>' if b else ""


def dots(tones):
    return f'<span style="margin-left: auto; display: inline-flex; gap: 4px; flex: none">{"".join(S.dot(t, 6) for t in tones)}</span>'


def repo_row(label, hue, branch, here=False, stats="", tones=()):
    show = branch if (here or branch not in ("main", "master", "develop")) else None
    return (f'<div style="display: flex; align-items: center; gap: 9px; height: 30px; padding: 0 10px; border-radius: var(--radius-md)">'
            f'<span style="width: 3px; height: 14px; border-radius: 2px; background: var({hue}); flex: none"></span>'
            f'<span style="{NAME}; font-size: 13px; font-weight: 550; color: var(--color-ink)">{label}</span>'
            f'{stats}{br(show)}{dots(tones)}</div>')


def sess_row(title, branch, tone, sel=False):
    bg = "background: var(--color-accent); color: var(--color-ink);" if sel else "color: var(--color-ink-muted);"
    return (f'<div style="display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 10px 0 22px; border-radius: var(--radius-md); {bg} font-size: 12px">'
            f'{badge("omp", 18)}<span style="{NAME}">{title}</span>{br(branch)}{dots([tone] if tone else [])}</div>')


def tree_row(label, branch, tone, hue):
    return (f'<div style="display: flex; align-items: center; gap: 9px; height: 28px; padding: 0 10px 0 22px; border-radius: var(--radius-md)">'
            f'<span style="width: 3px; height: 12px; border-radius: 2px; background: var({hue}); opacity: 0.5; flex: none"></span>'
            f'<span style="{NAME}; font-size: 12.5px; font-weight: 500; color: var(--color-ink-muted)">{label}</span>'
            f'{br(None if branch == label else branch)}{dots([tone] if tone else [])}</div>')


def spaces_list():
    hue = "--color-hue-blue"
    out = [repo_row(*r[:3]) for r in REPOS]
    stats = f'<span style="{MONO}; font-size: 10.5px; color: var(--color-ink-dim); flex: none">↓2</span>'
    out.append(repo_row("tendr", hue, "main", here=True, stats=stats, tones=["working"] * 5))
    out += [sess_row(t, b, tone, sel=t == "PR 3809") for t, b, tone in TENDR_SESSIONS]
    out += [tree_row(l, b, tone, hue) for l, b, tone in TENDR_TREES]
    out += [repo_row(*r[:3]) for r in AFTER]
    return '<div style="display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px">' + "".join(out) + '</div>'


def side():
    navs = [("inbox", "Inbox", K._count(2, "waiting")), ("grid", "Übersicht", ""), ("layers", "Spaces", ""),
            ("search", "Suche", '<span style="color: var(--color-ink-dim); font-size: 11px">⌘K</span>')]
    nav_html = "".join(K._nav(i, l, False, r) for i, l, r in navs)
    body = T.cap("Spaces", "spaces", ic("plus", 13)) + spaces_list()
    return (
        f'<aside style="display: flex; flex-direction: column; width: {WIDTH}px; flex: none; background: var(--color-sidebar); padding: 0 10px 12px; box-sizing: border-box; gap: 12px">'
        '<div style="display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 4px">'
        '<span style="display: inline-flex; gap: 7px">' + "".join(f'<span style="width: 11px; height: 11px; border-radius: 50%; background: {c}"></span>' for c in ("#ff5f57", "#febc2e", "#28c840")) + '</span>'
        f'<span style="flex: 1"></span>{btn("", "ghost", "sidebar", True)}</div>'
        f'{T.switcher("workr")}'
        f'<nav style="display: grid; gap: 2px">{nav_html}</nav>'
        f'<div style="flex: 1; min-height: 0; overflow: hidden; min-width: 0">{body}</div>'
        '</aside>'
    )


def rules():
    def r(head, text):
        return (f'<div style="display: grid; gap: 2px"><b style="font-size: var(--text-note); font-weight: 600">{head}</b>'
                f'<span style="font-size: 12.5px; color: var(--color-ink-muted)">{text}</span></div>')
    return (
        '<div style="position: absolute; right: 24px; bottom: 24px; width: 360px; display: grid; gap: 12px; padding: 16px 18px; border-radius: var(--radius-lg); '
        'background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
        f'{caption("Branch hinter dem Namen")}'
        + r("Worktree", "immer – außer der Branch heißt wie der Worktree")
        + r("Sitzung", "nur wenn ihr Ordner auf einem anderen Branch liegt als ihr Space – sonst stünde zehnmal dasselbe da")
        + r("Space", "solange du drin bist, sonst nur wenn nicht main/master/develop")
        + r("Lange Namen", "der Branch kürzt zuerst, bis auf einen Stummel; ganz im Tooltip")
        + '</div>')


def crumbs():
    return (f'<span style="width: 3px; height: 14px; border-radius: 2px; background: var(--color-hue-blue); flex: none"></span><span>tendr</span>'
            f'{ic("chevron-right", 13)}{badge("omp", 20)}<b style="color: var(--color-ink); font-weight: 600; white-space: nowrap">PR 3809</b>'
            f'<span style="{MONO}; font-size: 12px; color: var(--color-ink-dim)">feature/TENDR-1106-oeffnungszeiten</span>')


def desk(title, theme="hollr-next"):
    return (
        f'<main data-artboard="{title}" data-design-system="{theme}" style="position: relative; display: flex; box-sizing: border-box; width: 1280px; height: 820px; overflow: hidden; '
        'background: var(--color-surface); color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body)">\n'
        f'{side()}\n'
        '<section style="flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: hidden">\n'
        f'{K.topbar(crumbs(), C.top_actions())}\n'
        f'<div style="flex: 1; min-height: 0; overflow: hidden; position: relative">{S.grill_chat()}{rules()}</div>\n'
        '</section>\n</main>\n'
    )


if __name__ == "__main__":
    S.write("next-spaces-branches.html", [
        desk("Spaces · Branches · dunkel"),
        desk("Spaces · Branches · hell", theme="hollr-next-light"),
    ], "Spaces · Branches")
