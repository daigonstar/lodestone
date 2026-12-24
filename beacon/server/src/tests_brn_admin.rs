//! Tests for the separate-port Admin Settings UI, full user stats, startup wait mode,
//! and Beacon Relay Network (BRN) claiming, write forwarding, replication, and Deputy failover.

use crate::admin::{bootstrap_token_if_needed, router as admin_router};
use crate::api::router as api_router;
use crate::brn::BrnMode;
use crate::db::Db;
use crate::util::{b64, new_id};
use crate::{app, serve, serve_admin, Config, Shared};
use axum::body::Body;
use axum::http::{header, Request, StatusCode};
use ed25519_dalek::{Signer, SigningKey};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use tower::ServiceExt;

fn test_server(public_url: &str) -> (Shared, String, String, String) {
    let db = Db::memory();
    let setup_code = db.setup_code_if_new().unwrap().unwrap();
    let blob_dir = std::env::temp_dir().join(format!("beacon-brn-blobs-{}-{}", std::process::id(), new_id()));
    let state = app(
        Config {
            public_url: public_url.into(),
            admin_only_communities: false,
            blob_dir,
            max_file: 10 * 1024 * 1024,
            community_quota: 200 * 1024 * 1024,
            media_addr: None,
            media_bind: String::new(),
        },
        db,
    );
    let claim_code = state.brn.claim_code_if_wait(&state.db).unwrap().unwrap();
    let admin_token = bootstrap_token_if_needed(&state.db, None).unwrap().unwrap();
    (state, setup_code, claim_code, admin_token)
}

async fn admin_call(app: &Shared, method: &str, path: &str, cookie: Option<&str>, csrf: bool, body: Value) -> (StatusCode, Option<String>, Value) {
    let mut req = Request::builder().method(method).uri(path).header("content-type", "application/json");
    if let Some(c) = cookie {
        req = req.header(header::COOKIE, c);
    }
    if csrf {
        req = req.header("x-beacon-admin", "1");
    }
    let body = if body.is_null() { Body::empty() } else { Body::from(body.to_string()) };
    let res = admin_router(app.clone()).oneshot(req.body(body).unwrap()).await.unwrap();
    let status = res.status();
    let set_cookie = res
        .headers()
        .get(header::SET_COOKIE)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    (status, set_cookie, serde_json::from_slice(&bytes).unwrap_or(Value::Null))
}

async fn api_call(app: &Shared, method: &str, path: &str, token: Option<&str>, body: Value) -> (StatusCode, Value) {
    let mut req = Request::builder().method(method).uri(path).header("content-type", "application/json");
    if let Some(t) = token {
        req = req.header("authorization", format!("Bearer {t}"));
    }
    let body = if body.is_null() { Body::empty() } else { Body::from(body.to_string()) };
    let res = api_router(app.clone()).oneshot(req.body(body).unwrap()).await.unwrap();
    let status = res.status();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    (status, serde_json::from_slice(&bytes).unwrap_or(Value::Null))
}

fn cookie_pair(set_cookie: &str) -> String {
    set_cookie.split(';').next().unwrap().to_string()
}

struct Dev(SigningKey);
impl Dev {
    fn new() -> Self {
        Self(SigningKey::generate(&mut rand::rngs::OsRng))
    }
    fn pub_b64(&self) -> String {
        b64(self.0.verifying_key().as_bytes())
    }
    fn sign(&self, msg: &str) -> String {
        b64(&self.0.sign(msg.as_bytes()).to_bytes())
    }
    async fn register(&self, app: &Shared, user: &str, invite: &str) -> (StatusCode, Value) {
        let sig = self.sign(&format!("lodestone-beacon/v1 register {} {user} {}", app.cfg.public_url, self.pub_b64()));
        api_call(app, "POST", "/v1/register", None, json!({ "username": user, "device_key": self.pub_b64(), "signature": sig, "invite": invite })).await
    }
    async fn sign_in(&self, app: &Shared) -> String {
        let (s, c) = api_call(app, "POST", "/v1/challenge", None, json!({ "device_key": self.pub_b64() })).await;
        assert_eq!(s, StatusCode::OK, "{c}");
        let nonce = c["nonce"].as_str().unwrap();
        let sig = self.sign(&format!("lodestone-beacon/v1 login {} {nonce}", app.cfg.public_url));
        let (s, r) = api_call(app, "POST", "/v1/session", None, json!({ "device_key": self.pub_b64(), "nonce": nonce, "signature": sig })).await;
        assert_eq!(s, StatusCode::OK, "{r}");
        r["token"].as_str().unwrap().to_string()
    }
}

#[tokio::test]
async fn admin_bootstrap_token_and_password_creation_flow() {
    let (app, _setup, _claim, boot_token) = test_server("https://beacon.test");

    // Unauthenticated requests are rejected.
    let (s, _, _) = admin_call(&app, "GET", "/api/overview", None, false, Value::Null).await;
    assert_eq!(s, StatusCode::UNAUTHORIZED);

    // Wrong bootstrap token is rejected.
    let (s, _, _) = admin_call(&app, "POST", "/api/login", None, true, json!({ "secret": "wrong" })).await;
    assert_eq!(s, StatusCode::UNAUTHORIZED);

    // Valid one-time bootstrap token logs in and signals must_set_password=true with secure cookie flags.
    let (s, sc, body) = admin_call(&app, "POST", "/api/login", None, true, json!({ "secret": boot_token })).await;
    assert_eq!(s, StatusCode::OK, "{body}");
    assert_eq!(body["must_set_password"], true);
    let sc = sc.expect("Set-Cookie header");
    assert!(sc.contains("HttpOnly") && sc.contains("SameSite=Strict"), "{sc}");
    let cookie = cookie_pair(&sc);

    // Missing CSRF header on mutating endpoint is rejected.
    let (s, _, _) = admin_call(&app, "POST", "/api/password", Some(&cookie), false, json!({ "new_password": "very-strong-password-123" })).await;
    assert_eq!(s, StatusCode::FORBIDDEN);

    // Too-short password is rejected.
    let (s, _, _) = admin_call(&app, "POST", "/api/password", Some(&cookie), true, json!({ "new_password": "short" })).await;
    assert_eq!(s, StatusCode::BAD_REQUEST);

    // Creating a strong password succeeds and invalidates the bootstrap token permanently.
    let (s, _, body) = admin_call(&app, "POST", "/api/password", Some(&cookie), true, json!({ "new_password": "correct-horse-battery-staple" })).await;
    assert_eq!(s, StatusCode::OK, "{body}");
    assert_eq!(body["must_set_password"], false);

    // Re-using the bootstrap token now fails.
    let (s, _, _) = admin_call(&app, "POST", "/api/login", None, true, json!({ "secret": boot_token })).await;
    assert_eq!(s, StatusCode::UNAUTHORIZED);

    // Signing in with the newly created password works and must_set_password is false.
    let (s, _, body) = admin_call(&app, "POST", "/api/login", None, true, json!({ "secret": "correct-horse-battery-staple" })).await;
    assert_eq!(s, StatusCode::OK, "{body}");
    assert_eq!(body["must_set_password"], false);
}

