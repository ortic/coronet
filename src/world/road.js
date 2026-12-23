// The road as numbers: centre line, elevation profile, banking, and fast
// "where am I relative to the road" queries. No rendering in here.
import { ROAD } from './layout.js';
import { clamp, smoothstep } from './noise.js';

function catmullRom(p0, p1, p2, p3, t, alpha = 0.5) {
  // centripetal parameterisation avoids loops and overshoot
  const d = (a, b) => Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), alpha) || 1e-6;
  const t0 = 0;
  const t1 = t0 + d(p0, p1);
  const t2 = t1 + d(p1, p2);
  const t3 = t2 + d(p2, p3);
  const u = t1 + (t2 - t1) * t;
  const L = (a, b, ta, tb) => [a[0] + ((b[0] - a[0]) * (u - ta)) / (tb - ta), a[1] + ((b[1] - a[1]) * (u - ta)) / (tb - ta)];
  const a1 = L(p0, p1, t0, t1);
  const a2 = L(p1, p2, t1, t2);
  const a3 = L(p2, p3, t2, t3);
  const b1 = L(a1, a2, t0, t2);
  const b2 = L(a2, a3, t1, t3);
  return L(b1, b2, t1, t2);
}

export class Road {
  /**
   * @param points   closed loop of [x, z] control points
   * @param ground   (x, z) => height of the untouched terrain
   */
  constructor(points, ground) {
    const n = points.length;
    // dense polyline through the control points
    const dense = [];
    for (let i = 0; i < n; i++) {
      const p0 = points[(i - 1 + n) % n];
      const p1 = points[i];
      const p2 = points[(i + 1) % n];
      const p3 = points[(i + 2) % n];
      const steps = Math.max(8, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 0.5));
      for (let k = 0; k < steps; k++) dense.push(catmullRom(p0, p1, p2, p3, k / steps));
    }
    // resample at even spacing
    const acc = [0];
    for (let i = 0; i < dense.length; i++) {
      const a = dense[i];
      const b = dense[(i + 1) % dense.length];
      acc.push(acc[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const total = acc[dense.length];
    const count = Math.round(total / ROAD.sampleStep);
    const step = total / count;
    this.length = total;
    this.step = step;
    this.count = count;
    const x = (this.x = new Float32Array(count));
    const z = (this.z = new Float32Array(count));
    let seg = 0;
    for (let i = 0; i < count; i++) {
      const s = i * step;
      while (acc[seg + 1] < s) seg++;
      const t = (s - acc[seg]) / (acc[seg + 1] - acc[seg] || 1);
      const a = dense[seg];
      const b = dense[(seg + 1) % dense.length];
      x[i] = a[0] + (b[0] - a[0]) * t;
      z[i] = a[1] + (b[1] - a[1]) * t;
    }
    // tangent, left normal, curvature
    const tx = (this.tx = new Float32Array(count));
    const tz = (this.tz = new Float32Array(count));
    const curv = (this.curvature = new Float32Array(count));
    for (let i = 0; i < count; i++) {
      const a = (i - 1 + count) % count;
      const b = (i + 1) % count;
      const dx = x[b] - x[a];
      const dz = z[b] - z[a];
      const l = Math.hypot(dx, dz);
      tx[i] = dx / l;
      tz[i] = dz / l;
    }
    for (let i = 0; i < count; i++) {
      const a = (i - 1 + count) % count;
      const b = (i + 1) % count;
      // signed: positive when the road turns left
      curv[i] = (tx[a] * tz[b] - tz[a] * tx[b]) / (2 * step) * -1;
    }
    this.smooth(curv, 6, 3);
    // elevation: the terrain under the centre line, strongly smoothed along the road
    const y = (this.y = new Float32Array(count));
    for (let i = 0; i < count; i++) y[i] = ground(x[i], z[i]);
    this.smooth(y, 14, 6);
    // cross fall into the bends (positive = left edge higher), limited to 5 %
    const bank = (this.bank = new Float32Array(count));
    for (let i = 0; i < count; i++) bank[i] = clamp(-curv[i] * 9, -0.05, 0.05);
    this.smooth(bank, 10, 2);

    // spatial index for nearest-sample queries
    this.cell = 36; // at least the reach of Road.influence, so nothing nearby is missed
    this.grid = new Map();
    for (let i = 0; i < count; i++) {
      const key = this.key(Math.floor(x[i] / this.cell), Math.floor(z[i] / this.cell));
      if (!this.grid.has(key)) this.grid.set(key, []);
      this.grid.get(key).push(i);
    }
  }

  key(cx, cz) {
    return (cx + 4096) * 8192 + (cz + 4096);
  }

  /** Circular box blur, `passes` times, radius in samples. */
  smooth(arr, radius, passes) {
    const n = arr.length;
    const tmp = new Float32Array(n);
    for (let p = 0; p < passes; p++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += arr[(k + n) % n];
      for (let i = 0; i < n; i++) {
        tmp[i] = sum / (2 * radius + 1);
        sum += arr[(i + radius + 1) % n] - arr[(i - radius + n) % n];
      }
      arr.set(tmp);
    }
  }

  /**
   * Nearest point of the centre line, searched within about 36 m.
   * Returns null when the road is further away than that.
   * out: { i, t, s, d, dist } — sample index, fraction to the next sample, distance
   * along the lap, signed lateral offset (positive = left of the driving direction).
   */
  nearest(px, pz, out = {}) {
    const cx = Math.floor(px / this.cell);
    const cz = Math.floor(pz / this.cell);
    let best = -1;
    let bestD = Infinity;
    for (let gz = cz - 1; gz <= cz + 1; gz++) {
      for (let gx = cx - 1; gx <= cx + 1; gx++) {
        const list = this.grid.get(this.key(gx, gz));
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const i = list[k];
          const dx = px - this.x[i];
          const dz = pz - this.z[i];
          const d2 = dx * dx + dz * dz;
          if (d2 < bestD) {
            bestD = d2;
            best = i;
          }
        }
      }
    }
    if (best < 0) return null;
    return this.project(px, pz, best, out);
  }

  /** Project onto the segment before or after sample i, whichever fits. */
  project(px, pz, i, out = {}) {
    const n = this.count;
    const { x, z } = this;
    const dx = px - x[i];
    const dz = pz - z[i];
    const along = dx * this.tx[i] + dz * this.tz[i];
    let a = i;
    if (along < 0) a = (i - 1 + n) % n;
    const b = (a + 1) % n;
    const sx = x[b] - x[a];
    const sz = z[b] - z[a];
    const l2 = sx * sx + sz * sz;
    const t = clamp(((px - x[a]) * sx + (pz - z[a]) * sz) / l2, 0, 1);
    const qx = x[a] + sx * t;
    const qz = z[a] + sz * t;
    const txi = this.tx[a] + (this.tx[b] - this.tx[a]) * t;
    const tzi = this.tz[a] + (this.tz[b] - this.tz[a]) * t;
    // left normal of the driving direction is (tz, -tx)
    out.d = (px - qx) * tzi - (pz - qz) * txi;
    out.dist = Math.hypot(px - qx, pz - qz);
    out.i = a;
    out.t = t;
    out.s = (a + t) * this.step;
    return out;
  }

  /** Interpolated value of a per-sample array at index i, fraction t. */
  at(arr, i, t) {
    const b = (i + 1) % this.count;
    return arr[i] + (arr[b] - arr[i]) * t;
  }

  /** Position on the centre line at distance s along the lap. */
  pointAt(s, out = {}) {
    const n = this.count;
    const f = (((s / this.step) % n) + n) % n;
    const i = Math.floor(f);
    const t = f - i;
    out.x = this.at(this.x, i, t);
    out.z = this.at(this.z, i, t);
    out.y = this.at(this.y, i, t);
    out.tx = this.at(this.tx, i, t);
    out.tz = this.at(this.tz, i, t);
    out.bank = this.at(this.bank, i, t);
    out.i = i;
    out.t = t;
    return out;
  }

  /**
   * Height of the paved cross-section relative to the centre line, for lateral
   * offset d. Valid out to the shoulder; further out the embankment takes over.
   */
  static crown(d) {
    const a = Math.abs(d);
    return -0.02 * Math.min(a, ROAD.halfWidth) - 0.07 * clamp(a - ROAD.halfWidth, 0, ROAD.shoulder - ROAD.halfWidth);
  }

  /** Road surface height at sample position (i, t), lateral offset d (|d| <= shoulder). */
  surface(i, t, d) {
    const bank = this.at(this.bank, i, t);
    // banking fades out beyond the shoulder so the fields are not tilted
    const lever = clamp(d, -ROAD.shoulder, ROAD.shoulder);
    return this.at(this.y, i, t) + bank * lever + Road.crown(d);
  }

  /** How strongly the land at lateral distance `a` is pulled to road level (1 near, 0 far). */
  static influence(a) {
    return 1 - smoothstep(ROAD.edge - 1.5, 34, a);
  }
}
