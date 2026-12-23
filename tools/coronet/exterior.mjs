// Everything bolted onto the body shell: grille and lamps, bumpers, bright trim,
// handles, mirror, antenna, wipers, lettering, exhaust, plates and what hangs
// underneath.
import { THREE, V3, toArrays, merge, place, mirrored, bothSides, box, latheZ, sweep, faceOutward } from '../lib/geo.mjs';
import { contour2 } from '../lib/sdf.mjs';
import { Soup, soupFrom, gridSoup, creasedGridSoup, roundLoop, resampleLoop, add, sub, mul, madd, dot, cross, unit, lerp3, dist, perp } from '../lib/surf.mjs';
import * as S from './shape.mjs';
import { wallNormal } from './body.mjs';

const { DIM } = S;
const V = (a) => V3(a[0], a[1], a[2]);
const longest = (loops) => loops.reduce((a, b) => (b.length > a.length ? b : a));

// ---- where the body is ----------------------------------------------------------------

/** x of the body side at height y (left side), sill to shoulder. */
export function skinX(y, z) {
  const cy = S.creaseY(z);
  if (y <= cy) return S.sideX(y, z);
  const u = Math.min((y - cy) / (S.shoulderY(z) - cy), 1);
  return S.creaseX(z) + (S.peakX(z) - S.creaseX(z)) * u;
}
function sideNormal(y, z, e = 2e-4) {
  const dy = (skinX(y + e, z) - skinX(y - e, z)) / (2 * e);
  const dz = (skinX(y, z + e) - skinX(y, z - e)) / (2 * e);
  return V3(1, -dy, -dz).normalize();
}
const fieldNormal = (f, x, z, e = 2e-4) => V3(-(f(x + e, z) - f(x - e, z)) / (2 * e), 1, -(f(x, z + e) - f(x, z - e)) / (2 * e)).normalize();
const topF = (x, z) => S.tubTop(Math.abs(x), z);
const wsF = (x, z) => S.windshieldY(Math.abs(x), z);
const blF = (x, z) => S.backlightY(Math.abs(x), z);
/** A point on the hood / deck and the frame of the surface there. */
function onTop(x, z, lift = 0) {
  const n = fieldNormal(topF, x, z);
  return { p: V3(x, topF(x, z), z).addScaledVector(n, lift), n };
}

/**
 * Lay a moulding along points on a surface.
 * outside(p, u) is true when u points to the side the profile's positive u should face.
 */
function mould(points, normals, profile, outside, closed, crease = 50) {
  const n = points.length;
  const path = points.map((p, i) => {
    const prev = points[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const next = points[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const t = next.clone().sub(prev).normalize();
    const v = normals[i].clone().addScaledVector(t, -normals[i].dot(t)).normalize();
    const u = t.clone().cross(v).normalize();
    if (!outside(p, u)) u.negate();
    return { p, u, v, n: normals[i] };
  });
  const g = sweep(path, profile, { closedPath: closed, creaseAngle: crease, caps: !closed });
  // outward = the surface normal at the nearest point of the path
  return faceOutward(g, (q) => {
    let best = path[0];
    let bd = Infinity;
    for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 80))) {
      const d = path[i].p.distanceToSquared(q);
      if (d < bd) {
        bd = d;
        best = path[i];
      }
    }
    return best.n;
  });
}

// Bright strip around a window: u positive lies on the body, negative reaches over the glass.
const REVEAL = [
  [-0.009, -0.005],
  [-0.009, 0.0012],
  [-0.006, 0.0042],
  [0.002, 0.0056],
  [0.0075, 0.0042],
  [0.0105, 0.001],
  [0.0105, -0.004],
];
// Lip moulding of a wheel opening: wraps round the edge of the sheet metal.
// (a slim bead, as in the photo: a thin bright line round the opening)
const LIP = [
  [-0.0045, -0.014],
  [-0.0045, 0.0015],
  [-0.0025, 0.0042],
  [0.002, 0.005],
  [0.0062, 0.0038],
  [0.0085, 0.0008],
  [0.0085, -0.003],
];

// ---- window trim -----------------------------------------------------------------------

function windowReveals() {
  const out = [];
  {
    const loop = longest(contour2((z, y) => S.sideOpening(z, y), -1.42, 0.96, 0.93, 1.345, 0.004, 0.011));
    const pts = loop.map(([z, y]) => V3(S.wallX(y, z), y, z));
    const nrm = loop.map(([z, y]) => V(wallNormal(y, z)));
    const g = mould(pts, nrm, REVEAL, (p, u) => S.sideOpening(p.z + u.z * 0.01, p.y + u.y * 0.01) > S.sideOpening(p.z, p.y), true);
    out.push(g, mirrored(g));
  }
  for (const [f, z0, z1] of [
    [wsF, 0.4, 1.04],
    [blF, -1.88, -1.05],
  ]) {
    const open = (x, z) => S.topOpening([Math.abs(x), f(x, z), z]);
    const loop = longest(contour2(open, -0.9, 0.9, z0, z1, 0.004, 0.011));
    const pts = loop.map(([x, z]) => V3(x, f(x, z), z));
    const nrm = loop.map(([x, z]) => fieldNormal(f, x, z));
    out.push(mould(pts, nrm, REVEAL, (p, u) => open(p.x + u.x * 0.01, p.z + u.z * 0.01) > open(p.x, p.z), true));
  }
  return out;
}

// Drip rail: the bright gutter that stands proud of the side window's frame. It runs up the
// windshield pillar, along the roof and down behind the quarter glass to the belt.
const DRIP = [
  [0.0105, -0.004],
  [0.0105, 0.0072],
  [0.0128, 0.011],
  [0.0172, 0.011],
  [0.0195, 0.0072],
  [0.0195, -0.004],
];
function dripRails() {
  const loop = longest(contour2((z, y) => S.sideOpening(z, y), -1.42, 0.96, 0.93, 1.345, 0.004, 0.011));
  // the part of the opening's edge that lies above the belt, as one run
  const n = loop.length;
  const up = loop.map(([z, y]) => y > S.beltY(z) + 0.075);
  let start = 0;
  for (let i = 0; i < n; i++) if (up[i] && !up[(i - 1 + n) % n]) start = i;
  const run = [];
  for (let k = 0; k < n && up[(start + k) % n]; k++) run.push(loop[(start + k) % n]);
  const pts = run.map(([z, y]) => V3(S.wallX(y, z), y, z));
  const nrm = run.map(([z, y]) => V(wallNormal(y, z)));
  const g = mould(pts, nrm, DRIP, (p, u) => S.sideOpening(p.z + u.z * 0.01, p.y + u.y * 0.01) > S.sideOpening(p.z, p.y), false);
  return [g, mirrored(g)];
}

/** The vent window's frame and the bright edge of the quarter glass. */
function ventWindows() {
  const out = [];
  const bar = (z0, z1, y0, y1, width) => {
    const pts = [];
    const nrm = [];
    for (let i = 0; i <= 10; i++) {
      const y = y0 + ((y1 - y0) * i) / 10;
      const z = z0 + ((z1 - z0) * i) / 10;
      const n = V(wallNormal(y, z));
      pts.push(V3(S.wallX(y, z), y, z).addScaledVector(n, -0.003));
      nrm.push(n);
    }
    const h = width / 2;
    const profile = [
      [-h, -0.002],
      [-h, 0.006],
      [-h + 0.003, 0.009],
      [h - 0.003, 0.009],
      [h, 0.006],
      [h, -0.002],
    ];
    const g = mould(pts, nrm, profile, (p, u) => u.z > 0, false, 40);
    out.push(g, mirrored(g));
  };
  const belt = S.beltY(0.5) + 0.012;
  bar(0.515, 0.455, belt, S.section(0.455).hi[4] - 0.004, 0.019);
  bar(-0.44, -0.44, S.beltY(-0.44) + 0.012, S.section(-0.44).hi[4] - 0.004, 0.009);
  return out;
}

// ---- trim on the body sides --------------------------------------------------------------

