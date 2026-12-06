// Run: node --test beacon/app/ui/chat/layouts.test.js
const test = require("node:test");
const assert = require("node:assert");
const L = require("./layouts.js");

function assertInside(r, n) {
  assert.ok(Number.isInteger(r.x) && Number.isInteger(r.y) && Number.isInteger(r.w) && Number.isInteger(r.h), "rect must use integers");
  assert.ok(r.w >= 1 && r.h >= 1, "rect must be at least 1x1");
  assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= n && r.y + r.h <= n, `rect ${JSON.stringify(r)} out of ${n}x${n}`);
}

function assertNoOverlap(rects) {
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      assert.strictEqual(L.rectsOverlap(rects[i], rects[j]), false, `overlap between ${JSON.stringify(rects[i])} and ${JSON.stringify(rects[j])}`);
    }
  }
}

test("all ready-made layouts use 30x30 grid with valid non-overlapping areas", () => {
  assert.strictEqual(L.EDITOR_N, 30);
  assert.ok(L.EXAMPLES.length >= 8);
  for (const ex of L.EXAMPLES) {
    assert.strictEqual(ex.n, 30, `${ex.id} should use n=30`);
    assert.ok(Array.isArray(ex.areas) && ex.areas.length > 0, `${ex.id} must have areas`);
    for (const a of ex.areas) {
      assertInside(a, 30);
      assert.ok(L.AREA_KINDS.includes(a.kind), `invalid kind ${a.kind}`);
      assert.ok(L.AREA_FLOWS.includes(a.flow), `invalid flow ${a.flow}`);
    }
    assertNoOverlap(ex.areas);
  }
});

test("subdivideArea splits row, col, single, and grid cleanly without gaps or overlap", () => {
  const area = { x: 0, y: 0, w: 30, h: 10 };

  const single = L.subdivideArea(area, 3, "single");
  assert.deepStrictEqual(single, [{ x: 0, y: 0, w: 30, h: 10 }]);

  const row = L.subdivideArea(area, 3, "row");
  assert.deepStrictEqual(row, [
    { x: 0, y: 0, w: 10, h: 10 },
    { x: 10, y: 0, w: 10, h: 10 },
    { x: 20, y: 0, w: 10, h: 10 },
  ]);

  const col = L.subdivideArea({ x: 20, y: 0, w: 10, h: 30 }, 3, "col");
  assert.deepStrictEqual(col, [
    { x: 20, y: 0, w: 10, h: 10 },
    { x: 20, y: 10, w: 10, h: 10 },
    { x: 20, y: 20, w: 10, h: 10 },
  ]);

  const grid4 = L.subdivideArea({ x: 0, y: 0, w: 20, h: 20 }, 4, "grid");
  assert.strictEqual(grid4.length, 4);
  for (const r of grid4) assertInside(r, 20);
  assertNoOverlap(grid4);
  const totalArea = grid4.reduce((s, r) => s + r.w * r.h, 0);
  assert.strictEqual(totalArea, 400);
});

test("subdivideArea handles empty count and more cards than cells safely", () => {
  assert.deepStrictEqual(L.subdivideArea({ x: 0, y: 0, w: 10, h: 10 }, 0, "grid"), []);
  const cramped = L.subdivideArea({ x: 0, y: 0, w: 2, h: 2 }, 10, "row");
  assert.strictEqual(cramped.length, 2);
  assertNoOverlap(cramped);
});

