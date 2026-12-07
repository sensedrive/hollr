//! Server files on this computer – what the file preview plays (video, audio) or hands to the system's default app.
//! `hollr gate file` sends a file piece by piece (`offset`/`length`, 4 MiB each: one gate line stays small); the
//! pieces land in the app's cache, where the webview streams the file through the asset protocol
//! (tauri.conf.json, scope `$APPCACHE/files/**`) and the system opens it. Same path, size and mtime = the same
//! cache file: opened again it doesn't download again.

use std::collections::HashMap;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, SystemTime};

use anyhow::{Context, Result, bail};
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_opener::OpenerExt;
use tokio::task::AbortHandle;

use crate::hollr::{self, Hollr};

/// The most the server sends per call.
pub const PIECE: u64 = 4 * 1024 * 1024;
/// Cached files nobody opened for this long go (videos are big).
const KEEP: Duration = Duration::from_secs(7 * 24 * 3600);

/// Running downloads by the id the webview gave them (it cancels by that id before the call returns).
#[derive(Default)]
pub struct Fetches {
    running: Mutex<HashMap<String, AbortHandle>>,
}

fn cache_root(app: &AppHandle) -> Result<PathBuf> {
    Ok(app.path().app_cache_dir().context("Cache-Ordner")?.join("files"))
}

/// `<root>/<hash of server, path, size, mtime>/<the file's own name>` – the name keeps its extension, so the system
/// picks the right app and the webview the right type.
pub fn cache_file(root: &Path, server: &str, path: &str, size: u64, mtime: f64) -> PathBuf {
    let digest = Sha256::digest(format!("{server}\0{path}\0{size}\0{mtime}").as_bytes());
    let key: String = digest.iter().take(8).map(|b| format!("{b:02x}")).collect();
    root.join(key).join(file_name(path))
}

/// The last path part as a plain file name (no separators, no control characters, never empty or a dot name).
fn file_name(path: &str) -> String {
    let last = path.trim_end_matches(['/', '\\']).rsplit(['/', '\\']).next().unwrap_or("");
    let name: String = last.chars().filter(|c| !c.is_control() && *c != ':').collect();
    if name.is_empty() || name == "." || name == ".." { "file".into() } else { name }
}

fn part_file(file: &Path, id: &str) -> PathBuf {
    let mut name = file.as_os_str().to_owned();
    name.push(format!(".{id}.part"));
    name.into()
}

/// Drops cache folders not used for `KEEP`, except `keep` (the one being fetched).
fn prune(root: &Path, keep: &Path) {
    let Ok(dirs) = std::fs::read_dir(root) else { return };
    let now = SystemTime::now();
    for dir in dirs.flatten().map(|d| d.path()).filter(|d| d != keep) {
        let used = std::fs::read_dir(&dir)
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|f| f.metadata().ok()?.modified().ok())
            // a folder just made for another download is empty for a moment: its own time counts too
            .chain(std::fs::metadata(&dir).and_then(|m| m.modified()))
            .max();
        if used.is_none_or(|t| now.duration_since(t).is_ok_and(|age| age > KEEP)) {
            let _ = std::fs::remove_dir_all(&dir);
        }
    }
}

/// One piece from the server. An older server ignores `offset` and answers the preview (no `offset` in it):
/// `not_allowed`, the "update Hollr" refusal. `changed`: the file isn't the size / age the preview saw.
async fn piece(app: &AppHandle, server: &str, pane: &str, path: &str, offset: u64, length: u64, size: u64, mtime: f64) -> Result<Vec<u8>> {
    let stdin = json!({ "path": path, "offset": offset, "length": length }).to_string();
    let out = app.state::<Hollr>().gate_with(server, &format!("file {pane}"), Some(stdin), hollr::LONG_TIMEOUT).await?;
    let reply: Value = serde_json::from_str(out.trim().lines().next().unwrap_or("{}")).context("Antwort des Servers")?;
    if let Some(code) = reply.get("error").and_then(Value::as_str) {
        bail!("{code}");
    }
    if reply.get("offset").is_none() {
        bail!("not_allowed");
    }
    if reply.get("size").and_then(Value::as_u64) != Some(size) || reply.get("mtime").and_then(Value::as_f64).is_some_and(|m| m != mtime) {
        bail!("changed");
    }
    let data = STANDARD.decode(reply.get("data").and_then(Value::as_str).unwrap_or("")).context("Antwort des Servers")?;
    if data.is_empty() && length > 0 {
        bail!("changed");
    }
    Ok(data)
}

