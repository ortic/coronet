// The form of the 1967 Coronet two-door hardtop.
//
// The body is one lofted surface. At every station z along the car its half
// cross-section is put together from a few plain curves joined by rounded
// corners, from the middle of the floor out to the sill, up the body side, over
// the shoulder, up the glass and across the roof (or hood, or trunk lid) to the
// centre line:
//
//   floor ) side ) bevel ) ledge ( wall ) top
//
// Where there is no roof the wall has no height and the ledge simply runs on into
// the top. Rows of the surface grid follow these curves and stations follow z, so
// the mesh is regular, its highlights are clean, and the creases are where they
// were put. Openings are cut afterwards along exact curves (see body.mjs).
//
// Car axes: x to the left (driver's side), y up, z forward; origin on the road
// midway between the axles. Only x >= 0 is described.
import { clamp, sstep, sstep5, smax, smin, spline } from '../lib/sdf.mjs';

export const DIM = {
  wheelbase: 2.972,
  axleF: 1.486,
  axleR: -1.486,
  noseZ: 2.3, // tip of the front fenders at the shoulder
  tailZ: -2.7,
  halfTrackF: 0.756,
  halfTrackR: 0.743,
  tireR: 0.335,
  tireW: 0.215,
  // the front opening is a little flattened too, as on the car in the photo: its top edge lies just
  // under the top of the tyre (r is the wheel house behind it, as at the rear)
  archF: { z: 1.486, y: 0.32, r: 0.402, half: 0.402, top: 0.325, corner: 0.32 },
  // the rear opening is low and flat-topped: the quarter panel hangs over the top of the tyre.
  // half: half its length, top: height of its upper edge above y, corner: radius of its shoulders;
  // r is the wheel house behind it.
  archR: { z: -1.486, y: 0.31, r: 0.4, inner: 0.57, half: 0.4, top: 0.235, corner: 0.2 },
  wellInner: 0.5,
  // the recessed panels at both ends (centre height, half size)
  grille: { y: 0.724, lampY: 0.728, lampX: [0.588, 0.772], lampR: 0.0735 },
  tailPanel: { y: 0.752 },
  beltGlass: 0.968,
  glassInset: 0.005,
};

// ---- the long lines of the body ------------------------------------------------

/** Greatest half width of the body side. */
export const halfW = spline([
  [-2.72, 0.906],
  [-2.45, 0.927],
  [-2.0, 0.944],
  [-1.2, 0.953],
  [0, 0.955],
  [1.0, 0.953],
  [1.7, 0.945],
  [2.1, 0.934],
  [2.32, 0.923],
]);

/** Height of the shoulder: the crisp edge along the fender tops and under the windows. */
export const shoulderY = spline([
  [-2.72, 0.914],
  [-2.3, 0.94],
  [-1.8, 0.967],
  [-1.35, 0.977],
  [-0.9, 0.966],
  [-0.4, 0.957],
  [0.3, 0.955],
  [0.9, 0.95],
  [1.4, 0.937],
  [1.9, 0.918],
  [2.32, 0.899],
]);

/** Lower edge of the body side (the sill between the wheels). */
export const bottomY = spline([
  [-2.72, 0.44],
  [-2.4, 0.4],
  [-2.0, 0.335],
  [-1.75, 0.282],
  [-1.3, 0.253],
  [-0.6, 0.25],
  [0.6, 0.25],
  [1.2, 0.253],
  [1.6, 0.276],
  [1.86, 0.33],
  [2.0, 0.355],
  [2.15, 0.362],
  [2.32, 0.364],
]);

/** How far the sill is tucked in from the widest line. */
const tuck = spline([
  [-2.72, 0.04],
  [-2.0, 0.058],
  [-1.0, 0.072],
  [1.0, 0.072],
  [1.9, 0.056],
  [2.32, 0.036],
]);

/** Rise of the hood and trunk lid from the shoulder to the centre line. */
const crown = spline([
  [-2.72, 0.014],
  [-2.3, 0.02],
  [-1.8, 0.024],
  [-1.2, 0.034],
  [0, 0.04],
  [0.95, 0.036],
  [1.6, 0.04],
  [2.0, 0.032],
  [2.32, 0.021],
]);

