// The sound of the engine, computed sample by sample. This file is loaded twice:
// as an AudioWorklet module (where it registers a processor) and, in browsers
// without worklets, as an ordinary module driven by a ScriptProcessorNode.
//
// A V8 with a cross-plane crank fires evenly overall, but each cylinder bank
// fires unevenly (left-right-right-left-right-left-left-right). With one exhaust
// pipe per bank that unevenness is the burble of an American V8. So: eight
// pressure pulses per engine cycle, routed to two pipes, each pipe a resonant
// tube, both ending in mufflers.

const FIRING = [0, 7, 3, 2, 5, 4, 6, 1]; // cylinders 1-8-4-3-6-5-7-2, numbered from 0
const BANK = [0, 1, 0, 1, 0, 1, 0, 1]; // odd cylinders left, even right

export class EngineDSP {
  constructor(sampleRate) {
    this.sr = sampleRate;
    this.phase = 0; // position in the four-stroke cycle, 0..1
    this.rpm = 700;
    this.load = 0;
    this.targetRpm = 700;
    this.targetLoad = 0;
    this.running = 0; // 0 = off, 1 = running (ramps)
    this.targetRunning = 0;
    this.seed = 22222;
    // each cylinder's place in the cycle and a small individual strength
    this.offset = new Float32Array(8);
    this.strength = new Float32Array(8);
    FIRING.forEach((cyl, k) => {
      this.offset[cyl] = k / 8;
      this.strength[cyl] = 0.9 + 0.2 * this.random();
    });
    this.pipes = [this.makePipe(0.0118), this.makePipe(0.0127)];
    this.jitter = new Float32Array(8).fill(1);
    this.lastSector = new Int32Array(8).fill(-1);
    this.intakeLP = 0;
    this.intakeBP = [0, 0];
    this.rumble = 0;
    this.out = [0, 0];
    this.dc = [0, 0, 0, 0];
  }

