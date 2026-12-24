//! The web API: communities (communities), channels, invites, MLS key packages, encrypted messages and welcomes.
//! See PROTOCOL.md. Every handler checks membership before reading or writing anything in a community.

use crate::auth::{self, Auth};
use crate::settings;
use crate::util::{b64, b64_decode, clean_name, hash, new_code, new_id, now, ApiError, ApiResult};
use crate::Shared;
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::routing::{delete, get, post};
use axum::{Json, Router};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Value};
use std::time::Duration;

const MAX_BODY: usize = 64 * 1024;

pub fn router(app: Shared) -> Router {
    Router::new()
        .route("/v1/register", post(auth::register))
        .route("/v1/challenge", post(auth::challenge))
        .route("/v1/session", post(auth::new_session).delete(auth::sign_out))
        .route("/v1/devices", post(auth::add_device))
        .route("/v1/recover/challenge", post(crate::auth::recover_challenge))
        .route("/v1/recover", post(crate::auth::recover))
        .route("/v1/devices/remove", post(crate::pairing::remove_device))
        .route("/v1/pairing", post(crate::pairing::start).get(crate::pairing::waiting))
        .route(
            "/v1/pairing/history",
            axum::routing::put(crate::pairing::put_history).get(crate::pairing::get_history).layer(axum::extract::DefaultBodyLimit::max(crate::pairing::MAX_HISTORY + 1024)),
        )
        .route("/v1/pairing/claim", post(crate::pairing::claim))
        .route("/v1/pairing/status", post(crate::pairing::status))
        .route("/v1/pairing/approve", post(crate::pairing::approve))
        .route("/v1/pairing/refuse", post(crate::pairing::refuse))
        .route("/v1/pairing/adopt", post(crate::pairing::adopt))
        .route("/v1/me", get(me))
        .route("/v1/me/games", get(crate::gamesave::get).put(crate::gamesave::put).layer(axum::extract::DefaultBodyLimit::max(crate::gamesave::MAX_SAVE + 1024)))
        .route("/v1/server/games/{username}", get(crate::gamesave::admin_get).post(crate::gamesave::admin_edit))
        .route("/v1/server/games/{username}/undo", post(crate::gamesave::admin_undo))
        .route("/v1/server/game-limits", get(crate::gamesave::limits_get).put(crate::gamesave::limits_put))
        .route("/v1/me/status", axum::routing::put(crate::presence::set_status))
        .route("/v1/server/giphy", get(giphy_status).put(set_giphy_key))
        .route("/v1/giphy/search", get(giphy_search))
        .route("/v1/server/ai", get(crate::ai::status).put(crate::ai::update))
        .route("/v1/server/ai/models", get(crate::ai::list_models))
        .route("/v1/server/ai/test", post(crate::ai::test_prompt))
        .route("/v1/communities", post(create_community))
        .route("/v1/communities/{community}", get(get_community).patch(settings::update_community).delete(settings::delete_community))
        .route("/v1/communities/{community}/icon", get(settings::get_icon).put(settings::put_icon).delete(settings::delete_icon))
        .route("/v1/communities/{community}/banner", get(settings::get_banner).put(settings::put_banner).delete(settings::delete_banner))
        .route("/v1/communities/{community}/channels", post(create_channel))
        .route("/v1/communities/{community}/channel-order", axum::routing::put(settings::reorder_channels))
        .route("/v1/communities/{community}/invites", post(create_invite).get(settings::list_invites))
        .route("/v1/communities/{community}/invites/{id}", delete(settings::revoke_invite))
        .route("/v1/communities/{community}/members/{username}", delete(remove_member))
        .route("/v1/communities/{community}/members/{username}/role", axum::routing::put(settings::set_role))
        .route("/v1/communities/{community}/roles", get(list_roles).post(settings::create_role))
        .route("/v1/communities/{community}/roles/{name}", axum::routing::patch(settings::update_role).delete(settings::delete_role))
        .route("/v1/communities/{community}/transfer", post(settings::transfer))
        .route("/v1/communities/{community}/bans", get(settings::list_bans))
        .route("/v1/communities/{community}/bans/{username}", delete(settings::unban))
        .route("/v1/communities/{community}/categories", post(settings::create_category))
        .route("/v1/communities/{community}/category-order", axum::routing::put(settings::reorder_categories))
        .route("/v1/categories/{category}", axum::routing::patch(settings::rename_category).delete(settings::delete_category))
        .route("/v1/channels/{channel}", axum::routing::patch(settings::update_channel).delete(settings::delete_channel))
        .route("/v1/invites/{code}", get(preview_invite))
        .route("/v1/invites/{code}/accept", post(accept_invite))
        .route("/v1/keypackages", post(upload_keypackages).get(count_keypackages))
        .route("/v1/keypackages/claim", post(claim_keypackages))
        .route("/v1/typing", post(typing))
        .route("/v1/channels/{channel}/messages", post(send_message).get(list_messages))
        .route("/v1/channels/{channel}/groupinfo", get(get_group_info).put(put_group_info))
        .route(
            "/v1/channels/{channel}/blobs",
            post(crate::blobs::upload).layer(axum::extract::DefaultBodyLimit::max(app.cfg.max_file as usize + 64 * 1024)),
        )
        .route("/v1/blobs/{id}", get(crate::blobs::download))
        .route("/v1/channels/{channel}/voice", get(crate::voice::state))
        .route("/v1/channels/{channel}/voice/join", post(crate::voice::join))
        .route("/v1/channels/{channel}/voice/state", post(crate::voice::set_state))
        .route("/v1/channels/{channel}/voice/leave", post(crate::voice::leave))
        .route("/v1/channels/{channel}/voice/share", post(crate::voice::share))
        .route("/v1/channels/{channel}/voice/watch", post(crate::voice::watch))
        .route("/v1/channels/{channel}/voice/camera", post(crate::voice::camera))
        .route("/v1/channels/{channel}/voice/cameras", post(crate::voice::cameras))
        .route("/v1/welcomes", post(send_welcome).get(take_welcomes))
        .route("/v1/live", get(crate::live::connect))
        .route("/v1/cluster/relays", get(cluster_relays))
        .route("/join/{code}", get(join_page))
        .route("/.well-known/lodestone-beacon", get(discovery))
        .merge(crate::brn::router())
        // Maintenance/drain enforcement and transparent BRN write forwarding for non-orchestrator nodes.
        .layer(axum::middleware::from_fn_with_state(app.clone(), brn_and_maintenance_middleware))
        // Bodies are capped well above the 64 KiB message limit (base64 and JSON overhead, key package batches).
        .layer(axum::extract::DefaultBodyLimit::max(1024 * 1024))
        // Nothing here may be cached by a proxy or CDN (Cloudflare and others sit in front of many servers).
        .layer(axum::middleware::map_response(|mut r: axum::response::Response| async move {
            r.headers_mut().insert(axum::http::header::CACHE_CONTROL, axum::http::HeaderValue::from_static("no-store"));
            r
        }))
        .with_state(app)
}

