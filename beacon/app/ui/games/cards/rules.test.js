// Run: node --test beacon/app/ui/games/cards/rules.test.js
const test = require("node:test");
const assert = require("node:assert");
const R = require("./rules.js");

const card = (t) => ({ r: { T: 10, J: 11, Q: 12, K: 13, A: 14 }[t[0]] || Number(t[0]), s: t[1], id: t });
const cards = (s) => s.split(" ").map(card);

// A Blackjack game whose shoe deals the given cards in order: player, dealer, player, dealer, then draws.
function table(order, chips = 1000) {
  const bank = { chips };
  const g = new R.Blackjack(bank);
  const filler = Array.from({ length: 100 }, (_, i) => ({ ...card("2S"), id: "f" + i }));
  g.shoe = [...filler, ...cards(order).reverse()];
  return { g, bank };
}
const finish = (g) => { while (g.dealerStep()); };

test("soft and hard totals", () => {
  assert.deepStrictEqual(R.handValue(cards("AS 6H")), { total: 17, soft: true });
  assert.deepStrictEqual(R.handValue(cards("AS 6H TD")), { total: 17, soft: false });
  assert.deepStrictEqual(R.handValue(cards("AS AH")), { total: 12, soft: true });
  assert.deepStrictEqual(R.handValue(cards("AS AH 9D")), { total: 21, soft: true });
  assert.deepStrictEqual(R.handValue(cards("KS QH 2D")), { total: 22, soft: false });
});

test("blackjack pays 3:2", () => {
  const { g, bank } = table("AS 9H KD 7C");
  g.deal(100);
  assert.strictEqual(g.phase, "done");
  assert.strictEqual(g.hands[0].result, "blackjack");
  assert.strictEqual(bank.chips, 1150);
});

test("3:2 on an odd bet keeps the half chip", () => {
  const { g, bank } = table("AS 9H KD 7C");
  g.deal(5);
  assert.strictEqual(bank.chips, 1007.5);
});

test("both blackjack is a push, dealer blackjack beats 20", () => {
  let t = table("AS AH KD KC");
  t.g.deal(100);
  assert.strictEqual(t.g.hands[0].result, "push");
  assert.strictEqual(t.bank.chips, 1000);
  t = table("TS AH KD KC");
  t.g.deal(100);
  assert.strictEqual(t.g.hands[0].result, "lose");
  assert.strictEqual(t.bank.chips, 900);
});

test("dealer stands on soft 17", () => {
  const { g } = table("TS AH 8D 6C 5S");
  g.deal(10); g.stand(); finish(g);
  assert.strictEqual(g.dealer.length, 2);
  assert.strictEqual(g.hands[0].result, "win");
});

test("dealer hits 16", () => {
  const { g, bank } = table("TS TH 8D 6C 5S");
  g.deal(10); g.stand(); finish(g);
  assert.strictEqual(R.handValue(g.dealer).total, 21);
  assert.strictEqual(g.hands[0].result, "lose");
  assert.strictEqual(bank.chips, 990);
});

test("bust loses and the dealer does not draw", () => {
  const { g, bank } = table("TS TH 6D 6C KS");
  g.deal(10); g.hit(); finish(g);
  assert.strictEqual(g.hands[0].result, "bust");
  assert.strictEqual(g.dealer.length, 2);
  assert.strictEqual(bank.chips, 990);
});

test("double down takes one card and pays on the doubled bet", () => {
  const { g, bank } = table("5S TH 6D 7C TS");
  g.deal(100);
  assert.ok(g.double());
  finish(g);
  assert.strictEqual(g.hands[0].cards.length, 3);
  assert.strictEqual(g.hands[0].result, "win");
  assert.strictEqual(bank.chips, 1200);
});

test("push returns the bet", () => {
  const { g, bank } = table("TS TH 8D 8C");
  g.deal(100); g.stand(); finish(g);
  assert.strictEqual(g.hands[0].result, "push");
  assert.strictEqual(bank.chips, 1000);
});

test("split makes two hands and 21 after a split pays 1:1", () => {
  const { g, bank } = table("AS TH AD 7C KS 5H");
  g.deal(100);
  assert.ok(g.split());
  assert.strictEqual(g.phase, "dealer"); // split aces get one card each
  finish(g);
  assert.deepStrictEqual(g.hands.map((h) => h.result), ["win", "lose"]);
  assert.strictEqual(bank.chips, 1000);
});

test("only equal ranks split, and only with the chips for it", () => {
  let t = table("KS TH QD 7C");
  t.g.deal(10);
  assert.ok(!t.g.canSplit());
  t = table("8S TH 8D 7C", 15);
  t.g.deal(10);
  assert.ok(!t.g.canSplit());
  assert.ok(!t.g.canDouble());
});

