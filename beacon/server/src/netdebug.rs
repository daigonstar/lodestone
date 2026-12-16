//! Network debug recorder for the voice/call relay, switched on by the server admin.
//!
//! Call-app messages (games, Cards, watch-together) are end-to-end encrypted, so the relay can only
//! record traffic: how many data messages each device sent and received, their sizes, how many the
//! relay had to hold back or drop because a connection's send buffer was full, and how long each turn of
//! the relay loop took. That is enough to see lag and lost messages without any message contents.
//!
//! Devices and channels appear as short pseudonymous tags (a hash), never as usernames, keys or tokens.
//! Recording stops by itself after `MAX_RECORDING`, and only the last `MAX_LINES` lines are kept, in
//! memory: nothing is written to disk.

use std::collections::{HashMap, VecDeque};
use std::hash::{Hash, Hasher};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

/// A recording switches itself off after this long, so a forgotten switch doesn't keep recording.
pub const MAX_RECORDING: Duration = Duration::from_secs(30 * 60);
/// Most lines kept (the oldest go first).
pub const MAX_LINES: usize = 50_000;
/// How often per-device totals are written out while recording.
const SUMMARY_EVERY: Duration = Duration::from_secs(1);

#[derive(Default, Clone)]
struct Counters {
    in_msgs: u64,
    in_bytes: u64,
    in_max: usize,
    out_msgs: u64,
    out_bytes: u64,
    held: u64,
    dropped: u64,
    queued_max: usize,
    media_in: u64,
}

#[derive(Default)]
struct Inner {
    started: Option<Instant>,
    started_wall: u64,
    lines: VecDeque<String>,
    counters: HashMap<(String, String), Counters>,
    last_summary: Option<Instant>,
    loops: u64,
    loop_max_us: u128,
    loop_total_us: u128,
}

#[derive(Default)]
pub struct NetDebug {
    on: AtomicBool,
    inner: Mutex<Inner>,
}

/// A short, stable, pseudonymous tag for a device or channel id.
pub fn tag(prefix: &str, id: &str) -> String {
    let mut h = std::collections::hash_map::DefaultHasher::new();
    id.hash(&mut h);
    format!("{prefix}#{:08x}", h.finish() as u32)
}

fn wall_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

impl NetDebug {
    /// Recording right now (cheap: checked on every relay turn).
    pub fn on(&self) -> bool {
        self.on.load(Ordering::Relaxed)
    }

    pub fn set(&self, on: bool) {
        let mut g = self.inner.lock().unwrap();
        if on && !self.on() {
            g.started = Some(Instant::now());
            g.started_wall = wall_ms();
            g.counters.clear();
            g.loops = 0;
            g.loop_max_us = 0;
            g.loop_total_us = 0;
            g.last_summary = Some(Instant::now());
            push(&mut g, format!("{} START recording (stops by itself after {} min)", wall_ms(), MAX_RECORDING.as_secs() / 60));
        } else if !on && self.on() {
            flush(&mut g);
            push(&mut g, format!("{} STOP recording", wall_ms()));
            g.started = None;
        }
        self.on.store(on, Ordering::Relaxed);
    }

    pub fn status(&self) -> serde_json::Value {
        let g = self.inner.lock().unwrap();
        serde_json::json!({
            "on": self.on(),
            "started_ms": if self.on() { Some(g.started_wall) } else { None },
            "seconds_left": g.started.filter(|_| self.on()).map(|s| MAX_RECORDING.saturating_sub(s.elapsed()).as_secs()),
            "lines": g.lines.len(),
            "max_minutes": MAX_RECORDING.as_secs() / 60,
        })
    }

    pub fn log_text(&self) -> String {
        let g = self.inner.lock().unwrap();
        let mut out = String::from(
            "# Lodestone Beacon server network log\n\
             # Times are Unix milliseconds. dev#/ch# are pseudonymous tags, not usernames.\n\
             # SUMMARY lines are per device per second: in = data messages the relay got from the device,\n\
             # out = messages it passed on to the device, held = waited because the device's send buffer\n\
             # was full, dropped = given up on, qmax = most messages waiting for it, media = audio/video packets.\n\
             # LOOP lines: relay loop turns per second and the slowest turn (a slow relay delays everyone).\n",
        );
        for l in &g.lines {
            out.push_str(l);
            out.push('\n');
        }
        out
    }

    pub fn clear(&self) {
        self.inner.lock().unwrap().lines.clear();
    }

    /// An event worth a line of its own (someone joined/left a call, a connection broke).
    pub fn event(&self, what: &str, channel: &str, device: &str) {
        if !self.on() {
            return;
        }
        let mut g = self.inner.lock().unwrap();
        push(&mut g, format!("{} EVENT {what} {} {}", wall_ms(), tag("ch", channel), tag("dev", device)));
    }

