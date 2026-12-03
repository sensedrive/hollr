"""Hollr Next · Suche + Code-Review → pages/next-search.html"""
import sys

sys.path.insert(0, "/tmp/hollr-next")
from git_gen import *  # noqa: F401,F403  (kit + Git & Dateien helpers)
from git_gen import WASH, ROOT, mark_q, kbd, glyph, stat, chip_mono, avatar, iconbtn, tabs_seg, diff_line, fold_row, hunk_head, file_card_head, wb_header, crumbs_wb, TOP_ACTIONS, group_head, omp_tag  # noqa: E501

Q = "kurzcode"
HUE = {"tendr": "--color-hue-cyan", "hollr": "--color-hue-purple", "magicfink": "--color-hue-pink", "dotfiles": "--color-hue-green"}


def space_tag(name):
    return (f'<span style="display: inline-flex; align-items: center; gap: 5px; font-size: 12px; color: var(--color-ink-muted); white-space: nowrap">'
            f'<span style="width: 3px; height: 11px; border-radius: 2px; background: var({HUE[name]})"></span>{name}</span>')


def query_field(text, filled=True):
    inner = (f'<span style="font-size: var(--text-title); font-weight: 550">{text}</span>'
             f'<span style="display: inline-block; width: 2px; height: 22px; margin-left: 1px; background: var(--color-brand)"></span>' if filled else
             f'<span style="display: inline-block; width: 2px; height: 22px; background: var(--color-brand)"></span>'
             f'<span style="font-size: var(--text-title); color: var(--color-ink-dim); margin-left: 4px">Nachrichten, Sitzungen, Dateien, Commits, Tickets …</span>')
    right = (f'<span style="font-size: 12px; color: var(--color-ink-dim)">128 Treffer · 0,2 s</span>{iconbtn("x")}' if filled else
             '<span style="font-size: 12px; color: var(--color-ink-dim)">Tipp: <code style="font: 12px var(--font-mono)">agent:omp</code> · <code style="font: 12px var(--font-mono)">space:tendr</code></span>')
    return (f'<div style="display: flex; align-items: center; gap: 12px; height: 56px; padding: 0 10px 0 18px; border-radius: var(--radius-lg); background: var(--color-field); '
            f'box-shadow: inset 0 0 0 1px var(--color-brand), 0 0 0 4px color-mix(in srgb, var(--color-brand) 18%, transparent)">'
            f'<span style="color: var(--color-ink-muted)">{ic("search", 20)}</span><span style="flex: 1; display: flex; align-items: center">{inner}</span>{right}</div>')


def kinds(sel):
    items = [("all", "Alles", "128"), ("msg", "Nachrichten", "64"), ("ses", "Sitzungen", "6"), ("file", "Dateien", "31"), ("commit", "Commits", "18"), ("ticket", "Tickets", "9")]
    return tabs_seg([(k, None, label, n) for k, label, n in items], sel, "sm")


def dropdown(label, value):
    return (f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border-radius: var(--radius-md); background: var(--color-field); '
            f'box-shadow: inset 0 0 0 1px var(--color-border); font-size: 12.5px; white-space: nowrap; flex: none"><span style="color: var(--color-ink-dim)">{label}</span>'
            f'<span style="font-weight: 550">{value}</span><span style="color: var(--color-ink-dim)">{ic("chevron-down", 12)}</span></span>')


def filter_row(sel):
    return (f'<div style="display: flex; align-items: center; gap: 8px">{kinds(sel)}<span style="flex: 1"></span>'
            f'{dropdown("Space", "alle")}{dropdown("Agent", "alle")}{dropdown("Zeitraum", "30 Tage")}</div>')


def hit(text, mode="content"):
    return mark_q(text, Q, mode)


def section(title, n, rows, more=""):
    more_html = f'<span style="color: var(--color-brand); font-weight: 600">{more}</span>' if more else ""
    return (f'<div style="display: grid; gap: 2px">{caption(f"{title} · {n}", more_html)}{rows}</div>')


def row(icon_html, title, meta, snippet="", sel=False, right=""):
    bg = "background: var(--color-accent); " if sel else ""
    snip = (f'<span style="font-size: 12.5px; line-height: 18px; color: var(--color-ink-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{snippet}</span>'
            if snippet else "")
    return (f'<div style="display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 7px 12px; border-radius: var(--radius-row); {bg}box-sizing: border-box">'
            f'{icon_html}<span style="flex: 1; min-width: 0; display: grid; gap: 2px">'
            f'<span style="display: flex; align-items: center; gap: 8px; min-width: 0"><span style="font-size: var(--text-note); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</span>{meta}</span>'
            f'{snip}</span>{right}</div>')


