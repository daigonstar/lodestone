// BeaconSfx — Lightweight zero-asset Web Audio arcade SFX & BGM engine for Beacon games.
(function () {
  const MUTE_KEY = "beacon_game_sfx_muted";
  let ac = null;
  let master = null;
  let noiseBuf = null;
  let muted = false;
  try { muted = localStorage.getItem(MUTE_KEY) === "1"; } catch {}

  let bgmTimer = null;
  let bgmStep = 0;
  let bgmMode = null;

  function ensureCtx() {
    if (muted) return null;
    if (!ac) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      ac = new Ctx();
      master = ac.createGain();
      master.gain.value = 0.36;
      master.connect(ac.destination);
    }
    if (ac.state === "suspended") {
      ac.resume().catch(() => {});
    }
    if (!noiseBuf && ac) {
      const len = Math.floor(ac.sampleRate * 0.6);
      noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    return ac;
  }

  function tone(type, f0, f1, dur, vol = 0.25, delay = 0) {
    const c = ensureCtx();
    if (!c) return;
    const t0 = c.currentTime + delay;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), t0);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + Math.min(0.012, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noise(dur, freq, q, vol = 0.28, delay = 0, type = "bandpass") {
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
    g.connect(master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  const sfx = {
    click() {
      tone("triangle", 640, 880, 0.05, 0.14);
    },
    unlock() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone("triangle", f, f, 0.12, 0.2, i * 0.065));
    },
    start() {
      [392, 523.25, 659.25, 783.99].forEach((f, i) => tone("sawtooth", f, f * 1.01, i === 3 ? 0.28 : 0.1, 0.16, i * 0.09));
    },
    win() {
      [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5].forEach((f, i) =>
        tone("triangle", f, f, i === 5 ? 0.36 : 0.11, 0.22, i * 0.095)
      );
    },
    lose() {
      [392, 349.23, 311.13, 261.63].forEach((f, i) => tone("sawtooth", f, f * 0.96, 0.18, 0.14, i * 0.11));
    },
    jump(isDouble = false) {
      const base = isDouble ? 340 : 220;
      tone("triangle", base, base * 2.1, 0.11, 0.2);
    },
    light() {
      noise(0.09, 2200, 1.4, 0.22);
      tone("triangle", 480, 190, 0.08, 0.14);
    },
    heavy() {
      noise(0.16, 1100, 1.0, 0.32);
      tone("sawtooth", 240, 82, 0.16, 0.22);
    },
    special() {
      tone("sawtooth", 320, 960, 0.18, 0.2);
      tone("triangle", 640, 220, 0.24, 0.18, 0.06);
      noise(0.22, 1600, 0.9, 0.26, 0.03);
    },
    hit(heavy = false) {
      tone("sine", heavy ? 160 : 210, 42, heavy ? 0.18 : 0.11, heavy ? 0.42 : 0.3);
      noise(heavy ? 0.14 : 0.08, heavy ? 900 : 1500, 0.8, heavy ? 0.38 : 0.26);
    },
    shield() {
      tone("sine", 980, 1320, 0.09, 0.2);
      tone("triangle", 660, 520, 0.08, 0.14);
    },
    ko() {
      tone("sawtooth", 180, 32, 0.48, 0.36);
      noise(0.45, 520, 0.6, 0.45, 0, "lowpass");
      tone("triangle", 880, 220, 0.32, 0.18, 0.04);
    },
    crate() {
      noise(0.1, 1300, 1.2, 0.24);
      [587.33, 880].forEach((f, i) => tone("triangle", f, f, 0.1, 0.18, i * 0.05));
    },
    hazard() {
      tone("square", 680, 420, 0.1, 0.12);
    },
    bomb() {
      tone("sine", 190, 78, 0.1, 0.28);
    },
    explode() {
      tone("sine", 130, 28, 0.34, 0.4);
      noise(0.36, 480, 0.5, 0.42, 0, "lowpass");
    },
    pickup() {
      [587.33, 783.99, 1046.5].forEach((f, i) => tone("triangle", f, f, 0.09, 0.2, i * 0.045));
    },
    ability() {
      tone("sine", 420, 1180, 0.16, 0.2);
      tone("triangle", 620, 1480, 0.14, 0.14, 0.04);
    },
  };

  // Subtle retro arcade BGM sequencer (stays gentle underneath voice chat)
  const BRAWL_BASS = [110, 110, 130.81, 110, 146.83, 146.83, 130.81, 98, 110, 110, 130.81, 146.83, 164.81, 146.83, 130.81, 98];
  const BRAWL_LEAD = [440, 0, 523.25, 587.33, 659.25, 0, 587.33, 523.25, 440, 0, 392, 440, 523.25, 587.33, 493.88, 0];
  const BOMBER_BASS = [130.81, 196, 146.83, 196, 164.81, 196, 146.83, 196, 130.81, 196, 174.61, 196, 164.81, 146.83, 130.81, 98];
  const BOMBER_LEAD = [523.25, 659.25, 783.99, 659.25, 880, 0, 783.99, 0, 698.46, 659.25, 587.33, 659.25, 523.25, 0, 392, 0];

  function tickBgm() {
    if (muted || !bgmMode) return;
    const c = ensureCtx();
    if (!c || c.state !== "running") return;
    const idx = bgmStep % 16;
    const isBrawl = bgmMode === "brawl";
    const bass = (isBrawl ? BRAWL_BASS : BOMBER_BASS)[idx];
    const lead = (isBrawl ? BRAWL_LEAD : BOMBER_LEAD)[idx];

    if (bass) tone("triangle", bass, bass, 0.14, 0.085);
    if (lead) tone(isBrawl ? "sawtooth" : "square", lead, lead, 0.1, isBrawl ? 0.032 : 0.028);
    if (idx % 4 === 0) tone("sine", 115, 40, 0.07, 0.11); // kick
    if (idx % 4 === 2) noise(0.04, 3400, 1.5, 0.055);     // hi-hat/snare tick
    bgmStep++;
  }

  function startBgm(mode) {
    if (bgmMode === mode && bgmTimer) return;
    stopBgm();
    bgmMode = mode;
    bgmStep = 0;
    const stepMs = mode === "brawl" ? 155 : 165;
    bgmTimer = setInterval(tickBgm, stepMs);
  }

  function stopBgm() {
    if (bgmTimer) { clearInterval(bgmTimer); bgmTimer = null; }
    bgmMode = null;
  }

  function isMuted() { return muted; }

  function toggleMute() {
    muted = !muted;
    try { localStorage.setItem(MUTE_KEY, muted ? "1" : "0"); } catch {}
    if (!muted) { ensureCtx(); sfx.click(); }
    return muted;
  }

  function label() { return muted ? "🔇" : "🔊"; }

  const unlockAudio = () => {
    if (muted) return;
    const c = ensureCtx();
    if (c && c.state === "suspended") c.resume().catch(() => {});
  };
  window.addEventListener("pointerdown", unlockAudio, { passive: true });
  window.addEventListener("keydown", unlockAudio, { passive: true });

  window.BeaconSfx = { play: (name, ...args) => { try { sfx[name]?.(...args); } catch {} }, startBgm, stopBgm, isMuted, toggleMute, label };
})();
