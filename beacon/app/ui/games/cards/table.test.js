const test = require("node:test");
const assert = require("node:assert");
const R = require("./rules.js");
const { Table, MAX_SEATS } = require("./table.js");

const seeded = (n) => () => { n = (n * 1103515245 + 12345) % 2147483648; return n / 2147483648; };
const fast = (game) => (game.options().canCheck ? { type: "check" } : { type: "call" });
const poker = (size = 4, extra = {}) => new Table({ mode: "poker", size, rival: "ignis", rng: seeded(7), decide: fast, ...extra });
const join = (t, user, chips = 1000, sit = 1) => t.join(user, { name: user, char: "volt", chips, sit });
const chips = (t) => t.seats.reduce((n, s, i) => n + (t.game ? t.game.players[i].stack : s.stack), 0) + (t.game && t.game.street !== "done" ? t.game.pot() : 0);

// Runs the clock, with every person checking or calling, until the hand is over.
function finishHand(t, clock = { now: 0 }) {
  for (let k = 0; k < 600 && t.game.street !== "done"; k++) {
    clock.now += 700;
    t.tick(clock.now);
    const g = t.game;
    const s = g.toAct >= 0 && !g.pending ? t.seats[g.toAct] : null;
    if (s?.user) t.request(s.user, { type: "move", move: g.options().canCheck ? "check" : "call" }, clock.now);
  }
  assert.equal(t.game.street, "done");
}

test("poker: fighters fill the empty seats and a second person takes one over at the next hand", () => {
  const t = poker(4);
  join(t, "ann");
  t.tick(0);
  assert.equal(t.seats.length, 4);
  assert.equal(t.seats.filter((s) => !s.user).length, 3);
  assert.equal(t.seats[2].char, "ignis");
  join(t, "bob");
  assert.equal(t.seatOf("bob"), -1, "mid-hand joiners wait");
  finishHand(t);
  assert.ok(t.request("ann", { type: "next" }, 1e6));
  assert.ok(t.seatOf("bob") >= 0);
  assert.equal(t.seats.filter((s) => !s.user).length, 2);
  assert.equal(new Set(t.seats.map((s) => s.char)).size >= 3, true);
});

test("poker: a full table of people leaves the fifth waiting", () => {
  const t = poker(2);
  join(t, "a");
  t.tick(0);
  for (const u of ["b", "c", "d", "e"]) join(t, u);
  finishHand(t);
  t.request("a", { type: "next" }, 1e6);
  assert.equal(t.seats.length, MAX_SEATS);
  assert.equal(t.humans().length, 4);
  assert.equal(t.waiting.length, 1);
});

test("poker: hole cards stay private until a showdown, and ids say nothing", () => {
  const t = poker(2);
  join(t, "ann");
  t.tick(0);
  join(t, "bob");
  finishHand(t);
  t.request("ann", { type: "next" }, 1e6);
  const v = t.view();
  for (const p of v.game.players) for (const c of p.hole) { assert.equal(c.r, undefined); assert.match(c.id, /^h\d+k\d+$/); }
  assert.equal(v.game.deck, undefined);
  assert.equal(Object.keys(t.secrets("bob")).length, 2);
  assert.deepEqual(t.secrets("stranger"), {});
  finishHand(t, { now: 2e6 });
  assert.ok(t.view().game.players.every((p) => p.hole.every((c) => c.r)));
});

test("poker: leaving mid-hand folds that seat and a fighter takes it", () => {
  const t = poker(2);
  join(t, "ann");
  t.tick(0);
  join(t, "bob");
  finishHand(t);
  t.request("ann", { type: "next" }, 1e6);
  const i = t.seatOf("bob");
  t.leave("bob");
  assert.ok(t.game.players[i].folded);
  assert.equal(t.game.street, "done");
  assert.ok(t.startHand());
  assert.equal(t.humans().length, 1);
  assert.equal(t.seats.length, 2);
});

test("poker: a new host calls off the hand and returns the bets", () => {
  const t = poker(4);
  join(t, "ann");
  t.tick(0);
  join(t, "bob");
  finishHand(t);
  t.request("ann", { type: "next" }, 1e6);
  const total = chips(t);
  const n = Table.restore(JSON.parse(JSON.stringify(t.view())), { rng: seeded(3), decide: fast });
  assert.equal(n.game, null);
  assert.equal(n.seats.reduce((a, s) => a + s.stack, 0), total);
  n.leave("ann");
  n.tick(0);
  assert.equal(n.humans().length, 1);
  assert.equal(chips(n), n.seats.reduce((a, s) => a + n.game.players[n.seats.indexOf(s)].stack, 0) + n.game.pot());
});

