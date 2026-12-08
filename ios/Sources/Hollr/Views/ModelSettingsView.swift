import SwiftUI

/// What Hollr starts an omp session for on a machine; the order of the screen.
enum ModelRole: String, CaseIterable, Identifiable {
    case grill, autoGrill, ticket, sandcastleSession, sandcastleAgents

    var id: String { rawValue }

    var title: String {
        switch self {
        case .grill: return String(localized: "Grill")
        case .autoGrill: return String(localized: "Auto-Grill")
        case .ticket: return String(localized: "JIRA-Ticket")
        case .sandcastleSession: return String(localized: "Sandcastle · Lauf-Sitzung")
        case .sandcastleAgents: return String(localized: "Sandcastle · Bau-Agenten")
        }
    }

    /// what the role starts with when no model is stored
    var emptyTitle: String {
        self == .sandcastleAgents ? String(localized: "Vorgabe des Projekts") : String(localized: "omp-Standard")
    }
}

extension HollrClient {
    /// nil = not set
    struct ModelChoice: Codable, Equatable {
        var model: String?
        var level: String?
    }

    /// A machine's agent models (`settings` gate): per machine, never synced.
    struct Settings: Codable, Equatable {
        let models: [String: ModelChoice]
        let advisor: String?
        let updatedAt: String?

        func choice(_ role: ModelRole) -> ModelChoice { models[role.rawValue] ?? ModelChoice() }
    }

    struct SettingsReply: Decodable {
        let settings: Settings
        /// omp's models and thinking levels, the pickers' choices; only when asked for
        let omp: ModelList?
    }

    /// The stored settings together with what omp offers on that machine.
    static func settings(_ server: Server) async throws -> SettingsReply {
        try await fs(server, ["op": "get", "omp": true], as: SettingsReply.self, command: "settings", seconds: 25)
    }

    /// The patch that replaces one role whole. The build agents take a level only with a model, so clearing their
    /// model clears the level too.
    static func settingsPatch(_ role: ModelRole, _ choice: ModelChoice) -> [String: Any] {
        let level = role == .sandcastleAgents && choice.model == nil ? nil : choice.level
        let fields: [String: Any] = ["model": choice.model ?? NSNull(), "level": level ?? NSNull()]
        return ["op": "set", "models": [role.rawValue: fields]]
    }

    static func advisorPatch(_ advisor: String?) -> [String: Any] {
        ["op": "set", "advisor": advisor ?? NSNull()]
    }

    /// Stores a patch; returns the settings as the machine holds them afterwards.
    static func setSettings(_ server: Server, _ patch: [String: Any]) async throws -> Settings {
        try await fs(server, patch, as: SettingsReply.self, command: "settings", seconds: 25).settings
    }
}

extension ModelList {
    /// How a stored model id reads: its name in omp's list, else the id – `unavailable` when the list has models
    /// but no longer this one (an empty list says nothing about it).
    func stored(_ id: String) -> (name: String, unavailable: Bool) {
        if let model = models.first(where: { $0.id == id }) { return (model.name, false) }
        return (id, !models.isEmpty)
    }
}

enum AdvisorModel {
    /// the form the gate accepts (`^[\w.:/-]{1,60}$`)
    static func isValid(_ text: String) -> Bool {
        text.range(of: #"^[A-Za-z0-9_.:/-]{1,60}$"#, options: .regularExpression) != nil
    }
}

/// Settings › Modelle: the omp model and thinking level a machine starts grills, tickets and Sandcastle runs with.
/// Every change is stored at once as a patch of its role; the screen shows what the machine answered.
struct ModelSettingsView: View {
    @Environment(ServerStore.self) private var store
    @State private var selected: Server.ID?
    @State private var settings: HollrClient.Settings?
    @State private var omp: ModelList?
    @State private var status: Status? = .loading
    /// the choice being stored, shown until the machine answers
    @State private var pending: [ModelRole: HollrClient.ModelChoice] = [:]
    @State private var errors: [ModelRole: String] = [:]
    @State private var advisor = ""
    @State private var advisorError: String?
    @State private var picking: ModelRole?
    @FocusState private var editingAdvisor: Bool

    private enum Status: Equatable {
        case loading
        case offline
        case tooOld
        case failed(String)
    }

    private var server: Server? { store.servers.first { $0.id == selected } ?? store.servers.first }