test("resolveDynamicLayout assigns active speaker, streams, and people dynamically", () => {
  const presenter = L.EXAMPLES.find((e) => e.id === "ex:presenter");
  const placed = L.resolveDynamicLayout(presenter, {
    people: ["p:alice", "p:bob", "p:carol", "p:dave"],
    streams: ["s:alice", "s:bob"],
    speakerKey: "p:carol",
    gridN: 30,
  });

  // Carol is the active speaker -> gets the 18x18 speaker area at (0,0)
  assert.deepStrictEqual(placed["p:carol"], { x: 0, y: 0, w: 18, h: 18 });
  // Two streams share the 12x18 stream area at x=18..30, y=0..18
  assert.ok(placed["s:alice"] && placed["s:bob"]);
  assert.ok(placed["s:alice"].x >= 18 && placed["s:bob"].x >= 18);
  // Remaining 3 people (alice, bob, dave) share the 30x12 bottom row (10 wide each)
  assert.deepStrictEqual(placed["p:alice"], { x: 0, y: 18, w: 10, h: 12 });
  assert.deepStrictEqual(placed["p:bob"], { x: 10, y: 18, w: 10, h: 12 });
  assert.deepStrictEqual(placed["p:dave"], { x: 20, y: 18, w: 10, h: 12 });
  assertNoOverlap(Object.values(placed));
});

test("resolveDynamicLayout scales 30x30 layouts cleanly to 10x10 and 50x50", () => {
  const focus = L.EXAMPLES.find((e) => e.id === "ex:focus");
  for (const gridN of [10, 15, 20, 30, 50]) {
    const placed = L.resolveDynamicLayout(focus, {
      people: ["p:a", "p:b", "p:c"],
      streams: ["s:a"],
      speakerKey: "p:a",
      gridN,
    });
    const rects = Object.values(placed);
    assert.strictEqual(rects.length, 4);
    for (const r of rects) assertInside(r, gridN);
    assertNoOverlap(rects);
  }
});

test("resolveDynamicLayout routes unmatched cards to 'any' area", () => {
  const even = L.EXAMPLES.find((e) => e.id === "ex:even");
  const placed = L.resolveDynamicLayout(even, {
    people: ["p:a", "p:b"],
    streams: ["s:a"],
    speakerKey: "p:a",
    gridN: 30,
  });
  const rects = Object.values(placed);
  assert.strictEqual(rects.length, 3);
  for (const r of rects) assertInside(r, 30);
  assertNoOverlap(rects);
});

test("normalizeLayout accepts both legacy snapshot and dynamic area layouts", () => {
  const dyn = L.normalizeLayout({ name: "Custom", n: 30, areas: [{ x: 0, y: 0, w: 15, h: 30, kind: "streams", flow: "grid" }] });
  assert.ok(dyn && Array.isArray(dyn.areas) && dyn.areas.length === 1);

  const legacy = L.normalizeLayout({ name: "Old", n: 10, people: [{ x: 0, y: 0, w: 5, h: 5 }], streams: [] });
  assert.ok(legacy && Array.isArray(legacy.people) && Array.isArray(legacy.streams));

  assert.strictEqual(L.normalizeLayout({ name: "" }), null);
  assert.strictEqual(L.normalizeLayout(null), null);
});

test("tiled (Discord-style) flow keeps single card compact and centers partial rows", () => {
  const full = { x: 0, y: 0, w: 30, h: 30 };

  const one = L.subdivideArea(full, 1, "tiled");
  assert.strictEqual(one.length, 1);
  assertInside(one[0], 30);
  assert.ok(one[0].w < 30 && one[0].h < 30, "single tiled card should not fill whole area");
  assert.ok(one[0].x > 0 && one[0].y > 0, "single tiled card should be centered");

  const three = L.subdivideArea(full, 3, "tiled");
  assert.strictEqual(three.length, 3);
  for (const r of three) assertInside(r, 30);
  assertNoOverlap(three);
  // Uniform tile widths, with the 3rd card centered on the bottom row
  assert.strictEqual(three[0].w, three[1].w);
  assert.strictEqual(three[1].w, three[2].w);
  assert.ok(three[2].x > three[0].x && three[2].x < three[1].x, "3rd card should be horizontally centered");

  // Also works cleanly on narrow sidebar and wide bottom strip
  const sidebar = L.subdivideArea({ x: 21, y: 0, w: 9, h: 30 }, 1, "tiled");
  assert.strictEqual(sidebar.length, 1);
  assert.strictEqual(sidebar[0].w, 9);
  assert.ok(sidebar[0].h < 30 && sidebar[0].y > 0);
});
