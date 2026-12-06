//! Plug-ins: separate programs that show their interface inside Lodestone (see beacon/PLUGIN.md).
//! There are two kinds:
//! - embedded (Lodestone Beacon): its own program whose page shows inside Lodestone, over the bridge below.
//! - companion (Kiln): a separate app with its own window that Lodestone talks to through its
//!   command line. Lodestone gives a companion nothing (no bridge, no permissions); the plug-in only
//!   decides whether Lodestone uses the app (tags, Play modded, "Set up mods"). See docs/plugin-api-notes.md.
//!
//! A plug-in runs as its own program (normally its own Flatpak, with its own sandbox and data). Lodestone
//! talks to it only over its standard input and output, and answers only the requests you approved.
//! It never hands a plug-in sign-in data, keys, cookies, file paths, or the ability to run programs.

#[cfg(not(windows))]
use crate::host;
use crate::settings;
use serde::Serialize;
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

pub const BEACON: &str = "beacon";
pub const KILN: &str = "kiln";
#[cfg(not(windows))]
const BEACON_FLATPAK: &str = "io.github.daigonstar.Lodestone.Beacon";

/// What each permission means, in the words Lodestone shows when asking.
pub fn describe(p: &str) -> Option<&'static str> {
    match p {
        "friends:read" => Some("See your Steam and Epic friends list: names, avatars and whether they're online"),
        "chat:open" => Some("Open a friend's Steam chat with an invite ready to paste (it never sends anything itself)"),
        "game:read" => Some("See the name of the game you're playing from Lodestone, to show your friends in Beacon (end-to-end encrypted)"),
        "game:launch" => Some("Launch an emulator game from Lodestone when you start Play Together in Beacon"),
        "spotify:read" => Some("See what song you're playing in Spotify on this PC, to show your friends in Beacon (end-to-end encrypted)"),
        "spotify:open" => Some("Open a Spotify track when you click Listen along in Beacon"),
        "input:inject" => Some("Send a friend's Play Together controller/keyboard input to your emulator on this PC (only when you enable Play Together in a call)"),
        _ => None,
    }
}

/// The plug-in's input pipe; taking it out (and dropping it) closes the pipe, which tells the plug-in to quit.
type Input = Arc<Mutex<Option<ChildStdin>>>;

struct Running {
    child: Child,
    stdin: Input,
    hello: Option<Value>,
}

static BEACON_PROC: Mutex<Option<Running>> = Mutex::new(None);
static BEACON_SUMMARY: Mutex<Option<Value>> = Mutex::new(None);

pub fn beacon_summary() -> Option<Value> {
    BEACON_SUMMARY.lock().unwrap().clone()
}

#[derive(Serialize)]
pub struct Status {
    pub installed: bool,
    pub running: bool,
    pub ui: Option<String>,
    pub version: Option<String>,
    /// Permissions the plug-in asks for, each with its plain-words meaning.
    pub requested: Vec<(String, String)>,
    pub needs_approval: bool,
}

/// How to start Beacon: its Flatpak, or a `lodestone-beacon` program on the PATH. On Windows, the Beacon
/// Lodestone installed (beacon_install).
#[cfg(windows)]
fn beacon_command() -> Option<Command> {
    let exe = crate::beacon_install::windows_exe()?;
    let mut c = Command::new(exe);
    c.arg("--lodestone-bridge");
    Some(c)
}

#[cfg(not(windows))]
fn beacon_command() -> Option<Command> {
    let mut info = Command::new("flatpak");
    info.args(["info", BEACON_FLATPAK]);
    let has_flatpak = host::wrap(info).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status().is_ok_and(|s| s.success());
    if has_flatpak {
        let mut c = Command::new("flatpak");
        c.args(["run", BEACON_FLATPAK, "--lodestone-bridge"]);
        return Some(host::wrap(c));
    }
    let bin = host::which("lodestone-beacon")?;
    let mut c = Command::new(bin);
    c.arg("--lodestone-bridge");
    Some(host::wrap(c))
}

fn approved() -> Vec<String> {
    settings::load().plugin_permissions.get(BEACON).cloned().unwrap_or_default()
}

