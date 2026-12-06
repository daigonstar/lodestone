//! App settings in ~/.config/lodestone/settings.json.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Settings {
    /// CurseForge's API needs a personal key (free at console.curseforge.com). Modrinth needs none.
    #[serde(default)]
    pub curseforge_api_key: String,
    /// Optional Wago Addons API key (addons.wago.io) for WoW addons.
    #[serde(default)]
    pub wago_api_key: String,
    /// Optional manual World of Warcraft install folder (containing _retail_, _classic_, etc.).
    #[serde(default)]
    pub wow_dir: String,
    /// Opt-in: automatically check for and install WoW addon updates when opening WoW Addons.
    #[serde(default)]
    pub wow_auto_update: bool,
    /// Path to a Proton build, "GE-Proton" (umu auto-downloads the latest), or empty for automatic.
    #[serde(default)]
    pub proton: String,
    /// Where Lodestone installs Epic/GOG games (subfolders Epic/ and GOG/). Empty = ~/Games.
    #[serde(default)]
    pub games_dir: String,
    /// Optional Steam Web API key: exact owned-games list (refunds drop off). steamcommunity.com/dev/apikey
    #[serde(default)]
    pub steam_api_key: String,
    /// Optional SteamGridDB API key (free at steamgriddb.com/profile/preferences/api) for artwork search.
    #[serde(default)]
    pub steamgriddb_key: String,
    /// The first-run setup guide has been completed or skipped.
    #[serde(default)]
    pub onboarded: bool,
    /// Play Kiln-managed games through Kiln's Guarded Play (checks mods before launching).
    #[serde(default = "yes")]
    pub kiln_play: bool,
    /// Keep Steam running silently and install/update/uninstall Steam games without its windows.
    #[serde(default = "yes")]
    pub steam_background: bool,
    /// Show MangoHud (performance overlay) in every game Lodestone starts, unless a game turns it off.
    #[serde(default)]
    pub mangohud: bool,
    /// An Emulation folder (with roms/<system> inside) to use besides the ones found automatically.
    #[serde(default)]
    pub emulation_dir: String,
    /// RetroAchievements username and Web API key (retroachievements.org → Settings → Keys).
    #[serde(default)]
    pub ra_user: String,
    #[serde(default)]
    pub ra_key: String,
    /// The emulator chosen per system: system id -> index of its launch command.
    #[serde(default)]
    pub emu_choice: std::collections::HashMap<String, usize>,
    /// Emulators Lodestone installs get an app menu entry (off: hidden, since you launch them here).
    #[serde(default)]
    pub emu_menu_entry: bool,
    /// Bridge permissions you approved for each plug-in ("beacon" -> ["friends:read", ...]).
    #[serde(default)]
    pub plugin_permissions: std::collections::HashMap<String, Vec<String>>,
    /// Plug-ins you switched off (Plug-ins page). A plug-in that isn't listed is on.
    #[serde(default)]
    pub plugins_disabled: Vec<String>,
    /// GitHub repositories ("owner/repo") you added for third-party plug-ins. Only here, never built in.
    #[serde(default)]
    pub plugin_repos: Vec<String>,
    /// Also offer pre-releases (test builds) of plug-ins on the Plug-ins page. Off unless you turn it on.
    /// Kept for backwards compatibility; superseded by `update_channel`.
    #[serde(default)]
    pub plugin_test_releases: bool,
    /// Release channel for Lodestone, Beacon, and plug-ins: "stable", "prerelease", or "nightly".
    #[serde(default)]
    pub update_channel: String,
    /// Hide Lodestone to the system tray instead of quitting when closing the main window.
    #[serde(default)]
    pub minimize_to_tray: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum UpdateChannel {
    Stable,
    Prerelease,
    Nightly,
}

impl UpdateChannel {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Stable => "stable",
            Self::Prerelease => "prerelease",
            Self::Nightly => "nightly",
        }
    }

    pub fn parse(s: &str) -> Self {
        match s.trim().to_ascii_lowercase().as_str() {
            "prerelease" | "pre-release" | "beta" => Self::Prerelease,
            "nightly" => Self::Nightly,
            _ => Self::Stable,
        }
    }
}

impl Settings {
    pub fn channel(&self) -> UpdateChannel {
        if self.update_channel.trim().is_empty() {
            if self.plugin_test_releases {
                UpdateChannel::Prerelease
            } else {
                UpdateChannel::Stable
            }
        } else {
            UpdateChannel::parse(&self.update_channel)
        }
    }
}

fn yes() -> bool {
    true
}

pub fn games_dir() -> PathBuf {
    let s = load().games_dir;
    let s = s.trim();
    if s.is_empty() {
        crate::model::home().join("Games")
    } else if let Some(rest) = s.strip_prefix("~/") {
        crate::model::home().join(rest)
    } else {
        PathBuf::from(s)
    }
}

fn file() -> PathBuf {
    dirs::config_dir().unwrap_or_else(|| crate::model::home().join(".config")).join("lodestone/settings.json")
}

pub fn load() -> Settings {
    let mut s = fs::read_to_string(file()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_else(|| Settings { kiln_play: true, steam_background: true, ..Default::default() });
    s.update_channel = s.channel().as_str().to_string();
    s
}

pub fn save(s: &Settings) -> Result<(), String> {
    let f = file();
    if let Some(d) = f.parent() {
        fs::create_dir_all(d).map_err(|e| e.to_string())?;
    }
    // It holds API keys: keep it private to the user, from the moment it's created (fs::write would
    // create it readable by everyone for an instant before the permissions were tightened).
    let text = serde_json::to_string_pretty(s).map_err(|e| e.to_string())?;
    crate::os::write_private(&f, text.as_bytes()).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn channel_falls_back_to_plugin_test_releases() {
        let s: Settings = serde_json::from_str(r#"{"plugin_test_releases": true}"#).unwrap();
        assert_eq!(s.channel(), UpdateChannel::Prerelease);

        let s: Settings = serde_json::from_str(r#"{"plugin_test_releases": false}"#).unwrap();
        assert_eq!(s.channel(), UpdateChannel::Stable);

        let s: Settings = serde_json::from_str(r#"{"plugin_test_releases": true, "update_channel": "nightly"}"#).unwrap();
        assert_eq!(s.channel(), UpdateChannel::Nightly);

        let s: Settings = serde_json::from_str(r#"{"plugin_test_releases": true, "update_channel": "stable"}"#).unwrap();
        assert_eq!(s.channel(), UpdateChannel::Stable);
    }
}
