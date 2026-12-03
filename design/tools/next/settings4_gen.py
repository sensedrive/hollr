"""Hollr Next – Einstellungen Runde 2: Tastenkürzel, Benachrichtigungen, Konten & Limits, Sicherheit, Agents & Modelle, iPhone.
Writes pages/next-settings-4.html."""
import sys
sys.path.insert(0, "/tmp/hollr-next")
from settings_gen import *  # noqa: F401,F403  (helpers + kit)
from settings_gen import _n

# ---------------------------------------------------------------- local helpers


def keys(*ks, active=False, conflict=False):
    col = "var(--color-warning)" if conflict else "var(--color-ink)"
    caps = "".join(
        f'<span style="display: inline-flex; align-items: center; justify-content: center; min-width: 24px; height: 24px; padding: 0 6px; box-sizing: border-box; '
        f'border-radius: 6px; background: var(--color-field); box-shadow: inset 0 -1px 0 var(--color-border-strong), inset 0 0 0 1px var(--color-border); '
        f'font-size: 12px; font-weight: 600; color: {col}">{k}</span>' for k in ks)
    if active:
        return (f'<span style="display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 10px; border-radius: var(--radius-md); background: var(--color-field); '
                f'box-shadow: inset 0 0 0 1px var(--color-brand), 0 0 0 3px color-mix(in srgb, var(--color-brand) 22%, transparent); font-size: var(--text-body-sm); color: var(--color-brand)">'
                f'{dot("brand", 6)}Neue Kombination drücken …</span>')
    return f'<span style="display: inline-flex; gap: 4px">{caps}</span>'


def check(on=True, disabled=False):
    if disabled:
        return '<span style="width: 20px; height: 20px; border-radius: 6px; background: var(--color-wash); opacity: 0.5; display: inline-block"></span>'
    if on:
        return (f'<span style="display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 6px; background: var(--color-brand); '
                f'color: var(--color-on-brand)">{ic("check", 13, stroke=3)}</span>')
    return '<span style="display: inline-block; width: 20px; height: 20px; box-sizing: border-box; border-radius: 6px; box-shadow: inset 0 0 0 1.5px var(--color-border-strong)"></span>'


def ring(pct, tone, size=64, label="", sub=""):
    inner = size - 12
    return (f'<div style="display: grid; justify-items: center; gap: 6px; text-align: center">'
            f'<span style="position: relative; display: inline-flex; align-items: center; justify-content: center; width: {size}px; height: {size}px; border-radius: 50%; '
            f'background: conic-gradient(var({tone}) 0 {pct}%, var(--color-wash) {pct}% 100%)">'
            f'<span style="display: inline-flex; align-items: center; justify-content: center; width: {inner}px; height: {inner}px; border-radius: 50%; background: var(--color-surface-raised); '
            f'font-size: 14px; font-weight: 650">{pct} %</span></span>'
            f'<span style="font-size: var(--text-body-sm); font-weight: 500">{label}</span><span style="font-size: 11px; color: var(--color-ink-dim); margin-top: -4px">{sub}</span></div>')


def tone_for(pct):
    return "--color-danger" if pct >= 90 else "--color-status-waiting" if pct >= 80 else "--color-brand"


# ---------------------------------------------------------------- desktop frames


