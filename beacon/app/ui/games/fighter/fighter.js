// Beacon Fighter — 32-Bit Arcade 1v1 Fighting Game (VS CPU, Season 1 Arcade Story, 2P Online)
// Uses unified Nano Banana 3 hero atlases (11 rows), 32-bit projectile/hit VFX, and 7 Season 1 stages.
(function () {
  const W = 960;
  const H = 540;
  const GROUND_Y = 482;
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

  // Each stage has its own soundtrack (keys of BGM_FILES in sfx.js)
  const STAGE_BGM = {
    cinder_ward: "rooftop", kurogane_dojo: "shrine", ash_veil_roofs: "brawl", lantern_bunker: "lab",
    foundry_pit: "volcano", time_scar: "military", the_loom: "voss",
  };
  function stageBgm() { return STAGE_BGM[(STAGES[state.stageIdx] || STAGES[0]).id] || "brawl"; }

  const SPECIAL2_NAMES = {
    renji: "Rising Ember", sakura: "Blossom Spiral", kuro: "Shadow Blink", volt: "Valkyrie Rise",
    ignis: "Volcano Fist", chrono: "Phase Rewind", astrella: "Celestial Pillar", voss: "Loom Spire", takeda: "Spirit Palm",
  };
  const SUPER_NAMES = {
    renji: "CINDER-WARD OVERDRIVE", sakura: "KUROGANE STORM", kuro: "ASH-VEIL EXECUTION", volt: "OVERCLOCK RAILBEAM",
    ignis: "CINDER CATACLYSM", chrono: "CHRONOS FRACTURE", astrella: "ECLIPSE CONVERGENCE", voss: "THE HOLLOWING", takeda: "HOLLOW ECHO",
  };
  const RUSH_SPECIAL_HEROES = new Set(["renji", "ignis", "takeda"]);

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
    screen: "mode", // mode | char_select
    mode: "arcade", // arcade | vs_cpu | online | local_2p
    stageIdx: 0,
    arcadeStep: 0,
    p1Char: "renji",
    p2Char: "sakura",
    p1User: null,
    p1Name: "Player 1",
    p1Ready: false,
    p1Streak: 0,
    p2User: null, // remote peer username in 2P Online
    p2Name: "",
    p2Ready: false,
    queue: [],      // [{ user, name, charId }] waiting for next seat
    spectators: [], // [{ user, name }] watching without queuing
    settings: {
      queueMode: true,    // joiners start as spectators & must click to join seat/queue
      winnerStays: true,  // winner stays in P1, loser rotates to back of queue
      roundsToWin: 2,     // 1 (BO1) | 2 (BO3) | 3 (BO5)
      roundTime: 99,      // 60 | 99 | 0 (Infinite)
      startSuper: 0,      // 0 | 50 | 100
    },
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
    remoteInps: {}, // user -> { held, pressed }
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

  function myUserId() {
    return state.ctx?.me || state.ctx?.myId || "local";
  }

  function amIP1() {
    return state.mode === "online" ? (!!state.p1User && state.p1User === myUserId()) : true;
  }

  function amIP2() {
    return state.mode === "online" && !!state.p2User && state.p2User === myUserId();
  }

  function amISeated() {
    return state.mode !== "online" || amIP1() || amIP2();
  }

  function myQueueIndex() {
    const me = myUserId();
    return state.queue.findIndex((q) => q.user === me);
  }

  function fillOpenSeats() {
    if (!amIHost()) return;
    while ((!state.p1User || !state.p2User) && state.queue.length > 0) {
      const next = state.queue.shift();
      if (!state.p1User) {
        state.p1User = next.user;
        state.p1Name = next.name || displayName(next.user);
        state.p1Char = next.charId || "renji";
        state.p1Ready = false;
        state.p1Streak = 0;
      } else if (!state.p2User) {
        state.p2User = next.user;
        state.p2Name = next.name || displayName(next.user);
        state.p2Char = next.charId || "sakura";
        state.p2Ready = false;
      }
    }
  }

  function joinQueueOrSeat(user, name, charId) {
    if (!user) return;
    const nm = name || displayName(user);
    const ch = charId || "renji";
    state.spectators = state.spectators.filter((sp) => sp.user !== user);
    if (state.p1User === user) {
      state.p1Name = nm;
      if (charId) state.p1Char = ch;
      return;
    }
    if (state.p2User === user) {
      state.p2Name = nm;
      if (charId) state.p2Char = ch;
      return;
    }
    const existing = state.queue.find((q) => q.user === user);
    if (existing) {
      existing.name = nm;
      if (charId) existing.charId = ch;
    } else if (!state.p1User) {
      state.p1User = user;
      state.p1Name = nm;
      state.p1Char = ch;
      state.p1Ready = false;
      state.p1Streak = 0;
    } else if (!state.p2User) {
      state.p2User = user;
      state.p2Name = nm;
      state.p2Char = ch;
      state.p2Ready = false;
    } else {
      state.queue.push({ user, name: nm, charId: ch });
    }
  }

  function moveToSpectators(user, name) {
    if (!user) return;
    const nm = name || displayName(user);
    if (state.p1User === user) {
      state.p1User = null;
      state.p1Name = "";
      state.p1Ready = false;
      state.p1Streak = 0;
    }
    if (state.p2User === user) {
      state.p2User = null;
      state.p2Name = "";
      state.p2Ready = false;
    }
    state.queue = state.queue.filter((q) => q.user !== user);
    if (!state.spectators.some((sp) => sp.user === user)) {
      state.spectators.push({ user, name: nm });
    }
    fillOpenSeats();
  }

  function rotateWinnerStaysOn(winnerSlot) {
    if (!amIHost() || state.mode !== "online" || !state.settings.winnerStays) return;
    const p1Win = winnerSlot === 0;
    const winUser = p1Win ? state.p1User : state.p2User;
    const winName = p1Win ? state.p1Name : state.p2Name;
    const winChar = p1Win ? state.p1Char : state.p2Char;
    const loseUser = p1Win ? state.p2User : state.p1User;
    const loseName = p1Win ? state.p2Name : state.p1Name;
    const loseChar = p1Win ? state.p2Char : state.p1Char;

    state.p1Streak = p1Win ? (state.p1Streak || 0) + 1 : 1;
    state.p1User = winUser;
    state.p1Name = winName;
    state.p1Char = winChar;
    state.p1Ready = false;

    if (state.queue.length > 0) {
      if (loseUser) state.queue.push({ user: loseUser, name: loseName, charId: loseChar });
      const next = state.queue.shift();
      state.p2User = next.user;
      state.p2Name = next.name || displayName(next.user);
      state.p2Char = next.charId || "sakura";
    } else {
      state.p2User = loseUser;
      state.p2Name = loseName;
      state.p2Char = loseChar;
    }
    state.p2Ready = false;
  }

  function sendLobbyState() {
    if (!amIHost() || !state.ctx?.sendApp) return;
    state.ctx.sendApp({
      app: "fighter",
      action: "lobby",
      host: state.ctx.host || state.ctx.me,
      screen: state.screen,
      mode: state.mode,
      stageIdx: state.stageIdx,
      settings: { ...state.settings },
      p1User: state.p1User,
      p1Name: state.p1User ? (state.p1Name || displayName(state.p1User)) : "",
      p1Char: state.p1Char,
      p1Ready: state.p1Ready,
      p1Streak: state.p1Streak,
      p2User: state.p2User,
      p2Name: state.p2User ? (state.p2Name || displayName(state.p2User)) : "",
      p2Char: state.p2Char,
      p2Ready: state.p2Ready,
      queue: state.queue,
      spectators: state.spectators,
    });
  }

  function sendGuestUpdate(action = "join", extra = {}) {
    if (amIHost() || !state.ctx?.sendApp) return;
    const myChar = amIP1() ? state.p1Char : (amIP2() ? state.p2Char : (state.save.fighterChar || "renji"));
    const myReady = amIP1() ? state.p1Ready : state.p2Ready;
    state.ctx.sendApp({
      app: "fighter",
      action,
      host: state.ctx.host,
      user: state.ctx.me,
      name: displayName(state.ctx.me),
      charId: extra.charId || myChar,
      ready: typeof extra.ready === "boolean" ? extra.ready : myReady,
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
      settings: { ...state.settings },
      round: state.round,
      timer: state.settings.roundTime === 0 ? 0 : Math.ceil(state.timer),
      stageIdx: state.stageIdx,
      p1User: state.p1User,
      p2User: state.p2User,
      p1Streak: state.p1Streak,
      queue: state.queue,
      spectators: state.spectators,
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
    if (!state.vfxParticles) state.vfxParticles = [];
    const pack = window.BeaconCosmetics?.getVfxPack?.();
    if (pack && pack.id !== "classic") {
      window.BeaconCosmetics.spawnVfxBurst(state.vfxParticles, x, y, { count: size >= 90 ? 14 : 8, speed: 210, life: 0.36, size: 4.5 });
    }
  }

  function addPopup(x, y, text, color, big = false) {
    state.popups.push({ x, y, text, color: color || "#fff", big, life: 0.95, max: 0.95 });
  }

  function startMatch(mode) {
    state.mode = mode || state.mode;
    state.save = loadSave();
    if (state.mode !== "online") {
      state.p1Char = state.save.fighterChar || state.p1Char || "renji";
    }
    state.awarded = false;
    state.round = 1;

    let p1Id = myUserId();
    let p1Name = displayName(p1Id);
    let p1IsBot = false;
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
    } else if (state.mode === "online") {
      p1Id = state.p1User || myUserId();
      p1Name = state.p1User ? (state.p1Name || displayName(state.p1User)) : `${heroMeta(state.p1Char).name} (CPU)`;
      p1IsBot = !state.p1User;
      oppName = state.p2User ? (state.p2Name || displayName(state.p2User)) : `${heroMeta(oppId).name} (CPU)`;
      oppIsBot = !state.p2User;
    } else if (state.mode === "local_2p") {
      oppName = "Player 2";
      oppIsBot = false;
    }

    state.remoteInps = {};
    state.fighters = [
      makeFighter(0, p1Id, p1Name, state.p1Char, p1IsBot),
      makeFighter(1, oppIsBot ? "cpu" : (state.mode === "online" ? state.p2User : "player2"), oppName, oppId, oppIsBot),
    ];
    beginRound(true);
    window.BeaconSfx?.startBgm?.(stageBgm());
    // Final boss: Voss speaks before the countdown
    if (state.mode === "arcade" && state.stageIdx === STAGES.length - 1) startStory();
    renderOverlay();
    broadcastMatchState();
  }

  function beginRound(resetSuper = false) {
    state.projs = [];
    state.sparks = [];
    state.popups = [];
    state.timer = state.settings.roundTime === 0 ? 999 : (state.settings.roundTime || 99);
    state.hitstop = 0;
    state.shake = 0;
    state.superFlash = 0;
    for (const f of state.fighters) {
      f.x = f.slot === 0 ? 270 : W - 270;
      f.y = 0; f.vx = 0; f.vy = 0;
      f.dir = f.slot === 0 ? 1 : -1;
      f.hp = f.maxHp; f.trailHp = f.maxHp;
      if (resetSuper) f.superMeter = state.mode === "arcade" ? 0 : (state.settings.startSuper || 0);
      f.grounded = true; f.crouching = false; f.blocking = false;
      f.action = "idle"; f.atkKind = ""; f.atkTimer = 0; f.atkDur = 0; f.atkHitDone = false;
      f.hitStun = 0; f.knockTimer = 0; f.invuln = 0; f.comboCount = 0; f.comboTimer = 0; f.won = false; f._vStart = 0;
    }
    state.phase = "intro";
    state.bannerText = "3";
    state.bannerSub = `ROUND ${state.round} · ${STAGES[state.stageIdx].name.toUpperCase()}`;
    state.bannerTimer = 3.4;
    window.BeaconSfx?.play?.("round");
  }

  // ---- Voss pre-fight dialogue (arcade final boss) ----
  function vossStory(heroName) {
    return [
      { who: "KAELEN VOSS", color: "#a855f7", text: "You followed the violet beam all the way to the Loom. Every thread of Neo-Kurokawa runs through these hands." },
      { who: heroName.toUpperCase(), color: "#fde047", text: "Neo-Kurokawa isn't yours to weave, Voss. Give back what you stole from the Vault." },
      { who: "KAELEN VOSS", color: "#a855f7", text: "Stole? I only gathered what the city threw away. Voices, seconds, people. The Hollowing was never an ending. It is a pattern." },
      { who: heroName.toUpperCase(), color: "#fde047", text: "Then I'll cut the pattern, one thread at a time." },
      { who: "KAELEN VOSS", color: "#a855f7", text: "Then come. Let the Phase-Weave show you what a Beacon looks like when it goes out." },
    ];
  }
  function startStory() {
    const me = state.fighters[0];
    state.story = { lines: vossStory(heroMeta(me.charId).name), idx: 0, t: 0 };
    state.phase = "story";
    state.bannerTimer = 0;
  }
  function advanceStory() {
    if (!state.story) return;
    state.story.idx += 1;
    state.story.t = 0;
    if (state.story.idx >= state.story.lines.length) {
      state.story = null;
      state.phase = "intro";
      state.bannerText = "3";
      state.bannerTimer = 3.4;
      window.BeaconSfx?.play?.("round");
    }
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
        throw: k.has("KeyG"),
        super: k.has("KeyU") || k.has("KeyF") || k.has("KeyR"),
      };
      if (consume) {
        for (const c of ["KeyW", "KeyJ", "KeyE", "KeyK", "KeyQ", "KeyL", "KeyC", "KeyU", "KeyF", "KeyR", "KeyG"]) k.delete(c);
      }
      return inp;
    }
    if (window.BeaconInput) {
      const p = window.BeaconInput.poll("fighter", state.keys, consume);
      const superCombo = (p.pressed.heavy && p.held.special) || (p.pressed.special && p.held.heavy)
        || (p.pressed.light && p.held.heavy) || (p.pressed.heavy && p.held.light);
      return {
        left: !!p.held.left,
        right: !!p.held.right,
        up: !!p.held.up,
        jump: !!p.pressed.up,
        down: !!p.held.down,
        block: !!p.held.block,
        light: !superCombo && !!p.pressed.light,
        heavy: !superCombo && !!p.pressed.heavy,
        special: !superCombo && !!p.pressed.special,
        throw: !!p.pressed.throw,
        super: !!p.pressed.super || superCombo,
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
      throw: k.has("KeyG") || k.has("KeyV"),
      super: k.has("KeyU") || k.has("KeyF") || k.has("KeyR"),
    };
    if (consume) {
      for (const c of ["ArrowUp", "KeyW", "Space", "KeyJ", "KeyE", "KeyZ", "KeyK", "KeyQ", "KeyX", "KeyL", "KeyC", "KeyU", "KeyF", "KeyR", "KeyG", "KeyV"]) k.delete(c);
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
      throw: k.has("Numpad4") || k.has("Backslash"),
      super: k.has("Numpad0") || k.has("Semicolon"),
    };
    if (consume) {
      for (const c of ["ArrowUp", "Numpad1", "Comma", "Numpad2", "Period", "Numpad3", "Slash", "Numpad0", "Semicolon", "Numpad4", "Backslash"]) k.delete(c);
    }
    return inp;
  }

  function consumeRemoteInput(user) {
    const slot = user && state.remoteInps[user];
    if (!slot) return { left: false, right: false, up: false, down: false, block: false, jump: false, light: false, heavy: false, special: false, throw: false, super: false };
    const base = slot.held || {};
    const pr = slot.pressed || {};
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
      throw: !!pr.throw || !!base.throw,
      super: !!pr.super || !!base.super,
    };
    slot.pressed = {};
    base.jump = false; base.light = false; base.heavy = false; base.special = false; base.throw = false; base.super = false;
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

    const inp = { left: false, right: false, up: false, jump: false, down: false, block: false, light: false, heavy: false, special: false, throw: false, super: false };
    const towardLeft = dx < 0;

    // Incoming projectile defense
    const threatProj = state.projs.find((pr) => pr.owner !== bot.slot && Math.abs(pr.x - bot.x) < 150 && Math.sign(pr.vx) === Math.sign(bot.x - pr.x));
    if (threatProj && Math.random() < 0.65) {
      if (Math.random() < 0.45 && bot.grounded) inp.jump = true;
      else inp.block = true;
      return inp;
    }

    if (foe.atkKind === "throw" && dist < 140 && bot.grounded && Math.random() < 0.02 + diff * 0.03) {
      inp.throw = true;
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
        else if (atkR < 0.195 && bot.grounded) inp.throw = true;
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
    light:    { dur: 0.28, activeAt: 0.10, range: 142, dmg: 68,  kb: 170, stun: 0.24, hitLow: false, knock: false, meter: 10 },
    heavy:    { dur: 0.48, activeAt: 0.20, range: 176, dmg: 128, kb: 290, stun: 0.36, hitLow: false, knock: false, meter: 16 },
    sweep:    { dur: 0.44, activeAt: 0.16, range: 172, dmg: 96,  kb: 210, stun: 0.32, hitLow: true,  knock: true,  meter: 14 },
    air:      { dur: 0.36, activeAt: 0.12, range: 148, dmg: 92,  kb: 200, stun: 0.28, hitLow: false, knock: false, meter: 12 },
    special1: { dur: 0.48, activeAt: 0.18, range: 184, dmg: 118, kb: 280, stun: 0.34, hitLow: false, knock: false, meter: 14 },
    special2: { dur: 0.54, activeAt: 0.14, range: 158, dmg: 138, kb: 260, stun: 0.40, hitLow: false, knock: false, launch: true, meter: 16 },
    throw:    { dur: 0.66, activeAt: 0.36, range: 112, dmg: 104, kb: 300, stun: 0.5,  hitLow: false, knock: true,  meter: 14 },
    slam:     { dur: 1.2,  activeAt: 99,   range: 96,  dmg: 124, kb: 180, stun: 0.5,  hitLow: false, knock: true,  meter: 14 },
    super:    { dur: 0.78, activeAt: 0.26, range: 268, dmg: 260, kb: 440, stun: 0.52, hitLow: false, knock: true,  meter: 0 },
  };

  function applyDamage(attacker, defender, dmg, kb, stun, knock, hitLow, impactX, impactY, opts = {}) {
    if (defender.invuln > 0 || defender.hp <= 0) return;
    const isHoldingBack = (defender.dir > 0 && defender._lastInp?.left) || (defender.dir < 0 && defender._lastInp?.right);
    const canGuard = defender.grounded && defender.hitStun <= 0 && defender.knockTimer <= 0 && defender.action !== "attack" && (defender.blocking || isHoldingBack);
    const guardWorks = !opts.unblockable && canGuard && (!hitLow || defender.crouching || defender.blocking);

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

    // Juggling: hits on an opponent who is already airborne in hit-stun keep them up, with growing damage
    // scaling, until the fifth hit knocks them down.
    const juggling = !defender.grounded && defender.hitStun > 0 && defender.knockTimer <= 0 && !opts.launch && !opts.slam;
    if (juggling) {
      defender.juggle = (defender.juggle || 0) + 1;
      dmg = Math.round(dmg * Math.max(0.4, 1 - 0.15 * defender.juggle));
      if (defender.juggle >= 5) knock = true;
    } else if (opts.launch || defender.grounded) {
      defender.juggle = 0;
    }
    defender.hp = Math.max(0, defender.hp - dmg);
    defender.vx = (attacker ? attacker.dir : -defender.dir) * kb;
    defender.blocking = false;
    defender.action = knock || defender.hp <= 0 ? "knockdown" : "hit";
    defender.atkTimer = 0;
    defender.atkKind = "";
    if (opts.launch && defender.hp > 0) {
      // Launcher: pop them up in hit-stun so the next hits can juggle
      defender.vy = 640;
      defender.vx = (attacker ? attacker.dir : -defender.dir) * 110;
      defender.grounded = false;
      defender.action = "hit";
      defender.hitStun = 1.15;
      defender.knockTimer = 0;
    } else if (juggling && !knock && defender.hp > 0) {
      defender.vy = Math.max(defender.vy, 330);
      defender.vx = (attacker ? attacker.dir : -defender.dir) * 90;
      defender.hitStun = Math.max(stun, 0.8);
    } else if (opts.slam && defender.hp > 0) {
      defender.vy = -760;
      defender.vx = (attacker ? attacker.dir : -defender.dir) * 120;
      defender.grounded = false;
      defender.knockTimer = 0.82;
      defender.invuln = 0.25;
    } else if (knock || defender.hp <= 0) {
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
      winner.won = true; // the winning blow's own attack code can reset action later this frame, so keep a flag
      winner.atkTimer = 0;
    }
    const isPerfect = winner && winner.hp >= winner.maxHp;
    state.bannerText = loser && loser.hp <= 0 ? (isPerfect ? "PERFECT K.O.!" : "K.O.!") : "TIME OVER";
    state.bannerSub = winner ? `${winner.name.toUpperCase()} WINS ROUND ${state.round}` : "DRAW ROUND";
    state.bannerTimer = 2.4;

    const neededRounds = state.mode === "arcade" ? 2 : (state.settings.roundsToWin || 2);
    if (winner && winner.roundsWon >= neededRounds) {
      state.phase = "match_end";
      if (state.mode !== "online" || amISeated()) awardMatchBeacons(winner);
      else renderOverlay();
      const myWin = state.mode === "online" ? (winner.id === myUserId()) : (winner.slot === 0);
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
    const myChar = state.mode === "online"
      ? (amIP1() ? state.p1Char : (amIP2() ? state.p2Char : (state.save.fighterChar || "renji")))
      : state.p1Char;
    const loyXp = iWon ? (isBoss ? 140 : 75) : 35;
    const loy = window.BeaconCosmetics?.addLoyalty?.(myChar, {
      xp: loyXp,
      won: !!iWon,
      s1Clear: !!(iWon && isBoss),
    });
    window.BeaconCosmetics?.checkChallengeProgress?.();
    const badge = state.box?.querySelector("#fighter-beacons");
    if (badge) badge.textContent = `✦ ${state.save.beacons}`;
    const loyNote = loy?.leveledUp ? ` · ★ Loyalty Lv.${loy.level}!` : (loy ? ` · +${loyXp} Loyalty XP` : "");
    state.ctx?.toast?.(`+${earned} ✦ Beacons${iWon ? " (Victory!)" : ""}${loyNote}`);
    renderOverlay();
  }

  function stepFighter(f, foe, inp, dt) {
    f._lastInp = inp;
    const h = heroMeta(f.charId);
    const spd = (h.speed || 260) * 1.18;

    // Tekken-style dash step: tap forward twice quickly to step in, back twice for a backdash.
    if (!f.tap) f.tap = { l: 0, r: 0, pl: false, pr: false, dash: 0, dashDir: 0, dashSpd: 0 };
    const tp = f.tap;
    tp.l = Math.max(0, tp.l - dt); tp.r = Math.max(0, tp.r - dt);
    for (const side of ["l", "r"]) {
      const held = side === "l" ? !!inp.left : !!inp.right;
      const prevHeld = side === "l" ? tp.pl : tp.pr;
      if (held && !prevHeld) {
        if (tp[side] > 0 && f.grounded && f.atkTimer <= 0 && f.hitStun <= 0 && f.knockTimer <= 0 && !inp.block && !inp.down && state.phase === "fighting") {
          const d = side === "r" ? 1 : -1;
          const forward = d === f.dir;
          tp.dash = forward ? 0.2 : 0.24;
          tp.dashDir = d;
          tp.dashSpd = spd * (forward ? 2.6 : 2.3);
          tp[side] = 0;
          window.BeaconSfx?.play?.("jump");
        } else tp[side] = 0.25;
      }
      if (side === "l") tp.pl = held; else tp.pr = held;
    }
    if (tp.dash > 0) {
      tp.dash -= dt;
      if (!f.grounded || f.atkTimer > 0 || f.hitStun > 0 || f.knockTimer > 0) tp.dash = 0;
    }

    // Round winner: locked in place, plays the victory pose once
    if (f.won && (state.phase === "round_end" || state.phase === "match_end")) {
      f.action = "victory"; f.atkKind = ""; f.atkTimer = 0;
      f.vx = 0; f.crouching = false; f.blocking = false;
      if (!f.grounded || f.y > 0) {
        f.y += f.vy * dt; f.vy -= GRAVITY * dt;
        if (f.y <= 0) { f.y = 0; f.vy = 0; f.grounded = true; }
      }
      return;
    }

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
        if (inp.throw && f.grounded && foe.atkKind === "throw" && foe.atkTimer > 0
            && (foe.atkDur - foe.atkTimer) < ATK_DATA.throw.activeAt && Math.abs(foe.x - f.x) < 150) {
          // Throw tech: pressing throw while the opponent's throw is still winding up (purple tell) cancels both
          foe.atkTimer = 0; foe.atkKind = ""; foe.action = "idle"; foe.vx = -foe.dir * 260; foe.hitStun = 0.3;
          f.vx = -f.dir * 260; f.hitStun = 0.3; f.action = "idle";
          state.hitstop = 0.08;
          addSpark((f.x + foe.x) / 2, GROUND_Y - 90, "block_spark", 96);
          addPopup((f.x + foe.x) / 2, GROUND_Y - 150, "THROW TECH!", "#c084fc", true);
          window.BeaconSfx?.play?.("shield");
        } else if (inp.super && f.superMeter >= 100 && f.grounded) startAtk = "super";
        else if (inp.throw && f.grounded) startAtk = "throw";
        else if (inp.special && !f.grounded && inp.down) startAtk = "slam";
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
          } else if (startAtk === "throw") {
            f.vx = f.dir * 40;
            addPopup(f.x, GROUND_Y - 190, "GRAB!", "#c084fc", false);
            window.BeaconSfx?.play?.("light");
          } else if (startAtk === "slam") {
            f._slamLanded = false;
            f.vy = -980;
            f.vx = f.dir * 210;
            addPopup(f.x, GROUND_Y - f.y - 150, "SLAM!", h.color, false);
            window.BeaconSfx?.play?.("heavy");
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
              x: f.x + f.dir * 74,
              y: f.y + 92,
              vx: f.dir * 560,
              dmg: 95,
              kb: 220,
              life: 1.5,
            });
          } else if (f.atkKind === "throw") {
            const dxT = Math.abs(foe.x - f.x);
            if (dxT < ad.range && foe.grounded && foe.hp > 0 && foe.invuln <= 0 && foe.knockTimer <= 0) {
              applyDamage(f, foe, ad.dmg, ad.kb, ad.stun, true, false, (f.x + foe.x) / 2, GROUND_Y - 90, { unblockable: true });
              foe.vy = 480; foe.vx = f.dir * 340;
              addPopup(foe.x, GROUND_Y - 190, "THROW!", "#c084fc", true);
            } else {
              f.atkTimer = Math.max(f.atkTimer, 0.3); // whiffed: a little extra recovery
              f.atkDur = Math.max(f.atkDur, ad.dur);
            }
          } else {
            // Melee / rush / anti-air / Super Art hitbox check
            const reachX = f.x + f.dir * (ad.range * 0.55);
            const dx = Math.abs(foe.x - reachX);
            const dy = Math.abs((foe.y + 76) - (f.y + 76));
            if (dx < ad.range * 0.65 && dy < (f.atkKind === "special2" || f.atkKind === "super" ? 138 : 104)) {
              applyDamage(f, foe, ad.dmg, ad.kb, ad.stun, ad.knock, ad.hitLow, (f.x + foe.x) / 2, GROUND_Y - Math.max(f.y, foe.y) - 86, ad.launch ? { launch: true } : {});
            }
          }
        }
        if (f.atkKind === "slam") {
          if (!f.grounded) {
            f.vy = Math.min(f.vy, -900);
            if (!f.atkHitDone && Math.abs(foe.x - f.x) < 78 && foe.y <= f.y + 30 && foe.y >= f.y - 150 && foe.hp > 0) {
              f.atkHitDone = true;
              applyDamage(f, foe, ad.dmg, ad.kb, ad.stun, true, false, (f.x + foe.x) / 2, GROUND_Y - foe.y - 80, { slam: true });
            }
          } else if (!f._slamLanded) {
            f._slamLanded = true;
            f.vx = 0;
            f.atkTimer = Math.min(f.atkTimer, 0.22);
            state.shake = Math.max(state.shake, 6);
            addSpark(f.x + f.dir * 30, GROUND_Y - 10, "hit_spark", 70);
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
          } else if (f.blocking) {
            f.vx = 0;
            f.action = "idle";
          } else if (f.tap && f.tap.dash > 0) {
            f.vx = f.tap.dashDir * f.tap.dashSpd * Math.max(0.4, f.tap.dash / 0.2);
            f.action = "walk";
            f.walkAnim += dt * 16;
          } else if (f.crouching) {
            f.vx *= Math.pow(0.001, dt);
            f.action = "crouch";
          } else if (moveDir !== 0) {
            // Ease up to walking speed (quicker when turning around) instead of snapping to it
            const target = moveDir * spd;
            const turning = Math.sign(f.vx) === -moveDir && Math.abs(f.vx) > 20;
            const rate = (turning ? 5200 : 3000) * dt;
            if (f.vx < target) f.vx = Math.min(target, f.vx + rate);
            else if (f.vx > target) f.vx = Math.max(target, f.vx - rate);
            f.action = "walk";
            f.walkAnim += dt * 10 * Math.max(0.6, Math.min(1.1, Math.abs(f.vx) / spd));
          } else {
            // Short glide to a stop; stay in the walk pose while still moving fast
            const rate = 2600 * dt;
            f.vx = Math.abs(f.vx) <= rate ? 0 : f.vx - Math.sign(f.vx) * rate;
            f.action = Math.abs(f.vx) > spd * 0.35 ? "walk" : "idle";
            if (f.action === "walk") f.walkAnim += dt * 6;
          }
        } else if (moveDir !== 0 && !f.blocking) {
          // Light air control so jumps can be steered
          const target = moveDir * spd * 0.92;
          const rate = 1400 * dt;
          if (f.vx < target) f.vx = Math.min(target, f.vx + rate);
          else if (f.vx > target) f.vx = Math.max(target, f.vx - rate);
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
    if (state.phase === "story") {
      if (state.story) {
        state.story.t += dt;
        const adv = window.BeaconInput?.padEdge?.("story-a", 0) | window.BeaconInput?.padEdge?.("story-x", 2);
        const skip = window.BeaconInput?.padEdge?.("story-b", 1);
        if (skip) { while (state.story) advanceStory(); }
        else if (adv && state.story.t > 0.25) advanceStory();
        for (const code of ["Space", "Enter", "KeyJ", "KeyZ"]) {
          if (state.keys.has(code)) { state.keys.delete(code); if (state.story && state.story.t > 0.25) advanceStory(); break; }
        }
        if (state.keys.has("Escape")) { state.keys.delete("Escape"); while (state.story) advanceStory(); }
      }
      return;
    }
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 36);
    if (state.superFlash > 0) state.superFlash = Math.max(0, state.superFlash - dt);

    if (state.hitstop > 0) {
      state.hitstop = Math.max(0, state.hitstop - dt);
      return;
    }

    if (state.bannerTimer > 0) {
      state.bannerTimer = Math.max(0, state.bannerTimer - dt);
      if (state.phase === "intro") {
        const nextTxt = state.bannerTimer > 2.4 ? "3" : state.bannerTimer > 1.4 ? "2" : state.bannerTimer > 0.45 ? "1" : "FIGHT!";
        if (state.bannerText !== nextTxt) {
          state.bannerText = nextTxt;
          if (nextTxt === "FIGHT!") state.bannerSub = (state.mode === "arcade" && state.stageIdx === STAGES.length - 1 && state.round === 1) ? "VOSS: \"Weave or unravel. Choose.\"" : "";
        }
      }
      if (state.phase === "intro" && state.bannerTimer <= 0) {
        state.phase = "fighting";
      } else if (state.phase === "round_end" && state.bannerTimer <= 0) {
        state.round += 1;
        beginRound(false);
      }
    }

    if (state.phase === "fighting" && (state.mode === "arcade" || state.settings.roundTime !== 0)) {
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
      const me = myUserId();
      const inp1 = p1.isBot
        ? computeAiInput(p1, p2, dt)
        : (state.mode !== "online" || p1.id === me ? readLocalInput(true) : consumeRemoteInput(p1.id));
      const inp2 = p2.isBot
        ? computeAiInput(p2, p1, dt)
        : (state.mode === "local_2p"
            ? readLocalP2Input(true)
            : (p2.id === me ? readLocalInput(true) : consumeRemoteInput(p2.id)));
      stepFighter(p1, p2, inp1, dt);
      stepFighter(p2, p1, inp2, dt);

      // Pushbox separation so fighters don't stack on top of each other
      const minSep = 94;
      const dx = p2.x - p1.x;
      if (Math.abs(dx) < minSep && Math.abs(p1.y - p2.y) < 115) {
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
        if (Math.abs(pr.x - target.x) < 58 && Math.abs(pr.y - (target.y + 84)) < 84) {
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
      // Seated guest (P1 or P2) sends inputs immediately on button press + 25Hz heartbeat
      if (amIP1() || amIP2()) {
        const inp = readLocalInput(true);
        const hasEdge = inp.jump || inp.light || inp.heavy || inp.special || inp.throw || inp.super;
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
    if (f.action !== "victory") f._vStart = 0;
    if (f.action === "victory" && rows[10]?.length) {
      if (!f._vStart) f._vStart = now;
      return rows[10][Math.min(rows[10].length - 1, Math.floor((now - f._vStart) / 320))];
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
    if (f.action === "attack" && f.atkKind === "slam") {
      const rowS = rows[6]?.length ? rows[6] : rows[1];
      return f._slamLanded ? rowS[0] : rowS[Math.min(rowS.length - 1, 2)];
    }
    if (f.action === "attack") {
      const rowMap = { light: 1, heavy: 2, throw: 2, slam: 6, special1: 3, air: 6, sweep: 7, special2: 8, super: 9 };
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
      const targetH = 220 * (cos.scale || 1);
      const sc = targetH / baseH;
      const hoverLift = cos.hover && f.action !== "knockdown" ? 12 + Math.sin(now / 240) * 6 : 0;

      // Ground shadow
      c.fillStyle = "rgba(0,0,0,0.45)";
      const shScale = Math.max(0.4, 1 - f.y / 320);
      c.beginPath();
      c.ellipse(f.x, GROUND_Y + 4, 56 * shScale, 12 * shScale, 0, 0, Math.PI * 2);
      c.fill();

      c.save();
      c.translate(f.x, GROUND_Y - f.y - hoverLift);
      if (f.dir < 0) c.scale(-1, 1);
      if (f.invuln > 0 && Math.floor(now / 65) % 2 === 0) c.globalAlpha = 0.65;
      c.drawImage(cos.img, sx, sy, sw, sh, -ax * sc, -sh * sc, sw * sc, sh * sc);
      c.restore();

      // Purple throw tell: shows during the wind-up so the opponent can answer with their own throw to tech it
      if (f.atkKind === "throw" && f.atkTimer > 0 && (f.atkDur - f.atkTimer) < ATK_DATA.throw.activeAt) {
        const pulse = 0.55 + 0.45 * Math.sin(now / 45);
        c.save();
        c.globalAlpha = pulse;
        c.shadowColor = "#a855f7"; c.shadowBlur = 22;
        c.strokeStyle = "#c084fc"; c.lineWidth = 5;
        c.beginPath(); c.ellipse(f.x, GROUND_Y - f.y - 100, 62, 98, 0, 0, Math.PI * 2); c.stroke();
        c.fillStyle = "#d8b4fe"; c.font = "900 30px sans-serif"; c.textAlign = "center";
        c.fillText("!", f.x, GROUND_Y - f.y - 214);
        c.restore();
      }
    }

    // 3. 32-bit Projectiles
    for (const pr of state.projs) {
      window.BeaconCosmetics?.drawProjectile?.(c, pr.charId, pr.x, GROUND_Y - pr.y, pr.vx >= 0 ? 1 : -1, 110, now);
    }

    // 4. 32-bit Hit & Block Sparks + Equipped VFX Pack Impact Bursts & Particles
    for (const sp of state.sparks) {
      const prog = 1 - Math.max(0, Math.min(1, sp.life / sp.max));
      const drawnPack = sp.key === "hit_spark" && window.BeaconCosmetics?.drawVfxImpact?.(c, sp.x, sp.y, sp.size * 1.25, prog);
      if (!drawnPack) {
        c.save();
        c.globalAlpha = Math.min(1, (sp.life / sp.max) * 1.4);
        window.BeaconCosmetics?.drawVfx?.(c, sp.key, sp.x, sp.y, 1, sp.size, now);
        c.restore();
      }
    }
    if (state.vfxParticles && state.vfxParticles.length) {
      for (let i = state.vfxParticles.length - 1; i >= 0; i--) {
        const p = state.vfxParticles[i];
        p.x += p.vx * 0.016;
        p.y += p.vy * 0.016;
        p.vy += 260 * 0.016;
        p.rot = (p.rot || 0) + (p.vrot || 0) * 0.016;
        p.life -= 0.016;
        if (p.life <= 0) state.vfxParticles.splice(i, 1);
        else window.BeaconCosmetics?.drawVfxParticle?.(c, p);
      }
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

    // Story dialogue box
    if (state.phase === "story" && state.story) {
      const ln = state.story.lines[state.story.idx];
      c.save();
      c.fillStyle = "rgba(0,0,0,0.45)"; c.fillRect(0, 0, W, H);
      c.fillStyle = "rgba(8,10,20,0.92)"; c.fillRect(40, H - 150, W - 80, 118);
      c.strokeStyle = ln.color; c.lineWidth = 3; c.strokeRect(40, H - 150, W - 80, 118);
      c.textAlign = "left";
      c.font = "900 16px sans-serif"; c.fillStyle = ln.color;
      c.fillText(ln.who, 62, H - 122);
      c.font = "600 17px sans-serif"; c.fillStyle = "#f1f5f9";
      const shown = ln.text.slice(0, Math.floor(state.story.t * 55));
      const words = shown.split(" "); let line = "", y = H - 94;
      for (const w of words) {
        if (c.measureText(line + w).width > W - 140) { c.fillText(line, 62, y); y += 24; line = ""; }
        line += w + " ";
      }
      c.fillText(line, 62, y);
      c.font = "700 12px sans-serif"; c.fillStyle = "#94a3b8"; c.textAlign = "right";
      c.fillText("Space / A to continue · Esc / B to skip", W - 62, H - 44);
      c.restore();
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
    const isInfTime = state.mode !== "arcade" && state.settings.roundTime === 0;
    const lowTime = !isInfTime && state.timer <= 15 && state.phase === "fighting";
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
    c.fillText(isInfTime ? "∞" : String(Math.ceil(state.timer)).padStart(2, "0"), tx, ty + 10);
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

    const orbCount = state.mode === "arcade" ? 2 : (state.settings.roundsToWin || 2);
    const drawOrbs = (wins, startX, stepX) => {
      for (let i = 0; i < orbCount; i++) {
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
    drawOrbs(p1.roundsWon, p1x + barW - 12 - (orbCount - 1) * 16, 16);
    drawOrbs(p2.roundsWon, p2x + 12 + (orbCount - 1) * 16, -16);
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
    // Fighter lobby styles live in /style.css so strict CSP (style-src 'self') allows them.
  }

  function syncBarQueueBtn() {
    const btn = state.box?.querySelector("#ft-bar-queue");
    if (!btn) return;
    const show = state.mode === "online" && state.phase !== "lobby" && !amISeated();
    btn.classList.toggle("hidden", !show);
    if (!show) return;
    const qi = myQueueIndex();
    btn.textContent = qi >= 0 ? `✓ In Queue #${qi + 1} (Leave)` : "🎟️ Join Queue (Next Match)";
    btn.classList.toggle("primary", qi < 0);
    btn.classList.toggle("ghost", qi >= 0);
  }

  function renderOverlay() {
    injectFighterStyles();
    syncBarQueueBtn();
    const ov = state.box?.querySelector("#fighter-overlay");
    if (!ov) return;
    if (state.phase === "fighting" || state.phase === "intro" || state.phase === "round_end" || state.phase === "story") {
      ov.classList.add("hidden");
      ov.classList.remove("menu-bg-fighter");
      return;
    }
    ov.classList.remove("hidden");
    ov.classList.toggle("menu-bg-fighter", state.phase === "lobby");
    const s = loadSave();
    state.save = s;
    const roster = visibleRoster(s.unlocked);
    const owned = (id) => s.unlocked.includes(id);
    const isHost = amIHost();
    const isP1 = amIP1();
    const isP2 = amIP2();
    const qIdx = myQueueIndex();
    const esc = (v) => state.ctx?.esc ? state.ctx.esc(v) : String(v || "").replace(/[&<>"]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[m]));

    if (state.phase === "match_end") {
      const [p1, p2] = state.fighters;
      const neededRounds = state.mode === "arcade" ? 2 : (state.settings.roundsToWin || 2);
      const p1Won = p1 && p1.roundsWon >= neededRounds;
      const winner = p1Won ? p1 : p2;
      const iWon = state.mode === "online" ? (winner && winner.id === myUserId()) : p1Won;
      const canNextArcade = state.mode === "arcade" && p1Won && state.arcadeStep < STAGES.length - 1;
      const clearedArcade = state.mode === "arcade" && p1Won && state.arcadeStep === STAGES.length - 1;
      const wsoActive = state.mode === "online" && state.settings.winnerStays;
      const nextChallenger = wsoActive && state.queue.length > 0 ? state.queue[0] : null;
      const title = clearedArcade
        ? "👑 SEASON 1 CLEARED!"
        : (state.mode === "local_2p" || (state.mode === "online" && !amISeated()))
          ? `🏆 ${esc(winner?.name || "PLAYER")} WINS!`
          : iWon
            ? "🏆 VICTORY!"
            : "💀 DEFEATED";
      ov.innerHTML = `<div class="ft-shell ft-end-card">
        <h3 class="ft-end-title ${iWon || state.mode === "local_2p" || !amISeated() ? "" : "loss"}">${title}</h3>
        <p style="color:#cbd5e1;font-weight:700;margin:4px 0 10px;">
          ${esc(p1?.name)} <span style="color:#fde047;">${p1?.roundsWon}</span> — <span style="color:#38bdf8;">${p2?.roundsWon}</span> ${esc(p2?.name)}
        </p>
        ${wsoActive ? `<p style="color:#fde047;font-size:12px;font-weight:800;margin:0 0 12px;">👑 Winner Stays On: ${esc(winner?.name)} stays in P1${nextChallenger ? ` · Next Up: ${esc(nextChallenger.name)}` : ""}</p>` : ""}
        ${state.mode === "online" && !isHost
          ? `<p style="color:#94a3b8;font-size:13px;">Waiting for Host to advance to the next match...</p>`
          : `<div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
              ${canNextArcade ? `<button type="button" class="ft-btn fight" id="ft-next" style="font-size:14px;padding:8px 20px;">Next: ${STAGES[state.arcadeStep + 1].name} →</button>` : ""}
              ${wsoActive
                ? `<button type="button" class="ft-btn fight" id="ft-wso-next" style="font-size:14px;padding:8px 20px;">${nextChallenger ? `Next Challenger (${esc(nextChallenger.name)}) →` : "Winner Stays · Rematch →"}</button>`
                : `<button type="button" class="ft-btn ${canNextArcade ? "" : "active"}" id="ft-rematch">Rematch</button>`}
              <button type="button" class="ft-btn" id="ft-lobby">${wsoActive ? "Rotate & Lobby" : "Character Select"}</button>
            </div>`}
      </div>`;
      ov.querySelector("#ft-next")?.addEventListener("click", () => { state.arcadeStep += 1; startMatch("arcade"); });
      ov.querySelector("#ft-wso-next")?.addEventListener("click", () => {
        rotateWinnerStaysOn(p1Won ? 0 : 1);
        startMatch("online");
      });
      ov.querySelector("#ft-rematch")?.addEventListener("click", () => startMatch(state.mode));
      ov.querySelector("#ft-lobby")?.addEventListener("click", () => {
        if (wsoActive) rotateWinnerStaysOn(p1Won ? 0 : 1);
        state.phase = "lobby";
        state.screen = "char_select";
        state.p1Ready = false;
        state.p2Ready = false;
        renderOverlay();
        sendLobbyState();
      });
      return;
    }

    // Screen 1: Clean Mode Lobby (NO character select grid!)
    if (state.screen === "mode") {
      ov.classList.add("menu-bg-fighter");
      const lobbyList = [];
      const seen = new Set();
      const addLobbyP = (uid, name, cid) => {
        if (!uid || seen.has(uid)) return;
        seen.add(uid);
        lobbyList.push({ id: uid, name: name || displayName(uid), charId: cid || "renji" });
      };
      if (state.p1User) addLobbyP(state.p1User, state.p1Name, state.p1Char);
      if (state.p2User) addLobbyP(state.p2User, state.p2Name, state.p2Char);
      for (const q of (state.queue || [])) addLobbyP(q.user, q.name, q.charId);
      if (state.ctx?.host) addLobbyP(state.ctx.host, displayName(state.ctx.host), state.p1Char);
      if (state.ctx?.me) addLobbyP(state.ctx.me, displayName(state.ctx.me), state.save.fighterChar || state.p1Char);
      const rosterHtml = window.BeaconCosmetics?.renderLobbyRosterHtml?.(lobbyList, { me: state.ctx?.me, host: state.ctx?.host }) || "";
      const maxLoy = window.BeaconCosmetics?.maxLoyaltyLevel?.() || 1;
      const statsHtml = window.BeaconCosmetics?.renderLobbyStatsHtml?.([
        { label: "Fighter Wins", value: String(s.fighterWins || 0) },
        { label: "Arcade Clears", value: String(s.arcadeClears || 0) },
        { label: "Max Loyalty", value: `★ Lv.${maxLoy}` },
        { label: "Beacons", value: `✦ ${(s.beacons || 0).toLocaleString()}` },
      ]) || "";
      ov.innerHTML = `<div class="ft-shell">
        <div class="ft-head">
          <span class="ft-logo">BEACON FIGHTER</span>
          <span class="ft-edition">NEO-KUROKAWA</span>
          <span class="ft-spacer"></span>
          <span class="ft-beacons" id="fighter-beacons">✦ ${s.beacons}</span>
          <button type="button" class="ft-btn" id="ft-shop">✦ Armory</button>
          <button type="button" class="ft-btn" id="ft-controls">Controls</button>
          <button type="button" class="ft-btn" id="ft-audio">Audio</button>
        </div>
        ${rosterHtml}
        ${statsHtml}
        ${isHost ? `
        <div class="arcade-mode-grid">
          <button type="button" class="arcade-mode-btn" data-ft-pick-mode="arcade">
            <b>🏆 Season 1 Arcade</b>
            <small>5-stage single player ladder ending against Kaelen Voss</small>
          </button>
          <button type="button" class="arcade-mode-btn" data-ft-pick-mode="vs_cpu">
            <b>⚔️ Single Player VS CPU</b>
            <small>Custom match rules, any stage &amp; CPU rival</small>
          </button>
          <button type="button" class="arcade-mode-btn accent-cyan" data-ft-pick-mode="online">
            <b>🌐 2P Online Multiplayer</b>
            <small>Live call cabinet · spectator queue &amp; Winner Stays On</small>
          </button>
          <button type="button" class="arcade-mode-btn accent-cyan" data-ft-pick-mode="local_2p">
            <b>🎮 Local 2P Versus</b>
            <small>Same-keyboard 2-player couch versus match</small>
          </button>
        </div>` : `
        <div class="arcade-costume-bar"><span>⏳ Connected to ${esc(displayName(state.ctx?.host))}'s cabinet — waiting for host to choose a mode...</span></div>`}
      </div>`;
      ov.querySelectorAll("[data-ft-pick-mode]").forEach((b) => {
        b.onclick = () => {
          window.BeaconSfx?.play?.("click");
          window.BeaconSfx?.startBgm?.("select");
          state.mode = b.dataset.ftPickMode;
          state.screen = "char_select";
          state.p1Ready = false;
          state.p2Ready = false;
          if (state.mode === "arcade") state.arcadeStep = 0;
          if (state.mode === "online" && !state.p1User && !state.settings.queueMode) {
            joinQueueOrSeat(myUserId(), displayName(myUserId()), state.p1Char);
          }
          renderOverlay();
          sendLobbyState();
        };
      });
      ov.querySelector("#ft-shop")?.addEventListener("click", () => {
        window.BeaconCosmetics?.openShop?.({ hero: state.p1Char }, () => renderOverlay());
      });
      ov.querySelector("#ft-controls")?.addEventListener("click", () => {
        window.BeaconInput?.openModal?.("fighter");
      });
      ov.querySelector("#ft-audio")?.addEventListener("click", () => {
        window.BeaconSfx?.openMixer?.();
      });
      return;
    }

    // Screen 2: Dedicated Live Character & Stage Select (NOT the shop)
    const myQueueEntry = qIdx >= 0 ? state.queue[qIdx] : null;
    const mySelectedChar = state.mode === "online"
      ? (isP1 ? state.p1Char : isP2 ? state.p2Char : (myQueueEntry?.charId || state.save.fighterChar || "renji"))
      : state.p1Char;
    const curStage = STAGES[state.stageIdx] || STAGES[0];
    const arcadeOppId = (() => {
      let oid = (STAGES[state.arcadeStep % STAGES.length] || STAGES[0]).opp;
      if (oid === state.p1Char && state.arcadeStep < STAGES.length - 1) oid = "astrella";
      return oid;
    })();
    const p1Hero = heroMeta(state.p1Char);
    const p2Hero = heroMeta(state.mode === "arcade" ? arcadeOppId : state.p2Char);
    const canPickChar = state.mode !== "online" || isP1 || isP2 || qIdx >= 0;
    const p2CanSwitch = isHost && (state.mode === "vs_cpu" || state.mode === "local_2p");
    const openSeatExists = state.mode === "online" && (!state.p1User || !state.p2User);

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

    const p1Badge = state.mode === "online"
      ? `${state.p1Streak > 0 ? `<span class="ft-streak-pill">🔥 ${state.p1Streak} WIN${state.p1Streak > 1 ? "S" : ""}</span>` : ""}<span class="ft-pill ${state.p1Ready ? "ready" : "host"}">${state.p1Ready ? "READY ✓" : "SEATED"}</span>`
      : `<span class="ft-pill host">P1</span>`;

    const p2Label = state.mode === "online"
      ? (state.p2User ? `P2 · ${esc(state.p2Name || displayName(state.p2User))}` : "P2 · OPEN SEAT")
      : state.mode === "arcade"
        ? (state.arcadeStep === STAGES.length - 1 ? "FINAL BOSS" : `STAGE ${state.arcadeStep + 1} RIVAL`)
        : state.mode === "local_2p"
          ? "PLAYER 2"
          : "CPU OPPONENT";

    const p2Badge = state.mode === "online"
      ? (state.p2User
          ? `<span class="ft-pill ${state.p2Ready ? "ready" : "wait"}">${state.p2Ready ? "READY ✓" : "PICKING"}</span>`
          : `<span class="ft-pill wait">OPEN</span>`)
      : p2CanSwitch
        ? `<span class="ft-opp-nav"><button type="button" id="ft-opp-prev" title="Previous P2">◀</button><button type="button" id="ft-opp-next" title="Next P2">▶</button></span>`
        : "";

    const p1CardBody = (state.mode === "online" && !state.p1User) ? `
      <div class="ft-fighter-card" style="--accent:#475569;">
        <div style="flex:1;">
          <div class="ft-slot-tag">P1 · OPEN SEAT <span class="ft-pill wait">OPEN</span></div>
          <div class="ft-cname" style="color:#94a3b8;">CHAMPION SEAT</div>
          <div class="ft-ctitle" style="color:#64748b;">Click Join Queue to claim P1</div>
        </div>
      </div>` : `
      <div class="ft-fighter-card" style="--accent:${p1Hero.color};">
        <img class="ft-port" src="/portraits/${p1Hero.id}.png" alt="${p1Hero.name}">
        <div style="flex:1;min-width:0;">
          <div class="ft-slot-tag">${state.mode === "online" ? `P1 · ${esc(state.p1Name || displayName(state.p1User))}` : "PLAYER 1"} ${p1Badge}</div>
          <div class="ft-cname">${p1Hero.name.toUpperCase()}</div>
          <div class="ft-ctitle">${p1Hero.title || ""}</div>
          <div class="ft-moves">${p1Hero.special} · ⚡ ${SUPER_NAMES[p1Hero.id] || ""}</div>
          ${statBars(p1Hero)}
        </div>
      </div>`;

    const p2CardBody = (state.mode === "online" && !state.p2User) ? `
      <div class="ft-fighter-card right" style="--accent:#475569;">
        <div style="flex:1;">
          <div class="ft-slot-tag">P2 · OPEN SEAT <span class="ft-pill wait">WAITING</span></div>
          <div class="ft-cname" style="color:#94a3b8;">CHALLENGER</div>
          <div class="ft-ctitle" style="color:#64748b;">${state.settings.queueMode ? "Join the queue to take this seat!" : "Waiting for a player in the call..."}</div>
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

    const settingsBarHtml = state.mode !== "arcade" ? `
      <div class="ft-settings-bar">
        <div class="ft-set-grp">
          <span>Rounds:</span>
          ${[1, 2, 3].map((r) => `<button type="button" class="ft-chip-btn ${state.settings.roundsToWin === r ? "on" : ""}" data-ft-rounds="${r}" ${isHost ? "" : "disabled"}>BO${r * 2 - 1}</button>`).join("")}
        </div>
        <div class="ft-set-grp">
          <span>Timer:</span>
          ${[[60, "60s"], [99, "99s"], [0, "∞"]].map(([v, l]) => `<button type="button" class="ft-chip-btn ${state.settings.roundTime === v ? "on" : ""}" data-ft-time="${v}" ${isHost ? "" : "disabled"}>${l}</button>`).join("")}
        </div>
        <div class="ft-set-grp">
          <span>Super:</span>
          ${[[0, "0%"], [50, "50%"], [100, "MAX"]].map(([v, l]) => `<button type="button" class="ft-chip-btn ${state.settings.startSuper === v ? "on" : ""}" data-ft-super="${v}" ${isHost ? "" : "disabled"}>${l}</button>`).join("")}
        </div>
        ${state.mode === "online" ? `
          <div class="ft-set-grp">
            <button type="button" class="ft-chip-btn ${state.settings.queueMode ? "on-cyan" : ""}" id="ft-set-queue" ${isHost ? "" : "disabled"} title="Players join as spectators and click to enter the queue/seats">🎟️ Spectator Queue: ${state.settings.queueMode ? "ON" : "OFF"}</button>
            <button type="button" class="ft-chip-btn ${state.settings.winnerStays ? "on" : ""}" id="ft-set-wso" ${isHost ? "" : "disabled"} title="Winner stays in P1; loser rotates to back of queue">👑 Winner Stays On: ${state.settings.winnerStays ? "ON" : "OFF"}</button>
          </div>
        ` : ""}
      </div>` : "";

    const queueBarHtml = state.mode === "online" ? `
      <div class="ft-queue-bar">
        <div class="ft-queue-list">
          <span style="font-weight:900;color:#7dd3fc;letter-spacing:0.6px;text-transform:uppercase;">🎟️ Queue:</span>
          ${state.queue.length
            ? state.queue.map((q, i) => `<span class="ft-q-chip"><b>#${i + 1}</b> ${esc(q.name)} <span style="color:#94a3b8;">(${heroMeta(q.charId).name})</span></span>`).join("")
            : `<span style="color:#64748b;">No challengers waiting</span>`}
          <span style="color:#94a3b8;margin-left:6px;">👀 ${state.spectators.length} spectator${state.spectators.length === 1 ? "" : "s"}</span>
        </div>
        <div style="display:flex;gap:6px;align-items:center;">
          ${(isP1 || isP2)
            ? `<button type="button" class="ft-btn" id="ft-step-down" style="padding:4px 10px;font-size:10px;">Step Down (Spectate)</button>`
            : qIdx >= 0
              ? `<button type="button" class="ft-btn" id="ft-leave-queue" style="padding:4px 10px;font-size:10px;">In Queue #${qIdx + 1} · Leave</button>`
              : `<button type="button" class="ft-btn cyan" id="ft-join-queue" style="padding:4px 12px;font-size:11px;">${openSeatExists ? "🎟️ Take Open Seat" : "🎟️ Join Queue"}</button>`}
        </div>
      </div>` : "";

    const stagesHtml = STAGES.map((st, i) => {
      const isCur = state.mode === "arcade" ? (i === state.arcadeStep) : (i === state.stageIdx);
      const canClick = isHost && state.mode !== "arcade";
      return `<button type="button" class="ft-stage-card ${isCur ? "active" : ""}" data-ft-stage="${i}" ${canClick ? "" : "disabled"} title="${st.name} — ${st.sub}">
        <img src="/fighter/stages/${st.file}" alt="${st.name}">
        <span class="ft-stage-lbl">${i + 1}. ${st.name}</span>
      </button>`;
    }).join("");

    const canStartOnline = !!state.p1User && !!state.p2User;
    const bothReady = state.p1Ready && state.p2Ready;

    ov.innerHTML = `<div class="ft-shell">
      <div class="ft-head">
        <span class="ft-logo">CHARACTER SELECT</span>
        <span class="ft-edition">${state.mode === "arcade" ? "SEASON 1 ARCADE" : state.mode === "vs_cpu" ? "VS CPU" : state.mode === "local_2p" ? "LOCAL 2P" : "2P ONLINE"}</span>
        <span class="ft-spacer"></span>
        ${isHost ? `<button type="button" class="ft-btn" id="ft-back-mode">← Modes</button>` : ""}
        <span class="ft-beacons" id="fighter-beacons">✦ ${s.beacons}</span>
        <button type="button" class="ft-btn" id="ft-shop">✦ Armory</button>
        <button type="button" class="ft-btn" id="ft-controls">Controls</button>
      </div>

      ${!isHost ? `
      <div class="arcade-costume-bar">
        <span>🌐 Online Cabinet · Hosted by <b>${esc(displayName(state.ctx?.host))}</b></span>
      </div>` : ""}

      ${settingsBarHtml}

      <div class="ft-vs-grid">
        ${p1CardBody}
        <div class="ft-vs-crest">VS</div>
        ${p2CardBody}
      </div>

      ${queueBarHtml}

      ${canPickChar ? `
      <div class="ft-roster">
        ${roster.map((c) => {
          const isSelP1 = (state.mode !== "online" || !!state.p1User) && state.p1Char === c.id;
          const isSelP2 = (state.mode !== "arcade" && state.p2Char === c.id && (state.mode !== "online" || !!state.p2User));
          const isMyQ = qIdx >= 0 && mySelectedChar === c.id;
          return `<button type="button" class="ft-tile ${isSelP1 || isMyQ ? "sel-p1" : ""} ${isSelP2 ? "sel-p2" : ""} ${owned(c.id) ? "" : "locked"}" data-ft-char="${c.id}">
            ${isSelP1 ? `<span class="ft-badge">P1</span>` : ""}
            ${isSelP2 ? `<span class="ft-badge p2">P2</span>` : ""}
            ${isMyQ && !isSelP1 && !isSelP2 ? `<span class="ft-badge">Q#${qIdx + 1}</span>` : ""}
            <img src="/portraits/${c.id}.png" alt="${c.name}">
            <div class="ft-tile-name">${c.secret ? "👑 " : ""}${c.name}${owned(c.id) ? "" : " 🔒"}</div>
          </button>`;
        }).join("")}
      </div>` : `<p style="text-align:center;color:#94a3b8;font-size:12px;margin:8px 0;">👀 Spectating — click <b>${openSeatExists ? "Take Open Seat" : "Join Queue"}</b> above to pick your fighter and play!</p>`}

      <div class="ft-stages">${stagesHtml}</div>

      <div style="display:flex;gap:12px;justify-content:center;align-items:center;flex-wrap:wrap;">
        ${state.mode === "online" ? `
          ${(isP1 || isP2) ? `<button type="button" class="ft-btn ${(isP1 ? state.p1Ready : state.p2Ready) ? "cyan" : ""}" id="ft-ready">${(isP1 ? state.p1Ready : state.p2Ready) ? "Ready ✓" : "Ready Up"}</button>` : ""}
          ${isHost ? `<button type="button" class="ft-btn fight" id="ft-start" ${canStartOnline ? "" : "disabled"}>
            ${canStartOnline ? (bothReady ? "⚔️ FIGHT! (ALL READY)" : "⚔️ FIGHT!") : "WAITING FOR 2 PLAYERS..."}
          </button>` : `<span style="font-size:12px;color:#94a3b8;">${isP1 || isP2 ? "Waiting for Host to start..." : qIdx >= 0 ? `You are #${qIdx + 1} in the queue!` : "Spectator Mode"}</span>`}
        ` : `
          <button type="button" class="ft-btn fight" id="ft-start">⚔️ FIGHT!</button>
        `}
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

    ov.querySelector("#ft-back-mode")?.addEventListener("click", () => {
      window.BeaconSfx?.play?.("click");
      window.BeaconSfx?.startBgm?.("lobby_fighter", { isLobby: true });
      state.screen = "mode";
      state.p1Ready = false;
      state.p2Ready = false;
      renderOverlay();
      sendLobbyState();
    });
    ov.querySelectorAll("[data-ft-rounds]").forEach((b) => {
      b.onclick = () => { if (!isHost) return; state.settings.roundsToWin = Number(b.dataset.ftRounds); renderOverlay(); sendLobbyState(); };
    });
    ov.querySelectorAll("[data-ft-time]").forEach((b) => {
      b.onclick = () => { if (!isHost) return; state.settings.roundTime = Number(b.dataset.ftTime); renderOverlay(); sendLobbyState(); };
    });
    ov.querySelectorAll("[data-ft-super]").forEach((b) => {
      b.onclick = () => { if (!isHost) return; state.settings.startSuper = Number(b.dataset.ftSuper); renderOverlay(); sendLobbyState(); };
    });
    ov.querySelector("#ft-set-queue")?.addEventListener("click", () => {
      if (!isHost) return;
      state.settings.queueMode = !state.settings.queueMode;
      renderOverlay();
      sendLobbyState();
    });
    ov.querySelector("#ft-set-wso")?.addEventListener("click", () => {
      if (!isHost) return;
      state.settings.winnerStays = !state.settings.winnerStays;
      renderOverlay();
      sendLobbyState();
    });
    ov.querySelectorAll("[data-ft-char]").forEach((b) => {
      b.onclick = () => {
        const cid = b.dataset.ftChar;
        if (!owned(cid)) {
          window.BeaconCosmetics?.openShop?.({ hero: cid, tab: "heroes" }, () => renderOverlay());
          return;
        }
        writeSave({ fighterChar: cid, selectedHero: cid });
        if (state.mode === "online") {
          if (isHost) {
            if (isP1) state.p1Char = cid;
            else if (isP2) state.p2Char = cid;
            else if (qIdx >= 0) state.queue[qIdx].charId = cid;
            sendLobbyState();
          } else {
            if (isP1) state.p1Char = cid;
            else if (isP2) state.p2Char = cid;
            else if (qIdx >= 0) state.queue[qIdx].charId = cid;
            sendGuestUpdate("pick", { charId: cid });
          }
        } else {
          state.p1Char = cid;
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
        if (isP1) state.p1Ready = !state.p1Ready;
        else if (isP2) state.p2Ready = !state.p2Ready;
        sendLobbyState();
      } else if (isP1 || isP2) {
        const nextReady = !(isP1 ? state.p1Ready : state.p2Ready);
        if (isP1) state.p1Ready = nextReady; else state.p2Ready = nextReady;
        sendGuestUpdate("ready", { ready: nextReady });
      }
      renderOverlay();
    });
    ov.querySelector("#ft-join-queue")?.addEventListener("click", () => {
      const myChar = state.save.fighterChar || "renji";
      if (isHost) {
        joinQueueOrSeat(myUserId(), displayName(myUserId()), myChar);
        renderOverlay();
        sendLobbyState();
      } else {
        sendGuestUpdate("queue_join", { charId: myChar });
      }
    });
    ov.querySelector("#ft-leave-queue")?.addEventListener("click", () => {
      if (isHost) {
        moveToSpectators(myUserId(), displayName(myUserId()));
        renderOverlay();
        sendLobbyState();
      } else {
        sendGuestUpdate("spectate");
      }
    });
    ov.querySelector("#ft-step-down")?.addEventListener("click", () => {
      if (isHost) {
        moveToSpectators(myUserId(), displayName(myUserId()));
        renderOverlay();
        sendLobbyState();
      } else {
        sendGuestUpdate("spectate");
      }
    });
    ov.querySelector("#ft-shop")?.addEventListener("click", () => {
      window.BeaconCosmetics?.openShop?.({ hero: mySelectedChar }, () => renderOverlay());
    });
    ov.querySelector("#ft-controls")?.addEventListener("click", () => {
      window.BeaconInput?.openModal?.("fighter");
    });
    ov.querySelector("#ft-start")?.addEventListener("click", () => {
      if (state.mode === "online" && !canStartOnline) return;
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
    state.p1User = amIHost() ? myUserId() : (ctx?.host || null);
    state.p1Name = state.p1User ? displayName(state.p1User) : "";
    state.p1Ready = false;
    state.p2Ready = false;
    state.phase = "lobby";
    state.screen = "mode";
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
          <button type="button" class="primary hidden" id="ft-bar-queue">🎟️ Join Queue (Next Match)</button>
          ${amIHost() ? `<button type="button" class="ghost" id="ft-bar-lobby">Select</button>` : ""}
          ${ctx?.isHost
            ? `<button type="button" class="danger" id="ft-stop">Stop</button>`
            : `<button type="button" class="ghost" id="ft-leave">Leave</button>`}
        </div>
        <div class="bomber-stage">
          <canvas id="fighter-cv" width="${W}" height="${H}"></canvas>
          <div id="fighter-overlay" class="bomber-overlay"></div>
        </div>
      </div>`;

    state.cv = box.querySelector("#fighter-cv");
    window.BeaconSfx?.startBgm?.("lobby_fighter", { isLobby: true });
    box.querySelector("#ft-bar-queue")?.addEventListener("click", () => {
      const qi = myQueueIndex();
      const myChar = state.save.fighterChar || "renji";
      if (amIHost()) {
        if (qi >= 0) moveToSpectators(myUserId(), displayName(myUserId()));
        else joinQueueOrSeat(myUserId(), displayName(myUserId()), myChar);
        broadcastMatchState();
      } else {
        if (qi >= 0) sendGuestUpdate("spectate");
        else sendGuestUpdate("queue_join", { charId: myChar });
      }
      syncBarQueueBtn();
    });
    box.querySelector("#ft-bar-lobby")?.addEventListener("click", () => {
      state.phase = "lobby";
      state.screen = "char_select";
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
    state.screen = "mode";
    state.p1User = null;
    state.p1Name = "Player 1";
    state.p1Streak = 0;
    state.p2User = null;
    state.p2Name = "";
    state.p1Ready = false;
    state.p2Ready = false;
    state.queue = [];
    state.spectators = [];
    state.remoteInps = {};
  }

  function handleMessage(d, ctx) {
    if (!d) return;
    if (ctx) state.ctx = ctx;
    const isHost = amIHost();

    if (isHost) {
      if (d.action === "join" && d.user && d.user !== myUserId()) {
        const nm = d.name || displayName(d.user);
        if (state.settings.queueMode) {
          // Spectator-first: joiners land in spectators until they click Join Queue / Take Seat
          if (state.p1User !== d.user && state.p2User !== d.user && !state.queue.some((q) => q.user === d.user)) {
            if (!state.spectators.some((sp) => sp.user === d.user)) state.spectators.push({ user: d.user, name: nm });
          }
        } else {
          joinQueueOrSeat(d.user, nm, d.charId || "sakura");
        }
        if (state.phase === "lobby") {
          state.mode = "online";
          renderOverlay();
          sendLobbyState();
        } else {
          broadcastMatchState();
        }
      } else if (d.action === "queue_join" && d.user) {
        joinQueueOrSeat(d.user, d.name || displayName(d.user), d.charId || "sakura");
        if (state.phase === "lobby") {
          state.mode = "online";
          renderOverlay();
          sendLobbyState();
        } else {
          broadcastMatchState();
        }
      } else if (d.action === "pick" && d.user && d.charId) {
        if (state.p1User === d.user) state.p1Char = d.charId;
        else if (state.p2User === d.user) state.p2Char = d.charId;
        else {
          const qe = state.queue.find((q) => q.user === d.user);
          if (qe) qe.charId = d.charId;
        }
        renderOverlay();
        sendLobbyState();
      } else if (d.action === "ready" && d.user) {
        if (state.p1User === d.user) state.p1Ready = !!d.ready;
        else if (state.p2User === d.user) state.p2Ready = !!d.ready;
        renderOverlay();
        sendLobbyState();
      } else if (d.action === "spectate" && d.user) {
        moveToSpectators(d.user, d.name || displayName(d.user));
        renderOverlay();
        sendLobbyState();
      } else if (d.action === "leave" && d.user) {
        removeUser(d.user);
      } else if (d.action === "input" && d.user && (d.user === state.p1User || d.user === state.p2User)) {
        const inp = d.inp || {};
        if (!state.remoteInps[d.user]) state.remoteInps[d.user] = { held: {}, pressed: {} };
        const slot = state.remoteInps[d.user];
        slot.held = inp;
        if (inp.jump) slot.pressed.jump = true;
        if (inp.light) slot.pressed.light = true;
        if (inp.heavy) slot.pressed.heavy = true;
        if (inp.special) slot.pressed.special = true;
        if (inp.throw) slot.pressed.throw = true;
        if (inp.super) slot.pressed.super = true;
      }
      return;
    }

    // Guest / Spectator receives authoritative host updates
    if (d.action === "lobby") {
      state.phase = "lobby";
      if (d.screen === "mode" || d.screen === "char_select") state.screen = d.screen;
      state.mode = "online";
      state.stageIdx = Number(d.stageIdx || 0);
      if (d.settings) state.settings = { ...state.settings, ...d.settings };
      state.p1User = d.p1User || null;
      state.p1Name = d.p1Name || (state.p1User ? displayName(state.p1User) : "");
      if (d.p1Char) state.p1Char = d.p1Char;
      state.p1Ready = !!d.p1Ready;
      state.p1Streak = Number(d.p1Streak || 0);
      state.p2User = d.p2User || null;
      state.p2Name = d.p2Name || (state.p2User ? displayName(state.p2User) : "");
      if (d.p2Char) state.p2Char = d.p2Char;
      state.p2Ready = !!d.p2Ready;
      state.queue = Array.isArray(d.queue) ? d.queue : [];
      state.spectators = Array.isArray(d.spectators) ? d.spectators : [];
      state.awarded = false;
      if (state.screen === "char_select") window.BeaconSfx?.startBgm?.("select");
      else window.BeaconSfx?.startBgm?.("lobby_fighter", { isLobby: true });
      renderOverlay();
    } else if (d.action === "state") {
      const prevPhase = state.phase;
      state.phase = d.phase;
      state.mode = "online";
      if (d.settings) state.settings = { ...state.settings, ...d.settings };
      if ("p1User" in d) state.p1User = d.p1User;
      if ("p2User" in d) state.p2User = d.p2User;
      if (typeof d.p1Streak === "number") state.p1Streak = d.p1Streak;
      if (Array.isArray(d.queue)) state.queue = d.queue;
      if (Array.isArray(d.spectators)) state.spectators = d.spectators;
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
        window.BeaconSfx?.startBgm?.(stageBgm());
        renderOverlay();
      } else if (state.phase === "match_end" && prevPhase !== "match_end") {
        const neededRounds = state.settings.roundsToWin || 2;
        const winner = state.fighters.find((f) => f.roundsWon >= neededRounds);
        window.BeaconSfx?.startBgm?.("victory");
        if (amISeated()) awardMatchBeacons(winner);
        else renderOverlay();
      } else if (state.phase === "lobby" && prevPhase !== "lobby") {
        if (state.screen === "char_select") window.BeaconSfx?.startBgm?.("select");
        else window.BeaconSfx?.startBgm?.("lobby_fighter", { isLobby: true });
        renderOverlay();
      } else if (prevPhase === "match_end" && state.phase !== "match_end") {
        // Rematch / next challenger goes straight from the result card to a new match: clear the
        // Victory/Defeated card and switch back from the victory music to the fight music.
        state.awarded = false;
        window.BeaconSfx?.startBgm?.(stageBgm());
        renderOverlay();
      }
      syncBarQueueBtn();
    }
  }

  function removeUser(u) {
    if (!u) return;
    let changed = false;
    if (state.p1User === u) {
      state.p1User = null; state.p1Name = ""; state.p1Ready = false; state.p1Streak = 0; changed = true;
      if (state.phase !== "lobby" && state.fighters[0]) {
        state.fighters[0].isBot = true;
        state.fighters[0].name = `${heroMeta(state.fighters[0].charId).name} (CPU)`;
        addPopup(W / 2, 160, "P1 DISCONNECTED — CPU TAKING OVER", "#fde047", true);
      }
    }
    if (state.p2User === u) {
      state.p2User = null; state.p2Name = ""; state.p2Ready = false; changed = true;
      if (state.phase !== "lobby" && state.fighters[1]) {
        state.fighters[1].isBot = true;
        state.fighters[1].name = `${heroMeta(state.fighters[1].charId).name} (CPU)`;
        addPopup(W / 2, 160, "P2 DISCONNECTED — CPU TAKING OVER", "#fde047", true);
      }
    }
    if (state.queue.some((q) => q.user === u)) {
      state.queue = state.queue.filter((q) => q.user !== u);
      changed = true;
    }
    if (state.spectators.some((sp) => sp.user === u)) {
      state.spectators = state.spectators.filter((sp) => sp.user !== u);
      changed = true;
    }
    if (changed) {
      if (state.phase === "lobby") {
        fillOpenSeats();
        renderOverlay();
        sendLobbyState();
      } else {
        broadcastMatchState();
      }
    }
  }

  function pruneAbsent(presentSet) {
    if (!presentSet || !amIHost()) return;
    if (state.p1User && !presentSet.has(state.p1User)) removeUser(state.p1User);
    if (state.p2User && !presentSet.has(state.p2User)) removeUser(state.p2User);
    for (const q of [...state.queue]) if (!presentSet.has(q.user)) removeUser(q.user);
    for (const sp of [...state.spectators]) if (!presentSet.has(sp.user)) removeUser(sp.user);
  }

  window.BeaconFighter = { mount, unmount, reset, handleMessage, removeUser, pruneAbsent };
})();
