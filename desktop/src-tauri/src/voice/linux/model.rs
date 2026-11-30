//! The local voice model on Linux (SPEC §8.1): Qwen3-4B-Instruct-2507, Q4_K_M GGUF, downloaded on first use into
//! `<app data>/llm/`. The file is pinned to one revision with its size and SHA-256; an interrupted download keeps its
//! `.part` and continues from there next time.

use std::io::{Read, Seek, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use anyhow::{Context, Result, anyhow, bail};
use sha2::{Digest, Sha256};

pub const FILE: &str = "Qwen3-4B-Instruct-2507-Q4_K_M.gguf";
const URL: &str = "https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/a06e946bb6b655725eafa393f4a9745d460374c9/Qwen3-4B-Instruct-2507-Q4_K_M.gguf";
pub const BYTES: u64 = 2_497_281_120;
const SHA256: &str = "3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597";

/// `<app data>/llm`, next to the whisper models
pub fn dir(app_data: &Path) -> PathBuf {
    app_data.join("llm")
}

pub fn path(dir: &Path) -> PathBuf {
    dir.join(FILE)
}

/// Downloaded completely (the checksum was checked before the file got its name).
pub fn is_downloaded(dir: &Path) -> bool {
    std::fs::metadata(path(dir)).is_ok_and(|m| m.len() == BYTES)
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// Downloads the model into `dir` (continuing a `.part` left from before); `progress` gets 0 … 1. Stops with an
/// error as soon as `cancel` is set – the part stays for the next try.
pub fn download(dir: &Path, cancel: &AtomicBool, progress: impl FnMut(f64)) -> Result<PathBuf> {
    download_from(URL, BYTES, SHA256, dir, cancel, progress)
}

fn download_from(url: &str, bytes: u64, sha256: &str, dir: &Path, cancel: &AtomicBool, mut progress: impl FnMut(f64)) -> Result<PathBuf> {
    let file = path(dir);
    if is_downloaded(dir) {
        return Ok(file);
    }
    std::fs::create_dir_all(dir).context("Modellordner")?;
    let part = file.with_extension("gguf.part");
    let mut out = std::fs::OpenOptions::new().read(true).append(true).create(true).open(&part).context("Modelldatei")?;

    // what is there already goes into the checksum first (a part longer than the model is junk)
    let mut hasher = Sha256::new();
    let mut have = out.metadata()?.len();
    if have > bytes {
        out.set_len(0)?;
        have = 0;
    }
    out.rewind()?;
    let mut buf = vec![0u8; 1 << 16];
    let mut left = have;
    while left > 0 {
        let n = out.read(&mut buf[..(left as usize).min(1 << 16)])?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
        left -= n as u64;
    }

    if have < bytes {
        let agent: ureq::Agent = ureq::Agent::config_builder().timeout_connect(Some(Duration::from_secs(20))).build().into();
        let resp = agent
            .get(url)
            .header("Range", format!("bytes={have}-"))
            .call()
            .map_err(|e| anyhow!("Download fehlgeschlagen: {e}"))?;
        if resp.status() != 206 && have > 0 {
            // the server sends it all again: start over
            out.set_len(0)?;
            hasher = Sha256::new();
            have = 0;
        }
        let mut reader = resp.into_body().into_reader();
        let mut reported = Instant::now();
        loop {
            if cancel.load(Ordering::Relaxed) {
                bail!("Abgebrochen");
            }
            let n = reader.read(&mut buf).map_err(|e| anyhow!("Download unterbrochen: {e}"))?;
            if n == 0 {
                break;
            }
            out.write_all(&buf[..n]).context("Modelldatei schreiben")?;
            hasher.update(&buf[..n]);
            have += n as u64;
            if reported.elapsed() > Duration::from_millis(150) {
                reported = Instant::now();
                progress(have as f64 / bytes as f64);
            }
        }
        out.flush()?;
    }
    if have != bytes {
        bail!("Download unvollständig ({have} von {bytes} Bytes)");
    }
    if hex(&hasher.finalize()) != sha256 {
        drop(out);
        let _ = std::fs::remove_file(&part);
        bail!("Download beschädigt (Prüfsumme stimmt nicht)");
    }
    std::fs::rename(&part, &file).context("Modelldatei ablegen")?;
    progress(1.0);
    Ok(file)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// a tiny HTTP server answering one request with `body` from the requested `Range` on
    fn serve(body: &'static [u8], ranges: bool) -> String {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/model", listener.local_addr().unwrap());
        std::thread::spawn(move || {
            let (mut s, _) = listener.accept().unwrap();
            let mut req = [0u8; 2048];
            let n = s.read(&mut req).unwrap();
            let req = String::from_utf8_lossy(&req[..n]).to_lowercase();
            let from = req.split("range: bytes=").nth(1).and_then(|r| r.split('-').next()?.parse::<usize>().ok()).unwrap_or(0);
            let (status, rest) = if ranges && from > 0 { ("206 Partial Content", &body[from..]) } else { ("200 OK", body) };
            let head = format!("HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", rest.len());
            s.write_all(head.as_bytes()).unwrap();
            s.write_all(rest).unwrap();
        });
        url
    }

    fn sha(body: &[u8]) -> String {
        hex(&Sha256::digest(body))
    }

    const BODY: &[u8] = b"GGUF-0123456789-abcdefghijklmnopqrstuvwxyz";

    #[test]
    fn continues_a_part_and_checks_the_sum() {
        let dir = std::env::temp_dir().join(format!("hollr-llm-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(path(&dir).with_extension("gguf.part"), &BODY[..10]).unwrap();
        let mut last = 0.0;
        let file = download_from(&serve(BODY, true), BODY.len() as u64, &sha(BODY), &dir, &AtomicBool::new(false), |p| last = p).unwrap();
        assert_eq!(std::fs::read(&file).unwrap(), BODY);
        assert_eq!(last, 1.0);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn starts_over_when_the_server_ignores_the_range_and_drops_a_broken_download() {
        let dir = std::env::temp_dir().join(format!("hollr-llm-full-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let part = path(&dir).with_extension("gguf.part");
        std::fs::write(&part, b"GGUF-01").unwrap();
        let file = download_from(&serve(BODY, false), BODY.len() as u64, &sha(BODY), &dir, &AtomicBool::new(false), |_| {}).unwrap();
        assert_eq!(std::fs::read(&file).unwrap(), BODY);

        std::fs::remove_file(&file).unwrap();
        let e = download_from(&serve(BODY, false), BODY.len() as u64, &sha(b"other"), &dir, &AtomicBool::new(false), |_| {}).unwrap_err();
        assert_eq!(e.to_string(), "Download beschädigt (Prüfsumme stimmt nicht)");
        assert!(!part.exists() && !file.exists());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
