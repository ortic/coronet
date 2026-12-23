// The man at the wheel. Seen through the glass from a few metres he has to read as a person at
// once: a head with a face and hair, a neck in an open collar, shoulders, sleeves buttoned at the
// wrist and hands that hold the rim. Head and hair are cut out of a few blended solids; the
// rest is tubes and rings.
import { THREE, V3, place, faceOutward } from '../lib/geo.mjs';
import { smin, smax, sstep, clamp, mix, spline } from '../lib/sdf.mjs';
import { Soup, soupFrom, gridSoup, sub, cross, dot } from '../lib/surf.mjs';

// ---- solids ----------------------------------------------------------------------------------
const ell = (x, y, z, cx, cy, cz, rx, ry, rz) => {
  const px = (x - cx) / rx;
  const py = (y - cy) / ry;
  const pz = (z - cz) / rz;
  const k0 = Math.hypot(px, py, pz);
  const k1 = Math.hypot(px / rx, py / ry, pz / rz);
  return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry, rz);
};
const ball = (x, y, z, cx, cy, cz, r) => Math.hypot(x - cx, y - cy, z - cz) - r;
const rod = (x, y, z, a, b, ra, rb) => {
  const px = x - a[0];
  const py = y - a[1];
  const pz = z - a[2];
  const bx = b[0] - a[0];
  const by = b[1] - a[1];
  const bz = b[2] - a[2];
  const h = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz), 0, 1);
  return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - mix(ra, rb, h);
};

/**
 * The head, in its own axes: x to the man's left, y up, z the way he faces; the origin lies
 * between the ears. About 23 cm from crown to chin, 15 cm across, 19.5 cm front to back.
 */
function skull(x, y, z) {
  let d = ell(x, y, z, 0, 0.03, -0.012, 0.0735, 0.088, 0.097);
  // the back of the neck runs up into the skull
  d = smin(d, ell(x, y, z, 0, -0.045, -0.04, 0.05, 0.06, 0.05), 0.03);
  return d;
}
function headSolid(x, y, z) {
  const ax = Math.abs(x);
  let d = skull(x, y, z);
  d = smin(d, ell(x, y, z, 0, -0.03, 0.02, 0.0615, 0.08, 0.068), 0.035); // face
  d = smin(d, ell(x, y, z, 0, -0.08, 0.034, 0.043, 0.034, 0.05), 0.03); // jaw and chin
  d = smin(d, ell(ax, y, z, 0.044, -0.065, -0.004, 0.014, 0.03, 0.03), 0.03); // angle of the jaw
  d = smin(d, ell(ax, y, z, 0.044, -0.02, 0.05, 0.022, 0.022, 0.024), 0.03); // cheekbones
  d = smin(d, ell(ax, y, z, 0.035, -0.05, 0.043, 0.018, 0.03, 0.022), 0.03); // cheeks
  // the brow is a low swell over the eyes, not a ledge; the eyes lie back under it, level with the cheekbones
  d = smin(d, ell(ax, y, z, 0.026, 0.021, 0.075, 0.026, 0.009, 0.0125), 0.016); // brow
  d = smax(d, -ball(ax, y, z, 0.031, 0.003, 0.094, 0.0165), 0.012); // eye sockets
  d = smin(d, ball(ax, y, z, 0.031, 0.003, 0.0665, 0.0125), 0.004); // the eyes under their lids
  d = smin(d, rod(x, y, z, [0, 0.008, 0.081], [0, -0.037, 0.1045], 0.0072, 0.0088), 0.012); // nose
  d = smin(d, ball(ax, y, z, 0.0118, -0.0425, 0.0935, 0.0068), 0.008); // its wings
  // the mouth stands on a swell of its own between nose and chin, and the chin comes as far forward as the lips
  d = smin(d, ell(x, y, z, 0, -0.07, 0.066, 0.03, 0.026, 0.025), 0.02);
  d = smin(d, ell(x, y, z, 0, -0.0715, 0.0835, 0.022, 0.0072, 0.0105), 0.008); // lips
  d = smin(d, ball(x, y, z, 0, -0.1, 0.0715, 0.019), 0.018); // chin
  return d;
}

