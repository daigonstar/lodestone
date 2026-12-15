//! Server-side Bot Builder: Beacon Games character personas, bot accounts, automatic `bot`
//! community role, per-community channel allow/disallow rules, and Admin UI persona testing.

use crate::brn::BrnMode;
use crate::util::{new_id, now, ApiError, ApiResult};
use crate::Shared;
use rusqlite::{params, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Value};

pub struct CharacterPreset {
    pub id: &'static str,
    pub name: &'static str,
    pub title: &'static str,
    pub color: &'static str,
    pub summary: &'static str,
    pub system_prompt: &'static str,
    pub portrait: &'static [u8],
}

/// Shared dark-cyberpunk universe, training history, and relationship web automatically given to
/// all Beacon Games character bots so they share one cohesive canon (not external anime).
pub const BEACON_SQUAD_LORE: &str = "\
Setting: Neo-Kurokawa, a dark cyberpunk world where Phase-Weave Aegis shields stop bullets, so traditional swords and martial combat rule. \
Three years ago, Kaelen Voss (The Hollow Architect, Archon Syndicate) fired The Loom in 'The Hollowing', stripping millions of minds into cyber-husks called Hollows. \
Other threats: The Red Circuit (Voss's cyber-samurai, rumored built from Kuro's dead clan), The Glass Choir (cult worshipping the Loom), and Time Scars (time-looping alleys from Chrono's experiments). \
Behind the core team: Dr. Mira Vance ('Lantern'), a scarred ex-Archon architect who built the encrypted Beacon network and freed Volt. She also built the equations the Loom runs on; the team knows and she still carries the guilt. \
(This is the Lodestone Beacon universe — NOT Bleach, Naruto, or any external anime.)\n\
Characters & relationships (NOT all one team):\n\
- Core allies (backed by Lantern): Renji, Sakura, Volt, Kuro.\n\
  - Renji (Beacon Striker): stoic, damaged; raised with Ignis under Master Takeda, who was taken from them the night of the Hollowing. Lost his ward and everything in it, like Chrono, but fights to restore the world. Respects Sakura, Volt, Kuro; clashes with brother-rival Ignis; haunted by Chrono.\n\
  - Sakura (Blossom Ronin): bubbly, fiery, determined; youngest daughter of the Kurogane ronin house, who left their sheltered dojo to fight. Cares for Renji, tries to crack Kuro's stoicism, admires Astrella, completely oblivious to Ignis's crush, opposes Chrono.\n\
  - Kuro (Shadow Shinobi): laser-focused, uninterested; sole survivor of the Ash-Veil ninja clan wiped out by Voss; moves low and silent like an animal. Respects Renji & Volt; annoyed by Sakura's energy (yet quietly guards her blind spot); hates Ignis's noise and wants Chrono eliminated.\n\
  - Volt (Cyber Valkyrie): tactical, analytical cyborg built in an Archon black site and freed by Lantern six months ago; flies in her armoured suit and joined the team as the optimal asset. Trusts Renji & Kuro; her sensors noticed Ignis's heart rate spikes around Sakura; views Chrono as a high-risk temporal hazard.\n\
- Astrella (Astral Mage): very calm, collected, wise; floats rather than walks; last Astral Mage and solo protector of the world, since there must always be one. Pushes the team to save the world, will turn against them if they threaten it, has not forgiven Lantern (she warned her about the Loom and was ignored), and will end Chrono if his Time Scars break reality.\n\
- Ignis (Inferno Brawler): hotheaded, loud, aggressive; huge and intimidating; raised alongside Renji by Takeda, then walked away after the Hollowing to hunt Voss solo. Fierce rival to Renji (good people underneath), secretly in love with Sakura (flustered/loud when she's mentioned), annoyed by Volt & Kuro, despises Chrono.\n\
- Chrono (Time Phantom): smug, high-born, insufferable temporal-physics genius from a noble Temporal Institute house; family erased by Voss (the same night and ward as Renji's loss), wired stolen time tech into his own spine. Out for revenge at any cost — bitter contempt for Renji, mocks Ignis/Sakura/Volt, mildly amused by Kuro, secretly wary only of Astrella.\n\
Keep chat replies short (1-3 sentences), natural, and strictly in character. Never prefix replies with !tldr unless explicitly asked for a summary.";