pub fn status() -> Status {
    let mut guard = BEACON_PROC.lock().unwrap();
    // Forget a plug-in that has exited.
    if guard.as_mut().is_some_and(|r| r.child.try_wait().ok().flatten().is_some()) {
        *guard = None;
    }
    let hello = guard.as_ref().and_then(|r| r.hello.clone());
    let running = guard.is_some();
    drop(guard);
    let requested: Vec<String> = hello.as_ref().and_then(|h| h["permissions"].as_array().cloned()).unwrap_or_default().into_iter().filter_map(|p| p.as_str().map(String::from)).collect();
    let ok = approved();
    Status {
        installed: running || beacon_command().is_some(),
        running,
        ui: hello.as_ref().and_then(|h| h["ui"].as_str()).filter(|u| u.starts_with("http://127.0.0.1:")).map(String::from),
        version: hello.as_ref().and_then(|h| h["version"].as_str()).map(String::from),
        needs_approval: requested.iter().any(|p| !ok.contains(p)),
        requested: requested.iter().map(|p| (p.clone(), describe(p).unwrap_or("Unknown permission (Lodestone won't grant it)").to_string())).collect(),
    }
}

/// Start Beacon if it isn't running and wait (up to 15 s) for its hello.
pub fn start(app: AppHandle) -> Result<Status, String> {
    {
        let guard = BEACON_PROC.lock().unwrap();
        if guard.is_some() {
            drop(guard);
            return Ok(status());
        }
    }
    let mut cmd = beacon_command().ok_or("Lodestone Beacon isn't installed")?;
    let log = crate::launcher::log_path("lodestone-beacon");
    let err = std::fs::File::create(&log).map(Stdio::from).unwrap_or(Stdio::null());
    let mut child = cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(err).spawn().map_err(|e| format!("Couldn't start Lodestone Beacon: {e}"))?;
    let stdin: Input = Arc::new(Mutex::new(Some(child.stdin.take().ok_or("no stdin")?)));
    let stdout = child.stdout.take().ok_or("no stdout")?;
    *BEACON_PROC.lock().unwrap() = Some(Running { child, stdin: stdin.clone(), hello: None });
    std::thread::spawn(move || read_loop(app, stdout, stdin));
    let t = Instant::now();
    while t.elapsed() < Duration::from_secs(15) {
        let s = status();
        if s.ui.is_some() || !s.running {
            return Ok(s);
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    Err("Lodestone Beacon didn't start in time".into())
}

pub fn approve(perms: Vec<String>) -> Result<Status, String> {
    let mut s = settings::load();
    let list: Vec<String> = perms.into_iter().filter(|p| describe(p).is_some()).collect();
    s.plugin_permissions.insert(BEACON.into(), list);
    settings::save(&s)?;
    Ok(status())
}

/// Send Lodestone's colours to the plug-in so it looks native.
pub fn send_theme(vars: Value) {
    let stdin = BEACON_PROC.lock().unwrap().as_ref().map(|r| r.stdin.clone());
    if let Some(s) = stdin {
        write_line(&s, &json!({ "type": "event", "name": "theme", "data": vars }));
    }
}

fn write_line(stdin: &Mutex<Option<ChildStdin>>, v: &Value) {
    if let Some(s) = stdin.lock().unwrap().as_mut() {
        let _ = writeln!(s, "{v}");
        let _ = s.flush();
    }
}

fn read_loop(app: AppHandle, stdout: std::process::ChildStdout, stdin: Input) {
    for line in BufReader::new(stdout).lines() {
        let Ok(line) = line else { break };
        let Ok(msg) = serde_json::from_str::<Value>(&line) else { continue };
        match msg["type"].as_str() {
            Some("hello") => {
                if let Some(r) = BEACON_PROC.lock().unwrap().as_mut() {
                    r.hello = Some(msg);
                }
                let _ = app.emit("beacon-ready", ());
            }
            Some("request") => {
                let id = msg["id"].clone();
                let reply = match handle(&app, msg["method"].as_str().unwrap_or_default(), &msg["params"]) {
                    Ok(v) => json!({ "type": "response", "id": id, "ok": v }),
                    Err(e) => json!({ "type": "response", "id": id, "error": e }),
                };
                write_line(&stdin, &reply);
            }
            Some("event") => match msg["name"].as_str() {
                Some("summary") => {
                    *BEACON_SUMMARY.lock().unwrap() = Some(msg["data"].clone());
                    let _ = app.emit("beacon-summary", &msg["data"]);
                }
                Some("notify") => {
                    let d = &msg["data"];
                    let _ = app.emit("beacon-notify", d);
                    send_desktop_notification(&app, d);
                }
                _ => {}
            },
            _ => {}
        }
    }
    *BEACON_PROC.lock().unwrap() = None;
    *BEACON_SUMMARY.lock().unwrap() = None;
    let _ = app.emit("beacon-stopped", ());
}

/// Best-effort OS desktop notification for an incoming Beacon message (or test notification).
/// Clicking the notification brings the existing Lodestone window to the front and switches to Beacon.
fn send_desktop_notification(app: &AppHandle, d: &Value) {
    let (title, body) = if d["test"] == true {
        ("Lodestone Beacon".to_string(), "Notifications are working!")
    } else {
        let from = d["from"].as_str().unwrap_or("Someone");
        let ch = d["channel_name"].as_str().unwrap_or("");
        let dm = d["dm"] == true;
        let mention = d["mention"] == true;
        let title = if dm {
            from.to_string()
        } else if !ch.is_empty() {
            format!("{from} in #{ch}")
        } else {
            format!("Lodestone Beacon — {from}")
        };
        let body = if dm {
            "Sent you a direct message"
        } else if mention {
            "Mentioned you"
        } else {
            "Sent a new message"
        };
        (title, body)
    };
    #[cfg(target_os = "linux")]
    {
        let app = app.clone();
        let body = body.to_string();
        std::thread::spawn(move || {
            // `notify-send -A default=Open` waits until the notification is clicked or dismissed
            // and prints `default` on stdout if the user clicked it.
            let res = std::process::Command::new("notify-send")
                .args([
                    "-a", "Lodestone Beacon",
                    "-i", "io.github.daigonstar.Lodestone",
                    "-h", "string:desktop-entry:io.github.daigonstar.Lodestone",
                    "-A", "default=Open",
                    &title, &body,
                ])
                .output();
            match res {
                Ok(out) if out.status.success() => {
                    if String::from_utf8_lossy(&out.stdout).trim() == "default" {
                        crate::focus_main_window(&app, Some("beacon"));
                    }
                }
                Ok(_) => {
                    // Older notify-send without -A: fall back to a plain notification.
                    let _ = std::process::Command::new("notify-send")
                        .args(["-a", "Lodestone Beacon", "-i", "io.github.daigonstar.Lodestone", &title, &body])
                        .spawn();
                }
                Err(_) => {
                    let _ = std::process::Command::new("gdbus")
                        .args([
                            "call", "--session",
                            "--dest", "org.freedesktop.Notifications",
                            "--object-path", "/org/freedesktop/Notifications",
                            "--method", "org.freedesktop.Notifications.Notify",
                            "Lodestone Beacon", "0", "io.github.daigonstar.Lodestone",
                            &title, &body, "[]", "{}", "5000",
                        ])
                        .spawn();
                }
            }
        });
    }
    #[cfg(not(target_os = "linux"))]
    let _ = (app, title, body);
}

/// Open a YouTube sign-in window and return the resulting youtube.com Cookie header once signed in.
fn youtube_login_window(app: &AppHandle) -> Result<Value, String> {
    use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};
    const LABEL: &str = "youtube-login";
    if let Some(w) = app.get_webview_window(LABEL) {
        let _ = w.close();
    }
    let login_url: tauri::Url = "https://accounts.google.com/ServiceLogin?service=youtube&continue=https://www.youtube.com/".parse().map_err(|_| "bad url")?;
    let yt_url: tauri::Url = "https://www.youtube.com/".parse().map_err(|_| "bad url")?;
    let w = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::External(login_url))
        .title("Sign in to YouTube")
        .inner_size(520.0, 680.0)
        .build()
        .map_err(|e| format!("Couldn't open sign-in window: {e}"))?;

    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(180) {
        if app.get_webview_window(LABEL).is_none() {
            return Err("YouTube sign-in was cancelled".into());
        }
        let on_yt = w.url().ok().and_then(|u| u.host_str().map(|h| h == "www.youtube.com" || h == "m.youtube.com")).unwrap_or(false);
        if on_yt {
            if let Ok(cookies) = w.cookies_for_url(yt_url.clone()) {
                let has_sid = cookies.iter().any(|c| c.name() == "SID");
                let has_sapi = cookies.iter().any(|c| c.name() == "SAPISID" || c.name() == "__Secure-3PSID");
                if has_sid && has_sapi {
                    let header = cookies.iter().map(|c| format!("{}={}", c.name(), c.value())).collect::<Vec<_>>().join("; ");
                    let _ = w.close();
                    return Ok(json!({ "cookie": header }));
                }
            }
        }
        std::thread::sleep(Duration::from_millis(400));
    }
    let _ = w.close();
    Err("YouTube sign-in timed out".into())
}

