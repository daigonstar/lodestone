//! Server-admin configuration for connecting Beacon to a self-hosted OpenAI-compatible AI server
//! (such as llama-server, llama-swap, Ollama or vLLM) and listing its available models.
//!
//! Beacon's server remains end-to-end encrypted and never decrypts channel messages; this module
//! only manages the admin's endpoint configuration and connectivity/model discovery.

use crate::auth::Auth;
use crate::util::{ApiError, ApiResult};
use crate::Shared;
use axum::extract::State;
use axum::http::StatusCode;
use axum::Json;
use rusqlite::OptionalExtension;
use serde::Deserialize;
use serde_json::{json, Value};
use std::time::Duration;

fn read_setting(app: &Shared, db_key: &str, env_key: &str) -> Option<(String, &'static str)> {
    if let Ok(Some(v)) = app.db.with(|c| {
        c.query_row("SELECT v FROM server_settings WHERE k = ?1", [db_key], |r| r.get::<_, String>(0))
            .optional()
    }) {
        let v = v.trim().to_string();
        if !v.is_empty() {
            return Some((v, "db"));
        }
    }
    if let Ok(v) = std::env::var(env_key) {
        let v = v.trim().to_string();
        if !v.is_empty() {
            return Some((v, "env"));
        }
    }
    None
}

/// Normalize and validate a user-configured AI server base URL.
/// Strips trailing `/` and a trailing `/v1` so both `http://host:8080` and `http://host:8080/v1` work.
fn normalize_url(raw: &str) -> ApiResult<String> {
    let s = raw.trim();
    if s.len() > 500 || s.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err(ApiError::bad("Invalid AI server URL"));
    }
    let rest = if let Some(r) = s.strip_prefix("http://") {
        r
    } else if let Some(r) = s.strip_prefix("https://") {
        r
    } else {
        return Err(ApiError::bad("AI server URL must start with http:// or https://"));
    };
    if rest.contains('?') || rest.contains('#') {
        return Err(ApiError::bad("AI server URL must not include a query string or fragment"));
    }
    let authority = rest.split('/').next().unwrap_or("");
    if authority.is_empty() || authority.contains('@') {
        return Err(ApiError::bad("Invalid AI server host"));
    }
    let mut cleaned = s.trim_end_matches('/').to_string();
    if let Some(stripped) = cleaned.strip_suffix("/v1") {
        cleaned = stripped.trim_end_matches('/').to_string();
    }
    Ok(cleaned)
}

pub fn ai_url(app: &Shared) -> Option<(String, &'static str)> {
    let (raw, src) = read_setting(app, "ai_url", "BEACON_AI_URL")?;
    normalize_url(&raw).ok().map(|u| (u, src))
}

fn ai_api_key(app: &Shared) -> Option<(String, &'static str)> {
    read_setting(app, "ai_api_key", "BEACON_AI_API_KEY")
}

fn ai_model(app: &Shared) -> Option<(String, &'static str)> {
    read_setting(app, "ai_model", "BEACON_AI_MODEL")
}

pub fn is_configured(app: &Shared) -> bool {
    ai_url(app).is_some()
}

pub fn status_json(app: &Shared) -> Value {
    let (url, url_source) = match ai_url(app) {
        Some((u, s)) => (u, s),
        None => (String::new(), "none"),
    };
    let (has_key, key_source) = match ai_api_key(app) {
        Some((_, s)) => (true, s),
        None => (false, "none"),
    };
    let (model, model_source) = match ai_model(app) {
        Some((m, s)) => (m, s),
        None => (String::new(), "none"),
    };
    json!({
        "configured": !url.is_empty(),
        "url": url,
        "url_source": url_source,
        "has_key": has_key,
        "key_source": key_source,
        "model": model,
        "model_source": model_source,
    })
}

pub async fn status(State(app): State<Shared>, me: Auth) -> ApiResult<Json<Value>> {
    if !me.server_admin {
        return Err(ApiError::forbidden("Only server admins can manage AI settings"));
    }
    Ok(Json(status_json(&app)))
}

#[derive(Deserialize)]
pub struct UpdateAiReq {
    #[serde(default)]
    url: Option<String>,
    #[serde(default)]
    api_key: Option<String>,
    #[serde(default)]
    model: Option<String>,
}

fn upsert_or_delete(c: &rusqlite::Connection, key: &str, value: &str) -> rusqlite::Result<()> {
    if value.is_empty() {
        c.execute("DELETE FROM server_settings WHERE k = ?1", [key])?;
    } else {
        c.execute(
            "INSERT INTO server_settings (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = excluded.v",
            rusqlite::params![key, value],
        )?;
    }
    Ok(())
}

