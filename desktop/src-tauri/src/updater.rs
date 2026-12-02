//! In-app updates: the newest GitHub release carries a latest.json whose packages CI signed
//! (.github/workflows/desktop.yml, public key in tauri.conf.json).
//!
//! The schedule runs here, not in the webview: WebKit suspends the page of a hidden window, and its timers with
//! it. Shortly after start, then once an hour by the wall clock (time asleep counts), a newer version is looked
//! for; with automatic updates on (the webview sends the setting, `updater_set_auto`) it is downloaded and
//! installed right away and runs from the next start – the webview offers the restart. A failed check is retried
//! on the next tick. deb/rpm installs ask for the admin password (pkexec), so there they wait for a click.
//! The webview mirrors the state: `updater_status` once, then `updater` events.
//!
//! Beside it, on request only: the newest build of main (`dev` prerelease, .github/workflows/desktop-dev.yml),
//! versioned as the next patch's prerelease, so the following regular release supersedes it.

use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_updater::{Update, UpdaterExt};

const FIRST_CHECK: Duration = Duration::from_secs(15);
const TICK: Duration = Duration::from_secs(5 * 60);
const CHECK_EVERY_MS: u64 = 60 * 60 * 1000;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    /// idle · checking · available · downloading · ready (installed, runs after a restart)
    phase: &'static str,
    /// the newer version found
    version: String,
    /// download progress 0…1, none while the size is unknown
    progress: Option<f64>,
    /// the last check's or install's error, cleared by the next success
    error: String,
    /// when the last check got an answer (ms)
    checked_at: u64,
}

pub struct Updater {
    status: Mutex<Status>,
    /// the update found, until it is installed
    pending: tokio::sync::Mutex<Option<Update>>,
    /// the newest build of main, once Settings › Über looked for it (installed only on request)
    dev: tokio::sync::Mutex<Option<Update>>,
    auto: AtomicBool,
}

impl Default for Updater {
    fn default() -> Self {
        Self {
            status: Mutex::new(Status { phase: "idle", version: String::new(), progress: None, error: String::new(), checked_at: 0 }),
            pending: tokio::sync::Mutex::new(None),
            dev: tokio::sync::Mutex::new(None),
            auto: AtomicBool::new(true),
        }
    }
}

impl Updater {
    fn update(&self, app: &AppHandle, change: impl FnOnce(&mut Status)) {
        let status = {
            let mut s = self.status.lock().unwrap();
            change(&mut s);
            s.clone()
        };
        let _ = app.emit("updater", status);
    }

    /// Moves to `to` when the phase is one of `from`; false when something else is under way.
    fn begin(&self, app: &AppHandle, from: &[&str], to: &'static str) -> bool {
        let status = {
            let mut s = self.status.lock().unwrap();
            if !from.contains(&s.phase) {
                return false;
            }
            s.phase = to;
            s.clone()
        };
        let _ = app.emit("updater", status);
        true
    }
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}

/// Once at startup (not in `tauri dev`: installing would replace the dev build).
pub fn setup(app: &AppHandle) {
    if tauri::is_dev() {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(FIRST_CHECK).await;
        loop {
            let last = app.state::<Updater>().status.lock().unwrap().checked_at;
            if now_ms().saturating_sub(last) >= CHECK_EVERY_MS {
                check(&app).await;
            }
            tokio::time::sleep(TICK).await;
        }
    });
}

async fn check(app: &AppHandle) {
    let u = app.state::<Updater>();
    // once installed, every check would find the same version again (the running one is still the old)
    if !u.begin(app, &["idle", "available"], "checking") {
        return;
    }
    let found = match app.updater() {
        Ok(updater) => updater.check().await,
        Err(e) => Err(e),
    };
    let mut pending = u.pending.lock().await;
    match found {
        Err(e) => {
            let back = if pending.is_some() { "available" } else { "idle" };
            u.update(app, |s| {
                s.phase = back;
                s.error = e.to_string();
            });
        }
        Ok(found) => {
            let version = found.as_ref().map(|f| f.version.clone());
            *pending = found;
            u.update(app, |s| {
                s.checked_at = now_ms();
                s.error.clear();
                s.phase = if version.is_some() { "available" } else { "idle" };
                s.version = version.unwrap_or_default();
            });
            drop(pending);
            if u.status.lock().unwrap().phase == "available" && u.auto.load(Ordering::Relaxed) && !asks_password() {
                install(app).await;
            }
        }
    }
}

