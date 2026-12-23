// The cabin: a tub that lines the body below the windows (floor, door trim, the
// top of the dashboard, the shelf under the backlight), the dashboard with its
// instruments, steering wheel, seats and the small fittings.
import { THREE, V3, merge, place, box, latheZ } from '../lib/geo.mjs';
import { sstep, clamp, mix } from '../lib/sdf.mjs';
import { Soup, soupFrom, gridSoup, add, sub, cross, dot } from '../lib/surf.mjs';
import * as S from './shape.mjs';
import { wallNormal, liningThickness } from './body.mjs';
import { buildDriver } from './driver.mjs';

// Left-hand drive: the driver sits on +x.
export const DRIVER_X = 0.37;
const FLOOR = 0.27;
const FASCIA_Z = 0.62;
const TUB_FRONT = 1.06;
const TUB_REAR = -1.36;
const HUB = [DRIVER_X, 0.875, 0.31];
// Steering axis, pointing from the hub towards the driver.
const AXIS = V3(0, 0.36, -0.933).normalize();
const DIAL_Y = 0.868;
// the interior mirror: its glass, and where it hangs (below the header, close under the roof, so that
// from outside it does not stand in front of the driver's face)
const MIRROR = { width: 0.222, height: 0.044, z: 0.45, drop: 0.037, tilt: 0.12 };
const DIALS = [
  { key: 'gaugeSpeed', needle: 'needleSpeed', x: DRIVER_X + 0.112, r: 0.056 },
  { key: 'gaugeTach', needle: 'needleTach', x: DRIVER_X - 0.112, r: 0.056 },
];

/** z at which windshield (front) or backlight meets the body, at half width ax. */
function baseZ(ax, front) {
  let z = front ? S.WS.z0 - S.WS.bow * ax * ax : S.BL.z0 + S.BL.bow * ax * ax;
  for (let i = 0; i < 5; i++) z = front ? S.windshieldZ(ax, S.tubTop(ax, z) + 0.012) : S.backlightZ(ax, S.tubTop(ax, z) + 0.012);
  return z;
}
// The level surfaces just under the glass: top of the dashboard, rear shelf.
const deckFront = (x, z) => S.tubTop(Math.abs(x), Math.max(z, baseZ(Math.abs(x), true) - 0.012)) - 0.004;
const deckRear = (x, z) => S.tubTop(Math.abs(x), Math.min(z, baseZ(Math.abs(x), false) + 0.012)) - 0.004;

const SIDE_FRONT = baseZ(0.87, true);
const SIDE_REAR = baseZ(0.84, false);
/** Upper edge of the trim at the side wall: tucked behind the lining of the window frame. */
function wallTop(z) {
  const y = S.beltY(z) + 0.006;
  const n = wallNormal(y, z);
  const inset = liningThickness(z) - 0.004;
  // ahead of the windshield and behind the backlight there is no wall: stay under the skin
  const duck = 0.016 * (sstep(SIDE_FRONT - 0.04, SIDE_FRONT + 0.01, z) + sstep(SIDE_REAR + 0.04, SIDE_REAR - 0.01, z));
  return [S.wallX(y, z) - n[0] * inset, y - n[1] * inset - duck];
}
const doorX = (z) => S.gPlan(z) - 0.09;

function tubProfile(z) {
  const top = wallTop(z);
  const xd = doorX(z);
  // behind the doors the trim steps in over the wheel houses and forms the rear arm rests
  const k = sstep(-0.7, -0.78, z);
  const xi = mix(xd - 0.035, 0.555, k);
  const wy = mix(FLOOR + 0.085, 0.715, k);
  const hump = FLOOR + mix(0.075, 0.115, sstep(-1.2, -0.4, z));
  return [
    [0, hump],
    [0.075, hump - 0.004],
    [0.135, FLOOR + 0.03],
    [0.175, FLOOR],
    [xi - 0.05, FLOOR],
    [xi - 0.008, FLOOR + 0.012],
    [xi, FLOOR + 0.05],
    [xi, wy - 0.03],
    [xi + 0.012, wy - 0.006],
    [mix(xi + 0.02, xd - 0.02, 0.5), wy],
    [xd - 0.006, wy + 0.006],
    [xd, wy + 0.03],
    [xd, top[1] - 0.05],
    [xd + 0.008, top[1] - 0.018],
    [xd + 0.03, top[1] - 0.004],
    top,
  ];
}
const TUB_SHADE = [0.34, 0.34, 0.3, 0.3, 0.3, 0.3, 0.34, 0.42, 0.5, 0.55, 0.55, 0.55, 0.8, 0.9, 1, 1];

function stations(from, to, step, extra = []) {
  const set = new Set(extra.map((v) => +v.toFixed(4)));
  const n = Math.round(Math.abs(to - from) / step);
  for (let i = 0; i <= n; i++) set.add(+(from + ((to - from) * i) / n).toFixed(4));
  return [...set].sort((a, b) => b - a);
}

