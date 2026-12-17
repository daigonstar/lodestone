// Beacon Brawl — 32-bit Smash Bros style platform fighter for Beacon Calls.
(function () {
  const W = 960;
  const H = 540;
  const SAVE_KEY = "beacon_bomber_save_v1";

  const BRAWL_ATLAS = new Image();
  BRAWL_ATLAS.src = "/brawl-atlas.png";

  const CHAR_ROW = { renji: 0, sakura: 1, kuro: 2, volt: 3, ignis: 4, chrono: 5, astrella: 6, voss: 7, takeda: 8 };
  const PORTRAITS = {};
  const SPRITE_SHEETS = {};
  const STAGE_BGS = {};
  for (const sid of ["cyber_roof", "airship", "volcano", "lab", "military"]) {
    const bg = new Image();
    bg.src = `/stages/${sid}.jpg`;
    STAGE_BGS[sid] = bg;
  }
  for (const id of Object.keys(CHAR_ROW)) {
    const pImg = new Image();
    pImg.src = `/portraits/${id}.png`;
    PORTRAITS[id] = pImg;
    const sImg = new Image();
    sImg.src = `/sprites/${id}.png`;
    SPRITE_SHEETS[id] = sImg;
  }

  // Exact [x, y, w, h, footAnchorX] frames:
  // Row 0 = Idle (0..1) & Walk (2..end), Row 1 = Light Attack, Row 2 = Heavy Attack, Row 3 = Special Attack
  const SPRITE_FRAMES = {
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

  // 3 free starters (renji, sakura, kuro); 4 unlockable; secret boss Kaelen Voss hidden until all 7 core heroes are owned
  const CHARACTERS = [
    { id: "renji",    name: "Renji",       title: "Beacon Striker",       cost: 0,     color: "#ff8426", special: "Flame Dash",   desc: "Lunging blazing sword dash.",          speed: 330, weight: 1.00, jump: 540 },
    { id: "sakura",   name: "Sakura",      title: "Blossom Ronin",        cost: 0,     color: "#f472b6", special: "Sakura Wave",  desc: "Fires a fast petal blade wave.",       speed: 350, weight: 0.92, jump: 560 },
    { id: "kuro",     name: "Kuro",        title: "Shadow Shinobi",       cost: 0,     color: "#f43f5e", special: "Shuriken Fan", desc: "Crimson shadow shuriken & blink.",     speed: 380, weight: 0.88, jump: 575 },
    { id: "volt",     name: "Volt",        title: "Cyber Valkyrie",       cost: 250,   color: "#38bdf8", special: "Arc Pulse",    desc: "High-speed electric plasma orb.",      speed: 345, weight: 0.98, jump: 550 },
    { id: "ignis",    name: "Ignis",       title: "Inferno Brawler",      cost: 450,   color: "#fbbf24", special: "Inferno Rush", desc: "Explosive roaring inferno charge.",    speed: 315, weight: 1.15, jump: 530 },
    { id: "chrono",   name: "Chrono",      title: "Time Phantom",         cost: 1200,  color: "#34d399", special: "Time Rift",    desc: "Teleports forward & slices a rift.",   speed: 340, weight: 0.96, jump: 555 },
    { id: "astrella", name: "Astrella",    title: "Astral Mage",          cost: 2500,  color: "#c084fc", special: "Astral Comet", desc: "Sovereign cosmic comet & starlight.",  speed: 330, weight: 0.90, jump: 570 },
    { id: "voss",     name: "Kaelen Voss", title: "The Hollow Architect", cost: 10000, color: "#a855f7", special: "Phase Lance",  desc: "Secret Boss. Commands the Phase-Weave.", speed: 350, weight: 1.04, jump: 560, secret: true },
    { id: "takeda",   name: "Takeda",      title: "Master of the Blade",  cost: 0,     color: "#c084fc", special: "Hollow Echo",  desc: "Challenge hero. Patient sword master.", speed: 320, weight: 1.06, jump: 540, secret: true, challenge: true },
  ];
  function visibleBrawlChars() {
    const unlocked = state?.save?.unlockedBrawl || [];
    return CHARACTERS.filter((c) => !c.secret || unlocked.includes(c.id) || (window.BeaconCosmetics?.isHeroVisible?.(c.id, unlocked) ?? false));
  }

  const STAGES = [
    {
      id: "cyber_roof", name: "Cyberpunk City Roof", icon: "🌃", gimmick: "Hover Drone & Neon Surge",
      desc: "Moving sky-drone platform + periodic neon edge shocks.",
      sky1: "#09081a", sky2: "#1e1240",
      plats: [
        { x: 160, y: 410, w: 640, h: 28, solid: true },
        { x: 220, y: 295, w: 170, h: 14, solid: false },
        { x: 570, y: 295, w: 170, h: 14, solid: false },
        { x: 395, y: 205, w: 170, h: 14, solid: false, moving: true, baseX: 395, range: 130, spd: 1.2 },
      ],
    },
    {
      id: "airship", name: "Sky Airship", icon: "🚢", gimmick: "Crosswind & Deck Cannons",
      desc: "Periodic sky gusts push fighters; cannons fire explosive shells.",
      sky1: "#1a1438", sky2: "#833856",
      plats: [
        { x: 140, y: 415, w: 680, h: 30, solid: true },
        { x: 200, y: 290, w: 160, h: 14, solid: false },
        { x: 600, y: 290, w: 160, h: 14, solid: false },
        { x: 400, y: 210, w: 160, h: 14, solid: false },
      ],
    },
    {
      id: "volcano", name: "Volcanic Caldera", icon: "🌋", gimmick: "Rising Lava & Magma Geysers",
      desc: "Lava surges upward and magma geysers erupt from the core!",
      sky1: "#1a0808", sky2: "#4a1210",
      plats: [
        { x: 190, y: 420, w: 580, h: 28, solid: true },
        { x: 140, y: 310, w: 150, h: 14, solid: false },
        { x: 670, y: 310, w: 150, h: 14, solid: false },
        { x: 380, y: 230, w: 200, h: 14, solid: false },
      ],
    },
    {
      id: "lab", name: "Bio-Tech Lab", icon: "🧪", gimmick: "Anti-Gravity & Laser Sweeps",
      desc: "Low-gravity cycles let fighters soar; ceiling lasers sweep.",
      sky1: "#07181d", sky2: "#0d2b36",
      plats: [
        { x: 150, y: 415, w: 660, h: 26, solid: true },
        { x: 230, y: 300, w: 160, h: 14, solid: false },
        { x: 570, y: 300, w: 160, h: 14, solid: false },
        { x: 410, y: 200, w: 140, h: 14, solid: false },
      ],
    },
    {
      id: "military", name: "Military Base", icon: "🎖️", gimmick: "Supply Crates & Base Turrets",
      desc: "Smash supply drops to heal; dodge automated turret bursts!",
      sky1: "#0c1218", sky2: "#1c2a36",
      plats: [
        { x: 150, y: 415, w: 660, h: 28, solid: true },
        { x: 190, y: 295, w: 180, h: 14, solid: false },
        { x: 590, y: 295, w: 180, h: 14, solid: false },
        { x: 400, y: 215, w: 160, h: 14, solid: false },
      ],
    },
  ];

  const DIFFS = {
    easy:   { label: "Easy",   aggro: 0.025, react: 0.25 },
    normal: { label: "Normal", aggro: 0.055, react: 0.12 },
    hard:   { label: "Hard",   aggro: 0.095, react: 0.06 },
    insane: { label: "Insane", aggro: 0.145, react: 0.03 },
  };

  function loadSave() {
    const def = { beacons: 0, wins: 0, kos: 0, unlockedBrawl: ["renji", "sakura", "kuro"], brawlChar: "renji" };
    try {
      const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
      if (raw && typeof raw === "object") {
        const merged = { ...def, ...raw };
        if (!Array.isArray(merged.unlockedBrawl)) merged.unlockedBrawl = ["renji", "sakura", "kuro"];
        merged.unlockedBrawl = merged.unlockedBrawl.filter((id) => !!CHAR_ROW[id] || id === "renji");
        for (const base of ["renji", "sakura", "kuro"]) if (!merged.unlockedBrawl.includes(base)) merged.unlockedBrawl.push(base);
        // Heroes bought in the shared Armory (or unlocked by a Nightly) are owned in Brawl too.
        if (Array.isArray(merged.unlocked)) {
          for (const id of merged.unlocked) if (CHAR_ROW[id] && !merged.unlockedBrawl.includes(id)) merged.unlockedBrawl.push(id);
        }
        if (!CHAR_ROW.hasOwnProperty(merged.brawlChar)) merged.brawlChar = "renji";
        return merged;
      }
    } catch {}
    return def;
  }

  function writeSave(s) {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch {}
  }

  const state = {
    mounted: false,
    box: null,
    ctx: null,
    canvas: null,
    save: loadSave(),
    phase: "lobby", // "lobby" | "playing" | "round_end"
    screen: "mode", // "mode" | "char_select"
    playMode: "multi", // "solo" | "multi"
    shopOpen: false,
    selectedStage: "cyber_roof",
    stageId: "cyber_roof",
    bots: 2,
    botDiff: "normal",
    introTimer: 0,
    roundTime: 180,
    time: 0,
    plats: [],
    players: [],
    projs: [],
    crates: [],
    hazards: [],
    particles: [],
    callouts: [],
    lavaY: H + 40,
    gravityScale: 1.0,
    windX: 0,
    hazardTimer: 3.0,
    winner: null,
    awarded: false,
    keys: new Set(),
    remoteInputs: new Map(),
    joinedUsers: new Map(),
    readyUsers: new Set(),
    spectators: new Set(),
    hostPlaying: true,
    simTimer: null,
    rafId: null,
    lastFrame: 0,
    lastStateSent: 0,
    lastInputSent: 0,
  };

  function activeStage() {
    return STAGES.find((s) => s.id === state.stageId) || STAGES[0];
  }

  function resetMatch(roster) {
    state.stageId = state.selectedStage === "random"
      ? STAGES[Math.floor(Math.random() * STAGES.length)].id
      : state.selectedStage;
    const st = activeStage();
    state.plats = st.plats.map((pl) => ({ ...pl }));
    state.projs = [];
    state.crates = [];
    state.hazards = [];
    state.particles = [];
    state.callouts = [];
    state.lavaY = H + 40;
    state.gravityScale = 1.0;
    state.windX = 0;
    state.hazardTimer = 4.0;
    state.roundTime = 180;
    state.introTimer = 3.4;
    state.time = 0;
    state.winner = null;
    state.awarded = false;

    const spawnXs = [260, 700, 480, 340, 620, 220, 740, 480];
    state.players = roster.slice(0, 8).map((entry, idx) => ({
      id: entry.username,
      name: entry.name,
      isBot: !!entry.isBot,
      charId: entry.charId || "renji",
      x: spawnXs[idx],
      y: 260,
      vx: 0,
      vy: 0,
      dir: idx % 2 === 0 ? 1 : -1,
      dmg: 0,
      stocks: 3,
      kos: 0,
      jumps: 2,
      grounded: false,
      dropTimer: 0,
      atkTimer: 0,
      atkKind: "",
      hitStun: 0,
      invuln: 1.0,
      shield: false,
      specCd: 0,
      superMeter: 0,
      pose: "idle",
      aiTimer: 0,
      aiMove: 0,
    }));
  }

  function addBurst(x, y, col, n = 14) {
    const pack = window.BeaconCosmetics?.getVfxPack?.();
    const palette = pack && pack.id !== "classic" ? pack.colors : [col];
    const shape = pack ? pack.shape : "spark";
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n + Math.random() * 0.4;
      const sp = 70 + Math.random() * 190;
      state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 3 + Math.random() * 4, col: palette[i % palette.length], life: 0.4, max: 0.4, vfxShape: shape, rot: Math.random() * Math.PI * 2 });
    }
  }

  function addCallout(x, y, text, col) {
    state.callouts.push({ x, y, text, col: col || "#fff", life: 0.9, max: 0.9 });
  }

  function addSpark(x, y, key) {
    if (!state.sparks) state.sparks = [];
    state.sparks.push({ x, y, key, life: 0.2, max: 0.2 });
  }

  function applyHit(target, attacker, dmg, baseKB, angleRad) {
    if (target.invuln > 0 || target.stocks <= 0) return;
    if (target.shield) {
      dmg *= 0.25;
      baseKB *= 0.25;
      addSpark(target.x, target.y - 34, "block_spark");
      addCallout(target.x, target.y - 40, "GUARD!", "#60a5fa");
      window.BeaconSfx?.play("shield");
    } else {
      addSpark(target.x, target.y - 34, "hit_spark");
      window.BeaconSfx?.play("hit", dmg >= 14);
    }
    target.dmg = Math.min(999, Math.round(target.dmg + dmg));
    target.superMeter = Math.min(100, (target.superMeter || 0) + Math.round(dmg * 0.9));
    if (attacker && attacker !== target) {
      attacker.superMeter = Math.min(100, (attacker.superMeter || 0) + Math.round(dmg * 1.25));
    }
    const ch = CHARACTERS.find((c) => c.id === target.charId) || CHARACTERS[0];
    const kb = (baseKB + target.dmg * 2.9) / ch.weight;
    target.vx = Math.cos(angleRad) * kb;
    target.vy = Math.sin(angleRad) * kb - 110;
    target.hitStun = Math.min(0.65, 0.14 + target.dmg * 0.0022);
    target.grounded = false;
    target.lastHitBy = attacker ? attacker.id : null;
    target._lastLocalHitAt = Date.now();
    addBurst(target.x, target.y - 16, "#fde047", 12);
    addCallout(target.x, target.y - 48, `${Math.round(dmg)}%`, "#ff4f6d");
  }

  function stepFighter(p, inp, dt) {
    if (p.stocks <= 0) return;
    const ch = CHARACTERS.find((c) => c.id === p.charId) || CHARACTERS[0];
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    if (p.specCd > 0) p.specCd = Math.max(0, p.specCd - dt);
    if (p.dropTimer > 0) p.dropTimer = Math.max(0, p.dropTimer - dt);
    if (p.atkTimer > 0) p.atkTimer = Math.max(0, p.atkTimer - dt);
    if (p.hitStun > 0) p.hitStun = Math.max(0, p.hitStun - dt);

    p.shield = !!(inp.shield && p.grounded && p.hitStun <= 0 && p.atkTimer <= 0);
    if (p.grounded) p.usedUpSpec = false;
    if (p.shield) {
      p.vx = 0;
    }

    if (p.hitStun <= 0 && !p.shield) {
      const mx = inp.dx || 0;
      if (mx !== 0) {
        p.dir = mx > 0 ? 1 : -1;
        p.vx += (mx * ch.speed - p.vx) * Math.min(1, dt * (p.grounded ? 14 : 10));
      } else {
        p.vx *= Math.pow(p.grounded ? 0.002 : 0.35, dt);
      }
      if (inp.jump && p.jumps > 0) {
        const isDbl = p.jumps === 1;
        p.vy = -ch.jump;
        p.jumps -= 1;
        p.grounded = false;
        addBurst(p.x, p.y + 10, "rgba(255,255,255,0.6)", 6);
        if (!p.isBot) window.BeaconSfx?.play("jump", isDbl);
      }
      if (inp.down && !p.grounded) {
        p.vy += 900 * dt;
      } else if (inp.down && p.grounded) {
        p.dropTimer = 0.22;
        p.grounded = false;
      }

      // Attacks (Light, Heavy, Low Sweep, Air Slash, On-Command Special, Up-Special Recovery, Ultimate Combo)
      const canNormal = p.atkTimer <= 0;
      const canSpecial = p.atkTimer <= 0 || (p.atkKind === "light" && p.atkTimer < 0.24);
      if (canSpecial) {
        if (inp.super && (p.superMeter || 0) >= 100) {
          p.superMeter = 0;
          p.atkTimer = 0.72;
          p.atkKind = "super";
          p.invuln = Math.max(p.invuln, 0.55);
          p.vx = p.dir * 260;
          window.BeaconSfx?.play("special");
          addBurst(p.x, p.y - 32, ch.color, 26);
          addCallout(p.x, p.y - 84, "⚡ ULTIMATE ART!", "#fde047");
          for (const o of state.players) {
            if (o !== p && o.stocks > 0 && Math.abs(o.x - (p.x + p.dir * 72)) < 96 && Math.abs(o.y - p.y) < 72) {
              applyHit(o, p, 28, 490, p.dir > 0 ? -0.65 : Math.PI + 0.65);
            }
          }
          for (const cr of state.crates) {
            if (Math.abs(cr.x - (p.x + p.dir * 72)) < 96 && Math.abs(cr.y - p.y) < 72) { cr.hp -= 4; window.BeaconSfx?.play("crate"); }
          }
        } else if (inp.special && inp.down && !p.grounded && p.specCd <= 0) {
          // Air slam: special + down in the air dives straight down and spikes anyone underneath
          p.atkTimer = 0.9;
          p.atkKind = "slam";
          p.slamming = true;
          p.specCd = 0.4;
          p.vy = 900;
          p.vx = p.dir * 120;
          window.BeaconSfx?.play("heavy");
          addCallout(p.x, p.y - 70, "SLAM!", ch.color);
        } else if (inp.special && p.specCd <= 0 && (inp.up || (!p.grounded && !p.usedUpSpec))) {
          // Up-Special Anti-Air / Recovery (Row 8 — once per airtime, resets on landing)
          p.atkTimer = 0.46;
          p.atkKind = "special2";
          p.specCd = 0.35;
          p.usedUpSpec = true;
          p.vy = -540;
          p.vx = p.dir * 175;
          p.grounded = false;
          window.BeaconSfx?.play("special");
          addBurst(p.x, p.y - 24, ch.color, 18);
          for (const o of state.players) {
            if (o !== p && o.stocks > 0 && Math.hypot(o.x - p.x, o.y - (p.y - 28)) < 68) {
              applyHit(o, p, 17, 365, p.dir > 0 ? -1.15 : Math.PI + 1.15);
            }
          }
        } else if (inp.special && p.specCd <= 0) {
          // On-command Neutral Special (Row 3)
          p.atkTimer = 0.44;
          p.atkKind = "special";
          p.specCd = 0.28;
          window.BeaconSfx?.play("special");
          if (p.charId === "renji" || p.charId === "ignis") {
            p.vx = p.dir * 520;
            if (p.charId === "ignis") p.vy = -220;
            for (const o of state.players) {
              if (o !== p && o.stocks > 0 && Math.hypot(o.x - p.x, o.y - p.y) < 58) {
                applyHit(o, p, 16, 330, p.dir > 0 ? -0.7 : Math.PI + 0.7);
              }
            }
          } else if (p.charId === "chrono") {
            p.x += p.dir * 120;
            addBurst(p.x, p.y - 16, "#34d399", 16);
            state.projs.push({
              owner: p.id, charId: p.charId, x: p.x + p.dir * 26, y: p.y - 24,
              vx: p.dir * 460, vy: 0, col: ch.color, dmg: 12, kb: 260, life: 1.2,
            });
            for (const o of state.players) {
              if (o !== p && o.stocks > 0 && Math.hypot(o.x - p.x, o.y - p.y) < 62) {
                applyHit(o, p, 14, 300, p.dir > 0 ? -0.55 : Math.PI + 0.55);
              }
            }
          } else {
            state.projs.push({
              owner: p.id, charId: p.charId, x: p.x + p.dir * 26, y: p.y - 24,
              vx: p.dir * 480, vy: 0, col: ch.color, dmg: 13, kb: 275, life: 1.4,
            });
          }
        } else if (canNormal && !p.grounded && (inp.light || inp.heavy)) {
          // Aerial Slash (Row 6)
          p.atkTimer = 0.38;
          p.atkKind = "air";
          p.vy = Math.min(p.vy, 120);
          if (!p.isBot) window.BeaconSfx?.play("light");
          for (const o of state.players) {
            if (o !== p && o.stocks > 0 && Math.abs(o.x - (p.x + p.dir * 42)) < 60 && Math.abs(o.y - (p.y + 8)) < 62) {
              applyHit(o, p, 13, 275, p.dir > 0 ? 0.35 : Math.PI - 0.35);
            }
          }
          for (const cr of state.crates) {
            if (Math.abs(cr.x - (p.x + p.dir * 42)) < 60 && Math.abs(cr.y - p.y) < 60) { cr.hp -= 2; window.BeaconSfx?.play("crate"); }
          }
        } else if (canNormal && p.grounded && inp.down && (inp.light || inp.heavy)) {
          // Crouching Low Sweep (Row 7 — pops opponent upward for aerial follow-ups!)
          p.atkTimer = 0.44;
          p.atkKind = "sweep";
          p.vx = p.dir * 160;
          if (!p.isBot) window.BeaconSfx?.play("heavy");
          for (const o of state.players) {
            if (o !== p && o.stocks > 0 && Math.abs(o.x - (p.x + p.dir * 48)) < 62 && Math.abs(o.y - p.y) < 46) {
              applyHit(o, p, 12, 260, p.dir > 0 ? -1.25 : Math.PI + 1.25);
            }
          }
          for (const cr of state.crates) {
            if (Math.abs(cr.x - (p.x + p.dir * 48)) < 62 && Math.abs(cr.y - p.y) < 46) { cr.hp -= 2; window.BeaconSfx?.play("crate"); }
          }
        } else if (canNormal && inp.light) {
          p.atkTimer = 0.36;
          p.atkKind = "light";
          if (!p.isBot) window.BeaconSfx?.play("light");
          for (const o of state.players) {
            if (o !== p && o.stocks > 0 && Math.abs(o.x - (p.x + p.dir * 40)) < 52 && Math.abs(o.y - p.y) < 56) {
              applyHit(o, p, 9, 210, p.dir > 0 ? -0.45 : Math.PI + 0.45);
            }
          }
          for (const cr of state.crates) {
            if (Math.abs(cr.x - (p.x + p.dir * 40)) < 52 && Math.abs(cr.y - p.y) < 52) { cr.hp -= 1; window.BeaconSfx?.play("crate"); }
          }
        } else if (canNormal && inp.heavy) {
          p.atkTimer = 0.6;
          p.atkKind = "heavy";
          if (!p.isBot) window.BeaconSfx?.play("heavy");
          for (const o of state.players) {
            if (o !== p && o.stocks > 0 && Math.abs(o.x - (p.x + p.dir * 48)) < 62 && Math.abs(o.y - p.y) < 60) {
              applyHit(o, p, 18, 360, p.dir > 0 ? -0.6 : Math.PI + 0.6);
            }
          }
          for (const cr of state.crates) {
            if (Math.abs(cr.x - (p.x + p.dir * 48)) < 62 && Math.abs(cr.y - p.y) < 60) { cr.hp -= 2; window.BeaconSfx?.play("crate"); }
          }
        }
      }
    }

    // Physics + Gravity + Wind
    p.vy += 960 * state.gravityScale * dt;
    p.vx += state.windX * dt;
    const prevY = p.y;
    p.x += p.vx * dt;
    p.y += p.vy * dt;

    if (p.slamming) {
      p.vy = Math.max(p.vy, 900);
      for (const o of state.players) {
        if (o !== p && o.stocks > 0 && !p.slamHit && Math.abs(o.x - p.x) < 62 && o.y > p.y - 10 && o.y < p.y + 96) {
          p.slamHit = true;
          applyHit(o, p, 18, 400, Math.PI / 2);
        }
      }
    }

    p.grounded = false;
    if (p.vy >= 0) {
      for (const pl of state.plats) {
        if (!pl.solid && p.dropTimer > 0) continue;
        if (p.x >= pl.x - 10 && p.x <= pl.x + pl.w + 10 && prevY <= pl.y + 6 && p.y >= pl.y) {
          p.y = pl.y;
          p.vy = 0;
          p.grounded = true;
          if (p.slamming) {
            p.slamming = false; p.slamHit = false;
            p.atkTimer = Math.min(p.atkTimer, 0.18);
            addBurst(p.x, p.y, ch.color, 18);
            window.BeaconSfx?.play("crate");
          }
          p.jumps = 2;
          if (pl.moving) p.x += (pl.dx || 0);
          break;
        }
      }
    }

    // Pose selection
    if (p.hitStun > 0) p.pose = "hurt";
    else if (p.atkTimer > 0) p.pose = p.atkKind === "special" ? "special" : "attack";
    else if (!p.grounded) p.pose = "jump";
    else if (Math.abs(p.vx) > 35) p.pose = "run";
    else p.pose = "idle";

    // Blast zone KO! (falling out of stage always counts as a death)
    if (p.x < -80 || p.x > W + 80 || p.y < -120 || p.y > H + 50) {
      p.stocks -= 1;
      window.BeaconSfx?.play("ko");
      addBurst(Math.max(40, Math.min(W - 40, p.x)), Math.max(40, Math.min(H - 40, p.y)), ch.color, 26);
      addCallout(Math.max(90, Math.min(W - 90, p.x)), Math.max(70, Math.min(H - 70, p.y)), "KO!", "#ff4f6d");
      if (p.lastHitBy && p.lastHitBy !== p.id) {
        const k = state.players.find((x) => x.id === p.lastHitBy);
        if (k) k.kos += 1;
      }
      if (p.stocks > 0) {
        p.x = W / 2 + (Math.random() - 0.5) * 140;
        p.y = 110;
        p.vx = 0; p.vy = 0; p.dmg = 0; p.jumps = 2; p.invuln = 2.0; p.lastHitBy = null;
      }
      return;
    }

    // Lava check (volcano rising surge only)
    if (state.stage === "volcano" && state.lavaY < H && p.y > state.lavaY) {
      applyHit(p, null, 18, 380, -Math.PI / 2);
    }
  }

  function stepBotAI(p, dt) {
    if (p.stocks <= 0) return {};
    const cfg = DIFFS[state.botDiff] || DIFFS.normal;
    p.aiTimer = (p.aiTimer || 0) - dt;
    p.aiAtkCd = Math.max(0, (p.aiAtkCd || 0) - dt);
    // Recovery if off-stage!
    if (p.x < 170 || p.x > W - 170 || p.y > 430) {
      const dx = p.x < W / 2 ? 1 : -1;
      const jump = p.vy > 40 && p.jumps > 0;
      return { dx, jump, special: p.y > 430 && p.specCd <= 0 };
    }
    const target = state.players.filter((o) => o !== p && o.stocks > 0).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
    if (!target) return { dx: 0 };

    const relX = target.x - p.x;
    const relY = target.y - p.y;
    const absDx = Math.abs(relX);
    const dist = Math.hypot(relX, relY);

    if (p.aiTimer <= 0) {
      p.aiTimer = 0.16 + Math.random() * 0.14;
      if (absDx < 36 && Math.abs(relY) < 55) {
        // Too close: back off or cross-up instead of sticking to the player.
        p.aiMove = relX >= 0 ? -1 : 1;
        if (p.x < 200) p.aiMove = 1;
        if (p.x > W - 200) p.aiMove = -1;
      } else if (absDx > 60) {
        p.aiMove = relX > 0 ? 1 : -1;
      } else {
        // Ideal strike range: hold spacing or micro-step.
        p.aiMove = Math.random() < 0.35 ? (relX > 0 ? 1 : -1) : 0;
      }
    }

    const dx = p.aiMove ?? 0;
    const jump = (relY < -55 && p.grounded && Math.random() < 0.06) || (absDx < 32 && Math.abs(relY) < 40 && p.grounded && Math.random() < 0.08);
    const down = relY > 70 && p.grounded && Math.random() < 0.04;
    const close = dist < 64;
    const mid = dist < 220;
    let light = false, heavy = false, special = false;
    if (p.aiAtkCd <= 0) {
      if (close && Math.random() < cfg.aggro * 1.4) {
        if (target.dmg > 65 && Math.random() < 0.45) heavy = true;
        else light = true;
        p.aiAtkCd = 0.22 + (1 - cfg.aggro) * 0.35;
      } else if (mid && p.specCd <= 0 && Math.random() < cfg.aggro * 0.8) {
        special = true;
        p.aiAtkCd = 0.4;
      }
    }
    const shield = close && target.atkTimer > 0 && p.grounded && Math.random() < cfg.aggro * 0.5;
    return { dx, down, jump, light, heavy, special, shield };
  }

  function stepStageGimmick(dt) {
    // Moving platforms
    for (const pl of state.plats) {
      if (pl.moving) {
        const nx = pl.baseX + Math.sin(state.time * pl.spd) * pl.range;
        pl.dx = nx - pl.x;
        pl.x = nx;
      }
    }
    const id = state.stageId;
    state.hazardTimer -= dt;
    if (id === "cyber_roof") {
      if (state.hazardTimer <= 0) {
        state.hazardTimer = 5.5;
        const side = Math.random() < 0.5 ? 165 : 735;
        state.hazards.push({ kind: "surge", x: side, y: 380, w: 60, t: 1.4, active: false });
      }
    } else if (id === "airship") {
      state.windX = Math.sin(state.time * 0.7) * 140;
      if (state.hazardTimer <= 0) {
        state.hazardTimer = 4.8;
        const x = 220 + Math.random() * 520;
        state.hazards.push({ kind: "cannon", x, y: 415, t: 1.5 });
      }
    } else if (id === "volcano") {
      state.lavaY = H + 30 - Math.max(0, Math.sin(state.time * 0.45)) * 120;
      if (state.hazardTimer <= 0) {
        state.hazardTimer = 5.0;
        state.hazards.push({ kind: "geyser", x: 480, y: 420, t: 1.3 });
      }
    } else if (id === "lab") {
      state.gravityScale = Math.sin(state.time * 0.5) > 0.3 ? 0.52 : 1.0;
      if (state.hazardTimer <= 0) {
        state.hazardTimer = 5.2;
        state.hazards.push({ kind: "laser", x: 200 + Math.random() * 560, t: 1.4 });
      }
    } else if (id === "military") {
      if (state.hazardTimer <= 0 && state.crates.length < 2) {
        state.hazardTimer = 6.0;
        state.crates.push({ x: 240 + Math.random() * 480, y: 120, vy: 0, hp: 2 });
      }
    }

    for (let i = state.hazards.length - 1; i >= 0; i--) {
      const h = state.hazards[i];
      h.t -= dt;
      if (h.t <= 0) {
        if (h.kind === "surge") {
          for (const p of state.players) if (p.stocks > 0 && p.x >= h.x && p.x <= h.x + h.w && p.y > 350) applyHit(p, null, 12, 260, -Math.PI / 2);
          addBurst(h.x + 30, 395, "#38bdf8", 12);
        } else if (h.kind === "cannon" || h.kind === "geyser") {
          for (const p of state.players) if (p.stocks > 0 && Math.hypot(p.x - h.x, p.y - h.y) < 70) applyHit(p, null, 16, 330, p.x > h.x ? -0.6 : Math.PI + 0.6);
          addBurst(h.x, h.y - 16, "#ff5500", 18);
        } else if (h.kind === "laser") {
          for (const p of state.players) if (p.stocks > 0 && Math.abs(p.x - h.x) < 28) applyHit(p, null, 13, 270, p.x > h.x ? -0.4 : Math.PI + 0.4);
          addBurst(h.x, 300, "#34d399", 14);
        }
        state.hazards.splice(i, 1);
      }
    }

    for (let i = state.crates.length - 1; i >= 0; i--) {
      const cr = state.crates[i];
      cr.vy += 600 * dt;
      cr.y += cr.vy * dt;
      if (cr.y >= 415) { cr.y = 415; cr.vy = 0; }
      if (cr.hp <= 0) {
        const near = state.players.filter((p) => p.stocks > 0).sort((a, b) => Math.hypot(a.x - cr.x, a.y - cr.y) - Math.hypot(b.x - cr.x, b.y - cr.y))[0];
        if (near) {
          near.dmg = Math.max(0, near.dmg - 25);
          addCallout(near.x, near.y - 45, "-25% HEAL!", "#34d399");
        }
        addBurst(cr.x, cr.y - 12, "#fbbf24", 12);
        state.crates.splice(i, 1);
      }
    }
  }

  function stepSim(dt) {
    if (state.phase !== "playing") return;
    if (state.introTimer > 0) {
      state.introTimer = Math.max(0, state.introTimer - dt);
      readLocalInput(true); // flush buffered presses during countdown
      return;
    }
    state.time += dt;
    state.roundTime = Math.max(0, state.roundTime - dt);
    stepStageGimmick(dt);

    const me = state.ctx?.me;
    const localInp = readLocalInput();
    // The sim consumes button presses, so keep them for the next message to the host: otherwise a
    // joiner's jump or attack press is used up locally and never sent (the host's snapshot then undoes it).
    if (state.ctx && !state.ctx.isHost) {
      const l = state.inputLatch || (state.inputLatch = {});
      for (const k of ["jump", "light", "heavy", "special", "super"]) if (localInp[k]) l[k] = true;
    }
    for (const p of state.players) {
      if (p.stocks <= 0) continue;
      if (p.isBot) stepFighter(p, stepBotAI(p, dt), dt);
      else if (p.id === me) stepFighter(p, localInp, dt);
      else {
        const ri = state.remoteInputs.get(p.id) || {};
        // No word from this player for a while (lost message): stop their movement rather than let it run on.
        if (ri.at && Date.now() - ri.at > 600) { ri.dx = 0; ri.up = false; ri.down = false; ri.shield = false; }
        stepFighter(p, ri, dt);
        if (ri) { ri.jump = false; ri.light = false; ri.heavy = false; ri.special = false; ri.super = false; }
      }
    }

    for (let i = state.projs.length - 1; i >= 0; i--) {
      const pr = state.projs[i];
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.life -= dt;
      let hit = false;
      for (const o of state.players) {
        if (o.id !== pr.owner && o.stocks > 0 && Math.hypot(o.x - pr.x, o.y - 18 - pr.y) < 42) {
          const att = state.players.find((x) => x.id === pr.owner);
          applyHit(o, att, pr.dmg, pr.kb, pr.vx > 0 ? -0.45 : Math.PI + 0.45);
          hit = true;
          break;
        }
      }
      if (hit || pr.life <= 0 || pr.x < -40 || pr.x > W + 40) state.projs.splice(i, 1);
    }

    const alive = state.players.filter((p) => p.stocks > 0);
    if (state.ctx?.isHost && ((state.players.length > 1 && alive.length <= 1) || state.roundTime <= 0)) {
      const win = alive.length === 1 ? alive[0] : alive.sort((a, b) => (b.stocks - a.stocks) || (a.dmg - b.dmg))[0];
      finishRound(win || null);
    }
  }

  function finishRound(winner) {
    state.phase = "round_end";
    state.winner = winner ? { id: winner.id, name: winner.name, kos: winner.kos } : null;
    window.BeaconSfx?.startBgm("victory");
    window.BeaconSfx?.play(state.winner && state.winner.id === state.ctx?.me ? "win" : "lose");
    awardBeacons();
    if (state.ctx?.isHost) {
      state.ctx.sendApp({ app: "brawl", action: "round-end", host: state.ctx.host, winner: state.winner });
    }
    renderOverlay();
  }

  function awardBeacons() {
    if (state.awarded) return;
    state.awarded = true;
    const me = state.ctx?.me;
    const myP = state.players.find((p) => p.id === me);
    if (!myP) return;
    const won = state.winner && state.winner.id === me;
    const earned = (won ? 40 : 8) + (myP.kos || 0) * 8;
    state.save.beacons += earned;
    if (won) state.save.wins += 1;
    state.save.kos += (myP.kos || 0);
    writeSave(state.save);
    const loyHero = myP.charId || state.save.brawlChar || "renji";
    const loyXp = (won ? 65 : 30) + (myP.kos || 0) * 8;
    const loy = window.BeaconCosmetics?.addLoyalty?.(loyHero, { xp: loyXp, won: !!won });
    window.BeaconCosmetics?.recordBrawlStat?.({ wins: won ? 1 : 0, kos: myP.kos || 0 });
    const badge = state.box?.querySelector("#brawl-beacons");
    if (badge) badge.textContent = `✦ ${state.save.beacons}`;
    const loyNote = loy?.leveledUp ? ` · ★ Loyalty Lv.${loy.level}!` : (loy ? ` · +${loyXp} Loyalty XP` : "");
    state.ctx?.toast?.(`+${earned} ✦ Beacons${won ? " (Victory!)" : ""}${loyNote}`);
  }

  function readLocalInput(consume = true) {
    if (window.BeaconInput) {
      const p = window.BeaconInput.poll("brawl", state.keys, consume);
      const superCombo = (p.pressed.heavy && p.held.special) || (p.pressed.special && p.held.heavy)
        || (p.pressed.light && p.held.heavy) || (p.pressed.heavy && p.held.light);
      const superPressed = state.keys.has("KeyF") || state.keys.has("KeyR") || superCombo;
      if (consume) { state.keys.delete("KeyF"); state.keys.delete("KeyR"); }
      return {
        dx: (p.held.right ? 1 : 0) - (p.held.left ? 1 : 0),
        up: !!p.held.up || state.keys.has("ArrowUp") || state.keys.has("KeyW"),
        down: !!p.held.down,
        shield: !!p.held.shield,
        jump: !!p.pressed.jump,
        light: !superCombo && !!p.pressed.light,
        heavy: !superCombo && !!p.pressed.heavy,
        special: !superCombo && !!p.pressed.special,
        super: !!superPressed,
      };
    }
    const k = state.keys;
    let dx = 0;
    if (k.has("ArrowLeft") || k.has("KeyA")) dx -= 1;
    if (k.has("ArrowRight") || k.has("KeyD")) dx += 1;
    const inp = {
      dx,
      up: k.has("ArrowUp") || k.has("KeyW"),
      down: k.has("ArrowDown") || k.has("KeyS"),
      shield: k.has("ShiftLeft") || k.has("ShiftRight"),
      jump: k.has("Space") || k.has("ArrowUp") || k.has("KeyW"),
      light: k.has("KeyE"),
      heavy: k.has("KeyQ"),
      special: k.has("KeyC"),
      super: k.has("KeyF") || k.has("KeyR"),
    };
    if (consume) {
      k.delete("Space"); k.delete("ArrowUp"); k.delete("KeyW");
      k.delete("KeyE"); k.delete("KeyQ"); k.delete("KeyC");
      k.delete("KeyF"); k.delete("KeyR");
    }
    return inp;
  }

  function renderStageBg(c, st, now) {
    const t = now / 1000;
    const bg = STAGE_BGS[st.id];
    if (bg && bg.complete && bg.naturalWidth > 0) {
      c.drawImage(bg, 0, 0, W, H);
    } else {
      const grad = c.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, st.sky1);
      grad.addColorStop(1, st.sky2);
      c.fillStyle = grad;
      c.fillRect(0, 0, W, H);
    }

    if (st.id === "cyber_roof") {
      // 1. Flickering neon billboard halos aligned to skyline signs
      c.save();
      c.globalCompositeOperation = "lighter";
      const signs = [
        [305, 155, 42, "56,189,248", 3.1],
        [265, 165, 28, "232,121,249", 4.7],
        [373, 158, 30, "251,146,60", 2.3],
        [270, 233, 30, "244,114,182", 5.2],
        [598, 156, 36, "56,189,248", 3.9],
        [746, 178, 28, "244,63,94", 6.1],
      ];
      for (const [sx, sy, sr, rgb, freq] of signs) {
        const pulse = 0.08 + 0.07 * Math.sin(t * freq) + (Math.sin(t * freq * 5.3) > 0.94 ? 0.07 : 0);
        const rg = c.createRadialGradient(sx, sy, 2, sx, sy, sr);
        rg.addColorStop(0, `rgba(${rgb},${pulse.toFixed(3)})`);
        rg.addColorStop(1, `rgba(${rgb},0)`);
        c.fillStyle = rg;
        c.beginPath(); c.arc(sx, sy, sr, 0, Math.PI * 2); c.fill();
      }
      // 2. Distant flying traffic streaks cruising across skyline
      for (let i = 0; i < 6; i++) {
        const dir = i % 2 === 0 ? 1 : -1;
        const spd = 75 + (i * 23) % 85;
        const x = dir > 0 ? ((t * spd + i * 190) % (W + 120)) - 60 : W + 60 - ((t * spd + i * 170) % (W + 120));
        const y = 78 + (i * 26) % 130;
        c.strokeStyle = i % 3 === 0 ? "rgba(56,189,248,0.65)" : i % 3 === 1 ? "rgba(244,114,182,0.55)" : "rgba(251,191,36,0.55)";
        c.lineWidth = 2;
        c.beginPath(); c.moveTo(x, y); c.lineTo(x - dir * 28, y + dir * 2); c.stroke();
      }
      c.restore();

      // 3. Rising steam wisps from rooftop AC vents
      for (const [vx, vy] of [[96, 162], [778, 376]]) {
        for (let k = 0; k < 5; k++) {
          const p = (t * 0.45 + k * 0.2) % 1;
          c.fillStyle = `rgba(186,210,245,${((1 - p) * 0.18).toFixed(3)})`;
          c.beginPath();
          c.arc(vx + Math.sin(t * 2 + k) * 8 + p * 14, vy - p * 48, 6 + p * 14, 0, Math.PI * 2);
          c.fill();
        }
      }

      // 4. Slanted neon rain streaks + wet rooftop ripples
      c.strokeStyle = "rgba(147,197,253,0.34)"; c.lineWidth = 1.2;
      for (let r = 0; r < 52; r++) {
        const rx = ((r * 37 + now * 0.22) % (W + 40)) - 20;
        const ry = (r * 67 + now * 0.85) % H;
        c.beginPath(); c.moveTo(rx, ry); c.lineTo(rx - 6, ry + 16); c.stroke();
      }
      c.strokeStyle = "rgba(125,211,252,0.28)"; c.lineWidth = 1;
      for (let p = 0; p < 8; p++) {
        const prog = (t * 1.4 + p * 0.13) % 1;
        const rx = 140 + (p * 97) % 660, ry = 445 + (p * 29) % 58;
        c.globalAlpha = (1 - prog) * 0.5;
        c.beginPath(); c.ellipse(rx, ry, 2 + prog * 11, 1 + prog * 3, 0, 0, Math.PI * 2); c.stroke();
      }
      c.globalAlpha = 1;
    } else if (st.id === "airship") {
      // 1. Giant spinning brass propellers at left (122, 148) & right (848, 150) engines
      for (const [px, py, rad, dir] of [[122, 148, 118, 1], [848, 150, 114, -1]]) {
        c.save();
        c.translate(px, py);
        c.rotate(t * 18 * dir);
        for (let b = 0; b < 4; b++) {
          c.rotate(Math.PI / 2);
          const bg2 = c.createLinearGradient(0, 0, rad, 0);
          bg2.addColorStop(0, "rgba(251,191,36,0.28)");
          bg2.addColorStop(0.7, "rgba(254,240,138,0.16)");
          bg2.addColorStop(1, "rgba(251,191,36,0)");
          c.fillStyle = bg2;
          c.beginPath(); c.moveTo(14, -6); c.lineTo(rad, -22); c.lineTo(rad, 22); c.lineTo(14, 6); c.closePath(); c.fill();
        }
        c.strokeStyle = `rgba(253,224,71,${(0.16 + 0.08 * Math.sin(t * 24)).toFixed(3)})`;
        c.lineWidth = 2;
        c.beginPath(); c.arc(0, 0, rad - 4, 0, Math.PI * 2); c.stroke();
        c.restore();
      }
      // 2. Drifting sunset clouds & wind streaks (intensifies with crosswind gimmick)
      const windBoost = 1 + Math.abs(state.windX) / 140;
      const windDir = state.windX < -10 ? -1 : 1;
      for (let i = 0; i < 6; i++) {
        const cx = ((i * 210 + t * 28 * windBoost * windDir) % (W + 220) + W + 220) % (W + 220) - 110;
        const cy = 220 + (i * 31) % 135;
        c.fillStyle = "rgba(255,196,172,0.10)";
        c.beginPath(); c.ellipse(cx, cy, 85 + (i % 3) * 25, 18, 0, 0, Math.PI * 2); c.fill();
      }
      c.strokeStyle = Math.abs(state.windX) > 20 ? "rgba(254,243,199,0.42)" : "rgba(255,220,195,0.16)";
      c.lineWidth = Math.abs(state.windX) > 20 ? 2 : 1;
      for (let w = 0; w < 18; w++) {
        const wx = ((w * 79 + t * 260 * windBoost * windDir) % (W + 140) + W + 140) % (W + 140) - 70;
        const wy = 45 + (w * 53) % 380;
        c.beginPath(); c.moveTo(wx, wy); c.lineTo(wx + windDir * (26 + windBoost * 16), wy); c.stroke();
      }
    } else if (st.id === "volcano") {
      // 1. Flowing lava waterfall shimmer & splash sparks at (335, 180..352) & (202, 175..265)
      c.save();
      c.globalCompositeOperation = "lighter";
      for (let i = 0; i < 10; i++) {
        const p = (t * 0.9 + i * 0.1) % 1;
        c.fillStyle = `rgba(254,240,138,${(0.35 * (1 - Math.abs(p - 0.5) * 1.4)).toFixed(3)})`;
        c.fillRect(329 + ((i * 5) % 10), 182 + p * 165, 3, 16);
      }
      const sp = 0.22 + 0.12 * Math.sin(t * 9);
      const sg = c.createRadialGradient(335, 352, 2, 335, 352, 34);
      sg.addColorStop(0, `rgba(254,240,138,${sp.toFixed(3)})`);
      sg.addColorStop(1, "rgba(234,88,12,0)");
      c.fillStyle = sg;
      c.beginPath(); c.arc(335, 352, 34, 0, Math.PI * 2); c.fill();

      // 2. Pulsing magma lake heat glow
      const glow = 0.08 + 0.06 * Math.sin(t * 3.2);
      const mg = c.createLinearGradient(0, 320, 0, 440);
      mg.addColorStop(0, "rgba(255,90,0,0)");
      mg.addColorStop(0.55, `rgba(255,115,0,${glow.toFixed(3)})`);
      mg.addColorStop(1, "rgba(255,60,0,0)");
      c.fillStyle = mg;
      c.fillRect(140, 320, 680, 120);

      // 3. 42 rising glowing ember sparks across the caldera
      for (let e = 0; e < 42; e++) {
        const prog = (t * (0.18 + (e % 5) * 0.04) + e * 0.097) % 1;
        const ex = (e * 53 + Math.sin(t * 2.2 + e) * 28 + W) % W;
        const ey = H - prog * (H + 20);
        c.fillStyle = e % 3 === 0 ? "rgba(254,240,138,0.85)" : "rgba(251,146,60,0.75)";
        c.fillRect(ex, ey, 2 + (e % 2), 2 + (e % 3));
      }
      c.restore();

      // 4. Live rising molten lava surge with animated glowing surface waves
      if (state.lavaY < H + 20) {
        const lg = c.createLinearGradient(0, state.lavaY, 0, H + 40);
        lg.addColorStop(0, "rgba(254,240,138,0.92)");
        lg.addColorStop(0.14, "rgba(249,115,22,0.92)");
        lg.addColorStop(1, "rgba(185,28,28,0.95)");
        c.fillStyle = lg;
        c.beginPath();
        c.moveTo(0, H + 40);
        for (let x = 0; x <= W; x += 24) {
          c.lineTo(x, state.lavaY + Math.sin(x * 0.03 + t * 5) * 4);
        }
        c.lineTo(W, H + 40);
        c.closePath();
        c.fill();
      }
    } else if (st.id === "lab") {
      // 1. Rising bubbles inside all 9 stasis containment tubes
      const tubes = [
        [159, 225, 360, 26], [252, 235, 355, 22], [402, 250, 340, 16], [451, 260, 335, 14], [482, 270, 330, 10],
        [644, 270, 330, 10], [686, 260, 335, 14], [732, 248, 342, 18], [826, 235, 360, 24],
      ];
      for (let ti = 0; ti < tubes.length; ti++) {
        const [tx, ty0, ty1, tw] = tubes[ti];
        for (let b = 0; b < 4; b++) {
          const p = (t * (0.28 + (b % 3) * 0.08) + ti * 0.17 + b * 0.25) % 1;
          const bx = tx + Math.sin(t * 3 + ti + b) * (tw * 0.35);
          const by = ty1 - p * (ty1 - ty0);
          c.fillStyle = `rgba(167,243,208,${(0.55 * (1 - p * 0.5)).toFixed(3)})`;
          c.beginPath(); c.arc(bx, by, 1.5 + (b % 2), 0, Math.PI * 2); c.fill();
        }
      }
      // 2. Flickering cyan holographic monitors with scrolling scanlines
      c.save();
      c.globalCompositeOperation = "lighter";
      for (const [hx, hy, hw, hh, ph] of [[186, 128, 82, 62, 1], [385, 128, 76, 52, 2.3], [642, 160, 82, 60, 3.7], [614, 294, 74, 38, 4.9]]) {
        const sy = hy + ((t * 36 + ph * 19) % hh);
        c.fillStyle = `rgba(103,232,249,${(0.12 + 0.06 * Math.sin(t * 8 + ph)).toFixed(3)})`;
        c.fillRect(hx, sy, hw, 3);
      }
      // 3. Blinking ceiling warning lights
      for (const [lx, ly, col, freq] of [[301, 35, "251,146,60", 3.2], [678, 35, "239,68,68", 4.8], [760, 35, "239,68,68", 4.8], [276, 72, "239,68,68", 2.6]]) {
        const a = Math.max(0, Math.sin(t * freq)) * 0.35;
        if (a > 0.02) {
          const rg = c.createRadialGradient(lx, ly, 1, lx, ly, 24);
          rg.addColorStop(0, `rgba(${col},${a.toFixed(3)})`);
          rg.addColorStop(1, `rgba(${col},0)`);
          c.fillStyle = rg;
          c.beginPath(); c.arc(lx, ly, 24, 0, Math.PI * 2); c.fill();
        }
      }
      c.restore();
      // 4. Drifting low-floor cryo mist + anti-gravity upward energy motes
      for (let m = 0; m < 6; m++) {
        const mx = ((m * 180 + t * 18) % (W + 180)) - 90;
        c.fillStyle = "rgba(94,234,212,0.06)";
        c.beginPath(); c.ellipse(mx, 428 + (m % 2) * 14, 110, 18, 0, 0, Math.PI * 2); c.fill();
      }
      if (state.gravityScale < 1) {
        c.fillStyle = "rgba(52,211,153,0.09)";
        c.fillRect(0, 0, W, H);
        for (let g = 0; g < 22; g++) {
          const gy = H - ((t * 140 + g * 41) % H);
          const gx = (g * 47 + Math.sin(t * 2 + g) * 16 + W) % W;
          c.fillStyle = "rgba(110,231,183,0.65)";
          c.fillRect(gx, gy, 3, 8);
        }
      }
    } else if (st.id === "military") {
      // 1. Sweeping volumetric searchlight beams across the stormy night sky
      c.save();
      c.globalCompositeOperation = "lighter";
      const beams = [
        [710, 290, -0.55, 0.38, 1.1],
        [860, 310, -0.75, 0.32, 0.85],
        [105, 220, 0.45, 0.34, 1.3],
      ];
      for (const [bx, by, baseAng, amp, spd] of beams) {
        const ang = baseAng + Math.sin(t * spd) * amp;
        const dx = Math.sin(ang) * 460;
        const bg3 = c.createLinearGradient(bx, by, bx + dx, 0);
        bg3.addColorStop(0, "rgba(226,232,240,0.18)");
        bg3.addColorStop(1, "rgba(148,163,184,0)");
        c.fillStyle = bg3;
        c.beginPath();
        c.moveTo(bx - 6, by);
        c.lineTo(bx + dx - 54, 0);
        c.lineTo(bx + dx + 54, 0);
        c.lineTo(bx + 6, by);
        c.closePath();
        c.fill();
      }
      // 2. Blinking red aviation beacons on radar antennas & watchtowers
      const blink = Math.sin(t * 4.5) > 0.15;
      if (blink) {
        for (const [rx, ry] of [[142, 65], [294, 86], [405, 118], [468, 95], [532, 165], [70, 102], [708, 128]]) {
          const rg = c.createRadialGradient(rx, ry, 1, rx, ry, 14);
          rg.addColorStop(0, "rgba(248,113,113,0.9)");
          rg.addColorStop(1, "rgba(239,68,68,0)");
          c.fillStyle = rg;
          c.beginPath(); c.arc(rx, ry, 14, 0, Math.PI * 2); c.fill();
        }
      }
      // 3. Warm amber tarmac & hangar floodlight glow pulses
      for (const [lx, ly, lr] of [[111, 282, 42], [667, 282, 42], [332, 202, 28], [465, 202, 28]]) {
        const a = 0.12 + 0.04 * Math.sin(t * 6 + lx);
        const lg = c.createRadialGradient(lx, ly, 2, lx, ly, lr);
        lg.addColorStop(0, `rgba(251,191,36,${a.toFixed(3)})`);
        lg.addColorStop(1, "rgba(251,191,36,0)");
        c.fillStyle = lg;
        c.beginPath(); c.arc(lx, ly, lr, 0, Math.PI * 2); c.fill();
      }
      c.restore();

      // 4. Stormy rain & low tarmac mist
      c.strokeStyle = "rgba(186,204,226,0.22)"; c.lineWidth = 1;
      for (let r = 0; r < 34; r++) {
        const rx = ((r * 43 + now * 0.28) % (W + 40)) - 20;
        const ry = (r * 73 + now * 0.9) % H;
        c.beginPath(); c.moveTo(rx, ry); c.lineTo(rx - 7, ry + 15); c.stroke();
      }
    }

    // Platforms (themed metallic bevel + glowing accent trim + hover thrusters on moving platforms)
    const accent = st.id === "cyber_roof" ? "#38bdf8" : st.id === "volcano" ? "#f97316" : st.id === "lab" ? "#34d399" : st.id === "airship" ? "#fbbf24" : "#cbd5e1";
    for (const pl of state.plats) {
      if (pl.moving) {
        // Animated hover-drone thrusters underneath moving platform
        const fLen = 10 + Math.sin(t * 32) * 4;
        for (const tx of [pl.x + 18, pl.x + pl.w - 18]) {
          c.fillStyle = "rgba(56,189,248,0.75)";
          c.beginPath(); c.moveTo(tx - 6, pl.y + pl.h); c.lineTo(tx, pl.y + pl.h + fLen); c.lineTo(tx + 6, pl.y + pl.h); c.closePath(); c.fill();
        }
      }
      c.fillStyle = pl.solid ? "rgba(15,23,42,0.88)" : "rgba(30,41,59,0.84)";
      c.fillRect(pl.x, pl.y, pl.w, pl.h);
      c.fillStyle = accent;
      c.fillRect(pl.x, pl.y, pl.w, 3);
      c.fillStyle = "rgba(255,255,255,0.22)";
      c.fillRect(pl.x, pl.y + 3, pl.w, 2);
      c.strokeStyle = "#0b0d17"; c.lineWidth = 2;
      c.strokeRect(pl.x, pl.y, pl.w, pl.h);
    }

    // Hazards
    for (const h of state.hazards) {
      c.save();
      if (h.kind === "surge") {
        c.fillStyle = "rgba(56,189,248,0.35)"; c.fillRect(h.x, 385, h.w, 25);
      } else if (h.kind === "cannon" || h.kind === "geyser") {
        c.strokeStyle = "#ff5500"; c.lineWidth = 3;
        c.beginPath(); c.arc(h.x, h.y - 12, 24, 0, Math.PI * 2); c.stroke();
      } else if (h.kind === "laser") {
        c.fillStyle = "rgba(52,211,153,0.28)"; c.fillRect(h.x - 16, 0, 32, 415);
      }
      c.restore();
    }
    for (const cr of state.crates) {
      c.fillStyle = "#b45309"; c.fillRect(cr.x - 14, cr.y - 28, 28, 28);
      c.strokeStyle = "#fbbf24"; c.lineWidth = 2; c.strokeRect(cr.x - 14, cr.y - 28, 28, 28);
    }
  }

  function renderCanvas(now) {
    const canvas = state.canvas;
    if (!canvas) return;
    const c = canvas.getContext("2d");
    const dt = Math.min(0.05, (now - (state.lastFrame || now)) / 1000);
    state.lastFrame = now;

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.life -= dt;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.callouts.length - 1; i >= 0; i--) {
      const co = state.callouts[i];
      co.y -= 35 * dt; co.life -= dt;
      if (co.life <= 0) state.callouts.splice(i, 1);
    }

    const st = activeStage();
    renderStageBg(c, st, now);

    // Projectiles (32-bit VFX sprites with glowing-orb fallback)
    for (const pr of state.projs) {
      const drawn = pr.charId && window.BeaconCosmetics?.drawProjectile?.(c, pr.charId, pr.x, pr.y, pr.vx >= 0 ? 1 : -1, 56, now);
      if (!drawn) {
        c.fillStyle = pr.col; c.beginPath(); c.arc(pr.x, pr.y, 9, 0, Math.PI * 2); c.fill();
        c.fillStyle = "#fff"; c.beginPath(); c.arc(pr.x, pr.y, 4, 0, Math.PI * 2); c.fill();
      }
    }

    // Fighters (4-row 32-bit sprite sheets: Row 0 Idle/Walk, Row 1 Light, Row 2 Heavy, Row 3 Special)
    for (const p of state.players) {
      if (p.stocks <= 0) continue;
      if (p.invuln > 0 && Math.floor(now / 80) % 2 === 0) continue;
      const cid = SPRITE_SHEETS[p.charId] ? p.charId : "renji";
      const cos = window.BeaconCosmetics?.getSprite?.(cid, p.costumeId || (p.id === state.ctx?.me ? window.BeaconCosmetics?.getEquippedCostume?.(cid) : "default"));
      const sheet = cos?.img || SPRITE_SHEETS[cid];
      const frames = cos?.frames || SPRITE_FRAMES[cid];
      const baseH = frames[0][0][3];
      const scale = (88 * (cos?.scale || 1)) / baseH;
      let rowIdx = 0;
      let frameIdx = 0;
      const idleN = cos?.idleN || 4;
      if (p.shield && frames[5]?.length) {
        rowIdx = 5;
        frameIdx = 0;
      } else if (p.pose === "hurt") {
        if (frames[5]?.length >= 3) { rowIdx = 5; frameIdx = p.vy < -180 ? 3 : 1; }
        else { rowIdx = 0; frameIdx = 1; }
      } else if (p.pose === "attack" || p.pose === "special") {
        const kindRow = { light: 1, heavy: 2, special: 3, slam: 6, air: 6, sweep: 7, special2: 8, super: 9 };
        const kindDur = { light: 0.36, heavy: 0.6, special: 0.5, slam: 0.5, air: 0.38, sweep: 0.44, special2: 0.52, super: 0.72 };
        const wanted = kindRow[p.atkKind] ?? (p.pose === "special" ? 3 : 1);
        rowIdx = frames[wanted]?.length ? wanted : (p.pose === "special" ? 3 : 1);
        const dur = kindDur[p.atkKind] || 0.45;
        const frac = 1 - Math.max(0, p.atkTimer) / dur;
        const rowLen = frames[rowIdx].length;
        frameIdx = Math.min(rowLen - 1, Math.max(0, Math.floor(frac * rowLen)));
      } else if (p.pose === "jump") {
        if (frames[4]?.length >= 4) {
          rowIdx = 4;
          frameIdx = p.vy < -120 ? 1 : p.vy > 120 ? 3 : 2;
        } else {
          rowIdx = 0;
          frameIdx = frames[0].length - 1;
        }
      } else if (p.pose === "run") {
        rowIdx = 0;
        const wStart = Math.min(idleN, frames[0].length - 1);
        const wLen = Math.max(1, frames[0].length - wStart);
        const seq = wLen === 3 ? [0, 1, 2, 1] : Array.from({ length: wLen }, (_, i) => i);
        frameIdx = wStart + (seq[Math.floor(now / 110) % seq.length] % wLen);
      } else {
        rowIdx = 0;
        frameIdx = Math.floor(now / 180) % Math.max(1, Math.min(idleN, frames[0].length));
      }
      const [sx, sy, sw, sh, ax] = frames[rowIdx][frameIdx];
      c.save();
      c.translate(p.x, p.y);
      if (p.dir < 0) c.scale(-1, 1);
      if (p.pose === "hurt") c.rotate(-0.18);
      if (sheet && sheet.complete && sheet.naturalWidth > 0) {
        c.imageSmoothingEnabled = true;
        c.drawImage(sheet, sx, sy, sw, sh, -ax * scale, -sh * scale + 2, sw * scale, sh * scale);
      }
      c.restore();
      if (p.shield) {
        c.strokeStyle = "rgba(96,165,250,0.85)"; c.lineWidth = 3;
        c.beginPath(); c.arc(p.x, p.y - 38, 36, 0, Math.PI * 2); c.stroke();
      }
      c.font = "bold 11px sans-serif"; c.textAlign = "center"; c.fillStyle = "#fff";
      c.fillText(p.name, p.x, p.y - 96);
      if (p.id === state.ctx?.me) {
        // White ring under your fighter and a YOU marker over the name
        c.save();
        c.strokeStyle = "#ffffff"; c.lineWidth = 2.5; c.globalAlpha = 0.9;
        c.beginPath(); c.ellipse(p.x, p.y + 2, 28, 8, 0, 0, Math.PI * 2); c.stroke();
        c.fillStyle = "#ffffff"; c.fillText("▼ YOU", p.x, p.y - 110);
        c.restore();
      }
    }

    for (const pt of state.particles) {
      if (pt.vfxShape && pt.vfxShape !== "spark" && window.BeaconCosmetics?.drawVfxParticle) {
        window.BeaconCosmetics.drawVfxParticle(c, { x: pt.x, y: pt.y, color: pt.col, size: pt.r * 1.15, life: pt.life, maxLife: pt.max, vfxShape: pt.vfxShape, rot: pt.rot });
      } else {
        c.save(); c.globalAlpha = Math.max(0, pt.life / pt.max);
        c.fillStyle = pt.col; c.beginPath(); c.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2); c.fill(); c.restore();
      }
    }
    if (state.sparks) {
      for (let i = state.sparks.length - 1; i >= 0; i--) {
        const spk = state.sparks[i];
        spk.life -= dt;
        if (spk.life <= 0) { state.sparks.splice(i, 1); continue; }
        const prog = 1 - Math.max(0, Math.min(1, spk.life / spk.max));
        const drawnPack = spk.key === "hit_spark" && window.BeaconCosmetics?.drawVfxImpact?.(c, spk.x, spk.y, 88, prog);
        if (!drawnPack) {
          c.save();
          c.globalAlpha = Math.min(1, spk.life / spk.max * 1.4);
          window.BeaconCosmetics?.drawVfx?.(c, spk.key, spk.x, spk.y, 1, 64, now);
          c.restore();
        }
      }
    }
    for (const co of state.callouts) {
      c.save(); c.globalAlpha = Math.max(0, co.life / co.max);
      c.font = "900 16px sans-serif"; c.textAlign = "center"; c.lineWidth = 4; c.strokeStyle = "#0b0d17";
      c.strokeText(co.text, co.x, co.y); c.fillStyle = co.col; c.fillText(co.text, co.x, co.y); c.restore();
    }

    // Bottom Smash-style % & Stock HUD
    if (state.phase === "playing") {
      const n = Math.max(1, state.players.length);
      const cw = Math.min(180, (W - 40) / n - 8);
      const sx = (W - (n * cw + (n - 1) * 8)) / 2;
      state.players.forEach((p, i) => {
        const ch = CHARACTERS.find((x) => x.id === p.charId) || CHARACTERS[0];
        const x = sx + i * (cw + 8), y = H - 56;
        c.fillStyle = "rgba(10,12,20,0.84)"; c.beginPath(); c.roundRect(x, y, cw, 48, 8); c.fill();
        c.strokeStyle = ch.color; c.lineWidth = 2; c.stroke();
        c.font = "bold 12px sans-serif"; c.textAlign = "left"; c.fillStyle = "#fff";
        c.fillText(`${p.name}`, x + 10, y + 17);
        c.fillStyle = ch.color; c.fillText("●".repeat(Math.max(0, p.stocks)), x + 10, y + 36);
        c.font = "900 22px sans-serif"; c.textAlign = "right";
        c.fillStyle = p.dmg >= 120 ? "#ff4f6d" : p.dmg >= 60 ? "#fbbf24" : "#fff";
        c.fillText(`${p.dmg}%`, x + cw - 10, y + 32);
        // Super Art Meter bar
        const sm = Math.min(100, p.superMeter || 0);
        c.fillStyle = "rgba(255,255,255,0.12)";
        c.fillRect(x + 8, y + 41, cw - 16, 4);
        c.fillStyle = sm >= 100 ? (Math.floor(now / 160) % 2 === 0 ? "#fde047" : "#fff") : ch.color;
        c.fillRect(x + 8, y + 41, ((cw - 16) * sm) / 100, 4);
        if (sm >= 100) {
          c.font = "bold 9px sans-serif"; c.textAlign = "center"; c.fillStyle = "#fde047";
          c.fillText("⚡ SUPER [F]", x + cw / 2, y - 4);
        }
      });

      if (state.introTimer > 0) {
        c.save();
        c.fillStyle = "rgba(8, 10, 18, 0.82)"; c.fillRect(0, 0, W, H);
        const count = Math.max(1, state.players.length);
        const cardW = Math.min(200, (W - 60) / count - 12);
        const startX = (W - (count * cardW + (count - 1) * 12)) / 2;
        state.players.forEach((p, idx) => {
          const ch = CHARACTERS.find((x) => x.id === p.charId) || CHARACTERS[0];
          const px = startX + idx * (cardW + 12), py = H * 0.24, ph = H * 0.52;
          c.fillStyle = "rgba(18, 22, 38, 0.92)"; c.beginPath(); c.roundRect(px, py, cardW, ph, 12); c.fill();
          c.strokeStyle = ch.color; c.lineWidth = 2.5; c.stroke();
          const pImg = PORTRAITS[p.charId];
          if (pImg && pImg.complete && pImg.naturalWidth > 0) {
            const sz = Math.min(cardW - 14, ph - 66);
            c.drawImage(pImg, px + (cardW - sz) / 2, py + 10, sz, sz);
          }
          c.font = "bold 14px sans-serif"; c.textAlign = "center"; c.fillStyle = "#fff";
          c.fillText(p.name, px + cardW / 2, py + ph - 34);
          c.font = "bold 11px sans-serif"; c.fillStyle = ch.color;
          c.fillText(`${ch.name} · ${ch.special}`, px + cardW / 2, py + ph - 16);
        });
        const cd = state.introTimer > 2.4 ? "3" : state.introTimer > 1.4 ? "2" : state.introTimer > 0.4 ? "1" : "BRAWL!";
        const isNum = cd !== "BRAWL!";
        c.font = "900 22px sans-serif"; c.textAlign = "center"; c.lineWidth = 5; c.strokeStyle = "#0b0d17";
        const stageTxt = `${st.icon} ${st.name.toUpperCase()}`;
        c.strokeText(stageTxt, W / 2, H * 0.12); c.fillStyle = "#5fd4ff"; c.fillText(stageTxt, W / 2, H * 0.12);
        c.font = `900 ${isNum ? 64 : 52}px sans-serif`; c.lineWidth = 8;
        c.strokeText(cd, W / 2, H * 0.89);
        c.fillStyle = isNum ? "#ffffff" : "#fde047";
        c.fillText(cd, W / 2, H * 0.89);
        c.restore();
      }
    }
  }

  function buildRoster() {
    const ctx = state.ctx;
    const list = [];
    const seen = new Set();
    const add = (username, charId, isBot = false) => {
      if (!username || seen.has(username)) return;
      seen.add(username);
      const prof = isBot ? null : ctx.profileOf?.(username);
      list.push({ username, name: isBot ? username : (prof?.name || username), isBot, charId });
    };
    const myId = SPRITE_SHEETS[state.save.brawlChar] ? state.save.brawlChar : "renji";
    if (ctx.isHost) {
      if (state.hostPlaying) add(ctx.me, myId, false);
    } else if (state.hostPlaying && ctx.host) {
      add(ctx.host, state.joinedUsers.get(ctx.host) || "renji", false);
    }
    for (const [u, cid] of state.joinedUsers.entries()) {
      if (u === ctx.host && !state.hostPlaying) continue;
      add(u, SPRITE_SHEETS[cid] ? cid : "sakura", false);
    }
    const botPool = visibleBrawlChars().map((c) => c.id).filter((id) => id !== myId);
    for (let i = 1; i <= state.bots && list.length < 8; i++) add(`Bot-${i}`, botPool[(i - 1) % botPool.length], true);
    return list;
  }

  function broadcastLobby() {
    if (!state.ctx?.isHost) return;
    const picks = {};
    if (state.hostPlaying) picks[state.ctx.host] = state.save.brawlChar || "renji";
    for (const [u, cid] of state.joinedUsers.entries()) picks[u] = cid || "sakura";
    state.ctx.sendApp({
      app: "brawl",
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
    resetMatch(buildRoster());
    state.phase = "playing";
    window.BeaconSfx?.play("start");
    window.BeaconSfx?.startBgm("brawl");
    state.ctx.sendApp({ app: "brawl", action: "start", host: state.ctx.host, snapshot: packSnapshot() });
    renderOverlay();
  }

  function packSnapshot(isPeriodic = false) {
    return {
      isPeriodic,
      phase: state.phase, winner: state.winner, stageId: state.stageId, roundTime: state.roundTime, introTimer: state.introTimer,
      plats: isPeriodic ? undefined : state.plats, players: state.players, projs: state.projs, crates: state.crates, hazards: state.hazards,
      lavaY: state.lavaY, gravityScale: state.gravityScale, windX: state.windX,
    };
  }

  function applySnapshot(s) {
    if (!s) return;
    const prevPhase = state.phase;
    if (s.phase) state.phase = s.phase;
    if (s.winner !== undefined) state.winner = s.winner;
    if (s.stageId) state.stageId = s.stageId;
    if (s.roundTime !== undefined) state.roundTime = s.roundTime;
    if (s.introTimer !== undefined) state.introTimer = s.introTimer;
    if (s.plats) state.plats = s.plats;
    if (s.players) {
      if (s.isPeriodic && state.players.length && state.phase === "playing") {
        const nextPlayers = [];
        for (const sp of s.players) {
          const lp = state.players.find((x) => x.id === sp.id);
          if (!lp) {
            nextPlayers.push(sp);
            continue;
          }
          if (sp.dmg > lp.dmg && (Date.now() - (lp._lastLocalHitAt || 0)) > 250) {
            addCallout(lp.x, lp.y - 48, `${sp.dmg - lp.dmg}%`, "#ff4f6d");
            addBurst(lp.x, lp.y - 16, "#fde047", 10);
            window.BeaconSfx?.play("hit", sp.dmg - lp.dmg >= 14);
            lp._lastLocalHitAt = Date.now();
          }
          const dist = Math.hypot(sp.x - lp.x, sp.y - lp.y);
          if (dist > 45) {
            lp.x = sp.x;
            lp.y = sp.y;
            lp.vx = sp.vx;
            lp.vy = sp.vy;
          } else if (dist > 4) {
            lp.x += (sp.x - lp.x) * 0.35;
            lp.y += (sp.y - lp.y) * 0.35;
            lp.vx += (sp.vx - lp.vx) * 0.35;
            lp.vy += (sp.vy - lp.vy) * 0.35;
          }
          lp.dmg = sp.dmg;
          lp.stocks = sp.stocks;
          lp.kos = sp.kos;
          lp.invuln = sp.invuln;
          lp.charId = sp.charId;
          lp.dir = sp.dir;
          lp.hitStun = sp.hitStun;
          lp.atkTimer = sp.atkTimer;
          lp.atkType = sp.atkType;
          lp.shield = sp.shield;
          lp.grounded = sp.grounded;
          lp.specCd = sp.specCd;
          lp.jumps = sp.jumps;
          nextPlayers.push(lp);
        }
        state.players = nextPlayers;
      } else {
        state.players = s.players;
      }
    }
    if (s.projs) state.projs = s.projs;
    if (s.crates) state.crates = s.crates;
    if (s.hazards) state.hazards = s.hazards;
    if (s.lavaY !== undefined) state.lavaY = s.lavaY;
    if (s.gravityScale !== undefined) state.gravityScale = s.gravityScale;
    if (s.windX !== undefined) state.windX = s.windX;
    if (prevPhase !== state.phase) {
      if (state.phase === "round_end") {
        window.BeaconSfx?.stopBgm();
        window.BeaconSfx?.play(state.winner && state.winner.id === state.ctx?.me ? "win" : "lose");
        awardBeacons();
      }
      renderOverlay();
    }
  }

  // One shared shop (cosmetics.js) for every game; the old per-game shop is only a fallback.
  function openSharedShop() {
    if (window.BeaconCosmetics?.openShop) {
      window.BeaconCosmetics.openShop({ hero: state.save.brawlChar }, () => {
        state.save = loadSave();
        const btn = state.box?.querySelector("#brawl-beacons");
        if (btn) btn.textContent = `✦ ${state.save.beacons}`;
        renderOverlay();
      });
    } else { state.previewChar = null; state.shopOpen = true; renderOverlay(); }
  }

  function syncNextMatchBtn() {
    const btn = state.box?.querySelector("#brawl-next-match");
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
    const ov = state.box?.querySelector("#brawl-overlay");
    if (!ov) return;
    ov.classList.toggle("menu-bg-brawl", state.phase === "lobby" && !state.shopOpen);
    const ctx = state.ctx;
    if (state.shopOpen) {
      ov.classList.remove("hidden");
      const sel = CHARACTERS.find((c) => c.id === (state.previewChar || state.save.brawlChar)) || CHARACTERS[0];
      ov.innerHTML = `<div class="bomber-card wide">
        <div class="bomber-card-head"><b>⚔️ Fighters (${state.save.unlockedBrawl.length}/${visibleBrawlChars().length})</b><span class="bomber-beacons">✦ ${state.save.beacons} Beacons</span><button type="button" class="ghost" id="brawl-shop-close">Back</button></div>
        <div class="bomber-shop-split">
          <div class="bomber-preview-box">
            <canvas id="brawl-preview" width="160" height="150"></canvas>
            <b id="brawl-prev-name">${ctx.esc(sel.name)}</b>
            <small id="brawl-prev-desc" class="muted">${ctx.esc(sel.special)}: ${ctx.esc(sel.desc)}</small>
          </div>
          <div class="bomber-shop-grid">${visibleBrawlChars().map((ch) => {
            const own = state.save.unlockedBrawl.includes(ch.id);
            const eq = state.save.brawlChar === ch.id;
            return `<button type="button" class="bomber-cos ${eq ? "on" : ""}" data-brawlchar="${ch.id}">
              <b>${ctx.esc(ch.name)} · <span class="muted">${ctx.esc(ch.title)}</span></b>
              <small><b>${ctx.esc(ch.special)}:</b> ${ctx.esc(ch.desc)}</small>
              <small>${eq ? "Selected" : own ? "Select" : `Unlock · ${ch.cost} ✦`}</small>
            </button>`;
          }).join("")}</div>
        </div>
      </div>`;
      const drawPrev = (cid) => {
        const pc = ov.querySelector("#brawl-preview");
        if (!pc) return;
        const g = pc.getContext("2d");
        g.clearRect(0, 0, pc.width, pc.height);
        g.fillStyle = "#101426"; g.fillRect(0, 0, pc.width, pc.height);
        const id = SPRITE_SHEETS[cid] ? cid : "renji";
        const sheet = SPRITE_SHEETS[id];
        const [sx, sy, sw, sh] = SPRITE_FRAMES[id][0][0];
        if (sheet && sheet.complete && sheet.naturalWidth > 0) {
          const sc = Math.min(130 / sw, 128 / sh);
          const dw = sw * sc, dh = sh * sc;
          g.drawImage(sheet, sx, sy, sw, sh, (pc.width - dw) / 2, (pc.height - dh) / 2, dw, dh);
        }
        const ch = CHARACTERS.find((x) => x.id === cid);
        if (ch) {
          ov.querySelector("#brawl-prev-name").textContent = ch.name;
          ov.querySelector("#brawl-prev-desc").textContent = `${ch.special}: ${ch.desc}`;
        }
      };
      drawPrev(sel.id);
      ov.querySelector("#brawl-shop-close").onclick = () => { state.shopOpen = false; renderOverlay(); };
      for (const b of ov.querySelectorAll("[data-brawlchar]")) {
        b.onmouseenter = () => { state.previewChar = b.dataset.brawlchar; drawPrev(b.dataset.brawlchar); };
        b.onclick = () => {
          const cid = b.dataset.brawlchar;
          const ch = CHARACTERS.find((x) => x.id === cid);
          if (!ch) return;
          if (!state.save.unlockedBrawl.includes(cid)) {
            if (state.save.beacons < ch.cost) return ctx.toast(`Need ${ch.cost} ✦ Beacons!`, true);
            state.save.beacons -= ch.cost;
            state.save.unlockedBrawl.push(cid);
            // Keep the shared Armory in step, so the other games see the purchase.
            if (!Array.isArray(state.save.unlocked)) state.save.unlocked = ["renji", "sakura", "kuro"];
            if (!state.save.unlocked.includes(cid)) state.save.unlocked.push(cid);
          }
          state.save.brawlChar = cid;
          writeSave(state.save);
          const badge = state.box?.querySelector("#brawl-beacons");
          if (badge) badge.textContent = `✦ ${state.save.beacons}`;
          renderOverlay();
        };
      }
      return;
    }
    if (state.phase === "playing") { ov.classList.add("hidden"); ov.innerHTML = ""; return; }
    ov.classList.remove("hidden");
    if (state.phase === "round_end") {
      const wname = state.winner ? ctx.esc(state.winner.name) : "Draw!";
      ov.innerHTML = `<div class="bomber-card">
        <h3>${state.winner ? `🏆 ${wname} Wins!` : "💥 Time Up!"}</h3>
        <p class="muted">Balance: <b>✦ ${state.save.beacons} Beacons</b></p>
        <div class="row">
          ${ctx.isHost ? `<button type="button" class="primary" id="brawl-again">Play Again</button>` : ""}
          <button type="button" class="ghost" id="brawl-lobby">Start Screen</button>
          <button type="button" class="ghost" id="brawl-open-shop">Fighters</button>
        </div>
      </div>`;
      const again = ov.querySelector("#brawl-again");
      if (again) again.onclick = startMatch;
      ov.querySelector("#brawl-lobby").onclick = () => {
        state.phase = "lobby";
        state.screen = "char_select";
        if (ctx.isHost) {
          ctx.sendApp({ app: "brawl", action: "lobby", host: ctx.host });
          broadcastLobby();
        }
        renderOverlay();
      };
      ov.querySelector("#brawl-open-shop").onclick = openSharedShop;
      return;
    }

    // Screen 1: Clean Mode Lobby (no character select grid)
    if (state.screen === "mode") {
      const lobbyList = [];
      const seen = new Set();
      const addLobbyP = (uid, cid) => {
        if (!uid || seen.has(uid)) return;
        seen.add(uid);
        lobbyList.push({ id: uid, name: ctx?.profileOf?.(uid)?.name || uid, charId: cid || "renji" });
      };
      if (ctx?.host) addLobbyP(ctx.host, ctx.host === ctx.me ? state.save.brawlChar : (typeof state.joinedUsers.get(ctx.host) === "string" ? state.joinedUsers.get(ctx.host) : state.joinedUsers.get(ctx.host)?.charId));
      if (ctx?.me) addLobbyP(ctx.me, state.save.brawlChar);
      for (const [uid, info] of state.joinedUsers.entries()) {
        addLobbyP(uid, typeof info === "string" ? info : info?.charId);
      }
      const rosterHtml = window.BeaconCosmetics?.renderLobbyRosterHtml?.(lobbyList, { me: ctx?.me, host: ctx?.host }) || "";
      const maxLoy = window.BeaconCosmetics?.maxLoyaltyLevel?.() || 1;
      const statsHtml = window.BeaconCosmetics?.renderLobbyStatsHtml?.([
        { label: "Brawl Wins", value: String(state.save.wins || 0) },
        { label: "Total KOs", value: String(state.save.kos || 0) },
        { label: "Max Loyalty", value: `★ Lv.${maxLoy}` },
        { label: "Beacons", value: `✦ ${(state.save.beacons || 0).toLocaleString()}` },
      ]) || "";
      ov.innerHTML = `
        <div class="arcade-menu-card">
          <h2 class="arcade-title">⚔️ BEACON BRAWL</h2>
          <p class="arcade-sub">32-BIT SMASH ARENA · CHOOSE A MODE</p>
          ${rosterHtml}
          ${statsHtml}
          ${ctx.isHost ? `
          <div class="arcade-mode-grid">
            <button type="button" class="arcade-mode-btn" id="brawl-mode-solo">
              <b>🎯 Single Player</b>
              <small>Battle AI fighters across 5 hazard stages</small>
            </button>
            <button type="button" class="arcade-mode-btn accent-cyan" id="brawl-mode-multi">
              <b>🌐 Multiplayer</b>
              <small>Live call lobby · pick heroes &amp; ready up</small>
            </button>
          </div>` : `
          <div class="arcade-costume-bar"><span>⏳ Waiting for host to pick a mode...</span></div>`}
          <div class="streets-row">
            <button type="button" class="ghost" id="brawl-open-shop">✦ Armory</button>
            <button type="button" class="ghost" id="brawl-open-controls"><img class="kit-ic" src="/menu/kit/icon_pad.png" alt="">Controls</button>
            <button type="button" class="ghost" id="brawl-open-audio"><img class="kit-ic" src="/menu/kit/icon_sound.png" alt="">Audio</button>
          </div>
        </div>`;
      const soloBtn = ov.querySelector("#brawl-mode-solo");
      if (soloBtn) soloBtn.onclick = () => {
        window.BeaconSfx?.play("click");
        window.BeaconSfx?.startBgm("select");
        state.playMode = "solo";
        state.screen = "char_select";
        state.hostPlaying = true;
        if (state.bots < 1) state.bots = 2;
        state.readyUsers.clear();
        broadcastLobby();
        renderOverlay();
      };
      const multiBtn = ov.querySelector("#brawl-mode-multi");
      if (multiBtn) multiBtn.onclick = () => {
        window.BeaconSfx?.play("click");
        window.BeaconSfx?.startBgm("select");
        state.playMode = "multi";
        state.screen = "char_select";
        state.readyUsers.clear();
        broadcastLobby();
        renderOverlay();
      };
      ov.querySelector("#brawl-open-shop").onclick = openSharedShop;
      ov.querySelector("#brawl-open-controls").onclick = () => window.BeaconInput?.openModal("brawl", () => renderOverlay());
      ov.querySelector("#brawl-open-audio").onclick = () => window.BeaconSfx?.openMixer?.();
      return;
    }

    // Screen 2: Dedicated Live Character Select (NOT the shop)
    const roster = buildRoster();
    const myChar = CHARACTERS.find((c) => c.id === state.save.brawlChar) || CHARACTERS[0];
    const selSt = STAGES.find((s) => s.id === state.selectedStage);
    const seatedHumans = roster.filter((p) => !p.isBot).map((p) => p.username);
    const readyCount = seatedHumans.filter((u) => state.readyUsers.has(u)).length;
    const totalHumans = seatedHumans.length;
    const allReady = totalHumans > 0 && seatedHumans.every((u) => state.readyUsers.has(u));
    const iAmSeated = ctx.isHost ? state.hostPlaying : state.joinedUsers.has(ctx.me);
    const iAmReady = state.readyUsers.has(ctx.me);
    const specCount = state.spectators.size + (state.hostPlaying ? 0 : 1);
    const ownedB = (id) => state.save.unlockedBrawl.includes(id);
    const canLaunch = state.playMode === "solo"
      ? (roster.length >= 2 && (!iAmSeated || iAmReady))
      : (roster.length >= 2 && (totalHumans === 0 || allReady));
    ov.innerHTML = `
      <div class="arcade-menu-card">
        <h2 class="arcade-title">⚔️ CHARACTER SELECT</h2>
        <p class="arcade-sub">${state.playMode === "solo" ? "SINGLE PLAYER" : "MULTIPLAYER"} · FIGHTERS ${roster.length}/8 · 👀 ${specCount} SPECTATOR${specCount === 1 ? "" : "S"}</p>
        <div class="cs-slots">
          ${roster.length ? roster.map((p) => {
            const ch = CHARACTERS.find((x) => x.id === p.charId) || CHARACTERS[0];
            const rdy = p.isBot || state.readyUsers.has(p.username);
            const isMe = p.username === ctx.me;
            return `<div class="cs-slot ${rdy ? "ready" : ""} ${isMe ? "me" : ""} ${p.isBot ? "bot" : ""}">
              <img src="/portraits/${ch.id}.png" alt="${ctx.esc(ch.name)}">
              <div class="cs-slot-info">
                <div class="cs-slot-name">${ctx.esc(p.name)}${isMe ? " (You)" : ""}</div>
                <div class="cs-slot-hero">${ctx.esc(ch.name)} · ${ctx.esc(ch.special)}</div>
              </div>
              <span class="cs-slot-badge">${p.isBot ? "CPU" : rdy ? "✓ READY" : "PICKING"}</span>
            </div>`;
          }).join("") : `<div class="arcade-costume-bar"><span>No fighters seated yet — click Join Match!</span></div>`}
        </div>
        <div class="brawl-roster">
          ${visibleBrawlChars().map((c) => `<button type="button" class="brawl-char ${state.save.brawlChar === c.id ? "sel" : ""} ${ownedB(c.id) ? "" : "locked"}" data-char="${c.id}">
            <img src="/portraits/${c.id}.png" alt="${c.name}">
            <b>${c.name}</b>
            <small>${ownedB(c.id) ? c.title : `🔒 ✦${c.cost}`}</small>
          </button>`).join("")}
        </div>
        <div class="arcade-costume-bar"><span><b>${ctx.esc(myChar.name)}</b> · ⚡ <b>${ctx.esc(myChar.special)}</b>${iAmSeated ? (iAmReady ? " · ✓ READY" : " · Pick & Ready Up") : " · 👀 Spectating"}</span></div>
        ${ctx.isHost ? `<div class="streets-row">
          <button type="button" class="${state.selectedStage === "random" ? "primary" : "ghost"}" data-stage="random">🎲 Random</button>
          ${STAGES.map((s) => `<button type="button" class="${state.selectedStage === s.id ? "primary" : "ghost"}" data-stage="${s.id}">${s.icon} ${ctx.esc(s.name)}</button>`).join("")}
        </div>
        <div class="streets-row">
          ${Object.entries(DIFFS).map(([k, d]) => `<button type="button" class="${state.botDiff === k ? "primary" : "ghost"}" data-diff="${k}">AI: ${d.label}</button>`).join("")}
          <button type="button" class="ghost" id="brawl-bot-add">+ Bot (${state.bots})</button>
          <button type="button" class="ghost" id="brawl-bot-clr">0 Bots</button>
        </div>` : ""}
        <p class="muted m-0 streets-keys">${selSt ? `<b>${selSt.icon} ${ctx.esc(selSt.name)} (${ctx.esc(selSt.gimmick)}):</b> ${ctx.esc(selSt.desc)}<br>` : ""}${window.BeaconInput ? window.BeaconInput.summaryHtml("brawl") : ""}</p>
        <div class="streets-row">
          ${iAmSeated ? `<button type="button" class="${iAmReady ? "ghost" : "primary"}" id="brawl-ready">${iAmReady ? "✓ Ready (Click to Unready)" : "✓ Ready Up"}</button>` : ""}
          ${ctx.isHost ? `<button type="button" class="primary" id="brawl-start" ${canLaunch ? "" : "disabled"}>${canLaunch ? "▶ Launch Brawl" : `Waiting (${readyCount}/${totalHumans} Ready)`}</button>` : ""}
          ${state.playMode === "multi" ? `<button type="button" class="${iAmSeated ? "ghost" : "primary"}" id="brawl-toggle-seat">${iAmSeated ? "👀 Spectate" : "🎟️ Join Match"}</button>` : ""}
          ${ctx.isHost ? `<button type="button" class="ghost" id="brawl-back-mode">← Modes</button>` : ""}
          <button type="button" class="ghost" id="brawl-open-shop">✦ Armory</button>
          <button type="button" class="ghost" id="brawl-open-controls"><img class="kit-ic" src="/menu/kit/icon_pad.png" alt="">Controls</button>
        </div>
      </div>`;
    ov.querySelectorAll("[data-char]").forEach((b) => {
      b.onclick = () => {
        const cid = b.dataset.char;
        if (!ownedB(cid)) return openSharedShop();
        window.BeaconSfx?.play("click");
        state.save.brawlChar = cid;
        writeSave(state.save);
        if (ctx.isHost) {
          broadcastLobby();
        } else if (iAmSeated) {
          state.joinedUsers.set(ctx.me, cid);
          ctx.sendApp({ app: "brawl", action: "join", user: ctx.me, charId: cid });
        }
        renderOverlay();
      };
    });
    const backBtn = ov.querySelector("#brawl-back-mode");
    if (backBtn) backBtn.onclick = () => {
      window.BeaconSfx?.play("click");
      window.BeaconSfx?.startBgm("lobby_brawl", { isLobby: true });
      state.screen = "mode";
      state.readyUsers.clear();
      broadcastLobby();
      renderOverlay();
    };
    const seatBtn = ov.querySelector("#brawl-toggle-seat");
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
        ctx.sendApp({ app: "brawl", action: "spectate", user: ctx.me });
      } else {
        state.spectators.delete(ctx.me);
        state.joinedUsers.set(ctx.me, state.save.brawlChar);
        ctx.sendApp({ app: "brawl", action: "join", user: ctx.me, charId: state.save.brawlChar });
      }
      renderOverlay();
    };
    ov.querySelectorAll("[data-stage]").forEach((b) => { b.onclick = () => { state.selectedStage = b.dataset.stage; renderOverlay(); }; });
    ov.querySelectorAll("[data-diff]").forEach((b) => { b.onclick = () => { state.botDiff = b.dataset.diff; renderOverlay(); }; });
    const startBtn = ov.querySelector("#brawl-start");
    if (startBtn) startBtn.onclick = startMatch;
    ov.querySelector("#brawl-open-controls").onclick = () => window.BeaconInput?.openModal("brawl", () => renderOverlay());
    const readyBtn = ov.querySelector("#brawl-ready");
    if (readyBtn) readyBtn.onclick = () => {
      const next = !state.readyUsers.has(ctx.me);
      if (next) state.readyUsers.add(ctx.me); else state.readyUsers.delete(ctx.me);
      if (ctx.isHost) {
        broadcastLobby();
      } else {
        ctx.sendApp({ app: "brawl", action: "ready", user: ctx.me, ready: next, charId: state.save.brawlChar });
      }
      window.BeaconSfx?.play("click");
      renderOverlay();
    };
    const addBot = ov.querySelector("#brawl-bot-add");
    if (addBot) addBot.onclick = () => { state.bots = Math.min(7, state.bots + 1); renderOverlay(); };
    const clrBot = ov.querySelector("#brawl-bot-clr");
    if (clrBot) clrBot.onclick = () => { state.bots = 0; renderOverlay(); };
    ov.querySelector("#brawl-open-shop").onclick = openSharedShop;
  }

  function sendLocalInputNow() {
    if (!state.mounted || state.phase !== "playing" || !state.ctx) return;
    state.lastInputSent = Date.now();
    const inp = readLocalInput(false);
    const latch = state.inputLatch;
    if (latch) {
      for (const k of Object.keys(latch)) if (latch[k]) inp[k] = true;
      state.inputLatch = null;
    }
    state.ctx.sendApp({ app: "brawl", action: "input", user: state.ctx.me, inp });
  }

  function onKeyDown(e) {
    if (!state.mounted || state.phase !== "playing" || state.shopOpen || window.BeaconInput?.isOpen?.()) return;
    if (document.activeElement && ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) return;
    const bound = window.BeaconInput ? window.BeaconInput.isBoundKey("brawl", e.code) : ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE", "KeyC", "ShiftLeft", "ShiftRight"].includes(e.code);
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
    if (!state.plats.length) resetMatch(buildRoster());

    box.innerHTML = `
      <div class="app-bar">
        <b>⚔️ Beacon Brawl</b> <small class="muted">hosted by ${ctx.esc(ctx.profileOf?.(ctx.host)?.name || ctx.host)}</small>
        <span class="grow"></span>
        <button type="button" class="primary hidden" id="brawl-next-match">🎟️ Join Next Match</button>
        <button type="button" class="ghost" id="brawl-controls" title="Controls &amp; Controller">🎮 Controls</button>
        <button type="button" class="ghost" id="brawl-mute" title="Toggle game sound">${window.BeaconSfx?.label?.() || "🔊"}</button>
        <button type="button" class="ghost" id="brawl-beacons">✦ ${state.save.beacons}</button>
        <button type="button" class="ghost" id="app-hide-ctrls">Hide controls</button>
        ${ctx.isHost ? `<button type="button" class="danger" id="brawl-stop">Stop</button>` : `<button type="button" class="ghost" id="app-hide">Hide</button><button type="button" class="ghost" data-leave-app="1">Leave</button>`}
      </div>
      <div class="brawl-stage-wrap">
        <canvas id="brawl-canvas" width="${W}" height="${H}"></canvas>
        <div id="brawl-overlay" class="bomber-overlay hidden"></div>
      </div>`;

    state.canvas = box.querySelector("#brawl-canvas");
    window.BeaconSfx?.startBgm("lobby_brawl", { isLobby: true });
    box.querySelector("#brawl-next-match").onclick = () => {
      const queued = ctx.isHost ? state.hostPlaying : state.joinedUsers.has(ctx.me);
      if (ctx.isHost) {
        state.hostPlaying = !queued;
        broadcastLobby();
      } else if (queued) {
        state.joinedUsers.delete(ctx.me);
        state.readyUsers.delete(ctx.me);
        state.spectators.add(ctx.me);
        ctx.sendApp({ app: "brawl", action: "spectate", user: ctx.me });
      } else {
        state.spectators.delete(ctx.me);
        state.joinedUsers.set(ctx.me, state.save.brawlChar);
        ctx.sendApp({ app: "brawl", action: "join", user: ctx.me, charId: state.save.brawlChar });
      }
      window.BeaconSfx?.play("click");
      syncNextMatchBtn();
    };
    box.querySelector("#brawl-controls").onclick = () => window.BeaconInput?.openModal("brawl", () => renderOverlay());
    const muteBtn = box.querySelector("#brawl-mute");
    if (muteBtn) muteBtn.onclick = () => {
      if (window.BeaconSfx?.openMixer) {
        window.BeaconSfx.openMixer(() => { muteBtn.textContent = window.BeaconSfx?.label?.() || "🔊"; });
      } else {
        window.BeaconSfx?.toggleMute();
        muteBtn.textContent = window.BeaconSfx?.label?.() || "🔊";
      }
    };
    box.querySelector("#brawl-beacons").onclick = () => {
      if (window.BeaconCosmetics) {
        window.BeaconCosmetics.openShop({ hero: state.save.brawlChar }, () => {
          state.save = loadSave();
          const btn = state.box?.querySelector("#brawl-beacons");
          if (btn) btn.textContent = `✦ ${state.save.beacons}`;
          renderOverlay();
        });
      } else { state.shopOpen = !state.shopOpen; renderOverlay(); }
    };
    const hideBtn = box.querySelector("#app-hide");
    if (hideBtn) hideBtn.onclick = () => ctx.onHide?.();
    const hideCtrls = box.querySelector("#app-hide-ctrls");
    if (hideCtrls) hideCtrls.onclick = () => ctx.onHideControls?.();
    const stopBtn = box.querySelector("#brawl-stop");
    if (stopBtn) stopBtn.onclick = () => ctx.onStop?.();

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    clearInterval(state.simTimer);
    state.simTimer = setInterval(() => {
      if (!state.mounted || !state.canvas?.isConnected) return;
      if (state.phase === "playing") {
        stepSim(1 / 60);
        const now = Date.now();
        const pressWaiting = !!state.inputLatch && Object.values(state.inputLatch).some(Boolean);
        // Send presses and direction changes (including letting go) at once, otherwise a 100 ms
        // heartbeat. Sending the same held direction every 15 ms only clogged the call.
        if (!ctx.isHost) {
          const held = readLocalInput(false);
          const sig = `${held.dx}|${held.up ? 1 : 0}|${held.down ? 1 : 0}|${held.shield ? 1 : 0}`;
          if (pressWaiting || sig !== state.lastInputSig || now - state.lastInputSent >= 100) {
            state.lastInputSig = sig;
            sendLocalInputNow();
          }
        }
        // 30 snapshots a second: joiners run the game locally between them.
        if (ctx.isHost && now - state.lastStateSent >= 33) {
          state.lastStateSent = now;
          ctx.sendApp({ app: "brawl", action: "state", host: ctx.host, snapshot: packSnapshot(true) });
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
      ctx.sendApp({ app: "brawl", action: "spectate", user: ctx.me });
    }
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
    state.screen = "mode";
    state.plats = [];
    state.players = [];
    state.joinedUsers.clear();
    state.readyUsers.clear();
    state.remoteInputs.clear();
  }

  // A player left (or dropped out of the call): take them out for everyone, no ghost left behind.
  function removeUser(u) {
    if (!u) return;
    state.joinedUsers.delete(u);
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
      state.joinedUsers.set(d.user, d.charId || "renji");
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
      if (d.charId) state.joinedUsers.set(d.user, d.charId);
      if (d.ready) state.readyUsers.add(d.user); else state.readyUsers.delete(d.user);
      if (ctx.isHost) broadcastLobby();
      if (state.phase === "lobby") renderOverlay();
      return;
    }
    if (d.action === "lobby-sync") {
      if (Array.isArray(d.joined)) {
        for (const u of d.joined) if (!state.joinedUsers.has(u)) state.joinedUsers.set(u, "sakura");
        for (const u of [...state.joinedUsers.keys()]) if (u !== ctx.host && !d.joined.includes(u)) state.joinedUsers.delete(u);
      }
      if (d.picks && typeof d.picks === "object") {
        for (const [u, cid] of Object.entries(d.picks)) state.joinedUsers.set(u, cid);
      }
      if (Array.isArray(d.ready)) state.readyUsers = new Set(d.ready);
      if (Array.isArray(d.spectators)) state.spectators = new Set(d.spectators);
      if (typeof d.hostPlaying === "boolean") state.hostPlaying = d.hostPlaying;
      const prevScreen = state.screen;
      if (d.screen === "mode" || d.screen === "char_select") state.screen = d.screen;
      if (d.playMode === "solo" || d.playMode === "multi") state.playMode = d.playMode;
      if (state.phase === "lobby") {
        if (state.screen !== prevScreen) {
          if (state.screen === "char_select") window.BeaconSfx?.startBgm("select");
          else window.BeaconSfx?.startBgm("lobby_brawl", { isLobby: true });
        }
        renderOverlay();
      }
      return;
    }
    if (d.action === "input" && d.user && d.user !== ctx.me && d.inp) {
      const prev = state.remoteInputs.get(d.user) || {};
      state.remoteInputs.set(d.user, { ...d.inp, jump: prev.jump || d.inp.jump, light: prev.light || d.inp.light, heavy: prev.heavy || d.inp.heavy, special: prev.special || d.inp.special, super: prev.super || d.inp.super, at: Date.now() });
      return;
    }
    if (d.host === ctx.me) return;
    if (d.action === "lobby") {
      state.phase = "lobby";
      state.readyUsers.clear();
      state.shopOpen = false;
      if (state.screen === "char_select") window.BeaconSfx?.startBgm("select");
      else window.BeaconSfx?.startBgm("lobby_brawl", { isLobby: true });
      renderOverlay();
    } else if (d.action === "start" && d.snapshot) {
      state.awarded = false;
      state.readyUsers.clear();
      state.shopOpen = false;
      applySnapshot(d.snapshot);
      window.BeaconSfx?.play("start");
      window.BeaconSfx?.startBgm("brawl");
      renderOverlay();
    } else if (d.action === "state" && d.snapshot) {
      if (state.phase === "round_end" && d.snapshot.phase === "playing") return;
      const wasLobby = state.phase === "lobby";
      applySnapshot(d.snapshot);
      if (wasLobby && state.phase !== "lobby") {
        window.BeaconSfx?.startBgm("brawl");
        renderOverlay();
      }
      syncNextMatchBtn();
    } else if (d.action === "round-end") {
      state.phase = "round_end";
      state.winner = d.winner || null;
      window.BeaconSfx?.startBgm("victory");
      window.BeaconSfx?.play(state.winner && state.winner.id === ctx.me ? "win" : "lose");
      awardBeacons();
      renderOverlay();
    }
  }

  window.BeaconBrawl = { mount, unmount, reset, handleMessage, removeUser, pruneAbsent };
})();
