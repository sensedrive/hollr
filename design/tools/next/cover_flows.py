"""Hollr Next – round 2 frames (Flows, Umsetzung, System · Muster) and the page writer.
Run: python3 /tmp/hollr-next/cover_flows.py  → pages/next-cover.html, pages/next-system.html"""
import re
import sys

sys.path.insert(0, "/tmp/hollr-next")
from cover_gen import *  # noqa: F401,F403
from cover_gen import ROOT, frame, mini, phone_mini, split, sec
from next_kit import statusbar, tabbar


# ---------------------------------------------------------------- helpers

def overlay(html, extra):
    """Put extra absolutely positioned layers on top of a kit frame (its root is position: relative)."""
    i = html.rfind("</main>")
    return html[:i] + extra + html[i:]


def tap(x, y, n, size=52):
    """A tap marker in frame coordinates (unscaled)."""
    return (f'<span style="position: absolute; left: {x - size // 2}px; top: {y - size // 2}px; width: {size}px; height: {size}px; border-radius: 50%; box-sizing: border-box; '
            f'background: color-mix(in srgb, var(--color-brand) 28%, transparent); box-shadow: 0 0 0 3px var(--color-brand), 0 0 0 12px color-mix(in srgb, var(--color-brand) 14%, transparent); '
            f'display: inline-flex; align-items: center; justify-content: center; color: var(--color-ink); font-size: 20px; font-weight: 750">{n}</span>')


def phone_screen(body, theme="hollr-next", bg="var(--color-surface)", tab=None):
    return (f'<main data-artboard="Schritt" data-design-system="{theme}" style="position: relative; display: flex; flex-direction: column; box-sizing: border-box; width: 390px; height: 844px; '
            f'overflow: hidden; background: {bg}; color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body)">'
            f'{statusbar()}{body}{tabbar(tab) if tab else ""}</main>')


WALL = ("radial-gradient(420px 420px at 20% 20%, color-mix(in srgb, var(--color-hue-purple) 45%, transparent), transparent 70%), "
        "radial-gradient(420px 480px at 90% 80%, color-mix(in srgb, var(--color-hue-blue) 40%, transparent), transparent 70%), #0b0c14")


def hollr_icon(size=38):
    return (f'<span style="width: {size}px; height: {size}px; border-radius: {size * 0.26:.0f}px; flex: none; display: inline-flex; align-items: center; justify-content: center; '
            f'background: linear-gradient(135deg, var(--color-brand), var(--color-hue-purple)); color: #0a0b0f; font-size: {size * 0.5:.0f}px; font-weight: 800">H</span>')


def notif(title, text, when="jetzt"):
    return (f'<div style="display: flex; gap: 12px; padding: 14px; border-radius: 22px; background: rgb(40 42 52 / 78%); color: #eeeff3; box-shadow: 0 10px 30px rgb(0 0 0 / 35%)">'
            f'{hollr_icon()}<div style="flex: 1; display: grid; gap: 2px; font-size: 14px; line-height: 1.35"><span style="display: flex; justify-content: space-between">'
            f'<b style="font-weight: 650">{title}</b><span style="font-size: 12px; color: rgb(238 239 243 / 60%)">{when}</span></span><span>{text}</span></div></div>')


def lock_screen(cards):
    body = ('<div style="display: grid; justify-items: center; padding-top: 30px; color: #eeeff3">'
            '<span style="font-size: 17px; font-weight: 600; color: rgb(238 239 243 / 80%)">Mittwoch, 3. Dezember</span>'
            '<span style="font-size: 92px; line-height: 1.05; font-weight: 650; letter-spacing: -2px">9:41</span></div>'
            f'<div style="display: grid; gap: 10px; padding: 0 14px; margin-top: auto; margin-bottom: 120px">{cards}</div>'
            '<span style="position: absolute; left: 128px; bottom: 8px; width: 134px; height: 5px; border-radius: 3px; background: #eeeff3"></span>')
    return phone_screen(body, bg=WALL)


def arrow():
    return (f'<span style="flex: none; align-self: center; width: 40px; height: 40px; margin: 0 12px; border-radius: 50%; background: var(--color-elevated); box-shadow: var(--shadow-float); '
            f'display: inline-flex; align-items: center; justify-content: center; color: var(--color-brand)">{ic("arrow-right", 18, stroke=2.2)}</span>')


def step(visual, n, title, text, w):
    return (f'<div style="display: grid; gap: 14px; width: {w}px; flex: none">{visual}'
            f'<div><p style="margin: 0; font-size: var(--text-subheading); font-weight: 650"><span style="color: var(--color-brand); font-family: var(--font-mono)">{n}</span> · {title}</p>'
            f'<p style="margin: 4px 0 0; font-size: var(--text-note); line-height: 1.45; color: var(--color-ink-muted)">{text}</p></div></div>')


def flow_head(n, title, text, metric, top):
    return (f'<div style="position: absolute; left: 72px; top: {top}px; width: 1456px; display: flex; align-items: center; gap: 16px">'
            f'<span style="width: 40px; height: 40px; border-radius: 12px; background: var(--color-accent); color: var(--color-brand); display: inline-flex; align-items: center; justify-content: center; '
            f'font-size: 20px; font-weight: 750; flex: none">{n}</span>'
            f'<h3 style="margin: 0; font-size: var(--text-heading); letter-spacing: var(--tracking-heading); font-weight: 650; white-space: nowrap">{title}</h3>'
            f'<p style="margin: 0; flex: 1; font-size: 15px; color: var(--color-ink-muted)">{text}</p>{metric}</div>')


def metric(text, tone="--color-brand"):
    return (f'<span style="display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 14px; border-radius: var(--radius-pill); flex: none; '
            f'background: color-mix(in srgb, var({tone}) 14%, transparent); color: var({tone}); font-size: var(--text-note); font-weight: 650">{text}</span>')


# ---------------------------------------------------------------- flow 1: notification → answer in 2 taps

def f1_lock():
    html = lock_screen(notif("Claude Code fragt · Recto-Export", "Seitenleiste als Fragment ablegen oder in jede Seite kopieren?")
                       + notif("omp · TENDR-412", "Migration fertig, 6/9 Schritte.", "vor 4 Min."))
    return overlay(html, tap(200, 600, 1))


def answer_sheet():
    opts = "".join(
        f'<div style="display: flex; align-items: center; gap: 12px; height: 54px; padding: 0 16px; border-radius: 14px; font-size: 16px; font-weight: 600; '
        + ("background: var(--color-brand); color: var(--color-on-brand)" if i == 0 else "background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border)")
        + f'"><span style="font-family: var(--font-mono); opacity: 0.7">{i + 1}</span>{t}</div>' for i, t in enumerate(["Fragment", "Kopieren"]))
    return ('<div style="position: absolute; left: 0; top: 0; width: 390px; height: 844px; background: var(--color-scrim)"></div>'
            '<div style="position: absolute; left: 0; bottom: 0; width: 390px; box-sizing: border-box; padding: 8px 18px 34px; border-radius: var(--radius-xl) var(--radius-xl) 0 0; '
            'background: var(--color-elevated); box-shadow: var(--shadow-overlay); display: grid; gap: 14px">'
            '<span style="justify-self: center; width: 36px; height: 5px; border-radius: 3px; background: var(--color-border-strong)"></span>'
            f'<div style="display: flex; align-items: center; gap: 10px">{badge("claude", 28)}<span style="flex: 1; display: grid; line-height: 1.3"><b style="font-size: 16px">Recto-Export</b>'
            f'<span style="font-size: 12px; color: var(--color-ink-dim)">hollr · workr · vor 1 Min.</span></span>{pill("fragt", "waiting", True)}</div>'
            '<p style="margin: 0; font-size: 19px; line-height: 1.35; font-weight: 600">Soll ich die Seitenleiste als gemeinsames Fragment ablegen oder in jede Seite kopieren?</p>'
            f'<div style="display: grid; gap: 8px">{opts}</div>'
            f'{field("Eigene Antwort …", None, ic("mic", 18), "height: 44px; font-size: 15px")}'
            '<span style="justify-self: center; font-size: 12px; color: var(--color-ink-dim)">Verlauf ansehen</span></div>')


