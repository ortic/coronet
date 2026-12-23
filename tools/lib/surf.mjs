// Building blocks for explicit surfaces: small vector helpers, a mesh under
// construction ("soup"), regular grids cut along exact curves, and strips.
// Everything works on plain arrays; nothing here knows about three.js.

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const madd = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Remove from `a` its part along the unit vector `n`, and normalise. */
export const perp = (a, n) => unit(madd(a, n, -dot(a, n)));

/** A triangle mesh being put together: positions, normals, optional per-vertex scalars and uv. */
export class Soup {
  constructor(attrs = [], uv = false) {
    this.pos = [];
    this.nrm = [];
    this.idx = [];
    this.names = attrs;
    this.attr = Object.fromEntries(attrs.map((a) => [a, []]));
    this.uv = uv ? [] : null;
  }

  get count() {
    return this.pos.length / 3;
  }

  vert(p, n, a = null, uv = null) {
    const i = this.pos.length / 3;
    this.pos.push(p[0], p[1], p[2]);
    this.nrm.push(n[0], n[1], n[2]);
    for (const k of this.names) this.attr[k].push(a && a[k] !== undefined ? a[k] : 1);
    if (this.uv) this.uv.push(uv ? uv[0] : 0, uv ? uv[1] : 0);
    return i;
  }

  tri(a, b, c) {
    this.idx.push(a, b, c);
  }

  /** a, b, c, d in order around the quad. */
  quad(a, b, c, d) {
    this.idx.push(a, b, d, b, c, d);
  }

  /** Add all of another soup (attributes missing there are filled with 1). */
  append(o) {
    const base = this.count;
    for (const v of o.pos) this.pos.push(v);
    for (const v of o.nrm) this.nrm.push(v);
    for (const k of this.names) {
      const src = o.attr[k];
      const n = o.count;
      for (let i = 0; i < n; i++) this.attr[k].push(src ? src[i] : 1);
    }
    if (this.uv) {
      const n = o.count;
      for (let i = 0; i < n * 2; i++) this.uv.push(o.uv ? o.uv[i] : 0);
    }
    for (const i of o.idx) this.idx.push(i + base);
    return this;
  }

  /** The same surface mirrored across x = 0 (winding corrected), as a new soup. */
  mirrored() {
    const m = new Soup(this.names, !!this.uv);
    for (let i = 0; i < this.pos.length; i += 3) {
      m.pos.push(-this.pos[i], this.pos[i + 1], this.pos[i + 2]);
      m.nrm.push(-this.nrm[i], this.nrm[i + 1], this.nrm[i + 2]);
    }
    for (const k of this.names) m.attr[k] = this.attr[k].slice();
    if (this.uv) m.uv = this.uv.slice();
    for (let i = 0; i < this.idx.length; i += 3) m.idx.push(this.idx[i], this.idx[i + 2], this.idx[i + 1]);
    return m;
  }

  /** Turn every triangle over. */
  flip() {
    for (let i = 0; i < this.idx.length; i += 3) {
      const t = this.idx[i + 1];
      this.idx[i + 1] = this.idx[i + 2];
      this.idx[i + 2] = t;
    }
    for (let i = 0; i < this.nrm.length; i++) this.nrm[i] = -this.nrm[i];
    return this;
  }

  /** Plain typed arrays for the asset writer. */
  geo() {
    const out = {
      positions: Float32Array.from(this.pos),
      normals: Float32Array.from(this.nrm),
      indices: Uint32Array.from(this.idx),
    };
    for (const k of this.names) out[k] = Float32Array.from(this.attr[k]);
    if (this.uv) out.uvs = Float32Array.from(this.uv);
    return out;
  }
}

/** Soup from a three.js geometry (indexed, with normals). */
export function soupFrom(geometry, attrs = [], fill = {}) {
  const s = new Soup(attrs, !!geometry.attributes.uv);
  const p = geometry.attributes.position.array;
  const n = geometry.attributes.normal.array;
  for (let i = 0; i < p.length; i++) {
    s.pos.push(p[i]);
    s.nrm.push(n[i]);
  }
  const count = p.length / 3;
  for (const k of attrs) for (let i = 0; i < count; i++) s.attr[k].push(fill[k] !== undefined ? fill[k] : 1);
  if (s.uv) for (const v of geometry.attributes.uv.array) s.uv.push(v);
  if (geometry.index) for (const i of geometry.index.array) s.idx.push(i);
  else for (let i = 0; i < count; i++) s.idx.push(i);
  return s;
}

