//! The interface page and its local API, on 127.0.0.1 only. Every API call needs the per-launch secret
//! (sent by the page as `x-beacon-token`) and the exact Host header, so other programs and web pages can't
//! use it.

use crate::Shared;
use axum::body::Body;
use axum::extract::{Query, Request, State};
use axum::http::{header, HeaderValue, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use futures_util::StreamExt;
use lodestone_beacon_client::Client;
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::Arc;

const INDEX: &str = include_str!("../ui/chat/index.html");
const SCRIPT: &str = include_str!("../ui/chat/app.js");
const LAYOUTS: &str = include_str!("../ui/chat/layouts.js");
const STYLE: &str = include_str!("../ui/chat/style.css");
const EMOJI: &str = include_str!("../ui/chat/emoji.js");
const SFX: &str = include_str!("../ui/games/sfx.js");
const INPUT: &str = include_str!("../ui/games/input.js");
const COSMETICS: &str = include_str!("../ui/games/cosmetics.js");
const GAME_LOBBY: &str = include_str!("../ui/games/lobby.js");
const LOGO_BOMBERS: &[u8] = include_bytes!("../ui/games/logos/bombers.png");
const LOGO_BRAWL: &[u8] = include_bytes!("../ui/games/logos/brawl.png");
const LOGO_FIGHTER: &[u8] = include_bytes!("../ui/games/logos/fighter.png");
const LOGO_STREETS: &[u8] = include_bytes!("../ui/games/logos/streets.png");
const LOGO_CARDS: &[u8] = include_bytes!("../ui/games/logos/cards.png");
const LOGO_LOBBY: &[u8] = include_bytes!("../ui/games/logos/lobby.png");
const GAME_HUB: &str = include_str!("../ui/games/hub.js");
const MN_MENU_BOMBER_BG: &[u8] = include_bytes!("../ui/games/menu/menu_bomber_bg.jpg");
const MN_MENU_BRAWL_BG: &[u8] = include_bytes!("../ui/games/menu/menu_brawl_bg.jpg");
const MN_MENU_STREETS_BG: &[u8] = include_bytes!("../ui/games/menu/menu_streets_bg.jpg");
const MN_UI_BOMBER_HUD: &[u8] = include_bytes!("../ui/games/menu/ui_bomber_hud.png");
const MN_UI_BRAWL_HUD: &[u8] = include_bytes!("../ui/games/menu/ui_brawl_hud.png");
const MN_UI_HUD_KIT: &[u8] = include_bytes!("../ui/games/menu/ui_hud_kit.png");
const MN_UI_MENU_KIT: &[u8] = include_bytes!("../ui/games/menu/ui_menu_kit.png");
const MN_UI_SELECTORS_KIT: &[u8] = include_bytes!("../ui/games/menu/ui_selectors_kit.png");
const MN_UI_SHOP_BG: &[u8] = include_bytes!("../ui/games/menu/ui_shop_bg.jpg");
const KIT_ARROW_LEFT: &[u8] = include_bytes!("../ui/games/menu/kit/arrow_left.png");
const KIT_ARROW_RIGHT: &[u8] = include_bytes!("../ui/games/menu/kit/arrow_right.png");
const KIT_BTN_CYAN: &[u8] = include_bytes!("../ui/games/menu/kit/btn_cyan.png");
const KIT_BTN_GREY: &[u8] = include_bytes!("../ui/games/menu/kit/btn_grey.png");
const KIT_BTN_RED: &[u8] = include_bytes!("../ui/games/menu/kit/btn_red.png");
const KIT_GO_ARROW: &[u8] = include_bytes!("../ui/games/menu/kit/go_arrow.png");
const KIT_HEADER: &[u8] = include_bytes!("../ui/games/menu/kit/header.png");
const KIT_HUD_BOSS_EMPTY: &[u8] = include_bytes!("../ui/games/menu/kit/hud_boss_empty.png");
const KIT_HUD_PLAYER_EMPTY: &[u8] = include_bytes!("../ui/games/menu/kit/hud_player_empty.png");
const KIT_ICON_GEAR: &[u8] = include_bytes!("../ui/games/menu/kit/icon_gear.png");
const KIT_ICON_MUTE: &[u8] = include_bytes!("../ui/games/menu/kit/icon_mute.png");
const KIT_ICON_PAD: &[u8] = include_bytes!("../ui/games/menu/kit/icon_pad.png");
const KIT_ICON_PAUSE: &[u8] = include_bytes!("../ui/games/menu/kit/icon_pause.png");
const KIT_ICON_SOUND: &[u8] = include_bytes!("../ui/games/menu/kit/icon_sound.png");
const KIT_ICON_TROPHY: &[u8] = include_bytes!("../ui/games/menu/kit/icon_trophy.png");
const KIT_SEL_CYAN: &[u8] = include_bytes!("../ui/games/menu/kit/sel_cyan.png");
const BOMB_BEACON: &[u8] = include_bytes!("../ui/games/bomber/bombs/beacon.png");
const BOMB_CYBER: &[u8] = include_bytes!("../ui/games/bomber/bombs/cyber.png");
const BOMB_SAKURA: &[u8] = include_bytes!("../ui/games/bomber/bombs/sakura.png");
const BOMB_MAGMA: &[u8] = include_bytes!("../ui/games/bomber/bombs/magma.png");
const BOMB_VOID: &[u8] = include_bytes!("../ui/games/bomber/bombs/void.png");
const BOMB_KUNAI: &[u8] = include_bytes!("../ui/games/bomber/bombs/kunai.png");
const BOMB_CHRONO: &[u8] = include_bytes!("../ui/games/bomber/bombs/chrono_bomb.png");
const BOMB_STORM: &[u8] = include_bytes!("../ui/games/bomber/bombs/storm_bomb.png");
const BOMB_VOSS: &[u8] = include_bytes!("../ui/games/bomber/bombs/voss_bomb.png");
const BOMB_CROWN: &[u8] = include_bytes!("../ui/games/bomber/bombs/crown_bomb.png");
const KIT_PU_BOMB: &[u8] = include_bytes!("../ui/games/menu/kit/pu_bomb.png");
const KIT_PU_FIRE: &[u8] = include_bytes!("../ui/games/menu/kit/pu_fire.png");
const KIT_PU_BOOTS: &[u8] = include_bytes!("../ui/games/menu/kit/pu_boots.png");
const KIT_PU_GLOVE: &[u8] = include_bytes!("../ui/games/menu/kit/pu_glove.png");
const KIT_PU_REMOTE: &[u8] = include_bytes!("../ui/games/menu/kit/pu_remote.png");
const KIT_PU_SHIELD: &[u8] = include_bytes!("../ui/games/menu/kit/pu_shield.png");
const KIT_PU_CHAIN: &[u8] = include_bytes!("../ui/games/menu/kit/pu_chain.png");
const KIT_PU_SKULL: &[u8] = include_bytes!("../ui/games/menu/kit/pu_skull.png");
const KIT_STAR: &[u8] = include_bytes!("../ui/games/menu/kit/star.png");
const KIT_WARN: &[u8] = include_bytes!("../ui/games/menu/kit/warn.png");
const CS_ASTRELLA_BEACH: &[u8] = include_bytes!("../ui/games/sprites/astrella_beach.png");
const CS_ASTRELLA_CYBER: &[u8] = include_bytes!("../ui/games/sprites/astrella_cyber.png");
const CS_ASTRELLA_LEGEND: &[u8] = include_bytes!("../ui/games/sprites/astrella_legend.png");
const CS_ASTRELLA_STREET: &[u8] = include_bytes!("../ui/games/sprites/astrella_street.png");
const CS_ASTRELLA_YUKATA: &[u8] = include_bytes!("../ui/games/sprites/astrella_yukata.png");
const CS_CHRONO_BEACH: &[u8] = include_bytes!("../ui/games/sprites/chrono_beach.png");
const CS_CHRONO_CYBER: &[u8] = include_bytes!("../ui/games/sprites/chrono_cyber.png");
const CS_CHRONO_LEGEND: &[u8] = include_bytes!("../ui/games/sprites/chrono_legend.png");
const CS_CHRONO_STREET: &[u8] = include_bytes!("../ui/games/sprites/chrono_street.png");
const CS_CHRONO_YUKATA: &[u8] = include_bytes!("../ui/games/sprites/chrono_yukata.png");
const CS_IGNIS_BEACH: &[u8] = include_bytes!("../ui/games/sprites/ignis_beach.png");
const CS_IGNIS_CYBER: &[u8] = include_bytes!("../ui/games/sprites/ignis_cyber.png");
const CS_IGNIS_LEGEND: &[u8] = include_bytes!("../ui/games/sprites/ignis_legend.png");
const CS_IGNIS_STREET: &[u8] = include_bytes!("../ui/games/sprites/ignis_street.png");
const CS_IGNIS_YUKATA: &[u8] = include_bytes!("../ui/games/sprites/ignis_yukata.png");
const CS_KURO_BEACH: &[u8] = include_bytes!("../ui/games/sprites/kuro_beach.png");
const CS_KURO_CYBER: &[u8] = include_bytes!("../ui/games/sprites/kuro_cyber.png");
const CS_KURO_LEGEND: &[u8] = include_bytes!("../ui/games/sprites/kuro_legend.png");
const CS_KURO_STREET: &[u8] = include_bytes!("../ui/games/sprites/kuro_street.png");
const CS_KURO_YUKATA: &[u8] = include_bytes!("../ui/games/sprites/kuro_yukata.png");
const CS_RENJI_BEACH: &[u8] = include_bytes!("../ui/games/sprites/renji_beach.png");
const CS_RENJI_CYBER: &[u8] = include_bytes!("../ui/games/sprites/renji_cyber.png");
const CS_RENJI_LEGEND: &[u8] = include_bytes!("../ui/games/sprites/renji_legend.png");
const CS_RENJI_STREET: &[u8] = include_bytes!("../ui/games/sprites/renji_street.png");
const CS_RENJI_YUKATA: &[u8] = include_bytes!("../ui/games/sprites/renji_yukata.png");
const CS_SAKURA_BEACH: &[u8] = include_bytes!("../ui/games/sprites/sakura_beach.png");
const CS_SAKURA_CYBER: &[u8] = include_bytes!("../ui/games/sprites/sakura_cyber.png");
const CS_SAKURA_LEGEND: &[u8] = include_bytes!("../ui/games/sprites/sakura_legend.png");
const CS_SAKURA_STREET: &[u8] = include_bytes!("../ui/games/sprites/sakura_street.png");
const CS_SAKURA_YUKATA: &[u8] = include_bytes!("../ui/games/sprites/sakura_yukata.png");
const CS_VOLT_BEACH: &[u8] = include_bytes!("../ui/games/sprites/volt_beach.png");
const CS_VOLT_CYBER: &[u8] = include_bytes!("../ui/games/sprites/volt_cyber.png");
const CS_VOLT_LEGEND: &[u8] = include_bytes!("../ui/games/sprites/volt_legend.png");
const CS_VOLT_STREET: &[u8] = include_bytes!("../ui/games/sprites/volt_street.png");
const CS_VOLT_YUKATA: &[u8] = include_bytes!("../ui/games/sprites/volt_yukata.png");
const BS_AIRSHIP: &[u8] = include_bytes!("../ui/games/bomber/stages/airship.jpg");
const BS_CYBER_ROOF: &[u8] = include_bytes!("../ui/games/bomber/stages/cyber_roof.jpg");
const BS_LAB: &[u8] = include_bytes!("../ui/games/bomber/stages/lab.jpg");
const BS_MILITARY: &[u8] = include_bytes!("../ui/games/bomber/stages/military.jpg");
const BS_VOLCANO: &[u8] = include_bytes!("../ui/games/bomber/stages/volcano.jpg");
const BOMBER: &str = include_str!("../ui/games/bomber/bomber.js");
const BOMBER_ATLAS: &[u8] = include_bytes!("../ui/games/bomber/bomber-atlas.png");
const BOMBER_PARTS: &[u8] = include_bytes!("../ui/games/bomber/bomber-parts.png");
const BRAWL: &str = include_str!("../ui/games/brawl/brawl.js");
const BRAWL_ATLAS: &[u8] = include_bytes!("../ui/games/brawl/brawl-atlas.png");
const SPRITE_RENJI: &[u8] = include_bytes!("../ui/games/sprites/renji.png");
const SPRITE_SAKURA: &[u8] = include_bytes!("../ui/games/sprites/sakura.png");
const SPRITE_KURO: &[u8] = include_bytes!("../ui/games/sprites/kuro.png");
const SPRITE_VOLT: &[u8] = include_bytes!("../ui/games/sprites/volt.png");
const SPRITE_ASTRELLA: &[u8] = include_bytes!("../ui/games/sprites/astrella.png");
const SPRITE_IGNIS: &[u8] = include_bytes!("../ui/games/sprites/ignis.png");
const SPRITE_CHRONO: &[u8] = include_bytes!("../ui/games/sprites/chrono.png");
const SPRITE_TAKEDA: &[u8] = include_bytes!("../ui/games/sprites/takeda.png");
const SPRITE_TAKEDA_HOLLOW: &[u8] = include_bytes!("../ui/games/sprites/takeda_hollow.png");
const SPRITE_TAKEDA_DEFEAT: &[u8] = include_bytes!("../ui/games/sprites/takeda_defeat.png");
const SPRITE_VOSS: &[u8] = include_bytes!("../ui/games/sprites/voss.png");
const SPRITE_PROJ_CORE: &[u8] = include_bytes!("../ui/games/sprites/projectiles_core.png");
const SPRITE_PROJ_VOSS: &[u8] = include_bytes!("../ui/games/sprites/voss_projectile.png");
const P_RENJI: &[u8] = include_bytes!("../ui/games/portraits/renji.png");
const P_SAKURA: &[u8] = include_bytes!("../ui/games/portraits/sakura.png");
const P_KURO: &[u8] = include_bytes!("../ui/games/portraits/kuro.png");
const P_VOLT: &[u8] = include_bytes!("../ui/games/portraits/volt.png");
const P_ASTRELLA: &[u8] = include_bytes!("../ui/games/portraits/astrella.png");
const P_IGNIS: &[u8] = include_bytes!("../ui/games/portraits/ignis.png");
const P_CHRONO: &[u8] = include_bytes!("../ui/games/portraits/chrono.png");
const P_VOSS: &[u8] = include_bytes!("../ui/games/portraits/voss.png");
const P_LANTERN: &[u8] = include_bytes!("../ui/games/portraits/lantern.png");
const P_TAKEDA: &[u8] = include_bytes!("../ui/games/portraits/takeda.png");
const P_VEX: &[u8] = include_bytes!("../ui/games/portraits/vex.png");
const P_ARCHON_CMD: &[u8] = include_bytes!("../ui/games/portraits/archon_commander.png");
const P_EXO_CAPTAIN: &[u8] = include_bytes!("../ui/games/portraits/exo_captain.png");
const P_ARCH_CANTOR: &[u8] = include_bytes!("../ui/games/portraits/arch_cantor.png");
const P_PYRO_JUGG: &[u8] = include_bytes!("../ui/games/portraits/pyro_juggernaut.png");
const P_SHADOW_CAPTAIN: &[u8] = include_bytes!("../ui/games/portraits/shadow_captain.png");
const FIGHTER: &str = include_str!("../ui/games/fighter/fighter.js");
const FT_ST_1: &[u8] = include_bytes!("../ui/games/fighter/stages/stage_cinder_ward.jpg");
const FT_ST_2: &[u8] = include_bytes!("../ui/games/fighter/stages/stage_kurogane_dojo.jpg");
const FT_ST_3: &[u8] = include_bytes!("../ui/games/fighter/stages/stage_ash_veil_roofs.jpg");
const FT_ST_4: &[u8] = include_bytes!("../ui/games/fighter/stages/stage_lantern_bunker.jpg");
const FT_ST_5: &[u8] = include_bytes!("../ui/games/fighter/stages/stage_foundry_pit.jpg");
const FT_ST_8: &[u8] = include_bytes!("../ui/games/fighter/stages/stage_dockyard.jpg");
const FT_ST_9: &[u8] = include_bytes!("../ui/games/fighter/stages/stage_transit_tunnel.jpg");
const FT_ST_10: &[u8] = include_bytes!("../ui/games/fighter/stages/stage_monorail.jpg");
const FT_ST_6: &[u8] = include_bytes!("../ui/games/fighter/stages/stage_time_scar.jpg");
const FT_ST_7: &[u8] = include_bytes!("../ui/games/fighter/stages/stage_the_loom.jpg");
const ST_CYBER_ROOF: &[u8] = include_bytes!("../ui/games/brawl/stages/cyber_roof.jpg");
const ST_AIRSHIP: &[u8] = include_bytes!("../ui/games/brawl/stages/airship.jpg");
const ST_VOLCANO: &[u8] = include_bytes!("../ui/games/brawl/stages/volcano.jpg");
const ST_LAB: &[u8] = include_bytes!("../ui/games/brawl/stages/lab.jpg");
const ST_MILITARY: &[u8] = include_bytes!("../ui/games/brawl/stages/military.jpg");
const CARDS_RULES: &str = include_str!("../ui/games/cards/rules.js");
const CARDS_SPRITES: &str = include_str!("../ui/games/cards/sprites.js");
const CARDS_TABLE: &str = include_str!("../ui/games/cards/table.js");
const CARDS_NET: &str = include_str!("../ui/games/cards/net.js");
const CARDS: &str = include_str!("../ui/games/cards/cards.js");
const CD_CARDS: &[u8] = include_bytes!("../ui/games/cards/cards.jpg");
const CD_CARD_BACK: &[u8] = include_bytes!("../ui/games/cards/card_back.jpg");
const CD_CHIPS: &[u8] = include_bytes!("../ui/games/cards/chips.jpg");
const CD_CORE_UI: &[u8] = include_bytes!("../ui/games/cards/core_ui.jpg");
const CD_PROPS: &[u8] = include_bytes!("../ui/games/cards/props.jpg");
const CD_CALLOUT: &[u8] = include_bytes!("../ui/games/cards/callout.jpg");
const CD_PORTRAITS: &[u8] = include_bytes!("../ui/games/cards/portraits.jpg");
const CD_TABLE_BASE: &[u8] = include_bytes!("../ui/games/cards/table_base.jpg");
const CD_TABLE_ASTRELLA: &[u8] = include_bytes!("../ui/games/cards/table_astrella.jpg");
const CD_TABLE_RENJI: &[u8] = include_bytes!("../ui/games/cards/table_renji.jpg");
const CD_TABLE_KURO: &[u8] = include_bytes!("../ui/games/cards/table_kuro.jpg");
const CD_IGNIS: &[u8] = include_bytes!("../ui/games/cards/ignis.jpg");
const CD_TABLE_SAKURA: &[u8] = include_bytes!("../ui/games/cards/table_sakura.jpg");
const CD_TABLE_VOLT: &[u8] = include_bytes!("../ui/games/cards/table_volt.jpg");
const CD_TABLE_CHRONO: &[u8] = include_bytes!("../ui/games/cards/table_chrono.jpg");
const BEATEMUP: &str = include_str!("../ui/games/streets/beatemup.js");
const BU_BG_1: &[u8] = include_bytes!("../ui/games/streets/assets/backgrounds/stage1_rooftop_bg.jpg");
const BU_BG_S1_CINDER: &[u8] = include_bytes!("../ui/games/streets/assets/backgrounds/s1_cinder_ward_25d.jpg");
const BU_BG_S1_TUNNEL: &[u8] = include_bytes!("../ui/games/streets/assets/backgrounds/s1_transit_tunnel_25d.jpg");
const BU_BG_S1_ROOFTOPS: &[u8] = include_bytes!("../ui/games/streets/assets/backgrounds/s1_rooftops_25d.jpg");
const BU_BG_S1_TEMPLE: &[u8] = include_bytes!("../ui/games/streets/assets/backgrounds/s1_temple_25d.jpg");
const BU_BG_S1_DOCK: &[u8] = include_bytes!("../ui/games/streets/assets/backgrounds/s1_dockyard_25d.jpg");
const BU_BG_S1_FOUNDRY: &[u8] = include_bytes!("../ui/games/streets/assets/backgrounds/s1_foundry_25d.jpg");
const BU_BG_S1_MONORAIL: &[u8] = include_bytes!("../ui/games/streets/assets/backgrounds/s1_monorail_25d.jpg");
const BU_BG_S1_TIMESCAR: &[u8] = include_bytes!("../ui/games/streets/assets/backgrounds/s1_time_scar_25d.jpg");
const BU_BG_S1_VAULT: &[u8] = include_bytes!("../ui/games/streets/assets/backgrounds/s1_vault_25d.jpg");
const BU_BG_S1_LOOM: &[u8] = include_bytes!("../ui/games/streets/assets/backgrounds/s1_loom_25d.jpg");
const BU_FL_1: &[u8] = include_bytes!("../ui/games/streets/assets/backgrounds/stage1_rooftop_floor.jpg");
const BU_BG_2: &[u8] = include_bytes!("../ui/games/streets/assets/backgrounds/stage2_volcano_bg.jpg");
const BU_FL_2: &[u8] = include_bytes!("../ui/games/streets/assets/backgrounds/stage2_volcano_floor.jpg");
const BU_BG_3: &[u8] = include_bytes!("../ui/games/streets/assets/backgrounds/stage3_military_bg.jpg");
const BU_FL_3: &[u8] = include_bytes!("../ui/games/streets/assets/backgrounds/stage3_military_floor.jpg");
const BU_BG_4: &[u8] = include_bytes!("../ui/games/streets/assets/backgrounds/stage4_lab_bg.jpg");
const BU_FL_4: &[u8] = include_bytes!("../ui/games/streets/assets/backgrounds/stage4_lab_floor.jpg");
const BU_PR_1: &[u8] = include_bytes!("../ui/games/streets/assets/props/stage1_rooftop_props.png");
const BU_PR_S1_CINDER: &[u8] = include_bytes!("../ui/games/streets/assets/props/s1_props_cinder.png");
const BU_PR_S1_SHRINE: &[u8] = include_bytes!("../ui/games/streets/assets/props/s1_props_shrine.png");
const BU_PR_S1_FOUNDRY: &[u8] = include_bytes!("../ui/games/streets/assets/props/s1_props_foundry.png");
const BU_PR_S1_MONORAIL: &[u8] = include_bytes!("../ui/games/streets/assets/props/s1_props_monorail.png");
const BU_PR_S1_LOOM: &[u8] = include_bytes!("../ui/games/streets/assets/props/s1_props_loom.png");
const BU_PR_2: &[u8] = include_bytes!("../ui/games/streets/assets/props/stage2_volcano_props.png");
const BU_PR_3: &[u8] = include_bytes!("../ui/games/streets/assets/props/stage3_military_props.png");
const BU_PR_4: &[u8] = include_bytes!("../ui/games/streets/assets/props/stage4_lab_props.png");
const BU_PICKUPS: &[u8] = include_bytes!("../ui/games/streets/assets/props/pickups.png");
const BU_EN_1A: &[u8] = include_bytes!("../ui/games/streets/assets/enemies/stage1_thug.png");
const BU_EN_S1_HOLLOW: &[u8] = include_bytes!("../ui/games/streets/assets/enemies/s1_hollow.png");
const BU_EN_S1_TROOPER: &[u8] = include_bytes!("../ui/games/streets/assets/enemies/s1_trooper.png");
const BU_EN_S1_SHINOBI: &[u8] = include_bytes!("../ui/games/streets/assets/enemies/s1_shinobi.png");
const BU_EN_S1_BOSS_BRUISER: &[u8] = include_bytes!("../ui/games/streets/assets/enemies/s1_boss_bruiser.png");
const BU_EN_S1_BOSS_SHINOBI: &[u8] = include_bytes!("../ui/games/streets/assets/enemies/s1_boss_shinobi.png");
const BU_EN_S1_BOSS_CHOIR: &[u8] = include_bytes!("../ui/games/streets/assets/enemies/s1_boss_choir.png");
const BU_EN_S1_BOSS_PYRO: &[u8] = include_bytes!("../ui/games/streets/assets/enemies/s1_boss_pyro.png");
const BU_EN_S1_CHOIR: &[u8] = include_bytes!("../ui/games/streets/assets/enemies/s1_choir.png");
const BU_EN_S1_BRUISER: &[u8] = include_bytes!("../ui/games/streets/assets/enemies/s1_bruiser.png");
const BU_EN_S1_VEX: &[u8] = include_bytes!("../ui/games/streets/assets/enemies/s1_boss_vex.png");
const BU_EN_S1_TAKEDA: &[u8] = include_bytes!("../ui/games/streets/assets/enemies/s1_boss_takeda.png");
const BU_EN_1B: &[u8] = include_bytes!("../ui/games/streets/assets/enemies/stage1_sprinter.png");
const BU_EN_1C: &[u8] = include_bytes!("../ui/games/streets/assets/enemies/stage1_boss_enforcer.png");
const BU_EN_2A: &[u8] = include_bytes!("../ui/games/streets/assets/enemies/stage2_magma_trooper.png");
const BU_EN_2B: &[u8] = include_bytes!("../ui/games/streets/assets/enemies/stage2_magma_hound.png");
const BU_EN_2C: &[u8] = include_bytes!("../ui/games/streets/assets/enemies/stage2_boss_golem.png");
const BU_EN_3A: &[u8] = include_bytes!("../ui/games/streets/assets/enemies/stage3_riot_trooper.png");
const BU_EN_3B: &[u8] = include_bytes!("../ui/games/streets/assets/enemies/stage3_commando.png");
const BU_EN_3C: &[u8] = include_bytes!("../ui/games/streets/assets/enemies/stage3_boss_commander.png");
const BU_EN_4A: &[u8] = include_bytes!("../ui/games/streets/assets/enemies/stage4_hazmat.png");
const BU_EN_4B: &[u8] = include_bytes!("../ui/games/streets/assets/enemies/stage4_mutant.png");
const BU_EN_4C: &[u8] = include_bytes!("../ui/games/streets/assets/enemies/stage4_boss_dr_apex.png");
/// Serves a built-in music file with byte-range support. WebKitGTK/GStreamer can only seek (and so
/// loop) a track when the server answers `Range` requests; without it the music plays once and stops.
fn bgm_response(headers: &axum::http::HeaderMap, data: &'static [u8]) -> Response {
    let total = data.len();
    let range = headers
        .get(header::RANGE)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("bytes="))
        .and_then(|v| v.split(',').next())
        .and_then(|v| {
            let (a, b) = v.split_once('-')?;
            if a.is_empty() {
                // "-N": the last N bytes
                let n: usize = b.parse().ok()?;
                Some((total.saturating_sub(n), total.saturating_sub(1)))
            } else {
                let start: usize = a.parse().ok()?;
                let end: usize = if b.is_empty() { total.saturating_sub(1) } else { b.parse().ok()? };
                Some((start, end.min(total.saturating_sub(1))))
            }
        });
    let mut res = match range {
        Some((start, end)) if start <= end && end < total => {
            let mut r = Response::new(Body::from(&data[start..=end]));
            *r.status_mut() = StatusCode::PARTIAL_CONTENT;
            if let Ok(v) = HeaderValue::from_str(&format!("bytes {start}-{end}/{total}")) {
                r.headers_mut().insert(header::CONTENT_RANGE, v);
            }
            r
        }
        Some(_) => {
            let mut r = Response::new(Body::empty());
            *r.status_mut() = StatusCode::RANGE_NOT_SATISFIABLE;
            if let Ok(v) = HeaderValue::from_str(&format!("bytes */{total}")) {
                r.headers_mut().insert(header::CONTENT_RANGE, v);
            }
            return r;
        }
        None => Response::new(Body::from(data)),
    };
    res.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_static("audio/mpeg"));
    res.headers_mut().insert(header::ACCEPT_RANGES, HeaderValue::from_static("bytes"));
    res
}