const Y_WIDE = 0.6; // height of the widest line
const CREASE_DROP = 0.074; // the character line runs this far under the shoulder
const BEVEL_IN = 0.03; // and the bevel above it leans in by this much
const UPPER_IN = 0.01;
const R_ROCKER = 0.026;
const R_CREASE = 0.03;
const R_PEAK = 0.0055;

export const creaseY = (z) => shoulderY(z) - CREASE_DROP;
export const creaseX = (z) => halfW(z) - UPPER_IN;
/** x of the shoulder edge. */
export const peakX = (z) => halfW(z) - UPPER_IN - BEVEL_IN;

/** x of the body side below the character line. */
export function sideX(y, z) {
  const hw = halfW(z);
  if (y < Y_WIDE) {
    const u = (Y_WIDE - y) / (Y_WIDE - bottomY(z));
    return hw - tuck(z) * Math.pow(Math.max(u, 0), 2.5);
  }
  const u = (y - Y_WIDE) / (creaseY(z) - Y_WIDE);
  return hw - UPPER_IN * u * u;
}

// The hood's raised centre: a low plateau that narrows towards the nose.
function plateau(ax, z) {
  // (it has melted away before the nose: the hood's leading edge is one clean bow)
  const k = sstep5(1.07, 1.16, z + 0.2 * ax * ax) * (1 - sstep5(1.72, 2.16, z));
  if (k <= 0) return 0;
  const half = 0.44 - 0.08 * clamp((z - 0.95) / 1.35, 0, 1);
  // with a crisp ridge down the middle
  return 0.009 * k * (1 - sstep5(half - 0.04, half + 0.04, ax)) + 0.006 * k * Math.pow(Math.max(0, 1 - ax / 0.13), 1.25);
}

/** Top surface of the lower body: hood, cowl, the ledge under the side windows, trunk lid. */
export function tubTop(ax, z) {
  const r = Math.min(ax / peakX(z), 1.15);
  return shoulderY(z) + crown(z) * (1 - Math.pow(r, 2.2)) + plateau(ax, z);
}

// ---- the greenhouse ---------------------------------------------------------------

/** Half width of the glasshouse where the side glass comes out of the body. */
export const gPlan = spline([
  [-1.9, 0.84],
  [-1.5, 0.866],
  [-0.9, 0.877],
  [0, 0.88],
  [0.75, 0.874],
  [1.1, 0.862],
]);
export const beltY = (z) => tubTop(gPlan(z), z);
/** Lean of the side glass: how far it has come in at height h above the belt. */
export const tumble = (h) => 0.27 * h + 0.25 * h * h;
export const wallX = (y, z) => gPlan(z) - tumble(y - beltY(z));

const roofC = spline([
  [-1.3, 1.318],
  [-1.0, 1.35],
  [-0.7, 1.367],
  [-0.3, 1.372],
  [0.0, 1.368],
  [0.3, 1.355],
  [0.58, 1.326],
]);
export const ROOF_HALF = 0.74;
export const roofY = (ax, z) => roofC(z) - 0.036 * Math.pow(ax / ROOF_HALF, 2.3);

export const WS = { y0: 0.985, z0: 0.96, cot: 1.25, bow: 0.2 };
export const BL = { y0: 0.985, z0: -1.74, cot: 1.6, bow: 0.14 };
/** The planes of the windshield and of the rear window, as heights over (x, z) and as z over (x, y). */
export const windshieldY = (ax, z) => WS.y0 + (WS.z0 - WS.bow * ax * ax - z) / WS.cot;
export const backlightY = (ax, z) => BL.y0 + (z - BL.z0 - BL.bow * ax * ax) / BL.cot;
export const windshieldZ = (ax, y) => WS.z0 - WS.bow * ax * ax - (y - WS.y0) * WS.cot;
export const backlightZ = (ax, y) => BL.z0 + BL.bow * ax * ax + (y - BL.y0) * BL.cot;

const K_HEADER = 0.06;
/** Upper surface of the glasshouse: roof, windshield and rear window with rounded headers. */
export const houseTop = (ax, z) => smin(smin(roofY(ax, z), windshieldY(ax, z), K_HEADER), backlightY(ax, z), K_HEADER);
const kBase = (z) => (z > 0 ? 0.02 : 0.034);
/** Everything seen from above inside the wall line. */
export const topIn = (ax, z) => smax(tubTop(ax, z), houseTop(ax, z), kBase(z));

