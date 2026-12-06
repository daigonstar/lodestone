//! End-to-end test of automatic client-side BRN relay failover when the OG server goes offline.

use lodestone_beacon_client::Client;
use lodestone_beacon_server::{app, db::Db, serve, Config, Shared};
use std::path::PathBuf;

fn temp_dir(tag: &str) -> PathBuf {
    let p = std::env::temp_dir().join(format!("beacon-brn-client-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&p);
    std::fs::create_dir_all(&p).unwrap();
    p
}

async fn start_node() -> (Shared, String, String, String, tokio::task::JoinHandle<()>) {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let url = format!("http://127.0.0.1:{port}");
    let db = Db::open(&temp_dir(&format!("db-{port}")).join("beacon.db")).unwrap();
    let setup = db.setup_code_if_new().unwrap().unwrap();
    let state = app(
        Config {
            public_url: url.clone(),
            admin_only_communities: false,
            blob_dir: temp_dir(&format!("blobs-{port}")),
            max_file: 10 * 1024 * 1024,
            community_quota: 200 * 1024 * 1024,
            media_addr: None,
            media_bind: String::new(),
        },
        db,
    );
    let claim = state.brn.claim_code_if_wait(&state.db).unwrap().unwrap();
    *state.local_addr.write().unwrap() = Some(url.clone());
    let s2 = state.clone();
    let handle = tokio::spawn(async move {
        let _ = serve(listener, s2).await;
    });
    (state, url, setup, claim, handle)
}

#[tokio::test(flavor = "multi_thread")]
async fn client_automatically_fails_over_to_deputy_when_og_goes_offline() {
    let (og, og_url, og_setup, _og_claim, og_handle) = start_node().await;
    let (deputy, dep_url, _dep_setup, dep_claim, _dep_handle) = start_node().await;

    // Register & sign in Alice on OG using the real Beacon client.
    let alice_dir = temp_dir("alice");
    let alice = Client::open(&alice_dir, &og_url).unwrap();
    alice.register("alice", &og_setup, None).await.unwrap();
    let _comm = alice.create_community("FailoverGuild").await.unwrap();
    let ch = alice.channels().unwrap()[0].0.clone();

    // OG claims Deputy node; client refreshes BRN relay list.
    og.brn.claim_node(&og, &dep_url, &dep_claim).await.unwrap();
    alice.refresh_relays().await;
    assert_eq!(alice.active_relay_url(), og_url);

    // Send a first encrypted message while OG is online.
    alice.send_text(&ch, "hello before failover").await.unwrap();

    // Bring OG down and let Deputy promote to Acting Orchestrator.
    og_handle.abort();
    tokio::time::sleep(std::time::Duration::from_millis(50)).await;
    for _ in 0..3 {
        deputy.brn.tick_once(&deputy).await;
    }
    assert!(deputy.brn.is_active_orchestrator());

    // Client seamlessly fails over to Deputy for sending a new encrypted message!
    alice.send_text(&ch, "hello after OG went down").await.unwrap();
    assert_eq!(alice.active_relay_url(), dep_url);

    // Client can even re-authenticate (Ed25519 signature bound to OG's canonical URL) via Acting Deputy!
    alice.sign_in().await.unwrap();
    alice.sync().await.unwrap();
    let msgs = alice.messages(&ch, 100).unwrap();
    assert!(msgs.iter().any(|m| m.body == "hello after OG went down"), "messages: {msgs:?}");
}
