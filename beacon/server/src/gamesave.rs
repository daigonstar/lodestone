//! Beacon Games progress kept on the server: beacons (the in-game currency), unlocked heroes, costumes and shop
//! items, and the rest of a player's save. Each server holds its own copy for each account, and only that account
//! (signed in with its identity) can read or change it, besides the server's admins.
//!
//! The games run on players' PCs, so the server can't see a match. What it does enforce: a purchase has to be paid
//! for at the shop's price (`game_catalog.json`, made from the shop's own file by `scripts/gen-game-catalog.py`),
//! owned items can't be taken away, beacons earned are capped per update and per day, and every change that moves
//! beacons or items is logged. Admins can edit a player's beacons and items; each edit is logged with the old save
//! and can be undone.

use crate::auth::Auth;
use crate::util::{now, ApiError, ApiResult};
use crate::Shared;
use axum::body::Bytes;
use axum::extract::{Path, Query, State};
use axum::Json;
use rusqlite::{params, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Map, Value};
use std::collections::BTreeSet;

pub const MAX_SAVE: usize = 256 * 1024;
const CATALOG: &str = include_str!("game_catalog.json");

/// Save fields that are lists of owned items, and the catalog section that prices each.
const SETS: &[(&str, &str)] = &[
    ("unlocked", "heroes"),
    ("ownedCostumes", "costumes"),
    ("ownedBombs", "bombs"),
    ("ownedTables", "tables"),
    ("ownedBacks", "backs"),
    ("ownedVfx", "vfx"),
    ("ownedTitles", "titles"),
    ("ownedFrames", "frames"),
    ("ownedMusic", "music"),
];

/// The shop's item list (ids and prices) for the admin page's pickers.
pub fn catalog_view() -> Value {
    catalog()
}

fn catalog() -> Value {
    serde_json::from_str(CATALOG).unwrap_or(Value::Null)
}

/// What an item costs: `None` if the shop doesn't sell it (so it can't be added).
fn price(cat: &Value, section: &str, id: &str) -> Option<i64> {
    if section == "costumes" {
        // `<hero>_<tier>`: the hero must exist, the tier must be one that hero can wear.
        let (hero, tier) = id.split_once('_')?;
        cat["heroes"].get(hero)?;
        let t = cat["costume_tiers"].get(tier)?;
        if let Some(only) = t["only"].as_str() {
            if only != hero {
                return None;
            }
        } else if hero == "takeda" {
            return None;
        }
        return t["cost"].as_i64();
    }
    cat[section].get(id)?.as_i64()
}

fn set_of(save: &Value, field: &str) -> BTreeSet<String> {
    save[field].as_array().map(|a| a.iter().filter_map(|v| v.as_str().map(String::from)).collect()).unwrap_or_default()
}

fn beacons_of(save: &Value) -> i64 {
    save["beacons"].as_f64().map(|f| f as i64).unwrap_or(0)
}

#[derive(Clone, Copy)]
pub struct Limits {
    pub per_update: i64,
    pub per_day: i64,
    /// The most beacons a first save (a player's existing local progress) can arrive with.
    pub first_save: i64,
}

pub const DEFAULT_LIMITS: Limits = Limits { per_update: 3000, per_day: 20000, first_save: 50000 };

fn limits(c: &rusqlite::Connection) -> rusqlite::Result<Limits> {
    let row: Option<(i64, i64, i64)> = c.query_row("SELECT per_update, per_day, first_save FROM game_limits WHERE id = 1", [], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).optional()?;
    Ok(row.map(|(per_update, per_day, first_save)| Limits { per_update, per_day, first_save }).unwrap_or(DEFAULT_LIMITS))
}

/// What a player's change did, for the log: beacons before and after, and items added.
fn describe(old: &Value, new: &Value) -> Value {
    let mut added = Map::new();
    for (field, _) in SETS {
        let (o, n) = (set_of(old, field), set_of(new, field));
        let a: Vec<&String> = n.difference(&o).collect();
        if !a.is_empty() {
            added.insert((*field).into(), json!(a));
        }
    }
    json!({ "beacons": [beacons_of(old), beacons_of(new)], "added": added })
}

