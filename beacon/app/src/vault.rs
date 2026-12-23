//! Your list of servers, kept on the servers themselves (locked with a key from your identity, so they can't read
//! it) so that signing back in on a new PC or phone brings every server back to the home page.
//! Nothing here goes anywhere but to servers you already use.

use crate::Shared;
use lodestone_beacon_client::identity::Identity;
use std::sync::Mutex;
use std::time::{Duration, Instant};

static LAST: Mutex<Option<(String, Instant)>> = Mutex::new(None);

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
    let mut urls: Vec<String> = app.servers.all().into_iter().filter(|(_, c)| c.username().is_some()).map(|(u, _)| u).collect();
    urls.sort();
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
