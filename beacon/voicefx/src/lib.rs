//! Lodestone Beacon voice processing, from MicForge (https://github.com/StuartW-Source/micforge).
//!
//! MicForge's noise removal (RNNoise, built in), voice gate, compressor, low cut and de-esser, run on the
//! microphone at 48 kHz mono. The processing itself is MicForge's C++ code (`cpp/micforge`, copied
//! unchanged); this crate is the small bridge to it. Nothing here records, keeps or sends audio.

mod settings;
pub use settings::{Comp, Deess, GateFx, LowCut, Noise, Settings};

use std::ffi::{c_char, c_float, c_int, CString};

#[repr(C)]
struct Raw {
    _private: [u8; 0],
}

extern "C" {
    fn vfx_new() -> *mut Raw;
    fn vfx_free(h: *mut Raw);
    fn vfx_set(h: *mut Raw, id: c_int, value: c_float);
    fn vfx_get(h: *const Raw, id: c_int) -> c_float;
    fn vfx_process(h: *mut Raw, input: *const c_float, output: *mut c_float, n: c_int);
    fn vfx_gate_open(h: *mut Raw) -> c_int;
    fn vfx_reset(h: *mut Raw);
    fn vfx_param_id(name: *const c_char) -> c_int;
}

/// The MicForge settings Beacon uses. The numbers are MicForge's own parameter ids (`ParamId` in
/// `cpp/micforge/params.h`); a test checks them against the C++ list.
#[repr(i32)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Param {
    InputGain = 1,
    NoiseAdded = 6,
    NoiseOn = 7,
    NoiseAmount = 8,
    LowCutAdded = 9,
    LowCutOn = 10,
    LowCutFreq = 11,
    GateAdded = 13,
    GateOn = 14,
    GateThreshold = 16,
    GateCloseCheck = 27,
    GateTilt = 28,
    AutoLevelAdded = 30,
    AutoLevelOn = 31,
    CompAdded = 35,
    CompOn = 36,
    CompThreshold = 37,
    CompRatio = 38,
    DeessAdded = 43,
    DeessOn = 44,
    DeessThreshold = 46,
    DeessMax = 47,
}

impl Param {
    pub const ALL: [Param; 22] = [
        Param::InputGain,
        Param::NoiseAdded,
        Param::NoiseOn,
        Param::NoiseAmount,
        Param::LowCutAdded,
        Param::LowCutOn,
        Param::LowCutFreq,
        Param::GateAdded,
        Param::GateOn,
        Param::GateThreshold,
        Param::GateCloseCheck,
        Param::GateTilt,
        Param::AutoLevelAdded,
        Param::AutoLevelOn,
        Param::CompAdded,
        Param::CompOn,
        Param::CompThreshold,
        Param::CompRatio,
        Param::DeessAdded,
        Param::DeessOn,
        Param::DeessThreshold,
        Param::DeessMax,
    ];

    /// MicForge's name for the setting (its key in `kParams`).
    pub fn name(self) -> &'static str {
        match self {
            Param::InputGain => "inputGain",
            Param::NoiseAdded => "noiseAdded",
            Param::NoiseOn => "noiseOn",
            Param::NoiseAmount => "noiseAmount",
            Param::LowCutAdded => "lowCutAdded",
            Param::LowCutOn => "lowCutOn",
            Param::LowCutFreq => "lowCutFreq",
            Param::GateAdded => "gateAdded",
            Param::GateOn => "gateOn",
            Param::GateThreshold => "gateThreshold",
            Param::GateCloseCheck => "gateCloseCheck",
            Param::GateTilt => "gateTilt",
            Param::AutoLevelAdded => "autoLevelAdded",
            Param::AutoLevelOn => "autoLevelOn",
            Param::CompAdded => "compAdded",
            Param::CompOn => "compOn",
            Param::CompThreshold => "compThreshold",
            Param::CompRatio => "compRatio",
            Param::DeessAdded => "deessAdded",
            Param::DeessOn => "deessOn",
            Param::DeessThreshold => "deessThreshold",
            Param::DeessMax => "deessMax",
        }
    }
}

/// MicForge's id for a setting name, or -1 if it has none. Used to check [`Param`] against the C++ list.
pub fn micforge_param_id(name: &str) -> i32 {
    let Ok(c) = CString::new(name) else { return -1 };
    // SAFETY: `c` is a valid NUL-terminated string for the duration of the call.
    unsafe { vfx_param_id(c.as_ptr()) }
}

/// One microphone's processing chain. Starts with MicForge's defaults for the five effects and every
/// other MicForge effect off.
pub struct VoiceFx {
    raw: *mut Raw,
}

// SAFETY: the handle owns its C++ state and isn't shared; it's used by one thread at a time (`&mut self`).
unsafe impl Send for VoiceFx {}

impl VoiceFx {
    pub fn new() -> Self {
        // SAFETY: vfx_new returns an owned, valid handle (it allocates; it doesn't fail short of OOM).
        let raw = unsafe { vfx_new() };
        assert!(!raw.is_null(), "voice processing couldn't start");
        Self { raw }
    }

    /// Change a setting; MicForge clamps it to its limits.
    pub fn set(&mut self, id: Param, value: f32) {
        // SAFETY: `raw` is valid for the life of `self`.
        unsafe { vfx_set(self.raw, id as c_int, value) }
    }

    pub fn get(&self, id: Param) -> f32 {
        // SAFETY: `raw` is valid for the life of `self`.
        unsafe { vfx_get(self.raw, id as c_int) }
    }

    /// Process samples in place (any length; full scale is 1.0).
    pub fn process(&mut self, io: &mut [f32]) {
        let n = c_int::try_from(io.len()).expect("block too long");
        // SAFETY: input and output are the same valid buffer of `n` floats; vfx_process copies the input
        // into its own buffer before writing the output.
        unsafe { vfx_process(self.raw, io.as_ptr(), io.as_mut_ptr(), n) }
    }

    /// Whether the voice gate was open at any point since the last call.
    pub fn gate_open(&mut self) -> bool {
        // SAFETY: `raw` is valid for the life of `self`.
        unsafe { vfx_gate_open(self.raw) != 0 }
    }

    /// Forget the sound so far (filters, gate and compressor state); settings stay.
    pub fn reset(&mut self) {
        // SAFETY: `raw` is valid for the life of `self`.
        unsafe { vfx_reset(self.raw) }
    }
}

impl Default for VoiceFx {
    fn default() -> Self {
        Self::new()
    }
}

impl Drop for VoiceFx {
    fn drop(&mut self) {
        // SAFETY: `raw` came from vfx_new and is freed exactly once.
        unsafe { vfx_free(self.raw) }
    }
}
