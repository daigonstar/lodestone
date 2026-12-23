//! Lodestone Beacon client core: this device's identity, end-to-end encryption with MLS (openmls) and the
//! server connection. Message text only exists here, on members' devices: the server gets MLS ciphertext.
//!
//! - Each text channel is an MLS group whose group ID is the channel ID.
//! - Each device's MLS credential is `<username>:<device key>`; its MLS signature key *is* the device
//!   key the server knows (one Ed25519 key; server sign-ins and MLS signatures sign different strings).
//! - Members' clients keep each channel's group in step with the server's member list: they add new
//!   members' devices (and send them Welcomes) and remove people who left. Two clients doing it at once
//!   is fine: the server accepts one commit per epoch, the other client catches up and finds nothing to do.

pub mod discover;
pub mod identity;
pub mod server;
pub mod store;

use ed25519_dalek::{Signer as _, SigningKey};
use server::{b64, unb64, Server, ServerError};
use openmls::prelude::*;
use openmls::prelude::tls_codec::{Deserialize as _, Serialize as _};
use openmls_basic_credential::SignatureKeyPair;
use openmls_memory_storage::MemoryStorage;
use openmls_rust_crypto::RustCrypto;
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::Path;
pub use store::Message;
use store::Store;

pub const CIPHERSUITE: Ciphersuite = Ciphersuite::MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519;
const KEY_PACKAGE_TARGET: i64 = 20;

#[derive(Debug)]
pub enum Error {
    Server(ServerError),
    Local(String),
}

impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Error::Server(e) => write!(f, "{e}"),
            Error::Local(e) => write!(f, "{e}"),
        }
    }
}

impl From<ServerError> for Error {
    fn from(e: ServerError) -> Self {
        Error::Server(e)
    }
}

impl From<rusqlite::Error> for Error {
    fn from(e: rusqlite::Error) -> Self {
        Error::Local(format!("local database: {e}"))
    }
}

fn local(e: impl std::fmt::Debug) -> Error {
    Error::Local(format!("{e:?}"))
}

pub type Result<T> = std::result::Result<T, Error>;

/// openmls's crypto plus a key store that this client saves to its database.
pub struct Provider {
    crypto: RustCrypto,
    storage: MemoryStorage,
}

impl OpenMlsProvider for Provider {
    type CryptoProvider = RustCrypto;
    type RandProvider = RustCrypto;
    type StorageProvider = MemoryStorage;

    fn storage(&self) -> &MemoryStorage {
        &self.storage
    }
    fn crypto(&self) -> &RustCrypto {
        &self.crypto
    }
    fn rand(&self) -> &RustCrypto {
        &self.crypto
    }
}

/// `<username>:<device key>` from an MLS credential.
/// Pin `current` for `username` only if its fingerprint is the one the person was shown.
fn accept_pin(store: &Store, username: &str, current: Option<&str>, expected: &str) -> Result<()> {
    let shown = current.map(identity::fingerprint_of).unwrap_or_else(|| "none".into());
    if shown != expected {
        return Err(Error::Local("Their identity changed again while you were checking. Look at the new one before trusting it.".into()));
    }
    store.set(&format!("idpin:{username}"), current.unwrap_or(""))?;
    Ok(())
}

/// The pin check behind `Client::check_identities`.
fn pin_identities(store: &Store, community: &mut Value) {
    for m in community["members"].as_array_mut().into_iter().flatten() {
        let user = m["username"].as_str().unwrap_or_default().to_string();
        let Some(now_key) = m["identity"].as_str().map(str::to_string) else {
            // No identity sent. If we had pinned one, that is a change (a server hiding it must not silence the warning).
            match store.get(&format!("idpin:{user}")) {
                Some(old) if !old.is_empty() => {
                    m["identity_status"] = json!("changed");
                    m["identity_missing"] = json!(true);
                    m["pinned_fingerprint"] = json!(identity::fingerprint_of(&old));
                }
                _ => m["identity_status"] = json!("unknown"),
            }
            continue;
        };
        m["identity_fingerprint"] = json!(identity::fingerprint_of(&now_key));
        let k = format!("idpin:{user}");
        match store.get(&k) {
            None => {
                let _ = store.set(&k, &now_key);
                m["identity_status"] = json!("pinned");
            }
            Some(old) if old == now_key => m["identity_status"] = json!("same"),
            Some(old) => {
                m["identity_status"] = json!("changed");
                m["pinned_fingerprint"] = json!(identity::fingerprint_of(&old));
            }
        }
    }
}

fn parse_vault(sealed: &[u8], id: &identity::Identity) -> Option<(i64, Vec<String>)> {
    let plain = identity::Identity::open_bytes(sealed, &id.vault_key())?;
    let v: Value = serde_json::from_slice(&plain).ok()?;
    let servers = v["servers"].as_array()?.iter().filter_map(|s| s.as_str().map(str::to_string)).collect();
    Some((v["version"].as_i64()?, servers))
}

fn identity_of(c: &Credential) -> Option<(String, String)> {
    let basic = BasicCredential::try_from(c.clone()).ok()?;
    let s = String::from_utf8(basic.identity().to_vec()).ok()?;
    let (u, d) = s.split_once(':')?;
    Some((u.to_string(), d.to_string()))
}

/// What's inside an encrypted application message.
/// What's inside an encrypted application message: `text` (a chat message) or `react` (add or remove
/// an emoji on the message with sequence number `target`). Clients ignore kinds they don't know.
#[derive(serde::Serialize, serde::Deserialize, Default)]
struct Payload {
    t: String,
    body: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    target: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    on: Option<bool>,
    /// `file`: { id, name, mime, size, key, nonce } of an encrypted attachment on the server.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    file: Option<Value>,
    /// `profile`: the name colour, as #rrggbb.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    color: Option<String>,
    /// `profile`: equipped avatar portrait frame id (e.g. "ember", "sovereign").
    #[serde(default, skip_serializing_if = "Option::is_none")]
    frame: Option<String>,
    /// `profile`: equipped Beacon title id (e.g. "champion", "high_roller").
    #[serde(default, skip_serializing_if = "Option::is_none")]
    badge_title: Option<String>,
    /// A reply in a forum channel: the sequence number of the post it answers.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    thread: Option<i64>,
    /// A forum post's title (a post has a title and no `thread`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    title: Option<String>,
    /// A reply to a message in a normal channel: that message's sequence number (inside the encrypted payload).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    reply_to: Option<i64>,
    /// `meta`: a patch of a forum post's state (status, labels, pinned, locked, solved), for the post `target`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    meta: Option<Value>,
    /// Spotify now-playing metadata `{ title, artist, track_id }`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    spotify: Option<Value>,
    /// `activity`: when the sender started playing this game, in Unix seconds (their own clock).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    since: Option<u64>,
    /// Encrypted channel message history batch (for channels with `share_history` enabled).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    history: Option<Value>,
}

/// Statuses and labels a forum post can carry (they're fixed so every client shows them the same way).
pub const POST_STATUSES: [&str; 5] = ["open", "planned", "in_progress", "fixed", "wontfix"];
pub const POST_LABELS: [&str; 4] = ["bug", "feature", "question", "docs"];

/// `ticket` marks a post as a tracked ticket (status and labels apply); other posts are plain discussions.
/// Check a patch of post state; keeps only known keys with valid values. `None` if nothing valid is left.
/// Returns the cleaned patch and whether it touches pinning (which needs the edit-any-message permission).
fn clean_meta(p: &Value) -> Option<(Value, bool)> {
    let o = p.as_object()?;
    let mut out = serde_json::Map::new();
    let mut pin = false;
    if let Some(s) = o.get("status").and_then(Value::as_str).filter(|s| POST_STATUSES.contains(s)) {
        out.insert("status".into(), json!(s));
    }
    if let Some(a) = o.get("labels").and_then(Value::as_array) {
        let mut ls: Vec<&str> = a.iter().filter_map(Value::as_str).filter(|l| POST_LABELS.contains(l)).collect();
        ls.dedup();
        out.insert("labels".into(), json!(ls));
    }
    if let Some(b) = o.get("pinned").and_then(Value::as_bool) {
        out.insert("pinned".into(), json!(b));
        pin = true;
    }
    if let Some(b) = o.get("ticket").and_then(Value::as_bool) {
        out.insert("ticket".into(), json!(b));
    }
    if let Some(b) = o.get("locked").and_then(Value::as_bool) {
        out.insert("locked".into(), json!(b));
    }
    if let Some(n) = o.get("solved").and_then(Value::as_i64).filter(|n| *n >= 0) {
        out.insert("solved".into(), json!(n));
    }
    (!out.is_empty()).then(|| (Value::Object(out), pin))
}

/// Largest profile picture.
pub const MAX_AVATAR: usize = 256 * 1024;

fn valid_color(c: &str) -> bool {
    c.len() == 7 && c.starts_with('#') && c[1..].bytes().all(|b| b.is_ascii_hexdigit())
}

/// A forum post's title: 1 to 120 characters, no control characters.
fn clean_title(t: &str) -> Option<String> {
    let t = t.trim();
    (!t.is_empty() && t.chars().count() <= 120 && !t.chars().any(char::is_control)).then(|| t.to_string())
}

fn clean_display_name(n: &str) -> Option<String> {
    let n = n.trim();
    (n.chars().count() <= 32 && !n.chars().any(char::is_control)).then(|| n.to_string())
}

fn clean_cosmetic_id(id: &str) -> String {
    let s: String = id.trim().to_ascii_lowercase().chars().filter(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == '_' || *c == '-').take(32).collect();
    if s == "none" { String::new() } else { s }
}

/// Largest attachment this client sends (the server may allow less).
pub const MAX_FILE: usize = 10 * 1024 * 1024;

/// The image type from a file's first bytes; anything else is sent as a plain file.
pub fn sniff_image(b: &[u8]) -> Option<&'static str> {
    if b.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("image/png")
    } else if b.starts_with(b"\xff\xd8\xff") {
        Some("image/jpeg")
    } else if b.starts_with(b"GIF87a") || b.starts_with(b"GIF89a") {
        Some("image/gif")
    } else if b.len() > 12 && &b[0..4] == b"RIFF" && &b[8..12] == b"WEBP" {
        Some("image/webp")
    } else {
        None
    }
}

/// A file name that's only a name: no folders, no control characters, at most 128 characters.
fn clean_file_name(n: &str) -> String {
    let base = n.rsplit(['/', '\\']).next().unwrap_or("").trim();
    let clean: String = base.chars().filter(|c| !c.is_control()).take(128).collect();
    if clean.is_empty() || clean == "." || clean == ".." { "file".into() } else { clean }
}

/// An attachment reference from a message: checked before it's stored.
fn valid_file(f: &Value) -> bool {
    let id_ok = f["id"].as_str().is_some_and(|i| i.len() == 24 && i.bytes().all(|b| b.is_ascii_hexdigit()));
    let key_ok = f["key"].as_str().and_then(unb64).is_some_and(|k| k.len() == 32);
    let nonce_ok = f["nonce"].as_str().and_then(unb64).is_some_and(|k| k.len() == 12);
    let size_ok = f["size"].as_u64().is_some_and(|s| s as usize <= MAX_FILE);
    id_ok && key_ok && nonce_ok && size_ok && f["name"].is_string() && f["mime"].is_string()
}

/// A reaction is one emoji (possibly several code points, like 👍🏽 or 🏳️‍🌈) or a custom `:name:`.
pub fn valid_reaction(e: &str) -> bool {
    !e.is_empty() && e.len() <= 64 && !e.chars().any(|c| c.is_control() || c.is_whitespace())
}

pub struct Client {
    store: Store,
    provider: Provider,
    pub server: Server,
    key: SigningKey,
    signer: SignatureKeyPair,
    device: String,
    dir: std::path::PathBuf,
    op: tokio::sync::Mutex<()>,
    touched: std::sync::Mutex<Vec<String>>,
    /// What people are playing: username -> (game, when we heard it). Kept in memory only, and
    /// forgotten when it isn't renewed (people's clients repeat it every few minutes while playing).
    activities: std::sync::Mutex<std::collections::HashMap<String, (String, std::time::Instant)>>,
    /// When each person started their current game (Unix seconds, as they sent it), by username.
    activity_since: std::sync::Mutex<std::collections::HashMap<String, u64>>,
    /// What people are listening to on Spotify: username -> ({ title, artist, track_id }, when heard).
    spotify: std::sync::Mutex<std::collections::HashMap<String, (Value, std::time::Instant)>>,
    /// Channels where our profile should be (re-)sent: new members can't read anything older.
    announce: std::sync::Mutex<std::collections::BTreeSet<String>>,
}