function gradient(f, p, e = 0.0012) {
  const g = [f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]), f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]), f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e)];
  const l = Math.hypot(g[0], g[1], g[2]) || 1;
  return [g[0] / l, g[1] / l, g[2] / l];
}

/** Where the ray from `o` along the unit vector `u` leaves the solid. */
function surfaceAlong(f, o, u) {
  let lo = 0.02;
  let hi = 0.2;
  for (let i = 0; i < 26; i++) {
    const m = (lo + hi) / 2;
    if (f(o[0] + u[0] * m, o[1] + u[1] * m, o[2] + u[2] * m) < 0) lo = m;
    else hi = m;
  }
  const r = (lo + hi) / 2;
  return [o[0] + u[0] * r, o[1] + u[1] * r, o[2] + u[2] * r];
}

/** How open to the light a point of the solid's surface is (1 = fully). */
function openness(f, p, n) {
  let occ = 0;
  let wsum = 0;
  for (const [d, w] of [
    [0.004, 1],
    [0.009, 0.9],
    [0.018, 0.7],
    [0.03, 0.5],
  ]) {
    const v = f(p[0] + n[0] * d, p[1] + n[1] * d, p[2] + n[2] * d);
    occ += w * clamp(1 - v / d, 0, 1);
    wsum += w;
  }
  return clamp(1 - 1.15 * (occ / wsum), 0.12, 1);
}

// Directions over the head: rows from the crown down, columns round from the face. Both are
// drawn closer together where the face is.
const N_LAT = 64;
const N_LONG = 88;
const latAt = (i) => {
  const s = i / N_LAT;
  return Math.PI * s + 0.14 * Math.sin(2 * Math.PI * s);
};
const longAt = (j) => {
  const t = j / N_LONG;
  return 2 * Math.PI * t - 0.32 * Math.sin(2 * Math.PI * t);
};
const dirAt = (i, j) => {
  const th = latAt(i);
  const ph = longAt(j);
  return [Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph)];
};
const HEAD_ORIGIN = [0, -0.005, 0];

const bump = (v, c, w) => Math.exp(-(((v - c) / w) ** 2));

/**
 * Where on the face a point of the head lies: its place across and up the face, in metres, for the
 * skin's shader to draw brows, eyes and lips by (see SKIN in src/car/materials.js). Points behind
 * the face are sent far off to their own side, so that nothing is drawn on them.
 */
function facePaint(p) {
  const [x, y, z] = p;
  if (z < 0.02) return [x + (x < 0 ? -10 : 10), y];
  return [x, y];
}
/** The same for skin that is no face. */
const NO_FACE = [20, 20];

// Where the hair ends, as a height on the head for each angle round from the face (degrees).
const hairline = spline([
  [0, 0.064],
  [20, 0.066],
  [38, 0.068],
  [52, 0.059],
  [63, 0.038],
  [71, 0.0],
  [78, -0.03],
  [85, -0.02],
  [92, 0.02],
  [106, 0.026],
  [120, -0.03],
  [135, -0.06],
  [160, -0.072],
  [180, -0.074],
]);

