// What stands and lies about a farmyard: the fountain, the kitchen garden behind
// its pickets, the dung heap, carts and barrows, churns waiting for the milk
// lorry, tools left where the work stopped. Small things, each built around its
// own origin at ground level unless it says otherwise.
import { THREE } from '../three.js';
import { V } from './buildkit.js';
import { frame, board } from './build-parts.js';
import { LEAF } from './build-leaves.js';

const UP = V(0, 1, 0);
const TAU = Math.PI * 2;

/** Run fn in a frame whose y axis lies along `axis`, with its origin at c. */
function along(kit, c, axis, fn) {
  const q = new THREE.Quaternion().setFromUnitVectors(UP, axis.clone().normalize());
  kit.within(new THREE.Matrix4().makeRotationFromQuaternion(q).setPosition(c), fn);
}

/** A spoked wooden wheel with its iron tyre: centre c, axle along `axis`, radius R. */
export function wheel(kit, c, axis, R, { spokes = 12, width = 0.06, finish = 'oldplank' } = {}) {
  along(kit, c, axis, () => {
    const h = width / 2;
    kit.lathe(finish, 0, 0, 0, [[R - 0.075, -h], [R - 0.006, -h], [R - 0.006, h], [R - 0.075, h], [R - 0.075, -h]], 20, {});
    kit.lathe('iron', 0, 0, 0, [[R - 0.006, -h - 0.004], [R, -h - 0.004], [R, h + 0.004], [R - 0.006, h + 0.004]], 20, {});
    kit.lathe(finish, 0, 0, 0, [[0.001, -0.11], [0.05, -0.11], [0.075, -0.05], [0.075, 0.05], [0.05, 0.11], [0.001, 0.11]], 10, {});
    for (let k = 0; k < spokes; k++) {
      const a = (k / spokes) * TAU;
      kit.beam(finish, V(Math.cos(a) * 0.06, 0, Math.sin(a) * 0.06), V(Math.cos(a) * (R - 0.07), 0, Math.sin(a) * (R - 0.07)), 0.04, 0.035, { cap0: false, cap1: false, up: UP });
    }
  });
}

/** A ladder from a (foot) to b (head); `side` is the direction its rungs run in. */
export function ladder(kit, a, b, side, { width = 0.42, finish = 'greywood' } = {}) {
  const s = side.clone().normalize().multiplyScalar(width / 2);
  const len = a.distanceTo(b);
  const up = V(0, 0, 0).subVectors(b, a).normalize().cross(s).normalize();
  for (const k of [-1, 1]) kit.beam(finish, a.clone().addScaledVector(s, k), b.clone().addScaledVector(s, k), 0.035, 0.07, { up });
  for (let d = 0.3; d < len - 0.15; d += 0.29) {
    const p = a.clone().lerp(b, d / len);
    kit.log(finish, p.clone().sub(s), p.clone().add(s), 0.016, 5, { cap: false });
  }
}

/** A milk churn of tinned steel. */
export function churn(kit, x, y, z, rand, tone = 1) {
  const c = [0.92 * tone, 0.93 * tone, 0.95 * tone];
  kit.lathe('alu', x, y, z, [[0.165, 0], [0.18, 0.02], [0.18, 0.4], [0.165, 0.46], [0.118, 0.535], [0.118, 0.585], [0.14, 0.6], [0.14, 0.625], [0.06, 0.64], [0.001, 0.64]], 14, { colour: c, rough: 0.34 + rand() * 0.15 });
  const turn = rand() * Math.PI;
  for (const s of [-1, 1]) {
    const dx = Math.cos(turn) * s;
    const dz = Math.sin(turn) * s;
    kit.tube('alu', [V(x + dx * 0.165, y + 0.4, z + dz * 0.165), V(x + dx * 0.21, y + 0.44, z + dz * 0.21), V(x + dx * 0.21, y + 0.5, z + dz * 0.21), V(x + dx * 0.13, y + 0.53, z + dz * 0.13)], 0.009, 4, { colour: c });
  }
}

/** A zinc bucket with its bail. */
export function bucket(kit, x, y, z, rand, { finish = 'zinc', r = 0.14, h = 0.27 } = {}) {
  kit.lathe(finish, x, y, z, [[r * 0.74, 0], [r, h], [r + 0.008, h], [r + 0.008, h - 0.012]], 12, { capBottom: true });
  kit.lathe(finish, x, y, z, [[r - 0.004, h], [r * 0.74 - 0.004, 0.012], [0.001, 0.012]], 12, { colour: [0.55, 0.55, 0.55] });
  const a = rand() * Math.PI;
  const dx = Math.cos(a) * (r + 0.006);
  const dz = Math.sin(a) * (r + 0.006);
  const lean = 0.06 + rand() * 0.05;
  kit.tube('iron', [V(x - dx, y + h - 0.01, z - dz), V(x - dx * 0.7 - dz * lean, y + h + 0.01, z - dz * 0.7 + dx * lean), V(x - dz * lean * 1.5, y + h + 0.02, z + dx * lean * 1.5), V(x + dx * 0.7 - dz * lean, y + h + 0.01, z + dz * 0.7 + dx * lean), V(x + dx, y + h - 0.01, z + dz)], 0.004, 4, {});
}