    pub fn data_in(&self, channel: &str, device: &str, len: usize) {
        self.with(channel, device, |c| {
            c.in_msgs += 1;
            c.in_bytes += len as u64;
            c.in_max = c.in_max.max(len);
        });
    }

    pub fn data_out(&self, channel: &str, device: &str, len: usize) {
        self.with(channel, device, |c| {
            c.out_msgs += 1;
            c.out_bytes += len as u64;
        });
    }

    pub fn held(&self, channel: &str, device: &str, queued: usize) {
        self.with(channel, device, |c| {
            c.held += 1;
            c.queued_max = c.queued_max.max(queued);
        });
    }

    pub fn dropped(&self, channel: &str, device: &str) {
        self.with(channel, device, |c| c.dropped += 1);
    }

    pub fn media_in(&self, channel: &str, device: &str) {
        self.with(channel, device, |c| c.media_in += 1);
    }

    /// Called once per relay loop turn with how long it took; writes the per-second summaries.
    pub fn loop_turn(&self, took: Duration) {
        if !self.on() {
            return;
        }
        let mut g = self.inner.lock().unwrap();
        g.loops += 1;
        let us = took.as_micros();
        g.loop_total_us += us;
        g.loop_max_us = g.loop_max_us.max(us);
        let due = g.last_summary.map(|t| t.elapsed() >= SUMMARY_EVERY).unwrap_or(true);
        let expired = g.started.map(|s| s.elapsed() >= MAX_RECORDING).unwrap_or(false);
        if due {
            flush(&mut g);
        }
        if expired {
            push(&mut g, format!("{} STOP recording (time limit reached)", wall_ms()));
            g.started = None;
            drop(g);
            self.on.store(false, Ordering::Relaxed);
        }
    }

    fn with(&self, channel: &str, device: &str, f: impl FnOnce(&mut Counters)) {
        if !self.on() {
            return;
        }
        let mut g = self.inner.lock().unwrap();
        f(g.counters.entry((channel.to_string(), device.to_string())).or_default());
    }
}

fn push(g: &mut Inner, line: String) {
    if g.lines.len() >= MAX_LINES {
        g.lines.pop_front();
    }
    g.lines.push_back(line);
}

fn flush(g: &mut Inner) {
    let now = wall_ms();
    let counters: Vec<_> = g.counters.drain().collect();
    let mut rows: Vec<_> = counters.into_iter().filter(|(_, c)| c.in_msgs + c.out_msgs + c.held + c.dropped + c.media_in > 0).collect();
    rows.sort_by(|a, b| a.0.cmp(&b.0));
    for ((ch, dev), c) in rows {
        push(
            g,
            format!(
                "{now} SUMMARY {} {} in={} in_bytes={} in_max={} out={} out_bytes={} held={} dropped={} qmax={} media={}",
                tag("ch", &ch),
                tag("dev", &dev),
                c.in_msgs,
                c.in_bytes,
                c.in_max,
                c.out_msgs,
                c.out_bytes,
                c.held,
                c.dropped,
                c.queued_max,
                c.media_in
            ),
        );
    }
    if g.loops > 0 {
        let avg = g.loop_total_us / g.loops as u128;
        let line = format!("{now} LOOP turns={} avg_us={avg} max_us={}", g.loops, g.loop_max_us);
        push(g, line);
    }
    g.loops = 0;
    g.loop_max_us = 0;
    g.loop_total_us = 0;
    g.last_summary = Some(Instant::now());
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn records_only_while_on_and_uses_tags() {
        let d = NetDebug::default();
        d.data_in("chan-secret", "device-secret", 100);
        d.set(true);
        d.data_in("chan-secret", "device-secret", 100);
        d.data_out("chan-secret", "device-secret", 40);
        d.held("chan-secret", "device-secret", 3);
        d.dropped("chan-secret", "device-secret");
        d.set(false);
        let log = d.log_text();
        assert!(log.contains("START recording"));
        assert!(log.contains("in=1 in_bytes=100"), "{log}");
        assert!(log.contains("out=1 out_bytes=40 held=1 dropped=1 qmax=3"), "{log}");
        assert!(!log.contains("secret"), "ids must not appear in the log: {log}");
        assert!(!d.on());
    }

    #[test]
    fn keeps_a_bounded_number_of_lines() {
        let d = NetDebug::default();
        d.set(true);
        for i in 0..(MAX_LINES + 10) {
            d.event("join", "c", &i.to_string());
        }
        assert_eq!(d.inner.lock().unwrap().lines.len(), MAX_LINES);
    }
}
