//! Runtime server-wide settings stored in SQLite (`server_settings['cfg.runtime']`), seeded from
//! startup environment variables. Changes take effect immediately without restarting the server and
//! can be replicated across Beacon Relay Network (BRN) nodes.

use crate::db::Db;
use crate::util::{ApiError, ApiResult};
use crate::Config;
use serde::{Deserialize, Serialize};
use std::sync::RwLock;

pub const RUNTIME_KEY: &str = "cfg.runtime";

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct RuntimeSettings {
    /// Human-readable server name shown in the Admin UI and discovery metadata.
    pub server_name: String,
    /// Optional server-wide notice / message of the day.
    pub server_motd: String,
    /// When true, the server is draining/in maintenance mode (refuses new writes/joins).
    pub maintenance_mode: bool,
    /// Only server admins may create new communities.
    pub admin_only_communities: bool,
    /// Largest encrypted attachment allowed (MiB, 1..=500).
    pub max_file_mb: u64,
    /// Default attachment storage quota per community (MiB, 10..=1_048_576).
    pub community_quota_mb: u64,
    /// Largest encrypted message body allowed (KiB, 4..=512).
    pub max_message_body_kb: u64,
    /// Sliding-window message rate limit per device per minute (5..=600).
    pub messages_per_minute: usize,
    /// Sliding-window attachment upload rate limit per device per minute (1..=300).
    pub uploads_per_minute: usize,
    /// Maximum registered devices per account (1..=50).
    pub max_devices_per_account: i64,
    /// Session token lifetime in days (1..=365).
    pub session_days: i64,
    /// Sign-in / recovery challenge lifetime in seconds (30..=600).
    pub challenge_secs: i64,
    /// Device pairing code lifetime in minutes (1..=60).
    pub pairing_minutes: i64,
    /// Maximum channels per community (1..=1000).
    pub max_channels_per_community: i64,
    /// Maximum categories per community (1..=200).
    pub max_categories_per_community: i64,
    /// Maximum custom roles per community (1..=100).
    pub max_roles_per_community: i64,
    /// Maximum uses allowed when creating an invite (1..=10000).
    pub max_invite_uses: i64,
    /// Maximum invite lifetime in days (1..=365).
    pub max_invite_days: i64,
    /// Master switch for voice/video calls (requires `BEACON_MEDIA_ADDR` to be configured).
    pub voice_enabled: bool,
    /// Maximum simultaneous participants in a voice channel (2..=16).
    pub max_voice_participants: usize,
    /// BRN Deputy selection: `"auto"` (OG nominates healthiest node) or a specific `node_id`.
    pub brn_deputy_mode: String,
    /// BRN heartbeat interval in seconds (2..=60).
    pub brn_heartbeat_secs: u64,
    /// Consecutive missed heartbeats before Deputy assumes orchestration (2..=20).
    pub brn_failover_misses: u32,
    /// Automatically push newly uploaded encrypted blobs to peer BRN nodes.
    pub brn_replicate_blobs: bool,
    /// Allow claiming BRN nodes over plain IP/HTTP (Cloudflare Tunnel HTTPS is strongly recommended).
    pub brn_allow_insecure_ip: bool,
}

impl Default for RuntimeSettings {
    fn default() -> Self {
        Self {
            server_name: "Lodestone Beacon".into(),
            server_motd: String::new(),
            maintenance_mode: false,
            admin_only_communities: false,
            max_file_mb: 10,
            community_quota_mb: 2048,
            max_message_body_kb: 64,
            messages_per_minute: 60,
            uploads_per_minute: 30,
            max_devices_per_account: 10,
            session_days: 30,
            challenge_secs: 120,
            pairing_minutes: 10,
            max_channels_per_community: 200,
            max_categories_per_community: 50,
            max_roles_per_community: 30,
            max_invite_uses: 100,
            max_invite_days: 30,
            voice_enabled: true,
            max_voice_participants: 16,
            brn_deputy_mode: "auto".into(),
            brn_heartbeat_secs: 5,
            brn_failover_misses: 3,
            brn_replicate_blobs: true,
            brn_allow_insecure_ip: true,
        }
    }
}

impl RuntimeSettings {
    /// Seed defaults from the startup `Config` (which reads environment variables).
    pub fn from_config(cfg: &Config) -> Self {
        Self {
            admin_only_communities: cfg.admin_only_communities,
            max_file_mb: (cfg.max_file / (1024 * 1024)).clamp(1, 500),
            community_quota_mb: (cfg.community_quota / (1024 * 1024)).clamp(10, 1_048_576),
            ..Self::default()
        }
    }

