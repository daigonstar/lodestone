//! Separate-port Server Settings & BRN Orchestration UI (`BEACON_ADMIN_BIND`, default `127.0.0.1:8081`).
//!
//! Security model:
//! - Completely isolated from the client API port (`8080`).
//! - On first start (before a password is created), authenticates with a one-time bootstrap token
//!   (printed once on boot or provided via `BEACON_ADMIN_TOKEN`), prompting the admin to create
//!   their own password (PBKDF2-HMAC-SHA256, 600,000 iterations, random 16-byte salt).
//! - Once a password is set, the bootstrap token is permanently deleted.
//! - Sessions use `HttpOnly; SameSite=Strict` cookies; mutating endpoints also require the
//!   `X-Beacon-Admin: 1` header as a CSRF guard.
//! - If the server is claimed as a BRN Node, this listener is shut down immediately and never
//!   bound again while in node mode.

use crate::brn::{constant_time_eq, BrnMode};
use crate::db::Db;
use crate::runtime_config::RuntimeSettingsPatch;
use crate::settings::RolePerms;
use crate::util::{b64, b64_decode, clean_name, hash, new_id, new_token, now, random_bytes, ApiError, ApiResult};
use crate::Shared;
use axum::extract::{FromRequestParts, Path, Query, State};
use axum::http::request::Parts;
use axum::http::{header, HeaderMap, HeaderValue, StatusCode};
use axum::response::{Html, IntoResponse, Response};
use axum::routing::{delete, get, patch, post, put};
use axum::{Json, Router};
use rusqlite::{params, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::time::Duration;

const ADMIN_UI_HTML: &str = include_str!("admin_ui.html");
const COOKIE_NAME: &str = "beacon_admin";
const SESSION_SECS: i64 = 24 * 3600;

#[cfg(not(test))]
const PBKDF2_ITERS: u32 = 600_000;
#[cfg(test)]
const PBKDF2_ITERS: u32 = 10_000;

/// Prepare a one-time bootstrap admin token on first boot (when no password has been set yet
/// and the server is not a claimed BRN node). Returns `Some(token)` only if newly generated.
pub fn bootstrap_token_if_needed(db: &Db, env_token: Option<&str>) -> rusqlite::Result<Option<String>> {
    if db.get_setting("brn_mode")?.as_deref() == Some("node") {
        return Ok(None);
    }
    if db.get_setting("admin_password_hash")?.is_some() {
        return Ok(None);
    }
    if let Some(tok) = env_token.map(str::trim).filter(|t| !t.is_empty()) {
        db.set_setting("admin_bootstrap_hash", &hash(tok))?;
        return Ok(None);
    }
    let token = new_token();
    db.set_setting("admin_bootstrap_hash", &hash(&token))?;
    Ok(Some(token))
}

pub fn has_password(db: &Db) -> bool {
    db.get_setting("admin_password_hash").ok().flatten().is_some()
}

pub fn router(app: Shared) -> Router {
    Router::new()
        .route("/", get(ui_page))
        .route("/api/health", get(health))
        .route("/api/login", post(login))
        .route("/api/logout", post(logout))
        .route("/api/me", get(me))
        .route("/api/password", post(set_password))
        .route("/api/sessions", get(list_sessions))
        .route("/api/sessions/{prefix}", delete(revoke_session))
        .route("/api/overview", get(overview))
        .route("/api/settings", get(get_settings).patch(patch_settings))
        .route("/api/settings/giphy", put(set_giphy_key))
        .route("/api/settings/ai", put(set_ai_settings))
        .route("/api/settings/ai/models", get(list_ai_models))
        .route("/api/settings/ai/test", post(test_ai_prompt))
        .route("/api/bots/characters", get(list_bot_characters))
        .route("/api/bots/portraits/{character}", get(get_bot_portrait))
        .route("/api/bots", get(list_bots).post(create_bot))
        .route("/api/bots/{id}", patch(update_bot).delete(delete_bot))
        .route("/api/bots/{id}/test", post(test_bot))
        .route("/api/bots/{id}/communities/{cid}", post(attach_bot_community).delete(detach_bot_community))
        .route("/api/bots/{id}/communities/{cid}/channels", put(set_bot_channels))
        .route("/api/users", get(list_users))
        .route("/api/users/{id}", get(get_user).patch(patch_user).delete(delete_user))
        .route("/api/users/{id}/revoke-sessions", post(revoke_user_sessions))
        .route("/api/users/{id}/games", get(games_get).post(games_edit))
        .route("/api/users/{id}/games/undo", post(games_undo))
        .route("/api/game-catalog", get(games_catalog))
        .route("/api/game-limits", get(games_limits_get).put(games_limits_put))
        .route("/api/communities", get(list_communities))
        .route("/api/communities/{id}", get(get_community).patch(patch_community).delete(delete_community))
        .route("/api/communities/{id}/transfer", post(transfer_community))
        .route("/api/communities/{id}/channels", post(create_channel))
        .route("/api/communities/{id}/channels/{ch}", patch(update_channel).delete(delete_channel))
        .route("/api/communities/{id}/categories", post(create_category))
        .route("/api/communities/{id}/categories/{cat}", patch(rename_category).delete(delete_category))
        .route("/api/communities/{id}/roles", post(create_role))
        .route("/api/communities/{id}/roles/{name}", patch(update_role).delete(delete_role))
        .route("/api/communities/{id}/members/{username}/role", put(set_member_role))
        .route("/api/communities/{id}/members/{username}", delete(remove_member))
        .route("/api/communities/{id}/bans/{username}", delete(unban_member))
        .route("/api/communities/{id}/invites/{short_id}", delete(revoke_invite))
        .route("/api/netdebug", get(netdebug_status).post(netdebug_set))
        .route("/api/netdebug/log", get(netdebug_log).delete(netdebug_clear))
        .route("/api/brn", get(get_brn))
        .route("/api/brn/promote-og", post(brn_promote_og))
        .route("/api/brn/claim", post(brn_claim))
        .route("/api/brn/nodes/{node_id}", delete(brn_remove_node))
        .route("/api/brn/deputy", put(brn_set_deputy))
        .route("/api/brn/command", post(brn_command))
        .layer(axum::extract::DefaultBodyLimit::max(2 * 1024 * 1024))
        .layer(axum::middleware::map_response(|mut r: Response| async move {
            r.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
            r.headers_mut().insert("x-content-type-options", HeaderValue::from_static("nosniff"));
            r.headers_mut().insert("x-frame-options", HeaderValue::from_static("DENY"));
            r
        }))
        .with_state(app)
}

async fn ui_page() -> Response {
    let mut h = HeaderMap::new();
    h.insert(
        header::CONTENT_SECURITY_POLICY,
        HeaderValue::from_static("default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'"),
    );
    (h, Html(ADMIN_UI_HTML)).into_response()
}

// ---------- admin auth extractor ----------

pub struct AdminAuth {
    pub token_hash: String,
}

fn extract_cookie(headers: &HeaderMap, name: &str) -> Option<String> {
    let raw = headers.get(header::COOKIE)?.to_str().ok()?;
    for part in raw.split(';') {
        let mut kv = part.trim().splitn(2, '=');
        if kv.next() == Some(name) {
            return kv.next().map(str::to_string);
        }
    }
    None
}

impl FromRequestParts<Shared> for AdminAuth {
    type Rejection = ApiError;

    async fn from_request_parts(parts: &mut Parts, app: &Shared) -> Result<Self, Self::Rejection> {
        // CSRF protection on all mutating methods.
        if !matches!(parts.method, axum::http::Method::GET | axum::http::Method::HEAD | axum::http::Method::OPTIONS) {
            let csrf_ok = parts
                .headers
                .get("x-beacon-admin")
                .and_then(|v| v.to_str().ok())
                == Some("1");
            if !csrf_ok {
                return Err(ApiError::forbidden("Missing X-Beacon-Admin header"));
            }
        }
        let token = extract_cookie(&parts.headers, COOKIE_NAME)
            .ok_or_else(|| ApiError::unauthorized("Admin sign-in required"))?;
        let th = hash(&token);
        let valid: bool = app.db.with(|c| {
            c.query_row(
                "SELECT EXISTS(SELECT 1 FROM admin_sessions WHERE token_hash = ?1 AND expires > ?2)",
                params![th, now()],
                |r| r.get(0),
            )
        })?;
        if !valid {
            return Err(ApiError::unauthorized("Admin session expired; sign in again"));
        }
        Ok(AdminAuth { token_hash: th })
    }
}

// ---------- auth endpoints ----------

async fn health(State(app): State<Shared>) -> Json<Value> {
    Json(json!({
        "ok": true,
        "mode": app.brn.mode_str(),
        "must_set_password": !has_password(&app.db),
        "version": env!("CARGO_PKG_VERSION"),
    }))
}

#[derive(Deserialize)]
struct LoginReq {
    secret: String,
    #[serde(default)]
    label: String,
}

async fn login(State(app): State<Shared>, Json(r): Json<LoginReq>) -> ApiResult<Response> {
    if !app.limits.allow("admin-login", 15, Duration::from_secs(300)) {
        return Err(ApiError(StatusCode::TOO_MANY_REQUESTS, "Too many login attempts; wait a few minutes".into()));
    }
    let secret = r.secret.trim();
    if secret.is_empty() {
        return Err(ApiError::unauthorized("Credentials required"));
    }

    let must_set_password = if let Some(pw_hash) = app.db.get_setting("admin_password_hash")? {
        if !verify_password(secret, &pw_hash) {
            return Err(ApiError::unauthorized("Invalid admin password"));
        }
        false
    } else if let Some(boot_hash) = app.db.get_setting("admin_bootstrap_hash")? {
        if !constant_time_eq(hash(secret).as_bytes(), boot_hash.as_bytes()) {
            return Err(ApiError::unauthorized("Invalid initial admin token"));
        }
        true
    } else {
        return Err(ApiError::forbidden("Admin login is not configured on this server"));
    };

    let token = new_token();
    let ts = now();
    let expires = ts + SESSION_SECS;
    let label = r.label.trim().chars().take(64).collect::<String>();
    app.db.with(|c| {
        c.execute("DELETE FROM admin_sessions WHERE expires <= ?1", [ts])?;
        c.execute(
            "INSERT INTO admin_sessions (token_hash, created, expires, label) VALUES (?1, ?2, ?3, ?4)",
            params![hash(&token), ts, expires, label],
        )?;
        Ok(())
    })?;

    let mut headers = HeaderMap::new();
    let cookie = format!("{COOKIE_NAME}={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age={SESSION_SECS}");
    headers.insert(header::SET_COOKIE, HeaderValue::from_str(&cookie).unwrap());
    Ok((headers, Json(json!({ "ok": true, "must_set_password": must_set_password, "expires": expires }))).into_response())
}

async fn logout(State(app): State<Shared>, auth: AdminAuth) -> ApiResult<Response> {
    app.db.with(|c| c.execute("DELETE FROM admin_sessions WHERE token_hash = ?1", [&auth.token_hash]))?;
    let mut headers = HeaderMap::new();
    headers.insert(
        header::SET_COOKIE,
        HeaderValue::from_static("beacon_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0"),
    );
    Ok((headers, Json(json!({ "ok": true }))).into_response())
}

async fn me(State(app): State<Shared>, _auth: AdminAuth) -> Json<Value> {
    Json(json!({
        "authenticated": true,
        "must_set_password": !has_password(&app.db),
        "mode": app.brn.mode_str(),
        "node_id": app.brn.node_id(),
        "public_url": app.cfg.public_url,
    }))
}

#[derive(Deserialize)]
struct SetPasswordReq {
    #[serde(default)]
    current_password: Option<String>,
    new_password: String,
}

async fn set_password(State(app): State<Shared>, _auth: AdminAuth, Json(r): Json<SetPasswordReq>) -> ApiResult<Json<Value>> {
    let pw = r.new_password.as_str();
    if pw.chars().count() < 12 || pw.chars().count() > 128 {
        return Err(ApiError::bad("Password must be between 12 and 128 characters"));
    }
    if let Some(existing) = app.db.get_setting("admin_password_hash")? {
        let cur = r.current_password.as_deref().unwrap_or("");
        if !verify_password(cur, &existing) {
            return Err(ApiError::unauthorized("Current password is incorrect"));
        }
    }
    let hashed = hash_password(pw);
    app.db.with(|c| {
        c.execute(
            "INSERT INTO server_settings (k, v) VALUES ('admin_password_hash', ?1) ON CONFLICT(k) DO UPDATE SET v = excluded.v",
            [&hashed],
        )?;
        c.execute("DELETE FROM server_settings WHERE k = 'admin_bootstrap_hash'", [])?;
        Ok(())
    })?;
    Ok(Json(json!({ "ok": true, "must_set_password": false })))
}

async fn list_sessions(State(app): State<Shared>, auth: AdminAuth) -> ApiResult<Json<Value>> {
    let list: Vec<Value> = app.db.with(|c| {
        c.execute("DELETE FROM admin_sessions WHERE expires <= ?1", [now()])?;
        c.prepare("SELECT substr(token_hash, 1, 12), created, expires, label, token_hash = ?1 FROM admin_sessions ORDER BY created DESC")?
            .query_map([&auth.token_hash], |r| {
                Ok(json!({
                    "id": r.get::<_, String>(0)?,
                    "created": r.get::<_, i64>(1)?,
                    "expires": r.get::<_, i64>(2)?,
                    "label": r.get::<_, String>(3)?,
                    "current": r.get::<_, i64>(4)? == 1,
                }))
            })?
            .collect()
    })?;
    Ok(Json(json!({ "sessions": list })))
}

async fn revoke_session(State(app): State<Shared>, _auth: AdminAuth, Path(prefix): Path<String>) -> ApiResult<Json<Value>> {
    if prefix.len() != 12 || !prefix.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(ApiError::bad("Invalid session ID"));
    }
    let n = app.db.with(|c| c.execute("DELETE FROM admin_sessions WHERE substr(token_hash, 1, 12) = ?1", [&prefix]))?;
    if n == 0 {
        return Err(ApiError::not_found("No such session"));
    }
    Ok(Json(json!({ "ok": true })))
}