pub fn apply_update(app: &Shared, r: UpdateAiReq) -> ApiResult<Value> {
    let new_url = match r.url {
        Some(ref u) if u.trim().is_empty() => Some(String::new()),
        Some(ref u) => Some(normalize_url(u)?),
        None => None,
    };
    let new_key = match r.api_key {
        Some(ref k) => {
            let k = k.trim();
            if k.len() > 500 || k.chars().any(char::is_control) {
                return Err(ApiError::bad("Invalid AI API key"));
            }
            Some(k.to_string())
        }
        None => None,
    };
    let new_model = match r.model {
        Some(ref m) => {
            let m = m.trim();
            if m.len() > 200 || m.chars().any(char::is_control) {
                return Err(ApiError::bad("Invalid AI model name"));
            }
            Some(m.to_string())
        }
        None => None,
    };

    app.db.with(|c| {
        if let Some(u) = &new_url {
            upsert_or_delete(c, "ai_url", u)?;
        }
        if let Some(k) = &new_key {
            upsert_or_delete(c, "ai_api_key", k)?;
        }
        if let Some(m) = &new_model {
            upsert_or_delete(c, "ai_model", m)?;
        }
        Ok(())
    })?;

    if app.brn.mode() == crate::brn::BrnMode::Og {
        app.brn.replicate_state(app, "admin:ai");
    }

    let mut out = status_json(app);
    if let Some(obj) = out.as_object_mut() {
        obj.insert("ok".into(), json!(true));
    }
    Ok(out)
}

pub async fn update(State(app): State<Shared>, me: Auth, Json(r): Json<UpdateAiReq>) -> ApiResult<Json<Value>> {
    if !me.server_admin {
        return Err(ApiError::forbidden("Only server admins can manage AI settings"));
    }
    Ok(Json(apply_update(&app, r)?))
}

pub async fn fetch_models(app: &Shared, rate_key: &str) -> ApiResult<Value> {
    let Some((base_url, _)) = ai_url(app) else {
        return Err(ApiError::bad("AI server URL hasn't been configured yet"));
    };
    if !app.limits.allow(&format!("ai_models:{rate_key}"), 20, Duration::from_secs(60)) {
        return Err(ApiError(StatusCode::TOO_MANY_REQUESTS, "Too many AI model checks; wait a moment".into()));
    }
    let endpoint = format!("{base_url}/v1/models");
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|_| ApiError(StatusCode::BAD_GATEWAY, "Couldn't create HTTP client for AI server".into()))?;

    let mut req = client.get(&endpoint);
    if let Some((key, _)) = ai_api_key(app) {
        req = req.bearer_auth(key);
    }

    let resp = req
        .send()
        .await
        .map_err(|_| ApiError(StatusCode::BAD_GATEWAY, format!("Couldn't reach AI server at {base_url}")))?;
    let status = resp.status();
    if !status.is_success() {
        return Err(ApiError(StatusCode::BAD_GATEWAY, format!("AI server returned HTTP {}", status.as_u16())));
    }
    let body: Value = resp
        .json()
        .await
        .map_err(|_| ApiError(StatusCode::BAD_GATEWAY, "AI server returned an invalid JSON response".into()))?;

    let models: Vec<Value> = if let Some(arr) = body["data"].as_array() {
        arr.iter()
            .filter_map(|m| {
                let id = m["id"].as_str()?.trim();
                if id.is_empty() {
                    return None;
                }
                let owned_by = m["owned_by"].as_str().unwrap_or("");
                Some(json!({ "id": id, "owned_by": owned_by }))
            })
            .collect()
    } else if let Some(arr) = body["models"].as_array() {
        arr.iter()
            .filter_map(|m| {
                let id = m["id"].as_str().or_else(|| m["name"].as_str())?.trim();
                if id.is_empty() {
                    return None;
                }
                let owned_by = m["owned_by"].as_str().unwrap_or("");
                Some(json!({ "id": id, "owned_by": owned_by }))
            })
            .collect()
    } else {
        return Err(ApiError(StatusCode::BAD_GATEWAY, "AI server response did not contain a models list".into()));
    };

    Ok(json!({
        "ok": true,
        "url": base_url,
        "models": models,
    }))
}

pub async fn list_models(State(app): State<Shared>, me: Auth) -> ApiResult<Json<Value>> {
    if !me.server_admin {
        return Err(ApiError::forbidden("Only server admins can query AI models"));
    }
    Ok(Json(fetch_models(&app, &me.device).await?))
}

#[derive(Deserialize, Default)]
pub struct TestAiReq {
    #[serde(default)]
    pub model: Option<String>,
}

const TEST_PROMPT: &str = "Are you alive? What model are you?";

/// Remove `<think>...</think>` blocks (and any unclosed trailing `<think>...`) from model output.
fn strip_think_tags(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(start) = rest.find("<think>") {
        out.push_str(&rest[..start]);
        rest = &rest[start + "<think>".len()..];
        if let Some(end) = rest.find("</think>") {
            rest = &rest[end + "</think>".len()..];
        } else {
            // Unclosed <think> block — drop the remainder.
            rest = "";
            break;
        }
    }
    out.push_str(rest);
    out.trim().to_string()
}

