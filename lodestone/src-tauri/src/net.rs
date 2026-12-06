use std::sync::OnceLock;
use std::time::Duration;

pub fn client() -> &'static reqwest::Client {
    static C: OnceLock<reqwest::Client> = OnceLock::new();
    C.get_or_init(|| {
        reqwest::Client::builder()
            // Modrinth asks API clients for a descriptive user agent.
            .user_agent(concat!("lodestone-launcher/", env!("CARGO_PKG_VERSION")))
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(300))
            .build()
            .expect("http client")
    })
}

/// An error as text, safe to show or log. Network errors repeat the address they were for, and some
/// addresses carry a secret in their query (the Steam Web API key goes in `?key=`), so the query part
/// of every web address in the message is replaced with "?…".
pub fn err(e: impl std::fmt::Display) -> String {
    hide_queries(&e.to_string())
}

pub fn hide_queries(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(i) = rest.find("http") {
        let (before, from) = rest.split_at(i);
        out.push_str(before);
        // The address runs until whitespace or a closing bracket/quote.
        let end = from.find(|c: char| c.is_whitespace() || matches!(c, ')' | '"' | '\'' | '>')).unwrap_or(from.len());
        let url = &from[..end];
        match url.find('?') {
            Some(q) if url.starts_with("http://") || url.starts_with("https://") => {
                out.push_str(&url[..q]);
                out.push_str("?…");
            }
            _ => out.push_str(url),
        }
        rest = &from[end..];
    }
    out.push_str(rest);
    out
}

/// Check a downloaded GitHub release file against the SHA-256 checksum GitHub publishes for it (the
/// asset's `digest`, "sha256:<hex>"), so a corrupted or swapped download is never installed or run.
/// Releases uploaded before GitHub kept checksums have none; those are accepted as before.
pub fn verify_release_file(asset: &serde_json::Value, bytes: &[u8]) -> Result<(), String> {
    use sha2::{Digest, Sha256};
    let Some(want) = asset["digest"].as_str().and_then(|d| d.strip_prefix("sha256:")) else { return Ok(()) };
    let got: String = Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect();
    if got.eq_ignore_ascii_case(want) {
        Ok(())
    } else {
        Err(format!("{} didn't match GitHub's published checksum, so it wasn't installed", asset["name"].as_str().unwrap_or("The download")))
    }
}

/// How long a GitHub release list is reused without asking again. Lodestone's update check, Beacon and
/// Kiln all read the same list, and GitHub allows only 60 anonymous requests an hour per address.
const RELEASES_FRESH_SECS: u64 = 180;

#[derive(serde::Serialize, serde::Deserialize)]
struct CachedList {
    etag: Option<String>,
    fetched: u64,
    body: serde_json::Value,
}

fn release_cache_file(url: &str) -> std::path::PathBuf {
    let name: String = url.chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '_' }).collect();
    crate::state::data_dir().join("release-cache").join(format!("{}.json", name.chars().take(120).collect::<String>()))
}

fn is_fresh(fetched: u64, now: u64) -> bool {
    now.saturating_sub(fetched) < RELEASES_FRESH_SECS
}

/// A repository's list of GitHub releases, shared by everything that needs it. A copy fetched in the
/// last few minutes is reused; an older one is re-checked with its ETag (GitHub answers "not modified"
/// without counting it against the rate limit). If GitHub refuses or can't be reached, the last copy is
/// returned quietly instead of an error. The copy is public release data and holds no sign-in data.
pub async fn get_releases(url: &str) -> Result<serde_json::Value, String> {
    // One lookup at a time, so several callers at start-up make a single request between them.
    static GATE: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
    let _gate = GATE.lock().await;
    let file = release_cache_file(url);
    let cached: Option<CachedList> = std::fs::read_to_string(&file).ok().and_then(|t| serde_json::from_str(&t).ok());
    let now = crate::state::now();
    if let Some(c) = &cached {
        if is_fresh(c.fetched, now) {
            return Ok(c.body.clone());
        }
    }
    let mut rb = client().get(url).header("accept", "application/vnd.github+json");
    if let Some(tag) = cached.as_ref().and_then(|c| c.etag.as_deref()) {
        rb = rb.header("if-none-match", tag);
    }
    let save = |c: &CachedList| {
        if let (Some(dir), Ok(txt)) = (file.parent(), serde_json::to_vec(c)) {
            let _ = std::fs::create_dir_all(dir);
            let _ = crate::os::write_private(&file, &txt);
        }
    };
    match rb.send().await {
        Ok(r) if r.status() == reqwest::StatusCode::NOT_MODIFIED && cached.is_some() => {
            let mut c = cached.unwrap();
            c.fetched = now;
            save(&c);
            Ok(c.body)
        }
        Ok(r) if r.status().is_success() => {
            let etag = r.headers().get("etag").and_then(|v| v.to_str().ok()).map(String::from);
            let body: serde_json::Value = r.json().await.map_err(err)?;
            save(&CachedList { etag, fetched: now, body: body.clone() });
            Ok(body)
        }
        Ok(r) => match cached {
            Some(c) => Ok(c.body),
            None if r.status() == reqwest::StatusCode::FORBIDDEN || r.status() == reqwest::StatusCode::TOO_MANY_REQUESTS => {
                Err("GitHub is limiting requests from this connection for now (up to an hour). Try again later.".into())
            }
            None => Err(format!("{} from {}", r.status(), url.split('?').next().unwrap_or(url))),
        },
        Err(e) => match cached {
            Some(c) => Ok(c.body),
            None => Err(err(e)),
        },
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn release_copies_stay_fresh_briefly() {
        assert!(super::is_fresh(1000, 1100));
        assert!(!super::is_fresh(1000, 1000 + super::RELEASES_FRESH_SECS));
        assert!(super::release_cache_file("https://api.github.com/repos/a/b/releases?per_page=100").ends_with("https___api_github_com_repos_a_b_releases_per_page_100.json"));
    }

    #[test]
    fn checks_release_files_against_githubs_checksum() {
        let asset = |d: &str| serde_json::json!({ "name": "tool", "digest": d });
        // sha256("hello")
        let good = "sha256:2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824";
        assert!(super::verify_release_file(&asset(good), b"hello").is_ok());
        assert!(super::verify_release_file(&asset(good), b"hellO").is_err());
        assert!(super::verify_release_file(&serde_json::json!({ "name": "old" }), b"anything").is_ok());
    }

    #[test]
    fn hides_keys_in_error_messages() {
        let e = "error sending request for url (https://api.steampowered.com/ISteamUser/GetFriendList/v1/?key=ABC123&steamid=7656)";
        assert_eq!(super::hide_queries(e), "error sending request for url (https://api.steampowered.com/ISteamUser/GetFriendList/v1/?…)");
        assert_eq!(super::hide_queries("no address here"), "no address here");
        assert_eq!(super::hide_queries("see https://page.invalid/a and http://x.invalid/a?b=1 now"), "see https://page.invalid/a and http://x.invalid/a?… now");
    }
}

pub async fn get_json(url: &str, headers: &[(&str, &str)]) -> Result<serde_json::Value, String> {
    let mut rb = client().get(url);
    for (k, v) in headers {
        rb = rb.header(*k, *v);
    }
    let r = rb.send().await.map_err(err)?;
    let status = r.status();
    if !status.is_success() {
        let body = r.text().await.unwrap_or_default();
        return Err(format!("{status} from {}: {}", url.split('?').next().unwrap_or(url), body.chars().take(200).collect::<String>()));
    }
    r.json().await.map_err(err)
}
