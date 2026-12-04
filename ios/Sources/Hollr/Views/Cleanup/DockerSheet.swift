import SwiftUI

/// The confirmation before Docker removes anything: exactly what goes (each entry, why it can go, its size), what gets
/// free and the command that does it. A stack shows its containers, its PR and its teardown – lul-workr's own for a
/// test server; a compose stack's volumes go only when ticked. A stack that still runs or whose PR is open says so in
/// orange and its button reads „Trotzdem abbauen“ (the removal then sends `force`). Confirming closes the sheet at once
/// (AGENTS.md); the server checks each entry again and the rows show „wird entfernt …“.
struct DockerConfirmSheet: View {
    let request: DockerRequest
    /// confirmed: (a compose stack's volumes too)
    let onConfirm: (_ volumes: Bool) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var volumes = false

    private var items: [DockerItem] { request.items }

    private var title: String {
        if let stack = request.stack { return String(localized: "Stack \(stack.name) abbauen?") }
        if items.count == 1, let item = items.first {
            return item.kind == .cache ? String(localized: "Build-Cache leeren?") : String(localized: "\(item.name) entfernen?")
        }
        return String(localized: "\(String(items.count)) Einträge entfernen?")
    }

    var body: some View {
        DialogScaffold(icon: .trash, tone: .danger, title: title, onClose: { dismiss() }) {
            if let stack = request.stack { stackContent(stack) } else { itemsContent }
        } footer: {
            VStack(spacing: Gap.s) {
                if let stack = request.stack {
                    Button { confirm() } label: {
                        Label(stack.refusal != nil ? String(localized: "Trotzdem abbauen") : String(localized: "Stack abbauen"), icon: .trash)
                    }
                    .buttonStyle(WorktreeSolidButtonStyle(color: Theme.red))
                } else {
                    Button { confirm() } label: { Label(confirmLabel, icon: .trash) }
                        .buttonStyle(.hollr(.primary, fullWidth: true))
                        .disabled(items.isEmpty)
                }
                Button("Abbrechen") { dismiss() }
                    .buttonStyle(.hollr(.secondary, fullWidth: true))
                Text(verbatim: command)
                    .font(Typo.monoXS)
                    .foregroundStyle(Theme.dim)
                    .lineLimit(2)
                    .multilineTextAlignment(.center)
            }
            .frame(maxWidth: .infinity)
        }
        .dialogSheet()
    }

    // MARK: one stack

    @ViewBuilder private func stackContent(_ stack: DockerStack) -> some View {
        subtitle(stack)
            .font(Typo.note)
            .foregroundStyle(Theme.muted)
            .padding(.top, -10)
        Text(stack.kind == "workr"
             ? String(localized: "lul-workr räumt den ganzen Stack mit seinem eigenen Abbau ab: alle Apps, die Datenbank, Redis, Postfach und Dateispeicher. Die Testdaten sind danach weg; ein neuer Deploy baut alles frisch.")
             : String(localized: "docker compose down stoppt und entfernt die Container des Projekts und sein Netz. Die Volumes bleiben, außer du hakst sie unten an."))
            .foregroundStyle(Theme.muted)
        if let refusal = stack.refusal { CleanupBox(text: refusal) }
        if !stack.containers.isEmpty {
            InboxChipFlow(spacing: 5) {
                // the apps by their own name: tendr-pr-2624-backoffice.web.1 → backoffice
                ForEach(stack.containers.prefix(14), id: \.self) { c in chip(appName(c, stack: stack)) }
                if stack.containers.count > 14 { chip(String(localized: "… \(String(stack.containers.count - 14)) weitere")) }
            }
            .padding(.vertical, 10).padding(.horizontal, 12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Theme.raised, in: RoundedRectangle(cornerRadius: Radius.row, style: .continuous))
        }
        if stack.kind == "compose" && !stack.volumes.isEmpty {
            Toggle(isOn: $volumes) {
                VStack(alignment: .leading, spacing: 1) {
                    Text("Volumes auch löschen (\(String(stack.volumes.count)), \(Worktrees.bytes(stack.volumeSize)))").font(Typo.md)
                    Text("Die Daten darin sind danach weg: \(stack.volumes.joined(separator: ", "))")
                        .font(Typo.sm).foregroundStyle(Theme.dim)
                }
            }
            .padding(.vertical, 10).padding(.horizontal, 14)
            .background(Theme.raised, in: RoundedRectangle(cornerRadius: Radius.row, style: .continuous))
        }
        CleanupFreed(label: String(localized: "Wird frei:"), size: stack.size + (volumes ? stack.volumeSize : 0),
                     extra: stack.memory > 0 ? String(localized: "\(Worktrees.bytes(stack.memory)) RAM") : nil)
    }