def ago(t):
    return f'<span style="font-size: 12px; color: var(--color-ink-dim); white-space: nowrap">{t}</span>'


def icon_box(icon, var="--color-ink-muted"):
    return (f'<span style="display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: var(--radius-sm); '
            f'background: {WASH(var, 14)}; color: var({var}); flex: none">{ic(icon, 15)}</span>')


def results_all():
    msgs = (row(badge("omp", 28), "TENDR-412 Pairing-Code", space_tag("tendr") + ago("· vor 2 Std"),
                hit("Der Kurzcode wird jetzt fünf Minuten lang angezeigt und danach neu erzeugt."), sel=True)
            + row(avatar("martin", 28), "Du · TENDR-412 Pairing-Code", space_tag("tendr") + ago("· vor 2 Std"),
                  hit("Passt. Der Kurzcode soll in Mono und mit Abstand zwischen den Zeichen erscheinen."))
            + row(badge("claude", 28), "Recto-Export", space_tag("hollr") + ago("· gestern"),
                  hit("Im iPhone-Frame fehlt noch der Kurzcode unter dem QR – soll ich ihn ergänzen?")))
    sess = (row(badge("omp", 28), hit("TENDR-412 Pairing-Code: QR und Kurzcode", "file"), space_tag("tendr") + ago("· läuft"), right=pill("arbeitet", "working", True))
            + row(badge("codex", 28), hit("Kurzcode-Eingabe auf dem Tablet", "file"), space_tag("tendr") + ago("· archiviert · 12 T")))
    files = (row(icon_box("file", "--color-hue-blue"), "de.json", '<span style="font: 11.5px/1 var(--font-mono); color: var(--color-ink-dim)">tendr/src/lib/i18n · Zeile 88</span>',
                 f'<span style="font-family: var(--font-mono); font-size: 12px">{hit(chr(34) + "pair.shortCode" + chr(34) + ": " + chr(34) + "Kurzcode" + chr(34) + ",")}</span>')
             + row(icon_box("file", "--color-ink-muted"), "pairing.md", '<span style="font: 11.5px/1 var(--font-mono); color: var(--color-ink-dim)">tendr/docs · Zeile 14</span>',
                   hit("## Kurzcode – sechs Ziffern in zwei Gruppen, z. B. 482 913")))
    commits = (row(icon_box("git", "--color-hue-purple"), hit("Pairing: Kurzcode in Mono mit Abstand", "file"),
                   f'<span style="font: 11.5px/1 var(--font-mono); color: var(--color-ink-dim)">4c1e9a2</span>{space_tag("tendr")}{ago("· vor 2 Std")}', right=avatar("omp", 22)))
    tickets = (row(icon_box("bookmark", "--color-hue-blue"), hit("TENDR-412 Pairing-Code: QR und Kurzcode", "file"), pill("In Arbeit", "working"), right=avatar("omp", 22))
               + row(icon_box("bookmark", "--color-hue-blue"), hit("TENDR-398 Kurzcode am Tablet eingeben", "file"), pill("Erledigt", "success")))
    return (section("Nachrichten", 64, msgs, "Alle 64") + section("Sitzungen", 6, sess, "Alle 6") + section("Dateien", 31, files, "Alle 31")
            + section("Commits", 18, commits, "Alle 18") + section("Tickets", 9, tickets, "Alle 9"))