def f_kuerzel():
    def kr(label, ks, top=True, conflict_=False, desc=""):
        lab = label + (f' {pill("Konflikt", "waiting")}' if conflict_ else "")
        return row(lab, desc, keys(*ks, conflict=conflict_), pad="6px 14px 6px 16px", minh=40, top=top)
    conflict = (f'<div style="display: grid; gap: 10px; margin: 0 12px 12px; padding: 12px; border-radius: var(--radius-md); '
                f'background: color-mix(in srgb, var(--color-warning) 12%, transparent); font-size: var(--text-body-sm); color: var(--color-ink); line-height: 1.5">'
                f'<span style="display: flex; gap: 8px">{ic("alert", 15, "var(--color-warning)", style="margin-top: 2px")}<span>{keys("⌘", "⇧", "R", conflict=True)} ist schon <b style="font-weight: 600">„Vorlesen“</b>. Tauschen, damit Vorlesen {keys("⌘", "⇧", "F")} bekommt?</span></span>'
                f'<span style="display: flex; justify-content: flex-end; gap: 6px">{btn("Abbrechen", "ghost", None, True)}{btn("Tauschen", "secondary", None, True)}</span></div>')
    body = (
        head("Tastenkürzel", "Klick auf ein Kürzel und drück die neue Kombination. Esc bricht ab.",
             btn("Alle zurücksetzen", "ghost", "rotate", True))
        + f'<div style="display: flex; gap: 10px; margin-bottom: 18px">{field(ic("search", 14, "var(--color-ink-dim)") + "&nbsp;&nbsp;Kürzel suchen …", placeholder=True)}{seg(["Alle", "Geändert · 1", "Konflikte · 1"], "Alle")}</div>'
        + '<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start">'
        + '<div style="display: grid; gap: 16px">'
        + group("Navigation", [
            kr("Befehle & Suche", ["⌘", "K"], False),
            kr("Datei öffnen", ["⌘", "P"]),
            kr("Seitenleiste", ["⌘", "\\"]),
            kr("Tastenkürzel", ["⌘", "/"]),
        ])
        + group("Sitzung", [
            kr("Neue Sitzung", ["⌘", "N"], False),
            kr("Freigeben / Senden", ["⌘", "⏎"]),
            kr("Nebenchat", ["⌘", "⇧", "L"]),
            kr("Erneut versuchen", ["⌘", "R"]),
            kr("Schließen", ["Esc"]),
        ])
        + '</div><div style="display: grid; gap: 16px">'
        + '<section>' + caption("Stimme") + card(
            kr("Live sprechen", ["⌥", "Space"], False, desc="halten")
            + kr("Live Vollbild", ["⌘", "⇧", "R"], conflict_=True)
            + conflict
            + kr("Vorlesen", ["⌘", "⇧", "R"]), "padding: 0; overflow: hidden") + '</section>'
        + group("Server", [kr("Server koppeln", ["⌘", "⇧", "P"], False)])
        + '</div></div>')
    return settings("Einstellungen · Tastenkürzel", "kuerzel", body)