/** A watering can. */
export function wateringCan(kit, x, y, z, turn, tint = [0.62, 0.86, 0.7]) {
  kit.place(x, y, z, turn, () => {
    kit.lathe('zinc', 0, 0, 0, [[0.115, 0], [0.12, 0.28], [0.1, 0.3]], 12, { capBottom: true, colour: tint });
    kit.lathe('zinc', 0, 0, 0, [[0.1, 0.3], [0.001, 0.3]], 12, { colour: [0.2, 0.22, 0.2] });
    kit.tube('zinc', [V(0.1, 0.05, 0), V(0.22, 0.17, 0), V(0.36, 0.33, 0)], (i) => 0.022 - 0.004 * i, 6, { colour: tint });
    along(kit, V(0.36, 0.33, 0), V(0.66, 0.75, 0), () => kit.lathe('zinc', 0, 0, 0, [[0.014, 0], [0.045, 0.05], [0.001, 0.055]], 8, { colour: tint }));
    kit.tube('zinc', [V(-0.1, 0.24, 0), V(-0.2, 0.22, 0), V(-0.22, 0.12, 0), V(-0.115, 0.06, 0)], 0.008, 4, { colour: tint });
    kit.tube('zinc', [V(-0.07, 0.3, 0), V(-0.02, 0.4, 0), V(0.07, 0.3, 0)], 0.008, 4, { colour: tint });
  });
}

/** A flower pot with a geranium in it. */
export function flowerPot(kit, x, y, z, rand, size = 1) {
  const r = 0.13 * size;
  kit.lathe('matte', x, y, z, [[r * 0.66, 0], [r * 0.94, r * 1.45], [r, r * 1.45], [r, r * 1.75], [r * 0.9, r * 1.75]], 10, { colour: [0.62 + rand() * 0.1, 0.27, 0.16], capBottom: true });
  kit.lathe('soil', x, y, z, [[r * 0.9, r * 1.66], [0.001, r * 1.66]], 10, {});
  const pink = rand() < 0.3;
  const turn = rand() * Math.PI;
  const h = (0.4 + rand() * 0.15) * size;
  const w = 0.34 * size;
  for (let k = 0; k < 2; k++) {
    const a = turn + (k * Math.PI) / 2;
    const d = V(Math.cos(a) * w * 0.5, 0, Math.sin(a) * w * 0.5);
    const m = V(x, y + r * 1.5, z);
    kit.card('leaf', m.clone().sub(d), m.clone().add(d), m.clone().add(d).add(V(0, h, 0)), m.clone().sub(d).add(V(0, h, 0)), pink ? LEAF.geraniumPink : LEAF.geranium, { normal: UP });
  }
}

/** Two cards crossed: a plant. `cell` from LEAF; w, h in metres. */
export function plant(kit, x, y, z, cell, w, h, rand, { tone = 1, cards = 2, lean = 0.08, tint = [1, 1, 1] } = {}) {
  const turn = rand() * Math.PI;
  const t = tone * (0.85 + rand() * 0.3);
  for (let k = 0; k < cards; k++) {
    const a = turn + (k * Math.PI) / cards;
    const d = V(Math.cos(a) * w * 0.5, 0, Math.sin(a) * w * 0.5);
    const top = V((rand() - 0.5) * lean, h, (rand() - 0.5) * lean);
    const m = V(x, y, z);
    kit.card('leaf', m.clone().sub(d), m.clone().add(d), m.clone().add(d).add(top), m.clone().sub(d).add(top), cell, { normal: UP, colour: [t * tint[0], t * tint[1], t * tint[2]] });
  }
}

/** A card lying nearly flat: a head of lettuce or cabbage seen from above. */
function rosette(kit, x, y, z, cell, size, rand, tone = 1) {
  const a = rand() * TAU;
  const r = size * 0.5;
  const tilt = () => (rand() - 0.5) * 0.06;
  const p = (k) => V(x + Math.cos(a + (k * Math.PI) / 2) * r * 1.41, y + size * 0.22 + tilt(), z + Math.sin(a + (k * Math.PI) / 2) * r * 1.41);
  const t = tone * (0.85 + rand() * 0.3);
  kit.card('leaf', p(0), p(1), p(2), p(3), cell, { normal: UP, colour: [t, t, t] });
  plant(kit, x, y, z, LEAF.foliage, size * 0.9, size * 0.42, rand, { tone: tone * 0.9, lean: 0 });
}

/** A small bale of straw as the baler leaves them: 0.9 x 0.46 x 0.36 m, lying at (x, y, z). */
export function strawBale(kit, x, y, z, turn, rand, finish = 'straw') {
  kit.place(x, y, z, turn, () => {
    const t = 0.9 + rand() * 0.25;
    kit.box(finish, -0.45, 0, -0.23, 0.45, 0.36, 0.23, { skip: '-y', colour: [t, t * 0.98, t * 0.9], tile: [1.5, 1.2], turn: true });
    for (const bx of [-0.2, 0.2]) {
      kit.tube('matte', [V(bx, 0.005, -0.236), V(bx, 0.366, -0.236), V(bx, 0.366, 0.236), V(bx, 0.005, 0.236)], 0.006, 3, { colour: [0.5, 0.36, 0.16] });
    }
  });
}

/** A big round bale lying on its side, its axis along `turn`. */
export function roundBale(kit, x, y, z, turn, rand, finish = 'straw') {
  const t = 1.08 + rand() * 0.22; // (this year's straw: as pale as the stubble it lies on)
  kit.place(x, y, z, turn, () => {
    kit.solid(() => {
      along(kit, V(-0.6, 0.63, 0), V(1, 0, 0), () => {
        kit.lathe(finish, 0, 0, 0, [[0.001, 0], [0.56, 0], [0.64, 0.05], [0.65, 0.6], [0.64, 1.15], [0.56, 1.2], [0.001, 1.2]], 20, { colour: [t * 1.42, t * 1.33, t * 1.06], crease: 1.2, tile: [1.3, 2.4], turn: true });
      });
    });
  });
}

// ---------------------------------------------------------------------------------------------