async fn brn_and_maintenance_middleware(
    State(app): State<Shared>,
    req: axum::http::Request<axum::body::Body>,
    next: axum::middleware::Next,
) -> axum::response::Response {
    use axum::response::IntoResponse;
    let path = req.uri().path().to_string();
    let method = req.method().clone();
    let is_write = matches!(
        method,
        axum::http::Method::POST | axum::http::Method::PUT | axum::http::Method::PATCH | axum::http::Method::DELETE
    );
    // BRN cluster endpoints and read-only endpoints always bypass maintenance/forwarding.
    if !is_write || !path.starts_with("/v1/") {
        return next.run(req).await;
    }
    if app.runtime.get().maintenance_mode {
        return ApiError(StatusCode::SERVICE_UNAVAILABLE, "This server is currently in maintenance/drain mode".into()).into_response();
    }
    // Forward JSON writes to the active Orchestrator when this server is a non-orchestrator BRN Node.
    // Binary blob uploads and local WebRTC voice signalling stay on the local node (blobs replicate async).
    let is_local_only = path.ends_with("/blobs") || path.contains("/voice/");
    if !is_local_only && !req.headers().contains_key("x-brn-forwarded") && app.brn.remote_orchestrator_url(&app.db).is_some() {
        let (parts, body) = req.into_parts();
        let path_and_query = parts
            .uri
            .path_and_query()
            .map(|pq| pq.as_str().to_string())
            .unwrap_or_else(|| path.clone());
        let bytes = axum::body::to_bytes(body, 2 * 1024 * 1024).await.unwrap_or_default();
        let val: Value = if bytes.is_empty() {
            Value::Null
        } else {
            serde_json::from_slice(&bytes).unwrap_or(Value::Null)
        };
        return match crate::brn::maybe_forward_write(&app, &parts.headers, method.as_str(), &path_and_query, val).await {
            Ok(Some((st, body_val))) => (st, Json(body_val)).into_response(),
            Ok(None) => ApiError(StatusCode::INTERNAL_SERVER_ERROR, "Forwarding skipped unexpectedly".into()).into_response(),
            Err(e) => e.into_response(),
        };
    }
    next.run(req).await
}

// ---------- helpers shared with auth.rs ----------

/// The community an invite code is for, if it's still usable.
pub fn usable_invite(c: &Connection, code: &str) -> rusqlite::Result<Option<String>> {
    c.query_row(
        "SELECT community FROM invites WHERE code_hash = ?1 AND expires > ?2 AND uses < max_uses",
        params![hash(code), now()],
        |r| r.get(0),
    )
    .optional()
}

/// Add an account to a community through an invite (counts one use). Banned accounts and existing members are
/// left as they are; returns whether they were added.
pub fn add_member(c: &Connection, community: &str, account: i64, code: &str) -> rusqlite::Result<bool> {
    let banned = c.query_row("SELECT 1 FROM bans WHERE community = ?1 AND account = ?2", params![community, account], |_| Ok(())).optional()?.is_some();
    if banned {
        return Ok(false);
    }
    let added = c.execute("INSERT OR IGNORE INTO members (community, account, role, joined) VALUES (?1, ?2, 'member', ?3)", params![community, account, now()])?;
    if added == 1 {
        c.execute("UPDATE invites SET uses = uses + 1 WHERE code_hash = ?1", [hash(code)])?;
    }
    Ok(added == 1)
}

pub(crate) fn role_of(c: &Connection, community: &str, account: i64) -> rusqlite::Result<Option<String>> {
    c.query_row("SELECT role FROM members WHERE community = ?1 AND account = ?2", params![community, account], |r| r.get(0)).optional()
}

/// Your role in a community, or 404 (the same answer whether the community exists or you aren't in it).
pub(crate) fn require_member(app: &Shared, community: &str, me: &Auth) -> ApiResult<String> {
    app.db.with(|c| role_of(c, community, me.account))?.ok_or_else(|| ApiError::not_found("No such community"))
}

pub(crate) fn require_perm(app: &Shared, community: &str, me: &Auth, perm: settings::Perm) -> ApiResult<String> {
    let role = require_member(app, community, me)?;
    let perms = app.db.with(|c| settings::perms_for_role(c, community, &role))?;
    if perms.has(perm) {
        Ok(role)
    } else {
        Err(ApiError::forbidden("Your role doesn't allow that"))
    }
}

async fn list_roles(State(app): State<Shared>, me: Auth, Path(community): Path<String>) -> ApiResult<Json<Value>> {
    require_member(&app, &community, &me)?;
    let roles = app.db.with(|c| settings::list_community_roles(c, &community))?;
    Ok(Json(json!({ "roles": roles })))
}

/// Whether an account may read a channel: any member for an ordinary channel, only the chosen people for a
/// private one (owners and admins can manage a private channel, but read it only if they're on its list).
pub(crate) fn can_read(c: &Connection, channel: &str, account: i64) -> rusqlite::Result<bool> {
    c.query_row(
        "SELECT NOT private OR EXISTS(SELECT 1 FROM channel_access a WHERE a.channel = channels.id AND a.account = ?2) FROM channels WHERE id = ?1",
        params![channel, account],
        |r| r.get(0),
    )
}

