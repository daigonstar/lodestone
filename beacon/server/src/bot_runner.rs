//! Live MLS Bot Runner: runs enabled server-configured bots as real MLS participants using
//! `lodestone-beacon-client` over loopback, preserving Beacon's end-to-end encryption model.
//!
//! Each bot:
//! - Has its own Ed25519 device key + MLS store under `<BEACON_DATA>/bots/<bot_id>/`.
//! - Signs in against `cfg.public_url` over `app.local_addr` and tops up MLS key packages.
//! - Publishes its character display name, color, and portrait via Beacon's encrypted profile message.
//! - Listens for `@mentions`, `!prefix` commands, `always` mode, and `!tldr` ONLY in channels
//!   allowed by the admin's per-community channel rules.
//! - Uses a global concurrency semaphore (1 active LLM call at a time) + per-user cooldowns
//!   so friends can never flood the GPU.

use crate::bots::{self, BEACON_SQUAD_LORE};
use crate::brn::BrnMode;
use crate::util::now;
use crate::Shared;
use lodestone_beacon_client::Client;
use rusqlite::{params, OptionalExtension};
use serde_json::json;
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::sync::Semaphore;

const MAX_AVATAR_BYTES: usize = 256 * 1024;
const POLL_INTERVAL: Duration = Duration::from_millis(1500);
const CONTEXT_MESSAGES: i64 = 10;
/// Maximum total bot replies per human message in a channel:
/// Bot 1 (replies to human) -> Bot 2 (replies to Bot 1) -> Bot 3 (replies to Bot 2) -> stops.
pub const MAX_BOT_CHAIN: u8 = 3;

#[derive(Clone, Debug)]
pub struct BotConfig {
    pub id: String,
    pub account_id: i64,
    pub username: String,
    pub display_name: String,
    pub character: String,
    pub color: String,
    pub system_prompt: String,
    pub model: String,
    pub trigger_mode: String,
    pub trigger_prefix: String,
    pub tldr_enabled: bool,
    pub max_tokens: u32,
    pub cooldown_secs: u32,
    pub enabled: bool,
}

impl BotConfig {
    pub fn full_system_prompt(&self) -> String {
        if bots::find_character(&self.character).is_some() {
            format!("{}\n\n{BEACON_SQUAD_LORE}", self.system_prompt)
        } else {
            self.system_prompt.clone()
        }
    }
}

pub struct LiveBot {
    client: Client,
    profile_sig: String,
    /// Highest message seq already seen per channel, so restarts never replay old messages.
    seen_seq: HashMap<String, i64>,
    known_channels: HashSet<String>,
}

/// Detect a `!tldr [N]` request (or `@bot tldr [N]`). Returns the number of recent messages to summarize.
pub fn parse_tldr_request(text: &str, prefix: &str, username: &str, display_name: &str) -> Option<usize> {
    let t = text.trim();
    if t.is_empty() {
        return None;
    }
    let lower = t.to_ascii_lowercase();
    let pref = prefix.to_ascii_lowercase();
    let cmd_direct = format!("{pref}tldr");

    let rest = if let Some(r) = lower.strip_prefix(&cmd_direct) {
        if r.is_empty() || r.starts_with(char::is_whitespace) {
            Some(r.trim())
        } else {
            None
        }
    } else {
        // Also support `@username tldr` / `@username !tldr` / `@display_name tldr`
        let mention_u = format!("@{}", username.to_ascii_lowercase());
        let mention_d = format!("@{}", display_name.to_ascii_lowercase());
        let after_mention = lower
            .strip_prefix(&mention_u)
            .or_else(|| lower.strip_prefix(&mention_d))
            .map(str::trim);
        match after_mention {
            Some(a) => a
                .strip_prefix(&cmd_direct)
                .or_else(|| a.strip_prefix("tldr"))
                .filter(|r| r.is_empty() || r.starts_with(char::is_whitespace))
                .map(str::trim),
            None => None,
        }
    }?;

    let count = rest
        .split_whitespace()
        .next()
        .and_then(|n| n.parse::<usize>().ok())
        .unwrap_or(25)
        .clamp(5, 60);
    Some(count)
}

