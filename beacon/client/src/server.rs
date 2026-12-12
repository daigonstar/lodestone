//! Talking to a Beacon server over its web API (see PROTOCOL.md). Errors carry the server's own message,
//! never the session token.
//!
//! Beacon Relay Network (BRN) failover:
//! `Server::url` is always the canonical server address (the OG's `public_url` that Ed25519 sign-in
//! signatures are bound to). When the server belongs to a BRN cluster, `Server` discovers healthy
//! relay URLs from `/v1/cluster/relays` and automatically fails over HTTP requests and `/v1/live`
//! WebSockets to another healthy relay if the current node goes down or enters drain mode.

use base64::Engine;
use serde_json::{json, Value};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Mutex, RwLock};
use std::time::{Duration, Instant};

const RELAY_REFRESH_INTERVAL: Duration = Duration::from_secs(60);

pub struct Server {
    /// Canonical server address (signed into all Ed25519 auth/pairing payloads).
    pub url: String,
    http: reqwest::Client,
    token: Mutex<Option<String>>,
    /// Healthy BRN relay base URLs (always contains at least `url`).
    relays: RwLock<Vec<String>>,
    /// Index into `relays` currently preferred for requests and live connections.
    active_relay: AtomicUsize,
    last_relay_refresh: Mutex<Option<Instant>>,
    /// When true (server-hosted local bot), never replace `relays` with public BRN relay URLs.
    pinned_transport: bool,
}

#[derive(Debug)]
pub struct ServerError {
    pub status: u16,
    pub message: String,
}

impl std::fmt::Display for ServerError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{} ({})", self.message, self.status)
    }
}

pub type ServerResult<T> = Result<T, ServerError>;

