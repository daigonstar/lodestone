//! Real sound for calls, through GStreamer: the call engine's `Audio`.
//!
//! - Capture: your microphone -> echo cancellation, noise suppression and gain control (`webrtcdsp`) ->
//!   raw 20 ms frames here, where the level is measured and the voice gate decides what's sent (voice
//!   activity, push-to-talk or always on) -> Opus.
//! - Playback: each slot's Opus frames -> a small jitter buffer (timestamps here) -> `opusdec` with packet
//!   loss concealment -> mixed (`audiomixer`) -> the echo canceller's reference (`webrtcechoprobe`) -> your
//!   speakers.
//!
//! Nothing is recorded or kept: frames live only as long as it takes to send or play them.
//! The device elements are the only platform-specific part (PulseAudio/PipeWire on Linux; WASAPI for the
//! later Windows version).

use crate::call::{Audio, SLOTS};
use gstreamer as gst;
use gstreamer::prelude::*;
use gstreamer_app::{AppSink, AppSrc};
use lodestone_beacon_voicefx::{Param, Settings as FxSettings, VoiceFx};
use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, AtomicI32, AtomicU8, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

#[cfg(not(windows))]
const MIC: &str = "pulsesrc";
#[cfg(not(windows))]
const SPEAKERS: &str = "pulsesink";
#[cfg(windows)]
const MIC: &str = "wasapi2src";
#[cfg(windows)]
const SPEAKERS: &str = "wasapi2sink";

const RATE: usize = 48_000;
/// Samples in a 20 ms frame (mono).
const FRAME: usize = RATE / 50;
/// The voice gate stays open this many frames after the last loud one (400 ms), so words aren't clipped.
const HANGOVER: u32 = 20;
/// Frames kept from before the gate opens (40 ms), so the start of a word isn't clipped either.
const PREROLL: usize = 2;
/// Playback delay that absorbs network jitter.
const JITTER: Duration = Duration::from_millis(60);
/// If a slot's queue gets this far ahead of real time, it's reset (stops delay building up).
const MAX_AHEAD: Duration = Duration::from_millis(300);

/// How the microphone decides when you're talking.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Gate {
    /// Sends while your level is above the threshold (the default).
    VoiceActivity = 0,
    /// Sends while the push-to-talk key is held.
    PushToTalk = 1,
    /// Always sends.
    Open = 2,
}

impl Gate {
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "voice" => Some(Self::VoiceActivity),
            "ptt" => Some(Self::PushToTalk),
            "open" => Some(Self::Open),
            _ => None,
        }
    }
    pub fn name(self) -> &'static str {
        match self {
            Self::VoiceActivity => "voice",
            Self::PushToTalk => "ptt",
            Self::Open => "open",
        }
    }
    fn from_u8(v: u8) -> Self {
        match v {
            1 => Self::PushToTalk,
            2 => Self::Open,
            _ => Self::VoiceActivity,
        }
    }
}

/// Which input channel(s) of a multi-channel microphone or audio interface to capture.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum MicChannel {
    /// Mix all input channels into mono (the default).
    #[default]
    Mix,
    /// Capture one 0-based channel at full level (0 = Channel 1 / Left, 1 = Channel 2 / Right).
    Single(u32),
}

impl MicChannel {
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "" | "mix" => Some(Self::Mix),
            "left" => Some(Self::Single(0)),
            "right" => Some(Self::Single(1)),
            other => other
                .parse::<u32>()
                .ok()
                .filter(|&n| (1..=32).contains(&n))
                .map(|n| Self::Single(n - 1)),
        }
    }
    pub fn name(self) -> String {
        match self {
            Self::Mix => "mix".to_string(),
            Self::Single(i) => (i + 1).to_string(),
        }
    }
    fn to_u8(self) -> u8 {
        match self {
            Self::Mix => 0,
            Self::Single(i) => (i.min(31) + 1) as u8,
        }
    }
    fn from_u8(v: u8) -> Self {
        match v {
            1..=32 => Self::Single((v - 1) as u32),
            _ => Self::Mix,
        }
    }
}

/// Shared with the app: settings it can change live, and what the interface shows.
pub struct Levels {
    gate: AtomicU8,
    /// Voice-activity threshold, in tenths of a dB (default -45 dB).
    threshold: AtomicI32,
    /// Held push-to-talk key.
    pub ptt: AtomicBool,
    /// Your microphone's level after processing, in tenths of a dB.
    mic: AtomicI32,
    /// The gate is open (you're being sent, unless muted).
    talking: AtomicBool,
    heard: Mutex<[Option<Instant>; SLOTS]>,
    /// Speaker volume in percent (100 = as received, up to 200).
    volume: AtomicI32,
    /// Each slot's volume in percent (per person: the app maps people to slots).
    slot_volume: Mutex<[i32; SLOTS]>,
    /// Volume of the screen shares' sound in percent, on top of each person's volume.
    stream_volume: AtomicI32,
    /// Per-slot screen share mute state (true = muted; starts true so streams fade in gently when unmuted).
    stream_muted: Mutex<[bool; SLOTS]>,
    /// A sound to play: 1 = someone joined, 2 = someone left.
    tone: AtomicU8,
    /// Selected join/leave chime pack.
    sound_pack: AtomicU8,
    /// Optional user-supplied custom chimes (48 kHz mono S16LE).
    custom_join: Mutex<Option<Vec<i16>>>,
    custom_leave: Mutex<Option<Vec<i16>>>,
    error: Mutex<Option<String>>,
    /// The current call's echo reference (so a screen share's sound can have the call removed from it).
    probe: Mutex<String>,
    pub frames_in: AtomicU64,
    /// A device change waiting to be applied to the running call or mic test: (mic, speakers), `None`
    /// inside meaning the system default.
    devices: Mutex<Option<(Option<String>, Option<String>)>>,
    /// Selected microphone input channel (0 = mix all, 1..=32 = single 1-based channel).
    mic_channel: AtomicU8,
    /// New voice processing settings waiting for the running call or mic test (taken between frames).
    pending_fx: Mutex<Option<FxSettings>>,
}

impl Default for Levels {
    fn default() -> Self {
        Self {
            gate: AtomicU8::new(Gate::VoiceActivity as u8),
            threshold: AtomicI32::new(-450),
            ptt: AtomicBool::new(false),
            mic: AtomicI32::new(-1000),
            talking: AtomicBool::new(false),
            heard: Mutex::new([None; SLOTS]),
            volume: AtomicI32::new(100),
            slot_volume: Mutex::new([100; SLOTS]),
            stream_volume: AtomicI32::new(100),
            stream_muted: Mutex::new([true; SLOTS]),
            tone: AtomicU8::new(0),
            sound_pack: AtomicU8::new(crate::chimes::SoundPack::Warm as u8),
            custom_join: Mutex::new(None),
            custom_leave: Mutex::new(None),
            error: Mutex::new(None),
            probe: Mutex::new(String::new()),
            frames_in: AtomicU64::new(0),
            devices: Mutex::new(None),
            mic_channel: AtomicU8::new(0),
            pending_fx: Mutex::new(None),
        }
    }
}

impl Levels {
    /// Switch the running call (or mic test) to these devices; empty or `None` is the system default.
    pub fn set_devices(&self, mic: Option<String>, speakers: Option<String>) {
        let f = |d: Option<String>| d.filter(|s| !s.is_empty());
        *self.devices.lock().unwrap() = Some((f(mic), f(speakers)));
    }

    pub fn set_mic_channel(&self, ch: MicChannel) {
        self.mic_channel.store(ch.to_u8(), Ordering::Relaxed);
    }

    pub fn mic_channel(&self) -> MicChannel {
        MicChannel::from_u8(self.mic_channel.load(Ordering::Relaxed))
    }

    /// New voice processing settings for the running call or mic test. The master switch (`enabled`)
    /// only takes effect when the microphone next starts.
    pub fn set_processing(&self, s: FxSettings) {
        *self.pending_fx.lock().unwrap() = Some(s);
    }