def preview_pane(light=False):
    bubble_bg = "background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border)" if light else "background: var(--color-surface-raised)"
    bubble = lambda t: (f'<div style="align-self: flex-end; max-width: 270px; padding: 8px 12px; border-radius: 16px 16px 5px 16px; {bubble_bg}; '  # noqa: E731
                        f'font-size: var(--text-note); line-height: 19px">{t}</div>')
    return (
        '<div style="width: 360px; flex: none; display: flex; flex-direction: column; gap: 14px; padding: 18px; box-sizing: border-box; border-radius: var(--radius-lg); background: var(--color-sidebar); overflow: hidden">'
        f'<div style="display: flex; align-items: center; gap: 10px">{badge("omp", 28)}<span style="flex: 1; display: grid; gap: 1px"><b style="font-size: var(--text-note); font-weight: 600">TENDR-412 Pairing-Code</b>'
        f'<span style="display: flex; gap: 6px">{space_tag("tendr")}{ago("· heute, 12:41")}</span></span>{iconbtn("external")}</div>'
        '<div style="display: flex; flex-direction: column; gap: 12px; padding: 14px; border-radius: var(--radius-row); background: var(--color-surface)">'
        + bubble("Starte den Dev-Server und zeig mir die Koppel-Seite.")
        + f'<p style="margin: 0; font-size: var(--text-note); line-height: 20px">Der Dev-Server läuft auf Port 3000. Die Koppel-Seite liegt unter <code style="font: 12px var(--font-mono)">/pair</code> – {hit("der Kurzcode wird jetzt fünf Minuten lang angezeigt und danach neu erzeugt.")}</p>'
        + '<div style="height: 1px; background: var(--color-border)"></div>'
        + bubble(hit("Passt. Der Kurzcode soll in Mono und mit Abstand zwischen den Zeichen erscheinen."))
        + '<span style="font-size: 12px; color: var(--color-ink-dim)">omp · 6 Schritte · 2 Dateien</span></div>'
        '<div style="display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--color-ink-dim)">'
        f'<span style="flex: 1">Treffer 1 von 5 in dieser Sitzung</span>{iconbtn("arrow-up")}{iconbtn("arrow-down")}</div>'
        '<span style="flex: 1"></span>'
        f'<div style="display: flex; gap: 8px">{btn("Zur Stelle springen", "primary", "arrow-right")}{btn("Antworten", "secondary", "message")}</div></div>')


def search_desktop(title, main, theme="hollr-next"):
    crumbs = f'<span style="color: var(--color-ink); font-weight: 600">Suche</span>'
    return desktop(title, main, nav="search", crumbs=crumbs, actions=iconbtn("bookmark", title="Gespeicherte Suchen"), theme=theme)


def frame_all(theme="hollr-next", title="Suche · Alles"):
    main = (
        '<div style="display: flex; flex-direction: column; gap: 14px; height: 100%; padding: 4px 28px 0; box-sizing: border-box">'
        f'{query_field(Q.capitalize())}{filter_row("all")}'
        f'<div style="flex: 1; min-height: 0; display: flex; gap: 20px"><div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 14px; overflow: hidden">{results_all()}</div>'
        f'{preview_pane(theme == "hollr-next-light")}</div></div>')
    return search_desktop(title, main, theme)


def msg_card(agent, session, space, when, before, hitline, after, who_hit="agent", sel=False):
    who = badge(agent, 22) if agent != "martin" else avatar("martin", 22)
    ctx = lambda w, t: (f'<div style="display: flex; gap: 10px; font-size: var(--text-note); line-height: 19px; color: var(--color-ink-dim)">'  # noqa: E731
                        f'<span style="width: 34px; flex: none; text-align: right; font-size: 11.5px">{w}</span><span style="flex: 1; min-width: 0">{t}</span></div>')
    main_line = (f'<div style="display: flex; gap: 10px; padding: 8px 0; font-size: var(--text-body); line-height: 21px; border-radius: var(--radius-md); background: var(--color-wash)">'
                 f'<span style="width: 34px; flex: none; text-align: right; font-size: 11.5px; font-weight: 600; color: var(--color-ink-muted)">{"Du" if who_hit == "user" else agent if agent != "claude" else "CC"}</span>'
                 f'<span style="flex: 1; min-width: 0; padding-right: 10px">{hit(hitline)}</span></div>')
    shadow = "box-shadow: var(--shadow-card), inset 0 0 0 1px color-mix(in srgb, var(--color-brand) 40%, transparent)" if sel else "box-shadow: var(--shadow-card)"
    return (
        f'<div style="display: grid; gap: 8px; padding: 14px 16px; border-radius: var(--radius-lg); background: var(--color-surface-raised); {shadow}">'
        f'<div style="display: flex; align-items: center; gap: 8px">{who}<b style="font-size: var(--text-note); font-weight: 600">{session}</b>{space_tag(space)}{ago("· " + when)}'
        f'<span style="flex: 1"></span>{btn("Zur Stelle springen", "primary" if sel else "ghost", "arrow-right", True)}</div>'
        f'{ctx(before[0], before[1])}{main_line}{ctx(after[0], after[1])}</div>')


