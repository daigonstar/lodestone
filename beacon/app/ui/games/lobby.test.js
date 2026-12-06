const test = require("node:test");
const assert = require("node:assert/strict");
const { Lobby } = require("./lobby.js");

test("host joins as player by default and can start solo", () => {
  const l = new Lobby("alice");
  assert.deepEqual(l.players(), ["alice"]);
  assert.deepEqual(l.spectators(), []);
  assert.equal(l.roleOf("alice"), "player");
  assert.equal(l.canStart(), true);
});

test("non-host players must ready up before host can start", () => {
  const l = new Lobby("alice");
  l.join("bob", { role: "player", charId: "sakura" });
  assert.deepEqual(l.players(), ["alice", "bob"]);
  assert.equal(l.canStart(), false);
  assert.deepEqual(l.readySummary(), { ready: 1, total: 2 });

  l.setReady("bob", true);
  assert.equal(l.canStart(), true);
  assert.deepEqual(l.readySummary(), { ready: 2, total: 2 });
});

test("spectators are listed separately and do not block ready check", () => {
  const l = new Lobby("alice");
  l.join("bob", { role: "player" });
  l.join("cara", { role: "spectator" });
  assert.deepEqual(l.players(), ["alice", "bob"]);
  assert.deepEqual(l.spectators(), ["cara"]);
  assert.equal(l.isSpectator("cara"), true);
  assert.equal(l.canStart(), false);

  l.setReady("bob", true);
  assert.equal(l.canStart(), true);
  assert.deepEqual(l.readySummary(), { ready: 2, total: 2 });
});

test("switching between player and spectator updates ready state", () => {
  const l = new Lobby("alice");
  l.join("bob", { role: "player" });
  l.setReady("bob", true);
  assert.equal(l.canStart(), true);

  l.setRole("bob", "spectator");
  assert.equal(l.isSpectator("bob"), true);
  assert.deepEqual(l.players(), ["alice"]);
  assert.deepEqual(l.spectators(), ["bob"]);
  assert.equal(l.canStart(), true);

  l.setRole("bob", "player");
  assert.equal(l.isSpectator("bob"), false);
  assert.equal(l.isReady("bob"), false);
  assert.equal(l.canStart(), false);
});

test("host can choose to spectate when another player is present", () => {
  const l = new Lobby("alice");
  l.setRole("alice", "spectator");
  assert.equal(l.isSpectator("alice"), true);
  // Cannot start with zero players
  assert.equal(l.canStart(), false);

  l.join("bob", { role: "player" });
  assert.equal(l.canStart(), false);
  l.setReady("bob", true);
  assert.equal(l.canStart(), true);
  assert.deepEqual(l.readySummary(), { ready: 1, total: 1 });
});

test("snapshot and applySync synchronise full lobby state cleanly", () => {
  const host = new Lobby("alice");
  host.join("bob", { role: "player", charId: "kuro" });
  host.setReady("bob", true);
  host.join("cara", { role: "spectator", charId: "volt" });

  const guest = new Lobby("alice");
  guest.applySync(host.snapshot());
  assert.deepEqual(guest.players(), ["alice", "bob"]);
  assert.deepEqual(guest.spectators(), ["cara"]);
  assert.equal(guest.isReady("bob"), true);
  assert.equal(guest.isSpectator("cara"), true);
  assert.equal(guest.metaOf("bob").charId, "kuro");
});

test("leave and prune remove departed users", () => {
  const l = new Lobby("alice");
  l.join("bob", { role: "player" });
  l.join("cara", { role: "spectator" });
  l.leave("bob");
  assert.deepEqual(l.players(), ["alice"]);
  assert.equal(l.prune(new Set(["alice"])), true);
  assert.deepEqual(l.spectators(), []);
  assert.equal(l.prune(new Set(["alice"])), false);
});
