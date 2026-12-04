import sys, random
sys.path.insert(0, "/tmp/hollr-next")
from next_kit import *

ROOT = "/Users/martin/projects/hollr/design/pages/"

EXTRA = {
    "mic-off": "M2 2l20 20M18.89 13.23A7 7 0 0 0 19 12v-2M5 10v2a7 7 0 0 0 12 5M15 9.34V5a3 3 0 0 0-5.68-1.33M9 9v3a3 3 0 0 0 5.12 2.12M12 19v3",
    "minimize": "M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3",
    "fingerprint": "M2 12C2 6.5 6.5 2 12 2a10 10 0 0 1 8 4M5 19.5C5.5 18 6 15 6 12c0-.7.12-1.37.34-2M17.29 21.02c.12-.6.43-2.3.5-3.02M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4M8.65 22c.21-.66.45-1.32.57-2M14 13.12c0 2.38 0 6.38-1 8.88M2 16h.01M21.8 16c.2-2 .131-5.354 0-6M9 6.8a6 6 0 0 1 9 5.2c0 .47 0 1.17-.02 2",
    "cpu": "M6 6h12v12H6zM9 9h6v6H9zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4",
    "skip-back": "M19 20 9 12l10-8zM5 19V5",
    "skip-fwd": "M5 4l10 8-10 8zM19 5v14",
    "square": "M6 6h12v12H6z",
    "corner": "M9 10l-5 5 5 5M20 4v7a4 4 0 0 1-4 4H4",
    "hash": "M4 9h16M4 15h16M10 3 8 21M16 3l-2 18",
    "at": "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-3.92 7.94",
    "loader": "M21 12a9 9 0 1 1-6.22-8.56",
    "captions": "M3 5h18v14H3zM7 15h4M15 15h2M7 11h2M13 11h4",
    "hand": "M18 11V6a2 2 0 0 0-4 0v5M14 10V4a2 2 0 0 0-4 0v6M10 10.5V6a2 2 0 0 0-4 0v8M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15",
    "qr": "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM20 14v.01M14 20h.01M17 17h4v4",
    "keyboard": "M2 6h20v12H2zM6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10",
}
ICONS.update(EXTRA)

W = "var(--color-wash)"


def wash(var, pct=14, base="transparent"):
    return f"color-mix(in srgb, var({var}) {pct}%, {base})"


def span1(t, style=""):
    return f'<span style="flex: 1{"; " + style if style else ""}">{t}</span>'


def kbd(t, big=False):
    s = "min-width: 22px; height: 22px; font-size: 12px; padding: 0 6px" if not big else "min-width: 30px; height: 28px; font-size: 13px; padding: 0 8px"
    return (f'<span style="display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; {s}; border-radius: 6px; '
            f'background: var(--color-field); box-shadow: inset 0 -1px 0 var(--color-border-strong), inset 0 0 0 1px var(--color-border); color: var(--color-ink-muted); '
            f'font-family: var(--font-body); font-weight: 500; flex: none">{t}</span>')


def hint(keys, label):
    return f'<span style="display: inline-flex; align-items: center; gap: 6px">{"".join(kbd(k) for k in keys)}<span>{label}</span></span>'


def mono(t, color="var(--color-ink-muted)", size="var(--text-body-sm)"):
    return f'<code style="font-family: var(--font-mono); font-size: {size}; color: {color}">{t}</code>'


# ---------------------------------------------------------------- background: a chat session

def composer_tools(model="claude-opus-4-5", pct="46 %", waiting=False):
    """The one composer toolbar: attach, slash, model, context, mic, send."""
    send = ("background: var(--color-field); color: var(--color-ink-dim);" if waiting else "background: var(--color-brand); color: var(--color-on-brand);")
    return (f'<div style="display: flex; align-items: center; gap: 6px; color: var(--color-ink-dim)">{ic("paperclip", 16)}{ic("slash", 16)}'
            f'<span style="flex: 1"></span>{mono(model)}<span style="font-size: 12px">{pct}</span>{ic("mic", 16)}'
            f'<span style="width: 32px; height: 32px; border-radius: 50%; {send} display: inline-flex; align-items: center; justify-content: center">{ic("clock" if waiting else "send", 16)}</span></div>')


def chat_bg(sel=False, bar=True, ph="Nachricht an omp …"):
    s1 = ('<span style="background: color-mix(in srgb, var(--color-brand) 30%, transparent); border-radius: 3px">Das Codefeld nimmt jetzt sechs Ziffern, springt automatisch weiter</span>'
          if sel else "Das Codefeld nimmt jetzt sechs Ziffern, springt automatisch weiter")
    user = lambda t: (f'<div style="align-self: flex-end; max-width: 520px; padding: 10px 14px; border-radius: 18px 18px 6px 18px; background: var(--color-field); '
                      f'font-size: var(--text-body); line-height: 1.5">{t}</div>')
    para = lambda t: f'<p style="margin: 0; font-size: var(--text-body); line-height: 1.6; color: var(--color-ink)">{t}</p>'
    summary = ('<div style="display: flex; align-items: center; gap: 10px; height: 36px; padding: 0 12px; border-radius: var(--radius-row); background: var(--color-surface-raised); '
               f'font-size: var(--text-note); color: var(--color-ink-muted)">{ic("layers", 14)}<span style="flex: 1">12 Schritte · 3 Dateien · Tests grün</span>'
               f'<span style="color: var(--color-success)">{ic("check", 14)}</span>{ic("chevron-down", 14)}</div>')
    composer = ('<div style="position: absolute; left: 50%; bottom: 20px; width: 760px; margin-left: -380px; box-sizing: border-box; padding: 14px 16px 10px; border-radius: var(--radius-composer); '
                'background: var(--color-elevated); box-shadow: var(--shadow-float)">'
                f'<div style="height: 22px; margin-bottom: 8px; color: var(--color-ink-dim); font-size: var(--text-body)">{ph}</div>'
                + composer_tools() + '</div>')
    return (
        '<div style="display: flex; flex-direction: column; gap: 18px; width: 760px; margin: 0 auto; padding: 20px 0 0; box-sizing: border-box">'
        + user("Bau den Kopplungscode im Desktop-Dialog ein: sechs Ziffern, gilt 10 Minuten, Einfügen per Knopf.")
        + summary
        + para(f'Ich habe {mono("PairDialog.svelte", "var(--color-ink)")} angepasst: {s1} und akzeptiert eingefügte Links. Die Tests in {mono("pair.test.ts", "var(--color-ink)")} laufen grün.')
        + user("Super. Zeig mir noch kurz den Diff für die Eingabeformatierung.")
        + para(f'Hier die Änderung an {mono("onCodeInput", "var(--color-ink)")}: Nicht-Ziffern fallen raus, nach der dritten Ziffer kommt ein schmaler Abstand, maximal sechs Zeichen.')
        + '</div>' + (composer if bar else "")
    )


CHAT_CRUMBS = (f'<span style="width: 3px; height: 14px; border-radius: 2px; background: var(--color-hue-cyan)"></span><span>tendr</span>'
               f'{ic("chevron-right", 13)}{badge("omp", 20)}<b style="color: var(--color-ink); font-weight: 600">TENDR-412 Pairing-Code</b>')
CHAT_ACTIONS = btn("", "ghost", "git") + btn("", "ghost", "file") + btn("", "ghost", "globe") + btn("", "ghost", "panel-right")


def shell(title, overlay, theme="hollr-next", main=None, live=False, nav="space", space="tendr", session="TENDR-412 Pairing-Code", crumbs=CHAT_CRUMBS, inbox_count=2,
          machines=None, live_label="hollr"):
    html = desktop(title, main if main is not None else chat_bg(), nav=nav, crumbs=crumbs, actions=CHAT_ACTIONS, theme=theme,
                   space=space, session=session, live=live, inbox_count=inbox_count, machines=machines, live_label=live_label)
    i = html.rfind("</main>")
    return html[:i] + overlay + "\n" + html[i:]


def scrim(inner, align="flex-start", pad_top=84, blur=4):
    return (f'<div aria-label="Abdunkelung" style="position: absolute; left: 0; top: 0; width: 1280px; height: 820px; box-sizing: border-box; display: flex; justify-content: center; '
            f'align-items: {align}; padding-top: {pad_top}px; background: var(--color-scrim); backdrop-filter: blur({blur}px)">\n{inner}\n</div>')


def dialog(inner, width, style=""):
    return (f'<section role="dialog" style="width: {width}px; flex: none; box-sizing: border-box; border-radius: var(--radius-dialog); background: var(--color-elevated); '
            f'box-shadow: var(--shadow-overlay), inset 0 0 0 1px var(--color-border); overflow: hidden; {style}">\n{inner}\n</section>')


def dhead(icon, title, sub="", tone="--color-brand"):
    ico = (f'<span style="width: 36px; height: 36px; border-radius: var(--radius-md); background: {wash(tone, 16)}; color: var({tone}); display: inline-flex; '
           f'align-items: center; justify-content: center; flex: none">{ic(icon, 18)}</span>') if icon else ""
    s = f'<span style="font-size: var(--text-note); color: var(--color-ink-muted)">{sub}</span>' if sub else ""
    return (f'<header style="display: flex; align-items: center; gap: 12px; padding: 20px 20px 0 24px">{ico}'
            f'<div style="flex: 1; display: grid; gap: 1px"><h2 style="margin: 0; font-size: var(--text-title); font-weight: 600; letter-spacing: var(--tracking-heading)">{title}</h2>{s}</div>'
            f'{kbd("Esc")}{btn("", "ghost", "x", True)}</header>')


def dfoot(left, right):
    return (f'<footer style="display: flex; align-items: center; gap: 8px; padding: 14px 20px 14px 24px; background: color-mix(in srgb, var(--color-surface) 30%, transparent); '
            f'box-shadow: inset 0 1px 0 var(--color-border)"><div style="flex: 1; display: flex; align-items: center; gap: 10px; font-size: var(--text-body-sm); color: var(--color-ink-dim)">{left}</div>{right}</footer>')


def label(t, right=""):
    return (f'<div style="display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 6px; font-size: var(--text-body-sm); font-weight: 550; color: var(--color-ink-muted)">'
            f'<span>{t}</span><span style="font-weight: 400; color: var(--color-ink-dim)">{right}</span></div>')


def field(inner, focus=False, h=36, style=""):
    ring = "box-shadow: inset 0 0 0 1px var(--color-brand), 0 0 0 3px var(--color-accent);" if focus else "box-shadow: inset 0 0 0 1px var(--color-border);"
    return (f'<div style="display: flex; align-items: center; gap: 8px; height: {h}px; padding: 0 12px; box-sizing: border-box; border-radius: var(--radius-md); '
            f'background: var(--color-field); {ring} font-size: var(--text-body); {style}">{inner}</div>')


def segmented(items, sel, h=30, grow=False):
    out = []
    for it in items:
        on = it == sel
        st = "background: var(--color-elevated); color: var(--color-ink); box-shadow: var(--shadow-card), inset 0 0 0 1px var(--color-border);" if on else "color: var(--color-ink-muted);"
        out.append(f'<span style="{"flex: 1; " if grow else ""}display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: {h - 6}px; padding: 0 12px; '
                   f'border-radius: var(--radius-pill); font-size: var(--text-body-sm); font-weight: 550; {st}">{it}</span>')
    return (f'<div style="display: flex; align-items: center; gap: 2px; height: {h}px; padding: 3px; box-sizing: border-box; border-radius: var(--radius-pill); '
            f'background: var(--color-field)">{"".join(out)}</div>')


def caret():
    return '<span style="display: inline-block; width: 2px; height: 18px; margin-left: 1px; background: var(--color-brand); vertical-align: -3px"></span>'