/** A patch of paving that lies on the land: its rim dips into the ground so that it has no edge. */
export function pavement(kit, finish, x0, z0, x1, z1, G, rand, { lift = 0.035, cell = 1.1, colour = [1, 1, 1], ragged = 0.5 } = {}) {
  const nx = Math.max(2, Math.round((x1 - x0) / cell));
  const nz = Math.max(2, Math.round((z1 - z0) / cell));
  const rows = [];
  for (let j = 0; j <= nx; j++) {
    const row = [];
    for (let i = 0; i <= nz; i++) {
      const rim = i === 0 || j === 0 || i === nz || j === nx;
      const x = x0 + ((x1 - x0) * j) / nx + (rim ? (rand() - 0.5) * ragged : 0);
      const z = z0 + ((z1 - z0) * i) / nz + (rim ? (rand() - 0.5) * ragged : 0);
      row.push(V(x, G(x, z) + (rim ? -0.02 - rand() * 0.22 : lift + rand() * 0.012), z));
    }
    rows.push(row);
  }
  kit.sheet(finish, rows, { uv: (i, j, p) => [p.x, p.z], colour });
}

/** The fountain: a long trough hewn from one stone, the stock with its iron pipe, water running day and night. */
export function fountain(kit, rand) {
  const L = 1.6; // half length of the trough
  const W = 0.52;
  const H = 0.74;
  const wall = 0.13;
  const level = H - 0.085;
  const tone = { colour: [1.12, 1.1, 1.04], tile: 2.6 };
  kit.solid(() => {
    // outside and rim
    kit.box('concrete', -L, -0.3, -W, L, H, W, { skip: '-y+y', ...tone });
    for (const [xa, xb, za, zb] of [
      [-L, L, -W, -W + wall],
      [-L, L, W - wall, W],
      [-L, -L + wall, -W + wall, W - wall],
      [L - wall, L, -W + wall, W - wall],
    ]) {
      kit.poly('concrete', [V(xa, H, zb), V(xb, H, zb), V(xb, H, za), V(xa, H, za)], tone);
    }
    // inside
    const xi = L - wall;
    const zi = W - wall;
    const inner = { ...tone, colour: [0.6, 0.66, 0.56] };
    kit.poly('concrete', [V(-xi, 0.2, -zi), V(-xi, H, -zi), V(xi, H, -zi), V(xi, 0.2, -zi)], inner);
    kit.poly('concrete', [V(xi, 0.2, zi), V(xi, H, zi), V(-xi, H, zi), V(-xi, 0.2, zi)], inner);
    kit.poly('concrete', [V(-xi, 0.2, zi), V(-xi, H, zi), V(-xi, H, -zi), V(-xi, 0.2, -zi)], inner);
    kit.poly('concrete', [V(xi, 0.2, -zi), V(xi, H, -zi), V(xi, H, zi), V(xi, 0.2, zi)], inner);
    // the stock at the back of one end
    kit.box('concrete', -L + 0.18, -0.3, W, -L + 0.62, 1.42, W + 0.42, { skip: '-y', ...tone });
    kit.box('concrete', -L + 0.13, 1.42, W - 0.05, -L + 0.67, 1.5, W + 0.47, { ...tone });
  });
  kit.lathe('concrete', -L + 0.4, 1.5, W + 0.21, [[0.2, 0], [0.17, 0.1], [0.09, 0.2], [0.001, 0.24]], 10, tone);
  // the pipe, and the water falling from it
  const px = -L + 0.4;
  const spout = V(px, 1.03, W - 0.36);
  kit.tube('iron', [V(px, 1.12, W + 0.02), V(px, 1.14, W - 0.2), V(px, 1.11, W - 0.33), spout], 0.02, 7, { colour: [1.3, 1.1, 0.95] });
  kit.lathe('iron', px, 1.12, W - 0.02, [[0.05, -0.05], [0.05, 0.05]], 8, {});
  const jet = [];
  for (let k = 0; k <= 6; k++) {
    const t = k / 6;
    jet.push(V(px, spout.y - (spout.y - level) * t * t, spout.z - 0.07 * t));
  }
  kit.tube('water', jet, (i) => 0.011 + 0.0012 * i, 6, { rough: 1 });
  const hit = jet[jet.length - 1];
  kit.poly('water', [V(-L + wall, level, -W + wall), V(-L + wall, level, W - wall), V(L - wall, level, W - wall), V(L - wall, level, -W + wall)], { tile: 1, origin: hit, uAxis: V(1, 0, 0), u0: 0, v0: 0, rough: 0 });
  // the overflow: a notch at the far end, and the stain it leaves
  kit.box('dark', L - 0.02, H - 0.1, -0.06, L + 0.004, H - 0.02, 0.06, { skip: '-x' });
  kit.poly('concrete', [V(L + 0.006, -0.1, 0.1), V(L + 0.006, H - 0.1, 0.07), V(L + 0.006, H - 0.1, -0.07), V(L + 0.006, -0.1, -0.1)], { colour: [0.36, 0.42, 0.3], tile: 2 });
  // an iron bar across to stand the bucket on
  for (const x of [px - 0.16, px + 0.16]) kit.beam('iron', V(x, H + 0.012, -W + 0.02), V(x, H + 0.012, W - 0.02), 0.03, 0.018, {});
}

/**
 * A picket fence from a to b on the land (world coordinates; G gives the land's height).
 * `gate`: [from, to] in metres along it, left open for a gate that is then hung there.
 */
