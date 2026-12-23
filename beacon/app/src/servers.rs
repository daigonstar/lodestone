//! The servers you've joined: one encrypted client per server, each with its own folder, kept in sync in the
//! background.

use crate::Shared;
use lodestone_beacon_client::Client;
use serde_json::json;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

pub struct Servers {
    dir: PathBuf,
    clients: Mutex<HashMap<String, Arc<Client>>>,
}

/// A folder name for a server URL ("https://beacon.yourdomain.example" -> "https_beacon.yourdomain.example").
fn folder(url: &str) -> String {
    url.chars().map(|c| if c.is_ascii_alphanumeric() || c == '.' || c == '-' { c } else { '_' }).collect()
}

impl Servers {
    pub fn load(dir: PathBuf) -> Self {
        let _ = std::fs::create_dir_all(&dir);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o700));
        }
        let urls: Vec<String> = std::fs::read_to_string(dir.join("servers.json")).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
        let mut clients = HashMap::new();
        for u in urls {
            match Client::open(&dir.join("servers").join(folder(&u)), &u) {
                Ok(c) => {
                    clients.insert(u, Arc::new(c));
                }
                Err(e) => eprintln!("beacon: can't open the data for a server: {e}"),
            }
        }
        Self { dir, clients: Mutex::new(clients) }
    }

    /// This app's own preferences (theme, accent), kept beside the servers list.
    pub fn prefs_file(&self) -> PathBuf {
        self.dir.join("prefs.json")
    }

    /// Saved Jellyfin server connection (URL, user ID, access token).
    pub fn jellyfin_file(&self) -> PathBuf {
        self.dir.join("jellyfin.json")
    }

    /// Saved optional YouTube sign-in / browser cookie preference.
    pub fn youtube_file(&self) -> PathBuf {
        self.dir.join("youtube.json")
    }

    pub fn all(&self) -> Vec<(String, Arc<Client>)> {
        let mut v: Vec<_> = self.clients.lock().unwrap().iter().map(|(u, c)| (u.clone(), c.clone())).collect();
        v.sort_by(|a, b| a.0.cmp(&b.0));
        v
    }

    pub fn get(&self, url: &str) -> Option<Arc<Client>> {
        self.clients.lock().unwrap().get(url.trim_end_matches('/')).cloned()
    }

    /// Take one server off this device: forget it and delete its local data (keys, messages). The account on the
    /// server isn't touched.
    pub fn remove(&self, url: &str) -> bool {
        let url = url.trim_end_matches('/');
        let mut map = self.clients.lock().unwrap();
        let Some(c) = map.remove(url) else { return false };
        let urls: Vec<&String> = map.keys().collect();
        let _ = std::fs::write(self.dir.join("servers.json"), serde_json::to_string(&urls).unwrap_or_default());
        drop(map);
        drop(c);
        std::fs::remove_dir_all(self.dir.join("servers").join(folder(url))).is_ok()
    }

    /// The client for a server, opening (and remembering) it if it's new.
    pub fn open(&self, url: &str) -> Result<Arc<Client>, String> {
        let url = url.trim_end_matches('/').to_string();
        if !(url.starts_with("https://") || url.strip_prefix("http://").is_some_and(lodestone_beacon_client::discover::allows_http)) {
            return Err("Servers must use https:// (plain http only for localhost or IP addresses)".into());
        }
        if let Some(c) = self.get(&url) {
            return Ok(c);
        }
        let c = Arc::new(Client::open(&self.dir.join("servers").join(folder(&url)), &url).map_err(|e| e.to_string())?);
        let mut map = self.clients.lock().unwrap();
        map.insert(url, c.clone());
        let urls: Vec<&String> = map.keys().collect();
        let _ = std::fs::write(self.dir.join("servers.json"), serde_json::to_string(&urls).unwrap_or_default());
        Ok(c)
    }
}

