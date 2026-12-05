// BeaconSfx — 32-Bit Arcade FM Synth, Drum Machine & Audio Mixer for Beacon Games.
(function () {
  const MUTE_KEY = "beacon_game_sfx_muted";
  const VOL_KEY = "beacon_game_audio_v1";

  let ac = null;
  let masterGain = null;
  let sfxGain = null;
  let bgmGain = null;
  let noiseBuf = null;
  let muted = false;
  let sfxVol = 0.75;
  let bgmVol = 0.35;

  try {
    muted = localStorage.getItem(MUTE_KEY) === "1";
    const saved = JSON.parse(localStorage.getItem(VOL_KEY) || "{}");
    if (typeof saved.sfx === "number") sfxVol = Math.max(0, Math.min(1, saved.sfx));
    if (typeof saved.bgm === "number") bgmVol = Math.max(0, Math.min(1, saved.bgm));
  } catch {}

  let bgmTimer = null;
  let bgmStep = 0;
  let bgmMode = null;

  function saveVol() {
    try {
      localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
      localStorage.setItem(VOL_KEY, JSON.stringify({ sfx: sfxVol, bgm: bgmVol }));
    } catch {}
  }

  function applyGains() {
    if (!ac || !masterGain) return;
    masterGain.gain.setValueAtTime(muted ? 0 : 0.42, ac.currentTime);
    sfxGain.gain.setValueAtTime(sfxVol, ac.currentTime);
    bgmGain.gain.setValueAtTime(bgmVol, ac.currentTime);
  }

  function ensureCtx() {
    if (muted) return null;
    if (!ac) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      ac = new Ctx();
      masterGain = ac.createGain();
      sfxGain = ac.createGain();
      bgmGain = ac.createGain();
      sfxGain.connect(masterGain);
      bgmGain.connect(masterGain);
      masterGain.connect(ac.destination);
      applyGains();
    }
    if (ac.state === "suspended") ac.resume().catch(() => {});
    if (!noiseBuf && ac) {
      const len = Math.floor(ac.sampleRate * 0.65);
      noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    return ac;
  }

  function tone(type, f0, f1, dur, vol = 0.25, delay = 0, bus = "sfx") {
    const c = ensureCtx();
    if (!c) return;
    const t0 = c.currentTime + delay;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), t0);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + Math.min(0.01, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(bus === "bgm" ? bgmGain : sfxGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  // 2-Operator FM Synth Voice (punchy 32-bit arcade bass & glossy leads)
  function fmTone(freq, modRatio, modIdx, dur, vol = 0.2, delay = 0, bus = "bgm") {
    const c = ensureCtx();
    if (!c || freq <= 0) return;
    const t0 = c.currentTime + delay;
    const car = c.createOscillator();
    const mod = c.createOscillator();
    const modG = c.createGain();
    const g = c.createGain();
    car.type = "sine";
    mod.type = "sine";
    car.frequency.setValueAtTime(freq, t0);
    mod.frequency.setValueAtTime(freq * modRatio, t0);
    modG.gain.setValueAtTime(freq * modIdx, t0);
    modG.gain.exponentialRampToValueAtTime(Math.max(1, freq * modIdx * 0.15), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    mod.connect(modG);
    modG.connect(car.frequency);
    car.connect(g);
    g.connect(bus === "bgm" ? bgmGain : sfxGain);
    car.start(t0); mod.start(t0);
    car.stop(t0 + dur + 0.02); mod.stop(t0 + dur + 0.02);
  }

  function noise(dur, freq, q, vol = 0.28, delay = 0, type = "bandpass", bus = "sfx") {
    const c = ensureCtx();
    if (!c || !noiseBuf) return;
    const t0 = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    const flt = c.createBiquadFilter();
    flt.type = type;
    flt.frequency.setValueAtTime(freq, t0);
    flt.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(bus === "bgm" ? bgmGain : sfxGain);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  function drumKick(vol = 0.28) {
    tone("sine", 148, 38, 0.13, vol, 0, "bgm");
    noise(0.02, 2400, 1.0, vol * 0.25, 0, "highpass", "bgm");
  }
  function drumSnare(vol = 0.2) {
    tone("triangle", 210, 95, 0.08, vol * 0.7, 0, "bgm");
    noise(0.11, 2200, 0.8, vol, 0, "highpass", "bgm");
  }
  function drumHat(open = false, vol = 0.08) {
    noise(open ? 0.12 : 0.035, 8200, 1.2, vol, 0, "highpass", "bgm");
  }

  const sfx = {
    click() { fmTone(740, 2, 0.6, 0.045, 0.14, 0, "sfx"); },
    unlock() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => fmTone(f, 2, 1.1, 0.14, 0.2, i * 0.06, "sfx")); },
    start() {
      [392, 523.25, 659.25, 783.99].forEach((f, i) => fmTone(f, 1.5, 1.4, i === 3 ? 0.3 : 0.11, 0.22, i * 0.08, "sfx"));
    },
    win() {
      [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5].forEach((f, i) =>
        fmTone(f, 2, 1.2, i === 5 ? 0.42 : 0.12, 0.24, i * 0.09, "sfx")
      );
    },
    lose() {
      [392, 349.23, 311.13, 233.08].forEach((f, i) => fmTone(f, 1.5, 1.8, 0.2, 0.18, i * 0.12, "sfx"));
    },
    jump(isDouble = false) {
      const b = isDouble ? 360 : 230;
      tone("triangle", b, b * 2.15, 0.11, 0.2);
      noise(0.05, 1800, 1.2, 0.08);
    },
    dash() {
      noise(0.14, 1400, 0.7, 0.24);
      tone("sine", 420, 160, 0.12, 0.16);
    },
    light() {
      noise(0.08, 2500, 1.4, 0.22);
      fmTone(520, 2.5, 1.2, 0.07, 0.14, 0, "sfx");
    },
    heavy() {
      noise(0.16, 980, 0.9, 0.34);
      tone("sawtooth", 230, 74, 0.17, 0.24);
      fmTone(180, 3, 2.0, 0.14, 0.18, 0, "sfx");
    },
    special() {
      fmTone(340, 2.5, 2.6, 0.22, 0.24, 0, "sfx");
      tone("sawtooth", 300, 1040, 0.2, 0.18);
      noise(0.24, 1750, 0.85, 0.28, 0.03);
    },
    hit(heavy = false, combo = 0) {
      const pitch = 1 + Math.min(combo || 0, 12) * 0.04;
      tone("sine", (heavy ? 165 : 215) * pitch, 42, heavy ? 0.19 : 0.11, heavy ? 0.44 : 0.32);
      noise(heavy ? 0.15 : 0.08, (heavy ? 880 : 1550) * pitch, 0.8, heavy ? 0.4 : 0.28);
      if (heavy) fmTone(120 * pitch, 2.2, 2.4, 0.12, 0.22, 0, "sfx");
    },
    shield() {
      fmTone(980, 2, 1.5, 0.1, 0.22, 0, "sfx");
      tone("triangle", 660, 520, 0.08, 0.14);
    },
    bossWarn() {
      for (let i = 0; i < 3; i++) {
        tone("sawtooth", 440, 660, 0.18, 0.22, i * 0.24);
        tone("sawtooth", 660, 440, 0.16, 0.18, i * 0.24 + 0.12);
      }
    },
    ko() {
      tone("sawtooth", 180, 30, 0.5, 0.38);
      noise(0.46, 520, 0.6, 0.46, 0, "lowpass");
      fmTone(880, 2, 1.8, 0.34, 0.2, 0.04, "sfx");
    },
    crate() {
      noise(0.12, 1200, 1.0, 0.28);
      tone("triangle", 190, 75, 0.1, 0.24);
      [587.33, 880].forEach((f, i) => fmTone(f, 2, 0.8, 0.09, 0.16, i * 0.05, "sfx"));
    },
    cardSlide() { noise(0.09, 3200, 0.9, 0.16, 0, "highpass"); tone("triangle", 900, 420, 0.05, 0.05); },
    cardFlip() { noise(0.045, 5200, 1.4, 0.18, 0, "highpass"); tone("triangle", 340, 180, 0.05, 0.1, 0.02); },
    chip() { fmTone(2100, 3.1, 0.7, 0.05, 0.14, 0, "sfx"); fmTone(2650, 3.1, 0.6, 0.06, 0.11, 0.045, "sfx"); },
    bust() { tone("sine", 150, 38, 0.32, 0.42); noise(0.2, 380, 0.7, 0.34, 0, "lowpass"); tone("sawtooth", 220, 90, 0.26, 0.14, 0.06); },
    allin() {
      [196, 293.66, 392, 587.33].forEach((f, i) => tone("sawtooth", f, f * 1.01, i === 3 ? 0.4 : 0.1, 0.2, i * 0.07));
      noise(0.5, 1100, 0.6, 0.18, 0.2);
    },
    hazard() { tone("square", 680, 420, 0.1, 0.12); },
    bomb() { tone("sine", 190, 74, 0.11, 0.28); },
    explode() {
      tone("sine", 130, 26, 0.36, 0.42);
      noise(0.38, 460, 0.5, 0.44, 0, "lowpass");
    },
    pickup() {
      [587.33, 783.99, 1174.66].forEach((f, i) => fmTone(f, 2, 0.9, 0.1, 0.2, i * 0.045, "sfx"));
    },
    ability() {
      fmTone(460, 2.5, 2.0, 0.18, 0.22, 0, "sfx");
      tone("triangle", 620, 1480, 0.14, 0.14, 0.04);
    },
  };

  // 32-Bit Arcade Sequencer Tracks (16-step loops with drums + FM bass + lead)
  const TRACKS = {
    rooftop: {
      bpm: 128,
      bass: [110, 0, 110, 130.81, 146.83, 0, 130.81, 98, 110, 0, 110, 146.83, 164.81, 0, 146.83, 130.81],
      lead: [440, 0, 523.25, 0, 659.25, 587.33, 523.25, 0, 440, 0, 392, 440, 523.25, 0, 659.25, 587.33],
      kick: [1,0,0,0, 1,0,0,0, 1,0,1,0, 1,0,0,0],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1],
    },
    volcano: {
      bpm: 134,
      bass: [98, 98, 116.54, 98, 130.81, 0, 116.54, 87.31, 98, 98, 130.81, 146.83, 130.81, 116.54, 98, 87.31],
      lead: [392, 0, 466.16, 523.25, 587.33, 0, 523.25, 466.16, 392, 0, 349.23, 392, 466.16, 523.25, 587.33, 0],
      kick: [1,0,1,0, 1,0,0,1, 1,0,1,0, 1,0,0,0],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,1,0],
    },
    military: {
      bpm: 124,
      bass: [82.41, 0, 82.41, 98, 110, 0, 98, 82.41, 82.41, 0, 110, 123.47, 110, 98, 82.41, 73.42],
      lead: [329.63, 329.63, 0, 392, 440, 0, 392, 329.63, 493.88, 0, 440, 392, 329.63, 0, 293.66, 0],
      kick: [1,0,0,1, 1,0,0,0, 1,0,0,1, 1,0,1,0],
      snare:[0,0,1,0, 1,0,0,1, 0,0,1,0, 1,0,0,1],
    },
    lab: {
      bpm: 132,
      bass: [123.47, 0, 146.83, 123.47, 164.81, 0, 146.83, 110, 123.47, 0, 164.81, 185, 164.81, 146.83, 123.47, 110],
      lead: [493.88, 587.33, 659.25, 0, 739.99, 659.25, 587.33, 493.88, 440, 493.88, 587.33, 0, 659.25, 587.33, 493.88, 0],
      kick: [1,0,0,0, 1,0,1,0, 1,0,0,0, 1,0,1,0],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
    },
    boss: {
      bpm: 146,
      bass: [110, 110, 116.54, 110, 130.81, 110, 146.83, 130.81, 110, 110, 164.81, 146.83, 130.81, 116.54, 110, 98],
      lead: [440, 466.16, 523.25, 466.16, 587.33, 0, 659.25, 587.33, 523.25, 466.16, 440, 523.25, 659.25, 0, 587.33, 523.25],
      kick: [1,1,0,1, 1,0,1,0, 1,1,0,1, 1,0,1,1],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,1,0],
    },
    brawl: {
      bpm: 138,
      bass: [110, 110, 130.81, 110, 146.83, 146.83, 130.81, 98, 110, 110, 130.81, 146.83, 164.81, 146.83, 130.81, 98],
      lead: [440, 0, 523.25, 587.33, 659.25, 0, 587.33, 523.25, 440, 0, 392, 440, 523.25, 587.33, 493.88, 0],
      kick: [1,0,0,1, 1,0,0,0, 1,0,1,0, 1,0,0,0],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1],
    },
    bomber: {
      bpm: 132,
      bass: [130.81, 196, 146.83, 196, 164.81, 196, 146.83, 196, 130.81, 196, 174.61, 196, 164.81, 146.83, 130.81, 98],
      lead: [523.25, 659.25, 783.99, 659.25, 880, 0, 783.99, 0, 698.46, 659.25, 587.33, 659.25, 523.25, 0, 392, 0],
      kick: [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,1,0],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
    },
  };

  function tickBgm() {
    if (muted || !bgmMode || bgmVol <= 0.01) return;
    const c = ensureCtx();
    if (!c || c.state !== "running") return;
    const tr = TRACKS[bgmMode] || TRACKS.brawl;
    const idx = bgmStep % 16;
    if (tr.kick[idx]) drumKick(0.24);
    if (tr.snare[idx]) drumSnare(0.16);
    drumHat(idx % 4 === 2, 0.055);
    if (tr.bass[idx]) fmTone(tr.bass[idx], 1.0, 1.5, 0.14, 0.14, 0, "bgm");
    if (tr.lead[idx]) fmTone(tr.lead[idx], 2.0, 0.9, 0.11, 0.08, 0, "bgm");
    bgmStep++;
  }

  function startBgm(mode = "brawl") {
    const target = TRACKS[mode] ? mode : "brawl";
    if (bgmMode === target && bgmTimer) return;
    stopBgm();
    bgmMode = target;
    bgmStep = 0;
    const tr = TRACKS[target];
    const stepMs = Math.round((60000 / tr.bpm) / 4);
    bgmTimer = setInterval(tickBgm, stepMs);
  }

  function stopBgm() {
    if (bgmTimer) { clearInterval(bgmTimer); bgmTimer = null; }
    bgmMode = null;
  }

  function play(name, arg1, arg2) {
    if (muted) return;
    try { sfx[name]?.(arg1, arg2); } catch {}
  }

  function toggleMute() {
    muted = !muted;
    saveVol();
    applyGains();
    if (!muted) { ensureCtx(); play("click"); }
    return muted;
  }

  // ---- Audio Mixer Modal ----
  let mixerEl = null;
  function closeMixer() { if (mixerEl) { mixerEl.remove(); mixerEl = null; } }
  function openMixer(onUpdate) {
    closeMixer();
    mixerEl = document.createElement("div");
    mixerEl.className = "bi-backdrop";
    mixerEl.addEventListener("click", (e) => { if (e.target === mixerEl) { closeMixer(); onUpdate?.(); } });
    const render = () => {
      mixerEl.innerHTML = `
        <div class="bi-dialog">
          <div class="bi-head">
            <h3>🔊 Beacon Arcade Audio Mixer</h3>
            <button type="button" class="ghost" id="bm-close">✕</button>
          </div>
          <div class="bm-row">
            <label for="bm-bgm"><b>Music Volume</b> <small class="muted">(${Math.round(bgmVol * 100)}%)</small></label>
            <input type="range" id="bm-bgm" min="0" max="100" value="${Math.round(bgmVol * 100)}">
          </div>
          <div class="bm-row">
            <label for="bm-sfx"><b>SFX Volume</b> <small class="muted">(${Math.round(sfxVol * 100)}%)</small></label>
            <input type="range" id="bm-sfx" min="0" max="100" value="${Math.round(sfxVol * 100)}">
          </div>
          <div class="bi-foot">
            <button type="button" class="ghost" id="bm-mute">${muted ? "🔇 Unmute All" : "🔊 Mute All"}</button>
            <button type="button" class="ghost" id="bm-test">⚡ Test SFX</button>
            <span class="grow"></span>
            <button type="button" class="primary" id="bm-done">Done</button>
          </div>
        </div>`;
      mixerEl.querySelector("#bm-close").onclick = () => { closeMixer(); onUpdate?.(); };
      mixerEl.querySelector("#bm-done").onclick = () => { closeMixer(); onUpdate?.(); };
      mixerEl.querySelector("#bm-bgm").oninput = (e) => {
        bgmVol = Number(e.target.value) / 100;
        if (muted && bgmVol > 0) muted = false;
        saveVol(); applyGains();
        e.target.previousElementSibling.querySelector("small").textContent = `(${Math.round(bgmVol * 100)}%)`;
        onUpdate?.();
      };
      mixerEl.querySelector("#bm-sfx").oninput = (e) => {
        sfxVol = Number(e.target.value) / 100;
        if (muted && sfxVol > 0) muted = false;
        saveVol(); applyGains();
        e.target.previousElementSibling.querySelector("small").textContent = `(${Math.round(sfxVol * 100)}%)`;
        onUpdate?.();
      };
      mixerEl.querySelector("#bm-mute").onclick = () => { toggleMute(); render(); onUpdate?.(); };
      mixerEl.querySelector("#bm-test").onclick = () => { play("special"); };
    };
    document.body.appendChild(mixerEl);
    render();
  }

  window.BeaconSfx = {
    play,
    startBgm,
    stopBgm,
    toggleMute,
    openMixer,
    closeMixer,
    isMuted: () => muted,
    label: () => (muted ? "🔇" : "🔊"),
  };
})();