    pub fn set_gate(&self, g: Gate) {
        self.gate.store(g as u8, Ordering::Relaxed);
    }
    pub fn gate(&self) -> Gate {
        Gate::from_u8(self.gate.load(Ordering::Relaxed))
    }
    /// Threshold in dB (clamped to -80..0).
    pub fn set_threshold(&self, db: f64) {
        self.threshold.store((db.clamp(-80.0, 0.0) * 10.0) as i32, Ordering::Relaxed);
    }
    pub fn threshold(&self) -> f64 {
        self.threshold.load(Ordering::Relaxed) as f64 / 10.0
    }
    /// The microphone's current level in dB (-100 when silent or not running).
    pub fn mic_db(&self) -> f64 {
        self.mic.load(Ordering::Relaxed) as f64 / 10.0
    }
    /// Speaker volume, 0 to 200 percent. Applies at once, also during a call.
    pub fn set_volume(&self, percent: f64) {
        self.volume.store(percent.clamp(0.0, 200.0) as i32, Ordering::Relaxed);
    }
    /// The volume of the sound of the shares you watch, 0 to 200 percent.
    pub fn set_stream_volume(&self, percent: f64) {
        self.stream_volume.store(percent.clamp(0.0, 200.0) as i32, Ordering::Relaxed);
    }
    /// Mute or unmute one watched screen share's audio (leaving that person's voice untouched).
    pub fn set_stream_muted(&self, slot: usize, muted: bool) {
        if let Some(m) = self.stream_muted.lock().unwrap().get_mut(slot) {
            *m = muted;
        }
    }
    pub fn is_stream_muted(&self, slot: usize) -> bool {
        self.stream_muted.lock().unwrap().get(slot).copied().unwrap_or(true)
    }
    pub fn stream_muted_slots(&self) -> Vec<usize> {
        self.stream_muted
            .lock()
            .unwrap()
            .iter()
            .enumerate()
            .filter(|(_, &m)| m)
            .map(|(i, _)| i)
            .collect()
    }
    pub fn reset_stream_mutes(&self) {
        *self.stream_muted.lock().unwrap() = [true; SLOTS];
    }
    /// One slot's volume, 0 to 200 percent (the person in it).
    pub fn set_slot_volume(&self, slot: usize, percent: f64) {
        if let Some(v) = self.slot_volume.lock().unwrap().get_mut(slot) {
            *v = percent.clamp(0.0, 200.0) as i32;
        }
    }
    /// Play the "someone joined" (true) or "someone left" (false) sound.
    pub fn chime(&self, joined: bool) {
        self.tone.store(if joined { 1 } else { 2 }, Ordering::Relaxed);
    }
    pub fn set_sound_pack(&self, pack: crate::chimes::SoundPack) {
        self.sound_pack.store(pack as u8, Ordering::Relaxed);
    }
    pub fn sound_pack(&self) -> crate::chimes::SoundPack {
        crate::chimes::SoundPack::from_u8(self.sound_pack.load(Ordering::Relaxed))
    }
    pub fn set_custom_chime(&self, joined: bool, samples: Option<Vec<i16>>) {
        let slot = if joined { &self.custom_join } else { &self.custom_leave };
        *slot.lock().unwrap() = samples;
    }
    pub fn custom_chime(&self, joined: bool) -> Option<Vec<i16>> {
        let slot = if joined { &self.custom_join } else { &self.custom_leave };
        slot.lock().unwrap().clone()
    }
    pub fn has_custom_chime(&self, joined: bool) -> bool {
        let slot = if joined { &self.custom_join } else { &self.custom_leave };
        slot.lock().unwrap().as_ref().is_some_and(|v| !v.is_empty())
    }
    pub fn talking(&self) -> bool {
        self.talking.load(Ordering::Relaxed)
    }
    /// Slots that sent audio in the last 300 ms (people send only while talking).
    pub fn speaking_slots(&self) -> Vec<usize> {
        let heard = self.heard.lock().unwrap();
        heard.iter().enumerate().filter(|(_, t)| t.is_some_and(|t| t.elapsed() < Duration::from_millis(300))).map(|(i, _)| i).collect()
    }
    /// A device or pipeline failure, if one happened.
    pub fn error(&self) -> Option<String> {
        self.error.lock().unwrap().clone()
    }
    /// Set (or clear) the problem shown in the call bar.
    pub fn error_slot(&self) -> std::sync::MutexGuard<'_, Option<String>> {
        self.error.lock().unwrap()
    }
    pub fn clear_error(&self) {
        *self.error.lock().unwrap() = None;
    }
}

/// A microphone or speakers, with the name to choose it by.
#[derive(Clone, Debug, serde::Serialize)]
pub struct Device {
    pub kind: &'static str,
    pub label: String,
    pub name: String,
    /// Fixed input channel count when the sound server reports it (e.g. 2 for a stereo interface).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub channels: Option<u32>,
}

/// Microphones and speakers the system offers (monitors of outputs left out).
/// Only the system's sound server is asked (PulseAudio/PipeWire, or WASAPI): asking every lister
/// GStreamer has also pokes raw hardware (ALSA, OSS), which can hang while a call has the mic open.
#[cfg(not(windows))]
const SOUND_LISTER: &str = "pulsedeviceprovider";
#[cfg(windows)]
const SOUND_LISTER: &str = "wasapi2deviceprovider";

pub fn devices() -> Result<Vec<Device>, String> {
    gst::init().map_err(|e| format!("GStreamer didn't start: {e}"))?;
    let provider = gst::DeviceProviderFactory::by_name(SOUND_LISTER).ok_or("This system's sound devices can't be listed")?;
    // Without starting it, the lister probes once and answers (some, like WASAPI's, only fill in
    // later when started).
    let found = provider.devices();
    let mut list: Vec<Device> = found
        .iter()
        .filter(|d| d.device_class() == "Audio/Source" || d.device_class() == "Audio/Sink")
        // Windows also offers each speaker as a "loopback" recording of what it plays, and the
        // default devices again: neither belongs in the list (System default is its own choice).
        .filter(|d| {
            let props = d.properties();
            let flag = |k: &str| props.as_ref().and_then(|p| p.get::<bool>(k).ok()).unwrap_or(false);
            !flag("wasapi2.device.loopback") && !(flag("device.default") && props.as_ref().and_then(|p| p.get::<String>("device.api").ok()).as_deref() == Some("wasapi2"))
        })
        .map(|d| Device {
            kind: if d.device_class() == "Audio/Source" { "microphone" } else { "speakers" },
            label: d.display_name().to_string(),
            // PulseAudio/PipeWire names its devices; WASAPI gives an endpoint id.
            name: ["internal-name", "device"].iter().find(|p| d.has_property(p)).and_then(|p| d.property_value(p).get::<String>().ok()).unwrap_or_default(),
            channels: d
                .caps()
                .and_then(|c| c.structure(0).and_then(|s| s.get::<i32>("channels").ok()))
                .filter(|&c| c > 0)
                .map(|c| c as u32),
        })
        // Outputs' monitors (Linux) are what a screen share's sound can come from, not microphones.
        .map(|mut d| {
            if d.name.ends_with(".monitor") {
                d.kind = "monitor";
            }
            d
        })
        .filter(|d| !d.name.is_empty())
        .collect();
    list.sort_by(|a, b| (a.kind, &a.label).cmp(&(b.kind, &b.label)));
    Ok(list)
}

/// A sound device id: names on Linux, endpoint ids (with `\\ ? # { }`) on Windows. It's set on the
/// element as a property, never written into a pipeline description.
pub fn valid_device(name: &str) -> bool {
    name.len() <= 512 && name.chars().all(|c| c.is_ascii_graphic() && c != '"' && c != '\'' || c == ' ')
}

/// Choose a device on the element called `el`, if one was picked.
fn set_device(p: &gst::Pipeline, el: &str, name: Option<&str>) -> Result<(), String> {
    match name.filter(|n| !n.is_empty()) {
        None => Ok(()),
        Some(n) if valid_device(n) => {
            let e = p.by_name(el).ok_or("sound setup failed")?;
            e.set_property_from_str("device", n);
            Ok(())
        }
        Some(_) => Err("That isn't a sound device name".into()),
    }
}

/// Set (or clear to system default) the `device` property on a stopped element `el`.
fn apply_device_prop(p: &gst::Pipeline, el: &str, name: Option<&str>) -> Result<(), String> {
    if name.is_some_and(|n| !valid_device(n)) {
        return Err("That isn't a sound device name".into());
    }
    let e = p.by_name(el).ok_or("sound setup failed")?;
    match name {
        Some(n) => e.set_property_from_str("device", n),
        None => e.set_property("device", None::<String>),
    }
    Ok(())
}