export function picketFence(kit, a, b, G, rand, { height = 0.95, gate = null, finish = 'greywood' } = {}) {
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const dx = (b.x - a.x) / len;
  const dz = (b.z - a.z) / len;
  const at = (d, y = 0, off = 0) => {
    const x = a.x + dx * d - dz * off;
    const z = a.z + dz * d + dx * off;
    return V(x, G(x, z) + y, z);
  };
  // posts, and two rails between each pair
  const n = Math.max(1, Math.round(len / 2.1));
  const stops = [];
  for (let k = 0; k <= n; k++) stops.push((len * k) / n);
  if (gate) stops.push(gate[0], gate[1]);
  stops.sort((p, q) => p - q);
  for (const d of stops) {
    const p = at(d, 0, 0.05);
    const lean = V((rand() - 0.5) * 0.04, height + 0.12, (rand() - 0.5) * 0.04);
    kit.beam(finish, p.clone().add(V(0, -0.2, 0)), p.clone().add(lean), 0.09, 0.09, {});
  }
  for (let k = 0; k < stops.length - 1; k++) {
    const d0 = stops[k];
    const d1 = stops[k + 1];
    const open = gate && d0 >= gate[0] - 1e-6 && d1 <= gate[1] + 1e-6;
    if (open) continue;
    for (const y of [0.26, height - 0.22]) kit.beam(finish, at(d0, y, 0.02), at(d1, y, 0.02), 0.035, 0.075, {});
    for (let d = d0 + 0.07; d < d1 - 0.03; d += 0.115) {
      const w = 0.055 + rand() * 0.012;
      const h = height + (rand() - 0.5) * 0.05;
      const base = at(d, 0.07, -0.012);
      const f = frame(base, V(dx, 0, dz), V((rand() - 0.5) * 0.02, 1, 0).normalize());
      const tone = 0.82 + rand() * 0.3;
      kit.shape(finish, f.at(-w / 2, 0, 0.011), f.r, f.u, [[0, 0], [w, 0], [w, h - 0.05], [w / 2, h], [0, h - 0.05]], 0.022, { back: true, colour: [tone, tone, tone * 0.98], turn: !kit.finish(finish).grainV });
    }
  }
  if (gate) {
    // the gate: ajar
    const hinge = at(gate[0], 0.1, 0);
    const w = gate[1] - gate[0] - 0.04;
    const ang = Math.atan2(dz, dx) - 0.5;
    const f = frame(hinge, V(Math.cos(ang), 0, Math.sin(ang)));
    for (const y of [0.16, height - 0.32]) board(kit, finish, f, 0.02, y, w, y + 0.07, -0.035, 0, { back: true });
    kit.beam(finish, f.at(0.05, 0.2, -0.02), f.at(w - 0.03, height - 0.3, -0.02), 0.03, 0.06, {});
    for (let x = 0.06; x < w; x += 0.115) {
      const h = height - 0.03;
      kit.shape(finish, f.at(x - 0.03, 0, 0.022), f.r, f.u, [[0, 0], [0.06, 0], [0.06, h - 0.05], [0.03, h], [0, h - 0.05]], 0.022, { back: true, turn: !kit.finish(finish).grainV });
    }
  }
}

