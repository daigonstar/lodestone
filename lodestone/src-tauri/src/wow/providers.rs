//! WoW addon providers: WoWInterface (no key), CurseForge (personal key), and Wago Addons (personal key).

use super::install::{
    extract_addon_zip, load_manifest, save_manifest, InstalledAddon, ManagedAddon, WowFlavor,
};
use crate::net;
use crate::settings;
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

const CF: &str = "https://api.curseforge.com/v1";
const CF_WOW: u32 = 1;
const CF_ADDONS_CLASS: u32 = 1;
const WOWI: &str = "https://api.mmoui.com/v4/game/WOW";
const WAGO: &str = "https://addons.wago.io/api/external/addons";

#[derive(Debug, Clone, Serialize, Default)]
pub struct SearchHit {
    pub source: String,
    pub id: String,
    pub title: String,
    pub description: String,
    pub author: String,
    pub version: String,
    pub icon: Option<String>,
    pub downloads: u64,
    pub url: String,
}

#[derive(Clone)]
struct WowiEntry {
    id: String,
    title: String,
    author: String,
    version: String,
    downloads: u64,
    url: String,
    folders: Vec<String>,
    search_blob: String,
}

static WOWI_CACHE: OnceLock<Mutex<Option<(Instant, Vec<WowiEntry>)>>> = OnceLock::new();

fn enc(s: &str) -> String {
    urlencoding::encode(s).into_owned()
}

fn cf_key() -> Result<String, String> {
    let k = settings::load().curseforge_api_key;
    if k.trim().is_empty() {
        Err("CurseForge needs an API key. Add one in Settings → Library & stores (free at console.curseforge.com).".into())
    } else {
        Ok(k.trim().to_string())
    }
}

fn wago_key() -> Result<String, String> {
    let k = settings::load().wago_api_key;
    if k.trim().is_empty() {
        Err("Wago Addons needs a personal API key. Add one in Settings → Library & stores (addons.wago.io).".into())
    } else {
        Ok(k.trim().to_string())
    }
}

/// Map Lodestone's WoW flavor to CurseForge's `gameVersionTypeId` (used for filtering).
fn cf_version_type(flavor: &str) -> Option<u32> {
    match flavor {
        "retail" | "ptr" | "beta" => Some(517),
        "classic_era" | "anniversary" => Some(67408),
        "classic" | "classic_ptr" => Some(79434),
        _ => None,
    }
}

/// Map Lodestone's WoW flavor to Wago's `game_version` query parameter.
fn wago_flavor(flavor: &str) -> &'static str {
    match flavor {
        "classic_era" | "anniversary" => "classic",
        "classic" | "classic_ptr" => "mists",
        _ => "retail",
    }
}

