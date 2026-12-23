// What people have put along the road and out in the fields: wire fences on
// split posts behind the road's bank, the orchard's rail fence, the line of
// poles that brings power to the farm and a lighter telephone line across the
// road from it, road signs, bales on the stubble, barns in the fields, a bench
// under a tree, boundary stones. Everything is laid out in world coordinates on
// the land; whatever a car could hit is added to `colliders`.
import { V } from './buildkit.js';
import { frame } from './build-parts.js';
import { LEAF } from './build-leaves.js';
import { FIELD } from './fields.js';
import { buildFieldBarn } from './build-barns.js';
import { bench, roundBale, strawBale, plant } from './props-yard.js';
import { rng } from './noise.js';

const UP = V(0, 1, 0);

export const ROADSIDE = {
  // the orchard's fence (gaps: the way in from the yard, and the gate on the road)
  orchard: [
    [
      [-756.6, 222],
      [-756.6, 300],
      [-800, 316],
      [-866, 300],
      [-872, 222],
      [-812, 222],
    ],
    [
      [-790, 222],
      [-756.6, 222],
    ],
  ],
  // big bales left on the stubble across the road
  bales: [[-727, 132], [-716, 168], [-731, 196], [-705, 214], [-722, 243], [-694, 150], [-684, 190], [-708, 268], [-672, 232], [-735, 292], [-690, 108], [-655, 170]],
  // and on the strip of stubble on the farm's side of the road, where the drive begins
  balesWest: [[-782.6, 87.2], [-789.7, 85.3], [-772, 102.5], [-779, 127], [-772, 28], [-780, 6]],
  // the meadow behind that strip is grazed in autumn: a fence of rails along its border, forty metres from the road
  meadowFence: [[-793.7, 12], [-793.5, 58], [-793.9, 104], [-793.6, 152]],
  // Stretches of the road (metres along it, s) with a wire fence behind the bank, per side
  // ("left" and "right" of someone driving with s; past the farm, left is west). Pastures are
  // fenced wherever they touch the road, whatever these say; woods and the farmyard never are.
  fenced: {
    left: [[0, 840], [1900, 2260], [2480, 2820], [3900, 4300], [5700, 1e9]],
    right: [[0, 840], [1180, 1480], [2480, 2820], [4700, 5100], [5700, 1e9]],
  },
  unfenced: {
    left: [[252, 344]], // the orchard has its own fence of rails here
    right: [],
  },
  // the power line: from south of the farm along the west side of the road
  line: { z0: 216, step: 42, count: 26, side: 1, offset: 7.3, leave: 5 },
  // the telephone line: lighter poles on the east side, past the start
  phone: { z0: 158, back: 8, step: 45, count: 12, side: -1, offset: 7.3, pole: { height: 7.0, arm: 0.5, pins: [-0.42, 0, 0.42], girth: 0.8 }, wire: 0.008 },
};

/** Posts and two split rails along a line of [x, z] points. */
export function railFence(kit, pts, G, rand, colliders) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / 2.7));
    const at = (k, y, off = 0) => {
      const x = ax + ((bx - ax) * k) / n;
      const z = az + ((bz - az) * k) / n;
      const ox = (-(bz - az) / len) * off;
      const oz = ((bx - ax) / len) * off;
      return V(x + ox, G(x, z) + y, z + oz);
    };
    for (let k = 0; k <= n; k++) {
      if (k === 0 && i > 0) continue;
      const p = at(k, 0);
      const h = 1.12 + rand() * 0.1;
      const lean = V((rand() - 0.5) * 0.07, h, (rand() - 0.5) * 0.07);
      kit.log('greywood', p.clone().add(V(0, -0.2, 0)), p.clone().add(lean), 0.062 + rand() * 0.012, 6, { r0: 0.07 });
    }
    for (let k = 0; k < n; k++) {
      for (const y of [0.45, 0.92]) {
        const off = y > 0.6 ? 0.075 : -0.075;
        const a = at(k, y + (rand() - 0.5) * 0.06, off);
        const b = at(k + 1, y + (rand() - 0.5) * 0.06, off);
        const d = V(0, 0, 0).subVectors(b, a).multiplyScalar(0.06);
        kit.beam('greywood', a.sub(d), b.add(d), 0.045, 0.1, { colour: [0.85 + rand() * 0.3, 0.9, 0.9] });
      }
    }
    colliders.push({ type: 'box', x: (ax + bx) / 2, z: (az + bz) / 2, hx: len / 2, hz: 0.08, rot: Math.atan2(-(bz - az), bx - ax), h: 1.1 });
  }
}

