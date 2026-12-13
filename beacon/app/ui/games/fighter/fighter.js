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
    mode: "arcade", // arcade | vs_cpu | online
    stageIdx: 0,
    arcadeStep: 0,
    p1Char: "renji",
    p2Char: "sakura",
    p2User: null, // remote peer username in 2P Online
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
    netTick: 0,
    awarded: false,
    save: loadSave(),
  };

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
      oppName = state.ctx?.profileOf?.(state.p2User)?.name || state.p2User;
      oppIsBot = false;
    }

    const me = state.ctx?.me || "player1";
    const myName = state.ctx?.profileOf?.(me)?.name || "Player 1";
    state.fighters = [
      makeFighter(0, me, myName, state.p1Char, false),
      makeFighter(1, oppIsBot ? "cpu" : state.p2User, oppName, oppId, oppIsBot),
    ];
    beginRound(true);
    window.BeaconSfx?.startBgm?.("brawl");
    renderOverlay();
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
      super: k.has("KeyF") || k.has("KeyR"),
    };
    if (consume) {
      for (const c of ["ArrowUp", "KeyW", "Space", "KeyJ", "KeyE", "KeyZ", "KeyK", "KeyQ", "KeyX", "KeyL", "KeyC", "KeyF", "KeyR"]) k.delete(c);
    }
    return inp;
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
      window.BeaconSfx?.play?.(winner.slot === 0 ? "win" : "lose");
    } else {
      state.phase = "round_end";
      window.BeaconSfx?.play?.("ko");
    }
  }

  function awardMatchBeacons(winner) {
    if (state.awarded) return;
    state.awarded = true;
    const p1Won = winner && winner.slot === 0;
    const isBoss = state.mode === "arcade" && state.stageIdx === STAGES.length - 1;
    const earned = p1Won ? (isBoss ? 140 : 45) : 12;
    state.save = loadSave();
    state.save.beacons += earned;
    if (p1Won) state.save.fighterWins = (state.save.fighterWins || 0) + 1;
    if (p1Won && isBoss) state.save.arcadeClears = (state.save.arcadeClears || 0) + 1;
    writeSave({ beacons: state.save.beacons, fighterWins: state.save.fighterWins, arcadeClears: state.save.arcadeClears });
    const badge = state.box?.querySelector("#fighter-beacons");
    if (badge) badge.textContent = `✦ ${state.save.beacons}`;
    state.ctx?.toast?.(`+${earned} ✦ Beacons earned${p1Won ? " (Victory!)" : ""}!`);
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

    const isHost = state.mode !== "online" || state.ctx?.isHost;
    if (isHost) {
      const inp1 = readLocalInput(true);
      const inp2 = p2.isBot ? computeAiInput(p2, p1, dt) : (state.remoteInp || {});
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
      if (state.mode === "online" && state.ctx?.isHost) {
        state.netTick += dt;
        if (state.netTick >= 0.04) {
          state.netTick = 0;
          state.ctx.sendApp({
            app: "fighter", action: "state", host: state.ctx.host,
            phase: state.phase, round: state.round, timer: Math.ceil(state.timer),
            stageIdx: state.stageIdx, bannerText: state.bannerText, bannerSub: state.bannerSub,
            fighters: state.fighters.map((f) => ({
              slot: f.slot, charId: f.charId, name: f.name, x: Math.round(f.x), y: Math.round(f.y),
              dir: f.dir, hp: f.hp, maxHp: f.maxHp, superMeter: f.superMeter, roundsWon: f.roundsWon,
              action: f.action, atkKind: f.atkKind, atkTimer: f.atkTimer, atkDur: f.atkDur,
              blocking: f.blocking, crouching: f.crouching, grounded: f.grounded, knockTimer: f.knockTimer,
            })),
            projs: state.projs.map((pr) => ({ charId: pr.charId, x: Math.round(pr.x), y: Math.round(pr.y), vx: Math.round(pr.vx) })),
          });
        }
      }
    } else if (state.mode === "online") {
      // Guest sends inputs to host
      state.netTick += dt;
      if (state.netTick >= 0.04) {
        state.netTick = 0;
        state.ctx.sendApp({ app: "fighter", action: "input", host: state.ctx.host, inp: readLocalInput(true) });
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

    // 7. Center Round / K.O. Banner
    if (state.bannerTimer > 0 && state.bannerText) {
      c.save();
      c.textAlign = "center";
      c.font = "900 54px sans-serif";
      c.lineWidth = 8;
      c.strokeStyle = "#090b14";
      c.strokeText(state.bannerText, W / 2, H * 0.44);
      c.fillStyle = "#fde047";
      c.fillText(state.bannerText, W / 2, H * 0.44);
      if (state.bannerSub) {
        c.font = "800 18px sans-serif";
        c.lineWidth = 5;
        c.strokeText(state.bannerSub, W / 2, H * 0.44 + 34);
        c.fillStyle = "#ffffff";
        c.fillText(state.bannerSub, W / 2, H * 0.44 + 34);
      }
      c.restore();
    }
  }

  function drawArcadeHud(c, now) {
    const [p1, p2] = state.fighters;
    const h1 = heroMeta(p1.charId);
    const h2 = heroMeta(p2.charId);
    const barW = 350, barH = 22, barY = 24;

    // Portraits
    const drawPort = (charId, x, y, color) => {
      c.fillStyle = "#0f1322";
      c.fillRect(x, y, 52, 52);
      const pim = window.BeaconCosmetics?.getPortrait?.(charId);
      if (pim && pim.complete && pim.naturalWidth) c.drawImage(pim, x, y, 52, 52);
      c.strokeStyle = color; c.lineWidth = 2.5;
      c.strokeRect(x, y, 52, 52);
    };
    drawPort(p1.charId, 16, 14, h1.color);
    drawPort(p2.charId, W - 68, 14, h2.color);

    // P1 Health Bar (drains left-to-right toward center)
    const p1x = 76;
    c.fillStyle = "rgba(10,12,22,0.85)"; c.fillRect(p1x, barY, barW, barH);
    const t1 = Math.max(0, p1.trailHp / p1.maxHp) * barW;
    const v1 = Math.max(0, p1.hp / p1.maxHp) * barW;
    c.fillStyle = "#ef4444"; c.fillRect(p1x + (barW - t1), barY, t1, barH);
    c.fillStyle = "#22c55e"; c.fillRect(p1x + (barW - v1), barY, v1, barH);
    c.strokeStyle = "#e2e8f0"; c.lineWidth = 2; c.strokeRect(p1x, barY, barW, barH);

    // P2 Health Bar (drains right-to-left toward center)
    const p2x = W - 76 - barW;
    c.fillStyle = "rgba(10,12,22,0.85)"; c.fillRect(p2x, barY, barW, barH);
    const t2 = Math.max(0, p2.trailHp / p2.maxHp) * barW;
    const v2 = Math.max(0, p2.hp / p2.maxHp) * barW;
    c.fillStyle = "#ef4444"; c.fillRect(p2x, barY, t2, barH);
    c.fillStyle = "#22c55e"; c.fillRect(p2x, barY, v2, barH);
    c.strokeStyle = "#e2e8f0"; c.lineWidth = 2; c.strokeRect(p2x, barY, barW, barH);

    // Timer Box
    c.fillStyle = "rgba(10,12,22,0.92)";
    c.beginPath(); c.roundRect(W / 2 - 32, 14, 64, 44, 8); c.fill();
    c.strokeStyle = "#fde047"; c.lineWidth = 2; c.stroke();
    c.font = "900 26px sans-serif"; c.textAlign = "center"; c.fillStyle = "#fde047";
    c.fillText(String(Math.ceil(state.timer)).padStart(2, "0"), W / 2, 45);

    // Names & Round Win Pips
    c.font = "800 13px sans-serif";
    c.textAlign = "left"; c.fillStyle = "#fff";
    c.fillText(`${p1.name}  ${"★".repeat(p1.roundsWon)}${"☆".repeat(Math.max(0, 2 - p1.roundsWon))}`, p1x, barY + barH + 17);
    c.textAlign = "right";
    c.fillText(`${"☆".repeat(Math.max(0, 2 - p2.roundsWon))}${"★".repeat(p2.roundsWon)}  ${p2.name}`, p2x + barW, barY + barH + 17);

    // Bottom Super Art Gauges
    const drawSuper = (f, h, x, alignRight) => {
      const sw = 240, sh = 12, sy = H - 28;
      c.fillStyle = "rgba(10,12,22,0.85)"; c.fillRect(x, sy, sw, sh);
      const fill = (Math.min(100, f.superMeter) / 100) * sw;
      const ready = f.superMeter >= 100;
      c.fillStyle = ready ? (Math.floor(now / 150) % 2 === 0 ? "#fde047" : "#ffffff") : h.color;
      c.fillRect(alignRight ? x + (sw - fill) : x, sy, fill, sh);
      c.strokeStyle = ready ? "#fde047" : "#475569"; c.lineWidth = 1.5; c.strokeRect(x, sy, sw, sh);
      c.font = "800 11px sans-serif";
      c.textAlign = alignRight ? "right" : "left";
      c.fillStyle = ready ? "#fde047" : "#cbd5e1";
      c.fillText(ready ? "⚡ SUPER MAX [F]" : `SUPER ${Math.floor(f.superMeter)}%`, alignRight ? x + sw : x, sy - 5);
    };
    drawSuper(p1, h1, 20, false);
    drawSuper(p2, h2, W - 260, true);
  }

  function loop(ts) {
    if (!state.box) return;
    const dt = state.lastTs ? Math.min(0.05, (ts - state.lastTs) / 1000) : 0.016;
    state.lastTs = ts;
    step(dt);
    render(ts);
    state.raf = requestAnimationFrame(loop);
  }

  function renderOverlay() {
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

    if (state.phase === "match_end") {
      const [p1, p2] = state.fighters;
      const p1Won = p1 && p1.roundsWon >= 2;
      const canNextArcade = state.mode === "arcade" && p1Won && state.arcadeStep < STAGES.length - 1;
      const clearedArcade = state.mode === "arcade" && p1Won && state.arcadeStep === STAGES.length - 1;
      ov.innerHTML = `<div class="bomber-card">
        <h3>${clearedArcade ? "👑 SEASON 1 ARCADE CLEARED!" : p1Won ? "🏆 VICTORY!" : "💀 DEFEATED"}</h3>
        <p class="muted">${p1?.name} (${p1?.roundsWon}) vs ${p2?.name} (${p2?.roundsWon})</p>
        <div style="display:flex;gap:10px;justify-content:center;margin-top:14px;flex-wrap:wrap;">
          ${canNextArcade ? `<button type="button" class="primary" id="ft-next">Next Stage (${STAGES[state.arcadeStep + 1].name}) →</button>` : ""}
          <button type="button" class="${canNextArcade ? "ghost" : "primary"}" id="ft-rematch">Rematch</button>
          <button type="button" class="ghost" id="ft-lobby">Character Select</button>
        </div>
      </div>`;
      ov.querySelector("#ft-next")?.addEventListener("click", () => { state.arcadeStep += 1; startMatch("arcade"); });
      ov.querySelector("#ft-rematch")?.addEventListener("click", () => startMatch(state.mode));
      ov.querySelector("#ft-lobby")?.addEventListener("click", () => { state.phase = "lobby"; renderOverlay(); });
      return;
    }

    // Lobby / Character & Stage Select
    const myHero = heroMeta(state.p1Char);
    const curStage = STAGES[state.stageIdx] || STAGES[0];
    ov.innerHTML = `<div class="bomber-card wide" style="max-width:780px;">
      <div class="bomber-card-head">
        <b>🥊 Beacon Fighter</b>
        <span class="bomber-beacons" id="fighter-beacons">✦ ${s.beacons}</span>
        <button type="button" class="ghost" id="ft-shop">Shop</button>
        <button type="button" class="ghost" id="ft-controls">Controls</button>
      </div>
      <div style="display:flex;gap:8px;justify-content:center;margin:8px 0;flex-wrap:wrap;">
        <button type="button" class="${state.mode === "arcade" ? "primary" : "ghost"}" data-ft-mode="arcade">🏆 Season 1 Arcade (7 Stages)</button>
        <button type="button" class="${state.mode === "vs_cpu" ? "primary" : "ghost"}" data-ft-mode="vs_cpu">⚔️ VS CPU</button>
      </div>
      <div class="brawl-char-strip" style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin:10px 0;">
        ${roster.map((c) => `<button type="button" class="brawl-char ${state.p1Char === c.id ? "sel" : ""} ${owned(c.id) ? "" : "locked"}" data-ft-char="${c.id}">
          <img src="/portraits/${c.id}.png" alt="${c.name}" style="width:52px;height:52px;border-radius:6px;display:block;">
          <small>${c.secret ? "👑 " : ""}${c.name}${owned(c.id) ? "" : ` 🔒`}</small>
        </button>`).join("")}
      </div>
      <p class="muted" style="text-align:center;margin:4px 0 10px;">
        <b style="color:${myHero.color}">${myHero.name}</b> — ${myHero.special} · ${SPECIAL2_NAMES[myHero.id] || ""} · ⚡ ${SUPER_NAMES[myHero.id] || ""}
      </p>
      ${state.mode === "vs_cpu" ? `
        <div style="display:flex;gap:10px;justify-content:center;align-items:center;flex-wrap:wrap;margin-bottom:10px;">
          <label class="muted">Opponent:
            <select id="ft-opp" style="background:#181c2c;color:#fff;border:1px solid #2e3650;border-radius:6px;padding:4px 8px;">
              ${getRoster().map((c) => `<option value="${c.id}" ${state.p2Char === c.id ? "selected" : ""}>${c.name}</option>`).join("")}
            </select>
          </label>
          <label class="muted">Stage:
            <select id="ft-stage" style="background:#181c2c;color:#fff;border:1px solid #2e3650;border-radius:6px;padding:4px 8px;">
              ${STAGES.map((st, i) => `<option value="${i}" ${state.stageIdx === i ? "selected" : ""}>${i + 1}. ${st.name}</option>`).join("")}
            </select>
          </label>
        </div>
      ` : `<p class="muted" style="text-align:center;margin:0 0 10px;">Next Stage: <b>${curStage.name}</b> (${curStage.sub})</p>`}
      <div style="text-align:center;">
        <button type="button" class="primary" id="ft-start" style="padding:10px 28px;font-size:15px;">FIGHT!</button>
      </div>
      <p class="muted" style="text-align:center;font-size:11px;margin-top:8px;">
        Move: A/D or ←/→ · Jump: W/↑/Space · Crouch: S/↓ · Block: Shift or Hold Back · Light: J/E · Heavy: K/Q · Special: L/C (Up+Special = Anti-Air) · Super: F/R
      </p>
    </div>`;

    ov.querySelectorAll("[data-ft-mode]").forEach((b) => {
      b.onclick = () => { state.mode = b.dataset.ftMode; if (state.mode === "arcade") state.arcadeStep = 0; renderOverlay(); };
    });
    ov.querySelectorAll("[data-ft-char]").forEach((b) => {
      b.onclick = () => {
        const cid = b.dataset.ftChar;
        if (!owned(cid)) {
          window.BeaconCosmetics?.openShop?.({ hero: cid, tab: "heroes" }, () => renderOverlay());
          return;
        }
        state.p1Char = cid;
        writeSave({ fighterChar: cid, selectedHero: cid });
        renderOverlay();
      };
    });
    ov.querySelector("#ft-opp")?.addEventListener("change", (e) => { state.p2Char = e.target.value; });
    ov.querySelector("#ft-stage")?.addEventListener("change", (e) => { state.stageIdx = Number(e.target.value); });
    ov.querySelector("#ft-shop")?.addEventListener("click", () => {
      window.BeaconCosmetics?.openShop?.({ hero: state.p1Char }, () => renderOverlay());
    });
    ov.querySelector("#ft-controls")?.addEventListener("click", () => {
      window.BeaconInput?.openModal?.("fighter");
    });
    ov.querySelector("#ft-start")?.addEventListener("click", () => {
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
    state.phase = "lobby";
    state.lastTs = 0;

    box.innerHTML = `
      <div class="bomber-wrap">
        <div class="bomber-bar">
          <b>🥊 Beacon Fighter</b>
          <span class="grow"></span>
          <button type="button" class="ghost" id="ft-bar-lobby">Select</button>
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
    box.querySelector("#ft-bar-lobby")?.addEventListener("click", () => { state.phase = "lobby"; renderOverlay(); });
    box.querySelector("#ft-stop")?.addEventListener("click", () => ctx?.onStop?.());
    box.querySelector("#ft-leave")?.addEventListener("click", () => ctx?.onLeave?.());

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    renderOverlay();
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

  function reset() { unmount(); }

  function handleMessage(d) {
    if (!d) return;
    if (d.action === "input" && state.ctx?.isHost) {
      state.remoteInp = d.inp || {};
    } else if (d.action === "state" && !state.ctx?.isHost) {
      state.phase = d.phase;
      state.round = d.round;
      state.timer = d.timer;
      state.stageIdx = d.stageIdx;
      state.bannerText = d.bannerText || "";
      state.bannerSub = d.bannerSub || "";
      if (Array.isArray(d.fighters)) {
        state.fighters = d.fighters.map((rf, i) => ({ ...(state.fighters[i] || {}), ...rf, trailHp: rf.hp }));
      }
      if (Array.isArray(d.projs)) state.projs = d.projs;
    }
  }

  function removeUser(u) { if (state.p2User === u) state.p2User = null; }
  function pruneAbsent() {}

  window.BeaconFighter = { mount, unmount, reset, handleMessage, removeUser, pruneAbsent };
})();