/// Check whether `text` triggers a chat reply for this bot (non-TLDR). Returns the prompt text if triggered.
pub fn match_chat_trigger(
    text: &str,
    trigger_mode: &str,
    prefix: &str,
    username: &str,
    display_name: &str,
) -> Option<String> {
    let t = text.trim();
    if t.is_empty() {
        return None;
    }
    let lower = t.to_ascii_lowercase();
    match trigger_mode {
        "always" => Some(t.to_string()),
        "prefix" => {
            let pref = prefix.to_ascii_lowercase();
            if lower.starts_with(&pref) && t.len() > prefix.len() {
                let body = t[prefix.len()..].trim();
                if !body.is_empty() {
                    return Some(body.to_string());
                }
            }
            None
        }
        // "mention" (default)
        _ => {
            let mu = format!("@{}", username.to_ascii_lowercase());
            let md = format!("@{}", display_name.to_ascii_lowercase());
            let mentioned = contains_mention(&lower, &mu) || (!display_name.is_empty() && contains_mention(&lower, &md));
            if mentioned {
                Some(t.to_string())
            } else {
                None
            }
        }
    }
}

/// Check whether a message from *another bot* should trigger a banter reply from this bot.
/// Matches `@username`, `@display_name`, whole-word `display_name` (so bots react naturally even
/// when another bot doesn't type `@`), or `always` trigger mode.
pub fn match_bot_banter_trigger(
    text: &str,
    trigger_mode: &str,
    username: &str,
    display_name: &str,
) -> Option<String> {
    let t = text.trim();
    if t.is_empty() {
        return None;
    }
    if trigger_mode == "always" {
        return Some(t.to_string());
    }
    let lower = t.to_ascii_lowercase();
    let mu = format!("@{}", username.to_ascii_lowercase());
    let md = format!("@{}", display_name.to_ascii_lowercase());
    let name = display_name.trim().to_ascii_lowercase();
    let hit = contains_word(&lower, &mu)
        || (!name.is_empty() && (contains_word(&lower, &md) || (name.len() >= 3 && contains_word(&lower, &name))));
    if hit {
        Some(t.to_string())
    } else {
        None
    }
}

fn contains_mention(lower_text: &str, mention: &str) -> bool {
    contains_word(lower_text, mention)
}

fn contains_word(lower_text: &str, needle: &str) -> bool {
    if needle.is_empty() {
        return false;
    }
    let mut start = 0;
    while let Some(idx) = lower_text[start..].find(needle) {
        let abs = start + idx;
        let before_ok = abs == 0 || !lower_text[..abs].chars().next_back().unwrap().is_alphanumeric();
        let after_idx = abs + needle.len();
        let after_ok = after_idx >= lower_text.len()
            || !lower_text[after_idx..].chars().next().unwrap().is_alphanumeric();
        if before_ok && after_ok {
            return true;
        }
        start = after_idx;
    }
    false
}

