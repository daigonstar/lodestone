//! Your list of servers, kept on the servers themselves (locked with a key from your identity, so they can't read
//! it) so that signing back in on a new PC or phone brings every server back to the home page.
//! Nothing here goes anywhere but to servers you already use.

use crate::Shared;
use lodestone_beacon_client::identity::Identity;
use std::sync::Mutex;
use std::time::{Duration, Instant};

static LAST: Mutex<Option<(String, Instant)>> = Mutex::new(None);

/// This device's own copy of the list: servers it knows you use (some may not have signed in here yet, e.g. one that
/// was offline during a restore), and servers you took off the list. Kept so a partial restore doesn't shrink the
/// list that gets saved back to your servers.
#[derive(Default, serde::Serialize, serde::Deserialize)]
struct Known {
    servers: Vec<String>,
    removed: Vec<String>,
}

fn known_path() -> std::path::PathBuf {
    crate::data_dir().join("server-list.json")
}

fn load_known() -> Known {
    std::fs::read_to_string(known_path()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

fn save_known(k: &Known) {
    let path = known_path();
    let tmp = path.with_extension("tmp");
    if std::fs::write(&tmp, serde_json::to_string(k).unwrap_or_default()).is_ok() {
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o600));
        }
        let _ = std::fs::rename(&tmp, &path);
    }
}

/// The list to save: servers you have an account on here, plus ones known from a restore, minus ones you removed.
fn wanted(app: &Shared) -> Vec<String> {
    let mut k = load_known();
    let mine: Vec<String> = app.servers.all().into_iter().filter(|(_, c)| c.username().is_some()).map(|(u, _)| u).collect();
    let mut list: Vec<String> = k.servers.iter().chain(mine.iter()).filter(|u| mine.contains(u) || !k.removed.contains(u)).cloned().collect();
    list.sort();
    list.dedup();
    if k.servers != list || k.removed.iter().any(|u| mine.contains(u)) {
        k.servers = list.clone();
        k.removed.retain(|u| !mine.contains(u));
        save_known(&k);
    }
    list
}

/// Take a server off your list (the next save drops it from every server's copy, so it won't come back when you
/// sign in again).
pub fn forget(url: &str) {
    let mut k = load_known();
    k.servers.retain(|u| u != url);
    if !k.removed.iter().any(|u| u == url) {
        k.removed.push(url.to_string());
    }
    save_known(&k);
    *LAST.lock().unwrap() = None;
}

fn my_identity(app: &Shared) -> Option<Identity> {
    app.identity.lock().unwrap().as_ref().map(|(id, _)| Identity::from_seed(id.seed()))
}

fn now_ms() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

/// Save the list of servers you're on to every one of them, when it has changed (and now and then, so a server
/// that was offline catches up). Quiet when there's nothing to do.
pub async fn publish(app: &Shared) {
    let Some(id) = my_identity(app) else { return };
    let urls = wanted(app);
    if urls.is_empty() {
        return;
    }
    let key = urls.join("\n");
    {
        let last = LAST.lock().unwrap();
        if let Some((k, at)) = last.as_ref() {
            if *k == key && at.elapsed() < Duration::from_secs(30 * 60) {
                return;
            }
        }
    }
    let version = now_ms();
    let mut all_ok = true;
    for (url, c) in app.servers.all() {
        if c.username().is_none() {
            continue;
        }
        if !c.server.signed_in() && c.sign_in().await.is_err() {
            all_ok = false;
            continue;
        }
        match c.put_vault(&id, &urls, version).await {
            Ok(()) => {}
            // A newer copy is already there (another device changed the list): keep it, don't overwrite.
            Err(e) if e.to_string().contains("newer copy") => {}
            Err(_) => {
                let _ = url;
                all_ok = false;
            }
        }
    }
    if all_ok {
        *LAST.lock().unwrap() = Some((key, Instant::now()));
    }
}

/// After getting into one server with your identity: read the saved list from it and get into the others too.
/// Returns the servers that came back and the ones that couldn't be reached (they can be retried later).
pub async fn restore_from(app: &Shared, from: &lodestone_beacon_client::Client) -> (Vec<String>, Vec<String>) {
    let Some(id) = my_identity(app) else { return (vec![], vec![]) };
    let Ok(Some((_, list))) = from.get_vault(&id).await else { return (vec![], vec![]) };
    let (mut ok, mut failed) = (vec![], vec![]);
    {
        // Remember the whole list, so servers that can't be reached now stay on it.
        let mut k = load_known();
        for u in &list {
            if !k.servers.contains(u) && !k.removed.contains(u) {
                k.servers.push(u.clone());
            }
        }
        save_known(&k);
    }
    for url in list {
        if app.servers.get(&url).is_some_and(|c| c.username().is_some()) {
            continue;
        }
        let Ok(c) = app.servers.open(&url) else { failed.push(url); continue };
        match c.recover(&id).await {
            Ok(_) => {
                let _ = c.sync().await;
                ok.push(url);
            }
            Err(_) => failed.push(url),
        }
    }
    let _ = app.events.send(serde_json::json!({ "type": "state" }).to_string());
    (ok, failed)
}

/// Forget everything this device knows about your list (after wiping the PC).
pub fn forget_all() {
    let _ = std::fs::remove_file(known_path());
    *LAST.lock().unwrap() = None;
}
