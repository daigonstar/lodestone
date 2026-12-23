//! Lodestone Beacon on Android (first version): your identity on your phone, and approving new PCs by scanning the
//! QR code they show. The screens are plain HTML in `../ui`; this file is everything they can ask the phone to do.
//!
//! Nothing here talks to anyone except the Beacon servers you add (the same calls the desktop app makes), and the
//! identity never leaves the phone except sealed inside an approval you confirmed (see `approve`).

use lodestone_beacon_client::identity::{fingerprint_of, Identity};
use lodestone_beacon_client::{discover, server, Client};
use serde_json::{json, Value};
use std::path::PathBuf;
use tauri::Manager;

#[cfg(target_os = "android")]
mod android;
mod secure_store;

/// The phone's secure key store where there is one; otherwise the plain file is used, as before.
fn wrapper() -> Box<dyn secure_store::Wrapper> {
    #[cfg(target_os = "android")]
    {
        Box::new(android::KeyWrap)
    }
    #[cfg(not(target_os = "android"))]
    {
        Box::new(secure_store::NoWrap)
    }
}

type R = Result<Value, String>;

struct Data(PathBuf);

impl Data {
    fn servers_file(&self) -> PathBuf {
        self.0.join("servers.json")
    }
    /// One data folder per server, named after its address.
    fn server_dir(&self, url: &str) -> PathBuf {
        let name: String = url.chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '_' }).collect();
        self.0.join("servers").join(name)
    }
    fn identity(&self) -> Option<(Identity, String)> {
        Identity::from_json(&secure_store::load(&self.0, wrapper().as_ref())?)
    }
    fn save_identity(&self, id: &Identity, username: &str) -> Result<(), String> {
        secure_store::save(&self.0, wrapper().as_ref(), &id.to_json(username)).map_err(|e| format!("Can't save your identity: {e}"))
    }
    fn servers(&self) -> Vec<String> {
        std::fs::read_to_string(self.servers_file()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
    }
    fn remember_server(&self, url: &str) -> Result<(), String> {
        let mut list = self.servers();
        if !list.iter().any(|u| u == url) {
            list.push(url.to_string());
        }
        std::fs::write(self.servers_file(), json!(list).to_string()).map_err(|e| format!("Can't save: {e}"))
    }
    fn client(&self, url: &str) -> Result<Client, String> {
        let dir = self.server_dir(url);
        std::fs::create_dir_all(&dir).map_err(|e| format!("Can't make a folder for this server: {e}"))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o700));
        }
        Client::open(&dir, url).map_err(|e| e.to_string())
    }
}

fn now_ms() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|t| t.as_millis() as i64).unwrap_or(0)
}

/// Save the list of servers on this phone to every server it has an account on, locked with a key from the identity
/// (the servers can't read it), so any other device that signs in with the identity gets them all back. Best effort:
/// a server that can't be reached is left for next time, and a server holding a newer copy keeps it.
async fn publish_list(d: &Data) {
    let Some((id, _)) = d.identity() else { return };
    let urls = d.servers();
    let version = now_ms();
    for url in &urls {
        let Ok(c) = d.client(url) else { continue };
        if c.username().is_none() || c.sign_in().await.is_err() {
            continue;
        }
        let _ = c.put_vault(&id, &urls, version).await;
    }
}

/// After getting into one server with the identity: read the saved list from it and get into the others too.
/// Servers that can't be reached stay on this phone's list (so they stay on the saved list) and are retried by hand.
async fn restore_list(d: &Data, from: &Client, id: &Identity) -> (Vec<String>, Vec<String>) {
    let Ok(Some((_, list))) = from.get_vault(id).await else { return (vec![], vec![]) };
    let (mut ok, mut failed) = (vec![], vec![]);
    for url in list {
        let _ = d.remember_server(&url);
        let Ok(c) = d.client(&url) else { failed.push(url); continue };
        if c.username().is_some() {
            continue;
        }
        match c.recover(id).await {
            Ok(_) => ok.push(url),
            Err(_) => failed.push(url),
        }
    }
    (ok, failed)
}

fn need_identity(d: &Data) -> Result<(Identity, String), String> {
    d.identity().ok_or_else(|| "Set up your identity first".to_string())
}

fn valid_username(name: &str) -> Result<String, String> {
    let name = name.trim().to_ascii_lowercase();
    let ok = (2..=32).contains(&name.len()) && name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || "_.-".contains(c));
    if ok { Ok(name) } else { Err("Usernames are 2 to 32 characters: a-z 0-9 _ . -".into()) }
}

