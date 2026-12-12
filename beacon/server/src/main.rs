//! The Lodestone Beacon server program. Settings are described in lib.rs.

use lodestone_beacon_server::{admin, api, app_with_data_dir, brn, db, util, Config};

#[tokio::main]
async fn main() {
    let env = |k: &str, d: &str| std::env::var(k).unwrap_or_else(|_| d.to_string());
    let data = std::path::PathBuf::from(env("BEACON_DATA", "./data"));
    let mb = |k: &str, d: u64| env(k, &d.to_string()).parse::<u64>().unwrap_or(d) * 1024 * 1024;
    let cfg = Config {
        public_url: env("BEACON_PUBLIC_URL", "http://localhost:8080").trim_end_matches('/').to_string(),
        admin_only_communities: env("BEACON_ADMIN_ONLY_COMMUNITIES", "false") == "true",
        blob_dir: data.join("blobs"),
        max_file: mb("BEACON_MAX_FILE_MB", 10),
        community_quota: mb("BEACON_COMMUNITY_QUOTA_MB", 2048),
        media_addr: std::env::var("BEACON_MEDIA_ADDR").ok().filter(|a| !a.trim().is_empty()),
        media_bind: env("BEACON_MEDIA_BIND", "0.0.0.0:7881"),
    };
    std::fs::create_dir_all(&data).expect("can't create the data folder");
    let db = db::Db::open(&data.join("beacon.db")).expect("can't open the database");
    let _ = db.close_stale_call_sessions(util::now());

    let state = app_with_data_dir(cfg, db, Some(&data));

    if state.brn.mode() == brn::BrnMode::Wait {
        println!("Lodestone Beacon: starting in WAIT mode (unclaimed).");
        if let Some(code) = state.db.setup_code_if_new().expect("database error") {
            println!("  -> To become an OG server, register the first (admin) account with setup code:");
            println!("       {code}");
        }
        if let Some(claim) = state.brn.claim_code_if_wait(&state.db).expect("database error") {
            println!("  -> Or to join an existing OG as a BRN HA Node, claim this server with code:");
            println!("       {claim}");
            println!("     (Claiming will immediately close the Admin Settings port and hand control to the OG.)");
        }
    }

    let env_admin_token = std::env::var("BEACON_ADMIN_TOKEN").ok();
    if let Some(tok) = admin::bootstrap_token_if_needed(&state.db, env_admin_token.as_deref()).expect("database error") {
        println!("Lodestone Beacon Admin Settings: initial one-time login token (set your own password after signing in):");
        println!("    {tok}");
    }

    let bind = env("BEACON_BIND", "0.0.0.0:8080");
    println!(
        "Lodestone Beacon ({}, node {}) listening on {bind}, public address {}",
        state.brn.mode_str(),
        state.brn.node_id(),
        state.cfg.public_url
    );
    lodestone_beacon_server::blobs::sweep(&state);

    // Start BRN background heartbeat & failover monitor.
    brn::Brn::spawn_background(state.clone());

    // Start the separate-port Admin Settings UI unless disabled or already a claimed BRN Node.
    let admin_bind = env("BEACON_ADMIN_BIND", "127.0.0.1:8081");
    let admin_handle = if !admin_bind.trim().is_empty() && state.brn.mode() != brn::BrnMode::Node {
        match tokio::net::TcpListener::bind(&admin_bind).await {
            Ok(admin_listener) => {
                println!("Lodestone Beacon Admin Settings UI listening on http://{admin_bind}");
                let admin_state = state.clone();
                Some(tokio::spawn(async move {
                    if let Err(e) = lodestone_beacon_server::serve_admin(admin_listener, admin_state).await {
                        eprintln!("Lodestone Beacon Admin Settings error: {e}");
                    } else {
                        println!("Lodestone Beacon Admin Settings UI closed.");
                    }
                }))
            }
            Err(e) => {
                eprintln!("Lodestone Beacon: could not bind BEACON_ADMIN_BIND ({admin_bind}): {e}");
                None
            }
        }
    } else {
        if state.brn.mode() == brn::BrnMode::Node {
            println!("Lodestone Beacon: running as BRN HA Node; Admin Settings port is closed.");
        }
        None
    };

    let listener = tokio::net::TcpListener::bind(&bind).await.expect("can't listen on BEACON_BIND");
    if let Ok(local) = listener.local_addr() {
        *state.local_addr.write().unwrap() = Some(format!("http://127.0.0.1:{}", local.port()));
    }
    lodestone_beacon_server::bot_runner::spawn(state.clone());
    let shutdown_state = state.clone();
    let mut brn_shutdown_rx = state.shutdown_tx.subscribe();
    axum::serve(listener, api::router(state))
        .with_graceful_shutdown(async move {
            tokio::select! {
                _ = shutdown_signal() => {}
                _ = brn_shutdown_rx.wait_for(|v| *v) => {}
            }
        })
        .await
        .expect("server error");

    let _ = shutdown_state.admin_shutdown_tx.send(true);
    if let Some(h) = admin_handle {
        let _ = h.await;
    }
    let _ = shutdown_state.db.close_stale_call_sessions(util::now());
    if let Err(e) = shutdown_state.db.checkpoint() {
        eprintln!("Lodestone Beacon: database checkpoint on shutdown failed: {e}");
    } else {
        println!("Lodestone Beacon: database checkpointed, shutting down.");
    }
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut sig) = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
            sig.recv().await;
        } else {
            std::future::pending::<()>().await;
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {}
        _ = terminate => {}
    }
}