// ---------- overview & settings ----------

// ---------- Network debug recorder ----------

#[derive(Deserialize)]
struct NetDebugReq {
    on: bool,
}

async fn netdebug_status(State(app): State<Shared>, _auth: AdminAuth) -> Json<Value> {
    let mut v = app.voice.netdebug.status();
    v["voice_enabled"] = json!(app.voice.enabled());
    Json(v)
}

async fn netdebug_set(State(app): State<Shared>, _auth: AdminAuth, Json(r): Json<NetDebugReq>) -> Json<Value> {
    app.voice.netdebug.set(r.on);
    Json(app.voice.netdebug.status())
}

async fn netdebug_log(State(app): State<Shared>, _auth: AdminAuth) -> Response {
    let body = app.voice.netdebug.log_text();
    (
        [
            (header::CONTENT_TYPE, "text/plain; charset=utf-8"),
            (header::CONTENT_DISPOSITION, "attachment; filename=\"beacon-server-net.log\""),
        ],
        body,
    )
        .into_response()
}

async fn netdebug_clear(State(app): State<Shared>, _auth: AdminAuth) -> Json<Value> {
    app.voice.netdebug.clear();
    Json(app.voice.netdebug.status())
}

async fn overview(State(app): State<Shared>, _auth: AdminAuth) -> ApiResult<Json<Value>> {
    let ov = crate::stats::server_overview(&app)?;
    Ok(Json(serde_json::to_value(ov).unwrap()))
}