impl Client {
    /// Open (or create) this device's client for a server. One data folder per server.
    pub fn open(dir: &Path, server_url: &str) -> Result<Self> {
        Self::open_with_transport(dir, server_url, server_url, None)
    }

    /// Open a client for a server-hosted bot: connects over `transport_url` (e.g. loopback) while
    /// binding Ed25519 signatures to the server's canonical `public_url`.
    pub fn open_local(dir: &Path, public_url: &str, transport_url: &str, username: &str) -> Result<Self> {
        Self::open_with_transport(dir, public_url, transport_url, Some(username))
    }

    fn open_with_transport(dir: &Path, server_url: &str, transport_url: &str, preset_username: Option<&str>) -> Result<Self> {
        let store = Store::open(dir)?;
        let server_url = server_url.trim_end_matches('/');
        match store.get("server") {
            Some(h) if h != server_url => return Err(Error::Local(format!("This data folder belongs to {h}"))),
            Some(_) => {}
            None => store.set("server", server_url)?,
        }
        if let Some(u) = preset_username {
            if store.get("username").as_deref() != Some(u) {
                store.set("username", u)?;
            }
        }
        let key = match store.get("device_seed").and_then(|s| unb64(&s)).and_then(|b| <[u8; 32]>::try_from(b).ok()) {
            Some(seed) => SigningKey::from_bytes(&seed),
            None => {
                let k = SigningKey::generate(&mut rand::rngs::OsRng);
                store.set("device_seed", &b64(&k.to_bytes()))?;
                k
            }
        };
        let public = key.verifying_key().to_bytes().to_vec();
        let signer = SignatureKeyPair::from_raw(SignatureScheme::ED25519, key.to_bytes().to_vec(), public.clone());
        let storage = MemoryStorage::default();
        *storage.values.write().unwrap() = store.load_mls()?;
        Ok(Self { store, provider: Provider { crypto: RustCrypto::default(), storage }, server: Server::new_with_transport(server_url, transport_url), key, signer, device: b64(&public), dir: dir.to_path_buf(), op: Default::default(), touched: Default::default(), activities: Default::default(), activity_since: Default::default(), spotify: Default::default(), announce: Default::default() })
    }

    pub fn device_key(&self) -> &str {
        &self.device
    }

    /// Check each member's identity key against what this device saw the first time it met that username on this
    /// server ("trust on first use"), and mark every member in `community`:
    /// `identity_status` is `"unknown"` (the server sent no identity, an older account), `"pinned"` (first time seen,
    /// now remembered) or `"same"`, or `"changed"` (a different identity than before: `pinned_fingerprint` and
    /// `identity_fingerprint` say which). A changed identity stays flagged until `accept_identity` is called, and
    /// the old one stays remembered meanwhile. Nothing is sent anywhere; the pins live in this device's own store.
    pub fn check_identities(&self, community: &mut Value) {
        pin_identities(&self.store, community);
    }

    /// Save the list of servers you use on this server, locked with a key from your identity (see `vault` in
    /// PROTOCOL.md). `version` is a timestamp; the server keeps the newest copy.
    pub async fn put_vault(&self, id: &identity::Identity, servers: &[String], version: i64) -> Result<()> {
        let plain = json!({ "v": 1, "version": version, "servers": servers }).to_string();
        let sealed = identity::Identity::seal_bytes(plain.as_bytes(), &id.vault_key());
        self.server.put_raw(&format!("/v1/me/vault?version={version}"), sealed).await?;
        Ok(())
    }

    /// The list of servers stored on this server, as `(version, servers)`; `None` when nothing is stored, or it
    /// can't be opened with this identity.
    pub async fn get_vault(&self, id: &identity::Identity) -> Result<Option<(i64, Vec<String>)>> {
        let sealed = match self.server.get_raw("/v1/me/vault").await {
            Ok((b, _)) => b,
            Err(e) if e.status == 404 => return Ok(None),
            Err(e) => return Err(e.into()),
        };
        Ok(parse_vault(&sealed, id))
    }

    /// Trust the identity the person was shown. `expected` is the fingerprint on screen when they chose to trust
    /// it (`"none"` when the server showed no identity); if the server shows something else now, nothing is pinned.
    pub async fn accept_identity(&self, username: &str, expected: &str) -> Result<()> {
        let me = self.server.get("/v1/me").await?;
        for s in me["communities"].as_array().into_iter().flatten() {
            let id = s["id"].as_str().unwrap_or_default();
            let c = self.server.get(&format!("/v1/communities/{id}")).await?;
            for m in c["members"].as_array().into_iter().flatten() {
                if m["username"].as_str() == Some(username) {
                    return accept_pin(&self.store, username, m["identity"].as_str(), expected);
                }
            }
        }
        Err(Error::Local("That person isn't in any of your communities on this server".into()))
    }

    pub fn username(&self) -> Option<String> {
        self.store.get("username")
    }

    fn persist(&self) -> Result<()> {
        Ok(self.store.save_mls(&self.provider.storage.values.read().unwrap())?)
    }

    fn sign(&self, msg: &str) -> String {
        b64(&self.key.sign(msg.as_bytes()).to_bytes())
    }

    fn credential(&self) -> Result<CredentialWithKey> {
        let user = self.username().ok_or_else(|| Error::Local("Not registered yet".into()))?;
        Ok(CredentialWithKey {
            credential: BasicCredential::new(format!("{user}:{}", self.device).into_bytes()).into(),
            signature_key: self.signer.public().into(),
        })
    }

    fn create_config() -> MlsGroupCreateConfig {
        MlsGroupCreateConfig::builder()
            .ciphersuite(CIPHERSUITE)
            .use_ratchet_tree_extension(true)
            .wire_format_policy(PURE_CIPHERTEXT_WIRE_FORMAT_POLICY)
            .max_past_epochs(5)
            .build()
    }

    fn join_config() -> MlsGroupJoinConfig {
        MlsGroupJoinConfig::builder().use_ratchet_tree_extension(true).wire_format_policy(PURE_CIPHERTEXT_WIRE_FORMAT_POLICY).max_past_epochs(5).build()
    }

    fn group(&self, channel: &str) -> Result<Option<MlsGroup>> {
        MlsGroup::load(self.provider.storage(), &GroupId::from_slice(channel.as_bytes())).map_err(local)
    }

    // ---------- account ----------

    /// Make an account on the server with this device, using an invite or the server's setup code.
    pub async fn register(&self, username: &str, invite: &str, identity: Option<&identity::Identity>) -> Result<Value> {
        let username = username.trim().to_ascii_lowercase();
        let sig = self.sign(&format!("lodestone-beacon/v1 register {} {username} {}", self.server.url, self.device));
        let mut body = json!({ "username": username, "device_key": self.device, "signature": sig, "invite": invite.trim() });
        if let Some(id) = identity {
            body["identity_key"] = json!(id.public());
            body["identity_signature"] = json!(id.sign(&format!("lodestone-beacon/v1 identity {} {username} {}", self.server.url, self.device)));
        }
        let r = self.server.post("/v1/register", body).await?;
        self.store.set("username", &username)?;
        self.sign_in().await?;
        self.top_up_key_packages().await?;
        Ok(r)
    }

    /// Get this (new) device into the account that belongs to your identity on this server, without approval from
    /// another device: the identity key and this device's key both sign a fresh challenge.
    pub async fn recover(&self, identity: &identity::Identity) -> Result<String> {
        let c = self.server.post("/v1/recover/challenge", json!({ "identity_key": identity.public() })).await?;
        let nonce = c["nonce"].as_str().unwrap_or_default().to_string();
        let url = &self.server.url;
        let body = json!({
            "identity_key": identity.public(), "device_key": self.device, "nonce": nonce,
            "identity_signature": identity.sign(&format!("lodestone-beacon/v1 recover {url} {} {} {nonce}", identity.public(), self.device)),
            "device_signature": self.sign(&format!("lodestone-beacon/v1 recover-device {url} {} {nonce}", self.device)),
        });
        let r = self.server.post("/v1/recover", body).await?;
        let username = r["username"].as_str().unwrap_or_default().to_string();
        self.store.set("username", &username)?;
        self.sign_in().await?;
        self.top_up_key_packages().await?;
        Ok(username)
    }

    /// Server admin: make a one-time code that lets `username`'s new identity take over their account.
    pub async fn issue_reconnect(&self, username: &str) -> Result<String> {
        let r = self.server.post("/v1/server/reconnect", json!({ "username": username })).await?;
        Ok(r["code"].as_str().unwrap_or_default().to_string())
    }

    /// With a code from the server's admin: make your (new) identity the owner of the account the code names, with this
    /// device as its only device. Old devices and their sessions end. Returns the username.
    pub async fn reconnect(&self, identity: &identity::Identity, code: &str) -> Result<String> {
        let (url, code) = (&self.server.url, code.trim());
        let body = json!({
            "code": code, "identity_key": identity.public(), "device_key": self.device,
            "identity_signature": identity.sign(&format!("lodestone-beacon/v1 reconnect {url} {} {} {code}", identity.public(), self.device)),
            "device_signature": self.sign(&format!("lodestone-beacon/v1 reconnect-device {url} {} {code}", self.device)),
        });
        let r = self.server.post("/v1/reconnect", body).await?;
        let username = r["username"].as_str().unwrap_or_default().to_string();
        self.store.set("username", &username)?;
        self.sign_in().await?;
        self.top_up_key_packages().await?;
        Ok(username)
    }

    /// Sign this device in (challenge and signature).
    pub async fn sign_in(&self) -> Result<()> {
        let c = self.server.post("/v1/challenge", json!({ "device_key": self.device })).await?;
        let nonce = c["nonce"].as_str().unwrap_or_default();
        let sig = self.sign(&format!("lodestone-beacon/v1 login {} {nonce}", self.server.url));
        let s = self.server.post("/v1/session", json!({ "device_key": self.device, "nonce": nonce, "signature": sig })).await?;
        self.server.set_token(s["token"].as_str().map(String::from));
        self.server.refresh_relays().await;
        Ok(())
    }

    /// Refresh the list of healthy BRN relay URLs from the server.
    pub async fn refresh_relays(&self) {
        self.server.refresh_relays().await;
    }

    /// The currently active relay base URL (canonical OG URL or an HA relay node).
    pub fn active_relay_url(&self) -> String {
        self.server.active_url()
    }

    /// Keep enough single-use key packages on the server for others to add this device to channels.
    pub async fn top_up_key_packages(&self) -> Result<usize> {
        let waiting = self.server.get("/v1/keypackages").await?["waiting"].as_i64().unwrap_or(0);
        if waiting >= KEY_PACKAGE_TARGET / 2 {
            return Ok(0);
        }
        let cred = self.credential()?;
        let mut out = Vec::new();
        for _ in waiting..KEY_PACKAGE_TARGET {
            let bundle = KeyPackage::builder().build(CIPHERSUITE, &self.provider, &self.signer, cred.clone()).map_err(local)?;
            out.push(b64(&bundle.key_package().tls_serialize_detached().map_err(local)?));
        }
        self.persist()?;
        self.server.post("/v1/keypackages", json!({ "key_packages": out })).await?;
        Ok(out.len())
    }

    // ---------- calls ----------

    /// The voice channel's call key material for the current epoch: (epoch, this device's leaf index,
    /// 32-byte base from the MLS exporter). Everyone in the channel's group derives the same base.
    pub fn voice_secret(&self, channel: &str) -> Result<(u64, u32, [u8; 32])> {
        let group = self.group(channel)?.ok_or_else(|| Error::Local("You don't have this channel's keys yet: someone already in it needs to have Beacon open to let you in".into()))?;
        let secret = group.export_secret(self.provider.crypto(), "lodestone-beacon voice v1", b"", 32).map_err(local)?;
        let base: [u8; 32] = secret.try_into().map_err(|_| Error::Local("bad exporter length".into()))?;
        Ok((group.epoch().as_u64(), group.own_leaf_index().u32(), base))
    }

    /// Who's in a voice channel, and the relay's address (`relay`, ip:port).
    pub async fn voice_info(&self, channel: &str) -> Result<Value> {
        Ok(self.server.get(&format!("/v1/channels/{channel}/voice")).await?)
    }

    /// Join a call with an offer from the call engine; returns the relay's answer, your slot and who's in.
    /// `relay` is the relay address (from `voice_info`'s `relays`) this device connects to.
    pub async fn voice_join(&self, channel: &str, relay: &str, offer: Value, muted: bool, deafened: bool) -> Result<Value> {
        Ok(self.server.post(&format!("/v1/channels/{channel}/voice/join"), json!({ "offer": offer, "relay": relay, "muted": muted, "deafened": deafened })).await?)
    }

    pub async fn voice_state(&self, channel: &str, muted: bool, deafened: bool) -> Result<()> {
        self.server.post(&format!("/v1/channels/{channel}/voice/state"), json!({ "muted": muted, "deafened": deafened })).await?;
        Ok(())
    }

