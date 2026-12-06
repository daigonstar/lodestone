//! Full user and server statistics.
//!
//! Privacy note: Beacon is end-to-end encrypted, so the server never inspects message text or
//! attachment contents/MIME types. Stats are computed strictly from metadata the server already
//! holds: encrypted application message counts, encrypted attachment counts & bytes, media-channel
//! posts, and voice call session durations.

use crate::db::Db;
use crate::util::{now, ApiResult};
use crate::Shared;
use rusqlite::{params, OptionalExtension};
use serde::Serialize;

#[derive(Clone, Debug, Serialize)]
pub struct UserCommunityStats {
    pub community_id: String,
    pub community_name: String,
    pub role: String,
    pub posts: i64,
    pub attachments_count: i64,
    pub attachments_bytes: i64,
    pub call_time_secs: i64,
}

#[derive(Clone, Debug, Serialize)]
pub struct UserStats {
    pub id: i64,
    pub username: String,
    pub server_admin: bool,
    pub created: i64,
    pub presence: String,
    pub status: String,
    pub device_count: i64,
    pub communities_count: i64,
    pub posts_total: i64,
    pub media_posts_count: i64,
    pub forum_posts_count: i64,
    pub attachments_count: i64,
    pub attachments_bytes: i64,
    pub media_attachments_count: i64,
    pub call_time_secs: i64,
    pub call_sessions_count: i64,
    pub last_post_at: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub by_community: Option<Vec<UserCommunityStats>>,
}

#[derive(Clone, Debug, Serialize)]
pub struct ServerOverview {
    pub version: String,
    pub uptime_secs: u64,
    pub accounts_total: i64,
    pub accounts_online: i64,
    pub communities_total: i64,
    pub channels_total: i64,
    pub messages_total: i64,
    pub application_messages_total: i64,
    pub blobs_count: i64,
    pub blobs_bytes: i64,
    pub total_call_time_secs: i64,
    pub active_call_participants: usize,
    pub active_ws_connections: usize,
    pub brn_mode: String,
    pub brn_node_id: String,
    pub brn_nodes_total: i64,
    pub brn_nodes_healthy: i64,
    pub maintenance_mode: bool,
}

/// Record that a device joined a voice call.
pub fn record_call_join(db: &Db, account: i64, community: &str, channel: &str, device_key: &str, now_ts: i64) {
    let _ = db.with(|c| {
        // Close any stale open session for this device in this channel before opening a new one.
        c.execute(
            "UPDATE call_sessions SET left_at = ?1, duration_secs = MAX(0, ?1 - joined_at)
             WHERE device_key = ?2 AND channel = ?3 AND left_at IS NULL",
            params![now_ts, device_key, channel],
        )?;
        c.execute(
            "INSERT INTO call_sessions (account, community, channel, device_key, joined_at, left_at, duration_secs)
             VALUES (?1, ?2, ?3, ?4, ?5, NULL, 0)",
            params![account, community, channel, device_key, now_ts],
        )?;
        Ok(())
    });
}

/// Record that a device left (or disconnected from) a voice call.
pub fn record_call_leave(db: &Db, channel: &str, device_key: &str, now_ts: i64) {
    let _ = db.with(|c| {
        c.execute(
            "UPDATE call_sessions SET left_at = ?1, duration_secs = MAX(0, ?1 - joined_at)
             WHERE device_key = ?2 AND channel = ?3 AND left_at IS NULL",
            params![now_ts, device_key, channel],
        )?;
        Ok(())
    });
}

/// Close open call sessions for an account across specific channels (e.g. kicked from community).
pub fn record_account_call_leave(db: &Db, account: i64, channels: &[String], now_ts: i64) {
    let _ = db.with(|c| {
        for ch in channels {
            c.execute(
                "UPDATE call_sessions SET left_at = ?1, duration_secs = MAX(0, ?1 - joined_at)
                 WHERE account = ?2 AND channel = ?3 AND left_at IS NULL",
                params![now_ts, account, ch],
            )?;
        }
        Ok(())
    });
}