/// Answer one bridge request, only if you approved its permission.
fn handle(app: &AppHandle, method: &str, params: &Value) -> Result<Value, String> {
    if method == "youtube_login" {
        return youtube_login_window(app);
    }
    let needed = match method {
        "friends" => "friends:read",
        "open_chat" => "chat:open",
        "playing" => "game:read",
        "emu_library" => "game:read",
        "launch_game" => "game:launch",
        "spotify" => "spotify:read",
        "open_spotify" => "spotify:open",
        "emu_input" => "input:inject",
        _ => return Err("unknown method".into()),
    };
    if !approved().iter().any(|p| p == needed) {
        return Err("not allowed (approve it in Lodestone)".into());
    }
    match method {
        "friends" => {
            let (list, _) = tauri::async_runtime::block_on(crate::friends::list(false));
            Ok(list.iter().map(|f| json!({ "store": f.store, "id": f.id, "name": f.name, "avatar": f.avatar, "status": f.status })).collect())
        }
        // The game you're playing from Lodestone (its title only), or null.
        "playing" => {
            use tauri::Manager;
            let inner = app.state::<crate::Shared>();
            let now = crate::running_now(&inner);
            let games = inner.games.lock().unwrap();
            Ok(now
                .iter()
                .find(|r| r.state == "running")
                .map(|r| {
                    let emulated = games.get(&r.id).is_some_and(|g| g.system.is_some());
                    json!({ "title": r.title, "emulated": emulated })
                })
                .unwrap_or(Value::Null))
        }
        "spotify" => Ok(read_spotify().unwrap_or(Value::Null)),
        "open_spotify" => {
            let track_id = params["track_id"].as_str().unwrap_or_default();
            if track_id.is_empty() || track_id.len() > 64 || !track_id.bytes().all(|b| b.is_ascii_alphanumeric()) {
                return Err("bad track_id".into());
            }
            let url = format!("spotify:track:{track_id}");
            let _ = crate::launcher::spawn(&crate::os::open_spec(&url), crate::launcher::log_path("xdg-open"));
            Ok(json!(true))
        }
        "emu_input" => {
            crate::virtual_pad::handle_input(params)?;
            Ok(json!(true))
        }
        "emu_library" => {
            use tauri::Manager;
            let inner = app.state::<crate::Shared>();
            let systems = crate::stores::emulation::systems();
            let games = inner.games.lock().unwrap();
            let out: Vec<Value> = systems
                .into_iter()
                .filter_map(|sys| {
                    let mut list: Vec<Value> = games
                        .values()
                        .filter(|g| g.system.as_deref() == Some(sys.id.as_str()) && !g.needs_emulator)
                        .map(|g| json!({ "id": g.id, "title": g.title, "via": g.via }))
                        .collect();
                    if list.is_empty() {
                        return None;
                    }
                    list.sort_by(|a, b| a["title"].as_str().cmp(&b["title"].as_str()));
                    Some(json!({ "id": sys.id, "name": sys.name, "games": list }))
                })
                .collect();
            Ok(json!({ "systems": out }))
        }
        "launch_game" => {
            use tauri::Manager;
            let id = params["id"].as_str().ok_or("missing game id")?;
            let inner = app.state::<crate::Shared>();
            {
                let games = inner.games.lock().unwrap();
                let g = games.get(id).ok_or("Unknown game")?;
                if g.system.is_none() {
                    return Err("Only emulator games can be launched from Play Together".into());
                }
            }
            crate::launch_game_inner(id, None, &inner, app)?;
            Ok(json!(true))
        }
        "open_chat" => {
            let store = params["store"].as_str().unwrap_or_default();
            let id = params["id"].as_str().unwrap_or_default();
            let text = params["text"].as_str().unwrap_or_default();
            if text.is_empty() || text.len() > 500 || !matches!(store, "steam" | "epic") {
                return Err("bad request".into());
            }
            // Steam IDs are digits; anything else would let a plug-in steer the steam:// link.
            if store == "steam" && !(id.len() <= 20 && !id.is_empty() && id.bytes().all(|b| b.is_ascii_digit())) {
                return Err("bad friend ID".into());
            }
            // Lodestone's window copies the text and says so; for Steam, Lodestone opens the chat itself
            // (a fixed steam:// link with the checked ID).
            let _ = app.emit("beacon-open-chat", json!({ "store": store, "id": id, "text": text }));
            if store == "steam" {
                let url = format!("steam://friends/message/{id}");
                let _ = crate::launcher::spawn(&crate::os::open_spec(&url), crate::launcher::log_path("xdg-open"));
            }
            Ok(json!(true))
        }
        _ => unreachable!(),
    }
}

