import { EngineDSP } from '../../src/game/engine-dsp.js';
const sr = 48000;
function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) { const ang = -2 * Math.PI / len; const wr = Math.cos(ang), wi = Math.sin(ang); for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const a = i + k, b = a + len / 2; const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } } }
for (const [rpm, load] of [[700, 0.05], [1500, 0.3], [3000, 1], [5000, 1], [3000, 0]]) {
  const d = new EngineDSP(sr); d.running = d.targetRunning = 1; d.targetRpm = d.rpm = rpm; d.targetLoad = d.load = load;
  const N = 32768; const L = new Float32Array(sr * 2 + N), R = new Float32Array(sr * 2 + N); d.process(L, R, L.length);
  const re = new Float64Array(N), im = new Float64Array(N); let rms = 0, peak = 0;
  for (let i = 0; i < N; i++) { const v = L[sr * 2 + i]; re[i] = v * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); rms += v * v; peak = Math.max(peak, Math.abs(v)); }
  fft(re, im);
  const band = (a, b) => { let s = 0; for (let k = Math.ceil(a * N / sr); k < b * N / sr; k++) s += re[k] * re[k] + im[k] * im[k]; return s; };
  const tot = band(15, 16000); const pct = (a, b) => (100 * band(a, b) / tot).toFixed(0).padStart(3) + '%';
  // strongest partials
  const mags = []; for (let k = 4; k < 3000 * N / sr; k++) { const m = Math.hypot(re[k], im[k]); if (m > Math.hypot(re[k - 1], im[k - 1]) && m >= Math.hypot(re[k + 1], im[k + 1])) mags.push([m, k * sr / N]); }
  mags.sort((a, b) => b[0] - a[0]);
  console.log(`${rpm} rpm load ${load}: rms ${Math.sqrt(rms / N).toFixed(3)} peak ${peak.toFixed(2)} | <60Hz ${pct(15, 60)} 60-150 ${pct(60, 150)} 150-400 ${pct(150, 400)} 400-1k ${pct(400, 1000)} 1k-4k ${pct(1000, 4000)} >4k ${pct(4000, 16000)} | firing ${(rpm / 15).toFixed(0)} Hz, strongest: ${mags.slice(0, 6).map((m) => m[1].toFixed(0)).join(', ')} Hz`);
}
