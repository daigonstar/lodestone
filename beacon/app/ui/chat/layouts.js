// Dynamic area-based stage layouts for Beacon voice channels.
// Pure logic (no DOM) so it can be tested with `node --test beacon/app/ui/chat/layouts.test.js`.
(function (root) {
  const EDITOR_N = 30;
  const AREA_KINDS = ["streams", "people", "speaker", "any"];
  const AREA_FLOWS = ["grid", "tiled", "row", "col", "single"];
  const KIND_LABELS = {
    streams: "Streams",
    people: "People",
    speaker: "Active speaker",
    any: "Anything",
  };
  const FLOW_LABELS = {
    grid: "Auto grid (fill)",
    tiled: "Centered tiles (Discord-style)",
    row: "Row",
    col: "Column",
    single: "Single",
  };

  const A = (x, y, w, h, kind, flow = "grid") => ({ x, y, w, h, kind, flow });

  // Ready-made dynamic layouts on the 30x30 editor grid (30 divides evenly by 2, 3, 5, 6, 10, 15).
  const EXAMPLES = [
    {
      id: "ex:even",
      name: "Even grid",
      n: EDITOR_N,
      areas: [A(0, 0, 30, 30, "any", "grid")],
    },
    {
      id: "ex:discord",
      name: "Centered tiles (Discord-style)",
      n: EDITOR_N,
      areas: [A(0, 0, 30, 30, "any", "tiled")],
    },
    {
      id: "ex:focus",
      name: "Stream focus (sidebar)",
      n: EDITOR_N,
      areas: [A(0, 0, 21, 30, "streams", "grid"), A(21, 0, 9, 30, "people", "col")],
    },
    {
      id: "ex:top",
      name: "Cinema (stream on top)",
      n: EDITOR_N,
      areas: [A(0, 0, 30, 21, "streams", "grid"), A(0, 21, 30, 9, "people", "row")],
    },
    {
      id: "ex:two",
      name: "Side-by-side streams",
      n: EDITOR_N,
      areas: [A(0, 0, 30, 20, "streams", "row"), A(0, 20, 30, 10, "people", "row")],
    },
    {
      id: "ex:split",
      name: "Split 50/50",
      n: EDITOR_N,
      areas: [A(0, 0, 15, 30, "streams", "grid"), A(15, 0, 15, 30, "people", "grid")],
    },
    {
      id: "ex:speaker",
      name: "Active speaker",
      n: EDITOR_N,
      areas: [A(0, 0, 21, 30, "speaker", "single"), A(21, 0, 9, 30, "people", "col")],
    },
    {
      id: "ex:presenter",
      name: "Presenter & stream",
      n: EDITOR_N,
      areas: [
        A(0, 0, 18, 18, "speaker", "single"),
        A(18, 0, 12, 18, "streams", "grid"),
        A(0, 18, 30, 12, "people", "row"),
      ],
    },
    {
      id: "ex:spot",
      name: "Spotlight",
      n: EDITOR_N,
      areas: [
        A(0, 0, 18, 18, "speaker", "single"),
        A(18, 0, 12, 18, "people", "col"),
        A(0, 18, 18, 12, "people", "row"),
        A(18, 18, 12, 12, "streams", "grid"),
      ],
    },
  ];

  function rectsOverlap(a, b) {
    return !(a.x >= b.x + b.w || b.x >= a.x + a.w || a.y >= b.y + b.h || b.y >= a.y + a.h);
  }

  function areaFree(r, others) {
    return others.every((o) => !rectsOverlap(r, o));
  }

  // Scale by rounding start and end edges so adjacent areas stay flush without gaps or overlap.
  function scaleRect(r, fromN, toN) {
    const src = Math.max(1, Number(fromN) || EDITOR_N);
    const dst = Math.max(1, Number(toN) || 10);
    if (src === dst) {
      const w = Math.max(1, Math.min(dst, Math.round(r.w)));
      const h = Math.max(1, Math.min(dst, Math.round(r.h)));
      const x = Math.max(0, Math.min(dst - w, Math.round(r.x)));
      const y = Math.max(0, Math.min(dst - h, Math.round(r.y)));
      return { x, y, w, h };
    }
    const x0 = Math.max(0, Math.min(dst - 1, Math.round(r.x * dst / src)));
    const y0 = Math.max(0, Math.min(dst - 1, Math.round(r.y * dst / src)));
    const x1 = Math.max(x0 + 1, Math.min(dst, Math.round((r.x + r.w) * dst / src)));
    const y1 = Math.max(y0 + 1, Math.min(dst, Math.round((r.y + r.h) * dst / src)));
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  function subdivideArea(area, count, flow) {
    if (!area || count <= 0 || area.w < 1 || area.h < 1) return [];
    const f = AREA_FLOWS.includes(flow) ? flow : "grid";
    if (f === "single" || (count === 1 && f !== "tiled")) {
      return [{ x: area.x, y: area.y, w: area.w, h: area.h }];
    }
    if (f === "tiled") {
      // Discord-style centered tiling: uniform card sizes, centered rows, and a single card
      // stays a compact centered tile instead of stretching to fill the whole area.
      const cap = Math.min(count, area.w * area.h);
      let cols = Math.ceil(Math.sqrt(cap * (area.w / Math.max(1, area.h))));
      cols = Math.max(1, Math.min(cap, area.w, cols));
      let rows = Math.ceil(cap / cols);
      if (rows > area.h) {
        rows = area.h;
        cols = Math.min(area.w, Math.ceil(cap / rows));
      }
      let maxW = Math.floor(area.w / cols);
      let maxH = Math.floor(area.h / rows);
      if (cap === 1) {
        if (area.w > area.h * 1.5) {
          maxW = Math.max(1, Math.round(area.w * 0.35));
        } else if (area.h > area.w * 1.5) {
          maxH = Math.max(1, Math.round(area.h * 0.35));
        } else {
          maxW = Math.max(1, Math.round(area.w * 0.5));
          maxH = Math.max(1, Math.round(area.h * 0.55));
        }
      } else if (rows === 1 && area.w <= area.h * 1.5) {
        maxH = Math.max(1, Math.round(area.h * 0.55));
      }
      const tileW = Math.max(1, Math.min(Math.floor(area.w / cols), maxW));
      const tileH = Math.max(1, Math.min(Math.floor(area.h / rows), maxH));
      const totalH = rows * tileH;
      const startY = area.y + Math.floor((area.h - totalH) / 2);
      const out = [];
      let idx = 0;
      for (let r = 0; r < rows && idx < cap; r++) {
        const inRow = Math.min(cols, cap - idx);
        const rowW = inRow * tileW;
        const startX = area.x + Math.floor((area.w - rowW) / 2);
        const y = startY + r * tileH;
        for (let c = 0; c < inRow; c++) {
          out.push({ x: startX + c * tileW, y, w: tileW, h: tileH });
          idx++;
        }
      }
      return out;
    }
    if (f === "row") {
      const k = Math.min(count, area.w);
      const out = [];
      for (let i = 0; i < k; i++) {
        const x0 = area.x + Math.floor(i * area.w / k);
        const x1 = area.x + Math.floor((i + 1) * area.w / k);
        out.push({ x: x0, y: area.y, w: Math.max(1, x1 - x0), h: area.h });
      }
      return out;
    }
    if (f === "col") {
      const k = Math.min(count, area.h);
      const out = [];
      for (let i = 0; i < k; i++) {
        const y0 = area.y + Math.floor(i * area.h / k);
        const y1 = area.y + Math.floor((i + 1) * area.h / k);
        out.push({ x: area.x, y: y0, w: area.w, h: Math.max(1, y1 - y0) });
      }
      return out;
    }
    // Auto grid: pick columns/rows balanced to the area's aspect ratio.
    const cap = Math.min(count, area.w * area.h);
    let cols = Math.ceil(Math.sqrt(cap * (area.w / Math.max(1, area.h))));
    cols = Math.max(1, Math.min(cap, area.w, cols));
    let rows = Math.ceil(cap / cols);
    if (rows > area.h) {
      rows = area.h;
      cols = Math.min(area.w, Math.ceil(cap / rows));
    }
    const out = [];
    let idx = 0;
    for (let r = 0; r < rows && idx < cap; r++) {
      const y0 = area.y + Math.floor(r * area.h / rows);
      const y1 = area.y + Math.floor((r + 1) * area.h / rows);
      const inRow = Math.min(cols, cap - idx);
      for (let c = 0; c < inRow; c++) {
        const x0 = area.x + Math.floor(c * area.w / inRow);
        const x1 = area.x + Math.floor((c + 1) * area.w / inRow);
        out.push({ x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) });
        idx++;
      }
    }
    return out;
  }

  function distribute(keys, bucketAreas) {
    if (!keys.length || !bucketAreas.length) return;
    const singles = bucketAreas.filter((b) => b.area.flow === "single");
    const multis = bucketAreas.filter((b) => b.area.flow !== "single");
    const left = [...keys];
    for (const b of singles) {
      if (!left.length) break;
      b.keys.push(left.shift());
    }
    if (!left.length || !multis.length) return;
    // Split remaining cards evenly across multi-card areas of the same kind.
    const base = Math.floor(left.length / multis.length);
    const rem = left.length % multis.length;
    let pos = 0;
    multis.forEach((b, i) => {
      const take = base + (i < rem ? 1 : 0);
      b.keys.push(...left.slice(pos, pos + take));
      pos += take;
    });
  }

  function resolveDynamicLayout(layout, opts) {
    const out = {};
    if (!layout || !Array.isArray(layout.areas) || !layout.areas.length) return out;
    const gridN = Math.max(1, Number(opts?.gridN) || 10);
    const srcN = Math.max(1, Number(layout.n) || EDITOR_N);
    const people = [...(opts?.people || [])];
    const streams = [...(opts?.streams || [])];
    const speakerKey = opts?.speakerKey && people.includes(opts.speakerKey) ? opts.speakerKey : people[0];

    // Scale areas to the active stage grid, skipping any that would overlap a previously scaled area.
    const buckets = [];
    for (const a of layout.areas) {
      const scaled = scaleRect(a, srcN, gridN);
      if (areaFree(scaled, buckets.map((b) => b.scaled))) {
        buckets.push({ area: a, scaled, keys: [] });
      }
    }

    const usedPeople = new Set();
    const usedStreams = new Set();

    // 1. Active speaker areas
    const speakerBuckets = buckets.filter((b) => b.area.kind === "speaker");
    if (speakerBuckets.length && speakerKey) {
      speakerBuckets[0].keys.push(speakerKey);
      usedPeople.add(speakerKey);
    }

    // 2. Streams areas
    const streamBuckets = buckets.filter((b) => b.area.kind === "streams");
    distribute(streams, streamBuckets);
    for (const b of streamBuckets) for (const k of b.keys) usedStreams.add(k);

    // 3. People areas
    const remPeople = people.filter((k) => !usedPeople.has(k));
    const peopleBuckets = buckets.filter((b) => b.area.kind === "people");
    distribute(remPeople, peopleBuckets);
    for (const b of peopleBuckets) for (const k of b.keys) usedPeople.add(k);

    // 4. Anything areas take remaining streams then people
    const anyBuckets = buckets.filter((b) => b.area.kind === "any");
    const remAll = [
      ...streams.filter((k) => !usedStreams.has(k)),
      ...people.filter((k) => !usedPeople.has(k)),
    ];
    distribute(remAll, anyBuckets);

    // Subdivide each populated area into exact integer sub-rects.
    for (const b of buckets) {
      if (!b.keys.length) continue;
      const rects = subdivideArea(b.scaled, b.keys.length, b.area.flow);
      for (let i = 0; i < rects.length && i < b.keys.length; i++) {
        out[b.keys[i]] = rects[i];
      }
    }
    return out;
  }

  function normalizeArea(a, n) {
    if (!a || typeof a !== "object") return null;
    const x = Math.round(Number(a.x)), y = Math.round(Number(a.y));
    const w = Math.round(Number(a.w)), h = Math.round(Number(a.h));
    if (![x, y, w, h].every(Number.isFinite) || w < 1 || h < 1 || x < 0 || y < 0 || x + w > n || y + h > n) return null;
    const kind = AREA_KINDS.includes(a.kind) ? a.kind : "any";
    const flow = AREA_FLOWS.includes(a.flow) ? a.flow : "grid";
    return { x, y, w, h, kind, flow };
  }

  function normalizeLayout(l) {
    if (!l || typeof l !== "object" || typeof l.name !== "string") return null;
    const name = l.name.trim().slice(0, 40);
    if (!name) return null;
    if (Array.isArray(l.areas)) {
      const n = Math.max(10, Math.min(50, Math.round(Number(l.n) || EDITOR_N)));
      const areas = l.areas.map((a) => normalizeArea(a, n)).filter(Boolean);
      if (!areas.length) return null;
      return { ...(l.id ? { id: String(l.id) } : {}), name, n, areas };
    }
    if (Array.isArray(l.people) && Array.isArray(l.streams)) {
      const n = Math.max(10, Math.min(50, Math.round(Number(l.n) || 10)));
      return { ...(l.id ? { id: String(l.id) } : {}), name, n, people: l.people, streams: l.streams };
    }
    return null;
  }

  const api = {
    EDITOR_N,
    AREA_KINDS,
    AREA_FLOWS,
    KIND_LABELS,
    FLOW_LABELS,
    EXAMPLES,
    rectsOverlap,
    areaFree,
    scaleRect,
    subdivideArea,
    resolveDynamicLayout,
    normalizeArea,
    normalizeLayout,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BeaconLayouts = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
