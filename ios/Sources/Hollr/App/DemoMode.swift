#if DEBUG
import Foundation

/// Debug-only demo data for screenshots and design reviews (`-hollrDemo YES`): two made-up servers with the
/// spaces, sessions, chats and limits of the MagicFink design's mock (lib/mock.ts). The demo servers live only in
/// memory, are never saved and never touch the network – `HollrClient` answers their read commands from here and
/// refuses to connect to them.
enum DemoMode {
    static var isOn: Bool { UserDefaults.standard.bool(forKey: "hollrDemo") }

    static let fingerprint = "SHA256:hollr-demo"

    static let servers: [Server] = [
        Server(id: UUID(uuidString: "00000000-0000-4000-8000-0000000000D1")!, label: "devbox", user: "martin",
               addresses: ["devbox.invalid"], port: 22, hostFingerprint: fingerprint, deviceId: "demo"),
        Server(id: UUID(uuidString: "00000000-0000-4000-8000-0000000000D2")!, label: "mac-studio", user: "martin",
               addresses: ["mac-studio.invalid"], port: 22, hostFingerprint: fingerprint, deviceId: "demo"),
    ]

    static func isDemo(_ server: Server) -> Bool { server.hostFingerprint == fingerprint }

    /// stdout of `hollr gate <command>` (plus the JSON body for fs-style commands) on a demo server.
    static func answer(_ command: String, _ body: [String: Any] = [:], on server: Server) -> Data {
        let words = command.split(separator: " ").map(String.init)
        let studio = server.label == "mac-studio"
        let json: Any
        switch words.first ?? "" {
        case "tree": json = ["workspaces": studio ? studioTree : devboxTree]
        case "spaces": json = ["spaces": markHidden(studio ? studioSpaces : devboxSpaces, on: server)]
        case "timeline": json = timeline(words.count > 1 ? words[1] : "")
        case "usage": json = usage
        case "ports": json = ["ports": studio ? [] : [["port": 3000, "title": "hollr preview", "process": "bun", "cwd": "/home/martin/code/hollr"]]]
        case "kinds": json = ["kinds": ["omp", "claude", "codex"]]
        case "screen": json = ["text": "martin@devbox ~/code/hollr (main) $ bun run check\n✓ 214 Tests grün\nmartin@devbox ~/code/hollr (main) $ "]
        case "history": json = ["events": []]
        case "close": json = ["ok": true]
        case "fs": json = fs(body["op"] as? String ?? "")
        case "space": json = spaceOp(body, on: server)
        case "plugins": json = body["op"] as? String == "updates" ? ["updates": [String: Any]()] : ["plugins": []]
        case "shared": json = sharedOp(body, on: server)
        case "machines": json = ["machines": [], "requests": []]
        case "chats": json = chatsOp(body, on: server)
        case "settings": json = settingsOp(body, on: server)
        default: json = [:]
        }
        return (try? JSONSerialization.data(withJSONObject: json)) ?? Data("{}".utf8)
    }

    /// the agent models and advisor per demo server (`settings` gate): what a `set` sent stays for the process
    private static var agentSettings: [UUID: [String: Any]] = [:]

    private static func settingsOp(_ body: [String: Any], on server: Server) -> [String: Any] {
        let settings: [String: Any] = lock.withLock {
            var stored = agentSettings[server.id] ?? [
                "models": ["grill": ["model": "anthropic/claude-opus-5-5", "level": "high"]],
                "advisor": NSNull(), "updatedAt": NSNull(),
            ]
            if body["op"] as? String == "set" {
                var models = stored["models"] as? [String: Any] ?? [:]
                for (role, choice) in body["models"] as? [String: Any] ?? [:] { models[role] = choice }
                stored["models"] = models
                if let advisor = body["advisor"] { stored["advisor"] = advisor }
                agentSettings[server.id] = stored
            }
            return stored
        }
        guard body["omp"] as? Bool == true else { return ["settings": settings] }
        let omp: [String: Any] = [
            "kind": "omp", "levelName": "Thinking", "canSwitch": true,
            "levels": ["auto", "off", "minimal", "low", "medium", "high", "xhigh", "max"],
            "models": [["id": "anthropic/claude-opus-5-5", "name": "Claude Opus 5.5", "group": "anthropic"]],
        ]
        return ["settings": settings, "omp": omp]
    }

    /// spaces hidden with „Verstecken“ per demo server (in memory, like the servers); nil = not touched yet: the
    /// devbox starts with its idle `finksmart-web` hidden, so the demo shows the „Versteckt“ row
    private static var hidden: [UUID: Set<String>] = [:]
    private static let lock = NSLock()