fn query_user_row(app: &Shared, c: &rusqlite::Connection, id: i64, username: String, server_admin: bool, created: i64, status: String, now_ts: i64, include_communities: bool) -> rusqlite::Result<UserStats> {
    let device_count: i64 = c.query_row("SELECT COUNT(*) FROM devices WHERE account = ?1", [id], |r| r.get(0))?;
    let communities_count: i64 = c.query_row("SELECT COUNT(*) FROM members WHERE account = ?1", [id], |r| r.get(0))?;

    let (posts_total, media_posts_count, forum_posts_count, last_post_at): (i64, i64, i64, Option<i64>) = c.query_row(
        "SELECT
            COUNT(*),
            COALESCE(SUM(CASE WHEN ch.kind = 'media' THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN ch.kind = 'forum' THEN 1 ELSE 0 END), 0),
            MAX(m.sent_at)
         FROM messages m
         JOIN devices d ON d.key = m.sender
         JOIN channels ch ON ch.id = m.channel
         WHERE d.account = ?1 AND m.kind = 'application'",
        [id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
    )?;

    let (attachments_count, attachments_bytes, media_attachments_count): (i64, i64, i64) = c.query_row(
        "SELECT
            COUNT(*),
            COALESCE(SUM(b.size), 0),
            COALESCE(SUM(CASE WHEN ch.kind = 'media' THEN 1 ELSE 0 END), 0)
         FROM blobs b
         LEFT JOIN channels ch ON ch.id = b.channel
         WHERE b.uploader = ?1",
        [id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;

    let (call_sessions_count, call_time_secs): (i64, i64) = c.query_row(
        "SELECT
            COUNT(*),
            COALESCE(SUM(CASE WHEN left_at IS NOT NULL THEN duration_secs ELSE MAX(0, ?2 - joined_at) END), 0)
         FROM call_sessions
         WHERE account = ?1",
        params![id, now_ts],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;

    let by_community = if include_communities {
        let mut stmt = c.prepare(
            "SELECT c.id, c.name, m.role
             FROM members m
             JOIN communities c ON c.id = m.community
             WHERE m.account = ?1
             ORDER BY c.name",
        )?;
        let rows: Vec<(String, String, String)> = stmt
            .query_map([id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
            .collect::<Result<_, _>>()?;
        let mut list = Vec::with_capacity(rows.len());
        for (cid, cname, role) in rows {
            let posts: i64 = c.query_row(
                "SELECT COUNT(*) FROM messages m
                 JOIN devices d ON d.key = m.sender
                 JOIN channels ch ON ch.id = m.channel
                 WHERE d.account = ?1 AND ch.community = ?2 AND m.kind = 'application'",
                params![id, cid],
                |r| r.get(0),
            )?;
            let (att_cnt, att_bytes): (i64, i64) = c.query_row(
                "SELECT COUNT(*), COALESCE(SUM(size), 0) FROM blobs WHERE uploader = ?1 AND community = ?2",
                params![id, cid],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )?;
            let call_secs: i64 = c.query_row(
                "SELECT COALESCE(SUM(CASE WHEN left_at IS NOT NULL THEN duration_secs ELSE MAX(0, ?3 - joined_at) END), 0)
                 FROM call_sessions WHERE account = ?1 AND community = ?2",
                params![id, cid, now_ts],
                |r| r.get(0),
            )?;
            list.push(UserCommunityStats {
                community_id: cid,
                community_name: cname,
                role,
                posts,
                attachments_count: att_cnt,
                attachments_bytes: att_bytes,
                call_time_secs: call_secs,
            });
        }
        Some(list)
    } else {
        None
    };

    let presence = crate::presence::shown(app, id, &status).to_string();
    Ok(UserStats {
        id,
        username,
        server_admin,
        created,
        presence,
        status,
        device_count,
        communities_count,
        posts_total,
        media_posts_count,
        forum_posts_count,
        attachments_count,
        attachments_bytes,
        media_attachments_count,
        call_time_secs,
        call_sessions_count,
        last_post_at,
        by_community,
    })
}

/// Full stats for all accounts on the server.
pub fn user_stats_list(app: &Shared) -> ApiResult<Vec<UserStats>> {
    let now_ts = now();
    let list = app.db.with(|c| {
        let mut stmt = c.prepare("SELECT id, username, server_admin, created, status FROM accounts ORDER BY username")?;
        let accounts: Vec<(i64, String, bool, i64, String)> = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get::<_, i64>(2)? == 1, r.get(3)?, r.get(4)?)))?
            .collect::<Result<_, _>>()?;
        let mut out = Vec::with_capacity(accounts.len());
        for (id, username, server_admin, created, status) in accounts {
            out.push(query_user_row(app, c, id, username, server_admin, created, status, now_ts, false)?);
        }
        Ok(out)
    })?;
    Ok(list)
}

/// Detailed stats for a single account (including per-community breakdown).
pub fn user_stats_one(app: &Shared, account_id: i64) -> ApiResult<Option<UserStats>> {
    let now_ts = now();
    let found = app.db.with(|c| {
        let row: Option<(i64, String, bool, i64, String)> = c
            .query_row(
                "SELECT id, username, server_admin, created, status FROM accounts WHERE id = ?1",
                [account_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get::<_, i64>(2)? == 1, r.get(3)?, r.get(4)?)),
            )
            .optional()?;
        match row {
            Some((id, username, server_admin, created, status)) => Ok(Some(query_user_row(app, c, id, username, server_admin, created, status, now_ts, true)?)),
            None => Ok(None),
        }
    })?;
    Ok(found)
}

/// High-level server overview metrics for the Admin dashboard.
pub fn server_overview(app: &Shared) -> ApiResult<ServerOverview> {
    let now_ts = now();
    let (
        accounts_total,
        communities_total,
        channels_total,
        messages_total,
        application_messages_total,
        blobs_count,
        blobs_bytes,
        total_call_time_secs,
        brn_nodes_total,
        brn_nodes_healthy,
    ) = app.db.with(|c| {
        let accounts_total: i64 = c.query_row("SELECT COUNT(*) FROM accounts", [], |r| r.get(0))?;
        let communities_total: i64 = c.query_row("SELECT COUNT(*) FROM communities", [], |r| r.get(0))?;
        let channels_total: i64 = c.query_row("SELECT COUNT(*) FROM channels", [], |r| r.get(0))?;
        let messages_total: i64 = c.query_row("SELECT COUNT(*) FROM messages", [], |r| r.get(0))?;
        let application_messages_total: i64 = c.query_row("SELECT COUNT(*) FROM messages WHERE kind = 'application'", [], |r| r.get(0))?;
        let (blobs_count, blobs_bytes): (i64, i64) = c.query_row("SELECT COUNT(*), COALESCE(SUM(size), 0) FROM blobs", [], |r| Ok((r.get(0)?, r.get(1)?)))?;
        let total_call_time_secs: i64 = c.query_row(
            "SELECT COALESCE(SUM(CASE WHEN left_at IS NOT NULL THEN duration_secs ELSE MAX(0, ?1 - joined_at) END), 0) FROM call_sessions",
            [now_ts],
            |r| r.get(0),
        )?;
        let brn_nodes_total: i64 = c.query_row("SELECT COUNT(*) FROM brn_nodes", [], |r| r.get(0))?;
        let brn_nodes_healthy: i64 = c.query_row("SELECT COUNT(*) FROM brn_nodes WHERE status = 'healthy'", [], |r| r.get(0))?;
        Ok((
            accounts_total,
            communities_total,
            channels_total,
            messages_total,
            application_messages_total,
            blobs_count,
            blobs_bytes,
            total_call_time_secs,
            brn_nodes_total,
            brn_nodes_healthy,
        ))
    })?;

    let accounts_online = {
        let seen = app.seen.lock().unwrap();
        seen.values().filter(|t| t.elapsed() < std::time::Duration::from_secs(45)).count() as i64
    };

    Ok(ServerOverview {
        version: env!("CARGO_PKG_VERSION").to_string(),
        uptime_secs: app.started_at.elapsed().as_secs(),
        accounts_total,
        accounts_online,
        communities_total,
        channels_total,
        messages_total,
        application_messages_total,
        blobs_count,
        blobs_bytes,
        total_call_time_secs,
        active_call_participants: app.voice.active_participants(),
        active_ws_connections: app.live.connection_count(),
        brn_mode: app.brn.mode_str(),
        brn_node_id: app.brn.node_id().to_string(),
        brn_nodes_total,
        brn_nodes_healthy,
        maintenance_mode: app.runtime.get().maintenance_mode,
    })
}