/// What the home screen shows.
#[tauri::command]
fn status(d: tauri::State<Data>) -> R {
    let servers: Vec<Value> = d.servers().iter().map(|u| json!({ "url": u, "username": d.client(u).ok().and_then(|c| c.username()) })).collect();
    Ok(match d.identity() {
        Some((id, name)) => json!({ "identity": { "fingerprint": id.fingerprint(), "username": name }, "servers": servers }),
        None => json!({ "identity": null, "servers": servers }),
    })
}

/// Make a new identity. The 24 recovery words come back once for the screen to show.
#[tauri::command]
fn identity_create(d: tauri::State<Data>, username: String) -> R {
    if d.identity().is_some() {
        return Err("This phone already has an identity".into());
    }
    let name = valid_username(&username)?;
    let id = Identity::generate();
    d.save_identity(&id, &name)?;
    Ok(json!({ "phrase": id.phrase(), "fingerprint": id.fingerprint() }))
}

/// A recovery code is `beacon-recover:1|<identity key, base64>|<server>|<server>…` (the desktop app makes one from
/// the profile dialog): the identity plus where to sign back in. As secret as the 24 words.
const RECOVERY_PREFIX: &str = "beacon-recover:1";

fn parse_recovery(text: &str) -> Option<(Identity, Vec<String>)> {
    let mut parts = text.trim().split('|');
    if parts.next()? != RECOVERY_PREFIX {
        return None;
    }
    let seed: [u8; 32] = server::unb64(parts.next()?)?.try_into().ok()?;
    Some((Identity::from_seed(seed), parts.filter(|s| !s.is_empty()).map(String::from).collect()))
}

/// Bring an identity back from its 24 words or a recovery code. With a server (typed, or named in the code) it also
/// signs in there, takes your username from the account, and brings back every server on the saved list.
#[tauri::command]
async fn identity_restore(d: tauri::State<'_, Data>, phrase: String, username: String, server: String) -> R {
    if d.identity().is_some() {
        return Err("This phone already has an identity".into());
    }
    let (id, mut candidates) = match parse_recovery(&phrase) {
        Some(x) => x,
        None => (Identity::from_phrase(&phrase)?, Vec::new()),
    };
    if !server.trim().is_empty() {
        candidates.insert(0, server.trim().to_string());
    }
    if candidates.is_empty() {
        let name = valid_username(&username)?;
        d.save_identity(&id, &name)?;
        return Ok(json!({ "fingerprint": id.fingerprint(), "restored": [], "failed": [] }));
    }
    let mut last = "Couldn't reach any of those servers".to_string();
    let mut got = None;
    for cand in &candidates {
        let url = match discover::discover(cand).await {
            Ok(u) => u,
            Err(e) => { last = e; continue }
        };
        let c = d.client(&url)?;
        match c.recover(&id).await {
            Ok(name) => { got = Some((url, c, name)); break }
            Err(e) => last = e.to_string(),
        }
    }
    let Some((url, c, name)) = got else { return Err(last) };
    d.save_identity(&id, &name)?;
    d.remember_server(&url)?;
    let (mut restored, failed) = restore_list(&d, &c, &id).await;
    restored.insert(0, url);
    publish_list(&d).await;
    Ok(json!({ "fingerprint": id.fingerprint(), "username": name, "restored": restored, "failed": failed }))
}

/// Your recovery code (identity plus up to three servers), shown only when the person asks.
#[tauri::command]
fn identity_recovery(d: tauri::State<Data>) -> R {
    let (id, _) = need_identity(&d)?;
    let mut text = format!("{RECOVERY_PREFIX}|{}", server::b64(&id.seed()));
    for url in d.servers().iter().filter(|u| d.client(u).ok().and_then(|c| c.username()).is_some()).take(3) {
        text.push('|');
        text.push_str(url);
    }
    Ok(json!({ "text": text }))
}

/// Show the recovery words again (the screen asks for a tap first).
#[tauri::command]
fn identity_phrase(d: tauri::State<Data>) -> R {
    let (id, _) = need_identity(&d)?;
    Ok(json!({ "phrase": id.phrase() }))
}