    private static func hiddenIds(_ server: Server) -> Set<String> {
        hidden[server.id] ?? (server.label == "mac-studio" ? [] : ["w4"])
    }

    private static func markHidden(_ spaces: [[String: Any]], on server: Server) -> [[String: Any]] {
        let ids = lock.withLock { hiddenIds(server) }
        return spaces.map { space in
            guard let id = space["id"] as? String, ids.contains(id) else { return space }
            return space.merging(["hidden": true]) { $1 }
        }
    }

    private static func spaceOp(_ body: [String: Any], on server: Server) -> [String: Any] {
        let op = body["op"] as? String
        if op == "info" { return ["agents": 2, "dirty": 3, "unpushed": 1, "isWorktree": false] }
        guard op == "hide" || op == "unhide", let ws = body["ws"] as? String else { return [:] }
        let ids: Set<String> = lock.withLock {
            var ids = hiddenIds(server)
            if op == "hide" { ids.insert(ws) } else { ids.remove(ws) }
            hidden[server.id] = ids
            return ids
        }
        return ["hidden": ids.sorted()]
    }

    /// what both apps share, per demo server (in memory, like the servers); each starts with a pinned chat, the
    /// devbox with a renamed one too – so the Chats tab shows every group
    private static var shared: [UUID: SharedState] = [:]

    private static func initialShared(_ server: Server) -> SharedState {
        var doc = SharedState()
        if server.label == "mac-studio" {
            doc.chatPins = ["m2"]
        } else {
            doc.chatPins = ["c4"]
            doc.chatTitles = ["c3": "Regex: Rechnungsnummern RE-2026-…"]
        }
        return doc
    }

    private static func sharedOp(_ body: [String: Any], on server: Server) -> [String: Any] {
        let changes: [SharedChange] = body["op"] as? String == "patch"
            ? (body["changes"] as? [[String: Any]] ?? []).compactMap(SharedChange.init(json:)) : []
        let doc: SharedState = lock.withLock {
            let next = (shared[server.id] ?? initialShared(server)).applying(changes)
            shared[server.id] = next
            return next
        }
        let data = (try? JSONEncoder().encode(doc)) ?? Data("{}".utf8)
        return ["shared": (try? JSONSerialization.jsonObject(with: data)) ?? [:]]
    }

    // MARK: herdr tree

    private static func pane(_ id: String, _ agent: String?, _ status: String, _ title: String, _ cwd: String) -> [String: Any] {
        var p: [String: Any] = ["pane": id, "status": status, "title": title, "cwd": cwd, "focused": false, "live": agent == "omp"]
        if let agent { p["agent"] = agent }
        return p
    }

    private static func workspace(_ id: String, _ label: String, _ number: Int, _ status: String,
                                  _ tabs: [(String, [[String: Any]])]) -> [String: Any] {
        ["id": id, "label": label, "number": number, "focused": number == 1, "status": status,
         "tabs": tabs.enumerated().map { i, tab in
             ["id": "\(id)t\(i + 1)", "label": tab.0, "number": i + 1, "focused": i == 0, "panes": tab.1] as [String: Any]
         }]
    }

    private static let devboxTree: [[String: Any]] = [
        workspace("w1", "hollr", 1, "working", [
            ("UI-Feinschliff", [pane("w1:p1", "omp", "working", "UI-Feinschliff", "/home/martin/code/hollr-worktrees/holo-desktop-ui")]),
            ("Server-Tests", [pane("w1:p2", "claude", "done", "Server-Tests", "/home/martin/code/hollr")]),
            ("zsh", [pane("w1:p3", nil, "idle", "zsh", "/home/martin/code/hollr")]),
        ]),
        workspace("w2", "tendr", 2, "blocked", [
            ("Kunden-Screen", [pane("w2:p4", "omp", "blocked", "Kunden-Screen", "/home/martin/code/tendr")]),
        ]),
        workspace("w3", "side-window-reset", 3, "done", [
            ("Nebenfenster zurücksetzen", [pane("w3:p5", "omp", "done", "Nebenfenster zurücksetzen", "/home/martin/code/hollr-worktrees/side-window-reset")]),
        ]),
        workspace("w4", "finksmart-web", 4, "idle", [
            ("zsh", [pane("w4:p6", nil, "idle", "zsh", "/home/martin/code/finksmart-web")]),
        ]),
        workspace("w5", "Chats", 5, "idle", [
            ("Sauerteig-Zeitplan", [pane("w5:p7", "omp", "idle", "Sauerteig-Zeitplan", "/home/martin/chats")]),
        ]),
    ]

