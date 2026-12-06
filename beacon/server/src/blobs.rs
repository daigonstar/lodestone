//! Attachments: files encrypted on the sender's device, stored here as opaque bytes. The key travels
//! inside the (end-to-end encrypted) message, so the server can't read them. Only members of the file's
//! community can download it; files go when their channel or community is deleted.

use crate::api::require_member;
use crate::auth::Auth;
use crate::util::{new_id, now, ApiError, ApiResult};
use crate::Shared;
use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::http::{header, HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use rusqlite::{params, OptionalExtension};
use serde_json::{json, Value};
use std::time::Duration;

fn valid_id(id: &str) -> bool {
    id.len() == 24 && id.bytes().all(|b| b.is_ascii_hexdigit())
}

/// `POST /v1/channels/{channel}/blobs` with the encrypted file as the body.
pub async fn upload(State(app): State<Shared>, me: Auth, Path(channel): Path<String>, body: Bytes) -> ApiResult<Json<Value>> {
    let community = crate::api::channel_community(&app, &channel, &me)?;
    let rt = app.runtime.get();
    let (comm_quota_mb, comm_max_file_mb): (Option<i64>, Option<i64>) = app.db.with(|c| {
        c.query_row("SELECT quota_mb, max_file_mb FROM communities WHERE id = ?1", [&community], |r| Ok((r.get(0)?, r.get(1)?)))
    })?;
    let max_file = comm_max_file_mb
        .map(|mb| (mb as u64) * 1024 * 1024)
        .unwrap_or_else(|| app.runtime.effective_max_file(&app.cfg));
    let community_quota = comm_quota_mb
        .map(|mb| (mb as u64) * 1024 * 1024)
        .unwrap_or_else(|| app.runtime.effective_community_quota(&app.cfg));

    if body.is_empty() || body.len() as u64 > max_file {
        return Err(ApiError::bad(format!("Files can be at most {} MB", (max_file / 1024 / 1024).max(1))));
    }
    if !app.limits.allow(&format!("blob:{}", me.device), rt.uploads_per_minute, Duration::from_secs(60)) {
        return Err(ApiError(StatusCode::TOO_MANY_REQUESTS, format!("Slow down: at most {} files a minute", rt.uploads_per_minute)));
    }
    let used: i64 = app.db.with(|c| c.query_row("SELECT COALESCE(SUM(size), 0) FROM blobs WHERE community = ?1", [&community], |r| r.get(0)))?;
    if used as u64 + body.len() as u64 > community_quota {
        return Err(ApiError::bad("This community is out of space for files; ask its owner to delete old channels"));
    }
    let id = new_id();
    std::fs::create_dir_all(&app.cfg.blob_dir).map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, format!("storage: {e}")))?;
    let tmp = app.cfg.blob_dir.join(format!("{id}.part"));
    std::fs::write(&tmp, &body).and_then(|_| std::fs::rename(&tmp, app.cfg.blob_dir.join(&id))).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        ApiError(StatusCode::INTERNAL_SERVER_ERROR, format!("storage: {e}"))
    })?;
    app.db.with(|c| {
        c.execute(
            "INSERT INTO blobs (id, community, channel, uploader, size, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![id, community, channel, me.account, body.len() as i64, now()],
        )
    })?;
    app.brn.replicate_blob(&app, id.clone(), body.to_vec());
    app.brn.replicate_state(&app, "blob_upload");
    Ok(Json(json!({ "id": id, "size": body.len() })))
}

/// `GET /v1/blobs/{id}`: the encrypted bytes, for members of the file's community. Served so that no
/// browser would ever run or display it as anything.
pub async fn download(State(app): State<Shared>, me: Auth, Path(id): Path<String>) -> ApiResult<Response> {
    if !valid_id(&id) {
        return Err(ApiError::not_found("No such file"));
    }
    let row: Option<(String, String)> = app.db.with(|c| c.query_row("SELECT community, channel FROM blobs WHERE id = ?1", [&id], |r| Ok((r.get(0)?, r.get(1)?))).optional())?;
    let (community, channel) = row.ok_or_else(|| ApiError::not_found("No such file"))?;
    require_member(&app, &community, &me).map_err(|_| ApiError::not_found("No such file"))?;
    // Files in a private channel are for the people on its list only.
    if !app.db.with(|c| crate::api::can_read(c, &channel, me.account)).unwrap_or(false) {
        return Err(ApiError::not_found("No such file"));
    }
    let bytes = match std::fs::read(app.cfg.blob_dir.join(&id)) {
        Ok(b) => b,
        Err(_) => app
            .brn
            .fetch_blob_from_peers(&app, &id)
            .await
            .ok_or_else(|| ApiError::not_found("No such file"))?,
    };
    let mut h = HeaderMap::new();
    h.insert(header::CONTENT_TYPE, HeaderValue::from_static("application/octet-stream"));
    h.insert(header::CONTENT_DISPOSITION, HeaderValue::from_static("attachment"));
    h.insert("x-content-type-options", HeaderValue::from_static("nosniff"));
    h.insert(header::CONTENT_SECURITY_POLICY, HeaderValue::from_static("default-src 'none'; sandbox"));
    Ok((h, bytes).into_response())
}

/// Delete stored files that no longer belong to a channel (after channel or community deletes, at start).
pub fn sweep(app: &Shared) {
    let keep: std::collections::HashSet<String> = app
        .db
        .with(|c| c.prepare("SELECT id FROM blobs")?.query_map([], |r| r.get(0))?.collect())
        .unwrap_or_default();
    for e in std::fs::read_dir(&app.cfg.blob_dir).into_iter().flatten().flatten() {
        let name = e.file_name().to_string_lossy().into_owned();
        if !keep.contains(&name) {
            let _ = std::fs::remove_file(e.path());
        }
    }
}
