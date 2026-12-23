//! A small encrypted note per account, kept for the person's apps: the list of servers they use, locked with a key
//! derived from their identity so the server can't read it. The server only stores it, up to 32 KiB, and keeps the
//! copy with the newest `version` (the client's own timestamp), so two devices that disagree end up on the newer one.

use crate::auth::Auth;
use crate::util::{now, ApiError, ApiResult};
use crate::Shared;
use axum::body::Bytes;
use axum::extract::{Query, State};
use axum::http::{header, HeaderMap, HeaderValue};
use axum::response::{IntoResponse, Response};
use axum::Json;
use rusqlite::{params, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Value};

pub const MAX_VAULT: usize = 32 * 1024;

#[derive(Deserialize)]
pub struct PutQuery {
    version: i64,
}

/// `PUT /v1/me/vault?version=N` (signed in; body is the encrypted note). Kept only if `N` is at least as new as the
/// stored one; otherwise answers 409 with the stored version so the app can fetch the newer copy instead.
pub async fn put(State(app): State<Shared>, me: Auth, Query(q): Query<PutQuery>, body: Bytes) -> ApiResult<Json<Value>> {
    if body.is_empty() || body.len() > MAX_VAULT {
        return Err(ApiError::bad("The note can be at most 32 KiB"));
    }
    if !app.limits.allow(&format!("vault:{}", me.account), 60, std::time::Duration::from_secs(600)) {
        return Err(ApiError::bad("Too many updates; try again in a few minutes"));
    }
    let stored: Option<i64> = app.db.with(|c| {
        let cur = c.query_row("SELECT version FROM account_vault WHERE account = ?1", [me.account], |r| r.get(0)).optional()?;
        if cur.is_none_or(|v: i64| q.version >= v) {
            c.execute(
                "INSERT INTO account_vault (account, data, version, updated) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(account) DO UPDATE SET data = excluded.data, version = excluded.version, updated = excluded.updated",
                params![me.account, body.to_vec(), q.version, now()],
            )?;
            return Ok(None);
        }
        Ok(cur)
    })?;
    match stored {
        None => Ok(Json(json!({ "ok": true }))),
        Some(v) => Err(ApiError::conflict(format!("A newer copy is stored (version {v})"))),
    }
}

/// `GET /v1/me/vault` (signed in): the stored encrypted note, with its version in the `x-vault-version` header.
pub async fn get(State(app): State<Shared>, me: Auth) -> ApiResult<Response> {
    let row: Option<(Vec<u8>, i64)> = app.db.with(|c| c.query_row("SELECT data, version FROM account_vault WHERE account = ?1", [me.account], |r| Ok((r.get(0)?, r.get(1)?))).optional())?;
    let (data, version) = row.ok_or_else(|| ApiError::not_found("Nothing stored"))?;
    let mut h = HeaderMap::new();
    h.insert(header::CONTENT_TYPE, HeaderValue::from_static("application/octet-stream"));
    h.insert("x-vault-version", HeaderValue::from_str(&version.to_string()).unwrap());
    Ok((h, data).into_response())
}