/** A field gate of weathered bars between a and b ({ x, z }), hung on two stout posts. */
function fieldGate(kit, a, b, G, rand) {
  const A = V(a.x, G(a.x, a.z), a.z);
  const B = V(b.x, G(b.x, b.z), b.z);
  const d = V(0, 0, 0).subVectors(B, A);
  const len = d.length();
  d.normalize();
  const P = (t, h) => A.clone().lerp(B, t).add(V(0, h, 0));
  for (const t of [0, 1]) kit.log('greywood', P(t, -0.3), P(t, 1.32 + rand() * 0.1).add(V((rand() - 0.5) * 0.05, 0, (rand() - 0.5) * 0.05)), 0.07, 6, { r0: 0.09 });
  const t0 = 0.14 / len;
  const t1 = 1 - 0.14 / len;
  const droop = 0.04 + rand() * 0.05; // old gates hang
  for (const h of [0.3, 0.58, 0.86, 1.12]) kit.beam('greywood', P(t0, h), P(t1, h - droop), 0.035, 0.085, { colour: [0.9 + rand() * 0.2, 0.92, 0.9] });
  for (const t of [t0 + 0.02, 0.5, t1 - 0.02]) kit.beam('greywood', P(t, 0.26 - droop * t), P(t, 1.17 - droop * t), 0.035, 0.085, { up: d });
  kit.beam('greywood', P(t0 + 0.02, 0.32), P(t1 - 0.02, 1.08 - droop), 0.03, 0.075, {});
}

/**
 * Wire fences along the road: split posts, each leaning its own way, and four strands of
 * wire. They stand behind the road's bank (ROADSIDE.fenced) and wherever cattle graze;
 * gaps are left for the ways into the fields, every other one closed by a gate.
 */