#[tokio::test]
async fn admin_settings_and_community_management_take_effect_live() {
    let (app, setup, _claim, boot_token) = test_server("https://beacon.test");
    let (_, sc, _) = admin_call(&app, "POST", "/api/login", None, true, json!({ "secret": boot_token })).await;
    let cookie = cookie_pair(&sc.unwrap());

    // Register admin (alice) and normal member (bob).
    let alice = Dev::new();
    assert_eq!(alice.register(&app, "alice", &setup).await.0, StatusCode::OK);
    let alice_tok = alice.sign_in(&app).await;
    let (s, comm) = api_call(&app, "POST", "/v1/communities", Some(&alice_tok), json!({ "name": "Guild" })).await;
    assert_eq!(s, StatusCode::OK);
    let comm_id = comm["id"].as_str().unwrap().to_string();

    let (_, inv) = api_call(&app, "POST", &format!("/v1/communities/{comm_id}/invites"), Some(&alice_tok), json!({ "max_uses": 5, "expires_in": 3600 })).await;
    let bob = Dev::new();
    assert_eq!(bob.register(&app, "bob", inv["code"].as_str().unwrap()).await.0, StatusCode::OK);
    let bob_tok = bob.sign_in(&app).await;

    // Enable admin_only_communities via Admin UI -> bob can no longer create a community.
    let (s, _, _) = admin_call(&app, "PATCH", "/api/settings", Some(&cookie), true, json!({ "admin_only_communities": true, "server_name": "My Clan" })).await;
    assert_eq!(s, StatusCode::OK);
    let (s, _) = api_call(&app, "POST", "/v1/communities", Some(&bob_tok), json!({ "name": "Bob's" })).await;
    assert_eq!(s, StatusCode::FORBIDDEN);

    // Enable maintenance_mode -> client writes return 503.
    let (s, _, _) = admin_call(&app, "PATCH", "/api/settings", Some(&cookie), true, json!({ "maintenance_mode": true })).await;
    assert_eq!(s, StatusCode::OK);
    let (s, _) = api_call(&app, "POST", "/v1/communities", Some(&alice_tok), json!({ "name": "Blocked" })).await;
    assert_eq!(s, StatusCode::SERVICE_UNAVAILABLE);
    let (s, _, _) = admin_call(&app, "PATCH", "/api/settings", Some(&cookie), true, json!({ "maintenance_mode": false })).await;
    assert_eq!(s, StatusCode::OK);

    // Admin can edit community name, description, quota override, and add channels.
    let (s, _, _) = admin_call(
        &app,
        "PATCH",
        &format!("/api/communities/{comm_id}"),
        Some(&cookie),
        true,
        json!({ "name": "Renamed Guild", "description": "Managed by server admin", "quota_mb": 512 }),
    )
    .await;
    assert_eq!(s, StatusCode::OK);
    let (s, _, detail) = admin_call(&app, "GET", &format!("/api/communities/{comm_id}"), Some(&cookie), false, Value::Null).await;
    assert_eq!(s, StatusCode::OK);
    assert_eq!(detail["name"], "Renamed Guild");
    assert_eq!(detail["quota_mb"], 512);
}

