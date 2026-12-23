// Renders the engine sound to a WAV and prints a few measurements.
import { EngineDSP } from '../../src/game/engine-dsp.js';
import { writeFileSync } from 'node:fs';
const sr = 48000; const d = new EngineDSP(sr); d.targetRunning = 1; d.running = 1;
const secs = 14; const L = new Float32Array(sr * secs), R = new Float32Array(sr * secs);
const block = 128; const stats = [];
for (let i = 0; i < L.length; i += block) {
  const t = i / sr;
  // idle, blip, idle, pull through the revs, lift
  let rpm = 700, load = 0.05;
  if (t > 2 && t < 2.6) { rpm = 700 + (t - 2) / 0.6 * 2300; load = 0.8; }
  else if (t >= 2.6 && t < 4) { rpm = 3000 - (t - 2.6) / 1.4 * 2300; load = 0; }
  else if (t >= 5 && t < 11) { rpm = 1200 + (t - 5) / 6 * 4000; load = 1; }
  else if (t >= 11) { rpm = 5200 - (t - 11) / 3 * 3500; load = 0; }
  d.targetRpm = rpm; d.targetLoad = load;
  const n = Math.min(block, L.length - i);
  d.process(L.subarray(i, i + n), R.subarray(i, i + n), n);
}
let peak = 0, nan = 0; const rms = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += L[i] * L[i]; return Math.sqrt(s / (b - a)); };
for (let i = 0; i < L.length; i++) { if (!Number.isFinite(L[i])) nan++; peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); }
console.log('peak', peak.toFixed(3), 'nan', nan, 'rms idle', rms(sr * 0.5, sr * 1.9).toFixed(3), 'rms pull 6s', rms(sr * 6, sr * 6.5).toFixed(3), 'rms pull 10s', rms(sr * 10, sr * 10.5).toFixed(3), 'rms overrun', rms(sr * 12, sr * 13).toFixed(3));
const buf = Buffer.alloc(44 + L.length * 4); buf.write('RIFF', 0); buf.writeUInt32LE(36 + L.length * 4, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(L.length * 4, 40);
for (let i = 0; i < L.length; i++) { buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(L[i] * 32767))), 44 + i * 4); buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(R[i] * 32767))), 46 + i * 4); }
writeFileSync(new URL('./engine.wav', import.meta.url), buf);
// spectrum at idle and at 3000 rpm full load: where is the energy?
function spectrum(a, n = 16384) { const re = new Float64Array(n), im = new Float64Array(n); for (let i = 0; i < n; i++) re[i] = L[a + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n)); // naive DFT on selected bins
  const out = []; for (const f of [11.7, 23.3, 35, 46.7, 58, 70, 93, 117, 140, 187, 233, 350, 500, 800, 1200, 2000, 4000]) { let sr_ = 0, si = 0; for (let i = 0; i < n; i++) { const w = 2 * Math.PI * f * i / sr; sr_ += re[i] * Math.cos(w); si += re[i] * Math.sin(w); } out.push(`${f}:${(20 * Math.log10(Math.hypot(sr_, si) / n + 1e-9)).toFixed(0)}`); } return out.join(' '); }
console.log('idle spectrum dB  ', spectrum(sr * 1));
console.log('pull@8s spectrum dB', spectrum(sr * 8));