function roadFences(K, world, G, rand, colliders, gaps, wires) {
  const road = world.road;
  const p = {};
  const f = {};
  const STEP = 3.5;
  const OFF = 8.1;
  const GATE = 4.2;
  const info = { posts: 0, gates: 0, metres: 0 };
  const within = (list, s) => list.some(([a, b]) => s >= a && s <= b);
  const spot = (s, side) => {
    road.pointAt(Math.min(s, road.length - 0.01), p);
    const nx = p.tz * side;
    const nz = -p.tx * side; // away from the road on this side
    return { x: p.x + nx * OFF, z: p.z + nz * OFF, nx, nz, cx: p.x, cz: p.z };
  };
  let ways = 0;
  for (const side of [1, -1]) {
    const name = side > 0 ? 'left' : 'right';
    const wanted = ROADSIDE.fenced[name];
    const skip = ROADSIDE.unfenced[name].concat(gaps[name] || []);
    let run = [];
    let grazedRun = false;
    let returnAtStart = true;
    let untilGate = 60 + rand() * 90;
    const build = (returnAtEnd) => {
      if (run.length >= 4) {
        const kit = K(run[0].x, run[0].z);
        if (grazedRun) {
          // a pasture's fence turns into the field at its ends, so that it does not simply stop
          const turnIn = (q) => [1, 2, 3].map((k) => ({ x: q.x + q.nx * STEP * k, z: q.z + q.nz * STEP * k }));
          if (returnAtStart) run = turnIn(run[0]).reverse().concat(run);
          if (returnAtEnd) run = run.concat(turnIn(run[run.length - 1]));
        }
        // (what makes each post and span its own has a generator of its own: the one shared with the
        // rest of the roadside also decides where the gates are)
        const own = rng(7001 + info.posts * 13 + (side > 0 ? 0 : 5));
        const ties = run.map((q) => {
          const y = G(q.x, q.z);
          let h = 1.1 + rand() * 0.2;
          const lean = V((rand() - 0.5) * 0.17, h, (rand() - 0.5) * 0.17);
          let tone = 0.88 + rand() * 0.28;
          let r1 = 0.036 + rand() * 0.016;
          let r0 = 0.05 + rand() * 0.014;
          // no two alike: old ones short and rotten at the foot, a new one now and then, some pushed over by the cattle
          const kind = own();
          const stout = 1.1 + own() * 0.35;
          r1 *= stout;
          r0 *= stout;
          if (kind < 0.14) {
            lean.x *= 2.6;
            lean.z *= 2.6;
            lean.y *= 0.93;
            tone *= 0.8;
          } else if (kind > 0.9) {
            lean.y *= 1.1;
            lean.x *= 0.4;
            lean.z *= 0.4;
            tone *= 1.25;
          } else lean.y *= 0.9 + own() * 0.2;
          const warm = own();
          kit.log('greywood', V(q.x, y - 0.2, q.z), V(q.x, y, q.z).add(lean), r1, 5, { r0, colour: [tone * (0.96 + 0.1 * warm), tone * 0.95, tone * (0.92 - 0.1 * warm)] });
          return { foot: V(q.x, y, q.z), lean };
        });
        info.posts += ties.length;
        for (const t of [0.36, 0.57, 0.78, 0.96]) {
          // the strands hang a little between the posts, and here and there one has gone slack
          const pts = [];
          for (let k = 0; k < ties.length; k++) {
            const a = ties[k].foot.clone().addScaledVector(ties[k].lean, t);
            pts.push(a);
            if (k === ties.length - 1) break;
            const b = ties[k + 1].foot.clone().addScaledVector(ties[k + 1].lean, t);
            const sag = own() < 0.08 ? 0.07 + own() * 0.09 : 0.012 + own() * 0.035;
            for (const u of [0.25, 0.5, 0.75]) pts.push(a.clone().lerp(b, u).add(V(0, -sag * 4 * u * (1 - u), 0)));
          }
          // (old wire, rusted dark: thicker than life, or it would not be seen from the road at all)
          if (wires) wires.add(pts, 0.0065, [0.15, 0.12, 0.095]);
          else kit.tube('steel', pts, 0.0065, 3, { colour: [0.27, 0.22, 0.18], rough: 0.8 });
        }
        for (let k = 0; k < run.length - 1; k++) {
          const a = run[k];
          const b = run[k + 1];
          const len = Math.hypot(b.x - a.x, b.z - a.z);
          info.metres += len;
          colliders.push({ type: 'box', x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, hx: len / 2, hz: 0.05, rot: Math.atan2(-(b.z - a.z), b.x - a.x), h: 1.1 });
        }
      }
      run = [];
    };
    let s = 0;
    while (s < road.length) {
      const q = spot(s, side);
      const kind = world.fields.at(q.cx + q.nx * 12, q.cz + q.nz * 12, f).type;
      const grazed = kind === FIELD.PASTURE && world.fields.at(q.cx + q.nx * 30, q.cz + q.nz * 30, f).type === FIELD.PASTURE;
      const want = (grazed || within(wanted, s)) && kind !== FIELD.WOOD && kind !== FIELD.YARD && world.fields.yard(q.x, q.z) > 7 && !within(skip, s);
      if (!want) {
        build(true);
        returnAtStart = true;
        s += STEP;
        continue;
      }
      if (!run.length) grazedRun = grazed;
      run.push(q);
      untilGate -= STEP;
      if (untilGate <= 0 && run.length > 6) {
        // a way into the field: every other one has its gate
        const b = spot(s + GATE, side);
        build(false);
        returnAtStart = false;
        if (ways++ % 2 === 0) {
          fieldGate(K(q.x, q.z), q, b, G, rand);
          const len = Math.hypot(b.x - q.x, b.z - q.z);
          colliders.push({ type: 'box', x: (q.x + b.x) / 2, z: (q.z + b.z) / 2, hx: len / 2, hz: 0.06, rot: Math.atan2(-(b.z - q.z), b.x - q.x), h: 1.15 });
          info.gates++;
        }
        untilGate = 150 + rand() * 170;
        s += GATE; // the next post stands on the far side of the way
        continue;
      }
      s += STEP;
    }
    build(true);
  }
  info.metres = Math.round(info.metres);
  return info;
}