function wheelLips() {
  const out = [];
  for (const arch of [DIM.archF, DIM.archR]) {
    const pts = [];
    const nrm = [];
    for (let deg = -24; deg <= 204; deg += 2) {
      const a = (deg * Math.PI) / 180;
      const r = S.archRadius(arch, a) + 0.0015;
      const z = arch.z + r * Math.cos(a);
      const y = arch.y + r * Math.sin(a);
      if (y < S.bottomY(z) + 0.02) continue;
      pts.push(V3(skinX(y, z), y, z));
      nrm.push(sideNormal(y, z));
    }
    const away = (p, u) => S.archDist(arch, p.z + u.z * 0.01, p.y + u.y * 0.01) > S.archDist(arch, p.z, p.y);
    const g = mould(pts, nrm, LIP, away, false);
    out.push(g, mirrored(g));
  }
  return out;
}

function sillMouldings() {
  // ribbed bright sill between the wheel openings
  const pts = [];
  const nrm = [];
  for (let z = -1.062; z <= 1.0621; z += 0.036) {
    const y = S.bottomY(z) + 0.04;
    pts.push(V3(skinX(y, z), y, z));
    nrm.push(sideNormal(y, z));
  }
  // [up the side, out of it]: three ribs whose broad faces lean towards the road, which they
  // mirror (dark, as the sill is in the photo), with narrow ledges between them and a bead along
  // the top that find the sky: fine bright lines
  const profile = [
    [-0.024, -0.004],
    [-0.024, 0.002],
    [-0.012, 0.005],
    [-0.009, 0.003],
    [0.003, 0.006],
    [0.006, 0.004],
    [0.018, 0.007],
    [0.0215, 0.0072],
    [0.024, 0.0055],
    [0.0245, 0.002],
    [0.0245, -0.004],
  ];
  const g = mould(pts, nrm, profile, (p, u) => u.y > 0, false, 34);
  return [g, mirrored(g)];
}

function doorHandles() {
  const z = -0.3;
  const y = S.shoulderY(z) - 0.118;
  const x = skinX(y, z);
  const grip = place(box(0.02, 0.021, 0.124, 0.008, 3), { pos: [x + 0.022, y, z] });
  const footA = place(box(0.026, 0.018, 0.022, 0.006, 2), { pos: [x + 0.009, y, z + 0.045] });
  const footB = place(box(0.026, 0.018, 0.022, 0.006, 2), { pos: [x + 0.009, y, z - 0.045] });
  const button = new THREE.CylinderGeometry(0.0115, 0.0115, 0.014, 18);
  button.rotateZ(Math.PI / 2);
  button.translate(skinX(y, z - 0.09) + 0.005, y, z - 0.09);
  // key lock below the button
  const lock = new THREE.CylinderGeometry(0.0085, 0.0085, 0.008, 14);
  lock.rotateZ(Math.PI / 2);
  lock.translate(skinX(y - 0.05, z - 0.085) + 0.003, y - 0.05, z - 0.085);
  return bothSides(merge([grip, footA, footB, button, lock]));
}

function mirror() {
  // round chrome mirror on the driver's door
  const z0 = 0.42;
  const y0 = S.shoulderY(z0) - 0.004;
  const base = V3(S.peakX(z0) - 0.012, y0, z0);
  const head = V3(base.x + 0.07, y0 + 0.082, z0 - 0.03);
  const stalk = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([base, V3(base.x + 0.04, y0 + 0.04, z0 - 0.012), head]), 12, 0.0085, 10);
  const shell = [];
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * (Math.PI / 2);
    shell.push([0.036 * Math.sin(a) - 0.008, 0.06 * Math.cos(a)]);
  }
  const body = latheZ(shell, 36);
  const glass = new THREE.CircleGeometry(0.055, 32);
  glass.rotateY(Math.PI);
  glass.translate(0, 0, -0.0085);
  const headGeo = place(merge([body, glass]), { pos: [head.x, head.y, head.z], rot: [0.095, 0.37, 0] });
  const foot = place(box(0.034, 0.012, 0.06, 0.005, 2), { pos: [base.x, base.y + 0.004, base.z] });
  return merge([stalk, headGeo, foot]);
}

function antenna() {
  // on the passenger-side front fender, as in the photo
  const x = -0.79;
  const z = 1.06;
  const at = onTop(x, z);
  const y = at.p.y;
  const base = new THREE.CylinderGeometry(0.009, 0.015, 0.02, 18).translate(x, y + 0.009, z);
  const nut = new THREE.CylinderGeometry(0.006, 0.006, 0.03, 10).translate(x, y + 0.03, z);
  const tip = new THREE.SphereGeometry(0.004, 8, 6).translate(x - 0.016, y + 0.04 + 0.798, z - 0.056);
  return merge([base, nut, tip]);
}

/**
 * The mast of the antenna, a rod of 3 to 6 mm. It is too fine for triangles: a few steps back it
 * is thinner than a pixel and breaks into dashes. So it is a ribbon without width along the rod's
 * axis; its material turns it to the eye and gives it the rod's width, never less than a pixel.
 * (normal: the rod's direction; uv: the side, -1 or 1, and the way up the rod, 0 to 1.)
 */
function antennaMast() {
  const x = -0.79;
  const z = 1.06;
  const y = onTop(x, z).p.y;
  const foot = V3(x, y + 0.04, z);
  const head = V3(x - 0.016, y + 0.838, z - 0.056);
  const dir = head.clone().sub(foot).normalize();
  const n = 6;
  const pos = [];
  const nrm = [];
  const uv = [];
  const idx = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = foot.clone().lerp(head, t);
    for (const side of [-1, 1]) {
      pos.push(p.x, p.y, p.z);
      nrm.push(dir.x, dir.y, dir.z);
      uv.push(side, t);
    }
    if (i < n) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

function fuelCap() {
  const z = -2.2;
  const y = 0.74;
  const x = skinX(y, z);
  const n = sideNormal(y, z);
  const cap = latheZ(
    [
      [0, 0.05],
      [0.008, 0.05],
      [0.016, 0.045],
      [0.02, 0.036],
      [0.021, 0.0005],
    ],
    32,
    40,
  );
  cap.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 0, 1), n));
  cap.translate(x, y, z);
  return cap;
}

// ---- cowl, hood ----------------------------------------------------------------------------

function wipers() {
  const black = [];
  const chrome = [];
  const zAt = (x, y) => S.windshieldZ(Math.abs(x), y);
  const nAt = (x, y) => fieldNormal(wsF, x, zAt(x, y));
  for (const [x0, x1] of [
    [0.5, 0.04],
    [-0.12, -0.58],
  ]) {
    const blade = [];
    for (let i = 0; i <= 12; i++) {
      const x = x0 + ((x1 - x0) * i) / 12;
      const y = S.tubTop(Math.abs(x), 0.92) + 0.028 + 0.005 * Math.sin((i / 12) * Math.PI);
      const n = nAt(x, y);
      const p = V3(x, y, zAt(x, y)).addScaledVector(n, 0.012);
      const t = V3(1, 0, 0);
      const u = t.clone().cross(n).normalize();
      blade.push({ p, u, v: n });
    }
    black.push(
      sweep(
        blade,
        [
          [-0.005, -0.008],
          [-0.004, 0.004],
          [0.004, 0.004],
          [0.005, -0.008],
        ],
        { caps: true },
      ),
    );
    const mid = blade[6];
    const pivotX = x0 + 0.05;
    const pivot = onTop(pivotX, 0.995 - 0.2 * pivotX * pivotX, 0.012).p;
    const arm = [];
    for (let i = 0; i <= 8; i++) {
      const p = pivot.clone().lerp(mid.p.clone().addScaledVector(mid.v, 0.01), i / 8);
      p.addScaledVector(mid.v, 0.012 * Math.sin((i / 8) * Math.PI));
      arm.push({ p, u: mid.u, v: mid.v });
    }
    chrome.push(
      sweep(
        arm,
        [
          [-0.0045, 0],
          [-0.003, 0.004],
          [0.003, 0.004],
          [0.0045, 0],
        ],
        { caps: true },
      ),
    );
    chrome.push(new THREE.CylinderGeometry(0.011, 0.014, 0.018, 14).translate(pivot.x, pivot.y, pivot.z));
    // the bright spine of the blade
    const spine = blade.map((f) => ({ p: f.p.clone().addScaledVector(f.v, 0.005), u: f.u, v: f.v }));
    chrome.push(
      sweep(
        spine,
        [
          [-0.002, 0],
          [0, 0.003],
          [0.002, 0],
        ],
        { caps: true },
      ),
    );
  }
  return { black: merge(black), chrome: merge(chrome) };
}