# ================================================================ 1 ⌘K
def cmdk():
    def section(title, n):
        return (f'<div style="display: flex; align-items: center; gap: 8px; padding: 12px 12px 4px; color: var(--color-ink-dim); font-size: var(--text-caption); '
                f'font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase"><span>{title}</span><span style="font-weight: 500; letter-spacing: 0">{n}</span></div>')

    def row(lead, title, meta, right="", sel=False):
        bg = "background: var(--color-accent);" if sel else ""
        return (f'<div style="display: flex; align-items: center; gap: 10px; height: 40px; padding: 0 12px; border-radius: var(--radius-row); {bg}">{lead}'
                f'<span style="flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 8px; white-space: nowrap; overflow: hidden">'
                f'<span style="font-size: var(--text-body); font-weight: 500; color: var(--color-ink)">{title}</span>'
                f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-dim); overflow: hidden; text-overflow: ellipsis">{meta}</span></span>{right}</div>')

    hl = lambda t: f'<mark style="background: color-mix(in srgb, var(--color-brand) 26%, transparent); color: var(--color-ink); border-radius: 3px; padding: 0 1px">{t}</mark>'
    sq = lambda name, col="var(--color-ink-muted)": (f'<span style="width: 24px; height: 24px; border-radius: var(--radius-sm); background: var(--color-field); color: {col}; '
                                                       f'display: inline-flex; align-items: center; justify-content: center; flex: none">{ic(name, 14)}</span>')
    scopes = "".join(
        f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border-radius: var(--radius-pill); font-size: var(--text-body-sm); font-weight: 550; '
        f'{"background: var(--color-ink); color: var(--color-surface);" if i == 0 else "background: var(--color-field); color: var(--color-ink-muted);"}">{t}'
        f'<span style="opacity: 0.6; font-weight: 500">{n}</span></span>'
        for i, (t, n) in enumerate([("Alles", 9), ("Sitzungen", 2), ("Dateien", 3), ("Befehle", 3), ("Server", 1)]))
    left = (
        '<div style="width: 460px; flex: none; box-sizing: border-box; padding: 4px 8px 8px; display: flex; flex-direction: column">'
        + section("Sitzungen", "2")
        + row(badge("omp"), f'TENDR-412 {hl("Pair")}ing-Code', "tendr · workr", pill("arbeitet", "working", True), True)
        + row(badge("claude"), f'{hl("Pair")}-Dialog Review', "hollr · mac-mini", pill("wartet", "waiting", True))
        + section("Dateien", "3")
        + row(sq("file"), f'{hl("Pair")}Dialog.svelte', "hollr / src/lib/pair", mono("geändert", "var(--color-warning)", "11px"))
        + row(sq("file"), f'{hl("Pair")}Model.swift', "hollr / ios/Sources/Hollr/Pair")
        + row(sq("file"), f'{hl("pair")}.test.ts', "hollr / src/lib/pair")
        + section("Befehle", "3")
        + row(sq("link", "var(--color-brand)"), f'Server kop{hl("p")}eln …', f'Link, QR oder Code', kbd("⌘⇧P"))
        + row(sq("plus", "var(--color-brand)"), f'Neue Sitzung', "mit Kontext aus TENDR-412", kbd("⌘N"))
        + section("Server", "1")
        + row(sq("server", "var(--color-live)"), f'workr · Gekoppelte Geräte', "3 Geräte · Tailscale · online", "")
        + '</div>')
    preview = (
        '<aside style="flex: 1; min-width: 0; box-sizing: border-box; padding: 18px 20px; background: color-mix(in srgb, var(--color-surface) 35%, transparent); '
        'box-shadow: inset 1px 0 0 var(--color-border); display: flex; flex-direction: column; gap: 14px">'
        f'<div style="display: flex; align-items: center; gap: 10px">{badge("omp", 32)}<div style="display: grid; gap: 1px"><b style="font-size: var(--text-subheading); font-weight: 600">TENDR-412 Pairing-Code</b>'
        f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-dim)">tendr · workr · seit 14 min</span></div></div>'
        f'<div style="display: flex; flex-wrap: wrap; gap: 6px">{pill("arbeitet", "working", True)}{pill("claude-opus-4-5")}{pill("46 % Kontext")}</div>'
        '<div style="display: grid; gap: 6px"><div style="display: flex; justify-content: space-between; font-size: var(--text-body-sm); color: var(--color-ink-muted)"><span>Plan · II. iPhone</span><span>3 / 4</span></div>'
        '<div style="height: 4px; border-radius: 2px; background: var(--color-wash)"><div style="width: 196px; height: 4px; border-radius: 2px; background: var(--color-status-working)"></div></div></div>'
        '<div style="padding: 12px 14px; border-radius: var(--radius-row); background: var(--color-surface-raised); box-shadow: var(--shadow-card); font-size: var(--text-note); line-height: 1.55; color: var(--color-ink-muted)">'
        '<span style="display: block; margin-bottom: 4px; font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; color: var(--color-ink-dim)">Zuletzt</span>'
        'Der Ablauf nach 10 Minuten ist drin und getestet. Offen ist noch die Meldung in der iPhone-App bei abgelaufenem Code.</div>'
        f'<div style="display: flex; align-items: center; gap: 8px; font-size: var(--text-body-sm); color: var(--color-ink-muted)">{ic("loader", 14, "var(--color-status-working)")}'
        f'<span style="flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{mono("xcodebuild -scheme Hollr")} läuft · 18 s</span></div>'
        '<span style="flex: 1"></span>'
        '<div style="display: grid; gap: 6px; font-size: var(--text-body-sm); color: var(--color-ink-muted)">'
        f'<div style="display: flex; justify-content: space-between"><span>Öffnen</span>{kbd("↵")}</div>'
        f'<div style="display: flex; justify-content: space-between"><span>Als Nebenchat</span><span style="display: flex; gap: 3px">{kbd("⌘")}{kbd("⇧")}{kbd("L")}</span></div>'
        f'<div style="display: flex; justify-content: space-between"><span>Live: halten und sprechen</span><span style="display: flex; gap: 3px">{kbd("⌥")}{kbd("Space")}</span></div></div>'
        '</aside>')
    inner = (
        '<div style="display: flex; align-items: center; gap: 12px; height: 60px; padding: 0 20px; box-shadow: inset 0 -1px 0 var(--color-border)">'
        f'{ic("search", 20, "var(--color-ink-muted)")}<span style="flex: 1; font-size: var(--text-title); font-weight: 450">pair{caret()}</span>{kbd("Esc")}</div>'
        f'<div style="display: flex; gap: 6px; padding: 12px 20px 4px">{scopes}</div>'
        f'<div style="display: flex; height: 462px">{left}{preview}</div>'
        '<footer style="display: flex; align-items: center; gap: 18px; height: 44px; padding: 0 20px; box-shadow: inset 0 1px 0 var(--color-border); font-size: var(--text-body-sm); color: var(--color-ink-dim)">'
        + hint(["↑", "↓"], "wählen") + hint(["↵"], "öffnen") + hint(["⇥"], "Bereich")
        + '<span style="flex: 1"></span>'
        + f'<span>{mono("&gt;", "var(--color-ink)")} Befehle · {mono("@", "var(--color-ink)")} Dateien · {mono("#", "var(--color-ink)")} Tickets · {mono("!", "var(--color-ink)")} Server</span></footer>')
    return shell("⌘K · Befehle", scrim(dialog(inner, 820), pad_top=64))


# ================================================================ 2 Neue Sitzung
def new_session(theme="hollr-next"):
    def agent_card(agent, name, ver, desc, sel=False):
        st = ("background: color-mix(in srgb, var(--color-brand) 10%, var(--color-surface-raised)); box-shadow: inset 0 0 0 1.5px var(--color-brand), 0 0 0 4px var(--color-accent);"
              if sel else "background: var(--color-surface-raised); box-shadow: var(--shadow-card), inset 0 0 0 1px var(--color-border);")
        chk = (f'<span style="position: absolute; right: 12px; top: 12px; width: 20px; height: 20px; border-radius: 50%; background: var(--color-brand); color: var(--color-on-brand); '
               f'display: inline-flex; align-items: center; justify-content: center">{ic("check", 12, stroke=2.5)}</span>') if sel else ""
        return (f'<div style="position: relative; display: flex; flex-direction: column; gap: 10px; height: 132px; padding: 14px; box-sizing: border-box; border-radius: var(--radius-lg); {st}">'
                f'{chk}{badge(agent, 36)}<div style="display: grid; gap: 2px"><div style="display: flex; align-items: baseline; gap: 6px"><b style="font-size: var(--text-subheading); font-weight: 600">{name}</b>'
                f'{mono(ver, "var(--color-ink-dim)", "11px")}</div><span style="font-size: var(--text-body-sm); line-height: 1.4; color: var(--color-ink-muted)">{desc}</span></div></div>')

    cards = ('<div style="display: grid; grid-template-columns: 176px 176px 176px 176px; gap: 12px">'
             + agent_card("omp", "omp", "0.42.1", "Plant, baut, testet. MCP · 3 verbunden", True)
             + agent_card("claude", "Claude Code", "2.0.34", "Claude Max 20× · Opus und Sonnet")
             + agent_card("codex", "Codex", "0.63.0", "ChatGPT Pro · gpt-5.1-codex")
             + agent_card("shell", "Terminal", "zsh", "Leere Shell im herdr-Pane")
             + '</div>')
    hue = lambda v: f'<span style="width: 3px; height: 14px; border-radius: 2px; background: var({v}); flex: none"></span>'
    dd = lambda: ic("chevron-down", 14, "var(--color-ink-dim)")
    row1 = ('<div style="display: grid; grid-template-columns: 228px 228px 268px; gap: 12px">'
            f'<div>{label("Space")}{field(hue("--color-hue-cyan") + span1("tendr") + dd())}</div>'
            f'<div>{label("Server", "12 ms")}{field(dot("live", 7) + span1("workr") + dd())}</div>'
            f'<div>{label("Arbeitskopie")}{segmented(["Ordner", ic("branch", 13) + "Worktree"], ic("branch", 13) + "Worktree", 36, True)}</div></div>')
    row2 = ('<div style="display: grid; grid-template-columns: 468px 268px; gap: 12px">'
            f'<div>{label("Modell")}{field(ic("cpu", 15, "var(--color-ink-muted)") + mono("claude-opus-4-5", "var(--color-ink)", "13px") + span1("· 200k Kontext · Standard für omp", "font-size: 12px; color: var(--color-ink-dim)") + dd())}</div>'
            f'<div>{label("Thinking")}{segmented(["aus", "niedrig", "mittel", "hoch"], "hoch", 36, True)}</div></div>')
    branch = (f'<div style="display: flex; align-items: center; gap: 8px; margin-top: -4px; font-size: var(--text-body-sm); color: var(--color-ink-dim)">{ic("branch", 13)}'
              f'Neuer Branch {mono("tendr/TENDR-412-pairing-code", "var(--color-ink)")} von {mono("main")} · Ordner {mono("~/worktrees/tendr-412")}</div>')
    prompt = ('<div>' + label("Erste Nachricht", "optional · leer = Sitzung wartet") +
              '<div style="box-sizing: border-box; padding: 12px 14px 10px; border-radius: var(--radius-lg); background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-brand), 0 0 0 3px var(--color-accent)">'
              '<p style="margin: 0; min-height: 44px; font-size: var(--text-body); line-height: 1.55">Bau den Kopplungscode fertig: nach 10 Minuten ungültig, Meldung in der iPhone-App auf Deutsch anpassen. Erst Plan, dann Code.' + caret() + '</p>'
              f'<div style="display: flex; align-items: center; gap: 6px; margin-top: 10px">'
              f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 8px; border-radius: var(--radius-sm); background: {wash("--color-hue-cyan", 16)}; color: var(--color-hue-cyan); font-size: 12px; font-weight: 550">{ic("hash", 12)}TENDR-412 Pairing-Code</span>'
              f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 8px; border-radius: var(--radius-sm); background: var(--color-wash); color: var(--color-ink-muted); font-size: 12px">{ic("file", 12)}PairDialog.svelte</span>'
              f'<span style="flex: 1"></span><span style="color: var(--color-ink-dim); display: inline-flex; gap: 10px">{ic("at", 16)}{ic("paperclip", 16)}{ic("mic", 16)}</span></div></div></div>')
    body = (f'<div style="display: flex; flex-direction: column; gap: 18px; padding: 18px 24px 22px">{cards}{row1}{branch}{row2}{prompt}</div>')
    inner = (dhead("plus", "Neue Sitzung", "Agent wählen, Ort festlegen, loslegen")
             + body
             + dfoot(f'{ic("star", 14)}<span>Vorlage: <b style="color: var(--color-ink-muted); font-weight: 550">Ticket bauen</b></span>{ic("chevron-down", 13)}',
                     btn("Abbrechen") + f'<span role="button" style="display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 8px 0 14px; border-radius: var(--radius-md); background: var(--color-brand); color: var(--color-on-brand); font-size: var(--text-note); font-weight: 600">omp starten<span style="font-size: 11px; padding: 1px 5px; border-radius: 5px; background: rgb(0 0 0 / 14%)">⌘↵</span></span>'))
    return shell("Neue Sitzung · Hell" if theme == "hollr-next-light" else "Neue Sitzung", scrim(dialog(inner, 800), pad_top=40), theme=theme)


# ================================================================ 3 Modell wechseln
def model_switch():
    def mrow(name, mid, ctx, note="", sel=False, cur=False):
        bg = "background: var(--color-accent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-brand) 45%, transparent);" if sel else ""
        r = (f'<span style="color: var(--color-brand)">{ic("check", 16, stroke=2.25)}</span>' if sel else
             (pill("aktuell") if cur else ""))
        return (f'<div style="display: flex; align-items: center; gap: 12px; height: 48px; padding: 0 12px; border-radius: var(--radius-row); {bg}">'
                f'<div style="flex: 1; min-width: 0; display: grid; gap: 1px"><span style="font-size: var(--text-body); font-weight: 550">{name}</span>'
                f'<span style="display: flex; gap: 8px; align-items: baseline">{mono(mid, "var(--color-ink-dim)", "11.5px")}<span style="font-size: 11.5px; color: var(--color-ink-dim)">{note}</span></span></div>'
                f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted); font-variant-numeric: tabular-nums">{ctx}</span>{r}</div>')

    sec = lambda t: f'<div style="padding: 10px 12px 2px; color: var(--color-ink-dim); font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase">{t}</div>'
    lst = ('<div style="padding: 0 12px 8px; display: flex; flex-direction: column">'
           + sec("Zuletzt")
           + mrow("Claude Opus 4.5", "claude-opus-4-5", "200k", "· Thinking hoch", cur=True)
           + mrow("GPT-5.1 Codex", "gpt-5.1-codex", "400k")
           + sec("Anthropic")
           + mrow("Claude Sonnet 4.5", "claude-sonnet-4-5", "1M", "· schneller, günstiger", sel=True)
           + mrow("Claude Haiku 4.5", "claude-haiku-4-5", "200k")
           + sec("OpenAI")
           + mrow("GPT-5.1", "gpt-5.1", "400k")
           + sec("Google")
           + mrow("Gemini 3 Pro", "gemini-3-pro", "1M")
           + '</div>')
    top = ('<div style="display: flex; gap: 10px; padding: 16px 24px 6px">'
           + field(ic("search", 15, "var(--color-ink-dim)") + '<span style="flex: 1; color: var(--color-ink-dim)">Modell suchen …</span>', True, style="flex: 1")
           + '</div>'
           f'<div style="display: flex; align-items: center; gap: 10px; padding: 8px 24px 4px"><span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">Thinking</span>'
           f'{segmented(["aus", "niedrig", "mittel", "hoch"], "hoch", 30)}<span style="flex: 1"></span>{btn("Liste neu laden", "ghost", "refresh", True)}</div>')
    note = (f'<div style="display: flex; gap: 10px; align-items: flex-start; margin: 0 24px 16px; padding: 10px 12px; border-radius: var(--radius-row); background: {wash("--color-success", 10)}; '
            f'font-size: var(--text-body-sm); line-height: 1.45; color: var(--color-ink-muted)"><span style="color: var(--color-success); margin-top: 1px">{ic("check-circle", 15)}</span>'
            f'<span>Der Verlauf passt: <b style="color: var(--color-ink); font-weight: 550">92k von 1M</b> Kontext. Der Wechsel greift ab der nächsten Nachricht.</span></div>')
    inner = (dhead("cpu", "Modell wechseln", "omp · TENDR-412 Pairing-Code") + top + lst + note
             + dfoot("Nur für diese Sitzung – omps Standard bleibt.", btn("Abbrechen") + btn("Wechseln", "primary")))
    return shell("Modell wechseln", scrim(dialog(inner, 560), pad_top=30))


