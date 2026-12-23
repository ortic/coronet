// A kit for building things out of boards, beams, walls and turned parts.
//
// Every part is given a *finish* by name (see buildtex.js): which scanned surface
// it shows, how large that lies on it, how rough and how metallic it is and what
// tint it has. Parts are collected per mesh ("surface" for nearly everything,
// "glass", "water", "leaf" for the few that are drawn differently) and merged
// into one mesh each at the end.
//
// Vertex layout (the same for every mesh):
//   position  3 floats
//   normal    3 floats
//   uv        2 floats, in repeats of the finish's surface
//   aTint     4 bytes: rgb = tint / 2 (so 255 is twice as bright as the scan), a = roughness
//   aSurf     4 bytes: layer of the texture arrays + 1 (0 = plain), metalness, height above
//             the ground in steps of 2 cm, sheltered (0 = in the weather, 255 = kept dry)
import { THREE } from '../three.js';

export const V = (x, y, z) => new THREE.Vector3(x, y, z);

const HEIGHT_STEP = 0.02;

/** Growable vertex and index arrays of one mesh. */
class Store {
  constructor() {
    this.count = 0;
    this.capacity = 0;
    this.indexCount = 0;
    this.index = new Uint32Array(8192);
    this.grow(4096);
  }

  grow(capacity) {
    const move = (Type, size, old) => {
      const a = new Type(capacity * size);
      if (old) a.set(old.subarray(0, this.count * size));
      return a;
    };
    this.pos = move(Float32Array, 3, this.pos);
    this.nor = move(Float32Array, 3, this.nor);
    this.uv = move(Float32Array, 2, this.uv);
    this.tint = move(Uint8Array, 4, this.tint);
    this.surf = move(Uint8Array, 4, this.surf);
    this.capacity = capacity;
  }

  /** Room for n more vertices; returns the number of the first. */
  reserve(n) {
    if (this.count + n > this.capacity) this.grow(Math.max(this.capacity * 2, this.count + n));
    const first = this.count;
    this.count += n;
    return first;
  }

  tri(a, b, c) {
    if (this.indexCount + 3 > this.index.length) {
      const bigger = new Uint32Array(this.index.length * 2);
      bigger.set(this.index);
      this.index = bigger;
    }
    this.index[this.indexCount++] = a;
    this.index[this.indexCount++] = b;
    this.index[this.indexCount++] = c;
  }
}

/** Triangles of a simple polygon given as [x, y] pairs (either winding): ear clipping. */
export function triangulate(pts) {
  const n = pts.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[(i + 1) % n];
    area += ax * by - bx * ay;
  }
  const order = [];
  for (let i = 0; i < n; i++) order.push(area > 0 ? i : n - 1 - i);
  const out = [];
  const cross = (a, b, c) => (pts[b][0] - pts[a][0]) * (pts[c][1] - pts[a][1]) - (pts[b][1] - pts[a][1]) * (pts[c][0] - pts[a][0]);
  const inside = (p, a, b, c) => cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
  let guard = n * n;
  while (order.length > 3 && guard-- > 0) {
    let cut = false;
    for (let i = 0; i < order.length; i++) {
      const a = order[(i + order.length - 1) % order.length];
      const b = order[i];
      const c = order[(i + 1) % order.length];
      if (cross(a, b, c) <= 1e-12) continue;
      let ear = true;
      for (const p of order) {
        if (p !== a && p !== b && p !== c && inside(p, a, b, c)) {
          ear = false;
          break;
        }
      }
      if (!ear) continue;
      out.push(a, b, c);
      order.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) order.splice(0, 1); // degenerate corner: drop it
  }
  if (order.length === 3) out.push(order[0], order[1], order[2]);
  return out;
}

export class Kit {
  /** `finishes`: name -> { mesh, layer, tile, rough, metal, tint } */
  constructor(finishes) {
    this.finishes = finishes;
    this.stores = new Map();
    this.matrix = new THREE.Matrix4();
    this.normalMatrix = new THREE.Matrix3();
    this.stack = [];
    this.ground = null; // height the "above the ground" value is counted from
    this.groundAt = null; // or a function (x, z) -> height of the land in world coordinates, which then counts
    this.shelter = 0; // 0 = out in the weather ... 1 = kept dry (under a roof)
    this.seed = 12345;
    this.solids = null; // the bake tool collects triangles of solid parts here
    this.solidDepth = 0;
  }

