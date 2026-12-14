// BeaconSfx — 32-Bit Arcade FM Synth, Drum Machine & Audio Mixer for Beacon Games.
(function () {
  const MUTE_KEY = "beacon_game_sfx_muted";
  const VOL_KEY = "beacon_game_audio_v1";

  let ac = null;
  let masterGain = null;
  let sfxGain = null;
  let bgmGain = null;
  let bgmBus = null;
  let delaySend = null;
  let analyser = null;
  let rainNode = null;
  let rainGain = null;
  let noiseBuf = null;
  let muted = false;
  let sfxVol = 0.75;
  let bgmVol = 0.42;

  try {
    muted = localStorage.getItem(MUTE_KEY) === "1";
    const saved = JSON.parse(localStorage.getItem(VOL_KEY) || "{}");
    if (typeof saved.sfx === "number") sfxVol = Math.max(0, Math.min(1, saved.sfx));
    if (typeof saved.bgm === "number") bgmVol = Math.max(0, Math.min(1, saved.bgm));
  } catch {}

  let bgmTimer = null;
  let bgmStep = 0;
  let bgmNextTime = 0;
  let bgmMode = null;

  function saveVol() {
    try {
      localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
      localStorage.setItem(VOL_KEY, JSON.stringify({ sfx: sfxVol, bgm: bgmVol }));
    } catch {}
  }

  function applyGains() {
    if (!ac || !masterGain) return;
    masterGain.gain.setValueAtTime(muted ? 0 : 0.48, ac.currentTime);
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
      bgmBus = ac.createGain();

      // Warm master music compressor + slapback/echo delay send for studio polish
      const comp = ac.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.008;
      comp.release.value = 0.16;

      const dly = ac.createDelay(1.0);
      dly.delayTime.value = 0.255;
      const dlyFlt = ac.createBiquadFilter();
      dlyFlt.type = "lowpass";
      dlyFlt.frequency.value = 2600;
      const dlyFb = ac.createGain();
      dlyFb.gain.value = 0.34;
      delaySend = ac.createGain();
      delaySend.gain.value = 0.32;

      delaySend.connect(dly);
      dly.connect(dlyFlt);
      dlyFlt.connect(dlyFb);
      dlyFb.connect(dly);
      dlyFlt.connect(bgmBus);

      analyser = ac.createAnalyser();
      analyser.fftSize = 128;

      bgmBus.connect(comp);
      comp.connect(bgmGain);
      sfxGain.connect(masterGain);
      bgmGain.connect(masterGain);
      masterGain.connect(analyser);
      analyser.connect(ac.destination);
      applyGains();
    }
    if (ac.state === "suspended") ac.resume().catch(() => {});
    if (!noiseBuf && ac) {
      const len = Math.floor(ac.sampleRate * 2.0);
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

  // ---- 32-Bit Neo-Kurokawa Multi-Layer Synth Voices (sample-accurate t0) ----
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function playEpiano(midi, dur, vol, t0) {
    const c = ac; if (!c || !midi) return;
    const f = mtof(midi);
    const car = c.createOscillator();
    const mod = c.createOscillator();
    const modG = c.createGain();
    const flt = c.createBiquadFilter();
    const g = c.createGain();
    car.type = "sine";
    mod.type = "sine";
    car.frequency.setValueAtTime(f, t0);
    mod.frequency.setValueAtTime(f * 3.0, t0); // classic DX7 Rhodes tine bell
    modG.gain.setValueAtTime(f * 1.45, t0);
    modG.gain.exponentialRampToValueAtTime(Math.max(1, f * 0.08), t0 + Math.min(0.28, dur));
    flt.type = "lowpass";
    flt.frequency.setValueAtTime(3400, t0);
    flt.frequency.exponentialRampToValueAtTime(950, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * 0.35), t0 + dur * 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    mod.connect(modG); modG.connect(car.frequency);
    car.connect(flt); flt.connect(g);
    g.connect(bgmBus);
    if (delaySend) g.connect(delaySend);
    car.start(t0); mod.start(t0);
    car.stop(t0 + dur + 0.04); mod.stop(t0 + dur + 0.04);
  }

  function playPad(midis, dur, vol, t0) {
    const c = ac; if (!c || !midis?.length) return;
    const flt = c.createBiquadFilter();
    flt.type = "lowpass";
    flt.frequency.setValueAtTime(620, t0);
    flt.frequency.linearRampToValueAtTime(1250, t0 + dur * 0.45);
    flt.frequency.linearRampToValueAtTime(700, t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol / Math.sqrt(midis.length), t0 + Math.min(0.22, dur * 0.25));
    g.gain.setValueAtTime(vol / Math.sqrt(midis.length), t0 + dur * 0.72);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    flt.connect(g); g.connect(bgmBus);
    for (const m of midis) {
      const f = mtof(m);
      for (const det of [-6, 6]) {
        const osc = c.createOscillator();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(f, t0);
        osc.detune.setValueAtTime(det, t0);
        osc.connect(flt);
        osc.start(t0); osc.stop(t0 + dur + 0.05);
      }
    }
  }

  function playBass(midi, dur, vol, t0, gritty = false) {
    const c = ac; if (!c || !midi) return;
    const f = mtof(midi);
    const sub = c.createOscillator();
    const top = c.createOscillator();
    const flt = c.createBiquadFilter();
    const g = c.createGain();
    sub.type = "sine";
    top.type = gritty ? "sawtooth" : "triangle";
    sub.frequency.setValueAtTime(f, t0);
    top.frequency.setValueAtTime(f * (gritty ? 1 : 2), t0);
    flt.type = "lowpass";
    flt.Q.value = gritty ? 4.5 : 1.8;
    flt.frequency.setValueAtTime(gritty ? 1650 : 920, t0);
    flt.frequency.exponentialRampToValueAtTime(175, t0 + Math.min(0.22, dur));
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    sub.connect(g);
    top.connect(flt); flt.connect(g);
    g.connect(bgmBus);
    sub.start(t0); top.start(t0);
    sub.stop(t0 + dur + 0.03); top.stop(t0 + dur + 0.03);
  }

  function playLead(midi, dur, vol, t0, style = "synth") {
    const c = ac; if (!c || !midi) return;
    const f = mtof(midi);
    const flt = c.createBiquadFilter();
    flt.type = "lowpass";
    flt.Q.value = style === "pluck" ? 3.2 : 2.2;
    flt.frequency.setValueAtTime(style === "pluck" ? 3800 : 2800, t0);
    flt.frequency.exponentialRampToValueAtTime(style === "pluck" ? 750 : 1200, t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + (style === "pluck" ? 0.005 : 0.018));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    flt.connect(g);
    g.connect(bgmBus);
    if (delaySend) g.connect(delaySend);
    const dets = style === "pluck" ? [0] : [-7, 7];
    for (const d of dets) {
      const osc = c.createOscillator();
      osc.type = style === "brass" ? "sawtooth" : style === "pluck" ? "triangle" : "square";
      osc.frequency.setValueAtTime(f, t0);
      osc.detune.setValueAtTime(d, t0);
      osc.connect(flt);
      osc.start(t0); osc.stop(t0 + dur + 0.04);
    }
  }

  function playDrum(kind, vol, t0) {
    const c = ac; if (!c) return;
    if (kind === "kick") {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(145, t0);
      osc.frequency.exponentialRampToValueAtTime(36, t0 + 0.13);
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
      osc.connect(g); g.connect(bgmBus);
      osc.start(t0); osc.stop(t0 + 0.18);
    } else if (kind === "snare" || kind === "rim") {
      const osc = c.createOscillator();
      const og = c.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(kind === "rim" ? 420 : 210, t0);
      osc.frequency.exponentialRampToValueAtTime(kind === "rim" ? 180 : 95, t0 + 0.06);
      og.gain.setValueAtTime(vol * (kind === "rim" ? 0.45 : 0.65), t0);
      og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.08);
      osc.connect(og); og.connect(bgmBus);
      osc.start(t0); osc.stop(t0 + 0.09);
      if (noiseBuf) {
        const src = c.createBufferSource();
        src.buffer = noiseBuf;
        const flt = c.createBiquadFilter();
        flt.type = kind === "rim" ? "bandpass" : "highpass";
        flt.frequency.setValueAtTime(kind === "rim" ? 2600 : 1850, t0);
        const ng = c.createGain();
        ng.gain.setValueAtTime(vol * (kind === "rim" ? 0.55 : 0.85), t0);
        ng.gain.exponentialRampToValueAtTime(0.0001, t0 + (kind === "rim" ? 0.055 : 0.13));
        src.connect(flt); flt.connect(ng); ng.connect(bgmBus);
        src.start(t0, Math.random() * 0.5, 0.16);
      }
    } else if (kind === "hat" || kind === "ohat") {
      if (!noiseBuf) return;
      const src = c.createBufferSource();
      src.buffer = noiseBuf;
      const flt = c.createBiquadFilter();
      flt.type = "highpass";
      flt.frequency.setValueAtTime(7600, t0);
      const ng = c.createGain();
      const d = kind === "ohat" ? 0.15 : 0.038;
      ng.gain.setValueAtTime(vol, t0);
      ng.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
      src.connect(flt); flt.connect(ng); ng.connect(bgmBus);
      src.start(t0, Math.random() * 0.5, d + 0.02);
    }
  }

  function startRainAmbience(on) {
    if (rainNode) { try { rainNode.stop(); } catch {} rainNode = null; }
    if (rainGain) { try { rainGain.disconnect(); } catch {} rainGain = null; }
    if (!on || !ac || !noiseBuf || !bgmBus) return;
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const flt = ac.createBiquadFilter();
    flt.type = "bandpass";
    flt.frequency.value = 1400;
    flt.Q.value = 0.7;
    const g = ac.createGain();
    g.gain.value = 0.024;
    src.connect(flt); flt.connect(g); g.connect(bgmBus);
    src.start();
    rainNode = src;
    rainGain = g;
  }

  // Full 64-step (4-bar) + A/B 8-bar Neo-Kurokawa Arcade Compositions
  const TRACKS = {
    lobby: {
      name: "Neo-Kurokawa Lobby",
      sub: "118 BPM · Lo-Fi Rhodes & Neon Rain",
      bpm: 118, swing: 0.16, rain: true, snareKind: "rim", bassGritty: false, leadStyle: "epiano",
      // 4 bars (1 chord per bar, 16 steps each): Dm9 -> Bbmaj7 -> Gm9 -> A7#5
      chords: [
        [62, 65, 69, 72, 76], // Dm9
        [58, 62, 65, 69, 72], // Bbmaj9
        [55, 58, 62, 65, 69], // Gm9
        [57, 61, 65, 67, 72], // A7#5#9
      ],
      chordHits: [0, 6, 12], // syncopated Rhodes comps per bar
      bass: [
        38,0,0,0, 0,0,41,0, 45,0,0,38, 0,0,43,0,
        34,0,0,0, 0,0,38,0, 41,0,0,34, 0,0,36,0,
        31,0,0,0, 0,0,34,0, 38,0,0,31, 0,0,33,0,
        33,0,0,0, 0,0,37,0, 40,0,43,0, 41,0,40,0,
      ],
      // Cool nocturnal melody that enters on Phrase B (bars 5-8)
      leadB: [
        0,0,76,0, 74,0,72,0, 69,0,0,72, 74,0,0,0,
        0,0,77,0, 76,0,74,0, 72,0,69,0, 65,0,0,0,
        0,0,74,0, 72,0,70,0, 69,0,0,67, 65,0,67,0,
        69,0,0,72, 76,0,74,0, 73,0,0,0, 0,0,0,0,
      ],
      arp: [76,0,72,0, 69,0,72,0, 74,0,72,0, 69,0,65,0],
      kick: [1,0,0,0, 0,0,0,1, 0,0,1,0, 0,0,0,0],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
      hat:  [2,1,2,1, 2,1,3,1, 2,1,2,1, 2,1,3,1], // 1=ghost, 2=closed, 3=open
    },
    rooftop: {
      name: "Rain Over Cinder-Ward",
      sub: "128 BPM · Streets of Rage Synthwave",
      bpm: 128, swing: 0.06, rain: true, snareKind: "snare", bassGritty: true, leadStyle: "brass",
      chords: [
        [57, 60, 64, 67], // Am7
        [53, 57, 60, 64], // Fmaj7
        [50, 53, 57, 60], // Dm7
        [52, 56, 59, 62], // E7
      ],
      chordHits: [0, 10],
      bass: [
        45,0,45,48, 45,0,52,0, 45,0,48,50, 45,0,43,0,
        41,0,41,45, 41,0,48,0, 41,0,45,48, 41,0,40,0,
        38,0,38,41, 38,0,45,0, 38,0,41,45, 38,0,36,0,
        40,0,40,44, 40,0,47,0, 40,0,44,47, 50,0,47,44,
      ],
      leadB: [
        69,0,72,0, 76,0,74,72, 69,0,0,67, 69,0,72,0,
        69,0,72,0, 77,0,76,72, 69,0,0,0,  72,0,74,0,
        76,0,74,0, 72,0,69,0,  65,0,69,0, 72,0,0,0,
        71,0,76,0, 74,0,71,0,  68,0,71,0, 76,0,74,0,
      ],
      arp: [69,72,76,72, 69,72,76,81, 69,72,76,72, 74,72,69,67],
      kick: [1,0,0,0, 1,0,0,1, 1,0,1,0, 1,0,0,0],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1],
      hat:  [2,1,2,1, 2,1,3,1, 2,1,2,1, 2,1,3,1],
    },
    shrine: {
      name: "Blossoms in the Ash",
      sub: "132 BPM · Cyber-Shamisen & Taiko",
      bpm: 132, swing: 0.04, rain: false, snareKind: "snare", bassGritty: true, leadStyle: "pluck",
      chords: [
        [52, 55, 59, 64], // Em
        [48, 52, 55, 59], // Cmaj7
        [50, 54, 57, 62], // D
        [47, 51, 54, 59], // B7
      ],
      chordHits: [0, 8],
      bass: [
        40,0,40,0, 47,0,40,0, 40,43,47,0, 40,0,38,0,
        36,0,36,0, 43,0,36,0, 36,40,43,0, 36,0,38,0,
        38,0,38,0, 45,0,38,0, 38,42,45,0, 38,0,36,0,
        35,0,35,0, 42,0,35,0, 35,39,42,0, 47,0,42,39,
      ],
      leadB: [
        76,0,79,76, 72,0,71,0, 64,0,71,72, 76,0,0,0,
        72,0,76,72, 71,0,67,0, 64,0,67,71, 72,0,0,0,
        74,0,76,74, 71,0,69,0, 66,0,69,71, 74,0,76,0,
        79,0,76,74, 71,0,66,0, 71,0,74,76, 79,0,0,0,
      ],
      arp: [64,71,72,76, 72,71,64,71, 64,71,72,79, 76,72,71,64],
      kick: [1,0,1,0, 0,0,1,0, 1,0,0,1, 0,1,0,0],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1],
      hat:  [2,2,2,1, 2,2,3,1, 2,2,2,1, 2,1,3,2],
    },
    volcano: {
      name: "Cinder Foundry Crucible",
      sub: "136 BPM · Industrial Arcade Rock",
      bpm: 136, swing: 0, rain: false, snareKind: "snare", bassGritty: true, leadStyle: "brass",
      chords: [
        [55, 58, 62], // Gm
        [51, 55, 58], // Eb
        [53, 57, 60], // F
        [50, 54, 57], // D
      ],
      chordHits: [0, 6, 12],
      bass: [
        43,43,0,43, 46,0,43,41, 43,43,0,46, 48,0,46,43,
        39,39,0,39, 43,0,39,38, 39,39,0,43, 46,0,43,39,
        41,41,0,41, 45,0,41,39, 41,41,0,45, 48,0,45,41,
        38,38,0,38, 42,0,45,0, 42,0,45,48, 50,0,45,42,
      ],
      leadB: [
        67,0,70,72, 74,0,72,70, 67,0,65,67, 70,0,0,0,
        75,0,74,72, 70,0,67,0,  70,0,72,74, 75,0,0,0,
        77,0,74,72, 70,0,69,0,  65,0,69,72, 74,0,0,0,
        74,0,72,70, 69,0,66,0,  69,0,72,74, 78,0,0,0,
      ],
      arp: [67,70,74,70, 67,70,74,79, 67,70,74,70, 72,70,67,65],
      kick: [1,0,1,0, 1,0,0,1, 1,0,1,0, 1,0,1,0],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,1,0],
      hat:  [2,1,2,1, 2,1,2,1, 2,1,2,1, 2,1,3,1],
    },
    military: {
      name: "The Time Scar",
      sub: "140 BPM · Liquid Cyber DnB",
      bpm: 140, swing: 0, rain: true, snareKind: "snare", bassGritty: true, leadStyle: "synth",
      chords: [
        [52, 55, 59, 62], // Em7
        [57, 60, 64, 67], // Am7
        [48, 52, 55, 59], // Cmaj7
        [47, 51, 54, 57], // B7
      ],
      chordHits: [0, 10],
      bass: [
        40,0,0,40, 0,0,47,0, 40,0,43,0, 45,0,43,0,
        45,0,0,45, 0,0,52,0, 45,0,48,0, 50,0,48,0,
        36,0,0,36, 0,0,43,0, 36,0,40,0, 43,0,40,0,
        35,0,0,35, 0,0,42,0, 35,0,39,0, 42,0,47,0,
      ],
      leadB: [
        76,0,79,0, 83,0,79,76, 74,0,76,0, 79,0,0,0,
        81,0,79,0, 76,0,72,0,  76,0,79,0, 81,0,0,0,
        79,0,76,0, 72,0,71,0,  67,0,71,0, 76,0,0,0,
        78,0,75,0, 71,0,66,0,  71,0,75,0, 78,0,83,0,
      ],
      arp: [76,79,83,79, 76,79,83,88, 76,79,83,79, 74,76,79,76],
      kick: [1,0,0,0, 0,0,0,0, 0,0,1,0, 0,0,0,0],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1],
      hat:  [2,2,2,2, 2,2,3,2, 2,2,2,2, 2,2,3,2],
    },
    lab: {
      name: "The Beacon Vault",
      sub: "134 BPM · Dark Cyber-Gothic Pulse",
      bpm: 134, swing: 0, rain: false, snareKind: "snare", bassGritty: true, leadStyle: "brass",
      chords: [
        [59, 62, 66], // Bm
        [55, 59, 62], // G
        [57, 61, 64], // A
        [54, 58, 61], // F#
      ],
      chordHits: [0, 8],
      bass: [
        47,0,47,0, 50,0,47,0, 47,0,54,0, 50,0,47,45,
        43,0,43,0, 47,0,43,0, 43,0,50,0, 47,0,43,42,
        45,0,45,0, 49,0,45,0, 45,0,52,0, 49,0,45,43,
        42,0,42,0, 46,0,42,0, 42,0,49,0, 54,0,49,46,
      ],
      leadB: [
        71,0,74,0, 78,0,76,74, 71,0,69,71, 74,0,0,0,
        79,0,78,74, 71,0,67,0, 71,0,74,0, 79,0,0,0,
        76,0,73,0, 69,0,64,0,  69,0,73,0, 76,0,0,0,
        78,0,76,73, 70,0,66,0, 70,0,73,0, 78,0,0,0,
      ],
      arp: [71,74,78,74, 71,74,78,83, 71,74,78,74, 76,74,71,69],
      kick: [1,0,0,0, 1,0,1,0, 1,0,0,0, 1,0,1,0],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
      hat:  [2,1,2,1, 2,1,3,1, 2,1,2,1, 2,1,3,1],
    },
    boss: {
      name: "Phase-Weave Clash (Boss)",
      sub: "148 BPM · High-Voltage Rival Rock",
      bpm: 148, swing: 0, rain: false, snareKind: "snare", bassGritty: true, leadStyle: "brass",
      chords: [
        [57, 60, 64], // Am
        [58, 62, 65], // Bb (Phrygian tension!)
        [55, 58, 62], // Gm
        [52, 56, 59], // E
      ],
      chordHits: [0, 4, 10, 14],
      bass: [
        45,45,46,45, 48,45,52,45, 45,45,52,50, 48,46,45,43,
        46,46,48,46, 50,46,53,46, 46,46,53,50, 48,46,45,43,
        43,43,45,43, 46,43,50,43, 43,43,50,48, 46,45,43,41,
        40,40,44,40, 47,40,52,40, 40,44,47,50, 52,50,47,44,
      ],
      leadB: [
        69,70,72,70, 76,0,79,76, 72,70,69,72, 76,0,74,72,
        74,76,77,76, 74,0,70,0,  74,76,77,79, 81,0,77,74,
        79,77,74,72, 70,0,67,0,  70,72,74,77, 79,0,74,70,
        76,0,74,71,  68,0,71,76, 80,0,76,71, 83,0,80,76,
      ],
      arp: [69,72,76,81, 76,72,69,70, 69,72,76,81, 82,81,76,72],
      kick: [1,1,0,1, 1,0,1,0, 1,1,0,1, 1,0,1,1],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,1,0],
      hat:  [2,2,2,2, 2,2,3,2, 2,2,2,2, 2,2,3,2],
    },
    voss: {
      name: "Apex of The Loom (Final Boss)",
      sub: "152 BPM · Gothic Cyber-Rock Finale",
      bpm: 152, swing: 0, rain: false, snareKind: "snare", bassGritty: true, leadStyle: "brass",
      chords: [
        [50, 53, 57, 62], // Dm
        [46, 50, 53, 58], // Bb
        [48, 52, 55, 60], // C
        [45, 49, 52, 57], // A7
      ],
      chordHits: [0, 6, 12],
      bass: [
        38,38,45,38, 41,38,45,38, 38,38,50,48, 45,41,38,36,
        34,34,41,34, 38,34,41,34, 34,34,46,45, 41,38,34,36,
        36,36,43,36, 40,36,43,36, 36,36,48,46, 43,40,36,34,
        33,33,40,33, 37,33,40,33, 33,37,40,45, 49,45,40,37,
      ],
      leadB: [
        74,0,77,76, 74,0,69,0, 74,76,77,81, 79,0,77,76,
        74,0,70,0,  65,0,70,74, 77,0,74,70, 74,0,0,0,
        72,0,76,74, 72,0,67,0,  72,74,76,79, 81,0,79,76,
        73,0,76,79, 81,0,76,73, 69,0,73,76, 85,0,81,76,
      ],
      arp: [74,77,81,86, 81,77,74,69, 74,77,81,86, 85,81,77,74],
      kick: [1,1,0,1, 1,1,0,1, 1,1,0,1, 1,0,1,1],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,1,0],
      hat:  [2,2,3,2, 2,2,3,2, 2,2,3,2, 2,2,3,2],
    },
    brawl: {
      name: "Beacon Arena (Fighter & Brawl)",
      sub: "142 BPM · Capcom vs SNK Arcade Rock",
      bpm: 142, swing: 0.04, rain: false, snareKind: "snare", bassGritty: true, leadStyle: "brass",
      chords: [
        [57, 60, 64], // Am
        [53, 57, 60], // F
        [55, 59, 62], // G
        [52, 56, 59], // E
      ],
      chordHits: [0, 6, 12],
      bass: [
        45,0,45,48, 45,0,50,0, 45,0,48,52, 45,0,43,0,
        41,0,41,45, 41,0,48,0, 41,0,45,48, 41,0,43,0,
        43,0,43,47, 43,0,50,0, 43,0,47,50, 43,0,41,0,
        40,0,40,44, 40,0,47,0, 40,44,47,52, 50,47,44,40,
      ],
      leadB: [
        69,0,72,74, 76,0,74,72, 69,0,67,69, 72,0,76,0,
        77,0,76,72, 69,0,65,0,  69,0,72,76, 77,0,0,0,
        79,0,76,74, 71,0,67,0,  71,0,74,76, 79,0,0,0,
        80,0,76,74, 71,0,68,0,  71,0,76,80, 83,0,0,0,
      ],
      arp: [69,72,76,72, 74,76,79,76, 69,72,76,81, 79,76,74,72],
      kick: [1,0,0,1, 1,0,0,0, 1,0,1,0, 1,0,0,0],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1],
      hat:  [2,1,2,1, 2,1,3,1, 2,1,2,1, 2,1,3,1],
    },
    bomber: {
      name: "Beacon Bombers Electro",
      sub: "132 BPM · Retro-Arcade Electro Bounce",
      bpm: 132, swing: 0.05, rain: false, snareKind: "snare", bassGritty: false, leadStyle: "synth",
      chords: [
        [60, 64, 67], // C
        [57, 60, 64], // Am
        [53, 57, 60], // F
        [55, 59, 62], // G
      ],
      chordHits: [0, 8],
      bass: [
        48,0,55,0, 48,0,55,0, 48,0,52,55, 48,0,47,0,
        45,0,52,0, 45,0,52,0, 45,0,48,52, 45,0,43,0,
        41,0,48,0, 41,0,48,0, 41,0,45,48, 41,0,43,0,
        43,0,50,0, 43,0,50,0, 43,0,47,50, 55,0,50,47,
      ],
      leadB: [
        72,0,76,79, 76,0,72,0, 74,0,76,79, 84,0,0,0,
        81,0,79,76, 72,0,69,0, 72,0,76,79, 81,0,0,0,
        77,0,76,72, 69,0,65,0, 69,0,72,77, 79,0,0,0,
        79,0,76,74, 71,0,67,0, 71,0,74,79, 83,0,0,0,
      ],
      arp: [72,76,79,84, 79,76,72,76, 72,76,79,84, 83,79,76,72],
      kick: [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,1,0],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
      hat:  [2,1,2,1, 2,1,3,1, 2,1,2,1, 2,1,3,1],
    },
  };

  // 32-Bar (512-step, ~55-65s) 8-Section Arcade Song Arrangement Engine
  const SONG_FORM = ["intro", "verse", "chorus", "verse2", "bridge", "buildup", "climax", "outro"];

  function sectionChord(tr, sec, barIdx) {
    const base = tr.chords;
    if (!base?.length) return null;
    if (sec === "chorus" || sec === "climax") {
      // Lift chorus progression (IV -> V -> VI -> III feel via bar rotation + upper extension)
      const ch = base[(barIdx + 1) % base.length];
      return ch.map((m, i) => (i === ch.length - 1 ? m + 12 : m));
    }
    if (sec === "bridge" || sec === "buildup") {
      // Moody bridge progression (reversed harmonic cadence + warm 9th color)
      const ch = base[(3 - barIdx) % base.length];
      return [...ch, ch[0] + 14];
    }
    return base[barIdx];
  }

  function scheduleStep(step, t0) {
    const tr = TRACKS[bgmMode] || TRACKS.brawl;
    const stepDur = (60 / tr.bpm) / 4;
    const step512 = step % 512;
    const secIdx = Math.floor(step512 / 64); // 0..7 (each section = 4 bars = 64 steps)
    const sec = SONG_FORM[secIdx];
    const barStep = step512 % 16;
    const barIdx = Math.floor((step512 % 64) / 16); // 0..3 inside current 4-bar section
    const step64 = step512 % 64;
    const chord = sectionChord(tr, sec, barIdx);
    const isLobby = bgmMode === "lobby";

    // 1. Dynamic Drums per Section (half-time bridge, 2-bar snare buildup, bar-4 fills)
    const kickOn = sec === "bridge"
      ? (barStep === 0 || barStep === 10)
      : (sec === "intro" && barIdx < 2 ? (barStep === 0 || barStep === 8) : !!tr.kick[barStep]);
    if (kickOn) playDrum("kick", sec === "climax" ? 0.38 : 0.32, t0);

    const isBuildRoll = sec === "buildup" && ((barIdx === 2 && barStep % 4 === 0) || (barIdx === 3 && barStep % 2 === 0));
    const isBarFill = barIdx === 3 && (barStep === 14 || barStep === 15) && sec !== "bridge";
    const snareOn = isBuildRoll || isBarFill || (sec !== "bridge" && !(sec === "intro" && barIdx < 2) && !!tr.snare[barStep]);
    if (snareOn) {
      const sVol = isBuildRoll ? 0.14 + (barStep / 16) * 0.12 : (isBarFill ? 0.17 : 0.22);
      playDrum(tr.snareKind || "snare", sVol, t0);
    }

    const h = tr.hat[barStep];
    if (sec === "bridge") {
      if (barStep % 4 === 2) playDrum("hat", 0.045, t0);
    } else if (h === 1) {
      playDrum("hat", 0.04, t0);
    } else if (h === 2) {
      playDrum("hat", sec === "climax" ? 0.10 : 0.08, t0);
    } else if (h === 3) {
      playDrum("ohat", sec === "chorus" || sec === "climax" ? 0.11 : 0.085, t0);
    }

    // 2. Warm Synth Pad on bar downbeat (swells louder in bridge & climax)
    if (barStep === 0 && chord) {
      const padVol = (sec === "bridge" || sec === "climax") ? 0.125 : (isLobby ? 0.105 : 0.082);
      playPad(chord, stepDur * 15.6, padVol, t0);
    }

    // 3. Electric Piano / Brass Chord Comping
    if (chord && tr.chordHits.includes(barStep)) {
      const compDur = isLobby ? stepDur * 5.8 : stepDur * 2.6;
      chord.forEach((m, ci) => {
        if (isLobby || sec === "bridge") playEpiano(m, compDur, 0.072, t0 + ci * 0.015);
        else playLead(m, compDur, 0.042, t0, "brass");
      });
    }

    // 4. Bassline (tracks chorus/bridge chord root automatically!)
    let bNote = tr.bass[step64];
    if (bNote && (sec === "chorus" || sec === "climax" || sec === "bridge" || sec === "buildup") && chord) {
      // Anchor bass root to the section's chord root while keeping the exact rhythmic groove
      const origRoot = tr.chords[barIdx][0];
      const delta = chord[0] - origRoot;
      bNote = bNote + delta;
      if (bNote > 52) bNote -= 12;
      if (bNote < 28) bNote += 12;
    }
    if (bNote && !(sec === "bridge" && barIdx < 2 && barStep % 8 !== 0)) {
      playBass(bNote, stepDur * 1.95, sec === "climax" ? 0.29 : 0.25, t0, !!tr.bassGritty && sec !== "bridge");
    }

    // 5. Sparkling Arpeggio (delicate bell solo in bridge, full 16ths in chorus/climax/buildup)
    const aNote = chord ? chord[(barStep + barIdx) % chord.length] + 12 : tr.arp?.[barStep];
    const playArpNow =
      sec === "chorus" || sec === "climax" || sec === "buildup" ||
      (sec === "bridge" && barStep % 2 === 0) ||
      ((sec === "verse2" || sec === "outro") && barStep % 4 === 0);
    if (aNote && playArpNow) {
      const aVol = sec === "bridge" ? 0.055 : (isLobby ? 0.036 : 0.048);
      if (isLobby || sec === "bridge") playEpiano(aNote, stepDur * 1.2, aVol, t0);
      else playLead(aNote, stepDur * 0.85, aVol, t0, "pluck");
    }

    // 6. Lead Melody & Counter-Harmony (evolves across all 8 sections!)
    const rawLead = tr.leadB?.[step64] || 0;
    if (rawLead && sec !== "intro" && sec !== "bridge") {
      let lNote = rawLead;
      if (sec === "chorus" || sec === "climax") {
        // Shift melody to follow the chorus lift + soaring upper octave on climax!
        const origRoot = tr.chords[barIdx][0];
        const lift = chord ? (chord[0] - origRoot) : 0;
        lNote = rawLead + lift + (sec === "climax" && barIdx >= 2 ? 12 : 0);
        if (lNote > 90) lNote -= 12;
      } else if (sec === "verse2") {
        // Subtle melodic call-and-response variation on bars 2 & 4
        if (barIdx % 2 === 1 && barStep % 4 === 0) lNote = rawLead + 3;
      } else if (sec === "buildup") {
        // Rising tension motif on bars 1-2 only
        if (barIdx >= 2) lNote = 0;
      } else if (sec === "outro") {
        // Gentle cool-down fade on final 2 bars
        if (barIdx >= 2) lNote = 0;
      }

      if (lNote) {
        const lVol = sec === "climax" ? 0.115 : (isLobby ? 0.105 : 0.095);
        if (tr.leadStyle === "epiano") playEpiano(lNote, stepDur * 2.6, lVol, t0);
        else playLead(lNote, stepDur * 2.1, lVol, t0, tr.leadStyle || "brass");
        // Add shimmering 5th/octave harmony layer on the Climax Chorus!
        if (sec === "climax" && barStep % 4 === 0) {
          playLead(lNote - 5, stepDur * 1.8, 0.048, t0, "pluck");
        }
      }
    }
  }

  function pumpScheduler() {
    if (muted || !bgmMode || bgmVol <= 0.01) return;
    const c = ensureCtx();
    if (!c || c.state !== "running") return;
    const tr = TRACKS[bgmMode] || TRACKS.brawl;
    const stepDur = (60 / tr.bpm) / 4;
    if (bgmNextTime < c.currentTime - 0.1) bgmNextTime = c.currentTime + 0.03;
    while (bgmNextTime < c.currentTime + 0.14) {
      const swingOff = (bgmStep % 2 === 1 && tr.swing) ? stepDur * tr.swing : 0;
      scheduleStep(bgmStep, bgmNextTime + swingOff);
      bgmNextTime += stepDur;
      bgmStep++;
    }
  }

  function startBgm(mode = "brawl") {
    const target = TRACKS[mode] ? mode : "brawl";
    if (bgmMode === target && bgmTimer) return;
    stopBgm();
    bgmMode = target;
    bgmStep = 0;
    const c = ensureCtx();
    bgmNextTime = c ? c.currentTime + 0.04 : 0;
    startRainAmbience(!!TRACKS[target].rain);
    bgmTimer = setInterval(pumpScheduler, 25);
  }

  function stopBgm() {
    if (bgmTimer) { clearInterval(bgmTimer); bgmTimer = null; }
    startRainAmbience(false);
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
    listTracks: () => Object.entries(TRACKS).map(([id, t]) => ({ id, name: t.name, sub: t.sub, bpm: t.bpm })),
    getAnalyser: () => analyser,
    currentTrack: () => bgmMode,
  };
})();
