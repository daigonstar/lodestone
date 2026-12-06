// Beacon Cards rules: Blackjack and Texas Hold'em, with no drawing or sound in here so they can be
// tested with `node --test beacon/app/ui/games/cards/rules.test.js`.
(function (root) {
  const SUITS = ["S", "H", "C", "D"];
  const RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]; // 11 J, 12 Q, 13 K, 14 A
  const RANK_NAMES = { 11: "J", 12: "Q", 13: "K", 14: "A" };
  const rankName = (r) => RANK_NAMES[r] || String(r);

  function randInt(n, rng) {
    if (rng) return Math.floor(rng() * n);
    const buf = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / n) * n;
    do { root.crypto.getRandomValues(buf); } while (buf[0] >= limit);
    return buf[0] % n;
  }

  function newDeck(decks = 1) {
    const out = [];
    for (let d = 0; d < decks; d++) for (const s of SUITS) for (const r of RANKS) out.push({ r, s, id: `${d}${s}${r}` });
    return out;
  }

  function shuffle(cards, rng) {
    for (let i = cards.length - 1; i > 0; i--) {
      const j = randInt(i + 1, rng);
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    return cards;
  }

  // ---------------------------------------------------------------- Blackjack

  function handValue(cards) {
    let total = 0;
    let aces = 0;
    for (const c of cards) {
      if (c.r === 14) { aces++; total += 11; }
      else total += Math.min(c.r, 10);
    }
    while (total > 21 && aces > 0) { total -= 10; aces--; }
    return { total, soft: aces > 0 };
  }

  const isNatural = (cards) => cards.length === 2 && handValue(cards).total === 21;

  const MAX_HANDS = 4;

  // 6-deck shoe, dealer stands on every 17, blackjack pays 3:2. The bankroll lives in `bank.chips`.
  class Blackjack {
    constructor(bank, opts = {}) {
      this.bank = bank;
      this.rng = opts.rng;
      this.decks = opts.decks || 6;
      this.wholePayout = !!opts.wholePayout;
      this.shoe = [];
      this.discards = 0;
      this.phase = "betting"; // betting | player | dealer | done
      this.hands = [];
      this.dealer = [];
      this.active = 0;
      this.holeShown = false;
      this.shuffled = false;
    }

    draw() {
      if (!this.shoe.length) this.reshuffle();
      return this.shoe.pop();
    }

    reshuffle() {
      this.round = (this.round || 0) + 1;
      this.shoe = shuffle(newDeck(this.decks), this.rng).map((c) => ({ ...c, id: `${this.round}:${c.id}` }));
      this.discards = 0;
      this.shuffled = true;
    }

    deal(bet) {
      if (this.phase !== "betting" && this.phase !== "done") return false;
      if (!(bet > 0) || bet > this.bank.chips) return false;
      this.discards += this.dealer.length + this.hands.reduce((n, h) => n + h.cards.length, 0);
      this.shuffled = false;
      // The cut card: shuffle before the round once less than a quarter of the shoe is left.
      if (this.shoe.length < (this.decks * 52) / 4) this.reshuffle();
      this.bank.chips -= bet;
      const hand = { cards: [], bet, done: false, doubled: false, fromSplit: false, result: "", payout: 0 };
      this.hands = [hand];
      this.dealer = [];
      this.active = 0;
      this.holeShown = false;
      hand.cards.push(this.draw());
      this.dealer.push(this.draw());
      hand.cards.push(this.draw());
      this.dealer.push(this.draw());
      this.phase = "player";
      const up = this.dealer[0];
      const peek = up.r === 14 || Math.min(up.r, 10) === 10;
      if (isNatural(hand.cards) || (peek && isNatural(this.dealer))) this.settle();
      return true;
    }

    hand() { return this.phase === "player" ? this.hands[this.active] : null; }

    canDouble() {
      const h = this.hand();
      return !!h && h.cards.length === 2 && this.bank.chips >= h.bet;
    }

    canSplit() {
      const h = this.hand();
      return !!h && h.cards.length === 2 && h.cards[0].r === h.cards[1].r && this.hands.length < MAX_HANDS && this.bank.chips >= h.bet;
    }

    hit() {
      const h = this.hand();
      if (!h) return false;
      h.cards.push(this.draw());
      if (handValue(h.cards).total >= 21) this.finishHand();
      return true;
    }

    stand() {
      if (!this.hand()) return false;
      this.finishHand();
      return true;
    }

    double() {
      if (!this.canDouble()) return false;
      const h = this.hand();
      this.bank.chips -= h.bet;
      h.bet *= 2;
      h.doubled = true;
      h.cards.push(this.draw());
      this.finishHand();
      return true;
    }

    split() {
      if (!this.canSplit()) return false;
      const h = this.hand();
      const aces = h.cards[0].r === 14;
      this.bank.chips -= h.bet;
      const second = { cards: [h.cards.pop()], bet: h.bet, done: false, doubled: false, fromSplit: true, result: "", payout: 0 };
      h.fromSplit = true;
      this.hands.splice(this.active + 1, 0, second);
      h.cards.push(this.draw());
      second.cards.push(this.draw());
      if (aces) {
        // Split aces get one card each.
        h.done = true;
        second.done = true;
        this.nextHand();
      } else if (handValue(h.cards).total === 21) this.finishHand();
      return true;
    }

    finishHand() {
      this.hands[this.active].done = true;
      this.nextHand();
    }

    nextHand() {
      while (this.active < this.hands.length) {
        const h = this.hands[this.active];
        if (!h.done && handValue(h.cards).total >= 21) h.done = true;
        if (!h.done) return;
        this.active++;
      }
      this.phase = "dealer";
    }

    // One visible step of the dealer's turn, so the screen can animate it. False once the round is settled.
    dealerStep() {
      if (this.phase !== "dealer") return false;
      const live = this.hands.some((h) => handValue(h.cards).total <= 21);
      if (!this.holeShown) { this.holeShown = true; return true; }
      if (live && handValue(this.dealer).total < 17) { this.dealer.push(this.draw()); return true; }
      this.settle();
      return false;
    }

    settle() {
      this.holeShown = true;
      const d = handValue(this.dealer).total;
      const dealerNatural = isNatural(this.dealer);
      for (const h of this.hands) {
        const p = handValue(h.cards).total;
        const natural = isNatural(h.cards) && !h.fromSplit;
        if (p > 21) { h.result = "bust"; h.payout = 0; }
        else if (natural && !dealerNatural) { h.result = "blackjack"; h.payout = this.wholePayout ? Math.floor(h.bet * 2.5) : h.bet * 2.5; }
        else if (dealerNatural && !natural) { h.result = "lose"; h.payout = 0; }
        else if (natural && dealerNatural) { h.result = "push"; h.payout = h.bet; }
        else if (d > 21 || p > d) { h.result = "win"; h.payout = h.bet * 2; }
        else if (p === d) { h.result = "push"; h.payout = h.bet; }
        else { h.result = "lose"; h.payout = 0; }
        h.done = true;
        this.bank.chips += h.payout;
      }
      this.phase = "done";
    }

    atRisk() { return this.phase === "player" || this.phase === "dealer" ? this.hands.reduce((n, h) => n + h.bet, 0) : 0; }
  }

  // ---------------------------------------------------------------- Hand evaluation

  const HAND_NAMES = ["High Card", "Pair", "Two Pair", "Three of a Kind", "Straight", "Flush", "Full House", "Four of a Kind", "Straight Flush", "Royal Flush"];

  function score5(cards) {
    const ranks = cards.map((c) => c.r).sort((a, b) => b - a);
    const flush = cards.every((c) => c.s === cards[0].s);
    const counts = new Map();
    for (const r of ranks) counts.set(r, (counts.get(r) || 0) + 1);
    const groups = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
    let straightHigh = 0;
    if (groups.length === 5) {
      if (ranks[0] - ranks[4] === 4) straightHigh = ranks[0];
      else if (ranks[0] === 14 && ranks[1] === 5) straightHigh = 5; // A-2-3-4-5
    }
    let cat;
    let tie = groups.map((g) => g[0]);
    if (straightHigh && flush) { cat = straightHigh === 14 ? 9 : 8; tie = [straightHigh]; }
    else if (groups[0][1] === 4) cat = 7;
    else if (groups[0][1] === 3 && groups[1][1] === 2) cat = 6;
    else if (flush) cat = 5;
    else if (straightHigh) { cat = 4; tie = [straightHigh]; }
    else if (groups[0][1] === 3) cat = 3;
    else if (groups[0][1] === 2 && groups[1][1] === 2) cat = 2;
    else if (groups[0][1] === 2) cat = 1;
    else cat = 0;
    let value = cat;
    for (let i = 0; i < 5; i++) value = value * 15 + (tie[i] || 0);
    return { cat, value };
  }

  // Best five of five to seven cards. A bigger `value` wins; equal values tie.
  function evaluate(cards) {
    if (cards.length < 5) throw new Error("need at least five cards");
    let best = null;
    const n = cards.length;
    for (let a = 0; a < n - 4; a++)
      for (let b = a + 1; b < n - 3; b++)
        for (let c = b + 1; c < n - 2; c++)
          for (let d = c + 1; d < n - 1; d++)
            for (let e = d + 1; e < n; e++) {
              const five = [cards[a], cards[b], cards[c], cards[d], cards[e]];
              const s = score5(five);
              if (!best || s.value > best.value) best = { ...s, cards: five };
            }
    best.name = HAND_NAMES[best.cat];
    return best;
  }

  const WORDS = { 2: "Two", 3: "Three", 4: "Four", 5: "Five", 6: "Six", 7: "Seven", 8: "Eight", 9: "Nine", 10: "Ten", 11: "Jack", 12: "Queen", 13: "King", 14: "Ace" };
  const plural = (r) => (r === 6 ? "Sixes" : WORDS[r] + "s");

  // The hand a player holds right now, for the hand aid: its name, and the cards that make it (a pair is
  // those two cards, without the kickers). Works from the two hole cards alone up to all seven.
  function describe(hole, board) {
    const all = [...hole, ...board];
    if (!all.length) return null;
    const best = all.length >= 5 ? evaluate(all) : null;
    const counts = new Map();
    for (const c of best ? best.cards : all) counts.set(c.r, (counts.get(c.r) || 0) + 1);
    const groups = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
    const [top, size] = groups[0];
    let cat = best?.cat;
    if (!best) cat = size === 4 ? 7 : size === 3 ? 3 : size === 2 ? (groups[1]?.[1] === 2 ? 2 : 1) : 0;
    const ranks = cat === 0 ? [top] : cat === 1 || cat === 3 || cat === 7 ? [top] : cat === 2 ? [top, groups[1][0]] : null;
    let cards = best ? best.cards : all;
    if (cat === 0) cards = [cards.find((c) => c.r === top)];
    else if (ranks) cards = cards.filter((c) => ranks.includes(c.r));
    let name = HAND_NAMES[cat];
    if (cat === 0) name += `, ${WORDS[top]}`;
    else if (cat === 1) name = `Pair of ${plural(top)}`;
    else if (cat === 2) name += `, ${plural(top)} and ${plural(groups[1][0])}`;
    else if (cat === 3 || cat === 7) name += `, ${plural(top)}`;
    else if (cat === 6) name += `, ${plural(top)} over ${plural(groups[1][0])}`;
    else if (cat !== 9) name += `, ${WORDS[best.cards.some((c) => c.r === 5) && best.cards.some((c) => c.r === 14) && (cat === 4 || cat === 8) ? 5 : Math.max(...best.cards.map((c) => c.r))]} high`;
    return { cat, name, cards };
  }

  // ---------------------------------------------------------------- Texas Hold'em

  // Main and side pots from what each seat put in this hand.
  function buildPots(players) {
    const levels = [...new Set(players.filter((p) => !p.folded && p.total > 0).map((p) => p.total))].sort((a, b) => a - b);
    const pots = [];
    let prev = 0;
    for (const level of levels) {
      let amount = 0;
      for (const p of players) amount += Math.max(0, Math.min(p.total, level) - prev);
      pots.push({ amount, eligible: players.map((p, i) => (!p.folded && p.total >= level ? i : -1)).filter((i) => i >= 0) });
      prev = level;
    }
    // Chips a folded seat put in above the highest live level stay in the last pot.
    let over = 0;
    for (const p of players) over += Math.max(0, p.total - prev);
    if (over && pots.length) pots[pots.length - 1].amount += over;
    return pots;
  }

  class Holdem {
    // seats: [{ id, name, stack }]. Seat 0 is the person playing.
    constructor(seats, opts = {}) {
      this.rng = opts.rng;
      this.sb = opts.sb || 5;
      this.bb = opts.bb || 10;
      this.players = seats.map((s) => ({ ...s, hole: [], bet: 0, total: 0, folded: true, allin: false, acted: false, out: false, status: "" }));
      this.button = -1;
      this.sbSeat = -1;
      this.bbSeat = -1;
      this.handNo = 0;
      this.board = [];
      this.street = "idle"; // idle | preflop | flop | turn | river | done
      this.toAct = -1;
      this.pending = ""; // "" | "deal": the betting round is over and advance() must be called
      this.result = null;
    }

    next(from, test) {
      const n = this.players.length;
      for (let k = 1; k <= n; k++) {
        const i = (((from + k) % n) + n) % n;
        if (test(this.players[i], i)) return i;
      }
      return -1;
    }

    pot() { return this.players.reduce((n, p) => n + p.total, 0); }
    live() { return this.players.filter((p) => !p.folded); }

    startHand(deck) {
      const seated = this.players.filter((p) => p.stack > 0);
      if (seated.length < 2) return false;
      for (const p of this.players) {
        p.out = p.stack <= 0;
        Object.assign(p, { hole: [], bet: 0, total: 0, folded: p.out, allin: false, acted: false, status: "" });
      }
      this.handNo++;
      // A stacked deck can be passed in by tests; cards are dealt from the end.
      this.deck = deck ? deck.slice() : shuffle(newDeck(1), this.rng);
      this.deck = this.deck.map((c) => ({ ...c, id: `h${this.handNo}${c.id || c.s + c.r}` }));
      const isIn = (p) => !p.out;
      this.button = this.next(this.button, isIn);
      this.sbSeat = seated.length === 2 ? this.button : this.next(this.button, isIn);
      this.bbSeat = this.next(this.sbSeat, isIn);
      for (let round = 0; round < 2; round++) {
        let i = this.button;
        for (let k = 0; k < seated.length; k++) {
          i = this.next(i, isIn);
          this.players[i].hole.push(this.deck.pop());
        }
      }
      this.board = [];
      this.result = null;
      this.pending = "";
      this.street = "preflop";
      this.put(this.sbSeat, this.sb);
      this.put(this.bbSeat, this.bb);
      this.players[this.sbSeat].status = "SMALL BLIND";
      this.players[this.bbSeat].status = "BIG BLIND";
      this.currentBet = this.bb;
      this.minRaise = this.bb;
      this.toAct = this.bbSeat;
      this.moveOn();
      return true;
    }

    put(i, amount) {
      const p = this.players[i];
      const paid = Math.min(amount, p.stack);
      p.stack -= paid;
      p.bet += paid;
      p.total += paid;
      if (p.stack === 0) p.allin = true;
      return paid;
    }

    needsAction(p) {
      if (p.folded || p.allin) return false;
      if (p.bet < this.currentBet) return true; // something to call
      if (p.acted) return false;
      // Checking round with everyone else all-in: nothing to decide.
      return this.players.some((o) => o !== p && !o.folded && !o.allin);
    }

    moveOn() {
      if (this.live().length === 1) { this.finish(); return; }
      const i = this.next(this.toAct, (p) => this.needsAction(p));
      if (i < 0) { this.toAct = -1; this.pending = "deal"; return; }
      this.toAct = i;
    }

    // What the seat to act may do. `minTo`/`maxTo` are the total bet for this street after raising.
    options() {
      const p = this.players[this.toAct];
      if (!p || this.pending || this.street === "done") return null;
      const owe = Math.max(0, this.currentBet - p.bet);
      const maxTo = p.bet + p.stack;
      const others = this.players.some((o) => o !== p && !o.folded && !o.allin);
      // A short all-in does not reopen the betting for someone who has already acted.
      const canRaise = others && maxTo > this.currentBet && !p.acted;
      return {
        owe,
        canCheck: owe === 0,
        call: Math.min(owe, p.stack),
        canRaise,
        minTo: Math.min(this.currentBet + this.minRaise, maxTo),
        maxTo,
        canAllIn: p.stack > 0 && (canRaise || owe >= p.stack),
      };
    }

    // type: fold | check | call | raise (to) | allin
    act(type, to) {
      const o = this.options();
      if (!o) return false;
      const i = this.toAct;
      const p = this.players[i];
      if (type === "allin") {
        if (!o.canAllIn) return false;
        if (o.maxTo > this.currentBet) { type = "raise"; to = o.maxTo; }
        else type = "call";
      }
      if (type === "fold") { p.folded = true; p.status = "FOLD"; }
      else if (type === "check") {
        if (!o.canCheck) return false;
        p.status = "CHECK";
      } else if (type === "call") {
        if (o.canCheck) return false;
        this.put(i, o.call);
        p.status = "CALL";
      } else if (type === "raise") {
        if (!o.canRaise) return false;
        to = Math.floor(to);
        if (!(to >= o.minTo && to <= o.maxTo)) return false;
        const increase = to - this.currentBet;
        const opening = this.currentBet === 0;
        this.put(i, to - p.bet);
        if (increase >= this.minRaise) {
          this.minRaise = increase;
          for (const other of this.players) other.acted = false;
        }
        this.currentBet = to;
        p.status = opening ? "BET" : "RAISE";
      } else return false;
      p.acted = true;
      if (p.allin && type !== "fold") p.status = "ALL-IN";
      this.moveOn();
      return true;
    }

    // Deals the next street, or goes to the showdown after the river.
    advance() {
      if (this.pending !== "deal") return false;
      this.pending = "";
      if (this.street === "river") { this.finish(); return true; }
      for (const p of this.players) {
        p.bet = 0;
        p.acted = false;
        if (!p.folded && !p.allin) p.status = "";
      }
      this.currentBet = 0;
      this.minRaise = this.bb;
      this.deck.pop(); // burn
      const count = this.street === "preflop" ? 3 : 1;
      this.street = this.street === "preflop" ? "flop" : this.street === "flop" ? "turn" : "river";
      for (let k = 0; k < count; k++) this.board.push(this.deck.pop());
      if (this.players.filter((p) => !p.folded && !p.allin).length < 2) { this.toAct = -1; this.pending = "deal"; return true; }
      this.toAct = this.button;
      this.moveOn();
      return true;
    }

    finish() {
      const live = this.players.map((p, i) => i).filter((i) => !this.players[i].folded);
      const showdown = live.length > 1;
      const hands = {};
      if (showdown) for (const i of live) hands[i] = evaluate([...this.players[i].hole, ...this.board]);
      const won = this.players.map(() => 0);
      const pots = buildPots(this.players).map((pot) => {
        let winners = pot.eligible;
        if (showdown && winners.length > 1) {
          const top = Math.max(...winners.map((i) => hands[i].value));
          winners = winners.filter((i) => hands[i].value === top);
        }
        // Odd chips go to the winners nearest the left of the dealer button.
        const n = this.players.length;
        const order = winners.slice().sort((a, b) => ((a - this.button - 1 + n) % n) - ((b - this.button - 1 + n) % n));
        const share = Math.floor(pot.amount / order.length);
        let extra = pot.amount - share * order.length;
        for (const i of order) {
          const amount = share + (extra > 0 ? 1 : 0);
          if (extra > 0) extra--;
          won[i] += amount;
        }
        return { ...pot, winners: order };
      });
      won.forEach((amount, i) => { this.players[i].stack += amount; });
      const mainWinners = pots.length ? pots[0].winners : live;
      this.result = { showdown, hands, pots, won, winners: mainWinners };
      this.street = "done";
      this.toAct = -1;
      this.pending = "";
    }
  }

  // ---------------------------------------------------------------- Opponents

  // tight: how much equity it wants before calling. aggro: how often it raises good hands.
  // bluff: how often it raises poor ones. slow: how often it just calls a monster. think: ms per move.
  const STYLES = {
    dealer:   { tight: 1.00, aggro: 0.45, bluff: 0.07, slow: 0.15, think: 750 },
    astrella: { tight: 1.25, aggro: 0.50, bluff: 0.03, slow: 0.15, think: 1000 },
    renji:    { tight: 0.95, aggro: 0.65, bluff: 0.10, slow: 0.10, think: 700 },
    kuro:     { tight: 1.05, aggro: 0.35, bluff: 0.07, slow: 0.70, think: 1200 },
    ignis:    { tight: 0.75, aggro: 0.80, bluff: 0.28, slow: 0.03, think: 600 },
    sakura:   { tight: 1.00, aggro: 0.55, bluff: 0.12, slow: 0.20, think: 750 },
    volt:     { tight: 0.85, aggro: 0.60, bluff: 0.15, slow: 0.08, think: 320 },
    chrono:   { tight: 1.00, aggro: 0.50, bluff: 0.09, slow: 0.25, think: 800 },
  };

  // Share of pots this hand would win against `opponents` random hands, by dealing out the rest at random.
  function equity(hole, board, opponents, trials = 220, rng) {
    const used = new Set([...hole, ...board].map((c) => c.s + c.r));
    const rest = newDeck(1).filter((c) => !used.has(c.s + c.r));
    let score = 0;
    for (let t = 0; t < trials; t++) {
      const need = opponents * 2 + 5 - board.length;
      for (let k = 0; k < need; k++) {
        const j = k + (rng ? Math.floor(rng() * (rest.length - k)) : Math.floor(Math.random() * (rest.length - k)));
        [rest[k], rest[j]] = [rest[j], rest[k]];
      }
      let at = 0;
      const full = board.slice();
      while (full.length < 5) full.push(rest[at++]);
      const mine = evaluate([...hole, ...full]).value;
      let best = 0;
      for (let o = 0; o < opponents; o++) best = Math.max(best, evaluate([rest[at++], rest[at++], ...full]).value);
      score += mine > best ? 1 : mine === best ? 0.5 : 0;
    }
    return score / trials;
  }

  // The opponent sees only its own cards, the board and the betting.
  function decide(game, style, rng = Math.random, trials) {
    const o = game.options();
    if (!o) return null;
    const p = game.players[game.toAct];
    const foes = game.live().length - 1;
    const eq = equity(p.hole, game.board, foes, trials, rng);
    const fair = 1 / (foes + 1);
    const strength = eq / fair; // 1 = average hand for this many players
    const pot = game.pot();
    const odds = o.owe ? o.call / (pot + o.call) : 0;
    const sizeTo = (fraction) => {
      const to = Math.round(game.currentBet + Math.max(game.minRaise, (pot + o.call) * fraction));
      return Math.max(o.minTo, Math.min(o.maxTo, to));
    };
    const raise = (fraction) => {
      const to = sizeTo(fraction);
      return to >= o.maxTo * 0.85 ? { type: "allin" } : { type: "raise", to };
    };
    const monster = eq > 0.82;
    const strong = strength > 1.45 && eq > 0.4;
    if (monster && rng() < style.slow && game.street !== "river") return { type: o.canCheck ? "check" : "call" };
    if (o.canRaise && (monster || strong) && rng() < style.aggro) return raise(monster ? 0.9 : 0.55);
    if (o.canRaise && o.owe <= pot * 0.5 && rng() < style.bluff) return raise(0.7);
    if (o.canCheck) return { type: "check" };
    const wanted = odds * style.tight + (o.call > p.stack * 0.5 ? 0.12 * style.tight : 0);
    if (eq >= wanted && (strength > 0.65 * style.tight || o.call <= game.bb)) return { type: "call" };
    if (rng() < style.bluff * 0.4) return { type: "call" };
    return { type: "fold" };
  }

  const api = { SUITS, RANKS, rankName, newDeck, shuffle, handValue, isNatural, Blackjack, evaluate, describe, HAND_NAMES, buildPots, Holdem, STYLES, equity, decide };
  root.BeaconCardRules = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
