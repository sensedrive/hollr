"""Hollr Next – a Sandcastle session as split screen: the omp session left, the „Kontext“ inspector tab right
(ticket(s), pull request, Sandcastle-Lauf, Grill, Testserver, quick actions). Page: pages/next-session-context.html."""
import sys
sys.path.insert(0, "/Users/martin/projects/hollr/design/tools/next")
from next_kit import *  # noqa: E402,F401
from chat_gen import (MONO, agent_head, chat_main, code, composer, crumbs, meta, summary, top_actions, user_msg,  # noqa: E402
                      working, write_page, ok, answer)
from next_kit import topbar, sidebar  # noqa: E402

PANEL_W = 380


def desk(title, main, inspector, theme="hollr-next", crumbs_="", actions="", **side):
    """kit desktop() with the 380 px Kontext inspector."""
    return (
        f'<main data-artboard="{title}" data-design-system="{theme}" style="position: relative; display: flex; box-sizing: border-box; width: 1280px; height: 820px; overflow: hidden; '
        'background: var(--color-surface); color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body)">\n'
        f'{sidebar(side.get("nav", "space"), side.get("space", "tendr"), side.get("session"), False, 2)}\n'
        '<section style="flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: hidden">\n'
        f'{topbar(crumbs_, actions)}\n'
        '<div style="flex: 1; min-height: 0; display: flex; overflow: hidden">'
        f'<div style="flex: 1; min-width: 0; overflow: hidden; position: relative">{main}</div>'
        # the splitter: a hairline that thickens on hover (drawn as the resting state)
        '<div aria-label="Breite ziehen" style="width: 1px; flex: none; background: var(--color-border)"></div>'
        f'<aside style="width: {PANEL_W}px; flex: none; background: var(--color-sidebar); display: flex; flex-direction: column; overflow: hidden">{inspector}</aside></div>\n'
        '</section>\n</main>\n'
    )


# ------------------------------------------------------------- panel parts

def tabs(sel="Kontext"):
    items = (("castle", "Kontext"), ("message", "Nachfragen"), ("git", "Git"), ("globe", "Browser"), ("info", "Info"))
    out = []
    for i, t in items:
        on = t == sel
        st = "background: var(--color-wash); color: var(--color-ink)" if on else "color: var(--color-ink-muted)"
        label = t if on or t in ("Git",) else ""
        out.append(f'<span title="{t}" style="display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 {10 if label else 8}px; border-radius: var(--radius-md); '
                   f'font-size: var(--text-note); font-weight: 500; {st}">{ic(i, 15)}{label}</span>')
    return ('<div style="display: flex; align-items: center; gap: 2px; padding: 10px 12px 0; flex: none">' + "".join(out)
            + f'<span style="flex: 1"></span>{btn("", "ghost", "x", True)}</div>')


def head(project, line, updated="vor 12 s"):
    return ('<div style="display: flex; align-items: center; gap: 8px; padding: 14px 20px 2px; font-size: var(--text-body-sm); color: var(--color-ink-dim)">'
            f'{ic("castle", 14)}<span style="color: var(--color-ink-muted); font-weight: 550">Sandcastle · {project}</span><span>·</span><span style="flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{line}</span>'
            f'<span title="Aktualisiert {updated}" style="display: inline-flex; align-items: center; gap: 4px">{ic("refresh", 12)}{updated}</span></div>')


def section(title, inner, right=""):
    return f'<div style="padding: 14px 20px 2px">{caption(title, right)}{inner}</div>'


def mono(s, size=12):
    return f'<span style="{MONO}; font-size: {size}px">{s}</span>'


def avatar(initials, hue="--color-hue-blue", size=20):
    return (f'<span style="width: {size}px; height: {size}px; border-radius: 50%; flex: none; display: inline-flex; align-items: center; justify-content: center; '
            f'background: color-mix(in srgb, var({hue}) 30%, var(--color-field)); color: var(--color-ink); font-size: 9px; font-weight: 700">{initials}</span>')