# ================================================================ 4 Server koppeln
def qr_svg(size=148, seed=7):
    random.seed(seed)
    n = 25
    c = size / n
    rects = []
    for y in range(n):
        for x in range(n):
            finder = any(fx <= x < fx + 7 and fy <= y < fy + 7 for fx, fy in ((0, 0), (n - 7, 0), (0, n - 7)))
            if finder:
                lx, ly = (x % (n - 7) if x >= n - 7 else x), (y % (n - 7) if y >= n - 7 else y)
                lx = x - (n - 7) if x >= n - 7 else x
                ly = y - (n - 7) if y >= n - 7 else y
                on = lx in (0, 6) or ly in (0, 6) or (2 <= lx <= 4 and 2 <= ly <= 4)
            else:
                on = random.random() < 0.48
            if on:
                rects.append(f"M{x*c:.1f} {y*c:.1f}h{c:.1f}v{c:.1f}h-{c:.1f}z")
    return (f'<svg width="{size}" height="{size}" viewBox="0 0 {size} {size}" aria-label="QR-Code" style="flex: none; display: block">'
            f'<path d="{"".join(rects)}" fill="#0a0b0f"/></svg>')


def pair():
    digit = lambda d, focus=False: (
        f'<span style="display: inline-flex; align-items: center; justify-content: center; width: 52px; height: 64px; box-sizing: border-box; border-radius: var(--radius-row); '
        f'background: var(--color-field); font: 600 30px/1 var(--font-mono); color: var(--color-ink); '
        f'{"box-shadow: inset 0 0 0 1.5px var(--color-brand), 0 0 0 4px var(--color-accent);" if focus else "box-shadow: inset 0 0 0 1px var(--color-border);"}">{d}</span>')
    code = ('<div style="display: flex; align-items: center; gap: 8px">' + digit("4") + digit("8") + digit("2")
            + '<span style="width: 10px; height: 2px; border-radius: 1px; background: var(--color-ink-dim); margin: 0 2px"></span>'
            + digit("9") + digit("1") + digit(f'3', True) + '</div>')
    left = (
        '<div style="flex: 1; display: flex; flex-direction: column; gap: 18px; padding: 20px 24px 24px">'
        + segmented([ic("keyboard", 13) + "Code", ic("link", 13) + "Link", ic("qr", 13) + "QR mit iPhone"], ic("keyboard", 13) + "Code", 34, True)
        + '<div><p style="margin: 0 0 12px; font-size: var(--text-body); line-height: 1.5; color: var(--color-ink-muted)">Tipp den sechsstelligen Code ein, den '
        + mono("hollr pair", "var(--color-ink)", "13px") + ' auf dem Server zeigt.</p>' + code
        + f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 12px; font-size: var(--text-body-sm); color: var(--color-success)">{ic("check-circle", 14)}'
        f'<span>Code gefunden · <b style="font-weight: 600">workr</b> <span style="color: var(--color-ink-dim)">über Tailscale 100.84.12.7</span></span></div></div>'
        + f'<div>{label("Dieser Computer heißt auf dem Server")}{field(span1("Martins MacBook Pro") + ic("edit", 14, "var(--color-ink-dim)"))}'
        f'<div style="margin-top: 6px; font-size: var(--text-body-sm); color: var(--color-ink-dim)">Sichtbar in {mono("hollr devices")} · jederzeit widerrufbar</div></div>'
        + f'<div style="display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px; border-radius: var(--radius-row); background: var(--color-wash); font-size: var(--text-body-sm); line-height: 1.45; color: var(--color-ink-muted)">'
        f'<span style="color: var(--color-ink-dim); margin-top: 1px">{ic("globe", 14)}</span><span>Von unterwegs: am Server <b style="color: var(--color-ink); font-weight: 550">Tailscale / Fernzugriff</b> wählen und Tailscale auf diesem Computer verbinden.</span></div>'
        + '</div>')
    term = (
        '<div style="width: 300px; flex: none; box-sizing: border-box; padding: 20px; background: color-mix(in srgb, var(--color-surface) 55%, transparent); box-shadow: inset 1px 0 0 var(--color-border); display: flex; flex-direction: column; gap: 12px">'
        + caption("Auf dem Server", pill("workr", "live", True))
        + '<div style="padding: 14px; border-radius: var(--radius-row); background: var(--color-term-bg); box-shadow: inset 0 0 0 1px var(--color-border); font: 12px/1.6 var(--font-mono); color: var(--color-ink-muted)">'
        '<div><span style="color: var(--color-live)">martin@workr</span> <span style="color: var(--color-ink-dim)">~</span> $ <span style="color: var(--color-ink)">hollr pair</span></div>'
        '<div style="display: flex; justify-content: center; margin: 12px 0; padding: 10px; border-radius: 8px; background: #ffffff">' + qr_svg(132) + '</div>'
        '<div>Code&nbsp;&nbsp;<span style="color: var(--color-ink); font-weight: 700; letter-spacing: 2px">482 913</span></div>'
        '<div>noch 4:12 · einmalig</div>'
        '<div style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis">Link&nbsp;&nbsp;hollr://pair/workr?c=482913</div></div>'
        + f'<div style="display: flex; gap: 8px; align-items: flex-start; font-size: var(--text-body-sm); line-height: 1.45; color: var(--color-ink-muted)">{ic("phone", 15, "var(--color-ink-dim)")}'
        '<span>iPhone? Den QR-Code mit der Kamera scannen – fertig.</span></div>'
        + '</div>')
    inner = (dhead("link", "Server koppeln", "Verbindet diesen Computer mit einem Hollr-Server")
             + f'<div style="display: flex; margin-top: 16px; box-shadow: inset 0 1px 0 var(--color-border)">{left}{term}</div>'
             + dfoot(f'{ic("chevron-right", 13)}<span>Noch kein Hollr auf dem Server?</span>{mono("curl -fsSL hollr.dev/i | sh", "var(--color-ink-muted)", "11.5px")}{ic("copy", 13)}',
                     btn("Abbrechen") + btn("Koppeln", "primary")))
    return shell("Server koppeln", scrim(dialog(inner, 780), pad_top=70))


# ================================================================ 5 Bestätigen
def confirm():
    sess = ('<div style="display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: var(--radius-row); background: var(--color-surface-raised); box-shadow: var(--shadow-card)">'
            f'{badge("omp", 32)}<div style="flex: 1; display: grid; gap: 2px"><b style="font-size: var(--text-body); font-weight: 600">TENDR-412 Pairing-Code</b>'
            f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">tendr · workr · {mono("xcodebuild")} läuft seit 18 s</span></div>{pill("arbeitet", "working", True)}</div>')
    check = lambda on, t: (f'<div style="display: flex; align-items: center; gap: 10px; font-size: var(--text-note); color: var(--color-ink-muted)">'
                           f'<span style="width: 18px; height: 18px; border-radius: 5px; box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; '
                           f'{"background: var(--color-brand); color: var(--color-on-brand);" if on else "box-shadow: inset 0 0 0 1.5px var(--color-border-strong);"}">{ic("check", 12, stroke=2.5) if on else ""}</span><span>{t}</span></div>')
    inner = (
        '<div style="display: flex; flex-direction: column; align-items: flex-start; gap: 14px; padding: 24px 24px 20px">'
        f'<span style="width: 44px; height: 44px; border-radius: 50%; background: {wash("--color-danger", 14)}; color: var(--color-danger); display: inline-flex; align-items: center; justify-content: center">{ic("alert", 20)}</span>'
        '<div style="display: grid; gap: 6px"><h2 style="margin: 0; font-size: var(--text-heading); font-weight: 650; letter-spacing: var(--tracking-heading)">Sitzung beenden?</h2>'
        '<p style="margin: 0; font-size: var(--text-body); line-height: 1.55; color: var(--color-ink-muted)">omp arbeitet gerade. Beenden stoppt den Agent und den laufenden Build – der Verlauf bleibt lesbar.</p></div>'
        + sess
        + '<div style="display: grid; gap: 10px; padding-top: 2px">'
        + check(True, f'Worktree {mono("tendr-412")} behalten (2 ungesicherte Änderungen)')
        + check(False, "herdr-Pane ebenfalls schließen")
        + '</div></div>'
        + dfoot(hint(["⌘", "⏎"], "bestätigt"), btn("Abbrechen") + '<span role="button" style="display: inline-flex; align-items: center; height: 32px; padding: 0 14px; border-radius: var(--radius-md); background: var(--color-danger); color: #fff; font-size: var(--text-note); font-weight: 600">Sitzung beenden</span>'))
    return shell("Bestätigen", scrim(dialog(inner, 480), align="center", pad_top=0))


# ================================================================ 6 Eingabe (hell)
def input_dialog():
    sug = lambda t: f'<span style="display: inline-flex; align-items: center; height: 26px; padding: 0 10px; border-radius: var(--radius-pill); background: var(--color-field); box-shadow: inset 0 0 0 1px var(--color-border); font-size: var(--text-body-sm); color: var(--color-ink-muted)">{t}</span>'
    sel = '<span style="background: color-mix(in srgb, var(--color-brand) 24%, transparent); border-radius: 2px">TENDR-412 Pairing-Code</span>'
    inner = (dhead("edit", "Sitzung umbenennen", "omp · tendr · workr")
             + '<div style="display: flex; flex-direction: column; gap: 14px; padding: 18px 24px 22px">'
             + '<div>' + label("Name", "erscheint in Seitenleiste, Inbox und herdr") + field(f'<span style="flex: 1">{sel}{caret()}</span>', True, 40) + '</div>'
             + '<div><div style="margin-bottom: 8px; font-size: var(--text-body-sm); color: var(--color-ink-dim)">Vorschläge aus dem Verlauf</div>'
             + f'<div style="display: flex; flex-wrap: wrap; gap: 6px">{sug("Kopplungscode 10 min")}{sug("TENDR-412 iPhone-Meldung")}{sug("Pairing: Ablauf + Fehlertext")}</div></div>'
             + '</div>'
             + dfoot(hint(["↵"], "übernehmen"), btn("Abbrechen") + btn("Umbenennen", "primary")))
    return shell("Eingabe · Hell", scrim(dialog(inner, 500), align="center", pad_top=0), theme="hollr-next-light")


# ================================================================ 7 App gesperrt
def locked():
    stat = lambda n, t, tone: (f'<div style="display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 14px; border-radius: var(--radius-pill); background: var(--color-surface-raised); '
                               f'box-shadow: var(--shadow-card); font-size: var(--text-note); color: var(--color-ink-muted)">{dot(tone, 7)}<b style="color: var(--color-ink); font-weight: 600">{n}</b>{t}</div>')
    inner = (
        '<div style="display: flex; flex-direction: column; align-items: center; gap: 22px; width: 520px">'
        '<div style="position: relative; width: 132px; height: 132px; display: flex; align-items: center; justify-content: center">'
        '<span style="position: absolute; left: 0; top: 0; width: 132px; height: 132px; border-radius: 50%; background: radial-gradient(circle, color-mix(in srgb, var(--color-brand) 22%, transparent), transparent 70%)"></span>'
        f'<span style="position: relative; width: 92px; height: 92px; border-radius: 50%; background: var(--color-elevated); box-shadow: var(--shadow-float), inset 0 0 0 1px color-mix(in srgb, var(--color-brand) 40%, transparent); '
        f'display: inline-flex; align-items: center; justify-content: center; color: var(--color-brand)">{ic("fingerprint", 44, stroke=1.5)}</span></div>'
        '<div style="display: grid; justify-items: center; gap: 8px; text-align: center"><h1 style="margin: 0; font-size: var(--text-display); line-height: var(--leading-display); letter-spacing: var(--tracking-display); font-weight: 650">Hollr ist gesperrt</h1>'
        '<p style="margin: 0; font-size: var(--text-subheading); color: var(--color-ink-muted)">Deine Agents arbeiten auf den Servern weiter.</p></div>'
        f'<div style="display: flex; gap: 8px">{stat("3", "arbeiten", "working")}{stat("2", "warten auf dich", "waiting")}{stat("2", "Server online", "live")}</div>'
        '<div style="display: grid; justify-items: center; gap: 10px; margin-top: 6px">'
        f'<span role="button" style="display: inline-flex; align-items: center; gap: 10px; height: 44px; padding: 0 22px; border-radius: var(--radius-row); background: var(--color-brand); color: var(--color-on-brand); font-size: var(--text-subheading); font-weight: 600; box-shadow: var(--shadow-float)">{ic("fingerprint", 18)}Mit Touch ID entsperren</span>'
        f'<span style="font-size: var(--text-note); color: var(--color-ink-muted)">oder Mac-Passwort verwenden</span></div></div>')
    foot = (f'<div style="position: absolute; left: 0; bottom: 28px; width: 1280px; display: flex; justify-content: center; gap: 6px; font-size: var(--text-body-sm); color: var(--color-ink-dim)">'
            f'{ic("lock", 13)}<span>Sperrt nach 30 Sekunden im Hintergrund · Inhalte bleiben verborgen, auch in Benachrichtigungen</span></div>')
    ov = ('<div aria-label="Sperre" style="position: absolute; left: 0; top: 0; width: 1280px; height: 820px; display: flex; align-items: center; justify-content: center; '
          'background: linear-gradient(var(--color-scrim), var(--color-scrim)), var(--color-scrim); backdrop-filter: blur(28px) saturate(0.6)">' + inner + foot + '</div>')
    return shell("App gesperrt", ov)


# ================================================================ 8 Tipp
def tip():
    tips = [("command", "Alles mit ⌘K", True), ("mic", "Halten und sprechen", None), ("inbox", "Inbox zuerst", False), ("panel-right", "Diff im Inspector", False), ("phone", "iPhone koppeln", False)]
    lst = ""
    for i, (icn, t, st) in enumerate(tips):
        cur = st is None
        bg = "background: var(--color-accent); color: var(--color-ink);" if cur else "color: var(--color-ink-muted);"
        mark = (f'<span style="color: var(--color-success)">{ic("check", 14, stroke=2.25)}</span>' if st else
                f'<span style="font-size: 11px; color: var(--color-ink-dim)">{i + 1}</span>')
        lst += (f'<div style="display: flex; align-items: center; gap: 10px; height: 38px; padding: 0 10px; border-radius: var(--radius-row); {bg} font-size: var(--text-note); font-weight: 500">'
                f'{ic(icn, 15)}<span style="flex: 1">{t}</span>{mark}</div>')
    side = (f'<aside style="width: 220px; flex: none; box-sizing: border-box; padding: 20px 12px; background: color-mix(in srgb, var(--color-surface) 35%, transparent); box-shadow: inset -1px 0 0 var(--color-border); display: flex; flex-direction: column; gap: 2px">'
            f'<div style="display: flex; align-items: center; gap: 8px; padding: 0 10px 12px; font-size: var(--text-note); font-weight: 600; color: var(--color-brand)">{ic("sparkles", 15)}Neu und praktisch</div>{lst}'
            f'<span style="flex: 1"></span><div style="padding: 0 10px; font-size: var(--text-body-sm); color: var(--color-ink-dim)">Hollr 0.63 · 5 Tipps</div></aside>')
    orb = ('<span style="width: 72px; height: 72px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--color-live) 65%, white), var(--color-live) 70%); '
           f'box-shadow: var(--glow-live), 0 0 60px color-mix(in srgb, var(--color-live) 35%, transparent); display: inline-flex; align-items: center; justify-content: center; color: #04120b">{ic("mic", 28, stroke=2)}</span>')
    hero = ('<div style="position: relative; height: 230px; display: flex; align-items: center; justify-content: center; gap: 28px; '
            'background: radial-gradient(ellipse 380px 200px at 50% 60%, color-mix(in srgb, var(--color-live) 16%, transparent), transparent), var(--color-surface-raised)">'
            f'<span style="display: flex; gap: 8px; align-items: center">{kbd("⌥", True)}<span style="color: var(--color-ink-dim)">+</span>'
            f'<span style="display: inline-flex; align-items: center; justify-content: center; width: 150px; height: 44px; border-radius: 10px; background: var(--color-field); box-shadow: inset 0 -2px 0 var(--color-border-strong), inset 0 0 0 1px var(--color-border), 0 0 0 3px color-mix(in srgb, var(--color-live) 30%, transparent); font-size: 14px; color: var(--color-ink-muted)">Leertaste</span></span>'
            f'{orb}'
            '<span style="position: absolute; left: 0; bottom: 18px; width: 100%; text-align: center; font-size: var(--text-body-sm); color: var(--color-live)">● hört zu, solange du hältst</span></div>')
    main = ('<div style="flex: 1; display: flex; flex-direction: column">' + hero +
            '<div style="padding: 22px 28px 10px; display: grid; gap: 8px"><span style="font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; color: var(--color-ink-dim)">Tipp 2 von 5</span>'
            '<h2 style="margin: 0; font-size: var(--text-heading); font-weight: 650; letter-spacing: var(--tracking-heading)">Halten und sprechen</h2>'
            '<p style="margin: 0; font-size: var(--text-body); line-height: 1.6; color: var(--color-ink-muted)">Halte ⌥ Leertaste – egal, wo du in Hollr bist – und sprich mit der Sitzung, die gerade offen ist. Loslassen schickt ab. Für ein längeres Gespräch einmal doppelt tippen: Live bleibt an.</p></div>'
            '<span style="flex: 1"></span>'
            + dfoot("Nicht mehr automatisch zeigen", btn("Zurück", "ghost") + btn("Weiter", "primary")) + '</div>')
    return shell("Tipp", scrim(dialog(f'<div style="display: flex; height: 520px">{side}{main}</div>', 780), align="center", pad_top=0))


# ================================================================ 9 Benachrichtigung
def notif():
    def banner(agent, head, where, body, actions, glow=False, time="jetzt"):
        g = "box-shadow: var(--shadow-overlay), var(--glow-waiting);" if glow else "box-shadow: var(--shadow-overlay), inset 0 0 0 1px var(--color-border);"
        return (f'<div style="width: 380px; box-sizing: border-box; padding: 14px; border-radius: 18px; background: color-mix(in srgb, var(--color-elevated) 92%, transparent); backdrop-filter: blur(20px); {g}">'
                f'<div style="display: flex; gap: 12px">{badge(agent, 36)}<div style="flex: 1; min-width: 0; display: grid; gap: 2px">'
                f'<div style="display: flex; align-items: baseline; gap: 8px"><b style="flex: 1; font-size: var(--text-body); font-weight: 600">{head}</b><span style="font-size: 11px; color: var(--color-ink-dim)">{time}</span></div>'
                f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-dim)">{where}</span>'
                f'<p style="margin: 4px 0 0; font-size: var(--text-note); line-height: 1.5; color: var(--color-ink)">{body}</p></div></div>'
                f'<div style="display: flex; gap: 6px; margin-top: 12px">{actions}</div></div>')
    b1 = banner("omp", "Freigabe · omp", "TENDR-412 Pairing-Code · tendr · workr",
                f'Möchte {mono("git commit", "var(--color-ink)")} („Pairing: Ablauf-Meldung“) ausführen und den Branch pushen.',
                btn("Erlauben", "primary", small=True) + btn("Immer erlauben in tendr", small=True) + btn("Ablehnen", "ghost", small=True), True)
    b2 = banner("claude", "Claude Code ist fertig", "Recto-Export · hollr · mac-mini · 2 min",
                f'3 Dateien geändert, Tests grün {ic("check", 13, "var(--color-success)", style="vertical-align: -2px")}. Bereit zum Review.',
                btn("Diff ansehen", small=True) + btn("Später", "ghost", small=True), time="vor 2 min")
    more = (f'<div style="width: 380px; box-sizing: border-box; display: flex; align-items: center; gap: 8px; padding: 0 14px; height: 36px; border-radius: 14px; '
            f'background: color-mix(in srgb, var(--color-elevated) 70%, transparent); font-size: var(--text-body-sm); color: var(--color-ink-muted); box-shadow: inset 0 0 0 1px var(--color-border)">'
            f'{ic("inbox", 14)}<span style="flex: 1">+1 weitere in der Inbox</span><span style="color: var(--color-brand)">Alle öffnen</span></div>')
    stack = f'<div aria-label="Benachrichtigungen" style="position: absolute; left: 884px; top: 16px; display: flex; flex-direction: column; gap: 10px">{b1}{b2}{more}</div>'
    toast = (f'<div aria-label="Toast" style="position: absolute; left: 628px; bottom: 128px; display: flex; align-items: center; gap: 12px; height: 44px; padding: 0 8px 0 14px; border-radius: var(--radius-row); '
             f'background: var(--color-elevated); box-shadow: var(--shadow-menu), inset 0 0 0 1px var(--color-border); font-size: var(--text-note)">'
             f'<span style="color: var(--color-success)">{ic("check-circle", 16)}</span><span>Kopplungslink kopiert</span>{btn("Rückgängig", "ghost", small=True)}</div>')
    return shell("Benachrichtigung", stack + toast)


