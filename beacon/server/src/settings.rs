//! Community (community) settings: profile and icon, channels, roles, ownership, bans and invites.
//! Owners and admins manage most of it; only the owner changes roles, transfers ownership or deletes
//! the community. Everything here is metadata the server already sees (names, topics, who's a member).

use crate::api::{require_member, require_perm};
use crate::auth::Auth;
use crate::util::{clean_name, now, ApiError, ApiResult};
use crate::Shared;
use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::http::{header, HeaderMap, HeaderValue};
use axum::response::{IntoResponse, Response};
use axum::Json;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{json, Value};

const MAX_ICON: usize = 256 * 1024;
const MAX_BANNER: usize = 512 * 1024;

fn clean_text(t: &str, max: usize, what: &str) -> ApiResult<String> {
    let t = t.trim();
    if t.chars().count() > max || t.chars().any(|c| c.is_control() && c != '\n') {
        return Err(ApiError::bad(format!("{what} can have at most {max} characters")));
    }
    Ok(t.to_string())
}

fn updated(app: &Shared, community: &str) {
    app.live.to_community(app, community, json!({ "type": "community_updated", "community": community }));
}

// ---------- profile ----------

#[derive(Deserialize)]
pub struct CommunityPatch {
    name: Option<String>,
    description: Option<String>,
}

pub async fn update_community(State(app): State<Shared>, me: Auth, Path(community): Path<String>, Json(r): Json<CommunityPatch>) -> ApiResult<Json<Value>> {
    require_perm(&app, &community, &me, Perm::ManageCommunity)?;
    let name = r.name.as_deref().map(clean_name).transpose()?;
    let description = r.description.as_deref().map(|d| clean_text(d, 500, "The description")).transpose()?;
    app.db.with(|c| {
        if let Some(n) = &name {
            c.execute("UPDATE communities SET name = ?2 WHERE id = ?1", params![community, n])?;
        }
        if let Some(d) = &description {
            c.execute("UPDATE communities SET description = ?2 WHERE id = ?1", params![community, d])?;
        }
        Ok(())
    })?;
    updated(&app, &community);
    Ok(Json(json!({ "ok": true })))
}

/// The image type from its first bytes; only these four are accepted.
fn image_type(b: &[u8]) -> Option<&'static str> {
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

/// `PUT /v1/communities/{community}/icon` with the image as the body (PNG, JPEG, GIF or WebP, up to 256 KiB).
pub async fn put_icon(State(app): State<Shared>, me: Auth, Path(community): Path<String>, body: Bytes) -> ApiResult<Json<Value>> {
    require_perm(&app, &community, &me, Perm::ManageCommunity)?;
    if body.len() > MAX_ICON {
        return Err(ApiError::bad("Community icons can be at most 256 KiB"));
    }
    let kind = image_type(&body).ok_or_else(|| ApiError::bad("Community icons must be PNG, JPEG, GIF or WebP"))?;
    app.db.with(|c| c.execute("UPDATE communities SET icon = ?2, icon_type = ?3 WHERE id = ?1", params![community, body.to_vec(), kind]))?;
    updated(&app, &community);
    Ok(Json(json!({ "ok": true })))
}

pub async fn delete_icon(State(app): State<Shared>, me: Auth, Path(community): Path<String>) -> ApiResult<Json<Value>> {
    require_perm(&app, &community, &me, Perm::ManageCommunity)?;
    app.db.with(|c| c.execute("UPDATE communities SET icon = NULL, icon_type = NULL WHERE id = ?1", [&community]))?;
    updated(&app, &community);
    Ok(Json(json!({ "ok": true })))
}

/// The icon, for members. Served as an image that browsers won't treat as anything else.
pub async fn get_icon(State(app): State<Shared>, me: Auth, Path(community): Path<String>) -> ApiResult<Response> {
    require_member(&app, &community, &me)?;
    let icon: Option<(Vec<u8>, String)> = app.db.with(|c| {
        c.query_row("SELECT icon, icon_type FROM communities WHERE id = ?1 AND icon IS NOT NULL", [&community], |r| Ok((r.get(0)?, r.get(1)?))).optional()
    })?;
    let (bytes, kind) = icon.ok_or_else(|| ApiError::not_found("No icon"))?;
    let mut h = HeaderMap::new();
    h.insert(header::CONTENT_TYPE, HeaderValue::from_str(&kind).unwrap_or(HeaderValue::from_static("application/octet-stream")));
    h.insert("x-content-type-options", HeaderValue::from_static("nosniff"));
    h.insert(header::CONTENT_SECURITY_POLICY, HeaderValue::from_static("default-src 'none'"));
    Ok((h, bytes).into_response())
}