/** How far above the hairline a point of the skull lies (negative: bare skin). */
function hairOver(p) {
  const turn = (Math.atan2(p[0], p[2]) * 180) / Math.PI;
  // (no hairline is ruled: it wanders a few millimetres, and not the same on both sides)
  const wander = 0.0022 * Math.sin(turn * 0.11 + 0.6) + 0.0015 * Math.sin(turn * 0.29 + 2.1);
  return p[1] - hairline(Math.abs(turn)) - wander;
}
/** Thickness of the hair over a point of the skull that lies `over` above the hairline. */
function hairDepth(p, over) {
  const [x, y, z] = p;
  if (over <= 0) return 0.0006;
  // short at the sides and the nape, longer on top, and brushed up from the forehead
  const top = sstep(0.04, 0.1, y);
  const front = sstep(-0.01, 0.075, z) * top;
  const edge = sstep(0, mix(0.02, 0.006, front), over);
  // (and it stands up off the forehead before it is swept back)
  const quiff = sstep(0.03, 0.08, z) * sstep(0.045, 0.075, y);
  let t = 0.0045 + 0.0115 * top + 0.0115 * front + 0.011 * quiff;
  // brushed back and a little to his right: shallow furrows that follow the comb
  const comb = Math.sin(x * 300 + 0.9 * Math.sin(z * 48) + 14 * z) * 0.5 + 0.5;
  t *= 1 - 0.2 * top * comb;
  return Math.max(0.0006, t * edge);
}

/** Head and hair in the head's own axes. */
function buildHead() {
  const skin = new Soup(['ao'], true);
  const rows = [];
  for (let i = 0; i <= N_LAT; i++) {
    const row = [];
    for (let j = 0; j < N_LONG; j++) {
      const p = surfaceAlong(headSolid, HEAD_ORIGIN, dirAt(i, j));
      const n = gradient(headSolid, p);
      const paint = facePaint(p);
      row.push(skin.vert(p, n, { ao: openness(headSolid, p, n) }, paint));
    }
    rows.push(row);
  }
  for (let i = 0; i < N_LAT; i++) {
    for (let j = 0; j < N_LONG; j++) {
      const j2 = (j + 1) % N_LONG;
      skin.quad(rows[i][j], rows[i + 1][j], rows[i + 1][j2], rows[i][j2]);
    }
  }
  orient(skin, HEAD_ORIGIN);

  // ears
  for (const s of [1, -1]) {
    const g = new THREE.SphereGeometry(1, 12, 10);
    g.scale(0.0065, 0.0275, 0.0145);
    g.rotateZ(s * -0.14);
    g.rotateY(s * 0.34);
    g.rotateX(-0.2);
    g.translate(s * 0.0757, -0.012, -0.014);
    g.deleteAttribute('uv');
    skin.append(bare(g, 0.72));
  }

  // hair: the skull's own surface pushed out wherever there is hair, and cut off along the hairline
  const grid = [];
  for (let i = 0; i <= N_LAT; i++) {
    const row = [];
    for (let j = 0; j < N_LONG; j++) {
      const p = surfaceAlong(skull, HEAD_ORIGIN, dirAt(i, j));
      const n = gradient(skull, p);
      const over = hairOver(p);
      const t = hairDepth(p, over);
      row.push({ p: [p[0] + n[0] * t, p[1] + n[1] * t, p[2] + n[2] * t], n, over, ao: clamp(0.35 + 55 * t, 0.35, 1), id: -1 });
    }
    grid.push(row);
  }
  const hair = new Soup(['ao']);
  const emit = (v) => {
    if (v.id < 0) v.id = hair.vert(v.p, v.n, { ao: v.ao });
    return v.id;
  };
  const cut = (a, b) => {
    const s = a.over / (a.over - b.over);
    const l = (u, v) => u + (v - u) * s;
    return { p: [l(a.p[0], b.p[0]), l(a.p[1], b.p[1]), l(a.p[2], b.p[2])], n: [l(a.n[0], b.n[0]), l(a.n[1], b.n[1]), l(a.n[2], b.n[2])], over: 0, ao: l(a.ao, b.ao), id: -1 };
  };
  const clipped = (tri) => {
    const poly = [];
    for (let k = 0; k < 3; k++) {
      const a = tri[k];
      const b = tri[(k + 1) % 3];
      if (a.over > 0) poly.push(a);
      if (a.over > 0 !== b.over > 0) poly.push(cut(a, b));
    }
    const ids = poly.map(emit);
    for (let k = 1; k + 1 < ids.length; k++) hair.tri(ids[0], ids[k], ids[k + 1]);
  };
  for (let i = 0; i < N_LAT; i++) {
    for (let j = 0; j < N_LONG; j++) {
      const j2 = (j + 1) % N_LONG;
      clipped([grid[i][j], grid[i + 1][j], grid[i][j2]]);
      clipped([grid[i + 1][j], grid[i + 1][j2], grid[i][j2]]);
    }
  }
  orient(hair, HEAD_ORIGIN);
  return { skin, hair };
}

