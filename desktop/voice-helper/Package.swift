// swift-tools-version:6.0
// hollr-voice: the macOS audio of the desktop app's local voice conversation (docs/live-local/SPEC.md §10.2) –
// microphone with echo cancellation and the speaker it cancels. The app's Rust (src-tauri/src/voice/mac.rs) talks to
// it over stdin/stdout; it is bundled as a Tauri sidecar.
import PackageDescription

let package = Package(
    name: "hollr-voice",
    // the app's minimum (tauri.macos.conf.json)
    platforms: [.macOS(.v12)],
    targets: [
        .target(name: "VoiceAudioEngine"),
        .executableTarget(name: "hollr-voice", dependencies: ["VoiceAudioEngine"]),
        // manual measurement on a real Mac (mic frames, echo cancellation, duck latency); not bundled
        .executableTarget(name: "voice-check", dependencies: ["VoiceAudioEngine"]),
    ],
    swiftLanguageModes: [.v5]
)
