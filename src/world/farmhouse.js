// The farmhouse: living quarters, threshing floor and stable under one enormous
// roof, as they were built in the Bernese countryside. Timber walls burnt brown
// by the sun on a footing of sandstone, rows of small-paned windows, galleries
// hung with geraniums, and the arched, pale-painted gable ("Ründi") under a
// half-hipped roof of old clay tiles.
//
// Local frame: the front gable stands in the plane z = 0 and faces -z; the
// house reaches back to z = L. y = 0 is the ground at the front door.
import { V } from './buildkit.js';
import { rng } from './noise.js';
import { frame, board, WallPlan, balustrade, flowerBox, tileEdge, ridgeTiles, vergeTiles, gutter, woodStack, steps } from './build-parts.js';

export const HOUSE = {
  W: 15, // across the gable
  L: 25, // front to back
  living: 10, // depth of the living quarters at the front
  tenn: 16.2, // where the threshing floor ends and the stable begins
  base: 0.6, // top of the stone footing
  floor2: 3.15, // upper floor and galleries
  wallTop: 5.35,
  ridge: 11.8,
  pitch: 0.86, // rise per metre of run
  eave: 9.6, // half width of the roof
  over: 2.4, // roof overhang at the gables
  hipY: 8.6, // lower edge of the half hips
  hipZ: 2.0, // where the ridge ends, measured from the gable walls
};

const H = HOUSE;
const HW = H.W / 2;
const L = H.L;
const T = 0.09; // tiles, battens and boards together
const GREEN = [0.5, 0.86, 0.6]; // tint of the green paint (on the "shutter" finish)
let GY = () => 0; // height of the land around the house, in the house's own frame

const roofY = (x) => H.ridge - Math.abs(x) * H.pitch;
const HIP_RISE = (H.ridge - H.hipY) / (H.hipZ + H.over);
const XH = (H.ridge - H.hipY) / H.pitch; // half width of the hips' lower edge
const SLOPE = Math.hypot(1, H.pitch);

/** How far an old roof has settled at (x, z): the ridge sags between its ends, the slopes are never quite flat. */
function sag(x, z) {
  const t = (z - L / 2) / (L / 2 + H.over);
  return -0.085 * (1 - t * t) * (1 - 0.55 * (Math.abs(x) / H.eave)) + 0.014 * Math.sin(z * 1.7 + 1.3) * Math.sin(Math.abs(x) * 0.9 + 0.5) + 0.01 * Math.sin(z * 0.61 + 4);
}
/** Height of the tiles on the two long slopes, and on the half hips at the ends. */
const slopeTop = (x, z) => roofY(x) + sag(x, z);
const hipTop = (x, z) => H.hipY + (z < L / 2 ? z + H.over : L + H.over - z) * HIP_RISE + sag(x, z);
export const roofTop = (x, z) => Math.min(slopeTop(x, z), hipTop(x, z));
/** Where a long slope begins at the front for a given x (the hip cuts its corner off). */
const frontEdge = (x) => (Math.abs(x) < XH ? H.hipZ - ((H.hipZ + H.over) * Math.abs(x)) / XH : -H.over);

