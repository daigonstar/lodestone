//! Beacon Relay Network (BRN): high-availability clustering, load distribution, and OG/Deputy
//! orchestration for Lodestone Beacon servers.
//!
//! Lifecycle:
//! - A fresh server starts in `wait` mode with both a setup code (to become an `og`) and a
//!   one-time BRN claim code (to be claimed as a `node` by an existing OG).
//! - Registering the first admin account (or promoting via the Settings UI) moves the server to
//!   `og` mode and revokes the claim code.
//! - Being claimed by an OG via `POST /brn/v1/claim` moves the server to `node` mode, revokes the
//!   setup/claim codes, **immediately closes the Admin Settings port (8081)**, imports the cluster
//!   state snapshot, and hands management exclusively to the OG (or Acting Deputy during failover).
//!
//! All inter-node communication uses Ed25519 request signatures (`X-BRN-Node`, `X-BRN-Timestamp`,
//! `X-BRN-Signature`) over standard HTTPS (Cloudflare Tunnel strongly recommended; IP supported).

use crate::db::Db;
use crate::runtime_config::RuntimeSettings;
use crate::util::{b64, b64_decode, hash, new_code, new_id, now, ApiError, ApiResult};
use crate::Shared;
use axum::body::Bytes;
use axum::extract::{Path, Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::routing::{get, post, put};
use axum::{Json, Router};
use ed25519_dalek::{Signature, Signer, SigningKey, VerifyingKey};
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::path::Path as FsPath;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::RwLock;
use std::time::{Duration, Instant};

const BRN_PREFIX: &str = "beacon-brn/v1";
const MAX_SKEW_SECS: i64 = 60;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum BrnMode {
    Wait,
    Og,
    Node,
}

impl BrnMode {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Wait => "wait",
            Self::Og => "og",
            Self::Node => "node",
        }
    }

    pub fn parse(s: &str) -> Self {
        match s {
            "og" => Self::Og,
            "node" => Self::Node,
            _ => Self::Wait,
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct BrnNode {
    pub node_id: String,
    pub public_key: String,
    pub url: String,
    pub role: String,   // "og" | "deputy" | "node"
    pub status: String, // "healthy" | "degraded" | "draining" | "offline"
    pub is_tls: bool,
    pub last_seen: i64,
    pub last_seq: i64,
    pub latency_ms: i64,
    pub version: String,
    pub joined_at: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "target", rename_all = "snake_case")]
pub enum BrnLiveEvent {
    Community { community: String, event: Value },
    Channel { community: String, channel: String, event: Value },
    Device { device: String, event: Value },
}

pub struct Brn {
    signing_key: SigningKey,
    pub public_key: String,
    pub node_id: String,
    mode: RwLock<BrnMode>,
    /// Current active orchestrator node_id (OG normally, or Deputy during failover).
    acting_orchestrator: RwLock<Option<String>>,
    /// Consecutive missed heartbeats to the OG (tracked by Deputy/nodes).
    missed_og_heartbeats: AtomicU32,
    client: reqwest::Client,
}

impl Brn {
    /// Initialise BRN identity and load persisted mode from SQLite.
    /// The node's Ed25519 private key is persisted to `<data_dir>/node.key` (mode `0600`) when
    /// `data_dir` is provided, or generated ephemerally in memory for tests.
    pub fn init(data_dir: Option<&FsPath>, db: &Db) -> Self {
        let signing_key = load_or_create_key(data_dir);
        let public_key = b64(signing_key.verifying_key().as_bytes());
        let node_id = hash(&public_key)[..16].to_string();

        let persisted_mode = db
            .get_setting("brn_mode")
            .ok()
            .flatten()
            .map(|s| BrnMode::parse(&s))
            .unwrap_or_else(|| {
                let accounts: i64 = db
                    .with(|c| c.query_row("SELECT COUNT(*) FROM accounts", [], |r| r.get(0)))
                    .unwrap_or(0);
                if accounts > 0 {
                    let _ = db.set_setting("brn_mode", "og");
                    BrnMode::Og
                } else {
                    BrnMode::Wait
                }
            });

        let acting = db.get_setting("brn_acting_orchestrator").ok().flatten().or_else(|| {
            if persisted_mode == BrnMode::Og {
                Some(node_id.clone())
            } else {
                db.get_setting("brn_og_node_id").ok().flatten()
            }
        });

        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(10))
            .build()
            .expect("HTTP client for BRN");

        Self {
            signing_key,
            public_key,
            node_id,
            mode: RwLock::new(persisted_mode),
            acting_orchestrator: RwLock::new(acting),
            missed_og_heartbeats: AtomicU32::new(0),
            client,
        }
    }

    pub fn node_id(&self) -> &str {
        &self.node_id
    }

    pub fn public_key(&self) -> &str {
        &self.public_key
    }

    pub fn mode(&self) -> BrnMode {
        *self.mode.read().unwrap()
    }

    pub fn mode_str(&self) -> String {
        self.mode().as_str().to_string()
    }

    pub fn acting_orchestrator(&self) -> Option<String> {
        self.acting_orchestrator.read().unwrap().clone()
    }

    pub fn is_active_orchestrator(&self) -> bool {
        match self.mode() {
            BrnMode::Og => self.acting_orchestrator().as_deref() == Some(self.node_id.as_str()) || self.acting_orchestrator().is_none(),
            BrnMode::Node => self.acting_orchestrator().as_deref() == Some(self.node_id.as_str()),
            BrnMode::Wait => true,
        }
    }

    /// Generate a fresh one-time BRN claim code if this server is in `wait` mode.
    pub fn claim_code_if_wait(&self, db: &Db) -> rusqlite::Result<Option<String>> {
        if self.mode() != BrnMode::Wait {
            return Ok(None);
        }
        let code = new_code();
        db.set_setting("brn_claim_code_hash", &hash(&code))?;
        Ok(Some(code))
    }

    /// Transition a `wait` server into `og` mode (called on first admin registration or explicit UI action).
    pub fn promote_to_og(&self, db: &Db, public_url: &str) -> rusqlite::Result<()> {
        let cur = self.mode();
        if cur == BrnMode::Node {
            return Ok(());
        }
        let ts = now();
        let is_tls = public_url.starts_with("https://");
        db.with(|c| {
            c.execute("DELETE FROM server_settings WHERE k = 'brn_claim_code_hash'", [])?;
            c.execute(
                "INSERT INTO server_settings (k, v) VALUES ('brn_mode', 'og') ON CONFLICT(k) DO UPDATE SET v = 'og'",
                [],
            )?;
            c.execute(
                "INSERT INTO server_settings (k, v) VALUES ('brn_og_node_id', ?1) ON CONFLICT(k) DO UPDATE SET v = excluded.v",
                [&self.node_id],
            )?;
            c.execute(
                "INSERT INTO server_settings (k, v) VALUES ('brn_acting_orchestrator', ?1) ON CONFLICT(k) DO UPDATE SET v = excluded.v",
                [&self.node_id],
            )?;
            c.execute(
                "INSERT INTO brn_nodes (node_id, public_key, url, role, status, is_tls, last_seen, last_seq, latency_ms, version, joined_at)
                 VALUES (?1, ?2, ?3, 'og', 'healthy', ?4, ?5, 0, 0, ?6, ?5)
                 ON CONFLICT(node_id) DO UPDATE SET url = excluded.url, role = 'og', status = 'healthy', is_tls = excluded.is_tls, last_seen = excluded.last_seen, version = excluded.version",
                params![self.node_id, self.public_key, public_url, is_tls as i64, ts, env!("CARGO_PKG_VERSION")],
            )?;
            Ok(())
        })?;
        *self.mode.write().unwrap() = BrnMode::Og;
        *self.acting_orchestrator.write().unwrap() = Some(self.node_id.clone());
        Ok(())
    }

    /// Sign an arbitrary BRN protocol message with this node's Ed25519 key.
    pub fn sign(&self, message: &str) -> String {
        b64(&self.signing_key.sign(message.as_bytes()).to_bytes())
    }

    /// Build signed BRN HTTP headers for an outbound inter-node request.
    fn signed_headers(&self, method: &str, path: &str, body: &[u8]) -> [(String, String); 3] {
        let ts = now().to_string();
        let body_hash = sha256_hex(body);
        let msg = format!("{BRN_PREFIX} {method} {path} {ts} {body_hash}");
        let sig = self.sign(&msg);
        [
            ("x-brn-node".into(), self.node_id.clone()),
            ("x-brn-timestamp".into(), ts),
            ("x-brn-signature".into(), sig),
        ]
    }

    /// Send a signed JSON POST to a peer node.
    pub async fn post_signed(&self, peer_url: &str, path: &str, payload: &Value) -> Result<(StatusCode, Value), String> {
        let body = serde_json::to_vec(payload).map_err(|e| e.to_string())?;
        let url = format!("{}{}", peer_url.trim_end_matches('/'), path);
        let mut req = self.client.post(&url).header("content-type", "application/json");
        for (k, v) in self.signed_headers("POST", path, &body) {
            req = req.header(k, v);
        }
        let resp = req.body(body).send().await.map_err(|e| e.to_string())?;
        let status = resp.status();
        let val = resp.json::<Value>().await.unwrap_or(Value::Null);
        Ok((status, val))
    }

    /// Send a signed GET to a peer node.
    pub async fn get_signed(&self, peer_url: &str, path: &str) -> Result<(StatusCode, Value), String> {
        let url = format!("{}{}", peer_url.trim_end_matches('/'), path);
        let mut req = self.client.get(&url);
        for (k, v) in self.signed_headers("GET", path, &[]) {
            req = req.header(k, v);
        }
        let resp = req.send().await.map_err(|e| e.to_string())?;
        let status = resp.status();
        let val = resp.json::<Value>().await.unwrap_or(Value::Null);
        Ok((status, val))
    }

    /// Push a raw encrypted blob to a peer node.
    pub async fn put_blob_signed(&self, peer_url: &str, blob_id: &str, bytes: &[u8]) -> Result<StatusCode, String> {
        let path = format!("/brn/v1/blobs/{blob_id}");
        let url = format!("{}{}", peer_url.trim_end_matches('/'), path);
        let mut req = self.client.put(&url).header("content-type", "application/octet-stream");
        for (k, v) in self.signed_headers("PUT", &path, bytes) {
            req = req.header(k, v);
        }
        let resp = req.body(bytes.to_vec()).send().await.map_err(|e| e.to_string())?;
        Ok(resp.status())
    }

    /// Fetch a raw encrypted blob from a peer node (fallback when not yet locally replicated).
    pub async fn get_blob_signed(&self, peer_url: &str, blob_id: &str) -> Result<Option<Vec<u8>>, String> {
        let path = format!("/brn/v1/blobs/{blob_id}");
        let url = format!("{}{}", peer_url.trim_end_matches('/'), path);
        let mut req = self.client.get(&url);
        for (k, v) in self.signed_headers("GET", &path, &[]) {
            req = req.header(k, v);
        }
        let resp = req.send().await.map_err(|e| e.to_string())?;
        if resp.status() == StatusCode::NOT_FOUND {
            return Ok(None);
        }
        if !resp.status().is_success() {
            return Err(format!("peer returned {}", resp.status()));
        }
        let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
        Ok(Some(bytes.to_vec()))
    }

    /// List all known cluster nodes.
    pub fn list_nodes(&self, db: &Db) -> ApiResult<Vec<BrnNode>> {
        let nodes = db.with(|c| {
            let mut stmt = c.prepare(
                "SELECT node_id, public_key, url, role, status, is_tls, last_seen, last_seq, latency_ms, version, joined_at
                 FROM brn_nodes ORDER BY CASE role WHEN 'og' THEN 0 WHEN 'deputy' THEN 1 ELSE 2 END, joined_at, node_id",
            )?;
            let rows = stmt
                .query_map([], |r| {
                    Ok(BrnNode {
                        node_id: r.get(0)?,
                        public_key: r.get(1)?,
                        url: r.get(2)?,
                        role: r.get(3)?,
                        status: r.get(4)?,
                        is_tls: r.get::<_, i64>(5)? == 1,
                        last_seen: r.get(6)?,
                        last_seq: r.get(7)?,
                        latency_ms: r.get(8)?,
                        version: r.get(9)?,
                        joined_at: r.get(10)?,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;
            Ok(rows)
        })?;
        Ok(nodes)
    }

    /// Healthy, non-draining relay URLs for discovery / client failover.
    pub fn healthy_relay_urls(&self, db: &Db, self_url: &str) -> Vec<String> {
        let Ok(nodes) = self.list_nodes(db) else { return vec![self_url.to_string()] };
        let urls: Vec<String> = nodes
            .into_iter()
            .filter(|n| n.status == "healthy")
            .map(|n| n.url)
            .collect();
        if urls.is_empty() {
            vec![self_url.to_string()]
        } else {
            urls
        }
    }

    /// Return all peer nodes (excluding self) that are not offline.
    pub fn active_peers(&self, db: &Db) -> Vec<BrnNode> {
        self.list_nodes(db)
            .unwrap_or_default()
            .into_iter()
            .filter(|n| n.node_id != self.node_id && n.status != "offline")
            .collect()
    }

    /// Return the URL of the current active orchestrator, if it is another node.
    pub fn remote_orchestrator_url(&self, db: &Db) -> Option<String> {
        if self.is_active_orchestrator() {
            return None;
        }
        let target_id = self.acting_orchestrator()?;
        self.list_nodes(db)
            .ok()?
            .into_iter()
            .find(|n| n.node_id == target_id && n.node_id != self.node_id)
            .map(|n| n.url)
    }

    /// Nominate a Deputy node according to `brn_deputy_mode` (`"auto"` or specific `node_id`).
    /// Returns the nominated Deputy's `node_id`, if any.
    pub fn reconcile_deputy(&self, app: &Shared) -> ApiResult<Option<String>> {
        if self.mode() != BrnMode::Og {
            return Ok(None);
        }
        let wanted = app.runtime.get().brn_deputy_mode;
        let nodes = self.list_nodes(&app.db)?;
        let candidates: Vec<&BrnNode> = nodes
            .iter()
            .filter(|n| n.node_id != self.node_id && n.status == "healthy")
            .collect();
        let chosen = if wanted == "auto" {
            candidates.first().map(|n| n.node_id.clone())
        } else {
            candidates
                .iter()
                .find(|n| n.node_id == wanted)
                .or_else(|| candidates.first())
                .map(|n| n.node_id.clone())
        };
        app.db.with(|c| {
            let tx = c.transaction()?;
            tx.execute("UPDATE brn_nodes SET role = 'node' WHERE role = 'deputy'", [])?;
            if let Some(ref dep) = chosen {
                tx.execute("UPDATE brn_nodes SET role = 'deputy' WHERE node_id = ?1", [dep])?;
            }
            tx.commit()?;
            Ok(())
        })?;
        Ok(chosen)
    }

    /// Broadcast a live event to all active peer nodes (fire-and-forget async task).
    pub fn broadcast_event(&self, app: &Shared, evt: BrnLiveEvent) {
        if self.mode() == BrnMode::Wait {
            return;
        }
        let peers = self.active_peers(&app.db);
        if peers.is_empty() {
            return;
        }
        let app = app.clone();
        let payload = serde_json::to_value(&evt).unwrap_or(Value::Null);
        tokio::spawn(async move {
            for p in peers {
                let _ = app.brn.post_signed(&p.url, "/brn/v1/events", &payload).await;
            }
        });
    }

    /// Asynchronously replicate an encrypted blob to all active peers.
    pub fn replicate_blob(&self, app: &Shared, blob_id: String, bytes: Vec<u8>) {
        if self.mode() == BrnMode::Wait || !app.runtime.get().brn_replicate_blobs {
            return;
        }
        let peers = self.active_peers(&app.db);
        if peers.is_empty() {
            return;
        }
        let app = app.clone();
        tokio::spawn(async move {
            for p in peers {
                let _ = app.brn.put_blob_signed(&p.url, &blob_id, &bytes).await;
            }
        });
    }

    /// Try fetching a missing encrypted blob from active peers and caching it locally.
    pub async fn fetch_blob_from_peers(&self, app: &Shared, blob_id: &str) -> Option<Vec<u8>> {
        if self.mode() == BrnMode::Wait {
            return None;
        }
        for p in self.active_peers(&app.db) {
            if let Ok(Some(bytes)) = self.get_blob_signed(&p.url, blob_id).await {
                let _ = std::fs::create_dir_all(&app.cfg.blob_dir);
                let _ = std::fs::write(app.cfg.blob_dir.join(blob_id), &bytes);
                return Some(bytes);
            }
        }
        None
    }

    /// Record a state mutation in `brn_oplog` and asynchronously push it to all active peers.
    pub fn replicate_state(&self, app: &Shared, op_type: &str) {
        if self.mode() == BrnMode::Wait || !self.is_active_orchestrator() {
            return;
        }
        let peers = self.active_peers(&app.db);
        if peers.is_empty() {
            return;
        }
        let Ok(snapshot) = export_snapshot(&app.db) else { return };
        let Ok(payload_str) = serde_json::to_string(&snapshot) else { return };
        let ts = now();
        let seq: i64 = match app.db.with(|c| {
            c.execute(
                "INSERT INTO brn_oplog (ts, origin_node, op_type, payload) VALUES (?1, ?2, ?3, ?4)",
                params![ts, self.node_id, op_type, payload_str],
            )?;
            let seq = c.last_insert_rowid();
            // Keep oplog bounded to the most recent 200 entries so SQLite stays compact.
            c.execute("DELETE FROM brn_oplog WHERE seq <= ?1", [seq - 200])?;
            Ok(seq)
        }) {
            Ok(s) => s,
            Err(_) => return,
        };
        let body = json!({ "seq": seq, "ts": ts, "origin_node": self.node_id, "op_type": op_type, "snapshot": snapshot });
        let app = app.clone();
        tokio::spawn(async move {
            for p in peers {
                let _ = app.brn.post_signed(&p.url, "/brn/v1/oplog/apply", &body).await;
            }
        });
    }

    /// Synchronous state push used after a forwarded write so the calling node immediately sees
    /// the committed state on its very next read.
    pub async fn replicate_state_sync(&self, app: &Shared, op_type: &str) {
        if self.mode() == BrnMode::Wait || !self.is_active_orchestrator() {
            return;
        }
        let peers = self.active_peers(&app.db);
        if peers.is_empty() {
            return;
        }
        let Ok(snapshot) = export_snapshot(&app.db) else { return };
        let Ok(payload_str) = serde_json::to_string(&snapshot) else { return };
        let ts = now();
        let Ok(seq) = app.db.with(|c| {
            c.execute(
                "INSERT INTO brn_oplog (ts, origin_node, op_type, payload) VALUES (?1, ?2, ?3, ?4)",
                params![ts, self.node_id, op_type, payload_str],
            )?;
            let seq = c.last_insert_rowid();
            c.execute("DELETE FROM brn_oplog WHERE seq <= ?1", [seq - 200])?;
            Ok(seq)
        }) else {
            return;
        };
        let body = json!({ "seq": seq, "ts": ts, "origin_node": self.node_id, "op_type": op_type, "snapshot": snapshot });
        for p in peers {
            let _ = self.post_signed(&p.url, "/brn/v1/oplog/apply", &body).await;
        }
    }

    /// Broadcast the current cluster topology (nodes + acting orchestrator) to all peers.
    pub async fn broadcast_topology(&self, app: &Shared) {
        let Ok(nodes) = self.list_nodes(&app.db) else { return };
        let acting = self.acting_orchestrator().unwrap_or_else(|| self.node_id.clone());
        let body = json!({ "acting_orchestrator": acting, "nodes": nodes });
        for p in self.active_peers(&app.db) {
            let _ = self.post_signed(&p.url, "/brn/v1/topology", &body).await;
        }
    }

    /// Claim an unclaimed Beacon server (in `wait` mode) and add it as an HA Node.
    pub async fn claim_node(&self, app: &Shared, target_url: &str, claim_code: &str) -> ApiResult<BrnNode> {
        // Auto-promote to OG if still in wait mode when claiming the first node.
        if self.mode() == BrnMode::Wait {
            self.promote_to_og(&app.db, &app.cfg.public_url)?;
        }
        if self.mode() != BrnMode::Og {
            return Err(ApiError::forbidden("Only the OG orchestrator can claim new nodes"));
        }
        let target_url = target_url.trim().trim_end_matches('/').to_string();
        if !target_url.starts_with("https://") && !target_url.starts_with("http://") {
            return Err(ApiError::bad("Node URL must start with https:// (Cloudflare Tunnel recommended) or http://"));
        }
        let is_tls = target_url.starts_with("https://");
        if !is_tls && !app.runtime.get().brn_allow_insecure_ip {
            return Err(ApiError::bad("Plain HTTP/IP nodes are disabled in server settings; use an HTTPS Cloudflare Tunnel domain"));
        }
        let code = claim_code.trim();
        if code.is_empty() {
            return Err(ApiError::bad("Claim code is required"));
        }

        let snapshot = export_snapshot(&app.db)?;
        let nodes = self.list_nodes(&app.db)?;
        let claim_sig = self.sign(&format!("{BRN_PREFIX} claim {} {} {}", self.node_id, app.cfg.public_url, code));
        let req_body = json!({
            "og_node_id": self.node_id,
            "og_public_key": self.public_key,
            "og_url": app.cfg.public_url,
            "claim_code": code,
            "signature": claim_sig,
            "nodes": nodes,
            "snapshot": snapshot,
        });

        let started = Instant::now();
        let resp = self
            .client
            .post(format!("{target_url}/brn/v1/claim"))
            .json(&req_body)
            .send()
            .await
            .map_err(|e| ApiError(StatusCode::BAD_GATEWAY, format!("Could not reach candidate node: {e}")))?;
        let latency_ms = started.elapsed().as_millis() as i64;
        let status = resp.status();
        let val: Value = resp.json().await.unwrap_or(Value::Null);
        if !status.is_success() {
            let msg = val["error"].as_str().unwrap_or("Candidate node refused claim");
            return Err(ApiError(status, msg.to_string()));
        }

        let node_id = val["node_id"].as_str().ok_or_else(|| ApiError::bad("Candidate did not return node_id"))?.to_string();
        let public_key = val["public_key"].as_str().ok_or_else(|| ApiError::bad("Candidate did not return public_key"))?.to_string();
        let version = val["version"].as_str().unwrap_or("").to_string();
        let ts = now();

        app.db.with(|c| {
            c.execute(
                "INSERT INTO brn_nodes (node_id, public_key, url, role, status, is_tls, last_seen, last_seq, latency_ms, version, joined_at)
                 VALUES (?1, ?2, ?3, 'node', 'healthy', ?4, ?5, 0, ?6, ?7, ?5)
                 ON CONFLICT(node_id) DO UPDATE SET public_key = excluded.public_key, url = excluded.url, status = 'healthy', is_tls = excluded.is_tls, last_seen = excluded.last_seen, latency_ms = excluded.latency_ms, version = excluded.version",
                params![node_id, public_key, target_url, is_tls as i64, ts, latency_ms, version],
            )?;
            Ok(())
        })?;

        self.reconcile_deputy(app)?;
        self.broadcast_topology(app).await;

        let added = self
            .list_nodes(&app.db)?
            .into_iter()
            .find(|n| n.node_id == node_id)
            .ok_or_else(|| ApiError::not_found("Node disappeared"))?;
        Ok(added)
    }

    /// Push a signed orchestration command to a specific node or `"all"` nodes.
    pub async fn issue_command(&self, app: &Shared, target: &str, command: &str, payload: Value) -> ApiResult<Value> {
        if !self.is_active_orchestrator() {
            return Err(ApiError::forbidden("Only the active orchestrator (OG or Acting Deputy) can issue commands"));
        }
        if !["sync_config", "set_drain", "graceful_restart", "resync"].contains(&command) {
            return Err(ApiError::bad("Unsupported command; use sync_config, set_drain, graceful_restart or resync"));
        }
        let peers: Vec<BrnNode> = self
            .list_nodes(&app.db)?
            .into_iter()
            .filter(|n| n.node_id != self.node_id && (target == "all" || n.node_id == target))
            .collect();
        if peers.is_empty() {
            return Err(ApiError::not_found("No matching peer nodes"));
        }
        let mut results = Vec::new();
        for p in peers {
            let cmd_id = new_id();
            let ts = now();
            let cmd_payload = if command == "sync_config" {
                json!({ "runtime": app.runtime.get() })
            } else {
                payload.clone()
            };
            let _ = app.db.with(|c| {
                c.execute(
                    "INSERT INTO brn_commands (id, target_node, command, payload, issued_by, issued_at, status)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'sent')",
                    params![cmd_id, p.node_id, command, cmd_payload.to_string(), self.node_id, ts],
                )
            });
            let body = json!({ "id": cmd_id, "command": command, "payload": cmd_payload });
            let ok = match self.post_signed(&p.url, "/brn/v1/command", &body).await {
                Ok((st, _)) if st.is_success() => {
                    let _ = app.db.with(|c| c.execute("UPDATE brn_commands SET status = 'acked', acked_at = ?2 WHERE id = ?1", params![cmd_id, now()]));
                    if command == "set_drain" {
                        let draining = payload["drain"].as_bool().unwrap_or(true);
                        let st_str = if draining { "draining" } else { "healthy" };
                        let _ = app.db.with(|c| c.execute("UPDATE brn_nodes SET status = ?2 WHERE node_id = ?1", params![p.node_id, st_str]));
                    }
                    true
                }
                _ => {
                    let _ = app.db.with(|c| c.execute("UPDATE brn_commands SET status = 'failed' WHERE id = ?1", [&cmd_id]));
                    false
                }
            };
            results.push(json!({ "node_id": p.node_id, "command_id": cmd_id, "ok": ok }));
        }
        Ok(json!({ "results": results }))
    }

    /// Run a single heartbeat/failover tick (callable directly by background loop and tests).
    pub async fn tick_once(&self, app: &Shared) {
        match self.mode() {
            BrnMode::Wait => {}
            BrnMode::Og => {
                // Check if a Deputy took over while we were offline; if so, recover oplog and reclaim.
                let nodes = self.list_nodes(&app.db).unwrap_or_default();
                let my_seq = latest_oplog_seq(&app.db);
                for n in nodes.iter().filter(|n| n.node_id != self.node_id) {
                    let started = Instant::now();
                    if let Ok((st, val)) = self.get_signed(&n.url, "/brn/v1/status").await {
                        let lat = started.elapsed().as_millis() as i64;
                        if st.is_success() {
                            let peer_acting = val["acting_orchestrator"].as_str().unwrap_or("");
                            let peer_seq = val["last_seq"].as_i64().unwrap_or(0);
                            if peer_acting == n.node_id && peer_seq > my_seq {
                                // Deputy served writes while OG was down: pull missed oplog entries.
                                if let Ok((os, oval)) = self.get_signed(&n.url, &format!("/brn/v1/oplog?after={my_seq}")).await {
                                    if os.is_success() {
                                        if let Some(entries) = oval["entries"].as_array() {
                                            if let Some(last) = entries.last() {
                                                if let Some(snap) = last.get("snapshot") {
                                                    let _ = import_snapshot(&app.db, snap);
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                            let _ = app.db.with(|c| {
                                c.execute(
                                    "UPDATE brn_nodes SET status = CASE WHEN status = 'draining' THEN 'draining' ELSE 'healthy' END, last_seen = ?2, latency_ms = ?3 WHERE node_id = ?1",
                                    params![n.node_id, now(), lat],
                                )
                            });
                        }
                    } else {
                        let misses = app.runtime.get().brn_failover_misses as i64;
                        let hb = app.runtime.get().brn_heartbeat_secs as i64;
                        if now() - n.last_seen > hb * misses {
                            let _ = app.db.with(|c| c.execute("UPDATE brn_nodes SET status = 'offline' WHERE node_id = ?1", [&n.node_id]));
                        }
                    }
                }
                // Ensure OG is active orchestrator and Deputy is nominated.
                *self.acting_orchestrator.write().unwrap() = Some(self.node_id.clone());
                let _ = app.db.set_setting("brn_acting_orchestrator", &self.node_id);
                let _ = self.reconcile_deputy(app);
                self.broadcast_topology(app).await;
            }
            BrnMode::Node => {
                let og_id = app.db.get_setting("brn_og_node_id").ok().flatten();
                let og_url = app.db.get_setting("brn_og_url").ok().flatten();
                let my_role = self
                    .list_nodes(&app.db)
                    .ok()
                    .and_then(|ns| ns.into_iter().find(|n| n.node_id == self.node_id))
                    .map(|n| n.role)
                    .unwrap_or_else(|| "node".into());

                if let (Some(og_id), Some(og_url)) = (og_id, og_url) {
                    let hb_body = json!({
                        "node_id": self.node_id,
                        "status": if app.runtime.get().maintenance_mode { "draining" } else { "healthy" },
                        "last_seq": latest_oplog_seq(&app.db),
                        "version": env!("CARGO_PKG_VERSION"),
                        "active_ws": app.live.connection_count(),
                        "active_calls": app.voice.active_participants(),
                    });
                    match self.post_signed(&og_url, "/brn/v1/heartbeat", &hb_body).await {
                        Ok((st, val)) if st.is_success() => {
                            self.missed_og_heartbeats.store(0, Ordering::Relaxed);
                            // OG is alive: ensure OG is orchestrator (if we were Acting Deputy, hand back).
                            *self.acting_orchestrator.write().unwrap() = Some(og_id.clone());
                            let _ = app.db.set_setting("brn_acting_orchestrator", &og_id);
                            if let Some(nodes_val) = val.get("nodes") {
                                apply_nodes_list(&app.db, nodes_val);
                            }
                        }
                        _ => {
                            let misses = self.missed_og_heartbeats.fetch_add(1, Ordering::Relaxed) + 1;
                            let threshold = app.runtime.get().brn_failover_misses;
                            if misses >= threshold && my_role == "deputy" && !self.is_active_orchestrator() {
                                // Promote Deputy to Acting Orchestrator!
                                *self.acting_orchestrator.write().unwrap() = Some(self.node_id.clone());
                                let _ = app.db.set_setting("brn_acting_orchestrator", &self.node_id);
                                let _ = app.db.with(|c| c.execute("UPDATE brn_nodes SET status = 'offline' WHERE node_id = ?1", [&og_id]));
                                println!("Lodestone Beacon BRN: OG unreachable ({misses} missed heartbeats); Deputy {} assuming orchestration duties", self.node_id);
                                self.broadcast_topology(app).await;
                            }
                        }
                    }
                }
            }
        }
    }

    /// Spawn the background BRN heartbeat & failover loop.
    pub fn spawn_background(app: Shared) {
        tokio::spawn(async move {
            loop {
                let secs = app.runtime.get().brn_heartbeat_secs.max(2);
                tokio::time::sleep(Duration::from_secs(secs)).await;
                if app.brn.mode() != BrnMode::Wait {
                    app.brn.tick_once(&app).await;
                }
            }
        });
    }
}

// ---------- BRN HTTP router (/brn/v1/*) ----------

pub fn router() -> Router<Shared> {
    Router::new()
        .route("/brn/v1/claim", post(handle_claim))
        .route("/brn/v1/status", get(handle_status))
        .route("/brn/v1/heartbeat", post(handle_heartbeat))
        .route("/brn/v1/topology", post(handle_topology))
        .route("/brn/v1/events", post(handle_events))
        .route("/brn/v1/oplog", get(handle_get_oplog))
        .route("/brn/v1/oplog/apply", post(handle_apply_oplog))
        .route("/brn/v1/command", post(handle_command))
        .route("/brn/v1/forward", post(handle_forward))
        .route("/brn/v1/blobs/{id}", put(handle_put_blob).get(handle_get_blob))
}

/// Verify an inbound signed BRN request from a registered cluster node.
fn verify_peer_request(app: &Shared, headers: &HeaderMap, method: &str, path: &str, body: &[u8]) -> ApiResult<String> {
    let node_id = headers
        .get("x-brn-node")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| ApiError::unauthorized("Missing X-BRN-Node"))?;
    let ts_str = headers
        .get("x-brn-timestamp")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| ApiError::unauthorized("Missing X-BRN-Timestamp"))?;
    let sig_str = headers
        .get("x-brn-signature")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| ApiError::unauthorized("Missing X-BRN-Signature"))?;

    let ts: i64 = ts_str.parse().map_err(|_| ApiError::unauthorized("Invalid timestamp"))?;
    if (now() - ts).abs() > MAX_SKEW_SECS {
        return Err(ApiError::unauthorized("BRN request timestamp outside replay window"));
    }

    let pub_key: Option<String> = app.db.with(|c| {
        c.query_row("SELECT public_key FROM brn_nodes WHERE node_id = ?1", [node_id], |r| r.get(0))
            .optional()
    })?;
    let pub_key = pub_key.ok_or_else(|| ApiError::unauthorized("Unknown BRN node"))?;

    let msg = format!("{BRN_PREFIX} {method} {path} {ts_str} {}", sha256_hex(body));
    verify_ed25519(&pub_key, &msg, sig_str)?;
    Ok(node_id.to_string())
}

#[derive(Deserialize)]
struct ClaimReq {
    og_node_id: String,
    og_public_key: String,
    og_url: String,
    claim_code: String,
    signature: String,
    nodes: Value,
    snapshot: Value,
}

/// `POST /brn/v1/claim`: Claim an unclaimed (`wait` mode) server as a BRN Node.
/// Immediately closes the Admin Settings listener (port 8081) on success.
async fn handle_claim(State(app): State<Shared>, Json(r): Json<ClaimReq>) -> ApiResult<Json<Value>> {
    if app.brn.mode() != BrnMode::Wait {
        return Err(ApiError::conflict("This server is already claimed or active as an OG"));
    }
    let accounts: i64 = app.db.with(|c| c.query_row("SELECT COUNT(*) FROM accounts", [], |r| r.get(0)))?;
    if accounts > 0 {
        return Err(ApiError::conflict("This server already has accounts and cannot be claimed as a node"));
    }
    let expected_hash = app
        .db
        .get_setting("brn_claim_code_hash")?
        .ok_or_else(|| ApiError::forbidden("No active BRN claim code on this server"))?;
    if !constant_time_eq(hash(r.claim_code.trim()).as_bytes(), expected_hash.as_bytes()) {
        return Err(ApiError::forbidden("Invalid BRN claim code"));
    }
    // Verify OG's signature over the claim request.
    let expected_og_id = hash(&r.og_public_key)[..16].to_string();
    if expected_og_id != r.og_node_id {
        return Err(ApiError::bad("OG node_id does not match og_public_key"));
    }
    let msg = format!("{BRN_PREFIX} claim {} {} {}", r.og_node_id, r.og_url, r.claim_code.trim());
    verify_ed25519(&r.og_public_key, &msg, &r.signature)?;

    // Import snapshot and transition to `node` mode atomically.
    import_snapshot(&app.db, &r.snapshot)?;
    let ts = now();
    let is_tls = app.cfg.public_url.starts_with("https://");
    app.db.with(|c| {
        c.execute("DELETE FROM setup", [])?;
        c.execute("DELETE FROM admin_sessions", [])?;
        c.execute("DELETE FROM server_settings WHERE k IN ('brn_claim_code_hash', 'admin_bootstrap_hash')", [])?;
        c.execute("INSERT INTO server_settings (k, v) VALUES ('brn_mode', 'node') ON CONFLICT(k) DO UPDATE SET v = 'node'", [])?;
        c.execute("INSERT INTO server_settings (k, v) VALUES ('brn_og_node_id', ?1) ON CONFLICT(k) DO UPDATE SET v = excluded.v", [&r.og_node_id])?;
        c.execute("INSERT INTO server_settings (k, v) VALUES ('brn_og_url', ?1) ON CONFLICT(k) DO UPDATE SET v = excluded.v", [&r.og_url])?;
        c.execute("INSERT INTO server_settings (k, v) VALUES ('brn_og_public_key', ?1) ON CONFLICT(k) DO UPDATE SET v = excluded.v", [&r.og_public_key])?;
        c.execute("INSERT INTO server_settings (k, v) VALUES ('brn_acting_orchestrator', ?1) ON CONFLICT(k) DO UPDATE SET v = excluded.v", [&r.og_node_id])?;
        Ok(())
    })?;
    apply_nodes_list(&app.db, &r.nodes);
    app.db.with(|c| {
        c.execute(
            "INSERT INTO brn_nodes (node_id, public_key, url, role, status, is_tls, last_seen, last_seq, latency_ms, version, joined_at)
             VALUES (?1, ?2, ?3, 'node', 'healthy', ?4, ?5, 0, 0, ?6, ?5)
             ON CONFLICT(node_id) DO UPDATE SET url = excluded.url, status = 'healthy', last_seen = excluded.last_seen, version = excluded.version",
            params![app.brn.node_id, app.brn.public_key, app.cfg.public_url, is_tls as i64, ts, env!("CARGO_PKG_VERSION")],
        )?;
        Ok(())
    })?;

    *app.brn.mode.write().unwrap() = BrnMode::Node;
    *app.brn.acting_orchestrator.write().unwrap() = Some(r.og_node_id.clone());

    // Immediately shut down the local Admin Settings listener (port 8081): this node is now
    // managed exclusively by the OG (or Acting Deputy).
    let _ = app.admin_shutdown_tx.send(true);
    println!("Lodestone Beacon BRN: claimed as HA Node {} by OG {}; admin port closed.", app.brn.node_id, r.og_node_id);

    Ok(Json(json!({
        "ok": true,
        "node_id": app.brn.node_id,
        "public_key": app.brn.public_key,
        "version": env!("CARGO_PKG_VERSION"),
    })))
}

async fn handle_status(State(app): State<Shared>, headers: HeaderMap) -> ApiResult<Json<Value>> {
    verify_peer_request(&app, &headers, "GET", "/brn/v1/status", &[])?;
    Ok(Json(json!({
        "node_id": app.brn.node_id,
        "mode": app.brn.mode_str(),
        "acting_orchestrator": app.brn.acting_orchestrator(),
        "last_seq": latest_oplog_seq(&app.db),
        "version": env!("CARGO_PKG_VERSION"),
    })))
}

async fn handle_heartbeat(State(app): State<Shared>, headers: HeaderMap, body: Bytes) -> ApiResult<Json<Value>> {
    let sender = verify_peer_request(&app, &headers, "POST", "/brn/v1/heartbeat", &body)?;
    let r: Value = serde_json::from_slice(&body).map_err(|_| ApiError::bad("Invalid JSON"))?;
    let status = r["status"].as_str().unwrap_or("healthy");
    let last_seq = r["last_seq"].as_i64().unwrap_or(0);
    let version = r["version"].as_str().unwrap_or("");
    app.db.with(|c| {
        c.execute(
            "UPDATE brn_nodes SET status = ?2, last_seen = ?3, last_seq = ?4, version = ?5 WHERE node_id = ?1",
            params![sender, status, now(), last_seq, version],
        )
    })?;
    let nodes = app.brn.list_nodes(&app.db)?;
    Ok(Json(json!({
        "ok": true,
        "acting_orchestrator": app.brn.acting_orchestrator(),
        "nodes": nodes,
    })))
}

async fn handle_topology(State(app): State<Shared>, headers: HeaderMap, body: Bytes) -> ApiResult<Json<Value>> {
    verify_peer_request(&app, &headers, "POST", "/brn/v1/topology", &body)?;
    let r: Value = serde_json::from_slice(&body).map_err(|_| ApiError::bad("Invalid JSON"))?;
    if let Some(acting) = r["acting_orchestrator"].as_str() {
        *app.brn.acting_orchestrator.write().unwrap() = Some(acting.to_string());
        let _ = app.db.set_setting("brn_acting_orchestrator", acting);
    }
    if let Some(nodes) = r.get("nodes") {
        apply_nodes_list(&app.db, nodes);
    }
    Ok(Json(json!({ "ok": true })))
}

async fn handle_events(State(app): State<Shared>, headers: HeaderMap, body: Bytes) -> ApiResult<Json<Value>> {
    verify_peer_request(&app, &headers, "POST", "/brn/v1/events", &body)?;
    let evt: BrnLiveEvent = serde_json::from_slice(&body).map_err(|_| ApiError::bad("Invalid event payload"))?;
    match evt {
        BrnLiveEvent::Community { community, event } => app.live.to_community_local(&app, &community, &event),
        BrnLiveEvent::Channel { community, channel, event } => app.live.to_channel_local(&app, &community, &channel, &event),
        BrnLiveEvent::Device { device, event } => app.live.to_device_local(&device, &event),
    }
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct OplogQuery {
    #[serde(default)]
    after: i64,
}

async fn handle_get_oplog(State(app): State<Shared>, headers: HeaderMap, Query(q): Query<OplogQuery>) -> ApiResult<Json<Value>> {
    let path = format!("/brn/v1/oplog?after={}", q.after);
    verify_peer_request(&app, &headers, "GET", &path, &[])?;
    let entries: Vec<Value> = app.db.with(|c| {
        let mut stmt = c.prepare("SELECT seq, ts, origin_node, op_type, payload FROM brn_oplog WHERE seq > ?1 ORDER BY seq LIMIT 100")?;
        let rows = stmt
            .query_map([q.after], |r| {
                let raw: String = r.get(4)?;
                let snap: Value = serde_json::from_str(&raw).unwrap_or(Value::Null);
                Ok(json!({
                    "seq": r.get::<_, i64>(0)?,
                    "ts": r.get::<_, i64>(1)?,
                    "origin_node": r.get::<_, String>(2)?,
                    "op_type": r.get::<_, String>(3)?,
                    "snapshot": snap,
                }))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    })?;
    Ok(Json(json!({ "entries": entries })))
}

async fn handle_apply_oplog(State(app): State<Shared>, headers: HeaderMap, body: Bytes) -> ApiResult<Json<Value>> {
    verify_peer_request(&app, &headers, "POST", "/brn/v1/oplog/apply", &body)?;
    let r: Value = serde_json::from_slice(&body).map_err(|_| ApiError::bad("Invalid JSON"))?;
    let seq = r["seq"].as_i64().unwrap_or(0);
    let ts = r["ts"].as_i64().unwrap_or_else(now);
    let origin = r["origin_node"].as_str().unwrap_or("");
    let op_type = r["op_type"].as_str().unwrap_or("sync");
    if let Some(snap) = r.get("snapshot") {
        import_snapshot(&app.db, snap)?;
        let _ = app.db.with(|c| {
            c.execute(
                "INSERT OR REPLACE INTO brn_oplog (seq, ts, origin_node, op_type, payload) VALUES (?1, ?2, ?3, ?4, ?5)",
                params![seq, ts, origin, op_type, snap.to_string()],
            )
        });
        // Reload runtime settings in case they changed in the snapshot.
        if let Ok(Some(raw)) = app.db.get_setting(crate::runtime_config::RUNTIME_KEY) {
            if let Ok(parsed) = serde_json::from_str::<RuntimeSettings>(&raw) {
                let _ = app.runtime.replace(&app.db, parsed);
            }
        }
    }
    Ok(Json(json!({ "ok": true, "seq": seq })))
}

async fn handle_command(State(app): State<Shared>, headers: HeaderMap, body: Bytes) -> ApiResult<Json<Value>> {
    let sender = verify_peer_request(&app, &headers, "POST", "/brn/v1/command", &body)?;
    let r: Value = serde_json::from_slice(&body).map_err(|_| ApiError::bad("Invalid JSON"))?;
    let command = r["command"].as_str().unwrap_or("");
    let payload = &r["payload"];
    match command {
        "sync_config" => {
            if let Some(rt_val) = payload.get("runtime") {
                let next: RuntimeSettings = serde_json::from_value(rt_val.clone()).map_err(|_| ApiError::bad("Invalid runtime settings"))?;
                app.runtime.replace(&app.db, next)?;
            }
        }
        "set_drain" => {
            let drain = payload["drain"].as_bool().unwrap_or(true);
            let mut cur = app.runtime.get();
            cur.maintenance_mode = drain;
            app.runtime.replace(&app.db, cur)?;
        }
        "graceful_restart" => {
            println!("Lodestone Beacon BRN: received graceful_restart command from orchestrator {sender}");
            let tx = app.shutdown_tx.clone();
            tokio::spawn(async move {
                tokio::time::sleep(Duration::from_millis(250)).await;
                let _ = tx.send(true);
            });
        }
        "resync" => {
            // Pull latest snapshot from sender if available.
            if let Some(peer) = app.brn.list_nodes(&app.db)?.into_iter().find(|n| n.node_id == sender) {
                let app2 = app.clone();
                tokio::spawn(async move {
                    if let Ok((st, val)) = app2.brn.get_signed(&peer.url, "/brn/v1/oplog?after=0").await {
                        if st.is_success() {
                            if let Some(last) = val["entries"].as_array().and_then(|a| a.last()) {
                                if let Some(snap) = last.get("snapshot") {
                                    let _ = import_snapshot(&app2.db, snap);
                                }
                            }
                        }
                    }
                });
            }
        }
        _ => return Err(ApiError::bad("Unknown orchestration command")),
    }
    Ok(Json(json!({ "ok": true, "command": command })))
}

#[derive(Deserialize)]
struct ForwardReq {
    method: String,
    path: String,
    authorization: Option<String>,
    body: Value,
}

/// `POST /brn/v1/forward`: Executes a client write forwarded from a non-orchestrator node on this
/// active Orchestrator, then replicates the updated state back to all nodes.
async fn handle_forward(State(app): State<Shared>, headers: HeaderMap, body: Bytes) -> ApiResult<Json<Value>> {
    verify_peer_request(&app, &headers, "POST", "/brn/v1/forward", &body)?;
    if !app.brn.is_active_orchestrator() {
        return Err(ApiError(StatusCode::SERVICE_UNAVAILABLE, "This node is not the active orchestrator".into()));
    }
    let f: ForwardReq = serde_json::from_slice(&body).map_err(|_| ApiError::bad("Invalid forward request"))?;
    let base = app
        .local_addr
        .read()
        .unwrap()
        .clone()
        .ok_or_else(|| ApiError(StatusCode::SERVICE_UNAVAILABLE, "Local listener address not bound".into()))?;
    let method = reqwest::Method::from_bytes(f.method.as_bytes()).map_err(|_| ApiError::bad("Invalid HTTP method"))?;
    let url = format!("{base}{}", f.path);
    let mut req = app
        .brn
        .client
        .request(method, &url)
        .header("content-type", "application/json")
        .header("x-brn-forwarded", "1");
    if let Some(auth) = &f.authorization {
        req = req.header("authorization", auth);
    }
    if !f.body.is_null() {
        req = req.body(f.body.to_string());
    }
    let resp = req
        .send()
        .await
        .map_err(|e| ApiError(StatusCode::BAD_GATEWAY, format!("Local forward dispatch failed: {e}")))?;
    let status = resp.status();
    let val: Value = resp.json().await.unwrap_or(Value::Null);

    if status.is_success() {
        app.brn.replicate_state_sync(&app, &format!("forward:{} {}", f.method, f.path)).await;
    }

    Ok(Json(json!({ "status": status.as_u16(), "body": val })))
}

async fn handle_put_blob(State(app): State<Shared>, headers: HeaderMap, Path(id): Path<String>, body: Bytes) -> ApiResult<Json<Value>> {
    let path = format!("/brn/v1/blobs/{id}");
    verify_peer_request(&app, &headers, "PUT", &path, &body)?;
    if id.len() != 24 || !id.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(ApiError::bad("Invalid blob ID"));
    }
    std::fs::create_dir_all(&app.cfg.blob_dir).map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, format!("storage: {e}")))?;
    let tmp = app.cfg.blob_dir.join(format!("{id}.part"));
    std::fs::write(&tmp, &body)
        .and_then(|_| std::fs::rename(&tmp, app.cfg.blob_dir.join(&id)))
        .map_err(|e| {
            let _ = std::fs::remove_file(&tmp);
            ApiError(StatusCode::INTERNAL_SERVER_ERROR, format!("storage: {e}"))
        })?;
    Ok(Json(json!({ "ok": true })))
}

async fn handle_get_blob(State(app): State<Shared>, headers: HeaderMap, Path(id): Path<String>) -> ApiResult<Bytes> {
    let path = format!("/brn/v1/blobs/{id}");
    verify_peer_request(&app, &headers, "GET", &path, &[])?;
    if id.len() != 24 || !id.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(ApiError::not_found("No such blob"));
    }
    let bytes = std::fs::read(app.cfg.blob_dir.join(&id)).map_err(|_| ApiError::not_found("No such blob"))?;
    Ok(Bytes::from(bytes))
}

/// Forward a client write from a non-orchestrator node to the active Orchestrator.
/// Returns `Ok(Some((status, json)))` if forwarded, or `Ok(None)` if this node should execute locally.
pub async fn maybe_forward_write(
    app: &Shared,
    headers: &HeaderMap,
    method: &str,
    path: &str,
    body: Value,
) -> ApiResult<Option<(StatusCode, Value)>> {
    if headers.contains_key("x-brn-forwarded") {
        return Ok(None);
    }
    let Some(orch_url) = app.brn.remote_orchestrator_url(&app.db) else {
        return Ok(None);
    };
    let auth = headers.get("authorization").and_then(|v| v.to_str().ok()).map(str::to_string);
    let payload = json!({
        "method": method,
        "path": path,
        "authorization": auth,
        "body": body,
    });
    let (st, val) = app
        .brn
        .post_signed(&orch_url, "/brn/v1/forward", &payload)
        .await
        .map_err(|e| ApiError(StatusCode::BAD_GATEWAY, format!("Orchestrator unreachable: {e}")))?;
    if !st.is_success() {
        let msg = val["error"].as_str().unwrap_or("Orchestrator rejected forwarded request");
        return Err(ApiError(st, msg.to_string()));
    }
    let code = StatusCode::from_u16(val["status"].as_u64().unwrap_or(500) as u16).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
    Ok(Some((code, val["body"].clone())))
}

// ---------- snapshot export / import ----------

fn latest_oplog_seq(db: &Db) -> i64 {
    db.with(|c| c.query_row("SELECT COALESCE(MAX(seq), 0) FROM brn_oplog", [], |r| r.get(0)))
        .unwrap_or(0)
}

fn apply_nodes_list(db: &Db, nodes_val: &Value) {
    let Ok(list) = serde_json::from_value::<Vec<BrnNode>>(nodes_val.clone()) else { return };
    let _ = db.with(|c| {
        let tx = c.transaction()?;
        for n in list {
            tx.execute(
                "INSERT INTO brn_nodes (node_id, public_key, url, role, status, is_tls, last_seen, last_seq, latency_ms, version, joined_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
                 ON CONFLICT(node_id) DO UPDATE SET public_key = excluded.public_key, url = excluded.url, role = excluded.role, status = excluded.status, is_tls = excluded.is_tls, last_seen = excluded.last_seen, last_seq = excluded.last_seq, latency_ms = excluded.latency_ms, version = excluded.version",
                params![n.node_id, n.public_key, n.url, n.role, n.status, n.is_tls as i64, n.last_seen, n.last_seq, n.latency_ms, n.version, n.joined_at],
            )?;
        }
        tx.commit()
    });
}

/// Export all replicated cluster tables as a portable JSON snapshot.
pub fn export_snapshot(db: &Db) -> ApiResult<Value> {
    let snap = db.with(|c| {
        let accounts: Vec<Value> = c
            .prepare("SELECT id, username, server_admin, created, status, status_text, identity_key FROM accounts")?
            .query_map([], |r| Ok(json!([r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?, r.get::<_, i64>(3)?, r.get::<_, String>(4)?, r.get::<_, String>(5)?, r.get::<_, Option<String>>(6)?])))?
            .collect::<Result<_, _>>()?;
        let devices: Vec<Value> = c
            .prepare("SELECT key, account, created FROM devices")?
            .query_map([], |r| Ok(json!([r.get::<_, String>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?])))?
            .collect::<Result<_, _>>()?;
        let sessions: Vec<Value> = c
            .prepare("SELECT token_hash, device_key, expires FROM sessions")?
            .query_map([], |r| Ok(json!([r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?])))?
            .collect::<Result<_, _>>()?;
        let communities: Vec<Value> = c
            .prepare("SELECT id, name, owner, created, description, icon, icon_type, banner, banner_type, quota_mb, max_file_mb FROM communities")?
            .query_map([], |r| {
                let icon: Option<Vec<u8>> = r.get(5)?;
                let banner: Option<Vec<u8>> = r.get(7)?;
                Ok(json!([
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, i64>(2)?,
                    r.get::<_, i64>(3)?,
                    r.get::<_, String>(4)?,
                    icon.map(|b| b64(&b)),
                    r.get::<_, Option<String>>(6)?,
                    banner.map(|b| b64(&b)),
                    r.get::<_, Option<String>>(8)?,
                    r.get::<_, Option<i64>>(9)?,
                    r.get::<_, Option<i64>>(10)?,
                ]))
            })?
            .collect::<Result<_, _>>()?;
        let members: Vec<Value> = c
            .prepare("SELECT community, account, role, joined FROM members")?
            .query_map([], |r| Ok(json!([r.get::<_, String>(0)?, r.get::<_, i64>(1)?, r.get::<_, String>(2)?, r.get::<_, i64>(3)?])))?
            .collect::<Result<_, _>>()?;
        let roles: Vec<Value> = c
            .prepare("SELECT community, name, color, position, permissions FROM roles")?
            .query_map([], |r| Ok(json!([r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, i64>(3)?, r.get::<_, String>(4)?])))?
            .collect::<Result<_, _>>()?;
        let bans: Vec<Value> = c
            .prepare("SELECT community, account FROM bans")?
            .query_map([], |r| Ok(json!([r.get::<_, String>(0)?, r.get::<_, i64>(1)?])))?
            .collect::<Result<_, _>>()?;
        let categories: Vec<Value> = c
            .prepare("SELECT id, community, name, position, created FROM categories")?
            .query_map([], |r| Ok(json!([r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, i64>(3)?, r.get::<_, i64>(4)?])))?
            .collect::<Result<_, _>>()?;
        let channels: Vec<Value> = c
            .prepare("SELECT id, community, name, epoch, next_seq, created, topic, position, kind, category, parent, post_rule, private, share_history FROM channels")?
            .query_map([], |r| {
                Ok(json!([
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, i64>(3)?,
                    r.get::<_, i64>(4)?,
                    r.get::<_, i64>(5)?,
                    r.get::<_, String>(6)?,
                    r.get::<_, i64>(7)?,
                    r.get::<_, String>(8)?,
                    r.get::<_, Option<String>>(9)?,
                    r.get::<_, Option<String>>(10)?,
                    r.get::<_, String>(11)?,
                    r.get::<_, i64>(12)?,
                    r.get::<_, i64>(13)?,
                ]))
            })?
            .collect::<Result<_, _>>()?;
        let channel_access: Vec<Value> = c
            .prepare("SELECT channel, account FROM channel_access")?
            .query_map([], |r| Ok(json!([r.get::<_, String>(0)?, r.get::<_, i64>(1)?])))?
            .collect::<Result<_, _>>()?;
        let invites: Vec<Value> = c
            .prepare("SELECT code_hash, community, created_by, uses, max_uses, expires FROM invites")?
            .query_map([], |r| Ok(json!([r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?, r.get::<_, i64>(3)?, r.get::<_, i64>(4)?, r.get::<_, i64>(5)?])))?
            .collect::<Result<_, _>>()?;
        let keypackages: Vec<Value> = c
            .prepare("SELECT id, device_key, body FROM keypackages")?
            .query_map([], |r| Ok(json!([r.get::<_, i64>(0)?, r.get::<_, String>(1)?, b64(&r.get::<_, Vec<u8>>(2)?)])))?
            .collect::<Result<_, _>>()?;
        let messages: Vec<Value> = c
            .prepare("SELECT channel, seq, kind, epoch, sender, body, sent_at FROM messages")?
            .query_map([], |r| Ok(json!([r.get::<_, String>(0)?, r.get::<_, i64>(1)?, r.get::<_, String>(2)?, r.get::<_, i64>(3)?, r.get::<_, String>(4)?, b64(&r.get::<_, Vec<u8>>(5)?), r.get::<_, i64>(6)?])))?
            .collect::<Result<_, _>>()?;
        let blobs: Vec<Value> = c
            .prepare("SELECT id, community, channel, uploader, size, created FROM blobs")?
            .query_map([], |r| Ok(json!([r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, i64>(3)?, r.get::<_, i64>(4)?, r.get::<_, i64>(5)?])))?
            .collect::<Result<_, _>>()?;
        let welcomes: Vec<Value> = c
            .prepare("SELECT id, device_key, channel, body, created FROM welcomes")?
            .query_map([], |r| Ok(json!([r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, b64(&r.get::<_, Vec<u8>>(3)?), r.get::<_, i64>(4)?])))?
            .collect::<Result<_, _>>()?;
        let call_sessions: Vec<Value> = c
            .prepare("SELECT id, account, community, channel, device_key, joined_at, left_at, duration_secs FROM call_sessions")?
            .query_map([], |r| Ok(json!([r.get::<_, i64>(0)?, r.get::<_, i64>(1)?, r.get::<_, String>(2)?, r.get::<_, String>(3)?, r.get::<_, String>(4)?, r.get::<_, i64>(5)?, r.get::<_, Option<i64>>(6)?, r.get::<_, i64>(7)?])))?
            .collect::<Result<_, _>>()?;
        let runtime_cfg: Option<String> = c
            .query_row("SELECT v FROM server_settings WHERE k = 'cfg.runtime'", [], |r| r.get(0))
            .optional()?;
        let giphy_key: Option<String> = c
            .query_row("SELECT v FROM server_settings WHERE k = 'giphy_key'", [], |r| r.get(0))
            .optional()?;

        Ok(json!({
            "accounts": accounts,
            "devices": devices,
            "sessions": sessions,
            "communities": communities,
            "members": members,
            "roles": roles,
            "bans": bans,
            "categories": categories,
            "channels": channels,
            "channel_access": channel_access,
            "invites": invites,
            "keypackages": keypackages,
            "messages": messages,
            "blobs": blobs,
            "welcomes": welcomes,
            "call_sessions": call_sessions,
            "runtime_cfg": runtime_cfg,
            "giphy_key": giphy_key,
        }))
    })?;
    Ok(snap)
}

/// Atomically import a replicated JSON snapshot into SQLite.
pub fn import_snapshot(db: &Db, snap: &Value) -> ApiResult<()> {
    db.with(|c| {
        c.execute_batch("PRAGMA foreign_keys = OFF;")?;
        let res = (|| -> rusqlite::Result<()> {
            let tx = c.transaction()?;
            for tbl in [
                "call_sessions", "welcomes", "blobs", "messages", "keypackages", "invites",
                "channel_access", "channels", "categories", "bans", "roles", "members",
                "communities", "sessions", "devices", "accounts",
            ] {
                tx.execute(&format!("DELETE FROM {tbl}"), [])?;
            }
            for row in snap["accounts"].as_array().into_iter().flatten() {
                tx.execute(
                    "INSERT INTO accounts (id, username, server_admin, created, status, status_text, identity_key) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                    params![row[0].as_i64(), row[1].as_str(), row[2].as_i64(), row[3].as_i64(), row[4].as_str(), row[5].as_str(), row[6].as_str()],
                )?;
            }
            for row in snap["devices"].as_array().into_iter().flatten() {
                tx.execute(
                    "INSERT INTO devices (key, account, created) VALUES (?1, ?2, ?3)",
                    params![row[0].as_str(), row[1].as_i64(), row[2].as_i64()],
                )?;
            }
            for row in snap["sessions"].as_array().into_iter().flatten() {
                tx.execute(
                    "INSERT INTO sessions (token_hash, device_key, expires) VALUES (?1, ?2, ?3)",
                    params![row[0].as_str(), row[1].as_str(), row[2].as_i64()],
                )?;
            }
            for row in snap["communities"].as_array().into_iter().flatten() {
                let icon = row[5].as_str().and_then(b64_decode);
                let banner = row[7].as_str().and_then(b64_decode);
                tx.execute(
                    "INSERT INTO communities (id, name, owner, created, description, icon, icon_type, banner, banner_type, quota_mb, max_file_mb) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
                    params![row[0].as_str(), row[1].as_str(), row[2].as_i64(), row[3].as_i64(), row[4].as_str(), icon, row[6].as_str(), banner, row[8].as_str(), row[9].as_i64(), row[10].as_i64()],
                )?;
            }
            for row in snap["members"].as_array().into_iter().flatten() {
                tx.execute(
                    "INSERT INTO members (community, account, role, joined) VALUES (?1, ?2, ?3, ?4)",
                    params![row[0].as_str(), row[1].as_i64(), row[2].as_str(), row[3].as_i64()],
                )?;
            }
            for row in snap["roles"].as_array().into_iter().flatten() {
                tx.execute(
                    "INSERT INTO roles (community, name, color, position, permissions) VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![row[0].as_str(), row[1].as_str(), row[2].as_str(), row[3].as_i64(), row[4].as_str()],
                )?;
            }
            for row in snap["bans"].as_array().into_iter().flatten() {
                tx.execute("INSERT INTO bans (community, account) VALUES (?1, ?2)", params![row[0].as_str(), row[1].as_i64()])?;
            }
            for row in snap["categories"].as_array().into_iter().flatten() {
                tx.execute(
                    "INSERT INTO categories (id, community, name, position, created) VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![row[0].as_str(), row[1].as_str(), row[2].as_str(), row[3].as_i64(), row[4].as_i64()],
                )?;
            }
            for row in snap["channels"].as_array().into_iter().flatten() {
                tx.execute(
                    "INSERT INTO channels (id, community, name, epoch, next_seq, created, topic, position, kind, category, parent, post_rule, private, share_history) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
                    params![row[0].as_str(), row[1].as_str(), row[2].as_str(), row[3].as_i64(), row[4].as_i64(), row[5].as_i64(), row[6].as_str(), row[7].as_i64(), row[8].as_str(), row[9].as_str(), row[10].as_str(), row[11].as_str(), row[12].as_i64(), row[13].as_i64()],
                )?;
            }
            for row in snap["channel_access"].as_array().into_iter().flatten() {
                tx.execute("INSERT INTO channel_access (channel, account) VALUES (?1, ?2)", params![row[0].as_str(), row[1].as_i64()])?;
            }
            for row in snap["invites"].as_array().into_iter().flatten() {
                tx.execute(
                    "INSERT INTO invites (code_hash, community, created_by, uses, max_uses, expires) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                    params![row[0].as_str(), row[1].as_str(), row[2].as_i64(), row[3].as_i64(), row[4].as_i64(), row[5].as_i64()],
                )?;
            }
            for row in snap["keypackages"].as_array().into_iter().flatten() {
                let body = row[2].as_str().and_then(b64_decode).unwrap_or_default();
                tx.execute("INSERT INTO keypackages (id, device_key, body) VALUES (?1, ?2, ?3)", params![row[0].as_i64(), row[1].as_str(), body])?;
            }
            for row in snap["messages"].as_array().into_iter().flatten() {
                let body = row[5].as_str().and_then(b64_decode).unwrap_or_default();
                tx.execute(
                    "INSERT INTO messages (channel, seq, kind, epoch, sender, body, sent_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                    params![row[0].as_str(), row[1].as_i64(), row[2].as_str(), row[3].as_i64(), row[4].as_str(), body, row[6].as_i64()],
                )?;
            }
            for row in snap["blobs"].as_array().into_iter().flatten() {
                tx.execute(
                    "INSERT INTO blobs (id, community, channel, uploader, size, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                    params![row[0].as_str(), row[1].as_str(), row[2].as_str(), row[3].as_i64(), row[4].as_i64(), row[5].as_i64()],
                )?;
            }
            for row in snap["welcomes"].as_array().into_iter().flatten() {
                let body = row[3].as_str().and_then(b64_decode).unwrap_or_default();
                tx.execute(
                    "INSERT INTO welcomes (id, device_key, channel, body, created) VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![row[0].as_i64(), row[1].as_str(), row[2].as_str(), body, row[4].as_i64()],
                )?;
            }
            for row in snap["call_sessions"].as_array().into_iter().flatten() {
                tx.execute(
                    "INSERT INTO call_sessions (id, account, community, channel, device_key, joined_at, left_at, duration_secs) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                    params![row[0].as_i64(), row[1].as_i64(), row[2].as_str(), row[3].as_str(), row[4].as_str(), row[5].as_i64(), row[6].as_i64(), row[7].as_i64()],
                )?;
            }
            if let Some(rc) = snap["runtime_cfg"].as_str() {
                tx.execute("INSERT INTO server_settings (k, v) VALUES ('cfg.runtime', ?1) ON CONFLICT(k) DO UPDATE SET v = excluded.v", [rc])?;
            }
            if let Some(gk) = snap["giphy_key"].as_str() {
                tx.execute("INSERT INTO server_settings (k, v) VALUES ('giphy_key', ?1) ON CONFLICT(k) DO UPDATE SET v = excluded.v", [gk])?;
            }
            tx.commit()
        })();
        let _ = c.execute_batch("PRAGMA foreign_keys = ON;");
        res
    })?;
    Ok(())
}

// ---------- crypto helpers ----------

fn load_or_create_key(data_dir: Option<&FsPath>) -> SigningKey {
    if let Some(dir) = data_dir {
        let path = dir.join("node.key");
        if let Ok(bytes) = std::fs::read(&path) {
            if let Ok(arr) = <[u8; 32]>::try_from(bytes.as_slice()) {
                return SigningKey::from_bytes(&arr);
            }
        }
        let secret = crate::util::random_bytes::<32>();
        if std::fs::create_dir_all(dir).is_ok() && std::fs::write(&path, secret).is_ok() {
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
            }
        }
        return SigningKey::from_bytes(&secret);
    }
    SigningKey::from_bytes(&crate::util::random_bytes::<32>())
}

fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}

fn verify_ed25519(pub_b64: &str, message: &str, sig_b64: &str) -> ApiResult<()> {
    let key: [u8; 32] = b64_decode(pub_b64)
        .and_then(|k| k.try_into().ok())
        .ok_or_else(|| ApiError::unauthorized("Invalid BRN public key"))?;
    let key = VerifyingKey::from_bytes(&key).map_err(|_| ApiError::unauthorized("Invalid BRN public key"))?;
    let sig = b64_decode(sig_b64)
        .and_then(|s| Signature::from_slice(&s).ok())
        .ok_or_else(|| ApiError::unauthorized("Invalid BRN signature"))?;
    key.verify_strict(message.as_bytes(), &sig)
        .map_err(|_| ApiError::unauthorized("BRN signature verification failed"))
}

pub fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}
