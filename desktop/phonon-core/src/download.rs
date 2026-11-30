//! Models from Ollama's registry: one single-tensor safetensors blob per weight plus config, tokenizer
//! and licence files. The blobs are checked against their digests and merged into one
//! `model.safetensors`, so `ptts` loads the folder like a Hugging Face checkpoint.

use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::time::Duration;

use anyhow::{Context, Result, anyhow, bail};
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use crate::{CatalogVoice, LICENSE_FILE, MODEL_FILES, catalog_entries, catalog_file, model_dir, tag};

/// Where Ollama keeps the Phonon checkpoints; tag = the model id without `phonon-`.
const REGISTRY: &str = "https://registry.ollama.ai/v2/library/phonon";
/// Parallel blob downloads: a checkpoint is ~300 small files, each behind a redirect.
const DOWNLOAD_THREADS: usize = 6;
/// The tensors Ollama's checkpoints keep Gradium's voices in: `voices.<name>`.
const VOICE_PREFIX: &str = "voices.";

fn agent() -> ureq::Agent {
    ureq::Agent::config_builder().timeout_connect(Some(Duration::from_secs(20))).build().into()
}

fn http_error(e: ureq::Error) -> anyhow::Error {
    match e {
        ureq::Error::StatusCode(404) => anyhow!("Datei nicht gefunden (404)"),
        e => anyhow!("Download fehlgeschlagen: {e}"),
    }
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// One file into `dest` (via `<dest>.part`); `on_bytes` gets every piece's length. With `sha256` the
/// content must hash to it. Stops as soon as `cancel` is set.
fn fetch(agent: &ureq::Agent, url: &str, dest: &Path, sha256: Option<&str>, cancel: &AtomicBool, mut on_bytes: impl FnMut(u64)) -> Result<()> {
    let part = dest.with_extension("part");
    let mut run = || -> Result<()> {
        let resp = agent.get(url).call().map_err(http_error)?;
        let total = resp.body().content_length();
        let mut reader = resp.into_body().into_reader();
        let mut out = std::io::BufWriter::new(std::fs::File::create(&part).context("Datei anlegen")?);
        let mut hasher = Sha256::new();
        let mut buf = vec![0u8; 1 << 16];
        let mut done = 0u64;
        loop {
            if cancel.load(Ordering::Relaxed) {
                bail!("Abgebrochen");
            }
            let n = reader.read(&mut buf).map_err(|e| anyhow!("Download unterbrochen: {e}"))?;
            if n == 0 {
                break;
            }
            out.write_all(&buf[..n]).context("Datei schreiben")?;
            hasher.update(&buf[..n]);
            done += n as u64;
            on_bytes(n as u64);
        }
        out.flush()?;
        if let Some(total) = total
            && done != total
        {
            bail!("Download unvollständig ({done} von {total} Bytes)");
        }
        if let Some(want) = sha256
            && hex(&hasher.finalize()) != want
        {
            bail!("Download beschädigt (Prüfsumme stimmt nicht)");
        }
        Ok(())
    };
    if let Err(e) = run() {
        let _ = std::fs::remove_file(&part);
        return Err(e);
    }
    std::fs::rename(&part, dest).context("Datei ablegen")
}

#[derive(Deserialize, Debug)]
struct Manifest {
    layers: Vec<Layer>,
}

#[derive(Deserialize, Debug, Clone)]
struct Layer {
    #[serde(rename = "mediaType")]
    media_type: String,
    digest: String,
    size: u64,
    #[serde(default)]
    name: Option<String>,
}

impl Layer {
    /// The digest's hex part – also the blob's file name, so it must be exactly that.
    fn sha256(&self) -> Result<&str> {
        let hex = self.digest.strip_prefix("sha256:").unwrap_or_default();
        if hex.len() != 64 || !hex.chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase()) {
            bail!("Unerwarteter Eintrag im Modell-Manifest: {}", self.digest);
        }
        Ok(hex)
    }

    fn kind(&self) -> &str {
        self.media_type.strip_prefix("application/vnd.ollama.image.").unwrap_or(&self.media_type)
    }
}