/** Slots of the fresh-air intake between hood and windshield. */
function cowlVents() {
  const list = [];
  for (let k = -24; k <= 24; k++) {
    const x = k * 0.03;
    const z = 1.02 - 0.2 * x * x;
    const at = onTop(x, z, 0.0006);
    const g = box(0.021, 0.0012, 0.05, 0, 1);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), at.n));
    g.rotateY(Math.atan(-0.4 * x) * -1);
    g.translate(at.p.x, at.p.y, at.p.z);
    list.push(g);
  }
  return merge(list);
}

function hoodLouvers() {
  // the R/T's pair of simulated hood vents: a bright cast frame round a dark bed, and six raked
  // slats whose upper edges are polished (they are what glints on the hood of the car in the photo)
  const dark = [];
  const bright = [];
  const RIM = [
    [-0.0012, -0.003],
    [-0.0012, 0.0028],
    [0.0012, 0.0046],
    [0.0042, 0.0046],
    [0.0064, 0.0026],
    [0.0064, -0.003],
  ];
  const rake = -0.42;
  for (const s of [1, -1]) {
    const x = s * 0.15;
    const z0 = 1.38;
    const len = 0.27;
    const at = onTop(x, z0 + len / 2, 0.001);
    const q = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), at.n);
    const put = (g) => {
      g.applyQuaternion(q);
      g.translate(at.p.x, at.p.y, at.p.z);
      return g;
    };
    dark.push(put(box(0.086, 0.004, len, 0.0015, 1)));
    const ring = tailBezel(0, 0, 0.0435, len / 2 + 0.0005, 0, RIM, 0.01);
    ring.rotateX(Math.PI / 2);
    bright.push(put(ring));
    for (let i = 0; i < 6; i++) {
      const dz = -len / 2 + 0.03 + i * 0.042;
      const fin = box(0.074, 0.0045, 0.024, 0.0015, 1);
      fin.rotateX(rake);
      fin.translate(0, 0.005, dz);
      dark.push(put(fin));
      const edge = box(0.074, 0.0019, 0.0042, 0.0008, 1);
      edge.translate(0, 0.0021, 0.0104);
      edge.rotateX(rake);
      edge.translate(0, 0.005, dz);
      bright.push(put(edge));
    }
  }
  return { dark: merge(dark), bright: merge(bright) };
}

// Block capitals from bars, on a grid 1 wide and 1.3 tall: [x0, y0, x1, y1] each.
const T = 0.24;
const GLYPH = {
  D: [
    [0, 0, T, 1.3],
    [T, 0, 0.78, T],
    [T, 1.3 - T, 0.78, 1.3],
    [1 - T, 0.18, 1, 1.12],
    [0.74, 0.06, 0.94, 0.3],
    [0.74, 1.0, 0.94, 1.24],
  ],
  O: [
    [0, 0.18, T, 1.12],
    [1 - T, 0.18, 1, 1.12],
    [0.2, 0, 0.8, T],
    [0.2, 1.3 - T, 0.8, 1.3],
    [0.06, 0.06, 0.26, 0.3],
    [0.74, 0.06, 0.94, 0.3],
    [0.06, 1.0, 0.26, 1.24],
    [0.74, 1.0, 0.94, 1.24],
  ],
  G: [
    [0, 0.18, T, 1.12],
    [0.2, 0, 0.82, T],
    [0.2, 1.3 - T, 0.86, 1.3],
    [0.06, 0.06, 0.26, 0.3],
    [0.06, 1.0, 0.26, 1.24],
    [1 - T, 0.1, 1, 0.62],
    [0.52, 0.5, 1, 0.5 + T],
    [0.74, 0.04, 0.94, 0.28],
  ],
  E: [
    [0, 0, T, 1.3],
    [T, 0, 1, T],
    [T, 1.3 - T, 1, 1.3],
    [T, 0.65 - T / 2, 0.8, 0.65 + T / 2],
  ],
  R: [
    [0, 0, T, 1.3],
    [T, 1.3 - T, 0.8, 1.3],
    [T, 0.62, 0.8, 0.62 + T],
    [1 - T, 0.78, 1, 1.14],
    [0.74, 0.66, 0.94, 0.9],
    [0.74, 1.02, 0.94, 1.24],
    [0.62, 0, 1, 0.3],
    [0.5, 0.26, 0.86, 0.64],
  ],
  T: [
    [0, 1.3 - T, 1, 1.3],
    [0.5 - T / 2, 0, 0.5 + T / 2, 1.3 - T],
  ],
};

/**
 * Raised lettering. `frame` gives the surface: origin, the reading direction,
 * the direction of the letters' tops and the surface normal.
 */
function lettering(text, size, gap, frame, depth = 0.0035) {
  const list = [];
  const width = text.length * size + (text.length - 1) * gap;
  [...text].forEach((ch, i) => {
    const x0 = -width / 2 + i * (size + gap);
    for (const [a, b, c, d] of GLYPH[ch] || []) {
      const w = (c - a) * size;
      const h = (d - b) * size;
      const cx = x0 + ((a + c) / 2) * size;
      const cy = (((b + d) / 2) * size) - 0.65 * size;
      const o = frame(cx, cy);
      const g = box(w, h, depth, Math.min(w, h, depth) * 0.3, 1);
      const m = new THREE.Matrix4().makeBasis(o.right, o.up, o.n);
      g.applyMatrix4(m);
      g.translate(o.p.x, o.p.y, o.p.z);
      list.push(g);
    }
  });
  return merge(list);
}

function hoodLetters() {
  // D O D G E across the front of the hood, read from in front of the car
  const z0 = 2.238;
  return lettering('DODGE', 0.03, 0.034, (a, b) => {
    const o = onTop(a, z0 - b, 0.0012);
    const right = V3(1, 0, 0).addScaledVector(o.n, -o.n.x).normalize();
    const up = o.n.clone().cross(right).normalize(); // towards the windshield
    return { p: o.p, right, up, n: o.n };
  });
}

// ---- bars swept along a path ----------------------------------------------------------------