def f1_sheet():
    return overlay(inbox_phone(), answer_sheet() + tap(110, 632, 2))


def f1_done():
    def c(agent, title, space, status, tone, inner, glow=""):
        return (f'<article style="display: grid; gap: 10px; padding: 14px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: {glow or "var(--shadow-card)"}">'
                f'<div style="display: flex; align-items: center; gap: 8px">{badge(agent)}<span style="flex: 1; display: grid; line-height: 1.25">'
                f'<b style="font-size: var(--text-subheading); font-weight: 600">{title}</b><span style="font-size: 12px; color: var(--color-ink-dim)">{space}</span></span>{pill(status, tone, True)}</div>{inner}</article>')
    body = ('<p style="margin: 0 0 12px; color: var(--color-ink-muted); font-size: var(--text-note)">1 wartet · 1 fertig · 5 laufen</p><div style="display: grid; gap: 12px">'
            + c("omp", "TENDR-412", "tendr · workr", "Freigabe", "waiting",
                '<p style="margin: 0; padding: 8px 10px; border-radius: var(--radius-md); background: var(--color-field); font: 12px/1.4 var(--font-mono)">bun run db:migrate --env=stage</p>'
                f'<div style="display: flex; gap: 8px">{btn("Erlauben", "primary")}{btn("Ablehnen", "ghost")}</div>')
            + c("omp", "Kartenansicht", "magicfink · mac-mini", "fertig", "result", '<p style="margin: 0; color: var(--color-ink-muted)">14 Tests grün · 3 Dateien</p>')
            + f'<div style="margin-top: 6px">{caption("Läuft", "5")}</div>'
            + c("claude", "Recto-Export", "hollr · eben beantwortet", "arbeitet", "working",
                '<p style="margin: 0; color: var(--color-ink-muted); font-size: 13px">Seitenleiste wird als Fragment abgelegt …</p>', "var(--glow-working), var(--shadow-card)")
            + '</div>')
    html = iphone("Inbox", body, tab="inbox", top_right=btn("", "ghost", "filter"), inbox_count=1)
    toast = ('<div style="position: absolute; left: 24px; top: 650px; width: 342px; box-sizing: border-box; display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-radius: var(--radius-row); '
             f'background: var(--color-elevated); box-shadow: var(--shadow-menu); font-size: 14px"><span style="color: var(--color-success)">{ic("check-circle", 18)}</span>'
             '<span style="flex: 1; display: grid; line-height: 1.3"><b>Antwort gesendet</b><span style="font-size: 12px; color: var(--color-ink-muted)">„Fragment“ an Claude Code</span></span>'
             f'{btn("Rückgängig", "ghost", small=True)}</div>')
    return overlay(html, toast)


def crop(html, x, y, w, h, s, radius=12):
    """A scaled window onto part of a 1280 × 820 kit frame."""
    html = html.replace('data-artboard="', 'aria-label="')
    return (f'<div style="flex: none; width: {w * s:.0f}px; height: {h * s:.0f}px; overflow: hidden; border-radius: {radius}px; '
            f'box-shadow: 0 0 0 1px var(--color-border-strong), var(--shadow-overlay)"><div style="width: 1280px; height: 820px; '
            f'transform: translate({-x * s:.1f}px, {-y * s:.1f}px) scale({s}); transform-origin: 0 0">{html}</div></div>')


# ---------------------------------------------------------------- flow 2: ⌘K → new session with ticket context

def palette():
    def item(icon, text, sub, sel=False, right=""):
        bg = "background: var(--color-accent);" if sel else ""
        return (f'<div style="display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 8px 12px; border-radius: var(--radius-row); {bg}">'
                f'<span style="color: {"var(--color-brand)" if sel else "var(--color-ink-muted)"}">{ic(icon, 17)}</span><span style="flex: 1; display: grid; line-height: 1.3">'
                f'<b style="font-size: 14px; font-weight: 550">{text}</b><span style="font-size: 12px; color: var(--color-ink-dim)">{sub}</span></span>{right}</div>')
    return ('<div style="position: absolute; left: 0; top: 0; width: 1280px; height: 820px; background: var(--color-scrim)"></div>'
            '<div style="position: absolute; left: 340px; top: 96px; width: 600px; box-sizing: border-box; padding: 8px; border-radius: var(--radius-dialog); background: var(--color-elevated); box-shadow: var(--shadow-overlay)">'
            f'<div style="display: flex; align-items: center; gap: 10px; height: 52px; padding: 0 12px; font-size: 18px">{ic("search", 18, "var(--color-ink-dim)")}'
            '<span>neue sitzung tendr-418<span style="color: var(--color-brand)">|</span></span></div>'
            '<div style="height: 1px; margin: 0 4px 8px; background: var(--color-border)"></div>'
            f'<div style="padding: 0 4px">{caption("Aktionen")}</div>'
            + item("plus", "Neue Sitzung mit Ticket TENDR-418", "CSV-Export für Bestellungen · tendr · omp", True, '<span style="font-size: 12px; color: var(--color-ink-muted)">↵</span>')
            + item("external", "Ticket TENDR-418 öffnen", "JIRA · In Arbeit · Martin")
            + item("layers", "Space tendr öffnen", "workr · 1 Sitzung läuft")
            + f'<div style="padding: 10px 4px 0">{caption("Sitzungen")}</div>'
            + item("message", "TENDR-412 Pairing-Code", "omp · arbeitet seit 42 Min.")
            + '<div style="display: flex; gap: 16px; padding: 10px 12px 4px; font-size: 12px; color: var(--color-ink-dim)"><span>↵ starten</span><span>⇥ Kontext ansehen</span><span>Esc schließen</span></div></div>')


