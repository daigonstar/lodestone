//! Self-update check and in-app updater for Lodestone itself (only from `daigonstar/lodestone`
//! GitHub releases, verified against GitHub's published SHA-256 checksum).

use crate::net;
use crate::plugin_sources::{allows_release, clean_version, newer};
use crate::settings::UpdateChannel;
use serde_json::{json, Value};
use std::path::Path;

const REPO: &str = "daigonstar/lodestone";

pub fn current_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

pub fn install_kind() -> &'static str {
    #[cfg(windows)]
    {
        "windows-nsis"
    }
    #[cfg(not(windows))]
    {
        if Path::new("/.flatpak-info").exists() {
            "flatpak"
        } else if std::env::var_os("APPIMAGE").is_some() {
            "appimage"
        } else if Path::new("/etc/arch-release").exists() {
            "aur"
        } else {
            "linux-pkg"
        }
    }
}

fn asset_suffix(kind: &str) -> Option<&'static str> {
    match kind {
        "windows-nsis" => Some("-setup.exe"),
        "flatpak" => Some(".flatpak"),
        "appimage" => Some(".AppImage"),
        _ => None,
    }
}

/// Pick the newest non-draft Lodestone release (ignoring plugin tags like `beacon-v*` / `kiln-v*`),
/// filtered by `channel` (`Stable`, `Prerelease`, `Nightly`).
fn pick_app_release(list: &Value, channel: UpdateChannel) -> Option<(String, Value)> {
    let mut best: Option<(String, Value)> = None;
    for rel in list.as_array()?.iter().filter(|r| allows_release(r, channel)) {
        let tag = rel["tag_name"].as_str().unwrap_or_default();
        let rest = tag.strip_prefix('v').unwrap_or(tag);
        if !rest.as_bytes().first().is_some_and(|b| b.is_ascii_digit()) {
            continue;
        }
        let Some(version) = clean_version(rest) else { continue };
        if best.as_ref().is_none_or(|b| newer(&version, &b.0)) {
            best = Some((version, rel.clone()));
        }
    }
    best
}

fn find_asset<'a>(rel: &'a Value, suffix: &str) -> Option<&'a Value> {
    let low = suffix.to_ascii_lowercase();
    rel["assets"].as_array()?.iter().find(|a| {
        a["name"]
            .as_str()
            .is_some_and(|n| n.to_ascii_lowercase().ends_with(&low))
    })
}

pub async fn check() -> Result<Value, String> {
    let url = format!("https://api.github.com/repos/{REPO}/releases?per_page=100");
    let list = net::get_json(&url, &[("accept", "application/vnd.github+json")]).await?;
    let channel = crate::settings::load().channel();
    let (latest, rel) = pick_app_release(&list, channel).ok_or("No Lodestone release found on GitHub")?;
    let current = current_version();
    let update = newer(&latest, current);
    let kind = install_kind();
    let can_update = asset_suffix(kind).is_some_and(|sfx| find_asset(&rel, sfx).is_some());
    let release_url = format!("https://github.com/{REPO}/releases/tag/{}", rel["tag_name"].as_str().unwrap_or(&latest));
    Ok(json!({
        "current": current,
        "latest": latest,
        "update": update,
        "can_update": can_update,
        "kind": kind,
        "release_url": release_url,
    }))
}