fn load_enabled_bots(app: &Shared) -> Vec<BotConfig> {
    app.db
        .with(|c| {
            let mut stmt = c.prepare(
                "SELECT id, account_id, username, display_name, character, color, system_prompt, model,
                        trigger_mode, trigger_prefix, tldr_enabled, max_tokens, cooldown_secs, enabled
                 FROM bots WHERE enabled = 1 ORDER BY created",
            )?;
            let rows = stmt
                .query_map([], |r| {
                    Ok(BotConfig {
                        id: r.get(0)?,
                        account_id: r.get(1)?,
                        username: r.get(2)?,
                        display_name: r.get(3)?,
                        character: r.get(4)?,
                        color: r.get(5)?,
                        system_prompt: r.get(6)?,
                        model: r.get(7)?,
                        trigger_mode: r.get(8)?,
                        trigger_prefix: r.get(9)?,
                        tldr_enabled: r.get(10)?,
                        max_tokens: r.get(11)?,
                        cooldown_secs: r.get(12)?,
                        enabled: r.get(13)?,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;
            Ok(rows)
        })
        .unwrap_or_default()
}

fn all_bot_usernames(app: &Shared) -> HashSet<String> {
    app.db
        .with(|c| {
            let mut stmt = c.prepare("SELECT LOWER(username) FROM bots")?;
            let set = stmt
                .query_map([], |r| r.get::<_, String>(0))?
                .collect::<Result<HashSet<_>, _>>()?;
            Ok(set)
        })
        .unwrap_or_default()
}

fn channel_community_id(app: &Shared, channel: &str) -> Option<String> {
    app.db
        .with(|c| c.query_row("SELECT community FROM channels WHERE id = ?1", [channel], |r| r.get(0)).optional())
        .ok()
        .flatten()
}

fn bot_communities(app: &Shared, bot_id: &str) -> Vec<String> {
    app.db
        .with(|c| {
            let mut stmt = c.prepare("SELECT community FROM bot_communities WHERE bot_id = ?1")?;
            let list = stmt.query_map([bot_id], |r| r.get(0))?.collect::<Result<Vec<_>, _>>()?;
            Ok(list)
        })
        .unwrap_or_default()
}

fn ensure_bot_device(app: &Shared, account_id: i64, device_key: &str) {
    let _ = app.db.with(|c| {
        c.execute(
            "INSERT OR IGNORE INTO devices (key, account, created) VALUES (?1, ?2, ?3)",
            params![device_key, account_id, now()],
        )?;
        Ok(())
    });
}

fn bot_data_dir(app: &Shared, bot_id: &str) -> PathBuf {
    let base = app
        .cfg
        .blob_dir
        .parent()
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("./data"));
    let dir = base.join("bots").join(bot_id);
    let _ = std::fs::create_dir_all(&dir);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o700));
    }
    dir
}

/// Spawn the background bot runner loop. Only runs on standalone / OG servers (never BRN Node replicas).
pub fn spawn(app: Shared) {
    tokio::spawn(async move {
        let mut shutdown_rx = app.shutdown_tx.subscribe();
        let gpu_gate = Arc::new(Semaphore::new(1));
        let mut live_bots: HashMap<String, LiveBot> = HashMap::new();
        let mut cooldowns: HashMap<(String, String), Instant> = HashMap::new();
        // Per-channel `(last_human_seq, bot_replies_since)` so multiple bots share one chain cap.
        let mut bot_chains: HashMap<String, (i64, u8)> = HashMap::new();

        loop {
            tokio::select! {
                _ = shutdown_rx.wait_for(|v| *v) => break,
                _ = tokio::time::sleep(POLL_INTERVAL) => {}
            }

            // Never run bots on a BRN HA Node replica (the OG runs them) or while AI isn't configured.
            if app.brn.mode() == BrnMode::Node {
                live_bots.clear();
                continue;
            }
            let local_url = match app.local_addr.read().unwrap().clone() {
                Some(u) => u,
                None => continue,
            };

            let configs = load_enabled_bots(&app);
            let active_ids: HashSet<String> = configs.iter().map(|b| b.id.clone()).collect();
            live_bots.retain(|id, _| active_ids.contains(id));

            if configs.is_empty() {
                continue;
            }

            let bot_names = all_bot_usernames(&app);
            for cfg in configs {
                if let Err(e) = tick_bot(&app, &local_url, &cfg, &bot_names, &mut live_bots, &mut cooldowns, &mut bot_chains, &gpu_gate).await {
                    eprintln!("Beacon bot @{}: {e}", cfg.username);
                }
            }
        }
    });
}

