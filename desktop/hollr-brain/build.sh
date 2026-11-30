#!/bin/sh
# Builds hollr-brain (release) into hollr-brain/target/release/, where the Linux packages take it from
# (src-tauri/tauri.linux.conf.json runs this before `tauri dev` / `tauri build`). x86_64 builds for x86-64-v3 (AVX2,
# FMA, F16C: without them the model is too slow to talk to; the app checks the CPU before starting the runner),
# aarch64 for the base set.
set -eu
cd "$(dirname "$0")"
if [ "$(uname -m)" = x86_64 ]; then
  export RUSTFLAGS="-C target-cpu=x86-64-v3"
fi
cargo build --release --locked