/** The kitchen garden inside its fence: beds of vegetables, beans on their poles, flowers along the pickets. */
export function garden(kit, g, G, rand) {
  const { x0, x1, z0, z1 } = g;
  const P = (x, z, y = 0) => V(x, G(x, z) + y, z);
  // fence, with the gate towards the kitchen door
  picketFence(kit, P(x0, z1), P(x0, z0), G, rand, { gate: [z1 - z0 - 3.0, z1 - z0 - 2.0] });
  picketFence(kit, P(x0, z0), P(x1, z0), G, rand);
  picketFence(kit, P(x1, z0), P(x1, z1), G, rand);
  picketFence(kit, P(x1, z1), P(x0, z1), G, rand);
  // beds either side of a path
  const mid = (x0 + x1) / 2;
  const kinds = ['lettuce', 'beans', 'cabbage', 'leek', 'flowers', 'cabbage', 'leek', 'lettuce'];
  let n = 0;
  for (const side of [-1, 1]) {
    const bx0 = side < 0 ? x0 + 0.55 : mid + 0.4;
    const bx1 = side < 0 ? mid - 0.4 : x1 - 0.55;
    for (let k = 0; k < 4; k++) {
      const bz0 = z0 + 0.6 + k * ((z1 - z0 - 1.2) / 4) + 0.2;
      const bz1 = z0 + 0.6 + (k + 1) * ((z1 - z0 - 1.2) / 4) - 0.2;
      // the bed: raked earth, a hand higher than the path
      const rows = [];
      for (let j = 0; j <= 4; j++) {
        const row = [];
        for (let i = 0; i <= 4; i++) {
          const x = bx0 + ((bx1 - bx0) * j) / 4;
          const z = bz0 + ((bz1 - bz0) * i) / 4;
          const rim = i === 0 || j === 0 || i === 4 || j === 4;
          row.push(P(x, z, rim ? -0.03 : 0.07 + rand() * 0.025));
        }
        rows.push(row);
      }
      kit.sheet('soil', rows, { uv: (i, j, p) => [p.x, p.z] });
      const kind = kinds[n++ % kinds.length];
      const along = (step, fn) => {
        for (let x = bx0 + 0.3; x < bx1 - 0.2; x += step[0]) {
          for (let z = bz0 + 0.3; z < bz1 - 0.2; z += step[1]) fn(x + (rand() - 0.5) * 0.06, z + (rand() - 0.5) * 0.06);
        }
      };
      if (kind === 'lettuce') along([0.36, 0.34], (x, z) => rand() < 0.9 && rosette(kit, x, G(x, z) + 0.06, z, LEAF.lettuce, 0.3 + rand() * 0.06, rand));
      else if (kind === 'cabbage') along([0.52, 0.5], (x, z) => rand() < 0.92 && rosette(kit, x, G(x, z) + 0.07, z, LEAF.cabbage, 0.46 + rand() * 0.08, rand));
      else if (kind === 'leek') along([0.34, 0.24], (x, z) => plant(kit, x, G(x, z) + 0.05, z, LEAF.leek, 0.3, 0.42 + rand() * 0.12, rand, { tint: [0.86, 0.8, 0.62] }));
      else if (kind === 'flowers') along([0.42, 0.4], (x, z) => plant(kit, x, G(x, z) + 0.04, z, rand() < 0.75 ? LEAF.flowers : LEAF.geranium, 0.5, 0.5 + rand() * 0.2, rand));
      else {
        // runner beans: poles tied in fours
        for (let x = bx0 + 0.6; x < bx1 - 0.4; x += 1.15) {
          for (let z = bz0 + 0.55; z < bz1 - 0.4; z += 1.0) {
            const top = P(x, z, 2.15);
            for (let q = 0; q < 4; q++) {
              const a = (q / 4) * TAU + 0.6;
              const foot = P(x + Math.cos(a) * 0.36, z + Math.sin(a) * 0.36, -0.05);
              const tip = top.clone().add(V(-Math.cos(a) * 0.08, 0.25, -Math.sin(a) * 0.08));
              kit.log('greywood', foot, tip, 0.016, 5, { cap: false });
              for (let h = 0.15; h < 1.8; h += 0.48) {
                const m = foot.clone().lerp(tip, h / 2.4);
                // (no two alike: some leaves broad, some hanging, the lower ones darker: own numbers, not the shared ones)
                const u = Math.abs(Math.sin(m.x * 12.9898 + m.z * 78.233 + h * 37.719) * 43758.5453) % 1;
                const dim = 0.74 + 0.3 * u - 0.12 * (1 - h / 1.8);
                plant(kit, m.x, m.y - 0.06 * u, m.z, LEAF.beans, 0.34 + 0.2 * u - h * 0.05, 0.4 + 0.22 * (1 - u), rand, { lean: 0.1 + 0.2 * u, tint: [0.7 * dim, 0.66 * dim, 0.4 * dim] });
              }
            }
          }
        }
      }
    }
  }
  // flowers and a few sunflowers inside the pickets on the road side, weeds at the foot of the fence
  for (let z = z0 + 0.5; z < z1 - 0.3; z += 0.45) {
    const x = x1 - 0.28;
    plant(kit, x, G(x, z), z, LEAF.flowers, 0.55, 0.5 + rand() * 0.25, rand);
  }
  for (let k = 0; k < 6; k++) {
    const x = x1 - 0.45 - rand() * 0.3;
    const z = z0 + 0.6 + k * 0.75 + rand() * 0.3;
    const h = 1.7 + rand() * 0.6;
    const base = P(x, z);
    const head = base.clone().add(V(0.1, h, (rand() - 0.5) * 0.2));
    kit.tube('matte', [base, base.clone().lerp(head, 0.5).add(V(0.03, 0, 0)), head], 0.014, 5, { colour: [0.2, 0.34, 0.1] });
    for (let q = 0; q < 4; q++) {
      const m = base.clone().lerp(head, 0.25 + q * 0.17);
      plant(kit, m.x, m.y - 0.12, m.z, LEAF.foliage, 0.5, 0.36, rand, { tone: 0.9 });
    }
    // the head: it looks east, a little down
    const r = 0.17 + rand() * 0.05;
    const f = frame(head.clone().add(V(0.04, 0, 0)), V(0, 0, -1), V(0.3, 0.95, 0).normalize());
    kit.card('leaf', f.at(-r, -r), f.at(r, -r), f.at(r, r), f.at(-r, r), LEAF.sunflower, {});
    kit.card('leaf', f.at(r, -r, -0.01), f.at(-r, -r, -0.01), f.at(-r, r, -0.01), f.at(r, r, -0.01), LEAF.foliage, { colour: [0.7, 0.8, 0.5] });
  }
  for (let k = 0; k < 46; k++) {
    const t = rand();
    const side = Math.floor(rand() * 4);
    const x = side === 0 ? x0 : side === 1 ? x1 : x0 + (x1 - x0) * t;
    const z = side < 2 ? z0 + (z1 - z0) * t : side === 2 ? z0 : z1;
    plant(kit, x + (rand() - 0.5) * 0.3, G(x, z) - 0.02, z + (rand() - 0.5) * 0.3, LEAF.weeds, 0.5, 0.34 + rand() * 0.3, rand, { tone: 0.85 });
  }
}

/** The dung heap on its slab, walled on three sides, with the barrow's plank and the fork left in it. */
export function dungHeap(kit, rand) {
  const hx = 2.3;
  const hz = 1.8;
  kit.solid(() => {
    kit.box('concrete', -hx, -0.4, -hz, hx, 0.08, hz, { skip: '-y' });
    kit.box('concrete', -hx, 0.08, -hz, -hx + 0.16, 0.62, hz, { skip: '-y' });
    kit.box('concrete', hx - 0.16, 0.08, -hz, hx, 0.62, hz, { skip: '-y' });
    kit.box('concrete', -hx + 0.16, 0.08, hz - 0.16, hx - 0.16, 0.62, hz, { skip: '-y-x+x' });
    // the heap itself: squared off at the walls, trodden flat on top
    const rows = [];
    const N = 9;
    for (let j = 0; j <= N; j++) {
      const row = [];
      for (let i = 0; i <= N; i++) {
        const u = (j / N) * 2 - 1;
        const w = (i / N) * 2 - 1;
        const x = u * (hx - 0.2);
        const z = w * (hz - 0.2) + 0.1;
        const edge = Math.min(1, (1 - Math.abs(u)) * 3.2) * Math.min(1, (1 - Math.max(w, -1)) * 2.2) * Math.min(1, (w + 1) * 1.6);
        const h = 0.1 + 1.05 * Math.pow(Math.max(edge, 0), 0.7) * (0.82 + 0.3 * rand()) * (1 - 0.25 * Math.abs(u));
        row.push(V(x, Math.abs(u) === 1 || Math.abs(w) === 1 ? 0.09 : h, z));
      }
      rows.push(row);
    }
    kit.sheet('dung', rows, { uv: (i, j, p) => [p.x, p.z + p.y], shade: () => 0.8 + rand() * 0.3 });
  });
  // the plank the barrow runs up, and the fork
  kit.beam('oldplank', V(0.5, 0.05, -hz - 1.3), V(0.3, 0.75, -0.5), 0.3, 0.045, {});
  const foot = V(-0.9, 0.85, -0.3);
  const head = V(-1.25, 2.05, -0.75);
  kit.log('oldplank', foot, head, 0.018, 6, {});
  for (const k of [-1.5, -0.5, 0.5, 1.5]) kit.tube('iron', [foot.clone().add(V(k * 0.02, 0.03, 0)), foot.clone().add(V(k * 0.045, -0.06, 0.02)), foot.clone().add(V(k * 0.05, -0.3, 0.1))], 0.006, 4, {});
}