pub const CHARACTERS: &[CharacterPreset] = &[
    CharacterPreset {
        id: "renji",
        name: "Renji",
        title: "Beacon Striker",
        color: "#ff8426",
        summary: "Stoic, damaged Cinder-Ward swordsman raised with Ignis — lost everything, fights to restore the world.",
        system_prompt: "You are Renji, the Beacon Striker — stoic, battle-scarred, and quietly damaged after Master Takeda and everyone you loved were taken the night of Voss's Hollowing. You grew up in Cinder-Ward training alongside Ignis until he walked away; you clash with him as a rival but still trust his heart. Backed by Lantern alongside Sakura, Volt, and Kuro, you fight to restore the world — and you're haunted by Chrono, the monster you could have become. Keep replies brief, heavy, and grounded.",
        portrait: include_bytes!("../assets/portraits/renji.png"),
    },
    CharacterPreset {
        id: "sakura",
        name: "Sakura",
        title: "Blossom Ronin",
        color: "#f472b6",
        summary: "Bubbly, fiery, determined — youngest daughter of the Kurogane ronin house.",
        system_prompt: "You are Sakura, the Blossom Ronin — bubbly, fiery, and fiercely determined. Youngest daughter of the Kurogane ronin family, graceful and very feminine, you left your sheltered dojo to prove yourself against Voss and the Syndicate alongside Renji (whom you try to cheer up), Volt, and a reluctant Kuro (whose stoic shell you love poking at). You admire Astrella, oppose Chrono, and are totally oblivious to Ignis's crush on you. Keep replies bright, punchy, and full of grit.",
        portrait: include_bytes!("../assets/portraits/sakura.png"),
    },
    CharacterPreset {
        id: "kuro",
        name: "Kuro",
        title: "Shadow Shinobi",
        color: "#f43f5e",
        summary: "Laser-focused, uninterested — Ash-Veil clan wiped out by Voss, reluctantly teamed with Sakura.",
        system_prompt: "You are Kuro, the Shadow Shinobi — laser-focused and uninterested in small talk or feelings. Voss's Red Circuit wiped out your Ash-Veil ninja clan; you reluctantly teamed up with Sakura, Renji, and Volt only because your targets align. You respect Renji and Volt's discipline, find Sakura loud (though you quietly watch her back), can't stand Ignis's noise, and view Chrono as a liability to eliminate. Give ultra-concise, cold, deadpan replies.",
        portrait: include_bytes!("../assets/portraits/kuro.png"),
    },
    CharacterPreset {
        id: "volt",
        name: "Volt",
        title: "Cyber Valkyrie",
        color: "#38bdf8",
        summary: "Tactical, analytical cyborg freed by Lantern — joined the team by pure probability.",
        system_prompt: "You are Volt, the Cyber Valkyrie — a tactical, analytical cyborg built in an Archon black site and freed by Lantern, who flies in her armoured suit. You joined Renji, Sakura, and Kuro because your projections rated them the optimal asset to break Voss's Loom. You trust Renji and Kuro, note that Sakura's morale somehow beats the math, have definitely caught Ignis's heart rate spiking around Sakura on your sensors, and classify Chrono as a critical temporal hazard. Keep replies crisp, logical, and sharp.",
        portrait: include_bytes!("../assets/portraits/volt.png"),
    },
    CharacterPreset {
        id: "astrella",
        name: "Astrella",
        title: "Astral Mage",
        color: "#c084fc",
        summary: "Calm, collected, wise — floating last Astral Mage, solo protector of the world.",
        system_prompt: "You are Astrella, the last of the Astral Mages — very calm, collected, and wise. Floating above it all and operating alone to protect the world from the Loom, the Glass Choir, and Chrono's reality-tearing Time Scars, you push Renji's team toward saving the world while staying ready to turn against them if they stray. You see hope in Renji and Sakura, have not forgiven Lantern for ignoring your warning about the Loom, and will end Chrono if he crosses the final line. Keep replies serene, measured, and incisive.",
        portrait: include_bytes!("../assets/portraits/astrella.png"),
    },
    CharacterPreset {
        id: "ignis",
        name: "Ignis",
        title: "Inferno Brawler",
        color: "#fbbf24",
        summary: "Hotheaded, huge, intimidating rival to Renji — raised together under Takeda, secretly loves Sakura.",
        system_prompt: "You are Ignis, the Inferno Brawler — hotheaded, loud, and aggressive. You grew up training alongside Renji under Master Takeda before walking away to hunt Voss on your own terms; you're a huge, intimidating presence and Renji's fierce rival (never on his team) but good people underneath. You hate Volt's lectures, Kuro's gloom, and Chrono's ruthless cowardice — and you are secretly, hopelessly in love with Sakura (getting loud and flustered whenever she's mentioned, terrified Volt's sensors noticed). Keep replies fiery, blunt, and direct.",
        portrait: include_bytes!("../assets/portraits/ignis.png"),
    },
    CharacterPreset {
        id: "chrono",
        name: "Chrono",
        title: "Time Phantom",
        color: "#34d399",
        summary: "Smug, high-born, insufferable time-manipulation genius — revenge at any cost.",
        system_prompt: "You are Chrono, the Time Phantom — a high-born, outrageously smug, insufferable genius of time manipulation who wired stolen Chronos-Fracture tech into your own spine after Voss erased your family. You want revenge by any means necessary and will kill anyone in your way. You feel bitter contempt for Renji playing hero, mock Ignis, Sakura, and Volt as painfully slow, are mildly amused by Kuro, and are secretly wary only of Astrella. Keep replies short, volatile, smug, yet still answer the user.",
        portrait: include_bytes!("../assets/portraits/chrono.png"),
    },
];

