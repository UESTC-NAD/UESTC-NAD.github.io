/**
 * LUMEN — The Glass Observatory
 * Procedural soundscape, synthesized at runtime with the Web Audio API. No samples.
 * Chain: voices -> filter -> tremolo -> trim -> compressor -> mute -> output, plus a
 * generated convolver reverb. All one-shots share the compressor so overlaps never clip.
 */
const MODES = {
  hero: { level: 0.7, cutoff: 1.12, air: 1, bells: [14000, 28000] },
  game: { level: 0.54, cutoff: 0.8, air: 0.3, bells: [24000, 46000] },
  quiet: { level: 0.27, cutoff: 0.66, air: 0.12, bells: null },
};

// Warm D-minor(add9) pad: triangle body, sine warmth, and two quiet upper "air" voices.
const AMBIENT_VOICES = [
  { f: 73.42, type: 'triangle', gain: 0.07, pan: -0.55, detune: -5 }, // D2
  { f: 110.0, type: 'sine', gain: 0.06, pan: 0.4, detune: 4 }, // A2
  { f: 174.61, type: 'triangle', gain: 0.05, pan: -0.3, detune: -3 }, // F3
  { f: 220.0, type: 'sine', gain: 0.042, pan: 0.32, detune: 3 }, // A3
  { f: 261.63, type: 'triangle', gain: 0.034, pan: -0.62, detune: 5 }, // C4
  { f: 329.63, type: 'sine', gain: 0.028, pan: 0.58, detune: -4 }, // E4
];
const AIR_VOICES = [
  { f: 440.0, gain: 0.018, pan: -0.2, detune: 2 },
  { f: 659.25, gain: 0.014, pan: 0.25, detune: -2 },
];
const BELL_NOTES = [587.33, 659.25, 698.46, 880.0, 1046.5, 1174.66];
const TARGET_CHIMES = {
  white: [1046.5, 1567.98],
  amber: [659.25, 987.77],
  cyan: [880.0, 1318.51],
  violet: [739.99, 1108.73],
};
const HINT_NOTES = [1174.66, 1396.91, 1760.0];
const WIN_NOTES = [293.66, 440.0, 587.33, 698.46, 880.0, 1046.5, 1318.51];

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const rand = (lo, hi) => lo + Math.random() * (hi - lo);
const EPS = 0.0001; // exponential ramps cannot reach zero safely

