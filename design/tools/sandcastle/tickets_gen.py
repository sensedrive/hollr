#!/usr/bin/env python3
"""Generator for the Tickets redesign pages (Recto project hollr-design): pages/sandcastle-tickets.html (desktop) and
pages/sandcastle-tickets-2.html (iPhone). Writes both files; frame roots keep fixed ids so place.py can position them."""
import sys

sys.path.insert(0, "/tmp/hollr-recto")
import sc_gen as G  # noqa: E402

ic, esc, inst = G.ic, G.esc, G.inst
R = "/tmp/hollr-recto/"
SIDEBAR = open(R + "tk_sidebar.html").read()
VIEWHEAD = open(R + "tk_viewhead.html").read()
ISTATUS = open(R + "tk_istatus.html").read()
INAV = open(R + "tk_inav.html").read()
ITABS = open(R + "tk_itabs.html").read()

# ---------------------------------------------------------------- icons (lucide, one path each)
FLAME = "M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"
HAMMER = "m15 12-8.37 8.37a2.12 2.12 0 1 1-3-3L12 9M17.64 15 22 10.64M20.91 11.7l-1.25-1.25a2.4 2.4 0 0 1-.7-1.7V7.86l-2.6-2.6a6 6 0 0 0-4.24-1.76H9l.92.82A6.18 6.18 0 0 1 12 8.4v1.56l2 2h2.47l2.26 1.91"
ROCKET = "M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09zM12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2zM9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"
MERGE = "M18 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM6 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM6 21V9a9 9 0 0 0 9 9"
PR = "M18 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM6 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM13 6h3a2 2 0 0 1 2 2v7M6 9v12"
ALERT = "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3zM12 9v4M12 17h.01"
INFO = "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01"
SEARCH = "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3"
BOOKMARK = "M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"
BOOKPLUS = BOOKMARK + "M12 7v6M9 10h6"
COPY = "M9 9h12v12H9zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"
TRASH = "M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"
FOLD = "m20 17-5-5 5-5M4 17l5-5-5-5"
UNFOLD = "m9 7-5 5 5 5M15 7l5 5-5 5"
PANEL = "M3 3h18v18H3zM15 3v18"
X = G.X
CHECK = G.CHECK
MSG = G.MSG
LINK = G.LINK
PLUS = G.PLUS
CHEVD = G.CHEVD
GRIP = G.GRIP
ARROW_R = G.ARROW_R
HELP = "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"
EYEOFF = "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM3 3l18 18"
REFRESH = G.REFRESH
CLOCK = G.CLOCK

TYPE = {"Story": "🔖", "Bug": "🐞", "Task": "☑", "Epic": "⚡"}

C = {
    "work": "var(--color-status-working)",
    "wait": "var(--color-status-waiting)",
    "ok": "var(--color-success)",
    "bad": "var(--color-danger)",
    "rev": "var(--color-hue-cyan)",
    "blue": "var(--color-hue-blue)",
    "brand": "var(--color-brand)",
    "muted": "var(--color-ink-muted)",
    "dim": "var(--color-ink-dim)",
}


def tint(c, pct):
    return f"color-mix(in srgb, {c} {pct}%, transparent)"


def span(txt, style):
    return f'<span style="{style}">{txt}</span>'


def icon_span(d, s=12, color=None, extra=""):
    col = f"; color: {color}" if color else ""
    return f'<span style="display: inline-flex{col}{extra}">{ic(d, s)}</span>'


# ---------------------------------------------------------------- card atoms

def avatar(initials, size=18):
    return (f'<span title="Bearbeiter" style="display: grid; place-items: center; box-sizing: border-box; width: {size}px; height: {size}px; flex: none; '
            f'border-radius: var(--radius-pill); background: color-mix(in srgb, var(--color-brand) 28%, var(--color-surface-raised)); color: var(--color-ink); '
            f'font-size: 9px; font-weight: 700">{initials}</span>')


def keyline(key, kids=None, typ="Story", who=None, extra="", phone=False):
    k = f'<span style="color: var(--color-ink-dim); font-size: var(--text-caption)">{kids} Kinder</span>' if kids else ""
    ty = f'<span title="{typ}" style="font-size: 11px; line-height: 1">{TYPE[typ]}</span>'
    av = avatar(who) if who else ""
    size = 12 if phone else 11
    return (f'<span class="keyline" style="display: flex; align-items: center; gap: 6px; min-width: 0">{ty}'
            f'<span style="color: var(--color-ink-muted); font: {size}px/1.3 var(--font-mono)">{key}</span>{k}'
            f'<span style="display: inline-flex; align-items: center; gap: 5px; margin-left: auto">{extra}{av}</span></span>')


def title(t, phone=False, done=False):
    col = "var(--color-ink-muted)" if done else "var(--color-ink)"
    fs = "15px" if phone else "var(--text-note)"
    return (f'<span class="title" style="display: block; color: {col}; font-size: {fs}; line-height: 1.35; font-weight: 600">{esc(t)}</span>')


def chips(labels, epic=None):
    if not labels and not epic:
        return ""
    out = "".join(f'<span style="padding: 0 7px; border-radius: var(--radius-pill); background: var(--color-wash); color: var(--color-ink-muted); font-size: var(--text-caption)">{l}</span>' for l in labels)
    if epic:
        out += f'<span style="padding: 0 7px; border-radius: var(--radius-pill); background: {tint(C["work"], 12)}; color: {C["work"]}; font-size: var(--text-caption)">Epic {epic}</span>'
    return f'<span class="labels" style="display: flex; flex-wrap: wrap; gap: 4px">{out}</span>'


def segbar(states, n=None):
    col = {"m": C["ok"], "r": C["rev"], "b": C["work"], "q": "var(--color-border)", "w": C["wait"], "x": C["bad"], "e": "var(--color-wash)"}
    segs = "".join(f'<span style="display: block; flex: 1; height: 4px; border-radius: 2px; background: {col[s]}"></span>' for s in states)
    return f'<span role="img" aria-label="Fortschritt" style="display: flex; gap: 3px">{segs}</span>'


def pill(text, color, icon=None, outline=False, title_=""):
    ico = icon_span(icon, 11) if icon else ""
    bg = "none" if outline else tint(color, 14)
    bd = f"; box-shadow: inset 0 0 0 1px {tint(color, 45)}" if outline else ""
    t = f' title="{title_}"' if title_ else ""
    return (f'<span{t} style="display: inline-flex; align-items: center; gap: 4px; padding: 1px 7px; border-radius: var(--radius-pill); background: {bg}{bd}; '
            f'color: {color}; font-size: var(--text-caption); white-space: nowrap">{ico}{text}</span>')