    pub fn validate(&mut self) -> ApiResult<()> {
        self.server_name = self.server_name.trim().to_string();
        if self.server_name.is_empty() || self.server_name.chars().count() > 64 || self.server_name.chars().any(char::is_control) {
            return Err(ApiError::bad("server_name must be 1 to 64 characters without control characters"));
        }
        self.server_motd = self.server_motd.trim().to_string();
        if self.server_motd.chars().count() > 500 || self.server_motd.chars().any(|c| c.is_control() && c != '\n') {
            return Err(ApiError::bad("server_motd must be at most 500 characters"));
        }
        if !(1..=500).contains(&self.max_file_mb) {
            return Err(ApiError::bad("max_file_mb must be between 1 and 500"));
        }
        if !(10..=1_048_576).contains(&self.community_quota_mb) {
            return Err(ApiError::bad("community_quota_mb must be between 10 and 1048576"));
        }
        if !(4..=512).contains(&self.max_message_body_kb) {
            return Err(ApiError::bad("max_message_body_kb must be between 4 and 512"));
        }
        if !(5..=600).contains(&self.messages_per_minute) {
            return Err(ApiError::bad("messages_per_minute must be between 5 and 600"));
        }
        if !(1..=300).contains(&self.uploads_per_minute) {
            return Err(ApiError::bad("uploads_per_minute must be between 1 and 300"));
        }
        if !(1..=50).contains(&self.max_devices_per_account) {
            return Err(ApiError::bad("max_devices_per_account must be between 1 and 50"));
        }
        if !(1..=365).contains(&self.session_days) {
            return Err(ApiError::bad("session_days must be between 1 and 365"));
        }
        if !(30..=600).contains(&self.challenge_secs) {
            return Err(ApiError::bad("challenge_secs must be between 30 and 600"));
        }
        if !(1..=60).contains(&self.pairing_minutes) {
            return Err(ApiError::bad("pairing_minutes must be between 1 and 60"));
        }
        if !(1..=1000).contains(&self.max_channels_per_community) {
            return Err(ApiError::bad("max_channels_per_community must be between 1 and 1000"));
        }
        if !(1..=200).contains(&self.max_categories_per_community) {
            return Err(ApiError::bad("max_categories_per_community must be between 1 and 200"));
        }
        if !(1..=100).contains(&self.max_roles_per_community) {
            return Err(ApiError::bad("max_roles_per_community must be between 1 and 100"));
        }
        if !(1..=10000).contains(&self.max_invite_uses) {
            return Err(ApiError::bad("max_invite_uses must be between 1 and 10000"));
        }
        if !(1..=365).contains(&self.max_invite_days) {
            return Err(ApiError::bad("max_invite_days must be between 1 and 365"));
        }
        if !(2..=crate::voice::SLOTS).contains(&self.max_voice_participants) {
            return Err(ApiError::bad(format!("max_voice_participants must be between 2 and {}", crate::voice::SLOTS)));
        }
        self.brn_deputy_mode = self.brn_deputy_mode.trim().to_string();
        if self.brn_deputy_mode.is_empty() || self.brn_deputy_mode.len() > 64 || self.brn_deputy_mode.chars().any(char::is_control) {
            return Err(ApiError::bad("brn_deputy_mode must be 'auto' or a valid node ID"));
        }
        if !(2..=60).contains(&self.brn_heartbeat_secs) {
            return Err(ApiError::bad("brn_heartbeat_secs must be between 2 and 60"));
        }
        if !(2..=20).contains(&self.brn_failover_misses) {
            return Err(ApiError::bad("brn_failover_misses must be between 2 and 20"));
        }
        Ok(())
    }

    pub fn max_file_bytes(&self) -> u64 {
        self.max_file_mb * 1024 * 1024
    }

    pub fn community_quota_bytes(&self) -> u64 {
        self.community_quota_mb * 1024 * 1024
    }

    pub fn max_message_body_bytes(&self) -> usize {
        (self.max_message_body_kb as usize) * 1024
    }
}

/// Partial update payload accepted by the Admin Settings UI and BRN config sync.
#[derive(Clone, Debug, Default, Deserialize)]
pub struct RuntimeSettingsPatch {
    pub server_name: Option<String>,
    pub server_motd: Option<String>,
    pub maintenance_mode: Option<bool>,
    pub admin_only_communities: Option<bool>,
    pub max_file_mb: Option<u64>,
    pub community_quota_mb: Option<u64>,
    pub max_message_body_kb: Option<u64>,
    pub messages_per_minute: Option<usize>,
    pub uploads_per_minute: Option<usize>,
    pub max_devices_per_account: Option<i64>,
    pub session_days: Option<i64>,
    pub challenge_secs: Option<i64>,
    pub pairing_minutes: Option<i64>,
    pub max_channels_per_community: Option<i64>,
    pub max_categories_per_community: Option<i64>,
    pub max_roles_per_community: Option<i64>,
    pub max_invite_uses: Option<i64>,
    pub max_invite_days: Option<i64>,
    pub voice_enabled: Option<bool>,
    pub max_voice_participants: Option<usize>,
    pub brn_deputy_mode: Option<String>,
    pub brn_heartbeat_secs: Option<u64>,
    pub brn_failover_misses: Option<u32>,
    pub brn_replicate_blobs: Option<bool>,
    pub brn_allow_insecure_ip: Option<bool>,
}