export function createAudio() {
  let ctx = null; // AudioContext, created lazily by unlock()
  let g = null; // shared node graph
  let mode = 'hero';
  let muted = false;
  let ambientOn = null; // null: start on unlock, true: playing, false: stopped
  let disposed = false;
  let bellTimer = null;
  const live = new Set(); // scheduled sources, so dispose() can silence them

  // ------------------------------------------------------------------ helpers

  function track(src) {
    live.add(src);
    if (typeof src.addEventListener === 'function') src.addEventListener('ended', () => live.delete(src));
    return src;
  }

  function panNode(value) {
    if (typeof ctx.createStereoPanner !== 'function') return null;
    const p = ctx.createStereoPanner();
    p.pan.value = clamp(value, -1, 1);
    return p;
  }

  /** Smoothly retarget an AudioParam from its current value. */
  function rampParam(param, value, tc) {
    if (!ctx || !param) return;
    const t = ctx.currentTime;
    try {
      if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(t);
      else if (typeof param.cancelScheduledValues === 'function') param.cancelScheduledValues(t);
      param.setTargetAtTime(value, t, tc);
    } catch (_) {
      try {
        param.value = value;
      } catch (_e) {
        /* nothing sensible left to do */
      }
    }
  }

  function resumeContext() {
    if (ctx && ctx.state !== 'running' && typeof ctx.resume === 'function') {
      try {
        const p = ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (_) {}
    }
  }

  /** Stereo, darkening, exponentially decaying noise impulse for a small hall. */
  function makeImpulse(seconds) {
    const rate = ctx.sampleRate;
    const len = Math.max(1, Math.floor(rate * seconds));
    const ir = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const x = i / len;
        lp += (Math.random() * 2 - 1 - lp) * (0.16 + 0.34 * (1 - x)); // tail gets darker
        data[i] = lp * Math.pow(1 - x, 2.6) * Math.min(1, i / (rate * 0.012));
      }
    }
    return ir;
  }

  /** Two seconds of white noise, reused for ticks, whooshes and breathy edges. */
  function makeNoise(seconds) {
    const buf = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * seconds)), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  // ---------------------------------------------------------------- node graph

  function addVoice(v, type, dest) {
    const osc = ctx.createOscillator();
    const vg = ctx.createGain();
    osc.type = type;
    osc.frequency.value = v.f;
    if (osc.detune) osc.detune.value = v.detune || 0;
    vg.gain.value = v.gain;
    osc.connect(vg);
    const p = panNode(v.pan);
    if (p) {
      vg.connect(p);
      p.connect(dest);
    } else {
      vg.connect(dest);
    }
    track(osc);
    osc.start();
  }

  function buildGraph() {
    const G = {};
    // Master: compressor -> mute gain -> destination.
    G.master = ctx.createGain();
    G.master.gain.value = muted ? 0 : 1;
    G.comp = ctx.createDynamicsCompressor();
    if (G.comp.threshold) G.comp.threshold.value = -16;
    if (G.comp.knee) G.comp.knee.value = 18;
    if (G.comp.ratio) G.comp.ratio.value = 4;
    if (G.comp.attack) G.comp.attack.value = 0.006;
    if (G.comp.release) G.comp.release.value = 0.25;
    G.comp.connect(G.master);
    G.master.connect(ctx.destination);

    // Generated shared reverb.
    G.conv = ctx.createConvolver();
    G.conv.buffer = makeImpulse(2.8);
    G.reverb = ctx.createGain();
    G.reverb.gain.value = 0.36;
    G.conv.connect(G.reverb);
    G.reverb.connect(G.comp);

    // One-shot bus plus its reverb send.
    G.sfxBus = ctx.createGain();
    G.sfxBus.gain.value = 0.9;
    G.sfxBus.connect(G.comp);
    G.sfxSpace = ctx.createGain();
    G.sfxSpace.gain.value = 0.3;
    G.sfxSpace.connect(G.conv);
    G.noise = makeNoise(2.0);

    // Ambient chain: filter/mix -> tremolo -> trim (mode + fade) -> dry and reverb send.
    G.ambientFilter = ctx.createBiquadFilter();
    G.ambientFilter.type = 'lowpass';
    G.ambientFilter.frequency.value = 720 * MODES[mode].cutoff;
    G.ambientFilter.Q.value = 0.6;
    G.airGain = ctx.createGain();
    G.airGain.gain.value = MODES[mode].air;
    G.ambientMix = ctx.createGain();
    G.ambientTrem = ctx.createGain();
    G.ambientTrim = ctx.createGain();
    G.ambientTrim.gain.value = 0; // faded in by unlock() / startAmbient()
    G.ambientSend = ctx.createGain();
    G.ambientSend.gain.value = 0.34;

    G.ambientFilter.connect(G.ambientMix);
    G.airGain.connect(G.ambientMix);
    G.ambientMix.connect(G.ambientTrem);
    G.ambientTrem.connect(G.ambientTrim);
    G.ambientTrim.connect(G.comp);
    G.ambientTrim.connect(G.ambientSend);
    G.ambientSend.connect(G.conv);

    AMBIENT_VOICES.forEach((v) => addVoice(v, v.type, G.ambientFilter));
    AIR_VOICES.forEach((v) => addVoice(v, 'sine', G.airGain));

    // Two very slow LFOs: filter drift and a breathing tremolo.
    const lfoFilter = ctx.createOscillator();
    lfoFilter.frequency.value = 0.043;
    const lfoFilterDepth = ctx.createGain();
    lfoFilterDepth.gain.value = 170;
    lfoFilter.connect(lfoFilterDepth);
    lfoFilterDepth.connect(G.ambientFilter.frequency);
    track(lfoFilter);
    lfoFilter.start();

    const lfoTrem = ctx.createOscillator();
    lfoTrem.frequency.value = 0.058;
    const lfoTremDepth = ctx.createGain();
    lfoTremDepth.gain.value = 0.1;
    lfoTrem.connect(lfoTremDepth);
    lfoTremDepth.connect(G.ambientTrem.gain);
    track(lfoTrem);
    lfoTrem.start();
    return G;
  }

  // ------------------------------------------------------------- sound makers

  /**
   * One enveloped oscillator. Options: type, freq, to, glide, delay, attack, hold, decay,
   * peak, detune, lowpass, pan, wet (reverb send), bus (override destination).
   */
  function tone(o) {
    if (!ctx || !g) return;
    const t0 = ctx.currentTime + (o.delay || 0);
    const attack = Math.max(0.002, o.attack ?? 0.008);
    const hold = Math.max(0, o.hold || 0);
    const decay = Math.max(0.03, o.decay ?? 0.4);
    const peak = Math.max(0.0002, o.peak ?? 0.1);

    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(Math.max(8, o.freq), t0);
    if (o.to && o.glide) osc.frequency.exponentialRampToValueAtTime(Math.max(8, o.to), t0 + o.glide);
    if (o.detune && osc.detune) osc.detune.setValueAtTime(o.detune, t0);

    const env = ctx.createGain();
    env.gain.setValueAtTime(EPS, t0);
    env.gain.exponentialRampToValueAtTime(peak, t0 + attack);
    if (hold > 0) env.gain.setValueAtTime(peak, t0 + attack + hold);
    env.gain.exponentialRampToValueAtTime(EPS, t0 + attack + hold + decay);
    osc.connect(env);

    let out = env;
    if (o.lowpass) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(o.lowpass, t0);
      out.connect(filter);
      out = filter;
    }
    const p = o.pan ? panNode(o.pan) : null;
    if (p) {
      out.connect(p);
      out = p;
    }
    out.connect(o.bus || g.sfxBus);
    if (o.wet) out.connect(g.sfxSpace);

    track(osc);
    osc.start(t0);
    osc.stop(t0 + attack + hold + decay + 0.05);
  }

  /**
   * One enveloped noise burst shaped by a filter. Options: filter, freq, freqTo, q,
   * delay, attack, hold, decay, peak, pan, wet.
   */
  function noiseBurst(o) {
    if (!ctx || !g) return;
    const t0 = ctx.currentTime + (o.delay || 0);
    const attack = Math.max(0.002, o.attack ?? 0.005);
    const hold = Math.max(0, o.hold || 0);
    const decay = Math.max(0.02, o.decay ?? 0.06);
    const peak = Math.max(0.0002, o.peak ?? 0.06);
    const total = attack + hold + decay;

    const src = ctx.createBufferSource();
    src.buffer = g.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = o.filter || 'bandpass';
    filter.frequency.setValueAtTime(Math.max(20, o.freq || 1800), t0);
    if (o.freqTo) filter.frequency.exponentialRampToValueAtTime(Math.max(20, o.freqTo), t0 + total);
    if (filter.Q) filter.Q.setValueAtTime(o.q ?? 0.9, t0);

    const env = ctx.createGain();
    env.gain.setValueAtTime(EPS, t0);
    env.gain.exponentialRampToValueAtTime(peak, t0 + attack);
    if (hold > 0) env.gain.setValueAtTime(peak, t0 + attack + hold);
    env.gain.exponentialRampToValueAtTime(EPS, t0 + total);
    src.connect(filter);
    filter.connect(env);

    let out = env;
    const p = o.pan ? panNode(o.pan) : null;
    if (p) {
      out.connect(p);
      out = p;
    }
    out.connect(g.sfxBus);
    if (o.wet) out.connect(g.sfxSpace);

    track(src);
    src.start(t0, Math.random() * 1.5); // varied read offset keeps bursts from sounding identical
    src.stop(t0 + total + 0.05);
  }

  // ------------------------------------------------------------- ambient logic

  function clearBellTimer() {
    if (bellTimer !== null) {
      clearTimeout(bellTimer);
      bellTimer = null;
    }
  }

  function ringDistantBell() {
    if (!ctx || !g) return;
    const base = BELL_NOTES[Math.floor(Math.random() * BELL_NOTES.length)];
    const freq = Math.random() < 0.35 ? base / 2 : base;
    const pan = rand(-0.7, 0.7);
    // Dry path goes to the ambient trim, so bells fade with stopAmbient() and follow the mode.
    tone({ freq, peak: 0.055, attack: 0.06, decay: 2.6, pan, bus: g.ambientTrim, wet: true });
    tone({ freq: freq * 2, peak: 0.014, attack: 0.04, delay: 0.01, decay: 1.4, pan, bus: g.ambientTrim, wet: true });
    tone({ freq: freq * 2.76, peak: 0.006, attack: 0.02, decay: 0.7, pan, bus: g.ambientTrim, wet: true });
  }

  function scheduleBells() {
    clearBellTimer();
    if (!ctx || !g || disposed || ambientOn !== true) return;
    const window_ = MODES[mode].bells;
    if (!window_) return; // quiet mode: no bells
    bellTimer = setTimeout(() => {
      bellTimer = null;
      if (!ctx || !g || disposed || ambientOn !== true) return;
      ringDistantBell();
      scheduleBells();
    }, rand(window_[0], window_[1]));
  }

  function fadeAmbient(tc) {
    if (ctx && g) g.ambientTrim.gain.setTargetAtTime(MODES[mode].level, ctx.currentTime, tc);
  }

  function applyMode(tc) {
    if (!ctx || !g) return;
    const m = MODES[mode];
    const t = ctx.currentTime;
    g.ambientFilter.frequency.setTargetAtTime(720 * m.cutoff, t, tc);
    g.airGain.gain.setTargetAtTime(m.air, t, tc);
    if (ambientOn === true) g.ambientTrim.gain.setTargetAtTime(m.level, t, tc);
  }

  // ---------------------------------------------------------------- public API

  function unlock() {
    if (disposed) return false;
    if (ctx) {
      resumeContext();
      return true;
    }
    if (typeof window === 'undefined') return false;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (typeof AC !== 'function') return false;

    try {
      try {
        ctx = new AC({ latencyHint: 'interactive' });
      } catch (_) {
        ctx = new AC();
      }
    } catch (_) {
      ctx = null;
      return false;
    }
    try {
      g = buildGraph();
    } catch (_) {
      // A partial graph must never wedge the game: drop it and retry on the next gesture.
      try {
        ctx.close();
      } catch (_e) {}
      ctx = null;
      g = null;
      return false;
    }
    resumeContext();
    if (ambientOn !== false) {
      ambientOn = true;
      fadeAmbient(0.85); // several-second fade-in
      scheduleBells();
    }
    return true;
  }

  function setMuted(next) {
    muted = !!next;
    if (g && ctx) rampParam(g.master.gain, muted ? 0 : 1, 0.035); // smooth, click-free mute
  }

  function isMuted() {
    return muted;
  }

  function setMode(next) {
    if (disposed || !Object.prototype.hasOwnProperty.call(MODES, next)) return;
    mode = next;
    applyMode(1.5);
    scheduleBells(); // reset cadence when the mode changes or quiet silences bells
  }

  function startAmbient() {
    if (disposed) return;
    ambientOn = true;
    if (!ctx || !g) return; // unlock() will bring it in
    resumeContext();
    fadeAmbient(0.85);
    scheduleBells();
  }

  function stopAmbient() {
    ambientOn = false;
    clearBellTimer();
    if (g && ctx) g.ambientTrim.gain.setTargetAtTime(0, ctx.currentTime, 0.55); // sfx still work
  }

  function playSfx(name, param) {
    if (!ctx || !g || disposed) return;
    try {
      switch (name) {
        case 'ui': {
          // Soft clock tick: two quiet, fast-decaying high partials plus a breath of noise.
          const v = 1 + rand(-0.018, 0.018);
          tone({ freq: 2093.0 * v, peak: 0.036, attack: 0.003, decay: 0.055 });
          tone({ freq: 3135.96 * v, peak: 0.012, attack: 0.003, decay: 0.03 });
          noiseBurst({ freq: 4200, q: 1.2, peak: 0.02, attack: 0.003, decay: 0.022 });
          break;
        }
        case 'rotate': {
          // Tactile click: mirror is rounder brass, prism is brighter glass.
          const v = 1 + rand(-0.028, 0.028);
          if (param === 'prism') {
            noiseBurst({ freq: 3600, q: 1.5, peak: 0.035, attack: 0.003, decay: 0.02 });
            tone({ freq: 1318.51 * v, peak: 0.078, attack: 0.004, decay: 0.16, wet: true });
            tone({ freq: 1975.53 * v, peak: 0.03, attack: 0.004, decay: 0.09 });
            tone({ type: 'triangle', freq: 659.25 * v, to: 987.77 * v, glide: 0.06, peak: 0.03, decay: 0.09, lowpass: 2200 });
          } else {
            noiseBurst({ freq: 2000, q: 1.0, peak: 0.05, attack: 0.003, decay: 0.024 });
            tone({ type: 'triangle', freq: 523.25 * v, to: 293.66 * v, glide: 0.055, peak: 0.11, attack: 0.004, decay: 0.12, lowpass: 1900 });
            tone({ freq: 1567.98 * v, peak: 0.036, attack: 0.004, decay: 0.11, wet: true });
          }
          break;
        }
        case 'target': {
          // Luminous chime tuned per colour: ringing root + fifth, soft sub-octave.
          const pair = TARGET_CHIMES[param] || TARGET_CHIMES.white;
          const root = pair[0];
          const fifth = pair[1];
          tone({ freq: root, peak: 0.15, attack: 0.012, decay: 0.75, wet: true });
          tone({ freq: fifth, peak: 0.065, attack: 0.016, delay: 0.012, decay: 0.55, wet: true });
          tone({ freq: root * 2, peak: 0.026, attack: 0.01, delay: 0.005, decay: 0.3 });
          tone({ freq: root / 2, peak: 0.042, attack: 0.02, decay: 0.5 });
          break;
        }
        case 'hint': {
          // Three rising glassy sparkles, each with a faint octave shimmer.
          const v = 1 + rand(-0.012, 0.012);
          HINT_NOTES.forEach((f, i) => {
            tone({ freq: f * v, peak: 0.062 - i * 0.01, attack: 0.012, delay: i * 0.085, decay: 0.55 + i * 0.1, wet: true });
            tone({ freq: f * 2 * v, peak: 0.011, attack: 0.01, delay: i * 0.085, decay: 0.25 });
          });
          break;
        }
        case 'win': {
          // D-minor-nine ascending arpeggio (~2.4 s) over a warm, swelling low dyad.
          WIN_NOTES.forEach((f, i) => {
            const last = i === WIN_NOTES.length - 1;
            const delay = i * 0.112;
            tone({ type: 'triangle', freq: f / 2, peak: 0.062, attack: 0.015, delay, decay: last ? 1.35 : 0.7, lowpass: 2200, wet: true });
            tone({ freq: f, peak: 0.1 - i * 0.007, attack: 0.012, delay, decay: last ? 1.55 : 0.85, wet: true });
          });
          tone({ freq: 146.83, peak: 0.07, attack: 0.32, delay: 0.5, decay: 1.55, lowpass: 600, wet: true });
          tone({ type: 'triangle', freq: 220.0, peak: 0.034, attack: 0.3, delay: 0.58, decay: 1.45, lowpass: 800, wet: true });
          break;
        }
        case 'error': {
          // Low, rounded thunk: a falling sine body with almost no high end.
          tone({ freq: 155, to: 72, glide: 0.14, peak: 0.14, attack: 0.012, decay: 0.24, lowpass: 420 });
          tone({ type: 'triangle', freq: 233, to: 108, glide: 0.12, peak: 0.04, attack: 0.008, decay: 0.16, lowpass: 500 });
          noiseBurst({ filter: 'lowpass', freq: 320, q: 0.5, peak: 0.05, attack: 0.005, decay: 0.09 });
          break;
        }
        case 'portal': {
          // Airy whoosh: two filtered-noise sweeps and a faint rising sine.
          noiseBurst({ freq: 300, freqTo: 1600, q: 0.9, peak: 0.07, attack: 0.3, decay: 0.25, pan: -0.25, wet: true });
          noiseBurst({ freq: 1400, freqTo: 520, q: 0.8, peak: 0.045, attack: 0.35, hold: 0.05, decay: 0.6, pan: 0.25, delay: 0.12, wet: true });
          tone({ freq: 440, to: 880, glide: 0.9, peak: 0.022, attack: 0.3, delay: 0.05, decay: 0.65, wet: true });
          break;
        }
        default:
          break; // unknown names are a harmless no-op
      }
    } catch (_) {
      /* audio must never break gameplay */
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    ambientOn = false;
    clearBellTimer();
    if (g && ctx) {
      // Fade the master first, then stop sources and close, so teardown never clicks.
      rampParam(g.master.gain, 0, 0.015);
      setTimeout(teardown, 110);
    } else {
      teardown();
    }
  }

  function teardown() {
    clearBellTimer();
    const oldGraph = g;
    const oldCtx = ctx;
    g = null;
    ctx = null;
    for (const src of live) {
      try {
        src.stop();
      } catch (_) {}
    }
    live.clear();
    if (oldGraph) {
      for (const key in oldGraph) {
        const node = oldGraph[key];
        if (node && typeof node.disconnect === 'function') {
          try {
            node.disconnect();
          } catch (_) {}
        }
      }
    }
    if (oldCtx && typeof oldCtx.close === 'function') {
      try {
        const p = oldCtx.close();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (_) {}
    }
  }

  // Public surface: exactly these eight methods. No audio starts here; everything
  // waits for a user gesture to call unlock().
  return { unlock, setMuted, isMuted, setMode, sfx: playSfx, startAmbient, stopAmbient, dispose };
}