async fn get_settings(State(app): State<Shared>, _auth: AdminAuth) -> ApiResult<Json<Value>> {
    let giphy_configured = app.db.get_setting("giphy_key")?.is_some()
        || std::env::var("BEACON_GIPHY_KEY").ok().is_some_and(|k| !k.trim().is_empty());
    Ok(Json(json!({
        "settings": app.runtime.get(),
        "giphy_configured": giphy_configured,
        "ai": crate::ai::status_json(&app),
        "public_url": app.cfg.public_url,
        "media_addr": app.cfg.media_addr,
    })))
}

async fn patch_settings(State(app): State<Shared>, _auth: AdminAuth, Json(patch): Json<RuntimeSettingsPatch>) -> ApiResult<Json<Value>> {
    let updated = app.runtime.patch(&app.db, patch)?;
    if app.brn.mode() == BrnMode::Og {
        let _ = app.brn.reconcile_deputy(&app);
        app.brn.replicate_state(&app, "admin:settings");
    }
    Ok(Json(json!({ "ok": true, "settings": updated })))
}

#[derive(Deserialize)]
struct GiphyReq {
    key: String,
}

async fn set_giphy_key(State(app): State<Shared>, _auth: AdminAuth, Json(r): Json<GiphyReq>) -> ApiResult<Json<Value>> {
    let key = r.key.trim();
    if key.len() > 200 || key.chars().any(char::is_control) {
        return Err(ApiError::bad("Invalid GIPHY API key"));
    }
    if key.is_empty() {
        app.db.delete_setting("giphy_key")?;
    } else {
        app.db.set_setting("giphy_key", key)?;
    }
    app.giphy_cache.lock().unwrap().clear();
    if app.brn.mode() == BrnMode::Og {
        app.brn.replicate_state(&app, "admin:giphy");
    }
    Ok(Json(json!({ "ok": true, "configured": !key.is_empty() })))
}

async fn set_ai_settings(State(app): State<Shared>, _auth: AdminAuth, Json(r): Json<crate::ai::UpdateAiReq>) -> ApiResult<Json<Value>> {
    Ok(Json(crate::ai::apply_update(&app, r)?))
}

async fn list_ai_models(State(app): State<Shared>, _auth: AdminAuth) -> ApiResult<Json<Value>> {
    Ok(Json(crate::ai::fetch_models(&app, "admin").await?))
}

async fn test_ai_prompt(State(app): State<Shared>, _auth: AdminAuth, Json(r): Json<crate::ai::TestAiReq>) -> ApiResult<Json<Value>> {
    Ok(Json(crate::ai::run_test_prompt(&app, r.model.as_deref(), "admin").await?))
}

// ---------- bot builder ----------

async fn list_bot_characters(_auth: AdminAuth) -> Json<Value> {
    Json(crate::bots::characters_json())
}

async fn get_bot_portrait(_auth: AdminAuth, Path(character): Path<String>) -> ApiResult<Response> {
    let preset = crate::bots::find_character(&character).ok_or_else(|| ApiError::not_found("No such character"))?;
    let mut h = HeaderMap::new();
    h.insert(header::CONTENT_TYPE, HeaderValue::from_static("image/png"));
    Ok((h, preset.portrait.to_vec()).into_response())
}

async fn list_bots(State(app): State<Shared>, _auth: AdminAuth) -> ApiResult<Json<Value>> {
    Ok(Json(crate::bots::list_bots(&app)?))
}

async fn create_bot(State(app): State<Shared>, _auth: AdminAuth, Json(r): Json<crate::bots::CreateBotReq>) -> ApiResult<Json<Value>> {
    Ok(Json(crate::bots::create_bot(&app, r)?))
}

async fn update_bot(State(app): State<Shared>, _auth: AdminAuth, Path(id): Path<String>, Json(r): Json<crate::bots::UpdateBotReq>) -> ApiResult<Json<Value>> {
    Ok(Json(crate::bots::update_bot(&app, &id, r)?))
}

async fn delete_bot(State(app): State<Shared>, _auth: AdminAuth, Path(id): Path<String>) -> ApiResult<Json<Value>> {
    Ok(Json(crate::bots::delete_bot(&app, &id)?))
}

async fn test_bot(State(app): State<Shared>, _auth: AdminAuth, Path(id): Path<String>, Json(r): Json<crate::bots::TestBotReq>) -> ApiResult<Json<Value>> {
    Ok(Json(crate::bots::test_bot_persona(&app, &id, r.message.as_deref()).await?))
}

async fn attach_bot_community(
    State(app): State<Shared>,
    _auth: AdminAuth,
    Path((id, cid)): Path<(String, String)>,
    Json(r): Json<crate::bots::BotChannelsReq>,
) -> ApiResult<Json<Value>> {
    Ok(Json(crate::bots::attach_community(&app, &id, &cid, r)?))
}

async fn set_bot_channels(
    State(app): State<Shared>,
    _auth: AdminAuth,
    Path((id, cid)): Path<(String, String)>,
    Json(r): Json<crate::bots::BotChannelsReq>,
) -> ApiResult<Json<Value>> {
    Ok(Json(crate::bots::set_community_channels(&app, &id, &cid, r)?))
}

