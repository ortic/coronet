// Magnum 500 road wheel with a red-line tire. Built around the x axis with the
// outer face towards +x; the game places four copies.
import { THREE, latheX, merge, toArrays } from '../lib/geo.mjs';
import { sstep } from '../lib/sdf.mjs';
import { DIM } from './shape.mjs';

// ---- tyre -----------------------------------------------------------------------------------
// The outer wall from the bead up to the edge of the tread, as (offset along the axle, radius):
// it leaves the rim behind the flange, swells to the full width of the section a little below
// the middle and comes back in over a rounded shoulder.
const WALL = [
  [0.082, 0.195],
  [0.09, 0.203],
  [0.0965, 0.2125],
  [0.1035, 0.232],
  [0.1075, 0.258],
  [0.1058, 0.285],
  [0.0985, 0.308],
  [0.0885, 0.3225],
  [0.079, 0.3298],
  [0.0715, 0.3322],
];
const TREAD_HALF = WALL[WALL.length - 1][0];
const crown = (a) => DIM.tireR - (DIM.tireR - WALL[WALL.length - 1][1]) * (a / TREAD_HALF) ** 2;

/** Points along a smooth curve through `pts`, `per` to each span. */
function through(pts, per) {
  const out = [];
  const n = pts.length;
  for (let i = 0; i + 1 < n; i++) {
    const P = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(n - 1, i + 2)]];
    for (let k = 0; k < per; k++) {
      const f = k / per;
      const c = (j) => 0.5 * (2 * P[1][j] + (-P[0][j] + P[2][j]) * f + (2 * P[0][j] - 5 * P[1][j] + 4 * P[2][j] - P[3][j]) * f * f + (-P[0][j] + 3 * P[1][j] - 3 * P[2][j] + P[3][j]) * f * f * f);
      out.push([c(0), c(1)]);
    }
  }
  out.push(pts[n - 1]);
  return out;
}

function tire() {
  const outer = through(WALL, 3);
  const inner = through(WALL, 1); // the wall that faces the car is hardly ever seen
  const pts = inner.map(([a, r]) => [-a, r]);
  // six grooves run round the tread
  for (const g of [-0.0605, -0.0375, -0.0125, 0.0125, 0.0375, 0.0605]) {
    const w = 0.003;
    pts.push([g - w, crown(g - w)], [g - w + 0.0009, crown(g) - 0.0075], [g + w - 0.0009, crown(g) - 0.0075], [g + w, crown(g + w)]);
  }
  for (let i = outer.length - 1; i >= 0; i--) pts.push(outer[i]);
  return latheX(pts, 72, 34);
}

// ---- wheel ----------------------------------------------------------------------------------

/** The flange of the steel rim, where the tyre sits: only its rolled lip shows. */
function rim() {
  return latheX(
    [
      [0.084, 0.1985],
      [0.0925, 0.203],
      [0.0975, 0.2072],
      [0.1003, 0.2078],
      [0.1012, 0.2055],
      [0.0998, 0.2022],
    ],
    72,
    50,
  );
}

/**
 * The bright trim ring pressed onto the rim: a rolled bead at the lip, a step, and a broad hollow
 * band that runs in and down to the centre of the wheel.
 */
function trimRing() {
  return latheX(
    through(
      [
        [0.0998, 0.2022],
        [0.0992, 0.1992],
        [0.0965, 0.1962],
        [0.0925, 0.1946],
        [0.09, 0.1926],
        [0.0868, 0.1884],
        [0.0812, 0.1818],
        [0.0752, 0.1752],
        [0.0702, 0.1702],
        [0.0668, 0.1676],
        [0.0648, 0.1668],
      ],
      3,
    ).concat([[0.054, 0.1666]]),
    96,
    40,
  );
}

const FACE_R = 0.1665;
// Height of the chrome spokes and hub above the axle plane.
const spokeTop = (r) => 0.0855 - 0.031 * sstep(0.03, 0.167, r);
const POCKET = 0.022; // depth of the black pockets between the spokes
const NUT_R = 0.0572;

/**
 * The stamped centre of the wheel: five chrome spokes with a ridge down the middle, the pockets
 * between them painted black and cut through near the rim. `ao` says what a point is: 1 chrome,
 * about a third black paint, 0 a hole.
 */