def new_session_dialog():
    def fld(label, value, mono_=False):
        v = f'<span style="font-family: var(--font-mono); font-size: 13px">{value}</span>' if mono_ else value
        return (f'<div style="display: grid; gap: 6px"><span style="font-size: 12px; font-weight: 600; color: var(--color-ink-muted)">{label}</span>'
                f'<div style="display: flex; align-items: center; height: 36px; padding: 0 12px; border-radius: var(--radius-md); background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border); font-size: 14px">'
                f'<span style="flex: 1">{v}</span>{ic("chevron-down", 14, "var(--color-ink-dim)")}</div></div>')
    ticket = ('<div style="display: grid; gap: 8px; padding: 14px 16px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
              f'<div style="display: flex; align-items: center; gap: 8px">{pill("TENDR-418", "brand")}<b style="flex: 1; font-size: 15px">CSV-Export für Bestellungen</b>{pill("In Arbeit", "working", True)}</div>'
              '<ul style="margin: 0; padding-left: 18px; font-size: 13px; color: var(--color-ink-muted); display: grid; gap: 2px">'
              '<li>Export pro Woche als CSV, Spalten wie in der Küchenliste</li><li>Umlaute korrekt (UTF-8 mit BOM)</li><li>Button in der Bestellübersicht</li></ul>'
              f'<span style="font-size: 12px; color: var(--color-ink-dim)">{ic("paperclip", 12)} Beschreibung, 3 Kriterien, 2 Kommentare werden mitgegeben</span></div>')
    return ('<div style="position: absolute; left: 0; top: 0; width: 1280px; height: 820px; background: var(--color-scrim)"></div>'
            '<div style="position: absolute; left: 330px; top: 70px; width: 620px; box-sizing: border-box; padding: 24px; border-radius: var(--radius-dialog); background: var(--color-elevated); '
            'box-shadow: var(--shadow-overlay); display: grid; gap: 18px">'
            '<div style="display: flex; align-items: center; justify-content: space-between"><h2 style="margin: 0; font-size: var(--text-heading); font-weight: 650">Neue Sitzung</h2>'
            f'{btn("", "ghost", "x")}</div>{ticket}'
            f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px">{fld("Space", "tendr · workr")}{fld("Modell", "claude-opus-4-5", True)}</div>'
            f'<div style="display: grid; gap: 6px"><span style="font-size: 12px; font-weight: 600; color: var(--color-ink-muted)">Agent</span>{segmented(["omp", "Claude Code", "Codex", "Shell"])}</div>'
            f'<div style="display: flex; align-items: center; gap: 10px; font-size: 14px"><span style="width: 18px; height: 18px; border-radius: 5px; background: var(--color-brand); color: var(--color-on-brand); '
            f'display: inline-flex; align-items: center; justify-content: center">{ic("check", 13, stroke=2.6)}</span>Worktree anlegen'
            '<span style="font-family: var(--font-mono); font-size: 13px; color: var(--color-ink-muted)">feat/TENDR-418-csv-export</span></div>'
            f'<div style="display: flex; justify-content: flex-end; gap: 8px">{btn("Abbrechen", "ghost")}{btn("Starten  ⌘⏎", "primary", "play")}</div></div>')


def new_session_chat():
    user = ('<div style="display: flex; justify-content: flex-end; margin-bottom: 20px"><div style="max-width: 520px; display: grid; gap: 8px; padding: 12px 14px; border-radius: 16px 16px 4px 16px; background: var(--color-field)">'
            '<span>Setz TENDR-418 um: CSV-Export für Bestellungen.</span>'
            f'<span style="display: inline-flex; align-items: center; gap: 8px; padding: 6px 10px; border-radius: var(--radius-md); background: var(--color-surface-raised); font-size: 12px; color: var(--color-ink-muted)">'
            f'{ic("paperclip", 13)}<b style="color: var(--color-ink)">TENDR-418</b> Beschreibung · 3 Kriterien · 2 Kommentare</span></div></div>')
    who = (f'<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 10px">{badge("omp")}<b style="font-size: var(--text-note)">omp</b>'
           f'<span style="font: 12px/1 var(--font-mono); color: var(--color-ink-dim)">claude-opus-4-5</span>{meta("· gerade eben")}</div>')
    steps = ('<div style="display: flex; align-items: center; gap: 10px; height: 38px; padding: 0 12px; margin-bottom: 16px; border-radius: var(--radius-row); background: var(--color-surface-raised); '
             f'box-shadow: var(--glow-working); font-size: var(--text-note); color: var(--color-ink-muted)">{dot("working", 7)}<span style="flex: 1">4 Schritte · liest '
             f'{mono("orders/export.ts")} und die Küchenliste</span>{ic("chevron-down", 15)}</div>')
    plan = ('<h3 style="margin: 0 0 8px; font-size: var(--text-title); font-weight: 600">Plan für den Export</h3>'
            '<ol style="margin: 0; padding-left: 20px; display: grid; gap: 4px">'
            f'<li>{mono("exportWeekCsv()")} in {mono("orders/export.ts")} mit den Spalten der Küchenliste</li>'
            '<li>UTF-8 mit BOM, damit Excel die Umlaute richtig zeigt</li><li>Button „Als CSV“ in der Bestellübersicht, dazu ein Test</li></ol>')
    col = f'<div style="width: var(--size-reading); margin: 0 auto; padding: 12px 0 0">{user}{who}{steps}{plan}</div>'
    comp = f'<div style="position: absolute; left: 0; right: 0; bottom: 20px; display: flex; justify-content: center">{composer()}</div>'
    crumbs = (f'{hue_chip("tendr", "--color-hue-cyan")}{ic("chevron-right", 13)}{badge("omp", 20)}'
              f'<b style="color: var(--color-ink); font-weight: 600">TENDR-418 CSV-Export</b>{dot("working", 7, True)}')
    return desktop("Neue Sitzung läuft", col + comp, nav="space", space="tendr", session="TENDR-412 Pairing-Code", crumbs=crumbs,
                   actions=btn("", "ghost", "git") + btn("", "ghost", "panel-right"))


# ---------------------------------------------------------------- flow 3: Live while walking

def live_screen(chip_agent, chip_title, chip_space, lines, state="hört zu …", note=None):
    bubbles = ""
    for who, text in lines:
        if who == "du":
            bubbles += (f'<div style="justify-self: end; max-width: 270px; padding: 10px 14px; border-radius: 18px 18px 4px 18px; background: var(--color-field); font-size: 15px">{text}</div>')
        else:
            bubbles += (f'<div style="display: flex; gap: 8px; max-width: 320px">{badge(who, 24)}<div style="padding: 10px 14px; border-radius: 18px 18px 18px 4px; '
                        f'background: var(--color-surface-raised); font-size: 15px">{text}</div></div>')
    rings = ('<div style="position: relative; width: 220px; height: 220px; display: flex; align-items: center; justify-content: center; margin: 0 auto">'
             '<span style="position: absolute; left: 0; top: 0; width: 220px; height: 220px; border-radius: 50%; background: radial-gradient(circle, color-mix(in srgb, var(--color-live) 22%, transparent), transparent 70%)"></span>'
             '<span style="position: absolute; left: 30px; top: 30px; width: 160px; height: 160px; border-radius: 50%; box-shadow: 0 0 0 1px color-mix(in srgb, var(--color-live) 35%, transparent)"></span>'
             f'{live_orb(112, 40)}</div>')
    n = (f'<div style="align-self: center; display: inline-flex; align-items: center; gap: 8px; height: 30px; padding: 0 12px; border-radius: var(--radius-pill); background: color-mix(in srgb, var(--color-live) 14%, transparent); '
         f'color: var(--color-live); font-size: 13px; font-weight: 600">{ic("check", 14, stroke=2.4)}{note}</div>') if note else ""
    body = ('<div style="flex: 1; display: flex; flex-direction: column; padding: 6px 18px 30px; gap: 14px; '
            'background: radial-gradient(360px 360px at 50% 34%, color-mix(in srgb, var(--color-live) 10%, transparent), transparent 70%)">'
            f'<div style="align-self: center; display: inline-flex; align-items: center; gap: 8px; height: 36px; padding: 0 8px 0 6px; border-radius: var(--radius-pill); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
            f'{badge(chip_agent, 24)}<b style="font-size: 14px">{chip_title}</b><span style="font-size: 12px; color: var(--color-ink-dim)">{chip_space}</span>{ic("chevron-down", 14, "var(--color-ink-dim)")}</div>'
            f'<div style="margin-top: 18px">{rings}</div>'
            f'<p style="margin: 0; text-align: center; color: var(--color-live); font-size: 15px; font-weight: 600">{state}</p>'
            f'<div style="margin-top: auto; display: grid; gap: 10px">{bubbles}</div>{n}'
            '<div style="display: flex; justify-content: center; gap: 28px; margin-top: 8px">'
            f'<span style="width: 56px; height: 56px; border-radius: 50%; background: var(--color-field); display: inline-flex; align-items: center; justify-content: center; color: var(--color-ink)">{ic("volume", 22)}</span>'
            f'<span style="width: 56px; height: 56px; border-radius: 50%; background: var(--color-field); display: inline-flex; align-items: center; justify-content: center; color: var(--color-ink)">{ic("mic", 22)}</span>'
            f'<span style="width: 56px; height: 56px; border-radius: 50%; background: var(--color-danger); display: inline-flex; align-items: center; justify-content: center; color: #fff">{ic("x", 24, stroke=2.2)}</span></div></div>')
    return phone_screen(body)