async fn detach_bot_community(State(app): State<Shared>, _auth: AdminAuth, Path((id, cid)): Path<(String, String)>) -> ApiResult<Json<Value>> {
    Ok(Json(crate::bots::detach_community(&app, &id, &cid)?))
}

// ---------- users & stats ----------

async fn list_users(State(app): State<Shared>, _auth: AdminAuth) -> ApiResult<Json<Value>> {
    let users = crate::stats::user_stats_list(&app)?;
    Ok(Json(json!({ "users": users })))
}

async fn get_user(State(app): State<Shared>, _auth: AdminAuth, Path(id): Path<i64>) -> ApiResult<Json<Value>> {
    let u = crate::stats::user_stats_one(&app, id)?.ok_or_else(|| ApiError::not_found("No such user"))?;
    Ok(Json(serde_json::to_value(u).unwrap()))
}

#[derive(Deserialize)]
struct UserPatch {
    server_admin: Option<bool>,
}

async fn patch_user(State(app): State<Shared>, _auth: AdminAuth, Path(id): Path<i64>, Json(r): Json<UserPatch>) -> ApiResult<Json<Value>> {
    if let Some(is_admin) = r.server_admin {
        let n = app.db.with(|c| c.execute("UPDATE accounts SET server_admin = ?2 WHERE id = ?1", params![id, is_admin as i64]))?;
        if n == 0 {
            return Err(ApiError::not_found("No such user"));
        }
        app.brn.replicate_state(&app, "admin:user_patch");
    }
    Ok(Json(json!({ "ok": true })))
}

async fn revoke_user_sessions(State(app): State<Shared>, _auth: AdminAuth, Path(id): Path<i64>) -> ApiResult<Json<Value>> {
    let n = app.db.with(|c| {
        c.execute("DELETE FROM sessions WHERE device_key IN (SELECT key FROM devices WHERE account = ?1)", [id])
    })?;
    app.brn.replicate_state(&app, "admin:revoke_sessions");
    Ok(Json(json!({ "ok": true, "revoked": n })))
}

async fn delete_user(State(app): State<Shared>, _auth: AdminAuth, Path(id): Path<i64>) -> ApiResult<Json<Value>> {
    let owns: i64 = app.db.with(|c| c.query_row("SELECT COUNT(*) FROM communities WHERE owner = ?1", [id], |r| r.get(0)))?;
    if owns > 0 {
        return Err(ApiError::bad("Transfer or delete communities owned by this user before deleting their account"));
    }
    let n = app.db.with(|c| {
        crate::db::release_account_refs(c, id)?;
        c.execute("DELETE FROM accounts WHERE id = ?1", [id])
    })?;
    if n == 0 {
        return Err(ApiError::not_found("No such user"));
    }
    app.brn.replicate_state(&app, "admin:delete_user");
    Ok(Json(json!({ "ok": true })))
}

// ---------- communities (full server-admin management) ----------

async fn list_communities(State(app): State<Shared>, _auth: AdminAuth) -> ApiResult<Json<Value>> {
    let list: Vec<Value> = app.db.with(|c| {
        c.prepare(
            "SELECT c.id, c.name, c.description, a.username, c.created, c.quota_mb, c.max_file_mb,
                    (SELECT COUNT(*) FROM members m WHERE m.community = c.id),
                    (SELECT COUNT(*) FROM channels ch WHERE ch.community = c.id),
                    (SELECT COUNT(*) FROM messages msg JOIN channels ch ON ch.id = msg.channel WHERE ch.community = c.id AND msg.kind = 'application'),
                    (SELECT COALESCE(SUM(b.size), 0) FROM blobs b WHERE b.community = c.id)
             FROM communities c
             JOIN accounts a ON a.id = c.owner
             ORDER BY c.name",
        )?
        .query_map([], |r| {
            Ok(json!({
                "id": r.get::<_, String>(0)?,
                "name": r.get::<_, String>(1)?,
                "description": r.get::<_, String>(2)?,
                "owner": r.get::<_, String>(3)?,
                "created": r.get::<_, i64>(4)?,
                "quota_mb": r.get::<_, Option<i64>>(5)?,
                "max_file_mb": r.get::<_, Option<i64>>(6)?,
                "member_count": r.get::<_, i64>(7)?,
                "channel_count": r.get::<_, i64>(8)?,
                "posts_count": r.get::<_, i64>(9)?,
                "blobs_bytes": r.get::<_, i64>(10)?,
            }))
        })?
        .collect()
    })?;
    Ok(Json(json!({ "communities": list })))
}

async fn get_community(State(app): State<Shared>, _auth: AdminAuth, Path(id): Path<String>) -> ApiResult<Json<Value>> {
    let out = app.db.with(|c| {
        let row: Option<(String, String, String, i64, bool, bool, Option<i64>, Option<i64>)> = c
            .query_row(
                "SELECT c.name, c.description, a.username, c.created, c.icon IS NOT NULL, c.banner IS NOT NULL, c.quota_mb, c.max_file_mb
                 FROM communities c JOIN accounts a ON a.id = c.owner WHERE c.id = ?1",
                [&id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?)),
            )
            .optional()?;
        let Some((name, description, owner, created, has_icon, has_banner, quota_mb, max_file_mb)) = row else {
            return Ok(None);
        };
        let roles = crate::settings::list_community_roles(c, &id)?;
        let categories: Vec<Value> = c
            .prepare("SELECT id, name, position FROM categories WHERE community = ?1 ORDER BY position, created")?
            .query_map([&id], |r| Ok(json!({ "id": r.get::<_, String>(0)?, "name": r.get::<_, String>(1)?, "position": r.get::<_, i64>(2)? })))?
            .collect::<Result<_, _>>()?;
        let channels: Vec<Value> = c
            .prepare("SELECT id, name, topic, kind, category, parent, post_rule, private, share_history, position, epoch FROM channels WHERE community = ?1 ORDER BY position, created")?
            .query_map([&id], |r| {
                let ch_id: String = r.get(0)?;
                Ok(json!({
                    "id": ch_id,
                    "name": r.get::<_, String>(1)?,
                    "topic": r.get::<_, String>(2)?,
                    "kind": r.get::<_, String>(3)?,
                    "category": r.get::<_, Option<String>>(4)?,
                    "parent": r.get::<_, Option<String>>(5)?,
                    "post_rule": r.get::<_, String>(6)?,
                    "private": r.get::<_, i64>(7)? == 1,
                    "share_history": r.get::<_, i64>(8)? == 1,
                    "position": r.get::<_, i64>(9)?,
                    "epoch": r.get::<_, i64>(10)?,
                }))
            })?
            .collect::<Result<_, _>>()?;
        let members: Vec<Value> = c
            .prepare("SELECT a.id, a.username, m.role, m.joined FROM members m JOIN accounts a ON a.id = m.account WHERE m.community = ?1 ORDER BY a.username")?
            .query_map([&id], |r| Ok(json!({ "id": r.get::<_, i64>(0)?, "username": r.get::<_, String>(1)?, "role": r.get::<_, String>(2)?, "joined": r.get::<_, i64>(3)? })))?
            .collect::<Result<_, _>>()?;
        let bans: Vec<String> = c
            .prepare("SELECT a.username FROM bans b JOIN accounts a ON a.id = b.account WHERE b.community = ?1 ORDER BY a.username")?
            .query_map([&id], |r| r.get(0))?
            .collect::<Result<_, _>>()?;
        let invites: Vec<Value> = c
            .prepare("SELECT substr(i.code_hash, 1, 12), a.username, i.uses, i.max_uses, i.expires FROM invites i JOIN accounts a ON a.id = i.created_by WHERE i.community = ?1 AND i.expires > ?2 AND i.uses < i.max_uses ORDER BY i.expires")?
            .query_map(params![id, now()], |r| Ok(json!({ "id": r.get::<_, String>(0)?, "created_by": r.get::<_, String>(1)?, "uses": r.get::<_, i64>(2)?, "max_uses": r.get::<_, i64>(3)?, "expires": r.get::<_, i64>(4)? })))?
            .collect::<Result<_, _>>()?;
        Ok(Some(json!({
            "id": id,
            "name": name,
            "description": description,
            "owner": owner,
            "created": created,
            "has_icon": has_icon,
            "has_banner": has_banner,
            "quota_mb": quota_mb,
            "max_file_mb": max_file_mb,
            "roles": roles,
            "categories": categories,
            "channels": channels,
            "members": members,
            "bans": bans,
            "invites": invites,
        })))
    })?;
    out.map(Json).ok_or_else(|| ApiError::not_found("No such community"))
}

