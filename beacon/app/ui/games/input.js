// BeaconInput — Shared Gamepad (Controller) support & Rebindable Keys for all Beacon games.
(function () {
  const STORAGE_KEY = "beacon_input_binds_v1";
  const STICK_DEADZONE = 0.28;

  const DEFAULTS = {
    streets: [
      { id: "up",      label: "Move Up",      keys: ["ArrowUp", "KeyW"],         pad: 12, stick: "y-" },
      { id: "down",    label: "Move Down",    keys: ["ArrowDown", "KeyS"],       pad: 13, stick: "y+" },
      { id: "left",    label: "Move Left",    keys: ["ArrowLeft", "KeyA"],       pad: 14, stick: "x-" },
      { id: "right",   label: "Move Right",   keys: ["ArrowRight", "KeyD"],      pad: 15, stick: "x+" },
      { id: "light",   label: "Light Combo",  keys: ["KeyJ", "KeyZ"],            pad: 2 },
      { id: "heavy",   label: "Heavy Attack", keys: ["KeyK", "KeyX"],            pad: 3 },
      { id: "special", label: "Special Move", keys: ["KeyL", "KeyC"],            pad: 1 },
      { id: "ultimate", label: "Ultimate (full meter)", keys: ["KeyU", "KeyR"],   pad: 11, alias: 7 },
      { id: "jump",    label: "Jump",         keys: ["Space"],                   pad: 0 },
      { id: "dash",    label: "Dodge / Dash", keys: ["ShiftLeft", "ShiftRight"], pad: 5 },
      { id: "block",   label: "Guard / Parry", keys: ["KeyI", "ControlLeft"],    pad: 4 },
    ],
    brawl: [
      { id: "left",    label: "Move Left",    keys: ["ArrowLeft", "KeyA"],       pad: 14, stick: "x-" },
      { id: "right",   label: "Move Right",   keys: ["ArrowRight", "KeyD"],      pad: 15, stick: "x+" },
      { id: "down",    label: "Drop / Down",  keys: ["ArrowDown", "KeyS"],       pad: 13, stick: "y+" },
      { id: "jump",    label: "Jump (x2)",    keys: ["Space", "ArrowUp", "KeyW"],pad: 0 },
      { id: "light",   label: "Light Attack", keys: ["KeyE"],                    pad: 2 },
      { id: "heavy",   label: "Heavy Attack", keys: ["KeyQ"],                    pad: 3 },
      { id: "special", label: "Special Move", keys: ["KeyC"],                    pad: 1 },
      { id: "shield",  label: "Guard / Shield", keys: ["ShiftLeft", "ShiftRight"], pad: 4 },
    ],
    fighter: [
      { id: "left",    label: "Move Left / Back",  keys: ["ArrowLeft", "KeyA"],        pad: 14, stick: "x-" },
      { id: "right",   label: "Move Right / Fwd",  keys: ["ArrowRight", "KeyD"],       pad: 15, stick: "x+" },
      { id: "up",      label: "Jump / Up",         keys: ["ArrowUp", "KeyW", "Space"], pad: 12, stick: "y-" },
      { id: "down",    label: "Crouch / Down",     keys: ["ArrowDown", "KeyS"],        pad: 13, stick: "y+" },
      { id: "light",   label: "Light Attack",      keys: ["KeyJ", "KeyE", "KeyZ"],     pad: 2 },
      { id: "heavy",   label: "Heavy Attack",      keys: ["KeyK", "KeyQ", "KeyX"],     pad: 3 },
      { id: "special", label: "Special Move",      keys: ["KeyL", "KeyC"],             pad: 1 },
      { id: "throw",   label: "Throw (A)",         keys: ["KeyG", "KeyV"],             pad: 0 },
      { id: "super",   label: "Super Art",         keys: ["KeyF", "KeyR"],             pad: 5 },
      { id: "block",   label: "Guard / Block",     keys: ["ShiftLeft", "ShiftRight"],  pad: 4 },
    ],
    bomber: [
      { id: "up",       label: "Move Up",      keys: ["ArrowUp", "KeyW"],         pad: 12, stick: "y-" },
      { id: "down",     label: "Move Down",    keys: ["ArrowDown", "KeyS"],       pad: 13, stick: "y+" },
      { id: "left",     label: "Move Left",    keys: ["ArrowLeft", "KeyA"],       pad: 14, stick: "x-" },
      { id: "right",    label: "Move Right",   keys: ["ArrowRight", "KeyD"],      pad: 15, stick: "x+" },
      { id: "bomb",     label: "Place Bomb",   keys: ["Space"],                   pad: 0 },
      { id: "ability",  label: "Hero Ability", keys: ["KeyC", "KeyX"],            pad: 1 },
      { id: "throw",    label: "Throw Bomb",   keys: ["KeyE", "ShiftLeft", "ShiftRight"], pad: 2 },
      { id: "detonate", label: "Detonate",     keys: ["KeyQ", "KeyR"],            pad: 3 },
      { id: "line",     label: "Bomb Line",    keys: ["KeyF"],                    pad: 5 },
    ],
  };

  const PAD_LABELS = {
    0: "A / Cross", 1: "B / Circle", 2: "X / Square", 3: "Y / Triangle",
    4: "LB / L1", 5: "RB / R1", 6: "LT / L2", 7: "RT / R2",
    8: "Select", 9: "Start", 10: "L3", 11: "R3",
    12: "D-Up", 13: "D-Down", 14: "D-Left", 15: "D-Right",
  };

  function keyLabel(code) {
    if (!code) return "—";
    if (code.startsWith("Key")) return code.slice(3);
    if (code.startsWith("Digit")) return code.slice(5);
    if (code === "ArrowUp") return "▲";
    if (code === "ArrowDown") return "▼";
    if (code === "ArrowLeft") return "◀";
    if (code === "ArrowRight") return "▶";
    if (code === "ShiftLeft" || code === "ShiftRight") return "Shift";
    if (code === "ControlLeft" || code === "ControlRight") return "Ctrl";
    if (code === "AltLeft" || code === "AltRight") return "Alt";
    return code;
  }

  function padLabel(idx) {
    if (idx === null || idx === undefined || idx < 0) return "—";
    return PAD_LABELS[idx] || `Btn ${idx}`;
  }

  function loadAll() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"); }
    catch { return {}; }
  }
  function saveAll(data) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }
    catch {}
  }

  let custom = loadAll();
  // Controller layout v2: light = X/Square, heavy = Y/Triangle, special = B/Circle (and A/Cross = jump in Fighter).
  // Older saves stored a pad button for every action, so drop those for these actions once; keyboard binds stay.
  const PAD_LAYOUT = 3;
  function migratePadLayout() {
    if (custom.__padLayout === PAD_LAYOUT) return;
    for (const g of Object.keys(custom)) {
      if (g.startsWith("__") || !custom[g] || typeof custom[g] !== "object") continue;
      for (const id of ["light", "heavy", "special", "jump", "throw"]) {
        if (custom[g][id]) delete custom[g][id].pad;
      }
    }
    custom.__padLayout = PAD_LAYOUT;
    saveAll(custom);
  }
  migratePadLayout();

  function getBinds(gameId) {
    const defs = DEFAULTS[gameId] || [];
    const saved = custom[gameId] || {};
    return defs.map((d) => ({
      ...d,
      keys: Array.isArray(saved[d.id]?.keys) ? saved[d.id].keys : d.keys.slice(),
      pad: saved[d.id]?.pad !== undefined ? saved[d.id].pad : d.pad,
      alias: saved[d.id]?.pad !== undefined ? undefined : d.alias,
    }));
  }

  function setKeyBind(gameId, actionId, code) {
    if (!custom[gameId]) custom[gameId] = {};
    const cur = getBinds(gameId).find((b) => b.id === actionId);
    custom[gameId][actionId] = { keys: [code], pad: cur ? cur.pad : -1 };
    saveAll(custom);
  }

  function setPadBind(gameId, actionId, btnIdx) {
    if (!custom[gameId]) custom[gameId] = {};
    const cur = getBinds(gameId).find((b) => b.id === actionId);
    custom[gameId][actionId] = { keys: cur ? cur.keys : [], pad: btnIdx };
    saveAll(custom);
  }

  function resetBinds(gameId) {
    delete custom[gameId];
    saveAll(custom);
  }

  function isBoundKey(gameId, code) {
    return getBinds(gameId).some((b) => b.keys.includes(code));
  }

  // Several devices can show up as "gamepads" (virtual pads, Steam Input, mice or keyboards that
  // expose buttons). Take the first real controller, but follow whichever one is actually being used.
  let stickyPad = -1;
  function padHasInput(g) {
    const dp = dpadOf(g);
    return dp.up || dp.down || dp.left || dp.right || g.buttons.some((b) => b && b.pressed) || Math.abs(g.axes[0] || 0) > 0.5 || Math.abs(g.axes[1] || 0) > 0.5;
  }
  // Some web views (Lodestone's own on Linux) show the page no controllers at all. Beacon then reads them
  // itself and the page asks /api/pad, so everything below still sees a normal Gamepad-shaped object.
  let nativePad = null;
  // Saves (coins, unlocks, binds) live on disk through /api/store: the page's own storage is lost whenever Beacon
  // restarts on a new port.
  const origSet = Storage.prototype.setItem;
  let storeReady = false;
  const storeToken = () => (typeof TOKEN !== "undefined" ? TOKEN : "");
  function pushKey(k, v) {
    const t = storeToken();
    if (!t) return;
    fetch("/api/store", { method: "POST", headers: { "x-beacon-token": t, "content-type": "application/json" }, body: JSON.stringify({ key: k, value: v }) }).catch(() => {});
  }
  Storage.prototype.setItem = function (k, v) {
    origSet.call(this, k, v);
    if (this === window.localStorage && storeReady && String(k).startsWith("beacon_")) pushKey(k, String(v));
  };
  async function syncStore() {
    const t = storeToken();
    if (!t) { setTimeout(syncStore, 500); return; }
    try {
      const r = await fetch("/api/store", { headers: { "x-beacon-token": t } });
      const body = r.ok ? await r.json() : null;
      const data = body ? (body.data || {}) : null;
      if (body && body.nightly) window.BeaconNightly = true;
      if (data) {
        for (const [k, v] of Object.entries(data)) origSet.call(localStorage, k, v);
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k.startsWith("beacon_") && !(k in data)) pushKey(k, localStorage.getItem(k));
        }
        storeReady = true;
        window.dispatchEvent(new Event("beacon-store-ready"));
      } else setTimeout(syncStore, 2000);
    } catch { setTimeout(syncStore, 2000); }
  }
  syncStore();

  let nativeEmpty = 0;
  function nativeAsGamepad(p) {
    const btn = (v) => ({ pressed: v > 0.5, touched: v > 0.05, value: v });
    return { id: p.id, index: 1000, connected: true, mapping: "standard", buttons: p.buttons.map(btn), axes: p.axes, native: true };
  }
  async function pollNative() {
    let wait = 500;
    try {
      const browserSees = navigator.getGamepads && [...navigator.getGamepads()].some((g) => g && g.connected);
      const token = typeof TOKEN !== "undefined" ? TOKEN : "";
      if (!browserSees && token) {
        const r = await fetch("/api/pad", { headers: { "x-beacon-token": token } });
        const j = r.ok ? await r.json() : { pads: [] };
        const list = (j.pads || []).filter((p) => p.buttons && p.buttons.length >= 4);
        // The pad being pressed wins, like the browser ones; otherwise the first.
        const used = list.find((p) => p.buttons.some((v) => v > 0.5) || Math.abs(p.axes[0]) > 0.5 || Math.abs(p.axes[1]) > 0.5) || list[0];
        nativePad = used ? nativeAsGamepad(used) : null;
        nativeEmpty = used ? 0 : nativeEmpty + 1;
        wait = used ? 16 : (nativeEmpty > 10 ? 1000 : 250);
      } else {
        nativePad = null;
      }
    } catch { nativePad = null; wait = 1000; }
    setTimeout(pollNative, wait);
  }

  function activeGamepad() {
    const list = navigator.getGamepads ? navigator.getGamepads() : [];
    const pads = [];
    for (let i = 0; i < list.length; i++) {
      if (list[i] && list[i].connected && list[i].buttons.length >= 4) pads.push(list[i]);
    }
    if (!pads.length) { stickyPad = -1; return nativePad; }
    const used = pads.find((g) => g.index === stickyPad && padHasInput(g)) || pads.find(padHasInput);
    if (used) stickyPad = used.index;
    return pads.find((g) => g.index === stickyPad) || pads.find((g) => g.mapping === "standard") || pads[0];
  }

  // The D-pad. Standard pads give it as buttons 12-15 (Beacon's own reader folds hats into those too).
  // Xbox One / Series X pads on Linux (xpad, xpadneo, Bluetooth HID) often report the D-pad as hat axes:
  // axes[6] & axes[7] (8-axis USB/BT), axes[4] & axes[5] (6-axis non-standard BT), or single-axis hat on axes[9].
  function dpadOf(gp) {
    const out = { up: false, down: false, left: false, right: false };
    if (!gp) return out;
    const bt = (i) => !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.5));
    out.up = bt(12); out.down = bt(13); out.left = bt(14); out.right = bt(15);
    const hasBtnDpad = out.up || out.down || out.left || out.right;
    if (!hasBtnDpad && gp.axes) {
      const a = gp.axes;
      if (a.length > 9 && typeof a[9] === "number" && a[9] > -1.05 && a[9] < 1.05) {
        const i = Math.round((a[9] + 1) / (2 / 7)); // 0 up, then clockwise in 45 degree steps
        if (i >= 0 && i <= 7) {
          if ([7, 0, 1].includes(i)) out.up = true;
          if ([1, 2, 3].includes(i)) out.right = true;
          if ([3, 4, 5].includes(i)) out.down = true;
          if ([5, 6, 7].includes(i)) out.left = true;
        }
      } else if (a.length >= 8) {
        // 8-axis Xbox One / xpad / xpadneo layout: axes[6] = HAT0X, axes[7] = HAT0Y (even when browser tags mapping="standard")
        if (a[6] < -0.5) out.left = true;
        if (a[6] > 0.5) out.right = true;
        if (a[7] < -0.5) out.up = true;
        if (a[7] > 0.5) out.down = true;
      } else if (gp.mapping !== "standard" && a.length === 6) {
        // 6-axis non-standard Bluetooth HID layout: axes[4] = HAT0X, axes[5] = HAT0Y (snap to -1/0/+1)
        if (a[4] < -0.75) out.left = true;
        if (a[4] > 0.75) out.right = true;
        if (a[5] < -0.75) out.up = true;
        if (a[5] > 0.75) out.down = true;
      }
    }
    return out;
  }

  // Per-game previous button state for clean edge-triggered presses
  const prevState = {};

  function poll(gameId, heldKeys, consume = true) {
    const binds = getBinds(gameId);
    const gp = activeGamepad();
    if (!prevState[gameId]) prevState[gameId] = { pad: {}, key: {} };
    const prev = prevState[gameId];

    const held = {};
    const pressed = {};
    let padActive = false;

    const ax = gp && gp.axes ? (gp.axes[0] || 0) : 0;
    const ay = gp && gp.axes ? (gp.axes[1] || 0) : 0;
    const dp = dpadOf(gp);
    if (Math.abs(ax) > STICK_DEADZONE || Math.abs(ay) > STICK_DEADZONE) padActive = true;

    for (const b of binds) {
      const kDown = b.keys.some((code) => heldKeys && heldKeys.has(code));
      let pDown = false;
      if (gp && b.pad >= 0 && gp.buttons[b.pad]) {
        pDown = !!gp.buttons[b.pad].pressed || gp.buttons[b.pad].value > 0.5;
      }
      // Optional second button (some pads report the triggers as axes, so the stick click is the main one)
      if (!pDown && gp && b.alias !== undefined && gp.buttons[b.alias]) {
        pDown = !!gp.buttons[b.alias].pressed || gp.buttons[b.alias].value > 0.5;
      }
      if (b.stick === "x-" && ax < -STICK_DEADZONE) pDown = true;
      if (b.stick === "x+" && ax > STICK_DEADZONE) pDown = true;
      if (b.stick === "y-" && ay < -STICK_DEADZONE) pDown = true;
      if (b.stick === "y+" && ay > STICK_DEADZONE) pDown = true;
      // The D-pad always moves, whatever the movement binds are set to.
      if ((b.id === "up" && dp.up) || (b.id === "down" && dp.down) || (b.id === "left" && dp.left) || (b.id === "right" && dp.right)) pDown = true;
      if (pDown) padActive = true;

      const kEdge = kDown && !prev.key[b.id];
      const pEdge = pDown && !prev.pad[b.id];
      held[b.id] = kDown || pDown;
      pressed[b.id] = kEdge || pEdge;

      if (consume) {
        prev.key[b.id] = kDown;
        prev.pad[b.id] = pDown;
      }
    }

    return { held, pressed, hasGamepad: !!gp, padActive };
  }

  function clear(gameId) {
    delete prevState[gameId];
  }

  function summaryHtml(gameId) {
    const binds = getBinds(gameId);
    const parts = binds
      .filter((b) => !["up", "down", "left", "right"].includes(b.id))
      .map((b) => `<b>${b.label}:</b> ${[...new Set(b.keys.map(keyLabel))].join("/")}`);
    const gp = activeGamepad();
    const gpTag = gp ? ` · <span class="bi-pad-on">🎮 Controller Ready</span>` : ` · 🎮 Controller Supported`;
    return `<b>Move:</b> WASD / Arrows · ${parts.join(" · ")}${gpTag}`;
  }

  // ---- Interactive Rebinding Modal ----
  let modalEl = null;
  let listenState = null; // { gameId, actionId, mode: "key" | "pad" }
  let padPollRaf = null;

  function closeModal() {
    listenState = null;
    if (padPollRaf) { cancelAnimationFrame(padPollRaf); padPollRaf = null; }
    window.removeEventListener("keydown", onCaptureKey, true);
    if (modalEl) { modalEl.remove(); modalEl = null; }
  }

  function onCaptureKey(e) {
    if (!listenState || listenState.mode !== "key") return;
    e.preventDefault();
    e.stopPropagation();
    if (e.code !== "Escape") {
      setKeyBind(listenState.gameId, listenState.actionId, e.code);
    }
    const cb = listenState.onUpdate;
    const gid = listenState.gameId;
    listenState = null;
    renderModal(gid, cb);
  }

  function pollPadCapture() {
    if (!modalEl) return;
    const gp = activeGamepad();
    const status = modalEl.querySelector("#bi-pad-status");
    if (status) {
      const raw = navigator.getGamepads ? [...navigator.getGamepads()].filter((g) => g && g.connected) : [];
      const down = gp ? gp.buttons.map((b, i) => (b && b.pressed ? i : -1)).filter((i) => i >= 0).join(",") : "";
      status.textContent = gp
        ? `🎮 Connected${gp.native ? " (read by Beacon)" : ""}: ${gp.id.slice(0, 42)} · mapping: ${gp.mapping || "none (non-standard)"} · pressed: ${down || "-"}`
        : `🎮 No controller detected (press any button on your gamepad). This window sees ${raw.length} device(s)${typeof navigator.getGamepads !== "function" ? ", and its web engine has no gamepad support" : ""}.`;
      status.className = gp ? "bi-status bi-pad-on" : "bi-status muted";
    }
    if (listenState && listenState.mode === "pad" && gp) {
      for (let i = 0; i < gp.buttons.length; i++) {
        const b = gp.buttons[i];
        if (b && (b.pressed || b.value > 0.6)) {
          const cb = listenState.onUpdate;
          const gid = listenState.gameId;
          setPadBind(gid, listenState.actionId, i);
          listenState = null;
          renderModal(gid, cb);
          break;
        }
      }
    }
    padPollRaf = requestAnimationFrame(pollPadCapture);
  }

  function renderModal(gameId, onUpdate) {
    if (!modalEl) return;
    const binds = getBinds(gameId);
    const titles = { streets: "Beacon Streets", brawl: "Beacon Brawl", bomber: "Beacon Bombers" };
    modalEl.innerHTML = `
      <div class="bi-dialog">
        <div class="bi-head">
          <h3>🎮 Controls — ${titles[gameId] || gameId}</h3>
          <button type="button" class="ghost" id="bi-close">✕</button>
        </div>
        <div id="bi-pad-status" class="bi-status muted">Checking controller...</div>
        <p class="muted m-0 bi-hint">Click any Key or Controller button to rebind (press <b>Esc</b> to cancel). Left Stick &amp; D-Pad always work for movement.</p>
        <div class="bi-table">
          <div class="bi-row bi-th"><span>Action</span><span>Keyboard</span><span>Controller</span></div>
          ${binds.map((b) => {
            const lk = listenState && listenState.actionId === b.id && listenState.mode === "key";
            const lp = listenState && listenState.actionId === b.id && listenState.mode === "pad";
            return `<div class="bi-row">
              <span class="bi-act">${b.label}</span>
              <button type="button" class="bi-bind ${lk ? "bi-wait" : ""}" data-bind-key="${b.id}">${lk ? "Press key..." : b.keys.map(keyLabel).join(" / ")}</button>
              <button type="button" class="bi-bind ${lp ? "bi-wait" : ""}" data-bind-pad="${b.id}">${lp ? "Press button..." : padLabel(b.pad)}</button>
            </div>`;
          }).join("")}
        </div>
        <div class="bi-foot">
          <button type="button" class="ghost" id="bi-reset">Reset Defaults</button>
          <span class="grow"></span>
          <button type="button" class="primary" id="bi-done">Done</button>
        </div>
      </div>`;

    modalEl.querySelector("#bi-close").onclick = () => { closeModal(); onUpdate?.(); };
    modalEl.querySelector("#bi-done").onclick = () => { closeModal(); onUpdate?.(); };
    modalEl.querySelector("#bi-reset").onclick = () => {
      listenState = null;
      resetBinds(gameId);
      renderModal(gameId, onUpdate);
      onUpdate?.();
    };
    modalEl.querySelectorAll("[data-bind-key]").forEach((btn) => {
      btn.onclick = () => {
        listenState = { gameId, actionId: btn.dataset.bindKey, mode: "key", onUpdate };
        renderModal(gameId, onUpdate);
      };
    });
    modalEl.querySelectorAll("[data-bind-pad]").forEach((btn) => {
      btn.onclick = () => {
        listenState = { gameId, actionId: btn.dataset.bindPad, mode: "pad", onUpdate };
        renderModal(gameId, onUpdate);
      };
    });
  }

  function openModal(gameId, onUpdate) {
    closeModal();
    modalEl = document.createElement("div");
    modalEl.className = "bi-backdrop";
    modalEl.addEventListener("click", (e) => { if (e.target === modalEl) { closeModal(); onUpdate?.(); } });
    document.body.appendChild(modalEl);
    window.addEventListener("keydown", onCaptureKey, true);
    renderModal(gameId, onUpdate);
    padPollRaf = requestAnimationFrame(pollPadCapture);
  }


  // ---- Controller navigation for menus and dialogs ----
  // D-pad / left stick moves between buttons, A (0) presses, B (1) goes back (the dialog's close or [data-pad-back]),
  // left/right on a slider changes it. Works on any open dialog (.bi-backdrop) or game overlay (.bomber-overlay).
  const nav = { prev: {}, last: 0, raf: 0, cur: null };
  function navRoot() {
    const dialogs = document.querySelectorAll(".bi-backdrop");
    if (dialogs.length) return dialogs[dialogs.length - 1];
    const ov = [...document.querySelectorAll(".bomber-overlay:not(.hidden)")].find((o) => o.getBoundingClientRect().width > 0);
    return ov || null;
  }
  function navItems(root) {
    return [...root.querySelectorAll("button:not([disabled]), input[type=range]:not([disabled])")].filter((el) => {
      const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2;
    });
  }
  function navMove(root, dx, dy) {
    const items = navItems(root); if (!items.length) return;
    let cur = nav.cur && root.contains(nav.cur) && items.includes(nav.cur) ? nav.cur : null;
    if (!cur) { setFocus(items.find((e) => e.classList.contains("primary")) || items[0]); return; }
    const c = cur.getBoundingClientRect(), cx = c.left + c.width / 2, cy = c.top + c.height / 2;
    let best = null, bestScore = Infinity;
    for (const el of items) {
      if (el === cur) continue;
      const r = el.getBoundingClientRect(), ex = r.left + r.width / 2 - cx, ey = r.top + r.height / 2 - cy;
      const along = dx ? ex * dx : ey * dy, across = dx ? Math.abs(ey) : Math.abs(ex);
      if (along <= 4) continue;
      const score = along + across * 2.2;
      if (score < bestScore) { bestScore = score; best = el; }
    }
    if (best) setFocus(best);
  }
  function setFocus(el) {
    if (nav.cur && nav.cur !== el) nav.cur.classList.remove("pad-focus");
    nav.cur = el; if (!el) return;
    el.classList.add("pad-focus");
    try { el.focus({ preventScroll: true }); } catch {}
    try { el.scrollIntoView({ block: "nearest", inline: "nearest" }); } catch {}
  }
  function navTick(now) {
    nav.raf = requestAnimationFrame(navTick);
    const gp = activeGamepad(); const root = navRoot();
    if (!gp || !root || listenState) { if (nav.cur && (!root || !gp)) { nav.cur.classList.remove("pad-focus"); nav.cur = null; } nav.prev = {}; return; }
    const b = (i) => !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.5));
    const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
    const dpn = dpadOf(gp);
    const dirs = { left: dpn.left || ax < -0.55, right: dpn.right || ax > 0.55, up: dpn.up || ay < -0.55, down: dpn.down || ay > 0.55 };
    for (const k of Object.keys(dirs)) {
      const down = dirs[k], was = nav.prev[k];
      // fire on press, then repeat while held
      if (down && (!was || now - (nav.prev[k + "At"] || 0) > (nav.prev[k + "Rep"] ? 140 : 380))) {
        nav.prev[k + "Rep"] = !!was; nav.prev[k + "At"] = now;
        if (nav.cur && nav.cur.type === "range" && (k === "left" || k === "right")) {
          const r = nav.cur, step = Number(r.step) || 1, v = Number(r.value) + (k === "right" ? step : -step);
          r.value = String(Math.min(Number(r.max), Math.max(Number(r.min), v)));
          r.dispatchEvent(new Event("input", { bubbles: true })); r.dispatchEvent(new Event("change", { bubbles: true }));
        } else navMove(root, k === "right" ? 1 : k === "left" ? -1 : 0, k === "down" ? 1 : k === "up" ? -1 : 0);
      }
      if (!down) { nav.prev[k + "Rep"] = false; }
      nav.prev[k] = down;
    }
    const a = b(0), back = b(1);
    if (a && !nav.prev.a) {
      const items = navItems(root);
      const el = nav.cur && items.includes(nav.cur) ? nav.cur : null;
      if (el) el.click(); else navMove(root, 0, 0);
    }
    if (back && !nav.prev.back) {
      const el = root.querySelector("[data-pad-back], #bi-done, #bi-close, #bm-done, #bm-close, #bc-close");
      if (el) el.click();
    }
    nav.prev.a = a; nav.prev.back = back;
  }
  function startNav() { if (!nav.raf) nav.raf = requestAnimationFrame(navTick); }
  // Rising edge of the Start button (pad button 9), for pause / resume in games.
  let startPrev = false;
  function padStart() {
    const gp = activeGamepad(); const d = !!(gp && gp.buttons[9] && gp.buttons[9].pressed);
    const edge = d && !startPrev; startPrev = d; return edge;
  }

  // Rising edge of any pad button, tracked per caller name (used for dialogue advance / skip).
  const edgePrev = {};
  function padEdge(name, idx) {
    const gp = activeGamepad(); const d = !!(gp && gp.buttons[idx] && (gp.buttons[idx].pressed || gp.buttons[idx].value > 0.5));
    const edge = d && !edgePrev[name]; edgePrev[name] = d; return edge;
  }

  window.BeaconInput = {
    getBinds, isBoundKey, poll, clear, summaryHtml, openModal, closeModal, resetBinds,
    isOpen: () => !!modalEl, padStart, padEdge, activeGamepad,
  };
  startNav();
  pollNative();
})();
