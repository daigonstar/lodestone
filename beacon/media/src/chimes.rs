//! Call join/leave chimes: built-in synthesised sound packs plus user-supplied custom WAV clips.
//! All audio is mono 16-bit signed PCM at 48 kHz so it feeds straight into GStreamer and WAV previews.

use std::f64::consts::TAU;

pub const RATE: usize = 48_000;
/// Maximum length of a custom join/leave clip (3 seconds at 48 kHz).
pub const MAX_CUSTOM_SAMPLES: usize = RATE * 3;
/// Maximum accepted size of an uploaded WAV file.
pub const MAX_WAV_BYTES: usize = 512 * 1024;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
#[repr(u8)]
pub enum SoundPack {
    #[default]
    Warm = 0,
    Arcade = 1,
    Bubble = 2,
    Sonar = 3,
    SciFi = 4,
    Classic = 5,
    Custom = 6,
    Off = 7,
}

impl SoundPack {
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "warm" => Some(Self::Warm),
            "arcade" => Some(Self::Arcade),
            "bubble" => Some(Self::Bubble),
            "sonar" => Some(Self::Sonar),
            "scifi" => Some(Self::SciFi),
            "classic" => Some(Self::Classic),
            "custom" => Some(Self::Custom),
            "off" => Some(Self::Off),
            _ => None,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Warm => "warm",
            Self::Arcade => "arcade",
            Self::Bubble => "bubble",
            Self::Sonar => "sonar",
            Self::SciFi => "scifi",
            Self::Classic => "classic",
            Self::Custom => "custom",
            Self::Off => "off",
        }
    }

    pub fn from_u8(v: u8) -> Self {
        match v {
            1 => Self::Arcade,
            2 => Self::Bubble,
            3 => Self::Sonar,
            4 => Self::SciFi,
            5 => Self::Classic,
            6 => Self::Custom,
            7 => Self::Off,
            _ => Self::Warm,
        }
    }
}

/// Synthesise (or return custom) 48 kHz mono S16LE PCM samples for a join or leave cue.
pub fn render_pcm(pack: SoundPack, joined: bool, custom: Option<&[i16]>) -> Vec<i16> {
    match pack {
        SoundPack::Off => Vec::new(),
        SoundPack::Custom => match custom {
            Some(samples) if !samples.is_empty() => samples.to_vec(),
            _ => render_warm(joined),
        },
        SoundPack::Warm => render_warm(joined),
        SoundPack::Arcade => render_arcade(joined),
        SoundPack::Bubble => render_bubble(joined),
        SoundPack::Sonar => render_sonar(joined),
        SoundPack::SciFi => render_scifi(joined),
        SoundPack::Classic => render_classic(joined),
    }
}

/// Wrap 48 kHz mono 16-bit PCM samples in a standard RIFF/WAVE container.
pub fn to_wav(samples: &[i16]) -> Vec<u8> {
    let data_bytes = (samples.len() * 2) as u32;
    let mut out = Vec::with_capacity(44 + data_bytes as usize);
    out.extend_from_slice(b"RIFF");
    out.extend_from_slice(&(36u32.saturating_add(data_bytes)).to_le_bytes());
    out.extend_from_slice(b"WAVE");
    out.extend_from_slice(b"fmt ");
    out.extend_from_slice(&16u32.to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes()); // PCM
    out.extend_from_slice(&1u16.to_le_bytes()); // mono
    out.extend_from_slice(&(RATE as u32).to_le_bytes());
    out.extend_from_slice(&((RATE * 2) as u32).to_le_bytes()); // byte rate
    out.extend_from_slice(&2u16.to_le_bytes()); // block align
    out.extend_from_slice(&16u16.to_le_bytes()); // bits per sample
    out.extend_from_slice(b"data");
    out.extend_from_slice(&data_bytes.to_le_bytes());
    for s in samples {
        out.extend_from_slice(&s.to_le_bytes());
    }
    out
}

