import sys
sys.path.insert(0, "/tmp/hollr-next")
from chat_gen import *
from chat_gen2 import *
from chat_gen import MONO, OUT



def ring(pct, size=20, var="--color-brand", label=True):
    deg = int(pct * 3.6)
    inner = size - 6
    t = f'<span style="color: var({var}); font-weight: 600">{pct} %</span>' if label else ""
    return (f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: var(--text-body-sm)">'
            f'<span style="width: {size}px; height: {size}px; border-radius: 50%; flex: none; display: inline-flex; align-items: center; justify-content: center; '
            f'background: conic-gradient(var({var}) {deg}deg, var(--color-border-strong) {deg}deg)">'
            f'<span style="width: {inner}px; height: {inner}px; border-radius: 50%; background: var(--color-elevated)"></span></span>{t}</span>')


def chip(inner, style=""):
    return (f'<span style="display: inline-flex; align-items: center; gap: 7px; height: 30px; padding: 0 12px; border-radius: var(--radius-pill); '
            f'background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border); font-size: var(--text-note); {style}">{inner}</span>')


def bigbtn(text, kind="primary", icon=None, k=None):
    st = {"primary": "background: var(--color-brand); color: var(--color-on-brand); font-weight: 600",
          "secondary": "background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border); font-weight: 500",
          "danger": "background: color-mix(in srgb, var(--color-danger) 12%, transparent); color: var(--color-danger); font-weight: 600",
          "ghost": "color: var(--color-ink-muted); font-weight: 500"}[kind]
    kk = f'<span style="font-size: 11px; opacity: 0.7">{k}</span>' if k else ""
    return (f'<span role="button" style="display: inline-flex; align-items: center; gap: 8px; height: 38px; padding: 0 16px; border-radius: var(--radius-md); '
            f'font-size: var(--text-note); white-space: nowrap; flex: none; {st}">{ic(icon, 15) if icon else ""}{text}{kk}</span>')


# ------------------------------------------------------------- 1 Neue Sitzung