# ================================================================ 10 Vorlesen
def vorlesen(theme="hollr-next"):
    bars = "".join(f'<span style="width: 3px; height: {h}px; border-radius: 2px; background: var(--color-brand)"></span>' for h in (6, 12, 18, 10, 20, 14, 8, 16, 11, 5))
    hlsent = '<span style="background: color-mix(in srgb, var(--color-brand) 22%, transparent); color: var(--color-ink); border-radius: 4px; padding: 1px 2px">Das Codefeld nimmt jetzt sechs Ziffern, springt automatisch weiter</span>'
    panel = (
        '<div aria-label="Vorlesen" style="position: absolute; left: 484px; bottom: 140px; width: 560px; box-sizing: border-box; padding: 16px 18px; border-radius: var(--radius-xl); '
        'background: var(--color-elevated); box-shadow: var(--shadow-overlay), inset 0 0 0 1px var(--color-border); display: flex; flex-direction: column; gap: 12px">'
        f'<div style="display: flex; align-items: center; gap: 12px"><span style="display: inline-flex; align-items: center; gap: 2px; height: 24px; width: 46px; flex: none">{bars}</span>'
        '<div style="flex: 1; display: grid"><b style="font-size: var(--text-note); font-weight: 600">Liest vor</b><span style="font-size: var(--text-body-sm); color: var(--color-ink-dim)">omp · Absatz 2 von 3</span></div>'
        f'{segmented(["1×", "1,25×", "1,5×"], "1,25×", 28)}'
        f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border-radius: var(--radius-pill); background: var(--color-field); font-size: var(--text-body-sm); color: var(--color-ink-muted)">{ic("volume", 13)}Lena{ic("chevron-down", 12)}</span></div>'
        f'<p style="margin: 0; font-size: var(--text-subheading); line-height: 1.6; color: var(--color-ink-dim)">Ich habe PairDialog.svelte angepasst: {hlsent} und akzeptiert eingefügte Links. Die Tests laufen grün.</p>'
        '<div style="display: flex; align-items: center; gap: 10px"><span style="font-size: 11px; color: var(--color-ink-dim); font-variant-numeric: tabular-nums">0:07</span>'
        '<div style="position: relative; flex: 1; height: 4px; border-radius: 2px; background: var(--color-wash)"><div style="width: 168px; height: 4px; border-radius: 2px; background: var(--color-brand)"></div>'
        '<span style="position: absolute; left: 162px; top: -4px; width: 12px; height: 12px; border-radius: 50%; background: var(--color-ink); box-shadow: var(--shadow-card)"></span></div>'
        '<span style="font-size: 11px; color: var(--color-ink-dim); font-variant-numeric: tabular-nums">0:21</span></div>'
        '<div style="display: flex; align-items: center; gap: 6px">'
        f'{btn("Zusammenfassung vorlesen", "secondary", "sparkles", True)}{btn("Nachfragen", "ghost", "message", True)}<span style="flex: 1"></span>'
        f'{btn("", "ghost", "skip-back", True)}'
        f'<span style="width: 40px; height: 40px; border-radius: 50%; background: var(--color-brand); color: var(--color-on-brand); display: inline-flex; align-items: center; justify-content: center">{ic("pause", 16)}</span>'
        f'{btn("", "ghost", "skip-fwd", True)}{btn("", "ghost", "square", True)}</div></div>')
    toolbar = (
        '<div aria-label="Auswahl-Leiste" style="position: absolute; left: 600px; top: 172px; display: flex; align-items: center; gap: 2px; height: 36px; padding: 0 4px; border-radius: var(--radius-row); '
        'background: var(--color-elevated); box-shadow: var(--shadow-menu), inset 0 0 0 1px var(--color-border); font-size: var(--text-note)">'
        + "".join(f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border-radius: var(--radius-md); {s}">{ic(i, 14)}{t}</span>'
                  for i, t, s in (("volume", "Vorlesen", "background: var(--color-accent); color: var(--color-ink);"), ("message", "Nachfragen", "color: var(--color-ink-muted);"),
                                  ("edit", "Notiz", "color: var(--color-ink-muted);"), ("list", "Zusammenfassen", "color: var(--color-ink-muted);")))
        + '</div>')
    return shell("Vorlesen · Hell" if theme == "hollr-next-light" else "Vorlesen", toolbar + panel, main=chat_bg(True), theme=theme)