/** Left half of the tub; mirrored when the car is loaded. */
function tub() {
  const out = new Soup(['ao']);
  const zs = stations(TUB_FRONT, TUB_REAR, 0.04, [FASCIA_Z, -0.7, -0.72, -0.74, -0.76, -0.78]);
  const profiles = zs.map((z) => tubProfile(z));
  const np = profiles[0].length;
  const rows = [];
  for (let i = 0; i < np; i++) rows.push(profiles.map((p, j) => [p[i][0], p[i][1], zs[j]]));
  out.append(gridSoup(rows, { names: ['ao'], attrs: (i) => ({ ao: TUB_SHADE[i] }) }));

  // the decks: from the side wall to the middle of the car
  const deck = (list, height) => {
    const grid = [];
    for (let i = 0; i <= 10; i++) {
      grid.push(
        list.map((z) => {
          const top = wallTop(z);
          if (i === 0) return [top[0], top[1], z];
          const x = top[0] * (1 - i / 10);
          return [x, Math.min(height(x, z), i === 1 ? top[1] + 0.004 : 9), z];
        }),
      );
    }
    return gridSoup(grid, { flip: true, names: ['ao'], attrs: () => ({ ao: 1 }) });
  };
  const front = zs.filter((z) => z >= FASCIA_Z - 1e-6);
  out.append(deck(front, deckFront));
  const back = stations(TUB_REAR, -1.86, 0.04);
  out.append(deck(back, deckRear));

  // bulkheads closing both ends
  const wall = (z, height, dir) => {
    const p = tubProfile(z).map(([x, y]) => [x, y, z]);
    const top = wallTop(z);
    for (let i = 1; i <= 10; i++) {
      const x = top[0] * (1 - i / 10);
      p.push([x, height(x, z), z]);
    }
    const c = [0.3, 0.6, z];
    const n = [0, 0, dir];
    const ci = out.vert(c, n, { ao: 0.3 });
    const ids = p.map((q) => out.vert(q, n, { ao: 0.3 }));
    // (all the way round: the last span runs down the middle of the car, from the deck back to the hump)
    for (let i = 0; i < ids.length; i++) {
      const k = (i + 1) % ids.length;
      const tn = cross(sub(p[i], c), sub(p[k], c));
      if (dot(tn, n) > 0) out.tri(ci, ids[i], ids[k]);
      else out.tri(ci, ids[k], ids[i]);
    }
  };
  wall(TUB_FRONT, deckFront, -1);
  wall(TUB_REAR, deckRear, 1);
  return out;
}

// ---- dashboard ----------------------------------------------------------------------------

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

// The dashboard keeps one section across the car: a padded top that rolls over into a brow, under
// it the upright panel that carries the instruments, and a padded roll along its foot. Offsets
// from FASCIA_Z (positive towards the front of the car) and heights.
const BROW = [
  // heights measured from the top of the pad
  [0.014, 0.0005],
  [-0.004, 0.004],
  [-0.022, 0.002],
  [-0.034, -0.007],
  [-0.04, -0.02],
  [-0.037, -0.032],
  [-0.026, -0.04],
  [-0.01, -0.044],
  [0.0045, -0.046],
];
const SEAM = 3; // the pad is sewn along this point of the brow
const PANEL_TOP = -0.046;
const PANEL_FOOT = 0.798;
const PANEL_Z = FASCIA_Z + 0.0045;
const FOOT = [
  // heights above the road
  [0.0045, PANEL_FOOT],
  [-0.008, 0.793],
  [-0.02, 0.781],
  [-0.024, 0.766],
  [-0.016, 0.752],
  [0.006, 0.742],
  [0.06, 0.734],
  [0.34, 0.728],
];
const padTop = (x) => deckFront(x, FASCIA_Z);

function fascia() {
  const X = 0.8;
  const xs = [];
  for (let i = 0; i <= 40; i++) xs.push(X - (2 * X * i) / 40);
  // the pad over the top; uv says where a point is across the car and how far from the seam
  const brow = through(BROW, 4);
  const along = [0];
  for (let i = 1; i < brow.length; i++) along.push(along[i - 1] + Math.hypot(brow[i][0] - brow[i - 1][0], brow[i][1] - brow[i - 1][1]));
  const seam = along[SEAM * 4];
  const pad = gridSoup(
    brow.map(([dz, dy]) => xs.map((x) => [x, padTop(x) + dy, FASCIA_Z + dz])),
    { uv: (i, j) => [xs[j], along[i] - seam] },
  );
  const foot = through(FOOT, 4);
  pad.append(
    gridSoup(
      foot.map(([dz, y]) => xs.map((x) => [x, y, FASCIA_Z + dz])),
      { uv: (i, j) => [xs[j], 1] },
    ),
  );
  const panel = gridSoup([xs.map((x) => [x, padTop(x) + PANEL_TOP, PANEL_Z]), xs.map((x) => [x, PANEL_FOOT, PANEL_Z])]);
  return { pad, panel };
}