def pr_pill(n, state, ci=None):
    col = {"open": C["ok"], "draft": C["muted"], "merged": C["work"], "closed": C["muted"]}[state]
    txt = {"open": "offen", "draft": "Entwurf", "merged": "gemergt", "closed": "zu"}[state]
    ci_t = {"success": " · CI ✓", "failure": " · CI ✗", "pending": " · CI …"}.get(ci, "")
    col = C["bad"] if ci == "failure" else col
    return pill(f"#{n} {txt}{ci_t}", col, PR, title_="Pull Request auf GitHub öffnen")


LIVE = {
    "live": (ROCKET, C["ok"], "live"),
    "main": (MERGE, C["ok"], "in main"),
    "partial": (MERGE, C["wait"], "teilweise in main"),
    "notmain": (MERGE, C["dim"], "nicht in main"),
}


def live_pill(kind, version=""):
    d, col, txt = LIVE[kind]
    return pill(f"{txt} {version}".strip(), col, d, outline=True)


def statusline(color, d, label, detail="", right=""):
    det = f'<span style="color: var(--color-ink-muted)">{detail}</span>' if detail else ""
    rt = f'<span style="margin-left: auto; color: var(--color-ink-dim); white-space: nowrap">{right}</span>' if right else ""
    return (f'<span class="state" style="display: flex; align-items: center; gap: 6px; color: {color}; font-size: var(--text-caption); white-space: nowrap">'
            f'{icon_span(d, 12)}<span style="font-weight: 600">{label}</span>{det}{rt}</span>')


def box(d, color, text, bg="var(--color-field)"):
    return (f'<span class="box" style="display: flex; gap: 7px; padding: 6px 8px; border-radius: var(--radius-md); background: {bg}; color: var(--color-ink); '
            f'font-size: var(--text-body-sm); line-height: var(--leading-body-sm)"><span style="display: inline-flex; color: {color}; margin-top: 1px">{ic(d, 13)}</span><span>{text}</span></span>')


def drift_box(lines, more=0, info=False):
    col = C["muted"] if info else C["wait"]
    body = "<br>".join(lines) + (f'<br><span style="color: var(--color-ink-dim)">+ {more} weitere</span>' if more else "")
    bg = "var(--color-wash)" if info else tint(C["wait"], 10)
    return box(INFO if info else ALERT, col, body, bg)


def place_row(n, where, started=False):
    col = C["work"] if started else C["muted"]
    ring = (f"background: {C['work']}; color: var(--color-on-brand); border: 1px solid {C['work']}" if started else
            "background: var(--color-sidebar); color: var(--color-ink-muted); border: 1px solid var(--color-border)")
    return (f'<span class="place" title="Im Laufplan zeigen" style="display: flex; align-items: center; gap: 6px; color: {col}; font-size: var(--text-caption)">'
            f'<span style="display: grid; place-items: center; box-sizing: border-box; width: 16px; height: 16px; flex: none; border-radius: var(--radius-pill); {ring}; '
            f'font-size: 9.5px; font-weight: 700">{n}</span>{where}</span>')


def foot(left, right=""):
    return (f'<span class="foot" style="display: flex; align-items: center; gap: 5px; flex-wrap: wrap"><span style="color: var(--color-ink-muted); font-size: var(--text-caption); margin-right: auto">{left}</span>{right}</span>')


TONE = {
    None: ("var(--color-surface-raised)", "var(--color-border)"),
    "work": (f"color-mix(in srgb, {C['work']} 9%, var(--color-surface-raised))", tint(C["work"], 45)),
    "wait": (f"color-mix(in srgb, {C['wait']} 9%, var(--color-surface-raised))", tint(C["wait"], 55)),
    "drift": ("var(--color-surface-raised)", tint(C["wait"], 50)),
    "bad": ("var(--color-surface-raised)", tint(C["bad"], 50)),
}


def card(key, t, parts=(), kids=None, typ="Story", who=None, labels=(), epic=None, tone=None, grip=True, phone=False, done=False,
         state="", extra="", style="", cls="ticket"):
    bg, bd = TONE[tone]
    g = G.grip() if grip else ""
    pad = "11px 12px" if phone else "9px 10px"
    body = "".join([state, keyline(key, kids, typ, who, extra, phone), title(t, phone, done), chips(labels, epic), *parts])
    return (f'<article class="{cls}" style="display: flex; gap: 8px; box-sizing: border-box; width: 100%; padding: {pad}; border-radius: var(--radius-row); '
            f'background: {bg}; border: 1px solid {bd}{style}">{g}'
            f'<span style="display: flex; flex-direction: column; gap: 5px; flex: 1; min-width: 0">{body}</span></article>')


# ---------------------------------------------------------------- card variants (one place, used by every frame)

def v_plain(key="TENDR-427", t="Kopplung per NFC", **kw):
    return card(key, t, labels=kw.pop("labels", ("kasse",)), **kw)


def v_bug(**kw):
    return card("TENDR-430", "Kasse friert nach falschem Code ein", typ="Bug", who="PM", labels=("kasse",), **kw)


def v_grill_run(**kw):
    st = statusline(C["work"], FLAME, "Wird gegrillt", "", "3/7")
    return card("TENDR-424", "Kassen-Sperre bei falschem Code", [segbar("mmbeeee"), foot("Spec/ADR-PR · workr")], who="MF", tone="work", state=st, **kw)


def v_grill_wait(**kw):
    st = statusline(C["wait"], FLAME, "Grill wartet auf dich", "", "2/7")
    return card("TENDR-425", "Offline-Kopplung", [segbar("mweeeee"), box(MSG, C["wait"], "Frage an #475: Wie lange puffert die Kasse offline?")], who="PM",
                tone="wait", state=st, **kw)


def v_grill_start(**kw):
    st = statusline(C["work"], FLAME, "Grill startet …", "", "workr")
    return card("TENDR-426", "Gerätetyp-Icons in der Geräteliste", tone="work", state=st, **kw)