/// The community a channel belongs to, if you're a member of it and may read the channel.
pub(crate) fn channel_community(app: &Shared, channel: &str, me: &Auth) -> ApiResult<String> {
    let community: Option<String> = app.db.with(|c| c.query_row("SELECT community FROM channels WHERE id = ?1", [channel], |r| r.get(0)).optional())?;
    let community = community.ok_or_else(|| ApiError::not_found("No such channel"))?;
    require_member(app, &community, me).map_err(|_| ApiError::not_found("No such channel"))?;
    if !app.db.with(|c| can_read(c, channel, me.account))? {
        return Err(ApiError::not_found("No such channel"));
    }
    Ok(community)
}

// ---------- you ----------

async fn me(State(app): State<Shared>, me: Auth) -> ApiResult<Json<Value>> {
    let (status, status_text, identity): (String, String, Option<String>) = app.db.with(|c| c.query_row("SELECT status, status_text, identity_key FROM accounts WHERE id = ?1", [me.account], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))))?;
    let (devices, communities) = app.db.with(|c| {
        let devices: Vec<String> = c.prepare("SELECT key FROM devices WHERE account = ?1 ORDER BY created")?.query_map([me.account], |r| r.get(0))?.collect::<Result<_, _>>()?;
        let communities: Vec<Value> = c
            .prepare("SELECT s.id, s.name, m.role FROM members m JOIN communities s ON s.id = m.community WHERE m.account = ?1 ORDER BY m.joined")?
            .query_map([me.account], |r| Ok(json!({ "id": r.get::<_, String>(0)?, "name": r.get::<_, String>(1)?, "role": r.get::<_, String>(2)? })))?
            .collect::<Result<_, _>>()?;
        Ok((devices, communities))
    })?;
    let devices: Vec<Value> = devices.iter().map(|d| json!({ "key": d, "fingerprint": crate::pairing::fingerprint(d), "this": d == &me.device })).collect();
    let giphy_enabled = giphy_key(&app).is_some();
    let ai_enabled = crate::ai::is_configured(&app);
    Ok(Json(json!({ "username": me.username, "device": me.device, "server_admin": me.server_admin, "giphy_enabled": giphy_enabled, "ai_enabled": ai_enabled, "devices": devices, "communities": communities, "status": status, "status_text": status_text, "identity": identity })))
}

// ---------- communities and channels ----------

#[derive(Deserialize)]
struct NameReq {
    name: String,
    /// "text" (default), "voice", "rehearsal", "forum", "announcement" or "media".
    #[serde(default)]
    kind: Option<String>,
    /// Put the new channel in this category.
    #[serde(default)]
    category: Option<String>,
    /// Make the new channel a child of this text channel.
    #[serde(default)]
    parent: Option<String>,
    /// Only the people in `access` (and you) can read it.
    #[serde(default)]
    private: bool,
    #[serde(default)]
    share_history: bool,
    #[serde(default)]
    access: Vec<String>,
}

async fn create_community(State(app): State<Shared>, me: Auth, Json(r): Json<NameReq>) -> ApiResult<Json<Value>> {
    if app.runtime.get().admin_only_communities && !me.server_admin {
        return Err(ApiError::forbidden("On this server only its admins can create communities"));
    }
    let name = clean_name(&r.name)?;
    let (community, channel) = (new_id(), new_id());
    app.db.with(|c| {
        let tx = c.transaction()?;
        tx.execute("INSERT INTO communities (id, name, owner, created) VALUES (?1, ?2, ?3, ?4)", params![community, name, me.account, now()])?;
        tx.execute("INSERT INTO members (community, account, role, joined) VALUES (?1, ?2, 'owner', ?3)", params![community, me.account, now()])?;
        tx.execute("INSERT INTO channels (id, community, name, created) VALUES (?1, ?2, 'general', ?3)", params![channel, community, now()])?;
        tx.commit()
    })?;
    Ok(Json(json!({ "id": community, "name": name, "channels": [{ "id": channel, "name": "general", "epoch": 0 }] })))
}

async fn get_community(State(app): State<Shared>, me: Auth, Path(community): Path<String>) -> ApiResult<Json<Value>> {
    let role = require_member(&app, &community, &me)?;
    let out = app.db.with(|c| {
        let (name, description, has_icon, has_banner): (String, String, bool, bool) =
            c.query_row("SELECT name, description, icon IS NOT NULL, banner IS NOT NULL FROM communities WHERE id = ?1", [&community], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?;
        let roles = settings::list_community_roles(c, &community)?;
        let your_permissions = settings::perms_for_role(c, &community, &role)?;
        let is_admin = role == "owner" || your_permissions.manage_channels;
        let rows: Vec<(String, String, i64, String, String, Option<String>, Option<String>, String, bool, bool)> = c
            .prepare("SELECT id, name, epoch, topic, kind, category, parent, post_rule, private, share_history FROM channels WHERE community = ?1 ORDER BY position, created, name")?
            .query_map([&community], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?, r.get(8)?, r.get(9)?)))?
            .collect::<Result<_, _>>()?;
        let mut channels: Vec<Value> = Vec::new();
        for (id, name, epoch, topic, kind, category, parent, post_rule, private, share_history) in rows {
            let readable = can_read(c, &id, me.account)?;
            // A private channel is hidden from members who aren't on its list (admins still see it, to manage it).
            if !readable && !is_admin {
                continue;
            }
            // Who's in a voice channel right now (usernames), for the channel list.
            let in_call = if (kind == "voice" || kind == "rehearsal") && readable { app.voice.usernames(&id) } else { Vec::new() };
            let mut ch = json!({ "id": id, "name": name, "epoch": epoch, "topic": topic, "kind": kind, "in_call": in_call, "category": category, "parent": parent, "post_rule": post_rule, "private": private, "share_history": share_history, "can_read": readable });
            if private {
                let access: Vec<String> = c.prepare("SELECT a.username FROM channel_access x JOIN accounts a ON a.id = x.account WHERE x.channel = ?1 ORDER BY a.username")?.query_map([&id], |r| r.get(0))?.collect::<Result<_, _>>()?;
                ch["access"] = json!(access);
            }
            channels.push(ch);
        }
        let categories: Vec<Value> = c
            .prepare("SELECT id, name FROM categories WHERE community = ?1 ORDER BY position, created, name")?
            .query_map([&community], |r| Ok(json!({ "id": r.get::<_, String>(0)?, "name": r.get::<_, String>(1)? })))?
            .collect::<Result<_, _>>()?;
        // Members with their device keys: clients check MLS credentials against these.
        let mut members: Vec<Value> = Vec::new();
        let mut stmt = c.prepare("SELECT a.id, a.username, m.role, a.status, a.status_text, a.identity_key FROM members m JOIN accounts a ON a.id = m.account WHERE m.community = ?1 ORDER BY a.username")?;
        let rows: Vec<(i64, String, String, String, String, Option<String>)> = stmt.query_map([&community], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)))?.collect::<Result<_, _>>()?;
        for (id, username, role, status, status_text, identity) in rows {
            let devices: Vec<String> = c.prepare("SELECT key FROM devices WHERE account = ?1 ORDER BY created")?.query_map([id], |r| r.get(0))?.collect::<Result<_, _>>()?;
            let presence = crate::presence::shown(&app, id, &status);
            // Someone who looks offline shows no status message either.
            let text = if presence == "offline" { String::new() } else { status_text };
            members.push(json!({ "username": username, "role": role, "devices": devices, "presence": presence, "status_text": text, "identity": identity }));
        }
        Ok(json!({ "id": community, "name": name, "description": description, "has_icon": has_icon, "has_banner": has_banner, "your_role": role, "your_permissions": your_permissions, "roles": roles, "channels": channels, "categories": categories, "members": members }))
    })?;
    Ok(Json(out))
}

