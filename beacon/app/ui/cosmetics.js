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
    renji: [[[15, 14, 154, 127, 94], [180, 15, 137, 126, 82], [331, 15, 167, 126, 108], [528, 14, 118, 126, 52], [647, 14, 121, 126, 55], [769, 14, 114, 126, 50]], [[67, 171, 106, 110, 61], [208, 171, 232, 110, 76], [487, 152, 198, 129, 131], [707, 171, 128, 110, 82]], [[243, 294, 123, 131, 73], [444, 281, 106, 144, 47], [617, 319, 162, 107, 92]], [[196, 468, 147, 89, 60], [417, 444, 210, 114, 113], [655, 463, 145, 95, 71]]],
    sakura: [[[28, 17, 105, 121, 55], [183, 17, 145, 121, 56], [329, 17, 169, 121, 65], [526, 18, 123, 118, 56], [695, 18, 118, 118, 57], [858, 18, 111, 118, 57]], [[94, 163, 104, 111, 57], [252, 163, 192, 111, 49], [488, 151, 226, 124, 104], [747, 163, 162, 112, 55]], [[223, 300, 111, 109, 62], [405, 289, 192, 120, 71], [627, 328, 144, 81, 65]], [[228, 437, 161, 106, 51], [413, 422, 385, 121, 221]]],
    kuro: [[[28, 34, 104, 95, 65], [187, 33, 110, 96, 66], [356, 29, 104, 100, 68], [520, 44, 121, 85, 75], [705, 18, 123, 111, 68], [875, 21, 122, 108, 66]], [[61, 167, 134, 98, 69], [294, 162, 164, 102, 53], [521, 148, 233, 118, 107], [820, 162, 105, 102, 56]], [[159, 274, 90, 141, 33], [273, 274, 91, 136, 21], [432, 280, 164, 120, 81], [638, 303, 168, 105, 78]], [[96, 439, 282, 101, 123], [417, 425, 302, 114, 151], [779, 434, 131, 105, 53]]],
    volt: [[[30, 22, 86, 142, 47], [193, 16, 142, 148, 54], [378, 22, 148, 142, 52], [596, 24, 98, 139, 49], [740, 24, 102, 139, 54], [893, 24, 101, 139, 53]], [[16, 204, 185, 128, 46], [275, 204, 188, 128, 46], [511, 200, 255, 132, 46]], [[17, 345, 141, 168, 52], [278, 354, 157, 159, 88], [547, 349, 180, 164, 49]], [[19, 542, 281, 134, 47], [348, 537, 363, 139, 46], [733, 542, 211, 134, 55]]],
    astrella: [[[34, 13, 78, 131, 45], [197, 13, 115, 131, 51], [369, 13, 115, 131, 51], [534, 29, 125, 123, 61], [704, 29, 127, 123, 62], [876, 29, 125, 123, 61]], [[56, 156, 205, 163, 45], [296, 156, 162, 163, 44], [566, 225, 27, 59, 15], [604, 211, 116, 86, 66], [803, 194, 149, 125, 44]], [[228, 338, 138, 166, 69], [432, 348, 155, 156, 65], [637, 378, 173, 126, 85]], [[73, 540, 168, 128, 45], [351, 528, 315, 140, 159], [769, 540, 195, 128, 101]]],
    ignis: [[[12, 7, 94, 129, 47], [128, 7, 91, 129, 45], [237, 7, 103, 129, 50], [366, 22, 112, 112, 70], [503, 23, 112, 111, 70], [637, 23, 112, 111, 69]], [[12, 148, 203, 123, 71], [227, 148, 408, 122, 156]], [[15, 316, 166, 93, 59], [257, 272, 153, 141, 75], [478, 276, 101, 138, 45]], [[55, 415, 110, 134, 50], [232, 452, 248, 99, 134], [521, 428, 483, 122, 254]]],
    chrono: [[[11, 19, 123, 145, 79], [184, 19, 123, 145, 78], [356, 19, 122, 145, 78], [548, 19, 107, 145, 51], [713, 19, 107, 145, 51], [878, 19, 107, 145, 51]], [[223, 197, 121, 138, 42], [392, 188, 173, 147, 47], [593, 198, 159, 137, 48]], [[219, 357, 99, 130, 11], [412, 353, 191, 155, 94], [635, 402, 195, 109, 98]], [[196, 541, 127, 128, 80], [385, 550, 179, 122, 109], [662, 551, 145, 119, 81]]],
  };

  const COSTUME_FRAMES = {"astrella_armor":[[[28,2,71,130,37],[115,2,66,130,32],[240,2,71,130,36],[385,29,85,103,48],[544,29,87,103,50],[704,29,94,103,48],[871,29,92,103,48]],[[23,170,99,103,54],[233,143,103,130,45],[424,193,40,33,21],[506,187,52,45,30],[589,179,62,60,31],[698,172,81,72,49],[849,170,85,103,24]],[[108,318,137,98,36],[330,281,153,135,77],[626,281,84,136,45]],[[56,427,195,125,60],[308,425,328,129,217],[677,451,333,103,163]]],"astrella_cyber":[[[37,4,88,129,37],[181,4,87,129,37],[362,30,117,97,56],[515,30,84,97,49],[654,30,116,99,47],[813,30,122,96,57]],[[10,177,123,91,42],[178,147,129,119,39],[339,169,178,97,40],[616,181,54,40,32],[706,176,57,51,36],[810,172,190,91,42]],[[13,320,157,86,42],[226,275,166,133,81],[458,285,100,125,55]],[[16,433,172,120,39],[257,415,357,144,228],[647,465,287,92,163]]],"astrella_legend":[[[51,7,92,129,41],[207,7,93,129,42],[350,23,88,107,45],[455,24,126,106,83],[596,25,106,106,82],[703,25,89,106,49]],[[47,162,116,107,39],[229,150,112,119,38],[390,162,185,107,39],[588,173,137,51,110],[793,162,142,107,38]],[[45,305,82,102,41],[191,279,199,130,87],[493,283,92,124,34]],[[31,443,175,103,80],[240,428,410,117,252],[709,450,224,96,66],[944,508,52,36,30]]],"astrella_street":[[[33,3,64,140,33],[156,2,63,141,32],[319,20,78,114,40],[476,20,79,114,44],[646,20,78,114,41]],[[36,162,66,108,32],[235,162,83,108,31],[462,189,66,37,39],[572,184,72,45,38],[686,180,76,53,27],[859,162,73,108,39]],[[42,301,103,107,43],[316,284,124,127,60],[531,283,56,128,20]],[[32,427,204,122,60],[312,420,338,132,203],[702,456,279,95,151]]],"astrella_yukata":[[[64,9,116,118,51],[229,9,116,118,51],[384,29,119,106,53],[534,29,123,106,57],[687,29,129,106,61],[841,29,132,106,65]],[[60,162,130,108,48],[228,149,122,121,48],[391,162,177,108,48],[582,180,63,50,22],[702,185,38,40,19],[799,163,144,107,42]],[[64,297,154,107,40],[306,280,123,124,56],[544,272,77,132,46]],[[65,416,154,133,43],[270,414,366,134,288],[687,454,262,94,115]]],"chrono_armor":[[[18,9,124,126,50],[170,8,122,126,52],[379,30,143,103,72],[539,25,151,108,73],[691,25,153,108,75],[845,25,156,108,68]],[[18,160,193,112,54],[314,150,306,118,168],[655,161,168,111,54]],[[19,313,175,95,95],[261,272,260,146,103],[564,323,208,87,104]],[[18,449,182,93,113],[273,436,292,110,160],[580,429,162,97,56],[810,444,195,105,97]]],"chrono_cyber":[[[29,14,121,120,40],[179,14,121,120,40],[336,14,122,120,41],[470,29,116,102,69],[611,29,153,102,94],[803,29,152,102,107]],[[35,162,220,107,50],[298,148,281,122,142],[620,162,105,107,51]],[[63,302,124,112,76],[283,281,233,136,97],[575,324,182,88,86]],[[53,451,180,97,96],[301,437,233,111,127],[602,424,141,125,94],[798,444,180,107,92]]],"chrono_legend":[[[34,5,120,131,39],[194,5,120,131,39],[352,27,107,106,58],[546,27,181,106,72],[780,27,181,106,72]],[[37,162,163,111,43],[301,150,321,120,208],[708,161,164,112,44]],[[36,312,98,91,46],[257,285,308,132,125],[640,322,136,91,58]],[[36,451,94,97,45],[172,443,98,108,38],[334,432,418,116,128],[791,442,219,111,120]]],"chrono_street":[[[22,6,65,131,31],[142,6,65,131,31],[303,26,120,110,61],[461,26,111,109,60],[619,26,121,110,63],[779,26,122,109,59]],[[14,167,171,108,50],[210,148,154,124,62],[385,147,215,127,78]],[[27,315,86,102,42],[204,285,236,132,136],[528,307,191,111,89]],[[10,450,191,101,81],[284,444,265,106,102],[602,433,142,120,70]]],"chrono_yukata":[[[14,5,105,131,70],[213,5,84,131,32],[369,26,120,108,57],[537,26,100,108,58],[704,26,133,108,62],[872,26,134,108,61]],[[27,165,163,108,45],[281,147,227,126,134],[554,165,103,108,48]],[[17,318,128,97,54],[260,284,201,131,94],[522,325,195,91,91]],[[17,450,135,105,47],[286,427,405,126,155],[751,448,264,107,97]]],"ignis_armor":[[[9,3,114,132,60],[170,3,124,132,65],[341,23,145,111,83],[522,24,151,110,85],[702,22,140,112,78],[875,22,121,112,58]],[[14,163,154,111,51],[222,145,335,129,168],[599,146,220,128,97]],[[21,329,177,88,56],[257,278,143,139,71],[487,283,98,133,50]],[[11,423,136,131,85],[240,468,209,88,114],[524,429,417,126,229]]],"ignis_cyber":[[[18,7,134,131,62],[180,7,133,131,61],[339,7,134,131,62],[499,19,130,117,76],[663,19,130,117,77],[831,19,128,117,76]],[[13,170,143,95,54],[182,147,370,118,154]],[[16,335,129,75,55],[204,270,154,144,83],[410,271,124,140,54]],[[19,423,142,128,75],[221,464,152,86,80],[460,430,544,121,349]]],"ignis_legend":[[[14,4,103,134,53],[154,4,101,134,51],[317,26,130,109,75],[468,26,134,109,80],[623,26,133,109,81]],[[20,169,152,75,84],[196,147,206,121,74],[430,147,198,121,76]],[[16,312,161,93,57],[246,275,157,135,75],[474,280,117,131,57]],[[32,414,102,133,46],[227,447,224,103,115],[521,445,115,102,47],[656,421,327,126,174]]],"ignis_street":[[[17,8,93,129,45],[150,8,94,129,45],[287,23,112,112,73],[427,27,136,107,91],[605,28,127,106,82]],[[9,166,182,107,54],[206,155,246,118,101],[482,145,219,128,52]],[[17,321,121,92,63],[280,273,138,143,66],[500,273,99,143,45]],[[48,421,99,134,45],[237,467,219,90,113],[542,430,457,125,249]]],"ignis_yukata":[[[24,9,93,131,44],[156,9,97,131,45],[288,9,89,131,43],[401,9,91,131,41],[512,9,92,131,43],[627,9,92,131,40]],[[23,153,124,127,43],[169,157,131,123,43],[317,152,182,128,56]],[[20,292,226,133,88],[264,280,299,146,187]],[[22,437,273,129,112],[332,473,101,93,49],[456,444,298,123,137]]],"kuro_armor":[[[15,34,130,98,67],[160,40,129,92,68],[314,34,123,98,58],[455,20,162,110,80],[639,18,164,112,80],[841,16,162,114,81]],[[15,155,192,118,72],[240,161,208,112,32],[470,155,222,118,7],[717,156,121,117,69],[857,155,149,118,50]],[[228,273,96,143,26],[427,273,100,143,72],[606,320,159,97,77]],[[167,459,140,95,6],[345,425,326,129,214],[701,447,138,107,54]]],"kuro_cyber":[[[34,43,124,83,55],[193,43,125,83,53],[354,24,144,102,75],[523,24,142,102,76],[691,24,142,102,75],[860,24,139,102,73]],[[22,162,189,103,55],[252,148,249,119,61],[519,148,182,103,105],[728,155,110,110,53],[877,155,110,110,54]],[[251,267,93,147,7],[400,275,90,138,79],[548,323,206,92,99]],[[155,457,126,92,10],[318,427,395,123,234],[738,444,108,106,53]]],"kuro_legend":[[[25,40,149,88,69],[207,40,149,88,69],[437,13,144,117,78],[626,13,145,116,75],[823,15,144,115,73]],[[261,148,170,98,90],[462,144,195,106,116],[687,150,277,118,121]],[[185,281,116,131,37],[413,277,235,135,126],[696,306,128,110,53]],[[142,459,169,93,31],[411,421,256,132,110],[714,444,129,109,54]]],"kuro_street":[[[29,29,118,98,51],[191,30,120,97,50],[464,16,140,111,78],[649,16,154,111,81],[852,16,146,111,79]],[[19,145,173,115,61],[260,145,210,115,61],[524,145,206,115,61],[779,156,125,104,9]],[[259,262,83,151,17],[411,269,123,133,77],[642,311,165,103,88]],[[210,451,125,98,8],[366,423,281,127,166],[687,439,103,111,53]]],"kuro_yukata":[[[24,38,102,91,56],[165,43,109,86,58],[307,33,96,96,55],[438,31,123,97,59],[583,31,124,97,59],[729,31,127,97,59]],[[21,166,172,98,51],[226,143,224,120,73],[475,162,203,101,93],[713,173,160,90,28]],[[223,275,124,125,22],[387,284,138,125,95],[589,327,160,86,87]],[[192,459,113,91,48],[362,422,326,130,163],[717,454,101,96,47]]],"renji_cyber":[[[46,11,88,128,41],[217,11,89,127,42],[374,27,102,109,52],[540,27,93,109,57],[709,28,102,108,59],[881,27,103,109,59]],[[29,167,149,107,52],[201,155,299,120,135],[512,154,168,122,62],[704,170,132,105,54],[859,169,148,106,51]],[[11,285,138,129,82],[286,297,206,117,128],[588,314,154,100,82]],[[110,443,125,109,7],[347,423,303,132,179],[704,445,108,110,56]]],"renji_legend":[[[16,6,102,131,57],[165,6,102,131,57],[313,29,111,106,53],[448,30,104,105,52],[578,30,105,105,52],[702,30,114,105,52]],[[29,164,174,106,46],[259,200,202,52,101],[527,149,210,104,95],[834,164,175,105,68]],[[28,280,149,133,98],[292,294,215,119,128],[580,313,189,100,77]],[[68,425,160,126,67],[311,421,285,131,181],[659,443,169,109,55]]],"renji_armor":[[[28,6,143,130,66],[172,6,148,130,68],[346,15,127,120,54],[493,20,112,112,66],[651,20,154,113,69]],[[35,161,200,109,77],[271,149,231,67,117],[533,144,235,109,102],[797,163,199,106,53]],[[41,274,150,139,92],[229,284,228,129,147],[470,312,116,102,52]],[[87,441,227,108,68],[357,421,281,130,147],[653,437,186,114,110]]],"renji_street":[[[10,4,89,133,55],[138,4,89,133,56],[296,22,103,112,56],[450,22,103,112,58],[603,22,102,112,58]],[[24,159,191,107,51],[302,155,187,76,101],[536,149,231,103,108],[826,159,188,107,51]],[[22,275,108,136,51],[249,273,172,139,92],[492,312,99,99,51]],[[74,449,130,102,20],[339,423,325,130,154],[711,437,158,116,92]]],"renji_yukata":[[[17,5,109,131,38],[127,5,71,131,33],[231,5,73,131,32],[328,24,108,110,60],[473,24,107,110,61],[617,24,108,110,61]],[[21,155,179,113,53],[225,162,252,60,152],[498,158,182,91,109],[707,155,108,114,52],[854,155,160,114,49]],[[7,276,150,140,94],[286,278,205,139,111],[585,312,166,103,54]],[[102,451,147,102,61],[291,425,320,129,183],[628,439,151,114,49]]],"sakura_armor":[[[15,6,98,129,48],[134,6,98,129,47],[247,6,74,130,37],[348,21,117,113,59],[483,21,107,113,63],[619,21,107,113,61]],[[17,157,184,115,79],[218,147,572,128,280],[808,157,118,115,62]],[[16,329,176,42,90],[245,302,84,114,37],[404,275,185,145,85],[622,288,166,128,79]],[[16,437,293,117,60],[355,422,300,132,157],[694,437,236,117,60]]],"sakura_cyber":[[[68,12,129,125,46],[217,12,126,124,46],[373,16,146,118,61],[520,16,113,118,68],[684,16,156,117,66],[841,16,148,117,65]],[[49,156,177,115,50],[273,149,231,67,126],[559,149,220,97,149],[824,158,164,113,52]],[[27,325,182,49,100],[259,313,65,99,26],[392,272,197,142,80],[603,299,143,113,73]],[[32,430,225,117,100],[336,426,304,121,159],[679,436,189,111,53],[890,465,105,31,63]]],"sakura_legend":[[[33,8,107,127,34],[163,8,67,127,32],[282,20,85,115,36],[396,22,99,110,53],[527,23,108,109,53],[666,22,99,110,53]],[[17,159,150,113,41],[444,146,179,105,126],[663,159,137,113,40]],[[14,309,95,103,42],[183,282,266,130,106],[497,309,213,103,95]],[[13,425,217,128,104],[248,424,400,128,212],[667,424,345,128,171]]],"sakura_street":[[[12,3,83,132,36],[135,3,84,132,37],[259,19,108,115,63],[408,19,108,115,63],[556,19,108,115,64],[705,19,101,114,61]],[[10,158,185,114,56],[222,158,265,114,56],[519,144,214,128,81],[766,157,194,115,56]],[[11,310,197,104,73],[270,273,224,147,116],[526,303,173,111,85]],[[35,427,139,120,51],[193,437,200,116,53],[408,422,294,131,125],[717,437,131,116,52],[916,454,98,52,50]]],"sakura_yukata":[[[55,7,101,129,31],[183,7,98,129,29],[307,22,133,110,54],[441,22,139,110,60],[581,22,106,110,61],[730,24,135,108,57]],[[44,160,170,114,46],[277,148,201,90,89],[536,141,199,101,70],[774,160,164,114,46]],[[142,311,150,105,70],[347,274,200,141,121],[615,323,166,94,85]],[[35,439,206,114,83],[304,426,297,127,134],[659,439,142,114,48],[890,454,102,57,58]]],"volt_armor":[[[26,14,73,114,43],[157,14,73,114,43],[278,14,74,120,44],[386,16,81,119,40],[520,16,85,119,40],[656,16,85,119,41]],[[17,164,172,106,39],[210,164,204,106,41],[449,164,181,106,59]],[[15,274,134,140,61],[254,294,147,120,70],[436,314,93,100,45]],[[20,436,229,113,39],[262,429,439,120,40],[726,436,287,113,39]]],"volt_cyber":[[[20,8,95,125,54],[160,8,95,125,54],[312,34,98,100,63],[485,34,100,100,65],[625,34,130,100,93],[810,34,115,100,80]],[[32,169,156,104,45],[239,144,202,129,103],[481,169,112,104,14]],[[38,277,131,139,30],[247,283,153,135,68],[483,327,102,90,50]],[[13,441,211,110,42],[240,441,440,110,42],[700,441,316,110,42]]],"volt_legend":[[[18,7,89,121,50],[179,7,88,121,50],[345,7,89,121,50],[491,27,114,108,72],[659,27,114,108,72],[825,27,113,108,65]],[[203,143,228,125,125]],[[7,270,163,145,72],[261,284,163,134,81],[460,317,115,98,66]],[[8,437,183,113,67],[214,433,482,117,66],[711,437,305,113,65]]],"volt_street":[[[20,10,94,127,49],[157,10,94,127,49],[340,10,88,126,41],[468,10,87,126,41],[593,10,88,125,41]],[[14,159,145,114,43],[195,157,176,114,46],[424,144,160,127,60]],[[20,278,110,133,44],[257,286,140,125,69],[484,318,89,93,42]],[[9,436,283,114,45],[318,436,400,114,45],[741,436,274,114,45]]],"volt_yukata":[[[31,11,110,125,43],[152,11,89,125,64],[293,27,133,109,58],[427,27,94,109,62],[522,27,154,109,64],[677,27,161,109,61]],[[7,165,201,104,44],[278,155,271,114,44],[582,165,198,104,46]],[[14,273,139,142,77],[262,285,206,132,96],[506,319,109,98,51]],[[7,439,281,111,45],[300,439,416,111,45],[732,439,281,111,45]]]};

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
          if (previewAnim === "idle") {
            f = row[0];
          } else if (previewAnim === "walk" && sp.frames[0].length < 7) {
            const wFrames = row.length >= 7 ? row.slice(1) : (row.length >= 4 ? row.slice(Math.max(1, row.length - 3)) : row);
            f = wFrames[Math.floor(now / 95) % wFrames.length];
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
            const walkBob = previewAnim === "walk" ? Math.abs(Math.sin(walkPhase)) * 5 : 0;
            c.save();
            c.translate(W / 2, H - 26 - walkBob);
            if (previewAnim === "walk" && sp.frames[0].length < 7) {
              const split = 0.64;
              const shUp = Math.round(sh * split);
              const shLo = sh - shUp;
              const dhUp = shUp * scale;
              const dhLo = shLo * scale;
              const swing = Math.sin(walkPhase) * 0.24;
              const lift = 1 - Math.abs(Math.sin(walkPhase)) * 0.08;
              // Lower legs pivoted at the hip line so boots visibly swing through a full stride
              c.save();
              c.translate(0, -dhLo);
              c.transform(1, 0, swing, lift, 0, 0);
              c.drawImage(sp.img, sx, sy + shUp, sw, shLo, -anchor, 0, dw, dhLo);
              c.restore();
              // Upper body welded cleanly at waist with slight forward run lean
              c.save();
              c.translate(0, -dhLo);
              c.rotate(0.05 + Math.sin(walkPhase) * 0.03);
              c.drawImage(sp.img, sx, sy, sw, shUp + 1, -anchor, -dhUp, dw, dhUp + 1);
              c.restore();
            } else {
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