/** Catmull-Rom through profile points, keeping the listed indices as corners. */
function smoothProfile(pts, sub = 3, corners = []) {
  const out = [];
  const keep = [];
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(n - 1, i + 2)];
    // at a corner the curve does not look past it
    const a = corners.includes(i) ? p1 : p0;
    const b = corners.includes(i + 1) ? p2 : p3;
    if (corners.includes(i) || i === 0) keep.push(out.length);
    for (let k = 0; k < sub; k++) {
      const t = k / sub;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (j) => 0.5 * (2 * p1[j] + (-a[j] + p2[j]) * t + (2 * a[j] - 5 * p1[j] + 4 * p2[j] - b[j]) * t2 + (-a[j] + 3 * p1[j] - 3 * p2[j] + b[j]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  out.push(pts[n - 1]);
  return { pts: out, index: (i) => i * sub, corners: corners.map((i) => i * sub) };
}

/**
 * Plan of a bumper: across the car and round both corners.
 * Returns frames { p, u (outwards, level), v (up), x, run } from the left end to the right.
 */
function barPath({ half, zFace, zEnd, bow, radius, sgn, y, xs = [] }) {
  const pts = [];
  const flat = half - radius;
  // left side, running forward
  const zc = zFace - sgn * (bow + radius);
  const nSide = Math.max(2, Math.round(Math.abs(zc - zEnd) / 0.03));
  for (let i = 0; i < nSide; i++) pts.push({ x: half, z: zEnd + ((zc - zEnd) * i) / nSide, ux: 1, uz: 0, run: 'side' });
  for (let i = 0; i <= 10; i++) {
    const a = ((i / 10) * Math.PI) / 2;
    pts.push({ x: flat + radius * Math.cos(a), z: zc + sgn * radius * Math.sin(a), ux: Math.cos(a), uz: sgn * Math.sin(a), run: 'corner' });
  }
  const stations = new Set(xs.flatMap((x) => [x, -x]));
  const nFront = Math.round((2 * flat) / 0.03);
  for (let i = 1; i < nFront; i++) stations.add(flat - (2 * flat * i) / nFront);
  const sorted = [...stations].filter((x) => Math.abs(x) < flat - 1e-6).sort((a, b) => b - a);
  for (const x of sorted) {
    const z = zFace - sgn * bow * (x / flat) ** 2;
    const slope = (-sgn * bow * 2 * x) / (flat * flat);
    const l = Math.hypot(1, slope);
    pts.push({ x, z, ux: (-slope * sgn) / l, uz: sgn / l, run: 'front' });
  }
  for (let i = 10; i >= 0; i--) {
    const a = ((i / 10) * Math.PI) / 2;
    pts.push({ x: -(flat + radius * Math.cos(a)), z: zc + sgn * radius * Math.sin(a), ux: -Math.cos(a), uz: sgn * Math.sin(a), run: 'corner' });
  }
  for (let i = nSide - 1; i >= 0; i--) pts.push({ x: -half, z: zEnd + ((zc - zEnd) * i) / nSide, ux: -1, uz: 0, run: 'side' });
  return pts.map((q) => ({ p: [q.x, y, q.z], u: [q.ux, 0, q.uz], v: [0, 1, 0], x: q.x, run: q.run }));
}

/** Surface from a profile carried along frames; profileAt(frame) gives [[u, v], ...]. */
function barSoup(path, profileAt, { breaks = [], hole = null, names = [], attrs = null, cap = true, closed = true } = {}) {
  const profiles = path.map((f) => profileAt(f));
  const np = profiles[0].length;
  const rows = [];
  for (let i = 0; i < np; i++) rows.push(path.map((f, j) => madd(madd(f.p, f.u, profiles[j][i][0]), f.v, profiles[j][i][1])));
  // the back is closed with a flat face: a shell open behind would let light through
  // where the shadow pass looks at it from the front
  if (closed) {
    rows.push(rows[0].map((p) => p.slice()));
    breaks = [...breaks, np - 1];
  }
  let soup = creasedGridSoup(rows, breaks, { hole, names, attrs: attrs ? (i, j) => attrs(Math.min(i, np - 1), j) : null });
  // facing outwards: the profile's most forward point must look along u
  let best = 0;
  for (let i = 1; i < np; i++) if (profiles[0][i][0] > profiles[0][best][0]) best = i;
  const j = Math.floor(path.length / 2);
  const probe = gridSoup(rows.slice(Math.max(0, best - 1), best + 2));
  const k = (best > 0 ? 1 : 0) * path.length + j;
  if (dot([probe.nrm[k * 3], probe.nrm[k * 3 + 1], probe.nrm[k * 3 + 2]], path[j].u) < 0) soup = soup.flip();
  if (cap) {
    for (const end of [0, path.length - 1]) {
      const ring = rows.map((r) => r[end]);
      const c = ring.reduce((a, b) => add(a, b), [0, 0, 0]).map((v2) => v2 / ring.length);
      const t = unit(sub(path[end].p, path[end === 0 ? 1 : end - 1].p));
      const ci = soup.vert(c, t, attrs ? attrs(0, end) : null);
      const ids = ring.map((p) => soup.vert(p, t, attrs ? attrs(0, end) : null));
      for (let i = 0; i + 1 < ids.length; i++) {
        const n = cross(sub(ring[i], c), sub(ring[i + 1], c));
        if (dot(n, t) > 0) soup.tri(ci, ids[i], ids[i + 1]);
        else soup.tri(ci, ids[i + 1], ids[i]);
      }
    }
  }
  return soup;
}

// The parking lamps sit in pockets pressed into the face of the front bumper.
const SLOT = { x0: 0.612, x1: 0.752, v0: -0.004, v1: -0.052, u0: 0.0185, u1: 0.0092 };
const GUARD_X = 0.38;

function frontBumper() {
  // (tucked close under the grille, as on the car in the photo: only a finger's breadth of painted
  // panel shows between the two)
  const y = 0.468;
  const zFace = 2.388;
  const half = 0.945;
  const radius = 0.08;
  const bow = 0.022;
  // a deep blade that turns the corner and stops just behind it
  const path = barPath({ half, zFace, zEnd: 2.15, bow, radius, sgn: 1, y, xs: [SLOT.x0, SLOT.x1, GUARD_X - 0.012, GUARD_X + 0.012, 0.17, 0.2] });
  // [forward, up]: a level top, a rounded brow, then one unbroken face that swells gently and
  // leans in towards the road: it mirrors the sky along its brow, the horizon under it and the
  // road below, without a seam
  const base = [
    [-0.15, 0.076],
    [-0.045, 0.0835],
    [-0.019, 0.085],
    [-0.003, 0.0805],
    // (the upper face leans back enough to find the sky over the far hills from a standing eye,
    // the lower one leans in to the road in the car's own shade)
    [0.0052, 0.067],
    [0.0102, 0.046],
    [0.0148, 0.021],
    [SLOT.u0, SLOT.v0],
    [SLOT.u1, SLOT.v1],
    [0.004, -0.086],
    [-0.008, -0.112],
    [-0.034, -0.126],
    [-0.09, -0.13],
  ];
  const sm = smoothProfile(base, 3, [0, 12]);
  const iTop = sm.index(7);
  const iBot = sm.index(8);
  const profileAt = (f) => {
    // in the middle the lower face is pressed in to a shallow pocket for the plate, and the
    // lower edge dips a little under it
    const c = f.run === 'front' ? 1 - Math.min(1, Math.max(0, (Math.abs(f.x) - 0.17) / 0.03)) : 0;
    const pocket = c * c * (3 - 2 * c);
    const deep = f.run === 'front' ? Math.min(1, (half - radius - Math.abs(f.x)) / 0.08) : 0;
    return sm.pts.map(([u, v], i) => {
      let uu = u;
      let vv = v;
      if (i === 0) uu = -0.05 - 0.1 * Math.max(0, deep);
      else if (i >= sm.index(6) && i <= sm.index(11)) uu = u - 0.016 * pocket;
      if (i >= sm.index(9)) vv = v - 0.014 * pocket;
      return [uu, vv];
    });
  };
  const inSlot = (j) => {
    const a = path[j];
    const b = path[j + 1];
    if (a.run !== 'front' || b.run !== 'front') return false;
    const m = Math.abs((a.x + b.x) / 2);
    return m > SLOT.x0 && m < SLOT.x1;
  };
  const bar = barSoup(path, profileAt, { breaks: [], hole: (i, j) => i >= iTop && i < iBot && inSlot(j) });

  // parking lamps in their pockets
  const lens = [];
  const silver = [];
  const dark = [];
  const bright = [];
  for (const s of [1, -1]) {
    const xm = (s * (SLOT.x0 + SLOT.x1)) / 2;
    const w = SLOT.x1 - SLOT.x0;
    const zAt = (v) => {
      const flat = half - radius;
      const t = (v - SLOT.v0) / (SLOT.v1 - SLOT.v0);
      return zFace - bow * (xm / flat) ** 2 + SLOT.u0 + (SLOT.u1 - SLOT.u0) * t;
    };
    const yc = y + (SLOT.v0 + SLOT.v1) / 2;
    const h = SLOT.v0 - SLOT.v1;
    const zc = zAt((SLOT.v0 + SLOT.v1) / 2);
    const tilt = Math.atan2(zAt(SLOT.v1) - zAt(SLOT.v0), h);
    dark.push(place(box(w + 0.03, h + 0.03, 0.03, 0, 1), { pos: [xm, yc, zc - 0.031], rot: [tilt, 0, 0] }));
    // a clear lens before a small bright reflector
    lens.push(place(new THREE.PlaneGeometry(w - 0.004, h - 0.004, 4, 2), { pos: [xm, yc, zc - 0.007], rot: [tilt, 0, 0] }));
    silver.push(place(box(w - 0.006, h - 0.006, 0.004), { pos: [xm, yc, zc - 0.0125], rot: [tilt, 0, 0] }));
    // the pressed edge of the pocket
    const ring = [];
    const hw = w / 2 + 0.002;
    const hh = h / 2 + 0.002;
    const rc = 0.01;
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * Math.PI * 2;
      const cx = Math.cos(a);
      const sy = Math.sin(a);
      const px = Math.sign(cx) * (hw - rc) + rc * cx;
      const py = Math.sign(sy) * (hh - rc) + rc * sy;
      ring.push({ p: V3(xm + px, yc + py * Math.cos(tilt), zc + 0.001 - py * Math.sin(tilt)), u: V3(cx, sy, 0).normalize(), v: V3(0, Math.sin(tilt), Math.cos(tilt)) });
    }
    bright.push(
      sweep(
        ring,
        [
          [-0.003, -0.014],
          [-0.0025, -0.002],
          [0.0, 0.0012],
          [0.004, 0.0004],
          [0.004, -0.004],
        ],
        { closedPath: true, creaseAngle: 40 },
      ),
    );
  }
  // upright guards either side of the plate: slim and hardly taller than the blade, a rubber
  // strip down the front (in the photo they read as two dark upright bars)
  const rubber = [];
  for (const s of [1, -1]) {
    const lean = -0.1;
    bright.push(place(box(0.042, 0.166, 0.07, 0.012, 3), { pos: [s * GUARD_X, y + 0.012, zFace - 0.002], rot: [lean, 0, 0] }));
    rubber.push(place(box(0.024, 0.128, 0.012, 0.005, 2), { pos: [s * GUARD_X, y + 0.01, zFace + 0.0325], rot: [lean, 0, 0] }));
  }
  return { bar, lens, silver, dark: merge(dark), bright: merge(bright), rubber: merge(rubber) };
}

const REAR_POCKET = -0.006; // floor of the plate's pocket in the rear bumper, measured from its face line

function rearBumper() {
  const y = 0.528;
  const zFace = -2.796;
  const half = 0.955;
  const path = barPath({ half, zFace, zEnd: -2.47, bow: 0.02, radius: 0.075, sgn: -1, y, xs: [0.172, 0.2] });
  // a deep bar: the plate stands in a pocket pressed into the middle of its face
  const base = [
    [-0.13, 0.066],
    [-0.035, 0.075],
    [-0.01, 0.073],
    [0.003, 0.063],
    [0.009, 0.042],
    [0.012, 0.022],
    [0.0065, 0.012],
    [0.004, -0.03],
    [-0.001, -0.072],
    [-0.01, -0.097],
    [-0.03, -0.111],
    [-0.075, -0.116],
  ];
  const sm = smoothProfile(base, 3, [0, 5, 6, 11]);
  const profileAt = (f) => {
    const deep = f.run === 'front' ? Math.min(1, (half - 0.075 - Math.abs(f.x)) / 0.08) : 0;
    const c = f.run === 'front' ? 1 - Math.min(1, Math.max(0, (Math.abs(f.x) - 0.172) / 0.028)) : 0;
    const pocket = c * c * (3 - 2 * c);
    return sm.pts.map(([u, v], i) => {
      if (i === 0) return [-0.05 - 0.08 * Math.max(0, deep), v];
      // (its floor is upright: deepest under the brow, running out towards the lower edge)
      if (i >= sm.index(3) && i <= sm.index(9)) return [u + (Math.min(u, REAR_POCKET) - u) * pocket, v];
      return [u, v];
    });
  };
  return barSoup(path, profileAt, { breaks: [sm.index(5), sm.index(6)] });
}

/** Painted panel under a bumper, rolled under the car. */
function valance(front) {
  const path = front
    ? barPath({ half: 0.9, zFace: 2.262, zEnd: 1.9, bow: 0.012, radius: 0.1, sgn: 1, y: 0 })
    : barPath({ half: 0.872, zFace: -2.725, zEnd: -2.56, bow: 0.012, radius: 0.09, sgn: -1, y: 0 });
  const base = front
    ? [
        [-0.012, 0.47],
        [0.0, 0.42],
        [0.002, 0.37],
        [-0.004, 0.335],
        [-0.02, 0.31],
        [-0.06, 0.297],
        [-0.09, 0.295],
      ]
    : [
        [-0.012, 0.56],
        [0.0, 0.5],
        [0.002, 0.455],
        [-0.006, 0.42],
        [-0.03, 0.4],
        [-0.075, 0.396],
        [-0.088, 0.4],
      ];
  const sm = smoothProfile(base, 3, [0, 6]);
  // (the front one stands in the shade of the deep bumper before it)
  return barSoup(path, () => sm.pts, { names: ['ao', 'stripe'], attrs: (i) => ({ ao: front ? 0.4 : 0.55 + 0.4 * Math.min(1, i / 9), stripe: 0.2 }), cap: false });
}

/**
 * Painted panel that slopes out from under the grille's sill to the bumper: it shows as the strip
 * of body colour between the two.
 */
function nosePanel(end) {
  const zs = end.mouth[0][2];
  const y0 = end.panY;
  const X = 0.9;
  const n = 48;
  // [forward of the sill, below it]
  const prof = [
    [-0.006, -0.008],
    [0.002, -0.014],
    [0.012, -0.026],
    [0.024, -0.042],
    [0.033, -0.056],
    [0.036, -0.066],
    [0.036, -0.09],
  ];
  const rows = prof.map(([u, v]) => {
    const row = [];
    for (let i = 0; i <= n; i++) {
      const x = X * (1 - (2 * i) / n);
      const t = Math.min(1, Math.max(0, (Math.abs(x) - 0.76) / 0.14));
      const e = 1 - t * t * (3 - 2 * t);
      row.push([x, y0 + v, zs + (u > 0 ? u * e : u) - (1 - e) * 0.004]);
    }
    return row;
  });
  let soup = gridSoup(rows, { names: ['ao', 'stripe'], attrs: (i) => ({ ao: 1 - 0.06 * i, stripe: 0.2 }) });
  const probe = 2 * (n + 1) + n / 2;
  if (soup.nrm[probe * 3 + 2] < 0) soup = soup.flip();
  return soup;
}

// ---- the cavities at both ends ----------------------------------------------------------------

/** Bright frame round the mouth of a cavity. */
function surround(end, dir, profile) {
  const L = end.mouth;
  const loop = [...L, ...L.slice(0, -1).reverse().map(([x, y, z]) => [-x, y, z])];
  const a = loop[loop.length - 1];
  const b = loop[0];
  for (let k = 1; k < 24; k++) loop.push(lerp3(a, b, k / 24));
  const pts = resampleLoop(roundLoop(loop, 0.024), 0.011);
  const c = pts.reduce((s, p) => add(s, p), [0, 0, 0]).map((v) => v / pts.length);
  const n = pts.length;
  const path = pts.map((p, i) => {
    const t = unit(sub(pts[(i + 1) % n], pts[(i - 1 + n) % n]));
    const v = perp([0, 0, dir], t);
    let u = unit(cross(t, v));
    if (dot(u, sub(p, c)) < 0) u = mul(u, -1);
    return { p: V(p), u: V(u), v: V(v) };
  });
  const g = sweep(path, profile, { closedPath: true, creaseAngle: 48 });
  return faceOutward(g, (q) => V3(q.x * 0.2, (q.y - c[1]) * 0.6, dir));
}

/**
 * Bright frame of the grille: a rounded lip on the mouth of the cavity, from which a bevel
 * runs in and back to the blades: broad under the hood's lip and along the sill, slim up the sides.
 */
function grilleFrame(end, sheetZ) {
  const L = end.mouth;
  const loop = [...L, ...L.slice(0, -1).reverse().map(([x, y, z]) => [-x, y, z])];
  const a = loop[loop.length - 1];
  const b = loop[0];
  for (let k = 1; k < 24; k++) loop.push(lerp3(a, b, k / 24));
  const pts = resampleLoop(roundLoop(loop, 0.024), 0.011);
  const c = pts.reduce((s, p) => add(s, p), [0, 0, 0]).map((v) => v / pts.length);
  const n = pts.length;
  const sm = (lo, hi, x) => {
    const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
    return t * t * (3 - 2 * t);
  };
  const rows = [];
  for (let k = 0; k < 9; k++) rows.push([]);
  pts.forEach((p, i) => {
    const t = unit(sub(pts[(i + 1) % n], pts[(i - 1 + n) % n]));
    const v = perp([0, 0, 1], t);
    let u = unit(cross(t, v));
    if (dot(u, sub(p, c)) < 0) u = mul(u, -1);
    const top = sm(0.45, 0.85, u[1]);
    const bottom = sm(0.45, 0.85, -u[1]);
    // Three sections, blended round the mouth: slim up the sides; along the sill a crowned bevel
    // that runs in and back to the blades (a flat one would flash from end to end when the sun
    // finds it); under the hood's lip a brow that stands out and catches the sky.
    const side = 1 - top - bottom;
    const reach = 0.0068 * side + 0.02 * top + 0.0205 * bottom;
    const d = Math.max(0.012, p[2] - sheetZ(p[1] - u[1] * reach) - 0.0015);
    const SIDE = [
      [0.0105, -0.004],
      [0.0105, 0.003],
      [0.0072, 0.0072],
      [0.001, 0.0088],
      [-0.0042, 0.0066],
      [-0.0068, 0.0012],
      [-0.0068, -d / 3],
      [-0.0068, (-2 * d) / 3],
      [-0.0068, -d],
    ];
    const SILL = [
      ...SIDE.slice(0, 6),
      [-0.0068 - 0.0137 * 0.33 + 0.0022, 0.0012 - (d + 0.0012) * 0.33 + 0.0022],
      [-0.0068 - 0.0137 * 0.67 + 0.0022, 0.0012 - (d + 0.0012) * 0.67 + 0.0022],
      [-0.0205, -d],
    ];
    const BROW = [
      [0.0105, -0.004],
      [0.0105, 0.003],
      [0.008, 0.0072],
      [0.001, 0.0102],
      [-0.007, 0.0128],
      [-0.0135, 0.0136],
      [-0.0178, 0.0112],
      [-0.0193, 0.0055],
      [-0.02, -d],
    ];
    const profile = SIDE.map((q, k) => [q[0] * side + BROW[k][0] * top + SILL[k][0] * bottom, q[1] * side + BROW[k][1] * top + SILL[k][1] * bottom]);
    profile.forEach(([pu, pv], k) => rows[k].push(madd(madd(p, u, pu), v, pv)));
  });
  let soup = gridSoup(rows, { closed: true });
  // facing outwards: the rounded lip (row 3) must look forward
  const probe = 3 * n + Math.floor(n / 3);
  if (soup.nrm[probe * 3 + 2] < 0) soup = soup.flip();
  return soup;
}
const FRAME_REAR = [
  [0.0105, -0.004],
  [0.0105, 0.0025],
  [0.007, 0.0062],
  [0.001, 0.007],
  [-0.003, 0.005],
  [-0.0045, 0.0005],
  [-0.0045, -0.03],
];

/** Half width of a cavity's mouth at height y. */
function mouthX(end, y) {
  const L = end.mouth;
  for (let i = 0; i + 1 < L.length; i++) {
    if (L[i + 1][1] >= y && L[i][1] <= y && L[i + 1][1] > L[i][1]) {
      const t = (y - L[i][1]) / (L[i + 1][1] - L[i][1]);
      return L[i][0] + (L[i + 1][0] - L[i][0]) * t;
    }
  }
  return L[0][0];
}

function grille(end) {
  const g = DIM.grille;
  const parts = { grilleBar: [], chrome: [], headlamp: [], lampGlow: [], reflector: [], blackTrim: [], aluminium: [] };
  const tilt = Math.atan(0.05);
  const zAt = (y) => end.back(y);
  const y0 = end.panY + 0.01;
  // the grille itself is one sheet (a little larger than the opening): its fine upright
  // bars are drawn by the material, which can fade them out before they shimmer
  // (cut to the outline of the mouth: a plain rectangle would stick its upper corners out
  // through the fenders, which lean in under the shoulder)
  {
    const L = end.mouth;
    const loop = [...L, ...L.slice(0, -1).reverse().map(([x, y, z]) => [-x, y, z])];
    const yc = (end.panY + end.lipY(0)) / 2;
    const outer = loop.map(([x, y]) => {
      const d = Math.hypot(x, y - yc) || 1;
      const X = x + (0.0006 * x) / d;
      const Y = y + (0.0006 * (y - yc)) / d;
      return [X, Y, zAt(Y) + 0.012];
    });
    const hub = loop.map(([x, y]) => {
      const Y = yc + (y - yc) * 0.002;
      return [x * 0.002, Y, zAt(Y) + 0.012];
    });
    let sheet = gridSoup([outer, hub], { closed: true });
    if (sheet.nrm[2] < 0) sheet = sheet.flip();
    parts.grilleBar.push(sheet);
  }
  // the centre divider: a slim upright prow of the same bright metal as the blades (the car in
  // the photo has no painted divider)
  {
    const shape = [
      [-0.0125, -0.004],
      [-0.0118, 0.009],
      [-0.0085, 0.017],
      [-0.0035, 0.0212],
      [0, 0.022],
      [0.0035, 0.0212],
      [0.0085, 0.017],
      [0.0118, 0.009],
      [0.0125, -0.004],
    ];
    const ya = y0 - 0.02;
    const yb = end.lipY(0) + 0.008;
    const path = [ya, yb].map((yy) => ({ p: V3(0, yy, zAt(yy) + 0.008), u: V3(1, 0, 0), v: V3(0, -Math.sin(tilt), Math.cos(tilt)) }));
    parts.aluminium.push(faceOutward(sweep(path, shape, { creaseAngle: 30 }), () => V3(0, 0, 1)));
  }
  // four sealed-beam lamps in their bezels
  for (const s of [1, -1]) {
    for (const ax of g.lampX) {
      // (the wall of blades has a hole behind each lamp, cut by its material: the bowl reaches
      // back through it nearly to the back of the mouth, and the bezel stands low)
      const at = { pos: [s * ax, g.lampY, zAt(g.lampY) + 0.02] };
      // bezel: a broad bright ring standing proud of the grille. Its face is gently crowned and
      // falls away outwards, so the upper arc shows the sky above the horizon and the lower one
      // the road: at a distance that is what makes it read as a bright ring.
      parts.chrome.push(
        place(
          latheZ(
            [
              [-0.012, 0.0875],
              [0.0, 0.0862],
              [0.006, 0.085],
              [0.0105, 0.0828],
              [0.0125, 0.08],
              [0.0118, 0.0778],
              [0.009, 0.0766],
              [-0.006, 0.0762],
            ],
            56,
            48,
          ),
          at,
        ),
      );
      // the dark seam between the ring and the glass
      parts.blackTrim.push(
        place(
          latheZ(
            [
              [-0.004, 0.0764],
              [-0.004, 0.069],
            ],
            44,
          ),
          at,
        ),
      );
      // The silvered bowl behind the lens. A real one is deeper still and shows the eye mostly
      // itself; what the game can mirror is the world around the car, so the bowl is a dish: its
      // upper half then shows the road ahead and its lower half the sky, with the horizon as a
      // band between them, which is how a sealed beam looks from a few steps away.
      const bowl = [];
      const R0 = 0.07;
      const dish = (r) => 0.002 - 0.022 * (1 - (r / R0) ** 2);
      for (let i = 0; i <= 16; i++) {
        const r = R0 * (1 - i / 16);
        bowl.push([dish(r), r]);
      }
      parts.reflector.push(place(latheZ(bowl, 44), at));
      // the bulb's shield, a dot deep in the middle of it
      parts.lampGlow.push(place(new THREE.SphereGeometry(0.0085, 14, 8), { pos: [s * ax, g.lampY, at.pos[2] - 0.0135], scale: [1, 1, 0.55] }));
      // domed glass lens, with uv for the fluting
      const lens = [];
      for (let i = 0; i <= 10; i++) {
        const r = R0 * (1 - i / 10);
        lens.push([0.0035 + 0.013 * (1 - (r / R0) ** 2), r]);
      }
      const glass = latheZ(lens, 48);
      const uv = glass.attributes.uv;
      const pos = glass.attributes.position;
      for (let i = 0; i < pos.count; i++) uv.setXY(i, 0.5 + pos.getX(i) / 0.149, 0.5 + pos.getY(i) / 0.149);
      parts.headlamp.push(place(glass, at));
    }
  }
  return parts;
}

/** A bright bezel round a rounded rectangle on the tail (which faces -z): the path is the edge of its opening. */
function tailBezel(cx, cy, hw, hh, z, profile, rc = 0.012) {
  const ring = [];
  const N = 48;
  for (let k = 0; k < N; k++) {
    const a = -(k / N) * Math.PI * 2;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    ring.push({ p: V3(cx + Math.sign(c) * (hw - rc) + rc * c, cy + Math.sign(sn) * (hh - rc) + rc * sn, z), u: V3(c, sn, 0), v: V3(0, 0, -1) });
  }
  return sweep(ring, profile, { closedPath: true, creaseAngle: 40 });
}

function tailPanel(end) {
  const parts = { chrome: [], lampRed: [], lampWhite: [], aluminium: [], blackTrim: [] };
  const zAt = (y) => end.back(y);
  const y0 = end.panY + 0.012;
  const y1 = end.yTop - 0.012;
  const yc = (y0 + y1) / 2;
  const h = y1 - y0;
  const xMax = mouthX(end, yc) - 0.016;
  const zc = zAt(yc);
  const rot = [Math.atan(0.03), 0, 0];
  const X0 = 0.362; // half width of the finish panel on the deck lid
  // [out from the opening, towards the eye]: a deep bezel, the lenses sit well back in it
  const deep = [
    [-0.004, -0.014],
    [-0.0032, 0.011],
    [-0.0005, 0.0162],
    [0.0055, 0.018],
    [0.0105, 0.0158],
    [0.013, 0.009],
    [0.013, -0.014],
  ];
  const slim = [
    [-0.002, -0.006],
    [-0.0015, 0.004],
    [0.0015, 0.007],
    [0.005, 0.006],
    [0.0065, 0.002],
    [0.0065, -0.006],
  ];
  const zLens = zc - 0.012;
  for (const s of [1, -1]) {
    // one lamp unit a side: two red sections outboard, the clear reversing lamp inboard
    const xa = X0 + 0.02;
    const xb = xMax - 0.013;
    const w = xb - xa;
    const xm = (s * (xa + xb)) / 2;
    const hh = h / 2 - 0.014;
    parts.chrome.push(tailBezel(xm, yc, w / 2, hh, zLens, deep));
    const wClear = 0.07;
    const bar = 0.008;
    const wRed = (w - wClear - 2 * bar) / 2;
    // (each lens carries its own coordinates, -1..1 from its middle, for the glow of the bulb behind it)
    const lensAt = (x, wide) => {
      const g = place(box(wide + 0.004, 2 * hh + 0.004, 0.012, 0.003, 1), { pos: [s * x, yc, zLens + 0.005], rot });
      const p = g.attributes.position;
      const uv = new Float32Array(p.count * 2);
      for (let i = 0; i < p.count; i++) {
        uv[2 * i] = (p.getX(i) - s * x) / (wide / 2);
        uv[2 * i + 1] = (p.getY(i) - yc) / hh;
      }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      return g;
    };
    parts.lampWhite.push(lensAt(xa + wClear / 2, wClear));
    for (const k of [0, 1]) parts.lampRed.push(lensAt(xa + wClear + bar + wRed / 2 + k * (wRed + bar), wRed));
    for (const x of [xa + wClear + bar / 2, xa + wClear + bar + wRed + bar / 2]) parts.chrome.push(place(box(bar, 2 * hh + 0.004, 0.022, 0.0025, 1), { pos: [s * x, yc, zLens - 0.001], rot }));
    // the dark pocket the unit sits in
    parts.blackTrim.push(place(box(w + 0.04, h + 0.01, 0.006), { pos: [xm, yc, zLens + 0.014], rot }));
  }
  // the finish panel between the lamps: ribbed satin metal in a slim bright frame, DODGE across it
  parts.aluminium.push(place(box(2 * X0 - 0.004, h - 0.012, 0.008), { pos: [0, yc, zc - 0.004], rot }));
  parts.chrome.push(tailBezel(0, yc, X0 - 0.008, h / 2 - 0.014, zc - 0.008, slim, 0.008));
  const ribs = 13;
  for (let i = 0; i < ribs; i++) {
    const y = y0 + 0.02 + ((h - 0.04) * i) / (ribs - 1);
    parts.blackTrim.push(place(box(2 * X0 - 0.03, 0.0042, 0.003), { pos: [0, y, zAt(y) - 0.0088], rot }));
  }
  parts.chrome.push(
    lettering('DODGE', 0.04, 0.052, (a, b) => ({ p: V3(-a, yc + 0.014 + b, zAt(yc + 0.014 + b) - 0.0115), right: V3(-1, 0, 0), up: V3(0, 1, 0), n: V3(0, 0, -1) }), 0.004),
  );
  // trunk lock under the letters
  parts.chrome.push(place(new THREE.CylinderGeometry(0.013, 0.015, 0.012, 20).rotateX(Math.PI / 2), { pos: [0, yc - 0.048, zAt(yc - 0.048) - 0.013] }));
  return parts;
}

function exhaust() {
  const chrome = [];
  const dark = [];
  for (const s of [1, -1]) {
    // a plated tip with a rolled lip, thick enough to read as a ring from the chase camera
    const tip = latheZ(
      [
        [-0.03, 0.0285],
        [-0.005, 0.0285],
        [-0.0008, 0.0303],
        [0.0012, 0.0338],
        [0.0, 0.0373],
        [-0.004, 0.0392],
        [-0.011, 0.0386],
        [-0.022, 0.0362],
        [-0.04, 0.0345],
        [-0.22, 0.0335],
      ],
      28,
    );
    tip.rotateY(Math.PI);
    tip.translate(s * 0.47, 0.342, -2.8);
    chrome.push(tip);
    const inner = new THREE.CylinderGeometry(0.0287, 0.0287, 0.2, 18, 1, true);
    inner.rotateX(Math.PI / 2);
    inner.translate(s * 0.47, 0.342, -2.675);
    inner.index.array.reverse();
    dark.push(inner);
    const pipe = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([V3(s * 0.47, 0.335, -2.6), V3(s * 0.45, 0.34, -1.95), V3(s * 0.38, 0.45, -1.5), V3(s * 0.31, 0.3, -0.95), V3(s * 0.27, 0.275, 1.0)]),
      28,
      0.027,
      10,
    );
    dark.push(pipe);
    const muffler = new THREE.CylinderGeometry(0.075, 0.075, 0.55, 14);
    muffler.rotateX(Math.PI / 2);
    muffler.scale(1.3, 0.72, 1);
    muffler.translate(s * 0.34, 0.3, -0.5);
    dark.push(muffler);
  }
  return { chrome: merge(chrome), dark: merge(dark) };
}

