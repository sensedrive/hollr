use std::path::{Path, PathBuf};
use std::process::Command;

fn main() {
    // whisper.cpp's Metal backend uses `@available`, which needs `___isPlatformVersionAtLeast` from
    // clang's runtime (libclang_rt.osx.a). rustc links with `-nodefaultlibs`, so clang doesn't add
    // it by itself – on some toolchains (GitHub's macOS runners) the link then fails.
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        let out = std::process::Command::new("xcrun")
            .args(["clang", "--print-resource-dir"])
            .output()
            .expect("xcrun clang --print-resource-dir");
        let dir = String::from_utf8_lossy(&out.stdout).trim().to_string();
        println!("cargo:rustc-link-search=native={dir}/lib/darwin");
        println!("cargo:rustc-link-lib=static=clang_rt.osx");
        voice_helper();
    }
    tauri_build::build()
}

/// The Swift helper of the local voice conversation (src/voice/mac.rs), built for the app's target and put where
/// tauri.macos.conf.json's `externalBin` expects it (binaries/hollr-voice-<target triple>) – before tauri_build,
/// which copies it next to the app binary and fails without it.
fn voice_helper() {
    let manifest = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap());
    let package = manifest.join("../voice-helper");
    let target = std::env::var("TARGET").unwrap();
    let arch = match std::env::var("CARGO_CFG_TARGET_ARCH").unwrap().as_str() {
        "aarch64" => "arm64",
        other => other,
    }
    .to_string();
    for watched in ["Package.swift", "Sources"] {
        println!("cargo:rerun-if-changed={}", package.join(watched).display());
    }
    // Sources/hollr-voice/Brain links here; cargo does not follow the link
    println!("cargo:rerun-if-changed={}", manifest.join("../../ios/Sources/Hollr/Voice/Brain").display());

    // one build directory per target: the Intel DMG is cross-built on the same Apple Silicon runner
    let scratch = package.join(".build").join(&target);
    let swift = |extra: &[&str]| {
        let mut cmd = Command::new("swift");
        cmd.args(["build", "-c", "release", "--product", "hollr-voice", "--arch", &arch])
            .arg("--package-path")
            .arg(&package)
            .arg("--scratch-path")
            .arg(&scratch)
            .args(extra);
        cmd
    };
    let status = swift(&[]).status().expect("swift build of desktop/voice-helper (needs Xcode)");
    assert!(status.success(), "swift build of desktop/voice-helper failed");
    let bin_dir = swift(&["--show-bin-path"]).output().expect("swift build --show-bin-path").stdout;
    let built = Path::new(String::from_utf8_lossy(&bin_dir).trim()).join("hollr-voice");
    let dest = manifest.join("binaries").join(format!("hollr-voice-{target}"));
    std::fs::create_dir_all(dest.parent().unwrap()).unwrap();
    std::fs::copy(&built, &dest).unwrap_or_else(|e| panic!("copy {} → {}: {e}", built.display(), dest.display()));
}
