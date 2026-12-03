import SwiftUI

/// Design tokens of the MagicFink `hollr-desktop` v9 design (tokens.json), resolved against the current palette
/// (Settings → Design). Views take every colour from here – no ad-hoc colours.
enum Theme {
    private static var p: Palette { Palette.current }

    // MARK: surfaces

    /// page background (--color-bg)
    static var bg: Color { Color(hex: p.bg) }
    /// sheets, dialogs, menus, tab bar (--color-side: halfway between page and card on dark themes)
    static var side: Color { if let side = p.side { return Color(hex: side) }; return p.isDark ? Color(hex: Palette.mix(p.bg, p.surface, 0.5)) : Color(hex: p.surface) }
    /// cards and row groups (--color-card)
    static var card: Color { Color(hex: p.surface) }
    /// inputs, focus cards, the composer, tool output (--color-raised)
    static var raised: Color { Color(hex: p.raised) }
    /// 1 px card and divider lines (--color-border)
    static var border: Color { if let line = p.line { return fg.opacity(line) }; return Color(hex: p.border) }
    /// popovers, menus, the raised layer above cards (--elevated)
    static var elevated: Color {
        if let e = p.elevated { return Color(hex: e) }
        return Color(hex: p.isDark ? Palette.mix(p.raised, p.fg, 0.05) : p.surface)
    }
    /// stronger hairline: hover, focus rings at rest, dividers that must read (--border-strong)
    static var borderStrong: Color {
        if let line = p.line { return fg.opacity(line * 1.8) }
        return Color(hex: Palette.mix(p.border, p.fg, 0.2))
    }
    /// dimmed backdrop behind sheets and overlays (--scrim)
    static var scrim: Color { p.isDark ? Color(hex: 0x05060A).opacity(0.6) : fg.opacity(0.26) }
    /// terminal background (--term-bg)
    static var termBg: Color {
        if let t = p.termBg { return Color(hex: t) }
        return Color(hex: p.isDark ? Palette.mix(p.bg, 0x000000, 0.4) : Palette.mix(p.bg, p.fg, 0.03))
    }

    // MARK: text

    /// text (--color-text) – with opacity also for subtle fills (`wash`)
    static var fg: Color { Color(hex: p.fg) }
    /// secondary text (--color-text-muted)
    static var muted: Color { Color(hex: p.muted) }
    /// hints, times, counts – mixed towards muted for contrast, like the desktop app (--color-dim)
    static var dim: Color { Color(hex: p.isNext ? p.dim : Palette.mix(p.dim, p.muted, 0.6)) }
    /// a subtle fill: the text colour at `amount` (color-mix(in srgb, var(--color-text) N%, transparent))
    static func wash(_ amount: Double) -> Color { fg.opacity(amount) }
    /// the standard subtle fill (--wash: text at 5 % dark, 4 % light)
    static var washSoft: Color { fg.opacity(p.isDark ? 0.05 : 0.04) }

    // MARK: accent

    static var accent: Color { Color(hex: p.accent) }
    /// selected options, active icon buttons (--color-accent-soft)
    static var accentSoft: Color { accent.opacity(p.isNext ? (p.isDark ? 0.15 : 0.1) : 0.2) }
    /// text/icons on an accent-filled surface (--color-on-accent)
    static var onAccent: Color { p.isDark ? Color(hex: p.isNext ? p.bg : 0x0B0C0F) : .white }

    // MARK: hues

    static var red: Color { Color(hex: p.red) }
    static var green: Color { Color(hex: p.green) }
    static var yellow: Color { Color(hex: p.yellow) }
    static var orange: Color { Color(hex: p.orange) }
    static var purple: Color { Color(hex: p.purple) }
    static var cyan: Color { Color(hex: p.cyan) }
    static var pink: Color { Color(hex: p.pink) }
    static var blue: Color { Color(hex: p.blue) }

    // MARK: semantic

    /// connected, live call, success, toggles on
    static var live: Color { green }
    /// an agent is working
    static var work: Color { purple }
    /// waits for you (question, confirmation, warning)
    static var warn: Color { orange }
    /// italics in agent answers: text tinted 30 % towards purple (desktop `color-mix(fg 70%, purple)`)
    static var emphasis: Color { Color(hex: Palette.mix(p.fg, p.purple, 0.3)) }
    /// A hue as text in agent answers (bold, headings, inline code, table heads): mixed towards the text colour
    /// where it reads below 4.5:1 on the page – Latte's yellow (2.3:1) or Solarized Light's green (3:1) were
    /// hard to read. Hues that already read well (Hollr, Hollr Hell, GitHub Light) stay as they are.
    static func ink(_ hue: KeyPath<Palette, UInt32>) -> Color {
        Color(hex: Palette.readable(p[keyPath: hue], text: p.fg, on: p.bg))
    }