def f_benachrichtigungen():
    cols = "grid-template-columns: 1fr 64px 64px 130px"
    hdr = (f'<div style="display: grid; {cols}; gap: 8px; align-items: center; padding: 12px 16px 8px; font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; '
           f'text-transform: uppercase; color: var(--color-ink-dim)"><span>Wenn ein Agent …</span><span style="text-align: center">Mac</span><span style="text-align: center">iPhone</span><span>Ton</span></div>')

    def er(icon, tone, label, desc, mac, ph, sound):
        return (f'<div style="display: grid; {cols}; gap: 8px; align-items: center; padding: 6px 16px; box-shadow: inset 0 1px 0 var(--color-border)">'
                f'<span style="display: flex; align-items: center; gap: 12px">{tile(icon, tone, 28, 15)}<span style="display: grid; gap: 1px"><b style="font-weight: 500">{label}</b>'
                f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">{desc}</span></span></span>'
                f'<span style="display: flex; justify-content: center">{check(mac)}</span><span style="display: flex; justify-content: center">{check(ph)}</span>{select(sound, width=124, muted=sound == "Kein Ton")}</div>')
    matrix = card(hdr
                  + er("help", "--color-status-waiting", "… fragt", "Wartet auf deine Antwort", True, True, "Glas")
                  + er("shield", "--color-status-waiting", "… eine Freigabe braucht", "Befehl, Datei oder Netzwerk", True, True, "Glas")
                  + er("check-circle", "--color-status-result", "… ein Ergebnis hat", "Fertig, hat etwas geändert", True, False, "Pop")
                  + er("alert", "--color-danger", "… Tests rot hat oder abbricht", "Fehler, Limit, Verbindung weg", True, True, "Basso")
                  + er("clock", "--color-ink-muted", "… im Leerlauf ist", "Fertig ohne Änderung", False, False, "Kein Ton")
                  + er("castle", "--color-hue-orange", "Sandcastle …", "Issue fertig, PR-Entwurf bereit", True, False, "Pop")
                  + er("terminal", "--color-ink-muted", "… einen Hintergrund-Job beendet", "bg-Jobs auf deinen Servern", False, False, "Kein Ton"),
                  "padding: 0; overflow: hidden; margin-bottom: 18px")
    days = "".join(f'<span style="display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 28px; border-radius: var(--radius-pill); font-size: var(--text-body-sm); '
                   f'{"background: var(--color-accent); color: var(--color-brand); font-weight: 600" if d not in ("Sa", "So") else "background: var(--color-field); color: var(--color-ink-muted)"}">{d}</span>'
                   for d in ("Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"))
    preview = (f'<div style="display: flex; gap: 12px; padding: 12px 14px; border-radius: 14px; background: var(--color-elevated); box-shadow: var(--shadow-menu)">'
               f'<span style="width: 34px; height: 34px; border-radius: 9px; background: linear-gradient(140deg, var(--color-hue-blue), var(--color-hue-purple)); color: #fff; font-weight: 800; '
               f'display: inline-flex; align-items: center; justify-content: center; flex: none">h</span><div style="flex: 1; min-width: 0; display: grid; gap: 1px">'
               f'<span style="display: flex; justify-content: space-between; font-size: var(--text-body-sm)"><b style="font-weight: 600">omp · hollr wartet auf dich</b><span style="color: var(--color-ink-dim)">jetzt</span></span>'
               f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">„Darf ich die Migration auf workr laufen lassen?“</span>'
               f'<span style="display: flex; gap: 6px; margin-top: 6px">{btn("Erlauben", "primary", None, True)}{btn("Ablehnen", "ghost", None, True)}</span></div></div>')
    body = (
        head("Benachrichtigungen", "Pro Ereignis: welches Gerät, welcher Ton. Die offene Sitzung bleibt still.",
             btn("Test senden", "secondary", "send", True))
        + matrix
        + '<div style="display: grid; grid-template-columns: 1fr 300px; gap: 16px">'
        + group("Ruhezeiten", [
            row("Ruhezeiten", "", toggle(True), tile("moon", "--color-hue-purple", 28, 15), minh=48, pad="8px 16px"),
            f'<div style="display: flex; align-items: center; gap: 8px; padding: 0 16px 12px 58px">{field("22:00", mono=True, width=80)}<span style="color: var(--color-ink-dim)">bis</span>{field("07:30", mono=True, width=80)}</div>',
            f'<div style="display: flex; gap: 4px; padding: 0 16px 12px 58px">{days}</div>',
            row("Fehler trotzdem melden", "", toggle(True), "", minh=44, pad="6px 16px 6px 58px"),
        ])
        + f'<section>{caption("Vorschau")}{preview}</section>'
        + '</div>')
    return settings("Einstellungen · Benachrichtigungen", "benachrichtigungen", body)