async fn create_channel(State(app): State<Shared>, me: Auth, Path(community): Path<String>, Json(r): Json<NameReq>) -> ApiResult<Json<Value>> {
    let kind = r.kind.clone().unwrap_or_else(|| "text".into());
    if !["text", "voice", "rehearsal", "forum", "announcement", "media"].contains(&kind.as_str()) {
        return Err(ApiError::bad("kind must be text, voice, rehearsal, forum, announcement or media"));
    }
    let name = clean_name(&r.name)?;
    let is_dm = r.private && kind == "text" && name.starts_with("dm-") && r.access.len() == 1 && r.category.is_none() && r.parent.is_none();
    if is_dm {
        require_member(&app, &community, &me)?;
    } else {
        require_perm(&app, &community, &me, settings::Perm::ManageChannels)?;
    }
    // Announcement channels start as read-only for members (an owner or admin can change that).
    let post_rule = if kind == "announcement" { "admins" } else { "everyone" };
    let id = new_id();
    let count: i64 = app.db.with(|c| c.query_row("SELECT COUNT(*) FROM channels WHERE community = ?1", [&community], |r| r.get(0)))?;
    let max_ch = app.runtime.get().max_channels_per_community;
    if count >= max_ch {
        return Err(ApiError::bad(format!("A community can have at most {max_ch} channels")));
    }
    let (category, parent) = (r.category.clone().map(Some), r.parent.clone().map(Some));
    crate::settings::check_placement(&app, &community, &id, category.as_ref(), parent.as_ref())?;
    let private = r.private;
    let share_history = r.share_history;
    let access = if private { Some(crate::settings::resolve_access(&app, &community, &r.access, Some(me.account))?) } else { None };
    app.db.with(|c| {
        let tx = c.transaction()?;
        tx.execute(
            "INSERT INTO channels (id, community, name, created, position, kind, category, parent, private, share_history, post_rule) VALUES (?1, ?2, ?3, ?4, (SELECT COALESCE(MAX(position), -1) + 1 FROM channels WHERE community = ?2), ?5, ?6, ?7, ?8, ?9, ?10)",
            params![id, community, name, now(), kind, if r.parent.is_some() { None } else { r.category.clone() }, r.parent.clone(), private, share_history, post_rule],
        )?;
        for a in access.iter().flatten() {
            tx.execute("INSERT OR IGNORE INTO channel_access (channel, account) VALUES (?1, ?2)", params![id, a])?;
        }
        tx.commit()
    })?;
    app.live.to_channel(&app, &community, &id, json!({ "type": "channel_created", "community": community, "channel": id, "name": name, "kind": kind }));
    if private {
        // Admins who aren't on the list still see that it exists.
        app.live.to_community(&app, &community, json!({ "type": "community_updated", "community": community }));
    }
    Ok(Json(json!({ "id": id, "name": name, "epoch": 0, "kind": kind, "private": private, "share_history": share_history, "post_rule": post_rule })))
}

// ---------- invites and members ----------

#[derive(Deserialize)]
struct InviteReq {
    max_uses: i64,
    expires_in: i64,
}

async fn create_invite(State(app): State<Shared>, me: Auth, Path(community): Path<String>, Json(r): Json<InviteReq>) -> ApiResult<Json<Value>> {
    require_member(&app, &community, &me)?;
    let rt = app.runtime.get();
    if !(1..=rt.max_invite_uses).contains(&r.max_uses) || !(60..=rt.max_invite_days * 24 * 3600).contains(&r.expires_in) {
        return Err(ApiError::bad(format!("Invites allow 1 to {} uses and last from a minute to {} days", rt.max_invite_uses, rt.max_invite_days)));
    }
    let code = new_code();
    let expires = now() + r.expires_in;
    app.db.with(|c| {
        c.execute(
            "INSERT INTO invites (code_hash, community, created_by, max_uses, expires) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![hash(&code), community, me.account, r.max_uses, expires],
        )
    })?;
    Ok(Json(json!({ "code": code, "link": format!("{}/join/{code}", app.cfg.public_url), "expires": expires })))
}