    /// Tell people in `channel` that you're typing (best-effort, expires on clients after a few seconds).
    pub async fn typing(&self, channel: &str) -> Result<()> {
        self.server.post("/v1/typing", json!({ "channel": channel })).await?;
        Ok(())
    }

    /// Say you're sharing your screen in the call (or stopped).
    pub async fn voice_share(&self, channel: &str, on: bool) -> Result<()> {
        self.server.post(&format!("/v1/channels/{channel}/voice/share"), json!({ "on": on })).await?;
        Ok(())
    }

    /// Say your camera is on (or off) in the call.
    pub async fn voice_camera(&self, channel: &str, on: bool) -> Result<()> {
        self.server.post(&format!("/v1/channels/{channel}/voice/camera"), json!({ "on": on })).await?;
        Ok(())
    }

    /// Start or stop receiving everyone's cameras (while the call view is open).
    pub async fn voice_cameras(&self, channel: &str, on: bool) -> Result<()> {
        self.server.post(&format!("/v1/channels/{channel}/voice/cameras"), json!({ "on": on })).await?;
        Ok(())
    }

    /// Start or stop receiving the share of the participant in `slot`.
    pub async fn voice_watch(&self, channel: &str, slot: u64, on: bool) -> Result<()> {
        self.server.post(&format!("/v1/channels/{channel}/voice/watch"), json!({ "slot": slot, "on": on })).await?;
        Ok(())
    }

    pub async fn voice_leave(&self, channel: &str) -> Result<()> {
        self.server.post(&format!("/v1/channels/{channel}/voice/leave"), json!({})).await?;
        Ok(())
    }

    /// Catch up one channel now (calls do this often, so new members' keys arrive quickly).
    pub async fn sync_channel(&self, channel: &str) -> Result<()> {
        let _g = self.op.lock().await;
        let (devices, admins) = self.community_context_for(channel).await?;
        self.catch_up(channel, &devices, &admins).await?;
        self.reconcile(channel, &devices).await?;
        Ok(())
    }

    // ---------- devices and pairing ----------

    /// This device's fingerprint: the same short code the server and your other devices show for it.
    pub fn fingerprint(&self) -> String {
        use sha2::Digest;
        let d = sha2::Sha256::digest(self.device.as_bytes());
        d[..8].chunks(2).map(|c| format!("{:02x}{:02x}", c[0], c[1])).collect::<Vec<_>>().join("-")
    }

    /// On a device you already use: a one-time code (10 minutes) for adding another device.
    pub async fn pair_start(&self) -> Result<(String, i64)> {
        let r = self.server.post("/v1/pairing", json!({})).await?;
        Ok((r["code"].as_str().unwrap_or_default().to_string(), r["expires"].as_i64().unwrap_or(0)))
    }

    /// Devices that used one of your codes and are waiting for approval: (device key, fingerprint).
    pub async fn pair_waiting(&self) -> Result<Vec<(String, String)>> {
        let r = self.server.get("/v1/pairing").await?;
        Ok(r["waiting"].as_array().into_iter().flatten().map(|w| (w["device_key"].as_str().unwrap_or_default().to_string(), w["fingerprint"].as_str().unwrap_or_default().to_string())).collect())
    }

    /// Approve or refuse a waiting device. `handover` is encrypted data for it (see `identity::Identity::seal`).
    pub async fn pair_decide(&self, device_key: &str, approve: bool, handover: Option<String>) -> Result<()> {
        let mut body = json!({ "device_key": device_key });
        if let (true, Some(blob)) = (approve, handover) {
            body["blob"] = json!(blob);
        }
        self.server.post(if approve { "/v1/pairing/approve" } else { "/v1/pairing/refuse" }, body).await?;
        Ok(())
    }

    /// Before approving a waiting device: leave it your recent message history, encrypted with the pairing key `key`
    /// (which only the QR code carries, so the server can't read it). Returns how many messages were sent.
    pub async fn pair_send_history(&self, device_key: &str, key: &[u8; 32]) -> Result<usize> {
        let h = self.store.export_history(300, 5 * 1024 * 1024)?;
        let n = h["messages"].as_array().map_or(0, |m| m.len());
        if n == 0 {
            return Ok(0);
        }
        let sealed = identity::Identity::seal_bytes(h.to_string().as_bytes(), key);
        let q: String = device_key.bytes().map(|b| if b.is_ascii_alphanumeric() || b == b'-' || b == b'_' || b == b'.' { (b as char).to_string() } else { format!("%{b:02X}") }).collect();
        self.server.put_raw(&format!("/v1/pairing/history?device_key={q}"), sealed).await?;
        Ok(n)
    }

    /// On the new device, once approved: collect the history the approving device left and add it. Returns how many
    /// messages were added (0 when nothing was left, or it couldn't be opened).
    pub async fn pair_fetch_history(&self, key: &[u8; 32]) -> Result<usize> {
        let Ok((sealed, _)) = self.server.get_raw("/v1/pairing/history").await else { return Ok(0) };
        let Some(plain) = identity::Identity::open_bytes(&sealed, key) else { return Ok(0) };
        let Ok(h) = serde_json::from_slice::<Value>(&plain) else { return Ok(0) };
        Ok(self.store.import_history(&h)?)
    }

    /// On the new device: offer this device for a code. Returns (username, this device's fingerprint);
    /// then wait for `pair_check` to say it was approved.
    pub async fn pair_claim(&self, code: &str) -> Result<(String, String)> {
        let code = code.trim().to_ascii_lowercase();
        let sig = self.sign(&format!("lodestone-beacon/v1 pair {} {code} {}", self.server.url, self.device));
        let r = self.server.post("/v1/pairing/claim", json!({ "code": code, "device_key": self.device, "signature": sig })).await?;
        let user = r["username"].as_str().unwrap_or_default().to_string();
        self.store.set("pairing", &json!({ "code": code, "username": user }).to_string())?;
        Ok((user, self.fingerprint()))
    }

    /// On the new device: "waiting", "approved" (now signed in and ready) or "refused".
    pub async fn pair_check(&self) -> Result<(String, Option<String>)> {
        let p: Value = self.store.get("pairing").and_then(|t| serde_json::from_str(&t).ok()).ok_or_else(|| Error::Local("Not pairing".into()))?;
        let r = self.server.post("/v1/pairing/status", json!({ "code": p["code"], "device_key": self.device })).await?;
        let status = r["status"].as_str().unwrap_or("waiting").to_string();
        if status == "approved" {
            self.store.set("username", p["username"].as_str().unwrap_or_default())?;
            self.store.with(|c| c.execute("DELETE FROM settings WHERE k = 'pairing'", []).map(|_| ()))?;
            self.sign_in().await?;
            self.top_up_key_packages().await?;
        } else if status == "refused" {
            self.store.with(|c| c.execute("DELETE FROM settings WHERE k = 'pairing'", []).map(|_| ()))?;
        }
        Ok((status, r["blob"].as_str().map(String::from)))
    }