/// Parse a 16-bit PCM WAV file into mono 48 kHz samples, capped to `MAX_CUSTOM_SAMPLES`
/// with soft edges and peak limiting so custom clips never click or deafen people in calls.
pub fn decode_wav(bytes: &[u8]) -> Result<Vec<i16>, String> {
    if bytes.len() > MAX_WAV_BYTES {
        return Err("Sound file is too large (keep it under 512 KiB)".into());
    }
    if bytes.len() < 44 || &bytes[0..4] != b"RIFF" || &bytes[8..12] != b"WAVE" {
        return Err("That doesn't look like a WAV audio file".into());
    }
    let mut pos = 12usize;
    let mut fmt: Option<(u16, u16, u32, u16)> = None;
    let mut pcm_data: Option<&[u8]> = None;
    while pos + 8 <= bytes.len() {
        let id = &bytes[pos..pos + 4];
        let size = u32::from_le_bytes(bytes[pos + 4..pos + 8].try_into().unwrap()) as usize;
        let start = pos + 8;
        let end = start.checked_add(size).ok_or("WAV file is truncated")?;
        if end > bytes.len() {
            return Err("WAV file is truncated".into());
        }
        if id == b"fmt " && size >= 16 {
            let audio_fmt = u16::from_le_bytes(bytes[start..start + 2].try_into().unwrap());
            let channels = u16::from_le_bytes(bytes[start + 2..start + 4].try_into().unwrap());
            let sample_rate = u32::from_le_bytes(bytes[start + 4..start + 8].try_into().unwrap());
            let bits = u16::from_le_bytes(bytes[start + 14..start + 16].try_into().unwrap());
            fmt = Some((audio_fmt, channels, sample_rate, bits));
        } else if id == b"data" {
            pcm_data = Some(&bytes[start..end]);
        }
        // Chunks are word-aligned (padded to an even byte boundary).
        pos = end + (size & 1);
    }

    let (audio_fmt, channels, sample_rate, bits) = fmt.ok_or("WAV file is missing its format header")?;
    let data = pcm_data.ok_or("WAV file has no audio data")?;
    if audio_fmt != 1 {
        return Err("Only uncompressed PCM WAV files are supported".into());
    }
    if channels != 1 && channels != 2 {
        return Err("Only mono or stereo WAV files are supported".into());
    }
    if bits != 16 {
        return Err("Only 16-bit WAV files are supported".into());
    }
    if !(8_000..=192_000).contains(&sample_rate) {
        return Err("Unsupported WAV sample rate".into());
    }

    let frame_bytes = (channels as usize) * 2;
    let frame_count = data.len() / frame_bytes;
    if frame_count == 0 {
        return Err("Sound file is empty".into());
    }

    let mut mono = Vec::with_capacity(frame_count);
    for frame in data.chunks_exact(frame_bytes) {
        let s = if channels == 1 {
            i16::from_le_bytes([frame[0], frame[1]]) as f64 / 32768.0
        } else {
            let l = i16::from_le_bytes([frame[0], frame[1]]) as f64;
            let r = i16::from_le_bytes([frame[2], frame[3]]) as f64;
            (l + r) * 0.5 / 32768.0
        };
        mono.push(s);
    }

    // Resample to 48 kHz if needed (linear interpolation is plenty for short UI cues).
    let mut out = if sample_rate as usize == RATE {
        mono
    } else {
        let target_len = ((mono.len() as u64 * RATE as u64) / sample_rate as u64).max(1) as usize;
        let capped_len = target_len.min(MAX_CUSTOM_SAMPLES);
        let step = sample_rate as f64 / RATE as f64;
        let mut resampled = Vec::with_capacity(capped_len);
        for i in 0..capped_len {
            let src = i as f64 * step;
            let idx = (src as usize).min(mono.len() - 1);
            let next = (idx + 1).min(mono.len() - 1);
            let frac = src - idx as f64;
            resampled.push(mono[idx] * (1.0 - frac) + mono[next] * frac);
        }
        resampled
    };

    let trimmed = out.len() > MAX_CUSTOM_SAMPLES;
    if trimmed {
        out.truncate(MAX_CUSTOM_SAMPLES);
    }

    // Gentle peak cap so loud custom clips match the level of built-in chimes.
    let peak = out.iter().map(|s| s.abs()).fold(0.0f64, f64::max);
    let gain = if peak > 0.55 { 0.55 / peak } else { 1.0 };
    if gain < 1.0 {
        for s in &mut out {
            *s *= gain;
        }
    }

    // Soft edges: 3 ms fade-in, and 20 ms fade-out if trimmed (3 ms otherwise) to avoid clicks.
    let fade_in = (RATE * 3 / 1000).min(out.len());
    for (i, s) in out.iter_mut().take(fade_in).enumerate() {
        *s *= i as f64 / fade_in.max(1) as f64;
    }
    let fade_out_ms = if trimmed { 20 } else { 3 };
    let fade_out = (RATE * fade_out_ms / 1000).min(out.len());
    let len = out.len();
    for i in 0..fade_out {
        let scale = (fade_out - 1 - i) as f64 / fade_out.max(1) as f64;
        out[len - fade_out + i] *= scale;
    }

    Ok(float_to_i16(&out))
}

