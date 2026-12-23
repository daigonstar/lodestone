//! Lodestone Beacon, the plug-in: runs the encrypted chat client for each server you've joined, serves its
//! interface on 127.0.0.1 for Lodestone to show, and talks to Lodestone over the bridge (PLUGIN.md).
//!
//! Started by Lodestone (with `--lodestone-bridge`), its standard input and output are the bridge. Run on its own (for testing) it
//! prints the interface address and works without the bridge (no friends list).
//!
//! Beacon is also a standalone app: started without `--lodestone-bridge` it opens its own window showing the same
//! page (WebView2 on Windows, WebKitGTK on Linux). On Linux with no display (a server, a test) it falls back to
//! printing the page's address, and `--no-window` forces that.

// No console window on Windows.
#![cfg_attr(windows, windows_subsystem = "windows")]

mod pad;
mod bridge;
mod local;
mod servers;
mod vault;
mod voice;
mod web;

use std::sync::Arc;

pub struct App {
    pub servers: servers::Servers,
    pub bridge: bridge::Bridge,
    /// Per-launch secret the interface sends with every request.
    pub token: String,
    /// "127.0.0.1:<port>": requests with any other Host header are refused (stops DNS-rebinding pages).
    pub authority: String,
    pub events: tokio::sync::broadcast::Sender<String>,
    pub voice: voice::Voice,
    /// Wakes the background sync early (a server said something changed).
    pub wake: tokio::sync::Notify,
    /// Unread mentions of you, by "server|channel" (worked out here after decrypting; the server never
    /// knows who was mentioned).
    pub mentions: std::sync::Mutex<std::collections::HashMap<String, u32>>,
    /// Who you are: your identity key and the username you use on servers (see identity.rs). `None` until the
    /// first-run screen has made or restored one.
    pub identity: std::sync::Mutex<Option<(lodestone_beacon_client::identity::Identity, String)>>,
    /// The key for a pairing in progress, by server: it travels in the QR code, never through a server.
    pub pair_keys: std::sync::Mutex<std::collections::HashMap<String, [u8; 32]>>,
    /// Controllers read natively, for pages whose web view can't see any (see pad.rs).
    pub pads: pad::Pads,
    /// The Beacon game you have open and a short detail (the stage), told by the page every few seconds.
    pub game_activity: std::sync::Mutex<Option<(String, String, std::time::Instant)>>,
}

pub type Shared = Arc<App>;

#[cfg(windows)]
fn data_dir() -> std::path::PathBuf {
    // %APPDATA% is per user and private to them.
    std::path::PathBuf::from(std::env::var_os("APPDATA").unwrap_or_default()).join("Lodestone Beacon")
}

#[cfg(not(windows))]
fn data_dir() -> std::path::PathBuf {
    let base = std::env::var_os("XDG_DATA_HOME").map(std::path::PathBuf::from).unwrap_or_else(|| {
        std::path::PathBuf::from(std::env::var_os("HOME").unwrap_or_default()).join(".local/share")
    });
    base.join("lodestone-beacon")
}

/// Standalone: the Beacon server runs on a background thread; the main thread shows the window.
fn main() {
    // Started by Lodestone: Beacon shows inside Lodestone, so no window of its own. Linux without a display
    // (or `--no-window`): no window either, the page's address is printed instead.
    #[cfg(not(windows))]
    let headless = std::env::args().any(|a| a == "--no-window")
        || (std::env::var_os("DISPLAY").is_none() && std::env::var_os("WAYLAND_DISPLAY").is_none());
    #[cfg(windows)]
    let headless = false;
    if std::env::args().any(|a| a == "--lodestone-bridge") || headless {
        let rt = tokio::runtime::Runtime::new().expect("can't start");
        rt.block_on(run(None));
        return;
    }
    // Linux: GTK must be up before the window (tao does this itself in `EventLoop::new`).
    use tao::event::{Event, WindowEvent};
    use tao::event_loop::{ControlFlow, EventLoop};
    use tao::window::WindowBuilder;
    let (tx, rx) = std::sync::mpsc::channel::<String>();
    std::thread::spawn(move || {
        let rt = tokio::runtime::Runtime::new().expect("can't start");
        rt.block_on(run(Some(tx)));
    });
    let Ok(ui) = rx.recv() else { return };
    let event_loop = EventLoop::new();
    let window = WindowBuilder::new()
        .with_title("Lodestone Beacon")
        .with_inner_size(tao::dpi::LogicalSize::new(1280.0, 800.0))
        .with_min_inner_size(tao::dpi::LogicalSize::new(800.0, 500.0))
        .build(&event_loop)
        .expect("can't open a window");
    // The page's own storage lives with Beacon' data, not beside the program.
    let mut context = wry::WebContext::new(Some(data_dir().join("webview")));
    #[cfg(windows)]
    let builder = wry::WebViewBuilder::new_with_web_context(&mut context);
    #[cfg(not(windows))]
    let builder = {
        wry::WebViewBuilder::new_with_web_context(&mut context)
    };
    #[cfg(windows)]
    let _view = builder.with_url(&ui).build(&window).expect("can't show the page (is WebView2 installed?)");
    #[cfg(not(windows))]
    let _view = {
        use tao::platform::unix::WindowExtUnix;
        use wry::WebViewBuilderExtUnix;
        let vbox = window.default_vbox().expect("no window area");
        builder.with_url(&ui).build_gtk(vbox).expect("can't show the page (is WebKitGTK installed?)")
    };
    event_loop.run(move |event, _, flow| {
        *flow = ControlFlow::Wait;
        if let Event::WindowEvent { event: WindowEvent::CloseRequested, .. } = event {
            // Leave the voice call before the program ends (give it a few seconds at most).
            QUIT.notify_one();
            let until = std::time::Instant::now() + std::time::Duration::from_secs(4);
            while !LEFT.load(std::sync::atomic::Ordering::Relaxed) && std::time::Instant::now() < until {
                std::thread::sleep(std::time::Duration::from_millis(50));
            }
            *flow = ControlFlow::Exit;
        }
    });
}