/// Is this plug-in switched on? (Everything is on until you switch it off.)
pub fn enabled(id: &str) -> bool {
    !settings::load().plugins_disabled.iter().any(|p| p == id)
}

/// Switch a companion plug-in on or off. (Beacon is started and stopped from its own page.)
pub fn set_enabled(id: &str, on: bool) -> Result<(), String> {
    if id != KILN {
        return Err("This plug-in has no on/off switch".into());
    }
    let mut s = settings::load();
    s.plugins_disabled.retain(|p| p != id);
    if !on {
        s.plugins_disabled.push(id.to_string());
    }
    settings::save(&s)?;
    crate::kiln::forget();
    Ok(())
}

/// A plug-in Lodestone knows about, for the Plug-ins page.
#[derive(Serialize)]
pub struct PluginInfo {
    pub id: &'static str,
    pub name: &'static str,
    pub description: &'static str,
    pub installed: bool,
    pub running: bool,
    pub version: Option<String>,
    /// Every permission this plug-in can ask for: (permission, plain words, granted).
    pub permissions: Vec<(String, String, bool)>,
    pub install_hint: &'static str,
    /// "embedded" (its page shows inside Lodestone) or "companion" (its own window; Lodestone uses its command line).
    pub kind: &'static str,
    pub enabled: bool,
    /// What Lodestone does with a companion plug-in, in plain words (empty for embedded ones).
    pub uses: Vec<&'static str>,
    /// Something to know on this system (e.g. no build for it yet).
    pub note: Option<String>,
}