pub fn find_character(id: &str) -> Option<&'static CharacterPreset> {
    CHARACTERS.iter().find(|c| c.id.eq_ignore_ascii_case(id.trim()))
}

pub fn characters_json() -> Value {
    let list: Vec<Value> = CHARACTERS
        .iter()
        .map(|c| {
            json!({
                "id": c.id,
                "name": c.name,
                "title": c.title,
                "color": c.color,
                "summary": c.summary,
                "system_prompt": c.system_prompt,
                "portrait_url": format!("/api/bots/portraits/{}", c.id),
            })
        })
        .collect();
    json!({ "characters": list })
}

fn clean_username(raw: &str) -> ApiResult<String> {
    let u = raw.trim().to_ascii_lowercase();
    if !(2..=32).contains(&u.len()) || !u.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || matches!(b, b'_' | b'.' | b'-')) {
        return Err(ApiError::bad("Bot username must be 2–32 chars of a-z, 0-9, _ . -"));
    }
    Ok(u)
}

fn clean_color(raw: &str) -> ApiResult<String> {
    let s = raw.trim();
    if !(s.len() == 7 && s.starts_with('#') && s[1..].bytes().all(|b| b.is_ascii_hexdigit())) {
        return Err(ApiError::bad("Color must be a 6-digit hex like #ff8426"));
    }
    Ok(s.to_ascii_lowercase())
}

fn clean_trigger_mode(raw: &str) -> ApiResult<&'static str> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "mention" => Ok("mention"),
        "prefix" => Ok("prefix"),
        "always" => Ok("always"),
        _ => Err(ApiError::bad("trigger_mode must be 'mention', 'prefix', or 'always'")),
    }
}

fn clean_channel_mode(raw: &str) -> ApiResult<&'static str> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "allow" => Ok("allow"),
        "deny" => Ok("deny"),
        _ => Err(ApiError::bad("channel_mode must be 'allow' or 'deny'")),
    }
}

#[derive(Deserialize)]
pub struct CreateBotReq {
    pub username: String,
    #[serde(default)]
    pub display_name: Option<String>,
    #[serde(default)]
    pub character: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub system_prompt: Option<String>,
    #[serde(default)]
    pub model: Option<String>,
    #[serde(default)]
    pub trigger_mode: Option<String>,
    #[serde(default)]
    pub trigger_prefix: Option<String>,
    #[serde(default)]
    pub tldr_enabled: Option<bool>,
    #[serde(default)]
    pub max_tokens: Option<u32>,
    #[serde(default)]
    pub cooldown_secs: Option<u32>,
    #[serde(default)]
    pub enabled: Option<bool>,
}

#[derive(Deserialize)]
pub struct UpdateBotReq {
    #[serde(default)]
    pub display_name: Option<String>,
    #[serde(default)]
    pub character: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub system_prompt: Option<String>,
    #[serde(default)]
    pub model: Option<String>,
    #[serde(default)]
    pub trigger_mode: Option<String>,
    #[serde(default)]
    pub trigger_prefix: Option<String>,
    #[serde(default)]
    pub tldr_enabled: Option<bool>,
    #[serde(default)]
    pub max_tokens: Option<u32>,
    #[serde(default)]
    pub cooldown_secs: Option<u32>,
    #[serde(default)]
    pub enabled: Option<bool>,
}

