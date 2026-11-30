#!/usr/bin/env bash
# Builds ios/Frameworks/PhononCore.xcframework – Phonon's C API (desktop/phonon-core, feature `ffi`, header
# include/phonon_core.h) as static libraries for iOS, the iOS simulator and Mac Catalyst.
#   ios/scripts/build-phonon.sh                          every slice for arm64
#   ios/scripts/build-phonon.sh maccatalyst arm64 x86_64 one slice for these architectures
# The Hollr scheme runs it before every build (pre-action in project.yml) with that build's platform and architectures:
# cargo only compiles when the crate changed, and the framework is only rewritten when one of its libraries did.
# Release, size-optimised – except the tensor crates, whose speed decides whether speech keeps up.
set -euo pipefail

ios="$(cd "$(dirname "$0")/.." && pwd)"
root="$(dirname "$ios")"
# Xcode's pre-actions run with a minimal PATH: rustup's usual places first, wherever we were called from
PATH="${CARGO_HOME:-$HOME/.cargo}/bin:$HOME/.cargo/bin:$PATH"
export PATH

# called from Xcode: its environment (SDKROOT, deployment targets, …) would send cargo's host builds to the iOS SDK
if [ -n "${PLATFORM_NAME:-}" ] && [ -z "${PHONON_CLEAN_ENV:-}" ]; then
  case "$PLATFORM_NAME" in
    iphoneos) slice=ios ;;
    iphonesimulator) slice=ios-simulator ;;
    macosx) slice=maccatalyst ;;
    *) echo "error: PhononCore: unbekannte Plattform $PLATFORM_NAME" >&2; exit 1 ;;
  esac
  # the toolchain may live outside ~/.cargo (CI runners set CARGO_HOME/RUSTUP_HOME): keep where cargo was found
  cargo_dir="$(dirname "$(command -v cargo 2>/dev/null || echo "${CARGO_HOME:-$HOME/.cargo}/bin/cargo")")"
  # shellcheck disable=SC2086 # ARCHS is a list
  exec env -i PHONON_CLEAN_ENV=1 HOME="$HOME" ${CARGO_HOME:+CARGO_HOME="$CARGO_HOME"} ${RUSTUP_HOME:+RUSTUP_HOME="$RUSTUP_HOME"} \
    PATH="$cargo_dir:$HOME/.cargo/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin" \
    "$0" "$slice" $ARCHS
fi

command -v cargo >/dev/null || { echo "error: PhononCore braucht Rust (https://rustup.rs)" >&2; exit 1; }

# slice → rust target per architecture
triple() {
  case "$1/$2" in
    ios/arm64) echo aarch64-apple-ios ;;
    ios-simulator/arm64) echo aarch64-apple-ios-sim ;;
    ios-simulator/x86_64) echo x86_64-apple-ios ;;
    maccatalyst/arm64) echo aarch64-apple-ios-macabi ;;
    maccatalyst/x86_64) echo x86_64-apple-ios-macabi ;;
    *) echo "error: PhononCore: $1 für $2 gibt es nicht" >&2; exit 1 ;;
  esac
}

if [ $# -eq 0 ]; then
  builds=("ios arm64" "ios-simulator arm64" "maccatalyst arm64")
else
  slice="$1"; shift
  builds=("$slice ${*:-arm64}")
fi

manifest="$root/desktop/src-tauri/Cargo.toml"
target_dir="$root/desktop/src-tauri/target"
libs="$ios/build/phonon"
out="$ios/Frameworks/PhononCore.xcframework"
size=(--config 'profile.release.opt-level="s"')
for p in ptts xn xn-gemm xn-gemm-common xn-gemm-f32 pulp; do
  size+=(--config "profile.release.package.$p.opt-level=3")
done
export IPHONEOS_DEPLOYMENT_TARGET=17.0
# deterministic archives: an unchanged library stays byte for byte the same
export ZERO_AR_DATE=1

# Only the C API stays visible. Other Rust static libraries in the app (FluidAudio's text processing) bring their own
# copy of Rust's standard library – its symbols (rust_eh_personality …) would clash with ours at the link.
exports="$libs/exports.txt"
mkdir -p "$libs"
echo '_phonon_*' >"$exports"

for build in "${builds[@]}"; do
  read -r slice archs <<<"$build"
  case "$slice" in ios) platform=ios ;; ios-simulator) platform=ios-simulator ;; *) platform=mac-catalyst ;; esac
  mkdir -p "$libs/$slice"
  parts=()
  for arch in $archs; do
    t="$(triple "$slice" "$arch")"
    rustup target list --installed 2>/dev/null | grep -qx "$t" || rustup target add "$t"
    cargo rustc --quiet --manifest-path "$manifest" -p phonon-core --release --target "$t" \
      --no-default-features --features ffi --crate-type staticlib "${size[@]}"
    xcrun ld -r -reproducible -arch "$arch" -platform_version "$platform" "$IPHONEOS_DEPLOYMENT_TARGET" "$IPHONEOS_DEPLOYMENT_TARGET" \
      -all_load -exported_symbols_list "$exports" -o "$libs/$slice/$t.o" "$target_dir/$t/release/libphonon_core.a"
    rm -f "$libs/$slice/$t.a"
    xcrun libtool -static -o "$libs/$slice/$t.a" "$libs/$slice/$t.o"
    parts+=("$libs/$slice/$t.a")
  done
  lib="$libs/$slice/libphonon_core.a"
  # rewritten only when it changes, so the framework (and the app's link) stays as it is otherwise
  tmp="$lib.new"
  if [ ${#parts[@]} -eq 1 ]; then cp "${parts[0]}" "$tmp"; else lipo -create "${parts[@]}" -output "$tmp"; fi
  if cmp -s "$tmp" "$lib"; then rm "$tmp"; else mv "$tmp" "$lib"; fi
done

# the framework holds every slice built on this machine so far
args=()
newest="$root/desktop/phonon-core/include"
for lib in "$libs"/*/libphonon_core.a; do
  args+=(-library "$lib" -headers "$root/desktop/phonon-core/include")
  [ "$lib" -nt "$newest" ] && newest="$lib"
done
for h in "$root"/desktop/phonon-core/include/*; do [ "$h" -nt "$newest" ] && newest="$h"; done
if [ -f "$out/Info.plist" ] && [ "$out/Info.plist" -nt "$newest" ] \
  && [ "$(find "$out" -name libphonon_core.a | wc -l)" -eq "$(find "$libs" -name libphonon_core.a | wc -l)" ]; then
  exit 0
fi
tmp="$ios/build/PhononCore.xcframework"
rm -rf "$tmp"
xcodebuild -create-xcframework "${args[@]}" -output "$tmp" >/dev/null
rm -rf "$out"
mkdir -p "$(dirname "$out")"
mv "$tmp" "$out"
echo "PhononCore.xcframework: $(cd "$libs" && echo */)"