/**
 * A regular grid over two parameters, cut along the curve keep = 0.
 *   A, B          parameter values of the grid lines
 *   pos(a, b)     position only (called often: for the cut search)
 *   full(a, b)    vertex record { p, n, ... } for a vertex that ends up in the mesh
 *   keep(p, a, b) negative where the surface stays; null = keep everything
 *   group(i, j)   name of the bucket the cell (A[i]..A[i+1], B[j]..B[j+1]) goes to, or null to leave it out
 * Returns { verts: [record], buckets: { name: [indices] } }. Triangles wind so that
 * their normal is dP/da x dP/db.
 */
export function trimmedGrid({ A, B, pos, full, keep = null, group = () => 'all', iterations = 22 }) {
  const na = A.length;
  const nb = B.length;
  const P = new Array(na * nb);
  const val = new Float64Array(na * nb);
  for (let i = 0; i < na; i++) {
    for (let j = 0; j < nb; j++) {
      const p = pos(A[i], B[j]);
      P[i * nb + j] = p;
      val[i * nb + j] = keep ? keep(p, A[i], B[j]) : -1;
    }
  }
  const verts = [];
  const gridVert = new Int32Array(na * nb).fill(-1);
  const vertexAt = (i, j) => {
    const k = i * nb + j;
    if (gridVert[k] < 0) {
      gridVert[k] = verts.length;
      verts.push(full(A[i], B[j]));
    }
    return gridVert[k];
  };
  const cuts = new Map();
  // the point where keep changes sign between two neighbouring grid points
  const cutAt = (i0, j0, i1, j1) => {
    const key = i0 < i1 || j0 < j1 ? `${i0},${j0},${i1},${j1}` : `${i1},${j1},${i0},${j0}`;
    let id = cuts.get(key);
    if (id !== undefined) return id;
    let a0 = A[i0];
    let b0 = B[j0];
    let a1 = A[i1];
    let b1 = B[j1];
    // (a0, b0) is kept, (a1, b1) is not
    if (val[i0 * nb + j0] >= 0) {
      [a0, a1] = [a1, a0];
      [b0, b1] = [b1, b0];
    }
    for (let it = 0; it < iterations; it++) {
      const am = (a0 + a1) / 2;
      const bm = (b0 + b1) / 2;
      if (keep(pos(am, bm), am, bm) < 0) {
        a0 = am;
        b0 = bm;
      } else {
        a1 = am;
        b1 = bm;
      }
    }
    id = verts.length;
    const rec = full(a0, b0);
    rec.cut = true;
    verts.push(rec);
    cuts.set(key, id);
    return id;
  };
  const buckets = {};
  const poly = [];
  for (let i = 0; i < na - 1; i++) {
    for (let j = 0; j < nb - 1; j++) {
      const g = group(i, j);
      if (g === null || g === undefined) continue;
      const c = [
        [i, j],
        [i + 1, j],
        [i + 1, j + 1],
        [i, j + 1],
      ];
      const inside = c.map(([ci, cj]) => val[ci * nb + cj] < 0);
      const count = inside[0] + inside[1] + inside[2] + inside[3];
      if (count === 0) continue;
      const out = buckets[g] || (buckets[g] = []);
      if (count === 4) {
        const v = c.map(([ci, cj]) => vertexAt(ci, cj));
        // split along the shorter diagonal
        const d02 = dist(P[c[0][0] * nb + c[0][1]], P[c[2][0] * nb + c[2][1]]);
        const d13 = dist(P[c[1][0] * nb + c[1][1]], P[c[3][0] * nb + c[3][1]]);
        if (d13 <= d02) out.push(v[0], v[1], v[3], v[1], v[2], v[3]);
        else out.push(v[0], v[1], v[2], v[0], v[2], v[3]);
        continue;
      }
      poly.length = 0;
      for (let k = 0; k < 4; k++) {
        const k2 = (k + 1) % 4;
        if (inside[k]) poly.push(vertexAt(c[k][0], c[k][1]));
        if (inside[k] !== inside[k2]) poly.push(cutAt(c[k][0], c[k][1], c[k2][0], c[k2][1]));
      }
      for (let k = 1; k + 1 < poly.length; k++) out.push(poly[0], poly[k], poly[k + 1]);
    }
  }
  return { verts, buckets };
}