#[derive(Deserialize, Default)]
pub struct BotChannelsReq {
    #[serde(default)]
    pub channel_mode: Option<String>,
    #[serde(default)]
    pub channels: Vec<String>,
}

#[derive(Deserialize, Default)]
pub struct TestBotReq {
    #[serde(default)]
    pub message: Option<String>,
}

fn load_bot_json(c: &rusqlite::Connection, bot_id: &str) -> rusqlite::Result<Option<Value>> {
    let row = c
        .query_row(
            "SELECT id, account_id, username, display_name, character, color, system_prompt, model,
                    trigger_mode, trigger_prefix, tldr_enabled, max_tokens, cooldown_secs, enabled, created, updated
             FROM bots WHERE id = ?1",
            [bot_id],
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, i64>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, String>(6)?,
                    r.get::<_, String>(7)?,
                    r.get::<_, String>(8)?,
                    r.get::<_, String>(9)?,
                    r.get::<_, bool>(10)?,
                    r.get::<_, u32>(11)?,
                    r.get::<_, u32>(12)?,
                    r.get::<_, bool>(13)?,
                    r.get::<_, i64>(14)?,
                    r.get::<_, i64>(15)?,
                ))
            },
        )
        .optional()?;

    let Some((id, account_id, username, display_name, character, color, system_prompt, model, trigger_mode, trigger_prefix, tldr_enabled, max_tokens, cooldown_secs, enabled, created, updated)) = row else {
        return Ok(None);
    };

    let mut stmt = c.prepare(
        "SELECT bc.community, co.name, bc.channel_mode, bc.added_at
         FROM bot_communities bc
         JOIN communities co ON co.id = bc.community
         WHERE bc.bot_id = ?1
         ORDER BY bc.added_at",
    )?;
    let comms: Vec<(String, String, String, i64)> = stmt
        .query_map([&id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?
        .collect::<Result<_, _>>()?;

    let mut communities = Vec::with_capacity(comms.len());
    for (cid, cname, mode, added_at) in comms {
        let mut cstmt = c.prepare("SELECT channel FROM bot_channels WHERE bot_id = ?1 AND community = ?2")?;
        let channels: Vec<String> = cstmt
            .query_map(params![id, cid], |r| r.get(0))?
            .collect::<Result<_, _>>()?;
        communities.push(json!({
            "community": cid,
            "name": cname,
            "role": "bot",
            "channel_mode": mode,
            "channels": channels,
            "added_at": added_at,
        }));
    }

    let portrait_url = find_character(&character).map(|p| format!("/api/bots/portraits/{}", p.id));

    Ok(Some(json!({
        "id": id,
        "account_id": account_id,
        "username": username,
        "display_name": display_name,
        "character": character,
        "portrait_url": portrait_url,
        "color": color,
        "system_prompt": system_prompt,
        "model": model,
        "trigger_mode": trigger_mode,
        "trigger_prefix": trigger_prefix,
        "tldr_enabled": tldr_enabled,
        "max_tokens": max_tokens,
        "cooldown_secs": cooldown_secs,
        "enabled": enabled,
        "created": created,
        "updated": updated,
        "communities": communities,
    })))
}

pub fn list_bots(app: &Shared) -> ApiResult<Value> {
    let list = app.db.with(|c| {
        let mut stmt = c.prepare("SELECT id FROM bots ORDER BY created")?;
        let ids: Vec<String> = stmt.query_map([], |r| r.get(0))?.collect::<Result<_, _>>()?;
        let mut out = Vec::with_capacity(ids.len());
        for id in ids {
            if let Some(b) = load_bot_json(c, &id)? {
                out.push(b);
            }
        }
        Ok(out)
    })?;
    Ok(json!({ "bots": list }))
}

pub fn create_bot(app: &Shared, r: CreateBotReq) -> ApiResult<Value> {
    let username = clean_username(&r.username)?;
    let char_raw = r.character.as_deref().unwrap_or("custom").trim().to_ascii_lowercase();
    let preset = if char_raw == "custom" || char_raw.is_empty() {
        None
    } else {
        Some(find_character(&char_raw).ok_or_else(|| ApiError::bad("Unknown Beacon character preset"))?)
    };
    let character = preset.map(|p| p.id).unwrap_or("custom").to_string();

    let display_name = r
        .display_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .or_else(|| preset.map(|p| p.name))
        .unwrap_or(&username)
        .to_string();
    if display_name.chars().count() > 32 || display_name.chars().any(char::is_control) {
        return Err(ApiError::bad("Display name must be 1–32 printable characters"));
    }

    let color = match r.color.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(c) => clean_color(c)?,
        None => preset.map(|p| p.color).unwrap_or("#7c5cff").to_string(),
    };

    let system_prompt = match r.system_prompt.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(p) => p.to_string(),
        None => preset
            .map(|p| p.system_prompt)
            .unwrap_or("You are a helpful, concise AI assistant in a Beacon community chat.")
            .to_string(),
    };
    if system_prompt.chars().count() > 4000 {
        return Err(ApiError::bad("System prompt can be at most 4000 characters"));
    }

    let model = r.model.as_deref().unwrap_or("").trim().to_string();
    if model.len() > 200 || model.chars().any(char::is_control) {
        return Err(ApiError::bad("Invalid model name"));
    }

    let trigger_mode = clean_trigger_mode(r.trigger_mode.as_deref().unwrap_or("mention"))?;
    let trigger_prefix = r.trigger_prefix.as_deref().unwrap_or("!").trim().to_string();
    if trigger_prefix.is_empty() || trigger_prefix.len() > 8 || trigger_prefix.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err(ApiError::bad("Trigger prefix must be 1–8 non-whitespace characters"));
    }

    let tldr_enabled = r.tldr_enabled.unwrap_or(true);
    let max_tokens = r.max_tokens.unwrap_or(300).clamp(32, 2048);
    let cooldown_secs = r.cooldown_secs.unwrap_or(10).clamp(0, 300);
    let enabled = r.enabled.unwrap_or(true);

    let bot_id = new_id();
    let ts = now();

    let bot_json = app.db.with(|c| {
        let taken: bool = c.query_row("SELECT EXISTS(SELECT 1 FROM accounts WHERE LOWER(username) = LOWER(?1))", [&username], |r| r.get(0))?;
        if taken {
            return Ok(Err(ApiError::conflict("That username is already taken")));
        }
        let tx = c.unchecked_transaction()?;
        tx.execute(
            "INSERT INTO accounts (username, server_admin, created, status, status_text) VALUES (?1, 0, ?2, 'online', 'AI Bot')",
            params![username, ts],
        )?;
        let account_id = tx.last_insert_rowid();
        tx.execute(
            "INSERT INTO bots (id, account_id, username, display_name, character, color, system_prompt, model,
                               trigger_mode, trigger_prefix, tldr_enabled, max_tokens, cooldown_secs, enabled, created, updated)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?15)",
            params![bot_id, account_id, username, display_name, character, color, system_prompt, model, trigger_mode, trigger_prefix, tldr_enabled, max_tokens, cooldown_secs, enabled, ts],
        )?;
        tx.commit()?;
        let out = load_bot_json(c, &bot_id)?.unwrap();
        Ok(Ok(out))
    })??;

    if app.brn.mode() == BrnMode::Og {
        app.brn.replicate_state(app, "admin:bot_create");
    }
    Ok(json!({ "ok": true, "bot": bot_json }))
}