def f_new():
    m = lambda s: f'<span style="{MONO}; font-size: 12px">{s}</span>'
    ctx = ('<div style="display: flex; flex-wrap: wrap; justify-content: center; gap: 8px">'
           + chip('<span style="width: 3px; height: 14px; border-radius: 2px; background: var(--color-hue-cyan)"></span>tendr')
           + chip(f'{ic("branch", 13)}{m("main")}<span style="color: var(--color-ink-dim)">· sauber</span>')
           + chip(f'{ic("server", 13)}workr')
           + chip(f'<span style="color: var(--color-brand)">{ic("link", 13)}</span>TENDR-418 Bestellungen als CSV{ic("x", 12, "var(--color-ink-dim)")}',
                  "box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-brand) 45%, transparent); background: var(--color-accent)")
           + chip(f'{ic("plus", 13)}Kontext', "background: transparent; color: var(--color-ink-muted)") + '</div>')
    agents = ('<span style="display: inline-flex; padding: 3px; gap: 2px; border-radius: var(--radius-pill); background: var(--color-field)">'
              + "".join(f'<span style="display: inline-flex; align-items: center; gap: 7px; height: 30px; padding: 0 12px 0 5px; border-radius: var(--radius-pill); font-size: var(--text-note); font-weight: 550; '
                        + ("background: var(--color-elevated); box-shadow: var(--shadow-card)" if a == "omp" else "color: var(--color-ink-muted)") + f'">{badge(a, 22)}{n}</span>'
                        for a, n in (("omp", "omp"), ("claude", "Claude Code"), ("codex", "Codex"), ("shell", "Terminal")))
              + '</span>')
    comp = composer(chips=False, pct=4)
    sugg = [("zap", "TENDR-418 umsetzen", "Ticket lesen, Plan vorschlagen, dann bauen"),
            ("check-circle", "Tests reparieren", "bun test läuft rot: 2 Fehler seit gestern"),
            ("message", "Review-Kommentare abarbeiten", "PR #212 · 4 offene Kommentare"),
            ("help", "Erklär mir server/orders", "Aufbau, Datenfluss, wo was liegt")]
    cards = ('<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">'
             + "".join(f'<div role="button" style="display: flex; gap: 12px; align-items: flex-start; padding: 14px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
                       f'<span style="width: 30px; height: 30px; border-radius: 9px; flex: none; display: inline-flex; align-items: center; justify-content: center; background: var(--color-accent); color: var(--color-brand)">{ic(i, 15)}</span>'
                       f'<span style="display: grid; gap: 2px"><b style="font-size: var(--text-note); font-weight: 600">{t}</b>{meta(s)}</span></div>' for i, t, s in sugg)
             + '</div>')
    files = [("server/src/orders/export.ts", "neu im Ticket erwähnt", ""), ("server/src/orders/routes.ts", "gestern · omp", "+12 −3"),
             ("web/src/pages/Orders.tsx", "vor 2 Tagen · du", ""), ("server/test/orders.test.ts", "vor 2 Tagen · Codex", "+40")]
    frows = "".join(f'<div style="display: flex; align-items: center; gap: 10px; height: 34px; padding: 0 10px; border-radius: var(--radius-md)">'
                    f'<span style="color: var(--color-ink-dim)">{ic("file", 14)}</span><span style="{MONO}; font-size: 12.5px">{p}</span>'
                    f'<span style="flex: 1"></span>{meta(w)}<span style="{MONO}; font-size: 11.5px; color: var(--color-diff-added); width: 52px; text-align: right">{d}</span></div>' for p, w, d in files)
    main = (
        '<div style="position: absolute; left: 0; right: 0; top: 0; bottom: 0; display: flex; justify-content: center; padding-top: 84px; box-sizing: border-box">'
        '<div style="width: 680px; display: grid; gap: 22px; align-content: start">'
        '<div style="display: grid; justify-items: center; gap: 14px">'
        f'{agents}'
        '<h1 style="margin: 4px 0 0; font-size: var(--text-display); line-height: var(--leading-display); letter-spacing: var(--tracking-display); font-weight: 650; text-align: center">Was bauen wir in tendr?</h1>'
        f'{ctx}</div>'
        f'<div>{comp}</div>'
        f'<div>{caption("Vorschläge zum Start")}{cards}</div>'
        f'<div>{caption("Zuletzt geändert", "alle Dateien ›")}<div style="display: grid">{frows}</div></div>'
        '</div></div>')
    cr = crumbs("tendr", "--color-hue-cyan", "omp", "Neue Sitzung")
    return desktop("Chat · Neue Sitzung", main, crumbs=cr, actions=top_actions(), nav="space", space="tendr", session=None)


# ------------------------------------------------------------- 2 Plan freigeben