pub fn b64(bytes: &[u8]) -> String {
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

pub fn unb64(s: &str) -> Option<Vec<u8>> {
    base64::engine::general_purpose::STANDARD.decode(s).ok()
}

fn is_failover_status(status: u16) -> bool {
    matches!(status, 502 | 503 | 504)
}

impl Server {
    pub fn new(url: &str) -> Self {
        Self::new_with_transport(url, url)
    }

    /// Connect via `transport_url` (e.g. `http://127.0.0.1:8080`) while signing Ed25519 auth
    /// payloads against the server's canonical `public_url`. Used by server-hosted bots.
    pub fn new_with_transport(public_url: &str, transport_url: &str) -> Self {
        let builder = reqwest::Client::builder().timeout(Duration::from_secs(30));
        // Android: the certificate check that other systems use needs Java helper code inside the app; here the
        // well-known public certificate authorities (Mozilla's list) are built in instead. Servers need a certificate
        // from a public authority (Let's Encrypt, as Caddy gets automatically). Certificates you installed on the
        // phone yourself aren't used.
        #[cfg(target_os = "android")]
        let builder = builder.tls_certs_only(webpki_root_certs::TLS_SERVER_ROOT_CERTS.iter().filter_map(|c| reqwest::Certificate::from_der(c).ok()));
        let http = builder.build().expect("HTTP client");
        let canonical = public_url.trim_end_matches('/').to_string();
        let transport = transport_url.trim_end_matches('/').to_string();
        let pinned_transport = transport != canonical;
        Self {
            relays: RwLock::new(vec![transport]),
            active_relay: AtomicUsize::new(0),
            last_relay_refresh: Mutex::new(None),
            pinned_transport,
            url: canonical,
            http,
            token: Default::default(),
        }
    }

    pub fn set_token(&self, t: Option<String>) {
        *self.token.lock().unwrap() = t;
    }

    pub fn signed_in(&self) -> bool {
        self.token.lock().unwrap().is_some()
    }

    /// The currently active relay base URL (either the canonical OG URL or a BRN HA node).
    pub fn active_url(&self) -> String {
        let list = self.relays.read().unwrap();
        if list.is_empty() {
            return self.url.clone();
        }
        let idx = self.active_relay.load(Ordering::Relaxed) % list.len();
        list[idx].clone()
    }

    /// Known BRN relay base URLs.
    pub fn relays(&self) -> Vec<String> {
        self.relays.read().unwrap().clone()
    }

    /// Update the known BRN relay list. Never downgrades an HTTPS server to plain HTTP.
    pub fn set_relays(&self, urls: Vec<String>) {
        if self.pinned_transport {
            return;
        }
        let require_https = self.url.starts_with("https://");
        let mut clean = Vec::new();
        for u in urls {
            let trimmed = u.trim().trim_end_matches('/').to_string();
            if trimmed.is_empty() {
                continue;
            }
            if require_https && !trimmed.starts_with("https://") {
                continue;
            }
            if !trimmed.starts_with("https://") && !trimmed.starts_with("http://") {
                continue;
            }
            if !clean.contains(&trimmed) {
                clean.push(trimmed);
            }
        }
        if clean.is_empty() {
            clean.push(self.url.clone());
        }
        let current_active = self.active_url();
        let new_idx = clean.iter().position(|u| u == &current_active).unwrap_or(0);
        *self.relays.write().unwrap() = clean;
        self.active_relay.store(new_idx, Ordering::Relaxed);
    }

    /// Candidate relays ordered starting from the currently active relay.
    fn candidate_relays(&self) -> Vec<(usize, String)> {
        let list = self.relays.read().unwrap();
        let len = list.len();
        if len == 0 {
            return vec![(0, self.url.clone())];
        }
        let start = self.active_relay.load(Ordering::Relaxed) % len;
        (0..len)
            .map(|offset| {
                let idx = (start + offset) % len;
                (idx, list[idx].clone())
            })
            .collect()
    }

    /// Refresh the known BRN relay list from `GET /v1/cluster/relays` on the first reachable relay.
    pub async fn refresh_relays(&self) {
        if self.pinned_transport {
            return;
        }
        for (idx, base) in self.candidate_relays() {
            let Ok(res) = self.http.get(format!("{base}/v1/cluster/relays")).send().await else {
                continue;
            };
            if !res.status().is_success() {
                continue;
            }
            if let Ok(v) = res.json::<Value>().await {
                if let Some(arr) = v["relays"].as_array() {
                    let urls: Vec<String> = arr.iter().filter_map(|x| x.as_str().map(str::to_string)).collect();
                    if !urls.is_empty() {
                        self.active_relay.store(idx, Ordering::Relaxed);
                        self.set_relays(urls);
                    }
                }
                *self.last_relay_refresh.lock().unwrap() = Some(Instant::now());
                return;
            }
        }
    }

    async fn maybe_refresh_relays(&self) {
        let should = {
            let guard = self.last_relay_refresh.lock().unwrap();
            guard.map_or(true, |t| t.elapsed() >= RELAY_REFRESH_INTERVAL)
        };
        if should {
            self.refresh_relays().await;
        }
    }

    /// Listen on the server's live connection (`GET /v1/live`), calling `on_event` for each event, until
    /// it closes. Automatically fails over across known BRN relays if the active node is unreachable.
    /// The session token goes in the WebSocket protocol header, never in the URL.
    pub async fn listen(&self, mut on_event: impl FnMut(Value)) -> Result<(), String> {
        use futures_util::StreamExt;
        use tokio_tungstenite::tungstenite::client::IntoClientRequest;
        use tokio_tungstenite::tungstenite::Message;
        let token = self.token.lock().unwrap().clone().ok_or("not signed in")?;
        self.maybe_refresh_relays().await;

        let candidates = self.candidate_relays();
        let mut last_err = "live connection failed".to_string();
        let mut connected = None;
        for (idx, base) in &candidates {
            let ws_url = if let Some(rest) = base.strip_prefix("https://") {
                format!("wss://{rest}/v1/live")
            } else {
                format!("ws://{}/v1/live", base.trim_start_matches("http://"))
            };
            let mut req = match ws_url.into_client_request() {
                Ok(r) => r,
                Err(e) => {
                    last_err = e.to_string();
                    continue;
                }
            };
            let proto = format!("lodestone-beacon.v1, {token}");
            req.headers_mut().insert("Sec-WebSocket-Protocol", proto.parse().map_err(|_| "bad token".to_string())?);
            let connector = if base.starts_with("https://") {
                #[cfg(not(target_os = "android"))]
                let config = {
                    use rustls_platform_verifier::ConfigVerifierExt;
                    rustls::ClientConfig::with_platform_verifier().map_err(|e| e.to_string())?
                };
                #[cfg(target_os = "android")]
                let config = {
                    let mut roots = rustls::RootCertStore::empty();
                    roots.add_parsable_certificates(webpki_root_certs::TLS_SERVER_ROOT_CERTS.iter().cloned());
                    rustls::ClientConfig::builder().with_root_certificates(roots).with_no_client_auth()
                };
                Some(tokio_tungstenite::Connector::Rustls(std::sync::Arc::new(config)))
            } else {
                Some(tokio_tungstenite::Connector::Plain)
            };
            match tokio_tungstenite::connect_async_tls_with_config(req, None, true, connector).await {
                Ok((ws, _)) => {
                    self.active_relay.store(*idx, Ordering::Relaxed);
                    connected = Some((*idx, ws));
                    break;
                }
                Err(e) => {
                    last_err = format!("live connection: {}", e.to_string().replace(&token, "…"));
                }
            }
        }
        let (connected_idx, mut ws) = connected.ok_or(last_err)?;

        // A ping every 30 s keeps proxies (Cloudflare closes idle connections after ~100 s) from
        // dropping the connection, and notices a dead one.
        let mut ping = tokio::time::interval(Duration::from_secs(30));
        loop {
            tokio::select! {
                msg = ws.next() => match msg {
                    Some(Ok(Message::Text(t))) => {
                        if let Ok(v) = serde_json::from_str::<Value>(&t) {
                            on_event(v);
                        }
                    }
                    Some(Ok(Message::Close(_))) | Some(Err(_)) | None => break,
                    Some(Ok(_)) => {}
                },
                _ = ping.tick() => {
                    if futures_util::SinkExt::send(&mut ws, Message::Ping(Vec::new().into())).await.is_err() {
                        break;
                    }
                }
            }
        }
        // Advance active relay on disconnect so the caller's reconnect tries the next healthy node first.
        let count = self.relays.read().unwrap().len();
        if count > 1 {
            self.active_relay.store((connected_idx + 1) % count, Ordering::Relaxed);
        }
        Ok(())
    }

    pub async fn call(&self, method: &str, path: &str, body: Option<Value>) -> ServerResult<Value> {
        let token = self.token.lock().unwrap().clone();
        let candidates = self.candidate_relays();
        let mut last_err = ServerError { status: 0, message: "Can't reach the server".into() };
        for (idx, base) in candidates {
            let url = format!("{base}{path}");
            let mut req = match method {
                "GET" => self.http.get(&url),
                "DELETE" => self.http.delete(&url),
                "PATCH" => self.http.patch(&url),
                "PUT" => self.http.put(&url),
                _ => self.http.post(&url),
            };
            if let Some(ref t) = token {
                req = req.bearer_auth(t);
            }
            if let Some(ref b) = body {
                req = req.json(b);
            }
            // Network errors are reduced to their kind, so a URL with secrets in it can't reach logs or the UI.
            let res = match req.send().await {
                Ok(r) => r,
                Err(e) => {
                    last_err = ServerError {
                        status: 0,
                        message: if e.is_timeout() { "The server didn't answer in time".into() } else { "Can't reach the server".into() },
                    };
                    continue;
                }
            };
            let status = res.status().as_u16();
            let v: Value = res.json().await.unwrap_or(Value::Null);
            if is_failover_status(status) {
                let message = v["error"].as_str().unwrap_or("The server is temporarily unavailable").to_string();
                last_err = ServerError { status, message };
                continue;
            }
            self.active_relay.store(idx, Ordering::Relaxed);
            if !(200..300).contains(&status) {
                let message = v["error"].as_str().unwrap_or("The server refused the request").to_string();
                return Err(ServerError { status, message });
            }
            return Ok(v);
        }
        Err(last_err)
    }

    /// Upload a raw body (a community icon).
    pub async fn put_raw(&self, path: &str, bytes: Vec<u8>) -> ServerResult<Value> {
        self.send_raw(true, path, bytes).await
    }

    /// Upload a raw body with POST (an encrypted attachment).
    pub async fn post_raw(&self, path: &str, bytes: Vec<u8>) -> ServerResult<Value> {
        self.send_raw(false, path, bytes).await
    }

    async fn send_raw(&self, put: bool, path: &str, bytes: Vec<u8>) -> ServerResult<Value> {
        let token = self.token.lock().unwrap().clone();
        let candidates = self.candidate_relays();
        let mut last_err = ServerError { status: 0, message: "Can't reach the server".into() };
        for (idx, base) in candidates {
            let url = format!("{base}{path}");
            let mut req = if put { self.http.put(url) } else { self.http.post(url) }.body(bytes.clone());
            if let Some(ref t) = token {
                req = req.bearer_auth(t);
            }
            let res = match req.send().await {
                Ok(r) => r,
                Err(_) => {
                    last_err = ServerError { status: 0, message: "Can't reach the server".into() };
                    continue;
                }
            };
            let status = res.status().as_u16();
            let v: Value = res.json().await.unwrap_or(Value::Null);
            if is_failover_status(status) {
                last_err = ServerError { status, message: v["error"].as_str().unwrap_or("The server is temporarily unavailable").to_string() };
                continue;
            }
            self.active_relay.store(idx, Ordering::Relaxed);
            if !(200..300).contains(&status) {
                return Err(ServerError { status, message: v["error"].as_str().unwrap_or("The server refused the request").to_string() });
            }
            return Ok(v);
        }
        Err(last_err)
    }

    /// Download a raw body with its content type (a community icon).
    pub async fn get_raw(&self, path: &str) -> ServerResult<(Vec<u8>, String)> {
        let token = self.token.lock().unwrap().clone();
        let candidates = self.candidate_relays();
        let mut last_err = ServerError { status: 0, message: "Can't reach the server".into() };
        for (idx, base) in candidates {
            let mut req = self.http.get(format!("{base}{path}"));
            if let Some(ref t) = token {
                req = req.bearer_auth(t);
            }
            let res = match req.send().await {
                Ok(r) => r,
                Err(_) => {
                    last_err = ServerError { status: 0, message: "Can't reach the server".into() };
                    continue;
                }
            };
            let status = res.status().as_u16();
            if is_failover_status(status) {
                last_err = ServerError { status, message: "The server is temporarily unavailable".into() };
                continue;
            }
            self.active_relay.store(idx, Ordering::Relaxed);
            if !(200..300).contains(&status) {
                return Err(ServerError { status, message: "No icon".into() });
            }
            let kind = res.headers().get("content-type").and_then(|v| v.to_str().ok()).unwrap_or_default().to_string();
            return Ok((res.bytes().await.map_err(|_| ServerError { status: 0, message: "Download failed".into() })?.to_vec(), kind));
        }
        Err(last_err)
    }

    pub async fn get(&self, path: &str) -> ServerResult<Value> {
        self.call("GET", path, None).await
    }

    pub async fn post(&self, path: &str, body: Value) -> ServerResult<Value> {
        self.call("POST", path, Some(body)).await
    }

    /// Send an MLS message into a channel. `Ok(None)` means the server refused a commit for being at an
    /// old epoch (someone else's commit got in first).
    pub async fn send(&self, channel: &str, kind: &str, epoch: u64, body: &[u8]) -> ServerResult<Option<i64>> {
        match self.post(&format!("/v1/channels/{channel}/messages"), json!({ "kind": kind, "epoch": epoch, "body": b64(body) })).await {
            Ok(v) => Ok(v["seq"].as_i64()),
            Err(e) if e.status == 409 => Ok(None),
            Err(e) => Err(e),
        }
    }
}
