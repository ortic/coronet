// Everything you hear: the engine (computed in engine-dsp.js), tires, wind,
// knocks, the starter, the horn and the quiet of the countryside.
import { EngineDSP } from './engine-dsp.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.volume = 0.8;
    this.muted = false;
    this.nextBird = 0;
  }

  /** Must be called from a click or key handler; browsers allow sound only then. */
  async start() {
    if (this.ctx) {
      this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      const ctx = (this.ctx = new AC({ latencyHint: 'interactive' }));
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.ratio.value = 4;
      comp.attack.value = 0.004;
      comp.release.value = 0.22;
      this.master.connect(comp);
      comp.connect(ctx.destination);
      this.makeNoiseBuffers();
      await this.makeEngine();
      this.makeLoops();
      this.ready = true;
      ctx.resume().catch(() => {});
    } catch (e) {
      console.warn('Sound is not available:', e);
    }
  }

  setVolume(v) {
    this.volume = v;
    this.applyVolume();
  }

  setMuted(m) {
    this.muted = m;
    this.applyVolume();
  }

  applyVolume() {
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.05);
  }

  suspend(on) {
    if (!this.ctx) return;
    (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  }

  makeNoiseBuffers() {
    const ctx = this.ctx;
    const n = ctx.sampleRate * 3;
    const white = ctx.createBuffer(1, n, ctx.sampleRate);
    const brown = ctx.createBuffer(1, n, ctx.sampleRate);
    const w = white.getChannelData(0);
    const b = brown.getChannelData(0);
    let acc = 0;
    for (let i = 0; i < n; i++) {
      w[i] = Math.random() * 2 - 1;
      acc = (acc + w[i] * 0.04) * 0.996;
      b[i] = acc * 3.2;
    }
    // make the brown noise loop without a click
    for (let i = 0; i < 2000; i++) {
      const k = i / 2000;
      b[n - 2000 + i] = b[n - 2000 + i] * (1 - k) + b[i] * k;
    }
    this.white = white;
    this.brown = brown;
  }

  loop(buffer, rate = 1) {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.playbackRate.value = rate;
    src.start(0, Math.random() * 2);
    return src;
  }

  async makeEngine() {
    const ctx = this.ctx;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.95;
    // the cabin and the distance to the tailpipes take the edge off
    this.engineTone = ctx.createBiquadFilter();
    this.engineTone.type = 'lowpass';
    this.engineTone.frequency.value = 5200;
    this.engineTone.connect(this.engineGain);
    this.engineGain.connect(this.master);
    try {
      if (!ctx.audioWorklet || typeof AudioWorkletNode === 'undefined') throw new Error('no worklets');
      await ctx.audioWorklet.addModule(new URL('./engine-dsp.js', import.meta.url).href);
      const node = new AudioWorkletNode(ctx, 'coronet-engine', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
      node.connect(this.engineTone);
      this.engine = (d) => node.port.postMessage(d);
    } catch (e) {
      const dsp = new EngineDSP(ctx.sampleRate);
      const node = ctx.createScriptProcessor(1024, 0, 2);
      node.onaudioprocess = (ev) => {
        const b = ev.outputBuffer;
        dsp.process(b.getChannelData(0), b.getChannelData(1), b.length);
      };
      node.connect(this.engineTone);
      this.scriptNode = node; // keep it alive
      this.engine = (d) => {
        dsp.targetRpm = d.rpm;
        dsp.targetLoad = d.load;
        dsp.targetRunning = d.running;
      };
    }
  }

  makeLoops() {
    const ctx = this.ctx;
    const chain = (src, type, freq, q, gainValue = 0) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = gainValue;
      src.connect(f);
      f.connect(g);
      g.connect(this.master);
      return { filter: f, gain: g };
    };
    this.roll = chain(this.loop(this.brown), 'lowpass', 400, 0.3);
    this.gravel = chain(this.loop(this.white, 0.8), 'bandpass', 2400, 0.7);
    this.wind = chain(this.loop(this.white, 0.6), 'bandpass', 700, 0.5);
    this.squeal = chain(this.loop(this.white, 1.1), 'bandpass', 1150, 11);
    this.squeal2 = chain(this.loop(this.white, 0.9), 'bandpass', 1730, 14);
    this.scrub = chain(this.loop(this.brown, 1.3), 'bandpass', 420, 1.2);
    this.air = chain(this.loop(this.brown, 0.7), 'lowpass', 900, 0.2, 0.0);
    this.horn = null;
  }

  /** Called every frame with the state of the car. */
  update(dt, s) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    this.engine({ rpm: s.rpm, load: s.load, running: s.running ? 1 : 0 });
    const to = (param, v, tc = 0.06) => param.setTargetAtTime(v, t, tc);
    const v = Math.abs(s.speed);
    const inside = s.inside ? 1 : 0;
    to(this.engineTone.frequency, inside ? 2400 : 5200, 0.1);
    to(this.engineGain.gain, inside ? 0.8 : 0.95, 0.1);
    // tires on the road: a hum that rises with speed; loose ground crunches
    const hard = 1 - s.loose;
    to(this.roll.gain.gain, clamp(v / 55, 0, 1) * (0.2 + 0.25 * s.loose) * s.grounded);
    to(this.roll.filter.frequency, 180 + v * 9 * hard + 260 * s.loose);
    to(this.gravel.gain.gain, clamp(v / 22, 0, 1) * 0.16 * s.loose * s.grounded + clamp(s.slide, 0, 1) * 0.2);
    to(this.gravel.filter.frequency, 1500 + v * 30);
    to(this.wind.gain.gain, clamp((v * v) / 3600, 0, 1) * (inside ? 0.2 : 0.3));
    to(this.wind.filter.frequency, 420 + v * 14);
    // rubber sliding on asphalt sings, and howls lower the harder it slides
    const sq = clamp(s.skid, 0, 1.2);
    const wob = Math.sin(t * 23) * 30 + Math.sin(t * 7.3) * 40;
    to(this.squeal.gain.gain, sq * sq * 0.34, 0.04);
    to(this.squeal.filter.frequency, 1180 - sq * 240 + wob, 0.03);
    to(this.squeal2.gain.gain, sq * sq * 0.13, 0.04);
    to(this.squeal2.filter.frequency, 1790 - sq * 300 + wob * 1.4, 0.03);
    to(this.scrub.gain.gain, clamp(sq * 0.5, 0, 0.4), 0.05);
    // the open country: air moving, birds when the car is quiet
    const calm = clamp(1 - v / 18, 0, 1) * clamp(1.4 - s.rpm / 1500, 0.25, 1);
    to(this.air.gain.gain, 0.05 + 0.04 * Math.sin(t * 0.21), 0.5);
    if (t > this.nextBird) {
      this.nextBird = t + 1.2 + Math.random() * 5;
      if (calm > 0.2) this.bird(calm);
    }
    if (s.impact > 0.12 && t > (this.nextImpact || 0)) {
      this.nextImpact = t + 0.12;
      this.thump(s.impact);
    }
  }

  /** A short bird phrase: a few whistled notes sliding in pitch. */
  bird(level) {
    const ctx = this.ctx;
    const t0 = ctx.currentTime + 0.02;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const out = ctx.createGain();
    out.gain.value = 0.045 * level * (0.4 + Math.random() * 0.6);
    if (pan) {
      pan.pan.value = Math.random() * 1.6 - 0.8;
      out.connect(pan);
      pan.connect(this.master);
    } else out.connect(this.master);
    const kind = Math.floor(Math.random() * 3);
    const notes = kind === 0 ? 2 + Math.floor(Math.random() * 3) : kind === 1 ? 5 + Math.floor(Math.random() * 5) : 1;
    const base = kind === 2 ? 2300 + Math.random() * 500 : 3200 + Math.random() * 1800;
    let t = t0;
    for (let i = 0; i < notes; i++) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const len = kind === 1 ? 0.045 + Math.random() * 0.02 : kind === 2 ? 0.35 : 0.09 + Math.random() * 0.08;
      const f = base * (1 + (Math.random() - 0.5) * 0.25);
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * (kind === 2 ? 0.82 : 0.75 + Math.random() * 0.6), t + len);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(1, t + len * 0.25);
      g.gain.linearRampToValueAtTime(0, t + len);
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + len + 0.02);
      t += len + (kind === 1 ? 0.03 : 0.05 + Math.random() * 0.12);
    }
  }

  /** Something solid was hit. */
  thump(strength) {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.white;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(900 + 2500 * strength, t);
    f.frequency.exponentialRampToValueAtTime(120, t + 0.25);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.9 * clamp(strength * 1.6, 0.15, 1), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t, Math.random() * 2, 0.35);
    const o = ctx.createOscillator();
    const og = ctx.createGain();
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.18);
    og.gain.setValueAtTime(0.7 * clamp(strength * 1.6, 0.15, 1), t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    o.connect(og);
    og.connect(this.master);
    o.start(t);
    o.stop(t + 0.26);
  }

  /** The starter turning the engine over; resolves when it would catch. */
  crank() {
    if (!this.ready) return 0.2;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.03;
    const len = 0.95;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(118, t);
    o.frequency.linearRampToValueAtTime(134, t + len);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 780;
    f.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.value = 0;
    // the compression strokes load the starter about seven times a second
    for (let i = 0; i < 8; i++) {
      const a = t + (i / 7.6) * len;
      g.gain.setValueAtTime(0.03, a);
      g.gain.linearRampToValueAtTime(0.16, a + 0.045);
      g.gain.linearRampToValueAtTime(0.05, a + 0.11);
    }
    g.gain.linearRampToValueAtTime(0, t + len + 0.05);
    o.connect(f);
    f.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + len + 0.1);
    return len - 0.1;
  }

  /** Two notes a third apart, as fitted to big American cars. */
  setHorn(on) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    if (on && !this.horn) {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.2, t + 0.03);
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1700;
      f.Q.value = 0.6;
      const oscs = [349, 440].map((hz) => {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = hz;
        o.connect(f);
        o.start(t);
        return o;
      });
      f.connect(g);
      g.connect(this.master);
      this.horn = { g, oscs };
    } else if (!on && this.horn) {
      const h = this.horn;
      this.horn = null;
      h.g.gain.setTargetAtTime(0, t, 0.02);
      for (const o of h.oscs) o.stop(t + 0.15);
    }
  }
}