function underside() {
  const list = [];
  const R = DIM.tireR;
  // rear axle with differential, leaf springs, driveshaft
  const axle = new THREE.CylinderGeometry(0.04, 0.04, 1.36, 14);
  axle.rotateZ(Math.PI / 2);
  axle.translate(0, R, DIM.axleR);
  list.push(axle);
  list.push(new THREE.SphereGeometry(0.135, 18, 14).scale(1, 0.95, 1.05).translate(0.02, R, DIM.axleR));
  const shaft = new THREE.CylinderGeometry(0.035, 0.035, 1.55, 12);
  shaft.rotateX(Math.PI / 2);
  shaft.translate(0, 0.325, DIM.axleR + 0.87);
  list.push(shaft);
  for (const s of [1, -1]) {
    // leaf springs with their shackles
    const leaf = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V3(s * 0.56, 0.36, DIM.axleR + 0.68), V3(s * 0.56, 0.285, DIM.axleR), V3(s * 0.56, 0.37, DIM.axleR - 0.72)]), 14, 0.02, 6);
    leaf.scale(1, 1, 1);
    list.push(leaf);
    list.push(place(box(0.07, 0.03, 0.1), { pos: [s * 0.56, 0.3, DIM.axleR] }));
    // rear shock absorbers
    const shock = new THREE.CylinderGeometry(0.022, 0.026, 0.4, 10);
    shock.rotateZ(s * 0.35);
    shock.translate(s * 0.46, 0.5, DIM.axleR - 0.09);
    list.push(shock);
    // front: lower control arm, strut rod, shock, tie rod, anti-roll bar link
    const arm = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V3(s * 0.3, 0.29, DIM.axleF - 0.02), V3(s * 0.52, 0.27, DIM.axleF), V3(s * 0.68, 0.265, DIM.axleF)]), 8, 0.026, 8);
    list.push(arm);
    const strut = new THREE.CylinderGeometry(0.012, 0.012, 0.55, 8);
    strut.rotateX(Math.PI / 2);
    strut.rotateY(s * 0.5);
    strut.translate(s * 0.53, 0.275, DIM.axleF + 0.24);
    list.push(strut);
    const fshock = new THREE.CylinderGeometry(0.024, 0.028, 0.36, 10);
    fshock.rotateZ(s * 0.18);
    fshock.translate(s * 0.6, 0.47, DIM.axleF);
    list.push(fshock);
    const upper = place(box(0.2, 0.025, 0.22, 0.008, 1), { pos: [s * 0.6, 0.6, DIM.axleF], rot: [0, 0, s * 0.1] });
    list.push(upper);
    const tie = new THREE.CylinderGeometry(0.011, 0.011, 0.4, 8);
    tie.rotateZ(Math.PI / 2);
    tie.translate(s * 0.48, 0.31, DIM.axleF - 0.14);
    list.push(tie);
    // torsion bar running back from the lower arm
    const bar = new THREE.CylinderGeometry(0.014, 0.014, 1.0, 8);
    bar.rotateX(Math.PI / 2);
    bar.translate(s * 0.31, 0.295, DIM.axleF - 0.52);
    list.push(bar);
  }
  // steering centre link and anti-roll bar
  const link = new THREE.CylinderGeometry(0.012, 0.012, 0.6, 8);
  link.rotateZ(Math.PI / 2);
  link.translate(0, 0.32, DIM.axleF - 0.14);
  list.push(link);
  const roll = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V3(0.6, 0.28, DIM.axleF + 0.05), V3(0.52, 0.3, DIM.axleF + 0.3), V3(0, 0.31, DIM.axleF + 0.33), V3(-0.52, 0.3, DIM.axleF + 0.3), V3(-0.6, 0.28, DIM.axleF + 0.05)]), 24, 0.011, 8);
  list.push(roll);
  // cross member, engine sump, gearbox, fuel tank
  list.push(place(box(0.9, 0.07, 0.16, 0.02, 2), { pos: [0, 0.29, DIM.axleF - 0.02] }));
  list.push(place(box(0.3, 0.14, 0.46, 0.035, 2), { pos: [0, 0.245, 1.25] }));
  list.push(place(box(0.26, 0.2, 0.62, 0.06, 2), { pos: [0, 0.3, 0.55] }));
  list.push(place(box(0.92, 0.15, 0.6, 0.04, 2), { pos: [0, 0.38, -2.22] }));
  return merge(list);
}