def f_konten():
    def account(logo, hue, name, plan, mail, used_by, rings, note=""):
        return card(f'<div style="display: flex; align-items: center; gap: 12px; margin-bottom: 14px">{tile(logo, hue, 36, 18)}<div style="flex: 1; display: grid; gap: 1px">'
                    f'<span style="display: flex; align-items: center; gap: 8px"><b style="font-size: var(--text-subheading); font-weight: 600">{name}</b>{pill(plan, "neutral")}</span>'
                    f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">{mail} · {used_by}</span></div>{btn("", "ghost", "more", True)}</div>'
                    f'<div style="display: flex; justify-content: space-around; padding: 4px 0 2px">{rings}</div>{note}')
    claude = account("sparkles", "--color-agent-claude", "Claude", "Max 20×", "martin@sensedrive.de", "2 Agents",
                     ring(34, tone_for(34), label="5 Stunden", sub="neu in 1:48")
                     + ring(82, tone_for(82), label="Woche", sub="neu am Mo"),
                     f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 14px; padding: 8px 10px; border-radius: var(--radius-md); background: color-mix(in srgb, var(--color-status-waiting) 12%, transparent); '
                     f'font-size: var(--text-body-sm)">{ic("alert", 14, "var(--color-status-waiting)")}<span style="flex: 1">Woche über deiner Warnschwelle – 3 Agents laufen gerade damit.</span></div>')
    gpt = account("zap", "--color-agent-codex", "ChatGPT", "Pro", "martin@sensedrive.de", "Codex",
                  ring(12, tone_for(12), label="5 Stunden", sub="neu in 3:10") + ring(71, tone_for(71), label="Woche", sub="neu am Do"),
                  f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 14px; padding: 8px 10px; border-radius: var(--radius-md); background: var(--color-field); '
                  f'font-size: var(--text-body-sm); color: var(--color-ink-muted)">{ic("check", 14, "var(--color-success)")}<span style="flex: 1">Genug Luft für heute.</span></div>')
    body = (
        head("Konten & Limits", "Abos deiner Agents. Hollr liest die Limits über die Server, auf denen die Agents angemeldet sind.",
             btn("Konto hinzufügen", "secondary", "plus", True))
        + f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 20px">{claude}{gpt}</div>'
        + '<div style="display: grid; gap: 18px">'
        + group("Wenn es knapp wird", [
            row("Warnen ab", "Pille in der Seitenleiste und eine Benachrichtigung.",
                f'{slider(80, 160)}<span style="font-family: var(--font-mono); font-size: var(--text-body-sm); width: 40px; text-align: right">80 %</span>', tile("bell", "--color-status-waiting", 28, 15)),
            row("Bei 100 %", "Was mit laufenden Agents passiert.", seg(["Nur melden", "Anderes Konto", "Pausieren"], "Anderes Konto", True), tile("gauge", "--color-danger", 28, 15)),
        ])
        + group("Angemeldet auf", [
            row("workr", "omp · Claude Code → Claude · Codex → ChatGPT", pill("Alle aktiv", "success"), avatar("wk", "live", 30), minh=48, pad="8px 16px"),
            row("mac-mini", '<span style="color: var(--color-warning)">omp nicht angemeldet</span> · Claude Code → Claude', btn("Anmelden …", "secondary", None, True), avatar("mm", "waiting", 30), minh=48, pad="8px 16px"),
        ])
        + '</div>')
    return settings("Einstellungen · Konten & Limits", "konten", body)