def f_plan():
    U = user_msg("Bau TENDR-418: Bestellungen sollen sich als CSV exportieren lassen – mit Datumsfilter.", "10:12")
    steps = [("Export-Funktion", "Bestellungen im Zeitraum laden und als CSV schreiben (Semikolon, UTF-8 mit BOM für Excel)", ["server/src/orders/export.ts"], True),
             ("Route", "GET /orders/export?from=&to= mit Prüfung der Rechte", ["server/src/orders/routes.ts"], False),
             ("Button im Web", "„Als CSV“ neben dem Datumsfilter in der Bestellliste", ["web/src/pages/Orders.tsx"], False),
             ("Tests", "Export, leere Zeiträume, Sonderzeichen in Namen", ["server/test/orders-export.test.ts"], True)]
    fchip = lambda f, new: (f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 8px; border-radius: 6px; background: var(--color-field); {MONO}; font-size: 11.5px; color: var(--color-ink-muted)">'
                            f'{ic("file", 11)}{f}{pill("neu", "success") if new else ""}</span>')
    srows = "".join(
        f'<div style="display: flex; gap: 12px; padding: 8px 0; {"" if i == 0 else "box-shadow: 0 -1px 0 var(--color-border);"}">'
        f'<span style="width: 24px; height: 24px; border-radius: 50%; flex: none; display: inline-flex; align-items: center; justify-content: center; background: var(--color-field); '
        f'{MONO}; font-size: 11.5px; font-weight: 700; color: var(--color-ink-muted)">{i + 1}</span>'
        f'<span style="flex: 1; display: grid; gap: 3px"><span style="display: flex; align-items: center; gap: 10px"><b style="font-size: var(--text-subheading); font-weight: 600">{t}</b>'
        f'<span style="flex: 1"></span>' + "".join(fchip(f, new) for f in fs) + '</span>'
        f'<span style="font-size: var(--text-note); color: var(--color-ink-muted)">{d}</span></span></div>'
        for i, (t, d, fs, new) in enumerate(steps))
    risks = ('<div style="display: grid; gap: 6px; padding: 12px 14px; border-radius: var(--radius-row); background: color-mix(in srgb, var(--color-warning) 8%, transparent)">'
             f'<b style="display: flex; align-items: center; gap: 7px; font-size: var(--text-note); color: var(--color-warning)">{ic("alert", 14)}Risiken</b>'
             '<span style="font-size: var(--text-note); color: var(--color-ink-muted)">· Große Zeiträume (&gt; 50 000 Bestellungen) werden gestreamt, nicht im Speicher gebaut.</span>'
             '<span style="font-size: var(--text-note); color: var(--color-ink-muted)">· Der Export zeigt Kundennamen – nur Rolle <b style="color: var(--color-ink)">Admin</b> darf ihn abrufen.</span></div>')
    toggle = ('<span style="display: inline-flex; align-items: center; gap: 8px; font-size: var(--text-note); color: var(--color-ink-muted)">'
              '<span style="width: 30px; height: 18px; border-radius: 9px; background: var(--color-brand); position: relative; flex: none"><span style="position: absolute; right: 2px; top: 2px; width: 14px; height: 14px; border-radius: 50%; background: white"></span></span>'
              'Danach Änderungen ohne Nachfrage</span>')
    plan = waiting_card("list", "Plan wartet auf Freigabe", (
        '<div style="display: flex; align-items: baseline; gap: 10px"><span style="font-size: var(--text-title); font-weight: 600">CSV-Export für Bestellungen</span>'
        + meta("4 Schritte · 4 Dateien · ca. 15 min") + '</div>'
        + f'<div style="display: grid">{srows}</div>' + risks
        + f'<div style="display: flex; align-items: center; gap: 8px">{bigbtn("Freigeben und bauen", "primary", "check", "⌘⏎")}{bigbtn("Ändern …", "secondary", "edit")}'
        + f'<span style="flex: 1"></span>{toggle}</div>'), meta("seit 1 min"))
    turn = (f'<div style="display: grid; gap: 12px">{agent_head("claude", "Claude Code", "claude-opus-4-5", "10:13", pill("Plan-Modus · 9 Schritte gelesen", "neutral"))}<p style="margin: 0; line-height: 1.6">Ich habe TENDR-418 und die Bestell-Routen gelesen. So würde ich es bauen:</p>'
            f'{plan}</div>')
    top = (f'<div style="display: flex; align-items: center; gap: 8px; font-size: var(--text-body-sm); color: var(--color-status-waiting); font-weight: 600">'
           f'{ic("list", 14)}Antwort ändert den Plan<span style="flex: 1"></span>{btn("Freigeben", "primary", None, True)}</div>')
    comp = composer(agent="claude", top=top, chips=False, pct=14)
    cr = crumbs("tendr", "--color-hue-cyan", "claude", "TENDR-418 CSV-Export")
    return desktop("Chat · Plan freigeben", chat_main(turn, comp, pad=176, top_pad=14), crumbs=cr, actions=top_actions(), nav="space", space="tendr", session=None)


# ------------------------------------------------------------- 3 Subagenten