function buildRoof(kit, rand) {
  const xs = [0, XH / 3, (2 * XH) / 3, XH];
  for (let k = 1; k <= 6; k++) xs.push(XH + ((H.eave - XH) * k) / 6);
  const NZ = 30;
  const tileUv = (p) => [p.z, -Math.abs(p.x) * SLOPE];
  kit.solid(() => {
    // the two long slopes, tiles above and boards below
    for (const s of [-1, 1]) {
      const rows = [];
      const under = [];
      for (const ax of xs) {
        const za = frontEdge(ax);
        const zb = L - za;
        const row = [];
        const row2 = [];
        for (let i = 0; i <= NZ; i++) {
          const z = s > 0 ? za + ((zb - za) * i) / NZ : zb - ((zb - za) * i) / NZ;
          row.push(V(s * ax, slopeTop(ax, z), z));
          row2.push(V(s * ax, slopeTop(ax, z) - T, z));
        }
        rows.push(row);
        under.push(row2.reverse());
      }
      kit.sheet('tiles', rows, { uv: (i, j, p) => tileUv(p), u0: 0.13, v0: 0.4 });
      kit.sheet('beam', under, { uv: (i, j, p) => [p.z, Math.abs(p.x) * SLOPE], colour: [0.8, 0.77, 0.74] });
    }
    // the half hips
    for (const front of [true, false]) {
      const rows = [];
      const under = [];
      for (let j = 0; j <= 5; j++) {
        const t = j / 5;
        const z = front ? -H.over + t * (H.hipZ + H.over) : L + H.over - t * (H.hipZ + H.over);
        const w = XH * (1 - t);
        const row = [];
        const row2 = [];
        for (let i = 0; i <= 8; i++) {
          const x = (front ? 1 : -1) * w * (1 - (2 * i) / 8);
          row.push(V(x, hipTop(x, z), z));
          row2.push(V(x, hipTop(x, z) - T, z));
        }
        rows.push(row);
        under.push(row2.reverse());
      }
      const len = Math.hypot(1, HIP_RISE);
      const up = V(0, 1, front ? -HIP_RISE : HIP_RISE).normalize();
      kit.sheet('tiles', rows, { uv: (i, j, p) => [p.x, (front ? p.z + H.over : L + H.over - p.z) * len], u0: 0.37, v0: 0.11, normal: up });
      kit.sheet('beam', under, { uv: (i, j, p) => [p.x, p.z], colour: [0.8, 0.77, 0.74], normal: up.clone().negate() });
    }
  });

  const inside = V(0, 6, L / 2);
  for (const s of [-1, 1]) {
    const normal = V(s * H.pitch, 1, 0).normalize();
    const down = V(s, -H.pitch, 0).normalize();
    // eaves: the edge of the roof's boards, the tiles' ends over it, the gutter under it
    const N = 15;
    for (let i = 0; i < N; i++) {
      const za = -H.over + ((L + 2 * H.over) * i) / N;
      const zb = -H.over + ((L + 2 * H.over) * (i + 1)) / N;
      const a = V(s * H.eave, slopeTop(H.eave, za), za);
      const b = V(s * H.eave, slopeTop(H.eave, zb), zb);
      kit.polyOut('beam', [a, b, b.clone().add(V(0, -T, 0)), a.clone().add(V(0, -T, 0))], inside, { colour: [0.6, 0.57, 0.54] });
      tileEdge(kit, s > 0 ? a : b, s > 0 ? b : a, down, normal, rand);
    }
    const gy = (z) => slopeTop(H.eave, z) - T - 0.075;
    gutter(kit, V(s * (H.eave + 0.06), gy(-H.over + 0.1) + 0.0, -H.over + 0.1), V(s * (H.eave + 0.06), gy(L + H.over - 0.1) - 0.05, L + H.over - 0.1));
    // the downpipe: back under the eaves to the corner post of the gallery, then to the ground
    {
      const z = L + H.over - 0.35;
      const x0 = s * (H.eave + 0.06);
      const y0 = gy(z) - 0.1;
      const xw = s * (HW + 0.12);
      const gnd = GY(xw, L + 0.2);
      kit.tube('zinc', [V(x0, y0 + 0.04, z), V(x0, y0 - 0.12, z), V(xw + s * 0.25, y0 - 0.9, L + 0.14), V(xw, y0 - 1.25, L + 0.14), V(xw, gnd + 0.3, L + 0.14), V(xw + s * 0.12, gnd + 0.1, L + 0.22)], 0.042, 7, {});
      for (const y of [1.2, 2.6]) board(kit, 'iron', frame(V(xw, y, L + 0.14), V(1, 0, 0)), -0.06, -0.012, 0.06, 0.012, -0.12, 0.05, {});
    }
    // verges at both gables: barge boards and the stepped ends of the tile courses
    for (const front of [true, false]) {
      const z = front ? -H.over : L + H.over;
      const out = V(0, 0, front ? -1 : 1);
      const a = V(s * XH, slopeTop(XH, z), z);
      const b = V(s * H.eave, slopeTop(H.eave, z), z);
      kit.beam('beam', a.clone().add(V(0, -0.12, out.z * 0.014)), b.clone().add(V(0, -0.12, out.z * 0.014)), 0.03, 0.26, { colour: [0.85, 0.82, 0.78] });
      vergeTiles(kit, a, b, normal, out, rand);
    }
    // rafters showing under the overhang
    for (let z = -H.over + 0.32; z < L + H.over - 0.1; z += 0.92) {
      const xa = z < 0.1 || z > L - 0.1 ? 5.6 : HW - 0.25;
      const xb = H.eave - 0.05;
      kit.beam('beam', V(s * xa, slopeTop(xa, z) - T - 0.08, z), V(s * xb, slopeTop(xb, z) - T - 0.08, z), 0.11, 0.15, { cap0: false });
    }
  }
  // lower edges of the half hips
  for (const front of [true, false]) {
    const z = front ? -H.over : L + H.over;
    const normal = V(0, 1, front ? -HIP_RISE : HIP_RISE).normalize();
    const down = V(0, -HIP_RISE, front ? -1 : 1).normalize();
    const a = V(front ? XH : -XH, hipTop(XH, z), z);
    const b = V(front ? -XH : XH, hipTop(XH, z), z);
    kit.polyOut('beam', [a, b, b.clone().add(V(0, -T, 0)), a.clone().add(V(0, -T, 0))], inside, { colour: [0.6, 0.57, 0.54] });
    kit.beam('beam', a.clone().add(V(0, -0.14, front ? -0.014 : 0.014)), b.clone().add(V(0, -0.14, front ? -0.014 : 0.014)), 0.03, 0.2, { colour: [0.85, 0.82, 0.78] });
    tileEdge(kit, a, b, down, normal, rand);
  }
  // ridge and hips, capped with half-round tiles
  const Rf = V(0, slopeTop(0, H.hipZ), H.hipZ);
  const Rb = V(0, slopeTop(0, L - H.hipZ), L - H.hipZ);
  const NR = 6;
  for (let i = 0; i < NR; i++) {
    const za = H.hipZ + ((L - 2 * H.hipZ) * i) / NR;
    const zb = H.hipZ + ((L - 2 * H.hipZ) * (i + 1)) / NR;
    ridgeTiles(kit, V(0, slopeTop(0, za), za), V(0, slopeTop(0, zb), zb), rand);
  }
  for (const s of [-1, 1]) {
    ridgeTiles(kit, Rf.clone().add(V(0, 0.01, 0)), V(s * XH, hipTop(XH, -H.over), -H.over + 0.05), rand, { lift: 0.015 });
    ridgeTiles(kit, Rb.clone().add(V(0, 0.01, 0)), V(s * XH, hipTop(XH, L + H.over), L + H.over - 0.05), rand, { lift: 0.015 });
  }
  // the purlins that carry the roof out over the gables, on their braces
  for (const front of [true, false]) {
    const za = front ? -H.over + 0.3 : L - 0.3;
    const zb = front ? 0.3 : L + H.over - 0.3;
    const dir = front ? -1 : 1;
    for (const s of [-1, 1]) {
      kit.beam('beam', V(s * HW, H.wallTop - 0.41, za), V(s * HW, H.wallTop - 0.41, zb), 0.2, 0.22, {});
      kit.beam('beam', V(s * HW, H.wallTop - 1.9, front ? 0.05 : L - 0.05), V(s * HW, H.wallTop - 0.54, (front ? 0 : L) + dir * 1.5), 0.14, 0.16, {});
      if (!front) {
        kit.beam('beam', V(s * 4.3, roofY(4.3) - T - 0.2, za), V(s * 4.3, roofY(4.3) - T - 0.2, zb), 0.2, 0.22, {});
        kit.beam('beam', V(s * 4.3, roofY(4.3) - 1.8, L - 0.05), V(s * 4.3, roofY(4.3) - T - 0.32, L + 1.5), 0.14, 0.16, {});
      }
    }
  }
}