def kcard(inner, glow=False, tone="working"):
    g = (f"background: color-mix(in srgb, var(--color-status-{tone}) 7%, var(--color-surface-raised)); box-shadow: var(--glow-{tone})"
         if glow else "background: var(--color-surface-raised); box-shadow: var(--shadow-card)")
    return f'<div style="display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; padding: 14px; border-radius: var(--radius-lg); {g}">{inner}</div>'


def ext(label):
    return (f'<span style="display: inline-flex; align-items: center; gap: 4px; color: var(--color-brand); font-size: var(--text-body-sm); font-weight: 500">'
            f'{label}{ic("external", 12)}</span>')


JIRA_TONE = {"Zu erledigen": "neutral", "In Arbeit": "result", "Testing": "result", "Fertig": "success"}


def ticket(key, kind, title, status, who, initials, hue="--color-hue-blue", compact=False):
    st = pill(status, JIRA_TONE.get(status, "neutral"))
    if compact:
        return ('<div style="display: flex; align-items: center; gap: 10px; min-height: 36px; padding: 0 2px">'
                f'{mono(key, 11.5)}<span style="flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: var(--text-note)">{title}</span>{st}</div>')
    return kcard(
        '<div style="display: flex; align-items: center; gap: 8px; font-size: var(--text-body-sm); color: var(--color-ink-dim)">'
        f'<span style="color: var(--color-brand)">{ic("bookmark", 13)}</span>{mono(key, 12)}<span>· {kind}</span><span style="flex: 1"></span>{ext("JIRA")}</div>'
        f'<b style="font-size: var(--text-subheading); font-weight: 600; line-height: 1.35">{title}</b>'
        f'<div style="display: flex; align-items: center; gap: 8px">{st}<span style="flex: 1"></span>{avatar(initials, hue)}'
        f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">{who}</span></div>')


PR_STATE = {"offen": "result", "Entwurf": "neutral", "gemergt": "success", "geschlossen": "danger"}


def pr_card(n, title, state, branch, base, checks, review, add, dele, files, fails=(), pending=0):
    total, good = checks
    if fails:
        chk = (f'<div style="display: flex; align-items: center; gap: 8px; font-size: var(--text-note); color: var(--color-danger); font-weight: 550">'
               f'{ic("alert", 14)}{len(fails)} Prüfung{"en" if len(fails) > 1 else ""} fehlgeschlagen<span style="flex: 1"></span>'
               f'<span style="color: var(--color-ink-dim); font-weight: 400; font-size: var(--text-body-sm)">{good}/{total} grün</span></div>'
               + "".join(f'<div style="display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 10px; border-radius: var(--radius-sm); '
                         f'background: color-mix(in srgb, var(--color-danger) 9%, transparent); font-size: var(--text-body-sm)">'
                         f'<span style="color: var(--color-danger)">{ic("x", 13, stroke=2.25)}</span>{mono(f, 11.5)}<span style="flex: 1"></span>'
                         f'<span style="color: var(--color-ink-dim)">{d}</span>{ic("external", 11, "var(--color-ink-dim)")}</div>' for f, d in fails))
    elif pending:
        chk = (f'<div style="display: flex; align-items: center; gap: 8px; font-size: var(--text-note); color: var(--color-status-waiting)">{dot("waiting", 7)}'
               f'Prüfungen laufen · {good}/{total} grün</div>')
    else:
        chk = (f'<div style="display: flex; align-items: center; gap: 8px; font-size: var(--text-note); color: var(--color-success)">{ic("check-circle", 14)}'
               f'Alle {total} Prüfungen grün</div>')
    rv = {"ausstehend": ("Review ausstehend", "var(--color-ink-muted)", "eye"), "freigegeben": ("Freigegeben", "var(--color-success)", "check"),
          "änderungen": ("Änderungen gewünscht", "var(--color-status-waiting)", "edit")}[review]
    return kcard(
        '<div style="display: flex; align-items: center; gap: 8px; font-size: var(--text-body-sm); color: var(--color-ink-dim)">'
        f'<span style="color: var(--color-ink-muted)">{ic("git", 13)}</span>{mono("#" + str(n), 12)}{pill(state, PR_STATE[state])}<span style="flex: 1"></span>{ext("GitHub")}</div>'
        f'<b style="font-size: var(--text-subheading); font-weight: 600; line-height: 1.35">{title}</b>'
        f'<div style="display: flex; align-items: center; gap: 6px; min-width: 0; color: var(--color-ink-muted)">{ic("branch", 13)}'
        f'<span style="{MONO}; font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0">{branch}</span>'
        f'{ic("arrow-right", 12)}{mono(base, 11.5)}</div>'
        f'<div style="display: grid; gap: 6px">{chk}</div>'
        '<div style="display: flex; align-items: center; gap: 12px; font-size: var(--text-body-sm); color: var(--color-ink-muted)">'
        f'<span style="display: inline-flex; align-items: center; gap: 5px; color: {rv[1]}">{ic(rv[2], 13)}{rv[0]}</span><span style="flex: 1"></span>'
        f'<span style="{MONO}; color: var(--color-success)">+{add}</span><span style="{MONO}; color: var(--color-danger)">−{dele}</span>'
        f'<span style="color: var(--color-ink-dim)">{files} Dateien</span></div>')


def machine(name, tone="live"):
    return (f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 9px; border-radius: var(--radius-pill); background: var(--color-field); '
            f'box-shadow: inset 0 0 0 1px var(--color-border); font-size: var(--text-body-sm); font-weight: 550">{ic("server", 12)}{name}{dot(tone, 6)}</span>')


def round_strip(cur):
    steps = ("Planer wählt", "Kinder bauen", "Merge")
    out = []
    for i, s in enumerate(steps):
        if i < cur:
            st, mark = "color: var(--color-ink-muted)", ic("check", 12, "var(--color-success)", 2.25)
        elif i == cur:
            st, mark = "background: color-mix(in srgb, var(--color-status-working) 16%, transparent); color: var(--color-status-working); font-weight: 600", dot("working", 6)
        else:
            st, mark = "color: var(--color-ink-dim)", '<span style="width: 6px; height: 6px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px currentColor"></span>'
        out.append(f'<span style="flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 26px; border-radius: var(--radius-pill); font-size: var(--text-body-sm); {st}">{mark}{s}</span>')
    return f'<div style="display: flex; gap: 4px; padding: 2px; border-radius: var(--radius-pill); background: var(--color-field)">{"".join(out)}</div>'


def bar(parts):
    """parts: list of (tone) per child, merged first."""
    seg = "".join(f'<span style="flex: 1; height: 4px; border-radius: 2px; background: {("var(" + TONES[t] + ")") if t else "var(--color-wash)"}"></span>' for t in parts)
    return f'<div style="display: flex; gap: 3px">{seg}</div>'


PHASE = {"Implementer": ("working", "edit"), "Code-Review": ("result", "eye"), "gemergt": ("success", "check"), "wartet": ("neutral", None),
         "geplant": ("neutral", None), "fehlgeschlagen": ("danger", "x")}


def child(n, title, phase, extra=""):
    tone, icon = PHASE[phase.split(" ")[0]]
    var = TONES[tone]
    bg = "var(--color-wash)" if tone == "neutral" else f"color-mix(in srgb, var({var}) 14%, transparent)"
    p = (f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 8px; border-radius: var(--radius-pill); background: {bg}; '
         f'color: var({var}); font-size: 11.5px; font-weight: 500; white-space: nowrap; flex: none">{ic(icon, 11) if icon else ""}{phase}{extra}</span>')
    done = phase == "gemergt"
    return (f'<div style="display: flex; align-items: center; gap: 10px; min-height: 32px; font-size: var(--text-note); color: {"var(--color-ink-muted)" if done else "var(--color-ink)"}">'
            f'<span style="{MONO}; font-size: 11.5px; color: var(--color-ink-dim); width: 36px; flex: none">#{n}</span>'
            f'<span style="flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</span>{p}</div>')


def test_choice(sel):
    items = (("server", "Testserver"), ("file", "Testnotiz"), ("play", "Video"))
    out = []
    for i, t in items:
        on = t in sel
        st = ("background: var(--color-accent); color: var(--color-ink); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-brand) 40%, transparent)"
              if on else "color: var(--color-ink-dim); box-shadow: inset 0 0 0 1px var(--color-border)")
        out.append(f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 9px; border-radius: var(--radius-pill); font-size: var(--text-body-sm); {st}">'
                   f'{ic("check" if on else i, 12)}{t}</span>')
    return ('<div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap"><span style="font-size: var(--text-body-sm); color: var(--color-ink-dim); margin-right: 2px">Danach</span>'
            + "".join(out) + '</div>')


def actions(items):
    """items: (icon, label, kind)"""
    cells = "".join(f'<span role="button" style="display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 11px; border-radius: var(--radius-md); font-size: var(--text-note); font-weight: 500; white-space: nowrap; '
                    + ("background: var(--color-brand); color: var(--color-on-brand); font-weight: 600" if k == "primary" else
                       "background: var(--color-field); color: var(--color-ink); box-shadow: inset 0 0 0 1px var(--color-border)")
                    + f'">{ic(i, 14)}{t}</span>' for i, t, k in items)
    return (f'<div style="flex: none; display: grid; grid-template-columns: 1fr 1fr; gap: 6px; padding: 12px 20px 16px; '
            f'box-shadow: 0 -1px 0 var(--color-border); background: var(--color-sidebar)">{cells}</div>')


def panel(body, acts):
    return tabs() + f'<div style="flex: 1; min-height: 0; overflow: hidden; display: grid; grid-template-columns: minmax(0, 1fr); align-content: start">{body}</div>' + actions(acts)


# ------------------------------------------------------------- 1 Lauf läuft

def f_run(theme="hollr-next"):
    run = kcard(
        '<div style="display: flex; align-items: center; gap: 8px">'
        f'{pill("läuft", "working", True)}{machine("workr")}<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">Spur 1 · Runde 3</span>'
        f'<span style="flex: 1"></span><span style="font-size: var(--text-body-sm); color: var(--color-ink-dim)">42 Min.</span></div>'
        + round_strip(1)
        + '<div style="display: grid; gap: 6px">'
        + '<div style="display: flex; align-items: center; font-size: var(--text-body-sm); color: var(--color-ink-muted)"><span style="flex: 1">Kinder</span><b style="font-weight: 600; color: var(--color-ink)">4/7 gemergt</b></div>'
        + bar(["success"] * 4 + ["working", "result", None]) + '</div>'
        + '<div style="display: grid; grid-template-columns: minmax(0, 1fr)">'
        + child(421, "Code erzeugen und speichern", "Implementer", " · 6 Min.")
        + child(422, "Code-Eingabe im Kassendialog", "Code-Review")
        + child(425, "Gerät nach Kopplung umbenennen", "wartet", " auf #421")
        + child(418, "Pairing-Tabelle anlegen (Migration)", "gemergt")
        + '<div style="font-size: var(--text-body-sm); color: var(--color-ink-dim); padding: 4px 0 0 46px">+ 3 weitere gemergt</div></div>'
        + test_choice(("Testserver", "Testnotiz"))
        + f'<div style="display: flex; gap: 6px">{btn("Logs", "secondary", "terminal", True)}{btn("Im Laufplan", "ghost", "list", True)}</div>',
        glow=True)
    body = (head("tendr", "TENDR-412-pairing-code")
            + section("Ticket", ticket("TENDR-412", "Story", "Pairing-Code erzeugen und an der Kasse eingeben", "In Arbeit", "Martin Lul", "ML"))
            + section("Sandcastle-Lauf", run)
            + section("Pull Request", f'<div style="font-size: var(--text-note); color: var(--color-ink-dim); padding: 2px 2px 6px">Noch kein PR – kommt nach der Schleife.</div>'))
    acts = (("list", "Im Laufplan zeigen", "secondary"), ("external", "Ticket öffnen", "secondary"),
            ("terminal", "Sitzung im Terminal", "secondary"), ("refresh", "Aktualisieren", "secondary"))
    stream = (user_msg(f'{code("/skill:lul-workr-run-sandcastle")} TENDR-412 · Spur 1', "10:10")
              + '<div style="display: grid; gap: 12px">' + agent_head("omp", "omp", "claude-opus-4-5", "10:52")
              + summary(["38 Schritte", "Runde 3", ok("#418 · #417 · #415 · #420 gemergt")], "42:10 min")
              + working(f'Runde 3: der Planer hat {code("#421")} und {code("#422")} gewählt. #421 baut gerade die Code-Erzeugung, #422 ist im Code-Review. '
                        f'Danach kommt {code("#425")} – es wartet auf #421.',
                        f'Implementer an #421 – schreibt <span style="{MONO}; font-size: 12.5px; color: var(--color-ink)">server/src/pairing.ts</span>', "42:10", "Runde 3", ("4/7", 37))
              + '</div>')
    main = chat_main(stream, composer(working_=True, chips=False), col=600, rail_on=False)
    cr = crumbs("Sandcastle tendr", "--color-hue-cyan", "omp", "TENDR-412 · Lauf")
    return desk("Kontext · Lauf läuft" + (" (hell)" if theme != "hollr-next" else ""), main, panel(body, acts), theme, cr, top_actions("panel-right"), session=None)


# ------------------------------------------------------------- 2 PR im Review, eine Prüfung rot

def f_pr(theme="hollr-next", title="Kontext · PR im Review"):
    pr = pr_card(3809, "TENDR-1106, TENDR-1144: Abweichende Öffnungszeiten und Feiertage", "offen", "sandcastle/tendr-1106-oeffnungszeiten", "main",
                 (12, 11), "ausstehend", 412, 88, 23, fails=[("e2e · playwright (chromium)", "4:12 min")])
    tickets = (ticket("TENDR-1106", "Story", "Abweichende Öffnungszeiten pro Standort", "Testing", "Martin Lul", "ML")
               + '<div style="padding: 6px 2px 0">' + ticket("TENDR-1144", "Story", "Feiertage im Kalender sperren", "Testing", "", "", compact=True) + '</div>')
    run = ('<div style="display: grid; gap: 10px">'
           '<div style="display: flex; align-items: center; gap: 8px">'
           f'{pill("fertig", "success")}{machine("workr")}<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">Spur 2 · 3 Runden</span>'
           f'<span style="flex: 1"></span><span style="font-size: var(--text-body-sm); color: var(--color-ink-dim)">heute 09:48</span></div>'
           + '<div style="display: grid; gap: 6px"><div style="display: flex; font-size: var(--text-body-sm); color: var(--color-ink-muted)"><span style="flex: 1">Kinder</span>'
             '<b style="font-weight: 600; color: var(--color-ink)">5/5 gemergt</b></div>' + bar(["success"] * 5) + '</div>'
           + test_choice(("Testserver", "Testnotiz"))
           + f'<div style="display: flex; gap: 6px">{btn("Logs", "secondary", "terminal", True)}</div></div>')
    srv = ('<div style="display: flex; align-items: center; gap: 10px; min-height: 40px; padding: 0 12px; border-radius: var(--radius-row); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
           f'{dot("live", 7, True)}<span style="flex: 1; min-width: 0; display: grid"><span style="{MONO}; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">tendr-pr-3809.workr.dev</span>'
           f'<span style="font-size: 11px; color: var(--color-ink-dim)">läuft seit 09:52 · Testnotiz in JIRA</span></span>{ext("Öffnen")}</div>')
    body = (head("tendr", "PR 3809")
            + section("Pull Request", pr)
            + section("Tickets · 2", tickets)
            + section("Testserver", srv)
            + section("Sandcastle-Lauf", run))
    acts = (("external", "PR öffnen", "primary"), ("external", "Ticket öffnen", "secondary"),
            ("list", "Im Laufplan zeigen", "secondary"), ("terminal", "Sitzung im Terminal", "secondary"))
    stream = ('<div style="display: grid; gap: 12px">' + agent_head("omp", "omp", "claude-opus-4-5", "09:48")
              + summary(["112 Schritte", "23 Dateien", ok("Tests 214/214")], "1:38 h")
              + answer("PR #3809 ist offen", (
                  f'<p style="margin: 0">Alle 5 Kinder von TENDR-1106 und TENDR-1144 sind gemergt. Der PR fasst sie zusammen; der Testserver läuft unter '
                  f'{code("tendr-pr-3809.workr.dev")}, die Testnotiz steht in JIRA.</p>'
                  '<p style="margin: 0; color: var(--color-ink-muted)">CI: die Playwright-Tests in Chromium schlagen fehl – ich schaue mir das an, wenn du willst.</p>'))
              + '</div>'
              + user_msg("Ja, schau dir den e2e-Fehler an.", "10:31"))
    main = chat_main(stream, composer(chips=False), col=600, rail_on=False)
    cr = crumbs("Sandcastle tendr", "--color-hue-cyan", "omp", "PR 3809 · TENDR-1106 TENDR-1144")
    return desk(title, main, panel(body, acts), theme, cr, top_actions("panel-right"), session=None)


# ------------------------------------------------------------- 3 Grill läuft

GRILL_STEPS = ["Ticket gelesen", "Grill", "JIRA-Kommentar", "Spec/ADR-PR", "Entwürfe", "Story & Kinder", "Bericht"]


def f_grill(theme="hollr-next"):
    cur = 2  # 0-based: step 3 runs
    rows = []
    for i, s in enumerate(GRILL_STEPS):
        if i < cur:
            mark, col = ic("check-circle", 14, "var(--color-success)"), "var(--color-ink-muted)"
        elif i == cur:
            mark, col = dot("working", 8, True), "var(--color-ink)"
        else:
            mark, col = f'<span style="{MONO}; font-size: 11px; width: 14px; text-align: center; color: var(--color-ink-dim)">{i + 1}</span>', "var(--color-ink-dim)"
        note = '<span style="font-size: var(--text-body-sm); color: var(--color-status-working)">läuft</span>' if i == cur else ""
        rows.append(f'<div style="display: flex; align-items: center; gap: 10px; min-height: 28px; font-size: var(--text-note); color: {col}; '
                    f'{"font-weight: 600;" if i == cur else ""}"><span style="width: 14px; display: inline-flex; justify-content: center">{mark}</span><span style="flex: 1">{s}</span>{note}</div>')
    grill = kcard(
        '<div style="display: flex; align-items: center; gap: 8px">'
        f'{pill("Grill läuft", "working", True)}{machine("workr")}<span style="flex: 1"></span>'
        f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">Schritt <b style="color: var(--color-ink)">3/7</b></span></div>'
        + bar(["success", "success", "working", None, None, None, None])
        + f'<div style="font-size: var(--text-body-sm); color: var(--color-ink-dim)">Grill-Issue {mono("#3278", 11.5)} · Modus: interaktiv · seit 11:05</div>'
        + f'<div style="display: grid; grid-template-columns: minmax(0, 1fr)">{caption("Schritte")}{"".join(rows)}</div>', glow=True)
    body = (head("tendr", "Grill TENDR-979 · #3278")
            + section("Ticket", ticket("TENDR-979", "Story", "Lieferscheine als PDF an den Fahrer schicken", "Zu erledigen", "Martin Lul", "ML"))
            + section("Grill", grill)
            + section("Pull Request", '<div style="font-size: var(--text-note); color: var(--color-ink-dim); padding: 2px 2px 6px">Der Spec-PR kommt in Schritt 4.</div>'))
    acts = (("list", "Im Laufplan zeigen", "secondary"), ("external", "Ticket öffnen", "secondary"),
            ("terminal", "Sitzung im Terminal", "secondary"), ("external", "Grill-Issue", "secondary"))
    stream = (user_msg(f'{code("/skill:lul-workr-grill-jira-ticket")} TENDR-979', "11:05")
              + '<div style="display: grid; gap: 12px">' + agent_head("omp", "omp", "claude-opus-4-5", "11:19")
              + summary(["21 Schritte", "Ticket + 3 Kommentare gelesen"], "14:02 min", icons=("file", "search"))
              + answer("Frage 4 von 6 · Wer bekommt den Lieferschein?", (
                  '<p style="margin: 0">Heute druckt die Küche den Lieferschein und legt ihn der Kiste bei. Soll das PDF <b>zusätzlich</b> an den Fahrer gehen '
                  '(per SMS-Link) oder <b>statt</b> des Ausdrucks?</p>'
                  '<p style="margin: 0; color: var(--color-ink-muted)">Meine Empfehlung: zusätzlich – Kunden ohne Fahrer-App bekommen weiter Papier.</p>'))
              + '</div>')
    main = chat_main(stream, composer(chips=False), col=600, rail_on=False)
    cr = crumbs("Grill", "--color-hue-orange", "omp", "Grill TENDR-979 · #3278")
    return desk("Kontext · Grill läuft", main, panel(body, acts), theme, cr, top_actions("panel-right"), session=None)


# ------------------------------------------------------------- 4 Plugin nicht verknüpft (degraded)

def f_unlinked():
    note = kcard(
        f'<div style="display: flex; align-items: center; gap: 8px; color: var(--color-ink-muted)">{ic("puzzle", 15)}<b style="font-weight: 600; color: var(--color-ink)">Sandcastle-Plugin nicht verknüpft</b></div>'
        '<div style="font-size: var(--text-note); color: var(--color-ink-muted); line-height: 1.5">Auf <b>mac-mini</b> ist das Plugin nicht eingerichtet – Ticket und PR lassen sich hier nicht laden. '
        'Was die Sitzung selbst weiß, steht unten.</div>'
        f'<div style="display: flex; gap: 6px">{btn("Plugins öffnen", "secondary", "puzzle", True)}</div>')
    known = ('<div style="display: grid; grid-template-columns: minmax(0, 1fr)">'
             + "".join(f'<div style="display: flex; align-items: center; gap: 10px; min-height: 34px; font-size: var(--text-note)">'
                       f'<span style="width: 74px; color: var(--color-ink-dim)">{k}</span><span style="flex: 1; min-width: 0">{v}</span></div>'
                       for k, v in (("Tickets", mono("TENDR-1104", 12)), ("PR", f'{mono("#3663", 12)} {pill("gemergt", "success")}'),
                                    ("Branch", mono("TENDR-1104-oeffnungszeiten", 11.5)), ("Server", f'{machine("mac-mini")}')))
             + '</div>')
    body = head("tendr", "PR 3663", "") + section("Kontext", note) + section("Aus der Sitzung", known)
    acts = (("external", "PR öffnen", "secondary"), ("terminal", "Sitzung im Terminal", "secondary"))
    stream = ('<div style="display: grid; gap: 12px">' + agent_head("omp", "omp", "claude-opus-4-5", "gestern")
              + summary(["64 Schritte", "11 Dateien", ok("gemergt")], "52 min")
              + answer("PR #3663 ist gemergt", '<p style="margin: 0">TENDR-1104 ist in main; der Testserver ist abgebaut.</p>') + '</div>')
    main = chat_main(stream, composer(chips=False), col=600, rail_on=False)
    cr = crumbs("Sandcastle tendr", "--color-hue-cyan", "omp", "PR 3663 · TENDR-1104", "")
    return desk("Kontext · Plugin nicht verknüpft", main, panel(body, acts), "hollr-next", cr, top_actions("panel-right"), session=None)


if __name__ == "__main__":
    write_page("next-session-context", [f_run(), f_pr(), f_grill(), f_pr("hollr-next-light", "Kontext · PR im Review (hell)"), f_unlinked()], "Sitzung mit Kontext")