/// Put this phone on a server: `mode` is "register" (a new account, with an invite or the server's setup code) or
/// "recover" (you already have an account there; your identity proves it, no approval needed).
#[tauri::command]
async fn server_add(d: tauri::State<'_, Data>, server: String, username: String, code: String, mode: String) -> R {
    let (id, default_name) = need_identity(&d)?;
    let url = discover::discover(&server).await?;
    let c = d.client(&url)?;
    if c.username().is_some() {
        return Err("This phone already has an account on that server".into());
    }
    let name = if mode == "recover" {
        c.recover(&id).await.map_err(|e| e.to_string())?
    } else {
        let name = valid_username(if username.trim().is_empty() { &default_name } else { &username })?;
        if code.trim().is_empty() {
            return Err("Enter an invite code or the server's setup code".into());
        }
        c.register(&name, &code, Some(&id)).await.map_err(|e| e.to_string())?;
        name
    };
    d.remember_server(&url)?;
    // A new server: if you signed in to an old account, bring back the rest of your list; either way save the list.
    let restored = if mode == "recover" { restore_list(&d, &c, &id).await.0 } else { vec![] };
    publish_list(&d).await;
    Ok(json!({ "server": url, "username": name, "restored": restored }))
}

/// Take one server off this phone: its keys and messages here are deleted and it leaves the saved server list (the
/// next save to your other servers drops it). Your account on the server is not deleted.
#[tauri::command]
async fn server_remove(d: tauri::State<'_, Data>, server: String) -> R {
    let list: Vec<String> = d.servers().into_iter().filter(|u| *u != server).collect();
    std::fs::write(d.servers_file(), json!(list).to_string()).map_err(|e| format!("Can't save: {e}"))?;
    std::fs::remove_dir_all(d.server_dir(&server)).map_err(|e| format!("Couldn't delete everything for that server: {e}"))?;
    publish_list(&d).await;
    Ok(json!({ "ok": true }))
}

/// Wipe every account from this phone: identity, keys, server list and stored messages. Nothing is deleted on any
/// server. `confirm` must be exactly `wipe`.
#[tauri::command]
fn wipe(d: tauri::State<Data>, confirm: String) -> R {
    if confirm != "wipe" {
        return Err("Not confirmed".into());
    }
    secure_store::remove(&d.0);
    let _ = std::fs::remove_file(d.servers_file());
    let failed = std::fs::remove_dir_all(d.0.join("servers")).is_err() && d.0.join("servers").exists();
    Ok(json!({ "ok": !failed }))
}

/// A parsed `beacon-pair:2|server|device key|time|signature|key` QR code from a PC.
struct Scan {
    server: String,
    device_key: String,
    ts: i64,
    signature: String,
    key: [u8; 32],
}

fn parse_scan(text: &str) -> Result<Scan, String> {
    let bad = || "That isn't a Beacon QR code from a PC. On the PC choose “Sign in with my phone”.".to_string();
    let parts: Vec<&str> = text.trim().split('|').collect();
    let ["beacon-pair:2", server, device_key, ts, signature, key] = parts.as_slice() else { return Err(bad()) };
    let key: [u8; 32] = server::unb64(key).and_then(|k| k.try_into().ok()).ok_or_else(bad)?;
    Ok(Scan { server: server.to_string(), device_key: device_key.to_string(), ts: ts.parse().map_err(|_| bad())?, signature: signature.to_string(), key })
}

/// Check a scanned code and say what it asks, so the screen can show the fingerprint to compare. Changes nothing.
#[tauri::command]
fn scan_inspect(d: tauri::State<Data>, text: String) -> R {
    let s = parse_scan(&text)?;
    let ours = d.servers().iter().any(|u| *u == s.server);
    if !ours {
        return Err(format!("This phone isn't on {}. Add that server here first.", s.server.trim_start_matches("https://")));
    }
    let age = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|t| t.as_secs() as i64).unwrap_or(0) - s.ts;
    if age.abs() > 600 {
        return Err("That QR code has expired. Make a new one on the PC.".into());
    }
    Ok(json!({ "server": s.server, "fingerprint": fingerprint_of(&s.device_key) }))
}

/// Approve the PC: add it to your account and hand it your identity, sealed with the key from its QR code (so the
/// server can't read it). Only called after the person has compared the fingerprints and tapped Approve.
#[tauri::command]
async fn approve(d: tauri::State<'_, Data>, text: String) -> R {
    let s = parse_scan(&text)?;
    let (id, _) = need_identity(&d)?;
    if !d.servers().iter().any(|u| *u == s.server) {
        return Err("This phone isn't on that server".into());
    }
    let c = d.client(&s.server)?;
    c.sign_in().await.map_err(|e| e.to_string())?;
    let fingerprint = c.adopt(&s.device_key, s.ts, &s.signature, Some(id.seal(&s.key))).await.map_err(|e| e.to_string())?;
    Ok(json!({ "fingerprint": fingerprint }))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
            std::fs::create_dir_all(&dir)?;
            app.manage(Data(dir));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![status, identity_create, identity_restore, identity_phrase, identity_recovery, server_add, server_remove, wipe, scan_inspect, approve])
        .run(tauri::generate_context!())
        .expect("error while running Lodestone Beacon");
}
