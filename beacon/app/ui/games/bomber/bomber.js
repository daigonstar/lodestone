// Beacon Bombers — 2D anime-stylized multiplayer Bomberman deathmatch for Beacon Calls.
(function () {
  const COLS = 21;
  const ROWS = 15;
  const TILE = 44;
  const W = COLS * TILE;
  const H = ROWS * TILE;
  const SAVE_KEY = "beacon_bomber_save_v1";
  const LB_KEY = "beacon_bomber_lb_v1";
  const CHAR_ROW = { renji: 0, sakura: 1, kuro: 2, volt: 3, astrella: 4, ignis: 5, chrono: 7 };
  const ATLAS = new Image();
  ATLAS.src = "/bomber-atlas.png";
  const PARTS = new Image();
  PARTS.src = "/bomber-parts.png";
  const SKIN_IDX = { default: 0, hoodie: 1, armor: 2, yukata: 3, cyber: 4 };
  const HAIR_IDX = { neko: 0, headband: 1, kitsune: 2, horns: 3, visor: 4, wizard: 5, wings: 6, halo: 7 };
  const PORTRAITS = {};
  for (const id of Object.keys(CHAR_ROW)) {
    const img = new Image();
    img.src = `/portraits/${id}.png`;
    PORTRAITS[id] = img;
  }

  // Pickup art from the provided Bomber HUD kit (kinds without art keep their emoji).
  const PU_ART = { bomb: "bomb", fire: "fire", maxfire: "fire", speed: "boots", kick: "boots", glove: "glove", remote: "remote", shield: "shield", line: "chain", skull: "skull" };
  const PU_IMG = {};
  for (const n of new Set(Object.values(PU_ART))) { const im = new Image(); im.src = `/menu/kit/pu_${n}.png`; PU_IMG[n] = im; }
  const BOMB_FRAMES = { beacon: [4, 4], cyber: [4, 4], sakura: [5, 4], magma: [5, 4], void: [5, 3], kunai: [5, 3], chrono_bomb: [4, 4], storm_bomb: [4, 4], voss_bomb: [4, 4], crown_bomb: [4, 4] };
  const BOMB_IMG = {};
  for (const id of Object.keys(BOMB_FRAMES)) { const im = new Image(); im.src = `/bombs/${id}.png`; BOMB_IMG[id] = im; }
  function bombImg(id) { const im = BOMB_IMG[id]; return im && im.complete && im.naturalWidth > 0 ? im : null; }
  function puImg(kind) { const im = PU_IMG[PU_ART[kind]]; return im && im.complete && im.naturalWidth > 0 ? im : null; }

  const POWERUPS = {
    fire:    { name: "Fire Up",    icon: "🔥", color: "#ff7a3d", desc: "+1 blast range" },
    bomb:    { name: "Bomb Up",    icon: "💣", color: "#5fd4ff", desc: "+1 max bomb" },
    speed:   { name: "Speed Up",   icon: "⚡", color: "#ffd24c", desc: "+move speed" },
    kick:    { name: "Bomb Kick",  icon: "🥾", color: "#52e5a8", desc: "Kick bombs across arena" },
    glove:   { name: "Power Glove",icon: "🥊", color: "#ff9de2", desc: "E/Shift: throw bomb", key: "E" },
    remote:  { name: "Remote",     icon: "🔴", color: "#ff4f6d", desc: "Q/R: detonate bombs", key: "Q" },
    pierce:  { name: "Pierce",     icon: "💠", color: "#7c5cff", desc: "Flames pierce blocks" },
    line:    { name: "Line Bomb",  icon: "🌀", color: "#38bdf8", desc: "F: drop bomb line", key: "F" },
    shield:  { name: "Shield",     icon: "🛡️", color: "#60a5fa", desc: "Blocks 1 hit" },
    maxfire: { name: "Full Fire",  icon: "🌟", color: "#fde047", desc: "Max blast range!" },
    skull:   { name: "Skull",      icon: "💀", color: "#c084fc", desc: "Curse! Touch to pass" },
  };

  const CHARACTERS = [
    { id: "renji",    name: "Renji",       title: "Beacon Striker",       cost: 0,     cd: 6,  ability: "Dash Step",       desc: "Dash 2.5 tiles forward through danger.",            color: "#ff8426", hair: "#1e1b4b", outfit: "#4f46e5" },
    { id: "sakura",   name: "Sakura",      title: "Blossom Ronin",        cost: 0,     cd: 14, ability: "Petal Barrier",   desc: "3s blossom shield that blocks 1 explosion.",        color: "#f472b6", hair: "#831843", outfit: "#ec4899" },
    { id: "kuro",     name: "Kuro",        title: "Shadow Shinobi",       cost: 0,     cd: 12, ability: "Shadow Cloak",    desc: "Turn semi-invisible with +40% speed for 3s.",       color: "#f43f5e", hair: "#0f172a", outfit: "#334155" },
    { id: "volt",     name: "Volt",        title: "Cyber Valkyrie",       cost: 250,   cd: 13, ability: "Overcharge",      desc: "Next bomb gets +3 blast range & pierces crates.",   color: "#38bdf8", hair: "#e2e8f0", outfit: "#0284c7" },
    { id: "ignis",    name: "Ignis",       title: "Inferno Brawler",      cost: 450,   cd: 13, ability: "Magma Surge",     desc: "Leave a blazing 3s fire wake & +25% speed.",        color: "#fbbf24", hair: "#7c2d12", outfit: "#dc2626" },
    { id: "chrono",   name: "Chrono",      title: "Time Phantom",         cost: 1200,  cd: 15, ability: "Phase Blink",     desc: "Blink 3 tiles forward through walls & crates!",     color: "#34d399", hair: "#064e3b", outfit: "#059669" },
    { id: "astrella", name: "Astrella",    title: "Astral Mage",          cost: 2500,  cd: 11, ability: "Star Detonation", desc: "Detonate your bombs & push nearby bombs away.",     color: "#c084fc", hair: "#fef08a", outfit: "#6d28d9" },
    { id: "voss",     name: "Kaelen Voss", title: "The Hollow Architect", cost: 10000, cd: 13, ability: "Phase Aegis",     desc: "Secret Boss. Phase-Weave shield + overcharged bomb.", color: "#a855f7", hair: "#cbd5e1", outfit: "#1e1b2e", secret: true },
    { id: "takeda",   name: "Takeda",      title: "Master of the Blade",  cost: 0,     cd: 12, ability: "Echo Guard",      desc: "Challenge hero. Spirit shield + short overcharged bomb.", color: "#c084fc", hair: "#e5e7eb", outfit: "#1e293b", secret: true, challenge: true },
  ];
  function visibleBomberChars() {
    const unlocked = state?.save?.unlockedChars || state?.save?.unlocked || [];
    return CHARACTERS.filter((c) => !c.secret || unlocked.includes(c.id) || (window.BeaconCosmetics?.isHeroVisible?.(c.id, unlocked) ?? false));
  }

  const SKINS = [
    { id: "default", name: "Signature Outfit",  cost: 0,   desc: "Character's original battle gear." },
    { id: "hoodie",  name: "Streetwear Hoodie", cost: 120, desc: "Oversized hoodie, cargo pants & sneakers." },
    { id: "armor",   name: "Battle Armor",      cost: 260, desc: "Heavy knight pauldrons, plate & cape." },
    { id: "yukata",  name: "Festive Yukata",    cost: 420, desc: "Wide-sleeve haori, obi sash & hakama." },
    { id: "cyber",   name: "Cyber Suit",        cost: 620, desc: "Sci-fi bodysuit with glowing energy wings." },
  ];

  const HATS = [
    { id: "none",      name: "Default Hair",   cost: 0 },
    { id: "neko",      name: "Spiky Shonen",   cost: 75 },
    { id: "headband",  name: "Twin-Tails",     cost: 130 },
    { id: "kitsune",   name: "Long Hime",      cost: 200 },
    { id: "horns",     name: "Wolf Cut",       cost: 280 },
    { id: "visor",     name: "High Ponytail",  cost: 360 },
    { id: "wizard",    name: "Messy Fluff",    cost: 440 },
    { id: "wings",     name: "Side Braid",     cost: 540 },
    { id: "halo",      name: "Flame Mane",     cost: 680 },
  ];

  const BOMBS = [
    { id: "beacon",   name: "Beacon Core",     cost: 0,   c1: "#252942", c2: "#5fd4ff" },
    { id: "slime",    name: "Star Slime",      cost: 90,  c1: "#38bdf8", c2: "#fef08a" },
    { id: "kunai",    name: "Ninja Seal",      cost: 170, c1: "#3f2e26", c2: "#f43f5e" },
    { id: "magma",    name: "Magma Orb",       cost: 250, c1: "#450a0a", c2: "#ff5500" },
    { id: "prism",    name: "Frost Prism",     cost: 330, c1: "#0c4a6e", c2: "#bae6fd" },
    { id: "cyber",    name: "Cyber Cube",      cost: 420, c1: "#1e1b4b", c2: "#f43f5e" },
    { id: "dragon",   name: "Dragon Egg",      cost: 520, c1: "#14532d", c2: "#fbbf24" },
    { id: "void",        name: "Black Hole",     cost: 660,  c1: "#09090f", c2: "#c084fc" },
    { id: "chrono_bomb", name: "Chrono Mine",    cost: 450,  c1: "#064e3b", c2: "#34d399" },
    { id: "storm_bomb",  name: "Volt Arc Bomb",  cost: 700,  c1: "#0c4a6e", c2: "#38bdf8" },
    { id: "voss_bomb",   name: "Hollow Core",    cost: 1100, c1: "#1e1b4b", c2: "#a855f7" },
    { id: "crown_bomb",  name: "Sovereign Bomb", cost: 1600, c1: "#7f1d1d", c2: "#fde047" },
  ];

  const MAPS = [
    { id: "cyber",   name: "Ash-Veil Rooftops", icon: "🌃", tileSet: "cyber_roof", hazard: "Laser Sweeps",      desc: "Season 1 · Rain-slicked neon rooftops with sweeping Red Circuit lasers.", f1: "#121526", f2: "#0d101e", wall: "#252942", wallTop: "#475569", crate: "#be185d", crateTop: "#f43f5e" },
    { id: "sky",     name: "Starlight Shrine",  icon: "🌸", tileSet: "airship",    hazard: "Starlight Gusts",   desc: "Season 1 · Underground temple deck with swirling starlight gusts.",       f1: "#181930", f2: "#131428", wall: "#2e2a55", wallTop: "#6d28d9", crate: "#831843", crateTop: "#f472b6" },
    { id: "magma",   name: "Foundry Crucible",  icon: "🔥", tileSet: "volcano",    hazard: "Molten Vents",      desc: "Season 1 · Smelter iron grates with erupting molten furnace vents!",      f1: "#261419", f2: "#201014", wall: "#431c24", wallTop: "#5e2530", crate: "#9a3412", crateTop: "#ea580c" },
    { id: "factory", name: "Time-Scar Highway", icon: "⏳", tileSet: "military",   hazard: "Temporal Droppers", desc: "Season 1 · Fractured chronos asphalt with live temporal bomb chutes.",    f1: "#152222", f2: "#101a1b", wall: "#243b3b", wallTop: "#34d399", crate: "#065f46", crateTop: "#10b981" },
    { id: "void",    name: "Beacon Vault",      icon: "🔮", tileSet: "lab",        hazard: "Phase Portals",     desc: "Season 1 · Voss's obsidian fortress with corner Phase-Weave portals.",    f1: "#110d22", f2: "#0b0818", wall: "#241b4b", wallTop: "#7c3aed", crate: "#5b21b6", crateTop: "#c084fc" },
  ];

  const STAGE_TILES = {};
  for (const tid of ["cyber_roof", "airship", "volcano", "military", "lab"]) {
    const im = new Image();
    im.src = `/bomber_stages/${tid}.jpg`;
    STAGE_TILES[tid] = im;
  }

  const SPAWNS = [
    [1, 1], [19, 13], [19, 1], [1, 13],
    [10, 1], [10, 13], [1, 7], [19, 7],
  ];

  const BOT_DIFFS = {
    easy:   { label: "Easy",   react: 0.35, smartEscape: 0.55, bombCheck: 0.45, aggro: 0.02, useAbility: 0.004 },
    normal: { label: "Normal", react: 0.14, smartEscape: 0.92, bombCheck: 0.92, aggro: 0.04, useAbility: 0.015 },
    hard:   { label: "Hard",   react: 0.07, smartEscape: 1.0,  bombCheck: 1.0,  aggro: 0.08, useAbility: 0.035 },
    insane: { label: "Insane", react: 0.03, smartEscape: 1.0,  bombCheck: 1.0,  aggro: 0.14, useAbility: 0.065 },
  };

  const SUDDEN_PATH = (() => {
    const pts = [];
    let l = 1, r = COLS - 2, t = 1, b = ROWS - 2;
    while (l <= r && t <= b && pts.length < 150) {
      for (let x = l; x <= r; x++) pts.push([x, t]);
      t++;
      for (let y = t; y <= b; y++) pts.push([r, y]);
      r--;
      if (t <= b) { for (let x = r; x >= l; x--) pts.push([x, b]); b--; }
      if (l <= r) { for (let y = b; y >= t; y--) pts.push([l, y]); l++; }
    }
    return pts;
  })();

  function loadSave() {
    const def = {
      beacons: 0,
      wins: 0,
      kos: 0,
      matches: 0,
      unlockedChars: ["renji", "sakura", "kuro"],
      unlockedSkins: ["default"],
      unlockedHats: ["none"],
      unlockedBombs: ["beacon"],
      charId: "renji",
      skin: "default",
      hat: "none",
      bomb: "beacon",
    };
    try {
      const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
      if (raw && typeof raw === "object") {
        const merged = { ...def, ...raw };
        // Heroes and bombs owned in the shared Armory (or unlocked by a Nightly) are owned here too,
        // as are the three free starter heroes.
        const union = (...lists) => [...new Set(lists.flat().filter((x) => typeof x === "string"))];
        merged.unlockedChars = union(merged.unlockedChars, raw.unlocked || [], ["renji", "sakura", "kuro"]);
        merged.unlockedBombs = union(merged.unlockedBombs, raw.ownedBombs || []);
        return merged;
      }
    } catch {}
    return def;
  }

  function writeSave(save) {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch {}
  }

  function loadAllLeaderboards() {
    try { return JSON.parse(localStorage.getItem(LB_KEY) || "{}") || {}; } catch { return {}; }
  }

  function getServerLeaderboard(serverId) {
    const all = loadAllLeaderboards();
    return all[serverId || "local"] || {};
  }

  function saveServerLeaderboard(serverId, board) {
    const all = loadAllLeaderboards();
    all[serverId || "local"] = board;
    try { localStorage.setItem(LB_KEY, JSON.stringify(all)); } catch {}
  }

  function mergeLeaderboard(serverId, incoming) {
    if (!incoming || typeof incoming !== "object") return;
    const board = getServerLeaderboard(serverId);
    for (const [user, row] of Object.entries(incoming)) {
      if (!row || typeof row !== "object") continue;
      const cur = board[user] || { name: row.name || user, wins: 0, kos: 0, matches: 0, beacons: 0 };
      board[user] = {
        name: row.name || cur.name,
        wins: Math.max(cur.wins || 0, row.wins || 0),
        kos: Math.max(cur.kos || 0, row.kos || 0),
        matches: Math.max(cur.matches || 0, row.matches || 0),
        beacons: Math.max(cur.beacons || 0, row.beacons || 0),
      };
    }
    saveServerLeaderboard(serverId, board);
  }

  function equippedCosmetics(save) {
    return { charId: save.charId, skin: save.skin, hat: save.hat, bomb: save.bomb };
  }

  const state = {
    mounted: false,
    box: null,
    ctx: null,
    canvas: null,
    save: loadSave(),
    shopOpen: false,
    lbOpen: false,
    shopTab: "chars",
    bots: 2,
    botDiff: "normal",
    selectedMap: "random",
    mapId: "cyber",
    hazards: [],
    hazardTimer: 0,
    phase: "lobby", // "lobby" | "playing" | "round_end"
    screen: "mode", // "mode" | "char_select"
    playMode: "multi", // "solo" | "multi"
    roundTime: 120,
    introTimer: 0,
    suddenIdx: 0,
    grid: [],
    players: [],
    bombs: [],
    flames: [],
    items: [],
    particles: [],
    callouts: [],
    afterimages: [],
    winner: null,
    awardedRound: false,
    keys: new Set(),
    remoteInputs: new Map(),
    lastInputSent: 0,
    lastStateSent: 0,
    simTimer: null,
    rafId: null,
    lastFrame: 0,
    nextId: 1,
    joinedUsers: new Map(),
    readyUsers: new Set(),
    spectators: new Set(),
    hostPlaying: true,
  };

  function activeMap() {
    return MAPS.find((m) => m.id === state.mapId) || MAPS[0];
  }

  function resetArena(roster) {
    state.mapId = state.selectedMap === "random"
      ? MAPS[Math.floor(Math.random() * MAPS.length)].id
      : state.selectedMap;
    const crateRate = state.mapId === "dojo" ? 0.78 : 0.68;
    const grid = Array.from({ length: ROWS }, (_, y) =>
      Array.from({ length: COLS }, (_, x) => {
        if (x === 0 || y === 0 || x === COLS - 1 || y === ROWS - 1) return 1;
        if (x % 2 === 0 && y % 2 === 0) return 1;
        return 0;
      })
    );
    const safe = new Set();
    for (const [sx, sy] of SPAWNS) {
      for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = sx + dx, ny = sy + dy;
        if (nx > 0 && nx < COLS - 1 && ny > 0 && ny < ROWS - 1) safe.add(`${nx},${ny}`);
      }
    }
    for (let y = 1; y < ROWS - 1; y++) {
      for (let x = 1; x < COLS - 1; x++) {
        if (grid[y][x] === 0 && !safe.has(`${x},${y}`) && Math.random() < crateRate) {
          grid[y][x] = 2;
        }
      }
    }
    // Map-specific architectural flair (clear center plazas, bridges, reactor rings)
    if (state.mapId === "dojo" || state.mapId === "shrine") {
      for (let y = 6; y <= 8; y++) for (let x = 8; x <= 12; x++) if (grid[y][x] === 2) grid[y][x] = 0;
    } else if (state.mapId === "cyber") {
      for (const y of [3, 7, 11]) for (let x = 4; x <= 16; x++) if (grid[y][x] === 2) grid[y][x] = 0;
    } else if (state.mapId === "factory") {
      for (let y = 6; y <= 8; y++) for (let x = 7; x <= 13; x++) if (grid[y][x] === 2) grid[y][x] = 0;
    }
    state.grid = grid;
    state.bombs = [];
    state.flames = [];
    state.items = [];
    state.particles = [];
    state.callouts = [];
    state.afterimages = [];
    state.hazards = [];
    state.hazardTimer = 2.5;
    if (state.mapId === "magma") {
      state.hazards = [[5, 3], [15, 3], [10, 7], [5, 11], [15, 11], [7, 7], [13, 7]].map(([x, y]) => ({ kind: "geyser", x, y, t: 0, state: "idle" }));
    } else if (state.mapId === "sky") {
      for (let x = 3; x <= 17; x += 2) state.hazards.push({ kind: "conveyor", x, y: 3, dx: 1, dy: 0 });
      for (let x = 3; x <= 17; x += 2) state.hazards.push({ kind: "conveyor", x, y: 11, dx: -1, dy: 0 });
    } else if (state.mapId === "void") {
      state.hazards = [
        { kind: "portal", x: 3, y: 3, tx: 17, ty: 11 },
        { kind: "portal", x: 17, y: 11, tx: 3, ty: 3 },
        { kind: "portal", x: 17, y: 3, tx: 3, ty: 11 },
        { kind: "portal", x: 3, y: 11, tx: 17, ty: 3 },
      ];
    }
    state.roundTime = 120;
    state.introTimer = 3.4;
    state.suddenIdx = 0;
    state.winner = null;
    state.awardedRound = false;

    state.players = roster.slice(0, SPAWNS.length).map((entry, idx) => {
      const [sx, sy] = SPAWNS[idx];
      return {
        id: entry.username,
        name: entry.name,
        isBot: !!entry.isBot,
        cosmetics: entry.cosmetics || { charId: "renji", skin: "default", hat: "none", bomb: "beacon" },
        x: sx + 0.5,
        y: sy + 0.5,
        dir: 2,
        hasMoved: false,
        alive: true,
        flame: 2,
        maxBombs: 1,
        speed: 1,
        kick: false,
        glove: false,
        remote: false,
        pierce: false,
        line: false,
        shield: false,
        invuln: 0,
        skull: "",
        skullTimer: 0,
        abilityCd: 0,
        cloakTimer: 0,
        overchargeTimer: 0,
        petalTimer: 0,
        placeTimer: 0,
        koTimer: 0,
        kos: 0,
        passBombs: [],
        anim: 0,
        moving: false,
        aiTimer: 0,
        aiDir: [0, 0],
      };
    });
  }

  function addCallout(x, y, text, color) {
    state.callouts.push({ x, y, text, color: color || "#fff", life: 1.0, max: 1.0 });
  }

  function addBurst(x, y, color, count = 14) {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const sp = 1.5 + Math.random() * 3.8;
      state.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: 3 + Math.random() * 4,
        color,
        life: 0.45 + Math.random() * 0.25,
        max: 0.7,
      });
    }
  }

  function randomPowerup() {
    const pool = [
      ["fire", 22], ["bomb", 22], ["speed", 18],
      ["kick", 10], ["glove", 9], ["remote", 8],
      ["pierce", 8], ["line", 8], ["shield", 8],
      ["maxfire", 4], ["skull", 7],
    ];
    const total = pool.reduce((s, [, w]) => s + w, 0);
    let r = Math.random() * total;
    for (const [k, w] of pool) {
      r -= w;
      if (r <= 0) return k;
    }
    return "fire";
  }

  function tileBlockedForPlayer(tx, ty, p) {
    if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) return true;
    if (state.grid[ty][tx] !== 0) return true;
    const b = state.bombs.find((bm) => !bm.flying && Math.floor(bm.x) === tx && Math.floor(bm.y) === ty);
    if (!b) return false;
    if (p && p.passBombs.includes(b.id)) return false;
    return true;
  }

  function bombAt(tx, ty) {
    return state.bombs.find((b) => !b.flying && Math.floor(b.x) === tx && Math.floor(b.y) === ty);
  }

  function placeBomb(p, tx, ty) {
    if (!p.alive || p.skull === "nobomb") return false;
    const active = state.bombs.filter((b) => b.owner === p.id).length;
    if (active >= p.maxBombs) return false;
    if (tx < 1 || ty < 1 || tx >= COLS - 1 || ty >= ROWS - 1) return false;
    if (state.grid[ty][tx] !== 0 || bombAt(tx, ty)) return false;
    const oc = p.overchargeTimer > 0;
    if (oc) p.overchargeTimer = 0;
    const b = {
      id: state.nextId++,
      owner: p.id,
      x: tx + 0.5,
      y: ty + 0.5,
      vx: 0,
      vy: 0,
      flying: false,
      flyTarget: null,
      flame: oc ? Math.min(10, p.flame + 3) : p.flame,
      pierce: p.pierce || oc,
      remote: p.remote,
      fuse: p.remote ? 12.0 : 2.5,
      style: p.cosmetics?.bomb || "beacon",
      overcharged: oc,
    };
    state.bombs.push(b);
    p.passBombs.push(b.id);
    p.placeTimer = 0.26;
    if (!p.isBot) window.BeaconSfx?.play("bomb");
    return true;
  }

  function detonateBomb(b) {
    const idx = state.bombs.indexOf(b);
    if (idx === -1) return;
    state.bombs.splice(idx, 1);
    window.BeaconSfx?.play("explode");
    const bx = Math.floor(b.x), by = Math.floor(b.y);
    const flameStyle = b.style;
    const flameColor = b.overcharged ? "#fde047" : b.style === "void" ? "#c084fc" : b.style === "slime" ? "#38bdf8" : "#ff6b3d";
    addBurst(b.x * TILE, b.y * TILE, flameColor, 16);

    const addFlame = (fx, fy) => {
      const existing = state.flames.find((f) => f.x === fx && f.y === fy);
      if (existing) { existing.life = Math.max(existing.life, 0.48); existing.owner = b.owner; }
      else state.flames.push({ x: fx, y: fy, life: 0.48, max: 0.48, owner: b.owner, color: flameColor, style: flameStyle });
    };
    addFlame(bx, by);

    const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    for (const [dx, dy] of dirs) {
      for (let step = 1; step <= b.flame; step++) {
        const nx = bx + dx * step;
        const ny = by + dy * step;
        if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) break;
        const cell = state.grid[ny][nx];
        if (cell === 1 || cell === 3) break;
        const chain = bombAt(nx, ny);
        if (chain) {
          detonateBomb(chain);
          if (!b.pierce) break;
        }
        if (cell === 2) {
          state.grid[ny][nx] = 0;
          addBurst((nx + 0.5) * TILE, (ny + 0.5) * TILE, "#fbbf24", 10);
          if (Math.random() < 0.42) {
            state.items.push({ x: nx, y: ny, kind: randomPowerup(), bob: Math.random() * 6 });
          }
          addFlame(nx, ny);
          if (!b.pierce) break;
        } else {
          const itemIdx = state.items.findIndex((it) => it.x === nx && it.y === ny);
          if (itemIdx >= 0) state.items.splice(itemIdx, 1);
          addFlame(nx, ny);
        }
      }
    }
  }

  function applyPowerup(p, kind) {
    const info = POWERUPS[kind];
    if (kind === "fire") p.flame = Math.min(8, p.flame + 1);
    else if (kind === "bomb") p.maxBombs = Math.min(8, p.maxBombs + 1);
    else if (kind === "speed") p.speed = Math.min(5, p.speed + 1);
    else if (kind === "kick") p.kick = true;
    else if (kind === "glove") p.glove = true;
    else if (kind === "remote") p.remote = true;
    else if (kind === "pierce") p.pierce = true;
    else if (kind === "line") p.line = true;
    else if (kind === "shield") p.shield = true;
    else if (kind === "maxfire") p.flame = 8;
    else if (kind === "skull") {
      const curses = ["reverse", "slow", "diarrhea", "nobomb"];
      p.skull = curses[Math.floor(Math.random() * curses.length)];
      p.skullTimer = 8.0;
    }
    if (info) {
      addCallout(p.x * TILE, (p.y - 0.6) * TILE, `${info.icon} ${info.name}!`, info.color);
      // Tell the local player what the pickup does, and which key it uses
      if (p.id === state.ctx?.me) addCallout(p.x * TILE, (p.y - 1.1) * TILE, info.desc, "#ffffff");
      addBurst(p.x * TILE, p.y * TILE, info.color, 10);
    }
  }

  function killPlayer(p, killerId) {
    if (!p.alive || p.invuln > 0) return;
    if (p.petalTimer > 0) {
      p.petalTimer = 0;
      p.invuln = 1.5;
      addCallout(p.x * TILE, (p.y - 0.6) * TILE, "🌸 PETAL GUARD!", "#ff7eb6");
      addBurst(p.x * TILE, p.y * TILE, "#ff7eb6", 18);
      return;
    }
    if (p.shield) {
      p.shield = false;
      p.invuln = 1.6;
      addCallout(p.x * TILE, (p.y - 0.6) * TILE, "🛡️ SHIELD BREAK!", "#60a5fa");
      addBurst(p.x * TILE, p.y * TILE, "#60a5fa", 18);
      return;
    }
    p.alive = false;
    p.koTimer = 1.25;
    addCallout(p.x * TILE, (p.y - 0.6) * TILE, "KO!", "#ff4f6d");
    addBurst(p.x * TILE, p.y * TILE, "#ff4f6d", 24);
    if (killerId && killerId !== p.id) {
      const killer = state.players.find((k) => k.id === killerId);
      if (killer) killer.kos += 1;
    }
  }

  function triggerAbility(p) {
    if (!p.alive || p.abilityCd > 0) return;
    const ch = CHARACTERS.find((c) => c.id === (p.cosmetics?.charId || "renji")) || CHARACTERS[0];
    p.abilityCd = ch.cd;
    addCallout(p.x * TILE, (p.y - 0.7) * TILE, `✨ ${ch.ability}!`, ch.color);
    window.BeaconSfx?.play("ability");

    if (ch.id === "renji") {
      const dvec = [[0, -1], [1, 0], [0, 1], [-1, 0]][p.dir];
      for (let i = 1; i <= 2.5; i += 0.5) {
        const nx = p.x + dvec[0] * 0.5;
        const ny = p.y + dvec[1] * 0.5;
        if (!tileBlockedForPlayer(Math.floor(nx), Math.floor(ny), p)) {
          state.afterimages.push({ x: p.x, y: p.y, color: ch.color, life: 0.35 });
          p.x = nx; p.y = ny;
        } else break;
      }
      addBurst(p.x * TILE, p.y * TILE, ch.color, 12);
    } else if (ch.id === "sakura") {
      p.petalTimer = 3.2;
      addBurst(p.x * TILE, p.y * TILE, "#ff7eb6", 16);
    } else if (ch.id === "kuro") {
      p.cloakTimer = 3.2;
      addBurst(p.x * TILE, p.y * TILE, "#94a3b8", 16);
    } else if (ch.id === "volt") {
      p.overchargeTimer = 4.5;
      addBurst(p.x * TILE, p.y * TILE, "#fde047", 16);
    } else if (ch.id === "astrella") {
      for (const b of state.bombs.filter((bm) => bm.owner === p.id)) detonateBomb(b);
      for (const b of state.bombs) {
        const dx = b.x - p.x, dy = b.y - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.1 && dist < 2.6) {
          if (Math.abs(dx) >= Math.abs(dy)) { b.vx = Math.sign(dx) * 8; b.vy = 0; }
          else { b.vx = 0; b.vy = Math.sign(dy) * 8; }
        }
      }
      addBurst(p.x * TILE, p.y * TILE, "#c084fc", 20);
    } else if (ch.id === "ignis") {
      p.magmaTimer = 3.0;
      addBurst(p.x * TILE, p.y * TILE, "#ff5500", 16);
    } else if (ch.id === "glacia") {
      for (const b of state.bombs) {
        if (Math.hypot(b.x - p.x, b.y - p.y) < 5) b.fuse += 2.5;
      }
      for (const o of state.players) {
        if (o !== p && o.alive && Math.hypot(o.x - p.x, o.y - p.y) < 4.5) {
          o.chillTimer = 2.5;
        }
      }
      addBurst(p.x * TILE, p.y * TILE, "#38bdf8", 22);
    } else if (ch.id === "takeda") {
      p.shield = true;
      p.overchargeTimer = 3.0;
      addBurst(p.x * TILE, p.y * TILE, "#c084fc", 18);
    } else if (ch.id === "voss") {
      p.shield = true;
      p.overchargeTimer = 4.5;
      addBurst(p.x * TILE, p.y * TILE, "#a855f7", 20);
    } else if (ch.id === "chrono") {
      const dvec = [[0, -1], [1, 0], [0, 1], [-1, 0]][p.dir];
      for (let dist = 3; dist >= 1; dist--) {
        const tx = Math.max(1, Math.min(COLS - 2, Math.floor(p.x) + dvec[0] * dist));
        const ty = Math.max(1, Math.min(ROWS - 2, Math.floor(p.y) + dvec[1] * dist));
        if (!tileBlockedForPlayer(tx, ty, p)) {
          state.afterimages.push({ x: p.x, y: p.y, color: ch.color, life: 0.45 });
          p.x = tx + 0.5; p.y = ty + 0.5;
          break;
        }
      }
      addBurst(p.x * TILE, p.y * TILE, "#34d399", 18);
    }
  }

  function stepPlayerInput(p, inp, dt) {
    if (!p.alive) return;
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    if (p.abilityCd > 0) p.abilityCd = Math.max(0, p.abilityCd - dt);
    if (p.cloakTimer > 0) p.cloakTimer = Math.max(0, p.cloakTimer - dt);
    if (p.overchargeTimer > 0) p.overchargeTimer = Math.max(0, p.overchargeTimer - dt);
    if (p.petalTimer > 0) p.petalTimer = Math.max(0, p.petalTimer - dt);
    if (p.placeTimer > 0) p.placeTimer = Math.max(0, p.placeTimer - dt);
    if (p.chillTimer > 0) p.chillTimer = Math.max(0, p.chillTimer - dt);
    if (p.magmaTimer > 0) {
      p.magmaTimer = Math.max(0, p.magmaTimer - dt);
      const mtx = Math.floor(p.x), mty = Math.floor(p.y);
      if (!state.flames.some((f) => f.x === mtx && f.y === mty)) {
        state.flames.push({ x: mtx, y: mty, life: 0.45, max: 0.45, owner: p.id, color: "#ff5500" });
      }
    }
    if (p.skullTimer > 0) {
      p.skullTimer -= dt;
      if (p.skullTimer <= 0) p.skull = "";
    }
    if (inp.cosmetics) p.cosmetics = inp.cosmetics;

    let dx = inp.dx || 0;
    let dy = inp.dy || 0;
    if (p.skull === "reverse") { dx = -dx; dy = -dy; }
    if (dx !== 0 && dy !== 0) {
      // One direction at a time; keep going the way already moving if it is still held.
      if (p.tgt && p.tgt[0] !== Math.floor(p.from?.[0] ?? p.tgt[0])) dy = 0; else if (p.tgt) dx = 0;
      else if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0;
    }
    if (dx !== 0 || dy !== 0) p.dir = dx > 0 ? 1 : dx < 0 ? 3 : dy > 0 ? 2 : 0;

    let baseSpeed = p.skull === "slow" ? 2.4 : 3.8 + (p.speed - 1) * 0.65;
    if (p.cloakTimer > 0) baseSpeed *= 1.4;
    if (p.magmaTimer > 0) baseSpeed *= 1.25;
    if (p.chillTimer > 0) baseSpeed *= 0.55;
    let budget = baseSpeed * dt;
    p.moving = false;

    // Tile-based walking: a player always travels from one tile centre to the next.
    for (let guard = 0; guard < 4 && budget > 0; guard++) {
      if (p.tgt) {
        const [gx, gy] = p.tgt;
        const cx = gx + 0.5, cy = gy + 0.5;
        // Reversing mid-step just walks back to the tile that was left.
        if (p.from && ((dx && p.from[0] === gx + dx && p.from[1] === gy) || (dy && p.from[1] === gy + dy && p.from[0] === gx))) {
          p.tgt = p.from; p.from = [gx, gy]; continue;
        }
        if (tileBlockedForPlayer(gx, gy, p) && !(p.from && p.from[0] === gx && p.from[1] === gy)) {
          const f = p.from || [Math.floor(p.x), Math.floor(p.y)];
          p.tgt = f; p.from = [gx, gy]; continue;
        }
        const rx = cx - p.x, ry = cy - p.y, dist = Math.hypot(rx, ry);
        p.moving = true;
        if (dist <= budget) {
          p.x = cx; p.y = cy; budget -= dist; p.tgt = null; p.from = null;
        } else {
          p.x += (rx / dist) * budget; p.y += (ry / dist) * budget; budget = 0;
        }
      } else {
        const tx0 = Math.floor(p.x), ty0 = Math.floor(p.y);
        const ox = tx0 + 0.5 - p.x, oy = ty0 + 0.5 - p.y;
        if (Math.abs(ox) > 0.001 || Math.abs(oy) > 0.001) {
          // Knocked off a tile centre (a gust, a throw): settle onto the nearest centre first.
          p.tgt = [tx0, ty0]; p.from = [tx0, ty0]; continue;
        }
        if (dx === 0 && dy === 0) break;
        const ntx = tx0 + dx, nty = ty0 + dy;
        if (!tileBlockedForPlayer(ntx, nty, p)) {
          p.from = [tx0, ty0]; p.tgt = [ntx, nty];
        } else {
          if (p.kick) {
            const kb = bombAt(ntx, nty);
            if (kb && kb.vx === 0 && kb.vy === 0) { kb.vx = dx * 7.5; kb.vy = dy * 7.5; }
          }
          break;
        }
      }
    }
    if (p.moving) { p.hasMoved = true; p.anim += dt * 6; }

    p.passBombs = p.passBombs.filter((bid) => {
      const bm = state.bombs.find((b) => b.id === bid);
      return bm && Math.hypot(p.x - bm.x, p.y - bm.y) < 0.85;
    });

    // Ignore all face button presses until the player has moved at least once (stops premature spawn-corner bombs!)
    if (!p.isBot && !p.hasMoved) return;

    const curTx = Math.floor(p.x), curTy = Math.floor(p.y);
    if (inp.ability) triggerAbility(p);
    if (inp.bomb || p.skull === "diarrhea") placeBomb(p, curTx, curTy);
    if (inp.line && p.line) {
      const dvec = [[0, -1], [1, 0], [0, 1], [-1, 0]][p.dir];
      for (let i = 0; i < 8; i++) {
        if (!placeBomb(p, curTx + dvec[0] * i, curTy + dvec[1] * i) && i > 0) break;
      }
    }
    if (inp.detonate && p.remote) {
      for (const b of state.bombs.filter((bm) => bm.owner === p.id)) detonateBomb(b);
    }
    if (inp.throw && p.glove) {
      const dvec = [[0, -1], [1, 0], [0, 1], [-1, 0]][p.dir];
      const targetBomb = bombAt(curTx, curTy) || bombAt(curTx + dvec[0], curTy + dvec[1]);
      if (targetBomb) {
        let landX = Math.max(1, Math.min(COLS - 2, Math.floor(targetBomb.x) + dvec[0] * 4));
        let landY = Math.max(1, Math.min(ROWS - 2, Math.floor(targetBomb.y) + dvec[1] * 4));
        while ((state.grid[landY][landX] !== 0 || bombAt(landX, landY)) && (landX !== curTx || landY !== curTy)) {
          landX = Math.max(1, Math.min(COLS - 2, landX - dvec[0]));
          landY = Math.max(1, Math.min(ROWS - 2, landY - dvec[1]));
          if (dvec[0] === 0 && dvec[1] === 0) break;
        }
        targetBomb.flying = true;
        targetBomb.vx = 0; targetBomb.vy = 0;
        targetBomb.flyFrom = { x: targetBomb.x, y: targetBomb.y };
        targetBomb.flyTo = { x: landX + 0.5, y: landY + 0.5 };
        targetBomb.flyT = 0;
      }
    }
  }

  function buildDangerSet(extraBomb) {
    const danger = new Set();
    for (const f of state.flames) danger.add(`${f.x},${f.y}`);
    for (const h of state.hazards) {
      if (h.kind === "geyser" && h.state === "warn") danger.add(`${h.x},${h.y}`);
      else if (h.kind === "bolt") danger.add(`${h.x},${h.y}`);
      else if (h.kind === "laser_warn") {
        for (let x = 1; x < COLS - 1; x++) danger.add(`${x},${h.y}`);
      }
    }
    const list = extraBomb ? [...state.bombs, extraBomb] : state.bombs;
    for (const b of list) {
      const bx = Math.floor(b.x), by = Math.floor(b.y);
      danger.add(`${bx},${by}`);
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        for (let s = 1; s <= b.flame; s++) {
          const nx = bx + dx * s, ny = by + dy * s;
          if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) break;
          if (state.grid[ny][nx] === 1 || state.grid[ny][nx] === 3) break;
          danger.add(`${nx},${ny}`);
          if (state.grid[ny][nx] === 2 && !b.pierce) break;
        }
      }
    }
    return danger;
  }

  function bfsFirstStep(sx, sy, p, danger, isGoal, maxDepth = 12, avoidDanger = false) {
    const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    const seen = new Set([`${sx},${sy}`]);
    const q = [];
    for (const [dx, dy] of dirs) {
      const nx = sx + dx, ny = sy + dy;
      if (tileBlockedForPlayer(nx, ny, p)) continue;
      if (avoidDanger && danger.has(`${nx},${ny}`)) continue;
      const k = `${nx},${ny}`;
      seen.add(k);
      q.push({ x: nx, y: ny, first: [dx, dy], dist: 1 });
    }
    while (q.length) {
      const cur = q.shift();
      if (isGoal(cur.x, cur.y)) return cur.first;
      if (cur.dist >= maxDepth) continue;
      for (const [dx, dy] of dirs) {
        const nx = cur.x + dx, ny = cur.y + dy;
        const k = `${nx},${ny}`;
        if (seen.has(k) || tileBlockedForPlayer(nx, ny, p)) continue;
        if (avoidDanger && danger.has(k)) continue;
        seen.add(k);
        q.push({ x: nx, y: ny, first: cur.first, dist: cur.dist + 1 });
      }
    }
    return null;
  }

  function stepBotAI(p, dt) {
    if (!p.alive) return { dx: 0, dy: 0 };
    const cfg = BOT_DIFFS[state.botDiff] || BOT_DIFFS.normal;
    p.aiTimer -= dt;
    const tx = Math.floor(p.x), ty = Math.floor(p.y);
    const danger = buildDangerSet(null);
    const inDanger = danger.has(`${tx},${ty}`);

    if (p.aiTimer <= 0 || inDanger) {
      p.aiTimer = cfg.react + Math.random() * cfg.react;
      const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
      if (inDanger && Math.random() < cfg.smartEscape) {
        const escStep = bfsFirstStep(tx, ty, p, danger, (x, y) => !danger.has(`${x},${y}`), 10, false);
        p.aiDir = escStep || dirs.find(([dx, dy]) => !tileBlockedForPlayer(tx + dx, ty + dy, p)) || [0, 0];
      } else {
        // Safe movement: never walk into danger!
        const safeStep = bfsFirstStep(tx, ty, p, danger, (x, y) => {
          if (state.items.some((it) => it.x === x && it.y === y && it.kind !== "skull")) return true;
          return false;
        }, 10, true);
        if (safeStep) {
          p.aiDir = safeStep;
        } else {
          // Seek enemy or crate
          const huntStep = bfsFirstStep(tx, ty, p, danger, (x, y) => {
            if (state.players.some((o) => o !== p && o.alive && Math.hypot(o.x - (x + 0.5), o.y - (y + 0.5)) < 2.2)) return true;
            return dirs.some(([dx, dy]) => state.grid[y + dy]?.[x + dx] === 2);
          }, 12, true);
          if (huntStep && Math.random() < 0.85) p.aiDir = huntStep;
          else {
            const safeDirs = dirs.filter(([dx, dy]) => !tileBlockedForPlayer(tx + dx, ty + dy, p) && !danger.has(`${tx + dx},${ty + dy}`));
            p.aiDir = safeDirs.length ? safeDirs[Math.floor(Math.random() * safeDirs.length)] : [0, 0];
          }
        }
      }
    }

    let drop = false;
    const activeBombs = state.bombs.filter((b) => b.owner === p.id).length;
    if (!inDanger && activeBombs < p.maxBombs && Math.random() < cfg.aggro) {
      const nearCrate = [[0, -1], [1, 0], [0, 1], [-1, 0]].some(([dx, dy]) => state.grid[ty + dy]?.[tx + dx] === 2);
      const nearFoe = state.players.some((o) => o !== p && o.alive && Math.hypot(o.x - p.x, o.y - p.y) < 3.5);
      if (nearCrate || nearFoe) {
        if (Math.random() < cfg.bombCheck) {
          const simDanger = buildDangerSet({ x: tx + 0.5, y: ty + 0.5, flame: p.flame, pierce: p.pierce });
          const canEscape = !!bfsFirstStep(tx, ty, p, simDanger, (x, y) => !simDanger.has(`${x},${y}`), 9, false);
          if (canEscape) drop = true;
        } else {
          drop = true;
        }
      }
    }

    const useAb = p.abilityCd <= 0 && ((inDanger && Math.random() < 0.25) || Math.random() < cfg.useAbility);
    const det = p.remote && !inDanger && state.bombs.some((b) => b.owner === p.id && b.fuse < 10.5);
    return { dx: p.aiDir[0], dy: p.aiDir[1], bomb: drop, detonate: det, ability: useAb };
  }

  function stepHazards(dt) {
    const id = state.mapId;
    if (id === "magma") {
      for (const h of state.hazards) {
        h.t += dt;
        if (h.state === "idle" && h.t > 5.5) { h.state = "warn"; h.t = 0; }
        else if (h.state === "warn" && h.t > 1.4) {
          h.state = "erupt"; h.t = 0;
          state.flames.push({ x: h.x, y: h.y, life: 0.7, max: 0.7, owner: null, color: "#ff5500" });
          addBurst((h.x + 0.5) * TILE, (h.y + 0.5) * TILE, "#ff5500", 12);
        } else if (h.state === "erupt" && h.t > 0.7) { h.state = "idle"; h.t = 0; }
      }
    } else if (id === "frost") {
      for (const p of state.players) {
        if (!p.alive || !p.moving) continue;
        const dvec = [[0, -1], [1, 0], [0, 1], [-1, 0]][p.dir];
        const nx = p.x + dvec[0] * dt * 1.15;
        const ny = p.y + dvec[1] * dt * 1.15;
        if (!tileBlockedForPlayer(Math.floor(nx), Math.floor(ny), p)) { p.x = nx; p.y = ny; }
      }
    } else if (id === "cyber") {
      state.hazardTimer -= dt;
      if (state.hazardTimer <= 0) {
        state.hazardTimer = 6.5;
        const row = [3, 7, 11][Math.floor(Math.random() * 3)];
        state.hazards.push({ kind: "laser_warn", y: row, t: 1.4 });
      }
      for (let i = state.hazards.length - 1; i >= 0; i--) {
        const h = state.hazards[i];
        h.t -= dt;
        if (h.t <= 0) {
          if (h.kind === "laser_warn") {
            for (let x = 1; x < COLS - 1; x++) {
              if (state.grid[h.y][x] === 0) state.flames.push({ x, y: h.y, life: 0.38, max: 0.38, owner: null, color: "#f43f5e" });
            }
          }
          state.hazards.splice(i, 1);
        }
      }
    } else if (id === "shrine") {
      state.hazardTimer -= dt;
      if (state.hazardTimer <= 0) {
        state.hazardTimer = 5.0;
        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        const [wx, wy] = dirs[Math.floor(Math.random() * dirs.length)];
        for (const b of state.bombs) { b.vx = wx * 6; b.vy = wy * 6; }
        addCallout(W / 2, 65, "🌸 Spirit Gust!", "#ff7eb6");
      }
    } else if (id === "thunder") {
      state.hazardTimer -= dt;
      if (state.hazardTimer <= 0) {
        state.hazardTimer = 2.6;
        const x = 1 + Math.floor(Math.random() * (COLS - 2));
        const y = 1 + Math.floor(Math.random() * (ROWS - 2));
        if (state.grid[y][x] !== 1) state.hazards.push({ kind: "bolt", x, y, t: 1.4 });
      }
      for (let i = state.hazards.length - 1; i >= 0; i--) {
        const h = state.hazards[i];
        h.t -= dt;
        if (h.t <= 0) {
          state.flames.push({ x: h.x, y: h.y, life: 0.45, max: 0.45, owner: null, color: "#fde047" });
          addBurst((h.x + 0.5) * TILE, (h.y + 0.5) * TILE, "#fde047", 12);
          state.hazards.splice(i, 1);
        }
      }
    } else if (id === "ruins") {
      state.hazardTimer -= dt;
      if (state.hazardTimer <= 0 && state.items.length < 10) {
        state.hazardTimer = 4.5;
        const x = 1 + Math.floor(Math.random() * (COLS - 2));
        const y = 1 + Math.floor(Math.random() * (ROWS - 2));
        if (state.grid[y][x] === 0 && !state.items.some((it) => it.x === x && it.y === y)) {
          state.items.push({ x, y, kind: Math.random() < 0.35 ? "skull" : randomPowerup(), bob: Math.random() * 6 });
        }
      }
    } else if (id === "sky") {
      for (const h of state.hazards) {
        if (h.kind !== "conveyor") continue;
        for (const p of state.players) {
          if (p.alive && Math.floor(p.x) === h.x && Math.floor(p.y) === h.y) {
            const nx = p.x + h.dx * dt * 2.1;
            if (!tileBlockedForPlayer(Math.floor(nx), h.y, p)) p.x = nx;
          }
        }
        for (const b of state.bombs) {
          if (!b.flying && Math.floor(b.x) === h.x && Math.floor(b.y) === h.y && b.vx === 0 && b.vy === 0) {
            b.vx = h.dx * 5;
          }
        }
      }
    } else if (id === "factory") {
      state.hazardTimer -= dt;
      if (state.hazardTimer <= 0) {
        state.hazardTimer = 5.5;
        const x = 8 + Math.floor(Math.random() * 5);
        const y = 7;
        if (state.grid[y][x] === 0 && !bombAt(x, y)) {
          state.bombs.push({ id: state.nextId++, owner: null, x: x + 0.5, y: y + 0.5, vx: 0, vy: 0, flying: false, flame: 2, pierce: false, remote: false, fuse: 2.3, style: "beacon" });
          addCallout((x + 0.5) * TILE, y * TILE, "⚙️ DROP!", "#ef4444");
        }
      }
    } else if (id === "void") {
      for (const p of state.players) {
        if (!p.alive) continue;
        if (p.portalCd > 0) { p.portalCd -= dt; continue; }
        const h = state.hazards.find((z) => z.kind === "portal" && Math.floor(p.x) === z.x && Math.floor(p.y) === z.y);
        if (h && state.grid[h.ty][h.tx] === 0) {
          p.x = h.tx + 0.5; p.y = h.ty + 0.5; p.portalCd = 1.6;
          addBurst(p.x * TILE, p.y * TILE, "#c084fc", 10);
        }
      }
    }
  }

  function stepSim(dt) {
    if (state.phase !== "playing") return;
    if (state.introTimer > 0) {
      state.introTimer = Math.max(0, state.introTimer - dt);
      takeSimInput(); // flush any presses during countdown so nothing fires on frame 0
      return;
    }
    state.roundTime = Math.max(0, state.roundTime - dt);
    stepHazards(dt);

    if (state.roundTime <= 35) {
      const targetIdx = Math.min(SUDDEN_PATH.length, Math.floor((35 - state.roundTime) * 2.1));
      while (state.suddenIdx < targetIdx) {
        const [sx, sy] = SUDDEN_PATH[state.suddenIdx++];
        state.grid[sy][sx] = 3;
        addBurst((sx + 0.5) * TILE, (sy + 0.5) * TILE, "#94a3b8", 8);
        for (const p of state.players) {
          if (p.alive && Math.floor(p.x) === sx && Math.floor(p.y) === sy) killPlayer(p, null);
        }
        const bm = bombAt(sx, sy);
        if (bm) state.bombs.splice(state.bombs.indexOf(bm), 1);
      }
    }

    const me = state.ctx?.me;
    const localInp = takeSimInput();

    for (const p of state.players) {
      if (!p.alive) continue;
      if (p.isBot) stepPlayerInput(p, stepBotAI(p, dt), dt);
      else if (p.id === me) stepPlayerInput(p, localInp, dt);
      else {
        const ri = state.remoteInputs.get(p.id) || { dx: 0, dy: 0 };
        stepPlayerInput(p, ri, dt);
        if (ri) { ri.bomb = false; ri.throw = false; ri.detonate = false; ri.line = false; ri.ability = false; }
      }
    }

    for (let i = 0; i < state.players.length; i++) {
      const a = state.players[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < state.players.length; j++) {
        const b = state.players[j];
        if (!b.alive) continue;
        if (Math.hypot(a.x - b.x, a.y - b.y) < 0.7) {
          if (a.skull && !b.skull) { b.skull = a.skull; b.skullTimer = a.skullTimer; a.skull = ""; a.skullTimer = 0; }
          else if (b.skull && !a.skull) { a.skull = b.skull; a.skullTimer = b.skullTimer; b.skull = ""; b.skullTimer = 0; }
        }
      }
    }

    for (const p of state.players) {
      if (!p.alive) continue;
      const px = Math.floor(p.x), py = Math.floor(p.y);
      const idx = state.items.findIndex((it) => it.x === px && it.y === py);
      if (idx >= 0) {
        const [it] = state.items.splice(idx, 1);
        applyPowerup(p, it.kind);
      }
    }

    for (const b of [...state.bombs]) {
      b.fuse -= dt;
      if (b.flying) {
        b.flyT = Math.min(1, b.flyT + dt * 3.2);
        b.x = b.flyFrom.x + (b.flyTo.x - b.flyFrom.x) * b.flyT;
        b.y = b.flyFrom.y + (b.flyTo.y - b.flyFrom.y) * b.flyT;
        if (b.flyT >= 1) b.flying = false;
      } else if (b.vx !== 0 || b.vy !== 0) {
        const nx = b.x + b.vx * dt;
        const ny = b.y + b.vy * dt;
        const ntx = Math.floor(nx + Math.sign(b.vx) * 0.45);
        const nty = Math.floor(ny + Math.sign(b.vy) * 0.45);
        const hitWall = state.grid[nty]?.[ntx] !== 0;
        const hitPlayer = state.players.some((p) => p.alive && Math.hypot(p.x - nx, p.y - ny) < 0.65);
        const hitBomb = state.bombs.some((o) => o !== b && !o.flying && Math.hypot(o.x - nx, o.y - ny) < 0.75);
        if (hitWall || hitPlayer || hitBomb) {
          b.vx = 0; b.vy = 0;
          b.x = Math.floor(b.x) + 0.5;
          b.y = Math.floor(b.y) + 0.5;
        } else { b.x = nx; b.y = ny; }
      }
      if (b.fuse <= 0) detonateBomb(b);
    }

    for (let i = state.flames.length - 1; i >= 0; i--) {
      const f = state.flames[i];
      f.life -= dt;
      for (const p of state.players) {
        if (p.alive && Math.floor(p.x) === f.x && Math.floor(p.y) === f.y) killPlayer(p, f.owner);
      }
      if (f.life <= 0) state.flames.splice(i, 1);
    }

    const alive = state.players.filter((p) => p.alive);
    if (state.ctx?.isHost && ((state.players.length > 1 && alive.length <= 1) || (state.players.length === 1 && alive.length === 0) || state.roundTime <= 0)) {
      finishRound(alive.length === 1 ? alive[0] : null);
    }
  }

  function finishRound(winner) {
    state.phase = "round_end";
    state.winner = winner ? { id: winner.id, name: winner.name, isBot: winner.isBot, kos: winner.kos } : null;
    window.BeaconSfx?.startBgm("victory");
    window.BeaconSfx?.play(state.winner && state.winner.id === state.ctx?.me ? "win" : "lose");
    awardMatchBeacons();
    if (state.ctx?.isHost) {
      const serverId = state.ctx.server || "local";
      state.ctx.sendApp({
        app: "bomber",
        action: "round-end",
        host: state.ctx.host,
        winner: state.winner,
        players: state.players.map((p) => ({ id: p.id, name: p.name, kos: p.kos, alive: p.alive })),
        board: getServerLeaderboard(serverId),
      });
    }
    renderOverlay();
  }

  function awardMatchBeacons() {
    if (state.awardedRound) return;
    state.awardedRound = true;
    const me = state.ctx?.me;
    const serverId = state.ctx?.server || "local";
    const myP = state.players.find((p) => p.id === me);
    if (!myP) return;
    const won = state.winner && state.winner.id === me;
    const diffMult = state.botDiff === "insane" ? 1.5 : state.botDiff === "hard" ? 1.25 : 1.0;
    const earned = Math.round(((won ? 40 : 8) + (myP.kos || 0) * 8) * (won ? diffMult : 1));
    state.save.beacons += earned;
    if (won) state.save.wins += 1;
    state.save.kos += (myP.kos || 0);
    state.save.matches = (state.save.matches || 0) + 1;
    writeSave(state.save);

    // Update local server leaderboard for me
    const board = getServerLeaderboard(serverId);
    board[me] = {
      name: myP.name || me,
      wins: state.save.wins,
      kos: state.save.kos,
      matches: state.save.matches,
      beacons: state.save.beacons,
    };
    saveServerLeaderboard(serverId, board);
    state.ctx?.sendApp?.({ app: "bomber", action: "lb-sync", board });

    const loyHero = myP.cosmetics?.charId || state.save.charId || "renji";
    const loyXp = (won ? 65 : 30) + (myP.kos || 0) * 8;
    const loy = window.BeaconCosmetics?.addLoyalty?.(loyHero, { xp: loyXp, won: !!won });
    window.BeaconCosmetics?.checkChallengeProgress?.();
    const badge = state.box?.querySelector("#bomber-beacons");
    if (badge) badge.textContent = `✦ ${state.save.beacons}`;
    const loyNote = loy?.leveledUp ? ` · ★ Loyalty Lv.${loy.level}!` : (loy ? ` · +${loyXp} Loyalty XP` : "");
    state.ctx?.toast?.(`+${earned} ✦ Beacons${won ? " (Victory!)" : ""}${loyNote}`);
  }

  function readLocalInput(consume = true) {
    if (window.BeaconInput) {
      const p = window.BeaconInput.poll("bomber", state.keys, consume);
      return {
        dx: (p.held.right ? 1 : 0) - (p.held.left ? 1 : 0),
        dy: (p.held.down ? 1 : 0) - (p.held.up ? 1 : 0),
        bomb: !!p.pressed.bomb,
        throw: !!p.pressed.throw,
        detonate: !!p.pressed.detonate,
        line: !!p.pressed.line,
        ability: !!p.pressed.ability,
        cosmetics: equippedCosmetics(state.save),
      };
    }
    const k = state.keys;
    let dx = 0, dy = 0;
    if (k.has("ArrowLeft") || k.has("KeyA")) dx -= 1;
    if (k.has("ArrowRight") || k.has("KeyD")) dx += 1;
    if (k.has("ArrowUp") || k.has("KeyW")) dy -= 1;
    if (k.has("ArrowDown") || k.has("KeyS")) dy += 1;
    const inp = {
      dx, dy,
      bomb: k.has("Space"),
      throw: k.has("KeyE") || k.has("ShiftLeft") || k.has("ShiftRight"),
      detonate: k.has("KeyQ") || k.has("KeyR"),
      line: k.has("KeyF"),
      ability: k.has("KeyC") || k.has("KeyX"),
      cosmetics: equippedCosmetics(state.save),
    };
    if (consume) {
      k.delete("Space"); k.delete("KeyE"); k.delete("ShiftLeft"); k.delete("ShiftRight");
      k.delete("KeyQ"); k.delete("KeyR"); k.delete("KeyF"); k.delete("KeyC"); k.delete("KeyX");
    }
    return inp;
  }

  // ---------- Sleek 2D Anime Renderer (non-chibi athletic proportions) ----------
  function drawRoundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
  }

  function resolveLook(p) {
    const ch = CHARACTERS.find((c) => c.id === (p.cosmetics?.charId || "renji")) || CHARACTERS[0];
    const sk = SKINS.find((s) => s.id === (p.cosmetics?.skin || "default")) || SKINS[0];
    return {
      ch,
      body: sk.body || ch.outfit,
      trim: sk.trim || ch.color,
      hair: sk.hair || ch.hair,
      eyes: sk.eyes || ch.color,
    };
  }

  // White ring under the local player plus a bright name tag, so you can always find yourself
  function drawMeMarker(c, p, yTag) {
    if (p.id !== state.ctx?.me) return;
    c.save();
    c.strokeStyle = "#ffffff"; c.lineWidth = 2.5; c.globalAlpha = 0.9;
    c.beginPath(); c.ellipse(0, 14, 19, 7, 0, 0, Math.PI * 2); c.stroke();
    c.fillStyle = "#ffffff"; c.font = "bold 10px sans-serif"; c.textAlign = "center";
    c.fillText("▼ YOU", 0, yTag - 4);
    c.restore();
  }

  function drawBombSprite(c, style, now, overcharged, fuse) {
    const st = BOMBS.find((s) => s.id === style) || BOMBS[0];
    const img = bombImg(style);
    if (img) {
      const n = BOMB_FRAMES[style][0];
      let fr = Math.floor(now / (fuse !== undefined && fuse < 0.8 ? 90 : 220)) % (n - 1);
      if (fuse !== undefined && fuse < 0.35) fr = n - 1;
      c.save();
      c.imageSmoothingEnabled = false;
      if (overcharged) { c.shadowColor = "#fde047"; c.shadowBlur = 12; }
      c.drawImage(img, fr * 80, 0, 80, 80, -22, -26, 46, 46);
      c.restore();
      return;
    }
    const px = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x * 2, y * 2, w * 2, h * 2); };
    const out = overcharged ? "#fde047" : "#120f1a";
    c.save();
    c.imageSmoothingEnabled = false;
    if (style === "prism") {
      // 16-bit pixel ice diamond
      px(-5, -6, 10, 12, out);
      px(-4, -5, 8, 10, st.c1);
      px(-2, -6, 4, 2, out); px(-1, -5, 2, 10, st.c2);
      px(-3, -3, 6, 6, st.c2); px(-1, -2, 2, 2, "#fff");
    } else if (style === "cyber") {
      // 16-bit pixel neon cube
      px(-6, -6, 12, 12, out);
      px(-5, -5, 10, 10, st.c1);
      px(-4, -4, 8, 8, st.c2);
      px(-3, -3, 6, 6, st.c1);
      px(-1, -1, 2, 2, "#fff");
    } else if (style === "kunai") {
      // 16-bit pixel explosive scroll
      px(-6, -4, 12, 8, out);
      px(-5, -3, 10, 6, "#fde68a");
      px(-2, -3, 4, 6, st.c2);
      px(3, -6, 3, 3, "#94a3b8"); px(5, -8, 2, 2, "#e2e8f0");
    } else if (style === "void") {
      // 16-bit pixel singularity
      px(-6, -5, 12, 11, out);
      px(-5, -4, 10, 9, st.c1);
      px(-8, 0, 16, 2, st.c2);
      px(-2, -2, 4, 4, st.c2); px(-1, -1, 2, 2, "#fff");
    } else if (style === "dragon") {
      // 16-bit scaled dragon egg
      px(-5, -6, 10, 13, out);
      px(-4, -5, 8, 11, st.c1);
      px(-2, -2, 4, 4, st.c2); px(0, -4, 2, 2, st.c2);
    } else if (style === "slime") {
      // 16-bit anime slime bomb
      px(-6, -5, 12, 11, out);
      px(-5, -4, 10, 9, st.c1);
      px(-3, -1, 2, 3, out); px(1, -1, 2, 3, out);
      px(-1, -4, 2, 2, st.c2);
    } else {
      // Beacon Core / Magma Orb (16-bit pixel sphere)
      px(-6, -5, 12, 11, out);
      px(-5, -4, 10, 9, st.c1);
      px(-4, -3, 3, 2, "rgba(255,255,255,0.22)");
      px(-2, -1, 4, 4, st.c2); px(-1, 0, 2, 2, "#fff");
    }
    if (style !== "void" && style !== "prism") {
      px(2, -7, 2, 2, "#fbbf24"); px(4, -9, 2, 2, "#fbbf24");
      px(5, -10, 2, 2, (Math.floor(now / 80) % 2 === 0) ? "#fde047" : "#ff4f6d");
    }
    c.restore();
  }

  function drawPixelHairOverlay(c, hairStyle, dir, hairCol) {
    if (!hairStyle || hairStyle === "none") return;
    const px = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
    const out = "#120f1a";
    c.save();
    c.imageSmoothingEnabled = false;
    if (hairStyle === "neko") { // Spiky Shonen
      px(-10, -32, 4, 6, out); px(-9, -31, 2, 4, hairCol);
      px(-2, -35, 4, 7, out); px(-1, -34, 2, 5, hairCol);
      px(6, -32, 4, 6, out); px(7, -31, 2, 4, hairCol);
    } else if (hairStyle === "headband") { // Twin-Tails
      for (const s of [-1, 1]) {
        px(s < 0 ? -16 : 10, -26, 6, 16, out);
        px(s < 0 ? -15 : 11, -25, 4, 14, hairCol);
      }
    } else if (hairStyle === "kitsune") { // Long Hime
      px(-13, -25, 4, 20, out); px(-12, -24, 2, 18, hairCol);
      px(9, -25, 4, 20, out); px(10, -24, 2, 18, hairCol);
    } else if (hairStyle === "horns") { // Wolf Cut
      px(-14, -22, 5, 10, out); px(-13, -21, 3, 8, hairCol);
      px(9, -22, 5, 10, out); px(10, -21, 3, 8, hairCol);
    } else if (hairStyle === "visor") { // High Ponytail
      px(5, -33, 9, 12, out); px(6, -32, 7, 10, hairCol);
    } else if (hairStyle === "wizard") { // Messy Fluff
      px(-11, -32, 22, 6, out); px(-10, -31, 20, 4, hairCol);
    } else if (hairStyle === "wings") { // Side Braid
      px(-13, -22, 5, 18, out); px(-12, -21, 3, 16, hairCol);
    } else if (hairStyle === "halo") { // Flame Mane
      px(-11, -33, 22, 7, out); px(-10, -32, 20, 5, "#ff7a3d");
      px(-4, -36, 8, 5, out); px(-3, -35, 6, 4, "#fde047");
    }
    c.restore();
  }

  function drawAnimeFighter(c, p, now, alphaOverride) {
    const look = resolveLook(p);
    const cid = look.ch.id;
    const cx = p.x * TILE;
    const stride = p.moving ? Math.sin(p.anim) : 0;
    const bob = p.moving ? Math.abs(Math.sin(p.anim)) * 2.5 : Math.sin(now / 380) * 0.8;
    const cy = p.y * TILE - bob;
    const sway = Math.sin(now / 180 + p.x) * 3;

    c.save();
    c.translate(cx, cy);
    if (alphaOverride != null) c.globalAlpha = alphaOverride;
    else if (p.cloakTimer > 0) c.globalAlpha = 0.42;

    // Ground shadow
    c.fillStyle = "rgba(0,0,0,0.45)";
    c.beginPath(); c.ellipse(0, 19.5 + bob, 12.5, 4.5, 0, 0, Math.PI * 2); c.fill();

    // Active ability auras
    if (p.petalTimer > 0) {
      c.strokeStyle = "#ff7eb6"; c.lineWidth = 2.4;
      c.beginPath(); c.arc(0, -2, 23, 0, Math.PI * 2); c.stroke();
    } else if (p.shield) {
      c.strokeStyle = "rgba(96,165,250,0.85)"; c.lineWidth = 2.4;
      c.beginPath(); c.arc(0, -2, 22, 0, Math.PI * 2); c.stroke();
    }
    if (p.overchargeTimer > 0) {
      c.strokeStyle = "#fde047"; c.lineWidth = 2; c.setLineDash([4, 4]);
      c.beginPath(); c.arc(0, -2, 21, now / 200, now / 200 + Math.PI * 2); c.stroke();
      c.setLineDash([]);
    }

    // 32-bit Shared Hero & Full Costume Sprite Sheet Renderer (Bomber: Idle, Walk, Crouch-place, Knockdown KO, Victory — no attacks)
    const cos = window.BeaconCosmetics?.getSprite?.(cid, p.cosmetics?.skin || (p.id === state.ctx?.me ? window.BeaconCosmetics?.getEquippedCostume?.(cid) : "default"));
    if (cos && cos.img?.complete && cos.img.naturalWidth > 0 && cos.frames?.[0]?.length) {
      const r0 = cos.frames[0];
      const isWinner = state.phase === "round_end" && state.winner && state.winner.id === p.id;
      let f;
      if (!p.alive) {
        // Blown up: airborne launch (Row 5[3]) transitioning to knockdown flat on back (Row 5[4])
        const hurtRow = cos.frames[5];
        if (hurtRow && hurtRow.length >= 5) {
          f = (p.koTimer || 0) > 0.85 ? hurtRow[3] : hurtRow[4];
        } else {
          f = r0[0];
        }
      } else if (isWinner && cos.frames[10]?.length) {
        // Victory pose on win (Row 10)
        const vRow = cos.frames[10];
        f = vRow[Math.floor(now / 320) % vRow.length];
      } else if ((p.placeTimer || 0) > 0 && cos.frames[4]?.length) {
        // Crouch briefly when placing a bomb (Row 4[0])
        f = cos.frames[4][0];
      } else if (p.moving && r0.length > 2) {
        const wFrames = cos.idleN && r0.length - cos.idleN >= 2 ? r0.slice(cos.idleN) : (r0.length >= 4 ? r0.slice(Math.max(1, r0.length - 3)) : r0);
        const seq = wFrames.length === 3 ? [0, 1, 2, 1] : wFrames.map((_, i) => i);
        f = wFrames[seq[Math.floor(p.anim * 1.3) % seq.length]] || r0[0];
      } else {
        f = r0[Math.floor(now / 180) % Math.max(1, Math.min(cos.idleN || 4, r0.length))];
      }
      if (f) {
        const [sx, sy, sw, sh, ax] = f;
        const baseH = r0[0][3] || sh;
        const th = Math.round(50 * (cos.scale || 1));
        const br = 1;
        const sc = th / baseH;
        const dw = sw * sc * (2 - br);
        const dh = sh * sc * br;
        const anchor = (ax != null ? ax : sw * 0.5) * sc * (2 - br);
        const flipLeft = p.dir === 3;
        c.save();
        if (flipLeft) c.scale(-1, 1);
        c.drawImage(cos.img, sx, sy, sw, sh, -anchor, 20 - dh, dw, dh);
        c.restore();
        c.restore();
        return;
      }
    }

    const row = CHAR_ROW[cid];
    if (PARTS.complete && PARTS.naturalWidth > 0 && row !== undefined) {
      const frame = p.dir ?? 2;
      const si = SKIN_IDX[p.cosmetics?.skin] ?? 0;
      const cosRow = row * 5 + si;
      const hi = HAIR_IDX[p.cosmetics?.hat];
      const hairRow = hi !== undefined ? (48 + hi) : (40 + row);
      c.save();
      c.imageSmoothingEnabled = false;
      c.drawImage(PARTS, frame * 64, cosRow * 64, 64, 64, -26, -34, 52, 52);
      c.drawImage(PARTS, frame * 64, hairRow * 64, 64, 64, -26, -34, 52, 52);
      c.restore();
      if (alphaOverride == null) {
        c.font = "bold 11px sans-serif";
        c.textAlign = "center";
        c.fillStyle = "rgba(10,12,20,0.78)";
        const tw = c.measureText(p.name).width + 8;
        drawRoundRect(c, -tw / 2, -41, tw, 14, 4);
        c.fill();
        c.fillStyle = p.skull ? "#d8b4fe" : "#fff";
        c.fillText(p.name, 0, -31);
        drawMeMarker(c, p, -43);
      }
      c.restore();
      return;
    }

    c.strokeStyle = "#0b0d17";
    c.lineWidth = 1.7;
    c.lineJoin = "round";

    // 1. Back gear, capes, weapons, & long hair layers
    if (cid === "sakura") {
      // Katana scabbard + tsuba + wrapped tsuka
      c.save(); c.rotate(-0.58);
      c.fillStyle = "#1e293b"; drawRoundRect(c, -2, -25, 3.6, 26, 1.5); c.fill(); c.stroke();
      c.fillStyle = "#fbbf24"; c.fillRect(-3.8, -17, 7.2, 2.2); c.strokeRect(-3.8, -17, 7.2, 2.2);
      c.fillStyle = "#be123c"; c.fillRect(-1.8, -24, 3.2, 7);
      c.restore();
      // Layered twin-tails with highlight
      for (const s of [-1, 1]) {
        c.fillStyle = look.hair;
        c.beginPath();
        c.moveTo(s * 7, -15);
        c.quadraticCurveTo(s * 18, -5 + s * sway, s * 14, 12);
        c.quadraticCurveTo(s * 9, 8, s * 6, 0);
        c.closePath(); c.fill(); c.stroke();
        c.strokeStyle = "rgba(255,255,255,0.28)"; c.lineWidth = 1.2;
        c.beginPath(); c.moveTo(s * 10, -11); c.quadraticCurveTo(s * 14, -2 + s * sway * 0.5, s * 12, 6); c.stroke();
        c.strokeStyle = "#0b0d17"; c.lineWidth = 1.7;
      }
    } else if (cid === "astrella") {
      // Starry inner-lined mage cloak + orbiting crystal orbs
      c.fillStyle = look.body;
      c.beginPath(); c.moveTo(-10, -5); c.quadraticCurveTo(-18, 6, -16 + sway * 0.5, 16); c.lineTo(16 + sway * 0.5, 16); c.quadraticCurveTo(18, 6, 10, -5); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = "#fde047"; c.lineWidth = 1.3;
      c.beginPath(); c.moveTo(-14 + sway * 0.5, 14); c.lineTo(14 + sway * 0.5, 14); c.stroke();
      c.strokeStyle = "#0b0d17"; c.lineWidth = 1.7;
      const ox = Math.cos(now / 300) * 16.5, oy = Math.sin(now / 300) * 5;
      for (const m of [1, -1]) {
        c.fillStyle = "#fde047";
        c.beginPath(); c.moveTo(m * ox, -7 + m * oy - 3.5); c.lineTo(m * ox + 3, -7 + m * oy); c.lineTo(m * ox, -7 + m * oy + 3.5); c.lineTo(m * ox - 3, -7 + m * oy); c.closePath(); c.fill(); c.stroke();
      }
    } else if (cid === "glacia") {
      // Flowing icy hair + crystal back-cape
      c.fillStyle = look.hair;
      c.beginPath(); c.moveTo(-9, -13); c.quadraticCurveTo(-15, 2, -13, 15); c.lineTo(0, 13); c.lineTo(13, 15); c.quadraticCurveTo(15, 2, 9, -13); c.closePath(); c.fill(); c.stroke();
    } else if (cid === "chrono") {
      // Ornate clockwork halo with tick marks
      c.strokeStyle = "#fbbf24"; c.lineWidth = 1.8;
      c.beginPath(); c.arc(0, -4, 15.5, 0, Math.PI * 2); c.stroke();
      c.beginPath(); c.arc(0, -4, 12.5, 0, Math.PI * 2); c.stroke();
      for (let a = 0; a < 12; a++) {
        const ang = (Math.PI * 2 * a) / 12;
        c.beginPath(); c.moveTo(Math.cos(ang) * 12.5, -4 + Math.sin(ang) * 12.5); c.lineTo(Math.cos(ang) * 15.5, -4 + Math.sin(ang) * 15.5); c.stroke();
      }
      c.beginPath(); c.moveTo(0, -4); c.lineTo(0, -13); c.moveTo(0, -4); c.lineTo(7, -1); c.stroke();
      c.strokeStyle = "#0b0d17"; c.lineWidth = 1.7;
    } else if (cid === "kuro") {
      // Twin tattered shinobi sash + kunai sheath
      c.fillStyle = "#dc2626";
      c.beginPath(); c.moveTo(-6, -2); c.quadraticCurveTo(-15 + sway, 4, -17 + sway, 10); c.lineTo(-10 + sway, 13); c.lineTo(-3, 5); c.closePath(); c.fill(); c.stroke();
    } else if (cid === "volt") {
      // Jet thruster fins + cyber twin-tails
      c.fillStyle = "#0f172a";
      drawRoundRect(c, -12, -3, 24, 9, 3); c.fill(); c.stroke();
      c.fillStyle = look.trim;
      for (const s of [-1, 1]) {
        c.beginPath(); c.moveTo(s * 7, -17); c.quadraticCurveTo(s * 16, -24, s * 17, -12); c.lineTo(s * 11, -9); c.closePath(); c.fill(); c.stroke();
      }
    } else {
      // Flowing scarf with fold line
      c.fillStyle = look.trim;
      c.beginPath(); c.moveTo(-6, -3); c.quadraticCurveTo(-15 + sway, 4, -12 + sway, 14); c.lineTo(-4, 9); c.closePath(); c.fill(); c.stroke();
    }

    // 2. Detailed legs + knee pads + cel-shaded boots
    for (const [lx, off] of [[-6.5, stride * 3], [1.5, -stride * 3]]) {
      c.fillStyle = cid === "sakura" || cid === "glacia" ? look.body : "#1e2438";
      drawRoundRect(c, lx, 8 + off, 5, 11, 2); c.fill(); c.stroke();
      // Boot & sole
      c.fillStyle = "#0f172a";
      drawRoundRect(c, lx - 0.5, 14 + off, 6, 5.5, 2); c.fill(); c.stroke();
      c.fillStyle = look.trim;
      c.fillRect(lx, 14.5 + off, 5, 1.5);
    }

    // 3. Detailed torso & outfit layers
    c.fillStyle = look.body;
    if (cid === "sakura") {
      c.beginPath(); c.moveTo(-9, -5); c.lineTo(9, -5); c.lineTo(12.5, 14); c.lineTo(-12.5, 14); c.closePath(); c.fill(); c.stroke();
      // Hakama pleats
      c.strokeStyle = "rgba(0,0,0,0.28)"; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(-4, 6); c.lineTo(-6, 13.5); c.moveTo(4, 6); c.lineTo(6, 13.5); c.stroke();
      c.strokeStyle = "#0b0d17"; c.lineWidth = 1.7;
      // Crossed kimono collar + obi bow
      c.fillStyle = "#fff"; c.beginPath(); c.moveTo(-5, -5); c.lineTo(0, 3); c.lineTo(5, -5); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = look.trim; c.fillRect(-10, 3, 20, 3.8); c.strokeRect(-10, 3, 20, 3.8);
    } else if (cid === "volt") {
      drawRoundRect(c, -9.5, -5, 19, 15, 4); c.fill(); c.stroke();
      c.fillStyle = look.trim;
      drawRoundRect(c, -14.5, -7, 6.5, 6, 2); c.fill(); c.stroke();
      drawRoundRect(c, 8, -7, 6.5, 6, 2); c.fill(); c.stroke();
      // Glowing chest core & energy lines
      c.fillStyle = "#e0f2fe"; c.beginPath(); c.moveTo(0, -3); c.lineTo(4, 1); c.lineTo(0, 5); c.lineTo(-4, 1); c.closePath(); c.fill(); c.stroke();
    } else if (cid === "ignis") {
      drawRoundRect(c, -10, -5, 20, 15, 4); c.fill(); c.stroke();
      c.fillStyle = "#ffe5d9"; c.beginPath(); c.moveTo(-4.5, -5); c.lineTo(0, 3); c.lineTo(4.5, -5); c.closePath(); c.fill();
      c.strokeStyle = "#ef4444"; c.lineWidth = 1.4;
      c.beginPath(); c.moveTo(-2, -3); c.lineTo(2, 1); c.stroke();
      c.strokeStyle = "#0b0d17"; c.lineWidth = 1.7;
      c.fillStyle = "#fbbf24"; c.fillRect(-10, 5, 20, 3.2); c.strokeRect(-10, 5, 20, 3.2);
    } else if (cid === "kuro") {
      drawRoundRect(c, -9, -5, 18, 15, 4); c.fill(); c.stroke();
      c.fillStyle = "#475569"; drawRoundRect(c, -7, -3, 14, 7, 2); c.fill(); c.stroke();
      c.strokeStyle = "#94a3b8"; c.lineWidth = 2.2;
      c.beginPath(); c.moveTo(-8, -4); c.lineTo(8, 9); c.stroke();
      c.strokeStyle = "#0b0d17"; c.lineWidth = 1.7;
    } else if (cid === "glacia") {
      c.beginPath(); c.moveTo(-9, -5); c.lineTo(9, -5); c.lineTo(13.5, 14); c.lineTo(7, 11); c.lineTo(0, 15); c.lineTo(-7, 11); c.lineTo(-13.5, 14); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = "#f8fafc"; drawRoundRect(c, -10.5, -6.5, 21, 5, 2.5); c.fill(); c.stroke();
      c.fillStyle = "#38bdf8"; c.beginPath(); c.arc(0, -1, 2.3, 0, Math.PI * 2); c.fill();
    } else if (cid === "chrono") {
      c.beginPath(); c.moveTo(-10, -7); c.lineTo(10, -7); c.lineTo(12.5, 13.5); c.lineTo(-12.5, 13.5); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = look.trim; c.fillRect(-2.5, -5, 5, 15);
      c.fillStyle = "#fbbf24"; c.fillRect(-5, 0, 2, 2); c.fillRect(3, 0, 2, 2); c.fillRect(-5, 5, 2, 2); c.fillRect(3, 5, 2, 2);
    } else {
      // Renji / Astrella layered jacket
      drawRoundRect(c, -9.5, -5, 19, 15, 5); c.fill(); c.stroke();
      c.fillStyle = "rgba(0,0,0,0.22)"; c.fillRect(-9, 5, 18, 4.5);
      c.fillStyle = look.trim; c.fillRect(-2.8, -4, 5.6, 10);
      c.fillStyle = "#fde047"; c.fillRect(-2.5, 5.5, 5, 3);
      c.fillStyle = "#e0f2fe"; c.beginPath(); c.arc(0, -1, 2.2, 0, Math.PI * 2); c.fill();
    }

    // 4. Detailed arms + wrapped cuffs / gauntlets
    for (const [ax, aoff] of [[-13, -stride * 2.5], [8.5, stride * 2.5]]) {
      c.fillStyle = cid === "ignis" ? "#f4c7b8" : look.body;
      drawRoundRect(c, ax, -4 + aoff, 4.5, 10, 2); c.fill(); c.stroke();
      c.fillStyle = cid === "ignis" ? "#f8fafc" : look.trim;
      c.fillRect(ax + 0.5, 2.5 + aoff, 3.5, 3.5);
    }

    // 5. Head + jawline + subtle anime blush
    c.fillStyle = "#ffe5d9";
    c.beginPath();
    c.arc(0, -13, 8.6, Math.PI, Math.PI * 2);
    c.lineTo(7.6, -9); c.lineTo(0, -4.3); c.lineTo(-7.6, -9);
    c.closePath(); c.fill(); c.stroke();
    c.fillStyle = "rgba(244,63,94,0.18)";
    c.fillRect(-6, -9.5, 2.5, 1.4); c.fillRect(3.5, -9.5, 2.5, 1.4);

    // 6. Distinct hairstyles (character default or equipped hairstyle cosmetic)
    const hairStyle = (p.cosmetics?.hat && p.cosmetics.hat !== "none") ? p.cosmetics.hat : cid;
    c.fillStyle = look.hair;
    c.strokeStyle = "#0b0d17";
    c.lineWidth = 1.7;
    if (hairStyle === "kuro") {
      c.beginPath(); c.arc(0, -13.5, 9.3, Math.PI * 0.85, Math.PI * 2.15); c.lineTo(8, -11); c.lineTo(-8, -11); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = "#1e293b";
      c.beginPath(); c.moveTo(-7.6, -10); c.lineTo(7.6, -10); c.lineTo(0, -4.3); c.closePath(); c.fill(); c.stroke();
    } else if (hairStyle === "ignis" || hairStyle === "halo") {
      // Flame Mane
      c.beginPath();
      c.moveTo(-9, -12); c.lineTo(-12, -21); c.lineTo(-5.5, -19); c.lineTo(-2, -27);
      c.lineTo(3, -19); c.lineTo(10, -25); c.lineTo(8, -16); c.lineTo(10, -12);
      c.lineTo(4, -14); c.lineTo(0, -9.5); c.lineTo(-4, -14);
      c.closePath(); c.fill(); c.stroke();
    } else if (hairStyle === "renji" || hairStyle === "neko") {
      // Spiky Shonen
      c.beginPath();
      c.moveTo(-9, -12); c.lineTo(-11, -19.5); c.lineTo(-4.5, -17); c.lineTo(0, -25);
      c.lineTo(4.5, -17); c.lineTo(11, -20.5); c.lineTo(9, -12);
      c.lineTo(4, -14); c.lineTo(0, -9.5); c.lineTo(-4, -14);
      c.closePath(); c.fill(); c.stroke();
    } else if (hairStyle === "sakura" || hairStyle === "headband") {
      // Twin-Tails
      for (const s of [-1, 1]) {
        c.beginPath(); c.moveTo(s * 7, -16); c.quadraticCurveTo(s * 17, -10, s * 14, 4); c.quadraticCurveTo(s * 9, 0, s * 6, -8); c.closePath(); c.fill(); c.stroke();
      }
      c.beginPath(); c.arc(0, -15, 9.2, Math.PI * 0.9, Math.PI * 2.1); c.lineTo(9, -10); c.lineTo(3, -13.5); c.lineTo(0, -9.5); c.lineTo(-3, -13.5); c.lineTo(-9, -10); c.closePath(); c.fill(); c.stroke();
    } else if (hairStyle === "astrella" || hairStyle === "kitsune") {
      // Long Hime Cut
      c.beginPath(); c.moveTo(-9.5, -15); c.lineTo(-10.5, -2); c.lineTo(-6.5, -4); c.lineTo(-5, -11); c.lineTo(0, -10); c.lineTo(5, -11); c.lineTo(6.5, -4); c.lineTo(10.5, -2); c.lineTo(9.5, -15); c.arc(0, -15, 9.5, 0, Math.PI, true); c.closePath(); c.fill(); c.stroke();
    } else if (hairStyle === "horns") {
      // Wolf Cut (layered mullet spikes)
      c.beginPath(); c.moveTo(-10, -12); c.lineTo(-12, -5); c.lineTo(-7, -9); c.lineTo(-9, -18); c.lineTo(-3, -21); c.lineTo(3, -21); c.lineTo(9, -18); c.lineTo(7, -9); c.lineTo(12, -5); c.lineTo(10, -12); c.lineTo(4, -13); c.lineTo(0, -9); c.lineTo(-4, -13); c.closePath(); c.fill(); c.stroke();
    } else if (hairStyle === "visor") {
      // High Ponytail
      c.beginPath(); c.moveTo(2, -20); c.quadraticCurveTo(13, -24, 14, -10); c.quadraticCurveTo(9, -12, 4, -16); c.closePath(); c.fill(); c.stroke();
      c.beginPath(); c.arc(0, -15, 9.2, Math.PI * 0.92, Math.PI * 2.08); c.lineTo(8, -11); c.lineTo(0, -13.5); c.lineTo(-8, -11); c.closePath(); c.fill(); c.stroke();
    } else if (hairStyle === "wizard") {
      // Messy Fluff
      c.beginPath(); c.arc(-5, -17, 5, 0, Math.PI * 2); c.arc(0, -19, 5.5, 0, Math.PI * 2); c.arc(5, -17, 5, 0, Math.PI * 2); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(-9, -12); c.lineTo(-4, -14); c.lineTo(0, -9.5); c.lineTo(4, -14); c.lineTo(9, -12); c.lineTo(8, -16); c.lineTo(-8, -16); c.closePath(); c.fill();
    } else if (hairStyle === "wings") {
      // Side Braid
      c.beginPath(); c.arc(-9, -8, 2.5, 0, Math.PI * 2); c.arc(-9.5, -4, 2.5, 0, Math.PI * 2); c.arc(-9, 0, 2.3, 0, Math.PI * 2); c.fill(); c.stroke();
      c.beginPath(); c.arc(0, -15, 9.2, Math.PI * 0.9, Math.PI * 2.1); c.lineTo(9, -11); c.lineTo(2, -14); c.lineTo(-6, -10); c.closePath(); c.fill(); c.stroke();
    } else if (hairStyle === "chrono") {
      c.fillStyle = look.body;
      c.beginPath(); c.arc(0, -14, 10.2, Math.PI * 0.88, Math.PI * 2.12); c.lineTo(9, -9); c.lineTo(-9, -9); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = look.hair;
      c.beginPath(); c.moveTo(-7, -14); c.lineTo(6, -14); c.lineTo(0, -8.5); c.closePath(); c.fill();
    } else {
      c.beginPath();
      c.arc(0, -15, 9.3, Math.PI * 0.9, Math.PI * 2.1);
      c.lineTo(10, -10); c.lineTo(4.5, -14); c.lineTo(0, -9); c.lineTo(-4.5, -14); c.lineTo(-10, -10);
      c.closePath(); c.fill(); c.stroke();
    }

    // 7. High-detail anime eyes (sclera + lash line + iris + catchlights)
    if (p.dir !== 0) {
      const ex = p.dir === 1 ? 1.8 : p.dir === 3 ? -1.8 : 0;
      if (cid === "volt") {
        c.fillStyle = "#38bdf8"; drawRoundRect(c, -6.2 + ex, -13.2, 12.4, 3.6, 1.5); c.fill(); c.stroke();
        c.fillStyle = "#fff"; c.fillRect(-4 + ex, -12.3, 4, 1);
      } else {
        for (const side of [-1, 1]) {
          if (cid === "chrono" && side === 1) {
            c.fillStyle = "#34d399"; c.beginPath(); c.arc(3.2 + ex, -11.2, 2.7, 0, Math.PI * 2); c.fill(); c.stroke();
            c.fillStyle = "#fff"; c.fillRect(2.4 + ex, -12.2, 1.2, 1.2);
            continue;
          }
          const eyeX = (side < 0 ? -4.8 : 1.8) + ex;
          c.fillStyle = "#fff"; c.fillRect(eyeX, -12.8, 3.2, 3.4);
          c.fillStyle = look.eyes; c.fillRect(eyeX + 0.5, -12.4, 2.2, 2.6);
          c.fillStyle = "#0f172a"; c.fillRect(eyeX + 0.9, -11.7, 1.4, 1.4);
          c.fillStyle = "#fff"; c.fillRect(eyeX + 0.4, -12.6, 1.1, 1.1);
          c.fillStyle = "#0f172a"; c.fillRect(eyeX - 0.3, -13.3, 3.8, 0.9);
        }
      }
    }

    // Name tag
    if (alphaOverride == null) {
      c.font = "bold 11px sans-serif";
      c.textAlign = "center";
      c.fillStyle = "rgba(10,12,20,0.75)";
      const tw = c.measureText(p.name).width + 8;
      drawRoundRect(c, -tw / 2, -41, tw, 14, 4);
      c.fill();
      c.fillStyle = p.skull ? "#d8b4fe" : "#fff";
      c.fillText(p.name, 0, -31);
      drawMeMarker(c, p, -43);
    }
    c.restore();
  }

  function renderCanvas(now) {
    const canvas = state.canvas;
    if (!canvas) return;
    const c = canvas.getContext("2d");
    const dt = Math.min(0.05, (now - (state.lastFrame || now)) / 1000);
    state.lastFrame = now;

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx; pt.y += pt.vy; pt.vx *= 0.92; pt.vy *= 0.92;
      pt.life -= dt;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.callouts.length - 1; i >= 0; i--) {
      const co = state.callouts[i];
      co.y -= 28 * dt; co.life -= dt;
      if (co.life <= 0) state.callouts.splice(i, 1);
    }
    for (let i = state.afterimages.length - 1; i >= 0; i--) {
      state.afterimages[i].life -= dt;
      if (state.afterimages[i].life <= 0) state.afterimages.splice(i, 1);
    }

    const m = activeMap();
    const tsImg = m.tileSet ? STAGE_TILES[m.tileSet] : null;
    const hasTiles = !!(tsImg && tsImg.complete && tsImg.naturalWidth >= 384);
    c.fillStyle = "#0e111d";
    c.fillRect(0, 0, W, H);
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const px = x * TILE, py = y * TILE;
        const cell = state.grid[y]?.[x] ?? 0;
        if (hasTiles) {
          // 2x2 192x192 tileset: TL=Floor, TR=Wall, BL=Crate, BR=Hazard
          const isHazardTile = (m.id === "magma" || m.id === "cyber" || m.id === "sky" || m.id === "void" || m.id === "factory") && (x === Math.floor(COLS / 2) && y === Math.floor(ROWS / 2));
          if (cell === 1 || cell === 3) {
            c.drawImage(tsImg, 192, 0, 192, 192, px, py, TILE, TILE);
          } else if (cell === 2) {
            c.drawImage(tsImg, 0, 192, 192, 192, px, py, TILE, TILE);
          } else if (isHazardTile) {
            c.drawImage(tsImg, 192, 192, 192, 192, px, py, TILE, TILE);
          } else {
            c.drawImage(tsImg, 0, 0, 192, 192, px, py, TILE, TILE);
          }
          continue;
        }
        c.fillStyle = (x + y) % 2 === 0 ? m.f1 : m.f2;
        c.fillRect(px, py, TILE, TILE);
        // 16-bit themed floor details per map
        if (m.id === "dojo") {
          c.fillStyle = "rgba(95,212,255,0.06)";
          c.fillRect(px + 2, py + 2, TILE - 4, 2);
          c.fillRect(px + 2, py + TILE - 4, TILE - 4, 2);
        } else if (m.id === "magma") {
          if ((x * 3 + y) % 4 === 0) {
            c.fillStyle = "rgba(255,85,0,0.22)";
            c.fillRect(px + 6, py + 28, 14, 3);
            c.fillRect(px + 18, py + 14, 3, 14);
            c.fillStyle = "rgba(253,224,71,0.25)";
            c.fillRect(px + 10, py + 28, 6, 2);
          }
        } else if (m.id === "frost") {
          c.fillStyle = "rgba(224,242,254,0.1)";
          c.fillRect(px + 6, py + 6, 10, 2);
          c.fillRect(px + 26, py + 32, 8, 2);
        } else if (m.id === "cyber") {
          c.fillStyle = "rgba(56,189,248,0.12)";
          c.fillRect(px, py + 21, TILE, 2);
          c.fillRect(px + 21, py, 2, TILE);
          if ((x + y) % 3 === 0) { c.fillStyle = "rgba(244,63,94,0.25)"; c.fillRect(px + 19, py + 19, 6, 6); }
        } else if (m.id === "shrine") {
          c.fillStyle = "rgba(34,197,94,0.1)";
          c.fillRect(px + 4, py + 4, 6, 4);
          if ((x * 2 + y) % 3 === 0) {
            c.fillStyle = "rgba(255,126,182,0.35)";
            c.fillRect(px + 28, py + 14, 4, 4);
            c.fillRect(px + 12, py + 32, 3, 3);
          }
        } else if (m.id === "thunder") {
          if ((x + y) % 2 === 0) {
            c.fillStyle = "rgba(250,204,21,0.08)";
            c.fillRect(px + 8, py + 8, TILE - 16, TILE - 16);
          }
        } else if (m.id === "ruins") {
          c.fillStyle = "rgba(16,185,129,0.12)";
          c.fillRect(px + 2, py + 2, 8, 3); c.fillRect(px + 30, py + 36, 10, 4);
        } else if (m.id === "sky") {
          c.fillStyle = "rgba(255,255,255,0.1)";
          c.fillRect(px + 4, py + 4, TILE - 8, 2);
        } else if (m.id === "factory") {
          c.fillStyle = "rgba(255,255,255,0.07)";
          for (let gx = 6; gx < TILE - 4; gx += 8) c.fillRect(px + gx, py + 4, 2, TILE - 8);
        } else if (m.id === "void") {
          if ((x * 5 + y * 3) % 4 === 0) {
            c.fillStyle = "rgba(192,132,252,0.38)";
            c.fillRect(px + 12, py + 16, 2, 2);
            c.fillStyle = "rgba(255,255,255,0.45)";
            c.fillRect(px + 30, py + 28, 2, 2);
          }
        }

        if (cell === 1 || cell === 3) {
          c.fillStyle = "rgba(0,0,0,0.38)";
          c.fillRect(px + 3, py + TILE - 4, TILE - 4, 6);
          c.fillStyle = cell === 3 ? "#475569" : m.wall;
          c.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
          c.fillStyle = cell === 3 ? "#64748b" : m.wallTop;
          c.fillRect(px + 4, py + 4, TILE - 8, TILE - 14);
          c.strokeStyle = "#0b0d17"; c.lineWidth = 2;
          c.strokeRect(px + 2, py + 2, TILE - 4, TILE - 4);
          if (cell === 1) {
            c.fillStyle = "rgba(255,255,255,0.16)";
            c.fillRect(px + 6, py + 5, TILE - 12, 2);
            if (m.id === "factory") {
              c.fillStyle = "#fbbf24";
              c.fillRect(px + 6, py + TILE - 9, 8, 4);
              c.fillRect(px + 22, py + TILE - 9, 8, 4);
            } else if (x > 0 && y > 0 && x < COLS - 1 && y < ROWS - 1) {
              c.fillStyle = m.crateTop;
              c.fillRect(px + 18, py + 12, 8, 8);
              c.fillStyle = "rgba(255,255,255,0.45)";
              c.fillRect(px + 20, py + 14, 4, 4);
            }
          }
        } else if (cell === 2) {
          c.fillStyle = "rgba(0,0,0,0.3)";
          c.fillRect(px + 4, py + TILE - 4, TILE - 6, 4);
          c.fillStyle = m.crate;
          c.fillRect(px + 4, py + 4, TILE - 8, TILE - 8);
          c.fillStyle = m.crateTop;
          c.fillRect(px + 7, py + 6, TILE - 14, TILE - 14);
          c.fillStyle = m.crate;
          c.fillRect(px + 10, py + 10, TILE - 20, 3);
          c.fillRect(px + 10, py + 24, TILE - 20, 3);
          c.strokeStyle = "#120f1a"; c.lineWidth = 2;
          c.strokeRect(px + 4, py + 4, TILE - 8, TILE - 8);
          c.fillStyle = "rgba(255,255,255,0.32)";
          c.fillRect(px + 8, py + 7, 10, 2);
        }
      }
    }

    // Draw map hazards
    for (const h of state.hazards) {
      if (h.kind === "geyser") {
        const cx = (h.x + 0.5) * TILE, cy = (h.y + 0.5) * TILE;
        c.save();
        c.strokeStyle = h.state === "warn" ? "#ff5500" : "rgba(255,85,0,0.4)";
        c.lineWidth = h.state === "warn" ? 3.5 : 2;
        c.beginPath(); c.arc(cx, cy, 16, 0, Math.PI * 2); c.stroke();
        if (h.state === "warn") {
          c.fillStyle = "rgba(255,85,0,0.35)";
          c.beginPath(); c.arc(cx, cy, 14, 0, Math.PI * 2); c.fill();
        }
        c.restore();
      } else if (h.kind === "laser_warn") {
        c.save();
        c.fillStyle = "rgba(244,63,94,0.28)";
        c.fillRect(TILE, h.y * TILE + 8, W - TILE * 2, TILE - 16);
        c.restore();
      } else if (h.kind === "bolt") {
        const cx = (h.x + 0.5) * TILE, cy = (h.y + 0.5) * TILE;
        c.save();
        c.strokeStyle = "#fde047"; c.lineWidth = 3;
        c.beginPath(); c.arc(cx, cy, 18, 0, Math.PI * 2); c.stroke();
        c.restore();
      } else if (h.kind === "conveyor") {
        const cx = (h.x + 0.5) * TILE, cy = (h.y + 0.5) * TILE;
        c.save();
        c.fillStyle = "rgba(251,191,36,0.45)";
        c.font = "bold 20px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
        c.fillText(h.dx > 0 ? "▶" : "◀", cx, cy);
        c.restore();
      } else if (h.kind === "portal") {
        const cx = (h.x + 0.5) * TILE, cy = (h.y + 0.5) * TILE;
        c.save();
        c.strokeStyle = "#c084fc"; c.lineWidth = 3;
        c.beginPath(); c.arc(cx, cy, 15 + Math.sin(now / 180) * 2, 0, Math.PI * 2); c.stroke();
        c.fillStyle = "rgba(192,132,252,0.28)";
        c.beginPath(); c.arc(cx, cy, 12, 0, Math.PI * 2); c.fill();
        c.restore();
      }
    }

    for (const it of state.items) {
      const info = POWERUPS[it.kind] || POWERUPS.fire;
      const cx = (it.x + 0.5) * TILE;
      const cy = (it.y + 0.5) * TILE + Math.sin(now / 220 + (it.bob || 0)) * 3;
      c.save();
      const art = puImg(it.kind);
      if (art) {
        const sc = Math.min(34 / art.naturalWidth, 32 / art.naturalHeight);
        c.drawImage(art, cx - art.naturalWidth * sc / 2, cy - art.naturalHeight * sc / 2, art.naturalWidth * sc, art.naturalHeight * sc);
        c.restore();
        continue;
      }
      c.fillStyle = info.color; c.strokeStyle = "#0f1220"; c.lineWidth = 2.5;
      drawRoundRect(c, cx - 16, cy - 16, 32, 32, 9); c.fill(); c.stroke();
      c.fillStyle = "rgba(255,255,255,0.35)";
      drawRoundRect(c, cx - 12, cy - 13, 24, 9, 5); c.fill();
      c.font = "18px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText(info.icon, cx, cy + 1);
      c.restore();
    }

    for (const f of state.flames) {
      const px = f.x * TILE, py = f.y * TILE;
      const cx = px + TILE / 2, cy = py + TILE / 2;
      const t = Math.max(0, f.life / (f.max || 0.48));
      const pad = 4 + (1 - Math.sin(t * Math.PI)) * 6;
      const fimg = f.style ? bombImg(f.style) : null;
      if (fimg) {
        const n = BOMB_FRAMES[f.style][1];
        const fr = Math.min(n - 1, Math.floor((1 - t) * n));
        c.save();
        c.imageSmoothingEnabled = false;
        c.globalAlpha = Math.min(1, t * 2.5);
        c.drawImage(fimg, fr * 80, 80, 80, 80, cx - 30, cy - 30, 60, 60);
        c.restore();
        continue;
      }
      c.save();
      c.globalAlpha = Math.min(1, t * 1.5);
      c.fillStyle = f.color || "#ff6b3d";
      drawRoundRect(c, px + pad, py + pad, TILE - pad * 2, TILE - pad * 2, 10); c.fill();
      c.fillStyle = "#fef08a";
      drawRoundRect(c, px + pad + 6, py + pad + 6, TILE - (pad + 6) * 2, TILE - (pad + 6) * 2, 6); c.fill();
      c.fillStyle = "#fff";
      c.beginPath(); c.arc(cx, cy, 4, 0, Math.PI * 2); c.fill();
      c.restore();
    }

    for (const b of state.bombs) {
      const cx = b.x * TILE;
      const arc = b.flying ? Math.sin(b.flyT * Math.PI) * 34 : 0;
      const cy = b.y * TILE - arc;
      const pulse = 1 + Math.sin(now / (b.fuse < 0.8 ? 45 : 120)) * 0.09;
      c.save();
      c.translate(cx, cy);
      c.scale(pulse, pulse);
      c.fillStyle = "rgba(0,0,0,0.4)";
      c.beginPath(); c.ellipse(0, 15 + arc * 0.4, 15, 6, 0, 0, Math.PI * 2); c.fill();
      drawBombSprite(c, b.style, now, b.overcharged, b.fuse);
      c.restore();
    }

    for (const ai of state.afterimages) {
      c.save();
      c.globalAlpha = Math.max(0, ai.life / 0.35) * 0.45;
      c.fillStyle = ai.color;
      c.beginPath(); c.arc(ai.x * TILE, ai.y * TILE, 14, 0, Math.PI * 2); c.fill();
      c.restore();
    }

    const koDt = Math.min(0.05, Math.max(0.001, (now - (renderCanvas._koLast || now)) / 1000));
    renderCanvas._koLast = now;
    for (const p of state.players) {
      if (!p.alive) {
        if ((p.koTimer || 0) > 0) {
          p.koTimer = Math.max(0, p.koTimer - koDt);
          drawAnimeFighter(c, p, now, Math.min(1, p.koTimer * 1.3));
        }
        continue;
      }
      if (p.invuln > 0 && Math.floor(now / 90) % 2 === 0) continue;
      drawAnimeFighter(c, p, now);
    }

    for (const pt of state.particles) {
      c.save();
      c.globalAlpha = Math.max(0, pt.life / pt.max);
      c.fillStyle = pt.color;
      c.beginPath(); c.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2); c.fill();
      c.restore();
    }

    for (const co of state.callouts) {
      c.save();
      c.globalAlpha = Math.max(0, co.life / co.max);
      c.font = "900 15px sans-serif"; c.textAlign = "center";
      c.lineWidth = 4; c.strokeStyle = "#0b0d17";
      c.strokeText(co.text, co.x, co.y);
      c.fillStyle = co.color;
      c.fillText(co.text, co.x, co.y);
      c.restore();
    }

    if (state.phase === "playing") {
      c.save();
      c.fillStyle = "rgba(10,12,20,0.8)";
      drawRoundRect(c, 10, 8, W - 20, 30, 8); c.fill();
      c.font = "bold 13px sans-serif"; c.textAlign = "left"; c.textBaseline = "middle";
      const secs = Math.ceil(state.roundTime);
      c.fillStyle = secs <= 35 ? "#ff4f6d" : "#5fd4ff";
      c.fillText(secs <= 35 ? `⚠ SUDDEN DEATH ${secs}s` : `⏱ ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`, 22, 23);
      const meP = state.players.find((p) => p.id === state.ctx?.me);
      if (meP) {
        const ch = CHARACTERS.find((x) => x.id === (meP.cosmetics?.charId || "renji")) || CHARACTERS[0];
        const cdTxt = meP.abilityCd > 0 ? `${Math.ceil(meP.abilityCd)}s` : "READY";
        c.fillStyle = meP.abilityCd > 0 ? "#cbd5e1" : ch.color;
        c.textAlign = "center";
        const parts = [["fire", meP.flame], ["bomb", meP.maxBombs], ["speed", meP.speed]];
        for (const [k2, on] of [["kick", meP.kick], ["glove", meP.glove], ["remote", meP.remote], ["line", meP.line], ["pierce", meP.pierce], ["shield", meP.shield], ["skull", meP.skull]]) if (on) parts.push([k2, POWERUPS[k2]?.key ? `[${POWERUPS[k2].key}]` : ""]);
        let hx = W / 2 - parts.length * 21;
        c.font = "bold 13px sans-serif"; c.textAlign = "left";
        for (const [k2, v] of parts) {
          const art = puImg(k2);
          if (!art) { c.fillStyle = "#fff"; c.fillText(POWERUPS[k2]?.icon || "?", hx, 23); hx += 18; }
          if (art) c.drawImage(art, hx, 11, 22 * art.naturalWidth / art.naturalHeight > 36 ? 36 : 22 * art.naturalWidth / art.naturalHeight, 22);
          if (art) hx += 26;
          if (v !== "") { c.fillStyle = "#e2e8f0"; c.fillText(String(v), hx, 23); hx += 18; } else hx += 6;
        }
        c.fillStyle = meP.abilityCd > 0 ? "#cbd5e1" : ch.color;
        c.fillText(`|  [C] ${ch.ability}: ${cdTxt}`, hx + 4, 23);
        c.textAlign = "center";
      }
      c.textAlign = "right"; c.fillStyle = "#ffd24c";
      c.fillText(`Alive: ${state.players.filter((p) => p.alive).length}/${state.players.length}`, W - 22, 23);
      c.restore();

      if (state.introTimer > 0) {
        c.save();
        c.fillStyle = "rgba(8, 10, 18, 0.82)";
        c.fillRect(0, 0, W, H);
        // Diagonal anime speed stripes
        c.fillStyle = "rgba(124, 92, 255, 0.14)";
        c.fillRect(0, H * 0.22, W, H * 0.56);
        const count = Math.max(1, state.players.length);
        const cardW = Math.min(200, (W - 60) / count - 12);
        const totalW = count * cardW + (count - 1) * 12;
        const startX = (W - totalW) / 2;
        state.players.forEach((p, idx) => {
          const cid = p.cosmetics?.charId || "renji";
          const ch = CHARACTERS.find((x) => x.id === cid) || CHARACTERS[0];
          const px = startX + idx * (cardW + 12);
          const py = H * 0.25;
          const ph = H * 0.5;
          c.fillStyle = "rgba(18, 22, 38, 0.92)";
          drawRoundRect(c, px, py, cardW, ph, 12); c.fill();
          c.strokeStyle = ch.color; c.lineWidth = 2.5;
          drawRoundRect(c, px, py, cardW, ph, 12); c.stroke();
          const pImg = PORTRAITS[cid];
          if (pImg && pImg.complete && pImg.naturalWidth > 0) {
            const sz = Math.min(cardW - 14, ph - 66);
            c.drawImage(pImg, px + (cardW - sz) / 2, py + 10, sz, sz);
          }
          c.font = "bold 14px sans-serif"; c.textAlign = "center"; c.fillStyle = "#fff";
          c.fillText(p.name, px + cardW / 2, py + ph - 34);
          c.font = "bold 11px sans-serif"; c.fillStyle = ch.color;
          c.fillText(`${ch.name} · ${ch.title}`, px + cardW / 2, py + ph - 16);
        });
        c.font = "900 30px sans-serif"; c.textAlign = "center";
        c.lineWidth = 6; c.strokeStyle = "#0b0d17";
        const mapTxt = `${activeMap().icon} ${activeMap().name.toUpperCase()}`;
        c.strokeText(mapTxt, W / 2, H * 0.13);
        c.fillStyle = "#5fd4ff";
        c.fillText(mapTxt, W / 2, H * 0.13);
        const cdTxt = state.introTimer > 2.4 ? "3" : state.introTimer > 1.4 ? "2" : state.introTimer > 0.55 ? "1" : "GO!";
        c.font = "italic 900 72px sans-serif";
        c.lineWidth = 9; c.strokeStyle = "#07090f";
        c.strokeText(cdTxt, W / 2, H * 0.88);
        c.fillStyle = cdTxt === "GO!" ? "#fde047" : "#ffffff";
        c.fillText(cdTxt, W / 2, H * 0.88);
        c.restore();
      }
    }
  }

  function buildRoster() {
    const ctx = state.ctx;
    const list = [];
    const seen = new Set();
    const add = (username, cosmetics, isBot = false) => {
      if (!username || seen.has(username)) return;
      seen.add(username);
      const prof = isBot ? null : ctx.profileOf?.(username);
      list.push({ username, name: isBot ? username : (prof?.name || username), isBot, cosmetics });
    };
    if (ctx.isHost) {
      if (state.hostPlaying) add(ctx.me, equippedCosmetics(state.save), false);
    } else if (state.hostPlaying && ctx.host) {
      add(ctx.host, state.joinedUsers.get(ctx.host) || { charId: "renji", skin: "default", hat: "none", bomb: "beacon" }, false);
    }
    for (const [u, cos] of state.joinedUsers.entries()) {
      if (u === ctx.host && !state.hostPlaying) continue;
      add(u, cos, false);
    }
    for (let i = 1; i <= state.bots && list.length < SPAWNS.length; i++) {
      add(`Bot-${i}`, { charId: CHARACTERS[i % CHARACTERS.length].id, skin: "default", hat: HATS[i % HATS.length].id, bomb: BOMBS[i % BOMBS.length].id }, true);
    }
    return list;
  }

  function broadcastLobby() {
    if (!state.ctx?.isHost) return;
    const picks = {};
    if (state.hostPlaying && state.ctx.host) picks[state.ctx.host] = equippedCosmetics(state.save);
    for (const [u, cos] of state.joinedUsers.entries()) picks[u] = cos;
    state.ctx.sendApp({
      app: "bomber",
      action: "lobby-sync",
      host: state.ctx.host,
      joined: [...state.joinedUsers.keys()],
      picks,
      ready: [...state.readyUsers],
      spectators: [...state.spectators],
      hostPlaying: state.hostPlaying,
      screen: state.screen,
      playMode: state.playMode,
    });
  }

  function startMatch() {
    if (!state.ctx?.isHost) return;
    state.readyUsers.clear();
    resetArena(buildRoster());
    state.phase = "playing";
    window.BeaconSfx?.play("start");
    window.BeaconSfx?.startBgm("bomber");
    state.ctx.sendApp({ app: "bomber", action: "start", host: state.ctx.host, snapshot: packSnapshot() });
    renderOverlay();
  }

  function packSnapshot(isPeriodic = false) {
    return {
      isPeriodic,
      phase: state.phase,
      winner: state.winner,
      mapId: state.mapId,
      hazards: state.hazards,
      roundTime: state.roundTime,
      introTimer: state.introTimer,
      grid: state.grid,
      players: state.players,
      bombs: state.bombs,
      items: state.items,
      flames: state.flames,
    };
  }

  function applySnapshot(s) {
    if (!s) return;
    const prevPhase = state.phase;
    state.phase = s.phase || state.phase;
    if (s.winner !== undefined) state.winner = s.winner;
    if (s.mapId) state.mapId = s.mapId;
    if (s.hazards) state.hazards = s.hazards;
    state.roundTime = s.roundTime ?? state.roundTime;
    if (s.introTimer !== undefined) state.introTimer = s.introTimer;
    if (s.grid) state.grid = s.grid;
    if (s.players) {
      if (s.isPeriodic && state.players.length && state.phase === "playing") {
        const nextPlayers = [];
        for (const sp of s.players) {
          const lp = state.players.find((x) => x.id === sp.id);
          if (!lp) {
            nextPlayers.push(sp);
            continue;
          }
          const dist = Math.hypot(sp.x - lp.x, sp.y - lp.y);
          if (dist > 1.5) {
            lp.x = sp.x;
            lp.y = sp.y;
          } else if (dist > 0.15) {
            lp.x += (sp.x - lp.x) * 0.35;
            lp.y += (sp.y - lp.y) * 0.35;
          }
          lp.alive = sp.alive;
          lp.kos = sp.kos;
          lp.dir = sp.dir;
          lp.maxBombs = sp.maxBombs;
          lp.range = sp.range;
          lp.speed = sp.speed;
          lp.shield = sp.shield;
          lp.kick = sp.kick;
          lp.pierce = sp.pierce;
          lp.remote = sp.remote;
          lp.lineBomb = sp.lineBomb;
          lp.abilityCd = sp.abilityCd;
          lp.invuln = sp.invuln;
          nextPlayers.push(lp);
        }
        state.players = nextPlayers;
      } else {
        state.players = s.players;
      }
    }
    if (s.bombs) state.bombs = s.bombs;
    if (s.items) state.items = s.items;
    if (s.flames) state.flames = s.flames;
    if (prevPhase !== state.phase) {
      if (state.phase === "round_end") {
        window.BeaconSfx?.stopBgm();
        window.BeaconSfx?.play(state.winner && state.winner.id === state.ctx?.me ? "win" : "lose");
        awardMatchBeacons();
      }
      renderOverlay();
    }
  }

  // One shared shop (cosmetics.js) for every game; the old per-game shop is only a fallback.
  function openSharedShop() {
    if (window.BeaconCosmetics?.openShop) {
      window.BeaconCosmetics.openShop({ hero: state.save.charId }, () => {
        state.save = loadSave();
        const btn = state.box?.querySelector("#bomber-beacons");
        if (btn) btn.textContent = `✦ ${state.save.beacons}`;
        renderOverlay();
      });
    } else { state.shopOpen = true; renderOverlay(); }
  }

  function syncNextMatchBtn() {
    const btn = state.box?.querySelector("#bomber-next-match");
    if (!btn || !state.ctx) return;
    const me = state.ctx.me;
    const inMatch = state.players.some((p) => p.id === me);
    const show = state.phase === "playing" && !inMatch;
    btn.classList.toggle("hidden", !show);
    if (!show) return;
    const queued = state.ctx.isHost ? state.hostPlaying : state.joinedUsers.has(me);
    btn.textContent = queued ? "✓ Queued for Next Match" : "🎟️ Join Next Match";
    btn.classList.toggle("primary", !queued);
    btn.classList.toggle("ghost", queued);
  }

  function renderOverlay() {
    syncNextMatchBtn();
    const ov = state.box?.querySelector("#bomber-overlay");
    if (!ov) return;
    ov.classList.toggle("menu-bg-bomber", state.phase === "lobby" && !state.shopOpen && !state.lbOpen);
    const ctx = state.ctx;
    if (state.lbOpen) {
      ov.classList.remove("hidden");
      const board = getServerLeaderboard(ctx.server || "local");
      const rows = Object.entries(board)
        .map(([u, r]) => ({ user: u, ...r }))
        .sort((a, b) => (b.wins - a.wins) || (b.kos - a.kos) || (b.beacons - a.beacons));
      ov.innerHTML = `<div class="bomber-card">
        <div class="bomber-card-head"><b>🏆 Server Leaderboard</b><span class="bomber-beacons">✦ ${state.save.beacons} Beacons</span><button type="button" class="ghost" id="bomber-lb-close">Back</button></div>
        ${rows.length ? `<div class="bomber-lb-list">${rows.map((r, i) => `
          <div class="bomber-lb-row ${r.user === ctx.me ? "me" : ""}">
            <span class="bomber-lb-rank">#${i + 1}</span>
            <b class="grow">${ctx.esc(r.name || r.user)}</b>
            <span>${r.wins || 0}W</span>
            <span>${r.kos || 0} KO</span>
            <span class="bomber-lb-b">✦ ${r.beacons || 0}</span>
          </div>`).join("")}</div>` : `<p class="muted">No matches recorded on this server yet. Play a round to claim #1!</p>`}
      </div>`;
      ov.querySelector("#bomber-lb-close").onclick = () => { state.lbOpen = false; renderOverlay(); };
      return;
    }
    if (state.shopOpen) {
      ov.classList.remove("hidden");
      const tab = state.shopTab;
      const items = tab === "chars" ? CHARACTERS : tab === "skins" ? SKINS : tab === "hats" ? HATS : BOMBS;
      const unlocked = tab === "chars" ? state.save.unlockedChars : tab === "skins" ? state.save.unlockedSkins : tab === "hats" ? state.save.unlockedHats : state.save.unlockedBombs;
      const equipped = tab === "chars" ? state.save.charId : tab === "skins" ? state.save.skin : tab === "hats" ? state.save.hat : state.save.bomb;
      const activePreviewId = state.previewId || equipped;
      const previewItem = items.find((x) => x.id === activePreviewId) || items[0];
      ov.innerHTML = `<div class="bomber-card wide">
        <div class="bomber-card-head"><b>✦ Characters &amp; Cosmetics</b><span class="bomber-beacons">✦ ${state.save.beacons} Beacons</span><button type="button" class="ghost" id="bomber-shop-close">Back</button></div>
        <div class="jf-tabs">
          <button type="button" class="jf-tab ${tab === "chars" ? "on" : ""}" data-btab="chars">Characters (${CHARACTERS.length})</button>
          <button type="button" class="jf-tab ${tab === "skins" ? "on" : ""}" data-btab="skins">Costumes (${SKINS.length})</button>
          <button type="button" class="jf-tab ${tab === "hats" ? "on" : ""}" data-btab="hats">Hairstyles (${HATS.length})</button>
          <button type="button" class="jf-tab ${tab === "bombs" ? "on" : ""}" data-btab="bombs">Bombs (${BOMBS.length})</button>
        </div>
        <div class="bomber-shop-split">
          <div class="bomber-preview-box">
            <canvas id="bomber-preview" width="180" height="170"></canvas>
            <b id="bomber-prev-name">${ctx.esc(previewItem.name)}</b>
            <small id="bomber-prev-desc" class="muted">${previewItem.ability ? `${ctx.esc(previewItem.ability)}: ${ctx.esc(previewItem.desc)}` : (previewItem.cost ? `${previewItem.cost} ✦` : "Starter")}</small>
          </div>
          <div class="bomber-shop-grid">${items.map((it) => {
            const own = unlocked.includes(it.id);
            const eq = equipped === it.id;
            return `<button type="button" class="bomber-cos ${eq ? "on" : ""}" data-bcos="${it.id}">
              <b>${ctx.esc(it.name)}${it.title ? ` · <span class="muted">${ctx.esc(it.title)}</span>` : ""}</b>
              ${it.ability ? `<small><b>${ctx.esc(it.ability)}:</b> ${ctx.esc(it.desc)}</small>` : ""}
              <small>${eq ? "Equipped" : own ? "Select" : `Unlock · ${it.cost} ✦`}</small>
            </button>`;
          }).join("")}</div>
        </div>
      </div>`;
      const drawPreview = (itemId) => {
        const pc = ov.querySelector("#bomber-preview");
        if (!pc) return;
        const g = pc.getContext("2d");
        g.clearRect(0, 0, pc.width, pc.height);
        const grad = g.createRadialGradient(90, 90, 10, 90, 90, 95);
        grad.addColorStop(0, "#1e2545");
        grad.addColorStop(1, "#0d101d");
        g.fillStyle = grad;
        g.fillRect(0, 0, pc.width, pc.height);
        const cos = {
          charId: tab === "chars" ? itemId : state.save.charId,
          skin: tab === "skins" ? itemId : state.save.skin,
          hat: tab === "hats" ? itemId : state.save.hat,
          bomb: tab === "bombs" ? itemId : state.save.bomb,
        };
        const row = CHAR_ROW[cos.charId];
        if (PARTS.complete && PARTS.naturalWidth > 0 && row !== undefined) {
          const si = SKIN_IDX[cos.skin] ?? 0;
          const cosRow = row * 5 + si;
          const hi = HAIR_IDX[cos.hat];
          const hairRow = hi !== undefined ? (48 + hi) : (40 + row);
          g.save();
          g.imageSmoothingEnabled = false;
          g.drawImage(PARTS, 2 * 64, cosRow * 64, 64, 64, 6, 18, 116, 116);
          g.drawImage(PARTS, 2 * 64, hairRow * 64, 64, 64, 6, 18, 116, 116);
          g.restore();
        }
        g.save();
        g.translate(136, 114);
        g.scale(1.5, 1.5);
        g.fillStyle = "rgba(0,0,0,0.4)";
        g.beginPath(); g.ellipse(0, 14, 14, 5, 0, 0, Math.PI * 2); g.fill();
        drawBombSprite(g, cos.bomb, performance.now(), false);
        g.restore();
        const it = items.find((x) => x.id === itemId);
        if (it) {
          const pn = ov.querySelector("#bomber-prev-name");
          const pd = ov.querySelector("#bomber-prev-desc");
          if (pn) pn.textContent = it.name;
          if (pd) pd.textContent = it.ability ? `${it.ability}: ${it.desc}` : (it.cost ? `${it.cost} ✦` : "Starter");
        }
      };
      drawPreview(activePreviewId);
      ov.querySelector("#bomber-shop-close").onclick = () => { state.shopOpen = false; state.previewId = null; renderOverlay(); };
      for (const b of ov.querySelectorAll("[data-btab]")) b.onclick = () => { state.shopTab = b.dataset.btab; state.previewId = null; renderOverlay(); };
      for (const b of ov.querySelectorAll("[data-bcos]")) {
        b.onmouseenter = () => { state.previewId = b.dataset.bcos; drawPreview(b.dataset.bcos); };
        b.onclick = () => {
          const id = b.dataset.bcos;
          const it = items.find((x) => x.id === id);
          if (!it) return;
          if (!unlocked.includes(id)) {
            if (state.save.beacons < it.cost) return ctx.toast(`Need ${it.cost} ✦ Beacons (win matches to earn more!)`, true);
            state.save.beacons -= it.cost;
            unlocked.push(id);
            // Keep the shared Armory in step, so the other games see the purchase.
            const shared = tab === "chars" ? "unlocked" : tab === "bombs" ? "ownedBombs" : "";
            if (shared) {
              if (!Array.isArray(state.save[shared])) state.save[shared] = shared === "unlocked" ? ["renji", "sakura", "kuro"] : ["beacon"];
              if (!state.save[shared].includes(id)) state.save[shared].push(id);
            }
          }
          if (tab === "chars") state.save.charId = id;
          else if (tab === "skins") state.save.skin = id;
          else if (tab === "hats") state.save.hat = id;
          else state.save.bomb = id;
          state.previewId = id;
          writeSave(state.save);
          const badge = state.box?.querySelector("#bomber-beacons");
          if (badge) badge.textContent = `✦ ${state.save.beacons}`;
          renderOverlay();
        };
      }
      return;
    }
    if (state.phase === "playing") {
      ov.classList.add("hidden");
      ov.innerHTML = "";
      return;
    }
    ov.classList.remove("hidden");
    if (state.phase === "round_end") {
      const wname = state.winner ? ctx.esc(state.winner.name) : "Draw!";
      ov.innerHTML = `<div class="bomber-card">
        <h3>${state.winner ? `🏆 ${wname} Wins!` : "💥 Draw!"}</h3>
        <p class="muted">Wins: ${state.save.wins} · Total KOs: ${state.save.kos} · Balance: <b>✦ ${state.save.beacons} Beacons</b></p>
        <div class="row">
          ${ctx.isHost ? `<button type="button" class="primary" id="bomber-again">Play Again</button>
            <button type="button" class="ghost" id="bomber-lobby-btn">Start Screen</button>` : `<button type="button" class="ghost" id="bomber-lobby-btn">Start Screen</button><span class="muted">Waiting for host…</span>`}
          <button type="button" class="ghost" id="bomber-open-shop">Characters &amp; Cosmetics</button>
          <button type="button" class="ghost" id="bomber-open-lb">🏆 Leaderboard</button>
        </div>
      </div>`;
      const again = ov.querySelector("#bomber-again");
      if (again) again.onclick = startMatch;
      const lobbyBtn = ov.querySelector("#bomber-lobby-btn");
      if (lobbyBtn) lobbyBtn.onclick = () => {
        state.phase = "lobby";
        state.shopOpen = false;
        state.lbOpen = false;
        if (ctx.isHost) ctx.sendApp({ app: "bomber", action: "lobby", host: ctx.host });
        renderOverlay();
      };
      ov.querySelector("#bomber-open-shop").onclick = openSharedShop;
      ov.querySelector("#bomber-open-lb").onclick = () => { state.lbOpen = true; renderOverlay(); };
      return;
    }
    const roster = buildRoster();
    const myChar = CHARACTERS.find((c) => c.id === state.save.charId) || CHARACTERS[0];
    const selMap = MAPS.find((m) => m.id === state.selectedMap);
    const remoteHumans = [...state.joinedUsers.keys()].filter((u) => u !== ctx.host);
    const hostSeated = state.hostPlaying ? 1 : 0;
    const readyCount = (state.hostPlaying && state.readyUsers.has(ctx.host) ? 1 : 0) + remoteHumans.filter((u) => state.readyUsers.has(u)).length;
    const totalHumans = hostSeated + remoteHumans.length;
    const allReady = state.playMode === "solo" || (totalHumans > 0 && (!state.hostPlaying || state.readyUsers.has(ctx.host)) && remoteHumans.every((u) => state.readyUsers.has(u)));
    const iAmSeated = ctx.isHost ? state.hostPlaying : state.joinedUsers.has(ctx.me);
    const iAmReady = state.readyUsers.has(ctx.me);
    const specCount = state.spectators.size + (state.hostPlaying ? 0 : 1);
    const ownedBm = (id) => state.save.unlockedChars.includes(id);

    // SCREEN 1: Clean Mode Lobby (no character select grid here!)
    if (state.screen === "mode") {
      const lobbyList = [];
      const seen = new Set();
      const addLobbyP = (uid, cid) => {
        if (!uid || seen.has(uid)) return;
        seen.add(uid);
        lobbyList.push({ id: uid, name: ctx?.profileOf?.(uid)?.name || uid, charId: cid || "renji" });
      };
      if (ctx?.host) addLobbyP(ctx.host, ctx.host === ctx.me ? state.save.charId : state.joinedUsers.get(ctx.host)?.charId);
      if (ctx?.me) addLobbyP(ctx.me, state.save.charId);
      for (const [uid, cos] of state.joinedUsers.entries()) {
        addLobbyP(uid, cos?.charId);
      }
      const rosterHtml = window.BeaconCosmetics?.renderLobbyRosterHtml?.(lobbyList, { me: ctx?.me, host: ctx?.host }) || "";
      const statsHtml = window.BeaconCosmetics?.renderLobbyStatsHtml?.([
        { label: "Bomber Wins", value: String(state.save.wins || 0) },
        { label: "Total KOs", value: String(state.save.kos || 0) },
        { label: "Matches", value: String(state.save.matches || 0) },
        { label: "Beacons", value: `✦ ${(state.save.beacons || 0).toLocaleString()}` },
      ]) || "";
      ov.innerHTML = `
        <div class="arcade-menu-card">
          <h2 class="arcade-title">💣 BEACON BOMBERS</h2>
          <p class="arcade-sub">32-BIT ARENA DEATHMATCH · CHOOSE MODE</p>
          ${rosterHtml}
          ${statsHtml}
          <div class="arcade-mode-grid">
            <button type="button" class="arcade-mode-btn" id="bomber-mode-solo" ${ctx.isHost ? "" : "disabled"}>
              <b>🎮 Single Player</b>
              <small>Battle AI bombers across 6 hazardous Neo-Kurokawa arenas.</small>
            </button>
            <button type="button" class="arcade-mode-btn accent-cyan" id="bomber-mode-multi">
              <b>🌐 Multiplayer</b>
              <small>${ctx.isHost ? "Open live Character Select for up to 8 players in this call." : "Join the host's live Character Select lobby."}</small>
            </button>
          </div>
          <div class="streets-row">
            <button type="button" class="ghost" id="bomber-open-shop">✦ Armory</button>
            <button type="button" class="ghost" id="bomber-open-lb">🏆 Leaderboard</button>
            <button type="button" class="ghost" id="bomber-open-controls"><img class="kit-ic" src="/menu/kit/icon_pad.png" alt="">Controls</button>
            <button type="button" class="ghost" id="bomber-open-audio"><img class="kit-ic" src="/menu/kit/icon_sound.png" alt="">Audio</button>
          </div>
        </div>`;
      ov.querySelector("#bomber-mode-solo")?.addEventListener("click", () => {
        window.BeaconSfx?.play("click");
        window.BeaconSfx?.startBgm("select");
        state.playMode = "solo";
        state.hostPlaying = true;
        if (state.bots < 1) state.bots = 3;
        state.screen = "char_select";
        broadcastLobby();
        renderOverlay();
      });
      ov.querySelector("#bomber-mode-multi")?.addEventListener("click", () => {
        window.BeaconSfx?.play("click");
        window.BeaconSfx?.startBgm("select");
        state.playMode = "multi";
        state.screen = "char_select";
        if (ctx.isHost) broadcastLobby();
        renderOverlay();
      });
      ov.querySelector("#bomber-open-shop").onclick = openSharedShop;
      ov.querySelector("#bomber-open-lb").onclick = () => { state.lbOpen = true; renderOverlay(); };
      ov.querySelector("#bomber-open-controls").onclick = () => window.BeaconInput?.openModal("bomber", () => renderOverlay());
      ov.querySelector("#bomber-open-audio").onclick = () => window.BeaconSfx?.openMixer?.();
      return;
    }

    // SCREEN 2: Dedicated Live Character Select & Ready-Up
    ov.innerHTML = `
      <div class="arcade-menu-card">
        <h2 class="arcade-title">💣 CHARACTER SELECT</h2>
        <p class="arcade-sub">${state.playMode === "solo" ? "SINGLE PLAYER" : `MULTIPLAYER · ${readyCount}/${totalHumans} READY`} · PLAYERS ${roster.length}/8 · 👀 ${specCount} SPECTATOR${specCount === 1 ? "" : "S"}</p>
        <div class="cs-slots">
          ${roster.map((p) => {
            const ch = CHARACTERS.find((c) => c.id === (p.cosmetics?.charId || "renji")) || CHARACTERS[0];
            const isReady = p.isBot || state.readyUsers.has(p.username);
            const isMe = p.username === ctx.me;
            return `<div class="cs-slot ${isReady ? "ready" : ""} ${isMe ? "me" : ""} ${p.isBot ? "bot" : ""}">
              <img src="/portraits/${ch.id}.png" alt="${ch.name}">
              <div class="cs-slot-info">
                <span class="cs-slot-name">${ctx.esc(p.name)}${isMe ? " (YOU)" : ""}</span>
                <span class="cs-slot-hero">${ctx.esc(ch.name)} · ${ctx.esc(ch.ability)}</span>
                <span class="cs-slot-badge">${p.isBot ? "AI BOT" : isReady ? "✓ READY" : "PICKING..."}</span>
              </div>
            </div>`;
          }).join("") || `<p class="muted m-0">No players seated yet — click Join Match!</p>`}
        </div>
        <div class="brawl-roster">
          ${visibleBomberChars().map((c) => `<button type="button" class="brawl-char ${state.save.charId === c.id ? "sel" : ""} ${ownedBm(c.id) ? "" : "locked"}" data-char="${c.id}">
            <img src="/portraits/${c.id}.png" alt="${c.name}">
            <b>${c.name}</b>
            <small>${ownedBm(c.id) ? c.title : `🔒 ✦${c.cost}`}</small>
          </button>`).join("")}
        </div>
        ${ctx.isHost ? `<div class="streets-row">
          <button type="button" class="${state.selectedMap === "random" ? "primary" : "ghost"}" data-map="random">🎲 Random</button>
          ${MAPS.map((m) => `<button type="button" class="${state.selectedMap === m.id ? "primary" : "ghost"}" data-map="${m.id}">${m.icon} ${ctx.esc(m.name)}</button>`).join("")}
        </div>
        <div class="streets-row">
          ${Object.entries(BOT_DIFFS).map(([k, d]) => `<button type="button" class="${state.botDiff === k ? "primary" : "ghost"}" data-diff="${k}">AI: ${d.label}</button>`).join("")}
          <button type="button" class="ghost" id="bomber-bot-add">+ Bot (${state.bots})</button>
          <button type="button" class="ghost" id="bomber-bot-clr">0 Bots</button>
        </div>` : ""}
        <p class="muted m-0 streets-keys">${selMap ? `<b>${selMap.icon} ${ctx.esc(selMap.name)} (${ctx.esc(selMap.hazard)}):</b> ${ctx.esc(selMap.desc)}<br>` : ""}${window.BeaconInput ? window.BeaconInput.summaryHtml("bomber") : ""}</p>
        <div class="streets-row">
          <button type="button" class="ghost" id="bomber-back-mode">← Modes</button>
          ${iAmSeated && state.playMode !== "solo"
            ? `<button type="button" class="${iAmReady ? "ghost" : "primary"}" id="bomber-ready">${iAmReady ? "✓ Ready (Unready)" : "✓ Ready Up"}</button>` : ""}
          ${ctx.isHost
            ? `<button type="button" class="primary arcade-btn-start" id="bomber-start" ${allReady && roster.length >= 2 ? "" : "disabled"}>${state.playMode === "solo" ? "▶ START MATCH" : (allReady ? "▶ LAUNCH MATCH" : `Waiting (${readyCount}/${totalHumans} Ready)`)}</button>
               ${state.playMode !== "solo" ? `<button type="button" class="ghost" id="bomber-toggle-seat">${state.hostPlaying ? "👀 Spectate" : "🎟️ Join Match"}</button>` : ""}`
            : (iAmSeated
              ? `<button type="button" class="ghost" id="bomber-toggle-seat">👀 Spectate</button>`
              : `<button type="button" class="primary" id="bomber-toggle-seat">🎟️ Join Match</button>`)}
        </div>
      </div>`;
    ov.querySelector("#bomber-back-mode").onclick = () => {
      window.BeaconSfx?.play("click");
      window.BeaconSfx?.startBgm("lobby_bomber", { isLobby: true });
      state.screen = "mode";
      if (ctx.isHost) broadcastLobby();
      renderOverlay();
    };
    ov.querySelectorAll("[data-char]").forEach((b) => {
      b.onclick = () => {
        const cid = b.dataset.char;
        if (!ownedBm(cid)) return openSharedShop();
        state.save.charId = cid;
        writeSave(state.save);
        window.BeaconSfx?.play("click");
        if (ctx.isHost) broadcastLobby();
        else if (iAmSeated) ctx.sendApp({ app: "bomber", action: "join", user: ctx.me, cosmetics: equippedCosmetics(state.save) });
        renderOverlay();
      };
    });
    const seatBtn = ov.querySelector("#bomber-toggle-seat");
    if (seatBtn) seatBtn.onclick = () => {
      window.BeaconSfx?.play("click");
      if (ctx.isHost) {
        state.hostPlaying = !state.hostPlaying;
        if (!state.hostPlaying) state.readyUsers.delete(ctx.me);
        broadcastLobby();
      } else if (iAmSeated) {
        state.joinedUsers.delete(ctx.me);
        state.readyUsers.delete(ctx.me);
        state.spectators.add(ctx.me);
        ctx.sendApp({ app: "bomber", action: "spectate", user: ctx.me });
      } else {
        state.spectators.delete(ctx.me);
        state.joinedUsers.set(ctx.me, equippedCosmetics(state.save));
        ctx.sendApp({ app: "bomber", action: "join", user: ctx.me, cosmetics: equippedCosmetics(state.save) });
      }
      renderOverlay();
    };
    ov.querySelectorAll("[data-map]").forEach((b) => { b.onclick = () => { state.selectedMap = b.dataset.map; renderOverlay(); }; });
    ov.querySelectorAll("[data-diff]").forEach((b) => { b.onclick = () => { state.botDiff = b.dataset.diff; renderOverlay(); }; });
    const startBtn = ov.querySelector("#bomber-start");
    if (startBtn) startBtn.onclick = startMatch;
    const readyBtn = ov.querySelector("#bomber-ready");
    if (readyBtn) readyBtn.onclick = () => {
      const next = !state.readyUsers.has(ctx.me);
      if (next) state.readyUsers.add(ctx.me); else state.readyUsers.delete(ctx.me);
      if (ctx.isHost) broadcastLobby();
      else ctx.sendApp({ app: "bomber", action: "ready", user: ctx.me, ready: next, cosmetics: equippedCosmetics(state.save) });
      window.BeaconSfx?.play("click");
      renderOverlay();
    };
    const addBot = ov.querySelector("#bomber-bot-add");
    if (addBot) addBot.onclick = () => { state.bots = Math.min(7, state.bots + 1); renderOverlay(); };
    const clrBot = ov.querySelector("#bomber-bot-clr");
    if (clrBot) clrBot.onclick = () => { state.bots = 0; renderOverlay(); };
  }

  // A button press is an edge that the input poll hands out once. It used to be taken by the local
  // simulation before the network send looked, so on a client the host often never heard about it (the
  // bomb button then "worked" only sometimes). Every poll now goes into two latches, one for the local
  // simulation and one for the network, and each takes its press exactly once.
  const PRESSES = ["bomb", "throw", "detonate", "line", "ability"];
  const latch = { sim: {}, net: {} };
  function samplePresses() {
    const i = readLocalInput(true);
    for (const k of PRESSES) { if (i[k]) { latch.sim[k] = true; latch.net[k] = true; } }
    return i;
  }
  function takeFrom(which, base) {
    const out = { ...base };
    for (const k of PRESSES) { out[k] = !!latch[which][k]; latch[which][k] = false; }
    return out;
  }
  function takeSimInput() { return takeFrom("sim", samplePresses()); }
  function sendLocalInputNow() {
    if (!state.mounted || state.phase !== "playing" || !state.ctx) return;
    state.lastInputSent = Date.now();
    state.ctx.sendApp({ app: "bomber", action: "input", user: state.ctx.me, inp: takeFrom("net", samplePresses()) });
  }

  function onKeyDown(e) {
    if (!state.mounted || state.phase !== "playing" || state.shopOpen || state.lbOpen || window.BeaconInput?.isOpen?.()) return;
    if (document.activeElement && ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) return;
    const bound = window.BeaconInput ? window.BeaconInput.isBoundKey("bomber", e.code) : ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "KeyW", "KeyA", "KeyS", "KeyD", "KeyE", "KeyQ", "KeyR", "KeyF", "KeyC", "KeyX", "ShiftLeft", "ShiftRight"].includes(e.code);
    if (bound) {
      e.preventDefault();
      const had = state.keys.has(e.code);
      state.keys.add(e.code);
      if (!had) sendLocalInputNow();
    }
  }
  function onKeyUp(e) {
    const had = state.keys.delete(e.code);
    if (had) sendLocalInputNow();
  }

  function mount(box, ctx) {
    state.mounted = true;
    state.box = box;
    state.ctx = ctx;
    state.save = loadSave(); // other games may have added or spent Beacons since this one last looked
    state.shopOpen = false;
    state.lbOpen = false;
    if (!state.grid.length) resetArena(buildRoster());

    box.innerHTML = `
      <div class="app-bar">
        <b>💣 Beacon Bombers</b> <small class="muted">hosted by ${ctx.esc(ctx.profileOf?.(ctx.host)?.name || ctx.host)}</small>
        <span class="grow"></span>
        <button type="button" class="primary hidden" id="bomber-next-match">🎟️ Join Next Match</button>
        <button type="button" class="ghost" id="bomber-controls" title="Controls &amp; Controller">🎮 Controls</button>
        <button type="button" class="ghost" id="bomber-mute" title="Toggle game sound">${window.BeaconSfx?.label?.() || "🔊"}</button>
        <button type="button" class="ghost" id="bomber-lb-btn" title="Server Leaderboard">🏆 Leaderboard</button>
        <button type="button" class="ghost" id="bomber-beacons" title="Characters &amp; Cosmetics">✦ ${state.save.beacons}</button>
        <button type="button" class="ghost" id="app-hide-ctrls" title="Hide all controls except game and user strip">Hide controls</button>
        ${ctx.isHost ? `<button type="button" class="danger" id="bomber-stop">Stop</button>` : `<button type="button" class="ghost" id="app-hide">Hide</button><button type="button" class="ghost" data-leave-app="1">Leave</button>`}
      </div>
      <div class="bomber-stage-wrap">
        <canvas id="bomber-canvas" width="${W}" height="${H}"></canvas>
        <div id="bomber-overlay" class="bomber-overlay hidden"></div>
      </div>`;

    state.canvas = box.querySelector("#bomber-canvas");
    window.BeaconSfx?.startBgm("lobby_bomber", { isLobby: true });
    box.querySelector("#bomber-next-match").onclick = () => {
      const queued = ctx.isHost ? state.hostPlaying : state.joinedUsers.has(ctx.me);
      if (ctx.isHost) {
        state.hostPlaying = !queued;
        broadcastLobby();
      } else if (queued) {
        state.joinedUsers.delete(ctx.me);
        state.readyUsers.delete(ctx.me);
        state.spectators.add(ctx.me);
        ctx.sendApp({ app: "bomber", action: "spectate", user: ctx.me });
      } else {
        state.spectators.delete(ctx.me);
        state.joinedUsers.set(ctx.me, equippedCosmetics(state.save));
        ctx.sendApp({ app: "bomber", action: "join", user: ctx.me, cosmetics: equippedCosmetics(state.save) });
      }
      window.BeaconSfx?.play("click");
      syncNextMatchBtn();
    };
    box.querySelector("#bomber-controls").onclick = () => window.BeaconInput?.openModal("bomber", () => renderOverlay());
    const muteBtn = box.querySelector("#bomber-mute");
    if (muteBtn) muteBtn.onclick = () => {
      if (window.BeaconSfx?.openMixer) {
        window.BeaconSfx.openMixer(() => { muteBtn.textContent = window.BeaconSfx?.label?.() || "🔊"; });
      } else {
        window.BeaconSfx?.toggleMute();
        muteBtn.textContent = window.BeaconSfx?.label?.() || "🔊";
      }
    };
    box.querySelector("#bomber-beacons").onclick = () => {
      if (window.BeaconCosmetics) {
        window.BeaconCosmetics.openShop({ hero: state.save.charId }, () => {
          state.save = loadSave();
          const btn = state.box?.querySelector("#bomber-beacons");
          if (btn) btn.textContent = `✦ ${state.save.beacons}`;
          renderOverlay();
        });
      } else { state.lbOpen = false; state.shopOpen = !state.shopOpen; renderOverlay(); }
    };
    box.querySelector("#bomber-lb-btn").onclick = () => { state.shopOpen = false; state.lbOpen = !state.lbOpen; renderOverlay(); };
    const hideBtn = box.querySelector("#app-hide");
    if (hideBtn) hideBtn.onclick = () => ctx.onHide?.();
    const hideCtrls = box.querySelector("#app-hide-ctrls");
    if (hideCtrls) hideCtrls.onclick = () => ctx.onHideControls?.();
    const stopBtn = box.querySelector("#bomber-stop");
    if (stopBtn) stopBtn.onclick = () => ctx.onStop?.();

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    clearInterval(state.simTimer);
    state.simTimer = setInterval(() => {
      if (!state.mounted || !state.canvas?.isConnected) return;
      if (state.phase === "playing") {
        stepSim(1 / 60);
        const now = Date.now();
        const pressWaiting = PRESSES.some((k) => latch.net[k]);
        // Send presses and direction changes (including letting go) at once, otherwise a 100 ms
        // heartbeat. Sending the same held direction every 15 ms only clogged the call.
        if (!ctx.isHost) {
          const held = readLocalInput(false);
          const sig = `${held.dx}|${held.dy}`;
          if (pressWaiting || sig !== state.lastInputSig || now - state.lastInputSent >= 100) {
            state.lastInputSig = sig;
            sendLocalInputNow();
          }
        }
        // 30 snapshots a second: joiners run the game locally between them.
        if (ctx.isHost && now - state.lastStateSent >= 33) {
          state.lastStateSent = now;
          ctx.sendApp({ app: "bomber", action: "state", host: ctx.host, snapshot: packSnapshot(true) });
        }
      }
    }, 16);

    const loop = (now) => {
      if (!state.mounted) return;
      renderCanvas(now);
      state.rafId = requestAnimationFrame(loop);
    };
    cancelAnimationFrame(state.rafId);
    state.rafId = requestAnimationFrame(loop);

    if (!ctx.isHost) {
      state.spectators.add(ctx.me);
      ctx.sendApp({ app: "bomber", action: "spectate", user: ctx.me });
    }
    ctx.sendApp({ app: "bomber", action: "lb-sync", board: getServerLeaderboard(ctx.server || "local") });
    renderOverlay();
  }

  function unmount() {
    state.mounted = false;
    window.BeaconSfx?.stopBgm();
    clearInterval(state.simTimer); state.simTimer = null;
    cancelAnimationFrame(state.rafId); state.rafId = null;
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
  }

  function reset() {
    unmount();
    state.phase = "lobby";
    state.grid = [];
    state.players = [];
    state.bombs = [];
    state.flames = [];
    state.items = [];
    state.joinedUsers.clear();
    state.readyUsers.clear();
    state.spectators.clear();
    state.hostPlaying = true;
    state.remoteInputs.clear();
  }

  // A player left (or dropped out of the call): take them out for everyone, no ghost left behind.
  function removeUser(u) {
    if (!u) return;
    state.joinedUsers.delete(u);
    state.spectators.delete(u);
    state.readyUsers?.delete?.(u);
    state.remoteInputs.delete(u);
    state.players = state.players.filter((p) => p.id !== u);
  }

  // Host-side sweep: anyone who is no longer in the call (closed Beacon, lost connection) is removed.
  function pruneAbsent(present) {
    let changed = false;
    for (const u of [...state.joinedUsers.keys()]) {
      if (!present.has(u) && u !== state.ctx?.host) { removeUser(u); changed = true; }
    }
    for (const u of [...state.spectators]) {
      if (!present.has(u) && u !== state.ctx?.host) { state.spectators.delete(u); changed = true; }
    }
    if (changed && state.ctx?.isHost) {
      if (typeof broadcastLobby === "function") broadcastLobby();
      if (state.phase === "lobby") renderOverlay();
    }
  }

  function handleMessage(d, ctx) {
    const serverId = ctx.server || "local";
    if (d.action === "lb-sync" && d.board) {
      mergeLeaderboard(serverId, d.board);
      if (state.lbOpen) renderOverlay();
      return;
    }
    if (d.action === "spectate" && d.user) {
      state.joinedUsers.delete(d.user);
      state.readyUsers.delete(d.user);
      if (d.user !== ctx.host) state.spectators.add(d.user);
      if (ctx.isHost) broadcastLobby();
      if (state.phase === "lobby") renderOverlay();
      return;
    }
    if (d.action === "join" && d.user) {
      state.spectators.delete(d.user);
      state.joinedUsers.set(d.user, d.cosmetics || { charId: "renji", skin: "default", hat: "none", bomb: "beacon" });
      if (ctx.isHost) broadcastLobby();
      if (state.phase === "lobby") renderOverlay();
      return;
    }
    if (d.action === "leave" && d.user) {
      state.spectators.delete(d.user);
      removeUser(d.user);
      if (ctx.isHost) broadcastLobby();
      if (state.phase === "lobby") renderOverlay();
      return;
    }
    if (d.action === "ready" && d.user) {
      state.spectators.delete(d.user);
      if (d.cosmetics) state.joinedUsers.set(d.user, d.cosmetics);
      if (d.ready) state.readyUsers.add(d.user); else state.readyUsers.delete(d.user);
      if (ctx.isHost) broadcastLobby();
      if (state.phase === "lobby") renderOverlay();
      return;
    }
    if (d.action === "lobby-sync") {
      if (Array.isArray(d.joined)) {
        for (const u of d.joined) {
          const pk = d.picks?.[u];
          if (pk) state.joinedUsers.set(u, pk);
          else if (!state.joinedUsers.has(u)) state.joinedUsers.set(u, { charId: "renji", skin: "default", hat: "none", bomb: "beacon" });
        }
        for (const u of [...state.joinedUsers.keys()]) if (u !== ctx.host && !d.joined.includes(u)) state.joinedUsers.delete(u);
      }
      if (d.picks && ctx.host && d.picks[ctx.host]) state.joinedUsers.set(ctx.host, d.picks[ctx.host]);
      if (Array.isArray(d.ready)) state.readyUsers = new Set(d.ready);
      if (Array.isArray(d.spectators)) state.spectators = new Set(d.spectators);
      if (typeof d.hostPlaying === "boolean") state.hostPlaying = d.hostPlaying;
      const prevScreen = state.screen;
      if (d.screen === "mode" || d.screen === "char_select") state.screen = d.screen;
      if (d.playMode === "solo" || d.playMode === "multi") state.playMode = d.playMode;
      if (state.phase === "lobby") {
        if (state.screen !== prevScreen) {
          if (state.screen === "char_select") window.BeaconSfx?.startBgm("select");
          else window.BeaconSfx?.startBgm("lobby_bomber", { isLobby: true });
        }
        renderOverlay();
      }
      return;
    }
    if (d.action === "input" && d.user && d.user !== ctx.me && d.inp) {
      const prev = state.remoteInputs.get(d.user) || {};
      state.remoteInputs.set(d.user, {
        dx: d.inp.dx || 0,
        dy: d.inp.dy || 0,
        bomb: prev.bomb || !!d.inp.bomb,
        throw: prev.throw || !!d.inp.throw,
        detonate: prev.detonate || !!d.inp.detonate,
        line: prev.line || !!d.inp.line,
        ability: prev.ability || !!d.inp.ability,
        cosmetics: d.inp.cosmetics || prev.cosmetics,
      });
      return;
    }
    if (d.host === ctx.me) return;
    if (d.action === "lobby") {
      state.phase = "lobby";
      state.readyUsers.clear();
      state.shopOpen = false;
      state.lbOpen = false;
      if (state.screen === "char_select") window.BeaconSfx?.startBgm("select");
      else window.BeaconSfx?.startBgm("lobby_bomber", { isLobby: true });
      renderOverlay();
    } else if (d.action === "start" && d.snapshot) {
      state.awardedRound = false;
      state.readyUsers.clear();
      state.shopOpen = false;
      state.lbOpen = false;
      applySnapshot(d.snapshot);
      window.BeaconSfx?.play("start");
      window.BeaconSfx?.startBgm("bomber");
      renderOverlay();
    } else if (d.action === "state" && d.snapshot) {
      if (state.phase === "round_end" && d.snapshot.phase === "playing") return;
      const wasLobby = state.phase === "lobby";
      applySnapshot(d.snapshot);
      if (wasLobby && state.phase !== "lobby") {
        window.BeaconSfx?.startBgm("bomber");
        renderOverlay();
      }
      syncNextMatchBtn();
    } else if (d.action === "round-end") {
      state.phase = "round_end";
      state.winner = d.winner || null;
      window.BeaconSfx?.startBgm("victory");
      window.BeaconSfx?.play(state.winner && state.winner.id === ctx.me ? "win" : "lose");
      if (d.board) mergeLeaderboard(serverId, d.board);
      if (Array.isArray(d.players)) {
        for (const sp of d.players) {
          const lp = state.players.find((x) => x.id === sp.id);
          if (lp) { lp.kos = sp.kos; lp.alive = sp.alive; }
        }
      }
      awardMatchBeacons();
      renderOverlay();
    }
  }

  window.BeaconBomber = { mount, unmount, reset, handleMessage, removeUser, pruneAbsent };
})();