def lane(agent, kind, title, step, pct, n, t, state, last=None):
    tone = {"working": "--color-status-working", "done": "--color-success", "waiting": "--color-status-waiting"}[state]
    st = {"working": pill("arbeitet", "working", True), "done": pill("fertig ✓", "success"), "waiting": pill("wartet", "waiting", True)}[state]
    ticks = "".join(f'<span style="width: 6px; height: 14px; border-radius: 2px; background: var({tone}); opacity: {0.35 + 0.65 * (i / max(1, n - 1))}"></span>' for i in range(n))
    exp = ""
    if last:
        exp = ('<div style="display: grid; gap: 2px; margin: 8px 0 0 36px; padding: 8px 10px; border-radius: var(--radius-md); background: var(--color-field)">'
               + "".join(f'<div style="display: flex; align-items: center; gap: 8px; height: 24px; font-size: var(--text-body-sm); color: var(--color-ink-muted)">{ic(i, 12)}'
                         f'<b style="width: 36px; color: var(--color-ink); font-weight: 600">{v}</b><span style="{MONO}; font-size: 11.5px">{p}</span></div>' for i, v, p in last)
               + '</div>')
    res = ""
    if state == "done":
        res = ('<div style="margin: 8px 0 0 36px; padding: 10px 12px; border-radius: var(--radius-md); background: color-mix(in srgb, var(--color-success) 8%, transparent); font-size: var(--text-note); line-height: 1.5">'
               f'Kein weiterer Ort erzeugt Codes. {code("createCode()")} wird nur in {code("pairing.ts")} und im Test aufgerufen.'
               f' <span style="color: var(--color-brand)">Ganzes Ergebnis ›</span></div>')
    return (f'<div style="padding: 12px 14px; border-radius: var(--radius-row); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
            f'<div style="display: flex; align-items: center; gap: 12px">{badge(agent, 24)}'
            f'<span style="flex: 1; min-width: 0; display: grid; gap: 1px"><span style="display: flex; align-items: center; gap: 8px"><b style="font-size: var(--text-note); font-weight: 600">{title}</b>'
            f'<span style="{MONO}; font-size: 11px; color: var(--color-ink-dim)">{kind}</span></span>'
            f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{step}</span></span>'
            f'<span style="display: inline-flex; gap: 2px; align-items: center">{ticks}</span>'
            f'<span style="width: 64px; text-align: right">{meta(f"{n} · {t}")}</span>{st}</div>'
            f'<div style="margin: 10px 0 0 36px; height: 4px; border-radius: 2px; background: var(--color-wash); overflow: hidden"><span style="display: block; width: {pct}%; height: 4px; background: var({tone})"></span></div>'
            f'{exp}{res}</div>')


def f_sub():
    U = user_msg("Prüf bitte parallel: wo überall Codes erzeugt werden, ob die iOS-Meldung passt, und lass jemand den Diff reviewen.", "14:20")
    lanes = (lane("omp", "explore", "Codes finden", "Fertig nach 9 Schritten", 100, 9, "0:38", "done")
             + lane("omp", "task", "iOS-Meldung prüfen", 'Liest <span style="font-family: var(--font-mono)">PairView.swift</span> · Simulator-Build läuft', 62, 7, "1:12", "working",
                    last=[("file", "Read", "ios/Sources/Hollr/Pair/PairView.swift"), ("search", "Grep", "code_expired · 2 Treffer"), ("terminal", "Bash", "xcodebuild -scheme Hollr … läuft 0:21")])
             + lane("codex", "review", "Diff reviewen", "Prüft server/src/pairing.ts · 2 Anmerkungen bisher", 40, 5, "0:54", "working"))
    head = ('<div style="display: flex; align-items: center; gap: 10px">'
            f'<span style="color: var(--color-status-working)">{ic("layers", 16)}</span><b style="font-size: var(--text-note); font-weight: 600">3 Subagenten parallel</b>'
            f'{meta("· 2 arbeiten · 1 fertig · 21 Schritte")}<span style="flex: 1"></span>{btn("Alle stoppen", "secondary", "pause", True)}</div>')
    box = (f'<div style="display: grid; gap: 10px; padding: 14px; border-radius: var(--radius-lg); background: color-mix(in srgb, var(--color-status-working) 6%, var(--color-surface)); '
           f'box-shadow: var(--glow-working)">{head}{lanes}'
           f'<div style="font-size: var(--text-body-sm); color: var(--color-ink-dim); padding-left: 2px">omp fasst zusammen, sobald alle fertig sind · Klick auf eine Spur öffnet ihren eigenen Verlauf</div></div>')
    turn = (f'<div style="display: grid; gap: 12px">{agent_head("omp", "omp", "claude-opus-4-5", "14:20")}'
            f'<p style="margin: 0; line-height: 1.6">Ich teile das auf drei Subagenten auf; der Review läuft mit Codex, damit ein zweites Modell draufschaut.</p>{box}</div>')
    comp = composer(working_=True, chips=False, pct=44)
    return desktop("Chat · Subagenten", chat_main(U + turn, comp), crumbs=TENDR_CRUMBS, actions=top_actions(), **TENDR)