    private static let studioTree: [[String: Any]] = [
        workspace("s1", "sandcastle", 1, "working", [
            ("Release 0.9", [pane("s1:q1", "codex", "working", "Release 0.9", "/Users/martin/code/sandcastle")]),
        ]),
        // a chat just started: no first message yet, so not in the chat list
        workspace("s2", "Chats", 2, "idle", [
            ("chats", [pane("s2:q2", "omp", "idle", "chats", "/Users/martin/chats")]),
        ]),
    ]

    // MARK: spaces

    private static let now = Date().timeIntervalSince1970 * 1000

    private static func space(_ id: String, _ label: String, _ number: Int, _ status: String, _ root: String, repo: String,
                              worktree: Bool = false, branch: String, ahead: Int = 0, behind: Int = 0, dirty: Int = 0,
                              subject: String, minutes: Double, panes: Int) -> [String: Any] {
        ["id": id, "label": label, "number": number, "focused": number == 1, "status": status, "root": root,
         "repo": repo, "isWorktree": worktree, "paneCount": panes,
         "git": ["branch": branch, "ahead": ahead, "behind": behind, "dirty": dirty,
                 "lastCommit": ["hash": "a1b2c3d", "subject": subject, "at": now - minutes * 60_000]]]
    }

    private static let devboxSpaces: [[String: Any]] = [
        space("w1", "hollr", 1, "working", "/home/martin/code/hollr", repo: "hollr", branch: "main", ahead: 1, dirty: 3,
              subject: "Calmer desktop UI: one bar per session", minutes: 42, panes: 3),
        space("w3", "side-window-reset", 3, "done", "/home/martin/code/hollr-worktrees/side-window-reset", repo: "hollr", worktree: true,
              branch: "side-window-reset", subject: "Side window: reset starts fresh", minutes: 12, panes: 1),
        space("w2", "tendr", 2, "blocked", "/home/martin/code/tendr", repo: "tendr", branch: "feature/kunden", dirty: 7,
              subject: "Kundenliste: erste Version", minutes: 95, panes: 1),
        space("w4", "finksmart-web", 4, "idle", "/home/martin/code/finksmart-web", repo: "finksmart-web", branch: "main", behind: 2,
              subject: "Impressum aktualisiert", minutes: 60 * 26, panes: 1),
        ["id": "w5", "label": "Chats", "number": 5, "focused": false, "status": "idle", "root": "/home/martin/chats",
         "isWorktree": false, "paneCount": 1, "origin": "chat"],
    ]

    private static let studioSpaces: [[String: Any]] = [
        space("s1", "sandcastle", 1, "working", "/Users/martin/code/sandcastle", repo: "sandcastle", branch: "release/0.9",
              subject: "Bump version to 0.9.0", minutes: 2, panes: 1),
        ["id": "s2", "label": "Chats", "number": 2, "focused": false, "status": "idle", "root": "/Users/martin/chats",
         "isWorktree": false, "paneCount": 1, "origin": "chat"],
    ]

    // MARK: chats without a project

    /// the start of today (ms): the older chats sit on fixed days, so every day group shows
    private static let midnight = Calendar.current.startOfDay(for: Date()).timeIntervalSince1970 * 1000

    private static let devboxChats: [[String: Any]] = [
        ["id": "c1", "title": "Sauerteig-Zeitplan", "at": now - 120_000, "pane": "w5:p7", "status": "idle"],
        ["id": "c2", "title": "Mietvertrag: Kündigungsfrist", "at": max(midnight, now - 3_600_000)],
        ["id": "c3", "title": "Regex für Rechnungsnummern", "at": max(midnight, now - 5 * 3_600_000)],
        ["id": "c4", "title": "Urlaubsplanung Gardasee", "at": midnight - 10 * 3_600_000],
        ["id": "c5", "title": "SQL: doppelte Kunden finden", "at": midnight - 6 * 3_600_000],
        ["id": "c6", "title": "Geschenkideen", "at": midnight - 4 * 86_400_000],
        ["id": "c7", "title": "Steuer: Homeoffice-Pauschale", "at": midnight - 9 * 86_400_000],
    ]

    private static let studioChats: [[String: Any]] = [
        ["id": "m1", "title": "Swift: Actors einfach erklärt", "at": max(midnight, now - 2 * 3_600_000)],
        ["id": "m2", "title": "Vortrag Hollr gliedern", "at": midnight - 2 * 86_400_000],
        ["id": "m3", "title": "Rezept: Linsencurry", "at": midnight - 20 * 86_400_000],
    ]