/** The arched, boarded and painted soffit under the front hip. */
function buildRuendi(kit, rand) {
  const span = 6.0;
  const spring = 5.9;
  const crown = 8.15;
  const R = (span * span + (crown - spring) ** 2) / (2 * (crown - spring));
  const cy = crown - R;
  const zf = -H.over + 0.14;
  const N = 28;
  const arc = [];
  let run = 0;
  for (let i = 0; i <= N; i++) {
    const x = -span + (2 * span * i) / N;
    const y = cy + Math.sqrt(R * R - x * x);
    if (i > 0) run += Math.hypot(x - arc[i - 1][0], y - arc[i - 1][1]);
    arc.push([x, y, run]);
  }
  const under = (x, z) => roofTop(x, z) - T - 0.02;
  kit.solid(() => {
    // the vault: painted boards running from the front to the wall, no two quite the same white
    for (let i = 0; i < 2 * N; i++) {
      const xa = -span + (span * i) / N;
      const xb = -span + (span * (i + 1)) / N;
      const ya = cy + Math.sqrt(R * R - xa * xa);
      const yb = cy + Math.sqrt(R * R - xb * xb);
      const tone = 0.8 + 0.2 * rand();
      kit.poly('paint', [V(xa, ya, zf), V(xb, yb, zf), V(xb, yb, 0.02), V(xa, ya, 0.02)], { colour: [tone * 0.97, tone * 0.98, tone], rough: 0.8 });
    }
    // the boards that close the front between the arch and the roof
    for (let i = 0; i < N; i++) {
      const [xa, ya] = arc[i];
      const [xb, yb] = arc[i + 1];
      kit.poly('darkboards', [V(xb, yb, zf), V(xb, under(xb, zf), zf), V(xa, under(xa, zf), zf), V(xa, ya, zf)], { origin: V(0, 0, zf), uAxis: V(-1, 0, 0) });
    }
  });
  // the moulding along the arch, and three ribs across the vault
  kit.tube('paint', arc.map(([x, y]) => V(x, y - 0.02, zf - 0.03)), 0.055, 6, {});
  for (const z of [zf + 0.5, zf / 2 + 0.3, -0.3]) kit.tube('paint', arc.map(([x, y]) => V(x, y - 0.015, z)), 0.028, 4, { colour: [0.9, 0.9, 0.9] });
  // what carries it: a beam across at the springing, on posts that come up from the gallery
  for (const s of [-1, 1]) {
    kit.beam('beam', V(s * span, H.floor2, zf + 0.14), V(s * span, spring + 0.25, zf + 0.14), 0.2, 0.2, {});
    kit.beam('beam', V(s * span, spring - 0.12, zf + 0.14), V(s * span, spring - 0.12, 0.05), 0.2, 0.2, {});
    kit.beam('beam', V(s * span, spring - 1.5, 0.08), V(s * span, spring - 0.2, zf + 0.95), 0.14, 0.14, {});
    // the little board with a sawn edge that ends the arch
    kit.beam('paint', V(s * (span + 0.02), spring - 0.3, zf - 0.02), V(s * (span + 0.02), spring + 0.3, zf - 0.02), 0.03, 0.26, { colour: [0.85, 0.85, 0.85] });
  }
}