fn manifest(agent: &ureq::Agent, tag: &str) -> Result<Manifest> {
    let resp = agent
        .get(format!("{REGISTRY}/manifests/{tag}"))
        .header("Accept", "application/vnd.docker.distribution.manifest.v2+json")
        .call()
        .map_err(http_error)
        .context("Modell-Manifest")?;
    let text = resp.into_body().read_to_string().context("Modell-Manifest")?;
    serde_json::from_str(&text).context("Modell-Manifest")
}

/// Merges single-tensor safetensors blobs (in order) into one safetensors file at `out`: one header
/// with the offsets moved along, then the blobs' data back to back, streamed from disk. Returns the
/// tensor names.
pub fn merge_safetensors(blobs: &[PathBuf], out: &Path) -> Result<Vec<String>> {
    let mut header = serde_json::Map::new();
    // (blob, where its data starts, how long it is)
    let mut parts = Vec::with_capacity(blobs.len());
    let mut offset = 0u64;
    for blob in blobs {
        let mut f = std::fs::File::open(blob).context("Modellteil")?;
        let mut len = [0u8; 8];
        f.read_exact(&mut len).context("Modellteil")?;
        let len = u64::from_le_bytes(len);
        if len > 1 << 20 {
            bail!("Modellteil ist keine safetensors-Datei");
        }
        let mut raw = vec![0u8; len as usize];
        f.read_exact(&mut raw).context("Modellteil")?;
        let tensors: serde_json::Map<String, Value> = serde_json::from_slice(&raw).context("Modellteil")?;
        let mut data = 0u64;
        for (name, info) in tensors {
            if name == "__metadata__" {
                continue;
            }
            let range = info["data_offsets"].as_array().and_then(|r| Some((r.first()?.as_u64()?, r.get(1)?.as_u64()?)));
            let Some((begin, end)) = range.filter(|(b, e)| b <= e) else { bail!("Modellteil {name}: ungültige Offsets") };
            if header.contains_key(&name) {
                bail!("Tensor {name} doppelt im Modell");
            }
            header.insert(name, json!({ "dtype": info["dtype"], "shape": info["shape"], "data_offsets": [offset + begin, offset + end] }));
            data = data.max(end);
        }
        if f.metadata()?.len() != 8 + len + data {
            bail!("Modellteil {} hat eine unerwartete Größe", blob.display());
        }
        parts.push((blob, 8 + len, data));
        offset += data;
    }
    let mut head = serde_json::to_vec(&header)?;
    // the format pads the header to 8 bytes, so the data starts aligned
    head.resize(head.len().div_ceil(8) * 8, b' ');
    let mut w = std::io::BufWriter::new(std::fs::File::create(out).context("model.safetensors")?);
    w.write_all(&(head.len() as u64).to_le_bytes())?;
    w.write_all(&head)?;
    for (blob, start, len) in parts {
        let mut f = std::fs::File::open(blob)?;
        f.seek(SeekFrom::Start(start))?;
        let copied = std::io::copy(&mut f.take(len), &mut w)?;
        if copied != len {
            bail!("Modellteil {} ist zu kurz", blob.display());
        }
    }
    w.flush().context("model.safetensors")?;
    Ok(header.into_iter().map(|(name, _)| name).collect())
}