test("cannot bet more than the bankroll", () => {
  const { g } = table("TS TH 8D 8C", 50);
  assert.ok(!g.deal(51));
  assert.ok(!g.deal(0));
});

test("hand categories from seven cards", () => {
  const cases = {
    "Royal Flush": "AS KS QS JS TS 2H 3D",
    "Straight Flush": "9H 8H 7H 6H 5H AS AD",
    "Four of a Kind": "9H 9S 9D 9C 5H AS AD",
    "Full House": "9H 9S 9D 5C 5H AS KD",
    "Flush": "AH 9H 7H 4H 2H KS KD",
    "Straight": "9H 8S 7D 6C 5H AS AD",
    "Three of a Kind": "9H 9S 9D 6C 2H AS KD",
    "Two Pair": "9H 9S 6D 6C 2H AS KD",
    "Pair": "9H 9S 7D 6C 2H AS KD",
    "High Card": "9H JS 7D 5C 2H AS KD",
  };
  for (const [name, hand] of Object.entries(cases)) assert.strictEqual(R.evaluate(cards(hand)).name, name, hand);
});

const beats = (a, b) => R.evaluate(cards(a)).value > R.evaluate(cards(b)).value;
const ties = (a, b) => R.evaluate(cards(a)).value === R.evaluate(cards(b)).value;

test("the wheel is the lowest straight, and no wrap-around straight", () => {
  assert.strictEqual(R.evaluate(cards("AS 2H 3D 4C 5S 9H JD")).name, "Straight");
  assert.ok(beats("2H 3D 4C 5S 6H 9H JD", "AS 2H 3D 4C 5S 9H JD"));
  assert.strictEqual(R.evaluate(cards("QS KH AD 2C 3S 8H 9D")).name, "High Card");
});

test("tie-breakers", () => {
  assert.ok(beats("AS AH KD 7C 4S 3H 2D", "AD AC QD 7H 4H 3S 2S"), "pair kicker");
  assert.ok(beats("KS KH 3D 3C AS 7H 2D", "QS QH JD JC AH 7D 2C"), "higher top pair");
  assert.ok(beats("KS KH 4D 4C 2S", "KD KC 3D 3C AS"), "second pair before kicker");
  assert.ok(beats("9S 9H 9D 2C 2S", "8S 8H 8D AC AS"), "full house by trips");
  assert.ok(beats("AH 9H 7H 4H 3H", "AS 9S 7S 4S 2S"), "flush last card");
  assert.ok(beats("5S 5H 5D 5C AS", "5S 5H 5D 5C KS"), "quads kicker");
  assert.ok(ties("AS KH QD JC 9S 3H 2D", "AD KC QH JS 9H 4S 2C"), "only five cards count");
  assert.ok(ties("2S 3H TS JS QS KS AS", "4D 5C TS JS QS KS AS"), "board plays");
});

test("winning five cards are returned", () => {
  const h = R.evaluate(cards("AS AH AD KC KS 2H 3D"));
  assert.deepStrictEqual(h.cards.map((c) => c.id).sort(), ["AD", "AH", "AS", "KC", "KS"]);
});

test("side pots", () => {
  const p = (total, folded = false) => ({ total, folded });
  assert.deepStrictEqual(R.buildPots([p(100), p(300), p(300)]), [
    { amount: 300, eligible: [0, 1, 2] }, { amount: 400, eligible: [1, 2] },
  ]);
  assert.deepStrictEqual(R.buildPots([p(100), p(50, true), p(100)]), [{ amount: 250, eligible: [0, 2] }]);
});

// Deck for Holdem: deal order is two rounds starting left of the button, then burn+3, burn+1, burn+1.
const stacked = (s) => cards(s).reverse();

test("all-in with side pots pays each pot to its best eligible hand", () => {
  const g = new R.Holdem([{ id: "a", stack: 100 }, { id: "b", stack: 500 }, { id: "c", stack: 500 }]);
  // button = 0, so cards go 1,2,0,1,2,0
  assert.ok(g.startHand(stacked("KS QS AS KH QH AH 2C 7D 8C 3S 4C 5D 6H 9C")));
  assert.strictEqual(g.toAct, 0);
  assert.ok(g.act("allin"));
  assert.ok(g.act("allin"));
  assert.ok(g.act("call"));
  while (g.pending) g.advance();
  assert.strictEqual(g.street, "done");
  assert.deepStrictEqual(g.result.won, [300, 800, 0]);
  assert.deepStrictEqual(g.players.map((p) => p.stack), [300, 800, 0]);
});

test("heads-up: button posts the small blind and acts first before the flop, last after", () => {
  const g = new R.Holdem([{ id: "a", stack: 500 }, { id: "b", stack: 500 }]);
  g.startHand();
  assert.strictEqual(g.sbSeat, g.button);
  assert.strictEqual(g.toAct, g.button);
  g.act("call");
  assert.strictEqual(g.toAct, g.bbSeat); // big blind has the option
  g.act("check");
  assert.strictEqual(g.pending, "deal");
  g.advance();
  assert.strictEqual(g.board.length, 3);
  assert.strictEqual(g.toAct, g.bbSeat);
});