def f_sicherheit():
    devs = [
        row("MacBook Pro von Martin", f'{mono("mbp-martin")} · macOS 26.1 · jetzt aktiv', pill("Dieses Gerät", "neutral"), tile("laptop", "--color-hue-blue", 30, 15), minh=48, pad="8px 16px"),
        row("iPhone von Martin", f'{mono("iphone-martin")} · iOS 26.1 · vor 4 Min · Face ID an', btn("Abmelden", "ghost", None, True), tile("phone", "--color-hue-purple", 30, 15), minh=48, pad="8px 16px"),
        row("iPad von Martin", f'{mono("ipad-martin")} · vor 19 Tagen · <span style="color: var(--color-warning)">lange nicht benutzt</span>', btn("Abmelden", "danger", None, True), tile("tablet", "--color-ink-muted", 30, 15), minh=48, pad="8px 16px"),
    ]
    keyrows = [
        row(f'workr {mono("ed25519")}', f'{mono("SHA256:9f3a…c41e")} · seit 14.11.2026', f'{pill("Aktiv", "success")}{btn("", "ghost", "copy", True)}', avatar("wk", "live", 30), minh=48, pad="8px 16px"),
        row(f'mac-mini {mono("ed25519")}', f'{mono("SHA256:72bd…08fa")} · seit 02.10.2026', f'{pill("Aktiv", "success")}{btn("", "ghost", "copy", True)}', avatar("mm", "waiting", 30), minh=48, pad="8px 16px"),
        row(f'build-01 {mono("rsa-4096")}', f'{mono("SHA256:e01c…9b77")} · <span style="color: var(--color-warning)">altes Format – erneuern empfohlen</span>', btn("Erneuern", "secondary", None, True), avatar("b1", "idle", 30), minh=48, pad="8px 16px"),
    ]
    body = (
        head("Sicherheit", "Wer Hollr öffnen darf, welche Geräte verbunden sind und mit welchen Schlüsseln.")
        + '<div style="display: grid; gap: 18px">'
        + group("App-Sperre", [
            row("Mit Touch ID sperren", "Fragt beim Öffnen.", toggle(True), tile("fingerprint", "--color-hue-pink", 28, 15), minh=48, pad="8px 16px"),
            row("Sperren nach", "Im Hintergrund", select("30 Sekunden", width=150), tile("clock", "--color-hue-blue", 28, 15), minh=48, pad="8px 16px"),
            row("Freigaben mit Touch ID bestätigen", "Für Befehle mit sudo, rm -rf und Push auf main.", toggle(True), tile("shield", "--color-hue-green", 28, 15), minh=48, pad="8px 16px"),
        ])
        + group("Sitzungen auf Geräten", devs, right='<span style="color: var(--color-danger)">Alle anderen abmelden</span>')
        + group("Schlüssel dieses Geräts", keyrows, right='<span style="color: var(--color-ink-dim)">hollr-mbp-martin</span>')
        + '</div>')
    return settings("Einstellungen · Sicherheit", "sicherheit", body)


def f_agents():
    def agent_select(agent, name):
        return (f'<span style="display: inline-flex; align-items: center; gap: 8px; width: 190px; height: 32px; padding: 0 10px 0 6px; box-sizing: border-box; border-radius: var(--radius-md); '
                f'background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border); font-size: var(--text-note)">{badge(agent, 20)}<span style="flex: 1">{name}</span>'
                f'{ic("chevron-down", 14, "var(--color-ink-dim)")}</span>')

    def sp(name, hue, agent, aname, model, top=True):
        return row(name, mono(model), agent_select(agent, aname),
                   f'<span style="width: 4px; height: 22px; border-radius: 2px; background: var({hue}); flex: none"></span>', minh=46, pad="7px 16px", top=top)

    def preset(name, icon, hue, model, extra, default=False):
        ring_ = "box-shadow: 0 0 0 2px var(--color-brand), var(--shadow-card)" if default else "box-shadow: var(--shadow-card)"
        return (f'<div style="display: grid; gap: 8px; padding: 14px; border-radius: var(--radius-lg); background: var(--color-surface-raised); {ring_}">'
                f'<div style="display: flex; align-items: center; gap: 8px">{tile(icon, hue, 26, 14)}<b style="flex: 1; font-weight: 600">{name}</b>{pill("Standard", "result") if default else ""}</div>'
                f'{mono(model, "var(--color-ink)")}<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">{extra}</span></div>')
    body = (
        head("Agents & Modelle", "Welcher Agent in welchem Space startet und mit welchem Modell.")
        + '<div style="display: grid; gap: 18px">'
        + group("Standard-Agent pro Space", [
            sp("hollr", "--color-hue-purple", "omp", "omp", "claude-opus-4-5 · Tief", False),
            sp("tendr", "--color-hue-cyan", "claude", "Claude Code", "claude-opus-4-5"),
            sp("magicfink", "--color-hue-pink", "codex", "Codex", "gpt-5.1-codex · Code"),
            sp("dotfiles", "--color-hue-green", "shell", "Shell", "zsh · kein Modell"),
        ])
        + '<section>' + caption("Modell-Presets", '<span style="color: var(--color-brand)">+ Preset</span>')
        + '<div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px">'
        + preset("Tief", "sparkles", "--color-agent-claude", "claude-opus-4-5", "Denken: hoch · für Pläne und Umbauten", True)
        + preset("Schnell", "zap", "--color-hue-yellow", "claude-haiku-4-5", "Denken: aus · Fragen, kleine Fixes")
        + preset("Code", "terminal", "--color-agent-codex", "gpt-5.1-codex", "Reasoning: hoch · lange Läufe")
        + '</div></section>'
        + group("Advisor · zweite Meinung", [
            row("Advisor fragen", "omp holt sich vor dem Handeln eine zweite Meinung eines anderen Modells.", toggle(True), tile("message", "--color-hue-blue", 28, 15), minh=48, pad="8px 16px"),
            row("Modell", "", select("gpt-5.1-codex", mono=True, width=190), "", minh=44, pad="6px 16px 6px 58px"),
            row("Wann", "", seg(["Nur Pläne", "Pläne & große Diffs", "Immer"], "Pläne & große Diffs", True), "", minh=44, pad="6px 16px 6px 58px"),
        ])
        + '</div>')
    return settings("Einstellungen · Agents & Modelle", "agents", body)


