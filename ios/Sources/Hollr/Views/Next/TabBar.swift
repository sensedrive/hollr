import SwiftUI

/// The iPhone's tabs (Hollr Next). The Live orb sits between Spaces and Suche – it starts/ends Live, it is no tab.
enum NextTab: String, Hashable {
    case inbox, spaces, search, more
}

/// Hollr Next tab bar (next_kit `tabbar`): 84 pt with the home indicator, the sidebar fill slightly translucent under a
/// hairline, four tabs (10 pt labels, 23 pt line icons, accent when selected) and the raised Live orb in the middle.
struct NextTabBar: View {
    @Binding var tab: NextTab
    /// what waits for you – the Inbox badge (hidden at 0)
    let inboxCount: Int
    /// a call runs: the orb glows
    let liveOn: Bool
    /// the orb is starting a call (a new chat is being opened)
    let liveBusy: Bool
    /// the selected tab tapped again (back to its first page)
    let onReselect: (NextTab) -> Void
    let onLive: () -> Void

    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            item(.inbox, symbol: "tray", title: "Inbox", badge: inboxCount)
            item(.spaces, symbol: "square.stack.3d.up", title: "Spaces")
            LiveOrb(on: liveOn, busy: liveBusy, action: onLive)
                .frame(maxWidth: .infinity)
            item(.search, symbol: HIcon.search.symbol, title: "Suche")
            item(.more, symbol: HIcon.more.symbol, title: "Mehr")
        }
        .padding(.horizontal, Gap.s)
        .padding(.top, Gap.s)
        // 50 pt + the home indicator's 34 pt = the design's 84 pt
        .frame(height: 50, alignment: .top)
        .frame(maxWidth: .infinity)
        .background {
            Theme.side.opacity(0.92)
                .background(.ultraThinMaterial)
                .overlay(alignment: .top) { Rectangle().fill(Theme.border).frame(height: 1) }
                .ignoresSafeArea(edges: .bottom)
        }
    }

    private func item(_ key: NextTab, symbol: String, title: LocalizedStringKey, badge: Int = 0) -> some View {
        let selected = tab == key
        return Button {
            if selected { onReselect(key) } else { tab = key }
        } label: {
            VStack(spacing: 3) {
                Image(systemName: symbol)
                    .font(.system(size: 20, weight: .regular))
                    .frame(width: 28, height: 23)
                    .overlay(alignment: .topLeading) {
                        // the kit: left edge 6 pt right of the icon's centre, 4 pt above it
                        if badge > 0 { TabBadge(count: badge).offset(x: 20, y: -4) }
                    }
                Text(title).font(.system(size: 10, weight: .medium)).lineLimit(1)
            }
            .foregroundStyle(selected ? Theme.accent : Theme.dim)
            .frame(maxWidth: .infinity)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? [.isSelected] : [])
        .accessibilityValue(badge > 0 ? String(localized: "\(badge) warten") : "")
    }
}

/// The tab's count (16 pt, waiting amber, page-coloured number).
private struct TabBadge: View {
    let count: Int

    var body: some View {
        Text(verbatim: count > 99 ? "99+" : "\(count)")
            .font(.system(size: 10, weight: .bold).monospacedDigit())
            .foregroundStyle(Theme.bg)
            .padding(.horizontal, 4)
            .frame(minWidth: 16, minHeight: 16)
            .background(Theme.warn, in: Capsule())
            .fixedSize()
            .accessibilityHidden(true)
    }
}

/// The Live orb (56 pt, green radial gradient, raised 22 pt out of the bar, float shadow; the live glow only while a
/// call runs). Tap starts or ends Live.
struct LiveOrb: View {
    let on: Bool
    let busy: Bool
    let action: () -> Void

    /// the mic on the green (kit: #04120b)
    private static let ink = Color(hex: 0x04120B)
    private static let size: CGFloat = 56

    var body: some View {
        Button(action: action) {
            ZStack {
                Circle().fill(Theme.live)
                // radial-gradient(circle at 35% 30%, live mixed 35 % towards white → live at 70 %)
                Circle().fill(RadialGradient(colors: [Color.white.opacity(0.35), Color.white.opacity(0)],
                                             center: UnitPoint(x: 0.35, y: 0.3), startRadius: 0, endRadius: 38))
                if busy {
                    ProgressView().tint(Self.ink)
                } else {
                    Image(systemName: HIcon.mic.symbol)
                        .font(.system(size: 22, weight: .semibold))
                        .foregroundStyle(Self.ink)
                }
            }
            .frame(width: Self.size, height: Self.size)
            .elevation(.float, radius: Self.size / 2)
            .modifier(OrbGlow(on: on))
            .contentShape(Circle())
        }
        .buttonStyle(OrbPress())
        .padding(.top, -22)
        .disabled(busy)
        .sensoryFeedback(.impact(weight: .medium), trigger: on)
        .accessibilityLabel(on ? String(localized: "Live beenden") : String(localized: "Live starten"))
    }
}

private struct OrbGlow: ViewModifier {
    let on: Bool

    func body(content: Content) -> some View {
        if on { content.glow(.live, radius: 999) } else { content }
    }
}

private struct OrbPress: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.94 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}
