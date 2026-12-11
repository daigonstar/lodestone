//! Installing and updating Lodestone Beacon from its official releases (on Lodestone's own GitHub, tagged
//! `beacon-v<version>`). Only when you ask: Lodestone looks for a newer version when you open Plug-ins or
//! Beacon, and installs or updates only when you press the button.
//!
//! Every download is checked against the SHA-256 checksum GitHub publishes for the file before anything
//! is installed; a release file without one is refused.
//!
//! - Linux: the release's Flatpak bundle, installed for your user with `flatpak install --user` (its
//!   runtime comes from Flathub).
//! - Windows: the release's zip, unpacked into Lodestone's own folder (%LOCALAPPDATA%\Lodestone\Beacon),
//!   one folder per version, with `current.txt` naming the one in use.

use crate::plugin_sources::{self, newer, Source};
use serde_json::{json, Value};
use std::fs;
use std::path::PathBuf;

fn source() -> Source {
    plugin_sources::find("beacon").expect("Beacon is an official plug-in")
}

/// Where Lodestone notes which Beacon version it installed.
fn marker() -> PathBuf {
    crate::state::data_dir().join("plugins").join("beacon-version.txt")
}

/// The Beacon version Lodestone installed, if it did.
pub fn installed_version() -> Option<String> {
    fs::read_to_string(marker()).ok().map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
}

/// Is there a Beacon to install, or a newer one than yours? (Only asked when you open Plug-ins or Beacon.)
pub async fn check(running_version: Option<String>) -> Result<Value, String> {
    let rel = plugin_sources::latest(&source()).await.map_err(|e| if e.contains("no release") { "No Beacon release has been published yet".to_string() } else { e })?;
    let have = running_version.or_else(installed_version);
    let update = have.as_deref().is_some_and(|h| plugin_sources::should_offer(&rel.version, h));
    Ok(json!({ "latest": rel.version, "installed": have, "update": update }))
}

/// Download, check and install the newest Beacon (or update to it). Returns the version installed.
pub async fn install() -> Result<String, String> {
    let src = source();
    let rel = plugin_sources::latest(&src).await?;
    let bytes = plugin_sources::fetch_verified(&src, &rel).await?;
    let version = rel.version;
    // A running Beacon is stopped first (it's replaced underneath it).
    let _ = crate::plugins::stop_plugin(crate::plugins::BEACON);
    install_file(&version, &bytes).await?;
    if let Some(d) = marker().parent() {
        let _ = fs::create_dir_all(d);
    }
    let _ = fs::write(marker(), &version);
    Ok(version)
}

/// Remove Beacon (Lodestone's copy, and on Windows the setup.exe copy too). Your communities, messages,
/// identity keys and game saves are kept: they are Beacon's own data, not part of the program.
pub async fn uninstall() -> Result<(), String> {
    let _ = crate::plugins::stop_plugin(crate::plugins::BEACON);
    let _ = fs::remove_file(marker());
    uninstall_files().await
}

#[cfg(not(windows))]
async fn uninstall_files() -> Result<(), String> {
    use std::process::{Command, Stdio};
    let app = "io.github.daigonstar.Lodestone.Beacon";
    let out = tauri::async_runtime::spawn_blocking(move || {
        let run = |args: &[&str]| {
            let mut c = Command::new("flatpak");
            c.args(args);
            crate::host::wrap(c).stdin(Stdio::null()).output()
        };
        let _ = run(&["mask", "--user", "--remove", app]);
        // No --delete-data: Beacon's own data stays.
        run(&["uninstall", "--user", "-y", "--noninteractive", app])
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| format!("Couldn't run flatpak: {e}"))?;
    if !out.status.success() {
        let why = String::from_utf8_lossy(&out.stderr);
        return Err(format!("Flatpak couldn't remove Beacon: {}", why.lines().last().unwrap_or("it may not be installed")));
    }
    Ok(())
}

#[cfg(windows)]
async fn uninstall_files() -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    // Lodestone's own copy.
    let _ = fs::remove_dir_all(windows_dir());
    // The setup.exe copy: run its own uninstaller quietly. `_?=<folder>` makes it wait for it to finish.
    if let Some((dir, _)) = setup_install() {
        let un = dir.join("uninstall.exe");
        if un.is_file() {
            let status = tauri::async_runtime::spawn_blocking(move || {
                let st = std::process::Command::new(&un).arg("/S").arg(format!("_?={}", dir.display())).creation_flags(0x0800_0000).status();
                let _ = fs::remove_file(&un);
                let _ = fs::remove_dir(&dir);
                st
            })
            .await
            .map_err(|e| e.to_string())?
            .map_err(|e| format!("Couldn't run Beacon's uninstaller: {e}"))?;
            if !status.success() {
                return Err("Beacon's uninstaller didn't finish. You can remove it in Windows Settings > Apps.".into());
            }
        }
    }
    Ok(())
}

#[cfg(not(windows))]
async fn install_file(version: &str, bytes: &[u8]) -> Result<(), String> {
    plugin_sources::install_flatpak("Beacon", Some("io.github.daigonstar.Lodestone.Beacon"), true, version, bytes).await
}

