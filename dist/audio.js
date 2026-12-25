// Zero-asset procedural Dark Gothic Arcade Web Audio + Adaptive Soundtrack for DUSKWARD.
// Triggered strictly from the frontend state-diff loop; never imported by dist/sim.js.

const MUTE_STORAGE_KEY = "duskward_muted";
const MUSIC_MUTE_STORAGE_KEY = "duskward_music_muted";
const MAX_VOICES = 20;
const MASTER_GAIN = 0.48;

const COOLDOWNS_MS = Object.freeze({
  weaponFire: 55,
  enemyHit: 38,
  enemyKill: 44,
  xpPickup: 28,
  playerHit: 180,
  coldTick: 400,
  bossSpawn: 900,
  altarTick: 190,
  mineBoom: 80,
  wallBlock: 55,
  soulPickup: 35,
  bellToll: 90,
  casinoTick: 28,
  coinClink: 32,
});

// Crystalline pentatonic chime scale: C5, D5, E5, G5, A5, C6, D6, E6
const XP_PENTATONIC_HZ = Object.freeze([
  523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51,
]);

// Resonant gothic minor-add9 arpeggio (D4, F4, A4, E5)
const LEVEL_UP_CHORD_HZ = Object.freeze([293.66, 349.23, 440.0, 659.25]);

// Cathedral evolution chord (D4, A4, D5, F5, A5, D6)
const EVOLVE_CHORD_HZ = Object.freeze([293.66, 440.0, 587.33, 698.46, 880.0, 1174.66]);

// D Harmonic Minor gothic arpeggio notes for adaptive soundtrack
const GOTHIC_ARP_CALM = Object.freeze([146.83, 220.0, 293.66, 349.23, 220.0, 329.63, 293.66, 174.61]);
const GOTHIC_ARP_TENSE = Object.freeze([146.83, 220.0, 233.08, 293.66, 349.23, 293.66, 277.18, 220.0]);
const GOTHIC_ARP_BOSS = Object.freeze([146.83, 146.83, 233.08, 220.0, 293.66, 277.18, 233.08, 220.0]);

function readFlag(key) {
  try { return window.localStorage?.getItem(key) === "1"; } catch { return false; }
}
function writeFlag(key, val) {
  try { window.localStorage?.setItem(key, val ? "1" : "0"); } catch { /* ignore */ }
}

export class GothicAudio {
  constructor() {
    this.ctx = null;
    this.compressor = null;
    this.master = null;
    this.musicBus = null;
    this.noiseBuffer = null;
    this.unavailable = false;

    this.muted = readFlag(MUTE_STORAGE_KEY);
    this.musicMuted = readFlag(MUSIC_MUTE_STORAGE_KEY);
    this.hidden = typeof document !== "undefined" ? Boolean(document.hidden) : false;

    this.activeVoices = 0;
    this.lastPlayed = Object.create(null);
    this.xpComboStep = 0;
    this.lastXpTime = 0;

    // Adaptive procedural soundtrack scheduler
    this.musicState = { mode: "title", gameTime: 0, bossAlive: false, ducked: false, styleRankIdx: 0 };
    this.musicTimer = null;
    this.musicStep = 0;
    this.droneOscA = null;
    this.droneOscB = null;
    this.droneGain = null;
  }

  isMuted() { return this.muted; }
  isMusicMuted() { return this.musicMuted; }

  toggleMute() {
    this.muted = !this.muted;
    writeFlag(MUTE_STORAGE_KEY, this.muted);
    this._syncGains();
    return this.muted;
  }

  toggleMusicMute() {
    this.musicMuted = !this.musicMuted;
    writeFlag(MUSIC_MUTE_STORAGE_KEY, this.musicMuted);
    this._syncGains();
    return this.musicMuted;
  }

  setHidden(isHidden) {
    this.hidden = Boolean(isHidden);
    this._syncGains();
  }

  updateMusicState(state) {
    this.musicState = { ...this.musicState, ...state };
    this._syncGains();
  }