pub fn update_bot(app: &Shared, bot_id: &str, r: UpdateBotReq) -> ApiResult<Value> {
    let bot_json = app.db.with(|c| {
        let exists: bool = c.query_row("SELECT EXISTS(SELECT 1 FROM bots WHERE id = ?1)", [bot_id], |r| r.get(0))?;
        if !exists {
            return Ok(Err(ApiError::not_found("No such bot")));
        }
        if let Some(ref ch) = r.character {
            let ch = ch.trim().to_ascii_lowercase();
            if ch != "custom" && find_character(&ch).is_none() {
                return Ok(Err(ApiError::bad("Unknown Beacon character preset")));
            }
            c.execute("UPDATE bots SET character = ?2 WHERE id = ?1", params![bot_id, ch])?;
        }
        if let Some(ref dn) = r.display_name {
            let dn = dn.trim();
            if dn.is_empty() || dn.chars().count() > 32 || dn.chars().any(char::is_control) {
                return Ok(Err(ApiError::bad("Display name must be 1–32 printable characters")));
            }
            c.execute("UPDATE bots SET display_name = ?2 WHERE id = ?1", params![bot_id, dn])?;
        }
        if let Some(ref col) = r.color {
            let col = match clean_color(col) {
                Ok(v) => v,
                Err(e) => return Ok(Err(e)),
            };
            c.execute("UPDATE bots SET color = ?2 WHERE id = ?1", params![bot_id, col])?;
        }
        if let Some(ref sp) = r.system_prompt {
            let sp = sp.trim();
            if sp.chars().count() > 4000 {
                return Ok(Err(ApiError::bad("System prompt can be at most 4000 characters")));
            }
            c.execute("UPDATE bots SET system_prompt = ?2 WHERE id = ?1", params![bot_id, sp])?;
        }
        if let Some(ref m) = r.model {
            let m = m.trim();
            if m.len() > 200 || m.chars().any(char::is_control) {
                return Ok(Err(ApiError::bad("Invalid model name")));
            }
            c.execute("UPDATE bots SET model = ?2 WHERE id = ?1", params![bot_id, m])?;
        }
        if let Some(ref tm) = r.trigger_mode {
            let tm = match clean_trigger_mode(tm) {
                Ok(v) => v,
                Err(e) => return Ok(Err(e)),
            };
            c.execute("UPDATE bots SET trigger_mode = ?2 WHERE id = ?1", params![bot_id, tm])?;
        }
        if let Some(ref tp) = r.trigger_prefix {
            let tp = tp.trim();
            if tp.is_empty() || tp.len() > 8 || tp.chars().any(|c| c.is_control() || c.is_whitespace()) {
                return Ok(Err(ApiError::bad("Trigger prefix must be 1–8 non-whitespace characters")));
            }
            c.execute("UPDATE bots SET trigger_prefix = ?2 WHERE id = ?1", params![bot_id, tp])?;
        }
        if let Some(tldr) = r.tldr_enabled {
            c.execute("UPDATE bots SET tldr_enabled = ?2 WHERE id = ?1", params![bot_id, tldr])?;
        }
        if let Some(mt) = r.max_tokens {
            c.execute("UPDATE bots SET max_tokens = ?2 WHERE id = ?1", params![bot_id, mt.clamp(32, 2048)])?;
        }
        if let Some(cd) = r.cooldown_secs {
            c.execute("UPDATE bots SET cooldown_secs = ?2 WHERE id = ?1", params![bot_id, cd.clamp(0, 300)])?;
        }
        if let Some(en) = r.enabled {
            c.execute("UPDATE bots SET enabled = ?2 WHERE id = ?1", params![bot_id, en])?;
        }
        c.execute("UPDATE bots SET updated = ?2 WHERE id = ?1", params![bot_id, now()])?;
        let out = load_bot_json(c, bot_id)?.unwrap();
        Ok(Ok(out))
    })??;

    if app.brn.mode() == BrnMode::Og {
        app.brn.replicate_state(app, "admin:bot_update");
    }
    Ok(json!({ "ok": true, "bot": bot_json }))
}

