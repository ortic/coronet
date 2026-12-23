// Fit the photo's camera to points of the model (pixels in the photo scaled to 960 x 576).
const pts = [
  [[-0.76, 0, 1.49], [338, 482], [0.5, 1]],
  [[-0.74, 0, -1.49], [178, 396], [1, 1]],
  [[0.76, 0, 1.49], [680, 420], [0.5, 1]],
  [[-0.9, 0.9, 2.3], [432, 240], [1, 0]],
  [[0.9, 0.9, 2.3], [827, 245], [1, 0]],
  [[-0.87, 0.915, -2.7], [118, 262], [1, 0]],
  [[0, 1.37, -0.2], [360, 150], [0, 1]],
];
const checks = [
  ['fender tip top near', [-0.89, 0.9, 2.3], [432, 240]],
  ['fender tip top far', [0.89, 0.9, 2.3], [827, 245]],
  ['A pillar base near', [-0.87, 0.957, 0.8], [283, 215]],
  ['rear end top near', [-0.87, 0.915, -2.7], [118, 262]],
  ['near outer lamp', [-0.772, 0.728, 2.26], [468, 283]],
  ['far outer lamp', [0.772, 0.728, 2.26], [792, 271]],
  ['bumper bottom near corner', [-0.9, 0.38, 2.36], [418, 392]],
  ['bumper top near corner', [-0.9, 0.548, 2.36], [418, 335]],
  ['sill bottom at front arch', [-0.95, 0.25, 1.05], [300, 395]],
  ['sill bottom at rear arch', [-0.95, 0.25, -1.05], [196, 357]],
  ['roof front header top', [0, 1.33, 0.5], [400, 153]],
  ['front arch top', [-0.95, 0.722, 1.486], [352, 300]],
];
function project(c, P) {
  const [cx, cy, cz, yaw, pitch, f] = c;
  // camera looks along (sin yaw cos pitch, -sin pitch, -cos yaw cos pitch)
  const d = [P[0] - cx, P[1] - cy, P[2] - cz];
  const fw = [Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
  const rt = [Math.cos(yaw), 0, Math.sin(yaw)];
  const up = [rt[1] * fw[2] - rt[2] * fw[1], rt[2] * fw[0] - rt[0] * fw[2], rt[0] * fw[1] - rt[1] * fw[0]];
  const z = d[0] * fw[0] + d[1] * fw[1] + d[2] * fw[2];
  const x = d[0] * rt[0] + d[1] * rt[1] + d[2] * rt[2];
  const y = d[0] * up[0] + d[1] * up[1] + d[2] * up[2];
  return [480 + (f * x) / z, 288 - (f * y) / z];
}
const err = (c) => pts.reduce((s, [P, q, m]) => { const p = project(c, P); return s + m[0] * (p[0] - q[0]) ** 2 + m[1] * (p[1] - q[1]) ** 2; }, 0);
let best = [-2.5, 0.9, 5.23, 0.54, 0.04, 1042];
let e = err(best);
const scale = [0.3, 0.1, 0.4, 0.05, 0.02, 80];
let rnd = 12345;
const rand = () => ((rnd = (rnd * 1103515245 + 12345) % 2147483648) / 2147483648) * 2 - 1;
for (let it = 0; it < 400000; it++) {
  const k = 1 / (1 + it / 20000);
  const c = best.map((v, i) => v + rand() * scale[i] * k);
  const e2 = err(c);
  if (e2 < e) { e = e2; best = c; }
}
console.log('rms px', Math.sqrt(e / pts.length).toFixed(2), best.map((v) => +v.toFixed(4)));
for (const [P, q] of pts) console.log(P.join(','), '->', project(best, P).map((v) => v.toFixed(0)).join(','), 'ref', q.join(','));
for (const [name, P, q] of checks) { const p = project(best, P); const dz = Math.hypot(P[0] - best[0], P[2] - best[2]); console.log(name.padEnd(28), 'model', p.map((v) => v.toFixed(0)).join(','), 'ref', q.join(','), ' => model is', (((p[1] - q[1]) / best[5]) * dz).toFixed(3), 'm lower'); }
const [cx, cy, cz, yaw, pitch, f] = best;
const t = 3.4;
console.log(`cx=${cx.toFixed(3)}&cy=${cy.toFixed(3)}&cz=${cz.toFixed(3)}&tx=${(cx + Math.sin(yaw) * Math.cos(pitch) * t).toFixed(3)}&ty=${(cy - Math.sin(pitch) * t).toFixed(3)}&tz=${(cz - Math.cos(yaw) * Math.cos(pitch) * t).toFixed(3)}&fov=${((2 * Math.atan(288 / f) * 180) / Math.PI).toFixed(2)}`);
