//! The voice processing settings Beacon saves (in `voice.json`) and shows on the Voice processing tab.
//! Missing fields take the defaults, so older settings files load unchanged.

use crate::{Param, VoiceFx};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    /// The master switch. Off (the default) leaves Beacon's sound exactly as it was. It takes effect the
    /// next time the microphone starts (a call or the mic test).
    pub enabled: bool,
    /// Mic boost in dB, before everything else (MicForge's input gain).
    pub boost: f32,
    /// Slowly steer speaking volume towards a clear call level (freezes during pauses so background noise isn't raised).
    pub auto_level: bool,
    pub noise: Noise,
    pub gate: GateFx,
    pub comp: Comp,
    pub low_cut: LowCut,
    pub deess: Deess,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            enabled: false,
            boost: 15.0,
            auto_level: true,
            noise: Noise::default(),
            gate: GateFx::default(),
            comp: Comp::default(),
            low_cut: LowCut::default(),
            deess: Deess::default(),
        }
    }
}

/// Noise removal (RNNoise). `amount` in percent.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Noise {
    pub on: bool,
    pub amount: f32,
}

impl Default for Noise {
    fn default() -> Self {
        Self {
            on: true,
            amount: 100.0,
        }
    }
}

/// The voice gate. `threshold` in dB; `closeness` in dB (how much closer your voice is than others').
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct GateFx {
    pub on: bool,
    pub threshold: f32,
    pub close_check: bool,
    pub closeness: f32,
}

impl Default for GateFx {
    fn default() -> Self {
        Self {
            on: true,
            // MicForge's own default is -20 dB, but MicForge's setup wizard lowers it to suit the mic; Beacon
            // has no wizard, and quiet mics (-50 dBFS speech is common) would be gated to their loudest
            // sounds. -45 dB matches Beacon's own voice-activity default; MicForge's adaptive gate still
            // raises it above steady background noise.
            threshold: -45.0,
            close_check: false,
            closeness: 6.0,
        }
    }
}

/// The compressor. `threshold` in dB, `ratio` as n:1.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Comp {
    pub on: bool,
    pub threshold: f32,
    pub ratio: f32,
}

impl Default for Comp {
    fn default() -> Self {
        Self {
            on: true,
            threshold: -24.0,
            ratio: 3.0,
        }
    }
}

/// Low cut. `freq` in Hz.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct LowCut {
    pub on: bool,
    pub freq: f32,
}

impl Default for LowCut {
    fn default() -> Self {
        Self {
            on: true,
            freq: 80.0,
        }
    }
}

/// The de-esser. `threshold` and `max` (the most it turns down) in dB.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Deess {
    pub on: bool,
    pub threshold: f32,
    pub max: f32,
}

impl Default for Deess {
    fn default() -> Self {
        Self {
            on: false,
            threshold: -30.0,
            max: 8.0,
        }
    }
}

fn flag(b: bool) -> f32 {
    if b {
        1.0
    } else {
        0.0
    }
}

impl VoiceFx {
    /// Use these settings from the next sample on. `enabled` isn't used here: the master switch is
    /// decided when the microphone starts.
    pub fn apply(&mut self, s: &Settings) {
        let values = [
            (Param::InputGain, s.boost),
            (Param::AutoLevelOn, flag(s.auto_level)),
            (Param::NoiseOn, flag(s.noise.on)),
            (Param::NoiseAmount, s.noise.amount),
            (Param::GateOn, flag(s.gate.on)),
            (Param::GateThreshold, s.gate.threshold),
            (Param::GateCloseCheck, flag(s.gate.close_check)),
            (Param::GateTilt, s.gate.closeness),
            (Param::CompOn, flag(s.comp.on)),
            (Param::CompThreshold, s.comp.threshold),
            (Param::CompRatio, s.comp.ratio),
            (Param::LowCutOn, flag(s.low_cut.on)),
            (Param::LowCutFreq, s.low_cut.freq),
            (Param::DeessOn, flag(s.deess.on)),
            (Param::DeessThreshold, s.deess.threshold),
            (Param::DeessMax, s.deess.max),
        ];
        for (p, v) in values {
            self.set(p, v);
        }
    }
}