const rRail = (z) => 0.022 + 0.058 * sstep(0.62, 0.3, z) - 0.045 * sstep(-0.95, -1.3, z);
const rFoot = (z) => 0.012 + 0.016 * sstep(-0.8, -1.3, z);

// ---- one cross-section ------------------------------------------------------------

export const SEG = { FLOOR: 0, ROCKER: 1, SIDE: 2, CREASE: 3, BEVEL: 4, PEAK: 5, LEDGE: 6, FOOT: 7, WALL: 8, RAIL: 9, TOP: 10 };
// rows per segment and how they crowd towards the start of it
const ROWS = [
  [5, 1],
  [4, 1],
  [28, 1.35],
  [4, 1],
  [4, 1],
  [3, 1],
  [5, 1],
  [3, 1],
  [14, 1],
  [7, 1],
  [26, 1.12],
];

/** Row parameters t = segment + fraction, from the floor's centre to the roof's. */
export function rowParams(scale = 1) {
  const out = [];
  ROWS.forEach(([n], k) => {
    const m = Math.max(2, Math.round(n * scale));
    for (let j = 0; j < m; j++) out.push(k + j / m);
  });
  out.push(ROWS.length); // the centre line of the top
  return out;
}

const E = 1e-5;
function travel(prim, t) {
  // unit direction of travel and speed |dp/dt| at parameter t
  const a = prim.f(t - E);
  const b = prim.f(t + E);
  const s = prim.b >= prim.a ? 1 : -1;
  const dx = (b[0] - a[0]) / (2 * E);
  const dy = (b[1] - a[1]) / (2 * E);
  const l = Math.hypot(dx, dy) || 1;
  return { d: [(s * dx) / l, (s * dy) / l], speed: l };
}

function makeSection(z) {
  const bY = bottomY(z);
  const hw = halfW(z);
  const sY = shoulderY(z);
  const cY = sY - CREASE_DROP;
  const xC = hw - UPPER_IN;
  const xPk = xC - BEVEL_IN;
  const gP = gPlan(z);
  const yBelt = tubTop(gP, z);
  const wall = (y) => gP - tumble(y - yBelt);
  const top = (x) => topIn(x, z);
  // where the wall meets the top
  let yc = yBelt;
  if (top(gP) - yBelt > 1e-6) {
    let lo = yBelt;
    let hi = yBelt + 0.7;
    for (let i = 0; i < 44; i++) {
      const m = (lo + hi) / 2;
      if (top(wall(m)) - m > 0) lo = m;
      else hi = m;
    }
    yc = (lo + hi) / 2;
  }
  const prims = [
    { f: (t) => [t, bY], a: 0, b: sideX(bY, z) },
    { f: (t) => [sideX(t, z), t], a: bY, b: cY },
    { f: (t) => [xC + (xPk - xC) * t, cY + (sY - cY) * t], a: 0, b: 1 },
    { f: (t) => [t, tubTop(t, z)], a: xPk, b: gP },
    { f: (t) => [wall(t), t], a: yBelt, b: yc },
    { f: (t) => [t, top(t)], a: wall(yc), b: 0 },
  ];
  const radii = [R_ROCKER, R_CREASE, R_PEAK, rFoot(z), rRail(z)];
  // approximate lengths, to keep the rounded corners from eating a whole curve
  const length = prims.map((p) => {
    const a = p.f(p.a);
    const b = p.f(p.b);
    return Math.hypot(b[0] - a[0], b[1] - a[1]);
  });
  const lo = prims.map((p) => p.a);
  const hi = prims.map((p) => p.b);
  const conics = [];
  for (let k = 0; k < 5; k++) {
    const A = prims[k];
    const B = prims[k + 1];
    const corner = A.f(A.b);
    const lim = 0.45 * Math.min(length[k], length[k + 1]);
    if (lim < 1e-7) {
      conics.push({ p0: corner, p1: corner, p2: corner, w: 1 });
      continue;
    }
    const tA = travel(A, A.b);
    const tB = travel(B, B.a);
    const theta = Math.acos(clamp(tA.d[0] * tB.d[0] + tA.d[1] * tB.d[1], -1, 1));
    const d = Math.min(radii[k] * Math.tan(theta / 2), lim);
    const ta = A.b - ((A.b >= A.a ? 1 : -1) * d) / tA.speed;
    const tb = B.a + ((B.b >= B.a ? 1 : -1) * d) / tB.speed;
    const p0 = A.f(ta);
    const p2 = B.f(tb);
    const d0 = travel(A, ta).d;
    const d2 = travel(B, tb).d;
    // control point: where the two tangents meet
    const det = d0[0] * -d2[1] + d0[1] * d2[0];
    let p1;
    if (Math.abs(det) < 1e-9) p1 = [(p0[0] + p2[0]) / 2, (p0[1] + p2[1]) / 2];
    else {
      const rx = p2[0] - p0[0];
      const ry = p2[1] - p0[1];
      const s = (rx * -d2[1] + ry * d2[0]) / det;
      p1 = [p0[0] + d0[0] * s, p0[1] + d0[1] * s];
    }
    const w = Math.cos(Math.acos(clamp(d0[0] * d2[0] + d0[1] * d2[1], -1, 1)) / 2);
    conics.push({ p0, p1, p2, w });
    hi[k] = ta;
    lo[k + 1] = tb;
  }
  return { z, prims, lo, hi, conics, bY, sY, cY, xC, xPk, gP, yBelt, yc, wallH: yc - yBelt };
}