function face() {
  const NT = 240;
  const NR = 44;
  const pos = [];
  const mask = [];
  const sector = (Math.PI * 2) / 5;
  for (let j = 0; j <= NR; j++) {
    const r = Math.max(0.0004, (FACE_R * j) / NR);
    for (let i = 0; i <= NT; i++) {
      const th = (i / NT) * Math.PI * 2;
      // angle to the nearest of the five spokes, and how far that is across
      const off = sector / 2 - Math.abs((((th % sector) + sector) % sector) - sector / 2);
      const across = r * Math.sin(off);
      // the spokes widen towards the rim
      const half = 0.0098 + 0.0098 * sstep(0.045, 0.152, r);
      const spoke = 1 - sstep(half - 0.0032, half + 0.0032, across);
      const hub = 1 - sstep(0.035, 0.042, r);
      const hoop = sstep(0.1455, 0.1525, r);
      const s = Math.max(spoke, hub, hoop);
      const ridge = 0.0058 * Math.pow(Math.max(0, 1 - across / half), 0.85) * sstep(0.03, 0.052, r) * (1 - sstep(0.137, 0.154, r));
      // a slot through the floor of each pocket, out by the hoop
      const slot = (1 - s) * sstep(0.112, 0.116, r) * (1 - sstep(0.135, 0.139, r)) * sstep(half + 0.01, half + 0.014, across);
      // the cap in the middle: a low dome on a step
      const cap = 0.0095 * (1 - sstep(0.027, 0.0305, r)) + 0.0075 * Math.sqrt(Math.max(0, 1 - (r / 0.0285) ** 2));
      const a = spokeTop(r) - POCKET * (1 - s) + ridge * s + cap - 0.02 * slot;
      pos.push(a, r * Math.cos(th), r * Math.sin(th));
      mask.push(Math.max(s, 0.34 * (1 - slot) * (1 - s)));
    }
  }
  const idx = [];
  for (let j = 0; j < NR; j++) {
    for (let i = 0; i < NT; i++) {
      const a = j * (NT + 1) + i;
      const b = a + 1;
      const c = a + NT + 1;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('ao', new THREE.Float32BufferAttribute(mask, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  // close the seam at angle 0 / 2 pi
  const n = g.attributes.normal;
  for (let j = 0; j <= NR; j++) {
    const a = j * (NT + 1);
    const b = a + NT;
    const x = n.getX(a) + n.getX(b);
    const y = n.getY(a) + n.getY(b);
    const z = n.getZ(a) + n.getZ(b);
    const l = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / l, y / l, z / l);
    n.setXYZ(b, x / l, y / l, z / l);
  }
  return g;
}

/** Five chromed nuts with domed tops, down in the pockets between the spokes. */
function lugNuts() {
  const list = [];
  const seat = spokeTop(NUT_R) - POCKET;
  for (let k = 0; k < 5; k++) {
    const phi = ((k + 0.5) / 5) * Math.PI * 2;
    const nut = new THREE.CylinderGeometry(0.0098, 0.0112, 0.012, 6);
    nut.rotateZ(-Math.PI / 2);
    nut.translate(seat + 0.006, 0, 0);
    const dome = new THREE.SphereGeometry(0.0092, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2);
    dome.rotateZ(-Math.PI / 2);
    dome.scale(0.8, 1, 1);
    dome.translate(seat + 0.012, 0, 0);
    const both = merge([nut.toNonIndexed(), dome.toNonIndexed()]);
    both.rotateX(k * 0.7);
    both.translate(0, NUT_R * Math.cos(phi), NUT_R * Math.sin(phi));
    list.push(both);
  }
  return merge(list);
}

/** Behind the face: the barrel of the rim and the brake drum with its fins. */
function back() {
  const barrel = latheX(
    [
      [0.054, 0.168],
      [-0.07, 0.186],
      [-0.085, 0.192],
      [-0.094, 0.2],
      [-0.0975, 0.2065],
      [-0.0945, 0.2078],
    ],
    36,
    40,
  );
  const fins = [];
  for (let i = 0; i < 7; i++) {
    const a = 0.012 - i * 0.012;
    fins.push([a, 0.139], [a - 0.004, 0.139], [a - 0.004, 0.131], [a - 0.012, 0.131]);
  }
  const drum = latheX([[0.03, 0.0005], [0.03, 0.128], [0.016, 0.131], ...fins, [-0.076, 0.136], [-0.076, 0.0005]].reverse(), 36, 40);
  return merge([barrel, drum]);
}

export function buildWheel() {
  return [
    { name: 'tire', material: 'rubber', geo: toArrays(tire()) },
    { name: 'wheel_rim', material: 'chrome', geo: toArrays(merge([rim().toNonIndexed(), lugNuts()])) },
    { name: 'wheel_trim', material: 'wheelTrim', geo: toArrays(trimRing()) },
    { name: 'wheel_face', material: 'wheelFace', geo: toArrays(face()) },
    { name: 'wheel_back', material: 'wheelIron', geo: toArrays(back()) },
  ].map((m) => ({ ...m, node: 'wheel' }));
}
