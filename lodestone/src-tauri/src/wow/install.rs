//! World of Warcraft flavor discovery, .toc parsing, managed addon tracking, and safe zip extraction.

use crate::model::Game;
use crate::settings;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::io::Read;
use std::path::{Component, Path, PathBuf};

/// Known WoW flavor subdirectories under a World of Warcraft root folder.
const FLAVORS: &[(&str, &str, &str)] = &[
    ("_retail_", "retail", "World of Warcraft (Retail)"),
    ("_classic_", "classic", "World of Warcraft Classic"),
    ("_classic_era_", "classic_era", "WoW Classic Era"),
    ("_anniversary_", "anniversary", "WoW Classic Anniversary"),
    ("_ptr_", "ptr", "WoW Public Test Realm"),
    ("_xptr_", "ptr", "WoW Public Test Realm 2"),
    ("_classic_ptr_", "classic_ptr", "WoW Classic PTR"),
    ("_beta_", "beta", "WoW Beta"),
];

const MANIFEST_FILE: &str = ".lodestone-addons.json";
const DISABLED_DIR: &str = ".disabled";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WowFlavor {
    /// Unique identifier for this flavor install (e.g. "retail" or "retail#2").
    pub id: String,
    pub name: String,
    /// Normalized flavor key: "retail", "classic", "classic_era", "anniversary", "ptr", "beta".
    pub flavor: String,
    /// Subfolder name ("_retail_", "_classic_", ...).
    pub subdir: String,
    pub root: PathBuf,
    pub flavor_dir: PathBuf,
    pub addons_dir: PathBuf,
    /// Matching Lodestone library Game.id if found, for the Play button.
    pub game_id: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct TocInfo {
    pub folder: String,
    pub title: String,
    pub version: String,
    pub author: String,
    pub notes: String,
    pub interface: String,
    pub curse_id: Option<String>,
    pub wago_id: Option<String>,
    pub wowi_id: Option<String>,
    pub deps: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ManagedAddon {
    pub source: String,
    pub project_id: String,
    pub title: String,
    pub version: String,
    pub author: String,
    pub icon: Option<String>,
    pub url: Option<String>,
    pub folders: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct AddonManifest {
    #[serde(default)]
    pub addons: Vec<ManagedAddon>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstalledAddon {
    /// Stable identifier for remove/toggle/update: "managed:<source>:<id>" or "folder:<name>".
    pub id: String,
    pub title: String,
    pub version: String,
    pub author: String,
    pub notes: String,
    pub folders: Vec<String>,
    pub enabled: bool,
    pub source: Option<String>,
    pub project_id: Option<String>,
    pub curse_id: Option<String>,
    pub wago_id: Option<String>,
    pub wowi_id: Option<String>,
    pub icon: Option<String>,
    pub url: Option<String>,
    /// Newer version string if an update check found one.
    pub update: Option<String>,
    pub update_source: Option<String>,
    pub update_id: Option<String>,
}

/// Strip WoW UI escape codes (`|cAARRGGBB`, `|r`, `|T...|t`, `|A...|a`) from .toc titles/notes.
pub fn strip_wow_colors(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let chars: Vec<char> = input.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == '|' && i + 1 < chars.len() {
            match chars[i + 1] {
                'c' | 'C' => {
                    i += 10.min(chars.len() - i);
                    continue;
                }
                'r' | 'R' => {
                    i += 2;
                    continue;
                }
                'T' | 't' | 'A' | 'a' => {
                    let close = if chars[i + 1] == 'T' { 't' } else { 'a' };
                    i += 2;
                    while i < chars.len() {
                        if chars[i] == '|' && i + 1 < chars.len() && chars[i + 1] == close {
                            i += 2;
                            break;
                        }
                        i += 1;
                    }
                    continue;
                }
                _ => {}
            }
        }
        out.push(chars[i]);
        i += 1;
    }
    out.trim().to_string()
}

/// Parse metadata tags from a WoW `.toc` file's contents.
pub fn parse_toc(folder: &str, text: &str) -> TocInfo {
    let mut info = TocInfo {
        folder: folder.to_string(),
        title: folder.to_string(),
        ..Default::default()
    };
    for raw_line in text.lines() {
        let line = raw_line.trim().trim_start_matches('\u{feff}');
        let Some(rest) = line.strip_prefix("##") else { continue };
        let Some((k, v)) = rest.split_once(':') else { continue };
        let key = k.trim().to_ascii_lowercase();
        let val = v.trim();
        if val.is_empty() {
            continue;
        }
        match key.as_str() {
            "title" => {
                let clean = strip_wow_colors(val);
                if !clean.is_empty() {
                    info.title = clean;
                }
            }
            "version" => info.version = strip_wow_colors(val),
            "author" => info.author = strip_wow_colors(val),
            "notes" => info.notes = strip_wow_colors(val),
            "interface" => info.interface = val.to_string(),
            "x-curse-project-id" => {
                if val.chars().all(|c| c.is_ascii_digit()) {
                    info.curse_id = Some(val.to_string());
                }
            }
            "x-wago-id" => info.wago_id = Some(val.to_string()),
            "x-wowi-id" => {
                if val.chars().all(|c| c.is_ascii_digit()) {
                    info.wowi_id = Some(val.to_string());
                }
            }
            "dependencies" | "requireddeps" => {
                for dep in val.split(',').map(str::trim).filter(|s| !s.is_empty()) {
                    info.deps.push(dep.to_string());
                }
            }
            _ => {}
        }
    }
    info
}

/// Pick the best `.toc` file inside an addon folder for a given flavor.
fn find_toc(dir: &Path, folder: &str, flavor: &str) -> Option<PathBuf> {
    let suffixes: &[&str] = match flavor {
        "retail" | "ptr" | "beta" => &["_Mainline.toc", ".toc"],
        "classic_era" | "anniversary" => &["_Vanilla.toc", "_Classic.toc", ".toc"],
        "classic" | "classic_ptr" => &["_Mists.toc", "_Cata.toc", "_Wrath.toc", "_Classic.toc", ".toc"],
        _ => &[".toc"],
    };
    for sfx in suffixes {
        let candidate = dir.join(format!("{folder}{sfx}"));
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    // Case-insensitive fallback (important on Linux filesystems).
    let target_lower = format!("{}.toc", folder.to_ascii_lowercase());
    let mut fallback: Option<PathBuf> = None;
    for e in fs::read_dir(dir).ok()?.flatten() {
        let p = e.path();
        if !p.is_file() {
            continue;
        }
        let name = e.file_name().to_string_lossy().to_ascii_lowercase();
        if name == target_lower {
            return Some(p);
        }
        if name.ends_with(".toc") && fallback.is_none() {
            fallback = Some(p);
        }
    }
    fallback
}

/// Discover all installed World of Warcraft flavors from Lodestone's library games + optional `wow_dir` setting.
pub fn discover_flavors(games: &[Game]) -> Vec<WowFlavor> {
    let mut roots: Vec<(PathBuf, Option<String>)> = Vec::new();
    let mut seen_roots: HashSet<PathBuf> = HashSet::new();

    // 1. User-configured manual WoW directory (if set in Settings).
    let manual = settings::load().wow_dir;
    let manual = manual.trim();
    if !manual.is_empty() {
        let p = if let Some(rest) = manual.strip_prefix("~/") {
            crate::model::home().join(rest)
        } else {
            PathBuf::from(manual)
        };
        if let Some(root) = normalize_wow_root(&p) {
            if seen_roots.insert(root.clone()) {
                roots.push((root, None));
            }
        }
    }

    // 2. Games already discovered by Lodestone (Battle.net, Lutris, custom): inspect launch cwd/args and Wine prefix.
    let mut game_by_flavor_dir: BTreeMap<PathBuf, String> = BTreeMap::new();
    let mut game_by_root: BTreeMap<PathBuf, String> = BTreeMap::new();
    for g in games {
        let is_wow = g.title.to_ascii_lowercase().contains("world of warcraft")
            || g.id.to_ascii_lowercase().contains("wow");
        if !is_wow {
            continue;
        }
        let mut candidates: Vec<PathBuf> = Vec::new();
        if let Some(ref spec) = g.launch {
            if let Some(ref cwd) = spec.cwd {
                candidates.push(PathBuf::from(cwd));
            }
            for arg in &spec.args {
                let p = PathBuf::from(arg);
                if p.is_dir() {
                    candidates.push(p);
                } else if p.is_file() {
                    if let Some(parent) = p.parent() {
                        candidates.push(parent.to_path_buf());
                    }
                }
            }
            let prog = PathBuf::from(&spec.program);
            if prog.is_file() {
                if let Some(parent) = prog.parent() {
                    candidates.push(parent.to_path_buf());
                }
            }
        }
        if let Some(ref pfx) = g.prefix {
            let pfx_p = PathBuf::from(pfx);
            candidates.push(pfx_p.join("drive_c/Program Files (x86)/World of Warcraft"));
            candidates.push(pfx_p.join("drive_c/Program Files/World of Warcraft"));
            candidates.push(pfx_p.join("drive_c/Games/World of Warcraft"));
        }
        for p in candidates {
            if let Some(root) = normalize_wow_root(&p) {
                if p != root {
                    game_by_flavor_dir.entry(p.clone()).or_insert_with(|| g.id.clone());
                } else {
                    game_by_root.entry(root.clone()).or_insert_with(|| g.id.clone());
                }
                if seen_roots.insert(root.clone()) {
                    roots.push((root, Some(g.id.clone())));
                }
            }
        }
    }

    // 3. Common default locations fallback.
    let home = crate::model::home();
    let defaults = [
        home.join("Games/World of Warcraft"),
        home.join("Games/battlenet/drive_c/Program Files (x86)/World of Warcraft"),
        PathBuf::from("C:/Program Files (x86)/World of Warcraft"),
        PathBuf::from("C:/Program Files/World of Warcraft"),
    ];
    for p in defaults {
        if let Some(root) = normalize_wow_root(&p) {
            if seen_roots.insert(root.clone()) {
                roots.push((root, None));
            }
        }
    }

    let mut out = Vec::new();
    let mut id_counts: BTreeMap<String, usize> = BTreeMap::new();
    for (root, fallback_gid) in roots {
        for &(subdir, flavor, label) in FLAVORS {
            let fdir = root.join(subdir);
            if !fdir.is_dir() {
                continue;
            }
            let count = id_counts.entry(flavor.to_string()).or_insert(0);
            *count += 1;
            let id = if *count == 1 {
                flavor.to_string()
            } else {
                format!("{flavor}#{count}")
            };
            let game_id = game_by_flavor_dir
                .get(&fdir)
                .or_else(|| game_by_root.get(&root))
                .cloned()
                .or_else(|| fallback_gid.clone());
            out.push(WowFlavor {
                id,
                name: label.to_string(),
                flavor: flavor.to_string(),
                subdir: subdir.to_string(),
                root: root.clone(),
                addons_dir: fdir.join("Interface/AddOns"),
                flavor_dir: fdir,
                game_id,
            });
        }
    }
    out
}

/// Normalize a path that might be either the WoW root or a flavor subfolder (`_retail_`, `Interface/AddOns`, etc.).
fn normalize_wow_root(p: &Path) -> Option<PathBuf> {
    if !p.is_dir() {
        return None;
    }
    if FLAVORS.iter().any(|(sub, _, _)| p.join(sub).is_dir()) {
        return Some(p.to_path_buf());
    }
    let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("");
    if FLAVORS.iter().any(|(sub, _, _)| *sub == name) {
        return p.parent().map(Path::to_path_buf);
    }
    // User might have pointed directly at Interface/AddOns or Interface
    for ancestor in p.ancestors().take(4) {
        if FLAVORS.iter().any(|(sub, _, _)| ancestor.join(sub).is_dir()) {
            return Some(ancestor.to_path_buf());
        }
    }
    None
}

pub fn load_manifest(addons_dir: &Path) -> AddonManifest {
    fs::read_to_string(addons_dir.join(MANIFEST_FILE))
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default()
}

pub fn save_manifest(addons_dir: &Path, m: &AddonManifest) -> Result<(), String> {
    fs::create_dir_all(addons_dir).map_err(|e| e.to_string())?;
    let text = serde_json::to_string_pretty(m).map_err(|e| e.to_string())?;
    fs::write(addons_dir.join(MANIFEST_FILE), text).map_err(|e| e.to_string())
}

fn scan_folder_tocs(dir: &Path, flavor: &str) -> BTreeMap<String, TocInfo> {
    let mut map = BTreeMap::new();
    let Ok(entries) = fs::read_dir(dir) else { return map };
    for e in entries.flatten() {
        let p = e.path();
        if !p.is_dir() {
            continue;
        }
        let name = e.file_name().to_string_lossy().to_string();
        if name.starts_with('.') || name.starts_with("Blizzard_") {
            continue;
        }
        if let Some(toc_path) = find_toc(&p, &name, flavor) {
            if let Ok(text) = fs::read_to_string(&toc_path) {
                map.insert(name.clone(), parse_toc(&name, &text));
            }
        }
    }
    map
}

/// List all installed addons (both managed by Lodestone and manually installed) in a WoW flavor.
pub fn list_installed(flavor: &WowFlavor) -> Vec<InstalledAddon> {
    let enabled_tocs = scan_folder_tocs(&flavor.addons_dir, &flavor.flavor);
    let disabled_tocs = scan_folder_tocs(&flavor.addons_dir.join(DISABLED_DIR), &flavor.flavor);
    let manifest = load_manifest(&flavor.addons_dir);

    let mut claimed: HashSet<String> = HashSet::new();
    let mut out: Vec<InstalledAddon> = Vec::new();

    // 1. Managed addons (grouped across all folders extracted from their zip).
    for m in &manifest.addons {
        let mut present_enabled = Vec::new();
        let mut present_disabled = Vec::new();
        let mut first_toc: Option<&TocInfo> = None;
        for f in &m.folders {
            if let Some(t) = enabled_tocs.get(f) {
                present_enabled.push(f.clone());
                if first_toc.is_none() {
                    first_toc = Some(t);
                }
            } else if let Some(t) = disabled_tocs.get(f) {
                present_disabled.push(f.clone());
                if first_toc.is_none() {
                    first_toc = Some(t);
                }
            }
        }
        if present_enabled.is_empty() && present_disabled.is_empty() {
            continue;
        }
        let enabled = !present_enabled.is_empty();
        let mut folders = present_enabled;
        folders.extend(present_disabled);
        for f in &folders {
            claimed.insert(f.clone());
        }
        let curse_id = if m.source == "curseforge" {
            Some(m.project_id.clone())
        } else {
            first_toc.and_then(|t| t.curse_id.clone())
        };
        let wago_id = if m.source == "wago" {
            Some(m.project_id.clone())
        } else {
            first_toc.and_then(|t| t.wago_id.clone())
        };
        let wowi_id = if m.source == "wowinterface" {
            Some(m.project_id.clone())
        } else {
            first_toc.and_then(|t| t.wowi_id.clone())
        };
        out.push(InstalledAddon {
            id: format!("managed:{}:{}", m.source, m.project_id),
            title: m.title.clone(),
            version: if !m.version.is_empty() {
                m.version.clone()
            } else {
                first_toc.map(|t| t.version.clone()).unwrap_or_default()
            },
            author: if !m.author.is_empty() {
                m.author.clone()
            } else {
                first_toc.map(|t| t.author.clone()).unwrap_or_default()
            },
            notes: first_toc.map(|t| t.notes.clone()).unwrap_or_default(),
            folders,
            enabled,
            source: Some(m.source.clone()),
            project_id: Some(m.project_id.clone()),
            curse_id,
            wago_id,
            wowi_id,
            icon: m.icon.clone(),
            url: m.url.clone(),
            update: None,
            update_source: None,
            update_id: None,
        });
    }

    // 2. Unmanaged addons discovered via .toc files.
    let mut push_unmanaged = |folder: &str, toc: &TocInfo, enabled: bool| {
        if claimed.contains(folder) {
            return;
        }
        out.push(InstalledAddon {
            id: format!("folder:{folder}"),
            title: toc.title.clone(),
            version: toc.version.clone(),
            author: toc.author.clone(),
            notes: toc.notes.clone(),
            folders: vec![folder.to_string()],
            enabled,
            source: None,
            project_id: None,
            curse_id: toc.curse_id.clone(),
            wago_id: toc.wago_id.clone(),
            wowi_id: toc.wowi_id.clone(),
            icon: None,
            url: None,
            update: None,
            update_source: None,
            update_id: None,
        });
    };
    for (f, toc) in &enabled_tocs {
        push_unmanaged(f, toc, true);
    }
    for (f, toc) in &disabled_tocs {
        push_unmanaged(f, toc, false);
    }

    out.sort_by(|a, b| a.title.to_ascii_lowercase().cmp(&b.title.to_ascii_lowercase()));
    out
}

fn is_safe_folder_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 200
        && !name.starts_with('.')
        && !name.contains(['/', '\\', '\0'])
        && !name.chars().any(char::is_control)
}

/// Safely extract a WoW addon `.zip` into `addons_dir`, returning the list of top-level addon folders created.
/// Rejects path traversal (`..`), absolute paths, and writes outside `addons_dir`.
pub fn extract_addon_zip(zip_bytes: &[u8], addons_dir: &Path) -> Result<Vec<String>, String> {
    fs::create_dir_all(addons_dir).map_err(|e| e.to_string())?;
    let cursor = std::io::Cursor::new(zip_bytes);
    let mut archive = zip::ZipArchive::new(cursor).map_err(|e| format!("Invalid addon zip: {e}"))?;

    // First pass: validate every entry path and collect top-level folders.
    let mut top_folders: Vec<String> = Vec::new();
    let mut seen_folders: HashSet<String> = HashSet::new();
    for i in 0..archive.len() {
        let entry = archive.by_index(i).map_err(|e| e.to_string())?;
        let raw = entry.name().map_err(|e| e.to_string())?.replace('\\', "/");
        if raw.is_empty() || raw.starts_with('/') {
            return Err(format!("Refused zip with unsafe path: {raw:?}"));
        }
        let rel = Path::new(&raw);
        let mut first: Option<String> = None;
        for c in rel.components() {
            match c {
                Component::Normal(seg) => {
                    let s = seg.to_string_lossy();
                    if first.is_none() {
                        first = Some(s.into_owned());
                    }
                }
                Component::CurDir => {}
                Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                    return Err(format!("Refused zip with unsafe path traversal: {raw:?}"));
                }
            }
        }
        if let Some(top) = first {
            if top == "__MACOSX" || top.starts_with('.') {
                continue;
            }
            if !is_safe_folder_name(&top) {
                return Err(format!("Refused zip with unsafe addon folder: {top:?}"));
            }
            if seen_folders.insert(top.clone()) {
                top_folders.push(top);
            }
        }
    }

    if top_folders.is_empty() {
        return Err("Addon archive did not contain any addon folders".into());
    }

    // Remove existing copies of those top-level folders so stale files don't linger on update.
    let disabled_root = addons_dir.join(DISABLED_DIR);
    for folder in &top_folders {
        let active = addons_dir.join(folder);
        if active.exists() {
            let _ = fs::remove_dir_all(&active);
        }
        let disabled = disabled_root.join(folder);
        if disabled.exists() {
            let _ = fs::remove_dir_all(&disabled);
        }
    }

    // Second pass: extract files into addons_dir.
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
        let raw = entry.name().map_err(|e| e.to_string())?.replace('\\', "/");
        let rel = Path::new(&raw);
        let top = rel
            .components()
            .find_map(|c| match c {
                Component::Normal(s) => Some(s.to_string_lossy().into_owned()),
                _ => None,
            })
            .unwrap_or_default();
        if top.is_empty() || top == "__MACOSX" || top.starts_with('.') {
            continue;
        }
        let dest = addons_dir.join(rel);
        if entry.is_dir() || raw.ends_with('/') {
            fs::create_dir_all(&dest).map_err(|e| e.to_string())?;
        } else {
            if let Some(parent) = dest.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let mut buf = Vec::new();
            entry.read_to_end(&mut buf).map_err(|e| e.to_string())?;
            fs::write(&dest, &buf).map_err(|e| e.to_string())?;
        }
    }

    top_folders.sort();
    Ok(top_folders)
}

/// Enable or disable an addon by moving its folders between `Interface/AddOns/` and `Interface/AddOns/.disabled/`.
pub fn toggle_addon(flavor: &WowFlavor, addon_id: &str, enable: bool) -> Result<(), String> {
    let installed = list_installed(flavor);
    let addon = installed
        .into_iter()
        .find(|a| a.id == addon_id)
        .ok_or_else(|| "Addon not found".to_string())?;
    let disabled_root = flavor.addons_dir.join(DISABLED_DIR);
    if !enable {
        fs::create_dir_all(&disabled_root).map_err(|e| e.to_string())?;
    }
    for folder in &addon.folders {
        if !is_safe_folder_name(folder) {
            continue;
        }
        let active = flavor.addons_dir.join(folder);
        let disabled = disabled_root.join(folder);
        if enable {
            if disabled.is_dir() && !active.exists() {
                fs::rename(&disabled, &active).map_err(|e| e.to_string())?;
            }
        } else if active.is_dir() && !disabled.exists() {
            fs::rename(&active, &disabled).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

/// Remove an addon's folders and delete its manifest entry if managed.
pub fn remove_addon(flavor: &WowFlavor, addon_id: &str) -> Result<(), String> {
    let installed = list_installed(flavor);
    let addon = installed
        .into_iter()
        .find(|a| a.id == addon_id)
        .ok_or_else(|| "Addon not found".to_string())?;
    let disabled_root = flavor.addons_dir.join(DISABLED_DIR);
    for folder in &addon.folders {
        if !is_safe_folder_name(folder) {
            continue;
        }
        let active = flavor.addons_dir.join(folder);
        if active.is_dir() {
            fs::remove_dir_all(&active).map_err(|e| e.to_string())?;
        }
        let disabled = disabled_root.join(folder);
        if disabled.is_dir() {
            fs::remove_dir_all(&disabled).map_err(|e| e.to_string())?;
        }
    }
    if let (Some(src), Some(pid)) = (&addon.source, &addon.project_id) {
        let mut manifest = load_manifest(&flavor.addons_dir);
        manifest.addons.retain(|m| !(m.source == *src && m.project_id == *pid));
        save_manifest(&flavor.addons_dir, &manifest)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn strips_wow_color_codes() {
        assert_eq!(strip_wow_colors("|cff00ff00Details!|r Damage Meter"), "Details! Damage Meter");
        assert_eq!(strip_wow_colors("|cFFFFD100Deadly Boss Mods|r"), "Deadly Boss Mods");
        assert_eq!(strip_wow_colors("Plain Title"), "Plain Title");
    }

    #[test]
    fn parses_toc_metadata_and_ids() {
        let toc = "\u{feff}## Interface: 110002\n\
            ## Title: |cff00ccffWeakAuras|r\n\
            ## Version: 5.17.1\n\
            ## Author: The WeakAuras Team\n\
            ## Notes: A powerful, comprehensive utility\n\
            ## X-Curse-Project-ID: 65387\n\
            ## X-Wago-ID: VBNBxKx5\n\
            ## X-WoWI-ID: 24910\n\
            ## Dependencies: WeakAurasArchive\n";
        let info = parse_toc("WeakAuras", toc);
        assert_eq!(info.title, "WeakAuras");
        assert_eq!(info.version, "5.17.1");
        assert_eq!(info.author, "The WeakAuras Team");
        assert_eq!(info.curse_id.as_deref(), Some("65387"));
        assert_eq!(info.wago_id.as_deref(), Some("VBNBxKx5"));
        assert_eq!(info.wowi_id.as_deref(), Some("24910"));
        assert_eq!(info.deps, vec!["WeakAurasArchive"]);
    }

    #[test]
    fn extract_addon_zip_rejects_path_traversal() {
        let mut buf = Vec::new();
        {
            let mut zw = zip::ZipWriter::new(std::io::Cursor::new(&mut buf));
            let opts = zip::write::SimpleFileOptions::default();
            zw.start_file("../evil.txt", opts).unwrap();
            zw.write_all(b"nope").unwrap();
            zw.finish().unwrap();
        }
        let tmp = std::env::temp_dir().join(format!("lodestone-wow-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        let err = extract_addon_zip(&buf, &tmp).unwrap_err();
        assert!(err.contains("unsafe path"));
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn extract_toggle_and_remove_addon_lifecycle() {
        let mut buf = Vec::new();
        {
            let mut zw = zip::ZipWriter::new(std::io::Cursor::new(&mut buf));
            let opts = zip::write::SimpleFileOptions::default();
            zw.start_file("MyAddon/MyAddon.toc", opts).unwrap();
            zw.write_all(b"## Title: My Addon\n## Version: 1.0.0\n## X-WoWI-ID: 1234\n").unwrap();
            zw.start_file("MyAddon/init.lua", opts).unwrap();
            zw.write_all(b"print('hi')").unwrap();
            zw.finish().unwrap();
        }
        let tmp = std::env::temp_dir().join(format!("lodestone-wow-life-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        let addons_dir = tmp.join("_retail_/Interface/AddOns");
        let folders = extract_addon_zip(&buf, &addons_dir).unwrap();
        assert_eq!(folders, vec!["MyAddon"]);
        assert!(addons_dir.join("MyAddon/init.lua").is_file());

        let flavor = WowFlavor {
            id: "retail".into(),
            name: "Retail".into(),
            flavor: "retail".into(),
            subdir: "_retail_".into(),
            root: tmp.clone(),
            flavor_dir: tmp.join("_retail_"),
            addons_dir: addons_dir.clone(),
            game_id: None,
        };
        let list = list_installed(&flavor);
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].title, "My Addon");
        assert!(list[0].enabled);

        toggle_addon(&flavor, &list[0].id, false).unwrap();
        let list2 = list_installed(&flavor);
        assert!(!list2[0].enabled);
        assert!(addons_dir.join(".disabled/MyAddon/init.lua").is_file());

        toggle_addon(&flavor, &list2[0].id, true).unwrap();
        assert!(addons_dir.join("MyAddon/init.lua").is_file());

        remove_addon(&flavor, &list[0].id).unwrap();
        assert!(list_installed(&flavor).is_empty());
        let _ = fs::remove_dir_all(&tmp);
    }
}