#[tokio::test]
async fn full_user_stats_tracks_posts_attachments_and_call_time() {
    let (app, setup, _claim, boot_token) = test_server("https://beacon.test");
    let (_, sc, _) = admin_call(&app, "POST", "/api/login", None, true, json!({ "secret": boot_token })).await;
    let cookie = cookie_pair(&sc.unwrap());

    let alice = Dev::new();
    assert_eq!(alice.register(&app, "alice", &setup).await.0, StatusCode::OK);
    let tok = alice.sign_in(&app).await;
    let (_, comm) = api_call(&app, "POST", "/v1/communities", Some(&tok), json!({ "name": "StatsClub" })).await;
    let comm_id = comm["id"].as_str().unwrap().to_string();
    let text_ch = comm["channels"][0]["id"].as_str().unwrap().to_string();
    let (_, media_ch_v) = api_call(&app, "POST", &format!("/v1/communities/{comm_id}/channels"), Some(&tok), json!({ "name": "pics", "kind": "media" })).await;
    let media_ch = media_ch_v["id"].as_str().unwrap().to_string();
    let (_, forum_ch_v) = api_call(&app, "POST", &format!("/v1/communities/{comm_id}/channels"), Some(&tok), json!({ "name": "threads", "kind": "forum" })).await;
    let forum_ch = forum_ch_v["id"].as_str().unwrap().to_string();

    // Send 2 text posts, 1 media post, 1 forum post, and 1 commit (commit should not count as a post).
    let msg_body = b64(b"ciphertext");
    for (ch, kind) in [
        (&text_ch, "application"),
        (&text_ch, "application"),
        (&text_ch, "commit"),
        (&media_ch, "application"),
        (&forum_ch, "application"),
    ] {
        let (s, _) = api_call(&app, "POST", &format!("/v1/channels/{ch}/messages"), Some(&tok), json!({ "kind": kind, "epoch": 0, "body": msg_body })).await;
        assert_eq!(s, StatusCode::OK);
    }

    // Upload 1 encrypted attachment to the media channel.
    let req = Request::builder()
        .method("POST")
        .uri(format!("/v1/channels/{media_ch}/blobs"))
        .header("authorization", format!("Bearer {tok}"))
        .body(Body::from(vec![42u8; 1024]))
        .unwrap();
    let resp = api_router(app.clone()).oneshot(req).await.unwrap();
    assert_eq!(resp.status(), StatusCode::OK);

    // Record a 185-second voice call session for alice.
    let account_id: i64 = app.db.with(|c| c.query_row("SELECT id FROM accounts WHERE username = 'alice'", [], |r| r.get(0))).unwrap();
    crate::stats::record_call_join(&app.db, account_id, &comm_id, &text_ch, &alice.pub_b64(), 1000);
    crate::stats::record_call_leave(&app.db, &text_ch, &alice.pub_b64(), 1185);

    // Query Admin Users & Stats endpoint.
    let (s, _, users) = admin_call(&app, "GET", "/api/users", Some(&cookie), false, Value::Null).await;
    assert_eq!(s, StatusCode::OK);
    let u = &users["users"][0];
    assert_eq!(u["username"], "alice");
    assert_eq!(u["posts_total"], 4);
    assert_eq!(u["media_posts_count"], 1);
    assert_eq!(u["forum_posts_count"], 1);
    assert_eq!(u["attachments_count"], 1);
    assert_eq!(u["attachments_bytes"], 1024);
    assert_eq!(u["media_attachments_count"], 1);
    assert_eq!(u["call_time_secs"], 185);
    assert_eq!(u["call_sessions_count"], 1);

    // Detailed per-community breakdown.
    let (s, _, detail) = admin_call(&app, "GET", &format!("/api/users/{account_id}"), Some(&cookie), false, Value::Null).await;
    assert_eq!(s, StatusCode::OK);
    assert_eq!(detail["by_community"][0]["posts"], 4);
    assert_eq!(detail["by_community"][0]["call_time_secs"], 185);
}

#[tokio::test]
async fn wait_mode_promotes_to_og_on_first_admin_and_refuses_claims() {
    let (app, setup, claim, _boot) = test_server("https://og.test");
    assert_eq!(app.brn.mode(), BrnMode::Wait);

    // Register first admin -> transitions to OG and revokes claim code.
    let alice = Dev::new();
    assert_eq!(alice.register(&app, "alice", &setup).await.0, StatusCode::OK);
    assert_eq!(app.brn.mode(), BrnMode::Og);

    // Attempting to claim this server as a node is now refused with 409.
    let (s, _) = api_call(
        &app,
        "POST",
        "/brn/v1/claim",
        None,
        json!({ "og_node_id": "abc", "og_public_key": "abc", "og_url": "https://other.test", "claim_code": claim, "signature": "abc", "nodes": [], "snapshot": {} }),
    )
    .await;
    assert_eq!(s, StatusCode::CONFLICT);
}

async fn spawn_node() -> (Shared, String, String, String, String, tokio::task::JoinHandle<()>) {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let url = format!("http://127.0.0.1:{port}");
    let (state, setup, claim, boot) = test_server(&url);
    *state.local_addr.write().unwrap() = Some(url.clone());
    let s2 = state.clone();
    let handle = tokio::spawn(async move {
        let _ = serve(listener, s2).await;
    });
    (state, url, setup, claim, boot, handle)
}

