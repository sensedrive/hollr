//! The C API for the iOS app (include/phonon_core.h, SPEC §10.3). A handle is one model folder
//! `<speech>/models/<id>` in the same layout as the desktop's, so the voice catalog is `<speech>/voices.jsonl`.

use std::ffi::{CStr, CString, c_char, c_int, c_void};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicI32, Ordering};

use anyhow::{Context, Result, anyhow};

use crate::{CatalogVoice, Loaded, catalog_entries, default_voice, synthesize};

struct Handle {
    model: PathBuf,
    /// the speech folder (catalog)
    dir: PathBuf,
    catalog: Vec<CatalogVoice>,
    /// the voices baked into the model
    voices: Vec<String>,
    /// reloaded when a request asks for another speaking rate
    loaded: Loaded,
}

pub type PhononChunkCb = Option<unsafe extern "C" fn(ctx: *mut c_void, pcm: *const i16, samples: usize)>;

fn set_error(err: *mut *mut c_char, e: anyhow::Error) {
    if err.is_null() {
        return;
    }
    let text = CString::new(format!("{e:#}").replace('\0', " ")).unwrap_or_default();
    // SAFETY: the caller passes a writable `char **` (or NULL, checked above)
    unsafe { *err = text.into_raw() };
}

/// SAFETY: `s` is NULL or a NUL-terminated string that outlives the call.
unsafe fn c_str<'a>(s: *const c_char) -> Result<Option<&'a str>> {
    if s.is_null() {
        return Ok(None);
    }
    unsafe { CStr::from_ptr(s) }.to_str().map(Some).context("Text ist kein UTF-8")
}

/// Loads the model in `model_dir` at normal speed. NULL on failure (`*err` says why).
///
/// # Safety
/// `model_dir` is a NUL-terminated path; `err` is NULL or writable.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn phonon_load(model_dir: *const c_char, err: *mut *mut c_char) -> *mut c_void {
    let run = || -> Result<Handle> {
        let model = PathBuf::from(unsafe { c_str(model_dir) }?.context("Kein Modellordner")?);
        let dir = model.parent().and_then(Path::parent).context("Modellordner liegt nicht in <speech>/models")?.to_path_buf();
        let loaded = Loaded::default();
        let voices = loaded.get(&model, 1.0)?.voices();
        Ok(Handle { catalog: catalog_entries(&dir), voices, model, dir, loaded })
    };
    match run() {
        Ok(handle) => Box::into_raw(Box::new(handle)).cast(),
        Err(e) => {
            set_error(err, e);
            std::ptr::null_mut()
        }
    }
}

/// Speaks `text` in `voice` (NULL = the model's default) at `speed` (1 = normal) and hands the audio
/// to `cb` as 24 kHz mono s16 while it is generated, on the calling thread. The language the text is
/// normalized as is the catalog's language of the voice. `*stop` ≠ 0 (set atomically from any thread, e.g. with
/// `phonon_stop_set`) ends it with the next chunk. Returns 0 when done, 1 when stopped, -1 on failure (`*err` says why).
///
/// # Safety
/// `h` comes from `phonon_load`; `text` and `voice` are NUL-terminated (voice may be NULL); `stop` is NULL or an
/// aligned int that stays valid during the call and is written only atomically; `err` is NULL or writable.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn phonon_synth(
    h: *mut c_void,
    text: *const c_char,
    voice: *const c_char,
    speed: f32,
    ctx: *mut c_void,
    cb: PhononChunkCb,
    stop: *mut c_int,
    err: *mut *mut c_char,
) -> c_int {
    // SAFETY: the caller keeps `stop` valid and writes it only atomically (phonon_stop_set)
    let stopped = || !stop.is_null() && unsafe { AtomicI32::from_ptr(stop) }.load(Ordering::Acquire) != 0;
    let run = || -> Result<bool> {
        let handle = unsafe { h.cast::<Handle>().as_ref() }.context("Kein Phonon-Modell geladen")?;
        let cb = cb.ok_or_else(|| anyhow!("Kein Ziel für die Audiodaten"))?;
        let text = unsafe { c_str(text) }?.unwrap_or_default();
        let voice = unsafe { c_str(voice) }?;
        let lang = voice.and_then(|v| handle.catalog.iter().find(|c| c.name == v)).and_then(|c| c.language.as_deref()).unwrap_or("");
        let speed = if speed.is_finite() { speed.clamp(0.5, 2.0) } else { 1.0 };
        let synth = handle.loaded.get(&handle.model, speed)?;
        let spoken = synthesize(&synth, &handle.dir, text, lang, voice, stopped, |pcm| unsafe { cb(ctx, pcm.as_ptr(), pcm.len()) })?;
        Ok(spoken.complete)
    };
    match run() {
        Ok(true) => 0,
        Ok(false) => 1,
        Err(e) => {
            set_error(err, e);
            -1
        }
    }
}