    /// A workspace's own colour (same name → same colour on every device and the desktop app): the project bar on
    /// cards and rows. FNV-1a 32-bit over the lowercased UTF-8 name, the TOP 3 bits pick the hue – the low bits only
    /// see the bytes' low bits (hollr, tendr, magicfink and kasse all landed on one colour with `% 8`).
    static func identity(_ name: String) -> Color {
        let hues: [UInt32] = [p.accent, p.purple, p.orange, p.cyan, p.pink, p.green, p.blue, p.yellow]
        return Color(hex: hues[identityIndex(name)])
    }

    /// index into the 8 identity hues – the desktop app computes the same
    static func identityIndex(_ name: String) -> Int {
        var hash: UInt32 = 2166136261
        for byte in name.lowercased().utf8 { hash = (hash ^ UInt32(byte)) &* 16777619 }
        return Int(hash >> 29)
    }

    static func statusColor(_ status: String) -> Color { PaneState(status: status).color }

    static func statusLabel(_ status: String) -> String { PaneState(status: status).label }

    static func ompStateLabel(_ state: String?) -> String {
        switch state {
        case "listening": return String(localized: "hört zu")
        case "speaking": return "spricht"
        case "working", "thinking": return String(localized: "arbeitet")
        case "muted": return String(localized: "stumm")
        case "connecting": return "verbindet"
        case let s?: return s
        case nil: return "verbunden"
        }
    }
}

/// A pane's state as the design shows it (atom StatusDot): violet working, orange waits for you, accent blue
/// new result (unread), grey ring ready, a small dot when no agent runs.
enum PaneState {
    case working, blocked, result, idle, none

    init(status: String, agent: Bool = true) {
        guard agent else { self = .none; return }
        switch status {
        case "working": self = .working
        case "blocked": self = .blocked
        case "done": self = .result
        case "idle": self = .idle
        default: self = .none
        }
    }

    var color: Color {
        switch self {
        case .working: return Theme.work
        case .blocked: return Theme.warn
        case .result: return Theme.accent
        case .idle, .none: return Theme.dim
        }
    }

    var label: String {
        switch self {
        case .working: return String(localized: "arbeitet")
        case .blocked: return String(localized: "wartet auf dich")
        case .result: return String(localized: "neues Ergebnis")
        case .idle: return String(localized: "bereit")
        case .none: return String(localized: "kein Agent")
        }
    }
}

/// Type scale (font.size-*): the design's pixel sizes on the matching Dynamic Type styles, so text scales with
/// the system setting and "Ansicht skalieren".
enum Typo {
    /// 11 – section labels, counts, meta
    static let xs = Font.caption2
    /// 12 – secondary lines, chips, small buttons
    static let sm = Font.caption
    /// 13 – buttons, menu items, tool steps
    static let note = Font.footnote
    /// 14–15 – body text in cards and rows
    static let md = Font.subheadline
    /// 15 semibold – card titles, dialog titles
    static let lg = Font.subheadline.weight(.semibold)
    /// 22 bold – page heads inside content
    static let xl = Font.title2.weight(.bold)
    /// 28 bold – large titles (navigation bar)
    static let xxl = Font.title.weight(.bold)
    /// 34 bold – Next display (page titles); pair with `.displayTracking()` (-0.6)
    static let display = Font.system(size: 34, weight: .bold)
    static let displayTracking: CGFloat = -0.6
    /// 24 bold – Next heading, tracking -0.3
    static let heading = Font.system(size: 24, weight: .bold)
    static let headingTracking: CGFloat = -0.3
    /// 18 semibold – Next title (card / sheet titles)
    static let title = Font.system(size: 18, weight: .semibold)
    /// mono (font.family-mono): branches, paths, tool names, diff lines
    static let mono = Font.system(.footnote, design: .monospaced)
    static let monoSmall = Font.system(.caption, design: .monospaced)
    static let monoXS = Font.system(.caption2, design: .monospaced)
}

/// Spacing scale (space.1 … space.7).
enum Gap {
    static let xs: CGFloat = 4
    static let s: CGFloat = 8
    static let m: CGFloat = 12
    static let l: CGFloat = 16
    static let xl: CGFloat = 24
    static let xxl: CGFloat = 32
    static let xxxl: CGFloat = 48
}

/// Corner radii (Hollr Next radius-*), all drawn as continuous rounded rectangles.
enum Radius {
    static let sm: CGFloat = 8
    static let md: CGFloat = 10
    /// option rows, inputs, menus' items
    static let row: CGFloat = 12
    /// cards, row groups
    static let lg: CGFloat = 16
    /// dialogs, sheets
    static let dialog: CGFloat = 20
    static let xl: CGFloat = 24
    /// the composer
    static let composer: CGFloat = 22
}

/// Control sizes (size.*): 44 pt touch targets on the phone, 32 pt compact controls, 36 pt buttons, 22 pt pills.
enum Metric {
    static let touch: CGFloat = 44
    static let control: CGFloat = 32
    static let button: CGFloat = 36
    static let pill: CGFloat = 22
}

/// Hollr Next shadows (--shadow-*). Apply with `.elevation(.card, radius: Radius.lg)`.
enum Shadow {
    case card, float, overlay, menu

