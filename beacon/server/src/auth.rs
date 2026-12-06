//! Accounts and sign-in with device keys (no passwords). See "Signing in" in PROTOCOL.md.

use crate::util::{b64_decode, hash, new_code, new_token, now, valid_username, ApiError, ApiResult};
use crate::Shared;
use axum::extract::{FromRequestParts, State};
use axum::http::request::Parts;
use axum::Json;
use ed25519_dalek::{Signature, VerifyingKey};
use rusqlite::{params, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Value};
use std::time::Duration;

pub const PREFIX: &str = "lodestone-beacon/v1";
const CHALLENGE_SECS: i64 = 120;
const SESSION_SECS: i64 = 30 * 24 * 3600;

/// Check an Ed25519 signature by a device key (both base64) over `message`.
pub fn verify(device_key: &str, message: &str, signature: &str) -> ApiResult<()> {
    let key: [u8; 32] = b64_decode(device_key).and_then(|k| k.try_into().ok()).ok_or_else(|| ApiError::bad("device_key must be a base64 Ed25519 public key"))?;
    let key = VerifyingKey::from_bytes(&key).map_err(|_| ApiError::bad("device_key isn't a valid Ed25519 key"))?;
    let sig = b64_decode(signature).and_then(|s| Signature::from_slice(&s).ok()).ok_or_else(|| ApiError::bad("signature must be a base64 Ed25519 signature"))?;
    key.verify_strict(message.as_bytes(), &sig).map_err(|_| ApiError::unauthorized("The signature doesn't match"))
}

/// The signed-in device, from `Authorization: Bearer <token>`.
#[derive(Clone, Debug)]
pub struct Auth {
    pub account: i64,
    pub username: String,
    pub device: String,
    pub server_admin: bool,
}

/// Look up a session token (used by the Authorization header and the live connection).
pub fn session(app: &Shared, token: &str) -> ApiResult<Auth> {
    let found = app.db.with(|c| {
        c.query_row(
            "SELECT a.id, a.username, d.key, a.server_admin FROM sessions s JOIN devices d ON d.key = s.device_key JOIN accounts a ON a.id = d.account
             WHERE s.token_hash = ?1 AND s.expires > ?2",
            params![hash(token), now()],
            |r| Ok(Auth { account: r.get(0)?, username: r.get(1)?, device: r.get(2)?, server_admin: r.get::<_, i64>(3)? == 1 }),
        )
        .optional()
    })?;
    let me = found.ok_or_else(|| ApiError::unauthorized("Sign in again"))?;
    app.seen.lock().unwrap().insert(me.account, std::time::Instant::now());
    Ok(me)
}

impl FromRequestParts<Shared> for Auth {
    type Rejection = ApiError;

    async fn from_request_parts(parts: &mut Parts, app: &Shared) -> Result<Self, Self::Rejection> {
        let token = parts
            .headers
            .get("authorization")
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.strip_prefix("Bearer "))
            .ok_or_else(|| ApiError::unauthorized("Sign in first"))?;
        session(app, token.trim())
    }
}

#[derive(Deserialize)]
pub struct Register {
    username: String,
    device_key: String,
    signature: String,
    invite: String,
    /// The person's identity key (base64 Ed25519), with its signature over
    /// `lodestone-beacon/v1 identity <server url> <username> <device_key>`. Optional: older clients register without one.
    #[serde(default)]
    identity_key: Option<String>,
    #[serde(default)]
    identity_signature: Option<String>,
}