    /// list: both servers have chats (the mac-studio also one just started); new / resume open the server's chat
    private static func chatsOp(_ body: [String: Any], on server: Server) -> [String: Any] {
        let studio = server.label == "mac-studio"
        guard body["op"] as? String == "list" else { return ["pane": studio ? "s2:q2" : "w5:p7"] }
        return studio ? ["workspace": "s2", "chats": studioChats] : ["workspace": "w5", "chats": devboxChats]
    }

    // MARK: timelines

    private static func timeline(_ pane: String) -> [String: Any] {
        let start = now - 754_000
        switch pane.split(separator: ":").last.map(String.init) ?? pane {
        case "p1":
            return [
                "title": "UI-Feinschliff", "running": true, "waiting": false, "turnStartedAt": start,
                "model": "claude-opus-5-5", "status": "working",
                "line": ["model": "claude-opus-5-5", "folder": "holo-desktop-ui", "branch": "holo-desktop-ui", "dirty": 3, "context": "38%"],
                "jobs": [["id": "j1", "type": "bash", "label": "bun run dev", "startedAt": start]],
                "todo": [["name": "Umsetzen", "tasks": [
                    ["content": "Tabs mit fester Punktbreite", "status": "completed"],
                    ["content": "Seitenleiste auf 4 / 8 / 12 px", "status": "completed"],
                    ["content": "Statuspunkt-Farben", "status": "completed"],
                    ["content": "Vorschau prüfen", "status": "completed"],
                    ["content": "bun run check grün bekommen", "status": "in_progress"],
                    ["content": "Screenshot hell/dunkel", "status": "pending"],
                    ["content": "Changelog", "status": "pending"],
                ]]],
                "items": [
                    ["k": "user", "id": "u1", "source": "typed", "at": start,
                     "text": "Zieh bitte die Seitenleiste aufs 8px-Raster und sorg dafür, dass die Tabs nicht mehr springen, wenn der Status wechselt."],
                    ["k": "thinking", "id": "t1", "text": "Die Tabs springen, weil der Statuspunkt schrumpft, wenn kein Agent läuft. Erst die Abstände in der Seitenleiste messen …"],
                    ["k": "text", "id": "x1", "text": """
                    Zwei Ursachen gefunden:

                    - Der Punkt für „kein Agent“ ist schmaler als die anderen – der Tabname rückt beim Wechsel nach links. Eine feste Breite für den Punkt-Container löst das, ohne die Optik zu ändern.
                    - Die Seitenleiste mischt drei Abstände; ich ziehe alles auf `4 / 8 / 12 px`.
                    - Vorschau zum Vergleichen: [localhost:5173/preview](http://localhost:5173/preview) · Screenshot [screenshot-hell.png](screenshot-hell.png)
                    """],
                    ["k": "tools", "id": "c1", "calls": [
                        ["id": "c1a", "name": "grep", "label": "Gesucht", "detail": "dot.unknown · 3 Dateien", "status": "ok", "ms": 420],
                        ["id": "c1b", "name": "edit", "label": "Geändert", "detail": "WorkspaceTabs.svelte", "status": "ok", "ms": 80,
                         "add": 3, "del": 2, "path": "desktop/src/lib/components/WorkspaceTabs.svelte"],
                        ["id": "c1c", "name": "bash", "label": "bun run check", "status": "running", "ms": 12_000],
                    ]],
                ],
            ]
        case "p4":
            return [
                "title": "Kunden-Screen", "running": false, "waiting": true, "model": "claude-opus-5-5", "status": "blocked", "jobs": [],
                "items": [
                    ["k": "user", "id": "u1", "source": "typed", "at": now - 300_000, "text": "Bau den Kunden-Screen mit Liste und Suche."],
                    ["k": "text", "id": "x1", "text": "Die Liste steht, die Suche filtert schon. Eine Frage zur Datenmenge, bevor ich weitermache:"],
                    ["k": "ask", "id": "a1", "pending": true, "header": "Paginierung",
                     "question": "Soll die Kundenliste serverseitig paginiert werden oder reicht Filtern im Client für die ersten 500 Einträge?",
                     "options": ["Serverseitig paginieren (Cursor)", "Im Client filtern, später umstellen", "Erst messen, dann entscheiden"],
                     "descriptions": ["Skaliert, braucht einen neuen Endpunkt", "Schnell gebaut, reicht bis ~500 Kunden", ""],
                     "recommended": 0],
                ],
            ]
        case "p5":
            return [
                "title": "Nebenfenster zurücksetzen", "running": false, "waiting": false, "status": "done", "jobs": [],
                "items": [
                    ["k": "user", "id": "u1", "source": "typed", "at": now - 900_000, "text": "„Zurücksetzen“ im Nebenfenster soll wirklich neu anfangen."],
                    ["k": "text", "id": "x1", "text": "„Zurücksetzen“ leert jetzt das Nebengespräch und startet es mit dem aktuellen Stand der Hauptsitzung neu. 3 Dateien geändert, Tests grün."],
                    ["k": "end", "id": "e1", "ms": 512_000, "status": "done"],
                ],
            ]
        default:
            return ["running": pane.hasSuffix("q1"), "waiting": false, "jobs": [], "items": [
                ["k": "user", "id": "u1", "source": "typed", "at": now - 400_000, "text": "Schreib den Changelog aus den Commits seit 0.8."],
                ["k": "text", "id": "x1", "text": "42 Tests grün, ein Flake in `tunnel_smoke`."],
            ]]
        }
    }