/// Check a player's new save against the stored one. Returns the beacons earned (for the daily cap), or a reason.
pub fn check_change(cat: &Value, old: &Value, new: &Value, lim: Limits, first: bool, earned_today: i64) -> Result<i64, String> {
    let nb = new["beacons"].as_f64().ok_or("beacons must be a number")?;
    if !(0.0..=1e9).contains(&nb) || nb.fract() != 0.0 {
        return Err("beacons must be a whole number between 0 and 1,000,000,000".into());
    }
    let mut spent = 0;
    for (field, section) in SETS {
        let (o, n) = (set_of(old, field), set_of(new, field));
        if let Some(gone) = o.difference(&n).next() {
            return Err(format!("{gone} can't be taken away"));
        }
        for id in n.difference(&o) {
            spent += price(cat, section, id).ok_or_else(|| format!("{id} isn't sold in the shop"))?;
        }
    }
    let earned = nb as i64 - (beacons_of(old) - spent);
    if earned <= 0 {
        return Ok(0);
    }
    if first {
        if earned > lim.first_save {
            return Err(format!("A first save can bring at most {} beacons; ask the server's admin to set your balance", lim.first_save));
        }
    } else {
        if earned > lim.per_update {
            return Err(format!("Too many beacons earned in one update ({earned}, the limit is {})", lim.per_update));
        }
        if earned_today + earned > lim.per_day {
            return Err(format!("The daily limit of {} beacons earned has been reached", lim.per_day));
        }
    }
    Ok(earned)
}

fn day() -> i64 {
    now() / 86400
}

fn stored(c: &rusqlite::Connection, account: i64) -> rusqlite::Result<Option<(Value, i64)>> {
    Ok(c.query_row("SELECT data, version FROM game_saves WHERE account = ?1", [account], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?))).optional()?.map(|(d, v)| (serde_json::from_str(&d).unwrap_or(Value::Null), v)))
}

fn log(c: &rusqlite::Connection, account: i64, actor: i64, kind: &str, old: &Value, new: &Value, note: &str) -> rusqlite::Result<()> {
    c.execute(
        "INSERT INTO game_log (account, actor, at, kind, old, new, note) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![account, actor, now(), kind, old.to_string(), new.to_string(), note],
    )?;
    Ok(())
}

/// `GET /v1/me/games` (signed in): your save and its version (`{ "version": 0, "data": null }` if you have none yet).
pub async fn get(State(app): State<Shared>, me: Auth) -> ApiResult<Json<Value>> {
    let row = app.db.with(|c| stored(c, me.account))?;
    Ok(Json(match row {
        Some((data, version)) => json!({ "version": version, "data": data }),
        None => json!({ "version": 0, "data": null }),
    }))
}

#[derive(Deserialize)]
pub struct PutQuery {
    /// The version this save was made from (0 for a first save). A different stored version means someone else
    /// (another device, or an admin) changed it: the answer is 409 with the stored save, to merge.
    base: i64,
}

