//! Checks MicForge's processing as Beacon runs it: 48 kHz mono, 20 ms (960-sample) frames.

use lodestone_beacon_voicefx::{micforge_param_id, Param, VoiceFx};

const RATE: f32 = 48000.0;
const FRAME: usize = 960;

fn db_to_lin(db: f32) -> f32 {
    10f32.powf(db / 20.0)
}

fn rms(x: &[f32]) -> f32 {
    (x.iter().map(|v| v * v).sum::<f32>() / x.len().max(1) as f32).sqrt()
}

fn rms_db(x: &[f32]) -> f32 {
    20.0 * rms(x).max(1e-9).log10()
}

/// Run a whole signal through in Beacon-sized frames.
fn run(fx: &mut VoiceFx, input: &[f32]) -> Vec<f32> {
    let mut out = input.to_vec();
    for chunk in out.chunks_mut(FRAME) {
        fx.process(chunk);
    }
    out
}

fn sine(freq: f32, db: f32, seconds: f32) -> Vec<f32> {
    let a = db_to_lin(db) * std::f32::consts::SQRT_2; // RMS level `db`
    (0..(seconds * RATE) as usize)
        .map(|i| a * (2.0 * std::f32::consts::PI * freq * i as f32 / RATE).sin())
        .collect()
}

/// Deterministic white noise at an RMS level.
fn noise(db: f32, seconds: f32) -> Vec<f32> {
    let mut s: u32 = 0x1234_5678;
    let a = db_to_lin(db) * 3f32.sqrt(); // uniform in [-a, a] has RMS a/sqrt(3)
    (0..(seconds * RATE) as usize)
        .map(|_| {
            s ^= s << 13;
            s ^= s >> 17;
            s ^= s << 5;
            a * ((s as f32 / u32::MAX as f32) * 2.0 - 1.0)
        })
        .collect()
}

/// A voice-like buzz: 150 Hz and 9 harmonics (amplitude 1/k), switched on and off in 300 ms syllables.
/// Returns the signal and, per sample, whether it's inside a syllable.
fn syllables(db: f32, seconds: f32) -> (Vec<f32>, Vec<bool>) {
    let n = (seconds * RATE) as usize;
    let mut x = vec![0.0f32; n];
    let mut on = vec![false; n];
    let syl = (0.3 * RATE) as usize;
    for i in 0..n {
        if (i / syl).is_multiple_of(2) {
            let t = i as f32 / RATE;
            x[i] = (1..=10)
                .map(|k| (2.0 * std::f32::consts::PI * 150.0 * k as f32 * t).sin() / k as f32)
                .sum();
            on[i] = true;
        }
    }
    let scale = db_to_lin(db)
        / rms(&x
            .iter()
            .zip(&on)
            .filter(|(_, o)| **o)
            .map(|(v, _)| *v)
            .collect::<Vec<_>>());
    x.iter_mut().for_each(|v| *v *= scale);
    (x, on)
}

fn effects_off(fx: &mut VoiceFx) {
    for p in [
        Param::NoiseOn,
        Param::GateOn,
        Param::CompOn,
        Param::DeessOn,
        Param::LowCutOn,
    ] {
        fx.set(p, 0.0);
    }
}

/// The chain delays the signal by a fixed amount (look-ahead). Find it by cross-correlation.
fn delay_of(input: &[f32], output: &[f32]) -> usize {
    let (from, to) = (input.len() / 4, input.len() * 3 / 4);
    (0..4096)
        .max_by(|&a, &b| {
            let c = |d: usize| (from..to).map(|i| input[i] * output[i + d]).sum::<f32>();
            c(a).partial_cmp(&c(b)).unwrap()
        })
        .unwrap()
}

#[test]
fn silence_stays_silent() {
    let mut fx = VoiceFx::new();
    let out = run(&mut fx, &vec![0.0; 50 * FRAME]);
    assert!(
        out.iter().all(|v| v.abs() < 1e-4),
        "max {}",
        out.iter().fold(0.0f32, |m, v| m.max(v.abs()))
    );
}

#[test]
fn low_cut_removes_40hz() {
    let mut fx = VoiceFx::new();
    effects_off(&mut fx);
    fx.set(Param::InputGain, 0.0);
    fx.set(Param::LowCutOn, 1.0);
    fx.set(Param::LowCutFreq, 80.0);
    let input = sine(40.0, -20.0, 2.0);
    let out = run(&mut fx, &input);
    let tail = out.len() - (0.5 * RATE) as usize;
    let drop = rms_db(&input[tail..]) - rms_db(&out[tail..]);
    assert!(drop >= 12.0, "40 Hz only {drop:.1} dB lower");
}

/// Noise removal off so only the gate differs: the same quiet noise with the gate on comes out at least
/// 20 dB lower than with it off.
#[test]
fn gate_closes_on_quiet_noise() {
    let input = noise(-60.0, 2.0);
    let level = |gate: f32| {
        let mut fx = VoiceFx::new();
        fx.set(Param::NoiseOn, 0.0);
        fx.set(Param::GateOn, gate);
        let out = run(&mut fx, &input);
        rms_db(&out[out.len() / 2..])
    };
    let (open, gated) = (level(0.0), level(1.0));
    assert!(
        open - gated >= 20.0,
        "gate took only {:.1} dB off quiet noise",
        open - gated
    );
}