/// `PUT /v1/communities/{community}/banner` with the image as the body (PNG, JPEG, GIF or WebP, up to 512 KiB).
pub async fn put_banner(State(app): State<Shared>, me: Auth, Path(community): Path<String>, body: Bytes) -> ApiResult<Json<Value>> {
    require_perm(&app, &community, &me, Perm::ManageCommunity)?;
    if body.len() > MAX_BANNER {
        return Err(ApiError::bad("Community banners can be at most 512 KiB"));
    }
    let kind = image_type(&body).ok_or_else(|| ApiError::bad("Community banners must be PNG, JPEG, GIF or WebP"))?;
    app.db.with(|c| c.execute("UPDATE communities SET banner = ?2, banner_type = ?3 WHERE id = ?1", params![community, body.to_vec(), kind]))?;
    updated(&app, &community);
    Ok(Json(json!({ "ok": true })))
}

pub async fn delete_banner(State(app): State<Shared>, me: Auth, Path(community): Path<String>) -> ApiResult<Json<Value>> {
    require_perm(&app, &community, &me, Perm::ManageCommunity)?;
    app.db.with(|c| c.execute("UPDATE communities SET banner = NULL, banner_type = NULL WHERE id = ?1", [&community]))?;
    updated(&app, &community);
    Ok(Json(json!({ "ok": true })))
}

/// The banner, for members. Served the same careful way as the icon.
pub async fn get_banner(State(app): State<Shared>, me: Auth, Path(community): Path<String>) -> ApiResult<Response> {
    require_member(&app, &community, &me)?;
    let banner: Option<(Vec<u8>, String)> = app.db.with(|c| {
        c.query_row("SELECT banner, banner_type FROM communities WHERE id = ?1 AND banner IS NOT NULL", [&community], |r| Ok((r.get(0)?, r.get(1)?))).optional()
    })?;
    let (bytes, kind) = banner.ok_or_else(|| ApiError::not_found("No banner"))?;
    let mut h = HeaderMap::new();
    h.insert(header::CONTENT_TYPE, HeaderValue::from_str(&kind).unwrap_or(HeaderValue::from_static("application/octet-stream")));
    h.insert("x-content-type-options", HeaderValue::from_static("nosniff"));
    h.insert(header::CONTENT_SECURITY_POLICY, HeaderValue::from_static("default-src 'none'"));
    Ok((h, bytes).into_response())
}

/// Delete the community, its channels, messages and invites (owner only).
pub async fn delete_community(State(app): State<Shared>, me: Auth, Path(community): Path<String>) -> ApiResult<Json<Value>> {
    if require_member(&app, &community, &me)? != "owner" {
        return Err(ApiError::forbidden("Only the owner can delete the community"));
    }
    // Tell members first: after the delete there's no member list to send to.
    app.live.to_community(&app, &community, json!({ "type": "community_deleted", "community": community }));
    app.db.with(|c| c.execute("DELETE FROM communities WHERE id = ?1", [&community]))?;
    crate::blobs::sweep(&app);
    Ok(Json(json!({ "ok": true })))
}

// ---------- channels ----------

fn channel_admin(app: &Shared, channel: &str, me: &Auth) -> ApiResult<String> {
    let community: Option<String> = app.db.with(|c| c.query_row("SELECT community FROM channels WHERE id = ?1", [channel], |r| r.get(0)).optional())?;
    let community = community.ok_or_else(|| ApiError::not_found("No such channel"))?;
    require_member(app, &community, me).map_err(|_| ApiError::not_found("No such channel"))?;
    require_perm(app, &community, me, Perm::ManageChannels)?;
    Ok(community)
}

/// A field that can be left out (no change), `null` (clear it) or a value (set it).
fn set_or_clear<'de, D: Deserializer<'de>>(d: D) -> Result<Option<Option<String>>, D::Error> {
    Ok(Some(Option::deserialize(d)?))
}

#[derive(Deserialize)]
pub struct ChannelPatch {
    name: Option<String>,
    topic: Option<String>,
    /// The category it sits in (`null` for none).
    #[serde(default, deserialize_with = "set_or_clear")]
    category: Option<Option<String>>,
    /// The text channel it is a child of (`null` for a top-level channel).
    #[serde(default, deserialize_with = "set_or_clear")]
    parent: Option<Option<String>>,
    /// "everyone" or "admins": who can post.
    post_rule: Option<String>,
    /// Make the channel private (only `access` can read it) or public again.
    private: Option<bool>,
    /// Whether online members automatically share past message history with new members.
    share_history: Option<bool>,
    /// Usernames who can read a private channel.
    access: Option<Vec<String>>,
}

