// BeaconCosmetics — Unified Hero Roster, Full Costumes, Ability Variants & Shared Shop
// Shared across Beacon Streets, Beacon Brawl, and Beacon Bombers.
(function () {
  const SAVE_KEY = "beacon_bomber_save_v1";

  const HEROES = [
    { id: "renji",    name: "Renji",    title: "Beacon Striker",  cost: 0,   color: "#ff8426", special: "Flame Dash",   desc: "Blazing sword dash through crowds.",   speed: 255, hp: 130, atk: 16, jump: 500, brawlSpd: 330, weight: 1.00, brawlJump: 540, bomberAbility: "Flame Dash",   bomberCd: 11, scale: 1.00 },
    { id: "sakura",   name: "Sakura",   title: "Blossom Ronin",   cost: 0,   color: "#f472b6", special: "Sakura Wave",  desc: "Piercing petal blade shockwave.",      speed: 275, hp: 118, atk: 15, jump: 525, brawlSpd: 350, weight: 0.92, brawlJump: 560, bomberAbility: "Petal Gust",   bomberCd: 10, scale: 0.98 },
    { id: "kuro",     name: "Kuro",     title: "Shadow Shinobi",  cost: 0,   color: "#f43f5e", special: "Shadow Wolf",  desc: "Crimson phantom fang slash.",          speed: 295, hp: 112, atk: 17, jump: 540, brawlSpd: 380, weight: 0.88, brawlJump: 575, bomberAbility: "Smoke Vanish", bomberCd: 12, scale: 0.78 },
    { id: "volt",     name: "Volt",     title: "Cyber Valkyrie",  cost: 150, color: "#38bdf8", special: "Plasma Beam",  desc: "High-voltage piercing laser blast.",   speed: 265, hp: 125, atk: 16, jump: 515, brawlSpd: 345, weight: 0.98, brawlJump: 550, bomberAbility: "EMP Pulse",    bomberCd: 13, scale: 1.00 },
    { id: "astrella", name: "Astrella", title: "Astral Mage",     cost: 280, color: "#c084fc", special: "Starburst",    desc: "Volley of exploding astral stars.",    speed: 250, hp: 115, atk: 18, jump: 520, brawlSpd: 320, weight: 0.90, brawlJump: 565, bomberAbility: "Star Shield",  bomberCd: 14, scale: 1.00 },
    { id: "ignis",    name: "Ignis",    title: "Inferno Brawler", cost: 420, color: "#fbbf24", special: "Magma Surge",  desc: "Massive roaring inferno wave.",        speed: 235, hp: 150, atk: 20, jump: 485, brawlSpd: 315, weight: 1.15, brawlJump: 530, bomberAbility: "Magma Ring",   bomberCd: 13, scale: 1.05 },
    { id: "chrono",   name: "Chrono",   title: "Time Phantom",    cost: 750, color: "#34d399", special: "Time Surge",   desc: "Blink-strike shockwave through foes.", speed: 270, hp: 126, atk: 18, jump: 515, brawlSpd: 340, weight: 0.96, brawlJump: 555, bomberAbility: "Phase Blink",  bomberCd: 15, scale: 1.00 },
  ];

  // Costume tiers & shared gameplay/ability modifiers
  const COSTUME_TIERS = [
    { id: "default", name: "Signature",       cost: 0,   perk: "Balanced baseline abilities",             mods: { spdMult: 1.00, hpMult: 1.00, atkMult: 1.00, specialMult: 1.00, projScale: 1.00, projSpeed: 1.00, spMult: 1.00, cdMult: 1.00 } },
    { id: "street",  name: "Streetwear",      cost: 120, perk: "+10% Speed & faster ability cooldown",    mods: { spdMult: 1.10, hpMult: 1.00, atkMult: 1.00, specialMult: 1.00, projScale: 1.00, projSpeed: 1.08, spMult: 1.05, cdMult: 0.86 } },
    { id: "armor",   name: "Battle Armor",    cost: 240, perk: "+15% Max HP & heavy knockback guard",     mods: { spdMult: 0.97, hpMult: 1.15, atkMult: 1.05, specialMult: 1.05, projScale: 1.05, projSpeed: 1.00, spMult: 1.00, cdMult: 1.00 } },
    { id: "yukata",  name: "Festival Yukata", cost: 360, perk: "+25% Special Wave size & +18% SP gain",   mods: { spdMult: 1.02, hpMult: 1.00, atkMult: 1.02, specialMult: 1.08, projScale: 1.25, projSpeed: 1.05, spMult: 1.18, cdMult: 0.94 } },
    { id: "cyber",   name: "Cyber Suit",      cost: 480, perk: "+10% Attack & +25% Projectile velocity",  mods: { spdMult: 1.04, hpMult: 1.00, atkMult: 1.10, specialMult: 1.10, projScale: 1.08, projSpeed: 1.25, spMult: 1.08, cdMult: 0.92 } },
    { id: "legend",  name: "Legend Variant",  cost: 680, perk: "Elemental Ability Shift + 20% Special",   mods: { spdMult: 1.05, hpMult: 1.08, atkMult: 1.12, specialMult: 1.20, projScale: 1.20, projSpeed: 1.15, spMult: 1.15, cdMult: 0.90 } },
  ];

  // Per-hero costume display names, elemental FX colors, and modified Special names
  const COSTUME_INFO = {
    renji: {
      street: { label: "Flame Hoodie",       fxColor: "#ff8426", special: "Street Flame Dash" },
      armor:  { label: "Neon Samurai",       fxColor: "#ff6b1a", special: "Ember Iaido Slash" },
      yukata: { label: "Festival Samurai",   fxColor: "#ef4444", special: "Crimson Blaze Dash" },
      cyber:  { label: "Holo-Plasma Suit",   fxColor: "#fb923c", special: "Overdrive Plasma Dash" },
      legend: { label: "Solar Champion",     fxColor: "#facc15", special: "Golden Phoenix Dash" },
    },
    sakura: {
      street: { label: "Cyber Streetwear",   fxColor: "#f472b6", special: "Neon Petal Wave" },
      armor:  { label: "Blossom Valkyrie",   fxColor: "#fb7185", special: "Rose-Gold Crescent" },
      yukata: { label: "Spring Kimono",      fxColor: "#f9a8d4", special: "Sakura Storm Wave" },
      cyber:  { label: "Mecha-Blade Suit",   fxColor: "#e879f9", special: "Laser Petal Beam" },
      legend: { label: "Midnight Empress",   fxColor: "#c026d3", special: "Moonlit Blossom Storm" },
    },
    kuro: {
      street: { label: "Shadow Techwear",    fxColor: "#f43f5e", special: "Street Fang Rush" },
      armor:  { label: "Obsidian Oni",       fxColor: "#dc2626", special: "Oni Crimson Rend" },
      yukata: { label: "Crimson Haori",      fxColor: "#fb7185", special: "Demon Fang Dash" },
      cyber:  { label: "Stealth Cyber-Ops",  fxColor: "#ef4444", special: "Holo-Wolf Strike" },
      legend: { label: "White Ghost",        fxColor: "#e2e8f0", special: "Spectral Phantom Fang" },
    },
    volt: {
      street: { label: "Electric Bomber",    fxColor: "#38bdf8", special: "Spark Surge Beam" },
      armor:  { label: "Valkyrie Paladin",   fxColor: "#60a5fa", special: "Aegis Thunder Lance" },
      yukata: { label: "Thunder Shrine",     fxColor: "#7dd3fc", special: "Stormcloud Bolt" },
      cyber:  { label: "Overdrive Exosuit",  fxColor: "#06b6d4", special: "Twin-Core Plasma" },
      legend: { label: "Arctic Valkyrie",    fxColor: "#bae6fd", special: "Glacial Aurora Beam" },
    },
    astrella: {
      street: { label: "Cosmic Hoodie",      fxColor: "#c084fc", special: "Galaxy Starburst" },
      armor:  { label: "Celestial Paladin",  fxColor: "#fde047", special: "Radiant Nova Volley" },
      yukata: { label: "Starlight Yukata",   fxColor: "#a855f7", special: "Festival Star Shower" },
      cyber:  { label: "Holo-Astral Suit",   fxColor: "#22d3ee", special: "Digital Nova Burst" },
      legend: { label: "Eclipse Sorceress",  fxColor: "#eab308", special: "Eclipse Meteor Storm" },
    },
    ignis: {
      street: { label: "Magma Sleeveless",   fxColor: "#fbbf24", special: "Street Inferno Wave" },
      armor:  { label: "Volcanic Titan",     fxColor: "#f97316", special: "Titan Magma Quake" },
      yukata: { label: "Fire Demon Haori",   fxColor: "#ef4444", special: "Blazing Festival Slam" },
      cyber:  { label: "Heavy Mech-Brawler", fxColor: "#f59e0b", special: "Hydraulic Core Surge" },
      legend: { label: "Glacial Frost-Giant",fxColor: "#38bdf8", special: "Frostbite Ice Quake" },
    },
    chrono: {
      street: { label: "Time Hacker",        fxColor: "#34d399", special: "Circuit Blink Strike" },
      armor:  { label: "Clockwork Knight",   fxColor: "#10b981", special: "Gear-Rift Surge" },
      yukata: { label: "Jade Hourglass",     fxColor: "#6ee7b7", special: "Jade Time Slash" },
      cyber:  { label: "Quantum Exosuit",    fxColor: "#4ade80", special: "Quantum Glitch Blink" },
      legend: { label: "Steampunk Time-Lord",fxColor: "#facc15", special: "Golden Chronos Rift" },
    },
  };

  const BOMBS = [
    { id: "beacon", name: "Beacon Core", cost: 0,   c1: "#252942", c2: "#5fd4ff" },
    { id: "slime",  name: "Star Slime",  cost: 90,  c1: "#38bdf8", c2: "#fef08a" },
    { id: "kunai",  name: "Ninja Seal",  cost: 170, c1: "#3f2e26", c2: "#f43f5e" },
    { id: "magma",  name: "Magma Orb",   cost: 250, c1: "#450a0a", c2: "#ff5500" },
    { id: "prism",  name: "Frost Prism", cost: 330, c1: "#0c4a6e", c2: "#bae6fd" },
    { id: "cyber",  name: "Cyber Cube",  cost: 420, c1: "#1e1b4b", c2: "#f43f5e" },
    { id: "dragon", name: "Dragon Egg",  cost: 520, c1: "#14532d", c2: "#fbbf24" },
    { id: "void",   name: "Black Hole",  cost: 660, c1: "#09090f", c2: "#c084fc" },
  ];

  // Base hero frames (1024x1024 base PNGs)
  const BASE_FRAMES = {
    renji: [[[6,6,156,128,72],[168,7,138,127,52],[312,6,170,128,86],[6,559,107,129,36],[119,559,107,129,36],[232,559,107,129,36],[345,559,107,129,36],[458,559,107,129,36],[571,559,107,129,36],[684,559,107,129,36],[797,559,107,129,36]],[[6,700,217,144,100],[229,700,217,144,100],[452,700,217,144,100],[675,700,217,144,100],[6,850,217,144,100]],[[6,290,125,133,73],[137,279,107,144,49],[250,315,165,108,87]],[[6,454,136,90,46],[148,429,214,115,106],[368,448,146,96,68]],[[229,850,167,144,83],[402,850,167,144,83],[575,850,167,144,83],[6,1000,167,144,83],[179,1000,204,164,83]]],
    sakura: [[[6,6,111,128,68],[123,6,154,128,70],[283,6,172,128,70],[6,556,96,129,51],[108,556,96,129,51],[210,556,96,129,51],[312,556,96,129,51],[414,556,96,129,51],[516,556,96,129,51],[618,556,96,129,51],[720,556,96,129,51]],[[6,697,245,167,121],[257,697,245,167,121],[508,697,245,167,121],[6,870,245,167,121],[257,870,245,167,121]],[[6,289,118,116,67],[130,278,205,127,75],[341,319,154,86,82]],[[6,428,172,113,54],[184,428,202,113,68],[392,411,216,130,114]],[[508,870,142,137,88],[656,870,142,137,88],[6,1043,142,137,88],[154,1043,142,137,88]]],
    kuro: [[[6,27,140,128,72],[152,27,149,128,81],[307,22,140,133,79],[6,691,148,129,73],[160,691,148,129,73],[314,691,148,129,73],[468,691,148,129,73],[622,691,148,129,73],[776,691,148,129,73],[930,691,148,129,73],[1084,691,148,129,73]],[[6,832,256,141,139],[268,832,256,141,139],[530,832,256,141,139],[792,832,256,141,139],[6,979,256,141,139]],[[6,328,122,189,47],[134,333,121,184,31],[261,356,220,161,106],[487,376,227,141,117]],[[6,541,378,135,171],[390,523,407,153,199],[803,534,176,142,69]],[[268,979,282,137,157],[556,979,282,137,157],[844,979,282,137,157],[6,1126,282,137,157],[294,1126,282,137,157]]],
    volt: [[[6,12,78,128,26],[90,6,129,134,32],[225,12,135,128,25],[366,14,89,126,21],[461,14,93,126,28],[560,14,92,126,28]],[[6,569,282,152,141],[294,569,282,152,141],[6,727,282,152,141],[294,727,282,152,141],[6,885,282,152,141]],[[6,273,128,152,47],[140,282,142,143,80],[288,277,163,148,48]],[[6,436,254,121,45],[266,431,329,126,45],[601,436,183,121,45]],[[294,885,164,131,46],[464,885,164,131,46],[6,1043,164,131,46],[176,1043,164,131,46],[346,1043,164,131,46]]],
    astrella: [[[6,6,76,128,38],[88,6,112,128,38],[206,6,113,128,38],[325,14,124,120,40],[455,14,125,120,40],[586,14,123,120,41]],[[6,585,262,138,118],[274,585,262,138,118],[6,729,262,138,118],[274,729,262,138,118],[6,873,262,138,118]],[[6,269,129,161,60],[141,274,152,156,71],[299,307,174,123,94]],[[6,448,164,125,43],[176,436,283,137,148],[465,448,230,125,134]],[[274,873,191,184,95],[471,873,191,184,95],[6,1063,191,184,95],[203,1063,191,184,95],[400,1063,191,184,95]]],
    ignis: [[[12,7,94,129,47],[128,7,91,129,45],[237,7,103,129,50],[6,568,144,129,73],[156,568,144,129,73],[306,568,144,129,73],[456,568,144,129,73],[606,568,144,129,73],[756,568,144,129,73],[906,568,144,129,73],[1056,568,144,129,73]],[[6,709,237,194,96],[249,709,237,194,96],[492,709,237,194,96],[735,709,237,194,96],[6,909,237,194,96]],[[15,316,166,93,59],[257,272,153,141,75],[478,276,101,138,45]],[[55,415,110,134,50],[232,452,248,99,134],[521,428,483,122,254]],[[249,909,121,130,49],[376,909,121,130,49],[503,909,121,130,49],[630,909,121,130,49]]],
    chrono: [[[6,6,109,128,56],[121,6,108,128,56],[235,6,108,128,56],[6,547,93,129,39],[105,547,93,129,39],[204,547,93,129,39],[303,547,93,129,39],[402,547,93,129,39],[501,547,93,129,39],[600,547,93,129,39],[699,547,93,129,39]],[[6,688,277,136,143],[289,688,277,136,143],[6,830,277,136,143],[289,830,277,136,143],[6,972,277,136,143]],[[6,298,88,115,21],[100,276,169,137,83],[275,317,170,96,84]],[[6,419,90,113,43],[102,424,161,108,87],[269,427,128,105,68]],[[289,972,269,129,145],[6,1114,269,129,145],[281,1114,269,129,145],[6,1249,269,129,145],[281,1249,269,129,145]]],
  };

  const COSTUME_FRAMES = {"astrella_armor":[[[6,9,80,128,36],[92,6,74,131,29],[172,9,81,128,37],[259,19,97,118,52],[362,19,99,118,49],[467,20,107,117,60],[580,19,104,118,60]],[[6,786,248,133,114],[260,786,248,133,114],[514,786,248,133,114],[6,925,248,133,114],[260,925,248,133,114]],[[6,346,156,110,50],[168,299,95,157,49]],[[6,632,222,142,68],[234,462,376,312,253],[616,657,308,117,179]],[[514,925,210,136,133],[6,1067,210,136,133],[222,1067,210,136,133],[438,1067,210,136,133],[654,1067,210,136,133]]],"astrella_cyber":[[[6,6,101,128,36],[113,6,101,128,37],[220,24,133,110,18],[359,24,95,110,13],[460,22,133,112,11],[599,25,140,109,13]],[[6,616,248,130,119],[260,616,248,130,119],[514,616,248,130,119],[6,752,248,130,119],[260,752,248,130,119]],[[6,336,180,98,53],[192,283,188,151,94],[386,292,114,142,66]],[[6,468,196,136,46],[208,440,406,164,254],[620,499,328,105,199]],[[514,752,206,138,82],[726,752,206,138,82],[6,896,206,138,82],[218,896,206,138,82],[430,896,206,138,82]]],"astrella_legend":[[[6,6,94,128,39],[106,6,94,128,39],[206,28,87,106,36],[299,29,128,105,49],[433,31,127,103,63],[566,30,87,104,34]],[[6,512,256,190,120],[268,512,256,190,120],[6,708,256,190,120],[268,708,256,190,120],[6,904,256,190,120]],[[6,291,81,101,41],[93,263,198,129,93],[297,269,91,123,34]],[[6,398,173,102,96],[185,406,168,94,76]],[[268,904,193,138,85],[467,904,193,138,85],[6,1100,193,138,85],[205,1100,193,138,85],[404,1100,193,138,85]]],"astrella_street":[[[6,7,66,128,31],[78,6,65,129,31],[149,18,81,117,40],[236,18,82,117,40],[324,18,87,117,43]],[[6,548,236,130,120],[248,548,236,130,120],[490,548,236,130,120],[6,684,236,130,120],[248,684,236,130,120]],[[6,280,105,111,40],[117,260,128,131,63],[251,258,57,133,24]],[[6,410,211,126,65],[223,397,349,139,211],[578,437,289,99,177]],[[490,684,129,139,61],[625,684,129,139,61],[6,829,129,139,61],[141,829,129,139,61],[276,829,129,139,61]]],"astrella_yukata":[[[6,6,126,128,54],[138,6,126,128,54],[270,19,130,115,45],[406,19,139,115,52],[551,19,145,115,45],[702,19,149,115,57]],[[6,731,235,134,114],[247,731,235,134,114],[488,731,235,134,114],[6,871,235,134,114],[247,871,235,134,114]],[[6,307,167,115,43],[179,277,84,145,50]],[[6,575,168,144,46],[180,428,399,291,308],[585,617,216,102,110]],[[488,871,236,141,112],[6,1018,236,141,112],[248,1018,236,141,112],[490,1018,236,141,112],[6,1165,236,141,112]]],"chrono_armor":[[[6,6,127,128,54],[139,6,124,128,54],[269,29,145,105,60],[420,25,153,109,68],[579,26,153,108,70],[738,25,154,109,42]],[[6,543,243,136,109],[255,543,243,136,109],[504,543,243,136,109],[6,685,243,136,109],[255,685,243,136,109]],[[6,318,178,97,95],[190,266,264,149,100],[460,327,211,88,102]],[[6,437,185,94,115],[197,421,279,110,147],[482,441,164,90,59],[652,424,203,107,108]],[[504,685,140,130,70],[650,685,140,130,70],[6,827,140,130,70],[152,827,140,130,70],[298,827,140,130,70]]],"chrono_cyber":[[[6,6,129,128,55],[141,6,129,128,55],[276,6,130,128,56],[412,25,124,109,45],[542,25,139,109,48],[687,25,131,109,44]],[[6,571,253,136,115],[265,571,253,136,115],[524,571,253,136,115],[6,713,253,136,115],[265,713,253,136,115]],[[6,302,132,118,75],[144,276,249,144,101],[399,326,180,94,84]],[[6,455,102,104,52],[114,467,85,92,41],[205,441,235,118,109],[446,426,150,133,95],[602,445,185,114,88]],[[524,713,293,132,123],[6,855,293,132,123],[305,855,293,132,123],[6,993,293,132,123],[305,993,293,132,123]]],"chrono_legend":[[[6,6,119,128,39],[131,6,118,128,38],[255,30,105,104,50],[366,31,178,103,62],[550,31,178,103,52]],[[6,519,258,136,123],[270,519,258,136,123],[534,519,258,136,123],[6,661,258,136,123],[270,661,258,136,123]],[[6,303,96,90,45],[108,263,303,130,128],[417,303,134,90,66]],[[6,413,93,94,45],[105,400,97,107,41],[208,412,228,95,117],[442,406,158,101,147],[606,399,216,108,114]],[[534,661,215,129,113],[6,803,215,129,113],[227,803,215,129,113],[448,803,215,129,113],[6,938,215,129,113]]],"chrono_street":[[[6,6,64,128,35],[76,6,64,128,36],[146,27,119,107,49],[271,27,110,107,49],[387,27,119,107,34],[512,27,120,107,44]],[[6,536,261,136,128],[273,536,261,136,128],[6,678,261,136,128],[273,678,261,136,128],[6,820,261,136,128]],[[6,300,85,100,41],[97,271,231,129,126],[334,292,189,108,80]],[[6,438,164,86,72],[176,420,253,104,89],[435,406,141,118,71]],[[273,820,68,129,40],[347,820,68,129,40],[421,820,68,129,40],[495,820,68,129,40],[6,962,68,129,40]]],"chrono_yukata":[[[6,6,103,128,73],[115,6,82,128,36],[203,29,119,105,48],[328,29,97,105,47],[431,28,130,106,47],[567,28,132,106,47]],[[6,535,193,136,127],[205,535,193,136,127],[404,535,193,136,127],[6,677,193,136,127],[205,677,193,136,127]],[[6,304,125,94,55],[137,269,197,129,89],[340,309,195,89,97]],[[6,421,133,102,48],[145,404,233,119,115],[384,406,138,117,113],[528,419,259,104,96]],[[404,677,238,129,147],[6,819,238,129,147],[250,819,238,129,147],[494,819,238,129,147],[6,954,238,129,147]]],"ignis_armor":[[[6,6,111,128,59],[123,6,121,128,69],[250,26,142,108,80],[398,27,147,107,79],[551,25,137,109,71],[694,24,118,110,53]],[[6,553,273,178,141],[285,553,273,178,141],[6,737,273,178,141],[285,737,273,178,141],[6,921,273,178,141]],[[6,322,173,85,60],[185,272,139,135,67],[330,277,96,130,54]],[[6,413,133,128,87],[145,455,206,86,115],[357,418,407,123,217]],[[285,921,170,129,79],[461,921,170,129,79],[637,921,170,129,79],[6,1105,170,129,79]]],"ignis_cyber":[[[6,6,130,128,64],[142,6,130,128,64],[278,6,130,128,64],[414,22,127,112,61],[547,22,127,112,62],[680,20,125,114,55]],[[6,543,259,157,130],[271,543,259,157,130],[536,543,259,157,130],[6,706,259,157,130],[271,706,259,157,130]],[[6,328,126,73,55],[138,261,150,140,76],[294,264,121,137,55]],[[6,407,138,124,81],[150,447,149,84,78],[305,413,532,118,326]],[[536,706,194,185,96],[6,897,194,185,96],[206,897,194,185,96],[406,897,194,185,96],[606,897,194,185,96]]],"ignis_legend":[[[6,6,99,128,56],[111,6,96,128,52],[213,30,124,104,50],[343,30,128,104,48],[477,30,127,104,48]],[[6,542,253,196,133],[265,542,253,196,133],[6,744,253,196,133],[265,744,253,196,133],[6,946,253,196,133]],[[6,308,155,89,50],[167,314,67,83,37],[240,269,115,128,53],[361,272,105,125,55]],[[6,403,98,127,45],[110,435,215,95,110],[331,432,111,98,46],[448,410,326,120,158]],[[265,946,137,131,72],[408,946,137,131,72],[551,946,137,131,72],[6,1148,137,131,72]]],"ignis_street":[[[6,6,93,128,45],[105,6,93,128,46],[204,23,113,111,59],[323,27,129,107,58],[458,28,127,106,52]],[[6,677,245,177,108],[257,677,245,177,108],[508,677,245,177,108],[759,677,245,177,108],[6,860,245,177,108]],[[6,251,245,261,139]],[[6,573,121,92,59],[133,532,99,133,49],[238,574,210,91,100],[454,518,99,147,48],[559,569,120,96,58],[685,540,336,125,153]],[[257,860,192,129,99],[455,860,192,129,99],[653,860,192,129,99],[6,1043,192,129,99]]],"ignis_yukata":[[[6,6,91,128,45],[103,6,95,128,45],[204,6,86,128,42],[296,6,90,128,44],[392,6,90,128,44],[488,6,90,128,44]],[[6,565,212,177,115],[224,565,212,177,115],[442,565,212,177,115],[6,748,212,177,115],[224,748,212,177,115]],[[6,322,100,98,45],[112,291,115,129,43],[233,285,141,135,86],[380,271,143,149,69]],[[6,426,268,127,115],[280,462,99,91,49],[385,433,295,120,135]],[[442,748,122,135,49],[6,931,122,135,49],[134,931,122,135,49],[262,931,122,135,49]]],"kuro_armor":[[[6,26,169,128,98],[181,35,169,119,74],[356,26,161,128,85],[523,10,211,144,36],[740,8,214,146,35],[960,6,211,148,39]],[[6,707,313,180,158],[325,707,313,180,158],[644,707,313,180,158],[6,893,313,180,158],[325,893,313,180,158]],[[6,319,125,203,36],[137,327,131,195,92],[274,396,207,126,102]],[[6,573,182,122,11],[194,528,425,167,271],[625,556,180,139,71]],[[644,893,195,189,114],[845,893,195,189,114],[6,1088,195,189,114],[207,1088,195,189,114]]],"kuro_cyber":[[[6,35,192,128,93],[204,34,193,129,94],[403,6,225,157,37],[634,6,221,157,38],[861,6,220,157,38],[1087,6,217,157,38]],[[6,795,224,200,118],[236,795,224,200,118],[466,795,224,200,118],[696,795,224,200,118]],[[6,345,144,241,13],[156,371,140,215,122],[302,443,321,143,163]],[[6,641,197,142,34],[209,592,617,191,377],[832,620,168,163,88]],[[926,795,280,195,131],[6,1001,280,195,131],[292,1001,280,195,131],[578,1001,280,195,131]]],"kuro_legend":[[[6,48,218,128,112],[230,48,219,128,113],[455,6,211,170,54],[672,6,213,170,39],[891,8,212,168,59]],[[6,211,248,143,130],[260,198,286,156,173],[552,182,201,172,80],[759,182,200,172,80]],[[6,366,169,191,56],[181,360,343,197,169],[530,397,187,160,80]],[[6,620,246,136,65],[258,563,413,193,210],[677,598,189,158,81]],[[6,768,214,154,83],[226,768,214,154,83],[446,768,214,154,83],[666,768,214,154,83]]],"kuro_street":[[[6,24,155,128,74],[167,24,158,128,75],[331,6,183,146,40],[520,7,202,145,30],[728,6,190,146,33]],[[6,697,294,152,142],[306,697,294,152,142],[606,697,294,152,142],[6,855,294,152,142],[306,855,294,152,142]],[[6,315,108,198,24],[120,339,161,174,100],[287,378,217,135,111]],[[6,557,165,128,26],[177,519,370,166,220],[553,539,135,146,75]],[[606,855,315,150,152],[6,1013,315,150,152],[327,1013,315,150,152],[6,1169,315,150,152],[327,1169,315,150,152]]],"kuro_yukata":[[[6,15,145,128,70],[157,23,154,120,72],[317,9,135,134,62],[458,6,173,137,10],[637,6,173,137,29],[816,6,179,137,31]],[[6,681,258,154,134],[270,681,258,154,134],[534,681,258,154,134],[798,681,258,154,134],[6,841,258,154,134]],[[6,307,175,175,33],[187,307,194,175,128],[387,361,226,121,117]],[[6,541,159,128,67],[171,488,459,181,213],[636,534,142,135,63]],[[270,841,252,137,133],[528,841,252,137,133],[786,841,252,137,133],[6,1001,252,137,133],[264,1001,252,137,133]]],"renji_cyber":[[[6,6,88,128,49],[100,6,88,128,48],[194,26,102,108,58],[302,25,94,109,50],[402,26,102,108,54],[510,26,104,108,57]],[[6,549,201,129,96],[213,549,201,129,96],[420,549,201,129,96],[627,549,201,129,96],[6,684,201,129,96]],[[6,270,139,129,86],[151,282,207,117,121],[364,299,154,100,79]],[[6,429,125,108,20],[137,405,304,132,165],[447,427,107,110,57]],[[213,684,128,130,58],[347,684,128,130,58],[481,684,128,130,58],[615,684,128,130,58],[749,684,152,146,58]]],"renji_legend":[[[6,6,99,128,59],[111,6,100,128,59],[217,31,109,103,65],[332,32,102,102,60],[440,32,103,102,60],[549,32,111,102,66]],[[6,558,206,129,98],[218,558,206,129,98],[430,558,206,129,98],[6,693,206,129,98],[218,693,206,129,98]],[[6,283,146,130,95],[158,296,212,117,119],[376,316,185,97,104]],[[6,423,157,123,60],[169,419,288,127,176],[463,440,165,106,58]],[[430,693,138,129,80],[574,693,138,129,80],[6,828,138,129,80],[150,828,138,129,80],[294,828,122,147,80]]],"renji_armor":[[[6,6,143,128,84],[155,6,144,128,85],[305,17,125,117,52],[436,24,110,110,56],[552,24,152,110,56]],[[6,580,194,129,87],[206,580,194,129,87],[406,580,194,129,87],[606,580,194,129,87],[6,715,194,129,87]],[[6,298,147,137,92],[159,308,226,127,136],[391,335,113,100,54]],[[6,463,224,105,71],[236,441,277,127,144],[519,456,182,112,108]],[[206,715,162,130,73],[374,715,162,130,73],[542,715,162,130,73],[710,715,162,130,73],[6,851,180,129,73]]],"renji_street":[[[6,6,86,128,46],[98,6,86,128,46],[190,27,99,107,52],[295,27,98,107,51],[399,26,98,108,51]],[[6,572,201,129,99],[213,572,201,129,99],[420,572,201,129,99],[6,707,201,129,99],[213,707,201,129,99]],[[6,299,104,130,48],[116,291,165,138,80],[287,333,95,96,44]],[[6,462,125,98,28],[137,435,308,125,141],[451,449,151,111,83]],[[420,707,112,129,65],[538,707,112,129,65],[656,707,112,129,65],[6,842,112,129,65],[124,842,124,129,65]]],"renji_yukata":[[[6,8,107,128,39],[119,6,68,130,35],[193,6,72,130,39],[271,28,107,108,52],[384,28,106,108,52],[496,28,108,108,53]],[[6,596,190,130,94],[202,596,190,130,94],[398,596,190,130,94],[594,596,190,130,94],[6,732,190,130,94]],[[6,310,148,141,94],[160,315,204,136,100],[370,350,164,101,56]],[[6,484,145,100,58],[157,457,316,127,181],[479,472,148,112,51]],[[202,732,130,129,48],[338,732,130,129,48],[474,732,130,129,48],[610,732,130,129,48],[746,732,158,129,48]]],"sakura_armor":[[[6,7,97,128,57],[109,7,97,128,57],[212,6,73,129,37],[291,23,116,112,64],[413,24,106,111,57],[525,23,106,112,56]],[[6,715,274,157,151],[286,715,274,157,151],[566,715,274,157,151],[6,878,274,157,151],[286,878,274,157,151]],[[192,589,177,114,87],[187,313,83,112,40],[276,263,185,162,83],[467,298,165,127,96]],[[6,445,291,116,65],[303,431,298,130,166],[607,445,315,116,66]],[[566,878,158,158,89],[730,878,158,158,89],[6,1042,158,158,89],[170,1042,158,158,89]]],"sakura_cyber":[[[6,6,133,128,50],[145,7,131,127,48],[282,14,150,120,57],[438,14,109,120,42],[553,13,161,121,61],[720,14,145,120,35]],[[6,734,218,163,97],[230,734,218,163,97],[454,734,218,163,97],[678,734,218,163,97],[6,903,218,163,97]],[[426,619,189,103,90],[199,310,67,101,29],[272,265,203,146,84],[481,295,146,116,73]],[[6,420,232,121,116],[244,427,193,114,111],[621,565,366,157,112],[615,426,194,115,55]],[[230,903,140,144,57],[376,903,140,144,57],[522,903,140,144,57],[668,903,140,144,57]]],"sakura_legend":[[[6,6,107,128,35],[119,6,67,128,35],[192,19,86,115,42],[284,24,99,110,43],[389,24,108,110,50],[503,24,100,110,39]],[[6,883,251,155,130],[263,883,251,155,130],[520,883,251,155,130],[6,1044,251,155,130],[263,1044,251,155,130]],[[6,287,95,103,42],[107,259,267,131,126],[380,287,214,103,105]],[[6,396,219,129,99],[231,397,402,128,194],[639,422,108,103,51],[6,537,363,145,52]],[[520,1044,162,144,83],[688,1044,162,144,83],[6,1205,162,144,83],[174,1205,162,144,83]]],"sakura_street":[[[6,6,81,128,44],[93,6,82,128,44],[181,22,106,112,56],[293,23,105,111,56],[404,23,106,111,57],[516,23,100,111,43]],[[6,714,262,153,124],[274,714,262,153,124],[542,714,262,153,124],[6,873,262,153,124],[274,873,262,153,124]],[[6,313,193,102,73],[205,271,219,144,115],[430,307,169,108,88]],[[6,565,339,137,54],[149,433,195,113,53],[350,433,200,113,118],[351,558,362,144,119],[717,433,127,113,53],[719,587,230,115,54]],[[542,873,124,142,71],[672,873,124,142,71],[802,873,124,142,71],[6,1032,124,142,71]]],"sakura_yukata":[[[6,6,101,128,30],[113,6,98,128,28],[217,25,132,109,44],[355,26,136,108,47],[497,26,101,108,47],[604,26,135,108,46]],[[6,704,254,149,88],[266,704,254,149,88],[526,704,254,149,88],[6,859,254,149,88],[266,859,254,149,88]],[[6,296,149,104,73],[161,260,199,140,120],[366,307,165,93,86]],[[6,416,205,113,84],[217,416,140,113,48],[425,555,293,137,49],[515,415,141,114,48],[724,576,277,116,49]],[[526,859,128,141,49],[660,859,128,141,49],[794,859,128,141,49],[6,1014,128,141,49]]],"volt_armor":[[[6,12,82,128,33],[94,12,82,128,33],[182,6,83,134,53],[271,8,90,132,52],[367,8,94,132,51],[467,8,95,132,52]],[[6,580,318,144,173],[330,580,318,144,173],[654,580,318,144,173],[6,730,318,144,173],[330,730,318,144,173]],[[6,271,150,157,69],[162,294,168,134,93],[336,315,104,113,48]],[[6,442,257,126,48],[269,434,492,134,48],[767,442,321,126,48]],[[654,730,122,136,50],[782,730,122,136,50],[910,730,122,136,50],[6,880,122,136,50],[134,880,122,136,50]]],"volt_cyber":[[[6,6,97,128,49],[109,6,98,128,49],[213,31,100,103,37],[319,31,103,103,38],[428,31,135,103,44],[569,31,109,103,28]],[[6,555,262,142,142],[274,555,262,142,142],[542,555,262,142,142],[6,703,262,142,142],[274,703,262,142,142]],[[6,278,134,146,46],[146,286,159,138,79],[311,333,105,91,48]],[[6,430,216,113,46],[228,430,452,113,46],[686,431,324,112,45]],[[542,703,135,135,57],[683,703,135,135,57],[824,703,135,135,57],[6,851,135,135,57],[147,851,135,135,57]]],"volt_legend":[[[6,6,94,128,55],[106,6,94,128,55],[206,6,94,128,55],[306,21,120,113,62],[432,21,120,113,62],[558,21,120,113,50]],[[6,574,258,160,125],[270,574,258,160,125],[534,574,258,160,125],[6,740,258,160,125],[270,740,258,160,125]],[[6,278,174,155,74],[186,292,177,141,93],[369,330,122,103,67]],[[6,443,193,119,71],[205,439,509,123,72],[720,443,322,119,72]],[[534,740,115,138,73],[655,740,115,138,73],[776,740,115,138,73],[897,740,115,138,73]]],"volt_street":[[[6,6,95,128,51],[107,6,95,128,50],[208,7,89,127,46],[303,7,89,127,46],[398,7,89,127,47]],[[6,540,259,141,130],[271,540,259,141,130],[536,540,259,141,130],[6,687,259,141,130],[271,687,259,141,130]],[[6,272,112,135,51],[124,280,142,127,71],[272,314,89,93,46]],[[6,413,287,115,50],[299,413,122,115,49],[427,464,279,64,160],[712,413,123,115,49],[841,475,147,53,95]],[[536,687,105,139,59],[647,687,105,139,59],[758,687,105,139,59],[869,687,105,139,59]]],"volt_yukata":[[[6,7,113,128,56],[125,6,91,129,56],[222,24,136,111,40],[364,24,88,111,37],[458,24,150,111,39],[614,24,162,111,47]],[[6,530,241,141,140],[253,530,241,141,140],[500,530,241,141,140],[747,530,241,141,140],[6,677,241,141,140]],[[6,253,143,145,79],[155,263,212,135,105],[373,298,112,100,52]],[[6,404,287,114,46],[299,404,425,114,46],[730,405,288,113,47]],[[253,677,114,132,75],[373,677,114,132,75],[493,677,114,132,75],[613,677,114,132,75]]]};
  // Idle poses at the start of frame row 0; the rest of row 0 is the walk cycle.
  // Floaters: which idle poses to cycle (the base sheets' first pose is weaponless, so it is skipped and the weapon never pops in and out)
  const HOVER_HEROES = new Map([["astrella", [1, 2]], ["volt", [1, 2]]]);
  const IDLE_N = {"astrella":3,"astrella_armor":3,"astrella_cyber":2,"astrella_legend":2,"astrella_street":2,"astrella_yukata":2,"chrono":3,"chrono_armor":2,"chrono_cyber":3,"chrono_legend":2,"chrono_street":2,"chrono_yukata":2,"ignis":3,"ignis_armor":2,"ignis_cyber":3,"ignis_legend":2,"ignis_street":2,"ignis_yukata":2,"kuro":3,"kuro_armor":3,"kuro_cyber":2,"kuro_legend":2,"kuro_street":2,"kuro_yukata":3,"renji":3,"renji_armor":2,"renji_cyber":2,"renji_legend":2,"renji_street":2,"renji_yukata":3,"sakura":3,"sakura_armor":3,"sakura_cyber":3,"sakura_legend":3,"sakura_street":2,"sakura_yukata":2,"volt":3,"volt_armor":3,"volt_cyber":2,"volt_legend":3,"volt_street":2,"volt_yukata":2};

  const IMG_CACHE = {};
  const PORTRAIT_CACHE = {};

  function heroDef(id) { return HEROES.find((h) => h.id === id) || HEROES[0]; }
  function tierDef(cid) { return COSTUME_TIERS.find((t) => t.id === cid) || COSTUME_TIERS[0]; }

  function loadSave() {
    try {
      const d = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}");
      const unlocked = Array.isArray(d.unlocked) && d.unlocked.length ? d.unlocked : ["renji", "sakura", "kuro"];
      const ownedCostumes = Array.isArray(d.ownedCostumes) ? d.ownedCostumes : [];
      const equippedCostumes = (d.equippedCostumes && typeof d.equippedCostumes === "object") ? d.equippedCostumes : {};
      const ownedBombs = Array.isArray(d.ownedBombs) && d.ownedBombs.length ? d.ownedBombs : ["beacon"];
      return {
        ...d,
        beacons: Number(d.beacons || 0),
        unlocked,
        ownedCostumes,
        equippedCostumes,
        ownedBombs,
        bomb: d.bomb || "beacon",
        selectedHero: unlocked.includes(d.selectedHero) ? d.selectedHero : (unlocked.includes(d.brawlChar) ? d.brawlChar : "renji"),
      };
    } catch {
      return { beacons: 0, unlocked: ["renji", "sakura", "kuro"], ownedCostumes: [], equippedCostumes: {}, ownedBombs: ["beacon"], bomb: "beacon", selectedHero: "renji" };
    }
  }

  function saveState(s) {
    try {
      const cur = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}");
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        ...cur, ...s,
        brawlChar: s.selectedHero || cur.brawlChar || "renji",
        streetsChar: s.selectedHero || cur.streetsChar || "renji",
        charId: s.selectedHero || cur.charId || "renji",
        skin: (s.equippedCostumes && s.equippedCostumes[s.selectedHero]) || cur.skin || "default",
      }));
    } catch {}
  }

  function getEquippedCostume(heroId) {
    const s = loadSave();
    return (s.equippedCostumes && s.equippedCostumes[heroId]) || "default";
  }

  function costumeKey(heroId, costumeId) {
    return (!costumeId || costumeId === "default") ? heroId : `${heroId}_${costumeId}`;
  }

  function getSprite(heroId, costumeId) {
    const h = heroDef(heroId);
    const cid = costumeId || getEquippedCostume(h.id);
    const key = costumeKey(h.id, cid);
    const hasCustom = cid !== "default" && !!COSTUME_FRAMES[key];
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
      frames: hasCustom ? COSTUME_FRAMES[finalKey] : BASE_FRAMES[h.id],
      idleN: IDLE_N[finalKey] || 1,
      hover: HOVER_HEROES.has(h.id) ? (hasCustom ? true : HOVER_HEROES.get(h.id)) : false,   // floats a little above the ground (Astrella, Volt)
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
  let shopTab = "costumes"; // costumes | heroes | bombs
  let shopHero = "renji";
  let shopCostume = "default";
  let previewAnim = "idle"; // idle | walk | light | heavy | special
  let shopRaf = null;

  function closeShop() {
    if (shopRaf) { cancelAnimationFrame(shopRaf); shopRaf = null; }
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
          } else if (previewAnim === "walk" && sp.hover) {
            f = Array.isArray(sp.hover) ? row[sp.hover[Math.floor(now / 200) % sp.hover.length]] : row[Math.floor(now / 200) % idleN];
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
            const br = previewAnim === "idle" ? 1 + Math.sin(now / 260) * 0.025 : 1;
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
      }
      shopRaf = requestAnimationFrame(tick);
    };
    shopRaf = requestAnimationFrame(tick);
  }

  function renderShop(onChange) {
    if (!modalEl) return;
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

    const statBar = (lbl, pct, cls) => `
      <div class="bc-stat">
        <span>${lbl}</span>
        <div class="bc-bar"><div class="bc-bar-fill ${cls}" data-pct="${pct}"></div></div>
      </div>`;

    let ctaHtml = "";
    if (!heroOwned) {
      ctaHtml = `<button type="button" class="primary bc-cta" id="bc-cta-hero">Unlock ${h.name} · ✦ ${h.cost}</button>`;
    } else if (costumeEquipped) {
      ctaHtml = `<button type="button" class="ghost bc-cta" disabled>✓ Equipped on ${h.name}</button>`;
    } else if (costumeOwned) {
      ctaHtml = `<button type="button" class="primary bc-cta" id="bc-cta-equip">Equip ${cLabel}</button>`;
    } else {
      ctaHtml = `<button type="button" class="primary bc-cta" id="bc-cta-buy">Unlock ${cLabel} · ✦ ${tier.cost}</button>`;
    }

    let rightPanel = "";
    if (shopTab === "costumes") {
      rightPanel = `
        <div class="bc-hero-rail">
          ${HEROES.map((ch) => {
            const owned = s.unlocked.includes(ch.id);
            const active = shopHero === ch.id;
            return `<button type="button" class="bc-hero-btn ${active ? "sel" : ""} ${owned ? "" : "locked"}" data-shop-hero="${ch.id}" title="${ch.name}">
              <img src="/portraits/${ch.id}.png" alt="${ch.name}">
              <span>${ch.name}</span>
            </button>`;
          }).join("")}
        </div>
        <div class="bc-costume-grid">
          ${COSTUME_TIERS.map((t) => {
            const key = `${shopHero}_${t.id}`;
            const owned = t.id === "default" || s.ownedCostumes.includes(key);
            const equipped = eq === t.id;
            const selected = shopCostume === t.id;
            const info = COSTUME_INFO[shopHero]?.[t.id];
            const label = info ? info.label : t.name;
            return `<button type="button" class="bc-card bc-tier-${t.id} ${selected ? "sel" : ""} ${owned ? "" : "locked"}" data-preview-costume="${t.id}">
              <canvas width="78" height="78" data-prev-hero="${shopHero}" data-prev-costume="${t.id}"></canvas>
              <b>${label}</b>
              <span class="bc-tag">${equipped ? "✓ Equipped" : (owned ? "Owned" : `✦ ${t.cost}`)}</span>
            </button>`;
          }).join("")}
        </div>`;
    } else if (shopTab === "heroes") {
      rightPanel = `
        <div class="bc-costume-grid">${HEROES.map((ch) => {
          const owned = s.unlocked.includes(ch.id);
          const sel = s.selectedHero === ch.id;
          return `<button type="button" class="bc-card ${sel ? "sel" : ""} ${owned ? "" : "locked"}" data-buy-hero="${ch.id}">
            <img src="/portraits/${ch.id}.png" alt="${ch.name}">
            <b>${ch.name}</b>
            <small class="muted">${ch.title}</small>
            <span class="bc-tag">${owned ? (sel ? "✓ Active" : "Select") : `🔒 ✦ ${ch.cost}`}</span>
          </button>`;
        }).join("")}</div>`;
    } else {
      rightPanel = `
        <div class="bc-costume-grid">${BOMBS.map((bm) => {
          const owned = bm.cost === 0 || s.ownedBombs.includes(bm.id);
          const equipped = s.bomb === bm.id;
          return `<button type="button" class="bc-card ${equipped ? "sel" : ""} ${owned ? "" : "locked"}" data-buy-bomb="${bm.id}">
            <span class="bc-bomb-ic">💣</span>
            <b>${bm.name}</b>
            <span class="bc-tag">${equipped ? "✓ Equipped" : (owned ? "Equip" : `✦ ${bm.cost}`)}</span>
          </button>`;
        }).join("")}</div>`;
    }

    modalEl.innerHTML = `
      <div class="bi-dialog bc-showcase">
        <div class="bi-head">
          <div class="bc-title-wrap">
            <h3>✦ Beacon Armory &amp; Shop</h3>
            <span class="bc-wallet">✦ ${s.beacons} Beacons</span>
          </div>
          <div class="bc-tabs">
            <button type="button" class="${shopTab === "costumes" ? "primary" : "ghost"}" data-bc-tab="costumes">👘 Costumes</button>
            <button type="button" class="${shopTab === "heroes" ? "primary" : "ghost"}" data-bc-tab="heroes">⚔️ Heroes</button>
            <button type="button" class="${shopTab === "bombs" ? "primary" : "ghost"}" data-bc-tab="bombs">💣 Bombs</button>
            <button type="button" class="ghost" id="bc-close">✕</button>
          </div>
        </div>
        <div class="bc-body">
          <div class="bc-stage-col">
            <div class="bc-stage-box">
              <span class="bc-tier-pill bc-tier-${shopCostume}">${tier.name}</span>
              <canvas id="bc-stage-cv" width="240" height="210"></canvas>
              <div class="bc-anim-bar">
                ${["idle", "walk", "light", "heavy", "special"].map((a) =>
                  `<button type="button" class="bc-anim-btn ${previewAnim === a ? "on" : ""}" data-anim="${a}">${a[0].toUpperCase() + a.slice(1)}</button>`
                ).join("")}
              </div>
            </div>
            <div class="bc-info-box">
              <div class="bc-info-head">
                <b>${h.name}</b>
                <span class="muted">· ${cLabel}</span>
              </div>
              <div class="bc-spec-line">⚡ <b>${cSpec}</b></div>
              <div class="bc-perk">${tier.perk}</div>
              <div class="bc-stats">
                ${statBar("HP", Math.round((h.hp * mods.hpMult) / 1.8), "hp")}
                ${statBar("ATK", Math.round((h.atk * mods.atkMult) * 4.2), "atk")}
                ${statBar("SPD", Math.round((h.speed * mods.spdMult) / 3.4), "spd")}
                ${statBar("SPC", Math.round(mods.specialMult * 75), "spc")}
              </div>
              ${ctaHtml}
            </div>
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
      if (s.beacons >= h.cost) {
        s.beacons -= h.cost; s.unlocked.push(h.id); s.selectedHero = h.id;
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
      if (s.beacons >= tier.cost) {
        s.beacons -= tier.cost; s.ownedCostumes.push(cKey);
        s.selectedHero = shopHero; s.equippedCostumes[shopHero] = shopCostume;
        saveState(s); window.BeaconSfx?.play("win"); renderShop(onChange); onChange?.();
      }
    };

    modalEl.querySelectorAll("[data-buy-hero]").forEach((b) => {
      b.onclick = () => {
        const ch = heroDef(b.dataset.buyHero);
        shopHero = ch.id;
        shopCostume = (s.equippedCostumes && s.equippedCostumes[ch.id]) || "default";
        if (s.unlocked.includes(ch.id)) {
          s.selectedHero = ch.id; saveState(s); renderShop(onChange); onChange?.();
        } else if (s.beacons >= ch.cost) {
          s.beacons -= ch.cost; s.unlocked.push(ch.id); s.selectedHero = ch.id;
          saveState(s); window.BeaconSfx?.play("win"); renderShop(onChange); onChange?.();
        } else {
          renderShop(onChange);
        }
      };
    });
    modalEl.querySelectorAll("[data-buy-bomb]").forEach((b) => {
      b.onclick = () => {
        const bm = BOMBS.find((x) => x.id === b.dataset.buyBomb);
        if (!bm) return;
        if (bm.cost === 0 || s.ownedBombs.includes(bm.id)) {
          s.bomb = bm.id; saveState(s); renderShop(onChange); onChange?.();
        } else if (s.beacons >= bm.cost) {
          s.beacons -= bm.cost; s.ownedBombs.push(bm.id); s.bomb = bm.id;
          saveState(s); window.BeaconSfx?.play("pickup"); renderShop(onChange); onChange?.();
        }
      };
    });

    drawThumbCanvases();
    startSpotlightLoop();
  }

  function openShop(opts, onChange) {
    closeShop();
    if (typeof opts === "function") { onChange = opts; opts = {}; }
    if (opts?.tab) shopTab = opts.tab;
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

  window.BeaconCosmetics = {
    HEROES, COSTUME_TIERS, COSTUME_INFO, BOMBS,
    heroDef, tierDef, loadSave, saveState, getEquippedCostume, getSprite, getPortrait,
    openShop, closeShop, isOpen: () => !!modalEl,
  };
})();