/** A pole of an overhead line: tarred wood, a cross-arm, insulators. Returns where the wires are tied. */
function pole(kit, x, z, G, dirX, dirZ, rand, { height = 8.0, arm = 0.75, pins = [-0.68, -0.3, 0.3, 0.68], girth = 1 } = {}) {
  const y = G(x, z);
  const h = height + rand() * 0.5;
  const lean = V((rand() - 0.5) * 0.12, h, (rand() - 0.5) * 0.12);
  const foot = V(x, y - 0.4, z);
  const top = V(x, y, z).add(lean);
  // (impregnated wood, bleached by twenty summers: grey-brown; dark only at the foot, where the tar is renewed)
  const knee = foot.clone().lerp(top, 1.5 / (h + 0.4));
  const girthAt = (0.135 - (0.135 - 0.085) * (1.5 / (h + 0.4))) * girth;
  kit.log('beam', foot, knee, girthAt, 8, { r0: 0.135 * girth, colour: [0.74, 0.68, 0.62] });
  kit.log('greywood', knee, top, 0.085 * girth, 8, { r0: girthAt, colour: [0.86, 0.79, 0.7] });
  kit.lathe('zinc', top.x, top.y, top.z, [[0.1 * girth, -0.01], [0.001, 0.05]], 8, {});
  // the arm lies across the line
  const ax = -dirZ;
  const az = dirX;
  const at = top.clone().add(V(0, -0.45, 0));
  kit.beam('beam', at.clone().add(V(ax * -arm, 0, az * -arm)), at.clone().add(V(ax * arm, 0, az * arm)), 0.09 * girth, 0.11 * girth, { colour: [1.5, 1.34, 1.16] });
  for (const s of [-1, 1]) kit.beam('iron', at.clone().add(V(ax * s * arm * 0.73, -0.02, az * s * arm * 0.73)), top.clone().add(V(0, -1.05, 0)), 0.012, 0.04, {});
  const ties = [];
  for (const k of pins) {
    const b = at.clone().add(V(ax * k, 0.055 * girth, az * k));
    kit.log('iron', b, b.clone().add(V(0, 0.09, 0)), 0.009, 4, {});
    kit.lathe('enamel', b.x, b.y + 0.07, b.z, [[0.03, 0], [0.042, 0.02], [0.036, 0.05], [0.045, 0.07], [0.03, 0.1], [0.001, 0.105]], 8, { colour: [1.6, 1.6, 1.5] });
    ties.push(b.clone().add(V(0, 0.13, 0)));
  }
  // a tin number plate at eye height
  const f = frame(V(x, y + 1.7, z).addScaledVector(V(dirX, 0, dirZ), 0.125 * girth), V(-ax, 0, -az));
  kit.poly('enamel', [f.at(-0.05, 0), f.at(0.05, 0), f.at(0.05, 0.07), f.at(-0.05, 0.07)], { colour: [1.7, 1.5, 0.3] });
  return ties;
}

/** A wire hanging between two points: into the wires' own mesh (wires.js) if there is one, or as a thin tube. */
function wire(kit, a, b, sag, r = 0.011, wires = null) {
  const pts = [];
  const n = Math.max(4, Math.round(a.distanceTo(b) / (wires ? 3 : 5)));
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    pts.push(a.clone().lerp(b, t).add(V(0, -sag * 4 * t * (1 - t), 0)));
  }
  if (wires) wires.add(pts, r, [0.055, 0.052, 0.05]);
  else kit.tube('iron', pts, r, 3, { colour: [1.2, 1.2, 1.25] });
}

