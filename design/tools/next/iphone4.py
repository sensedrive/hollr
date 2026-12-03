"""Hollr Next – iPhone page 4: new session, plan approval, rich notification, Live mini, search results, tools, light question."""
from iphone_gen import *
from iphone3 import toggle


def sheet_head(left, title, right):
    return (f'<div style="display: flex; align-items: center; height: 40px; font-size: 16px; flex: none">'
            f'<span style="color: var(--color-brand); min-width: 90px">{left}</span><b style="flex: 1; text-align: center; font-size: 17px; font-weight: 600">{title}</b>'
            f'<span style="min-width: 90px; display: flex; justify-content: flex-end">{right}</span></div>')


def start_btn(t):
    return (f'<span style="height: 32px; padding: 0 14px; border-radius: var(--radius-pill); background: var(--color-brand); color: var(--color-on-brand); '
            f'font-weight: 600; font-size: var(--text-note); display: inline-flex; align-items: center">{t}</span>')


# ------------------------------------------------------------------ Neue Sitzung

def new_session():
    def agent_card(a, name, desc, sel=False):
        s = "background: var(--color-accent); box-shadow: inset 0 0 0 1.5px var(--color-brand)" if sel else "background: var(--color-field)"
        check = (f'<span style="position: absolute; right: 10px; top: 10px; width: 20px; height: 20px; border-radius: 50%; background: var(--color-brand); color: var(--color-on-brand); '
                 f'display: inline-flex; align-items: center; justify-content: center">{ic("check", 12, stroke=2.5)}</span>') if sel else ""
        return (f'<div style="position: relative; display: grid; gap: 8px; padding: 12px; border-radius: var(--radius-lg); {s}">{check}{badge(a, 32)}'
                f'<span style="display: grid; gap: 1px"><b style="font-size: var(--text-body); font-weight: 600">{name}</b><span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">{desc}</span></span></div>')
    agents = (f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px">'
              + agent_card("omp", "omp", "alle Modelle · Skills", True) + agent_card("claude", "Claude Code", "Anthropic")
              + agent_card("codex", "Codex", "OpenAI") + agent_card("shell", "Terminal", "zsh auf workr") + '</div>')
    space = (f'<div style="display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: var(--radius-row); background: var(--color-field)">'
             f'<span style="width: 32px; height: 32px; border-radius: 10px; background: {wash("--color-hue-purple", 18)}; color: var(--color-hue-purple); display: inline-flex; align-items: center; justify-content: center; font-weight: 700">H</span>'
             f'<span style="flex: 1; display: grid"><b style="font-size: var(--text-body); font-weight: 600">hollr</b><span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">workr · <span style="{MONO}; font-size: 11.5px">main</span></span></span>'
             f'{ic("chevron-down", 16, "var(--color-ink-dim)")}</div>'
             f'<div style="display: flex; align-items: center; gap: 12px; padding: 4px 2px 0"><span style="color: var(--color-ink-muted)">{ic("branch", 16)}</span>'
             f'<span style="flex: 1; display: grid"><span style="font-size: var(--text-note); font-weight: 500">Eigener Worktree</span><span style="{MONO}; font-size: 11.5px; color: var(--color-ink-muted)">wt/limits-leerzustand</span></span>{toggle(True)}</div>')
    models = (f'<div style="display: flex; gap: 6px; flex-wrap: wrap">'
              + "".join(f'<span style="display: inline-flex; align-items: center; height: 30px; padding: 0 11px; border-radius: var(--radius-pill); {MONO}; font-size: 12px; '
                        + ("background: var(--color-accent); color: var(--color-ink); box-shadow: inset 0 0 0 1px var(--color-brand)" if i == 0 else "background: var(--color-field); color: var(--color-ink-muted)")
                        + f'">{m}</span>' for i, m in enumerate(["claude-opus-4-5", "gpt-5.1-codex", "sonnet-4-5"]))
              + f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 30px; padding: 0 10px; border-radius: var(--radius-pill); background: var(--color-field); color: var(--color-ink-muted); font-size: 12px">{ic("zap", 13)}Denken: hoch</span></div>')
    prompt = (f'<div style="display: grid; gap: 10px; padding: 12px 14px; border-radius: var(--radius-lg); background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-brand), 0 0 0 3px var(--color-accent)">'
              '<span style="font-size: var(--text-body); line-height: 1.5">Die Limits-Karten brauchen einen leeren Zustand, wenn ein Server keine Limits meldet. Mit Test.'
              '<span style="display: inline-block; width: 2px; height: 18px; margin-left: 1px; vertical-align: -3px; background: var(--color-brand)"></span></span>'
              f'<div style="display: flex; align-items: center; gap: 10px; color: var(--color-ink-muted)">{ic("paperclip", 17)}{ic("at", 17)}{ic("slash", 16)}<span style="flex: 1"></span>'
              f'<span style="width: 32px; height: 32px; border-radius: 50%; background: {wash("--color-live", 18)}; color: var(--color-live); display: inline-flex; align-items: center; justify-content: center">{ic("mic", 17)}</span></div></div>')
    inner = (sheet_head("Abbrechen", "Neue Sitzung", start_btn("Starten"))
             + f'<div>{caption("Agent")}{agents}</div>'
             + f'<div>{caption("Space")}{space}</div>'
             + f'<div>{caption("Modell")}{models}</div>'
             + f'<div>{caption("Erste Nachricht")}{prompt}</div>')
    return spaces("Neue Sitzung", sheet(inner, 790))


# ------------------------------------------------------------------ Plan freigeben

def plan():
    def step(n, text, files, done=False):
        return (f'<div style="display: flex; gap: 12px; padding: 9px 0">'
                f'<span style="width: 22px; height: 22px; border-radius: 50%; background: var(--color-field); color: var(--color-ink-muted); font-size: 12px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; flex: none">{n}</span>'
                f'<span style="flex: 1; display: grid; gap: 3px"><span style="font-size: var(--text-note); line-height: 1.4; font-weight: 500">{text}</span>'
                f'<span style="{MONO}; font-size: 11px; color: var(--color-ink-dim)">{files}</span></span></div>')
    card_html = (f'<div aria-label="Plan" style="border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card), var(--glow-waiting); padding: 14px 14px 12px; display: grid; gap: 2px">'
                 f'<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px">{ic("list", 16, "var(--color-status-waiting)")}<b style="flex: 1; font-size: var(--text-subheading); font-weight: 600">Plan · 4 Schritte</b>{pill("wartet auf dich", "waiting", True)}</div>'
                 + step(1, "Leeren Zustand in <b style=\"font-weight: 600\">LimitCard</b> – „Keine Limits gemeldet“", "src/dashboard/LimitCard.tsx")
                 + step(2, "useLimits() liefert null statt 0, wenn der Server nichts meldet", "src/hooks/useLimits.ts")
                 + step(3, "Test für Server ohne Limits", "LimitCard.test.tsx")
                 + step(4, "Storybook-Vorlage „leer“ ergänzen", "LimitCard.stories.tsx")
                 + f'<div style="display: flex; gap: 12px; padding: 8px 0 2px; font-size: var(--text-body-sm); color: var(--color-ink-muted)"><span>4 Dateien</span><span>~6 Min</span><span>keine Befehle mit Freigabe</span></div>'
                 + f'<div style="display: flex; gap: 8px; margin-top: 8px">{full_btn("Ändern …", "secondary", "edit", 40)}{full_btn("Freigeben", "primary", "check", 40)}</div>'
                 + '<span style="justify-self: center; margin-top: 6px; font-size: var(--text-note); color: var(--color-danger); font-weight: 500">Verwerfen</span></div>')
    user = ('<div style="align-self: flex-end; max-width: 290px; padding: 10px 14px; border-radius: 18px 18px 6px 18px; background: var(--color-accent); font-size: var(--text-body); line-height: 1.45">'
            'Leerer Zustand für die Limits-Karten. Erst planen, dann bauen.</div>')
    intro = (steps("6 Schritte · 5 Dateien gelesen")
             + '<p style="margin: 0; font-size: var(--text-body); line-height: 1.55">Ich habe mir die Karten und den Hook angesehen. So würde ich vorgehen:</p>')
    inner = (statusbar() + chat_nav("omp", "Limits-Leerzustand", "hollr · Plan-Modus", "waiting")
             + f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: 8px 16px 150px; display: flex; flex-direction: column; gap: 14px">{user}{intro}{card_html}</div>'
             + '<div style="position: absolute; left: 0; bottom: 0; width: 390px; height: 130px; background: linear-gradient(to bottom, transparent, var(--color-surface) 45%)"></div>'
             + composer(placeholder="Nachricht an omp …") + HOME)
    return frame("Chat · Plan freigeben", inner)


# ------------------------------------------------------------------ Benachrichtigung · Antworten

def notif_answer():
    sb = ('<div style="display: flex; align-items: center; justify-content: space-between; height: 54px; padding: 14px 32px 0; box-sizing: border-box; font-size: 16px; font-weight: 600; color: white; flex: none; position: relative">'
          f'<span style="display: inline-flex">{ic("lock", 15)}</span><span style="width: 120px; height: 34px; border-radius: 20px; background: #000; margin-top: -10px"></span>'
          '<span style="display: inline-flex; gap: 6px; align-items: center"><span style="font-size: 12px">●●●</span><span style="width: 25px; height: 12px; border-radius: 3px; box-shadow: inset 0 0 0 1.5px currentColor"></span></span></div>')
    dim = '<div style="position: absolute; left: 0; top: 0; width: 390px; height: 844px; background: rgb(8 9 14 / 62%)"></div>'
    choice = lambda t, d, sel=False: (
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 14px; '
        + ("background: color-mix(in srgb, var(--color-brand) 30%, rgb(255 255 255 / 6%)); box-shadow: inset 0 0 0 1px var(--color-brand)" if sel else "background: rgb(255 255 255 / 9%)")
        + f'"><span style="flex: 1; display: grid"><b style="font-size: 15px; font-weight: 600">{t}</b><span style="font-size: 12px; color: rgb(255 255 255 / 60%)">{d}</span></span>'
        + (f'<span style="color: var(--color-brand)">{ic("check-circle", 18)}</span>' if sel else "") + '</div>')
    card_html = ('<div aria-label="Benachrichtigung · groß" style="position: relative; margin: 34px 12px 0; padding: 14px; border-radius: 26px; background: rgb(32 34 46 / 92%); box-shadow: var(--shadow-overlay); color: white; display: grid; gap: 12px">'
                 f'<div style="display: flex; align-items: center; gap: 10px">{app_icon(34)}<span style="flex: 1; display: grid"><b style="font-size: 15px; font-weight: 600">Claude Code fragt</b>'
                 '<span style="font-size: 12px; color: rgb(255 255 255 / 55%)">hollr › Recto-Export · workr</span></span><span style="font-size: 12px; color: rgb(255 255 255 / 55%)">jetzt</span></div>'
                 '<div style="padding: 10px 12px; border-radius: 14px; background: rgb(0 0 0 / 28%); display: grid; gap: 6px">'
                 '<span style="font-size: 12.5px; line-height: 1.45; color: rgb(255 255 255 / 70%)">Export-Ordner ist fertig vorbereitet. PDF ist kleiner, PNGs lassen sich einzeln in JIRA anhängen.</span>'
                 f'<span style="display: flex; gap: 10px; {MONO}; font-size: 11px; color: rgb(255 255 255 / 50%)"><span>export/frames.ts</span><span style="color: var(--color-success)">+64</span><span style="color: var(--color-danger)">−3</span></span></div>'
                 '<b style="font-size: 17px; line-height: 1.3; font-weight: 600">Einzelne PNGs oder ein PDF?</b>'
                 + choice("Einzelne PNGs", "eine Datei pro Frame, 2×", True) + choice("Ein PDF", "alle Frames in einer Datei") + choice("Beides", "PNGs + PDF")
                 + '<div style="display: flex; align-items: center; gap: 8px; height: 42px; padding: 0 5px 0 14px; border-radius: 21px; background: rgb(255 255 255 / 10%)">'
                 '<span style="flex: 1; font-size: 15px; color: rgb(255 255 255 / 45%)">Antwort …</span>'
                 f'<span style="width: 32px; height: 32px; border-radius: 50%; background: var(--color-brand); color: var(--color-on-brand); display: inline-flex; align-items: center; justify-content: center">{ic("send", 16, stroke=2.2)}</span></div></div>')
    menu_row = lambda icon, t, first=False, tone="white": (
        f'<div style="display: flex; align-items: center; gap: 12px; height: 44px; padding: 0 16px; {"" if first else "box-shadow: inset 0 1px 0 rgb(255 255 255 / 10%);"} color: {tone}; font-size: 15px">'
        f'<span style="flex: 1">{t}</span>{ic(icon, 18)}</div>')
    menu = ('<div aria-label="Aktionen" style="position: relative; margin: 10px 12px 0 120px; border-radius: 16px; background: rgb(40 42 56 / 92%); box-shadow: var(--shadow-menu); overflow: hidden">'
            + menu_row("message", "Chat öffnen", True) + menu_row("clock", "In 1 Std. erinnern") + menu_row("bell", "Sitzung stumm") + '</div>')
    home = '<span style="position: absolute; left: 50%; bottom: 8px; width: 134px; height: 5px; margin-left: -67px; border-radius: 3px; background: white"></span>'
    return frame("Benachrichtigung · Antworten", dim + sb + card_html + menu + home, bg=WALL)


# ------------------------------------------------------------------ Live · Mini

def live_mini():
    bars = [6, 12, 20, 14, 24, 18, 10, 16, 8]
    wave = lambda col: "".join(f'<span style="width: 3px; height: {h}px; border-radius: 2px; background: {col}"></span>' for h in bars)
    island_html = ('<div aria-label="Dynamic Island · Live" style="position: absolute; left: 10px; top: 11px; width: 370px; box-sizing: border-box; padding: 16px 18px; border-radius: 40px; background: #000; color: white; display: grid; gap: 10px; box-shadow: 0 16px 34px rgb(0 0 0 / 50%)">'
                   '<div style="display: flex; align-items: center; gap: 12px">'
                   '<span style="width: 40px; height: 40px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--color-live) 60%, white), var(--color-live) 65%); box-shadow: 0 0 18px color-mix(in srgb, var(--color-live) 60%, transparent); flex: none"></span>'
                   '<span style="flex: 1; display: grid"><b style="font-size: 15px; font-weight: 600">Live · omp hört zu</b><span style="font-size: 12px; color: rgb(255 255 255 / 60%)">hollr › Dashboard-Limits · 02:31</span></span>'
                   f'<span style="display: flex; align-items: center; gap: 3px; height: 26px">{wave("var(--color-live)")}</span></div>'
                   '<span style="font-size: 13px; line-height: 1.4; color: rgb(255 255 255 / 80%)">„… und dann zeig mir den Diff von der Karte.“</span>'
                   '<div style="display: flex; gap: 8px">'
                   f'<span style="flex: 1; height: 36px; border-radius: 18px; background: rgb(255 255 255 / 14%); display: inline-flex; align-items: center; justify-content: center; gap: 6px; font-size: 13px; font-weight: 600">{ic("mic-off", 15)}Stumm</span>'
                   f'<span style="flex: 1; height: 36px; border-radius: 18px; background: var(--color-danger); display: inline-flex; align-items: center; justify-content: center; gap: 6px; font-size: 13px; font-weight: 600">{ic("x", 15, stroke=2.2)}Beenden</span></div></div>')
    pillbar = ('<div aria-label="Live-Leiste" style="position: absolute; left: 70px; bottom: 140px; width: 250px; height: 44px; box-sizing: border-box; padding: 0 6px 0 8px; border-radius: 22px; '
               f'background: color-mix(in srgb, var(--color-live) 16%, var(--color-elevated)); box-shadow: var(--shadow-float), var(--glow-live); display: flex; align-items: center; gap: 10px">'
               f'<span style="width: 30px; height: 30px; border-radius: 50%; background: var(--color-live); color: #04120b; display: inline-flex; align-items: center; justify-content: center; flex: none">{ic("mic", 16, stroke=2)}</span>'
               f'<span style="flex: 1; display: flex; align-items: center; gap: 3px">{wave("var(--color-live)")}<span style="margin-left: 6px; font-size: 12.5px; font-weight: 600; color: var(--color-live)">hört zu</span></span>'
               f'<span style="width: 30px; height: 30px; border-radius: 50%; background: var(--color-field); color: var(--color-ink-muted); display: inline-flex; align-items: center; justify-content: center">{ic("pause", 13)}</span>'
               f'<span style="width: 30px; height: 30px; border-radius: 50%; background: var(--color-field); color: var(--color-danger); display: inline-flex; align-items: center; justify-content: center">{ic("x", 14, stroke=2.2)}</span></div>')
    inner = ('<div style="height: 196px; flex: none"></div>' + session_pills(0)
             + f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: 8px 16px 0; display: flex; flex-direction: column; gap: 14px">{chat_stream()}</div>'
             + '<div style="position: absolute; left: 0; bottom: 0; width: 390px; height: 200px; background: linear-gradient(to bottom, transparent, var(--color-surface) 40%)"></div>'
             + pillbar + composer(placeholder="Sprich oder tippe …") + island_html + HOME)
    return frame("Live · Mini", inner)


# ------------------------------------------------------------------ Suche · Ergebnisse

def search_results():
    def sec(title, n, rows):
        return (f'<div>{caption(title, f"{n} Treffer")}<div style="{CARD}; overflow: hidden">{rows}</div></div>')

    def r(icon_html, title, sub, right="", first=False):
        sep = "" if first else "; box-shadow: inset 0 1px 0 var(--color-border)"
        return (f'<div style="display: flex; align-items: center; gap: 12px; padding: 9px 14px{sep}">{icon_html}'
                f'<span style="flex: 1; min-width: 0; display: grid; gap: 2px"><span style="font-size: var(--text-note); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</span>'
                f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{sub}</span></span>{right}</div>')
    tile = lambda icon, var="--color-ink-muted": f'<span style="width: 30px; height: 30px; border-radius: 9px; background: var(--color-field); color: var({var}); display: inline-flex; align-items: center; justify-content: center; flex: none">{ic(icon, 16)}</span>'
    kbd = lambda t: f'<span style="{MONO}; font-size: 11px; padding: 2px 6px; border-radius: 6px; box-shadow: inset 0 0 0 1px var(--color-border-strong); color: var(--color-ink-dim)">{t}</span>'
    top = (f'<div style="display: flex; align-items: center; gap: 10px; padding: 6px 16px 10px; flex: none"><div style="flex: 1">{search_field("limits", focused=True)}</div>'
           '<span style="color: var(--color-brand); font-size: 16px">Abbrechen</span></div>'
           f'<div style="display: flex; gap: 6px; padding: 0 16px 6px; overflow: hidden; flex: none">{chip("Alles 11", True)}{chip("Sitzungen 3")}{chip("Dateien 4")}{chip("Befehle 2")}{chip("Tickets 2")}</div>')
    body = (sec("Sitzungen", 3,
                r(badge("omp", 30), f"Dashboard-{hl('Limits')}", "hollr · arbeitet · Schritt 14", pill("arbeitet", "working", True), True)
                + r(badge("omp", 30), f"{hl('Limits')}-Leerzustand", "hollr · Plan wartet", pill("wartet", "waiting", True))
                + r(badge("claude", 30), f"Rate-{hl('Limit')} Code-Eingabe", "tendr · gestern"))
            + sec("Dateien", 4,
                  r(tile("file"), f'<span style="{MONO}; font-size: 12.5px">src/hooks/use{hl("Limits")}.ts</span>', f'<span style="{MONO}; font-size: 11.5px">12  export function use{hl("Limits")}(server)</span>', "", True)
                  + r(tile("file"), f'<span style="{MONO}; font-size: 12.5px">src/dashboard/{hl("Limit")}Card.tsx</span>', "hollr · workr · geändert"))
            + sec("Befehle", 2,
                  r(tile("gauge", "--color-brand"), f"{hl('Limits')} anzeigen", "Übersicht · alle Modelle", "", True)
                  + r(tile("refresh", "--color-brand"), f"{hl('Limits')} neu laden", "auf allen Servern"))
            + sec("Tickets", 2,
                  r(tile("hash", "--color-hue-blue"), f"TENDR-414 Rate-{hl('Limit')} für die Code-Eingabe", "Sandcastle · bereit", "", True)))
    return frame("Suche · Ergebnisse", statusbar() + top + f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: 8px 16px 100px; display: flex; flex-direction: column; gap: 14px">{body}</div>' + tabbar("search"))


# ------------------------------------------------------------------ Werkzeuge

def tools():
    head = navbar(back("workr"), "", round_btn("refresh", 34))
    title = ('<div style="padding: 0 16px; display: grid; gap: 4px; flex: none"><h1 style="margin: 0; font-size: var(--text-display); line-height: var(--leading-display); letter-spacing: var(--tracking-display); font-weight: 700">Werkzeuge</h1>'
             '<span style="font-size: var(--text-note); color: var(--color-ink-muted)">zuletzt geprüft vor 2 Min</span></div>')
    seg = segmented(["workr · 3", "mac-mini · 1", "build-01"], 0)
    summary = (f'<div style="{CARD}; padding: 12px 14px; display: flex; align-items: center; gap: 12px">'
               f'<span style="width: 40px; height: 40px; border-radius: 12px; background: {wash("--color-brand", 16)}; color: var(--color-brand); display: inline-flex; align-items: center; justify-content: center">{ic("download", 20)}</span>'
               '<span style="flex: 1; display: grid"><b style="font-size: var(--text-body); font-weight: 600">3 Updates · 1 läuft</b><span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">Agents laufen weiter</span></span>'
               f'{btn("Alle", "primary", None, True)}</div>')

    def row(agent, name, ver, state, first=False, note=""):
        sep = "" if first else "; box-shadow: inset 0 1px 0 var(--color-border)"
        bar = lambda pct, var: f'<span style="display: block; height: 4px; border-radius: 2px; background: var(--color-wash)"><span style="display: block; width: {pct}px; height: 4px; border-radius: 2px; background: var({var})"></span></span>'
        right = {
            "run": f'<span style="font-size: var(--text-body-sm); color: var(--color-status-working); font-weight: 600">64 %</span>',
            "update": btn("Update", "primary", None, True),
            "queued": f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-dim)">wartet</span>',
            "ok": f'<span style="font-size: var(--text-body-sm); color: var(--color-success)">aktuell ✓</span>',
            "fail": btn("Nochmal", "danger", "refresh", True),
        }[state]
        extra = ""
        if state == "run":
            extra = f'<div style="display: grid; gap: 6px; margin-top: 8px">{bar(286, "--color-status-working").replace("width: 286px", "width: 183px")}<span style="{MONO}; font-size: 11px; color: var(--color-ink-dim)">npm i -g @oh-my-pi/omp@0.43.0 · 12 s</span></div>'
        if state == "fail":
            extra = f'<div style="margin-top: 8px; padding: 8px 10px; border-radius: var(--radius-md); background: {wash("--color-danger", 10)}; {MONO}; font-size: 11px; line-height: 1.5; color: var(--color-danger)">Port 7420 belegt · alter Dienst läuft noch</div>'
        if note:
            extra += f'<div style="margin-top: 6px; font-size: var(--text-body-sm); color: var(--color-ink-muted)">{note}</div>'
        return (f'<div style="padding: 10px 14px{sep}"><div style="display: flex; align-items: center; gap: 12px">{agent}'
                f'<span style="flex: 1; display: grid"><span style="font-size: var(--text-body); font-weight: 500">{name}</span><span style="{MONO}; font-size: 11.5px; color: var(--color-ink-muted)">{ver}</span></span>{right}</div>{extra}</div>')
    tile = lambda icon: f'<span style="width: 28px; height: 28px; border-radius: var(--radius-sm); background: var(--color-field); color: var(--color-ink-muted); display: inline-flex; align-items: center; justify-content: center; flex: none">{ic(icon, 15)}</span>'
    lst = (f'<div style="{CARD}; overflow: hidden">'
           + row(badge("omp", 28), "omp", "0.42.1 → 0.43.0", "run", True)
           + row(badge("claude", 28), "Claude Code", "2.0.34 → 2.1.0", "update", note="Neu: Plan-Modus auf dem iPhone, schnellere Skills")
           + row(badge("codex", 28), "Codex", "0.63.0", "ok")
           + row(tile("server"), "Hollr-Server", "0.63.1 → 0.64.0", "fail")
           + row(tile("terminal"), "herdr", "0.9.2", "ok")
           + '</div>')
    body = seg + summary + lst
    return frame("Werkzeuge", f'{statusbar()}{head}{title}\n<div style="flex: 1; min-height: 0; overflow: hidden; padding: 14px 16px 100px; display: flex; flex-direction: column; gap: 12px">{body}</div>{tabbar("more")}')


# ------------------------------------------------------------------ Chat · Hell · Frage

def chat_question_light():
    user = ('<div style="align-self: flex-end; max-width: 290px; padding: 10px 14px; border-radius: 18px 18px 6px 18px; background: var(--color-accent); font-size: var(--text-body); line-height: 1.45">'
            'Exportier bitte alle Frames der Next-Seiten für das Review.</div>')
    intro = (steps("8 Schritte · 17 Frames gefunden", ok=False)
             + '<p style="margin: 0; font-size: var(--text-body); line-height: 1.55">Ich habe 17 iPhone- und 24 Desktop-Frames gefunden. Bevor ich exportiere, eine Frage:</p>')
    q = (f'<div aria-label="Frage" style="border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card), var(--glow-waiting); padding: 14px; display: grid; gap: 10px">'
         f'<div style="display: flex; align-items: center; gap: 8px">{ic("help", 17, "var(--color-status-waiting)")}<b style="flex: 1; font-size: var(--text-subheading); font-weight: 600">Wie soll ich exportieren?</b>{pill("fragt", "waiting", True)}</div>'
         + option("Einzelne PNGs", "eine Datei pro Frame, 2×", True)
         + option("Ein PDF", "alle Frames, eine Seite pro Frame")
         + option("Beides", "PNGs + PDF im Ordner export/")
         + f'<div style="display: flex; gap: 8px; margin-top: 2px">{full_btn("Eigene Antwort", "secondary", "edit", 40)}{full_btn("Antworten", "primary", "send", 40)}</div></div>')
    inner = (statusbar() + chat_nav("claude", "Recto-Export", "hollr · wartet auf dich", "waiting") + session_pills(1)
             + f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: 8px 16px 150px; display: flex; flex-direction: column; gap: 14px">{user}{intro}{q}</div>'
             + '<div style="position: absolute; left: 0; bottom: 0; width: 390px; height: 130px; background: linear-gradient(to bottom, transparent, var(--color-surface) 45%)"></div>'
             + composer(placeholder="Nachricht an Claude Code …") + HOME)
    return frame("Chat · Hell · Frage", inner, theme="hollr-next-light")


def frames4():
    return [new_session(), plan(), notif_answer(), live_mini(), search_results(), tools(), chat_question_light()]