async fn wowi_catalog() -> Result<Vec<WowiEntry>, String> {
    let lock = WOWI_CACHE.get_or_init(|| Mutex::new(None));
    if let Some((at, ref list)) = *lock.lock().unwrap() {
        if at.elapsed() < Duration::from_secs(15 * 60) {
            return Ok(list.clone());
        }
    }
    let resp = net::client()
        .get(format!("{WOWI}/filelist.json"))
        .send()
        .await
        .map_err(|e| format!("WoWInterface: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("WoWInterface returned HTTP {}", resp.status()));
    }
    let arr: Vec<Value> = resp.json().await.map_err(|e| format!("WoWInterface JSON: {e}"))?;
    let mut entries = Vec::with_capacity(arr.len());
    for item in arr {
        let id = item["id"].as_u64().map(|n| n.to_string()).unwrap_or_default();
        if id.is_empty() {
            continue;
        }
        let title = item["title"].as_str().unwrap_or("").to_string();
        let author = item["author"].as_str().unwrap_or("").to_string();
        let version = item["version"].as_str().unwrap_or("").to_string();
        let downloads = item["downloads"].as_u64().unwrap_or(0);
        let url = item["fileInfoUri"]
            .as_str()
            .unwrap_or("")
            .to_string();
        let folders: Vec<String> = item["addons"]
            .as_array()
            .map(|a| {
                a.iter()
                    .filter_map(|x| x["path"].as_str().map(str::to_string))
                    .collect()
            })
            .unwrap_or_default();
        let search_blob = format!(
            "{} {} {}",
            title.to_ascii_lowercase(),
            author.to_ascii_lowercase(),
            folders.join(" ").to_ascii_lowercase()
        );
        entries.push(WowiEntry {
            id,
            title,
            author,
            version,
            downloads,
            url,
            folders,
            search_blob,
        });
    }
    entries.sort_by(|a, b| b.downloads.cmp(&a.downloads));
    *lock.lock().unwrap() = Some((Instant::now(), entries.clone()));
    Ok(entries)
}

// ---------------- search ----------------

pub async fn search(source: &str, flavor: &WowFlavor, query: &str, offset: u32) -> Result<Vec<SearchHit>, String> {
    match source {
        "wowinterface" => search_wowi(query, offset).await,
        "curseforge" => search_cf(flavor, query, offset).await,
        "wago" => search_wago(flavor, query, offset).await,
        _ => Err(format!("Unknown WoW addon source: {source}")),
    }
}

async fn search_wowi(query: &str, offset: u32) -> Result<Vec<SearchHit>, String> {
    let catalog = wowi_catalog().await?;
    let terms: Vec<String> = query
        .split_whitespace()
        .map(|t| t.to_ascii_lowercase())
        .collect();
    let hits: Vec<SearchHit> = catalog
        .iter()
        .filter(|e| terms.is_empty() || terms.iter().all(|t| e.search_blob.contains(t)))
        .skip(offset as usize)
        .take(24)
        .map(|e| SearchHit {
            source: "wowinterface".into(),
            id: e.id.clone(),
            title: e.title.clone(),
            description: if e.folders.is_empty() {
                String::new()
            } else {
                format!("Folders: {}", e.folders.iter().take(4).cloned().collect::<Vec<_>>().join(", "))
            },
            author: e.author.clone(),
            version: e.version.clone(),
            icon: None,
            downloads: e.downloads,
            url: e.url.clone(),
        })
        .collect();
    Ok(hits)
}

async fn search_cf(flavor: &WowFlavor, query: &str, offset: u32) -> Result<Vec<SearchHit>, String> {
    let key = cf_key()?;
    let mut url = format!(
        "{CF}/mods/search?gameId={CF_WOW}&classId={CF_ADDONS_CLASS}&sortField=2&sortOrder=desc&pageSize=24&index={offset}"
    );
    if let Some(vt) = cf_version_type(&flavor.flavor) {
        url.push_str(&format!("&gameVersionTypeId={vt}"));
    }
    if !query.trim().is_empty() {
        url.push_str(&format!("&searchFilter={}", enc(query.trim())));
    }
    let resp = net::client()
        .get(&url)
        .header("x-api-key", key)
        .send()
        .await
        .map_err(|e| format!("CurseForge: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("CurseForge returned HTTP {}", resp.status()));
    }
    let v: Value = resp.json().await.map_err(|e| format!("CurseForge JSON: {e}"))?;
    let hits = v["data"]
        .as_array()
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .map(|m| {
            let latest_ver = m["latestFiles"]
                .as_array()
                .and_then(|arr| arr.first())
                .and_then(|f| f["displayName"].as_str())
                .unwrap_or("")
                .to_string();
            SearchHit {
                source: "curseforge".into(),
                id: m["id"].as_u64().map(|n| n.to_string()).unwrap_or_default(),
                title: m["name"].as_str().unwrap_or("").into(),
                description: m["summary"].as_str().unwrap_or("").into(),
                author: m["authors"]
                    .as_array()
                    .and_then(|a| a.first())
                    .and_then(|x| x["name"].as_str())
                    .unwrap_or("")
                    .into(),
                version: latest_ver,
                icon: m["logo"]["thumbnailUrl"].as_str().map(str::to_string),
                downloads: m["downloadCount"].as_u64().unwrap_or(0),
                url: m["links"]["websiteUrl"].as_str().unwrap_or("").into(),
            }
        })
        .collect();
    Ok(hits)
}

async fn search_wago(flavor: &WowFlavor, query: &str, offset: u32) -> Result<Vec<SearchHit>, String> {
    let key = wago_key()?;
    let gv = wago_flavor(&flavor.flavor);
    let mut url = format!("{WAGO}/_search?game_version={gv}");
    if !query.trim().is_empty() {
        url.push_str(&format!("&query={}", enc(query.trim())));
    }
    let resp = net::client()
        .get(&url)
        .header("Authorization", format!("Bearer {key}"))
        .send()
        .await
        .map_err(|e| format!("Wago Addons: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Wago Addons returned HTTP {}", resp.status()));
    }
    let v: Value = resp.json().await.map_err(|e| format!("Wago Addons JSON: {e}"))?;
    let arr = v["data"]
        .as_array()
        .or_else(|| v.as_array())
        .cloned()
        .unwrap_or_default();
    let hits = arr
        .into_iter()
        .skip(offset as usize)
        .take(24)
        .map(|m| {
            let slug = m["slug"].as_str().unwrap_or("");
            let id = m["id"].as_str().unwrap_or("").to_string();
            let version = m["recent_release"]["stable"]["label"]
                .as_str()
                .or_else(|| m["recent_release"]["beta"]["label"].as_str())
                .unwrap_or("")
                .to_string();
            SearchHit {
                source: "wago".into(),
                id: id.clone(),
                title: m["display_name"].as_str().or_else(|| m["name"].as_str()).unwrap_or("").into(),
                description: m["summary"].as_str().unwrap_or("").into(),
                author: m["authors"]
                    .as_array()
                    .and_then(|a| a.first())
                    .and_then(|s| s.as_str())
                    .unwrap_or("")
                    .into(),
                version,
                icon: m["thumbnail"].as_str().map(str::to_string),
                downloads: m["downloads"].as_u64().unwrap_or(0),
                url: m["website_url"]
                    .as_str()
                    .map(str::to_string)
                    .unwrap_or_else(|| {
                        if !slug.is_empty() {
                            format!("https://addons.wago.io/addons/{slug}")
                        } else {
                            format!("https://addons.wago.io/addons/{id}")
                        }
                    }),
            }
        })
        .collect();
    Ok(hits)
}

// ---------------- install / update ----------------

fn pick_cf_file<'a>(files: &'a [Value], flavor: &str) -> Option<&'a Value> {
    let want_vt = cf_version_type(flavor);
    // Prefer files matching the target gameVersionTypeId (via sortableGameVersions) and releaseType == 1 (Release).
    let matches_flavor = |f: &&Value| -> bool {
        let Some(vt) = want_vt else { return true };
        f["sortableGameVersions"]
            .as_array()
            .map(|a| a.iter().any(|g| g["gameVersionTypeId"].as_u64() == Some(vt as u64)))
            .unwrap_or(false)
    };
    files
        .iter()
        .filter(|f| f["downloadUrl"].as_str().is_some())
        .filter(|f| matches_flavor(f) && f["releaseType"].as_u64() == Some(1))
        .max_by_key(|f| f["id"].as_u64().unwrap_or(0))
        .or_else(|| {
            files
                .iter()
                .filter(|f| f["downloadUrl"].as_str().is_some() && matches_flavor(f))
                .max_by_key(|f| f["id"].as_u64().unwrap_or(0))
        })
        .or_else(|| {
            files
                .iter()
                .filter(|f| f["downloadUrl"].as_str().is_some())
                .max_by_key(|f| f["id"].as_u64().unwrap_or(0))
        })
}