test("poker: buying back in after going broke deals a new hand", () => {
  const t = poker(2);
  join(t, "ann", 5);
  t.tick(0);
  const clock = { now: 0 };
  finishHand(t, clock);
  t.game.players[t.seatOf("ann")].stack = 0;
  join(t, "ann", 500, 2);
  t.tick(clock.now += 100);
  t.tick(clock.now += 2000);
  assert.equal(t.hand, 2);
  assert.equal(t.seats[t.seatOf("ann")].sit, 2);
});

const bj = (extra = {}) => new Table({ mode: "blackjack", size: 4, rival: "kuro", rng: seeded(11), ...extra });

function finishRound(t, clock = { now: 0 }) {
  for (let k = 0; k < 300 && t.phase !== "done"; k++) {
    clock.now += 1000;
    t.tick(clock.now);
    const s = t.phase === "player" ? t.seats[t.turnSeat] : null;
    if (s?.user) t.request(s.user, { type: "move", move: "stand" }, clock.now);
  }
  assert.equal(t.phase, "done");
}

test("blackjack: waits for everyone's bet, fighters bet for the empty seats, and chips add up", () => {
  const t = bj();
  join(t, "ann", 1000);
  join(t, "bob", 500);
  assert.equal(t.seats.length, 4);
  assert.equal(t.humans().length, 2);
  assert.ok(t.request("ann", { type: "bet", amount: 20, chips: 1000 }, 0));
  t.tick(100);
  assert.equal(t.phase, "betting");
  assert.ok(t.request("bob", { type: "bet", amount: 30, chips: 500 }, 200));
  t.tick(300);
  assert.notEqual(t.phase, "betting");
  assert.ok(t.seats.every((s) => s.engine));
  const v = t.view();
  if (!v.holeShown) assert.equal(v.dealer[1].r, undefined);
  finishRound(t);
  for (const [u, start] of [["ann", 1000], ["bob", 500]]) {
    const s = t.seats[t.seatOf(u)];
    const staked = s.engine.hands.reduce((n, h) => n + h.bet, 0);
    const paid = s.engine.hands.reduce((n, h) => n + h.payout, 0);
    assert.equal(s.chips, start - staked + paid);
  }
});

test("blackjack: only the seat whose turn it is may move, and a leaver's turn is passed", () => {
  const t = bj({ size: 1, rng: seeded(5) });
  join(t, "ann", 100);
  join(t, "bob", 100);
  assert.equal(t.seats.length, 2);
  t.request("ann", { type: "bet", amount: 10, chips: 100 }, 0);
  t.request("bob", { type: "bet", amount: 10, chips: 100 }, 0);
  t.tick(1);
  assert.equal(t.phase, "player");
  const first = t.turnSeat;
  const other = t.seats[1 - first].user;
  assert.equal(t.request(other, { type: "move", move: "stand" }, 2), false);
  t.leave(t.seats[first].user);
  assert.notEqual(t.turnSeat, first);
  finishRound(t);
});

test("blackjack: a new host returns the bets of a round in progress", () => {
  const t = bj({ size: 1, rng: seeded(5) });
  join(t, "ann", 100);
  join(t, "bob", 100);
  t.request("ann", { type: "bet", amount: 10, chips: 100 }, 0);
  t.request("bob", { type: "bet", amount: 40, chips: 100 }, 0);
  t.tick(1);
  assert.equal(t.phase, "player");
  const n = Table.restore(JSON.parse(JSON.stringify(t.view())));
  assert.equal(n.phase, "betting");
  assert.equal(n.aborted, t.round);
  assert.deepEqual(n.seats.map((s) => s.chips), [100, 100]);
});

test("blackjack: many rounds with fighters never get stuck", () => {
  const t = bj({ rng: seeded(99) });
  join(t, "ann", 100000);
  const clock = { now: 0 };
  for (let k = 0; k < 150; k++) {
    const s = t.seats[t.seatOf("ann")];
    assert.ok(t.request("ann", { type: "bet", amount: 5, chips: s.chips }, clock.now));
    t.tick(++clock.now);
    if (t.phase !== "done") finishRound(t, clock);
  }
  assert.equal(t.round, 150);
});