/// The voice `lang` ("de", "en" …) reads with: the catalog's first voice of that language the model
/// has. NULL = none (the model's default voice speaks). Free it with `phonon_string_free`.
///
/// # Safety
/// `h` comes from `phonon_load`; `lang` is NUL-terminated.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn phonon_default_voice(h: *mut c_void, lang: *const c_char) -> *mut c_char {
    let Some(handle) = (unsafe { h.cast::<Handle>().as_ref() }) else { return std::ptr::null_mut() };
    let Ok(Some(lang)) = (unsafe { c_str(lang) }) else { return std::ptr::null_mut() };
    default_voice(&handle.catalog, &handle.voices, lang)
        .and_then(|v| CString::new(v.name.as_str()).ok())
        .map_or(std::ptr::null_mut(), CString::into_raw)
}

/// # Safety
/// `h` comes from `phonon_load` (or is NULL) and is not used afterwards.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn phonon_free(h: *mut c_void) {
    if !h.is_null() {
        drop(unsafe { Box::from_raw(h.cast::<Handle>()) });
    }
}

/// # Safety
/// `s` comes from this library (an error or a voice name) or is NULL.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn phonon_string_free(s: *mut c_char) {
    if !s.is_null() {
        drop(unsafe { CString::from_raw(s) });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    unsafe extern "C" fn count(ctx: *mut c_void, _pcm: *const i16, samples: usize) {
        unsafe { *ctx.cast::<usize>() += samples };
    }

    #[test]
    fn speaks_through_the_c_api() {
        let Some(home) = std::env::var_os("HOME") else { return };
        let model = Path::new(&home).join("Library/Application Support/app.hollr.desktop/speech/models/phonon-40m-multilingual");
        if !model.join("model.safetensors").is_file() {
            eprintln!("no phonon-40m-multilingual in the desktop app's data – skipped");
            return;
        }
        unsafe {
            let path = CString::new(model.to_str().unwrap()).unwrap();
            let mut err = std::ptr::null_mut();
            let h = phonon_load(path.as_ptr(), &mut err);
            assert!(!h.is_null() && err.is_null());
            let lang = CString::new("de").unwrap();
            let voice = phonon_default_voice(h, lang.as_ptr());
            assert!(!voice.is_null(), "the catalog names a German voice");
            let text = CString::new("Hallo.").unwrap();
            let mut samples = 0usize;
            let mut stop: c_int = 0;
            let done = phonon_synth(h, text.as_ptr(), voice, 1.0, (&raw mut samples).cast(), Some(count), &raw mut stop, &mut err);
            assert_eq!(done, 0);
            assert!(samples > crate::OUTPUT_RATE as usize / 4, "{samples} samples");

            // stopped before it starts: nothing comes
            let mut stop: c_int = 1;
            samples = 0;
            assert_eq!(phonon_synth(h, text.as_ptr(), voice, 1.0, (&raw mut samples).cast(), Some(count), &raw mut stop, &mut err), 1);
            assert_eq!(samples, 0);

            assert_eq!(phonon_synth(h, text.as_ptr(), voice, 1.0, std::ptr::null_mut(), None, &raw mut stop, &mut err), -1);
            assert!(!err.is_null());
            phonon_string_free(err);
            phonon_string_free(voice);
            phonon_free(h);
        }
    }
}