def v_ready(**kw):
    ok = f'<span title="gegrillt" style="display: inline-flex; color: {C["ok"]}">{ic(CHECK, 13, 2.4)}</span>'
    return card("TENDR-415", "QR-Code im Kopplungsdialog anzeigen", [segbar("qqqq"), foot("0/4 gemergt · bereit")], kids=4,
                labels=("kasse",), extra=ok, **kw)


def v_planned(key="TENDR-413", t="Admin: Pairing-Code zurücksetzen", n=2, where="eingeplant auf workr", kids=3, labels=("admin",), **kw):
    return card(key, t, [segbar("q" * kids), place_row(n, where)], kids=kids, labels=labels, **kw)


def v_build(**kw):
    st = statusline(C["work"], HAMMER, "Wird gebaut", "", "8 Min.")
    return card("TENDR-419", "Klare Fehlermeldung bei abgelaufenem Code", [segbar("mbq"), foot("1/3 gemergt · workr", pill("🔨 #446", C["work"]))], who="MF",
                tone="work", state=st, **kw)


def v_review(**kw):
    st = statusline(C["work"], HAMMER, "Wird gebaut", "", "42 Min.")
    return card("TENDR-412", "Pairing-Code erzeugen und an der Kasse eingeben", [segbar("mmmmrbq"), foot("4/7 gemergt · workr", pill("🔍 Review", C["rev"]) + pr_pill(480, "open", "success"))],
                who="MF", labels=("kasse",), tone="work", state=st, **kw)


def v_run_wait(**kw):
    st = statusline(C["wait"], MSG, "Wartet auf dich", "", "6 Min.")
    return card("TENDR-409", "Bestellübersicht nach Status filtern", [segbar("mmrbq"), box(MSG, C["wait"], "Frage an #431: Filter in der URL merken oder pro Gerät speichern?"), foot("2/5 gemergt · mac-mini")],
                who="PM", labels=("admin",), tone="wait", state=st, **kw)


def v_failed(**kw):
    st = statusline(C["bad"], X, "Fehlgeschlagen", "", "#444")
    return card("TENDR-414", "Rate-Limit für die Code-Eingabe", [segbar("mx"), foot("1/2 gemergt", pr_pill(479, "open", "failure"))], labels=("kasse", "backend"),
                tone="bad", state=st, **kw)


def v_drift(**kw):
    return card("TENDR-410", "Kassenbon nach der Kopplung drucken",
                [segbar("mm"), foot("2/2 gemergt", pr_pill(476, "merged") + live_pill("main")), drift_box(["JIRA hinkt: alle Kinder gemergt, noch In Arbeit"])],
                kids=2, labels=("kasse",), tone="drift", **kw)


def v_testing(**kw):
    return card("TENDR-405", "Gerätewechsel ohne neue Kopplung", [segbar("mmm"), foot("3/3 gemergt", pr_pill(470, "merged") + live_pill("main"))], kids=3, who="MF", **kw)


def v_live(**kw):
    return card("TENDR-401", "Kassen-ID im Bon-Kopf", [foot("1/1 gemergt", live_pill("live", "v2.4.0"))], done=True, **kw)


def v_done_notmain(**kw):
    return card("TENDR-399", "Kopplung im Admin zurückziehen", [foot("0/1 gemergt", pr_pill(453, "open", "failure") + live_pill("notmain")),
                                                               drift_box(["In JIRA Done, aber nicht in main – PR #453 ist offen"], info=True)],
                labels=("admin",), done=True, **kw)


def v_partlive(**kw):
    return card("TENDR-397", "Kopplung über mehrere Filialen", [foot("3/4 gemergt", live_pill("partial")),
                                                                   drift_box(["Live seit v2.4.0 – JIRA steht noch auf In Arbeit"], info=True)], done=False, **kw)


# ---------------------------------------------------------------- columns

DOT = {"new": "box-shadow: inset 0 0 0 1.5px var(--color-ink-dim)", "prog": f"background: {C['blue']}", "done": f"background: {C['ok']}", "grill": f"background: {C['wait']}"}


def icon_btn(d, label, size=22, color="var(--color-ink-dim)", extra=""):
    return (f'<button aria-label="{label}" title="{label}" style="display: grid; place-items: center; box-sizing: border-box; width: {size}px; height: {size}px; flex: none; '
            f'padding: 0; border: 0; border-radius: var(--radius-sm); background: none; color: {color}{extra}">{ic(d, 14)}</button>')


def column(name, count, items, kind="new", drop=None, empty=False, hint=None, show_fold=False):
    border = "1px solid var(--color-brand)" if drop else "1px solid var(--color-border)"
    shadow = "; box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-brand) 22%, transparent)" if drop else ""
    fold = icon_btn(FOLD, f"{name} einklappen", extra="; margin-left: auto" + ("" if show_fold else "; opacity: 0"))
    lis = ""
    if drop:
        lis += (f'<li style="display: flex"><div class="drop" style="display: flex; align-items: center; justify-content: center; gap: 6px; box-sizing: border-box; width: 100%; '
                f'padding: 12px 10px; border-radius: var(--radius-row); border: 2px dashed var(--color-brand); background: {tint(C["brand"], 8)}; color: var(--color-brand); '
                f'font-size: var(--text-body-sm); font-weight: 600">{icon_span(G.ARROW_D, 14)}{drop}</div></li>')
    if empty:
        lis += ('<li style="display: flex"><div class="empty" style="display: flex; flex-direction: column; align-items: center; gap: 3px; box-sizing: border-box; width: 100%; '
                'padding: 18px 10px; border-radius: var(--radius-row); border: 1px dashed var(--color-border); text-align: center">'
                '<span style="color: var(--color-ink-muted); font-size: var(--text-note)">Keine Tickets</span>'
                '<span style="color: var(--color-ink-dim); font-size: var(--text-caption)">Hierher ziehen setzt den Status</span></div></li>')
    lis += "".join(f'<li style="display: flex">{c}</li>' for c in items)
    sub = (f'<span style="color: var(--color-ink-dim); font-size: var(--text-caption); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{hint}</span>' if hint else "")
    return f'''<section class="column" aria-label="{name}" style="display: flex; flex-direction: column; box-sizing: border-box; flex: 1 0 0; min-width: 0; min-height: 0; border: {border}; border-radius: var(--radius-lg); background: var(--color-sidebar){shadow}">
        <header style="display: flex; flex-direction: column; gap: 1px; padding: 9px 6px 8px 12px; border-bottom: 1px solid var(--color-border)">
          <span style="display: flex; align-items: center; gap: 7px; min-height: 22px"><span style="display: block; width: 8px; height: 8px; flex: none; border-radius: var(--radius-pill); {DOT[kind]}"></span><b style="font-size: var(--text-note); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{name}</b><span style="color: var(--color-ink-dim); font-size: var(--text-caption); font-variant-numeric: tabular-nums">{count}</span>{fold}</span>
          {sub}
        </header>
        <ul class="list" style="display: flex; flex-direction: column; gap: 6px; flex: 1; min-height: 0; margin: 0; padding: 8px; list-style: none; overflow: hidden">
          {lis}
        </ul>
      </section>'''