function buildWalls(kit, rand) {
  const y0 = H.base;
  const yt = H.wallTop;
  const yts = yt - 0.2; // the side walls stop under the wall plate
  const G = H.floor2;
  const hip0 = H.hipY + H.over * HIP_RISE; // height of the hip above the gable walls
  const xg = (H.ridge - hip0) / H.pitch;
  const gable = (ya) => [
    [-HW, ya],
    [HW, ya],
    [HW, yts],
    [xg, hip0 - 0.2],
    [-xg, hip0 - 0.2],
    [-HW, yts],
  ];
  const win = { rand, shutterColour: GREEN };

  kit.solid(() => {
    // footing of sandstone blocks, a hand's breadth proud of the walls
    kit.box('stone', -HW - 0.09, -1.4, -0.09, HW + 0.09, y0, H.living + 0.09, { skip: '-y' });

    // --- front gable ---
    const front = new WallPlan(kit, 'timber', frame(V(0, 0, 0), V(-1, 0, 0)), gable(y0), { u0: 0.2, v0: 0.1 });
    front.door(0, y0, 1.12, 2.05, { kind: 'panel', finish: 'shutter', colour: [0.42, 0.72, 0.5], rand, casingFinish: 'paint', casingWidth: 0.1, thresholdFinish: 'stone' });
    for (const c of [-4.65, 4.65]) {
      for (let k = -1; k <= 1; k++) {
        front.window(c + k * 1.04, y0 + 0.95, 0.82, 1.2, { ...win, shutters: k });
        front.window(c + k * 1.04, G + 0.85, 0.82, 1.15, { ...win, shutters: k });
      }
    }
    front.door(0, G + 0.02, 0.92, 1.88, { kind: 'plank', finish: 'darkboards', rand, threshold: false, casingWidth: 0.1 });
    for (let k = -1; k <= 1; k++) front.window(k * 0.98, yt + 1.15, 0.72, 0.95, { ...win, shutters: k === 0 ? 0 : k });
    front.hole(-0.16, 8.75, 0.16, 9.07, 0.12);
    front.build();

    // --- the long sides ---
    for (const s of [-1, 1]) {
      const X = (z) => -s * z; // wall coordinate of a place along the house
      const f = frame(V(s * HW, 0, 0), V(0, 0, -s));
      const rect = (za, zb, ya, yb) => {
        const xa = Math.min(X(za), X(zb));
        const xb = Math.max(X(za), X(zb));
        return [
          [xa, ya],
          [xb, ya],
          [xb, yb],
          [xa, yb],
        ];
      };
      // living quarters
      const living = new WallPlan(kit, 'timber', f, rect(0, H.living, y0, yts), { u0: 0.5 * s, v0: 0.3 });
      for (const z of [1.9, 2.94, 7.06, 8.1]) {
        const end = z < 2 || z > 8 ? (z < 5 ? 1 : -1) * s : 0; // shutters at the outer ends of each pair
        const mid = z > 2.5 && z < 7.5 ? (z < 5 ? -1 : 1) * s : 0;
        living.window(X(z), y0 + 0.95, 0.82, 1.2, { ...win, shutters: end || mid });
        living.window(X(z), G + 0.85, 0.82, 1.15, { ...win, shutters: end || mid });
      }
      if (s > 0) living.door(X(5), y0, 1.0, 2.0, { kind: 'panel', finish: 'shutter', colour: [0.42, 0.72, 0.5], rand, casingFinish: 'paint', casingWidth: 0.09 });
      else living.window(X(5), y0 + 0.95, 0.82, 1.2, { ...win });
      living.door(X(5), G + 0.02, 0.9, 1.85, { kind: 'plank', finish: 'darkboards', rand, threshold: false, casingWidth: 0.09 });
      living.build();
      // threshing floor: upright boards and the great double door
      const tenn = new WallPlan(kit, 'darkboards', f, rect(H.living, H.tenn, -1.0, yts), { depth: 0.14 });
      tenn.door(X(13.1), 0.22, 3.9, 3.9, { kind: 'double', finish: 'darkboards', colour: [0.92, 0.9, 0.88], rand, casingWidth: 0.18, threshold: false });
      tenn.build();
      // stable: plastered masonry below, the hay loft's boards above
      const stable = new WallPlan(kit, 'plaster', f, rect(H.tenn, L, -1.0, 2.8), { depth: 0.22, u0: 0.1, v0: 0.6 });
      const small = { rand, cols: 2, rows: 2, casing: false, sillFinish: 'stone', frameFinish: 'paint' };
      if (s > 0) {
        for (const z of [18.0, 22.6]) stable.door(X(z), GY(s * HW, z) + 0.1, 1.15, 2.0, { kind: 'split', finish: 'shutter', colour: [0.46, 0.76, 0.54], rand, casing: false, depth: 0.2 });
        for (const z of [20.3, 24.1]) stable.window(X(z), 1.3, 0.72, 0.56, small);
      } else {
        for (const z of [17.6, 19.8, 22.0, 24.2]) stable.window(X(z), 1.3, 0.72, 0.56, small);
      }
      stable.build();
      const loft = new WallPlan(kit, 'darkboards', f, rect(H.tenn, L, 2.8, yts), { depth: 0.06 });
      for (const z of [18.4, 22.8]) loft.hole(X(z) - 0.7, 3.45, X(z) + 0.7, 4.6, 0.06);
      loft.build();
      // louvres of the hay loft's openings
      for (const z of [18.4, 22.8]) {
        for (let k = 0; k < 7; k++) {
          const y = 3.5 + k * 0.16;
          kit.poly2('darkboards', [V(s * (HW + 0.03), y, z - 0.7), V(s * (HW + 0.03), y, z + 0.7), V(s * (HW - 0.05), y + 0.13, z + 0.7), V(s * (HW - 0.05), y + 0.13, z - 0.7)], { colour: [0.85, 0.85, 0.85] });
        }
        board(kit, 'beam', f, X(z) - 0.78, 3.37, X(z) + 0.78, 3.45, 0, 0.04, {});
        board(kit, 'beam', f, X(z) - 0.78, 4.6, X(z) + 0.78, 4.68, 0, 0.04, {});
      }
    }

    // --- back gable: masonry below, boards above, the hay door in the middle ---
    const fb = frame(V(0, 0, L), V(1, 0, 0));
    const back = new WallPlan(kit, 'plaster', fb, [[-HW, -1.0], [HW, -1.0], [HW, 2.8], [-HW, 2.8]], { depth: 0.22, u0: 0.4, v0: 0.2 });
    for (const x of [-4.6, -1.6, 1.6, 4.6]) back.window(x, 1.3, 0.72, 0.56, { rand, cols: 2, rows: 2, casing: false, sillFinish: 'stone' });
    back.build();
    const loft = new WallPlan(kit, 'darkboards', fb, gable(2.8), { depth: 0.06 });
    loft.door(0, 5.5, 1.5, 1.7, { kind: 'double', finish: 'darkboards', colour: [0.9, 0.9, 0.9], rand, threshold: false, casingWidth: 0.1, depth: 0.08 });
    loft.hole(-0.15, 8.8, 0.15, 9.1, 0.06);
    loft.build();
  });

  // --- the timber frame that shows on the walls --------------------------------------------
  const post = (x, z, ya, yb, w = 0.24) => kit.box('beam', x - w / 2, ya, z - w / 2, x + w / 2, yb, z + w / 2, { turn: true, skip: '-y+y' });
  for (const s of [-1, 1]) {
    for (const z of [0, 5, H.living, H.tenn, 20.6, L]) post(s * (HW + 0.025), z === 0 ? -0.02 : z === L ? L + 0.02 : z, z > H.tenn ? 2.8 : z >= H.living ? GY(s * HW, z) + 0.1 : y0, yts);
    kit.box('beam', s * HW - 0.1, G - 0.15, -0.1, s * HW + 0.1, G + 0.1, H.living + 0.1, {});
    kit.box('beam', s * HW - 0.11, yt - 0.52, -0.4, s * HW + 0.11, yt - 0.29, L + 0.4, {});
    kit.box('beam', s * HW - 0.1, 2.72, H.tenn, s * HW + 0.1, 2.9, L + 0.1, {});
    kit.box('beam', s * HW - 0.1, y0, -0.1, s * HW + 0.1, y0 + 0.2, H.living, {});
  }
  for (const x of [-2.55, 2.55]) post(x, -0.03, y0, yt + 0.25);
  kit.box('beam', -HW - 0.1, G - 0.15, -0.09, HW + 0.1, G + 0.1, 0.09, {});
  kit.box('beam', -HW - 0.1, yt - 0.02, -0.09, HW + 0.1, yt + 0.22, 0.09, {});
  kit.box('beam', -HW - 0.1, y0, -0.085, HW + 0.1, y0 + 0.2, 0.085, {});
  kit.box('beam', -HW - 0.1, 2.72, L - 0.1, HW + 0.1, 2.9, L + 0.1, {});
  // a carved frieze of little blocks under the beams of the front
  for (const y of [G - 0.2, yt - 0.07]) {
    for (let x = -HW + 0.3; x < HW - 0.25; x += 0.16) kit.box('beam', x, y, -0.115, x + 0.08, y + 0.05, -0.085, { skip: '+z', colour: [0.9, 0.9, 0.9] });
  }
}