# ------------------------------------------------------------- 4 Kontext fast voll

def f_ctx():
    bar = ('<div style="display: flex; height: 10px; border-radius: 5px; overflow: hidden; background: var(--color-wash)">'
           '<span style="width: 34px; background: var(--color-ink-dim)"></span><span style="width: 330px; background: var(--color-brand)"></span>'
           '<span style="width: 150px; background: var(--color-hue-cyan)"></span><span style="width: 90px; background: var(--color-warning)"></span></div>')
    legend = ('<div style="display: flex; gap: 14px; font-size: var(--text-body-sm); color: var(--color-ink-muted)">'
              + "".join(f'<span style="display: inline-flex; align-items: center; gap: 5px"><span style="width: 8px; height: 8px; border-radius: 2px; background: var({v})"></span>{t}</span>'
                        for v, t in (("--color-ink-dim", "System 13k"), ("--color-brand", "Verlauf 102k"), ("--color-hue-cyan", "Dateien 46k"), ("--color-warning", "Testausgaben 23k")))
              + '<span style="flex: 1"></span><span>frei 16k</span></div>')
    keeps = "".join(f'<div style="display: flex; gap: 8px; font-size: var(--text-note); color: var(--color-ink-muted)"><span style="color: var(--color-success)">{ic("check", 14)}</span>{t}</div>'
                    for t in ("Ziel: Pairing-Code läuft nach 10 min ab, iOS zeigt deutsche Meldung", "Geänderte Dateien: pairing.ts, config.ts, PairView.swift + 1 Test",
                              "Offene Punkte: Plan 4/4, Build auf build-01 noch nicht grün"))
    drop = f'<div style="display: flex; gap: 8px; font-size: var(--text-note); color: var(--color-ink-dim)">{ic("x", 14)}Fällt weg: 38 alte Testausgaben, 12 komplett gelesene Dateien</div>'
    card_ = waiting_card("gauge", "Kontext zu 92 % voll", (
        f'<div style="display: flex; align-items: center; gap: 16px">{ring(92, 56, "--color-warning", False)}'
        '<span style="display: grid; gap: 4px"><span style="font-size: var(--text-title); font-weight: 600">Noch etwa 3 Antworten, dann vergisst omp den Anfang</span>'
        '<span style="font-size: var(--text-note); color: var(--color-ink-muted)">184k von 200k Token. Zusammenfassen behält, was zählt, und macht wieder Platz.</span></span></div>'
        + bar + legend
        + '<div style="display: grid; gap: 6px; padding: 12px 14px; border-radius: var(--radius-row); background: var(--color-field)">'
        + '<b style="font-size: var(--text-body-sm); font-weight: 600; color: var(--color-ink-dim); text-transform: uppercase; letter-spacing: 0.6px">Die Zusammenfassung behält</b>' + keeps + drop + '</div>'
        + f'<div style="display: flex; align-items: center; gap: 8px">{bigbtn("Zusammenfassen und weiter", "primary", "sparkles")}{bigbtn("Neue Sitzung mit Zusammenfassung", "secondary", "plus")}'
        + f'<span style="flex: 1"></span>{bigbtn("Später", "ghost")}</div>'), meta("nach Schritt 31"))
    turn = (f'<div style="display: grid; gap: 12px">{agent_head("omp", "omp", "claude-opus-4-5", "16:02")}'
            f'{summary(["31 Schritte", "4 Dateien", ok("Tests 5/5")], "6:20 min")}'
            f'<p style="margin: 0; line-height: 1.6">Die iOS-Meldung ist angepasst und die Tests laufen. Als Nächstes würde ich den Build auf build-01 anstoßen.</p>{card_}</div>')
    comp = composer(chips=False, pct=92).replace(ctx_ring(92), ring(92, 20, "--color-warning"))
    U = user_msg("Okay, dann noch den Build auf build-01 und danach committen.", "16:01")
    return desktop("Chat · Kontext fast voll", chat_main(U + turn, comp), crumbs=TENDR_CRUMBS, actions=top_actions(), **TENDR)