pub async fn install(app: tauri::AppHandle) -> Result<String, String> {
    let kind = install_kind();
    let suffix = asset_suffix(kind).ok_or_else(|| match kind {
        "aur" => "Update AUR installs with your AUR helper (for example: yay -Syu lodestone).".to_string(),
        _ => "Automatic updates aren't available for this package type; download the new release from GitHub.".to_string(),
    })?;

    let url = format!("https://api.github.com/repos/{REPO}/releases?per_page=100");
    let list = net::get_json(&url, &[("accept", "application/vnd.github+json")]).await?;
    let channel = crate::settings::load().channel();
    let (version, rel) = pick_app_release(&list, channel).ok_or("No Lodestone release found on GitHub")?;
    if !newer(&version, current_version()) {
        return Ok(format!("Lodestone {version} is already up to date."));
    }
    let asset = find_asset(&rel, suffix).ok_or_else(|| format!("Release {version} doesn't have a {suffix} file yet"))?;
    if !asset["digest"].as_str().is_some_and(|d| d.starts_with("sha256:")) {
        return Err("That release has no published SHA-256 checksum, so Lodestone won't install it".into());
    }
    let dl = asset["browser_download_url"].as_str().ok_or("No download URL in release")?;
    let prefix = format!("https://github.com/{REPO}/releases/download/");
    if !dl.starts_with(&prefix) {
        return Err("That download isn't from Lodestone's own GitHub releases".into());
    }
    let bytes = net::client()
        .get(dl)
        .send()
        .await
        .map_err(net::err)?
        .error_for_status()
        .map_err(net::err)?
        .bytes()
        .await
        .map_err(net::err)?;
    net::verify_release_file(asset, &bytes)?;

    #[cfg(windows)]
    {
        let name = asset["name"].as_str().unwrap_or("Lodestone-setup.exe");
        let path = std::env::temp_dir().join(name);
        std::fs::write(&path, &bytes).map_err(|e| format!("Couldn't save installer: {e}"))?;
        std::process::Command::new(&path)
            .spawn()
            .map_err(|e| format!("Couldn't start installer: {e}"))?;
        app.exit(0);
        return Ok(format!("Starting installer for Lodestone {version}…"));
    }

    #[cfg(not(windows))]
    {
        let _ = app;
        if kind == "flatpak" {
            crate::plugin_sources::install_flatpak("Lodestone", None, false, &version, &bytes).await?;
            return Ok(format!("Updated to Lodestone {version}. Restart Lodestone to use the new version."));
        }
        if kind == "appimage" {
            use std::os::unix::fs::PermissionsExt;
            let current_path = std::env::var_os("APPIMAGE").ok_or("APPIMAGE path not set")?;
            let dst = std::path::PathBuf::from(current_path);
            let tmp = dst.with_extension("AppImage.new");
            std::fs::write(&tmp, &bytes).map_err(|e| format!("Couldn't write new AppImage: {e}"))?;
            std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o755))
                .map_err(|e| format!("Couldn't mark AppImage executable: {e}"))?;
            std::fs::rename(&tmp, &dst).map_err(|e| format!("Couldn't replace AppImage: {e}"))?;
            return Ok(format!("Updated to Lodestone {version}. Restart Lodestone to use the new version."));
        }
        Err("Unsupported install type".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn picks_app_release_and_skips_plugins() {
        let list = json!([
            { "tag_name": "beacon-v9.9.9", "draft": false, "prerelease": false, "assets": [] },
            { "tag_name": "kiln-v8.8.8", "draft": false, "prerelease": false, "assets": [] },
            { "tag_name": "0.2.4-nightly.20261201.3", "draft": false, "prerelease": true, "assets": [] },
            { "tag_name": "0.2.3-rc.1", "draft": false, "prerelease": true, "assets": [] },
            { "tag_name": "0.2.2", "draft": false, "prerelease": false, "assets": [] },
            { "tag_name": "0.2.1", "draft": false, "prerelease": false, "assets": [] }
        ]);
        let (v, _) = pick_app_release(&list, UpdateChannel::Stable).unwrap();
        assert_eq!(v, "0.2.2");
        let (v_rc, _) = pick_app_release(&list, UpdateChannel::Prerelease).unwrap();
        assert_eq!(v_rc, "0.2.3-rc.1");
        let (v_nightly, _) = pick_app_release(&list, UpdateChannel::Nightly).unwrap();
        assert_eq!(v_nightly, "0.2.4-nightly.20261201.3");
    }
}