/// Downloads the blobs of `layers` that `blobs` doesn't have yet (in parallel, each checked against its
/// digest); `progress` gets the bytes there so far, including blobs a previous try finished.
fn download_blobs(agent: &ureq::Agent, layers: &[Layer], blobs: &Path, cancel: &AtomicBool, mut progress: impl FnMut(u64)) -> Result<()> {
    let done = AtomicU64::new(0);
    let mut todo = Vec::new();
    for layer in layers {
        let hash = layer.sha256()?;
        let file = blobs.join(hash);
        // only a verified download gets its final name
        if file.metadata().is_ok_and(|m| m.len() == layer.size) {
            done.fetch_add(layer.size, Ordering::Relaxed);
        } else {
            todo.push((format!("{REGISTRY}/blobs/{}", layer.digest), hash, file));
        }
    }
    let next = AtomicUsize::new(0);
    // set by a cancel (copied over below) or the first failing blob: every worker stops
    let abort = AtomicBool::new(false);
    let error: Mutex<Option<anyhow::Error>> = Mutex::new(None);
    std::thread::scope(|s| {
        let workers: Vec<_> = (0..DOWNLOAD_THREADS.min(todo.len()))
            .map(|_| {
                s.spawn(|| {
                    while !abort.load(Ordering::Relaxed) {
                        let Some((url, hash, file)) = todo.get(next.fetch_add(1, Ordering::Relaxed)) else { break };
                        if let Err(e) = fetch(agent, url, file, Some(hash), &abort, |n| {
                            done.fetch_add(n, Ordering::Relaxed);
                        }) {
                            if !abort.swap(true, Ordering::Relaxed) {
                                *error.lock().unwrap() = Some(e);
                            }
                        }
                    }
                })
            })
            .collect();
        while !workers.iter().all(|w| w.is_finished()) {
            if cancel.load(Ordering::Relaxed) {
                abort.store(true, Ordering::Relaxed);
            }
            progress(done.load(Ordering::Relaxed));
            std::thread::sleep(Duration::from_millis(100));
        }
    });
    if cancel.load(Ordering::Relaxed) {
        bail!("Abgebrochen");
    }
    if let Some(e) = error.into_inner().unwrap() {
        return Err(e);
    }
    progress(done.load(Ordering::Relaxed));
    Ok(())
}

/// Downloads a Phonon checkpoint from Ollama's registry into `<dir>/models/<id>` (via `<id>.part`,
/// kept on failure so the next try only fetches what is missing), plus the default voice of each
/// language it speaks. `progress` gets 0 … 1.
pub fn download_model(dir: &Path, id: &str, cancel: &AtomicBool, mut progress: impl FnMut(f64)) -> Result<PathBuf> {
    let target = model_dir(dir, id)?;
    let part = target.with_extension("part");
    let blobs = part.join("blobs");
    std::fs::create_dir_all(&blobs).context("Modellordner")?;
    let agent = agent();
    let manifest = manifest(&agent, tag(id))?;
    let total: u64 = manifest.layers.iter().map(|l| l.size).sum::<u64>().max(1);
    // the merge and the voices are the last few percent
    download_blobs(&agent, &manifest.layers, &blobs, cancel, |done| progress(done as f64 / total as f64 * 0.97))?;

    let blob = |l: &Layer| l.sha256().map(|h| blobs.join(h));
    let tensors: Vec<PathBuf> = manifest.layers.iter().filter(|l| l.kind() == "tensor").map(blob).collect::<Result<_>>()?;
    if tensors.is_empty() {
        bail!("Das Modell im Registry hat keine Gewichte");
    }
    let names = merge_safetensors(&tensors, &part.join("model.safetensors"))?;
    let mut licenses = 0;
    for layer in &manifest.layers {
        let name = match (layer.kind(), layer.name.as_deref()) {
            ("json", Some(name)) if !name.is_empty() && name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.')) && !name.starts_with('.') => {
                name.to_string()
            }
            ("license", _) => {
                // the voice catalog's licence comes along too; the model's own is LICENSE.txt
                let text = std::fs::read_to_string(blob(layer)?).unwrap_or_default();
                if text.lines().next().is_some_and(|l| l.contains("phonon-voices")) {
                    "LICENSE-voices.txt".to_string()
                } else {
                    licenses += 1;
                    if licenses == 1 { LICENSE_FILE.to_string() } else { format!("LICENSE-{licenses}.txt") }
                }
            }
            _ => continue,
        };
        std::fs::copy(blob(layer)?, part.join(name)).context("Modelldatei")?;
    }
    if !MODEL_FILES.iter().all(|f| part.join(f).is_file()) {
        bail!("Das Modell im Registry ist unvollständig (config.json / tokenizer.json fehlen)");
    }
    bake_voices(&part.join("config.json"), &names)?;
    // voice names → language and gender for the settings; only nice to have
    if let Err(e) = catalog(dir) {
        eprintln!("speech: voice catalog: {e:#}");
    }
    std::fs::remove_dir_all(&blobs).context("Modellordner")?;
    let _ = std::fs::remove_dir_all(&target);
    std::fs::rename(&part, &target).context("Modellordner")?;
    progress(1.0);
    Ok(target)
}