const onFascia = (x, y, proud) => ({ pos: [x, y, FASCIA_Z + 0.0065 - proud], rot: [0, Math.PI, 0] });
const PLATE = 0.005; // the faces of the bright plates stand this far proud

/** The ring round a dial of radius r: it rises from the plate to a lip and falls in a cone to the face. */
function bezel(r, x, y) {
  const k = r / 0.056;
  return place(
    latheZ(
      [
        [0, r + 0.011 * k + 0.002],
        [0.006 * k, r + 0.0095 * k + 0.002],
        [0.0105 * k, r + 0.0065 * k + 0.001],
        [0.0112 * k, r + 0.0035 * k + 0.001],
        [0.0098 * k, r + 0.0018 * k],
        [0, r - 0.0005],
      ],
      48,
      40,
    ),
    onFascia(x, y, PLATE),
  );
}

/** A pull knob on its stem, standing out of the panel. */
function knob(x, y, r = 0.0085) {
  return place(
    latheZ(
      [
        [0, 0.0042],
        [0.011, 0.0042],
        [0.011, r],
        [0.019, r],
        [0.0215, r * 0.8],
        [0.0225, 0.0005],
      ],
      14,
      40,
    ),
    onFascia(x, y, 0.002),
  );
}

/** A thin bright border round a plate w by h. */
function border(list, x, y, w, h, t = 0.003, proud = 0.0062) {
  list.push(place(box(w + t, t, 0.004), onFascia(x, y + h / 2, proud)), place(box(w + t, t, 0.004), onFascia(x, y - h / 2, proud)));
  list.push(place(box(t, h, 0.004), onFascia(x + w / 2, y, proud)), place(box(t, h, 0.004), onFascia(x - w / 2, y, proud)));
}

