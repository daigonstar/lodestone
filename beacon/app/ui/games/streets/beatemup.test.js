const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SRC = fs.readFileSync(path.join(__dirname, "beatemup.js"), "utf8");

function makeHarness({ failSrcs = new Set() } = {}) {
  const drawnImages = [];
  const drawnTexts = [];
  const sfxPlays = [];
  const bgms = [];
  const rafQueue = [];

  class FakeImage {
    constructor() {
      this._src = "";
      this.complete = false;
      this.naturalWidth = 0;
      this.naturalHeight = 0;
    }
    set src(v) {
      this._src = v;
      this.complete = true;
      if (failSrcs.has(v)) {
        failSrcs.delete(v); // fail once on preload, succeed on retry
        this.naturalWidth = 0;
        this.naturalHeight = 0;
      } else {
        this.naturalWidth = 960;
        this.naturalHeight = 540;
      }
    }
    get src() {
      return this._src;
    }
  }

  function makeEl() {
    const classes = new Set();
    return {
      innerHTML: "",
      textContent: "",
      dataset: {},
      onclick: null,
      isConnected: true,
      classList: {
        add: (...c) => c.forEach((x) => classes.add(x)),
        remove: (...c) => c.forEach((x) => classes.delete(x)),
        toggle: (c, force) => (force === undefined ? (classes.has(c) ? classes.delete(c) : classes.add(c)) : (force ? classes.add(c) : classes.delete(c))),
        contains: (c) => classes.has(c),
      },
      querySelector: () => makeEl(),
      querySelectorAll: () => [],
    };
  }

  const canvasCtx = {
    save() {},
    restore() {},
    translate() {},
    scale() {},
    rotate() {},
    transform() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    ellipse() {},
    arc() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    fill() {},
    stroke() {},
    strokeText() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    drawImage(img) {
      drawnImages.push(img.src);
    },
    fillText(text) {
      drawnTexts.push(String(text));
    },
  };

  const overlay = makeEl();
  const canvas = {
    isConnected: true,
    getContext: () => canvasCtx,
    addEventListener() {},
    removeEventListener() {},
  };
  const box = {
    innerHTML: "",
    querySelector(sel) {
      if (sel === "#streets-canvas") return canvas;
      if (sel === "#streets-overlay") return overlay;
      return makeEl();
    },
    querySelectorAll: () => [],
  };

  const store = new Map();
  const sandbox = {
    window: {
      addEventListener() {},
      removeEventListener() {},
      BeaconSfx: {
        play: (k) => sfxPlays.push(k),
        startBgm: (k) => bgms.push(k),
        stopBgm: () => bgms.push(null),
        label: () => "🔊",
      },
    },
    document: { activeElement: null },
    Image: FakeImage,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
    },
    requestAnimationFrame: (cb) => {
      rafQueue.push(cb);
      return rafQueue.length;
    },
    cancelAnimationFrame() {},
    setInterval: () => 1,
    clearInterval() {},
    Date,
    Math,
    Number,
    String,
    Array,
    Map,
    Set,
    Object,
    JSON,
    Infinity,
  };
  sandbox.window.window = sandbox.window;
  vm.runInNewContext(SRC, sandbox);

  const sent = [];
  const ctx = {
    me: "bob",
    host: "alice",
    isHost: false,
    esc: (s) => String(s),
    profileOf: (u) => ({ name: u }),
    sendApp: (msg) => sent.push(msg),
  };

  sandbox.window.BeaconStreets.mount(box, ctx);

  function renderFrame(ts) {
    drawnImages.length = 0;
    drawnTexts.length = 0;
    const cb = rafQueue.shift();
    if (cb) cb(ts);
  }

  return {
    streets: sandbox.window.BeaconStreets,
    ctx,
    overlay,
    drawnImages,
    drawnTexts,
    sfxPlays,
    bgms,
    sent,
    renderFrame,
  };
}