def rail(name, count, kind):
    return (f'<section class="column folded" aria-label="{name}, eingeklappt" title="{name} – klicken zum Aufklappen" style="display: flex; flex-direction: column; align-items: center; gap: 10px; '
            f'box-sizing: border-box; width: 40px; flex: none; padding: 8px 0; border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-sidebar)">'
            f'{icon_btn(UNFOLD, f"{name} aufklappen")}'
            f'<span style="min-width: 22px; padding: 1px 5px; box-sizing: border-box; border-radius: var(--radius-pill); background: var(--color-surface-raised); text-align: center; '
            f'font-size: var(--text-caption); font-weight: 600; font-variant-numeric: tabular-nums">{count}</span>'
            f'<span style="display: block; width: 8px; height: 8px; flex: none; border-radius: var(--radius-pill); {DOT[kind]}"></span>'
            f'<b style="writing-mode: vertical-rl; font-size: var(--text-note); white-space: nowrap">{name}</b></section>')


# ---------------------------------------------------------------- head and filter bar

def topbar(drift=1):
    t = G.topbar(waiting=1, running=2)
    # Tickets selected: swap the selected style from „Laufplan“ to „Tickets“
    on = 'aria-checked="true" style="border: 0; font-family: var(--font-body); font-size: var(--text-body-sm); line-height: var(--leading-body-sm); padding: 3px 10px; border-radius: var(--radius-sm); background: var(--color-field); color: var(--color-ink); box-shadow: 0 0 0 1px var(--color-border)"'
    off = 'aria-checked="false" style="border: 0; font-family: var(--font-body); font-size: var(--text-body-sm); line-height: var(--leading-body-sm); padding: 3px 10px; border-radius: var(--radius-sm); background: none; color: var(--color-ink-muted)"'
    assert on in t and off in t
    t = t.replace(on, "@@ON@@", 1).replace(off, on, 1).replace("@@ON@@", off, 1)
    dr = (f'<button class="drift-chip" title="Nur Tickets mit Abweichungen zeigen (drift:)" style="display: inline-flex; align-items: center; gap: 4px; padding: 1px 8px; '
          f'border: 0; border-radius: var(--radius-pill); background: none; box-shadow: inset 0 0 0 1px {tint(C["wait"], 50)}; color: {C["wait"]}; font-family: var(--font-body); '
          f'font-size: var(--text-caption); line-height: var(--leading-caption)">{icon_span(ALERT, 11)}{drift} Abweichung</button>') if drift else ""
    guard = ('<button title="Wächter: gleicht JIRA und GitHub regelmäßig ab" style="display: inline-flex; align-items: center; gap: 6px; padding: 1px 9px; border: 1px solid var(--color-border); '
             'border-radius: var(--radius-pill); background: none; color: var(--color-ink-muted); font-family: var(--font-body); font-size: var(--text-caption); line-height: var(--leading-caption)">'
             '<span style="display: block; width: 7px; height: 7px; border-radius: var(--radius-pill); background: var(--color-ink-dim)"></span>Wächter aus</button>')
    marker = '<button data-recto-instance="default/icon-button"'
    i = t.rindex(marker)
    return t[:i] + dr + "\n      " + guard + "\n      " + t[i:]


def qchip(text, on=False, off=False, count=None, title_=""):
    st = ("background: var(--color-accent); color: var(--color-ink)" if on else
          "background: none; color: var(--color-ink-dim); text-decoration: line-through; box-shadow: inset 0 0 0 1px var(--color-border)" if off else
          "background: var(--color-wash); color: var(--color-ink-muted)")
    cnt = f'<span style="color: var(--color-ink-dim); font-variant-numeric: tabular-nums">{count}</span>' if count is not None else ""
    t = f' title="{title_}"' if title_ else ""
    return (f'<button{t} style="display: inline-flex; align-items: center; gap: 5px; flex: none; padding: 2px 9px; border: 0; border-radius: var(--radius-pill); {st}; '
            f'font-family: var(--font-body); font-size: var(--text-body-sm); line-height: var(--leading-body-sm); white-space: nowrap">{text}{cnt}</button>')


def fchip(text, kind="label", off=False):
    col = {"label": C["brand"], "assignee": C["ok"], "nolabel": C["bad"], "type": C["muted"], "drift": C["wait"], "text": C["muted"]}[kind]
    neg = text.startswith("-")
    body = (f'<span style="color: {C["bad"]}; font-weight: 700">-</span>{text[1:]}' if neg else text)
    st = (f"background: none; box-shadow: inset 0 0 0 1px var(--color-ink-dim); color: var(--color-ink-dim); text-decoration: line-through" if off else
          f"background: {tint(col, 16)}; color: var(--color-ink)")
    return (f'<span class="qf-chip" style="display: inline-flex; align-items: center; gap: 3px; flex: none; padding: 1px 4px 1px 8px; border-radius: var(--radius-sm); {st}; '
            f'font: 12px/1.5 var(--font-mono); white-space: nowrap">{body}<span aria-label="entfernen" style="display: inline-flex; color: var(--color-ink-dim); padding: 0 2px">{ic(X, 11)}</span></span>')


def kbd(k):
    return (f'<kbd style="flex: none; padding: 0 6px; border-radius: var(--radius-sm); box-shadow: inset 0 0 0 1px var(--color-border); color: var(--color-ink-dim); '
            f'font: 11px/18px var(--font-mono)">{k}</kbd>')