  random() {
    // small fast generator; quality does not matter here
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  makePipe(seconds) {
    const n = Math.max(8, Math.round(seconds * this.sr));
    return { buf: new Float32Array(n), i: 0, n, lp: 0, lp2: 0, lp3: 0, noise: 0 };
  }

  /** Fill two channels with `n` samples. */
  process(left, right, n) {
    const sr = this.sr;
    const pipes = this.pipes;
    for (let s = 0; s < n; s++) {
      // parameters glide; an engine has inertia and so has its sound
      this.rpm += (this.targetRpm - this.rpm) * 0.0009;
      this.load += (this.targetLoad - this.load) * 0.0016;
      this.running += (this.targetRunning - this.running) * 0.0004;
      const rpm = this.rpm;
      const load = this.load;
      this.phase += rpm / 120 / sr;
      if (this.phase >= 1) this.phase -= 1;

      // pressure pulses of the eight cylinders into their pipes
      let pl = 0;
      let pr = 0;
      // a pulse lasts a fixed time rather than a fixed crank angle: wider in the cycle at speed
      const width = Math.min(0.2, 0.05 + rpm * 0.000022);
      const cycle = 120 / Math.max(rpm, 200); // seconds for the two revolutions
      const snap = 0.0007 + 0.0011 * load; // how long the crack of the opening valve rings
      for (let c = 0; c < 8; c++) {
        let ph = this.phase - this.offset[c];
        if (ph < 0) ph += 1;
        if (ph < width) {
          if (this.lastSector[c] !== 1) {
            // a new firing: no two are quite alike, least of all at idle
            this.lastSector[c] = 1;
            const rough = 0.1 + 0.5 * Math.max(0, 1 - rpm / 1400) + 0.25 * (1 - load);
            this.jitter[c] = 1 + (this.random() - 0.5) * rough;
          }
          const x = ph / width;
          // sharp rise, slower fall, then a small suck-back
          // the body of the pulse: gas flowing out, with a small suck-back at the end
          const body = x < 0.07 ? x / 0.07 : Math.cos(((x - 0.07) / 0.93) * 3.1416) * 0.62 + 0.38;
          // and the crack at its front, as the valve opens on a cylinder still under pressure
          const tau = ph * cycle;
          const crack = tau < 0.00025 ? tau / 0.00025 : Math.exp(-(tau - 0.00025) / snap);
          const a = (body * 0.5 + crack * (1.25 - 0.45 * load)) * this.strength[c] * this.jitter[c];
          if (BANK[c] === 0) pl += a;
          else pr += a;
        } else this.lastSector[c] = 0;
      }
      // loudness of the pulses: mostly load, a little speed
      const drive = (0.34 + 0.66 * load) * (0.62 + rpm / 5600);
      const cut = 0.085 + 0.25 * load + rpm * 0.00003; // how bright the pipes are
      for (let k = 0; k < 2; k++) {
        const p = pipes[k];
        let x = (k === 0 ? pl : pr) * drive;
        // hiss of gas rushing past the valve, riding on each pulse
        const nz = this.random() * 2 - 1;
        p.noise += (nz - p.noise) * 0.5;
        x += p.noise * x * (0.55 + 0.6 * load);
        // the pipe: a delay line whose open end sends back an inverted echo
        const echo = p.buf[p.i];
        p.lp += (echo - p.lp) * 0.42;
        const v = x - 0.5 * p.lp;
        p.buf[p.i] = v;
        p.i = p.i + 1 === p.n ? 0 : p.i + 1;
        // the muffler: soft clipping and two low-pass stages
        const sat = v / (1 + Math.abs(v) * 0.9);
        p.lp2 += (sat - p.lp2) * Math.min(0.9, cut * 2.2);
        p.lp3 += (p.lp2 - p.lp3) * Math.min(0.9, cut * 3.2);
        this.out[k] = p.lp3;
      }
      // intake roar under load: noise chopped at the firing rate
      const chop = 0.5 + 0.5 * Math.sin(this.phase * 50.265);
      const nz = (this.random() * 2 - 1) * chop;
      const f = Math.min(0.3, (420 + rpm * 0.16) / sr * 6.283);
      this.intakeBP[0] += f * this.intakeBP[1];
      const hp = nz - this.intakeBP[0] - 0.9 * this.intakeBP[1];
      this.intakeBP[1] += f * hp;
      const intake = this.intakeBP[1] * load * load * (0.2 + rpm / 4500);
      // mechanical whirr of valve train and fan
      const mech = Math.sin(this.phase * 100.53) * 0.014 * (rpm / 5000) + Math.sin(this.phase * 25.13 + 1.3) * 0.02;

      let l = this.out[0] * 0.78 + this.out[1] * 0.3 + intake + mech;
      let r = this.out[1] * 0.78 + this.out[0] * 0.3 + intake + mech;
      // remove the standing offset the pulses carry
      this.dc[0] += (l - this.dc[0]) * 0.0015;
      this.dc[1] += (r - this.dc[1]) * 0.0015;
      l -= this.dc[0];
      r -= this.dc[1];
      const g = this.running * 0.62;
      left[s] = Math.tanh(l * 1.25) * g;
      right[s] = Math.tanh(r * 1.25) * g;
    }
  }
}

if (typeof AudioWorkletProcessor !== 'undefined' && typeof registerProcessor === 'function') {
  registerProcessor(
    'coronet-engine',
    class extends AudioWorkletProcessor {
      constructor() {
        super();
        // eslint-disable-next-line no-undef
        this.dsp = new EngineDSP(sampleRate);
        this.port.onmessage = (e) => {
          const d = e.data;
          if (d.rpm !== undefined) this.dsp.targetRpm = d.rpm;
          if (d.load !== undefined) this.dsp.targetLoad = d.load;
          if (d.running !== undefined) this.dsp.targetRunning = d.running;
        };
      }
      process(inputs, outputs) {
        const out = outputs[0];
        this.dsp.process(out[0], out[1] || out[0], out[0].length);
        return true;
      }
    },
  );
}
