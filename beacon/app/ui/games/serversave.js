// Beacon Games progress kept on the server you are using. Each server holds its own copy (beacons, unlocked heroes,
// costumes and shop items), checked there against the shop's prices, so a purchase only sticks if the server accepts it.
//
// The games and the shop keep reading and writing one local save (SAVE_KEY) as before. This file only decides whose
// save that is: when a server that has the feature is selected, the local save shows that server's progress, and
// every change is sent to it a moment later (a purchase right away). Nothing is ever thrown away:
//   - your progress from before (the "local save") is kept under LOCAL_KEY and comes back when you use a server
//     that doesn't have game saves (older servers), or none;
//   - the first time a server has no save for you, your local progress is what it starts from;
//   - anything the server turns down or replaces is first copied to a "rejected" slot (the last three are kept).
// Talks only to Beacon's own local plug-in, which signs the request to the selected server.
(() => {
  "use strict";
  const SAVE_KEY = "beacon_bomber_save_v1";
  const LOCAL_KEY = "beacon_gs_local_v1";
  const META_KEY = "beacon_gs_meta_v1"; // { active, dirty, versions: { <server>: version } }
  const REJECT_PREFIX = "beacon_gs_rejected_";
  const SLOW_MS = 4000, FAST_MS = 250, RETRY_MS = 30000;
  const LISTS = ["unlocked", "ownedCostumes", "ownedBombs", "ownedTables", "ownedBacks", "ownedVfx", "ownedTitles", "ownedFrames", "ownedMusic"];

  const prevSet = Storage.prototype.setItem;
  const put = (k, v) => { try { prevSet.call(localStorage, k, v); } catch {} };
  const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const parse = (t) => { try { const v = JSON.parse(t); return v && typeof v === "object" && !Array.isArray(v) ? v : null; } catch { return null; } };
  const notice = (message, error) => { try { window.dispatchEvent(new CustomEvent("beacon:serversave-notice", { detail: { message, error: !!error } })); } catch {} };
  const host = (u) => { try { return new URL(u).host; } catch { return u; } };

  let meta = {};
  // Read after the saves on disk have been loaded into the page (the page's own storage starts empty on every launch).
  function loadMeta() {
    meta = parse(get(META_KEY)) || {};
    meta.versions = meta.versions || {};
    meta.pending = meta.pending || {}; // unsent changes of a server we stopped showing: { <server>: save text }
  }
  loadMeta();
  const saveMeta = () => put(META_KEY, JSON.stringify(meta));

  let active = null, version = 0, timer = null, busy = false, dirty = false, adopting = false, last = null, chain = Promise.resolve();

  async function call(method, path, body) {
    const token = typeof TOKEN !== "undefined" ? TOKEN : "";
    const r = await fetch(path, { method, headers: { "x-beacon-token": token, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "The request failed");
    return j;
  }
  const getSave = (server) => call("GET", "/api/games/save?server=" + encodeURIComponent(server));

  // Put a save into the local slot the games read, without it counting as a change to send.
  function adopt(data, ver) {
    adopting = true;
    try { put(SAVE_KEY, JSON.stringify(data || {})); } finally { adopting = false; }
    version = ver;
    last = data || {};
    dirty = false;
    meta.dirty = null;
    if (active) meta.versions[active] = ver;
    saveMeta();
    try { window.dispatchEvent(new Event("beacon:serversave-changed")); } catch {}
    try { const c = window.BeaconCosmetics; if (c && c.getProfileCosmetics) window.dispatchEvent(new CustomEvent("beacon:cosmetics-changed", { detail: c.getProfileCosmetics(data || {}) })); } catch {}
  }

  // Keep a copy of progress the server didn't take or that another device replaced, so it can always be found again.
  function stash(text) {
    if (!text || text === "{}") return;
    const slots = [REJECT_PREFIX + "1", REJECT_PREFIX + "2", REJECT_PREFIX + "3"];
    put(slots[2], get(slots[1]) || ""); put(slots[1], get(slots[0]) || "");
    put(slots[0], JSON.stringify({ at: Date.now(), server: active || meta.active || null, save: text }));
  }

  function leaveToLocal() {
    clearTimeout(timer); timer = null;
    if (meta.active) {
      const local = get(LOCAL_KEY);
      if (local !== null) {
        adopting = true;
        try { put(SAVE_KEY, local); } finally { adopting = false; }
      }
    }
    active = null; dirty = false; meta.active = null; meta.dirty = null; saveMeta();
    try { window.dispatchEvent(new Event("beacon:serversave-changed")); } catch {}
  }

  function bigger(a, b) { // did a purchase happen (a list grew or beacons dropped)?
    if (!a || !b) return false;
    if ((Number(b.beacons) || 0) < (Number(a.beacons) || 0)) return true;
    return LISTS.some((f) => (Array.isArray(b[f]) ? b[f].length : 0) > (Array.isArray(a[f]) ? a[f].length : 0));
  }

  function schedule(fast) {
    if (!active) return;
    dirty = true; meta.dirty = active; saveMeta();
    arm(fast ? FAST_MS : SLOW_MS);
  }

  function arm(ms) {
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; flush(); }, ms);
  }

  async function flush() {
    if (!active || busy || !dirty) return;
    const server = active, save = parse(get(SAVE_KEY));
    if (!save) return;
    busy = true; dirty = false;
    try {
      const r = await call("POST", "/api/games/save", { server, base: version, save });
      if (server !== active) return;
      if (r.status === "saved") {
        version = r.version; last = save; meta.versions[server] = version; if (!dirty) meta.dirty = null; saveMeta();
      } else {
        const text = get(SAVE_KEY);
        const cur = r.status === "stale" ? r : await getSave(server);
        stash(text);
        adopt(cur.data, cur.version || 0);
        notice(r.status === "refused"
          ? "That server didn't accept the change (" + r.message + "). Your progress is back to how the server has it."
          : "Your progress was changed on another device or by an admin, so this now shows the latest.", true);
      }
    } catch {
      dirty = true; // offline or the server is down: try again later, the local save is still there
      arm(RETRY_MS);
    } finally {
      busy = false;
      if (dirty && !timer) schedule(false);
    }
  }

  async function switchTo(url) {
    if (active) { clearTimeout(timer); timer = null; if (dirty) await flush(); }
    // Changes that never reached the server we're leaving are parked, and sent when we show that server again.
    if (meta.dirty && meta.dirty !== url) { meta.pending[meta.dirty] = get(SAVE_KEY); meta.dirty = null; dirty = false; saveMeta(); }
    if (!url || window.BeaconNightly) { leaveToLocal(); return; }
    let r;
    try { r = await getSave(url); } catch {
      // Can't reach the server right now. If this is the server whose progress we were showing, keep showing it (and
      // send any unsent changes when it's back) instead of falling back to the save on this PC.
      if (meta.active === url) {
        active = url; version = meta.versions[url] || 0; last = parse(get(SAVE_KEY)) || {};
        dirty = meta.dirty === url;
        arm(RETRY_MS);
      } else leaveToLocal();
      return;
    }
    if (!r.supported) { leaveToLocal(); return; }
    // Coming from the save on this PC (not from another server's), remember it as it is now: it comes back later.
    if (!meta.active) put(LOCAL_KEY, get(SAVE_KEY) || "{}");
    const wasActive = meta.active;
    active = url;
    if (r.data) {
      // Unsent changes from last time (closed while offline) go first, if the server hasn't moved on since.
      if (meta.dirty === url && meta.versions[url] === r.version && wasActive === url) {
        version = r.version; last = r.data; meta.active = url; saveMeta(); schedule(false);
        return;
      }
      const parked = meta.pending[url];
      if (parked) {
        delete meta.pending[url];
        if (parse(parked) && meta.versions[url] === r.version) {
          // Nothing changed on the server meanwhile: put the unsent changes back and send them.
          adopting = true;
          try { put(SAVE_KEY, parked); } finally { adopting = false; }
          version = r.version; last = r.data; meta.active = url; saveMeta(); schedule(false);
          notice("Your earlier changes are being sent to " + host(url) + ".");
          return;
        }
        stash(parked);
      }
      meta.active = url;
      adopt(r.data, r.version);
      notice("Game progress for " + host(url) + " loaded.");
      return;
    }
    // This server has no save for you yet: it starts from your progress on this PC.
    const local = parse(get(LOCAL_KEY)) || {};
    meta.active = url;
    if (!Object.keys(local).length) { adopt(local, 0); return; }
    try {
      const p = await call("POST", "/api/games/save", { server: url, base: 0, save: local });
      if (p.status === "saved") { adopt(local, p.version); notice("Your game progress was saved on " + host(url) + "."); return; }
      if (p.status === "stale") { active = null; return switchTo(url); }
      active = null; leaveToLocal();
      notice(host(url) + " wouldn't take your existing game progress (" + p.message + "). It stays on this PC; ask the server's admin to raise the limit.", true);
    } catch {
      active = null; leaveToLocal();
    }
  }

  const prev = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) {
    prev.call(this, k, v);
    if (this === window.localStorage && k === SAVE_KEY && !adopting && active) {
      const now = parse(String(v));
      schedule(bigger(last, now));
    }
  };

  // Nothing happens until the saves on disk have been loaded into the page (input.js), or we'd copy an empty save.
  let ready = false, want, asked = false;
  const run = () => { chain = chain.then(() => switchTo(want || null)).catch(() => {}); return chain; };
  window.addEventListener("beacon-store-ready", () => { loadMeta(); ready = true; if (asked) run(); });

  window.BeaconServerSave = {
    /** Called with the selected server's address (or nothing). */
    setServer(url) {
      if (asked && url === want) return chain;
      want = url; asked = true;
      return ready ? run() : chain;
    },
    flush: () => flush(),
    status: () => ({ active, version, dirty }),
  };
  window.addEventListener("beforeunload", () => { if (active && dirty) flush(); });
})();