def search(chips_html="", typed="", focus=False, phone=False, clear=False):
    border = "var(--color-brand)" if focus else "var(--color-border)"
    ph = ("" if chips_html or typed else
          '<span style="color: var(--color-ink-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">'
          + ("Filtern …" if phone else 'Filtern … <span style="font-family: var(--font-mono); font-size: 12px">l:label  @person  t:Typ  #nr</span>') + "</span>")
    ty = f'<span style="color: var(--color-ink); font-family: var(--font-mono); font-size: 12px">{typed}</span><span style="display: block; width: 1px; height: 16px; background: var(--color-brand)"></span>' if typed else ""
    right = (icon_btn(X, "Filter leeren", 20) if clear else "") + ("" if phone or focus else kbd("/")) + icon_btn(HELP, "Filtersyntax", 20)
    return (f'<div class="qf-box" style="display: flex; flex-wrap: wrap; align-items: center; gap: 5px; box-sizing: border-box; flex: 1; min-width: 0; min-height: 32px; padding: 4px 6px 4px 9px; '
            f'border: 1px solid {border}; border-radius: var(--radius-md); background: var(--color-field); font-size: var(--text-note)">'
            f'{icon_span(SEARCH, 14, "var(--color-ink-dim)")}{chips_html}{ty}{ph}<span style="flex: 1"></span>{right}</div>')


def button(label, icon=None, variant="secondary", disabled=False, title_="", phone=False, chev=False):
    st = {"secondary": "background: var(--color-surface-raised); border: 1px solid var(--color-border); color: var(--color-ink)",
          "ghost": "background: none; border: 1px solid transparent; color: var(--color-ink-muted)",
          "primary": "background: var(--color-brand); border: 1px solid var(--color-brand); color: var(--color-on-brand); font-weight: 600"}[variant]
    if disabled:
        st += "; opacity: 0.45"
    ico = icon_span(icon, 14) if icon else ""
    ch = icon_span(CHEVD, 12, "var(--color-ink-dim)") if chev else ""
    t = f' title="{title_}"' if title_ else ""
    dis = " disabled" if disabled else ""
    h = "36px" if phone else "32px"
    pad = "0 10px" if label else "0"
    w = "" if label else f"; width: {h}; justify-content: center"
    return (f'<button{t}{dis} style="display: inline-flex; align-items: center; gap: 6px; box-sizing: border-box; height: {h}; padding: {pad}{w}; flex: none; border-radius: var(--radius-md); {st}; '
            f'font-family: var(--font-body); font-size: var(--text-note); white-space: nowrap">{ico}{label}{ch}</button>')


def filterbar(chips_html="", typed="", focus=False, count="22 Tickets", quick_on=(), menu_open=False, clear=False):
    menu_style = "; border-color: var(--color-brand)" if menu_open else ""
    fb = button("Filter", BOOKMARK, chev=True, title_="Gespeicherte Filter")
    if menu_open:
        fb = fb.replace("border: 1px solid var(--color-border)", "border: 1px solid var(--color-brand)", 1)
    q = [
        '<span style="color: var(--color-ink-dim); font-size: var(--text-caption); letter-spacing: var(--tracking-caption); text-transform: uppercase">Typ</span>',
        qchip("Alle", on="types" not in quick_on),
        qchip("🔖 Story", count=21, on="story" in quick_on),
        qchip("🐞 Bug", count=1, off="bug" in quick_on),
        '<span aria-hidden="true" style="display: block; width: 1px; height: 16px; flex: none; margin: 0 4px; background: var(--color-border)"></span>',
        qchip(f'{icon_span(ALERT, 11, C["wait"])}Abweichung', title_="drift:"),
        qchip("kasse", on="kasse" in quick_on), qchip("admin"), qchip("backend"), qchip("@martin", on="martin" in quick_on), qchip("@patrick"),
    ]
    return f'''<div class="qf" style="display: flex; flex-direction: column; gap: 8px; padding: 10px 14px 0; flex: none">
      <div style="display: flex; align-items: center; gap: 8px">
        {search(chips_html, typed, focus, clear=clear)}
        {fb}
        {button("JIRA-Link", LINK, "ghost", title_="JQL mit den JIRA-Schlüsseln aller sichtbaren Tickets kopieren")}
        {button("Neues Ticket", PLUS, "primary", disabled=True, title_="kommt noch")}
      </div>
      <div class="qf-quick" style="display: flex; align-items: center; gap: 5px; white-space: nowrap; overflow: hidden">
        {"".join(q)}
        <span style="flex: 1"></span>
        <span style="color: var(--color-ink-dim); font-size: var(--text-caption); font-variant-numeric: tabular-nums">{count}</span>
      </div>
    </div>'''


# ---------------------------------------------------------------- frames

def board(cols):
    return f'''<div class="board" style="display: flex; gap: 10px; flex: 1; min-height: 0; padding: 10px 14px 14px; overflow: hidden">
      {"".join(cols)}
    </div>'''


def desktop(title_, fid, body, overlay="", light=False):
    ds = ' data-design-system="hollr-light"' if light else ""
    return f'''<main data-artboard="{title_}"{ds} data-node-id="{fid}" style="position: relative; display: flex; box-sizing: border-box; width: 1280px; height: 820px; overflow: hidden; background: var(--color-surface)">
{SIDEBAR}
  <section class="view" style="display: flex; flex-direction: column; flex: 1; min-width: 0; min-height: 0; overflow: hidden">
{VIEWHEAD}
    <div class="sandcastle" style="display: flex; flex-direction: column; flex: 1; min-height: 0; background: var(--color-surface)">
    {topbar()}
    {body}
    </div>
  </section>
  {overlay}
</main>'''


def overview_cols(drag=False):
    if drag:
        return [
            rail("Backlog", 3, "new"),
            column("Zu grillen", 3, [v_grill_run(), v_grill_wait(), v_grill_start()], "grill"),
            column("Selected for Development", 5, [v_planned(), v_planned("TENDR-414", "Rate-Limit für die Code-Eingabe", labels=("kasse", "backend"), kids=2),
                                                   v_planned("TENDR-416", "Bestellungen als CSV exportieren", where="eingeplant auf mac-mini"), v_ready()], "new"),
            column("In Arbeit", 3, [v_review(),
                                    '<div class="placeholder" aria-label="Hier lag TENDR-410" style="box-sizing: border-box; width: 100%; height: 150px; border-radius: var(--radius-row); border: 1px dashed var(--color-border); background: var(--color-wash)"></div>',
                                    v_run_wait()], "prog"),
            column("Testing", 1, [v_testing()], "prog", drop="Status wird „Testing“"),
            rail("Done", 3, "done"),
        ]
    return [
        rail("Backlog", 3, "new"),
        column("Zu grillen", 3, [v_grill_run(), v_grill_wait(), v_grill_start()], "grill", show_fold=True),
        column("Selected for Development", 5, [v_planned(), v_planned("TENDR-414", "Rate-Limit für die Code-Eingabe", labels=("kasse", "backend"), kids=2),
                                               v_planned("TENDR-416", "Bestellungen als CSV exportieren", where="eingeplant auf mac-mini"), v_ready()], "new"),
        column("In Arbeit", 3, [v_review(), v_drift(), v_run_wait()], "prog"),
        column("Testing", 1, [v_testing()], "prog"),
        rail("Done", 3, "done"),
    ]


