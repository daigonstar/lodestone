// Beacon Cards shared tables. The host of the call app runs one of these: it owns the shoe and the deck,
// moves the AI fighters in the empty seats, and publishes what everyone may see. No drawing and no
// networking in here, so it can be tested with `node --test beacon/app/ui/games/cards/table.test.js`.
(function (root) {
  const R = root.BeaconCardRules || require("./rules.js");

  const AI_CHIPS = 1000;
  const CHIPS_MAX_BUY_IN = 1000;
  const BEACONS_MAX_BUY_IN = 100;
  const MAX_SEATS = 4;
  const TURN_MS = 30000;   // a person who doesn't move is stood or folded (only with other people waiting)
  const NEXT_MS = 10000;   // with several people, the next hand starts by itself
  const BET_MS = 20000;    // with several people, the cards come out this long after the first bet
  const FIGHTER_IDS = ["astrella", "renji", "kuro", "ignis", "sakura", "volt", "chrono"];
  const NAMES = { astrella: "Astrella", renji: "Renji", kuro: "Kuro", ignis: "Ignis", sakura: "Sakura", volt: "Volt", chrono: "Chrono", dealer: "House Dealer" };

  const copy = (v) => JSON.parse(JSON.stringify(v));

  // What an AI fighter does with a Blackjack hand (a plain basic strategy).
  function blackjackMove(engine) {
    const h = engine.hand();
    const v = R.handValue(h.cards);
    const up = engine.dealer[0].r === 14 ? 11 : Math.min(engine.dealer[0].r, 10);
    if (engine.canSplit() && (h.cards[0].r === 14 || h.cards[0].r === 8)) return "split";
    if (v.soft) return v.total <= 17 || (v.total === 18 && up >= 9) ? "hit" : "stand";
    if (engine.canDouble() && (v.total === 11 || (v.total === 10 && up < 10))) return "double";
    if (v.total <= 11) return "hit";
    if (v.total >= 17) return "stand";
    if (v.total === 12) return up >= 4 && up <= 6 ? "stand" : "hit";
    return up <= 6 ? "stand" : "hit";
  }

  class Table {
    // opts: mode "poker" | "blackjack", size 2 | 4 (seats the fighters fill up to; Blackjack may use 1),
    // rival (the fighter across the table), rng, decide (AI poker move, for tests).
    constructor(opts = {}) {
      this.mode = opts.mode === "poker" ? "poker" : "blackjack";
      this.currency = opts.currency === "beacons" ? "beacons" : "chips";
      this.maxBuyIn = this.currency === "beacons" ? BEACONS_MAX_BUY_IN : CHIPS_MAX_BUY_IN;
      this.size = this.mode === "poker" ? (opts.size === 4 ? 4 : 2) : (opts.size === 1 ? 1 : 4);
      this.rival = FIGHTER_IDS.includes(opts.rival) ? opts.rival : "dealer";
      this.rng = opts.rng;
      this.decide = opts.decide || R.decide;
      this.seats = [];
      this.waiting = []; // people who join at the next hand: { user, name, char, chips }
      this.version = 1;
      this.stepAt = 0;
      this.turnKey = "";
      this.turnAt = 0;
      // Poker
      this.game = null;
      this.hand = 0;
      this.button = -1;
      // Blackjack
      this.phase = "betting"; // betting | player | dealer | done
      this.round = 0;
      this.aborted = 0;
      this.dealer = [];
      this.shoe = [];
      this.discards = 0;
      this.shuffled = false;
      this.holeShown = false;
      this.turnSeat = -1;
      this.betAt = 0;
      this.dealNow = false;
    }

    changed() { this.version++; }

    humans() { return this.seats.filter((s) => s.user && !s.gone); }

    seatOf(user) { return this.seats.findIndex((s) => s.user === user && !s.gone); }

    between() {
      if (this.mode === "poker") return !this.game || this.game.street === "done" || this.game.street === "idle";
      return this.phase === "betting" || this.phase === "done";
    }

    // Sitting down, or buying back in. `chips` is the buy-in (poker) or the person's bankroll (Blackjack).
    join(user, info) {
      let chips = Number(info.chips);
      if (!user || !Number.isFinite(chips) || chips < 0) return false;
      if (this.mode === "poker") chips = Math.min(Math.floor(chips), this.maxBuyIn);
      // `sit` numbers each time someone sits down, so a late message can't be mistaken for the current seat.
      const person = { user, name: String(info.name || user).slice(0, 24), char: FIGHTER_IDS.includes(info.char) ? info.char : "renji", chips, sit: info.sit || 0 };
      let i = this.seatOf(user);
      const queued = this.waiting.findIndex((x) => x.user === user);
      if ((i >= 0 && this.seats[i].sit !== person.sit) || (queued >= 0 && this.waiting[queued].sit !== person.sit)) {
        this.leave(user); // they stood up and sat down again
        i = -1;
      }
      if (i >= 0) {
        const seat = this.seats[i];
        if (this.mode === "poker") {
          if (seat.stack > 0 || this.waiting.some((w) => w.user === user)) return false;
          this.waiting.push(person);
        } else Object.assign(seat, { char: person.char });
      } else {
        if (this.waiting.some((x) => x.user === user)) return false;
        this.waiting.push(person);
      }
      if (this.mode === "blackjack" && this.between()) this.seatWaiting();
      this.changed();
      return true;
    }

    leave(user) {
      const w = this.waiting.findIndex((x) => x.user === user);
      if (w >= 0) { this.waiting.splice(w, 1); this.changed(); }
      const i = this.seatOf(user);
      if (i < 0) return;
      const seat = this.seats[i];
      seat.gone = true;
      if (this.mode === "poker") {
        const g = this.game;
        if (g && !this.between()) {
          // Their cards go in the muck; what they put in the pot stays there.
          const p = g.players[i];
          if (!p.folded) {
            if (g.toAct === i) g.act("fold");
            else {
              p.folded = true;
              p.status = "FOLD";
              if (g.live().length === 1) g.finish();
            }
          }
        }
      } else if (this.phase === "player" && this.turnSeat === i) this.nextSeat();
      // At a poker table the seat is tidied when the next hand starts, so this hand's seats stay lined up.
      if (this.between() && (this.mode === "blackjack" || !this.game)) this.clearGone();
      this.changed();
    }

    // A fighter nobody else is playing.
    freeFighter() {
      const used = new Set([...this.seats.filter((s) => !s.gone), ...this.waiting].map((s) => s.char));
      if (this.rival !== "dealer" && !used.has(this.rival)) return this.rival;
      const pool = FIGHTER_IDS.filter((f) => !used.has(f));
      const list = pool.length ? pool : FIGHTER_IDS;
      return list[Math.floor((this.rng || Math.random)() * list.length)];
    }

    aiSeat() {
      const char = this.freeFighter();
      const stack = this.currency === "beacons" ? BEACONS_MAX_BUY_IN : AI_CHIPS;
      return { user: null, char, name: NAMES[char], stack, chips: stack, bet: 0, engine: null };
    }

    personSeat(p) {
      return { user: p.user, sit: p.sit, char: p.char, name: p.name, stack: p.chips, chips: p.chips, bet: 0, engine: null };
    }

    // A seat someone left goes back to a fighter (or disappears if the table has more seats than it needs).
    clearGone() {
      for (let i = this.seats.length - 1; i >= 0; i--) {
        if (!this.seats[i].gone) continue;
        if (this.seats.length > Math.max(this.size, this.mode === "poker" ? 2 : 1)) this.seats.splice(i, 1);
        else if (this.size > 1) this.seats[i] = { ...this.aiSeat(), gone: false };
        else this.seats.splice(i, 1);
      }
    }

    seatWaiting() {
      this.clearGone();
      for (let k = 0; k < this.waiting.length; k++) {
        const p = this.waiting[k];
        let i = this.seatOf(p.user);
        if (i >= 0) Object.assign(this.seats[i], { stack: p.chips, char: p.char });
        else {
          const ai = this.seats.map((s, j) => (s.user ? -1 : j)).filter((j) => j >= 0);
          const sameChar = ai.find((j) => this.seats[j].char === p.char);
          const broke = ai.find((j) => this.seats[j].stack === 0);
          // Fill the table before taking a fighter's place, then take over a fighter.
          if (this.seats.length < this.size) this.seats.push(this.personSeat(p));
          else if (ai.length) this.seats[sameChar ?? broke ?? ai[0]] = this.personSeat(p);
          else if (this.seats.length < MAX_SEATS) this.seats.push(this.personSeat(p));
          else continue; // full: they keep waiting and watch
        }
        this.waiting.splice(k--, 1);
      }
      while (this.size > 1 && this.seats.length < this.size) this.seats.push(this.aiSeat());
      // A fighter never wears the same face as a person at the table.
      const taken = new Set(this.humans().map((s) => s.char));
      for (const s of this.seats) {
        if (s.user || !taken.has(s.char)) continue;
        s.char = this.freeFighter();
        s.name = NAMES[s.char];
      }
    }

    // ------------------------------------------------------------ poker

    startHand() {
      if (this.mode !== "poker" || !this.between()) return false;
      if (this.game) this.seats.forEach((s, i) => { if (this.game.players[i]) s.stack = this.game.players[i].stack; });
      this.seatWaiting();
      // The fighter the host chose sits across the table the first time.
      if (!this.game && this.seats.length === 4 && this.rival !== "dealer") {
        const at = this.seats.findIndex((s) => !s.user && s.char === this.rival);
        if (at >= 0 && at !== 2 && !this.seats[2].user) [this.seats[at], this.seats[2]] = [this.seats[2], this.seats[at]];
      }
      const blinds = this.currency === "beacons" ? { sb: 1, bb: 2 } : { sb: 5, bb: 10 };
      const g = new R.Holdem(this.seats.map((s) => ({ id: s.user || s.char, name: s.name, stack: s.stack })), { rng: this.rng, ...blinds });
      g.button = this.button;
      g.handNo = this.hand;
      // Card ids say nothing about the card, so a face-down card can be sent by id alone.
      const deck = R.shuffle(R.newDeck(1), this.rng).map((c, i) => ({ ...c, id: "k" + i }));
      if (!g.startHand(deck)) return false;
      this.game = g;
      this.button = g.button;
      this.hand = g.handNo;
      this.changed();
      return true;
    }

    // Everyone but the winner is out of chips.
    wonBy() {
      const g = this.game;
      if (!g || g.street !== "done") return -1;
      const rich = g.players.map((p, i) => (p.stack > 0 && !this.seats[i]?.gone ? i : -1)).filter((i) => i >= 0);
      return rich.length === 1 && !this.waiting.length ? rich[0] : -1;
    }

    newChallengers() {
      const winner = this.wonBy();
      if (winner < 0) return false;
      this.seats.forEach((s, i) => {
        s.stack = this.game.players[i].stack;
        if (!s.user) this.seats[i] = this.aiSeat();
      });
      this.game = null;
      return this.startHand();
    }

    // ------------------------------------------------------------ Blackjack

    draw() {
      if (!this.shoe.length) this.reshuffle();
      return this.shoe.pop();
    }

    reshuffle() {
      this.shoes = (this.shoes || 0) + 1;
      this.shoe = R.shuffle(R.newDeck(6), this.rng).map((c, i) => ({ ...c, id: `s${this.shoes}.${this.round}.${i}` }));
      this.discards = 0;
      this.shuffled = true;
    }

    clearRound() {
      if (this.phase !== "done") return;
      this.discards += this.dealer.length;
      for (const s of this.seats) {
        if (s.engine) this.discards += s.engine.hands.reduce((n, h) => n + h.cards.length, 0);
        s.engine = null;
        s.bet = 0;
      }
      this.dealer = [];
      this.phase = "betting";
      this.betAt = 0;
      this.dealNow = false;
      this.seatWaiting();
    }

    bet(user, amount, chips, now) {
      if (this.mode !== "blackjack" || !this.between()) return false;
      if (!Number.isInteger(amount) || !(amount > 0) || !(chips >= amount)) return false;
      this.clearRound();
      const i = this.seatOf(user);
      if (i < 0) return false;
      this.seats[i].chips = chips;
      this.seats[i].bet = amount;
      if (!this.betAt) this.betAt = now;
      this.changed();
      return true;
    }

    deal() {
      if (this.mode !== "blackjack" || this.phase !== "betting") return false;
      const humans = this.humans();
      if (!humans.some((s) => s.bet > 0)) return false;
      this.round++;
      this.shuffled = false;
      if (this.shoe.length < (6 * 52) / 4) this.reshuffle();
      const playing = [];
      for (const s of this.seats) {
        if (!s.user) {
          const aiStack = this.currency === "beacons" ? BEACONS_MAX_BUY_IN : AI_CHIPS;
          const aiMin = this.currency === "beacons" ? 1 : 10;
          const aiBets = this.currency === "beacons" ? [1, 5, 10] : [10, 25, 50];
          if (s.chips < aiMin) s.chips = aiStack;
          s.bet = aiBets[Math.floor((this.rng || Math.random)() * aiBets.length)];
          s.bet = Math.min(s.bet, Math.floor(s.chips));
        }
        s.engine = null;
        if (!(s.bet > 0)) continue;
        const bank = { get chips() { return s.chips; }, set chips(v) { s.chips = v; } };
        const engine = new R.Blackjack(bank, { wholePayout: this.currency === "beacons" });
        engine.draw = () => this.draw();
        s.chips -= s.bet;
        s.engine = engine;
        engine.hands = [{ cards: [], bet: s.bet, done: false, doubled: false, fromSplit: false, result: "", payout: 0 }];
        engine.phase = "player";
        playing.push(engine);
      }
      this.dealer = [];
      this.holeShown = false;
      for (let k = 0; k < 2; k++) {
        for (const e of playing) e.hands[0].cards.push(this.draw());
        this.dealer.push(this.draw());
      }
      for (const e of playing) e.dealer = this.dealer;
      this.phase = "player";
      this.betAt = 0;
      this.dealNow = false;
      const up = this.dealer[0];
      if ((up.r === 14 || Math.min(up.r, 10) === 10) && R.isNatural(this.dealer)) this.settle();
      else {
        for (const e of playing) if (R.isNatural(e.hands[0].cards)) e.finishHand();
        this.turnSeat = -1;
        this.nextSeat();
      }
      this.changed();
      return true;
    }

    nextSeat() {
      let i = this.turnSeat + 1;
      while (i < this.seats.length && !(this.seats[i].engine?.phase === "player" && !this.seats[i].gone)) i++;
      if (i < this.seats.length) this.turnSeat = i;
      else { this.turnSeat = -1; this.phase = "dealer"; }
    }

    move(seat, name) {
      const e = this.seats[seat]?.engine;
      if (this.phase !== "player" || this.turnSeat !== seat || !e || !["hit", "stand", "double", "split"].includes(name)) return false;
      if (!e[name]()) return false;
      if (e.phase !== "player") this.nextSeat();
      this.changed();
      return true;
    }

    dealerStep() {
      if (this.phase !== "dealer") return false;
      if (!this.holeShown) this.holeShown = true;
      else {
        const live = this.seats.some((s) => s.engine && !s.gone && s.engine.hands.some((h) => R.handValue(h.cards).total <= 21));
        if (live && R.handValue(this.dealer).total < 17) this.dealer.push(this.draw());
        else this.settle();
      }
      this.changed();
      return true;
    }

    settle() {
      for (const s of this.seats) if (s.engine) s.engine.settle();
      this.holeShown = true;
      this.turnSeat = -1;
      this.phase = "done";
    }

    // ------------------------------------------------------------ what people ask for

    // msg: { type: "bet", amount, chips } | { type: "deal" } | { type: "move", move, to }
    //      | { type: "next" } | { type: "challengers" }
    request(user, msg, now) {
      const i = this.seatOf(user);
      if (i < 0 && !(msg.type === "next" && this.waiting.some((w) => w.user === user))) return false;
      let ok = false;
      if (this.mode === "blackjack") {
        if (msg.type === "bet") ok = this.bet(user, msg.amount, msg.chips, now);
        else if (msg.type === "deal") ok = this.deal();
        else if (msg.type === "move") ok = this.move(i, msg.move);
      } else {
        const g = this.game;
        if (msg.type === "move" && g && g.toAct === i && !g.pending) {
          ok = g.act(msg.move, msg.to);
          if (ok) this.changed();
        } else if (msg.type === "next" && g && g.street === "done" && this.wonBy() < 0) ok = this.startHand();
        else if (msg.type === "challengers" && this.wonBy() === i) ok = this.newChallengers();
      }
      if (ok) this.stepAt = now;
      return ok;
    }

    // Runs the fighters, the dealer and the clocks. True when something changed.
    tick(now) {
      const before = this.version;
      const people = this.humans().length;
      const waited = now - this.stepAt;
      if (this.mode === "poker") {
        const g = this.game;
        if (!g) { if (this.waiting.length || people) this.startHand(); }
        else if (g.street === "done") {
          const queued = this.waiting.length;
          if (this.endedAt !== this.hand) { this.endedAt = this.hand; this.stepAt = now; }
          else if (!people && queued && waited > 800) this.startHand();
          else if (people + queued > 1 && waited > NEXT_MS && this.wonBy() < 0) this.startHand();
        } else if (g.pending) {
          const runout = g.live().length > 1 && g.live().filter((p) => !p.allin).length < 2;
          if (waited > (runout ? 1300 : 800)) { g.advance(); this.changed(); }
        } else if (g.toAct >= 0) {
          const seat = this.seats[g.toAct];
          const key = `${g.handNo}:${g.street}:${g.toAct}:${g.currentBet}`;
          if (key !== this.turnKey) {
            this.turnKey = key;
            this.turnAt = now;
            const style = R.STYLES[seat.char] || R.STYLES.dealer;
            this.thinkMs = 500 + style.think * (0.7 + (this.rng || Math.random)() * 0.6);
          }
          if (!seat.user) {
            if (now - this.turnAt > this.thinkMs) {
              const m = this.decide(g, R.STYLES[seat.char] || R.STYLES.dealer);
              if (!g.act(m.type, m.to)) g.act(g.options().canCheck ? "check" : "fold");
              this.changed();
            }
          } else if (people > 1 && now - this.turnAt > TURN_MS) {
            g.act(g.options().canCheck ? "check" : "fold");
            this.changed();
          }
        }
      } else if (this.phase === "betting") {
        const humans = this.humans();
        const bets = humans.filter((s) => s.bet > 0).length;
        if (bets && (bets === humans.length || this.dealNow || (humans.length > 1 && now - this.betAt > BET_MS))) this.deal();
      } else if (this.phase === "player") {
        const seat = this.seats[this.turnSeat];
        const key = `${this.round}:${this.turnSeat}:${seat?.engine?.active}:${seat?.engine?.hand()?.cards.length}`;
        if (key !== this.turnKey) { this.turnKey = key; this.turnAt = now; }
        if (!seat?.engine) this.nextSeat();
        else if (!seat.user) {
          if (now - this.turnAt > 900) {
            if (!this.move(this.turnSeat, blackjackMove(seat.engine))) this.move(this.turnSeat, "stand");
          }
        } else if (people > 1 && now - this.turnAt > TURN_MS) this.move(this.turnSeat, "stand");
      } else if (this.phase === "dealer" && waited > 650) this.dealerStep();
      if (this.version !== before) this.stepAt = now;
      return this.version !== before;
    }

    // ------------------------------------------------------------ publishing

    // Poker hole cards are everyone's to see only at a showdown, or once no more betting is possible.
    shown(i) {
      const g = this.game;
      const p = g.players[i];
      if (p.folded) return false;
      if (g.street === "done") return !!g.result?.showdown;
      return g.pending === "deal" && g.live().length > 1 && g.live().filter((x) => !x.allin).length < 2;
    }

    // Everything anyone in the call may see.
    view() {
      const out = {
        v: this.version, mode: this.mode, currency: this.currency, maxBuyIn: this.maxBuyIn, size: this.size, rival: this.rival,
        waiting: copy(this.waiting),
        seats: this.seats.map((s, i) => ({ user: s.user, sit: s.sit, char: s.char, name: s.name, gone: !!s.gone, stack: this.mode === "poker" ? (this.game?.players[i]?.stack ?? s.stack) : s.stack })),
      };
      if (this.mode === "poker") {
        const g = this.game;
        out.hand = this.hand;
        out.button = this.button;
        out.won = this.wonBy();
        out.game = g && {
          button: g.button, sbSeat: g.sbSeat, bbSeat: g.bbSeat, handNo: g.handNo, board: copy(g.board), street: g.street,
          toAct: g.toAct, pending: g.pending, currentBet: g.currentBet, minRaise: g.minRaise, sb: g.sb, bb: g.bb,
          players: g.players.map((p, i) => ({ ...copy(p), hole: this.shown(i) ? copy(p.hole) : p.hole.map((c) => ({ id: c.id })) })),
          result: g.result && {
            showdown: g.result.showdown, winners: g.result.winners, won: g.result.won,
            hands: Object.fromEntries(Object.entries(g.result.hands).map(([i, h]) => [i, { name: h.name, cards: copy(h.cards) }])),
          },
        };
      } else {
        Object.assign(out, {
          phase: this.phase, round: this.round, aborted: this.aborted, turnSeat: this.turnSeat, holeShown: this.holeShown,
          shuffled: this.shuffled, shoe: this.shoe.length || 312, discards: this.discards,
          dealer: this.dealer.map((c, i) => (i === 1 && !this.holeShown ? { id: c.id } : { ...c })),
        });
        this.seats.forEach((s, i) => {
          Object.assign(out.seats[i], { chips: s.chips, bet: s.bet, active: s.engine?.active ?? 0, hands: s.engine ? copy(s.engine.hands) : [] });
        });
      }
      return out;
    }

    // The cards only this person may see: { cardId: { r, s } }.
    secrets(user) {
      const i = this.seatOf(user);
      if (i < 0 || this.mode !== "poker" || !this.game) return {};
      return Object.fromEntries((this.game.players[i]?.hole || []).map((c) => [c.id, { r: c.r, s: c.s }]));
    }

    // Spectators (not seated and not waiting for a seat) see every player's hole cards
    // in Hold'em, and the dealer's hidden hole card in Blackjack.
    spectatorSecrets(user) {
      if (!user || this.seatOf(user) >= 0 || this.waiting.some((w) => w.user === user)) return {};
      const out = {};
      if (this.mode === "poker" && this.game) {
        for (const p of this.game.players) {
          for (const c of p.hole || []) out[c.id] = { r: c.r, s: c.s };
        }
      } else if (this.mode === "blackjack" && this.dealer.length > 1 && !this.holeShown) {
        const hole = this.dealer[1];
        if (hole && hole.id !== undefined) out[hole.id] = { r: hole.r, s: hole.s };
      }
      return out;
    }

    // A new host carries on from the last published view. It never saw the old deck or shoe, so a hand
    // in progress is called off and every chip bet in it goes back.
    static restore(view, opts = {}) {
      const t = new Table({ ...opts, mode: view.mode, currency: view.currency, size: view.size, rival: view.rival });
      const live = view.mode === "poker" ? view.game && view.game.street !== "done" : view.phase === "player" || view.phase === "dealer";
      t.seats = view.seats.map((s, i) => {
        let stack = s.stack, chips = s.chips;
        if (view.mode === "poker") {
          const p = view.game?.players[i];
          if (p) stack = p.stack + (live ? p.total : 0);
        } else if (live) chips += s.hands.reduce((n, h) => n + h.bet, 0);
        return { user: s.user, sit: s.sit, char: s.char, name: s.name, gone: s.gone, stack, chips, bet: 0, engine: null };
      });
      t.waiting = copy(view.waiting || []);
      t.version = view.v + 1;
      if (view.mode === "poker") {
        t.hand = view.hand;
        // A called-off hand is dealt again by the same dealer.
        t.button = live && view.seats.length ? (view.button - 1 + view.seats.length) % view.seats.length : view.button;
      } else {
        t.round = view.round;
        t.aborted = live ? view.round : view.aborted;
      }
      return t;
    }
  }

  const api = { Table, blackjackMove, MAX_SEATS, AI_CHIPS, CHIPS_MAX_BUY_IN, BEACONS_MAX_BUY_IN };
  root.BeaconCardTable = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
