// Beacon Fighter — 32-Bit Arcade 1v1 Fighting Game (VS CPU, Season 1 Arcade Story, 2P Online)
// Uses unified Nano Banana 3 hero atlases (11 rows), 32-bit projectile/hit VFX, and 7 Season 1 stages.
(function () {
  const W = 960;
  const H = 540;
  const GROUND_Y = 468;
  const LEFT_WALL = 72;
  const RIGHT_WALL = W - 72;
  const GRAVITY = 1580;
  const SAVE_KEY = "beacon_bomber_save_v1";

  const STAGES = [
    { id: "cinder_ward",    name: "Cinder-Ward",         sub: "Ep. 1 · Renji's District",      file: "stage_cinder_ward.jpg",    opp: "renji" },
    { id: "kurogane_dojo",  name: "Kurogane Courtyard",  sub: "Ep. 2 · Sakura's Dojo",         file: "stage_kurogane_dojo.jpg",  opp: "sakura" },
    { id: "ash_veil_roofs", name: "Ash-Veil Skybridge",  sub: "Ep. 3 · Kuro's Territory",      file: "stage_ash_veil_roofs.jpg", opp: "kuro" },
    { id: "lantern_bunker", name: "The Beacon Vault",    sub: "Ep. 5 · Volt's Sanctuary",      file: "stage_lantern_bunker.jpg", opp: "volt" },
    { id: "foundry_pit",    name: "Cinder Foundry",      sub: "Ep. 6 · Ignis's Crucible",      file: "stage_foundry_pit.jpg",    opp: "ignis" },
    { id: "time_scar",      name: "The Time Scar",       sub: "Ep. 8 · Chrono's Fracture",     file: "stage_time_scar.jpg",      opp: "chrono" },
    { id: "the_loom",       name: "Apex of The Loom",    sub: "Ep. 12 · Final Boss",           file: "stage_the_loom.jpg",       opp: "voss" },
  ];

  const SPECIAL2_NAMES = {
    renji: "Rising Ember", sakura: "Blossom Spiral", kuro: "Shadow Blink", volt: "Valkyrie Rise",
    ignis: "Volcano Fist", chrono: "Phase Rewind", astrella: "Celestial Pillar", voss: "Loom Spire",
  };
  const SUPER_NAMES = {
    renji: "CINDER-WARD OVERDRIVE", sakura: "KUROGANE STORM", kuro: "ASH-VEIL EXECUTION", volt: "OVERCLOCK RAILBEAM",
    ignis: "CINDER CATACLYSM", chrono: "CHRONOS FRACTURE", astrella: "ECLIPSE CONVERGENCE", voss: "THE HOLLOWING",
  };
  const RUSH_SPECIAL_HEROES = new Set(["renji", "ignis"]);

  const STAGE_IMGS = {};
  for (const st of STAGES) {
    const im = new Image();
    im.src = `/fighter/stages/${st.file}`;
    STAGE_IMGS[st.id] = im;
  }

  function getRoster() {
    const cos = window.BeaconCosmetics;
    if (cos?.HEROES?.length) return cos.HEROES;
    return [
      { id: "renji", name: "Renji", title: "Beacon Striker", cost: 0, color: "#ff8426", special: "Flame Dash", speed: 255, hp: 130, atk: 16, jump: 500, scale: 1.0 },
    ];
  }

  function visibleRoster(unlocked) {
    const cos = window.BeaconCosmetics;
    if (cos?.visibleHeroes) return cos.visibleHeroes(unlocked);
    return getRoster();
  }

  function heroMeta(id) {
    return getRoster().find((h) => h.id === id) || getRoster()[0];
  }

  function loadSave() {
    if (window.BeaconCosmetics?.loadSave) {
      const s = window.BeaconCosmetics.loadSave();
      return {
        ...s,
        fighterChar: s.unlocked.includes(s.fighterChar) ? s.fighterChar : (s.selectedHero || "renji"),
        fighterWins: Number(s.fighterWins || 0),
        arcadeClears: Number(s.arcadeClears || 0),
      };
    }
    try {
      const d = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}");
      const unlocked = Array.isArray(d.unlocked) && d.unlocked.length ? d.unlocked : ["renji", "sakura", "kuro"];
      return { beacons: Number(d.beacons || 0), unlocked, fighterChar: unlocked[0], fighterWins: Number(d.fighterWins || 0), arcadeClears: Number(d.arcadeClears || 0) };
    } catch {
      return { beacons: 0, unlocked: ["renji", "sakura", "kuro"], fighterChar: "renji", fighterWins: 0, arcadeClears: 0 };
    }
  }

  function writeSave(patch) {
    if (window.BeaconCosmetics?.saveState) {
      window.BeaconCosmetics.saveState(patch);
      return;
    }
    try {
      const cur = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}");
      localStorage.setItem(SAVE_KEY, JSON.stringify({ ...cur, ...patch }));
    } catch {}
  }

  const state = {
    box: null,
    ctx: null,
    cv: null,
    raf: null,
    lastTs: 0,
    phase: "lobby", // lobby | intro | fighting | round_end | match_end
    mode: "arcade", // arcade | vs_cpu | online | local_2p
    stageIdx: 0,
    arcadeStep: 0,
    p1Char: "renji",
    p2Char: "sakura",
    p1User: null,
    p1Name: "Player 1",
    p1Ready: false,
    p2User: null, // remote peer username in 2P Online
    p2Name: "",
    p2Ready: false,
    spectators: [],
    round: 1,
    timer: 99,
    bannerText: "",
    bannerSub: "",
    bannerTimer: 0,
    hitstop: 0,
    shake: 0,
    superFlash: 0,
    superFlashColor: "#fde047",
    fighters: [],
    projs: [],
    sparks: [],
    popups: [],
    keys: new Set(),
    remoteInp: {},
    remotePressed: {},
    lastSentInp: "",
    netTick: 0,
    awarded: false,
    save: loadSave(),
  };

  function displayName(u) {
    if (!u) return "Player";
    return state.ctx?.profileOf?.(u)?.name || u;
  }

  function amIHost() {
    return !state.ctx || state.ctx.isHost !== false;
  }

  function amIP2() {
    return !amIHost() && !!state.p2User && state.p2User === state.ctx?.me;
  }

  function sendLobbyState() {
    if (!amIHost() || !state.ctx?.sendApp) return;
    state.ctx.sendApp({
      app: "fighter",
      action: "lobby",
      host: state.ctx.host || state.ctx.me,
      mode: state.mode,
      stageIdx: state.stageIdx,
      p1User: state.ctx.me || "host",
      p1Name: displayName(state.ctx.me || "Player 1"),
      p1Char: state.p1Char,
      p1Ready: state.p1Ready,
      p2User: state.p2User,
      p2Name: state.p2User ? (state.p2Name || displayName(state.p2User)) : "",
      p2Char: state.p2Char,
      p2Ready: state.p2Ready,
      spectators: state.spectators,
    });
  }

  function sendGuestUpdate(action = "join") {
    if (amIHost() || !state.ctx?.sendApp) return;
    state.ctx.sendApp({
      app: "fighter",
      action,
      host: state.ctx.host,
      user: state.ctx.me,
      name: displayName(state.ctx.me),
      charId: state.p2Char,
      ready: state.p2Ready,
    });
  }

  function broadcastMatchState() {
    if (state.mode !== "online" || !amIHost() || !state.ctx?.sendApp) return;
    state.ctx.sendApp({
      app: "fighter",
      action: "state",
      host: state.ctx.host || state.ctx.me,
      phase: state.phase,
      mode: state.mode,
      round: state.round,
      timer: Math.ceil(state.timer),
      stageIdx: state.stageIdx,
      bannerText: state.bannerText,
      bannerSub: state.bannerSub,
      superFlash: Number(state.superFlash.toFixed(2)),
      superFlashColor: state.superFlashColor,
      shake: Math.round(state.shake),
      fighters: state.fighters.map((f) => ({
        slot: f.slot, id: f.id, charId: f.charId, name: f.name, x: Math.round(f.x), y: Math.round(f.y),
        dir: f.dir, hp: f.hp, maxHp: f.maxHp, superMeter: f.superMeter, roundsWon: f.roundsWon,
        action: f.action, atkKind: f.atkKind, atkTimer: Number(f.atkTimer.toFixed(3)), atkDur: f.atkDur,
        blocking: f.blocking, crouching: f.crouching, grounded: f.grounded, knockTimer: Number(f.knockTimer.toFixed(2)),
        hitStun: Number(f.hitStun.toFixed(2)), walkAnim: Number(f.walkAnim.toFixed(2)),
      })),
      projs: state.projs.map((pr) => ({ charId: pr.charId, x: Math.round(pr.x), y: Math.round(pr.y), vx: Math.round(pr.vx) })),
      sparks: state.sparks.map((sp) => ({ x: Math.round(sp.x), y: Math.round(sp.y), key: sp.key, size: sp.size, life: Number(sp.life.toFixed(2)), max: sp.max })),
      popups: state.popups.map((pp) => ({ x: Math.round(pp.x), y: Math.round(pp.y), text: pp.text, color: pp.color, big: pp.big, life: Number(pp.life.toFixed(2)), max: pp.max })),
    });
  }

  function makeFighter(slot, id, name, charId, isBot) {
    const h = heroMeta(charId);
    const maxHp = Math.round((h.hp || 130) * 8); // ~900-1240 arcade HP pool
    return {
      slot,
      id,
      name,
      charId: h.id,
      isBot,
      x: slot === 0 ? 270 : W - 270,
      y: 0,
      vx: 0,
      vy: 0,
      dir: slot === 0 ? 1 : -1,
      hp: maxHp,
      trailHp: maxHp,
      maxHp,
      superMeter: 0,
      roundsWon: 0,
      grounded: true,
      crouching: false,
      blocking: false,
      action: "idle", // idle | walk | crouch | jump | attack | hit | knockdown | victory
      atkKind: "",    // light | heavy | sweep | air | special1 | special2 | super
      atkTimer: 0,
      atkDur: 0,
      atkHitDone: false,
      hitStun: 0,
      knockTimer: 0,
      invuln: 0,
      comboCount: 0,
      comboTimer: 0,
      walkAnim: 0,
      aiTimer: 0,
      aiPlan: "approach",
    };
  }

  function addSpark(x, y, key, size = 76) {
    state.sparks.push({ x, y, key, size, life: 0.22, max: 0.22 });
  }

  function addPopup(x, y, text, color, big = false) {
    state.popups.push({ x, y, text, color: color || "#fff", big, life: 0.95, max: 0.95 });
  }

  function startMatch(mode) {
    state.mode = mode || state.mode;
    state.save = loadSave();
    state.p1Char = state.save.fighterChar || "renji";
    state.awarded = false;
    state.round = 1;

    let oppId = state.p2Char;
    let oppName = heroMeta(oppId).name + " (CPU)";
    let oppIsBot = true;

    if (state.mode === "arcade") {
      state.stageIdx = state.arcadeStep % STAGES.length;
      oppId = STAGES[state.stageIdx].opp;
      if (oppId === state.p1Char && state.stageIdx < STAGES.length - 1) {
        oppId = "astrella";
      }
      oppName = state.stageIdx === STAGES.length - 1 ? "👑 KAELEN VOSS" : `${heroMeta(oppId).name} (CPU)`;
    } else if (state.mode === "online" && state.p2User) {
      oppName = state.p2Name || displayName(state.p2User);
      oppIsBot = false;
    } else if (state.mode === "local_2p") {
      oppName = "Player 2";
      oppIsBot = false;
    }

    const me = state.ctx?.me || "player1";
    const myName = displayName(me);
    state.remoteInp = {};
    state.remotePressed = {};
    state.fighters = [
      makeFighter(0, me, myName, state.p1Char, false),
      makeFighter(1, oppIsBot ? "cpu" : (state.mode === "online" ? state.p2User : "player2"), oppName, oppId, oppIsBot),
    ];
    beginRound(true);
    window.BeaconSfx?.startBgm?.("brawl");
    renderOverlay();
    broadcastMatchState();
  }

  function beginRound(resetSuper = false) {
    state.projs = [];
    state.sparks = [];
    state.popups = [];
    state.timer = 99;
    state.hitstop = 0;
    state.shake = 0;
    state.superFlash = 0;
    for (const f of state.fighters) {
      f.x = f.slot === 0 ? 270 : W - 270;
      f.y = 0; f.vx = 0; f.vy = 0;
      f.dir = f.slot === 0 ? 1 : -1;
      f.hp = f.maxHp; f.trailHp = f.maxHp;
      if (resetSuper) f.superMeter = 0;
      f.grounded = true; f.crouching = false; f.blocking = false;
      f.action = "idle"; f.atkKind = ""; f.atkTimer = 0; f.atkDur = 0; f.atkHitDone = false;
      f.hitStun = 0; f.knockTimer = 0; f.invuln = 0; f.comboCount = 0; f.comboTimer = 0;
    }
    state.phase = "intro";
    state.bannerText = `ROUND ${state.round}`;
    state.bannerSub = STAGES[state.stageIdx].name.toUpperCase();
    state.bannerTimer = 1.5;
    window.BeaconSfx?.play?.("round");
  }

  function readLocalInput(consume = true) {
    if (state.mode === "local_2p") {
      const k = state.keys;
      const inp = {
        left: k.has("KeyA"),
        right: k.has("KeyD"),
        up: k.has("KeyW"),
        jump: k.has("KeyW"),
        down: k.has("KeyS"),
        block: k.has("ShiftLeft"),
        light: k.has("KeyJ") || k.has("KeyE"),
        heavy: k.has("KeyK") || k.has("KeyQ"),
        special: k.has("KeyL") || k.has("KeyC"),
        super: k.has("KeyU") || k.has("KeyF") || k.has("KeyR"),
      };
      if (consume) {
        for (const c of ["KeyW", "KeyJ", "KeyE", "KeyK", "KeyQ", "KeyL", "KeyC", "KeyU", "KeyF", "KeyR"]) k.delete(c);
      }
      return inp;
    }
    if (window.BeaconInput) {
      const p = window.BeaconInput.poll("fighter", state.keys, consume);
      return {
        left: !!p.held.left,
        right: !!p.held.right,
        up: !!p.held.up,
        jump: !!p.pressed.up,
        down: !!p.held.down,
        block: !!p.held.block,
        light: !!p.pressed.light,
        heavy: !!p.pressed.heavy,
        special: !!p.pressed.special,
        super: !!p.pressed.super || (p.pressed.heavy && p.held.special) || (p.pressed.special && p.held.heavy),
      };
    }
    const k = state.keys;
    const inp = {
      left: k.has("ArrowLeft") || k.has("KeyA"),
      right: k.has("ArrowRight") || k.has("KeyD"),
      up: k.has("ArrowUp") || k.has("KeyW") || k.has("Space"),
      jump: k.has("ArrowUp") || k.has("KeyW") || k.has("Space"),
      down: k.has("ArrowDown") || k.has("KeyS"),
      block: k.has("ShiftLeft") || k.has("ShiftRight"),
      light: k.has("KeyJ") || k.has("KeyE") || k.has("KeyZ"),
      heavy: k.has("KeyK") || k.has("KeyQ") || k.has("KeyX"),
      special: k.has("KeyL") || k.has("KeyC"),
      super: k.has("KeyU") || k.has("KeyF") || k.has("KeyR"),
    };
    if (consume) {
      for (const c of ["ArrowUp", "KeyW", "Space", "KeyJ", "KeyE", "KeyZ", "KeyK", "KeyQ", "KeyX", "KeyL", "KeyC", "KeyU", "KeyF", "KeyR"]) k.delete(c);
    }
    return inp;
  }

  function readLocalP2Input(consume = true) {
    const k = state.keys;
    const inp = {
      left: k.has("ArrowLeft"),
      right: k.has("ArrowRight"),
      up: k.has("ArrowUp"),
      jump: k.has("ArrowUp"),
      down: k.has("ArrowDown"),
      block: k.has("ShiftRight") || k.has("Quote"),
      light: k.has("Numpad1") || k.has("Comma"),
      heavy: k.has("Numpad2") || k.has("Period"),
      special: k.has("Numpad3") || k.has("Slash"),
      super: k.has("Numpad0") || k.has("Semicolon"),
    };
    if (consume) {
      for (const c of ["ArrowUp", "Numpad1", "Comma", "Numpad2", "Period", "Numpad3", "Slash", "Numpad0", "Semicolon"]) k.delete(c);
    }
    return inp;
  }

  function consumeRemoteInput() {
    const base = state.remoteInp || {};
    const pr = state.remotePressed || {};
    const merged = {
      left: !!base.left,
      right: !!base.right,
      up: !!base.up,
      down: !!base.down,
      block: !!base.block,
      jump: !!pr.jump || !!base.jump,
      light: !!pr.light || !!base.light,
      heavy: !!pr.heavy || !!base.heavy,
      special: !!pr.special || !!base.special,
      super: !!pr.super || !!base.super,
    };
    state.remotePressed = {};
    if (state.remoteInp) {
      state.remoteInp.jump = false;
      state.remoteInp.light = false;
      state.remoteInp.heavy = false;
      state.remoteInp.special = false;
      state.remoteInp.super = false;
    }
    return merged;
  }

  function computeAiInput(bot, foe, dt) {
    bot.aiTimer -= dt;
    const dx = foe.x - bot.x;
    const dist = Math.abs(dx);
    const diff = state.mode === "arcade" ? Math.min(1, 0.35 + state.arcadeStep * 0.11) : 0.65;

    if (bot.aiTimer <= 0) {
      bot.aiTimer = 0.22 + Math.random() * (0.42 - diff * 0.18);
      const r = Math.random();
      if (foe.action === "attack" && dist < 170 && r < 0.45 + diff * 0.3) bot.aiPlan = "guard";
      else if (dist > 280 && r < 0.55) bot.aiPlan = "zone";
      else if (dist < 130 && r < 0.72) bot.aiPlan = "strike";
      else bot.aiPlan = "approach";
    }

    const inp = { left: false, right: false, up: false, jump: false, down: false, block: false, light: false, heavy: false, special: false, super: false };
    const towardLeft = dx < 0;

    // Incoming projectile defense
    const threatProj = state.projs.find((pr) => pr.owner !== bot.slot && Math.abs(pr.x - bot.x) < 150 && Math.sign(pr.vx) === Math.sign(bot.x - pr.x));
    if (threatProj && Math.random() < 0.65) {
      if (Math.random() < 0.45 && bot.grounded) inp.jump = true;
      else inp.block = true;
      return inp;
    }

    if (bot.superMeter >= 100 && dist < 210 && Math.random() < 0.08 + diff * 0.08) {
      inp.super = true;
      return inp;
    }

    if (bot.aiPlan === "guard") {
      inp.block = true;
      if (foe.crouching) inp.down = true;
    } else if (bot.aiPlan === "zone") {
      if (dist > 220 && Math.random() < 0.06 + diff * 0.05) inp.special = true;
      else if (towardLeft) inp.left = true; else inp.right = true;
    } else if (bot.aiPlan === "strike") {
      if (foe.y > 40 && dist < 135 && Math.random() < 0.15) {
        inp.up = true; inp.special = true;
      } else if (dist < 130) {
        const atkR = Math.random();
        if (atkR < 0.07) inp.light = true;
        else if (atkR < 0.12) inp.heavy = true;
        else if (atkR < 0.155) { inp.down = true; inp.heavy = true; }
        else if (atkR < 0.18) inp.special = true;
      } else {
        if (towardLeft) inp.left = true; else inp.right = true;
      }
    } else {
      if (dist > 95) {
        if (towardLeft) inp.left = true; else inp.right = true;
        if (dist > 170 && dist < 260 && bot.grounded && Math.random() < 0.015) inp.jump = true;
      }
    }
    return inp;
  }

  const ATK_DATA = {
    light:    { dur: 0.28, activeAt: 0.10, range: 118, dmg: 68,  kb: 170, stun: 0.24, hitLow: false, knock: false, meter: 10 },
    heavy:    { dur: 0.48, activeAt: 0.20, range: 148, dmg: 128, kb: 290, stun: 0.36, hitLow: false, knock: false, meter: 16 },
    sweep:    { dur: 0.44, activeAt: 0.16, range: 144, dmg: 96,  kb: 210, stun: 0.32, hitLow: true,  knock: true,  meter: 14 },
    air:      { dur: 0.36, activeAt: 0.12, range: 124, dmg: 92,  kb: 200, stun: 0.28, hitLow: false, knock: false, meter: 12 },
    special1: { dur: 0.48, activeAt: 0.18, range: 155, dmg: 118, kb: 280, stun: 0.34, hitLow: false, knock: false, meter: 14 },
    special2: { dur: 0.54, activeAt: 0.14, range: 132, dmg: 138, kb: 260, stun: 0.40, hitLow: false, knock: true,  meter: 16 },
    super:    { dur: 0.78, activeAt: 0.26, range: 235, dmg: 260, kb: 440, stun: 0.52, hitLow: false, knock: true,  meter: 0 },
  };

  function applyDamage(attacker, defender, dmg, kb, stun, knock, hitLow, impactX, impactY) {
    if (defender.invuln > 0 || defender.hp <= 0) return;
    const isHoldingBack = (defender.dir > 0 && defender._lastInp?.left) || (defender.dir < 0 && defender._lastInp?.right);
    const canGuard = defender.grounded && defender.hitStun <= 0 && defender.knockTimer <= 0 && defender.action !== "attack" && (defender.blocking || isHoldingBack);
    const guardWorks = canGuard && (!hitLow || defender.crouching || defender.blocking);

    if (guardWorks) {
      const chip = Math.max(4, Math.round(dmg * 0.14));
      defender.hp = Math.max(1, defender.hp - chip);
      defender.vx = -defender.dir * (kb * 0.55);
      defender.hitStun = stun * 0.45;
      defender.blocking = true;
      defender.superMeter = Math.min(100, defender.superMeter + 7);
      if (attacker) attacker.superMeter = Math.min(100, attacker.superMeter + 6);
      state.hitstop = 0.05;
      addSpark(impactX, impactY, "block_spark", 74);
      addPopup(defender.x, GROUND_Y - defender.y - 126, "GUARD", "#60a5fa", false);
      window.BeaconSfx?.play?.("shield");
      return;
    }

    defender.hp = Math.max(0, defender.hp - dmg);
    defender.vx = (attacker ? attacker.dir : -defender.dir) * kb;
    defender.blocking = false;
    defender.action = knock || defender.hp <= 0 ? "knockdown" : "hit";
    defender.atkTimer = 0;
    defender.atkKind = "";
    if (knock || defender.hp <= 0) {
      defender.vy = 420;
      defender.grounded = false;
      defender.knockTimer = defender.hp <= 0 ? 99 : 0.82;
      defender.invuln = 0.25;
    } else {
      defender.hitStun = stun;
    }
    defender.superMeter = Math.min(100, defender.superMeter + Math.round(dmg * 0.08));
    if (attacker) {
      attacker.superMeter = Math.min(100, attacker.superMeter + Math.round(dmg * 0.1));
      attacker.comboCount = (defender.hitStun > 0 || defender.knockTimer > 0) ? attacker.comboCount + 1 : 1;
      attacker.comboTimer = 1.1;
      if (attacker.comboCount >= 2) {
        addPopup(attacker.x, GROUND_Y - attacker.y - 148, `${attacker.comboCount} HITS!`, "#fde047", true);
      }
    }
    state.hitstop = dmg >= 180 ? 0.14 : dmg >= 110 ? 0.08 : 0.05;
    state.shake = dmg >= 180 ? 12 : dmg >= 110 ? 6 : 3;
    addSpark(impactX, impactY, "hit_spark", dmg >= 180 ? 110 : 78);
    addPopup(defender.x, GROUND_Y - defender.y - 118, `-${dmg}`, dmg >= 180 ? "#fde047" : "#ff4f6d", dmg >= 180);
    window.BeaconSfx?.play?.("hit", dmg >= 110);

    if (defender.hp <= 0) {
      finishRound(attacker, defender);
    }
  }

  function finishRound(winner, loser) {
    if (state.phase === "round_end" || state.phase === "match_end") return;
    if (winner) {
      winner.roundsWon += 1;
      winner.action = "victory";
      winner.atkTimer = 0;
    }
    const isPerfect = winner && winner.hp >= winner.maxHp;
    state.bannerText = loser && loser.hp <= 0 ? (isPerfect ? "PERFECT K.O.!" : "K.O.!") : "TIME OVER";
    state.bannerSub = winner ? `${winner.name.toUpperCase()} WINS ROUND ${state.round}` : "DRAW ROUND";
    state.bannerTimer = 2.4;

    if (winner && winner.roundsWon >= 2) {
      state.phase = "match_end";
      awardMatchBeacons(winner);
      const myWin = state.mode === "online" ? (winner.id === state.ctx?.me) : (winner.slot === 0);
      window.BeaconSfx?.play?.(myWin ? "win" : "lose");
    } else {
      state.phase = "round_end";
      window.BeaconSfx?.play?.("ko");
    }
    broadcastMatchState();
  }

  function awardMatchBeacons(winner) {
    if (state.awarded) return;
    state.awarded = true;
    const iWon = state.mode === "online"
      ? (winner && winner.id === state.ctx?.me)
      : (winner && winner.slot === 0);
    const isBoss = state.mode === "arcade" && state.stageIdx === STAGES.length - 1;
    const earned = state.mode === "online"
      ? (iWon ? 55 : 18)
      : (iWon ? (isBoss ? 140 : 45) : 12);
    state.save = loadSave();
    state.save.beacons += earned;
    if (iWon) state.save.fighterWins = (state.save.fighterWins || 0) + 1;
    if (iWon && isBoss) state.save.arcadeClears = (state.save.arcadeClears || 0) + 1;
    writeSave({ beacons: state.save.beacons, fighterWins: state.save.fighterWins, arcadeClears: state.save.arcadeClears });
    const badge = state.box?.querySelector("#fighter-beacons");
    if (badge) badge.textContent = `✦ ${state.save.beacons}`;
    state.ctx?.toast?.(`+${earned} ✦ Beacons earned${iWon ? " (Victory!)" : ""}!`);
    renderOverlay();
  }

  function stepFighter(f, foe, inp, dt) {
    f._lastInp = inp;
    const h = heroMeta(f.charId);
    const spd = (h.speed || 260) * 1.18;

    // Smooth yellow trailing HP bar
    if (f.trailHp > f.hp) f.trailHp = Math.max(f.hp, f.trailHp - 420 * dt);
    if (f.invuln > 0) f.invuln = Math.max(0, f.invuln - dt);
    if (f.comboTimer > 0) {
      f.comboTimer -= dt;
      if (f.comboTimer <= 0) f.comboCount = 0;
    }

    // Auto-face opponent when grounded & idle/walking/crouching
    if (f.grounded && f.action !== "attack" && f.hitStun <= 0 && f.knockTimer <= 0) {
      if (foe.x > f.x + 8) f.dir = 1;
      else if (foe.x < f.x - 8) f.dir = -1;
    }

    if (f.knockTimer > 0) {
      f.knockTimer -= dt;
      if (f.grounded) f.vx *= Math.pow(0.002, dt);
      if (f.knockTimer <= 0 && f.hp > 0) {
        f.action = "idle";
        f.invuln = 0.45;
      }
    } else if (f.hitStun > 0) {
      f.hitStun -= dt;
      if (f.grounded) f.vx *= Math.pow(0.005, dt);
      if (f.hitStun <= 0) {
        f.blocking = false;
        f.action = "idle";
      }
    } else if (state.phase === "fighting") {
      const canAct = f.atkTimer <= 0 || (f.atkKind === "light" && f.atkHitDone && f.atkTimer < 0.14);
      f.blocking = !!(inp.block && f.grounded && f.atkTimer <= 0);
      f.crouching = !!(inp.down && f.grounded && f.atkTimer <= 0);

      if (canAct && !f.blocking) {
        let startAtk = "";
        if (inp.super && f.superMeter >= 100 && f.grounded) startAtk = "super";
        else if (inp.special && (inp.up || !f.grounded)) startAtk = "special2";
        else if (inp.special) startAtk = "special1";
        else if (!f.grounded && (inp.light || inp.heavy)) startAtk = "air";
        else if (f.grounded && inp.down && (inp.light || inp.heavy)) startAtk = "sweep";
        else if (inp.heavy) startAtk = "heavy";
        else if (inp.light) startAtk = "light";

        if (startAtk) {
          const ad = ATK_DATA[startAtk];
          f.action = "attack";
          f.atkKind = startAtk;
          f.atkDur = ad.dur;
          f.atkTimer = ad.dur;
          f.atkHitDone = false;
          if (startAtk === "super") {
            f.superMeter = 0;
            f.invuln = 0.55;
            f.vx = f.dir * 220;
            state.superFlash = 0.42;
            state.superFlashColor = h.color;
            state.hitstop = 0.22;
            addPopup(f.x, GROUND_Y - 175, `⚡ ${SUPER_NAMES[f.charId] || "SUPER ART"}!`, "#fde047", true);
            window.BeaconSfx?.play?.("special");
          } else if (startAtk === "special2") {
            f.vy = 620;
            f.vx = f.dir * 165;
            f.grounded = false;
            f.invuln = 0.16;
            addPopup(f.x, GROUND_Y - 150, SPECIAL2_NAMES[f.charId] || "ANTI-AIR!", h.color, false);
            window.BeaconSfx?.play?.("special");
          } else if (startAtk === "special1") {
            if (RUSH_SPECIAL_HEROES.has(f.charId)) f.vx = f.dir * 520;
            else f.vx = 0;
            window.BeaconSfx?.play?.("special");
          } else if (startAtk === "sweep") {
            f.vx = f.dir * 180;
            window.BeaconSfx?.play?.("heavy");
          } else {
            if (f.grounded) f.vx = f.dir * (startAtk === "heavy" ? 130 : 60);
            window.BeaconSfx?.play?.(startAtk === "heavy" ? "heavy" : "light");
          }
        }
      }

      if (f.atkTimer > 0) {
        const prevElapsed = f.atkDur - f.atkTimer;
        f.atkTimer = Math.max(0, f.atkTimer - dt);
        const elapsed = f.atkDur - f.atkTimer;
        const ad = ATK_DATA[f.atkKind];
        if (ad && !f.atkHitDone && prevElapsed < ad.activeAt && elapsed >= ad.activeAt) {
          f.atkHitDone = true;
          if (f.atkKind === "special1" && !RUSH_SPECIAL_HEROES.has(f.charId)) {
            // Spawn 32-bit traveling projectile!
            state.projs.push({
              owner: f.slot,
              charId: f.charId,
              x: f.x + f.dir * 58,
              y: f.y + 68,
              vx: f.dir * 560,
              dmg: 95,
              kb: 220,
              life: 1.5,
            });
          } else {
            // Melee / rush / anti-air / Super Art hitbox check
            const reachX = f.x + f.dir * (ad.range * 0.55);
            const dx = Math.abs(foe.x - reachX);
            const dy = Math.abs((foe.y + 56) - (f.y + 56));
            if (dx < ad.range * 0.65 && dy < (f.atkKind === "special2" || f.atkKind === "super" ? 115 : 84)) {
              applyDamage(f, foe, ad.dmg, ad.kb, ad.stun, ad.knock, ad.hitLow, (f.x + foe.x) / 2, GROUND_Y - Math.max(f.y, foe.y) - 64);
            }
          }
        }
        if (f.grounded) f.vx *= Math.pow(0.015, dt);
        if (f.atkTimer <= 0) {
          f.action = f.grounded ? "idle" : "jump";
          f.atkKind = "";
        }
      } else {
        // Movement
        const moveDir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
        if (f.grounded) {
          if (inp.jump && !f.blocking) {
            f.vy = 690;
            f.vx = moveDir * spd * 0.92;
            f.grounded = false;
            f.crouching = false;
            f.action = "jump";
            window.BeaconSfx?.play?.("jump");
          } else if (f.crouching || f.blocking) {
            f.vx *= Math.pow(0.001, dt);
            f.action = f.crouching ? "crouch" : "idle";
          } else if (moveDir !== 0) {
            f.vx = moveDir * spd;
            f.action = "walk";
            f.walkAnim += dt * 10;
          } else {
            f.vx *= Math.pow(0.001, dt);
            f.action = "idle";
          }
        }
      }
    }

    // Physics
    f.x += f.vx * dt;
    if (!f.grounded || f.vy > 0) {
      f.y += f.vy * dt;
      f.vy -= GRAVITY * dt;
      if (f.y <= 0) {
        f.y = 0;
        f.vy = 0;
        f.grounded = true;
        if (f.action === "jump") f.action = "idle";
      }
    }
    f.x = Math.max(LEFT_WALL, Math.min(RIGHT_WALL, f.x));
  }

  function step(dt) {
    if (state.phase === "lobby") return;
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 36);
    if (state.superFlash > 0) state.superFlash = Math.max(0, state.superFlash - dt);

    if (state.hitstop > 0) {
      state.hitstop = Math.max(0, state.hitstop - dt);
      return;
    }

    if (state.bannerTimer > 0) {
      state.bannerTimer = Math.max(0, state.bannerTimer - dt);
      if (state.phase === "intro" && state.bannerTimer <= 0.45 && state.bannerText !== "FIGHT!") {
        state.bannerText = "FIGHT!";
        state.bannerSub = "";
      }
      if (state.phase === "intro" && state.bannerTimer <= 0) {
        state.phase = "fighting";
      } else if (state.phase === "round_end" && state.bannerTimer <= 0) {
        state.round += 1;
        beginRound(false);
      }
    }

    if (state.phase === "fighting") {
      state.timer = Math.max(0, state.timer - dt);
      if (state.timer <= 0) {
        const [p1, p2] = state.fighters;
        const win = p1.hp / p1.maxHp >= p2.hp / p2.maxHp ? p1 : p2;
        finishRound(win, win === p1 ? p2 : p1);
      }
    }

    const [p1, p2] = state.fighters;
    if (!p1 || !p2) return;

    const isHost = state.mode !== "online" || amIHost();
    if (isHost) {
      const inp1 = readLocalInput(true);
      const inp2 = p2.isBot
        ? computeAiInput(p2, p1, dt)
        : (state.mode === "local_2p" ? readLocalP2Input(true) : consumeRemoteInput());
      stepFighter(p1, p2, inp1, dt);
      stepFighter(p2, p1, inp2, dt);

      // Pushbox separation so fighters don't stack on top of each other
      const minSep = 74;
      const dx = p2.x - p1.x;
      if (Math.abs(dx) < minSep && Math.abs(p1.y - p2.y) < 90) {
        const push = (minSep - Math.abs(dx)) * 0.5;
        const sgn = dx >= 0 ? 1 : -1;
        p1.x = Math.max(LEFT_WALL, Math.min(RIGHT_WALL, p1.x - sgn * push));
        p2.x = Math.max(LEFT_WALL, Math.min(RIGHT_WALL, p2.x + sgn * push));
      }

      // Projectiles
      for (let i = state.projs.length - 1; i >= 0; i--) {
        const pr = state.projs[i];
        pr.x += pr.vx * dt;
        pr.life -= dt;
        const target = pr.owner === 0 ? p2 : p1;
        const shooter = pr.owner === 0 ? p1 : p2;
        if (Math.abs(pr.x - target.x) < 48 && Math.abs(pr.y - (target.y + 62)) < 68) {
          applyDamage(shooter, target, pr.dmg, pr.kb, 0.28, false, false, pr.x, GROUND_Y - pr.y);
          state.projs.splice(i, 1);
          continue;
        }
        if (pr.life <= 0 || pr.x < -60 || pr.x > W + 60) state.projs.splice(i, 1);
      }

      // Broadcast online state at 25Hz
      if (state.mode === "online" && amIHost()) {
        state.netTick += dt;
        if (state.netTick >= 0.04) {
          state.netTick = 0;
          broadcastMatchState();
        }
      }
    } else if (state.mode === "online") {
      // Smooth trailing HP bar on guest
      for (const f of state.fighters) {
        if (f.trailHp > f.hp) f.trailHp = Math.max(f.hp, f.trailHp - 420 * dt);
      }
      // Seated P2 guest sends inputs immediately on button press + 25Hz heartbeat
      if (amIP2()) {
        const inp = readLocalInput(true);
        const hasEdge = inp.jump || inp.light || inp.heavy || inp.special || inp.super;
        const sig = `${inp.left?1:0}${inp.right?1:0}${inp.up?1:0}${inp.down?1:0}${inp.block?1:0}`;
        state.netTick += dt;
        if (hasEdge || sig !== state.lastSentInp || state.netTick >= 0.04) {
          state.netTick = 0;
          state.lastSentInp = sig;
          state.ctx?.sendApp?.({ app: "fighter", action: "input", host: state.ctx.host, user: state.ctx.me, inp });
        }
      }
    }

    for (let i = state.sparks.length - 1; i >= 0; i--) {
      state.sparks[i].life -= dt;
      if (state.sparks[i].life <= 0) state.sparks.splice(i, 1);
    }
    for (let i = state.popups.length - 1; i >= 0; i--) {
      state.popups[i].y -= 36 * dt;
      state.popups[i].life -= dt;
      if (state.popups[i].life <= 0) state.popups.splice(i, 1);
    }
  }

  function pickFrame(f, cos, now) {
    const rows = cos.frames;
    const idleN = cos.idleN || 4;
    if (f.action === "victory" && rows[10]?.length) {
      return rows[10][Math.floor(now / 320) % rows[10].length];
    }
    if (f.action === "knockdown" && rows[5]?.length >= 5) {
      return f.y > 14 ? rows[5][3] : rows[5][4];
    }
    if (f.blocking && rows[5]?.length) {
      return rows[5][0];
    }
    if (f.action === "hit" && rows[5]?.length >= 3) {
      return f.hitStun > 0.22 ? rows[5][2] : rows[5][1];
    }
    if (f.action === "attack") {
      const rowMap = { light: 1, heavy: 2, special1: 3, air: 6, sweep: 7, special2: 8, super: 9 };
      const rIdx = rowMap[f.atkKind] || 1;
      const row = rows[rIdx]?.length ? rows[rIdx] : rows[1];
      const frac = 1 - Math.max(0, f.atkTimer) / Math.max(0.01, f.atkDur);
      return row[Math.min(row.length - 1, Math.max(0, Math.floor(frac * row.length)))];
    }
    if (!f.grounded && rows[4]?.length >= 4) {
      return f.vy > 140 ? rows[4][1] : f.vy < -140 ? rows[4][3] : rows[4][2];
    }
    if (f.crouching && rows[4]?.length) {
      return rows[4][0];
    }
    if (f.action === "walk") {
      const wFrames = rows[0].slice(idleN);
      if (wFrames.length) return wFrames[Math.floor(f.walkAnim) % wFrames.length];
    }
    return rows[0][Math.floor(now / 170) % Math.max(1, Math.min(idleN, rows[0].length))];
  }

  function render(now) {
    if (!state.cv) return;
    const c = state.cv.getContext("2d");
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, W, H);

    c.save();
    if (state.shake > 0) {
      c.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
    }

    // 1. Season 1 Stage Background
    const st = STAGES[state.stageIdx] || STAGES[0];
    const bg = STAGE_IMGS[st.id];
    if (bg && bg.complete && bg.naturalWidth > 0) {
      c.drawImage(bg, 0, 0, W, H);
    } else {
      c.fillStyle = "#0b0e18";
      c.fillRect(0, 0, W, H);
    }

    // Dramatic Super Art dark-tint flash
    if (state.superFlash > 0) {
      c.fillStyle = `rgba(6, 8, 18, ${Math.min(0.62, state.superFlash * 1.6)})`;
      c.fillRect(0, 0, W, H);
    }

    // 2. Fighters
    for (const f of state.fighters) {
      const cos = window.BeaconCosmetics?.getSprite?.(f.charId);
      if (!cos || !cos.img?.complete || !cos.img.naturalWidth || !cos.frames?.[0]?.length) continue;
      const frame = pickFrame(f, cos, now);
      if (!frame) continue;
      const [sx, sy, sw, sh, ax] = frame;
      const baseH = cos.frames[0][0][3] || 124;
      const targetH = 168 * (cos.scale || 1);
      const sc = targetH / baseH;
      const hoverLift = cos.hover && f.action !== "knockdown" ? 10 + Math.sin(now / 240) * 5 : 0;

      // Ground shadow
      c.fillStyle = "rgba(0,0,0,0.45)";
      const shScale = Math.max(0.4, 1 - f.y / 320);
      c.beginPath();
      c.ellipse(f.x, GROUND_Y + 4, 44 * shScale, 10 * shScale, 0, 0, Math.PI * 2);
      c.fill();

      c.save();
      c.translate(f.x, GROUND_Y - f.y - hoverLift);
      if (f.dir < 0) c.scale(-1, 1);
      if (f.invuln > 0 && Math.floor(now / 65) % 2 === 0) c.globalAlpha = 0.65;
      c.drawImage(cos.img, sx, sy, sw, sh, -ax * sc, -sh * sc, sw * sc, sh * sc);
      c.restore();
    }

    // 3. 32-bit Projectiles
    for (const pr of state.projs) {
      window.BeaconCosmetics?.drawProjectile?.(c, pr.charId, pr.x, GROUND_Y - pr.y, pr.vx >= 0 ? 1 : -1, 88, now);
    }

    // 4. 32-bit Hit & Block Sparks
    for (const sp of state.sparks) {
      c.save();
      c.globalAlpha = Math.min(1, (sp.life / sp.max) * 1.4);
      window.BeaconCosmetics?.drawVfx?.(c, sp.key, sp.x, sp.y, 1, sp.size, now);
      c.restore();
    }

    // 5. Floating Damage & Combo Popups
    for (const po of state.popups) {
      c.save();
      c.globalAlpha = Math.max(0, po.life / po.max);
      c.font = po.big ? "900 22px sans-serif" : "900 16px sans-serif";
      c.textAlign = "center";
      c.lineWidth = 4;
      c.strokeStyle = "#080a12";
      c.strokeText(po.text, po.x, po.y);
      c.fillStyle = po.color;
      c.fillText(po.text, po.x, po.y);
      c.restore();
    }
    c.restore();

    // 6. Arcade 1v1 HUD
    if (state.phase !== "lobby" && state.fighters.length === 2) {
      drawArcadeHud(c, now);
    }

    // 7. Dramatic Slanted Arcade Round / K.O. Banner
    if (state.bannerTimer > 0 && state.bannerText) {
      c.save();
      const midY = H * 0.44;
      // Diagonal ink slash behind text
      c.fillStyle = "rgba(6, 9, 18, 0.84)";
      c.beginPath();
      c.moveTo(0, midY - 46);
      c.lineTo(W, midY - 58);
      c.lineTo(W, midY + 52);
      c.lineTo(0, midY + 40);
      c.closePath();
      c.fill();
      c.strokeStyle = "#fde047";
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(0, midY - 46); c.lineTo(W, midY - 58);
      c.moveTo(0, midY + 40); c.lineTo(W, midY + 52);
      c.stroke();

      c.textAlign = "center";
      c.font = "italic 900 58px sans-serif";
      c.lineWidth = 9;
      c.strokeStyle = "#090b14";
      c.strokeText(state.bannerText, W / 2, midY + 6);
      const tg = c.createLinearGradient(0, midY - 40, 0, midY + 12);
      tg.addColorStop(0, "#ffffff");
      tg.addColorStop(0.45, "#fde047");
      tg.addColorStop(1, "#f97316");
      c.fillStyle = tg;
      c.fillText(state.bannerText, W / 2, midY + 6);
      if (state.bannerSub) {
        c.font = "italic 800 17px sans-serif";
        c.lineWidth = 5;
        c.strokeStyle = "#090b14";
        c.strokeText(state.bannerSub, W / 2, midY + 34);
        c.fillStyle = "#e2e8f0";
        c.fillText(state.bannerSub, W / 2, midY + 34);
      }
      c.restore();
    }
  }

  function drawSlantedRect(c, x, y, w, h, skew) {
    c.beginPath();
    c.moveTo(x + skew, y);
    c.lineTo(x + w + skew, y);
    c.lineTo(x + w, y + h);
    c.lineTo(x, y + h);
    c.closePath();
  }

  function drawArcadeHud(c, now) {
    const [p1, p2] = state.fighters;
    const h1 = heroMeta(p1.charId);
    const h2 = heroMeta(p2.charId);
    const barW = 344, barH = 22, barY = 22, skew = 11;

    // Subtle top gradient vignette so HUD pops on every stage
    const topGrad = c.createLinearGradient(0, 0, 0, 96);
    topGrad.addColorStop(0, "rgba(6, 9, 18, 0.72)");
    topGrad.addColorStop(1, "rgba(6, 9, 18, 0)");
    c.fillStyle = topGrad;
    c.fillRect(0, 0, W, 96);

    // Chamfered Fighter Portraits with Hero Aura
    const drawPort = (charId, x, y, color, flip) => {
      c.save();
      const s = 56;
      c.beginPath();
      c.moveTo(x + 8, y); c.lineTo(x + s, y); c.lineTo(x + s, y + s - 8);
      c.lineTo(x + s - 8, y + s); c.lineTo(x, y + s); c.lineTo(x, y + 8);
      c.closePath();
      c.fillStyle = "#0b0f1e";
      c.fill();
      c.save();
      c.clip();
      const pim = window.BeaconCosmetics?.getPortrait?.(charId);
      if (pim && pim.complete && pim.naturalWidth) {
        if (flip) {
          c.translate(x + s, y); c.scale(-1, 1);
          c.drawImage(pim, 0, 0, s, s);
        } else {
          c.drawImage(pim, x, y, s, s);
        }
      }
      c.restore();
      c.strokeStyle = color;
      c.lineWidth = 2.8;
      c.stroke();
      c.restore();
    };
    drawPort(p1.charId, 16, 14, h1.color, false);
    drawPort(p2.charId, W - 72, 14, h2.color, true);

    const drawHpBar = (f, x, dirRight) => {
      const pct = Math.max(0, f.hp / f.maxHp);
      const tPct = Math.max(0, f.trailHp / f.maxHp);
      const sk = dirRight ? skew : -skew;

      c.save();
      drawSlantedRect(c, x, barY, barW, barH, sk);
      c.fillStyle = "rgba(8, 11, 22, 0.9)";
      c.fill();
      c.clip();

      // Trailing damage bar
      const tw = tPct * barW;
      c.fillStyle = "#dc2626";
      c.fillRect(dirRight ? x + (barW - tw) - 14 : x - 14, barY, tw + 28, barH);

      // Active HP gradient (emerald -> amber -> pulsing crimson)
      const vw = pct * barW;
      const lowPulse = pct < 0.25 && Math.floor(now / 140) % 2 === 0;
      const g = c.createLinearGradient(x, barY, x, barY + barH);
      if (pct < 0.25) {
        g.addColorStop(0, lowPulse ? "#fef08a" : "#fb7185");
        g.addColorStop(1, lowPulse ? "#ef4444" : "#b91c1c");
      } else if (pct < 0.55) {
        g.addColorStop(0, "#fef08a");
        g.addColorStop(1, "#f59e0b");
      } else {
        g.addColorStop(0, "#86efac");
        g.addColorStop(0.5, "#22c55e");
        g.addColorStop(1, "#15803d");
      }
      c.fillStyle = g;
      if (dirRight) c.fillRect(x + (barW - vw), barY, vw + 16, barH);
      else c.fillRect(x - 16, barY, vw + 16, barH);

      // Glossy top specular strip
      c.fillStyle = "rgba(255,255,255,0.22)";
      c.fillRect(x - 16, barY, barW + 32, 6);
      c.restore();

      // Metallic outer bevel
      c.save();
      drawSlantedRect(c, x, barY, barW, barH, sk);
      c.strokeStyle = "#fde047";
      c.lineWidth = 2;
      c.stroke();
      c.restore();
    };

    const p1x = 80;
    const p2x = W - 80 - barW;
    drawHpBar(p1, p1x, true);
    drawHpBar(p2, p2x, false);

    // Octagonal Arcade Timer
    const lowTime = state.timer <= 15 && state.phase === "fighting";
    c.save();
    const tx = W / 2, ty = 36;
    c.beginPath();
    c.moveTo(tx - 26, ty - 24); c.lineTo(tx + 26, ty - 24);
    c.lineTo(tx + 36, ty - 12); c.lineTo(tx + 36, ty + 12);
    c.lineTo(tx + 26, ty + 24); c.lineTo(tx - 26, ty + 24);
    c.lineTo(tx - 36, ty + 12); c.lineTo(tx - 36, ty - 12);
    c.closePath();
    c.fillStyle = "rgba(8, 11, 22, 0.95)";
    c.fill();
    c.strokeStyle = lowTime ? "#ef4444" : "#fde047";
    c.lineWidth = 2.6;
    c.stroke();
    c.font = "italic 900 28px sans-serif";
    c.textAlign = "center";
    c.fillStyle = lowTime && Math.floor(now / 200) % 2 === 0 ? "#ff4f6d" : "#fde047";
    c.fillText(String(Math.ceil(state.timer)).padStart(2, "0"), tx, ty + 10);
    c.restore();

    // Italic Nameplates & Glowing Win Orbs
    c.save();
    c.font = "italic 900 14px sans-serif";
    c.lineWidth = 3.5;
    c.strokeStyle = "#080a12";
    c.textAlign = "left";
    c.strokeText(p1.name.toUpperCase(), p1x + 4, barY + barH + 18);
    c.fillStyle = "#ffffff";
    c.fillText(p1.name.toUpperCase(), p1x + 4, barY + barH + 18);

    c.textAlign = "right";
    c.strokeText(p2.name.toUpperCase(), p2x + barW - 4, barY + barH + 18);
    c.fillStyle = "#ffffff";
    c.fillText(p2.name.toUpperCase(), p2x + barW - 4, barY + barH + 18);

    const drawOrbs = (wins, startX, stepX) => {
      for (let i = 0; i < 2; i++) {
        const ox = startX + i * stepX;
        const oy = barY + barH + 13;
        c.beginPath();
        c.moveTo(ox, oy - 6); c.lineTo(ox + 6, oy); c.lineTo(ox, oy + 6); c.lineTo(ox - 6, oy);
        c.closePath();
        c.fillStyle = i < wins ? "#fde047" : "rgba(15, 23, 42, 0.85)";
        c.fill();
        c.strokeStyle = i < wins ? "#ffffff" : "#64748b";
        c.lineWidth = 1.6;
        c.stroke();
      }
    };
    drawOrbs(p1.roundsWon, p1x + barW - 28, 16);
    drawOrbs(p2.roundsWon, p2x + 28, -16);
    c.restore();

    // Bottom Slanted Super Art Gauges
    const drawSuper = (f, h, x, alignRight) => {
      const sw = 248, sh = 14, sy = H - 28;
      const sk = alignRight ? -8 : 8;
      const fill = (Math.min(100, f.superMeter) / 100) * sw;
      const ready = f.superMeter >= 100;

      c.save();
      drawSlantedRect(c, x, sy, sw, sh, sk);
      c.fillStyle = "rgba(8, 11, 22, 0.88)";
      c.fill();
      c.clip();
      const sg = c.createLinearGradient(x, sy, x + sw, sy);
      if (ready) {
        const flash = Math.floor(now / 130) % 2 === 0;
        sg.addColorStop(0, flash ? "#fde047" : "#ffffff");
        sg.addColorStop(1, flash ? "#f97316" : "#fde047");
      } else {
        sg.addColorStop(0, h.color);
        sg.addColorStop(1, "#38bdf8");
      }
      c.fillStyle = sg;
      c.fillRect(alignRight ? x + (sw - fill) - 10 : x - 10, sy, fill + 20, sh);
      // 4 segment tick marks
      c.fillStyle = "rgba(8, 11, 22, 0.55)";
      for (let t = 1; t < 4; t++) c.fillRect(x + (sw / 4) * t, sy, 2, sh);
      c.restore();

      c.save();
      drawSlantedRect(c, x, sy, sw, sh, sk);
      c.strokeStyle = ready ? "#fde047" : "#64748b";
      c.lineWidth = ready ? 2 : 1.5;
      c.stroke();
      c.font = "italic 900 12px sans-serif";
      c.lineWidth = 3;
      c.strokeStyle = "#080a12";
      c.textAlign = alignRight ? "right" : "left";
      const lbl = ready ? `⚡ MAX SUPER [${state.mode === "local_2p" && alignRight ? "NUM0" : "U"}]` : `SUPER ART  ${Math.floor(f.superMeter)}%`;
      const lx = alignRight ? x + sw - 4 : x + 8;
      c.strokeText(lbl, lx, sy - 6);
      c.fillStyle = ready ? "#fde047" : "#e2e8f0";
      c.fillText(lbl, lx, sy - 6);
      c.restore();
    };
    drawSuper(p1, h1, 20, false);
    drawSuper(p2, h2, W - 268, true);
  }

  function loop(ts) {
    if (!state.box) return;
    const dt = state.lastTs ? Math.min(0.05, (ts - state.lastTs) / 1000) : 0.016;
    state.lastTs = ts;
    step(dt);
    render(ts);
    state.raf = requestAnimationFrame(loop);
  }

  function injectFighterStyles() {
    if (document.getElementById("beacon-fighter-ui-css")) return;
    const st = document.createElement("style");
    st.id = "beacon-fighter-ui-css";
    st.textContent = `
      #fighter-overlay {
        background: radial-gradient(circle at 50% 35%, rgba(16, 22, 42, 0.72), rgba(5, 7, 15, 0.92)) !important;
        backdrop-filter: blur(4px);
      }
      #fighter-overlay .ft-shell {
        width: min(900px, 95%);
        max-height: 94%;
        overflow-y: auto;
        background: linear-gradient(165deg, rgba(14, 18, 34, 0.96) 0%, rgba(8, 10, 20, 0.98) 100%);
        border: 2px solid rgba(253, 224, 71, 0.55);
        box-shadow: 0 0 38px rgba(0, 0, 0, 0.85), inset 0 1px 0 rgba(255, 255, 255, 0.14);
        clip-path: polygon(18px 0, 100% 0, 100% calc(100% - 18px), calc(100% - 18px) 100%, 0 100%, 0 18px);
        padding: 16px 20px 14px;
        position: relative;
        color: #f8fafc;
        font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
      }
      #fighter-overlay .ft-shell::before {
        content: "";
        position: absolute;
        inset: 0;
        pointer-events: none;
        background: repeating-linear-gradient(0deg, rgba(255,255,255,0.018) 0 1px, transparent 1px 3px);
      }
      #fighter-overlay .ft-head {
        display: flex;
        align-items: center;
        gap: 10px;
        padding-bottom: 10px;
        border-bottom: 1px solid rgba(148, 163, 184, 0.22);
      }
      #fighter-overlay .ft-logo {
        font-size: 22px;
        font-weight: 900;
        font-style: italic;
        letter-spacing: 1.5px;
        background: linear-gradient(180deg, #ffffff 10%, #fde047 55%, #f97316 100%);
        -webkit-background-clip: text;
        -webkit-text-fill-color: transparent;
        text-transform: uppercase;
        margin-right: 4px;
      }
      #fighter-overlay .ft-edition {
        font-size: 10px;
        font-weight: 800;
        letter-spacing: 1.6px;
        color: #38bdf8;
        text-transform: uppercase;
        border: 1px solid rgba(56, 189, 248, 0.45);
        padding: 2px 7px;
        border-radius: 3px;
        background: rgba(56, 189, 248, 0.1);
      }
      #fighter-overlay .ft-spacer { flex: 1; }
      #fighter-overlay .ft-beacons {
        font-weight: 900;
        font-size: 13px;
        color: #fde047;
        background: rgba(253, 224, 71, 0.12);
        border: 1px solid rgba(253, 224, 71, 0.4);
        padding: 4px 10px;
        clip-path: polygon(6px 0, 100% 0, calc(100% - 6px) 100%, 0 100%);
      }
      #fighter-overlay .ft-btn {
        background: rgba(30, 41, 59, 0.9) !important;
        background-image: none !important;
        border: 1px solid rgba(148, 163, 184, 0.4) !important;
        color: #e2e8f0 !important;
        font-weight: 800;
        font-size: 12px;
        letter-spacing: 0.6px;
        text-transform: uppercase;
        padding: 6px 13px;
        cursor: pointer;
        clip-path: polygon(7px 0, 100% 0, calc(100% - 7px) 100%, 0 100%);
        transition: transform 0.1s ease, border-color 0.15s ease, background 0.15s ease;
      }
      #fighter-overlay .ft-btn:hover:not(:disabled) {
        transform: translateY(-1px);
        border-color: #fde047 !important;
        background: rgba(51, 65, 85, 0.95) !important;
        color: #fff !important;
      }
      #fighter-overlay .ft-btn.active {
        background: linear-gradient(135deg, #fde047 0%, #f59e0b 100%) !important;
        border-color: #fef08a !important;
        color: #090b14 !important;
        box-shadow: 0 0 16px rgba(250, 204, 21, 0.35);
      }
      #fighter-overlay .ft-btn.cyan {
        background: linear-gradient(135deg, #38bdf8 0%, #0284c7 100%) !important;
        border-color: #7dd3fc !important;
        color: #04111d !important;
      }
      #fighter-overlay .ft-btn.fight {
        background: linear-gradient(135deg, #fde047 0%, #f97316 55%, #ef4444 100%) !important;
        border: 2px solid #fef08a !important;
        color: #0b0d17 !important;
        font-size: 17px;
        font-weight: 900;
        font-style: italic;
        letter-spacing: 2px;
        padding: 10px 36px;
        box-shadow: 0 0 24px rgba(249, 115, 22, 0.45);
      }
      #fighter-overlay .ft-btn.fight:hover:not(:disabled) {
        transform: scale(1.03);
        box-shadow: 0 0 32px rgba(253, 224, 71, 0.65);
      }
      #fighter-overlay .ft-btn:disabled {
        opacity: 0.45;
        cursor: not-allowed;
        filter: grayscale(0.5);
      }
      #fighter-overlay .ft-modes {
        display: flex;
        gap: 8px;
        justify-content: center;
        flex-wrap: wrap;
        margin: 12px 0 10px;
      }
      #fighter-overlay .ft-vs-grid {
        display: grid;
        grid-template-columns: 1fr auto 1fr;
        gap: 12px;
        align-items: stretch;
        margin: 8px 0 12px;
      }
      #fighter-overlay .ft-fighter-card {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 10px 14px;
        background: linear-gradient(120deg, rgba(15, 23, 42, 0.92), rgba(22, 29, 52, 0.78));
        border: 1.5px solid var(--accent, #38bdf8);
        box-shadow: inset 0 0 24px rgba(0, 0, 0, 0.45);
        clip-path: polygon(10px 0, 100% 0, calc(100% - 10px) 100%, 0 100%);
        position: relative;
      }
      #fighter-overlay .ft-fighter-card.right {
        flex-direction: row-reverse;
        text-align: right;
      }
      #fighter-overlay .ft-port {
        width: 72px;
        height: 72px;
        object-fit: cover;
        border: 2px solid var(--accent, #fde047);
        background: #090d1a;
        flex-shrink: 0;
        clip-path: polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px);
      }
      #fighter-overlay .ft-fighter-card.right .ft-port { transform: scaleX(-1); }
      #fighter-overlay .ft-slot-tag {
        font-size: 10px;
        font-weight: 900;
        letter-spacing: 1px;
        text-transform: uppercase;
        color: #94a3b8;
        display: flex;
        align-items: center;
        gap: 6px;
      }
      #fighter-overlay .ft-fighter-card.right .ft-slot-tag { justify-content: flex-end; }
      #fighter-overlay .ft-pill {
        font-size: 9px;
        padding: 1px 6px;
        border-radius: 2px;
        font-weight: 900;
        letter-spacing: 0.8px;
      }
      #fighter-overlay .ft-pill.ready { background: #22c55e; color: #052e16; }
      #fighter-overlay .ft-pill.wait { background: rgba(250, 204, 21, 0.22); color: #fde047; border: 1px solid rgba(250, 204, 21, 0.5); }
      #fighter-overlay .ft-pill.host { background: rgba(56, 189, 248, 0.22); color: #7dd3fc; border: 1px solid rgba(56, 189, 248, 0.5); }
      #fighter-overlay .ft-cname {
        font-size: 19px;
        font-weight: 900;
        font-style: italic;
        letter-spacing: 0.6px;
        color: #ffffff;
        line-height: 1.1;
        margin-top: 2px;
      }
      #fighter-overlay .ft-ctitle {
        font-size: 11px;
        color: var(--accent, #fde047);
        font-weight: 700;
      }
      #fighter-overlay .ft-moves {
        font-size: 10px;
        color: #cbd5e1;
        margin-top: 4px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      #fighter-overlay .ft-stats {
        display: flex;
        gap: 8px;
        margin-top: 5px;
        font-size: 9px;
        color: #94a3b8;
        font-weight: 800;
        letter-spacing: 0.6px;
      }
      #fighter-overlay .ft-fighter-card.right .ft-stats { justify-content: flex-end; }
      #fighter-overlay .ft-bar {
        display: inline-block;
        width: 34px;
        height: 5px;
        background: rgba(148, 163, 184, 0.22);
        vertical-align: middle;
        margin-left: 3px;
        overflow: hidden;
      }
      #fighter-overlay .ft-bar > i {
        display: block;
        height: 100%;
        background: var(--accent, #fde047);
      }
      #fighter-overlay .ft-vs-crest {
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 28px;
        font-weight: 900;
        font-style: italic;
        letter-spacing: 1px;
        background: linear-gradient(180deg, #fff 0%, #fde047 50%, #ef4444 100%);
        -webkit-background-clip: text;
        -webkit-text-fill-color: transparent;
        filter: drop-shadow(0 0 12px rgba(249, 115, 22, 0.6));
        padding: 0 2px;
      }
      #fighter-overlay .ft-roster {
        display: flex;
        gap: 8px;
        justify-content: center;
        flex-wrap: wrap;
        margin: 8px 0 10px;
      }
      #fighter-overlay .ft-tile {
        position: relative;
        width: 72px;
        padding: 3px;
        background: #0d1324 !important;
        background-image: none !important;
        border: 2px solid #2a3454 !important;
        clip-path: polygon(7px 0, 100% 0, 100% calc(100% - 7px), calc(100% - 7px) 100%, 0 100%, 0 7px);
        cursor: pointer;
        transition: transform 0.1s ease, border-color 0.15s ease, box-shadow 0.15s ease;
      }
      #fighter-overlay .ft-tile:hover {
        transform: translateY(-2px);
        border-color: #fde047 !important;
      }
      #fighter-overlay .ft-tile.sel-p1 {
        border-color: #fde047 !important;
        box-shadow: 0 0 14px rgba(253, 224, 71, 0.45);
      }
      #fighter-overlay .ft-tile.sel-p2 {
        border-color: #38bdf8 !important;
        box-shadow: 0 0 14px rgba(56, 189, 248, 0.45);
      }
      #fighter-overlay .ft-tile.locked img { filter: grayscale(0.85) brightness(0.45); }
      #fighter-overlay .ft-tile img {
        width: 100%;
        height: 56px;
        object-fit: cover;
        display: block;
      }
      #fighter-overlay .ft-tile-name {
        font-size: 10px;
        font-weight: 800;
        color: #f1f5f9;
        text-align: center;
        padding: 2px 0 1px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      #fighter-overlay .ft-badge {
        position: absolute;
        top: 2px;
        left: 2px;
        font-size: 9px;
        font-weight: 900;
        padding: 1px 4px;
        background: #fde047;
        color: #090b14;
      }
      #fighter-overlay .ft-badge.p2 { left: auto; right: 2px; background: #38bdf8; color: #04111d; }
      #fighter-overlay .ft-stages {
        display: grid;
        grid-template-columns: repeat(7, 1fr);
        gap: 6px;
        margin: 6px 0 12px;
      }
      #fighter-overlay .ft-stage-card {
        position: relative;
        height: 54px;
        border: 2px solid #26314d !important;
        background: #0a0e1a !important;
        background-image: none !important;
        padding: 0;
        overflow: hidden;
        cursor: pointer;
        clip-path: polygon(6px 0, 100% 0, calc(100% - 6px) 100%, 0 100%);
        transition: transform 0.1s ease, border-color 0.15s ease;
      }
      #fighter-overlay .ft-stage-card:hover:not(:disabled) { transform: translateY(-2px); border-color: #94a3b8 !important; }
      #fighter-overlay .ft-stage-card.active {
        border-color: #fde047 !important;
        box-shadow: 0 0 12px rgba(253, 224, 71, 0.5);
      }
      #fighter-overlay .ft-stage-card img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
        opacity: 0.72;
      }
      #fighter-overlay .ft-stage-card.active img { opacity: 1; }
      #fighter-overlay .ft-stage-lbl {
        position: absolute;
        left: 0; right: 0; bottom: 0;
        background: linear-gradient(transparent, rgba(5, 7, 15, 0.94));
        padding: 8px 4px 2px;
        font-size: 9px;
        font-weight: 800;
        color: #f8fafc;
        text-align: center;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      #fighter-overlay .ft-keys {
        display: flex;
        justify-content: center;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 10px;
        font-size: 10px;
        color: #94a3b8;
      }
      #fighter-overlay .ft-keys kbd {
        background: rgba(30, 41, 59, 0.95);
        border: 1px solid #475569;
        border-bottom-width: 2px;
        color: #fde047;
        padding: 1px 5px;
        border-radius: 3px;
        font-family: inherit;
        font-weight: 800;
        font-size: 10px;
      }
      #fighter-overlay .ft-opp-nav {
        display: inline-flex;
        gap: 4px;
        margin-left: 6px;
      }
      #fighter-overlay .ft-opp-nav button {
        background: rgba(30, 41, 59, 0.95) !important;
        background-image: none !important;
        border: 1px solid #475569 !important;
        color: #fde047 !important;
        font-size: 10px;
        font-weight: 900;
        padding: 1px 6px;
        cursor: pointer;
        border-radius: 3px;
      }
      #fighter-overlay .ft-end-card {
        width: min(480px, 92%);
        text-align: center;
        padding: 24px 26px;
      }
      #fighter-overlay .ft-end-title {
        font-size: 30px;
        font-weight: 900;
        font-style: italic;
        letter-spacing: 1.5px;
        margin: 0 0 6px;
        background: linear-gradient(180deg, #fff 0%, #fde047 55%, #f97316 100%);
        -webkit-background-clip: text;
        -webkit-text-fill-color: transparent;
      }
      #fighter-overlay .ft-end-title.loss {
        background: linear-gradient(180deg, #fecdd3 0%, #fb7185 55%, #be123c 100%);
        -webkit-background-clip: text;
        -webkit-text-fill-color: transparent;
      }
    `;
    document.head.appendChild(st);
  }

  function renderOverlay() {
    injectFighterStyles();
    const ov = state.box?.querySelector("#fighter-overlay");
    if (!ov) return;
    if (state.phase === "fighting" || state.phase === "intro" || state.phase === "round_end") {
      ov.classList.add("hidden");
      return;
    }
    ov.classList.remove("hidden");
    const s = loadSave();
    state.save = s;
    const roster = visibleRoster(s.unlocked);
    const owned = (id) => s.unlocked.includes(id);
    const isHost = amIHost();
    const isP2 = amIP2();
    const esc = (v) => state.ctx?.esc ? state.ctx.esc(v) : String(v || "").replace(/[&<>"]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[m]));

    if (state.phase === "match_end") {
      const [p1, p2] = state.fighters;
      const p1Won = p1 && p1.roundsWon >= 2;
      const winner = p1Won ? p1 : p2;
      const iWon = state.mode === "online" ? (winner && winner.id === state.ctx?.me) : p1Won;
      const canNextArcade = state.mode === "arcade" && p1Won && state.arcadeStep < STAGES.length - 1;
      const clearedArcade = state.mode === "arcade" && p1Won && state.arcadeStep === STAGES.length - 1;
      const title = clearedArcade
        ? "👑 SEASON 1 CLEARED!"
        : state.mode === "local_2p"
          ? `🏆 ${esc(winner?.name || "PLAYER")} WINS!`
          : iWon
            ? "🏆 VICTORY!"
            : "💀 DEFEATED";
      ov.innerHTML = `<div class="ft-shell ft-end-card">
        <h3 class="ft-end-title ${iWon || state.mode === "local_2p" ? "" : "loss"}">${title}</h3>
        <p style="color:#cbd5e1;font-weight:700;margin:4px 0 14px;">
          ${esc(p1?.name)} <span style="color:#fde047;">${p1?.roundsWon}</span> — <span style="color:#38bdf8;">${p2?.roundsWon}</span> ${esc(p2?.name)}
        </p>
        ${state.mode === "online" && !isHost
          ? `<p style="color:#94a3b8;font-size:13px;">Waiting for Host (<b>${esc(state.p1Name)}</b>) to Rematch or return to Select...</p>`
          : `<div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
              ${canNextArcade ? `<button type="button" class="ft-btn fight" id="ft-next" style="font-size:14px;padding:8px 20px;">Next: ${STAGES[state.arcadeStep + 1].name} →</button>` : ""}
              <button type="button" class="ft-btn ${canNextArcade ? "" : "active"}" id="ft-rematch">Rematch</button>
              <button type="button" class="ft-btn" id="ft-lobby">Character Select</button>
            </div>`}
      </div>`;
      ov.querySelector("#ft-next")?.addEventListener("click", () => { state.arcadeStep += 1; startMatch("arcade"); });
      ov.querySelector("#ft-rematch")?.addEventListener("click", () => startMatch(state.mode));
      ov.querySelector("#ft-lobby")?.addEventListener("click", () => {
        state.phase = "lobby";
        state.p1Ready = false;
        state.p2Ready = false;
        renderOverlay();
        sendLobbyState();
      });
      return;
    }

    // Lobby / Arcade Character & Stage Select
    const mySelectedChar = (!isHost && state.mode === "online") ? state.p2Char : state.p1Char;
    const curStage = STAGES[state.stageIdx] || STAGES[0];
    const arcadeOppId = (() => {
      let oid = (STAGES[state.arcadeStep % STAGES.length] || STAGES[0]).opp;
      if (oid === state.p1Char && state.arcadeStep < STAGES.length - 1) oid = "astrella";
      return oid;
    })();
    const p1Hero = heroMeta(state.p1Char);
    const p2Hero = heroMeta(state.mode === "arcade" ? arcadeOppId : state.p2Char);
    const canPickChar = isHost || isP2;
    const p2CanSwitch = isHost && (state.mode === "vs_cpu" || state.mode === "local_2p");

    const statBars = (h) => {
      const pwr = Math.min(100, Math.round(((h.atk || 16) / 22) * 100));
      const spd = Math.min(100, Math.round(((h.speed || 255) / 310) * 100));
      const vit = Math.min(100, Math.round(((h.hp || 130) / 160) * 100));
      return `<div class="ft-stats">
        <span>PWR<span class="ft-bar"><i style="width:${pwr}%"></i></span></span>
        <span>SPD<span class="ft-bar"><i style="width:${spd}%"></i></span></span>
        <span>VIT<span class="ft-bar"><i style="width:${vit}%"></i></span></span>
      </div>`;
    };

    const p2Label = state.mode === "online"
      ? (state.p2User ? `P2 · ${esc(state.p2Name || displayName(state.p2User))}` : "P2 · OPEN SEAT")
      : state.mode === "arcade"
        ? (state.arcadeStep === STAGES.length - 1 ? "FINAL BOSS" : `STAGE ${state.arcadeStep + 1} RIVAL`)
        : state.mode === "local_2p"
          ? "PLAYER 2"
          : "CPU OPPONENT";

    const p1Badge = state.mode === "online"
      ? `<span class="ft-pill ${state.p1Ready ? "ready" : "host"}">${state.p1Ready ? "READY ✓" : "HOST"}</span>`
      : `<span class="ft-pill host">P1</span>`;

    const p2Badge = state.mode === "online"
      ? (state.p2User
          ? `<span class="ft-pill ${state.p2Ready ? "ready" : "wait"}">${state.p2Ready ? "READY ✓" : "PICKING"}</span>`
          : `<span class="ft-pill wait">OPEN</span>`)
      : p2CanSwitch
        ? `<span class="ft-opp-nav"><button type="button" id="ft-opp-prev" title="Previous P2">◀</button><button type="button" id="ft-opp-next" title="Next P2">▶</button></span>`
        : "";

    const p2CardBody = (state.mode === "online" && !state.p2User) ? `
      <div class="ft-fighter-card right" style="--accent:#475569;">
        <div style="flex:1;">
          <div class="ft-slot-tag">P2 · OPEN SEAT <span class="ft-pill wait">WAITING</span></div>
          <div class="ft-cname" style="color:#94a3b8;">CHALLENGER</div>
          <div class="ft-ctitle" style="color:#64748b;">Waiting for a player in the call...</div>
          ${!isHost && !isP2 ? `<button type="button" class="ft-btn cyan" id="ft-claim-p2" style="margin-top:6px;">Claim P2 Seat</button>` : ""}
        </div>
      </div>` : `
      <div class="ft-fighter-card right" style="--accent:${p2Hero.color};">
        <img class="ft-port" src="/portraits/${p2Hero.id}.png" alt="${p2Hero.name}">
        <div style="flex:1;min-width:0;">
          <div class="ft-slot-tag">${p2Badge} ${p2Label}</div>
          <div class="ft-cname">${p2Hero.name.toUpperCase()}</div>
          <div class="ft-ctitle">${p2Hero.title || ""}</div>
          <div class="ft-moves">${p2Hero.special} · ⚡ ${SUPER_NAMES[p2Hero.id] || ""}</div>
          ${statBars(p2Hero)}
        </div>
      </div>`;

    const stagesHtml = STAGES.map((st, i) => {
      const isCur = state.mode === "arcade" ? (i === state.arcadeStep) : (i === state.stageIdx);
      const canClick = isHost && state.mode !== "arcade";
      return `<button type="button" class="ft-stage-card ${isCur ? "active" : ""}" data-ft-stage="${i}" ${canClick ? "" : "disabled"} title="${st.name} — ${st.sub}">
        <img src="/fighter/stages/${st.file}" alt="${st.name}">
        <span class="ft-stage-lbl">${i + 1}. ${st.name}</span>
      </button>`;
    }).join("");

    ov.innerHTML = `<div class="ft-shell">
      <div class="ft-head">
        <span class="ft-logo">BEACON FIGHTER</span>
        <span class="ft-edition">NEO-KUROKAWA</span>
        <span class="ft-spacer"></span>
        <span class="ft-beacons" id="fighter-beacons">✦ ${s.beacons}</span>
        <button type="button" class="ft-btn" id="ft-shop">Shop</button>
        <button type="button" class="ft-btn" id="ft-controls">Controls</button>
      </div>

      ${isHost ? `
      <div class="ft-modes">
        <button type="button" class="ft-btn ${state.mode === "arcade" ? "active" : ""}" data-ft-mode="arcade">🏆 Season 1 Arcade</button>
        <button type="button" class="ft-btn ${state.mode === "vs_cpu" ? "active" : ""}" data-ft-mode="vs_cpu">⚔️ VS CPU</button>
        <button type="button" class="ft-btn ${state.mode === "online" ? "active" : ""}" data-ft-mode="online">🌐 2P Online${state.p2User ? " (2/2)" : ""}</button>
        <button type="button" class="ft-btn ${state.mode === "local_2p" ? "active" : ""}" data-ft-mode="local_2p">🎮 Local 2P</button>
      </div>` : `
      <div style="display:flex;justify-content:center;align-items:center;gap:10px;margin:10px 0 6px;font-size:12px;color:#94a3b8;">
        <span>🌐 Online Room · Hosted by <b style="color:#fff;">${esc(state.p1Name || displayName(state.ctx?.host))}</b></span>
        ${state.spectators.length ? `<span>👀 ${state.spectators.length} spectator${state.spectators.length > 1 ? "s" : ""}</span>` : ""}
        ${isP2 ? `<button type="button" class="ft-btn" id="ft-step-down" style="padding:3px 9px;font-size:10px;">Step Down</button>` : ""}
      </div>`}

      <div class="ft-vs-grid">
        <div class="ft-fighter-card" style="--accent:${p1Hero.color};">
          <img class="ft-port" src="/portraits/${p1Hero.id}.png" alt="${p1Hero.name}">
          <div style="flex:1;min-width:0;">
            <div class="ft-slot-tag">${state.mode === "online" ? `P1 · ${esc(state.p1Name || displayName(state.ctx?.host || state.ctx?.me))}` : "PLAYER 1"} ${p1Badge}</div>
            <div class="ft-cname">${p1Hero.name.toUpperCase()}</div>
            <div class="ft-ctitle">${p1Hero.title || ""}</div>
            <div class="ft-moves">${p1Hero.special} · ⚡ ${SUPER_NAMES[p1Hero.id] || ""}</div>
            ${statBars(p1Hero)}
          </div>
        </div>
        <div class="ft-vs-crest">VS</div>
        ${p2CardBody}
      </div>

      ${canPickChar ? `
      <div class="ft-roster">
        ${roster.map((c) => {
          const isSelP1 = state.p1Char === c.id;
          const isSelP2 = (state.mode !== "arcade" && state.p2Char === c.id && (state.mode !== "online" || !!state.p2User));
          return `<button type="button" class="ft-tile ${isSelP1 ? "sel-p1" : ""} ${isSelP2 ? "sel-p2" : ""} ${owned(c.id) ? "" : "locked"}" data-ft-char="${c.id}">
            ${isSelP1 ? `<span class="ft-badge">P1</span>` : ""}
            ${isSelP2 ? `<span class="ft-badge p2">P2</span>` : ""}
            <img src="/portraits/${c.id}.png" alt="${c.name}">
            <div class="ft-tile-name">${c.secret ? "👑 " : ""}${c.name}${owned(c.id) ? "" : " 🔒"}</div>
          </button>`;
        }).join("")}
      </div>` : `<p style="text-align:center;color:#94a3b8;font-size:12px;margin:8px 0;">👀 Spectating — you'll watch the match live once the Host starts.</p>`}

      <div class="ft-stages">${stagesHtml}</div>

      <div style="display:flex;gap:12px;justify-content:center;align-items:center;flex-wrap:wrap;">
        ${state.mode === "online" && isHost ? `
          <button type="button" class="ft-btn ${state.p1Ready ? "cyan" : ""}" id="ft-ready">${state.p1Ready ? "Ready ✓" : "Ready"}</button>
          <button type="button" class="ft-btn fight" id="ft-start" ${state.p2User ? "" : "disabled"}>
            ${state.p2User ? (state.p2Ready ? "⚔️ FIGHT! (P2 READY)" : "⚔️ FIGHT!") : "WAITING FOR P2..."}
          </button>
          ${state.spectators.length ? `<span style="font-size:11px;color:#94a3b8;">👀 ${state.spectators.length}</span>` : ""}
        ` : state.mode === "online" && isP2 ? `
          <button type="button" class="ft-btn ${state.p2Ready ? "cyan" : "active"}" id="ft-ready" style="padding:9px 24px;font-size:13px;">${state.p2Ready ? "READY ✓ (UNREADY)" : "READY UP!"}</button>
          <span style="font-size:12px;color:#94a3b8;">Waiting for Host to start...</span>
        ` : state.mode !== "online" ? `
          <button type="button" class="ft-btn fight" id="ft-start">⚔️ FIGHT!</button>
        ` : ""}
      </div>

      <div class="ft-keys">
        ${state.mode === "local_2p"
          ? `<span><b>P1:</b> <kbd>WASD</kbd> Move · <kbd>J</kbd> Light · <kbd>K</kbd> Heavy · <kbd>L</kbd> Spec · <kbd>U</kbd> Super · <kbd>L-Shift</kbd> Block</span>
             <span><b>P2:</b> <kbd>Arrows</kbd> Move · <kbd>Num1</kbd>/<kbd>,</kbd> Light · <kbd>Num2</kbd>/<kbd>.</kbd> Heavy · <kbd>Num3</kbd>/<kbd>/</kbd> Spec · <kbd>Num0</kbd>/<kbd>;</kbd> Super</span>`
          : `<span><kbd>A</kbd><kbd>D</kbd> Move</span>
             <span><kbd>W</kbd> Jump</span>
             <span><kbd>S</kbd> Crouch</span>
             <span><kbd>J</kbd> Light</span>
             <span><kbd>K</kbd> Heavy</span>
             <span><kbd>L</kbd> Special</span>
             <span><kbd>W</kbd>+<kbd>L</kbd> Anti-Air</span>
             <span><kbd>U</kbd> Super Art</span>
             <span><kbd>Shift</kbd> / Back Block</span>`}
      </div>
    </div>`;

    ov.querySelectorAll("[data-ft-mode]").forEach((b) => {
      b.onclick = () => {
        state.mode = b.dataset.ftMode;
        if (state.mode === "arcade") state.arcadeStep = 0;
        renderOverlay();
        sendLobbyState();
      };
    });
    ov.querySelectorAll("[data-ft-char]").forEach((b) => {
      b.onclick = () => {
        const cid = b.dataset.ftChar;
        if (!owned(cid)) {
          window.BeaconCosmetics?.openShop?.({ hero: cid, tab: "heroes" }, () => renderOverlay());
          return;
        }
        if (!isHost && state.mode === "online") {
          state.p2Char = cid;
          writeSave({ fighterChar: cid, selectedHero: cid });
          sendGuestUpdate("pick");
        } else {
          state.p1Char = cid;
          writeSave({ fighterChar: cid, selectedHero: cid });
          sendLobbyState();
        }
        renderOverlay();
      };
    });
    const cycleP2 = (delta) => {
      const all = getRoster();
      const idx = Math.max(0, all.findIndex((c) => c.id === state.p2Char));
      state.p2Char = all[(idx + delta + all.length) % all.length].id;
      renderOverlay();
    };
    ov.querySelector("#ft-opp-prev")?.addEventListener("click", () => cycleP2(-1));
    ov.querySelector("#ft-opp-next")?.addEventListener("click", () => cycleP2(1));
    ov.querySelectorAll("[data-ft-stage]").forEach((b) => {
      b.onclick = () => {
        if (!isHost || state.mode === "arcade") return;
        state.stageIdx = Number(b.dataset.ftStage);
        renderOverlay();
        sendLobbyState();
      };
    });
    ov.querySelector("#ft-ready")?.addEventListener("click", () => {
      if (isHost) {
        state.p1Ready = !state.p1Ready;
        sendLobbyState();
      } else if (isP2) {
        state.p2Ready = !state.p2Ready;
        sendGuestUpdate("ready");
      }
      renderOverlay();
    });
    ov.querySelector("#ft-claim-p2")?.addEventListener("click", () => {
      state.p2Char = state.save.fighterChar || "sakura";
      state.p2Ready = false;
      sendGuestUpdate("join");
    });
    ov.querySelector("#ft-step-down")?.addEventListener("click", () => {
      state.p2Ready = false;
      sendGuestUpdate("spectate");
    });
    ov.querySelector("#ft-shop")?.addEventListener("click", () => {
      window.BeaconCosmetics?.openShop?.({ hero: mySelectedChar }, () => renderOverlay());
    });
    ov.querySelector("#ft-controls")?.addEventListener("click", () => {
      window.BeaconInput?.openModal?.("fighter");
    });
    ov.querySelector("#ft-start")?.addEventListener("click", () => {
      if (state.mode === "online" && !state.p2User) return;
      if (state.mode === "arcade") state.arcadeStep = 0;
      startMatch(state.mode);
    });
  }

  function onKeyDown(e) {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code) && state.phase !== "lobby") {
      e.preventDefault();
    }
    state.keys.add(e.code);
  }
  function onKeyUp(e) { state.keys.delete(e.code); }

  function mount(box, ctx) {
    unmount();
    state.box = box;
    state.ctx = ctx;
    state.save = loadSave();
    state.p1Char = state.save.fighterChar || "renji";
    state.p1User = ctx?.host || ctx?.me || "host";
    state.p1Name = displayName(state.p1User);
    state.p1Ready = false;
    state.p2Ready = false;
    state.phase = "lobby";
    state.lastTs = 0;

    if (!amIHost()) {
      state.mode = "online";
      state.p2Char = state.save.fighterChar || "sakura";
    }

    box.innerHTML = `
      <div class="bomber-wrap">
        <div class="bomber-bar">
          <b>🥊 Beacon Fighter</b>
          <span class="grow"></span>
          ${amIHost() ? `<button type="button" class="ghost" id="ft-bar-lobby">Select</button>` : ""}
          ${ctx?.isHost
            ? `<button type="button" class="danger" id="ft-stop">Stop</button>`
            : `<button type="button" class="ghost" id="ft-leave">Leave</button>`}
        </div>
        <div class="bomber-stage" style="position:relative;display:flex;align-items:center;justify-content:center;background:#07090f;overflow:hidden;">
          <canvas id="fighter-cv" width="${W}" height="${H}" style="width:100%;height:100%;max-width:100%;max-height:100%;object-fit:contain;image-rendering:pixelated;"></canvas>
          <div id="fighter-overlay" class="bomber-overlay"></div>
        </div>
      </div>`;

    state.cv = box.querySelector("#fighter-cv");
    box.querySelector("#ft-bar-lobby")?.addEventListener("click", () => {
      state.phase = "lobby";
      state.p1Ready = false;
      state.p2Ready = false;
      renderOverlay();
      sendLobbyState();
    });
    box.querySelector("#ft-stop")?.addEventListener("click", () => ctx?.onStop?.());
    box.querySelector("#ft-leave")?.addEventListener("click", () => ctx?.onLeave?.());

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    renderOverlay();
    if (!amIHost()) sendGuestUpdate("join");
    else sendLobbyState();
    state.raf = requestAnimationFrame(loop);
  }

  function unmount() {
    if (state.raf) { cancelAnimationFrame(state.raf); state.raf = null; }
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.BeaconSfx?.stopBgm?.();
    state.box = null;
    state.cv = null;
    state.keys.clear();
  }

  function reset() {
    unmount();
    state.p2User = null;
    state.p2Name = "";
    state.p1Ready = false;
    state.p2Ready = false;
    state.spectators = [];
    state.remoteInp = {};
    state.remotePressed = {};
  }

  function handleMessage(d, ctx) {
    if (!d) return;
    if (ctx) state.ctx = ctx;
    const isHost = amIHost();

    if (isHost) {
      if (d.action === "join" && d.user && d.user !== state.ctx?.me) {
        if (!state.p2User || state.p2User === d.user) {
          state.p2User = d.user;
          state.p2Name = d.name || displayName(d.user);
          if (d.charId) state.p2Char = d.charId;
          state.p2Ready = !!d.ready;
          state.spectators = state.spectators.filter((u) => u !== d.user);
          if (state.phase === "lobby") state.mode = "online";
        } else if (!state.spectators.includes(d.user)) {
          state.spectators.push(d.user);
        }
        renderOverlay();
        if (state.phase === "lobby") sendLobbyState();
        else broadcastMatchState();
      } else if ((d.action === "pick" || d.action === "ready") && d.user && d.user === state.p2User) {
        if (d.charId) state.p2Char = d.charId;
        if (typeof d.ready === "boolean") state.p2Ready = d.ready;
        renderOverlay();
        sendLobbyState();
      } else if (d.action === "spectate" && d.user && d.user === state.p2User) {
        state.p2User = null;
        state.p2Name = "";
        state.p2Ready = false;
        if (!state.spectators.includes(d.user)) state.spectators.push(d.user);
        renderOverlay();
        sendLobbyState();
      } else if (d.action === "leave" && d.user) {
        removeUser(d.user);
      } else if (d.action === "input" && (!d.user || d.user === state.p2User)) {
        const inp = d.inp || {};
        state.remoteInp = inp;
        if (inp.jump) state.remotePressed.jump = true;
        if (inp.light) state.remotePressed.light = true;
        if (inp.heavy) state.remotePressed.heavy = true;
        if (inp.special) state.remotePressed.special = true;
        if (inp.super) state.remotePressed.super = true;
      }
      return;
    }

    // Guest / Spectator receives authoritative host updates
    if (d.action === "lobby") {
      state.phase = "lobby";
      state.mode = "online";
      state.stageIdx = Number(d.stageIdx || 0);
      state.p1User = d.p1User || d.host || state.p1User;
      state.p1Name = d.p1Name || displayName(state.p1User);
      if (d.p1Char) state.p1Char = d.p1Char;
      state.p1Ready = !!d.p1Ready;
      state.p2User = d.p2User || null;
      state.p2Name = d.p2Name || (state.p2User ? displayName(state.p2User) : "");
      if (d.p2Char) state.p2Char = d.p2Char;
      state.p2Ready = !!d.p2Ready;
      state.spectators = Array.isArray(d.spectators) ? d.spectators : [];
      state.awarded = false;
      window.BeaconSfx?.stopBgm?.();
      renderOverlay();
    } else if (d.action === "state") {
      const prevPhase = state.phase;
      state.phase = d.phase;
      state.mode = "online";
      state.round = d.round;
      state.timer = d.timer;
      state.stageIdx = d.stageIdx;
      state.bannerText = d.bannerText || "";
      state.bannerSub = d.bannerSub || "";
      if (typeof d.superFlash === "number") state.superFlash = d.superFlash;
      if (d.superFlashColor) state.superFlashColor = d.superFlashColor;
      if (typeof d.shake === "number") state.shake = d.shake;
      if (Array.isArray(d.fighters)) {
        state.fighters = d.fighters.map((rf, i) => {
          const prev = state.fighters[i];
          return {
            ...(prev || {}),
            ...rf,
            trailHp: prev ? Math.max(rf.hp, prev.trailHp ?? rf.hp) : rf.hp,
          };
        });
      }
      if (Array.isArray(d.projs)) state.projs = d.projs;
      if (Array.isArray(d.sparks)) state.sparks = d.sparks;
      if (Array.isArray(d.popups)) state.popups = d.popups;
      if (prevPhase === "lobby" && state.phase !== "lobby") {
        state.awarded = false;
        window.BeaconSfx?.startBgm?.("brawl");
        renderOverlay();
      } else if (state.phase === "match_end" && prevPhase !== "match_end") {
        const winner = state.fighters.find((f) => f.roundsWon >= 2);
        if (amIP2()) awardMatchBeacons(winner);
        else renderOverlay();
      } else if (state.phase === "lobby" && prevPhase !== "lobby") {
        renderOverlay();
      }
    }
  }

  function removeUser(u) {
    if (!u) return;
    let changed = false;
    if (state.p2User === u) {
      state.p2User = null;
      state.p2Name = "";
      state.p2Ready = false;
      changed = true;
      if (state.phase !== "lobby" && state.fighters[1]) {
        state.fighters[1].isBot = true;
        state.fighters[1].name = `${heroMeta(state.fighters[1].charId).name} (CPU)`;
        addPopup(W / 2, 160, "P2 DISCONNECTED — CPU TAKING OVER", "#fde047", true);
      }
    }
    if (state.spectators.includes(u)) {
      state.spectators = state.spectators.filter((s) => s !== u);
      changed = true;
    }
    if (changed) {
      if (state.phase === "lobby") {
        renderOverlay();
        sendLobbyState();
      } else {
        broadcastMatchState();
      }
    }
  }

  function pruneAbsent(presentSet) {
    if (!presentSet || !amIHost()) return;
    if (state.p2User && !presentSet.has(state.p2User)) removeUser(state.p2User);
    for (const sp of [...state.spectators]) {
      if (!presentSet.has(sp)) removeUser(sp);
    }
  }

  window.BeaconFighter = { mount, unmount, reset, handleMessage, removeUser, pruneAbsent };
})();