/// Turn usernames into account ids; they must all be members of the community. `always` is added.
pub(crate) fn resolve_access(app: &Shared, community: &str, names: &[String], always: Option<i64>) -> ApiResult<Vec<i64>> {
    if names.len() > 500 {
        return Err(ApiError::bad("At most 500 people can be on a private channel"));
    }
    let mut out: Vec<i64> = always.into_iter().collect();
    for n in names {
        let id: Option<i64> = app.db.with(|c| {
            c.query_row("SELECT a.id FROM accounts a JOIN members m ON m.account = a.id WHERE m.community = ?1 AND a.username = ?2", params![community, n.trim().to_ascii_lowercase()], |r| r.get(0)).optional()
        })?;
        let id = id.ok_or_else(|| ApiError::bad(format!("{} isn't in this community", n.trim())))?;
        if !out.contains(&id) {
            out.push(id);
        }
    }
    Ok(out)
}

pub async fn update_channel(State(app): State<Shared>, me: Auth, Path(channel): Path<String>, Json(r): Json<ChannelPatch>) -> ApiResult<Json<Value>> {
    let community = channel_admin(&app, &channel, &me)?;
    let name = r.name.as_deref().map(clean_name).transpose()?;
    let topic = r.topic.as_deref().map(|t| clean_text(t, 300, "A topic")).transpose()?;
    if let Some(rule) = &r.post_rule {
        if rule != "everyone" && rule != "admins" {
            return Err(ApiError::bad("post_rule must be everyone or admins"));
        }
    }
    check_placement(&app, &community, &channel, r.category.as_ref(), r.parent.as_ref())?;
    let was_private: bool = app.db.with(|c| c.query_row("SELECT private FROM channels WHERE id = ?1", [&channel], |r| r.get(0)))?;
    let private = r.private.unwrap_or(was_private);
    // Turning a channel private needs a list of the people who can read it (never empty). Owners and admins
    // can change the list, including adding themselves, without being on it.
    let access = match (&r.access, private) {
        (Some(names), true) => {
            let list = resolve_access(&app, &community, names, None)?;
            if list.is_empty() {
                return Err(ApiError::bad("A private channel needs at least one person"));
            }
            Some(list)
        }
        (None, true) if !was_private => return Err(ApiError::bad("Choose who can read a private channel")),
        _ => None,
    };
    app.db.with(|c| {
        if r.private.is_some() {
            c.execute("UPDATE channels SET private = ?2 WHERE id = ?1", params![channel, private])?;
            if !private {
                c.execute("DELETE FROM channel_access WHERE channel = ?1", [&channel])?;
            }
        }
        if let Some(list) = &access {
            c.execute("DELETE FROM channel_access WHERE channel = ?1", [&channel])?;
            for a in list {
                c.execute("INSERT OR IGNORE INTO channel_access (channel, account) VALUES (?1, ?2)", params![channel, a])?;
            }
        }
        if let Some(n) = &name {
            c.execute("UPDATE channels SET name = ?2 WHERE id = ?1", params![channel, n])?;
        }
        if let Some(t) = &topic {
            c.execute("UPDATE channels SET topic = ?2 WHERE id = ?1", params![channel, t])?;
        }
        if let Some(rule) = &r.post_rule {
            c.execute("UPDATE channels SET post_rule = ?2 WHERE id = ?1", params![channel, rule])?;
        }
        if let Some(sh) = r.share_history {
            c.execute("UPDATE channels SET share_history = ?2 WHERE id = ?1", params![channel, sh])?;
        }
        if let Some(cat) = &r.category {
            c.execute("UPDATE channels SET category = ?2 WHERE id = ?1", params![channel, cat])?;
        }
        if let Some(parent) = &r.parent {
            // A child sits under its parent whatever the category.
            c.execute("UPDATE channels SET parent = ?2, category = CASE WHEN ?2 IS NULL THEN category ELSE NULL END WHERE id = ?1", params![channel, parent])?;
        }
        Ok(())
    })?;
    updated(&app, &community);
    Ok(Json(json!({ "ok": true })))
}