    /// On a new device with no account yet (a PC): make the signed, time-stamped proof that goes in its QR code, so
    /// that a signed-in device (a phone) that scans the code can add this device. Returns (time, signature).
    pub fn adopt_offer(&self) -> (i64, String) {
        let ts = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0);
        (ts, self.sign(&format!("lodestone-beacon/v1 adopt {} {ts} {}", self.server.url, self.device)))
    }

    /// On a signed-in device (the phone): add the device whose QR code was scanned. `handover` is encrypted data for
    /// it (see `identity::Identity::seal`). Returns the new device's fingerprint.
    pub async fn adopt(&self, device_key: &str, ts: i64, signature: &str, handover: Option<String>) -> Result<String> {
        let mut body = json!({ "device_key": device_key, "ts": ts, "signature": signature });
        if let Some(blob) = handover {
            body["blob"] = json!(blob);
        }
        let r = self.server.post("/v1/pairing/adopt", body).await?;
        Ok(r["fingerprint"].as_str().unwrap_or_default().to_string())
    }

    /// On the new device, after showing its QR code: "waiting" or "approved" (now signed in and ready), with the
    /// hand-over data if there was any.
    pub async fn adopt_check(&self) -> Result<(String, Option<String>)> {
        let r = self.server.post("/v1/pairing/status", json!({ "code": "-", "device_key": self.device })).await?;
        if r["status"].as_str() != Some("approved") {
            return Ok(("waiting".into(), None));
        }
        self.store.set("username", r["username"].as_str().unwrap_or_default())?;
        self.sign_in().await?;
        self.top_up_key_packages().await?;
        Ok(("approved".into(), r["blob"].as_str().map(String::from)))
    }

    /// Whether this device is waiting for approval (and for which username).
    pub fn pairing(&self) -> Option<String> {
        self.store.get("pairing").and_then(|t| serde_json::from_str::<Value>(&t).ok()).and_then(|p| p["username"].as_str().map(String::from))
    }

    /// Your devices: (device key, fingerprint, is this one).
    pub async fn devices(&self) -> Result<Vec<(String, String, bool)>> {
        let me = self.server.get("/v1/me").await?;
        Ok(me["devices"].as_array().into_iter().flatten().map(|d| (d["key"].as_str().unwrap_or_default().to_string(), d["fingerprint"].as_str().unwrap_or_default().to_string(), d["this"].as_bool().unwrap_or(false))).collect())
    }

    /// Remove one of your other devices; your apps then take it out of every channel.
    pub async fn remove_device(&self, device_key: &str) -> Result<()> {
        self.server.post("/v1/devices/remove", json!({ "device_key": device_key })).await?;
        Ok(())
    }

    // ---------- communities and channels ----------

    /// Create a community (community) with its `general` channel, and its encrypted group.
    pub async fn create_community(&self, name: &str) -> Result<String> {
        let _g = self.op.lock().await;
        let s = self.server.post("/v1/communities", json!({ "name": name })).await?;
        let community = s["id"].as_str().unwrap_or_default().to_string();
        for ch in s["channels"].as_array().into_iter().flatten() {
            self.new_group(ch["id"].as_str().unwrap_or_default(), &community, ch["name"].as_str().unwrap_or_default())?;
        }
        Ok(community)
    }

    /// Add a text channel (owner or admin). Other members are added to its group on the next sync.
    pub async fn create_channel(&self, community: &str, name: &str) -> Result<String> {
        self.create_channel_of(community, name, "text").await
    }

    /// Add a voice channel: also an MLS group, whose keys protect the call's audio.
    pub async fn create_voice_channel(&self, community: &str, name: &str) -> Result<String> {
        self.create_channel_of(community, name, "voice").await
    }

    /// Add a channel only the people in `access` (usernames of community members) and you can read. Its encrypted
    /// group only ever gets their devices.
    pub async fn create_private_channel(&self, community: &str, name: &str, kind: &str, access: &[String]) -> Result<String> {
        self.create_channel_with(community, name, kind, json!({ "private": true, "access": access })).await
    }

    /// The history a new device would be sent, as text (tests only).
    #[doc(hidden)]
    pub fn pair_history_for_test(&self) -> String {
        self.store.export_history(300, 5 * 1024 * 1024).map(|h| h.to_string()).unwrap_or_default()
    }

    /// Add a channel of any kind: "text", "voice", "forum", "announcement" or "media".
    pub async fn create_channel_kind(&self, community: &str, name: &str, kind: &str) -> Result<String> {
        self.create_channel_of(community, name, kind).await
    }

    async fn create_channel_of(&self, community: &str, name: &str, kind: &str) -> Result<String> {
        self.create_channel_with(community, name, kind, json!({})).await
    }

    async fn create_channel_with(&self, community: &str, name: &str, kind: &str, extra: Value) -> Result<String> {
        let _g = self.op.lock().await;
        let mut body = json!({ "name": name, "kind": kind });
        if let (Some(b), Some(e)) = (body.as_object_mut(), extra.as_object()) {
            b.extend(e.clone());
        }
        let ch = self.server.post(&format!("/v1/communities/{community}/channels"), body).await?;
        let id = ch["id"].as_str().unwrap_or_default().to_string();
        self.new_group(&id, community, name)?;
        Ok(id)
    }

    fn new_group(&self, channel: &str, community: &str, name: &str) -> Result<()> {
        MlsGroup::new_with_group_id(&self.provider, &self.signer, &Self::create_config(), GroupId::from_slice(channel.as_bytes()), self.credential()?).map_err(local)?;
        self.persist()?;
        self.store.add_channel(channel, community, name, 0)?;
        Ok(())
    }

    pub async fn create_invite(&self, community: &str, max_uses: i64, expires_in: i64) -> Result<Value> {
        Ok(self.server.post(&format!("/v1/communities/{community}/invites"), json!({ "max_uses": max_uses, "expires_in": expires_in })).await?)
    }

    pub async fn accept_invite(&self, code: &str) -> Result<String> {
        let r = self.server.post(&format!("/v1/invites/{}/accept", code.trim()), json!({})).await?;
        Ok(r["community"].as_str().unwrap_or_default().to_string())
    }

    /// Channels whose encrypted group you're in: (channel ID, community ID, name).
    pub fn channels(&self) -> Result<Vec<(String, String, String)>> {
        Ok(self.store.channels()?.into_iter().map(|c| (c.0, c.1, c.2)).collect())
    }

    pub fn messages(&self, channel: &str, limit: i64) -> Result<Vec<Message>> {
        Ok(self.store.messages(channel, limit)?)
    }

    // ---------- sending ----------

    /// Encrypt and send a text message. Catches up with the channel first, so it goes out in the
    /// current epoch.
    pub async fn send_text(&self, channel: &str, text: &str) -> Result<Message> {
        self.send_payload(channel, Payload { t: "text".into(), body: text.to_string(), ..Default::default() }).await
    }

    /// A new forum post: a title and a first message (a forum channel lists posts, each with its replies).
    pub async fn send_post(&self, channel: &str, title: &str, body: &str) -> Result<Message> {
        let title = clean_title(title).ok_or_else(|| Error::Local("A post needs a title of 1 to 120 characters".into()))?;
        self.send_payload(channel, Payload { t: "text".into(), body: body.to_string(), title: Some(title), ..Default::default() }).await
    }

    /// A reply to a message in a text channel (`reply_to` is that message's sequence number).
    pub async fn send_text_reply(&self, channel: &str, reply_to: i64, text: &str) -> Result<Message> {
        if reply_to <= 0 {
            return Err(Error::Local("Reply to a message".into()));
        }
        self.send_payload(channel, Payload { t: "text".into(), body: text.to_string(), reply_to: Some(reply_to), ..Default::default() }).await
    }

    /// A reply to a forum post (`thread` is the post's sequence number).
    pub async fn send_reply(&self, channel: &str, thread: i64, text: &str) -> Result<Message> {
        if thread <= 0 {
            return Err(Error::Local("Reply to a post".into()));
        }
        self.check_not_locked(channel, thread)?;
        self.send_payload(channel, Payload { t: "text".into(), body: text.to_string(), thread: Some(thread), ..Default::default() }).await
    }

    /// A locked post takes no new replies until it is unlocked (checked on this device when sending).
    fn check_not_locked(&self, channel: &str, post: i64) -> Result<()> {
        let locked = self.store.forum_meta(channel)?.into_iter().any(|(t, m)| t == post && m["locked"].as_bool() == Some(true));
        if locked {
            return Err(Error::Local("This post is locked: no new replies".into()));
        }
        Ok(())
    }

    async fn send_payload(&self, channel: &str, p: Payload) -> Result<Message> {
        let _g = self.op.lock().await;
        self.send_payload_inner(channel, p, true).await
    }

    async fn send_payload_inner(&self, channel: &str, p: Payload, store_msg: bool) -> Result<Message> {
        let (devices, admins) = self.community_context_for(channel).await?;
        self.catch_up(channel, &devices, &admins).await?;
        let mut group = self.group(channel)?.ok_or_else(|| Error::Local("You aren't in this channel's encrypted group yet; someone in it has to add you (it happens automatically when they're online)".into()))?;
        let payload = serde_json::to_vec(&p).map_err(local)?;
        let out = group.create_message(&self.provider, &self.signer, &payload).map_err(local)?;
        self.persist()?;
        let epoch = group.epoch().as_u64();
        let seq = self.server.send(channel, "application", epoch, &out.tls_serialize_detached().map_err(local)?).await?.ok_or_else(|| Error::Local("The server refused the message".into()))?;
        let m = Message { channel: channel.into(), seq, sender: self.username().unwrap_or_default(), sender_device: self.device.clone(), body: p.body, sent_at: now(), attachment: None, thread: p.thread, title: p.title, edited_at: None, reply_to: p.reply_to };
        // The read position isn't moved here: catching up skips our own messages, and moving it could
        // jump over someone else's message that arrived just before ours.
        if store_msg {
            self.store.add_message(&m)?;
        }
        Ok(m)
    }

    /// Encrypt a file on this device (AES-256-GCM, a new random key per file), upload the ciphertext,
    /// and return the reference (with the key) that goes inside an end-to-end encrypted message.
    async fn upload_encrypted(&self, channel: &str, name: &str, bytes: &[u8]) -> Result<Value> {
        use aes_gcm::aead::{Aead, KeyInit};
        if bytes.is_empty() || bytes.len() > MAX_FILE {
            return Err(Error::Local(format!("Files can be at most {} MB", MAX_FILE / 1024 / 1024)));
        }
        let mime = sniff_image(bytes).unwrap_or("application/octet-stream");
        let mut key = [0u8; 32];
        let mut nonce = [0u8; 12];
        rand::RngCore::fill_bytes(&mut rand::rngs::OsRng, &mut key);
        rand::RngCore::fill_bytes(&mut rand::rngs::OsRng, &mut nonce);
        let cipher = aes_gcm::Aes256Gcm::new_from_slice(&key).map_err(local)?;
        let sealed = cipher.encrypt(aes_gcm::Nonce::from_slice(&nonce), bytes).map_err(local)?;
        let up = self.server.post_raw(&format!("/v1/channels/{channel}/blobs"), sealed.clone()).await?;
        let id = up["id"].as_str().unwrap_or_default().to_string();
        let file = json!({ "id": id, "name": clean_file_name(name), "mime": mime, "size": bytes.len(), "key": b64(&key), "nonce": b64(&nonce) });
        let _ = std::fs::create_dir_all(self.dir.join("files"));
        let _ = std::fs::write(self.dir.join("files").join(&id), &sealed);
        Ok(file)
    }

    /// Send a file to a channel (images are recognised by their content), with a caption.
    pub async fn send_file(&self, channel: &str, name: &str, bytes: &[u8], caption: &str) -> Result<Message> {
        self.send_file_in(channel, name, bytes, caption, None, None).await
    }

    /// Like `send_file`, but as a forum reply (`thread` = the post's sequence number) or as a forum post
    /// with a title (`title`). The attachment travels inside the same encrypted message as the text.
    pub async fn send_file_in(&self, channel: &str, name: &str, bytes: &[u8], caption: &str, thread: Option<i64>, title: Option<&str>) -> Result<Message> {
        let title = match title {
            Some(t) if thread.is_none() => Some(clean_title(t).ok_or_else(|| Error::Local("Posts need a title of 1 to 120 characters".into()))?),
            Some(_) => return Err(Error::Local("A message is a post (with a title) or a reply, not both".into())),
            None => None,
        };
        if let Some(t) = thread {
            self.check_not_locked(channel, t)?;
        }
        let file = self.upload_encrypted(channel, name, bytes).await?;
        let _g = self.op.lock().await;
        let (devices, admins) = self.community_context_for(channel).await?;
        self.catch_up(channel, &devices, &admins).await?;
        let mut group = self.group(channel)?.ok_or_else(|| Error::Local("You don't have this channel's keys yet: someone already in it needs to have Beacon open to let you in".into()))?;
        let payload = serde_json::to_vec(&Payload { t: "file".into(), body: caption.to_string(), file: Some(file.clone()), thread, title: title.clone(), ..Default::default() }).map_err(local)?;
        let out = group.create_message(&self.provider, &self.signer, &payload).map_err(local)?;
        self.persist()?;
        let seq = self.server.send(channel, "application", group.epoch().as_u64(), &out.tls_serialize_detached().map_err(local)?).await?.ok_or_else(|| Error::Local("The server refused the message".into()))?;
        let m = Message { channel: channel.into(), seq, sender: self.username().unwrap_or_default(), sender_device: self.device.clone(), body: caption.into(), sent_at: now(), attachment: Some(file), thread, title, edited_at: None, reply_to: None };
        // The read position isn't moved here: catching up skips our own messages, and moving it could
        // jump over someone else's message that arrived just before ours.
        self.store.add_message(&m)?;
        Ok(self.store.messages(channel, 1)?.into_iter().find(|x| x.seq == seq).unwrap_or(m))
    }

    /// Your profile: display name (up to 32 characters, empty for your username), name colour
    /// (#rrggbb or empty) and picture (PNG, JPEG, GIF or WebP up to 256 KiB; `None` keeps the current
    /// one, `Some(empty)` removes it). It's sent to your communities end-to-end encrypted.
    pub async fn set_profile(&self, name: &str, color: &str, avatar: Option<&[u8]>) -> Result<()> {
        self.set_profile_full(name, color, avatar, None, None).await
    }

    /// Update your profile including optional equipped portrait frame and title badge ids.
    /// Passing `None` for `frame` or `badge_title` preserves the currently stored value.
    pub async fn set_profile_full(&self, name: &str, color: &str, avatar: Option<&[u8]>, frame: Option<&str>, badge_title: Option<&str>) -> Result<()> {
        let name = clean_display_name(name).ok_or_else(|| Error::Local("Display names can have at most 32 characters".into()))?;
        if !color.is_empty() && !valid_color(color) {
            return Err(Error::Local("Colours look like #7c5cff".into()));
        }
        if let Some(a) = avatar {
            if !a.is_empty() && (a.len() > MAX_AVATAR || sniff_image(a).is_none()) {
                return Err(Error::Local("Profile pictures must be PNG, JPEG, GIF or WebP, up to 256 KiB".into()));
            }
            self.store.set("avatar", &b64(a))?;
            // Each community gets a fresh upload of the new picture.
            self.store.with(|c| c.execute("DELETE FROM settings WHERE k LIKE 'avatar_ref:%'", []).map(|_| ()))?;
        }
        let (cur_frame, cur_title) = self.my_profile_cosmetics();
        let frame_clean = frame.map(clean_cosmetic_id).unwrap_or(cur_frame);
        let title_clean = badge_title.map(clean_cosmetic_id).unwrap_or(cur_title);
        self.store.set("profile", &json!({ "name": name, "color": color, "frame": frame_clean, "badge_title": title_clean }).to_string())?;
        // Show it on this device straight away, and send it to every channel we're in.
        let me = self.username().unwrap_or_default();
        self.store.set_profile(&me, &name, color, None, &frame_clean, &title_clean, i64::MAX)?;
        let all: Vec<String> = self.store.channels()?.into_iter().map(|c| c.0).collect();
        self.announce.lock().unwrap().extend(all);
        let _g = self.op.lock().await;
        self.announce_profile().await
    }

    /// Your own equipped frame and title badge as stored on this device.
    pub fn my_profile_cosmetics(&self) -> (String, String) {
        if let Some(p) = self.store.get("profile").and_then(|t| serde_json::from_str::<Value>(&t).ok()) {
            return (
                clean_cosmetic_id(p["frame"].as_str().unwrap_or_default()),
                clean_cosmetic_id(p["badge_title"].as_str().unwrap_or_default()),
            );
        }
        let me = self.username().unwrap_or_default();
        self.store.profile_cosmetics().ok().and_then(|mut m| m.remove(&me)).unwrap_or_default()
    }

    /// Everyone's equipped frame and title badge: user -> (frame_id, badge_title_id).
    pub fn profile_cosmetics(&self) -> Result<std::collections::HashMap<String, (String, String)>> {
        Ok(self.store.profile_cosmetics()?)
    }

    /// Your own profile as stored on this device: (display name, colour, has a picture).
    pub fn my_profile(&self) -> (String, String, bool) {
        let Some(p) = self.store.get("profile").and_then(|t| serde_json::from_str::<Value>(&t).ok()) else {
            // Not set on this device: use the one your other device sent, if any.
            let me = self.username().unwrap_or_default();
            return self.store.profiles().ok().and_then(|l| l.into_iter().find(|x| x.0 == me)).map(|x| (x.1, x.2, x.3.is_some())).unwrap_or_default();
        };
        let has = self.store.get("avatar").is_some_and(|a| !a.is_empty());
        (p["name"].as_str().unwrap_or_default().to_string(), p["color"].as_str().unwrap_or_default().to_string(), has)
    }

    /// Everyone's profiles this device knows: (username, display name, colour, has a picture).
    pub fn profiles(&self) -> Result<Vec<(String, String, String, bool)>> {
        let me = self.username().unwrap_or_default();
        Ok(self
            .store
            .profiles()?
            .into_iter()
            .map(|(u, n, c, a)| {
                let has = if u == me && self.store.get("profile").is_some() { self.my_profile().2 } else { a.is_some() };
                (u, n, c, has)
            })
            .collect())
    }

    /// Someone's profile picture, decrypted (yours comes from this device).
    pub async fn avatar(&self, user: &str) -> Result<(Vec<u8>, String)> {
        if Some(user.to_string()) == self.username() {
            if let Some(a) = self.store.get("avatar").and_then(|a| unb64(&a)).filter(|a| !a.is_empty()) {
                let mime = sniff_image(&a).unwrap_or("application/octet-stream").to_string();
                return Ok((a, mime));
            }
        }
        let f = self.store.profiles()?.into_iter().find(|p| p.0 == user).and_then(|p| p.3).ok_or_else(|| Error::Local("No picture".into()))?;
        let (bytes, mime) = self.decrypt_ref(&f).await?;
        if !mime.starts_with("image/") {
            return Err(Error::Local("Not a picture".into()));
        }
        Ok((bytes, mime))
    }

    /// Send our profile into every channel waiting for it. Called with the op lock held.
    async fn announce_profile(&self) -> Result<()> {
        let Some(profile) = self.store.get("profile").and_then(|t| serde_json::from_str::<Value>(&t).ok()) else {
            self.announce.lock().unwrap().clear();
            return Ok(()); // no profile set: nothing to share
        };
        let channels: Vec<String> = std::mem::take(&mut *self.announce.lock().unwrap()).into_iter().collect();
        let known = self.store.channels()?;
        for channel in channels {
            let Some(community) = known.iter().find(|c| c.0 == channel).map(|c| c.1.clone()) else { continue };
            let Some(mut group) = self.group(&channel)? else { continue };
            let avatar = match self.avatar_ref(&community, &channel).await {
                Ok(a) => a,
                Err(e) => {
                    eprintln!("beacon: couldn't upload our profile picture: {e}");
                    None
                }
            };
            let payload = Payload {
                t: "profile".into(),
                body: profile["name"].as_str().unwrap_or_default().to_string(),
                color: profile["color"].as_str().filter(|c| !c.is_empty()).map(String::from),
                frame: profile["frame"].as_str().map(clean_cosmetic_id).filter(|s| !s.is_empty()),
                badge_title: profile["badge_title"].as_str().map(clean_cosmetic_id).filter(|s| !s.is_empty()),
                file: avatar,
                ..Default::default()
            };
            let out = group.create_message(&self.provider, &self.signer, &serde_json::to_vec(&payload).map_err(local)?).map_err(local)?;
            self.persist()?;
            match self.server.send(&channel, "application", group.epoch().as_u64(), &out.tls_serialize_detached().map_err(local)?).await {
                Ok(_) => {}
                Err(e) => eprintln!("beacon: couldn't send our profile to a channel: {e}"),
            }
        }
        Ok(())
    }

    /// Tell everyone in your communities what you're playing (None: nothing). End-to-end encrypted like
    /// everything else: the server doesn't see it. Repeat it every few minutes while playing.
    /// `since` is when you started playing it (Unix seconds); people see how long you've been at it.
    pub async fn set_playing(&self, game: Option<&str>, since: Option<u64>) -> Result<()> {
        let _g = self.op.lock().await;
        let me = self.username().unwrap_or_default();
        {
            let mut a = self.activities.lock().unwrap();
            let mut s = self.activity_since.lock().unwrap();
            match game {
                Some(g) => {
                    a.insert(me.clone(), (g.to_string(), std::time::Instant::now()));
                    match since {
                        Some(t) => s.insert(me.clone(), t),
                        None => s.remove(&me),
                    };
                }
                None => {
                    a.remove(&me);
                    s.remove(&me);
                }
            }
        }
        let payload = Payload { t: "activity".into(), body: game.unwrap_or_default().chars().take(100).collect(), since: game.and(since), ..Default::default() };
        let bytes = serde_json::to_vec(&payload).map_err(local)?;
        for (channel, ..) in self.store.channels()? {
            let Some(mut group) = self.group(&channel)? else { continue };
            let out = group.create_message(&self.provider, &self.signer, &bytes).map_err(local)?;
            self.persist()?;
            if let Err(e) = self.server.send(&channel, "application", group.epoch().as_u64(), &out.tls_serialize_detached().map_err(local)?).await {
                eprintln!("beacon: couldn't share what you're playing in a channel: {e}");
            }
        }
        Ok(())
    }

    /// What people are playing (heard in the last 12 minutes).
    pub fn activities(&self) -> std::collections::HashMap<String, String> {
        let mut a = self.activities.lock().unwrap();
        a.retain(|_, (_, at)| at.elapsed() < std::time::Duration::from_secs(12 * 60));
        a.iter().map(|(u, (g, _))| (u.clone(), g.clone())).collect()
    }

    /// When people started the game shown by `activities` (Unix seconds, from their clock), where they said.
    pub fn activity_since(&self) -> std::collections::HashMap<String, u64> {
        let live = self.activities();
        let mut s = self.activity_since.lock().unwrap();
        s.retain(|u, _| live.contains_key(u));
        s.clone()
    }

    /// Tell everyone in your communities what you're listening to on Spotify (None: nothing).
    pub async fn set_spotify(&self, track: Option<Value>) -> Result<()> {
        let _g = self.op.lock().await;
        let me = self.username().unwrap_or_default();
        {
            let mut s = self.spotify.lock().unwrap();
            match &track {
                Some(t) => s.insert(me.clone(), (t.clone(), std::time::Instant::now())),
                None => s.remove(&me),
            };
        }
        let payload = Payload { t: "spotify".into(), spotify: track, ..Default::default() };
        let bytes = serde_json::to_vec(&payload).map_err(local)?;
        for (channel, ..) in self.store.channels()? {
            let Some(mut group) = self.group(&channel)? else { continue };
            let out = group.create_message(&self.provider, &self.signer, &bytes).map_err(local)?;
            self.persist()?;
            let _ = self.server.send(&channel, "application", group.epoch().as_u64(), &out.tls_serialize_detached().map_err(local)?).await;
        }
        Ok(())
    }

    /// What people are listening to on Spotify (heard in the last 12 minutes).
    pub fn spotify_activities(&self) -> std::collections::HashMap<String, Value> {
        let mut s = self.spotify.lock().unwrap();
        s.retain(|_, (_, at)| at.elapsed() < std::time::Duration::from_secs(12 * 60));
        s.iter().map(|(u, (t, _))| (u.clone(), t.clone())).collect()
    }

    /// Our encrypted picture for a community, uploaded once per community (files belong to a community).
    async fn avatar_ref(&self, community: &str, channel: &str) -> Result<Option<Value>> {
        use aes_gcm::aead::{Aead, KeyInit};
        let Some(bytes) = self.store.get("avatar").and_then(|a| unb64(&a)).filter(|a| !a.is_empty()) else { return Ok(None) };
        if let Some(r) = self.store.get(&format!("avatar_ref:{community}")).and_then(|t| serde_json::from_str(&t).ok()) {
            return Ok(Some(r));
        }
        let mut key = [0u8; 32];
        let mut nonce = [0u8; 12];
        rand::RngCore::fill_bytes(&mut rand::rngs::OsRng, &mut key);
        rand::RngCore::fill_bytes(&mut rand::rngs::OsRng, &mut nonce);
        let sealed = aes_gcm::Aes256Gcm::new_from_slice(&key).map_err(local)?.encrypt(aes_gcm::Nonce::from_slice(&nonce), bytes.as_ref()).map_err(local)?;
        let up = self.server.post_raw(&format!("/v1/channels/{channel}/blobs"), sealed).await?;
        let r = json!({ "id": up["id"], "name": "avatar", "mime": sniff_image(&bytes).unwrap_or(""), "size": bytes.len(), "key": b64(&key), "nonce": b64(&nonce) });
        self.store.set(&format!("avatar_ref:{community}"), &r.to_string())?;
        Ok(Some(r))
    }

    /// Download (or read from the local cache) and decrypt a file reference: (bytes, mime by content).
    async fn decrypt_ref(&self, f: &Value) -> Result<(Vec<u8>, String)> {
        use aes_gcm::aead::{Aead, KeyInit};
        let id = f["id"].as_str().unwrap_or_default().to_string();
        if !(id.len() == 24 && id.bytes().all(|b| b.is_ascii_hexdigit())) {
            return Err(Error::Local("Bad file reference".into()));
        }
        let cache = self.dir.join("files").join(&id);
        let sealed = match std::fs::read(&cache) {
            Ok(b) => b,
            Err(_) => {
                let (b, _) = self.server.get_raw(&format!("/v1/blobs/{id}")).await?;
                let _ = std::fs::create_dir_all(self.dir.join("files"));
                let _ = std::fs::write(&cache, &b);
                b
            }
        };
        let key = f["key"].as_str().and_then(unb64).ok_or_else(|| Error::Local("Bad file key".into()))?;
        let nonce = f["nonce"].as_str().and_then(unb64).filter(|n| n.len() == 12).ok_or_else(|| Error::Local("Bad file key".into()))?;
        let plain = aes_gcm::Aes256Gcm::new_from_slice(&key).map_err(local)?.decrypt(aes_gcm::Nonce::from_slice(&nonce), sealed.as_ref()).map_err(|_| {
            let _ = std::fs::remove_file(&cache);
            Error::Local("The file doesn't match its key (damaged or swapped on the server)".into())
        })?;
        let mime = sniff_image(&plain).unwrap_or("application/octet-stream").to_string();
        Ok((plain, mime))
    }

    /// A message's attachment, decrypted: (bytes, mime type, file name). The encrypted copy is kept in
    /// this device's folder so it isn't downloaded twice.
    pub async fn open_file(&self, channel: &str, seq: i64) -> Result<(Vec<u8>, String, String)> {
        let f = self.store.attachment(channel, seq).ok_or_else(|| Error::Local("No file on that message".into()))?;
        let (plain, mime) = self.decrypt_ref(&f).await?;
        Ok((plain, mime, clean_file_name(f["name"].as_str().unwrap_or("file"))))
    }

    /// Add (`on`) or remove your emoji reaction on a message, end-to-end encrypted like a message.
    pub async fn react(&self, channel: &str, target: i64, emoji: &str, on: bool) -> Result<()> {
        if !valid_reaction(emoji) {
            return Err(Error::Local("Not a reaction".into()));
        }
        let _g = self.op.lock().await;
        let (devices, admins) = self.community_context_for(channel).await?;
        self.catch_up(channel, &devices, &admins).await?;
        let mut group = self.group(channel)?.ok_or_else(|| Error::Local("You don't have this channel's keys yet: someone already in it needs to have Beacon open to let you in".into()))?;
        let payload = serde_json::to_vec(&Payload { t: "react".into(), body: emoji.into(), target: Some(target), on: Some(on), ..Default::default() }).map_err(local)?;
        let out = group.create_message(&self.provider, &self.signer, &payload).map_err(local)?;
        self.persist()?;
        self.server.send(channel, "application", group.epoch().as_u64(), &out.tls_serialize_detached().map_err(local)?).await?.ok_or_else(|| Error::Local("The server refused it".into()))?;
        self.store.set_reaction(channel, target, emoji, &self.username().unwrap_or_default(), on)?;
        Ok(())
    }

    /// Edit a message or forum post (author, or a role with `edit_any_message`), end-to-end encrypted.
    pub async fn edit_message(&self, channel: &str, seq: i64, text: &str) -> Result<()> {
        self.edit_message_with_file(channel, seq, text, None).await
    }

    /// Like `edit_message`, and can also attach a picture or file (`(name, bytes)`) to the message,
    /// replacing any attachment it had. With a new file the text may be empty.
    pub async fn edit_message_with_file(&self, channel: &str, seq: i64, text: &str, file: Option<(&str, &[u8])>) -> Result<()> {
        if seq <= 0 {
            return Err(Error::Local("Pick a message to edit".into()));
        }
        let text = text.trim();
        if text.len() > 8000 || (text.is_empty() && file.is_none()) {
            return Err(Error::Local("Messages need 1 to 8000 characters".into()));
        }
        let file = match file {
            Some((name, bytes)) => Some(self.upload_encrypted(channel, name, bytes).await?),
            None => None,
        };
        let _g = self.op.lock().await;
        let (devices, perms) = self.community_context_for(channel).await?;
        self.catch_up(channel, &devices, &perms).await?;
        let msg = self.store.message(channel, seq)?.ok_or_else(|| Error::Local("Message not found".into()))?;
        let me = self.username().unwrap_or_default();
        if msg.sender != me && !perms.edit_any.contains(&me) {
            return Err(Error::Local("Your role only lets you edit your own messages".into()));
        }
        let mut group = self.group(channel)?.ok_or_else(|| Error::Local("You don't have this channel's keys yet: someone already in it needs to have Beacon open to let you in".into()))?;
        let payload = serde_json::to_vec(&Payload { t: "edit".into(), target: Some(seq), body: text.to_string(), file: file.clone(), ..Default::default() }).map_err(local)?;
        let out = group.create_message(&self.provider, &self.signer, &payload).map_err(local)?;
        self.persist()?;
        self.server.send(channel, "application", group.epoch().as_u64(), &out.tls_serialize_detached().map_err(local)?).await?.ok_or_else(|| Error::Local("The server refused it".into()))?;
        self.store.edit_message(channel, seq, text, now())?;
        if let Some(f) = &file {
            self.store.set_attachment(channel, seq, f)?;
        }
        Ok(())
    }

    /// Change a forum post's state: `patch` may hold `status`, `labels`, `pinned`, `locked` and `solved` (a
    /// reply's number, or 0 to clear). The post's author or a role with `edit_any_message` may change them;
    /// pinning needs the role. Sent end-to-end encrypted, like an edit.
    pub async fn set_post_meta(&self, channel: &str, seq: i64, patch: &Value) -> Result<()> {
        let (patch, pin) = clean_meta(patch).ok_or_else(|| Error::Local("Nothing to change".into()))?;
        let _g = self.op.lock().await;
        let (devices, perms) = self.community_context_for(channel).await?;
        self.catch_up(channel, &devices, &perms).await?;
        let msg = self.store.message(channel, seq)?.filter(|m| m.title.is_some() && m.thread.is_none()).ok_or_else(|| Error::Local("Post not found".into()))?;
        let me = self.username().unwrap_or_default();
        let role = perms.edit_any.contains(&me);
        if !role && (pin || msg.sender != me) {
            return Err(Error::Local(if pin { "Only a role that can edit any message can pin posts" } else { "Only the post's author or an admin can change this" }.into()));
        }
        let mut group = self.group(channel)?.ok_or_else(|| Error::Local("You don't have this channel's keys yet: someone already in it needs to have Beacon open to let you in".into()))?;
        let payload = serde_json::to_vec(&Payload { t: "meta".into(), target: Some(seq), meta: Some(patch.clone()), ..Default::default() }).map_err(local)?;
        let out = group.create_message(&self.provider, &self.signer, &payload).map_err(local)?;
        self.persist()?;
        self.server.send(channel, "application", group.epoch().as_u64(), &out.tls_serialize_detached().map_err(local)?).await?.ok_or_else(|| Error::Local("The server refused it".into()))?;
        self.store.patch_meta(channel, seq, &patch)?;
        Ok(())
    }

    /// A channel's forum-post state: (post seq, state), as this device knows it.
    pub fn forum_meta(&self, channel: &str) -> Result<Vec<(i64, Value)>> {
        Ok(self.store.forum_meta(channel)?)
    }

    /// Delete a message or forum post (author, or a role with `delete_any_message`), end-to-end encrypted.
    pub async fn delete_message(&self, channel: &str, seq: i64) -> Result<()> {
        if seq <= 0 {
            return Err(Error::Local("Pick a message to delete".into()));
        }
        let _g = self.op.lock().await;
        let (devices, perms) = self.community_context_for(channel).await?;
        self.catch_up(channel, &devices, &perms).await?;
        let msg = self.store.message(channel, seq)?.ok_or_else(|| Error::Local("Message not found".into()))?;
        let me = self.username().unwrap_or_default();
        if msg.sender != me && !perms.delete_any.contains(&me) {
            return Err(Error::Local("Your role only lets you delete your own messages".into()));
        }
        let mut group = self.group(channel)?.ok_or_else(|| Error::Local("You don't have this channel's keys yet: someone already in it needs to have Beacon open to let you in".into()))?;
        let payload = serde_json::to_vec(&Payload { t: "delete".into(), target: Some(seq), ..Default::default() }).map_err(local)?;
        let out = group.create_message(&self.provider, &self.signer, &payload).map_err(local)?;
        self.persist()?;
        self.server.send(channel, "application", group.epoch().as_u64(), &out.tls_serialize_detached().map_err(local)?).await?.ok_or_else(|| Error::Local("The server refused it".into()))?;
        self.store.delete_message(channel, seq)?;
        Ok(())
    }

    /// A channel's reactions: (message seq, emoji, who), as this device knows them.
    pub fn reactions(&self, channel: &str) -> Result<Vec<(i64, String, Vec<String>)>> {
        Ok(self.store.reactions(channel)?)
    }

    /// Channels whose reactions changed since the last call (for live updates).
    pub fn take_touched(&self) -> Vec<String> {
        std::mem::take(&mut *self.touched.lock().unwrap())
    }

    // ---------- syncing ----------

    /// Catch up with everything: join channels you were welcomed into, read new messages, keep channel
    /// groups in step with each community's members, and top up key packages. Returns new messages.
    pub async fn sync(&self) -> Result<Vec<Message>> {
        let _g = self.op.lock().await;
        self.take_welcomes().await?;
        let me = self.server.get("/v1/me").await?;
        let mut new = Vec::new();
        let (mut synced, mut first_err) = (0usize, None);
        for s in me["communities"].as_array().into_iter().flatten() {
            let community_id = s["id"].as_str().unwrap_or_default();
            let community = self.server.get(&format!("/v1/communities/{community_id}")).await?;
            // Channels that have gone from your list (taken off a private channel, or it was deleted): forget their
            // encrypted groups so a later welcome can bring you back. What you already read stays on this device.
            let readable: Vec<&str> = community["channels"].as_array().into_iter().flatten().filter(|c| c["can_read"] != false).filter_map(|c| c["id"].as_str()).collect();
            for (id, comm, ..) in self.store.channels()? {
                if comm == community_id && !readable.contains(&id.as_str()) {
                    if let Some(mut g) = self.group(&id)? {
                        g.delete(self.provider.storage()).map_err(local)?;
                        self.persist()?;
                    }
                }
            }
            let perms = role_perms_of(&community);
            for ch in community["channels"].as_array().into_iter().flatten() {
                let channel = ch["id"].as_str().unwrap_or_default();
                // Private channels you can't read (admins see them in the list) have no group for you.
                if ch["can_read"] == false {
                    continue;
                }
                let devices = devices_of(&community, Some(ch));
                match self.group(channel)? {
                    // No keys yet: let ourselves in with the channel's published group info, so nobody has to be
                    // online. If that isn't possible yet, a member's Beacon adds us when it's next online.
                    None => {
                        match self.join_by_group_info(channel, community_id, ch["name"].as_str().unwrap_or_default()).await {
                            Ok(true) => {}
                            Ok(false) => continue,
                            Err(e) => {
                                eprintln!("beacon: couldn't join a channel by itself yet, will retry: {e}");
                                continue;
                            }
                        }
                    }
                    // Taken out of this channel earlier (a private channel's list, say): forget the dead group
                    // so a new welcome can bring us back in.
                    Some(mut g) if !g.is_active() => {
                        g.delete(self.provider.storage()).map_err(local)?;
                        self.persist()?;
                        continue;
                    }
                    Some(_) => {}
                }
                // One channel's trouble (a commit race, a member whose keys can't be fetched) mustn't stop the
                // others: this pass is also how new members get their keys, so it carries on and retries next time.
                match self.sync_one(channel, community_id, ch, &devices, &perms).await {
                    Ok(msgs) => {
                        new.extend(msgs);
                        synced += 1;
                    }
                    Err(e) => {
                        eprintln!("beacon: couldn't catch up a channel, will retry: {e}");
                        first_err.get_or_insert(e);
                    }
                }
            }
        }
        // Nothing worked at all (the server is down, say): report it.
        if synced == 0 {
            if let Some(e) = first_err {
                return Err(e);
            }
        }
        self.announce_profile().await?;
        self.top_up_key_packages().await?;
        Ok(new)
    }

    /// Catch up one channel you're in during `sync`, and add any members' devices it's missing.
    async fn sync_one(&self, channel: &str, community_id: &str, ch: &Value, devices: &HashMap<String, String>, perms: &RolePerms) -> Result<Vec<Message>> {
        let mut new = Vec::new();
        self.store.add_channel(channel, community_id, ch["name"].as_str().unwrap_or_default(), 0)?;
        let share_history = ch["share_history"].as_bool().unwrap_or(false);
        let (want_hist, send_hist) = self.catch_up_with_history(channel, devices, perms, share_history).await?;
        new.extend(want_hist);
        if share_history {
            let joined_epoch = self.store.channels()?.into_iter().find(|c| c.0 == channel).map(|c| c.3).unwrap_or(0);
            let req_key = format!("hist_req:{channel}");
            if joined_epoch > 0 && self.store.get(&req_key).is_none() {
                if self.send_payload_inner(channel, Payload { t: "history_req".into(), ..Default::default() }, false).await.is_ok() {
                    let _ = self.store.set(&req_key, "1");
                }
            }
            if send_hist {
                let sent_key = format!("hist_sent:{channel}");
                let last = self.store.get(&sent_key).and_then(|s| s.parse::<i64>().ok()).unwrap_or(0);
                if now() - last >= 10 {
                    if let Ok(hist) = self.store.export_channel_history(channel, 42 * 1024) {
                        if hist["messages"].as_array().is_some_and(|a| !a.is_empty()) {
                            if self.send_payload_inner(channel, Payload { t: "history_batch".into(), history: Some(hist), ..Default::default() }, false).await.is_ok() {
                                let _ = self.store.set(&sent_key, &now().to_string());
                            }
                        }
                    }
                }
            }
        }
        self.reconcile(channel, devices).await?;
        self.publish_group_info(channel).await;
        Ok(new)
    }

    /// Publish the channel's group info for its current epoch if we haven't yet, so new members can join by
    /// themselves. Best effort: another member may already have published it, or the epoch moved on meanwhile.
    async fn publish_group_info(&self, channel: &str) {
        let Ok(Some(group)) = self.group(channel) else { return };
        if !group.is_active() {
            return;
        }
        let epoch = group.epoch().as_u64();
        let key = format!("gi_epoch:{channel}");
        if self.store.get(&key).is_some_and(|e| e == epoch.to_string()) {
            return;
        }
        let body = match group.export_group_info(self.provider.crypto(), &self.signer, true).map_err(local).and_then(|g| g.tls_serialize_detached().map_err(local)) {
            Ok(b) => b,
            Err(e) => {
                eprintln!("beacon: couldn't export a channel's group info: {e}");
                return;
            }
        };
        match self.server.call("PUT", &format!("/v1/channels/{channel}/groupinfo"), Some(json!({ "epoch": epoch, "body": b64(&body) }))).await {
            // 409: the epoch moved on; 404/405: a server from before this feature. Either way, try again later.
            Ok(_) => {
                let _ = self.store.set(&key, &epoch.to_string());
            }
            Err(e) if e.status == 409 || e.status == 404 || e.status == 405 => {}
            Err(e) => eprintln!("beacon: couldn't publish a channel's group info: {e}"),
        }
    }

    /// Join a channel's encrypted group by ourselves (an MLS external commit) from the group info a member
    /// published. Returns whether we're in. The server only lets people who may read the channel fetch it, and
    /// every member's Beacon checks the newcomer against the server's member list (and removes a device that
    /// doesn't belong, see `reconcile`), the same as for members added the usual way.
    async fn join_by_group_info(&self, channel: &str, community_id: &str, name: &str) -> Result<bool> {
        let info = match self.server.get(&format!("/v1/channels/{channel}/groupinfo")).await {
            Ok(v) => v,
            Err(e) if e.status == 404 || e.status == 405 => return Ok(false),
            Err(e) => return Err(e.into()),
        };
        let Some(bytes) = info["body"].as_str().and_then(unb64) else { return Ok(false) };
        let msg = MlsMessageIn::tls_deserialize_exact(&bytes).map_err(local)?;
        let MlsMessageBodyIn::GroupInfo(group_info) = msg.extract() else { return Err(Error::Local("not a group info".into())) };
        if group_info.group_id().as_slice() != channel.as_bytes() {
            return Err(Error::Local("group info is for another channel".into()));
        }
        let epoch = group_info.epoch().as_u64();
        let (mut group, bundle) = MlsGroup::external_commit_builder()
            .with_config(Self::join_config())
            .build_group(&self.provider, group_info, self.credential()?)
            .map_err(local)?
            .load_psks(self.provider.storage())
            .map_err(local)?
            .build(self.provider.rand(), self.provider.crypto(), &self.signer, |_| true)
            .map_err(local)?
            .finalize(&self.provider)
            .map_err(local)?;
        let (commit, _, _) = bundle.into_contents();
        let commit = commit.tls_serialize_detached().map_err(local)?;
        match self.server.send(channel, "commit", epoch, &commit).await? {
            Some(_) => {
                group.merge_pending_commit(&self.provider).map_err(local)?;
                self.persist()?;
                // Messages from before we joined can't be read; history comes from members as usual.
                self.store.add_channel(channel, community_id, name, group.epoch().as_u64())?;
                self.announce.lock().unwrap().insert(channel.to_string());
                Ok(true)
            }
            None => {
                // Someone else's commit got in first: forget this attempt and use the newer group info next time.
                group.delete(self.provider.storage()).map_err(local)?;
                self.persist()?;
                Ok(false)
            }
        }
    }

    /// (device key -> username, role permissions) for a channel's community, from the server.
    async fn community_context_for(&self, channel: &str) -> Result<(HashMap<String, String>, RolePerms)> {
        let community = self.store.channels()?.into_iter().find(|c| c.0 == channel).map(|c| c.1).ok_or_else(|| Error::Local("Unknown channel".into()))?;
        let c = self.server.get(&format!("/v1/communities/{community}")).await?;
        let ch = c["channels"].as_array().into_iter().flatten().find(|x| x["id"] == channel).cloned();
        Ok((devices_of(&c, ch.as_ref()), role_perms_of(&c)))
    }

    async fn take_welcomes(&self) -> Result<()> {
        let w = self.server.get("/v1/welcomes").await?;
        for item in w["welcomes"].as_array().into_iter().flatten() {
            let channel = item["channel"].as_str().unwrap_or_default();
            let Some(bytes) = item["body"].as_str().and_then(unb64) else { continue };
            let Ok(msg) = MlsMessageIn::tls_deserialize_exact(&bytes) else { continue };
            let MlsMessageBodyIn::Welcome(welcome) = msg.extract() else { continue };
            // A group we were taken out of (it stops being active once we read the removal) is dead; forget it so
            // a welcome that adds us back can be used. A live group is never replaced.
            if let Some(mut old) = self.group(channel)? {
                if old.is_active() {
                    continue;
                }
                old.delete(self.provider.storage()).map_err(local)?;
            }
            match StagedWelcome::new_from_welcome(&self.provider, &Self::join_config(), welcome, None).and_then(|s| s.into_group(&self.provider)) {
                Ok(group) => {
                    // The group ID must be the channel the server delivered it for.
                    if group.group_id().as_slice() != channel.as_bytes() {
                        continue;
                    }
                    let epoch = group.epoch().as_u64();
                    self.persist()?;
                    let community = self.community_of_channel(channel).await?;
                    self.store.add_channel(channel, &community.0, &community.1, epoch)?;
                    self.announce.lock().unwrap().insert(channel.to_string());
                }
                Err(e) => eprintln!("beacon: couldn't use a welcome for a channel: {e:?}"),
            }
        }
        Ok(())
    }

    /// (community ID, channel name) for a channel, from the server.
    async fn community_of_channel(&self, channel: &str) -> Result<(String, String)> {
        let me = self.server.get("/v1/me").await?;
        for s in me["communities"].as_array().into_iter().flatten() {
            let id = s["id"].as_str().unwrap_or_default();
            let community = self.server.get(&format!("/v1/communities/{id}")).await?;
            if let Some(ch) = community["channels"].as_array().into_iter().flatten().find(|c| c["id"] == channel) {
                return Ok((id.to_string(), ch["name"].as_str().unwrap_or_default().to_string()));
            }
        }
        Err(Error::Local("Channel not found in your communities".into()))
    }

    async fn catch_up(&self, channel: &str, devices: &HashMap<String, String>, perms: &RolePerms) -> Result<Vec<Message>> {
        self.catch_up_with_history(channel, devices, perms, false).await.map(|(m, _)| m)
    }

    /// Fetch and process a channel's new messages, in the server's order.
    async fn catch_up_with_history(&self, channel: &str, devices: &HashMap<String, String>, perms: &RolePerms, share_history: bool) -> Result<(Vec<Message>, bool)> {
        let Some(mut group) = self.group(channel)? else { return Ok((vec![], false)) };
        let joined_epoch = self.store.channels()?.into_iter().find(|c| c.0 == channel).map(|c| c.3).unwrap_or(0);
        let mut out = Vec::new();
        let mut send_hist = false;
        loop {
            let after = self.store.last_seq(channel);
            let page = self.server.get(&format!("/v1/channels/{channel}/messages?after={after}&limit=200")).await?;
            let msgs = page["messages"].as_array().cloned().unwrap_or_default();
            if msgs.is_empty() {
                break;
            }
            for m in &msgs {
                let seq = m["seq"].as_i64().unwrap_or(0);
                let epoch = m["epoch"].as_u64().unwrap_or(0);
                // Our own messages were handled when we sent them; messages from before we joined can't be read.
                if m["sender"] != self.device.as_str() && epoch >= joined_epoch {
                    let (msg, req) = self.process(&mut group, channel, m, devices, perms, share_history)?;
                    if let Some(msg) = msg {
                        out.push(msg);
                    }
                    if req {
                        send_hist = true;
                    }
                }
                self.store.set_last_seq(channel, seq)?;
            }
            if msgs.len() < 200 {
                break;
            }
        }
        Ok((out, send_hist))
    }

    /// Process one message from the server. Returns `(chat_message, should_send_history)`.
    fn process(&self, group: &mut MlsGroup, channel: &str, m: &Value, devices: &HashMap<String, String>, perms: &RolePerms, share_history: bool) -> Result<(Option<Message>, bool)> {
        let Some(bytes) = m["body"].as_str().and_then(unb64) else { return Ok((None, false)) };
        let Ok(msg) = MlsMessageIn::tls_deserialize_exact(&bytes) else { return Ok((None, false)) };
        let Ok(protocol) = msg.try_into_protocol_message() else { return Ok((None, false)) };
        if protocol.group_id().as_slice() != channel.as_bytes() {
            return Ok((None, false));
        }
        let processed = match group.process_message(&self.provider, protocol) {
            Ok(p) => p,
            Err(e) => {
                // Usually an epoch we no longer (or never) had keys for; nothing else to do with it.
                eprintln!("beacon: skipped a message in a channel: {e:?}");
                self.persist()?;
                return Ok((None, false));
            }
        };
        let sender = match processed.sender() {
            Sender::Member(leaf) => group.member_at(*leaf),
            _ => None,
        };
        let joined_by_itself = matches!(processed.sender(), Sender::NewMemberCommit);
        let mut send_hist = false;
        let out = match processed.into_content() {
            ProcessedMessageContent::ApplicationMessage(app) => {
                let payload: Option<Payload> = serde_json::from_slice(&app.into_bytes()).ok();
                let (name, device) = match &sender {
                    Some(member) => verified_sender(member, devices),
                    None => ("⚠ unknown".to_string(), String::new()),
                };
                match payload {
                    Some(p) if p.t == "text" || (p.t == "file" && p.file.as_ref().is_some_and(valid_file)) => Some(Message {
                        channel: channel.into(),
                        seq: m["seq"].as_i64().unwrap_or(0),
                        sender: name,
                        sender_device: device,
                        body: p.body,
                        sent_at: m["sent_at"].as_i64().unwrap_or(0),
                        attachment: p.file.map(|mut f| {
                            f["name"] = json!(clean_file_name(f["name"].as_str().unwrap_or_default()));
                            f
                        }),
                        // A reply names its post; a post has a title. Anything odd is shown as a plain message.
                        thread: p.thread.filter(|t| *t > 0),
                        title: if p.thread.is_none() { p.title.as_deref().and_then(clean_title) } else { None },
                        edited_at: None,
                        reply_to: if p.thread.is_none() && p.title.is_none() { p.reply_to.filter(|t| *t > 0) } else { None },
                    }),
                    Some(p) if p.t == "profile" => {
                                        // Only a verified sender's own profile is kept (names marked ⚠ don't count).
                        let ok_avatar = p.file.as_ref().is_none_or(|f| valid_file(f) && f["size"].as_u64().is_some_and(|s| s as usize <= MAX_AVATAR));
                        let color = p.color.clone().filter(|c| valid_color(c)).unwrap_or_default();
                        let frame = p.frame.as_deref().map(clean_cosmetic_id).unwrap_or_default();
                        let badge_title = p.badge_title.as_deref().map(clean_cosmetic_id).unwrap_or_default();
                        if let (false, Some(display), true) = (name.starts_with('⚠'), clean_display_name(&p.body), ok_avatar) {
                            if self.store.set_profile(&name, &display, &color, p.file.as_ref(), &frame, &badge_title, m["seq"].as_i64().unwrap_or(0) + m["sent_at"].as_i64().unwrap_or(0) * 1_000_000)? {
                                let mut t = self.touched.lock().unwrap();
                                if !t.iter().any(|c| c == "profiles") {
                                    t.push("profiles".to_string());
                                }
                            }
                        }
                        None
                    }
                    // What someone is playing: only from a verified sender, a short single line.
                    Some(p) if p.t == "activity" => {
                        if !name.starts_with('⚠') {
                            let game: String = p.body.chars().filter(|c| !c.is_control()).take(100).collect();
                            let mut a = self.activities.lock().unwrap();
                            let mut since = self.activity_since.lock().unwrap();
                            if game.trim().is_empty() {
                                a.remove(&name);
                                since.remove(&name);
                            } else {
                                a.insert(name.clone(), (game.trim().to_string(), std::time::Instant::now()));
                                // Believe a start time only if it isn't in the future or more than a day old.
                                let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
                                match p.since.filter(|t| *t <= now + 60 && now.saturating_sub(*t) < 86_400) {
                                    Some(t) => since.insert(name.clone(), t),
                                    None => since.remove(&name),
                                };
                            }
                            let mut t = self.touched.lock().unwrap();
                            if !t.iter().any(|c| c == "profiles") {
                                t.push("profiles".to_string());
                            }
                        }
                        None
                    }
                    // What someone is listening to on Spotify: only from a verified sender.
                    Some(p) if p.t == "spotify" => {
                        if !name.starts_with('⚠') {
                            let mut s = self.spotify.lock().unwrap();
                            match p.spotify.filter(|v| v["title"].as_str().is_some_and(|t| !t.trim().is_empty())) {
                                Some(v) => {
                                    let title: String = v["title"].as_str().unwrap_or_default().chars().filter(|c| !c.is_control()).take(100).collect();
                                    let artist: String = v["artist"].as_str().unwrap_or_default().chars().filter(|c| !c.is_control()).take(100).collect();
                                    let track_id: String = v["track_id"].as_str().unwrap_or_default().chars().filter(|c| c.is_ascii_alphanumeric()).take(64).collect();
                                    s.insert(name.clone(), (json!({ "title": title, "artist": artist, "track_id": track_id }), std::time::Instant::now()));
                                }
                                None => {
                                    s.remove(&name);
                                }
                            }
                            let mut t = self.touched.lock().unwrap();
                            if !t.iter().any(|c| c == "profiles") {
                                t.push("profiles".to_string());
                            }
                        }
                        None
                    }
                    Some(p) if p.t == "react" && valid_reaction(&p.body) => {
                        if let Some(target) = p.target {
                            self.store.set_reaction(channel, target, &p.body, &name, p.on.unwrap_or(true))?;
                            let mut t = self.touched.lock().unwrap();
                            if !t.iter().any(|c| c == channel) {
                                t.push(channel.to_string());
                            }
                        }
                        None
                    }
                    Some(p) if p.t == "edit" => {
                        if let Some(target) = p.target.filter(|t| *t > 0) {
                            let body = p.body.trim();
                            let new_file = p.file.as_ref().filter(|f| valid_file(f));
                            let allowed = !name.starts_with('⚠')
                                && (!body.is_empty() || new_file.is_some())
                                && body.len() <= 8000
                                && self.store.message(channel, target)?.is_some_and(|orig| orig.sender == name || perms.edit_any.contains(&name));
                            if allowed && self.store.edit_message(channel, target, body, m["sent_at"].as_i64().unwrap_or_else(now))? {
                                if let Some(f) = new_file {
                                    let mut f = f.clone();
                                    f["name"] = json!(clean_file_name(f["name"].as_str().unwrap_or_default()));
                                    self.store.set_attachment(channel, target, &f)?;
                                }
                                let mut t = self.touched.lock().unwrap();
                                if !t.iter().any(|c| c == channel) {
                                    t.push(channel.to_string());
                                }
                            }
                        }
                        None
                    }
                    Some(p) if p.t == "meta" => {
                        if let (Some(target), Some((patch, pin))) = (p.target.filter(|t| *t > 0), p.meta.as_ref().and_then(clean_meta)) {
                            let allowed = !name.starts_with('⚠')
                                && self.store.message(channel, target)?.is_some_and(|orig| {
                                    orig.title.is_some() && orig.thread.is_none() && {
                                        let role = perms.edit_any.contains(&name);
                                        role || (!pin && orig.sender == name)
                                    }
                                });
                            if allowed {
                                self.store.patch_meta(channel, target, &patch)?;
                                let mut t = self.touched.lock().unwrap();
                                if !t.iter().any(|c| c == channel) {
                                    t.push(channel.to_string());
                                }
                            }
                        }
                        None
                    }
                    Some(p) if p.t == "delete" => {
                        if let Some(target) = p.target.filter(|t| *t > 0) {
                            let allowed = !name.starts_with('⚠')
                                && self.store.message(channel, target)?.is_some_and(|orig| orig.sender == name || perms.delete_any.contains(&name));
                            if allowed && self.store.delete_message(channel, target)? {
                                let mut t = self.touched.lock().unwrap();
                                if !t.iter().any(|c| c == channel) {
                                    t.push(channel.to_string());
                                }
                            }
                        }
                        None
                    }
                    Some(p) if p.t == "history_req" => {
                        if share_history && !name.starts_with('⚠') && device != self.device {
                            send_hist = true;
                        }
                        None
                    }
                    Some(p) if p.t == "history_batch" => {
                        if share_history && !name.starts_with('⚠') && device != self.device {
                            if let Some(hist) = &p.history {
                                if self.store.import_channel_history(channel, hist).unwrap_or(0) > 0 {
                                    let mut t = self.touched.lock().unwrap();
                                    if !t.iter().any(|c| c == channel) {
                                        t.push(channel.to_string());
                                    }
                                }
                            }
                        }
                        None
                    }
                    _ => None,
                }
            }
            ProcessedMessageContent::StagedCommitMessage(staged) => {
                for add in staged.add_proposals() {
                    let leaf = add.add_proposal().key_package().leaf_node();
                    if !credential_matches(leaf.credential(), leaf.signature_key().as_slice(), devices) {
                        eprintln!("beacon: a member added a device the server doesn't list for that user");
                    }
                }
                if joined_by_itself {
                    // A newcomer let itself in with the published group info: it must be a device the server lists
                    // for someone who may read this channel. If not, `reconcile` takes it out again.
                    if let Some(leaf) = staged.update_path_leaf_node() {
                        if !credential_matches(leaf.credential(), leaf.signature_key().as_slice(), devices) {
                            eprintln!("beacon: a device the server doesn't list for that user joined a channel; it will be removed");
                        }
                    }
                }
                let added = joined_by_itself || staged.add_proposals().count() > 0;
                group.merge_staged_commit(&self.provider, *staged).map_err(local)?;
                if added {
                    self.announce.lock().unwrap().insert(channel.to_string());
                }
                None
            }
            ProcessedMessageContent::ProposalMessage(p) => {
                group.store_pending_proposal(self.provider.storage(), *p).map_err(local)?;
                None
            }
            _ => None,
        };
        self.persist()?;
        if let Some(msg) = &out {
            self.store.add_message(msg)?;
        }
        Ok((out, send_hist))
    }

    /// Make the channel's group match the server's member list: add devices that are missing, remove ones
    /// whose accounts left. Any member may do this; the server's one-commit-per-epoch rule settles races.
    async fn reconcile(&self, channel: &str, devices: &HashMap<String, String>) -> Result<()> {
        let Some(mut group) = self.group(channel)? else { return Ok(()) };
        if !group.is_active() {
            return Ok(()); // we were taken out of this channel; the next sync forgets it
        }
        let in_group: BTreeMap<String, LeafNodeIndex> = group.members().filter_map(|m| identity_of(&m.credential).map(|(_, d)| (d, m.index))).collect();
        let remove: Vec<LeafNodeIndex> = in_group.iter().filter(|(d, _)| !devices.contains_key(*d) && **d != self.device).map(|(_, i)| *i).collect();
        let mut users: Vec<&String> = devices.iter().filter(|(d, _)| !in_group.contains_key(*d)).map(|(_, u)| u).collect();
        users.sort();
        users.dedup();
        let mut add = Vec::new();
        for user in users {
            // A user whose keys can't be fetched (they just left, say) is skipped, not a reason to add nobody.
            let claimed = match self.server.post("/v1/keypackages/claim", json!({ "username": user })).await {
                Ok(c) => c,
                Err(e) => {
                    eprintln!("beacon: couldn't fetch a member's keys, will retry: {e}");
                    continue;
                }
            };
            for d in claimed["devices"].as_array().into_iter().flatten() {
                let device = d["device_key"].as_str().unwrap_or_default();
                if in_group.contains_key(device) {
                    continue;
                }
                let Some(kp) = d["key_package"].as_str().and_then(unb64) else { continue };
                let Ok(kp) = KeyPackageIn::tls_deserialize_exact(&kp) else { continue };
                let Ok(kp) = kp.validate(self.provider.crypto(), ProtocolVersion::Mls10) else { continue };
                // The key package must be this exact device of this user.
                let leaf = kp.leaf_node();
                if credential_matches(leaf.credential(), leaf.signature_key().as_slice(), devices) && identity_of(leaf.credential()).is_some_and(|(u, d)| &u == user && d == device) {
                    add.push((device.to_string(), kp));
                }
            }
        }
        if !remove.is_empty() {
            let epoch = group.epoch().as_u64();
            let (commit, _, _) = group.remove_members(&self.provider, &self.signer, &remove).map_err(local)?;
            if self.commit(&mut group, channel, epoch, &commit).await? {
                // A removal changes the epoch; reload before adding anyone.
                group = self.group(channel)?.ok_or_else(|| Error::Local("group vanished".into()))?;
            } else {
                return Ok(());
            }
        }
        if !add.is_empty() {
            let epoch = group.epoch().as_u64();
            let kps: Vec<KeyPackage> = add.iter().map(|(_, k)| k.clone()).collect();
            let (commit, welcome, _) = group.add_members(&self.provider, &self.signer, &kps).map_err(local)?;
            if self.commit(&mut group, channel, epoch, &commit).await? {
                self.announce.lock().unwrap().insert(channel.to_string());
                let to: Vec<&String> = add.iter().map(|(d, _)| d).collect();
                self.server.post("/v1/welcomes", json!({ "channel": channel, "to": to, "body": b64(&welcome.tls_serialize_detached().map_err(local)?) })).await?;
            }
        }
        Ok(())
    }

    /// Send a commit; merge it if the server accepted it, drop it if someone else's commit got in first.
    async fn commit(&self, group: &mut MlsGroup, channel: &str, epoch: u64, commit: &MlsMessageOut) -> Result<bool> {
        self.persist()?;
        match self.server.send(channel, "commit", epoch, &commit.tls_serialize_detached().map_err(local)?).await? {
            Some(_) => {
                group.merge_pending_commit(&self.provider).map_err(local)?;
                self.persist()?;
                Ok(true)
            }
            None => {
                group.clear_pending_commit(self.provider.storage()).map_err(local)?;
                self.persist()?;
                Ok(false)
            }
        }
    }
}