#[tokio::test]
async fn brn_claim_closes_admin_port_replicates_writes_and_fails_over_to_deputy() {
    let (og, og_url, og_setup, _og_claim, _og_boot, og_handle) = spawn_node().await;
    let (node1, n1_url, _n1_setup, n1_claim, _n1_boot, _n1_handle) = spawn_node().await;
    let (node2, n2_url, _n2_setup, n2_claim, _n2_boot, _n2_handle) = spawn_node().await;

    // Start Node 1's separate-port Admin UI listener to verify it closes immediately on claim.
    let n1_admin_listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let n1_admin_port = n1_admin_listener.local_addr().unwrap().port();
    let n1_admin_handle = tokio::spawn(serve_admin(n1_admin_listener, node1.clone()));

    let http = reqwest::Client::new();
    let health = http.get(format!("http://127.0.0.1:{n1_admin_port}/api/health")).send().await.unwrap();
    assert_eq!(health.status(), StatusCode::OK);

    // Set up OG with alice + a community.
    let alice = Dev::new();
    assert_eq!(alice.register(&og, "alice", &og_setup).await.0, StatusCode::OK);
    let alice_tok = alice.sign_in(&og).await;
    let (_, comm) = api_call(&og, "POST", "/v1/communities", Some(&alice_tok), json!({ "name": "ClusterGuild" })).await;
    let ch_id = comm["channels"][0]["id"].as_str().unwrap().to_string();

    // OG claims Node 1 and Node 2.
    let claimed1 = og.brn.claim_node(&og, &n1_url, &n1_claim).await.expect("claim node1");
    assert_eq!(claimed1.node_id, node1.brn.node_id());
    assert_eq!(node1.brn.mode(), BrnMode::Node);

    // Node 1's Admin UI listener must shut down immediately after being claimed!
    tokio::time::timeout(std::time::Duration::from_secs(2), n1_admin_handle)
        .await
        .expect("admin port should close promptly after claim")
        .unwrap()
        .unwrap();

    let claimed2 = og.brn.claim_node(&og, &n2_url, &n2_claim).await.expect("claim node2");
    assert_eq!(claimed2.node_id, node2.brn.node_id());

    // OG automatically nominated Node 1 as Deputy.
    let nodes = og.brn.list_nodes(&og.db).unwrap();
    assert!(nodes.iter().any(|n| n.node_id == node1.brn.node_id() && n.role == "deputy"), "{nodes:?}");

    // Cross-node write forwarding: alice sends a message to Node 2 (non-orchestrator),
    // which forwards to OG and replicates back to all nodes.
    let msg_resp = http
        .post(format!("{n2_url}/v1/channels/{ch_id}/messages"))
        .header("authorization", format!("Bearer {alice_tok}"))
        .json(&json!({ "kind": "application", "epoch": 0, "body": b64(b"hello-from-node2") }))
        .send()
        .await
        .unwrap();
    assert_eq!(msg_resp.status(), StatusCode::OK);

    // Both OG and Node 1 immediately have the replicated message!
    let (s, og_msgs) = api_call(&og, "GET", &format!("/v1/channels/{ch_id}/messages?after=0"), Some(&alice_tok), Value::Null).await;
    assert_eq!(s, StatusCode::OK);
    assert_eq!(og_msgs["messages"].as_array().unwrap().len(), 1);

    let (s, n1_msgs) = api_call(&node1, "GET", &format!("/v1/channels/{ch_id}/messages?after=0"), Some(&alice_tok), Value::Null).await;
    assert_eq!(s, StatusCode::OK);
    assert_eq!(n1_msgs["messages"].as_array().unwrap().len(), 1);

    // Unsigned / tampered BRN status request is rejected.
    let unauth = http.get(format!("{n1_url}/brn/v1/status")).send().await.unwrap();
    assert_eq!(unauth.status(), StatusCode::UNAUTHORIZED);

    // Orchestration command: OG pushes set_drain=true to Node 2, then resumes it.
    let res = og.brn.issue_command(&og, node2.brn.node_id(), "set_drain", json!({ "drain": true })).await.unwrap();
    assert_eq!(res["results"][0]["ok"], true);
    assert!(node2.runtime.get().maintenance_mode);
    let res = og.brn.issue_command(&og, node2.brn.node_id(), "set_drain", json!({ "drain": false })).await.unwrap();
    assert_eq!(res["results"][0]["ok"], true);
    assert!(!node2.runtime.get().maintenance_mode);

    // Simulate OG going offline!
    og_handle.abort();
    // Wait briefly for socket to close.
    tokio::time::sleep(std::time::Duration::from_millis(50)).await;
    let _ = og_url; // keep binding alive until abort

    // Deputy (node1) misses `brn_failover_misses` (default 3) heartbeats and promotes to Acting Orchestrator.
    for _ in 0..3 {
        node1.brn.tick_once(&node1).await;
    }
    assert!(node1.brn.is_active_orchestrator(), "Deputy should become acting orchestrator");
    assert_eq!(node2.brn.acting_orchestrator().as_deref(), Some(node1.brn.node_id()));

    // While OG is offline, a client posting to Node 2 seamlessly routes through Acting Deputy (node1)!
    let msg_resp2 = http
        .post(format!("{n2_url}/v1/channels/{ch_id}/messages"))
        .header("authorization", format!("Bearer {alice_tok}"))
        .json(&json!({ "kind": "application", "epoch": 0, "body": b64(b"failover-message") }))
        .send()
        .await
        .unwrap();
    assert_eq!(msg_resp2.status(), StatusCode::OK);

    let (s, n1_msgs2) = api_call(&node1, "GET", &format!("/v1/channels/{ch_id}/messages?after=0"), Some(&alice_tok), Value::Null).await;
    assert_eq!(s, StatusCode::OK);
    assert_eq!(n1_msgs2["messages"].as_array().unwrap().len(), 2);
}

