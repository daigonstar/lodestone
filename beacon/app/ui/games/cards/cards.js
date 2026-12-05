// Beacon Cards: Blackjack and Texas Hold'em against the Beacon fighters. A solo table inside a call:
// nothing about it is sent to anyone. Rules are in rules.js, art loading in sprites.js.
(function () {
  const R = window.BeaconCardRules;
  const W = 1280, H = 720, SCALE = 1.5; // drawn at 1920x1080, laid out in 1280x720
  const SAVE_KEY = "beacon_cards_v1";
  const START_CHIPS = 1000;
  const BUY_IN = 1000;

  const FIGHTERS = [
    { id: "dealer",   name: "House Dealer", blurb: "Plays it straight down the middle." },
    { id: "astrella", name: "Astrella",     blurb: "Tight and calculated." },
    { id: "renji",    name: "Renji",        blurb: "Presses every good hand." },
    { id: "kuro",     name: "Kuro",         blurb: "Slow-plays monsters." },
    { id: "ignis",    name: "Ignis",        blurb: "Aggressive, loves a bluff." },
    { id: "sakura",   name: "Sakura",       blurb: "Steady with a sharp edge." },
    { id: "volt",     name: "Volt",         blurb: "Acts at lightning speed." },
    { id: "chrono",   name: "Chrono",       blurb: "Balanced and patient." },
  ];
  const fighter = (id) => FIGHTERS.find((f) => f.id === id) || FIGHTERS[0];
  // Characters you can play as: everyone but the house dealer.
  const playable = (id) => id !== "dealer" && FIGHTERS.some((f) => f.id === id);

  const state = {
    mounted: false, box: null, ctx: null, canvas: null, g: null, raf: 0,
    art: null, loading: 0, error: "",
    picking: "me", // which choice the lobby's character grid is making: "me" or "rival"
    look: null, // the equipped table and card back, from the Beacon store
    save: null, screen: "lobby", rules: false,
    bj: null, bet: 0,
    poker: null, raiseTo: 0, think: null, dealAt: 0,
    hits: [], press: null, drag: false, focus: null, padPrev: {},
    anims: new Map(), busyUntil: 0, lastStart: 0, stepAt: 0,
    callouts: [], coins: [], notice: null, announced: false, leaveArmed: 0,
  };

  // ---------------------------------------------------------------- saving

  function loadSave() {
    let d = {};
    try { d = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}"); } catch {}
    const n = (v, fallback) => (Number.isFinite(v) && v >= 0 ? v : fallback);
    const heroId = window.BeaconCosmetics?.loadSave().selectedHero; // first guess: the hero used elsewhere
    const s = {
      // Chips that were on a table when Beacon last closed come back to the bankroll.
      bankroll: n(d.bankroll, START_CHIPS) + n(d.pokerStack, 0) + n(d.bjAtRisk, 0),
      pokerStack: 0, bjAtRisk: 0,
      lastBet: n(d.lastBet, 0),
      bjWins: n(d.bjWins, 0),
      mode: d.mode === "poker" ? "poker" : "blackjack",
      fighter: fighter(d.fighter).id,
      me: playable(d.me) ? d.me : playable(heroId) ? heroId : "renji",
      seats: d.seats === 4 ? 4 : 2,
    };
    if (s.fighter === s.me) s.fighter = "dealer"; // you can't sit across from yourself
    return s;
  }

  function persist() {
    const s = state.save;
    if (!s) return;
    s.pokerStack = state.poker ? state.poker.game.players[0].stack : 0;
    s.bjAtRisk = state.bj ? state.bj.atRisk() : 0;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch {}
  }

  const bank = {
    get chips() { return state.save.bankroll; },
    set chips(v) { state.save.bankroll = v; },
  };

  function awardBeacons(amount, why) {
    const cos = window.BeaconCosmetics;
    if (!cos) return;
    const s = cos.loadSave();
    s.beacons += amount;
    cos.saveState(s);
    note(`✦ +${amount} Beacons: ${why}`);
  }

  // ---------------------------------------------------------------- small helpers

  const sfx = (name) => window.BeaconSfx?.play(name);
  const now = () => performance.now();
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const chipsText = (v) => (Number.isInteger(v) ? v : v.toFixed(1)).toLocaleString();
  const note = (text) => { state.notice = { text, until: now() + 3200 }; };
  const busy = () => now() < state.busyUntil;

  function resetAnims() {
    state.anims.clear();
    state.busyUntil = 0;
    state.lastStart = 0;
  }

  function showCallout(key, opts = {}) {
    const t = now() + (opts.delay || 0);
    state.callouts.push({ key, t0: t, until: t + (opts.dur || 1900), burst: opts.burst !== false, flash: !!opts.flash });
    if (opts.coins) {
      for (let i = 0; i < 16; i++) {
        state.coins.push({ x: 640 + (Math.random() - 0.5) * 520, y: 300 + Math.random() * 60, vx: (Math.random() - 0.5) * 220, vy: -180 - Math.random() * 260, t0: t, size: 26 + Math.random() * 30 });
      }
    }
  }

  // ---------------------------------------------------------------- drawing primitives

  function img(image, x, y, w, h) { state.g.drawImage(image, x, y, w, h); }

  // Fits an image inside a box, keeping its shape.
  function fit(image, x, y, w, h) {
    const k = Math.min(w / image.width, h / image.height);
    const dw = image.width * k, dh = image.height * k;
    img(image, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }

  // Nine-slice: corners keep their shape while the middle stretches.
  function nine(image, x, y, w, h, src, dst) {
    const g = state.g;
    dst = Math.min(dst, w / 2, h / 2);
    const sx = [0, src, image.width - src, image.width], sy = [0, src, image.height - src, image.height];
    const dx = [x, x + dst, x + w - dst, x + w], dy = [y, y + dst, y + h - dst, y + h];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      const dw = dx[c + 1] - dx[c], dh = dy[r + 1] - dy[r];
      if (dw > 0 && dh > 0) g.drawImage(image, sx[c], sy[r], sx[c + 1] - sx[c], sy[r + 1] - sy[r], dx[c], dy[r], dw, dh);
    }
  }

  const panel = (x, y, w, h) => nine(state.art.ui.panel, x, y, w, h, 125, Math.min(52, h * 0.3));
  const banner = (x, y, w, h) => nine(state.art.ui.banner, x, y, w, h, 85, Math.min(30, h * 0.42));
  const pill = (x, y, w, h) => nine(state.art.ui.pill, x, y, w, h, 70, h / 2);

  function text(str, x, y, size = 18, color = "#fff", align = "center", maxWidth) {
    const g = state.g;
    g.font = `bold ${size}px monospace`;
    g.textAlign = align;
    g.textBaseline = "middle";
    g.fillStyle = "#07060d";
    g.fillText(str, x + 2, y + 2, maxWidth);
    g.fillStyle = color;
    g.fillText(str, x, y, maxWidth);
  }

  function hit(id, x, y, w, h, fn, disabled) {
    if (!disabled) state.hits.push({ id, x, y, w, h, fn });
  }

  function button(id, color, x, y, w, h, label, fn, opts = {}) {
    const g = state.g;
    const down = state.press === id || opts.on;
    const pair = state.art.ui.buttons[color];
    g.save();
    if (opts.disabled) g.globalAlpha = 0.4;
    nine(pair[down ? 1 : 0], x, y, w, h, 70, Math.min(18, h * 0.3));
    const push = down ? 2 : 0;
    text(label, x + w / 2, y + h / 2 - (opts.key ? 7 : 2) + push, opts.size || 18, "#fff", "center", w - 16);
    if (opts.key) text(opts.key, x + w / 2, y + h / 2 + 15 + push, 11, "#ffe9a8");
    g.restore();
    hit(id, x, y, w, h, fn, opts.disabled);
  }

  function iconButton(id, name, x, y, size, fn) {
    fit(state.art.ui.icons[name], x, y, size, size);
    hit(id, x, y, size, size, fn);
  }

  function portrait(id, x, y, size) {
    nine(state.art.ui.frame, x, y, size, size, 105, size * 0.26);
    const inset = size * 0.1;
    fit(state.art.portraits[id === "you" ? state.save.me : id], x + inset, y + inset, size - inset * 2, size - inset * 2);
  }

  // The VIP chip that marks your own portrait.
  function vipChip(x, y, size) {
    fit(state.art.chips.vip, x, y, size, size);
  }

  // A pile that stands for an amount: the biggest chips first.
  function chipPile(amount, x, y, size = 34) {
    if (!(amount > 0)) return;
    let left = amount;
    const picks = [];
    for (const v of [1000, 500, 100, 25, 5, 1]) {
      while (left >= v && picks.length < 4) { picks.push(v); left -= v; }
    }
    if (!picks.length) picks.push(1);
    const kinds = [...new Set(picks)].slice(0, 3);
    kinds.forEach((v, i) => fit(state.art.stacks[v], x + (i - kinds.length / 2) * size * 0.82, y - size, size, size * 1.45));
  }

  function aura(x, y, w, h) {
    const g = state.g;
    g.save();
    g.globalAlpha = 0.72 + Math.sin(now() / 140) * 0.28;
    img(state.art.vfx.aura, x - w * 0.23, y - h * 0.19, w * 1.46, h * 1.38);
    g.restore();
  }

  // A card slides in face down from where it starts, then turns over if it should be seen.
  function card(key, c, tx, ty, w, h, faceUp, from, opts = {}) {
    const t = now();
    let a = state.anims.get(key);
    if (!a) {
      state.lastStart = Math.max(t, state.lastStart + 130);
      a = { sx: from.x, sy: from.y, tx, ty, t0: state.lastStart, face: false, flipAt: 0, heard: false };
      state.anims.set(key, a);
      state.busyUntil = Math.max(state.busyUntil, a.t0 + 280);
    }
    const eased = (p) => 1 - Math.pow(1 - p, 3);
    let p = clamp((t - a.t0) / 270, 0, 1);
    if (a.tx !== tx || a.ty !== ty) {
      a.sx += (a.tx - a.sx) * eased(p); a.sy += (a.ty - a.sy) * eased(p);
      a.tx = tx; a.ty = ty; a.t0 = t; p = 0;
    }
    if (t < a.t0) return;
    if (!a.heard) { a.heard = true; sfx("cardSlide"); }
    if (faceUp && !a.face && p >= 1) { a.face = true; a.flipAt = t; sfx("cardFlip"); state.busyUntil = Math.max(state.busyUntil, t + 220); }
    if (!faceUp) a.face = false;
    const x = a.sx + (a.tx - a.sx) * eased(p);
    const y = a.sy + (a.ty - a.sy) * eased(p) - (opts.lift ? 12 : 0);
    const f = a.face ? clamp((t - a.flipAt) / 200, 0, 1) : 0;
    const showFace = a.face && f >= 0.5;
    const squash = a.face ? Math.max(0.04, Math.abs(1 - 2 * f)) : 1;
    const image = showFace ? state.art.cards[c.s + c.r] : state.art.backs[state.look.back.back];
    const g = state.g;
    g.save();
    g.fillStyle = "rgba(0,0,0,.35)";
    g.fillRect(x + (w * (1 - squash)) / 2 + 4, y + 6, w * squash - 2, h - 2);
    if (opts.dim) g.filter = "brightness(0.5)";
    img(image, x + (w * (1 - squash)) / 2, y, w * squash, h);
    g.restore();
    if (opts.glow && p >= 1) aura(x, y, w, h);
  }

  function background() {
    const art = state.art.tables[state.look.table.id];
    img(art, 0, 0, W, H);
  }

  function hud(title) {
    const s = state.save;
    iconButton("back", "back", 14, 12, 50, goBack);
    iconButton("sound", window.BeaconSfx?.isMuted() ? "soundOff" : "soundOn", W - 120, 12, 50, () => { window.BeaconSfx?.toggleMute(); });
    iconButton("info", "info", W - 64, 12, 50, () => { state.rules = !state.rules; sfx("click"); });
    pill(74, 18, 240, 38);
    text(`BANK ${chipsText(s.bankroll)}`, 194, 37, 17, "#ffe27a");
    if (title) { pill(W - 428, 18, 296, 38); text(title, W - 280, 37, 15, "#bfeaff", "center", 270); }
  }

  // ---------------------------------------------------------------- lobby

  function choose(patch) {
    Object.assign(state.save, patch);
    persist();
    sfx("click");
  }

  // Picking the character on the other side of the table swaps the two.
  function pickCharacter(id) {
    const s = state.save;
    if (state.picking === "me") choose({ me: id, fighter: s.fighter === id ? s.me : s.fighter });
    else choose({ fighter: id, me: s.me === id ? (playable(s.fighter) ? s.fighter : FIGHTERS.find((f) => playable(f.id) && f.id !== id).id) : s.me });
  }

  function drawLobby() {
    const s = state.save;
    background();
    state.g.fillStyle = "rgba(5,6,14,.45)";
    state.g.fillRect(0, 0, W, H);
    hud();
    banner(390, 8, 500, 62);
    text("BEACON CARDS", 640, 39, 30, "#ffe27a");

    button("mode-bj", "green", 310, 82, 220, 60, "BLACKJACK", () => choose({ mode: "blackjack" }), { on: s.mode === "blackjack", size: 20 });
    button("mode-poker", "gold", 550, 82, 220, 60, "TEXAS HOLD'EM", () => choose({ mode: "poker" }), { on: s.mode === "poker", size: 20 });
    if (s.mode === "poker") {
      button("seats-2", "blue", 800, 82, 130, 60, "HEADS-UP", () => choose({ seats: 2 }), { on: s.seats === 2, size: 15 });
      button("seats-4", "blue", 940, 82, 130, 60, "4 SEATS", () => choose({ seats: 4 }), { on: s.seats === 4, size: 15 });
    }
    state.g.strokeStyle = "#38e8ff";
    state.g.lineWidth = 3;
    state.g.strokeRect(s.mode === "poker" ? 546 : 306, 78, 228, 68);
    if (s.mode === "poker") state.g.strokeRect(s.seats === 4 ? 936 : 796, 78, 138, 68);

    const other = s.mode === "poker" ? "RIVAL" : "DEALER";
    [["me", 330, `PLAY AS: ${fighter(s.me).name.toUpperCase()}`], ["rival", 650, `${other}: ${fighter(s.fighter).name.toUpperCase()}`]].forEach(([which, x, label]) => {
      button("pick-" + which, "blue", x, 149, 300, 31, label, () => { state.picking = which; sfx("click"); }, { size: 14 });
      if (state.picking === which) { state.g.strokeStyle = "#38e8ff"; state.g.lineWidth = 3; state.g.strokeRect(x - 3, 147, 306, 35); }
    });
    FIGHTERS.forEach((f, i) => {
      const x = 118 + (i % 4) * 266, y = 184 + Math.floor(i / 4) * 177;
      const mine = s.me === f.id, across = s.fighter === f.id;
      const off = state.picking === "me" && !playable(f.id);
      state.g.save();
      if (off) state.g.globalAlpha = 0.45;
      panel(x, y, 246, 166);
      portrait(f.id, x + 66, y + 10, 114);
      if (state.picking === "me" ? mine : across) aura(x + 66, y + 10, 114, 114);
      text(f.name.toUpperCase(), x + 123, y + 141, 16, mine || across ? "#ffe27a" : "#fff", "center", 220);
      state.g.restore();
      if (mine || across) {
        pill(x + 10, y + 10, 60, 24);
        text(mine ? "YOU" : other, x + 40, y + 23, 11, mine ? "#8dffa8" : "#ffb4a8", "center", 50);
      }
      hit("f-" + f.id, x, y, 246, 166, () => pickCharacter(f.id), off);
    });

    const f = fighter(s.fighter);
    panel(118, 544, 1044, 148);
    img(state.art.backs[state.look.back.back], 152, 562, 72, 113);
    text(f.name, 250, 582, 22, "#ffe27a", "left");
    text(f.blurb, 250, 612, 16, "#fff", "left", 440);
    text(`${state.look.table.name} · ${state.look.back.name} backs`, 250, 640, 14, "#bfeaff", "left", 450);
    text(s.mode === "poker" ? `Blinds 5/10 · buy-in up to ${BUY_IN}` : "6 decks · dealer stands on 17 · blackjack pays 3:2", 250, 664, 13, "#9fb4d8", "left", 450);
    const broke = s.bankroll < (s.mode === "poker" ? 10 : 1);
    button("store", "blue", 720, 580, 190, 74, "STORE", openStore, { size: 20 });
    if (broke) button("rebuy", "gold", 930, 580, 200, 74, "FREE REBUY", rebuy, { size: 18 });
    else button("sit", "green", 930, 580, 200, 74, "TAKE A SEAT", sit, { size: 20, key: "SPACE" });
  }

  function refreshLook() {
    state.look = window.BeaconCosmetics.cardLook();
  }

  // Tables and card backs are bought with Beacons in the shared Beacon store.
  function openStore() {
    sfx("click");
    window.BeaconCosmetics.openShop({ tab: "tables" }, () => { if (state.mounted) refreshLook(); });
  }

  function rebuy() {
    state.save.bankroll += START_CHIPS;
    persist();
    sfx("chip");
    note(`Bankroll topped up with ${START_CHIPS} free chips.`);
  }

  function sit() {
    const s = state.save;
    resetAnims();
    state.callouts = []; state.coins = [];
    state.announced = true;
    if (s.mode === "blackjack") {
      if (s.bankroll < 1) return;
      state.bj = new R.Blackjack(bank);
      state.bet = 0;
      state.screen = "blackjack";
    } else {
      if (s.bankroll < 10) return;
      const buyIn = Math.min(BUY_IN, Math.floor(s.bankroll));
      s.bankroll -= buyIn;
      newPokerTable(buyIn);
      state.screen = "poker";
    }
    persist();
    sfx("start");
  }

  function goBack() {
    if (state.rules) { state.rules = false; return; }
    if (state.screen === "blackjack") {
      if (state.bj.atRisk()) return note("Finish the hand before leaving the table.");
      state.bj = null;
    } else if (state.screen === "poker") {
      const g = state.poker.game;
      if (g.street !== "done" && g.street !== "idle" && g.players[0].total > 0 && now() > state.leaveArmed) {
        state.leaveArmed = now() + 3000;
        return note("Press Back again to leave. Chips you put in this pot are lost.");
      }
      state.save.bankroll += g.players[0].stack;
      state.poker = null;
    } else return;
    state.screen = "lobby";
    resetAnims();
    state.callouts = []; state.coins = [];
    persist();
    sfx("click");
  }

  // ---------------------------------------------------------------- Blackjack

  const SHOE = { x: 1080, y: 120 };

  function addBet(value) {
    const bj = state.bj;
    if (bj.phase === "done") clearTable();
    if (state.bet + value > state.save.bankroll) return note("Not enough chips for that.");
    state.bet += value;
    sfx("chip");
  }

  // Takes the last round's cards off the table so a new bet can be placed.
  function clearTable() {
    const bj = state.bj;
    if (bj.phase !== "done") return;
    bj.discards += bj.dealer.length + bj.hands.reduce((n, h) => n + h.cards.length, 0);
    bj.dealer = []; bj.hands = []; bj.phase = "betting";
    state.callouts = []; state.coins = [];
    resetAnims();
  }

  function dealBlackjack() {
    const bj = state.bj;
    const bet = state.bet || (bj.phase === "done" ? state.save.lastBet : 0);
    if (!bet) return note("Click chips to place a bet first.");
    if (bet > state.save.bankroll) return note("Not enough chips for that bet.");
    clearTable();
    if (!bj.deal(bet)) return;
    resetAnims();
    state.save.lastBet = bet;
    state.bet = 0;
    state.announced = false;
    if (bj.shuffled) note("The cut card came out: fresh 6-deck shoe.");
    sfx("chip");
    persist();
  }

  function bjAction(name) {
    if (busy() || !state.bj[name]()) return;
    sfx(name === "double" || name === "split" ? "chip" : "click");
    persist();
  }

  function announceBlackjack() {
    const bj = state.bj;
    state.announced = true;
    const staked = bj.hands.reduce((n, h) => n + h.bet, 0);
    const paid = bj.hands.reduce((n, h) => n + h.payout, 0);
    const results = bj.hands.map((h) => h.result);
    if (results.includes("blackjack")) { showCallout("blackjack", { coins: true }); sfx("win"); }
    else if (results.every((r) => r === "bust")) { showCallout("bust", { burst: false }); sfx("bust"); }
    else if (paid > staked) { showCallout("win", { coins: true }); sfx("win"); }
    else if (paid === staked && results.includes("push")) { showCallout("push", { burst: false }); sfx("click"); }
    else if (results.includes("bust")) { showCallout("bust", { burst: false }); sfx("bust"); }
    else { note("Dealer wins."); sfx("lose"); }
    const wins = results.filter((r) => r === "win" || r === "blackjack").length;
    for (let i = 0; i < wins; i++) {
      state.save.bjWins += 1;
      if (state.save.bjWins % 10 === 0) awardBeacons(8, "10 Blackjack hands won");
    }
    persist();
  }

  function drawBlackjack() {
    const bj = state.bj, s = state.save, art = state.art;
    const f = fighter(s.fighter);
    background();
    hud(`SHOE ${bj.shoe.length || 312} · BLACKJACK 3:2`);

    portrait(f.id, 84, 82, 112);
    pill(70, 196, 140, 30);
    text(f.name, 140, 212, 13, "#fff", "center", 124);
    // You, beside your side of the table.
    portrait("you", 96, 232, 84);
    vipChip(186, 246, 44);
    pill(78, 312, 120, 26);
    text("You", 138, 326, 13, "#8dffa8");
    fit(art.props.rack, 232, 76, 150, 100);
    fit(art.props.tray, 880, 78, 130, 110);
    if (bj.discards) text(`${bj.discards}`, 945, 192, 13, "#9fb4d8");
    fit(art.props.shoe, 1052, 70, 150, 150);
    if (bj.shuffled && bj.phase !== "betting") fit(art.props.cutCard, 1010, 190, 58, 44);

    const CW = 100, CH = 157;
    const dealerW = CW + Math.max(0, bj.dealer.length - 1) * 66;
    bj.dealer.forEach((c, i) => card("d" + c.id, c, 640 - dealerW / 2 + i * 66, 100, CW, CH, i !== 1 || bj.holeShown, SHOE));
    if (bj.dealer.length) {
      const shown = bj.holeShown ? bj.dealer : bj.dealer.filter((_, i) => i !== 1);
      pill(595, 264, 90, 30);
      text(String(R.handValue(shown).total), 640, 280, 17, "#fff");
    } else {
      fit(art.props.slot, 590, 100, 100, 157);
      text("Dealer hits to 16 and stands on all 17s", 640, 290, 14, "#d7f5df");
    }

    const n = bj.hands.length;
    const spread = n > 3 ? 235 : n > 2 ? 270 : 340;
    bj.hands.forEach((h, i) => {
      const cx = 640 + (i - (n - 1) / 2) * spread;
      const step = Math.min(46, 150 / Math.max(1, h.cards.length - 1));
      const w = CW + (h.cards.length - 1) * step;
      const active = bj.phase === "player" && bj.active === i;
      if (active) { state.g.save(); state.g.globalAlpha = 0.75 + Math.sin(now() / 170) * 0.25; img(art.props.slot, cx - w / 2 - 18, 313, w + 36, CH + 36); state.g.restore(); }
      h.cards.forEach((c, k) => card("p" + c.id, c, cx - w / 2 + k * step, 331, CW, CH, true, SHOE));
      const v = R.handValue(h.cards);
      const label = v.total > 21 ? `${v.total} BUST` : v.soft && v.total < 21 ? `SOFT ${v.total}` : String(v.total);
      pill(cx - 75, 503, 150, 30);
      text(label, cx, 519, 15, "#fff");
      chipPile(h.bet, cx - 100, 532, 30);
      const result = bj.phase === "done" && !busy() ? h.result.toUpperCase() : "";
      text(`${chipsText(h.bet)}${result ? " · " + result : ""}`, cx, 550, 14, result && h.payout > h.bet ? "#8dffa8" : "#ffe27a");
    });

    const betting = bj.phase === "betting" || bj.phase === "done";
    if (!n) {
      fit(art.props.slot, 590, 330, 100, 157);
      chipPile(state.bet, 640, 470, 44);
      pill(560, 503, 160, 30);
      text(`BET ${chipsText(state.bet)}`, 640, 519, 16, "#ffe27a");
    }

    if (betting && !(bj.phase === "done" && busy())) {
      window.BeaconCardArt.CHIP_VALUES.forEach((v, i) => {
        const x = 96 + i * 82, off = state.bet + v > s.bankroll;
        state.g.save();
        if (off) state.g.globalAlpha = 0.35;
        fit(art.chips[v], x, 588 + (state.press === "chip" + v ? 3 : 0), 74, 74);
        state.g.restore();
        hit("chip" + v, x, 588, 74, 74, () => addBet(v), off);
      });
      if (bj.phase === "done" && state.bet === 0 && n) {
        pill(96, 665, 492, 26);
        text(`New bet: click a chip, or Space to repeat ${chipsText(s.lastBet)}`, 342, 678, 13, "#d7f5df");
      }
      button("clear", "red", 620, 590, 120, 70, "CLEAR", () => { clearTable(); state.bet = 0; sfx("click"); }, { disabled: !state.bet && bj.phase !== "done" });
      button("rebet", "blue", 750, 590, 120, 70, "REBET", () => { clearTable(); if (s.lastBet <= s.bankroll) { state.bet = s.lastBet; sfx("chip"); } else note("Not enough chips to repeat that bet."); }, { disabled: !s.lastBet });
      button("deal", "gold", 880, 590, 170, 70, "DEAL", dealBlackjack, { disabled: !(state.bet || (bj.phase === "done" && s.lastBet && s.lastBet <= s.bankroll)), key: "SPACE" });
      if (s.bankroll < 1 && !state.bet) button("rebuy", "green", 1060, 590, 150, 70, "REBUY", rebuy);
    } else if (!betting) {
      const wait = bj.phase !== "player" || busy();
      button("hit", "green", 340, 590, 140, 70, "HIT", () => bjAction("hit"), { disabled: wait, key: "H" });
      button("stand", "red", 495, 590, 140, 70, "STAND", () => bjAction("stand"), { disabled: wait, key: "S / SPACE" });
      button("double", "gold", 650, 590, 140, 70, "DOUBLE", () => bjAction("double"), { disabled: wait || !bj.canDouble(), key: "D" });
      button("split", "blue", 805, 590, 140, 70, "SPLIT", () => bjAction("split"), { disabled: wait || !bj.canSplit(), key: "P" });
    }
  }

  function updateBlackjack(t) {
    const bj = state.bj;
    if (busy()) return;
    if (bj.phase === "dealer") {
      if (t - state.stepAt < 380) return;
      state.stepAt = t;
      bj.dealerStep();
      persist();
    } else if (bj.phase === "done" && !state.announced) announceBlackjack();
  }

  // ---------------------------------------------------------------- Texas Hold'em

  function newPokerTable(playerStack) {
    const f = fighter(state.save.fighter);
    const rivals = [f];
    const pool = FIGHTERS.filter((x) => x.id !== f.id && x.id !== state.save.me && x.id !== "dealer");
    while (rivals.length < state.save.seats - 1) rivals.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    // The chosen fighter sits across the table.
    if (rivals.length === 3) [rivals[0], rivals[1]] = [rivals[1], rivals[0]];
    const seats = [{ id: "you", name: "You", stack: playerStack }, ...rivals.map((r) => ({ id: r.id, name: r.name, stack: BUY_IN }))];
    state.poker = { game: new R.Holdem(seats), allinSeen: new Set(), tokens: {}, won: false };
    nextHand();
  }

  function nextHand() {
    const pk = state.poker;
    resetAnims();
    state.callouts = []; state.coins = [];
    state.think = null; state.dealAt = 0;
    pk.allinSeen.clear();
    if (!pk.game.startHand()) return;
    state.announced = false;
    state.raiseTo = pk.game.currentBet + pk.game.minRaise;
    sfx("chip");
    persist();
  }

  // Where each seat's portrait and cards go, by table size.
  function seatLayout(n) {
    const you = { px: 380, py: 438, cx: 548, cy: 424, w: 90, h: 141, bx: 640, by: 413, tx: 770, ty: 468 };
    const top = { px: 470, py: 74, cx: 590, cy: 78, w: 68, h: 107, bx: 640, by: 224, tx: 750, ty: 126 };
    const left = { px: 84, py: 224, cx: 76, cy: 372, w: 68, h: 107, bx: 288, by: 342, tx: 215, ty: 238 };
    const right = { px: 1100, py: 224, cx: 1060, cy: 372, w: 68, h: 107, bx: 992, by: 342, tx: 1034, ty: 238 };
    return n === 2 ? [you, top] : [you, left, top, right];
  }

  function pokerAct(type, to) {
    const g = state.poker.game;
    if (busy() || g.toAct !== 0 || g.pending) return;
    if (!g.act(type, to)) return;
    afterMove(0);
  }

  function checkOrCall() {
    const o = state.poker.game.toAct === 0 && state.poker.game.options();
    if (o) pokerAct(o.canCheck ? "check" : "call");
  }

  function raiseNow() {
    const g = state.poker.game;
    const o = g.toAct === 0 && g.options();
    if (!o || !o.canRaise) return;
    const to = clamp(Math.round(state.raiseTo), o.minTo, o.maxTo);
    pokerAct(to >= o.maxTo ? "allin" : "raise", to);
  }

  function afterMove(seat) {
    const pk = state.poker, g = pk.game;
    const p = g.players[seat];
    if (p.allin && !p.folded && !pk.allinSeen.has(seat)) {
      pk.allinSeen.add(seat);
      showCallout("allin", { dur: 1300, flash: true });
      sfx("allin");
    } else sfx(p.status === "FOLD" ? "cardSlide" : p.status === "CHECK" ? "click" : "chip");
    state.think = null;
    state.stepAt = now();
    persist();
  }

  function announcePoker() {
    const pk = state.poker, g = pk.game, res = g.result;
    state.announced = true;
    const names = res.winners.map((i) => g.players[i].name).join(" & ");
    const handName = res.showdown ? res.hands[res.winners[0]].name : "";
    const iWon = res.won[0] > g.players[0].total || res.winners.includes(0);
    if (handName === "Royal Flush") { showCallout("royal", { coins: true, dur: 2600 }); sfx("win"); }
    else if (iWon) { showCallout("win", { coins: true }); sfx("win"); }
    else if (g.players[0].stack === 0) { showCallout("bust", { burst: false }); sfx("bust"); }
    else sfx(g.players[0].folded ? "click" : "lose");
    pk.summary = res.showdown ? `${names} ${res.winners.length > 1 || names === "You" ? "win" : "wins"} with ${handName}` : `${names} ${names === "You" ? "take" : "takes"} the pot`;
    const knocked = g.players.filter((p, i) => i > 0 && !p.out && p.stack === 0).length;
    if (knocked && res.winners.includes(0)) awardBeacons(8 * knocked, "opponent knocked out");
    if (!pk.won && g.players[0].stack > 0 && g.players.slice(1).every((p) => p.stack === 0)) {
      pk.won = true;
      awardBeacons(40, "table won");
    }
    persist();
  }

  function drawSeat(i, at) {
    const g = state.poker.game, p = g.players[i], art = state.art;
    const res = g.street === "done" && !busy() ? g.result : null;
    const size = i === 0 ? 108 : 96;
    const gone = p.stack === 0 && (p.out || (g.street === "done" && !p.allin));
    const turn = g.toAct === i && g.street !== "done";
    state.g.save();
    if (turn) {
      state.g.globalAlpha = 0.8 + Math.sin(now() / 160) * 0.2;
      img(art.props.ring, at.px - size * 0.24, at.py - size * 0.2, size * 1.48, size * 1.42);
      state.g.globalAlpha = 1;
    }
    if ((p.folded && g.street !== "done") || gone) state.g.globalAlpha = 0.45;
    portrait(p.id, at.px, at.py, size);
    state.g.restore();
    if (i === 0) vipChip(at.px + size + 6, at.py + 8, 46);
    pill(at.px - 18, at.py + size - 4, size + 36, 28);
    text(`${p.name === "House Dealer" ? "Dealer" : p.name} ${chipsText(p.stack)}`, at.px + size / 2, at.py + size + 11, 12, "#ffe27a", "center", size + 20);
    fit(art.stacks[p.stack >= 1000 ? 1000 : p.stack >= 500 ? 500 : p.stack >= 100 ? 100 : 25], at.px - 34, at.py + size - 52, 28, 44);

    if (!p.out && p.hole.length) {
      const seen = i === 0 || (g.result?.showdown && !p.folded && g.street === "done") || (!p.folded && allCommitted(g));
      const glow = winningIds(res);
      p.hole.forEach((c, k) => {
        if (p.folded && i !== 0) return;
        const win = glow.has(c.id) && res.winners.includes(i);
        card("h" + c.id, c, at.cx + k * (at.w + 8), at.cy, at.w, at.h, seen, { x: 600, y: 270 }, { dim: p.folded, glow: win, lift: win });
      });
    }
    if (p.status && !gone) {
      const sx = i === 0 ? at.cx + at.w + 4 : at.px + size / 2;
      const sy = i === 0 ? at.cy - 15 : at.py + size + 40;
      if (p.status === "ALL-IN") fit(art.chips.allin, sx - 40, sy - 14, 80, 28);
      else { pill(sx - 66, sy - 12, 132, 24); text(p.status, sx, sy + 1, 11, "#bfeaff"); }
    }
    if (p.bet > 0 && g.street !== "done") {
      chipPile(p.bet, at.bx - 34, at.by + 12, 24);
      text(chipsText(p.bet), at.bx + 22, at.by, 14, "#fff", "left");
    }
    if (turn && i > 0 && state.think) {
      const left = clamp((state.think.at - now()) / state.think.total, 0, 1);
      const tx = at.px - 6, ty = at.py - 12;
      if (i !== 2 || g.players.length === 2) fit(art.props.hourglass, at.px + size + 2, at.py + size - 34, 24, 34);
      nine(art.ui.timer, tx, ty, size + 12, 14, 50, 6);
      state.g.fillStyle = "#101226";
      state.g.fillRect(tx + 5 + (size + 2) * left, ty + 3, (size + 2) * (1 - left), 8);
    }
  }

  // Nobody can bet any more and the betting is closed: the hands go face up while the board runs out.
  function allCommitted(g) {
    return g.pending === "deal" && g.live().length > 1 && g.live().filter((p) => !p.allin).length < 2;
  }

  function winningIds(res) {
    const ids = new Set();
    if (res?.showdown) for (const i of res.winners) for (const c of res.hands[i].cards) ids.add(c.id);
    return ids;
  }

  // DEALER / SB / BB buttons glide to their new seats each hand.
  function drawToken(key, seat, layout, slot) {
    const pk = state.poker;
    if (seat < 0) return;
    const at = layout[seat];
    const tx = at.tx + slot * 34, ty = at.ty;
    const tok = pk.tokens[key] || (pk.tokens[key] = { x: tx, y: ty });
    tok.x += (tx - tok.x) * 0.14;
    tok.y += (ty - tok.y) * 0.14;
    fit(state.art.chips[key], tok.x - 17, tok.y - 17, 34, 34);
  }

  function drawPoker() {
    const pk = state.poker, g = pk.game, art = state.art;
    const layout = seatLayout(g.players.length);
    background();
    hud(`HOLD'EM 5/10 · HAND ${g.handNo}`);
    fit(art.props.shoe, 372, 168, 76, 76);

    const CW = 82, CH = 129, bx = 640 - (5 * CW + 4 * 10) / 2;
    const res = g.street === "done" && !busy() ? g.result : null;
    const glow = winningIds(res);
    for (let k = 0; k < 5; k++) fit(art.props.slot, bx + k * (CW + 10), 255, CW, CH);
    // Cards from earlier streets keep their place; new ones fly in.
    g.board.forEach((c, k) => card("b" + c.id, c, bx + k * (CW + 10), 255, CW, CH, true, { x: 600, y: 270 }, { glow: glow.has(c.id), lift: glow.has(c.id), dim: !!res?.showdown && !glow.has(c.id) }));

    const pot = g.street === "done" ? 0 : g.pot();
    if (pot) {
      fit(art.chips.pile, 780, 204, 46, 40);
      pill(830, 210, 150, 30);
      text(`POT ${chipsText(pot)}`, 905, 226, 15, "#ffe27a");
    }

    g.players.forEach((_, i) => drawSeat(i, layout[i]));
    drawToken("dealer", g.button, layout, 0);
    drawToken("sb", g.sbSeat, layout, g.sbSeat === g.button ? 1 : 0);
    drawToken("bb", g.bbSeat, layout, g.bbSeat === g.button ? 1 : 0);

    if (g.street === "done") {
      if (!res) return;
      banner(340, 386, 600, 30);
      text(pk.summary || "", 640, 402, 15, "#ffe27a", "center", 560);
      if (g.players[0].stack === 0) {
        text("You are out of chips at this table.", 640, 600, 16, "#fff");
        button("leave", "red", 520, 625, 240, 68, "BACK TO LOBBY", goBack, { key: "SPACE" });
      } else if (pk.won) {
        fit(art.props.trophy, 870, 560, 90, 130);
        text("TABLE WON!", 640, 600, 24, "#ffe27a");
        button("again", "green", 520, 625, 240, 68, "NEW CHALLENGERS", () => { const stack = g.players[0].stack; newPokerTable(stack); }, { key: "SPACE" });
      } else button("next", "green", 520, 625, 240, 68, "NEXT HAND", nextHand, { key: "SPACE" });
      return;
    }

    const o = g.toAct === 0 && !g.pending ? g.options() : null;
    const off = !o || busy();
    button("fold", "red", 120, 622, 130, 70, "FOLD", () => pokerAct("fold"), { disabled: off, key: "F" });
    button("call", "green", 262, 622, 160, 70, !o || o.canCheck ? "CHECK" : `CALL ${chipsText(o.call)}`, checkOrCall, { disabled: off, key: "C / SPACE" });
    const canRaise = !off && o.canRaise;
    if (canRaise) state.raiseTo = clamp(state.raiseTo, o.minTo, o.maxTo);
    button("raise", "gold", 434, 622, 190, 70, canRaise ? `${g.currentBet ? "RAISE" : "BET"} ${chipsText(Math.round(state.raiseTo))}` : "RAISE", raiseNow, { disabled: !canRaise, key: "R" });
    button("allin", "gold", 636, 622, 120, 70, "ALL-IN", () => pokerAct("allin"), { disabled: off || !o.canAllIn, key: "A" });

    const potTo = (fraction) => clamp(Math.round(g.currentBet + (g.pot() + (o?.call || 0)) * fraction), o.minTo, o.maxTo);
    [["MIN", () => o.minTo], ["½ POT", () => potTo(0.5)], ["POT", () => potTo(1)], ["MAX", () => o.maxTo]].forEach(([label, value], i) => {
      button("preset" + i, "blue", 778 + i * 106, 610, 98, 40, label, () => { state.raiseTo = value(); sfx("click"); }, { disabled: !canRaise, size: 13 });
    });
    state.g.save();
    if (!canRaise) state.g.globalAlpha = 0.4;
    const sx = 790, sw = 400;
    nine(art.ui.track, sx - 14, 658, sw + 28, 30, 90, 24);
    const frac = canRaise && o.maxTo > o.minTo ? (state.raiseTo - o.minTo) / (o.maxTo - o.minTo) : 0;
    fit(art.ui.knob, sx + sw * frac - 20, 653, 40, 40);
    state.g.restore();
    state.slider = canRaise ? { x: sx, w: sw, min: o.minTo, max: o.maxTo } : null;
    hit("slider", sx - 20, 652, sw + 40, 42, null, !canRaise);

    if (g.toAct > 0 && !g.pending) text(`${g.players[g.toAct].name} is thinking…`, 640, 592, 14, "#d7f5df");
    else if (o && !busy()) text("Your turn", 400, 595, 15, "#8dffa8");
  }

  function updatePoker(t) {
    const g = state.poker.game;
    if (busy()) { if (state.think) state.think.at = Math.max(state.think.at, state.busyUntil + 200); return; }
    if (g.street === "done") { if (!state.announced) announcePoker(); return; }
    if (g.pending) {
      if (t - state.stepAt < (allCommitted(g) ? 900 : 450)) return;
      state.stepAt = t;
      g.advance();
      if (g.street !== "done") state.raiseTo = g.currentBet + g.minRaise;
      persist();
      return;
    }
    if (g.toAct <= 0) return;
    const style = R.STYLES[g.players[g.toAct].id] || R.STYLES.dealer;
    if (!state.think || state.think.seat !== g.toAct) {
      const total = style.think * (0.7 + Math.random() * 0.6);
      state.think = { seat: g.toAct, at: t + total, total };
      return;
    }
    if (t < state.think.at) return;
    const seat = g.toAct;
    const move = R.decide(g, style);
    if (!g.act(move.type, move.to)) g.act(g.options().canCheck ? "check" : "fold");
    afterMove(seat);
  }

  // ---------------------------------------------------------------- rules, effects, loop

  const HAND_EXAMPLES = [
    ["Royal Flush", "S14 S13 S12 S11 S10"], ["Straight Flush", "H9 H8 H7 H6 H5"], ["Four of a Kind", "S12 H12 C12 D12 S4"],
    ["Full House", "S13 H13 C13 D5 S5"], ["Flush", "D14 D11 D8 D6 D2"], ["Straight", "S10 H9 C8 D7 S6"],
    ["Three of a Kind", "S7 H7 C7 D13 S2"], ["Two Pair", "S11 H11 C4 D4 S14"], ["Pair", "S10 H10 C13 D6 S3"], ["High Card", "S14 H11 C8 D6 S2"],
  ];

  function drawRules() {
    const g = state.g;
    g.fillStyle = "rgba(4,5,12,.82)";
    g.fillRect(0, 0, W, H);
    state.hits = [];
    panel(70, 40, 1140, 640);
    text("RULES & HAND RANKINGS", 640, 80, 24, "#ffe27a");
    text("BLACKJACK", 130, 130, 18, "#8dffa8", "left");
    ["Get closer to 21 than the dealer.", "Aces count 1 or 11 (soft hands).", "Dealer hits to 16, stands on all 17s.",
      "Blackjack pays 3:2, wins pay 1:1.", "Push returns your bet.", "Double: one more card, double bet.", "Split pairs, up to 4 hands.",
      "Split Aces get one card each.", "", "Keys: H hit · S stand · D double", "P split · Space deal / stand"]
      .forEach((line, i) => text(line, 130, 164 + i * 27, 14, "#fff", "left", 420));
    text("TEXAS HOLD'EM", 130, 482, 18, "#ffe27a", "left");
    ["Best five of your two cards and five shared.", "Blinds 5/10. All-ins make side pots.", "Keys: F fold · C check/call · R raise",
      "A all-in · ←/→ raise size · Space"]
      .forEach((line, i) => text(line, 130, 516 + i * 27, 14, "#fff", "left", 440));
    HAND_EXAMPLES.forEach(([name, ex], i) => {
      const y = 112 + i * 52;
      text(`${i + 1}. ${name}`, 600, y + 24, 15, "#fff", "left", 190);
      ex.split(" ").forEach((k, n) => img(state.art.cards[k], 810 + n * 36, y, 31, 48));
    });
    button("close", "red", 1040, 596, 130, 58, "CLOSE", () => { state.rules = false; sfx("click"); }, { key: "ESC" });
  }

  function drawEffects(t) {
    const art = state.art, g = state.g;
    state.callouts = state.callouts.filter((c) => t < c.until);
    const c = state.callouts.find((x) => t >= x.t0);
    if (c) {
      const age = t - c.t0;
      const pop = age < 220 ? 0.4 + (age / 220) * 0.7 : age < 320 ? 1.1 - ((age - 220) / 100) * 0.1 : 1;
      g.save();
      g.globalAlpha = clamp((c.until - t) / 250, 0, 1);
      if (c.flash) fit(art.vfx.flash, 640 - 190, 330 - 190, 380, 380);
      else if (c.burst) fit(art.vfx.burst[Math.floor(age / 90) % 4], 640 - 230, 330 - 230, 460, 460);
      const image = art.callouts[c.key];
      const w = 470 * pop, h = (w * image.height) / image.width;
      img(image, 640 - w / 2, 330 - h / 2, w, h);
      g.restore();
    }
    state.coins = state.coins.filter((p) => t - p.t0 < 1500);
    for (const p of state.coins) {
      const a = (t - p.t0) / 1000;
      if (a < 0) continue;
      // One coin cluster sprite, drawn small and tumbling.
      g.save();
      g.translate(p.x + p.vx * a, p.y + p.vy * a + 420 * a * a);
      g.rotate(a * (p.vx / 40));
      g.globalAlpha = clamp(1.5 - a, 0, 1);
      fit(art.vfx.coins, -p.size / 2, -p.size / 2, p.size, p.size);
      g.restore();
    }
    if (state.notice && t < state.notice.until) {
      pill(290, 560, 700, 30);
      text(state.notice.text, 640, 576, 14, "#fff", "center", 660);
    }
  }

  function drawLoading() {
    const g = state.g;
    g.fillStyle = "#10132a";
    g.fillRect(0, 0, W, H);
    text(state.error || "Shuffling the decks…", 640, 330, 24, state.error ? "#ff8a8a" : "#ffe27a", "center", 1100);
    if (!state.error) {
      g.fillStyle = "#262b4a"; g.fillRect(440, 375, 400, 14);
      g.fillStyle = "#38e8ff"; g.fillRect(440, 375, 400 * state.loading, 14);
    }
  }

  function frame() {
    const t = now();
    const g = state.g;
    g.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, W, H);
    state.hits = [];
    if (!state.art) return drawLoading();
    if (state.screen === "blackjack") drawBlackjack();
    else if (state.screen === "poker") drawPoker();
    else drawLobby();
    drawEffects(t);
    if (state.rules) drawRules();
    drawFocus();
    pollPad();
    if (!state.rules) {
      if (state.screen === "blackjack" && state.bj) updateBlackjack(t);
      else if (state.screen === "poker" && state.poker) updatePoker(t);
    }
  }

  function loop() {
    if (!state.mounted || !state.canvas?.isConnected) return;
    state.raf = requestAnimationFrame(loop);
    frame();
  }

  // ---------------------------------------------------------------- input

  function point(e) {
    const r = state.canvas.getBoundingClientRect();
    const k = Math.min(r.width / W, r.height / H);
    return { x: (e.clientX - r.left - (r.width - W * k) / 2) / k, y: (e.clientY - r.top - (r.height - H * k) / 2) / k };
  }

  const under = (p) => [...state.hits].reverse().find((h) => p.x >= h.x && p.x <= h.x + h.w && p.y >= h.y && p.y <= h.y + h.h);

  function slide(p) {
    const s = state.slider;
    if (s) state.raiseTo = Math.round(s.min + clamp((p.x - s.x) / s.w, 0, 1) * (s.max - s.min));
  }

  function onPointerDown(e) {
    if (!state.art || e.button !== 0) return;
    const p = point(e);
    const h = under(p);
    state.focus = null;
    if (!h) return;
    state.press = h.id;
    if (h.id === "slider") { state.drag = true; state.canvas.setPointerCapture?.(e.pointerId); slide(p); }
  }

  function onPointerMove(e) {
    if (!state.art) return;
    const p = point(e);
    if (state.drag) slide(p);
    state.canvas.classList.toggle("pointing", !!under(p));
  }

  function onPointerUp(e) {
    const pressed = state.press;
    state.press = null;
    state.drag = false;
    const h = state.art && under(point(e));
    if (h && h.id === pressed) h.fn?.();
  }

  // Keys only count while the table is really on screen and nothing else wants them.
  function listening(e) {
    if (!state.mounted || !state.art || !state.canvas?.isConnected || !state.canvas.offsetParent) return false;
    if (state.canvas.closest(".pip") || document.querySelector("dialog[open], .bi-backdrop")) return false;
    return !e.target?.closest?.("input, textarea, select, button, [contenteditable]");
  }

  function onKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || !listening(e)) return;
    const k = e.code;
    const act = keyAction(k);
    if (!act) return;
    e.preventDefault();
    if (!e.repeat || k.startsWith("Arrow")) act();
  }

  function keyAction(k) {
    if (state.rules) return k === "Escape" || k === "Space" ? () => { state.rules = false; } : null;
    if (state.screen === "lobby") return k === "Space" ? () => { if (state.save.bankroll >= (state.save.mode === "poker" ? 10 : 1)) sit(); } : null;
    if (state.screen === "blackjack") {
      const phase = state.bj.phase;
      if (k === "Space") return () => { if (phase === "player") bjAction("stand"); else if (phase !== "dealer" && !busy()) dealBlackjack(); };
      if (k === "KeyH") return () => bjAction("hit");
      if (k === "KeyS") return () => bjAction("stand");
      if (k === "KeyD") return () => bjAction("double");
      if (k === "KeyP") return () => bjAction("split");
      return null;
    }
    const g = state.poker.game;
    if (k === "Space") {
      return () => {
        if (g.street !== "done") return checkOrCall();
        if (busy()) return;
        if (g.players[0].stack === 0) goBack();
        else if (state.poker.won) newPokerTable(g.players[0].stack);
        else nextHand();
      };
    }
    if (k === "KeyF") return () => pokerAct("fold");
    if (k === "KeyC") return checkOrCall;
    if (k === "KeyR") return raiseNow;
    if (k === "KeyA") return () => pokerAct("allin");
    if (k === "ArrowLeft") return () => { state.raiseTo -= g.bb; };
    if (k === "ArrowRight") return () => { state.raiseTo += g.bb; };
    return null;
  }

  function drawFocus() {
    if (!state.focus) return;
    const h = state.hits.find((x) => x.id === state.focus);
    if (!h) return;
    state.g.strokeStyle = "#38e8ff";
    state.g.lineWidth = 3;
    state.g.strokeRect(h.x - 3, h.y - 3, h.w + 6, h.h + 6);
  }

  function moveFocus(dx, dy) {
    const cur = state.hits.find((x) => x.id === state.focus);
    if (!cur) { state.focus = (state.hits.find((h) => ["sit", "deal", "hit", "call", "next", "close"].includes(h.id)) || state.hits[0])?.id; return; }
    let best = null, score = Infinity;
    for (const h of state.hits) {
      const ex = h.x + h.w / 2 - cur.x - cur.w / 2, ey = h.y + h.h / 2 - cur.y - cur.h / 2;
      const along = dx ? ex * dx : ey * dy, across = Math.abs(dx ? ey : ex);
      if (h !== cur && along > 4 && along + across * 2.2 < score) { score = along + across * 2.2; best = h; }
    }
    if (best) state.focus = best.id;
  }

  // Controller: D-pad or stick moves between buttons, A presses, B goes back.
  function pollPad() {
    const gp = window.BeaconInput?.activeGamepad?.();
    if (!gp || state.canvas.closest(".pip") || !state.canvas.offsetParent || window.BeaconInput.isOpen() || document.querySelector("dialog[open], .bi-backdrop")) { state.padPrev = {}; return; }
    const b = (i) => !!gp.buttons[i]?.pressed;
    const cur = {
      left: b(14) || gp.axes[0] < -0.6, right: b(15) || gp.axes[0] > 0.6,
      up: b(12) || gp.axes[1] < -0.6, down: b(13) || gp.axes[1] > 0.6, a: b(0), b: b(1),
    };
    const pressed = (k) => cur[k] && !state.padPrev[k];
    if (state.focus === "slider" && (pressed("left") || pressed("right"))) state.raiseTo += (cur.right ? 1 : -1) * state.poker.game.bb;
    else if (pressed("left")) moveFocus(-1, 0);
    else if (pressed("right")) moveFocus(1, 0);
    else if (pressed("up")) moveFocus(0, -1);
    else if (pressed("down")) moveFocus(0, 1);
    if (pressed("a")) { const h = state.hits.find((x) => x.id === state.focus); if (h) h.fn?.(); else moveFocus(0, 0); }
    if (pressed("b")) goBack();
    state.padPrev = cur;
  }

  // ---------------------------------------------------------------- Beacon

  function mount(box, ctx) {
    unmount();
    state.mounted = true;
    state.box = box;
    state.ctx = ctx;
    if (!state.save) state.save = loadSave();
    refreshLook();
    box.innerHTML = `
      <div class="app-bar">
        <b>🃏 Beacon Cards</b> <small class="muted">your own table, against the Beacon fighters</small>
        <span class="grow"></span>
        <button type="button" class="ghost" id="app-hide-ctrls">Hide controls</button>
        <button type="button" class="danger" id="cards-stop">Close</button>
      </div>
      <div class="cards-stage-wrap">
        <canvas id="cards-canvas" width="${W * SCALE}" height="${H * SCALE}" aria-label="Beacon Cards table"></canvas>
      </div>`;
    const canvas = box.querySelector("#cards-canvas");
    state.canvas = canvas;
    state.g = canvas.getContext("2d");
    box.querySelector("#cards-stop").onclick = () => ctx.onStop?.();
    box.querySelector("#app-hide-ctrls").onclick = (e) => { e.currentTarget.blur(); ctx.onHideControls?.(); };
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    window.addEventListener("keydown", onKeyDown);
    state.error = "";
    if (!state.art) {
      window.BeaconCardArt.load((p) => { state.loading = p; })
        .then((art) => { state.art = art; })
        .catch((e) => { state.error = e.message; });
    }
    state.raf = requestAnimationFrame(loop);
  }

  function unmount() {
    if (!state.mounted) return;
    state.mounted = false;
    cancelAnimationFrame(state.raf);
    window.removeEventListener("keydown", onKeyDown);
    state.press = null;
    state.drag = false;
    persist();
  }

  // Closing the app or leaving the call: the table is kept, so reopening carries on where you were.
  function reset() {
    if (state.mounted) window.BeaconCosmetics.closeShop();
    unmount();
  }

  window.BeaconCards = { mount, unmount, reset, _state: state };
})();