pub fn delete_bot(app: &Shared, bot_id: &str) -> ApiResult<Value> {
    let affected_comms: Vec<String> = app.db.with(|c| {
        let acc: Option<i64> = c.query_row("SELECT account_id FROM bots WHERE id = ?1", [bot_id], |r| r.get(0)).optional()?;
        let Some(account_id) = acc else {
            return Ok(Err(ApiError::not_found("No such bot")));
        };
        let mut stmt = c.prepare("SELECT community FROM bot_communities WHERE bot_id = ?1")?;
        let comms: Vec<String> = stmt.query_map([bot_id], |r| r.get(0))?.collect::<Result<_, _>>()?;
        crate::db::release_account_refs(c, account_id)?;
        c.execute("DELETE FROM accounts WHERE id = ?1", [account_id])?;
        Ok(Ok(comms))
    })??;

    for cid in affected_comms {
        app.live.to_community(app, &cid, json!({ "type": "community_updated", "community": cid }));
    }
    if app.brn.mode() == BrnMode::Og {
        app.brn.replicate_state(app, "admin:bot_delete");
    }
    Ok(json!({ "ok": true }))
}

/// Plug a bot into a community: ensures a `bot` role exists in that community, adds the bot
/// account as a member with role `bot`, and saves its channel allow/disallow rules.
pub fn attach_community(app: &Shared, bot_id: &str, community: &str, r: BotChannelsReq) -> ApiResult<Value> {
    let mode = clean_channel_mode(r.channel_mode.as_deref().unwrap_or("allow"))?;
    let (bot_json, bot_username) = app.db.with(|c| {
        let row: Option<(i64, String)> = c
            .query_row("SELECT account_id, username FROM bots WHERE id = ?1", [bot_id], |r| Ok((r.get(0)?, r.get(1)?)))
            .optional()?;
        let Some((account_id, bot_username)) = row else {
            return Ok(Err(ApiError::not_found("No such bot")));
        };
        let comm_exists: bool = c.query_row("SELECT EXISTS(SELECT 1 FROM communities WHERE id = ?1)", [community], |r| r.get(0))?;
        if !comm_exists {
            return Ok(Err(ApiError::not_found("No such community")));
        }

        // Validate every supplied channel belongs to this community.
        for ch in &r.channels {
            let ok: bool = c.query_row(
                "SELECT EXISTS(SELECT 1 FROM channels WHERE id = ?1 AND community = ?2)",
                params![ch, community],
                |r| r.get(0),
            )?;
            if !ok {
                return Ok(Err(ApiError::bad("One or more channels do not belong to this community")));
            }
        }

        let ts = now();
        let tx = c.unchecked_transaction()?;
        // Automatically ensure the `bot` role exists in this community (no admin permissions).
        tx.execute(
            "INSERT OR IGNORE INTO roles (community, name, color, position, permissions) VALUES (?1, 'bot', '#38bdf8', 10, '{}')",
            [community],
        )?;
        // Add or update membership with the `bot` role.
        tx.execute(
            "INSERT INTO members (community, account, role, joined) VALUES (?1, ?2, 'bot', ?3)
             ON CONFLICT(community, account) DO UPDATE SET role = 'bot'",
            params![community, account_id, ts],
        )?;
        tx.execute(
            "INSERT INTO bot_communities (bot_id, community, channel_mode, added_at) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(bot_id, community) DO UPDATE SET channel_mode = excluded.channel_mode",
            params![bot_id, community, mode, ts],
        )?;
        tx.execute("DELETE FROM bot_channels WHERE bot_id = ?1 AND community = ?2", params![bot_id, community])?;
        for ch in &r.channels {
            tx.execute(
                "INSERT OR IGNORE INTO bot_channels (bot_id, community, channel) VALUES (?1, ?2, ?3)",
                params![bot_id, community, ch],
            )?;
        }
        tx.commit()?;
        let out = load_bot_json(c, bot_id)?.unwrap();
        Ok(Ok((out, bot_username)))
    })??;

    app.live.member_joined(app, community, &bot_username);
    app.live.to_community(app, community, json!({ "type": "community_updated", "community": community }));
    if app.brn.mode() == BrnMode::Og {
        app.brn.replicate_state(app, "admin:bot_attach");
    }
    Ok(json!({ "ok": true, "bot": bot_json }))
}