/// Push a compact live summary of joined Beacon servers (no message text or secrets) to Lodestone.
async fn push_summary(app: &Shared) {
    if !app.bridge.connected() {
        return;
    }
    let mentions = app.mentions.lock().unwrap().clone();
    let voice_info = {
        let g = app.voice.session.lock().await;
        g.as_ref().map(|s| (s.server.clone(), s.channel.clone()))
    };
    let mut servers = Vec::new();
    let mut total_mentions: u32 = 0;
    for (url, c) in app.servers.all() {
        let Some(_) = c.username() else { continue };
        let chans = c.channels().unwrap_or_default();
        let mut comms: Vec<String> = chans.iter().map(|(_, comm, ..)| comm.clone()).collect();
        comms.sort();
        comms.dedup();
        let srv_mentions: u32 = mentions
            .iter()
            .filter(|(k, _)| k.starts_with(&format!("{url}|")))
            .map(|(_, v)| *v)
            .sum();
        total_mentions += srv_mentions;
        let in_voice = voice_info
            .as_ref()
            .filter(|(s, _)| s == &url)
            .and_then(|(_, ch)| chans.iter().find(|(id, ..)| id == ch).map(|(_, _, name, ..)| name.clone()));
        let label = url
            .trim_start_matches("https://")
            .trim_start_matches("http://")
            .to_string();
        servers.push(json!({
            "url": url,
            "name": label,
            "connected": c.server.signed_in(),
            "communities": comms.len(),
            "mentions": srv_mentions,
            "in_voice": in_voice,
        }));
    }
    app.bridge.send_event("summary", json!({
        "servers": servers,
        "total_mentions": total_mentions,
    }));
}

/// Every few seconds: sign in where needed, sync each server, and tell the interface what changed.
pub fn start_sync(app: Shared) {
    tokio::spawn(async move {
        let mut known: HashMap<String, usize> = HashMap::new();
        loop {
            crate::vault::publish(&app).await;
            for (url, c) in app.servers.all() {
                if c.username().is_none() {
                    continue;
                }
                if !c.server.signed_in() && c.sign_in().await.is_err() {
                    continue;
                }
                match c.sync().await {
                    Ok(new) => {
                        // Mentions and desktop/Lodestone notifications for new messages from others.
                        if let Some(me) = c.username() {
                            let prefs: serde_json::Value = std::fs::read_to_string(app.servers.prefs_file())
                                .ok()
                                .and_then(|t| serde_json::from_str(&t).ok())
                                .unwrap_or_default();
                            let notify_mode = prefs["notify_desktop"].as_str().unwrap_or("all");
                            // A message in your two-person channel with the sender is a direct message: always counted.
                            let chans = c.channels().unwrap_or_default();
                            for m in new.iter().filter(|m| m.sender != me) {
                                let ch_name = chans.iter().find(|(id, ..)| *id == m.channel).map(|(_, _, name, ..)| name.clone()).unwrap_or_default();
                                let dm = chans.iter().any(|(id, _, name, ..)| *id == m.channel && *name == dm_channel_name(&me, &m.sender));
                                let is_mention = mentions(&m.body, &me);
                                if dm || is_mention {
                                    *app.mentions.lock().unwrap().entry(format!("{url}|{}", m.channel)).or_default() += 1;
                                    let _ = app.events.send(json!({ "type": "mention", "server": url, "channel": m.channel, "from": m.sender, "dm": dm }).to_string());
                                }
                                let _ = app.events.send(json!({
                                    "type": "new_message",
                                    "server": url,
                                    "channel": m.channel,
                                    "channel_name": ch_name,
                                    "from": m.sender,
                                    "dm": dm,
                                    "mention": is_mention,
                                }).to_string());
                                let should_notify = match notify_mode {
                                    "off" => false,
                                    "mentions" => dm || is_mention,
                                    _ => true,
                                };
                                if should_notify {
                                    app.bridge.send_event("notify", json!({
                                        "server": url,
                                        "channel": m.channel,
                                        "channel_name": ch_name,
                                        "from": m.sender,
                                        "dm": dm,
                                        "mention": is_mention,
                                    }));
                                }
                            }
                        }
                        let mut touched = c.take_touched();
                        if let Some(i) = touched.iter().position(|t| t == "profiles") {
                            touched.remove(i);
                            let _ = app.events.send(json!({ "type": "profiles", "server": url }).to_string());
                        }
                        let mut chans: Vec<&String> = new.iter().map(|m| &m.channel).chain(touched.iter()).collect();
                        chans.sort();
                        chans.dedup();
                        if !chans.is_empty() {
                            let _ = app.events.send(json!({ "type": "messages", "server": url, "channels": chans }).to_string());
                        }
                        let count = c.channels().map(|v| v.len()).unwrap_or(0);
                        if known.insert(url.clone(), count) != Some(count) {
                            let _ = app.events.send(json!({ "type": "state" }).to_string());
                        }
                    }
                    Err(lodestone_beacon_client::Error::Server(e)) if e.status == 401 => c.server.set_token(None),
                    Err(_) => {}
                }
            }
            push_summary(&app).await;
            // Sync again in a few seconds, or at once when a server's live connection says so.
            tokio::select! {
                _ = tokio::time::sleep(Duration::from_secs(5)) => {}
                _ = app.wake.notified() => {}
            }
        }
    });
}