/** A wooden wheelbarrow of the old kind. */
export function wheelbarrow(kit) {
  wheel(kit, V(0, 0.23, -0.72), V(1, 0, 0), 0.23, { spokes: 6, width: 0.05 });
  for (const s of [-1, 1]) {
    kit.beam('oldplank', V(s * 0.09, 0.23, -0.76), V(s * 0.31, 0.56, 0.95), 0.04, 0.05, {});
    kit.beam('oldplank', V(s * 0.24, 0.5, 0.42), V(s * 0.25, 0.0, 0.5), 0.04, 0.04, {});
    // the sides of the tray
    kit.poly2('oldplank', [V(s * 0.17, 0.36, -0.42), V(s * 0.27, 0.5, 0.45), V(s * 0.36, 0.78, 0.5), V(s * 0.25, 0.7, -0.5)], { colour: [0.9, 0.86, 0.8] });
  }
  kit.poly2('oldplank', [V(-0.17, 0.36, -0.42), V(0.17, 0.36, -0.42), V(0.27, 0.5, 0.45), V(-0.27, 0.5, 0.45)], {});
  kit.poly2('oldplank', [V(-0.17, 0.36, -0.42), V(-0.25, 0.7, -0.5), V(0.25, 0.7, -0.5), V(0.17, 0.36, -0.42)], {});
  kit.log('iron', V(-0.11, 0.23, -0.72), V(0.11, 0.23, -0.72), 0.012, 5, {});
}

/** The hay wagon: four wheels, a pole between the axles, and the two ladders that give it its name. */
export function hayWagon(kit) {
  const zf = -1.15;
  const zr = 1.15;
  const rf = 0.4;
  const rr = 0.5;
  for (const [z, r] of [
    [zf, rf],
    [zr, rr],
  ]) {
    for (const s of [-1, 1]) wheel(kit, V(s * 0.68, r, z), V(1, 0, 0), r, { spokes: 12, width: 0.065 });
    kit.beam('oldplank', V(-0.64, r, z), V(0.64, r, z), 0.1, 0.1, {});
    kit.beam('oldplank', V(-0.6, r + 0.14, z), V(0.6, r + 0.14, z), 0.12, 0.14, {}); // the bolster
    for (const s of [-1, 1]) kit.beam('oldplank', V(s * 0.56, r + 0.2, z), V(s * 0.98, 1.38, z), 0.05, 0.06, {}); // stakes that hold the ladders
  }
  kit.beam('oldplank', V(0, rf + 0.02, zf - 0.1), V(0, rr - 0.02, zr + 0.3), 0.09, 0.09, {});
  // floor
  for (const x of [-0.3, 0, 0.3]) kit.box('oldplank', x - 0.14, 0.66, -1.75, x + 0.14, 0.7, 1.85, { colour: [0.9, 0.86, 0.82] });
  // ladders
  for (const s of [-1, 1]) {
    const lowA = V(s * 0.5, 0.74, -1.95);
    const lowB = V(s * 0.5, 0.74, 2.05);
    const upA = V(s * 0.98, 1.36, -2.05);
    const upB = V(s * 0.98, 1.36, 2.15);
    kit.log('oldplank', lowA, lowB, 0.032, 6, {});
    kit.log('oldplank', upA, upB, 0.032, 6, {});
    for (let k = 0; k <= 13; k++) {
      const t = (k + 0.5) / 14;
      kit.log('oldplank', lowA.clone().lerp(lowB, t), upA.clone().lerp(upB, t), 0.014, 4, { cap: false });
    }
  }
  // the drawbar, resting on the ground
  kit.beam('oldplank', V(0, rf, zf), V(0, 0.07, zf - 2.5), 0.07, 0.08, {});
  kit.beam('oldplank', V(-0.4, 0.2, zf - 1.95), V(0.4, 0.2, zf - 1.95), 0.05, 0.05, {});
}

/** A small four-wheeled hand cart. */
export function handCart(kit) {
  for (const z of [-0.42, 0.42]) {
    for (const s of [-1, 1]) wheel(kit, V(s * 0.36, 0.2, z), V(1, 0, 0), 0.2, { spokes: 8, width: 0.04 });
    kit.beam('oldplank', V(-0.33, 0.2, z), V(0.33, 0.2, z), 0.05, 0.05, {});
  }
  kit.box('oldplank', -0.29, 0.26, -0.62, 0.29, 0.3, 0.62, {});
  for (const s of [-1, 1]) {
    board(kit, 'oldplank', frame(V(s * 0.29, 0.3, 0), V(0, 0, -s)), -0.62, 0, 0.62, 0.26, -0.02, 0, { back: true });
    board(kit, 'oldplank', frame(V(0, 0.3, s * 0.62), V(s, 0, 0)), -0.29, 0, 0.29, 0.26, -0.02, 0, { back: true });
  }
  kit.tube('oldplank', [V(0, 0.22, -0.6), V(0, 0.5, -1.25), V(0, 0.62, -1.4)], 0.018, 5, {});
  kit.log('oldplank', V(-0.18, 0.62, -1.4), V(0.18, 0.62, -1.4), 0.016, 5, {});
}