/// Downloads into `<file>.<id>.part` and renames it when complete (two downloads of one file never share a part).
#[allow(clippy::too_many_arguments)]
async fn download(app: &AppHandle, id: &str, server: &str, pane: &str, path: &str, size: u64, mtime: f64, file: &Path) -> Result<()> {
    let dir = file.parent().context("Cache-Ordner")?;
    std::fs::create_dir_all(dir).context("Cache-Ordner")?;
    let part = part_file(file, id);
    let run = async {
        let mut out = std::io::BufWriter::new(std::fs::File::create(&part).context("Cache-Datei")?);
        let mut done = 0u64;
        while done < size {
            let data = piece(app, server, pane, path, done, PIECE.min(size - done), size, mtime).await?;
            out.write_all(&data).context("Cache-Datei schreiben")?;
            done += data.len() as u64;
            let _ = app.emit("hollr-fetch", json!({ "id": id, "done": done.min(size), "size": size }));
        }
        out.flush().context("Cache-Datei schreiben")?;
        anyhow::Ok(())
    };
    let result = match run.await {
        Ok(()) => std::fs::rename(&part, file).context("Cache-Datei"),
        Err(e) => Err(e),
    };
    if result.is_err() {
        let _ = std::fs::remove_file(&part);
    }
    result
}

/// The server file `path` (FileInfo.path: absolute, as the preview resolved it) on this computer; returns the local
/// path. Progress as `hollr-fetch` events {id, done, size}; `file_fetch_cancel(id)` ends it with "cancelled".
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn file_fetch(app: AppHandle, fetches: tauri::State<'_, Fetches>, id: String, server: String, pane: String, path: String, size: u64, mtime: f64) -> Result<String, String> {
    // the id becomes part of a file name
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return Err("invalid id".into());
    }
    let root = cache_root(&app).map_err(|e| format!("{e:#}"))?;
    let file = cache_file(&root, &server, &path, size, mtime);
    let dir = file.parent().map(Path::to_path_buf).unwrap_or_default();
    {
        let root = root.clone();
        let dir = dir.clone();
        tokio::task::spawn_blocking(move || prune(&root, &dir));
    }
    if std::fs::metadata(&file).is_ok_and(|m| m.is_file() && m.len() == size) {
        // used again: the prune counts from now
        if let Ok(f) = std::fs::File::options().write(true).open(&file) {
            let _ = f.set_modified(SystemTime::now());
        }
        let _ = app.emit("hollr-fetch", json!({ "id": id, "done": size, "size": size }));
        return Ok(file.to_string_lossy().into_owned());
    }
    let task = {
        let (app, id, file) = (app.clone(), id.clone(), file.clone());
        tokio::spawn(async move { download(&app, &id, &server, &pane, &path, size, mtime, &file).await })
    };
    fetches.running.lock().unwrap().insert(id.clone(), task.abort_handle());
    let joined = task.await;
    fetches.running.lock().unwrap().remove(&id);
    match joined {
        Ok(Ok(())) => Ok(file.to_string_lossy().into_owned()),
        Ok(Err(e)) => Err(format!("{e:#}")),
        Err(_) => {
            // aborted mid-piece: the part stays behind otherwise
            let _ = std::fs::remove_file(part_file(&file, &id));
            Err("cancelled".into())
        }
    }
}

#[tauri::command]
pub fn file_fetch_cancel(fetches: tauri::State<'_, Fetches>, id: String) {
    if let Some(task) = fetches.running.lock().unwrap().remove(&id) {
        task.abort();
    }
}

/// Opens a fetched file with the system's default app – only files in the cache (`file_fetch`'s answers).
#[tauri::command]
pub fn open_local(app: AppHandle, path: String) -> Result<(), String> {
    let inside = (|| -> Result<bool> {
        let root = cache_root(&app)?.canonicalize()?;
        Ok(Path::new(&path).canonicalize()?.starts_with(root))
    })()
    .unwrap_or(false);
    if !inside {
        return Err("Nur heruntergeladene Dateien lassen sich so öffnen".into());
    }
    app.opener().open_path(path, None::<&str>).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cache_file_keeps_the_name_and_tells_versions_apart() {
        let root = Path::new("/c");
        let a = cache_file(root, "s1", "/home/u/clip.mp4", 10, 1.0);
        assert_eq!(a.file_name().unwrap(), "clip.mp4");
        assert_eq!(a, cache_file(root, "s1", "/home/u/clip.mp4", 10, 1.0));
        assert_ne!(a, cache_file(root, "s1", "/home/u/clip.mp4", 11, 1.0));
        assert_ne!(a, cache_file(root, "s1", "/home/u/clip.mp4", 10, 2.0));
        assert_ne!(a, cache_file(root, "s2", "/home/u/clip.mp4", 10, 1.0));
    }

    #[test]
    fn file_name_is_always_a_plain_name() {
        assert_eq!(file_name("/a/b/"), "b");
        assert_eq!(file_name("/"), "file");
        assert_eq!(file_name("/a/.."), "file");
        assert_eq!(file_name("/a/x\ny.txt"), "xy.txt");
    }
}