/// The name of the private channel two people use for direct messages (the same on both sides).
pub fn dm_channel_name(a: &str, b: &str) -> String {
    let mut v = [a, b];
    v.sort();
    format!("dm-{}-{}", v[0], v[1])
}

/// Does `body` mention `@username` (as a whole name, any case)?
pub fn mentions(body: &str, username: &str) -> bool {
    let lower = body.to_lowercase();
    let want = format!("@{}", username.to_lowercase());
    let mut from = 0;
    while let Some(i) = lower[from..].find(&want) {
        let at = from + i;
        let end = at + want.len();
        let before_ok = at == 0 || !lower[..at].chars().last().is_some_and(|c| c.is_alphanumeric() || "_.-".contains(c));
        let after_ok = !lower[end..].chars().next().is_some_and(|c| c.is_alphanumeric() || c == '_' || c == '-');
        if before_ok && after_ok {
            return true;
        }
        from = end;
    }
    false
}

#[cfg(test)]
mod tests {
    #[test]
    fn dm_channel_name_is_the_same_for_both_people() {
        assert_eq!(super::dm_channel_name("robb", "ann"), "dm-ann-robb");
        assert_eq!(super::dm_channel_name("ann", "robb"), "dm-ann-robb");
    }

    #[test]
    fn finds_whole_mentions_only() {
        assert!(super::mentions("hey @Robb, look", "robb"));
        assert!(super::mentions("@robb", "robb"));
        assert!(super::mentions("cc @robb.", "robb"));
        assert!(!super::mentions("hey @robbie", "robb"));
        assert!(!super::mentions("mail me at x@robb", "robb"));
        assert!(!super::mentions("robb without at", "robb"));
    }
}

/// Keep a live connection to each server you've joined, so changes show up as they happen: new
/// messages wake the sync, and people joining or leaving, statuses and calls refresh the page at once.
/// Reconnects after a pause if it drops; the regular sync carries on either way.
pub fn start_live(app: Shared) {
    tokio::spawn(async move {
        let mut running: std::collections::HashSet<String> = Default::default();
        loop {
            for (url, c) in app.servers.all() {
                if c.username().is_none() || !running.insert(url.clone()) {
                    continue;
                }
                let app = app.clone();
                tokio::spawn(async move {
                    loop {
                        if c.server.signed_in() {
                            let a = app.clone();
                            let server = url.clone();
                            let _ = c
                                .server
                                .listen(move |ev| {
                                    let kind = ev["type"].as_str().unwrap_or_default();
                                    match kind {
                                        "message" | "welcome" => a.wake.notify_one(),
                                        "typing" => {
                                            let _ = a.events.send(json!({
                                                "type": "typing",
                                                "server": server,
                                                "channel": ev["channel"],
                                                "username": ev["username"],
                                            }).to_string());
                                        }
                                        "voice" => {
                                            let _ = a.events.send(json!({ "type": "state" }).to_string());
                                            let _ = a.events.send(json!({ "type": "voice", "server": server, "channel": ev["channel"] }).to_string());
                                            crate::voice::refresh_soon(&a, ev["channel"].as_str().unwrap_or_default());
                                        }
                                        "hello" => {}
                                        _ => {
                                            // Members, statuses, channels, community settings.
                                            a.wake.notify_one();
                                            let _ = a.events.send(json!({ "type": "state" }).to_string());
                                        }
                                    }
                                })
                                .await;
                        }
                        tokio::time::sleep(Duration::from_secs(5)).await;
                    }
                });
            }
            tokio::time::sleep(Duration::from_secs(5)).await;
        }
    });
}