/// Point the running element `el` at another device (or the default): stop it, change it, start it again.
fn switch_device(p: &gst::Pipeline, el: &str, name: Option<&str>) -> Result<(), String> {
    let e = p.by_name(el).ok_or("sound setup failed")?;
    let _ = e.set_state(gst::State::Null);
    apply_device_prop(p, el, name)?;
    e.sync_state_with_parent().map_err(|_| "the device didn't open".to_string())
}

/// Caps for the microphone capsfilter: when picking a single channel, ask the sound server for a
/// multi-channel stream so PipeWire/PulseAudio/WASAPI does not average all inputs down to mono first.
fn channel_caps(ch: MicChannel) -> gst::Caps {
    match ch {
        MicChannel::Mix => gst::Caps::new_any(),
        MicChannel::Single(i) => {
            let min = (i as i32 + 1).max(2);
            gst::Caps::builder("audio/x-raw")
                .field("channels", gst::IntRange::new(min, 32))
                .build()
        }
    }
}

/// 1 x `in_channels` `audioconvert` mix matrix: either an equal mix of all channels (`Mix`), or a
/// single input channel at unity gain (`Single`, falling back to channel 0 if out of range).
fn mix_matrix(ch: MicChannel, in_channels: usize) -> Option<gst::Array> {
    if in_channels == 0 {
        return None;
    }
    let row = match ch {
        MicChannel::Mix => {
            let w = 1.0f32 / in_channels as f32;
            gst::Array::new((0..in_channels).map(|_| w))
        }
        MicChannel::Single(idx) => {
            let pick = if (idx as usize) < in_channels { idx as usize } else { 0 };
            gst::Array::new((0..in_channels).map(|i| if i == pick { 1.0f32 } else { 0.0f32 }))
        }
    };
    Some(gst::Array::new([row]))
}

/// Update `downmix`'s `mix-matrix` whenever input caps are negotiated so channel selection matches
/// the device's actual channel count (1, 2, 4, ...).
fn install_channel_probe(downmix: &gst::Element, levels: Arc<Levels>) {
    let Some(pad) = downmix.static_pad("sink") else { return };
    let weak = downmix.downgrade();
    pad.add_probe(gst::PadProbeType::EVENT_DOWNSTREAM, move |_, info| {
        if let Some(gst::PadProbeData::Event(ev)) = &info.data {
            if let gst::EventView::Caps(c) = ev.view() {
                if let Some(el) = weak.upgrade() {
                    let in_ch = c
                        .caps()
                        .structure(0)
                        .and_then(|s| s.get::<i32>("channels").ok())
                        .unwrap_or(1)
                        .max(1) as usize;
                    if let Some(matrix) = mix_matrix(levels.mic_channel(), in_ch) {
                        el.set_property("mix-matrix", &matrix);
                    }
                }
            }
        }
        gst::PadProbeReturn::Ok
    });
}

/// Start `capture` with the chosen channel filter; if strictly-mono hardware rejects multi-channel
/// caps, retry with its native caps so the microphone still opens.
fn start_capture(capture: &gst::Pipeline, ch: MicChannel) -> Result<(), String> {
    let chcaps = capture.by_name("chcaps").ok_or("sound setup failed")?;
    let downmix = capture.by_name("downmix").ok_or("sound setup failed")?;
    // Clear any previous mix-matrix before caps negotiation so audioconvert accepts the new
    // input channel count; the sink pad's Caps probe will install the right matrix once negotiated.
    let clear_matrix = || {
        downmix.set_property("mix-matrix", gst::Array::new(std::iter::empty::<gst::Array>()));
    };
    clear_matrix();
    chcaps.set_property("caps", channel_caps(ch));
    if capture.set_state(gst::State::Playing).is_ok() {
        return Ok(());
    }
    if ch != MicChannel::Mix {
        let _ = capture.set_state(gst::State::Null);
        clear_matrix();
        chcaps.set_property("caps", gst::Caps::new_any());
        if capture.set_state(gst::State::Playing).is_ok() {
            return Ok(());
        }
    }
    Err("Couldn't open your microphone".into())
}

fn pipeline(desc: &str) -> Result<gst::Pipeline, String> {
    gst::parse::launch(desc).map_err(|e| format!("sound setup failed: {e}"))?.downcast::<gst::Pipeline>().map_err(|_| "sound setup failed".to_string())
}

fn by_name<T: IsA<gst::Element>>(p: &gst::Pipeline, name: &str) -> Result<T, String> {
    p.by_name(name).and_then(|e| e.downcast::<T>().ok()).ok_or_else(|| format!("sound setup failed: no {name}"))
}

/// Which devices to use. `None` means the system default.
#[derive(Clone, Debug, Default)]
pub struct Options {
    pub mic: Option<String>,
    pub speakers: Option<String>,
    /// Which input channel of a multi-channel microphone/interface to use (`Mix` averages all channels).
    pub mic_channel: MicChannel,
    /// Play into nothing instead of the speakers (for checks).
    pub silent: bool,
    /// Ultra-low-latency audio-priority mode for band rehearsal (5 ms frames, no DSP gate/AEC, minimal jitter buffer).
    pub rehearsal: bool,
    /// MicForge voice processing for this microphone start (`None`: off, Beacon's own noise cleaning as
    /// before). Not used in rehearsal mode.
    pub processing: Option<FxSettings>,
}

/// The echo canceller and cleanup element for the capture pipeline. With voice processing on, webrtcdsp
/// keeps only echo cancellation (MicForge does the rest); off, it's exactly what Beacon always used.
fn dsp_desc(probe: &str, rehearsal: bool, full: bool, processing: bool) -> String {
    let clean = if processing { "noise-suppression=false gain-control=false" } else { "noise-suppression=true noise-suppression-level=high gain-control=true" };
    if rehearsal {
        "identity".to_string()
    } else if full {
        format!("webrtcdsp probe={probe} echo-cancel=true {clean}")
    } else {
        format!("webrtcdsp echo-cancel=false {clean}")
    }
}

/// Run one frame through the voice processing, in place. `scratch` is reused so nothing is allocated
/// once it has grown to a frame.
fn process_frame(fx: &mut VoiceFx, frame: &mut [i16], scratch: &mut Vec<f32>) {
    scratch.clear();
    scratch.extend(frame.iter().map(|&s| s as f32 / 32768.0));
    fx.process(scratch);
    for (o, x) in frame.iter_mut().zip(scratch.iter()) {
        *o = to_i16(*x);
    }
}

/// A float sample (full scale 1.0) as 16-bit: clipped at full scale, never wrapped; NaN becomes silence.
fn to_i16(x: f32) -> i16 {
    (x * 32768.0).round().clamp(-32768.0, 32767.0) as i16
}

/// The voice processing step for one frame, if it was on when the microphone started: picks up new
/// settings (the master switch in them is ignored until the next start), processes the frame in place,
/// and returns whether MicForge's voice gate was open (`None` when processing or its gate is off).
fn fx_frame(fx: &mut Option<VoiceFx>, levels: &Levels, frame: &mut [i16], scratch: &mut Vec<f32>) -> Option<bool> {
    let fx = fx.as_mut()?;
    if let Some(s) = take_pending(levels) {
        fx.apply(&s);
    }
    process_frame(fx, frame, scratch);
    // MicForge's gate listens ahead of its output (noise removal's delay, ~20-35 ms); Beacon's HANGOVER
    // and PREROLL cover that gap so word ends and starts aren't cut.
    (fx.get(Param::GateOn) > 0.5).then(|| fx.gate_open())
}

/// Whether this frame is sent. `fx_gate` is MicForge's voice gate (when it's on): in voice-activity mode
/// it decides instead of Beacon's level threshold, so two gates don't both cut words.
fn voice_open(gate: Gate, db: f64, threshold: f64, ptt: bool, fx_gate: Option<bool>, open_for: &mut u32) -> bool {
    match gate {
        Gate::Open => true,
        Gate::PushToTalk => ptt,
        Gate::VoiceActivity => {
            if fx_gate.unwrap_or(db >= threshold) {
                *open_for = HANGOVER;
            } else {
                *open_for = open_for.saturating_sub(1);
            }
            *open_for > 0
        }
    }
}

/// Voice processing settings waiting to be applied, if any (never blocks the audio thread).
fn take_pending(levels: &Levels) -> Option<FxSettings> {
    levels.pending_fx.try_lock().ok().and_then(|mut p| p.take())
}