# ================================================================ 11/12 Live · Vollbild
def live(light=False, picker=False):
    theme = "hollr-next-light" if light else "hollr-next"
    speaking = light
    L = "var(--color-live)"
    # orb with breathing rings
    rings = ""
    for i, (sz, op) in enumerate(((420, 5), (350, 8), (290, 12))):
        off = (420 - sz) // 2
        rings += (f'<span style="position: absolute; left: {off}px; top: {off}px; width: {sz}px; height: {sz}px; box-sizing: border-box; border-radius: 50%; '
                  f'background: color-mix(in srgb, var(--color-live) {op}%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-live) {op + 10}%, transparent)"></span>')
    core = (f'<span style="position: absolute; left: 100px; top: 100px; width: 220px; height: 220px; border-radius: 50%; '
            + (f'background: radial-gradient(circle at 34% 28%, color-mix(in srgb, var(--color-live) 8%, white) 0, color-mix(in srgb, var(--color-live) 42%, white) 45%, color-mix(in srgb, var(--color-live) 82%, white) 100%); '
               if light else
               f'background: radial-gradient(circle at 34% 28%, color-mix(in srgb, var(--color-live) 40%, white) 0, var(--color-live) 46%, color-mix(in srgb, var(--color-live) 60%, #003d2a) 100%); ')
            + f'box-shadow: 0 0 80px color-mix(in srgb, var(--color-live) 45%, transparent), 0 0 0 1px color-mix(in srgb, var(--color-live) 60%, transparent), inset 0 -20px 40px rgb(0 0 0 / {8 if light else 18}%)"></span>')
    wave_h = (14, 26, 40, 30, 52, 36, 22, 44, 30, 18, 34, 24, 12) if not speaking else (10, 18, 28, 22, 34, 46, 38, 50, 32, 26, 40, 20, 14)
    wave = "".join(f'<span style="width: 6px; height: {h}px; border-radius: 3px; background: rgb(4 18 11 / 55%)"></span>' for h in wave_h)
    orb = (f'<div aria-label="Live-Orb" style="position: relative; width: 420px; height: 420px; flex: none">{rings}{core}'
           f'<span style="position: absolute; left: 100px; top: 100px; width: 220px; height: 220px; display: flex; align-items: center; justify-content: center; gap: 5px">{wave}</span></div>')
    state = ("omp spricht", "Einfach reinreden, um zu unterbrechen") if speaking else ("Hört zu …", "Sprich einfach – Pause von 1 s schickt ab")
    if speaking:
        caption_html = ('<p style="margin: 0; max-width: 680px; text-align: center; font-size: 26px; line-height: 1.4; font-weight: 500; letter-spacing: -0.3px; color: var(--color-ink)">'
                        'Erledigt: „Der Code ist abgelaufen.“ '
                        '<span style="color: var(--color-ink-dim)">Ich sag Bescheid, sobald der Build grün ist.</span></p>')
    else:
        caption_html = ('<p style="margin: 0; max-width: 680px; text-align: center; font-size: 26px; line-height: 1.4; font-weight: 500; letter-spacing: -0.3px; color: var(--color-ink)">'
                        'Dann pass die Meldung an. Auf Deutsch: Der Code ist abgelaufen, bitte am Mac '
                        '<span style="color: var(--color-ink-dim)">einen neuen anzeigen</span>'
                        '<span style="display: inline-block; width: 3px; height: 26px; margin-left: 4px; border-radius: 2px; background: var(--color-live); vertical-align: -4px"></span></p>')
    center = (
        '<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; padding-top: 4px">'
        + orb
        + f'<div style="display: flex; align-items: center; gap: 8px; margin-top: -18px; font-size: var(--text-subheading); font-weight: 600; color: {L}">{dot("live", 8, True)}{state[0]}</div>'
        + f'<div style="margin: 4px 0 18px; font-size: var(--text-note); color: var(--color-ink-dim)">{state[1]}</div>'
        + caption_html + '</div>')

    # transcript (right)
    def say(who, t, time, me=False):
        muted = 'style="color: var(--color-ink-muted); font-weight: 600"'
        who_html = (f'<span style="display: inline-flex; color: var(--color-live)">{ic("mic", 13)}</span><b {muted}>Du</b>' if me
                    else f'{badge("omp", 18)}<b {muted}>omp</b>')
        head = (f'<div style="display: flex; align-items: center; gap: 8px; font-size: var(--text-body-sm); color: var(--color-ink-dim)">'
                f'{who_html}'
                f'<span style="flex: 1"></span><span>{time}</span></div>')
        return f'<div style="display: grid; gap: 4px">{head}<p style="margin: 0; font-size: var(--text-note); line-height: 1.55; color: var(--color-ink{"" if me else "-muted"})">{t}</p></div>'
    trans = (
        '<aside aria-label="Mitschrift" style="width: 300px; flex: none; box-sizing: border-box; padding: 18px; border-radius: var(--radius-lg); background: color-mix(in srgb, var(--color-surface-raised) 70%, transparent); '
        'box-shadow: var(--shadow-card); display: flex; flex-direction: column; gap: 14px; overflow: hidden">'
        + caption("Mitschrift", '<span style="color: var(--color-brand)">im Chat öffnen</span>')
        + say("me", "Wie weit bist du mit dem Pairing-Code?", "16:40", True)
        + say("omp", f'Der Ablauf nach 10 Minuten ist drin und getestet. Offen ist noch die Meldung in der iPhone-App – die zeigt bei abgelaufenem Code noch {mono("401")}.', "16:40")
        + (say("me", "Dann pass die Meldung an. Auf Deutsch: Der Code ist abgelaufen, bitte am Mac einen neuen anzeigen lassen.", "16:41", True)
           + say("omp", "Erledigt. Die Meldung heißt jetzt „Der Code ist abgelaufen …“", "16:42") if speaking else
           '<div style="display: grid; gap: 4px; opacity: 0.7">' + f'<div style="display: flex; align-items: center; gap: 8px; font-size: var(--text-body-sm); color: var(--color-live)">{ic("mic", 13)}<b style="font-weight: 600">Du</b><span>· spricht</span></div>'
           '<p style="margin: 0; font-size: var(--text-note); line-height: 1.55; color: var(--color-ink-muted); font-style: italic">Dann pass die Meldung an …</p></div>')
        + '</aside>')

    # activity (left)
    step = lambda st, t: (f'<div style="display: flex; align-items: flex-start; gap: 10px; font-size: var(--text-note); line-height: 1.4; color: {"var(--color-ink-dim)" if st == "done" else "var(--color-ink)"}">'
                          f'<span style="margin-top: 1px; color: {"var(--color-success)" if st == "done" else ("var(--color-status-working)" if st == "run" else "var(--color-ink-dim)")}">'
                          f'{ic("check-circle" if st == "done" else ("loader" if st == "run" else "clock"), 15)}</span>'
                          f'<span style="{"text-decoration: line-through; " if st == "done" else ""}">{t}</span></div>')
    act = (
        '<aside aria-label="Was omp tut" style="width: 300px; flex: none; box-sizing: border-box; padding: 18px; border-radius: var(--radius-lg); background: color-mix(in srgb, var(--color-surface-raised) 70%, transparent); '
        'box-shadow: var(--shadow-card); display: flex; flex-direction: column; gap: 12px">'
        + caption("Was omp gerade tut", "II · 2 / 3")
        + step("done", "Ablauf nach 10 Minuten")
        + step("done", f"Fehlercode {mono('code_expired')} auswerten")
        + step("run" if not speaking else "done", "Meldung in der iPhone-App anpassen")
        + step("todo" if not speaking else "run", "Build + Simulator-Test")
        + '<div style="margin-top: 4px; padding: 10px 12px; border-radius: var(--radius-row); background: var(--color-field); font-size: var(--text-body-sm); color: var(--color-ink-muted); display: grid; gap: 4px">'
        f'<div style="display: flex; align-items: center; gap: 8px">{ic("terminal", 13, "var(--color-status-working)")}<span style="flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{mono("xcodebuild -scheme Hollr", "var(--color-ink)")}</span></div>'
        f'<span>läuft · {"18" if not speaking else "42"} s · iPhone 17 Simulator</span></div>'
        + f'<div style="display: flex; align-items: center; gap: 8px; font-size: var(--text-body-sm); color: var(--color-ink-dim)">{ic("file", 13)}{mono("PairView.swift")}<span style="color: var(--color-diff-added)">+1</span><span style="color: var(--color-diff-removed)">−1</span></div>'
        + '</aside>')

    # top bar
    target = (f'<div style="display: flex; align-items: center; gap: 10px; height: 44px; padding: 0 8px 0 14px; border-radius: var(--radius-pill); background: color-mix(in srgb, var(--color-surface-raised) 80%, transparent); '
              f'box-shadow: var(--shadow-card), inset 0 0 0 1px var(--color-border)"><span style="font-size: var(--text-body-sm); color: var(--color-ink-dim)">Spricht mit</span>'
              f'{badge("omp", 26)}<b style="font-size: var(--text-subheading); font-weight: 600">TENDR-412 Pairing-Code</b>'
              f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-dim)">tendr · workr</span>'
              f'<span style="width: 28px; height: 28px; border-radius: 50%; background: var(--color-field); display: inline-flex; align-items: center; justify-content: center; color: var(--color-ink-muted)">{ic("chevron-down", 14)}</span></div>')
    top = (
        '<header style="display: flex; align-items: center; gap: 12px; height: 76px; padding: 0 28px; flex: none">'
        f'<div style="flex: 1; display: flex; align-items: center; gap: 10px">{btn("Zum Chat", "secondary", "minimize")}'
        f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-dim)">{kbd("Esc")}</span></div>'
        + target +
        f'<div style="flex: 1; display: flex; justify-content: flex-end; align-items: center; gap: 8px">'
        f'<span style="display: inline-flex; align-items: center; gap: 8px; height: 30px; padding: 0 12px; border-radius: var(--radius-pill); background: {wash("--color-live", 14)}; color: {L}; font-size: var(--text-note); font-weight: 600; font-variant-numeric: tabular-nums">{dot("live", 7)}Live · 04:12</span>'
        f'{btn("", "ghost", "captions")}{btn("", "ghost", "settings")}</div></header>')

    # bottom dock
    rb = lambda icon, lab, style, size=56: (f'<div style="display: grid; justify-items: center; gap: 6px"><span role="button" style="width: {size}px; height: {size}px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; {style}">{icon}</span>'
                                            f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-muted)">{lab}</span></div>')
    others = (
        '<div style="width: 300px; flex: none; display: flex; flex-direction: column; gap: 8px">'
        + '<span style="font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; color: var(--color-ink-dim)">Andere Sitzungen</span>'
        + f'<div style="display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: var(--radius-row); background: var(--color-surface-raised); box-shadow: var(--glow-waiting)">{badge("claude", 24)}'
          f'<div style="flex: 1; min-width: 0; display: grid"><b style="font-size: var(--text-note); font-weight: 600">Recto-Export</b><span style="font-size: 11.5px; color: var(--color-status-waiting)">Freigabe · assets/ überschreiben</span></div></div>'
        + f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-dim)">Sag „wechsle zu Recto-Export“</span></div>')
    ptt = (
        '<div style="width: 300px; flex: none; display: flex; flex-direction: column; align-items: flex-end; gap: 8px; text-align: right">'
        + '<span style="font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; color: var(--color-ink-dim)">Push-to-talk</span>'
        + f'<div style="display: flex; align-items: center; gap: 6px; font-size: var(--text-note); color: var(--color-ink-muted)">{kbd("⌥", True)}{kbd("Space", True)}<span>halten zum Sprechen</span></div>'
        + f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-dim)">Freihändig an · {kbd("Esc")} zurück zum Chat</span></div>')
    dock = (
        '<footer style="display: flex; align-items: flex-end; gap: 24px; padding: 0 28px 26px; flex: none">'
        + others
        + '<div style="flex: 1; display: flex; justify-content: center; align-items: flex-start; gap: 22px">'
        + rb(ic("mic-off", 22), "Stumm", "background: var(--color-field); color: var(--color-ink); box-shadow: var(--shadow-card), inset 0 0 0 1px var(--color-border)")
        + rb(ic("x", 26, stroke=2.25), "Beenden", "background: var(--color-danger); color: #fff; box-shadow: 0 10px 30px color-mix(in srgb, var(--color-danger) 35%, transparent)", 64)
        + rb(ic("volume", 22), "Lautsprecher", "background: var(--color-field); color: var(--color-ink); box-shadow: var(--shadow-card), inset 0 0 0 1px var(--color-border)")
        + '</div>' + ptt + '</footer>')
    body = (f'<div style="flex: 1; min-height: 0; display: flex; align-items: flex-start; gap: 20px; padding: 0 28px">{act}{center}{trans}</div>')
    title = "Live · Sitzung wählen" if picker else f'Live · Vollbild{" Hell" if light else ""}'
    return (f'<main data-artboard="{title}" data-design-system="{theme}" style="position: relative; display: flex; flex-direction: column; box-sizing: border-box; width: 1280px; height: 820px; overflow: hidden; '
            f'background: radial-gradient(ellipse 760px 520px at 50% 40%, color-mix(in srgb, var(--color-live) {10 if light else 13}%, transparent), transparent 70%), var(--color-surface); '
            'color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body)">\n'
            + top + "\n" + body + "\n" + dock + (("\n" + live_picker()) if picker else "") + '\n</main>\n')