fn float_to_i16(buf: &[f64]) -> Vec<i16> {
    buf.iter()
        .map(|s| (s.clamp(-0.98, 0.98) * 32767.0) as i16)
        .collect()
}

fn mix_note(buf: &mut [f64], start_ms: usize, dur_ms: usize, mut sample_fn: impl FnMut(f64, f64) -> f64) {
    let start = start_ms * RATE / 1000;
    let len = dur_ms * RATE / 1000;
    for i in 0..len {
        let idx = start + i;
        if idx >= buf.len() {
            break;
        }
        let t = i as f64 / RATE as f64;
        let dur = len as f64 / RATE as f64;
        buf[idx] += sample_fn(t, dur);
    }
}

/// Warm marimba/kalimba chord: overlapping plucked notes with smooth exponential decay.
fn render_warm(joined: bool) -> Vec<i16> {
    let total_ms = if joined { 380 } else { 340 };
    let mut buf = vec![0.0f64; total_ms * RATE / 1000];
    let notes: &[(f64, usize, usize, f64)] = if joined {
        // C5 -> E5 -> G5 (warm major triad)
        &[(523.25, 0, 220, 0.22), (659.25, 65, 230, 0.21), (783.99, 130, 240, 0.20)]
    } else {
        // G5 -> D5 (gentle settled fifth)
        &[(783.99, 0, 200, 0.21), (587.33, 85, 240, 0.20)]
    };
    for &(freq, start_ms, dur_ms, amp) in notes {
        mix_note(&mut buf, start_ms, dur_ms, |t, dur| {
            let attack = (t / 0.005).min(1.0);
            let tail = ((dur - t) / 0.015).clamp(0.0, 1.0);
            let env = attack * tail * (-t * 11.5).exp();
            let h2_env = (-t * 22.0).exp();
            let h3_env = (-t * 32.0).exp();
            let wave = (TAU * freq * t).sin()
                + 0.22 * h2_env * (TAU * freq * 2.0 * t).sin()
                + 0.06 * h3_env * (TAU * freq * 3.0 * t).sin();
            wave * amp * env
        });
    }
    float_to_i16(&buf)
}