#[test]
fn gate_opens_on_voice_like_signal() {
    let (input, on) = syllables(-20.0, 3.0);
    let run_with = |gate: f32| {
        let mut fx = VoiceFx::new();
        fx.set(Param::NoiseOn, 0.0);
        fx.set(Param::GateOn, gate);
        let mut out = input.clone();
        let mut opened = false;
        for (i, chunk) in out.chunks_mut(FRAME).enumerate() {
            fx.process(chunk);
            let open = fx.gate_open();
            // Second half of each syllable, after the first second.
            let mid = i * FRAME + FRAME / 2;
            let syl = (0.3 * RATE) as usize;
            if mid > RATE as usize && on[mid] && mid % syl > syl / 2 {
                assert!(
                    gate < 0.5 || open,
                    "gate shut during a syllable at sample {mid}"
                );
                opened |= open;
            }
        }
        (out, opened)
    };
    let (ungated, _) = run_with(0.0);
    let (gated, opened) = run_with(1.0);
    assert!(opened);
    let pick = |x: &[f32]| {
        x.iter()
            .enumerate()
            .filter(|(i, _)| *i > RATE as usize && on[*i])
            .map(|(_, v)| *v)
            .collect::<Vec<_>>()
    };
    let diff = rms_db(&pick(&ungated)) - rms_db(&pick(&gated));
    assert!(
        diff.abs() <= 12.0,
        "speech level changed {diff:.1} dB with the gate on"
    );
}

#[test]
fn all_effects_off_passes_through() {
    let mut fx = VoiceFx::new();
    effects_off(&mut fx);
    fx.set(Param::InputGain, 0.0);
    let input = sine(440.0, -15.0, 1.0); // peak -12 dBFS
    let out = run(&mut fx, &input);
    let d = delay_of(&input, &out);
    let start = (0.1 * RATE) as usize;
    let worst = (start..input.len() - d)
        .map(|i| (out[i + d] - input[i]).abs())
        .fold(0.0f32, f32::max);
    assert!(worst < 1e-3, "differs by {worst} (delay {d})");
}

#[test]
fn settings_spam_between_frames_stays_finite() {
    let mut fx = VoiceFx::new();
    let mut input = noise(-30.0, 1000.0 * FRAME as f32 / RATE);
    for (x, t) in input
        .iter_mut()
        .zip(sine(300.0, -12.0, 1000.0 * FRAME as f32 / RATE))
    {
        *x += t;
    }
    for (i, chunk) in input.chunks_mut(FRAME).enumerate() {
        let hi = i.is_multiple_of(2);
        fx.set(Param::GateThreshold, if hi { -80.0 } else { 0.0 });
        fx.set(Param::CompRatio, if hi { 1.0 } else { 20.0 });
        fx.set(Param::NoiseAmount, if hi { 0.0 } else { 100.0 });
        fx.process(chunk);
        assert!(
            chunk.iter().all(|v| v.is_finite()),
            "non-finite output in frame {i}"
        );
    }
}

#[test]
fn param_ids_match_micforge() {
    for p in Param::ALL {
        assert_eq!(micforge_param_id(p.name()), p as i32, "{}", p.name());
    }
}

/// A loud "s"-like 7 kHz tone comes out quieter with the de-esser on than off.
#[test]
fn deesser_turns_down_sibilance() {
    let input = sine(7000.0, -12.0, 1.0);
    let level = |on: f32| {
        let mut fx = VoiceFx::new();
        effects_off(&mut fx);
        fx.set(Param::InputGain, 0.0);
        fx.set(Param::DeessOn, on);
        let out = run(&mut fx, &input);
        rms_db(&out[out.len() / 2..])
    };
    let (off, on) = (level(0.0), level(1.0));
    assert!(off - on >= 3.0, "de-esser took only {:.1} dB off a loud 7 kHz tone", off - on);
}

/// Beacon has no setup wizard, so the default settings must keep quiet speech (a quiet mic at about
/// -50 dBFS, like a dynamic mic on a low-gain interface) instead of gating all but its loudest sounds.
#[test]
fn defaults_keep_quiet_speech() {
    let (input, on) = syllables(-50.0, 4.0);
    let mut fx = VoiceFx::new();
    fx.apply(&lodestone_beacon_voicefx::Settings::default());
    fx.set(Param::NoiseOn, 0.0); // a synthetic buzz isn't speech to RNNoise; this checks the gate
    let mut out = input.clone();
    let (mut open, mut total) = (0, 0);
    let syl = (0.3 * RATE) as usize;
    for (i, chunk) in out.chunks_mut(FRAME).enumerate() {
        fx.process(chunk);
        let g = fx.gate_open();
        let mid = i * FRAME + FRAME / 2;
        if mid > RATE as usize && on[mid] && mid % syl > syl / 3 {
            total += 1;
            open += g as usize;
        }
    }
    assert!(open * 100 >= total * 80, "gate open in only {open} of {total} speech frames");
}

/// With Auto-level on (the default), a quiet microphone (-50 dBFS speech) is lifted noticeably closer
/// to normal call loudness instead of staying quiet without WebRTC's AGC.
#[test]
fn auto_level_lifts_quiet_speech() {
    let (input, on) = syllables(-50.0, 5.0);
    let measure = |auto_level: bool| {
        let mut s = lodestone_beacon_voicefx::Settings::default();
        s.noise.on = false; // synthetic buzz isn't speech to RNNoise
        s.auto_level = auto_level;
        let mut fx = VoiceFx::new();
        fx.apply(&s);
        let out = run(&mut fx, &input);
        let tail_start = out.len() * 3 / 5;
        let speech: Vec<f32> = out[tail_start..]
            .iter()
            .zip(&on[tail_start..])
            .filter(|(_, o)| **o)
            .map(|(v, _)| *v)
            .collect();
        rms_db(&speech)
    };
    let (off, on_db) = (measure(false), measure(true));
    assert!(
        on_db - off >= 5.0,
        "auto-level lifted quiet speech by only {:.1} dB (off={off:.1}, on={on_db:.1})",
        on_db - off
    );
    assert!(on_db >= -26.0, "quiet speech still too quiet with auto-level: {on_db:.1} dBFS");
}
