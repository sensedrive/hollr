// Phonon (Gradium's on-device TTS) for the iOS app: the C API of the Rust crate desktop/phonon-core
// (feature `ffi`, docs/live-local/SPEC.md §10.3). Built into PhononCore.xcframework by
// ios/scripts/build-phonon.sh. Strings are UTF-8; strings this library returns are freed with
// phonon_string_free.
#ifndef PHONON_CORE_H
#define PHONON_CORE_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/// Audio while it is generated: `samples` values of 24 kHz mono s16, valid during the call.
typedef void (*phonon_chunk_cb)(void *ctx, const int16_t *pcm, size_t samples);

/// Loads the model in `model_dir` (`<speech>/models/<id>`; the voice catalog is `<speech>/voices.jsonl`).
/// NULL on failure, `*err` says why.
void *phonon_load(const char *model_dir, char **err);

/// Speaks `text` in `voice` (NULL = the model's default; the text is normalized for the voice's language)
/// at `speed` (1 = normal), calling `cb` on this thread. `*stop` ≠ 0 ends it with the next chunk; set it from any
/// thread with phonon_stop_set (an atomic store – the synthesis reads it atomically). 0 = done, 1 = stopped,
/// -1 = failed (`*err` says why).
int phonon_synth(void *h, const char *text, const char *voice, float speed, void *ctx, phonon_chunk_cb cb,
                 int *stop, char **err);

/// Stops a running phonon_synth: an atomic store of 1 into its `stop`.
static inline void phonon_stop_set(int *stop) { __atomic_store_n(stop, 1, __ATOMIC_RELEASE); }

/// The voice `lang` ("de", "en") reads with by default; NULL = the model's default voice.
char *phonon_default_voice(void *h, const char *lang);

void phonon_free(void *h);
void phonon_string_free(char *s);

#ifdef __cplusplus
}
#endif

#endif