# ================================================================ Live · Sitzung wählen (overlay on the Live screen)
def live_picker():
    sec = lambda t, r="": (f'<div style="display: flex; justify-content: space-between; padding: 12px 12px 4px; color: var(--color-ink-dim); font-size: var(--text-caption); '
                           f'font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase"><span>{t}</span><span style="text-transform: none; letter-spacing: 0; font-weight: 500">{r}</span></div>')

    def row(n, lead, title, meta, right, sel=False, glow=False):
        bg = ("background: var(--color-accent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-brand) 45%, transparent);" if sel else
              ("background: color-mix(in srgb, var(--color-status-waiting) 8%, transparent);" if glow else ""))
        return (f'<div style="display: flex; align-items: center; gap: 12px; height: 52px; padding: 0 12px; border-radius: var(--radius-row); {bg}">'
                f'{kbd(str(n))}{lead}<div style="flex: 1; min-width: 0; display: grid; gap: 1px"><b style="font-size: var(--text-body); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</b>'
                f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{meta}</span></div>{right}</div>')
    gen = (f'<span style="width: 24px; height: 24px; border-radius: var(--radius-sm); background: {wash("--color-live", 16)}; color: var(--color-live); display: inline-flex; '
           f'align-items: center; justify-content: center; flex: none">{ic("sparkles", 13)}</span>')
    panel = (
        '<section role="dialog" aria-label="Sitzung wählen" style="width: 560px; flex: none; box-sizing: border-box; border-radius: var(--radius-dialog); background: var(--color-elevated); '
        'box-shadow: var(--shadow-overlay), inset 0 0 0 1px var(--color-border); overflow: hidden">'
        '<div style="display: flex; align-items: center; gap: 12px; padding: 18px 20px 14px; box-shadow: inset 0 -1px 0 var(--color-border)">'
        f'<span style="width: 36px; height: 36px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--color-live) 65%, white), var(--color-live) 70%); box-shadow: var(--shadow-card); '
        f'display: inline-flex; align-items: center; justify-content: center; color: #04120b; flex: none">{ic("mic", 17, stroke=2)}</span>'
        '<div style="flex: 1; display: grid; gap: 1px"><b style="font-size: var(--text-title); font-weight: 600; letter-spacing: var(--tracking-heading)">Mit wem sprechen?</b>'
        '<span style="font-size: var(--text-note); color: var(--color-live)">„… wechsle zu <b style="font-weight: 600">Recto</b>“<span style="display: inline-block; width: 2px; height: 13px; margin-left: 2px; background: var(--color-live); vertical-align: -2px"></span></span></div>'
        f'{kbd("Esc")}</div>'
        '<div style="padding: 4px 8px 8px">'
        + sec("Wartet auf dich", "1")
        + row(1, badge("claude"), "Recto-Export", "hollr · mac-mini · Freigabe: assets/ überschreiben", pill("passt zu „Recto“", "brand"), True)
        + sec("Läuft", "3")
        + row(2, badge("omp"), "TENDR-412 Pairing-Code", "tendr · workr · xcodebuild läuft", pill("jetzt", "live", True))
        + row(3, badge("omp"), "Dashboard-Limits", "hollr · workr · arbeitet seit 6 min", dot("working", 7))
        + row(4, badge("codex"), "Inbox-Sync", "hollr · workr · arbeitet", dot("working", 7))
        + sec("Ohne Sitzung")
        + row(5, gen, "Hollr-Assistent", "Fragen zu allen Spaces, neue Sitzung per Stimme starten", "")
        + '</div>'
        '<footer style="display: flex; align-items: center; gap: 16px; height: 44px; padding: 0 20px; box-shadow: inset 0 1px 0 var(--color-border); font-size: var(--text-body-sm); color: var(--color-ink-dim)">'
        + hint(["1", "–", "5"], "wählen") + hint(["↵"], "wechseln") + '<span style="flex: 1"></span><span>Oder einfach den Namen sagen</span></footer></section>')
    return (f'<div aria-label="Abdunkelung" style="position: absolute; left: 0; top: 0; width: 1280px; height: 820px; box-sizing: border-box; display: flex; justify-content: center; '
            f'align-items: flex-start; padding-top: 72px; background: var(--color-scrim); backdrop-filter: blur(6px)">{panel}</div>')


# ================================================================ Live · Mini
def live_mini():
    meter = "".join(f'<span style="width: 3px; height: {h}px; border-radius: 2px; background: var(--color-live); opacity: {o}"></span>'
                    for h, o in ((6, 1), (12, 1), (20, 1), (14, 1), (24, 1), (18, 1), (10, 1), (16, 1), (8, 0.5), (5, 0.35), (4, 0.25), (4, 0.25)))
    orb = ('<span style="position: relative; width: 40px; height: 40px; flex: none">'
           '<span style="position: absolute; left: -6px; top: -6px; width: 52px; height: 52px; border-radius: 50%; background: color-mix(in srgb, var(--color-live) 16%, transparent)"></span>'
           '<span style="position: absolute; left: 0; top: 0; width: 40px; height: 40px; border-radius: 50%; background: radial-gradient(circle at 34% 28%, color-mix(in srgb, var(--color-live) 40%, white), var(--color-live) 55%); '
           'box-shadow: 0 0 24px color-mix(in srgb, var(--color-live) 50%, transparent)"></span></span>')
    rnd = lambda icon, st, size=34: (f'<span role="button" style="width: {size}px; height: {size}px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; flex: none; {st}">{icon}</span>')
    island = (
        '<div aria-label="Live-Insel" style="position: absolute; left: 504px; top: 74px; width: 520px; box-sizing: border-box; padding: 10px 10px 10px 14px; border-radius: 26px; '
        'background: color-mix(in srgb, var(--color-elevated) 94%, transparent); backdrop-filter: blur(20px); box-shadow: var(--shadow-overlay), var(--glow-live); display: grid; gap: 8px">'
        f'<div style="display: flex; align-items: center; gap: 12px">{orb}'
        '<div style="flex: 1; min-width: 0; display: grid; gap: 1px">'
        f'<div style="display: flex; align-items: center; gap: 7px; white-space: nowrap">{badge("omp", 18)}<b style="font-size: var(--text-note); font-weight: 600">TENDR-412 Pairing-Code</b></div>'
        '<span style="font-size: var(--text-body-sm); color: var(--color-live); font-variant-numeric: tabular-nums">hört zu · 04:12</span></div>'
        f'<span aria-label="Pegel" style="display: inline-flex; align-items: center; gap: 2px; height: 26px">{meter}</span>'
        + rnd(ic("mic-off", 16), "background: var(--color-field); color: var(--color-ink); box-shadow: inset 0 0 0 1px var(--color-border)")
        + rnd(ic("maximize", 15), "background: var(--color-field); color: var(--color-ink); box-shadow: inset 0 0 0 1px var(--color-border)")
        + rnd(ic("x", 17, stroke=2.25), "background: var(--color-danger); color: #fff")
        + '</div>'
        '<p style="margin: 0; padding: 8px 12px; border-radius: 14px; background: var(--color-field); font-size: var(--text-note); line-height: 1.45; color: var(--color-ink)">'
        '„Dann pass die Meldung an. Auf Deutsch: Der Code ist abgelaufen, '
        '<span style="color: var(--color-ink-dim)">bitte am Mac einen neuen …</span>“</p>'
        f'<div style="display: flex; justify-content: center; gap: 14px; font-size: var(--text-body-sm); color: var(--color-ink-dim)">'
        f'{hint(["⌥", "Space"], "halten = sprechen")}{hint(["⌘", "⇧", "F"], "Vollbild")}{hint(["Esc"], "einklappen")}</div></div>')
    html = shell("Live · Mini", island, live=True, live_label="tendr", main=chat_bg(ph="Sprich oder tippe …"))
    # the island is the one glowing Live element; the sidebar card stays quiet while it is visible
    return html.replace("var(--color-surface-raised)); box-shadow: var(--glow-live)", "var(--color-surface-raised)); box-shadow: var(--shadow-card)", 1)


# ================================================================ Benachrichtigungen · Verlauf
def notif_center():
    def item(lead, title, meta, body="", time="", unread=False, actions="", tone=None):
        u = (f'<span style="position: absolute; left: 6px; top: 22px; width: 6px; height: 6px; border-radius: 50%; background: var(--color-brand)"></span>' if unread else "")
        bg = f"background: {wash(tone, 7)};" if tone else ""
        return (f'<div style="position: relative; display: flex; gap: 12px; padding: 12px 12px 12px 18px; border-radius: var(--radius-row); {bg}">{u}{lead}'
                f'<div style="flex: 1; min-width: 0; display: grid; gap: 2px"><div style="display: flex; align-items: baseline; gap: 8px">'
                f'<b style="flex: 1; font-size: var(--text-note); font-weight: 600">{title}</b><span style="font-size: 11px; color: var(--color-ink-dim)">{time}</span></div>'
                f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-dim)">{meta}</span>'
                + (f'<p style="margin: 3px 0 0; font-size: var(--text-note); line-height: 1.45; color: var(--color-ink-muted)">{body}</p>' if body else "")
                + (f'<div style="display: flex; gap: 6px; margin-top: 8px">{actions}</div>' if actions else "")
                + '</div></div>')
    sq = lambda icon, var: (f'<span style="width: 32px; height: 32px; border-radius: var(--radius-sm); background: {wash(var, 16)}; color: var({var}); display: inline-flex; '
                            f'align-items: center; justify-content: center; flex: none">{ic(icon, 16)}</span>')
    grp = lambda t, r="": caption(t, r).replace("margin: 0 0 10px", "margin: 14px 12px 4px")
    lst = (
        grp("Jetzt")
        + item(badge("omp", 32), "Freigabe · omp", "TENDR-412 Pairing-Code · tendr · workr", f'Möchte {mono("git commit")} und den Branch pushen.', "jetzt", True,
               btn("Erlauben", "primary", small=True) + btn("Immer erlauben in tendr", small=True) + btn("Ablehnen", "ghost", small=True), "--color-status-waiting")
        + item(badge("claude", 32), "Claude Code ist fertig", "Recto-Export · hollr · mac-mini", "3 Dateien geändert · Tests grün", "2 min", True)
        + grp("Heute")
        + item(badge("codex", 32), "Codex: Tests fehlgeschlagen", "Inbox-Sync · hollr · workr", f'2 von 148 rot in {mono("sync.test.ts")}', "10:41", True, "", "--color-danger")
        + item(sq("castle", "--color-hue-yellow"), "Sandcastle-Lauf abgeschlossen", "tendr · 4 Issues", "3 PR-Entwürfe, 1 blockiert (TENDR-418)", "09:58")
        + item(sq("server", "--color-live"), "mac-mini wieder verbunden", "nach 4 min ohne Verbindung", "", "09:12")
        + grp("Gestern")
        + item(sq("download", "--color-status-result"), "omp 0.43.0 verfügbar", "workr · 0.42.1 → 0.43.0 · gilt ab der nächsten Sitzung", "", "18:30")
        + item(sq("alert", "--color-warning"), "build-01: Speicher fast voll", "92 % von 512 GB · Docker-Images", "", "16:05")
    )
    panel = (
        '<aside aria-label="Benachrichtigungen" style="position: absolute; left: 860px; top: 10px; width: 410px; height: 800px; box-sizing: border-box; border-radius: var(--radius-xl); '
        'background: var(--color-elevated); box-shadow: var(--shadow-overlay), inset 0 0 0 1px var(--color-border); display: flex; flex-direction: column; overflow: hidden">'
        '<header style="display: flex; flex-direction: column; gap: 12px; padding: 18px 18px 10px">'
        f'<div style="display: flex; align-items: center; gap: 8px"><h2 style="flex: 1; margin: 0; font-size: var(--text-heading); font-weight: 650; letter-spacing: var(--tracking-heading)">Benachrichtigungen</h2>'
        f'{btn("Alle gelesen", "ghost", "check", True)}{btn("", "ghost", "x", True)}</div>'
        f'{segmented(["Alle", "Wartet 1", "Fertig", "Fehler 1"], "Alle", 32, True)}</header>'
        f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: 0 8px">{lst}</div>'
        f'<footer style="display: flex; align-items: center; gap: 8px; height: 48px; padding: 0 18px; box-shadow: inset 0 1px 0 var(--color-border); font-size: var(--text-body-sm); color: var(--color-ink-dim)">'
        f'{ic("bell", 14)}<span style="flex: 1">Banner nur, wenn ein Agent wartet</span><span style="color: var(--color-brand)">Einstellungen</span></footer></aside>')
    back = ('<div aria-label="Abdunkelung" style="position: absolute; left: 0; top: 0; width: 1280px; height: 820px; background: var(--color-scrim)"></div>')
    return shell("Benachrichtigungen · Verlauf", back + panel, inbox_count=3)


# ================================================================ Kontextmenü Sitzung
def context_menu():
    def it(icon, t, key="", danger=False, sub=False, sel=False):
        col = "color: var(--color-danger);" if danger else "color: var(--color-ink);"
        bg = "background: var(--color-accent);" if sel else ""
        right = (ic("chevron-right", 13, "var(--color-ink-dim)") if sub else
                 (f'<span style="font-size: 12px; color: var(--color-ink-dim)">{key}</span>' if key else ""))
        return (f'<div style="display: flex; align-items: center; gap: 10px; height: 32px; padding: 0 10px; border-radius: var(--radius-md); {bg} {col} font-size: var(--text-note)">'
                f'<span style="display: inline-flex; color: {"var(--color-danger)" if danger else "var(--color-ink-muted)"}">{ic(icon, 15)}</span><span style="flex: 1">{t}</span>{right}</div>')
    sep = '<div style="height: 1px; margin: 4px 8px; background: var(--color-border)"></div>'
    menu = (
        '<div role="menu" aria-label="Kontextmenü Sitzung" style="position: absolute; left: 176px; top: 344px; width: 264px; box-sizing: border-box; padding: 6px; border-radius: var(--radius-lg); '
        'background: var(--color-elevated); box-shadow: var(--shadow-menu), inset 0 0 0 1px var(--color-border); display: flex; flex-direction: column">'
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 8px 10px 10px">{badge("claude", 28)}<div style="flex: 1; min-width: 0; display: grid">'
        '<b style="font-size: var(--text-note); font-weight: 600">Recto-Export</b><span style="font-size: 11.5px; color: var(--color-status-waiting)">wartet · hollr · mac-mini</span></div></div>'
        + sep
        + it("edit", "Umbenennen …", sel=True)
        + it("bookmark", "Anheften")
        + it("columns", "Nebenchat öffnen", "⌘⇧L")
        + it("file", "Notiz hinzufügen")
        + sep
        + it("mic", "Live mit dieser Sitzung", "⌥Space")
        + it("cpu", "Modell wechseln …")
        + it("layers", "Verschieben nach Space", sub=True)
        + it("link", "Link kopieren")
        + sep
        + it("eye", "Verstecken")
        + it("x", "Sitzung beenden …", danger=True)
        + '</div>')
    crumbs = (f'<span style="width: 3px; height: 14px; border-radius: 2px; background: var(--color-hue-purple)"></span><span>hollr</span>'
              f'{ic("chevron-right", 13)}{badge("claude", 20)}<b style="color: var(--color-ink); font-weight: 600">Recto-Export</b>')
    return shell("Kontextmenü Sitzung", menu, space="hollr", session="Recto-Export", crumbs=crumbs)


import re


def keep_root_ids(old, new):
    """Root artboards that survive a regeneration keep the node id Recto gave them."""
    ids = dict(re.findall(r'data-artboard="([^"]*)"[^>]*?data-node-id="([^"]*)"', old))
    return re.sub(r'<main data-artboard="([^"]*)"', lambda m: m.group(0) + (f' data-node-id="{ids[m.group(1)]}"' if m.group(1) in ids else ""), new)


# ================================================================ Round 3
def step_dot(n, state):
    if state == "done":
        return (f'<span style="width: 28px; height: 28px; border-radius: 50%; background: var(--color-success); color: var(--color-on-brand); display: inline-flex; align-items: center; '
                f'justify-content: center; flex: none">{ic("check", 15, stroke=2.5)}</span>')
    st = ("background: var(--color-brand); color: var(--color-on-brand); box-shadow: 0 0 0 4px var(--color-accent);" if state == "now" else
          "background: var(--color-field); color: var(--color-ink-dim); box-shadow: inset 0 0 0 1px var(--color-border-strong);")
    return (f'<span style="width: 28px; height: 28px; border-radius: 50%; {st} display: inline-flex; align-items: center; justify-content: center; flex: none; '
            f'font-size: 13px; font-weight: 700">{n}</span>')