def facet(title, items):
    rows = "".join(
        f'<div style="display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 8px; border-radius: var(--radius-md){"; background: var(--color-wash)" if on else ""}">'
        f'<span style="width: 14px; height: 14px; border-radius: 4px; flex: none; {"background: var(--color-brand)" if on else "box-shadow: inset 0 0 0 1.5px var(--color-border-strong)"}; display: inline-flex; align-items: center; justify-content: center; color: var(--color-on-brand)">{ic("check", 10, stroke=3) if on else ""}</span>'
        f'{lead}<span style="flex: 1; font-size: var(--text-note)">{label}</span><span style="font-size: 12px; color: var(--color-ink-dim)">{n}</span></div>'
        for lead, label, n, on in items)
    return f'<div>{caption(title)}<div style="display: grid; gap: 1px">{rows}</div></div>'


def bar(var):
    return f'<span style="width: 3px; height: 12px; border-radius: 2px; background: var({var}); flex: none"></span>'


def frame_messages():
    facets = (
        '<div style="width: 220px; flex: none; display: flex; flex-direction: column; gap: 18px">'
        + facet("Space", [(bar("--color-hue-cyan"), "tendr", 41, True), (bar("--color-hue-purple"), "hollr", 19, False), (bar("--color-hue-pink"), "magicfink", 4, False)])
        + facet("Agent", [(badge("omp", 18), "omp", 38, False), (badge("claude", 18), "Claude Code", 17, False), (badge("codex", 18), "Codex", 6, False), (avatar("martin", 18), "Du", 23, False)])
        + facet("Teil", [("", "Antworten", 40, True), ("", "Fragen", 9, True), ("", "Tool-Ausgaben", 15, False)])
        + '</div>')
    cards = (
        msg_card("omp", "TENDR-412 Pairing-Code", "tendr", "vor 2 Std",
                 ("Du", "Starte den Dev-Server und zeig mir die Koppel-Seite."),
                 "Der Dev-Server läuft auf Port 3000. Der Kurzcode wird jetzt fünf Minuten lang angezeigt und danach neu erzeugt.",
                 ("Du", "Passt. Der Code soll in Mono und mit Abstand erscheinen."), sel=True)
        + msg_card("omp", "TENDR-412 Pairing-Code", "tendr", "gestern", ("omp", "Ich habe drei Varianten für die Koppel-Seite skizziert."),
                   "Frage: Soll der Kurzcode Großbuchstaben und Ziffern mischen, oder nur Ziffern wie bei der Bank-App?",
                   ("Du", "Nur Ziffern, sechs Stück in zwei Gruppen."))
        + msg_card("claude", "Recto-Export", "hollr", "3 T", ("Du", "Exportiere die Pairing-Screens fürs Ticket."),
                   "Im iPhone-Frame fehlt noch der Kurzcode unter dem QR – soll ich ihn ergänzen?",
                   ("Du", "Ja, bitte mit gültig-noch-Hinweis.")))
    main = (
        '<div style="display: flex; flex-direction: column; gap: 14px; height: 100%; padding: 4px 28px 0; box-sizing: border-box">'
        f'{query_field(Q.capitalize())}{filter_row("msg")}'
        f'<div style="flex: 1; min-height: 0; display: flex; gap: 24px">{facets}'
        f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 12px; overflow: hidden">'
        '<div style="display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--color-ink-muted)"><b style="color: var(--color-ink)">64 Nachrichten</b> in 9 Sitzungen'
        f'<span style="flex: 1"></span>{dropdown("Sortiert", "Relevanz")}</div>{cards}</div></div></div>')
    return search_desktop("Suche · Nachrichten", main)