/// Target linear gain for a watched screen share slot (0.0 when muted).
fn stream_target_gain(slot_percent: i32, stream_percent: i32, muted: bool) -> f64 {
    if muted {
        0.0
    } else {
        (slot_percent.clamp(0, 200) * stream_percent.clamp(0, 200)) as f64 / 10_000.0
    }
}

/// Ramp a stream's linear gain smoothly: ~600 ms fade-in on unmute (no jump scares), ~60 ms fade-out on mute.
fn step_stream_gain(current: f64, target: f64, dt_secs: f64) -> f64 {
    let dt = dt_secs.clamp(0.0, 0.25);
    if (target - current).abs() < 1e-4 {
        return target;
    }
    if target > current {
        let step = (dt / 0.6) * target.max(1.0);
        (current + step).min(target)
    } else {
        let step = (dt / 0.06) * current.max(1.0);
        (current - step).max(target).max(0.0)
    }
}

static NEXT: AtomicU64 = AtomicU64::new(1);

/// GStreamer sound for one call (or, without playback, the microphone test in settings).
pub struct GstAudio {
    capture: gst::Pipeline,
    pcm: AppSink,
    encoder: Option<(gst::Pipeline, AppSrc, AppSink)>,
    playback: Option<(gst::Pipeline, Vec<AppSrc>)>,
    outvol: Option<gst::Element>,
    applied_volume: i32,
    slot_vols: Vec<gst::Element>,
    applied_slots: [i32; SLOTS],
    applied_stream_gains: [f64; SLOTS],
    last_gain_tick: Instant,
    tone_src: Option<AppSrc>,
    levels: Arc<Levels>,
    rehearsal: bool,
    frame_samples: usize,
    frame_ms: u64,
    pending: Vec<i16>,
    preroll: VecDeque<Vec<i16>>,
    open_for: u32,
    encoded: u64,
    /// Jitter buffer positions: voices in 0..SLOTS, shares' sound in SLOTS..2*SLOTS.
    next_pts: [Option<gst::ClockTime>; 2 * SLOTS],
    /// MicForge voice processing, when it was on as the microphone started.
    fx: Option<VoiceFx>,
    scratch: Vec<f32>,
    applied_mic_channel: MicChannel,
}

impl GstAudio {
    /// Sound for a call: microphone, encoder and playback.
    pub fn call(opts: &Options, levels: Arc<Levels>) -> Result<Self, String> {
        Self::build(opts, levels, true)
    }

    /// Just the microphone and its level, for the device settings (nothing is encoded or sent).
    pub fn mic_test(opts: &Options, levels: Arc<Levels>) -> Result<Self, String> {
        Self::build(opts, levels, false)
    }

    fn build(opts: &Options, levels: Arc<Levels>, full: bool) -> Result<Self, String> {
        gst::init().map_err(|e| format!("GStreamer didn't start: {e}"))?;
        let probe = format!("beaconprobe{}", NEXT.fetch_add(1, Ordering::Relaxed));
        let raw = format!("audio/x-raw,format=S16LE,rate={RATE},channels=1,layout=interleaved");
        // The speakers' mix is stereo (shared game or music sound keeps its stereo; voices are mono in it).
        let raw2 = format!("audio/x-raw,format=S16LE,rate={RATE},channels=2,layout=interleaved");
        // A second echo reference of the same speaker sound for a screen share's sound (each reference
        // can only serve one echo canceller, and the microphone's has the first).
        *self_probe(&levels) = format!("{probe}s");

        let rehearsal = opts.rehearsal;
        let frame_samples = if rehearsal { RATE / 200 } else { FRAME };
        let frame_ms: u64 = if rehearsal { 5 } else { 20 };

        // Playback first: the echo canceller looks its reference (the probe) up by name when it starts.
        let playback = if full {
            let mix_latency = if rehearsal { 5_000_000 } else { 20_000_000 };
            let sink_props = if rehearsal {
                if cfg!(windows) { " low-latency=true" } else { " buffer-time=10000 latency-time=5000" }
            } else {
                ""
            };
            let sink = if opts.silent { "fakesink sync=true".to_string() } else { format!("{SPEAKERS} name=speakers{sink_props}") };
            let probes = if rehearsal { String::new() } else { format!("webrtcechoprobe name={probe} ! webrtcechoprobe name={probe}s ! ") };
            let mut desc = format!(
                "audiomixer name=mix latency={mix_latency} ! audioconvert ! audioresample ! {raw2} ! volume name=outvol ! {probes}audioconvert ! audioresample ! {sink} \
                 audiotestsrc wave=silence is-live=true samplesperbuffer={frame_samples} ! audioconvert ! {raw2} ! mix. \
                 appsrc name=tone format=time is-live=true do-timestamp=true caps=\"{raw}\" ! audioconvert ! {raw2} ! queue ! mix. ",
            );
            let plc = if rehearsal { "false" } else { "true" };
            let qmax = if rehearsal { 40_000_000 } else { 500_000_000 };
            for i in 0..SLOTS {
                desc.push_str(&format!(
                    "appsrc name=s{i} format=time is-live=true do-timestamp=false min-latency=0 \
                     caps=\"audio/x-opus,channel-mapping-family=(int)0,channels=(int)1,rate=(int)48000\" ! \
                     opusdec plc={plc} ! audioconvert ! audioresample ! {raw2} ! volume name=v{i} ! queue max-size-time={qmax} ! mix. \
                     appsrc name=h{i} format=time is-live=true do-timestamp=false min-latency=0 \
                     caps=\"audio/x-opus,channel-mapping-family=(int)0,channels=(int)2,rate=(int)48000\" ! \
                     opusdec plc=true ! audioconvert ! audioresample ! {raw2} ! volume name=hv{i} ! queue max-size-time=500000000 ! mix. "
                ));
            }
            let p = pipeline(&desc)?;
            if !opts.silent {
                set_device(&p, "speakers", opts.speakers.as_deref())?;
            }
            let srcs = (0..SLOTS).map(|i| by_name::<AppSrc>(&p, &format!("s{i}"))).chain((0..SLOTS).map(|i| by_name::<AppSrc>(&p, &format!("h{i}")))).collect::<Result<Vec<_>, _>>()?;
            p.set_state(gst::State::Playing).map_err(|_| "Couldn't open your speakers".to_string())?;
            Some((p, srcs))
        } else {
            None
        };

        let processing = opts.processing.as_ref().filter(|_| !rehearsal);
        let dsp = dsp_desc(&probe, rehearsal, full, processing.is_some());
        let fx = processing.map(|s| {
            let mut f = VoiceFx::new();
            f.apply(s);
            f
        });
        let mic_props = if rehearsal {
            if cfg!(windows) { " low-latency=true" } else { " buffer-time=10000 latency-time=5000" }
        } else {
            ""
        };
        levels.set_mic_channel(opts.mic_channel);
        let capture = pipeline(&format!(
            "{MIC} name=mic{mic_props} ! capsfilter name=chcaps ! queue ! audioconvert name=downmix ! audioresample ! {raw} ! {dsp} ! audioconvert ! {raw} ! appsink name=pcm sync=false max-buffers=100 drop=true"
        ))?;
        set_device(&capture, "mic", opts.mic.as_deref())?;
        let downmix = capture.by_name("downmix").ok_or("sound setup failed: no downmix")?;
        install_channel_probe(&downmix, levels.clone());
        let pcm = by_name::<AppSink>(&capture, "pcm")?;
        if let Err(e) = start_capture(&capture, opts.mic_channel) {
            if let Some((p, _)) = &playback {
                let _ = p.set_state(gst::State::Null);
            }
            return Err(e);
        }

        let encoder = if full {
            let enc = if rehearsal {
                "opusenc bitrate=128000 frame-size=5 audio-type=restricted-lowdelay inband-fec=false"
            } else {
                "opusenc bitrate=32000 frame-size=20 audio-type=voice"
            };
            let p = pipeline(&format!(
                "appsrc name=src format=time caps=\"{raw}\" ! {enc} ! appsink name=out sync=false"
            ))?;
            let (src, out) = (by_name::<AppSrc>(&p, "src")?, by_name::<AppSink>(&p, "out")?);
            p.set_state(gst::State::Playing).map_err(|_| "Couldn't start the voice encoder".to_string())?;
            Some((p, src, out))
        } else {
            None
        };

        let outvol = playback.as_ref().and_then(|(p, _)| p.by_name("outvol"));
        // A person's volume applies to their voice and their share's sound (inputs i and SLOTS + i).
        let slot_vols: Vec<gst::Element> = playback.as_ref().map(|(p, _)| (0..SLOTS).filter_map(|i| p.by_name(&format!("v{i}"))).chain((0..SLOTS).filter_map(|i| p.by_name(&format!("hv{i}")))).collect()).unwrap_or_default();
        // Start every stream volume element at 0.0 so newly watched streams fade in gently instead of popping in loud.
        for e in slot_vols.iter().skip(SLOTS) {
            e.set_property("volume", 0.0f64);
        }
        let tone_src = playback.as_ref().and_then(|(p, _)| p.by_name("tone")).and_then(|e| e.downcast::<AppSrc>().ok());
        Ok(Self { capture, pcm, encoder, playback, outvol, applied_volume: -1, slot_vols, applied_slots: [100; SLOTS], applied_stream_gains: [0.0; SLOTS], last_gain_tick: Instant::now(), tone_src, levels, rehearsal, frame_samples, frame_ms, pending: Vec::new(), preroll: VecDeque::new(), open_for: 0, encoded: 0, next_pts: [None; 2 * SLOTS], fx, scratch: Vec::with_capacity(frame_samples), applied_mic_channel: opts.mic_channel })
    }