# ------------------------------------------------------------- 5 Fehler

ABORT = '<span style="color: var(--color-danger)">abgebrochen</span>'


def f_err():
    log = ('<div style="border-radius: var(--radius-row); background: var(--color-term-bg); padding: 12px 14px; display: grid; gap: 2px; '
           f'{MONO}; font-size: 12px; line-height: 1.6; color: var(--color-ink-muted)">'
           '<div><span style="color: var(--color-ink-dim)">16:24:51</span> → POST /v1/messages model=claude-opus-4-5 tokens=71 204</div>'
           '<div><span style="color: var(--color-ink-dim)">16:24:58</span> <span style="color: var(--color-danger)">✗ 529 overloaded_error</span>: Overloaded</div>'
           '<div><span style="color: var(--color-ink-dim)">16:25:04</span> retry 1/3 after 6 s … <span style="color: var(--color-danger)">529</span></div>'
           '<div><span style="color: var(--color-ink-dim)">16:25:16</span> retry 2/3 after 12 s … <span style="color: var(--color-danger)">529</span></div>'
           '<div><span style="color: var(--color-ink-dim)">16:25:16</span> omp: turn aborted · state saved to <span style="color: var(--color-ink)">~/.omp/sessions/tendr/412.jsonl</span></div></div>')
    countdown = ('<span style="display: inline-flex; align-items: center; gap: 8px; font-size: var(--text-note); color: var(--color-ink-muted)">'
                 f'{ring(70, 18, "--color-ink-muted", False)}Neuer Versuch in 12 s</span>')
    card_ = ('<div style="display: grid; gap: 14px; padding: 16px; border-radius: var(--radius-lg); '
             'background: color-mix(in srgb, var(--color-danger) 7%, var(--color-surface-raised)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-danger) 30%, transparent)">'
             f'<div style="display: flex; align-items: center; gap: 8px; color: var(--color-danger); font-size: var(--text-note); font-weight: 600">{ic("alert", 16)}Anthropic-API überlastet · Fehler 529'
             f'<span style="flex: 1"></span>{meta("16:25")}</div>'
             '<div style="display: grid; gap: 4px"><span style="font-size: var(--text-title); font-weight: 600">omp konnte den Schritt nicht beenden</span>'
             '<span style="font-size: var(--text-note); color: var(--color-ink-muted); line-height: 1.5">Nichts ist verloren: 6 Schritte und die Änderung an <span style="font-family: var(--font-mono)">PairView.swift</span> sind gespeichert. '
             'Drei Versuche sind fehlgeschlagen – das liegt am Anbieter, nicht an deinem Code.</span></div>'
             f'<div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">{bigbtn("Jetzt erneut versuchen", "primary", "refresh", "⌘R")}'
             f'{bigbtn("Mit gpt-5.1-codex weiter", "secondary", "sparkles")}<span style="flex: 1"></span>{countdown}</div>'
             f'<div style="display: flex; align-items: center; gap: 8px; font-size: var(--text-body-sm); color: var(--color-ink-dim)">{ic("chevron-down", 13)}Log · 5 Zeilen'
             f'<span style="flex: 1"></span><span style="color: var(--color-brand)">Ganzes Log</span>·<span style="color: var(--color-brand)">Kopieren für Bug-Report</span></div>'
             f'{log}</div>')
    turn = (f'<div style="display: grid; gap: 12px">{agent_head("omp", "omp", "claude-opus-4-5", "16:24")}'
            + summary(["6 Schritte", "1 Datei", ABORT], "0:58 min", icons=("file", "search", "edit")) + card_ + '</div>')
    comp = composer(chips=False)
    cr = crumbs("tendr", "--color-hue-cyan", "omp", "TENDR-412 Pairing-Code", pill("Fehler", "danger", True))
    return desktop("Chat · Fehler", chat_main(U2 + turn, comp), crumbs=cr, actions=top_actions(), **TENDR)