# ---------------------------------------------------------------- iPhone frames


def irow(icon, hue, label, value="", top=True, chevron=True, extra=""):
    sep = "box-shadow: inset 52px 1px 0 var(--color-surface-raised), inset 0 1px 0 var(--color-border); " if top else ""
    chev = ic("chevron-right", 16, "var(--color-ink-dim)") if chevron else ""
    return (f'<div style="display: flex; align-items: center; gap: 12px; height: 46px; padding: 0 14px; box-sizing: border-box; {sep}">'
            f'{tile(icon, hue, 28, 15) if icon else ""}<span style="flex: 1; font-size: 16px">{label}</span>{extra}'
            f'<span style="font-size: 15px; color: var(--color-ink-muted)">{value}</span>{chev}</div>')


def igroup(rows, cap=""):
    c = (f'<div style="margin: 0 4px 6px; font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; color: var(--color-ink-dim)">{cap}</div>'
         if cap else "")
    return f'<section style="margin-bottom: 14px">{c}<div style="border-radius: var(--radius-lg); background: var(--color-surface-raised); overflow: hidden">{"".join(rows)}</div></section>'


def f_iphone_settings():
    profile = (f'<div style="display: flex; align-items: center; gap: 14px; padding: 12px 14px; margin-bottom: 14px; border-radius: var(--radius-lg); background: var(--color-surface-raised)">'
               f'<span style="width: 52px; height: 52px; border-radius: 50%; background: linear-gradient(135deg, var(--color-hue-blue), var(--color-hue-purple)); color: #fff; font-size: 19px; font-weight: 700; '
               f'display: inline-flex; align-items: center; justify-content: center; flex: none">MF</span><div style="flex: 1; display: grid; gap: 2px"><b style="font-size: 17px; font-weight: 600">Martin</b>'
               f'<span style="font-size: var(--text-note); color: var(--color-ink-muted)">3 Server · 3 Geräte · Hollr 0.63.1</span></div>{ic("chevron-right", 16, "var(--color-ink-dim)")}</div>')
    limit = f'<span style="font-size: 13px; font-weight: 600; color: var(--color-status-waiting); margin-right: -4px">82 %</span>'
    body = (profile
            + igroup([irow("server", "--color-hue-purple", "Server & Geräte", "", False, extra=_n("2")),
                      irow("gauge", "--color-hue-purple", "Konten & Limits", "", extra=limit),
                      irow("bell", "--color-status-waiting", "Benachrichtigungen", "Push an")])
            + igroup([irow("wave", "--color-live", "Live", "Lokal", False),
                      irow("mic", "--color-hue-green", "Diktat", "Parakeet"),
                      irow("volume", "--color-hue-cyan", "Vorlesen", "Lena")])
            + igroup([irow("palette", "--color-hue-pink", "Design", "Wie System", False),
                      irow("shield", "--color-hue-green", "Sicherheit", "Face ID"),
                      irow("sparkles", "--color-agent-omp", "Agents & Modelle", ""),
                      irow("info", "--color-hue-blue", "Über", "0.63.1", extra=pill("Neu", "result"))]))
    return iphone("Einstellungen", body, tab="more")