def frame_empty():
    recent = "".join(
        f'<div style="display: flex; align-items: center; gap: 12px; height: 40px; padding: 0 12px; border-radius: var(--radius-row){"; background: var(--color-accent)" if i == 0 else ""}">'
        f'<span style="color: var(--color-ink-dim)">{ic("clock", 15)}</span><span style="flex: 1; font-size: var(--text-note)">{q}</span>'
        f'<span style="font-size: 12px; color: var(--color-ink-dim)">{t}</span><span style="color: var(--color-ink-dim)">{ic("x", 13)}</span></div>'
        for i, (q, t) in enumerate([("kurzcode", "vor 20 Min"), ('<code style="font: 12.5px var(--font-mono)">agent:codex</code> inbox sync', "heute"),
                                    ("Recto Export PNG", "gestern"), ('<code style="font: 12.5px var(--font-mono)">space:hollr in:commits</code> graph', "Mo")]))
    saved = "".join(
        f'<div style="display: grid; gap: 8px; padding: 14px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
        f'<div style="display: flex; align-items: center; gap: 8px">{icon_box(ic_name, var)}<span style="flex: 1"></span>{pill(n, tone)}</div>'
        f'<b style="font-size: var(--text-note); font-weight: 600">{t}</b><code style="font: 11.5px/16px var(--font-mono); color: var(--color-ink-dim)">{q}</code></div>'
        for ic_name, var, t, q, n, tone in [
            ("help", "--color-status-waiting", "Offene Fragen von Agenten", "is:frage status:wartet", "3 neu", "waiting"),
            ("x", "--color-danger", "Fehlgeschlagene Checks", "in:checks status:rot vor:7t", "2", "danger"),
            ("bookmark", "--color-hue-blue", "TENDR in Arbeit", "in:tickets TENDR status:arbeit", "5", "neutral"),
            ("git", "--color-hue-purple", "Commits von Agenten heute", "in:commits autor:agent vor:1t", "14", "neutral")])
    sugg = "".join(f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 12px; border-radius: var(--radius-pill); background: var(--color-field); font-size: 12.5px">'
                   f'{ic(i, 13)}{t}</span>'
                   for i, t in [("message", "Was hat omp heute in tendr gemacht?"), ("file", "Zuletzt geänderte Dateien"), ("alert", "Fehler in Konsolen"),
                                ("git", "Meine offenen PRs"), ("terminal", "Befehle auf build-01")])
    syntax = "".join(f'<div style="display: flex; gap: 10px; font-size: 12.5px; line-height: 22px"><code style="width: 120px; flex: none; font: 12px/22px var(--font-mono); color: var(--color-brand)">{k}</code>'
                     f'<span style="color: var(--color-ink-muted)">{v}</span></div>'
                     for k, v in [("agent:omp", "nur dieser Agent"), ("space:tendr", "nur dieser Space"), ("in:commits", "Art: nachrichten, dateien, commits, tickets"),
                                  ("vor:7t", "Zeitraum: 1t, 7t, 30t"), ('"exakt"', "genau diese Wörter")])
    main = (
        '<div style="display: flex; flex-direction: column; gap: 26px; height: 100%; padding: 4px 28px 0; box-sizing: border-box">'
        f'{query_field("", False)}'
        '<div style="display: flex; gap: 28px">'
        f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 26px">'
        f'<div>{caption("Zuletzt gesucht", "<span style=&quot;color: var(--color-brand)&quot;>Verlauf leeren</span>".replace("&quot;", chr(34)))}<div style="display: grid; gap: 1px">{recent}</div></div>'
        f'<div>{caption("Gespeicherte Suchen", "+ Neu")}<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px">{saved}</div></div></div>'
        '<div style="width: 330px; flex: none; display: flex; flex-direction: column; gap: 26px">'
        f'<div>{caption("Vorschläge")}<div style="display: flex; flex-wrap: wrap; gap: 8px">{sugg}</div></div>'
        f'<div style="padding: 16px; border-radius: var(--radius-lg); background: var(--color-sidebar)">{caption("Filter tippen")}{syntax}</div>'
        f'<div style="display: flex; align-items: center; gap: 12px; padding: 14px; border-radius: var(--radius-lg); background: color-mix(in srgb, var(--color-live) 10%, var(--color-surface-raised))">'
        f'<span style="display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 50%; background: var(--color-live); color: #04120b; flex: none">{ic("mic", 16, stroke=2)}</span>'
        '<span style="display: grid; gap: 1px"><b style="font-size: var(--text-note); font-weight: 600">Per Stimme suchen</b><span style="font-size: 12px; color: var(--color-ink-muted)">„Wo hatten wir über den Kurzcode gesprochen?“</span></span></div>'
        '</div></div></div>')
    return search_desktop("Suche · Leer", main)


# ---------------------------------------------------------------- Code-Review · Inline