function instruments() {
  const alu = [];
  const chrome = [];
  const dark = [];
  const paint = [];
  const pale = [];
  const vinyl = [];
  const red = [];
  const faces = [];
  // the cluster in front of the driver: a brushed plate in a bright border, the dials sunk in their rings
  alu.push(place(box(0.36, 0.132, 0.006, 0.002, 1), onFascia(DRIVER_X, DIAL_Y, 0.002)));
  border(chrome, DRIVER_X, DIAL_Y, 0.362, 0.134);
  for (const g of DIALS) {
    faces.push({ key: g.key, geo: place(new THREE.CircleGeometry(g.r, 48), onFascia(g.x, DIAL_Y, 0.0056)) });
    chrome.push(bezel(g.r, g.x, DIAL_Y));
  }
  // small dials between them
  for (const [dy, shows] of [
    [0.03, 0.72],
    [-0.03, 0.46],
  ]) {
    faces.push({ key: 'gaugeSmall', geo: place(new THREE.CircleGeometry(0.021, 28), onFascia(DRIVER_X, DIAL_Y + dy, 0.0056)) });
    chrome.push(bezel(0.021, DRIVER_X, DIAL_Y + dy));
    // their needles stand still: a tank three quarters full, an engine at its working heat (the faces
    // count clockwise from lower left over 270 degrees, as the large dials do)
    const a = ((-225 + shows * 270) * Math.PI) / 180;
    const pointer = box(0.0165, 0.0017, 0.0008);
    pointer.translate(0.0062, 0, 0);
    pointer.rotateZ(-a);
    red.push(place(pointer, onFascia(DRIVER_X, DIAL_Y + dy, 0.0066)));
    dark.push(place(new THREE.CylinderGeometry(0.0034, 0.0034, 0.0012, 12).rotateX(Math.PI / 2), onFascia(DRIVER_X, DIAL_Y + dy, 0.0072)));
  }
  // pull knobs either side of the cluster, the ignition lock under the inner pair
  for (const s of [1, -1]) for (const y of [0.898, 0.85]) chrome.push(knob(DRIVER_X + s * 0.212, y));
  chrome.push(
    place(
      latheZ(
        [
          [0, 0.015],
          [0.004, 0.0145],
          [0.0062, 0.0118],
          [0.0062, 0.0005],
        ],
        20,
        40,
      ),
      onFascia(DRIVER_X - 0.212, 0.812, 0.002),
    ),
  );
  dark.push(place(box(0.0026, 0.013, 0.002), onFascia(DRIVER_X - 0.212, 0.812, 0.0088)));

  // the radio in the middle: a bright face, the dial behind its window, five keys, a knob at each end
  alu.push(place(box(0.21, 0.066, 0.006, 0.002, 1), onFascia(0, 0.884, 0.002)));
  border(chrome, 0, 0.884, 0.212, 0.068);
  dark.push(place(box(0.12, 0.024, 0.003), onFascia(0, 0.897, 0.0052)));
  pale.push(place(box(0.11, 0.0075, 0.003), onFascia(0, 0.9005, 0.0058)));
  red.push(place(box(0.0016, 0.02, 0.003), onFascia(0.021, 0.897, 0.0064)));
  for (let i = 0; i < 5; i++) chrome.push(place(box(0.019, 0.011, 0.012, 0.003, 1), onFascia(-0.046 + i * 0.023, 0.8665, 0.008)));
  for (const s of [1, -1]) chrome.push(knob(s * 0.085, 0.884, 0.0115));
  // heater controls under it: three slots, a lever in each
  alu.push(place(box(0.21, 0.04, 0.006, 0.002, 1), onFascia(0, 0.824, 0.002)));
  border(chrome, 0, 0.824, 0.212, 0.042);
  for (let i = 0; i < 3; i++) {
    const y = 0.8345 - i * 0.0105;
    dark.push(place(box(0.15, 0.0042, 0.003), onFascia(0, y, 0.0052)));
    chrome.push(place(box(0.0065, 0.0065, 0.016, 0.002, 1), onFascia(-0.048 + i * 0.043, y, 0.013)));
  }
  // an ash tray's pull on the roll below
  chrome.push(place(box(0.09, 0.005, 0.011, 0.002, 1), { pos: [0, 0.787, FASCIA_Z - 0.0165], rot: [0.6, 0, 0] }));

  // the glove box: its door stands a little proud, a brushed band across it, a push button to open it
  paint.push(place(box(0.44, 0.112, 0.008, 0.004, 2), onFascia(-0.44, 0.868, 0.002)));
  alu.push(place(box(0.436, 0.05, 0.004, 0.0015, 1), onFascia(-0.44, 0.86, 0.0058)));
  chrome.push(place(new THREE.CylinderGeometry(0.0105, 0.0115, 0.01, 18).rotateX(Math.PI / 2), { pos: [-0.44, 0.906, FASCIA_Z - 0.003] }));
  // the same brushed band runs on across the panel at the height of the dials, from one outlet to
  // the other, between two bright lines: cluster, radio and glove box sit in it
  for (const [xa, xb] of [
    [0.682, 0.553],
    [0.187, 0.108],
    [-0.108, -0.218],
    [-0.662, -0.682],
  ]) {
    const w = xa - xb;
    const x = (xa + xb) / 2;
    alu.push(place(box(w, 0.05, 0.004, 0.0012, 1), onFascia(x, 0.86, 0.0016)));
    for (const dy of [0.0262, -0.0262]) chrome.push(place(box(w, 0.0026, 0.004), onFascia(x, 0.86 + dy, 0.0028)));
  }

  // round outlets at both ends of the panel
  for (const s of [1, -1]) {
    const x = s * 0.716;
    chrome.push(place(new THREE.TorusGeometry(0.0275, 0.0038, 8, 30), onFascia(x, 0.862, 0.006)));
    dark.push(place(new THREE.CircleGeometry(0.0275, 26), onFascia(x, 0.862, 0.0032)));
    for (const dy of [-0.0125, 0, 0.0125]) paint.push(place(box(2 * Math.sqrt(0.0275 ** 2 - dy * dy) - 0.006, 0.0036, 0.007), onFascia(x, 0.862 + dy, 0.0066)));
  }

  // bright beads along the top and the foot of the panel
  for (let i = 0; i < 16; i++) {
    const xa = 0.79 - i * 0.09875;
    const xb = xa - 0.09875;
    const ya = padTop(xa) + PANEL_TOP - 0.0035;
    const yb = padTop(xb) + PANEL_TOP - 0.0035;
    chrome.push(place(box(0.1, 0.0036, 0.0045), { pos: [(xa + xb) / 2, (ya + yb) / 2, PANEL_Z - 0.0018], rot: [0, 0, Math.atan2(ya - yb, xa - xb)] }));
  }
  chrome.push(place(box(1.58, 0.0036, 0.0045), { pos: [0, PANEL_FOOT + 0.0035, PANEL_Z - 0.0018] }));

  // on top of the pad: the slots that blow on the windscreen, and the louvres over the speaker
  for (const s of [1, -1]) {
    for (let i = 0; i < 4; i++) {
      const xa = s * (0.15 + i * 0.09);
      const xb = s * (0.15 + (i + 1) * 0.09);
      const za = baseZ(Math.abs(xa), true) - 0.072;
      const zb = baseZ(Math.abs(xb), true) - 0.072;
      const y = Math.max(deckFront(xa, za), deckFront(xb, zb)) + 0.0006;
      dark.push(place(box(0.092, 0.003, 0.015), { pos: [(xa + xb) / 2, y, (za + zb) / 2], rot: [0, Math.atan2(-(zb - za), xb - xa), 0] }));
    }
  }
  {
    const y0 = deckFront(0, 0.665);
    const y1 = deckFront(0, 0.745);
    const tilt = Math.atan2(y0 - y1, 0.08);
    dark.push(place(box(0.17, 0.002, 0.086), { pos: [0, (y0 + y1) / 2, 0.705], rot: [tilt, 0, 0] }));
    for (let i = 0; i < 9; i++) {
      const z = 0.669 + i * 0.009;
      vinyl.push(place(box(0.162, 0.0035, 0.0042), { pos: [0, deckFront(0, z) + 0.0012, z], rot: [tilt, 0, 0] }));
    }
  }
  return { alu: merge(alu), chrome: merge(chrome.map((g) => (g.index ? g.toNonIndexed() : g))), dark: merge(dark), paint: merge(paint), pale: merge(pale), vinyl: merge(vinyl), red: merge(red), faces };
}

