// BeaconSfx — 32-Bit Arcade FM Synth, Drum Machine & Audio Mixer for Beacon Games.
(function () {
  const MUTE_KEY = "beacon_game_sfx_muted";
  const VOL_KEY = "beacon_game_audio_v1";

  let ac = null;
  let masterGain = null;
  let sfxGain = null;
  let bgmGain = null;
  let bgmFadeGain = null;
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
  let bgmAudio = null;
  let bgmMediaNode = null;
  let bgmFadeTimer = null;
  let bgmVolRaf = null;
  let bgmSwapSeq = 0;
  let bgmPendingUnlock = false;

  function bgmTargetVol() {
    return muted ? 0 : Math.max(0, Math.min(1, bgmVol * 0.85));
  }

  function rampAudioVolume(target, durMs, onDone) {
    if (bgmVolRaf) { cancelAnimationFrame(bgmVolRaf); bgmVolRaf = null; }
    if (!bgmAudio) { onDone?.(); return; }
    const startVol = bgmAudio.volume;
    const endVol = Math.max(0, Math.min(1, target));
    if (durMs <= 20 || Math.abs(endVol - startVol) < 0.005) {
      bgmAudio.volume = endVol;
      onDone?.();
      return;
    }
    const t0 = performance.now();
    const step = (now) => {
      if (!bgmAudio) { bgmVolRaf = null; return; }
      const p = Math.min(1, (now - t0) / durMs);
      bgmAudio.volume = Math.max(0, Math.min(1, startVol + (endVol - startVol) * p));
      if (p < 1) bgmVolRaf = requestAnimationFrame(step);
      else { bgmVolRaf = null; onDone?.(); }
    };
    bgmVolRaf = requestAnimationFrame(step);
  }

  function unlockPendingAudio() {
    if (muted) return;
    if (ac && ac.state === "suspended") ac.resume().catch(() => {});
    if (bgmPendingUnlock && bgmMode && bgmAudio && bgmAudio.paused) {
      bgmPendingUnlock = false;
      bgmAudio.volume = 0.01;
      const p = bgmAudio.play();
      if (p && typeof p.then === "function") {
        p.then(() => rampAudioVolume(bgmTargetVol(), 600)).catch(() => { bgmPendingUnlock = true; });
      } else {
        rampAudioVolume(bgmTargetVol(), 600);
      }
    }
  }
  for (const ev of ["pointerdown", "keydown", "touchstart"]) {
    window.addEventListener(ev, unlockPendingAudio, { passive: true, capture: true });
  }
  // Loop watchdog for Linux WebKitGTK/GStreamer, which can ignore HTMLAudioElement.loop and
  // sometimes leaves a track paused or stalled at the end instead of firing "ended".
  // It restarts the track when it has ended, is about to end, or has been paused without us asking.
  function restartBgmTrack() {
    if (!bgmAudio) return;
    try { bgmAudio.currentTime = 0; } catch {}
    bgmAudio.volume = bgmTargetVol();
    const lp = bgmAudio.play();
    if (lp && typeof lp.catch === "function") lp.catch(() => { bgmPendingUnlock = true; });
  }
  setInterval(() => {
    if (!bgmMode || muted || bgmPendingUnlock || !bgmAudio || !bgmAudio.src) return;
    const nearEnd = bgmAudio.duration > 1 && bgmAudio.currentTime >= bgmAudio.duration - 0.35;
    if (bgmAudio.ended || nearEnd) restartBgmTrack();
    else if (bgmAudio.paused && !bgmVolRaf && !bgmFadeTimer) {
      const p = bgmAudio.play();
      if (p && typeof p.catch === "function") p.catch(() => { bgmPendingUnlock = true; });
    }
  }, 300);

  const BGM_FILES = {
    lobby: "/bgm/bgm_lobby.mp3",
    lobby_streets: "/bgm/bgm_lobby_streets.mp3",
    lobby_fighter: "/bgm/bgm_lobby_fighter.mp3",
    lobby_brawl: "/bgm/bgm_lobby_brawl.mp3",
    lobby_bomber: "/bgm/bgm_lobby_bomber.mp3",
    select: "/bgm/bgm_select.mp3",
    cards: "/bgm/bgm_cards.mp3",
    victory: "/bgm/bgm_victory.mp3",
    rooftop: "/bgm/bgm_cinder.mp3",
    shrine: "/bgm/bgm_shrine.mp3",
    volcano: "/bgm/bgm_foundry.mp3",
    military: "/bgm/bgm_timescar.mp3",
    lab: "/bgm/bgm_vault.mp3",
    boss: "/bgm/bgm_boss.mp3",
    voss: "/bgm/bgm_voss.mp3",
    brawl: "/bgm/bgm_arena.mp3",
    bomber: "/bgm/bgm_bomber.mp3",
  };

  function saveVol() {
    try {
      localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
      localStorage.setItem(VOL_KEY, JSON.stringify({ sfx: sfxVol, bgm: bgmVol }));
    } catch {}
  }

  function applyGains() {
    if (bgmAudio && !bgmAudio.paused) {
      if (bgmVolRaf) { cancelAnimationFrame(bgmVolRaf); bgmVolRaf = null; }
      bgmAudio.volume = bgmTargetVol();
    }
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
      bgmFadeGain = ac.createGain();
      bgmFadeGain.gain.value = 1;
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
      comp.connect(bgmFadeGain);
      bgmFadeGain.connect(bgmGain);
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

  let distCurveCache = null;
  function getDistCurve() {
    if (distCurveCache) return distCurveCache;
    const n = 512;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = ((3 + 28) * x * 20 * (Math.PI / 180)) / (Math.PI + 28 * Math.abs(x));
    }
    distCurveCache = curve;
    return curve;
  }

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
    modG.gain.setValueAtTime(f * 1.55, t0);
    modG.gain.exponentialRampToValueAtTime(Math.max(1, f * 0.06), t0 + Math.min(0.26, dur));
    flt.type = "lowpass";
    flt.frequency.setValueAtTime(3200, t0);
    flt.frequency.exponentialRampToValueAtTime(850, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * 0.38), t0 + dur * 0.58);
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
    flt.frequency.linearRampToValueAtTime(1450, t0 + dur * 0.45);
    flt.frequency.linearRampToValueAtTime(720, t0 + dur);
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

  // Sidechain-pumping Supersaw (bgm_timescar / bgm_cinder)
  function playSupersaw(midis, dur, vol, t0, beatDur = 0.45) {
    const c = ac; if (!c || !midis?.length) return;
    const flt = c.createBiquadFilter();
    flt.type = "lowpass";
    flt.Q.value = 1.6;
    flt.frequency.setValueAtTime(900, t0);
    flt.frequency.exponentialRampToValueAtTime(4200, t0 + Math.min(0.18, dur * 0.3));
    flt.frequency.exponentialRampToValueAtTime(1500, t0 + dur);
    const g = c.createGain();
    const peak = vol / Math.sqrt(midis.length);
    // Sidechain ducking pump on each beat
    const beats = Math.max(1, Math.floor(dur / beatDur));
    g.gain.setValueAtTime(peak * 0.16, t0);
    for (let b = 0; b < beats; b++) {
      const bt = t0 + b * beatDur;
      if (bt > t0 + dur - 0.04) break;
      g.gain.setValueAtTime(peak * 0.16, bt);
      g.gain.linearRampToValueAtTime(peak, bt + beatDur * 0.42);
      g.gain.setValueAtTime(peak * 0.92, Math.min(t0 + dur - 0.02, bt + beatDur * 0.88));
    }
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    flt.connect(g); g.connect(bgmBus);
    if (delaySend) g.connect(delaySend);
    for (const m of midis) {
      const f = mtof(m);
      for (const det of [-11, 0, 11]) {
        const osc = c.createOscillator();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(f, t0);
        osc.detune.setValueAtTime(det, t0);
        osc.connect(flt);
        osc.start(t0); osc.stop(t0 + dur + 0.04);
      }
    }
  }

  // Gothic Pipe Organ / Symphonic Strings (bgm_voss / lab)
  function playOrgan(midis, dur, vol, t0) {
    const c = ac; if (!c || !midis?.length) return;
    const flt = c.createBiquadFilter();
    flt.type = "lowpass";
    flt.frequency.setValueAtTime(3400, t0);
    const g = c.createGain();
    const peak = vol / Math.sqrt(midis.length);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + 0.025);
    g.gain.setValueAtTime(peak * 0.88, t0 + dur * 0.82);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    flt.connect(g); g.connect(bgmBus);
    if (delaySend) g.connect(delaySend);
    for (const m of midis) {
      const f = mtof(m);
      for (const [mult, type, det] of [[1, "sawtooth", -4], [2, "triangle", 4], [3, "sine", 0]]) {
        const osc = c.createOscillator();
        osc.type = type;
        osc.frequency.setValueAtTime(f * mult, t0);
        osc.detune.setValueAtTime(det, t0);
        osc.connect(flt);
        osc.start(t0); osc.stop(t0 + dur + 0.04);
      }
    }
  }

  // Punchy Anime Brass / Horn Section Stabs (bgm_arena / bgm_boss / bgm_cinder)
  function playBrass(midis, dur, vol, t0) {
    const c = ac; if (!c || !midis?.length) return;
    const flt = c.createBiquadFilter();
    flt.type = "lowpass";
    flt.Q.value = 2.4;
    flt.frequency.setValueAtTime(360, t0);
    flt.frequency.exponentialRampToValueAtTime(4600, t0 + 0.026);
    flt.frequency.exponentialRampToValueAtTime(1700, t0 + dur);
    const g = c.createGain();
    const peak = vol / Math.sqrt(midis.length);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + 0.018);
    g.gain.setValueAtTime(peak * 0.82, t0 + dur * 0.72);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    flt.connect(g); g.connect(bgmBus);
    if (delaySend) g.connect(delaySend);
    for (const m of midis) {
      const f = mtof(m);
      for (const det of [-8, 8]) {
        const osc = c.createOscillator();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(f, t0);
        osc.detune.setValueAtTime(det, t0);
        osc.connect(flt);
        osc.start(t0); osc.stop(t0 + dur + 0.04);
      }
    }
  }

  // Overdriven Electric Guitar — palm-muted metal chugs OR screaming lead (bgm_foundry / bgm_boss / bgm_voss)
  function playGuitar(midi, dur, vol, t0, mode = "chug") {
    const c = ac; if (!c || !midi) return;
    const f = mtof(midi);
    const shaper = c.createWaveShaper();
    shaper.curve = getDistCurve();
    shaper.oversample = "2x";
    const cab = c.createBiquadFilter();
    cab.type = "bandpass";
    cab.frequency.setValueAtTime(mode === "lead" ? 1950 : 1050, t0);
    cab.Q.value = mode === "lead" ? 1.1 : 1.5;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.006);
    if (mode === "chug") {
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * 0.22), t0 + Math.min(0.11, dur * 0.65));
    } else {
      g.gain.setValueAtTime(vol * 0.82, t0 + dur * 0.72);
    }
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    shaper.connect(cab); cab.connect(g); g.connect(bgmBus);
    if (mode === "lead" && delaySend) g.connect(delaySend);

    // Power chord (root + 5th) for chug, detuned screaming unison for lead
    const ratios = mode === "chug" ? [[1, -6], [1, 6], [1.498, 0]] : [[1, -8], [1, 8]];
    for (const [r, det] of ratios) {
      const osc = c.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(f * r, t0);
      osc.detune.setValueAtTime(det, t0);
      osc.connect(shaper);
      osc.start(t0); osc.stop(t0 + dur + 0.03);
    }
  }

  // Japanese Shamisen / Koto Plucked String (bgm_shrine)
  function playShamisen(midi, dur, vol, t0) {
    const c = ac; if (!c || !midi) return;
    const f = mtof(midi);
    const car = c.createOscillator();
    const mod = c.createOscillator();
    const modG = c.createGain();
    const flt = c.createBiquadFilter();
    const g = c.createGain();
    car.type = "triangle";
    mod.type = "sawtooth";
    car.frequency.setValueAtTime(f * 1.022, t0);
    car.frequency.exponentialRampToValueAtTime(f, t0 + 0.018); // bachi string snap!
    mod.frequency.setValueAtTime(f * 4.0, t0);
    modG.gain.setValueAtTime(f * 3.8, t0);
    modG.gain.exponentialRampToValueAtTime(Math.max(1, f * 0.05), t0 + 0.045);
    flt.type = "bandpass";
    flt.frequency.setValueAtTime(Math.min(5200, f * 3.6), t0);
    flt.Q.value = 1.4;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(0.16, dur));
    mod.connect(modG); modG.connect(car.frequency);
    car.connect(flt); flt.connect(g);
    g.connect(bgmBus);
    if (delaySend) g.connect(delaySend);
    car.start(t0); mod.start(t0);
    car.stop(t0 + Math.max(0.18, dur) + 0.03); mod.stop(t0 + Math.max(0.18, dur) + 0.03);
    // Crisp wooden bachi pick click
    if (noiseBuf) {
      const n = c.createBufferSource(); n.buffer = noiseBuf;
      const nf = c.createBiquadFilter(); nf.type = "bandpass"; nf.frequency.value = 3400; nf.Q.value = 2.0;
      const ng = c.createGain();
      ng.gain.setValueAtTime(vol * 0.45, t0);
      ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.016);
      n.connect(nf); nf.connect(ng); ng.connect(bgmBus);
      n.start(t0, Math.random() * 0.4, 0.022);
    }
  }

  // Shakuhachi / Neo-Soul Smooth Flute Lead (bgm_shrine / bgm_lobby)
  function playFlute(midi, dur, vol, t0) {
    const c = ac; if (!c || !midi) return;
    const f = mtof(midi);
    const osc = c.createOscillator();
    const lfo = c.createOscillator();
    const lfoG = c.createGain();
    const g = c.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(f * 0.985, t0);
    osc.frequency.exponentialRampToValueAtTime(f, t0 + 0.04);
    lfo.frequency.setValueAtTime(5.6, t0);
    lfoG.gain.setValueAtTime(0, t0);
    lfoG.gain.linearRampToValueAtTime(f * 0.012, t0 + Math.min(0.22, dur * 0.5));
    lfo.connect(lfoG); lfoG.connect(osc.frequency);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.035);
    g.gain.setValueAtTime(vol * 0.85, t0 + dur * 0.72);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(bgmBus);
    if (delaySend) g.connect(delaySend);
    osc.start(t0); lfo.start(t0);
    osc.stop(t0 + dur + 0.04); lfo.stop(t0 + dur + 0.04);
    // Gentle breath chiff
    if (noiseBuf) {
      const n = c.createBufferSource(); n.buffer = noiseBuf;
      const nf = c.createBiquadFilter(); nf.type = "bandpass"; nf.frequency.value = f * 2.2; nf.Q.value = 3.5;
      const ng = c.createGain();
      ng.gain.setValueAtTime(vol * 0.16, t0);
      ng.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.min(0.12, dur));
      n.connect(nf); nf.connect(ng); ng.connect(bgmBus);
      n.start(t0, Math.random() * 0.4, 0.14);
    }
  }

  // Versatile Bass: "sub" (Lobby), "funk" (Slap & Pop for Arena/Boss/Cinder), "reese" (Metal/DnB/Voss)
  function playBass(midi, dur, vol, t0, style = "sub", pop = false) {
    const c = ac; if (!c || !midi) return;
    const f = mtof(midi);
    const sub = c.createOscillator();
    const top = c.createOscillator();
    const flt = c.createBiquadFilter();
    const g = c.createGain();
    sub.type = "sine";
    sub.frequency.setValueAtTime(f, t0);
    if (style === "funk") {
      // Slap & Pop Electric Bass!
      top.type = "sawtooth";
      top.frequency.setValueAtTime(pop ? f * 2 : f, t0);
      flt.type = "lowpass";
      flt.Q.value = pop ? 6.5 : 4.2;
      flt.frequency.setValueAtTime(pop ? 3600 : 2100, t0);
      flt.frequency.exponentialRampToValueAtTime(210, t0 + Math.min(0.16, dur));
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vol * (pop ? 1.12 : 1.0), t0 + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    } else if (style === "reese") {
      top.type = "sawtooth";
      top.frequency.setValueAtTime(f, t0);
      top.detune.setValueAtTime(12, t0);
      flt.type = "lowpass";
      flt.Q.value = 3.2;
      flt.frequency.setValueAtTime(1550, t0);
      flt.frequency.exponentialRampToValueAtTime(240, t0 + Math.min(0.24, dur));
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vol, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    } else {
      top.type = "triangle";
      top.frequency.setValueAtTime(f * 2, t0);
      flt.type = "lowpass";
      flt.Q.value = 1.4;
      flt.frequency.setValueAtTime(760, t0);
      flt.frequency.exponentialRampToValueAtTime(160, t0 + Math.min(0.24, dur));
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vol, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    }
    sub.connect(g);
    top.connect(flt); flt.connect(g);
    g.connect(bgmBus);
    sub.start(t0); top.start(t0);
    sub.stop(t0 + dur + 0.03); top.stop(t0 + dur + 0.03);
  }

  function playLead(midi, dur, vol, t0, style = "synth") {
    if (style === "epiano") return playEpiano(midi, dur, vol, t0);
    if (style === "guitar") return playGuitar(midi, dur, vol, t0, "lead");
    if (style === "shamisen") return playShamisen(midi, dur, vol, t0);
    if (style === "flute") return playFlute(midi, dur, vol, t0);
    const c = ac; if (!c || !midi) return;
    const f = mtof(midi);
    const flt = c.createBiquadFilter();
    flt.type = "lowpass";
    flt.Q.value = style === "pluck" ? 3.4 : style === "brass" ? 2.6 : 2.0;
    flt.frequency.setValueAtTime(style === "pluck" ? 4200 : 3200, t0);
    flt.frequency.exponentialRampToValueAtTime(style === "pluck" ? 720 : 1250, t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + (style === "pluck" ? 0.004 : 0.015));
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
    if (kind === "kick" || kind === "housekick") {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(kind === "housekick" ? 168 : 148, t0);
      osc.frequency.exponentialRampToValueAtTime(36, t0 + 0.125);
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
      osc.connect(g); g.connect(bgmBus);
      osc.start(t0); osc.stop(t0 + 0.18);
      if (kind === "housekick" && noiseBuf) {
        const n = c.createBufferSource(); n.buffer = noiseBuf;
        const nf = c.createBiquadFilter(); nf.type = "highpass"; nf.frequency.value = 3200;
        const ng = c.createGain(); ng.gain.setValueAtTime(vol * 0.25, t0); ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.014);
        n.connect(nf); nf.connect(ng); ng.connect(bgmBus);
        n.start(t0, Math.random() * 0.4, 0.02);
      }
    } else if (kind === "taiko") {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(118, t0);
      osc.frequency.exponentialRampToValueAtTime(54, t0 + 0.24);
      g.gain.setValueAtTime(vol * 1.15, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
      osc.connect(g); g.connect(bgmBus);
      osc.start(t0); osc.stop(t0 + 0.30);
    } else if (kind === "clap") {
      if (!noiseBuf) return;
      for (const off of [0, 0.011, 0.022]) {
        const src = c.createBufferSource(); src.buffer = noiseBuf;
        const flt = c.createBiquadFilter(); flt.type = "bandpass"; flt.frequency.value = 1450; flt.Q.value = 1.2;
        const ng = c.createGain();
        ng.gain.setValueAtTime(vol * (off === 0.022 ? 0.95 : 0.55), t0 + off);
        ng.gain.exponentialRampToValueAtTime(0.0001, t0 + off + (off === 0.022 ? 0.13 : 0.025));
        src.connect(flt); flt.connect(ng); ng.connect(bgmBus);
        src.start(t0 + off, Math.random() * 0.4, 0.15);
      }
    } else if (kind === "snare" || kind === "rim") {
      const osc = c.createOscillator();
      const og = c.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(kind === "rim" ? 420 : 215, t0);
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
    } else if (kind === "crash") {
      if (!noiseBuf) return;
      const src = c.createBufferSource(); src.buffer = noiseBuf;
      const flt = c.createBiquadFilter(); flt.type = "highpass"; flt.frequency.value = 5400;
      const ng = c.createGain();
      ng.gain.setValueAtTime(vol * 0.55, t0);
      ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.65);
      src.connect(flt); flt.connect(ng); ng.connect(bgmBus);
      src.start(t0, Math.random() * 0.3, 0.7);
    } else if (kind === "hat" || kind === "ohat") {
      if (!noiseBuf) return;
      const src = c.createBufferSource();
      src.buffer = noiseBuf;
      const flt = c.createBiquadFilter();
      flt.type = "highpass";
      flt.frequency.setValueAtTime(7800, t0);
      const ng = c.createGain();
      const d = kind === "ohat" ? 0.15 : 0.036;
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
    g.gain.value = 0.022;
    src.connect(flt); flt.connect(g); g.connect(bgmBus);
    src.start();
    rainNode = src;
    rainGain = g;
  }

  // 10 Neo-Kurokawa 1-Minute 8-Section Compositions modeled directly on the reference BGM suite
  const TRACKS = {
    lobby: {
      name: "Neo-Kurokawa Lobby",
      sub: "82 BPM · Neo-Soul Lo-Fi Rhodes & Chillhop",
      bpm: 82, swing: 0.22, rain: true, kickKind: "kick", snareKind: "snare",
      bassStyle: "sub", padStyle: "pad", compStyle: "epiano", leadStyle: "flute", arpStyle: "epiano",
      // Fm9 -> Abmaj9 -> Dbmaj9 -> C7#9 (exact bgm_lobby Neo-Soul harmony!)
      chords: [
        [53, 56, 60, 63, 67], // Fm9
        [56, 60, 63, 67, 70], // Abmaj9
        [49, 53, 56, 60, 63], // Dbmaj9
        [48, 52, 55, 58, 63], // C7#9
      ],
      chordHits: [0, 6, 11],
      bass: [
        41,0,0,0, 0,0,41,0, 44,0,48,0, 0,0,46,0,
        44,0,0,0, 0,0,44,0, 48,0,51,0, 0,0,44,0,
        37,0,0,0, 0,0,37,0, 41,0,44,0, 0,0,39,0,
        36,0,0,0, 0,0,36,0, 40,0,43,0, 46,0,43,0,
      ],
      leadB: [
        0,0,72,0, 75,0,77,0, 75,0,72,0, 70,0,68,0,
        0,0,75,0, 79,0,77,0, 75,0,72,0, 68,0,0,0,
        0,0,73,0, 72,0,68,0, 70,0,72,0, 75,0,0,0,
        72,0,70,0, 68,0,67,0, 64,0,67,0, 70,0,0,0,
      ],
      kick: [1,0,0,0, 0,0,0,1, 0,0,1,0, 0,1,0,0],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
      hat:  [2,1,2,1, 2,1,3,1, 2,1,2,1, 2,1,3,1],
    },
    rooftop: {
      name: "Cinder-Ward Streets",
      sub: "126 BPM · French-Touch Cyberpunk Electro-House",
      bpm: 126, swing: 0.08, rain: true, kickKind: "housekick", snareKind: "clap",
      bassStyle: "funk", padStyle: "supersaw", compStyle: "brass", leadStyle: "brass", arpStyle: "pluck",
      // G#m7 -> E -> F# -> D#m7 (exact bgm_cinder Future Funk / Electro-House vibe!)
      chords: [
        [56, 59, 63, 66], // G#m7
        [52, 56, 59, 63], // Emaj7
        [54, 58, 61, 66], // F#
        [51, 54, 58, 61], // D#m7
      ],
      chordHits: [0, 6, 10, 14],
      bass: [
        44,0,56,0, 44,0,47,49, 44,0,56,0, 51,0,49,47,
        40,0,52,0, 40,0,44,47, 40,0,52,0, 47,0,44,42,
        42,0,54,0, 42,0,46,49, 42,0,54,0, 49,0,46,44,
        39,0,51,0, 39,0,42,46, 39,0,51,0, 46,0,42,39,
      ],
      leadB: [
        75,0,78,0, 80,0,78,75, 73,0,75,0, 71,0,0,0,
        76,0,75,0, 71,0,68,0,  71,0,75,0, 76,0,0,0,
        78,0,75,0, 73,0,70,0,  73,0,75,0, 78,0,80,0,
        75,0,73,0, 70,0,66,0,  70,0,73,0, 75,0,0,0,
      ],
      kick: [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
      hat:  [1,1,3,1, 1,1,3,1, 1,1,3,1, 1,1,3,2],
    },
    shrine: {
      name: "Ash-Veil Rooftops & Shrine",
      sub: "128 BPM · Cyber-Shamisen, Shakuhachi & Taiko",
      bpm: 128, swing: 0.03, rain: false, kickKind: "taiko", snareKind: "snare",
      bassStyle: "reese", padStyle: "pad", compStyle: "shamisen", leadStyle: "flute", arpStyle: "shamisen",
      // D#m Hirajoshi (D# E# F# A# B) — exact bgm_shrine Japanese Cyber-Ninja vibe!
      chords: [
        [51, 54, 58, 63], // D#m
        [47, 51, 54, 59], // Bmaj7
        [49, 53, 56, 61], // C#
        [46, 50, 53, 58], // A#7
      ],
      chordHits: [0, 3, 6, 8, 11, 14],
      bass: [
        39,0,39,0, 46,0,39,0, 39,42,46,0, 39,0,37,0,
        35,0,35,0, 42,0,35,0, 35,39,42,0, 35,0,37,0,
        37,0,37,0, 44,0,37,0, 37,41,44,0, 37,0,35,0,
        34,0,34,0, 41,0,34,0, 34,38,41,0, 46,0,41,38,
      ],
      leadB: [
        75,0,78,75, 70,0,71,0, 75,0,78,82, 83,0,82,78,
        75,0,71,0,  70,0,66,0, 70,0,71,75, 78,0,0,0,
        73,0,75,73, 70,0,68,0, 73,0,75,78, 80,0,0,0,
        82,0,78,75, 70,0,65,0, 70,0,74,77, 82,0,0,0,
      ],
      kick: [1,0,1,0, 0,0,1,0, 1,0,0,1, 0,1,0,0],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1],
      hat:  [2,2,2,1, 2,2,3,1, 2,2,2,1, 2,1,3,2],
    },
    volcano: {
      name: "Cinder Foundry Crucible",
      sub: "134 BPM · Industrial Cyber-Metal & Overdrive Guitar",
      bpm: 134, swing: 0, rain: false, kickKind: "housekick", snareKind: "snare",
      bassStyle: "reese", padStyle: "pad", compStyle: "guitar", leadStyle: "guitar", arpStyle: "pluck",
      // Dm Phrygian metal chugs (Dm -> Eb -> F -> C#dim/A) — exact bgm_foundry vibe!
      chords: [
        [50, 53, 57], // Dm
        [51, 55, 58], // Eb (Phrygian bII!)
        [53, 57, 60], // F
        [45, 49, 52], // A
      ],
      chordHits: [0, 2, 3, 6, 8, 10, 12, 14],
      bass: [
        38,38,0,38, 38,0,45,38, 38,38,0,39, 38,0,36,0,
        39,39,0,39, 39,0,46,39, 39,39,0,41, 39,0,38,0,
        41,41,0,41, 41,0,48,41, 41,41,0,45, 41,0,39,0,
        33,33,0,33, 37,0,40,33, 33,37,40,45, 43,0,40,37,
      ],
      leadB: [
        74,0,75,74, 70,0,69,0, 74,0,77,76, 74,0,0,0,
        75,0,74,70, 67,0,70,74, 75,0,79,77, 75,0,0,0,
        77,0,74,72, 69,0,65,0,  69,0,72,74, 77,0,0,0,
        73,0,76,79, 81,0,76,73, 69,0,73,76, 81,0,0,0,
      ],
      kick: [1,1,0,1, 1,0,1,0, 1,1,0,1, 1,0,1,1],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,1,0],
      hat:  [2,1,2,1, 2,1,3,1, 2,1,2,1, 2,1,3,1],
    },
    military: {
      name: "The Time Scar",
      sub: "140 BPM · Euphoric Cyber-Trance & Liquid DnB",
      bpm: 140, swing: 0, rain: true, kickKind: "housekick", snareKind: "snare",
      bassStyle: "reese", padStyle: "supersaw", compStyle: "supersaw", leadStyle: "synth", arpStyle: "pluck",
      // Am -> F -> Dm -> G (exact bgm_timescar shimmering trance arp + DnB drop!)
      chords: [
        [57, 60, 64, 67], // Am7
        [53, 57, 60, 64], // Fmaj7
        [50, 53, 57, 60], // Dm7
        [55, 59, 62, 67], // G
      ],
      chordHits: [0, 8],
      bass: [
        45,0,0,45, 0,0,52,0, 45,0,48,0, 50,0,48,0,
        41,0,0,41, 0,0,48,0, 41,0,45,0, 48,0,45,0,
        38,0,0,38, 0,0,45,0, 38,0,41,0, 45,0,41,0,
        43,0,0,43, 0,0,50,0, 43,0,47,0, 50,0,47,0,
      ],
      leadB: [
        81,0,79,0, 76,0,72,0, 76,0,79,0, 81,0,84,0,
        81,0,77,0, 72,0,69,0, 72,0,77,0, 81,0,0,0,
        77,0,74,0, 69,0,65,0, 69,0,74,0, 77,0,79,0,
        79,0,74,0, 71,0,67,0, 71,0,74,0, 79,0,83,0,
      ],
      kick: [1,0,0,0, 0,0,0,0, 0,0,1,0, 0,0,0,0],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1],
      hat:  [2,2,2,2, 2,2,3,2, 2,2,2,2, 2,2,3,2],
    },
    lab: {
      name: "The Beacon Vault",
      sub: "136 BPM · Dark Cyber-Gothic Pulse",
      bpm: 136, swing: 0, rain: false, kickKind: "housekick", snareKind: "snare",
      bassStyle: "reese", padStyle: "organ", compStyle: "supersaw", leadStyle: "synth", arpStyle: "pluck",
      chords: [
        [48, 51, 55, 60], // Cm
        [44, 48, 51, 56], // Ab
        [46, 50, 53, 58], // Bb
        [43, 47, 50, 55], // G7
      ],
      chordHits: [0, 8],
      bass: [
        36,0,36,0, 43,0,36,0, 36,0,48,0, 43,0,39,36,
        32,0,32,0, 39,0,32,0, 32,0,44,0, 39,0,36,32,
        34,0,34,0, 41,0,34,0, 34,0,46,0, 41,0,38,34,
        31,0,31,0, 38,0,31,0, 31,35,38,43, 41,0,38,35,
      ],
      leadB: [
        72,0,75,0, 79,0,77,75, 72,0,70,72, 75,0,0,0,
        80,0,79,75, 72,0,68,0, 72,0,75,0, 80,0,0,0,
        77,0,74,0, 70,0,65,0,  70,0,74,0, 77,0,0,0,
        79,0,77,74, 71,0,67,0, 71,0,74,0, 79,0,0,0,
      ],
      kick: [1,0,0,0, 1,0,1,0, 1,0,0,0, 1,0,1,0],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
      hat:  [2,1,2,1, 2,1,3,1, 2,1,2,1, 2,1,3,1],
    },
    boss: {
      name: "Phase-Weave Clash (Boss)",
      sub: "147 BPM · Anime Funk-Metal Rival Battle",
      bpm: 147, swing: 0.04, rain: false, kickKind: "housekick", snareKind: "snare",
      bassStyle: "funk", padStyle: "pad", compStyle: "brass", leadStyle: "guitar", arpStyle: "guitar",
      // Gm -> Eb -> Cm -> D7 (exact bgm_boss slap-bass + brass + shred guitar!)
      chords: [
        [55, 58, 62, 65], // Gm7
        [51, 55, 58, 62], // Ebmaj7
        [48, 51, 55, 58], // Cm7
        [50, 54, 57, 60], // D7
      ],
      chordHits: [0, 3, 6, 10, 14],
      bass: [
        43,0,55,43, 46,0,58,43, 43,0,50,48, 46,43,41,43,
        39,0,51,39, 43,0,55,39, 39,0,46,43, 41,39,38,39,
        36,0,48,36, 39,0,51,36, 36,0,43,41, 39,36,34,36,
        38,0,50,38, 42,0,54,38, 38,42,45,48, 50,48,45,42,
      ],
      leadB: [
        74,77,79,77, 74,0,70,0, 74,76,77,79, 82,0,79,74,
        75,74,70,67, 70,0,75,0, 79,77,75,74, 70,0,0,0,
        72,75,79,77, 75,0,72,0, 75,77,79,82, 84,0,79,75,
        78,0,74,72,  69,0,74,78, 81,0,78,74, 86,0,81,78,
      ],
      kick: [1,1,0,1, 1,0,1,0, 1,1,0,1, 1,0,1,1],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,1,0],
      hat:  [2,2,2,2, 2,2,3,2, 2,2,2,2, 2,2,3,2],
    },
    voss: {
      name: "Apex of The Loom (Final Boss)",
      sub: "147 BPM · Symphonic Cyber-Metal & Pipe Organ",
      bpm: 147, swing: 0, rain: false, kickKind: "housekick", snareKind: "snare",
      bassStyle: "reese", padStyle: "organ", compStyle: "guitar", leadStyle: "guitar", arpStyle: "shamisen",
      // D#m -> B -> G#m -> A#7 (exact bgm_voss Symphonic Metal + Baroque Organ!)
      chords: [
        [51, 54, 58, 63], // D#m
        [47, 51, 54, 59], // B
        [44, 47, 51, 56], // G#m
        [46, 50, 53, 58], // A#7
      ],
      chordHits: [0, 2, 6, 8, 12, 14],
      bass: [
        39,39,46,39, 42,39,46,39, 39,39,51,49, 46,42,39,37,
        35,35,42,35, 39,35,42,35, 35,35,47,46, 42,39,35,37,
        32,32,39,32, 35,32,39,32, 32,32,44,42, 39,35,32,34,
        34,34,41,34, 38,34,41,34, 34,38,41,46, 50,46,41,38,
      ],
      leadB: [
        75,0,78,77, 75,0,70,0, 75,77,78,82, 80,0,78,77,
        75,0,71,0,  66,0,71,75, 78,0,75,71, 75,0,0,0,
        71,0,75,73, 71,0,68,0,  71,73,75,78, 80,0,78,75,
        74,0,77,80, 82,0,77,74, 70,0,74,77, 86,0,82,77,
      ],
      kick: [1,1,0,1, 1,1,0,1, 1,1,0,1, 1,0,1,1],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,1,0],
      hat:  [2,2,3,2, 2,2,3,2, 2,2,3,2, 2,2,3,2],
    },
    brawl: {
      name: "Beacon Arena (Fighter & Brawl)",
      sub: "140 BPM · Slap-Bass Funk Anime Fighter",
      bpm: 140, swing: 0.06, rain: false, kickKind: "housekick", snareKind: "clap",
      bassStyle: "funk", padStyle: "pad", compStyle: "brass", leadStyle: "brass", arpStyle: "pluck",
      // A#m7 -> F#maj7 -> G# -> C#maj7 (exact bgm_arena hyper-funky slap-bass + horns!)
      chords: [
        [58, 61, 65, 68], // A#m7
        [54, 58, 61, 65], // F#maj7
        [56, 60, 63, 68], // G#
        [49, 53, 56, 60], // C#maj7
      ],
      chordHits: [0, 3, 6, 10, 14],
      bass: [
        46,0,58,46, 0,49,53,0, 46,0,58,0, 53,51,49,46,
        42,0,54,42, 0,46,49,0, 42,0,54,0, 49,46,44,42,
        44,0,56,44, 0,48,51,0, 44,0,56,0, 51,48,46,44,
        37,0,49,37, 0,41,44,0, 37,0,49,0, 44,46,48,49,
      ],
      leadB: [
        77,0,80,82, 80,0,77,73, 75,0,77,0, 73,0,0,0,
        78,0,77,73, 70,0,73,0,  77,0,78,80, 82,0,0,0,
        80,0,77,75, 72,0,68,0,  72,0,75,77, 80,0,0,0,
        77,0,75,73, 72,0,68,0,  73,0,77,80, 85,0,0,0,
      ],
      kick: [1,0,0,1, 1,0,0,0, 1,0,1,0, 1,0,0,0],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1],
      hat:  [2,1,3,1, 2,1,3,1, 2,1,3,1, 2,1,3,2],
    },
    bomber: {
      name: "Beacon Bombers Electro-Funk",
      sub: "136 BPM · Upbeat Slap-Bass Arcade Bounce",
      bpm: 136, swing: 0.06, rain: false, kickKind: "housekick", snareKind: "clap",
      bassStyle: "funk", padStyle: "pad", compStyle: "brass", leadStyle: "synth", arpStyle: "pluck",
      chords: [
        [60, 63, 67, 70], // Cm7
        [56, 60, 63, 67], // Abmaj7
        [58, 62, 65, 70], // Bb
        [55, 59, 62, 65], // G7
      ],
      chordHits: [0, 6, 10, 14],
      bass: [
        48,0,60,48, 0,51,55,0, 48,0,60,0, 55,53,51,48,
        44,0,56,44, 0,48,51,0, 44,0,56,0, 51,48,46,44,
        46,0,58,46, 0,50,53,0, 46,0,58,0, 53,50,48,46,
        43,0,55,43, 0,47,50,0, 43,0,55,0, 50,47,46,43,
      ],
      leadB: [
        72,0,75,79, 77,0,75,72, 74,0,75,79, 84,0,0,0,
        80,0,79,75, 72,0,68,0,  72,0,75,79, 80,0,0,0,
        77,0,75,74, 70,0,65,0,  70,0,74,77, 82,0,0,0,
        79,0,77,74, 71,0,67,0,  71,0,74,79, 83,0,0,0,
      ],
      kick: [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,1,0],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
      hat:  [2,1,3,1, 2,1,3,1, 2,1,3,1, 2,1,3,1],
    },
    select: {
      name: "Character Select (Ready Up)",
      sub: "124 BPM · Arcade Fighter Select Groove",
      bpm: 124, swing: 0.08, rain: false, kickKind: "kick", snareKind: "snare",
      bassStyle: "funk", padStyle: "pad", compStyle: "epiano", leadStyle: "synth", arpStyle: "pluck",
      chords: [[53, 56, 60, 63], [56, 60, 63, 67], [51, 55, 58, 62], [48, 52, 55, 58]],
      chordHits: [0, 6, 12],
      bass: [41,0,41,44, 41,0,48,0, 41,0,44,46, 41,0,39,0, 44,0,44,48, 44,0,51,0, 44,0,48,51, 44,0,41,0, 39,0,39,43, 39,0,46,0, 39,0,43,46, 39,0,37,0, 36,0,36,40, 36,0,43,0, 36,40,43,46, 43,0,40,0],
      leadB: [0,0,72,0, 75,0,77,0, 75,0,72,0, 70,0,0,0, 0,0,75,0, 79,0,77,0, 75,0,72,0, 68,0,0,0, 0,0,74,0, 77,0,75,0, 74,0,70,0, 67,0,0,0, 72,0,70,0, 68,0,67,0, 64,0,67,0, 70,0,0,0],
      kick: [1,0,0,0, 0,0,1,0, 1,0,1,0, 0,0,0,0],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1],
      hat:  [2,1,2,1, 2,1,3,1, 2,1,2,1, 2,1,3,1],
    },
    cards: {
      name: "Beacon Cards (Casino Lounge)",
      sub: "102 BPM · Underground Cyberpunk Acid-Jazz",
      bpm: 102, swing: 0.24, rain: true, kickKind: "kick", snareKind: "rim",
      bassStyle: "sub", padStyle: "pad", compStyle: "epiano", leadStyle: "flute", arpStyle: "epiano",
      chords: [[50, 53, 57, 60, 64], [55, 58, 62, 65, 69], [52, 55, 58, 62], [45, 49, 52, 55, 60]],
      chordHits: [0, 6, 11],
      bass: [38,0,0,0, 41,0,0,0, 45,0,0,0, 43,0,41,0, 43,0,0,0, 46,0,0,0, 50,0,0,0, 48,0,46,0, 40,0,0,0, 43,0,0,0, 46,0,0,0, 43,0,41,0, 33,0,0,0, 37,0,0,0, 40,0,0,0, 37,0,36,0],
      leadB: [0,0,74,0, 77,0,76,0, 74,0,72,0, 69,0,0,0, 0,0,77,0, 81,0,79,0, 77,0,74,0, 70,0,0,0, 0,0,76,0, 74,0,70,0, 69,0,67,0, 65,0,0,0, 69,0,73,0, 76,0,79,0, 76,0,73,0, 69,0,0,0],
      kick: [1,0,0,0, 0,0,0,1, 0,0,1,0, 0,0,0,0],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
      hat:  [2,1,2,1, 2,1,3,1, 2,1,2,1, 2,1,3,1],
    },
    victory: {
      name: "Neo-Kurokawa Victory",
      sub: "118 BPM · Triumphant Arcade Results Fanfare",
      bpm: 118, swing: 0.08, rain: false, kickKind: "housekick", snareKind: "clap",
      bassStyle: "funk", padStyle: "pad", compStyle: "brass", leadStyle: "brass", arpStyle: "epiano",
      chords: [[56, 60, 63, 67], [53, 56, 60, 63], [49, 53, 56, 60], [51, 55, 58, 63]],
      chordHits: [0, 6, 12],
      bass: [44,0,56,0, 44,0,48,51, 44,0,56,0, 51,0,48,46, 41,0,53,0, 41,0,44,48, 41,0,53,0, 48,0,44,41, 37,0,49,0, 37,0,41,44, 37,0,49,0, 44,0,41,39, 39,0,51,0, 39,0,43,46, 39,0,51,0, 46,0,43,39],
      leadB: [75,0,79,80, 84,0,80,79, 75,0,72,75, 80,0,0,0, 77,0,75,72, 68,0,72,75, 77,0,80,82, 84,0,0,0, 80,0,77,73, 68,0,73,77, 80,0,84,82, 80,0,0,0, 79,0,75,70, 75,0,79,82, 87,0,0,0, 0,0,0,0],
      kick: [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,1,0],
      snare:[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
      hat:  [2,1,3,1, 2,1,3,1, 2,1,3,1, 2,1,3,1],
    },
  };

  // 32-Bar (512-step, ~55-75s) 8-Section Arcade Song Arrangement Engine
  const SONG_FORM = ["intro", "verse", "chorus", "verse2", "bridge", "buildup", "climax", "outro"];

  function sectionChord(tr, sec, barIdx) {
    const base = tr.chords;
    if (!base?.length) return null;
    if (sec === "chorus" || sec === "climax") {
      const ch = base[(barIdx + 1) % base.length];
      return ch.map((m, i) => (i === ch.length - 1 ? m + 12 : m));
    }
    if (sec === "bridge" || sec === "buildup") {
      const ch = base[(3 - barIdx) % base.length];
      return [...ch, ch[0] + 14];
    }
    return base[barIdx];
  }

  function scheduleStep(step, t0) {
    const tr = TRACKS[bgmMode] || TRACKS.brawl;
    const stepDur = (60 / tr.bpm) / 4;
    const beatDur = 60 / tr.bpm;
    const step512 = step % 512;
    const secIdx = Math.floor(step512 / 64); // 0..7 (each section = 4 bars = 64 steps)
    const sec = SONG_FORM[secIdx];
    const barStep = step512 % 16;
    const barIdx = Math.floor((step512 % 64) / 16); // 0..3 inside current 4-bar section
    const step64 = step512 % 64;
    const chord = sectionChord(tr, sec, barIdx);
    const isLobby = bgmMode === "lobby";

    // Crash cymbal on major section drops (verse, chorus, climax)
    if (barIdx === 0 && barStep === 0 && !isLobby && (sec === "verse" || sec === "chorus" || sec === "climax")) {
      playDrum("crash", sec === "climax" ? 0.34 : 0.24, t0);
    }

    // 1. Dynamic Drums per Section (half-time bridge, 2-bar snare buildup, bar-4 fills)
    const kickOn = sec === "bridge"
      ? (barStep === 0 || barStep === 10)
      : (sec === "intro" && barIdx < 2 ? (barStep === 0 || barStep === 8) : !!tr.kick[barStep]);
    if (kickOn) playDrum(tr.kickKind || "kick", sec === "climax" ? 0.38 : 0.32, t0);

    const isBuildRoll = sec === "buildup" && ((barIdx === 2 && barStep % 4 === 0) || (barIdx === 3 && barStep % 2 === 0));
    const isBarFill = barIdx === 3 && (barStep === 14 || barStep === 15) && sec !== "bridge";
    const snareOn = isBuildRoll || isBarFill || (sec !== "bridge" && !(sec === "intro" && barIdx < 2) && !!tr.snare[barStep]);
    if (snareOn) {
      const sVol = isBuildRoll ? 0.14 + (barStep / 16) * 0.13 : (isBarFill ? 0.18 : 0.23);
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

    // 2. Pad / Sidechain Supersaw / Gothic Pipe Organ on bar downbeat
    if (barStep === 0 && chord) {
      const padVol = (sec === "bridge" || sec === "climax") ? 0.13 : (isLobby ? 0.105 : 0.095);
      if (tr.padStyle === "supersaw" && sec !== "bridge") {
        playSupersaw(chord, stepDur * 15.6, padVol * 1.15, t0, beatDur);
      } else if (tr.padStyle === "organ") {
        playOrgan(chord, stepDur * 15.6, padVol * 1.1, t0);
      } else {
        playPad(chord, stepDur * 15.6, padVol, t0);
      }
    }

    // 3. Rhythmic Comping: Rhodes / Anime Brass Stabs / Overdrive Guitar Chugs / Shamisen Plucks
    if (chord && tr.chordHits.includes(barStep)) {
      const compStyle = sec === "bridge" ? (isLobby ? "epiano" : "pad") : tr.compStyle;
      if (compStyle === "epiano") {
        chord.forEach((m, ci) => playEpiano(m, stepDur * 5.6, 0.075, t0 + ci * 0.015));
      } else if (compStyle === "brass") {
        playBrass(chord, stepDur * 2.2, sec === "climax" ? 0.115 : 0.09, t0);
      } else if (compStyle === "guitar") {
        playGuitar(chord[0] - 12, stepDur * 1.85, sec === "climax" ? 0.15 : 0.12, t0, "chug");
      } else if (compStyle === "shamisen") {
        playShamisen(chord[barStep % chord.length] + 12, stepDur * 1.9, 0.115, t0);
      } else if (compStyle === "supersaw") {
        playSupersaw(chord, stepDur * 6.5, 0.09, t0, beatDur);
      }
    }

    // 4. Bassline (tracks chorus/bridge chord root automatically + funk slap/pop accents!)
    let bNote = tr.bass[step64];
    if (bNote && (sec === "chorus" || sec === "climax" || sec === "bridge" || sec === "buildup") && chord) {
      const origRoot = tr.chords[barIdx][0];
      const delta = chord[0] - origRoot;
      bNote = bNote + delta;
      if (bNote > 58) bNote -= 12;
      if (bNote < 28) bNote += 12;
    }
    if (bNote && !(sec === "bridge" && barIdx < 2 && barStep % 8 !== 0)) {
      const isPop = tr.bassStyle === "funk" && (bNote >= 50 || barStep === 2 || barStep === 10);
      const bStyle = sec === "bridge" ? "sub" : (tr.bassStyle || "sub");
      playBass(bNote, stepDur * (isPop ? 1.35 : 1.95), sec === "climax" ? 0.30 : 0.26, t0, bStyle, isPop);
    }

    // 5. Sparkling Arpeggio / Baroque Harpsichord / Trance Shimmer / Shamisen Flurry
    const aNote = chord ? chord[(barStep + barIdx) % chord.length] + 12 : 0;
    const playArpNow =
      (bgmMode === "military" && sec !== "outro") || // signature continuous 16th Time Scar trance arp!
      sec === "chorus" || sec === "climax" || sec === "buildup" ||
      (sec === "bridge" && barStep % 2 === 0) ||
      ((sec === "verse2" || sec === "outro") && barStep % 4 === 0);
    if (aNote && playArpNow) {
      const aVol = sec === "bridge" ? 0.058 : (bgmMode === "military" ? 0.068 : isLobby ? 0.036 : 0.052);
      if (tr.arpStyle === "shamisen") playShamisen(aNote, stepDur * 1.15, aVol * 1.35, t0);
      else if (tr.arpStyle === "epiano" || isLobby || sec === "bridge") playEpiano(aNote, stepDur * 1.2, aVol, t0);
      else if (tr.arpStyle === "guitar") playGuitar(aNote - 12, stepDur * 0.9, aVol * 1.1, t0, "chug");
      else playLead(aNote, stepDur * 0.85, aVol, t0, "pluck");
    }

    // 6. Lead Melody & Counter-Harmony (evolves across all 8 sections!)
    const rawLead = tr.leadB?.[step64] || 0;
    if (rawLead && sec !== "intro" && sec !== "bridge") {
      let lNote = rawLead;
      if (sec === "chorus" || sec === "climax") {
        const origRoot = tr.chords[barIdx][0];
        const lift = chord ? (chord[0] - origRoot) : 0;
        lNote = rawLead + lift + (sec === "climax" && barIdx >= 2 ? 12 : 0);
        if (lNote > 90) lNote -= 12;
      } else if (sec === "verse2") {
        if (barIdx % 2 === 1 && barStep % 4 === 0) lNote = rawLead + 3;
      } else if (sec === "buildup" && barIdx >= 2) {
        lNote = 0;
      } else if (sec === "outro" && barIdx >= 2) {
        lNote = 0;
      }

      if (lNote) {
        const lVol = sec === "climax" ? 0.125 : (isLobby ? 0.11 : 0.105);
        playLead(lNote, stepDur * (isLobby ? 3.0 : 2.2), lVol, t0, tr.leadStyle || "brass");
        if (sec === "climax" && barStep % 4 === 0) {
          playLead(lNote - 5, stepDur * 1.8, 0.05, t0, "pluck");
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

  function fadeBgmTo(targetGain, durSec) {
    if (!ac || !bgmFadeGain) return;
    const now = ac.currentTime;
    const cur = bgmFadeGain.gain.value;
    bgmFadeGain.gain.cancelScheduledValues(now);
    bgmFadeGain.gain.setValueAtTime(cur, now);
    bgmFadeGain.gain.linearRampToValueAtTime(targetGain, now + Math.max(0.02, durSec));
  }

  function startSynthFallback(target) {
    if (bgmMode !== target) return;
    const c = ensureCtx();
    bgmNextTime = c ? c.currentTime + 0.04 : 0;
    startRainAmbience(!!TRACKS[target].rain);
    if (c && bgmFadeGain) {
      bgmFadeGain.gain.cancelScheduledValues(c.currentTime);
      bgmFadeGain.gain.setValueAtTime(0.001, c.currentTime);
      bgmFadeGain.gain.linearRampToValueAtTime(1, c.currentTime + 0.75);
    }
    if (!bgmTimer) bgmTimer = setInterval(pumpScheduler, 25);
  }

  const JUKEBOX_BATTLE_MODES = new Set(["rooftop", "shrine", "volcano", "military", "lab", "brawl", "bomber"]);

  function startBgm(mode = "brawl", opts = {}) {
    let resolved = mode;
    if (!opts?.raw) {
      const jb = window.BeaconCosmetics?.getJukebox?.();
      if (jb) {
        if ((mode === "lobby" || mode.startsWith("lobby_") || opts?.isLobby) && jb.lobby) resolved = jb.lobby;
        else if (!opts?.isLobby && !mode.startsWith("lobby_") && JUKEBOX_BATTLE_MODES.has(mode) && jb.battle) resolved = jb.battle;
      }
    }
    const target = (BGM_FILES[resolved] || TRACKS[resolved]) ? resolved : "brawl";
    const fileUrl = BGM_FILES[target];
    if (bgmMode === target && (bgmTimer || (bgmAudio && !bgmAudio.paused))) {
      if (bgmAudio && !bgmAudio.paused) rampAudioVolume(bgmTargetVol(), 450);
      else fadeBgmTo(1, 0.45);
      return;
    }
    const seq = ++bgmSwapSeq;
    if (bgmFadeTimer) { clearTimeout(bgmFadeTimer); bgmFadeTimer = null; }
    if (bgmVolRaf) { cancelAnimationFrame(bgmVolRaf); bgmVolRaf = null; }
    const wasPlaying = !!(bgmTimer || (bgmAudio && !bgmAudio.paused));
    const immediate = !!opts?.immediate;

    const beginNext = () => {
      if (seq !== bgmSwapSeq) return;
      if (bgmTimer) { clearInterval(bgmTimer); bgmTimer = null; }
      if (bgmAudio) {
        try { bgmAudio.pause(); } catch {}
      }
      startRainAmbience(false);
      bgmMode = target;
      bgmStep = 0;
      if (fileUrl) {
        if (!bgmAudio) {
          bgmAudio = new Audio();
          bgmAudio.loop = true;
          bgmAudio.preload = "auto";
          // Explicit onended loop handler (WebKitGTK/GStreamer often ignores HTMLAudioElement.loop)
          bgmAudio.onended = () => {
            if (!bgmMode || muted) return;
            restartBgmTrack();
          };
        }
        bgmAudio.onerror = () => startSynthFallback(target);
        if (bgmAudio.getAttribute("data-src") !== fileUrl) {
          bgmAudio.src = fileUrl;
          bgmAudio.setAttribute("data-src", fileUrl);
        }
        bgmAudio.currentTime = 0;
        bgmAudio.volume = immediate ? bgmTargetVol() : 0.01;
        const p = bgmAudio.play();
        if (p && typeof p.then === "function") {
          p.then(() => {
            bgmPendingUnlock = false;
            if (!immediate) rampAudioVolume(bgmTargetVol(), 750);
          }).catch(() => {
            bgmPendingUnlock = true;
          });
        } else if (!immediate) {
          rampAudioVolume(bgmTargetVol(), 750);
        }
        return;
      }
      startSynthFallback(target);
    };

    if (!immediate && wasPlaying) {
      if (bgmAudio && !bgmAudio.paused) {
        rampAudioVolume(0, 380, beginNext);
      } else if (ac && bgmFadeGain) {
        fadeBgmTo(0.001, 0.4);
        bgmFadeTimer = setTimeout(beginNext, 420);
      } else {
        beginNext();
      }
    } else {
      beginNext();
    }
  }

  function stopBgm(immediate = false) {
    const seq = ++bgmSwapSeq;
    if (bgmFadeTimer) { clearTimeout(bgmFadeTimer); bgmFadeTimer = null; }
    if (bgmVolRaf) { cancelAnimationFrame(bgmVolRaf); bgmVolRaf = null; }
    const finishStop = () => {
      if (seq !== bgmSwapSeq) return;
      if (bgmTimer) { clearInterval(bgmTimer); bgmTimer = null; }
      if (bgmAudio) {
        try { bgmAudio.pause(); bgmAudio.currentTime = 0; } catch {}
      }
      startRainAmbience(false);
      bgmMode = null;
      bgmPendingUnlock = false;
    };
    const wasPlaying = !!(bgmTimer || (bgmAudio && !bgmAudio.paused));
    if (!immediate && wasPlaying) {
      if (bgmAudio && !bgmAudio.paused) {
        rampAudioVolume(0, 400, finishStop);
      } else if (ac && bgmFadeGain) {
        fadeBgmTo(0.001, 0.45);
        bgmFadeTimer = setTimeout(finishStop, 470);
      } else {
        finishStop();
      }
    } else {
      finishStop();
    }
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