def review_thread(agent, kind, text, suggestion=None, replies=(), resolved=False):
    head = (f'<div style="display: flex; align-items: center; gap: 8px">{badge(agent, 22)}<b style="font-size: var(--text-note); font-weight: 600">{ {"claude": "Claude Code", "omp": "omp", "codex": "Codex"}[agent]}</b>'
            f'{pill(kind, {"Vorschlag": "brand", "Fehler": "danger", "Hinweis": "neutral", "Frage": "waiting"}[kind])}<span style="font-size: 12px; color: var(--color-ink-dim)">· vor 6 Min</span><span style="flex: 1"></span>'
            f'{btn("", "ghost", "more", True)}</div>')
    if resolved:
        return (f'<div style="display: flex; align-items: center; gap: 10px; margin: 6px 16px 8px 98px; padding: 8px 12px; border-radius: var(--radius-row); background: var(--color-wash); font-family: var(--font-body)">'
                f'<span style="color: var(--color-success)">{ic("check-circle", 15)}</span>{badge(agent, 18)}<span style="flex: 1; font-size: 12.5px; color: var(--color-ink-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{text}</span>'
                '<span style="font-size: 12px; color: var(--color-ink-dim)">Erledigt · von omp umgesetzt</span></div>')
    sug = ""
    if suggestion:
        lines = "".join(diff_line(o, n, k, s, lh=20, numw=30, compact=True) for o, n, k, s in suggestion)
        sug = (f'<div style="border-radius: var(--radius-md); overflow: hidden; background: var(--color-surface); box-shadow: inset 0 0 0 1px var(--color-border)">'
               f'<div style="display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 6px 0 12px; font-size: 12px; color: var(--color-ink-muted)">'
               f'{ic("sparkles", 13)}<span style="flex: 1">Vorgeschlagene Änderung</span>{btn("Übernehmen", "primary", "check", True)}</div>'
               f'<div style="font: 12px/20px var(--font-mono)">{lines}</div></div>')
    reps = "".join(
        f'<div style="display: flex; gap: 10px; padding-top: 10px; box-shadow: inset 0 1px 0 var(--color-border)">{av}<span style="display: grid; gap: 2px">'
        f'<b style="font-size: 12.5px; font-weight: 600">{name}</b><span style="font-size: var(--text-note); line-height: 19px">{t}</span></span></div>'
        for av, name, t in replies)
    actions = (f'<div style="display: flex; align-items: center; gap: 8px">'
               f'<span style="flex: 1; display: flex; align-items: center; height: 32px; padding: 0 12px; border-radius: var(--radius-md); background: var(--color-field); font-size: var(--text-note); color: var(--color-ink-dim)">Antworten …</span>'
               f'{btn("An omp geben", "ghost", "send", True)}{btn("Erledigt", "secondary", "check", True)}</div>')
    return (f'<div style="display: grid; gap: 10px; margin: 8px 16px 10px 98px; padding: 12px 14px; border-radius: var(--radius-row); background: var(--color-elevated); '
            f'box-shadow: var(--shadow-card), inset 3px 0 0 var(--color-agent-{agent}); font-family: var(--font-body)">'
            f'{head}<span style="font-size: var(--text-note); line-height: 20px">{text}</span>{sug}{reps}{actions}</div>')