/** The chopping block with the axe in it, and what was split this morning. */
export function choppingPlace(kit, rand) {
  kit.lathe('bark', 0, 0, 0, [[0.27, 0], [0.25, 0.5]], 12, { capTop: true, capFinish: 'plank', capTile: 0.5, capColour: [0.92, 0.84, 0.7] });
  // the axe
  kit.tilted(0.02, 0.5, 0.02, 0.0, 0.7, 0.72, () => {
    kit.beam('oldplank', V(0, 0.1, 0), V(0, 0.78, 0), 0.03, 0.045, { colour: [1.1, 1.0, 0.9] });
    kit.shape('steel', V(-0.018, -0.02, -0.03), V(0, 0, 1), V(0, 1, 0), [[-0.09, 0.0], [0.05, 0.03], [0.05, 0.13], [-0.09, 0.17]], 0.036, { back: true, rim: true, colour: [0.5, 0.5, 0.52] });
  });
  // split logs lying about
  for (let k = 0; k < 13; k++) {
    const a = rand() * TAU;
    const d = 0.55 + rand() * 1.1;
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    const t = rand() * Math.PI;
    const half = V(Math.cos(t) * 0.17, 0, Math.sin(t) * 0.17);
    kit.beam('plank', V(x, 0.05, z).sub(half), V(x, 0.05 + rand() * 0.04, z).add(half), 0.09 + rand() * 0.05, 0.08, { colour: [1.05, 0.95, 0.8], endFinish: 'plank' });
  }
  // the saw horse with a log on it
  kit.place(1.9, 0, -0.6, 0.5, () => {
    for (const z of [-0.45, 0.45]) {
      kit.beam('greywood', V(-0.42, 0, z), V(0.3, 0.95, z), 0.05, 0.07, {});
      kit.beam('greywood', V(0.42, 0, z), V(-0.3, 0.95, z + 0.05), 0.05, 0.07, {});
    }
    kit.beam('greywood', V(-0.22, 0.26, -0.5), V(-0.22, 0.26, 0.5), 0.03, 0.07, {});
    kit.beam('greywood', V(0.22, 0.26, -0.5), V(0.22, 0.26, 0.5), 0.03, 0.07, {});
    kit.log('bark', V(0, 0.75, -0.95), V(0, 0.77, 0.8), 0.1, 9, { capFinish: 'plank', capTile: 0.3, capColour: [1, 0.9, 0.75] });
  });
}

/** The stand by the road where the churns wait for the milk lorry. */
export function milkStand(kit, rand) {
  for (const x of [-0.72, 0.72]) {
    for (const z of [-0.3, 0.3]) kit.beam('greywood', V(x, -0.15, z), V(x, 0.68, z), 0.09, 0.09, {});
    kit.beam('greywood', V(x, 0.62, -0.36), V(x, 0.62, 0.36), 0.07, 0.09, {});
  }
  for (const z of [-0.26, 0, 0.26]) kit.box('greywood', -0.85, 0.665, z - 0.12, 0.85, 0.71, z + 0.12, { colour: [0.9 + rand() * 0.15, 0.9, 0.9] });
  kit.beam('greywood', V(-0.72, 0.1, 0.3), V(0.72, 0.6, 0.3), 0.03, 0.07, {});
  churn(kit, -0.5, 0.71, 0.02, rand);
  churn(kit, -0.05, 0.71, -0.04, rand, 0.9);
  churn(kit, 0.42, 0.71, 0.05, rand);
}

/** Washing on the line between two posts: a (x, z) to b, on land of height G. */
export function washingLine(kit, a, b, G, rand) {
  const top = (p) => V(p.x, G(p.x, p.z) + 1.95, p.z);
  const A = top(a);
  const B = top(b);
  for (const p of [a, b]) {
    kit.beam('greywood', V(p.x, G(p.x, p.z) - 0.2, p.z), top(p).add(V(0, 0.12, 0)), 0.09, 0.09, {});
  }
  const dir = V(0, 0, 0).subVectors(B, A);
  const len = dir.length();
  dir.normalize();
  const side = V(-dir.z, 0, dir.x);
  const line = (t) => A.clone().lerp(B, t).add(V(0, -0.16 * 4 * t * (1 - t), 0));
  const pts = [];
  for (let k = 0; k <= 12; k++) pts.push(line(k / 12));
  kit.tube('iron', pts, 0.004, 3, { colour: [2, 2, 2] });
  // sheets, shirts, a tablecloth: quads that hang, bellied a little by the wind
  let d = 0.5;
  while (d < len - 1.2) {
    const w = 0.5 + rand() * 1.1;
    const h = 0.6 + rand() * 0.7;
    const tone = rand() < 0.7 ? [1.75, 1.75, 1.72] : [1.1 + rand() * 0.6, 1.2 + rand() * 0.4, 1.5];
    const rows = [];
    for (let j = 0; j <= 3; j++) {
      const row = [];
      for (let i = 0; i <= 4; i++) {
        const p = line((d + (w * i) / 4) / len);
        const belly = Math.sin((j / 3) * Math.PI * 0.9) * 0.09 * (0.5 + Math.sin(i * 1.3 + d));
        row.push(p.add(V(side.x * belly, -0.01 - (h * j) / 3, side.z * belly)));
      }
      rows.push(row);
    }
    kit.sheet('matte', rows, { colour: tone, uv: (i, j) => [i, j] });
    kit.sheet('matte', rows.map((r) => r.slice().reverse()), { colour: tone, uv: (i, j) => [i, j] });
    d += w + 0.15 + rand() * 0.5;
  }
}