def f_overview(fid, light=False):
    name = "Tickets · Hell" if light else "Tickets · Übersicht"
    return desktop(name, fid, filterbar() + board(overview_cols()), light=light)


def pop(rows, x, y, w=300, title_=""):
    t = f'<header style="display: flex; flex-direction: column; gap: 2px; padding: 2px 4px 4px">{title_}</header>' if title_ else ""
    return (f'<div class="pop" role="menu" style="position: absolute; left: {x}px; top: {y}px; display: flex; flex-direction: column; gap: 2px; box-sizing: border-box; width: {w}px; '
            f'padding: 8px; border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-sidebar); box-shadow: var(--shadow-menu)">{t}{rows}</div>')


def mrow(d, label, right="", danger=False, disabled=False, on=False, sub="", actions=""):
    col = C["bad"] if danger else "var(--color-ink)"
    bg = "var(--color-surface-raised)" if on else "none"
    op = "; opacity: 0.45" if disabled else ""
    r = f'<span style="color: var(--color-ink-dim); font-size: var(--text-body-sm); white-space: nowrap">{right}</span>' if right else ""
    lab = (f'<span style="display: flex; flex-direction: column; flex: 1; min-width: 0"><span>{label}</span>'
           f'<span style="color: var(--color-ink-dim); font: 11px/1.4 var(--font-mono); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{sub}</span></span>' if sub else
           f'<span style="flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{label}</span>')
    ico = f'<span style="display: inline-flex; color: var(--color-ink-muted)">{ic(d, 14)}</span>' if d else '<span style="display: block; width: 14px; flex: none"></span>'
    return (f'<div role="menuitem" style="display: flex; align-items: center; gap: 10px; padding: 7px 8px; border-radius: var(--radius-md); background: {bg}; color: {col}; '
            f'font-size: var(--text-note){op}">{ico}{lab}{r}{actions}</div>')


def hr():
    return '<hr style="width: 100%; margin: 4px 0; border: 0; border-top: 1px solid var(--color-border)">'


def cap(t):
    return (f'<span style="padding: 4px 8px 2px; color: var(--color-ink-dim); font-size: var(--text-caption); letter-spacing: var(--tracking-caption); text-transform: uppercase">{t}</span>')


def saved_menu(x, y, w=320, phone=False):
    acts = lambda: (icon_btn(COPY, "Kopieren", 24, extra="; color: var(--color-ink-dim)") + icon_btn(TRASH, "Löschen", 24))
    rows = (mrow(BOOKPLUS, "Aktuellen Filter speichern …") + mrow(COPY, "Aktuellen Filter kopieren") + hr() + cap("Gespeichert")
            + mrow(BOOKMARK, "Meine Kasse", sub="l:kasse @martin", on=True, actions=acts())
            + mrow(BOOKMARK, "Ohne Patrick", sub="-(l:patrick-*)", actions=acts())
            + mrow(BOOKMARK, "Done, nicht live", sub="z:Done -live:", actions=acts()))
    return pop(rows, x, y, w)


def f_filter(fid):
    chips_ = fchip("l:kasse") + fchip("@martin", "assignee")
    cols = [
        rail("Backlog", 1, "new"),
        column("Zu grillen", 1, [v_grill_run()], "grill"),
        column("Selected for Development", 1, [v_planned("TENDR-414", "Rate-Limit für die Code-Eingabe", labels=("kasse", "backend"), kids=2)], "new"),
        column("In Arbeit", 1, [v_review()], "prog"),
        column("Testing", 0, [], "prog", empty=True),
        rail("Done", 0, "done"),
    ]
    body = filterbar(chips_, count="4 von 22 Tickets", quick_on=("kasse", "martin"), menu_open=True, clear=True) + board(cols)
    # the Filter button sits right of the field: Hollr sidebar 260 + plugin width 1020 – right padding and the two buttons beside it
    return desktop("Tickets · Filter und gespeicherte Filter", fid, body, saved_menu(1280 - 14 - 118 - 109 - 8 - 320 + 86, 150))


def f_drag(fid):
    ghost = v_drift(style="; border-color: var(--color-brand); box-shadow: var(--shadow-overlay)")
    over = f'<div aria-label="Gezogene Karte" style="position: absolute; left: 1006px; top: 268px; width: 212px">{ghost}</div>'
    return desktop("Tickets · Ziehen zwischen Spalten", fid, filterbar() + board(overview_cols(drag=True)), over)


def f_menu(fid):
    rows = (mrow(PANEL, "Details öffnen") + hr() + cap("Status ändern")
            + mrow(ARROW_R, "Backlog") + mrow(ARROW_R, "Zu grillen", right="Selected for Development")
            + mrow(CHECK, "In Arbeit", right="hier", disabled=True) + mrow(ARROW_R, "Testing") + mrow(ARROW_R, "Done"))
    return desktop("Tickets · Karten-Menü", fid, filterbar() + board(overview_cols()), pop(rows, 978, 330, 270))


def labelled(name, c, w=212):
    return (f'<figure style="display: flex; flex-direction: column; gap: 8px; box-sizing: border-box; width: {w}px; margin: 0">'
            f'<figcaption style="color: var(--color-ink-muted); font-size: var(--text-caption)">{name}</figcaption>{c}</figure>')