function buildGalleries(kit, rand) {
  const y0 = H.base;
  const G = H.floor2;
  const gd = 1.25; // depth of the front gallery
  const gx = HW + 1.15; // how far out the side galleries reach
  const floorTone = [0.8, 0.78, 0.76];
  kit.solid(() => {
    kit.box('timber', -gx, G - 0.06, -gd, gx, G, 0, { colour: floorTone });
    for (const s of [-1, 1]) kit.box('timber', Math.min(s * HW, s * gx), G - 0.06, 0, Math.max(s * HW, s * gx), G, H.living, { colour: floorTone });
  });
  // joists under the floors, their ends cut to a curve
  for (let x = -gx + 0.25; x <= gx - 0.2; x += 0.98) kit.beam('beam', V(x, G - 0.15, -gd - 0.14), V(x, G - 0.15, 0.1), 0.13, 0.18, {});
  for (const s of [-1, 1]) {
    for (let z = 0.6; z < H.living; z += 0.98) kit.beam('beam', V(s * (HW - 0.1), G - 0.15, z), V(s * (gx + 0.12), G - 0.15, z), 0.13, 0.18, {});
  }
  // railings with their flowers
  balustrade(kit, V(-gx, G, -gd), V(gx, G, -gd), 0.98, rand, { out: V(0, 0, -1) });
  flowerBox(kit, V(-gx + 0.15, G + 0.84, -gd), V(gx - 0.15, G + 0.84, -gd), V(0, 0, -1), rand, { lush: 1.25 });
  for (const s of [-1, 1]) {
    balustrade(kit, V(s * gx, G, -gd), V(s * gx, G, H.living), 0.86, rand, { out: V(s, 0, 0) });
    balustrade(kit, V(s * HW, G, H.living), V(s * gx, G, H.living), 0.86, rand, { out: V(0, 0, 1) });
    flowerBox(kit, V(s * gx, G + 0.02, 0.4), V(s * gx, G + 0.02, H.living - 0.2), V(s, 0, 0), rand, { lush: 0.8 });
  }
  // posts: under the front gallery, and those of the side galleries that run up to the rafters
  for (const x of [-gx + 0.05, -4.6, 4.6, gx - 0.05]) {
    const py = GY(x, -gd) + 0.14;
    kit.beam('beam', V(x, py, -gd), V(x, G - 0.22, -gd), 0.18, 0.18, {});
    board(kit, 'stone', frame(V(x, py, -gd - 0.16), V(-1, 0, 0)), -0.16, -0.6, 0.16, 0, -0.32, 0, { back: true, tile: 1 });
  }
  for (const s of [-1, 1]) {
    for (const z of [-gd, 3.3, 6.6, H.living]) {
      const top = slopeTop(gx, z) - T - 0.15;
      const py = GY(s * gx, z) + 0.14;
      kit.beam('beam', V(s * gx, z === -gd ? G : py, z), V(s * gx, top, z), 0.16, 0.16, {});
      if (z !== -gd) board(kit, 'stone', frame(V(s * gx, py, z - 0.15), V(-1, 0, 0)), -0.15, -0.6, 0.15, 0, -0.3, 0, { back: true, tile: 1 });
    }
  }
  // the upper gallery under the arch
  {
    const y = H.wallTop + 0.25;
    const x1 = 5.1;
    kit.solid(() => kit.box('timber', -x1, y - 0.06, -1.0, x1, y, 0, { colour: floorTone }));
    for (let x = -x1 + 0.3; x <= x1; x += 1.05) kit.beam('beam', V(x, y - 0.14, -1.1), V(x, y - 0.14, 0.1), 0.12, 0.16, {});
    balustrade(kit, V(-x1, y, -1.0), V(x1, y, -1.0), 0.9, rand, { out: V(0, 0, -1) });
    for (const s of [-1, 1]) balustrade(kit, V(s * x1, y, -1.0), V(s * x1, y, 0), 0.9, rand, { out: V(s, 0, 0) });
    flowerBox(kit, V(-x1 + 0.2, y + 0.76, -1.0), V(x1 - 0.2, y + 0.76, -1.0), V(0, 0, -1), rand, { lush: 1.2 });
  }
}

