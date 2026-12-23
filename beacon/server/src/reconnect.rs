//! Letting someone back into their account on a new identity, when they have lost their old one entirely.
//!
//! Only a server admin can start it. They make a one-time code for a username (valid 24 hours); the person enters it
//! on a device with their new identity, and the account then belongs to that identity: its old devices are removed
//! and the account's `identity_key` is replaced. The change is public: every member list shows the date
//! (`identity_changed`), and apps that had seen the old identity warn that it changed. Message keys are not carried
//! over (they belong to devices): the new device is added to channels as any new device is, and reads from then on.

use crate::auth::{verify, Auth, PREFIX};
use crate::util::{hash, new_code, now, ApiError, ApiResult};
use crate::Shared;
use axum::extract::State;
use axum::Json;
use rusqlite::{params, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Value};
use std::time::Duration;

const VALID_FOR: i64 = 24 * 3600;

#[derive(Deserialize)]
pub struct Issue {
    username: String,
}

/// `POST /v1/server/reconnect` `{ username }` (server admin): a one-time code that lets that person's new identity
/// take over the account.
pub async fn issue(State(app): State<Shared>, me: Auth, Json(r): Json<Issue>) -> ApiResult<Json<Value>> {
    if !me.server_admin {
        return Err(ApiError::forbidden("Only server admins can let someone back in"));
    }
    if !app.limits.allow(&format!("reconnect-issue:{}", me.account), 20, Duration::from_secs(3600)) {
        return Err(ApiError(axum::http::StatusCode::TOO_MANY_REQUESTS, "Too many codes; try again later".into()));
    }
    let username = r.username.trim().to_ascii_lowercase();
    let code = new_code();
    app.db.with(|c| {
        c.execute("DELETE FROM reconnect_codes WHERE expires < ?1", [now()])?;
        let Some(account) = c.query_row("SELECT id FROM accounts WHERE username = ?1", [&username], |r| r.get::<_, i64>(0)).optional()? else {
            return Ok(Err(ApiError::not_found("No such user on this server")));
        };
        c.execute("DELETE FROM reconnect_codes WHERE account = ?1", [account])?;
        c.execute("INSERT INTO reconnect_codes (code_hash, account, expires) VALUES (?1, ?2, ?3)", params![hash(&code), account, now() + VALID_FOR])?;
        Ok(Ok(()))
    })??;
    Ok(Json(json!({ "code": code, "username": username, "expires": now() + VALID_FOR })))
}

#[derive(Deserialize)]
pub struct Reconnect {
    code: String,
    identity_key: String,
    device_key: String,
    /// The new identity's signature over `lodestone-beacon/v1 reconnect <server> <identity_key> <device_key> <code>`.
    identity_signature: String,
    /// The new device's signature over `lodestone-beacon/v1 reconnect-device <server> <device_key> <code>`.
    device_signature: String,
}

/// `POST /v1/reconnect` (no sign-in; the code is the proof): the account named by the code now belongs to the new
/// identity, with the new device as its only device.
pub async fn reconnect(State(app): State<Shared>, Json(r): Json<Reconnect>) -> ApiResult<Json<Value>> {
    if !app.limits.allow("reconnect", 20, Duration::from_secs(600)) {
        return Err(ApiError(axum::http::StatusCode::TOO_MANY_REQUESTS, "Too many attempts; try again later".into()));
    }
    let canonical = app.canonical_public_url();
    verify(&r.identity_key, &format!("{PREFIX} reconnect {canonical} {} {} {}", r.identity_key, r.device_key, r.code), &r.identity_signature)?;
    verify(&r.device_key, &format!("{PREFIX} reconnect-device {canonical} {} {}", r.device_key, r.code), &r.device_signature)?;
    let username = app.db.with(|c| {
        let tx = c.transaction()?;
        let Some(account) = tx
            .query_row("SELECT account FROM reconnect_codes WHERE code_hash = ?1 AND expires >= ?2", params![hash(r.code.trim()), now()], |r| r.get::<_, i64>(0))
            .optional()?
        else {
            return Ok(Err(ApiError::unauthorized("That code is wrong or has expired")));
        };
        tx.execute("DELETE FROM reconnect_codes WHERE code_hash = ?1", [hash(r.code.trim())])?;
        if tx.query_row("SELECT 1 FROM accounts WHERE identity_key = ?1 AND id != ?2", params![r.identity_key, account], |_| Ok(())).optional()?.is_some() {
            return Ok(Err(ApiError::conflict("That identity already has another account on this server")));
        }
        if tx.query_row("SELECT 1 FROM devices WHERE key = ?1", [&r.device_key], |_| Ok(())).optional()?.is_some() {
            return Ok(Err(ApiError::conflict("This device is already registered")));
        }
        // Everything the old identity's devices could do ends here.
        tx.execute("DELETE FROM devices WHERE account = ?1", [account])?;
        tx.execute("UPDATE accounts SET identity_key = ?1, identity_changed = ?2 WHERE id = ?3", params![r.identity_key, now(), account])?;
        tx.execute("INSERT INTO devices (key, account, created) VALUES (?1, ?2, ?3)", params![r.device_key, account, now()])?;
        let username: String = tx.query_row("SELECT username FROM accounts WHERE id = ?1", [account], |r| r.get(0))?;
        tx.commit()?;
        Ok(Ok(username))
    })??;
    Ok(Json(json!({ "username": username })))
}
