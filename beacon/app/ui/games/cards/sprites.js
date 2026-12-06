// Beacon Cards art: loads the JPEG sheets, removes their chroma-key backgrounds, slices the sprites and
// builds the number cards (2-10) from each suit's Ace so every card has the same frame and pips.
(function () {
  const BASE = "/cards/";
  // Sprite rectangles below are written against sheets this wide; real sheets are scaled to match.
  const REF_W = 2576;

  // tol: colour distance from the key that is removed by the flood fill from the edges.
  // soft: distance up to which edge pixels become part transparent (JPEG halos).
  // holes: also remove near-exact key pixels that the outside flood cannot reach.
  const GREEN = { tol: 78, soft: 150, holes: 0 };
  const MAGENTA = { tol: 105, soft: 185, holes: 62 };

  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not load " + file));
      img.src = BASE + file;
    });
  }

  function canvas(w, h) {
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    const x = c.getContext("2d", { willReadFrequently: true });
    x.imageSmoothingEnabled = false;
    return c;
  }
  const ctxOf = (c) => c.getContext("2d");

  function toCanvas(img) {
    const c = canvas(img.naturalWidth || img.width, img.naturalHeight || img.height);
    ctxOf(c).drawImage(img, 0, 0);
    return c;
  }

  // Takes the despill out of a pixel: the key's own channels may not stick out above the others.
  function despill(d, o, magenta, amount) {
    if (magenta) {
      const excess = Math.min(d[o], d[o + 2]) - d[o + 1];
      if (excess > 0) { d[o] -= excess * amount; d[o + 2] -= excess * amount; }
    } else {
      const excess = d[o + 1] - Math.max(d[o], d[o + 2]);
      if (excess > 0) d[o + 1] -= excess * amount;
    }
  }

  // Edge-aware chroma key: only background connected to the sheet's edge (or, with `holes`, near-exact key
  // pixels) is removed, so greens and pinks inside the artwork survive. Returns a new canvas.
  function chromaKey(src, opt) {
    const out = toCanvas(src);
    const { width: w, height: h } = out;
    const x = ctxOf(out);
    const image = x.getImageData(0, 0, w, h);
    const d = image.data;
    const p = (3 * w + 3) * 4;
    const key = [d[p], d[p + 1], d[p + 2]];
    const magenta = key[0] > key[1];
    const dist = new Float32Array(w * h);
    for (let i = 0, o = 0; i < w * h; i++, o += 4) dist[i] = Math.hypot(d[o] - key[0], d[o + 1] - key[1], d[o + 2] - key[2]);

    const gone = new Uint8Array(w * h);
    const stack = new Int32Array(w * h);
    let top = 0;
    const seed = (i, limit) => { if (!gone[i] && dist[i] <= limit) { gone[i] = 1; stack[top++] = i; } };
    for (let i = 0; i < w; i++) { seed(i, opt.tol); seed((h - 1) * w + i, opt.tol); }
    for (let j = 0; j < h; j++) { seed(j * w, opt.tol); seed(j * w + w - 1, opt.tol); }
    if (opt.holes) for (let i = 0; i < w * h; i++) seed(i, opt.holes);
    while (top) {
      const i = stack[--top];
      const col = i % w;
      if (col > 0) seed(i - 1, opt.tol);
      if (col < w - 1) seed(i + 1, opt.tol);
      if (i >= w) seed(i - w, opt.tol);
      if (i < w * (h - 1)) seed(i + w, opt.tol);
    }
    for (let i = 0; i < w * h; i++) if (gone[i]) d[i * 4 + 3] = 0;

    // Walk three pixels in from the cut edge, softening the halo and removing colour spill.
    let ring = gone;
    for (let pass = 0; pass < 3; pass++) {
      const grown = ring.slice();
      for (let j = 1; j < h - 1; j++) {
        for (let i = j * w + 1, end = j * w + w - 1; i < end; i++) {
          if (ring[i] || !(ring[i - 1] || ring[i + 1] || ring[i - w] || ring[i + w])) continue;
          grown[i] = 1;
          const o = i * 4;
          if (pass < 2 && dist[i] < opt.soft) {
            const a = Math.max(0, Math.min(1, (dist[i] - opt.tol * 0.7) / (opt.soft - opt.tol * 0.7)));
            d[o + 3] = Math.round(255 * a);
          }
          despill(d, o, magenta, pass === 0 ? 1 : pass === 1 ? 0.85 : 0.5);
        }
      }
      ring = grown;
    }
    x.putImageData(image, 0, 0);
    return out;
  }

  function crop(sheet, rect) {
    const k = sheet.width / REF_W;
    const [x0, y0, x1, y1] = rect.map((v) => Math.round(v * k));
    const c = canvas(x1 - x0, y1 - y0);
    ctxOf(c).drawImage(sheet, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
    return c;
  }

  // Cuts a canvas down to its visible pixels.
  function trim(c) {
    const { width: w, height: h } = c;
    const d = ctxOf(c).getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        if (d[(j * w + i) * 4 + 3] > 40) {
          if (i < x0) x0 = i;
          if (i > x1) x1 = i;
          if (j < y0) y0 = j;
          if (j > y1) y1 = j;
        }
      }
    }
    if (x1 < 0) return c;
    const out = canvas(x1 - x0 + 1, y1 - y0 + 1);
    ctxOf(out).drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    return out;
  }

  const cut = (sheet, rect) => trim(crop(sheet, rect));

  function pixels(c, fn) {
    const x = ctxOf(c);
    const image = x.getImageData(0, 0, c.width, c.height);
    const d = image.data;
    for (let j = 0, o = 0; j < c.height; j++) for (let i = 0; i < c.width; i++, o += 4) fn(d, o, i, j);
    x.putImageData(image, 0, 0);
    return c;
  }

  // Glows are blended into the magenta in the JPEG, so they are un-mixed from the original pixels instead.
  // warm: yellow/orange light (the magenta shows up as extra blue). cool: cyan light (extra red).
  function unmix(rawSheet, rect, kind) {
    const c = crop(rawSheet, rect);
    pixels(c, (d, o) => {
      const own = kind === "warm" ? 2 : 0;
      const spill = Math.max(0, d[o + own] - d[o + 1]);
      let a = 1 - spill / 250;
      if (kind === "warm" && d[o] < 120) a = 1; // dark outlines
      if (spill > 0) d[o + own] = d[o + 1];
      d[o + 3] = a < 0.12 ? 0 : Math.round(255 * Math.min(1, a));
    });
    return c;
  }

  // Frames with a pink or violet halo: fade whatever is still strongly magenta.
  function halo(c) {
    return pixels(c, (d, o) => {
      const excess = Math.min(d[o], d[o + 2]) - d[o + 1];
      if (excess > 45) {
        d[o + 3] = Math.round(d[o + 3] * Math.max(0, 1 - (excess - 45) / 185));
        despill(d, o, true, 0.9);
      }
    });
  }

  // ---- Cards ----

  const CARD_W = 218;
  const CARD_H = 342;
  const COLS = [0, 223, 440, 655, 870, 1085, 1295, 1500, 1710, 1924, 2139, 2354, 2576];
  const ROWS = [0, 353, 720, 1094, 1438];
  const SHEET_SUITS = ["S", "H", "C", "D"]; // the sheet's rows, top to bottom

  function normalCard(c) {
    const out = canvas(CARD_W, CARD_H);
    ctxOf(out).drawImage(c, 0, 0, c.width, c.height, 0, 0, CARD_W, CARD_H);
    return out;
  }

  const rgb = (v) => `rgb(${v[0]},${v[1]},${v[2]})`;
  const at = (c, fx, fy) => Array.from(ctxOf(c).getImageData(Math.round(c.width * fx), Math.round(c.height * fy), 1, 1).data.slice(0, 3));

  // Keeps only the biggest connected shape, so stray JPEG specks don't widen a pip's box.
  function largestBlob(c) {
    const { width: w, height: h } = c;
    const x = ctxOf(c);
    const image = x.getImageData(0, 0, w, h);
    const d = image.data;
    const label = new Int32Array(w * h);
    let best = 0, bestSize = 0, next = 0;
    for (let s = 0; s < w * h; s++) {
      if (label[s] || d[s * 4 + 3] < 128) continue;
      const id = ++next;
      const stack = [s];
      label[s] = id;
      let size = 0;
      while (stack.length) {
        const i = stack.pop();
        size++;
        for (const j of [i % w ? i - 1 : -1, i % w < w - 1 ? i + 1 : -1, i - w, i + w]) {
          if (j >= 0 && j < w * h && !label[j] && d[j * 4 + 3] >= 128) { label[j] = id; stack.push(j); }
        }
      }
      if (size > bestSize) { bestSize = size; best = id; }
    }
    // Soft edge pixels next to the shape stay.
    for (let i = 0; i < w * h; i++) {
      if (label[i] === best) continue;
      if (d[i * 4 + 3] < 128 && (label[i - 1] === best || label[i + 1] === best || label[i - w] === best || label[i + w] === best)) continue;
      d[i * 4 + 3] = 0;
    }
    x.putImageData(image, 0, 0);
    return c;
  }

  // The big pip from the middle of an Ace, on a transparent background.
  function pipFrom(ace, paper) {
    const region = canvas(CARD_W * 0.64, CARD_H * 0.52);
    ctxOf(region).drawImage(ace, CARD_W * 0.18, CARD_H * 0.24, region.width, region.height, 0, 0, region.width, region.height);
    pixels(region, (d, o) => {
      const far = Math.hypot(d[o] - paper[0], d[o + 1] - paper[1], d[o + 2] - paper[2]);
      d[o + 3] = far > 120 ? 255 : far > 70 ? Math.round(((far - 70) / 50) * 255) : 0;
    });
    return trim(largestBlob(region));
  }

  // Blocky digits in the style of the sheet's corner indices.
  const GLYPHS = {
    0: ["01110", "11011", "11011", "11011", "11011", "11011", "01110"],
    1: ["00110", "01110", "00110", "00110", "00110", "00110", "11111"],
    2: ["01110", "11011", "00011", "00110", "01100", "11000", "11111"],
    3: ["11110", "00011", "00011", "01110", "00011", "00011", "11110"],
    4: ["00110", "01110", "11110", "10110", "11111", "00110", "00110"],
    5: ["11111", "11000", "11110", "00011", "00011", "11011", "01110"],
    6: ["01110", "11000", "11000", "11110", "11011", "11011", "01110"],
    7: ["11111", "00011", "00110", "00110", "01100", "01100", "01100"],
    8: ["01110", "11011", "11011", "01110", "11011", "11011", "01110"],
    9: ["01110", "11011", "11011", "01111", "00011", "00011", "01110"],
  };

  function drawRank(x, text, left, top, color) {
    const wide = text.length > 1;
    const px = wide ? 3 : 5;
    const py = 5;
    let at0 = left + (wide ? 0 : 3);
    x.fillStyle = color;
    for (const ch of text) {
      GLYPHS[ch].forEach((row, j) => [...row].forEach((bit, i) => { if (bit === "1") x.fillRect(at0 + i * px, top + j * py, px, py); }));
      at0 += 5 * px + 3;
    }
  }

  // Traditional pip positions as fractions of the card; pips below the middle are upside down.
  const L = 0.355, M = 0.5, R = 0.645;
  const LAYOUT = {
    2: [[M, 0.21], [M, 0.79]],
    3: [[M, 0.21], [M, 0.5], [M, 0.79]],
    4: [[L, 0.21], [R, 0.21], [L, 0.79], [R, 0.79]],
    5: [[L, 0.21], [R, 0.21], [M, 0.5], [L, 0.79], [R, 0.79]],
    6: [[L, 0.21], [R, 0.21], [L, 0.5], [R, 0.5], [L, 0.79], [R, 0.79]],
    7: [[L, 0.21], [R, 0.21], [M, 0.355], [L, 0.5], [R, 0.5], [L, 0.79], [R, 0.79]],
    8: [[L, 0.21], [R, 0.21], [M, 0.355], [L, 0.5], [R, 0.5], [M, 0.645], [L, 0.79], [R, 0.79]],
    9: [[L, 0.2], [R, 0.2], [L, 0.4], [R, 0.4], [M, 0.5], [L, 0.6], [R, 0.6], [L, 0.8], [R, 0.8]],
    10: [[L, 0.2], [R, 0.2], [M, 0.3], [L, 0.4], [R, 0.4], [L, 0.6], [R, 0.6], [M, 0.7], [L, 0.8], [R, 0.8]],
  };

  function numberCard(ace, pip, paper, ink, rank) {
    const c = normalCard(ace);
    const x = ctxOf(c);
    x.fillStyle = rgb(paper);
    // Clear the Ace's centre pip and both "A" letters; the frame and corner suit pips stay.
    x.fillRect(CARD_W * 0.18, CARD_H * 0.23, CARD_W * 0.64, CARD_H * 0.54);
    const bw = CARD_W * 0.165, bh = CARD_H * 0.122, bx = CARD_W * 0.04, by = CARD_H * 0.038;
    x.fillRect(bx, by, bw, bh);
    x.fillRect(CARD_W - bx - bw, CARD_H - by - bh, bw, bh);
    const label = String(rank);
    drawRank(x, label, bx + 2, by + 3, rgb(ink));
    x.save();
    x.translate(CARD_W, CARD_H);
    x.rotate(Math.PI);
    drawRank(x, label, bx + 2, by + 3, rgb(ink));
    x.restore();
    // Pips are sized by height so every suit looks alike; crowded cards use smaller ones.
    const ph = CARD_H * (rank >= 9 ? 0.138 : rank >= 7 ? 0.145 : 0.16);
    const pw = ph * (pip.width / pip.height);
    for (const [fx, fy] of LAYOUT[rank]) {
      x.save();
      x.translate(Math.round(CARD_W * fx), Math.round(CARD_H * fy));
      if (fy > 0.55) x.rotate(Math.PI);
      x.drawImage(pip, -pw / 2, -ph / 2, pw, ph);
      x.restore();
    }
    return c;
  }

  // The Diamond court cards have a stray second pip beside the corner index; paint it out.
  function fixDiamondCourt(c, paper) {
    return pixels(c, (d, o, i, j) => {
      const fx = i / c.width, fy = j / c.height;
      if (fx < 0.168 || fx > 0.385 || fy < 0.11 || fy > 0.305) return;
      if (d[o] - d[o + 1] > 28 && d[o] - d[o + 2] > 28) { d[o] = paper[0]; d[o + 1] = paper[1]; d[o + 2] = paper[2]; }
    });
  }

  function buildCards(sheet) {
    const faces = {};
    SHEET_SUITS.forEach((suit, row) => {
      const cell = (col) => normalCard(cut(sheet, [COLS[col], ROWS[row], COLS[col + 1], ROWS[row + 1]]));
      const ace = cell(0);
      faces[suit + 14] = ace;
      const paper = at(ace, 0.5, 0.16);
      const ink = suit === "H" || suit === "D" ? [133, 16, 40] : [34, 33, 48];
      const pip = pipFrom(ace, paper);
      for (let rank = 2; rank <= 10; rank++) faces[suit + rank] = numberCard(ace, pip, paper, ink, rank);
      [11, 12, 13].forEach((rank, i) => {
        const court = cell(9 + i);
        faces[suit + rank] = suit === "D" ? fixDiamondCourt(court, paper) : court;
      });
      faces["pip" + suit] = pip;
    });
    return faces;
  }

  // ---- Everything else ----

  const CHIP_VALUES = [1, 5, 25, 100, 500, 1000];
  const SIX = [0, 432, 865, 1295, 1730, 2150, 2576];
  const FIGHTERS = ["astrella", "renji", "kuro", "ignis", "sakura", "volt", "chrono", "dealer"];
  const TABLES = {
    dealer: "table_base.jpg", astrella: "table_astrella.jpg", renji: "table_renji.jpg", kuro: "table_kuro.jpg",
    ignis: "ignis.jpg", sakura: "table_sakura.jpg", volt: "table_volt.jpg", chrono: "table_chrono.jpg",
  };

  function slice(art, name, img) {
    if (name === "cards") art.cards = buildCards(chromaKey(img, GREEN));
    else if (name === "card_back") {
      const s = chromaKey(img, GREEN);
      const x = [0, 520, 1036, 1540, 2056, 2576];
      art.backs = [0, 1, 2, 3, 4].map((i) => normalCard(cut(s, [x[i], 0, x[i + 1], 725])));
    } else if (name === "chips") {
      const s = chromaKey(img, MAGENTA);
      const cell = (col, y0, y1) => cut(s, [SIX[col], y0, SIX[col + 1], y1]);
      art.chips = {}; art.stacks = {};
      CHIP_VALUES.forEach((v, i) => { art.chips[v] = cell(i, 0, 428); art.stacks[v] = cell(i, 430, 1025); });
      ["dealer", "sb", "bb", "allin", "vip", "pile"].forEach((k, i) => { art.chips[k] = cell(i, 1027, 1438); });
    } else if (name === "core_ui") {
      const s = chromaKey(img, MAGENTA);
      const button = (x0, x1) => cut(s, [x0, 640, x1, 940]);
      const icon = (x0, x1) => cut(s, [x0, 1165, x1, 1395]);
      const knob = crop(s, [492, 1078, 652, 1252]);
      pixels(knob, (d, o, i, j) => {
        if (Math.abs(i / knob.width - 0.497) / 0.47 + Math.abs(j / knob.height - 0.505) / 0.47 > 1.02) d[o + 3] = 0;
      });
      art.ui = {
        panel: cut(s, [15, 5, 900, 480]),
        banner: cut(s, [905, 105, 1690, 340]),
        frame: cut(s, [1700, 20, 2095, 410]),
        pill: cut(s, [2105, 150, 2570, 310]),
        buttons: {
          green: [button(25, 320), button(325, 620)],
          red: [button(665, 965), button(970, 1265)],
          gold: [button(1310, 1610), button(1615, 1910)],
          blue: [button(1955, 2250), button(2255, 2550)],
        },
        track: cut(s, [25, 1115, 1135, 1218]),
        knob: trim(knob),
        timer: cut(s, [25, 1280, 1135, 1420]),
        icons: {
          soundOn: icon(1215, 1430), soundOff: icon(1440, 1655), settings: icon(1665, 1880),
          info: icon(1885, 2100), back: icon(2110, 2325), pause: icon(2330, 2550),
        },
      };
    } else if (name === "props") {
      const s = chromaKey(img, MAGENTA);
      const x = [0, 650, 1310, 1900, 2576];
      const cell = (i, y0, y1) => cut(s, [x[i], y0, x[i + 1], y1]);
      art.props = {
        shoe: cell(0, 20, 720), tray: cell(1, 20, 720), cutCard: cell(2, 20, 720), rack: cell(3, 20, 720),
        slot: trim(halo(cell(0, 720, 1438))), ring: trim(halo(cell(1, 720, 1438))),
        hourglass: cell(2, 720, 1438), trophy: cell(3, 720, 1438),
      };
    } else if (name === "callout") {
      const s = chromaKey(img, MAGENTA);
      const raw = toCanvas(img);
      art.callouts = {
        blackjack: cut(s, [0, 40, 905, 395]), bust: cut(s, [915, 40, 1680, 395]), allin: cut(s, [1685, 30, 2576, 395]),
        win: cut(s, [0, 398, 925, 745]), push: cut(s, [930, 398, 1675, 745]), royal: cut(s, [1680, 398, 2576, 745]),
      };
      const aura = unmix(raw, [1055, 845, 1510, 1355], "warm");
      // Remove the sample card in the middle so the border can wrap a real one.
      const k = raw.width / REF_W;
      ctxOf(aura).clearRect((1190 - 1055) * k, (965 - 845) * k, 195 * k, 275 * k);
      art.vfx = {
        burst: [[200, 830, 450, 1030], [560, 790, 865, 1052], [150, 1060, 475, 1395], [510, 1045, 905, 1415]].map((r) => trim(unmix(raw, r, "warm"))),
        aura: trim(aura),
        coins: cut(s, [1585, 795, 2040, 1350]),
        flash: trim(unmix(raw, [2090, 895, 2505, 1340], "cool")),
      };
    } else if (name === "portraits") {
      const s = chromaKey(img, MAGENTA);
      const x = [0, 645, 1290, 1935, 2576];
      art.portraits = {};
      FIGHTERS.forEach((id, i) => {
        const row = i < 4 ? [15, 720] : [770, 1425];
        art.portraits[id] = cut(s, [x[i % 4], row[0], x[(i % 4) + 1], row[1]]);
      });
    }
  }

  let cache = null;

  // Loads and prepares everything once; later calls reuse it.
  function load(onProgress) {
    if (cache) return cache;
    cache = (async () => {
      const sheets = ["cards", "card_back", "chips", "core_ui", "props", "callout", "portraits"];
      const total = sheets.length + Object.keys(TABLES).length;
      let done = 0;
      const art = { tables: {} };
      for (const name of sheets) {
        const img = await loadImage(name + ".jpg");
        slice(art, name, img);
        onProgress?.(++done / total);
        await new Promise((r) => setTimeout(r, 0)); // let the loading bar paint
      }
      await Promise.all(Object.entries(TABLES).map(async ([id, file]) => {
        art.tables[id] = await loadImage(file);
        onProgress?.(++done / total);
      }));
      return art;
    })();
    cache.catch(() => { cache = null; });
    return cache;
  }

  window.BeaconCardArt = { load, chromaKey, FIGHTERS, CHIP_VALUES };
})();