/// Ollama's checkpoints carry Gradium's voices in the weights (`voices.<name>`, speaker latents) but
/// their config doesn't list them, and ptts refuses tensors it doesn't know: list them as baked-in voices.
fn bake_voices(config: &Path, tensors: &[String]) -> Result<()> {
    let voices: Vec<Value> = tensors
        .iter()
        .filter_map(|t| t.strip_prefix(VOICE_PREFIX).map(|name| json!({ "name": name, "prefix": t })))
        .collect();
    let mut cfg: Value = serde_json::from_str(&std::fs::read_to_string(config).context("config.json")?).context("config.json")?;
    if voices.is_empty() || cfg.get("voices").and_then(Value::as_array).is_some_and(|v| !v.is_empty()) {
        return Ok(());
    }
    cfg["voices"] = Value::Array(voices);
    std::fs::write(config, serde_json::to_vec_pretty(&cfg)?).context("config.json")
}

/// ptts' pinned default catalog (`hf://gradium/phonon-voices@<commit>`, public) as a download URL.
fn catalog_url() -> String {
    let source = ptts::voice_catalog::DEFAULT_VOICE_CATALOG.trim_start_matches("hf://");
    let (repo, revision) = source.split_once('@').unwrap_or((source, "main"));
    format!("https://huggingface.co/{repo}/resolve/{revision}/{}", ptts::voice_catalog::CATALOG_FILE)
}

