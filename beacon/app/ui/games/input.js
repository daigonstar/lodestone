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
      { id: "jump",    label: "Jump",         keys: ["Space"],                   pad: 0 },
      { id: "dash",    label: "Dash / Dodge", keys: ["ShiftLeft", "ShiftRight"], pad: 5 },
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

  function getBinds(gameId) {
    const defs = DEFAULTS[gameId] || [];
    const saved = custom[gameId] || {};
    return defs.map((d) => ({
      ...d,
      keys: Array.isArray(saved[d.id]?.keys) ? saved[d.id].keys : d.keys.slice(),
      pad: saved[d.id]?.pad !== undefined ? saved[d.id].pad : d.pad,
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

  function activeGamepad() {
    const list = navigator.getGamepads ? navigator.getGamepads() : [];
    for (let i = 0; i < list.length; i++) {
      if (list[i] && list[i].connected) return list[i];
    }
    return null;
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
    if (Math.abs(ax) > STICK_DEADZONE || Math.abs(ay) > STICK_DEADZONE) padActive = true;

    for (const b of binds) {
      const kDown = b.keys.some((code) => heldKeys && heldKeys.has(code));
      let pDown = false;
      if (gp && b.pad >= 0 && gp.buttons[b.pad]) {
        pDown = !!gp.buttons[b.pad].pressed || gp.buttons[b.pad].value > 0.5;
      }
      if (b.stick === "x-" && ax < -STICK_DEADZONE) pDown = true;
      if (b.stick === "x+" && ax > STICK_DEADZONE) pDown = true;
      if (b.stick === "y-" && ay < -STICK_DEADZONE) pDown = true;
      if (b.stick === "y+" && ay > STICK_DEADZONE) pDown = true;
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
      .map((b) => `<b>${b.label}:</b> ${b.keys.map(keyLabel).join("/")}`);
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
      status.textContent = gp ? `🎮 Connected: ${gp.id.slice(0, 42)}` : "🎮 No controller detected (press any button on your gamepad)";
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

  window.BeaconInput = {
    getBinds, isBoundKey, poll, clear, summaryHtml, openModal, closeModal, resetBinds,
    isOpen: () => !!modalEl,
  };
})();