  rand() {
    // small generator of its own, so that texture offsets do not disturb the builders' dice
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0;
    return (this.seed >>> 8) / 16777216;
  }

  store(name) {
    let s = this.stores.get(name);
    if (!s) {
      s = new Store();
      this.stores.set(name, s);
    }
    return s;
  }

  finish(name) {
    const f = this.finishes[name];
    if (!f) throw new Error(`No finish called "${name}"`);
    return f;
  }

  get triangles() {
    let n = 0;
    for (const s of this.stores.values()) n += s.indexCount / 3;
    return n;
  }

  /** Everything built inside fn is moved by (x, y, z) and turned by `turn` about the vertical. */
  place(x, y, z, turn, fn) {
    return this.within(new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z), fn, y);
  }

  /** Everything built inside fn is transformed by the matrix m (rotation and translation). */
  within(m, fn, groundY) {
    this.stack.push(this.matrix.clone());
    const outer = this.stack.length === 1;
    const ground = this.ground;
    if (outer && groundY !== undefined) this.ground = groundY;
    this.matrix.multiply(m);
    this.normalMatrix.setFromMatrix4(this.matrix);
    fn();
    this.matrix.copy(this.stack.pop());
    this.normalMatrix.setFromMatrix4(this.matrix);
    if (outer) this.ground = ground;
  }

  /** Lean, tip or roll what fn builds: rotation by the Euler angles about the point (x, y, z). */
  tilted(x, y, z, rx, ry, rz, fn) {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z);
    this.within(m, fn, this.stack.length === 0 ? y : undefined);
  }

  /** Parts built inside fn keep the sky off what lies under them (see tools/farm/bake-occlusion.mjs). */
  solid(fn) {
    this.solidDepth++;
    fn();
    this.solidDepth--;
  }

  /** A polygon only the bake sees: it closes a window or a doorway so that no sky comes in through it. */
  blind(pts) {
    if (!this.solids) return;
    const q = pts.map((p) => p.clone().applyMatrix4(this.matrix));
    for (let i = 1; i < q.length - 1; i++) for (const v of [q[0], q[i], q[i + 1]]) this.solids.push(v.x, v.y, v.z);
  }

  /** Parts built inside fn are sheltered from the weather by `amount` (0..1). */
  sheltered(amount, fn) {
    const before = this.shelter;
    this.shelter = amount;
    fn();
    this.shelter = before;
  }

  // --- the one place where vertices are written --------------------------------------------

  /**
   * Writer for `n` vertices of a finish. Returns { s, first, put(i, p, normal, u, v, shade) }:
   * p and normal are local; shade (optional) darkens the tint of that vertex.
   */
  writer(name, n, opt = {}) {
    const f = this.finish(name);
    const s = this.store(f.mesh || 'surface');
    const first = s.reserve(n);
    const c = opt.colour;
    const t = f.tint || [1, 1, 1];
    const r = t[0] * (c ? c[0] : 1) * 127.5;
    const g = t[1] * (c ? c[1] : 1) * 127.5;
    const b = t[2] * (c ? c[2] : 1) * 127.5;
    const rough = Math.round(255 * Math.min(1, opt.rough ?? f.rough ?? 1));
    const layer = (f.layer ?? -1) + 1;
    const metal = Math.round(255 * (opt.metal ?? f.metal ?? 0));
    const shelter = Math.round(255 * Math.min(1, Math.max(0, opt.shelter ?? this.shelter)));
    const m = this.matrix.elements;
    const nm = this.normalMatrix.elements;
    const kit = this;
    const put = (i, p, normal, u, v, shade = 1) => {
      const k = first + i;
      const x = m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12];
      const y = m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13];
      const z = m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14];
      s.pos[k * 3] = x;
      s.pos[k * 3 + 1] = y;
      s.pos[k * 3 + 2] = z;
      const nx = nm[0] * normal.x + nm[3] * normal.y + nm[6] * normal.z;
      const ny = nm[1] * normal.x + nm[4] * normal.y + nm[7] * normal.z;
      const nz = nm[2] * normal.x + nm[5] * normal.y + nm[8] * normal.z;
      const l = Math.hypot(nx, ny, nz) || 1;
      s.nor[k * 3] = nx / l;
      s.nor[k * 3 + 1] = ny / l;
      s.nor[k * 3 + 2] = nz / l;
      s.uv[k * 2] = u;
      s.uv[k * 2 + 1] = v;
      s.tint[k * 4] = Math.min(255, r * shade);
      s.tint[k * 4 + 1] = Math.min(255, g * shade);
      s.tint[k * 4 + 2] = Math.min(255, b * shade);
      s.tint[k * 4 + 3] = rough;
      const base = kit.groundAt ? kit.groundAt(x, z) : kit.ground !== null ? kit.ground : y;
      s.surf[k * 4] = layer;
      s.surf[k * 4 + 1] = metal;
      s.surf[k * 4 + 2] = Math.max(0, Math.min(255, Math.round((y - base) / HEIGHT_STEP)));
      s.surf[k * 4 + 3] = shelter;
    };
    const tri = (a, b2, c2) => {
      s.tri(first + a, first + b2, first + c2);
      if (kit.solids && (kit.solidDepth > 0 || opt.solid)) {
        for (const i of [a, b2, c2]) kit.solids.push(s.pos[(first + i) * 3], s.pos[(first + i) * 3 + 1], s.pos[(first + i) * 3 + 2]);
      }
    };
    return { s, first, put, tri, f };
  }

  /** Size of one repeat of the finish's surface, [along u, along v] in metres. */
  tileOf(name, opt) {
    const tile = opt.tile ?? this.finish(name).tile ?? 1;
    return Array.isArray(tile) ? tile : [tile, tile];
  }

  // --- flat things -----------------------------------------------------------------------------

  /**
   * A flat polygon; points anticlockwise seen from its front (convex, or any simple
   * outline with opt.concave). Texture coordinates run along the first edge (u) and at
   * right angles to it in the plane (v).
   * opt: { tile, turn (swap u and v), colour, uAxis, origin, u0, v0, rough, metal, shades: per point }
   */
  poly(name, pts, opt = {}) {
    const [tileU, tileV] = this.tileOf(name, opt);
    const a = pts[0];
    const n = V(0, 0, 0);
    const e1 = V(0, 0, 0);
    const e2 = V(0, 0, 0);
    for (let i = 1; i < pts.length - 1; i++) n.add(e1.subVectors(pts[i], a).cross(e2.subVectors(pts[i + 1], a)));
    if (n.lengthSq() < 1e-16) return;
    n.normalize();
    const uAxis = (opt.uAxis ? opt.uAxis.clone() : V(0, 0, 0).subVectors(pts[1], a)).normalize();
    uAxis.addScaledVector(n, -uAxis.dot(n));
    if (uAxis.lengthSq() < 1e-8) uAxis.subVectors(pts[1], a); // the wanted direction stands on end here
    uAxis.normalize();
    const vAxis = V(0, 0, 0).crossVectors(n, uAxis);
    const o = opt.origin || a;
    let u0 = opt.u0 || 0;
    let v0 = opt.v0 || 0;
    if (!opt.origin && opt.u0 === undefined) {
      u0 = this.rand();
      v0 = this.rand();
    }
    const w = this.writer(name, pts.length, opt);
    const d = V(0, 0, 0);
    pts.forEach((q, i) => {
      d.subVectors(q, o);
      const u = d.dot(uAxis) / tileU;
      const v = d.dot(vAxis) / tileV;
      if (opt.turn) w.put(i, q, n, v + u0, u + v0, opt.shades ? opt.shades[i] : 1);
      else w.put(i, q, n, u + u0, v + v0, opt.shades ? opt.shades[i] : 1);
    });
    if (opt.concave) {
      const flat = pts.map((q) => [d.subVectors(q, a).dot(uAxis), d.dot(vAxis)]);
      const t = triangulate(flat);
      for (let i = 0; i < t.length; i += 3) w.tri(t[i], t[i + 1], t[i + 2]);
    } else {
      for (let i = 1; i < pts.length - 1; i++) w.tri(0, i, i + 1);
    }
  }

  /** Like poly(), but turned to face away from the point `inside`, whatever the order of its points. */
  polyOut(name, pts, inside, opt = {}) {
    const n = V(0, 0, 0);
    for (let i = 1; i < pts.length - 1; i++) {
      n.add(V(0, 0, 0).subVectors(pts[i], pts[0]).cross(V(0, 0, 0).subVectors(pts[i + 1], pts[0])));
    }
    const mid = V(0, 0, 0);
    for (const q of pts) mid.add(q);
    mid.multiplyScalar(1 / pts.length);
    if (n.dot(mid.sub(inside)) < 0) pts = pts.slice().reverse();
    this.poly(name, pts, opt);
  }

  /** A quad with texture coordinates given outright: uv = [u0, v0, u1, v1] for a (bottom left) to c (top right). */
  card(name, a, b, c, d, uv, opt = {}) {
    const n = V(0, 0, 0).subVectors(b, a).cross(V(0, 0, 0).subVectors(d, a)).normalize();
    const w = this.writer(name, 4, opt);
    const s = opt.shades || [1, 1, 1, 1];
    w.put(0, a, opt.normal || n, uv[0], uv[1], s[0]);
    w.put(1, b, opt.normal || n, uv[2], uv[1], s[1]);
    w.put(2, c, opt.normal || n, uv[2], uv[3], s[2]);
    w.put(3, d, opt.normal || n, uv[0], uv[3], s[3]);
    w.tri(0, 1, 2);
    w.tri(0, 2, 3);
  }

  /** A polygon seen from both sides (two faces back to back). */
  poly2(name, pts, opt = {}) {
    const o = opt.origin ? opt : { ...opt, origin: pts[0] };
    this.poly(name, pts, o);
    this.poly(name, pts.slice().reverse(), { ...o, uAxis: opt.uAxis || V(0, 0, 0).subVectors(pts[1], pts[0]) });
  }

  /**
   * An axis-aligned box from (x0, y0, z0) to (x1, y1, z1). Side faces are mapped with u
   * horizontal and v up, so boards run level unless `turn` is set.
   * opt: { tile, turn, colour, skip: 'faces to leave out, e.g. "-y+y"' }
   */
  box(name, x0, y0, z0, x1, y1, z1, opt = {}) {
    const skip = opt.skip || '';
    const o = { ...opt, origin: V(0, 0, 0), u0: opt.u0 ?? this.rand(), v0: opt.v0 ?? this.rand() };
    if (!skip.includes('-z')) this.poly(name, [V(x1, y0, z0), V(x0, y0, z0), V(x0, y1, z0), V(x1, y1, z0)], o);
    if (!skip.includes('+z')) this.poly(name, [V(x0, y0, z1), V(x1, y0, z1), V(x1, y1, z1), V(x0, y1, z1)], o);
    if (!skip.includes('-x')) this.poly(name, [V(x0, y0, z0), V(x0, y0, z1), V(x0, y1, z1), V(x0, y1, z0)], o);
    if (!skip.includes('+x')) this.poly(name, [V(x1, y0, z1), V(x1, y0, z0), V(x1, y1, z0), V(x1, y1, z1)], o);
    if (!skip.includes('+y')) this.poly(name, [V(x0, y1, z1), V(x1, y1, z1), V(x1, y1, z0), V(x0, y1, z0)], o);
    if (!skip.includes('-y')) this.poly(name, [V(x0, y0, z0), V(x1, y0, z0), V(x1, y0, z1), V(x0, y0, z1)], o);
  }

  /**
   * A beam of cross-section w x h from a to b (any direction). The grain runs along it.
   * opt.open leaves the ends off (cap0, cap1: each end by itself); opt.up fixes which way its
   * `h` side points; opt.skip leaves sides off: r(ight), l(eft), t(op), b(ottom).
   */
  beam(name, a, b, w, h, opt = {}) {
    const d = V(0, 0, 0).subVectors(b, a);
    const len = d.length();
    if (len < 1e-6) return;
    d.normalize();
    const ref = opt.up ? opt.up : Math.abs(d.y) > 0.95 ? V(1, 0, 0) : V(0, 1, 0);
    const side = V(0, 0, 0).crossVectors(ref, d).normalize().multiplyScalar(w / 2);
    const upv = V(0, 0, 0).crossVectors(d, side).normalize().multiplyScalar(h / 2);
    const c = (s, u, t) => a.clone().addScaledVector(d, t * len).addScaledVector(side, s).addScaledVector(upv, u);
    // the grain runs along the beam, whichever way it lies in the finish's picture
    const turn = this.finish(name).grainV ? !opt.turn : !!opt.turn;
    const o = { ...opt, turn, uAxis: d, origin: a, u0: opt.u0 ?? this.rand(), v0: opt.v0 ?? this.rand() };
    const skip = opt.skip || '';
    if (!skip.includes('r')) this.poly(name, [c(1, -1, 0), c(1, -1, 1), c(1, 1, 1), c(1, 1, 0)], o);
    if (!skip.includes('l')) this.poly(name, [c(-1, -1, 1), c(-1, -1, 0), c(-1, 1, 0), c(-1, 1, 1)], o);
    if (!skip.includes('t')) this.poly(name, [c(-1, 1, 0), c(1, 1, 0), c(1, 1, 1), c(-1, 1, 1)], o);
    if (!skip.includes('b')) this.poly(name, [c(1, -1, 0), c(-1, -1, 0), c(-1, -1, 1), c(1, -1, 1)], o);
    const e = { ...opt, origin: a, u0: o.u0, v0: o.v0, tile: opt.endTile ?? opt.tile, colour: opt.endColour || opt.colour };
    if (opt.cap0 ?? !opt.open) this.poly(opt.endFinish || name, [c(-1, -1, 0), c(1, -1, 0), c(1, 1, 0), c(-1, 1, 0)], e);
    if (opt.cap1 ?? !opt.open) this.poly(opt.endFinish || name, [c(1, -1, 1), c(-1, -1, 1), c(-1, 1, 1), c(1, 1, 1)], e);
  }

  /**
   * A flat outline with thickness: `pts` are [x, y] pairs in the plane spanned by `right`
   * and `up` at `o`; the front faces along right x up... the back lies `depth` behind it.
   * opt.rim: false leaves the edge off (thin sawn boards seen from afar).
   */
  shape(name, o, right, up, pts, depth, opt = {}) {
    const n = V(0, 0, 0).crossVectors(right, up).normalize();
    const at = (p, back) => o.clone().addScaledVector(right, p[0]).addScaledVector(up, p[1]).addScaledVector(n, back ? -depth : 0);
    const front = pts.map((p) => at(p, false));
    const back = pts.map((p) => at(p, true));
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % pts.length];
      area += p[0] * q[1] - q[0] * p[1];
    }
    const ccw = area > 0;
    const base = { ...opt, origin: o, uAxis: right, concave: true, u0: opt.u0 ?? this.rand(), v0: opt.v0 ?? this.rand() };
    this.poly(name, ccw ? front : front.slice().reverse(), base);
    if (opt.back !== false) this.poly(name, ccw ? back.slice().reverse() : back, base);
    if (opt.rim !== false) {
      for (let i = 0; i < pts.length; i++) {
        const j = (i + 1) % pts.length;
        const quad = ccw ? [front[j], front[i], back[i], back[j]] : [front[i], front[j], back[j], back[i]];
        this.poly(opt.rimFinish || name, quad, { ...opt, u0: base.u0, v0: base.v0 });
      }
    }
  }

  /**
   * A wall with openings. The wall lies in the plane through `o` spanned by `right` and
   * `up` and faces along right x up... `outline` is a convex polygon of [x, y]; `openings`
   * are [x0, y0, x1, y1] rectangles inside it. Each opening gets reveals `depth` deep
   * (finish opt.reveal, or the wall's). Returns nothing; windows are set in separately.
   */
  wall(name, o, right, up, outline, openings = [], depth = 0.12, opt = {}) {
    const n = V(0, 0, 0).crossVectors(right, up).normalize();
    const at = (x, y, d = 0) => o.clone().addScaledVector(right, x).addScaledVector(up, y).addScaledVector(n, -d);
    const ys = new Set();
    for (const p of outline) ys.add(p[1]);
    for (const r of openings) {
      ys.add(r[1]);
      ys.add(r[3]);
    }
    const levels = [...ys].sort((a, b) => a - b);
    // where the outline's left and right sides are at a height
    const span = (y) => {
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < outline.length; i++) {
        const [ax, ay] = outline[i];
        const [bx, by] = outline[(i + 1) % outline.length];
        if (Math.abs(ay - by) < 1e-9) {
          if (Math.abs(ay - y) < 1e-9) {
            lo = Math.min(lo, ax, bx);
            hi = Math.max(hi, ax, bx);
          }
          continue;
        }
        const t = (y - ay) / (by - ay);
        if (t < -1e-9 || t > 1 + 1e-9) continue;
        const x = ax + (bx - ax) * t;
        lo = Math.min(lo, x);
        hi = Math.max(hi, x);
      }
      return [lo, hi];
    };
    const base = { ...opt, origin: o, uAxis: right, u0: opt.u0 ?? this.rand(), v0: opt.v0 ?? this.rand() };
    for (let k = 0; k < levels.length - 1; k++) {
      const ya = levels[k];
      const yb = levels[k + 1];
      if (yb - ya < 1e-6) continue;
      const eps = (yb - ya) * 1e-4;
      const [la, ra] = span(ya + eps);
      const [lb, rb] = span(yb - eps);
      if (!(ra > la) && !(rb > lb)) continue;
      const cuts = openings.filter((r) => r[1] <= ya + 1e-6 && r[3] >= yb - 1e-6).sort((p, q) => p[0] - q[0]);
      let xa = la;
      let xb = lb;
      for (const r of [...cuts, null]) {
        const ea = r ? r[0] : ra;
        const eb = r ? r[0] : rb;
        if (ea - xa > 1e-6 || eb - xb > 1e-6) this.poly(name, [at(xa, ya), at(ea, ya), at(eb, yb), at(xb, yb)], base);
        if (r) xa = xb = r[2];
      }
    }
    const reveal = opt.reveal || name;
    const ro = { ...opt, colour: opt.revealColour || opt.colour, u0: base.u0, v0: base.v0 };
    for (const [x0, y0, x1, y1] of openings) {
      if (depth <= 0) continue;
      this.poly(reveal, [at(x0, y0), at(x0, y0, depth), at(x0, y1, depth), at(x0, y1)], ro);
      this.poly(reveal, [at(x1, y1), at(x1, y1, depth), at(x1, y0, depth), at(x1, y0)], ro);
      this.poly(reveal, [at(x1, y0), at(x1, y0, depth), at(x0, y0, depth), at(x0, y0)], ro);
      this.poly(reveal, [at(x0, y1), at(x0, y1, depth), at(x1, y1, depth), at(x1, y1)], ro);
    }
  }

  // --- round things ----------------------------------------------------------------------------

  /** An upright cylinder (or cone frustum) with smooth sides. */
  cylinder(name, x, y0, z, r0, y1, r1, sides = 12, opt = {}) {
    this.lathe(name, x, 0, z, [[r0, y0], [r1, y1]], sides, { ...opt, capTop: opt.cap !== false, capBottom: opt.capBottom === true });
  }

  /**
   * A turned shape: the profile [[radius, height], ...] from the bottom up, spun about the
   * vertical through (x, y, z). Corners of the profile stay sharp where its direction
   * changes by more than opt.crease (radians, default 0.7).
   */
  lathe(name, x, y, z, profile, sides = 12, opt = {}) {
    const [tileU, tileV] = this.tileOf(name, opt);
    const crease = opt.crease ?? 0.7;
    // rings: every profile point, doubled where it is a sharp corner
    const dirs = [];
    for (let i = 0; i < profile.length - 1; i++) {
      const dr = profile[i + 1][0] - profile[i][0];
      const dy = profile[i + 1][1] - profile[i][1];
      const l = Math.hypot(dr, dy) || 1;
      dirs.push([dr / l, dy / l]);
    }
    const rings = [];
    let along = 0;
    for (let i = 0; i < profile.length; i++) {
      if (i > 0) along += Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]);
      const before = dirs[i - 1];
      const after = dirs[i];
      const normalOf = (d) => [d[1], -d[0]];
      if (before && after) {
        const turn = Math.acos(Math.max(-1, Math.min(1, before[0] * after[0] + before[1] * after[1])));
        if (turn > crease) {
          rings.push({ p: profile[i], n: normalOf(before), along, last: true });
          rings.push({ p: profile[i], n: normalOf(after), along });
        } else {
          const nx = before[1] + after[1];
          const ny = -before[0] - after[0];
          const l = Math.hypot(nx, ny) || 1;
          rings.push({ p: profile[i], n: [nx / l, ny / l], along });
        }
      } else rings.push({ p: profile[i], n: normalOf(before || after), along, last: !after });
    }
    const rMax = Math.max(...profile.map((p) => p[0]));
    const w = this.writer(name, rings.length * (sides + 1), opt);
    const u0 = opt.u0 ?? this.rand();
    const v0 = opt.v0 ?? this.rand();
    // the grain runs along the axis unless opt.turn says round it
    const swap = opt.turn ?? !this.finish(name).grainV;
    const p = V(0, 0, 0);
    const nn = V(0, 0, 0);
    rings.forEach((ring, j) => {
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        p.set(x + c * ring.p[0], y + ring.p[1], z + s * ring.p[0]);
        nn.set(c * ring.n[0], ring.n[1], s * ring.n[0]);
        const round = (k / sides) * Math.PI * 2 * rMax;
        if (swap) w.put(j * (sides + 1) + k, p, nn, ring.along / tileU + u0, round / tileV + v0);
        else w.put(j * (sides + 1) + k, p, nn, round / tileU + u0, ring.along / tileV + v0);
      }
    });
    for (let j = 0; j < rings.length - 1; j++) {
      if (rings[j].last) continue;
      for (let k = 0; k < sides; k++) {
        const a = j * (sides + 1) + k;
        const b = a + sides + 1;
        w.tri(a, b, a + 1);
        w.tri(a + 1, b, b + 1);
      }
    }
    const cap = (ring, upward) => {
      if (ring[0] < 1e-5) return;
      const pts = [];
      for (let k = 0; k < sides; k++) {
        const a = ((upward ? -k : k) / sides) * Math.PI * 2;
        pts.push(V(x + Math.cos(a) * ring[0], y + ring[1], z + Math.sin(a) * ring[0]));
      }
      this.poly(opt.capFinish || name, pts, { ...opt, origin: V(x, y + ring[1], z), uAxis: V(1, 0, 0), tile: opt.capTile ?? opt.tile, colour: opt.capColour || opt.colour });
    };
    if (opt.capTop !== false) cap(profile[profile.length - 1], true);
    if (opt.capBottom) cap(profile[0], false);
  }

  /** A cylinder lying along the line a to b, with end caps. */
  log(name, a, b, r, sides = 12, opt = {}) {
    const d = V(0, 0, 0).subVectors(b, a);
    const len = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize());
    const m = new THREE.Matrix4().makeRotationFromQuaternion(q).setPosition(a);
    this.within(m, () => {
      this.lathe(name, 0, 0, 0, [[opt.r0 ?? r, 0], [r, len]], sides, { ...opt, capTop: opt.cap !== false, capBottom: opt.cap !== false });
    });
  }

  /**
   * A round bar bent along a line of points (wire, pipe, handle, hoop).
   * opt.closed joins the last point to the first.
   */
  tube(name, pts, r, sides = 6, opt = {}) {
    const [tileU, tileV] = this.tileOf(name, opt);
    const n = pts.length;
    if (n < 2) return;
    const closed = !!opt.closed;
    const tangents = [];
    for (let i = 0; i < n; i++) {
      const a = pts[closed ? (i + n - 1) % n : Math.max(i - 1, 0)];
      const b = pts[closed ? (i + 1) % n : Math.min(i + 1, n - 1)];
      tangents.push(V(0, 0, 0).subVectors(b, a).normalize());
    }
    // a frame carried along the line without twisting
    let side = V(0, 0, 0).crossVectors(tangents[0], Math.abs(tangents[0].y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0)).normalize();
    const rings = closed ? n + 1 : n;
    const w = this.writer(name, rings * (sides + 1), opt);
    const p = V(0, 0, 0);
    const nn = V(0, 0, 0);
    let along = 0;
    const u0 = opt.u0 ?? this.rand();
    for (let j = 0; j < rings; j++) {
      const i = j % n;
      if (j > 0) along += pts[i].distanceTo(pts[(j - 1) % n]);
      const t = tangents[i];
      side.addScaledVector(t, -side.dot(t)).normalize();
      const up = V(0, 0, 0).crossVectors(t, side);
      const radius = typeof r === 'function' ? r(i) : r;
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2;
        nn.set(0, 0, 0).addScaledVector(side, Math.cos(a)).addScaledVector(up, Math.sin(a));
        p.copy(pts[i]).addScaledVector(nn, radius);
        w.put(j * (sides + 1) + k, p, nn, along / tileU + u0, (k / sides) * Math.PI * 2 * radius / tileV);
      }
    }
    for (let j = 0; j < rings - 1; j++) {
      for (let k = 0; k < sides; k++) {
        const a = j * (sides + 1) + k;
        const b = a + sides + 1;
        w.tri(a, a + 1, b);
        w.tri(a + 1, b + 1, b);
      }
    }
  }

  /**
   * A curved sheet through a grid of points, rows[j][i], with smooth normals.
   * Its front is the side from which rows run upwards and points to the right... that is,
   * the normal is (next in row) x (next row). opt.uv(i, j, p) -> [u, v] in metres.
   */
  sheet(name, rows, opt = {}) {
    const [tileU, tileV] = this.tileOf(name, opt);
    const nj = rows.length;
    const ni = rows[0].length;
    const w = this.writer(name, ni * nj, opt);
    const a = V(0, 0, 0);
    const b = V(0, 0, 0);
    const nn = V(0, 0, 0);
    const u0 = opt.u0 ?? this.rand();
    const v0 = opt.v0 ?? this.rand();
    for (let j = 0; j < nj; j++) {
      for (let i = 0; i < ni; i++) {
        a.subVectors(rows[j][Math.min(i + 1, ni - 1)], rows[j][Math.max(i - 1, 0)]);
        b.subVectors(rows[Math.min(j + 1, nj - 1)][i], rows[Math.max(j - 1, 0)][i]);
        nn.crossVectors(a, b);
        if (nn.lengthSq() < 1e-12 && opt.normal) nn.copy(opt.normal); // rows that shrink to a point
        nn.normalize();
        const p = rows[j][i];
        let uv;
        if (opt.uv) uv = opt.uv(i, j, p);
        else uv = [rows[0][0].distanceTo(rows[0][i]), rows[0][i].distanceTo(p)];
        const shade = opt.shade ? opt.shade(i, j, p) : 1;
        if (opt.turn) w.put(j * ni + i, p, nn, uv[1] / tileU + u0, uv[0] / tileV + v0, shade);
        else w.put(j * ni + i, p, nn, uv[0] / tileU + u0, uv[1] / tileV + v0, shade);
      }
    }
    for (let j = 0; j < nj - 1; j++) {
      for (let i = 0; i < ni - 1; i++) {
        const k = j * ni + i;
        w.tri(k, k + 1, k + ni);
        w.tri(k + 1, k + ni + 1, k + ni);
      }
    }
  }

  /** A rough ball, e.g. a clipped shrub or a cabbage. Darker underneath. */
  blob(name, x, y, z, r, colour, squash = 1) {
    const t = (1 + Math.sqrt(5)) / 2;
    const verts = [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t],
      [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
    ];
    const w = this.writer(name, 12, { colour });
    const p = V(0, 0, 0);
    const n = V(0, 0, 0);
    verts.forEach((v, i) => {
      n.set(v[0], v[1], v[2]).normalize();
      p.set(x + n.x * r, y + n.y * r * squash, z + n.z * r);
      w.put(i, p, n, 0, 0, 0.5 + 0.5 * (n.y * 0.5 + 0.5));
    });
    const faces = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
    for (let i = 0; i < faces.length; i += 3) w.tri(faces[i], faces[i + 1], faces[i + 2]);
  }

  /**
   * Triangles made elsewhere (a converted model): positions, normals and uvs as flat
   * arrays, indices optional. They are moved by the current transform.
   */
  mesh(name, positions, normals, uvs, indices, opt = {}) {
    const count = positions.length / 3;
    const w = this.writer(name, count, opt);
    const p = V(0, 0, 0);
    const n = V(0, 0, 0);
    for (let i = 0; i < count; i++) {
      p.set(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
      n.set(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]);
      w.put(i, p, n, uvs ? uvs[i * 2] : 0, uvs ? uvs[i * 2 + 1] : 0);
    }
    if (indices) for (let i = 0; i < indices.length; i += 3) w.tri(indices[i], indices[i + 1], indices[i + 2]);
    else for (let i = 0; i < count; i += 3) w.tri(i, i + 1, i + 2);
  }

  /** Turn the collected parts into meshes. `materials` maps mesh names to materials. */
  build(materials) {
    const group = new THREE.Group();
    for (const [name, s] of this.stores) {
      if (!s.indexCount) continue;
      const material = materials[name];
      if (!material) throw new Error(`No material for mesh "${name}"`);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(s.pos.slice(0, s.count * 3), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(s.nor.slice(0, s.count * 3), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(s.uv.slice(0, s.count * 2), 2));
      g.setAttribute('aTint', new THREE.BufferAttribute(s.tint.slice(0, s.count * 4), 4, true));
      g.setAttribute('aSurf', new THREE.BufferAttribute(s.surf.slice(0, s.count * 4), 4, false));
      g.setIndex(new THREE.BufferAttribute(s.index.slice(0, s.indexCount), 1));
      g.computeBoundingSphere();
      g.computeBoundingBox();
      const mesh = new THREE.Mesh(g, material);
      mesh.name = name;
      mesh.castShadow = material.userData.castShadow !== false;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }
    return group;
  }
}