def f3_start():
    return overlay(inbox_phone(), tap(195, 782, 1, 76)
                   + '<span style="position: absolute; left: 120px; top: 690px; width: 150px; text-align: center; padding: 6px 0; border-radius: var(--radius-pill); background: var(--color-elevated); '
                     'box-shadow: var(--shadow-menu); font-size: 13px; font-weight: 600">Halten zum Sprechen</span>')


def f3_live():
    return live_screen("omp", "TENDR-412", "tendr", [("du", "Wie weit ist TENDR-412?"), ("omp", "Migration läuft, 6 von 9 Schritten. Als Nächstes kommen die Tests.")])


def f3_switch():
    return live_screen("claude", "Recto-Export", "hollr", [("du", "Wechsel zu Recto-Export."), ("claude", "Ich frage: Fragment oder in jede Seite kopieren?"), ("du", "Fragment.")],
                       "spricht mit Claude Code", "Antwort gesendet")


def f3_pocket():
    activity = ('<div style="display: grid; gap: 12px; padding: 16px; border-radius: 22px; background: rgb(20 22 28 / 86%); color: #eeeff3; box-shadow: 0 10px 30px rgb(0 0 0 / 35%)">'
                f'<div style="display: flex; align-items: center; gap: 12px">{live_orb(40, 18)}<span style="flex: 1; display: grid; line-height: 1.3"><b style="font-size: 16px">Live · Recto-Export</b>'
                '<span style="font-size: 13px; color: var(--color-live)">hört zu · 4:12</span></span>'
                f'<span style="width: 40px; height: 40px; border-radius: 50%; background: var(--color-danger); display: inline-flex; align-items: center; justify-content: center; color: #fff">{ic("x", 18, stroke=2.2)}</span></div>'
                '<div style="display: flex; align-items: center; gap: 3px; height: 26px">'
                + "".join(f'<span style="width: 4px; height: {h}px; border-radius: 2px; background: var(--color-live)"></span>' for h in (6, 12, 20, 14, 24, 10, 18, 26, 12, 8, 16, 22, 10, 6, 14, 20, 12, 8, 18, 10, 6, 12, 16, 8, 4, 10, 6))
                + '</div><span style="font-size: 13px; color: rgb(238 239 243 / 70%)">„Fragment.“ an Claude Code gesendet</span></div>')
    return lock_screen(activity + notif("omp · TENDR-412", "Fertig – 9/9 Schritte, Tests grün ✓", "gerade eben"))


# ---------------------------------------------------------------- Flows frame