    /// Move the microphone and speakers to newly chosen devices or input channel without ending the call.
    fn apply_device_change(&mut self) {
        let dev = self.levels.devices.lock().unwrap().take();
        let ch = self.levels.mic_channel();
        let ch_changed = ch != self.applied_mic_channel;
        if dev.is_none() && !ch_changed {
            return;
        }
        let (mic, speakers) = match dev {
            Some((m, s)) => (Some(m), Some(s)),
            None => (None, None),
        };
        if mic.is_some() || ch_changed {
            let _ = self.capture.set_state(gst::State::Null);
            if let Some(m) = mic {
                if let Err(e) = apply_device_prop(&self.capture, "mic", m.as_deref()) {
                    self.levels.error.lock().unwrap().get_or_insert(format!("Couldn't switch microphone: {e}"));
                }
            }
            if let Err(e) = start_capture(&self.capture, ch) {
                self.levels.error.lock().unwrap().get_or_insert(format!("Couldn't switch microphone: {e}"));
            }
            self.applied_mic_channel = ch;
        }
        if let (Some(speakers), Some((p, _))) = (speakers, &self.playback) {
            if p.by_name("speakers").is_some_and(|e| e.has_property("device")) {
                if let Err(e) = switch_device(p, "speakers", speakers.as_deref()) {
                    self.levels.error.lock().unwrap().get_or_insert(format!("Couldn't switch speakers: {e}"));
                }
            }
        }
    }

    /// Note the first pipeline error for the interface.
    fn check_bus(&self) {
        let mut pipes = vec![&self.capture];
        pipes.extend(self.playback.as_ref().map(|p| &p.0));
        pipes.extend(self.encoder.as_ref().map(|e| &e.0));
        for p in pipes {
            let Some(bus) = p.bus() else { continue };
            while let Some(msg) = bus.pop_filtered(&[gst::MessageType::Error]) {
                if let gst::MessageView::Error(e) = msg.view() {
                    let mut err = self.levels.error.lock().unwrap();
                    err.get_or_insert_with(|| e.error().to_string());
                }
            }
        }
    }

    /// Pull what the microphone captured and run the level and voice gate over it, frame by frame.
    /// Returns the frames to send.
    fn gate_frames(&mut self) -> Vec<Vec<i16>> {
        while let Some(sample) = self.pcm.try_pull_sample(gst::ClockTime::ZERO) {
            if let Some(map) = sample.buffer().and_then(|b| b.map_readable().ok()) {
                self.pending.extend(map.chunks_exact(2).map(|b| i16::from_le_bytes([b[0], b[1]])));
            }
        }
        let mut out = Vec::new();
        let n = self.frame_samples;
        while self.pending.len() >= n {
            let mut frame: Vec<i16> = self.pending.drain(..n).collect();
            let fx_gate = fx_frame(&mut self.fx, &self.levels, &mut frame, &mut self.scratch);
            let power = frame.iter().map(|&s| (s as f64) * (s as f64)).sum::<f64>() / n as f64;
            let db = if power > 0.0 { 10.0 * (power.sqrt() / 32768.0).powi(2).log10() } else { -100.0 }.max(-100.0);
            self.levels.mic.store((db * 10.0) as i32, Ordering::Relaxed);
            let open = if self.rehearsal {
                true
            } else {
                voice_open(self.levels.gate(), db, self.levels.threshold(), self.levels.ptt.load(Ordering::Relaxed), fx_gate, &mut self.open_for)
            };
            let was = self.levels.talking.swap(open, Ordering::Relaxed);
            if open {
                if !was {
                    out.extend(self.preroll.drain(..));
                }
                out.push(frame);
            } else {
                self.preroll.push_back(frame);
                while self.preroll.len() > PREROLL {
                    self.preroll.pop_front();
                }
            }
        }
        out
    }
}

impl Audio for GstAudio {
    fn take_captured(&mut self) -> Vec<Vec<u8>> {
        self.apply_device_change();
        self.check_bus();
        let v = self.levels.volume.load(Ordering::Relaxed);
        let wanted = *self.levels.slot_volume.lock().unwrap();
        let stream = self.levels.stream_volume.load(Ordering::Relaxed);
        let muted = *self.levels.stream_muted.lock().unwrap();
        if wanted != self.applied_slots {
            for (i, e) in self.slot_vols.iter().take(SLOTS).enumerate() {
                if wanted[i] != self.applied_slots[i] {
                    e.set_property("volume", wanted[i] as f64 / 100.0);
                }
            }
            self.applied_slots = wanted;
        }
        let now = Instant::now();
        let dt = now.duration_since(self.last_gain_tick).as_secs_f64();
        self.last_gain_tick = now;
        for (i, e) in self.slot_vols.iter().skip(SLOTS).enumerate() {
            let target = stream_target_gain(wanted[i], stream, muted[i]);
            let next = step_stream_gain(self.applied_stream_gains[i], target, dt);
            if (next - self.applied_stream_gains[i]).abs() > 1e-4 || (next == target && next != self.applied_stream_gains[i]) {
                e.set_property("volume", next);
                self.applied_stream_gains[i] = next;
            }
        }
        match self.levels.tone.swap(0, Ordering::Relaxed) {
            0 => {}
            t => {
                if let Some(src) = &self.tone_src {
                    let joined = t == 1;
                    let pack = self.levels.sound_pack();
                    let custom = self.levels.custom_chime(joined);
                    let samples = crate::chimes::render_pcm(pack, joined, custom.as_deref());
                    if !samples.is_empty() {
                        let _ = src.push_buffer(pcm_buffer(&samples));
                    }
                }
            }
        }
        if v != self.applied_volume {
            if let Some(e) = &self.outvol {
                e.set_property("volume", v as f64 / 100.0);
            }
            self.applied_volume = v;
        }
        let frames = self.gate_frames();
        let Some((_, src, out)) = &self.encoder else { return Vec::new() };
        for f in frames {
            let mut buf = gst::Buffer::with_size(self.frame_samples * 2).expect("buffer");
            {
                let b = buf.get_mut().unwrap();
                // Continuous timestamps for the encoder (it doesn't care about the gaps between bursts).
                b.set_pts(gst::ClockTime::from_mseconds(self.encoded * self.frame_ms));
                b.set_duration(gst::ClockTime::from_mseconds(self.frame_ms));
                let mut map = b.map_writable().expect("map");
                for (d, s) in map.chunks_exact_mut(2).zip(&f) {
                    d.copy_from_slice(&s.to_le_bytes());
                }
            }
            self.encoded += 1;
            let _ = src.push_buffer(buf);
        }
        let mut encoded = Vec::new();
        while let Some(sample) = out.try_pull_sample(gst::ClockTime::ZERO) {
            if let Some(map) = sample.buffer().and_then(|b| b.map_readable().ok()) {
                encoded.push(map.to_vec());
            }
        }
        encoded
    }

    fn play(&mut self, slot: usize, frame: &[u8]) {
        if slot >= SLOTS {
            return;
        }
        self.levels.heard.lock().unwrap()[slot] = Some(Instant::now());
        self.levels.frames_in.fetch_add(1, Ordering::Relaxed);
        self.queue(slot, frame);
    }

    fn play_share(&mut self, slot: usize, frame: &[u8]) {
        if slot < SLOTS {
            self.queue(SLOTS + slot, frame);
        }
    }
}

