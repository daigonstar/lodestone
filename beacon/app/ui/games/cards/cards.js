// Beacon Cards: Blackjack and Texas Hold'em at a table shared by the call, with the Beacon fighters in
// the empty seats. This file draws and takes input. Rules are in rules.js, the table in table.js, what
// goes over the call in net.js, art loading in sprites.js.
(function () {
  const R = window.BeaconCardRules;
  const W = 1280, H = 720, SCALE = 1.5; // drawn at 1920x1080, laid out in 1280x720
  const SAVE_KEY = "beacon_cards_v1";
  const START_CHIPS = 1000;
  const BUY_IN = 1000;
  const BEACONS_MAX_BUY_IN = 100;
  const DEAL_WAIT = 1500;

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
    save: null, screen: "lobby", rules: false, hadTable: false, autoSeat: true,
    bj: null, bet: 0, bjRound: -1, bjPhase: "", bjAnnounced: 0, bjDoneAt: 0,
    net: null, poker: null, raiseTo: 0, turn: null,
    hits: [], press: null, drag: false, focus: null, padPrev: {},
    anims: new Map(), busyUntil: 0, lastStart: 0, mineSince: 0,
    callouts: [], coins: [], notice: null, leaveArmed: 0,
  };

  // ---------------------------------------------------------------- saving

  function getBeacons() {
    return Math.max(0, Math.floor(window.BeaconCosmetics?.loadSave?.().beacons || 0));
  }

  function refreshBeaconsBadge() {
    const btn = state.box?.querySelector("#cards-beacons");
    if (btn) btn.textContent = `✦ ${getBeacons()}`;
  }

  function updateSpecBadge() {
    const el = state.box?.querySelector("#cards-spec-badge");
    if (!el) return;
    const show = state.screen !== "lobby" && !!state.net?.watchingTable && !state.net?.wantSeat;
    el.classList.toggle("hidden", !show);
  }

  function cardShown(key) {
    const a = state.anims.get(key);
    if (!a || !a.face) return false;
    return clamp((now() - a.flipAt) / 200, 0, 1) >= 0.5;
  }

  function setBeacons(amount) {
    const cos = window.BeaconCosmetics;
    if (!cos) return;
    const s = cos.loadSave();
    s.beacons = Math.max(0, Math.floor(amount));
    cos.saveState(s);
    refreshBeaconsBadge();
  }

  function loadSave() {
    let d = {};
    try { d = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}"); } catch {}
    const n = (v, fallback) => (Number.isFinite(v) && v >= 0 ? v : fallback);
    const heroId = window.BeaconCosmetics?.loadSave().selectedHero; // first guess: the hero used elsewhere
    // Beacons that were on a table when Beacon last closed come back to the shared Beacons balance.
    const recoverBeacons = n(d.pokerBeacons, 0) + n(d.bjBeaconsAtRisk, 0);
    if (recoverBeacons > 0) setBeacons(getBeacons() + recoverBeacons);
    const s = {
      // Chips that were on a table when Beacon last closed come back to the bankroll.
      bankroll: n(d.bankroll, START_CHIPS) + n(d.pokerStack, 0) + n(d.bjAtRisk, 0),
      pokerStack: 0, bjAtRisk: 0,
      pokerBeacons: 0, bjBeaconsAtRisk: 0,
      lastBet: n(d.lastBet, 0),
      lastBeaconBet: n(d.lastBeaconBet, 0),
      bjWins: n(d.bjWins, 0),
      mode: d.mode === "poker" ? "poker" : "blackjack",
      currency: d.currency === "beacons" ? "beacons" : "chips",
      fighter: fighter(d.fighter).id,
      me: playable(d.me) ? d.me : playable(heroId) ? heroId : "renji",
      seats: d.seats === 4 ? 4 : 2,
      bjSeats: d.bjSeats === 1 ? 1 : 4, // 1: no fighters at the Blackjack table
      aid: d.aid !== false, // Hold'em: name my current hand and outline its cards
    };
    if (s.fighter === s.me) s.fighter = "dealer"; // you can't sit across from yourself
    return s;
  }

  function persist() {
    const s = state.save;
    if (!s) return;
    // Chips or Beacons on a table are noted, so they come back if Beacon closes without leaving it.
    if (state.net?.currency === "beacons") {
      s.pokerStack = 0;
      s.bjAtRisk = 0;
      s.pokerBeacons = state.net?.held || 0;
      s.bjBeaconsAtRisk = state.net?.atRisk || 0;
    } else {
      s.pokerStack = state.net?.held || 0;
      s.bjAtRisk = state.net?.atRisk || 0;
      s.pokerBeacons = 0;
      s.bjBeaconsAtRisk = 0;
    }
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch {}
  }

  function awardBeacons(amount, why) {
    const cos = window.BeaconCosmetics;
    if (!cos) return;
    setBeacons(getBeacons() + amount);
    const loy = state.save?.me ? cos.addLoyalty?.(state.save.me, { xp: 12, won: true }) : null;
    note(`✦ +${amount} Beacons: ${why}${loy?.leveledUp ? ` · ★ Loyalty Lv.${loy.level}!` : ""}`);
  }

  const activeCurrency = () => view()?.currency || state.net?.lobbyConfig?.currency || (hosting() ? state.save?.currency : "chips") || "chips";
  const isBeaconsMode = () => activeCurrency() === "beacons";
  const balanceOf = (currency) => (currency === "beacons" ? getBeacons() : state.save.bankroll);
  const setBalanceOf = (currency, val) => {
    if (currency === "beacons") setBeacons(val);
    else state.save.bankroll = Math.max(0, val);
  };
  const maxBuyInFor = (currency) => (currency === "beacons" ? BEACONS_MAX_BUY_IN : BUY_IN);
  const minBuyInFor = (mode, currency) => (mode === "poker" ? (currency === "beacons" ? 2 : 10) : 1);
  const moneyText = (v, currency = activeCurrency()) => (currency === "beacons" ? `✦ ${chipsText(v)}` : chipsText(v));

  // ---------------------------------------------------------------- small helpers

  const sfx = (name) => { if (state.mounted) window.BeaconSfx?.play(name); };
  const now = () => performance.now();
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const chipsText = (v) => (Number.isInteger(v) ? v : v.toFixed(1)).toLocaleString();
  const note = (text) => { state.notice = { text, until: now() + 3200 }; };
  const view = () => state.net?.view || null;
  const hosting = () => !!state.ctx?.isHost;
  const nameOf = (user) => state.ctx?.profileOf?.(user)?.name || user;
  const busy = () => now() < state.busyUntil;
  // Your action buttons wait for the cards to land, but never for more than a moment: on your turn they
  // must always unlock, whatever the animations are doing.
  const dealing = () => busy() && now() - state.mineSince < DEAL_WAIT;
  function noteTurn(mine) {
    if (!mine) state.mineSince = 0;
    else if (!state.mineSince) state.mineSince = now();
  }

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
    const beacons = isBeaconsMode();
    iconButton("back", "back", 14, 12, 50, goBack);
    iconButton("sound", window.BeaconSfx?.isMuted() ? "soundOff" : "soundOn", W - 120, 12, 50, () => { window.BeaconSfx?.toggleMute(); });
    iconButton("info", "info", W - 64, 12, 50, () => { state.rules = !state.rules; sfx("click"); });
    pill(74, 18, 240, 38);
    text(beacons ? `✦ ${chipsText(getBeacons())} BEACONS` : `BANK ${chipsText(s.bankroll)}`, 194, 37, 16, beacons ? "#7dd3fc" : "#ffe27a", "center", 216);
    if (state.net?.watchingTable && state.screen !== "lobby") {
      pill(326, 18, 210, 38);
      text("👁 SPECTATING", 431, 37, 15, "#a5f3fc");
    }
    if (title) { pill(W - 428, 18, 296, 38); text(title, W - 280, 37, 15, "#bfeaff", "center", 270); }
  }

  // ---------------------------------------------------------------- lobby

  function syncHostConfig() {
    if (!hosting() || !state.net || view()) return;
    const s = state.save;
    state.net.setConfig({
      mode: s.mode,
      currency: s.currency,
      size: s.mode === "poker" ? s.seats : s.bjSeats,
      rival: s.fighter,
    });
  }

  function choose(patch) {
    Object.assign(state.save, patch);
    persist();
    syncHostConfig();
    sfx("click");
  }

  // Picking the character on the other side of the table swaps the two.
  function pickCharacter(id) {
    const s = state.save;
    if (state.picking === "me") choose({ me: id, fighter: s.fighter === id ? s.me : s.fighter });
    else choose({ fighter: id, me: s.me === id ? (playable(s.fighter) ? s.fighter : FIGHTERS.find((f) => playable(f.id) && f.id !== id).id) : s.me });
  }

  function seatButtons(mode, size, locked) {
    const poker = mode === "poker";
    const options = poker ? [[2, "HEADS-UP"], [4, "4 SEATS"]] : [[1, "NO FIGHTERS"], [4, "FILL 4 SEATS"]];
    options.forEach(([n, label], i) => {
      const x = 852 + i * 155;
      button((poker ? "seats-" : "bjseats-") + n, "blue", x, 82, 150, 60, label, () => choose(poker ? { seats: n } : { bjSeats: n }), { on: size === n, size: 13, disabled: locked });
      if (size === n) { state.g.strokeStyle = "#38e8ff"; state.g.lineWidth = 3; state.g.strokeRect(x - 4, 78, 158, 68); }
    });
  }

  function drawLobby() {
    const s = state.save, table = view(), cfg = state.net?.lobbyConfig;
    // The host sets the table up. Once it exists, its game and stakes are fixed until it closes.
    const locked = !hosting() || !!table;
    const mode = table?.mode || cfg?.mode || (hosting() ? s.mode : "");
    const currency = table?.currency || cfg?.currency || (hosting() ? s.currency : "chips");
    const rival = table?.rival || cfg?.rival || s.fighter;
    const size = table ? table.size : (cfg ? cfg.size : (mode === "poker" ? s.seats : s.bjSeats));
    const beacons = currency === "beacons";
    const isSpec = !!state.net?.spectating;
    if (locked) state.picking = "me";
    background();
    state.g.fillStyle = "rgba(5,6,14,.45)";
    state.g.fillRect(0, 0, W, H);
    hud();
    banner(390, 8, 500, 62);
    text("BEACON CARDS", 640, 39, 30, "#ffe27a");

    button("mode-bj", "green", 118, 82, 185, 60, "BLACKJACK", () => choose({ mode: "blackjack" }), { on: mode === "blackjack", size: 18, disabled: locked && mode !== "blackjack" });
    button("mode-poker", "gold", 313, 82, 195, 60, "TEXAS HOLD'EM", () => choose({ mode: "poker" }), { on: mode === "poker", size: 17, disabled: locked && mode !== "poker" });
    button("cur-chips", "blue", 530, 82, 145, 60, "PLAY CHIPS", () => choose({ currency: "chips" }), { on: !beacons, size: 14, disabled: locked && beacons });
    button("cur-beacons", "gold", 685, 82, 145, 60, "✦ BEACONS", () => choose({ currency: "beacons" }), { on: beacons, size: 14, disabled: locked && !beacons });
    if (mode) {
      seatButtons(mode, size, locked);
      state.g.strokeStyle = "#38e8ff";
      state.g.lineWidth = 3;
      state.g.strokeRect(mode === "poker" ? 309 : 114, 78, mode === "poker" ? 203 : 193, 68);
      state.g.strokeRect(beacons ? 681 : 526, 78, 153, 68);
    }

    const other = mode === "poker" ? "RIVAL" : "DEALER";
    const picks = [["me", locked ? 490 : 330, `PLAY AS: ${fighter(s.me).name.toUpperCase()}`]];
    if (!locked) picks.push(["rival", 650, `${other}: ${fighter(s.fighter).name.toUpperCase()}`]);
    picks.forEach(([which, x, label]) => {
      button("pick-" + which, "blue", x, 149, 300, 31, label, () => { state.picking = which; sfx("click"); }, { size: 14 });
      if (state.picking === which) { state.g.strokeStyle = "#38e8ff"; state.g.lineWidth = 3; state.g.strokeRect(x - 3, 147, 306, 35); }
    });
    const across = locked ? "" : s.fighter;
    FIGHTERS.forEach((f, i) => {
      const x = 118 + (i % 4) * 266, y = 184 + Math.floor(i / 4) * 177;
      const mine = s.me === f.id, opposite = across === f.id;
      const off = state.picking === "me" && !playable(f.id);
      state.g.save();
      if (off) state.g.globalAlpha = 0.45;
      panel(x, y, 246, 166);
      state.g.save();
      state.g.beginPath();
      state.g.rect(x + 8, y + 6, 230, 122);
      state.g.clip();
      portrait(f.id, x + 66, y + 10, 114);
      if (state.picking === "me" ? mine : opposite) aura(x + 70, y + 14, 106, 106);
      state.g.restore();
      text(f.name.toUpperCase(), x + 123, y + 143, 16, mine || opposite ? "#ffe27a" : "#fff", "center", 220);
      state.g.restore();
      if (mine || opposite) {
        pill(x + 10, y + 10, 60, 24);
        text(mine ? "YOU" : other, x + 40, y + 23, 11, mine ? "#8dffa8" : "#ffb4a8", "center", 50);
      }
      hit("f-" + f.id, x, y, 246, 166, () => pickCharacter(f.id), off);
    });

    panel(118, 544, 1044, 148);
    img(state.art.backs[state.look.back.back], 144, 562, 68, 108);
    const host = nameOf(state.ctx?.host);
    const lobby = state.net?.lobby;
    const fmtLobby = (u) => (u === state.ctx?.me ? "You" : (lobby?.metaOf(u)?.name || nameOf(u)));
    const lobbyPlayers = lobby ? lobby.players().map(fmtLobby) : [];
    const lobbySpecs = lobby ? lobby.spectators().map(fmtLobby) : [];
    const seatedNames = table ? table.seats.filter((x) => x.user && !x.gone).map((x) => (x.user === state.ctx?.me ? "You" : x.name)) : [];
    text(mode ? `${fighter(rival).name} · ${beacons ? "✦ Beacons Stakes" : "Play Chips"}` : `${host}'s table`, 228, 568, 19, beacons ? "#7dd3fc" : "#ffe27a", "left", 360);
    const whoLine = table
      ? `At table: ${seatedNames.join(", ") || "fighters"}${lobbySpecs.length ? ` · 👁 ${lobbySpecs.join(", ")}` : ""}`
      : `Lobby: ${lobbyPlayers.join(", ") || "—"}${lobbySpecs.length ? ` · 👁 ${lobbySpecs.join(", ")}` : ""}`;
    text(whoLine, 228, 596, 14, "#fff", "left", 370);
    text(`${state.look.table.name} · ${state.look.back.name} backs`, 228, 622, 13, "#bfeaff", "left", 370);
    const rulesLine = mode === "poker"
      ? (beacons ? `Blinds 1/2 ✦ · max buy-in ${BEACONS_MAX_BUY_IN} ✦ Beacons` : `Blinds 5/10 · buy-in up to ${BUY_IN}`)
      : (beacons ? `6 decks · max bet ${BEACONS_MAX_BUY_IN} ✦ · 3:2 (whole ✦)` : "6 decks · dealer stands on 17 · blackjack pays 3:2");
    text(rulesLine, 228, 648, 12, "#9fb4d8", "left", 370);

    button("store", "blue", 610, 580, 122, 74, "STORE", openStore, { size: 17 });
    if (table) {
      button("spectate", "blue", 742, 580, 168, 74, "👁 SPECTATE", spectate, { size: 15 });
    } else {
      button("role", isSpec ? "gold" : "blue", 742, 580, 168, 74, isSpec ? "👁 SPECTATOR" : "🎮 PLAYER", toggleLobbyRole, { size: 14 });
    }
    const isBroke = mode && broke(mode, currency);
    if (isSpec && !table) {
      button("sit", "blue", 920, 580, 220, 74, "WAITING TO WATCH", () => {}, { size: 14, disabled: true });
    } else if (isBroke && !beacons) {
      button("rebuy", "gold", 920, 580, 220, 74, "FREE REBUY", rebuy, { size: 17 });
    } else if (isBroke && beacons) {
      button("sit", "red", 920, 580, 220, 74, `NEED ${minBuyInFor(mode, "beacons")}+ ✦`, () => note(`You need at least ${minBuyInFor(mode, "beacons")} ✦ Beacons to play.`), { size: 15, disabled: true });
    } else {
      button("sit", "green", 920, 580, 220, 74, hosting() && !table ? "START TABLE" : "JOIN TABLE", sit, { size: 18, key: "SPACE", disabled: !mode || (!hosting() && !table) });
    }
  }

  const broke = (mode, currency = activeCurrency()) => balanceOf(currency) < minBuyInFor(mode, currency);

  function toggleLobbyRole() {
    if (!state.net) return;
    state.net.setRole(state.net.spectating ? "player" : "spectator");
    sfx("click");
  }

  function spectate() {
    if (!state.net || !view()) return;
    state.net.spectateTable();
    state.screen = view().mode;
    resetTable();
    updateSpecBadge();
    sfx("click");
  }

  function refreshLook() {
    state.look = window.BeaconCosmetics.cardLook();
    refreshBeaconsBadge();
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

  function buyBackIn() {
    const currency = activeCurrency();
    if (currency === "beacons") {
      if (getBeacons() < 2) return note("Need at least 2 ✦ Beacons to buy back in.");
    } else if (broke("poker", "chips")) {
      rebuy();
    }
    sit();
  }

  function sit() {
    const s = state.save;
    const mode = view()?.mode || (hosting() ? s.mode : "");
    const currency = view()?.currency || (hosting() ? s.currency : "chips");
    if (!mode || !state.net || broke(mode, currency)) return;
    const seated = state.net.takeSeat(
      { name: nameOf(state.ctx.me), char: s.me, buyIn: maxBuyInFor(currency) },
      { mode: s.mode, currency: s.currency, size: s.mode === "poker" ? s.seats : s.bjSeats, rival: s.fighter },
    );
    if (!seated) return;
    state.bet = 0;
    if (!hosting()) { state.screen = mode; resetTable(); }
    sfx("start");
  }

  function resetTable() {
    resetAnims();
    state.callouts = []; state.coins = [];
  }

  function goBack() {
    if (state.rules) { state.rules = false; return; }
    if (state.screen === "lobby") return;
    if (state.net?.watchingTable && !state.net?.wantSeat) {
      state.notice = null;
      state.net.stopWatching();
      state.screen = "lobby";
      resetTable();
      updateSpecBadge();
      sfx("click");
      return;
    }
    if (state.screen === "blackjack") {
      if (state.net.atRisk) return note("Finish the hand before leaving the table.");
    } else {
      const pk = state.poker, g = pk?.game;
      if (pk?.me && g.street !== "done" && g.players[0].total > 0 && now() > state.leaveArmed) {
        state.leaveArmed = now() + 3000;
        return note("Press Back again to leave. Stakes you put in this pot are lost.");
      }
    }
    state.notice = null;
    state.autoSeat = false; // left on purpose: stay in the lobby until the next table
    state.net.standUp();
    state.screen = "lobby";
    state.bet = 0;
    resetTable();
    persist();
    sfx("click");
  }

  // A table was published (by us, if we're the host): follow it.
  function onTable(table) {
    // Spectators waiting in the lobby automatically join as spectators when the table starts.
    if (table && !state.hadTable && state.net?.spectating && !state.net?.wantSeat) {
      state.net.watchingTable = true;
    }
    state.hadTable = !!table;
    // Joined through the Beacon Games lobby: when the host's table is up, everyone in the lobby sits down with them.
    if (!table) state.autoSeat = true;
    else if (state.autoSeat && !hosting() && state.net && !state.net.spectating && !state.net.wantSeat && !state.net.watchingTable
      && state.screen === "lobby" && !broke(table.mode, table.currency)) {
      state.autoSeat = false;
      sit();
    }
    const screen = (state.net?.wantSeat || state.net?.watchingTable) && table ? table.mode : "lobby";
    if (screen !== state.screen) {
      // A joiner waits on the table screen until the host's first answer arrives.
      if (!(screen === "lobby" && state.net?.wantSeat)) { state.screen = screen; resetTable(); }
    }
    followPoker(table?.mode === "poker" ? table : null);
    followBlackjack(table?.mode === "blackjack" ? table : null);
    refreshBeaconsBadge();
    updateSpecBadge();
  }

  // ---------------------------------------------------------------- Blackjack

  const SHOE = { x: 1080, y: 120 };
  const DONE_HOLD = 2500; // with other people, results stay up this long before a new bet clears them

  const mySeat = (t) => (state.net?.wantSeat && t ? t.seats.findIndex((x) => x.user === state.ctx?.me && x.sit === state.net.sit && !x.gone) : -1);
  const others = (t) => t.seats.filter((x) => x.user && !x.gone).length > 1;

  function followBlackjack(table) {
    state.bj = table;
    if (!table) { state.bjRound = -1; state.bjPhase = ""; return; }
    const newRound = table.round !== state.bjRound;
    if (newRound || (table.phase === "betting" && state.bjPhase !== "betting")) {
      const joinedNow = state.bjRound < 0;
      resetTable();
      if (joinedNow) state.bjAnnounced = table.phase === "done" ? table.round : 0;
      else if (newRound && table.shuffled && table.round > 1) note("The cut card came out: fresh 6-deck shoe.");
      if (newRound && !joinedNow) sfx("chip");
    }
    if (table.phase === "done" && state.bjPhase !== "done") state.bjDoneAt = now();
    state.bjRound = table.round;
    state.bjPhase = table.phase;
  }

  // What I can do right now.
  function bjState() {
    const t = state.bj, i = mySeat(t), mine = i >= 0 ? t.seats[i] : null;
    const waiting = !!state.net?.pending();
    const between = t.phase === "betting" || t.phase === "done";
    const held = t.phase === "done" && others(t) && now() - state.bjDoneAt < DONE_HOLD;
    const canBet = !!mine && between && (t.phase === "done" || !mine.bet) && !waiting && !held;
    const myTurn = !!mine && t.phase === "player" && t.turnSeat === i;
    const h = myTurn ? mine.hands[mine.active] : null;
    noteTurn(myTurn);
    const act = !!h && !dealing() && !waiting;
    return {
      t, i, mine, between, canBet, myTurn, act,
      canDouble: act && h.cards.length === 2 && mine.chips >= h.bet,
      canSplit: act && h.cards.length === 2 && h.cards[0].r === h.cards[1].r && mine.hands.length < 4 && mine.chips >= h.bet,
    };
  }

  function addBet(value) {
    const beacons = isBeaconsMode();
    const bal = balanceOf(activeCurrency());
    const cap = beacons ? Math.min(bal, BEACONS_MAX_BUY_IN) : bal;
    if (state.bet + value > cap) return note(beacons ? `Max bet is ${cap} ✦ Beacons.` : "Not enough chips for that.");
    state.bet += value;
    sfx("chip");
  }

  function dealBlackjack() {
    const b = bjState();
    if (!b.canBet || busy()) return;
    const beacons = isBeaconsMode();
    const bal = balanceOf(activeCurrency());
    const last = beacons ? state.save.lastBeaconBet : state.save.lastBet;
    const bet = state.bet || last; // nothing picked: the same bet again
    if (!bet) return note("Click chips to place a bet first.");
    if (beacons && bet > BEACONS_MAX_BUY_IN) return note(`Max bet in Beacons mode is ${BEACONS_MAX_BUY_IN} ✦.`);
    if (bet > bal) return note(beacons ? "Not enough Beacons for that bet." : "Not enough chips for that bet.");
    if (beacons) state.save.lastBeaconBet = bet; else state.save.lastBet = bet;
    state.bet = 0;
    if (!state.net.request({ type: "bet", amount: bet, chips: bal })) state.bet = bet;
    sfx("chip");
    persist();
  }

  function bjAction(name) {
    const b = bjState();
    if (!b.act || (name === "double" && !b.canDouble) || (name === "split" && !b.canSplit)) return;
    // One move at a time: a second click before the table answers would count as a second hit.
    if (state.net.pending()) return;
    if (state.net.request({ type: "move", move: name })) sfx(name === "double" || name === "split" ? "chip" : "click");
  }

  function announceBlackjack() {
    const t = state.bj;
    state.bjAnnounced = t.round;
    const mine = t.seats[mySeat(t)];
    if (!mine?.hands.length || state.net.closedRound !== t.round) return;
    const staked = mine.hands.reduce((n, h) => n + h.bet, 0);
    const paid = mine.hands.reduce((n, h) => n + h.payout, 0);
    const results = mine.hands.map((h) => h.result);
    if (results.includes("blackjack")) { showCallout("blackjack", { coins: true }); sfx("win"); }
    else if (results.every((r) => r === "bust")) { showCallout("bust", { burst: false }); sfx("bust"); }
    else if (paid > staked) { showCallout("win", { coins: true }); sfx("win"); }
    else if (paid === staked && results.includes("push")) { showCallout("push", { burst: false }); sfx("click"); }
    else if (results.includes("bust")) { showCallout("bust", { burst: false }); sfx("bust"); }
    else { note("Dealer wins."); sfx("lose"); }
    const wins = results.filter((r) => r === "win" || r === "blackjack").length;
    const nats = results.filter((r) => r === "blackjack").length;
    if (wins || nats) window.BeaconCosmetics?.recordCardStat?.({ bjWins: wins, bjNaturals: nats });
    if (!isBeaconsMode()) {
      for (let i = 0; i < wins; i++) {
        state.save.bjWins += 1;
        if (state.save.bjWins % 10 === 0) awardBeacons(8, "10 Blackjack hands won");
      }
    }
    persist();
  }

  // One seat's hands, spread across `room` pixels around cx.
  function bjHands(seat, i, cx, room, y, cw, mineSeat) {
    const t = state.bj, art = state.art, ch = cw * 1.57;
    const n = seat.hands.length, each = room / Math.max(1, n);
    seat.hands.forEach((h, k) => {
      const hx = cx + (k - (n - 1) / 2) * each;
      const wide = Math.min(cw, each - 6), tall = wide * 1.57;
      const step = Math.min(wide * 0.46, (each - wide - 4) / Math.max(1, h.cards.length - 1));
      const w = wide + (h.cards.length - 1) * step;
      const active = t.phase === "player" && t.turnSeat === i && seat.active === k;
      if (active) { state.g.save(); state.g.globalAlpha = 0.75 + Math.sin(now() / 170) * 0.25; img(art.props.slot, hx - w / 2 - 12, y - 14, w + 24, tall + 28); state.g.restore(); }
      h.cards.forEach((c, j) => card("p" + c.id, c, hx - w / 2 + j * step, y, wide, tall, true, SHOE));
      const v = R.handValue(h.cards);
      const label = v.total > 21 ? `${v.total} BUST` : v.soft && v.total < 21 ? `SOFT ${v.total}` : String(v.total);
      const pw = Math.min(150, each - 4);
      pill(hx - pw / 2, y + ch + 10, pw, 28);
      text(label, hx, y + ch + 25, n > 2 ? 12 : 15, "#fff", "center", pw - 14);
      const result = t.phase === "done" && !busy() ? h.result.toUpperCase() : "";
      text(`${chipsText(h.bet)}${result && mineSeat !== "tight" ? " · " + result : ""}`, hx, y + ch + 50, 13, result && h.payout > h.bet ? "#8dffa8" : "#ffe27a", "center", each - 6);
    });
  }

  function drawBlackjack() {
    const t = state.bj, s = state.save, art = state.art;
    background();
    hud(t ? `SHOE ${t.shoe} · BLACKJACK 3:2` : "BLACKJACK 3:2");
    if (!t) return text("Joining the table…", 640, 360, 22, "#ffe27a");
    const b = bjState();
    const f = fighter(t.rival);

    portrait(f.id, 84, 82, 112);
    pill(70, 196, 140, 30);
    text(f.name, 140, 212, 13, "#fff", "center", 124);
    fit(art.props.rack, 232, 76, 150, 100);
    fit(art.props.tray, 880, 78, 130, 110);
    if (t.discards) text(`${t.discards}`, 945, 192, 13, "#9fb4d8");
    fit(art.props.shoe, 1052, 70, 150, 150);
    if (t.shuffled && t.phase !== "betting") fit(art.props.cutCard, 1010, 190, 58, 44);

    const CW = 100, CH = 157, alone = t.seats.length === 1;
    const secrets = state.net?.secrets || {};
    const dealerCards = t.dealer.map((c) => (c.r === undefined && secrets[c.id] ? { ...c, ...secrets[c.id] } : c));
    const dealerCW = alone ? CW : 86, dealerCH = dealerCW * 1.57, dealerY = alone ? 100 : 86;
    const dealerW = dealerCW + Math.max(0, dealerCards.length - 1) * 60;
    dealerCards.forEach((c, i) => card("d" + c.id, c, 640 - dealerW / 2 + i * 60, dealerY, dealerCW, dealerCH, c.r !== undefined, SHOE));
    if (dealerCards.length) {
      const visibleDealer = dealerCards.filter((c) => c.r !== undefined && cardShown("d" + c.id));
      pill(595, dealerY + dealerCH + 7, 90, 28);
      text(visibleDealer.length ? String(R.handValue(visibleDealer).total) : "…", 640, dealerY + dealerCH + 22, 16, "#fff");
    } else {
      fit(art.props.slot, 590, 100, 100, 157);
      text("Dealer hits to 16 and stands on all 17s", 640, 285, 14, "#d7f5df");
    }

    if (alone) {
      // You, beside your side of the table.
      portrait("you", 96, 232, 84);
      vipChip(186, 246, 44);
      pill(78, 312, 120, 26);
      text("You", 138, 326, 13, "#8dffa8");
      const seat = t.seats[0];
      if (seat.hands.length) {
        const n = seat.hands.length;
        bjHands(seat, 0, 640, n * (n > 3 ? 235 : n > 2 ? 270 : 340), 331, CW, "");
        seat.hands.forEach((h, k) => chipPile(h.bet, 640 + (k - (n - 1) / 2) * (n > 3 ? 235 : n > 2 ? 270 : 340) - 100, 532, 30));
      } else {
        fit(art.props.slot, 590, 330, 100, 157);
        const pile = seat.bet || state.bet;
        chipPile(pile, 640, 470, 44);
        pill(560, 503, 160, 30);
        text(`BET ${chipsText(pile)}`, 640, 519, 16, "#ffe27a");
      }
    } else {
      t.seats.forEach((seat, i) => {
        const cx = 640 + (i - (t.seats.length - 1) / 2) * 288;
        const me = i === b.i;
        state.g.save();
        if (seat.gone) state.g.globalAlpha = 0.45;
        if (seat.hands.length) bjHands(seat, i, cx, 272, 290, 74, seat.hands.length > 2 ? "tight" : "");
        else {
          fit(art.props.slot, cx - 37, 290, 74, 116);
          const pile = seat.bet || (me ? state.bet : 0);
          chipPile(pile, cx, 395, 32);
          pill(cx - 60, 416, 120, 28);
          text(`BET ${chipsText(pile)}`, cx, 431, 13, "#ffe27a");
        }
        portrait(me ? "you" : seat.char, cx - 104, 478, 66);
        if (me) vipChip(cx - 54, 520, 30);
        pill(cx - 34, 486, 150, 26);
        text(me ? "You" : seat.name, cx + 41, 500, 13, me ? "#8dffa8" : "#fff", "center", 134);
        const balShow = me ? balanceOf(activeCurrency()) : seat.chips;
        text(`${moneyText(balShow)}${isBeaconsMode() ? "" : " chips"}${seat.user ? "" : " · AI"}`, cx + 41, 527, 12, "#bfeaff", "center", 130);
        state.g.restore();
      });
    }

    const beacons = isBeaconsMode();
    const bal = balanceOf(activeCurrency());
    const last = beacons ? s.lastBeaconBet : s.lastBet;
    const turnName = t.phase === "player" && t.turnSeat >= 0 && !b.myTurn ? t.seats[t.turnSeat].name : "";
    if (!b.mine) {
      if (state.net?.watchingTable && !state.net?.wantSeat) {
        text("👁 Spectating — all cards visible", 640, 600, 15, "#a5f3fc");
        if (!broke("blackjack")) button("join-play", "green", 390, 622, 230, 66, "JOIN AS PLAYER", sit, { size: 17 });
        button("leave-spec", "blue", broke("blackjack") ? 520 : 640, 622, 230, 66, "BACK TO LOBBY", goBack, { size: 17 });
      } else {
        text(state.net?.wantSeat ? "The table is full or mid-round: you're in as soon as there's a seat." : "", 640, 625, 16, "#fff");
      }
    } else if (b.between) {
      if (!beacons && bal < 1 && !state.bet) {
        text("You are out of chips. Rebuy to play the next hand.", 640, 600, 15, "#ffe27a");
        button("rebuy", "green", 520, 624, 240, 66, "FREE REBUY", rebuy, { size: 18, key: "SPACE" });
        return;
      }
      if (!b.canBet) {
        if (t.phase === "betting" && b.mine.bet) {
          const left = t.seats.filter((x) => x.user && !x.gone && !x.bet).map((x) => x.name);
          text(left.length ? `Bet placed. Waiting for ${left.join(", ")}…` : "Dealing…", 640, 610, 16, "#d7f5df");
          if (hosting() && left.length) button("dealnow", "gold", 540, 632, 200, 56, "DEAL NOW", () => state.net.request({ type: "deal" }));
        }
        return;
      }
      if (busy()) return;
      const chipCap = beacons ? Math.min(bal, BEACONS_MAX_BUY_IN) : bal;
      const chipVals = beacons ? [1, 5, 25, 100] : window.BeaconCardArt.CHIP_VALUES;
      chipVals.forEach((v, i) => {
        const x = 96 + i * 82, off = state.bet + v > chipCap;
        state.g.save();
        if (off) state.g.globalAlpha = 0.35;
        fit(art.chips[v], x, 588 + (state.press === "chip" + v ? 3 : 0), 74, 74);
        state.g.restore();
        hit("chip" + v, x, 588, 74, 74, () => addBet(v), off);
      });
      if (state.bet === 0 && last) {
        pill(96, 665, 492, 26);
        text(`New bet: click a chip, or Space to repeat ${moneyText(last)}`, 342, 678, 13, "#d7f5df");
      }
      button("clear", "red", 620, 590, 120, 70, "CLEAR", () => { state.bet = 0; sfx("click"); }, { disabled: !state.bet });
      button("rebet", "blue", 750, 590, 120, 70, "REBET", () => { if (last <= chipCap) { state.bet = last; sfx("chip"); } else note(beacons ? "Not enough Beacons to repeat that bet." : "Not enough chips to repeat that bet."); }, { disabled: !last });
      button("deal", "gold", 880, 590, 170, 70, others(t) ? "PLACE BET" : "DEAL", dealBlackjack, { disabled: !(state.bet || (last && last <= chipCap)), key: "SPACE" });
      if (beacons && bal < 1 && !state.bet) button("leave", "red", 1060, 590, 150, 70, "LOBBY", goBack);
    } else if (b.myTurn) {
      button("hit", "green", 340, 590, 140, 70, "HIT", () => bjAction("hit"), { disabled: !b.act, key: "H" });
      button("stand", "red", 495, 590, 140, 70, "STAND", () => bjAction("stand"), { disabled: !b.act, key: "S / SPACE" });
      button("double", "gold", 650, 590, 140, 70, "DOUBLE", () => bjAction("double"), { disabled: !b.canDouble, key: "D" });
      button("split", "blue", 805, 590, 140, 70, "SPLIT", () => bjAction("split"), { disabled: !b.canSplit, key: "P" });
    } else if (turnName) text(`${turnName} is playing…`, 640, 625, 17, "#d7f5df");
    else if (!b.mine.hands.length) text("You're in from the next round.", 640, 625, 17, "#d7f5df");
  }

  // ---------------------------------------------------------------- Texas Hold'em

  // The published table, turned so that I sit at the bottom.
  function followPoker(table) {
    const vg = table?.game;
    if (!vg) { state.poker = null; return; }
    const old = state.poker, n = vg.players.length;
    const mine = mySeat(table);
    const base = Math.max(0, mine);
    const turned = (j) => (j < 0 ? j : (j - base + n) % n);
    const order = vg.players.map((_, k) => (k + base) % n);
    const secrets = state.net.secrets;
    const players = order.map((j) => {
      const seat = table.seats[j], me = j === mine;
      return {
        ...vg.players[j],
        hole: vg.players[j].hole.map((c) => (c.r === undefined && secrets[c.id] ? { ...c, ...secrets[c.id] } : c)),
        id: me ? "you" : seat.char, name: me ? "You" : seat.name, key: seat.user || "ai" + j, human: !!seat.user,
      };
    });
    const result = vg.result && {
      showdown: vg.result.showdown,
      winners: vg.result.winners.map(turned),
      won: order.map((j) => vg.result.won[j]),
      hands: Object.fromEntries(Object.entries(vg.result.hands).map(([j, h]) => [turned(Number(j)), h])),
    };
    const game = Object.assign(Object.create(R.Holdem.prototype), vg, {
      players, result, button: turned(vg.button), sbSeat: turned(vg.sbSeat), bbSeat: turned(vg.bbSeat), toAct: turned(vg.toAct),
    });
    const sameHand = old && old.game.handNo === game.handNo;
    const pk = {
      game, me: mine >= 0, won: mine >= 0 && table.won === mine,
      tokens: old?.tokens || {},
      allinSeen: sameHand ? old.allinSeen : new Set(),
      summary: sameHand ? old.summary : "",
      announced: sameHand ? old.announced : false,
    };
    if (!sameHand) {
      resetTable();
      sfx("chip");
      state.raiseTo = game.currentBet + game.minRaise;
      // Walking in on a finished hand: nothing to celebrate.
      if (!old && game.street === "done") { pk.announced = true; pk.summary = summary(game); }
    } else {
      if (old.game.street !== game.street) state.raiseTo = game.currentBet + game.minRaise;
      for (const p of players) {
        const before = old.game.players.find((x) => x.key === p.key);
        if (!before || before.status === p.status || !p.status) continue;
        if (p.status !== "ALL-IN") sfx(p.status === "FOLD" ? "cardSlide" : p.status === "CHECK" ? "click" : "chip");
        else if (!pk.allinSeen.has(p.key)) {
          pk.allinSeen.add(p.key);
          showCallout("allin", { dur: 1300, flash: true });
          sfx("allin");
        }
      }
    }
    const turnKey = `${game.handNo}:${game.street}:${players[game.toAct]?.key}`;
    if (state.turn?.key !== turnKey) state.turn = { key: turnKey, at: now(), total: others(table) && players[game.toAct]?.human ? 30000 : 2200 };
    state.poker = pk;
  }

  function summary(g) {
    const res = g.result;
    if (!res) return "";
    const names = res.winners.map((i) => g.players[i].name).join(" & ");
    const handName = res.showdown ? res.hands[res.winners[0]].name : "";
    return res.showdown ? `${names} ${res.winners.length > 1 || names === "You" ? "win" : "wins"} with ${handName}` : `${names} ${names === "You" ? "take" : "takes"} the pot`;
  }

  // Where each seat's portrait and cards go, by table size.
  function seatLayout(n) {
    const you = { px: 380, py: 438, cx: 548, cy: 424, w: 90, h: 141, bx: 776, by: 408, tx: 770, ty: 468 };
    const top = { px: 470, py: 74, cx: 590, cy: 78, w: 68, h: 107, bx: 640, by: 224, tx: 750, ty: 126 };
    const left = { px: 84, py: 224, cx: 76, cy: 372, w: 68, h: 107, bx: 288, by: 342, tx: 215, ty: 238 };
    const right = { px: 1100, py: 224, cx: 1060, cy: 372, w: 68, h: 107, bx: 992, by: 342, tx: 1034, ty: 238 };
    return n === 2 ? [you, top] : [you, left, top, right];
  }

  const myOptions = () => {
    const pk = state.poker, g = pk?.game;
    return pk?.me && g.toAct === 0 && !g.pending ? g.options() : null;
  };

  function pokerAct(type, to) {
    const o = myOptions();
    if (!o || dealing() || state.net.pending()) return;
    if ((type === "raise" && !o.canRaise) || (type === "allin" && !o.canAllIn)) return;
    state.net.request({ type: "move", move: type, to });
  }

  function checkOrCall() {
    const o = myOptions();
    if (o) pokerAct(o.canCheck ? "check" : "call");
  }

  function raiseNow() {
    const o = myOptions();
    if (!o || !o.canRaise) return;
    const to = clamp(Math.round(state.raiseTo), o.minTo, o.maxTo);
    pokerAct(to >= o.maxTo ? "allin" : "raise", to);
  }

  // What the button under a finished hand does.
  function afterHand() {
    const pk = state.poker;
    if (!pk || busy() || state.net.pending()) return;
    const isQueuedRebuy = !!view()?.waiting?.some((w) => w.user === state.ctx?.me);
    if (pk.me && (pk.game.players[0].stack === 0 || pk.game.players[0].out) && !isQueuedRebuy) buyBackIn();
    else if (pk.won) state.net.request({ type: "challengers" });
    else if (pk.me || isQueuedRebuy) state.net.request({ type: "next" });
  }

  function announcePoker() {
    const pk = state.poker, g = pk.game, res = g.result;
    pk.announced = true;
    pk.summary = summary(g);
    const handName = res.showdown ? res.hands[res.winners[0]].name : "";
    const iWon = pk.me && (res.won[0] > g.players[0].total || res.winners.includes(0));
    if (handName === "Royal Flush") { showCallout("royal", { coins: true, dur: 2600 }); sfx("win"); }
    else if (iWon) { showCallout("win", { coins: true }); sfx("win"); }
    else if (pk.me && g.players[0].stack === 0) { showCallout("bust", { burst: false }); sfx("bust"); }
    else sfx(!pk.me || g.players[0].folded ? "click" : "lose");
    if (!pk.me) return;
    const BIG_HANDS = new Set(["Flush", "Full House", "Four of a Kind", "Straight Flush", "Royal Flush"]);
    if (iWon || pk.won) {
      window.BeaconCosmetics?.recordCardStat?.({
        pokerHands: iWon ? 1 : 0,
        pokerTables: pk.won ? 1 : 0,
        pokerBigHands: (iWon && BIG_HANDS.has(handName)) ? 1 : 0,
      });
    }
    // Bonus free Beacons are for beating fighters in Play Chips mode (Beacons mode settles directly).
    if (!isBeaconsMode()) {
      const knocked = g.players.filter((p, i) => i > 0 && !p.human && !p.out && p.stack === 0).length;
      if (knocked && res.winners.includes(0)) awardBeacons(8 * knocked, "opponent knocked out");
      if (pk.won && g.players.slice(1).every((p) => !p.human)) awardBeacons(40, "table won");
    }
    persist();
  }

  function drawSeat(i, at) {
    const pk = state.poker, g = pk.game, p = g.players[i], art = state.art;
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
    if (i === 0 && pk.me) vipChip(at.px + size + 6, at.py + 8, 46);
    pill(at.px - 18, at.py + size - 4, size + 36, 28);
    text(`${p.name === "House Dealer" ? "Dealer" : p.name} ${chipsText(p.stack)}`, at.px + size / 2, at.py + size + 11, 12, "#ffe27a", "center", size + 20);
    fit(art.stacks[p.stack >= 1000 ? 1000 : p.stack >= 500 ? 500 : p.stack >= 100 ? 100 : 25], at.px - 34, at.py + size - 52, 28, 44);

    if (!p.out && p.hole.length) {
      const glow = winningIds(res);
      const mine = i === 0 && pk.me;
      const specView = !pk.me && !!state.net?.watchingTable;
      p.hole.forEach((c, k) => {
        if (p.folded && !mine && !specView) return;
        const win = glow.has(c.id) && res.winners.includes(i);
        card("h" + c.id, c, at.cx + k * (at.w + 8), at.cy, at.w, at.h, c.r !== undefined, { x: 600, y: 270 }, { dim: p.folded, glow: win, lift: win });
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
    if (turn && i > 0 && state.turn) {
      const left = clamp(1 - (now() - state.turn.at) / state.turn.total, 0, 1);
      const tx = at.px - 6, ty = at.py - 12;
      if (i !== 2 || g.players.length === 2) fit(art.props.hourglass, at.px + size + 2, at.py + size - 34, 24, 34);
      nine(art.ui.timer, tx, ty, size + 12, 14, 50, 6);
      state.g.fillStyle = "#101226";
      state.g.fillRect(tx + 5 + (size + 2) * left, ty + 3, (size + 2) * (1 - left), 8);
    }
  }

  // A box to tick, top-left at x,y.
  function checkbox(id, x, y, label, on, fn) {
    const g = state.g;
    pill(x, y, 150, 32);
    g.save();
    g.fillStyle = "#101226";
    g.fillRect(x + 14, y + 7, 18, 18);
    g.strokeStyle = state.focus === id ? "#ffe27a" : "#38e8ff";
    g.lineWidth = 2;
    g.strokeRect(x + 14, y + 7, 18, 18);
    if (on) {
      g.strokeStyle = "#8dffa8";
      g.lineWidth = 4;
      g.beginPath(); g.moveTo(x + 17, y + 16); g.lineTo(x + 22, y + 21); g.lineTo(x + 30, y + 11); g.stroke();
    }
    g.restore();
    text(label, x + 90, y + 17, 13, "#fff", "center", 100);
    hit(id, x, y, 150, 32, fn);
  }

  // Hand aid: my hand so far, with the cards that make it outlined. Only ever my own cards and the board.
  function drawHandAid(at, boardX, boardW) {
    const pk = state.poker, g = pk.game, me = g.players[0];
    checkbox("aid", 980, 540, "HAND AID", state.save.aid, () => { state.save.aid = !state.save.aid; persist(); sfx("click"); });
    if (!state.save.aid || me.folded || me.out || g.street === "done" || busy()) return;
    if (!me.hole.length || me.hole.some((c) => c.r === undefined)) return;
    const hand = R.describe(me.hole, g.board);
    const made = new Set(hand.cards.map((c) => c.id));
    const c2d = state.g;
    c2d.save();
    c2d.strokeStyle = "#4dff88";
    c2d.lineWidth = 4;
    c2d.shadowColor = "#4dff88";
    c2d.shadowBlur = 8 + Math.sin(now() / 220) * 4;
    g.board.forEach((c, k) => { if (made.has(c.id)) c2d.strokeRect(boardX + k * (boardW + 10) - 3, 252, boardW + 6, 135); });
    me.hole.forEach((c, k) => { if (made.has(c.id)) c2d.strokeRect(at.cx + k * (at.w + 8) - 3, at.cy - 3, at.w + 6, at.h + 6); });
    c2d.restore();
    pill(480, 571, 320, 30);
    text(`You have: ${hand.name}`, 640, 587, 14, "#8dffa8", "center", 296);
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
    const pk = state.poker, art = state.art;
    const beacons = isBeaconsMode();
    background();
    if (!pk) { hud(beacons ? "HOLD'EM 1/2 ✦" : "HOLD'EM 5/10"); return text("Joining the table…", 640, 360, 22, "#ffe27a"); }
    const g = pk.game;
    const layout = seatLayout(g.players.length);
    hud(`HOLD'EM ${g.sb}/${g.bb}${beacons ? " ✦" : ""} · HAND ${g.handNo}`);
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
    if (pk.me) drawHandAid(layout[0], bx, CW);

    const isQueuedRebuy = !!view()?.waiting?.some((w) => w.user === state.ctx?.me);
    const outOfChips = pk.me && (g.players[0].out || (g.street === "done" && g.players[0].stack === 0));
    const canBuyBack = !beacons || getBeacons() >= 2;
    const buyLabel = !beacons && broke("poker", "chips") ? "FREE REBUY & BUY IN" : "BUY BACK IN";

    if (g.street === "done") {
      if (!res) return;
      banner(340, 386, 600, 30);
      text(pk.summary || "", 640, 402, 15, "#ffe27a", "center", 560);
      if (!pk.me) {
        if (state.net?.watchingTable && !state.net?.wantSeat) {
          text("👁 Spectating — all cards visible", 640, 600, 15, "#a5f3fc");
          if (canBuyBack) button("join-play", "green", 390, 622, 230, 66, "JOIN NEXT HAND", buyBackIn, { size: 16 });
          button("leave-spec", "blue", canBuyBack ? 640 : 520, 622, 230, 66, "BACK TO LOBBY", goBack, { size: 16 });
        } else {
          text("You'll be dealt in at the next hand.", 640, 625, 17, "#d7f5df");
        }
      } else if (outOfChips) {
        if (isQueuedRebuy) {
          text("Buy-in queued — you'll be dealt into the next hand.", 640, 600, 16, "#8dffa8");
          button("next", "green", 520, 625, 240, 68, "NEXT HAND", afterHand, { key: "SPACE", disabled: state.net.pending() });
        } else {
          text(beacons && !canBuyBack ? "Out of Beacons — need at least 2 ✦ to buy back in." : "You are out of stakes at this table.", 640, 600, 16, "#fff");
          button("buyin", "green", 370, 625, 270, 68, buyLabel, buyBackIn, { size: 16, key: "SPACE", disabled: !canBuyBack });
          button("leave", "red", 660, 625, 240, 68, "BACK TO LOBBY", goBack);
        }
      } else if (pk.won) {
        fit(art.props.trophy, 870, 560, 90, 130);
        text("TABLE WON!", 640, 600, 24, "#ffe27a");
        button("again", "green", 520, 625, 240, 68, "NEW CHALLENGERS", afterHand, { key: "SPACE" });
      } else button("next", "green", 520, 625, 240, 68, "NEXT HAND", afterHand, { key: "SPACE", disabled: state.net.pending() });
      return;
    }
    if (!pk.me) {
      if (state.net?.watchingTable && !state.net?.wantSeat) {
        text("👁 Spectating — all cards visible", 640, 600, 15, "#a5f3fc");
        if (canBuyBack) button("join-play", "green", 390, 622, 230, 66, "JOIN NEXT HAND", buyBackIn, { size: 16 });
        button("leave-spec", "blue", canBuyBack ? 640 : 520, 622, 230, 66, "BACK TO LOBBY", goBack, { size: 16 });
      } else {
        text("You'll be dealt in at the next hand.", 640, 640, 17, "#d7f5df");
      }
      return;
    }
    if (outOfChips) {
      if (isQueuedRebuy) {
        text("Buy-in queued — you'll be dealt into the next hand.", 640, 635, 16, "#8dffa8");
      } else {
        text(beacons && !canBuyBack ? "Out of Beacons — need at least 2 ✦ to buy back in." : "You are out of stakes — buy back in for the next hand.", 640, 600, 15, "#ffe27a");
        button("buyin", "green", 370, 622, 270, 68, buyLabel, buyBackIn, { size: 16, disabled: !canBuyBack });
        button("leave", "red", 660, 622, 240, 68, "BACK TO LOBBY", goBack);
      }
      return;
    }

    const o = myOptions();
    noteTurn(!!o);
    const off = !o || dealing() || state.net.pending();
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

    if (g.toAct > 0 && !g.pending) text(`${g.players[g.toAct].name} is thinking…`, 390, 595, 14, "#d7f5df", "center", 170);
    else if (o && !busy()) text("Your turn", 390, 595, 15, "#8dffa8");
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
      const cy = state.screen === "poker" ? 178 : 330;
      const scale = state.screen === "poker" ? 0.72 : 1;
      g.save();
      g.globalAlpha = clamp((c.until - t) / 250, 0, 1);
      if (c.flash) fit(art.vfx.flash, 640 - 190 * scale, cy - 190 * scale, 380 * scale, 380 * scale);
      else if (c.burst) fit(art.vfx.burst[Math.floor(age / 90) % 4], 640 - 230 * scale, cy - 230 * scale, 460 * scale, 460 * scale);
      const image = art.callouts[c.key];
      const w = 470 * scale * pop, h = (w * image.height) / image.width;
      img(image, 640 - w / 2, cy - h / 2, w, h);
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
      pill(290, 62, 700, 30);
      text(state.notice.text, 640, 78, 14, "#fff", "center", 660);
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
    if (state.rules || busy()) return;
    if (state.screen === "blackjack" && state.bj?.phase === "done" && state.bjAnnounced !== state.bj.round) announceBlackjack();
    else if (state.screen === "poker" && state.poker?.game.street === "done" && !state.poker.announced) announcePoker();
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
    if (state.screen === "lobby") return k === "Space" ? sit : null;
    if (state.screen === "blackjack") {
      if (!state.bj) return null;
      if (k === "Space") return () => { if (bjState().myTurn) bjAction("stand"); else dealBlackjack(); };
      if (k === "KeyH") return () => bjAction("hit");
      if (k === "KeyS") return () => bjAction("stand");
      if (k === "KeyD") return () => bjAction("double");
      if (k === "KeyP") return () => bjAction("split");
      return null;
    }
    if (!state.poker) return null;
    const g = state.poker.game;
    if (k === "Space") return () => { if (g.street !== "done") checkOrCall(); else afterHand(); };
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
    if (!cur) { state.focus = (state.hits.find((h) => ["sit", "deal", "hit", "call", "next", "buyin", "close"].includes(h.id)) || state.hits[0])?.id; return; }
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
    if (state.focus === "slider" && (pressed("left") || pressed("right"))) state.raiseTo += (cur.right ? 1 : -1) * (state.poker?.game.bb || 10);
    else if (pressed("left")) moveFocus(-1, 0);
    else if (pressed("right")) moveFocus(1, 0);
    else if (pressed("up")) moveFocus(0, -1);
    else if (pressed("down")) moveFocus(0, 1);
    if (pressed("a")) { const h = state.hits.find((x) => x.id === state.focus); if (h) h.fn?.(); else moveFocus(0, 0); }
    if (pressed("b")) goBack();
    state.padPrev = cur;
  }

  // ---------------------------------------------------------------- Beacon

  function ensureSession() {
    if (!state.save) state.save = loadSave();
    if (!state.net) {
      state.net = new window.BeaconCardNet.Session({
        save: () => state.save,
        balance: balanceOf,
        setBalance: setBalanceOf,
        persist,
        note,
        view: onTable,
      });
    }
    return state.net;
  }

  function mount(box, ctx) {
    unmount();
    state.mounted = true;
    state.box = box;
    state.ctx = ctx;
    ensureSession();
    refreshLook();
    box.innerHTML = `
      <div class="app-bar">
        <b>🃏 Beacon Cards</b> <small class="muted">hosted by ${ctx.esc(ctx.profileOf?.(ctx.host)?.name || ctx.host)}</small>
        <span id="cards-spec-badge" class="pill app-spec-badge hidden">👁 Spectating</span>
        <span class="grow"></span>
        <button type="button" class="ghost" id="cards-beacons" title="Characters &amp; Cosmetics">✦ ${getBeacons()}</button>
        <button type="button" class="ghost" id="app-hide-ctrls">Hide controls</button>
        ${ctx.isHost ? `<button type="button" class="ghost" id="cards-leave" title="Someone else at the table takes over">Leave</button><button type="button" class="danger" id="cards-stop">End table</button>`
          : `<button type="button" class="ghost" id="app-hide">Hide</button><button type="button" class="ghost" data-leave-app="1">Leave</button>`}
      </div>
      <div class="cards-stage-wrap">
        <canvas id="cards-canvas" width="${W * SCALE}" height="${H * SCALE}" aria-label="Beacon Cards table"></canvas>
      </div>`;
    const canvas = box.querySelector("#cards-canvas");
    state.canvas = canvas;
    state.g = canvas.getContext("2d");
    const on = (id, fn) => { const el = box.querySelector(id); if (el) el.onclick = fn; };
    on("#cards-beacons", openStore);
    on("#cards-stop", () => ctx.onStop?.());
    on("#cards-leave", () => ctx.onLeave?.());
    on("#app-hide", () => ctx.onHide?.());
    box.querySelector("#app-hide-ctrls").onclick = (e) => { e.currentTarget.blur(); ctx.onHideControls?.(); };
    canvas.addEventListener("pointerdown", (e) => {
      window.BeaconSfx?.startBgm("cards");
      onPointerDown(e);
    });
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    window.addEventListener("keydown", onKeyDown);
    window.BeaconSfx?.startBgm("cards");
    state.error = "";
    if (!state.art) {
      window.BeaconCardArt.load((p) => { state.loading = p; })
        .then((art) => { state.art = art; })
        .catch((e) => { state.error = e.message; });
    }
    state.net.attach(ctx);
    syncHostConfig();
    state.raf = requestAnimationFrame(loop);
  }

  function unmount() {
    if (!state.mounted) return;
    state.mounted = false;
    window.BeaconSfx?.stopBgm();
    cancelAnimationFrame(state.raf);
    window.removeEventListener("keydown", onKeyDown);
    state.press = null;
    state.drag = false;
    persist();
  }

  // Leaving the game or the call: my chips come back to the bankroll.
  function reset() {
    if (state.mounted) window.BeaconCosmetics.closeShop();
    unmount();
    if (!state.net) return;
    state.net.close();
    state.net = null;
    state.screen = "lobby";
    state.hadTable = false;
    state.autoSeat = true;
    state.poker = state.bj = null;
    state.bjRound = -1;
    state.bet = 0;
    resetTable();
    persist();
  }

  function handleMessage(d, ctx) {
    state.ctx = ctx;
    ensureSession().handle(d, ctx);
  }

  const removeUser = (u) => state.net?.removeUser(u);
  const forfeit = () => state.net?.forfeit();
  const seated = () => state.net?.seated() || [];
  const pruneAbsent = (present) => state.net?.prune(present);

  window.BeaconCards = { mount, unmount, reset, handleMessage, removeUser, pruneAbsent, forfeit, seated, _state: state };
})();
