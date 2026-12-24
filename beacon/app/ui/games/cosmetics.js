// BeaconCosmetics — Unified Hero Roster, Full Costumes, Ability Variants & Shared Shop
// Shared across Beacon Streets, Beacon Brawl, and Beacon Bombers.
(function () {
  const SAVE_KEY = "beacon_bomber_save_v1";
  const COSTUMES_ENABLED = true;
  // Kaelen Voss costumes are unwired until his remaining 9 sheets are finished.
  const COSTUME_HERO_SET = new Set(["renji", "sakura", "kuro", "volt", "ignis", "chrono", "astrella", "takeda"]);

  const HEROES = [
    { id: "renji",    name: "Renji",       title: "Beacon Striker",       cost: 0,     color: "#ff8426", special: "Flame Dash",   desc: "Blazing sword dash through crowds.",   speed: 255, hp: 130, atk: 16, jump: 500, brawlSpd: 330, weight: 1.00, brawlJump: 540, bomberAbility: "Flame Dash",   bomberCd: 11, scale: 1.00 },
    { id: "sakura",   name: "Sakura",      title: "Blossom Ronin",        cost: 0,     color: "#f472b6", special: "Sakura Wave",  desc: "Piercing petal blade shockwave.",      speed: 275, hp: 118, atk: 15, jump: 525, brawlSpd: 350, weight: 0.92, brawlJump: 560, bomberAbility: "Petal Gust",   bomberCd: 10, scale: 0.98 },
    { id: "kuro",     name: "Kuro",        title: "Shadow Shinobi",       cost: 0,     color: "#f43f5e", special: "Shuriken Fan", desc: "Crimson phantom shuriken & blink.",    speed: 295, hp: 112, atk: 17, jump: 540, brawlSpd: 380, weight: 0.88, brawlJump: 575, bomberAbility: "Smoke Vanish", bomberCd: 12, scale: 1.00 },
    { id: "volt",     name: "Volt",        title: "Cyber Valkyrie",       cost: 250,   color: "#38bdf8", special: "Arc Pulse",    desc: "High-voltage piercing plasma orb.",    speed: 265, hp: 125, atk: 16, jump: 515, brawlSpd: 345, weight: 0.98, brawlJump: 550, bomberAbility: "EMP Pulse",    bomberCd: 13, scale: 1.00 },
    { id: "ignis",    name: "Ignis",       title: "Inferno Brawler",      cost: 450,   color: "#fbbf24", special: "Inferno Rush", desc: "Massive roaring inferno charge.",      speed: 235, hp: 150, atk: 20, jump: 485, brawlSpd: 315, weight: 1.15, brawlJump: 530, bomberAbility: "Magma Ring",   bomberCd: 13, scale: 1.05 },
    { id: "chrono",   name: "Chrono",      title: "Time Phantom",         cost: 1200,  color: "#34d399", special: "Time Rift",    desc: "Blink-strike & temporal slash rift.",  speed: 270, hp: 126, atk: 18, jump: 515, brawlSpd: 340, weight: 0.96, brawlJump: 555, bomberAbility: "Phase Blink",  bomberCd: 15, scale: 1.00 },
    { id: "astrella", name: "Astrella",    title: "Astral Mage",          cost: 2500,  color: "#c084fc", special: "Astral Comet", desc: "Sovereign cosmic comet & starlight.",  speed: 255, hp: 125, atk: 20, jump: 525, brawlSpd: 330, weight: 0.90, brawlJump: 570, bomberAbility: "Star Shield",  bomberCd: 14, scale: 1.00 },
    { id: "voss",     name: "Kaelen Voss", title: "The Hollow Architect", cost: 10000, color: "#a855f7", special: "Phase Lance",  desc: "Secret Boss. Commands the Phase-Weave.", speed: 275, hp: 155, atk: 22, jump: 525, brawlSpd: 350, weight: 1.04, brawlJump: 560, bomberAbility: "Phase Aegis",  bomberCd: 13, scale: 1.04, secret: true },
    { id: "takeda",   name: "Takeda",      title: "Master of the Blade",  cost: 0,     color: "#c084fc", special: "Hollow Echo",  desc: "Challenge hero. Patient sword master; spectral echo slashes.", speed: 245, hp: 140, atk: 19, jump: 500, brawlSpd: 320, weight: 1.06, brawlJump: 540, bomberAbility: "Echo Guard", bomberCd: 12, scale: 1.0, secret: true, challenge: true, noLoyalty: true },
  ];
  const CORE_HERO_IDS = HEROES.filter((h) => !h.secret).map((h) => h.id);
  function allCoreUnlocked(unlocked) {
    const list = Array.isArray(unlocked) ? unlocked : loadSave().unlocked;
    return CORE_HERO_IDS.every((id) => list.includes(id));
  }
  function isHeroVisible(heroId, unlocked) {
    const h = HEROES.find((x) => x.id === heroId);
    if (!h) return false;
    if (!h.secret) return true;
    const list = Array.isArray(unlocked) ? unlocked : loadSave().unlocked;
    if (h.challenge) return list.includes(heroId);   // Takeda: hidden until beaten once by Renji and once by Ignis
    return list.includes(heroId) || allCoreUnlocked(list);
  }
  function visibleHeroes(unlocked) {
    const list = Array.isArray(unlocked) ? unlocked : loadSave().unlocked;
    return HEROES.filter((h) => isHeroVisible(h.id, list));
  }

  // Hero Loyalty Ranks (Levels 1-10) + Ultimate Season 1 Prestige Feat
  // XP needed per level (doubled 2026-12-16: levelling was too quick)
  const LOYALTY_XP = [0, 0, 160, 400, 720, 1120, 1640, 2280, 3040, 3960, 5000];
  const LOYALTY_TITLES = [
    "", "Rookie", "Initiate", "Regular", "Adept", "Veteran",
    "Specialist", "Champion", "Master", "Legend", "MAX LOYALTY",
  ];

  // Costume tiers & shared gameplay/ability modifiers + Loyalty requirements
  const COSTUME_TIERS = [
    { id: "default", name: "Signature",       cost: 0,    reqLevel: 1,  reqS1: false, perk: "Balanced baseline abilities",             mods: { spdMult: 1.00, hpMult: 1.00, atkMult: 1.00, specialMult: 1.00, projScale: 1.00, projSpeed: 1.00, spMult: 1.00, cdMult: 1.00 } },
    { id: "street",  name: "Streetwear",      cost: 600,  reqLevel: 2,  reqS1: false, perk: "+10% Speed & faster ability cooldown",    mods: { spdMult: 1.10, hpMult: 1.00, atkMult: 1.00, specialMult: 1.00, projScale: 1.00, projSpeed: 1.08, spMult: 1.05, cdMult: 0.86 } },
    { id: "beach",   name: "Beachwear",       cost: 900,  reqLevel: 4,  reqS1: false, perk: "+15% Max HP & cool summer poise",         mods: { spdMult: 1.02, hpMult: 1.15, atkMult: 1.04, specialMult: 1.05, projScale: 1.05, projSpeed: 1.04, spMult: 1.05, cdMult: 0.96 } },
    { id: "yukata",  name: "Festival",        cost: 1400, reqLevel: 6,  reqS1: false, perk: "+25% Special Wave size & +18% SP gain",   mods: { spdMult: 1.02, hpMult: 1.00, atkMult: 1.02, specialMult: 1.08, projScale: 1.25, projSpeed: 1.05, spMult: 1.18, cdMult: 0.94 } },
    { id: "cyber",   name: "Cyber Suit",      cost: 2000, reqLevel: 8,  reqS1: false, perk: "+10% Attack & +25% Projectile velocity",  mods: { spdMult: 1.04, hpMult: 1.00, atkMult: 1.10, specialMult: 1.10, projScale: 1.08, projSpeed: 1.25, spMult: 1.08, cdMult: 0.92 } },
    { id: "hollow",  name: "Hollowed", only: "takeda", cost: 2500, reqLevel: 1, reqS1: false, perk: "Hollowed form: +12% Attack, +10% Max HP & +20% Special Power", mods: { spdMult: 1.00, hpMult: 1.10, atkMult: 1.12, specialMult: 1.20, projScale: 1.00, projSpeed: 1.00, spMult: 1.05, cdMult: 0.95 } },
    { id: "legend",  name: "Ultimate",        cost: 3500, reqLevel: 10, reqS1: true,  perk: "Awakened Form + 20% Special Power",       mods: { spdMult: 1.06, hpMult: 1.10, atkMult: 1.12, specialMult: 1.20, projScale: 1.20, projSpeed: 1.15, spMult: 1.15, cdMult: 0.88 } },
  ];

  // Per-hero costume display names, elemental FX colors, and modified Special names
  const COSTUME_INFO = {
    takeda: {
      hollow: { label: "Hollowed Master", fxColor: "#a855f7", special: "Hollowed Echo" },
    },
    renji: {
      street: { label: "Cinder Streetwear",  fxColor: "#ff8426", special: "Street Flame Dash" },
      beach:  { label: "Ember Boardshorts",  fxColor: "#fb923c", special: "Heatwave Dash" },
      yukata: { label: "Festival Samurai",   fxColor: "#ef4444", special: "Crimson Blaze Dash" },
      cyber:  { label: "Holo-Plasma Suit",   fxColor: "#f97316", special: "Overdrive Plasma Dash" },
      legend: { label: "Solar Champion",     fxColor: "#facc15", special: "Golden Phoenix Dash" },
    },
    sakura: {
      street: { label: "Blossom Streetwear", fxColor: "#f472b6", special: "Neon Petal Wave" },
      beach:  { label: "Sakura Resort",      fxColor: "#fb7185", special: "Tidal Petal Wave" },
      yukata: { label: "Spring Kimono",      fxColor: "#f9a8d4", special: "Sakura Storm Wave" },
      cyber:  { label: "Mecha-Blade Suit",   fxColor: "#e879f9", special: "Laser Petal Beam" },
      legend: { label: "Blossom Empress",    fxColor: "#c026d3", special: "Moonlit Blossom Storm" },
    },
    kuro: {
      street: { label: "Shadow Techwear",    fxColor: "#f43f5e", special: "Street Fang Rush" },
      beach:  { label: "Night-Tide Resort",  fxColor: "#fb7185", special: "Riptide Shuriken" },
      yukata: { label: "Crimson Haori",      fxColor: "#dc2626", special: "Demon Fang Dash" },
      cyber:  { label: "Stealth Cyber-Ops",  fxColor: "#ef4444", special: "Holo-Wolf Strike" },
      legend: { label: "Phantom Shogun",     fxColor: "#e2e8f0", special: "Spectral Phantom Fang" },
    },
    volt: {
      street: { label: "Electric Bomber",    fxColor: "#38bdf8", special: "Spark Surge Beam" },
      beach:  { label: "Surf Valkyrie",      fxColor: "#60a5fa", special: "Wave-Breaker Pulse" },
      yukata: { label: "Thunder Shrine",     fxColor: "#7dd3fc", special: "Stormcloud Bolt" },
      cyber:  { label: "Overdrive Exosuit",  fxColor: "#06b6d4", special: "Twin-Core Plasma" },
      legend: { label: "Seraph Valkyrie",    fxColor: "#bae6fd", special: "Celestial Arc Beam" },
    },
    astrella: {
      street: { label: "Cosmic Bomber",      fxColor: "#c084fc", special: "Galaxy Starburst" },
      beach:  { label: "Starlight Pareo",    fxColor: "#e879f9", special: "Tidal Nova Volley" },
      yukata: { label: "Starlight Yukata",   fxColor: "#a855f7", special: "Festival Star Shower" },
      cyber:  { label: "Holo-Astral Suit",   fxColor: "#22d3ee", special: "Digital Nova Burst" },
      legend: { label: "Celestial Goddess",  fxColor: "#fde047", special: "Astral Sovereign Storm" },
    },
    ignis: {
      street: { label: "Magma Streetwear",   fxColor: "#fbbf24", special: "Street Inferno Wave" },
      beach:  { label: "Volcanic Surf",      fxColor: "#f97316", special: "Heatstroke Quake" },
      yukata: { label: "Fire Demon Haori",   fxColor: "#ef4444", special: "Blazing Festival Slam" },
      cyber:  { label: "Heavy Mech-Brawler", fxColor: "#f59e0b", special: "Hydraulic Core Surge" },
      legend: { label: "Solar Supernova",    fxColor: "#fde047", special: "Supernova Inferno" },
    },
    chrono: {
      street: { label: "Time Hacker",        fxColor: "#34d399", special: "Circuit Blink Strike" },
      beach:  { label: "Emerald Resort",     fxColor: "#2dd4bf", special: "Sundial Rift Surge" },
      yukata: { label: "Jade Hourglass",     fxColor: "#6ee7b7", special: "Jade Time Slash" },
      cyber:  { label: "Quantum Exosuit",    fxColor: "#4ade80", special: "Quantum Glitch Blink" },
      legend: { label: "Ultimate Time-Lord", fxColor: "#facc15", special: "Golden Chronos Rift" },
    },
  };

  const BOMBS = [
    { id: "beacon",      name: "Classic Bomb",   cost: 0,    c1: "#252942", c2: "#5fd4ff", art: true },
    { id: "sakura",      name: "Sakura Bomb",    cost: 120,  c1: "#f9a8d4", c2: "#fde047", art: true },
    { id: "kunai",       name: "Samurai Bomb",   cost: 170,  c1: "#3f2e26", c2: "#f43f5e", art: true },
    { id: "magma",       name: "Infernal Bomb",  cost: 250,  c1: "#450a0a", c2: "#ff5500", art: true },
    { id: "cyber",       name: "Cyber Bomb",     cost: 420,  c1: "#1e1b4b", c2: "#f43f5e", art: true },
    { id: "void",        name: "Starfall Bomb",  cost: 660,  c1: "#09090f", c2: "#c084fc", art: true },
    { id: "chrono_bomb", name: "Chrono Mine",    cost: 450,  c1: "#064e3b", c2: "#34d399", art: true, reqBomberWins: 5,  desc: "Bombers Challenge: Win 5 Beacon Bombers matches." },
    { id: "storm_bomb",  name: "Volt Arc Bomb",  cost: 700,  c1: "#0c4a6e", c2: "#38bdf8", art: true, reqBomberKos: 20,  desc: "Bombers Challenge: Score 20 KOs in Beacon Bombers." },
    { id: "voss_bomb",   name: "Hollow Core",    cost: 1100, c1: "#1e1b4b", c2: "#a855f7", art: true, reqS1: true,       desc: "Season 1 Challenge: Clear Season 1 in Streets or Fighter." },
    { id: "crown_bomb",  name: "Sovereign Bomb", cost: 1600, c1: "#7f1d1d", c2: "#fde047", art: true, reqBomberWins: 15, desc: "Bombers Master Challenge: Win 15 Beacon Bombers matches." },
  ];

  // Beacon Cards looks. `back` is the card back's place in the sheet; `file` is the table picture.
  const CARD_TABLES = [
    { id: "dealer",   name: "Classic Table",  cost: 0,   file: "table_base.jpg" },
    { id: "astrella", name: "Astrella Table", cost: 200, file: "table_astrella.jpg" },
    { id: "renji",    name: "Renji Table",    cost: 200, file: "table_renji.jpg" },
    { id: "kuro",     name: "Kuro Table",     cost: 250, file: "table_kuro.jpg" },
    { id: "ignis",    name: "Ignis Table",    cost: 250, file: "ignis.jpg" },
    { id: "sakura",   name: "Sakura Table",   cost: 300, file: "table_sakura.jpg" },
    { id: "volt",     name: "Volt Table",     cost: 350, file: "table_volt.jpg" },
    { id: "chrono",   name: "Chrono Table",   cost: 450, file: "table_chrono.jpg" },
  ];
  const CARD_BACKS = [
    { id: "crimson",  name: "Crimson Gold",   cost: 0,   back: 2 },
    { id: "indigo",   name: "Cosmic Indigo",  cost: 120, back: 0 },
    { id: "obsidian", name: "Obsidian Ember", cost: 160, back: 1 },
    { id: "cobalt",   name: "Cyber Cobalt",   cost: 220, back: 3 },
    { id: "emerald",  name: "Emerald Chrono", cost: 300, back: 4 },
  ];
  const CARD_KINDS = {
    tables: { items: CARD_TABLES, owned: "ownedTables", equipped: "cardTable" },
    backs:  { items: CARD_BACKS,  owned: "ownedBacks",  equipped: "cardBack" },
  };

  // Hit-Spark & KO VFX Packs (rendered across Streets, Fighter, and Brawl)
  const VFX_PACKS = [
    { id: "classic",   name: "Arcade Sparks",   cost: 0,    icon: "⚡", art: "/cosmetics/vfx_classic.png",   colors: ["#fde047", "#fb923c", "#ffffff"], shape: "spark",   desc: "Crisp classic 32-bit hit sparks and KO bursts." },
    { id: "sakura",    name: "Cherry Blossoms", cost: 350,  icon: "🌸", art: "/cosmetics/vfx_sakura.png",    colors: ["#f9a8d4", "#f472b6", "#fbcfe8"], shape: "petal",   desc: "Drifting sakura petals bloom on every strike and KO." },
    { id: "lightning", name: "Arc Voltage",     cost: 450,  icon: "🌩️", art: "/cosmetics/vfx_lightning.png", colors: ["#38bdf8", "#7dd3fc", "#e0f2fe"], shape: "bolt",    desc: "Jagged cyan plasma arcs crackle across impacts." },
    { id: "glitch",    name: "Cyber Glitch",    cost: 600,  icon: "👾", art: "/cosmetics/vfx_glitch.png",    colors: ["#22d3ee", "#f43f5e", "#a855f7"], shape: "glitch",  desc: "RGB scanline pixel-shards shatter on contact." },
    { id: "solar",     name: "Solar Flare",     cost: 750,  icon: "🔥", art: "/cosmetics/vfx_solar.png",     colors: ["#facc15", "#f97316", "#ef4444"], shape: "ember",   desc: "Blazing golden embers and supernova shockwaves." },
    { id: "starfall",  name: "Astral Starfall", cost: 950,  icon: "✨", art: "/cosmetics/vfx_starfall.png",  colors: ["#c084fc", "#fde047", "#e9d5ff"], shape: "star",    desc: "Four-point cosmic starlight bursts on every hit." },
    { id: "void",      name: "Hollow Rift",     cost: 1400, icon: "🌀", art: "/cosmetics/vfx_void.png",      colors: ["#a855f7", "#e879f9", "#312e81"], shape: "rift",    desc: "Fractured violet Phase-Weave shards tear open on KO." },
  ];

  // Beacon Profile Titles (usable in Beacon Chat, Members List, Profile Card & Game Lobbies)
  const TITLES = [
    { id: "none",        name: "No Title",            cost: 0,    badge: "",                    tier: "base",   desc: "Clean name with no title badge." },
    { id: "striker",     name: "Beacon Striker",      cost: 200,  badge: "Beacon Striker",      tier: "ember",  desc: "For fighters who keep the grid burning." },
    { id: "rooftop",     name: "Ash-Veil Runner",     cost: 350,  badge: "Ash-Veil Runner",     tier: "sakura", desc: "Survived the neon rain above Cinder-Ward." },
    { id: "choir_bane",  name: "Glass-Choir Bane",    cost: 500,  badge: "Glass-Choir Bane",    tier: "astral", desc: "Shattered the Choir beneath the Underground Temple." },
    { id: "brawler",     name: "Arena Champion",      cost: 700,  badge: "Arena Champion",      tier: "cyber",  desc: "Proven across Beacon Brawl and Fighter." },
    { id: "time_scar",   name: "Time-Scar Survivor",  cost: 900,  badge: "Time-Scar Survivor",  tier: "chrono", desc: "Walked out of the fractured highway intact." },
    { id: "devoted",     name: "Hero Devotee",        cost: 600,  badge: "Hero Devotee",        tier: "cyber",  reqLoyalty: 5,  desc: "Reach Loyalty Lv.5 with any hero." },
    { id: "legend",        name: "Season 1 Legend",     cost: 1200, badge: "Season 1 Legend",     tier: "gold",   reqS1: true,       desc: "Clear Season 1 in Streets or Fighter Arcade." },
    { id: "boss_slayer",   name: "Boss Rush Slayer",    cost: 1500, badge: "Boss Rush Slayer",    tier: "gold",   reqBossRush: true, desc: "Defeat all 8 bosses in Beacon Streets Boss Rush." },
    { id: "card_shark",    name: "Card Shark",          cost: 250,  badge: "Card Shark",          tier: "chrono", reqBjWins: 5,      desc: "Blackjack Challenge: Win 5 Blackjack hands." },
    { id: "natural_21",    name: "Natural 21",          cost: 500,  badge: "Natural 21",          tier: "ember",  reqBjNaturals: 3,  desc: "Blackjack Challenge: Hit 3 Natural Blackjacks." },
    { id: "house_breaker", name: "House Breaker",       cost: 850,  badge: "House Breaker",       tier: "gold",   reqBjWins: 25,     desc: "Blackjack Challenge: Win 25 Blackjack hands." },
    { id: "bluff_master",  name: "Bluff Master",        cost: 450,  badge: "Bluff Master",        tier: "sakura", reqPokerHands: 10, desc: "Poker Challenge: Win 10 Texas Hold'em hands." },
    { id: "all_in",        name: "All-In Ace",          cost: 750,  badge: "All-In Ace",          tier: "cyber",  reqPokerTables: 1, desc: "Poker Challenge: Win a full Texas Hold'em table." },
    { id: "high_roller",   name: "High Roller",         cost: 1200, badge: "High Roller",         tier: "gold",   reqPokerBigHands: 3, desc: "Poker Challenge: Win 3 Poker hands with a Flush or better." },
    { id: "ring_out",      name: "Ring-Out King",       cost: 500,  badge: "Ring-Out King",       tier: "cyber",  reqBrawlKos: 20,   desc: "Brawl Challenge: Score 20 KOs in Beacon Brawl." },
    { id: "brawl_champ",   name: "Smash Sovereign",     cost: 900,  badge: "Smash Sovereign",     tier: "astral", reqBrawlWins: 10,  desc: "Brawl Challenge: Win 10 Beacon Brawl matches." },
    { id: "duelist",       name: "Arcade Duelist",      cost: 550,  badge: "Arcade Duelist",      tier: "ember",  reqFighterWins: 10, desc: "Fighter Challenge: Win 10 Beacon Fighter matches." },
    { id: "grandmaster",   name: "Grid Grandmaster",    cost: 1100, badge: "Grid Grandmaster",    tier: "gold",   reqArcadeClears: 1, desc: "Fighter Challenge: Clear Season 1 Arcade in Beacon Fighter." },
  ];

  // Beacon Portrait Frames (CSS-animated rings usable in Beacon Chat & Game Lobbies)
  const FRAMES = [
    { id: "none",      name: "Standard",        cost: 0,    desc: "Clean default avatar border." },
    { id: "ember",     name: "Ember Ring",      cost: 300,  desc: "Smoldering orange-gold pulse around your avatar." },
    { id: "sakura",    name: "Blossom Glow",    cost: 400,  desc: "Soft pink sakura halo for Beacon Chat & lobbies." },
    { id: "cyber",     name: "Cyber Neon",      cost: 550,  desc: "Electric cyan holographic ring." },
    { id: "chrono",    name: "Chrono Pulse",    cost: 750,  desc: "Emerald temporal shimmer ring." },
    { id: "astral",    name: "Astral Halo",     cost: 1000, desc: "Cosmic violet-gold starlight frame." },
    { id: "sovereign", name: "Sovereign Gold",  cost: 1500, reqS1: true,       desc: "Prestige animated gold halo. Requires Season 1 Clear." },
    { id: "velvet",    name: "Velvet Felt",     cost: 450,  reqBjWins: 10,     desc: "Blackjack Challenge: Emerald casino felt & gold suit trim. Win 10 Blackjack hands." },
    { id: "ace",       name: "Ace of Spades",   cost: 750,  reqBjNaturals: 3,  desc: "Blackjack Challenge: Obsidian & platinum card frame. Hit 3 Natural Blackjacks." },
    { id: "chip",      name: "High Roller Chip",cost: 950,  reqPokerHands: 15, desc: "Poker Challenge: Crimson & gold poker-chip border. Win 15 Texas Hold'em hands." },
    { id: "royal",     name: "Royal Flush",     cost: 1400, reqPokerTables: 3, desc: "Poker Challenge: Royal ruby & gold crown frame. Win 3 full Texas Hold'em tables." },
  ];

  // Beacon Jukebox Music Discs (override Lobby or Battle BGM across Beacon Games)
  const MUSIC_DISCS = [
    { id: "lobby",         name: "Beacon Arcade Lobby",  cost: 0,   tag: "Lobby",      art: "/cosmetics/disc_arcade.png",  desc: "Upbeat neon arcade lounge groove." },
    { id: "lobby_streets", name: "Streets Lobby Theme",  cost: 0,   tag: "Streets",    art: "/cosmetics/disc_sakura.png",  desc: "Rain-soaked Neo-Kurokawa beat-'em-up title theme." },
    { id: "lobby_fighter", name: "Fighter Cabinet Theme",cost: 0,   tag: "Fighter",    art: "/cosmetics/disc_boss.png",    desc: "High-energy 32-bit arcade tournament cabinet groove." },
    { id: "lobby_brawl",   name: "Brawl Arena Lobby",    cost: 0,   tag: "Brawl",      art: "/cosmetics/disc_cyber.png",   desc: "Bright upbeat platform-fighter lobby anthem." },
    { id: "lobby_bomber",  name: "Bombers Party Lobby",  cost: 0,   tag: "Bombers",    art: "/cosmetics/disc_chrono.png",  desc: "Playful retro-synth Super Bomberman lobby theme." },
    { id: "select",        name: "Hero Select",          cost: 0,   tag: "Menu",       art: "/cosmetics/disc_arcade.png",  desc: "High-energy fighter roster select theme." },
    { id: "brawl",    name: "Arena Showdown",       cost: 0,   tag: "Battle",     art: "/cosmetics/disc_cyber.png",   desc: "Fast-paced Beacon Brawl & Fighter battle anthem." },
    { id: "bomber",   name: "Blast Zone Groove",    cost: 250, tag: "Battle",     art: "/cosmetics/disc_cyber.png",   desc: "Bouncy retro-synth Beacon Bombers theme." },
    { id: "cards",    name: "Midnight Velvet",      cost: 250, tag: "Lounge",     art: "/cosmetics/disc_arcade.png",  desc: "Smooth Beacon Cards neon lounge jazz." },
    { id: "rooftop",  name: "Ash-Veil Rooftops",    cost: 300, tag: "Stage 1",    art: "/cosmetics/disc_sakura.png",  desc: "Rain-soaked cyberpunk synthwave." },
    { id: "shrine",   name: "Starlight Shrine",     cost: 350, tag: "Stage 1B",   art: "/cosmetics/disc_sakura.png",  desc: "Mystic underground temple resonance." },
    { id: "volcano",  name: "Foundry Crucible",     cost: 400, tag: "Stage 2",    art: "/cosmetics/disc_foundry.png", desc: "Heavy industrial bass and molten steel." },
    { id: "military", name: "Time-Scar Highway",    cost: 450, tag: "Stage 4",    art: "/cosmetics/disc_chrono.png",  desc: "Driving temporal synth-rock." },
    { id: "lab",      name: "Beacon Vault",         cost: 500, tag: "Stage 5",    art: "/cosmetics/disc_vault.png",   desc: "High-stakes final fortress infiltration." },
    { id: "boss",     name: "Rival Boss Clash",     cost: 550, tag: "Boss",       art: "/cosmetics/disc_boss.png",    desc: "Relentless arcade boss encounter theme." },
    { id: "victory",  name: "Champion Fanfare",     cost: 350, tag: "Victory",    art: "/cosmetics/disc_arcade.png",  desc: "Triumphant stage clear celebration." },
    { id: "voss",     name: "The Hollow Architect", cost: 800, tag: "Final Boss", art: "/cosmetics/disc_voss.png",    reqS1: true, desc: "Kaelen Voss's sovereign theme. Requires Season 1 Clear." },
  ];

  // The card table and card back the player has equipped.
  function cardLook() {
    const s = loadSave();
    return {
      table: CARD_TABLES.find((t) => t.id === s.cardTable) || CARD_TABLES[0],
      back: CARD_BACKS.find((b) => b.id === s.cardBack) || CARD_BACKS[0],
    };
  }

  // Base hero frames (1024x1024 base PNGs)
  const BASE_FRAMES = {
    renji: [[[4,7,107,123,48],[115,6,107,124,49],[226,9,108,121,50],[338,7,107,123,48],[449,8,107,122,49],[560,4,105,126,44],[669,5,104,125,44],[777,5,108,125,47],[889,4,104,126,46],[997,8,108,122,49]],[[4,134,135,123,43],[143,136,132,121,57],[279,136,108,121,50]],[[4,261,101,127,45],[109,273,145,115,56],[258,262,153,126,78],[415,277,136,111,51]],[[4,401,105,97,48],[113,400,146,98,73],[263,394,159,104,79],[426,392,128,106,70]],[[4,542,111,92,55],[119,502,106,132,67],[229,534,120,100,72],[353,518,118,116,66],[475,542,111,92,55]],[[4,638,88,134,45],[96,653,86,119,36],[186,650,92,122,32],[282,689,121,83,60],[407,726,142,46,71]],[[4,776,104,130,59],[112,783,134,123,66],[250,789,113,117,71]],[[4,930,122,92,47],[130,935,152,87,76],[286,941,148,81,74],[438,910,114,112,52]],[[4,1060,105,103,47],[113,1026,108,137,57],[225,1033,121,130,63],[350,1058,93,105,45]],[[4,1167,131,141,65],[139,1211,154,97,77],[297,1181,152,127,89],[453,1179,149,129,76],[606,1195,110,113,62]],[[4,1312,118,126,37],[126,1312,94,126,45]]],
    sakura: [[[4,8,108,120,46],[116,8,108,120,46],[228,8,106,120,45],[338,9,106,119,44],[448,9,107,119,44],[559,4,105,124,42],[668,6,105,122,42],[777,6,107,122,45],[888,5,104,123,42],[996,9,107,119,44]],[[4,132,94,125,45],[102,135,192,122,96],[298,134,103,123,47]],[[4,261,95,134,37],[103,282,150,113,68],[257,266,187,129,93],[448,282,155,113,77]],[[4,418,144,105,72],[152,399,185,124,92],[341,414,202,109,101],[547,408,101,115,51]],[[4,566,111,90,50],[119,527,106,129,64],[229,548,122,108,73],[355,533,118,123,66],[477,566,111,90,50]],[[4,660,88,133,41],[96,673,87,120,33],[187,671,107,122,43],[298,712,124,81,62],[426,744,145,49,72]],[[4,797,111,136,64],[119,806,142,127,65],[265,811,112,122,56]],[[4,943,107,90,44],[115,939,163,94,81],[282,937,194,96,97],[480,939,111,94,43]],[[4,1090,115,87,78],[123,1037,102,140,60],[229,1046,118,131,60],[351,1078,132,99,78]],[[4,1181,117,156,61],[125,1236,168,101,84],[297,1216,181,121,90],[482,1231,172,106,86],[658,1213,126,124,69]],[[4,1341,125,125,82],[133,1342,126,124,69],[263,1341,88,125,46]]],
    kuro: [[[4,8,112,118,50],[120,8,112,118,51],[236,11,112,115,48],[352,9,114,117,52],[470,8,101,118,43],[575,4,108,122,44],[687,6,105,120,43],[796,6,108,120,45],[908,5,115,121,51],[1027,8,102,118,43]],[[4,130,112,118,50],[120,136,162,112,81],[286,131,114,117,52]],[[4,256,104,113,52],[112,252,127,117,77],[243,254,168,115,84],[415,257,138,112,44]],[[4,373,103,118,45],[111,376,145,115,67],[260,378,119,113,55],[383,374,114,117,52]],[[4,535,90,88,33],[98,495,106,128,65],[208,518,120,105,72],[332,503,118,120,65],[454,535,90,88,33]],[[4,627,84,134,41],[92,646,96,115,48],[192,639,92,122,33],[288,684,119,77,59],[411,715,140,46,70]],[[4,765,108,128,61],[116,776,141,117,70],[261,779,107,114,58]],[[4,899,89,89,44],[97,897,159,91,79],[260,900,161,88,80],[425,904,73,84,40]],[[4,1017,127,110,61],[135,1014,109,113,55],[248,992,150,135,90],[402,1043,107,84,56]],[[4,1131,124,137,63],[132,1161,164,107,82],[300,1148,159,120,82],[463,1167,157,101,78],[624,1142,96,126,47]],[[4,1274,105,125,52],[113,1272,82,127,49]]],
    volt: [[[4,8,68,134,32],[76,11,71,131,31],[151,4,70,138,33],[225,15,70,127,32],[299,25,95,117,60],[398,18,77,124,40],[479,25,89,117,47],[572,13,77,129,38],[653,19,75,123,37],[732,23,95,119,56]],[[4,151,74,133,35],[82,153,135,131,62],[221,146,65,138,30]],[[4,295,99,117,64],[107,294,114,118,67],[225,289,122,123,62],[351,288,77,124,38]],[[4,417,77,121,39],[85,416,155,122,90],[244,421,152,117,81],[400,416,66,122,30]],[[4,600,95,90,40],[103,542,95,148,54],[202,584,95,106,55],[301,576,100,114,55],[405,600,95,90,40]],[[4,702,84,114,42],[92,699,81,117,30],[177,694,97,122,34],[278,740,124,76,62],[406,770,142,46,71]],[[4,833,72,113,38],[80,830,125,116,55],[209,820,74,126,35]],[[4,965,96,90,41],[104,968,146,87,73],[254,956,129,99,53],[387,950,75,105,40]],[[4,1116,83,96,46],[91,1059,81,153,47],[176,1072,91,140,49],[271,1091,70,121,34]],[[4,1216,75,130,36],[83,1232,94,114,50],[181,1219,170,127,95],[355,1232,107,114,46],[466,1216,77,130,39]],[[4,1350,83,132,37],[91,1352,62,130,29]]],
    astrella: [[[4,4,93,129,43],[101,6,94,127,44],[199,5,93,128,43],[296,6,94,127,43],[394,13,122,120,63],[520,7,119,126,61],[643,14,134,119,76],[781,10,123,123,67],[908,8,115,125,58],[1027,12,107,121,52]],[[4,137,93,129,42],[101,138,140,128,59],[245,138,93,128,43]],[[4,270,116,136,65],[124,283,159,123,75],[287,280,154,126,84],[445,283,123,123,66]],[[4,410,116,128,59],[124,411,128,127,68],[256,417,172,121,86],[432,412,149,126,75]],[[4,585,117,93,66],[125,542,115,136,59],[244,564,118,114,58],[366,564,100,114,48],[470,585,117,93,66]],[[4,691,107,118,63],[115,689,92,120,45],[211,682,105,127,45],[320,701,131,108,62],[455,758,153,51,76]],[[4,813,101,140,56],[109,836,141,117,68],[254,829,104,124,47]],[[4,972,99,94,48],[107,957,158,109,79],[269,958,129,108,53],[402,961,99,105,49]],[[4,1096,106,119,54],[114,1070,101,145,49],[219,1087,122,128,51],[345,1089,108,126,36]],[[4,1219,135,141,69],[143,1238,124,122,64],[271,1233,313,127,156],[588,1236,125,124,56],[717,1233,91,127,40]],[[4,1370,150,124,83],[158,1364,82,130,35]]],
    ignis: [[[4,7,91,123,42],[99,5,91,125,42],[194,11,91,119,40],[289,7,91,123,41],[384,7,80,123,42],[468,4,64,126,28],[536,5,73,125,35],[613,5,77,125,39],[694,4,66,126,28],[764,7,85,123,41]],[[4,134,91,123,42],[99,135,111,122,49],[214,134,90,123,41]],[[4,263,101,120,46],[109,269,90,114,56],[203,262,113,121,63],[320,261,109,122,57]],[[4,397,112,100,63],[120,397,161,100,80],[285,387,125,110,67],[414,391,112,106,53]],[[4,541,83,92,26],[91,501,84,132,47],[179,533,93,100,52],[276,519,97,114,51],[377,541,83,92,26]],[[4,643,85,116,39],[93,640,82,119,31],[179,637,94,122,30],[277,680,121,79,60],[402,712,144,47,72]],[[4,763,75,131,34],[83,782,87,112,44],[174,784,74,110,37]],[[4,912,83,84,34],[91,910,139,86,69],[234,913,130,83,65],[368,898,81,98,35]],[[4,1056,76,81,44],[84,1004,79,133,45],[167,1000,84,137,47],[255,1059,106,78,53]],[[4,1141,96,135,46],[104,1175,152,101,76],[260,1155,120,121,63],[384,1141,160,135,96],[548,1155,78,121,35]],[[4,1280,80,136,34],[88,1293,55,123,27]]],
    chrono: [[[4,7,107,120,51],[115,6,108,121,52],[227,9,108,118,50],[339,7,108,120,51],[451,7,107,120,49],[562,4,105,123,46],[671,5,105,122,47],[780,5,108,122,49],[892,4,104,123,46],[1000,7,108,120,49]],[[4,131,107,120,51],[115,135,160,116,80],[279,131,107,120,51]],[[4,270,120,115,60],[128,278,132,107,77],[264,255,154,130,84],[422,278,143,107,55]],[[4,403,107,120,53],[115,389,163,134,89],[282,408,166,115,83],[452,406,124,117,78]],[[4,566,111,90,55],[119,527,106,129,67],[229,559,120,97,72],[353,546,118,110,66],[475,566,111,90,55]],[[4,660,89,134,48],[97,678,86,116,36],[187,672,92,122,33],[283,711,118,83,59],[405,748,141,46,70]],[[4,798,108,132,63],[116,806,146,124,67],[266,814,95,116,46]],[[4,939,111,90,54],[119,945,158,84,79],[281,948,162,81,81],[447,934,89,95,45]],[[4,1070,111,102,51],[119,1068,126,104,72],[249,1033,129,139,79],[382,1090,98,82,52]],[[4,1176,118,131,60],[126,1209,143,98,71],[273,1177,167,130,96],[444,1197,155,110,77],[603,1184,70,123,34]],[[4,1311,134,133,82],[142,1320,64,124,31]]],
    takeda: [[[33,17,181,170,69],[257,24,184,163,71],[486,15,181,172,71],[713,17,181,170,71],[29,206,188,173,67],[258,205,185,174,63],[479,206,191,172,72],[704,207,194,171,74],[925,209,200,168,74],[1156,208,194,169,75]],[[33,782,181,170,69],[231,792,224,160,71],[487,783,180,169,71]],[[6,971,180,173,116],[258,971,185,173,63],[469,964,209,178,88],[701,988,199,155,103]],[[23,1592,155,126,75],[231,1557,221,160,71],[458,1558,227,159,71],[713,1548,181,169,71]],[[30,427,190,143,65],[256,390,120,178,59],[469,391,147,179,82],[696,388,154,175,80],[943,411,135,157,76]],[[35,577,141,184,66],[271,596,124,165,63],[495,596,142,165,70],[709,599,166,129,100],[925,686,196,74,111]],[[30,1192,190,143,65],[241,1155,206,178,102],[465,1206,238,126,62],[717,1195,132,139,71]],[[16,1345,153,180,84],[261,1363,173,158,51],[492,1361,151,162,77],[685,1380,203,146,93],[927,1377,204,149,68]],[[21,1773,178,136,88],[270,1724,135,186,54],[481,1733,133,170,72],[694,1770,199,141,83]],[[24,1922,150,180,74],[174,1967,280,131,119],[454,1929,213,170,110],[667,1928,240,177,130],[907,1930,172,170,105]],[[69,2121,80,170,39],[260,2128,174,163,69],[480,2122,186,169,97],[733,2121,110,170,53]]],
    voss: [[[4,6,69,119,33],[77,6,78,119,38],[159,5,67,120,33],[230,6,69,119,33],[303,8,72,117,35],[379,4,58,121,34],[441,5,68,120,37],[513,5,66,120,35],[583,4,62,121,34],[649,7,76,118,35]],[[4,129,69,119,32],[77,129,133,119,46],[214,129,70,119,31]],[[4,255,75,118,38],[83,252,69,121,36],[156,254,146,119,79],[306,253,81,120,39]],[[4,377,134,119,52],[142,377,167,119,83],[313,377,114,119,42],[431,377,68,119,31]],[[4,539,102,88,47],[110,500,81,127,43],[195,532,96,95,51],[295,520,99,107,49],[398,539,102,88,47]],[[4,633,96,120,60],[104,640,85,113,35],[193,631,92,122,33],[289,670,116,83,58],[409,707,139,46,69]],[[4,762,73,121,41],[81,766,116,117,53],[201,757,75,126,35]],[[4,887,102,88,47],[110,891,148,84,74],[262,891,137,84,68],[403,888,101,87,49]],[[4,1010,111,110,57],[119,979,129,141,75],[252,981,111,139,54],[367,1004,78,116,38]],[[4,1142,90,119,46],[98,1124,170,137,81],[272,1130,313,131,156],[589,1138,135,123,67],[728,1142,61,119,31]],[[4,1265,80,122,38],[88,1265,54,122,28]]],
  };

  const COSTUME_FRAMES = {"astrella_armor":[[[6,9,80,128,36],[92,6,74,131,29],[172,9,81,128,37],[259,19,97,118,52],[362,19,99,118,49],[467,20,107,117,60],[580,19,104,118,60]],[[6,176,113,117,64],[125,143,117,150,50],[248,177,96,116,36]],[[6,346,156,110,50],[168,299,95,157,49]],[[6,632,222,142,68],[234,462,376,312,253],[616,657,308,117,179]]],"astrella_cyber":[[[6,6,101,128,36],[113,6,101,128,37],[220,24,133,110,18],[359,24,95,110,13],[460,22,133,112,11],[599,25,140,109,13]],[[6,173,140,104,51],[152,140,148,137,46],[306,167,203,110,49],[515,173,217,104,50]],[[6,336,180,98,53],[192,283,188,151,94],[386,292,114,142,66]],[[6,468,196,136,46],[208,440,406,164,254],[620,499,328,105,199]]],"astrella_legend":[[[6,6,94,128,39],[106,6,94,128,39],[206,28,87,106,36],[299,29,128,105,49],[433,31,127,103,63],[566,30,87,104,34]],[[6,152,114,105,37],[126,140,111,117,36],[243,152,184,105,37],[433,207,136,50,108],[575,152,141,105,37]],[[6,291,81,101,41],[93,263,198,129,93],[297,269,91,123,34]],[[6,398,173,102,96],[185,406,168,94,76]]],"astrella_street":[[[6,7,66,128,31],[78,6,65,129,31],[149,18,81,117,40],[236,18,82,117,40],[324,18,87,117,43]],[[6,141,68,111,35],[80,141,86,111,36],[172,141,74,111,41]],[[6,280,105,111,40],[117,260,128,131,63],[251,258,57,133,24]],[[6,410,211,126,65],[223,397,349,139,211],[578,437,289,99,177]]],"astrella_yukata":[[[6,6,126,128,54],[138,6,126,128,54],[270,19,130,115,45],[406,19,139,115,52],[551,19,145,115,45],[702,19,149,115,57]],[[6,153,142,118,51],[154,140,133,131,51],[293,154,192,117,51],[491,155,157,116,44]],[[6,307,167,115,43],[179,277,84,145,50]],[[6,575,168,144,46],[180,428,399,291,308],[585,617,216,102,110]]],"chrono_armor":[[[6,6,127,128,54],[139,6,124,128,54],[269,29,145,105,60],[420,25,153,109,68],[579,26,153,108,70],[738,25,154,109,42]],[[6,147,196,113,59],[208,140,303,120,162],[517,148,171,112,58]],[[6,318,178,97,95],[190,266,264,149,100],[460,327,211,88,102]],[[6,437,185,94,115],[197,421,279,110,147],[482,441,164,90,59],[652,424,203,107,108]]],"chrono_cyber":[[[6,6,129,128,55],[141,6,129,128,55],[276,6,130,128,56],[412,25,124,109,45],[542,25,139,109,48],[687,25,131,109,44]],[[6,156,235,114,56],[247,140,293,130,141],[546,156,111,114,56]],[[6,302,132,118,75],[144,276,249,144,101],[399,326,180,94,84]],[[6,455,102,104,52],[114,467,85,92,41],[205,441,235,118,109],[446,426,150,133,95],[602,445,185,114,88]]],"chrono_legend":[[[6,6,119,128,39],[131,6,118,128,38],[255,30,105,104,50],[366,31,178,103,62],[550,31,178,103,52]],[[6,148,161,109,43],[173,140,271,117,159],[450,147,161,110,44]],[[6,303,96,90,45],[108,263,303,130,128],[417,303,134,90,66]],[[6,413,93,94,45],[105,400,97,107,41],[208,412,228,95,117],[442,406,158,101,147],[606,399,216,108,114]]],"chrono_street":[[[6,6,64,128,35],[76,6,64,128,36],[146,27,119,107,49],[271,27,110,107,49],[387,27,119,107,34],[512,27,120,107,44]],[[6,159,168,106,51],[180,143,151,122,59],[337,140,212,125,92]],[[6,300,85,100,41],[97,271,231,129,126],[334,292,189,108,80]],[[6,438,164,86,72],[176,420,253,104,89],[435,406,141,118,71]]],"chrono_yukata":[[[6,6,103,128,73],[115,6,82,128,36],[203,29,119,105,48],[328,29,97,105,47],[431,28,130,106,47],[567,28,132,106,47]],[[6,158,160,105,47],[172,140,217,123,111],[395,158,100,105,49]],[[6,304,125,94,55],[137,269,197,129,89],[340,309,195,89,97]],[[6,421,133,102,48],[145,404,233,119,115],[384,406,138,117,113],[528,419,259,104,96]]],"ignis_armor":[[[6,6,111,128,59],[123,6,121,128,69],[250,26,142,108,80],[398,27,147,107,79],[551,25,137,109,71],[694,24,118,110,53]],[[6,158,150,108,54],[162,163,161,103,89],[329,140,226,126,98],[561,142,214,124,99]],[[6,322,173,85,60],[185,272,139,135,67],[330,277,96,130,54]],[[6,413,133,128,87],[145,455,206,86,115],[357,418,407,123,217]]],"ignis_cyber":[[[6,6,130,128,64],[142,6,130,128,64],[278,6,130,128,64],[414,22,127,112,61],[547,22,127,112,62],[680,20,125,114,55]],[[6,163,140,92,57],[152,163,159,92,91],[317,145,129,110,69],[452,140,160,115,51]],[[6,328,126,73,55],[138,261,150,140,76],[294,264,121,137,55]],[[6,407,138,124,81],[150,447,149,84,78],[305,413,532,118,326]]],"ignis_legend":[[[6,6,99,128,56],[111,6,96,128,52],[213,30,124,104,50],[343,30,128,104,48],[477,30,127,104,48]],[[6,192,145,71,82],[157,140,197,123,94],[360,147,190,116,86]],[[6,308,155,89,50],[167,314,67,83,37],[240,269,115,128,53],[361,272,105,125,55]],[[6,403,98,127,45],[110,435,215,95,110],[331,432,111,98,46],[448,410,326,120,158]]],"ignis_street":[[[6,6,93,128,45],[105,6,93,128,46],[204,23,113,111,59],[323,27,129,107,58],[458,28,127,106,52]],[[6,140,181,105,55],[193,140,159,105,57],[358,148,131,97,50]],[[6,251,245,261,139]],[[6,573,121,92,59],[133,532,99,133,49],[238,574,210,91,100],[454,518,99,147,48],[559,569,120,96,58],[685,540,336,125,153]]],"ignis_yukata":[[[6,6,91,128,45],[103,6,95,128,45],[204,6,86,128,42],[296,6,90,128,44],[392,6,90,128,44],[488,6,90,128,44]],[[6,141,122,124,45],[134,145,128,120,46],[268,140,166,125,52]],[[6,322,100,98,45],[112,291,115,129,43],[233,285,141,135,86],[380,271,143,149,69]],[[6,426,268,127,115],[280,462,99,91,49],[385,433,295,120,135]]],"kuro_armor":[[[6,26,169,128,98],[181,35,169,119,74],[356,26,161,128,85],[523,10,211,144,36],[740,8,214,146,35],[960,6,211,148,39]],[[6,160,251,153,102],[263,194,264,119,125],[533,185,289,128,144],[828,161,157,152,84],[991,160,195,153,72]],[[6,319,125,203,36],[137,327,131,195,92],[274,396,207,126,102]],[[6,573,182,122,11],[194,528,425,167,271],[625,556,180,139,71]]],"kuro_cyber":[[[6,35,192,128,93],[204,34,193,129,94],[403,6,225,157,37],[634,6,221,157,38],[861,6,220,157,38],[1087,6,217,157,38]],[[6,178,294,161,95],[306,179,389,160,262],[701,179,283,160,156],[990,169,172,170,90],[1168,169,172,170,91]],[[6,345,144,241,13],[156,371,140,215,122],[302,443,321,143,163]],[[6,641,197,142,34],[209,592,617,191,377],[832,620,168,163,88]]],"kuro_legend":[[[6,48,218,128,112],[230,48,219,128,113],[455,6,211,170,54],[672,6,213,170,39],[891,8,212,168,59]],[[6,211,248,143,130],[260,198,286,156,173],[552,182,201,172,80],[759,182,200,172,80]],[[6,366,169,191,56],[181,360,343,197,169],[530,397,187,160,80]],[[6,620,246,136,65],[258,563,413,193,210],[677,598,189,158,81]]],"kuro_street":[[[6,24,155,128,74],[167,24,158,128,75],[331,6,183,146,40],[520,7,202,145,30],[728,6,190,146,33]],[[6,159,226,150,80],[238,158,276,151,81],[520,159,269,150,79],[795,174,163,135,33]],[[6,315,108,198,24],[120,339,161,174,100],[287,378,217,135,111]],[[6,557,165,128,26],[177,519,370,166,220],[553,539,135,146,75]]],"kuro_yukata":[[[6,15,145,128,70],[157,23,154,120,72],[317,9,135,134,62],[458,6,173,137,10],[637,6,173,137,29],[816,6,179,137,31]],[[6,164,242,137,70],[254,167,234,134,122],[494,149,257,152,122],[757,160,288,141,138],[1051,175,226,126,40]],[[6,307,175,175,33],[187,307,194,175,128],[387,361,226,121,117]],[[6,541,159,128,67],[171,488,459,181,213],[636,534,142,135,63]]],"renji_cyber":[[[6,6,88,128,49],[100,6,88,128,48],[194,26,102,108,58],[302,25,94,109,50],[402,26,102,108,54],[510,26,104,108,57]],[[6,157,150,107,59],[162,144,299,120,54],[467,140,168,124,59],[641,159,132,105,61],[779,158,149,106,58]],[[6,270,139,129,86],[151,282,207,117,121],[364,299,154,100,79]],[[6,429,125,108,20],[137,405,304,132,165],[447,427,107,110,57]]],"renji_legend":[[[6,6,99,128,59],[111,6,100,128,59],[217,31,109,103,65],[332,32,102,102,60],[440,32,103,102,60],[549,32,111,102,66]],[[6,174,171,103,52],[183,174,193,103,87],[382,140,199,137,88],[587,175,171,102,70]],[[6,283,146,130,95],[158,296,212,117,119],[376,316,185,97,104]],[[6,423,157,123,60],[169,419,288,127,176],[463,440,165,106,58]]],"renji_armor":[[[6,6,143,128,84],[155,6,144,128,85],[305,17,125,117,52],[436,24,110,110,56],[552,24,152,110,56]],[[6,185,197,107,78],[209,141,260,151,68],[475,140,222,152,69],[703,189,196,103,53]],[[6,298,147,137,92],[159,308,226,127,136],[391,335,113,100,54]],[[6,463,224,105,71],[236,441,277,127,144],[519,456,182,112,108]]],"renji_street":[[[6,6,86,128,46],[98,6,86,128,46],[190,27,99,107,52],[295,27,98,107,51],[399,26,98,108,51]],[[6,182,184,103,52],[196,140,209,145,67],[411,144,201,141,66],[618,182,181,103,52]],[[6,299,104,130,48],[116,291,165,138,80],[287,333,95,96,44]],[[6,462,125,98,28],[137,435,308,125,141],[451,449,151,111,83]]],"renji_yukata":[[[6,8,107,128,39],[119,6,68,130,35],[193,6,72,130,39],[271,28,107,108,52],[384,28,106,108,52],[496,28,108,108,53]],[[6,193,178,111,53],[190,170,253,134,71],[449,142,205,162,77],[660,191,107,113,53],[773,191,159,113,51]],[[6,310,148,141,94],[160,315,204,136,100],[370,350,164,101,56]],[[6,484,145,100,58],[157,457,316,127,181],[479,472,148,112,51]]],"sakura_armor":[[[6,7,97,128,57],[109,7,97,128,57],[212,6,73,129,37],[291,23,116,112,64],[413,24,106,111,57],[525,23,106,112,56]],[[6,143,183,114,79],[195,141,235,116,60],[6,573,180,130,97],[625,143,124,114,65],[755,143,117,114,63]],[[192,589,177,114,87],[187,313,83,112,40],[276,263,185,162,83],[467,298,165,127,96]],[[6,445,291,116,65],[303,431,298,130,166],[607,445,315,116,66]]],"sakura_cyber":[[[6,6,133,128,50],[145,7,131,127,48],[282,14,150,120,57],[438,14,109,120,42],[553,13,161,121,61],[720,14,145,120,35]],[[6,140,182,119,55],[6,572,201,150,72],[213,553,207,169,77],[670,143,168,116,55]],[[426,619,189,103,90],[199,310,67,101,29],[272,265,203,146,84],[481,295,146,116,73]],[[6,420,232,121,116],[244,427,193,114,111],[621,565,366,157,112],[615,426,194,115,55]]],"sakura_legend":[[[6,6,107,128,35],[119,6,67,128,35],[192,19,86,115,42],[284,24,99,110,43],[389,24,108,110,50],[503,24,100,110,39]],[[6,140,152,113,42],[6,694,171,177,53],[351,140,139,113,41]],[[6,287,95,103,42],[107,259,267,131,126],[380,287,214,103,105]],[[6,396,219,129,99],[231,397,402,128,194],[639,422,108,103,51],[6,537,363,145,52]]],"sakura_street":[[[6,6,81,128,44],[93,6,82,128,44],[181,22,106,112,56],[293,23,105,111,56],[404,23,106,111,57],[516,23,100,111,43]],[[6,154,180,111,57],[192,153,258,112,57],[456,140,209,125,114],[671,153,189,112,58]],[[6,313,193,102,73],[205,271,219,144,115],[430,307,169,108,88]],[[6,565,339,137,54],[149,433,195,113,53],[350,433,200,113,118],[351,558,362,144,119],[717,433,127,113,53],[719,587,230,115,54]]],"sakura_yukata":[[[6,6,101,128,30],[113,6,98,128,28],[217,25,132,109,44],[355,26,136,108,47],[497,26,101,108,47],[604,26,135,108,46]],[[6,140,169,114,47],[6,546,202,146,76],[214,541,205,151,78],[591,140,163,114,47]],[[6,296,149,104,73],[161,260,199,140,120],[366,307,165,93,86]],[[6,416,205,113,84],[217,416,140,113,48],[425,555,293,137,49],[515,415,141,114,48],[724,576,277,116,49]]],"volt_armor":[[[6,12,82,128,33],[94,12,82,128,33],[182,6,83,134,53],[271,8,90,132,52],[367,8,94,132,51],[467,8,95,132,52]],[[6,147,192,118,46],[204,146,229,119,47],[439,146,204,119,68]],[[6,271,150,157,69],[162,294,168,134,93],[336,315,104,113,48]],[[6,442,257,126,48],[269,434,492,134,48],[767,442,321,126,48]]],"volt_cyber":[[[6,6,97,128,49],[109,6,98,128,49],[213,31,100,103,37],[319,31,103,103,38],[428,31,135,103,44],[569,31,109,103,28]],[[6,166,160,106,47],[172,140,208,132,107],[386,166,115,106,23]],[[6,278,134,146,46],[146,286,159,138,79],[311,333,105,91,48]],[[6,430,216,113,46],[228,430,452,113,46],[686,431,324,112,45]]],"volt_legend":[[[6,6,94,128,55],[106,6,94,128,55],[206,6,94,128,55],[306,21,120,113,62],[432,21,120,113,62],[558,21,120,113,50]],[[6,140,241,132,131]],[[6,278,174,155,74],[186,292,177,141,93],[369,330,122,103,67]],[[6,443,193,119,71],[205,439,509,123,72],[720,443,322,119,72]]],"volt_street":[[[6,6,95,128,51],[107,6,95,128,50],[208,7,89,127,46],[303,7,89,127,46],[398,7,89,127,47]],[[6,151,146,115,47],[158,151,178,115,48],[342,157,104,109,47],[452,140,58,126,19]],[[6,272,112,135,51],[124,280,142,127,71],[272,314,89,93,46]],[[6,413,287,115,50],[299,413,122,115,49],[427,464,279,64,160],[712,413,123,115,49],[841,475,147,53,95]]],"volt_yukata":[[[6,7,113,128,56],[125,6,91,129,56],[222,24,136,111,40],[364,24,88,111,37],[458,24,150,111,39],[614,24,162,111,47]],[[6,141,206,106,44],[218,141,209,106,44],[433,151,88,96,36],[527,141,203,106,44]],[[6,253,143,145,79],[155,263,212,135,105],[373,298,112,100,52]],[[6,404,287,114,46],[299,404,425,114,46],[730,405,288,113,47]]]};
  // Idle poses at the start of frame row 0; the rest of row 0 is the walk cycle.
  // Floaters: which idle poses to cycle (the base sheets' first pose is weaponless, so it is skipped and the weapon never pops in and out)
  const HOVER_HEROES = new Set(["astrella", "volt"]);
  const IDLE_N = {"takeda":4,"astrella":4,"astrella_armor":3,"astrella_cyber":2,"astrella_legend":2,"astrella_street":2,"astrella_yukata":2,"chrono":4,"chrono_armor":2,"chrono_cyber":3,"chrono_legend":2,"chrono_street":2,"chrono_yukata":2,"ignis":4,"ignis_armor":2,"ignis_cyber":3,"ignis_legend":2,"ignis_street":2,"ignis_yukata":2,"kuro":4,"kuro_armor":3,"kuro_cyber":2,"kuro_legend":2,"kuro_street":2,"kuro_yukata":3,"renji":4,"renji_armor":2,"renji_cyber":2,"renji_legend":2,"renji_street":2,"renji_yukata":3,"sakura":4,"sakura_armor":3,"sakura_cyber":3,"sakura_legend":3,"sakura_street":2,"sakura_yukata":2,"volt":4,"voss":4,"volt_armor":3,"volt_cyber":2,"volt_legend":3,"volt_street":2,"volt_yukata":2};

  // Costume sheets cut separately from the base sheet (own frame table)
  const EXTRA_COSTUME_FRAMES = { takeda_hollow: [[[33,17,181,170,69],[257,24,184,163,71],[486,15,182,172,71],[713,18,181,169,71],[29,206,188,172,67],[258,205,185,173,63],[479,206,192,172,72],[704,207,194,171,74],[925,209,200,168,74],[1156,208,194,169,73]],[[33,782,181,170,70],[231,792,224,160,71],[487,783,180,169,70]],[[6,971,180,173,116],[258,971,185,172,64],[469,964,209,178,97],[701,988,199,155,106]],[[13,1569,148,148,71],[236,1556,213,161,92],[470,1560,199,157,60],[713,1548,181,169,71]],[[30,427,190,143,65],[256,390,120,178,59],[469,392,147,178,82],[696,388,154,175,80],[943,411,135,157,76]],[[35,577,145,184,65],[271,596,124,165,63],[495,596,142,165,70],[709,599,166,129,100],[925,685,196,78,112]],[[30,1192,190,143,65],[241,1155,206,178,102],[465,1206,238,126,62],[717,1195,131,140,70]],[[16,1345,153,180,84],[261,1360,174,161,46],[492,1361,151,162,77],[685,1380,203,146,89],[927,1377,203,149,68]],[[20,1764,180,149,89],[273,1727,131,188,46],[467,1733,154,175,81],[695,1798,206,112,83]],[[11,1937,208,167,94],[233,1959,216,134,81],[464,1926,203,173,98],[687,1926,215,178,108],[943,1924,180,176,81]],[[57,2118,106,173,51],[258,2118,157,173,65],[472,2112,202,179,57],[730,2118,118,173,65]]] };

  const IMG_CACHE = {};
  const PORTRAIT_CACHE = {};

  function heroDef(id) { return HEROES.find((h) => h.id === id) || HEROES[0]; }
  // Which costume tiers a hero can wear: the shared ones, plus tiers made for that hero only. Takeda has just his Hollowed form.
  function tiersFor(heroId) {
    return COSTUME_TIERS.filter((t) => t.id === "default" || (t.only ? t.only === heroId : heroId !== "takeda"));
  }
  function tierDef(cid) { return COSTUME_TIERS.find((t) => t.id === cid) || COSTUME_TIERS[0]; }

  function loadSave() {
    try {
      const d = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}");
      const unlocked = Array.isArray(d.unlocked) && d.unlocked.length ? d.unlocked : ["renji", "sakura", "kuro"];
      const ownedCostumes = Array.isArray(d.ownedCostumes) ? d.ownedCostumes : [];
      const equippedCostumes = (d.equippedCostumes && typeof d.equippedCostumes === "object") ? d.equippedCostumes : {};
      const ownedBombs = Array.isArray(d.ownedBombs) && d.ownedBombs.length ? d.ownedBombs : ["beacon"];
      const ownedTables = Array.isArray(d.ownedTables) && d.ownedTables.length ? d.ownedTables : ["dealer"];
      const ownedBacks = Array.isArray(d.ownedBacks) && d.ownedBacks.length ? d.ownedBacks : ["crimson"];
      const ownedVfx = Array.isArray(d.ownedVfx) && d.ownedVfx.length ? d.ownedVfx : ["classic"];
      const ownedTitles = Array.isArray(d.ownedTitles) && d.ownedTitles.length ? d.ownedTitles : ["none"];
      const ownedFrames = Array.isArray(d.ownedFrames) && d.ownedFrames.length ? d.ownedFrames : ["none"];
      const ownedMusic = Array.isArray(d.ownedMusic) && d.ownedMusic.length ? d.ownedMusic : ["lobby", "lobby_streets", "lobby_fighter", "lobby_brawl", "lobby_bomber", "select", "brawl"];
      const heroLoyalty = (d.heroLoyalty && typeof d.heroLoyalty === "object") ? d.heroLoyalty : {};
      return {
        ...d,
        heroLoyalty,
        ownedTables,
        ownedBacks,
        ownedVfx,
        vfxPack: ownedVfx.includes(d.vfxPack) ? d.vfxPack : "classic",
        ownedTitles,
        titleId: ownedTitles.includes(d.titleId) ? d.titleId : "none",
        ownedFrames,
        frameId: ownedFrames.includes(d.frameId) ? d.frameId : "none",
        ownedMusic,
        jukeboxLobby: d.jukeboxLobby && ownedMusic.includes(d.jukeboxLobby) ? d.jukeboxLobby : "",
        jukeboxBattle: d.jukeboxBattle && ownedMusic.includes(d.jukeboxBattle) ? d.jukeboxBattle : "",
        bossRushClear: !!d.bossRushClear,
        bossRushBestMs: Number(d.bossRushBestMs || 0),
        cardStats: {
          bjWins: Number(d.cardStats?.bjWins || 0),
          bjNaturals: Number(d.cardStats?.bjNaturals || 0),
          pokerHands: Number(d.cardStats?.pokerHands || 0),
          pokerTables: Number(d.cardStats?.pokerTables || 0),
          pokerBigHands: Number(d.cardStats?.pokerBigHands || 0),
        },
        brawlStats: {
          wins: Number(d.brawlStats?.wins || 0),
          kos: Number(d.brawlStats?.kos || 0),
        },
        announcedChallenges: Array.isArray(d.announcedChallenges) ? d.announcedChallenges : [],
        cardTable: ownedTables.includes(d.cardTable) ? d.cardTable : "dealer",
        cardBack: ownedBacks.includes(d.cardBack) ? d.cardBack : "crimson",
        beacons: Number(d.beacons || 0),
        unlocked,
        ownedCostumes,
        equippedCostumes,
        ownedBombs,
        bomb: d.bomb || "beacon",
        selectedHero: unlocked.includes(d.selectedHero) ? d.selectedHero : (unlocked.includes(d.brawlChar) ? d.brawlChar : "renji"),
      };
    } catch {
      return {
        beacons: 0, heroLoyalty: {}, unlocked: ["renji", "sakura", "kuro"], ownedCostumes: [], equippedCostumes: {},
        ownedBombs: ["beacon"], bomb: "beacon", selectedHero: "renji",
        ownedTables: ["dealer"], cardTable: "dealer", ownedBacks: ["crimson"], cardBack: "crimson",
        ownedVfx: ["classic"], vfxPack: "classic", ownedTitles: ["none"], titleId: "none",
        ownedFrames: ["none"], frameId: "none", ownedMusic: ["lobby", "select", "brawl"],
        jukeboxLobby: "", jukeboxBattle: "", bossRushClear: false, bossRushBestMs: 0,
        cardStats: { bjWins: 0, bjNaturals: 0, pokerHands: 0, pokerTables: 0, pokerBigHands: 0 },
        brawlStats: { wins: 0, kos: 0 },
        announcedChallenges: [],
      };
    }
  }

  function loyaltyLevelForXp(xp) {
    let lv = 1;
    for (let i = 2; i < LOYALTY_XP.length; i++) {
      if (xp >= LOYALTY_XP[i]) lv = i;
    }
    return lv;
  }

  function getLoyalty(heroId, saveOpt) {
    const s = saveOpt || loadSave();
    const rec = (s.heroLoyalty && s.heroLoyalty[heroId]) || {};
    const xp = Math.max(0, Math.floor(Number(rec.xp || 0)));
    const level = loyaltyLevelForXp(xp);
    const prevXp = LOYALTY_XP[level] || 0;
    const nextXp = level < 10 ? LOYALTY_XP[level + 1] : LOYALTY_XP[10];
    const pct = level >= 10 ? 100 : Math.max(0, Math.min(100, Math.round(((xp - prevXp) / Math.max(1, nextXp - prevXp)) * 100)));
    return {
      xp,
      level,
      prevXp,
      nextXp,
      pct,
      title: LOYALTY_TITLES[level] || "Rookie",
      matches: Math.max(0, Math.floor(Number(rec.matches || 0))),
      wins: Math.max(0, Math.floor(Number(rec.wins || 0))),
      s1Clear: !!rec.s1Clear,
    };
  }

  function addLoyalty(heroId, opts = {}) {
    if (!heroId || !HEROES.some((h) => h.id === heroId)) return null;
    if (heroId === "takeda") return null;   // Takeda has no loyalty
    const s = loadSave();
    const cur = (s.heroLoyalty && s.heroLoyalty[heroId]) || { xp: 0, matches: 0, wins: 0, s1Clear: false };
    const oldLevel = loyaltyLevelForXp(cur.xp || 0);
    const xpAdd = Math.max(0, Math.floor(Number(opts.xp || 0)));
    const nextXp = Math.min(99999, (cur.xp || 0) + xpAdd);
    const newLevel = loyaltyLevelForXp(nextXp);
    const s1NewlyCleared = !!opts.s1Clear && !cur.s1Clear;
    s.heroLoyalty = {
      ...(s.heroLoyalty || {}),
      [heroId]: {
        xp: nextXp,
        matches: (cur.matches || 0) + (opts.countMatch === false ? 0 : 1),
        wins: (cur.wins || 0) + (opts.won ? 1 : 0),
        s1Clear: !!cur.s1Clear || !!opts.s1Clear,
      },
    };
    saveState(s);
    if (newLevel > oldLevel || s1NewlyCleared) {
      window.BeaconSfx?.play?.("unlock");
      checkChallengeProgress();
    }
    return { leveledUp: newLevel > oldLevel, oldLevel, newLevel, s1NewlyCleared, xpAdded: xpAdd };
  }

  function canUnlockCostume(heroId, tierId, saveOpt) {
    const s = saveOpt || loadSave();
    const tier = tierDef(tierId);
    const loy = getLoyalty(heroId, s);
    const reqLevel = tier.reqLevel || 1;
    const reqS1 = !!tier.reqS1;
    const hasLevel = loy.level >= reqLevel;
    const hasS1 = !reqS1 || loy.s1Clear;
    const hasBeacons = s.beacons >= tier.cost;
    let lockReason = "";
    if (!hasLevel && !hasS1) lockReason = `Needs Lv.${reqLevel} & Season 1 Clear`;
    else if (!hasLevel) lockReason = `Needs Lv.${reqLevel} Loyalty (Now Lv.${loy.level})`;
    else if (!hasS1) lockReason = `Needs Season 1 Clear with ${heroDef(heroId).name}`;
    return { ok: hasLevel && hasS1 && hasBeacons, reqLevel, reqS1, hasLevel, hasS1, hasBeacons, lockReason, loy };
  }

  // Takeda is a challenge hero: beat him in Beacon Streets once with Renji and once with Ignis to unlock him (free).
  function recordTakedaBeat(heroId) {
    if (heroId !== "renji" && heroId !== "ignis") return { unlockedNow: false };
    const s = loadSave();
    const beat = Array.isArray(s.takedaBeat) ? s.takedaBeat.slice() : [];
    if (!beat.includes(heroId)) beat.push(heroId);
    let unlockedNow = false;
    const next = { ...s, takedaBeat: beat };
    if (beat.includes("renji") && beat.includes("ignis") && !s.unlocked.includes("takeda")) {
      next.unlocked = [...s.unlocked, "takeda"];
      unlockedNow = true;
    }
    saveState(next);
    return { unlockedNow, beat };
  }

  function hasAnyS1Clear(saveOpt) {
    const s = saveOpt || loadSave();
    return Object.values(s.heroLoyalty || {}).some((r) => r && r.s1Clear);
  }
  function maxLoyaltyLevel(saveOpt) {
    const s = saveOpt || loadSave();
    let best = 1;
    for (const r of Object.values(s.heroLoyalty || {})) {
      if (r && r.xp) best = Math.max(best, loyaltyLevelForXp(r.xp));
    }
    return best;
  }
  function checkUnlockReq(item, saveOpt) {
    const s = saveOpt || loadSave();
    const cs = s.cardStats || {};
    if (item.reqS1 && !hasAnyS1Clear(s)) return { ok: false, reason: "Needs Season 1 Clear" };
    if (item.reqBossRush && !s.bossRushClear) return { ok: false, reason: "Needs Boss Rush Clear" };
    if (item.reqLoyalty && maxLoyaltyLevel(s) < item.reqLoyalty) return { ok: false, reason: `Needs Hero Loyalty Lv.${item.reqLoyalty}` };
    if (item.reqBjWins && (cs.bjWins || 0) < item.reqBjWins) return { ok: false, reason: `Blackjack Wins (${cs.bjWins || 0}/${item.reqBjWins})` };
    if (item.reqBjNaturals && (cs.bjNaturals || 0) < item.reqBjNaturals) return { ok: false, reason: `Natural 21s (${cs.bjNaturals || 0}/${item.reqBjNaturals})` };
    if (item.reqPokerHands && (cs.pokerHands || 0) < item.reqPokerHands) return { ok: false, reason: `Poker Wins (${cs.pokerHands || 0}/${item.reqPokerHands})` };
    if (item.reqPokerTables && (cs.pokerTables || 0) < item.reqPokerTables) return { ok: false, reason: `Poker Tables (${cs.pokerTables || 0}/${item.reqPokerTables})` };
    if (item.reqPokerBigHands && (cs.pokerBigHands || 0) < item.reqPokerBigHands) return { ok: false, reason: `Flush+ Hands (${cs.pokerBigHands || 0}/${item.reqPokerBigHands})` };
    if (item.reqBomberWins && (s.wins || 0) < item.reqBomberWins) return { ok: false, reason: `Bomber Wins (${s.wins || 0}/${item.reqBomberWins})` };
    if (item.reqBomberKos && (s.kos || 0) < item.reqBomberKos) return { ok: false, reason: `Bomber KOs (${s.kos || 0}/${item.reqBomberKos})` };
    if (item.reqBrawlWins && (s.brawlStats?.wins || 0) < item.reqBrawlWins) return { ok: false, reason: `Brawl Wins (${s.brawlStats?.wins || 0}/${item.reqBrawlWins})` };
    if (item.reqBrawlKos && (s.brawlStats?.kos || 0) < item.reqBrawlKos) return { ok: false, reason: `Brawl KOs (${s.brawlStats?.kos || 0}/${item.reqBrawlKos})` };
    if (item.reqFighterWins && (s.fighterWins || 0) < item.reqFighterWins) return { ok: false, reason: `Fighter Wins (${s.fighterWins || 0}/${item.reqFighterWins})` };
    if (item.reqArcadeClears && (s.arcadeClears || 0) < item.reqArcadeClears) return { ok: false, reason: `Arcade Clears (${s.arcadeClears || 0}/${item.reqArcadeClears})` };
    return { ok: true, reason: "" };
  }

  function hasChallengeGate(item) {
    return !!(item.reqS1 || item.reqBossRush || item.reqLoyalty || item.reqBjWins || item.reqBjNaturals
      || item.reqPokerHands || item.reqPokerTables || item.reqPokerBigHands
      || item.reqBomberWins || item.reqBomberKos || item.reqBrawlWins || item.reqBrawlKos
      || item.reqFighterWins || item.reqArcadeClears);
  }

  function showChallengeBanner(label, kind) {
    try {
      const el = document.createElement("div");
      el.className = "bc-challenge-toast";
      el.innerHTML = `<span class="bc-ct-ic">🏆</span><div><b>CHALLENGE COMPLETE!</b><small>${escHtml(label)} (${escHtml(kind)}) unlocked in Armory</small></div>`;
      document.body.appendChild(el);
      setTimeout(() => el.classList.add("show"), 20);
      setTimeout(() => { el.classList.remove("show"); setTimeout(() => el.remove(), 350); }, 4200);
    } catch {}
  }

  function checkChallengeProgress() {
    const s = loadSave();
    const seen = new Set(s.announcedChallenges || []);
    const newly = [];
    const pools = [
      { kind: "Frame", items: FRAMES },
      { kind: "Title", items: TITLES },
      { kind: "Bomb", items: BOMBS },
      { kind: "Music Disc", items: MUSIC_DISCS },
    ];
    for (const pool of pools) {
      for (const it of pool.items) {
        if (!hasChallengeGate(it)) continue;
        const key = `${pool.kind}:${it.id}`;
        if (seen.has(key)) continue;
        if (checkUnlockReq(it, s).ok) {
          seen.add(key);
          newly.push({ name: it.name, kind: pool.kind });
        }
      }
    }
    if (newly.length) {
      s.announcedChallenges = [...seen];
      saveState(s);
      window.BeaconSfx?.play?.("unlock");
      newly.slice(0, 2).forEach((item, idx) => {
        setTimeout(() => showChallengeBanner(item.name, item.kind), idx * 900);
      });
    }
    return newly;
  }

  function recordBrawlStat(delta = {}) {
    const s = loadSave();
    const bs = { ...(s.brawlStats || { wins: 0, kos: 0 }) };
    bs.wins = (bs.wins || 0) + Math.max(0, Math.floor(Number(delta.wins || 0)));
    bs.kos = (bs.kos || 0) + Math.max(0, Math.floor(Number(delta.kos || 0)));
    s.brawlStats = bs;
    saveState(s);
    checkChallengeProgress();
    return bs;
  }

  function recordCardStat(delta = {}) {
    const s = loadSave();
    const cs = { ...(s.cardStats || {}) };
    for (const k of ["bjWins", "bjNaturals", "pokerHands", "pokerTables", "pokerBigHands"]) {
      const add = Math.max(0, Math.floor(Number(delta[k] || 0)));
      if (add > 0) cs[k] = (cs[k] || 0) + add;
    }
    s.cardStats = cs;
    saveState(s);
    checkChallengeProgress();
    return cs;
  }
  function getProfileCosmetics(saveOpt) {
    const s = saveOpt || loadSave();
    const title = TITLES.find((t) => t.id === s.titleId) || TITLES[0];
    const frame = FRAMES.find((f) => f.id === s.frameId) || FRAMES[0];
    return { title, frame, frameClass: frame.id !== "none" ? `bc-frame-${frame.id}` : "" };
  }
  function getVfxPack(saveOpt) {
    const s = saveOpt || loadSave();
    return VFX_PACKS.find((v) => v.id === s.vfxPack) || VFX_PACKS[0];
  }
  function getJukebox(saveOpt) {
    const s = saveOpt || loadSave();
    return { lobby: s.jukeboxLobby || "", battle: s.jukeboxBattle || "" };
  }
  function recordBossRushClear(ms) {
    const s = loadSave();
    const cleanMs = Math.max(1000, Math.floor(Number(ms || 0)));
    const isNewBest = !s.bossRushBestMs || cleanMs < s.bossRushBestMs;
    s.bossRushClear = true;
    if (isNewBest) s.bossRushBestMs = cleanMs;
    saveState(s);
    checkChallengeProgress();
    return { isNewBest, bestMs: s.bossRushBestMs };
  }

  function saveState(s) {
    try {
      const cur = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}");
      const next = {
        ...cur, ...s,
        brawlChar: s.selectedHero || cur.brawlChar || "renji",
        streetsChar: s.selectedHero || cur.streetsChar || "renji",
        charId: s.selectedHero || cur.charId || "renji",
        skin: COSTUMES_ENABLED ? ((s.equippedCostumes && s.equippedCostumes[s.selectedHero]) || cur.skin || "default") : "default",
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(next));
      try {
        window.dispatchEvent(new CustomEvent("beacon:cosmetics-changed", { detail: getProfileCosmetics(next) }));
      } catch {}
    } catch {}
  }

  function getEquippedCostume(heroId) {
    const s = loadSave();
    if (!COSTUMES_ENABLED) return "default";
    return (s.equippedCostumes && s.equippedCostumes[heroId]) || "default";
  }

  function costumeKey(heroId, costumeId) {
    return (!costumeId || costumeId === "default") ? heroId : `${heroId}_${costumeId}`;
  }

  function getSprite(heroId, costumeId) {
    const h = heroDef(heroId);
    const cid = COSTUMES_ENABLED ? (costumeId || getEquippedCostume(h.id)) : "default";
    const key = costumeKey(h.id, cid);
    const hasCustom = cid !== "default" && COSTUME_HERO_SET.has(h.id) && COSTUME_TIERS.some((t) => t.id === cid);
    const finalKey = hasCustom ? key : h.id;
    if (!IMG_CACHE[finalKey]) {
      const im = new Image();
      im.src = `/sprites/${finalKey}.png`;
      IMG_CACHE[finalKey] = im;
    }
    const tier = tierDef(hasCustom ? cid : "default");
    const info = (hasCustom && COSTUME_INFO[h.id]?.[cid]) || null;
    return {
      img: IMG_CACHE[finalKey],
      frames: (hasCustom && EXTRA_COSTUME_FRAMES[finalKey]) || BASE_FRAMES[h.id],
      idleN: 4,
      hover: HOVER_HEROES.has(h.id),   // floats a little above the ground (Astrella, Volt)
      costumeId: hasCustom ? cid : "default",
      label: info ? info.label : "Signature",
      fxColor: info ? info.fxColor : h.color,
      specialName: info ? info.special : h.special,
      mods: tier.mods,
      scale: h.scale || 1.0,
    };
  }

  function getPortrait(heroId) {
    const id = heroDef(heroId).id;
    if (!PORTRAIT_CACHE[id]) {
      const im = new Image();
      im.src = `/portraits/${id}.png`;
      PORTRAIT_CACHE[id] = im;
    }
    return PORTRAIT_CACHE[id];
  }

  // ---- Redesigned 32-Bit Arcade Showcase Shop Modal ----
  let modalEl = null;
  let shopTab = "heroes"; // heroes | costumes | vfx | profile | music | bombs | tables | backs
  let shopHero = "renji";
  let shopCostume = "default";
  let shopBomb = null;
  let shopVfx = "classic";
  let shopProfileKind = "frame"; // frame | title
  let shopFrame = "none";
  let shopTitle = "none";
  let shopMusic = "lobby";
  let jukeboxPreviewPlaying = null;
  let shopCard = { tables: null, backs: null }; // the table or back being looked at
  let previewAnim = "idle"; // idle | walk | light | heavy | special
  let shopRaf = null;
  let shopVfxParticles = [];
  let shopVfxLastBurst = 0;

  const VFX_ART_CACHE = {};
  function getVfxArtImg(packId) {
    const pack = packId ? (VFX_PACKS.find((v) => v.id === packId) || VFX_PACKS[0]) : getVfxPack();
    if (!pack || !pack.art) return null;
    if (!VFX_ART_CACHE[pack.id]) {
      const im = new Image();
      im.src = pack.art;
      VFX_ART_CACHE[pack.id] = im;
    }
    return VFX_ART_CACHE[pack.id];
  }

  // Draws the crisp 32-bit pixel-art VFX impact burst sprite (progress: 0..1 from impact start to fade)
  function drawVfxImpact(ctx, x, y, size = 96, progress = 0.25, packId = null) {
    const im = getVfxArtImg(packId);
    if (!im || !im.complete || !im.naturalWidth) return false;
    const p = Math.max(0, Math.min(1, progress));
    const scale = 0.55 + Math.sin(Math.min(1, p * 1.4) * Math.PI * 0.5) * 0.7;
    const alpha = p < 0.2 ? (p / 0.2) : Math.max(0, 1 - (p - 0.2) / 0.8);
    const sz = size * scale;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(p * 0.55);
    ctx.drawImage(im, -sz / 2, -sz / 2, sz, sz);
    ctx.restore();
    return true;
  }

  // Procedural VFX Pack particle burst helpers (shared across Armory, Streets, Fighter, Brawl)
  function spawnVfxBurst(list, x, y, opts = {}) {
    if (!Array.isArray(list)) return;
    const pack = opts.packId ? (VFX_PACKS.find((v) => v.id === opts.packId) || VFX_PACKS[0]) : getVfxPack();
    const count = opts.count || 10;
    const speed = opts.speed || 220;
    const lifeBase = opts.life || 0.42;
    const palette = pack.id === "classic" && opts.color ? [opts.color, "#ffffff", "#fde047"] : pack.colors;
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const spd = speed * (0.4 + Math.random() * 0.85);
      list.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 14,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - (pack.shape === "ember" ? 65 : pack.shape === "petal" ? 30 : 20),
        life: lifeBase * (0.7 + Math.random() * 0.6),
        maxLife: lifeBase * 1.2,
        color: palette[i % palette.length],
        size: (opts.size || 4.5) * (0.7 + Math.random() * 0.7),
        vfxShape: pack.shape,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 10,
      });
    }
  }

  function drawVfxParticle(ctx, p) {
    const shape = p.vfxShape || "spark";
    const alpha = Math.max(0, Math.min(1, p.life / (p.maxLife || 0.45)));
    const sz = p.size || 4;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(p.x, p.y);
    if (p.rot) ctx.rotate(p.rot);
    ctx.fillStyle = p.color || "#fde047";
    if (shape === "petal") {
      ctx.beginPath();
      ctx.ellipse(0, 0, sz * 1.35, sz * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (shape === "bolt") {
      ctx.strokeStyle = p.color || "#38bdf8";
      ctx.lineWidth = Math.max(1.5, sz * 0.45);
      ctx.beginPath();
      ctx.moveTo(-sz * 1.4, -sz * 0.6);
      ctx.lineTo(0, sz * 0.35);
      ctx.lineTo(sz * 1.4, -sz * 0.4);
      ctx.stroke();
    } else if (shape === "glitch") {
      ctx.fillRect(-sz * 1.5, -sz * 0.45, sz * 3, sz * 0.9);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(-sz * 0.5, -sz * 0.2, sz, sz * 0.4);
    } else if (shape === "star") {
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = i % 2 === 0 ? sz * 1.5 : sz * 0.45;
        const a = (i * Math.PI) / 4;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
    } else if (shape === "rift") {
      ctx.beginPath();
      ctx.moveTo(0, -sz * 1.7);
      ctx.lineTo(sz * 0.85, 0);
      ctx.lineTo(0, sz * 1.7);
      ctx.lineTo(-sz * 0.85, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1;
      ctx.stroke();
    } else if (shape === "ember") {
      ctx.beginPath();
      ctx.arc(0, 0, sz * 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(0, 0, sz * 0.4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillRect(-sz * 0.6, -sz * 0.6, sz * 1.2, sz * 1.2);
    }
    ctx.restore();
  }

  function closeShop() {
    if (shopRaf) { cancelAnimationFrame(shopRaf); shopRaf = null; }
    // A preview left running would loop forever (the music watchdog keeps it alive), so stop it with the shop.
    if (jukeboxPreviewPlaying) window.BeaconSfx?.stopBgm?.(false);
    jukeboxPreviewPlaying = null;
    if (modalEl) { modalEl.remove(); modalEl = null; }
  }

  function drawThumbCanvases() {
    if (!modalEl) return;
    modalEl.querySelectorAll("canvas[data-prev-hero]").forEach((cv) => {
      const sp = getSprite(cv.dataset.prevHero, cv.dataset.prevCostume);
      const draw = () => {
        const c = cv.getContext("2d");
        c.clearRect(0, 0, cv.width, cv.height);
        const f = sp.frames?.[0]?.[0];
        if (!f || !sp.img.complete || !sp.img.naturalWidth) return;
        const [sx, sy, sw, sh] = f;
        const scale = Math.min((cv.width - 8) / sw, (cv.height - 8) / sh);
        const dw = sw * scale, dh = sh * scale;
        c.drawImage(sp.img, sx, sy, sw, sh, (cv.width - dw) / 2, (cv.height - dh) / 2, dw, dh);
      };
      if (sp.img.complete && sp.img.naturalWidth) draw();
      else sp.img.addEventListener("load", draw, { once: true });
    });
  }

  function startSpotlightLoop() {
    if (shopRaf) cancelAnimationFrame(shopRaf);
    const tick = (now) => {
      if (!modalEl) return;
      const cv = modalEl.querySelector("#bc-stage-cv");
      if (cv) {
        const c = cv.getContext("2d");
        const W = cv.width, H = cv.height;
        c.clearRect(0, 0, W, H);
        const sp = getSprite(shopHero, shopCostume);
        const fx = sp.fxColor || "#38bdf8";

        // Glowing arcade pedestal
        const bg = c.createRadialGradient(W / 2, H * 0.62, 12, W / 2, H * 0.62, W * 0.52);
        bg.addColorStop(0, fx + "33");
        bg.addColorStop(1, "rgba(8, 12, 24, 0)");
        c.fillStyle = bg;
        c.fillRect(0, 0, W, H);

        c.fillStyle = "rgba(0,0,0,0.52)";
        c.beginPath(); c.ellipse(W / 2, H - 24, 62, 14, 0, 0, Math.PI * 2); c.fill();
        c.strokeStyle = fx;
        c.lineWidth = 2;
        c.beginPath(); c.ellipse(W / 2, H - 24, 66, 16, 0, 0, Math.PI * 2); c.stroke();

        // Pick animated frame based on previewAnim
        if (sp.img?.complete && sp.img.naturalWidth && sp.frames?.[0]?.length) {
          let row = sp.frames[0];
          let f = row[0];
          const idleN = sp.idleN || 1;
          if (previewAnim === "idle") {
            f = row[Math.floor(now / 320) % idleN];
          } else if (previewAnim === "walk") {
            const wFrames = row.slice(idleN);
            const seq = wFrames.length === 3 ? [0, 1, 2, 1] : wFrames.map((_, i) => i);
            f = wFrames[seq[Math.floor(now / 110) % seq.length]] || row[0];
          } else {
            const rIdx = previewAnim === "light" ? 1 : previewAnim === "heavy" ? 2 : 3;
            row = (sp.frames[rIdx] && sp.frames[rIdx].length) ? sp.frames[rIdx] : sp.frames[0];
            f = row[Math.floor(now / 145) % row.length];
          }
          if (f) {
            const [sx, sy, sw, sh, ax] = f;
            const baseH = sp.frames[0][0][3] || sh;
            const targetH = Math.min(148 * (sp.scale || 1), H - 46);
            const scale = Math.min(targetH / baseH, (W - 24) / sw);
            const dw = sw * scale, dh = sh * scale;
            const anchor = (ax != null ? ax : sw * 0.5) * scale;
            const br = 1;
            const dhB = dh * br, dwB = dw * (2 - br);
            const walkPhase = now / 95;
            const walkBob = sp.hover ? 12 + Math.sin(now / 260) * 5 : (previewAnim === "walk" ? Math.abs(Math.sin(walkPhase)) * 3 : 0);
            c.save();
            c.translate(W / 2, H - 26 - walkBob);
            {
              c.drawImage(sp.img, sx, sy, sw, sh, -anchor * (2 - br), -dhB, dwB, dhB);
            }
            c.restore();
          }
        }

        // Live VFX Pack preview bursts when on the VFX tab
        if (shopTab === "vfx") {
          const cycle = (now - shopVfxLastBurst) / 850;
          if (cycle >= 1 || shopVfxLastBurst === 0) {
            shopVfxLastBurst = now;
            spawnVfxBurst(shopVfxParticles, W / 2, H * 0.46, { packId: shopVfx, count: 14, speed: 125, life: 0.72, size: 5.0 });
          }
          if (cycle >= 0 && cycle < 0.78) {
            drawVfxImpact(c, W / 2, H * 0.46, 124, cycle / 0.78, shopVfx);
          }
          for (let i = shopVfxParticles.length - 1; i >= 0; i--) {
            const p = shopVfxParticles[i];
            p.x += p.vx * 0.016;
            p.y += p.vy * 0.016;
            p.vy += (p.vfxShape === "petal" ? 30 : p.vfxShape === "ember" ? -20 : 120) * 0.016;
            p.rot += (p.vrot || 0) * 0.016;
            p.life -= 0.016;
            if (p.life <= 0) shopVfxParticles.splice(i, 1);
            else drawVfxParticle(c, p);
          }
        }
      }
      shopRaf = requestAnimationFrame(tick);
    };
    shopRaf = requestAnimationFrame(tick);
  }

  // The left-hand column on the card tabs: a large picture of the table or back, and its button.
  function cardStage(s) {
    const kind = CARD_KINDS[shopTab];
    const item = kind.items.find((x) => x.id === shopCard[shopTab]) || kind.items.find((x) => x.id === s[kind.equipped]) || kind.items[0];
    shopCard[shopTab] = item.id;
    const owned = s[kind.owned].includes(item.id);
    const cta = s[kind.equipped] === item.id
      ? `<button type="button" class="ghost bc-cta" disabled>✓ Equipped</button>`
      : owned
        ? `<button type="button" class="primary bc-cta" id="bc-cta-card">Equip ${item.name}</button>`
        : `<button type="button" class="primary bc-cta" id="bc-cta-card" ${s.beacons >= item.cost ? "" : "disabled"}>Unlock ${item.name} · ✦ ${item.cost}</button>`;
    return `
      <div class="bc-stage-box">
        ${shopTab === "tables"
          ? `<img class="bc-table-big" src="/cards/${item.file}" alt="${item.name}">`
          : `<canvas class="bc-back-big" width="218" height="342" data-card-back="${item.back}"></canvas>`}
      </div>
      <div class="bc-info-box">
        <div class="bc-info-head"><b>${item.name}</b></div>
        <div class="bc-perk">For Beacon Cards. Looks only: it doesn't change the game.</div>
        ${cta}
      </div>`;
  }

  function cardGrid(s) {
    const kind = CARD_KINDS[shopTab];
    return `<div class="bc-costume-grid">${kind.items.map((item) => {
      const owned = s[kind.owned].includes(item.id);
      const equipped = s[kind.equipped] === item.id;
      return `<button type="button" class="bc-card ${shopCard[shopTab] === item.id ? "sel" : ""} ${owned ? "" : "locked"}" data-card-item="${item.id}">
        ${shopTab === "tables"
          ? `<img class="bc-table-thumb" src="/cards/${item.file}" alt="">`
          : `<canvas class="bc-back-thumb" width="109" height="171" data-card-back="${item.back}"></canvas>`}
        <b>${item.name}</b>
        <span class="bc-tag">${equipped ? "✓ Equipped" : (owned ? "Owned" : `✦ ${item.cost}`)}</span>
      </button>`;
    }).join("")}</div>`;
  }

  // Card backs are cut out of the sheet by the card art loader.
  function drawCardBacks() {
    if (!modalEl?.querySelector("canvas[data-card-back]")) return;
    window.BeaconCardArt?.load().then((art) => {
      modalEl?.querySelectorAll("canvas[data-card-back]").forEach((cv) => {
        const c = cv.getContext("2d");
        c.imageSmoothingEnabled = false;
        c.clearRect(0, 0, cv.width, cv.height);
        c.drawImage(art.backs[Number(cv.dataset.cardBack)], 0, 0, cv.width, cv.height);
      });
    }).catch(() => {});
  }

  // When the server changes your progress (it turned a purchase down, or another device bought something), an open shop shows the new state.
  let lastShopOnChange = null;
  window.addEventListener("beacon:serversave-changed", () => { if (modalEl) renderShop(lastShopOnChange); });

  function renderShop(onChange) {
    if (!modalEl) return;
    lastShopOnChange = onChange;
    const s = loadSave();
    if (!HEROES.some((h) => h.id === shopHero)) shopHero = s.selectedHero || "renji";
    const h = heroDef(shopHero);
    const eq = (s.equippedCostumes && s.equippedCostumes[shopHero]) || "default";
    if (!COSTUME_TIERS.some((t) => t.id === shopCostume)) shopCostume = eq;

    const tier = tierDef(shopCostume);
    const cInfo = COSTUME_INFO[shopHero]?.[shopCostume];
    const cLabel = cInfo ? cInfo.label : tier.name;
    const cSpec = cInfo ? cInfo.special : h.special;
    const cKey = `${shopHero}_${shopCostume}`;
    const heroOwned = s.unlocked.includes(shopHero);
    const costumeOwned = shopCostume === "default" || s.ownedCostumes.includes(cKey);
    const costumeEquipped = eq === shopCostume;
    const mods = tier.mods;
    const loy = getLoyalty(shopHero, s);
    const cCheck = canUnlockCostume(shopHero, shopCostume, s);

    const statBar = (lbl, pct, cls) => `
      <div class="bc-stat">
        <span>${lbl}</span>
        <div class="bc-bar"><div class="bc-bar-fill ${cls}" data-pct="${pct}"></div></div>
      </div>`;

    let ctaHtml = "";
    const bombTab = shopTab === "bombs";
    const vfxTab = shopTab === "vfx";
    const profileTab = shopTab === "profile";
    const musicTab = shopTab === "music";
    const curBomb = BOMBS.find((b) => b.id === shopBomb) || BOMBS.find((b) => b.id === s.bomb) || BOMBS[0];
    shopBomb = curBomb.id;
    const bombOwned = curBomb.cost === 0 || s.ownedBombs.includes(curBomb.id);
    const bombEquipped = s.bomb === curBomb.id;

    const curVfx = VFX_PACKS.find((v) => v.id === shopVfx) || VFX_PACKS.find((v) => v.id === s.vfxPack) || VFX_PACKS[0];
    shopVfx = curVfx.id;
    const vfxOwned = curVfx.cost === 0 || s.ownedVfx.includes(curVfx.id);
    const vfxEquipped = s.vfxPack === curVfx.id;

    const curFrame = FRAMES.find((f) => f.id === shopFrame) || FRAMES.find((f) => f.id === s.frameId) || FRAMES[0];
    shopFrame = curFrame.id;
    const curTitle = TITLES.find((t) => t.id === shopTitle) || TITLES.find((t) => t.id === s.titleId) || TITLES[0];
    shopTitle = curTitle.id;

    const curMusic = MUSIC_DISCS.find((m) => m.id === shopMusic) || MUSIC_DISCS[0];
    shopMusic = curMusic.id;

    if (bombTab) {
      const bReq = checkUnlockReq(curBomb, s);
      if (bombEquipped) {
        ctaHtml = `<button type="button" class="ghost bc-cta" disabled>✓ Equipped (${curBomb.name})</button>`;
      } else if (bombOwned) {
        ctaHtml = `<button type="button" class="primary bc-cta" id="bc-cta-bomb">Equip ${curBomb.name}</button>`;
      } else if (!bReq.ok) {
        ctaHtml = `<button type="button" class="ghost bc-cta" disabled>🔒 ${bReq.reason}</button>`;
      } else {
        ctaHtml = `<button type="button" class="primary bc-cta" id="bc-cta-bomb" ${s.beacons >= curBomb.cost ? "" : "disabled"}>Purchase ${curBomb.name} · ✦ ${curBomb.cost.toLocaleString()}</button>`;
      }
    } else if (vfxTab) {
      if (vfxEquipped) {
        ctaHtml = `<button type="button" class="ghost bc-cta" disabled>✓ Equipped (${curVfx.name})</button>`;
      } else if (vfxOwned) {
        ctaHtml = `<button type="button" class="primary bc-cta" id="bc-cta-vfx">Equip ${curVfx.name}</button>`;
      } else {
        ctaHtml = `<button type="button" class="primary bc-cta" id="bc-cta-vfx" ${s.beacons >= curVfx.cost ? "" : "disabled"}>Purchase ${curVfx.name} · ✦ ${curVfx.cost.toLocaleString()}</button>`;
      }
    } else if (!heroOwned) {
      ctaHtml = `<button type="button" class="primary bc-cta" id="bc-cta-hero" ${s.beacons >= h.cost ? "" : "disabled"}>Purchase ${h.name} · ✦ ${h.cost.toLocaleString()}</button>`;
    } else if (shopTab === "heroes") {
      ctaHtml = s.selectedHero === shopHero
        ? `<button type="button" class="ghost bc-cta" disabled>✓ Active Fighter (${h.name})</button>`
        : `<button type="button" class="primary bc-cta" id="bc-cta-select-hero">Set Active: ${h.name}</button>`;
    } else if (costumeEquipped) {
      ctaHtml = `<button type="button" class="ghost bc-cta" disabled>✓ Equipped on ${h.name}</button>`;
    } else if (costumeOwned) {
      ctaHtml = `<button type="button" class="primary bc-cta" id="bc-cta-equip">Equip ${cLabel}</button>`;
    } else if (!cCheck.hasLevel || !cCheck.hasS1) {
      ctaHtml = `<button type="button" class="ghost bc-cta" disabled>🔒 ${cCheck.lockReason}</button>`;
    } else {
      ctaHtml = `<button type="button" class="primary bc-cta" id="bc-cta-buy" ${cCheck.hasBeacons ? "" : "disabled"}>Purchase ${cLabel} · ✦ ${tier.cost.toLocaleString()}</button>`;
    }

    const cardTab = !!CARD_KINDS[shopTab];
    const cardColumn = cardTab ? cardStage(s) : "";

    let profileColumn = "";
    if (profileTab) {
      const activeItem = shopProfileKind === "frame" ? curFrame : curTitle;
      const owned = shopProfileKind === "frame"
        ? (curFrame.cost === 0 || s.ownedFrames.includes(curFrame.id))
        : (curTitle.cost === 0 || s.ownedTitles.includes(curTitle.id));
      const equipped = shopProfileKind === "frame" ? (s.frameId === curFrame.id) : (s.titleId === curTitle.id);
      const req = checkUnlockReq(activeItem, s);
      let profCta = "";
      if (equipped) profCta = `<button type="button" class="ghost bc-cta" disabled>✓ Equipped on Beacon Profile</button>`;
      else if (owned) profCta = `<button type="button" class="primary bc-cta" id="bc-cta-profile">Equip ${activeItem.name}</button>`;
      else if (!req.ok) profCta = `<button type="button" class="ghost bc-cta" disabled>🔒 ${req.reason}</button>`;
      else profCta = `<button type="button" class="primary bc-cta" id="bc-cta-profile" ${s.beacons >= activeItem.cost ? "" : "disabled"}>Purchase ${activeItem.name} · ✦ ${activeItem.cost.toLocaleString()}</button>`;
      const prevFrameCls = curFrame.id !== "none" ? `bc-frame-${curFrame.id}` : "";
      const prevTitleBadge = curTitle.badge
        ? `<span class="bc-title-pill bc-title-${curTitle.tier || "base"}">${curTitle.badge}</span>`
        : `<span class="muted">No title equipped</span>`;
      profileColumn = `
        <div class="bc-stage-box bc-profile-preview-box">
          <div class="bc-profile-mock">
            <span class="av-wrap av-lg ${prevFrameCls}">
              <img class="av" src="/portraits/${h.id}.png" alt="${h.name}">
              <span class="dot online"></span>
            </span>
            <div class="bc-profile-mock-meta">
              <div class="bc-profile-mock-name"><b>You</b> ${prevTitleBadge}</div>
              <small class="muted">Live preview · Shown in Beacon Chat, Members &amp; Game Lobbies</small>
            </div>
          </div>
        </div>
        <div class="bc-info-box">
          <div class="bc-info-head"><b>${activeItem.name}</b><span class="muted">· ${shopProfileKind === "frame" ? "Portrait Frame" : "Beacon Title"}</span></div>
          <div class="bc-perk">${activeItem.desc}</div>
          ${profCta}
        </div>`;
    }

    let musicColumn = "";
    if (musicTab) {
      const mOwned = curMusic.cost === 0 || s.ownedMusic.includes(curMusic.id);
      const mReq = checkUnlockReq(curMusic, s);
      const isLobby = s.jukeboxLobby === curMusic.id;
      const isBattle = s.jukeboxBattle === curMusic.id;
      const isPreview = jukeboxPreviewPlaying === curMusic.id;
      let musicCta = "";
      if (!mOwned) {
        musicCta = !mReq.ok
          ? `<button type="button" class="ghost bc-cta" disabled>🔒 ${mReq.reason}</button>`
          : `<button type="button" class="primary bc-cta" id="bc-cta-music-buy" ${s.beacons >= curMusic.cost ? "" : "disabled"}>Purchase Disc · ✦ ${curMusic.cost.toLocaleString()}</button>`;
      } else {
        musicCta = `
          <div class="bc-music-assign">
            <button type="button" class="${isLobby ? "primary" : "ghost"}" id="bc-music-set-lobby">${isLobby ? "✓ Lobby BGM" : "Set Lobby BGM"}</button>
            <button type="button" class="${isBattle ? "primary" : "ghost"}" id="bc-music-set-battle">${isBattle ? "✓ Battle BGM" : "Set Battle BGM"}</button>
          </div>`;
      }
      const lobbyLbl = s.jukeboxLobby ? (MUSIC_DISCS.find((x) => x.id === s.jukeboxLobby)?.name || s.jukeboxLobby) : "Game Default";
      const battleLbl = s.jukeboxBattle ? (MUSIC_DISCS.find((x) => x.id === s.jukeboxBattle)?.name || s.jukeboxBattle) : "Stage Default";
      musicColumn = `
        <div class="bc-stage-box bc-jukebox-box">
          <div class="bc-disc-spin ${isPreview ? "spinning" : ""}"><img src="${curMusic.art}" alt="${curMusic.name}"></div>
          <div class="bc-jukebox-title">${curMusic.name}</div>
          <span class="bc-tag">${curMusic.tag}</span>
          <div class="bc-anim-bar">
            <button type="button" class="primary" id="bc-music-preview">${isPreview ? "■ Stop Preview" : "▶ Preview Track"}</button>
          </div>
        </div>
        <div class="bc-info-box">
          <div class="bc-info-head"><b>Beacon Jukebox</b></div>
          <div class="bc-perk">${curMusic.desc}</div>
          <div class="bc-jukebox-slots">
            <div><small class="muted">Lobby Override:</small> <b>${lobbyLbl}</b></div>
            <div><small class="muted">Battle Override:</small> <b>${battleLbl}</b></div>
          </div>
          ${musicCta}
          ${(s.jukeboxLobby || s.jukeboxBattle) ? `<button type="button" class="ghost bc-cta" id="bc-music-reset">↺ Reset Jukebox to Defaults</button>` : ""}
        </div>`;
    }

    let rightPanel = "";
    if (cardTab) {
      rightPanel = cardGrid(s);
    } else if (vfxTab) {
      rightPanel = `
        <div class="bc-costume-grid">${VFX_PACKS.map((vp) => {
          const owned = vp.cost === 0 || s.ownedVfx.includes(vp.id);
          const equipped = s.vfxPack === vp.id;
          const selected = shopVfx === vp.id;
          return `<button type="button" class="bc-card ${selected ? "sel" : ""} ${owned ? "" : "locked"}" data-preview-vfx="${vp.id}">
            <img class="bc-vfx-art" src="${vp.art}" alt="${vp.name}">
            <b>${vp.name}</b>
            <span class="bc-tag">${equipped ? "✓ Equipped" : (owned ? "Owned" : `🔒 ✦ ${vp.cost.toLocaleString()}`)}</span>
          </button>`;
        }).join("")}</div>`;
    } else if (profileTab) {
      rightPanel = `
        <div class="bc-subhead">Portrait Frames (Beacon Chat &amp; Lobbies)</div>
        <div class="bc-costume-grid">${FRAMES.map((fr) => {
          const owned = fr.cost === 0 || s.ownedFrames.includes(fr.id);
          const equipped = s.frameId === fr.id;
          const selected = shopProfileKind === "frame" && shopFrame === fr.id;
          const req = checkUnlockReq(fr, s);
          const tag = equipped ? "✓ Equipped" : owned ? "Owned" : (!req.ok ? `🔒 ${req.reason}` : `🔒 ✦ ${fr.cost.toLocaleString()}`);
          return `<button type="button" class="bc-card ${selected ? "sel" : ""} ${owned ? "" : "locked"}" data-preview-frame="${fr.id}">
            <span class="av-wrap ${fr.id !== "none" ? `bc-frame-${fr.id}` : ""}"><img class="av" src="/portraits/${h.id}.png" alt=""></span>
            <b>${fr.name}</b>
            <span class="bc-tag">${tag}</span>
          </button>`;
        }).join("")}</div>
        <div class="bc-subhead">Titles (Beacon Chat &amp; Leaderboards)</div>
        <div class="bc-costume-grid">${TITLES.map((tt) => {
          const owned = tt.cost === 0 || s.ownedTitles.includes(tt.id);
          const equipped = s.titleId === tt.id;
          const selected = shopProfileKind === "title" && shopTitle === tt.id;
          const req = checkUnlockReq(tt, s);
          const tag = equipped ? "✓ Equipped" : owned ? "Owned" : (!req.ok ? `🔒 ${req.reason}` : `🔒 ✦ ${tt.cost.toLocaleString()}`);
          return `<button type="button" class="bc-card ${selected ? "sel" : ""} ${owned ? "" : "locked"}" data-preview-title="${tt.id}">
            ${tt.badge ? `<span class="bc-title-pill bc-title-${tt.tier || "base"}">${tt.badge}</span>` : `<span class="muted">—</span>`}
            <b>${tt.name}</b>
            <span class="bc-tag">${tag}</span>
          </button>`;
        }).join("")}</div>`;
    } else if (musicTab) {
      rightPanel = `
        <div class="bc-costume-grid">${MUSIC_DISCS.map((md) => {
          const owned = md.cost === 0 || s.ownedMusic.includes(md.id);
          const selected = shopMusic === md.id;
          const req = checkUnlockReq(md, s);
          const isSet = s.jukeboxLobby === md.id || s.jukeboxBattle === md.id;
          const tag = isSet
            ? (s.jukeboxLobby === md.id && s.jukeboxBattle === md.id ? "✓ Lobby+Battle" : s.jukeboxLobby === md.id ? "✓ Lobby" : "✓ Battle")
            : owned ? "Owned" : (!req.ok ? `🔒 ${req.reason}` : `🔒 ✦ ${md.cost.toLocaleString()}`);
          return `<button type="button" class="bc-card ${selected ? "sel" : ""} ${owned ? "" : "locked"}" data-preview-music="${md.id}">
            <img class="bc-disc-art" src="${md.art}" alt="${md.name}">
            <b>${md.name}</b>
            <small class="muted">${md.tag}</small>
            <span class="bc-tag">${tag}</span>
          </button>`;
        }).join("")}</div>`;
    } else if (shopTab === "costumes") {
      if (!COSTUME_HERO_SET.has(shopHero)) {
        shopHero = "renji";
        shopCostume = (s.equippedCostumes && s.equippedCostumes[shopHero]) || "default";
      }
      rightPanel = `
        <div class="bc-hero-rail">
          ${visibleHeroes(s.unlocked).filter((ch) => COSTUME_HERO_SET.has(ch.id)).map((ch) => {
            const owned = s.unlocked.includes(ch.id);
            const active = shopHero === ch.id;
            return `<button type="button" class="bc-hero-btn ${active ? "sel" : ""} ${owned ? "" : "locked"}" data-shop-hero="${ch.id}" title="${ch.name}">
              <img src="/portraits/${ch.id}.png" alt="${ch.name}">
              <span>${ch.name}</span>
            </button>`;
          }).join("")}
        </div>
        <div class="bc-costume-grid">
          ${tiersFor(shopHero).map((t) => {
            const key = `${shopHero}_${t.id}`;
            const owned = t.id === "default" || s.ownedCostumes.includes(key);
            const equipped = eq === t.id;
            const selected = shopCostume === t.id;
            const info = COSTUME_INFO[shopHero]?.[t.id];
            const label = info ? info.label : t.name;
            const chk = canUnlockCostume(shopHero, t.id, s);
            const tagText = equipped
              ? "✓ Equipped"
              : owned
                ? "Owned"
                : (!chk.hasLevel || !chk.hasS1)
                  ? (t.reqS1 ? `🔒 Lv.${t.reqLevel} + S1` : `🔒 Lv.${t.reqLevel} · ✦ ${t.cost.toLocaleString()}`)
                  : `✦ ${t.cost.toLocaleString()}`;
            return `<button type="button" class="bc-card bc-tier-${t.id} ${selected ? "sel" : ""} ${owned ? "" : "locked"}" data-preview-costume="${t.id}">
              <canvas width="78" height="78" data-prev-hero="${shopHero}" data-prev-costume="${t.id}"></canvas>
              <b>${label}</b>
              <span class="bc-tag">${tagText}</span>
            </button>`;
          }).join("")}
        </div>`;
    } else if (shopTab === "heroes") {
      rightPanel = `
        <div class="bc-costume-grid">${visibleHeroes(s.unlocked).map((ch) => {
          const owned = s.unlocked.includes(ch.id);
          const previewed = shopHero === ch.id;
          const active = s.selectedHero === ch.id;
          return `<button type="button" class="bc-card ${previewed ? "sel" : ""} ${owned ? "" : "locked"}" data-buy-hero="${ch.id}">
            <img src="/portraits/${ch.id}.png" alt="${ch.name}">
            <b>${ch.secret ? "👑 " : ""}${ch.name}</b>
            <small class="muted">${ch.title}</small>
            <span class="bc-tag">${owned ? (active ? "✓ Active" : "Owned") : `🔒 ✦ ${ch.cost.toLocaleString()}`}</span>
          </button>`;
        }).join("")}</div>`;
    } else {
      rightPanel = `
        <div class="bc-costume-grid">${BOMBS.map((bm) => {
          const owned = bm.cost === 0 || s.ownedBombs.includes(bm.id);
          const equipped = s.bomb === bm.id;
          const previewed = shopBomb === bm.id;
          const bReq = checkUnlockReq(bm, s);
          const bTag = equipped ? "✓ Equipped" : owned ? "Owned" : (!bReq.ok ? `🔒 ${bReq.reason}` : `🔒 ✦ ${bm.cost.toLocaleString()}`);
          return `<button type="button" class="bc-card ${previewed ? "sel" : ""} ${owned ? "" : "locked"}" data-buy-bomb="${bm.id}">
            <span class="bc-bomb-ic ${bm.art ? `bomb-art bomb-art-${bm.id}` : ""}">${bm.art ? "" : "💣"}</span>
            <b>${bm.name}</b>
            <span class="bc-tag">${bTag}</span>
          </button>`;
        }).join("")}</div>`;
    }

    modalEl.innerHTML = `
      <div class="bi-dialog bc-showcase" role="dialog" aria-modal="true" aria-label="Beacon Armory and Shop">
        <div class="bi-head">
          <div class="bc-title-wrap">
            <h3>✦ Beacon Armory &amp; Shop</h3>
            <span class="bc-wallet">✦ ${s.beacons.toLocaleString()} Beacons</span>
          </div>
          <div class="bc-tabs">
            <button type="button" class="${shopTab === "heroes" ? "primary" : "ghost"}" data-bc-tab="heroes">⚔️ Heroes</button>
            ${COSTUMES_ENABLED ? `<button type="button" class="${shopTab === "costumes" ? "primary" : "ghost"}" data-bc-tab="costumes">👘 Costumes</button>` : ""}
            <button type="button" class="${shopTab === "vfx" ? "primary" : "ghost"}" data-bc-tab="vfx">✨ VFX</button>
            <button type="button" class="${shopTab === "profile" ? "primary" : "ghost"}" data-bc-tab="profile">🪪 Profile</button>
            <button type="button" class="${shopTab === "music" ? "primary" : "ghost"}" data-bc-tab="music">🎵 Music</button>
            <button type="button" class="${shopTab === "bombs" ? "primary" : "ghost"}" data-bc-tab="bombs">💣 Bombs</button>
            <button type="button" class="${shopTab === "tables" ? "primary" : "ghost"}" data-bc-tab="tables">🃏 Tables</button>
            <button type="button" class="${shopTab === "backs" ? "primary" : "ghost"}" data-bc-tab="backs">🂠 Backs</button>
            <button type="button" class="ghost" id="bc-close">✕</button>
          </div>
        </div>
        <div class="bc-body">
          <div class="bc-stage-col">
            ${cardTab ? cardColumn : profileTab ? profileColumn : musicTab ? musicColumn : `<div class="bc-stage-box">
              <span class="bc-tier-pill bc-tier-${shopCostume}">${vfxTab ? `${curVfx.icon} ${curVfx.name}` : tier.name}</span>
              <canvas id="bc-stage-cv" width="240" height="210"></canvas>
              <div class="bc-anim-bar">
                ${["idle", "walk", "light", "heavy", "special"].map((a) =>
                  `<button type="button" class="bc-anim-btn ${previewAnim === a ? "on" : ""}" data-anim="${a}">${a[0].toUpperCase() + a.slice(1)}</button>`
                ).join("")}
              </div>
            </div>
            <div class="bc-info-box">
              <div class="bc-info-head">
                <b>${vfxTab ? curVfx.name : h.name}</b>
                <span class="muted">· ${vfxTab ? "Combat VFX Pack" : cLabel}</span>
              </div>
              ${vfxTab ? `<div class="bc-perk">${curVfx.desc}</div>` : `
              ${h.noLoyalty ? `<div class="bc-perk">No loyalty: a challenge hero.</div>` : `<div class="bc-loyalty-box">
                <div class="bc-loyalty-row">
                  <span class="bc-loyalty-lv">★ Lv.${loy.level} ${loy.title}</span>
                  <span class="bc-loyalty-xp">${loy.level >= 10 ? "MAX XP" : `${loy.xp}/${loy.nextXp} XP`}${loy.s1Clear ? " · 👑 S1 Clear" : ""}</span>
                </div>
                <div class="bc-bar"><div class="bc-bar-fill loy" data-pct="${Math.max(5, loy.pct)}"></div></div>
              </div>`}
              <div class="bc-spec-line">⚡ <b>${cSpec}</b></div>
              <div class="bc-perk">${tier.perk}</div>
              <div class="bc-stats">
                ${statBar("HP", Math.round((h.hp * mods.hpMult) / 1.8), "hp")}
                ${statBar("ATK", Math.round((h.atk * mods.atkMult) * 4.2), "atk")}
                ${statBar("SPD", Math.round((h.speed * mods.spdMult) / 3.4), "spd")}
                ${statBar("SPC", Math.round(mods.specialMult * 75), "spc")}
              </div>`}
              ${ctaHtml}
            </div>`}
          </div>
          <div class="bc-right-col">
            ${rightPanel}
          </div>
        </div>
      </div>`;

    // Apply stat bar widths via JS (CSP-safe: uses CSS custom property or width on element? Wait: element.style.width is fine in browsers unless strict-dynamic, let's set width via canvas/class or style)
    modalEl.querySelectorAll(".bc-bar-fill[data-pct]").forEach((el) => {
      const p = Math.max(15, Math.min(100, Number(el.dataset.pct || 50)));
      el.classList.add(`bc-w-${Math.round(p / 5) * 5}`);
    });

    modalEl.querySelector("#bc-close").onclick = () => { closeShop(); onChange?.(); };
    modalEl.querySelectorAll("[data-bc-tab]").forEach((b) => {
      b.onclick = () => { shopTab = b.dataset.bcTab; renderShop(onChange); };
    });
    modalEl.querySelectorAll("[data-anim]").forEach((b) => {
      b.onclick = () => { previewAnim = b.dataset.anim; renderShop(onChange); };
    });
    modalEl.querySelectorAll("[data-shop-hero]").forEach((b) => {
      b.onclick = () => {
        shopHero = b.dataset.shopHero;
        shopCostume = (s.equippedCostumes && s.equippedCostumes[shopHero]) || "default";
        renderShop(onChange);
      };
    });
    modalEl.querySelectorAll("[data-preview-costume]").forEach((b) => {
      b.onclick = () => { shopCostume = b.dataset.previewCostume; renderShop(onChange); };
    });

    const ctaHero = modalEl.querySelector("#bc-cta-hero");
    if (ctaHero) ctaHero.onclick = () => {
      if (s.beacons >= h.cost && !s.unlocked.includes(h.id)) {
        s.beacons -= h.cost; s.unlocked.push(h.id); s.selectedHero = h.id;
        saveState(s); window.BeaconSfx?.play("win"); renderShop(onChange); onChange?.();
      }
    };
    const ctaSelectHero = modalEl.querySelector("#bc-cta-select-hero");
    if (ctaSelectHero) ctaSelectHero.onclick = () => {
      if (s.unlocked.includes(shopHero)) {
        s.selectedHero = shopHero;
        saveState(s); window.BeaconSfx?.play("pickup"); renderShop(onChange); onChange?.();
      }
    };
    const ctaBomb = modalEl.querySelector("#bc-cta-bomb");
    if (ctaBomb) ctaBomb.onclick = () => {
      const bm = BOMBS.find((x) => x.id === shopBomb);
      if (!bm) return;
      if (bm.cost === 0 || s.ownedBombs.includes(bm.id)) {
        s.bomb = bm.id; saveState(s); window.BeaconSfx?.play("pickup"); renderShop(onChange); onChange?.();
      } else if (checkUnlockReq(bm, s).ok && s.beacons >= bm.cost) {
        s.beacons -= bm.cost; s.ownedBombs.push(bm.id); s.bomb = bm.id;
        saveState(s); window.BeaconSfx?.play("win"); renderShop(onChange); onChange?.();
      }
    };
    const ctaEquip = modalEl.querySelector("#bc-cta-equip");
    if (ctaEquip) ctaEquip.onclick = () => {
      s.selectedHero = shopHero;
      s.equippedCostumes[shopHero] = shopCostume;
      saveState(s); window.BeaconSfx?.play("pickup"); renderShop(onChange); onChange?.();
    };
    const ctaBuy = modalEl.querySelector("#bc-cta-buy");
    if (ctaBuy) ctaBuy.onclick = () => {
      const check = canUnlockCostume(shopHero, shopCostume, s);
      if (check.ok && !s.ownedCostumes.includes(cKey)) {
        s.beacons -= tier.cost; s.ownedCostumes.push(cKey);
        s.selectedHero = shopHero; s.equippedCostumes[shopHero] = shopCostume;
        saveState(s); window.BeaconSfx?.play("win"); renderShop(onChange); onChange?.();
      }
    };

    // Clicking a hero or bomb card only previews it; purchasing requires clicking the Purchase CTA button!
    modalEl.querySelectorAll("[data-buy-hero]").forEach((b) => {
      b.onclick = () => {
        const ch = heroDef(b.dataset.buyHero);
        shopHero = ch.id;
        shopCostume = (s.equippedCostumes && s.equippedCostumes[ch.id]) || "default";
        window.BeaconSfx?.play("click");
        renderShop(onChange);
      };
    });
    modalEl.querySelectorAll("[data-buy-bomb]").forEach((b) => {
      b.onclick = () => {
        shopBomb = b.dataset.buyBomb;
        window.BeaconSfx?.play("click");
        renderShop(onChange);
      };
    });

    // VFX Pack preview & purchase/equip
    modalEl.querySelectorAll("[data-preview-vfx]").forEach((b) => {
      b.onclick = () => {
        shopVfx = b.dataset.previewVfx;
        shopVfxParticles = [];
        shopVfxLastBurst = 0;
        window.BeaconSfx?.play("click");
        renderShop(onChange);
      };
    });
    const ctaVfx = modalEl.querySelector("#bc-cta-vfx");
    if (ctaVfx) ctaVfx.onclick = () => {
      const vp = VFX_PACKS.find((x) => x.id === shopVfx);
      if (!vp) return;
      if (vp.cost === 0 || s.ownedVfx.includes(vp.id)) {
        s.vfxPack = vp.id; saveState(s); window.BeaconSfx?.play("pickup"); renderShop(onChange); onChange?.();
      } else if (s.beacons >= vp.cost) {
        s.beacons -= vp.cost; s.ownedVfx = [...s.ownedVfx, vp.id]; s.vfxPack = vp.id;
        saveState(s); window.BeaconSfx?.play("win"); renderShop(onChange); onChange?.();
      }
    };

    // Profile Frames & Titles preview & purchase/equip
    modalEl.querySelectorAll("[data-preview-frame]").forEach((b) => {
      b.onclick = () => { shopProfileKind = "frame"; shopFrame = b.dataset.previewFrame; window.BeaconSfx?.play("click"); renderShop(onChange); };
    });
    modalEl.querySelectorAll("[data-preview-title]").forEach((b) => {
      b.onclick = () => { shopProfileKind = "title"; shopTitle = b.dataset.previewTitle; window.BeaconSfx?.play("click"); renderShop(onChange); };
    });
    const ctaProfile = modalEl.querySelector("#bc-cta-profile");
    if (ctaProfile) ctaProfile.onclick = () => {
      if (shopProfileKind === "frame") {
        const fr = FRAMES.find((x) => x.id === shopFrame);
        if (!fr) return;
        const owned = fr.cost === 0 || s.ownedFrames.includes(fr.id);
        if (owned) {
          s.frameId = fr.id; saveState(s); window.BeaconSfx?.play("pickup"); renderShop(onChange); onChange?.();
        } else if (checkUnlockReq(fr, s).ok && s.beacons >= fr.cost) {
          s.beacons -= fr.cost; s.ownedFrames = [...s.ownedFrames, fr.id]; s.frameId = fr.id;
          saveState(s); window.BeaconSfx?.play("win"); renderShop(onChange); onChange?.();
        }
      } else {
        const tt = TITLES.find((x) => x.id === shopTitle);
        if (!tt) return;
        const owned = tt.cost === 0 || s.ownedTitles.includes(tt.id);
        if (owned) {
          s.titleId = tt.id; saveState(s); window.BeaconSfx?.play("pickup"); renderShop(onChange); onChange?.();
        } else if (checkUnlockReq(tt, s).ok && s.beacons >= tt.cost) {
          s.beacons -= tt.cost; s.ownedTitles = [...s.ownedTitles, tt.id]; s.titleId = tt.id;
          saveState(s); window.BeaconSfx?.play("win"); renderShop(onChange); onChange?.();
        }
      }
    };

    // Jukebox preview, purchase, and Lobby/Battle override assignment
    modalEl.querySelectorAll("[data-preview-music]").forEach((b) => {
      b.onclick = () => {
        shopMusic = b.dataset.previewMusic;
        window.BeaconSfx?.play("click");
        if (jukeboxPreviewPlaying) {
          jukeboxPreviewPlaying = shopMusic;
          window.BeaconSfx?.startBgm?.(shopMusic, { raw: true, immediate: true });
        }
        renderShop(onChange);
      };
    });
    const btnMusicPrev = modalEl.querySelector("#bc-music-preview");
    if (btnMusicPrev) btnMusicPrev.onclick = () => {
      if (jukeboxPreviewPlaying === shopMusic) {
        jukeboxPreviewPlaying = null;
        window.BeaconSfx?.stopBgm?.(true);
      } else {
        jukeboxPreviewPlaying = shopMusic;
        window.BeaconSfx?.startBgm?.(shopMusic, { raw: true, immediate: true });
      }
      renderShop(onChange);
    };
    const ctaMusicBuy = modalEl.querySelector("#bc-cta-music-buy");
    if (ctaMusicBuy) ctaMusicBuy.onclick = () => {
      const md = MUSIC_DISCS.find((x) => x.id === shopMusic);
      if (!md) return;
      if (checkUnlockReq(md, s).ok && s.beacons >= md.cost && !s.ownedMusic.includes(md.id)) {
        s.beacons -= md.cost; s.ownedMusic = [...s.ownedMusic, md.id];
        saveState(s); window.BeaconSfx?.play("win"); renderShop(onChange); onChange?.();
      }
    };
    const btnSetLobby = modalEl.querySelector("#bc-music-set-lobby");
    if (btnSetLobby) btnSetLobby.onclick = () => {
      s.jukeboxLobby = s.jukeboxLobby === shopMusic ? "" : shopMusic;
      saveState(s); window.BeaconSfx?.play("pickup"); renderShop(onChange); onChange?.();
    };
    const btnSetBattle = modalEl.querySelector("#bc-music-set-battle");
    if (btnSetBattle) btnSetBattle.onclick = () => {
      s.jukeboxBattle = s.jukeboxBattle === shopMusic ? "" : shopMusic;
      saveState(s); window.BeaconSfx?.play("pickup"); renderShop(onChange); onChange?.();
    };
    const btnMusicReset = modalEl.querySelector("#bc-music-reset");
    if (btnMusicReset) btnMusicReset.onclick = () => {
      s.jukeboxLobby = ""; s.jukeboxBattle = "";
      saveState(s); window.BeaconSfx?.play("click"); renderShop(onChange); onChange?.();
    };

    modalEl.querySelectorAll("[data-card-item]").forEach((b) => {
      b.onclick = () => { shopCard[shopTab] = b.dataset.cardItem; renderShop(onChange); };
    });
    const ctaCard = modalEl.querySelector("#bc-cta-card");
    if (ctaCard) ctaCard.onclick = () => {
      const kind = CARD_KINDS[shopTab];
      const fresh = loadSave();
      const item = kind.items.find((x) => x.id === shopCard[shopTab]);
      const owned = fresh[kind.owned].includes(item.id);
      if (!owned) {
        if (fresh.beacons < item.cost) return;
        fresh.beacons -= item.cost;
        fresh[kind.owned] = [...fresh[kind.owned], item.id];
      }
      fresh[kind.equipped] = item.id;
      saveState(fresh); window.BeaconSfx?.play(owned ? "pickup" : "win"); renderShop(onChange); onChange?.();
    };

    drawCardBacks();
    drawThumbCanvases();
    startSpotlightLoop();
  }

  function openShop(opts, onChange) {
    closeShop();
    if (typeof opts === "function") { onChange = opts; opts = {}; }
    if (opts?.tab) shopTab = opts.tab;
    else if (CARD_KINDS[shopTab]) shopTab = "heroes";
    shopCard = { tables: null, backs: null };
    if (!COSTUMES_ENABLED && shopTab === "costumes") shopTab = "heroes";
    const s = loadSave();
    shopHero = opts?.hero || s.selectedHero || "renji";
    shopCostume = (s.equippedCostumes && s.equippedCostumes[shopHero]) || "default";
    previewAnim = "idle";
    modalEl = document.createElement("div");
    modalEl.className = "bi-backdrop";
    modalEl.addEventListener("click", (e) => { if (e.target === modalEl) { closeShop(); onChange?.(); } });
    document.body.appendChild(modalEl);
    renderShop(onChange);
  }

  // Nightly builds (testing): every hero, bomb and costume is unlocked. Normal builds are untouched.
  function unlockAllForNightly() {
    if (!window.BeaconNightly) return;
    try {
      const d = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}");
      const heroes = HEROES.map((h) => h.id);
      d.unlocked = heroes; d.unlockedBrawl = heroes; d.unlockedChars = heroes;
      d.ownedBombs = BOMBS.map((b) => b.id);
      d.ownedTables = CARD_TABLES.map((t) => t.id);
      d.ownedBacks = CARD_BACKS.map((b) => b.id);
      d.ownedCostumes = heroes.flatMap((h) => tiersFor(h).filter((t) => t.id !== "default").map((t) => `${h}_${t.id}`));
      d.ownedVfx = VFX_PACKS.map((v) => v.id);
      d.ownedTitles = TITLES.map((t) => t.id);
      d.ownedFrames = FRAMES.map((f) => f.id);
      d.ownedMusic = MUSIC_DISCS.map((m) => m.id);
      d.bossRushClear = true;
      d.cardStats = { bjWins: 30, bjNaturals: 5, pokerHands: 20, pokerTables: 5, pokerBigHands: 5 };
      d.heroLoyalty = Object.fromEntries(heroes.map((h) => [h, { xp: 5000, matches: 20, wins: 15, s1Clear: true }]));
      localStorage.setItem(SAVE_KEY, JSON.stringify(d));
    } catch {}
  }
  window.addEventListener("beacon-store-ready", unlockAllForNightly);
  unlockAllForNightly();


  // Shared 32-bit projectile & hit/block VFX sprites (projectiles_core.png + voss_projectile.png)
  const VFX_FRAMES = {"sakura_wave_travel":{"fps":10,"frames":[["projectiles_core.png",37,19,119,130],["projectiles_core.png",183,19,133,130],["projectiles_core.png",345,20,132,126]]},"sakura_wave_impact":{"fps":8,"frames":[["projectiles_core.png",515,20,131,127],["projectiles_core.png",683,26,126,118]]},"kuro_shuriken_travel":{"fps":14,"frames":[["projectiles_core.png",25,178,136,112],["projectiles_core.png",179,182,132,79]]},"kuro_shuriken_impact":{"fps":8,"frames":[["projectiles_core.png",348,174,91,94]]},"volt_arc_travel":{"fps":12,"frames":[["projectiles_core.png",473,177,181,87],["projectiles_core.png",673,175,164,92]]},"volt_arc_impact":{"fps":8,"frames":[["projectiles_core.png",856,150,145,140]]},"chrono_rift_travel":{"fps":10,"frames":[["projectiles_core.png",34,290,113,145],["projectiles_core.png",184,291,125,143],["projectiles_core.png",336,293,142,138]]},"chrono_rift_impact":{"fps":8,"frames":[["projectiles_core.png",509,291,149,143],["projectiles_core.png",691,296,138,136]]},"astrella_comet_travel":{"fps":10,"frames":[["projectiles_core.png",23,463,174,81],["projectiles_core.png",217,460,180,86]]},"astrella_comet_impact":{"fps":8,"frames":[["projectiles_core.png",419,436,136,134],["projectiles_core.png",577,446,132,112]]},"hit_spark":{"fps":6,"frames":[["projectiles_core.png",759,452,108,102]]},"block_spark":{"fps":6,"frames":[["projectiles_core.png",896,453,100,100]]},"voss_lance_travel":{"fps":12,"frames":[["voss_projectile.png",41,255,200,69],["voss_projectile.png",263,234,251,110]]},"voss_lance_impact":{"fps":8,"frames":[["voss_projectile.png",538,179,225,220],["voss_projectile.png",786,182,219,218]]}};
  const HERO_PROJ_VFX = {
    sakura: "sakura_wave_travel",
    kuro: "kuro_shuriken_travel",
    volt: "volt_arc_travel",
    chrono: "chrono_rift_travel",
    astrella: "astrella_comet_travel",
    voss: "voss_lance_travel",
    ignis: "hit_spark",
    renji: "hit_spark",
    takeda: "hit_spark",
  };
  const VFX_IMGS = {};
  function getVfxImg(sheet) {
    if (!VFX_IMGS[sheet]) {
      const im = new Image();
      im.src = `/sprites/${sheet}`;
      VFX_IMGS[sheet] = im;
    }
    return VFX_IMGS[sheet];
  }
  function drawVfx(ctx, key, x, y, dir, targetH, now) {
    const def = VFX_FRAMES[key];
    if (!def || !def.frames.length) return false;
    const idx = Math.floor((now || performance.now()) / (1000 / (def.fps || 10))) % def.frames.length;
    const [sheet, sx, sy, sw, sh] = def.frames[idx];
    const im = getVfxImg(sheet);
    if (!im || !im.complete || !im.naturalWidth) return false;
    const sc = (targetH || 52) / Math.max(sw, sh);
    const dw = sw * sc, dh = sh * sc;
    ctx.save();
    ctx.translate(x, y);
    if (dir < 0) ctx.scale(-1, 1);
    ctx.drawImage(im, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();
    return true;
  }
  function drawProjectile(ctx, charId, x, y, dir, targetH, now) {
    const key = HERO_PROJ_VFX[charId];
    return key ? drawVfx(ctx, key, x, y, dir, targetH, now) : false;
  }

  function escHtml(s) {
    return String(s || "").replace(/[&<>"]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[m]));
  }

  // Shared live "In Lobby" player strip for Mode Lobbies across Streets, Brawl, Bombers & Fighter
  function renderLobbyRosterHtml(players, opts = {}) {
    const list = Array.isArray(players) ? players : [];
    if (!list.length) return "";
    const meId = opts.me || "";
    const hostId = opts.host || "";
    const myCos = getProfileCosmetics();
    const pills = list.map((p) => {
      const isMe = meId && p.id === meId;
      const isHost = hostId && p.id === hostId;
      const charId = heroDef(p.charId || "renji").id;
      const remoteCos = !isMe && window.BeaconProfileCosmetics ? window.BeaconProfileCosmetics(p.id) : null;
      const fCls = isMe ? (myCos.frameClass || "") : (remoteCos?.frameClass || "");
      const titleObj = isMe ? myCos.title : remoteCos?.title;
      const tBadge = titleObj?.badge
        ? `<span class="bc-title-pill bc-title-${escHtml(titleObj.tier || "base")}">${escHtml(titleObj.badge)}</span>`
        : "";
      return `<div class="arcade-roster-pill ${isMe ? "me" : ""}">
        <span class="av-wrap ${fCls}"><img class="av" src="/portraits/${charId}.png" alt=""><span class="dot online"></span></span>
        <span class="arcade-roster-name">${escHtml(p.name || p.id)}${isHost ? ' <span class="arcade-host-tag">👑 Host</span>' : ""}${tBadge ? " " + tBadge : ""}</span>
      </div>`;
    }).join("");
    return `<div class="arcade-lobby-roster">
      <div class="arcade-roster-head"><span>👥 IN LOBBY (${list.length})</span><small class="muted">${list.length === 1 ? "Waiting for friends or ready to launch solo" : "All joined players ready for mode select"}</small></div>
      <div class="arcade-roster-list">${pills}</div>
    </div>`;
  }

  function renderLobbyStatsHtml(items) {
    const list = Array.isArray(items) ? items : [];
    if (!list.length) return "";
    return `<div class="arcade-stats-bar">${list.map((it) => `
      <div class="arcade-stat-tile">
        <small>${escHtml(it.label)}</small>
        <b>${escHtml(it.value)}</b>
      </div>`).join("")}</div>`;
  }

  window.BeaconCosmetics = {
    HEROES, CORE_HERO_IDS, allCoreUnlocked, isHeroVisible, visibleHeroes, COSTUME_TIERS, COSTUME_INFO, BOMBS, COSTUMES_ENABLED,
    VFX_PACKS, TITLES, FRAMES, MUSIC_DISCS,
    heroDef, tierDef, tiersFor, recordTakedaBeat, loadSave, saveState, getEquippedCostume, getSprite, getPortrait, getLoyalty, addLoyalty, canUnlockCostume,
    hasAnyS1Clear, maxLoyaltyLevel, checkUnlockReq, getProfileCosmetics, getVfxPack, getJukebox, recordBossRushClear, recordCardStat, recordBrawlStat, checkChallengeProgress,
    renderLobbyRosterHtml, renderLobbyStatsHtml,
    spawnVfxBurst, drawVfxParticle, drawVfxImpact, drawVfx, drawProjectile,
    openShop, closeShop, isOpen: () => !!modalEl,
    CARD_TABLES, CARD_BACKS, cardLook,
  };
})();