const cache = new Map();
export function section(z) {
  let s = cache.get(z);
  if (!s) {
    s = makeSection(z);
    if (cache.size > 60000) cache.clear();
    cache.set(z, s);
  }
  return s;
}

/** Point [x, y] of a section at row parameter t. */
export function sectionAt(sec, t) {
  let k = Math.floor(t);
  if (k > 10) k = 10;
  if (k < 0) k = 0;
  const u = t - k;
  if (k & 1) {
    const c = sec.conics[(k - 1) >> 1];
    const a = (1 - u) * (1 - u);
    const b = 2 * c.w * u * (1 - u);
    const cc = u * u;
    const d = a + b + cc;
    return [(a * c.p0[0] + b * c.p1[0] + cc * c.p2[0]) / d, (a * c.p0[1] + b * c.p1[1] + cc * c.p2[1]) / d];
  }
  const i = k >> 1;
  const e = ROWS[k][1];
  const v = e === 1 ? u : Math.pow(u, e);
  return sec.prims[i].f(sec.lo[i] + (sec.hi[i] - sec.lo[i]) * v);
}

// ---- the ends: stations lean and bow so that the last one is the rim itself ---------

export const FRONT = { from: 1.93, to: DIM.noseZ, lean: 0.17, bow: 0.014, rollSide: 0.008, rollTop: 0.022 };
export const REAR = { from: -2.28, to: DIM.tailZ, lean: 0.1, bow: 0.018, rollSide: 0.008, rollTop: 0.02 };
const FRONT_Y = shoulderY(FRONT.to);
const REAR_Y = shoulderY(REAR.to);
const FRONT_X = peakX(FRONT.to);
const REAR_X = peakX(REAR.to);

function endShift(e, refX, refY, x, y) {
  const r = x / refX;
  const onTop = sstep(refY - 0.03, refY - 0.004, y);
  return e.lean * (y - refY) + e.bow * Math.max(0, 1 - r * r) - (e.rollTop - e.rollSide) * sstep(refX - 0.004, refX - 0.07, x) * onTop;
}

/** z of the point (x, y) of station s. */
export function stationZ(s, x, y) {
  if (s > FRONT.from) return s + sstep5(FRONT.from, FRONT.to, s) * endShift(FRONT, FRONT_X, FRONT_Y, x, y);
  if (s < REAR.from) return s - sstep5(REAR.from, REAR.to, s) * endShift(REAR, REAR_X, REAR_Y, x, y);
  return s;
}

/** Position on the body at row parameter t, station s. */
export function bodyPos(t, s) {
  if (s <= FRONT.from && s >= REAR.from) {
    const q = sectionAt(section(s), t);
    return [q[0], q[1], s];
  }
  let z = s;
  let q;
  for (let i = 0; i < 4; i++) {
    q = sectionAt(makeSection(z), t);
    z = stationZ(s, q[0], q[1]);
  }
  return [q[0], q[1], z];
}