    var body: some View {
        List {
            Section {
                Text("Mit welchem omp-Modell Hollr Grills, Tickets und Sandcastle-Läufe auf diesem Rechner startet. Eine Angabe beim Start geht vor.")
                    .font(Typo.note).foregroundStyle(Theme.muted)
                if store.servers.count > 1, let server {
                    ScrollView(.horizontal, showsIndicators: false) {
                        Segmented(label: String(localized: "Rechner"),
                                  options: store.servers.map { (value: $0.id, title: $0.label) },
                                  selection: Binding(get: { server.id }, set: { selected = $0 }))
                    }
                }
            }
            .listRowBackground(Theme.bg)
            .listRowSeparator(.hidden)
            .listRowInsets(EdgeInsets(top: 4, leading: 4, bottom: 4, trailing: 4))
            if let status {
                Section {
                    notice(statusText(status), reload: status != .loading)
                }
                .listRowBackground(Theme.card)
            }
            if let settings {
                if status == nil, omp?.models.isEmpty ?? true {
                    Section {
                        notice(String(localized: "omp hat keine Modelle gemeldet."), reload: true,
                               detail: String(localized: "Gespeicherte Werte bleiben lesbar."))
                    }
                    .listRowBackground(Theme.card)
                }
                ForEach(ModelRole.allCases) { role in
                    section(role, settings)
                }
                .listRowBackground(Theme.card)
            }
        }
        .themedList()
        .navigationTitle("Modelle")
        .task(id: server?.id) {
            settings = nil
            omp = nil
            pending = [:]
            errors = [:]
            advisorError = nil
            status = .loading
            await load()
        }
        .refreshable { await load() }
        .onChange(of: editingAdvisor) { _, editing in
            if !editing { Task { await saveAdvisor() } }
        }
        .sheet(item: $picking) { role in
            if let server, let settings {
                ModelPicker(server: server, kind: "omp",
                            model: Binding(get: { shown(role, settings).model }, set: { model in
                                let level = shown(role, settings).level
                                Task { await save(role, .init(model: model, level: level)) }
                            }),
                            level: .constant(nil), title: role.title, current: shown(role, settings).model,
                            emptyTitle: role.emptyTitle, showsLevel: false, preloaded: omp)
                    .dialogSheet()
            }
        }
    }

    // MARK: rows

    private func section(_ role: ModelRole, _ settings: HollrClient.Settings) -> some View {
        let choice = shown(role, settings)
        // the build agents take a level only together with a model
        let levelOff = role == .sandcastleAgents && choice.model == nil
        return Section {
            modelRow(role, choice)
            Menu {
                Picker(String(localized: "Thinking"), selection: Binding(get: { choice.level ?? "" }, set: { level in
                    Task { await save(role, .init(model: choice.model, level: level.isEmpty ? nil : level)) }
                })) {
                    Text("Standard").tag("")
                    ForEach(levels(with: choice.level), id: \.self) { Text(verbatim: $0).tag($0) }
                }
            } label: {
                HStack(spacing: Gap.m) {
                    Text("Thinking").font(Typo.md.weight(.medium)).foregroundStyle(Theme.fg)
                    Spacer(minLength: Gap.s)
                    Text(choice.level ?? String(localized: "Standard")).font(Typo.md).foregroundStyle(Theme.muted)
                    Image(systemName: "chevron.up.chevron.down")
                        .font(.system(size: 11, weight: .medium)).foregroundStyle(Theme.dim)
                        .accessibilityHidden(true)
                }
                .contentShape(Rectangle())
            }
            .disabled(levelOff)
            .opacity(levelOff ? 0.45 : 1)
            if role == .autoGrill { advisorRow }
            if let message = errors[role] { Text(message).font(Typo.sm).foregroundStyle(Theme.red) }
            if role == .autoGrill, let advisorError { Text(advisorError).font(Typo.sm).foregroundStyle(Theme.red) }
        } header: {
            SectionHeader(title: role.title)
        } footer: {
            if levelOff {
                Text("Thinking gilt erst, wenn ein Modell gewählt ist.").font(Typo.sm).foregroundStyle(Theme.dim)
            }
        }
    }