/// Retro 8-bit chiptune: softened triangle + odd harmonics for a punchy, playful arcade cue.
fn render_arcade(joined: bool) -> Vec<i16> {
    let total_ms = if joined { 340 } else { 310 };
    let mut buf = vec![0.0f64; total_ms * RATE / 1000];
    if joined {
        // C5 -> E5 -> G5 -> C6 coin/power-up arpeggio
        let notes = [(523.25, 0, 75, 0.16), (659.25, 55, 75, 0.16), (783.99, 110, 80, 0.17), (1046.5, 165, 160, 0.18)];
        for (freq, start_ms, dur_ms, amp) in notes {
            mix_note(&mut buf, start_ms, dur_ms, |t, dur| {
                let attack = (t / 0.003).min(1.0);
                let tail = ((dur - t) / 0.012).clamp(0.0, 1.0);
                let env = attack * tail * (-t * 9.0).exp();
                let wave = (TAU * freq * t).sin()
                    + 0.25 * (TAU * freq * 3.0 * t).sin()
                    + 0.10 * (TAU * freq * 5.0 * t).sin();
                wave * amp * env
            });
        }
    } else {
        // E5 -> C5 -> G4 descending warp
        let notes = [(659.25, 0, 85, 0.16), (523.25, 75, 85, 0.16), (392.0, 150, 145, 0.17)];
        for (freq, start_ms, dur_ms, amp) in notes {
            let mut phase = 0.0f64;
            mix_note(&mut buf, start_ms, dur_ms, |t, dur| {
                let f = freq * (1.0 - 0.08 * (t / dur));
                phase += TAU * f / RATE as f64;
                let attack = (t / 0.003).min(1.0);
                let tail = ((dur - t) / 0.014).clamp(0.0, 1.0);
                let env = attack * tail * (-t * 8.5).exp();
                let wave = phase.sin() + 0.22 * (phase * 3.0).sin() + 0.08 * (phase * 5.0).sin();
                wave * amp * env
            });
        }
    }
    float_to_i16(&buf)
}

/// Playful water-droplet pop/bubble pitch bends.
fn render_bubble(joined: bool) -> Vec<i16> {
    let total_ms = 250;
    let mut buf = vec![0.0f64; total_ms * RATE / 1000];
    let pops: &[(f64, f64, usize, usize, f64)] = if joined {
        &[(320.0, 780.0, 0, 90, 0.24), (480.0, 1140.0, 75, 115, 0.22)]
    } else {
        &[(680.0, 280.0, 0, 130, 0.24), (420.0, 210.0, 95, 110, 0.14)]
    };
    for &(f0, f1, start_ms, dur_ms, amp) in pops {
        let mut phase = 0.0f64;
        mix_note(&mut buf, start_ms, dur_ms, |t, dur| {
            let p = (t / dur).clamp(0.0, 1.0);
            let f = f0 * (f1 / f0).powf(p);
            phase += TAU * f / RATE as f64;
            let attack = (t / 0.006).min(1.0);
            let decay = ((1.0 - p) * 1.4).min(1.0) * (-t * 14.0).exp();
            phase.sin() * amp * attack * decay
        });
    }
    float_to_i16(&buf)
}

/// Nautical/Beacon resonant sonar ping with a soft echo tail.
fn render_sonar(joined: bool) -> Vec<i16> {
    let total_ms = if joined { 420 } else { 380 };
    let mut buf = vec![0.0f64; total_ms * RATE / 1000];
    let pings: &[(f64, usize, usize, f64)] = if joined {
        &[(1046.5, 0, 260, 0.21), (1046.5, 155, 250, 0.08)]
    } else {
        &[(698.46, 0, 220, 0.20), (523.25, 135, 230, 0.09)]
    };
    for &(freq, start_ms, dur_ms, amp) in pings {
        mix_note(&mut buf, start_ms, dur_ms, |t, dur| {
            let attack = (t / 0.004).min(1.0);
            let tail = ((dur - t) / 0.020).clamp(0.0, 1.0);
            let env = attack * tail * (-t * 10.0).exp();
            let bell = 0.08 * (-t * 36.0).exp() * (TAU * freq * 2.76 * t).sin();
            ((TAU * freq * t).sin() + bell) * amp * env
        });
    }
    float_to_i16(&buf)
}