/// `PUT /v1/me/games?base=<version>` (signed in; body is the JSON save).
pub async fn put(State(app): State<Shared>, me: Auth, Query(q): Query<PutQuery>, body: Bytes) -> ApiResult<Json<Value>> {
    if body.is_empty() || body.len() > MAX_SAVE {
        return Err(ApiError::bad("A save can be at most 256 KiB"));
    }
    let new: Value = serde_json::from_slice(&body).map_err(|_| ApiError::bad("The save isn't valid JSON"))?;
    if !new.is_object() {
        return Err(ApiError::bad("The save must be a JSON object"));
    }
    if !app.limits.allow(&format!("gamesave:{}", me.account), 120, std::time::Duration::from_secs(600)) {
        return Err(ApiError(axum::http::StatusCode::TOO_MANY_REQUESTS, "Saving too often; try again in a few minutes".into()));
    }
    let cat = catalog();
    let out = app.db.with(|c| {
        let tx = c.transaction()?;
        let cur = stored(&tx, me.account)?;
        let version = cur.as_ref().map(|x| x.1).unwrap_or(0);
        if q.base != version {
            return Ok(Err((version, cur.map(|x| x.0))));
        }
        let first = cur.is_none();
        let old = cur.map(|x| x.0).unwrap_or_else(|| json!({ "beacons": 0 }));
        let lim = limits(&tx)?;
        let today: i64 = tx.query_row("SELECT COALESCE(SUM(amount), 0) FROM game_earned WHERE account = ?1 AND day = ?2", params![me.account, day()], |r| r.get(0))?;
        let earned = match check_change(&cat, &old, &new, lim, first, today) {
            Ok(e) => e,
            Err(why) => return Ok(Ok(Err(why))),
        };
        if earned > 0 {
            tx.execute("INSERT INTO game_earned (account, day, amount) VALUES (?1, ?2, ?3) ON CONFLICT(account, day) DO UPDATE SET amount = amount + excluded.amount", params![me.account, day(), earned])?;
        }
        let change = describe(&old, &new);
        if first || change["beacons"][0] != change["beacons"][1] || !change["added"].as_object().is_none_or(|m| m.is_empty()) {
            log(&tx, me.account, me.account, if first { "first save" } else { "save" }, &old, &json!(change), "")?;
        }
        tx.execute(
            "INSERT INTO game_saves (account, data, version, updated) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(account) DO UPDATE SET data = excluded.data, version = excluded.version, updated = excluded.updated",
            params![me.account, new.to_string(), version + 1, now()],
        )?;
        tx.commit()?;
        Ok(Ok(Ok::<i64, String>(version + 1)))
    })?;
    match out {
        Ok(Ok(version)) => Ok(Json(json!({ "ok": true, "version": version }))),
        Ok(Err(why)) => Err(ApiError::bad(why)),
        // 409: someone else changed it; the stored save comes back so the app can merge.
        Err((version, data)) => Err(ApiError::conflict(json!({ "version": version, "data": data }).to_string())),
    }
}

fn admin_only(me: &Auth) -> ApiResult<()> {
    if me.server_admin {
        Ok(())
    } else {
        Err(ApiError::forbidden("Only server admins can do this"))
    }
}

fn account_of(c: &rusqlite::Connection, username: &str) -> rusqlite::Result<Option<i64>> {
    c.query_row("SELECT id FROM accounts WHERE username = ?1", [username.to_ascii_lowercase()], |r| r.get(0)).optional()
}

/// `GET /v1/server/games/{username}` (admin): that player's save, its version and their recent log.
pub async fn admin_get(State(app): State<Shared>, me: Auth, Path(user): Path<String>) -> ApiResult<Json<Value>> {
    admin_only(&me)?;
    Ok(Json(view(&app, &user)?))
}

/// The save, version and log of a player (shared by the signed-in admin API and the admin page).
pub fn view(app: &Shared, user: &str) -> ApiResult<Value> {
    let v = app.db.with(|c| {
        let Some(account) = account_of(c, user)? else { return Ok(Err(ApiError::not_found("No such user"))) };
        let save = stored(c, account)?;
        let mut stmt = c.prepare("SELECT l.id, l.at, l.kind, l.note, l.undone, a.username, l.old, l.new FROM game_log l LEFT JOIN accounts a ON a.id = l.actor WHERE l.account = ?1 ORDER BY l.id DESC LIMIT 50")?;
        let log: Vec<Value> = stmt
            .query_map([account], |r| {
                Ok(json!({ "id": r.get::<_, i64>(0)?, "at": r.get::<_, i64>(1)?, "kind": r.get::<_, String>(2)?, "note": r.get::<_, String>(3)?, "undone": r.get::<_, i64>(4)? != 0, "by": r.get::<_, Option<String>>(5)?, "change": serde_json::from_str::<Value>(&r.get::<_, String>(7)?).unwrap_or(Value::Null) }))
            })?
            .collect::<Result<_, _>>()?;
        Ok(Ok(json!({ "version": save.as_ref().map(|s| s.1).unwrap_or(0), "data": save.map(|s| s.0), "log": log })))
    })??;
    Ok(v)
}