pub async fn chat_messages(
    app: &Shared,
    model_override: Option<&str>,
    messages: Vec<Value>,
    max_tokens: u32,
    rate_key: &str,
) -> ApiResult<Value> {
    let Some((base_url, _)) = ai_url(app) else {
        return Err(ApiError::bad("AI server URL hasn't been configured yet"));
    };
    let model = match model_override.map(str::trim).filter(|m| !m.is_empty()) {
        Some(m) => m.to_string(),
        None => match ai_model(app) {
            Some((m, _)) => m,
            None => return Err(ApiError::bad("Select a model before running a prompt")),
        },
    };
    if model.len() > 200 || model.chars().any(char::is_control) {
        return Err(ApiError::bad("Invalid AI model name"));
    }
    if !app.limits.allow(rate_key, 20, Duration::from_secs(60)) {
        return Err(ApiError(StatusCode::TOO_MANY_REQUESTS, "Too many AI requests; wait a moment".into()));
    }

    let endpoint = format!("{base_url}/v1/chat/completions");
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|_| ApiError(StatusCode::BAD_GATEWAY, "Couldn't create HTTP client for AI server".into()))?;
    let api_key = ai_api_key(app).map(|(k, _)| k);
    let clamped_tokens = max_tokens.clamp(16, 2048);

    // Send `"think": false` + `"reasoning_effort": "none"` first so Ollama/Qwen thinking models
    // answer directly without wasting tokens on hidden chain-of-thought. If a strict OpenAI API
    // rejects extra fields with HTTP 400, automatically fall back to the standard OpenAI payload.
    let send = |include_think_false: bool| {
        let mut payload = json!({
            "model": model,
            "messages": messages,
            "max_tokens": clamped_tokens,
        });
        if include_think_false {
            payload["think"] = json!(false);
            payload["reasoning_effort"] = json!("none");
        }
        let mut req = client.post(&endpoint).json(&payload);
        if let Some(ref key) = api_key {
            req = req.bearer_auth(key);
        }
        req.send()
    };

    let started = std::time::Instant::now();
    let mut resp = send(true)
        .await
        .map_err(|_| ApiError(StatusCode::BAD_GATEWAY, format!("Couldn't reach AI server at {base_url}")))?;
    if resp.status() == reqwest::StatusCode::BAD_REQUEST {
        resp = send(false)
            .await
            .map_err(|_| ApiError(StatusCode::BAD_GATEWAY, format!("Couldn't reach AI server at {base_url}")))?;
    }
    let latency_ms = started.elapsed().as_millis() as u64;
    let status = resp.status();
    if !status.is_success() {
        return Err(ApiError(StatusCode::BAD_GATEWAY, format!("AI server returned HTTP {}", status.as_u16())));
    }
    let body: Value = resp
        .json()
        .await
        .map_err(|_| ApiError(StatusCode::BAD_GATEWAY, "AI server returned an invalid JSON response".into()))?;

    let msg = &body["choices"][0]["message"];
    let raw_content = msg["content"].as_str().unwrap_or("");
    let reply = strip_think_tags(raw_content);
    if reply.is_empty() {
        return Err(ApiError(
            StatusCode::BAD_GATEWAY,
            "AI server returned an empty reply (model may have spent all tokens thinking; try raising Max Tokens or using a non-thinking model)".into(),
        ));
    }
    let reported_model = body["model"].as_str().filter(|s| !s.trim().is_empty()).unwrap_or(&model);

    Ok(json!({
        "ok": true,
        "model": reported_model,
        "reply": reply,
        "latency_ms": latency_ms,
    }))
}

pub async fn chat_completion(
    app: &Shared,
    model_override: Option<&str>,
    system_prompt: Option<&str>,
    user_message: &str,
    max_tokens: u32,
    rate_key: &str,
) -> ApiResult<Value> {
    let mut messages = Vec::new();
    if let Some(sys) = system_prompt.map(str::trim).filter(|s| !s.is_empty()) {
        messages.push(json!({ "role": "system", "content": sys }));
    }
    messages.push(json!({ "role": "user", "content": user_message }));
    let mut out = chat_messages(app, model_override, messages, max_tokens, rate_key).await?;
    if let Some(obj) = out.as_object_mut() {
        obj.insert("prompt".into(), json!(user_message));
    }
    Ok(out)
}

pub async fn run_test_prompt(app: &Shared, model_override: Option<&str>, rate_key: &str) -> ApiResult<Value> {
    chat_completion(app, model_override, None, TEST_PROMPT, 512, &format!("ai_test:{rate_key}")).await
}

pub async fn test_prompt(State(app): State<Shared>, me: Auth, Json(r): Json<TestAiReq>) -> ApiResult<Json<Value>> {
    if !me.server_admin {
        return Err(ApiError::forbidden("Only server admins can test AI models"));
    }
    Ok(Json(run_test_prompt(&app, r.model.as_deref(), &me.device).await?))
}