/// Sci-fi bridge communicator chirp with light FM shimmer.
fn render_scifi(joined: bool) -> Vec<i16> {
    let total_ms = 270;
    let mut buf = vec![0.0f64; total_ms * RATE / 1000];
    let segs: &[(f64, f64, usize, usize, f64)] = if joined {
        &[(660.0, 990.0, 0, 75, 0.20), (1320.0, 1320.0, 75, 150, 0.19)]
    } else {
        &[(1174.66, 783.99, 0, 95, 0.19), (587.33, 587.33, 95, 140, 0.18)]
    };
    for &(f0, f1, start_ms, dur_ms, amp) in segs {
        let mut phase = 0.0f64;
        mix_note(&mut buf, start_ms, dur_ms, |t, dur| {
            let p = (t / dur).clamp(0.0, 1.0);
            let f = f0 + (f1 - f0) * p;
            phase += TAU * f / RATE as f64;
            let mod_idx = 0.35 * (-t * 18.0).exp();
            let wave = (phase + mod_idx * (phase * 2.0).sin()).sin();
            let attack = (t / 0.004).min(1.0);
            let tail = ((dur - t) / 0.015).clamp(0.0, 1.0);
            let env = attack * tail * (-t * 9.5).exp();
            wave * amp * env
        });
    }
    float_to_i16(&buf)
}