/// Make an account with its first device. Needs an invite code or the server's setup code.
pub async fn register(State(app): State<Shared>, Json(r): Json<Register>) -> ApiResult<Json<Value>> {
    let username = r.username.trim().to_ascii_lowercase();
    if !valid_username(&username) {
        return Err(ApiError::bad("Usernames need 2 to 32 characters: a-z, 0-9, _ . -"));
    }
    if !app.limits.allow(&format!("register:{}", r.device_key), 5, Duration::from_secs(600)) {
        return Err(ApiError(axum::http::StatusCode::TOO_MANY_REQUESTS, "Too many attempts; try again later".into()));
    }
    let canonical = app.canonical_public_url();
    verify(&r.device_key, &format!("{PREFIX} register {canonical} {username} {}", r.device_key), &r.signature)?;
    if let Some(identity) = &r.identity_key {
        let sig = r.identity_signature.as_deref().ok_or_else(|| ApiError::bad("identity_signature is required with identity_key"))?;
        verify(identity, &format!("{PREFIX} identity {canonical} {username} {}", r.device_key), sig)?;
    }
    let code = r.invite.trim().to_string();
    let joined = app.db.with(|c| {
        let tx = c.transaction()?;
        let setup = tx.query_row("SELECT 1 FROM setup WHERE code_hash = ?1", [hash(&code)], |_| Ok(())).optional()?.is_some();
        let invite_community = if setup { None } else { crate::api::usable_invite(&tx, &code)? };
        if !setup && invite_community.is_none() {
            return Ok(Err(ApiError::forbidden("That invite or setup code isn't valid (it may have expired or been used up)")));
        }
        if tx.query_row("SELECT 1 FROM accounts WHERE username = ?1", [&username], |_| Ok(())).optional()?.is_some() {
            return Ok(Err(ApiError::conflict("That username is taken on this server")));
        }
        if tx.query_row("SELECT 1 FROM devices WHERE key = ?1", [&r.device_key], |_| Ok(())).optional()?.is_some() {
            return Ok(Err(ApiError::conflict("This device is already registered")));
        }
        if let Some(identity) = &r.identity_key {
            if let Some(existing) = tx.query_row("SELECT username FROM accounts WHERE identity_key = ?1", [identity], |r| r.get::<_, String>(0)).optional()? {
                return Ok(Err(ApiError::conflict(format!("Your identity already has an account on this server (@{existing}); sign in to it instead"))));
            }
        }
        tx.execute("INSERT INTO accounts (username, server_admin, created, identity_key) VALUES (?1, ?2, ?3, ?4)", params![username, setup as i64, now(), r.identity_key])?;
        let account = tx.last_insert_rowid();
        tx.execute("INSERT INTO devices (key, account, created) VALUES (?1, ?2, ?3)", params![r.device_key, account, now()])?;
        if setup {
            tx.execute("DELETE FROM setup", [])?;
        }
        if let Some(community) = &invite_community {
            crate::api::add_member(&tx, community, account, &code)?;
        }
        tx.commit()?;
        Ok(Ok(invite_community))
    })??;
    if joined.is_none() {
        // First admin registered with the setup code: transition from wait -> OG and revoke BRN claim code.
        let _ = app.brn.promote_to_og(&app.db, &app.cfg.public_url);
    }
    if let Some(community) = &joined {
        app.live.member_joined(&app, community, &username);
    }
    app.brn.replicate_state(&app, "register");
    Ok(Json(json!({ "username": username, "server_admin": joined.is_none(), "joined_community": joined })))
}

#[derive(Deserialize)]
pub struct ChallengeReq {
    device_key: String,
}

/// Step 1 of signing in: a single-use nonce for this device to sign.
pub async fn challenge(State(app): State<Shared>, Json(r): Json<ChallengeReq>) -> ApiResult<Json<Value>> {
    let nonce = new_code() + &new_code();
    let ok = app.db.with(|c| {
        c.execute("DELETE FROM challenges WHERE expires < ?1", [now()])?;
        if c.query_row("SELECT 1 FROM devices WHERE key = ?1", [&r.device_key], |_| Ok(())).optional()?.is_none() {
            return Ok(false);
        }
        let waiting: i64 = c.query_row("SELECT COUNT(*) FROM challenges WHERE device_key = ?1", [&r.device_key], |r| r.get(0))?;
        if waiting >= 5 {
            return Ok(false);
        }
        c.execute("INSERT INTO challenges (nonce, device_key, expires) VALUES (?1, ?2, ?3)", params![nonce, r.device_key, now() + CHALLENGE_SECS])?;
        Ok(true)
    })?;
    // Same answer for unknown devices and for too many waiting challenges: don't reveal which keys exist.
    if !ok {
        return Err(ApiError::unauthorized("Can't sign in this device"));
    }
    Ok(Json(json!({ "nonce": nonce })))
}

#[derive(Deserialize)]
pub struct SessionReq {
    device_key: String,
    nonce: String,
    signature: String,
}

/// Step 2: the signed nonce for a session token.
pub async fn new_session(State(app): State<Shared>, Json(r): Json<SessionReq>) -> ApiResult<Json<Value>> {
    let used = app.db.with(|c| {
        c.execute("DELETE FROM challenges WHERE nonce = ?1 AND device_key = ?2 AND expires >= ?3", params![r.nonce, r.device_key, now()])
    })?;
    if used != 1 {
        return Err(ApiError::unauthorized("That sign-in challenge expired; start again"));
    }
    verify(&r.device_key, &format!("{PREFIX} login {} {}", app.canonical_public_url(), r.nonce), &r.signature)?;
    let token = new_token();
    let expires = now() + SESSION_SECS;
    app.db.with(|c| {
        c.execute("DELETE FROM sessions WHERE expires < ?1", [now()])?;
        c.execute("INSERT INTO sessions (token_hash, device_key, expires) VALUES (?1, ?2, ?3)", params![hash(&token), r.device_key, expires])
    })?;
    Ok(Json(json!({ "token": token, "expires": expires })))
}

#[derive(Deserialize)]
pub struct AddDevice {
    device_key: String,
    signature: String,
}