/// A category or parent must be in the same community; a parent must be a top-level text channel, and a channel
/// that already has children can't become a child itself (one level only).
pub(crate) fn check_placement(app: &Shared, community: &str, channel: &str, category: Option<&Option<String>>, parent: Option<&Option<String>>) -> ApiResult<()> {
    app.db.with(|c| {
        if let Some(Some(cat)) = category {
            let ok: bool = c.query_row("SELECT EXISTS(SELECT 1 FROM categories WHERE id = ?1 AND community = ?2)", params![cat, community], |r| r.get(0))?;
            if !ok {
                return Ok(Err(ApiError::bad("No such category")));
            }
        }
        if let Some(Some(par)) = parent {
            if par == channel {
                return Ok(Err(ApiError::bad("A channel can't be its own parent")));
            }
            let row: Option<(String, Option<String>)> = c
                .query_row("SELECT kind, parent FROM channels WHERE id = ?1 AND community = ?2", params![par, community], |r| Ok((r.get(0)?, r.get(1)?)))
                .optional()?;
            match row {
                None => return Ok(Err(ApiError::bad("No such parent channel"))),
                Some((kind, _)) if kind != "text" => return Ok(Err(ApiError::bad("Only text channels can have child channels"))),
                Some((_, Some(_))) => return Ok(Err(ApiError::bad("That channel is already a child; child channels can't have children"))),
                _ => {}
            }
            let has_children: bool = c.query_row("SELECT EXISTS(SELECT 1 FROM channels WHERE parent = ?1)", [channel], |r| r.get(0))?;
            if has_children {
                return Ok(Err(ApiError::bad("This channel has children, so it can't become a child")));
            }
        }
        Ok(Ok(()))
    })?
}

