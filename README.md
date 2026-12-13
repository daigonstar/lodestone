<div align="center">

<img src="lodestone/assets/lodestone.svg" alt="Lodestone" width="76" />

# Lodestone

**One library for every game you own—with private, self-hosted comms built in.**

[![Release](https://img.shields.io/badge/release-v0.3.0-7c6cff?style=flat-square)](https://github.com/daigonstar/lodestone/releases/latest)
[![Platform](https://img.shields.io/badge/platform-Linux%20%7C%20Windows-4b5563?style=flat-square)](#install)
[![License](https://img.shields.io/badge/license-GPL--3.0--or--later-22c55e?style=flat-square)](LICENSE)

![Lodestone's library: games from every store in one list, with play time and ProtonDB ratings](lodestone/packaging/flatpak/screenshots/library.png)

</div>

> [!NOTE]
> Lodestone **0.3.0** is a beta, built with an AI coding assistant and reviewed and tested by me (Windows support is new and less tested than Linux). See [How it's built](#how-its-built) and [Security & privacy](#security--privacy).

## One library for every store

On Linux, Epic, GOG, Battle.net, EA, and Ubisoft games run through Proton (`umu-launcher`) without touching the Steam client. Steam is still used for Steam games, friends, and Workshop.

| Store / Source | What Lodestone does |
|---|---|
| **Steam** | Full library (installed or not), silent background installs/updates/uninstalls, Workshop browser, achievements & friends |
| **Epic & GOG** | Built-in sign-in (`legendary` / `gogdl`): install, update, uninstall & play via Proton (Linux) or natively (Windows) |
| **Battle.net, EA, Ubisoft** | Sets up each launcher on Proton (or reuses Lutris/Steam prefixes) / `winget` on Windows; lists owned EA/Ubisoft games; silent Battle.net installs; direct WoW launch |
| **Guild Wars 2** | Installs and runs ArenaNet's client on Proton or Windows |
| **Heroic & Lutris** *(Linux)* | Games installed there (including Amazon via Heroic) appear and launch through them |
| **Emulators** | EmuDeck/RetroDECK/ES-DE layouts; one-click emulator & RetroArch core installs; RetroAchievements & libretro box art |
| **Minecraft** *(WIP)* | ATLauncher (Linux) & Prism Launcher (early) mods, resource packs & shaders via Modrinth/CurseForge (`lodestone --view minecraft`) |
| **Custom** | **+ Add game** for native games/scripts or any Windows `.exe` via Proton |

- **Library & extras:** Home dashboard (updates, patch notes, news, friends playing), ProtonDB ratings, Steam/RetroAchievements, artwork editor (SteamGridDB), MangoHud config, play-time tracking, and an in-app **self-updater** (SHA-256 verified, with opt-in test builds).
- **Modding with <img src="kiln/kiln/assets/kiln.svg" alt="" width="18" align="absmiddle" /> [Kiln](kiln/README.md)** *(Linux plug-in)*: Vortex-style mod manager for Steam games (profiles, auto-sort, Essentials, Guarded Play, Mod Doctor; needs system Python with `pyside6`, `python-requests`, `qt6-webengine`, `libarchive`).
- **Shortcuts:** `/` search · arrows move · `Enter` play · `F` favorite · `Ctrl+R` rescan · **⋯ → View launch log**.

## <img src="beacon/branding/beacon-icon.svg" alt="" width="28" align="absmiddle" /> Built-in comms: Lodestone Beacon

**[Beacon](beacon/README.md)** is an optional, sandboxed plug-in (one-click install in **⚙ Settings → Manage plug-ins**) that gives your gaming group a private, self-hosted alternative to Discord:

- **End-to-end encrypted (MLS):** Text, reactions, files, forums, announcement channels, and private channels—the server only sees ciphertext.
- **Voice, video & 60fps screen share:** Custom screen/window picker with **per-app audio on Linux** (streams game audio without echoing friends).
- **Watch Together:** Watch **YouTube**, browse your **Jellyfin** server, Play Emulated games with friends all within the call.
- **Easy to host:** Guided in-app setup for Docker/Podman (`compose.yml` / `compose.proxy.yml`) or a **1-click local server** to try it out, plus QR device pairing and an early [Android companion app](beacon/mobile/README.md).

Want to build your own plug-in? See [docs/PLUGINS.md](docs/PLUGINS.md).

## Install & build

| Platform | How |
|---|---|
| **Arch Linux (AUR)** | `yay -S lodestone` (source) or `yay -S lodestone-bin` (prebuilt) |
| **AppImage** / **`.deb`** | Grab `.AppImage` or `.deb` from the [latest release](https://github.com/daigonstar/lodestone/releases/latest) |
| **Flatpak** *(Linux / Steam Deck)* | `flatpak install --user https://daigonstar.github.io/lodestone/io.github.daigonstar.Lodestone.flatpakref` (auto-updates via `flatpak update` / Discover; uses `flatpak-spawn` for host games), or grab the offline `.flatpak` from the latest release |
| **Windows** | Run `Lodestone_*_x64-setup.exe` from the [latest release](https://github.com/daigonstar/lodestone/releases/latest) |

```bash
cd lodestone/src-tauri && cargo tauri dev        # run in development
cargo tauri build                      # build AppImage + .deb (Linux) or NSIS installer (Windows)
```

Flatpak & release instructions: [RELEASING.md](RELEASING.md).

## Repository layout

- `lodestone/`: the Lodestone app (`src-tauri/` Rust + Tauri, `ui/` plain JS, `packaging/` Flatpak and AUR files, `assets/`).
- `kiln/`: the Kiln mod manager plug-in.
- `beacon/`: Lodestone Beacon. `app/` is the desktop client (`src/` Rust, `ui/chat/` the chat app, `ui/games/` the three games: `streets/`, `brawl/`, `bomber/`, with art shared by all games, such as `sprites/`, `portraits/` and `menu/`, in the `games/` root), plus `server/`, `client/`, `media/` and `mobile/`.
- `docs/`, `scripts/`, `.github/`: documentation, release scripts and CI for the whole repository.

## How it's built

I'm an IT Support Engineer, not a full-time app developer—I built Lodestone for a unified Linux game library and Beacon for private group comms. **Lodestone, Beacon, and Kiln are written with Anthropic's Claude** (`Co-Authored-By` in commits); I decide what gets built, review every change, and test on Arch Linux (Hyprland, AMD) in my spare time. Core Linux stores are used daily; EA, Ubisoft, Minecraft, Beacon, and Windows have less real-world testing—please report bugs with your launch log (**⋯ → View launch log**).

## Security & privacy

- **No telemetry:** Zero analytics, crash reporting, tracking, or Lodestone-owned servers.
- **Local credentials:** Store sessions/keys stay on your PC (`700` dirs / `600` files) in `~/.config/lodestone/` (`settings.json`, `ea.json`, `ubisoft.json`), `~/.local/share/lodestone/` (`legendary/`, `gog/`), and `~/.local/share/dev.lodestone.launcher/` (WebKit cookies). Passwords are never read or stored.
- **Network destinations:** Every URL in code is listed in [network-hosts.txt](network-hosts.txt) (stores, ProtonDB/Wikipedia/SteamGridDB/Modrinth/CurseForge/WoWInterface/Wago/RetroAchievements/libretro, SHA-256 verified GitHub releases, Flathub/`winget`, and Beacon's YouTube/GIPHY/user servers).
- **Enforced in CI:** [checks.yml](.github/workflows/checks.yml) runs `scripts/check-network.py` and `cargo audit` on every push. Strict CSP locks down the UI; security reviews are in [SECURITY.md](SECURITY.md) and rules in [AGENTS.md](AGENTS.md).

<details>
<summary><strong>Files Lodestone changes outside its own folders</strong> (only when you use each feature)</summary>

- **Steam (background installs):** Edits `appmanifest_*.acf` and restarts Steam silently (never while a game is running; toggleable in Settings → Steam).
- **Battle.net & WoW:** Updates `Battle.net.config` (stay signed in/minimized); *Play and choose a realm* clears the saved realm in `WTF/Config.wtf`; WoW Addons installs, toggles (`.disabled/`), updates and removes addons inside each WoW flavor's `Interface/AddOns/` folder (tracking managed addons in `Interface/AddOns/.lodestone-addons.json`).
- **MangoHud (Linux):** Writes `~/.config/MangoHud/MangoHud.conf` (`.bak` backup) and implicit Vulkan layers in `~/.local/share/vulkan/implicit_layer.d/`.
- **Emulators & ROMs:** Installs user Flatpaks and RetroArch cores (`~/.var/app/org.libretro.RetroArch/config/retroarch/cores/`); hides installed Flatpak emulators from your app menu via `~/.local/share/applications/` (`NoDisplay=true`); *Create folders* makes empty ROM subfolders.
- **Minecraft (ATLauncher):** Updates `instance.json` (backed up as `instance.json.lodestone-backup`).
- **Kiln (when used):** Hardlinks mods into game folders, writes `plugins.txt`/`.ini`, sets Steam launch options in `localconfig.vdf` (while Steam is closed, `.kiln-*.bak` backup), optionally registers `kiln.desktop` for `nxm://`, and stores data in `~/.config/kiln/` & `~/.local/share/kiln/`.
- **Wine prefixes (Linux):** Under `~/.local/share/lodestone/prefixes/`, or reuses existing Lutris/Steam prefixes.

</details>

**Security issue?** Please use GitHub's private [security advisory](https://github.com/daigonstar/lodestone/security/advisories/new) form instead of a public issue.

## License

GPL-3.0-or-later — see [LICENSE](LICENSE).