/// Device key -> username for the devices that belong in a channel's group: every community member's, or for a
/// private channel only those on its list (from `GET /v1/communities/{id}`).
fn devices_of(community: &Value, channel: Option<&Value>) -> HashMap<String, String> {
    let mut out = HashMap::new();
    let only: Option<Vec<&str>> = channel.filter(|c| c["private"] == true).map(|c| c["access"].as_array().into_iter().flatten().filter_map(|u| u.as_str()).collect());
    for m in community["members"].as_array().into_iter().flatten() {
        let user = m["username"].as_str().unwrap_or_default();
        if only.as_ref().is_some_and(|o| !o.contains(&user)) {
            continue;
        }
        for d in m["devices"].as_array().into_iter().flatten() {
            if let Some(d) = d.as_str() {
                out.insert(d.to_string(), user.to_string());
            }
        }
    }
    out
}

struct RolePerms {
    delete_any: HashSet<String>,
    edit_any: HashSet<String>,
}

fn role_perms_of(community: &Value) -> RolePerms {
    let mut role_del: HashMap<&str, bool> = HashMap::new();
    let mut role_edit: HashMap<&str, bool> = HashMap::new();
    for r in community["roles"].as_array().into_iter().flatten() {
        if let Some(name) = r["name"].as_str() {
            role_del.insert(name, r["permissions"]["delete_any_message"].as_bool().unwrap_or(false));
            role_edit.insert(name, r["permissions"]["edit_any_message"].as_bool().unwrap_or(false));
        }
    }
    let mut delete_any = HashSet::new();
    let mut edit_any = HashSet::new();
    for m in community["members"].as_array().into_iter().flatten() {
        let Some(user) = m["username"].as_str() else { continue };
        let role = m["role"].as_str().unwrap_or("member");
        let can_del = role == "owner" || role_del.get(role).copied().unwrap_or(role == "admin");
        let can_edit = role == "owner" || role_edit.get(role).copied().unwrap_or(role == "admin");
        if can_del {
            delete_any.insert(user.to_string());
        }
        if can_edit {
            edit_any.insert(user.to_string());
        }
    }
    RolePerms { delete_any, edit_any }
}