    private func subtitle(_ stack: DockerStack) -> Text {
        var text = Text(stack.kind == "workr" ? String(localized: "Testserver von lul-workr") : String(localized: "compose-Projekt"))
        if let machine = request.machine { text = text + Text(verbatim: " · \(machine)") }
        if let pr = stack.pr {
            let label: String
            switch pr.state {
            case "merged": label = String(localized: "PR #\(String(pr.n)) gemergt")
            case "closed": label = String(localized: "PR #\(String(pr.n)) geschlossen")
            default: label = String(localized: "PR #\(String(pr.n)) offen")
            }
            text = text + Text(verbatim: " · ") + Text(label).foregroundStyle(pr.state == "open" ? Theme.orange : Theme.green)
        }
        return text
    }

    private func chip(_ text: String) -> some View {
        Text(verbatim: text)
            .font(Typo.monoSmall)
            .foregroundStyle(Theme.fg)
            .padding(.horizontal, 7).padding(.vertical, 2)
            .background(Theme.wash(0.08), in: RoundedRectangle(cornerRadius: 6, style: .continuous))
    }

    private func appName(_ container: String, stack: DockerStack) -> String {
        container.replacingOccurrences(of: "\(stack.name)-", with: "")
            .replacingOccurrences(of: #"\.web\.\d+$"#, with: "", options: .regularExpression)
    }

    // MARK: entries

    /// the list as shown: anonymous volumes (often hundreds, 0 B each) as one line
    private struct Line: Identifiable {
        let item: DockerItem
        let machine: String?

        var id: String { "\(machine ?? "")|\(item.key)" }
    }

    private var lines: [Line] {
        var out: [Line] = []
        let several = request.groups.count > 1
        for group in request.groups {
            let anon = group.items.filter { $0.kind == .volume && Docker.isAnonymous($0.name) }
            let rest = group.items.filter { !($0.kind == .volume && Docker.isAnonymous($0.name)) }
            var list = anon.count < 2 ? group.items : rest
            if anon.count >= 2 {
                list.append(DockerItem(key: "anon|\(group.server.id.uuidString)", kind: .volume,
                                       name: String(localized: "\(String(anon.count)) anonyme Volumes"),
                                       size: anon.reduce(0) { $0 + $1.size }, why: String(localized: "anonym, an keinem Container")))
            }
            out += list.map { Line(item: $0, machine: several ? group.server.label : nil) }
        }
        return Docker.stableSorted(out) { $0.item.size > $1.item.size }
    }

    private var named: [DockerItem] { items.filter { $0.kind == .volume && !Docker.isAnonymous($0.name) } }

    @ViewBuilder private var itemsContent: some View {
        Text(verbatim: (request.machine.map { "\($0): " } ?? "")
             + String(localized: "Nur mit Dockers eigenen Befehlen, nichts mit Gewalt: was ein Container inzwischen braucht, lehnt Hollr ab. Läuft im Hintergrund, die Zeilen zeigen den Stand."))
            .foregroundStyle(Theme.muted)
        Rows {
            ForEach(lines) { line in row(line.item, machine: line.machine) }
        }
        if !named.isEmpty {
            CleanupBox(text: String(localized: "Benannte Volumes (\(named.map(\.name).joined(separator: ", "))): die Daten darin sind danach weg."))
        }
        CleanupFreed(label: String(localized: "Wird frei:"), size: items.reduce(0) { $0 + $1.size })
    }

    private func row(_ item: DockerItem, machine: String?) -> some View {
        HStack(spacing: 10) {
            IconView(.check, size: 13).foregroundStyle(Theme.green).frame(width: 16)
            VStack(alignment: .leading, spacing: 1) {
                Text(verbatim: item.name)
                    .font(item.key.hasPrefix("anon|") || item.kind == .cache ? Typo.note : Typo.monoSmall)
                    .foregroundStyle(Theme.fg)
                    .lineLimit(1).truncationMode(.middle)
                Text(verbatim: [machine, item.why].compactMap { $0 }.joined(separator: " · "))
                    .font(Typo.xs).foregroundStyle(Theme.dim).lineLimit(1)
            }
            Spacer(minLength: Gap.s)
            Text(Worktrees.bytes(item.size)).font(Typo.monoSmall.weight(.semibold)).foregroundStyle(Theme.fg)
        }
        .padding(.vertical, 7).padding(.horizontal, Gap.m)
    }

    private var confirmLabel: String {
        if items.count == 1, let item = items.first {
            return item.kind == .cache ? String(localized: "Leeren") : String(localized: "Entfernen")
        }
        return String(localized: "\(String(items.count)) entfernen")
    }

    private var command: String {
        if let stack = request.stack {
            return stack.kind == "compose" ? "docker compose -p \(stack.name) down\(volumes ? " --volumes" : "")" : stack.teardown?.cmd ?? ""
        }
        var seen: [String] = []
        for item in items where !seen.contains(Docker.command(item)) { seen.append(Docker.command(item)) }
        return seen.joined(separator: " · ")
    }

    private func confirm() {
        onConfirm(request.stack?.kind == "compose" && volumes)
        dismiss()
    }
}