pub struct RuntimeConfig {
    inner: RwLock<RuntimeSettings>,
    persisted: RwLock<bool>,
}

impl RuntimeConfig {
    /// Load persisted runtime settings from SQLite, falling back to `Config` defaults.
    pub fn load(cfg: &Config, db: &Db) -> Self {
        let mut settings = RuntimeSettings::from_config(cfg);
        let mut persisted = false;
        if let Ok(Some(raw)) = db.get_setting(RUNTIME_KEY) {
            if let Ok(mut parsed) = serde_json::from_str::<RuntimeSettings>(&raw) {
                if parsed.validate().is_ok() {
                    settings = parsed;
                    persisted = true;
                }
            }
        }
        Self { inner: RwLock::new(settings), persisted: RwLock::new(persisted) }
    }

    pub fn get(&self) -> RuntimeSettings {
        self.inner.read().unwrap().clone()
    }

    /// Effective max file size in bytes (honours sub-MiB startup `Config` in tests until overridden in DB).
    pub fn effective_max_file(&self, cfg: &Config) -> u64 {
        if *self.persisted.read().unwrap() {
            self.inner.read().unwrap().max_file_bytes()
        } else {
            cfg.max_file
        }
    }

    /// Effective default community quota in bytes (honours sub-MiB startup `Config` in tests until overridden in DB).
    pub fn effective_community_quota(&self, cfg: &Config) -> u64 {
        if *self.persisted.read().unwrap() {
            self.inner.read().unwrap().community_quota_bytes()
        } else {
            cfg.community_quota
        }
    }

    /// Replace all runtime settings after validating and persisting to SQLite.
    pub fn replace(&self, db: &Db, mut next: RuntimeSettings) -> ApiResult<RuntimeSettings> {
        next.validate()?;
        let json = serde_json::to_string(&next).map_err(|_| ApiError::bad("could not serialise settings"))?;
        db.set_setting(RUNTIME_KEY, &json)?;
        *self.inner.write().unwrap() = next.clone();
        *self.persisted.write().unwrap() = true;
        Ok(next)
    }

    /// Apply a partial patch, validate, and persist to SQLite.
    pub fn patch(&self, db: &Db, p: RuntimeSettingsPatch) -> ApiResult<RuntimeSettings> {
        let mut cur = self.get();
        if let Some(v) = p.server_name { cur.server_name = v; }
        if let Some(v) = p.server_motd { cur.server_motd = v; }
        if let Some(v) = p.maintenance_mode { cur.maintenance_mode = v; }
        if let Some(v) = p.admin_only_communities { cur.admin_only_communities = v; }
        if let Some(v) = p.max_file_mb { cur.max_file_mb = v; }
        if let Some(v) = p.community_quota_mb { cur.community_quota_mb = v; }
        if let Some(v) = p.max_message_body_kb { cur.max_message_body_kb = v; }
        if let Some(v) = p.messages_per_minute { cur.messages_per_minute = v; }
        if let Some(v) = p.uploads_per_minute { cur.uploads_per_minute = v; }
        if let Some(v) = p.max_devices_per_account { cur.max_devices_per_account = v; }
        if let Some(v) = p.session_days { cur.session_days = v; }
        if let Some(v) = p.challenge_secs { cur.challenge_secs = v; }
        if let Some(v) = p.pairing_minutes { cur.pairing_minutes = v; }
        if let Some(v) = p.max_channels_per_community { cur.max_channels_per_community = v; }
        if let Some(v) = p.max_categories_per_community { cur.max_categories_per_community = v; }
        if let Some(v) = p.max_roles_per_community { cur.max_roles_per_community = v; }
        if let Some(v) = p.max_invite_uses { cur.max_invite_uses = v; }
        if let Some(v) = p.max_invite_days { cur.max_invite_days = v; }
        if let Some(v) = p.voice_enabled { cur.voice_enabled = v; }
        if let Some(v) = p.max_voice_participants { cur.max_voice_participants = v; }
        if let Some(v) = p.brn_deputy_mode { cur.brn_deputy_mode = v; }
        if let Some(v) = p.brn_heartbeat_secs { cur.brn_heartbeat_secs = v; }
        if let Some(v) = p.brn_failover_misses { cur.brn_failover_misses = v; }
        if let Some(v) = p.brn_replicate_blobs { cur.brn_replicate_blobs = v; }
        if let Some(v) = p.brn_allow_insecure_ip { cur.brn_allow_insecure_ip = v; }
        self.replace(db, cur)
    }
}