def f_iphone_server():
    back = f'<span style="display: inline-flex; align-items: center; gap: 2px; color: var(--color-brand); font-size: 16px; width: 80px">{ic("chevron-left", 22)}Server</span>'
    more = f'<span style="display: inline-flex; width: 80px; justify-content: flex-end; color: var(--color-brand)">{ic("more", 22)}</span>'
    headx = (f'<div style="display: grid; justify-items: center; gap: 6px; padding: 6px 0 16px">{avatar("wk", "live", 64).replace("font-size: 14px", "font-size: 21px").replace("var(--color-surface-raised)", "var(--color-surface)")}'
             f'<b style="font-size: var(--text-heading); font-weight: 700; letter-spacing: -0.3px">workr</b>{pill("Online · 18 ms", "live", True)}'
             f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">Ubuntu 24.04.1 · seit 12 T online</span></div>')

    def m(label, val, pct, tone):
        return (f'<div style="display: grid; gap: 6px; padding: 12px; border-radius: var(--radius-lg); background: var(--color-surface-raised)">'
                f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">{label}</span><b style="font-size: var(--text-title); font-weight: 600">{val}</b>{bar(pct, tone)}</div>')
    metrics = (f'<div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin-bottom: 18px">'
               + m("CPU", "38 %", 38, "--color-status-working") + m("RAM", "74 %", 74, "--color-status-working") + m("Platte", "93 %", 93, "--color-warning") + '</div>')
    tools = igroup([
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 12px 14px">{tile("download", "--color-brand", 28, 15)}<span style="flex: 1; display: grid"><b style="font-size: 15px; font-weight: 600">2 Werkzeuge warten</b>'
        f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">omp 0.43.0 · Claude Code 2.0.34</span></span>{btn("Alle", "primary", None, True)}</div>',
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 10px 14px 12px; box-shadow: inset 0 1px 0 var(--color-border)">{tool_badge("omp", "--color-agent-omp", 28)}'
        f'<span style="flex: 1; display: grid; gap: 5px"><span style="display: flex; justify-content: space-between; font-size: 15px">oh-my-pi<span style="font-size: var(--text-body-sm); color: var(--color-status-working); font-weight: 600">64 %</span></span>'
        f'{bar(64, "--color-status-working")}</span></div>',
    ], "Werkzeuge")
    setup = igroup([
        irow("alert", "--color-warning", "Einrichtung", "5 / 9", False),
        irow("terminal", "--color-status-working", "Hintergrund-Jobs", "", extra=f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--color-status-working)">{dot("working", 6, True)}1 läuft</span>'),
        irow("activity", "--color-hue-cyan", "Prozesse & Ports", "4 Ports"),
        irow("puzzle", "--color-hue-orange", "Plugins", "", extra=_n("1")),
    ])
    body = headx + metrics + tools + setup
    return iphone("", body, tab="more", large_title=False, nav_left=back, top_right=more, name="Server · workr")


if __name__ == "__main__":
    frames = [f_kuerzel(), f_benachrichtigungen(), f_konten(), f_sicherheit(), f_agents(), f_iphone_settings()]
    html = page(frames, "Einstellungen · Mehr")
    open(ROOT + "next-settings-4.html", "w").write(html)
    print("next-settings-4.html", len(html))