def cover_flows():
    head = ('<header style="position: absolute; left: 72px; top: 64px; width: 1456px; display: flex; align-items: flex-end; justify-content: space-between">'
            f'<div>{eyebrow("Hollr Next · Abläufe")}<h2 style="margin: 10px 0 0; font-size: 56px; line-height: 1; letter-spacing: -1.6px; font-weight: 700">Drei Flows</h2></div>'
            '<p style="margin: 0; max-width: 560px; color: var(--color-ink-muted); font-size: 17px; line-height: 1.45">Was sich im Alltag ändert: antworten ohne die App zu suchen, '
            'eine Sitzung mit Ticket-Kontext in Sekunden, und mit Agenten reden, während man unterwegs ist.</p></header>')
    ps, pw = 0.56, 218
    f1 = (flow_head(1, "Frage beantworten", "Benachrichtigung auf dem Sperrbildschirm → Antwort-Sheet → gesendet. Kein Space suchen, kein Scrollen.", metric("2 Taps · vorher 5"), 210)
          + '<div style="position: absolute; left: 72px; top: 290px; display: flex; align-items: flex-start">'
          + step(phone_mini(f1_lock(), ps), "1", "Benachrichtigung tippen", "Fragen von Agenten kommen als Benachrichtigung mit Space und Frage im Klartext.", pw) + arrow()
          + step(phone_mini(f1_sheet(), ps), "2", "Antwort wählen", "Die App öffnet direkt das Antwort-Sheet über der Inbox – Optionen als große Knöpfe, Mikrofon für eigene Antworten.", pw) + arrow()
          + step(phone_mini(f1_done(), ps), "✓", "Weiter geht’s", "Kurze Bestätigung mit Rückgängig. Die Frage wandert nach „Läuft“ – Claude arbeitet weiter.", pw)
          + '</div>'
          + '<div style="position: absolute; left: 1060px; top: 300px; width: 468px; display: grid; gap: 14px">'
          + '<span style="font-size: 120px; line-height: 0.9; font-weight: 750; letter-spacing: -4px; color: var(--color-brand)">2</span>'
          + '<p style="margin: 0; font-size: 22px; line-height: 1.3; font-weight: 600">Taps von der Benachrichtigung bis zur Antwort.</p>'
          + '<p style="margin: 0; font-size: 15px; line-height: 1.5; color: var(--color-ink-muted)">Vorher: App öffnen, Space wählen, Sitzung finden, zur Frage scrollen, antworten. '
            'Jetzt trägt jede Benachrichtigung die Frage und ihre Optionen – das Sheet ist dieselbe Komponente wie die Inbox-Karte.</p>'
          + f'<div style="display: flex; gap: 8px; flex-wrap: wrap">{pill("Fragen")}{pill("Freigaben")}{pill("Ergebnisse")}{pill("auch auf der Apple Watch", "brand")}</div></div>')
    dw = 435
    f2 = (flow_head(2, "Neue Sitzung mit Ticket", "⌘K versteht Tickets: Space, Branch und Kontext kommen aus TENDR-418 – nichts abtippen.", metric("1 Befehl · 0 Kontext tippen"), 900)
          + '<div style="position: absolute; left: 72px; top: 980px; display: flex; align-items: flex-start">'
          + step(crop(overlay(inbox_desktop(), palette()), 300, 60, 680, 640, 0.64), "1", "⌘K · „neue sitzung tendr-418“", "Die Palette findet das Ticket und schlägt die Sitzung mit Ticket als erste Aktion vor.", dw) + arrow()
          + step(crop(overlay(inbox_desktop(), new_session_dialog()), 300, 40, 680, 640, 0.64), "2", "Kontext prüfen, ⌘⏎", "Space, Modell, Agent und Worktree-Branch sind vorbelegt; Beschreibung und Kriterien gehen mit.", dw) + arrow()
          + step(crop(new_session_chat(), 248, 0, 1032, 820, 0.4215), "3", "omp legt los", "Die erste Nachricht trägt das Ticket als Anhang. Der Agent arbeitet – nur diese Zeile glüht.", dw)
          + '</div>')
    f3 = (flow_head(3, "Live unterwegs", "Orb halten, sprechen, Sitzung per Stimme wechseln – das Handy kann in der Tasche bleiben.", metric("freihändig", "--color-live"), 1510)
          + '<div style="position: absolute; left: 72px; top: 1590px; display: flex; align-items: flex-start">'
          + step(phone_mini(f3_start(), ps), "1", "Orb halten", "Der Live-Orb sitzt in der Mitte der Tab-Leiste – auf jedem Bildschirm.", pw) + arrow()
          + step(phone_mini(f3_live(), ps), "2", "Fragen", "Live hört im Space zu, in dem du warst, und antwortet gesprochen.", pw) + arrow()
          + step(phone_mini(f3_switch(), ps), "3", "„Wechsel zu …“", "Sitzungswechsel per Stimme; der Chip oben zeigt immer, mit wem du sprichst.", pw) + arrow()
          + step(phone_mini(f3_pocket(), ps), "4", "In der Tasche", "Live-Aktivität auf dem Sperrbildschirm: Status, Wellenform, Beenden.", pw)
          + '</div>'
          + '<div style="position: absolute; left: 1290px; top: 1600px; width: 238px; display: grid; gap: 14px">'
          + '<span style="font-size: 120px; line-height: 0.9; font-weight: 750; letter-spacing: -4px; color: var(--color-live)">0</span>'
          + '<p style="margin: 0; font-size: 20px; line-height: 1.3; font-weight: 600">Blicke aufs Display, sobald Live läuft.</p>'
          + '<p style="margin: 0; font-size: 15px; line-height: 1.5; color: var(--color-ink-muted)">Sprachbefehle statt Knöpfe – Live kennt alle Sitzungen auf allen Maschinen.</p>'
          + '<div style="display: flex; gap: 8px; flex-wrap: wrap">' + "".join(pill(t, "live") for t in ("„Wie weit ist …?“", "„Wechsel zu …“", "„Lies vor“", "„Erlaube das“")) + '</div></div>')
    return frame("Flows", head + f1 + f2 + f3, h=2180)


# ---------------------------------------------------------------- Umsetzung

PHASES = [
    ("Phase 1", "Shell + Inbox", "M", "Fühlt sich sofort neu an",
     ["Neue Seitenleiste: Maschinen, Inbox, Übersicht, Spaces, Suche", "Kopfzeile mit ⌘K-Feld", "Inbox als Startseite – Fragen und Freigaben direkt beantworten", "Tokens dunkel + hell"],
     ["app.css → Hollr-Next-Tokens", "views/Shell.svelte", "SpacesSidebar.svelte", "ServerTabs.svelte → Maschinen-Wechsel", "neu: views/Inbox.svelte", "CommandPalette.svelte"],
     ["Design/Tokens.swift · Palette.swift", "Views/InboxSection.swift → InboxView", "App/RootView.swift"]),
    ("Phase 2", "Lesespalte + Inspector", "L", "Der größte Brocken",
     ["Chat in 760-px-Spalte", "Werkzeug-Schritte zu einer Zeile pro Runde", "Schwebender Composer", "Inspector: Git · Dateien · Browser · Info"],
     ["components/AgentView.svelte", "TimelineView.svelte", "chat/ToolCalls.svelte → Schritt-Zeile", "Composer.svelte", "GitPanel · FilePreview · BrowserPanel → Inspector"],
     ["Views/AgentDetailView.swift", "Views/ConversationViews.swift", "Views/Composer.swift"]),
    ("Phase 3", "Live + iPhone-Tab-Leiste", "M", "Stimme wird ein Ort",
     ["Live-Orb in Seitenleiste und Tab-Leiste", "Live-Vollbild mit Transkript", "Sitzungswechsel per Stimme", "Antworten aus der Benachrichtigung"],
     ["LiveBar.svelte → Live-Karte", "VoicePill.svelte · LiveMark.svelte", "ReadAloud.svelte"],
     ["RootView.swift → Tab-Leiste mit Orb", "Live/ · Voice/ → Vollbild", "Widgets → Live-Aktivität", "NotifyExtension → Antwort-Aktionen"]),
    ("Phase 4", "Einstellungen + Werkzeuge", "S", "Aufräumen im neuen Kleid",
     ["Einstellungen als ruhige Karten", "Server-Info, Werkzeuge, Hintergrund-Jobs", "Plugins/Sandcastle in der Shell"],
     ["views/settings/*.svelte", "views/Tools.svelte · ServerInfo.svelte", "views/PluginView.svelte"],
     ["Views/SettingsView.swift", "Views/ServerInfoView.swift · ServersView.swift", "Views/PluginsView.swift"]),
]