#[derive(Deserialize)]
struct AdminCommunityPatch {
    name: Option<String>,
    description: Option<String>,
    #[serde(default)]
    clear_icon: bool,
    #[serde(default)]
    clear_banner: bool,
    /// `Some(Some(mb))` sets an override; `Some(None)` resets to server default.
    #[serde(default)]
    quota_mb: Option<Option<i64>>,
    #[serde(default)]
    max_file_mb: Option<Option<i64>>,
}

async fn patch_community(State(app): State<Shared>, _auth: AdminAuth, Path(id): Path<String>, Json(r): Json<AdminCommunityPatch>) -> ApiResult<Json<Value>> {
    let name = r.name.as_deref().map(clean_name).transpose()?;
    if let Some(Some(q)) = r.quota_mb {
        if !(10..=1_048_576).contains(&q) {
            return Err(ApiError::bad("quota_mb must be between 10 and 1048576"));
        }
    }
    if let Some(Some(f)) = r.max_file_mb {
        if !(1..=500).contains(&f) {
            return Err(ApiError::bad("max_file_mb must be between 1 and 500"));
        }
    }
    let exists: bool = app.db.with(|c| c.query_row("SELECT EXISTS(SELECT 1 FROM communities WHERE id = ?1)", [&id], |r| r.get(0)))?;
    if !exists {
        return Err(ApiError::not_found("No such community"));
    }
    app.db.with(|c| {
        if let Some(n) = &name {
            c.execute("UPDATE communities SET name = ?2 WHERE id = ?1", params![id, n])?;
        }
        if let Some(d) = &r.description {
            let trimmed = d.trim();
            if trimmed.chars().count() > 500 {
                return Ok(Err(ApiError::bad("Description can be at most 500 characters")));
            }
            c.execute("UPDATE communities SET description = ?2 WHERE id = ?1", params![id, trimmed])?;
        }
        if r.clear_icon {
            c.execute("UPDATE communities SET icon = NULL, icon_type = NULL WHERE id = ?1", [&id])?;
        }
        if r.clear_banner {
            c.execute("UPDATE communities SET banner = NULL, banner_type = NULL WHERE id = ?1", [&id])?;
        }
        if let Some(q) = r.quota_mb {
            c.execute("UPDATE communities SET quota_mb = ?2 WHERE id = ?1", params![id, q])?;
        }
        if let Some(f) = r.max_file_mb {
            c.execute("UPDATE communities SET max_file_mb = ?2 WHERE id = ?1", params![id, f])?;
        }
        Ok(Ok(()))
    })??;
    app.live.to_community(&app, &id, json!({ "type": "community_updated", "community": id }));
    app.brn.replicate_state(&app, "admin:patch_community");
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct TransferReq {
    username: String,
}

async fn transfer_community(State(app): State<Shared>, _auth: AdminAuth, Path(id): Path<String>, Json(r): Json<TransferReq>) -> ApiResult<Json<Value>> {
    let target: Option<i64> = app.db.with(|c| {
        c.query_row(
            "SELECT a.id FROM accounts a JOIN members m ON m.account = a.id WHERE m.community = ?1 AND a.username = ?2",
            params![id, r.username.trim().to_ascii_lowercase()],
            |r| r.get(0),
        )
        .optional()
    })?;
    let target = target.ok_or_else(|| ApiError::not_found("No such member in this community"))?;
    app.db.with(|c| {
        let tx = c.transaction()?;
        tx.execute("UPDATE members SET role = 'admin' WHERE community = ?1 AND role = 'owner'", [&id])?;
        tx.execute("UPDATE members SET role = 'owner' WHERE community = ?1 AND account = ?2", params![id, target])?;
        tx.execute("UPDATE communities SET owner = ?2 WHERE id = ?1", params![id, target])?;
        tx.commit()
    })?;
    app.live.to_community(&app, &id, json!({ "type": "community_updated", "community": id }));
    app.brn.replicate_state(&app, "admin:transfer_community");
    Ok(Json(json!({ "ok": true })))
}

async fn delete_community(State(app): State<Shared>, _auth: AdminAuth, Path(id): Path<String>) -> ApiResult<Json<Value>> {
    app.live.to_community(&app, &id, json!({ "type": "community_deleted", "community": id }));
    let n = app.db.with(|c| c.execute("DELETE FROM communities WHERE id = ?1", [&id]))?;
    if n == 0 {
        return Err(ApiError::not_found("No such community"));
    }
    crate::blobs::sweep(&app);
    app.brn.replicate_state(&app, "admin:delete_community");
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct AdminChannelCreate {
    name: String,
    #[serde(default)]
    kind: Option<String>,
    #[serde(default)]
    topic: Option<String>,
    #[serde(default)]
    post_rule: Option<String>,
    #[serde(default)]
    share_history: bool,
}

async fn create_channel(State(app): State<Shared>, _auth: AdminAuth, Path(community): Path<String>, Json(r): Json<AdminChannelCreate>) -> ApiResult<Json<Value>> {
    let name = clean_name(&r.name)?;
    let kind = r.kind.unwrap_or_else(|| "text".into());
    if !["text", "voice", "rehearsal", "forum", "announcement", "media"].contains(&kind.as_str()) {
        return Err(ApiError::bad("Invalid channel kind"));
    }
    let post_rule = r.post_rule.unwrap_or_else(|| if kind == "announcement" { "admins".into() } else { "everyone".into() });
    if post_rule != "everyone" && post_rule != "admins" {
        return Err(ApiError::bad("post_rule must be everyone or admins"));
    }
    let topic = r.topic.unwrap_or_default().trim().to_string();
    let id = new_id();
    app.db.with(|c| {
        c.execute(
            "INSERT INTO channels (id, community, name, topic, created, position, kind, post_rule, private, share_history)
             VALUES (?1, ?2, ?3, ?4, ?5, (SELECT COALESCE(MAX(position), -1) + 1 FROM channels WHERE community = ?2), ?6, ?7, 0, ?8)",
            params![id, community, name, topic, now(), kind, post_rule, r.share_history as i64],
        )
    })?;
    app.live.to_community(&app, &community, json!({ "type": "channel_created", "community": community, "channel": id, "name": name, "kind": kind }));
    app.brn.replicate_state(&app, "admin:create_channel");
    Ok(Json(json!({ "id": id, "name": name, "kind": kind })))
}

#[derive(Deserialize)]
struct AdminChannelPatch {
    name: Option<String>,
    topic: Option<String>,
    post_rule: Option<String>,
    share_history: Option<bool>,
}

async fn update_channel(State(app): State<Shared>, _auth: AdminAuth, Path((community, ch)): Path<(String, String)>, Json(r): Json<AdminChannelPatch>) -> ApiResult<Json<Value>> {
    let name = r.name.as_deref().map(clean_name).transpose()?;
    if let Some(ref pr) = r.post_rule {
        if pr != "everyone" && pr != "admins" {
            return Err(ApiError::bad("post_rule must be everyone or admins"));
        }
    }
    app.db.with(|c| {
        if let Some(n) = &name {
            c.execute("UPDATE channels SET name = ?2 WHERE id = ?1 AND community = ?3", params![ch, n, community])?;
        }
        if let Some(t) = &r.topic {
            c.execute("UPDATE channels SET topic = ?2 WHERE id = ?1 AND community = ?3", params![ch, t.trim(), community])?;
        }
        if let Some(pr) = &r.post_rule {
            c.execute("UPDATE channels SET post_rule = ?2 WHERE id = ?1 AND community = ?3", params![ch, pr, community])?;
        }
        if let Some(sh) = r.share_history {
            c.execute("UPDATE channels SET share_history = ?2 WHERE id = ?1 AND community = ?3", params![ch, sh as i64, community])?;
        }
        Ok(())
    })?;
    app.live.to_community(&app, &community, json!({ "type": "community_updated", "community": community }));
    app.brn.replicate_state(&app, "admin:update_channel");
    Ok(Json(json!({ "ok": true })))
}

async fn delete_channel(State(app): State<Shared>, _auth: AdminAuth, Path((community, ch)): Path<(String, String)>) -> ApiResult<Json<Value>> {
    let count: i64 = app.db.with(|c| c.query_row("SELECT COUNT(*) FROM channels WHERE community = ?1", [&community], |r| r.get(0)))?;
    if count <= 1 {
        return Err(ApiError::bad("A community needs at least one channel"));
    }
    let n = app.db.with(|c| {
        c.execute("UPDATE channels SET parent = NULL WHERE parent = ?1", [&ch])?;
        c.execute("DELETE FROM channel_access WHERE channel = ?1", [&ch])?;
        c.execute("DELETE FROM channels WHERE id = ?1 AND community = ?2", params![ch, community])
    })?;
    if n == 0 {
        return Err(ApiError::not_found("No such channel"));
    }
    crate::blobs::sweep(&app);
    app.live.to_community(&app, &community, json!({ "type": "channel_deleted", "community": community, "channel": ch }));
    app.brn.replicate_state(&app, "admin:delete_channel");
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct NameOnly {
    name: String,
}

async fn create_category(State(app): State<Shared>, _auth: AdminAuth, Path(community): Path<String>, Json(r): Json<NameOnly>) -> ApiResult<Json<Value>> {
    let name = clean_name(&r.name)?;
    let id = new_id();
    app.db.with(|c| {
        c.execute(
            "INSERT INTO categories (id, community, name, position, created) VALUES (?1, ?2, ?3, (SELECT COALESCE(MAX(position), -1) + 1 FROM categories WHERE community = ?2), ?4)",
            params![id, community, name, now()],
        )
    })?;
    app.live.to_community(&app, &community, json!({ "type": "community_updated", "community": community }));
    app.brn.replicate_state(&app, "admin:create_category");
    Ok(Json(json!({ "id": id, "name": name })))
}

async fn rename_category(State(app): State<Shared>, _auth: AdminAuth, Path((community, cat)): Path<(String, String)>, Json(r): Json<NameOnly>) -> ApiResult<Json<Value>> {
    let name = clean_name(&r.name)?;
    app.db.with(|c| c.execute("UPDATE categories SET name = ?2 WHERE id = ?1 AND community = ?3", params![cat, name, community]))?;
    app.live.to_community(&app, &community, json!({ "type": "community_updated", "community": community }));
    app.brn.replicate_state(&app, "admin:rename_category");
    Ok(Json(json!({ "ok": true })))
}

async fn delete_category(State(app): State<Shared>, _auth: AdminAuth, Path((community, cat)): Path<(String, String)>) -> ApiResult<Json<Value>> {
    app.db.with(|c| {
        c.execute("UPDATE channels SET category = NULL WHERE category = ?1", [&cat])?;
        c.execute("DELETE FROM categories WHERE id = ?1 AND community = ?2", params![cat, community])
    })?;
    app.live.to_community(&app, &community, json!({ "type": "community_updated", "community": community }));
    app.brn.replicate_state(&app, "admin:delete_category");
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct AdminRoleReq {
    name: Option<String>,
    #[serde(default)]
    color: String,
    #[serde(default)]
    permissions: RolePerms,
}

async fn create_role(State(app): State<Shared>, _auth: AdminAuth, Path(community): Path<String>, Json(r): Json<AdminRoleReq>) -> ApiResult<Json<Value>> {
    let name = r.name.unwrap_or_default().trim().to_ascii_lowercase();
    if name.is_empty() || name.len() > 32 || matches!(name.as_str(), "owner" | "admin" | "member") {
        return Err(ApiError::bad("Invalid or reserved role name"));
    }
    app.db.with(|c| {
        c.execute(
            "INSERT INTO roles (community, name, color, position, permissions) VALUES (?1, ?2, ?3, 50, ?4)",
            params![community, name, r.color.trim(), serde_json::to_string(&r.permissions).unwrap_or_default()],
        )
    })?;
    app.live.to_community(&app, &community, json!({ "type": "community_updated", "community": community }));
    app.brn.replicate_state(&app, "admin:create_role");
    Ok(Json(json!({ "ok": true, "name": name })))
}

async fn update_role(State(app): State<Shared>, _auth: AdminAuth, Path((community, role_name)): Path<(String, String)>, Json(r): Json<AdminRoleReq>) -> ApiResult<Json<Value>> {
    let target = role_name.trim().to_ascii_lowercase();
    if target == "owner" {
        return Err(ApiError::bad("The owner role cannot be edited"));
    }
    app.db.with(|c| {
        c.execute(
            "INSERT INTO roles (community, name, color, position, permissions) VALUES (?1, ?2, ?3, 50, ?4)
             ON CONFLICT(community, name) DO UPDATE SET color = excluded.color, permissions = excluded.permissions",
            params![community, target, r.color.trim(), serde_json::to_string(&r.permissions).unwrap_or_default()],
        )
    })?;
    app.live.to_community(&app, &community, json!({ "type": "community_updated", "community": community }));
    app.brn.replicate_state(&app, "admin:update_role");
    Ok(Json(json!({ "ok": true })))
}

async fn delete_role(State(app): State<Shared>, _auth: AdminAuth, Path((community, role_name)): Path<(String, String)>) -> ApiResult<Json<Value>> {
    let target = role_name.trim().to_ascii_lowercase();
    if matches!(target.as_str(), "owner" | "admin" | "member") {
        return Err(ApiError::bad("Built-in roles cannot be deleted"));
    }
    app.db.with(|c| {
        let tx = c.transaction()?;
        tx.execute("DELETE FROM roles WHERE community = ?1 AND name = ?2", params![community, target])?;
        tx.execute("UPDATE members SET role = 'member' WHERE community = ?1 AND role = ?2", params![community, target])?;
        tx.commit()
    })?;
    app.live.to_community(&app, &community, json!({ "type": "community_updated", "community": community }));
    app.brn.replicate_state(&app, "admin:delete_role");
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct RoleSetReq {
    role: String,
}

async fn set_member_role(State(app): State<Shared>, _auth: AdminAuth, Path((community, username)): Path<(String, String)>, Json(r): Json<RoleSetReq>) -> ApiResult<Json<Value>> {
    let wanted = r.role.trim().to_ascii_lowercase();
    if wanted == "owner" {
        return Err(ApiError::bad("Use transfer to change community ownership"));
    }
    let account: Option<i64> = app.db.with(|c| {
        c.query_row("SELECT id FROM accounts WHERE username = ?1", [username.to_ascii_lowercase()], |r| r.get(0)).optional()
    })?;
    let account = account.ok_or_else(|| ApiError::not_found("No such user"))?;
    app.db.with(|c| c.execute("UPDATE members SET role = ?3 WHERE community = ?1 AND account = ?2 AND role != 'owner'", params![community, account, wanted]))?;
    app.live.to_community(&app, &community, json!({ "type": "community_updated", "community": community }));
    app.brn.replicate_state(&app, "admin:set_member_role");
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct BanQuery {
    #[serde(default)]
    ban: bool,
}

async fn remove_member(State(app): State<Shared>, _auth: AdminAuth, Path((community, username)): Path<(String, String)>, Query(q): Query<BanQuery>) -> ApiResult<Json<Value>> {
    let uname = username.to_ascii_lowercase();
    let row: Option<(i64, String)> = app.db.with(|c| {
        c.query_row(
            "SELECT a.id, m.role FROM accounts a JOIN members m ON m.account = a.id WHERE m.community = ?1 AND a.username = ?2",
            params![community, uname],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
    })?;
    let (account, role) = row.ok_or_else(|| ApiError::not_found("No such member"))?;
    if role == "owner" {
        return Err(ApiError::bad("Transfer community ownership before removing the owner"));
    }
    app.db.with(|c| {
        c.execute("DELETE FROM channel_access WHERE account = ?2 AND channel IN (SELECT id FROM channels WHERE community = ?1)", params![community, account])?;
        c.execute("DELETE FROM members WHERE community = ?1 AND account = ?2", params![community, account])?;
        if q.ban {
            c.execute("INSERT OR IGNORE INTO bans (community, account) VALUES (?1, ?2)", params![community, account])?;
        }
        Ok(())
    })?;
    let chs = crate::voice::community_channels(&app, &community);
    app.voice.remove_account(account, &chs);
    crate::stats::record_account_call_leave(&app.db, account, &chs, now());
    app.live.to_community(&app, &community, json!({ "type": "member_left", "community": community, "username": uname }));
    app.brn.replicate_state(&app, "admin:remove_member");
    Ok(Json(json!({ "ok": true })))
}

async fn unban_member(State(app): State<Shared>, _auth: AdminAuth, Path((community, username)): Path<(String, String)>) -> ApiResult<Json<Value>> {
    let n = app.db.with(|c| {
        c.execute("DELETE FROM bans WHERE community = ?1 AND account = (SELECT id FROM accounts WHERE username = ?2)", params![community, username.to_ascii_lowercase()])
    })?;
    if n == 0 {
        return Err(ApiError::not_found("That user is not banned"));
    }
    app.brn.replicate_state(&app, "admin:unban");
    Ok(Json(json!({ "ok": true })))
}

async fn revoke_invite(State(app): State<Shared>, _auth: AdminAuth, Path((community, short_id)): Path<(String, String)>) -> ApiResult<Json<Value>> {
    if short_id.len() != 12 || !short_id.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(ApiError::bad("Invalid invite ID"));
    }
    let n = app.db.with(|c| c.execute("DELETE FROM invites WHERE community = ?1 AND substr(code_hash, 1, 12) = ?2", params![community, short_id]))?;
    if n == 0 {
        return Err(ApiError::not_found("No such invite"));
    }
    app.brn.replicate_state(&app, "admin:revoke_invite");
    Ok(Json(json!({ "ok": true })))
}

// ---------- Beacon Relay Network (BRN) admin endpoints ----------

async fn get_brn(State(app): State<Shared>, _auth: AdminAuth) -> ApiResult<Json<Value>> {
    let nodes = app.brn.list_nodes(&app.db)?;
    let commands: Vec<Value> = app.db.with(|c| {
        c.prepare("SELECT id, target_node, command, issued_by, issued_at, status, acked_at FROM brn_commands ORDER BY issued_at DESC LIMIT 30")?
            .query_map([], |r| {
                Ok(json!({
                    "id": r.get::<_, String>(0)?,
                    "target_node": r.get::<_, String>(1)?,
                    "command": r.get::<_, String>(2)?,
                    "issued_by": r.get::<_, String>(3)?,
                    "issued_at": r.get::<_, i64>(4)?,
                    "status": r.get::<_, String>(5)?,
                    "acked_at": r.get::<_, Option<i64>>(6)?,
                }))
            })?
            .collect()
    })?;
    Ok(Json(json!({
        "mode": app.brn.mode_str(),
        "node_id": app.brn.node_id(),
        "public_key": app.brn.public_key(),
        "acting_orchestrator": app.brn.acting_orchestrator(),
        "deputy_mode": app.runtime.get().brn_deputy_mode,
        "relays": app.brn.healthy_relay_urls(&app.db, &app.cfg.public_url),
        "nodes": nodes,
        "commands": commands,
    })))
}

async fn brn_promote_og(State(app): State<Shared>, _auth: AdminAuth) -> ApiResult<Json<Value>> {
    if app.brn.mode() == BrnMode::Node {
        return Err(ApiError::conflict("This server is already a claimed BRN Node"));
    }
    app.brn.promote_to_og(&app.db, &app.cfg.public_url)?;
    Ok(Json(json!({ "ok": true, "mode": app.brn.mode_str() })))
}

#[derive(Deserialize)]
struct BrnClaimReq {
    url: String,
    claim_code: String,
}

async fn brn_claim(State(app): State<Shared>, _auth: AdminAuth, Json(r): Json<BrnClaimReq>) -> ApiResult<Json<Value>> {
    let node = app.brn.claim_node(&app, &r.url, &r.claim_code).await?;
    Ok(Json(json!({ "ok": true, "node": node })))
}

async fn brn_remove_node(State(app): State<Shared>, _auth: AdminAuth, Path(node_id): Path<String>) -> ApiResult<Json<Value>> {
    if node_id == app.brn.node_id() {
        return Err(ApiError::bad("Cannot remove the OG orchestrator itself"));
    }
    let n = app.db.with(|c| c.execute("DELETE FROM brn_nodes WHERE node_id = ?1", [&node_id]))?;
    if n == 0 {
        return Err(ApiError::not_found("No such BRN node"));
    }
    let _ = app.brn.reconcile_deputy(&app);
    app.brn.broadcast_topology(&app).await;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct DeputyReq {
    deputy: String,
}

async fn brn_set_deputy(State(app): State<Shared>, _auth: AdminAuth, Json(r): Json<DeputyReq>) -> ApiResult<Json<Value>> {
    let mut patch = RuntimeSettingsPatch::default();
    patch.brn_deputy_mode = Some(r.deputy.trim().to_string());
    app.runtime.patch(&app.db, patch)?;
    let chosen = app.brn.reconcile_deputy(&app)?;
    app.brn.broadcast_topology(&app).await;
    Ok(Json(json!({ "ok": true, "deputy": chosen })))
}

#[derive(Deserialize)]
struct BrnCmdReq {
    target: String,
    command: String,
    #[serde(default)]
    payload: Value,
}

async fn brn_command(State(app): State<Shared>, _auth: AdminAuth, Json(r): Json<BrnCmdReq>) -> ApiResult<Json<Value>> {
    let res = app.brn.issue_command(&app, &r.target, &r.command, r.payload).await?;
    Ok(Json(res))
}

// ---------- PBKDF2-HMAC-SHA256 password hashing (zero extra dependencies) ----------

fn hmac_sha256(key: &[u8], data: &[u8]) -> [u8; 32] {
    let mut k_block = [0u8; 64];
    if key.len() > 64 {
        let hashed = Sha256::digest(key);
        k_block[..32].copy_from_slice(&hashed);
    } else {
        k_block[..key.len()].copy_from_slice(key);
    }
    let mut i_pad = [0x36u8; 64];
    let mut o_pad = [0x5cu8; 64];
    for i in 0..64 {
        i_pad[i] ^= k_block[i];
        o_pad[i] ^= k_block[i];
    }
    let mut inner = Sha256::new();
    inner.update(i_pad);
    inner.update(data);
    let inner_hash = inner.finalize();

    let mut outer = Sha256::new();
    outer.update(o_pad);
    outer.update(inner_hash);
    outer.finalize().into()
}

fn pbkdf2_sha256(password: &[u8], salt: &[u8], iterations: u32) -> [u8; 32] {
    let mut block1 = Vec::with_capacity(salt.len() + 4);
    block1.extend_from_slice(salt);
    block1.extend_from_slice(&1u32.to_be_bytes());
    let mut u = hmac_sha256(password, &block1);
    let mut out = u;
    for _ in 1..iterations {
        u = hmac_sha256(password, &u);
        for i in 0..32 {
            out[i] ^= u[i];
        }
    }
    out
}

pub fn hash_password(password: &str) -> String {
    let salt = random_bytes::<16>();
    let dk = pbkdf2_sha256(password.as_bytes(), &salt, PBKDF2_ITERS);
    format!("pbkdf2_sha256${PBKDF2_ITERS}${}${}", b64(&salt), b64(&dk))
}

pub fn verify_password(password: &str, stored: &str) -> bool {
    let parts: Vec<&str> = stored.split('$').collect();
    if parts.len() != 4 || parts[0] != "pbkdf2_sha256" {
        return false;
    }
    let Ok(iters) = parts[1].parse::<u32>() else { return false };
    let Some(salt) = b64_decode(parts[2]) else { return false };
    let Some(expected) = b64_decode(parts[3]) else { return false };
    let actual = pbkdf2_sha256(password.as_bytes(), &salt, iters);
    constant_time_eq(&actual, &expected)
}

// ---- Beacon Games progress: view and edit a player's beacons and unlocks, undo, and the earning limits ----

fn username_of(app: &Shared, id: i64) -> ApiResult<String> {
    app.db
        .with(|c| c.query_row("SELECT username FROM accounts WHERE id = ?1", [id], |r| r.get::<_, String>(0)).optional())?
        .ok_or_else(|| ApiError::not_found("No such user"))
}

async fn games_get(State(app): State<Shared>, _auth: AdminAuth, Path(id): Path<i64>) -> ApiResult<Json<Value>> {
    let user = username_of(&app, id)?;
    let mut v = crate::gamesave::view(&app, &user)?;
    v["username"] = json!(user);
    Ok(Json(v))
}

async fn games_edit(State(app): State<Shared>, _auth: AdminAuth, Path(id): Path<i64>, Json(r): Json<crate::gamesave::AdminEdit>) -> ApiResult<Json<Value>> {
    let user = username_of(&app, id)?;
    // Actor 0 = the admin page (it has no player account).
    Ok(Json(crate::gamesave::apply_edit(&app, 0, &user, r)?))
}

#[derive(Deserialize)]
struct GamesUndo {
    log_id: i64,
}

async fn games_undo(State(app): State<Shared>, _auth: AdminAuth, Path(id): Path<i64>, Json(r): Json<GamesUndo>) -> ApiResult<Json<Value>> {
    let user = username_of(&app, id)?;
    crate::gamesave::apply_undo(&app, 0, &user, r.log_id)?;
    Ok(Json(json!({ "ok": true })))
}

async fn games_limits_get(State(app): State<Shared>, _auth: AdminAuth) -> ApiResult<Json<Value>> {
    Ok(Json(crate::gamesave::limits_view(&app)?))
}

async fn games_limits_put(State(app): State<Shared>, _auth: AdminAuth, Json(r): Json<crate::gamesave::LimitsPut>) -> ApiResult<Json<Value>> {
    crate::gamesave::set_limits(&app, r)?;
    Ok(Json(json!({ "ok": true })))
}

async fn games_catalog(_auth: AdminAuth) -> Json<Value> {
    Json(crate::gamesave::catalog_view())
}