/**
 * A line of poles beside the road, wired up. L: { z0 (a pole stands where the road passes this z
 * on the straight by the farm), back (poles before that one), step, count, side, offset, leave
 * (how many at the end walk off across the fields), pole, wire }.
 * @returns [{ x, z, ties }]
 */
function overheadLine(K, world, G, rand, colliders, L, wires) {
  const road = world.road;
  const p = {};
  const f = {};
  let s0 = 0;
  for (let s = 0; s < 1200; s += 1) {
    road.pointAt(s, p);
    if (p.z <= L.z0) {
      s0 = s;
      break;
    }
  }
  s0 -= (L.back || 0) * L.step;
  const poles = [];
  for (let k = 0; k < L.count; k++) {
    road.pointAt(s0 + k * L.step, p);
    const leave = Math.max(0, k - (L.count - (L.leave || 0)));
    const off = (L.offset + leave * leave * 9) * L.side;
    const x = p.x + p.tz * off;
    const z = p.z - p.tx * off;
    if (world.fields.at(x, z, f).type === FIELD.WOOD) break;
    const ties = pole(K(x, z), x, z, G, p.tx, p.tz, rand, L.pole);
    colliders.push({ type: 'circle', x, z, r: 0.15, h: 7 });
    const prev = poles[poles.length - 1];
    if (prev) for (let w = 0; w < ties.length; w++) wire(K(x, z), prev.ties[w], ties[w], 0.5 + rand() * 0.14, L.wire, wires);
    poles.push({ x, z, ties });
  }
  return poles;
}

/** A road sign on its post, at (x, z), facing the direction (fx, fz). `cell`: its face in the leaf atlas. */
function sign(kit, x, z, G, fx, fz, cell, rand, colliders, { size = 0.9, round = false, height = 1.75 } = {}) {
  const y = G(x, z);
  const lean = V((rand() - 0.5) * 0.05, 0, (rand() - 0.5) * 0.05);
  const top = V(x, y + height + size + 0.06, z).add(lean);
  kit.log('steel', V(x, y - 0.2, z), top, 0.03, 7, { colour: [0.75, 0.76, 0.78] });
  const n = V(fx, 0, fz).normalize();
  const f = frame(V(x, y + height, z).add(lean).addScaledVector(n, 0.034), V(n.z, 0, -n.x));
  const h = size / 2;
  kit.card('leaf', f.at(-h, 0, 0.004), f.at(h, 0, 0.004), f.at(h, size, 0.004), f.at(-h, size, 0.004), cell, { normal: f.n });
  // the back of the plate: bare metal, and the clamps that hold it
  const pts = [];
  if (round) for (let k = 0; k < 16; k++) pts.push(f.at(Math.cos((k / 16) * 6.2832) * h * 0.9, h + Math.sin((k / 16) * 6.2832) * h * 0.9, 0));
  else pts.push(f.at(-h * 0.92, size * 0.085, 0), f.at(h * 0.92, size * 0.085, 0), f.at(0, size * 0.93, 0));
  kit.poly('alu', pts.reverse(), { colour: [0.6, 0.6, 0.6], rough: 0.6, concave: true });
  for (const yy of [size * 0.3, size * 0.62]) kit.box('steel', top.x - 0.045, y + height + yy - 0.02, top.z - 0.045, top.x + 0.045, y + height + yy + 0.02, top.z + 0.045, {});
  colliders.push({ type: 'circle', x, z, r: 0.06, h: 2.6 });
}