test("non-host updates background and banner when transitioning Part A -> Part B and Ch 1 -> Ch 2", () => {
  const h = makeHarness();

  // Chapter 1 Part A
  h.streets.handleMessage({
    app: "streets",
    action: "start",
    host: "alice",
    snapshot: {
      phase: "playing",
      stageIdx: 0,
      stagePart: 0,
      camX: 0,
      lockX: null,
      waveIdx: 0,
      score: 0,
      goTimer: 0,
      countdown: 0,
      banner: { text: "CH. 1: CINDER-WARD & TRANSIT TUNNEL", sub: "PART 1A · CINDER-WARD STREETS", color: "#38bdf8", timer: 2.6 },
      players: [],
      enemies: [],
      props: [],
      pickups: [],
      projs: [],
    },
  }, h.ctx);

  h.renderFrame(1000);
  assert.ok(h.drawnImages.includes("/beatemup/backgrounds/s1_cinder_ward_25d.jpg"));
  assert.ok(h.drawnTexts.includes("CH. 1: CINDER-WARD & TRANSIT TUNNEL"));

  // Transition to Chapter 1 Part B
  h.streets.handleMessage({
    app: "streets",
    action: "state",
    host: "alice",
    snapshot: {
      phase: "playing",
      stageIdx: 0,
      stagePart: 1,
      camX: 3080,
      lockX: null,
      waveIdx: 4,
      score: 1200,
      goTimer: 3.2,
      countdown: 0,
      banner: { text: "PART 1B · SECTOR 4 TRANSIT TUNNEL", sub: "ADVANCE!", color: "#38bdf8", timer: 2.4 },
      transition: null,
      players: [],
      enemies: [],
      props: [],
      pickups: [],
      projs: [],
    },
  }, h.ctx);

  h.renderFrame(1016);
  assert.ok(h.drawnImages.includes("/beatemup/backgrounds/s1_transit_tunnel_25d.jpg"), "Part B background should render");
  assert.ok(!h.drawnImages.includes("/beatemup/backgrounds/s1_cinder_ward_25d.jpg"), "Part A background should no longer render");
  assert.ok(h.drawnTexts.includes("PART 1B · SECTOR 4 TRANSIT TUNNEL"), "Part B banner should render");

  // Stage 1 clear -> Chapter 2 Part A
  h.streets.handleMessage({
    app: "streets",
    action: "stage-clear",
    host: "alice",
    stageIdx: 0,
    score: 2500,
    beaconsEarned: 10,
  }, h.ctx);
  assert.equal(h.overlay.classList.contains("hidden"), false);

  h.streets.handleMessage({
    app: "streets",
    action: "start",
    host: "alice",
    snapshot: {
      phase: "playing",
      stageIdx: 1,
      stagePart: 0,
      camX: 0,
      lockX: null,
      waveIdx: 0,
      score: 2500,
      goTimer: 0,
      countdown: 0,
      banner: { text: "CH. 2: ROOFTOPS & UNDERGROUND TEMPLE", sub: "PART 2A · ASH-VEIL ROOFTOPS", color: "#f472b6", timer: 2.6 },
      players: [],
      enemies: [],
      props: [],
      pickups: [],
      projs: [],
    },
  }, h.ctx);

  h.renderFrame(1032);
  assert.equal(h.overlay.classList.contains("hidden"), true);
  assert.ok(h.drawnImages.includes("/beatemup/backgrounds/s1_rooftops_25d.jpg"));
  assert.ok(h.drawnTexts.includes("CH. 2: ROOFTOPS & UNDERGROUND TEMPLE"));
  assert.equal(h.bgms.at(-1), "shrine");
});

test("non-host recovers from dropped start message and retries broken stage background images", () => {
  const h = makeHarness({
    failSrcs: new Set(["/beatemup/backgrounds/s1_rooftops_25d.jpg"]),
  });

  h.streets.handleMessage({
    app: "streets",
    action: "stage-clear",
    host: "alice",
    stageIdx: 0,
    score: 500,
    beaconsEarned: 10,
  }, h.ctx);
  assert.equal(h.overlay.classList.contains("hidden"), false);

  // "start" dropped; only "state" arrives for Chapter 2 Part A
  h.streets.handleMessage({
    app: "streets",
    action: "state",
    host: "alice",
    snapshot: {
      phase: "playing",
      stageIdx: 1,
      stagePart: 0,
      camX: 0,
      lockX: null,
      waveIdx: 0,
      score: 500,
      goTimer: 0,
      countdown: 0,
      players: [],
      enemies: [],
      props: [],
      pickups: [],
      projs: [],
    },
  }, h.ctx);

  assert.equal(h.overlay.classList.contains("hidden"), true);
  h.renderFrame(2000);
  assert.ok(h.drawnImages.includes("/beatemup/backgrounds/s1_rooftops_25d.jpg"), "broken stage 2 sceneA should reload");
  assert.ok(h.drawnTexts.includes("CH. 2: ROOFTOPS & UNDERGROUND TEMPLE"), "fallback stage banner should show");
});

test("non-host displays boss warning banner and plays boss warning SFX and BGM", () => {
  const h = makeHarness();

  h.streets.handleMessage({
    app: "streets",
    action: "state",
    host: "alice",
    snapshot: {
      phase: "playing",
      stageIdx: 0,
      stagePart: 1,
      camX: 5400,
      lockX: 5400,
      waveIdx: 7,
      score: 900,
      goTimer: 0,
      countdown: 0,
      banner: { text: "⚠ WARNING: BOSS APPROACHING!", sub: "TUNNEL EXO-CAPTAIN", color: "#38bdf8", timer: 2.5 },
      players: [],
      enemies: [],
      props: [],
      pickups: [],
      projs: [],
    },
  }, h.ctx);

  h.renderFrame(3000);
  assert.ok(h.drawnTexts.includes("⚠ WARNING: BOSS APPROACHING!"));
  assert.ok(h.drawnTexts.includes("TUNNEL EXO-CAPTAIN"));
  assert.ok(h.sfxPlays.includes("bossWarn"));
  assert.equal(h.bgms.at(-1), "boss");
});