/// A credential says `<user>:<device>`, its signature key is that device key, and the server lists that
/// device for that user.
fn credential_matches(cred: &Credential, signature_key: &[u8], devices: &HashMap<String, String>) -> bool {
    identity_of(cred).is_some_and(|(u, d)| unb64(&d).as_deref() == Some(signature_key) && devices.get(&d) == Some(&u))
}

/// The sender's name, marked ⚠ if their MLS credential doesn't match what the server lists.
fn verified_sender(member: &Member, devices: &HashMap<String, String>) -> (String, String) {
    match identity_of(&member.credential) {
        Some((u, d)) if credential_matches(&member.credential, &member.signature_key, devices) => (u, d),
        Some((u, d)) => (format!("⚠ {u}"), d),
        None => ("⚠ unknown".into(), String::new()),
    }
}

fn now() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}

#[cfg(test)]
mod vault_tests {
    use super::*;

    #[test]
    fn the_note_opens_only_with_the_same_identity() {
        let id = identity::Identity::generate();
        let plain = json!({ "v": 1, "version": 5, "servers": ["https://a.example", "https://b.example"] }).to_string();
        let sealed = identity::Identity::seal_bytes(plain.as_bytes(), &id.vault_key());
        assert_eq!(parse_vault(&sealed, &id), Some((5, vec!["https://a.example".to_string(), "https://b.example".to_string()])));
        assert_eq!(parse_vault(&sealed, &identity::Identity::generate()), None);
        assert!(!String::from_utf8_lossy(&sealed).contains("a.example"));
    }
}