const BGM_LOBBY: &[u8] = include_bytes!("../ui/games/bgm/bgm_lobby.mp3");
const BGM_LOBBY_STREETS: &[u8] = include_bytes!("../ui/games/bgm/bgm_lobby_streets.mp3");
const BGM_LOBBY_FIGHTER: &[u8] = include_bytes!("../ui/games/bgm/bgm_lobby_fighter.mp3");
const BGM_LOBBY_BRAWL: &[u8] = include_bytes!("../ui/games/bgm/bgm_lobby_brawl.mp3");
const BGM_LOBBY_BOMBER: &[u8] = include_bytes!("../ui/games/bgm/bgm_lobby_bomber.mp3");
const BGM_CINDER: &[u8] = include_bytes!("../ui/games/bgm/bgm_cinder.mp3");
const BGM_SHRINE: &[u8] = include_bytes!("../ui/games/bgm/bgm_shrine.mp3");
const BGM_FOUNDRY: &[u8] = include_bytes!("../ui/games/bgm/bgm_foundry.mp3");
const BGM_TIMESCAR: &[u8] = include_bytes!("../ui/games/bgm/bgm_timescar.mp3");
const BGM_BOSS: &[u8] = include_bytes!("../ui/games/bgm/bgm_boss.mp3");
const BGM_VOSS: &[u8] = include_bytes!("../ui/games/bgm/bgm_voss.mp3");
const BGM_ARENA: &[u8] = include_bytes!("../ui/games/bgm/bgm_arena.mp3");
const BGM_BOMBER: &[u8] = include_bytes!("../ui/games/bgm/bgm_bomber.mp3");
const BGM_CARDS: &[u8] = include_bytes!("../ui/games/bgm/bgm_cards.mp3");
const BGM_SELECT: &[u8] = include_bytes!("../ui/games/bgm/bgm_select.mp3");
const BGM_VAULT: &[u8] = include_bytes!("../ui/games/bgm/bgm_vault.mp3");
const BGM_VICTORY: &[u8] = include_bytes!("../ui/games/bgm/bgm_victory.mp3");
const COS_VFX_CLASSIC: &[u8] = include_bytes!("../ui/games/cosmetics/vfx_classic.png");
const COS_VFX_SAKURA: &[u8] = include_bytes!("../ui/games/cosmetics/vfx_sakura.png");
const COS_VFX_LIGHTNING: &[u8] = include_bytes!("../ui/games/cosmetics/vfx_lightning.png");
const COS_VFX_GLITCH: &[u8] = include_bytes!("../ui/games/cosmetics/vfx_glitch.png");
const COS_VFX_SOLAR: &[u8] = include_bytes!("../ui/games/cosmetics/vfx_solar.png");
const COS_VFX_STARFALL: &[u8] = include_bytes!("../ui/games/cosmetics/vfx_starfall.png");
const COS_VFX_VOID: &[u8] = include_bytes!("../ui/games/cosmetics/vfx_void.png");
const COS_FRAME_EMBER: &[u8] = include_bytes!("../ui/games/cosmetics/frame_ember.png");
const COS_FRAME_SAKURA: &[u8] = include_bytes!("../ui/games/cosmetics/frame_sakura.png");
const COS_FRAME_CYBER: &[u8] = include_bytes!("../ui/games/cosmetics/frame_cyber.png");
const COS_FRAME_CHRONO: &[u8] = include_bytes!("../ui/games/cosmetics/frame_chrono.png");
const COS_FRAME_ASTRAL: &[u8] = include_bytes!("../ui/games/cosmetics/frame_astral.png");
const COS_FRAME_SOVEREIGN: &[u8] = include_bytes!("../ui/games/cosmetics/frame_sovereign.png");
const COS_FRAME_VELVET: &[u8] = include_bytes!("../ui/games/cosmetics/frame_velvet.png");
const COS_FRAME_ACE: &[u8] = include_bytes!("../ui/games/cosmetics/frame_ace.png");
const COS_FRAME_CHIP: &[u8] = include_bytes!("../ui/games/cosmetics/frame_chip.png");
const COS_FRAME_ROYAL: &[u8] = include_bytes!("../ui/games/cosmetics/frame_royal.png");
const COS_DISC_ARCADE: &[u8] = include_bytes!("../ui/games/cosmetics/disc_arcade.png");
const COS_DISC_CYBER: &[u8] = include_bytes!("../ui/games/cosmetics/disc_cyber.png");
const COS_DISC_SAKURA: &[u8] = include_bytes!("../ui/games/cosmetics/disc_sakura.png");
const COS_DISC_FOUNDRY: &[u8] = include_bytes!("../ui/games/cosmetics/disc_foundry.png");
const COS_DISC_CHRONO: &[u8] = include_bytes!("../ui/games/cosmetics/disc_chrono.png");
const COS_DISC_VAULT: &[u8] = include_bytes!("../ui/games/cosmetics/disc_vault.png");
const COS_DISC_BOSS: &[u8] = include_bytes!("../ui/games/cosmetics/disc_boss.png");
const COS_DISC_VOSS: &[u8] = include_bytes!("../ui/games/cosmetics/disc_voss.png");

/// Only this page's own code runs, it only talks to its own plug-in, and only Lodestone may frame it.
const CSP: &str = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' https: data: blob:; media-src 'self' blob:; frame-src https://www.youtube-nocookie.com https://www.youtube.com; base-uri 'none'; form-action 'none'; frame-ancestors tauri://localhost http://tauri.localhost";