def cover_plan():
    head = ('<header style="position: absolute; left: 72px; top: 64px; width: 1456px; display: flex; align-items: flex-end; justify-content: space-between">'
            f'<div>{eyebrow("Umsetzung")}<h2 style="margin: 10px 0 0; font-size: 56px; line-height: 1; letter-spacing: -1.6px; font-weight: 700">In vier Phasen</h2></div>'
            '<p style="margin: 0; max-width: 560px; color: var(--color-ink-muted); font-size: 17px; line-height: 1.45">Jede Phase ist für sich auslieferbar. Schon nach Phase 1 '
            'fühlt sich Hollr neu an – Desktop (Svelte) und iPhone (SwiftUI) ziehen jeweils gemeinsam nach.</p></header>')
    colw, gap = 344, 26
    line = ('<span style="position: absolute; left: 90px; top: 251px; width: 1420px; height: 2px; '
            'background: linear-gradient(90deg, var(--color-brand), color-mix(in srgb, var(--color-brand) 15%, transparent))"></span>')
    cols = ""
    for i, (ph, title, size, tag, what, desk, ios) in enumerate(PHASES):
        x = 72 + i * (colw + gap)
        tone = {"S": "success", "M": "waiting", "L": "danger"}[size]
        node = (f'<span style="position: absolute; left: {x + 10}px; top: 240px; width: 24px; height: 24px; border-radius: 50%; box-sizing: border-box; '
                f'background: {"var(--color-brand)" if i == 0 else "var(--color-surface)"}; box-shadow: 0 0 0 2px var(--color-brand){", var(--glow-working)" if i == 0 else ""}"></span>')
        def lst(items, mono_=False):
            st = "font: 12px/1.45 var(--font-mono); color: var(--color-ink-muted)" if mono_ else "font-size: 14px; line-height: 1.45; color: var(--color-ink)"
            return '<ul style="margin: 0; padding: 0; list-style: none; display: grid; gap: 5px">' + "".join(
                f'<li style="display: flex; gap: 8px; {st}"><span style="color: var(--color-ink-dim)">{"·" if mono_ else "–"}</span><span>{t}</span></li>' for t in items) + '</ul>'
        cols += node + (
            f'<article style="position: absolute; left: {x}px; top: 290px; width: {colw}px; height: 640px; box-sizing: border-box; padding: 22px; border-radius: var(--radius-dialog); '
            f'background: var(--color-surface-raised); box-shadow: var(--shadow-card); display: flex; flex-direction: column; gap: 16px">'
            f'<div style="display: flex; align-items: center; justify-content: space-between"><span style="font: 600 12px/1 var(--font-mono); color: var(--color-brand); letter-spacing: 0.5px">{ph.upper()}</span>'
            f'<span style="display: inline-flex; align-items: center; gap: 8px; font-size: 12px; color: var(--color-ink-dim)">Aufwand'
            f'<span style="display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 8px; font-weight: 750; font-size: 14px; '
            f'background: color-mix(in srgb, var({TONES[tone]}) 14%, transparent); color: var({TONES[tone]})">{size}</span></span></div>'
            f'<div><h3 style="margin: 0; font-size: var(--text-heading); line-height: 1.15; letter-spacing: var(--tracking-heading); font-weight: 650">{title}</h3>'
            f'<p style="margin: 6px 0 0; font-size: var(--text-note); color: var(--color-ink-muted)">{tag}</p></div>'
            f'{lst(what)}'
            f'<div style="margin-top: auto; display: grid; gap: 14px">'
            f'<div style="display: grid; gap: 8px; padding: 12px 14px; border-radius: var(--radius-row); background: var(--color-field)">'
            f'<span style="display: inline-flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 650; color: var(--color-ink)">{ic("laptop", 14)}Desktop · Svelte</span>{lst(desk, True)}</div>'
            f'<div style="display: grid; gap: 8px; padding: 12px 14px; border-radius: var(--radius-row); background: var(--color-field)">'
            f'<span style="display: inline-flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 650; color: var(--color-ink)">{ic("phone", 14)}iOS · SwiftUI</span>{lst(ios, True)}</div>'
            '</div></article>')
    foot = ('<p style="position: absolute; left: 72px; top: 952px; margin: 0; font-size: var(--text-note); color: var(--color-ink-muted)">'
            f'{ic("layers", 15, style="vertical-align: -3px; margin-right: 8px")}Grundlage für alle Phasen: eine Token-Quelle (<code style="font-family: var(--font-mono)">theme.css</code>) → '
            '<code style="font-family: var(--font-mono)">app.css</code> auf dem Desktop und <code style="font-family: var(--font-mono)">Tokens.swift</code> auf dem iPhone, dunkel und hell.</p>')
    return frame("Umsetzung", head + line + cols + foot, h=1010)


# ---------------------------------------------------------------- System · Muster

def bar(w, h=8, tone="var(--color-wash)", r=4, extra=""):
    return f'<span style="display: block; width: {w}px; height: {h}px; border-radius: {r}px; background: {tone}; flex: none; {extra}"></span>'


def text_lines(widths, gap=7, tone="color-mix(in srgb, var(--color-ink) 16%, transparent)"):
    return f'<div style="display: grid; gap: {gap}px">' + "".join(bar(w, 6, tone, 3) for w in widths) + '</div>'


def schematic(inner, h=178):
    return (f'<div style="position: relative; height: {h}px; border-radius: 12px; overflow: hidden; background: var(--color-surface); '
            f'box-shadow: inset 0 0 0 1px var(--color-border-strong)">{inner}</div>')


def tile(title, spec, inner):
    return (f'<div style="display: grid; gap: 10px; width: 344px">{schematic(inner)}'
            f'<div><b style="font-size: 14px; font-weight: 650">{title}</b><p style="margin: 2px 0 0; font-size: 12px; line-height: 1.4; color: var(--color-ink-muted)">{spec}</p></div></div>')