def f_sheet(fid):
    groups = [
        ("Neu und Grill", [("Neu (Backlog)", v_plain(labels=("kasse",))), ("Bug mit Bearbeiter", v_bug()), ("Grill startet", v_grill_start()),
                           ("Wird gegrillt", v_grill_run()), ("Grill wartet auf dich", v_grill_wait())]),
        ("Laufplan und Bau", [("Gegrillt, bereit", v_ready()), ("Eingeplant", v_planned()), ("Wird gebaut", v_build()),
                              ("Review, PR offen", v_review()), ("Lauf wartet auf dich", v_run_wait())]),
        ("Fehler, Abweichung, Stand", [("Lauf fehlgeschlagen", v_failed()), ("Abweichung (JIRA hinkt)", v_drift()), ("Testing, in main", v_testing()),
                                       ("Teilweise in main", v_partlive()), ("Done, live", v_live()), ("Done, nicht in main", v_done_notmain())]),
    ]
    rows = ""
    for name, items in groups:
        figs = "".join(labelled(n, c) for n, c in items)
        rows += (f'<section style="display: flex; flex-direction: column; gap: 10px"><h2 style="margin: 0; font-size: var(--text-subheading)">{name}</h2>'
                 f'<div style="display: flex; flex-wrap: wrap; align-items: flex-start; gap: 16px">{figs}</div></section>')
    legend = (
        '<p style="margin: 0; max-width: 1180px; color: var(--color-ink-muted); font-size: var(--text-note); line-height: var(--leading-note)">'
        'Wie die Story-Karten im Laufplan: Schlüssel und Kinder oben, Titel fett, Zustand als farbige Kopfzeile (violett arbeitet, orange wartet auf dich, rot fehlgeschlagen). '
        'Der Kinder-Balken nutzt die Laufplan-Farben (grün gemergt, violett gebaut, türkis Review, grau offen). PR und Stand (live, in main) stehen rechts unten; '
        'eine Abweichung ist ein oranger Kasten, reine Hinweise grau. „Eingeplant“ trägt die Nummer aus der Spur.</p>')
    return f'''<main data-artboard="Tickets · Kartenzustände" data-node-id="{fid}" style="display: flex; flex-direction: column; gap: 22px; box-sizing: border-box; width: 1280px; padding: 28px 32px; background: var(--color-surface)">
  <header style="display: flex; flex-direction: column; gap: 6px"><h1 style="margin: 0; font-size: var(--text-heading)">Ticket-Karten · alle Zustände</h1>{legend}</header>
  {rows}
</main>'''


# ---------------------------------------------------------------- iPhone

def phone_head():
    p = lambda txt, tone: inst("pill", f"tone={tone}", "--text", f"label={txt}")
    sel = inst("select", "size=sm", "--text", "value=tendr")
    seg = (f'<div role="tablist" aria-label="Ansicht" style="display: flex; flex: 1; padding: 2px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface-raised)">'
           + "".join(f'<button role="tab" style="flex: 1; padding: 4px 0; border: 0; border-radius: var(--radius-sm); font-family: var(--font-body); font-size: var(--text-note); '
                     f'{"background: var(--color-field); color: var(--color-ink); box-shadow: 0 0 0 1px var(--color-border)" if t == "Tickets" else "background: none; color: var(--color-ink-muted)"}">{t}</button>'
                     for t in ("Laufplan", "Tickets", "Versionen")) + "</div>")
    dr = (f'<span title="1 Abweichung" style="display: inline-flex; align-items: center; gap: 3px; padding: 1px 7px; border-radius: var(--radius-pill); box-shadow: inset 0 0 0 1px {tint(C["wait"], 50)}; '
          f'color: {C["wait"]}; font-size: var(--text-caption)">{icon_span(ALERT, 11)}1</span>')
    guard = ('<span title="Wächter aus" style="display: grid; place-items: center; box-sizing: border-box; width: 32px; height: 32px; flex: none; border: 1px solid var(--color-border); border-radius: var(--radius-md)">'
             '<span style="display: block; width: 8px; height: 8px; border-radius: var(--radius-pill); background: var(--color-ink-dim)"></span></span>')
    return f'''<div style="display: flex; flex-direction: column; gap: 8px; padding: 2px 16px 8px; flex: none">
      <div style="display: flex; align-items: center; gap: 6px">{sel}<span style="flex: 1"></span>{p("2 laufen", "working")}{p("1 wartet", "waiting")}{dr}</div>
      <div style="display: flex; align-items: center; gap: 8px">{seg}{guard}</div>
    </div>'''


def phone_filter(chips_html="", typed="", focus=False, quick_on=()):
    q = [qchip("Alle", on=True), qchip("🔖 Story", count=21), qchip("🐞 Bug", count=1),
         '<span aria-hidden="true" style="display: block; width: 1px; height: 16px; flex: none; margin: 0 2px; background: var(--color-border)"></span>',
         qchip(f'{icon_span(ALERT, 11, C["wait"])}Abweichung'), qchip("kasse", on="kasse" in quick_on), qchip("admin"), qchip("backend")]
    return f'''<div class="qf" style="display: flex; flex-direction: column; gap: 8px; padding: 2px 16px 0; flex: none">
      <div style="display: flex; align-items: center; gap: 6px">
        {search(chips_html, typed, focus, phone=True)}
        {button("", BOOKMARK, phone=True, title_="Gespeicherte Filter")}
        {button("", LINK, "ghost", phone=True, title_="JIRA-Link kopieren")}
        {button("", PLUS, "primary", disabled=True, phone=True, title_="Neues Ticket – kommt noch")}
      </div>
      <div style="display: flex; align-items: center; gap: 5px; white-space: nowrap; overflow: hidden">{"".join(q)}</div>
    </div>'''


def segtabs(active="Zu grillen"):
    tabs = [("Backlog", 3), ("Zu grillen", 3), ("Selected", 5), ("In Arbeit", 3), ("Testing", 1), ("Done", 3)]
    out = ""
    for name, n in tabs:
        on = name == active
        st = ("background: var(--color-accent); color: var(--color-ink); font-weight: 500" if on else "background: none; color: var(--color-ink-muted)")
        out += (f'<button role="tab" style="display: inline-flex; align-items: center; gap: 5px; flex: none; padding: 5px 11px; border: 0; border-radius: var(--radius-sm); {st}; '
                f'font-family: var(--font-body); font-size: var(--text-note); white-space: nowrap">{name}<span style="color: var(--color-ink-dim); font-variant-numeric: tabular-nums">{n}</span></button>')
    return (f'<div role="tablist" aria-label="Spalte" style="display: flex; gap: 2px; margin: 10px 16px 0; padding: 2px; border: 1px solid var(--color-border); border-radius: var(--radius-md); '
            f'background: var(--color-surface-raised); overflow: hidden; flex: none">{out}</div>')