/** Compact one bucket of a trimmed grid into a soup. `attrs(rec)` gives the per-vertex scalars. */
export function bucketSoup(verts, indices, names = [], attrs = null, { flip = false } = {}) {
  const s = new Soup(names);
  const map = new Map();
  const at = (i) => {
    let k = map.get(i);
    if (k === undefined) {
      const r = verts[i];
      k = s.vert(r.p, flip ? mul(r.n, -1) : r.n, attrs ? attrs(r) : null);
      map.set(i, k);
    }
    return k;
  };
  for (let t = 0; t < indices.length; t += 3) {
    const a = at(indices[t]);
    const b = at(indices[t + 1]);
    const c = at(indices[t + 2]);
    if (a === b || b === c || a === c) continue;
    if (flip) s.tri(a, c, b);
    else s.tri(a, b, c);
  }
  return s;
}

/**
 * Mesh from a grid of points: rows[i][j]. Normals come from central differences
 * over the grid, so the surface shades smoothly whatever the triangle shapes;
 * `first` / `last` may give the normals of the first and last row outright (to
 * continue another surface without a visible joint).
 *   closed   rows close on themselves in j
 *   flip     turn the surface over
 */
export function gridSoup(rows, { closed = false, flip = false, first = null, last = null, names = [], attrs = null, uv = null, hole = null } = {}) {
  const ni = rows.length;
  const nj = rows[0].length;
  const s = new Soup(names, !!uv);
  const at = (i, j) => rows[i][j];
  for (let i = 0; i < ni; i++) {
    for (let j = 0; j < nj; j++) {
      let n;
      if (i === 0 && first) n = first[j];
      else if (i === ni - 1 && last) n = last[j];
      else {
        const i0 = Math.max(0, i - 1);
        const i1 = Math.min(ni - 1, i + 1);
        let j0 = j - 1;
        let j1 = j + 1;
        if (closed) {
          j0 = (j0 + nj) % nj;
          j1 %= nj;
        } else {
          j0 = Math.max(0, j0);
          j1 = Math.min(nj - 1, j1);
        }
        let ti = sub(at(i1, j), at(i0, j));
        let tj = sub(at(i, j1), at(i, j0));
        // a collapsed direction: look one line further
        if (len(ti) < 1e-9) ti = sub(at(Math.min(ni - 1, i + 2), j), at(Math.max(0, i - 2), j));
        if (len(tj) < 1e-9) tj = closed ? sub(at(i, (j + 2) % nj), at(i, (j - 2 + nj) % nj)) : sub(at(i, Math.min(nj - 1, j + 2)), at(i, Math.max(0, j - 2)));
        n = cross(ti, tj);
        if (len(n) < 1e-14) n = [0, 1, 0];
        n = unit(n);
      }
      s.vert(at(i, j), flip ? mul(n, -1) : n, attrs ? attrs(i, j) : null, uv ? uv(i, j) : null);
    }
  }
  const mj = closed ? nj : nj - 1;
  for (let i = 0; i < ni - 1; i++) {
    for (let j = 0; j < mj; j++) {
      const j2 = (j + 1) % nj;
      const a = i * nj + j;
      const b = (i + 1) * nj + j;
      const c = (i + 1) * nj + j2;
      const d = i * nj + j2;
      if (hole && hole(i, j)) continue;
      if (flip) s.quad(a, d, c, b);
      else s.quad(a, b, c, d);
    }
  }
  return s;
}

/**
 * Several grids that share their seams but not their normals: `rows` is cut at
 * the row indices in `breaks`, which become hard edges.
 */
export function creasedGridSoup(rows, breaks, opts = {}) {
  const out = new Soup(opts.names || [], !!opts.uv);
  const cuts = [0, ...breaks, rows.length - 1];
  for (let k = 0; k + 1 < cuts.length; k++) {
    if (cuts[k + 1] <= cuts[k]) continue;
    const part = rows.slice(cuts[k], cuts[k + 1] + 1);
    const o = { ...opts };
    if (k > 0) o.first = null;
    if (k + 2 < cuts.length) o.last = null;
    if (opts.attrs) o.attrs = (i, j) => opts.attrs(i + cuts[k], j);
    if (opts.uv) o.uv = (i, j) => opts.uv(i + cuts[k], j);
    if (opts.hole) o.hole = (i, j) => opts.hole(i + cuts[k], j);
    out.append(gridSoup(part, o));
  }
  return out;
}

/** Rational quadratic Bezier (a conic): p0 .. p2 with control point p1 and weight w. */
export function conic(p0, p1, p2, w, u) {
  const a = (1 - u) * (1 - u);
  const b = 2 * w * u * (1 - u);
  const c = u * u;
  const d = a + b + c;
  const out = new Array(p0.length);
  for (let k = 0; k < p0.length; k++) out[k] = (a * p0[k] + b * p1[k] + c * p2[k]) / d;
  return out;
}