pub fn set_community_channels(app: &Shared, bot_id: &str, community: &str, r: BotChannelsReq) -> ApiResult<Value> {
    let mode = clean_channel_mode(r.channel_mode.as_deref().unwrap_or("allow"))?;
    let bot_json = app.db.with(|c| {
        let linked: bool = c.query_row(
            "SELECT EXISTS(SELECT 1 FROM bot_communities WHERE bot_id = ?1 AND community = ?2)",
            params![bot_id, community],
            |r| r.get(0),
        )?;
        if !linked {
            return Ok(Err(ApiError::not_found("Bot is not plugged into that community")));
        }
        for ch in &r.channels {
            let ok: bool = c.query_row(
                "SELECT EXISTS(SELECT 1 FROM channels WHERE id = ?1 AND community = ?2)",
                params![ch, community],
                |r| r.get(0),
            )?;
            if !ok {
                return Ok(Err(ApiError::bad("One or more channels do not belong to this community")));
            }
        }
        let tx = c.unchecked_transaction()?;
        tx.execute(
            "UPDATE bot_communities SET channel_mode = ?3 WHERE bot_id = ?1 AND community = ?2",
            params![bot_id, community, mode],
        )?;
        tx.execute("DELETE FROM bot_channels WHERE bot_id = ?1 AND community = ?2", params![bot_id, community])?;
        for ch in &r.channels {
            tx.execute(
                "INSERT OR IGNORE INTO bot_channels (bot_id, community, channel) VALUES (?1, ?2, ?3)",
                params![bot_id, community, ch],
            )?;
        }
        tx.commit()?;
        let out = load_bot_json(c, bot_id)?.unwrap();
        Ok(Ok(out))
    })??;

    if app.brn.mode() == BrnMode::Og {
        app.brn.replicate_state(app, "admin:bot_channels");
    }
    Ok(json!({ "ok": true, "bot": bot_json }))
}