function buildChimney(kit) {
  const x0 = 1.6;
  const x1 = 2.4;
  const z0 = 5.2;
  const z1 = 6.0;
  const top = H.ridge + 0.85;
  kit.solid(() => kit.box('plaster', x0, roofY(x1) - 0.5, z0, x1, top, z1, { skip: '-y', colour: [0.86, 0.84, 0.8] }));
  // lead flashing where it comes through the tiles
  for (const [xa, xb, za, zb] of [
    [x0 - 0.06, x1 + 0.06, z0 - 0.06, z0],
    [x0 - 0.06, x1 + 0.06, z1, z1 + 0.06],
    [x0 - 0.06, x0, z0, z1],
    [x1, x1 + 0.06, z0, z1],
  ]) {
    kit.box('zinc', xa, roofY(xb) - 0.1, za, xb, roofY(xa) + 0.28, zb, { skip: '-y', colour: [0.6, 0.6, 0.62] });
  }
  // the head: a projecting course, then a slab on four little piers, black with soot underneath
  kit.box('concrete', x0 - 0.07, top, z0 - 0.07, x1 + 0.07, top + 0.1, z1 + 0.07, {});
  kit.box('dark', x0 + 0.1, top + 0.1, z0 + 0.1, x1 - 0.1, top + 0.105, z1 - 0.1, {});
  for (const x of [x0 + 0.06, x1 - 0.06]) {
    for (const z of [z0 + 0.06, z1 - 0.06]) kit.box('plaster', x - 0.07, top + 0.1, z - 0.07, x + 0.07, top + 0.36, z + 0.07, { skip: '-y+y', colour: [0.3, 0.28, 0.27] });
  }
  kit.box('concrete', x0 - 0.1, top + 0.36, z0 - 0.1, x1 + 0.1, top + 0.45, z1 + 0.1, { colour: [0.7, 0.68, 0.66] });
  // soot running down from the mouth
  kit.box('plaster', x0 - 0.004, top - 0.5, z0 - 0.004, x1 + 0.004, top, z1 + 0.004, { skip: '-y+y', colour: [0.42, 0.4, 0.39] });
}