/**
 * A rounded edge between two directions: from p, leaving along the unit vector f,
 * arriving along the unit vector w, with radius r. Returns n + 1 points; the last
 * one is where the straight part along w begins.
 */
export function roll(p, f, w, r, n) {
  const c = dot(f, w);
  const half = Math.acos(Math.max(-1, Math.min(1, c))) / 2;
  const d = r * Math.tan(half);
  const p1 = madd(p, f, d);
  const p2 = madd(p1, w, d);
  const out = [];
  for (let i = 0; i <= n; i++) out.push(conic(p, p1, p2, Math.cos(half), i / n));
  return out;
}

/** Directed edges [a, b] that belong to one triangle only (in that triangle's winding). */
export function borderEdges(indices) {
  const edges = new Map();
  for (let t = 0; t < indices.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = indices[t + k];
      const b = indices[t + ((k + 1) % 3)];
      const rev = `${b},${a}`;
      if (edges.has(rev)) edges.delete(rev);
      else edges.set(`${a},${b}`, [a, b]);
    }
  }
  return [...edges.values()];
}

/**
 * Round the corners of a closed 3D polyline: wherever it turns by more than
 * `minTurn` degrees the corner is replaced by an arc of the given radius.
 */
export function roundLoop(points, radius, { minTurn = 30, arc = 8 } = {}) {
  const n = points.length;
  const turnAt = (i) => {
    const a = unit(sub(points[i], points[(i - 1 + n) % n]));
    const b = unit(sub(points[(i + 1) % n], points[i]));
    return Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
  };
  const corners = [];
  for (let i = 0; i < n; i++) if (turnAt(i) > (minTurn * Math.PI) / 180) corners.push(i);
  if (!corners.length) return points.slice();
  const drop = new Set();
  const insert = new Map();
  for (const i of corners) {
    const C = points[i];
    // directions of the two legs, judged a little away from the corner
    const far = (step) => {
      let k = i;
      let d = 0;
      let last = C;
      while (d < radius * 2.5) {
        k = (k + step + n) % n;
        d += dist(points[k], last);
        last = points[k];
        if (k === i) break;
      }
      return unit(sub(points[k], C));
    };
    const d1 = far(-1);
    const d2 = far(1);
    const half = Math.acos(Math.max(-1, Math.min(1, dot(d1, d2)))) / 2;
    const cut = radius / Math.tan(half);
    const centre = madd(C, unit(add(d1, d2)), radius / Math.sin(half));
    const start = madd(C, d1, cut);
    const end = madd(C, d2, cut);
    // remove what lies within the cut on both legs
    for (const step of [-1, 1]) {
      let k = i;
      let d = 0;
      let last = C;
      for (;;) {
        const k2 = (k + step + n) % n;
        d += dist(points[k2], last);
        if (d >= cut || k2 === i) break;
        drop.add(k2);
        last = points[k2];
        k = k2;
      }
    }
    const pts = [];
    const a0 = unit(sub(start, centre));
    const a1 = unit(sub(end, centre));
    const total = Math.acos(Math.max(-1, Math.min(1, dot(a0, a1))));
    const axis = unit(cross(a0, a1));
    for (let k = 0; k <= arc; k++) {
      const ang = (total * k) / arc;
      // rotate a0 about the axis
      const c = Math.cos(ang);
      const s2 = Math.sin(ang);
      const r = add(mul(a0, c), mul(cross(axis, a0), s2));
      pts.push(madd(centre, r, radius));
    }
    insert.set(i, pts);
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    if (insert.has(i)) out.push(...insert.get(i));
    else if (!drop.has(i)) out.push(points[i]);
  }
  return out;
}

/** Closed polyline resampled at even spacing of about `step`. */
export function resampleLoop(points, step) {
  const n = points.length;
  const acc = [0];
  for (let i = 0; i < n; i++) acc.push(acc[i] + dist(points[i], points[(i + 1) % n]));
  const total = acc[n];
  const m = Math.max(8, Math.round(total / step));
  const out = [];
  let seg = 0;
  for (let k = 0; k < m; k++) {
    const s = (k / m) * total;
    while (acc[seg + 1] < s) seg++;
    const t = (s - acc[seg]) / (acc[seg + 1] - acc[seg] || 1);
    out.push(lerp3(points[seg], points[(seg + 1) % n], t));
  }
  return out;
}