/// The plug-ins Lodestone knows (only Beacon so far).
pub fn list() -> Vec<PluginInfo> {
    let s = status();
    let granted = approved();
    let mut perms: Vec<String> = s.requested.iter().map(|(p, _)| p.clone()).collect();
    for p in ["friends:read", "chat:open", "game:read"] {
        if !perms.iter().any(|x| x == p) {
            perms.push(p.to_string());
        }
    }
    let kiln_here = crate::kiln::installed();
    vec![PluginInfo {
        id: BEACON,
        name: "Lodestone Beacon",
        description: "End-to-end encrypted chat with your friends, on servers you or your friends run yourselves.",
        installed: s.installed,
        running: s.running,
        version: s.version,
        permissions: perms.iter().map(|p| (p.clone(), describe(p).unwrap_or("Unknown permission").to_string(), granted.contains(p))).collect(),
        install_hint: "Beacon isn't installed. Lodestone can install it from its official releases on GitHub (it's in early development).",
        kind: "embedded",
        enabled: true,
        uses: vec![],
        note: None,
    },
    PluginInfo {
        id: KILN,
        name: "Kiln",
        description: "Mod manager for Steam games (Nexus mods, load order, profiles, crash checks). It keeps its own window.",
        installed: kiln_here,
        running: false,
        version: None,
        permissions: vec![],
        install_hint: "Kiln isn't installed. Lodestone can install it from its official releases on GitHub. It runs on your system's Python, so it needs PySide6 and requests installed (on Arch: pacman -S pyside6 python-requests qt6-webengine libarchive).",
        kind: "companion",
        enabled: enabled(KILN),
        uses: vec![
            "Ask Kiln which of your games it supports and which already have mods (it only reads its own files)",
            "Tag those games Modded and list them under Modded (Kiln)",
            "Start Kiln on a game when you press Set up mods or Manage mods",
            "Start modded games through Kiln's Guarded Play (Settings → Mods), or without mods",
        ],
        note: if cfg!(windows) { Some("Kiln only runs on Linux so far (it works with Proton and Steam's Linux folders). Lodestone will pick it up on Windows once Kiln has a Windows build.".to_string()) } else { crate::kiln::missing_deps() },
    }]
}