pub async fn install_addon(source: &str, flavor: &WowFlavor, project_id: &str) -> Result<ManagedAddon, String> {
    let (title, version, author, icon, url, download_url) = match source {
        "wowinterface" => {
            let resp = net::client()
                .get(format!("{WOWI}/filedetails/{}.json", enc(project_id)))
                .send()
                .await
                .map_err(|e| format!("WoWInterface: {e}"))?;
            if !resp.status().is_success() {
                return Err(format!("WoWInterface returned HTTP {}", resp.status()));
            }
            let arr: Vec<Value> = resp.json().await.map_err(|e| format!("WoWInterface JSON: {e}"))?;
            let item = arr.first().ok_or("Addon not found on WoWInterface")?;
            let dl = item["downloadUri"]
                .as_str()
                .ok_or("WoWInterface did not provide a download link")?
                .to_string();
            let title = item["title"].as_str().unwrap_or(project_id).to_string();
            let version = item["version"].as_str().unwrap_or("").to_string();
            let author = item["author"].as_str().unwrap_or("").to_string();
            let icon = item["images"]
                .as_array()
                .and_then(|a| a.first())
                .and_then(|x| x["thumbUrl"].as_str())
                .map(str::to_string);
            let url = format!("https://www.wowinterface.com/downloads/info{project_id}.html");
            (title, version, author, icon, Some(url), dl)
        }
        "curseforge" => {
            let key = cf_key()?;
            let mod_resp = net::client()
                .get(format!("{CF}/mods/{}", enc(project_id)))
                .header("x-api-key", &key)
                .send()
                .await
                .map_err(|e| format!("CurseForge: {e}"))?;
            if !mod_resp.status().is_success() {
                return Err(format!("CurseForge returned HTTP {}", mod_resp.status()));
            }
            let mod_v: Value = mod_resp.json().await.map_err(|e| format!("CurseForge JSON: {e}"))?;
            let m = &mod_v["data"];
            let mut files_url = format!("{CF}/mods/{}/files?pageSize=25", enc(project_id));
            if let Some(vt) = cf_version_type(&flavor.flavor) {
                files_url.push_str(&format!("&gameVersionTypeId={vt}"));
            }
            let files_resp = net::client()
                .get(&files_url)
                .header("x-api-key", &key)
                .send()
                .await
                .map_err(|e| format!("CurseForge files: {e}"))?;
            let files_v: Value = files_resp.json().await.map_err(|e| format!("CurseForge files JSON: {e}"))?;
            let files = files_v["data"].as_array().cloned().unwrap_or_default();
            let picked = pick_cf_file(&files, &flavor.flavor)
                .or_else(|| m["latestFiles"].as_array().and_then(|a| pick_cf_file(a, &flavor.flavor)))
                .ok_or("No compatible downloadable file found on CurseForge for this WoW flavor")?;
            let dl = picked["downloadUrl"]
                .as_str()
                .ok_or("This addon's author disabled third-party downloads on CurseForge")?
                .to_string();
            let title = m["name"].as_str().unwrap_or(project_id).to_string();
            let version = picked["displayName"]
                .as_str()
                .or_else(|| picked["fileName"].as_str())
                .unwrap_or("")
                .to_string();
            let author = m["authors"]
                .as_array()
                .and_then(|a| a.first())
                .and_then(|x| x["name"].as_str())
                .unwrap_or("")
                .to_string();
            let icon = m["logo"]["thumbnailUrl"].as_str().map(str::to_string);
            let url = m["links"]["websiteUrl"].as_str().map(str::to_string);
            (title, version, author, icon, url, dl)
        }
        "wago" => {
            let key = wago_key()?;
            let gv = wago_flavor(&flavor.flavor);
            let resp = net::client()
                .get(format!("{WAGO}/{}?game_version={gv}", enc(project_id)))
                .header("Authorization", format!("Bearer {key}"))
                .send()
                .await
                .map_err(|e| format!("Wago Addons: {e}"))?;
            if !resp.status().is_success() {
                return Err(format!("Wago Addons returned HTTP {}", resp.status()));
            }
            let m: Value = resp.json().await.map_err(|e| format!("Wago Addons JSON: {e}"))?;
            let rel = m["recent_release"]["stable"]
                .as_object()
                .or_else(|| m["recent_release"]["beta"].as_object())
                .ok_or("No compatible release found on Wago Addons for this WoW flavor")?;
            let dl = rel
                .get("download_link")
                .or_else(|| rel.get("link"))
                .and_then(|v| v.as_str())
                .ok_or("Wago Addons did not provide a download link")?
                .to_string();
            let title = m["display_name"].as_str().or_else(|| m["name"].as_str()).unwrap_or(project_id).to_string();
            let version = rel.get("label").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let author = m["authors"]
                .as_array()
                .and_then(|a| a.first())
                .and_then(|s| s.as_str())
                .unwrap_or("")
                .to_string();
            let icon = m["thumbnail"].as_str().map(str::to_string);
            let url = m["website_url"].as_str().map(str::to_string);
            (title, version, author, icon, url, dl)
        }
        _ => return Err(format!("Unknown WoW addon source: {source}")),
    };

    let bytes = net::client()
        .get(&download_url)
        .send()
        .await
        .map_err(|e| format!("Download failed: {e}"))?
        .error_for_status()
        .map_err(|e| format!("Download error: {e}"))?
        .bytes()
        .await
        .map_err(|e| format!("Download read failed: {e}"))?;

    let folders = extract_addon_zip(&bytes, &flavor.addons_dir)?;

    let entry = ManagedAddon {
        source: source.to_string(),
        project_id: project_id.to_string(),
        title,
        version,
        author,
        icon,
        url,
        folders,
    };

    let mut manifest = load_manifest(&flavor.addons_dir);
    manifest
        .addons
        .retain(|m| !(m.source == entry.source && m.project_id == entry.project_id));
    manifest.addons.push(entry.clone());
    save_manifest(&flavor.addons_dir, &manifest)?;

    Ok(entry)
}

