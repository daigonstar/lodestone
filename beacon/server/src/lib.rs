//! Lodestone Beacon server: stores and relays end-to-end encrypted messages for self-hosted communities.
//! The protocol is in beacon/PROTOCOL.md. This program never sees message text: it handles accounts,
//! communities, channels, invites, MLS key packages and the ordered delivery of MLS messages.
//!
//! Settings (environment):
//! - `BEACON_PUBLIC_URL`: the address clients use, e.g. `https://beacon.yourdomain.example` (signed into every
//!   sign-in, so it must match what clients connect to). Default `http://localhost:8080`.
//! - `BEACON_BIND`: where to listen. Default `0.0.0.0:8080` (put HTTPS in front, see compose.yml).
//! - `BEACON_ADMIN_BIND`: where the separate-port Admin Settings UI listens. Default `127.0.0.1:8081`
//!   (set empty to disable; automatically closed if claimed as a BRN Node).
//! - `BEACON_ADMIN_TOKEN`: optional initial one-time admin login token before a password is created.
//! - `BEACON_DATA`: folder for the database. Default `./data`.
//! - `BEACON_ADMIN_ONLY_COMMUNITIES`: `true` to let only server admins create communities. Default `false`.
//! - `BEACON_MAX_FILE_MB`: largest attachment. Default 10.
//! - `BEACON_COMMUNITY_QUOTA_MB`: attachment space per community. Default 2048.
//! - `BEACON_MEDIA_ADDR`: the voice relay's address as clients reach it (`server:port`, UDP). Voice is off
//!   without it.
//! - `BEACON_MEDIA_BIND`: where the voice relay listens. Default `0.0.0.0:7881`.

pub mod admin;
pub mod ai;
pub mod api;
pub mod auth;
pub mod blobs;
pub mod bot_runner;
pub mod bots;
pub mod brn;
pub mod db;
pub mod live;
pub mod netdebug;
pub mod pairing;
pub mod reconnect;
pub mod vault;
pub mod presence;
pub mod runtime_config;
pub mod settings;
pub mod stats;
pub mod util;
pub mod voice;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod tests_brn_admin;

use std::path::Path;
use std::sync::Arc;
use std::time::Instant;

pub struct Config {
    pub public_url: String,
    pub admin_only_communities: bool,
    /// Where encrypted attachments are kept (`<BEACON_DATA>/blobs`).
    pub blob_dir: std::path::PathBuf,
    /// Largest attachment, in bytes (`BEACON_MAX_FILE_MB`, default 10).
    pub max_file: u64,
    /// Attachment quota per community, in bytes (`BEACON_COMMUNITY_QUOTA_MB`, default 2048).
    pub community_quota: u64,
    /// The voice relay's address as clients reach it (`BEACON_MEDIA_ADDR`, `server:port`); voice is off without it.
    pub media_addr: Option<String>,
    /// Where the voice relay listens (`BEACON_MEDIA_BIND`, default `0.0.0.0:7881`).
    pub media_bind: String,
}

pub struct App {
    pub cfg: Config,
    pub db: db::Db,
    pub runtime: runtime_config::RuntimeConfig,
    pub brn: brn::Brn,
    pub live: live::Hub,
    pub limits: util::Limits,
    pub voice: voice::Voice,
    pub started_at: Instant,
    /// Triggers graceful shutdown of the whole server (e.g. BRN `graceful_restart` command).
    pub shutdown_tx: tokio::sync::watch::Sender<bool>,
    /// Triggers immediate shutdown of the separate-port Admin Settings UI (e.g. when claimed as a BRN Node).
    pub admin_shutdown_tx: tokio::sync::watch::Sender<bool>,
    /// Local loopback URL of the main listener (used internally for BRN write forwarding).
    pub local_addr: std::sync::RwLock<Option<String>>,
    /// When each account was last heard from (any signed-in request), for online/offline. Kept in
    /// memory only: after a restart everyone shows offline until their app next checks in.
    pub seen: std::sync::Mutex<std::collections::HashMap<i64, Instant>>,
    /// Short-lived in-memory cache of GIPHY search results so repeated queries don't burn API quota.
    pub giphy_cache: std::sync::Mutex<std::collections::HashMap<String, (Instant, serde_json::Value)>>,
}

pub type Shared = Arc<App>;

impl App {
    /// The canonical public URL bound into client Ed25519 signatures (login, register, pairing,
    /// recovery). On a claimed BRN HA Node this is the OG's public URL so clients can sign in
    /// seamlessly through an Acting Deputy while the OG is offline.
    pub fn canonical_public_url(&self) -> String {
        if self.brn.mode() == brn::BrnMode::Node {
            if let Ok(Some(og_url)) = self.db.get_setting("brn_og_url") {
                if !og_url.trim().is_empty() {
                    return og_url;
                }
            }
        }
        self.cfg.public_url.clone()
    }
}

pub fn app(cfg: Config, db: db::Db) -> Shared {
    app_with_data_dir(cfg, db, None)
}

pub fn app_with_data_dir(cfg: Config, db: db::Db, data_dir: Option<&Path>) -> Shared {
    let runtime = runtime_config::RuntimeConfig::load(&cfg, &db);
    let brn = brn::Brn::init(data_dir, &db);
    if brn.mode() == brn::BrnMode::Og {
        // Ensure upgraded v1 servers that became OG in-place have their own row in `brn_nodes`.
        let _ = brn.promote_to_og(&db, &cfg.public_url);
    }
    let voice = voice::Voice::start(cfg.media_addr.clone(), &cfg.media_bind);
    let (shutdown_tx, _) = tokio::sync::watch::channel(false);
    let (admin_shutdown_tx, _) = tokio::sync::watch::channel(brn.mode() == brn::BrnMode::Node);
    Arc::new(App {
        cfg,
        db,
        runtime,
        brn,
        live: live::Hub::default(),
        limits: util::Limits::default(),
        voice,
        started_at: Instant::now(),
        shutdown_tx,
        admin_shutdown_tx,
        local_addr: std::sync::RwLock::new(None),
        seen: Default::default(),
        giphy_cache: Default::default(),
    })
}

/// Serve the main client + BRN API on an already-bound listener (used by the program and by tests).
pub async fn serve(listener: tokio::net::TcpListener, state: Shared) -> std::io::Result<()> {
    if let Ok(addr) = listener.local_addr() {
        *state.local_addr.write().unwrap() = Some(format!("http://127.0.0.1:{}", addr.port()));
    }
    axum::serve(listener, api::router(state)).await
}

/// Serve the separate-port Admin Settings UI until `admin_shutdown_tx` fires.
pub async fn serve_admin(listener: tokio::net::TcpListener, state: Shared) -> std::io::Result<()> {
    let mut rx = state.admin_shutdown_tx.subscribe();
    if *rx.borrow() {
        return Ok(());
    }
    axum::serve(listener, admin::router(state))
        .with_graceful_shutdown(async move {
            let _ = rx.wait_for(|v| *v).await;
        })
        .await
}