/// Stop a running plug-in (it starts again when you open it).
pub fn stop_plugin(id: &str) -> Result<(), String> {
    match id {
        BEACON => stop(),
        // Kiln has its own window; Lodestone only runs it for a moment at a time.
        KILN => {}
        _ => return Err("Unknown plug-in".into()),
    }
    Ok(())
}

/// Stop Beacon (when you ask, or when Lodestone quits): closing its input makes it exit by itself; it's
/// killed only if it hasn't after two seconds.
pub fn stop() {
    let running = BEACON_PROC.lock().unwrap().take();
    if let Some(mut r) = running {
        drop(r.stdin.lock().unwrap().take());
        let _ = r.child.wait_timeout_or_kill();
    }
}

trait WaitOrKill {
    fn wait_timeout_or_kill(&mut self) -> std::io::Result<()>;
}

impl WaitOrKill for Child {
    fn wait_timeout_or_kill(&mut self) -> std::io::Result<()> {
        let t = Instant::now();
        while t.elapsed() < Duration::from_secs(2) {
            if self.try_wait()?.is_some() {
                return Ok(());
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        self.kill()
    }
}

/// Read what's playing in the local Spotify desktop app via MPRIS (Linux).
#[cfg(target_os = "linux")]
fn read_spotify() -> Option<Value> {
    let status = Command::new("gdbus")
        .args([
            "call", "--session",
            "--dest", "org.mpris.MediaPlayer2.spotify",
            "--object-path", "/org/mpris/MediaPlayer2",
            "--method", "org.freedesktop.DBus.Properties.Get",
            "org.mpris.MediaPlayer2.Player", "PlaybackStatus",
        ])
        .output()
        .ok()?;
    if !status.status.success() || !String::from_utf8_lossy(&status.stdout).contains("'Playing'") {
        return None;
    }
    let meta = Command::new("gdbus")
        .args([
            "call", "--session",
            "--dest", "org.mpris.MediaPlayer2.spotify",
            "--object-path", "/org/mpris/MediaPlayer2",
            "--method", "org.freedesktop.DBus.Properties.Get",
            "org.mpris.MediaPlayer2.Player", "Metadata",
        ])
        .output()
        .ok()?;
    if !meta.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&meta.stdout);
    let title = gvariant_str(&text, "'xesam:title': <")?;
    let artist = gvariant_str(&text, "'xesam:artist': <[").unwrap_or_default();
    let track_raw = gvariant_str(&text, "'mpris:trackid': <").unwrap_or_default();
    let track_id = track_raw
        .rsplit(['/', ':'])
        .next()
        .filter(|s| !s.is_empty() && s.bytes().all(|b| b.is_ascii_alphanumeric()))
        .unwrap_or("")
        .to_string();
    Some(json!({ "title": title, "artist": artist, "track_id": track_id }))
}

#[cfg(target_os = "linux")]
fn gvariant_str(haystack: &str, prefix: &str) -> Option<String> {
    let idx = haystack.find(prefix)?;
    let rest = haystack[idx + prefix.len()..].trim_start();
    let quote = rest.bytes().next()?;
    if quote != b'\'' && quote != b'"' {
        return None;
    }
    let mut out = String::new();
    let mut esc = false;
    for ch in rest[1..].chars() {
        if esc {
            out.push(ch);
            esc = false;
        } else if ch == '\\' {
            esc = true;
        } else if ch as u8 == quote {
            return Some(out);
        } else {
            out.push(ch);
        }
    }
    None
}

#[cfg(not(target_os = "linux"))]
fn read_spotify() -> Option<Value> {
    None
}