/// Start Beacon. `ready` (standalone window) receives the page's address for the window.
async fn run(ready: Option<std::sync::mpsc::Sender<String>>) {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.expect("can't listen on 127.0.0.1");
    let port = listener.local_addr().unwrap().port();
    let mut secret = [0u8; 32];
    getrandom::getrandom(&mut secret).expect("no system randomness");
    let token = base64::Engine::encode(&base64::engine::general_purpose::URL_SAFE_NO_PAD, secret);
    // Room for bursts of game messages: a reader that falls this far behind skips messages (Lagged).
    let (events, _) = tokio::sync::broadcast::channel(4096);
    let servers = servers::Servers::load(data_dir());
    let voice = voice::Voice::load(servers.prefs_file().with_file_name("voice.json"));
    let app: Shared = Arc::new(App {
        servers,
        voice,
        wake: tokio::sync::Notify::new(),
        mentions: Default::default(),
        identity: std::sync::Mutex::new(lodestone_beacon_client::identity::Identity::load(&data_dir().join("identity.json"))),
        pair_keys: Default::default(),
        pads: pad::start(),
        game_activity: Default::default(),
        bridge: bridge::Bridge::default(),
        token: token.clone(),
        authority: format!("127.0.0.1:{port}"),
        events,
    });
    let ui = format!("http://127.0.0.1:{port}/#t={token}");
    let bridged = bridge::start(app.clone(), &ui);
    if let Some(tx) = ready {
        let _ = tx.send(ui.clone());
    } else if !bridged {
        eprintln!("Lodestone Beacon (no Lodestone bridge): open {ui}");
    }
    // A server set up on this computer from the setup guide comes back up with Beacon.
    tokio::spawn(async { local::resume(&data_dir().join("local-server")).await });
    servers::start_sync(app.clone());
    servers::start_live(app.clone());
    servers::start_playing(app.clone());
    // Have the sound device list ready before anyone opens the settings.
    tokio::spawn(voice::refresh_devices(app.clone()));
    let server = axum::serve(listener, web::router(app.clone()));
    tokio::select! {
        r = server => { if let Err(e) = r { eprintln!("beacon: server stopped: {e}"); } }
        // Lodestone closed the bridge: it's quitting, so we do too.
        _ = app.bridge.closed() => {}
        // The window was closed, or the system asked Beacon to stop (Ctrl+C, logout, shutdown).
        _ = QUIT.notified() => {}
        _ = stop_signal() => {}
    }
    // Leaving for good: leave the voice call first, so nobody is left looking at a ghost of you. (If
    // Beacon is killed or crashes, the server drops the call connection when it stops answering.)
    let _ = tokio::time::timeout(std::time::Duration::from_secs(3), voice::leave(&app)).await;
    LEFT.store(true, std::sync::atomic::Ordering::Relaxed);
}

/// Asked to quit (the window was closed).
static QUIT: tokio::sync::Notify = tokio::sync::Notify::const_new();
/// Beacon has left its call and can exit.
static LEFT: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Resolves when the system asks Beacon to stop.
async fn stop_signal() {
    #[cfg(unix)]
    {
        use tokio::signal::unix::{signal, SignalKind};
        match (signal(SignalKind::terminate()), signal(SignalKind::hangup())) {
            (Ok(mut term), Ok(mut hup)) => tokio::select! {
                _ = tokio::signal::ctrl_c() => {}
                _ = term.recv() => {}
                _ = hup.recv() => {}
            },
            _ => { let _ = tokio::signal::ctrl_c().await; }
        }
    }
    #[cfg(not(unix))]
    {
        let _ = tokio::signal::ctrl_c().await;
    }
}