def phone(title_, fid, body, overlay="", light=False):
    ds = ' data-design-system="hollr-light"' if light else ""
    return f'''<main data-artboard="{title_}"{ds} data-node-id="{fid}" style="position: relative; display: flex; flex-direction: column; box-sizing: border-box; width: 390px; height: 844px; overflow: hidden; background: var(--color-surface)">
{ISTATUS}
{INAV}
  <div class="sandcastle" style="display: flex; flex-direction: column; flex: 1; min-height: 0; border-top: 1px solid var(--color-border); padding-top: 8px">
    {phone_head()}
    {body}
  </div>
{ITABS}
  {overlay}
</main>'''


def plist(cards_):
    lis = "".join(f'<li style="display: flex">{c}</li>' for c in cards_)
    return (f'<ul style="display: flex; flex-direction: column; gap: 8px; flex: 1; min-height: 0; margin: 0; padding: 10px 16px; list-style: none; overflow: hidden">{lis}</ul>')


def f_iboard(fid):
    kw = dict(grip=False, phone=True)
    return phone("iPhone · Tickets", fid, phone_filter() + segtabs("Zu grillen") + plist([v_grill_run(**kw), v_grill_wait(**kw), v_grill_start(**kw)]))


def f_ifilter(fid):
    kw = dict(grip=False, phone=True)
    sugg = pop(
        mrow("", '<span style="font-family: var(--font-mono)">@martin</span>', right="Martin Fink", on=True)
        + mrow("", '<span style="font-family: var(--font-mono)">@max</span>', right="Max Weber")
        + mrow("", '<span style="font-family: var(--font-mono)">@ich</span>', right="du"), 16, 214, 290)
    body = phone_filter(fchip("l:kasse"), typed="@ma", focus=True, quick_on=("kasse",)) + segtabs("Selected") + plist(
        [v_planned("TENDR-414", "Rate-Limit für die Code-Eingabe", labels=("kasse", "backend"), kids=2, **kw), v_ready(**kw)])
    return phone("iPhone · Filter", fid, body, sugg)


def sheet(title_, sub, rows):
    return f'''<div aria-hidden="true" style="position: absolute; inset: 0; background: rgb(0 0 0 / 45%)"></div>
  <div role="dialog" style="position: absolute; left: 0; right: 0; bottom: 0; display: flex; flex-direction: column; gap: 2px; box-sizing: border-box; padding: 8px 16px 34px; border-top: 1px solid var(--color-border); border-radius: 14px 14px 0 0; background: var(--color-sidebar)">
    <span style="display: block; align-self: center; width: 36px; height: 4px; margin-bottom: 8px; border-radius: 2px; background: var(--color-border)"></span>
    <header style="display: flex; flex-direction: column; gap: 2px; padding: 0 4px 8px"><b style="font-size: 17px">{title_}</b><span style="color: var(--color-ink-dim); font-size: var(--text-body-sm)">{sub}</span></header>
    {rows}
  </div>'''


def f_imenu(fid):
    kw = dict(grip=False, phone=True)
    rows = (mrow(PANEL, "Details öffnen") + hr() + cap("Status ändern") + mrow(ARROW_R, "Backlog") + mrow(CHECK, "Zu grillen", right="hier", disabled=True)
            + mrow(ARROW_R, "Selected for Development") + mrow(ARROW_R, "In Arbeit") + mrow(ARROW_R, "Testing") + mrow(ARROW_R, "Done"))
    rows = rows.replace("padding: 7px 8px", "padding: 11px 8px")
    body = phone_filter() + segtabs("Zu grillen") + plist([v_grill_run(**kw), v_grill_wait(**kw), v_grill_start(**kw)])
    return phone("iPhone · Karten-Menü", fid, body, sheet("TENDR-425", "Offline-Kopplung", rows))


def f_isaved(fid):
    kw = dict(grip=False, phone=True)
    rows = (mrow(BOOKPLUS, "Aktuellen Filter speichern …") + mrow(COPY, "Aktuellen Filter kopieren") + hr() + cap("Gespeichert")
            + mrow(BOOKMARK, "Meine Kasse", sub="l:kasse @martin", on=True, actions=icon_btn(COPY, "Kopieren", 32) + icon_btn(TRASH, "Löschen", 32))
            + mrow(BOOKMARK, "Ohne Patrick", sub="-(l:patrick-*)", actions=icon_btn(COPY, "Kopieren", 32) + icon_btn(TRASH, "Löschen", 32)))
    body = phone_filter(fchip("l:kasse") + fchip("@martin", "assignee"), quick_on=("kasse",)) + segtabs("Selected") + plist(
        [v_planned("TENDR-414", "Rate-Limit für die Code-Eingabe", labels=("kasse", "backend"), kids=2, **kw)])
    return phone("iPhone · Gespeicherte Filter", fid, body, sheet("Filter", "l:kasse @martin · 4 von 22 Tickets", rows))


def page(title_, frames):
    return f'''<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<title>{title_}</title>
<link rel="stylesheet" href="../theme.css">
</head>
<body style="margin: 0; font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body); color: var(--color-ink); background: var(--color-surface)">
''' + "\n\n".join(frames) + "\n</body>\n</html>\n"


IDS = {
    "overview": "tkoverv001", "filter": "tkfilter01", "drag": "tkdragcol1", "menu": "tkcardmen1", "sheet": "tkstates01", "light": "tklight001",
    "iboard": "tkiphone01", "ifilter": "tkiphfilt1", "imenu": "tkiphmenu1", "isaved": "tkiphsave1",
}

if __name__ == "__main__":
    P = G.PROJ + "/pages/"
    one = page("Hollr · Sandcastle · Tickets", [f_overview(IDS["overview"]), f_filter(IDS["filter"]), f_drag(IDS["drag"]), f_menu(IDS["menu"]), f_sheet(IDS["sheet"])])
    two = page("Hollr · Sandcastle · Tickets hell und iPhone", [f_overview(IDS["light"], light=True), f_iboard(IDS["iboard"]), f_ifilter(IDS["ifilter"]), f_isaved(IDS["isaved"]), f_imenu(IDS["imenu"])])
    which = sys.argv[1:] or ["1", "2"]
    if "1" in which:
        open(P + "sandcastle-tickets.html", "w").write(one)
    if "2" in which:
        open(P + "sandcastle-tickets-2.html", "w").write(two)
    print(len(one.encode()), len(two.encode()))