#[cfg(test)]
mod identity_pin_tests {
    use super::*;

    fn community(key: Option<&str>) -> Value {
        let mut m = json!({ "username": "dana" });
        if let Some(k) = key {
            m["identity"] = json!(k);
        }
        json!({ "members": [m] })
    }

    #[test]
    fn warns_when_a_username_shows_a_different_identity() {
        let dir = std::env::temp_dir().join(format!("beacon-pin-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let store = Store::open(&dir).unwrap();
        let mut c = community(Some("KEY-A"));
        pin_identities(&store, &mut c);
        assert_eq!(c["members"][0]["identity_status"], "pinned");
        let mut c = community(Some("KEY-A"));
        pin_identities(&store, &mut c);
        assert_eq!(c["members"][0]["identity_status"], "same");
        let mut c = community(Some("KEY-B"));
        pin_identities(&store, &mut c);
        assert_eq!(c["members"][0]["identity_status"], "changed");
        // Still flagged on the next look: it is not forgotten.
        let mut c = community(Some("KEY-B"));
        pin_identities(&store, &mut c);
        assert_eq!(c["members"][0]["identity_status"], "changed");
        // The server hiding the identity of someone we pinned is a change too.
        let mut c = community(None);
        pin_identities(&store, &mut c);
        assert_eq!(c["members"][0]["identity_status"], "changed");
        assert_eq!(c["members"][0]["identity_missing"], true);
        // Trusting needs the fingerprint that was on screen.
        let shown = identity::fingerprint_of("KEY-B");
        assert!(accept_pin(&store, "dana", Some("KEY-C"), &shown).is_err());
        assert!(accept_pin(&store, "dana", Some("KEY-B"), &shown).is_ok());
        let mut c = community(Some("KEY-B"));
        pin_identities(&store, &mut c);
        assert_eq!(c["members"][0]["identity_status"], "same");
        // Accepting "no identity" is explicit, then it is fine.
        assert!(accept_pin(&store, "dana", None, &shown).is_err());
        assert!(accept_pin(&store, "dana", None, "none").is_ok());
        let mut c = community(None);
        pin_identities(&store, &mut c);
        assert_eq!(c["members"][0]["identity_status"], "unknown");
        // Older accounts with no identity and no pin are not flagged.
        let mut c = json!({ "members": [{ "username": "eve" }] });
        pin_identities(&store, &mut c);
        assert_eq!(c["members"][0]["identity_status"], "unknown");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
