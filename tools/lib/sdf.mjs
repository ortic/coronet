// Small maths toolkit for building implicit ("signed distance"-like) shapes.
// Convention everywhere: f(p) < 0 is inside the solid, f(p) > 0 is outside.

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;

// Cubic and quintic smoothsteps. The quintic one has continuous curvature,
// which matters on glossy paint: a curvature jump shows as a kink in reflections.
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const sstep5 = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

// Smooth maximum (cubic). k is the width of the blend; the result is a fillet
// between the two surfaces. smax = intersection of solids, smin = union.
export const smax = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + (h * h * h * k) / 6;
};
export const smin = (a, b, k) => -smax(-a, -b, k);

// Natural cubic spline through (x, y) pairs; linear extrapolation outside.
// pts: [[x0, y0], [x1, y1], ...] with strictly increasing x.
export function spline(pts) {
  const n = pts.length;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const y2 = new Float64Array(n);
  const u = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) {
    const sig = (xs[i] - xs[i - 1]) / (xs[i + 1] - xs[i - 1]);
    const p = sig * y2[i - 1] + 2;
    y2[i] = (sig - 1) / p;
    const d = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]) - (ys[i] - ys[i - 1]) / (xs[i] - xs[i - 1]);
    u[i] = ((6 * d) / (xs[i + 1] - xs[i - 1]) - sig * u[i - 1]) / p;
  }
  for (let k = n - 2; k >= 0; k--) y2[k] = y2[k] * y2[k + 1] + u[k];
  const slope0 = (ys[1] - ys[0]) / (xs[1] - xs[0]) - ((xs[1] - xs[0]) * (2 * y2[0] + y2[1])) / 6;
  const h1 = xs[n - 1] - xs[n - 2];
  const slope1 = (ys[n - 1] - ys[n - 2]) / h1 + (h1 * (y2[n - 2] + 2 * y2[n - 1])) / 6;
  return (x) => {
    if (x <= xs[0]) return ys[0] + slope0 * (x - xs[0]);
    if (x >= xs[n - 1]) return ys[n - 1] + slope1 * (x - xs[n - 1]);
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (xs[m] > x) hi = m;
      else lo = m;
    }
    const h = xs[hi] - xs[lo];
    const a = (xs[hi] - x) / h;
    const b = (x - xs[lo]) / h;
    return a * ys[lo] + b * ys[hi] + ((a * a * a - a) * y2[lo] + (b * b * b - b) * y2[hi]) * (h * h) / 6;
  };
}

// 2D rounded box, centred at (cx, cy), half-size (hx, hy), corner radius r.
export const roundBox2 = (x, y, cx, cy, hx, hy, r) => {
  const dx = Math.abs(x - cx) - hx + r;
  const dy = Math.abs(y - cy) - hy + r;
  const ox = Math.max(dx, 0);
  const oy = Math.max(dy, 0);
  return Math.min(Math.max(dx, dy), 0) + Math.sqrt(ox * ox + oy * oy) - r;
};

// 3D rounded box.
export const roundBox3 = (x, y, z, cx, cy, cz, hx, hy, hz, r) => {
  const dx = Math.abs(x - cx) - hx + r;
  const dy = Math.abs(y - cy) - hy + r;
  const dz = Math.abs(z - cz) - hz + r;
  const ox = Math.max(dx, 0);
  const oy = Math.max(dy, 0);
  const oz = Math.max(dz, 0);
  return Math.min(Math.max(dx, Math.max(dy, dz)), 0) + Math.sqrt(ox * ox + oy * oy + oz * oz) - r;
};

// Gradient by central differences; returns [gx, gy, gz] (not normalised).
export function gradient(f, x, y, z, e = 0.0015) {
  return [
    f(x + e, y, z) - f(x - e, y, z),
    f(x, y + e, z) - f(x, y - e, z),
    f(x, y, z + e) - f(x, y, z - e),
  ];
}

// Trace an iso-contour f(u, v) = 0 on a 2D grid (marching squares) and return
// the closed loops as arrays of [u, v], each resampled to roughly `step` spacing.
export function contour2(f, u0, u1, v0, v1, h, step) {
  const nu = Math.ceil((u1 - u0) / h);
  const nv = Math.ceil((v1 - v0) / h);
  const val = new Float64Array((nu + 1) * (nv + 1));
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) val[i + j * (nu + 1)] = f(u0 + i * h, v0 + j * h);
  // Edge crossing points keyed by edge id; segments connect two edge ids.
  const pts = new Map();
  const edgePoint = (i, j, axis) => {
    const key = (i + j * (nu + 1)) * 2 + axis;
    if (!pts.has(key)) {
      const a = val[i + j * (nu + 1)];
      const b = axis === 0 ? val[i + 1 + j * (nu + 1)] : val[i + (j + 1) * (nu + 1)];
      const t = a / (a - b);
      pts.set(key, axis === 0 ? [u0 + (i + t) * h, v0 + j * h] : [u0 + i * h, v0 + (j + t) * h]);
    }
    return key;
  };
  const next = new Map();
  const link = (a, b) => {
    if (!next.has(a)) next.set(a, []);
    if (!next.has(b)) next.set(b, []);
    next.get(a).push(b);
    next.get(b).push(a);
  };
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = val[i + j * (nu + 1)] < 0;
      const b = val[i + 1 + j * (nu + 1)] < 0;
      const c = val[i + 1 + (j + 1) * (nu + 1)] < 0;
      const d = val[i + (j + 1) * (nu + 1)] < 0;
      const code = (a ? 1 : 0) | (b ? 2 : 0) | (c ? 4 : 0) | (d ? 8 : 0);
      if (code === 0 || code === 15) continue;
      const B = () => edgePoint(i, j, 0);
      const R = () => edgePoint(i + 1, j, 1);
      const T = () => edgePoint(i, j + 1, 0);
      const L = () => edgePoint(i, j, 1);
      switch (code) {
        case 1: case 14: link(L(), B()); break;
        case 2: case 13: link(B(), R()); break;
        case 3: case 12: link(L(), R()); break;
        case 4: case 11: link(R(), T()); break;
        case 6: case 9: link(B(), T()); break;
        case 7: case 8: link(L(), T()); break;
        case 5: link(L(), T()); link(B(), R()); break;
        case 10: link(L(), B()); link(R(), T()); break;
      }
    }
  }
  const loops = [];
  const seen = new Set();
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const loop = [];
    let prev = -1;
    let cur = start;
    while (cur !== undefined && !seen.has(cur)) {
      seen.add(cur);
      loop.push(pts.get(cur));
      const nb = next.get(cur);
      const nxt = nb[0] !== prev && !seen.has(nb[0]) ? nb[0] : nb[1];
      prev = cur;
      cur = nxt;
    }
    if (loop.length > 8) loops.push(resampleClosed(loop, step));
  }
  return loops;
}

// Resample a closed polyline at even arc-length spacing.
export function resampleClosed(loop, step) {
  const n = loop.length;
  const acc = [0];
  for (let i = 0; i < n; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % n];
    acc.push(acc[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = acc[n];
  const m = Math.max(8, Math.round(total / step));
  const out = [];
  let seg = 0;
  for (let k = 0; k < m; k++) {
    const s = (k / m) * total;
    while (acc[seg + 1] < s) seg++;
    const t = (s - acc[seg]) / (acc[seg + 1] - acc[seg] || 1);
    const a = loop[seg];
    const b = loop[(seg + 1) % n];
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}
