//! Steam: where it is installed, which games are installed, which one is running.

use crate::vdf;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

pub const FLATPAK_ID: &str = "com.valvesoftware.Steam";

/// One Steam installation.
#[derive(Debug, Clone)]
pub struct Root {
    pub path: PathBuf,
    /// The Flatpak build of Steam (started with `flatpak run`).
    pub flatpak: bool,
}

/// An installed Steam game.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Installed {
    pub appid: String,
    pub title: String,
    /// The folder name under `steamapps/common`.
    pub installdir: Option<String>,
    /// The Steam library (folder holding `steamapps/`) it is installed in.
    pub library: PathBuf,
}

/// Tools and runtimes that show up as "installed apps" but aren't games.
pub fn is_tool(name: &str) -> bool {
    let n = name.to_ascii_lowercase();
    n.starts_with("proton")
        || n.starts_with("steam linux runtime")
        || n.starts_with("steamworks common")
        || n.starts_with("steamworks shared")
        || n.starts_with("steamvr")
}

/// Windows: Steam's folder, from where Steam records it in the registry (or its installer's default).
#[cfg(windows)]
pub fn roots() -> Vec<Root> {
    let p = registry_value("HKCU\\Software\\Valve\\Steam", "SteamPath")
        .or_else(|| registry_value("HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam", "InstallPath"))
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("C:\\Program Files (x86)\\Steam"));
    if p.join("steamapps").is_dir() || p.join("steam.exe").is_file() {
        vec![Root { path: p, flatpak: false }]
    } else {
        vec![]
    }
}

/// Reads one registry string with the system's own `reg.exe` (no extra crate).
#[cfg(windows)]
fn registry_value(key: &str, name: &str) -> Option<String> {
    use std::os::windows::process::CommandExt;
    let out = std::process::Command::new("reg").args(["query", key, "/v", name]).creation_flags(0x0800_0000).output().ok()?;
    let text = String::from_utf8_lossy(&out.stdout).into_owned();
    let line = text.lines().find(|l| l.trim_start().starts_with(name))?;
    let rest = line.trim_start().strip_prefix(name)?.trim_start();
    let value = rest.strip_prefix("REG_SZ")?.trim();
    (!value.is_empty()).then(|| value.to_string())
}

#[cfg(not(windows))]
pub fn roots() -> Vec<Root> {
    let home = PathBuf::from(std::env::var_os("HOME").unwrap_or_default());
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for (p, flatpak) in [
        (home.join(".local/share/Steam"), false),
        (home.join(".steam/steam"), false),
        (home.join(".steam/root"), false),
        (home.join(".var/app/com.valvesoftware.Steam/.local/share/Steam"), true),
    ] {
        if let Ok(c) = fs::canonicalize(&p) {
            if c.join("steamapps").is_dir() && seen.insert(c.clone()) {
                out.push(Root { path: c, flatpak });
            }
        }
    }
    out
}

/// The library folders (each holds `steamapps/`) of one Steam install, including the install itself.
pub fn root_libraries(root: &Root) -> Vec<PathBuf> {
    let mut libs = vec![root.path.clone()];
    if let Ok(txt) = fs::read_to_string(root.path.join("steamapps/libraryfolders.vdf")) {
        let v = vdf::parse(&txt);
        if let Some(lf) = v.get("libraryfolders") {
            for (_, lib) in lf.entries() {
                if let Some(p) = lib.str("path") {
                    libs.push(PathBuf::from(p));
                }
            }
        }
    }
    libs
}

/// Steam library folders for every Steam install found, without repeats.
pub fn library_dirs() -> Vec<PathBuf> {
    let mut libs: Vec<PathBuf> = roots().iter().flat_map(root_libraries).collect();
    let mut seen = HashSet::new();
    libs.retain(|l| seen.insert(fs::canonicalize(l).unwrap_or(l.clone())));
    libs
}

/// Installed games (tools and runtimes left out) in the given libraries.
pub fn installed_in(libs: &[PathBuf]) -> Vec<Installed> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    for lib in libs {
        let Ok(rd) = fs::read_dir(lib.join("steamapps")) else { continue };
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().into_owned();
            if !(name.starts_with("appmanifest_") && name.ends_with(".acf")) {
                continue;
            }
            let Ok(txt) = fs::read_to_string(e.path()) else { continue };
            let v = vdf::parse(&txt);
            let Some(app) = v.get("AppState") else { continue };
            let (Some(appid), Some(title)) = (app.str("appid"), app.str("name")) else { continue };
            if is_tool(title) || !seen.insert(appid.to_string()) {
                continue;
            }
            out.push(Installed { appid: appid.into(), title: title.into(), installdir: app.str("installdir").map(String::from), library: lib.clone() });
        }
    }
    out
}

