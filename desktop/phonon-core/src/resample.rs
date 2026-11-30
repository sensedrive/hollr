/// Linear resampler (good enough for speech): Phonon's output to 24 kHz, to the speaker's rate when the
/// desktop reads aloud, and the /live audio (src-tauri/src/live.rs).
pub struct Resampler {
    ratio: f64,
    pos: f64,
    last: f32,
}

impl Resampler {
    pub fn new(from: f64, to: f64) -> Self {
        Self { ratio: from / to, pos: 0.0, last: 0.0 }
    }

    /// Interpolates over [last, input…] so chunk borders stay smooth.
    pub fn push(&mut self, input: &[f32], out: &mut Vec<f32>) {
        if input.is_empty() {
            return;
        }
        let n = input.len() as f64;
        while self.pos < n {
            let i = self.pos.floor() as usize;
            let frac = (self.pos - i as f64) as f32;
            let a = if i == 0 { self.last } else { input[i - 1] };
            let b = input[i];
            out.push(a + (b - a) * frac);
            self.pos += self.ratio;
        }
        self.pos -= n;
        self.last = input[input.len() - 1];
    }
}

/// A sample in −1 … 1 as s16 (clipped).
pub fn pcm16(sample: f32) -> i16 {
    (sample.clamp(-1.0, 1.0) * 32767.0) as i16
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resamples_in_chunks_like_in_one_go() {
        let input: Vec<f32> = (0..4800).map(|i| (i as f32 * 0.01).sin()).collect();
        let mut whole = Vec::new();
        Resampler::new(48_000.0, 24_000.0).push(&input, &mut whole);
        let mut chunked = Vec::new();
        let mut r = Resampler::new(48_000.0, 24_000.0);
        for chunk in input.chunks(333) {
            r.push(chunk, &mut chunked);
        }
        assert_eq!(whole.len(), 2400);
        assert_eq!(chunked, whole);
    }

    #[test]
    fn upsamples_between_the_samples() {
        let mut out = Vec::new();
        let mut r = Resampler::new(12_000.0, 24_000.0);
        r.push(&[0.5, 1.0], &mut out);
        // starts from the silence before the first chunk
        assert_eq!(out, [0.0, 0.25, 0.5, 0.75]);
        out.clear();
        r.push(&[0.0], &mut out);
        assert_eq!(out, [1.0, 0.5]);
    }

    #[test]
    fn converts_to_s16() {
        assert_eq!(pcm16(0.0), 0);
        assert_eq!(pcm16(1.0), 32767);
        assert_eq!(pcm16(-2.0), -32767);
        assert_eq!(pcm16(0.5), 16383);
    }
}