/// Execute one sync + reply tick for a single bot (also callable directly from integration tests).
pub async fn tick_bot(
    app: &Shared,
    local_url: &str,
    cfg: &BotConfig,
    bot_names: &HashSet<String>,
    live_bots: &mut HashMap<String, LiveBot>,
    cooldowns: &mut HashMap<(String, String), Instant>,
    bot_chains: &mut HashMap<String, (i64, u8)>,
    gpu_gate: &Arc<Semaphore>,
) -> Result<(), String> {
    let newly_opened = !live_bots.contains_key(&cfg.id);
    if newly_opened {
        let dir = bot_data_dir(app, &cfg.id);
        let client = Client::open_local(&dir, &app.cfg.public_url, local_url, &cfg.username)
            .map_err(|e| format!("open client: {e}"))?;
        ensure_bot_device(app, cfg.account_id, client.device_key());
        client.sign_in().await.map_err(|e| format!("sign in: {e}"))?;
        let _ = client.top_up_key_packages().await;
        // Notify online members now that the bot's device & MLS key packages are live so clients
        // add the bot to channels immediately without needing a manual refresh.
        for cid in bot_communities(app, &cfg.id) {
            app.live.member_joined(app, &cid, &cfg.username);
        }
        // Initial sync establishes high-water marks so we never reply to old messages on restart.
        let _ = client.sync().await;
        let mut seen_seq = HashMap::new();
        let mut known_channels = HashSet::new();
        if let Ok(chs) = client.channels() {
            for (ch_id, _, _) in chs {
                known_channels.insert(ch_id.clone());
                if let Ok(msgs) = client.messages(&ch_id, 1) {
                    if let Some(last) = msgs.last() {
                        seen_seq.insert(ch_id, last.seq);
                    }
                }
            }
        }
        live_bots.insert(
            cfg.id.clone(),
            LiveBot {
                client,
                profile_sig: String::new(),
                seen_seq,
                known_channels,
            },
        );
    }

    let lb = live_bots.get_mut(&cfg.id).unwrap();
    // Ensure device stays registered and key packages stay topped up.
    ensure_bot_device(app, cfg.account_id, lb.client.device_key());
    let new_msgs = match lb.client.sync().await {
        Ok(m) => m,
        Err(_) => {
            // Token may have expired or server restarted; re-sign-in and retry once.
            lb.client.sign_in().await.map_err(|e| format!("re-sign-in: {e}"))?;
            let _ = lb.client.top_up_key_packages().await;
            lb.client.sync().await.map_err(|e| format!("sync: {e}"))?
        }
    };

    // Publish or re-publish character profile whenever profile config changed or bot joined a new channel.
    let current_channels: HashSet<String> = lb
        .client
        .channels()
        .unwrap_or_default()
        .into_iter()
        .map(|(id, _, _)| id)
        .collect();
    let joined_new_channel = current_channels.iter().any(|c| !lb.known_channels.contains(c));
    lb.known_channels = current_channels;

    let avatar = bots::find_character(&cfg.character)
        .map(|p| p.portrait)
        .filter(|b| b.len() <= MAX_AVATAR_BYTES);
    let desired_sig = format!("{}|{}|{}|{}", cfg.display_name, cfg.color, cfg.character, avatar.map(|b| b.len()).unwrap_or(0));
    if !lb.known_channels.is_empty() && (lb.profile_sig != desired_sig || joined_new_channel) {
        if lb.client.set_profile(&cfg.display_name, &cfg.color, avatar).await.is_ok() {
            lb.profile_sig = desired_sig;
        }
    }

    if !crate::ai::is_configured(app) {
        // Still advance seen_seq so we don't backlog old messages once AI is turned on.
        for m in &new_msgs {
            let e = lb.seen_seq.entry(m.channel.clone()).or_insert(0);
            if m.seq > *e {
                *e = m.seq;
            }
        }
        return Ok(());
    }

    for m in new_msgs {
        let high = lb.seen_seq.entry(m.channel.clone()).or_insert(0);
        if m.seq <= *high {
            continue;
        }
        *high = m.seq;

        // Never reply to own messages.
        if m.sender.eq_ignore_ascii_case(&cfg.username) {
            continue;
        }

        let from_other_bot = bot_names.contains(&m.sender.to_ascii_lowercase());
        if !from_other_bot {
            // Only reset the chain when a *newer* human message arrives (so a second bot seeing
            // the same human message after Bot 1 already replied doesn't reset the counter).
            let entry = bot_chains.entry(m.channel.clone()).or_insert((0, 0));
            if m.seq > entry.0 {
                *entry = (m.seq, 0);
            }
        } else if bot_chains.get(&m.channel).map(|(_, c)| *c).unwrap_or(0) >= MAX_BOT_CHAIN {
            // Hard cap reached (3 bot replies since the last human message) — stop until a human talks.
            continue;
        }

        // Enforce per-community channel allow/disallow rules.
        let Some(community) = channel_community_id(app, &m.channel) else {
            continue;
        };
        if !bots::bot_allowed_in_channel(app, &cfg.id, &community, &m.channel).unwrap_or(false) {
            continue;
        }

        // Check !tldr first (humans only), then chat/banter trigger.
        let tldr_count = if !from_other_bot && cfg.tldr_enabled {
            parse_tldr_request(&m.body, &cfg.trigger_prefix, &cfg.username, &cfg.display_name)
        } else {
            None
        };
        let chat_prompt = if tldr_count.is_none() {
            if from_other_bot {
                match_bot_banter_trigger(&m.body, &cfg.trigger_mode, &cfg.username, &cfg.display_name)
            } else {
                match_chat_trigger(&m.body, &cfg.trigger_mode, &cfg.trigger_prefix, &cfg.username, &cfg.display_name)
            }
        } else {
            None
        };

        if tldr_count.is_none() && chat_prompt.is_none() {
            continue;
        }

        // Re-check chain cap right before consuming GPU.
        let current_chain = bot_chains.get(&m.channel).map(|(_, c)| *c).unwrap_or(0);
        if current_chain >= MAX_BOT_CHAIN {
            continue;
        }

        // Per-user cooldown check (prevents one friend from spamming the GPU).
        if cfg.cooldown_secs > 0 {
            let key = (cfg.id.clone(), m.sender.to_ascii_lowercase());
            if let Some(last) = cooldowns.get(&key) {
                if last.elapsed() < Duration::from_secs(cfg.cooldown_secs as u64) {
                    continue;
                }
            }
            cooldowns.insert(key, Instant::now());
        }

        // Serialize LLM inference globally so multiple users/bots never flood the GPU.
        let _permit = gpu_gate.acquire().await.map_err(|_| "gpu semaphore closed".to_string())?;
        let _ = lb.client.typing(&m.channel).await;

        let messages = if let Some(n) = tldr_count {
            let history = lb.client.messages(&m.channel, (n + 1) as i64).unwrap_or_default();
            let transcript: String = history
                .into_iter()
                .filter(|h| h.seq != m.seq)
                .map(|h| format!("{}: {}", h.sender, h.body))
                .collect::<Vec<_>>()
                .join("\n");
            if transcript.trim().is_empty() {
                let _ = lb.client.send_text_reply(&m.channel, m.seq, "Nothing to summarize yet!").await;
                continue;
            }
            vec![
                json!({
                    "role": "system",
                    "content": format!("{}\n\nSummarize the following recent Beacon channel messages concisely in 3-5 bullet points while staying lightly in character.", cfg.full_system_prompt())
                }),
                json!({ "role": "user", "content": format!("Recent messages:\n{transcript}") }),
            ]
        } else {
            let history = lb.client.messages(&m.channel, CONTEXT_MESSAGES).unwrap_or_default();
            let mut msgs = vec![json!({ "role": "system", "content": cfg.full_system_prompt() })];
            for h in history {
                if h.seq == m.seq {
                    continue;
                }
                let role = if h.sender.eq_ignore_ascii_case(&cfg.username) {
                    "assistant"
                } else {
                    "user"
                };
                let content = if role == "assistant" {
                    h.body
                } else {
                    format!("{}: {}", h.sender, h.body)
                };
                msgs.push(json!({ "role": role, "content": content }));
            }
            msgs.push(json!({
                "role": "user",
                "content": format!("{}: {}", m.sender, chat_prompt.unwrap_or_else(|| m.body.clone()))
            }));
            msgs
        };

        let model_opt = if cfg.model.is_empty() { None } else { Some(cfg.model.as_str()) };
        match crate::ai::chat_messages(app, model_opt, messages, cfg.max_tokens, &format!("bot_live:{}", cfg.id)).await {
            Ok(res) => {
                if let Some(reply) = res["reply"].as_str().map(str::trim).filter(|s| !s.is_empty()) {
                    let sent = if lb.client.send_text_reply(&m.channel, m.seq, reply).await.is_ok() {
                        true
                    } else {
                        lb.client.send_text(&m.channel, reply).await.is_ok()
                    };
                    if sent {
                        let entry = bot_chains.entry(m.channel.clone()).or_insert((0, 0));
                        entry.1 = entry.1.saturating_add(1);
                    }
                }
            }
            Err(e) => {
                eprintln!("Beacon bot @{} AI error: {}", cfg.username, e.1);
            }
        }
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn trigger_and_tldr_matching_covers_mention_prefix_always_and_counts() {
        assert_eq!(parse_tldr_request("!tldr", "!", "sakura_bot", "Sakura"), Some(25));
        assert_eq!(parse_tldr_request("!tldr 40", "!", "sakura_bot", "Sakura"), Some(40));
        assert_eq!(parse_tldr_request("!tldr 999", "!", "sakura_bot", "Sakura"), Some(60));
        assert_eq!(parse_tldr_request("@sakura_bot tldr 12", "!", "sakura_bot", "Sakura"), Some(12));
        assert_eq!(parse_tldr_request("@Sakura !tldr", "!", "sakura_bot", "Sakura"), Some(25));
        assert_eq!(parse_tldr_request("!tldrx", "!", "sakura_bot", "Sakura"), None);

        assert!(match_chat_trigger("hey @sakura_bot what's up?", "mention", "!", "sakura_bot", "Sakura").is_some());
        assert!(match_chat_trigger("yo @Sakura thoughts on renji?", "mention", "!", "sakura_bot", "Sakura").is_some());
        assert!(match_chat_trigger("email@sakura_bot.com", "mention", "!", "sakura_bot", "Sakura").is_none());
        assert!(match_chat_trigger("just chatting", "mention", "!", "sakura_bot", "Sakura").is_none());

        assert_eq!(
            match_chat_trigger("!ask best build?", "prefix", "!", "sakura_bot", "Sakura").as_deref(),
            Some("ask best build?")
        );
        assert!(match_chat_trigger("no prefix", "prefix", "!", "sakura_bot", "Sakura").is_none());
        assert_eq!(
            match_chat_trigger("anything goes", "always", "!", "sakura_bot", "Sakura").as_deref(),
            Some("anything goes")
        );

        // Bot-to-bot banter triggers on character name even without `@`.
        assert!(match_bot_banter_trigger("Shut up Volt, my heart rate is fine!", "mention", "volt_bot", "Volt").is_some());
        assert!(match_bot_banter_trigger("voltage is high", "mention", "volt_bot", "Volt").is_none());
        assert!(match_bot_banter_trigger("Leave Sakura out of this!", "mention", "sakura_bot", "Sakura").is_some());
    }
}