    // MARK: limits

    private static let usage: [String: Any] = [
        "limits": [
            ["provider": "anthropic", "account": "martin", "label": "Claude 5 Hour", "window": "5 Hour", "used": 0.72, "resetsAt": now + 7_800_000],
            ["provider": "anthropic", "account": "martin", "label": "Claude 7 Day", "window": "7 Day", "used": 0.31, "resetsAt": now + 302_400_000],
            ["provider": "openai-codex", "account": "martin", "label": "ChatGPT 5 Hour", "window": "5 Hour", "used": 0.08, "resetsAt": now + 9_000_000],
        ],
        "capacity": [
            ["provider": "anthropic", "window": "5h", "accounts": 1, "used": 0.72],
            ["provider": "anthropic", "window": "7d", "accounts": 1, "used": 0.31],
            ["provider": "openai-codex", "window": "5h", "accounts": 1, "used": 0.08],
        ],
    ]

    // MARK: git / files

    private static func fs(_ op: String) -> Any {
        switch op {
        case "changes":
            return ["branch": "main", "staged": [], "unstaged": [
                ["path": "desktop/src/lib/components/SpacesSidebar.svelte", "status": "M", "add": 11, "del": 9],
                ["path": "desktop/src/app.css", "status": "M", "add": 4, "del": 4],
                ["path": "desktop/src/lib/components/Icon.svelte", "status": "A", "add": 38, "del": 0],
            ]]
        case "graph":
            return ["changes": ["files": 3, "add": 53, "del": 13], "commits": [
                ["hash": "a1b2c3d", "parents": ["b2c3d4e"], "subject": "Calmer desktop UI: one bar per session", "author": "Martin", "at": now - 2_520_000, "refs": "HEAD -> main"],
                ["hash": "b2c3d4e", "parents": ["c3d4e5f"], "subject": "Flat line icons everywhere", "author": "Martin", "at": now - 86_400_000, "refs": NSNull()],
                ["hash": "c3d4e5f", "parents": [], "subject": "0.40.0: UI review fixes", "author": "Martin", "at": now - 172_800_000, "refs": "tag: v0.40.0"],
            ]]
        case "branches":
            return ["local": [
                ["name": "main", "subject": "Calmer desktop UI", "at": now - 2_520_000, "current": true, "ahead": 1, "behind": 0],
                ["name": "holo-desktop-ui", "subject": "Tabs: feste Punktbreite", "at": now - 600_000, "current": false, "ahead": 4, "behind": 0],
            ], "remote": []]
        case "ls":
            return ["entries": [
                ["name": "desktop", "dir": true, "size": 0, "mtime": now - 600_000],
                ["name": "ios", "dir": true, "size": 0, "mtime": now - 3_600_000],
                ["name": "server", "dir": true, "size": 0, "mtime": now - 7_200_000],
                ["name": "README.md", "dir": false, "size": 4_210, "mtime": now - 86_400_000],
            ]]
        case "read":
            return ["path": "README.md", "size": 64, "binary": false, "truncated": false, "text": "# Hollr\n\nSprich mit deinen Coding-Agents – vom iPhone und vom Desktop.\n"]
        case "files":
            return ["files": ["desktop/src/app.css", "desktop/src/lib/theme.ts"]]
        default:
            return [:]
        }
    }
}

extension SharedChange {
    /// a change as the app sends it (`json`) – read back by the demo server
    init?(json: [String: Any]) {
        guard let path = json["path"] as? [String], !path.isEmpty else { return nil }
        // the body comes straight from `SharedChange.json` (Swift values, never serialized)
        let value: Value
        switch json["value"] {
        case let ids as [String]: value = .ids(ids)
        case let text as String: value = .text(text)
        case let number as Double: value = .number(number)
        case is Bool: value = .flag
        default: value = .remove
        }
        self.init(path: path, value: value)
    }
}
#endif