function buildAround(kit, rand) {
  const y0 = H.base;
  // steps up to the front door
  const stair = (f, width, gy, opt) => {
    const count = Math.max(2, Math.round((y0 - gy) / 0.19));
    steps(kit, f, width, (y0 - gy) / count, count, opt);
  };
  stair(frame(V(0, y0, 0), V(-1, 0, 0)), 2.3, GY(0, -1.9), { tread: 0.34, landing: 0.95 });
  // steps to the kitchen door on the east side
  stair(frame(V(HW, y0, 5), V(0, 0, -1)), 1.6, GY(HW + 1.5, 5), { tread: 0.3, landing: 0.7 });
  // firewood stacked under the east gallery, either side of the kitchen door
  // (up to the window sills, as it is done)
  const stack = (x, z, r, length, top) => {
    const gy = GY(x, z - r.z * length * 0.5) - 0.02;
    woodStack(kit, frame(V(x, gy, z), r), length, top - gy, 0.5, rand);
  };
  stack(HW + 0.62, 4.1, V(0, 0, -1), 3.6, 1.44);
  stack(HW + 0.62, 9.6, V(0, 0, -1), 3.6, 1.3);
  // and along the west wall
  stack(-HW - 0.62, 0.5, V(0, 0, 1), 9.0, 1.42);
  // the bench by the front door
  const b = frame(V(-1.5, GY(-2.4, -0.3), -0.1), V(-1, 0, 0));
  board(kit, 'oldplank', b, 0, 0.43, 1.9, 0.48, 0.0, 0.42, { back: true });
  board(kit, 'oldplank', b, 0, 0.7, 1.9, 0.92, 0.0, 0.03, {});
  for (const x of [0.12, 1.78]) {
    board(kit, 'oldplank', b, x - 0.025, 0, x + 0.025, 0.43, 0.02, 0.4, { back: true, grain: 'y' });
  }
  // a concrete apron before each stable door
  for (const z of [18.0, 22.6]) {
    const gy = GY(HW + 0.5, z);
    kit.box('concrete', HW, gy - 0.4, z - 0.85, HW + 1.1, gy + 0.07, z + 0.85, { skip: '-y-x' });
  }
  // ramps of packed earth and cobbles up to the threshing floor's doors
  for (const s of [-1, 1]) {
    const rows = [];
    for (let j = 0; j <= 4; j++) {
      const t = j / 4;
      const row = [];
      for (let i = 0; i <= 6; i++) {
        const z = 10.6 - t * 0.9 + ((5.0 + t * 1.8) * i) / 6;
        const edge = Math.min(i, 6 - i) === 0 ? 0.1 * t : 0;
        const x = s * (HW + 0.1 + t * 3.2);
        const k = (1 - t) ** 1.3;
        row.push(V(x, 0.2 * k + (GY(x, z) - 0.05 * t) * (1 - k) - edge, z));
      }
      rows.push(s > 0 ? row : row.reverse());
    }
    kit.solid(() => kit.sheet('cobble', rows, { uv: (i, j, p) => [p.z, p.x], colour: [0.9, 0.88, 0.84] }));
  }
}

/** `groundY(x, z)`: the land's height around the house in the house's own frame (flat if left out). */
export function buildFarmhouse(kit, seed = 5, groundY = null) {
  const rand = rng(seed);
  GY = groundY || (() => 0);
  buildWalls(kit, rand);
  buildRoof(kit, rand);
  buildRuendi(kit, rand);
  buildGalleries(kit, rand);
  buildChimney(kit);
  buildAround(kit, rand);
}
