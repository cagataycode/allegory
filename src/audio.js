// Procedural score: every sound is synthesised with Web Audio, no files.
// Layers fade in and out with scroll progress p; the mix follows the story.
import { clamp, ramp } from "./util.js";

export function createAudio() {
  let ctx = null, master = null, L = null;
  let on = false, crackleTimer = 0;

  function noiseBuffer(seconds = 2) {
    const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  function reverbImpulse(seconds, decay) {
    const len = ctx.sampleRate * seconds;
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  const gain = (v = 0) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  function osc(type, freq, detune = 0) {
    const o = ctx.createOscillator();
    o.type = type; o.frequency.value = freq; o.detune.value = detune;
    o.start();
    return o;
  }
  function loopNoise() {
    const s = ctx.createBufferSource();
    s.buffer = L.noise; s.loop = true; s.start();
    return s;
  }

  function build() {
    ctx = new AudioContext();
    master = gain(0);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 3;
    const duck = gain(1); // lowered while the narrator speaks
    master.connect(duck).connect(comp).connect(ctx.destination);

    L = { noise: noiseBuffer(3), duck };

    // shared reverbs: a long cave and a wide open sky
    const caveVerb = ctx.createConvolver();
    caveVerb.buffer = reverbImpulse(3.8, 2.6);
    const caveVerbOut = gain(0.55);
    caveVerb.connect(caveVerbOut).connect(master);
    const skyVerb = ctx.createConvolver();
    skyVerb.buffer = reverbImpulse(6, 3.2);
    const skyVerbOut = gain(0.7);
    skyVerb.connect(skyVerbOut).connect(master);
    L.caveVerb = caveVerb;

    // 1. cave drone: two detuned saws under a dark lowpass
    L.droneFilter = ctx.createBiquadFilter();
    L.droneFilter.type = "lowpass"; L.droneFilter.frequency.value = 180; L.droneFilter.Q.value = 0.7;
    L.drone = gain();
    for (const [f, d] of [[55, 0], [55, 7], [82.4, -5]]) osc("sawtooth", f, d).connect(L.droneFilter);
    L.droneFilter.connect(L.drone);
    L.drone.connect(master); L.drone.connect(caveVerb);

    // 2. fire: a breathing roar plus scheduled crackles
    const roarBand = ctx.createBiquadFilter();
    roarBand.type = "lowpass"; roarBand.frequency.value = 500;
    L.fire = gain();
    const roarAmp = gain(0.6); // breathing happens before the level gate
    loopNoise().connect(roarBand).connect(roarAmp).connect(L.fire);
    const roarDepth = gain(0.35);
    osc("sine", 0.23).connect(roarDepth).connect(roarAmp.gain);
    L.fire.connect(master); L.fire.connect(caveVerb);
    L.crackleBus = gain();
    const crackleHp = ctx.createBiquadFilter();
    crackleHp.type = "highpass"; crackleHp.frequency.value = 1800;
    L.crackleBus.connect(crackleHp);
    crackleHp.connect(master); crackleHp.connect(caveVerb);

    // 3. wind for the ascent: band-passed noise that rises in pitch
    L.windBand = ctx.createBiquadFilter();
    L.windBand.type = "bandpass"; L.windBand.frequency.value = 300; L.windBand.Q.value = 1.4;
    L.wind = gain();
    loopNoise().connect(L.windBand).connect(L.wind);
    L.wind.connect(master); L.wind.connect(skyVerb);

    // 4. light: a cluster of high partials that swells into the white-out
    L.light = gain();
    for (const f of [1046.5, 1568, 2093, 2637]) {
      const o = osc("sine", f, (Math.random() - 0.5) * 12);
      const g = gain(0.25);
      o.connect(g).connect(L.light);
    }
    L.light.connect(skyVerb);

    // 5. night: a sparse glassy shimmer with slow tremolo
    L.night = gain();
    [[392, 0.11], [587.3, 0.07], [784, 0.05], [1174.7, 0.09]].forEach(([f, rate]) => {
      const o = osc("sine", f);
      const g = gain(0.15);
      const lfo = osc("sine", rate);
      const depth = gain(0.14);
      lfo.connect(depth).connect(g.gain);
      o.connect(g).connect(L.night);
    });
    L.night.connect(skyVerb);

    // 6. sunrise: an open fifths-and-octaves chord whose filter opens as the sun climbs
    L.sunFilter = ctx.createBiquadFilter();
    L.sunFilter.type = "lowpass"; L.sunFilter.frequency.value = 200; L.sunFilter.Q.value = 0.5;
    L.sun = gain();
    for (const [f, type, v] of [[65.41, "sawtooth", 0.5], [98, "sawtooth", 0.4], [130.81, "triangle", 0.5],
      [196, "triangle", 0.4], [261.63, "sine", 0.35], [392, "sine", 0.22], [523.25, "sine", 0.15]]) {
      const g = gain(v);
      osc(type, f, (Math.random() - 0.5) * 6).connect(g).connect(L.sunFilter);
    }
    L.sunFilter.connect(L.sun);
    L.sun.connect(master); L.sun.connect(skyVerb);

    // 7. the carriers' voices (515b): wordless, mostly echo, placed where the shadow is,
    // so that "when one of the passers-by spoke" the voice seems to come from the shadow
    L.voices = gain();
    const voiceDry = gain(0.3);
    const echo = ctx.createDelay(0.5);
    echo.delayTime.value = 0.07;
    const echoOut = gain(0.7);
    L.voices.connect(voiceDry).connect(master);
    L.voices.connect(echo).connect(echoOut);
    echoOut.connect(master); echoOut.connect(caveVerb);
    L.voiceChannels = Array.from({ length: 3 }, makeVoice);
  }

  // A voice: a buzzing glottal source shaped by two vowel formants, sounding in syllables.
  const VOWELS = [[800, 1200], [500, 1800], [320, 2200], [520, 900], [340, 760]];
  function makeVoice() {
    const src = osc("sawtooth", 120);
    const env = gain(0);
    const formants = [[7, 1], [9, 0.45]].map(([q, level]) => {
      const f = ctx.createBiquadFilter();
      f.type = "bandpass"; f.Q.value = q;
      const g = gain(level);
      src.connect(f).connect(g).connect(env);
      return f;
    });
    const muffle = ctx.createBiquadFilter();
    muffle.type = "lowpass"; muffle.frequency.value = 1700;
    const pan = ctx.createStereoPanner();
    env.connect(muffle).connect(pan).connect(L.voices);
    return { src, env, formants, pan, id: null, timer: 0 };
  }

  function syllable(ch, pitch) {
    const t = ctx.currentTime;
    const len = 0.11 + Math.random() * 0.17;
    const [f1, f2] = VOWELS[Math.floor(Math.random() * VOWELS.length)];
    ch.formants[0].frequency.setTargetAtTime(f1, t, 0.025);
    ch.formants[1].frequency.setTargetAtTime(f2, t, 0.025);
    ch.src.frequency.setTargetAtTime(pitch * (0.9 + Math.random() * 0.2), t, 0.05);
    ch.env.gain.setTargetAtTime(0.6 + Math.random() * 0.4, t, 0.02);
    ch.env.gain.setTargetAtTime(0, t + len * 0.65, 0.04);
    ch.timer = len + (Math.random() < 0.15 ? 0.12 : 0);
  }

  function updateVoices(voices, level, dt) {
    set(L.voices.gain, 0.09 * level);
    const chans = L.voiceChannels;
    for (const ch of chans) if (ch.id !== null && !voices.some((v) => v.id === ch.id)) ch.id = null;
    for (const v of voices) {
      let ch = chans.find((c) => c.id === v.id);
      if (!ch && v.speaking) {
        ch = chans.find((c) => c.id === null);
        if (ch) { ch.id = v.id; ch.timer = 0; }
      }
      if (!ch) continue;
      set(ch.pan.pan, clamp(v.pan, -1, 1), 0.1);
      if (!v.speaking) { set(ch.env.gain, 0, 0.05); continue; }
      ch.timer -= dt;
      if (ch.timer <= 0) syllable(ch, v.pitch);
    }
  }

  function crackle() {
    const t = ctx.currentTime;
    const s = ctx.createBufferSource();
    s.buffer = L.noise;
    const g = gain(0);
    const peak = 0.25 + Math.random() * 0.6;
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.015 + Math.random() * 0.05);
    s.connect(g).connect(L.crackleBus);
    s.start(t, Math.random() * 2, 0.08);
  }

  const set = (param, v, tc = 0.25) => param.setTargetAtTime(v, ctx.currentTime, tc);

  return {
    get on() { return on; },
    duck(down) { if (ctx) set(L.duck.gain, down ? 0.45 : 1, 0.5); },
    async toggle(force) {
      const want = force ?? !on;
      if (want && !ctx) build();
      if (!ctx) return on;
      if (want) await ctx.resume();
      on = want;
      set(master.gain, on ? 0.8 : 0, 0.6);
      return on;
    },
    /** p: story progress; fireDist: camera to fire in metres (Infinity outside the cave). */
    update(p, dt, { fireDist = Infinity, dawn = 0, voices = [] } = {}) {
      if (!ctx || !on) return;
      const inCave = p < 0.47 || p >= 0.835;
      const returned = ramp(p, 0.85, 1.0);

      const drone = p < 0.47 ? 1 - ramp(p, 0.4, 0.47) : p >= 0.835 ? 0.4 + 0.6 * returned : 0;
      set(L.drone.gain, 0.11 * drone);
      set(L.droneFilter.frequency, p >= 0.835 ? 110 + 70 * returned : 180);

      const near = inCave ? clamp(3 / (1 + fireDist * 0.35)) : 0;
      const fireLevel = near * (p >= 0.835 ? 0.6 : 1);
      set(L.fire.gain, 0.5 * fireLevel);
      set(L.crackleBus.gain, fireLevel);
      crackleTimer -= dt;
      if (fireLevel > 0.05 && crackleTimer <= 0) {
        crackle();
        if (Math.random() < 0.3) setTimeout(crackle, 30 + Math.random() * 60);
        crackleTimer = 0.08 + Math.random() * 0.5;
      }

      // voices while we are near the procession: chained, turning, and back at the end
      const voiceLevel = p < 0.47 ? 1 - ramp(p, 0.31, 0.37) : p >= 0.835 ? 0.6 * ramp(p, 0.88, 0.97) : 0;
      updateVoices(voices, voiceLevel, dt);

      const ascent = ramp(p, 0.33, 0.45) * (1 - ramp(p, 0.47, 0.53));
      const nightAir = p >= 0.47 && p < 0.835 ? 0.25 * (1 - dawn) : 0;
      set(L.wind.gain, 0.5 * ascent + nightAir * 0.6);
      set(L.windBand.frequency, 300 + 900 * ramp(p, 0.33, 0.47));

      set(L.light.gain, 0.06 * ramp(p, 0.39, 0.465) * (1 - ramp(p, 0.47, 0.56)), 0.4);
      set(L.night.gain, 0.1 * ramp(p, 0.49, 0.53) * (1 - ramp(p, 0.62, 0.68)), 0.6);

      const swell = ramp(p, 0.63, 0.74) * (1 - ramp(p, 0.8, 0.835));
      set(L.sun.gain, 0.14 * swell, 0.5);
      set(L.sunFilter.frequency, 200 + 3200 * ramp(p, 0.64, 0.76), 0.5);
    },
  };
}
