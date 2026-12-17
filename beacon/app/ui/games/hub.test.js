const test = require("node:test");
const assert = require("node:assert");
const { Model } = require("./hub.js");

test("host is always a member; join and leave", () => {
  const m = new Model("ann");
  assert.deepStrictEqual(m.users(), ["ann"]);
  assert.ok(m.join("bob"));
  assert.ok(!m.join("bob"));
  assert.deepStrictEqual(m.users(), ["ann", "bob"]);
  assert.ok(!m.leave("ann"));
  assert.ok(m.leave("bob"));
});

test("prune drops people who left the call but keeps the host", () => {
  const m = new Model("ann");
  m.join("bob"); m.join("cy");
  assert.ok(m.prune(new Set(["cy"])));
  assert.deepStrictEqual(m.users(), ["ann", "cy"]);
});

test("successor is the alphabetically first member still present", () => {
  const m = new Model("ann");
  m.join("zed"); m.join("bob");
  assert.strictEqual(m.successor(new Set(["zed", "bob"])), "bob");
  assert.strictEqual(m.successor(new Set(["zed"])), "zed");
  assert.strictEqual(m.successor(new Set()), "");
});

test("game start/end and sync round trip", () => {
  const a = new Model("ann");
  a.join("bob");
  const g = a.startGame("cards");
  const b = new Model("");
  b.applySync(a.snapshot());
  assert.strictEqual(b.host, "ann");
  assert.deepStrictEqual(b.game, g);
  assert.ok(a.endGame());
  b.applySync(a.snapshot());
  assert.strictEqual(b.game, null);
});

test("sync ignores unknown games", () => {
  const m = new Model("ann");
  m.applySync({ host: "ann", members: ["ann"], game: { kind: "nope", nonce: "x" } });
  assert.strictEqual(m.game, null);
});

test("setHost moves the host and drops the old one", () => {
  const m = new Model("ann");
  m.join("bob");
  m.setHost("bob");
  assert.deepStrictEqual(m.users(), ["bob"]);
});

test("prune waits out the grace period before dropping someone", () => {
  const m = new Model("ann");
  m.join("bob");
  assert.ok(!m.prune(new Set(), 1000, 5000));
  assert.ok(!m.prune(new Set(), 3000, 5000));
  assert.ok(m.prune(new Set(), 6500, 5000));
  m.join("cy");
  assert.ok(!m.prune(new Set(), 7000, 5000));
  assert.ok(!m.prune(new Set(["cy"]), 9000, 5000)); // back in the call: the clock restarts
  assert.ok(!m.prune(new Set(), 9500, 5000));
  assert.deepStrictEqual(m.users(), ["ann", "cy"]);
});

test("voting: one vote each, toggles, clears on start, ignores when off", () => {
  const m = new Model("ann");
  m.join("bob"); m.join("cy");
  assert.ok(!m.vote("bob", "cards")); // voting is off
  m.setVoting(true);
  assert.ok(m.vote("bob", "cards")); assert.ok(m.vote("cy", "cards")); assert.ok(m.vote("ann", "bomber"));
  assert.deepStrictEqual(m.tally(), { cards: 2, bomber: 1 });
  assert.ok(m.vote("bob", "bomber"));
  assert.deepStrictEqual(m.voters("bomber"), ["ann", "bob"]);
  assert.ok(m.vote("bob", "bomber")); // same again: taken back
  assert.ok(!m.vote("bob", "nope"));
  assert.ok(!m.vote("zed", "cards")); // not in the lobby
  const b = new Model(""); b.applySync(m.snapshot());
  assert.deepStrictEqual(b.tally(), m.tally());
  m.leave("cy");
  assert.deepStrictEqual(m.tally(), { bomber: 1 });
  m.startGame("cards");
  assert.deepStrictEqual(m.tally(), {});
});