#[derive(Deserialize)]
pub struct AdminEdit {
    /// New balance (leave out to keep it).
    pub beacons: Option<i64>,
    /// Items to give, per save field, e.g. `{ "unlocked": ["volt"] }`.
    #[serde(default)]
    pub add: Map<String, Value>,
    /// Items to take away.
    #[serde(default)]
    pub remove: Map<String, Value>,
    #[serde(default)]
    pub note: String,
}

/// `POST /v1/server/games/{username}` (admin): edit a player's beacons and items. Logged with the old save; undoable.
pub async fn admin_edit(State(app): State<Shared>, me: Auth, Path(user): Path<String>, Json(r): Json<AdminEdit>) -> ApiResult<Json<Value>> {
    admin_only(&me)?;
    Ok(Json(apply_edit(&app, me.account, &user, r)?))
}

/// Edit a player's save as `actor` (an account id, or 0 for the admin page).
pub fn apply_edit(app: &Shared, actor: i64, user: &str, r: AdminEdit) -> ApiResult<Value> {
    if r.note.len() > 300 {
        return Err(ApiError::bad("The note can be at most 300 characters"));
    }
    if r.beacons.is_some_and(|b| !(0..=1_000_000_000).contains(&b)) {
        return Err(ApiError::bad("Beacons must be between 0 and 1,000,000,000"));
    }
    let cat = catalog();
    let id = app.db.with(|c| {
        let tx = c.transaction()?;
        let Some(account) = account_of(&tx, user)? else { return Ok(Err(ApiError::not_found("No such user"))) };
        let (mut data, version) = stored(&tx, account)?.unwrap_or_else(|| (json!({ "beacons": 0 }), 0));
        let old = data.clone();
        if let Some(b) = r.beacons {
            data["beacons"] = json!(b);
        }
        for (field, section) in SETS {
            let mut set = set_of(&data, field);
            for (mode, list) in [("add", r.add.get(*field)), ("remove", r.remove.get(*field))] {
                for item in list.and_then(|v| v.as_array()).into_iter().flatten().filter_map(|v| v.as_str()) {
                    if mode == "add" {
                        if price(&cat, section, item).is_none() {
                            return Ok(Err(ApiError::bad(format!("{item} isn't an item in {field}"))));
                        }
                        set.insert(item.to_string());
                    } else {
                        set.remove(item);
                    }
                }
            }
            if r.add.contains_key(*field) || r.remove.contains_key(*field) {
                data[*field] = json!(set);
            }
        }
        for key in r.add.keys().chain(r.remove.keys()) {
            if !SETS.iter().any(|(f, _)| f == key) {
                return Ok(Err(ApiError::bad(format!("{key} isn't a list of items"))));
            }
        }
        log(&tx, account, actor, "admin edit", &old, &describe(&old, &data), &r.note)?;
        // The log keeps the full old save in `old` so the edit can be undone.
        tx.execute(
            "INSERT INTO game_saves (account, data, version, updated) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(account) DO UPDATE SET data = excluded.data, version = excluded.version, updated = excluded.updated",
            params![account, data.to_string(), version + 1, now()],
        )?;
        let id: i64 = tx.query_row("SELECT MAX(id) FROM game_log", [], |r| r.get(0))?;
        tx.commit()?;
        Ok(Ok(id))
    })??;
    Ok(json!({ "ok": true, "log_id": id }))
}

#[derive(Deserialize)]
pub struct Undo {
    log_id: i64,
}