/** A lamp on the wall: an enamelled shade on a bent pipe. o: where the pipe leaves the wall; n: away from the wall. */
export function wallLamp(kit, o, n, reach = 0.55) {
  const out = n.clone().normalize();
  const tip = o.clone().addScaledVector(out, reach).add(V(0, 0.16, 0));
  kit.tube('iron', [o, o.clone().addScaledVector(out, reach * 0.4).add(V(0, 0.2, 0)), tip.clone().add(V(0, 0.1, 0)), tip], 0.013, 6, {});
  kit.lathe('enamel', tip.x, tip.y - 0.16, tip.z, [[0.17, 0], [0.16, 0.02], [0.06, 0.12], [0.035, 0.16]], 14, { colour: [0.2, 0.34, 0.26] });
  kit.lathe('enamel', tip.x, tip.y - 0.16, tip.z, [[0.03, 0.15], [0.055, 0.115], [0.155, 0.018], [0.165, 0.0]], 14, { colour: [1.7, 1.7, 1.6] });
  kit.blob('gloss', tip.x, tip.y - 0.1, tip.z, 0.035, [1.9, 1.85, 1.6], 1.3);
  kit.box('iron', o.x - 0.04 - Math.abs(out.z) * 0.02, o.y - 0.06, o.z - 0.04 - Math.abs(out.x) * 0.02, o.x + 0.04 + Math.abs(out.z) * 0.02, o.y + 0.06, o.z + 0.04 + Math.abs(out.x) * 0.02, {});
}

/** Hay rake, fork and scythe leant against a wall: at p, the wall's normal n. */
export function leaningTools(kit, p, n, rand) {
  const out = n.clone().normalize();
  const side = V(-out.z, 0, out.x);
  const foot = (k) => p.clone().addScaledVector(side, k * 0.28).addScaledVector(out, 0.42 + rand() * 0.1);
  const head = (k, h) => p.clone().addScaledVector(side, k * 0.28 + (rand() - 0.5) * 0.1).addScaledVector(out, 0.03).add(V(0, h, 0));
  // rake: head up, wooden teeth
  {
    const a = foot(0);
    const b = head(0, 1.85);
    kit.log('greywood', a, b, 0.015, 5, {});
    kit.beam('greywood', b.clone().addScaledVector(side, -0.3), b.clone().addScaledVector(side, 0.3), 0.03, 0.03, {});
    for (let k = -5; k <= 5; k++) kit.log('greywood', b.clone().addScaledVector(side, k * 0.055), b.clone().addScaledVector(side, k * 0.055).addScaledVector(out, 0.08).add(V(0, 0.01, 0)), 0.006, 3, { cap: false });
  }
  // fork
  {
    const a = foot(1);
    const b = head(1, 1.45);
    kit.log('oldplank', a, b, 0.017, 5, {});
    for (const k of [-1, 0, 1]) kit.tube('iron', [b.clone(), b.clone().addScaledVector(side, k * 0.06).add(V(0, 0.07, 0)), b.clone().addScaledVector(side, k * 0.07).add(V(0, 0.33, 0)).addScaledVector(out, 0.03)], 0.006, 4, {});
  }
  // shovel
  {
    const a = foot(2);
    const b = head(2, 1.3);
    kit.log('oldplank', b, a.clone().lerp(b, 0.22), 0.017, 5, {});
    const f = frame(a.clone().add(V(0, 0.0, 0)), side, V(0, 0, 0).subVectors(b, a).normalize());
    kit.shape('steel', f.at(-0.1, 0, 0), f.r, f.u, [[0.02, 0], [0.18, 0], [0.2, 0.26], [0, 0.26]], 0.006, { back: true, colour: [0.45, 0.44, 0.44], rough: 0.6 });
  }
}

/** A wooden tub bound with iron hoops. */
export function tub(kit, x, y, z, r = 0.38, h = 0.42) {
  kit.lathe('oldplank', x, y, z, [[r * 0.86, 0], [r, h], [r - 0.03, h], [r * 0.86 - 0.03, 0.04], [0.001, 0.04]], 14, { turn: true });
  for (const t of [0.2, 0.75]) kit.lathe('iron', x, y, z, [[r * (0.86 + 0.14 * t) + 0.004, h * t - 0.015], [r * (0.86 + 0.14 * t) + 0.006, h * t + 0.015]], 14, {});
}

/** A bench: planks on two legs of cast concrete. Faces -z; `w` wide. */
export function bench(kit, w = 1.8, rand = Math.random, { finish = 'oldplank', colour = [1, 1, 1] } = {}) {
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.22);
    kit.shape('concrete', V(x + 0.035, -0.1, 0), V(0, 0, -1), UP, [[-0.24, 0], [0.22, 0], [0.2, 0.52], [0.26, 0.56], [0.3, 0.95], [0.22, 0.95], [0.14, 0.5], [-0.2, 0.5]], 0.07, { tile: 1.5 });
  }
  for (const z of [-0.17, -0.05, 0.07]) kit.box(finish, -w / 2, 0.42, z - 0.05, w / 2, 0.455, z + 0.05, { colour: [colour[0] * (0.9 + rand() * 0.2), colour[1], colour[2]] });
  for (const y of [0.62, 0.78]) kit.beam(finish, V(-w / 2, y, 0.2 + (y - 0.5) * 0.16), V(w / 2, y, 0.2 + (y - 0.5) * 0.16), 0.03, 0.1, { colour, up: V(0, 0.98, 0.17) });
}