# ------------------------------------------------------------- 6 Bild im Verlauf

def phone_shot(w, pins=False):
    s = w / 220
    px = lambda v: f"{int(v * s)}px"
    def pin(n, x, y, bw, bh):
        if not pins:
            return ""
        return (f'<span style="position: absolute; left: {px(x)}; top: {px(y)}; width: {px(bw)}; height: {px(bh)}; border-radius: 6px; box-sizing: border-box; '
                f'box-shadow: 0 0 0 2px var(--color-status-waiting), 0 0 0 5px color-mix(in srgb, var(--color-status-waiting) 25%, transparent)"></span>'
                f'<span style="position: absolute; left: {int((x + bw) * s) - 11}px; top: {int(y * s) - 11}px; width: 22px; height: 22px; border-radius: 50%; background: var(--color-status-waiting); '
                f'color: #1a1200; font-size: 12px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center">{n}</span>')
    return (f'<div style="position: relative; width: {w}px; height: {int(440 * s)}px; flex: none; border-radius: {int(26 * s)}px; background: #0d0e12; '
            f'box-shadow: inset 0 0 0 {max(2, int(5 * s))}px #26282f; overflow: visible">'
            f'<span style="position: absolute; left: {px(80)}; top: {px(12)}; width: {px(60)}; height: {px(14)}; border-radius: 8px; background: #000"></span>'
            f'<span style="position: absolute; left: {px(20)}; top: {px(56)}; width: {px(140)}; height: {px(14)}; border-radius: 4px; background: #e8e9ee; opacity: 0.9"></span>'
            f'<span style="position: absolute; left: {px(20)}; top: {px(80)}; width: {px(170)}; height: {px(7)}; border-radius: 4px; background: #5b5f6b"></span>'
            f'<span style="position: absolute; left: {px(20)}; top: {px(92)}; width: {px(120)}; height: {px(7)}; border-radius: 4px; background: #5b5f6b"></span>'
            + "".join(f'<span style="position: absolute; left: {px(28 + i * 28)}; top: {px(130)}; width: {px(22)}; height: {px(30)}; border-radius: 5px; background: #23252c; '
                      f'color: #e8e9ee; font: 600 {int(13 * s)}px/{px(30)} var(--font-mono); text-align: center">{d}</span>' for i, d in enumerate("4829_3"))
            + f'<span style="position: absolute; left: {px(20)}; top: {px(184)}; width: {px(180)}; height: {px(30)}; border-radius: 8px; background: color-mix(in srgb, #ff6b6b 18%, #15161b); '
            f'color: #ff8a8a; font-size: {max(9, int(10 * s))}px; line-height: {px(30)}; padding-left: {px(10)}; box-sizing: border-box">Pairing failed (401)</span>'
            f'<span style="position: absolute; left: {px(150)}; top: {px(380)}; width: {px(50)}; height: {px(18)}; border-radius: 6px; background: #4f63f0"></span>'
            f'<span style="position: absolute; left: {px(20)}; top: {px(380)}; width: {px(60)}; height: {px(8)}; border-radius: 4px; background: #3a3d46"></span>'
            + pin(1, 14, 178, 192, 42) + pin(2, 144, 374, 62, 30) + pin(3, 22, 124, 176, 42)
            + '</div>')