/// Add another device to your account. The new device signs, proving it holds its key.
pub async fn add_device(State(app): State<Shared>, me: Auth, Json(r): Json<AddDevice>) -> ApiResult<Json<Value>> {
    verify(&r.device_key, &format!("{PREFIX} add-device {} {} {}", app.canonical_public_url(), me.username, r.device_key), &r.signature)?;
    let added = app.db.with(|c| {
        let count: i64 = c.query_row("SELECT COUNT(*) FROM devices WHERE account = ?1", [me.account], |r| r.get(0))?;
        if count >= 10 {
            return Ok(Err(ApiError::bad("An account can have at most 10 devices")));
        }
        match c.execute("INSERT INTO devices (key, account, created) VALUES (?1, ?2, ?3)", params![r.device_key, me.account, now()]) {
            Ok(_) => Ok(Ok(())),
            Err(rusqlite::Error::SqliteFailure(e, _)) if e.code == rusqlite::ErrorCode::ConstraintViolation => Ok(Err(ApiError::conflict("This device is already registered"))),
            Err(e) => Err(e),
        }
    })?;
    added?;
    Ok(Json(json!({ "ok": true })))
}

/// Sign out this device (ends the session).
pub async fn sign_out(State(app): State<Shared>, me: Auth) -> ApiResult<Json<Value>> {
    app.db.with(|c| c.execute("DELETE FROM sessions WHERE device_key = ?1", [&me.device]))?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct RecoverChallengeReq {
    identity_key: String,
}

/// Step 1 of recovering an account with the person's identity key on a new device: a single-use nonce. The same
/// answer whether or not the identity has an account here, so this can't be used to look identities up.
pub async fn recover_challenge(State(app): State<Shared>, Json(r): Json<RecoverChallengeReq>) -> ApiResult<Json<Value>> {
    if b64_decode(&r.identity_key).is_none_or(|k| k.len() != 32) {
        return Err(ApiError::bad("identity_key must be a base64 Ed25519 public key"));
    }
    if !app.limits.allow("recover-challenges", 60, Duration::from_secs(60)) {
        return Err(ApiError(axum::http::StatusCode::TOO_MANY_REQUESTS, "Too many attempts; try again in a minute".into()));
    }
    let nonce = new_code() + &new_code();
    app.db.with(|c| {
        c.execute("DELETE FROM recover_challenges WHERE expires < ?1", [now()])?;
        let waiting: i64 = c.query_row("SELECT COUNT(*) FROM recover_challenges WHERE identity_key = ?1", [&r.identity_key], |r| r.get(0))?;
        if waiting >= 5 {
            c.execute("DELETE FROM recover_challenges WHERE identity_key = ?1", [&r.identity_key])?;
        }
        c.execute("INSERT INTO recover_challenges (nonce, identity_key, expires) VALUES (?1, ?2, ?3)", params![nonce, r.identity_key, now() + CHALLENGE_SECS])
    })?;
    Ok(Json(json!({ "nonce": nonce })))
}

#[derive(Deserialize)]
pub struct RecoverReq {
    identity_key: String,
    device_key: String,
    nonce: String,
    /// Over `lodestone-beacon/v1 recover <server url> <identity_key> <device_key> <nonce>`.
    identity_signature: String,
    /// Over `lodestone-beacon/v1 recover-device <server url> <device_key> <nonce>`: the new device holds its key.
    device_signature: String,
}

/// Step 2: add this (new) device to the account that belongs to the person's identity key.
pub async fn recover(State(app): State<Shared>, Json(r): Json<RecoverReq>) -> ApiResult<Json<Value>> {
    if !app.limits.allow(&format!("recover:{}", r.identity_key), 10, Duration::from_secs(600)) {
        return Err(ApiError(axum::http::StatusCode::TOO_MANY_REQUESTS, "Too many attempts; try again later".into()));
    }
    let canonical = app.canonical_public_url();
    verify(&r.identity_key, &format!("{PREFIX} recover {canonical} {} {} {}", r.identity_key, r.device_key, r.nonce), &r.identity_signature)?;
    verify(&r.device_key, &format!("{PREFIX} recover-device {canonical} {} {}", r.device_key, r.nonce), &r.device_signature)?;
    let username = app.db.with(|c| {
        let tx = c.transaction()?;
        let used = tx.execute("DELETE FROM recover_challenges WHERE nonce = ?1 AND identity_key = ?2 AND expires >= ?3", params![r.nonce, r.identity_key, now()])?;
        if used != 1 {
            return Ok(Err(ApiError::unauthorized("That challenge expired; start again")));
        }
        let account: Option<(i64, String)> = tx.query_row("SELECT id, username FROM accounts WHERE identity_key = ?1", [&r.identity_key], |r| Ok((r.get(0)?, r.get(1)?))).optional()?;
        let Some((account, username)) = account else { return Ok(Err(ApiError::not_found("Your identity has no account on this server"))) };
        if tx.query_row("SELECT 1 FROM devices WHERE key = ?1", [&r.device_key], |_| Ok(())).optional()?.is_some() {
            return Ok(Err(ApiError::conflict("This device is already registered")));
        }
        let count: i64 = tx.query_row("SELECT COUNT(*) FROM devices WHERE account = ?1", [account], |r| r.get(0))?;
        if count >= 10 {
            return Ok(Err(ApiError::bad("An account can have at most 10 devices; remove one first")));
        }
        tx.execute("INSERT INTO devices (key, account, created) VALUES (?1, ?2, ?3)", params![r.device_key, account, now()])?;
        tx.commit()?;
        Ok(Ok(username))
    })??;
    Ok(Json(json!({ "username": username })))
}