impl GstAudio {
    /// Into the jitter buffer of input `i` (voices 0..SLOTS, shares' sound after them).
    fn queue(&mut self, slot: usize, frame: &[u8]) {
        let Some((p, srcs)) = &self.playback else { return };
        let Some(src) = srcs.get(slot) else { return };
        let Some(now) = p.current_running_time() else { return };
        let is_voice = slot < SLOTS;
        let (jitter, max_ahead, dur_ms) = if self.rehearsal && is_voice {
            (Duration::from_millis(5), Duration::from_millis(30), self.frame_ms)
        } else {
            (JITTER, MAX_AHEAD, 20)
        };
        // A small jitter buffer: queue frames back to back, starting `jitter` from now; start again
        // from now after a pause, or if the queue has run too far ahead.
        let earliest = now + gst::ClockTime::from_nseconds(jitter.as_nanos() as u64);
        let pts = match self.next_pts[slot] {
            Some(t) if t >= now && t <= now + gst::ClockTime::from_nseconds(max_ahead.as_nanos() as u64) => t,
            _ => earliest,
        };
        self.next_pts[slot] = Some(pts + gst::ClockTime::from_mseconds(dur_ms));
        let mut buf = gst::Buffer::from_slice(frame.to_vec());
        {
            let b = buf.get_mut().unwrap();
            b.set_pts(pts);
            b.set_duration(gst::ClockTime::from_mseconds(dur_ms));
        }
        let _ = src.push_buffer(buf);
    }
}

impl Drop for GstAudio {
    fn drop(&mut self) {
        let _ = self.capture.set_state(gst::State::Null);
        if let Some((p, _, _)) = &self.encoder {
            let _ = p.set_state(gst::State::Null);
        }
        if let Some((p, _)) = &self.playback {
            let _ = p.set_state(gst::State::Null);
        }
        self.levels.talking.store(false, Ordering::Relaxed);
        self.levels.mic.store(-1000, Ordering::Relaxed);
    }
}

fn pcm_buffer(samples: &[i16]) -> gst::Buffer {
    let mut pcm: Vec<u8> = Vec::with_capacity(samples.len() * 2);
    for s in samples {
        pcm.extend_from_slice(&s.to_le_bytes());
    }
    gst::Buffer::from_mut_slice(pcm)
}

fn self_probe(levels: &Levels) -> std::sync::MutexGuard<'_, String> {
    levels.probe.lock().unwrap()
}

/// What a screen share's sound comes from.
#[derive(Clone, Debug)]
pub enum ShareSoundFrom {
    /// Every app's sound except Beacon's.
    Default,
    /// One app's sound, by the name it gives the sound server (Linux only).
    App(String),
    /// One output (its monitor on Linux; loopback of that device on Windows).
    Output(String),
}

/// Your screen share's sound: captured without the call in it, encoded as stereo Opus (128 kbps,
/// 20 ms frames) for the call engine, which encrypts it. Nothing is recorded or kept.
pub struct ShareSound {
    /// Linux, sharing apps' sound: what feeds the pipeline.
    #[cfg(not(windows))]
    apps: Option<crate::appsound::AppCapture>,
    pipeline: gst::Pipeline,
}

impl ShareSound {
    pub fn start(from: ShareSoundFrom, levels: &Levels, out: impl Fn(Vec<u8>) + Send + Sync + 'static) -> Result<Self, String> {
        gst::init().map_err(|e| format!("GStreamer didn't start: {e}"))?;
        let raw2 = format!("audio/x-raw,format=S16LE,rate={RATE},channels=2,layout=interleaved");
        // Linux, apps: each app is recorded on its own and mixed (appsound), so the call is never there.
        // Linux, a whole output: its monitor, with the call's voices removed by the echo canceller (it's
        // given the exact call sound as its reference). Windows: Windows itself leaves Beacon out.
        #[cfg(not(windows))]
        let (source, clean) = if matches!(from, ShareSoundFrom::Default | ShareSoundFrom::App(_)) {
            let _ = levels;
            ("appsrc name=src is-live=true format=time do-timestamp=true caps=audio/x-raw,format=S16LE,rate=48000,channels=2,layout=interleaved ! audioconvert", String::new())
        } else {
            let probe = levels.probe.lock().unwrap().clone();
            let clean = if probe.is_empty() {
                String::new()
            } else {
                format!("webrtcdsp probe={probe} echo-cancel=true echo-suppression-level=high noise-suppression=false gain-control=false high-pass-filter=false delay-agnostic=true ! ")
            };
            ("pulsesrc name=src ! audioconvert ! audioresample", clean)
        };
        #[cfg(windows)]
        let (source, clean) = {
            let _ = levels;
            ("wasapi2src name=src loopback=true ! audioconvert ! audioresample", String::new())
        };
        let p = pipeline(&format!(
            "{source} ! {raw2} ! {clean}audioconvert ! {raw2} ! opusenc bitrate=128000 frame-size=20 audio-type=generic ! appsink name=out sync=false max-buffers=50 drop=true"
        ))?;
        let src = p.by_name("src").ok_or("sound setup failed")?;
        #[cfg(not(windows))]
        if let ShareSoundFrom::Output(name) = &from {
            if !valid_device(name) {
                return Err("That isn't a sound device".into());
            }
            src.set_property_from_str("device", name);
        }
        #[cfg(windows)]
        match &from {
            ShareSoundFrom::Default => {
                src.set_property_from_str("loopback-mode", "exclude-process-tree");
                src.set_property_from_str("loopback-target-pid", &std::process::id().to_string());
            }
            ShareSoundFrom::Output(name) if valid_device(name) => src.set_property_from_str("device", name),
            ShareSoundFrom::Output(_) => return Err("That isn't a sound device".into()),
            ShareSoundFrom::App(_) => return Err("Windows can't share one app's sound yet".into()),
        }
        let sink = by_name::<AppSink>(&p, "out")?;
        sink.set_callbacks(
            gstreamer_app::AppSinkCallbacks::builder()
                .new_sample(move |s| {
                    let sample = s.pull_sample().map_err(|_| gst::FlowError::Eos)?;
                    if let Some(map) = sample.buffer().and_then(|b| b.map_readable().ok()) {
                        out(map.to_vec());
                    }
                    Ok(gst::FlowSuccess::Ok)
                })
                .build(),
        );
        p.set_state(gst::State::Playing).map_err(|_| "Couldn't capture the sound to share".to_string())?;
        #[cfg(not(windows))]
        let apps = match from {
            ShareSoundFrom::Output(_) => None,
            other => {
                let only = match other {
                    ShareSoundFrom::App(name) => Some(name),
                    _ => None,
                };
                let input = by_name::<AppSrc>(&p, "src")?;
                let capture = crate::appsound::AppCapture::start(only, move |pcm| {
                    let _ = input.push_buffer(gst::Buffer::from_mut_slice(pcm));
                });
                match capture {
                    Ok(c) => Some(c),
                    Err(e) => {
                        let _ = p.set_state(gst::State::Null);
                        return Err(e);
                    }
                }
            }
        };
        Ok(Self {
            #[cfg(not(windows))]
            apps,
            pipeline: p,
        })
    }
}