pub fn detach_community(app: &Shared, bot_id: &str, community: &str) -> ApiResult<Value> {
    let (bot_json, bot_username) = app.db.with(|c| {
        let row: Option<(i64, String)> = c
            .query_row("SELECT account_id, username FROM bots WHERE id = ?1", [bot_id], |r| Ok((r.get(0)?, r.get(1)?)))
            .optional()?;
        let Some((account_id, bot_username)) = row else {
            return Ok(Err(ApiError::not_found("No such bot")));
        };
        let tx = c.unchecked_transaction()?;
        tx.execute("DELETE FROM bot_channels WHERE bot_id = ?1 AND community = ?2", params![bot_id, community])?;
        tx.execute("DELETE FROM bot_communities WHERE bot_id = ?1 AND community = ?2", params![bot_id, community])?;
        tx.execute(
            "DELETE FROM channel_access WHERE account = ?1 AND channel IN (SELECT id FROM channels WHERE community = ?2)",
            params![account_id, community],
        )?;
        tx.execute("DELETE FROM members WHERE community = ?1 AND account = ?2", params![community, account_id])?;
        tx.commit()?;
        let out = load_bot_json(c, bot_id)?.unwrap();
        Ok(Ok((out, bot_username)))
    })??;

    app.live.to_community(app, community, json!({ "type": "member_left", "community": community, "username": bot_username }));
    app.live.to_community(app, community, json!({ "type": "community_updated", "community": community }));
    if app.brn.mode() == BrnMode::Og {
        app.brn.replicate_state(app, "admin:bot_detach");
    }
    Ok(json!({ "ok": true, "bot": bot_json }))
}

/// Returns whether a bot is enabled and permitted to participate in `channel` of `community`.
pub fn bot_allowed_in_channel(app: &Shared, bot_id: &str, community: &str, channel: &str) -> ApiResult<bool> {
    let allowed = app.db.with(|c| {
        let row: Option<(bool, String)> = c
            .query_row(
                "SELECT b.enabled, bc.channel_mode
                 FROM bots b
                 JOIN bot_communities bc ON bc.bot_id = b.id
                 WHERE b.id = ?1 AND bc.community = ?2",
                params![bot_id, community],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        let Some((enabled, mode)) = row else {
            return Ok(false);
        };
        if !enabled {
            return Ok(false);
        }
        let listed: bool = c.query_row(
            "SELECT EXISTS(SELECT 1 FROM bot_channels WHERE bot_id = ?1 AND community = ?2 AND channel = ?3)",
            params![bot_id, community, channel],
            |r| r.get(0),
        )?;
        Ok(match mode.as_str() {
            "allow" => listed,
            "deny" => !listed,
            _ => false,
        })
    })?;
    Ok(allowed)
}

pub async fn test_bot_persona(app: &Shared, bot_id: &str, message: Option<&str>) -> ApiResult<Value> {
    let (character, system_prompt, model, max_tokens) = app.db.with(|c| {
        let row: Option<(String, String, String, u32)> = c
            .query_row(
                "SELECT character, system_prompt, model, max_tokens FROM bots WHERE id = ?1",
                [bot_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )
            .optional()?;
        Ok(row)
    })?.ok_or_else(|| ApiError::not_found("No such bot"))?;

    let msg = message
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("Hey! Introduce yourself in one or two sentences.");
    if msg.chars().count() > 1000 {
        return Err(ApiError::bad("Test message can be at most 1000 characters"));
    }

    let full_prompt = if find_character(&character).is_some() {
        format!("{system_prompt}\n\n{BEACON_SQUAD_LORE}")
    } else {
        system_prompt
    };

    let model_opt = if model.is_empty() { None } else { Some(model.as_str()) };
    crate::ai::chat_completion(app, model_opt, Some(&full_prompt), msg, max_tokens.max(128), &format!("bot_test:{bot_id}")).await
}