/// Every installed Steam game on this computer.
pub fn installed() -> Vec<Installed> {
    installed_in(&library_dirs())
}

/// Linux: Steam's launch wrapper carries `AppId=<id>` as an argument of the game's process.
/// `cmdlines` are process command lines with the arguments separated by NUL bytes.
pub fn running_by_appid_arg<'a>(games: &'a [Installed], cmdlines: &[Vec<u8>]) -> Option<&'a Installed> {
    games.iter().find(|g| {
        let want = format!("AppId={}", g.appid).into_bytes();
        cmdlines.iter().any(|c| c.split(|b| *b == 0).any(|arg| arg == want.as_slice()))
    })
}

/// Windows: only program paths are visible, so a program running from the game's install folder.
pub fn running_by_path<'a>(games: &'a [Installed], exe_paths: &[String]) -> Option<&'a Installed> {
    let norm = |s: &str| s.replace('/', "\\").to_ascii_lowercase();
    let exes: Vec<String> = exe_paths.iter().map(|p| norm(p)).collect();
    games.iter().find(|g| {
        let Some(dir) = &g.installdir else { return false };
        let folder = norm(&g.library.join("steamapps").join("common").join(dir).to_string_lossy());
        let folder = format!("{}\\", folder.trim_end_matches('\\'));
        exes.iter().any(|e| e.starts_with(&folder))
    })
}

/// The Steam game running now, if any.
#[cfg(not(windows))]
pub fn running(games: &[Installed]) -> Option<Installed> {
    let Ok(rd) = fs::read_dir("/proc") else { return None };
    let cmdlines: Vec<Vec<u8>> = rd
        .flatten()
        .filter(|e| e.file_name().to_string_lossy().bytes().all(|b| b.is_ascii_digit()))
        .filter_map(|e| fs::read(e.path().join("cmdline")).ok())
        .filter(|c| !c.is_empty())
        .collect();
    running_by_appid_arg(games, &cmdlines).cloned()
}

/// The Steam game running now, if any (PowerShell lists the running programs' paths).
#[cfg(windows)]
pub fn running(games: &[Installed]) -> Option<Installed> {
    use std::os::windows::process::CommandExt;
    let out = std::process::Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", "(Get-CimInstance Win32_Process).ExecutablePath"])
        .creation_flags(0x0800_0000)
        .output()
        .ok()?;
    let paths: Vec<String> = String::from_utf8_lossy(&out.stdout).lines().map(|l| l.trim().to_string()).filter(|l| !l.is_empty()).collect();
    running_by_path(games, &paths).cloned()
}

/// Where a Steam client folder keeps cover art, for apps that want to show it.
pub fn art_dir(root: &Path, appid: &str) -> PathBuf {
    root.join("appcache/librarycache").join(appid)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("gamedetect-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(d.join("steamapps")).unwrap();
        d
    }

    #[test]
    fn finds_installed_games_and_skips_tools() {
        let d = tmp("installed");
        fs::write(d.join("steamapps/appmanifest_10.acf"), r#""AppState" { "appid" "10" "name" "Counter" "installdir" "Counter" }"#).unwrap();
        fs::write(d.join("steamapps/appmanifest_9.acf"), r#""AppState" { "appid" "9" "name" "Proton 9.0" }"#).unwrap();
        let g = installed_in(&[d.clone()]);
        assert_eq!(g.len(), 1);
        assert_eq!(g[0].title, "Counter");
        let _ = fs::remove_dir_all(d);
    }

    #[test]
    fn spots_the_running_game_by_wrapper_argument() {
        let games = vec![Installed { appid: "10".into(), title: "Counter".into(), installdir: None, library: PathBuf::from("/x") }];
        assert!(running_by_appid_arg(&games, &[b"/bin/sh\0AppId=11\0".to_vec()]).is_none());
        assert!(running_by_appid_arg(&games, &[b"reaper\0SteamLaunch\0AppId=10\0--\0game\0".to_vec()]).is_some());
        // "AppId=100" must not match game 10.
        assert!(running_by_appid_arg(&games, &[b"x\0AppId=100\0".to_vec()]).is_none());
    }

    #[test]
    fn spots_the_running_game_by_install_folder() {
        let games = vec![Installed { appid: "10".into(), title: "Counter".into(), installdir: Some("Counter".into()), library: PathBuf::from("C:\\Steam") }];
        assert!(running_by_path(&games, &["c:\\steam\\steamapps\\common\\counter\\hl.exe".into()]).is_some());
        assert!(running_by_path(&games, &["C:\\Steam\\steamapps\\common\\Counter2\\hl.exe".into()]).is_none());
    }
}