/** A hiking signpost: yellow arrows on a pole. */
function signpost(kit, x, z, G, rand, colliders) {
  const y = G(x, z);
  kit.log('steel', V(x, y - 0.2, z), V(x, y + 2.5, z), 0.028, 7, { colour: [0.75, 0.76, 0.78] });
  const arrow = (ang, yy, len) => {
    const r = V(Math.cos(ang), 0, Math.sin(ang));
    const o = V(x, y + yy, z).addScaledVector(r, 0.03);
    kit.shape('enamel', o, r, UP, [[0, 0], [len - 0.09, 0], [len, 0.07], [len - 0.09, 0.14], [0, 0.14]], 0.012, { back: true, colour: [1.75, 1.35, 0.06], rough: 0.4 });
  };
  arrow(rand() * 6.3, 2.28, 0.62);
  arrow(2.2 + rand(), 2.1, 0.55);
  arrow(4.3 + rand(), 2.1, 0.58);
  colliders.push({ type: 'circle', x, z, r: 0.06, h: 2.5 });
}

/** A boundary stone: a hewn stub of granite, leaning as they all do. */
function boundaryStone(kit, x, z, G, rand, colliders) {
  kit.tilted(x, G(x, z) - 0.12, z, (rand() - 0.5) * 0.25, rand() * 3, (rand() - 0.5) * 0.25, () => {
    kit.box('concrete', -0.085, 0, -0.085, 0.085, 0.46, 0.085, { skip: '-y+y', colour: [1.25, 1.24, 1.2], tile: 1.1 });
    kit.lathe('concrete', 0, 0.46, 0, [[0.12, 0], [0.09, 0.035], [0.001, 0.06]], 4, { colour: [1.25, 1.24, 1.2], tile: 1.1 });
  });
  colliders.push({ type: 'circle', x, z, r: 0.11, h: 0.38 });
}

/** A kilometre stone: a squat slab of limestone with a rounded head, whitewashed long ago; the number stood in the black band. */
function milestone(kit, x, z, G, turn, rand, colliders) {
  kit.tilted(x, G(x, z) - 0.12, z, (rand() - 0.5) * 0.1, turn + (rand() - 0.5) * 0.2, (rand() - 0.5) * 0.1, () => {
    const outline = [[-0.16, 0], [0.16, 0], [0.16, 0.48], [0.135, 0.56], [0.075, 0.615], [0, 0.635], [-0.075, 0.615], [-0.135, 0.56], [-0.16, 0.48]];
    kit.shape('concrete', V(0, 0, 0.1), V(1, 0, 0), UP, outline, 0.2, { back: true, colour: [2.3, 2.25, 2.08], tile: 1.1, u0: 0.31, v0: 0.62 });
    kit.shape('enamel', V(0, 0, 0.1012), V(1, 0, 0), UP, [[-0.161, 0.36], [0.161, 0.36], [0.161, 0.46], [-0.161, 0.46]], 0.2024, { back: true, colour: [0.07, 0.07, 0.075], rough: 0.85, u0: 0.1, v0: 0.1 });
  });
  colliders.push({ type: 'circle', x, z, r: 0.14, h: 0.5 });
}

/**
 * Lay out everything along the road and in the fields.
 * ctx: { colliders, trees, clear, rand, roofStand, barns, kitAt }; kitAt(x, z), if given, says
 * which kit a thing standing there goes into (the game splits the roadside into stretches so
 * that what is out of sight need not be drawn).
 */