test("folding to one player wins the pot without a showdown", () => {
  const g = new R.Holdem([{ id: "a", stack: 500 }, { id: "b", stack: 500 }, { id: "c", stack: 500 }]);
  g.startHand();
  g.act("raise", 40); g.act("fold"); g.act("fold");
  assert.strictEqual(g.street, "done");
  assert.strictEqual(g.result.showdown, false);
  assert.strictEqual(g.players[0].stack, 515);
});

test("minimum raise, and a short all-in does not reopen the betting", () => {
  const g = new R.Holdem([{ id: "a", stack: 500 }, { id: "b", stack: 500 }, { id: "c", stack: 70 }]);
  g.startHand(); // button 0, sb 1, bb 2
  assert.ok(!g.act("raise", 15));
  assert.ok(g.act("raise", 50));  // seat 0
  assert.ok(g.act("call"));       // seat 1
  assert.ok(g.act("allin"));      // seat 2 to 70: only 20 more, under the minimum raise of 40
  assert.strictEqual(g.toAct, 0);
  assert.strictEqual(g.options().canRaise, false);
  assert.ok(g.act("call"));
  assert.ok(g.act("call"));
  assert.strictEqual(g.pending, "deal");
});

test("random games keep every chip", () => {
  let seed = 7;
  const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let n = 0; n < 40; n++) {
    const g = new R.Holdem([0, 1, 2, 3].map((i) => ({ id: "p" + i, stack: 50 + Math.floor(rng() * 400) })), { rng });
    const total = g.players.reduce((s, p) => s + p.stack, 0);
    let hands = 0;
    while (hands++ < 30 && g.startHand()) {
      let steps = 0;
      while (g.street !== "done") {
        assert.ok(++steps < 200, "hand never ended");
        if (g.pending) { g.advance(); continue; }
        const move = R.decide(g, R.STYLES.ignis, rng, 12);
        assert.ok(g.act(move.type, move.to), `illegal move ${JSON.stringify(move)}`);
      }
      assert.strictEqual(g.players.reduce((s, p) => s + p.stack, 0), total);
    }
  }
});

test("hand aid names the current hand and picks out the cards that make it", () => {
  const cards = (...list) => list.map((t) => ({ r: Number(t.slice(0, -1)), s: t.slice(-1) }));
  const read = (hole, board = []) => {
    const d = R.describe(cards(...hole), cards(...board));
    return [d.name, d.cards.map((c) => c.r + c.s).sort().join(" ")];
  };
  assert.deepStrictEqual(read(["14S", "7D"]), ["High Card, Ace", "14S"]);
  assert.deepStrictEqual(read(["6S", "6D"]), ["Pair of Sixes", "6D 6S"]);
  assert.deepStrictEqual(read(["13S", "7D"], ["13H", "2C", "9D"]), ["Pair of Kings", "13H 13S"]);
  assert.deepStrictEqual(read(["13S", "4D"], ["13H", "4C", "9D", "2S"]), ["Two Pair, Kings and Fours", "13H 13S 4C 4D"]);
  assert.deepStrictEqual(read(["7S", "7D"], ["7H", "2C", "9D"]), ["Three of a Kind, Sevens", "7D 7H 7S"]);
  assert.strictEqual(read(["14S", "2D"], ["3H", "4C", "5D"])[0], "Straight, Five high");
  assert.strictEqual(read(["14S", "13D"], ["12H", "11C", "10D"])[0], "Straight, Ace high");
  assert.strictEqual(read(["14S", "2S"], ["9S", "7S", "5S", "5D"])[0], "Flush, Ace high");
  assert.strictEqual(read(["13S", "13D"], ["13H", "4C", "4D"])[0], "Full House, Kings over Fours");
  assert.strictEqual(read(["14S", "13S"], ["12S", "11S", "10S"])[0], "Royal Flush");
});

test("blackjack wholePayout floors 3:2 natural on an odd bet for Beacons mode", () => {
  const bank = { chips: 100 };
  const g = new R.Blackjack(bank, { wholePayout: true });
  const deck = [
    { r: 14, s: "S", id: "1" }, { r: 9, s: "H", id: "2" },
    { r: 13, s: "D", id: "3" }, { r: 8, s: "C", id: "4" },
  ];
  g.draw = () => deck.shift();
  assert.ok(g.deal(5));
  assert.strictEqual(g.phase, "done");
  assert.strictEqual(g.hands[0].result, "blackjack");
  assert.strictEqual(g.hands[0].payout, 12);
  assert.strictEqual(bank.chips, 107);
});
