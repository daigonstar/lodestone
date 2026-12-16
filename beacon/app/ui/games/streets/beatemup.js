// Beacon Streets — 32-bit 4-Stage Scrolling Beat 'Em Up for Beacon Calls.
// Rooftop -> Volcano -> Military Base -> Secret Lab, starring the 7 Beacon heroes.
(function () {
  const W = 960;
  const H = 540;
  const Z_MIN = 368;
  const Z_MAX = 514;
  const STAGE_LEN = 6400;
  const SAVE_KEY = "beacon_bomber_save_v1";

  // Shared Beacon Heroes (3 free starters, 4 unlockable, secret boss Kaelen Voss hidden until all 7 core heroes are owned)
  const CHARACTERS = [
    { id: "renji",    name: "Renji",       title: "Beacon Striker",       cost: 0,     color: "#ff8426", special: "Flame Dash",   desc: "Blazing sword dash through crowds.",   speed: 255, hp: 130, atk: 16, jump: 500 },
    { id: "sakura",   name: "Sakura",      title: "Blossom Ronin",        cost: 0,     color: "#f472b6", special: "Sakura Wave",  desc: "Piercing petal blade shockwave.",      speed: 275, hp: 118, atk: 15, jump: 525 },
    { id: "kuro",     name: "Kuro",        title: "Shadow Shinobi",       cost: 0,     color: "#f43f5e", special: "Shuriken Fan", desc: "Crimson phantom shuriken & blink.",    speed: 295, hp: 112, atk: 17, jump: 540 },
    { id: "volt",     name: "Volt",        title: "Cyber Valkyrie",       cost: 250,   color: "#38bdf8", special: "Arc Pulse",    desc: "High-voltage piercing plasma orb.",    speed: 265, hp: 125, atk: 16, jump: 515 },
    { id: "ignis",    name: "Ignis",       title: "Inferno Brawler",      cost: 450,   color: "#fbbf24", special: "Inferno Rush", desc: "Massive roaring inferno charge.",      speed: 235, hp: 150, atk: 20, jump: 485 },
    { id: "chrono",   name: "Chrono",      title: "Time Phantom",         cost: 1200,  color: "#34d399", special: "Time Rift",    desc: "Blink-strike & temporal slash rift.",  speed: 270, hp: 126, atk: 18, jump: 515 },
    { id: "astrella", name: "Astrella",    title: "Astral Mage",          cost: 2500,  color: "#c084fc", special: "Astral Comet", desc: "Sovereign cosmic comet & starlight.",  speed: 255, hp: 125, atk: 20, jump: 525 },
    { id: "voss",     name: "Kaelen Voss", title: "The Hollow Architect", cost: 10000, color: "#a855f7", special: "Phase Lance",  desc: "Secret Boss. Commands the Phase-Weave.", speed: 275, hp: 155, atk: 22, jump: 525, secret: true },
  ];
  function visibleStreetsChars() {
    const unlocked = state?.save?.unlocked || [];
    return CHARACTERS.filter((c) => !c.secret || unlocked.includes(c.id) || (window.BeaconCosmetics?.isHeroVisible?.(c.id, unlocked) ?? false));
  }

  // Exact hero sprite frames (Row 0: Idle 0..1 & Walk 2..end, Row 1: Light, Row 2: Heavy, Row 3: Special)
  const HERO_FRAMES = {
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

  // Exact enemy & boss sprite frames extracted from the 12 32-bit sprite sheets
  const ENEMY_FRAMES = {
    s1_hollow: [
      [[46, 22, 84, 165, 42], [208, 22, 93, 165, 46], [381, 18, 90, 169, 45], [538, 20, 129, 167, 64], [723, 28, 91, 159, 45], [892, 27, 90, 160, 45]],
      [[88, 215, 119, 163, 59], [298, 226, 180, 152, 90], [547, 226, 194, 152, 97], [811, 226, 124, 152, 62]],
      [[88, 215, 119, 163, 59], [298, 226, 180, 152, 90], [547, 226, 194, 152, 97], [811, 226, 124, 152, 62]],
      [[99, 400, 118, 170, 59], [284, 414, 135, 156, 67], [473, 414, 195, 140, 97], [725, 516, 210, 55, 105]],
    ],
    s1_trooper: [
      [[33, 21, 111, 167, 55], [202, 21, 112, 166, 56], [372, 21, 111, 168, 55], [542, 21, 111, 168, 55], [711, 21, 112, 167, 56], [880, 21, 111, 167, 55]],
      [[93, 213, 121, 162, 60], [293, 224, 163, 151, 81], [527, 224, 195, 151, 97], [763, 222, 178, 153, 89]],
      [[93, 213, 121, 162, 60], [293, 224, 163, 151, 81], [527, 224, 195, 151, 97], [763, 222, 178, 153, 89]],
      [[84, 411, 143, 152, 71], [301, 401, 139, 162, 69], [508, 415, 173, 135, 86], [741, 504, 193, 59, 96]],
    ],
    s1_shinobi: [
      [[44, 46, 138, 144, 69], [210, 63, 127, 127, 63], [378, 45, 109, 145, 54], [530, 44, 134, 145, 67], [688, 60, 138, 130, 69], [861, 46, 122, 144, 61]],
      [[160, 215, 117, 155, 58], [313, 236, 175, 134, 87], [506, 227, 210, 143, 105], [728, 243, 154, 127, 77]],
      [[160, 215, 117, 155, 58], [313, 236, 175, 134, 87], [506, 227, 210, 143, 105], [728, 243, 154, 127, 77]],
      [[176, 399, 109, 151, 54], [340, 418, 108, 132, 54], [490, 399, 153, 123, 76], [678, 490, 179, 63, 89]],
    ],
    s1_choir: [
      [[35, 31, 121, 153, 60], [191, 31, 134, 152, 67], [356, 32, 144, 152, 72], [530, 33, 141, 150, 70], [698, 33, 142, 150, 71], [881, 31, 121, 153, 60]],
      [[80, 192, 131, 188, 65], [279, 198, 101, 182, 50], [446, 241, 267, 139, 133], [741, 244, 177, 136, 88]],
      [[80, 192, 131, 188, 65], [279, 198, 101, 182, 50], [446, 241, 267, 139, 133], [741, 244, 177, 136, 88]],
      [[92, 411, 146, 150, 73], [276, 407, 168, 154, 84], [474, 413, 208, 131, 104], [724, 507, 183, 59, 91]],
    ],
    // Bosses with their own redesigned sheets (2026-12-16): rows = walk 6, attack 4 (used for both attack kinds), hurt/fall 4
    s1_boss_bruiser: Object.assign([[[13,2,226,247,120],[239,0,226,250,126],[465,7,220,242,107],[685,5,227,245,118],[912,0,218,250,121],[1130,4,224,246,136]],[[6,267,320,236,223],[359,261,284,240,75],[670,264,301,247,154],[1001,265,250,240,124]],[[6,267,320,236,223],[359,261,284,240,75],[670,264,301,247,154],[1001,265,250,240,124]],[[23,516,238,242,140],[286,539,203,219,78],[516,543,264,207,161],[799,609,292,151,144]]], { fullWalk: true }),
    s1_boss_shinobi: Object.assign([[[50,57,192,201,137],[273,70,176,186,65],[501,58,146,203,54],[697,55,185,199,57],[907,63,191,194,64],[1139,58,167,199,57]],[[209,285,162,213,81],[414,313,235,185,56],[670,294,281,203,119],[963,322,209,176,53]],[[209,285,162,213,81],[414,313,235,185,56],[670,294,281,203,119],[963,322,209,176,53]],[[212,528,169,210,86],[441,528,154,208,88],[624,529,236,192,137],[891,649,256,86,123]]], { fullWalk: true }),
    s1_boss_choir: Object.assign([[[33,18,175,227,60],[243,18,189,225,68],[453,20,212,225,89],[691,23,201,221,77],[915,22,201,222,77],[1159,18,172,227,59]],[[104,254,180,251,97],[355,257,158,248,68],[581,299,373,206,79],[984,303,239,202,70]],[[104,254,180,251,97],[355,257,158,248,68],[581,299,373,206,79],[984,303,239,202,70]],[[122,524,195,222,80],[366,525,224,221,95],[629,544,277,179,124],[940,673,265,79,151]]], { fullWalk: true }),
    s1_boss_pyro: Object.assign([[[21,0,218,249,115],[245,0,219,250,97],[471,0,216,249,74],[690,0,220,250,86],[919,0,210,250,89],[1135,0,219,250,101]],[[18,258,308,245,131],[357,258,296,244,77],[670,258,302,253,154],[1001,258,238,248,97]],[[18,258,308,245,131],[357,258,296,244,77],[670,258,302,253,154],[1001,258,238,248,97]],[[21,512,242,246,142],[263,512,241,246,101],[504,543,277,207,178],[781,511,310,249,154]]], { fullWalk: true }),
    s1_bruiser: [
      [[16, 17, 152, 170, 76], [185, 15, 153, 173, 76], [355, 22, 150, 165, 75], [520, 20, 153, 168, 76], [692, 17, 146, 171, 73], [855, 20, 153, 168, 76]],
      [[14, 208, 216, 170, 108], [271, 219, 213, 158, 106], [505, 220, 220, 164, 110], [754, 222, 167, 158, 83]],
      [[14, 208, 216, 170, 108], [271, 219, 213, 158, 106], [505, 220, 220, 164, 110], [754, 222, 167, 158, 83]],
      [[18, 398, 168, 172, 84], [216, 406, 152, 164, 76], [389, 409, 198, 155, 99], [602, 462, 219, 110, 109]],
    ],
    s1_boss_vex: [
      [[21, 18, 129, 169, 64], [193, 18, 130, 169, 65], [363, 19, 131, 168, 65], [531, 16, 131, 171, 65], [703, 16, 123, 171, 61], [870, 16, 126, 171, 63]],
      [[26, 230, 129, 148, 64], [215, 234, 154, 142, 77], [399, 212, 214, 166, 107], [623, 220, 226, 158, 113], [856, 219, 148, 159, 74]],
      [[26, 230, 129, 148, 64], [215, 234, 154, 142, 77], [399, 212, 214, 166, 107], [623, 220, 226, 158, 113], [856, 219, 148, 159, 74]],
      [[113, 390, 127, 179, 63], [302, 401, 134, 168, 67], [491, 452, 175, 111, 87], [684, 492, 223, 75, 111]],
    ],
    s1_boss_takeda: [
      [[9, 34, 157, 154, 78], [180, 34, 157, 153, 78], [354, 29, 157, 158, 78], [528, 24, 153, 164, 76], [696, 23, 154, 163, 77], [858, 30, 157, 158, 78]],
      [[10, 236, 177, 145, 88], [207, 206, 156, 175, 78], [395, 217, 201, 164, 100], [610, 245, 190, 136, 95], [809, 235, 156, 146, 78]],
      [[10, 236, 177, 145, 88], [207, 206, 156, 175, 78], [395, 217, 201, 164, 100], [610, 245, 190, 136, 95], [809, 235, 156, 146, 78]],
      [[21, 412, 133, 154, 66], [186, 412, 136, 154, 68], [353, 443, 133, 122, 66], [520, 500, 192, 71, 96]],
    ],
    stage1_thug: [
      [[191, 3, 70, 135, 33], [309, 3, 70, 135, 33], [441, 3, 84, 133, 41], [591, 3, 78, 133, 38], [738, 3, 80, 133, 39]],
      [[276, 154, 87, 124, 43], [420, 154, 137, 124, 43], [586, 154, 130, 124, 42]],
      [[250, 290, 107, 122, 49], [416, 285, 175, 127, 44], [634, 290, 106, 122, 50]],
      [[291, 419, 100, 137, 26], [642, 428, 101, 128, 50]],
    ],
    stage1_sprinter: [
      [[13, 34, 130, 94, 64], [184, 34, 113, 94, 51], [379, 13, 143, 115, 55], [541, 13, 143, 115, 55], [701, 13, 143, 115, 55], [865, 13, 142, 115, 55]],
      [[13, 150, 137, 116, 52], [191, 148, 199, 118, 72], [457, 150, 125, 115, 50], [623, 150, 102, 116, 52]],
      [[14, 300, 107, 91, 56], [169, 289, 152, 102, 47], [363, 279, 259, 112, 67], [675, 298, 83, 94, 41]],
      [[165, 403, 124, 109, 55], [385, 411, 214, 140, 105], [658, 429, 104, 123, 52], [822, 429, 75, 122, 36]],
    ],
    stage1_boss_enforcer: [
      [[13, 16, 145, 137, 77], [170, 16, 145, 137, 76], [347, 20, 86, 133, 40], [456, 19, 119, 134, 52], [589, 19, 94, 134, 42]],
      [[22, 174, 173, 100, 51], [210, 164, 201, 110, 100], [465, 174, 124, 100, 51]],
      [[31, 287, 99, 130, 49], [348, 306, 149, 110, 70], [530, 320, 120, 96, 69]],
      [[17, 432, 271, 116, 113], [351, 432, 80, 116, 38], [502, 435, 103, 112, 48]],
    ],
    stage2_magma_trooper: [
      [[36, 10, 85, 124, 42], [193, 10, 85, 124, 42], [357, 7, 88, 127, 43], [533, 7, 102, 127, 43], [714, 7, 103, 127, 41], [884, 7, 101, 127, 48]],
      [[33, 154, 100, 120, 46], [190, 147, 261, 127, 65], [536, 161, 98, 113, 50]],
      [[24, 282, 100, 136, 50], [209, 284, 96, 134, 46], [482, 336, 108, 81, 54]],
      [[11, 443, 397, 108, 55], [424, 433, 96, 123, 51], [574, 431, 96, 123, 47], [704, 434, 75, 122, 51]],
    ],
    stage2_magma_hound: [
      [[12, 13, 163, 98, 81], [204, 13, 162, 98, 80], [392, 12, 193, 99, 97], [599, 12, 200, 99, 87], [815, 12, 196, 99, 77]],
      [[15, 155, 180, 87, 85], [227, 146, 256, 96, 132], [519, 144, 179, 98, 72]],
      [[10, 269, 192, 130, 85], [239, 302, 119, 100, 58], [384, 268, 240, 131, 95], [649, 305, 144, 97, 75]],
      [[20, 425, 183, 116, 71], [245, 427, 329, 114, 86], [609, 414, 169, 127, 89]],
    ],
    stage2_boss_golem: [
      [[22, 7, 130, 138, 62], [196, 7, 129, 138, 61], [369, 7, 130, 138, 61], [550, 8, 134, 137, 59], [734, 6, 119, 139, 64]],
      [[213, 166, 106, 100, 44], [356, 154, 178, 112, 42], [557, 166, 139, 100, 42]],
      [[206, 274, 122, 139, 65], [378, 306, 114, 105, 54], [530, 304, 180, 106, 94]],
      [[220, 431, 115, 120, 58], [362, 430, 194, 121, 57], [578, 427, 132, 123, 66]],
    ],
    stage3_riot_trooper: [
      [[50, 16, 87, 118, 39], [188, 16, 87, 118, 39], [332, 29, 99, 105, 42], [480, 29, 107, 104, 43], [625, 29, 104, 104, 44], [768, 29, 102, 105, 43]],
      [[36, 166, 111, 108, 38], [177, 166, 87, 108, 38], [286, 146, 166, 128, 52], [476, 166, 111, 108, 36]],
      [[33, 299, 103, 103, 40], [168, 299, 94, 103, 40], [284, 298, 183, 104, 80], [522, 300, 135, 102, 50]],
      [[32, 410, 82, 138, 38], [170, 416, 89, 132, 42], [304, 438, 148, 111, 74], [505, 423, 98, 125, 55]],
    ],
    stage3_commando: [
      [[14, 4, 116, 131, 54], [191, 4, 117, 131, 55], [401, 17, 150, 118, 58], [619, 17, 158, 118, 58], [832, 17, 152, 118, 58]],
      [[11, 151, 173, 124, 56], [241, 141, 191, 134, 53], [518, 150, 136, 125, 57]],
      [[9, 286, 139, 129, 56], [200, 287, 273, 128, 55], [506, 286, 140, 129, 55]],
      [[9, 480, 247, 70, 74], [299, 447, 253, 106, 96], [604, 428, 146, 127, 74]],
    ],
    stage3_boss_commander: [
      [[15, 12, 145, 142, 71], [184, 12, 145, 142, 71], [344, 12, 145, 142, 72], [579, 17, 154, 133, 77], [758, 17, 169, 135, 84]],
      [[22, 168, 132, 113, 52], [202, 170, 316, 110, 115], [555, 168, 119, 113, 52]],
      [[21, 313, 212, 105, 53], [290, 289, 362, 130, 86], [666, 333, 97, 85, 48]],
      [[131, 425, 155, 122, 65], [376, 437, 159, 113, 54], [614, 427, 157, 123, 70], [874, 436, 119, 114, 52]],
    ],
    stage4_hazmat: [
      [[31, 9, 83, 125, 39], [178, 9, 83, 125, 38], [325, 9, 82, 125, 39], [467, 9, 77, 126, 42], [604, 9, 79, 126, 43], [745, 9, 85, 126, 48], [890, 9, 87, 126, 49]],
      [[25, 156, 119, 118, 43], [237, 146, 263, 127, 80], [608, 161, 115, 112, 46]],
      [[32, 313, 92, 100, 45], [200, 286, 470, 127, 140], [695, 288, 300, 125, 115]],
      [[69, 418, 349, 137, 130], [493, 434, 110, 121, 55]],
    ],
    stage4_mutant: [
      [[18, 13, 116, 122, 56], [165, 13, 116, 122, 56], [355, 12, 143, 122, 55], [517, 13, 150, 120, 55], [685, 12, 155, 121, 55], [856, 10, 146, 123, 57]],
      [[12, 156, 188, 114, 58], [229, 145, 197, 120, 58], [444, 145, 166, 120, 64], [633, 150, 123, 119, 60]],
      [[47, 277, 116, 140, 53], [264, 277, 116, 140, 53], [445, 315, 186, 101, 80]],
      [[49, 425, 121, 128, 53], [263, 428, 123, 125, 53], [463, 433, 126, 120, 54]],
    ],
    stage4_boss_dr_apex: [
      [[29, 10, 126, 125, 58], [199, 10, 126, 125, 58], [368, 10, 127, 125, 58], [524, 22, 166, 113, 80], [702, 27, 190, 108, 90]],
      [[293, 147, 216, 125, 92], [542, 155, 136, 119, 60]],
      [[26, 291, 158, 119, 62], [232, 291, 512, 119, 80], [777, 291, 225, 119, 63]],
      [[52, 430, 123, 122, 54], [285, 421, 266, 132, 110], [592, 422, 157, 129, 68]],
    ],
  };

  // Prop sheets (individual item bounding boxes [x, y, w, h])
  const PROP_BOXES = {
    s1_props_cinder:   [[38, 144, 300, 293], [380, 150, 281, 296], [702, 77, 292, 382]],
    s1_props_shrine:   [[35, 121, 313, 325], [404, 65, 223, 447], [675, 140, 305, 302]],
    s1_props_foundry:  [[30, 97, 354, 387], [416, 101, 265, 375], [712, 77, 280, 418]],
    s1_props_monorail: [[30, 127, 321, 316], [392, 79, 278, 418], [719, 78, 275, 413]],
    s1_props_loom:     [[68, 86, 205, 401], [350, 115, 298, 340], [695, 151, 297, 293]],
    pickups: [[23, 25, 210, 208], [279, 25, 210, 208], [23, 279, 210, 210], [279, 279, 210, 210]],
    stage1_rooftop_props: [[13, 198, 108, 116], [137, 200, 66, 112], [220, 200, 108, 113], [345, 203, 69, 107], [429, 214, 70, 92]],
    stage2_volcano_props: [[39, 47, 199, 194], [279, 44, 194, 200], [83, 261, 128, 208], [292, 267, 173, 202]],
    stage3_military_props: [[53, 64, 186, 141], [335, 35, 103, 180], [33, 302, 226, 152], [322, 266, 129, 216]],
    stage4_lab_props: [[46, 23, 164, 226], [263, 56, 207, 181], [59, 265, 144, 215], [288, 261, 189, 223]],
  };

  const ENEMY_TYPES = {
    s1_hollow:             { name: "Hollow",                 hp: 54,  atk: 9,  spd: 108, range: 66,  scale: 1.04, score: 130, boss: false, color: "#a855f7" },
    s1_hollow_feral:       { name: "Feral Hollow",           hp: 44,  atk: 11, spd: 162, range: 68,  scale: 0.98, score: 155, boss: false, color: "#f43f5e", baseSprite: "s1_hollow", tintFilter: "hue-rotate(95deg) saturate(1.45)" },
    s1_hollow_overcharged: { name: "Overcharged Hollow",     hp: 62,  atk: 12, spd: 112, range: 210, scale: 1.06, score: 180, boss: false, ranged: true, projColor: "#38bdf8", color: "#38bdf8", baseSprite: "s1_hollow", tintFilter: "hue-rotate(-85deg) saturate(1.55) brightness(1.1)" },
    s1_trooper:            { name: "Archon Trooper",         hp: 74,  atk: 12, spd: 122, range: 76,  scale: 1.06, score: 175, boss: false, color: "#38bdf8" },
    s1_trooper_riot:       { name: "Archon Riot Captain",    hp: 112, atk: 15, spd: 110, range: 82,  scale: 1.12, score: 240, boss: false, color: "#f59e0b", baseSprite: "s1_trooper", tintFilter: "hue-rotate(155deg) saturate(1.4)" },
    s1_trooper_sniper:     { name: "Archon Pulse Marksman",  hp: 66,  atk: 14, spd: 130, range: 235, scale: 1.02, score: 215, boss: false, ranged: true, projColor: "#34d399", color: "#34d399", baseSprite: "s1_trooper", tintFilter: "hue-rotate(-55deg) saturate(1.45)" },
    s1_shinobi:            { name: "Red Circuit Shinobi",    hp: 64,  atk: 14, spd: 178, range: 78,  scale: 1.02, score: 210, boss: false, color: "#f43f5e" },
    s1_shinobi_phantom:    { name: "Ash-Veil Phantom",       hp: 58,  atk: 16, spd: 205, range: 82,  scale: 1.00, score: 250, boss: false, color: "#c084fc", baseSprite: "s1_shinobi", tintFilter: "hue-rotate(-70deg) saturate(1.5) brightness(1.08)" },
    s1_choir:              { name: "Glass Choir Enforcer",   hp: 78,  atk: 14, spd: 126, range: 225, scale: 1.05, score: 235, boss: false, ranged: true, projColor: "#38bdf8", color: "#818cf8" },
    s1_choir_cantor:       { name: "Glass Choir Cantor",     hp: 96,  atk: 17, spd: 118, range: 245, scale: 1.10, score: 280, boss: false, ranged: true, projColor: "#f43f5e", color: "#fb7185", baseSprite: "s1_choir", tintFilter: "hue-rotate(140deg) saturate(1.5)" },
    s1_bruiser:            { name: "Syndicate Exo-Bruiser",  hp: 155, atk: 19, spd: 102, range: 94,  scale: 1.24, score: 340, boss: false, color: "#f59e0b" },
    s1_bruiser_pyro:       { name: "Foundry Pyro-Mech",      hp: 175, atk: 22, spd: 98,  range: 98,  scale: 1.28, score: 390, boss: false, color: "#ef4444", baseSprite: "s1_bruiser", tintFilter: "hue-rotate(-28deg) saturate(1.65) contrast(1.08)" },
    s1_boss_bruiser:       { name: "TUNNEL EXO-CAPTAIN",     hp: 340, atk: 20, spd: 108, range: 104, scale: 1.36, score: 1100, boss: true, color: "#38bdf8" },
    s1_boss_shinobi:       { name: "ASH-VEIL SHADOW CAPTAIN",hp: 360, atk: 20, spd: 185, range: 92,  scale: 1.24, score: 1250, boss: true, color: "#f43f5e" },
    s1_boss_choir:         { name: "GLASS CHOIR ARCH-CANTOR",hp: 400, atk: 22, spd: 124, range: 230, scale: 1.28, score: 1400, boss: true, ranged: true, projColor: "#c084fc", color: "#c084fc" },
    s1_boss_pyro:          { name: "FOUNDRY PYRO-JUGGERNAUT",hp: 420, atk: 24, spd: 104, range: 118, scale: 1.42, score: 1500, boss: true, ranged: true, projColor: "#f97316", color: "#f97316" },
    s1_boss_vex:           { name: "ECHO-09 (VEX)",          hp: 420, atk: 22, spd: 148, range: 112, scale: 1.24, score: 1500, boss: true, color: "#f43f5e" },
    s1_boss_takeda:        { name: "HOLLOWED MASTER TAKEDA", hp: 500, atk: 24, spd: 118, range: 124, scale: 1.28, score: 1900, boss: true, ranged: true, projColor: "#a855f7", color: "#c084fc" },
    boss_ignis:            { name: "IGNIS — EMBER BRAWLER",  hp: 440, atk: 24, spd: 144, range: 112, scale: 1.18, score: 1650, boss: true, ranged: true, projColor: "#f97316", color: "#fbbf24", heroSprite: "ignis" },
    boss_chrono:           { name: "CHRONO — TIME KEEPER",   hp: 520, atk: 25, spd: 156, range: 120, scale: 1.18, score: 2050, boss: true, ranged: true, projColor: "#34d399", color: "#34d399", heroSprite: "chrono" },
    boss_voss:             { name: "KAELEN VOSS — WEAVE ARCHITECT", hp: 680, atk: 29, spd: 146, range: 132, scale: 1.24, score: 2900, boss: true, ranged: true, projColor: "#a855f7", color: "#c084fc", heroSprite: "voss" },
    stage1_thug:           { name: "Rooftop Thug",     hp: 58,  atk: 9,  spd: 120, range: 64,  scale: 1.02, score: 120, boss: false },
    stage1_sprinter:       { name: "Knife Sprinter",   hp: 46,  atk: 11, spd: 175, range: 68,  scale: 0.98, score: 150, boss: false },
    stage1_boss_enforcer:  { name: "THE ENFORCER",     hp: 340, atk: 20, spd: 112, range: 96,  scale: 1.32, score: 1000, boss: true, color: "#ff5722" },
    stage2_magma_trooper:  { name: "Magma Trooper",    hp: 74,  atk: 12, spd: 126, range: 74,  scale: 1.04, score: 170, boss: false },
    stage2_magma_hound:    { name: "Magma Hound",      hp: 56,  atk: 13, spd: 195, range: 72,  scale: 0.96, score: 185, boss: false },
    stage2_boss_golem:     { name: "OBSIDIAN GOLEM",   hp: 420, atk: 24, spd: 98,  range: 108, scale: 1.42, score: 1400, boss: true, color: "#fb923c" },
    stage3_riot_trooper:   { name: "Riot Trooper",     hp: 94,  atk: 13, spd: 112, range: 74,  scale: 1.06, score: 210, boss: false },
    stage3_commando:       { name: "Base Commando",    hp: 72,  atk: 15, spd: 138, range: 220, scale: 1.02, score: 240, boss: false, ranged: true, projColor: "#facc15" },
    stage3_boss_commander: { name: "IRON COMMANDER",   hp: 500, atk: 25, spd: 108, range: 118, scale: 1.38, score: 1800, boss: true, ranged: true, projColor: "#f97316", color: "#eab308" },
    stage4_hazmat:         { name: "Hazmat Guard",     hp: 92,  atk: 15, spd: 132, range: 86,  scale: 1.04, score: 240, boss: false },
    stage4_mutant:         { name: "Bio-Construct",    hp: 135, atk: 19, spd: 148, range: 88,  scale: 1.18, score: 320, boss: false },
    stage4_boss_dr_apex:   { name: "DR. APEX",         hp: 620, atk: 28, spd: 124, range: 130, scale: 1.42, score: 2500, boss: true, ranged: true, projColor: "#22d3ee", color: "#06b6d4" },
  };

  const STAGES = [
    {
      id: 0, key: "rooftop", name: "CH. 1: RAIN OVER CINDER-WARD", short: "Cinder-Ward", icon: "🌧️",
      partA: "PART 1A · CINDER-WARD STREETS", partB: "PART 1B · SECTOR 4 TRANSIT TUNNEL",
      sceneA: "s1_cinder_ward_25d.jpg", sceneB: "s1_transit_tunnel_25d.jpg",
      bg: "stage1_rooftop_bg", floor: "stage1_rooftop_floor", props: "s1_props_cinder",
      tint: "rgba(30, 16, 62, 0.08)", tintB: "rgba(8, 28, 48, 0.10)", accent: "#38bdf8", weather: "rain",
      waves: [
        // Part 1A · Cinder-Ward Streets — Hollow infestation & stray scout patrol
        { triggerX: 600,  enemies: [["s1_hollow", 1], ["s1_hollow_feral", 1], ["s1_hollow", -1]] },
        { triggerX: 1320, enemies: [["s1_hollow", 1], ["s1_hollow_feral", -1], ["s1_hollow_overcharged", 1], ["s1_hollow", 1]] },
        { triggerX: 2040, enemies: [["s1_hollow_feral", 1], ["s1_hollow_overcharged", -1], ["s1_hollow", 1], ["s1_hollow_feral", -1]] },
        { triggerX: 2680, enemies: [["s1_hollow_overcharged", 1], ["s1_hollow_feral", -1], ["s1_trooper", 1], ["s1_trooper_sniper", 1]] },
        // Part 1B · Sector 4 Transit Tunnel — Archon Convoy Escort & Tunnel Exo-Captain
        { triggerX: 3600, enemies: [["s1_trooper", -1], ["s1_trooper_sniper", 1], ["s1_trooper", 1], ["s1_trooper", -1]] },
        { triggerX: 4320, enemies: [["s1_trooper_riot", 1], ["s1_trooper", -1], ["s1_trooper_sniper", 1], ["s1_trooper", -1]] },
        { triggerX: 5040, enemies: [["s1_trooper_riot", 1], ["s1_bruiser", -1], ["s1_trooper_sniper", 1], ["s1_trooper", -1]] },
        { triggerX: 5720, boss: "s1_boss_bruiser", introBeat: "captain_intro", enemies: [["s1_trooper", -1], ["s1_trooper_sniper", 1]] },
      ],
    },
    {
      id: 1, key: "shrine", name: "CH. 2: ROOFTOPS & UNDERGROUND TEMPLE", short: "Shrine", icon: "⛩️",
      partA: "PART 2A · ASH-VEIL ROOFTOPS", partB: "PART 2B · UNDERGROUND TEMPLE",
      sceneA: "s1_rooftops_25d.jpg", sceneB: "s1_temple_25d.jpg",
      bg: "stage1_rooftop_bg", floor: "stage1_rooftop_floor", props: "s1_props_shrine",
      tint: "rgba(48, 8, 28, 0.06)", tintB: "rgba(38, 12, 62, 0.08)", accent: "#f472b6", weather: "embers",
      waves: [
        // Part 2A · Ash-Veil Rooftops — Red Circuit Shinobi & Phantoms
        { triggerX: 600,  enemies: [["s1_shinobi", 1], ["s1_shinobi_phantom", -1], ["s1_shinobi", 1]] },
        { triggerX: 1320, enemies: [["s1_shinobi", 1], ["s1_shinobi", -1], ["s1_shinobi_phantom", 1], ["s1_shinobi_phantom", -1]] },
        { triggerX: 2040, enemies: [["s1_shinobi_phantom", 1], ["s1_shinobi", -1], ["s1_shinobi", 1], ["s1_shinobi_phantom", -1]] },
        { triggerX: 2680, boss: "s1_boss_shinobi", introBeat: "rooftop_intro", enemies: [["s1_shinobi", -1], ["s1_shinobi_phantom", 1]] },
        // Part 2B · Underground Temple — Glass Choir Cultists & Shrine-bound Hollows
        { triggerX: 3600, enemies: [["s1_choir", 1], ["s1_choir_cantor", -1], ["s1_choir", 1], ["s1_hollow_overcharged", -1]] },
        { triggerX: 4320, enemies: [["s1_choir", 1], ["s1_choir", -1], ["s1_choir_cantor", 1], ["s1_choir_cantor", -1]] },
        { triggerX: 5040, enemies: [["s1_choir_cantor", 1], ["s1_hollow_overcharged", -1], ["s1_choir", 1], ["s1_choir_cantor", -1]] },
        { triggerX: 5720, boss: "s1_boss_choir", introBeat: "choir_intro", enemies: [["s1_choir", -1], ["s1_choir_cantor", 1]] },
      ],
    },
    {
      id: 2, key: "volcano", name: "CH. 3: DOCKYARD & FOUNDRY", short: "Foundry", icon: "🔥",
      partA: "PART 3A · INDUSTRIAL DOCKYARD", partB: "PART 3B · CINDER FOUNDRY CRUCIBLE",
      sceneA: "s1_dockyard_25d.jpg", sceneB: "s1_foundry_25d.jpg",
      bg: "stage2_volcano_bg", floor: "stage2_volcano_floor", props: "s1_props_foundry",
      tint: "rgba(95, 22, 6, 0.06)", tintB: "rgba(120, 32, 8, 0.10)", accent: "#f97316", weather: "embers",
      waves: [
        // Part 3A · Industrial Dockyard — Archon Dock Security, Cargo Bruisers & Ignis
        { triggerX: 600,  enemies: [["s1_trooper", 1], ["s1_trooper_riot", 1], ["s1_trooper_sniper", -1]] },
        { triggerX: 1320, enemies: [["s1_trooper_riot", 1], ["s1_bruiser", -1], ["s1_trooper_sniper", 1], ["s1_trooper", -1]] },
        { triggerX: 2040, enemies: [["s1_bruiser", 1], ["s1_trooper_riot", -1], ["s1_trooper_sniper", 1], ["s1_trooper_riot", -1]] },
        { triggerX: 2680, boss: "boss_ignis", introBeat: "ignis_intro", enemies: [["s1_trooper", -1], ["s1_trooper_riot", 1]] },
        // Part 3B · Cinder Foundry Crucible — Foundry Pyro-Mechs & Heavy Armored Units
        { triggerX: 3600, enemies: [["s1_bruiser_pyro", 1], ["s1_trooper_riot", 1], ["s1_bruiser", -1], ["s1_trooper_sniper", -1]] },
        { triggerX: 4320, enemies: [["s1_bruiser_pyro", 1], ["s1_trooper_sniper", -1], ["s1_bruiser_pyro", 1], ["s1_trooper_riot", -1]] },
        { triggerX: 5040, enemies: [["s1_bruiser_pyro", 1], ["s1_bruiser", -1], ["s1_bruiser_pyro", 1], ["s1_trooper_riot", -1]] },
        { triggerX: 5720, boss: "s1_boss_pyro", introBeat: "pyro_intro", enemies: [["s1_trooper_riot", -1], ["s1_trooper_sniper", 1]] },
      ],
    },
    {
      id: 3, key: "military", name: "CH. 4: MONORAIL & TIME SCAR", short: "Time Scar", icon: "⚡",
      partA: "PART 4A · WARD-3 MONORAIL", partB: "PART 4B · THE TIME SCAR",
      sceneA: "s1_monorail_25d.jpg", sceneB: "s1_time_scar_25d.jpg",
      bg: "stage3_military_bg", floor: "stage3_military_floor", props: "s1_props_monorail",
      tint: "rgba(24, 16, 48, 0.06)", tintB: "rgba(12, 48, 46, 0.10)", accent: "#34d399", weather: "rain",
      waves: [
        // Part 4A · Ward-3 Monorail — Red Circuit Drop-Pod Strike Team & Vex
        { triggerX: 600,  enemies: [["s1_shinobi", 1], ["s1_shinobi_phantom", 1], ["s1_trooper_sniper", -1]] },
        { triggerX: 1320, enemies: [["s1_trooper_riot", 1], ["s1_shinobi_phantom", -1], ["s1_shinobi", 1], ["s1_trooper_sniper", -1]] },
        { triggerX: 2040, enemies: [["s1_bruiser", 1], ["s1_shinobi_phantom", -1], ["s1_trooper_riot", 1], ["s1_shinobi", -1]] },
        { triggerX: 2680, boss: "s1_boss_vex", introBeat: "vex_intro", enemies: [["s1_shinobi", -1], ["s1_shinobi_phantom", 1]] },
        // Part 4B · The Time Scar — Phase-Fractured Hollows, Glass Choir & Phantom Echoes
        { triggerX: 3600, enemies: [["s1_choir", 1], ["s1_hollow_overcharged", -1], ["s1_shinobi_phantom", 1], ["s1_choir", -1]] },
        { triggerX: 4320, enemies: [["s1_choir_cantor", 1], ["s1_hollow_overcharged", -1], ["s1_shinobi_phantom", 1], ["s1_hollow_feral", -1]] },
        { triggerX: 5040, enemies: [["s1_choir_cantor", 1], ["s1_hollow_overcharged", -1], ["s1_shinobi_phantom", 1], ["s1_choir_cantor", -1]] },
        { triggerX: 5720, boss: "boss_chrono", introBeat: "chrono_intro", enemies: [["s1_shinobi_phantom", -1], ["s1_choir_cantor", 1]] },
      ],
    },
    {
      id: 4, key: "lab", name: "CH. 5: VAULT & THE LOOM", short: "The Loom", icon: "👑",
      partA: "PART 5A · THE BEACON VAULT", partB: "PART 5B · APEX OF THE LOOM",
      sceneA: "s1_vault_25d.jpg", sceneB: "s1_loom_25d.jpg",
      bg: "stage4_lab_bg", floor: "stage4_lab_floor", props: "s1_props_loom",
      tint: "rgba(6, 36, 52, 0.06)", tintB: "rgba(56, 16, 88, 0.10)", accent: "#c084fc", weather: "spores",
      waves: [
        // Part 5A · The Beacon Vault — Elite Archon Vault Security & Corrupted Hollows
        { triggerX: 600,  enemies: [["s1_trooper_riot", 1], ["s1_hollow_overcharged", -1], ["s1_bruiser", 1]] },
        { triggerX: 1320, enemies: [["s1_trooper_riot", 1], ["s1_hollow_overcharged", -1], ["s1_trooper_sniper", 1], ["s1_hollow_feral", -1]] },
        { triggerX: 2040, enemies: [["s1_bruiser", 1], ["s1_trooper_riot", -1], ["s1_hollow_overcharged", 1], ["s1_trooper_sniper", -1]] },
        { triggerX: 2680, boss: "s1_boss_takeda", introBeat: "takeda_intro", enemies: [["s1_hollow_overcharged", -1], ["s1_trooper_riot", 1]] },
        // Part 5B · Apex of The Loom — Voss's Inner Sanctum (Glass Choir, Overcharged Hollows & Phantoms)
        { triggerX: 3600, enemies: [["s1_choir_cantor", 1], ["s1_hollow_overcharged", -1], ["s1_shinobi_phantom", 1], ["s1_choir", -1]] },
        { triggerX: 4320, enemies: [["s1_choir_cantor", 1], ["s1_bruiser", -1], ["s1_hollow_overcharged", 1], ["s1_shinobi_phantom", -1]] },
        { triggerX: 5040, enemies: [["s1_bruiser", 1], ["s1_choir_cantor", -1], ["s1_hollow_overcharged", 1], ["s1_shinobi_phantom", -1]] },
        { triggerX: 5720, boss: "boss_voss", introBeat: "voss_intro", enemies: [["s1_hollow_overcharged", -1], ["s1_choir_cantor", 1]] },
      ],
    },
  ];

  // Season 1: The Shattered Grid — In-Engine Mini-Cutscenes (camera zooms into live stage + animated NPCs)
  const STORY_SCENES = [
    {
      intro: [
        { speaker: "LANTERN [ENCRYPTED COMM]", portrait: "lantern", color: "#38bdf8", focus: "player", text: "Relay courier passing through Sector 4 transit tunnel in four minutes. Archon escort with Phase-Weave shields." },
        { speaker: "RENJI", portrait: "renji", color: "#ff8426", focus: "player", text: "Hollows are blocking the streets. I'll cut through them and hit the tunnel before the mag-van clears." },
      ],
      mid: [
        { speaker: "LANTERN [ENCRYPTED COMM]", portrait: "lantern", color: "#38bdf8", focus: "player", text: "Streets are clear. Entering Sector 4 Transit Tunnel now — watch for Syndicate Phase-Weave troopers!" },
        { speaker: "RENJI", portrait: "renji", color: "#ff8426", focus: "player", text: "Bullets shatter on Phase-Weave. Good thing my blade burns hotter than lead." },
      ],
      captain_intro: [
        { speaker: "EXO-CAPTAIN [ARCHON]", portrait: "exo_captain", color: "#38bdf8", focus: "player", text: "Convoy lockdown engaged! Surrender the stolen beacon relay or be crushed under Archon steel!" },
        { speaker: "RENJI", portrait: "renji", color: "#ff8426", focus: "player", text: "That's the escort commander. Break his guard and the Sector 4 relay is ours!" },
      ],
      outro: [
        { speaker: "LANTERN [ENCRYPTED COMM]", portrait: "lantern", color: "#38bdf8", focus: "player", text: "Exo-Captain neutralized and the Sector 4 convoy relay is down—great work, Renji." },
        { speaker: "SAKURA", portrait: "sakura", color: "#f472b6", focus: "actor:sakura", spawnActor: { id: "sakura", charId: "sakura", dx: 128, dropFromAir: true, face: -1 }, text: "Whoa—you really ARE the guy from Lantern's briefing! That Flame Dash was insane!" },
        { speaker: "RENJI", portrait: "renji", color: "#ff8426", focus: "player", text: "...Who are you? Stay out of Cinder-Ward, kid." },
        { speaker: "SAKURA", portrait: "sakura", color: "#f472b6", focus: "actor:sakura", text: "I'm Sakura—Kurogane House! Lantern said you're hitting Kaelen Voss's relays. I'm coming with you!" },
      ],
    },
    {
      intro: [
        { speaker: "KURO", portrait: "kuro", color: "#f43f5e", focus: "actor:kuro", spawnActor: { id: "kuro", charId: "kuro", dx: 132, dropFromAir: true, face: -1 }, text: "Red Circuit assassins are hunting across the Ash-Veil Rooftops. They're tracking a starlight signal beneath the city." },
        { speaker: "SAKURA", portrait: "sakura", color: "#f472b6", focus: "player", text: "Then we cut through the rooftops and reach the Underground Temple before the Glass Choir does!" },
      ],
      rooftop_intro: [
        { speaker: "ASH-VEIL CAPTAIN", portrait: "shadow_captain", color: "#f43f5e", focus: "player", text: "No witnesses on the Veil skyline. Eliminate the Kurogane girl and the ronin!" },
        { speaker: "KURO", portrait: "kuro", color: "#f43f5e", focus: "actor:kuro", spawnActor: { id: "kuro", charId: "kuro", dx: -92, dropFromAir: true, face: 1 }, text: "Watch their shadow dashes—time your parry and break their stance." },
      ],
      partAOutro: [
        { speaker: "KURO", portrait: "kuro", color: "#f43f5e", focus: "actor:kuro", spawnActor: { id: "kuro", charId: "kuro", dx: 124, dropFromAir: false, face: -1 }, text: "Rooftops are clear. There's a service shaft ahead—it drops straight into the Underground Temple." },
      ],
      mid: [
        { speaker: "ASTRELLA", portrait: "astrella", color: "#c084fc", focus: "actor:astrella", spawnActor: { id: "astrella", charId: "astrella", dx: 136, dropFromAir: true, face: -1 }, text: "The Glass Choir has chained the Starlight Shrine to Voss's grid! Break the Arch-Cantor's choir!" },
      ],
      choir_intro: [
        { speaker: "ARCH-CANTOR [GLASS CHOIR]", portrait: "arch_cantor", color: "#c084fc", focus: "player", text: "Heretics in the sacred vault! Your voices will be harmonized into Voss's Loom!" },
        { speaker: "SAKURA", portrait: "sakura", color: "#f472b6", focus: "player", text: "Not a chance! Shut that Choir down and free the shrine!" },
      ],
      outro: [
        { speaker: "ASTRELLA", portrait: "astrella", color: "#c084fc", focus: "actor:astrella", spawnActor: { id: "astrella", charId: "astrella", dx: 132, dropFromAir: false, face: -1 }, text: "The Arch-Cantor is broken and the shrine breathes again... Thank you. My starlight is yours—the next harvested cores are moving through the Dockyard." },
        { speaker: "SAKURA", portrait: "sakura", color: "#f472b6", focus: "player", text: "Kuro and Astrella are with us now—let's hit the Docks!" },
      ],
    },
    {
      intro: [
        { speaker: "KURO", portrait: "kuro", color: "#f43f5e", focus: "actor:kuro", spawnActor: { id: "kuro", charId: "kuro", dx: 132, dropFromAir: true, face: -1 }, text: "Glass Choir and Archon squads are moving harvested cores through the dockyard. Keep your guard up." },
        { speaker: "SAKURA", portrait: "sakura", color: "#f472b6", focus: "player", text: "Then let's smash the perimeter before they load the furnace!" },
      ],
      ignis_intro: [
        { speaker: "IGNIS", portrait: "ignis", color: "#fbbf24", focus: "player", text: "Out of my way, Renji! Takeda didn't train us to take orders from Lantern—I'm burning Voss's docks myself!" },
        { speaker: "RENJI", portrait: "renji", color: "#ff8426", focus: "player", text: "You're walking straight into a trap, Ignis. If I have to knock sense into you first, fine." },
      ],
      partAOutro: [
        { speaker: "IGNIS", portrait: "ignis", color: "#fbbf24", focus: "actor:ignis", spawnActor: { id: "ignis", charId: "ignis", dx: 132, dropFromAir: false, face: -1 }, text: "Tch... alright, you've still got fire. If Voss is behind the Hollowing, count my gauntlets in." },
        { speaker: "SAKURA", portrait: "sakura", color: "#f472b6", focus: "player", text: "Ha! Welcome to the Beacon crew, big guy! Now let's hit the Foundry!" },
      ],
      mid: [
        { speaker: "ASTRELLA", portrait: "astrella", color: "#c084fc", focus: "actor:astrella", spawnActor: { id: "astrella", charId: "astrella", dx: 136, dropFromAir: true, face: -1 }, text: "The Loom's resonance is strongest inside the Foundry Crucible. Shatter the Pyro-Juggernaut guarding the core!" },
      ],
      pyro_intro: [
        { speaker: "PYRO-JUGGERNAUT [ARCHON]", portrait: "pyro_juggernaut", color: "#f97316", focus: "player", text: "Crucible purge authorized. Incinerating all unauthorized intruders!" },
        { speaker: "IGNIS", portrait: "ignis", color: "#fbbf24", focus: "actor:ignis", spawnActor: { id: "ignis", charId: "ignis", dx: -92, dropFromAir: true, face: 1 }, text: "Heh, fire against fire? Watch me melt that tin can!" },
      ],
      outro: [
        { speaker: "IGNIS", portrait: "ignis", color: "#fbbf24", focus: "actor:ignis", spawnActor: { id: "ignis", charId: "ignis", dx: 132, dropFromAir: false, face: -1 }, text: "Pyro-Juggernaut's down and the furnace core is scrap! Next stop—Ward-3 Monorail." },
        { speaker: "KURO", portrait: "kuro", color: "#f43f5e", focus: "actor:kuro", spawnActor: { id: "kuro", charId: "kuro", dx: -96, dropFromAir: true, face: 1 }, text: "Volt just pinged us. Red Circuit is locking down the tracks." },
      ],
    },
    {
      intro: [
        { speaker: "VOLT", portrait: "volt", color: "#38bdf8", focus: "actor:volt", spawnActor: { id: "volt", charId: "volt", dx: 128, dropFromAir: true, face: -1 }, text: "Ward-3 locked down in forty seconds flat! Red Circuit drop-pods incoming on the east monorail!" },
      ],
      vex_intro: [
        { speaker: "ECHO-09 (VEX)", portrait: "vex", color: "#f43f5e", focus: "player", text: "Intercept confirmed. Red Circuit hunter online—no rebel crosses Ward-3 alive." },
        { speaker: "VOLT", portrait: "volt", color: "#38bdf8", focus: "actor:volt", spawnActor: { id: "volt", charId: "volt", dx: -96, dropFromAir: true, face: 1 }, text: "Watch his blade speed! Time your dodge or parry when the warning flashes!" },
      ],
      partAOutro: [
        { speaker: "VOLT", portrait: "volt", color: "#38bdf8", focus: "actor:volt", spawnActor: { id: "volt", charId: "volt", dx: 124, dropFromAir: false, face: -1 }, text: "Echo-09 is offline! Wait—my sensors are spiking off the charts ahead. The whole highway is fractured in time!" },
      ],
      mid: [
        { speaker: "CHRONO", portrait: "chrono", color: "#34d399", focus: "actor:chrono", spawnActor: { id: "chrono", charId: "chrono", dx: 138, dropFromAir: true, face: -1 }, text: "You're stepping into a fractured second, rebels. Voss already saw how this timeline ends." },
        { speaker: "RENJI", portrait: "renji", color: "#ff8426", focus: "player", text: "Then watch us break the clock." },
      ],
      chrono_intro: [
        { speaker: "CHRONO", portrait: "chrono", color: "#34d399", focus: "player", text: "You still drop your left shoulder before you swing, Renji. Fighting Voss only drags out the pain—let me end this here." },
        { speaker: "RENJI", portrait: "renji", color: "#ff8426", focus: "player", text: "I carry my scars so Neo-Kurokawa gets a tomorrow. Step aside, Chrono!" },
      ],
      outro: [
        { speaker: "CHRONO", portrait: "chrono", color: "#34d399", focus: "actor:chrono", spawnActor: { id: "chrono", charId: "chrono", dx: 136, dropFromAir: false, face: -1 }, text: "Tch... you actually bent a locked second. Fine—go see what Voss hid inside the Beacon Vault. If you survive it, maybe I was wrong." },
        { speaker: "VOLT", portrait: "volt", color: "#38bdf8", focus: "actor:volt", spawnActor: { id: "volt", charId: "volt", dx: -94, dropFromAir: true, face: 1 }, text: "Vault signal decrypted! The violet beam over the Archon Spire isn't a warning—it's a countdown to The Loom." },
      ],
    },
    {
      intro: [
        { speaker: "ASTRELLA", portrait: "astrella", color: "#c084fc", focus: "actor:astrella", spawnActor: { id: "astrella", charId: "astrella", dx: 130, dropFromAir: true, face: -1 }, text: "Beyond this vault lies the Apex of The Loom. Everything Voss stole from Neo-Kurokawa is trapped inside." },
      ],
      takeda_intro: [
        { speaker: "TAKEDA-0 [HOLLOWED]", portrait: "takeda", color: "#c084fc", focus: "player", text: "—keep your stance low, boys—don't drop your guard—" },
        { speaker: "IGNIS", portrait: "ignis", color: "#fbbf24", focus: "actor:ignis", spawnActor: { id: "ignis", charId: "ignis", dx: -92, dropFromAir: true, face: 1 }, text: "No... Master Takeda?! Voss wired him into the Vault—I'll tear this whole spire down!" },
        { speaker: "RENJI", portrait: "renji", color: "#ff8426", focus: "player", text: "Steady, Ignis. Ten years of muscle memory—we free him together." },
      ],
      partAOutro: [
        { speaker: "MASTER TAKEDA", portrait: "takeda", color: "#fde047", focus: "player", text: "…Good form, boys. Don't let the fire… eat you alive." },
        { speaker: "IGNIS", portrait: "ignis", color: "#fbbf24", focus: "actor:ignis", spawnActor: { id: "ignis", charId: "ignis", dx: -92, dropFromAir: false, face: 1 }, text: "Rest easy, Master. Voss is next." },
        { speaker: "RENJI", portrait: "renji", color: "#ff8426", focus: "player", text: "...Let's finish this. To the Loom." },
      ],
      mid: [
        { speaker: "KAELEN VOSS", portrait: "voss", color: "#a855f7", focus: "actor:voss", spawnActor: { id: "voss", charId: "voss", dx: 148, dropFromAir: true, face: -1 }, text: "Three years of silence, and still you cling to steel and embers. Step into the Loom—and be unmade." },
        { speaker: "RENJI", portrait: "renji", color: "#ff8426", focus: "player", text: "This ends tonight, Voss!" },
      ],
      voss_intro: [
        { speaker: "KAELEN VOSS", portrait: "voss", color: "#a855f7", focus: "player", text: "Still dropping your left shoulder, Renji. Every memory, every soul in Neo-Kurokawa belongs to the Phase-Weave. Kneel—or be erased!" },
        { speaker: "ASTRELLA", portrait: "astrella", color: "#c084fc", focus: "actor:astrella", spawnActor: { id: "astrella", charId: "astrella", dx: -96, dropFromAir: true, face: 1 }, text: "Together—shatter the Loom and free everyone he took!" },
      ],
      outro: [
        { speaker: "KAELEN VOSS", portrait: "voss", color: "#a855f7", focus: "actor:voss", spawnActor: { id: "voss", charId: "voss", dx: 142, dropFromAir: false, face: -1 }, text: "Impossible... the Phase-Weave... shattering... Let's see how long you last before the weight breaks you too..." },
        { speaker: "SAKURA", portrait: "sakura", color: "#f472b6", focus: "actor:sakura", spawnActor: { id: "sakura", charId: "sakura", dx: -92, dropFromAir: true, face: 1 }, text: "We did it! The Loom is breaking—every Hollow in Neo-Kurokawa is waking up!" },
        { speaker: "RENJI", portrait: "renji", color: "#ff8426", focus: "player", text: "It's over, Master... Neo-Kurokawa is free." },
      ],
    },
  ];

  // Each boss gets its own face (dialogue + boss bar); heroes-as-bosses use their hero portrait
  const BOSS_PORTRAIT = {
    s1_boss_bruiser: "exo_captain", s1_boss_shinobi: "shadow_captain", s1_boss_choir: "arch_cantor",
    s1_boss_pyro: "pyro_juggernaut", s1_boss_vex: "vex", s1_boss_takeda: "takeda",
    boss_ignis: "ignis", boss_chrono: "chrono", boss_voss: "voss",
  };

  // Preload images
  const IMGS = { portraits: {}, heroes: {}, enemies: {}, bgs: {}, props: {} };
  for (const c of CHARACTERS) {
    const p = new Image(); p.src = `/portraits/${c.id}.png`; IMGS.portraits[c.id] = p;
    const s = new Image(); s.src = `/sprites/${c.id}.png`; IMGS.heroes[c.id] = s;
  }
  for (const npcPort of ["lantern", "takeda", "vex", "archon_commander", "exo_captain", "arch_cantor", "pyro_juggernaut", "shadow_captain"]) {
    const p = new Image(); p.src = `/portraits/${npcPort}.png`; IMGS.portraits[npcPort] = p;
  }
  for (const k of Object.keys(ENEMY_FRAMES)) {
    const im = new Image(); im.src = `/beatemup/enemies/${k}.png`; IMGS.enemies[k] = im;
  }
  for (const [k, def] of Object.entries(ENEMY_TYPES)) {
    // A boss with its own frame table + sheet (/beatemup/enemies/<type>.png) keeps it; otherwise it borrows the base sprite
    if (def.baseSprite && ENEMY_FRAMES[def.baseSprite] && !ENEMY_FRAMES[k]) {
      ENEMY_FRAMES[k] = ENEMY_FRAMES[def.baseSprite];
      IMGS.enemies[k] = IMGS.enemies[def.baseSprite];
    }
  }
  for (const st of STAGES) {
    const bg = new Image(); bg.src = `/beatemup/backgrounds/${st.bg}.jpg`; IMGS.bgs[st.bg] = bg;
    const fl = new Image(); fl.src = `/beatemup/backgrounds/${st.floor}.jpg`; IMGS.bgs[st.floor] = fl;
    const pr = new Image(); pr.src = `/beatemup/props/${st.props}.png`; IMGS.props[st.props] = pr;
    if (st.sceneA && !IMGS.bgs[st.sceneA]) { const sa = new Image(); sa.src = `/beatemup/backgrounds/${st.sceneA}`; IMGS.bgs[st.sceneA] = sa; }
    if (st.sceneB && !IMGS.bgs[st.sceneB]) { const sb = new Image(); sb.src = `/beatemup/backgrounds/${st.sceneB}`; IMGS.bgs[st.sceneB] = sb; }
  }
  // HUD art from the UI kits (menu/kit/*.png, sliced from menu/ui_hud_kit.png and ui_menu_kit.png)
  const KIT = {};
  for (const k of ["hud_player_empty", "hud_boss_empty", "go_arrow", "warn", "star", "header"]) {
    const im = new Image(); im.src = `/menu/kit/${k}.png`; KIT[k] = im;
  }
  const kitReady = (k) => KIT[k] && KIT[k].complete && KIT[k].naturalWidth > 0;
  const PICKUP_IMG = new Image(); PICKUP_IMG.src = "/beatemup/props/pickups.png";
  IMGS.props.pickups = PICKUP_IMG;

  function loadSave() {
    try {
      const d = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}");
      const unlocked = Array.isArray(d.unlocked) && d.unlocked.length ? d.unlocked : ["renji", "sakura", "kuro"];
      const validChar = unlocked.includes(d.streetsChar) ? d.streetsChar : (unlocked.includes(d.brawlChar) ? d.brawlChar : "renji");
      return {
        beacons: Number(d.beacons || 0),
        unlocked,
        brawlChar: d.brawlChar || "renji",
        charId: d.charId || "renji",
        streetsChar: validChar,
        bestScore: Number(d.streetsBest || 0),
        wins: Number(d.wins || 0),
      };
    } catch {
      return { beacons: 0, unlocked: ["renji", "sakura", "kuro"], brawlChar: "renji", charId: "renji", streetsChar: "renji", bestScore: 0, wins: 0 };
    }
  }
  function persistSave(s) {
    try {
      const cur = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}");
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        ...cur,
        beacons: s.beacons,
        unlocked: s.unlocked,
        streetsChar: s.streetsChar,
        streetsBest: Math.max(Number(cur.streetsBest || 0), s.bestScore || 0),
      }));
    } catch {}
  }

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function charDef(id) { return CHARACTERS.find((c) => c.id === id) || CHARACTERS[0]; }

  const state = {
    mounted: false,
    box: null,
    ctx: null,
    canvas: null,
    rafId: null,
    simTimer: null,
    save: loadSave(),
    phase: "lobby", // lobby | playing | stage_clear | victory | gameover
    screen: "mode", // mode | char_select
    playMode: "solo", // solo | coop | boss_rush
    bossRush: { active: false, idx: 0, elapsedMs: 0, nextTimer: 0, isNewBest: false },
    countdown: 0,
    shopOpen: false,
    startStage: 0,
    stageIdx: 0,
    stagePart: 0,
    partExitReady: false,
    partExitX: 0,
    transition: { active: false, phase: "idle", alpha: 0, timer: 0 },
    camX: 0,
    lockX: null,
    waveIdx: 0,
    waveActive: false,
    goTimer: 0,
    banner: { text: "", sub: "", color: "#38bdf8", timer: 0 },
    cutscene: { active: false, stageIdx: 0, beat: "", lines: [], idx: 0, typed: 0, zoom: 1, targetZoom: 1, focusX: W / 2, focusY: H / 2, letterbox: 0, actors: [], onDone: null },
    hitstop: 0,
    shake: 0,
    score: 0,
    next1UpScore: 12000,
    maxCombo: 0,
    beaconsEarned: 0,
    stageTimer: 0,
    nextId: 1,
    players: [],
    enemies: [],
    props: [],
    pickups: [],
    projs: [], ultFx: [], ultFlash: null,
    particles: [],
    popups: [],
    weather: [],
    keys: new Set(),
    justPressed: new Set(),
    joinedUsers: new Map(),
    readyUsers: new Set(),
    spectators: new Set(),
    hostPlaying: true,
    remoteInputs: new Map(),
    lastStateSent: 0,
    lastInputSent: 0,
    awarded: false,
  };

  function makePlayer(id, name, charId, idx, costumeId) {
    const cd = charDef(charId);
    const cos = window.BeaconCosmetics?.getSprite?.(cd.id, costumeId);
    const mods = cos?.mods || { spdMult: 1, hpMult: 1, atkMult: 1, specialMult: 1, projScale: 1, projSpeed: 1, spMult: 1, cdMult: 1 };
    const maxHp = Math.round(cd.hp * (mods.hpMult || 1));
    return {
      id, name, charId: cd.id, costumeId: cos?.costumeId || "default",
      color: cos?.fxColor || cd.color, specialName: cos?.specialName || cd.special, mods,
      x: 150 + idx * 45, z: 410 + (idx % 2 === 0 ? -24 : 24), y: 0,
      vx: 0, vz: 0, vy: 0, face: 1,
      hp: maxHp, maxHp, sp: 100, maxSp: 100, ult: 0, ultTimer: 0, ultDur: 0, ultT: 0, ultPulse: 0,
      lives: 3, weaponTimer: 0,
      atkKind: 0, atkTimer: 0, atkDur: 0, atkHitSet: new Set(), comboStep: 0, comboReset: 0,
      dashTimer: 0, dashCd: 0, perfectDodged: false, afterimages: [],
      blocking: false, parryWindow: 0,
      hurtTimer: 0, invuln: 0, walkAnim: 0,
      comboCount: 0, comboFade: 0, alive: true, respawnTimer: 0,
    };
  }

  function makeEnemy(typeKey, x, z, scaleBoost) {
    const def = ENEMY_TYPES[typeKey];
    const hp = Math.round(def.hp * scaleBoost * (def.boss ? 1.7 : 1));   // bosses are tougher than their listed hp
    return {
      eid: state.nextId++,
      type: typeKey, name: def.name, boss: !!def.boss, ranged: !!def.ranged,
      x, z: clamp(z, Z_MIN + 8, Z_MAX - 8), y: 0,
      vx: 0, vz: 0, vy: 0, face: -1,
      hp, maxHp: hp, atk: Math.round(def.atk * (def.boss ? 1.3 : 1)), poise: 0, enraged: false, spd: def.spd, range: def.range, scale: def.scale,
      score: def.score, color: def.color || "#ef4444", projColor: def.projColor || "#facc15",
      atkKind: 0, atkTimer: 0, atkDur: 0, atkDidHit: false,
      aiCd: 0.4 + Math.random() * 0.6,
      hurtTimer: 0, flash: 0, walkAnim: Math.random() * 10,
      dead: false, deadTimer: 0,
    };
  }

  function initWeather(st) {
    state.weather = [];
    const n = st.weather === "rain" ? 55 : st.weather === "embers" ? 40 : st.weather === "spores" ? 36 : 16;
    for (let i = 0; i < n; i++) {
      state.weather.push({
        x: Math.random() * W, y: Math.random() * H,
        s: 0.6 + Math.random() * 1.4, p: Math.random() * 6.28,
      });
    }
  }

  function spawnStageProps(st) {
    state.props = [];
    const boxes = PROP_BOXES[st.props] || [];
    if (!boxes.length) return;
    const spots = [410, 780, 1140, 1520, 1900, 2280, 2660, 3360, 3740, 4120, 4520, 4920, 5320, 5640];
    spots.forEach((px, i) => {
      state.props.push({
        pid: state.nextId++,
        sheet: st.props,
        frameIdx: i % boxes.length,
        x: px + (i % 2 === 0 ? -20 : 30),
        z: Z_MIN + 28 + ((i * 53) % (Z_MAX - Z_MIN - 56)),
        hp: 26, maxHp: 26, flash: 0, broken: false,
      });
    });
  }

  function loadStage(idx, keepPlayers) {
    state.stageIdx = idx;
    state.stagePart = 0;
    state.partExitReady = false;
    state.partExitX = 0;
    state.transition = { active: false, phase: "idle", alpha: 0, timer: 0 };
    const st = STAGES[idx];
    state.camX = 0;
    state.lockX = null;
    state.waveIdx = 0;
    state.waveActive = false;
    state.goTimer = 0;
    state.stageTimer = 0;
    state.cutscene = { active: false, stageIdx: idx, beat: "", lines: [], idx: 0, typed: 0, zoom: 1, targetZoom: 1, focusX: W / 2, focusY: H / 2, letterbox: 0, actors: [], onDone: null };
    state.enemies = [];
    state.pickups = [];
    state.projs = [];
    state.ultFx = [];
    state.particles = [];
    state.popups = [];
    spawnStageProps(st);
    initWeather(st);

    if (!keepPlayers) {
      state.next1UpScore = 12000;
      state.players = [];
      const users = [];
      const me = state.ctx?.me || "Player";
      const myCostume = window.BeaconCosmetics?.getEquippedCostume?.(state.save.streetsChar) || "default";
      if (state.hostPlaying) {
        users.push({ id: me, name: state.ctx?.profileOf?.(me)?.name || me, charId: state.save.streetsChar, costumeId: myCostume });
      }
      for (const [uid, info] of state.joinedUsers.entries()) {
        if (uid !== me) {
          const cid = typeof info === "string" ? info : info.charId;
          const costId = typeof info === "string" ? "default" : (info.costumeId || "default");
          users.push({ id: uid, name: state.ctx?.profileOf?.(uid)?.name || uid, charId: cid, costumeId: costId });
        }
      }
      users.slice(0, 4).forEach((u, i) => state.players.push(makePlayer(u.id, u.name, u.charId, i, u.costumeId)));
    } else {
      state.players.forEach((p, i) => {
        p.x = 140 + i * 48;
        p.z = 410 + (i % 2 === 0 ? -24 : 24);
        p.y = 0; p.vx = 0; p.vz = 0; p.vy = 0; p.face = 1;
        p.hp = Math.min(p.maxHp, Math.max(p.hp + 45, Math.round(p.maxHp * 0.7)));
        p.sp = Math.min(p.maxSp, p.sp + 50);
        p.alive = true; p.lives = Math.min(5, Math.max(p.lives + 1, 2));
        p.atkKind = 0; p.atkTimer = 0; p.hurtTimer = 0; p.invuln = 1.0;
      });
    }

    state.phase = "playing";
    state.paused = false;
    state.countdown = 3.4;
    state.readyUsers.clear();
    state.banner = { text: st.name, sub: st.partA || "FIGHT THROUGH TO THE BOSS!", color: st.accent, timer: 2.6 };
    window.BeaconSfx?.play("start");
    window.BeaconSfx?.startBgm(st.key || "rooftop");
    renderOverlay();
    if (state.ctx?.isHost !== false) {
      startCutscene(idx, "intro", null);
    }
  }

  function spawnCutsceneActor(spec) {
    if (!spec) return;
    if (state.cutscene.actors.some((a) => a.id === spec.id)) return;
    const lead = state.players.find((p) => p.alive) || state.players[0];
    const baseX = lead ? lead.x : state.camX + 260;
    const baseZ = lead ? lead.z : 410;
    const actor = {
      id: spec.id,
      charId: spec.charId,
      x: clamp(baseX + (spec.dx || 128), state.camX + 70, state.camX + W - 70),
      z: clamp(baseZ + (spec.dz || 0), Z_MIN + 14, Z_MAX - 14),
      y: spec.dropFromAir ? 320 : 0,
      vy: spec.dropFromAir ? -80 : 0,
      face: spec.face || -1,
      landed: !spec.dropFromAir,
    };
    state.cutscene.actors.push(actor);
    if (spec.dropFromAir) window.BeaconSfx?.play("dash");
  }

  function startCutscene(stageIdx, beat, onDone) {
    const lines = STORY_SCENES[stageIdx]?.[beat];
    if (!lines || !lines.length) { onDone?.(); return; }
    state.cutscene = {
      active: true,
      stageIdx,
      beat,
      lines,
      idx: 0,
      typed: 0,
      zoom: 1,
      targetZoom: 1.34,
      focusX: W * 0.5,
      focusY: H * 0.62,
      letterbox: 0,
      actors: [],
      onDone: onDone || null,
    };
    if (lines[0]?.spawnActor) spawnCutsceneActor(lines[0].spawnActor);
    if (state.ctx?.isHost) {
      state.ctx.sendApp?.({ app: "streets", action: "cutscene", host: state.ctx.host, stageIdx, beat, idx: 0 });
    }
  }

  function finishCutscene(fromNet = false) {
    const cb = state.cutscene.onDone;
    state.cutscene.active = false;
    state.cutscene.targetZoom = 1;
    state.cutscene.actors = [];
    state.cutscene.onDone = null;
    if (!fromNet && state.ctx?.isHost) {
      state.ctx.sendApp?.({ app: "streets", action: "cutscene-end", host: state.ctx.host });
    }
    if (!fromNet) cb?.();
  }

  function advanceCutscene() {
    const cs = state.cutscene;
    if (!cs.active) return;
    if (state.ctx?.isHost === false) return; // host controls co-op cutscene pacing
    const cur = cs.lines[cs.idx];
    if (cur && cs.typed < cur.text.length) {
      cs.typed = cur.text.length;
      return;
    }
    if (cs.idx + 1 < cs.lines.length) {
      cs.idx += 1;
      cs.typed = 0;
      const nxt = cs.lines[cs.idx];
      if (nxt?.spawnActor) spawnCutsceneActor(nxt.spawnActor);
      window.BeaconSfx?.play("click");
      if (state.ctx?.isHost) {
        state.ctx.sendApp?.({ app: "streets", action: "cutscene", host: state.ctx.host, stageIdx: cs.stageIdx, beat: cs.beat, idx: cs.idx });
      }
    } else {
      finishCutscene(false);
    }
  }

  function stepCutscene(dt) {
    const cs = state.cutscene;
    const goalZoom = cs.active ? cs.targetZoom : 1;
    const goalBar = cs.active ? 44 : 0;
    cs.zoom += (goalZoom - cs.zoom) * Math.min(1, dt * 6.5);
    cs.letterbox += (goalBar - cs.letterbox) * Math.min(1, dt * 8);
    if (!cs.active) return;

    const cur = cs.lines[cs.idx];
    if (cur) {
      cs.typed = Math.min(cur.text.length, cs.typed + dt * 52);
      // Compute smooth camera focus point in screen space
      let tx = W * 0.5, ty = H * 0.62;
      const lead = state.players.find((p) => p.alive) || state.players[0];
      const z = Math.max(1, cs.targetZoom || 1.34);
      const minFx = W / (2 * z), maxFx = W - minFx;
      const minFy = H / (2 * z), maxFy = H - minFy;
      if (cur.focus && cur.focus.startsWith("actor:")) {
        const aid = cur.focus.slice(6);
        const ac = cs.actors.find((a) => a.id === aid);
        if (ac) {
          tx = clamp(ac.x - state.camX, minFx, maxFx);
          ty = clamp(ac.z - 64, minFy, maxFy);
        }
      } else if (lead) {
        tx = clamp(lead.x - state.camX, minFx, maxFx);
        ty = clamp(lead.z - 64, minFy, maxFy);
      }
      cs.focusX += (tx - cs.focusX) * Math.min(1, dt * 6);
      cs.focusY += (ty - cs.focusY) * Math.min(1, dt * 6);
    }

    // Animate drop-in NPCs on the live stage
    for (const a of cs.actors) {
      if (a.y > 0) {
        a.vy -= 1480 * dt;
        a.y += a.vy * dt;
        if (a.y <= 0) {
          a.y = 0; a.vy = 0; a.landed = true;
          const cd = charDef(a.charId);
          addParticles(a.x, a.z, 18, cd?.color || "#f472b6", 16, 200);
          window.BeaconSfx?.play("pickup");
        }
      }
    }
    // Keep particles alive during cutscene
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy -= 520 * dt;
      if (pt.y < 0) { pt.y = 0; pt.vy *= -0.3; }
      pt.life -= dt;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }
  }

  function dropInPlayer(uid, charId, costumeId) {
    if (!uid || state.phase !== "playing" || state.players.length >= 4) return false;
    if (state.players.some((p) => p.id === uid)) return false;
    const name = state.ctx?.profileOf?.(uid)?.name || uid;
    const p = makePlayer(uid, name, charId || "renji", state.players.length, costumeId || "default");
    const anchor = state.players.find((o) => o.alive) || state.players[0];
    p.x = anchor ? Math.max(80, anchor.x - 42) : Math.max(120, state.camX + 140);
    p.z = anchor ? clamp(anchor.z + (state.players.length % 2 === 0 ? -24 : 24), Z_MIN + 14, Z_MAX - 14) : 410;
    p.invuln = 2.2;
    state.players.push(p);
    addParticles(p.x, p.z, 60, p.color, 20, 220);
    addPopup(p.x, p.z, 130, `${p.name} DROPPED IN!`, "#fde047");
    window.BeaconSfx?.play("start");
    if (state.ctx?.isHost) {
      state.ctx.sendApp?.({ app: "streets", action: "state", host: state.ctx.host, snapshot: packSnapshot() });
    }
    syncDropInBtn();
    return true;
  }

  function syncDropInBtn() {
    const btn = state.box?.querySelector("#streets-dropin");
    if (!btn) return;
    const me = state.ctx?.me;
    const inRun = state.players.some((p) => p.id === me);
    const canDropIn = state.phase === "playing" && !inRun && state.players.length < 4;
    btn.classList.toggle("hidden", !canDropIn);
  }

  const BOSS_RUSH_ROSTER = [
    { type: "s1_boss_shinobi", stageIdx: 0, stagePart: 0, bgm: "boss", label: "ASH-VEIL SHADOW CAPTAIN" },
    { type: "s1_boss_choir",   stageIdx: 0, stagePart: 1, bgm: "boss", label: "GLASS CHOIR ARCH-CANTOR" },
    { type: "boss_ignis",      stageIdx: 1, stagePart: 0, bgm: "boss", label: "IGNIS — EMBER BRAWLER" },
    { type: "s1_boss_pyro",    stageIdx: 1, stagePart: 1, bgm: "boss", label: "FOUNDRY PYRO-JUGGERNAUT" },
    { type: "s1_boss_vex",     stageIdx: 2, stagePart: 0, bgm: "boss", label: "ECHO-09 (VEX)" },
    { type: "boss_chrono",     stageIdx: 3, stagePart: 0, bgm: "boss", label: "CHRONO — TIME KEEPER" },
    { type: "s1_boss_takeda",  stageIdx: 4, stagePart: 0, bgm: "boss", label: "HOLLOWED MASTER TAKEDA" },
    { type: "boss_voss",       stageIdx: 4, stagePart: 1, bgm: "voss", label: "KAELEN VOSS — WEAVE ARCHITECT" },
  ];

  function formatRushTime(ms) {
    const t = Math.max(0, Math.floor(ms || 0));
    const mins = Math.floor(t / 60000);
    const secs = Math.floor((t % 60000) / 1000);
    const tenths = Math.floor((t % 1000) / 100);
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
  }

  function spawnBossRushBoss(idx) {
    const entry = BOSS_RUSH_ROSTER[idx];
    if (!entry) return;
    state.stageIdx = entry.stageIdx;
    state.stagePart = entry.stagePart;
    state.camX = 0;
    state.lockX = 0;
    const st = STAGES[entry.stageIdx] || STAGES[0];
    initWeather(st);
    const scaleBoost = 1 + Math.max(0, state.players.length - 1) * 0.28;
    const boss = makeEnemy(entry.type, W - 165, (Z_MIN + Z_MAX) * 0.5, scaleBoost);
    state.enemies = [boss];
    state.waveActive = true;
    state.banner = { text: `BOSS ${idx + 1} / ${BOSS_RUSH_ROSTER.length}`, sub: entry.label, color: boss.color || "#fb7185", timer: 2.6 };
    window.BeaconSfx?.startBgm(entry.bgm || "boss");
  }

  function startBossRush() {
    state.score = 0;
    state.maxCombo = 0;
    state.beaconsEarned = 0;
    state.awarded = false;
    state.bossRush = { active: true, idx: 0, elapsedMs: 0, nextTimer: 0, isNewBest: false };
    loadStage(0, false);
    state.props = [];
    state.lockX = 0;
    state.camX = 0;
    spawnBossRushBoss(0);
    if (state.ctx?.isHost) {
      state.ctx.sendApp({ app: "streets", action: "start", host: state.ctx.host, snapshot: packSnapshot() });
    }
  }

  function startRun(stageStart) {
    state.bossRush = { active: false, idx: 0, elapsedMs: 0, nextTimer: 0, isNewBest: false };
    state.score = 0;
    state.maxCombo = 0;
    state.beaconsEarned = 0;
    state.awarded = false;
    state.shopOpen = false;
    loadStage(stageStart || 0, false);
    if (state.ctx?.isHost) {
      state.ctx.sendApp({ app: "streets", action: "start", host: state.ctx.host, snapshot: packSnapshot() });
    }
  }

  function addParticles(x, z, y, color, count, speed) {
    const pack = window.BeaconCosmetics?.getVfxPack?.();
    const palette = pack && pack.id !== "classic" ? pack.colors : [color];
    const shape = pack ? pack.shape : "spark";
    if (count >= 7) {
      state.particles.push({
        x, z, y: y || 45, vx: 0, vy: 0,
        life: 0.28, maxLife: 0.28,
        size: count >= 14 ? 112 : 76,
        color, isImpactSprite: true,
      });
    }
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.3 + Math.random() * 0.9) * (speed || 180);
      state.particles.push({
        x, z, y: y || 45,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.7 + 90,
        life: 0.25 + Math.random() * 0.3, maxLife: 0.55,
        size: 3 + Math.random() * 4,
        color: palette[i % palette.length],
        vfxShape: shape,
        rot: Math.random() * Math.PI * 2,
      });
    }
  }

  function addPopup(x, z, y, text, color, big) {
    state.popups.push({ x, z, y: y || 85, text, color: color || "#fff", big: !!big, life: 0.75, maxLife: 0.75 });
  }

  function grantExtraLife(p, reason = "★ 1-UP! +1 LIFE") {
    if (!p) return;
    if (!p.alive && p.lives <= 0) {
      p.lives = 1;
      p.alive = true;
      p.respawnTimer = 0;
      p.hp = p.maxHp;
      p.sp = Math.max(p.sp, 50);
      p.invuln = 2.0;
      p.y = 140; p.vy = 0;
      p.x = clamp(state.camX + 180, state.camX + 40, state.camX + W - 40);
      p.z = (Z_MIN + Z_MAX) * 0.5;
      addParticles(p.x, p.z, 60, "#fde047", 24, 240);
      addPopup(p.x, p.z, 125, "★ 1-UP REVIVE!", "#fde047", true);
      window.BeaconSfx?.play("win");
      return;
    }
    if (p.lives < 5) {
      p.lives += 1;
      addParticles(p.x, p.z, 60, "#fde047", 22, 230);
      addPopup(p.x, p.z, 125, reason, "#fde047", true);
      window.BeaconSfx?.play("win");
    } else {
      state.score += 500;
      addPopup(p.x, p.z, 115, "MAX LIVES +500", "#fde047", true);
      window.BeaconSfx?.play("pickup");
    }
  }

  function spawnPickup(x, z, forceKind) {
    const lowLives = state.players.some((p) => p.lives <= 1);
    const has1Up = state.pickups.some((pk) => pk.kind === "extra_life");
    const r = Math.random();
    const oneUpChance = has1Up ? 0 : (lowLives ? 0.16 : 0.05);
    const kind = forceKind || (r < oneUpChance ? "extra_life" : r < 0.38 ? "medkit" : r < 0.66 ? "chicken" : r < 0.84 ? "energy" : "pipe");
    const frameMap = { medkit: 0, chicken: 1, pipe: 2, energy: 3, extra_life: 0 };
    state.pickups.push({
      id: state.nextId++, kind, frameIdx: frameMap[kind] || 0,
      x, z, y: 24, vy: 180, life: 22,
    });
  }

  function readLocalInput(consume = true) {
    if (window.BeaconInput) {
      const p = window.BeaconInput.poll("streets", state.keys, consume);
      return {
        mx: (p.held.right ? 1 : 0) - (p.held.left ? 1 : 0),
        mz: (p.held.down ? 1 : 0) - (p.held.up ? 1 : 0),
        jump: !!p.pressed.jump,
        light: !!p.pressed.light,
        heavy: !!p.pressed.heavy,
        special: !!p.pressed.special,
        ultimate: !!p.pressed.ultimate,
        dash: !!p.pressed.dash,
        block: !!p.held.block,
        blockPressed: !!p.pressed.block,
      };
    }
    const k = state.keys;
    const jp = state.justPressed;
    const inp = {
      mx: (k.has("ArrowRight") || k.has("KeyD") ? 1 : 0) - (k.has("ArrowLeft") || k.has("KeyA") ? 1 : 0),
      mz: (k.has("ArrowDown") || k.has("KeyS") ? 1 : 0) - (k.has("ArrowUp") || k.has("KeyW") ? 1 : 0),
      jump: jp.has("Space"),
      light: jp.has("KeyJ") || jp.has("KeyZ"),
      heavy: jp.has("KeyK") || jp.has("KeyX"),
      special: jp.has("KeyL") || jp.has("KeyC"),
      ultimate: jp.has("KeyU") || jp.has("KeyR"),
      dash: jp.has("ShiftLeft") || jp.has("ShiftRight"),
      block: k.has("KeyI") || k.has("ControlLeft"),
      blockPressed: jp.has("KeyI") || jp.has("ControlLeft"),
    };
    if (consume) jp.clear();
    return inp;
  }

  function playerInputFor(p) {
    if (p.id === (state.ctx?.me || "Player")) return readLocalInput();
    const ri = state.remoteInputs.get(p.id);
    if (!ri) return { mx: 0, mz: 0, jump: false, light: false, heavy: false, special: false, ultimate: false, dash: false, block: false, blockPressed: false };
    const out = { ...ri };
    ri.jump = ri.light = ri.heavy = ri.special = ri.ultimate = ri.dash = ri.blockPressed = false;
    return out;
  }

  function triggerWave(wave) {
    state.waveActive = true;
    state.lockX = clamp(wave.triggerX - 240, 0, STAGE_LEN - W);
    const scaleBoost = 1 + (Math.max(1, state.players.length) - 1) * 0.35;
    wave.enemies.forEach(([typeKey, side], i) => {
      const sx = side > 0 ? state.lockX + W + 45 + i * 55 : Math.max(20, state.lockX - 45 - i * 50);
      const sz = Z_MIN + 35 + ((i * 47) % (Z_MAX - Z_MIN - 70));
      state.enemies.push(makeEnemy(typeKey, sx, sz, scaleBoost));
    });
    if (wave.boss) {
      const bossSpawnX = wave.introBeat ? state.lockX + W - 125 : state.lockX + W + 90;
      const boss = makeEnemy(wave.boss, bossSpawnX, (Z_MIN + Z_MAX) * 0.5, scaleBoost);
      state.enemies.push(boss);
      state.banner = { text: "⚠ WARNING: BOSS APPROACHING!", sub: boss.name, color: boss.color, timer: 2.5 };
      window.BeaconSfx?.play("bossWarn");
      window.BeaconSfx?.startBgm(wave.boss === "boss_voss" ? "voss" : "boss");
      if (wave.introBeat && state.ctx?.isHost !== false) {
        startCutscene(state.stageIdx, wave.introBeat, null);
      }
    }
  }

  function hurtEnemy(e, dmg, kbX, attacker, isHeavy) {
    if (e.dead) return;
    e.hp = Math.max(0, e.hp - dmg);
    e.flash = 0.14;
    if (e.boss) {
      // Bosses shrug off most hits: they only stagger once enough damage builds up, and never mid-attack
      e.poise += dmg * (isHeavy ? 1.5 : 1);
      const staggered = e.poise >= 70 && e.atkTimer <= 0;
      if (staggered) { e.poise = 0; e.hurtTimer = isHeavy ? 0.3 : 0.18; }
      e.vx = kbX * (staggered ? 0.3 : 0.08);
      if (!e.enraged && e.hp < e.maxHp * 0.5) { e.enraged = true; e.spd *= 1.25; addPopup(e.x, e.z, 150, "ENRAGED!", "#ef4444", true); }
    } else {
      e.hurtTimer = isHeavy ? 0.38 : 0.22;
      e.vx = kbX;
    }
    if (isHeavy && !e.boss) e.vy = 210;
    addParticles(e.x, e.z, 55, attacker?.color || "#fbbf24", isHeavy ? 14 : 8, isHeavy ? 230 : 150);
    addPopup(e.x + (Math.random() * 18 - 9), e.z, 92, `-${dmg}`, isHeavy ? "#fde047" : "#ffffff", isHeavy);
    state.hitstop = isHeavy ? 0.045 : 0.022;
    state.shake = Math.max(state.shake, isHeavy ? 7 : 3);
    window.BeaconSfx?.play("hit", isHeavy, attacker?.comboCount || 0);

    if (attacker) {
      attacker.comboCount++;
      attacker.comboFade = 2.2;
      attacker.sp = Math.min(attacker.maxSp, attacker.sp + (isHeavy ? 9 : 5));
      if (!(attacker.ultTimer > 0)) attacker.ult = Math.min(100, (attacker.ult || 0) + (isHeavy ? 4 : 2.5));
      if (attacker.comboCount > state.maxCombo) state.maxCombo = attacker.comboCount;
      state.score += dmg * 2;
    }

    if (e.hp <= 0) {
      e.dead = true;
      e.deadTimer = 0.65;
      e.vy = 230;
      e.vx = kbX * 1.1;
      state.score += e.score;
      addParticles(e.x, e.z, 50, e.boss ? "#fde047" : "#fb923c", e.boss ? 36 : 16, 260);
      addPopup(e.x, e.z, 110, `+${e.score}`, "#34d399", e.boss);
      if (!e.boss && Math.random() < 0.28) spawnPickup(e.x, e.z);
      if (e.boss) {
        state.shake = 14;
        state.hitstop = 0.12;
        window.BeaconSfx?.play("win");
      }
    }
  }

  function hurtPlayer(p, dmg, kbX, attacker = null) {
    if (!p.alive) return;
    // Dodge roll / phase-dash i-frames -> trigger Perfect Dodge reward!
    if (p.dashTimer > 0) {
      if (!p.perfectDodged) {
        p.perfectDodged = true;
        p.sp = Math.min(p.maxSp, p.sp + 22);
        p.dashCd = 0;
        p.invuln = Math.max(p.invuln, 0.45);
        state.hitstop = Math.max(state.hitstop, 0.065);
        addParticles(p.x, p.z, 54, "#38bdf8", 16, 220);
        addPopup(p.x, p.z, 118, "⚡ PERFECT DODGE! +SP", "#38bdf8", true);
        window.BeaconSfx?.play("pickup");
      }
      return;
    }
    if (p.invuln > 0) return;

    // Guard / Perfect Parry
    if (p.blocking && p.y <= 4) {
      if (p.parryWindow > 0) {
        p.parryWindow = 0;
        p.invuln = Math.max(p.invuln, 0.55);
        p.sp = Math.min(p.maxSp, p.sp + 30);
        state.hitstop = Math.max(state.hitstop, 0.09);
        state.shake = Math.max(state.shake, 5);
        addParticles(p.x + p.face * 20, p.z, 60, "#facc15", 22, 260);
        addPopup(p.x, p.z, 122, "🛡️ PERFECT PARRY!", "#fde047", true);
        window.BeaconSfx?.play("special");
        if (attacker && !attacker.dead) {
          attacker.hurtTimer = Math.max(attacker.hurtTimer || 0, 0.75);
          attacker.atkTimer = 0;
          attacker.atkKind = 0;
          attacker.flash = 0.25;
          attacker.vx = -Math.sign(kbX || attacker.face || 1) * 180;
          addPopup(attacker.x, attacker.z, 125, "STAGGERED!", "#facc15", true);
        }
        return;
      }
      // Standard guard: 75% damage reduction, small chip & knockback, +SP
      const chip = Math.max(1, Math.round(dmg * 0.25));
      p.hp = Math.max(1, p.hp - chip);
      p.sp = Math.min(p.maxSp, p.sp + 8);
      p.vx = kbX * 0.45;
      p.invuln = 0.24;
      addParticles(p.x + p.face * 18, p.z, 54, "#93c5fd", 10, 150);
      addPopup(p.x, p.z, 102, `BLOCK -${chip}`, "#7dd3fc", false);
      window.BeaconSfx?.play("crate");
      return;
    }

    p.hp = Math.max(0, p.hp - dmg);
    p.ult = Math.min(100, (p.ult || 0) + Math.min(10, dmg * 0.35));
    p.hurtTimer = 0.32;
    p.invuln = 0.85;
    p.vx = kbX;
    p.vy = 160;
    p.atkKind = 0; p.atkTimer = 0; p.blocking = false;
    p.comboCount = 0;
    state.shake = Math.max(state.shake, 6);
    addParticles(p.x, p.z, 55, "#f43f5e", 10, 170);
    addPopup(p.x, p.z, 95, `-${dmg}`, "#fb7185", true);
    window.BeaconSfx?.play("hit");
    if (p.hp <= 0) {
      p.lives--;
      if (p.lives > 0) {
        p.alive = false;
        p.respawnTimer = 1.6;
        addPopup(p.x, p.z, 115, "KO! RESPAWNING...", "#f97316", true);
      } else {
        p.alive = false;
        p.respawnTimer = -1;
        addPopup(p.x, p.z, 115, "OUT!", "#ef4444", true);
      }
    }
  }

  function stepPlayers(dt) {
    const minX = state.lockX !== null ? state.lockX + 28 : state.camX + 28;
    const maxX = state.lockX !== null ? state.lockX + W - 28 : STAGE_LEN - 28;

    for (const p of state.players) {
      const cd = charDef(p.charId);
      if (p.comboFade > 0) { p.comboFade -= dt; if (p.comboFade <= 0) p.comboCount = 0; }
      if (p.weaponTimer > 0) p.weaponTimer = Math.max(0, p.weaponTimer - dt);
      if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
      if (p.dashCd > 0) p.dashCd = Math.max(0, p.dashCd - dt);
      if (p.parryWindow > 0) p.parryWindow = Math.max(0, p.parryWindow - dt);
      if (p.afterimages?.length) {
        for (let ai = p.afterimages.length - 1; ai >= 0; ai--) {
          p.afterimages[ai].alpha -= dt * 3.8;
          if (p.afterimages[ai].alpha <= 0) p.afterimages.splice(ai, 1);
        }
      }
      if (p.comboReset > 0) { p.comboReset -= dt; if (p.comboReset <= 0) p.comboStep = 0; }

      if (!p.alive) {
        if (p.respawnTimer > 0) {
          p.respawnTimer -= dt;
          if (p.respawnTimer <= 0) {
            p.alive = true; p.hp = p.maxHp; p.sp = Math.max(p.sp, 50);
            p.invuln = 2.0; p.y = 180; p.vy = 0;
            p.x = clamp(state.camX + 180, minX, maxX);
            p.z = (Z_MIN + Z_MAX) * 0.5;
          }
        }
        continue;
      }

      p.sp = Math.min(p.maxSp, p.sp + 4.5 * (p.mods?.spMult || 1) * dt);
      const inp = playerInputFor(p);
      const spd = cd.speed * (p.mods?.spdMult || 1);

      if (p.ultTimer > 0) {
        tickUltimate(p, cd, dt);
      } else if (p.hurtTimer > 0) {
        p.hurtTimer -= dt;
        p.blocking = false;
        p.vx *= 0.88;
      } else if (p.dashTimer > 0) {
        p.dashTimer -= dt;
        p.blocking = false;
        if (!p.afterimages) p.afterimages = [];
        if (Math.floor(p.dashTimer * 36) !== Math.floor((p.dashTimer + dt) * 36)) {
          p.afterimages.push({ x: p.x, z: p.z, y: p.y, face: p.face, alpha: 0.58 });
        }
        if (p.dashTimer <= 0) { p.vx *= 0.35; p.vz *= 0.35; }
      } else {
        // Attack-cancelable Dodge Roll / Phase-Dash (Shift / RB)
        if (inp.dash && p.dashCd <= 0) {
          p.atkKind = 0; p.atkTimer = 0; p.blocking = false;
          p.dashTimer = 0.34;
          p.perfectDodged = false;
          p.invuln = Math.max(p.invuln, 0.38);
          p.dashCd = 0.55 * (p.mods?.cdMult || 1);
          const dirX = inp.mx !== 0 ? inp.mx : (inp.mz !== 0 ? 0 : p.face);
          p.vx = dirX * 490 * (p.mods?.spdMult || 1);
          p.vz = inp.mz * 260 * (p.mods?.spdMult || 1);
          if (inp.mx !== 0) p.face = inp.mx > 0 ? 1 : -1;
          addParticles(p.x, p.z, 22, "#38bdf8", 9, 130);
          window.BeaconSfx?.play("dash");
        } else if (inp.block && p.y <= 2) {
          // Guard / Perfect Parry (KeyI / Ctrl / LT) — also cancels attacks
          if (!p.blocking || inp.blockPressed) {
            p.parryWindow = 0.20;
          }
          p.blocking = true;
          p.atkKind = 0; p.atkTimer = 0;
          p.vx = 0; p.vz = 0;
          if (inp.mx !== 0) p.face = inp.mx > 0 ? 1 : -1;
        } else if (p.atkTimer <= 0) {
          p.blocking = false;
          p.vx = inp.mx * spd;
          p.vz = inp.mz * (spd * 0.62);
          if (inp.mx !== 0) p.face = inp.mx > 0 ? 1 : -1;
          if (inp.mx !== 0 || inp.mz !== 0) {
            const prevStep = Math.floor(p.walkAnim * 1.15);
            p.walkAnim += dt * 7.5;
            if (p.y <= 0 && Math.floor(p.walkAnim * 1.15) !== prevStep) {
              addParticles(p.x - p.face * 10, p.z + 2, 4, "rgba(226,232,240,0.45)", 2, 45);
            }
          }

          if (inp.jump && p.y <= 0) {
            p.vy = cd.jump;
            window.BeaconSfx?.play("jump");
          }
          if (inp.ultimate && (p.ult || 0) >= 100) {
            startUltimate(p, cd);
          } else if (inp.special && p.y > 8 && inp.mz > 0.5 && p.sp >= 35) {
            // Air slam: special + down while airborne dives straight down and lands with a shockwave
            p.sp -= 35;
            p.slamming = true;
            p.vy = -1100; p.vx = p.face * 140;
            p.atkKind = 2; p.atkDur = 0.7; p.atkTimer = 0.7; p.atkHitSet.clear();
            p.invuln = Math.max(p.invuln, 0.25);
            addPopup(p.x, p.z, 130, "SLAM!", p.color, false);
            window.BeaconSfx?.play("heavy");
          } else if (inp.special && p.sp >= 35) {
            p.sp -= 35;
            p.atkKind = 3; p.atkDur = RUSH_SPECIAL[p.charId] ? 0.34 : 0.60; p.atkTimer = p.atkDur; p.atkHitSet.clear();
            p.invuln = Math.max(p.invuln, 0.38);
            window.BeaconSfx?.play("special");
            addPopup(p.x, p.z, 130, p.specialName || cd.special, p.color, false);
            if (RUSH_SPECIAL[p.charId]) {
              p.vx = p.face * 490 * (p.mods?.spdMult || 1);
            } else {
              state.projs.push({
                id: state.nextId++, fromPlayer: p.id, charId: p.charId, color: p.color,
                x: p.x + p.face * 42, z: p.z, y: p.y + 48,
                vx: p.face * 540 * (p.mods?.projSpeed || 1),
                dmg: Math.round(cd.atk * 2.0 * (p.mods?.atkMult || 1) * (p.mods?.specialMult || 1)),
                r: Math.round(34 * (p.mods?.projScale || 1)), life: 0.85,
                hitSet: new Set(), pierce: true,
              });
            }
            addParticles(p.x + p.face * 24, p.z, 48, p.color, 16, 210);
          } else if (inp.heavy) {
            p.atkKind = 2; p.atkDur = 0.52; p.atkTimer = 0.52; p.atkHitSet.clear();
            p.vx = p.face * 130;
            window.BeaconSfx?.play("heavy");
          } else if (inp.light) {
            p.comboStep = (p.comboStep % 3) + 1;
            p.comboReset = 0.7;
            p.atkKind = p.comboStep === 3 ? 2 : 1;
            p.atkDur = p.comboStep === 3 ? 0.42 : 0.32;
            p.atkTimer = p.atkDur;
            p.atkHitSet.clear();
            p.vx = p.face * 75;
            window.BeaconSfx?.play("hit");
          }
        } else {
          p.vx *= 0.86;
          p.vz *= 0.8;
        }
      }

      // Active attack hitbox check
      if (p.atkTimer > 0) {
        p.atkTimer -= dt;
        const progress = 1 - p.atkTimer / Math.max(0.01, p.atkDur);
        const rushKind = p.atkKind === 3 ? RUSH_SPECIAL[p.charId] : null;
        if (rushKind) {
          // Dash specials travel as far as a dodge dash and hit everything on the way. Swords pierce
          // through the whole line; blunt hits (Ignis) shove enemies along in front of them.
          p.vx = p.face * 490 * (p.mods?.spdMult || 1);
          p.vz = 0;
          const mult = (p.mods?.atkMult || 1) * (p.mods?.specialMult || 1);
          const dmg = Math.round(cd.atk * 2.0 * mult);
          for (const e of state.enemies) {
            if (e.dead) continue;
            const dx = (e.x - p.x) * p.face;
            const bodyW = 16 * (e.scale || 1);
            if (dx < -14 - bodyW || dx > 70 + bodyW || Math.abs(e.z - p.z) > 46 + 6 * (e.scale || 1)) continue;
            if (!p.atkHitSet.has(e.eid)) {
              p.atkHitSet.add(e.eid);
              hurtEnemy(e, dmg, p.face * (rushKind === "push" ? 120 : 200), p, true);
            }
            if (rushKind === "push" && !e.boss) {
              e.x = clamp(p.x + p.face * (46 + bodyW), state.camX - 20, state.camX + W + 20);
              e.vx = p.vx;
            }
          }
          for (const pr of state.props) {
            if (pr.broken || p.atkHitSet.has("p" + pr.pid)) continue;
            const dx = (pr.x - p.x) * p.face;
            if (dx >= -18 && dx <= 80 && Math.abs(pr.z - p.z) <= 40) {
              p.atkHitSet.add("p" + pr.pid);
              pr.hp -= dmg; pr.flash = 0.14;
              if (pr.hp <= 0) { pr.broken = true; state.score += 75; addParticles(pr.x, pr.z, 30, "#f59e0b", 18, 220); spawnPickup(pr.x, pr.z); }
            }
          }
          if (!p.afterimages) p.afterimages = [];
          if (Math.floor(p.atkTimer * 36) !== Math.floor((p.atkTimer + dt) * 36)) p.afterimages.push({ x: p.x, z: p.z, y: p.y, face: p.face, alpha: 0.5 });
          if (p.atkTimer <= 0) { p.vx *= 0.35; p.atkKind = 0; }
        } else if (progress >= 0.22 && progress <= 0.78) {
          const reach = p.atkKind === 3 ? 115 : p.atkKind === 2 ? 96 : 80;
          const zBand = p.atkKind === 3 ? 52 : 38;
          const weaponBonus = p.weaponTimer > 0 ? 11 : 0;
          const mult = (p.mods?.atkMult || 1) * (p.atkKind === 3 ? (p.mods?.specialMult || 1) : 1);
          const dmg = Math.round((cd.atk + weaponBonus) * mult * (p.atkKind === 3 ? 2.1 : p.atkKind === 2 ? 1.55 : 1.0));
          const isHeavy = p.atkKind >= 2 || p.y > 10;

          for (const e of state.enemies) {
            if (e.dead || p.atkHitSet.has(e.eid)) continue;
            const dx = (e.x - p.x) * p.face;
            const bodyW = 16 * (e.scale || 1);   // bigger enemies (bosses) are easier to reach
            if (dx >= -20 - bodyW && dx <= reach + bodyW && Math.abs(e.z - p.z) <= zBand + 6 * (e.scale || 1)) {
              p.atkHitSet.add(e.eid);
              hurtEnemy(e, dmg, p.face * (isHeavy ? 240 : 120), p, isHeavy);
            }
          }
          for (const pr of state.props) {
            if (pr.broken || p.atkHitSet.has("p" + pr.pid)) continue;
            const dx = (pr.x - p.x) * p.face;
            if (dx >= -18 && dx <= reach && Math.abs(pr.z - p.z) <= 40) {
              p.atkHitSet.add("p" + pr.pid);
              pr.hp -= dmg;
              pr.flash = 0.14;
              addParticles(pr.x, pr.z, 26, "#fbbf24", 8, 160);
              window.BeaconSfx?.play("crate");
              if (pr.hp <= 0) {
                pr.broken = true;
                state.score += 75;
                addParticles(pr.x, pr.z, 30, "#f59e0b", 18, 220);
                spawnPickup(pr.x, pr.z);
              }
            }
          }
        }
        if (p.atkTimer <= 0) p.atkKind = 0;
      }

      // Physics
      p.x = clamp(p.x + p.vx * dt, minX, maxX);
      p.z = clamp(p.z + p.vz * dt, Z_MIN, Z_MAX);
      if (p.y > 0 || p.vy > 0) {
        p.y += p.vy * dt;
        p.vy -= 1380 * dt;
        if (p.slamming && p.vy < 0) p.vy = Math.min(p.vy, -1000);
        if (p.y <= 0) {
          p.y = 0; p.vy = 0;
          if (p.slamming) {
            p.slamming = false;
            p.atkTimer = Math.min(p.atkTimer, 0.16);
            const sdmg = Math.round(cd.atk * (p.mods?.atkMult || 1) * 1.8);
            for (const e of state.enemies) {
              if (!e.dead && Math.abs(e.x - p.x) <= 100 + 14 * (e.scale || 1) && Math.abs(e.z - p.z) <= 60) hurtEnemy(e, sdmg, (e.x >= p.x ? 1 : -1) * 240, p, true);
            }
            state.shake = Math.max(state.shake, 10);
            addParticles(p.x, p.z, 8, p.color, 26, 260);
            state.ultFx.push({ kind: "ring", x: p.x, z: p.z, y: 0, r: 150, color: p.color, life: 0.4, max: 0.4 });
          }
        }
      }

      // Pickup collection
      for (let i = state.pickups.length - 1; i >= 0; i--) {
        const pk = state.pickups[i];
        if (Math.abs(pk.x - p.x) < 42 && Math.abs(pk.z - p.z) < 32 && p.y < 40) {
          if (pk.kind === "medkit") { p.hp = Math.min(p.maxHp, p.hp + 45); addPopup(p.x, p.z, 105, "+45 HP", "#4ade80", true); }
          else if (pk.kind === "chicken") { p.hp = Math.min(p.maxHp, p.hp + 70); addPopup(p.x, p.z, 105, "+70 HP!", "#4ade80", true); }
          else if (pk.kind === "energy") { p.sp = p.maxSp; addPopup(p.x, p.z, 105, "MAX SP!", "#38bdf8", true); }
          else if (pk.kind === "pipe") { p.weaponTimer = 14; addPopup(p.x, p.z, 105, "POWER UP!", "#facc15", true); }
          else if (pk.kind === "extra_life") { grantExtraLife(p, "★ 1-UP! +1 LIFE"); }
          state.score += 100;
          if (pk.kind !== "extra_life") window.BeaconSfx?.play("pickup");
          state.pickups.splice(i, 1);
        }
      }
    }
  }

  // ---- Rival boss move sets (Ignis, Chrono, Voss). The old AI only had a swing and a single shot.
  // kind: 1 = melee frames, 2 = special frames. minD/maxD = horizontal distance to the target where the move is allowed.
  const ENEMY_MOVES = {
    boss_ignis: [
      { id: "melee",  name: "",             w: 3, kind: 1, dur: 0.62, maxD: 120 },
      { id: "lunge",  name: "FLAME DASH",   w: 3, kind: 2, dur: 0.70, minD: 130, maxD: 460, dm: 1.2 },
      { id: "slam",   name: "MAGMA SLAM",   w: 3, kind: 2, dur: 0.95, maxD: 220, dm: 1.4, radius: 170 },
      { id: "nova",   name: "EMBER BURST",  w: 2, kind: 2, dur: 0.85, maxD: 170, dm: 1.1, radius: 150 },
      { id: "fan",    name: "FIREBALLS",    w: 3, kind: 2, dur: 0.75, minD: 150, maxD: 520, dm: 0.9 },
    ],
    boss_chrono: [
      { id: "melee",  name: "",             w: 2, kind: 1, dur: 0.58, maxD: 120 },
      { id: "blink",  name: "BLINK STRIKE", w: 4, kind: 1, dur: 0.70, minD: 120, maxD: 520, dm: 1.3 },
      { id: "fan",    name: "TIME SHARDS",  w: 3, kind: 2, dur: 0.70, minD: 130, maxD: 560, dm: 0.85 },
      { id: "nova",   name: "TIME PULSE",   w: 2, kind: 2, dur: 0.85, maxD: 180, dm: 1.0, radius: 160 },
    ],
    boss_voss: [
      { id: "melee",  name: "",              w: 2, kind: 1, dur: 0.62, maxD: 130 },
      { id: "pull",   name: "PHASE PULL",    w: 3, kind: 2, dur: 1.00, minD: 140, maxD: 520, dm: 1.2, radius: 120 },
      { id: "blink",  name: "WEAVE STEP",    w: 3, kind: 1, dur: 0.70, minD: 120, maxD: 560, dm: 1.3 },
      { id: "barrage",name: "PHASE LANCES",  w: 3, kind: 2, dur: 0.90, minD: 150, maxD: 600, dm: 0.8 },
      { id: "slam",   name: "WEAVE COLLAPSE",w: 2, kind: 2, dur: 1.00, maxD: 230, dm: 1.5, radius: 190 },
    ],
  };

  function bossShot(e, vx, vz, dm, xOff = 0) {
    state.projs.push({
      id: state.nextId++, fromPlayer: null, charId: ENEMY_TYPES[e.type]?.heroSprite || null, color: e.projColor,
      x: e.x + e.face * (45 + xOff), z: e.z, y: 52, vx: e.face * vx, vz, dmg: Math.round(e.atk * dm), r: 26, life: 1.8,
      hitSet: new Set(), pierce: false,
    });
  }

  function bossRing(e, r, life) {
    state.ultFx.push({ kind: "ring", x: e.x, z: e.z, y: 0, r, color: e.color || "#fff", life, max: life });
  }

  function runBossMove(e, alivePlayers) {
    const m = e.move; if (!m) return;
    const dm = m.dm || 1;
    const hurtNear = (rx, rz, needGround) => {
      for (const p of alivePlayers) {
        if (Math.abs(p.x - e.x) <= rx && Math.abs(p.z - e.z) <= rz && (!needGround || p.y < 40)) {
          hurtPlayer(p, Math.round(e.atk * dm), (p.x >= e.x ? 1 : -1) * 230, e);
        }
      }
    };
    const tgt = alivePlayers.reduce((b, p) => (!b || Math.abs(p.x - e.x) < Math.abs(b.x - e.x) ? p : b), null);
    switch (m.id) {
      case "lunge": case "blink": {
        if (!tgt) break;
        const fx = e.x;
        // Flame dash charges in front of the target; blink / weave step vanishes and appears behind it
        e.x = clamp(m.id === "blink" ? tgt.x - tgt.face * 62 : tgt.x - e.face * 56, 10, STAGE_LEN + 180);
        e.z = clamp(tgt.z, Z_MIN, Z_MAX);
        e.face = tgt.x >= e.x ? 1 : -1;
        state.ultFx.push({ kind: "slash", x: (fx + e.x) / 2, z: e.z, y: 40, r: Math.min(260, Math.abs(e.x - fx) + 80), color: e.color || "#fff", life: 0.3, max: 0.3 });
        addParticles(e.x, e.z, 50, e.color || "#fff", 18, 240);
        hurtNear(100, 44, false);
        break;
      }
      case "slam":
        bossRing(e, m.radius, 0.5); state.shake = Math.max(state.shake, 12);
        hurtNear(m.radius, 62, true);   // a jump clears it
        break;
      case "nova":
        bossRing(e, m.radius, 0.45); state.shake = Math.max(state.shake, 8);
        hurtNear(m.radius, 70, false);
        break;
      case "pull":
        for (const p of alivePlayers) { if (Math.abs(p.x - e.x) <= 520) p.x += (e.x - p.x) * 0.55; }
        bossRing(e, 300, 0.4); bossRing(e, m.radius, 0.6); state.shake = Math.max(state.shake, 10);
        hurtNear(m.radius, 60, false);
        break;
      case "fan": {
        const n = e.enraged ? 5 : 3;
        for (let k = 0; k < n; k++) bossShot(e, 360, (k - (n - 1) / 2) * 85, m.dm);
        break;
      }
      case "barrage": {
        const n = e.enraged ? 7 : 5;
        for (let k = 0; k < n; k++) bossShot(e, 420 + k * 30, (k - (n - 1) / 2) * 60, m.dm, k * 26);
        break;
      }
    }
    window.BeaconSfx?.play("special");
  }

  function pickBossMove(e, ad) {
    const set = ENEMY_MOVES[e.type];
    if (!set) return null;
    const opts = set.filter((m) => ad >= (m.minD || 0) && ad <= (m.maxD || 9999));
    if (!opts.length) return null;
    let tot = opts.reduce((a, m) => a + m.w, 0) * Math.random();
    for (const m of opts) { tot -= m.w; if (tot <= 0) return m; }
    return opts[opts.length - 1];
  }

  function stepEnemies(dt) {
    const alivePlayers = state.players.filter((p) => p.alive);
    for (let i = state.enemies.length - 1; i >= 0; i--) {
      const e = state.enemies[i];
      if (e.flash > 0) e.flash -= dt;
      if (e.dead) {
        e.deadTimer -= dt;
        e.x += e.vx * dt; e.vx *= 0.9;
        if (e.y > 0 || e.vy > 0) { e.y += e.vy * dt; e.vy -= 1300 * dt; if (e.y < 0) { e.y = 0; e.vy = 0; } }
        if (e.deadTimer <= 0) state.enemies.splice(i, 1);
        continue;
      }

      if (e.hurtTimer > 0) {
        e.hurtTimer -= dt;
        e.vx *= 0.86;
        e.vz = 0;
        e.atkTimer = 0; e.atkKind = 0;
      } else if (e.atkTimer > 0) {
        e.atkTimer -= dt;
        e.vx *= 0.85; e.vz = 0;
        const progress = 1 - e.atkTimer / Math.max(0.01, e.atkDur);
        if (!e.atkDidHit && progress >= 0.48) {
          e.atkDidHit = true;
          if (e.move && e.move.id !== "melee") {
            runBossMove(e, alivePlayers);
          } else if (e.ranged && (e.atkKind === 2 || e.atkKind === 3)) {
            state.projs.push({
              id: state.nextId++, fromPlayer: null, charId: ENEMY_TYPES[e.type]?.heroSprite || null, color: e.projColor,
              x: e.x + e.face * 45, z: e.z, y: 52,
              vx: e.face * (e.boss ? 340 : 280), dmg: e.atk, r: e.boss ? 26 : 18, life: 1.8,
              hitSet: new Set(), pierce: false,
            });
            window.BeaconSfx?.play("special");
          } else {
            const reach = e.range + 16;
            for (const p of alivePlayers) {
              const dx = (p.x - e.x) * e.face;
              if (dx >= -18 && dx <= reach && Math.abs(p.z - e.z) <= 38 && p.y < 52) {
                hurtPlayer(p, e.atkKind === 2 ? Math.round(e.atk * 1.35) : e.atk, e.face * 210, e);
              }
            }
          }
        }
        if (e.atkTimer <= 0) e.atkKind = 0;
      } else if (alivePlayers.length > 0) {
        // Pick nearest alive player
        let target = alivePlayers[0];
        let bestD = Infinity;
        for (const p of alivePlayers) {
          const d = Math.hypot(p.x - e.x, (p.z - e.z) * 1.8);
          if (d < bestD) { bestD = d; target = p; }
        }
        const dx = target.x - e.x;
        const dz = target.z - e.z;
        e.face = dx >= 0 ? 1 : -1;
        e.aiCd -= dt;

        const desiredX = target.x - e.face * (e.ranged ? 175 : Math.max(46, e.range - 14));
        const mx = desiredX - e.x;
        const mz = dz;
        const dist = Math.hypot(mx, mz);

        const mv = ENEMY_MOVES[e.type] && e.aiCd <= 0 && Math.abs(dz) <= 220 ? pickBossMove(e, Math.abs(dx)) : null;
        if (mv && (mv.id !== "melee" || Math.abs(dz) <= 34)) {
          e.move = mv;
          e.atkKind = mv.kind;
          e.atkDur = mv.dur * (e.enraged ? 0.8 : 1);
          e.atkTimer = e.atkDur; e.atkDidHit = false;
          e.aiCd = e.enraged ? 0.35 : 0.8;
          e.vx = 0; e.vz = 0;
          if (mv.name) addPopup(e.x, e.z, 150, mv.name, e.color || "#fde047", true);
          if (mv.radius) bossRing(e, mv.radius, e.atkDur * 0.5);
        } else if (Math.abs(dx) <= e.range + (e.boss ? 24 : 0) && Math.abs(dz) <= (e.boss ? 34 : 28) && e.aiCd <= 0) {
          e.move = null;
          e.atkKind = (e.boss && Math.random() < 0.45) || e.ranged ? 2 : 1;
          e.atkDur = e.boss ? (e.enraged ? 0.6 : 0.74) : 0.62;
          e.atkTimer = e.atkDur;
          e.atkDidHit = false;
          e.aiCd = e.boss ? (e.enraged ? 0.3 : 0.5) : 1.05 + Math.random() * 0.6;
          e.vx = 0; e.vz = 0;
        } else if (dist > 10) {
          e.vx = (mx / dist) * e.spd;
          e.vz = (mz / dist) * (e.spd * 0.65);
          e.walkAnim += dt * 7.5;
        } else {
          e.vx *= 0.8; e.vz *= 0.8;
        }
      }

      e.x = clamp(e.x + e.vx * dt, 10, STAGE_LEN + 180);
      e.z = clamp(e.z + e.vz * dt, Z_MIN, Z_MAX);
      if (e.y > 0 || e.vy > 0) {
        e.y += e.vy * dt; e.vy -= 1300 * dt;
        if (e.y < 0) { e.y = 0; e.vy = 0; }
      }
    }
  }


  // ---- Ultimates: a full meter (hits dealt and taken fill it) unlocks one big move per hero. There is no
  // extra sprite art for them yet, so each one reuses the hero's own frames plus drawn effects.
  const ULTS = {
    renji:    { name: "Thousand Cuts",   kind: "rush",     dur: 1.1, pulses: 7, mult: 0.9, rx: 170, rz: 70 },
    sakura:   { name: "Petal Storm",     kind: "storm",    dur: 1.3, pulses: 8, mult: 0.8, rx: 240, rz: 120 },
    kuro:     { name: "Shadow Hunt",     kind: "blink",    dur: 1.3, pulses: 7, mult: 0.95, rx: 90, rz: 60 },
    volt:     { name: "Overload",        kind: "lightning", dur: 1.4, pulses: 7, mult: 0.95, rx: 120, rz: 70 },
    ignis:    { name: "Inferno Slam",    kind: "slam",     dur: 1.1, pulses: 2, mult: 3.2, rx: 340, rz: 130 },
    chrono:   { name: "Time Stop",       kind: "timestop", dur: 2.0, pulses: 5, mult: 1.0, rx: 9999, rz: 9999 },
    astrella: { name: "Astral Cascade",  kind: "comet",    dur: 1.7, pulses: 8, mult: 0.95, rx: 110, rz: 80 },
    voss:     { name: "Phase Collapse",  kind: "storm",    dur: 1.3, pulses: 8, mult: 0.9, rx: 260, rz: 130 },
  };

  // Dash specials: "pierce" for sword users, "push" for blunt (Ignis)
  const RUSH_SPECIAL = { renji: "pierce", chrono: "pierce", ignis: "push" };

  function visibleEnemies() {
    return state.enemies.filter((e) => !e.dead && e.x >= state.camX - 40 && e.x <= state.camX + W + 40);
  }

  function ultHit(p, cd, cx, cz, rx, rz, mult, heavy) {
    const dmg = Math.max(1, Math.round(cd.atk * (p.mods?.atkMult || 1) * (p.mods?.specialMult || 1) * mult));
    for (const e of state.enemies) {
      if (e.dead) continue;
      if (Math.abs(e.x - cx) <= rx + 14 * (e.scale || 1) && Math.abs(e.z - cz) <= rz + 6 * (e.scale || 1)) {
        hurtEnemy(e, dmg, (e.x >= p.x ? 1 : -1) * (heavy ? 260 : 130), p, heavy);
      }
    }
  }

  function startUltimate(p, cd) {
    const u = ULTS[p.charId] || ULTS.sakura;
    p.ult = 0;
    p.ultTimer = u.dur; p.ultDur = u.dur; p.ultT = 0; p.ultPulse = 0;
    p.atkKind = 0; p.atkTimer = 0; p.blocking = false; p.vx = 0; p.vz = 0;
    p.invuln = Math.max(p.invuln, u.dur + 0.3);
    state.ultFlash = { color: p.color, life: u.dur, max: u.dur };
    state.shake = Math.max(state.shake, 10);
    window.BeaconSfx?.play("special");
    addPopup(p.x, p.z, 150, u.name.toUpperCase(), p.color, true);
    addParticles(p.x, p.z, 40, p.color, 60, 260);
    state.ultFx.push({ kind: "ring", x: p.x, z: p.z, y: 0, r: 70, color: p.color, life: 0.6, max: 0.6 });
    if (u.kind === "timestop") {
      for (const e of visibleEnemies()) {
        e.hurtTimer = Math.max(e.hurtTimer || 0, e.boss ? 1.6 : u.dur + 0.4);
        e.vx = 0;
      }
    }
  }

  function tickUltimate(p, cd, dt) {
    const u = ULTS[p.charId] || ULTS.sakura;
    p.ultTimer -= dt; p.ultT += dt;
    p.blocking = false; p.vz = 0;
    p.invuln = Math.max(p.invuln, 0.2);
    const t = p.ultT / p.ultDur;
    const spacing = 1 / u.pulses;
    // Hero-specific movement while the move plays
    if (u.kind === "rush") p.vx = t < 0.75 ? p.face * 520 : 0; else p.vx = 0;
    if (u.kind === "comet" || u.kind === "lightning") { p.y = Math.min(110, p.y + 420 * dt); p.vy = 0; }
    if (u.kind === "slam") { if (t < 0.4) { p.y = Math.min(90, p.y + 300 * dt); p.vy = 0; } else if (t < 0.5) { p.y = 0; p.vy = 0; } }
    if (u.kind === "timestop") p.vy = 0;
    while (p.ultPulse < u.pulses && t >= (u.kind === "slam" ? 0.5 + 0.25 * p.ultPulse : (p.ultPulse + 1) * spacing * 0.9)) {
      const i = p.ultPulse++;
      const heavy = u.kind === "slam" || i === u.pulses - 1;
      const foes = visibleEnemies();
      if (u.kind === "rush" || u.kind === "storm") {
        const jitter = (Math.random() - 0.5) * 60;
        ultHit(p, cd, p.x + (u.kind === "rush" ? p.face * 60 : 0), p.z, u.rx, u.rz, u.mult, heavy);
        state.ultFx.push({ kind: u.kind === "rush" ? "slash" : "ring", x: p.x + (u.kind === "rush" ? p.face * 60 : jitter), z: p.z + jitter * 0.3, y: 40, r: u.kind === "rush" ? 150 : 110 + i * 14, color: p.color, life: 0.3, max: 0.3 });
        addParticles(p.x + jitter, p.z, 50, p.color, 10, 220);
      } else if (u.kind === "blink") {
        const tgt = foes.sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[i % Math.max(1, foes.length)];
        if (tgt) {
          p.afterimages.push({ x: p.x, z: p.z, y: p.y, face: p.face, alpha: 0.6 });
          p.face = tgt.x >= p.x ? 1 : -1;
          p.x = clamp(tgt.x - p.face * 44, state.camX + 20, state.camX + W - 20);
          p.z = clamp(tgt.z, Z_MIN, Z_MAX);
          ultHit(p, cd, tgt.x, tgt.z, u.rx, u.rz, u.mult, heavy);
          state.ultFx.push({ kind: "slash", x: tgt.x, z: tgt.z, y: 40, r: 110, color: p.color, life: 0.25, max: 0.25 });
        } else ultHit(p, cd, p.x, p.z, 160, 70, u.mult, heavy);
      } else if (u.kind === "lightning" || u.kind === "comet") {
        const tgt = foes.length ? foes[Math.floor(Math.random() * foes.length)] : null;
        const tx = tgt ? tgt.x : p.x + p.face * (80 + i * 40);
        const tz = tgt ? tgt.z : p.z;
        ultHit(p, cd, tx, tz, u.rx, u.rz, u.mult, heavy);
        state.ultFx.push({ kind: u.kind === "comet" ? "comet" : "bolt", x: tx, z: tz, y: 0, r: u.kind === "comet" ? 90 : 160, color: p.color, life: 0.4, max: 0.4 });
        addParticles(tx, tz, 20, p.color, 14, 240);
      } else if (u.kind === "slam") {
        ultHit(p, cd, p.x, p.z, i === 0 ? u.rx : u.rx * 0.6, u.rz, u.mult * (i === 0 ? 1 : 0.5), true);
        state.ultFx.push({ kind: "ring", x: p.x, z: p.z, y: 0, r: i === 0 ? 340 : 220, color: p.color, life: 0.55, max: 0.55 });
        addParticles(p.x, p.z, 10, p.color, 40, 320);
        state.shake = Math.max(state.shake, 14);
      } else if (u.kind === "timestop") {
        // Time catches up: every frozen enemy takes the hits at once, the last one is the biggest
        ultHit(p, cd, p.x, p.z, 9999, 9999, u.mult * (heavy ? 2.4 : 1), heavy);
        state.ultFx.push({ kind: "ring", x: p.x, z: p.z, y: 0, r: 200 + i * 60, color: p.color, life: 0.5, max: 0.5 });
      }
    }
    if (p.ultTimer <= 0) { p.ultTimer = 0; p.atkKind = 0; p.vy = -60; p.invuln = Math.max(p.invuln, 0.4); }
  }

  function stepSim(dt) {
    if (state.phase !== "playing") return;
    if (state.ultFx && state.ultFx.length) { for (const f of state.ultFx) f.life -= dt; state.ultFx = state.ultFx.filter((f) => f.life > 0); }
    if (state.ultFlash) { state.ultFlash.life -= dt; if (state.ultFlash.life <= 0) state.ultFlash = null; }
    stepCutscene(dt);
    if (state.cutscene.active) return;

    // Smooth Walk-Off -> Fade to Black -> Part B Fade-In Transition
    if (state.transition?.active) {
      const tr = state.transition;
      const st = STAGES[state.stageIdx];
      if (tr.phase === "out") {
        tr.alpha = Math.min(1, tr.alpha + dt / 0.55);
        for (const p of state.players) {
          if (!p.alive) continue;
          p.face = 1; p.vx = 210; p.vz = 0; p.atkKind = 0; p.atkTimer = 0; p.blocking = false;
          p.x += 210 * dt;
          p.walkAnim += dt * 7.5;
        }
        if (tr.alpha >= 1) {
          tr.phase = "hold";
          tr.timer = 0.24;
          state.stagePart = 1;
          state.lockX = null;
          state.camX = 3080;
          state.projs = [];
          state.players.forEach((p, idx) => {
            if (!p.alive) return;
            p.x = 3130 + idx * 42;
            p.z = 420 + (idx % 2 === 0 ? -24 : 24);
            p.y = 0; p.vx = 0; p.vz = 0; p.vy = 0; p.face = 1;
          });
        }
      } else if (tr.phase === "hold") {
        tr.timer -= dt;
        if (tr.timer <= 0) tr.phase = "in";
      } else if (tr.phase === "in") {
        tr.alpha = Math.max(0, tr.alpha - dt / 0.55);
        for (const p of state.players) {
          if (!p.alive) continue;
          p.face = 1; p.vx = 135; p.vz = 0;
          p.x += 135 * dt;
          p.walkAnim += dt * 7.5;
        }
        if (tr.alpha <= 0) {
          tr.active = false;
          tr.phase = "idle";
          for (const p of state.players) { p.vx = 0; p.vz = 0; }
          window.BeaconSfx?.startBgm(st.partBKey || st.key || "rooftop");
          startCutscene(state.stageIdx, "mid", () => {
            state.banner = { text: st.partB || "PART 2", sub: "ADVANCE!", color: st.accent, timer: 2.4 };
            state.goTimer = 3.2;
          });
        }
      }
      return;
    }

    if (state.countdown > 0) {
      state.countdown = Math.max(0, state.countdown - dt);
      state.justPressed.clear();
      return;
    }

    state.stageTimer += dt;
    if (state.banner.timer > 0) state.banner.timer = Math.max(0, state.banner.timer - dt);
    if (state.goTimer > 0) state.goTimer = Math.max(0, state.goTimer - dt);
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 28);
    if (state.hitstop > 0) { state.hitstop -= dt; return; }

    stepPlayers(dt);
    stepEnemies(dt);

    // Score Milestone 1-UP every 12,000 points
    if (state.score >= state.next1UpScore) {
      state.next1UpScore += 12000;
      for (const p of state.players) grantExtraLife(p, "★ 1-UP! (12K SCORE)");
      state.banner = { text: "★ 1-UP! EXTRA LIFE!", sub: `SCORE MILESTONE REACHED · NEXT AT ${state.next1UpScore.toLocaleString()}`, color: "#facc15", timer: 2.2 };
    }

    // Projectiles
    for (let i = state.projs.length - 1; i >= 0; i--) {
      const pr = state.projs[i];
      pr.x += pr.vx * dt;
      if (pr.vz) pr.z = clamp(pr.z + pr.vz * dt, Z_MIN, Z_MAX);
      pr.life -= dt;
      if (pr.fromPlayer) {
        const owner = state.players.find((p) => p.id === pr.fromPlayer);
        for (const e of state.enemies) {
          if (e.dead || pr.hitSet.has(e.eid)) continue;
          if (Math.abs(e.x - pr.x) < pr.r + 28 && Math.abs(e.z - pr.z) < 42) {
            pr.hitSet.add(e.eid);
            hurtEnemy(e, pr.dmg, pr.vx > 0 ? 220 : -220, owner, true);
            if (!pr.pierce) { pr.life = 0; break; }
          }
        }
      } else {
        for (const p of state.players) {
          if (!p.alive || pr.hitSet.has(p.id)) continue;
          if (Math.abs(p.x - pr.x) < pr.r + 22 && Math.abs(p.z - pr.z) < 34 && p.y < 58) {
            pr.hitSet.add(p.id);
            hurtPlayer(p, pr.dmg, pr.vx > 0 ? 190 : -190);
            pr.life = 0; break;
          }
        }
      }
      if (pr.life <= 0) state.projs.splice(i, 1);
    }

    // Pickups physics
    for (let i = state.pickups.length - 1; i >= 0; i--) {
      const pk = state.pickups[i];
      pk.life -= dt;
      if (pk.y > 0 || pk.vy > 0) {
        pk.y += pk.vy * dt; pk.vy -= 900 * dt;
        if (pk.y < 0) { pk.y = 0; pk.vy = 0; }
      }
      if (pk.life <= 0) state.pickups.splice(i, 1);
    }

    // Particles & popups
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy -= 520 * dt;
      if (pt.y < 0) { pt.y = 0; pt.vy *= -0.3; }
      pt.life -= dt;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.popups.length - 1; i >= 0; i--) {
      const po = state.popups[i];
      po.y += 42 * dt; po.life -= dt;
      if (po.life <= 0) state.popups.splice(i, 1);
    }
    for (const pr of state.props) if (pr.flash > 0) pr.flash -= dt;

    // Camera & Wave progression
    const alivePlayers = state.players.filter((p) => p.alive || p.respawnTimer > 0);
    if (alivePlayers.length === 0) {
      state.phase = "gameover";
      awardBeacons(false);
      window.BeaconSfx?.stopBgm();
      window.BeaconSfx?.play("lose");
      renderOverlay();
      return;
    }

    const leadX = Math.max(...state.players.filter((p) => p.alive).map((p) => p.x), state.camX + 200);
    if (state.lockX === null) {
      const targetCam = clamp(leadX - W * 0.38, state.camX, STAGE_LEN - W);
      state.camX += (targetCam - state.camX) * Math.min(1, dt * 6);
    } else {
      state.camX += (state.lockX - state.camX) * Math.min(1, dt * 6);
    }

    const st = STAGES[state.stageIdx];
    if (state.bossRush.active) {
      if (state.countdown <= 0 && state.enemies.length > 0) {
        state.bossRush.elapsedMs += dt * 1000;
      }
      if (state.bossRush.nextTimer > 0) {
        state.bossRush.nextTimer -= dt;
        if (state.bossRush.nextTimer <= 0) {
          state.bossRush.idx++;
          spawnBossRushBoss(state.bossRush.idx);
        }
      } else if (state.waveActive && state.enemies.length === 0) {
        state.waveActive = false;
        if (state.bossRush.idx + 1 < BOSS_RUSH_ROSTER.length) {
          const nextEntry = BOSS_RUSH_ROSTER[state.bossRush.idx + 1];
          state.beaconsEarned += 20;
          state.pickups.push({
            id: state.nextId++,
            kind: "food",
            frameIdx: 0,
            x: W * 0.5,
            z: (Z_MIN + Z_MAX) * 0.5,
            y: 12,
          });
          state.banner = { text: "BOSS DEFEATED!", sub: `NEXT: ${nextEntry.label}`, color: "#fde047", timer: 2.3 };
          window.BeaconSfx?.play("pickup");
          state.bossRush.nextTimer = 2.6;
        } else {
          state.beaconsEarned += 220;
          const res = window.BeaconCosmetics?.recordBossRushClear?.(state.bossRush.elapsedMs);
          state.bossRush.isNewBest = !!res?.isNewBest;
          state.phase = "victory";
          awardBeacons(true);
          window.BeaconSfx?.startBgm("victory");
          window.BeaconSfx?.play("win");
          renderOverlay();
        }
      }
      return;
    }
    // Part A -> Part B: trigger smooth walk-off fade once player reaches the right side of the screen
    if (state.partExitReady && leadX >= state.partExitX) {
      state.partExitReady = false;
      state.goTimer = 0;
      state.transition = { active: true, phase: "out", alpha: 0, timer: 0 };
      window.BeaconSfx?.play("dash");
      return;
    }
    const nextWave = st.waves[state.waveIdx];
    if (!state.waveActive && !state.partExitReady && nextWave && leadX >= nextWave.triggerX) {
      triggerWave(nextWave);
    }
    if (state.waveActive && state.enemies.length === 0) {
      state.waveActive = false;
      state.lockX = null;
      state.waveIdx++;
      if (state.waveIdx >= st.waves.length) {
        // Play Stage Outro In-Engine Cutscene before Stage Clear / Victory!
        const finishStage = () => {
          const bonus = (state.stageIdx + 1) * 10;
          state.beaconsEarned += bonus;
          if (state.stageIdx + 1 < STAGES.length) {
            const loy = window.BeaconCosmetics?.addLoyalty?.(state.save.streetsChar, { xp: 55, countMatch: false });
            if (loy?.leveledUp) {
              state.ctx?.toast?.(`★ ${state.save.streetsChar.toUpperCase()} Loyalty Lv.${loy.level} (${loy.title})!`);
            }
            state.phase = "stage_clear";
            window.BeaconSfx?.startBgm("victory");
            window.BeaconSfx?.play("win");
            renderOverlay();
            if (state.ctx?.isHost) {
              state.ctx.sendApp({ app: "streets", action: "stage-clear", host: state.ctx.host, stageIdx: state.stageIdx, score: state.score, beaconsEarned: state.beaconsEarned });
            }
          } else {
            state.phase = "victory";
            awardBeacons(true);
            window.BeaconSfx?.startBgm("victory");
            window.BeaconSfx?.play("win");
            renderOverlay();
            if (state.ctx?.isHost) {
              state.ctx.sendApp({ app: "streets", action: "victory", host: state.ctx.host, score: state.score, maxCombo: state.maxCombo, beaconsEarned: state.beaconsEarned });
            }
          }
        };
        startCutscene(state.stageIdx, "outro", finishStage);
      } else {
        if (state.waveIdx === 4 && state.stagePart === 0) {
          // Smoothly fade back from Part A boss music to the stage's own music!
          window.BeaconSfx?.startBgm(st.key || "rooftop");
          // Hold camera at end of Part A & prompt player to walk to the right edge for fade transition
          const openPartExit = () => {
            state.partExitReady = true;
            state.lockX = state.camX;
            state.partExitX = state.camX + W - 72;
            state.goTimer = 99;
            state.banner = { text: "AREA CLEAR!", sub: `HEAD RIGHT TO ENTER ${st.partB || "PART 2"} ➔`, color: st.accent, timer: 2.8 };
            window.BeaconSfx?.play("pickup");
          };
          if (STORY_SCENES[state.stageIdx]?.partAOutro && state.ctx?.isHost !== false) {
            startCutscene(state.stageIdx, "partAOutro", openPartExit);
          } else {
            openPartExit();
          }
        } else {
          state.goTimer = 3.2;
          window.BeaconSfx?.play("pickup");
        }
      }
    }
  }

  function awardBeacons(won) {
    if (state.awarded) return;
    state.awarded = true;
    const total = state.beaconsEarned + Math.floor(state.score / 1500) + (won ? 40 : 5);
    state.beaconsEarned = total;
    state.save.beacons += total;
    if (state.score > state.save.bestScore) state.save.bestScore = state.score;
    persistSave(state.save);
    const loyXp = state.bossRush.active ? (won ? 200 : 45) : (won ? 140 : 25);
    const loy = window.BeaconCosmetics?.addLoyalty?.(state.save.streetsChar, {
      xp: loyXp,
      won: !!won,
      s1Clear: !!won,
    });
    const btn = state.box?.querySelector("#streets-beacons");
    if (btn) btn.textContent = `✦ ${state.save.beacons}`;
    if (loy?.leveledUp) {
      state.ctx?.toast?.(`★ ${state.save.streetsChar.toUpperCase()} Loyalty Lv.${loy.level} (${loy.title})!`);
    } else if (won && loy) {
      state.ctx?.toast?.(`👑 Season 1 Clear! +${loyXp} Loyalty XP for ${state.save.streetsChar.toUpperCase()}`);
    }
  }

  // ---- Rendering ----
  function drawSpriteFrame(ctx, img, frame, screenX, groundY, yOff, face, targetH, flash, breathe = 1, baseH = 0, walkPhase = null, tintFilter = "") {
    if (!img || !img.complete || !img.naturalWidth || !frame) return;
    const [sx, sy, sw, sh, anchorX] = frame;
    const refH = baseH > 0 ? baseH : sh;
    const scale = targetH / refH;
    const dw = sw * scale * (2 - breathe);
    const dh = sh * scale * breathe;
    const ax = (anchorX != null ? anchorX : sw * 0.5) * scale * (2 - breathe);

    ctx.save();
    ctx.translate(screenX, groundY - yOff);
    if (face < 0) ctx.scale(-1, 1);
    if (flash) ctx.filter = "brightness(2.8) saturate(0.2)";
    else if (tintFilter) ctx.filter = tintFilter;
    if (walkPhase !== null) {
      const split = 0.64;
      const shUp = Math.round(sh * split);
      const shLo = sh - shUp;
      const dhUp = shUp * scale;
      const dhLo = shLo * scale;
      const swing = Math.sin(walkPhase) * 0.24;
      const lift = 1 - Math.abs(Math.sin(walkPhase)) * 0.08;
      ctx.save();
      ctx.translate(0, -dhLo);
      ctx.transform(1, 0, swing, lift, 0, 0);
      ctx.drawImage(img, sx, sy + shUp, sw, shLo, -ax, 0, dw, dhLo);
      ctx.restore();
      ctx.save();
      ctx.translate(0, -dhLo);
      ctx.rotate(0.05 + Math.sin(walkPhase) * 0.03);
      ctx.drawImage(img, sx, sy, sw, shUp + 1, -ax, -dhUp, dw, dhUp + 1);
      ctx.restore();
    } else {
      ctx.drawImage(img, sx, sy, sw, sh, -ax, -dh, dw, dh);
    }
    ctx.restore();
  }

  function selectHeroSprite(p, now) {
    const cos = window.BeaconCosmetics?.getSprite?.(p.charId, p.costumeId);
    const img = cos?.img || IMGS.heroes[p.charId];
    const rows = cos?.frames || HERO_FRAMES[p.charId] || HERO_FRAMES.renji;
    const baseH = rows?.[0]?.[0]?.[3] || 130;
    let frame;
    if (p.hurtTimer > 0.12 && rows[5] && rows[5].length >= 2) {
      frame = rows[5][p.hurtTimer > 0.28 && rows[5].length >= 3 ? 2 : 1];
    } else if (p.blocking && rows[5] && rows[5].length >= 1) {
      frame = rows[5][0];
    } else if (p.atkKind > 0) {
      const row = rows[clamp(p.atkKind, 1, 3)] || rows[1] || rows[0];
      const prog = clamp(1 - p.atkTimer / Math.max(0.01, p.atkDur), 0, 0.99);
      frame = row[Math.floor(prog * row.length)];
    } else if (p.y > 2 && rows[4] && rows[4].length) {
      // airborne: jump row (frames: crouch, launch, apex, fall, land); pick by vertical speed
      const jr = rows[4], vy = p.vy || 0, n = jr.length;
      frame = jr[clamp(vy > 60 ? Math.min(1, n - 1) : vy > -60 ? Math.min(2, n - 1) : Math.min(3, n - 1), 0, n - 1)];
    } else {
      const r0 = rows[0];
      const idleN = cos?.idleN || 4;
      if (Math.abs(p.vx) > 12 || Math.abs(p.vz) > 12) {
        const wFrames = r0.slice(idleN);
        const seq = wFrames.length === 3 ? [0, 1, 2, 1] : wFrames.map((_, i) => i);
        frame = wFrames[seq[Math.floor(p.walkAnim * 1.15) % seq.length]] || r0[0];
      } else {
        frame = r0[Math.floor(now / 180) % Math.max(1, Math.min(idleN, r0.length))];   // 4-frame idle loop
      }
    }
    return { img, frame, baseH, hover: !!cos?.hover, scale: cos?.scale || 1 };
  }

  function selectEnemyFrame(e, now) {
    const rows = ENEMY_FRAMES[e.type];
    if (!rows) return null;
    if (e.hurtTimer > 0 || e.dead) {
      const r3 = rows[3] || rows[0];
      return r3[r3.length - 1];
    }
    if (e.atkKind > 0) {
      const row = rows[clamp(e.atkKind, 1, 2)] || rows[1];
      const prog = clamp(1 - e.atkTimer / Math.max(0.01, e.atkDur), 0, 0.99);
      return row[Math.floor(prog * row.length)];
    }
    const r0 = rows[0];
    if (Math.abs(e.vx) > 8 || Math.abs(e.vz) > 8) {
      if (rows.fullWalk) { const f = r0[Math.floor(e.walkAnim) % r0.length]; return f; }
      const wFrames = r0.length >= 7 ? r0.slice(1) : (r0.length >= 4 ? r0.slice(Math.max(1, r0.length - 3)) : r0);
      const seq = wFrames.length === 3 ? [0, 1, 2, 1] : wFrames.map((_, i) => i);
      const f = wFrames[seq[Math.floor(e.walkAnim) % seq.length]];
      return f ? [f[0], f[1], f[2], f[3], Math.round(f[2] * 0.5)] : r0[0];
    }
    return r0[0];
  }

  function drawTiledLayer(ctx, img, offsetX, y, drawH, srcYFrac = 0) {
    if (!img || !img.complete || !img.naturalWidth) return;
    const sy = Math.round(img.naturalHeight * srcYFrac);
    const sh = img.naturalHeight - sy;
    const drawW = Math.round(drawH * (img.naturalWidth / sh));
    const startTile = Math.floor(offsetX / drawW);
    const shift = offsetX - startTile * drawW;
    for (let i = 0; -shift + i * drawW < W; i++) {
      const tileIdx = startTile + i;
      const dx = -shift + i * drawW;
      if (Math.abs(tileIdx) % 2 === 1) {
        ctx.save();
        ctx.translate(dx + drawW, y);
        ctx.scale(-1, 1);
        ctx.drawImage(img, 0, sy, img.naturalWidth, sh, 0, 0, drawW + 1, drawH);
        ctx.restore();
      } else {
        ctx.drawImage(img, 0, sy, img.naturalWidth, sh, dx, y, drawW + 1, drawH);
      }
    }
  }

  function drawWeather(ctx, st, now) {
    ctx.save();
    for (const w of state.weather) {
      if (st.weather === "rain") {
        const y = (w.y + now * 0.45 * w.s) % H;
        const x = (w.x - now * 0.08 * w.s + W * 10) % W;
        ctx.strokeStyle = "rgba(125, 211, 252, 0.25)";
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 4, y + 14); ctx.stroke();
      } else if (st.weather === "embers") {
        const y = H - ((w.y + now * 0.06 * w.s) % H);
        const x = (w.x + Math.sin(now * 0.002 + w.p) * 28 + W) % W;
        ctx.fillStyle = "rgba(251, 146, 60, 0.65)";
        ctx.fillRect(x, y, 3 * w.s, 3 * w.s);
      } else if (st.weather === "spores") {
        const y = (w.y + Math.sin(now * 0.0015 + w.p) * 16 + H) % H;
        const x = (w.x + now * 0.02 * w.s) % W;
        ctx.fillStyle = "rgba(34, 211, 238, 0.45)";
        ctx.beginPath(); ctx.arc(x, y, 2.2 * w.s, 0, Math.PI * 2); ctx.fill();
      } else if (st.weather === "searchlight") {
        const sweep = Math.sin(now * 0.0012 + w.p) * 140;
        if (w.s > 1.7) {
          ctx.fillStyle = "rgba(250, 204, 21, 0.045)";
          ctx.beginPath();
          ctx.moveTo(w.x, 0); ctx.lineTo(w.x + sweep - 60, H); ctx.lineTo(w.x + sweep + 60, H);
          ctx.closePath(); ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  function renderCanvas(now) {
    const canvas = state.canvas;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const st = STAGES[state.stageIdx] || STAGES[0];

    ctx.save();
    if (state.cutscene.zoom > 1.004) {
      ctx.translate(W / 2, H / 2);
      ctx.scale(state.cutscene.zoom, state.cutscene.zoom);
      ctx.translate(-state.cutscene.focusX, -state.cutscene.focusY);
    }
    if (state.shake > 0.3) {
      ctx.translate((Math.random() - 0.5) * state.shake * 2, (Math.random() - 0.5) * state.shake * 2);
    }

    // 1. Season 1 Stage Backdrop (Part A -> Part B seamless transition)
    ctx.fillStyle = "#090b14";
    ctx.fillRect(0, 0, W, H);
    const sceneKey = state.stagePart === 1 ? st.sceneB : st.sceneA;
    const sceneImg = sceneKey ? IMGS.bgs[sceneKey] : null;
    if (sceneImg && sceneImg.complete && sceneImg.naturalWidth > 0) {
      // Lock 2.5D stage floor 1:1 to world space so props & footsteps never slide over the ground
      drawTiledLayer(ctx, sceneImg, state.camX, 0, H, 0);
    } else {
      drawTiledLayer(ctx, IMGS.bgs[st.bg], state.camX * 0.28, 0, 290, 0);
      drawTiledLayer(ctx, IMGS.bgs[st.floor], state.camX, 248, 294, 0.36);
      const hGrad = ctx.createLinearGradient(0, 232, 0, 272);
      hGrad.addColorStop(0, "rgba(8,10,20,0)");
      hGrad.addColorStop(0.5, "rgba(8,10,20,0.42)");
      hGrad.addColorStop(1, "rgba(8,10,20,0)");
      ctx.fillStyle = hGrad;
      ctx.fillRect(0, 232, W, 40);
    }
    ctx.fillStyle = (state.stagePart === 1 && st.tintB) ? st.tintB : st.tint;
    ctx.fillRect(0, 0, W, H);

    // 3. Z-Sorted Draw List (Props, Pickups, Players, Enemies)
    const drawables = [];
    for (const pr of state.props) {
      if (pr.broken) continue;
      const sx = pr.x - state.camX;
      if (sx < -120 || sx > W + 120) continue;
      drawables.push({ z: pr.z, draw: () => {
        const boxes = PROP_BOXES[pr.sheet];
        const b = boxes?.[pr.frameIdx];
        const im = IMGS.props[pr.sheet];
        if (!b || !im?.complete || !im.naturalWidth) {
          drawStageProp(ctx, pr, sx, st, now);
          return;
        }
        ctx.fillStyle = "rgba(0,0,0,0.42)";
        ctx.beginPath(); ctx.ellipse(sx, pr.z + 2, 28, 10, 0, 0, Math.PI * 2); ctx.fill();
        const th = b[3] > b[2] * 1.15 ? 86 : 68;
        const tw = th * (b[2] / b[3]);
        ctx.save();
        if (pr.flash > 0) ctx.filter = "brightness(2.5)";
        ctx.drawImage(im, b[0], b[1], b[2], b[3], sx - tw / 2, pr.z - th + 6, tw, th);
        ctx.restore();
      }});
    }

    for (const pk of state.pickups) {
      const sx = pk.x - state.camX;
      if (sx < -60 || sx > W + 60) continue;
      drawables.push({ z: pk.z, draw: () => {
        const b = PROP_BOXES.pickups[pk.frameIdx];
        const bob = Math.sin(now * 0.008 + pk.id) * 4;
        ctx.fillStyle = "rgba(0,0,0,0.35)";
        ctx.beginPath(); ctx.ellipse(sx, pk.z + 2, 16, 6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.save();
        if (pk.kind === "extra_life") {
          const cy = pk.z - 22 - pk.y + bob;
          const pulse = 1 + Math.sin(now * 0.012) * 0.1;
          ctx.translate(sx, cy);
          ctx.scale(pulse, pulse);
          ctx.shadowColor = "#facc15"; ctx.shadowBlur = 16;
          ctx.fillStyle = "#f59e0b";
          ctx.beginPath(); ctx.arc(0, 0, 17, 0, Math.PI * 2); ctx.fill();
          ctx.lineWidth = 2.5; ctx.strokeStyle = "#fef08a";
          ctx.stroke();
          ctx.fillStyle = "#111827";
          ctx.font = "900 11px system-ui, sans-serif";
          ctx.textAlign = "center"; ctx.textBaseline = "middle";
          ctx.fillText("1UP", 0, 1);
          ctx.font = "900 10px system-ui, sans-serif";
          ctx.fillStyle = "#fef08a";
          ctx.fillText("★", 0, -22);
        } else {
          ctx.shadowColor = "#38bdf8"; ctx.shadowBlur = 10;
          if (b && PICKUP_IMG.complete) {
            ctx.drawImage(PICKUP_IMG, b[0] + 10, b[1] + 10, b[2] - 20, b[3] - 20, sx - 20, pk.z - 40 - pk.y + bob, 40, 40);
          }
        }
        ctx.restore();
      }});
    }

    for (const e of state.enemies) {
      const sx = e.x - state.camX;
      if (sx < -180 || sx > W + 180) continue;
      drawables.push({ z: e.z, draw: () => {
        if (e.dead && Math.floor(now / 50) % 2 === 0) return;
        const th = Math.round(118 * e.scale);
        ctx.fillStyle = "rgba(0,0,0,0.42)";
        ctx.beginPath(); ctx.ellipse(sx, e.z + 2, e.boss ? 42 : 24, e.boss ? 12 : 8, 0, 0, Math.PI * 2); ctx.fill();
        const def = ENEMY_TYPES[e.type];
        if (e.boss && !e.dead) {
          // Boss aura in the boss's own colour, pulsing faster once enraged
          const ar = th * 0.62 + Math.sin(now / (e.enraged ? 110 : 260)) * 5;
          const gr = ctx.createRadialGradient(sx, e.z - th * 0.5 - e.y, 6, sx, e.z - th * 0.5 - e.y, ar);
          gr.addColorStop(0, (e.color || "#ef4444") + (e.enraged ? "66" : "40")); gr.addColorStop(1, (e.color || "#ef4444") + "00");
          ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(sx, e.z - th * 0.5 - e.y, ar, 0, Math.PI * 2); ctx.fill();
        }
        if (def?.heroSprite) {
          // Story rival / boss backed by a full 6-row Nano Banana 3 hero sprite sheet (Ignis, Chrono, Voss)
          const cos = window.BeaconCosmetics?.getSprite?.(def.heroSprite, "default");
          const hImg = cos?.img || IMGS.heroes[def.heroSprite];
          const hRows = cos?.frames || HERO_FRAMES[def.heroSprite] || HERO_FRAMES.renji;
          const hBaseH = hRows?.[0]?.[0]?.[3] || 130;
          let hFrame = hRows[0][0];
          if ((e.hurtTimer > 0 || e.dead) && hRows[5]?.length >= 2) {
            hFrame = hRows[5][e.dead && hRows[5].length >= 3 ? hRows[5].length - 1 : 1];
          } else if (e.atkKind > 0) {
            const aRow = hRows[clamp(e.atkKind === 2 ? 3 : 2, 1, 3)] || hRows[1] || hRows[0];
            const prog = clamp(1 - e.atkTimer / Math.max(0.01, e.atkDur), 0, 0.99);
            hFrame = aRow[Math.floor(prog * aRow.length)];
          } else {
            const r0 = hRows[0];
            const idleN = cos?.idleN || 4;
            if (Math.abs(e.vx) > 8 || Math.abs(e.vz) > 8) {
              const wF = r0.slice(idleN);
              const seq = wF.length === 3 ? [0, 1, 2, 1] : wF.map((_, idx) => idx);
              hFrame = wF[seq[Math.floor(e.walkAnim) % seq.length]] || r0[0];
            } else {
              hFrame = r0[Math.floor(now / 180) % Math.max(1, Math.min(idleN, r0.length))];
            }
          }
          // Glowing boss ring so rival bosses stand out clearly even in mirror matches
          ctx.save();
          ctx.strokeStyle = e.color || "#ef4444"; ctx.lineWidth = 3; ctx.globalAlpha = 0.78;
          ctx.beginPath(); ctx.ellipse(sx, e.z + 2, 38, 12, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.restore();
          const hoverLift = cos?.hover ? 12 + Math.sin(now / 260) * 5 : 0;
          drawSpriteFrame(ctx, hImg, hFrame, sx, e.z + 4, e.y + hoverLift, e.face, Math.round(134 * (cos?.scale || 1)), e.flash > 0, 1, hBaseH, null, "");
        } else {
          const tf = def?.tintFilter || "";
          const eBaseH = ENEMY_FRAMES[e.type]?.[0]?.[0]?.[3] || 0;
          drawSpriteFrame(ctx, IMGS.enemies[e.type], selectEnemyFrame(e, now), sx, e.z + 4, e.y, e.face, th, e.flash > 0, 1, eBaseH, null, tf);
        }
        if (!e.boss && !e.dead && e.hp < e.maxHp) {
          const bw = 46;
          ctx.fillStyle = "rgba(0,0,0,0.7)";
          ctx.fillRect(sx - bw / 2, e.z - th - e.y - 10, bw, 5);
          ctx.fillStyle = "#ef4444";
          ctx.fillRect(sx - bw / 2 + 1, e.z - th - e.y - 9, (bw - 2) * (e.hp / e.maxHp), 3);
        }
        // Boss wind-up telegraph ("!") so players can read swings & trigger Perfect Dodge / Parry
        if (e.boss && !e.dead && e.atkTimer > e.atkDur * 0.52 && !e.atkDidHit) {
          const pulse = 1 + Math.sin(now * 0.03) * 0.16;
          ctx.save();
          ctx.translate(sx, e.z - th - e.y - 22);
          ctx.scale(pulse, pulse);
          ctx.font = "900 24px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.strokeStyle = "#000"; ctx.lineWidth = 4;
          ctx.fillStyle = Math.floor(now / 65) % 2 === 0 ? "#fde047" : "#ef4444";
          ctx.strokeText("!", 0, 0); ctx.fillText("!", 0, 0);
          ctx.restore();
        }
      }});
    }

    for (const p of state.players) {
      if (!p.alive) continue;
      const sx = p.x - state.camX;
      drawables.push({ z: p.z, draw: () => {
        if (p.invuln > 0 && Math.floor(now / 65) % 2 === 0) return;
        ctx.fillStyle = "rgba(0,0,0,0.45)";
        ctx.beginPath(); ctx.ellipse(sx, p.z + 2, 26, 9, 0, 0, Math.PI * 2); ctx.fill();
        if (p.weaponTimer > 0) {
          ctx.strokeStyle = "#facc15"; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.ellipse(sx, p.z + 2, 30, 11, 0, 0, Math.PI * 2); ctx.stroke();
        }
        const hs = selectHeroSprite(p, now);
        // Dodge phase-dash cyan ghost afterimages
        if (p.afterimages?.length) {
          for (const g of p.afterimages) {
            ctx.save();
            ctx.globalAlpha = Math.max(0, g.alpha * 0.65);
            drawSpriteFrame(ctx, hs.img, hs.frame, g.x - state.camX, g.z + 4, g.y, g.face, Math.round(126 * (hs.scale || 1)), false, 1, hs.baseH, null, "hue-rotate(180deg) brightness(1.6) saturate(1.8)");
            ctx.restore();
          }
        }
        const isWalking = p.atkKind === 0 && (Math.abs(p.vx) > 12 || Math.abs(p.vz) > 12) && p.y <= 0;
        const isIdle = p.atkKind === 0 && !isWalking && p.y <= 0;
        const br = 1;
        const walkPhase = null;   // real walk frames now; no hip-split swing
        const walkBob = hs.hover ? 14 + Math.sin(now / 260) * 5 : (isWalking ? Math.abs(Math.sin(p.walkAnim * 1.35)) * 3 : 0);
        drawSpriteFrame(ctx, hs.img, hs.frame, sx, p.z + 4, p.y + walkBob, p.face, Math.round(126 * (hs.scale || 1)), p.hurtTimer > 0.15, br, hs.baseH, walkPhase);
        // Guard / Perfect Parry energy barrier arc
        if (p.blocking) {
          ctx.save();
          const isParry = p.parryWindow > 0;
          ctx.strokeStyle = isParry ? "#fde047" : "#38bdf8";
          ctx.fillStyle = isParry ? "rgba(250, 204, 21, 0.24)" : "rgba(56, 189, 248, 0.18)";
          ctx.lineWidth = isParry ? 4 : 2.5;
          ctx.beginPath();
          const arcX = sx + p.face * 22;
          const arcY = p.z - 54 - p.y;
          ctx.arc(arcX, arcY, 34, p.face > 0 ? -Math.PI * 0.45 : Math.PI * 0.55, p.face > 0 ? Math.PI * 0.45 : Math.PI * 1.45);
          ctx.stroke();
          ctx.fill();
          ctx.restore();
        }
        // Player indicator tag
        ctx.font = "bold 11px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(0,0,0,0.65)";
        ctx.fillText(p.name, sx + 1, p.z - 130 - p.y + 1);
        ctx.fillStyle = p.color;
        ctx.fillText(p.name, sx, p.z - 130 - p.y);
        if (p.id === state.ctx?.me) {
          // White ring under your hero and a YOU marker over the name
          ctx.save();
          ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2.5; ctx.globalAlpha = 0.9;
          ctx.beginPath(); ctx.ellipse(sx, p.z + 2, 34, 10, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = "#ffffff"; ctx.fillText("▼ YOU", sx, p.z - 146 - p.y);
          ctx.restore();
        }
      }});
    }

    // Cutscene Live NPC Actors on stage (Z-sorted with players & props)
    for (const a of state.cutscene.actors) {
      const sx = a.x - state.camX;
      drawables.push({ z: a.z, draw: () => {
        const cos = window.BeaconCosmetics?.getSprite?.(a.charId);
        if (!cos || !cos.img?.complete || !cos.img.naturalWidth || !cos.frames?.[0]?.length) return;
        const rows = cos.frames;
        const idleN = cos.idleN || 4;
        const frame = (a.y > 6 && rows[4]?.length >= 4)
          ? rows[4][3]
          : rows[0][Math.floor(now / 170) % Math.max(1, Math.min(idleN, rows[0].length))];
        const baseH = rows[0][0][3] || 124;
        const hoverLift = cos.hover ? 8 + Math.sin(now / 260) * 4 : 0;
        ctx.fillStyle = "rgba(0,0,0,0.42)";
        const shScale = Math.max(0.4, 1 - a.y / 320);
        ctx.beginPath(); ctx.ellipse(sx, a.z + 4, 28 * shScale, 9 * shScale, 0, 0, Math.PI * 2); ctx.fill();
        drawSpriteFrame(ctx, cos.img, frame, sx, a.z + 4, a.y + hoverLift, a.face, Math.round(126 * (cos.scale || 1)), false, 1, baseH, null);
      }});
    }

    drawables.sort((a, b) => a.z - b.z);
    for (const d of drawables) d.draw();

    // 4. Projectiles & Particles
    for (const pr of state.projs) {
      const sx = pr.x - state.camX;
      const drawn = pr.charId && window.BeaconCosmetics?.drawProjectile?.(ctx, pr.charId, sx, pr.z - pr.y, (pr.vx || 1) >= 0 ? 1 : -1, Math.max(58, (pr.r || 34) * 2.1), now);
      if (!drawn) {
        ctx.save();
        ctx.shadowColor = pr.color; ctx.shadowBlur = 16;
        ctx.fillStyle = pr.color;
        ctx.beginPath(); ctx.ellipse(sx, pr.z - pr.y, pr.r * 1.1, pr.r * 0.55, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath(); ctx.ellipse(sx, pr.z - pr.y, pr.r * 0.5, pr.r * 0.25, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    }

    // Ultimate effects
    if (state.ultFlash) {
      ctx.save();
      ctx.globalAlpha = 0.16 * clamp(state.ultFlash.life / state.ultFlash.max, 0, 1);
      ctx.fillStyle = state.ultFlash.color; ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    for (const f of state.ultFx || []) {
      const sx = f.x - state.camX;
      const prog = 1 - clamp(f.life / f.max, 0, 1);
      ctx.save();
      ctx.globalAlpha = 1 - prog;
      ctx.strokeStyle = f.color; ctx.fillStyle = f.color; ctx.shadowColor = f.color; ctx.shadowBlur = 18;
      if (f.kind === "ring") {
        ctx.lineWidth = 6 * (1 - prog) + 1;
        ctx.beginPath(); ctx.ellipse(sx, f.z - f.y, f.r * prog, f.r * prog * 0.4, 0, 0, Math.PI * 2); ctx.stroke();
      } else if (f.kind === "slash") {
        ctx.lineWidth = 7 * (1 - prog) + 1;
        ctx.beginPath(); ctx.moveTo(sx - f.r * 0.5, f.z - f.y - f.r * 0.45); ctx.lineTo(sx + f.r * 0.5, f.z - f.y + f.r * 0.45); ctx.stroke();
        ctx.strokeStyle = "#fff"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(sx - f.r * 0.5, f.z - f.y - f.r * 0.45); ctx.lineTo(sx + f.r * 0.5, f.z - f.y + f.r * 0.45); ctx.stroke();
      } else if (f.kind === "bolt") {
        ctx.lineWidth = 5; ctx.strokeStyle = "#e0f2fe";
        ctx.beginPath(); let bx = sx, by = f.z - f.r * 2.2; ctx.moveTo(bx, by);
        for (let k = 1; k <= 7; k++) { bx = sx + ((k * 37 + Math.floor(f.x)) % 31) - 15; by = f.z - f.r * 2.2 + (f.r * 2.2 / 7) * k; ctx.lineTo(bx, by); }
        ctx.stroke();
        ctx.fillStyle = f.color; ctx.globalAlpha = (1 - prog) * 0.5;
        ctx.beginPath(); ctx.ellipse(sx, f.z, 60 * (0.4 + prog), 22 * (0.4 + prog), 0, 0, Math.PI * 2); ctx.fill();
      } else if (f.kind === "comet") {
        const fall = Math.min(1, prog * 2);
        const cy = f.z - 260 * (1 - fall), cx = sx - 120 * (1 - fall);
        ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(cx - 90 * (1 - fall) - 20, cy - 90 * (1 - fall) - 20); ctx.lineTo(cx, cy); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, 16, 0, Math.PI * 2); ctx.fillStyle = "#fff"; ctx.fill();
        if (prog > 0.5) { ctx.globalAlpha = (1 - prog) * 1.6; ctx.fillStyle = f.color; ctx.beginPath(); ctx.ellipse(sx, f.z, f.r * (prog - 0.4), f.r * (prog - 0.4) * 0.4, 0, 0, Math.PI * 2); ctx.fill(); }
      }
      ctx.restore();
    }

    for (const pt of state.particles) {
      const sx = pt.x - state.camX;
      if (pt.isImpactSprite && window.BeaconCosmetics?.drawVfxImpact) {
        const prog = 1 - clamp(pt.life / pt.maxLife, 0, 1);
        window.BeaconCosmetics.drawVfxImpact(ctx, sx, pt.z - pt.y, pt.size, prog);
      } else if (pt.vfxShape && pt.vfxShape !== "spark" && window.BeaconCosmetics?.drawVfxParticle) {
        window.BeaconCosmetics.drawVfxParticle(ctx, { ...pt, x: sx, y: pt.z - pt.y });
      } else {
        ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
        ctx.fillStyle = pt.color;
        ctx.fillRect(sx - pt.size / 2, pt.z - pt.y - pt.size / 2, pt.size, pt.size);
      }
    }
    ctx.globalAlpha = 1;

    // 5. Weather overlay
    drawWeather(ctx, st, now);

    // 6. Floating damage popups
    for (const po of state.popups) {
      const sx = po.x - state.camX;
      ctx.globalAlpha = clamp(po.life / po.maxLife, 0, 1);
      ctx.font = po.big ? "900 18px system-ui, sans-serif" : "bold 14px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#000";
      ctx.fillText(po.text, sx + 1.5, po.z - po.y + 1.5);
      ctx.fillStyle = po.color;
      ctx.fillText(po.text, sx, po.z - po.y);
    }
    ctx.globalAlpha = 1;

    // 7. Arcade HUD (screen-space, un-zoomed)
    ctx.restore();
    if (!state.cutscene.active && state.cutscene.letterbox < 4) {
      drawHud(ctx, st, now);
    }
    if (state.cutscene.active || state.cutscene.letterbox > 0.5) {
      drawCutsceneOverlay(ctx, now);
    }
    // Pre-stage countdown (3 · 2 · 1 · GO!) after intro cutscene finishes
    if (state.phase === "playing" && state.countdown > 0 && !state.cutscene.active && !state.transition?.active) {
      const cd = state.countdown > 2.4 ? "3" : state.countdown > 1.4 ? "2" : state.countdown > 0.4 ? "1" : "GO!";
      const isNum = cd !== "GO!";
      ctx.save();
      ctx.fillStyle = "rgba(6, 10, 22, 0.42)";
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = "center";
      ctx.font = "900 18px system-ui, sans-serif";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#05070e";
      const sub = `${st.icon} ${st.name.toUpperCase()}`;
      ctx.strokeText(sub, W / 2, H / 2 - 58);
      ctx.fillStyle = st.accent || "#38bdf8";
      ctx.fillText(sub, W / 2, H / 2 - 58);
      ctx.font = `900 ${isNum ? 92 : 76}px system-ui, sans-serif`;
      ctx.lineWidth = 10;
      ctx.strokeText(cd, W / 2, H / 2 + 28);
      ctx.fillStyle = isNum ? "#ffffff" : "#facc15";
      ctx.fillText(cd, W / 2, H / 2 + 28);
      ctx.restore();
    }
    // 8. Smooth Cinema Fade Overlay (Part A -> Part B area transitions)
    if (state.transition?.alpha > 0.005) {
      const a = clamp(state.transition.alpha, 0, 1);
      ctx.save();
      ctx.fillStyle = `rgba(4, 6, 14, ${a})`;
      ctx.fillRect(0, 0, W, H);
      if (a > 0.55) {
        ctx.globalAlpha = clamp((a - 0.55) / 0.45, 0, 1);
        ctx.textAlign = "center";
        ctx.font = "900 13px system-ui, sans-serif";
        ctx.fillStyle = st.accent || "#38bdf8";
        ctx.fillText("ENTERING NEXT SECTOR", W / 2, H / 2 - 14);
        ctx.font = "italic 900 26px system-ui, sans-serif";
        ctx.fillStyle = "#ffffff";
        ctx.fillText(st.partB || st.name, W / 2, H / 2 + 18);
      }
      ctx.restore();
    }
  }

  function drawStageProp(ctx, pr, sx, st, now) {
    const z = pr.z;
    const kind = pr.frameIdx % 3;
    const ch = state.stageIdx;
    const pulse = 0.65 + 0.35 * Math.sin(now * 0.006 + pr.id);

    // Ground shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.beginPath();
    ctx.ellipse(sx, z + 2, kind === 1 ? 22 : 28, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    if (pr.flash > 0) ctx.filter = "brightness(2.6) saturate(0.2)";

    const outline = (x, y, w, h, fill, stroke = "#090c14") => {
      ctx.fillStyle = fill; ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h);
    };

    if (ch === 0) {
      // Chapter 1: Cinder-Ward Streets & Sector 4 Tunnel — Archon Supply Case / Cyber Street Bin / Relay Terminal
      if (kind === 0) {
        // Armored Archon Supply Case (matte navy + cyan lock + hazard corner)
        outline(sx - 26, z - 44, 52, 42, "#1c2438");
        outline(sx - 26, z - 44, 52, 11, "#27334d");
        ctx.fillStyle = "#0e1422"; ctx.fillRect(sx - 20, z - 28, 40, 18);
        ctx.fillStyle = "#f59e0b"; ctx.fillRect(sx - 24, z - 8, 12, 4); ctx.fillRect(sx + 12, z - 8, 12, 4);
        ctx.fillStyle = `rgba(56, 189, 248, ${pulse})`; ctx.fillRect(sx - 8, z - 22, 16, 5);
      } else if (kind === 1) {
        // Neo-Kurokawa Steel Street Barrel / Hazard Drum
        outline(sx - 18, z - 52, 36, 50, "#242a38");
        ctx.fillStyle = "#333c4f"; ctx.fillRect(sx - 16, z - 50, 10, 46);
        ctx.fillStyle = "#111622"; ctx.fillRect(sx - 18, z - 36, 36, 4); ctx.fillRect(sx - 18, z - 18, 36, 4);
        ctx.fillStyle = state.stagePart === 1 ? "#f59e0b" : "#38bdf8";
        ctx.fillRect(sx - 14, z - 31, 28, 10);
        ctx.fillStyle = "#090c14"; ctx.fillRect(sx - 8, z - 29, 16, 6);
        ctx.fillStyle = `rgba(56, 189, 248, ${pulse})`; ctx.fillRect(sx - 5, z - 27, 10, 2);
      } else {
        // Street Relay Kiosk / Conduit Box
        outline(sx - 22, z - 60, 44, 58, "#1b2234");
        outline(sx - 18, z - 54, 36, 22, "#091526");
        ctx.fillStyle = `rgba(56, 189, 248, ${0.5 + 0.4 * pulse})`;
        ctx.fillRect(sx - 14, z - 50, 24, 4); ctx.fillRect(sx - 14, z - 43, 16, 3);
        ctx.fillStyle = "#f97316"; ctx.fillRect(sx + 10, z - 38, 4, 4);
        ctx.fillStyle = "#0f1524"; ctx.fillRect(sx - 16, z - 26, 32, 18);
        ctx.fillStyle = "#2d3a54"; ctx.fillRect(sx - 14, z - 23, 28, 3); ctx.fillRect(sx - 14, z - 17, 28, 3);
      }
    } else if (ch === 1) {
      // Chapter 2: Dockyard & Cinder Foundry — Cargo Chest / Slag Canister / Hazard Locker
      if (kind === 0) {
        // Rusted Archon Cargo Chest
        outline(sx - 28, z - 46, 56, 44, "#3b2c26");
        outline(sx - 28, z - 46, 56, 10, "#523b31");
        ctx.fillStyle = "#f59e0b"; ctx.fillRect(sx - 26, z - 36, 52, 4);
        ctx.fillStyle = "#1c1614"; ctx.fillRect(sx - 20, z - 26, 40, 16);
        ctx.fillStyle = `rgba(249, 115, 22, ${pulse})`; ctx.fillRect(sx - 6, z - 20, 12, 4);
      } else if (kind === 1) {
        // Pressurized Molten Slag Canister
        outline(sx - 18, z - 56, 36, 54, "#2c2828");
        ctx.fillStyle = "#453a36"; ctx.fillRect(sx - 16, z - 54, 9, 50);
        outline(sx - 8, z - 42, 16, 26, "#160a06");
        ctx.fillStyle = `rgba(249, 115, 22, ${0.7 + 0.3 * pulse})`; ctx.fillRect(sx - 6, z - 40, 12, 22);
        ctx.fillStyle = "#fde047"; ctx.fillRect(sx - 3, z - 36, 6, 14);
      } else {
        // Foundry Hazard Tool Locker
        outline(sx - 24, z - 54, 48, 52, "#292c34");
        ctx.fillStyle = "#f59e0b";
        for (let i = 0; i < 4; i++) ctx.fillRect(sx - 22 + i * 12, z - 52, 6, 6);
        ctx.fillStyle = "#151820"; ctx.fillRect(sx - 18, z - 40, 36, 32);
        ctx.fillStyle = "#fb923c"; ctx.fillRect(sx - 12, z - 32, 24, 3); ctx.fillRect(sx - 12, z - 22, 18, 3);
      }
    } else {
      // Chapters 3 & 4: Monorail, Time Scar, Vault & The Loom — Phase-Weave Pylon / Server Cube / Tactical Case
      const glow = ch === 2 ? `rgba(52, 211, 153, ${pulse})` : `rgba(192, 132, 252, ${pulse})`;
      const accent = ch === 2 ? "#34d399" : "#c084fc";
      if (kind === 0) {
        // Phase-Weave Relay Pod
        outline(sx - 18, z - 60, 36, 58, "#161828");
        outline(sx - 12, z - 52, 24, 36, "#090b16");
        ctx.fillStyle = glow; ctx.fillRect(sx - 6, z - 48, 12, 28);
        ctx.fillStyle = "#ffffff"; ctx.fillRect(sx - 2, z - 44, 4, 20);
        ctx.fillStyle = accent; ctx.fillRect(sx - 20, z - 12, 40, 4);
      } else if (kind === 1) {
        // Encrypted Server Cube
        outline(sx - 24, z - 48, 48, 46, "#181d30");
        ctx.fillStyle = "#0b0e1a"; ctx.fillRect(sx - 18, z - 42, 36, 34);
        ctx.fillStyle = glow;
        ctx.fillRect(sx - 14, z - 36, 28, 4);
        ctx.fillRect(sx - 14, z - 27, 20, 4);
        ctx.fillRect(sx - 14, z - 18, 24, 4);
      } else {
        // Syndicate Tactical Munitions Case
        outline(sx - 26, z - 40, 52, 38, "#1e2030");
        outline(sx - 26, z - 40, 52, 9, "#2d3048");
        ctx.fillStyle = accent; ctx.fillRect(sx - 20, z - 24, 40, 4);
        ctx.fillStyle = "#fde047"; ctx.fillRect(sx - 6, z - 26, 12, 8);
      }
    }
    ctx.restore();
  }

  function drawCutsceneOverlay(ctx, now) {
    const cs = state.cutscene;
    const bar = Math.round(cs.letterbox);
    if (bar > 0) {
      ctx.fillStyle = "#05070e";
      ctx.fillRect(0, 0, W, bar);
      ctx.fillRect(0, H - bar, W, bar);
      ctx.fillStyle = "rgba(253, 224, 71, 0.55)";
      ctx.fillRect(0, bar - 2, W, 2);
      ctx.fillRect(0, H - bar, W, 2);
    }
    if (!cs.active) return;
    const line = cs.lines[cs.idx];
    if (!line) return;

    const bx = 46, bw = W - 92, bh = 114, by = H - bh - 18;
    const col = line.color || "#fde047";

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(bx + 14, by); ctx.lineTo(bx + bw, by);
    ctx.lineTo(bx + bw, by + bh - 14); ctx.lineTo(bx + bw - 14, by + bh);
    ctx.lineTo(bx, by + bh); ctx.lineTo(bx, by + 14);
    ctx.closePath();
    ctx.fillStyle = "rgba(8, 11, 22, 0.94)";
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    const px = bx + 14, py = by + 13, ps = 88;
    ctx.fillStyle = "#0e1426";
    ctx.fillRect(px, py, ps, ps);
    const pim = line.portrait && line.portrait !== "lantern" ? IMGS.portraits[line.portrait] : null;
    if (pim && pim.complete && pim.naturalWidth) {
      ctx.drawImage(pim, px, py, ps, ps);
    } else {
      ctx.fillStyle = "rgba(56, 189, 248, 0.16)";
      ctx.fillRect(px, py, ps, ps);
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px + ps / 2, py + 14);
      ctx.lineTo(px + ps - 18, py + ps / 2);
      ctx.lineTo(px + ps / 2, py + ps - 14);
      ctx.lineTo(px + 18, py + ps / 2);
      ctx.closePath();
      ctx.stroke();
      ctx.font = "900 11px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#7dd3fc";
      ctx.fillText("LANTERN", px + ps / 2, py + ps / 2 + 4);
    }
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.strokeRect(px, py, ps, ps);

    const tx = px + ps + 18;
    ctx.textAlign = "left";
    ctx.font = "italic 900 16px system-ui, sans-serif";
    ctx.fillStyle = col;
    ctx.fillText(line.speaker, tx, by + 30);

    const shown = line.text.slice(0, Math.floor(cs.typed));
    ctx.font = "600 15px system-ui, sans-serif";
    ctx.fillStyle = "#f1f5f9";
    const maxW = bx + bw - tx - 22;
    const words = shown.split(" ");
    let row = "", ry = by + 56;
    for (const w of words) {
      const test = row ? `${row} ${w}` : w;
      if (ctx.measureText(test).width > maxW && row) {
        ctx.fillText(row, tx, ry);
        row = w;
        ry += 22;
      } else {
        row = test;
      }
    }
    if (row) ctx.fillText(row, tx, ry);

    ctx.textAlign = "right";
    ctx.font = "800 11px system-ui, sans-serif";
    const pulse = Math.floor(now / 360) % 2 === 0;
    ctx.fillStyle = pulse ? "#fde047" : "#94a3b8";
    const promptTxt = state.ctx?.isHost === false
      ? `SCENE ${cs.idx + 1}/${cs.lines.length}`
      : `[SPACE / CLICK] NEXT ▸   [ESC] SKIP   (${cs.idx + 1}/${cs.lines.length})`;
    ctx.fillText(promptTxt, bx + bw - 16, by + bh - 10);
    ctx.restore();
  }

  function drawHud(ctx, st, now) {
    // Player HUD cards (top-left), drawn on the kit's player bar art; plain boxes if the art has not loaded
    state.players.forEach((p, idx) => {
      const x = 14 + idx * 215;
      const y = 10;
      const sc = 205 / 439;                    // kit art is 439 x 107
      const port = IMGS.portraits[p.charId];
      const hpF = clamp(p.hp / p.maxHp, 0, 1), spF = clamp(p.sp / p.maxSp, 0, 1);
      if (kitReady("hud_player_empty")) {
        const k = KIT.hud_player_empty;
        ctx.drawImage(k, x, y, 439 * sc, 107 * sc);
        if (port?.complete) ctx.drawImage(port, x + 23 * sc, y + 27 * sc, 60 * sc, 58 * sc);
        // HP track (kit coords x 110..417, y 29..50) and energy track (x 110..281, y 68..77)
        ctx.fillStyle = p.hp / p.maxHp < 0.28 ? "#ef4444" : "#22d3ee";
        ctx.fillRect(x + 110 * sc, y + 29 * sc, 307 * sc * hpF, 21 * sc);
        ctx.fillStyle = p.sp >= 35 ? "#7dd3fc" : "#64748b";
        ctx.fillRect(x + 110 * sc, y + 68 * sc, 171 * sc * spF, 9 * sc);
        ctx.fillStyle = (p.ult || 0) >= 100 ? "#fde047" : "#a16207";
        ctx.fillRect(x + 110 * sc, y + 82 * sc, 171 * sc * clamp((p.ult || 0) / 100, 0, 1), 5 * sc);
      } else {
        ctx.fillStyle = "rgba(8, 12, 24, 0.78)"; ctx.fillRect(x, y, 204, 56);
        ctx.strokeStyle = p.color; ctx.lineWidth = 2; ctx.strokeRect(x, y, 204, 56);
        if (port?.complete) ctx.drawImage(port, x + 4, y + 4, 48, 48);
        ctx.fillStyle = p.hp / p.maxHp < 0.28 ? "#ef4444" : "#22c55e"; ctx.fillRect(x + 58, y + 22, 138 * hpF, 12);
        ctx.fillStyle = p.sp >= 35 ? "#38bdf8" : "#64748b"; ctx.fillRect(x + 58, y + 38, 138 * spF, 8);
        ctx.fillStyle = (p.ult || 0) >= 100 ? "#fde047" : "#a16207"; ctx.fillRect(x + 58, y + 48, 138 * clamp((p.ult || 0) / 100, 0, 1), 4);
      }
      ctx.font = "bold 12px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillStyle = "#fff"; ctx.strokeStyle = "rgba(0,0,0,0.85)"; ctx.lineWidth = 3;
      const label = `${p.name}  x${Math.max(0, p.lives)}${(p.ult || 0) >= 100 ? "  ★ ULT READY" : ""}`;
      ctx.strokeText(label, x + 8, y + 70); ctx.fillText(label, x + 8, y + 70);

      // Combo badge
      if (p.comboCount >= 2) {
        ctx.font = "900 18px system-ui, sans-serif";
        ctx.fillStyle = "#facc15";
        ctx.fillText(`${p.comboCount} HIT!`, x + 6, y + 92);
      }
    });

    // Top-right Score & Stage Progress, on the kit's header bar
    if (kitReady("header")) ctx.drawImage(KIT.header, W - 236, 8, 224, 52);
    else {
      ctx.fillStyle = "rgba(8, 12, 24, 0.78)"; ctx.fillRect(W - 216, 12, 202, 50);
      ctx.strokeStyle = st.accent; ctx.lineWidth = 2; ctx.strokeRect(W - 216, 12, 202, 50);
    }
    ctx.textAlign = "right";
    ctx.strokeStyle = "rgba(0,0,0,0.85)"; ctx.lineWidth = 3;
    ctx.font = "bold 10px system-ui, sans-serif";
    const stl = state.bossRush.active
      ? `🔥 BOSS RUSH  (${state.bossRush.idx + 1}/${BOSS_RUSH_ROSTER.length})`
      : `${st.icon} ${st.short.toUpperCase()}  (${state.stageIdx + 1}/${STAGES.length})`;
    ctx.fillStyle = state.bossRush.active ? "#fb7185" : st.accent; ctx.strokeText(stl, W - 40, 29); ctx.fillText(stl, W - 40, 29);
    ctx.font = "900 15px system-ui, sans-serif";
    const scl = state.bossRush.active
      ? `⏱ ${formatRushTime(state.bossRush.elapsedMs)}`
      : `SCORE ${String(state.score).padStart(6, "0")}`;
    ctx.fillStyle = "#fff"; ctx.strokeText(scl, W - 40, 47); ctx.fillText(scl, W - 40, 47);

    // Classic flashing "GO ->" arrow (kit art, text if it has not loaded)
    if (state.goTimer > 0 && Math.floor(now / 220) % 2 === 0) {
      ctx.save();
      if (kitReady("go_arrow")) ctx.drawImage(KIT.go_arrow, W - 118, 66, 96, 74);
      else {
        ctx.fillStyle = "#facc15"; ctx.strokeStyle = "#000"; ctx.lineWidth = 4;
        ctx.font = "900 32px system-ui, sans-serif"; ctx.textAlign = "right";
        ctx.strokeText("GO ➔", W - 28, 118); ctx.fillText("GO ➔", W - 28, 118);
      }
      ctx.restore();
    }

    // Active Boss HP Bar (bottom center), on the kit's skull bar
    const boss = state.enemies.find((e) => e.boss && !e.dead);
    if (boss) {
      const bf = clamp(boss.hp / boss.maxHp, 0, 1);
      if (kitReady("hud_boss_empty")) {
        const bw = 520, sc = bw / 701, bx = (W - bw) / 2, by = H - 64;   // kit art is 701 x 124
        ctx.drawImage(KIT.hud_boss_empty, bx, by, bw, 124 * sc);
        ctx.fillStyle = "#ef4444";
        ctx.fillRect(bx + 107 * sc, by + 50 * sc, 533 * sc * bf, 22 * sc);   // track x 107..640, y 50..72
        ctx.font = "900 12px system-ui, sans-serif"; ctx.textAlign = "left";
        ctx.fillStyle = "#fff"; ctx.strokeStyle = "rgba(0,0,0,0.85)"; ctx.lineWidth = 3;
        ctx.strokeText(boss.name, bx + 112 * sc, by + 44 * sc); ctx.fillText(boss.name, bx + 112 * sc, by + 44 * sc);
        const bpim = IMGS.portraits[BOSS_PORTRAIT[boss.type]];
        if (bpim && bpim.complete && bpim.naturalWidth) {
          const ps = 54;
          ctx.drawImage(bpim, bx - ps + 4, by + 62 * sc - ps / 2, ps, ps);
          ctx.strokeStyle = boss.color || "#ef4444"; ctx.lineWidth = 2.5; ctx.strokeRect(bx - ps + 4, by + 62 * sc - ps / 2, ps, ps);
        }
      } else {
        const bw = 500, bx = (W - bw) / 2, by = H - 36;
        ctx.fillStyle = "rgba(8, 12, 24, 0.85)"; ctx.fillRect(bx - 6, by - 18, bw + 12, 34);
        ctx.strokeStyle = boss.color; ctx.lineWidth = 2; ctx.strokeRect(bx - 6, by - 18, bw + 12, 34);
        ctx.font = "900 12px system-ui, sans-serif"; ctx.textAlign = "left";
        ctx.fillStyle = boss.color; ctx.fillText(`☠ ${boss.name}`, bx, by - 4);
        ctx.fillStyle = "#1e293b"; ctx.fillRect(bx, by, bw, 11);
        ctx.fillStyle = boss.color; ctx.fillRect(bx, by, bw * bf, 11);
      }
    }

    // Stage / Boss Warning Banner
    if (state.banner.timer > 0) {
      const alpha = clamp(state.banner.timer, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "rgba(6, 10, 22, 0.82)";
      ctx.fillRect(0, H * 0.36, W, 86);
      ctx.fillStyle = state.banner.color;
      ctx.fillRect(0, H * 0.36, W, 3);
      ctx.fillRect(0, H * 0.36 + 83, W, 3);
      ctx.textAlign = "center";
      ctx.font = "900 28px system-ui, sans-serif";
      if (kitReady("warn") && /WARNING/i.test(state.banner.text)) {
        ctx.drawImage(KIT.warn, 40, H * 0.36 + 8, 70, 62); ctx.drawImage(KIT.warn, W - 110, H * 0.36 + 8, 70, 62);
      }
      ctx.fillStyle = "#fff";
      ctx.fillText(state.banner.text, W / 2, H * 0.36 + 40);
      ctx.font = "bold 14px system-ui, sans-serif";
      ctx.fillStyle = state.banner.color;
      ctx.fillText(state.banner.sub, W / 2, H * 0.36 + 66);
      ctx.restore();
    }
  }

  // ---- Overlays (Lobby, Hero Shop, Stage Clear, Victory, Game Over) ----
  function renderOverlay() {
    syncDropInBtn();
    const ov = state.box?.querySelector("#streets-overlay");
    if (!ov) return;
    if (state.shopOpen) {
      ov.classList.remove("hidden");
      ov.innerHTML = `
        <div class="bomber-card">
          <h3>✦ Beacon Heroes Shop <small class="muted">(✦ ${state.save.beacons})</small></h3>
          <div class="brawl-roster">
            ${visibleStreetsChars().map((c) => {
              const owned = state.save.unlocked.includes(c.id);
              const sel = state.save.streetsChar === c.id;
              return `<button type="button" class="brawl-char ${sel ? "sel" : ""} ${owned ? "" : "locked"}" data-pick="${c.id}">
                <img src="/portraits/${c.id}.png" alt="${c.name}">
                <b>${c.name}</b>
                <small>${owned ? (sel ? "Selected" : c.special) : `✦ ${c.cost}`}</small>
              </button>`;
            }).join("")}
          </div>
          <div class="row mt-sm"><button type="button" class="primary" id="streets-shop-close">Back</button></div>
        </div>`;
      ov.querySelector("#streets-shop-close").onclick = () => { state.shopOpen = false; renderOverlay(); };
      ov.querySelectorAll("[data-pick]").forEach((b) => {
        b.onclick = () => {
          const c = charDef(b.dataset.pick);
          if (state.save.unlocked.includes(c.id)) {
            state.save.streetsChar = c.id;
            persistSave(state.save);
            renderOverlay();
          } else if (state.save.beacons >= c.cost) {
            state.save.beacons -= c.cost;
            state.save.unlocked.push(c.id);
            state.save.streetsChar = c.id;
            persistSave(state.save);
            const btn = state.box?.querySelector("#streets-beacons");
            if (btn) btn.textContent = `✦ ${state.save.beacons}`;
            window.BeaconSfx?.play("pickup");
            renderOverlay();
          } else {
            state.ctx?.toast?.(`Need ✦ ${c.cost} Beacons`, true);
          }
        };
      });
      return;
    }

    if (state.phase === "playing" && !state.paused) { ov.classList.add("hidden"); ov.classList.remove("menu-bg-streets"); ov.innerHTML = ""; return; }
    ov.classList.remove("hidden");
    ov.classList.toggle("menu-bg-streets", state.phase === "lobby");

    if (state.phase === "playing" && state.paused) {
      ov.innerHTML = `
        <div class="bomber-card">
          <h3><img class="kit-ic" src="/menu/kit/icon_pause.png" alt="">PAUSED</h3>
          <p class="muted m-0">${STAGES[state.stageIdx]?.name || "Beacon Streets"}</p>
          <div class="streets-row mt-sm">
            <button type="button" class="primary" id="streets-resume" data-pad-back="1">▶ Resume</button>
            <button type="button" class="ghost" id="streets-pause-audio"><img class="kit-ic" src="/menu/kit/icon_sound.png" alt="">Audio Mixer</button>
            <button type="button" class="ghost" id="streets-pause-ctrl"><img class="kit-ic" src="/menu/kit/icon_pad.png" alt="">Controls</button>
            <button type="button" class="ghost" id="streets-pause-lobby">Quit to Lobby</button>
          </div>
        </div>`;
      ov.querySelector("#streets-resume").onclick = () => { state.paused = false; renderOverlay(); };
      ov.querySelector("#streets-pause-audio").onclick = () => window.BeaconSfx?.openMixer?.();
      ov.querySelector("#streets-pause-ctrl").onclick = () => window.BeaconInput?.openModal?.("streets");
      ov.querySelector("#streets-pause-lobby").onclick = () => { state.paused = false; state.phase = "lobby"; window.BeaconSfx?.stopBgm(); renderOverlay(); };
      return;
    }

    if (state.phase === "lobby") {
      const ctx = state.ctx;
      const isHost = ctx?.isHost !== false;
      // Screen 1: Clean Mode Lobby (no character select grid)
      if (state.screen === "mode") {
        const bestMs = window.BeaconCosmetics?.loadSave?.().bossRushBestMs || 0;
        const bestTxt = bestMs ? ` · Best: ${formatRushTime(bestMs)}` : "";
        const lobbyList = [];
        const seen = new Set();
        const addLobbyP = (uid, cid) => {
          if (!uid || seen.has(uid)) return;
          seen.add(uid);
          lobbyList.push({ id: uid, name: ctx?.profileOf?.(uid)?.name || uid, charId: cid || "renji" });
        };
        if (ctx?.host) addLobbyP(ctx.host, ctx.host === ctx.me ? state.save.streetsChar : (typeof state.joinedUsers.get(ctx.host) === "string" ? state.joinedUsers.get(ctx.host) : state.joinedUsers.get(ctx.host)?.charId));
        if (ctx?.me) addLobbyP(ctx.me, state.save.streetsChar);
        for (const [uid, info] of state.joinedUsers.entries()) {
          addLobbyP(uid, typeof info === "string" ? info : info?.charId);
        }
        const rosterHtml = window.BeaconCosmetics?.renderLobbyRosterHtml?.(lobbyList, { me: ctx?.me, host: ctx?.host }) || "";
        const s1Clears = Object.values(window.BeaconCosmetics?.loadSave?.().heroLoyalty || {}).filter((r) => r && r.s1Clear).length;
        const statsHtml = window.BeaconCosmetics?.renderLobbyStatsHtml?.([
          { label: "Best Score", value: (state.save.bestScore || 0).toLocaleString() },
          { label: "Season 1 Clears", value: `${s1Clears} Hero${s1Clears === 1 ? "" : "es"}` },
          { label: "Boss Rush Best", value: bestMs ? formatRushTime(bestMs) : "—" },
          { label: "Beacons", value: `✦ ${(state.save.beacons || 0).toLocaleString()}` },
        ]) || "";
        ov.innerHTML = `
          <div class="arcade-menu-card">
            <h2 class="arcade-title">🥊 BEACON STREETS</h2>
            <p class="arcade-sub">SEASON 1 · THE SHATTERED GRID · CHOOSE A MODE</p>
            ${rosterHtml}
            ${statsHtml}
            ${isHost ? `
            <div class="arcade-mode-grid">
              <button type="button" class="arcade-mode-btn" id="streets-mode-solo">
                <b>🎯 Single Player</b>
                <small>Play the 5-chapter Season 1 story campaign solo</small>
              </button>
              <button type="button" class="arcade-mode-btn accent-cyan" id="streets-mode-coop">
                <b>🌐 Co-Op Multiplayer</b>
                <small>Team up with up to 4 friends · pick heroes &amp; ready up</small>
              </button>
              <button type="button" class="arcade-mode-btn accent-boss" id="streets-mode-bossrush">
                <b>🔥 Boss Rush</b>
                <small>All 8 Season 1 bosses back-to-back · speedrun timer &amp; massive XP${bestTxt}</small>
              </button>
            </div>` : `
            <div class="arcade-costume-bar"><span>⏳ Waiting for host to choose a mode...</span></div>`}
            <div class="streets-row">
              <button type="button" class="ghost" id="streets-open-shop">✦ ${window.BeaconCosmetics?.COSTUMES_ENABLED ? "Armory &amp; Costumes" : "Armory"}</button>
              <button type="button" class="ghost" id="streets-open-controls"><img class="kit-ic" src="/menu/kit/icon_pad.png" alt="">Controls</button>
              <button type="button" class="ghost" id="streets-open-audio"><img class="kit-ic" src="/menu/kit/icon_sound.png" alt="">Audio</button>
            </div>
          </div>`;
        const soloBtn = ov.querySelector("#streets-mode-solo");
        if (soloBtn) soloBtn.onclick = () => {
          window.BeaconSfx?.play("click");
          window.BeaconSfx?.startBgm("select");
          state.playMode = "solo";
          state.screen = "char_select";
          state.hostPlaying = true;
          state.readyUsers.clear();
          broadcastLobby();
          renderOverlay();
        };
        const coopBtn = ov.querySelector("#streets-mode-coop");
        if (coopBtn) coopBtn.onclick = () => {
          window.BeaconSfx?.play("click");
          window.BeaconSfx?.startBgm("select");
          state.playMode = "coop";
          state.screen = "char_select";
          state.readyUsers.clear();
          broadcastLobby();
          renderOverlay();
        };
        const rushBtn = ov.querySelector("#streets-mode-bossrush");
        if (rushBtn) rushBtn.onclick = () => {
          window.BeaconSfx?.play("click");
          window.BeaconSfx?.startBgm("select");
          state.playMode = "boss_rush";
          state.screen = "char_select";
          state.hostPlaying = true;
          state.readyUsers.clear();
          broadcastLobby();
          renderOverlay();
        };
        ov.querySelector("#streets-open-controls").onclick = () => window.BeaconInput?.openModal("streets", () => renderOverlay());
        ov.querySelector("#streets-open-audio").onclick = () => window.BeaconSfx?.openMixer?.();
        ov.querySelector("#streets-open-shop").onclick = () => {
          if (window.BeaconCosmetics) {
            window.BeaconCosmetics.openShop({ hero: state.save.streetsChar }, () => {
              state.save = loadSave();
              const btn = state.box?.querySelector("#streets-beacons");
              if (btn) btn.textContent = `✦ ${state.save.beacons}`;
              renderOverlay();
            });
          } else { state.shopOpen = true; renderOverlay(); }
        };
        return;
      }

      // Screen 2: Dedicated Live Character Select (NOT the shop)
      const cd = charDef(state.save.streetsChar);
      const eqCostume = window.BeaconCosmetics?.getEquippedCostume?.(cd.id) || "default";
      const spInfo = window.BeaconCosmetics?.getSprite?.(cd.id, eqCostume);
      const ownedTiers = (window.BeaconCosmetics?.COSTUME_TIERS || [{ id: "default" }]).filter(
        (t) => t.id === "default" || (window.BeaconCosmetics?.loadSave?.().ownedCostumes || []).includes(`${cd.id}_${t.id}`)
      );
      const hostId = ctx?.host || ctx?.me || "Player";
      const remoteSeated = [...state.joinedUsers.entries()].filter(([u]) => u !== hostId);
      const seatedList = [];
      if (state.hostPlaying) {
        const hostPick = isHost ? state.save.streetsChar : (typeof state.joinedUsers.get(hostId) === "string" ? state.joinedUsers.get(hostId) : (state.joinedUsers.get(hostId)?.charId || "renji"));
        seatedList.push({ id: hostId, name: ctx?.profileOf?.(hostId)?.name || hostId, charId: hostPick });
      }
      if (state.playMode === "coop") {
        for (const [u, info] of remoteSeated) {
          const cid = typeof info === "string" ? info : (info?.charId || "renji");
          seatedList.push({ id: u, name: ctx?.profileOf?.(u)?.name || u, charId: cid });
        }
      }
      const totalSeated = seatedList.length;
      const iAmSeated = isHost ? state.hostPlaying : state.joinedUsers.has(ctx?.me);
      const iAmReady = state.readyUsers.has(ctx?.me);
      const readyCount = seatedList.filter((p) => state.readyUsers.has(p.id)).length;
      const allReady = totalSeated > 0 && seatedList.every((p) => state.readyUsers.has(p.id));
      const specCount = state.spectators.size + (state.hostPlaying ? 0 : 1);
      const esc = (s) => ctx?.esc ? ctx.esc(s) : String(s);
      ov.innerHTML = `
        <div class="arcade-menu-card">
          <h2 class="arcade-title">🥊 CHARACTER SELECT</h2>
          <p class="arcade-sub">${state.playMode === "solo" ? "SINGLE PLAYER CAMPAIGN" : "CO-OP MULTIPLAYER"} · PLAYERS ${totalSeated}/4 · 👀 ${specCount} SPECTATOR${specCount === 1 ? "" : "S"}</p>
          <div class="cs-slots">
            ${seatedList.length ? seatedList.map((p) => {
              const ch = charDef(p.charId);
              const rdy = state.readyUsers.has(p.id);
              const isMe = p.id === ctx?.me;
              return `<div class="cs-slot ${rdy ? "ready" : ""} ${isMe ? "me" : ""}">
                <img src="/portraits/${ch.id}.png" alt="${esc(ch.name)}">
                <div class="cs-slot-info">
                  <div class="cs-slot-name">${esc(p.name)}${isMe ? " (You)" : ""}</div>
                  <div class="cs-slot-hero">${esc(ch.name)} · ${esc(ch.special)}</div>
                </div>
                <span class="cs-slot-badge">${rdy ? "✓ READY" : "PICKING"}</span>
              </div>`;
            }).join("") : `<div class="arcade-costume-bar"><span>No players seated yet — click Join Co-Op!</span></div>`}
          </div>
          <div class="brawl-roster">
            ${visibleStreetsChars().map((c) => {
              const owned = state.save.unlocked.includes(c.id);
              const sel = state.save.streetsChar === c.id;
              return `<button type="button" class="brawl-char ${sel ? "sel" : ""} ${owned ? "" : "locked"}" data-char="${c.id}">
                <img src="/portraits/${c.id}.png" alt="${c.name}">
                <b>${c.name}</b>
                <small>${owned ? c.title : `🔒 ✦${c.cost}`}</small>
              </button>`;
            }).join("")}
          </div>
          <div class="arcade-costume-bar">
            ${window.BeaconCosmetics?.COSTUMES_ENABLED ? `<button type="button" class="ghost" id="streets-cos-prev" title="Previous owned costume">◀</button>` : ""}
            <span><b>${cd.name}</b> · ${spInfo?.label || "Signature"} · ⚡ <b>${spInfo?.specialName || cd.special}</b>${iAmSeated ? (iAmReady ? " · ✓ READY" : " · Pick & Ready Up") : " · 👀 Spectating"}</span>
            ${window.BeaconCosmetics?.COSTUMES_ENABLED ? `<button type="button" class="ghost" id="streets-cos-next" title="Next owned costume">▶</button>` : ""}
          </div>
          <div class="streets-season-group">
            <div class="streets-season-head">
              <span>✦ SEASON 1 · THE SHATTERED GRID</span>
              <span class="streets-season-count">5 CHAPTERS</span>
            </div>
            <div class="streets-row">
              ${STAGES.map((s) => `<button type="button" class="${state.startStage === s.id ? "primary" : "ghost"}" data-stage="${s.id}">${s.icon} ${s.short}</button>`).join("")}
            </div>
          </div>
          <p class="muted m-0 streets-keys">${window.BeaconInput ? window.BeaconInput.summaryHtml("streets") : "Move: WASD / Arrows · Light: J/Z · Heavy: K/X · Special: L/C · Jump: Space · Dash: Shift"}</p>
          <div class="streets-row">
            ${iAmSeated ? `<button type="button" class="${iAmReady ? "ghost" : "primary"}" id="streets-ready">${iAmReady ? "✓ Ready (Click to Unready)" : "✓ Ready Up"}</button>` : ""}
            ${isHost ? `<button type="button" class="primary arcade-btn-start" id="streets-start" ${allReady ? "" : "disabled"}>${allReady ? "▶ LAUNCH RUN" : `Waiting (${readyCount}/${totalSeated} Ready)`}</button>` : ""}
            ${state.playMode === "coop" ? `<button type="button" class="${iAmSeated ? "ghost" : "primary"}" id="streets-toggle-seat" ${!iAmSeated && totalSeated >= 4 ? "disabled" : ""}>${iAmSeated ? "👀 Spectate" : totalSeated >= 4 ? "Full (4/4)" : "🎟️ Join Co-Op"}</button>` : ""}
            ${isHost ? `<button type="button" class="ghost" id="streets-back-mode">← Modes</button>` : ""}
            <button type="button" class="ghost" id="streets-open-shop">✦ ${window.BeaconCosmetics?.COSTUMES_ENABLED ? "Armory &amp; Costumes" : "Armory"}</button>
            <button type="button" class="ghost" id="streets-open-controls"><img class="kit-ic" src="/menu/kit/icon_pad.png" alt="">Controls</button>
          </div>
        </div>`;

      const cycleCostume = (dir) => {
        if (!window.BeaconCosmetics || ownedTiers.length <= 1) {
          window.BeaconCosmetics?.openShop?.({ hero: cd.id }, () => { state.save = loadSave(); renderOverlay(); });
          return;
        }
        const curIdx = Math.max(0, ownedTiers.findIndex((t) => t.id === eqCostume));
        const nextTier = ownedTiers[(curIdx + dir + ownedTiers.length) % ownedTiers.length];
        const s = window.BeaconCosmetics.loadSave();
        s.equippedCostumes[cd.id] = nextTier.id;
        window.BeaconCosmetics.saveState(s);
        window.BeaconSfx?.play("click");
        renderOverlay();
      };
      ov.querySelector("#streets-cos-prev") && (ov.querySelector("#streets-cos-prev").onclick = () => cycleCostume(-1));
      ov.querySelector("#streets-cos-next") && (ov.querySelector("#streets-cos-next").onclick = () => cycleCostume(1));

      ov.querySelectorAll("[data-char]").forEach((b) => {
        b.onclick = () => {
          const cid = b.dataset.char;
          if (!state.save.unlocked.includes(cid)) { window.BeaconCosmetics?.openShop?.({ hero: cid }, () => { state.save = loadSave(); renderOverlay(); }); return; }
          window.BeaconSfx?.play("click");
          state.save.streetsChar = cid;
          persistSave(state.save);
          if (isHost) {
            broadcastLobby();
          } else if (iAmSeated) {
            state.joinedUsers.set(ctx.me, cid);
            ctx?.sendApp?.({ app: "streets", action: "join", user: ctx.me, charId: cid });
          }
          renderOverlay();
        };
      });
      const readyBtn = ov.querySelector("#streets-ready");
      if (readyBtn) readyBtn.onclick = () => {
        const next = !state.readyUsers.has(ctx?.me);
        if (next) state.readyUsers.add(ctx?.me); else state.readyUsers.delete(ctx?.me);
        if (isHost) {
          broadcastLobby();
        } else {
          ctx?.sendApp?.({ app: "streets", action: "ready", user: ctx.me, ready: next, charId: state.save.streetsChar });
        }
        window.BeaconSfx?.play("click");
        renderOverlay();
      };
      const backBtn = ov.querySelector("#streets-back-mode");
      if (backBtn) backBtn.onclick = () => {
        window.BeaconSfx?.play("click");
        window.BeaconSfx?.startBgm("lobby_streets", { isLobby: true });
        state.screen = "mode";
        state.readyUsers.clear();
        broadcastLobby();
        renderOverlay();
      };
      const seatBtn = ov.querySelector("#streets-toggle-seat");
      if (seatBtn) seatBtn.onclick = () => {
        window.BeaconSfx?.play("click");
        if (isHost) {
          state.hostPlaying = !state.hostPlaying;
          if (!state.hostPlaying) state.readyUsers.delete(ctx?.me);
          broadcastLobby();
        } else if (iAmSeated) {
          state.joinedUsers.delete(ctx.me);
          state.readyUsers.delete(ctx.me);
          state.spectators.add(ctx.me);
          ctx?.sendApp?.({ app: "streets", action: "spectate", user: ctx.me });
        } else {
          state.spectators.delete(ctx.me);
          state.joinedUsers.set(ctx.me, state.save.streetsChar);
          ctx?.sendApp?.({ app: "streets", action: "join", user: ctx.me, charId: state.save.streetsChar });
        }
        renderOverlay();
      };
      ov.querySelectorAll("[data-stage]").forEach((b) => {
        b.onclick = () => { state.startStage = Number(b.dataset.stage); renderOverlay(); };
      });
      const startBtn = ov.querySelector("#streets-start");
      if (startBtn) startBtn.onclick = () => state.playMode === "boss_rush" ? startBossRush() : startRun(state.startStage);
      ov.querySelector("#streets-open-controls").onclick = () => window.BeaconInput?.openModal("streets", () => renderOverlay());
      ov.querySelector("#streets-open-shop").onclick = () => {
        if (window.BeaconCosmetics) {
          window.BeaconCosmetics.openShop({ hero: state.save.streetsChar }, () => {
            state.save = loadSave();
            const btn = state.box?.querySelector("#streets-beacons");
            if (btn) btn.textContent = `✦ ${state.save.beacons}`;
            renderOverlay();
          });
        } else { state.shopOpen = true; renderOverlay(); }
      };
      return;
    }

    if (state.phase === "stage_clear") {
      const nextSt = STAGES[state.stageIdx + 1];
      ov.innerHTML = `
        <div class="bomber-card">
          <h3><img class="kit-ic" src="/menu/kit/icon_trophy.png" alt="">STAGE ${state.stageIdx + 1} CLEAR!</h3>
          <p class="muted">Score: <b>${state.score}</b> · Max Combo: <b>${state.maxCombo}</b> · Next: <b>${nextSt.icon} ${nextSt.short}</b></p>
          ${state.ctx?.isHost !== false ? `<button type="button" class="primary" id="streets-next">Continue to ${nextSt.short} ➔</button>` : `<span class="muted">Waiting for host...</span>`}
        </div>`;
      const nb = ov.querySelector("#streets-next");
      if (nb) nb.onclick = () => {
        loadStage(state.stageIdx + 1, true);
        if (state.ctx?.isHost) state.ctx.sendApp({ app: "streets", action: "start", host: state.ctx.host, snapshot: packSnapshot() });
      };
      return;
    }

    if (state.phase === "victory" || state.phase === "gameover") {
      const won = state.phase === "victory";
      const isRush = !!state.bossRush.active;
      const headline = isRush
        ? (won ? `🏆 BOSS RUSH CLEARED! (${formatRushTime(state.bossRush.elapsedMs)})${state.bossRush.isNewBest ? " ★ NEW BEST!" : ""}` : `💀 BOSS RUSH ENDED (BOSS ${state.bossRush.idx + 1}/${BOSS_RUSH_ROSTER.length})`)
        : (won ? "🎉 MISSION COMPLETE! SEASON 1 CLEARED!" : "💀 GAME OVER");
      ov.innerHTML = `
        <div class="bomber-card">
          <h3>${headline}</h3>
          <p class="muted">Final Score: <b>${state.score}</b> · Max Combo: <b>${state.maxCombo}</b> · Earned: <b>✦ ${state.beaconsEarned} Beacons</b></p>
          <div class="streets-row">
            ${state.ctx?.isHost !== false ? `<button type="button" class="primary" id="streets-again">${isRush ? "Retry Boss Rush" : (won ? "Play Again" : "Retry Stage")}</button>` : ""}
            <button type="button" class="ghost" id="streets-lobby">Back to Lobby</button>
          </div>
        </div>`;
      const ab = ov.querySelector("#streets-again");
      if (ab) ab.onclick = () => isRush ? startBossRush() : (won ? startRun(0) : loadStage(state.stageIdx, false));
      ov.querySelector("#streets-lobby").onclick = () => { state.phase = "lobby"; state.screen = "mode"; state.bossRush.active = false; renderOverlay(); };
    }
  }

  // ---- Co-op Sync Helpers ----
  function packSnapshot() {
    return {
      phase: state.phase, stageIdx: state.stageIdx, camX: Math.round(state.camX),
      lockX: state.lockX, waveIdx: state.waveIdx, score: state.score, goTimer: state.goTimer, countdown: state.countdown,
      players: state.players.map((p) => ({
        id: p.id, name: p.name, charId: p.charId, costumeId: p.costumeId || "default", color: p.color,
        x: Math.round(p.x), z: Math.round(p.z), y: Math.round(p.y),
        vx: Math.round(p.vx), vz: Math.round(p.vz), face: p.face,
        hp: p.hp, maxHp: p.maxHp, sp: Math.round(p.sp), maxSp: p.maxSp, ult: Math.round(p.ult || 0), ultTimer: p.ultTimer || 0, ultDur: p.ultDur || 0,
        lives: p.lives, weaponTimer: p.weaponTimer, atkKind: p.atkKind, atkTimer: p.atkTimer, atkDur: p.atkDur,
        hurtTimer: p.hurtTimer, invuln: p.invuln, walkAnim: p.walkAnim, comboCount: p.comboCount, alive: p.alive,
      })),
      enemies: state.enemies.map((e) => ({
        eid: e.eid, type: e.type, name: e.name, boss: e.boss, color: e.color, scale: e.scale,
        x: Math.round(e.x), z: Math.round(e.z), y: Math.round(e.y),
        vx: Math.round(e.vx), vz: Math.round(e.vz), face: e.face,
        hp: e.hp, maxHp: e.maxHp, atkKind: e.atkKind, atkTimer: e.atkTimer, atkDur: e.atkDur,
        hurtTimer: e.hurtTimer, flash: e.flash, walkAnim: e.walkAnim, dead: e.dead,
      })),
      props: state.props.map((pr) => ({ pid: pr.pid, sheet: pr.sheet, frameIdx: pr.frameIdx, x: pr.x, z: pr.z, broken: pr.broken, flash: pr.flash })),
      pickups: state.pickups.map((pk) => ({ id: pk.id, kind: pk.kind, frameIdx: pk.frameIdx, x: Math.round(pk.x), z: Math.round(pk.z), y: Math.round(pk.y) })),
      ultFx: (state.ultFx || []).map((f) => ({ kind: f.kind, x: Math.round(f.x), z: Math.round(f.z), y: Math.round(f.y || 0), r: f.r, color: f.color, life: +f.life.toFixed(2), max: f.max })),
      projs: state.projs.map((pr) => ({ x: Math.round(pr.x), z: Math.round(pr.z), y: Math.round(pr.y), vx: Math.round(pr.vx || 0), vz: Math.round(pr.vz || 0), r: pr.r, color: pr.color, charId: pr.charId || null })),
    };
  }

  function applySnapshot(s) {
    if (!s) return;
    if (s.stageIdx !== state.stageIdx) initWeather(STAGES[s.stageIdx] || STAGES[0]);
    state.phase = s.phase; state.stageIdx = s.stageIdx; state.camX = s.camX;
    state.lockX = s.lockX; state.waveIdx = s.waveIdx; state.score = s.score; state.goTimer = s.goTimer;
    if (s.countdown !== undefined) state.countdown = s.countdown;
    // Keep the objects we already show and only move their targets, so non-hosts see smooth
    // motion between snapshots instead of position jumps (see smoothRemote).
    state.players = mergeSmooth(state.players, s.players || [], "id");
    state.enemies = mergeSmooth(state.enemies, s.enemies || [], "eid");
    state.props = s.props || [];
    state.pickups = mergeSmooth(state.pickups, s.pickups || [], "id");
    state.projs = s.projs || [];
    state.ultFx = s.ultFx || [];
  }

  // Non-host smoothing: the host sends snapshots about every 33 ms; we ease what is drawn toward the
  // latest one each frame. Big jumps (stage change, respawn) snap straight away.
  function mergeSmooth(cur, next, key) {
    const old = new Map(cur.map((o) => [o[key], o]));
    return next.map((n) => {
      const o = old.get(n[key]);
      if (!o) return n;
      const far = Math.abs(n.x - o.x) > 160 || Math.abs(n.z - o.z) > 160;
      const { x, y, z } = o;
      Object.assign(o, n);
      o._tx = n.x; o._ty = n.y; o._tz = n.z;
      if (far) { o._tx = undefined; return o; }
      o.x = x; o.y = y; o.z = z;
      return o;
    });
  }

  function smoothRemote(dt) {
    const k = 1 - Math.exp(-dt * 22);
    for (const list of [state.players, state.enemies, state.pickups]) {
      for (const o of list) {
        if (o._tx === undefined) continue;
        o.x += (o._tx - o.x) * k;
        o.y += (o._ty - o.y) * k;
        o.z += (o._tz - o.z) * k;
      }
    }
  }

  function onKeyDown(e) {
    if (!state.mounted || window.BeaconInput?.isOpen?.() || window.BeaconCosmetics?.isOpen?.()) return;
    if (state.cutscene.active) {
      if (e.code === "Escape") { e.preventDefault(); if (state.ctx?.isHost !== false) finishCutscene(false); return; }
      if (["Space", "Enter", "KeyJ", "KeyZ"].includes(e.code)) { e.preventDefault(); advanceCutscene(); return; }
      return;
    }
    if (e.code === "Escape" && state.phase === "playing") {
      e.preventDefault();
      state.paused = !state.paused;
      renderOverlay();
      return;
    }
    if (state.phase !== "playing" || state.paused) return;
    if (document.activeElement && ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) return;
    if (window.BeaconInput ? window.BeaconInput.isBoundKey("streets", e.code) : ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
      e.preventDefault();
    }
    if (!state.keys.has(e.code)) state.justPressed.add(e.code);
    state.keys.add(e.code);
  }
  function onKeyUp(e) { state.keys.delete(e.code); }

  function mount(box, ctx) {
    state.mounted = true;
    state.box = box;
    state.ctx = ctx;
    state.shopOpen = false;
    state.save = loadSave();

    box.innerHTML = `
      <div class="app-bar">
        <b>🥊 Beacon Streets</b> <small class="muted">hosted by ${ctx.esc(ctx.profileOf?.(ctx.host)?.name || ctx.host)}</small>
        <span class="grow"></span>
        <button type="button" class="primary hidden" id="streets-dropin">🎟️ Drop In</button>
        <button type="button" class="ghost" id="streets-controls" title="Controls &amp; Controller"><img class="kit-ic" src="/menu/kit/icon_pad.png" alt="">Controls</button>
        <button type="button" class="ghost" id="streets-mute" title="Toggle game sound">${window.BeaconSfx?.label?.() || "🔊"}</button>
        <button type="button" class="ghost" id="streets-beacons">✦ ${state.save.beacons}</button>
        <button type="button" class="ghost" id="app-hide-ctrls">Hide controls</button>
        ${ctx.isHost ? `<button type="button" class="danger" id="streets-stop">Stop</button>` : `<button type="button" class="ghost" id="app-hide">Hide</button><button type="button" class="ghost" data-leave-app="1">Leave</button>`}
      </div>
      <div class="brawl-stage-wrap">
        <canvas id="streets-canvas" width="${W}" height="${H}"></canvas>
        <div id="streets-overlay" class="bomber-overlay hidden"></div>
      </div>`;

    state.canvas = box.querySelector("#streets-canvas");
    window.BeaconSfx?.startBgm("lobby_streets", { isLobby: true });
    state.canvas.addEventListener("click", () => { if (state.cutscene.active) advanceCutscene(); });
    box.querySelector("#streets-dropin").onclick = () => {
      const myCostume = window.BeaconCosmetics?.getEquippedCostume?.(state.save.streetsChar) || "default";
      if (ctx.isHost) {
        state.hostPlaying = true;
        dropInPlayer(ctx.me, state.save.streetsChar, myCostume);
      } else {
        state.spectators.delete(ctx.me);
        state.joinedUsers.set(ctx.me, { charId: state.save.streetsChar, costumeId: myCostume });
        ctx.sendApp?.({ app: "streets", action: "join", user: ctx.me, charId: state.save.streetsChar, costumeId: myCostume });
      }
      syncDropInBtn();
    };
    box.querySelector("#streets-controls").onclick = () => window.BeaconInput?.openModal("streets", () => renderOverlay());
    const muteBtn = box.querySelector("#streets-mute");
    if (muteBtn) muteBtn.onclick = () => {
      if (window.BeaconSfx?.openMixer) {
        window.BeaconSfx.openMixer(() => { muteBtn.textContent = window.BeaconSfx?.label?.() || "🔊"; });
      } else {
        window.BeaconSfx?.toggleMute();
        muteBtn.textContent = window.BeaconSfx?.label?.() || "🔊";
      }
    };
    box.querySelector("#streets-beacons").onclick = () => {
      if (window.BeaconCosmetics) {
        window.BeaconCosmetics.openShop({ hero: state.save.streetsChar }, () => {
          state.save = loadSave();
          const btn = state.box?.querySelector("#streets-beacons");
          if (btn) btn.textContent = `✦ ${state.save.beacons}`;
          renderOverlay();
        });
      } else { state.shopOpen = !state.shopOpen; renderOverlay(); }
    };
    const hideBtn = box.querySelector("#app-hide");
    if (hideBtn) hideBtn.onclick = () => ctx.onHide?.();
    const hideCtrls = box.querySelector("#app-hide-ctrls");
    if (hideCtrls) hideCtrls.onclick = () => ctx.onHideControls?.();
    const stopBtn = box.querySelector("#streets-stop");
    if (stopBtn) stopBtn.onclick = () => ctx.onStop?.();

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    clearInterval(state.simTimer);
    state.simTimer = setInterval(() => {
      if (!state.mounted || !state.canvas?.isConnected) return;
      if (state.phase === "playing" && !state.paused) {
        const now = Date.now();
        if (ctx.isHost !== false) {
          stepSim(1 / 60);
          if (state.joinedUsers.size > 0 && now - state.lastStateSent >= 33) {
            state.lastStateSent = now;
            ctx.sendApp?.({ app: "streets", action: "state", host: ctx.host, snapshot: packSnapshot() });
          }
        } else {
          // Send presses and direction changes at once, otherwise a slow heartbeat: the same held
          // direction 50 times a second only clogged the call for everyone.
          const inp = readLocalInput();
          const edge = inp.jump || inp.light || inp.heavy || inp.special || inp.ultimate || inp.dash || inp.blockPressed;
          const sig = `${inp.mx}|${inp.mz}|${inp.block ? 1 : 0}`;
          if (edge || sig !== state.lastInputSig || now - state.lastInputSent >= 100) {
            state.lastInputSent = now;
            state.lastInputSig = sig;
            ctx.sendApp?.({ app: "streets", action: "input", user: ctx.me, inp });
          }
        }
      }
    }, 16);

    const loop = (now) => {
      if (!state.mounted) return;
      // Controller Start button pauses and resumes (the pause screen's buttons work with D-pad + A)
      if (window.BeaconInput?.padStart?.() && state.phase === "playing" && !window.BeaconInput.isOpen?.() && !window.BeaconCosmetics?.isOpen?.()) {
        state.paused = !state.paused; renderOverlay();
      }
      // Dialogue on a controller: A or X advances, B skips (the host paces co-op cutscenes)
      if (state.cutscene.active && window.BeaconInput?.padEdge) {
        const adv = window.BeaconInput.padEdge("cs-a", 0) | window.BeaconInput.padEdge("cs-x", 2);
        const skip = window.BeaconInput.padEdge("cs-b", 1);
        if (skip && state.ctx?.isHost !== false) finishCutscene(false);
        else if (adv) advanceCutscene();
      }
      if (ctx.isHost === false && state.phase === "playing") {
        const ldt = Math.min(0.1, (now - (state.lastFrame || now)) / 1000);
        stepCutscene(ldt);
        if (!state.cutscene.active) smoothRemote(ldt);
      }
      state.lastFrame = now;
      renderCanvas(now);
      state.rafId = requestAnimationFrame(loop);
    };
    cancelAnimationFrame(state.rafId);
    state.rafId = requestAnimationFrame(loop);
    if (!ctx.isHost) {
      state.spectators.add(ctx.me);
      ctx.sendApp?.({ app: "streets", action: "spectate", user: ctx.me });
    }
    renderOverlay();
  }

  function broadcastLobby() {
    if (!state.ctx?.isHost) return;
    const picks = {};
    if (state.hostPlaying) picks[state.ctx.host] = state.save.streetsChar || "renji";
    for (const [u, info] of state.joinedUsers.entries()) {
      picks[u] = typeof info === "string" ? info : (info?.charId || "renji");
    }
    state.ctx.sendApp?.({
      app: "streets",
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
    state.players = [];
    state.enemies = [];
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
      broadcastLobby();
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
    if (d.action === "ready" && d.user) {
      state.spectators.delete(d.user);
      if (d.charId) state.joinedUsers.set(d.user, d.charId);
      if (d.ready) state.readyUsers.add(d.user); else state.readyUsers.delete(d.user);
      if (ctx.isHost) broadcastLobby();
      if (state.phase === "lobby") renderOverlay();
      return;
    }
    if (d.action === "join" && d.user) {
      state.spectators.delete(d.user);
      const info = d.costumeId ? { charId: d.charId || "renji", costumeId: d.costumeId } : (d.charId || "renji");
      state.joinedUsers.set(d.user, info);
      if (ctx.isHost) {
        if (state.phase === "playing") dropInPlayer(d.user, d.charId || "renji", d.costumeId || "default");
        else broadcastLobby();
      }
      if (state.phase === "lobby") renderOverlay();
      return;
    }
    if (d.action === "lobby-sync") {
      if (Array.isArray(d.joined)) {
        for (const u of d.joined) if (!state.joinedUsers.has(u)) state.joinedUsers.set(u, "renji");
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
      if (d.playMode === "solo" || d.playMode === "coop") state.playMode = d.playMode;
      if (state.phase === "lobby") {
        if (state.screen !== prevScreen) {
          if (state.screen === "char_select") window.BeaconSfx?.startBgm("select");
          else window.BeaconSfx?.startBgm("lobby_streets", { isLobby: true });
        }
        renderOverlay();
      }
      return;
    }
    if (d.action === "leave" && d.user) {
      removeUser(d.user);
      if (ctx.isHost) broadcastLobby();
      if (state.phase === "lobby") renderOverlay();
      return;
    }
    if (d.action === "input" && d.user && d.user !== ctx.me && d.inp) {
      const prev = state.remoteInputs.get(d.user) || {};
      state.remoteInputs.set(d.user, {
        ...d.inp,
        jump: prev.jump || d.inp.jump,
        light: prev.light || d.inp.light,
        heavy: prev.heavy || d.inp.heavy,
        special: prev.special || d.inp.special,
        ultimate: prev.ultimate || d.inp.ultimate,
        dash: prev.dash || d.inp.dash,
        blockPressed: prev.blockPressed || d.inp.blockPressed,
      });
      return;
    }
    if (d.host === ctx.me) return;
    if (d.action === "lobby") {
      state.phase = "lobby"; state.shopOpen = false;
      if (state.screen === "char_select") window.BeaconSfx?.startBgm("select");
      else window.BeaconSfx?.startBgm("lobby_streets", { isLobby: true });
      renderOverlay();
    } else if (d.action === "start" && d.snapshot) {
      state.awarded = false; state.shopOpen = false;
      applySnapshot(d.snapshot);
      window.BeaconSfx?.play("start");
      window.BeaconSfx?.startBgm(STAGES[state.stageIdx]?.key || "rooftop");
      renderOverlay();
    } else if (d.action === "state" && d.snapshot) {
      const wasLobby = state.phase === "lobby";
      const prevStage = state.stageIdx;
      applySnapshot(d.snapshot);
      if (wasLobby && state.phase !== "lobby") {
        window.BeaconSfx?.startBgm(STAGES[state.stageIdx]?.key || "rooftop");
        renderOverlay();
      } else if (state.phase === "playing" && state.stageIdx !== prevStage) {
        window.BeaconSfx?.startBgm(STAGES[state.stageIdx]?.key || "rooftop");
      }
      syncDropInBtn();
    } else if (d.action === "cutscene") {
      const lines = STORY_SCENES[d.stageIdx]?.[d.beat];
      if (lines && lines.length) {
        if (!state.cutscene.active || state.cutscene.stageIdx !== d.stageIdx || state.cutscene.beat !== d.beat) {
          state.cutscene = { active: true, stageIdx: d.stageIdx, beat: d.beat, lines, idx: d.idx || 0, typed: 0, zoom: 1, targetZoom: 1.34, focusX: W * 0.5, focusY: H * 0.62, letterbox: 0, actors: [], onDone: null };
        } else {
          state.cutscene.idx = d.idx || 0;
          state.cutscene.typed = 0;
        }
        const ln = lines[state.cutscene.idx];
        if (ln?.spawnActor) spawnCutsceneActor(ln.spawnActor);
      }
    } else if (d.action === "cutscene-end") {
      finishCutscene(true);
    } else if (d.action === "stage-clear") {
      state.phase = "stage_clear"; state.score = d.score || state.score; state.beaconsEarned = d.beaconsEarned || 0;
      window.BeaconSfx?.startBgm("victory"); window.BeaconSfx?.play("win"); renderOverlay();
    } else if (d.action === "victory") {
      state.phase = "victory"; state.score = d.score || state.score; state.maxCombo = d.maxCombo || state.maxCombo;
      awardBeacons(true); window.BeaconSfx?.startBgm("victory"); window.BeaconSfx?.play("win"); renderOverlay();
    }
  }

  window.BeaconStreets = { mount, unmount, reset, handleMessage, removeUser, pruneAbsent };
})();
