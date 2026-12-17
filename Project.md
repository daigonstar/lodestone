# Lodestone project status

What needs doing to get Lodestone to users, and where each item stands. Update this file whenever an
item is finished or partly done.

Last updated: 2026-12-06 (Beacon voice grid)

## Current focus

**AUR release: paused.** The AUR account can't be created at the moment, so nothing can be published
to the AUR. The packaging work is done and kept up to date in the repository, so it can be picked up
again as soon as an account exists. Meanwhile, the release channels below that don't need the AUR
carry on.

**Round 2 (2026-12-16, same PR). Hero Loyalty XP per level doubled (max level now 5000 XP); saves keep XP so existing levels drop. Fighter: A/Cross is now Throw (keys G/V; Fighter 2P: P2 Numpad4/Backslash) instead of Jump.
Throws show a purple pulsing tell during wind-up; pressing throw in that window techs it (both pushed apart).
Up-special is a launcher (opponent floats in hit-stun, juggle hits scale down and the 5th knocks down).
Air special + down = slam dive (also Brawl; Streets: airborne special + down). Round winner is locked in place and
plays the victory pose once. Every Fighter stage has its own track (Cinder-Ward rooftop, Kurogane shrine, Ash-Veil
arena, Vault lab, Foundry volcano, Time Scar military, Loom voss). Voss gets a 5-line pre-fight dialogue (Space/A,
Esc skips) plus a taunt at FIGHT!. Streets dash specials (Renji, Chrono pierce; Ignis pushes) now travel like a
dodge dash and hit everything in the path. All dialogue (Streets cutscenes, Voss intro) advances with A or X and skips with B on a controller; game fullscreen has its own shortcuts, F11 and the controller Select button, and leaving a game exits fullscreen. Not play-tested; Fighter online throw/launch sync only syntax-checked.

**Ultimates, dash steps, controller layout (2026-12-16, PR into `test`).** Streets: each hero has an
ultimate (meter fills from hits dealt and taken; key U/R, controller RT): Renji Thousand Cuts, Sakura Petal
Storm, Kuro Shadow Hunt, Volt Overload, Ignis Inferno Slam, Chrono Time Stop, Astrella Astral Cascade; drawn
effects only, no new sprites. Fighter: double-tap forward = dash step, double-tap back = backdash; A/Cross =
jump. Controller: light X/Square, heavy Y/Triangle, special B/Circle in all games; old saved pad binds for
those actions are reset once (input.js layout v2). Client-only, no server change. Not play-tested in the real
app (syntax check only); numbers are first guesses.

**Beacon games polish (2026-12-15).** Fighter movement now eases to and from speed with light air
control, and the music loop watchdog restarts tracks that end, stall or are left paused (PR 135). Cards:
"No answer from the host" now only shows when nothing came back, and a request is resent once. All of this
is on main as 0.3.3-rc.8 / beacon-v0.3.2-rc.8 (PR 136, main 1b8dd4c); Robb still pushes the two rc.8 tags.
Not run in the real app. Still open: the errors Robb saw in the test build (exact errors not yet given),
the poker joiner "No answer" root cause, lore PR 133 (not in rc.8), and the server image (0.2.14 predates PR 114).

**Multiplayer lag and Cards errors (2026-12-16, in progress).** Causes found in code: call-app messages
were sent as parallel HTTP requests (could arrive out of order, and piled up behind the browser's
connection limit), Brawl/Bomber sent 66 snapshots a second and joiners re-sent held input every 15 ms,
the outgoing queue dropped the oldest message of any kind at 128, and the page event feed skipped
messages past 256. Fix PR: in-order sending with only the newest snapshot kept, 30 snapshots a second,
input sent on change plus a 100 ms heartbeat, bigger queues that drop old snapshots first. Not yet run
in a real multiplayer call.

**Network debug logs (2026-12-16, in progress).** Server admin page has a Network Debug tab: start/stop
(auto-stops after 30 min), download `beacon-server-net.log` (per-device message counts/sizes, held and
dropped messages, relay loop timing; no contents, pseudonymous tags). Each player can record their own
`beacon-game-net.log` from the Beacon Games dialog (sections per game; Cards request/answer times). The
relay and the app no longer silently drop call-app messages when a send buffer is full, and Cards requests
carry numbers so repeats are ignored. Needs the server Docker image rebuilt after merge.

## Roadmap

In priority order, set by Robb on 2026-11-26. A longer feature list lives on Robb's home PC and isn't
tracked here.

| # | Item | Status |
| --- | --- | --- |
| 1 | Windows version at the same level as the Linux version | In progress: audit done, see "Windows parity" below |
| 2 | Write-up on how other people can make plugins for Lodestone | Written: [docs/PLUGINS.md](docs/PLUGINS.md) with a runnable example and a test that plays Lodestone's part (PR into `comms`). It says plainly that Lodestone only knows Beacon today: making Lodestone's plug-in list, install and approval general (official list built in, user-added sources only in their own settings) is **not built** |
| 3 | Convert Kiln into a plugin, released as 0.3.0 (target: mid December 2026) | **Partly done** on the `comms` branch (not merged to `main`): see below |

## Windows parity (roadmap item 1)

The Windows port lives on the `comms` branch. `comms` is **not merged to `main` until 0.3.0 is ready** (Robb, 2026-11-26): it is the next featured version. PR #6 (`comms` into `main`) stays open until then. Audit done 2026-11-26 by reading the
code. Nothing below was run on Windows: this cloud session can only build for Linux, so the Windows
changes are untested and compile-checked only by reading. Linux builds and its 62 tests pass.

Already on the Windows side (`comms` branch): builds and runs, Steam/Epic/GOG launchers via winget and
registry/manifest scanning, emulators via winget, Battle.net/EA/Ubisoft via winget, detached launches,
process list, Beacon plug-in install, update checks for installed programs.