/// Delete a channel and its stored (encrypted) messages. A community keeps at least one channel.
pub async fn delete_channel(State(app): State<Shared>, me: Auth, Path(channel): Path<String>) -> ApiResult<Json<Value>> {
    let community = channel_admin(&app, &channel, &me)?;
    let count: i64 = app.db.with(|c| c.query_row("SELECT COUNT(*) FROM channels WHERE community = ?1", [&community], |r| r.get(0)))?;
    if count <= 1 {
        return Err(ApiError::bad("A community needs at least one channel"));
    }
    app.db.with(|c| {
        // Its children move up to the top level rather than disappearing.
        c.execute("UPDATE channels SET parent = NULL WHERE parent = ?1", [&channel])?;
        c.execute("DELETE FROM channel_access WHERE channel = ?1", [&channel])?;
        c.execute("DELETE FROM channels WHERE id = ?1", [&channel])
    })?;
    crate::blobs::sweep(&app);
    app.live.to_community(&app, &community, json!({ "type": "channel_deleted", "community": community, "channel": channel }));
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct Order {
    channels: Vec<String>,
}

/// Set the channel order: the list must name every channel of the community exactly once.
pub async fn reorder_channels(State(app): State<Shared>, me: Auth, Path(community): Path<String>, Json(r): Json<Order>) -> ApiResult<Json<Value>> {
    require_perm(&app, &community, &me, Perm::ManageChannels)?;
    app.db.with(|c| {
        let mut current: Vec<String> = c.prepare("SELECT id FROM channels WHERE community = ?1")?.query_map([&community], |r| r.get(0))?.collect::<Result<_, _>>()?;
        let mut wanted = r.channels.clone();
        current.sort();
        wanted.sort();
        if current != wanted {
            return Ok(Err(ApiError::bad("The order must list every channel of this community once")));
        }
        let tx = c.transaction()?;
        for (i, id) in r.channels.iter().enumerate() {
            tx.execute("UPDATE channels SET position = ?2 WHERE id = ?1", params![id, i as i64])?;
        }
        tx.commit()?;
        Ok(Ok(()))
    })??;
    updated(&app, &community);
    Ok(Json(json!({ "ok": true })))
}

// ---------- roles and ownership ----------

#[derive(Clone, Copy)]
pub enum Perm {
    ManageCommunity,
    ManageChannels,
    ManageRoles,
    KickMembers,
    BanMembers,
    ManageInvites,
    PostAnnouncements,
    EditAnyMessage,
    DeleteAnyMessage,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct RolePerms {
    pub manage_community: bool,
    pub manage_channels: bool,
    pub manage_roles: bool,
    pub kick_members: bool,
    pub ban_members: bool,
    pub manage_invites: bool,
    pub post_announcements: bool,
    pub edit_any_message: bool,
    pub delete_any_message: bool,
}

impl RolePerms {
    pub fn all() -> Self {
        Self {
            manage_community: true,
            manage_channels: true,
            manage_roles: true,
            kick_members: true,
            ban_members: true,
            manage_invites: true,
            post_announcements: true,
            edit_any_message: true,
            delete_any_message: true,
        }
    }

    pub fn has(&self, p: Perm) -> bool {
        match p {
            Perm::ManageCommunity => self.manage_community,
            Perm::ManageChannels => self.manage_channels,
            Perm::ManageRoles => self.manage_roles,
            Perm::KickMembers => self.kick_members,
            Perm::BanMembers => self.ban_members,
            Perm::ManageInvites => self.manage_invites,
            Perm::PostAnnouncements => self.post_announcements,
            Perm::EditAnyMessage => self.edit_any_message,
            Perm::DeleteAnyMessage => self.delete_any_message,
        }
    }
}

pub fn perms_for_role(c: &Connection, community: &str, role: &str) -> rusqlite::Result<RolePerms> {
    if role == "owner" {
        return Ok(RolePerms::all());
    }
    let raw: Option<String> = c
        .query_row("SELECT permissions FROM roles WHERE community = ?1 AND name = ?2", params![community, role], |r| r.get(0))
        .optional()?;
    match raw {
        Some(s) => Ok(serde_json::from_str(&s).unwrap_or_default()),
        None if role == "admin" => Ok(RolePerms::all()),
        None => Ok(RolePerms::default()),
    }
}

pub fn list_community_roles(c: &Connection, community: &str) -> rusqlite::Result<Vec<Value>> {
    let rows: Vec<(String, String, i64, String)> = c
        .prepare("SELECT name, color, position, permissions FROM roles WHERE community = ?1 ORDER BY position, name")?
        .query_map([community], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?
        .collect::<Result<_, _>>()?;
    let mut out = vec![json!({ "name": "owner", "color": "", "position": 0, "builtin": true, "permissions": RolePerms::all() })];
    let has_admin = rows.iter().any(|r| r.0 == "admin");
    let has_member = rows.iter().any(|r| r.0 == "member");
    if !has_admin {
        out.push(json!({ "name": "admin", "color": "", "position": 1, "builtin": true, "permissions": RolePerms::all() }));
    }
    for (name, color, pos, raw) in &rows {
        let perms: RolePerms = serde_json::from_str(raw).unwrap_or_else(|_| if name == "admin" { RolePerms::all() } else { RolePerms::default() });
        let builtin = name == "admin" || name == "member";
        out.push(json!({ "name": name, "color": color, "position": pos, "builtin": builtin, "permissions": perms }));
    }
    if !has_member {
        out.push(json!({ "name": "member", "color": "", "position": 100, "builtin": true, "permissions": RolePerms::default() }));
    }
    out.sort_by_key(|r| r["position"].as_i64().unwrap_or(50));
    Ok(out)
}

fn clean_role_name(raw: &str) -> ApiResult<String> {
    let s = raw.trim().to_ascii_lowercase();
    if s.is_empty() || s.chars().count() > 32 || s.chars().any(|c| c.is_control()) {
        return Err(ApiError::bad("Role names need 1 to 32 characters"));
    }
    if s == "owner" {
        return Err(ApiError::bad("owner is a reserved role"));
    }
    Ok(s)
}

fn clean_role_color(raw: &str) -> ApiResult<String> {
    let s = raw.trim();
    if !s.is_empty() && !(s.len() == 7 && s.starts_with('#') && s[1..].bytes().all(|b| b.is_ascii_hexdigit())) {
        return Err(ApiError::bad("Colours look like #7c5cff"));
    }
    Ok(s.to_string())
}

#[derive(Deserialize)]
pub struct CreateRoleReq {
    name: String,
    #[serde(default)]
    color: String,
    #[serde(default)]
    permissions: RolePerms,
}

pub async fn create_role(State(app): State<Shared>, me: Auth, Path(community): Path<String>, Json(r): Json<CreateRoleReq>) -> ApiResult<Json<Value>> {
    let my_role = require_perm(&app, &community, &me, Perm::ManageRoles)?;
    let name = clean_role_name(&r.name)?;
    if matches!(name.as_str(), "admin" | "member") {
        return Err(ApiError::bad("That role already exists"));
    }
    let color = clean_role_color(&r.color)?;
    let mut perms = r.permissions;
    if my_role != "owner" {
        perms.manage_roles = false;
    }
    app.db.with(|c| {
        let count: i64 = c.query_row("SELECT COUNT(*) FROM roles WHERE community = ?1", [&community], |r| r.get(0))?;
        if count >= 30 {
            return Ok(Err(ApiError::bad("A community can have at most 30 roles")));
        }
        let exists: bool = c.query_row("SELECT EXISTS(SELECT 1 FROM roles WHERE community = ?1 AND name = ?2)", params![community, name], |r| r.get(0))?;
        if exists {
            return Ok(Err(ApiError::bad("That role already exists")));
        }
        c.execute(
            "INSERT INTO roles (community, name, color, position, permissions) VALUES (?1, ?2, ?3, 50, ?4)",
            params![community, name, color, serde_json::to_string(&perms).unwrap_or_default()],
        )?;
        Ok(Ok(()))
    })??;
    updated(&app, &community);
    Ok(Json(json!({ "name": name, "color": color, "permissions": perms })))
}

#[derive(Deserialize)]
pub struct UpdateRoleReq {
    new_name: Option<String>,
    color: Option<String>,
    permissions: Option<RolePerms>,
}

pub async fn update_role(State(app): State<Shared>, me: Auth, Path((community, role_name)): Path<(String, String)>, Json(r): Json<UpdateRoleReq>) -> ApiResult<Json<Value>> {
    let my_role = require_perm(&app, &community, &me, Perm::ManageRoles)?;
    let target = role_name.trim().to_ascii_lowercase();
    if target == "owner" {
        return Err(ApiError::bad("The owner role can't be edited"));
    }
    if target == "admin" && my_role != "owner" {
        return Err(ApiError::forbidden("Only the owner can edit the admin role"));
    }
    let builtin = target == "admin" || target == "member";
    let new_name = match &r.new_name {
        Some(n) => {
            let clean = clean_role_name(n)?;
            if builtin && clean != target {
                return Err(ApiError::bad("Built-in roles can't be renamed"));
            }
            Some(clean)
        }
        None => None,
    };
    let color = r.color.as_deref().map(clean_role_color).transpose()?;
    app.db.with(|c| {
        let existing: Option<(String, i64, String)> = c
            .query_row("SELECT color, position, permissions FROM roles WHERE community = ?1 AND name = ?2", params![community, target], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .optional()?;
        if existing.is_none() && !builtin {
            return Ok(Err(ApiError::not_found("No such role")));
        }
        let (cur_color, pos, cur_raw) = existing.unwrap_or_else(|| (String::new(), if target == "admin" { 1 } else { 100 }, String::new()));
        let mut perms = r.permissions.unwrap_or_else(|| serde_json::from_str(&cur_raw).unwrap_or_else(|_| if target == "admin" { RolePerms::all() } else { RolePerms::default() }));
        if my_role != "owner" {
            perms.manage_roles = false;
        }
        let final_color = color.unwrap_or(cur_color);
        let perms_json = serde_json::to_string(&perms).unwrap_or_default();
        let tx = c.transaction()?;
        tx.execute(
            "INSERT INTO roles (community, name, color, position, permissions) VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(community, name) DO UPDATE SET color = excluded.color, permissions = excluded.permissions",
            params![community, target, final_color, pos, perms_json],
        )?;
        if let Some(nn) = new_name.filter(|n| n != &target) {
            let clash: bool = tx.query_row("SELECT EXISTS(SELECT 1 FROM roles WHERE community = ?1 AND name = ?2)", params![community, nn], |r| r.get(0))?;
            if clash || nn == "admin" || nn == "member" {
                return Ok(Err(ApiError::bad("That role name is already taken")));
            }
            tx.execute("UPDATE roles SET name = ?3 WHERE community = ?1 AND name = ?2", params![community, target, nn])?;
            tx.execute("UPDATE members SET role = ?3 WHERE community = ?1 AND role = ?2", params![community, target, nn])?;
        }
        tx.commit()?;
        Ok(Ok(()))
    })??;
    updated(&app, &community);
    Ok(Json(json!({ "ok": true })))
}

pub async fn delete_role(State(app): State<Shared>, me: Auth, Path((community, role_name)): Path<(String, String)>) -> ApiResult<Json<Value>> {
    require_perm(&app, &community, &me, Perm::ManageRoles)?;
    let target = role_name.trim().to_ascii_lowercase();
    if matches!(target.as_str(), "owner" | "admin" | "member") {
        return Err(ApiError::bad("Built-in roles can't be deleted"));
    }
    let deleted = app.db.with(|c| {
        let tx = c.transaction()?;
        let n = tx.execute("DELETE FROM roles WHERE community = ?1 AND name = ?2", params![community, target])?;
        if n > 0 {
            tx.execute("UPDATE members SET role = 'member' WHERE community = ?1 AND role = ?2", params![community, target])?;
        }
        tx.commit()?;
        Ok::<_, rusqlite::Error>(n)
    })?;
    if deleted == 0 {
        return Err(ApiError::not_found("No such role"));
    }
    updated(&app, &community);
    Ok(Json(json!({ "ok": true })))
}

fn account_in(app: &Shared, community: &str, username: &str) -> ApiResult<(i64, String)> {
    app.db
        .with(|c| {
            c.query_row(
                "SELECT a.id, m.role FROM accounts a JOIN members m ON m.account = a.id WHERE m.community = ?1 AND a.username = ?2",
                params![community, username.to_ascii_lowercase()],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
        })?
        .ok_or_else(|| ApiError::not_found("No such member"))
}

#[derive(Deserialize)]
pub struct RoleReq {
    role: String,
}

/// Assign a member's role (owner, or someone with `manage_roles` for non-admin roles).
pub async fn set_role(State(app): State<Shared>, me: Auth, Path((community, username)): Path<(String, String)>, Json(r): Json<RoleReq>) -> ApiResult<Json<Value>> {
    let my_role = require_perm(&app, &community, &me, Perm::ManageRoles)?;
    let wanted = r.role.trim().to_ascii_lowercase();
    if wanted == "owner" {
        return Err(ApiError::bad("role must be admin, member, or a custom role (use transfer to change the owner)"));
    }
    if wanted == "admin" && my_role != "owner" {
        return Err(ApiError::forbidden("Only the owner can make someone an admin"));
    }
    let valid = wanted == "admin"
        || wanted == "member"
        || app.db.with(|c| c.query_row("SELECT EXISTS(SELECT 1 FROM roles WHERE community = ?1 AND name = ?2)", params![community, wanted], |r| r.get::<_, bool>(0)))?;
    if !valid {
        return Err(ApiError::bad("No such role in this community"));
    }
    let (account, role) = account_in(&app, &community, &username)?;
    if role == "owner" {
        return Err(ApiError::bad("Transfer ownership instead"));
    }
    if role == "admin" && my_role != "owner" {
        return Err(ApiError::forbidden("Only the owner can change an admin's role"));
    }
    app.db.with(|c| c.execute("UPDATE members SET role = ?3 WHERE community = ?1 AND account = ?2", params![community, account, wanted]))?;
    updated(&app, &community);
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct Transfer {
    username: String,
}

/// Hand the community to another member (owner only); the old owner becomes an admin.
pub async fn transfer(State(app): State<Shared>, me: Auth, Path(community): Path<String>, Json(r): Json<Transfer>) -> ApiResult<Json<Value>> {
    if require_member(&app, &community, &me)? != "owner" {
        return Err(ApiError::forbidden("Only the owner can transfer the community"));
    }
    let (account, _) = account_in(&app, &community, &r.username)?;
    if account == me.account {
        return Err(ApiError::bad("You already own it"));
    }
    app.db.with(|c| {
        let tx = c.transaction()?;
        tx.execute("UPDATE members SET role = 'admin' WHERE community = ?1 AND account = ?2", params![community, me.account])?;
        tx.execute("UPDATE members SET role = 'owner' WHERE community = ?1 AND account = ?2", params![community, account])?;
        tx.execute("UPDATE communities SET owner = ?2 WHERE id = ?1", params![community, account])?;
        tx.commit()
    })?;
    updated(&app, &community);
    Ok(Json(json!({ "ok": true })))
}

// ---------- bans ----------

pub async fn list_bans(State(app): State<Shared>, me: Auth, Path(community): Path<String>) -> ApiResult<Json<Value>> {
    require_perm(&app, &community, &me, Perm::BanMembers)?;
    let names: Vec<String> = app.db.with(|c| {
        c.prepare("SELECT a.username FROM bans b JOIN accounts a ON a.id = b.account WHERE b.community = ?1 ORDER BY a.username")?.query_map([&community], |r| r.get(0))?.collect()
    })?;
    Ok(Json(json!({ "bans": names })))
}

pub async fn unban(State(app): State<Shared>, me: Auth, Path((community, username)): Path<(String, String)>) -> ApiResult<Json<Value>> {
    require_perm(&app, &community, &me, Perm::BanMembers)?;
    let n = app.db.with(|c| {
        c.execute("DELETE FROM bans WHERE community = ?1 AND account = (SELECT id FROM accounts WHERE username = ?2)", params![community, username.to_ascii_lowercase()])
    })?;
    if n == 0 {
        return Err(ApiError::not_found("That user isn't banned here"));
    }
    Ok(Json(json!({ "ok": true })))
}

// ---------- invites ----------

/// Active invites. The server keeps only a hash of each code, so links can't be shown again; each invite
/// has a short ID to revoke it by. Admins (or roles with manage_invites) see all invites, members their own.
pub async fn list_invites(State(app): State<Shared>, me: Auth, Path(community): Path<String>) -> ApiResult<Json<Value>> {
    require_member(&app, &community, &me)?;
    let all = require_perm(&app, &community, &me, Perm::ManageInvites).is_ok();
    let list: Vec<Value> = app.db.with(|c| {
        c.execute("DELETE FROM invites WHERE expires <= ?1 OR uses >= max_uses", [now()])?;
        c.prepare(
            "SELECT substr(i.code_hash, 1, 12), a.username, i.uses, i.max_uses, i.expires FROM invites i JOIN accounts a ON a.id = i.created_by
             WHERE i.community = ?1 AND (?2 OR i.created_by = ?3) ORDER BY i.expires",
        )?
        .query_map(params![community, all, me.account], |r| {
            Ok(json!({ "id": r.get::<_, String>(0)?, "created_by": r.get::<_, String>(1)?, "uses": r.get::<_, i64>(2)?, "max_uses": r.get::<_, i64>(3)?, "expires": r.get::<_, i64>(4)? }))
        })?
        .collect()
    })?;
    Ok(Json(json!({ "invites": list })))
}

pub async fn revoke_invite(State(app): State<Shared>, me: Auth, Path((community, id)): Path<(String, String)>) -> ApiResult<Json<Value>> {
    require_member(&app, &community, &me)?;
    let all = require_perm(&app, &community, &me, Perm::ManageInvites).is_ok();
    if id.len() != 12 || !id.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(ApiError::bad("Not an invite ID"));
    }
    let n = app.db.with(|c| {
        c.execute(
            "DELETE FROM invites WHERE community = ?1 AND substr(code_hash, 1, 12) = ?2 AND (?3 OR created_by = ?4)",
            params![community, id, all, me.account],
        )
    })?;
    if n == 0 {
        return Err(ApiError::not_found("No such invite"));
    }
    Ok(Json(json!({ "ok": true })))
}

// ---------- categories ----------

#[derive(Deserialize)]
pub struct CategoryReq {
    name: String,
}

const MAX_CATEGORIES: i64 = 50;

pub async fn create_category(State(app): State<Shared>, me: Auth, Path(community): Path<String>, Json(r): Json<CategoryReq>) -> ApiResult<Json<Value>> {
    require_perm(&app, &community, &me, Perm::ManageChannels)?;
    let name = clean_name(&r.name)?;
    let count: i64 = app.db.with(|c| c.query_row("SELECT COUNT(*) FROM categories WHERE community = ?1", [&community], |r| r.get(0)))?;
    if count >= MAX_CATEGORIES {
        return Err(ApiError::bad("A community can have at most 50 categories"));
    }
    let id = crate::util::new_id();
    app.db.with(|c| {
        c.execute(
            "INSERT INTO categories (id, community, name, position, created) VALUES (?1, ?2, ?3, (SELECT COALESCE(MAX(position), -1) + 1 FROM categories WHERE community = ?2), ?4)",
            params![id, community, name, now()],
        )
    })?;
    updated(&app, &community);
    Ok(Json(json!({ "id": id, "name": name })))
}

fn category_admin(app: &Shared, category: &str, me: &Auth) -> ApiResult<String> {
    let community: Option<String> = app.db.with(|c| c.query_row("SELECT community FROM categories WHERE id = ?1", [category], |r| r.get(0)).optional())?;
    let community = community.ok_or_else(|| ApiError::not_found("No such category"))?;
    require_member(app, &community, me).map_err(|_| ApiError::not_found("No such category"))?;
    require_perm(app, &community, me, Perm::ManageChannels)?;
    Ok(community)
}

pub async fn rename_category(State(app): State<Shared>, me: Auth, Path(category): Path<String>, Json(r): Json<CategoryReq>) -> ApiResult<Json<Value>> {
    let community = category_admin(&app, &category, &me)?;
    let name = clean_name(&r.name)?;
    app.db.with(|c| c.execute("UPDATE categories SET name = ?2 WHERE id = ?1", params![category, name]))?;
    updated(&app, &community);
    Ok(Json(json!({ "ok": true })))
}

/// Delete a category; its channels stay, uncategorised.
pub async fn delete_category(State(app): State<Shared>, me: Auth, Path(category): Path<String>) -> ApiResult<Json<Value>> {
    let community = category_admin(&app, &category, &me)?;
    app.db.with(|c| {
        c.execute("UPDATE channels SET category = NULL WHERE category = ?1", [&category])?;
        c.execute("DELETE FROM categories WHERE id = ?1", [&category])
    })?;
    updated(&app, &community);
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct CategoryOrder {
    categories: Vec<String>,
}

/// Set the category order: the list must name every category of the community exactly once.
pub async fn reorder_categories(State(app): State<Shared>, me: Auth, Path(community): Path<String>, Json(r): Json<CategoryOrder>) -> ApiResult<Json<Value>> {
    require_perm(&app, &community, &me, Perm::ManageChannels)?;
    app.db.with(|c| {
        let mut current: Vec<String> = c.prepare("SELECT id FROM categories WHERE community = ?1")?.query_map([&community], |r| r.get(0))?.collect::<Result<_, _>>()?;
        let mut wanted = r.categories.clone();
        current.sort();
        wanted.sort();
        if current != wanted {
            return Ok(Err(ApiError::bad("The order must list every category of this community once")));
        }
        let tx = c.transaction()?;
        for (i, id) in r.categories.iter().enumerate() {
            tx.execute("UPDATE categories SET position = ?2 WHERE id = ?1", params![id, i as i64])?;
        }
        tx.commit()?;
        Ok(Ok(()))
    })??;
    updated(&app, &community);
    Ok(Json(json!({ "ok": true })))
}