/// Show your communities what you're playing: ask Lodestone every 10 s (only with your `game:read`
/// permission; it gives just the title of the game you launched from it), and tell each server when it
/// changes, then every 5 minutes while you play (so people who open Beacon later see it too). Nothing
/// is sent while you're invisible.
pub fn start_playing(app: Shared) {
    tokio::spawn(async move {
        let mut current: Option<String> = None;
        let mut sent_at: Option<std::time::Instant> = None;
        // When the current game was first seen (Unix seconds), sent along so others see how long you've played.
        let mut started_at: Option<u64> = None;
        let mut base_current: Option<String> = None;
        let mut cur_spotify: Option<serde_json::Value> = None;
        let mut spot_sent_at: Option<std::time::Instant> = None;
        loop {
            tokio::time::sleep(Duration::from_secs(10)).await;
            let (mut now, emulated) = if app.bridge.connected() {
                match app.bridge.request("playing", json!({})).await {
                    Ok(v) => (v["title"].as_str().map(|t| t.chars().take(100).collect::<String>()), v["emulated"] == true),
                    // Not allowed (or an older Lodestone): ask again later.
                    Err(_) => {
                        tokio::time::sleep(Duration::from_secs(60)).await;
                        continue;
                    }
                }
            } else {
                // Beacon on its own: look for a Steam game ourselves, only if you turned that on.
                let on = std::fs::read_to_string(app.servers.prefs_file())
                    .ok()
                    .and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
                    .is_some_and(|p| p["detect_games"].as_bool() == Some(true));
                if !on {
                    if current.is_some() {
                        // Turned off while a game was shown: stop showing it.
                        for (url, c) in app.servers.all() {
                            if c.username().is_some() && c.server.signed_in() {
                                let _ = c.set_playing(None, None).await;
                                let _ = app.events.send(json!({ "type": "profiles", "server": url }).to_string());
                            }
                        }
                        current = None;
                    }
                    continue;
                }
                let found = tokio::task::spawn_blocking(|| {
                    let games = lodestone_gamedetect::steam::installed();
                    lodestone_gamedetect::steam::running(&games)
                })
                .await
                .ok()
                .flatten();
                (found.map(|g| g.title.chars().take(100).collect::<String>()), false)
            };
            // One of Beacon's own games is open: show it (with the stage) if no other game is running and
            // you ticked "Show what I'm playing".
            let mut base = now.clone();
            let mut own_game = false;
            if now.is_none() && show_status_enabled(&app) {
                let own = app.game_activity.lock().unwrap().clone();
                if let Some((title, detail, at)) = own.filter(|(_, _, at)| at.elapsed() < Duration::from_secs(30)) {
                    let _ = at;
                    own_game = true;
                    base = Some(title.clone());
                    now = Some(if detail.is_empty() { title } else { format!("{title} · {detail}") });
                }
            }
            let changed = now != current;
            // A game just started: the page offers to share it if you're in a call (or starts sharing,
            // as you chose in settings).
            if changed && !own_game {
                if let Some(title) = &now {
                    let _ = app.events.send(json!({ "type": "game-started", "title": title, "emulated": emulated }).to_string());
                }
            }
            // The clock restarts when the game changes, not when its stage does.
            if base != base_current {
                base_current = base.clone();
                started_at = now.as_ref().and_then(|_| std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs());
            }
            let renew = now.is_some() && sent_at.is_none_or(|t| t.elapsed() >= Duration::from_secs(5 * 60));
            if changed || renew {
                for (url, c) in app.servers.all() {
                    if c.username().is_none() || !c.server.signed_in() {
                        continue;
                    }
                    let invisible = c.server.get("/v1/me").await.ok().is_some_and(|me| me["status"] == "invisible");
                    if invisible && now.is_some() {
                        continue;
                    }
                    if c.set_playing(now.as_deref(), started_at).await.is_ok() {
                        let _ = app.events.send(json!({ "type": "profiles", "server": url }).to_string());
                    }
                }
                current = now;
                sent_at = Some(std::time::Instant::now());
            }

            let spot = match app.bridge.request("spotify", json!({})).await {
                Ok(v) if v["title"].as_str().is_some_and(|t| !t.trim().is_empty()) => Some(v),
                _ => None,
            };
            let spot_changed = spot != cur_spotify;
            let spot_renew = spot.is_some() && spot_sent_at.is_none_or(|t| t.elapsed() >= Duration::from_secs(5 * 60));
            if spot_changed || spot_renew {
                for (url, c) in app.servers.all() {
                    if c.username().is_none() || !c.server.signed_in() {
                        continue;
                    }
                    let invisible = c.server.get("/v1/me").await.ok().is_some_and(|me| me["status"] == "invisible");
                    if invisible && spot.is_some() {
                        continue;
                    }
                    if c.set_spotify(spot.clone()).await.is_ok() {
                        let _ = app.events.send(json!({ "type": "profiles", "server": url }).to_string());
                    }
                }
                cur_spotify = spot;
                spot_sent_at = Some(std::time::Instant::now());
            }
        }
    });
}

/// Whether you ticked "Show what I'm playing" (off by default).
fn show_status_enabled(app: &Shared) -> bool {
    std::fs::read_to_string(app.servers.prefs_file())
        .ok()
        .and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
        .is_some_and(|p| p["detect_games"].as_bool() == Some(true))
}