const DT = 2e-4;
const DS = 5e-4;
/** Outward unit normal at (t, s). */
export function bodyNormal(t, s) {
  const k = Math.min(Math.floor(t), 10);
  const lo = Math.max(k, t - DT);
  const hi = Math.min(k + 1, t + DT);
  let a = bodyPos(lo, s);
  let b = bodyPos(hi, s);
  let tu = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  if (Math.hypot(tu[0], tu[1], tu[2]) < 1e-10) {
    // a segment without length (no wall here): the surface is that of the top next to it
    a = bodyPos(10, s);
    b = bodyPos(10 + DT, s);
    tu = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  }
  const c = bodyPos(t, s - DS);
  const d = bodyPos(t, s + DS);
  const ts = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
  const n = [tu[1] * ts[2] - tu[2] * ts[1], tu[2] * ts[0] - tu[0] * ts[2], tu[0] * ts[1] - tu[1] * ts[0]];
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
}

/** Stations from the tail to the nose, closer together where the form turns quickly. */
export function stationParams(scale = 1) {
  const zones = [
    [REAR.to, -2.62, 0.01],
    [-2.62, -1.86, 0.026],
    [-1.86, -1.56, 0.013],
    [-1.56, -1.3, 0.022],
    [-1.3, -1.02, 0.014],
    [-1.02, 0.3, 0.028],
    [0.3, 0.66, 0.014],
    [0.66, 0.8, 0.02],
    [0.8, 1.03, 0.011],
    [1.03, 2.21, 0.026],
    [2.21, FRONT.to, 0.01],
  ];
  const out = [];
  for (const [a, b, h] of zones) {
    const n = Math.max(1, Math.round((b - a) / (h / scale)));
    for (let i = 0; i < n; i++) out.push(a + ((b - a) * i) / n);
  }
  out.push(FRONT.to);
  return out;
}

// ---- openings ----------------------------------------------------------------------
// Each is negative inside the hole.

/** Distance of a point of the side view from the edge of a wheel opening (negative inside it). */
export function archDist(arch, z, y) {
  const dz = Math.abs(z - arch.z);
  const dy = y - arch.y;
  if (!arch.top) return Math.hypot(dz, dy) - arch.r;
  // upright sides, a level top, rounded shoulders between them
  const qx = dz - (arch.half - arch.corner);
  const qy = dy - (arch.top - arch.corner);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - arch.corner;
}

/** How far the edge of a wheel opening lies from its centre, towards angle a (0: forwards, a quarter turn: up). */
export function archRadius(arch, a) {
  if (!arch.top) return arch.r;
  const c = Math.abs(Math.cos(a));
  const s = Math.sin(a);
  const hx = arch.half - arch.corner;
  const hy = arch.top - arch.corner;
  const side = arch.half / Math.max(c, 1e-9);
  if (side * s <= hy) return side;
  const top = arch.top / s;
  if (top * c <= hx) return top;
  const b = c * hx + s * hy;
  return b + Math.sqrt(Math.max(b * b - hx * hx - hy * hy + arch.corner * arch.corner, 0));
}

export function archOpening(p) {
  const d = Math.min(archDist(DIM.archF, p[2], p[1]), archDist(DIM.archR, p[2], p[1]));
  return Math.max(d, DIM.wellInner - p[0]);
}

const PILLAR_SIDE = 0.012; // paint left on the side of the A pillar beyond its rounded edge
const PILLAR_FRONT = 0.016;
/** Rear edge of the side window opening: z at height y. */
export const quarterEdgeZ = (y) => -1.215 + 1.02 * (y - DIM.beltGlass);

/** The side window opening, in the plane of the glass (z, y). */
export function sideOpening(z, y) {
  const sec = section(z);
  if (sec.wallH < 0.03) return 1;
  const low = sec.yBelt + 0.012 - y;
  const high = y - (sec.hi[4] - PILLAR_SIDE * sstep(0.3, 0.5, z) - 0.003);
  const rear = quarterEdgeZ(y) - z;
  return Math.max(smax(low, high, 0.018), smax(low, rear, 0.03), smax(high, rear, 0.09));
}

/** Windshield and rear window openings, on the top surface. */
export function topOpening(p) {
  const ax = p[0];
  const z = p[2];
  const sec = section(z);
  const low = tubTop(ax, z) + 0.024 - p[1];
  const front = z > 0;
  const header = front ? roofY(ax, 0.55) - 0.034 : roofY(ax, -1.2) - 0.036;
  const high = p[1] - header;
  const side = ax - (sec.lo[5] - (front ? PILLAR_FRONT : 0.02));
  return Math.max(smax(low, side, 0.03), smax(high, side, 0.05));
}