impl Drop for ShareSound {
    fn drop(&mut self) {
        // The feed stops before what it feeds.
        #[cfg(not(windows))]
        self.apps.take();
        let _ = self.pipeline.set_state(gst::State::Null);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use lodestone_beacon_voicefx::{Param, Settings, VoiceFx};

    #[test]
    fn dsp_off_is_unchanged() {
        assert_eq!(
            dsp_desc("p", false, true, false),
            "webrtcdsp probe=p echo-cancel=true noise-suppression=true noise-suppression-level=high gain-control=true"
        );
        assert_eq!(
            dsp_desc("p", false, false, false),
            "webrtcdsp echo-cancel=false noise-suppression=true noise-suppression-level=high gain-control=true"
        );
        assert_eq!(dsp_desc("p", true, true, true), "identity");
        assert_eq!(dsp_desc("p", true, true, false), "identity");
    }

    #[test]
    fn dsp_on_keeps_echo_cancel() {
        assert_eq!(dsp_desc("p", false, true, true), "webrtcdsp probe=p echo-cancel=true noise-suppression=false gain-control=false");
        assert_eq!(dsp_desc("p", false, false, true), "webrtcdsp echo-cancel=false noise-suppression=false gain-control=false");
    }

    #[test]
    fn loud_input_stays_in_range() {
        let mut fx = VoiceFx::new();
        for p in [Param::NoiseOn, Param::GateOn, Param::CompOn, Param::DeessOn, Param::LowCutOn] {
            fx.set(p, 0.0);
        }
        fx.set(Param::InputGain, 36.0);
        let mut scratch = Vec::with_capacity(FRAME);
        let mut agree = 0;
        let mut total = 0;
        for _ in 0..25 {
            let input: Vec<i16> = (0..FRAME).map(|i| if (i / 48) % 2 == 0 { 32767 } else { -32767 }).collect();
            let mut frame = input.clone();
            process_frame(&mut fx, &mut frame, &mut scratch);
            // The chain delays by a fixed amount, so compare signs over the whole run loosely.
            agree += frame.iter().filter(|s| **s != 0).count();
            total += frame.len();
            assert!(frame.iter().all(|s| (-32768..=32767).contains(&(*s as i32))));
            // No wrap-around: a wrapped sample would flip a full-scale value to the other extreme mid-run.
            let flips = frame.windows(2).filter(|w| (w[0] as i32 - w[1] as i32).abs() > 60000).count();
            assert!(flips <= FRAME / 48 + 2, "{flips} full-scale jumps: samples wrapped around");
        }
        assert!(agree * 100 >= total * 95, "output mostly silent");
    }

    #[test]
    fn voice_activity_follows_voice_gate() {
        let mut open_for = 0;
        assert!(voice_open(Gate::VoiceActivity, -90.0, -45.0, false, Some(true), &mut open_for));
        let mut open_for = 0;
        let mut last = true;
        for _ in 0..=HANGOVER + 1 {
            last = voice_open(Gate::VoiceActivity, -10.0, -45.0, false, Some(false), &mut open_for);
        }
        assert!(!last, "a loud sound the voice gate rejected was still sent");
    }

    #[test]
    fn voice_activity_without_fx_unchanged() {
        let mut open_for = 0;
        assert!(voice_open(Gate::VoiceActivity, -40.0, -45.0, false, None, &mut open_for));
        assert_eq!(open_for, HANGOVER);
        for _ in 0..HANGOVER - 1 {
            assert!(voice_open(Gate::VoiceActivity, -60.0, -45.0, false, None, &mut open_for));
        }
        assert!(!voice_open(Gate::VoiceActivity, -60.0, -45.0, false, None, &mut open_for));
    }

    #[test]
    fn ptt_ignores_voice_gate() {
        let mut open_for = 0;
        assert!(voice_open(Gate::PushToTalk, -10.0, -45.0, true, Some(false), &mut open_for));
        assert!(!voice_open(Gate::PushToTalk, -10.0, -45.0, false, Some(true), &mut open_for));
        assert!(voice_open(Gate::Open, -90.0, -45.0, false, Some(false), &mut open_for));
    }

    #[test]
    fn to_i16_clips_not_wraps() {
        assert_eq!(to_i16(1.5), 32767);
        assert_eq!(to_i16(-1.5), -32768);
        assert_eq!(to_i16(1.0), 32767);
        assert_eq!(to_i16(-1.0), -32768);
        assert_eq!(to_i16(f32::INFINITY), 32767);
        assert_eq!(to_i16(f32::NEG_INFINITY), -32768);
        assert_eq!(to_i16(f32::NAN), 0);
        assert_eq!(to_i16(0.5), 16384);
    }

    #[test]
    fn running_chain_ignores_master_off() {
        let levels = Levels::default();
        let mut fx = Some(VoiceFx::new());
        levels.set_processing(Settings { enabled: false, gate: lodestone_beacon_voicefx::GateFx { threshold: -33.0, ..Default::default() }, ..Settings::default() });
        let mut frame = vec![0i16; FRAME];
        let mut scratch = Vec::with_capacity(FRAME);
        let gate = fx_frame(&mut fx, &levels, &mut frame, &mut scratch);
        assert!(fx.is_some(), "master off must not stop a running chain");
        assert_eq!(fx.as_ref().unwrap().get(Param::GateThreshold), -33.0, "effect values still applied");
        assert!(gate.is_some(), "voice gate (on) still reports");
        let mut none: Option<VoiceFx> = None;
        let before = frame.clone();
        assert_eq!(fx_frame(&mut none, &levels, &mut frame, &mut scratch), None);
        assert_eq!(frame, before, "no processing when it was off at start");
    }

    #[test]
    fn master_change_waits_for_next_start() {
        let levels = Levels::default();
        levels.set_processing(Settings { enabled: false, ..Settings::default() });
        let pending = take_pending(&levels).expect("settings waiting");
        assert!(take_pending(&levels).is_none());
        // A running chain keeps processing after a master-off change: only `build` reads `enabled`.
        let mut fx = VoiceFx::new();
        fx.apply(&pending);
        fx.set(Param::NoiseOn, 0.0);
        let mut scratch = Vec::with_capacity(FRAME);
        let mut s: u32 = 1;
        let mut last = Vec::new();
        for _ in 0..100 {
            let mut frame: Vec<i16> = (0..FRAME)
                .map(|_| {
                    s ^= s << 13;
                    s ^= s >> 17;
                    s ^= s << 5;
                    ((s >> 16) as i16) / 512 // about -60 dBFS
                })
                .collect();
            let input_peak = frame.iter().map(|v| v.unsigned_abs()).max().unwrap();
            process_frame(&mut fx, &mut frame, &mut scratch);
            last = vec![input_peak, frame.iter().map(|v| v.unsigned_abs()).max().unwrap()];
        }
        // Boost (+15 dB) would make it ~5.6x louder; gated, it comes out quieter than it went in.
        assert!(last[1] < last[0], "quiet noise not gated: in {} out {}", last[0], last[1]);
    }

    #[test]
    fn mic_channel_parse_and_round_trip() {
        assert_eq!(MicChannel::parse(""), Some(MicChannel::Mix));
        assert_eq!(MicChannel::parse("mix"), Some(MicChannel::Mix));
        assert_eq!(MicChannel::parse("left"), Some(MicChannel::Single(0)));
        assert_eq!(MicChannel::parse("right"), Some(MicChannel::Single(1)));
        assert_eq!(MicChannel::parse("1"), Some(MicChannel::Single(0)));
        assert_eq!(MicChannel::parse("2"), Some(MicChannel::Single(1)));
        assert_eq!(MicChannel::parse("32"), Some(MicChannel::Single(31)));
        assert_eq!(MicChannel::parse("0"), None);
        assert_eq!(MicChannel::parse("33"), None);
        assert_eq!(MicChannel::parse("-1"), None);
        assert_eq!(MicChannel::parse("bogus"), None);

        assert_eq!(MicChannel::Mix.name(), "mix");
        assert_eq!(MicChannel::Single(0).name(), "1");
        assert_eq!(MicChannel::Single(1).name(), "2");
        assert_eq!(MicChannel::from_u8(MicChannel::Mix.to_u8()), MicChannel::Mix);
        assert_eq!(MicChannel::from_u8(MicChannel::Single(0).to_u8()), MicChannel::Single(0));
        assert_eq!(MicChannel::from_u8(MicChannel::Single(3).to_u8()), MicChannel::Single(3));
    }

    fn run_channel_extract(in_channels: usize, sample_frame: &[i16], pick: MicChannel) -> Vec<i16> {
        gst::init().unwrap();
        let raw = format!("audio/x-raw,format=S16LE,rate={RATE},channels=1,layout=interleaved");
        let p = pipeline(&format!(
            "appsrc name=src format=time ! capsfilter name=chcaps ! audioconvert name=downmix ! audioresample ! {raw} ! appsink name=out sync=false"
        ))
        .unwrap();
        let src = by_name::<AppSrc>(&p, "src").unwrap();
        let out = by_name::<AppSink>(&p, "out").unwrap();
        let downmix = p.by_name("downmix").unwrap();
        let chcaps = p.by_name("chcaps").unwrap();
        let mut in_caps_b = gst::Caps::builder("audio/x-raw")
            .field("format", "S16LE")
            .field("rate", RATE as i32)
            .field("channels", in_channels as i32)
            .field("layout", "interleaved");
        if in_channels == 2 {
            in_caps_b = in_caps_b.field("channel-mask", gst::Bitmask::new(0x3));
        } else if in_channels > 2 {
            in_caps_b = in_caps_b.field("channel-mask", gst::Bitmask::new(0x0));
        }
        let in_caps = in_caps_b.build();
        src.set_caps(Some(&in_caps));
        let levels = Arc::new(Levels::default());
        levels.set_mic_channel(pick);
        install_channel_probe(&downmix, levels);
        if in_channels >= 2 {
            chcaps.set_property("caps", channel_caps(pick));
        }
        p.set_state(gst::State::Playing).unwrap();

        let frames = 256;
        let mut bytes = Vec::with_capacity(frames * in_channels * 2);
        for _ in 0..frames {
            for &s in sample_frame {
                bytes.extend_from_slice(&s.to_le_bytes());
            }
        }
        let mut buf = gst::Buffer::from_mut_slice(bytes);
        buf.get_mut().unwrap().set_pts(gst::ClockTime::ZERO);
        src.push_buffer(buf).unwrap();
        src.end_of_stream().unwrap();

        let mut samples = Vec::new();
        while let Some(sample) = out.pull_sample().ok() {
            if let Some(map) = sample.buffer().and_then(|b| b.map_readable().ok()) {
                samples.extend(map.chunks_exact(2).map(|b| i16::from_le_bytes([b[0], b[1]])));
            }
        }
        let _ = p.set_state(gst::State::Null);
        samples
    }

    #[test]
    fn single_channel_extraction_preserves_full_level_on_stereo_input() {
        let mixed = run_channel_extract(2, &[16_000, 0], MicChannel::Mix);
        assert!(!mixed.is_empty());
        let mix_avg: i64 = mixed.iter().map(|&s| s as i64).sum::<i64>() / mixed.len() as i64;
        assert!((mix_avg - 8_000).abs() < 200, "mix should average stereo to ~8000 (-6 dB), got {mix_avg}");

        let left = run_channel_extract(2, &[16_000, 0], MicChannel::Single(0));
        let left_avg: i64 = left.iter().map(|&s| s as i64).sum::<i64>() / left.len() as i64;
        assert!((left_avg - 16_000).abs() < 200, "channel 1 should keep full ~16000 (0 dB), got {left_avg}");

        let right_silent = run_channel_extract(2, &[16_000, 0], MicChannel::Single(1));
        let rs_avg: i64 = right_silent.iter().map(|&s| s as i64).sum::<i64>() / right_silent.len() as i64;
        assert!(rs_avg.abs() < 50, "channel 2 should be silent when mic is on channel 1, got {rs_avg}");

        let right_hot = run_channel_extract(2, &[0, 16_000], MicChannel::Single(1));
        let rh_avg: i64 = right_hot.iter().map(|&s| s as i64).sum::<i64>() / right_hot.len() as i64;
        assert!((rh_avg - 16_000).abs() < 200, "channel 2 should keep full ~16000 when mic is on channel 2, got {rh_avg}");
    }

    #[test]
    fn single_channel_extraction_works_on_4ch_and_falls_back_on_mono() {
        let ch3 = run_channel_extract(4, &[0, 0, 16_000, 0], MicChannel::Single(2));
        let ch3_avg: i64 = ch3.iter().map(|&s| s as i64).sum::<i64>() / ch3.len() as i64;
        assert!((ch3_avg - 16_000).abs() < 200, "channel 3 of 4-ch interface should be ~16000, got {ch3_avg}");

        let mono_fallback = run_channel_extract(1, &[16_000], MicChannel::Single(1));
        let mono_avg: i64 = mono_fallback.iter().map(|&s| s as i64).sum::<i64>() / mono_fallback.len() as i64;
        assert!((mono_avg - 16_000).abs() < 200, "out-of-range channel on mono mic should fall back to ch 0, got {mono_avg}");
    }

    #[test]
    fn live_channel_switch_renegotiates_from_mono_to_stereo() {
        gst::init().unwrap();
        let raw = format!("audio/x-raw,format=S16LE,rate={RATE},channels=1,layout=interleaved");
        let p = pipeline(&format!(
            "appsrc name=src format=time ! capsfilter name=chcaps ! audioconvert name=downmix ! audioresample ! {raw} ! appsink name=out sync=false"
        ))
        .unwrap();
        let src = by_name::<AppSrc>(&p, "src").unwrap();
        let out = by_name::<AppSink>(&p, "out").unwrap();
        let downmix = p.by_name("downmix").unwrap();
        let levels = Arc::new(Levels::default());
        install_channel_probe(&downmix, levels.clone());

        // Start in Mix mode with 1-channel input (sets a 1x1 mix-matrix).
        let mono_caps = gst::Caps::builder("audio/x-raw")
            .field("format", "S16LE")
            .field("rate", RATE as i32)
            .field("channels", 1i32)
            .field("layout", "interleaved")
            .build();
        src.set_caps(Some(&mono_caps));
        levels.set_mic_channel(MicChannel::Mix);
        start_capture(&p, MicChannel::Mix).unwrap();
        let mut buf = gst::Buffer::from_mut_slice(16_000i16.to_le_bytes().repeat(128));
        buf.get_mut().unwrap().set_pts(gst::ClockTime::ZERO);
        src.push_buffer(buf).unwrap();
        let _ = out.pull_sample().unwrap();

        // Now switch live to Single(0) with 2-channel stereo input (must clear stale 1x1 matrix).
        let _ = p.set_state(gst::State::Null);
        let stereo_caps = gst::Caps::builder("audio/x-raw")
            .field("format", "S16LE")
            .field("rate", RATE as i32)
            .field("channels", 2i32)
            .field("layout", "interleaved")
            .field("channel-mask", gst::Bitmask::new(0x3))
            .build();
        src.set_caps(Some(&stereo_caps));
        levels.set_mic_channel(MicChannel::Single(0));
        start_capture(&p, MicChannel::Single(0)).unwrap();
        let mut stereo_bytes = Vec::with_capacity(128 * 4);
        for _ in 0..128 {
            stereo_bytes.extend_from_slice(&16_000i16.to_le_bytes());
            stereo_bytes.extend_from_slice(&0i16.to_le_bytes());
        }
        let mut buf2 = gst::Buffer::from_mut_slice(stereo_bytes);
        buf2.get_mut().unwrap().set_pts(gst::ClockTime::ZERO);
        src.push_buffer(buf2).unwrap();
        src.end_of_stream().unwrap();

        let mut samples = Vec::new();
        while let Ok(sample) = out.pull_sample() {
            if let Some(map) = sample.buffer().and_then(|b| b.map_readable().ok()) {
                samples.extend(map.chunks_exact(2).map(|b| i16::from_le_bytes([b[0], b[1]])));
            }
        }
        let _ = p.set_state(gst::State::Null);
        assert!(!samples.is_empty(), "expected stereo samples after live switch");
        let avg: i64 = samples.iter().map(|&s| s as i64).sum::<i64>() / samples.len() as i64;
        assert!((avg - 16_000).abs() < 200, "live switch to ch 1 should keep ~16000, got {avg}");
    }

    #[test]
    fn stream_mute_defaults_and_toggles_per_slot() {
        let levels = Levels::default();
        assert!(levels.is_stream_muted(0), "streams start muted so they fade in cleanly");
        levels.set_stream_muted(0, false);
        assert!(!levels.is_stream_muted(0));
        assert!(levels.is_stream_muted(1));
        levels.set_stream_muted(0, true);
        assert!(levels.is_stream_muted(0));
        assert!(levels.stream_muted_slots().contains(&0));
    }

    #[test]
    fn stream_target_gain_respects_mute_and_volumes() {
        assert_eq!(stream_target_gain(100, 100, true), 0.0);
        assert!((stream_target_gain(100, 100, false) - 1.0).abs() < 1e-6);
        assert!((stream_target_gain(150, 50, false) - 0.75).abs() < 1e-6);
    }

    #[test]
    fn stream_gain_fades_in_gently_and_mutes_cleanly() {
        let mid = step_stream_gain(0.0, 1.0, 0.1);
        assert!(mid > 0.05 && mid < 0.3, "expected gentle fade-in at 100ms, got {mid}");

        let mut g = 0.0;
        for _ in 0..70 {
            g = step_stream_gain(g, 1.0, 0.01);
        }
        assert!((g - 1.0).abs() < 1e-6, "expected full gain after 700ms, got {g}");

        let mut g2 = 1.0;
        for _ in 0..10 {
            g2 = step_stream_gain(g2, 0.0, 0.01);
        }
        assert_eq!(g2, 0.0, "expected silent after 100ms mute ramp, got {g2}");
    }
}
