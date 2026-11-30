// swift-tools-version:6.0
// hollr-voice: the macOS side of the desktop app's local voice conversation (docs/live-local/SPEC.md §10.2).
// The app's Rust (src-tauri/src/voice/mac.rs) talks to it over stdin/stdout; it is bundled as a Tauri sidecar.
import PackageDescription

let package = Package(
    name: "hollr-voice",
    // the app's minimum (tauri.macos.conf.json); the local model needs macOS 26 and is offered only there
    platforms: [.macOS(.v12)],
    targets: [
        .target(name: "VoiceAudioEngine"),
        // Sources/hollr-voice/Brain links to ios/Sources/Hollr/Voice/Brain: the same model code as the iOS app
        .executableTarget(name: "hollr-voice", dependencies: ["VoiceAudioEngine"]),
        // manual measurement on a real Mac (mic frames, echo cancellation, duck latency); not bundled
        .executableTarget(name: "voice-check", dependencies: ["VoiceAudioEngine"]),
    ],
    swiftLanguageModes: [.v5]
)