def sys_patterns(theme):
    A = "position: absolute; box-sizing: border-box;"
    shell = (f'<div style="{A} left: 0; top: 0; width: 66px; height: 178px; background: var(--color-sidebar); padding: 10px 8px; display: grid; align-content: start; gap: 6px">'
             + bar(30, 6, "var(--color-ink-dim)") + bar(50, 10, "var(--color-wash)", 4) + bar(44, 6) + bar(46, 6) + bar(40, 6) + '</div>'
             + f'<div style="{A} left: 76px; top: 8px; width: 170px; height: 16px; display: flex; justify-content: center"><span style="width: 86px; height: 12px; border-radius: 4px; background: var(--color-field)"></span></div>'
             + f'<div style="{A} left: 86px; top: 38px">{bar(60, 10, "var(--color-ink-muted)")}<div style="height: 10px"></div>{text_lines([150, 130, 140])}</div>'
             + f'<div style="{A} left: 252px; top: 0; width: 92px; height: 178px; background: var(--color-sidebar); padding: 10px 8px; display: grid; align-content: start; gap: 6px">'
             + bar(76, 12, "var(--color-field)", 6) + text_lines([70, 60, 66]) + '</div>'
             + f'<span style="{A} left: 10px; bottom: 8px; font: 10px/1 var(--font-mono); color: var(--color-ink-dim)">248</span>'
             + f'<span style="{A} left: 160px; bottom: 8px; font: 10px/1 var(--font-mono); color: var(--color-ink-dim)">fluid</span>'
             + f'<span style="{A} left: 286px; bottom: 8px; font: 10px/1 var(--font-mono); color: var(--color-ink-dim)">360</span>')
    reading = (f'<div style="{A} left: 82px; top: 16px; width: 180px; display: grid; gap: 10px">'
               f'<div style="justify-self: end">{bar(90, 18, "var(--color-field)", 8)}</div>'
               f'<div style="display: flex; align-items: center; gap: 6px; height: 16px; padding: 0 6px; border-radius: 6px; background: var(--color-surface-raised)">{bar(80, 5)}</div>'
               f'{bar(70, 8, "var(--color-ink-muted)")}{text_lines([180, 170, 120])}</div>'
               f'<div style="{A} left: 76px; bottom: 12px; width: 192px; height: 34px; border-radius: 12px; background: var(--color-elevated); box-shadow: var(--shadow-float)"></div>'
               f'<span style="{A} left: 82px; top: 4px; width: 180px; height: 1px; background: repeating-linear-gradient(90deg, var(--color-brand) 0 4px, transparent 4px 8px)"></span>'
               f'<span style="{A} left: 150px; top: 6px; font: 9px/1 var(--font-mono); color: var(--color-brand)">760</span>')
    insp = (f'<div style="{A} left: 12px; top: 14px">{text_lines([170, 150, 160, 120, 150])}</div>'
            f'<div style="{A} left: 194px; top: 0; width: 150px; height: 178px; background: var(--color-sidebar); padding: 10px; display: grid; align-content: start; gap: 8px">'
            '<div style="display: flex; gap: 2px; padding: 2px; border-radius: 99px; background: var(--color-field)">'
            + "".join(f'<span style="flex: 1; height: 14px; border-radius: 99px; {"background: var(--color-elevated); box-shadow: var(--shadow-card)" if i == 0 else ""}"></span>' for i in range(4))
            + '</div>'
            + "".join(f'<div style="display: flex; align-items: center; gap: 6px; height: 20px; padding: 0 6px; border-radius: 6px; {"background: var(--color-accent)" if i == 1 else ""}">'
                      f'{bar(8, 8, "var(--color-diff-added)" if i % 2 else "var(--color-status-waiting)", 2)}{bar(70, 5)}</div>' for i in range(4))
            + '</div>')
    sheet = (f'<div style="{A} left: 112px; top: 10px; width: 120px; height: 200px; border-radius: 20px; background: var(--color-surface); box-shadow: 0 0 0 3px var(--color-field); overflow: hidden">'
             f'<div style="padding: 24px 10px 0">{bar(50, 10, "var(--color-ink-muted)")}<div style="height: 8px"></div>{text_lines([90, 80, 96])}</div>'
             f'<div style="{A} left: 0; top: 0; width: 120px; height: 200px; background: var(--color-scrim)"></div>'
             f'<div style="{A} left: 0; bottom: 0; width: 120px; height: 110px; border-radius: 16px 16px 0 0; background: var(--color-elevated); box-shadow: var(--shadow-overlay); padding: 6px 10px; display: grid; align-content: start; gap: 8px">'
             f'<span style="justify-self: center; width: 24px; height: 4px; border-radius: 2px; background: var(--color-border-strong)"></span>{bar(80, 8, "var(--color-ink-muted)")}'
             f'{bar(100, 16, "var(--color-brand)", 6)}{bar(100, 16, "var(--color-field)", 6)}</div></div>')
    dialog = (f'<div style="{A} left: 14px; top: 14px">{text_lines([300, 260, 280, 200, 290, 240])}</div>'
              f'<div style="{A} left: 0; top: 0; width: 344px; height: 178px; background: var(--color-scrim)"></div>'
              f'<div style="{A} left: 82px; top: 30px; width: 180px; height: 118px; border-radius: 14px; background: var(--color-elevated); box-shadow: var(--shadow-overlay); padding: 14px; display: grid; align-content: start; gap: 8px">'
              f'{bar(90, 10, "var(--color-ink-muted)")}{text_lines([150, 120])}<div style="display: flex; justify-content: flex-end; gap: 6px; margin-top: 8px">{bar(40, 16, "var(--color-field)", 6)}{bar(50, 16, "var(--color-brand)", 6)}</div></div>')
    empty = ('<div style="display: grid; justify-items: center; align-content: center; gap: 8px; height: 178px; text-align: center">'
             f'<span style="width: 44px; height: 44px; border-radius: 50%; background: color-mix(in srgb, var(--color-success) 14%, transparent); color: var(--color-success); display: inline-flex; align-items: center; justify-content: center">{ic("check", 22, stroke=2.2)}</span>'
             '<b style="font-size: 15px">Alles erledigt</b><span style="font-size: 12px; color: var(--color-ink-muted)">Nichts wartet auf dich. 4 Sitzungen laufen.</span>'
             f'{btn("Übersicht öffnen", small=True)}</div>')
    skel_row = lambda w: (f'<div style="display: flex; align-items: center; gap: 10px; height: 36px; padding: 0 10px; border-radius: 10px; background: var(--color-surface-raised)">'
                          f'{bar(20, 20, "var(--color-field)", 6)}<div style="display: grid; gap: 5px">{bar(w, 7, "var(--color-field)")}{bar(w - 50, 5, "var(--color-wash)")}</div></div>')
    skeleton = (f'<div style="padding: 14px; display: grid; gap: 8px">{skel_row(160)}{skel_row(200)}{skel_row(130)}</div>'
                f'<span style="{A} left: 0; top: 0; width: 344px; height: 178px; background: linear-gradient(100deg, transparent 30%, color-mix(in srgb, var(--color-ink) 6%, transparent) 50%, transparent 70%)"></span>')
    def grp(y, label, n):
        return (f'<span style="{A} left: 14px; top: {y}px; font-size: 9px; font-weight: 700; letter-spacing: 0.5px; color: var(--color-ink-dim)">{label}</span>'
                + "".join(f'<span style="{A} left: {14 + i * 108}px; top: {y + 14}px; width: 100px; height: 40px; border-radius: 10px; background: var(--color-surface-raised); box-shadow: var(--shadow-card)"></span>' for i in range(n)))
    spacing = (grp(12, "BRAUCHT DICH", 3) + grp(100, "LÄUFT", 2)
               + f'<span style="{A} left: 240px; top: 72px; width: 1px; height: 24px; background: var(--color-brand)"></span>'
               + f'<span style="{A} left: 248px; top: 78px; font: 10px/1 var(--font-mono); color: var(--color-brand)">32 px Abstand</span>')
    tiles = [
        tile("Shell-Raster", "Seitenleiste 248 · Kopfzeile 52 · Inhalt fluid · Inspector 360 (optional). Keine Trennlinien, die Flächen-Stufe ist die Kante.", shell),
        tile("Lesespalte", "760 px mittig, Schritte als eine Zeile, Composer schwebt 20 px über dem Rand (elevated + shadow-float).", reading),
        tile("Inspector", "Rechte Spalte 360, sidebar-Fläche, Segmente Git · Dateien · Browser · Info, ausgewählte Zeile accent.", insp),
        tile("Sheet (iPhone)", "Von unten, radius-xl oben, Griff 36 × 5, Scrim darunter. Für Antworten, Filter, Aktionen.", sheet),
        tile("Dialog auf Scrim", "color-scrim über allem, Dialog elevated · radius-dialog · shadow-overlay, Hauptaktion rechts.", dialog),
        tile("Leerer Zustand", "Ein Symbol in Status-Wash, ein Satz, höchstens ein Knopf. Ruhig, nie leer-weiß.", empty),
        tile("Lade-Skelett", "Form der echten Zeilen in field/wash, ein weicher Glanz läuft durch. Kein Spinner für Listen.", skeleton),
        tile("Abstände statt Rahmen", "Gruppen trennen sich durch 24–32 px und eine kleine Überschrift, nicht durch Kästen.", spacing),
    ]
    return f'<div style="display: grid; grid-template-columns: 344px 344px; gap: 26px 16px">{"".join(tiles)}</div>'
# ---------------------------------------------------------------- Inhalt (index of all next-* pages)

AREAS = [("Start & Inbox", ("next-inbox", "next-shell"), "inbox"), ("Chat", ("next-chat",), "message"), ("Terminal", ("next-terminal",), "terminal"),
         ("Spaces", ("next-spaces",), "layers"), ("Git & Suche", ("next-git", "next-search"), "git"), ("Einstellungen & Server", ("next-settings",), "settings"),
         ("Overlays & Live", ("next-overlays",), "mic"), ("iPhone", ("next-iphone",), "phone"), ("iPad", ("next-ipad",), "tablet"),
         ("Mac & Sandcastle", ("next-mac",), "castle"), ("Prototyp", ("next-prototype",), "play"), ("System", ("next-system",), "grid"), ("Cover", ("next-cover",), "star")]