| Gap | Priority | Status |
| --- | --- | --- |
| Epic and GOG sign-in, library, install, update and play through legendary and gogdl (Windows downloads) | High | Code added, untested: tools.rs fetches Windows builds, play runs natively. Needs a check that the release files named `legendary.exe` / `gogdl_windows_x86_64.exe` exist (could not look: GitHub API blocked here) |
| Steam in the background (silent install/update/uninstall) | High | Code added, untested: client and running-game detection for Windows |
| Game detection by folder: case and slash differences in Windows paths | High | Done, with a test |
| GOG uninstall uses `gio trash` (Linux only), falls back to deleting | Medium | Works by fallback, should use the Recycle Bin |
| Heroic, Lutris, ATLauncher, Prism: Linux paths only | Medium | Not started. Windows has Heroic and Prism too, with different folders |
| Play time from Lutris/Heroic/Battle.net files: Linux paths | Medium | Not started |
| Kiln integration: looks for a Linux `.desktop` file | Medium | Not started (becomes a plugin in roadmap item 3) |
| Store browser placed with GTK overlay on Linux, plain webview position elsewhere | Medium | Needs a look on Windows |
| `assetProtocol` scope allows only `$HOME`, `/mnt`, `/media`: Steam's artwork cache (`C:\Program Files (x86)\Steam`) and games on other drives got no artwork (reported 2026-12-02: "no metadata") | High | Fixed in code: each local cover/hero is allowed by exact path at scan time (no drive globs). Compile-checked on Linux CI only; needs a try on a Windows PC. Descriptions/ratings (network) were not changed; if those are also missing, send the log |
| Packaging: no Windows installer or release build in `release.yml`, no Windows CI check | High | Not started |
| README, install table and wording are Linux-only | Medium | Not started |
| Steam friends, achievements, RetroAchievements, ROM scanning | Low | Shared code, should work, untested on Windows |
| Flatpak, MangoHud, Proton, umu, GOG setup in Wine | n/a | Linux only by design |
| Beacon on Windows: a new member's messages and voice don't work (reported 2026-12-02) | High | Fixed in code (PR #26), not yet re-tried with the user. Not Windows-specific: new members only got channel keys from a member whose Beacon was online. Now (Robb chose this, 2026-12-02) members publish each channel's public MLS group info to the server and newcomers join by themselves (external commit), still end-to-end encrypted. Also: one failing channel no longer stops the key hand-out for the rest. Needs the new server image on beacon.daigonstar.com and the new Beacon on both sides |
| Update badge on "Manage plug-ins" in the sidebar when an installed plug-in (Beacon, Kiln, or an added repo) has a newer release (Robb, 2026-12-04) | Medium | Done in code (`lodestone/ui/app.js`), **not run in the real app**: reuses the Plug-ins page release check (respects the update channel) and now also runs once ~3 s after start, like Lodestone's own update check. Only JS syntax-checked |
| GitHub rate limit ("403 API rate limit exceeded", Robb's screenshot 2026-12-05): app update check, Beacon and Kiln each fetched the same release list, plus the new startup check | High | Fixed in code, **CI only, not run** (no GTK libs in the cloud session): one shared fetch (`net::get_releases`), reused for 3 minutes, re-checked with ETag (304 doesn't count), last copy shown quietly if GitHub refuses; saved in `release-cache/` in Lodestone's data folder. Beacon's own news page still makes its own call |
| Beacon Flatpak: `flatpak update` fails with "Update is older than current version" (remote `beacon1-origin`, reported 2026-12-04) | High | Fixed in code, **not built or run** (no GTK libraries in the cloud session). Lodestone's bundle install leaves a remote with nothing to update from, so Flatpak compares commit dates and refuses when a later bundle is older (stable after a pre-release). Now Beacon is uninstalled first (data kept) and masked after install so `flatpak update` skips it; Lodestone updates it itself. Needs trying on a Linux PC with a pre-release then a stable bundle |
| Beacon on Windows asks for the update again after installing it (reported 2026-12-05) | High | Fixed in code, **not built or run** (the cloud session has no GTK/Windows build). **Main cause (found 2026-12-05 after a screenshot showed the user has no setup.exe install):** the Windows Nightly build never stamped the nightly version: `python - ver -c <script>` in `beacon-release.yml` and `release.yml` (pwsh) ran an empty stdin script, so Windows Beacon (and Lodestone) reported the Cargo.toml version (0.3.1) against a 0.3.2-nightly tag and always asked to update. Now the script is piped in on stdin. Linux was fine (heredoc). Needs a new Nightly (only when Robb says publish) to verify; an already published Windows Nightly stays wrong. Second cause: Lodestone only started the copy in `%LOCALAPPDATA%\Lodestone\Beacon` (its own Install/Update button), while the release's setup.exe installs to `%LOCALAPPDATA%\Programs\Lodestone Beacon`, so after running setup.exe the old copy still started and reported the old version. Now Lodestone starts whichever of the two is newer (setup.exe version read from its uninstall entry). Needs a Windows test: install an older Beacon by zip, then the newer setup.exe |
| Uninstall button for each plug-in in Manage Plug-ins (2026-12-05) | Medium | Built, **not run**: Beacon (Linux: flatpak uninstall, data kept; Windows: removes Lodestone's folder and quietly runs the setup.exe uninstaller), Kiln and zip-based third-party plug-ins (removes the unpacked folder). Flatpak third-party plug-ins are told to use Flatpak. Two clicks to confirm; Beacon's data (keys, saves, communities) is kept |
| Rehearsal room not reachable in the UI (2026-12-04) | Medium | Fixed in code (PR #34 into `test`): Rehearsal appears in New channel and the sidebar only when Beacon's update channel is Test builds; hidden on Stable. Not run in the app yet, needs a pre-release test |
| Beacon direct messages: better UI, always notify, red unread badge (Robb, 2026-12-04) | Medium | Built in code, branch `claude/project-thread-cki4z7` (on top of the repo-reorg branch). Double-click a person (or "Open in a small window" in their menu, or double-click a row under the new Direct messages sidebar section) opens a draggable, minimisable chat window inside Beacon (not a separate OS window). Every new DM always counts as unread (the app now recognises DMs, not just @mentions), shows a red count on the person in the members list and in the sidebar, a toast, the unread total in the window title, and a desktop notification when Beacon is not in front (only if the system allows it; shows the sender, never the message). No server change. Checked only for JS syntax and a Rust unit test; not run in the real app |
| Beacon: pictures in forums (Robb, 2026-12-12) | Medium | Built in code (PR into `test`): paste (Ctrl+V), attach button or drop a picture/file in the forum reply box, in the New post dialog, and in the Edit dialog (an edit can add or replace the attachment, text may then be empty). Attachment travels in the same encrypted message; no server change, so no new Docker image. Client e2e test extended and passing; UI parse-checked only, app crate not built or run (needs GStreamer, not in cloud). Old clients show an edited-in picture as plain edited text. Robb chose the Full forum (2026-12-12), built in the same PR: optional ticket tracking per post ("Track as a ticket": status Open/Planned/In progress/Fixed/Won't fix and labels Bug/Feature/Question/Docs; plain discussions stay untracked, list filter Tickets/Discussions), pin, lock, mark reply as solution, 👍 votes, search, sort, filters, unread dots (this device only), bug/feature templates. State travels as encrypted `meta` messages (author or admin; pin needs edit-any role); not copied by history sharing; lock is enforced by up-to-date clients only. UI untested in a running app |
| Beacon: reply to messages (Robb, 2026-12-05) | Medium | Built in code, branch `claude/project-thread-ujy0i4`: right-click a message > Reply, a "Replying to" bar over the composer, and a small quote above the reply that jumps to and flashes the original when clicked. The reply reference is inside the encrypted message (server sees nothing) and is stored and copied with shared history. Text channels only (not forum, media or attachments yet). Client e2e test extended; UI parse-checked only, not run in the app (app crate needs GStreamer, not in cloud). No server change, so no new Docker image |

Suggested order, all on `comms`: add a Windows build to CI and releases; test the Epic/GOG and Steam
changes on a Windows PC; then the Medium items. Merge `comms` to `main` only for the 0.3.0 release.

### Windows-only build (Robb, 2026-11-26: "100% Windows for that version")

Done: the Windows build no longer contains Linux code for MangoHud, Proton and umu (Windows runs
programs directly), GOG setup in Wine, Heroic, Lutris, ATLauncher and Prism scanning, the Flatpak host
layer (`host_windows.rs` replaces `host.rs`), the Battle.net Proton helper, Linux play-time files, and
the Flatpak update check. Windows has its own versions of the same calls (winget, registry, process
snapshot). The Windows build is now compile-checked here with `cargo check --tests --target
x86_64-pc-windows-gnu` (needs `gcc-mingw-w64-x86-64`), zero warnings. Linux: 62 tests pass.

Second pass done (same day): emulators (Flatpak lookups, app-menu entries and zenity are Linux-only;
Windows has its own folder dialog and drive-top search), Beacon launch and Kiln lookup split by system,
Recycle Bin for uninstalls (`os::trash`), Minecraft hub folders per system (Prism's `%APPDATA%` folder
on Windows; ATLauncher has no fixed Windows folder, so it isn't found there), Windows wording and
placeholders in Settings and first run.

Left for Robb to decide or for later:
- `tauri.conf.json` asset scope (artwork for games on other drives): the Linux list is `$HOME`, `/mnt`,
  `/media`. Windows needs drive globs, which let the page read any file on those drives. Not changed.
- Minecraft hub launch on Windows (Prism's program location), Kiln on Windows (plug-in in 0.3.0).
- Emulators keep ES-DE's Linux launch strings (`.so` core names, `%EMULATOR_*%`) as the shared table;
  Windows converts them to `.dll` when it runs them. That is data, not Linux code.
- Never run on Windows: only compiled (`cargo check --tests --target x86_64-pc-windows-gnu`).

## Beacon rename and rebrand (feeds roadmap item 3)

Decided by Robb on 2026-11-26: the Comms plug-in becomes **Lodestone Beacon**. In its words: **server** is
the self-hosted machine/software, **community** is the group people join (was "server"/"space"),
**channel** is unchanged. Test data can start fresh, so there is no migration. It is a full rebrand of the
look too, moving away from Discord's look. Plan and inventory: `beacon/NAMING-PLAN.md`.

| Item | Status |
| --- | --- |
| Plan, inventory, vocabulary approved, name picked | Done |
| Text rename: Comms to Beacon (folder `beacon/`, crates, Flatpak id `io.github.daigonstar.Lodestone.Beacon`, tag prefix `beacon-v`, `BEACON_*` settings, `lodestone-beacon/v1` protocol strings, Lodestone's installer and UI) | Done in code, builds and server/client tests pass on Linux; Windows and Flatpak builds not run |
| Vocabulary change: host to server, server/space to community (UI, API routes, database, docs) | Done, same checks |
| App icon for Beacon (`beacon/branding/beacon-icon.svg`) | Drawn and approved by Robb. Not yet installed anywhere (no window or Flatpak icon files made yet) |
| Matching icons for Lodestone and Kiln | Not started |
| Beacon: changing mic or speakers mid-call didn't take effect; no volume slider for streams (reported 2026-12-04) | Done in code, not tested on real hardware (GStreamer compiles only). Device changes in settings now switch the live call and mic test at once (the mic and speaker elements are restarted on the new device, call stays up). Screen shares you watch show a volume slider (0-200%, saved as `stream_volume`, on top of each person's volume). Needs a real call test on Linux and Windows. No server change, so no new Docker image. Also a full-screen button appears when hovering a watched stream (2026-12-04; page script parse-checked only). Call controls move into the title bar (icons only) while a stream or app is open (page script parse-checked only)  |
| Beacon: minimizing a stream to the small card (asked 2026-12-04) | Was not working: "Back to chat" stopped watching the stream, and the card could only show an app or the last speaker. Fixed in code: a watched stream keeps playing in the floating card (drag it, expand button brings the full view back; the card goes away when the share ends). Page script parse-checked only, not run in the app. Double-clicking a stream now minimizes it to the card (2026-12-05); full screen stays on the hover button  |
| Beacon: closing Beacon must leave the voice call (asked 2026-12-05) | Done in code: Beacon now leaves its call before quitting when the window is closed (Windows), when Lodestone closes (bridge ends), and on Ctrl+C / terminate / hangup signals (waits up to 3-4 s). A killed or crashed Beacon is not covered by this: the server already removes a call connection that stops answering (ICE timeout), but that delay was not measured and the server was not changed, so no new Docker image. Compiles on Linux only; the Windows window-close path is not compiled or run here |
| Beacon camera looks darker than Discord's (reported 2026-12-04) | Done in code: the camera picture now goes through a gamma lift (default +25, slider -100 to 100 under "Sound, camera and sharing", applies live in a call) in `beacon/media/src/video.rs`, same on Linux and Windows. Compiles and the gamma element runs in a test pipeline; not tried with a real webcam. Robb to compare with Discord and tune the default |
| Beacon camera on Windows showed "no element gamma" (reported 2026-12-05) | Fixed in code, not tried on Windows: the Windows bundle now ships the GStreamer `videofilter` plugin (which holds `gamma`) in `.github/workflows/beacon-release.yml`, and `beacon/media/src/video.rs` skips the brightness lift if the element is missing, so the camera never fails over it |
| Redo the internal icons (camera, streaming, etc.) in one style | Done for Beacon: mystic line icon set in the interface (`beacon/branding/icons.svg`, inlined in `index.html`). Checked in a headless browser on Linux only; call bar not seen live. Lodestone's own icons still emoji |
| Move the layout and look away from Discord | Layout A (top bar of communities, channel list left, centred chat, floating call pill, members pull-out, gem avatars) chosen by Robb and built in `beacon/app/ui`. Checked in a headless browser with a local server (chat, tabs, members, call pill with injected markup); the call stage was rendered with fake participants (speaking card gets a thin violet and cyan light travelling slowly round the outside of the card in place of the outline, nothing drawn over camera pictures, spin stops with reduced-motion; thin banner inside the call view with who is sharing and a Watch button) but a real call was not run |
| Polish the welcome screen | Done in `beacon/app/ui`: slogan "Find your people. Keep it private." (Robb's pick), Beacon mark and glow, joined communities as cards on the home page, join and create cards, tips folded away, one-line test-build note. Checked only in a headless browser, not on Windows |
| Community banners | Done: owners and admins can set a banner (PNG, JPEG, GIF or WebP, up to 512 KiB) in community settings; it shows on the community's home-page card, with a colour fallback. New server route `/v1/communities/{id}/banner` (tested), documented in PROTOCOL.md. Existing servers add the column on start-up |
| Guided server setup | Done: "Set up your own server" opens a step-by-step page (this device or another device, who will use it, how to start it, an address check, admin account, first community). "Just me, to try it" has a **Start it for me** button that runs a Beacon server inside the app on 127.0.0.1:8080 only (data in Beacon's own folder `local-server`, voice off, comes back up when Beacon starts). Friends-over-the-internet and other-device paths show the Docker steps from the README with copy buttons; they were not run here. Tested end to end against the in-app server, including a restart |
| Beacon Streets hero sprites and animations (branch `claude/project-thread-odxst1`, from `beat_em_up_game`, now level with `test`; later commits are on `claude/project-thread-z1yh7t`) | Backgrounds removed, one scale and baseline for all 41 sheets (cut by script, idle count by eye). **Walk cycles from Gemini videos (8 alternating-leg frames, sharpened, halo removed): Renji, Sakura, Chrono, Kuro, Ignis done (base outfits; Kuro and Ignis from Kling videos on 2026-12-04, GIF-checked only).** Astrella and Volt float (hover bob on their weapon-holding idle poses, base outfits). **2026-12-04 evening:** image-generated attack/jump sheets (Nano Banana on Artlist) were tried and dropped by Robb (inconsistent grids, costume drift, no walk); the light/jump frames from them (cb31380) are taken back out of the sheets. Jump row 4 code stays. **Base attacks and jumps are in (2026-12-04 night): all 7 heroes, base outfits, rows 1 to 4 = light, heavy, special, jump, 6 frames each, cut from Robb's AI Studio 2-row sheets (`walk-kit/complete/`, tools `walk-kit/tools/cutall.py` + `integrate_attacks.py`). Checked by script and by eye, and played in a headless browser (all 7 heroes, every attack and jump, 0 console errors; real Tauri app not tested). **Streets now uses the provided UI kit art (`games/menu/kit/`, served from web.rs, which is not compiled yet): player/boss HUD bars, score header, GO arrow, boss warning, menu buttons, icons, focus frame. Controller menu navigation (D-pad/stick, A select, B back, Start pause) added in input.js; Brawl and Bomber HUD kits not wired.** Jump frames 5 and 6 (landing, stance) are not used by the game yet.** Plan (Robb, 2026-12-04): only walks are made as Gemini videos; attacks stay as sprite sheets. Next videos are the 35 costume walks (references in `walk-kit/costume-refs/`, prompts in `walk-kit/GEMINI_WALK_RUN.md`). **Costumes are hidden** (shop tab, Streets lobby costume picker, and costume sprites, via `COSTUMES_ENABLED = false` in cosmetics.js; saves keep owned costumes) until every costume walk video is done. **Open:** all base walks are done; the 35 costume walk videos (Robb makes them in Gemini) and the attack sheets. Astrella is finished as a floater (Robb, 2026-12-04), no walk video needed; Ignis base has no raw sheet (old sheet kept); the 35 costumes still use the old raw walk poses; jump, crouch, guard, attacks and specials not redone; floaters' costume sheets not checked for the weapon-pop pose; Brawl/Bomber ignore the hover; checked in a headless browser only, not built with Cargo or run in a real game; not yet merged into `test` (Robb wants the rest done first) |
| Beacon Games: several games at once in one call (branch `claude/project-thread-jgfznp`, 2026-12-05) | Done in `beacon/app/ui/chat/app.js` only (no server change, so no Docker image needed): each game is a session owned by its host, messages carry `session`, other sessions in the call show a Join button in the banner, starting a game no longer ends someone else's. Bombers online already supported up to 8 players (8 spawn points), so nothing changed there. **Not tested in a real call** (syntax check only). **Leaving (2026-12-05, 2nd PR):** a player who leaves a game (Leave, switching game, leaving the call, or dropping out of the call) is removed for everyone (`leave` message plus a host-side sweep of people no longer in the call; lobby sync now removes ghosts). If the host leaves, the host moves to the alphabetically first remaining player and the game carries on (`host-leave` message, or every client works it out when the host drops out of the call); the host's Stop button still ends the game for everyone. Not tested with real players. **Bomber controller fix (2026-12-05):** on a client the bomb/throw/detonate presses were taken by the local sim before the network send looked (so the host often never got them), and releasing the stick sent nothing (host kept walking). Now one poll per tick feeds two latches and a final stop is sent; not tested with a real Xbox pad. **D-pad / hat (2026-12-05):** `input.js` now reads the D-pad from buttons 12-15 and from hats (browser axes 6/7 or the single axis 9), and `pad.rs` folds gilrs' DPadX/DPadY axes into those buttons; used by every game's movement and by menu navigation. Not compiled (this container lacks the GStreamer/udev libraries; CI will) and not tested on a real pad. **Nightly notes (2026-12-05):** a Beacon Nightly's release notes now come from `beacon/NIGHTLY-NOTES.md` (edit it before each Nightly; it is what Beacon's Updates section shows). Open: late joiners only see a running session once its host sends a message; local couch 4-player Bombers not built (asked Robb whether that is what he meant) |
| Beacon voice channels: snapping 10x10 grid (Robb, 2026-12-06) | Medium | Built in `beacon/app/ui/chat/app.js` and `style.css` only (no server change, so no Docker image), branch `claude/project-thread-1dkgxg`, **not run in the real app** (syntax check and a placement test of the auto-layout only). An invisible 10x10 grid over the call stage: person cards and stream cards snap to it, drag a card to move it, drag its corner to resize (whole cells). New streams open under the card of the person who started them (else the first free spot). Double-click a stream: classic view (only that stream, over a strip of people; other streams you watch are left out until you go back, 2026-12-06); double-click it again: back to the grid. This replaces double-click-to-minimize for streams; "Back to chat" still minimizes, and the hover full-screen button stays. Apps (Beacon Games, Watch Together) keep their layout. New "Hide people without video" tick in the call header (also applies in classic and app views, remembered). "Reset layout" button on the grid. **Grid size 10x10 to 50x50 (Robb, 2026-12-06, second PR):** "Grid" select in the call header (steps of 5, remembered); default card sizes scale with it so they keep the same share of the stage, and saved cards are scaled when the size changes. Parse-checked and the scaling tested in a script only. Layouts are per channel, stored only in the app's local storage, never sent anywhere. **Cards cannot overlap (2026-12-06, Robb):** dragging or resizing stops where another card is (sliding along one direction if it can); an old or rescaled layout that overlaps is placed again; only a call with more cards than room stacks them. Parse-checked only. **Saved layouts (Robb, 2026-12-06):** a "Layouts" button in the call header opening a popout with miniature visual previews of eight ready-made dynamic area layouts (Even grid, Stream focus sidebar, Cinema, Side-by-side streams, Split 50/50, Active speaker, Presenter & stream, Spotlight) plus your saved layouts (with per-card edit and delete), a 30×30 visual Layout Editor to draw/move/resize areas for Streams, People, Active speaker, or Anything with Auto grid / Row / Column / Single flow, and "Save snapshot…" (all in the app's local storage only). Active dynamic layouts reflow automatically as people/streams join or leave or the active speaker changes, at any stage grid size (10×10–50×50); manual drags override individual cards until Reset layout. Top-bar controls stay on a single line (`width: auto` on the Grid select). **Speaking light on Linux (Robb, 2026-12-06: "who ever is talking doesnt get the indicator since grid update"):** cause not confirmed (the light draws correctly in headless Chromium with the grid CSS; not tried in WebKitGTK). Guesses fixed: cards' style is no longer rewritten on every refresh, and a talking card now also gets a plain accent edge and sits above its neighbours. Needs a look on Linux. **Stream card controls (Robb, 2026-12-06: "clicking the x on a stream doesnt close the stream", "all streams should have their own x and controls"):** every stream card (yours too) now has its own always-visible full screen, fill window and X (stop watching, or stop sharing on your own) in its top corner instead of in the caption bar, where a small card squeezed or cut them off. I did not find a bug in what the X itself does (it calls the same unwatch as before), so if it still fails the cause is elsewhere. Parse-checked only. A "Tile view" Robb has uncommitted on his PC was not on `test`, so it is not merged with this |
| Beacon camera and screen video shows blocky patches (Robb's screenshot, 2026-12-06) | High | Fixed in code (`beacon/app/src/voice.rs`, `beacon/media/src/video.rs`), **not compiled here (offline) and not tried in a call; CI builds it**. Cause (best reading, not proven): when sending fell behind, Beacon threw away already-encoded frames, and VP8 frames build on the one before, so everyone watching got blocky patches until the next keyframe (up to 3 s) and the viewer never knew to ask. Now a dropped frame asks for a keyframe at once, and the encoder output is no longer silently dropped (it holds up to 30 frames). Lost network packets are a second possible cause that this does not address. No server change, so no Docker image. Needs a real call |
| Beacon: automatic online status (asked 2026-12-05) | Online already came from the app checking in with the server, and Away after 15 minutes idle already existed. Fixed gaps in `beacon/app/ui/chat/app.js` (no server change, so no Docker image): the automatic Away is remembered on the PC, so if Beacon was closed while auto-away you return to Online instead of staying Away; touch, pointer and window-visible count as activity; being in a call never goes idle. A status you pick yourself (Away, Busy, Invisible) is never touched. Mobile app has no status yet. Parse-checked only, not run in the app |
| Tidy the repository layout | Done on branch `claude/project-thread-odxst1` (2026-12-04): Lodestone moved into `lodestone/` (src-tauri, ui, packaging, assets), Beacon's UI split into `ui/chat/` and `ui/games/{streets,brawl,bomber}` with shared art in `ui/games/`. Only paths changed; the app's web addresses are unchanged. CI paths, release scripts, Flatpak and AUR files were updated but NOT yet run (checks.yml runs on the PR; release workflows only run on a real release). Old Lodestone tags (0.3.2 and earlier) have the old layout, so the new release workflow can't rebuild them. Robb's untracked raw sprites must move to `beacon/app/ui/games/sprites/raw/` |
| Channel menus, categories, child channels, posting rules | Built on a new branch (PR into `comms`): right-click a channel for Edit, Manage permissions, New child channel, Delete; right-click a category or the empty list for New channel and New category; categories collapse; child channels (one level, under a text channel) sit indented; "Who can post" per channel (everyone or admins only, enforced by the server; members can't react in admins-only channels). Server routes tested. Checked in a headless browser with the in-app server only. **Not built yet: drag-to-reorder of channels and categories** |
| Private channels | Built (PR into `comms`): when creating a channel or in Manage permissions, choose "Only chosen people" and tick members. Hidden from everyone else (admins see it dimmed so they can manage it); server refuses messages, files, welcomes, voice and live events for anyone off the list; apps only add listed people's devices to the encrypted group, so removal is enforced by keys. Taken off the list: can't read anything new, keeps what they already read. Server and client tests (including remove and add back) and a two-app headless check. **Not done:** warning to admins who aren't on the list that they can't read it, private categories, private categories |
| Channel types: forum, announcement, media | Built (PR into `comms`), Robb chose all three. Pick the type when creating a channel. **Forum:** list of posts with titles, open one to read and reply (titles and threads are inside the encrypted message). **Announcement:** starts admins-only, members read (can't react, the server can't tell reactions from messages). **Media:** gallery of pictures and files with captions. New icons for each. Tested end-to-end (client) and in two app instances in a headless browser. **Not done:** attach a picture to a forum post or reply, edit or delete messages/posts, pinned posts, forum posts older than the last 300 messages |
| Identity, cross-server username, QR pairing | Built on the same branch as the channel menus (PR into `comms`): first run asks for an identity before anything else (new with a 24-word recovery phrase, restore from phrase, or link to another device); the identity's public key is recorded on each server account and the same username is offered on every server (the person can pick another if taken); "Reconnect to a server" brings a restored identity back into its account with no approval; pairing shows a QR code and text that also hands the identity to the new device, sealed with a key that stays off the server. Server, client and app tested (new tests for register, recover and the hand-over). **For the phone app:** it needs a QR scanner and the same pair/recover calls. **Not done:** warning when a name shows up with a different identity, mobile app, push notifications |
| Copy history when pairing a device | Built (PR into `comms`), Robb's choice "copy at pairing, backup later": approving a QR-paired device first uploads the last 300 messages per channel (and their reactions) encrypted with the QR key, up to 6 MiB, kept 10 minutes, collected once by the new device; failure never blocks approval. Tests: server permissions and once-only, client end-to-end. Not tested on a real phone. **Not done:** encrypted server backup for older history, no copy for hand-typed (no-QR) pairing |

## Beacon mobile apps (Android and iOS)

Robb wants Beacon on both stores, with the phone as a paired device and an authenticator for new PCs.
Plan written 2026-11-26: `beacon/MOBILE-PLAN.md` (approaches compared, store rules, AGENTS.md conflicts, phases).
Recommendation: Tauri 2 mobile reusing the Rust core and web UI, native Kotlin/Swift plug-ins where needed.
**Decided by Robb 2026-11-26: Android first, free route (GitHub releases and F-Droid); UK users to start. iOS (US$99 a year, app removed if it lapses) and Google Play (US$25) are optional later.**

| Item | Status |
| --- | --- |
| Plan and comparison | Done, waiting for Robb's choice. Nothing built |
| Apple (US$99/yr) and Google Play (US$25) developer accounts | Not needed for Android first; decide later |
| Decide push notifications (no push first, or a publisher relay that needs an AGENTS.md change) | Waiting on Robb |
| Spike: Beacon client on Android | Done: client builds and packages for Android arm64 (see the first version below) |
| First version of the Android app (`beacon/mobile/`): identity, add server, approve a PC by scanning its QR code | Built 2026-11-26 as an 11 MB test APK. New server route `/v1/pairing/adopt` and desktop "Sign in with my phone" screen, with tests. **Not run on a phone yet**; key not in the Keystore yet; no chat |
| Robb tries the test APK on a phone | Waiting on Robb |
| Phase 1: Android pairing and chat, history copy, report/block, account deletion | Not started |
| Phase 2: F-Droid listing, notifications | Not started |
| Lodestone's plug-in installer (PR #7) uses the Beacon names (`beacon`, tag `beacon-v`, Flatpak id `io.github.daigonstar.Lodestone.Beacon`) | Done 2026-11-26 when PR #7 was merged into `comms` |
| Existing `comms-v*` draft releases on GitHub | Would be re-published as `beacon-v*` |

## Kiln as a plugin (roadmap item 3)

Work stays on the `comms` branch until 0.3.0. Kiln is a *companion* plugin: it keeps its own Qt window, and
Lodestone talks to it only through its command line, so it needs no bridge permissions. Notes on the
shape of the plugin API are in `docs/plugin-api-notes.md`.

| Item | Status |
| --- | --- |
| Kiln listed on the Plug-ins page with an on/off switch (off hides all Kiln tags and launching) | Done, builds and unit test pass on Linux; UI not clicked through yet |
| Windows-aware Kiln lookup (replaces the Linux-only `.desktop` search on Windows: `kiln.exe` on PATH, `%LOCALAPPDATA%\Lodestone\Kiln`, `%LOCALAPPDATA%\Programs\Kiln`) | Done in code, not built or run on Windows |
| Kiln itself running on Windows | **Not started**: Kiln is Linux-only (Proton prefixes, Steam's Linux folders, Qt). Needs a port before the Windows lookup finds anything |
| One-click install/update from official GitHub releases (checksum-verified), shared by Beacon and Kiln; users can add their own GitHub repos for third-party plug-ins | Done in code, unit-tested; page smoke-tested with a stubbed backend only, never against real releases. Kiln's code now lives in this repository (`kiln/`, imported with its history) and releases from here with tags `kiln-v<version>`; no release has been published yet, so nothing has been downloaded from GitHub |
| Kiln installable from Lodestone: Kiln ships its Python source as `kiln-<version>-linux-any.zip`, Lodestone unpacks it to `~/.local/share/lodestone/plugins/kiln/<version>` and runs it with the system's Python | Done. Unzip, find and `--games` run tested through Lodestone's code with a locally built zip; GUI, Play and the real download not tested |
| Kiln needs PySide6, QtWebEngine and requests from the system (not bundled) | Lodestone warns on the Kiln card when missing; bundling or a Flatpak not planned (Kiln needs the host's Steam and Proton) |
| Kiln code moved into the Lodestone repo (`kiln/`) so it ships and merges with `comms`; its web addresses are in `network-hosts.txt` and `check-network.py` now scans it | Done. Kiln's Nexus key file is now created `600` from the start (was chmod after writing). Not a full audit of Kiln against AGENTS.md |
| First Kiln release | **Done 2026-11-26: Kiln 0.2.0** published from `comms` (tag `kiln-v0.2.0`, workflow succeeded; `kiln-0.2.0-linux-any.zip` and `lodestone-plugin.json`). Installing it from Lodestone's Plug-ins page has not been tried against the real release |
| Running third-party embedded plug-ins; release signing | Not started |
| Kiln speaks the Lodestone bridge (`--lodestone-bridge`) and shows its page in Lodestone | Not started: decide whether it's wanted (needs a web UI) |

## Beacon Cards: Poker and Blackjack (Robb, 2026-12-05)

Built, in `beacon/app/ui/games/cards/`: Blackjack (6 decks, dealer stands on all 17s, 3:2, double, split) and
Texas Hold'em (heads-up or 4 seats against the fighters, blinds 5/10, side pots), saved bankroll with a free
rebuy, keyboard and controller. Every character is free. The table is opened from Beacon Games inside a call, and
**people in the call can play at it together** (up to 4 seats, AI fighters in the empty ones). The host's Beacon runs the
table, so the host is trusted not to peek at the deck. Table messages travel over the call's encrypted data channel; poker
hole cards are also encrypted to the one person holding them.

| Item | Status |
| --- | --- |
| Rules engine and hand evaluator | Done, tested: `node --test beacon/app/ui/games/cards/*.test.js` (rules and shared table; not run by CI) |
| Sprite keying, 52 cards (number cards built from the Aces) | Done, checked by eye in headless Chromium |
| Screens, sounds, controls | Both games played by script in the built Beacon app, headless Chromium on Linux, with a faked call. **Not played by a person, in a real call, on Windows, or with a real controller; sounds not listened to** |
| Card art | Recompressed copies (about 6 MB; tables 1376x768) of Robb's originals |
| Tables and card backs in the Beacon store (Robb, 2026-12-05) | Done: 8 tables (Classic free, 200 to 450) and 5 backs (Crimson Gold free and default, 120 to 300). Prices are a first guess. Bought and equipped by script. Nightly unlocks them all. The store can't be browsed with a controller |
| Choose who you play as, VIP chip beside your portrait (Robb, 2026-12-05) | Done: any of the 7 characters; picking the one across the table swaps them. Checked by script |
| Hand aid in Hold'em (Robb, 2026-12-05) | Done: names your current hand, outlines the cards that make it, "Hand aid" checkbox (on by default, remembered). Only uses your own cards and the board. Naming unit-tested; shown, ticked off and saved by script in the built app. Blackjack already shows hand totals |
| Published to testers (Robb, 2026-12-05: "publish") | Done: Beacon Nightly **0.3.2-nightly.20261205.59** (tag `beacon-v0.3.2-nightly.20261205.59`, from `test` at 9d79144; Linux Flatpak, Windows installer and zip, `SHA256SUMS`). Build succeeded; the published downloads have not been installed or launched. No server changes, so no new Docker Hub image |
| Bug: non-hosts' action buttons greyed out on their turn (Robb, 2026-12-05, Nightly .59) | **Partly done, not confirmed fixed.** Not reproduced: non-host turns worked in a real call through a local server (silent test audio), with the non-host in Chromium and in WebKitGTK. Changed so buttons unlock within 1.5s of your turn even if card animations don't finish, and an unanswered move shows "No answer from the host". Needs Robb's retest, and the platform and a screenshot if it still happens |
| Beacon points | 8 per opponent knocked out, 40 for winning a poker table, 8 per 10 Blackjack hands won. First guess |
| Playing with other people in the call, same table (Robb, 2026-12-05: required) | Done: join and leave mid-game (wait for the next hand if needed), AI fills empty seats, 30s turn timer when two or more people play, Blackjack betting window. If the host leaves or drops, someone with a seat takes over; the hand in progress is called off and its bets returned. Chips are each person's own play chips; Beacons are only awarded for beating AI fighters. Tested with three copies of the built app in headless Chromium on Linux, with a test script passing the call messages between them. **Not tried over a real call or server, not played by people, not on Windows** |

## Releases

| Item | Status |
| --- | --- |
| GitHub releases (AppImage, `.deb`, binary tarball, Flatpak bundle) | Done, latest is 0.2.2 (2026-11-26) |
| Security review fixes shipped in a release | Done, in 0.1.2 and later |
| Unreleased changes on `main` | 7 commits since 0.2.0 |
| New releases (Robb, 2026-11-26): Lodestone **0.2.1**, Kiln **0.2.0**, Beacon **0.2.0** | **Lodestone 0.2.1 published** (tag `0.2.1` on `comms` 1f883ea; AppImage, `.deb`, tarball, `SHA256SUMS-linux`; Flatpak bundle and `SHA256SUMS-flatpak` added from Robb's PC with `scripts/release.sh`; AUR files and Flathub manifest updated to 0.2.1, source checksums verified, packages not built; none of the release files have been launched). **Kiln 0.2.0 published.** Tests on Robb's PC before tagging all passed. **Beacon 0.2.0 published as a pre-release for testers** (Robb, 2026-11-26; tag `beacon-v0.2.0` on `comms` 121dd57; Linux Flatpak and `SHA256SUMS`, built on Robb's PC, not launched; Windows zip to be added later). Lodestone's Plug-ins page skips pre-releases, so testers install the Flatpak by hand. `beacon/` audit reports 3 vulnerabilities, checked 2026-11-26 with `cargo tree` and the source: libcrux-kem 0.0.9 (RUSTSEC-2026-0331 high, 0330) is only in `Cargo.lock` for an unused optional backend and is not selected in any build of the workspace; crypto-bigint 0.5.5 (RUSTSEC-2026-0387, timing) is compiled in for the P-curves, which Beacon's ciphersuite and keys (X25519, Ed25519) don't use. Not fixed; `cargo audit` still fails |
| Test builds of `comms` at 7307f19 (Linux AppImage, .deb, Beacon programs; Windows `lodestone.exe`; Beacon Android APK) | Built 2026-11-26, in the project files under `builds/comms-7307f19-2026-11-26/`. Not run on real hardware: Windows exe never run, APK never installed on a phone, Linux builds not launched. No Flatpak and no Windows Beacon (needs GStreamer for Windows). APK signed with a throwaway key |
| Plug-ins page switch "Also offer test builds (pre-releases)", off by default, so testers can install Beacon pre-releases from Lodestone | **Done: Lodestone 0.2.2 published 2026-11-26** (tag `0.2.2` on `comms` d7f4c10; AppImage, `.deb`, tarball, Flatpak, checksums). Also in it: installing a Flatpak plug-in over an installed one no longer fails (`--reinstall`), and finished versions count as newer than their test builds. Release picking unit-tested and checked against the real Beacon pre-release; not yet clicked through in the real app. 0.2.2 Flatpak installed on Robb's PC and Beacon removed there so Robb can test installing it |
| `release.yml` ran on every tag, including `kiln-v*` and `beacon-v*`, and would have attached Lodestone's files to plug-in releases | Fixed: plug-in tags are excluded (PR into `comms`) |

## AUR (paused)

Paused on 2026-11-26: the AUR account can't be created yet.

| Item | Status |
| --- | --- |
| `lodestone/packaging/aur/lodestone` (builds from source) PKGBUILD and `.SRCINFO` | Done, at 0.2.2 |
| `lodestone/packaging/aur/lodestone-bin` (prebuilt) PKGBUILD and `.SRCINFO` | Done, at 0.2.2 |
| `scripts/release.sh` updates both AUR packages each release | Done |
| Test-build both packages on Arch (clean chroot, `namcap`) | Not done, needs an Arch machine |
| Create an AUR account | **Blocked**, can't create one yet |
| Check the names `lodestone` and `lodestone-bin` are free on the AUR | Not done, waiting on the account |
| Create the AUR repositories and push PKGBUILD and `.SRCINFO` | Paused, waiting on the account |
| README's "Install" table no longer promises `yay -S lodestone` | Done, says the AUR packages aren't published yet |

To resume: create the account, add an SSH key to it, then follow step 4 of `RELEASING.md`.

## Other channels that can go ahead meanwhile

- **GitHub releases:** already working. Arch users can use the AppImage or the binary tarball, or
  build `lodestone/packaging/aur/lodestone` themselves with `makepkg -si` from a clone of this repository.
- **Flathub:** the manifest, metainfo and screenshots in `lodestone/packaging/flatpak/` already exist and point
  at 0.2.2 (manifest not test-built from the tag source). Submitting it needs a GitHub account only. Flathub reviewers may question the host access
  the Flatpak needs (`--filesystem=host`, `--talk-name=org.freedesktop.Flatpak`).
- **Debian and Ubuntu:** the `.deb` is built each release. A PPA or other apt repository could come
  later.

| Smoother, less rushed animations (2026-12-05) | Beacon Streets: attacks slowed (light 0.22 to 0.32 s, combo finisher 0.30 to 0.42, heavy 0.36 to 0.52, special 0.42 to 0.60, enemy attacks 0.48 to 0.62, boss 0.62 to 0.78) so the 6 frames show longer; hit window is progress-based so it scales; walk cycle 9.5 to 7.5 steps/s; idle and floater frame holds slowed. Brawl and Bomber left as they were (already slow). Headless syntax check only, not play-tested; no new art needed. |

| Beacon points rebalance + Streets hit boxes (2026-12-05) | Streets run: stage clear bonus 35 per stage number down to 10, score/250 down to score/1500, win 120 down to 40, loss 15 down to 5. Bomber: win 10 up to 40, loss 2 up to 8, per KO 3 up to 8 (difficulty multiplier kept). Brawl: win 15 up to 40, loss 3 up to 8, per KO 4 up to 8. Streets player attacks now reach a little further and wider on bigger enemies (bosses). Numbers are a first guess, not play-tested; enemy HP/damage balance still untouched, needs Robb's notes on what feels off. |

| Tougher Streets bosses (2026-12-05) | Boss HP x1.7, damage x1.3, attack pause 0.85 s down to 0.5 s, longer attack reach. Bosses only stagger after 70 damage builds up (heavy hits count 1.5x) and never mid-attack; below half HP they get ENRAGED (25% faster, attack pause 0.3 s, faster swings). Not play-tested; numbers are a first guess. |
| Unique Streets boss looks (2026-12-16, branch `claude/project-thread-qm33tx`, based on PR 148 branch) | Bosses shared one portrait (Exo-Captain, Arch-Cantor, Pyro-Juggernaut all used `archon_commander`; Shadow Captain used Vex). Now: own portraits for Arch-Cantor, Pyro-Juggernaut and Shadow Captain (stand-ins cut from their sprites, in `games/portraits/`, wired in `web.rs`), boss-bar portrait for every boss, a boss-coloured pulsing aura (faster when enraged). Gemini prompts: `streets/BOSS-ART-PROMPTS.md`, `streets/BOSS-SHEET-REDESIGN-PROMPTS.md`. **Update 2026-12-16 night:** Robb ran the redesign prompts; the Exo-Captain, Shadow Captain, Pyro-Juggernaut and Arch-Cantor now have their own redesigned 3-row sheets (`assets/enemies/s1_boss_{bruiser,shinobi,pyro,choir}.png`, cut by script, frames in beatemup.js with `fullWalk`) and real portraits (`exo_captain`, `shadow_captain`, `pyro_juggernaut`, `arch_cantor`). Not played in the app. **Open:** Vex/Takeda/other bosses unchanged; Enforcer/Golem/Commander/Dr. Apex are unused in stages and untouched; not run in the app, Cargo not built (no GStreamer in this container), JS syntax check only. |
| Rival boss move sets (2026-12-16, same branch / PR 149) | Ignis, Chrono and Voss had only a swing and one shot. Now `ENEMY_MOVES` in beatemup.js: Ignis = Flame Dash, Magma Slam (jump it), Ember Burst, Fireballs; Chrono = Blink Strike (appears behind you), Time Shards fan, Time Pulse; Voss = Phase Pull (drags you in), Weave Step, Phase Lances barrage, Weave Collapse. Distance-based picks, move name pop-up + ring telegraph, enraged = faster and wider fans. Projectiles gained a sideways speed (also in the multiplayer snapshot). Damage/timings are first guesses; not played; no new art. **Planned:** full unlockable hero sheets for Takeda and Echo-09 (`/mnt/project-files/boss-art/HERO_SHEETS_TAKEDA_ECHO09.md`; Echo-09 = edit of the Kuro sheet). **Takeda sheet DONE 2026-12-16 night:** Robb's 3 Gemini sheets (movement, normal attacks, specials) cut and stacked into `sprites/takeda.png` with frames in `BASE_FRAMES`/`HERO_FRAMES` (rows 0-5 = idle+walk, light, heavy, special, jump, hurt like Renji's; rows 6-10 extra attack/ultimate rows), `/sprites/takeda.png` served by web.rs. NOT yet in the hero rosters (HEROES/CHARACTERS/Brawl/Bomber/Fighter), so not playable yet; waiting for Robb's go. Robb wants Takeda NOT to be a Renji reskin: own style (iaido, spirit palm, Hollow Echo, violet not fire), step-by-step prompts in `TAKEDA_OWN_MOVES.md`; waiting for Robb to run them. |
| Hollowed Takeda boss + defeat + collapse (2026-12-17, PR 149 branch) | Robb's 3 Hollowed Takeda sheets (movement, normal, specials) = `sprites/takeda_hollow.png` (hero layout, own frame table `OWN_SHEETS` in beatemup.js, boss def `ownSheet`) and his 6-frame defeat row = `sprites/takeda_defeat.png` (scaled to match). Boss gets moves (Hollow Draw, Spirit Burst, Spirit Blades, Echo Step). On death the defeat animation plays and holds (blocks the stage-clear until done), the existing 'Good form, boys' cutscene runs over it, then he topples, sinks and fades into golden light (code-only collapse; real collapse frames would need another Gemini row). Boss Rush collapses right after the defeat. Multiplayer snapshot carries it (`dfa`). Not played; JS syntax check only. |

| Beacon games: powerup prompts, YOU highlight, bigger screen (2026-12-05) | Bomber: picking up a powerup now shows what it does and its key to the local player; HUD shows [E]/[Q]/[F] for glove/remote/line and Pierce now appears in the HUD (emoji if no art). White ring + "YOU" marker under your own fighter in Bomber, Brawl and Streets. Game canvas now scales to fill the Beacon stage (object-fit contain) instead of staying at native size. Not play-tested. Known gap: on non-host clients glove and line-bomb flags are not copied from host snapshots (lp.lineBomb vs p.line), so their HUD may miss those two; not fixed yet. |