async fn preview_invite(State(app): State<Shared>, Path(code): Path<String>) -> ApiResult<Json<Value>> {
    // Codes have about 60 bits of randomness, and lookups are capped server-wide, so guessing one is hopeless.
    if !app.limits.allow("invite-lookups", 600, Duration::from_secs(60)) {
        return Err(ApiError(StatusCode::TOO_MANY_REQUESTS, "Too many invite lookups; try again in a minute".into()));
    }
    let found = app.db.with(|c| {
        let Some(community) = usable_invite(c, &code)? else { return Ok(None) };
        let name: String = c.query_row("SELECT name FROM communities WHERE id = ?1", [&community], |r| r.get(0))?;
        let members: i64 = c.query_row("SELECT COUNT(*) FROM members WHERE community = ?1", [&community], |r| r.get(0))?;
        Ok(Some(json!({ "community": community, "name": name, "members": members })))
    })?;
    found.map(Json).ok_or_else(|| ApiError::not_found("That invite isn't valid (it may have expired or been used up)"))
}

async fn accept_invite(State(app): State<Shared>, me: Auth, Path(code): Path<String>) -> ApiResult<Json<Value>> {
    let result = app.db.with(|c| {
        let tx = c.transaction()?;
        let Some(community) = usable_invite(&tx, &code)? else { return Ok(Err(ApiError::not_found("That invite isn't valid (it may have expired or been used up)"))) };
        if role_of(&tx, &community, me.account)?.is_some() {
            return Ok(Ok((community, false)));
        }
        if !add_member(&tx, &community, me.account, &code)? {
            return Ok(Err(ApiError::forbidden("You can't join this community")));
        }
        tx.commit()?;
        Ok(Ok((community, true)))
    })??;
    let (community, new) = result;
    if new {
        app.live.member_joined(&app, &community, &me.username);
    }
    Ok(Json(json!({ "community": community, "joined": new })))
}

#[derive(Deserialize)]
struct RemoveQuery {
    #[serde(default)]
    ban: bool,
}

async fn remove_member(State(app): State<Shared>, me: Auth, Path((community, username)): Path<(String, String)>, Query(q): Query<RemoveQuery>) -> ApiResult<Json<Value>> {
    let my_role = require_member(&app, &community, &me)?;
    let target = app.db.with(|c| {
        c.query_row(
            "SELECT a.id, m.role FROM accounts a JOIN members m ON m.account = a.id WHERE m.community = ?1 AND a.username = ?2",
            params![community, username.to_ascii_lowercase()],
            |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)),
        )
        .optional()
    })?;
    let (target, target_role) = target.ok_or_else(|| ApiError::not_found("No such member"))?;
    let leaving = target == me.account;
    if leaving && my_role == "owner" {
        return Err(ApiError::bad("The owner can't leave their own community"));
    }
    if !leaving {
        let perm = if q.ban { settings::Perm::BanMembers } else { settings::Perm::KickMembers };
        let allowed = require_perm(&app, &community, &me, perm).is_ok()
            && (my_role == "owner" || (target_role != "owner" && target_role != "admin"));
        if !allowed {
            return Err(ApiError::forbidden("You can't remove this member"));
        }
    }
    app.db.with(|c| {
        c.execute("DELETE FROM channel_access WHERE account = ?2 AND channel IN (SELECT id FROM channels WHERE community = ?1)", params![community, target])?;
        c.execute("DELETE FROM members WHERE community = ?1 AND account = ?2", params![community, target])?;
        if q.ban && !leaving {
            c.execute("INSERT OR IGNORE INTO bans (community, account) VALUES (?1, ?2)", params![community, target])?;
        }
        Ok(())
    })?;
    let chs = crate::voice::community_channels(&app, &community);
    app.voice.remove_account(target, &chs);
    crate::stats::record_account_call_leave(&app.db, target, &chs, now());
    // Their live connection stops getting this community's events at once (the hub checks membership on send).
    app.live.to_community(&app, &community, json!({ "type": "member_left", "community": community, "username": username.to_ascii_lowercase() }));
    Ok(Json(json!({ "ok": true })))
}

// ---------- MLS key packages ----------

#[derive(Deserialize)]
struct KeyPackages {
    key_packages: Vec<String>,
}

async fn upload_keypackages(State(app): State<Shared>, me: Auth, Json(r): Json<KeyPackages>) -> ApiResult<Json<Value>> {
    let bodies: Vec<Vec<u8>> = r.key_packages.iter().map(|k| b64_decode(k).filter(|b| !b.is_empty() && b.len() <= 16 * 1024)).collect::<Option<_>>().ok_or_else(|| ApiError::bad("Key packages must be base64, up to 16 KiB each"))?;
    let waiting = app.db.with(|c| {
        let waiting: i64 = c.query_row("SELECT COUNT(*) FROM keypackages WHERE device_key = ?1", [&me.device], |r| r.get(0))?;
        if waiting as usize + bodies.len() > 100 {
            return Ok(Err(ApiError::bad("A device can have at most 100 key packages waiting")));
        }
        let tx = c.transaction()?;
        for b in &bodies {
            tx.execute("INSERT INTO keypackages (device_key, body) VALUES (?1, ?2)", params![me.device, b])?;
        }
        tx.commit()?;
        Ok(Ok(waiting as usize + bodies.len()))
    })??;
    Ok(Json(json!({ "waiting": waiting })))
}

/// How many of your device's key packages are still waiting (so the client knows when to top up).
async fn count_keypackages(State(app): State<Shared>, me: Auth) -> ApiResult<Json<Value>> {
    let waiting: i64 = app.db.with(|c| c.query_row("SELECT COUNT(*) FROM keypackages WHERE device_key = ?1", [&me.device], |r| r.get(0)))?;
    Ok(Json(json!({ "waiting": waiting })))
}

#[derive(Deserialize)]
struct Claim {
    username: String,
}