function needle() {
  // built pointing up (+y) with the pivot at the origin, turning about z
  const blade = box(0.0032, 0.05, 0.0015).translate(0, 0.019, 0);
  const cap = new THREE.CylinderGeometry(0.0065, 0.0065, 0.004, 14).rotateX(Math.PI / 2);
  return merge([blade, cap]);
}

function steeringColumn() {
  const from = V3(...HUB).addScaledVector(AXIS, -0.02);
  const to = V3(...HUB).addScaledVector(AXIS, -0.62);
  const g = new THREE.CylinderGeometry(0.028, 0.032, from.distanceTo(to), 16);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), to.clone().sub(from).normalize()));
  g.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
  // turn signal lever
  const stalk = new THREE.CylinderGeometry(0.0035, 0.0045, 0.15, 8).rotateZ(Math.PI / 2 - 0.25).translate(HUB[0] + 0.1, HUB[1] - 0.012, HUB[2] + 0.075);
  const knob = new THREE.SphereGeometry(0.009, 10, 8).translate(HUB[0] + 0.172, HUB[1] + 0.006, HUB[2] + 0.075);
  return { column: g, stalk: merge([stalk, knob]) };
}

/** Steering wheel in its own frame: turns about z, rim towards +z (the driver). */
function steeringWheel() {
  const R = 0.2;
  const DISH = 0.06;
  const rim = new THREE.TorusGeometry(R, 0.0112, 12, 72).translate(0, 0, DISH);
  const spokes = [];
  // (the car carries this frame turned over, +y pointing down the wheel: the third spoke hangs down)
  for (const deg of [0, 180, 90]) {
    const a = (deg * Math.PI) / 180;
    const len = Math.hypot(R - 0.045, DISH - 0.012);
    for (const dy of [-0.011, 0.011]) {
      const spoke = box(len, 0.008, 0.004, 0.0015, 1);
      spoke.translate(0, dy, 0);
      spoke.rotateY(-Math.atan2(DISH - 0.012, R - 0.045));
      spoke.translate((R + 0.045) / 2, 0, (DISH + 0.012) / 2);
      spoke.rotateZ(a);
      spokes.push(spoke);
    }
  }
  const hub = new THREE.CylinderGeometry(0.05, 0.058, 0.05, 28).rotateX(Math.PI / 2).translate(0, 0, 0.002);
  const pad = new THREE.SphereGeometry(0.05, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.3).translate(0, 0, 0.027);
  // the horn: a bright ring on the pad, a small boss in its middle
  const ring = new THREE.TorusGeometry(0.031, 0.0028, 8, 36).translate(0, 0, 0.0385);
  // (a low dome with a dark medallion let into it: a flat bright face would only mirror the sky as a white spot)
  const boss = new THREE.SphereGeometry(0.0125, 20, 6, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.36).translate(0, 0, 0.0405);
  const medallion = new THREE.CylinderGeometry(0.0066, 0.0066, 0.0012, 18).rotateX(Math.PI / 2).translate(0, 0, 0.0449);
  return { rim, spokes: merge(spokes), hub: merge([hub, pad, medallion]), horn: merge([ring.toNonIndexed(), boss.toNonIndexed()]) };
}

// ---- seats ----------------------------------------------------------------------------------