/// `POST /v1/server/games/{username}/undo` `{ log_id }` (admin): put the save back as it was before that admin edit.
/// Only the newest change to the save can be undone, so later play isn't thrown away by accident.
pub async fn admin_undo(State(app): State<Shared>, me: Auth, Path(user): Path<String>, Json(r): Json<Undo>) -> ApiResult<Json<Value>> {
    admin_only(&me)?;
    apply_undo(&app, me.account, &user, r.log_id)?;
    Ok(Json(json!({ "ok": true })))
}

/// Undo the newest admin edit of a player's save, as `actor` (0 for the admin page).
pub fn apply_undo(app: &Shared, actor: i64, user: &str, log_id: i64) -> ApiResult<()> {
    app.db.with(|c| {
        let tx = c.transaction()?;
        let Some(account) = account_of(&tx, user)? else { return Ok(Err(ApiError::not_found("No such user"))) };
        let row: Option<(String, String, i64)> = tx.query_row("SELECT kind, old, undone FROM game_log WHERE id = ?1 AND account = ?2", params![log_id, account], |x| Ok((x.get(0)?, x.get(1)?, x.get(2)?))).optional()?;
        let Some((kind, old, undone)) = row else { return Ok(Err(ApiError::not_found("No such log entry"))) };
        if kind != "admin edit" || undone != 0 {
            return Ok(Err(ApiError::bad("Only an admin edit that hasn't been undone can be undone")));
        }
        let newest: i64 = tx.query_row("SELECT MAX(id) FROM game_log WHERE account = ?1", [account], |x| x.get(0))?;
        if newest != log_id {
            return Ok(Err(ApiError::conflict("The player's save has changed since that edit; undo only works on the latest change")));
        }
        let version = stored(&tx, account)?.map(|s| s.1).unwrap_or(0);
        let (cur, _) = stored(&tx, account)?.unwrap_or((Value::Null, 0));
        let restored: Value = serde_json::from_str(&old).unwrap_or(Value::Null);
        tx.execute("UPDATE game_saves SET data = ?1, version = ?2, updated = ?3 WHERE account = ?4", params![restored.to_string(), version + 1, now(), account])?;
        tx.execute("UPDATE game_log SET undone = 1 WHERE id = ?1", [log_id])?;
        log(&tx, account, actor, "undo", &cur, &describe(&cur, &restored), &format!("undid edit {}", log_id))?;
        tx.commit()?;
        Ok(Ok(()))
    })??;
    Ok(())
}

/// `GET /v1/server/game-limits` (admin).
pub async fn limits_get(State(app): State<Shared>, me: Auth) -> ApiResult<Json<Value>> {
    admin_only(&me)?;
    Ok(Json(limits_view(&app)?))
}

pub fn limits_view(app: &Shared) -> ApiResult<Value> {
    let l = app.db.with(|c| limits(c))?;
    Ok(json!({ "per_update": l.per_update, "per_day": l.per_day, "first_save": l.first_save }))
}

#[derive(Deserialize)]
pub struct LimitsPut {
    pub per_update: i64,
    pub per_day: i64,
    pub first_save: i64,
}

/// `PUT /v1/server/game-limits` (admin): how many beacons a player can earn per update and per day, and how many a
/// first save (existing local progress) can arrive with.
pub async fn limits_put(State(app): State<Shared>, me: Auth, Json(r): Json<LimitsPut>) -> ApiResult<Json<Value>> {
    admin_only(&me)?;
    set_limits(&app, r)?;
    Ok(Json(json!({ "ok": true })))
}

pub fn set_limits(app: &Shared, r: LimitsPut) -> ApiResult<()> {
    for v in [r.per_update, r.per_day, r.first_save] {
        if !(0..=1_000_000_000).contains(&v) {
            return Err(ApiError::bad("Limits must be between 0 and 1,000,000,000"));
        }
    }
    app.db.with(|c| c.execute("INSERT INTO game_limits (id, per_update, per_day, first_save) VALUES (1, ?1, ?2, ?3) ON CONFLICT(id) DO UPDATE SET per_update = excluded.per_update, per_day = excluded.per_day, first_save = excluded.first_save", params![r.per_update, r.per_day, r.first_save]))?;
    Ok(())
}