    /// (y offset, blur radius, dark opacity, light opacity) of the drop shadow
    fileprivate var drop: (y: CGFloat, blur: CGFloat, dark: Double, light: Double) {
        switch self {
        case .card: return (1, 1, 0.3, 0.06)
        case .float: return (16, 20, 0.45, 0.12)
        case .overlay: return (24, 32, 0.55, 0.18)
        case .menu: return (12, 16, 0.45, 0.14)
        }
    }

    /// dark: inset top highlight; light: 1 px ring
    fileprivate var edge: (dark: Double, light: Double) {
        switch self {
        case .card: return (0.04, 0.04)
        case .float: return (0.06, 0.05)
        case .overlay, .menu: return (0.06, 0.06)
        }
    }
}

/// Hollr Next state glows (--glow-*): a tinted 1 px ring plus a soft halo. Apply with `.glow(.waiting, radius: Radius.lg)`.
enum Glow {
    case working, waiting, live

    var color: Color {
        switch self {
        case .working: return Theme.work
        case .waiting: return Theme.warn
        case .live: return Theme.live
        }
    }

    fileprivate var ring: Double {
        let dark = Palette.current.isDark
        switch self {
        case .working: return dark ? 0.35 : 0.3
        case .waiting, .live: return dark ? 0.4 : 0.35
        }
    }

    fileprivate var halo: (opacity: Double, blur: CGFloat) {
        let dark = Palette.current.isDark
        switch self {
        case .working: return dark ? (0.18, 12) : (0.12, 10)
        case .waiting: return dark ? (0.16, 12) : (0.12, 10)
        case .live: return dark ? (0.22, 16) : (0.14, 12)
        }
    }
}

private struct ElevationModifier: ViewModifier {
    let shadow: Shadow
    let radius: CGFloat

    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
        let dark = Palette.current.isDark
        let drop = shadow.drop
        content
            .overlay {
                if dark {
                    shape.strokeBorder(LinearGradient(colors: [.white.opacity(shadow.edge.dark), .clear],
                                                      startPoint: .top, endPoint: .center), lineWidth: 1)
                } else {
                    shape.strokeBorder(Theme.fg.opacity(shadow.edge.light), lineWidth: 1)
                }
            }
            .shadow(color: (dark ? Color.black : Theme.fg).opacity(dark ? drop.dark : drop.light),
                    radius: drop.blur, x: 0, y: drop.y)
    }
}

private struct GlowModifier: ViewModifier {
    let glow: Glow
    let radius: CGFloat

    func body(content: Content) -> some View {
        let halo = glow.halo
        content
            .overlay(RoundedRectangle(cornerRadius: radius, style: .continuous)
                .strokeBorder(glow.color.opacity(glow.ring), lineWidth: 1))
            .shadow(color: glow.color.opacity(halo.opacity), radius: halo.blur)
    }
}

extension View {
    /// A Hollr Next shadow around a rounded shape of `radius`.
    func elevation(_ shadow: Shadow, radius: CGFloat = Radius.lg) -> some View {
        modifier(ElevationModifier(shadow: shadow, radius: radius))
    }

    /// A Hollr Next state glow around a rounded shape of `radius` (999 for capsules/circles).
    func glow(_ glow: Glow, radius: CGFloat = Radius.lg) -> some View {
        modifier(GlowModifier(glow: glow, radius: radius))
    }

    /// Display tracking (-0.6) for `Typo.display` titles.
    func displayTracking() -> some View { tracking(Typo.displayTracking) }

    /// Heading tracking (-0.3) for `Typo.heading`.
    func headingTracking() -> some View { tracking(Typo.headingTracking) }
}

extension Color {
    init(hex: UInt32) {
        self.init(red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }
}

extension Palette {
    /// `a` blended towards `b` by `t` (0…1), per channel – like CSS color-mix in sRGB.
    static func mix(_ a: UInt32, _ b: UInt32, _ t: Double) -> UInt32 {
        func channel(_ shift: UInt32) -> UInt32 {
            let x = Double((a >> shift) & 0xFF), y = Double((b >> shift) & 0xFF)
            return UInt32((x * (1 - t) + y * t).rounded()) << shift
        }
        return channel(16) | channel(8) | channel(0)
    }

    /// WCAG relative luminance of an sRGB colour.
    static func luminance(_ c: UInt32) -> Double {
        func linear(_ shift: UInt32) -> Double {
            let v = Double((c >> shift) & 0xFF) / 255
            return v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4)
        }
        let r: Double = linear(16), g: Double = linear(8), b: Double = linear(0)
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }

    /// WCAG contrast ratio (1…21).
    static func contrast(_ a: UInt32, _ b: UInt32) -> Double {
        let x = luminance(a), y = luminance(b)
        return (max(x, y) + 0.05) / (min(x, y) + 0.05)
    }

    /// `hue`, mixed towards `text` in 10 % steps until it reads at 4.5:1 on `page` (`text` itself at the latest).
    static func readable(_ hue: UInt32, text: UInt32, on page: UInt32) -> UInt32 {
        for step in 0..<10 {
            let c = mix(hue, text, Double(step) / 10)
            if contrast(c, page) >= 4.5 { return c }
        }
        return text
    }
}