def read_pages():
    import glob
    import os
    pages = {}
    for path in sorted(glob.glob(f"{ROOT}/pages/next-*.html")):
        name = os.path.basename(path)[:-5]
        titles = re.findall(r'data-artboard="([^"]*)"', open(path).read())
        if name == "next-cover-2" and "Inhalt" not in titles:
            titles.append("Inhalt")
        pages[name] = titles
    return pages


def page_sort(name):
    m = re.fullmatch(r"(.*?)(?:-(\d+))?", name)
    return (m.group(1), int(m.group(2) or 1))


def chip(t):
    light = re.search(r"\b[Hh]ell\b", t)
    mark = '<span style="width: 6px; height: 6px; border-radius: 50%; background: var(--color-ink); box-shadow: inset 0 0 0 1px var(--color-ink-dim); flex: none"></span>' if light else ""
    return (f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 9px; border-radius: 7px; background: var(--color-field); '
            f'color: var(--color-ink-muted); font-size: 12px; white-space: nowrap">{mark}{esc(t)}</span>')


def cover_index():
    pages = read_pages()
    groups, used = [], set()
    for area, prefixes, icon in AREAS:
        names = sorted((n for n in pages if any(n == p or n.startswith(p + "-") for p in prefixes)), key=page_sort)
        used.update(names)
        if names:
            groups.append((area, icon, names))
    rest = sorted((n for n in pages if n not in used), key=page_sort)
    if rest:
        groups.append(("Weitere", "more", rest))
    colw = 708

    def est(names):  # rough height of a group, to balance the two columns
        h = 64
        for n in names:
            width, lines = 0, 1
            for t in pages[n]:
                w = len(t) * 6.6 + 26
                if width + w > colw - 176:
                    lines, width = lines + 1, 0
                width += w
            h += 18 + lines * 30
        return h + 24

    cols, heights = [[], []], [0, 0]
    for g in groups:
        i = 0 if heights[0] <= heights[1] else 1
        cols[i].append(g)
        heights[i] += est(g[2])

    def group_html(area, icon, names):
        n_frames = sum(len(pages[n]) for n in names)
        rows = "".join(
            f'<div style="display: flex; align-items: flex-start; gap: 16px; padding: 10px 0">'
            f'<div style="width: 160px; flex: none; display: grid; gap: 2px; padding-top: 3px"><span style="font: 500 13px/1.3 var(--font-mono); color: var(--color-ink)">{n}.html</span>'
            f'<span style="font-size: 11.5px; color: var(--color-ink-dim)">{len(pages[n])} {"Frame" if len(pages[n]) == 1 else "Frames"}</span></div>'
            f'<div style="flex: 1; display: flex; flex-wrap: wrap; gap: 6px">{"".join(chip(t) for t in pages[n])}</div></div>' for n in names)
        return (f'<section style="padding: 18px 20px 10px; border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
                f'<header style="display: flex; align-items: center; gap: 10px; padding-bottom: 6px"><span style="width: 28px; height: 28px; border-radius: 8px; background: var(--color-accent); '
                f'color: var(--color-brand); display: inline-flex; align-items: center; justify-content: center">{ic(icon, 15)}</span>'
                f'<h3 style="margin: 0; flex: 1; font-size: var(--text-title); font-weight: 650">{area}</h3>'
                f'<span style="font-size: 12px; color: var(--color-ink-dim)">{len(names)} {"Seite" if len(names) == 1 else "Seiten"} · {n_frames} {"Frame" if n_frames == 1 else "Frames"}</span></header>{rows}</section>')

    total_p, total_f = len(pages), sum(len(v) for v in pages.values())
    n_iphone = sum(1 for v in pages.values() for t in v if t.startswith("iPhone") or t.startswith("Apple Watch"))
    n_light = sum(1 for v in pages.values() for t in v if re.search(r"\b[Hh]ell\b", t))
    stats = "".join(f'<div style="display: grid; gap: 2px"><span style="font-size: 34px; line-height: 1; font-weight: 700; letter-spacing: -0.8px">{v}</span>'
                    f'<span style="font-size: 12px; color: var(--color-ink-dim)">{k}</span></div>'
                    for v, k in [(total_p, "Seiten"), (total_f, "Frames"), (len(groups), "Bereiche"), (n_iphone, "iPhone & Watch"), (n_light, "hell")])
    head = ('<header style="display: flex; align-items: flex-end; justify-content: space-between; margin-bottom: 40px">'
            f'<div>{eyebrow("Hollr Next")}<div style="display: flex; align-items: center; gap: 18px; margin-top: 10px">'
            '<img src="../assets/next/hollr-icon.png" width="60" height="60" alt="Hollr-App-Icon" style="display: block; width: 60px; height: 60px; flex: none; border-radius: 14px; box-shadow: 0 0 0 1px var(--color-border-strong)">'
            '<h2 style="margin: 0; font-size: 56px; line-height: 1; letter-spacing: -1.6px; font-weight: 700">Inhalt</h2></div>'
            '<p style="margin: 14px 0 0; font-size: 15px; color: var(--color-ink-muted)">Alle Seiten des Redesigns nach Bereich – Dateiname, Anzahl Frames, Frame-Titel. '
            f'{chip("hell")} markiert helle Varianten.</p></div><div style="display: flex; gap: 40px">{stats}</div></header>')
    body = ('<div style="display: flex; align-items: flex-start; gap: 40px">'
            + "".join(f'<div style="width: {colw}px; display: grid; gap: 20px">{"".join(group_html(*g) for g in col)}</div>' for col in cols) + '</div>')
    return (f'<section data-artboard="Inhalt" data-design-system="hollr-next" style="box-sizing: border-box; width: 1600px; padding: 72px; '
            f'background: var(--color-surface); color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body)">\n{head}{body}\n</section>\n')


# ---------------------------------------------------------------- write

def main():
    cover = page([cover_title(), cover_principles(), cover_ba_chat(), cover_ba_inbox(), cover_nav()], "Präsentation")
    cover2 = page([cover_index(), cover_flows(), cover_plan()], "Inhalt, Flows und Umsetzung")
    system = page([split("Farben", sys_colors, 960), split("Schrift, Radien, Tiefe", sys_type, 1000),
                   split("Bedienelemente", sys_controls, 900), split("Bausteine", sys_blocks, 1000), split("Muster", sys_patterns, 1220)], "Design-System")
    for name, html in [("next-cover", cover), ("next-cover-2", cover2), ("next-system", system)]:
        path = f"{ROOT}/pages/{name}.html"
        try:
            old = open(path).read()
        except FileNotFoundError:
            old = ""
        # frames that survive keep their ids (Recto assigned them on the last parse)
        for title, nid in re.findall(r'data-artboard="([^"]*)"[^>]*?data-node-id="([^"]*)"', old):
            html = html.replace(f'data-artboard="{title}" ', f'data-artboard="{title}" data-node-id="{nid}" ', 1)
        open(path, "w").write(html)
        print(name, len(html.encode()) // 1024, "KB")


if __name__ == "__main__":
    main()