function plates(zFront, zRear) {
  // Swiss-size front plate in the pocket of the bumper's lower face, as on the car in the photo
  const front = new THREE.PlaneGeometry(0.3, 0.08);
  place(front, { pos: [0, 0.428, zFront + 0.0102], rot: [-0.12, 0, 0] });
  const rear = new THREE.PlaneGeometry(0.3, 0.16);
  place(rear, { pos: [0, 0.508, zRear - 0.0052], rot: [0, Math.PI, 0] });
  const holders = merge([
    place(box(0.316, 0.094, 0.008, 0.003, 1), { pos: [0, 0.428, zFront + 0.005], rot: [-0.12, 0, 0] }),
    place(box(0.312, 0.172, 0.008, 0.003, 1), { pos: [0, 0.508, zRear] }),
  ]);
  const bracket = merge([place(box(0.05, 0.05, 0.03), { pos: [0.09, 0.428, zFront - 0.03] }), place(box(0.05, 0.05, 0.03), { pos: [-0.09, 0.428, zFront - 0.03] })]);
  return { front, rear, holders, bracket };
}

function badges(front, rear) {
  // "R/T" in the grille on the driver's side
  const g = new THREE.PlaneGeometry(0.128, 0.061);
  g.translate(0.385, DIM.grille.lampY + 0.002, front.back(DIM.grille.lampY) + 0.0162);
  // on the rear quarters, above the wheels
  const list = [];
  for (const s of [1, -1]) {
    const z = -1.42;
    const y = S.shoulderY(z) - 0.118;
    const x = skinX(y, z);
    const n = sideNormal(y, z);
    const q = new THREE.PlaneGeometry(0.096, 0.045);
    const right = V3(0, 0, -s);
    const up = V3(n.x * s, n.y, n.z).cross(right).normalize().multiplyScalar(-1);
    q.applyMatrix4(new THREE.Matrix4().makeBasis(right, up.y < 0 ? up.negate() : up, V3(n.x * s, n.y, n.z)));
    q.translate(s * (x + 0.0022), y, z);
    list.push(q);
  }
  // and on the finish panel of the deck lid, at its right end
  const t = new THREE.PlaneGeometry(0.084, 0.039);
  t.rotateY(Math.PI);
  {
    const y = (rear.panY + rear.yTop) / 2 - 0.042;
    t.translate(-0.285, y, rear.back(y) - 0.0125);
  }
  list.push(t);
  return { grille: g, body: merge(list) };
}