def first_start():
    lights = "".join(f'<span style="width: 11px; height: 11px; border-radius: 50%; background: {c}"></span>' for c in ("#ff5f57", "#febc2e", "#28c840"))
    node = lambda label, sub, x, y, tone, big=False: (
        f'<div style="position: absolute; left: {x}px; top: {y}px; display: flex; align-items: center; gap: 10px; padding: 10px 14px 10px 10px; border-radius: var(--radius-lg); '
        f'background: var(--color-surface-raised); box-shadow: var(--shadow-float), inset 0 0 0 1px var(--color-border)">'
        f'<span style="width: 34px; height: 34px; border-radius: var(--radius-md); background: {wash(tone, 16)}; color: var({tone}); display: inline-flex; align-items: center; justify-content: center">'
        f'{ic("laptop" if big else "server", 18)}</span><div style="display: grid"><b style="font-size: var(--text-note); font-weight: 600">{label}</b>'
        f'<span style="font-size: 11.5px; color: var(--color-ink-dim)">{sub}</span></div></div>')
    agents = "".join(badge(a, 30) for a in ("omp", "claude", "codex", "shell"))
    hero = (
        '<div aria-label="Willkommen" style="position: relative; width: 560px; flex: none; box-sizing: border-box; padding: 56px 48px; '
        'background: radial-gradient(ellipse 420px 360px at 40% 70%, color-mix(in srgb, var(--color-brand) 18%, transparent), transparent 70%), var(--color-sidebar); display: flex; flex-direction: column; gap: 18px">'
        f'<div style="position: absolute; left: 20px; top: 16px; display: flex; gap: 7px">{lights}</div>'
        '<span style="font-size: var(--text-note); font-weight: 600; color: var(--color-brand); letter-spacing: 0.4px">WILLKOMMEN BEI HOLLR</span>'
        '<h1 style="margin: 0; font-size: 44px; line-height: 1.05; letter-spacing: -1px; font-weight: 700">Deine Agents.<br>Ein Cockpit.</h1>'
        '<p style="margin: 0; max-width: 420px; font-size: var(--text-subheading); line-height: 1.55; color: var(--color-ink-muted)">Hollr verbindet sich mit deinen Servern, zeigt was omp, Claude Code und Codex dort tun – und sagt dir, wann sie dich brauchen.</p>'
        f'<div style="display: flex; gap: 8px; margin-top: 4px">{agents}</div>'
        '<div aria-label="Skizze" style="position: relative; height: 250px; margin-top: 18px">'
        '<svg width="464" height="250" viewBox="0 0 464 250" style="position: absolute; left: 0; top: 0" aria-hidden="true">'
        '<path d="M120 190 C 200 190, 220 70, 300 60" fill="none" stroke="var(--color-brand)" stroke-width="1.5" stroke-dasharray="4 5" opacity="0.7"/>'
        '<path d="M120 190 C 220 200, 250 170, 320 170" fill="none" stroke="var(--color-border-strong)" stroke-width="1.5" stroke-dasharray="4 5"/></svg>'
        + node("Dieser Mac", "Martins MacBook Pro", 0, 162, "--color-brand", True)
        + node("workr", "wird gekoppelt …", 270, 30, "--color-live")
        + node("mac-mini", "später", 300, 146, "--color-ink-dim")
        + '</div></div>')
    steps = (
        '<div style="display: flex; align-items: center; gap: 10px; font-size: var(--text-note); color: var(--color-ink-muted)">'
        f'{step_dot(1, "done")}<span>Installieren</span><span style="flex: 1; height: 2px; border-radius: 1px; background: var(--color-success)"></span>'
        f'{step_dot(2, "now")}<b style="color: var(--color-ink); font-weight: 600">Koppeln</b><span style="flex: 1; height: 2px; border-radius: 1px; background: var(--color-border-strong)"></span>'
        f'{step_dot(3, "todo")}<span>Erste Sitzung</span></div>')
    digit = lambda d, focus=False: (
        f'<span style="display: inline-flex; align-items: center; justify-content: center; width: 52px; height: 64px; box-sizing: border-box; border-radius: var(--radius-row); background: var(--color-field); '
        f'font: 600 30px/1 var(--font-mono); {"box-shadow: inset 0 0 0 1.5px var(--color-brand), 0 0 0 4px var(--color-accent);" if focus else "box-shadow: inset 0 0 0 1px var(--color-border);"}">{d}</span>')
    code = ('<div style="display: flex; align-items: center; gap: 8px">' + digit("4") + digit("8") + digit("2")
            + '<span style="width: 10px; height: 2px; border-radius: 1px; background: var(--color-ink-dim)"></span>' + digit("9") + digit(caret(), True) + digit("") + '</div>')
    done_step = (f'<div style="display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: var(--radius-row); background: {wash("--color-success", 8)}">'
                 f'<span style="color: var(--color-success)">{ic("check-circle", 18)}</span><div style="flex: 1; display: grid; gap: 2px"><b style="font-size: var(--text-note); font-weight: 600">Hollr läuft auf workr</b>'
                 f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-dim)">{mono("curl -fsSL hollr.dev/i | sh")} · v0.63.1 · vor 1 min</span></div>{btn("Anderer Server", "ghost", small=True)}</div>')
    right = (
        '<div style="flex: 1; min-width: 0; box-sizing: border-box; padding: 56px 64px 40px; display: flex; flex-direction: column; gap: 26px">'
        + steps
        + '<div style="display: grid; gap: 8px"><span style="font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; color: var(--color-ink-dim)">Schritt 2 von 3</span>'
        '<h2 style="margin: 0; font-size: var(--text-display); line-height: var(--leading-display); letter-spacing: var(--tracking-display); font-weight: 650">Koppel deinen ersten Server</h2>'
        f'<p style="margin: 0; font-size: var(--text-body); line-height: 1.55; color: var(--color-ink-muted)">Führe {mono("hollr pair", "var(--color-ink)", "13px")} auf dem Server aus und tipp den Code ein. Oder füge den Link ein – beides geht.</p></div>'
        + done_step
        + '<div>' + label("Kopplungscode", "noch 4:12") + code + '</div>'
        + f'<div style="display: flex; gap: 8px">{btn("Link einfügen", "secondary", "link")}{btn("QR mit dem iPhone", "ghost", "qr")}</div>'
        + ('<div aria-label="Auf dem Server" style="padding: 12px 14px; border-radius: var(--radius-row); background: var(--color-term-bg); box-shadow: inset 0 0 0 1px var(--color-border); '
           'font: 12px/1.6 var(--font-mono); color: var(--color-ink-muted)">'
           '<div style="margin-bottom: 4px; font-family: var(--font-body); font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; color: var(--color-ink-dim)">So sieht es auf workr aus</div>'
           '<div><span style="color: var(--color-live)">martin@workr</span> $ <span style="color: var(--color-ink)">hollr pair</span></div>'
           '<div>Code <span style="color: var(--color-ink); font-weight: 700; letter-spacing: 2px">482 913</span> · noch 4:12 · einmalig</div></div>')
        + '<span style="flex: 1"></span>'
        + f'<div style="display: flex; align-items: center; gap: 10px">{btn("Zurück", "ghost")}<span style="flex: 1; font-size: var(--text-body-sm); color: var(--color-ink-dim)">Kein Server? <span style="color: var(--color-brand)">Mit Demo-Daten ausprobieren</span></span>'
        f'<span role="button" style="display: inline-flex; align-items: center; height: 40px; padding: 0 20px; border-radius: var(--radius-md); background: var(--color-brand); color: var(--color-on-brand); font-size: var(--text-body); font-weight: 600; opacity: 0.5">Koppeln</span></div>'
        + '</div>')
    return (f'<main data-artboard="Erster Start" data-design-system="hollr-next" style="position: relative; display: flex; box-sizing: border-box; width: 1280px; height: 820px; overflow: hidden; '
            'background: var(--color-surface); color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-body); line-height: var(--leading-body)">\n'
            + hero + "\n" + right + '\n</main>\n')


def update_dialog():
    hl = lambda icon, tone, t, d: (f'<div style="display: flex; gap: 12px; align-items: flex-start"><span style="width: 32px; height: 32px; border-radius: var(--radius-md); background: {wash(tone, 16)}; '
                                   f'color: var({tone}); display: inline-flex; align-items: center; justify-content: center; flex: none">{ic(icon, 16)}</span>'
                                   f'<div style="display: grid; gap: 1px"><b style="font-size: var(--text-note); font-weight: 600">{t}</b><span style="font-size: var(--text-body-sm); line-height: 1.45; color: var(--color-ink-muted)">{d}</span></div></div>')
    app_icon = ('<span style="width: 64px; height: 64px; border-radius: 16px; flex: none; background: linear-gradient(145deg, var(--color-hue-blue), var(--color-hue-purple)); '
                f'box-shadow: var(--shadow-float); display: inline-flex; align-items: center; justify-content: center; color: #fff">{ic("wave", 30, stroke=2.25)}</span>')
    inner = (
        '<div style="position: relative; padding: 28px 28px 20px; background: radial-gradient(ellipse 360px 160px at 20% 0%, color-mix(in srgb, var(--color-brand) 18%, transparent), transparent)">'
        f'<div style="position: absolute; right: 20px; top: 20px">{btn("", "ghost", "x", True)}</div>'
        f'<div style="display: flex; align-items: center; gap: 16px">{app_icon}<div style="display: grid; gap: 4px">'
        '<h2 style="margin: 0; font-size: var(--text-heading); font-weight: 650; letter-spacing: var(--tracking-heading)">Hollr 0.64 ist bereit</h2>'
        f'<span style="display: flex; align-items: center; gap: 8px; font-size: var(--text-note); color: var(--color-ink-muted)">{mono("0.63.1")} {ic("arrow-right", 13)} {mono("0.64.0", "var(--color-ink)")} · 38 MB {pill("geladen", "result", True)}</span></div></div></div>'
        '<div style="display: grid; gap: 16px; padding: 4px 28px 22px">'
        + caption("Neu in dieser Version")
        + hl("mic", "--color-live", "Live · Mini", "Live läuft als kleine Insel über dem Chat weiter – Vollbild nur, wenn du willst.")
        + hl("message", "--color-brand", "Sitzung per Stimme wählen", "„Wechsle zu Recto“ springt direkt zur passenden Sitzung.")
        + hl("bell", "--color-status-waiting", "Benachrichtigungen-Verlauf", "Alles, was deine Agents gemeldet haben, an einem Ort – mit Antworten direkt im Eintrag.")
        + hl("zap", "--color-status-working", "Diffs doppelt so schnell", "Große Änderungen öffnen ohne Ruckeln, auch über Tailscale.")
        + f'<div style="display: flex; gap: 10px; align-items: center; padding: 10px 12px; border-radius: var(--radius-row); background: var(--color-wash); font-size: var(--text-body-sm); color: var(--color-ink-muted)">'
          f'{ic("info", 14)}<span>Deine Agents laufen auf den Servern weiter – nur die App startet neu.</span></div>'
        + '</div>'
        + dfoot('<span style="color: var(--color-brand)">Alle Versionshinweise</span>', btn("Später") + btn("Jetzt neu starten", "primary", "refresh")))
    return shell("Hollr-Update", scrim(dialog(inner, 540), pad_top=60))


def file_drop():
    ghost = lambda name, size, icon, rot, x, y: (
        f'<div style="position: absolute; left: {x}px; top: {y}px; transform: rotate({rot}deg); display: flex; align-items: center; gap: 10px; width: 220px; box-sizing: border-box; padding: 10px 12px; '
        f'border-radius: var(--radius-row); background: var(--color-elevated); box-shadow: var(--shadow-overlay), inset 0 0 0 1px var(--color-border)">'
        f'<span style="width: 30px; height: 30px; border-radius: var(--radius-sm); background: var(--color-field); color: var(--color-ink-muted); display: inline-flex; align-items: center; justify-content: center">{ic(icon, 15)}</span>'
        f'<div style="display: grid"><b style="font-size: var(--text-note); font-weight: 600">{name}</b><span style="font-size: 11px; color: var(--color-ink-dim)">{size}</span></div></div>')
    zone = lambda active, icon, title, sub, w: (
        f'<div style="display: flex; flex-direction: column; align-items: center; justify-content: flex-start; gap: 10px; width: {w}px; height: 440px; padding-top: 64px; box-sizing: border-box; border-radius: var(--radius-xl); text-align: center; '
        + ("background: color-mix(in srgb, var(--color-brand) 12%, var(--color-surface)); border: 2px dashed var(--color-brand); box-shadow: 0 0 0 6px var(--color-accent);" if active else
           "background: var(--color-surface-raised); border: 2px dashed var(--color-border-strong);")
        + f'"><span style="width: 56px; height: 56px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; '
        + ("background: var(--color-brand); color: var(--color-on-brand);" if active else "background: var(--color-field); color: var(--color-ink-muted);")
        + f'">{ic(icon, 24)}</span><b style="font-size: var(--text-title); font-weight: 600; color: {"var(--color-ink)" if active else "var(--color-ink-muted)"}">{title}</b>'
        f'<span style="max-width: 280px; font-size: var(--text-note); line-height: 1.45; color: var(--color-ink-dim)">{sub}</span></div>')
    zones = ('<div aria-label="Ablagezonen" style="position: absolute; left: 0; top: 0; width: 1032px; height: 768px; box-sizing: border-box; padding: 40px 70px 0; '
             'background: var(--color-scrim); display: flex; gap: 20px; align-items: flex-start; justify-content: center">'
             + zone(True, "paperclip", "An omp anhängen", "3 Dateien kommen in deine nächste Nachricht. Bilder sieht omp direkt.", 520)
             + zone(False, "server", "Auf workr ablegen", f'Hochladen nach {mono("~/projects/tendr/inbox/")} – omp bekommt nur den Pfad.', 352)
             + '</div>')
    ghosts = (ghost("pairing-fehler.png", "Bild · 1,2 MB", "eye", -4, 300, 300) + ghost("PairView.swift", "Swift · 4 KB", "file", 3, 330, 340)
              + ghost("crash-log.txt", "Text · 88 KB", "file", -1, 312, 380)
              + '<span style="position: absolute; left: 518px; top: 368px; min-width: 24px; height: 24px; border-radius: 12px; background: var(--color-brand); color: var(--color-on-brand); '
                'font-size: 12px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; box-shadow: var(--shadow-card)">3</span>')
    chip = lambda icon, name, state, tone=None, prog=None: (
        f'<div style="position: relative; display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 10px; border-radius: var(--radius-row); overflow: hidden; '
        + (f"background: {wash(tone, 12)}; box-shadow: inset 0 0 0 1px color-mix(in srgb, var({tone}) 40%, transparent);" if tone else "background: var(--color-field);")
        + f'">{ic(icon, 14, "var(--color-ink-muted)")}<div style="display: grid"><span style="font-size: var(--text-body-sm); font-weight: 550">{name}</span>'
        f'<span style="font-size: 11px; color: {"var(" + tone + ")" if tone else "var(--color-ink-dim)"}">{state}</span></div>{ic("x", 13, "var(--color-ink-dim)")}'
        + (f'<span style="position: absolute; left: 0; bottom: 0; width: {prog}px; height: 3px; background: var(--color-brand)"></span>' if prog else "") + '</div>')
    composer = ('<div style="position: absolute; left: 136px; bottom: 20px; width: 760px; box-sizing: border-box; padding: 12px 16px 10px; border-radius: var(--radius-composer); '
                'background: var(--color-elevated); box-shadow: var(--shadow-float); display: grid; gap: 10px">'
                '<div style="display: flex; gap: 8px">'
                + chip("eye", "screenshot-ios.png", "angehängt · 840 KB")
                + chip("file", "build.log", "lädt hoch · 64 %", None, 92)
                + chip("alert", "simulator.mov", "zu groß · 120 MB (max. 50)", "--color-danger")
                + '</div>'
                f'<div style="font-size: var(--text-body); color: var(--color-ink-dim)">Nachricht an omp …</div>'
                + composer_tools() + '</div>')
    return shell("Datei ablegen", "", main=chat_bg(bar=False) + zones + composer + ghosts)