// ---------------- update checks ----------------

/// Check for updates on all installed addons that have a WoWInterface, CurseForge, or Wago ID.
pub async fn check_updates(flavor: &WowFlavor, mut addons: Vec<InstalledAddon>) -> Vec<InstalledAddon> {
    // 1. WoWInterface: free, batch via cached catalog.
    let wowi_ids: Vec<String> = addons
        .iter()
        .filter_map(|a| a.wowi_id.clone())
        .collect();
    if !wowi_ids.is_empty() {
        if let Ok(catalog) = wowi_catalog().await {
            let by_id: HashMap<&str, &WowiEntry> = catalog.iter().map(|e| (e.id.as_str(), e)).collect();
            for a in &mut addons {
                if let Some(ref wid) = a.wowi_id {
                    if let Some(e) = by_id.get(wid.as_str()) {
                        if !e.version.is_empty() && e.version != a.version && a.update.is_none() {
                            a.update = Some(e.version.clone());
                            a.update_source = Some("wowinterface".into());
                            a.update_id = Some(wid.clone());
                        }
                    }
                }
            }
        }
    }

    // 2. CurseForge: batch POST /v1/mods if the user configured a CurseForge API key.
    let cf_ids: Vec<u64> = addons
        .iter()
        .filter_map(|a| a.curse_id.as_deref().and_then(|s| s.parse::<u64>().ok()))
        .collect();
    if !cf_ids.is_empty() {
        if let Ok(key) = cf_key() {
            if let Ok(resp) = net::client()
                .post(format!("{CF}/mods"))
                .header("x-api-key", key)
                .json(&json!({ "modIds": cf_ids }))
                .send()
                .await
            {
                if let Ok(v) = resp.json::<Value>().await {
                    let mut latest_by_id: HashMap<String, String> = HashMap::new();
                    if let Some(arr) = v["data"].as_array() {
                        for m in arr {
                            let id = m["id"].as_u64().map(|n| n.to_string()).unwrap_or_default();
                            if let Some(files) = m["latestFiles"].as_array() {
                                if let Some(f) = pick_cf_file(files, &flavor.flavor) {
                                    if let Some(ver) = f["displayName"].as_str().or_else(|| f["fileName"].as_str()) {
                                        latest_by_id.insert(id, ver.to_string());
                                    }
                                }
                            }
                        }
                    }
                    for a in &mut addons {
                        if let Some(ref cid) = a.curse_id {
                            if let Some(latest) = latest_by_id.get(cid) {
                                if !latest.is_empty() && latest != &a.version {
                                    a.update = Some(latest.clone());
                                    a.update_source = Some("curseforge".into());
                                    a.update_id = Some(cid.clone());
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // 3. Wago Addons: check addons with X-Wago-ID if the user configured a Wago API key.
    if let Ok(key) = wago_key() {
        let gv = wago_flavor(&flavor.flavor);
        for a in &mut addons {
            if a.update.is_some() {
                continue;
            }
            let Some(ref wid) = a.wago_id else { continue };
            if let Ok(resp) = net::client()
                .get(format!("{WAGO}/{}?game_version={gv}", enc(wid)))
                .header("Authorization", format!("Bearer {key}"))
                .send()
                .await
            {
                if let Ok(m) = resp.json::<Value>().await {
                    let latest = m["recent_release"]["stable"]["label"]
                        .as_str()
                        .or_else(|| m["recent_release"]["beta"]["label"].as_str())
                        .unwrap_or("");
                    if !latest.is_empty() && latest != a.version {
                        a.update = Some(latest.to_string());
                        a.update_source = Some("wago".into());
                        a.update_id = Some(wid.clone());
                    }
                }
            }
        }
    }

    addons
}