function closedSpline(pts, n) {
  const m = pts.length;
  const dense = [];
  for (let k = 0; k < m * 12; k++) {
    const i = Math.floor(k / 12);
    const f = (k % 12) / 12;
    const P = [pts[(i - 1 + m) % m], pts[i], pts[(i + 1) % m], pts[(i + 2) % m]];
    const c = (j) => 0.5 * (2 * P[1][j] + (-P[0][j] + P[2][j]) * f + (2 * P[0][j] - 5 * P[1][j] + 4 * P[2][j] - P[3][j]) * f * f + (-P[0][j] + 3 * P[1][j] - 3 * P[2][j] + P[3][j]) * f * f * f);
    dense.push([c(0), c(1)]);
  }
  // evenly along the outline
  const acc = [0];
  for (let i = 0; i < dense.length; i++) {
    const a = dense[i];
    const b = dense[(i + 1) % dense.length];
    acc.push(acc[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const out = [];
  let seg = 0;
  for (let k = 0; k < n; k++) {
    const s = (k / n) * acc[dense.length];
    while (acc[seg + 1] < s) seg++;
    const t = (s - acc[seg]) / (acc[seg + 1] - acc[seg] || 1);
    const a = dense[seg];
    const b = dense[(seg + 1) % dense.length];
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

/**
 * An upholstered cushion: the outline `loop` in (z, y) carried across the car
 * from x0 - w/2 to x0 + w/2 with rounded ends, and pleats on the side facing `face`.
 */
function cushion({ x0, w, loop, n = 44, endR = 0.045, pitch = 0, per = 5, depth = 0.0055, face = null }) {
  const L = closedSpline(loop, n);
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = L[i];
    const b = L[(i + 1) % n];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const sgn = area > 0 ? 1 : -1;
  const N2 = L.map((p, i) => {
    const a = L[(i - 1 + n) % n];
    const b = L[(i + 1) % n];
    const tz = b[0] - a[0];
    const ty = b[1] - a[1];
    const l = Math.hypot(tz, ty);
    return [(sgn * ty) / l, (-sgn * tz) / l];
  });
  const mask = L.map((p, i) => (face ? clamp((N2[i][0] * face[0] + N2[i][1] * face[1] - 0.6) / 0.25, 0, 1) : 0));
  const half = w / 2;
  const list = [];
  const ends = [80, 64, 48, 33, 19, 7].map((d) => (d * Math.PI) / 180);
  for (const a of ends) list.push({ x: -half + endR * (1 - Math.sin(a)), d: endR * (1 - Math.cos(a)) });
  const flat = half - endR;
  if (pitch) {
    const step = pitch / per;
    const m = Math.floor(flat / step);
    for (let i = -m; i <= m; i++) list.push({ x: i * step, d: 0 });
    if (flat - m * step > 0.004) {
      list.push({ x: -flat, d: 0 });
      list.push({ x: flat, d: 0 });
    }
  } else {
    const m = Math.max(2, Math.round((2 * flat) / 0.05));
    for (let i = 0; i <= m; i++) list.push({ x: -flat + (2 * flat * i) / m, d: 0 });
  }
  for (const a of ends.slice().reverse()) list.push({ x: half - endR * (1 - Math.sin(a)), d: endR * (1 - Math.cos(a)) });
  list.sort((a, b) => a.x - b.x);
  const rows = list.map((st) =>
    L.map((p, j) => {
      let off = -st.d;
      if (pitch && mask[j] > 0 && st.d === 0) {
        const wave = Math.pow(Math.abs(Math.sin((Math.PI * st.x) / pitch)), 0.55);
        off -= depth * (1 - wave) * mask[j];
      }
      return [x0 + st.x, p[1] + N2[j][1] * off, p[0] + N2[j][0] * off];
    }),
  );
  let soup = gridSoup(rows, { closed: true });
  // outwards?
  const probe = Math.floor(list.length / 2) * n;
  if (soup.nrm[probe * 3 + 1] * N2[0][1] + soup.nrm[probe * 3 + 2] * N2[0][0] < 0) soup = soup.flip();
  for (const [row, dir] of [
    [rows[0], -1],
    [rows[rows.length - 1], 1],
  ]) {
    const c = row.reduce((a, b) => add(a, b), [0, 0, 0]).map((v) => v / n);
    const nn = [dir, 0, 0];
    const ci = soup.vert(c, nn);
    const ids = row.map((p) => soup.vert(p, nn));
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const tn = cross(sub(row[i], c), sub(row[j], c));
      if (dot(tn, nn) > 0) soup.tri(ci, ids[i], ids[j]);
      else soup.tri(ci, ids[j], ids[i]);
    }
  }
  return soup;
}

const SEAT = {
  cushion: [
    [0.19, 0.33],
    [0.2, 0.44],
    [0.15, 0.51],
    [-0.05, 0.505],
    [-0.25, 0.48],
    [-0.34, 0.46],
    [-0.36, 0.38],
    [-0.33, 0.31],
    [-0.1, 0.3],
    [0.12, 0.3],
  ],
  back: [
    [-0.27, 0.46],
    [-0.33, 0.62],
    [-0.405, 0.84],
    [-0.474, 1.045],
    [-0.52, 1.098],
    [-0.572, 1.072],
    [-0.552, 0.87],
    [-0.47, 0.62],
    [-0.4, 0.44],
    [-0.33, 0.42],
  ],
};
const shift = (loop, dz, dy = 0) => loop.map(([z, y]) => [z + dz, y + dy]);

function seats() {
  const out = new Soup();
  for (const s of [1, -1]) {
    out.append(cushion({ x0: s * DRIVER_X, w: 0.53, loop: SEAT.cushion, pitch: 0.058, face: [0, 1] }));
    out.append(cushion({ x0: s * DRIVER_X, w: 0.53, loop: SEAT.back, pitch: 0.058, face: [0.94, 0.34] }));
  }
  // the bench in the back, between the arm rests
  out.append(cushion({ x0: 0, w: 1.09, loop: shift(SEAT.cushion, -0.91), pitch: 0.068, per: 4, face: [0, 1] }));
  out.append(cushion({ x0: 0, w: 1.14, loop: shift(SEAT.back, -0.9, -0.02), pitch: 0.068, per: 4, face: [0.94, 0.34] }));
  return out;
}

function furniture() {
  const dark = [];
  const chrome = [];
  // seat frames
  for (const s of [1, -1]) {
    dark.push(place(box(0.46, 0.05, 0.44, 0.012, 1), { pos: [s * DRIVER_X, FLOOR + 0.022, -0.09] }));
    chrome.push(place(box(0.012, 0.012, 0.46, 0.003, 1), { pos: [s * (DRIVER_X + 0.255), 0.325, -0.08] }));
    chrome.push(place(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 12).rotateZ(Math.PI / 2), { pos: [s * (DRIVER_X + 0.27), 0.45, -0.3] }));
  }
  // centre console with the gear lever
  dark.push(place(box(0.2, 0.2, 0.86, 0.03, 3), { pos: [0, 0.41, 0.02] }));
  for (const s of [1, -1]) chrome.push(place(box(0.007, 0.006, 0.8, 0.002, 1), { pos: [s * 0.082, 0.512, 0.02] }));
  dark.push(place(box(0.12, 0.008, 0.3, 0.002, 1), { pos: [0, 0.515, 0.1] }));
  chrome.push(place(new THREE.CylinderGeometry(0.0065, 0.008, 0.2, 10), { pos: [0, 0.6, 0.15], rot: [-0.28, 0, 0] }));
  dark.push(new THREE.SphereGeometry(0.026, 16, 12).translate(0, 0.702, 0.122));
  // doors: arm rests, release handles, window cranks
  for (const s of [1, -1]) {
    const x = doorX(0.05);
    dark.push(place(box(0.07, 0.05, 0.4, 0.02, 2), { pos: [s * (x - 0.03), 0.705, 0.02] }));
    chrome.push(place(box(0.012, 0.02, 0.11, 0.005, 2), { pos: [s * (doorX(0.33) - 0.012), 0.8, 0.33] }));
    chrome.push(place(new THREE.CylinderGeometry(0.018, 0.02, 0.014, 16).rotateZ(Math.PI / 2), { pos: [s * (doorX(0.36) - 0.006), 0.66, 0.36] }));
    chrome.push(place(box(0.008, 0.014, 0.085, 0.003, 1), { pos: [s * (doorX(0.36) - 0.02), 0.66, 0.325], rot: [0.5, 0, 0] }));
    dark.push(new THREE.SphereGeometry(0.012, 10, 8).translate(s * (doorX(0.36) - 0.034), 0.681, 0.288));
    // bright strip along the door trim
    for (let i = 0; i < 11; i++) {
      const z = 0.56 - i * 0.096;
      const a = doorX(z + 0.05);
      const b = doorX(z - 0.05);
      chrome.push(place(box(0.004, 0.014, 0.1), { pos: [s * ((a + b) / 2 - 0.001), S.beltY(z) - 0.125, z], rot: [0, s * Math.atan2(a - b, 0.1), 0] }));
    }
    // rear quarter: crank and ash tray
    chrome.push(place(new THREE.CylinderGeometry(0.018, 0.02, 0.014, 16).rotateZ(Math.PI / 2), { pos: [s * (doorX(-0.95) - 0.006), 0.8, -0.95] }));
    chrome.push(place(box(0.006, 0.03, 0.09, 0.002, 1), { pos: [s * 0.557, 0.64, -0.86] }));
  }
  // interior mirror
  const roof = (x, z) => S.topIn(Math.abs(x), z) - liningThickness(z);
  const my = roof(0, MIRROR.z) - MIRROR.drop;
  const mirrorBack = place(box(0.236, 0.056, 0.02, 0.009, 2), { pos: [0, my, MIRROR.z], rot: [MIRROR.tilt, 0, 0] });
  // its glass, facing the driver: the game shows the view to the rear on it (uv: across, from the
  // passenger's side to the driver's, and up)
  const pane = new THREE.Shape();
  {
    const w = MIRROR.width / 2;
    const h = MIRROR.height / 2;
    const r = 0.007;
    pane.moveTo(-w + r, -h);
    pane.lineTo(w - r, -h);
    pane.quadraticCurveTo(w, -h, w, -h + r);
    pane.lineTo(w, h - r);
    pane.quadraticCurveTo(w, h, w - r, h);
    pane.lineTo(-w + r, h);
    pane.quadraticCurveTo(-w, h, -w, h - r);
    pane.lineTo(-w, -h + r);
    pane.quadraticCurveTo(-w, -h, -w + r, -h);
  }
  const glassPane = new THREE.ShapeGeometry(pane, 6).rotateY(Math.PI).translate(0, 0, -0.0116);
  {
    const p = glassPane.attributes.position;
    const uv = glassPane.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getX(i) / MIRROR.width, 0.5 + p.getY(i) / MIRROR.height);
  }
  const glass = place(glassPane, { pos: [0, my, MIRROR.z], rot: [MIRROR.tilt, 0, 0] });
  // its arm, from the header above the windscreen
  {
    const from = V3(0, roof(0, 0.565) - 0.004, 0.565);
    const to = V3(0, my + 0.004, MIRROR.z + 0.012);
    const arm = new THREE.CylinderGeometry(0.0045, 0.0045, from.distanceTo(to), 8);
    arm.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), to.clone().sub(from).normalize()));
    arm.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
    chrome.push(arm);
    chrome.push(place(box(0.03, 0.006, 0.022, 0.0028, 1), { pos: [0, from.y + 0.001, from.z] }));
  }
  // sun visors folded up against the headlining: padded, each on a bright rod along its front edge
  const visors = [];
  for (const s of [1, -1]) {
    const y0 = roof(DRIVER_X, 0.47);
    const y1 = roof(DRIVER_X, 0.35);
    const tilt = -Math.atan2(y1 - y0, 0.12);
    visors.push(place(box(0.4, 0.02, 0.135, 0.0095, 3), { pos: [s * DRIVER_X, (y0 + y1) / 2 - 0.014, 0.405], rot: [tilt, 0, 0] }));
    chrome.push(place(new THREE.CylinderGeometry(0.0038, 0.0038, 0.43, 8).rotateZ(Math.PI / 2), { pos: [s * (DRIVER_X + 0.012), y0 - 0.0125, 0.474] }));
    chrome.push(place(box(0.024, 0.012, 0.03, 0.004, 1), { pos: [s * (DRIVER_X + 0.222), roof(DRIVER_X + 0.222, 0.474) - 0.006, 0.474] }));
    chrome.push(place(box(0.012, 0.014, 0.016, 0.004, 1), { pos: [s * (DRIVER_X - 0.198), y0 - 0.01, 0.474] }));
  }
  return { dark: merge(dark), chrome: merge(chrome.map((g) => (g.index ? g.toNonIndexed() : g))), glass, mirrorBack, visors: merge(visors) };
}