async fn install(app: &AppHandle) {
    let u = app.state::<Updater>();
    if !u.begin(app, &["available"], "downloading") {
        return;
    }
    let mut pending = u.pending.lock().await;
    let Some(update) = pending.as_ref() else {
        u.update(app, |s| s.phase = "idle");
        return;
    };
    match download_and_install(app, update).await {
        Ok(()) => {
            *pending = None;
            u.update(app, |s| s.phase = "ready");
        }
        Err(e) => u.update(app, |s| {
            s.phase = "available";
            s.error = e;
        }),
    }
}

/// Downloads, checks the signature and installs `update`, reporting whole-percent progress; runs after a restart.
async fn download_and_install(app: &AppHandle, update: &Update) -> Result<(), String> {
    let u = app.state::<Updater>();
    u.update(app, |s| {
        s.progress = None;
        s.error.clear();
    });
    let mut got = 0u64;
    let mut shown = None;
    update
        .download_and_install(
            |chunk, total| {
                got += chunk as u64;
                // whole percents: one event per percent, not per chunk
                if let Some(total) = total.filter(|t| *t > 0) {
                    let pct = (got * 100 / total).min(100);
                    if shown != Some(pct) {
                        shown = Some(pct);
                        u.update(app, |s| s.progress = Some(pct as f64 / 100.0));
                    }
                }
            },
            || u.update(app, |s| s.progress = Some(1.0)),
        )
        .await
        .map_err(|e| e.to_string())
}

/// CI's build of the newest main (.github/workflows/desktop-dev.yml): its own prerelease, never `latest`.
const DEV_ENDPOINT: &str = "https://github.com/sensedrive/hollr/releases/download/dev/latest.json";

#[derive(Clone, Serialize)]
pub struct DevBuild {
    version: String,
    /// the commit it was built from
    notes: Option<String>,
}

/// Settings › Über „Entwicklerversion suchen“: the newest build of main, when it is newer than this app.
#[tauri::command]
pub async fn updater_dev_check(app: AppHandle) -> Result<Option<DevBuild>, String> {
    if tauri::is_dev() {
        return Err("Nur in der installierten App.".into());
    }
    let url = tauri::Url::parse(DEV_ENDPOINT).map_err(|e| e.to_string())?;
    let found = app
        .updater_builder()
        .endpoints(vec![url])
        .and_then(|b| b.build())
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?;
    let build = found.as_ref().map(|f| DevBuild { version: f.version.clone(), notes: f.body.clone() });
    *app.state::<Updater>().dev.lock().await = found;
    Ok(build)
}

/// Installs the build `updater_dev_check` found – only ever on the user's click; runs after a restart.
#[tauri::command]
pub async fn updater_dev_install(app: AppHandle) -> Result<(), String> {
    let u = app.state::<Updater>();
    let dev = u.dev.lock().await;
    let Some(update) = dev.as_ref() else {
        return Err("Erst nach der Entwicklerversion suchen.".into());
    };
    // the regular check must not install over it meanwhile
    let back = u.status.lock().unwrap().phase;
    if !u.begin(&app, &["idle", "available"], "downloading") {
        return Err("Gerade läuft schon ein Update.".into());
    }
    let version = update.version.clone();
    match download_and_install(&app, update).await {
        Ok(()) => {
            u.update(&app, |s| {
                s.phase = "ready";
                s.version = version;
            });
            Ok(())
        }
        Err(e) => {
            u.update(&app, |s| {
                s.phase = back;
                s.error = e.clone();
            });
            Err(e)
        }
    }
}

/// deb/rpm: installing runs `pkexec dpkg -i` / `rpm -U` – a password prompt out of nowhere, so only on a click.
fn asks_password() -> bool {
    use tauri::utils::config::BundleType;
    matches!(tauri::utils::platform::bundle_type(), Some(BundleType::Deb | BundleType::Rpm))
}

#[tauri::command]
pub fn updater_status(state: tauri::State<'_, Updater>) -> Status {
    state.status.lock().unwrap().clone()
}

/// Settings › Über "Jetzt suchen" (installs too when automatic updates are on).
#[tauri::command]
pub async fn updater_check(app: AppHandle) {
    if !tauri::is_dev() {
        check(&app).await;
    }
}

#[tauri::command]
pub async fn updater_install(app: AppHandle) {
    install(&app).await;
}

/// The webview's setting "Updates automatisch installieren", sent at start and on every change.
#[tauri::command]
pub fn updater_set_auto(state: tauri::State<'_, Updater>, on: bool) {
    state.auto.store(on, Ordering::Relaxed);
}