export function buildExterior({ front, rear }, log = () => {}) {
  const out = [];
  const arrays = (g) => (g instanceof Soup ? g.geo() : toArrays(g));
  const join = (list, names = []) => {
    const s = new Soup(names);
    for (const g of list) s.append(g instanceof Soup ? g : soupFrom(g, names));
    return s;
  };
  const add2 = (name, material, g) => out.push({ name, material, node: 'body', geo: arrays(g) });

  const gr = grille(front);
  const tp = tailPanel(rear);
  const fb = frontBumper();
  const wp = wipers();
  const hl = hoodLouvers();
  const ex = exhaust();
  const pl = plates(2.3814, -2.795);
  add2('trim_antenna', 'antenna', antennaMast());
  const bd = badges(front, rear);
  log('  ends');

  add2(
    'trim_chrome',
    'chrome',
    join([
      surround(rear, -1, FRAME_REAR),
      fb.bar,
      fb.bright,
      rearBumper(),
      ...tp.chrome,
      doorHandles(),
      mirror(),
      antenna(),
      fuelCap(),
      wp.chrome,
      hoodLetters(),
      hl.bright,
      ex.chrome,
      pl.holders,
    ]),
  );
  // the slim mouldings are polished stainless steel: a softer mirror than the plating, which
  // also keeps the reflection in so narrow a strip from breaking up
  add2('trim_stainless', 'stainless', join([...windowReveals(), ...dripRails(), ...ventWindows(), ...wheelLips()]));
  log('  bright trim');
  // (what sits in the mouth of the nose has a material of its own: the sun does not reach in there from behind)
  add2('trim_nose', 'chromeNose', join([grilleFrame(front, (y) => front.back(y) + 0.012), ...gr.chrome, ...gr.aluminium]));
  add2('trim_aluminium', 'aluminium', join([...sillMouldings(), ...tp.aluminium]));
  add2('grille_bars', 'grilleBar', join(gr.grilleBar));
  add2('trim_black', 'blackTrim', join([...gr.blackTrim, ...tp.blackTrim, wp.black, hl.dark, fb.dark, fb.rubber, cowlVents(), pl.bracket]));
  add2('valances', 'paint', join([valance(true), valance(false), nosePanel(front)], ['ao', 'stripe']));
  add2('underside', 'underbody', join([underside(), ex.dark]));
  add2('headlamp_lens', 'headlamp', merge([...gr.headlamp, ...fb.lens]));
  add2('headlamp_glow', 'lampGlow', join(gr.lampGlow));
  add2('headlamp_reflector', 'reflector', join([...gr.reflector, ...fb.silver]));
  add2('lamp_tail', 'lampRed', merge(tp.lampRed));
  add2('lamp_reverse', 'lampWhite', merge(tp.lampWhite));
  add2('plate_front', 'plateFront', pl.front);
  add2('plate_rear', 'plateRear', pl.rear);
  add2('badge_grille', 'badgeRT', bd.grille);
  add2('badge_body', 'badgeRT', bd.body);
  return out;
}

/** Points the game needs to know about. */
export function anchors(front, rear) {
  const g = DIM.grille;
  const zl = front.back(g.lampY) + 0.04;
  return {
    headlamps: g.lampX.flatMap((ax) => [
      [ax, g.lampY, zl],
      [-ax, g.lampY, zl],
    ]),
    tailLamps: [
      [0.62, DIM.tailPanel.y, rear.back(DIM.tailPanel.y) - 0.03],
      [-0.62, DIM.tailPanel.y, rear.back(DIM.tailPanel.y) - 0.03],
    ],
    exhausts: [
      [0.47, 0.335, -2.79],
      [-0.47, 0.335, -2.79],
    ],
  };
}
