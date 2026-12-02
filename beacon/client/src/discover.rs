//! Finding a server from what someone typed: a bare domain ("beacon.example.com"), or a full address.
//! See "Finding a server by its domain" in PROTOCOL.md.

use std::time::Duration;

/// The host part of an authority (`host` or `host:port`, including `[ipv6]:port`).
fn host_of(authority: &str) -> &str {
    if authority.parse::<std::net::IpAddr>().is_ok() {
        return authority;
    }
    if let Some(rest) = authority.strip_prefix('[') {
        return rest.split_once(']').map(|(h, _)| h).unwrap_or(authority);
    }
    authority
        .rsplit_once(':')
        .filter(|(_, p)| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit()))
        .map(|(h, _)| h)
        .unwrap_or(authority)
}

fn is_private_ip(ip: std::net::IpAddr) -> bool {
    match ip {
        std::net::IpAddr::V4(v) => {
            let o = v.octets();
            v.is_loopback() || v.is_private() || v.is_link_local() || (o[0] == 100 && (o[1] & 0xc0) == 64)
        }
        std::net::IpAddr::V6(v) => {
            let s = v.segments();
            v.is_loopback() || (s[0] & 0xfe00) == 0xfc00 || (s[0] & 0xffc0) == 0xfe80
        }
    }
}

/// Plain http is allowed for localhost and private/local/VPN IP addresses.
pub fn allows_http(authority: &str) -> bool {
    let host = host_of(authority);
    host.eq_ignore_ascii_case("localhost") || host.parse::<std::net::IpAddr>().is_ok_and(is_private_ip)
}

/// The authority (server and port) of an address, lower-cased, without a default :443.
fn authority(url: &str) -> &str {
    let rest = url.split_once("://").map(|(_, r)| r).unwrap_or(url);
    let a = rest.split(['/', '?', '#']).next().unwrap_or(rest);
    a.strip_suffix(":443").unwrap_or(a)
}

/// Turn what was typed into a base address: `https://` is added to a bare domain or public IP (`http://` for localhost/private IPs); paths aren't allowed.
pub fn normalize(input: &str) -> Result<String, String> {
    let t = input.trim().trim_end_matches('/');
    if t.is_empty() {
        return Err("Enter the server's domain or IP, like beacon.example.com".into());
    }
    let url = if t.contains("://") {
        t.to_string()
    } else if let Ok(ip) = t.parse::<std::net::Ipv6Addr>() {
        let scheme = if is_private_ip(ip.into()) { "http" } else { "https" };
        format!("{scheme}://[{t}]")
    } else if allows_http(t) {
        format!("http://{t}")
    } else {
        format!("https://{t}")
    };
    let (scheme, rest) = url.split_once("://").unwrap_or_default();
    if rest.is_empty() || rest.contains(['/', '?', '#', '@', ' ']) {
        return Err("Enter just the server's domain or IP, like beacon.example.com".into());
    }
    match scheme {
        "https" => Ok(format!("https://{}", rest.to_ascii_lowercase())),
        "http" if allows_http(rest) => Ok(format!("http://{}", rest.to_ascii_lowercase())),
        _ => Err("Public servers must use https:// (plain http only for localhost or private/VPN IPs)".into()),
    }
}

/// Ask the server for its exact address. It must be a Beacon server, and its address must be on the same
/// domain that was typed (so a domain can't quietly send you somewhere else).
pub async fn discover(input: &str) -> Result<String, String> {
    let base = normalize(input)?;
    let http = reqwest::Client::builder().timeout(Duration::from_secs(10)).build().map_err(|e| e.to_string())?;
    let res = http.get(format!("{base}/.well-known/lodestone-beacon")).send().await.map_err(|_| format!("Can't reach {base}"))?;
    if !res.status().is_success() {
        return Err(format!("{base} doesn't look like a Lodestone Beacon server"));
    }
    let v: serde_json::Value = res.json().await.map_err(|_| format!("{base} doesn't look like a Lodestone Beacon server"))?;
    if v["protocol"] != "lodestone-beacon/v1" {
        return Err(format!("{base} runs a Beacon version this app doesn't support"));
    }
    let public = normalize(v["public_url"].as_str().unwrap_or_default()).map_err(|_| format!("{base} reports an address Beacon can't use; check its BEACON_PUBLIC_URL"))?;
    if !authority(&public).eq_ignore_ascii_case(authority(&base)) {
        return Err(format!("{base} says its address is {public}. Use that, or fix BEACON_PUBLIC_URL on the server."));
    }
    Ok(public)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_what_people_type() {
        assert_eq!(normalize("Beacon.Example.Invalid").unwrap(), "https://beacon.example.invalid");
        assert_eq!(normalize(" https://beacon.example.invalid/ ").unwrap(), "https://beacon.example.invalid");
        assert_eq!(normalize("127.0.0.1:8080").unwrap(), "http://127.0.0.1:8080");
        assert_eq!(normalize("192.168.1.50:8080").unwrap().strip_prefix("http://"), Some("192.168.1.50:8080"));
        assert_eq!(normalize("100.64.1.2:8080").unwrap().strip_prefix("http://"), Some("100.64.1.2:8080"));
        assert_eq!(normalize("203.0.113.5:8443").unwrap().strip_prefix("https://"), Some("203.0.113.5:8443"));
        assert_eq!(normalize("[::1]:8080").unwrap(), "http://[::1]:8080");
        assert_eq!(normalize("::1").unwrap(), "http://[::1]");
        assert_eq!(normalize("localhost:8080").unwrap(), "http://localhost:8080");
        assert!(normalize("http://beacon.example.invalid").is_err(), "plain http only for this PC");
        assert!(normalize("beacon.example.invalid/some/path").is_err());
        assert!(normalize("user@beacon.example.invalid").is_err());
        assert!(normalize("ftp://beacon.example.invalid").is_err());
        assert!(normalize("").is_err());
        assert_eq!(authority("https://a.invalid:443"), "a.invalid");
        assert_eq!(authority("http://127.0.0.1:8080/x"), "127.0.0.1:8080");
    }
}