/// Gradium's voice catalog (~35 KB, fetched once): which language, accent and gender each voice has.
pub fn catalog(dir: &Path) -> Result<Vec<CatalogVoice>> {
    let file = catalog_file(dir);
    if !file.is_file() {
        std::fs::create_dir_all(dir).context("Ordner für die Sprachausgabe")?;
        fetch(&agent(), &catalog_url(), &file, None, &AtomicBool::new(false), |_| {}).context("Stimmenkatalog")?;
    }
    Ok(catalog_entries(dir))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_is_pinned() {
        assert!(catalog_url().starts_with("https://huggingface.co/gradium/phonon-voices/resolve/"));
        assert!(catalog_url().ends_with("/voices.jsonl"));
    }

    /// One single-tensor safetensors file as Ollama's registry stores it.
    fn blob(name: &str, data: &[u8]) -> Vec<u8> {
        let head = json!({ name: { "dtype": "BF16", "shape": [data.len() / 2], "data_offsets": [0, data.len()] } }).to_string();
        let mut out = (head.len() as u64).to_le_bytes().to_vec();
        out.extend_from_slice(head.as_bytes());
        out.extend_from_slice(data);
        out
    }

    #[test]
    fn merges_tensor_blobs() {
        let dir = std::env::temp_dir().join(format!("phonon-merge-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let files: Vec<PathBuf> = [("b.weight", &[1u8, 2, 3, 4][..]), ("a.bias", &[5, 6][..])]
            .iter()
            .enumerate()
            .map(|(i, (name, data))| {
                let f = dir.join(format!("{i}"));
                std::fs::write(&f, blob(name, data)).unwrap();
                f
            })
            .collect();
        let out = dir.join("model.safetensors");
        merge_safetensors(&files, &out).unwrap();
        let bytes = std::fs::read(&out).unwrap();
        let len = u64::from_le_bytes(bytes[..8].try_into().unwrap()) as usize;
        assert_eq!(len % 8, 0, "header padded to 8 bytes");
        let header: Value = serde_json::from_slice(&bytes[8..8 + len]).unwrap();
        assert_eq!(header["b.weight"]["data_offsets"], json!([0, 4]));
        assert_eq!(header["a.bias"]["data_offsets"], json!([4, 6]));
        assert_eq!(header["a.bias"]["dtype"], "BF16");
        assert_eq!(&bytes[8 + len..], &[1, 2, 3, 4, 5, 6]);

        // a truncated blob and a duplicate name are refused
        std::fs::write(&files[1], &blob("a.bias", &[5, 6])[..20]).unwrap();
        assert!(merge_safetensors(&files, &out).is_err());
        std::fs::write(&files[1], blob("b.weight", &[5, 6])).unwrap();
        assert!(merge_safetensors(&files, &out).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn manifest_digests() {
        let layer = |digest: &str| Layer { media_type: "application/vnd.ollama.image.tensor".into(), digest: digest.into(), size: 1, name: None };
        let ok = format!("sha256:{}", "ab".repeat(32));
        assert_eq!(layer(&ok).sha256().unwrap(), "ab".repeat(32));
        assert_eq!(layer(&ok).kind(), "tensor");
        assert!(layer("sha256:../../etc").sha256().is_err());
        assert!(layer(&format!("sha256:{}", "AB".repeat(32))).sha256().is_err());
        assert!(layer(&format!("md5:{}", "ab".repeat(32))).sha256().is_err());
    }

    #[test]
    fn digests_compare_as_lowercase_hex() {
        // what Ollama's manifests name the blobs by
        assert_eq!(hex(&Sha256::digest(b"abc")), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    }

    #[test]
    fn bakes_voice_tensors_into_the_config() {
        let dir = std::env::temp_dir().join(format!("phonon-bake-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let cfg = dir.join("config.json");
        std::fs::write(&cfg, r#"{"languages": ["de"], "flow_lm": {"d_model": 512}}"#).unwrap();
        bake_voices(&cfg, &["flow_lm.bos_emb".into(), "voices.Nele".into(), "voices.default".into()]).unwrap();
        let v: Value = serde_json::from_str(&std::fs::read_to_string(&cfg).unwrap()).unwrap();
        assert_eq!(v["voices"], json!([{ "name": "Nele", "prefix": "voices.Nele" }, { "name": "default", "prefix": "voices.default" }]));
        assert_eq!(v["flow_lm"]["d_model"], 512, "the rest stays");
        // a config that lists its voices already stays as it is
        bake_voices(&cfg, &["voices.Other".into()]).unwrap();
        let again: Value = serde_json::from_str(&std::fs::read_to_string(&cfg).unwrap()).unwrap();
        assert_eq!(again["voices"], v["voices"]);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn resumes_with_the_blobs_already_there() {
        // a blob with its final name was verified when it got it: it counts as done and isn't fetched again
        let dir = std::env::temp_dir().join(format!("phonon-resume-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let hash = "cd".repeat(32);
        std::fs::write(dir.join(&hash), [0u8; 3]).unwrap();
        let layer = Layer { media_type: "application/vnd.ollama.image.tensor".into(), digest: format!("sha256:{hash}"), size: 3, name: None };
        let mut seen = 0;
        download_blobs(&agent(), &[layer], &dir, &AtomicBool::new(false), |done| seen = done).unwrap();
        assert_eq!(seen, 3);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