def offline():
    banner = (
        f'<div aria-label="Verbindungsbanner" style="display: flex; gap: 14px; align-items: flex-start; width: 760px; margin: 16px auto 0; box-sizing: border-box; padding: 16px 18px; border-radius: var(--radius-lg); '
        f'background: {wash("--color-warning", 10, "var(--color-surface-raised)")}; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-warning) 35%, transparent)">'
        f'<span style="width: 36px; height: 36px; border-radius: 50%; background: {wash("--color-warning", 18)}; color: var(--color-warning); display: inline-flex; align-items: center; justify-content: center; flex: none">{ic("wifi-off", 18)}</span>'
        '<div style="flex: 1; display: grid; gap: 4px"><b style="font-size: var(--text-subheading); font-weight: 600">mac-mini ist nicht erreichbar</b>'
        '<span style="font-size: var(--text-note); line-height: 1.5; color: var(--color-ink-muted)">Seit 2 min keine Antwort über Tailscale (100.84.12.9). Claude Code arbeitet auf dem Server weiter – sobald er wieder da ist, holt Hollr alles nach.</span>'
        f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 8px">{btn("Erneut versuchen", "primary", "refresh", True)}{kbd("⌘")}{kbd("R")}{btn("Diagnose", "secondary", "gauge", True)}'
        f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-dim)">Nächster Versuch automatisch in 12 s</span></div></div></div>')
    composer = ('<div style="position: absolute; left: 136px; bottom: 20px; width: 760px; box-sizing: border-box; padding: 12px 16px 10px; border-radius: var(--radius-composer); '
                'background: var(--color-elevated); box-shadow: var(--shadow-float); display: grid; gap: 10px">'
                f'<div style="display: flex; align-items: center; gap: 8px; font-size: var(--text-body-sm); color: var(--color-warning)">{ic("clock", 13)}'
                '<span style="flex: 1">1 Nachricht wartet – wird gesendet, sobald mac-mini wieder da ist</span><span style="color: var(--color-ink-dim)">Verwerfen</span></div>'
                '<div style="padding: 8px 12px; border-radius: var(--radius-row); background: var(--color-field); font-size: var(--text-note); color: var(--color-ink-muted)">Ja, überschreib assets/ – aber lass die Logos drin.</div>'
                '<div style="font-size: var(--text-body); color: var(--color-ink-dim)">Nachricht an Claude Code …</div>'
                + composer_tools(waiting=True) + '</div>')
    toast = (f'<div aria-label="Toast" style="position: absolute; right: 20px; bottom: 170px; display: flex; align-items: center; gap: 12px; height: 48px; padding: 0 8px 0 14px; border-radius: var(--radius-row); '
             f'background: var(--color-elevated); box-shadow: var(--shadow-menu), inset 0 0 0 1px var(--color-border); font-size: var(--text-note)">'
             f'<span style="color: var(--color-warning)">{ic("wifi-off", 16)}</span><div style="display: grid"><b style="font-weight: 600">Verbindung zu mac-mini verloren</b>'
             f'<span style="font-size: 11.5px; color: var(--color-ink-dim)">workr ist online · build-01 schläft</span></div>{btn("Erneut", "ghost", "refresh", True)}</div>')
    main = banner + '<div style="opacity: 0.4">' + chat_bg(bar=False) + '</div>' + composer
    crumbs = (f'<span style="width: 3px; height: 14px; border-radius: 2px; background: var(--color-hue-purple)"></span><span>hollr</span>'
              f'{ic("chevron-right", 13)}{badge("claude", 20)}<b style="color: var(--color-ink); font-weight: 600">Recto-Export</b>{pill("offline", "waiting", True)}')
    return shell("Server nicht erreichbar", toast, main=main, space="hollr", session="Recto-Export", crumbs=crumbs,
                 machines=[("wk", "workr", "live", False), ("mm", "mac-mini", "danger", True), ("b1", "build-01", "idle", False)])


def shortcuts():
    def grp(title, icon, rows):
        r = "".join(f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; height: 30px; font-size: var(--text-note); color: var(--color-ink-muted)">'
                    f'<span>{t}</span><span style="display: inline-flex; gap: 3px">{"".join(kbd(k) for k in keys)}</span></div>' for t, keys in rows)
        return (f'<div style="display: grid; gap: 2px; align-content: start"><div style="display: flex; align-items: center; gap: 8px; margin-bottom: 6px; font-size: var(--text-caption); font-weight: 600; '
                f'letter-spacing: 0.6px; text-transform: uppercase; color: var(--color-ink-dim)">{ic(icon, 13)}{title}</div>{r}</div>')
    cols = ('<div style="display: grid; grid-template-columns: 276px 276px 276px; gap: 28px 36px; padding: 8px 28px 24px">'
            + grp("Navigation", "command", [("Befehle und Suche", ["⌘", "K"]), ("Datei öffnen", ["⌘", "P"]), ("Seitenleiste", ["⌘", "\\"]),
                                             ("Diese Übersicht", ["⌘", "/"]), ("Schließen", ["Esc"])])
            + grp("Sitzung", "message", [("Neue Sitzung", ["⌘", "N"]), ("Nebenchat", ["⌘", "⇧", "L"]), ("Freigeben / Senden", ["⌘", "⏎"]), ("Erneut versuchen", ["⌘", "R"])])
            + grp("Live und Stimme", "mic", [("Live sprechen (halten)", ["⌥", "Space"]), ("Live Vollbild", ["⌘", "⇧", "F"]), ("Vorlesen", ["⌘", "⇧", "R"])])
            + grp("Server", "server", [("Server koppeln", ["⌘", "⇧", "P"])])
            + '</div>')
    head = ('<header style="display: flex; align-items: center; gap: 14px; padding: 22px 24px 14px 28px">'
            '<h2 style="flex: 1; margin: 0; font-size: var(--text-heading); font-weight: 650; letter-spacing: var(--tracking-heading)">Tastenkürzel</h2>'
            + field(ic("search", 14, "var(--color-ink-dim)") + '<span style="flex: 1; color: var(--color-ink-dim)">Kürzel suchen …</span>', style="width: 260px; height: 34px")
            + f'{kbd("Esc")}</header>')
    inner = head + cols + dfoot(f'{kbd("⌘")}{kbd("/")}<span>öffnet diese Übersicht überall</span>', '<span style="font-size: var(--text-body-sm); color: var(--color-brand)">In Einstellungen anpassen</span>')
    return shell("Tastenkürzel-Übersicht", scrim(dialog(inner, 988), align="center", pad_top=0))


# ================================================================ Chat · Ticket als Overlay
def ticket_peek():
    """A ticket opened from the chat (⌘K, a key in the chat, Kontext): the Sandcastle ticket details as a drawer over
    the view, the chat stays where it is. Drawer = min(760px, 62 %) of the view, Hollr's slim header on top."""
    cap = lambda t: f'<span style="font-size: var(--text-body-sm); color: var(--color-ink-dim)">{t}</span>'
    sec = lambda title, note, rows: (
        f'<section style="display: grid; gap: 4px"><div style="display: flex; justify-content: space-between; font-size: var(--text-caption); font-weight: 600; letter-spacing: 0.6px; '
        f'text-transform: uppercase; color: var(--color-ink-dim)"><span>{title}</span><span style="text-transform: none; letter-spacing: 0; font-weight: 500">{note}</span></div>{rows}</section>')
    row = lambda n, title, right: (
        f'<div style="display: flex; align-items: center; gap: 10px; height: 34px; padding: 0 10px; border-radius: var(--radius-row); background: var(--color-surface-raised); font-size: var(--text-note)">'
        f'{mono(n, "var(--color-ink-muted)")}<span style="flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</span>{right}</div>')
    pr = lambda n, title, branch, state, tone: (
        f'<div style="display: grid; gap: 3px; padding: 8px 10px; border-radius: var(--radius-row); background: var(--color-surface-raised)">'
        f'<div style="display: flex; align-items: center; gap: 10px; font-size: var(--text-note)">{ic("branch", 14, "var(--color-ink-dim)")}{mono(n, "var(--color-ink-muted)")}'
        f'<span style="flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</span>{pill(state, tone)}</div>'
        f'<div style="padding-left: 24px">{mono(branch, "var(--color-ink-dim)", "12px")}</div></div>')
    host_head = (
        '<header aria-label="Overlay-Kopf" style="display: flex; align-items: center; gap: 10px; height: 44px; padding: 0 10px 0 16px; flex: none; box-shadow: inset 0 -1px 0 var(--color-border)">'
        f'{ic("castle", 15, "var(--color-ink-muted)")}<b style="font-size: var(--text-note); font-weight: 600">Ticket</b>{cap("TENDR-1153 · workr")}<span style="flex: 1"></span>'
        + btn("Im Board öffnen", "secondary", "grid", True) + kbd("Esc") + btn("", "ghost", "x", True) + '</header>')
    panel = (
        '<div style="flex: 1; min-height: 0; overflow: hidden; display: grid; align-content: start; gap: 16px; padding: 16px 22px 0">'
        f'<div style="display: flex; align-items: center; gap: 8px">{mono("🔖 TENDR-1153", "var(--color-ink-muted)", "12px")}{cap("Story")}<span style="flex: 1"></span>'
        f'<span style="display: inline-flex; align-items: center; gap: 5px; font-size: var(--text-body-sm); color: var(--color-ink-muted)">JIRA{ic("external", 13)}</span></div>'
        '<h2 style="margin: -8px 0 0; font-size: var(--text-title); font-weight: 600; letter-spacing: var(--tracking-heading); line-height: 1.3">Schnellerfassung für Bestellungen im Küchenterminal</h2>'
        f'<div style="display: flex; align-items: center; gap: 8px; font-size: var(--text-body-sm); color: var(--color-ink-muted)">{pill("In Arbeit", "working", True)}<span>·</span><span>Martin</span><span>·</span><span>Epic Bestellung</span></div>'
        + card('<div style="display: grid; gap: 8px"><div style="display: flex; align-items: center; gap: 8px"><b style="font-size: var(--text-note); font-weight: 600">Nächster Schritt · Prüfen</b>'
               f'<span style="flex: 1"></span>{pill("PR offen", "result")}</div>'
               f'<span style="font-size: var(--text-note); color: var(--color-ink-muted)">Gebaut auf workr · Spur 1 – der Pull Request wartet auf deine Abnahme.</span></div>', "padding: 12px 14px")
        + sec("GitHub-Familie", "3", row("#3986", "Schnellerfassung · Story", pill("offen", "success")) + row("#3987", "Eingabefeld mit Artikelsuche", pill("gebaut", "brand"))
              + row("#3988", "Mengen per Tastatur", pill("gebaut", "brand")))
        + sec("Pull Requests", "2", pr("#3990", "Schnellerfassung im Küchenterminal", "feature/TENDR-1153-schnellerfassung", "Entwurf", "neutral")
              + pr("#3971", "Artikelsuche: Index für Kürzel", "feature/TENDR-1153-artikelsuche", "gemergt", "brand"))
        + '</div>')
    drawer = ('<section role="dialog" aria-label="Ticket als Overlay" style="position: absolute; right: 0; top: 52px; width: 640px; height: 768px; display: flex; flex-direction: column; '
              'box-sizing: border-box; background: var(--color-sidebar); box-shadow: var(--shadow-overlay), inset 1px 0 0 var(--color-border)">' + host_head + panel + '</section>')
    dim = ('<div aria-label="Abdunkelung · Klick schließt" style="position: absolute; left: var(--size-sidebar); top: 52px; right: 0; height: 768px; '
           'background: var(--color-scrim)"></div>')
    return shell("Chat · Ticket als Overlay", dim + drawer, space="tendr", session="TENDR-412 Pairing-Code")


p3 = [first_start(), update_dialog(), file_drop(), offline(), shortcuts(), vorlesen("hollr-next-light"), ticket_peek()]


p1 = [cmdk(), new_session(), new_session("hollr-next-light"), model_switch(), pair(), confirm(), input_dialog()]
p2 = [live(), live(True), live(picker=True), live_mini(), locked(), tip(), notif(), notif_center(), vorlesen(), context_menu()]
for name, frames, t in (("next-overlays.html", p1, "Overlays"), ("next-overlays-2.html", p2, "Overlays 2 · Live"), ("next-overlays-3.html", p3, "Overlays 3")):
    s = page(frames, t)
    try:
        s = keep_root_ids(open(ROOT + name).read(), s)
    except FileNotFoundError:
        pass
    open(ROOT + name, "w").write(s)
    print(name, len(s.encode()))