/// Windows: Beacon' folders, %LOCALAPPDATA%\Lodestone\Beacon.
#[cfg(windows)]
pub fn windows_dir() -> PathBuf {
    dirs::data_local_dir().unwrap_or_default().join("Lodestone").join("Beacon")
}

/// Windows: Beacon installed by its setup.exe (per-user, no admin): its folder and version, from the
/// uninstall entry the installer writes in the current user's registry. Falls back to the default folder.
#[cfg(windows)]
fn setup_install() -> Option<(PathBuf, Option<String>)> {
    use std::os::windows::process::CommandExt;
    let key = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\LodestoneBeacon";
    let query = |name: &str| -> Option<String> {
        let out = std::process::Command::new("reg").args(["query", key, "/v", name]).creation_flags(0x0800_0000).output().ok()?;
        let text = String::from_utf8_lossy(&out.stdout).into_owned();
        let line = text.lines().find(|l| l.trim_start().starts_with(name))?;
        let value = line.split("REG_SZ").nth(1)?.trim().to_string();
        (!value.is_empty()).then_some(value)
    };
    let dir = query("InstallLocation").map(PathBuf::from).unwrap_or_else(|| dirs::data_local_dir().unwrap_or_default().join("Programs").join("Lodestone Beacon"));
    dir.join("bin").join("lodestone-beacon.exe").is_file().then(|| (dir, query("DisplayVersion")))
}

/// Windows: the Beacon program in use, if installed. Beacon can be in two places: Lodestone's own folder
/// (its Install/Update button) or where the release's setup.exe puts it. If both exist the newer version
/// wins, so installing a newer one by either way is what Lodestone starts.
#[cfg(windows)]
pub fn windows_exe() -> Option<PathBuf> {
    let managed = fs::read_to_string(windows_dir().join("current.txt")).ok().and_then(|current| {
        let current = current.trim().to_string();
        let exe = windows_dir().join(&current).join("Lodestone Beacon").join("bin").join("lodestone-beacon.exe");
        exe.is_file().then_some((exe, current))
    });
    let setup = setup_install().map(|(dir, v)| (dir.join("bin").join("lodestone-beacon.exe"), v.unwrap_or_default()));
    match (managed, setup) {
        (Some((m, mv)), Some((s, sv))) => Some(if !sv.is_empty() && newer(&sv, &mv) { s } else { m }),
        (Some((m, _)), None) => Some(m),
        (None, Some((s, _))) => Some(s),
        (None, None) => None,
    }
}

#[cfg(windows)]
async fn install_file(version: &str, bytes: &[u8]) -> Result<(), String> {
    let base = windows_dir();
    let target = base.join(version);
    let _ = fs::remove_dir_all(&target);
    fs::create_dir_all(&target).map_err(|e| e.to_string())?;
    let mut zip = zip::ZipArchive::new(std::io::Cursor::new(bytes)).map_err(|_| "That download isn't a zip".to_string())?;
    for i in 0..zip.len() {
        let mut f = zip.by_index(i).map_err(|e| e.to_string())?;
        // Only names inside the target folder (no "..", no absolute paths).
        let Some(rel) = f.enclosed_name() else { return Err("The zip has a file outside its folder".into()) };
        let out = target.join(rel);
        if f.is_dir() {
            fs::create_dir_all(&out).map_err(|e| e.to_string())?;
            continue;
        }
        if let Some(p) = out.parent() {
            fs::create_dir_all(p).map_err(|e| e.to_string())?;
        }
        let mut w = fs::File::create(&out).map_err(|e| e.to_string())?;
        std::io::copy(&mut f, &mut w).map_err(|e| e.to_string())?;
    }
    if !target.join("Lodestone Beacon").join("bin").join("lodestone-beacon.exe").is_file() {
        return Err("That zip doesn't contain Beacon".into());
    }
    fs::write(base.join("current.txt"), version).map_err(|e| e.to_string())?;
    // Older versions are removed once the new one is in place.
    for e in fs::read_dir(&base).map_err(|e| e.to_string())?.flatten() {
        if e.path().is_dir() && e.file_name() != version {
            let _ = fs::remove_dir_all(e.path());
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    /// Windows: install a Beacon zip from disk the way a download is installed (touches the real
    /// %LOCALAPPDATA%, so only on purpose): LODESTONE_TEST_BEACON_ZIP=<zip> cargo test -- --ignored
    #[cfg(windows)]
    #[test]
    #[ignore]
    fn installs_a_windows_zip() {
        let zip = std::env::var("LODESTONE_TEST_BEACON_ZIP").expect("set LODESTONE_TEST_BEACON_ZIP");
        let bytes = std::fs::read(zip).unwrap();
        tauri::async_runtime::block_on(super::install_file("0.0.0-test", &bytes)).unwrap();
        let exe = super::windows_exe().expect("Beacon found after installing");
        assert!(exe.to_string_lossy().contains("0.0.0-test"));
    }
}