  unlock() {
    if (this.unavailable) return;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) {
          this.unavailable = true;
          return;
        }
        const ctx = new AC();
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-16, ctx.currentTime);
        compressor.ratio.setValueAtTime(5, ctx.currentTime);
        compressor.attack.setValueAtTime(0.004, ctx.currentTime);
        compressor.release.setValueAtTime(0.16, ctx.currentTime);

        const master = ctx.createGain();
        master.gain.setValueAtTime(this._targetMasterGain(), ctx.currentTime);

        const musicBus = ctx.createGain();
        musicBus.gain.setValueAtTime(this._targetMusicGain(), ctx.currentTime);

        compressor.connect(master);
        musicBus.connect(master);
        master.connect(ctx.destination);

        this.ctx = ctx;
        this.compressor = compressor;
        this.master = master;
        this.musicBus = musicBus;
        this.noiseBuffer = this._createNoiseBuffer(ctx);

        this._startAdaptiveMusic();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      this._syncGains();
    } catch {
      this.unavailable = true;
    }
  }

  _targetMasterGain() {
    return this.muted || this.hidden ? 0 : MASTER_GAIN;
  }

  _targetMusicGain() {
    if (this.muted || this.musicMuted || this.hidden) return 0;
    const { mode, ducked, bossAlive, styleRankIdx = 0 } = this.musicState;
    if (mode === "dying" || mode === "gameover") return 0.05;
    if (ducked) return 0.14;
    if (mode === "title") return 0.24;
    if (bossAlive) return 0.44;
    return styleRankIdx >= 4 ? 0.40 : 0.34;
  }

  _syncGains() {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(this._targetMasterGain(), now, 0.02);
    if (this.musicBus) {
      this.musicBus.gain.cancelScheduledValues(now);
      this.musicBus.gain.setTargetAtTime(this._targetMusicGain(), now, 0.08);
    }
  }

  // --- Adaptive Dark-Gothic Soundtrack (subtle drone + evolving minor arpeggio/pulse) ---
  _startAdaptiveMusic() {
    if (!this.ctx || !this.musicBus) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Warm dark cello drone (D2 + A2 heavily low-passed)
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(190, now);
    lp.Q.setValueAtTime(1.2, now);

    const droneGain = ctx.createGain();
    droneGain.gain.setValueAtTime(0.16, now);

    const oscA = ctx.createOscillator();
    oscA.type = "sawtooth";
    oscA.frequency.setValueAtTime(73.42, now); // D2
    const oscB = ctx.createOscillator();
    oscB.type = "triangle";
    oscB.frequency.setValueAtTime(110.0, now); // A2

    oscA.connect(lp);
    oscB.connect(lp);
    lp.connect(droneGain);
    droneGain.connect(this.musicBus);
    oscA.start(now);
    oscB.start(now);

    this.droneOscA = oscA;
    this.droneOscB = oscB;
    this.droneGain = droneGain;

    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = setInterval(() => this._tickMusicStep(), 240);
  }

  _tickMusicStep() {
    if (this.unavailable || !this.ctx || this.ctx.state !== "running") return;
    if (this.muted || this.musicMuted || this.hidden) return;
    const { mode, gameTime, bossAlive, ducked, styleRankIdx = 0 } = this.musicState;
    if (mode === "dying" || mode === "gameover") { this.musicStep++; return; }
    if (ducked && this.musicStep % 2 === 1) { this.musicStep++; return; }

    const ctx = this.ctx;
    const t = ctx.currentTime + 0.01;
    const step = this.musicStep++;

    // Cozy melancholic lute & soft lantern crackle in The Hollow Market Shopkeeper
    if (mode === "shop") {
      if (step % 2 === 0) {
        const luteNotes = [293.66, 349.23, 440.0, 523.25, 440.0, 392.0, 349.23, 329.63];
        const note = luteNotes[(step >> 1) % luteNotes.length];
        this._musicPluck(t, note, 0.55, 0.09, 1350, "triangle");
      }
      if (step % 6 === 0 && this.noiseBuffer) {
        // Subtle lantern ember crackle
        this._playFilteredNoise({ startTime: t, duration: 0.04, gainPeak: 0.035, filterType: "highpass", freqStart: 3800, q: 1.5 });
      }
      return;
    }

    // Title screen plays sparse, haunting bells every 4 steps
    if (mode === "title") {
      if (step % 4 === 0) {
        const note = GOTHIC_ARP_CALM[(step / 4) % GOTHIC_ARP_CALM.length | 0];
        this._musicPluck(t, note, 0.52, 0.08, 650, "triangle");
      }
      return;
    }

    const intensity = bossAlive ? 3 : gameTime >= 120 ? 2 : gameTime >= 60 ? 1 : 0;
    const stageId = this.musicState.stageId || "forest";
    // Stage-specific adaptive dark-fantasy soundtracks:
    // - Whisperwood: D Minor dark baroque harpsichord
    // - Bone Crypt: C Phrygian haunting cathedral pipe-organ
    // - Frost Tundra: F# Minor crystalline glacial celesta
    const stageProfiles = {
      forest: {
        calm: GOTHIC_ARP_CALM,
        tense: GOTHIC_ARP_TENSE,
        boss: GOTHIC_ARP_BOSS,
        droneA: 73.42, droneB: 110.0,
        wave: "triangle", cutoff: 880, dur: 0.34,
        bass: [73.42, 73.42, 87.31, 82.41, 73.42, 110.0, 98.0, 87.31],
      },
      crypt: {
        calm: [130.81, 138.59, 155.56, 196.0, 155.56, 138.59, 130.81, 116.54],
        tense: [261.63, 277.18, 311.13, 392.0, 415.30, 392.0, 311.13, 277.18],
        boss: [261.63, 311.13, 392.0, 415.30, 523.25, 415.30, 392.0, 277.18],
        droneA: 65.41, droneB: 98.0,
        wave: "sawtooth", cutoff: 540, dur: 0.44,
        bass: [65.41, 65.41, 69.30, 77.78, 65.41, 98.0, 92.50, 69.30],
      },
      tundra: {
        calm: [369.99, 440.0, 554.37, 659.25, 554.37, 440.0, 493.88, 369.99],
        tense: [369.99, 440.0, 554.37, 739.99, 659.25, 554.37, 493.88, 440.0],
        boss: [369.99, 493.88, 554.37, 739.99, 880.0, 739.99, 659.25, 554.37],
        droneA: 92.50, droneB: 138.59,
        wave: "sine", cutoff: 1950, dur: 0.46,
        bass: [92.50, 92.50, 110.0, 103.83, 92.50, 138.59, 123.47, 110.0],
      },
    };
    const prof = stageProfiles[stageId] || stageProfiles.forest;
    if (this.droneOscA && this.droneOscB) {
      this.droneOscA.frequency.setTargetAtTime(prof.droneA, t, 0.35);
      this.droneOscB.frequency.setTargetAtTime(prof.droneB, t, 0.35);
    }
    const seq = bossAlive ? prof.boss : intensity >= 1 ? prof.tense : prof.calm;

    // Arpeggio cadence accelerates smoothly as night escalates
    if (intensity >= 2 || step % 2 === 0) {
      const idx = (intensity >= 2 ? step : step >> 1) % seq.length;
      const hz = seq[idx];
      this._musicPluck(
        t, hz,
        bossAlive ? 0.24 : prof.dur,
        bossAlive ? 0.11 : (stageId === "crypt" ? 0.065 : 0.085),
        bossAlive ? 1280 : prof.cutoff,
        bossAlive ? "sawtooth" : prof.wave,
      );
      if (stageId === "crypt" && step % 4 === 0) {
        this._musicPluck(t, hz * 1.498, 0.48, 0.045, 520, "triangle");
      }
      if (stageId === "tundra" && step % 6 === 0) {
        this._musicPluck(t, hz * 2, 0.38, 0.04, 2400, "sine");
      }
    }

    // Subtle deep gothic heartbeat pulse past 1:00, pounding boss motif, OR DMC Style Rank S/SS/SSS driving groove!
    const stylish = styleRankIdx >= 4;
    if ((intensity >= 1 && step % 4 === 0) || ((bossAlive || stylish) && step % 2 === 0)) {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(bossAlive || styleRankIdx >= 6 ? 98 : 78, t);
      osc.frequency.exponentialRampToValueAtTime(36, t + 0.14);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(bossAlive || styleRankIdx >= 6 ? 0.25 : 0.16, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(g);
      g.connect(this.musicBus);
      osc.start(t);
      osc.stop(t + 0.18);
      osc.onended = () => { try { osc.disconnect(); g.disconnect(); } catch {} };
    }
    if ((stylish || bossAlive) && !ducked) {
      this._musicPluck(t, prof.bass[step % prof.bass.length], 0.2, (bossAlive || styleRankIdx >= 6) ? 0.14 : 0.1, (bossAlive || styleRankIdx >= 6) ? 740 : 480, "sawtooth");
      if (step % 2 === 1 && this.noiseBuffer) {
        this._playFilteredNoise({
          startTime: t, duration: 0.032, gainPeak: (bossAlive || styleRankIdx >= 5) ? 0.06 : 0.04,
          filterType: "highpass", freqStart: 5600, q: 1.5,
        });
      }
    }
  }

  _musicPluck(t, hz, dur, vol, cutoff, type) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(hz, t);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(cutoff, t);
    lp.frequency.exponentialRampToValueAtTime(220, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.musicBus);
    osc.start(t);
    osc.stop(t + dur + 0.02);
    osc.onended = () => { try { osc.disconnect(); lp.disconnect(); g.disconnect(); } catch {} };
  }

  _createNoiseBuffer(ctx) {
    const length = Math.max(1, Math.floor(ctx.sampleRate * 0.45));
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  _jitter(hz) {
    return hz * (1 + (Math.random() - 0.5) * 0.08);
  }

  _canPlay(key) {
    if (this.unavailable || !this.ctx || this.ctx.state !== "running") return false;
    if (this.muted || this.hidden) return false;
    if (this.activeVoices >= MAX_VOICES) return false;
    const cd = COOLDOWNS_MS[key];
    if (cd) {
      const nowMs = performance.now();
      const prev = this.lastPlayed[key] || 0;
      if (nowMs - prev < cd) return false;
      this.lastPlayed[key] = nowMs;
    }
    return true;
  }

  _registerVoice(source, nodes) {
    this.activeVoices++;
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      for (let i = 0; i < nodes.length; i++) {
        try { nodes[i].disconnect(); } catch { /* ignore */ }
      }
    };
    source.onended = cleanup;
  }

  _playFilteredNoise({ startTime, duration, gainPeak, filterType, freqStart, freqEnd = null, q = 1.4 }) {
    if (!this.ctx || !this.noiseBuffer || this.activeVoices >= MAX_VOICES) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd) filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startTime + duration);
    filter.Q.setValueAtTime(q, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor);

    this._registerVoice(src, [src, filter, gain]);
    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }

  _playTone({ startTime, duration, type = "triangle", freqStart, freqEnd = null, gainPeak = 0.18, lpFreq = 0 }) {
    if (!this.ctx || this.activeVoices >= MAX_VOICES) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), startTime + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    const nodes = [osc, gain];
    if (lpFreq > 0) {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(lpFreq, startTime);
      osc.connect(lp);
      lp.connect(gain);
      nodes.push(lp);
    } else {
      osc.connect(gain);
    }
    gain.connect(this.compressor);
    this._registerVoice(osc, nodes);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  // --- Distinct Per-Weapon Sonic Signatures ---
  playWeaponFire(weaponId = "whip", evolved = false) {
    if (!this._canPlay("weaponFire")) return;
    const t = this.ctx.currentTime;

    if (weaponId === "whip") {
      // Sharp leather-snap crack + metallic swoosh
      this._playFilteredNoise({
        startTime: t, duration: evolved ? 0.13 : 0.09,
        gainPeak: evolved ? 0.24 : 0.19,
        filterType: "bandpass", freqStart: this._jitter(3400), freqEnd: this._jitter(820), q: 1.8,
      });
      this._playTone({
        startTime: t + 0.014, duration: 0.055, type: "sawtooth",
        freqStart: this._jitter(evolved ? 640 : 480), freqEnd: this._jitter(120), gainPeak: 0.13, lpFreq: 1900,
      });
    } else if (weaponId === "knife" || weaponId === "boomerang") {
      // Crisp steel zing / slicing whistle
      this._playTone({
        startTime: t, duration: 0.08, type: "triangle",
        freqStart: this._jitter(1480), freqEnd: this._jitter(560), gainPeak: 0.13, lpFreq: 3200,
      });
      this._playFilteredNoise({
        startTime: t, duration: 0.05, gainPeak: 0.11,
        filterType: "highpass", freqStart: 2800, q: 1.6,
      });
    } else if (weaponId === "lightning") {
      // Deep crackling thunderclap + high-voltage snap
      this._playFilteredNoise({
        startTime: t, duration: evolved ? 0.28 : 0.2, gainPeak: 0.28,
        filterType: "bandpass", freqStart: 1900, freqEnd: 260, q: 0.85,
      });
      this._playTone({
        startTime: t, duration: 0.18, type: "sawtooth",
        freqStart: this._jitter(165), freqEnd: 46, gainPeak: 0.22, lpFreq: 420,
      });
    } else if (weaponId === "frost_nova") {
      // Glassy crystalline ice shatter chime
      this._playTone({
        startTime: t, duration: 0.22, type: "sine",
        freqStart: this._jitter(1568), freqEnd: this._jitter(1046), gainPeak: 0.16,
      });
      this._playFilteredNoise({
        startTime: t, duration: 0.16, gainPeak: 0.15,
        filterType: "highpass", freqStart: 3200, q: 1.4,
      });
    } else if (weaponId === "retro_blaster") {
      // Punchy revolver gunshot pop + bright crack
      this._playTone({
        startTime: t, duration: 0.065, type: "triangle",
        freqStart: this._jitter(260), freqEnd: 62, gainPeak: 0.26, lpFreq: 950,
      });
      this._playFilteredNoise({
        startTime: t, duration: 0.055, gainPeak: 0.22,
        filterType: "bandpass", freqStart: 2400, freqEnd: 700, q: 1.2,
      });
    } else if (weaponId === "soul_drain") {
      // Eerie pulsing siphon hum
      this._playTone({
        startTime: t, duration: 0.14, type: "sine",
        freqStart: this._jitter(233), freqEnd: this._jitter(311), gainPeak: 0.13,
      });
    } else if (weaponId === "censer") {
      // Heavy chain-whoosh + roaring fire crackle
      this._playFilteredNoise({
        startTime: t, duration: 0.18, gainPeak: 0.2,
        filterType: "bandpass", freqStart: 1400, freqEnd: 460, q: 1.3,
      });
      this._playTone({
        startTime: t, duration: 0.14, type: "sawtooth",
        freqStart: this._jitter(220), freqEnd: 92, gainPeak: 0.14, lpFreq: 780,
      });
    } else if (weaponId === "crossbow") {
      // Crisp bowstring twang + high steel zip
      this._playTone({
        startTime: t, duration: 0.09, type: "triangle",
        freqStart: this._jitter(820), freqEnd: this._jitter(260), gainPeak: 0.18, lpFreq: 2600,
      });
      this._playFilteredNoise({ startTime: t, duration: 0.045, gainPeak: 0.12, filterType: "highpass", freqStart: 3000, q: 1.6 });
    } else if (weaponId === "mortar") {
      // Whistling lob thump
      this._playTone({
        startTime: t, duration: 0.15, type: "sine",
        freqStart: this._jitter(190), freqEnd: 74, gainPeak: 0.24, lpFreq: 520,
      });
      this._playTone({
        startTime: t + 0.05, duration: 0.26, type: "sine",
        freqStart: 620, freqEnd: 340, gainPeak: 0.07,
      });
    } else if (weaponId === "bell") {
      // Soft eerie manifest shimmer before the deep toll
      this._playTone({ startTime: t, duration: 0.2, type: "sine", freqStart: 587.33, freqEnd: 554.37, gainPeak: 0.08 });
    } else if (weaponId === "guillotine") {
      // Metallic iron winch hoist before the blade falls
      this._playTone({ startTime: t, duration: 0.12, type: "triangle", freqStart: 420, freqEnd: 740, gainPeak: 0.12, lpFreq: 2000 });
    } else if (weaponId === "chains") {
      // Metallic barbed chain rattle & harpoon snap
      this._playFilteredNoise({ startTime: t, duration: 0.12, gainPeak: 0.18, filterType: "bandpass", freqStart: 2800, freqEnd: 1100, q: 2.2 });
      this._playTone({ startTime: t, duration: 0.09, type: "sawtooth", freqStart: 310, freqEnd: 140, gainPeak: 0.14, lpFreq: 1400 });
    } else if (weaponId === "mirror") {
      // Prismatic crystalline mirror conjure chime
      this._playTone({ startTime: t, duration: 0.24, type: "sine", freqStart: 1046.5, freqEnd: 1318.5, gainPeak: 0.14 });
      this._playTone({ startTime: t + 0.04, duration: 0.22, type: "sine", freqStart: 1567.98, gainPeak: 0.09 });
    } else if (weaponId === "plague") {
      // Soft glass flask toss whoosh
      this._playFilteredNoise({ startTime: t, duration: 0.1, gainPeak: 0.12, filterType: "bandpass", freqStart: 1200, freqEnd: 620, q: 1.4 });
    } else {
      // Arcane Wand / Mine plant shimmer
      this._playTone({
        startTime: t, duration: 0.09, type: "sine",
        freqStart: this._jitter(660), freqEnd: this._jitter(380), gainPeak: 0.14,
      });
      this._playFilteredNoise({
        startTime: t, duration: 0.06, gainPeak: 0.09,
        filterType: "bandpass", freqStart: 2200, freqEnd: 1100, q: 2.2,
      });
    }
  }

  playBellToll(evolved = false) {
    if (!this._canPlay("bellToll")) return;
    const t = this.ctx.currentTime;
    // Deep resonant haunted bronze cathedral bell (fundamental + metallic inharmonic partials)
    const base = evolved ? 220 : 196;
    this._playTone({ startTime: t, duration: 0.95, type: "triangle", freqStart: base, gainPeak: 0.24, lpFreq: 1600 });
    this._playTone({ startTime: t, duration: 0.72, type: "sine", freqStart: base * 2.41, gainPeak: 0.12 });
    this._playTone({ startTime: t, duration: 0.45, type: "sine", freqStart: base * 3.85, gainPeak: 0.06 });
  }

  playWallBlock() {
    if (!this._canPlay("wallBlock")) return;
    const t = this.ctx.currentTime;
    // Crisp stone-chip impact tick
    this._playFilteredNoise({ startTime: t, duration: 0.045, gainPeak: 0.16, filterType: "bandpass", freqStart: 1950, freqEnd: 700, q: 2.4 });
    this._playTone({ startTime: t, duration: 0.04, type: "triangle", freqStart: this._jitter(310), freqEnd: 120, gainPeak: 0.12, lpFreq: 900 });
  }

  playWallRicochet() {
    if (!this._canPlay("wallBlock")) return;
    const t = this.ctx.currentTime;
    // Metallic stone ricochet ping!
    this._playTone({ startTime: t, duration: 0.14, type: "sine", freqStart: this._jitter(1760), freqEnd: this._jitter(1240), gainPeak: 0.16 });
    this._playTone({ startTime: t, duration: 0.08, type: "triangle", freqStart: this._jitter(2640), gainPeak: 0.07 });
  }

  playFamiliarStrike() {
    if (!this._canPlay("enemyHit")) return;
    const t = this.ctx.currentTime;
    this._playFilteredNoise({ startTime: t, duration: 0.07, gainPeak: 0.13, filterType: "bandpass", freqStart: 2200, freqEnd: 900, q: 2.0 });
  }

  playSoulPickup() {
    if (!this._canPlay("soulPickup")) return;
    const t = this.ctx.currentTime;
    this._playTone({ startTime: t, duration: 0.2, type: "sine", freqStart: this._jitter(987.77), gainPeak: 0.15 });
    this._playTone({ startTime: t + 0.035, duration: 0.22, type: "triangle", freqStart: this._jitter(1479.98), gainPeak: 0.1, lpFreq: 3200 });
  }

  playChestOpen() {
    if (!this._canPlay("chestOpen")) return;
    const t = this.ctx.currentTime;
    // Heavy wooden creak + golden treasure arpeggio
    this._playTone({ startTime: t, duration: 0.16, type: "sawtooth", freqStart: 130, freqEnd: 175, gainPeak: 0.12, lpFreq: 420 });
    const chord = [440, 554.37, 659.25, 880];
    for (let i = 0; i < chord.length; i++) {
      this._playTone({ startTime: t + 0.1 + i * 0.055, duration: 0.55, type: "triangle", freqStart: chord[i], gainPeak: 0.16, lpFreq: 2600 });
    }
  }

  playRelicClaim(rarity = "common") {
    if (!this._canPlay("relicClaim")) return;
    const t = this.ctx.currentTime;
    const notes = rarity === "mythic"
      ? [293.66, 440, 587.33, 739.99, 880, 1174.66]
      : rarity === "rare"
      ? [349.23, 523.25, 659.25, 880]
      : [440, 587.33, 880];
    for (let i = 0; i < notes.length; i++) {
      this._playTone({
        startTime: t + i * 0.05, duration: rarity === "mythic" ? 0.95 : 0.55,
        type: i % 2 === 0 ? "triangle" : "sine", freqStart: notes[i],
        gainPeak: rarity === "mythic" ? 0.2 : 0.15, lpFreq: 2800,
      });
    }
  }

  playMiniBossHorn() {
    if (!this._canPlay("bossSpawn")) return;
    const t = this.ctx.currentTime;
    this._playTone({ startTime: t, duration: 0.65, type: "sawtooth", freqStart: 110, freqEnd: 103.8, gainPeak: 0.2, lpFreq: 460 });
    this._playTone({ startTime: t + 0.12, duration: 0.62, type: "triangle", freqStart: 164.8, freqEnd: 155.5, gainPeak: 0.16, lpFreq: 680 });
  }

  playShopBuy() {
    if (!this._canPlay("shopBuy")) return;
    const t = this.ctx.currentTime;
    // Crisp metallic coin-clink
    this._playTone({ startTime: t, duration: 0.12, type: "sine", freqStart: 1318.5, gainPeak: 0.16 });
    this._playTone({ startTime: t + 0.055, duration: 0.24, type: "sine", freqStart: 1760, gainPeak: 0.18 });
  }

  playMineBoom() {
    if (!this._canPlay("mineBoom")) return;
    const t = this.ctx.currentTime;
    this._playTone({ startTime: t, duration: 0.24, type: "sine", freqStart: 125, freqEnd: 34, gainPeak: 0.36, lpFreq: 380 });
    this._playFilteredNoise({
      startTime: t, duration: 0.24, gainPeak: 0.24,
      filterType: "lowpass", freqStart: 1200, freqEnd: 160, q: 0.9,
    });
  }

  playEnemyHit() {
    if (!this._canPlay("enemyHit")) return;
    const t = this.ctx.currentTime;
    this._playTone({
      startTime: t, duration: 0.052, type: "triangle",
      freqStart: this._jitter(175), freqEnd: this._jitter(56), gainPeak: 0.26, lpFreq: 620,
    });
    this._playFilteredNoise({ startTime: t, duration: 0.03, gainPeak: 0.08, filterType: "lowpass", freqStart: 950, q: 0.9 });
  }

  playEnemyKill() {
    if (!this._canPlay("enemyKill")) return;
    const t = this.ctx.currentTime;
    this._playTone({
      startTime: t, duration: 0.11, type: "sine",
      freqStart: this._jitter(155), freqEnd: this._jitter(40), gainPeak: 0.34, lpFreq: 480,
    });
    this._playFilteredNoise({
      startTime: t + 0.005, duration: 0.085, gainPeak: 0.11,
      filterType: "bandpass", freqStart: 1200, freqEnd: 420, q: 1.1,
    });
  }

  playXpPickup() {
    if (!this._canPlay("xpPickup")) return;
    const nowMs = performance.now();
    if (nowMs - this.lastXpTime <= 400) {
      this.xpComboStep = Math.min(XP_PENTATONIC_HZ.length - 1, this.xpComboStep + 1);
    } else {
      this.xpComboStep = 0;
    }
    this.lastXpTime = nowMs;
    const t = this.ctx.currentTime;
    const baseHz = this._jitter(XP_PENTATONIC_HZ[this.xpComboStep]);
    this._playTone({ startTime: t, duration: 0.16, type: "sine", freqStart: baseHz, gainPeak: 0.17 });
    this._playTone({ startTime: t, duration: 0.1, type: "triangle", freqStart: baseHz * 2, gainPeak: 0.05 });
  }

  playPlayerHit() {
    if (!this._canPlay("playerHit")) return;
    const t = this.ctx.currentTime;
    this._playTone({
      startTime: t, duration: 0.18, type: "sawtooth",
      freqStart: this._jitter(128), freqEnd: this._jitter(44), gainPeak: 0.34, lpFreq: 360,
    });
  }

  playDash() {
    if (!this._canPlay("dash")) return;
    const t = this.ctx.currentTime;
    this._playFilteredNoise({
      startTime: t, duration: 0.16, gainPeak: 0.2,
      filterType: "bandpass", freqStart: 1900, freqEnd: 380, q: 1.6,
    });
    this._playTone({ startTime: t, duration: 0.12, type: "triangle", freqStart: 280, freqEnd: 110, gainPeak: 0.14, lpFreq: 900 });
  }

  playPerfectDodge() {
    if (!this._canPlay("perfectDodge")) return;
    const t = this.ctx.currentTime;
    this._playTone({ startTime: t, duration: 0.28, type: "sine", freqStart: 1174.66, gainPeak: 0.2 });
    this._playTone({ startTime: t + 0.045, duration: 0.36, type: "triangle", freqStart: 1760.0, gainPeak: 0.18, lpFreq: 3800 });
  }

  playAltarChannelTick(progress) {
    if (!this._canPlay("altarTick")) return;
    const t = this.ctx.currentTime;
    const hz = 220 + progress * 330;
    this._playTone({ startTime: t, duration: 0.18, type: "sine", freqStart: hz, freqEnd: hz * 1.06, gainPeak: 0.11 });
  }

  playAltarComplete() {
    if (!this._canPlay("altarComplete")) return;
    const t = this.ctx.currentTime;
    const notes = [293.66, 440.0, 587.33, 880.0];
    for (let i = 0; i < notes.length; i++) {
      this._playTone({
        startTime: t + i * 0.045, duration: 0.85, type: i === 0 ? "triangle" : "sine",
        freqStart: notes[i], gainPeak: 0.18, lpFreq: 2600,
      });
    }
  }

  playStreakRank() {
    if (!this._canPlay("streakRank")) return;
    const t = this.ctx.currentTime;
    this._playTone({ startTime: t, duration: 0.22, type: "triangle", freqStart: 440, freqEnd: 587.33, gainPeak: 0.18, lpFreq: 2200 });
    this._playTone({ startTime: t + 0.07, duration: 0.32, type: "sine", freqStart: 880, gainPeak: 0.15 });
  }

  playLanternIgnite() {
    if (!this._canPlay("lanternIgnite")) return;
    const t = this.ctx.currentTime;
    this._playFilteredNoise({
      startTime: t, duration: 0.06, gainPeak: 0.22,
      filterType: "highpass", freqStart: 3200, q: 2.0,
    });
    this._playFilteredNoise({
      startTime: t + 0.05, duration: 0.34, gainPeak: 0.16,
      filterType: "bandpass", freqStart: 420, freqEnd: 1100, q: 1.1,
    });
    this._playTone({ startTime: t + 0.06, duration: 0.45, type: "sine", freqStart: 293.66, freqEnd: 440, gainPeak: 0.11 });
  }

  playLevelUp() {
    if (!this._canPlay("levelUp")) return;
    const baseT = this.ctx.currentTime;
    for (let i = 0; i < LEVEL_UP_CHORD_HZ.length; i++) {
      this._playTone({
        startTime: baseT + i * 0.058, duration: 0.72,
        type: i === 0 ? "triangle" : "sine", freqStart: this._jitter(LEVEL_UP_CHORD_HZ[i]),
        gainPeak: 0.18, lpFreq: 2400,
      });
    }
  }

  playEvolution() {
    if (!this._canPlay("evolution")) return;
    const baseT = this.ctx.currentTime;
    for (let i = 0; i < EVOLVE_CHORD_HZ.length; i++) {
      this._playTone({
        startTime: baseT + i * 0.062, duration: 0.9,
        type: i % 2 === 0 ? "triangle" : "sine", freqStart: this._jitter(EVOLVE_CHORD_HZ[i]),
        gainPeak: i === EVOLVE_CHORD_HZ.length - 1 ? 0.22 : 0.14, lpFreq: 2800,
      });
    }
  }

  playBossSpawn() {
    if (!this._canPlay("bossSpawn")) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const dur = 1.15;
    const freqs = [73.42, 74.18, 110.0, 146.83];
    for (let i = 0; i < freqs.length; i++) {
      if (this.activeVoices >= MAX_VOICES) break;
      const osc = ctx.createOscillator();
      osc.type = i < 2 ? "sawtooth" : "triangle";
      osc.frequency.setValueAtTime(freqs[i], t);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.94, t + dur);

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(150, t);
      lp.frequency.linearRampToValueAtTime(520, t + 0.3);
      lp.frequency.exponentialRampToValueAtTime(120, t + dur);
      lp.Q.setValueAtTime(3.2, t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(i < 2 ? 0.17 : 0.12, t + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(this.compressor);
      this._registerVoice(osc, [osc, lp, gain]);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    }
  }

  playBossVanquished() {
    if (!this._canPlay("bossVanquished")) return;
    const t = this.ctx.currentTime;
    const notes = [146.83, 293.66, 369.99, 440.0, 587.33]; // D major gothic triumph
    for (let i = 0; i < notes.length; i++) {
      this._playTone({
        startTime: t + i * 0.075, duration: 1.1, type: i < 2 ? "triangle" : "sine",
        freqStart: notes[i], gainPeak: 0.2, lpFreq: 2600,
      });
    }
  }

  playTrophyUnlock() {
    if (!this._canPlay("trophy")) return;
    const t = this.ctx.currentTime;
    this._playTone({ startTime: t, duration: 0.28, type: "sine", freqStart: 783.99, gainPeak: 0.16 });
    this._playTone({ startTime: t + 0.09, duration: 0.45, type: "triangle", freqStart: 1174.66, gainPeak: 0.18, lpFreq: 3200 });
  }

  playColdTick() {
    if (!this._canPlay("coldTick")) return;
    const t = this.ctx.currentTime;
    this._playTone({ startTime: t, duration: 0.18, type: "sine", freqStart: this._jitter(1046.5), freqEnd: this._jitter(783.99), gainPeak: 0.14 });
    this._playFilteredNoise({ startTime: t, duration: 0.07, gainPeak: 0.05, filterType: "highpass", freqStart: 3600, q: 1.4 });
  }

  playGameOver() {
    if (!this._canPlay("gameOver")) return;
    const t = this.ctx.currentTime;
    const notes = [293.66, 220.0, 146.83];
    for (let i = 0; i < notes.length; i++) {
      this._playTone({
        startTime: t + i * 0.14, duration: 0.95 - i * 0.12,
        type: i === 2 ? "sawtooth" : "triangle",
        freqStart: notes[i], freqEnd: notes[i] * 0.88, gainPeak: 0.18, lpFreq: 750,
      });
    }
  }

  // --- Style, Spectacle & Depth Expansion SFX ---
  playGuillotineSlam(executed = false) {
    if (!this._canPlay("mineBoom")) return;
    const t = this.ctx.currentTime;
    this._playTone({ startTime: t, duration: 0.2, type: "sawtooth", freqStart: 165, freqEnd: 42, gainPeak: 0.34, lpFreq: 520 });
    this._playTone({ startTime: t, duration: 0.28, type: "triangle", freqStart: executed ? 1320 : 920, freqEnd: 460, gainPeak: 0.18, lpFreq: 3200 });
    this._playFilteredNoise({ startTime: t, duration: 0.12, gainPeak: 0.22, filterType: "highpass", freqStart: 2200, q: 1.6 });
  }

  playPlagueShatter() {
    if (!this._canPlay("wallBlock")) return;
    const t = this.ctx.currentTime;
    this._playFilteredNoise({ startTime: t, duration: 0.16, gainPeak: 0.18, filterType: "highpass", freqStart: 3600, q: 1.8 });
    this._playTone({ startTime: t, duration: 0.1, type: "sine", freqStart: this._jitter(1900), freqEnd: 950, gainPeak: 0.11 });
  }

  playMirrorDup() {
    if (!this._canPlay("soulPickup")) return;
    const t = this.ctx.currentTime;
    this._playTone({ startTime: t, duration: 0.16, type: "sine", freqStart: this._jitter(1568), freqEnd: 2093, gainPeak: 0.12 });
  }

  playStyleRankUp(rankIdx = 1) {
    if (!this._canPlay("streakRank")) return;
    const t = this.ctx.currentTime;
    const chords = [
      [330],
      [392, 493.88],
      [440, 587.33],
      [493.88, 659.25, 783.99],
      [587.33, 739.99, 880.0],             // S - SAVAGE!
      [659.25, 830.61, 987.77, 1318.51],   // SS - SADISTIC!!
      [587.33, 880.0, 1174.66, 1479.98, 1760.0], // SSS - SOVEREIGN OF DUSK!!!
    ];
    const notes = chords[Math.min(chords.length - 1, Math.max(0, rankIdx))];
    for (let i = 0; i < notes.length; i++) {
      this._playTone({
        startTime: t + i * 0.042, duration: rankIdx >= 4 ? 0.58 : 0.34,
        type: i % 2 === 0 ? "triangle" : "sine", freqStart: notes[i],
        gainPeak: rankIdx >= 6 ? 0.22 : 0.16, lpFreq: 3400,
      });
    }
  }

  playStyleDrop() {
    if (!this._canPlay("playerHit")) return;
    const t = this.ctx.currentTime;
    // Harsh shattered-crest glass break + descending dissonance
    this._playFilteredNoise({ startTime: t, duration: 0.18, gainPeak: 0.22, filterType: "highpass", freqStart: 3200, q: 1.5 });
    this._playTone({ startTime: t, duration: 0.24, type: "sawtooth", freqStart: 415, freqEnd: 185, gainPeak: 0.18, lpFreq: 1400 });
  }

  playCasinoTick(pitchMult = 1) {
    if (!this._canPlay("casinoTick")) return;
    const t = this.ctx.currentTime;
    this._playTone({
      startTime: t, duration: 0.042, type: "triangle",
      freqStart: Math.min(2600, 620 * pitchMult), freqEnd: Math.min(1800, 380 * pitchMult),
      gainPeak: 0.16, lpFreq: 3400,
    });
  }

  playChestBoom(rarity = "common") {
    if (!this._canPlay("chestOpen")) return;
    const t = this.ctx.currentTime;
    this._playTone({ startTime: t, duration: 0.38, type: "sine", freqStart: 145, freqEnd: 34, gainPeak: 0.42, lpFreq: 420 });
    this._playFilteredNoise({ startTime: t, duration: 0.24, gainPeak: 0.26, filterType: "bandpass", freqStart: 1600, freqEnd: 280, q: 0.9 });
    if (rarity === "mythic" || rarity === "rare") {
      this._playTone({ startTime: t + 0.04, duration: 0.55, type: "triangle", freqStart: rarity === "mythic" ? 587.33 : 493.88, gainPeak: 0.2, lpFreq: 2600 });
    }
  }

  playCoinClink() {
    if (!this._canPlay("coinClink")) return;
    const t = this.ctx.currentTime;
    const base = this._jitter(1568);
    this._playTone({ startTime: t, duration: 0.12, type: "sine", freqStart: base, gainPeak: 0.13 });
    this._playTone({ startTime: t + 0.025, duration: 0.14, type: "sine", freqStart: base * 1.25, gainPeak: 0.09 });
  }

  playJackpot(rarity = "common", isDouble = false) {
    if (!this._canPlay("relicClaim")) return;
    const t = this.ctx.currentTime;
    const notes = rarity === "mythic"
      ? [293.66, 440, 587.33, 739.99, 880, 1174.66, 1479.98]
      : isDouble || rarity === "rare"
      ? [349.23, 523.25, 659.25, 880, 1046.5]
      : [440, 554.37, 659.25, 880];
    for (let i = 0; i < notes.length; i++) {
      this._playTone({
        startTime: t + i * 0.052, duration: rarity === "mythic" ? 1.15 : 0.72,
        type: i < 2 ? "sawtooth" : "triangle", freqStart: notes[i],
        gainPeak: rarity === "mythic" ? 0.2 : 0.16, lpFreq: 2600,
      });
    }
  }

  playBossPhase2() {
    if (!this._canPlay("bossSpawn")) return;
    const t = this.ctx.currentTime;
    this._playTone({ startTime: t, duration: 0.95, type: "sawtooth", freqStart: 92, freqEnd: 65, gainPeak: 0.3, lpFreq: 480 });
    this._playTone({ startTime: t + 0.08, duration: 0.85, type: "sawtooth", freqStart: 138.59, freqEnd: 110, gainPeak: 0.2, lpFreq: 780 });
    this._playFilteredNoise({ startTime: t, duration: 0.45, gainPeak: 0.22, filterType: "bandpass", freqStart: 900, freqEnd: 220, q: 1.1 });
  }

  playDeathFuneral() {
    if (!this._canPlay("gameOver")) return;
    const t = this.ctx.currentTime;
    // Heavy lethal impact + lantern glass shatter + deep resonant cathedral funeral bell!
    this._playTone({ startTime: t, duration: 0.26, type: "sine", freqStart: 130, freqEnd: 28, gainPeak: 0.42, lpFreq: 320 });
    this._playFilteredNoise({ startTime: t + 0.05, duration: 0.22, gainPeak: 0.22, filterType: "highpass", freqStart: 3000, q: 1.6 });
    // Deep D3 funeral bell toll
    this._playTone({ startTime: t + 0.22, duration: 1.85, type: "triangle", freqStart: 146.83, gainPeak: 0.28, lpFreq: 980 });
    this._playTone({ startTime: t + 0.22, duration: 1.4, type: "sine", freqStart: 146.83 * 2.41, gainPeak: 0.11 });
    this._playTone({ startTime: t + 0.22, duration: 0.9, type: "sine", freqStart: 146.83 * 3.85, gainPeak: 0.05 });
  }

  playErrorBuzz() {
    if (!this._canPlay("wallBlock")) return;
    const t = this.ctx.currentTime;
    this._playTone({ startTime: t, duration: 0.12, type: "sawtooth", freqStart: 135, freqEnd: 95, gainPeak: 0.16, lpFreq: 420 });
  }

  playRailgunLock(evolved = false) {
    if (!this._canPlay("weaponFire")) return;
    const t = this.ctx.currentTime;
    this._playTone({ startTime: t, duration: 0.24, type: "sine", freqStart: evolved ? 620 : 480, freqEnd: evolved ? 1860 : 1480, gainPeak: 0.11 });
  }

  playRailgun(evolved = false, hasWeakpoint = false) {
    if (!this._canPlay("weaponFire")) return;
    const t = this.ctx.currentTime;
    // Supersonic metallic thunder-crack
    this._playTone({ startTime: t, duration: evolved ? 0.32 : 0.24, type: "sawtooth", freqStart: evolved ? 1120 : 880, freqEnd: 68, gainPeak: 0.28, lpFreq: 3600 });
    this._playTone({ startTime: t, duration: 0.22, type: "triangle", freqStart: 190, freqEnd: 42, gainPeak: 0.24, lpFreq: 600 });
    this._playFilteredNoise({ startTime: t, duration: 0.19, gainPeak: 0.24, filterType: "highpass", freqStart: 1600, q: 1.3 });
    // Railgunner weakpoint headshot crystalline PING!
    if (hasWeakpoint) {
      this._playTone({ startTime: t + 0.015, duration: 0.26, type: "sine", freqStart: 1760, freqEnd: 2349, gainPeak: 0.18 });
      this._playTone({ startTime: t + 0.03, duration: 0.22, type: "triangle", freqStart: 2637, freqEnd: 2637, gainPeak: 0.12 });
    }
  }

  playDiceRoll(superCrit = false) {
    if (!this._canPlay("enemyHit")) return;
    const t = this.ctx.currentTime;
    this._playFilteredNoise({ startTime: t, duration: 0.05, gainPeak: 0.11, filterType: "bandpass", freqStart: 1900, q: 2.2 });
    if (superCrit) {
      this._playTone({ startTime: t, duration: 0.22, type: "sine", freqStart: 1046, freqEnd: 1568, gainPeak: 0.18 });
      this._playTone({ startTime: t + 0.05, duration: 0.24, type: "triangle", freqStart: 1568, freqEnd: 2093, gainPeak: 0.14 });
    }
  }

  playBlackhole(implode = false) {
    if (!this._canPlay("weaponFire")) return;
    const t = this.ctx.currentTime;
    if (implode) {
      this._playTone({ startTime: t, duration: 0.28, type: "sine", freqStart: 260, freqEnd: 38, gainPeak: 0.26, lpFreq: 520 });
      this._playFilteredNoise({ startTime: t, duration: 0.16, gainPeak: 0.16, filterType: "lowpass", freqStart: 900, q: 1.5 });
    } else {
      this._playTone({ startTime: t, duration: 0.26, type: "sine", freqStart: 130, freqEnd: 72, gainPeak: 0.16, lpFreq: 380 });
    }
  }

  playKatanaSnap(evolved = false) {
    if (!this._canPlay("enemyHit")) return;
    const t = this.ctx.currentTime;
    const f = this._jitter(evolved ? 2200 : 1850);
    this._playTone({ startTime: t, duration: 0.16, type: "sine", freqStart: f, freqEnd: f * 0.55, gainPeak: 0.17 });
    this._playFilteredNoise({ startTime: t, duration: 0.08, gainPeak: 0.15, filterType: "highpass", freqStart: 3200, q: 1.6 });
  }

  playAegisBlock(reflected = false) {
    if (!this._canPlay("playerHit")) return;
    const t = this.ctx.currentTime;
    this._playTone({ startTime: t, duration: 0.28, type: "triangle", freqStart: 520, freqEnd: 220, gainPeak: 0.24, lpFreq: 1600 });
    this._playTone({ startTime: t + 0.02, duration: 0.24, type: "sine", freqStart: reflected ? 1318 : 880, freqEnd: reflected ? 1760 : 1175, gainPeak: 0.16 });
  }

  playStarfall(impact = false) {
    if (!this._canPlay("weaponFire")) return;
    const t = this.ctx.currentTime;
    if (impact) {
      this._playTone({ startTime: t, duration: 0.42, type: "sawtooth", freqStart: 210, freqEnd: 34, gainPeak: 0.3, lpFreq: 720 });
      this._playFilteredNoise({ startTime: t, duration: 0.34, gainPeak: 0.24, filterType: "lowpass", freqStart: 1200, freqEnd: 180, q: 0.9 });
    } else {
      this._playTone({ startTime: t, duration: 0.22, type: "sine", freqStart: 290, freqEnd: 440, gainPeak: 0.1 });
    }
  }

  playGauntlet(wallSlam = false) {
    if (!this._canPlay("weaponFire")) return;
    const t = this.ctx.currentTime;
    this._playTone({ startTime: t, duration: 0.22, type: "triangle", freqStart: 185, freqEnd: 46, gainPeak: 0.28, lpFreq: 680 });
    this._playFilteredNoise({ startTime: t, duration: 0.14, gainPeak: 0.18, filterType: "bandpass", freqStart: 780, freqEnd: 200, q: 1.1 });
    if (wallSlam) {
      this._playTone({ startTime: t + 0.04, duration: 0.18, type: "sawtooth", freqStart: 140, freqEnd: 38, gainPeak: 0.24, lpFreq: 420 });
    }
  }

  playGlaiveBounce() {
    if (!this._canPlay("enemyHit")) return;
    const t = this.ctx.currentTime;
    const f = this._jitter(980);
    this._playTone({ startTime: t, duration: 0.09, type: "triangle", freqStart: f, freqEnd: f * 1.35, gainPeak: 0.13, lpFreq: 3000 });
  }

  playDaggerDart() {
    if (!this._canPlay("weaponFire")) return;
    const t = this.ctx.currentTime;
    this._playFilteredNoise({ startTime: t, duration: 0.07, gainPeak: 0.13, filterType: "highpass", freqStart: 2800, q: 1.5 });
    this._playTone({ startTime: t, duration: 0.08, type: "triangle", freqStart: this._jitter(1240), freqEnd: 620, gainPeak: 0.1 });
  }

  playRocketBlast() {
    if (!this._canPlay("enemyKill")) return;
    const t = this.ctx.currentTime;
    this._playTone({ startTime: t, duration: 0.26, type: "sawtooth", freqStart: 160, freqEnd: 38, gainPeak: 0.24, lpFreq: 560 });
    this._playFilteredNoise({ startTime: t, duration: 0.2, gainPeak: 0.18, filterType: "lowpass", freqStart: 950, freqEnd: 200, q: 1.0 });
  }

  playSawblade() {
    if (!this._canPlay("weaponFire")) return;
    const t = this.ctx.currentTime;
    this._playTone({ startTime: t, duration: 0.12, type: "sawtooth", freqStart: this._jitter(420), freqEnd: 290, gainPeak: 0.14, lpFreq: 1800 });
  }

  playTome() {
    if (!this._canPlay("weaponFire")) return;
    const t = this.ctx.currentTime;
    this._playTone({ startTime: t, duration: 0.14, type: "triangle", freqStart: this._jitter(540), freqEnd: 820, gainPeak: 0.13, lpFreq: 2100 });
  }

  playTotem() {
    if (!this._canPlay("weaponFire")) return;
    const t = this.ctx.currentTime;
    this._playTone({ startTime: t, duration: 0.16, type: "triangle", freqStart: 220, freqEnd: 110, gainPeak: 0.18, lpFreq: 800 });
    this._playTone({ startTime: t + 0.03, duration: 0.12, type: "sine", freqStart: 880, freqEnd: 1320, gainPeak: 0.09 });
  }

  playWispBlast() {
    if (!this._canPlay("enemyKill")) return;
    const t = this.ctx.currentTime;
    this._playTone({ startTime: t, duration: 0.18, type: "sine", freqStart: this._jitter(175), freqEnd: 46, gainPeak: 0.22, lpFreq: 480 });
    this._playFilteredNoise({ startTime: t, duration: 0.12, gainPeak: 0.12, filterType: "bandpass", freqStart: 950, freqEnd: 260, q: 1.1 });
  }

  playLuteArc() {
    if (!this._canPlay("enemyHit")) return;
    const t = this.ctx.currentTime;
    const f = this._jitter(660);
    this._playTone({ startTime: t, duration: 0.1, type: "triangle", freqStart: f, freqEnd: f * 1.4, gainPeak: 0.11, lpFreq: 2600 });
  }

  playAtgLaunch() {
    if (!this._canPlay("weaponFire")) return;
    const t = this.ctx.currentTime;
    this._playFilteredNoise({ startTime: t, duration: 0.11, gainPeak: 0.12, filterType: "bandpass", freqStart: 2400, freqEnd: 900, q: 1.3 });
    this._playTone({ startTime: t, duration: 0.1, type: "triangle", freqStart: 420, freqEnd: 780, gainPeak: 0.1 });
  }

  playExecBell() {
    if (!this._canPlay("enemyKill")) return;
    const t = this.ctx.currentTime;
    this._playTone({ startTime: t, duration: 0.34, type: "triangle", freqStart: 587.33, gainPeak: 0.2, lpFreq: 2400 });
    this._playTone({ startTime: t, duration: 0.24, type: "sine", freqStart: 1174.66, gainPeak: 0.09 });
  }

  playPurchaseOpen() {
    if (!this._canPlay("coinClink")) return;
    const t = this.ctx.currentTime;
    this._playTone({ startTime: t, duration: 0.08, type: "triangle", freqStart: 320, freqEnd: 180, gainPeak: 0.18, lpFreq: 1200 });
    this._playTone({ startTime: t + 0.04, duration: 0.16, type: "sine", freqStart: 1174.66, gainPeak: 0.13 });
    this._playTone({ startTime: t + 0.08, duration: 0.2, type: "sine", freqStart: 1567.98, gainPeak: 0.11 });
  }

  playShrineFail() {
    if (!this._canPlay("wallBlock")) return;
    const t = this.ctx.currentTime;
    // Sinister 3-note descending mock laugh fizzle
    const notes = [311.13, 277.18, 220.0];
    for (let i = 0; i < notes.length; i++) {
      this._playTone({
        startTime: t + i * 0.08, duration: 0.14, type: "sawtooth",
        freqStart: notes[i], freqEnd: notes[i] * 0.88, gainPeak: 0.14, lpFreq: 680,
      });
    }
  }

  playWhipCrack(evolved = false) {
    if (!this._canPlay("weaponFire")) return;
    const t = this.ctx.currentTime;
    // Snappy Terraria whip-crack: crisp supersonic bandpass noise snap + bright high transient
    this._playFilteredNoise({
      startTime: t, duration: 0.075, gainPeak: evolved ? 0.3 : 0.24,
      filterType: "bandpass", freqStart: evolved ? 3400 : 2800, freqEnd: 950, q: 1.8,
    });
    this._playTone({
      startTime: t, duration: 0.06, type: "triangle",
      freqStart: this._jitter(evolved ? 1480 : 1120), freqEnd: 240, gainPeak: 0.15, lpFreq: 3200,
    });
    if (evolved) {
      this._playTone({ startTime: t + 0.025, duration: 0.12, type: "sine", freqStart: 1318.5, freqEnd: 1760, gainPeak: 0.1 });
    }
  }

  playWhipTagBurst() {
    if (!this._canPlay("enemyHit")) return;
    const t = this.ctx.currentTime;
    this._playTone({ startTime: t, duration: 0.14, type: "sine", freqStart: this._jitter(880), freqEnd: 1568, gainPeak: 0.12 });
    this._playFilteredNoise({ startTime: t, duration: 0.09, gainPeak: 0.12, filterType: "highpass", freqStart: 1800, q: 1.2 });
  }

  playWeaponDraw() {
    if (!this._canPlay("coinClink")) return;
    const t = this.ctx.currentTime;
    // Crisp metallic unsheathe shimmer + warm low resonance
    this._playFilteredNoise({ startTime: t, duration: 0.16, gainPeak: 0.14, filterType: "bandpass", freqStart: 1600, freqEnd: 4200, q: 3.2 });
    this._playTone({ startTime: t + 0.03, duration: 0.24, type: "triangle", freqStart: 293.66, freqEnd: 440, gainPeak: 0.15, lpFreq: 1800 });
    this._playTone({ startTime: t + 0.08, duration: 0.28, type: "sine", freqStart: 587.33, gainPeak: 0.11 });
  }

  playUiTick() {
    if (this.unavailable || !this.ctx || this.ctx.state !== "running" || this.muted || this.hidden) return;
    const nowMs = performance.now();
    if (nowMs - (this.lastPlayed.uiTick || 0) < 35) return;
    this.lastPlayed.uiTick = nowMs;
    const t = this.ctx.currentTime;
    this._playTone({ startTime: t, duration: 0.035, type: "triangle", freqStart: this._jitter(760), freqEnd: 520, gainPeak: 0.06, lpFreq: 2000 });
  }

  playRelicDiscard() {
    if (this.unavailable || !this.ctx || this.ctx.state !== "running" || this.muted || this.hidden) return;
    const t = this.ctx.currentTime;
    // Crisp crystalline-ash dissolve burst
    this._playFilteredNoise({
      startTime: t, duration: 0.22, gainPeak: 0.16,
      filterType: "highpass", freqStart: 3200, freqEnd: 1100, q: 1.5,
    });
    this._playFilteredNoise({
      startTime: t + 0.02, duration: 0.26, gainPeak: 0.13,
      filterType: "bandpass", freqStart: 1900, freqEnd: 460, q: 2.2,
    });
    this._playTone({
      startTime: t, duration: 0.17, type: "triangle",
      freqStart: this._jitter(740), freqEnd: 295, gainPeak: 0.12, lpFreq: 2400,
    });
    // Followed by crisp golden Soul salvage coin chime (B5 -> F#6)
    this._playTone({
      startTime: t + 0.085, duration: 0.22, type: "sine",
      freqStart: this._jitter(987.77), gainPeak: 0.14,
    });
    this._playTone({
      startTime: t + 0.135, duration: 0.24, type: "triangle",
      freqStart: this._jitter(1479.98), gainPeak: 0.1, lpFreq: 3400,
    });
  }

  playPactUnlock() {
    if (this.unavailable || !this.ctx || this.ctx.state !== "running" || this.muted || this.hidden) return;
    const t = this.ctx.currentTime + 0.005;
    [293.66, 369.99, 440.0, 587.33, 880.0].forEach((hz, i) => {
      this._playTone({ startTime: t + i * 0.055, duration: 0.36, type: i >= 3 ? "triangle" : "sawtooth", freqStart: hz, gainPeak: 0.14, lpFreq: 2400 });
    });
  }

  playBloodMoonHorn() {
    if (this.unavailable || !this.ctx || this.ctx.state !== "running" || this.muted || this.hidden) return;
    const t = this.ctx.currentTime + 0.005;
    this._playTone({ startTime: t, duration: 0.85, type: "sawtooth", freqStart: 110, freqEnd: 82.41, gainPeak: 0.24, lpFreq: 480 });
    this._playTone({ startTime: t + 0.08, duration: 0.78, type: "triangle", freqStart: 164.81, freqEnd: 123.47, gainPeak: 0.18, lpFreq: 680 });
  }

  playMimicLaugh() {
    if (this.unavailable || !this.ctx || this.ctx.state !== "running" || this.muted || this.hidden) return;
    const t = this.ctx.currentTime + 0.004;
    [620, 740, 580, 790].forEach((hz, i) => {
      this._playTone({ startTime: t + i * 0.075, duration: 0.07, type: "square", freqStart: hz, freqEnd: hz * 1.12, gainPeak: 0.1, lpFreq: 2200 });
    });
  }

  playObeliskBreak() {
    if (this.unavailable || !this.ctx || this.ctx.state !== "running" || this.muted || this.hidden) return;
    const t = this.ctx.currentTime + 0.004;
    this._playTone({ startTime: t, duration: 0.28, type: "sawtooth", freqStart: 220, freqEnd: 58, gainPeak: 0.24, lpFreq: 900 });
    this._playFilteredNoise({ startTime: t, duration: 0.22, gainPeak: 0.2, filterType: "bandpass", freqStart: 1200, freqEnd: 380, q: 1.4 });
  }

  playBanish() {
    if (this.unavailable || !this.ctx || this.ctx.state !== "running" || this.muted || this.hidden) return;
    const t = this.ctx.currentTime + 0.004;
    this._playTone({ startTime: t, duration: 0.22, type: "sawtooth", freqStart: 360, freqEnd: 110, gainPeak: 0.16, lpFreq: 1400 });
    this._playFilteredNoise({ startTime: t, duration: 0.14, gainPeak: 0.12, filterType: "highpass", freqStart: 1800, q: 1.5 });
  }

  playBullRush() {
    if (this.unavailable || !this.ctx || this.ctx.state !== "running" || this.muted || this.hidden) return;
    const t = this.ctx.currentTime + 0.004;
    this._playTone({ startTime: t, duration: 0.24, type: "sawtooth", freqStart: 150, freqEnd: 68, gainPeak: 0.22, lpFreq: 720 });
    this._playFilteredNoise({ startTime: t, duration: 0.18, gainPeak: 0.16, filterType: "lowpass", freqStart: 950, q: 1.1 });
  }

  playPhaseWarp() {
    if (this.unavailable || !this.ctx || this.ctx.state !== "running" || this.muted || this.hidden) return;
    const t = this.ctx.currentTime + 0.004;
    this._playTone({ startTime: t, duration: 0.18, type: "sine", freqStart: 320, freqEnd: 1180, gainPeak: 0.16 });
    this._playTone({ startTime: t + 0.04, duration: 0.16, type: "triangle", freqStart: 880, freqEnd: 440, gainPeak: 0.12 });
  }

  playResonanceChime() {
    if (this.unavailable || !this.ctx || this.ctx.state !== "running" || this.muted || this.hidden) return;
    const t = this.ctx.currentTime + 0.004;
    this._playTone({ startTime: t, duration: 0.25, type: "sine", freqStart: 587.33, gainPeak: 0.09 });
    this._playTone({ startTime: t + 0.05, duration: 0.3, type: "sine", freqStart: 880.0, gainPeak: 0.08 });
  }
}