def f_image():
    img_msg = ('<div style="display: flex; flex-direction: column; align-items: flex-end; gap: 6px">'
               f'<div style="display: flex; gap: 10px; align-items: center">{meta("17:02")}</div>'
               f'<div style="padding: 6px; border-radius: 18px 18px 6px 18px; background: color-mix(in srgb, var(--color-brand) 11%, var(--color-surface-raised)); display: grid; gap: 8px">'
               '<div style="display: flex; gap: 14px; align-items: flex-end">'
               '<div style="display: grid; gap: 6px; padding: 4px 4px 6px 9px; max-width: 300px"><span style="line-height: 1.5">So sieht das Koppeln auf dem iPhone gerade aus. Was stimmt hier nicht?</span>'
               f'{meta("IMG_4821.png · 1179 × 2556 · hineingezogen")}</div>{phone_shot(64)}</div></div></div>')
    notes = [("Fehlertext", "Zeigt den HTTP-Status statt einer Erklärung. Für 410 sollte dort stehen: „Der Code ist abgelaufen – bitte am Mac einen neuen anzeigen lassen.“"),
             ("„Koppeln“-Button", "Nur 30 pt hoch, unter der Mindestgröße von 44 pt; auf dem Gerät schwer zu treffen."),
             ("Code-Felder", "Das fünfte Feld zeigt „_“ – nach dem Einfügen aus der Zwischenablage fehlt eine Ziffer.")]
    legend = "".join(f'<div style="display: flex; gap: 12px; align-items: flex-start">'
                     f'<span style="width: 22px; height: 22px; border-radius: 50%; flex: none; background: var(--color-status-waiting); color: #1a1200; font-size: 12px; font-weight: 700; '
                     f'display: inline-flex; align-items: center; justify-content: center">{i + 1}</span>'
                     f'<span style="display: grid; gap: 2px"><b style="font-size: var(--text-note); font-weight: 600">{t}</b>'
                     f'<span style="font-size: var(--text-note); color: var(--color-ink-muted); line-height: 1.5">{d}</span></span></div>' for i, (t, d) in enumerate(notes))
    annotated = (f'<div style="display: flex; gap: 24px; padding: 18px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
                 f'<div style="padding: 10px">{phone_shot(170, True)}</div>'
                 f'<div style="flex: 1; display: grid; gap: 16px; align-content: start; padding-top: 6px">'
                 f'<div style="display: flex; align-items: center; gap: 8px">{caption("3 Stellen markiert")}</div>{legend}'
                 f'<div style="display: flex; gap: 8px; padding-top: 4px">{btn("Alle drei beheben", "primary", None, True)}{btn("Nur 1", "secondary", None, True)}{btn("", "ghost", "download", True)}</div></div></div>')
    turn = (f'<div style="display: grid; gap: 12px">{agent_head("omp", "omp", "claude-opus-4-5", "17:02")}'
            f'<p style="margin: 0; line-height: 1.6">Drei Dinge fallen auf. Ich habe sie im Screenshot markiert:</p>{annotated}</div>')
    comp = composer(chips=False)
    return desktop("Chat · Bild im Verlauf", chat_main(img_msg + turn, comp), crumbs=TENDR_CRUMBS, actions=top_actions(), **TENDR)



if __name__ == "__main__":
    write_page("next-chat-3", [f_new(), f_plan(), f_sub(), f_ctx(), f_err(), f_image()], "Chat 3")