export function buildInterior() {
  const out = [];
  const plain = (g) => (g instanceof Soup ? g : new Soup().append(soupFrom(g)));
  const push = (name, material, g, node = 'body', mirror = false) => out.push({ name, material, node, mirror, geo: plain(g).geo() });
  const ins = instruments();
  const col = steeringColumn();
  const sw = steeringWheel();
  const fur = furniture();
  push('cabin_tub', 'cabinTrim', tub(), 'body', true);
  const fa = fascia();
  push('dash_pad', 'dashPad', fa.pad);
  const panel = new Soup();
  panel.append(fa.panel);
  panel.append(soupFrom(ins.paint));
  push('dash_panel', 'cabinPaint', panel);
  push('dashboard', 'dash', merge([col.column, fur.dark, ins.vinyl]));
  push('dash_dark', 'cabinDark', ins.dark);
  push('sun_visors', 'visor', fur.visors);
  push('interior_pale', 'cabinPale', ins.pale);
  push('mirror_back', 'mirrorBack', fur.mirrorBack);
  push('radio_pointer', 'needle', ins.red);
  push('interior_bright', 'cabinChrome', merge([ins.chrome, fur.chrome, col.stalk.index ? col.stalk.toNonIndexed() : col.stalk]));
  push('interior_alu', 'cabinAlu', ins.alu);
  ins.faces.forEach((f, i) => out.push({ name: `gauge_${i}`, material: f.key, node: 'body', mirror: false, geo: soupFrom(f.geo).geo() }));
  out.push({ name: 'mirror_glass', material: 'mirrorGlass', node: 'body', mirror: false, geo: soupFrom(fur.glass).geo() });
  push('seats', 'seat', seats());
  push('needle_speed', 'needle', needle(), 'needleSpeed');
  push('needle_tach', 'needle', needle(), 'needleTach');
  push('steering_rim', 'wood', sw.rim, 'steeringWheel');
  push('steering_spokes', 'wheelAlu', sw.spokes, 'steeringWheel');
  push('steering_hub', 'wheelHub', sw.hub, 'steeringWheel');
  push('steering_horn', 'wheelChrome', sw.horn, 'steeringWheel');
  const man = buildDriver({ X: DRIVER_X, HUB, AXIS });
  push('driver_skin', 'skin', man.skin, 'driver');
  push('driver_hair', 'hair', man.hair, 'driver');
  push('driver_shirt', 'shirt', man.shirt, 'driver');
  push('driver_trousers', 'trousers', man.trousers, 'driver');
  push('driver_dark', 'cabinDark', man.dark, 'driver');
  return out;
}

/** Where the moving parts sit, in body coordinates. */
export function interiorNodes() {
  const nodes = {
    steeringWheel: { position: HUB, axis: AXIS.toArray() },
    // where the cockpit view looks from: low enough to see the sky under the windscreen's header, and a
    // hand's breadth ahead of where his eyes are, so that the windscreen and not the headlining fills the view
    driverEye: { position: [DRIVER_X, 1.145, -0.12] },
    // where the interior mirror's glass is, and its shape (width / height)
    mirror: { position: [0, S.topIn(0, MIRROR.z) - liningThickness(MIRROR.z) - MIRROR.drop, MIRROR.z - 0.014], aspect: MIRROR.width / MIRROR.height },
  };
  for (const g of DIALS) {
    const at = onFascia(g.x, DIAL_Y, 0.0105);
    nodes[g.needle] = { position: at.pos, yaw: at.rot[1] };
  }
  return nodes;
}