#[tokio::test]
async fn inplace_v1_upgrade_with_existing_accounts_becomes_og_with_node_row() {
    let dir = std::env::temp_dir().join(format!("beacon-upgrade-v1-{}-{}", std::process::id(), new_id()));
    std::fs::create_dir_all(&dir).unwrap();
    let db_path = dir.join("beacon.db");

    // Simulate an active v1 database with an existing admin account.
    {
        let c = rusqlite::Connection::open(&db_path).unwrap();
        c.execute_batch(
            "CREATE TABLE accounts (id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE, server_admin INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'online', status_text TEXT NOT NULL DEFAULT '', identity_key TEXT);
             CREATE TABLE communities (id TEXT PRIMARY KEY, name TEXT NOT NULL, owner INTEGER NOT NULL, created INTEGER NOT NULL, description TEXT NOT NULL DEFAULT '', icon BLOB, icon_type TEXT, banner BLOB, banner_type TEXT);
             CREATE TABLE channels (id TEXT PRIMARY KEY, community TEXT NOT NULL, name TEXT NOT NULL, epoch INTEGER NOT NULL DEFAULT 0, next_seq INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL, topic TEXT NOT NULL DEFAULT '', position INTEGER NOT NULL DEFAULT 0, kind TEXT NOT NULL DEFAULT 'text', category TEXT, parent TEXT, post_rule TEXT NOT NULL DEFAULT 'everyone', private INTEGER NOT NULL DEFAULT 0, share_history INTEGER NOT NULL DEFAULT 0);
             INSERT INTO accounts (username, server_admin, created) VALUES ('founder', 1, 1700000000);
             PRAGMA user_version = 1;",
        )
        .unwrap();
    }

    // Open with v2 server code: should back up, migrate, auto-set OG mode, and register OG in brn_nodes.
    let db = Db::open(&db_path).unwrap();
    let state = crate::app_with_data_dir(
        Config {
            public_url: "https://existing.beacon.test".into(),
            admin_only_communities: false,
            blob_dir: dir.join("blobs"),
            max_file: 10 * 1024 * 1024,
            community_quota: 2048 * 1024 * 1024,
            media_addr: None,
            media_bind: String::new(),
        },
        db,
        Some(&dir),
    );

    assert_eq!(state.brn.mode(), BrnMode::Og);
    assert!(state.brn.claim_code_if_wait(&state.db).unwrap().is_none());
    let nodes = state.brn.list_nodes(&state.db).unwrap();
    assert_eq!(nodes.len(), 1);
    assert_eq!(nodes[0].role, "og");
    assert_eq!(nodes[0].url, "https://existing.beacon.test");

    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn admin_panel_ai_settings_and_model_discovery() {
    let (app, _setup, _claim, boot_token) = test_server("https://beacon.test");
    let (s, sc, _) = admin_call(&app, "POST", "/api/login", None, true, json!({ "secret": boot_token })).await;
    assert_eq!(s, StatusCode::OK);
    let cookie = cookie_pair(&sc.unwrap());

    // Initial settings include unconfigured AI block.
    let (s, _, st) = admin_call(&app, "GET", "/api/settings", Some(&cookie), false, Value::Null).await;
    assert_eq!(s, StatusCode::OK);
    assert_eq!(st["ai"]["configured"], false);

    // CSRF header is required for PUT /api/settings/ai.
    let (s, _, _) = admin_call(&app, "PUT", "/api/settings/ai", Some(&cookie), false, json!({ "url": "http://127.0.0.1:8080" })).await;
    assert_eq!(s, StatusCode::FORBIDDEN);

    // Start a mock local OpenAI-compatible AI server.
    let mock = axum::Router::new().route(
        "/v1/models",
        axum::routing::get(|| async {
            axum::Json(json!({
                "object": "list",
                "data": [{ "id": "qwen2.5-14b-q4", "owned_by": "llamacpp" }]
            }))
        }),
    );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let task = tokio::spawn(async move {
        axum::serve(listener, mock).await.unwrap();
    });

    // Save AI URL via Admin Panel and list models.
    let mock_url = format!("http://{addr}");
    let (s, _, saved) = admin_call(&app, "PUT", "/api/settings/ai", Some(&cookie), true, json!({ "url": mock_url })).await;
    assert_eq!(s, StatusCode::OK, "{saved}");
    assert_eq!(saved["configured"], true);
    assert_eq!(saved["url"], mock_url);

    let (s, _, models) = admin_call(&app, "GET", "/api/settings/ai/models", Some(&cookie), false, Value::Null).await;
    assert_eq!(s, StatusCode::OK, "{models}");
    assert_eq!(models["ok"], true);
    assert_eq!(models["models"][0]["id"], "qwen2.5-14b-q4");

    task.abort();
    let _ = task.await;
}

#[tokio::test]
async fn admin_panel_ai_test_prompt_sends_alive_check_and_returns_reply() {
    let (app, _setup, _claim, boot_token) = test_server("https://beacon.test");
    let (s, sc, _) = admin_call(&app, "POST", "/api/login", None, true, json!({ "secret": boot_token })).await;
    assert_eq!(s, StatusCode::OK);
    let cookie = cookie_pair(&sc.unwrap());

    // CSRF header required.
    let (s, _, _) = admin_call(&app, "POST", "/api/settings/ai/test", Some(&cookie), false, json!({ "model": "qwen2.5-14b-q4" })).await;
    assert_eq!(s, StatusCode::FORBIDDEN);

    // Fails with 400 if AI URL isn't configured yet.
    let (s, _, _) = admin_call(&app, "POST", "/api/settings/ai/test", Some(&cookie), true, json!({ "model": "qwen2.5-14b-q4" })).await;
    assert_eq!(s, StatusCode::BAD_REQUEST);

    // Mock OpenAI-compatible /v1/chat/completions endpoint.
    let mock = axum::Router::new().route(
        "/v1/chat/completions",
        axum::routing::post(|headers: axum::http::HeaderMap, axum::Json(body): axum::Json<Value>| async move {
            let auth = headers.get("authorization").and_then(|v| v.to_str().ok()).unwrap_or("");
            if auth != "Bearer test-ai-key" {
                return (StatusCode::UNAUTHORIZED, axum::Json(json!({ "error": "bad key" })));
            }
            let model = body["model"].as_str().unwrap_or("").to_string();
            let prompt = body["messages"][0]["content"].as_str().unwrap_or("");
            assert!(prompt.to_ascii_lowercase().contains("are you alive"), "unexpected prompt: {prompt}");
            assert!(prompt.to_ascii_lowercase().contains("what model are you"), "unexpected prompt: {prompt}");
            (
                StatusCode::OK,
                axum::Json(json!({
                    "id": "chatcmpl-test",
                    "model": model,
                    "choices": [{
                        "index": 0,
                        "message": {
                            "role": "assistant",
                            "content": "Yes, I am alive! I am qwen2.5-14b-q4."
                        },
                        "finish_reason": "stop"
                    }]
                })),
            )
        }),
    );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let task = tokio::spawn(async move {
        axum::serve(listener, mock).await.unwrap();
    });

    let mock_url = format!("http://{addr}");
    admin_call(&app, "PUT", "/api/settings/ai", Some(&cookie), true, json!({ "url": mock_url, "api_key": "test-ai-key" })).await;

    // Missing model returns 400 when no default model is saved.
    let (s, _, _) = admin_call(&app, "POST", "/api/settings/ai/test", Some(&cookie), true, json!({})).await;
    assert_eq!(s, StatusCode::BAD_REQUEST);

    // Passing a selected model succeeds and returns the model's reply.
    let (s, _, res) = admin_call(&app, "POST", "/api/settings/ai/test", Some(&cookie), true, json!({ "model": "qwen2.5-14b-q4" })).await;
    assert_eq!(s, StatusCode::OK, "{res}");
    assert_eq!(res["ok"], true);
    assert_eq!(res["model"], "qwen2.5-14b-q4");
    assert_eq!(res["reply"], "Yes, I am alive! I am qwen2.5-14b-q4.");
    assert!(res["latency_ms"].as_u64().is_some());

    task.abort();
    let _ = task.await;
}

#[tokio::test]
async fn admin_panel_ai_test_prompt_hides_thinking_and_falls_back_if_think_rejected() {
    let (app, _setup, _claim, boot_token) = test_server("https://beacon.test");
    let (_, sc, _) = admin_call(&app, "POST", "/api/login", None, true, json!({ "secret": boot_token })).await;
    let cookie = cookie_pair(&sc.unwrap());

    // Mock strict API that rejects `"think"` with 400 and returns `<think>` tags inside content.
    let mock = axum::Router::new().route(
        "/v1/chat/completions",
        axum::routing::post(|axum::Json(body): axum::Json<Value>| async move {
            if body.get("think").is_some() {
                return (StatusCode::BAD_REQUEST, axum::Json(json!({ "error": "unknown field think" })));
            }
            (
                StatusCode::OK,
                axum::Json(json!({
                    "model": "qwen3.5:9b",
                    "choices": [{
                        "message": {
                            "role": "assistant",
                            "content": "<think>internal reasoning that must be hidden</think>\nBlossoms fall, blades stay sharp. Ready to roll."
                        }
                    }]
                })),
            )
        }),
    );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let task = tokio::spawn(async move {
        axum::serve(listener, mock).await.unwrap();
    });

    admin_call(&app, "PUT", "/api/settings/ai", Some(&cookie), true, json!({ "url": format!("http://{addr}") })).await;
    let (s, _, res) = admin_call(&app, "POST", "/api/settings/ai/test", Some(&cookie), true, json!({ "model": "qwen3.5:9b" })).await;
    assert_eq!(s, StatusCode::OK, "{res}");
    assert_eq!(res["reply"], "Blossoms fall, blades stay sharp. Ready to roll.");

    task.abort();
    let _ = task.await;
}

#[tokio::test]
async fn bot_builder_characters_community_bot_role_channel_rules_and_persona_test() {
    let (app, setup_code, _claim, boot_token) = test_server("https://beacon.test");
    let (_, sc, _) = admin_call(&app, "POST", "/api/login", None, true, json!({ "secret": boot_token })).await;
    let cookie = cookie_pair(&sc.unwrap());

    // Create an owner account + community with two channels (`general` + `bot-zone`).
    let alice = Dev::new();
    alice.register(&app, "alice", &setup_code).await;
    let ta = alice.sign_in(&app).await;
    let (s, comm) = api_call(&app, "POST", "/v1/communities", Some(&ta), json!({ "name": "Squad" })).await;
    assert_eq!(s, StatusCode::OK, "{comm}");
    let cid = comm["id"].as_str().unwrap().to_string();
    let ch_general = comm["channels"][0]["id"].as_str().unwrap().to_string();
    let (s, ch2) = api_call(&app, "POST", &format!("/v1/communities/{cid}/channels"), Some(&ta), json!({ "name": "bot-zone" })).await;
    assert_eq!(s, StatusCode::OK, "{ch2}");
    let ch_bot = ch2["id"].as_str().unwrap().to_string();

    // 1. Character catalog returns all 7 Beacon Games heroes + portrait PNG bytes work.
    let (s, _, chars) = admin_call(&app, "GET", "/api/bots/characters", Some(&cookie), false, Value::Null).await;
    assert_eq!(s, StatusCode::OK, "{chars}");
    let list = chars["characters"].as_array().unwrap();
    assert_eq!(list.len(), 7);
    assert!(list.iter().any(|c| c["id"] == "renji" && c["color"] == "#ff8426"));
    assert!(list.iter().any(|c| c["id"] == "chrono" && c["color"] == "#34d399"));

    let req = Request::builder().method("GET").uri("/api/bots/portraits/renji").header(header::COOKIE, &cookie).body(Body::empty()).unwrap();
    let res = admin_router(app.clone()).oneshot(req).await.unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let png = res.into_body().collect().await.unwrap().to_bytes();
    assert!(png.starts_with(b"\x89PNG\r\n\x1a\n"), "portrait must be PNG");

    // 2. Create a bot from the `kuro` character preset.
    let (s, _, created) = admin_call(
        &app,
        "POST",
        "/api/bots",
        Some(&cookie),
        true,
        json!({
            "username": "kuro_bot",
            "character": "kuro",
            "trigger_mode": "mention",
            "tldr_enabled": true,
            "max_tokens": 250,
            "cooldown_secs": 8
        }),
    )
    .await;
    assert_eq!(s, StatusCode::OK, "{created}");
    let bot_id = created["bot"]["id"].as_str().unwrap().to_string();
    assert_eq!(created["bot"]["username"], "kuro_bot");
    assert_eq!(created["bot"]["display_name"], "Kuro");
    assert_eq!(created["bot"]["color"], "#f43f5e");
    assert!(!created["bot"]["system_prompt"].as_str().unwrap().is_empty());

    // 3. Plug bot into the community -> automatically creates & assigns the `bot` role.
    let (s, _, plugged) = admin_call(
        &app,
        "POST",
        &format!("/api/bots/{bot_id}/communities/{cid}"),
        Some(&cookie),
        true,
        json!({ "channel_mode": "allow", "channels": [ch_bot] }),
    )
    .await;
    assert_eq!(s, StatusCode::OK, "{plugged}");

    // Verify in community API that `bot` role exists and `kuro_bot` is a member with role `bot`.
    let (_, roles_res) = api_call(&app, "GET", &format!("/v1/communities/{cid}/roles"), Some(&ta), Value::Null).await;
    assert!(roles_res["roles"].as_array().unwrap().iter().any(|r| r["name"] == "bot"), "bot role should exist: {roles_res}");
    let (_, comm_res) = api_call(&app, "GET", &format!("/v1/communities/{cid}"), Some(&ta), Value::Null).await;
    let member = comm_res["members"].as_array().unwrap().iter().find(|m| m["username"] == "kuro_bot").expect("bot must be a member");
    assert_eq!(member["role"], "bot");

    // Verify channel targeting: allow mode allows only `ch_bot`, not `ch_general`.
    assert!(crate::bots::bot_allowed_in_channel(&app, &bot_id, &cid, &ch_bot).unwrap());
    assert!(!crate::bots::bot_allowed_in_channel(&app, &bot_id, &cid, &ch_general).unwrap());

    // Switch to `deny` mode denying `ch_general` -> `ch_bot` allowed, `ch_general` disallowed.
    let (s, _, _) = admin_call(
        &app,
        "PUT",
        &format!("/api/bots/{bot_id}/communities/{cid}/channels"),
        Some(&cookie),
        true,
        json!({ "channel_mode": "deny", "channels": [ch_general] }),
    )
    .await;
    assert_eq!(s, StatusCode::OK);
    assert!(crate::bots::bot_allowed_in_channel(&app, &bot_id, &cid, &ch_bot).unwrap());
    assert!(!crate::bots::bot_allowed_in_channel(&app, &bot_id, &cid, &ch_general).unwrap());

    // 4. Test bot persona against a mock OpenAI server (verifies system_prompt is sent).
    let mock = axum::Router::new().route(
        "/v1/chat/completions",
        axum::routing::post(|axum::Json(body): axum::Json<Value>| async move {
            assert_eq!(body["messages"][0]["role"], "system");
            assert!(body["messages"][0]["content"].as_str().unwrap().contains("Kuro"));
            assert_eq!(body["messages"][1]["role"], "user");
            axum::Json(json!({
                "model": body["model"],
                "choices": [{ "message": { "role": "assistant", "content": "...hmph. Ready." } }]
            }))
        }),
    );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let task = tokio::spawn(async move { axum::serve(listener, mock).await.unwrap(); });

    admin_call(&app, "PUT", "/api/settings/ai", Some(&cookie), true, json!({ "url": format!("http://{addr}"), "model": "qwen3.5:9b" })).await;
    let (s, _, res) = admin_call(&app, "POST", &format!("/api/bots/{bot_id}/test"), Some(&cookie), true, json!({ "message": "hey kuro" })).await;
    assert_eq!(s, StatusCode::OK, "{res}");
    assert_eq!(res["reply"], "...hmph. Ready.");
    task.abort();
    let _ = task.await;

    // 5. Unplug from community & delete bot.
    let (s, _, _) = admin_call(&app, "DELETE", &format!("/api/bots/{bot_id}/communities/{cid}"), Some(&cookie), true, Value::Null).await;
    assert_eq!(s, StatusCode::OK);
    let (_, comm_res) = api_call(&app, "GET", &format!("/v1/communities/{cid}"), Some(&ta), Value::Null).await;
    assert!(!comm_res["members"].as_array().unwrap().iter().any(|m| m["username"] == "kuro_bot"));

    let (s, _, _) = admin_call(&app, "DELETE", &format!("/api/bots/{bot_id}"), Some(&cookie), true, Value::Null).await;
    assert_eq!(s, StatusCode::OK);
    let (s, _, bots) = admin_call(&app, "GET", "/api/bots", Some(&cookie), false, Value::Null).await;
    assert_eq!(s, StatusCode::OK);
    assert!(bots["bots"].as_array().unwrap().is_empty());
}

#[tokio::test]
async fn live_bot_runner_replies_to_mention_and_tldr_in_allowed_channel_only() {
    let (app, setup_code, _claim, boot_token) = test_server("https://beacon.test");
    let (_, sc, _) = admin_call(&app, "POST", "/api/login", None, true, json!({ "secret": boot_token })).await;
    let cookie = cookie_pair(&sc.unwrap());

    // Bind real Beacon server on loopback while public_url is https://beacon.test (reverse-proxy simulation).
    let beacon_listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let local_url = format!("http://127.0.0.1:{}", beacon_listener.local_addr().unwrap().port());
    *app.local_addr.write().unwrap() = Some(local_url.clone());
    let server_app = app.clone();
    let beacon_task = tokio::spawn(async move {
        let _ = serve(beacon_listener, server_app).await;
    });

    // Mock OpenAI server that echoes differently for chat vs !tldr.
    let ai_mock = axum::Router::new().route(
        "/v1/chat/completions",
        axum::routing::post(|axum::Json(body): axum::Json<Value>| async move {
            let sys = body["messages"][0]["content"].as_str().unwrap_or("");
            let reply = if sys.contains("Summarize") {
                "TLDR: Alice asked who the best fighter is."
            } else {
                "Obviously I am, Alice. I already saw this match end."
            };
            axum::Json(json!({
                "model": "qwen2.5vl:7b",
                "choices": [{ "message": { "role": "assistant", "content": reply } }]
            }))
        }),
    );
    let ai_listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let ai_url = format!("http://127.0.0.1:{}", ai_listener.local_addr().unwrap().port());
    let ai_task = tokio::spawn(async move {
        axum::serve(ai_listener, ai_mock).await.unwrap();
    });

    admin_call(&app, "PUT", "/api/settings/ai", Some(&cookie), true, json!({ "url": ai_url, "model": "qwen2.5vl:7b" })).await;

    // Human client Alice registers and creates a community with `general` (disallowed) and `bot-chat` (allowed).
    let alice_dir = std::env::temp_dir().join(format!("beacon-alice-{}", new_id()));
    let alice = lodestone_beacon_client::Client::open_local(&alice_dir, "https://beacon.test", &local_url, "alice").unwrap();
    alice.register("alice", &setup_code, None).await.unwrap();
    alice.top_up_key_packages().await.unwrap();
    let cid = alice.create_community("Squad").await.unwrap();
    let ch_bot = alice.create_channel(&cid, "bot-chat").await.unwrap();
    let channels = alice.channels().unwrap();
    let ch_general = channels.iter().find(|(_, _, name)| name == "general").unwrap().0.clone();

    // Create Chrono bot and plug into `Squad` allowing ONLY `bot-chat` (cooldown 0 for test).
    let (_, _, created) = admin_call(
        &app,
        "POST",
        "/api/bots",
        Some(&cookie),
        true,
        json!({ "username": "chrono_bot", "character": "chrono", "trigger_mode": "mention", "tldr_enabled": true, "cooldown_secs": 0 }),
    )
    .await;
    let bot_id = created["bot"]["id"].as_str().unwrap().to_string();
    admin_call(
        &app,
        "POST",
        &format!("/api/bots/{bot_id}/communities/{cid}"),
        Some(&cookie),
        true,
        json!({ "channel_mode": "allow", "channels": [ch_bot] }),
    )
    .await;

    // Run bot tick #1 (registers device + uploads key packages), Alice syncs (sends MLS Welcome), bot tick #2 (joins channels + publishes profile).
    let mut live_bots = std::collections::HashMap::new();
    let mut cooldowns = std::collections::HashMap::new();
    let mut bot_chains = std::collections::HashMap::new();
    let gpu_gate = std::sync::Arc::new(tokio::sync::Semaphore::new(1));
    let bot_names: std::collections::HashSet<String> = ["chrono_bot".to_string()].into_iter().collect();
    let bot_cfg = crate::bot_runner::BotConfig {
        id: bot_id.clone(),
        account_id: created["bot"]["account_id"].as_i64().unwrap(),
        username: "chrono_bot".into(),
        display_name: "Chrono".into(),
        character: "chrono".into(),
        color: "#34d399".into(),
        system_prompt: created["bot"]["system_prompt"].as_str().unwrap().into(),
        model: String::new(),
        trigger_mode: "mention".into(),
        trigger_prefix: "!".into(),
        tldr_enabled: true,
        max_tokens: 200,
        cooldown_secs: 0,
        enabled: true,
    };

    crate::bot_runner::tick_bot(&app, &local_url, &bot_cfg, &bot_names, &mut live_bots, &mut cooldowns, &mut bot_chains, &gpu_gate).await.unwrap();
    alice.sync().await.unwrap();
    crate::bot_runner::tick_bot(&app, &local_url, &bot_cfg, &bot_names, &mut live_bots, &mut cooldowns, &mut bot_chains, &gpu_gate).await.unwrap();

    // Alice mentions Chrono in BOTH `general` (disallowed) and `bot-chat` (allowed).
    alice.send_text(&ch_general, "@chrono_bot are you in general?").await.unwrap();
    alice.send_text(&ch_bot, "@chrono_bot who is the best fighter?").await.unwrap();
    crate::bot_runner::tick_bot(&app, &local_url, &bot_cfg, &bot_names, &mut live_bots, &mut cooldowns, &mut bot_chains, &gpu_gate).await.unwrap();
    alice.sync().await.unwrap();

    // Chrono MUST NOT have replied in `general`, and MUST have replied in `bot-chat`.
    let gen_msgs = alice.messages(&ch_general, 10).unwrap();
    assert!(!gen_msgs.iter().any(|m| m.sender == "chrono_bot"), "bot must not reply in disallowed channel");
    let bot_msgs = alice.messages(&ch_bot, 10).unwrap();
    assert!(
        bot_msgs.iter().any(|m| m.sender == "chrono_bot" && m.body.contains("Obviously I am")),
        "expected Chrono reply in allowed channel, got: {:?}",
        bot_msgs.iter().map(|m| (&m.sender, &m.body)).collect::<Vec<_>>()
    );

    // Alice runs `!tldr` in `bot-chat` -> Chrono summarizes!
    alice.send_text(&ch_bot, "!tldr").await.unwrap();
    crate::bot_runner::tick_bot(&app, &local_url, &bot_cfg, &bot_names, &mut live_bots, &mut cooldowns, &mut bot_chains, &gpu_gate).await.unwrap();
    alice.sync().await.unwrap();
    let bot_msgs = alice.messages(&ch_bot, 10).unwrap();
    assert!(
        bot_msgs.iter().any(|m| m.sender == "chrono_bot" && m.body.contains("TLDR:")),
        "expected TLDR reply"
    );

    beacon_task.abort();
    ai_task.abort();
    let _ = std::fs::remove_dir_all(&alice_dir);
}


#[tokio::test]
async fn admin_page_can_edit_a_players_game_progress_and_undo_it() {
    let (app, setup, _claim, boot_token) = test_server("https://beacon.test");
    let (_, sc, _) = admin_call(&app, "POST", "/api/login", None, true, json!({ "secret": boot_token })).await;
    let cookie = cookie_pair(&sc.unwrap());
    let dana = Dev::new();
    assert_eq!(dana.register(&app, "dana", &setup).await.0, StatusCode::OK);
    let (_, _, users) = admin_call(&app, "GET", "/api/users", Some(&cookie), true, Value::Null).await;
    let id = users["users"][0]["id"].as_i64().unwrap();
    let path = format!("/api/users/{id}/games");

    // Needs the admin session.
    let (s, _, _) = admin_call(&app, "GET", &path, None, true, Value::Null).await;
    assert_eq!(s, StatusCode::UNAUTHORIZED);

    let (s, _, v) = admin_call(&app, "POST", &path, Some(&cookie), true, json!({ "beacons": 500, "add": { "unlocked": ["volt"] }, "note": "settled it" })).await;
    assert_eq!(s, StatusCode::OK, "{v}");
    let (_, _, v) = admin_call(&app, "GET", &path, Some(&cookie), true, Value::Null).await;
    assert_eq!(v["data"]["beacons"], 500);
    assert_eq!(v["data"]["unlocked"], json!(["volt"]));
    assert_eq!(v["log"][0]["note"], "settled it");
    // An item the shop doesn't sell is refused.
    let (s, _, _) = admin_call(&app, "POST", &path, Some(&cookie), true, json!({ "add": { "unlocked": ["nobody"] } })).await;
    assert_eq!(s, StatusCode::BAD_REQUEST);
    let log_id = v["log"][0]["id"].as_i64().unwrap();
    let (s, _, _) = admin_call(&app, "POST", &format!("{path}/undo"), Some(&cookie), true, json!({ "log_id": log_id })).await;
    assert_eq!(s, StatusCode::OK);
    let (_, _, v) = admin_call(&app, "GET", &path, Some(&cookie), true, Value::Null).await;
    assert_eq!(v["data"]["beacons"], 0);

    let (s, _, _) = admin_call(&app, "PUT", "/api/game-limits", Some(&cookie), true, json!({ "per_update": 10, "per_day": 20, "first_save": 30 })).await;
    assert_eq!(s, StatusCode::OK);
    let (_, _, v) = admin_call(&app, "GET", "/api/game-limits", Some(&cookie), true, Value::Null).await;
    assert_eq!(v["per_day"], 20);
    let (_, _, c) = admin_call(&app, "GET", "/api/game-catalog", Some(&cookie), true, Value::Null).await;
    assert!(c["heroes"]["volt"].is_number());
}