pub fn router(app: Shared) -> Router {
    let api = Router::new()
        .route("/api/state", get(state))
        .route("/api/join", post(join))
        .route("/api/setup", post(setup))
        .route("/api/communities", post(create_community))
        .route("/api/channels", post(create_channel))
        .route("/api/invites", post(create_invite))
        .route("/api/messages", get(messages))
        .route("/api/send", post(send))
        .route("/api/edit", post(edit_msg))
        .route("/api/post-meta", post(post_meta))
        .route("/api/delete", post(delete_msg))
        .route("/api/react", post(react))
        .route("/api/status", post(set_status))
        .route("/api/pad", get(pads))
        .route("/api/store", get(store_get).post(store_set))
        .route("/api/devices", get(devices))
        .route("/api/devices/remove", post(remove_device))
        .route("/api/pair/start", post(pair_start))
        .route("/api/pair/decide", post(pair_decide))
        .route("/api/pair/claim", post(pair_claim))
        .route("/api/pair/check", post(pair_check))
        .route("/api/pair/offer", post(pair_offer))
        .route("/api/pair/offer-check", post(pair_offer_check))
        .route("/api/profiles", get(profiles))
        .route("/api/profile", post(set_profile).layer(axum::extract::DefaultBodyLimit::max(1024 * 1024)))
        .route("/api/avatar", get(avatar))
        .route("/api/prefs", get(get_prefs).post(set_prefs))
        .route("/api/prefs/ui", post(set_ui_prefs))
        .route("/api/activity/game", post(set_game_activity))
        .route("/api/prefs/notifications", post(set_notify_prefs))
        .route("/api/prefs/notifications/test", post(test_notify))
        .route("/api/news", get(news))
        .route("/api/news/channel", post(set_news_channel))
        .route("/api/upload", post(upload).layer(axum::extract::DefaultBodyLimit::max(16 * 1024 * 1024)))
        .route("/api/file", get(open_file))
        .route("/api/friends", get(friends))
        .route("/api/invite-friend", post(invite_friend))
        .route("/api/open-chat", post(open_chat))
        .route("/api/open-spotify", post(open_spotify))
        .route("/api/mentions", get(get_mentions))
        .route("/api/mentions/clear", post(clear_mentions))
        .route("/api/typing", post(typing))
        .route("/api/events", get(events))
        .route("/api/manage", post(manage))
        .route("/api/icon", get(icon).post(set_icon))
        .route("/api/banner", get(banner).post(set_banner).layer(axum::extract::DefaultBodyLimit::max(1024 * 1024)))
        .route("/api/probe", post(probe))
        .route("/api/local-server", post(local_server))
        .route("/api/identity", get(identity_info))
        .route("/api/identity/create", post(identity_create))
        .route("/api/identity/restore", post(identity_restore))
        .route("/api/identity/phrase", get(identity_phrase))
        .route("/api/identity/recovery", get(identity_recovery))
        .route("/api/identity/accept", post(identity_accept))
        .route("/api/server/remove", post(server_remove))
        .route("/api/reconnect", post(reconnect_with_code))
        .route("/api/reconnect/issue", post(reconnect_issue))
        .route("/api/wipe", post(wipe_all))
        .route("/api/recover", post(recover))
        .route("/api/qr", get(qr))
        .route("/api/voice", get(voice_status))
        .route("/api/voice/join", post(voice_join))
        .route("/api/voice/leave", post(voice_leave))
        .route("/api/voice/state", post(voice_state))
        .route("/api/voice/devices", get(voice_devices))
        .route("/api/voice/settings", post(voice_settings))
        .route("/api/voice/chime", get(voice_chime_preview))
        .route(
            "/api/voice/chime/custom",
            post(voice_chime_upload)
                .delete(voice_chime_delete)
                .layer(axum::extract::DefaultBodyLimit::max(lodestone_beacon_media::chimes::MAX_WAV_BYTES)),
        )
        .route("/api/voice/test", post(voice_test))
        .route("/api/voice/ptt", post(voice_ptt))
        .route("/api/voice/share", post(voice_share))
        .route("/api/voice/screens", get(voice_screens))
        .route("/api/voice/user-volume", post(voice_user_volume))
        .route("/api/voice/watch", post(voice_watch))
        .route("/api/voice/stream-mute", post(voice_stream_mute))
        .route("/api/voice/picture", get(voice_picture))
        .route("/api/voice/camera", post(voice_camera))
        .route("/api/voice/see-cameras", post(voice_see_cameras))
        .route("/api/voice/cameras", get(voice_cameras))
        .route("/api/voice/app", post(voice_app))
        .route("/api/jellyfin/config", get(jellyfin_config).delete(jellyfin_logout))
        .route("/api/jellyfin/login", post(jellyfin_login))
        .route("/api/jellyfin/views", get(jellyfin_views))
        .route("/api/jellyfin/items", get(jellyfin_items))
        .route("/api/jellyfin/image", get(jellyfin_image))
        .route("/api/jellyfin/stream", get(jellyfin_stream))
        .route("/api/jellyfin/subtitles", get(jellyfin_subtitles))
        .route("/api/youtube/config", get(youtube_config).delete(youtube_logout))
        .route("/api/youtube/login", post(youtube_login))
        .route("/api/youtube/search", get(youtube_search))
        .route("/api/youtube/stream", get(youtube_stream))
        .route("/api/emu/library", get(emu_library))
        .route("/api/emu/launch", post(emu_launch))
        .route("/api/giphy/search", get(giphy_search))
        .route("/api/giphy/send", post(giphy_send))
        .route("/api/server/giphy", get(server_giphy_get).post(server_giphy_set))
        .route_layer(middleware::from_fn_with_state(app.clone(), guard));
    Router::new()
        .route("/", get(|| async { page(INDEX, "text/html; charset=utf-8") }))
        .route("/app.js", get(|| async { page(SCRIPT, "text/javascript; charset=utf-8") }))
        .route("/layouts.js", get(|| async { page(LAYOUTS, "text/javascript; charset=utf-8") }))
        .route("/style.css", get(|| async { page(STYLE, "text/css; charset=utf-8") }))
        .route("/emoji.js", get(|| async { page(EMOJI, "text/javascript; charset=utf-8") }))
        .route("/sfx.js", get(|| async { page(SFX, "text/javascript; charset=utf-8") }))
        .route("/input.js", get(|| async { page(INPUT, "text/javascript; charset=utf-8") }))
        .route("/cosmetics.js", get(|| async { page(COSMETICS, "text/javascript; charset=utf-8") }))
        .route("/lobby.js", get(|| async { page(GAME_LOBBY, "text/javascript; charset=utf-8") }))
        .route("/logos/bombers.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], LOGO_BOMBERS) }))
        .route("/logos/brawl.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], LOGO_BRAWL) }))
        .route("/logos/fighter.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], LOGO_FIGHTER) }))
        .route("/logos/streets.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], LOGO_STREETS) }))
        .route("/logos/cards.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], LOGO_CARDS) }))
        .route("/logos/lobby.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], LOGO_LOBBY) }))
        .route("/hub.js", get(|| async { page(GAME_HUB, "text/javascript; charset=utf-8") }))
        .route("/menu/menu_bomber_bg.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], MN_MENU_BOMBER_BG) }))
        .route("/menu/menu_brawl_bg.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], MN_MENU_BRAWL_BG) }))
        .route("/menu/menu_streets_bg.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], MN_MENU_STREETS_BG) }))
        .route("/menu/ui_bomber_hud.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], MN_UI_BOMBER_HUD) }))
        .route("/menu/ui_brawl_hud.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], MN_UI_BRAWL_HUD) }))
        .route("/menu/ui_hud_kit.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], MN_UI_HUD_KIT) }))
        .route("/menu/ui_menu_kit.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], MN_UI_MENU_KIT) }))
        .route("/menu/ui_selectors_kit.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], MN_UI_SELECTORS_KIT) }))
        .route("/menu/ui_shop_bg.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], MN_UI_SHOP_BG) }))
        .route("/menu/kit/arrow_left.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_ARROW_LEFT) }))
        .route("/menu/kit/arrow_right.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_ARROW_RIGHT) }))
        .route("/menu/kit/btn_cyan.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_BTN_CYAN) }))
        .route("/menu/kit/btn_grey.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_BTN_GREY) }))
        .route("/menu/kit/btn_red.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_BTN_RED) }))
        .route("/menu/kit/go_arrow.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_GO_ARROW) }))
        .route("/menu/kit/header.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_HEADER) }))
        .route("/menu/kit/hud_boss_empty.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_HUD_BOSS_EMPTY) }))
        .route("/menu/kit/hud_player_empty.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_HUD_PLAYER_EMPTY) }))
        .route("/menu/kit/icon_gear.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_ICON_GEAR) }))
        .route("/menu/kit/icon_mute.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_ICON_MUTE) }))
        .route("/menu/kit/icon_pad.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_ICON_PAD) }))
        .route("/menu/kit/icon_pause.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_ICON_PAUSE) }))
        .route("/menu/kit/icon_sound.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_ICON_SOUND) }))
        .route("/menu/kit/icon_trophy.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_ICON_TROPHY) }))
        .route("/menu/kit/sel_cyan.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_SEL_CYAN) }))
        .route("/bombs/beacon.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BOMB_BEACON) }))
        .route("/bombs/cyber.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BOMB_CYBER) }))
        .route("/bombs/sakura.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BOMB_SAKURA) }))
        .route("/bombs/magma.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BOMB_MAGMA) }))
        .route("/bombs/void.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BOMB_VOID) }))
        .route("/bombs/kunai.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BOMB_KUNAI) }))
        .route("/bombs/chrono_bomb.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BOMB_CHRONO) }))
        .route("/bombs/storm_bomb.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BOMB_STORM) }))
        .route("/bombs/voss_bomb.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BOMB_VOSS) }))
        .route("/bombs/crown_bomb.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BOMB_CROWN) }))
        .route("/menu/kit/pu_bomb.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_PU_BOMB) }))
        .route("/menu/kit/pu_fire.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_PU_FIRE) }))
        .route("/menu/kit/pu_boots.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_PU_BOOTS) }))
        .route("/menu/kit/pu_glove.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_PU_GLOVE) }))
        .route("/menu/kit/pu_remote.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_PU_REMOTE) }))
        .route("/menu/kit/pu_shield.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_PU_SHIELD) }))
        .route("/menu/kit/pu_chain.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_PU_CHAIN) }))
        .route("/menu/kit/pu_skull.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_PU_SKULL) }))
        .route("/menu/kit/star.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_STAR) }))
        .route("/menu/kit/warn.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], KIT_WARN) }))
        .route("/sprites/astrella_beach.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_ASTRELLA_BEACH) }))
        .route("/sprites/astrella_cyber.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_ASTRELLA_CYBER) }))
        .route("/sprites/astrella_legend.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_ASTRELLA_LEGEND) }))
        .route("/sprites/astrella_street.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_ASTRELLA_STREET) }))
        .route("/sprites/astrella_yukata.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_ASTRELLA_YUKATA) }))
        .route("/sprites/chrono_beach.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_CHRONO_BEACH) }))
        .route("/sprites/chrono_cyber.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_CHRONO_CYBER) }))
        .route("/sprites/chrono_legend.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_CHRONO_LEGEND) }))
        .route("/sprites/chrono_street.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_CHRONO_STREET) }))
        .route("/sprites/chrono_yukata.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_CHRONO_YUKATA) }))
        .route("/sprites/ignis_beach.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_IGNIS_BEACH) }))
        .route("/sprites/ignis_cyber.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_IGNIS_CYBER) }))
        .route("/sprites/ignis_legend.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_IGNIS_LEGEND) }))
        .route("/sprites/ignis_street.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_IGNIS_STREET) }))
        .route("/sprites/ignis_yukata.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_IGNIS_YUKATA) }))
        .route("/sprites/kuro_beach.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_KURO_BEACH) }))
        .route("/sprites/kuro_cyber.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_KURO_CYBER) }))
        .route("/sprites/kuro_legend.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_KURO_LEGEND) }))
        .route("/sprites/kuro_street.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_KURO_STREET) }))
        .route("/sprites/kuro_yukata.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_KURO_YUKATA) }))
        .route("/sprites/renji_beach.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_RENJI_BEACH) }))
        .route("/sprites/renji_cyber.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_RENJI_CYBER) }))
        .route("/sprites/renji_legend.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_RENJI_LEGEND) }))
        .route("/sprites/renji_street.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_RENJI_STREET) }))
        .route("/sprites/renji_yukata.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_RENJI_YUKATA) }))
        .route("/sprites/sakura_beach.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_SAKURA_BEACH) }))
        .route("/sprites/sakura_cyber.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_SAKURA_CYBER) }))
        .route("/sprites/sakura_legend.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_SAKURA_LEGEND) }))
        .route("/sprites/sakura_street.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_SAKURA_STREET) }))
        .route("/sprites/sakura_yukata.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_SAKURA_YUKATA) }))
        .route("/sprites/volt_beach.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_VOLT_BEACH) }))
        .route("/sprites/volt_cyber.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_VOLT_CYBER) }))
        .route("/sprites/volt_legend.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_VOLT_LEGEND) }))
        .route("/sprites/volt_street.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_VOLT_STREET) }))
        .route("/sprites/volt_yukata.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], CS_VOLT_YUKATA) }))
        .route("/bomber_stages/airship.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], BS_AIRSHIP) }))
        .route("/bomber_stages/cyber_roof.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], BS_CYBER_ROOF) }))
        .route("/bomber_stages/lab.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], BS_LAB) }))
        .route("/bomber_stages/military.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], BS_MILITARY) }))
        .route("/bomber_stages/volcano.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], BS_VOLCANO) }))
        .route("/bomber.js", get(|| async { page(BOMBER, "text/javascript; charset=utf-8") }))
        .route("/bomber-atlas.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BOMBER_ATLAS) }))
        .route("/bomber-parts.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BOMBER_PARTS) }))
        .route("/brawl.js", get(|| async { page(BRAWL, "text/javascript; charset=utf-8") }))
        .route("/brawl-atlas.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BRAWL_ATLAS) }))
        .route("/sprites/renji.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], SPRITE_RENJI) }))
        .route("/sprites/sakura.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], SPRITE_SAKURA) }))
        .route("/sprites/kuro.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], SPRITE_KURO) }))
        .route("/sprites/volt.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], SPRITE_VOLT) }))
        .route("/sprites/astrella.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], SPRITE_ASTRELLA) }))
        .route("/sprites/ignis.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], SPRITE_IGNIS) }))
        .route("/sprites/chrono.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], SPRITE_CHRONO) }))
        .route("/sprites/takeda.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], SPRITE_TAKEDA) }))
        .route("/sprites/takeda_hollow.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], SPRITE_TAKEDA_HOLLOW) }))
        .route("/sprites/takeda_defeat.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], SPRITE_TAKEDA_DEFEAT) }))
        .route("/sprites/voss.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], SPRITE_VOSS) }))
        .route("/sprites/projectiles_core.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], SPRITE_PROJ_CORE) }))
        .route("/sprites/voss_projectile.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], SPRITE_PROJ_VOSS) }))
        .route("/portraits/renji.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], P_RENJI) }))
        .route("/portraits/sakura.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], P_SAKURA) }))
        .route("/portraits/kuro.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], P_KURO) }))
        .route("/portraits/volt.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], P_VOLT) }))
        .route("/bgm/bgm_lobby.mp3", get(|h: axum::http::HeaderMap| async move { bgm_response(&h, BGM_LOBBY) }))
        .route("/bgm/bgm_lobby_streets.mp3", get(|h: axum::http::HeaderMap| async move { bgm_response(&h, BGM_LOBBY_STREETS) }))
        .route("/bgm/bgm_lobby_fighter.mp3", get(|h: axum::http::HeaderMap| async move { bgm_response(&h, BGM_LOBBY_FIGHTER) }))
        .route("/bgm/bgm_lobby_brawl.mp3", get(|h: axum::http::HeaderMap| async move { bgm_response(&h, BGM_LOBBY_BRAWL) }))
        .route("/bgm/bgm_lobby_bomber.mp3", get(|h: axum::http::HeaderMap| async move { bgm_response(&h, BGM_LOBBY_BOMBER) }))
        .route("/bgm/bgm_cinder.mp3", get(|h: axum::http::HeaderMap| async move { bgm_response(&h, BGM_CINDER) }))
        .route("/bgm/bgm_shrine.mp3", get(|h: axum::http::HeaderMap| async move { bgm_response(&h, BGM_SHRINE) }))
        .route("/bgm/bgm_foundry.mp3", get(|h: axum::http::HeaderMap| async move { bgm_response(&h, BGM_FOUNDRY) }))
        .route("/bgm/bgm_timescar.mp3", get(|h: axum::http::HeaderMap| async move { bgm_response(&h, BGM_TIMESCAR) }))
        .route("/bgm/bgm_boss.mp3", get(|h: axum::http::HeaderMap| async move { bgm_response(&h, BGM_BOSS) }))
        .route("/bgm/bgm_voss.mp3", get(|h: axum::http::HeaderMap| async move { bgm_response(&h, BGM_VOSS) }))
        .route("/bgm/bgm_arena.mp3", get(|h: axum::http::HeaderMap| async move { bgm_response(&h, BGM_ARENA) }))
        .route("/bgm/bgm_bomber.mp3", get(|h: axum::http::HeaderMap| async move { bgm_response(&h, BGM_BOMBER) }))
        .route("/bgm/bgm_cards.mp3", get(|h: axum::http::HeaderMap| async move { bgm_response(&h, BGM_CARDS) }))
        .route("/bgm/bgm_select.mp3", get(|h: axum::http::HeaderMap| async move { bgm_response(&h, BGM_SELECT) }))
        .route("/bgm/bgm_vault.mp3", get(|h: axum::http::HeaderMap| async move { bgm_response(&h, BGM_VAULT) }))
        .route("/bgm/bgm_victory.mp3", get(|h: axum::http::HeaderMap| async move { bgm_response(&h, BGM_VICTORY) }))
        .route("/cosmetics/vfx_classic.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], COS_VFX_CLASSIC) }))
        .route("/cosmetics/vfx_sakura.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], COS_VFX_SAKURA) }))
        .route("/cosmetics/vfx_lightning.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], COS_VFX_LIGHTNING) }))
        .route("/cosmetics/vfx_glitch.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], COS_VFX_GLITCH) }))
        .route("/cosmetics/vfx_solar.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], COS_VFX_SOLAR) }))
        .route("/cosmetics/vfx_starfall.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], COS_VFX_STARFALL) }))
        .route("/cosmetics/vfx_void.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], COS_VFX_VOID) }))
        .route("/cosmetics/frame_ember.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], COS_FRAME_EMBER) }))
        .route("/cosmetics/frame_sakura.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], COS_FRAME_SAKURA) }))
        .route("/cosmetics/frame_cyber.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], COS_FRAME_CYBER) }))
        .route("/cosmetics/frame_chrono.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], COS_FRAME_CHRONO) }))
        .route("/cosmetics/frame_astral.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], COS_FRAME_ASTRAL) }))
        .route("/cosmetics/frame_sovereign.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], COS_FRAME_SOVEREIGN) }))
        .route("/cosmetics/frame_velvet.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], COS_FRAME_VELVET) }))
        .route("/cosmetics/frame_ace.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], COS_FRAME_ACE) }))
        .route("/cosmetics/frame_chip.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], COS_FRAME_CHIP) }))
        .route("/cosmetics/frame_royal.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], COS_FRAME_ROYAL) }))
        .route("/cosmetics/disc_arcade.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], COS_DISC_ARCADE) }))
        .route("/cosmetics/disc_cyber.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], COS_DISC_CYBER) }))
        .route("/cosmetics/disc_sakura.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], COS_DISC_SAKURA) }))
        .route("/cosmetics/disc_foundry.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], COS_DISC_FOUNDRY) }))
        .route("/cosmetics/disc_chrono.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], COS_DISC_CHRONO) }))
        .route("/cosmetics/disc_vault.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], COS_DISC_VAULT) }))
        .route("/cosmetics/disc_boss.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], COS_DISC_BOSS) }))
        .route("/cosmetics/disc_voss.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], COS_DISC_VOSS) }))
        .route("/portraits/astrella.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], P_ASTRELLA) }))
        .route("/portraits/ignis.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], P_IGNIS) }))
        .route("/portraits/chrono.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], P_CHRONO) }))
        .route("/portraits/voss.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], P_VOSS) }))
        .route("/portraits/lantern.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], P_LANTERN) }))
        .route("/portraits/takeda.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], P_TAKEDA) }))
        .route("/portraits/vex.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], P_VEX) }))
        .route("/portraits/archon_commander.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], P_ARCHON_CMD) }))
        .route("/portraits/exo_captain.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], P_EXO_CAPTAIN) }))
        .route("/portraits/arch_cantor.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], P_ARCH_CANTOR) }))
        .route("/portraits/pyro_juggernaut.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], P_PYRO_JUGG) }))
        .route("/portraits/shadow_captain.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], P_SHADOW_CAPTAIN) }))
        .route("/fighter.js", get(|| async { page(FIGHTER, "text/javascript; charset=utf-8") }))
        .route("/fighter/stages/stage_cinder_ward.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], FT_ST_1) }))
        .route("/fighter/stages/stage_kurogane_dojo.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], FT_ST_2) }))
        .route("/fighter/stages/stage_ash_veil_roofs.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], FT_ST_3) }))
        .route("/fighter/stages/stage_lantern_bunker.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], FT_ST_4) }))
        .route("/fighter/stages/stage_foundry_pit.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], FT_ST_5) }))
        .route("/fighter/stages/stage_dockyard.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], FT_ST_8) }))
        .route("/fighter/stages/stage_transit_tunnel.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], FT_ST_9) }))
        .route("/fighter/stages/stage_monorail.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], FT_ST_10) }))
        .route("/fighter/stages/stage_time_scar.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], FT_ST_6) }))
        .route("/fighter/stages/stage_the_loom.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], FT_ST_7) }))
        .route("/stages/cyber_roof.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], ST_CYBER_ROOF) }))
        .route("/stages/airship.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], ST_AIRSHIP) }))
        .route("/stages/volcano.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], ST_VOLCANO) }))
        .route("/stages/lab.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], ST_LAB) }))
        .route("/stages/military.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], ST_MILITARY) }))
        .route("/beatemup.js", get(|| async { page(BEATEMUP, "text/javascript; charset=utf-8") }))
        .route("/cards/rules.js", get(|| async { page(CARDS_RULES, "text/javascript; charset=utf-8") }))
        .route("/cards/sprites.js", get(|| async { page(CARDS_SPRITES, "text/javascript; charset=utf-8") }))
        .route("/cards/table.js", get(|| async { page(CARDS_TABLE, "text/javascript; charset=utf-8") }))
        .route("/cards/net.js", get(|| async { page(CARDS_NET, "text/javascript; charset=utf-8") }))
        .route("/cards/cards.js", get(|| async { page(CARDS, "text/javascript; charset=utf-8") }))
        .route("/cards/cards.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], CD_CARDS) }))
        .route("/cards/card_back.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], CD_CARD_BACK) }))
        .route("/cards/chips.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], CD_CHIPS) }))
        .route("/cards/core_ui.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], CD_CORE_UI) }))
        .route("/cards/props.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], CD_PROPS) }))
        .route("/cards/callout.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], CD_CALLOUT) }))
        .route("/cards/portraits.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], CD_PORTRAITS) }))
        .route("/cards/table_base.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], CD_TABLE_BASE) }))
        .route("/cards/table_astrella.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], CD_TABLE_ASTRELLA) }))
        .route("/cards/table_renji.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], CD_TABLE_RENJI) }))
        .route("/cards/table_kuro.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], CD_TABLE_KURO) }))
        .route("/cards/ignis.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], CD_IGNIS) }))
        .route("/cards/table_sakura.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], CD_TABLE_SAKURA) }))
        .route("/cards/table_volt.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], CD_TABLE_VOLT) }))
        .route("/cards/table_chrono.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], CD_TABLE_CHRONO) }))
        .route("/beatemup/backgrounds/stage1_rooftop_bg.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], BU_BG_1) }))
        .route("/beatemup/backgrounds/s1_cinder_ward_25d.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], BU_BG_S1_CINDER) }))
        .route("/beatemup/backgrounds/s1_transit_tunnel_25d.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], BU_BG_S1_TUNNEL) }))
        .route("/beatemup/backgrounds/s1_rooftops_25d.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], BU_BG_S1_ROOFTOPS) }))
        .route("/beatemup/backgrounds/s1_temple_25d.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], BU_BG_S1_TEMPLE) }))
        .route("/beatemup/backgrounds/s1_dockyard_25d.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], BU_BG_S1_DOCK) }))
        .route("/beatemup/backgrounds/s1_foundry_25d.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], BU_BG_S1_FOUNDRY) }))
        .route("/beatemup/backgrounds/s1_monorail_25d.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], BU_BG_S1_MONORAIL) }))
        .route("/beatemup/backgrounds/s1_time_scar_25d.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], BU_BG_S1_TIMESCAR) }))
        .route("/beatemup/backgrounds/s1_vault_25d.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], BU_BG_S1_VAULT) }))
        .route("/beatemup/backgrounds/s1_loom_25d.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], BU_BG_S1_LOOM) }))
        .route("/beatemup/backgrounds/stage1_rooftop_floor.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], BU_FL_1) }))
        .route("/beatemup/backgrounds/stage2_volcano_bg.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], BU_BG_2) }))
        .route("/beatemup/backgrounds/stage2_volcano_floor.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], BU_FL_2) }))
        .route("/beatemup/backgrounds/stage3_military_bg.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], BU_BG_3) }))
        .route("/beatemup/backgrounds/stage3_military_floor.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], BU_FL_3) }))
        .route("/beatemup/backgrounds/stage4_lab_bg.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], BU_BG_4) }))
        .route("/beatemup/backgrounds/stage4_lab_floor.jpg", get(|| async { ([(header::CONTENT_TYPE, "image/jpeg")], BU_FL_4) }))
        .route("/beatemup/props/stage1_rooftop_props.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_PR_1) }))
        .route("/beatemup/props/s1_props_cinder.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_PR_S1_CINDER) }))
        .route("/beatemup/props/s1_props_shrine.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_PR_S1_SHRINE) }))
        .route("/beatemup/props/s1_props_foundry.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_PR_S1_FOUNDRY) }))
        .route("/beatemup/props/s1_props_monorail.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_PR_S1_MONORAIL) }))
        .route("/beatemup/props/s1_props_loom.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_PR_S1_LOOM) }))
        .route("/beatemup/props/stage2_volcano_props.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_PR_2) }))
        .route("/beatemup/props/stage3_military_props.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_PR_3) }))
        .route("/beatemup/props/stage4_lab_props.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_PR_4) }))
        .route("/beatemup/props/pickups.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_PICKUPS) }))
        .route("/beatemup/enemies/stage1_thug.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_EN_1A) }))
        .route("/beatemup/enemies/s1_hollow.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_EN_S1_HOLLOW) }))
        .route("/beatemup/enemies/s1_trooper.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_EN_S1_TROOPER) }))
        .route("/beatemup/enemies/s1_shinobi.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_EN_S1_SHINOBI) }))
        .route("/beatemup/enemies/s1_boss_bruiser.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_EN_S1_BOSS_BRUISER) }))
        .route("/beatemup/enemies/s1_boss_shinobi.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_EN_S1_BOSS_SHINOBI) }))
        .route("/beatemup/enemies/s1_boss_choir.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_EN_S1_BOSS_CHOIR) }))
        .route("/beatemup/enemies/s1_boss_pyro.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_EN_S1_BOSS_PYRO) }))
        .route("/beatemup/enemies/s1_choir.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_EN_S1_CHOIR) }))
        .route("/beatemup/enemies/s1_bruiser.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_EN_S1_BRUISER) }))
        .route("/beatemup/enemies/s1_boss_vex.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_EN_S1_VEX) }))
        .route("/beatemup/enemies/s1_boss_takeda.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_EN_S1_TAKEDA) }))
        .route("/beatemup/enemies/stage1_sprinter.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_EN_1B) }))
        .route("/beatemup/enemies/stage1_boss_enforcer.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_EN_1C) }))
        .route("/beatemup/enemies/stage2_magma_trooper.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_EN_2A) }))
        .route("/beatemup/enemies/stage2_magma_hound.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_EN_2B) }))
        .route("/beatemup/enemies/stage2_boss_golem.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_EN_2C) }))
        .route("/beatemup/enemies/stage3_riot_trooper.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_EN_3A) }))
        .route("/beatemup/enemies/stage3_commando.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_EN_3B) }))
        .route("/beatemup/enemies/stage3_boss_commander.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_EN_3C) }))
        .route("/beatemup/enemies/stage4_hazmat.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_EN_4A) }))
        .route("/beatemup/enemies/stage4_mutant.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_EN_4B) }))
        .route("/beatemup/enemies/stage4_boss_dr_apex.png", get(|| async { ([(header::CONTENT_TYPE, "image/png")], BU_EN_4C) }))
        .merge(api)
        .layer(middleware::from_fn_with_state(app.clone(), host_check))
        .with_state(app)
}

fn page(body: &'static str, kind: &'static str) -> Response {
    let mut r = body.into_response();
    let h = r.headers_mut();
    h.insert(header::CONTENT_TYPE, HeaderValue::from_static(kind));
    h.insert(header::CONTENT_SECURITY_POLICY, HeaderValue::from_static(CSP));
    h.insert(header::REFERRER_POLICY, HeaderValue::from_static("strict-origin-when-cross-origin"));
    h.insert("x-content-type-options", HeaderValue::from_static("nosniff"));
    h.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    r
}

/// Refuse requests addressed to any other server name (a web page using DNS rebinding to reach us).
async fn host_check(State(app): State<Shared>, req: Request, next: Next) -> Response {
    let ok = req.headers().get(header::HOST).and_then(|h| h.to_str().ok()) == Some(app.authority.as_str());
    if !ok {
        return (StatusCode::FORBIDDEN, "wrong server").into_response();
    }
    next.run(req).await
}

/// API calls need the per-launch secret.
async fn guard(State(app): State<Shared>, req: Request, next: Next) -> Response {
    let header_ok = req.headers().get("x-beacon-token").and_then(|h| h.to_str().ok()) == Some(app.token.as_str());
    let media_query_ok = matches!(req.uri().path(), "/api/jellyfin/stream" | "/api/jellyfin/subtitles" | "/api/jellyfin/image" | "/api/youtube/stream")
        && req.uri().query().is_some_and(|q| q.split('&').any(|kv| kv.strip_prefix("t=").is_some_and(|v| v == app.token)));
    if !header_ok && !media_query_ok {
        return (StatusCode::UNAUTHORIZED, Json(json!({ "error": "not allowed" }))).into_response();
    }
    next.run(req).await
}

struct Fail(String);

impl IntoResponse for Fail {
    fn into_response(self) -> Response {
        (StatusCode::BAD_REQUEST, Json(json!({ "error": self.0 }))).into_response()
    }
}

impl<E: std::fmt::Display> From<E> for Fail {
    fn from(e: E) -> Self {
        Fail(e.to_string())
    }
}

type R = Result<Json<Value>, Fail>;

fn client(app: &Shared, server: &str) -> Result<Arc<Client>, Fail> {
    app.servers.get(server).ok_or_else(|| Fail("You haven't joined that server".into()))
}

async fn ensure_signed_in(c: &Client) -> Result<(), Fail> {
    if !c.server.signed_in() {
        c.sign_in().await?;
    }
    Ok(())
}

/// Everything the interface shows: servers, your communities on each, their channels and members.
async fn state(State(app): State<Shared>) -> R {
    let mut servers = Vec::new();
    let mut pairing = Vec::new();
    for (url, c) in app.servers.all() {
        if let (None, Some(user)) = (c.username(), c.pairing()) {
            pairing.push(json!({ "url": url, "username": user, "fingerprint": c.fingerprint() }));
        }
        let Some(username) = c.username() else { continue };
        let joined: Vec<String> = c.channels().map(|v| v.into_iter().map(|x| x.0).collect()).unwrap_or_default();
        let mut entry = json!({ "url": url, "username": username, "communities": [], "status": "online", "status_text": "" });
        let communities = async {
            ensure_signed_in(&c).await?;
            let me = c.server.get("/v1/me").await?;
            let status = (me["status"].clone(), me["status_text"].clone(), me["server_admin"].clone(), me["giphy_enabled"].clone());
            let mut out = Vec::new();
            for s in me["communities"].as_array().into_iter().flatten() {
                let id = s["id"].as_str().unwrap_or_default();
                let mut sp = c.server.get(&format!("/v1/communities/{id}")).await?;
                c.check_identities(&mut sp);
                for ch in sp["channels"].as_array_mut().into_iter().flatten() {
                    let ready = ch["id"].as_str().is_some_and(|i| joined.iter().any(|j| j == i));
                    ch["ready"] = json!(ready);
                }
                out.push(sp);
            }
            Ok::<_, Fail>((out, status))
        }
        .await;
        match communities {
            Ok((s, (status, text, server_admin, giphy_enabled))) => {
                entry["communities"] = json!(s);
                entry["status"] = status;
                entry["status_text"] = text;
                entry["server_admin"] = server_admin;
                entry["giphy_enabled"] = giphy_enabled;
            }
            Err(e) => entry["error"] = json!(e.0),
        }
        servers.push(entry);
    }
    Ok(Json(json!({ "identity": identity_json(&app), "servers": servers, "pairing": pairing, "bridge": app.bridge.connected(), "theme": app.bridge.theme.lock().unwrap().clone() })))
}

/// "https://server/join/CODE" -> (server URL, code).
fn parse_link(link: &str) -> Option<(String, String)> {
    let link = link.trim();
    let (base, code) = link.rsplit_once("/join/")?;
    let code = code.trim_matches('/');
    (!base.is_empty() && !code.is_empty() && !code.contains('/')).then(|| (base.to_string(), code.to_string()))
}

#[derive(Deserialize)]
struct JoinReq {
    link: String,
    username: Option<String>,
}

/// Join a community from an invite link: registers on that server first if you're new there.
async fn join(State(app): State<Shared>, Json(r): Json<JoinReq>) -> R {
    let (server, code) = parse_link(&r.link).ok_or_else(|| Fail("That doesn't look like an invite link (…/join/…)".into()))?;
    let server = lodestone_beacon_client::discover::discover(&server).await.map_err(Fail)?;
    let c = app.servers.open(&server).map_err(Fail)?;
    let community = if c.username().is_some() {
        ensure_signed_in(&c).await?;
        c.accept_invite(&code).await?
    } else {
        let (id_name, identity) = my_identity(&app)?;
        let user = r.username.filter(|u| !u.trim().is_empty()).unwrap_or(id_name);
        let reg = c.register(&user, &code, Some(&identity)).await?;
        reg["joined_community"].as_str().unwrap_or_default().to_string()
    };
    let _ = c.sync().await;
    let _ = app.events.send(json!({ "type": "state" }).to_string());
    Ok(Json(json!({ "server": server, "community": community })))
}

#[derive(Deserialize)]
struct SetupReq {
    server: String,
    code: String,
    #[serde(default)]
    username: String,
}

/// Become the first (admin) account on a new server, with its setup code.
async fn setup(State(app): State<Shared>, Json(r): Json<SetupReq>) -> R {
    let server = lodestone_beacon_client::discover::discover(&r.server).await.map_err(Fail)?;
    let c = app.servers.open(&server).map_err(Fail)?;
    if c.username().is_some() {
        return Err(Fail("You already have an account on that server".into()));
    }
    let (id_name, identity) = my_identity(&app)?;
    let user = if r.username.trim().is_empty() { id_name } else { r.username.clone() };
    c.register(&user, &r.code, Some(&identity)).await?;
    Ok(Json(json!({ "server": c.server.url })))
}

#[derive(Deserialize)]
struct CommunityReq {
    server: String,
    name: String,
}

async fn create_community(State(app): State<Shared>, Json(r): Json<CommunityReq>) -> R {
    let c = client(&app, &r.server)?;
    ensure_signed_in(&c).await?;
    let id = c.create_community(&r.name).await?;
    let _ = app.events.send(json!({ "type": "state" }).to_string());
    Ok(Json(json!({ "community": id })))
}

#[derive(Deserialize)]
struct ChannelReq {
    server: String,
    community: String,
    name: String,
    #[serde(default)]
    kind: String,
    /// Only the people in `access` (and you) can read it.
    #[serde(default)]
    private: bool,
    #[serde(default)]
    share_history: bool,
    #[serde(default)]
    access: Vec<String>,
}

async fn create_channel(State(app): State<Shared>, Json(r): Json<ChannelReq>) -> R {
    let c = client(&app, &r.server)?;
    ensure_signed_in(&c).await?;
    let kind = match r.kind.as_str() {
        "voice" | "rehearsal" | "forum" | "announcement" | "media" => r.kind.as_str(),
        _ => "text",
    };
    let id = if r.private { c.create_private_channel(&r.community, &r.name, kind, &r.access).await? } else { c.create_channel_kind(&r.community, &r.name, kind).await? };
    if r.share_history {
        let _ = c.server.call("PATCH", &format!("/v1/channels/{id}"), Some(json!({ "share_history": true }))).await;
    }
    let _ = app.events.send(json!({ "type": "state" }).to_string());
    Ok(Json(json!({ "channel": id })))
}

#[derive(Deserialize)]
struct InviteReq {
    server: String,
    community: String,
    #[serde(default = "five")]
    max_uses: i64,
}

fn five() -> i64 {
    5
}

async fn create_invite(State(app): State<Shared>, Json(r): Json<InviteReq>) -> R {
    let c = client(&app, &r.server)?;
    ensure_signed_in(&c).await?;
    Ok(Json(c.create_invite(&r.community, r.max_uses.clamp(1, 100), 7 * 24 * 3600).await?))
}

#[derive(Deserialize)]
struct MessagesQuery {
    server: String,
    channel: String,
}

async fn messages(State(app): State<Shared>, Query(q): Query<MessagesQuery>) -> R {
    let c = client(&app, &q.server)?;
    let reactions: Vec<Value> = c.reactions(&q.channel)?.into_iter().map(|(seq, emoji, users)| json!({ "seq": seq, "emoji": emoji, "users": users })).collect();
    Ok(Json(json!({ "messages": c.messages(&q.channel, 300)?, "reactions": reactions, "me": c.username(), "meta": c.forum_meta(&q.channel)?.into_iter().map(|(s, m)| (s.to_string(), m)).collect::<serde_json::Map<_, _>>() })))
}

#[derive(Deserialize)]
struct SendReq {
    server: String,
    channel: String,
    text: String,
    /// A forum reply: the post's sequence number.
    #[serde(default)]
    thread: Option<i64>,
    /// A new forum post's title.
    #[serde(default)]
    title: Option<String>,
    /// A reply to a message in a normal channel: that message's sequence number.
    #[serde(default)]
    reply_to: Option<i64>,
}

async fn send(State(app): State<Shared>, Json(r): Json<SendReq>) -> R {
    let text = r.text.trim();
    if text.is_empty() || text.len() > 8000 {
        return Err(Fail("Messages need 1 to 8000 characters".into()));
    }
    let c = client(&app, &r.server)?;
    ensure_signed_in(&c).await?;
    let m = match (&r.title, r.thread) {
        (Some(title), None) => c.send_post(&r.channel, title, text).await?,
        (None, Some(thread)) => c.send_reply(&r.channel, thread, text).await?,
        (None, None) => match r.reply_to {
            Some(rt) => c.send_text_reply(&r.channel, rt, text).await?,
            None => c.send_text(&r.channel, text).await?,
        },
        _ => return Err(Fail("A message is a post (with a title) or a reply, not both".into())),
    };
    let _ = app.events.send(json!({ "type": "messages", "server": r.server, "channels": [r.channel] }).to_string());
    Ok(Json(json!(m)))
}

#[derive(Deserialize)]
struct ReactReq {
    server: String,
    channel: String,
    seq: i64,
    emoji: String,
    on: bool,
}

async fn react(State(app): State<Shared>, Json(r): Json<ReactReq>) -> R {
    let c = client(&app, &r.server)?;
    ensure_signed_in(&c).await?;
    c.react(&r.channel, r.seq, &r.emoji, r.on).await?;
    let _ = app.events.send(json!({ "type": "messages", "server": r.server, "channels": [r.channel] }).to_string());
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct EditReq {
    server: String,
    channel: String,
    seq: i64,
    text: String,
    /// A picture or file to attach in this edit (name, and the bytes as base64).
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    data: Option<String>,
}

async fn edit_msg(State(app): State<Shared>, Json(r): Json<EditReq>) -> R {
    let c = client(&app, &r.server)?;
    ensure_signed_in(&c).await?;
    match (&r.name, &r.data) {
        (Some(name), Some(data)) => {
            let bytes = lodestone_beacon_client::server::unb64(data).ok_or_else(|| Fail("Bad file".into()))?;
            c.edit_message_with_file(&r.channel, r.seq, &r.text, Some((name, &bytes))).await?;
        }
        _ => c.edit_message(&r.channel, r.seq, &r.text).await?,
    }
    let _ = app.events.send(json!({ "type": "messages", "server": r.server, "channels": [r.channel] }).to_string());
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct MetaReq {
    server: String,
    channel: String,
    seq: i64,
    /// What to change: status, labels, pinned, locked, solved.
    patch: Value,
}

async fn post_meta(State(app): State<Shared>, Json(r): Json<MetaReq>) -> R {
    let c = client(&app, &r.server)?;
    ensure_signed_in(&c).await?;
    c.set_post_meta(&r.channel, r.seq, &r.patch).await?;
    let _ = app.events.send(json!({ "type": "messages", "server": r.server, "channels": [r.channel] }).to_string());
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct DeleteReq {
    server: String,
    channel: String,
    seq: i64,
}

async fn delete_msg(State(app): State<Shared>, Json(r): Json<DeleteReq>) -> R {
    let c = client(&app, &r.server)?;
    ensure_signed_in(&c).await?;
    c.delete_message(&r.channel, r.seq).await?;
    let _ = app.events.send(json!({ "type": "messages", "server": r.server, "channels": [r.channel] }).to_string());
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct UploadReq {
    server: String,
    channel: String,
    name: String,
    /// The file, base64.
    data: String,
    #[serde(default)]
    caption: String,
    /// A forum reply (the post's sequence number) or a forum post (with a title).
    #[serde(default)]
    thread: Option<i64>,
    #[serde(default)]
    title: Option<String>,
}

async fn upload(State(app): State<Shared>, Json(r): Json<UploadReq>) -> R {
    let bytes = lodestone_beacon_client::server::unb64(&r.data).ok_or_else(|| Fail("Bad file".into()))?;
    let c = client(&app, &r.server)?;
    ensure_signed_in(&c).await?;
    let m = c.send_file_in(&r.channel, &r.name, &bytes, r.caption.trim(), r.thread, r.title.as_deref()).await?;
    let _ = app.events.send(json!({ "type": "messages", "server": r.server, "channels": [r.channel] }).to_string());
    Ok(Json(json!(m)))
}

#[derive(Deserialize)]
struct FileQuery {
    server: String,
    channel: String,
    seq: i64,
}

/// A decrypted attachment for the page. Only real images (checked by content) are served as images;
/// anything else is an inert download, so a file can never run as a page in this origin.
async fn open_file(State(app): State<Shared>, Query(q): Query<FileQuery>) -> Response {
    let Ok(c) = client(&app, &q.server) else { return StatusCode::NOT_FOUND.into_response() };
    if ensure_signed_in(&c).await.is_err() {
        return StatusCode::NOT_FOUND.into_response();
    }
    match c.open_file(&q.channel, q.seq).await {
        Ok((bytes, mime, name)) => {
            let mut r = Response::new(Body::from(bytes));
            let h = r.headers_mut();
            let image = mime.starts_with("image/");
            h.insert(header::CONTENT_TYPE, HeaderValue::from_str(if image { &mime } else { "application/octet-stream" }).unwrap_or(HeaderValue::from_static("application/octet-stream")));
            if !image {
                let safe: String = name.chars().map(|c| if c.is_ascii_alphanumeric() || ".-_ ".contains(c) { c } else { '_' }).collect();
                if let Ok(v) = HeaderValue::from_str(&format!("attachment; filename=\"{safe}\"")) {
                    h.insert(header::CONTENT_DISPOSITION, v);
                }
            }
            h.insert("x-content-type-options", HeaderValue::from_static("nosniff"));
            h.insert(header::CONTENT_SECURITY_POLICY, HeaderValue::from_static("default-src 'none'; sandbox"));
            h.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
            r
        }
        Err(e) => (StatusCode::NOT_FOUND, Json(json!({ "error": e.to_string() }))).into_response(),
    }
}

#[derive(Deserialize)]
struct StatusReq {
    status: String,
    #[serde(default)]
    text: String,
}

/// Set your status on every server you've joined (it's one "you", wherever your friends are).
async fn set_status(State(app): State<Shared>, Json(r): Json<StatusReq>) -> R {
    let mut errors = Vec::new();
    for (url, c) in app.servers.all() {
        if c.username().is_none() {
            continue;
        }
        let res = async {
            ensure_signed_in(&c).await?;
            c.server.call("PUT", "/v1/me/status", Some(json!({ "status": r.status, "text": r.text }))).await?;
            Ok::<_, Fail>(())
        }
        .await;
        if let Err(e) = res {
            errors.push(format!("{url}: {}", e.0));
        }
    }
    let _ = app.events.send(json!({ "type": "state" }).to_string());
    if errors.is_empty() {
        Ok(Json(json!({ "ok": true })))
    } else {
        Err(Fail(errors.join("; ")))
    }
}

#[derive(Deserialize)]
struct ServerQuery {
    server: String,
}

/// Profiles this device knows on a server, and your own.
async fn profiles(State(app): State<Shared>, Query(q): Query<ServerQuery>) -> R {
    let c = client(&app, &q.server)?;
    let (name, color, has_avatar) = c.my_profile();
    let (my_frame, my_title) = c.my_profile_cosmetics();
    let cosmetics = c.profile_cosmetics().unwrap_or_default();
    let playing = c.activities();
    let since = c.activity_since();
    let spotify = c.spotify_activities();
    let mut list: Vec<Value> = c
        .profiles()?
        .into_iter()
        .map(|(user, name, color, has)| {
            let (frame, badge_title) = cosmetics.get(&user).cloned().unwrap_or_default();
            json!({ "user": user, "name": name, "color": color, "has_avatar": has, "frame": frame, "badge_title": badge_title, "playing": playing.get(&user), "playing_since": since.get(&user), "spotify": spotify.get(&user) })
        })
        .collect();
    // People playing or listening who haven't set a profile.
    for (user, game) in &playing {
        if !list.iter().any(|p| p["user"] == json!(user)) {
            list.push(json!({ "user": user, "name": "", "color": "", "has_avatar": false, "frame": "", "badge_title": "", "playing": game, "playing_since": since.get(user), "spotify": spotify.get(user) }));
        }
    }
    for (user, track) in &spotify {
        if !list.iter().any(|p| p["user"] == json!(user)) {
            list.push(json!({ "user": user, "name": "", "color": "", "has_avatar": false, "frame": "", "badge_title": "", "playing": null, "spotify": track }));
        }
    }
    let me = c.username().unwrap_or_default();
    Ok(Json(json!({ "me": { "user": c.username(), "name": name, "color": color, "has_avatar": has_avatar, "frame": my_frame, "badge_title": my_title, "playing": playing.get(&me), "playing_since": since.get(&me), "spotify": spotify.get(&me) }, "profiles": list })))
}

#[derive(Deserialize)]
struct ProfileReq {
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    color: Option<String>,
    /// base64 picture; "" removes it; missing keeps it.
    avatar: Option<String>,
    /// Equipped portrait frame id (e.g. "ember", "sovereign", or "" / "none").
    #[serde(default)]
    frame: Option<String>,
    /// Equipped title badge id (e.g. "champion", or "" / "none").
    #[serde(default)]
    badge_title: Option<String>,
}

#[derive(Deserialize)]
struct AcceptReq {
    server: String,
    username: String,
    /// The fingerprint the person was shown (`none` if the server showed no identity).
    fingerprint: String,
}

/// Trust the identity a member now shows (after checking with them), clearing the "identity changed" warning.
async fn identity_accept(State(app): State<Shared>, Json(r): Json<AcceptReq>) -> R {
    let c = client(&app, &r.server)?;
    ensure_signed_in(&c).await?;
    c.accept_identity(&r.username, &r.fingerprint).await?;
    let _ = app.events.send(json!({ "type": "state" }).to_string());
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct ReconnectReq {
    server: String,
    code: String,
}

/// With a code from the server's admin: make this PC's identity the owner of the account the code names.
async fn reconnect_with_code(State(app): State<Shared>, Json(r): Json<ReconnectReq>) -> R {
    let (_, identity) = my_identity(&app)?;
    let server = lodestone_beacon_client::discover::discover(&r.server).await.map_err(Fail)?;
    let c = app.servers.open(&server).map_err(Fail)?;
    if c.username().is_some() {
        return Err(Fail("This PC already has an account on that server. Remove it first (profile, This PC).".into()));
    }
    let username = c.reconnect(&identity, &r.code).await?;
    let _ = c.sync().await;
    let _ = app.events.send(json!({ "type": "state" }).to_string());
    Ok(Json(json!({ "server": server, "username": username })))
}

#[derive(Deserialize)]
struct IssueReconnectReq {
    server: String,
    username: String,
}

/// Server admin: a one-time code to give someone (in person or on a call) so their new identity can take over their account.
async fn reconnect_issue(State(app): State<Shared>, Json(r): Json<IssueReconnectReq>) -> R {
    let c = client(&app, &r.server)?;
    ensure_signed_in(&c).await?;
    let code = c.issue_reconnect(&r.username).await?;
    Ok(Json(json!({ "code": code })))
}

#[derive(Deserialize)]
struct RemoveServerReq {
    server: String,
}

/// Take one server off this PC (its keys and messages here are deleted, and it stays off your saved server list).
/// Your account on the server is not deleted: signing in again with your identity brings it back.
async fn server_remove(State(app): State<Shared>, Json(r): Json<RemoveServerReq>) -> R {
    let c = client(&app, &r.server)?;
    let url = c.server.url.clone();
    drop(c);
    crate::vault::forget(&url);
    if !app.servers.remove(&url) {
        return Err(Fail("Couldn't delete everything for that server. Close Beacon and try again.".into()));
    }
    // The saved list is updated now so the removal reaches your other servers.
    crate::vault::publish(&app).await;
    let _ = app.events.send(json!({ "type": "state" }).to_string());
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct WipeReq {
    /// Must be exactly `wipe`: a guard against a stray call.
    confirm: String,
}

/// Wipe every account from this PC: identity, keys, server list and stored messages. Accounts on the servers stay
/// (this device's key stays listed there until you remove it from another device). Beacon Games saves (beacons, unlocks) are kept. Local only: nothing is
/// deleted on any server.
async fn wipe_all(State(app): State<Shared>, Json(r): Json<WipeReq>) -> R {
    if r.confirm != "wipe" {
        return Err(Fail("Not confirmed".into()));
    }
    // Leave voice first so nothing is using a server while its data goes.
    crate::voice::leave(&app).await;
    let servers = app.servers.all();
    let mut failed = Vec::new();
    for (url, c) in servers {
        drop(c);
        if !app.servers.remove(&url) {
            failed.push(url);
        }
    }
    *app.identity.lock().unwrap() = None;
    let dir = crate::data_dir();
    let _ = std::fs::remove_file(dir.join("identity.json"));
    let _ = std::fs::remove_file(dir.join("server-list.json"));
    crate::vault::forget_all();
    let _ = app.events.send(json!({ "type": "state" }).to_string());
    Ok(Json(json!({ "ok": failed.is_empty(), "failed": failed })))
}

/// Set your profile on every server you've joined (sent end-to-end encrypted to your communities).
async fn set_profile(State(app): State<Shared>, Json(r): Json<ProfileReq>) -> R {
    let avatar = match &r.avatar {
        None => None,
        Some(a) if a.is_empty() => Some(Vec::new()),
        Some(a) => Some(lodestone_beacon_client::server::unb64(a).ok_or_else(|| Fail("Bad picture".into()))?),
    };
    let mut errors = Vec::new();
    for (url, c) in app.servers.all() {
        if c.username().is_none() {
            continue;
        }
        let res = async {
            ensure_signed_in(&c).await?;
            let (cur_name, cur_color, _) = c.my_profile();
            let name = r.name.as_deref().unwrap_or(&cur_name);
            let color = r.color.as_deref().map(str::trim).unwrap_or(&cur_color);
            c.set_profile_full(name, color, avatar.as_deref(), r.frame.as_deref(), r.badge_title.as_deref()).await?;
            Ok::<_, Fail>(())
        }
        .await;
        if let Err(e) = res {
            errors.push(format!("{url}: {}", e.0));
        }
        let _ = app.events.send(json!({ "type": "profiles", "server": url }).to_string());
    }
    if errors.is_empty() { Ok(Json(json!({ "ok": true }))) } else { Err(Fail(errors.join("; "))) }
}

#[derive(Deserialize)]
struct AvatarQuery {
    server: String,
    user: String,
}

/// A profile picture, decrypted, served only as an image.
async fn avatar(State(app): State<Shared>, Query(q): Query<AvatarQuery>) -> Response {
    let Ok(c) = client(&app, &q.server) else { return StatusCode::NOT_FOUND.into_response() };
    let _ = ensure_signed_in(&c).await;
    match c.avatar(&q.user).await {
        Ok((bytes, mime)) if mime.starts_with("image/") => {
            let mut r = Response::new(Body::from(bytes));
            let h = r.headers_mut();
            h.insert(header::CONTENT_TYPE, HeaderValue::from_str(&mime).unwrap_or(HeaderValue::from_static("image/png")));
            h.insert("x-content-type-options", HeaderValue::from_static("nosniff"));
            h.insert(header::CONTENT_SECURITY_POLICY, HeaderValue::from_static("default-src 'none'; sandbox"));
            h.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
            r
        }
        _ => StatusCode::NOT_FOUND.into_response(),
    }
}

const THEMES: &[&str] = &["lodestone", "midnight", "light", "contrast"];

/// Theme and accent, saved in Beacon's own folder (the page's address changes every launch, so the
/// browser's own storage wouldn't keep them).
async fn get_prefs(State(app): State<Shared>) -> R {
    let p: Value = std::fs::read_to_string(app.servers.prefs_file()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(json!({}));
    let channel = if p["update_channel"].as_str() == Some("test") { "test" } else { "stable" };
    let notify_desktop = match p["notify_desktop"].as_str() {
        Some("mentions") => "mentions",
        Some("off") => "off",
        _ => "all",
    };
    let notify_activity = p["notify_activity"].as_bool().unwrap_or(true);
    let ui = p.get("ui").and_then(|v| v.as_object()).cloned().unwrap_or_default();
    Ok(Json(json!({
        "theme": p["theme"].as_str().filter(|t| THEMES.contains(t)).unwrap_or("lodestone"),
        "accent": p["accent"].as_str().unwrap_or(""),
        "update_channel": channel,
        "nightly": is_nightly(),
        "notify_desktop": notify_desktop,
        "notify_activity": notify_activity,
        // Standalone Beacon only: look for the Steam game you're playing (off until you turn it on).
        "detect_games": p["detect_games"].as_bool().unwrap_or(false),
        "ui": ui,
    })))
}

async fn set_ui_prefs(State(app): State<Shared>, Json(patch): Json<serde_json::Map<String, Value>>) -> R {
    let mut p: Value = std::fs::read_to_string(app.servers.prefs_file()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(json!({}));
    if !p.is_object() {
        p = json!({});
    }
    let ui = p.as_object_mut().unwrap().entry("ui").or_insert_with(|| json!({}));
    if !ui.is_object() {
        *ui = json!({});
    }
    let map = ui.as_object_mut().unwrap();
    for (k, v) in patch {
        if v.is_null() {
            map.remove(&k);
        } else if let Some(s) = v.as_str() {
            map.insert(k, Value::String(s.to_string()));
        }
    }
    let serialized = p.to_string();
    if serialized.len() > 512 * 1024 {
        return Err(Fail("UI preferences exceed maximum size".into()));
    }
    std::fs::write(app.servers.prefs_file(), serialized).map_err(|e| Fail(e.to_string()))?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct GameActivity {
    /// The Beacon game's name, or empty when none is open.
    title: String,
    #[serde(default)]
    detail: String,
}

/// The page tells Beacon which of its own games is open (and where in it you are). Kept in memory only;
/// it is shared with your communities only if you ticked "Show what I'm playing".
async fn set_game_activity(State(app): State<Shared>, Json(r): Json<GameActivity>) -> R {
    let clean = |s: &str, n: usize| s.chars().filter(|c| !c.is_control()).take(n).collect::<String>().trim().to_string();
    let (title, detail) = (clean(&r.title, 40), clean(&r.detail, 40));
    *app.game_activity.lock().unwrap() = (!title.is_empty()).then(|| (title, detail, std::time::Instant::now()));
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct NotifyPrefs {
    notify_desktop: String,
    notify_activity: bool,
    #[serde(default)]
    detect_games: Option<bool>,
}

async fn set_notify_prefs(State(app): State<Shared>, Json(r): Json<NotifyPrefs>) -> R {
    if !matches!(r.notify_desktop.as_str(), "all" | "mentions" | "off") {
        return Err(Fail("Unknown notification setting".into()));
    }
    let mut p: Value = std::fs::read_to_string(app.servers.prefs_file()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(json!({}));
    p["notify_desktop"] = json!(r.notify_desktop);
    p["notify_activity"] = json!(r.notify_activity);
    if let Some(d) = r.detect_games {
        p["detect_games"] = json!(d);
    }
    std::fs::write(app.servers.prefs_file(), p.to_string()).map_err(|e| Fail(e.to_string()))?;
    Ok(Json(json!({ "ok": true })))
}

async fn test_notify(State(app): State<Shared>) -> R {
    if app.bridge.connected() {
        app.bridge.send_event("notify", json!({ "test": true, "from": "Lodestone Beacon" }));
        return Ok(Json(json!({ "ok": true, "via": "bridge" })));
    }
    Ok(Json(json!({ "ok": true, "via": "browser" })))
}

#[derive(Deserialize)]
struct Prefs {
    theme: String,
    #[serde(default)]
    accent: String,
}

async fn set_prefs(State(app): State<Shared>, Json(r): Json<Prefs>) -> R {
    if !THEMES.contains(&r.theme.as_str()) {
        return Err(Fail("Unknown theme".into()));
    }
    let accent = r.accent.trim();
    if !accent.is_empty() && !(accent.len() == 7 && accent.starts_with('#') && accent[1..].bytes().all(|b| b.is_ascii_hexdigit())) {
        return Err(Fail("Accent colours look like #7c5cff".into()));
    }
    let mut p: Value = std::fs::read_to_string(app.servers.prefs_file()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(json!({}));
    p["theme"] = json!(r.theme);
    p["accent"] = json!(accent);
    std::fs::write(app.servers.prefs_file(), p.to_string()).map_err(|e| Fail(e.to_string()))?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct NewsChannelReq {
    channel: String,
}

async fn set_news_channel(State(app): State<Shared>, Json(r): Json<NewsChannelReq>) -> R {
    let ch = match r.channel.as_str() {
        "stable" | "test" => r.channel.as_str(),
        _ => return Err(Fail("Channel must be stable or test".into())),
    };
    let mut p: Value = std::fs::read_to_string(app.servers.prefs_file()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(json!({}));
    p["update_channel"] = json!(ch);
    std::fs::write(app.servers.prefs_file(), p.to_string()).map_err(|e| Fail(e.to_string()))?;
    Ok(Json(json!({ "ok": true, "channel": ch })))
}

#[derive(Deserialize)]
struct NewsQuery {
    #[serde(default)]
    channel: String,
}

fn parse_changelog(body: &str) -> (Vec<String>, Vec<String>, Vec<String>) {
    let (mut features, mut fixes, mut other) = (Vec::new(), Vec::new(), Vec::new());
    let mut section = "";
    for raw in body.lines() {
        let line = raw.trim();
        if line.is_empty() {
            continue;
        }
        if let Some(h) = line.strip_prefix('#') {
            let low = h.trim_start_matches('#').trim().to_ascii_lowercase();
            if low.contains("fix") || low.contains("bug") {
                section = "fix";
            } else if low.contains("feat") || low.contains("new") || low.contains("add") || low.contains("what's new") {
                section = "feat";
            } else {
                section = "";
            }
            continue;
        }
        let item = line.strip_prefix("- ").or_else(|| line.strip_prefix("* ")).unwrap_or(line).trim();
        if item.is_empty() {
            continue;
        }
        let low = item.to_ascii_lowercase();
        if section == "fix" || low.starts_with("fix:") || low.starts_with("fixed ") || low.starts_with("bug:") {
            fixes.push(item.to_string());
        } else if section == "feat" || low.starts_with("feat:") || low.starts_with("new:") || low.starts_with("added ") {
            features.push(item.to_string());
        } else {
            other.push(item.to_string());
        }
    }
    (features, fixes, other)
}

async fn news(State(app): State<Shared>, Query(q): Query<NewsQuery>) -> R {
    let p: Value = std::fs::read_to_string(app.servers.prefs_file()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(json!({}));
    let saved = if p["update_channel"].as_str() == Some("test") { "test" } else { "stable" };
    let channel = if q.channel == "test" || q.channel == "stable" { q.channel.as_str() } else { saved };
    let test_builds = channel == "test";
    let list: Value = reqwest::Client::new()
        .get("https://api.github.com/repos/daigonstar/lodestone/releases")
        .header("User-Agent", "lodestone-beacon")
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| Fail(format!("Couldn't check releases: {e}")))?
        .json()
        .await
        .map_err(|e| Fail(e.to_string()))?;
    let mut releases = Vec::new();
    for rel in list.as_array().into_iter().flatten() {
        if rel["draft"] == true {
            continue;
        }
        let pre = rel["prerelease"] == true;
        if pre && !test_builds {
            continue;
        }
        let tag = rel["tag_name"].as_str().unwrap_or_default();
        let Some(version) = tag.strip_prefix("beacon-v") else { continue };
        let (features, fixes, other) = parse_changelog(rel["body"].as_str().unwrap_or_default());
        releases.push(json!({
            "version": version,
            "tag": tag,
            "name": rel["name"].as_str().unwrap_or(tag),
            "prerelease": pre,
            "published_at": rel["published_at"].as_str().unwrap_or_default(),
            "url": rel["html_url"].as_str().unwrap_or_default(),
            "features": features,
            "fixes": fixes,
            "other": other,
        }));
        if releases.len() >= 8 {
            break;
        }
    }
    Ok(Json(json!({
        "channel": channel,
        "current_version": env!("CARGO_PKG_VERSION"),
        "releases": releases,
    })))
}

/// Game saves (Beacon coins, unlocks, key binds) kept on disk. The page lives on a random port each launch, so the
/// browser storage alone is empty every time Beacon starts. Only keys starting with "beacon_" are kept.
static STORE_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

/// Nightly builds are for testing: they keep their own saves (with everything unlocked) apart from a normal install's.
fn is_nightly() -> bool { env!("CARGO_PKG_VERSION").contains("-nightly") }

fn store_path() -> std::path::PathBuf {
    crate::data_dir().join(if is_nightly() { "game-store-nightly.json" } else { "game-store.json" })
}

fn store_read() -> serde_json::Map<String, Value> {
    std::fs::read_to_string(store_path()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

async fn store_get() -> R {
    let _g = STORE_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    Ok(Json(json!({ "data": store_read(), "nightly": is_nightly() })))
}

#[derive(Deserialize)]
struct StoreSet { key: String, value: String }

async fn store_set(Json(r): Json<StoreSet>) -> R {
    if !r.key.starts_with("beacon_") || r.key.len() > 80 || r.value.len() > 512 * 1024 {
        return Err(Fail("That key can't be stored.".into()));
    }
    let _g = STORE_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut m = store_read();
    m.insert(r.key, Value::String(r.value));
    let path = store_path();
    if let Some(dir) = path.parent() { let _ = std::fs::create_dir_all(dir); }
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, serde_json::to_string(&m).unwrap_or_default()).map_err(|e| Fail(format!("Can't save: {e}")))?;
    #[cfg(unix)]
    { use std::os::unix::fs::PermissionsExt; let _ = std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o600)); }
    std::fs::rename(&tmp, &path).map_err(|e| Fail(format!("Can't save: {e}")))?;
    Ok(Json(json!({ "ok": true })))
}

/// Controllers Beacon reads itself (the page uses them when its web view shows none).
async fn pads(State(app): State<Shared>) -> R {
    Ok(Json(json!({ "pads": app.pads.snapshot() })))
}

/// Your devices on a server, this device's fingerprint, and devices waiting for your approval.
async fn devices(State(app): State<Shared>, Query(q): Query<ServerQuery>) -> R {
    let c = client(&app, &q.server)?;
    ensure_signed_in(&c).await?;
    let list: Vec<Value> = c.devices().await?.into_iter().map(|(k, f, this)| json!({ "key": k, "fingerprint": f, "this": this })).collect();
    let waiting: Vec<Value> = c.pair_waiting().await?.into_iter().map(|(k, f)| json!({ "key": k, "fingerprint": f })).collect();
    Ok(Json(json!({ "fingerprint": c.fingerprint(), "devices": list, "waiting": waiting })))
}

#[derive(Deserialize)]
struct DeviceReq {
    server: String,
    device_key: String,
    #[serde(default)]
    approve: bool,
}

async fn remove_device(State(app): State<Shared>, Json(r): Json<DeviceReq>) -> R {
    let c = client(&app, &r.server)?;
    ensure_signed_in(&c).await?;
    c.remove_device(&r.device_key).await?;
    Ok(Json(json!({ "ok": true })))
}

async fn pair_start(State(app): State<Shared>, Json(r): Json<ServerQuery>) -> R {
    let c = client(&app, &r.server)?;
    ensure_signed_in(&c).await?;
    let (code, expires) = c.pair_start().await?;
    // The QR code carries the server, the code and a key for handing over your identity; the key stays off the server.
    let mut key = [0u8; 32];
    getrandom::getrandom(&mut key).map_err(|e| Fail(e.to_string()))?;
    app.pair_keys.lock().unwrap().insert(c.server.url.clone(), key);
    let link = format!("beacon-pair:1|{}|{code}|{}", c.server.url, lodestone_beacon_client::server::b64(&key));
    Ok(Json(json!({ "code": code, "expires": expires, "server": c.server.url.trim_start_matches("https://"), "link": link })))
}

async fn pair_decide(State(app): State<Shared>, Json(r): Json<DeviceReq>) -> R {
    let c = client(&app, &r.server)?;
    ensure_signed_in(&c).await?;
    // Approving also hands over your identity, sealed with the key from the QR code (if this pairing had one).
    let key = if r.approve { app.pair_keys.lock().unwrap().remove(&c.server.url) } else { None };
    let handover = key.and_then(|k| app.identity.lock().unwrap().as_ref().map(|(id, _)| id.seal(&k)));
    // ...and your recent messages, so the new device isn't empty. Failing to send them never blocks the approval.
    let mut history = 0;
    let mut history_failed = false;
    if let Some(k) = key {
        match c.pair_send_history(&r.device_key, &k).await {
            Ok(n) => history = n,
            Err(_) => history_failed = true,
        }
    }
    c.pair_decide(&r.device_key, r.approve, handover).await?;
    Ok(Json(json!({ "ok": true, "history_messages": history, "history_failed": history_failed })))
}

#[derive(Deserialize)]
struct PairClaim {
    #[serde(default)]
    server: String,
    #[serde(default)]
    code: String,
    /// The text of a pairing QR code (`beacon-pair:1|server|code|key`), instead of server and code.
    #[serde(default)]
    link: String,
}

/// On a new device: offer this device to an account, using a code from one of its devices.
async fn pair_claim(State(app): State<Shared>, Json(r): Json<PairClaim>) -> R {
    let (server_in, code, key) = if r.link.trim().is_empty() {
        (r.server.clone(), r.code.clone(), None)
    } else {
        let parts: Vec<&str> = r.link.trim().split('|').collect();
        let key = parts.get(3).and_then(|k| lodestone_beacon_client::server::unb64(k)).and_then(|k| <[u8; 32]>::try_from(k).ok());
        match (parts.as_slice(), key) {
            (["beacon-pair:1", server, code, _], Some(key)) => (server.to_string(), code.to_string(), Some(key)),
            _ => return Err(Fail("That isn't a Beacon pairing code. Scan or paste the whole text from the other device.".into())),
        }
    };
    let r = PairClaim { server: server_in, code, link: String::new() };
    let server = lodestone_beacon_client::discover::discover(&r.server).await.map_err(Fail)?;
    if let Some(key) = key {
        app.pair_keys.lock().unwrap().insert(server.clone(), key);
    }
    let c = app.servers.open(&server).map_err(Fail)?;
    if c.username().is_some() {
        return Err(Fail("This device already has an account on that server".into()));
    }
    let (username, fingerprint) = c.pair_claim(&r.code).await?;
    let _ = app.events.send(json!({ "type": "state" }).to_string());
    Ok(Json(json!({ "server": server, "username": username, "fingerprint": fingerprint })))
}

/// Keep the identity a signed-in device handed over (sealed with the key from the QR code), unless this PC already
/// has one. Returns whether it was imported.
fn import_identity(app: &Shared, c: &lodestone_beacon_client::Client, blob: Option<String>) -> bool {
    let key = app.pair_keys.lock().unwrap().remove(&c.server.url);
    let (Some(blob), Some(key)) = (blob, key) else { return false };
    let mut mine = app.identity.lock().unwrap();
    if mine.is_some() {
        return false;
    }
    let Some(id) = lodestone_beacon_client::identity::Identity::open(&blob, &key) else { return false };
    let name = c.username().unwrap_or_default();
    if id.save(&crate::data_dir().join("identity.json"), &name).is_err() {
        return false;
    }
    *mine = Some((id, name));
    true
}

async fn pair_check(State(app): State<Shared>, Json(r): Json<ServerQuery>) -> R {
    let c = app.servers.get(&r.server).ok_or_else(|| Fail("Unknown server".into()))?;
    let (status, blob) = c.pair_check().await?;
    // Approved with your identity from the other device: keep it, unless this device already has one.
    let mut history = 0;
    let mut imported = false;
    if status == "approved" {
        let key = app.pair_keys.lock().unwrap().get(&c.server.url).cloned();
        if let Some(key) = key {
            history = c.pair_fetch_history(&key).await.unwrap_or(0);
        }
        imported = import_identity(&app, &c, blob);
        if imported {
            let _ = crate::vault::restore_from(&app, &c).await;
        }
    }
    if status != "waiting" {
        let _ = app.events.send(json!({ "type": "state" }).to_string());
    }
    Ok(Json(json!({ "status": status, "identity_imported": imported, "history_messages": history })))
}

/// On a new PC: make a QR code for the phone app to scan (`beacon-pair:2|server|device key|time|signature|key`).
/// The phone approves, and hands over your identity sealed with the key in the code (the server never sees it).
async fn pair_offer(State(app): State<Shared>, Json(r): Json<ServerQuery>) -> R {
    let server = lodestone_beacon_client::discover::discover(&r.server).await.map_err(Fail)?;
    let c = app.servers.open(&server).map_err(Fail)?;
    if c.username().is_some() {
        return Err(Fail("This PC already has an account on that server".into()));
    }
    let (ts, sig) = c.adopt_offer();
    let mut key = [0u8; 32];
    getrandom::getrandom(&mut key).map_err(|e| Fail(e.to_string()))?;
    app.pair_keys.lock().unwrap().insert(server.clone(), key);
    let link = format!("beacon-pair:2|{server}|{}|{ts}|{sig}|{}", c.device_key(), lodestone_beacon_client::server::b64(&key));
    Ok(Json(json!({ "server": server, "link": link, "fingerprint": c.fingerprint(), "expires": ts + 600 })))
}

/// On the new PC, while its QR code is showing: has the phone approved it yet?
async fn pair_offer_check(State(app): State<Shared>, Json(r): Json<ServerQuery>) -> R {
    let c = app.servers.get(&r.server).ok_or_else(|| Fail("Unknown server".into()))?;
    let (status, blob) = c.adopt_check().await?;
    let imported = status == "approved" && import_identity(&app, &c, blob);
    if imported {
        let _ = crate::vault::restore_from(&app, &c).await;
    }
    if status == "approved" {
        let _ = app.events.send(json!({ "type": "state" }).to_string());
    }
    Ok(Json(json!({ "status": status, "identity_imported": imported })))
}

// ---------- identity ----------

fn identity_json(app: &Shared) -> Value {
    match app.identity.lock().unwrap().as_ref() {
        Some((id, name)) => json!({ "exists": true, "username": name, "fingerprint": id.fingerprint() }),
        None => json!({ "exists": false }),
    }
}

/// The identity and the username to use on a server, or an error telling the person to set it up first.
fn my_identity(app: &Shared) -> Result<(String, lodestone_beacon_client::identity::Identity), Fail> {
    let guard = app.identity.lock().unwrap();
    let (id, name) = guard.as_ref().ok_or_else(|| Fail("Set up your identity first".into()))?;
    Ok((name.clone(), lodestone_beacon_client::identity::Identity::from_seed(id.seed())))
}

fn valid_username(u: &str) -> bool {
    (2..=32).contains(&u.len()) && u.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || matches!(b, b'_' | b'.' | b'-'))
}

async fn identity_info(State(app): State<Shared>) -> R {
    Ok(Json(identity_json(&app)))
}

#[derive(Deserialize)]
struct IdentityReq {
    #[serde(default)]
    phrase: String,
    #[serde(default)]
    username: String,
    /// Restoring: one server you were on. Your account name and all your other servers come back from it.
    #[serde(default)]
    server: String,
}

fn install_identity(app: &Shared, id: lodestone_beacon_client::identity::Identity, username: String) -> Result<(), Fail> {
    id.save(&crate::data_dir().join("identity.json"), &username).map_err(|e| Fail(format!("Can't save your identity: {e}")))?;
    *app.identity.lock().unwrap() = Some((id, username));
    let _ = app.events.send(json!({ "type": "state" }).to_string());
    Ok(())
}

/// First run: make your identity. The recovery phrase is returned once for the page to show; it can be shown
/// again later from the settings.
async fn identity_create(State(app): State<Shared>, Json(r): Json<IdentityReq>) -> R {
    let username = r.username.trim().to_ascii_lowercase();
    if !valid_username(&username) {
        return Err(Fail("Usernames need 2 to 32 characters: a-z, 0-9, _ . -".into()));
    }
    if app.identity.lock().unwrap().is_some() {
        return Err(Fail("You already have an identity on this PC".into()));
    }
    let id = lodestone_beacon_client::identity::Identity::generate();
    let (phrase, fingerprint) = (id.phrase(), id.fingerprint());
    install_identity(&app, id, username.clone())?;
    Ok(Json(json!({ "phrase": phrase, "fingerprint": fingerprint, "username": username })))
}

/// First run on a new PC: bring your identity back from its 24 words.
/// A recovery code is `beacon-recover:1|<identity key, base64>|<server>|<server>…`: the identity plus where to sign
/// back in. It is as secret as the 24 words (anyone who has it is you), so it is only ever shown on request.
const RECOVERY_PREFIX: &str = "beacon-recover:1";

fn parse_recovery(text: &str) -> Option<(lodestone_beacon_client::identity::Identity, Vec<String>)> {
    let mut parts = text.trim().split('|');
    if parts.next()? != RECOVERY_PREFIX {
        return None;
    }
    let seed: [u8; 32] = lodestone_beacon_client::server::unb64(parts.next()?)?.try_into().ok()?;
    Some((lodestone_beacon_client::identity::Identity::from_seed(seed), parts.filter(|s| !s.is_empty()).map(String::from).collect()))
}

async fn identity_restore(State(app): State<Shared>, Json(r): Json<IdentityReq>) -> R {
    let mut username = r.username.trim().to_ascii_lowercase();
    if app.identity.lock().unwrap().is_some() {
        return Err(Fail("You already have an identity on this PC".into()));
    }
    // The 24 words, or a recovery code (which also names servers to try).
    let (id, mut candidates) = match parse_recovery(&r.phrase) {
        Some(x) => x,
        None => (lodestone_beacon_client::identity::Identity::from_phrase(&r.phrase).map_err(Fail)?, Vec::new()),
    };
    if !r.server.trim().is_empty() {
        candidates.insert(0, r.server.trim().to_string());
    }
    let fingerprint = id.fingerprint();
    let (mut restored, mut failed) = (Vec::new(), Vec::new());
    if !candidates.is_empty() {
        // Get into your account on the first server that answers, then bring the rest of your servers back.
        let mut last = Fail("Couldn't reach any of those servers".into());
        let mut got = None;
        for cand in &candidates {
            let attempt = async {
                let server = lodestone_beacon_client::discover::discover(cand).await.map_err(Fail)?;
                let c = app.servers.open(&server).map_err(Fail)?;
                let name = c.recover(&id).await?;
                Ok::<_, Fail>((server, c, name))
            }
            .await;
            match attempt {
                Ok(x) => { got = Some(x); break; }
                Err(e) => last = e,
            }
        }
        let Some((server, c, name)) = got else { return Err(last) };
        username = name;
        install_identity(&app, lodestone_beacon_client::identity::Identity::from_seed(id.seed()), username.clone())?;
        let _ = c.sync().await;
        (restored, failed) = crate::vault::restore_from(&app, &c).await;
        restored.insert(0, server);
    } else {
        if !valid_username(&username) {
            return Err(Fail("Usernames need 2 to 32 characters: a-z, 0-9, _ . -".into()));
        }
        install_identity(&app, id, username.clone())?;
    }
    Ok(Json(json!({ "fingerprint": fingerprint, "username": username, "restored": restored, "failed": failed })))
}

/// Your recovery code (identity plus up to three of your servers), to show as a QR code or save. Only on request.
async fn identity_recovery(State(app): State<Shared>) -> R {
    let seed = {
        let guard = app.identity.lock().unwrap();
        guard.as_ref().ok_or_else(|| Fail("No identity yet".into()))?.0.seed()
    };
    let mut text = format!("{RECOVERY_PREFIX}|{}", lodestone_beacon_client::server::b64(&seed));
    for (url, _) in app.servers.all().into_iter().filter(|(_, c)| c.username().is_some()).take(3) {
        text.push('|');
        text.push_str(&url);
    }
    Ok(Json(json!({ "text": text })))
}

async fn identity_phrase(State(app): State<Shared>) -> R {
    let guard = app.identity.lock().unwrap();
    let (id, _) = guard.as_ref().ok_or_else(|| Fail("No identity yet".into()))?;
    Ok(Json(json!({ "phrase": id.phrase() })))
}

#[derive(Deserialize)]
struct RecoverReq {
    server: String,
}

/// On a PC with your restored identity: get into your existing account on a server you were on, no approval needed.
async fn recover(State(app): State<Shared>, Json(r): Json<RecoverReq>) -> R {
    let (_, identity) = my_identity(&app)?;
    let server = lodestone_beacon_client::discover::discover(&r.server).await.map_err(Fail)?;
    let c = app.servers.open(&server).map_err(Fail)?;
    if c.username().is_some() {
        return Err(Fail("This PC already has an account on that server".into()));
    }
    let username = c.recover(&identity).await?;
    let _ = c.sync().await;
    // The servers you used before come back too, from the list saved on this one.
    let (restored, failed) = crate::vault::restore_from(&app, &c).await;
    let _ = app.events.send(json!({ "type": "state" }).to_string());
    Ok(Json(json!({ "server": server, "username": username, "restored": restored, "failed": failed })))
}

#[derive(Deserialize)]
struct QrQuery {
    text: String,
}

/// A QR code (SVG) for some text, drawn here so nothing is sent anywhere.
async fn qr(Query(q): Query<QrQuery>) -> Response {
    if q.text.len() > 400 {
        return StatusCode::BAD_REQUEST.into_response();
    }
    let Ok(code) = qrcode::QrCode::new(q.text.as_bytes()) else { return StatusCode::BAD_REQUEST.into_response() };
    let svg = code.render::<qrcode::render::svg::Color>().min_dimensions(220, 220).quiet_zone(true).dark_color(qrcode::render::svg::Color("#000000")).light_color(qrcode::render::svg::Color("#ffffff")).build();
    let mut r = Response::new(Body::from(svg));
    r.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_static("image/svg+xml"));
    r.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    r
}

/// Your Steam and Epic friends, through the bridge (needs the friends:read permission in Lodestone).
async fn friends(State(app): State<Shared>) -> R {
    Ok(Json(json!({ "friends": app.bridge.request("friends", json!({})).await.map_err(Fail)? })))
}

#[derive(Deserialize)]
struct InviteFriendReq {
    server: String,
    community: String,
}

/// Make a single-use invite for a friend: the message to send them. The page shows it, copies it when
/// you click (the reliable way to set the clipboard), then asks Lodestone to open their chat.
async fn invite_friend(State(app): State<Shared>, Json(r): Json<InviteFriendReq>) -> R {
    let c = client(&app, &r.server)?;
    ensure_signed_in(&c).await?;
    let inv = c.create_invite(&r.community, 1, 7 * 24 * 3600).await?;
    let link = inv["link"].as_str().unwrap_or_default();
    Ok(Json(json!({ "link": link, "text": format!("Join me on Lodestone Beacon: {link}") })))
}

#[derive(Deserialize)]
struct OpenChatReq {
    store: String,
    id: String,
    text: String,
}

/// Ask Lodestone to open a friend's chat (it also copies the text, and checks everything it's given).
async fn open_chat(State(app): State<Shared>, Json(r): Json<OpenChatReq>) -> R {
    app.bridge.request("open_chat", json!({ "store": r.store, "id": r.id, "text": r.text })).await.map_err(Fail)?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct OpenSpotifyReq {
    track_id: String,
}

async fn open_spotify(State(app): State<Shared>, Json(r): Json<OpenSpotifyReq>) -> R {
    app.bridge.request("open_spotify", json!({ "track_id": r.track_id })).await.map_err(Fail)?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct ManageReq {
    server: String,
    method: String,
    path: String,
    #[serde(default)]
    body: Option<Value>,
}

/// Community settings calls (profile, channels, roles, bans, invites), passed to the server with this
/// device's session. Only these server paths are allowed, and the server checks each permission itself.
async fn manage(State(app): State<Shared>, Json(r): Json<ManageReq>) -> R {
    let ok_path = (r.path.starts_with("/v1/communities/") || r.path.starts_with("/v1/channels/") || r.path.starts_with("/v1/categories/")) && !r.path.contains("..") && !r.path.contains("/messages");
    if !ok_path || !["GET", "PATCH", "PUT", "POST", "DELETE"].contains(&r.method.as_str()) {
        return Err(Fail("Not a settings request".into()));
    }
    let c = client(&app, &r.server)?;
    ensure_signed_in(&c).await?;
    let v = c.server.call(&r.method, &r.path, r.body).await?;
    let _ = app.events.send(json!({ "type": "state" }).to_string());
    Ok(Json(v))
}

#[derive(Deserialize)]
struct IconQuery {
    server: String,
    community: String,
}

/// A community's icon, fetched from its server for the page.
async fn icon(State(app): State<Shared>, Query(q): Query<IconQuery>) -> Response {
    community_image(&app, q, "icon").await
}

/// A community's banner, fetched the same way.
async fn banner(State(app): State<Shared>, Query(q): Query<IconQuery>) -> Response {
    community_image(&app, q, "banner").await
}

async fn community_image(app: &Shared, q: IconQuery, what: &str) -> Response {
    let Ok(c) = client(app, &q.server) else { return StatusCode::NOT_FOUND.into_response() };
    if ensure_signed_in(&c).await.is_err() || !q.community.bytes().all(|b| b.is_ascii_hexdigit()) {
        return StatusCode::NOT_FOUND.into_response();
    }
    match c.server.get_raw(&format!("/v1/communities/{}/{what}", q.community)).await {
        Ok((bytes, kind)) if kind.starts_with("image/") && !kind.contains("svg") => {
            let mut r = Response::new(Body::from(bytes));
            r.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_str(&kind).unwrap_or(HeaderValue::from_static("image/png")));
            r.headers_mut().insert("x-content-type-options", HeaderValue::from_static("nosniff"));
            r.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
            r
        }
        _ => StatusCode::NOT_FOUND.into_response(),
    }
}

#[derive(Deserialize)]
struct SetIcon {
    server: String,
    community: String,
    /// The image, base64.
    data: String,
}

async fn set_icon(State(app): State<Shared>, Json(r): Json<SetIcon>) -> R {
    put_community_image(&app, r, "icon").await
}

async fn set_banner(State(app): State<Shared>, Json(r): Json<SetIcon>) -> R {
    put_community_image(&app, r, "banner").await
}

/// The setup guide's "Start it for me": run a server on this computer only (see local.rs).
async fn local_server() -> R {
    let (server, code) = crate::local::start(&crate::data_dir().join("local-server")).await.map_err(Fail)?;
    Ok(Json(json!({ "server": server, "code": code })))
}

#[derive(Deserialize)]
struct ProbeReq {
    server: String,
}

/// The setup guide's "is it reachable?" check: asks what was typed for its Beacon details (nothing is sent but the request).
async fn probe(Json(r): Json<ProbeReq>) -> R {
    let url = lodestone_beacon_client::discover::discover(&r.server).await.map_err(Fail)?;
    Ok(Json(json!({ "server": url })))
}

async fn put_community_image(app: &Shared, r: SetIcon, what: &str) -> R {
    let c = client(app, &r.server)?;
    ensure_signed_in(&c).await?;
    if !r.community.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(Fail("Bad community".into()));
    }
    let bytes = lodestone_beacon_client::server::unb64(&r.data).ok_or_else(|| Fail("Bad image".into()))?;
    c.server.put_raw(&format!("/v1/communities/{}/{what}", r.community), bytes).await?;
    let _ = app.events.send(json!({ "type": "state" }).to_string());
    Ok(Json(json!({ "ok": true })))
}

/// Live updates for the page, as newline-separated JSON (read with fetch, so the secret stays in a header).
async fn events(State(app): State<Shared>) -> Response {
    let rx = app.events.subscribe();
    let stream = futures_util::stream::unfold(rx, |mut rx| async move {
        loop {
            match rx.recv().await {
                Ok(e) => return Some((Ok::<_, std::io::Error>(format!("{e}\n")), rx)),
                Err(tokio::sync::broadcast::error::RecvError::Lagged(n)) => {
                    eprintln!("beacon: page fell behind, {n} events skipped");
                    continue;
                }
                Err(_) => return None,
            }
        }
    });
    let hello = futures_util::stream::once(async { Ok::<_, std::io::Error>("{\"type\":\"hello\"}\n".to_string()) });
    let mut r = Response::new(Body::from_stream(hello.chain(stream)));
    r.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_static("application/x-ndjson"));
    r.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    r
}

#[cfg(test)]
mod tests {
    #[test]
    fn reads_invite_links() {
        assert_eq!(super::parse_link("https://beacon.invalid/join/abc123"), Some(("https://beacon.invalid".into(), "abc123".into())));
        assert_eq!(super::parse_link(" http://127.0.0.1:8080/join/xyz/ "), Some(("http://127.0.0.1:8080".into(), "xyz".into())));
        assert_eq!(super::parse_link("https://beacon.invalid/"), None);
        assert_eq!(super::parse_link("https://x/join/a/b"), None);
    }
}

// Calls (see voice.rs).

async fn voice_status(State(app): State<Shared>) -> R {
    Ok(Json(crate::voice::status(&app).await))
}

#[derive(Deserialize)]
struct VoiceJoin {
    server: String,
    channel: String,
    #[serde(default)]
    muted: bool,
    #[serde(default)]
    deafened: bool,
}

async fn voice_join(State(app): State<Shared>, Json(r): Json<VoiceJoin>) -> R {
    let c = client(&app, &r.server)?;
    ensure_signed_in(&c).await?;
    let v = crate::voice::join(&app, c, &r.server, &r.channel, r.muted, r.deafened).await.map_err(Fail)?;
    let _ = app.events.send(json!({ "type": "state" }).to_string());
    Ok(Json(v))
}

async fn voice_leave(State(app): State<Shared>) -> R {
    crate::voice::leave(&app).await;
    let _ = app.events.send(json!({ "type": "state" }).to_string());
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct VoiceState {
    muted: bool,
    deafened: bool,
}

async fn voice_state(State(app): State<Shared>, Json(r): Json<VoiceState>) -> R {
    crate::voice::set_state(&app, r.muted, r.deafened).await.map_err(Fail)?;
    Ok(Json(json!({ "ok": true })))
}

async fn voice_devices(State(app): State<Shared>) -> R {
    let list = crate::voice::devices(&app).await.map_err(Fail)?;
    Ok(Json(json!({ "devices": list, "apps": crate::voice::sound_apps().await })))
}

async fn voice_settings(State(app): State<Shared>, Json(r): Json<crate::voice::Settings>) -> R {
    let before = app.voice.settings().share_sound;
    app.voice.set_settings(r).map_err(Fail)?;
    if app.voice.settings().share_sound != before {
        crate::voice::share_sound_changed(&app).await;
    }
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct ChimeQuery {
    #[serde(default)]
    pack: Option<String>,
    #[serde(default)]
    kind: Option<String>,
}

async fn voice_chime_preview(State(app): State<Shared>, Query(q): Query<ChimeQuery>) -> Result<Response, Fail> {
    let pack = q.pack.unwrap_or_else(|| app.voice.settings().chime_sound);
    let joined = q.kind.as_deref() != Some("leave");
    let wav = app.voice.preview_chime_wav(&pack, joined).map_err(Fail)?;
    let mut r = Response::new(Body::from(wav));
    r.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_static("audio/wav"));
    r.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    Ok(r)
}

async fn voice_chime_upload(State(app): State<Shared>, Query(q): Query<ChimeQuery>, bytes: axum::body::Bytes) -> R {
    let joined = match q.kind.as_deref() {
        Some("join") => true,
        Some("leave") => false,
        _ => return Err(Fail("Choose join or leave".into())),
    };
    app.voice.set_custom_chime(joined, &bytes).map_err(Fail)?;
    Ok(Json(json!({
        "ok": true,
        "custom_chimes": { "join": app.voice.has_custom_chime(true), "leave": app.voice.has_custom_chime(false) }
    })))
}

async fn voice_chime_delete(State(app): State<Shared>, Query(q): Query<ChimeQuery>) -> R {
    let joined = match q.kind.as_deref() {
        Some("join") => true,
        Some("leave") => false,
        _ => return Err(Fail("Choose join or leave".into())),
    };
    app.voice.clear_custom_chime(joined).map_err(Fail)?;
    Ok(Json(json!({
        "ok": true,
        "custom_chimes": { "join": app.voice.has_custom_chime(true), "leave": app.voice.has_custom_chime(false) }
    })))
}

#[derive(Deserialize)]
struct OnOff {
    on: bool,
}

async fn voice_test(State(app): State<Shared>, Json(r): Json<OnOff>) -> R {
    let a = app.clone();
    tokio::task::spawn_blocking(move || crate::voice::mic_test(&a, r.on)).await?.map_err(Fail)?;
    Ok(Json(json!({ "ok": true })))
}

async fn voice_ptt(State(app): State<Shared>, Json(r): Json<OnOff>) -> R {
    crate::voice::ptt(&app, r.on);
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct ShareReq {
    on: bool,
    #[serde(default)]
    source: Option<String>,
}

async fn voice_share(State(app): State<Shared>, Json(r): Json<ShareReq>) -> R {
    if r.on { crate::voice::start_share(&app, r.source).await } else { crate::voice::stop_share(&app).await }.map_err(Fail)?;
    Ok(Json(json!({ "ok": true })))
}

async fn voice_screens(State(_app): State<Shared>) -> R {
    let list = tokio::task::spawn_blocking(crate::voice::screen_sources).await?;
    Ok(Json(json!({ "sources": list })))
}

#[derive(Deserialize)]
struct WatchReq {
    slot: usize,
    on: bool,
}

async fn voice_watch(State(app): State<Shared>, Json(r): Json<WatchReq>) -> R {
    crate::voice::watch(&app, r.slot, r.on).await.map_err(Fail)?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct StreamMuteReq {
    slot: usize,
    muted: bool,
}

async fn voice_stream_mute(State(app): State<Shared>, Json(r): Json<StreamMuteReq>) -> R {
    crate::voice::set_stream_muted(&app, r.slot, r.muted).map_err(Fail)?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct SlotQuery {
    slot: usize,
    #[serde(default)]
    cam: bool,
}

async fn voice_camera(State(app): State<Shared>, Json(r): Json<OnOff>) -> R {
    crate::voice::set_camera(&app, r.on).await.map_err(Fail)?;
    Ok(Json(json!({ "ok": true })))
}

async fn voice_see_cameras(State(app): State<Shared>, Json(r): Json<OnOff>) -> R {
    crate::voice::see_cameras(&app, r.on).await.map_err(Fail)?;
    Ok(Json(json!({ "ok": true })))
}

async fn voice_cameras(State(_app): State<Shared>) -> R {
    Ok(Json(json!({ "cameras": crate::voice::cameras().await.map_err(Fail)? })))
}

async fn voice_app(State(app): State<Shared>, Json(body): Json<Value>) -> R {
    crate::voice::send_data(&app, body).await.map_err(Fail)?;
    Ok(Json(json!({ "ok": true })))
}

// ---------- Jellyfin ----------

#[derive(serde::Serialize, Deserialize, Clone, Default)]
struct JellyfinCfg {
    url: String,
    token: String,
    user_id: String,
    username: String,
}

fn load_jellyfin(app: &Shared) -> Option<JellyfinCfg> {
    std::fs::read_to_string(app.servers.jellyfin_file())
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .filter(|c: &JellyfinCfg| !c.url.is_empty() && !c.token.is_empty() && !c.user_id.is_empty())
}

async fn jellyfin_config(State(app): State<Shared>) -> R {
    match load_jellyfin(&app) {
        Some(c) => Ok(Json(json!({ "connected": true, "url": c.url, "username": c.username }))),
        None => Ok(Json(json!({ "connected": false }))),
    }
}

async fn jellyfin_logout(State(app): State<Shared>) -> R {
    let _ = std::fs::remove_file(app.servers.jellyfin_file());
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct JellyfinLoginReq {
    url: String,
    #[serde(default)]
    username: String,
    #[serde(default)]
    password: String,
    #[serde(default)]
    api_key: String,
}

fn jf_auth_header(token: Option<&str>) -> String {
    let base = format!(
        "MediaBrowser Client=\"Lodestone Beacon\", Device=\"Desktop\", DeviceId=\"lodestone-beacon\", Version=\"{}\"",
        env!("CARGO_PKG_VERSION")
    );
    match token {
        Some(t) if !t.is_empty() => format!("{base}, Token=\"{t}\""),
        _ => base,
    }
}

async fn jellyfin_login(State(app): State<Shared>, Json(r): Json<JellyfinLoginReq>) -> R {
    let url = r.url.trim().trim_end_matches('/').to_string();
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err(Fail("Enter a full Jellyfin URL (http:// or https://)".into()));
    }
    let client = reqwest::Client::new();
    let auth_hdr = jf_auth_header(None);
    let (token, user_id, uname) = if !r.api_key.trim().is_empty() {
        let key = r.api_key.trim().to_string();
        let resp = client
            .get(format!("{url}/Users"))
            .header("Authorization", format!("{auth_hdr}, Token=\"{key}\""))
            .header("X-Emby-Token", &key)
            .send()
            .await
            .map_err(|e| Fail(format!("Couldn't reach Jellyfin: {e}")))?;
        if !resp.status().is_success() {
            return Err(Fail(format!("Jellyfin API key failed ({})", resp.status())));
        }
        let users: Value = resp.json().await.map_err(|e| Fail(e.to_string()))?;
        let want = r.username.trim();
        let u = users
            .as_array()
            .and_then(|arr| {
                if want.is_empty() {
                    arr.first()
                } else {
                    arr.iter().find(|u| u["Name"].as_str().is_some_and(|n| n.eq_ignore_ascii_case(want)))
                }
            })
            .ok_or_else(|| Fail("No matching Jellyfin user found for that API key".into()))?;
        let id = u["Id"].as_str().ok_or_else(|| Fail("Missing User Id".into()))?.to_string();
        let name = u["Name"].as_str().unwrap_or(want).to_string();
        (key, id, name)
    } else {
        let resp = client
            .post(format!("{url}/Users/AuthenticateByName"))
            .header("Authorization", &auth_hdr)
            .header("X-Emby-Authorization", &auth_hdr)
            .json(&json!({ "Username": r.username.trim(), "Pw": r.password }))
            .send()
            .await
            .map_err(|e| Fail(format!("Couldn't reach Jellyfin: {e}")))?;
        if !resp.status().is_success() {
            let st = resp.status();
            let txt = resp.text().await.unwrap_or_default();
            let detail = txt.trim().chars().take(120).collect::<String>();
            return Err(Fail(if detail.is_empty() {
                format!("Jellyfin sign-in failed ({st})")
            } else {
                format!("Jellyfin sign-in failed ({st}): {detail}")
            }));
        }
        let body: Value = resp.json().await.map_err(|e| Fail(e.to_string()))?;
        let token = body["AccessToken"].as_str().ok_or_else(|| Fail("Missing AccessToken".into()))?.to_string();
        let user_id = body["User"]["Id"].as_str().ok_or_else(|| Fail("Missing User.Id".into()))?.to_string();
        let name = body["User"]["Name"].as_str().unwrap_or(r.username.trim()).to_string();
        (token, user_id, name)
    };
    let cfg = JellyfinCfg { url: url.clone(), token, user_id, username: uname };
    let path = app.servers.jellyfin_file();
    std::fs::write(&path, serde_json::to_string(&cfg).unwrap_or_default()).map_err(|e| Fail(e.to_string()))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
    }
    Ok(Json(json!({ "ok": true, "url": url, "username": cfg.username })))
}

#[derive(Deserialize)]
struct JellyfinItemsQuery {
    #[serde(default)]
    q: String,
    #[serde(default)]
    parent_id: String,
}

async fn jellyfin_views(State(app): State<Shared>) -> R {
    let cfg = load_jellyfin(&app).ok_or_else(|| Fail("Sign in to Jellyfin first".into()))?;
    let url = format!("{}/Users/{}/Views", cfg.url, cfg.user_id);
    let resp = reqwest::Client::new()
        .get(url)
        .header("Authorization", jf_auth_header(Some(&cfg.token)))
        .header("X-Emby-Token", &cfg.token)
        .send()
        .await
        .map_err(|e| Fail(format!("Jellyfin error: {e}")))?;
    if !resp.status().is_success() {
        return Err(Fail(format!("Jellyfin returned {}", resp.status())));
    }
    let v: Value = resp.json().await.map_err(|e| Fail(e.to_string()))?;
    let views: Vec<Value> = v["Items"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|it| !matches!(it["CollectionType"].as_str(), Some("music" | "books" | "playlists")))
        .map(|it| json!({
            "id": it["Id"],
            "name": it["Name"],
            "kind": it["CollectionType"].as_str().unwrap_or(""),
        }))
        .collect();
    Ok(Json(json!({ "views": views })))
}

#[derive(Deserialize)]
struct JellyfinImageQuery {
    item: String,
}

async fn jellyfin_image(State(app): State<Shared>, Query(q): Query<JellyfinImageQuery>) -> Response {
    let Some(cfg) = load_jellyfin(&app) else { return StatusCode::UNAUTHORIZED.into_response() };
    let item = q.item.trim();
    if item.is_empty() || !item.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') {
        return StatusCode::BAD_REQUEST.into_response();
    }
    let url = format!("{}/Items/{item}/Images/Primary?maxWidth=360&quality=85", cfg.url);
    let Ok(resp) = reqwest::Client::new()
        .get(url)
        .header("Authorization", jf_auth_header(Some(&cfg.token)))
        .header("X-Emby-Token", &cfg.token)
        .send()
        .await
    else {
        return StatusCode::BAD_GATEWAY.into_response();
    };
    if !resp.status().is_success() {
        return StatusCode::NOT_FOUND.into_response();
    }
    let ct = resp.headers().get(reqwest::header::CONTENT_TYPE).and_then(|v| v.to_str().ok()).unwrap_or("image/jpeg").to_string();
    let Ok(bytes) = resp.bytes().await else { return StatusCode::BAD_GATEWAY.into_response() };
    let mut r = Response::new(Body::from(bytes));
    if let Ok(v) = HeaderValue::from_str(&ct) {
        r.headers_mut().insert(header::CONTENT_TYPE, v);
    }
    r.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("private, max-age=3600"));
    r
}

async fn jellyfin_items(State(app): State<Shared>, Query(q): Query<JellyfinItemsQuery>) -> R {
    let cfg = load_jellyfin(&app).ok_or_else(|| Fail("Sign in to Jellyfin first".into()))?;
    let client = reqwest::Client::new();
    let mut url = if !q.q.trim().is_empty() {
        format!(
            "{}/Users/{}/Items?Recursive=true&IncludeItemTypes=Movie,Series,Episode&Fields=MediaSources,Overview&Limit=60&SortBy=SortName&SortOrder=Ascending",
            cfg.url, cfg.user_id
        )
    } else if !q.parent_id.trim().is_empty() {
        let pid = percent_encode(q.parent_id.trim());
        format!(
            "{}/Users/{}/Items?ParentId={pid}&Fields=MediaSources,Overview&Limit=100&SortBy=SortName&SortOrder=Ascending",
            cfg.url, cfg.user_id
        )
    } else {
        format!(
            "{}/Users/{}/Items?Recursive=true&IncludeItemTypes=Movie,Series,Episode&Fields=MediaSources,Overview&Limit=48&SortBy=DateCreated&SortOrder=Descending",
            cfg.url, cfg.user_id
        )
    };
    if !q.q.trim().is_empty() {
        url.push_str("&SearchTerm=");
        url.push_str(&percent_encode(q.q.trim()));
    }
    let resp = client
        .get(url)
        .header("Authorization", jf_auth_header(Some(&cfg.token)))
        .header("X-Emby-Token", &cfg.token)
        .send()
        .await
        .map_err(|e| Fail(format!("Jellyfin error: {e}")))?;
    if !resp.status().is_success() {
        return Err(Fail(format!("Jellyfin returned {}", resp.status())));
    }
    let v: Value = resp.json().await.map_err(|e| Fail(e.to_string()))?;
    let items: Vec<Value> = v["Items"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|it| {
            let ms = it["MediaSources"].as_array().and_then(|a| a.first());
            let source_id = ms.and_then(|m| m["Id"].as_str()).or_else(|| it["Id"].as_str()).unwrap_or_default();
            let subs: Vec<Value> = ms
                .and_then(|m| m["MediaStreams"].as_array())
                .into_iter()
                .flatten()
                .filter(|s| s["Type"] == "Subtitle")
                .map(|s| {
                    json!({
                        "index": s["Index"],
                        "title": s["DisplayTitle"].as_str().or_else(|| s["Language"].as_str()).unwrap_or("Subtitles"),
                        "language": s["Language"].as_str().unwrap_or("")
                    })
                })
                .collect();
            let audio_tracks: Vec<Value> = ms
                .and_then(|m| m["MediaStreams"].as_array())
                .into_iter()
                .flatten()
                .filter(|s| s["Type"] == "Audio")
                .map(|s| {
                    json!({
                        "index": s["Index"],
                        "title": s["DisplayTitle"].as_str().or_else(|| s["Language"].as_str()).unwrap_or("Audio"),
                        "language": s["Language"].as_str().unwrap_or(""),
                        "default": s["IsDefault"].as_bool().unwrap_or(false),
                    })
                })
                .collect();
            let duration = it["RunTimeTicks"].as_u64().map(|t| t / 10_000_000).unwrap_or(0);
            let has_image = it["ImageTags"]["Primary"].as_str().is_some();
            json!({
                "id": it["Id"],
                "name": it["Name"],
                "type": it["Type"].as_str().unwrap_or(""),
                "year": it["ProductionYear"],
                "series": it["SeriesName"],
                "season": it["ParentIndexNumber"],
                "episode": it["IndexNumber"],
                "duration": duration,
                "has_image": has_image,
                "source": source_id,
                "subtitles": subs,
                "audio_tracks": audio_tracks,
            })
        })
        .collect();
    Ok(Json(json!({ "items": items, "url": cfg.url, "token": cfg.token })))
}

#[derive(Deserialize)]
struct JellyfinStreamQuery {
    url: String,
    item: String,
    source: String,
    token: String,
    audio: Option<i64>,
    start: Option<f64>,
    sid: Option<String>,
}

async fn jellyfin_stream(Query(q): Query<JellyfinStreamQuery>, headers: axum::http::HeaderMap) -> Response {
    use std::sync::atomic::{AtomicU64, Ordering};
    static JF_SEQ: AtomicU64 = AtomicU64::new(1);
    let base = q.url.trim_end_matches('/');
    if !(base.starts_with("http://") || base.starts_with("https://")) {
        return StatusCode::BAD_REQUEST.into_response();
    }
    let session_id = q.sid.as_deref()
        .filter(|s| !s.is_empty() && s.len() <= 64 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'))
        .map(String::from)
        .unwrap_or_else(|| {
            let seq = JF_SEQ.fetch_add(1, Ordering::Relaxed);
            let now_ms = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_millis())
                .unwrap_or(0);
            format!("lb-{now_ms:x}-{seq}")
        });
    let device_id = format!("lodestone-beacon-{session_id}");
    let auth_hdr = format!(
        "MediaBrowser Client=\"Lodestone Beacon\", Device=\"Desktop\", DeviceId=\"{device_id}\", Version=\"{}\", Token=\"{}\"",
        env!("CARGO_PKG_VERSION"),
        q.token
    );
    let client = reqwest::Client::new();
    // Request H.264/AAC MP4 so browsers (WebKitGTK/WebView2) can decode MKV/HEVC/AC3 sources;
    // AllowVideoStreamCopy/AllowAudioStreamCopy still direct-streams compatible MP4s without re-encoding
    // unless an explicit audio track or start offset requires remuxing/transcoding.
    let has_audio = q.audio.is_some_and(|i| i >= 0);
    let has_start = q.start.is_some_and(|s| s.is_finite() && s >= 1.0);
    let (audio_q, allow_audio_copy) = match q.audio.filter(|&i| i >= 0) {
        Some(i) => (format!("&AudioStreamIndex={i}"), "false"),
        None => (String::new(), "true"),
    };
    let start_q = match q.start.filter(|&s| s.is_finite() && s >= 1.0) {
        Some(s) => format!("&StartTimeTicks={}", (s * 10_000_000.0) as u64),
        None => String::new(),
    };
    let static_q = if has_audio || has_start { "&Static=false" } else { "" };
    let allow_video_copy = if has_start { "false" } else { "true" };
    let target = format!(
        "{base}/Videos/{}/stream.mp4?MediaSourceId={}&PlaySessionId={session_id}&DeviceId={device_id}&VideoCodec=h264&AudioCodec=aac&MaxAudioChannels=2&TranscodingMaxAudioChannels=2&VideoBitrate=10000000&AudioBitrate=320000&AllowVideoStreamCopy={allow_video_copy}&AllowAudioStreamCopy={allow_audio_copy}{static_q}{audio_q}{start_q}&api_key={}",
        q.item, q.source, q.token
    );
    let mut req = client
        .get(target)
        .header("Authorization", &auth_hdr)
        .header("X-Emby-Token", &q.token);
    if let Some(range) = headers.get(header::RANGE).and_then(|v| v.to_str().ok()) {
        req = req.header("Range", range);
    }
    let Ok(resp) = req.send().await else { return StatusCode::BAD_GATEWAY.into_response() };
    let status = StatusCode::from_u16(resp.status().as_u16()).unwrap_or(StatusCode::OK);
    let ct = resp.headers().get(reqwest::header::CONTENT_TYPE).and_then(|v| v.to_str().ok()).unwrap_or("video/mp4").to_string();
    let cr = resp.headers().get(reqwest::header::CONTENT_RANGE).and_then(|v| v.to_str().ok()).map(String::from);
    let cl = resp.headers().get(reqwest::header::CONTENT_LENGTH).and_then(|v| v.to_str().ok()).map(String::from);
    let ar = resp.headers().get(reqwest::header::ACCEPT_RANGES).and_then(|v| v.to_str().ok()).map(String::from);
    let stream = futures_util::stream::unfold(resp, |mut resp| async move {
        match resp.chunk().await {
            Ok(Some(b)) => Some((Ok::<_, std::io::Error>(b), resp)),
            _ => None,
        }
    });
    let mut r = Response::new(Body::from_stream(stream));
    *r.status_mut() = status;
    let h = r.headers_mut();
    if let Ok(v) = HeaderValue::from_str(&ct) {
        h.insert(header::CONTENT_TYPE, v);
    }
    if let Some(v) = cr.and_then(|s| HeaderValue::from_str(&s).ok()) {
        h.insert(header::CONTENT_RANGE, v);
    }
    if let Some(v) = cl.and_then(|s| HeaderValue::from_str(&s).ok()) {
        h.insert(header::CONTENT_LENGTH, v);
    }
    if let Some(v) = ar.and_then(|s| HeaderValue::from_str(&s).ok()) {
        h.insert(header::ACCEPT_RANGES, v);
    }
    h.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    r
}

#[derive(Deserialize)]
struct JellyfinSubQuery {
    url: String,
    item: String,
    source: String,
    index: i64,
    token: String,
}

async fn jellyfin_subtitles(Query(q): Query<JellyfinSubQuery>) -> Response {
    let base = q.url.trim_end_matches('/');
    if !(base.starts_with("http://") || base.starts_with("https://")) {
        return StatusCode::BAD_REQUEST.into_response();
    }
    let target = format!("{base}/Videos/{}/{}/Subtitles/{}/Stream.vtt?api_key={}", q.item, q.source, q.index, q.token);
    let Ok(resp) = reqwest::Client::new()
        .get(target)
        .header("Authorization", jf_auth_header(Some(&q.token)))
        .header("X-Emby-Token", &q.token)
        .send()
        .await else { return StatusCode::BAD_GATEWAY.into_response() };
    let Ok(bytes) = resp.bytes().await else { return StatusCode::BAD_GATEWAY.into_response() };
    let mut r = Response::new(Body::from(bytes));
    r.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_static("text/vtt; charset=utf-8"));
    r.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    r
}

// ---------- YouTube search (for Watch Together) ----------

#[derive(Deserialize)]
struct YtSearchQuery {
    #[serde(default)]
    q: String,
}

fn percent_encode(s: &str) -> String {
    s.bytes()
        .flat_map(|b| {
            if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) {
                vec![b as char]
            } else if b == b' ' {
                vec!['+']
            } else {
                format!("%{b:02X}").chars().collect()
            }
        })
        .collect()
}

fn collect_yt_videos(v: &Value, out: &mut Vec<Value>) {
    if out.len() >= 24 {
        return;
    }
    match v {
        Value::Object(map) => {
            if let Some(vr) = map.get("videoRenderer") {
                if let Some(id) = vr["videoId"].as_str() {
                    if !out.iter().any(|x| x["id"] == id) {
                        let title = vr["title"]["runs"].as_array().and_then(|a| a.first()).and_then(|r| r["text"].as_str()).unwrap_or("Video");
                        let channel = vr["ownerText"]["runs"].as_array().and_then(|a| a.first()).and_then(|r| r["text"].as_str()).unwrap_or("");
                        let duration = vr["lengthText"]["simpleText"].as_str().unwrap_or("");
                        out.push(json!({
                            "id": id,
                            "title": title,
                            "channel": channel,
                            "duration": duration,
                            "thumb": format!("https://i.ytimg.com/vi/{id}/mqdefault.jpg"),
                        }));
                    }
                }
            }
            for val in map.values() {
                collect_yt_videos(val, out);
            }
        }
        Value::Array(arr) => {
            for val in arr {
                collect_yt_videos(val, out);
            }
        }
        _ => {}
    }
}

async fn youtube_search(Query(q): Query<YtSearchQuery>) -> R {
    let query = if q.q.trim().is_empty() { "gaming" } else { q.q.trim() };
    let url = format!("https://www.youtube.com/results?search_query={}", percent_encode(query));
    let html = reqwest::Client::new()
        .get(url)
        .header("User-Agent", "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36")
        .header("Accept-Language", "en-US,en;q=0.9")
        .send()
        .await
        .map_err(|e| Fail(format!("Couldn't reach YouTube: {e}")))?
        .text()
        .await
        .map_err(|e| Fail(e.to_string()))?;
    let marker = "var ytInitialData = ";
    let mut videos = Vec::new();
    if let Some(start) = html.find(marker) {
        let rest = &html[start + marker.len()..];
        if let Some(end) = rest.find("</script>") {
            let raw = rest[..end].trim().trim_end_matches(';');
            if let Ok(data) = serde_json::from_str::<Value>(raw) {
                collect_yt_videos(&data, &mut videos);
            }
        }
    }
    Ok(Json(json!({ "videos": videos })))
}

#[derive(serde::Serialize, Deserialize, Clone, Default)]
struct YoutubeCfg {
    mode: String,
    #[serde(default)]
    browser: String,
    #[serde(default)]
    cookie: String,
}

fn load_youtube(app: &Shared) -> Option<YoutubeCfg> {
    std::fs::read_to_string(app.servers.youtube_file())
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
}

fn in_flatpak() -> bool {
    std::path::Path::new("/.flatpak-info").exists()
}

fn has_yt_dlp() -> bool {
    if in_flatpak() {
        std::process::Command::new("flatpak-spawn")
            .args(["--host", "sh", "-c", "command -v yt-dlp >/dev/null 2>&1"])
            .status()
            .is_ok_and(|s| s.success())
    } else {
        std::process::Command::new("sh")
            .args(["-c", "command -v yt-dlp >/dev/null 2>&1"])
            .status()
            .is_ok_and(|s| s.success())
    }
}

async fn youtube_config(State(app): State<Shared>) -> R {
    let has_dlp = tokio::task::spawn_blocking(has_yt_dlp).await.unwrap_or(false);
    let has_bridge = app.bridge.connected();
    match load_youtube(&app) {
        Some(cfg) if cfg.mode == "browser" || cfg.mode == "cookies" => Ok(Json(json!({
            "signed_in": true,
            "mode": cfg.mode,
            "browser": cfg.browser,
            "has_yt_dlp": has_dlp,
            "has_bridge": has_bridge,
        }))),
        _ => Ok(Json(json!({
            "signed_in": false,
            "mode": "none",
            "browser": "",
            "has_yt_dlp": has_dlp,
            "has_bridge": has_bridge,
        }))),
    }
}

#[derive(Deserialize)]
struct YoutubeLoginReq {
    mode: String,
    #[serde(default)]
    browser: String,
    #[serde(default)]
    cookie: String,
}

async fn youtube_login(State(app): State<Shared>, Json(r): Json<YoutubeLoginReq>) -> R {
    let cfg = match r.mode.as_str() {
        "window" => {
            if !app.bridge.connected() {
                return Err(Fail("YouTube sign-in window requires running inside Lodestone".into()));
            }
            let v = app.bridge.request("youtube_login", json!({})).await.map_err(Fail)?;
            let c = v["cookie"].as_str().unwrap_or_default().trim().to_string();
            if c.is_empty() {
                return Err(Fail("No YouTube session cookies were returned".into()));
            }
            YoutubeCfg { mode: "cookies".into(), browser: String::new(), cookie: c }
        }
        "browser" => {
            let b = r.browser.trim().to_ascii_lowercase();
            if !matches!(b.as_str(), "firefox" | "chrome" | "chromium" | "brave" | "edge" | "vivaldi" | "opera") {
                return Err(Fail("Unsupported browser selected".into()));
            }
            if !tokio::task::spawn_blocking(has_yt_dlp).await.unwrap_or(false) {
                return Err(Fail("Browser cookie sign-in requires yt-dlp to be installed on your system".into()));
            }
            YoutubeCfg { mode: "browser".into(), browser: b, cookie: String::new() }
        }
        "cookies" => {
            let c = r.cookie.trim().to_string();
            if c.is_empty() || c.contains('\n') || c.contains('\r') {
                return Err(Fail("Paste a single-line Cookie header from youtube.com".into()));
            }
            YoutubeCfg { mode: "cookies".into(), browser: String::new(), cookie: c }
        }
        _ => return Err(Fail("Invalid YouTube sign-in mode".into())),
    };
    let path = app.servers.youtube_file();
    if let Some(p) = path.parent() {
        let _ = std::fs::create_dir_all(p);
    }
    let body = serde_json::to_string_pretty(&cfg).map_err(|e| Fail(e.to_string()))?;
    #[cfg(unix)]
    {
        use std::io::Write;
        use std::os::unix::fs::OpenOptionsExt;
        let mut f = std::fs::OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(true)
            .mode(0o600)
            .open(&path)
            .map_err(|e| Fail(e.to_string()))?;
        f.write_all(body.as_bytes()).map_err(|e| Fail(e.to_string()))?;
    }
    #[cfg(not(unix))]
    std::fs::write(&path, body).map_err(|e| Fail(e.to_string()))?;
    if let Some(c) = YT_STREAM_CACHE.get() {
        c.lock().unwrap().clear();
    }
    Ok(Json(json!({ "ok": true })))
}

async fn youtube_logout(State(app): State<Shared>) -> R {
    let _ = std::fs::remove_file(app.servers.youtube_file());
    if let Some(c) = YT_STREAM_CACHE.get() {
        c.lock().unwrap().clear();
    }
    Ok(Json(json!({ "ok": true })))
}

async fn resolve_with_yt_dlp(id: &str, cfg: Option<&YoutubeCfg>) -> Option<(String, String)> {
    let url = format!("https://www.youtube.com/watch?v={id}");
    let browser = cfg.filter(|c| c.mode == "browser" && !c.browser.is_empty()).map(|c| c.browser.clone());
    let cookie = cfg.filter(|c| c.mode == "cookies" && !c.cookie.is_empty()).map(|c| c.cookie.clone());
    tokio::task::spawn_blocking(move || {
        let mut args: Vec<String> = Vec::new();
        if in_flatpak() {
            args.push("--host".into());
            args.push("yt-dlp".into());
        }
        args.extend([
            "--no-playlist".into(),
            "--no-warnings".into(),
            "-g".into(),
            "-f".into(),
            "best[ext=mp4]/best".into(),
        ]);
        if let Some(b) = browser {
            args.push("--cookies-from-browser".into());
            args.push(b);
        } else if let Some(c) = cookie {
            args.push("--add-header".into());
            args.push(format!("Cookie:{c}"));
        }
        args.push(url);
        let prog = if in_flatpak() { "flatpak-spawn" } else { "yt-dlp" };
        let out = std::process::Command::new(prog).args(&args).output().ok()?;
        if !out.status.success() {
            return None;
        }
        let line = String::from_utf8_lossy(&out.stdout).lines().next()?.trim().to_string();
        if line.starts_with("https://") || line.starts_with("http://") {
            Some((line, "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36".into()))
        } else {
            None
        }
    })
    .await
    .ok()
    .flatten()
}

#[derive(Deserialize)]
struct YtStreamQuery {
    id: String,
}

static YT_STREAM_CACHE: std::sync::OnceLock<std::sync::Mutex<std::collections::HashMap<String, (String, String, std::time::Instant)>>> = std::sync::OnceLock::new();

async fn resolve_youtube_stream(client: &reqwest::Client, id: &str, cfg: Option<&YoutubeCfg>) -> Option<(String, String)> {
    let cache = YT_STREAM_CACHE.get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new()));
    if let Some((url, ua, at)) = cache.lock().unwrap().get(id).cloned() {
        if at.elapsed() < std::time::Duration::from_secs(600) {
            return Some((url, ua));
        }
    }
    let cookie = cfg.filter(|c| c.mode == "cookies" && !c.cookie.is_empty()).map(|c| c.cookie.as_str());
    let clients = [
        (
            "com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip",
            json!({
                "context": { "client": { "clientName": "ANDROID_VR", "clientVersion": "1.60.19", "androidSdkVersion": 32, "hl": "en", "gl": "US" } },
                "videoId": id
            }),
        ),
        (
            "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)",
            json!({
                "context": { "client": { "clientName": "IOS", "clientVersion": "20.10.4", "deviceMake": "Apple", "deviceModel": "iPhone16,2", "hl": "en", "gl": "US" } },
                "videoId": id
            }),
        ),
    ];
    for (ua, body) in clients {
        let mut req = client
            .post("https://www.youtube.com/youtubei/v1/player")
            .header("User-Agent", ua)
            .json(&body);
        if let Some(c) = cookie {
            req = req.header("Cookie", c);
        }
        let Ok(resp) = req.send().await else { continue };
        let Ok(v) = resp.json::<Value>().await else { continue };
        let formats = v["streamingData"]["formats"].as_array();
        let stream_url = formats
            .and_then(|arr| {
                arr.iter()
                    .filter(|f| f["url"].as_str().is_some() && f["mimeType"].as_str().is_some_and(|m| m.starts_with("video/mp4")))
                    .max_by_key(|f| f["height"].as_u64().unwrap_or(0))
                    .or_else(|| arr.iter().find(|f| f["url"].as_str().is_some()))
                    .and_then(|f| f["url"].as_str())
            })
            .map(String::from);
        if let Some(url) = stream_url {
            let ua_s = ua.to_string();
            cache.lock().unwrap().insert(id.to_string(), (url.clone(), ua_s.clone(), std::time::Instant::now()));
            return Some((url, ua_s));
        }
    }
    if let Some((url, ua)) = resolve_with_yt_dlp(id, cfg).await {
        cache.lock().unwrap().insert(id.to_string(), (url.clone(), ua.clone(), std::time::Instant::now()));
        return Some((url, ua));
    }
    None
}

async fn youtube_stream(State(app): State<Shared>, Query(q): Query<YtStreamQuery>, headers: axum::http::HeaderMap) -> Response {
    let id = q.id.trim();
    if id.len() != 11 || !id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') {
        return StatusCode::BAD_REQUEST.into_response();
    }
    let client = reqwest::Client::new();
    let cfg = load_youtube(&app);
    let Some((stream_url, ua)) = resolve_youtube_stream(&client, id, cfg.as_ref()).await else {
        return StatusCode::NOT_FOUND.into_response();
    };
    let mut req = client.get(&stream_url).header("User-Agent", &ua);
    if let Some(range) = headers.get(header::RANGE).and_then(|v| v.to_str().ok()) {
        req = req.header("Range", range);
    }
    let Ok(vid_resp) = req.send().await else { return StatusCode::BAD_GATEWAY.into_response() };
    // If a cached URL expired or returned 403, drop it from cache so the next request re-resolves.
    if vid_resp.status() == reqwest::StatusCode::FORBIDDEN {
        if let Some(c) = YT_STREAM_CACHE.get() {
            c.lock().unwrap().remove(id);
        }
    }
    let status = StatusCode::from_u16(vid_resp.status().as_u16()).unwrap_or(StatusCode::OK);
    let ct = vid_resp.headers().get(reqwest::header::CONTENT_TYPE).and_then(|v| v.to_str().ok()).unwrap_or("video/mp4").to_string();
    let cr = vid_resp.headers().get(reqwest::header::CONTENT_RANGE).and_then(|v| v.to_str().ok()).map(String::from);
    let cl = vid_resp.headers().get(reqwest::header::CONTENT_LENGTH).and_then(|v| v.to_str().ok()).map(String::from);
    let ar = vid_resp.headers().get(reqwest::header::ACCEPT_RANGES).and_then(|v| v.to_str().ok()).map(String::from);
    let stream = futures_util::stream::unfold(vid_resp, |mut r| async move {
        match r.chunk().await {
            Ok(Some(b)) => Some((Ok::<_, std::io::Error>(b), r)),
            _ => None,
        }
    });
    let mut r = Response::new(Body::from_stream(stream));
    *r.status_mut() = status;
    let h = r.headers_mut();
    if let Ok(v) = HeaderValue::from_str(&ct) {
        h.insert(header::CONTENT_TYPE, v);
    }
    if let Some(v) = cr.and_then(|s| HeaderValue::from_str(&s).ok()) {
        h.insert(header::CONTENT_RANGE, v);
    }
    if let Some(v) = cl.and_then(|s| HeaderValue::from_str(&s).ok()) {
        h.insert(header::CONTENT_LENGTH, v);
    }
    if let Some(v) = ar.and_then(|s| HeaderValue::from_str(&s).ok()) {
        h.insert(header::ACCEPT_RANGES, v);
    }
    h.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    r
}

// ---------- Emulator Play Together (via Lodestone bridge) ----------

async fn emu_library(State(app): State<Shared>) -> R {
    let v = app.bridge.request("emu_library", json!({})).await.map_err(Fail)?;
    Ok(Json(v))
}

#[derive(Deserialize)]
struct EmuLaunchReq {
    id: String,
}

async fn emu_launch(State(app): State<Shared>, Json(r): Json<EmuLaunchReq>) -> R {
    app.bridge.request("launch_game", json!({ "id": r.id })).await.map_err(Fail)?;
    Ok(Json(json!({ "ok": true })))
}

// ---------- GIPHY (server searches with admin key; client downloads, encrypts & sends) ----------

#[derive(Deserialize)]
struct GiphySearchReq {
    server: String,
    #[serde(default)]
    q: String,
}

async fn giphy_search(State(app): State<Shared>, Query(r): Query<GiphySearchReq>) -> R {
    let c = client(&app, &r.server)?;
    ensure_signed_in(&c).await?;
    let v = c.server.get(&format!("/v1/giphy/search?q={}", percent_encode(r.q.trim()))).await?;
    Ok(Json(v))
}

#[derive(Deserialize)]
struct GiphySendReq {
    server: String,
    channel: String,
    url: String,
    #[serde(default)]
    title: String,
}

fn valid_giphy_url(u: &str) -> bool {
    let Some(rest) = u.strip_prefix("https://") else { return false };
    let host = rest.split('/').next().unwrap_or("");
    host == "i.giphy.com" || (host.starts_with("media") && host.ends_with(".giphy.com"))
}

async fn giphy_send(State(app): State<Shared>, Json(r): Json<GiphySendReq>) -> R {
    if !valid_giphy_url(&r.url) {
        return Err(Fail("Not a GIPHY media URL".into()));
    }
    let c = client(&app, &r.server)?;
    ensure_signed_in(&c).await?;
    let bytes = reqwest::Client::new()
        .get(&r.url)
        .send()
        .await
        .map_err(|e| Fail(format!("Couldn't download GIF: {e}")))?
        .error_for_status()
        .map_err(|e| Fail(format!("GIPHY download failed: {e}")))?
        .bytes()
        .await
        .map_err(|e| Fail(e.to_string()))?;
    if bytes.is_empty() || bytes.len() > lodestone_beacon_client::MAX_FILE {
        return Err(Fail("That GIF is too large to send".into()));
    }
    let slug: String = r.title.chars().filter(|ch| ch.is_ascii_alphanumeric() || *ch == '-' || *ch == '_').take(40).collect();
    let name = if slug.is_empty() { "giphy.gif".to_string() } else { format!("{slug}.gif") };
    let m = c.send_file(&r.channel, &name, &bytes, "").await?;
    let _ = app.events.send(json!({ "type": "messages", "server": r.server, "channels": [r.channel] }).to_string());
    Ok(Json(json!(m)))
}

async fn server_giphy_get(State(app): State<Shared>, Query(q): Query<ServerQuery>) -> R {
    let c = client(&app, &q.server)?;
    ensure_signed_in(&c).await?;
    let v = c.server.get("/v1/server/giphy").await?;
    Ok(Json(v))
}

#[derive(Deserialize)]
struct ServerGiphySet {
    server: String,
    key: String,
}

async fn server_giphy_set(State(app): State<Shared>, Json(r): Json<ServerGiphySet>) -> R {
    let c = client(&app, &r.server)?;
    ensure_signed_in(&c).await?;
    let v = c.server.call("PUT", "/v1/server/giphy", Some(json!({ "key": r.key }))).await?;
    let _ = app.events.send(json!({ "type": "state" }).to_string());
    Ok(Json(v))
}

/// A share you're watching, as a stream of JPEG pictures, each preceded by its length (4 bytes, big
/// endian). The page reads it with fetch (so the per-launch secret stays in a header) and shows each
/// picture as it arrives. Ends when you stop watching.
async fn voice_picture(State(app): State<Shared>, Query(q): Query<SlotQuery>) -> Response {
    let Some(pic) = crate::voice::picture(&app, q.slot, q.cam).await else {
        return (StatusCode::NOT_FOUND, Json(json!({ "error": "You're not watching that share" }))).into_response();
    };
    let stream = futures_util::stream::unfold((pic, 0u64), |(pic, last)| async move {
        loop {
            let found = {
                let notified = pic.changed.notified();
                tokio::pin!(notified);
                notified.as_mut().enable();
                let newest = pic.jpeg.lock().unwrap().clone();
                match newest.filter(|(n, _)| *n != last) {
                    Some(x) => Some(x),
                    // Nobody else holds the picture any more: you stopped watching.
                    None if std::sync::Arc::strong_count(&pic) <= 1 => return None,
                    None => {
                        let _ = tokio::time::timeout(std::time::Duration::from_secs(1), notified).await;
                        None
                    }
                }
            };
            if let Some((n, jpeg)) = found {
                let mut out = (jpeg.len() as u32).to_be_bytes().to_vec();
                out.extend_from_slice(&jpeg);
                return Some((Ok::<_, std::io::Error>(out), (pic, n)));
            }
        }
    });
    let mut r = Response::new(Body::from_stream(stream));
    r.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_static("application/octet-stream"));
    r.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    r
}

#[derive(Deserialize)]
struct UserVolume {
    server: String,
    username: String,
    volume: f64,
}

async fn voice_user_volume(State(app): State<Shared>, Json(r): Json<UserVolume>) -> R {
    crate::voice::set_user_volume(&app, &r.server, &r.username, r.volume).await.map_err(Fail)?;
    Ok(Json(json!({ "ok": true })))
}

/// Unread mentions of you, by "server|channel".
async fn get_mentions(State(app): State<Shared>) -> R {
    Ok(Json(json!(app.mentions.lock().unwrap().clone())))
}

#[derive(Deserialize)]
struct ChannelRef {
    server: String,
    channel: String,
}

async fn clear_mentions(State(app): State<Shared>, Json(r): Json<ChannelRef>) -> R {
    app.mentions.lock().unwrap().remove(&format!("{}|{}", r.server.trim_end_matches('/'), r.channel));
    Ok(Json(json!({ "ok": true })))
}

async fn typing(State(app): State<Shared>, Json(r): Json<ChannelRef>) -> R {
    let c = app.servers.get(&r.server).ok_or_else(|| Fail("Unknown server".into()))?;
    let _ = c.typing(&r.channel).await;
    Ok(Json(json!({ "ok": true })))
}

#[cfg(test)]
mod bgm_range_tests {
    use super::*;

    static DATA: [u8; 10] = *b"0123456789";

    fn with_range(r: &str) -> Response {
        let mut h = axum::http::HeaderMap::new();
        h.insert(header::RANGE, HeaderValue::from_str(r).unwrap());
        bgm_response(&h, &DATA)
    }

    #[test]
    fn whole_file_advertises_ranges() {
        let r = bgm_response(&axum::http::HeaderMap::new(), &DATA);
        assert_eq!(r.status(), StatusCode::OK);
        assert_eq!(r.headers()[header::ACCEPT_RANGES], "bytes");
    }

    #[test]
    fn range_requests_get_partial_content() {
        let r = with_range("bytes=2-5");
        assert_eq!(r.status(), StatusCode::PARTIAL_CONTENT);
        assert_eq!(r.headers()[header::CONTENT_RANGE], "bytes 2-5/10");
        let r = with_range("bytes=0-");
        assert_eq!(r.headers()[header::CONTENT_RANGE], "bytes 0-9/10");
        let r = with_range("bytes=-3");
        assert_eq!(r.headers()[header::CONTENT_RANGE], "bytes 7-9/10");
        let r = with_range("bytes=4-99");
        assert_eq!(r.headers()[header::CONTENT_RANGE], "bytes 4-9/10");
    }

    #[test]
    fn out_of_range_is_refused() {
        assert_eq!(with_range("bytes=20-30").status(), StatusCode::RANGE_NOT_SATISFIABLE);
    }
}