    private func modelRow(_ role: ModelRole, _ choice: HollrClient.ModelChoice) -> some View {
        let stored = choice.model.map { id in omp?.stored(id) ?? (name: id, unavailable: false) }
        return Button {
            picking = role
        } label: {
            HStack(spacing: Gap.m) {
                Text("Modell").font(Typo.md.weight(.medium)).foregroundStyle(Theme.fg)
                Spacer(minLength: Gap.s)
                VStack(alignment: .trailing, spacing: 2) {
                    Text(stored?.name ?? role.emptyTitle)
                        .font(stored.map { $0.name == choice.model ? Typo.monoSmall : Typo.md } ?? Typo.md)
                        .foregroundStyle(Theme.muted).lineLimit(1).truncationMode(.middle)
                    if stored?.unavailable == true {
                        Text("nicht mehr verfügbar").font(Typo.sm).foregroundStyle(Theme.warn)
                    }
                }
                IconView(.chevronRight, size: 12).foregroundStyle(Theme.dim)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private var advisorRow: some View {
        HStack(spacing: Gap.m) {
            Text("Advisor").font(Typo.md.weight(.medium))
            TextField("Advisor", text: $advisor, prompt: Text("Standard").foregroundStyle(Theme.dim))
                .font(Typo.monoSmall)
                .multilineTextAlignment(.trailing)
                .textInputAutocapitalization(.never).autocorrectionDisabled()
                .focused($editingAdvisor)
                .submitLabel(.done)
        }
    }

    private func notice(_ text: String, reload: Bool, detail: String? = nil) -> some View {
        HStack(spacing: Gap.m) {
            VStack(alignment: .leading, spacing: 2) {
                Text(text).font(Typo.md.weight(.semibold)).foregroundStyle(reload ? Theme.warn : Theme.muted)
                if let detail { Text(detail).font(Typo.sm).foregroundStyle(Theme.muted) }
            }
            Spacer(minLength: Gap.s)
            if reload {
                Button("Neu laden") { Task { await load() } }.buttonStyle(.hollr(.primary, small: true))
            }
        }
    }

    // MARK: state

    private func shown(_ role: ModelRole, _ settings: HollrClient.Settings) -> HollrClient.ModelChoice {
        pending[role] ?? settings.choice(role)
    }

    /// omp's levels; a stored level it no longer lists stays selectable
    private func levels(with stored: String?) -> [String] {
        let levels = omp?.levels ?? []
        guard let stored, !levels.contains(stored) else { return levels }
        return levels + [stored]
    }

    private func statusText(_ status: Status) -> String {
        switch status {
        case .loading: return String(localized: "Lade …")
        case .offline: return String(localized: "offline")
        case .tooOld: return String(localized: "Hollr zu alt – in Werkzeuge aktualisieren")
        case let .failed(message): return message
        }
    }

    private func load() async {
        guard let server else {
            status = .failed(String(localized: "Kein Rechner gekoppelt."))
            return
        }
        let result: Status?
        do {
            let reply = try await HollrClient.settings(server)
            guard server.id == self.server?.id else { return }
            settings = reply.settings
            omp = reply.omp
            if !editingAdvisor { advisor = reply.settings.advisor ?? "" }
            result = nil
        } catch HollrError.server("not_allowed") {
            result = .tooOld
        } catch HollrError.server(let message) {
            result = .failed(message)
        } catch HollrError.badResponse {
            result = .failed(HollrError.badResponse.localizedDescription)
        } catch is DecodingError {
            result = .failed(HollrError.badResponse.localizedDescription)
        } catch {
            result = .offline
        }
        if server.id == self.server?.id { status = result }
    }

    private func save(_ role: ModelRole, _ choice: HollrClient.ModelChoice) async {
        guard let server, let settings, choice != settings.choice(role) else { return }
        errors[role] = nil
        pending[role] = choice
        defer { pending[role] = nil }
        do {
            let stored = try await HollrClient.setSettings(server, HollrClient.settingsPatch(role, choice))
            if server.id == self.server?.id { self.settings = stored }
        } catch {
            // the row falls back to what is stored
            if server.id == self.server?.id { errors[role] = error.localizedDescription }
        }
    }

    private func saveAdvisor() async {
        guard let server, let settings else { return }
        let text = advisor.trimmingCharacters(in: .whitespacesAndNewlines)
        guard text != settings.advisor ?? "" else {
            advisor = text
            advisorError = nil
            return
        }
        guard text.isEmpty || AdvisorModel.isValid(text) else {
            advisorError = String(localized: "Advisor: nur Buchstaben, Ziffern und . : / - _ (höchstens 60 Zeichen).")
            return
        }
        advisorError = nil
        do {
            let stored = try await HollrClient.setSettings(server, HollrClient.advisorPatch(text.isEmpty ? nil : text))
            guard server.id == self.server?.id else { return }
            self.settings = stored
            advisor = stored.advisor ?? ""
        } catch {
            guard server.id == self.server?.id else { return }
            advisorError = error.localizedDescription
            advisor = settings.advisor ?? ""
        }
    }
}