/// One key package per device of a user who shares a community with you (each is handed out once).
async fn claim_keypackages(State(app): State<Shared>, me: Auth, Json(r): Json<Claim>) -> ApiResult<Json<Value>> {
    let username = r.username.to_ascii_lowercase();
    let out = app.db.with(|c| {
        let shared: Option<i64> = c
            .query_row(
                "SELECT a.id FROM accounts a WHERE a.username = ?1 AND EXISTS (
                     SELECT 1 FROM members m1 JOIN members m2 ON m1.community = m2.community WHERE m1.account = a.id AND m2.account = ?2)",
                params![username, me.account],
                |r| r.get(0),
            )
            .optional()?;
        let Some(account) = shared else { return Ok(Err(ApiError::not_found("No such user in your communities"))) };
        let tx = c.transaction()?;
        let devices: Vec<String> = tx.prepare("SELECT key FROM devices WHERE account = ?1")?.query_map([account], |r| r.get(0))?.collect::<Result<_, _>>()?;
        let mut packages = Vec::new();
        for d in devices {
            let kp: Option<(i64, Vec<u8>)> = tx.query_row("SELECT id, body FROM keypackages WHERE device_key = ?1 ORDER BY id LIMIT 1", [&d], |r| Ok((r.get(0)?, r.get(1)?))).optional()?;
            if let Some((id, body)) = kp {
                tx.execute("DELETE FROM keypackages WHERE id = ?1", [id])?;
                packages.push(json!({ "device_key": d, "key_package": b64(&body) }));
            } else {
                packages.push(json!({ "device_key": d, "key_package": null }));
            }
        }
        tx.commit()?;
        Ok(Ok(packages))
    })??;
    Ok(Json(json!({ "username": username, "devices": out })))
}

// ---------- encrypted messages ----------

#[derive(Deserialize)]
struct TypingReq {
    channel: String,
}