export function layRoadside(kit, world, ctx) {
  const G = (x, z) => world.heightAt(x, z);
  const K = (x, z) => (ctx.kitAt ? ctx.kitAt(x, z) : kit);
  const { colliders, trees, rand } = ctx;
  const road = world.road;
  const p = {};
  const f = {};
  const info = {};
  const at = (s, side, off) => {
    road.pointAt(((s % road.length) + road.length) % road.length, p);
    return { x: p.x + p.tz * side * off, z: p.z - p.tx * side * off, tx: p.tx, tz: p.tz };
  };
  // where the road passes the farm
  let sFarm = 0;
  for (let s = 0; s < 1200; s += 2) {
    road.pointAt(s, p);
    if (p.z <= 187) {
      sFarm = s;
      break;
    }
  }

  for (const line of ROADSIDE.orchard) railFence(K(line[0][0], line[0][1]), line, G, rand, colliders);
  // the wire fences leave room for the bench under its tree
  info.fences = roadFences(K, world, G, rand, colliders, { right: [[sFarm + 192, sFarm + 221]] }, ctx.wires);

  // --- bales
  for (const [x, z] of ROADSIDE.bales) {
    if (world.fields.at(x, z, f).type === FIELD.WOOD) continue;
    roundBale(K(x, z), x, G(x, z) - 0.03, z, rand() * Math.PI, rand);
    colliders.push({ type: 'circle', x, z, r: 0.82, h: 1.3 });
  }
  {
    const own = rng(4242);
    for (const [x, z] of ROADSIDE.balesWest) {
      if (world.fields.at(x, z, f).type !== FIELD.STUBBLE) continue;
      roundBale(K(x, z), x, G(x, z) - 0.03, z, own() * Math.PI, own);
      colliders.push({ type: 'circle', x, z, r: 0.82, h: 1.3 });
    }
  }
  railFence(K(ROADSIDE.meadowFence[0][0], ROADSIDE.meadowFence[1][1]), ROADSIDE.meadowFence, G, rng(5151), colliders);
  // and a row of small ones the baler dropped
  for (let k = 0; k < 16; k++) {
    const x = -700 + (rand() - 0.5) * 1.5;
    const z = 60 + k * 6.5 + (rand() - 0.5) * 2;
    if (world.fields.at(x, z, f).type !== FIELD.STUBBLE) continue;
    strawBale(K(x, z), x, G(x, z) - 0.02, z, Math.PI / 2 + (rand() - 0.5) * 0.5, rand);
    colliders.push({ type: 'circle', x, z, r: 0.42, h: 0.36 });
  }

  // --- the overhead lines
  {
    const power = overheadLine(K, world, G, rand, colliders, ROADSIDE.line, ctx.wires);
    const phone = overheadLine(K, world, G, rand, colliders, ROADSIDE.phone, ctx.wires);
    info.poles = power.length + phone.length;
    // the branch to the farm: two wires from the nearest pole to the stand on the roof
    if (ctx.roofStand && power.length) {
      const d = (q) => Math.hypot(q.x - ctx.roofStand[1].x, q.z - ctx.roofStand[1].z);
      const near = power.reduce((a, b) => (d(b) < d(a) ? b : a));
      wire(kit, near.ties[1], ctx.roofStand[0], 0.35, 0.009, ctx.wires);
      wire(kit, near.ties[2], ctx.roofStand[1], 0.35, 0.009, ctx.wires);
    }
    // the telephone wires cross the road at their far end and go on along the power poles
    if (phone.length && power.length) {
      const last = phone[phone.length - 1];
      const d = (q) => Math.hypot(q.x - last.x, q.z - last.z);
      const near = power.reduce((a, b) => (d(b) < d(a) ? b : a));
      for (let w = 0; w < last.ties.length; w++) wire(K(last.x, last.z), last.ties[w], near.ties[w].clone().add(V(0, -0.75, 0)), 0.45, ROADSIDE.phone.wire, ctx.wires);
    }
  }

  // --- signs, each on the right of those it speaks to
  const bend = (s) => {
    // how much the road turns over the next 220 m: > 0 to the left
    const a = at(s, 0, 0);
    const b = at(s + 220, 0, 0);
    return -Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz);
  };
  // warning before every sharp bend, for those driving with s and those against
  let last = -1e9;
  info.signs = 0;
  for (let s = 0; s < road.length; s += 20) {
    if (s - last < 300) continue;
    const turn = bend(s + 90);
    if (Math.abs(turn) < 0.62) continue;
    const q = at(s, -1, 4.7); // right side of those driving with s
    if (world.fields.yard(q.x, q.z) < 4) continue;
    sign(K(q.x, q.z), q.x, q.z, G, -q.tx, -q.tz, turn > 0 ? LEAF.signBendLeft : LEAF.signBendRight, rand, colliders);
    const back = at(s + 400, 1, 4.7);
    sign(K(back.x, back.z), back.x, back.z, G, back.tx, back.tz, turn > 0 ? LEAF.signBendRight : LEAF.signBendLeft, rand, colliders);
    last = s;
    info.signs += 2;
  }
  // the farm: beasts and tractors cross here
  {
    const a = at(sFarm - 150, -1, 4.7);
    sign(kit, a.x, a.z, G, -a.tx, -a.tz, LEAF.signDanger, rand, colliders);
    const b = at(sFarm + 150, 1, 4.7);
    sign(kit, b.x, b.z, G, b.tx, b.tz, LEAF.signDanger, rand, colliders);
    const c = at(sFarm - 175, -1, 4.7);
    sign(kit, c.x, c.z, G, -c.tx, -c.tz, LEAF.signLimit, rand, colliders, { round: true, size: 0.72 });
    info.signs += 3;

    // --- the bench under its lime tree, where the stubble ends, with the hikers' signpost
    const w = at(sFarm + 205, -1, 9.5);
    const face = Math.atan2(-w.tz, w.tx); // the bench looks towards the road
    const kb = K(w.x, w.z);
    kb.place(w.x, G(w.x, w.z), w.z, face, () => bench(kb, 1.9, rand, { finish: 'plank', colour: [0.55, 0.16, 0.12] }));
    const c2 = Math.cos(face);
    const s2 = Math.sin(face);
    colliders.push({ type: 'box', x: w.x, z: w.z, hx: 1.0, hz: 0.35, rot: face, h: 0.9 });
    trees.push({ x: w.x + s2 * 2.6 + c2 * 0.4, z: w.z + c2 * 2.6 - s2 * 0.4, species: 'LIME', scale: 1.05 });
    const sp = at(sFarm + 211, -1, 6.0);
    signpost(kb, sp.x, sp.z, G, rand, colliders);
    for (let k = 0; k < 9; k++) plant(kb, w.x + (rand() - 0.5) * 3, G(w.x, w.z) - 0.03, w.z + (rand() - 0.5) * 1.6, LEAF.weeds, 0.6, 0.4 + rand() * 0.3, rand, { tone: 0.8 });
    info.bench = [Math.round(w.x), Math.round(w.z)];
  }

  // --- a kilometre stone on the bank of the straight past the farm (own random numbers: it came later)
  milestone(K(-744.5, 80), -744.5, 80, G, -Math.PI / 2, rng(6161), colliders);

  // --- boundary stones where fields meet at the roadside
  info.stones = 0;
  for (let s = 60; s < road.length; s += 115 + ((s * 7) % 60)) {
    const side = Math.floor(s / 7) % 2 ? 1 : -1;
    const q = at(s, side, 5.1);
    if (world.fields.yard(q.x, q.z) < 2 || world.fields.at(q.x, q.z, f).type === FIELD.WOOD) continue;
    boundaryStone(K(q.x, q.z), q.x, q.z, G, rand, colliders);
    info.stones++;
  }

  // --- barns out in the fields
  info.barns = [];
  for (const b of ctx.barns || []) {
    const fieldType = world.fields.at(b.x, b.z, f).type;
    if (fieldType === FIELD.WOOD || fieldType === FIELD.YARD) continue;
    const y = G(b.x, b.z);
    const c = Math.cos(b.turn);
    const s = Math.sin(b.turn);
    const o = b.opt || {};
    const kbarn = K(b.x, b.z);
    kbarn.place(b.x, y, b.z, b.turn, () => buildFieldBarn(kbarn, rand, (lx, lz) => G(b.x + lx * c + lz * s, b.z - lx * s + lz * c) - y, o));
    const hw = o.hw ?? 2.9;
    const hl = o.hl ?? 3.8;
    const lean = o.lean === false ? 0 : 1.05; // the lean-to on the -x side
    colliders.push({ type: 'box', x: b.x - lean * c, z: b.z + lean * s, hx: hw + 0.15 + lean, hz: hl + 0.2, rot: b.turn, h: 5 });
    ctx.clear.push({ x: b.x, z: b.z, r: Math.max(hw, hl) + 5 });
    info.barns.push([b.x, b.z]);
  }
  return info;
}