/** Make a soup that encloses `centre` face outwards (its normals with it). */
function orient(soup, centre) {
  let score = 0;
  for (let t = 0; t < soup.idx.length; t += 3 * 7) {
    const a = soup.pos.slice(soup.idx[t] * 3, soup.idx[t] * 3 + 3);
    const b = soup.pos.slice(soup.idx[t + 1] * 3, soup.idx[t + 1] * 3 + 3);
    const c = soup.pos.slice(soup.idx[t + 2] * 3, soup.idx[t + 2] * 3 + 3);
    score += dot(cross(sub(b, a), sub(c, a)), sub(a, centre));
  }
  if (score < 0) {
    for (let i = 0; i < soup.idx.length; i += 3) {
      const t = soup.idx[i + 1];
      soup.idx[i + 1] = soup.idx[i + 2];
      soup.idx[i + 2] = t;
    }
  }
  // normals must agree with the winding
  let agree = 0;
  for (let t = 0; t < soup.idx.length; t += 3 * 7) {
    const i0 = soup.idx[t];
    const a = soup.pos.slice(i0 * 3, i0 * 3 + 3);
    agree += dot(soup.nrm.slice(i0 * 3, i0 * 3 + 3), sub(a, centre));
  }
  if (agree < 0) for (let i = 0; i < soup.nrm.length; i++) soup.nrm[i] = -soup.nrm[i];
  return soup;
}

/** Move a soup from the head's axes into the car: turned (yaw about y, then pitch about x) and set down at `at`. */
function carry(soup, at, yaw, pitch, roll = 0) {
  const m = new THREE.Matrix4().compose(V3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')), V3(1, 1, 1));
  const v = new THREE.Vector3();
  for (let i = 0; i < soup.pos.length; i += 3) {
    v.set(soup.pos[i], soup.pos[i + 1], soup.pos[i + 2]).applyMatrix4(m);
    soup.pos[i] = v.x;
    soup.pos[i + 1] = v.y;
    soup.pos[i + 2] = v.z;
    v.set(soup.nrm[i], soup.nrm[i + 1], soup.nrm[i + 2]).transformDirection(m);
    soup.nrm[i] = v.x;
    soup.nrm[i + 1] = v.y;
    soup.nrm[i + 2] = v.z;
  }
  return soup;
}

// ---- limbs -----------------------------------------------------------------------------------

/** A tapered tube from a (radius ra) to b (radius rb) with rounded ends. */
function capsule(a, ra, b, rb, seg = 12) {
  const A = V3(...a);
  const B = V3(...b);
  const len = A.distanceTo(B);
  const pts = [];
  const n = 4;
  for (let i = 0; i <= n; i++) {
    const t = ((i / n) * Math.PI) / 2;
    pts.push(new THREE.Vector2(Math.max(1e-4, ra * Math.sin(t)), -ra * Math.cos(t)));
  }
  for (let i = 0; i <= n; i++) {
    const t = ((i / n) * Math.PI) / 2;
    pts.push(new THREE.Vector2(Math.max(1e-4, rb * Math.cos(t)), len + rb * Math.sin(t)));
  }
  const g = new THREE.LatheGeometry(pts, seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), B.clone().sub(A).normalize()));
  g.translate(A.x, A.y, A.z);
  const mid = A.clone().add(B).multiplyScalar(0.5);
  g.deleteAttribute('uv');
  return faceOutward(g, (q) => q.clone().sub(mid));
}