/// Original two-note sine chime, kept as an option.
fn render_classic(joined: bool) -> Vec<i16> {
    let notes: [f64; 2] = if joined { [660.0, 880.0] } else { [880.0, 587.0] };
    let per = RATE / 10; // 100 ms a note
    let mut out = Vec::with_capacity(per * 2);
    for (n, f) in notes.iter().enumerate() {
        for i in 0..per {
            let t = i as f64 / RATE as f64;
            let fade = (i.min(per - i) as f64 / (RATE as f64 * 0.01)).min(1.0);
            let s = (TAU * f * t).sin() * 0.18 * fade * if n == 1 { 0.9 } else { 1.0 };
            out.push((s * 32767.0) as i16);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sound_pack_round_trips_all_known_names() {
        let cases = [
            ("warm", SoundPack::Warm),
            ("arcade", SoundPack::Arcade),
            ("bubble", SoundPack::Bubble),
            ("sonar", SoundPack::Sonar),
            ("scifi", SoundPack::SciFi),
            ("classic", SoundPack::Classic),
            ("custom", SoundPack::Custom),
            ("off", SoundPack::Off),
        ];
        for (name, pack) in cases {
            assert_eq!(SoundPack::parse(name), Some(pack));
            assert_eq!(pack.as_str(), name);
            assert_eq!(SoundPack::from_u8(pack as u8), pack);
        }
        assert_eq!(SoundPack::parse("unknown"), None);
        assert_eq!(SoundPack::parse(""), None);
        assert_eq!(SoundPack::from_u8(250), SoundPack::Warm);
    }

    #[test]
    fn every_audible_pack_produces_non_empty_bounded_pcm_for_join_and_leave() {
        let packs = [
            SoundPack::Warm,
            SoundPack::Arcade,
            SoundPack::Bubble,
            SoundPack::Sonar,
            SoundPack::SciFi,
            SoundPack::Classic,
        ];
        for pack in packs {
            let join = render_pcm(pack, true, None);
            let leave = render_pcm(pack, false, None);
            assert!(!join.is_empty(), "{pack:?} join should not be empty");
            assert!(!leave.is_empty(), "{pack:?} leave should not be empty");
            assert_ne!(join, leave, "{pack:?} join and leave should differ");
            for samples in [&join, &leave] {
                let peak = samples.iter().map(|s| s.unsigned_abs()).max().unwrap_or(0);
                assert!(peak > 500, "{pack:?} should be audible (peak {peak})");
                assert!(peak < 32_000, "{pack:?} should not clip (peak {peak})");
            }
        }
    }

    #[test]
    fn off_pack_produces_empty_pcm() {
        assert!(render_pcm(SoundPack::Off, true, None).is_empty());
        assert!(render_pcm(SoundPack::Off, false, None).is_empty());
    }

    #[test]
    fn custom_pack_uses_supplied_samples_and_falls_back_to_warm_when_missing() {
        let clip = vec![1000i16, -1000, 2000, -2000];
        assert_eq!(render_pcm(SoundPack::Custom, true, Some(&clip)), clip);
        assert_eq!(render_pcm(SoundPack::Custom, true, None), render_pcm(SoundPack::Warm, true, None));
        assert_eq!(render_pcm(SoundPack::Custom, false, Some(&[])), render_pcm(SoundPack::Warm, false, None));
    }

    #[test]
    fn wav_round_trip_preserves_pcm_header_and_samples() {
        let src = render_pcm(SoundPack::Warm, true, None);
        let wav = to_wav(&src);
        assert_eq!(&wav[0..4], b"RIFF");
        assert_eq!(&wav[8..12], b"WAVE");
        assert_eq!(wav.len(), 44 + src.len() * 2);
        let decoded = decode_wav(&wav).expect("valid wav should decode");
        assert_eq!(decoded.len(), src.len());
    }

    #[test]
    fn decode_wav_mixes_stereo_and_resamples_to_48khz() {
        // Build a 0.1 s stereo 24 kHz PCM WAV (2400 stereo frames -> 4800 mono frames at 48 kHz).
        let frames = 2400usize;
        let mut data = Vec::with_capacity(frames * 4);
        for i in 0..frames {
            let v = ((i as f64 / 10.0).sin() * 10_000.0) as i16;
            data.extend_from_slice(&v.to_le_bytes());
            data.extend_from_slice(&v.to_le_bytes());
        }
        let wav = make_test_wav(2, 24_000, 16, &data);
        let decoded = decode_wav(&wav).expect("stereo 24kHz wav should decode");
        assert_eq!(decoded.len(), 4800);
    }

    #[test]
    fn decode_wav_rejects_invalid_and_oversized_inputs() {
        assert!(decode_wav(b"not a wav").is_err());
        assert!(decode_wav(&make_test_wav(1, 48_000, 16, &[])).is_err());
        assert!(decode_wav(&make_test_wav(1, 48_000, 8, &[0, 0, 0, 0])).is_err());
        let huge = vec![0u8; MAX_WAV_BYTES + 1];
        assert!(decode_wav(&huge).is_err());
    }

    #[test]
    fn decode_wav_trims_clips_longer_than_max_duration() {
        // 4 seconds at 48 kHz mono -> should be capped to 3 seconds (MAX_CUSTOM_SAMPLES).
        let samples = 48_000 * 4;
        let mut data = Vec::with_capacity(samples * 2);
        for _ in 0..samples {
            data.extend_from_slice(&4000i16.to_le_bytes());
        }
        let wav = make_test_wav(1, 48_000, 16, &data);
        let decoded = decode_wav(&wav).expect("long wav should decode and trim");
        assert_eq!(decoded.len(), MAX_CUSTOM_SAMPLES);
        assert_eq!(*decoded.last().unwrap(), 0, "trimmed clip should fade to silence");
    }

    fn make_test_wav(channels: u16, sample_rate: u32, bits: u16, data: &[u8]) -> Vec<u8> {
        let block_align = channels * (bits / 8);
        let byte_rate = sample_rate * block_align as u32;
        let mut out = Vec::with_capacity(44 + data.len());
        out.extend_from_slice(b"RIFF");
        out.extend_from_slice(&((36 + data.len()) as u32).to_le_bytes());
        out.extend_from_slice(b"WAVE");
        out.extend_from_slice(b"fmt ");
        out.extend_from_slice(&16u32.to_le_bytes());
        out.extend_from_slice(&1u16.to_le_bytes());
        out.extend_from_slice(&channels.to_le_bytes());
        out.extend_from_slice(&sample_rate.to_le_bytes());
        out.extend_from_slice(&byte_rate.to_le_bytes());
        out.extend_from_slice(&block_align.to_le_bytes());
        out.extend_from_slice(&bits.to_le_bytes());
        out.extend_from_slice(b"data");
        out.extend_from_slice(&(data.len() as u32).to_le_bytes());
        out.extend_from_slice(data);
        out
    }
}
