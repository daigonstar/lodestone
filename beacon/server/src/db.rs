//! The server's database (SQLite). Message bodies are MLS ciphertext the server can't read; secrets the server
//! hands out (session tokens, invite and setup codes) are stored only as SHA-256 hashes.

use crate::util::{hash, new_code};
use rusqlite::Connection;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

/// Current database schema version, stored in SQLite's `PRAGMA user_version`.
/// Bump this whenever adding a migration step in `migrate()`.
pub const SCHEMA_VERSION: u32 = 3;

/// Maximum number of automatic pre-migration backups to keep in `<data>/backups/`.
const MAX_BACKUPS: usize = 10;

pub struct Db(Mutex<Connection>);

const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    server_admin INTEGER NOT NULL DEFAULT 0,
    created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS devices (
    key TEXT PRIMARY KEY,
    account INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS challenges (
    nonce TEXT PRIMARY KEY,
    device_key TEXT NOT NULL,
    expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    device_key TEXT NOT NULL REFERENCES devices(key) ON DELETE CASCADE,
    expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS setup (code_hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS communities (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    owner INTEGER NOT NULL REFERENCES accounts(id),
    created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS members (
    community TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
    account INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    joined INTEGER NOT NULL,
    PRIMARY KEY (community, account)
);
CREATE TABLE IF NOT EXISTS roles (
    community TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '',
    position INTEGER NOT NULL DEFAULT 0,
    permissions TEXT NOT NULL DEFAULT '{}',
    PRIMARY KEY (community, name)
);
CREATE TABLE IF NOT EXISTS bans (
    community TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
    account INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    PRIMARY KEY (community, account)
);
CREATE TABLE IF NOT EXISTS channels (
    id TEXT PRIMARY KEY,
    community TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    epoch INTEGER NOT NULL DEFAULT 0,
    next_seq INTEGER NOT NULL DEFAULT 1,
    created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    community TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS channel_access (
    channel TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
    account INTEGER NOT NULL,
    PRIMARY KEY (channel, account)
);
CREATE TABLE IF NOT EXISTS invites (
    code_hash TEXT PRIMARY KEY,
    community TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
    created_by INTEGER NOT NULL REFERENCES accounts(id),
    uses INTEGER NOT NULL DEFAULT 0,
    max_uses INTEGER NOT NULL,
    expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS keypackages (
    id INTEGER PRIMARY KEY,
    device_key TEXT NOT NULL REFERENCES devices(key) ON DELETE CASCADE,
    body BLOB NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
    channel TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
    seq INTEGER NOT NULL,
    kind TEXT NOT NULL,
    epoch INTEGER NOT NULL,
    sender TEXT NOT NULL,
    body BLOB NOT NULL,
    sent_at INTEGER NOT NULL,
    PRIMARY KEY (channel, seq)
);
CREATE TABLE IF NOT EXISTS blobs (
    id TEXT PRIMARY KEY,
    community TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
    channel TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
    uploader INTEGER NOT NULL REFERENCES accounts(id),
    size INTEGER NOT NULL,
    created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS pairings (
    code_hash TEXT PRIMARY KEY,
    account INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    expires INTEGER NOT NULL,
    device_key TEXT
);
CREATE TABLE IF NOT EXISTS pairing_blobs (
    device_key TEXT PRIMARY KEY REFERENCES devices(key) ON DELETE CASCADE,
    blob TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS game_saves (
    account INTEGER PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    data TEXT NOT NULL,
    version INTEGER NOT NULL,
    updated INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS game_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    actor INTEGER NOT NULL,
    at INTEGER NOT NULL,
    kind TEXT NOT NULL,
    old TEXT NOT NULL,
    new TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    undone INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS game_log_account ON game_log(account, id);
CREATE TABLE IF NOT EXISTS game_earned (
    account INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    day INTEGER NOT NULL,
    amount INTEGER NOT NULL,
    PRIMARY KEY (account, day)
);
CREATE TABLE IF NOT EXISTS game_limits (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    per_update INTEGER NOT NULL,
    per_day INTEGER NOT NULL,
    first_save INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS pairing_history (
    device_key TEXT PRIMARY KEY,
    account INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    data BLOB NOT NULL,
    expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS recover_challenges (
    nonce TEXT PRIMARY KEY,
    identity_key TEXT NOT NULL,
    expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS welcomes (
    id INTEGER PRIMARY KEY,
    device_key TEXT NOT NULL REFERENCES devices(key) ON DELETE CASCADE,
    channel TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
    body BLOB NOT NULL,
    created INTEGER NOT NULL
);
-- Each channel's latest MLS GroupInfo: public, signed by a member, so new members can let themselves in
-- (an MLS external commit) without anyone online. It holds no keys that can read messages.
CREATE TABLE IF NOT EXISTS group_infos (
    channel TEXT PRIMARY KEY REFERENCES channels(id) ON DELETE CASCADE,
    epoch INTEGER NOT NULL,
    body BLOB NOT NULL
);
CREATE TABLE IF NOT EXISTS server_settings (
    k TEXT PRIMARY KEY,
    v TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS call_sessions (
    id INTEGER PRIMARY KEY,
    account INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    community TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
    channel TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
    device_key TEXT NOT NULL,
    joined_at INTEGER NOT NULL,
    left_at INTEGER,
    duration_secs INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS call_sessions_account ON call_sessions(account);
CREATE INDEX IF NOT EXISTS call_sessions_open ON call_sessions(device_key, channel) WHERE left_at IS NULL;
CREATE TABLE IF NOT EXISTS admin_sessions (
    token_hash TEXT PRIMARY KEY,
    created INTEGER NOT NULL,
    expires INTEGER NOT NULL,
    label TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS brn_nodes (
    node_id TEXT PRIMARY KEY,
    public_key TEXT NOT NULL UNIQUE,
    url TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'node',
    status TEXT NOT NULL DEFAULT 'healthy',
    is_tls INTEGER NOT NULL DEFAULT 1,
    last_seen INTEGER NOT NULL DEFAULT 0,
    last_seq INTEGER NOT NULL DEFAULT 0,
    latency_ms INTEGER NOT NULL DEFAULT 0,
    version TEXT NOT NULL DEFAULT '',
    joined_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS brn_oplog (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    ts INTEGER NOT NULL,
    origin_node TEXT NOT NULL,
    op_type TEXT NOT NULL,
    payload TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS brn_commands (
    id TEXT PRIMARY KEY,
    target_node TEXT NOT NULL,
    command TEXT NOT NULL,
    payload TEXT NOT NULL DEFAULT '{}',
    issued_by TEXT NOT NULL,
    issued_at INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    acked_at INTEGER
);
CREATE TABLE IF NOT EXISTS bots (
    id TEXT PRIMARY KEY,
    account_id INTEGER NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    character TEXT NOT NULL DEFAULT 'custom',
    color TEXT NOT NULL DEFAULT '#7c5cff',
    system_prompt TEXT NOT NULL DEFAULT '',
    model TEXT NOT NULL DEFAULT '',
    trigger_mode TEXT NOT NULL DEFAULT 'mention',
    trigger_prefix TEXT NOT NULL DEFAULT '!',
    tldr_enabled INTEGER NOT NULL DEFAULT 1,
    max_tokens INTEGER NOT NULL DEFAULT 300,
    cooldown_secs INTEGER NOT NULL DEFAULT 10,
    enabled INTEGER NOT NULL DEFAULT 1,
    created INTEGER NOT NULL,
    updated INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS bot_communities (
    bot_id TEXT NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
    community TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
    channel_mode TEXT NOT NULL DEFAULT 'allow',
    added_at INTEGER NOT NULL,
    PRIMARY KEY (bot_id, community)
);
CREATE TABLE IF NOT EXISTS bot_channels (
    bot_id TEXT NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
    community TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
    channel TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
    PRIMARY KEY (bot_id, community, channel)
);
";

/// Columns added after the first release of the schema, added in place to existing databases.
const ADDED: &[(&str, &str, &str)] = &[
    ("communities", "description", "TEXT NOT NULL DEFAULT ''"),
    ("communities", "icon", "BLOB"),
    ("communities", "icon_type", "TEXT"),
    ("communities", "banner", "BLOB"),
    ("communities", "banner_type", "TEXT"),
    ("channels", "topic", "TEXT NOT NULL DEFAULT ''"),
    ("channels", "position", "INTEGER NOT NULL DEFAULT 0"),
    ("accounts", "status", "TEXT NOT NULL DEFAULT 'online'"),
    ("accounts", "status_text", "TEXT NOT NULL DEFAULT ''"),
    ("channels", "kind", "TEXT NOT NULL DEFAULT 'text'"),
    ("accounts", "identity_key", "TEXT"),
    ("channels", "category", "TEXT"),
    ("channels", "parent", "TEXT"),
    ("channels", "post_rule", "TEXT NOT NULL DEFAULT 'everyone'"),
    ("channels", "private", "INTEGER NOT NULL DEFAULT 0"),
    ("channels", "share_history", "INTEGER NOT NULL DEFAULT 0"),
];

/// Columns added in schema version 2.
const ADDED_V2: &[(&str, &str, &str)] = &[
    ("communities", "quota_mb", "INTEGER"),
    ("communities", "max_file_mb", "INTEGER"),
];

fn db_err(msg: impl Into<String>) -> rusqlite::Error {
    rusqlite::Error::SqliteFailure(
        rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_ABORT),
        Some(msg.into()),
    )
}

fn restrict_permissions(path: &Path, mode: u32) {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(path, std::fs::Permissions::from_mode(mode));
    }
    #[cfg(not(unix))]
    let _ = (path, mode);
}

fn migrate(c: &Connection, from_version: u32) -> rusqlite::Result<()> {
    if from_version < 1 {
        for (table, column, kind) in ADDED {
            let has: bool = c
                .prepare(&format!("SELECT 1 FROM pragma_table_info('{table}') WHERE name = ?1"))?
                .exists([column])?;
            if !has {
                c.execute_batch(&format!("ALTER TABLE {table} ADD COLUMN {column} {kind}"))?;
            }
        }
        // One account per identity on a server (an identity can still use a different username on each server).
        c.execute_batch("CREATE UNIQUE INDEX IF NOT EXISTS accounts_identity ON accounts(identity_key) WHERE identity_key IS NOT NULL")?;
    }
    if from_version < 2 {
        for (table, column, kind) in ADDED_V2 {
            let has: bool = c
                .prepare(&format!("SELECT 1 FROM pragma_table_info('{table}') WHERE name = ?1"))?
                .exists([column])?;
            if !has {
                c.execute_batch(&format!("ALTER TABLE {table} ADD COLUMN {column} {kind}"))?;
            }
        }
        // Existing servers that already have accounts are automatically treated as OG servers.
        let accounts: i64 = c.query_row("SELECT COUNT(*) FROM accounts", [], |r| r.get(0))?;
        if accounts > 0 {
            c.execute("INSERT OR IGNORE INTO server_settings (k, v) VALUES ('brn_mode', 'og')", [])?;
        }
    }
    Ok(())
}

fn apply_migrations(c: &mut Connection, from_version: u32) -> rusqlite::Result<()> {
    let tx = c.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    tx.execute_batch(SCHEMA)?;
    migrate(&tx, from_version)?;
    tx.pragma_update(None, "user_version", SCHEMA_VERSION)?;
    tx.commit()
}

fn backup_before_migration(c: &Connection, db_path: &Path, from_version: u32) -> rusqlite::Result<PathBuf> {
    // Flush any pending WAL frames so the backup captures the latest committed state.
    let _ = c.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");

    let parent = db_path.parent().filter(|p| !p.as_os_str().is_empty()).unwrap_or_else(|| Path::new("."));
    let backup_dir = parent.join("backups");
    std::fs::create_dir_all(&backup_dir).map_err(|e| db_err(format!("can't create backup folder {}: {e}", backup_dir.display())))?;
    restrict_permissions(&backup_dir, 0o700);

    let file_name = db_path.file_name().and_then(|n| n.to_str()).unwrap_or("beacon.db");
    let ts = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let mut backup_path = backup_dir.join(format!("{file_name}.pre-v{SCHEMA_VERSION}-{ts}.bak"));
    let mut suffix = 1u32;
    while backup_path.exists() {
        backup_path = backup_dir.join(format!("{file_name}.pre-v{SCHEMA_VERSION}-{ts}-{suffix}.bak"));
        suffix += 1;
    }

    let target = backup_path.to_str().ok_or_else(|| db_err("backup path is not valid UTF-8"))?;
    c.execute("VACUUM INTO ?1", [target])?;
    restrict_permissions(&backup_path, 0o600);
    prune_backups(&backup_dir, file_name);
    println!("Lodestone Beacon: backed up database (schema v{from_version}) to {}", backup_path.display());
    Ok(backup_path)
}

fn prune_backups(backup_dir: &Path, file_name: &str) {
    let prefix = format!("{file_name}.pre-");
    let Ok(entries) = std::fs::read_dir(backup_dir) else { return };
    let mut files: Vec<(SystemTime, PathBuf)> = entries
        .filter_map(|e| e.ok())
        .filter_map(|e| {
            let name = e.file_name();
            let name_str = name.to_str()?;
            if !name_str.starts_with(&prefix) || !name_str.ends_with(".bak") {
                return None;
            }
            let modified = e.metadata().ok()?.modified().unwrap_or(UNIX_EPOCH);
            Some((modified, e.path()))
        })
        .collect();
    if files.len() <= MAX_BACKUPS {
        return;
    }
    files.sort_by_key(|(t, _)| *t);
    let excess = files.len() - MAX_BACKUPS;
    for (_, path) in files.into_iter().take(excess) {
        let _ = std::fs::remove_file(path);
    }
}

/// Remove rows that point at an account without `ON DELETE CASCADE` (invites it made and files it
/// uploaded), so that deleting the account doesn't fail with a foreign key error. Uploaded files'
/// bytes on disk are removed by the blob sweep.
pub fn release_account_refs(c: &Connection, account: i64) -> rusqlite::Result<()> {
    c.execute("DELETE FROM invites WHERE created_by = ?1", [account])?;
    c.execute("DELETE FROM blobs WHERE uploader = ?1", [account])?;
    Ok(())
}

impl Db {
    pub fn open(path: &Path) -> rusqlite::Result<Self> {
        let is_existing = path.exists() && path.metadata().map(|m| m.len() > 0).unwrap_or(false);
        let mut c = Connection::open(path)?;
        c.execute_batch("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;")?;

        let current_version: u32 = c.query_row("PRAGMA user_version", [], |r| r.get(0))?;
        if current_version > SCHEMA_VERSION {
            return Err(db_err(format!(
                "database schema version {current_version} is newer than this server supports ({SCHEMA_VERSION}); refusing to start to protect data"
            )));
        }

        if current_version < SCHEMA_VERSION {
            if is_existing {
                backup_before_migration(&c, path, current_version)?;
            }
            c.execute_batch("PRAGMA journal_mode = WAL;")?;
            apply_migrations(&mut c, current_version)?;
        } else {
            c.execute_batch("PRAGMA journal_mode = WAL;")?;
        }

        let check: String = c.query_row("PRAGMA quick_check(1)", [], |r| r.get(0))?;
        if check != "ok" {
            return Err(db_err(format!("database integrity check failed: {check}")));
        }

        // The database holds account metadata: keep it readable only by the server's user.
        // SQLite's write-ahead log and shared-memory files hold recent rows too.
        restrict_permissions(path, 0o600);
        for suffix in ["-wal", "-shm"] {
            let mut side = path.as_os_str().to_owned();
            side.push(suffix);
            restrict_permissions(Path::new(&side), 0o600);
        }
        Ok(Self(Mutex::new(c)))
    }

    #[cfg(test)]
    pub fn memory() -> Self {
        let mut c = Connection::open_in_memory().unwrap();
        c.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
        apply_migrations(&mut c, 0).unwrap();
        Self(Mutex::new(c))
    }

    /// Flush the SQLite WAL into the main database file (called on graceful shutdown).
    pub fn checkpoint(&self) -> rusqlite::Result<()> {
        self.with(|c| c.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);"))
    }

    /// Run something with the connection (kept short: one lock for the whole server).
    pub fn with<T>(&self, f: impl FnOnce(&mut Connection) -> rusqlite::Result<T>) -> rusqlite::Result<T> {
        f(&mut self.0.lock().unwrap())
    }

    /// On a server with no accounts, make a one-time setup code for the first (admin) account.
    /// Returns it only when it was just made; afterwards only its hash exists.
    /// Returns `None` if the server has already been claimed as a BRN node.
    pub fn setup_code_if_new(&self) -> rusqlite::Result<Option<String>> {
        self.with(|c| {
            use rusqlite::OptionalExtension;
            let mode: Option<String> = c
                .query_row("SELECT v FROM server_settings WHERE k = 'brn_mode'", [], |r| r.get(0))
                .optional()?;
            if mode.as_deref() == Some("node") {
                return Ok(None);
            }
            let accounts: i64 = c.query_row("SELECT COUNT(*) FROM accounts", [], |r| r.get(0))?;
            if accounts > 0 {
                return Ok(None);
            }
            // A restart before anyone registered makes a new code (the old one is forgotten).
            c.execute("DELETE FROM setup", [])?;
            let code = new_code();
            c.execute("INSERT INTO setup (code_hash) VALUES (?1)", [hash(&code)])?;
            Ok(Some(code))
        })
    }

    /// Read a key from `server_settings`.
    pub fn get_setting(&self, key: &str) -> rusqlite::Result<Option<String>> {
        use rusqlite::OptionalExtension;
        self.with(|c| c.query_row("SELECT v FROM server_settings WHERE k = ?1", [key], |r| r.get(0)).optional())
    }

    /// Write a key to `server_settings`.
    pub fn set_setting(&self, key: &str, value: &str) -> rusqlite::Result<()> {
        self.with(|c| {
            c.execute(
                "INSERT INTO server_settings (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = excluded.v",
                rusqlite::params![key, value],
            )?;
            Ok(())
        })
    }

    /// Delete a key from `server_settings`.
    pub fn delete_setting(&self, key: &str) -> rusqlite::Result<()> {
        self.with(|c| {
            c.execute("DELETE FROM server_settings WHERE k = ?1", [key])?;
            Ok(())
        })
    }

    /// Close any voice call sessions left open by an ungraceful shutdown.
    pub fn close_stale_call_sessions(&self, now_ts: i64) -> rusqlite::Result<()> {
        self.with(|c| {
            c.execute(
                "UPDATE call_sessions SET left_at = ?1, duration_secs = MAX(0, ?1 - joined_at) WHERE left_at IS NULL",
                [now_ts],
            )?;
            Ok(())
        })
    }
}

#[cfg(test)]
mod release_refs_tests {
    use super::*;

    #[test]
    fn account_with_invites_and_uploads_can_be_deleted() {
        let db = Db::memory();
        db.with(|c| {
            c.execute_batch(
                "INSERT INTO accounts (id, username, created) VALUES (1, 'owner', 0), (2, 'bot', 0);
                 INSERT INTO communities (id, name, owner, created) VALUES ('c', 'C', 1, 0);
                 INSERT INTO channels (id, community, name, created) VALUES ('ch', 'c', 'general', 0);
                 INSERT INTO invites (code_hash, community, created_by, max_uses, expires) VALUES ('h', 'c', 2, 1, 0);
                 INSERT INTO blobs (id, community, channel, uploader, size, created) VALUES ('b', 'c', 'ch', 2, 1, 0);",
            )?;
            assert!(c.execute("DELETE FROM accounts WHERE id = 2", []).is_err());
            release_account_refs(c, 2)?;
            assert_eq!(c.execute("DELETE FROM accounts WHERE id = 2", [])?, 1);
            Ok(())
        })
        .unwrap();
    }
}
