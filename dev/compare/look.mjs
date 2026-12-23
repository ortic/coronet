// Grey-scale model of the game's film tone map, to choose look parameters without rendering.
const minEv = -12.47393, maxEv = 4.026069;
const curve = (x) => { const x2 = x * x, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232; };
const oetf = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
const eotf = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const looks = {
  power: (f, c) => Math.pow(Math.max(f, 0), c),
  s: (f, c) => { f = Math.min(Math.max(f, 0), 1); const a = Math.pow(f, c), b = Math.pow(1 - f, c); return a / (a + b); },
};
export function display(L, exposure, look, c) {
  const x = Math.min(Math.max((Math.log2(Math.max(L * exposure, 1e-10)) - minEv) / (maxEv - minEv), 0), 1);
  const f = looks[look](curve(x), c);
  return Math.round(255 * oetf(Math.min(Math.max(Math.pow(f, 2.2), 0), 1)));
}
// scene radiance that gives a display value under a look (bisection)
export function scene(value, exposure, look, c) {
  let lo = 1e-6, hi = 64;
  for (let i = 0; i < 60; i++) { const mid = Math.sqrt(lo * hi); if (display(mid, exposure, look, c) < value) lo = mid; else hi = mid; }
  return Math.sqrt(lo * hi);
}
const samples = { shadow: 18, asphalt: 108, skytop: 110, cloud: 143, flank: 154, hood: 145, grass: 94, hills: 84, white: 235 };
const L = Object.fromEntries(Object.entries(samples).map(([k, v]) => [k, scene(v, 1.08, 'power', 1.45)]));
console.log('scene radiance', Object.fromEntries(Object.entries(L).map(([k, v]) => [k, +v.toFixed(3)])));
for (const [look, c, e] of [['power', 1.45, 1.08], ['power', 1.2, 0.9], ['s', 1.3, 0.8], ['s', 1.4, 0.8], ['s', 1.5, 0.8], ['s', 1.4, 0.7], ['s', 1.5, 0.7], ['s', 1.5, 0.9], ['s', 1.6, 0.8]]) {
  console.log(look, c, e, Object.fromEntries(Object.entries(L).map(([k, v]) => [k, display(v, e, look, c)])));
}