def frame_review():
    files = [("M", "GraphCell.svelte", 2, True), ("M", "git.ts", 1, False), ("M", "HistoryTab.svelte", 1, False), ("A", "gitRefs.ts", 0, False), ("M", "de.json", 0, False)]
    frows = "".join(
        f'<div style="display: flex; align-items: center; gap: 10px; height: 40px; padding: 0 10px; border-radius: var(--radius-row){"; background: var(--color-accent)" if sel else ""}">'
        f'{glyph(s)}<span style="flex: 1; font-size: var(--text-note); font-weight: 550">{n}</span>'
        + (f'<span style="display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: var(--color-agent-claude)">{ic("message", 13)}{c}</span>' if c else
           f'<span style="color: var(--color-success)">{ic("check", 13, stroke=2.2)}</span>') + '</div>'
        for s, n, c, sel in files)
    summary = (
        '<div style="display: grid; gap: 10px; padding: 14px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
        f'<div style="display: flex; align-items: center; gap: 8px">{badge("claude", 24)}<b style="font-size: var(--text-note); font-weight: 600">Review von Claude Code</b></div>'
        '<span style="font-size: 12.5px; line-height: 18px; color: var(--color-ink-muted)">Sauber aufgebaut. Zwei Stellen rechnen die Spuren doppelt, eine Übersetzung fehlt.</span>'
        f'<div style="display: flex; gap: 6px">{pill("2 Vorschläge", "brand")}{pill("1 Fehler", "danger")}{pill("1 erledigt", "success")}</div></div>')
    left = (f'<div style="width: 280px; flex: none; display: flex; flex-direction: column; gap: 14px; padding: 0 12px 16px 16px; box-sizing: border-box">{summary}'
            f'<div>{caption("Dateien · 5", "3 offen")}<div style="display: grid; gap: 1px">{frows}</div></div></div>')
    hunk = [
        (38, 38, " ", "  export let row: GraphRow;"),
        (39, 39, " ", "  export let lanes: number;"),
        ("", 40, "+", "  const width = lanes * LANE + PAD * 2;"),
        ("", 41, "+", "  const nodeX = (l: number) => PAD + l * LANE + LANE / 2;"),
    ]
    hunk2 = [
        ("", 42, "+", "  $: paths = row.before.map((b, i) => curve(nodeX(i), nodeX(row.after.indexOf(b))));"),
        ("", 43, "+", "  $: width2 = row.after.length * LANE + PAD * 2;"),
        (40, 44, " ", ""),
    ]
    t1 = review_thread("claude", "Vorschlag", "<code style=\"font: 12px var(--font-mono)\">indexOf</code> läuft pro Spur – bei 30 Spuren quadratisch. Eine Map einmal pro Zeile reicht.",
                       suggestion=[("", 42, "-", "  $: paths = row.before.map((b, i) => curve(nodeX(i), nodeX(row.after.indexOf(b))));"),
                                   ("", 42, "+", "  $: at = new Map(row.after.map((b, i) => [b, i]));"),
                                   ("", 43, "+", "  $: paths = row.before.map((b, i) => curve(nodeX(i), nodeX(at.get(b) ?? i)));")])
    t2 = review_thread("claude", "Fehler", "<code style=\"font: 12px var(--font-mono)\">width2</code> ist ein Duplikat von <code style=\"font: 12px var(--font-mono)\">width</code> und wird nirgends gelesen.",
                       replies=[(badge("omp", 22), "omp", "Stimmt, Rest aus dem ersten Versuch. Entferne ich mit dem nächsten Commit.")])
    t0 = review_thread("claude", "Hinweis", "PAD als Konstante aus git.ts importieren statt neu definieren.", resolved=True)
    diff = (
        '<div style="background: var(--color-surface-raised); border-radius: var(--radius-lg); box-shadow: var(--shadow-card); overflow: hidden">'
        + file_card_head("M", "desktop/src/lib/components/git", "GraphCell.svelte", 47, 0, btn("", "ghost", "more", True))
        + hunk_head("@@ -36,5 +36,9 @@ &lt;script lang=\"ts\"&gt;", actions=False)
        + f'<div style="font: 12px/20px var(--font-mono)">{"".join(diff_line(*l) for l in hunk)}</div>' + t0
        + f'<div style="font: 12px/20px var(--font-mono)">{diff_line(*hunk2[0])}</div>' + t1
        + f'<div style="font: 12px/20px var(--font-mono)">{diff_line(*hunk2[1])}</div>' + t2
        + '</div>')
    head_right = (f'{btn("Alle erledigt", "ghost", "check", True)}'
                  f'<span role="button" style="display: inline-flex; align-items: center; gap: 7px; height: 28px; padding: 0 12px; border-radius: var(--radius-md); background: var(--color-brand); color: var(--color-on-brand); font-size: var(--text-note); font-weight: 600; flex: none">'
                  f'{ic("sparkles", 14)}Alle Vorschläge übernehmen · 2</span>')
    right = f'<div style="flex: 1; min-width: 0; padding: 0 24px 0 8px; overflow: hidden">{diff}</div>'
    main = (f'<div style="display: flex; flex-direction: column; height: 100%">{wb_header("changes", head_right)}'
            f'<div style="flex: 1; min-height: 0; display: flex">{left}{right}</div></div>')
    return desktop("Code-Review · Inline", main, nav="space", space="hollr", crumbs=crumbs_wb("Review #214"), actions=TOP_ACTIONS)


if __name__ == "__main__":
    txt = page([frame_all(), frame_messages(), frame_empty(), frame_all("hollr-next-light", "Suche · Hell"), frame_review()], "Suche & Review")
    write_keep("next-search.html", txt)
    print(len(txt.encode()))