function ellipsoid(c, r, { seg = 14, rings = 10, rot = [0, 0, 0] } = {}) {
  const g = new THREE.SphereGeometry(1, seg, rings);
  const p = g.attributes.position;
  const nrm = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    p.setXYZ(i, x * r[0], y * r[1], z * r[2]);
    const l = Math.hypot(x / r[0], y / r[1], z / r[2]) || 1;
    nrm.setXYZ(i, x / r[0] / l, y / r[1] / l, z / r[2] / l);
  }
  g.deleteAttribute('uv');
  return place(g, { pos: c, rot });
}

const part = (g, ao = 1) => soupFrom(g, ['ao'], { ao });
/** Skin that is no face. */
const bare = (g, ao = 1) => {
  const s = soupFrom(g, ['ao'], { ao });
  s.uv = [];
  for (let i = 0; i < s.count; i++) s.uv.push(NO_FACE[0], NO_FACE[1]);
  return s;
};

/**
 * @param X     where he sits across the car
 * @param HUB   centre of the steering wheel
 * @param AXIS  unit vector along the column, from the hub towards him
 * @returns soups: skin (with paint in uv), hair, shirt, trousers, each with `ao`; and dark (shoes)
 */
export function buildDriver({ X, HUB, AXIS, rimR = 0.2, dish = 0.06 }) {
  const skin = new Soup(['ao'], true);
  const hair = new Soup(['ao']);
  const shirt = new Soup(['ao']);
  const trousers = new Soup(['ao']);
  const dark = new Soup();

  // head: a touch low and forward of the seat back, turned a little towards the middle of the road
  const HEAD = [X + 0.004, 1.174, -0.316];
  const YAW = 0.1;
  const PITCH = 0.05;
  {
    const head = buildHead();
    skin.append(carry(head.skin, HEAD, YAW, PITCH, 0.03));
    hair.append(carry(head.hair, HEAD, YAW, PITCH, 0.03));
  }
  // neck, in the shade of the jaw
  skin.append(bare(capsule([X, 1.04, -0.345], 0.056, [X + 0.002, 1.118, -0.33], 0.05, 14), 0.5));

  // trunk: rings along a spine that leans against the seat back
  const spine = [
    { y: 0.5, z: -0.165, a: 0.168, b: 0.112 },
    { y: 0.6, z: -0.2, a: 0.162, b: 0.115 },
    { y: 0.72, z: -0.243, a: 0.16, b: 0.112 },
    { y: 0.84, z: -0.278, a: 0.176, b: 0.116 },
    { y: 0.94, z: -0.3, a: 0.196, b: 0.11 },
    { y: 0.997, z: -0.312, a: 0.2, b: 0.094 },
    { y: 1.034, z: -0.324, a: 0.15, b: 0.08 },
    { y: 1.057, z: -0.334, a: 0.085, b: 0.068 },
    { y: 1.068, z: -0.34, a: 0.062, b: 0.06 },
  ];
  {
    const NR = 24;
    const rows = spine.map((s, i) => {
      const s0 = spine[Math.max(0, i - 1)];
      const s1 = spine[Math.min(spine.length - 1, i + 1)];
      const t = V3(0, s1.y - s0.y, s1.z - s0.z).normalize();
      const f = V3(0, -t.z, t.y);
      const ring = [];
      for (let k = 0; k < NR; k++) {
        const th = (k / NR) * Math.PI * 2;
        const c = Math.cos(th);
        const sn = Math.sin(th);
        const e = 2 / 2.7;
        const cx = Math.sign(c) * Math.pow(Math.abs(c), e);
        const sz = Math.sign(sn) * Math.pow(Math.abs(sn), e);
        // the chest is fuller than the back; cloth hangs in a few soft folds below it
        const chest = sn > 0 ? 1 + 0.1 * bump(s.y, 0.9, 0.09) : 1;
        const fold = 1 + 0.018 * Math.sin(th * 5 + s.y * 9) * sstep(0.9, 0.7, s.y);
        ring.push([X + s.a * cx * fold, s.y + f.y * s.b * sz * chest * fold, s.z + f.z * s.b * sz * chest * fold]);
      }
      return ring;
    });
    const trunk = gridSoup(rows, { closed: true, names: ['ao'], attrs: (i) => ({ ao: mix(0.55, 1, sstep(0.7, 0.95, spine[i].y)) }) });
    orient(trunk, [X, 0.8, -0.26]);
    shirt.append(trunk);
  }
  // the collar: a band that stands round the neck and lies open at the throat
  {
    const NC = 26;
    const rows = [];
    const open = 0.5; // radians left open either side of the front
    for (const [r, lift, lean] of [
      [0.064, 0.0, 0.0],
      [0.066, 0.02, 0.004],
      [0.071, 0.034, 0.012],
      [0.082, 0.03, 0.024],
      [0.09, 0.012, 0.03],
    ]) {
      const ring = [];
      for (let k = 0; k <= NC; k++) {
        const th = open + ((2 * Math.PI - 2 * open) * k) / NC; // from front-left round the back to front-right
        const front = Math.cos(th); // 1 at the throat
        const drop = 0.022 * sstep(0.2, 1, front);
        const tip = 1 + 0.25 * sstep(0.6, 1, front) * (r > 0.075 ? 1 : 0);
        ring.push([X + Math.sin(th) * r * tip, 1.058 + lift - drop - lean * 0.2, -0.337 + Math.cos(th) * r * 0.92 * tip + lean * front]);
      }
      rows.push(ring);
    }
    const collar = gridSoup(rows, { names: ['ao'], attrs: (i) => ({ ao: i < 2 ? 0.6 : 1 }) });
    orient(collar, [X, 1.062, -0.337]);
    shirt.append(collar);
    // both faces of the cloth are seen
    const inner = new Soup(['ao']).append(collar);
    for (let i = 0; i < inner.idx.length; i += 3) {
      const t = inner.idx[i + 1];
      inner.idx[i + 1] = inner.idx[i + 2];
      inner.idx[i + 2] = t;
    }
    for (let i = 0; i < inner.nrm.length; i++) inner.nrm[i] = -inner.nrm[i];
    for (let i = 0; i < inner.attr.ao.length; i++) inner.attr.ao[i] = 0.45;
    shirt.append(inner);
  }

  // arms. Where a hand holds the rim: `deg` round from the top of the wheel, positive towards his left.
  const up = V3(1, 0, 0).cross(AXIS).normalize().negate();
  if (up.y < 0) up.negate();
  const rimPoint = (deg) => {
    const a = (deg * Math.PI) / 180;
    return V3(...HUB)
      .addScaledVector(AXIS, dish)
      .addScaledVector(V3(1, 0, 0), rimR * Math.sin(a))
      .addScaledVector(up, rimR * Math.cos(a));
  };
  for (const [s, deg] of [
    [1, 50],
    [-1, -31],
  ]) {
    const a = (deg * Math.PI) / 180;
    const centre = rimPoint(deg);
    // the rim's own axes here: along it, out from the hub, and towards the man
    const tangent = V3(1, 0, 0).multiplyScalar(Math.cos(a)).addScaledVector(up, -Math.sin(a));
    const radial = V3(1, 0, 0).multiplyScalar(Math.sin(a)).addScaledVector(up, Math.cos(a));
    const toMan = AXIS.clone();
    const at = (t, r, m) => centre.clone().addScaledVector(tangent, t).addScaledVector(radial, r).addScaledVector(toMan, m);

    // the hand comes over the top of the rim: palm on the outside, fingers down the far side
    const knuckle = 0.021;
    const fingers = [];
    for (let f = 0; f < 4; f++) {
      const t = (f - 1.5) * 0.0185 * s;
      const len = [0.92, 1, 0.96, 0.82][f];
      const ring = [];
      for (const th of [-70, -20, 35, 95, 150 * len + 20]) {
        const q = (th * Math.PI) / 180;
        // angle measured from "out from the hub" over towards the far side of the rim
        ring.push(at(t, Math.cos(q) * knuckle, -Math.sin(q) * knuckle));
      }
      for (let k = 0; k + 1 < ring.length; k++) fingers.push(capsule(ring[k].toArray(), 0.0092 - 0.0006 * k, ring[k + 1].toArray(), 0.0088 - 0.0006 * k, 6));
    }
    for (const g of fingers) skin.append(bare(g, 0.85));
    // back of the hand, running from the knuckles towards the wrist
    const wrist = at(s * 0.004, 0.03, 0.085);
    const backMid = at(0, 0.027, 0.043);
    const back = ellipsoid([0, 0, 0], [0.037, 0.0135, 0.044], { seg: 12, rings: 8 });
    {
      // long axis from the knuckles to the wrist, broad axis along the rim
      const zAxis = wrist.clone().sub(at(0, 0.024, 0.0)).normalize();
      const xAxis = tangent.clone().addScaledVector(zAxis, -tangent.dot(zAxis)).normalize();
      const yAxis = zAxis.clone().cross(xAxis).normalize();
      back.applyMatrix4(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis));
      back.translate(backMid.x, backMid.y, backMid.z);
    }
    skin.append(bare(back, 0.95));
    // thumb, hooked round the near side of the rim
    {
      const t0 = at(s * -0.03, 0.012, 0.03);
      const t1 = at(s * -0.034, -0.012, 0.022);
      const t2 = at(s * -0.03, -0.022, 0.004);
      skin.append(bare(capsule(t0.toArray(), 0.011, t1.toArray(), 0.0098, 7), 0.85));
      skin.append(bare(capsule(t1.toArray(), 0.0098, t2.toArray(), 0.0088, 7), 0.8));
    }

    // shoulder, elbow, wrist
    const S0 = V3(X + s * 0.192, 0.997, -0.292);
    const L1 = 0.31;
    const L2 = 0.268;
    const d = Math.min(S0.distanceTo(wrist), L1 + L2 - 0.002);
    const dir = wrist.clone().sub(S0).normalize();
    const along = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
    const off = Math.sqrt(Math.max(0, L1 * L1 - along * along));
    const pole = V3(s * 0.5, -0.87, 0);
    pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const elbow = S0.clone().addScaledVector(dir, along).addScaledVector(pole, off);
    shirt.append(part(ellipsoid(S0.toArray(), [0.058, 0.056, 0.058], { seg: 12, rings: 8 }), 1));
    shirt.append(part(capsule(S0.toArray(), 0.05, elbow.toArray(), 0.043), 0.95));
    // the sleeves are worn down and buttoned at the wrist: of his arms only the hands show, as they do
    // in the picture this car is measured by (a bare forearm is the palest thing behind the windscreen)
    const cuff = elbow.clone().lerp(wrist, 0.82);
    shirt.append(part(capsule(elbow.toArray(), 0.043, cuff.toArray(), 0.0315), 0.95));
    {
      const roll = new THREE.TorusGeometry(0.0305, 0.0048, 8, 18);
      roll.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 0, 1), wrist.clone().sub(elbow).normalize()));
      roll.translate(cuff.x, cuff.y, cuff.z);
      roll.deleteAttribute('uv');
      shirt.append(part(roll, 0.9));
    }
    skin.append(bare(capsule(cuff.toArray(), 0.0272, wrist.toArray(), 0.0255, 12), 0.95));
  }

  // legs, feet at the pedals
  for (const s of [1, -1]) {
    const hip = [X + s * 0.088, 0.56, -0.2];
    const knee = [X + s * 0.125, 0.645, 0.2];
    const ankle = [X + s * 0.11, 0.37, 0.59];
    trousers.append(part(capsule(hip, 0.086, knee, 0.064, 14), 0.75));
    trousers.append(part(capsule(knee, 0.061, ankle, 0.044, 12), 0.5));
    dark.append(soupFrom(ellipsoid([X + s * 0.11, 0.335, 0.68], [0.046, 0.04, 0.115], { seg: 10, rings: 8, rot: [-0.5, 0, 0] })));
  }
  return { skin, hair, shirt, trousers, dark };
}