async fn typing(State(app): State<Shared>, me: Auth, Json(r): Json<TypingReq>) -> ApiResult<StatusCode> {
    let community = channel_community(&app, &r.channel, &me)?;
    if !app.limits.allow(&format!("typing:{}", me.device), 30, Duration::from_secs(60)) {
        return Ok(StatusCode::NO_CONTENT);
    }
    app.live.to_channel(
        &app,
        &community,
        &r.channel,
        json!({ "type": "typing", "channel": r.channel, "username": me.username }),
    );
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
struct SendReq {
    kind: String,
    epoch: i64,
    body: String,
}

async fn send_message(State(app): State<Shared>, me: Auth, Path(channel): Path<String>, Json(r): Json<SendReq>) -> ApiResult<Json<Value>> {
    let community = channel_community(&app, &channel, &me)?;
    if !["commit", "proposal", "application"].contains(&r.kind.as_str()) {
        return Err(ApiError::bad("kind must be commit, proposal or application"));
    }
    // "Only admins can post" channels: members read, and their key-handling messages (commits, proposals) still go through.
    if r.kind == "application" {
        let rule: String = app.db.with(|c| c.query_row("SELECT post_rule FROM channels WHERE id = ?1", [&channel], |r| r.get(0)))?;
        if rule == "admins" && require_perm(&app, &community, &me, settings::Perm::PostAnnouncements).is_err() {
            return Err(ApiError::forbidden("Only admins can post in this channel"));
        }
    }
    let rt = app.runtime.get();
    let max_body = rt.max_message_body_bytes().max(MAX_BODY.min(rt.max_message_body_bytes()));
    let body = b64_decode(&r.body).filter(|b| !b.is_empty() && b.len() <= max_body).ok_or_else(|| ApiError::bad(format!("body must be base64, up to {} KiB", rt.max_message_body_kb)))?;
    if !app.limits.allow(&format!("send:{}", me.device), rt.messages_per_minute, Duration::from_secs(60)) {
        return Err(ApiError(StatusCode::TOO_MANY_REQUESTS, format!("Slow down: at most {} messages a minute", rt.messages_per_minute)));
    }
    let sent_at = now();
    let seq = app.db.with(|c| {
        let tx = c.transaction()?;
        let (epoch, seq): (i64, i64) = tx.query_row("SELECT epoch, next_seq FROM channels WHERE id = ?1", [&channel], |r| Ok((r.get(0)?, r.get(1)?)))?;
        // The server orders commits: only one commit per epoch is accepted, so everyone shares one history.
        if r.kind == "commit" {
            if r.epoch != epoch {
                return Ok(Err(ApiError::conflict(format!("The channel is at epoch {epoch}; catch up and try again"))));
            }
            tx.execute("UPDATE channels SET epoch = epoch + 1 WHERE id = ?1", [&channel])?;
        }
        tx.execute("UPDATE channels SET next_seq = next_seq + 1 WHERE id = ?1", [&channel])?;
        tx.execute(
            "INSERT INTO messages (channel, seq, kind, epoch, sender, body, sent_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![channel, seq, r.kind, r.epoch, me.device, body, sent_at],
        )?;
        tx.commit()?;
        Ok(Ok(seq))
    })??;
    app.live.to_channel(
        &app,
        &community,
        &channel,
        json!({ "type": "message", "channel": channel, "seq": seq, "kind": r.kind, "epoch": r.epoch, "sender": me.device, "sender_name": me.username, "body": r.body, "sent_at": sent_at }),
    );
    app.brn.replicate_state(&app, "message");
    Ok(Json(json!({ "seq": seq, "sent_at": sent_at })))
}

#[derive(Deserialize)]
struct ListQuery {
    #[serde(default)]
    after: i64,
    limit: Option<i64>,
}

async fn list_messages(State(app): State<Shared>, me: Auth, Path(channel): Path<String>, Query(q): Query<ListQuery>) -> ApiResult<Json<Value>> {
    channel_community(&app, &channel, &me)?;
    let limit = q.limit.unwrap_or(100).clamp(1, 500);
    let messages: Vec<Value> = app.db.with(|c| {
        c.prepare(
            "SELECT m.seq, m.kind, m.epoch, m.sender, COALESCE(a.username, ''), m.body, m.sent_at FROM messages m
             LEFT JOIN devices d ON d.key = m.sender LEFT JOIN accounts a ON a.id = d.account
             WHERE m.channel = ?1 AND m.seq > ?2 ORDER BY m.seq LIMIT ?3",
        )?
        .query_map(params![channel, q.after, limit], |r| {
            Ok(json!({ "seq": r.get::<_, i64>(0)?, "kind": r.get::<_, String>(1)?, "epoch": r.get::<_, i64>(2)?, "sender": r.get::<_, String>(3)?,
                       "sender_name": r.get::<_, String>(4)?, "body": b64(&r.get::<_, Vec<u8>>(5)?), "sent_at": r.get::<_, i64>(6)? }))
        })?
        .collect()
    })?;
    Ok(Json(json!({ "channel": channel, "messages": messages })))
}

// ---------- MLS group info (joining without anyone online) ----------

#[derive(Deserialize)]
struct GroupInfoReq {
    epoch: i64,
    body: String,
}

/// A member publishes the channel's GroupInfo for the current epoch. It's public data (signed by that member,
/// with the group's external public key and member list), so anyone who may read the channel can use it to
/// join by themselves. Only the current epoch is kept; older ones are useless for joining.
async fn put_group_info(State(app): State<Shared>, me: Auth, Path(channel): Path<String>, Json(r): Json<GroupInfoReq>) -> ApiResult<Json<Value>> {
    channel_community(&app, &channel, &me)?;
    let body = b64_decode(&r.body).filter(|b| !b.is_empty() && b.len() <= MAX_BODY).ok_or_else(|| ApiError::bad("body must be base64, up to 64 KiB"))?;
    app.db.with(|c| {
        let epoch: i64 = c.query_row("SELECT epoch FROM channels WHERE id = ?1", [&channel], |r| r.get(0))?;
        if r.epoch != epoch {
            return Ok(Err(ApiError::conflict(format!("The channel is at epoch {epoch}"))));
        }
        c.execute(
            "INSERT INTO group_infos (channel, epoch, body) VALUES (?1, ?2, ?3) ON CONFLICT(channel) DO UPDATE SET epoch = excluded.epoch, body = excluded.body",
            params![channel, r.epoch, body],
        )?;
        Ok(Ok(()))
    })??;
    Ok(Json(json!({ "ok": true })))
}

/// The channel's GroupInfo, if a member has published one for the current epoch.
async fn get_group_info(State(app): State<Shared>, me: Auth, Path(channel): Path<String>) -> ApiResult<Json<Value>> {
    channel_community(&app, &channel, &me)?;
    let row: Option<(i64, Vec<u8>)> = app.db.with(|c| {
        c.query_row(
            "SELECT g.epoch, g.body FROM group_infos g JOIN channels ch ON ch.id = g.channel WHERE g.channel = ?1 AND g.epoch = ch.epoch",
            [&channel],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
    })?;
    let (epoch, body) = row.ok_or_else(|| ApiError::not_found("No group info for this channel yet"))?;
    Ok(Json(json!({ "epoch": epoch, "body": b64(&body) })))
}

// ---------- MLS welcomes ----------

#[derive(Deserialize)]
struct WelcomeReq {
    channel: String,
    to: Vec<String>,
    body: String,
}

/// Deliver an MLS Welcome to new members' devices (only devices of members of the channel's community).
async fn send_welcome(State(app): State<Shared>, me: Auth, Json(r): Json<WelcomeReq>) -> ApiResult<Json<Value>> {
    let community = channel_community(&app, &r.channel, &me)?;
    let body = b64_decode(&r.body).filter(|b| !b.is_empty() && b.len() <= MAX_BODY).ok_or_else(|| ApiError::bad("body must be base64, up to 64 KiB"))?;
    if r.to.is_empty() || r.to.len() > 100 {
        return Err(ApiError::bad("Send a welcome to 1 to 100 devices"));
    }
    let delivered = app.db.with(|c| {
        let tx = c.transaction()?;
        let mut n = Vec::new();
        for d in &r.to {
            let account: Option<i64> = tx
                .query_row("SELECT dv.account FROM devices dv JOIN members m ON m.account = dv.account WHERE dv.key = ?1 AND m.community = ?2", params![d, community], |r| r.get(0))
                .optional()?;
            // Only devices of people who may read the channel (everyone in the community, unless it is private).
            if account.filter(|a| can_read(&tx, &r.channel, *a).unwrap_or(false)).is_some() {
                tx.execute("INSERT INTO welcomes (device_key, channel, body, created) VALUES (?1, ?2, ?3, ?4)", params![d, r.channel, body, now()])?;
                n.push(d.clone());
            }
        }
        tx.commit()?;
        Ok(n)
    })?;
    for d in &delivered {
        app.live.to_device(&app, d, json!({ "type": "welcome", "channel": r.channel }));
    }
    Ok(Json(json!({ "delivered": delivered.len() })))
}

/// Your device's waiting welcomes; handed out once.
async fn take_welcomes(State(app): State<Shared>, me: Auth) -> ApiResult<Json<Value>> {
    let list = app.db.with(|c| {
        let tx = c.transaction()?;
        let rows: Vec<(i64, String, Vec<u8>)> = tx.prepare("SELECT id, channel, body FROM welcomes WHERE device_key = ?1 ORDER BY id")?.query_map([&me.device], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<Result<_, _>>()?;
        tx.execute("DELETE FROM welcomes WHERE device_key = ?1", [&me.device])?;
        tx.commit()?;
        Ok(rows.into_iter().map(|(_, ch, b)| json!({ "channel": ch, "body": b64(&b) })).collect::<Vec<_>>())
    })?;
    Ok(Json(json!({ "welcomes": list })))
}

// ---------- discovery ----------

/// Lets a client that was given just a domain check it's a Beacon server and learn its exact address
/// (the one signatures are bound to), plus healthy BRN relay URLs when clustered.
async fn discovery(State(app): State<Shared>) -> Json<Value> {
    let rt = app.runtime.get();
    let relays = app.brn.healthy_relay_urls(&app.db, &app.cfg.public_url);
    Json(json!({
        "protocol": "lodestone-beacon/v1",
        "public_url": app.cfg.public_url,
        "version": env!("CARGO_PKG_VERSION"),
        "server_name": rt.server_name,
        "motd": rt.server_motd,
        "brn_mode": app.brn.mode_str(),
        "relays": relays,
    }))
}

/// `GET /v1/cluster/relays`: lists healthy BRN relay URLs for load balancers and client failover.
async fn cluster_relays(State(app): State<Shared>) -> Json<Value> {
    let relays = app.brn.healthy_relay_urls(&app.db, &app.cfg.public_url);
    Json(json!({
        "mode": app.brn.mode_str(),
        "acting_orchestrator": app.brn.acting_orchestrator(),
        "relays": relays,
    }))
}

// ---------- invite links ----------

/// What an invite link shows in a browser: how to join with Lodestone. The code isn't echoed into the page.
async fn join_page() -> axum::response::Html<&'static str> {
    axum::response::Html(
        "<!doctype html><meta charset=utf-8><title>Lodestone Beacon invite</title>\
         <body style=\"font-family:sans-serif;max-width:36em;margin:4em auto;line-height:1.5\">\
         <h1>You've been invited to a Lodestone Beacon community</h1>\
         <p>Open Lodestone, go to <b>Beacon</b>, choose <b>Join a community</b> and paste this page's address.</p>\
         <p>Lodestone is a free, open-source game launcher for Linux: <a href=\"https://github.com/daigonstar/lodestone\">github.com/daigonstar/lodestone</a>.</p>",
    )
}

// ---------- GIPHY (server-admin key, cached & rate-limited; clients encrypt chosen GIFs) ----------

fn giphy_key(app: &Shared) -> Option<(String, &'static str)> {
    if let Ok(Some(k)) = app.db.with(|c| c.query_row("SELECT v FROM server_settings WHERE k = 'giphy_key'", [], |r| r.get::<_, String>(0)).optional()) {
        if !k.trim().is_empty() {
            return Some((k, "db"));
        }
    }
    if let Ok(k) = std::env::var("BEACON_GIPHY_KEY") {
        let k = k.trim().to_string();
        if !k.is_empty() {
            return Some((k, "env"));
        }
    }
    None
}

async fn giphy_status(State(app): State<Shared>, me: Auth) -> ApiResult<Json<Value>> {
    if !me.server_admin {
        return Err(ApiError::forbidden("Only server admins can manage the GIPHY key"));
    }
    match giphy_key(&app) {
        Some((_, src)) => Ok(Json(json!({ "configured": true, "source": src }))),
        None => Ok(Json(json!({ "configured": false, "source": "none" }))),
    }
}

#[derive(Deserialize)]
struct GiphyKeyReq {
    key: String,
}

async fn set_giphy_key(State(app): State<Shared>, me: Auth, Json(r): Json<GiphyKeyReq>) -> ApiResult<Json<Value>> {
    if !me.server_admin {
        return Err(ApiError::forbidden("Only server admins can manage the GIPHY key"));
    }
    let key = r.key.trim();
    if key.len() > 200 || key.chars().any(char::is_control) {
        return Err(ApiError::bad("Invalid GIPHY API key"));
    }
    app.db.with(|c| {
        if key.is_empty() {
            c.execute("DELETE FROM server_settings WHERE k = 'giphy_key'", [])?;
        } else {
            c.execute("INSERT INTO server_settings (k, v) VALUES ('giphy_key', ?1) ON CONFLICT(k) DO UPDATE SET v = excluded.v", [key])?;
        }
        Ok(())
    })?;
    app.giphy_cache.lock().unwrap().clear();
    Ok(Json(json!({ "ok": true, "configured": giphy_key(&app).is_some() })))
}

#[derive(Deserialize)]
struct GiphySearchQuery {
    #[serde(default)]
    q: String,
}

fn pct_encode(s: &str) -> String {
    s.bytes()
        .flat_map(|b| {
            if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) {
                vec![b as char]
            } else if b == b' ' {
                vec!['+']
            } else {
                format!("%{b:02X}").chars().collect()
            }
        })
        .collect()
}

async fn giphy_search(State(app): State<Shared>, me: Auth, Query(q): Query<GiphySearchQuery>) -> ApiResult<Json<Value>> {
    let Some((key, _)) = giphy_key(&app) else {
        return Err(ApiError::bad("A server admin hasn't added a GIPHY API key on this server yet"));
    };
    let norm = q.q.trim().to_ascii_lowercase();
    {
        let mut cache = app.giphy_cache.lock().unwrap();
        cache.retain(|_, (at, _)| at.elapsed() < Duration::from_secs(300));
        if let Some((_, cached)) = cache.get(&norm) {
            return Ok(Json(cached.clone()));
        }
    }
    if !app.limits.allow(&format!("giphy:{}", me.device), 20, Duration::from_secs(60)) {
        return Err(ApiError(StatusCode::TOO_MANY_REQUESTS, "Too many GIF searches; wait a moment".into()));
    }
    let url = if norm.is_empty() {
        format!("https://api.giphy.com/v1/gifs/trending?api_key={}&limit=24&rating=pg-13", pct_encode(&key))
    } else {
        format!("https://api.giphy.com/v1/gifs/search?api_key={}&q={}&limit=24&rating=pg-13&lang=en", pct_encode(&key), pct_encode(&norm))
    };
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|e| ApiError(StatusCode::BAD_GATEWAY, format!("HTTP client error: {e}")))?;
    let resp = client
        .get(url)
        .send()
        .await
        .map_err(|e| ApiError(StatusCode::BAD_GATEWAY, format!("Couldn't reach GIPHY: {e}")))?;
    if !resp.status().is_success() {
        return Err(ApiError(StatusCode::BAD_GATEWAY, format!("GIPHY returned {}", resp.status())));
    }
    let body: Value = resp.json().await.map_err(|_| ApiError(StatusCode::BAD_GATEWAY, "Bad response from GIPHY".into()))?;
    let gifs: Vec<Value> = body["data"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|g| {
            let id = g["id"].as_str()?;
            let title = g["title"].as_str().unwrap_or("GIF");
            let imgs = &g["images"];
            let preview = imgs["fixed_width_small"]["url"]
                .as_str()
                .or_else(|| imgs["fixed_width"]["url"].as_str())?;
            let url = imgs["downsized"]["url"]
                .as_str()
                .or_else(|| imgs["fixed_width"]["url"].as_str())
                .unwrap_or(preview);
            Some(json!({ "id": id, "title": title, "preview": preview, "url": url }))
        })
        .collect();
    let out = json!({ "gifs": gifs });
    app.giphy_cache.lock().unwrap().insert(norm, (std::time::Instant::now(), out.clone()));
    Ok(Json(out))
}
