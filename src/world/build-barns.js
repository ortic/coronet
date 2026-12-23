// The farm's other buildings: the barn with its drive-in ramp, the granary on
// stone piers, the cart shed, and the small barns that stand out in the fields.
// Each is built around its own origin (the middle of its footprint, y = 0 at the
// ground there); GY(x, z) gives the land's height around it in that frame.
import { V } from './buildkit.js';
import { frame, WallPlan, balustrade, gableRoof, gutter } from './build-parts.js';

const FLAT = () => 0;
const SMALL = (rand) => ({ rand, cols: 2, rows: 2, casing: false, sillFinish: 'stone', frameFinish: 'paint' });

export const BARN = { hw: 5.2, hl: 8.2, base: 2.7, wallTop: 5.6, pitch: 0.8, ramp: 13 };

/** The barn: a stable of rubble masonry, a hay loft of silvered boards above, and the ramp wagons drive up to it. */
export function buildBarn(kit, rand, GY = FLAT) {
  const { hw, hl, base, wallTop, pitch } = BARN;
  const roof = gableRoof(kit, hw, -hl, hl, { wallTop, pitch, sideOver: 1.5, endOver: 1.3, finish: 'tiles', sag: 0.09 }, rand);
  const small = SMALL(rand);
  kit.solid(() => {
    // the long sides
    for (const s of [-1, 1]) {
      const f = frame(V(s * hw, 0, 0), V(0, 0, -s));
      const X = (z) => -s * z;
      const rect = (ya, yb) => [
        [-hl, ya],
        [hl, ya],
        [hl, yb],
        [-hl, yb],
      ];
      const low = new WallPlan(kit, 'rubble', f, rect(-1.0, base), { depth: 0.3, u0: 0.3 * s, v0: 0.2 });
      if (s > 0) {
        for (const z of [-5.2, 0.6]) low.door(X(z), GY(hw, z) + 0.1, 1.2, 2.0, { kind: 'split', finish: 'shutter', colour: [0.5, 0.82, 0.58], rand, casing: false, depth: 0.26, threshold: false });
        for (const z of [-2.4, 3.4, 6.3]) low.window(X(z), 1.45, 0.8, 0.6, small);
      } else {
        for (const z of [-6, -3, 0, 3, 6]) low.window(X(z), 1.45, 0.8, 0.6, small);
      }
      low.build();
      const up = new WallPlan(kit, 'boards', f, rect(base, wallTop - 0.1), { depth: 0.05 });
      if (s > 0) up.door(X(4.4), base + 0.95, 1.3, 1.5, { kind: 'plank', finish: 'boards', rand, casing: false, threshold: false, depth: 0.05 });
      up.build();
    }
    // the gables
    for (const g of [-1, 1]) {
      const f = frame(V(0, 0, g * hl), V(g, 0, 0));
      const low = new WallPlan(kit, 'rubble', f, [[-hw, -1.0], [hw, -1.0], [hw, base], [-hw, base]], { depth: 0.3, u0: 0.7, v0: 0.2 });
      if (g < 0) {
        low.door(3.6, GY(-3.6, -hl) + 0.1, 1.1, 1.95, { kind: 'plank', finish: 'darkboards', rand, casing: false, depth: 0.26, threshold: false });
        low.window(-3.4, 1.45, 0.8, 0.6, small);
      } else {
        for (const x of [-2.8, 2.8]) low.window(x, 1.45, 0.8, 0.6, small);
      }
      low.build();
      const up = new WallPlan(kit, 'boards', f, [[-hw, base], [hw, base], [hw, wallTop - 0.1], [0, roof.ridge - 0.2], [-hw, wallTop - 0.1]], { depth: 0.05 });
      if (g < 0) up.door(0, base + 0.08, 3.3, 3.0, { kind: 'double', finish: 'boards', colour: [0.86, 0.84, 0.82], rand, casingWidth: 0.16, threshold: false, depth: 0.05 });
      else up.door(0, 5.9, 1.3, 1.6, { kind: 'plank', finish: 'boards', rand, casingWidth: 0.1, threshold: false, depth: 0.05 });
      up.hole(-0.14, roof.ridge - 1.25, 0.14, roof.ridge - 0.95, 0.05);
      up.build();
    }
  });
  // the timbers that show: a rail where the boards begin, posts at the corners and between
  for (const s of [-1, 1]) {
    kit.box('beam', s * hw - 0.09, base - 0.1, -hl - 0.09, s * hw + 0.09, base + 0.12, hl + 0.09, {});
    kit.box('beam', s * hw - 0.1, wallTop - 0.34, -hl - 0.5, s * hw + 0.1, wallTop - 0.14, hl + 0.5, {});
    for (const z of [-hl, -hl / 3, hl / 3, hl]) kit.box('beam', s * hw - 0.1 + s * 0.02, base + 0.12, z - 0.1, s * hw + 0.1 + s * 0.02, wallTop - 0.34, z + 0.1, { turn: true, skip: '-y+y' });
  }
  for (const g of [-1, 1]) {
    kit.box('beam', -hw - 0.09, base - 0.1, g * hl - 0.09, hw + 0.09, base + 0.12, g * hl + 0.09, {});
    kit.box('beam', -hw, wallTop - 0.05, g * hl - 0.07, hw, wallTop + 0.13, g * hl + 0.07 + g * 0.02, {});
  }
  // the beam the hay was hoisted on, over the door in the south gable
  kit.beam('beam', V(0, 7.75, hl - 0.2), V(0, 7.75, hl + 1.15), 0.14, 0.18, {});
  kit.tube('iron', [V(0, 7.66, hl + 0.95), V(0, 7.5, hl + 0.95), V(0.05, 7.42, hl + 0.95), V(0, 7.34, hl + 0.95)], 0.012, 5, {});
  // gutter along the yard side, and its pipe
  {
    const x = roof.ex + 0.06;
    const gy = (z) => roof.top(roof.ex, z) - roof.T - 0.07;
    gutter(kit, V(x, gy(roof.za + 0.1), roof.za + 0.1), V(x, gy(roof.zb - 0.1) - 0.05, roof.zb - 0.1));
    const z = roof.zb - 0.35;
    const g = GY(hw + 0.12, hl);
    kit.tube('zinc', [V(x, gy(z) - 0.06, z), V(x, gy(z) - 0.25, z), V(hw + 0.35, gy(z) - 1.0, hl + 0.12), V(hw + 0.12, gy(z) - 1.3, hl + 0.12), V(hw + 0.12, g + 0.3, hl + 0.12), V(hw + 0.26, g + 0.1, hl + 0.2)], 0.042, 7, {});
  }

  // --- the ramp: earth between two walls of field stones, and a bridge of planks over the last stride
  const zA = -hl - BARN.ramp;
  const zB = -hl - 1.3;
  const top = base + 0.02;
  const N = 10;
  const P = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const z = zA + (zB - zA) * t;
    const e = t * 0.7 + t * t * (3 - 2 * t) * 0.3;
    P.push({ z, h: GY(0, z) + (top - GY(0, z)) * e + 0.01, g: Math.min(GY(-2.3, z), GY(2.3, z)) - 0.4 });
  }
  kit.solid(() => {
    for (let i = 0; i < N; i++) {
      const a = P[i];
      const b = P[i + 1];
      for (const s of [-1, 1]) {
        kit.polyOut('rubble', [V(s * 2.3, a.g, a.z), V(s * 2.3, b.g, b.z), V(s * 2.3, b.h, b.z), V(s * 2.3, a.h, a.z)], V(0, 0, a.z), { origin: V(s * 2.3, 0, zA), uAxis: V(0, 0, 1), u0: 0.1, v0: 0.3 });
        kit.polyOut('rubble', [V(s * 2.3, a.h, a.z), V(s * 2.3, b.h, b.z), V(s * 1.9, b.h + 0.03, b.z), V(s * 1.9, a.h + 0.03, a.z)], V(0, -9, a.z), { origin: V(0, 0, zA), uAxis: V(0, 0, 1), colour: [0.8, 0.86, 0.72] });
      }
      kit.polyOut('mud', [V(-1.9, a.h + 0.03, a.z), V(-1.9, b.h + 0.03, b.z), V(1.9, b.h + 0.03, b.z), V(1.9, a.h + 0.03, a.z)], V(0, -9, a.z), { origin: V(0, 0, zA), uAxis: V(1, 0, 0), colour: [1.3, 1.26, 1.16], rough: 1 });
    }
    kit.polyOut('rubble', [V(-2.3, P[N].g, zB), V(2.3, P[N].g, zB), V(2.3, top, zB), V(-2.3, top, zB)], V(0, 0, zB - 1), { origin: V(0, 0, zB), uAxis: V(1, 0, 0) });
  });
  // the bridge
  for (const x of [-1.5, 0, 1.5]) kit.beam('beam', V(x, top - 0.16, zB - 0.35), V(x, top - 0.16, -hl + 0.02), 0.2, 0.24, {});
  for (let z = zB - 0.2; z < -hl - 0.1; z += 0.235) {
    const lift = rand() * 0.012;
    kit.box('oldplank', -1.95, top - 0.04 + lift, z, 1.95, top + 0.015 + lift, z + 0.22, { skip: '-y', colour: [0.86 + rand() * 0.2, 0.86, 0.84] });
  }
  for (const s of [-1, 1]) kit.beam('beam', V(s * 1.86, top + 0.1, zB - 0.3), V(s * 1.86, top + 0.1, -hl - 0.05), 0.14, 0.16, {});
  return { roof };
}

export const GRANARY = { hw: 2.3, hl: 2.6, floor: 0.8, G: 3.1, wallTop: 4.9, pitch: 0.62, gallery: 0.85 };

/** The granary: a little log house for corn, cloth and smoked meat, set on stones so that no mouse gets in. */
export function buildGranary(kit, rand, GY = FLAT) {
  const { hw, hl, floor, G, wallTop, pitch, gallery: gd } = GRANARY;
  const roof = gableRoof(kit, hw, -hl, hl, { wallTop, pitch, sideOver: 1.55, endOver: 1.75, finish: 'tiles', sag: 0.05 }, rand);
  // piers, each with its flat stone
  for (const x of [-hw + 0.25, 0, hw - 0.25]) {
    for (const z of [-hl + 0.25, 0, hl - 0.25]) {
      if (x === 0 && z === 0) continue;
      const gy = GY(x, z);
      kit.solid(() => kit.box('stone', x - 0.26, gy - 0.4, z - 0.26, x + 0.26, floor - 0.44, z + 0.26, { skip: '-y', tile: 1.2 }));
      kit.box('stone', x - 0.42, floor - 0.44, z - 0.42, x + 0.42, floor - 0.34, z + 0.42, { tile: 1.6, colour: [0.92, 0.92, 0.9] });
    }
  }
  // the ring of sills, their ends crossing at the corners as logs do
  for (const s of [-1, 1]) {
    kit.beam('beam', V(s * hw, floor - 0.22, -hl - 0.3), V(s * hw, floor - 0.22, hl + 0.3), 0.24, 0.24, {});
    kit.beam('beam', V(-hw - 0.3, floor - 0.2, s * hl), V(hw + 0.3, floor - 0.2, s * hl), 0.24, 0.24, {});
  }
  kit.solid(() => {
    kit.poly('dark', [V(-hw, floor - 0.1, -hl), V(hw, floor - 0.1, -hl), V(hw, floor - 0.1, hl), V(-hw, floor - 0.1, hl)], {});
    // front
    const front = new WallPlan(kit, 'timber', frame(V(0, 0, -hl), V(-1, 0, 0)), [[-hw, floor - 0.1], [hw, floor - 0.1], [hw, wallTop - 0.1], [0, roof.ridge - 0.2], [-hw, wallTop - 0.1]], { depth: 0.12, u0: 0.3, v0: 0.6 });
    front.door(-0.55, floor, 0.95, 1.8, { kind: 'plank', finish: 'darkboards', colour: [0.9, 0.84, 0.8], rand, casingWidth: 0.14, threshold: false });
    front.door(0.2, G + 0.02, 0.8, 1.55, { kind: 'plank', finish: 'darkboards', colour: [0.9, 0.84, 0.8], rand, casingWidth: 0.1, threshold: false });
    front.hole(-1.5, G + 0.75, -1.15, G + 1.0, 0.12);
    front.hole(1.2, 1.9, 1.5, 2.1, 0.12);
    front.hole(-0.12, 5.25, 0.12, 5.5, 0.12);
    front.build();
    const back = new WallPlan(kit, 'timber', frame(V(0, 0, hl), V(1, 0, 0)), [[-hw, floor - 0.1], [hw, floor - 0.1], [hw, wallTop - 0.1], [0, roof.ridge - 0.2], [-hw, wallTop - 0.1]], { u0: 0.7, v0: 0.2 });
    back.hole(-0.12, 5.25, 0.12, 5.5, 0.1);
    back.build();
    for (const s of [-1, 1]) {
      const side = new WallPlan(kit, 'timber', frame(V(s * hw, 0, 0), V(0, 0, -s)), [[-hl, floor - 0.1], [hl, floor - 0.1], [hl, wallTop - 0.1], [-hl, wallTop - 0.1]], { u0: 0.2 * s, v0: 0.4 });
      side.hole(-0.2, G + 0.8, 0.2, G + 1.02, 0.1);
      side.build();
    }
  });
  // the corners: log ends standing proud
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (let y = floor + 0.02; y < wallTop - 0.3; y += 0.32) {
        kit.box('beam', sx * hw - 0.09 + sx * 0.14, y, sz * hl - 0.1, sx * hw + 0.09 + sx * 0.14, y + 0.14, sz * hl + 0.1, { skip: sx > 0 ? '-x' : '+x' });
        kit.box('beam', sx * hw - 0.1, y + 0.16, sz * hl - 0.09 + sz * 0.14, sx * hw + 0.1, y + 0.3, sz * hl + 0.09 + sz * 0.14, { skip: sz > 0 ? '-z' : '+z', turn: true });
      }
    }
  }
  // the gallery round the front and both sides, on the ends of the floor beams
  const gx = hw + gd;
  const gz = -hl - gd;
  kit.solid(() => {
    kit.box('timber', -gx, G - 0.05, gz, gx, G, -hl, { colour: [0.84, 0.82, 0.8] });
    for (const s of [-1, 1]) kit.box('timber', Math.min(s * hw, s * gx), G - 0.05, -hl, Math.max(s * hw, s * gx), G, hl - 0.4, { colour: [0.84, 0.82, 0.8] });
  });
  for (const z of [-hl - 0.0, -hl / 3, hl / 3, hl - 0.5]) kit.beam('beam', V(-gx - 0.12, G - 0.14, z), V(gx + 0.12, G - 0.14, z), 0.14, 0.18, {});
  for (const x of [-hw, -hw / 3, hw / 3, hw]) kit.beam('beam', V(x, G - 0.14, gz - 0.12), V(x, G - 0.14, -hl + 0.1), 0.14, 0.18, {});
  // the railing: open where the stair arrives
  const stairX = -hw - 0.15;
  balustrade(kit, V(stairX + 0.5, G, gz), V(gx, G, gz), 0.9, rand, { out: V(0, 0, -1) });
  balustrade(kit, V(gx, G, gz), V(gx, G, hl - 0.4), 0.9, rand, { out: V(1, 0, 0) });
  balustrade(kit, V(-gx, G, gz), V(-gx, G, hl - 0.4), 0.9, rand, { out: V(-1, 0, 0) });
  for (const s of [-1, 1]) {
    balustrade(kit, V(s * hw, G, hl - 0.4), V(s * gx, G, hl - 0.4), 0.9, rand, { out: V(0, 0, 1) });
    for (const z of [gz, -0.2, hl - 0.4]) kit.beam('beam', V(s * gx, G, z), V(s * gx, roof.top(gx, z) - roof.T - 0.14, z), 0.13, 0.13, {});
  }
  // the stair, hardly more than a ladder
  {
    const x0 = stairX - 0.38;
    const x1 = stairX + 0.38;
    const run = 2.0;
    const g = GY(stairX, gz - run);
    const a = (x) => V(x, g + 0.05, gz - run);
    const b = (x) => V(x, G - 0.02, gz + 0.02);
    for (const x of [x0, x1]) kit.beam('oldplank', a(x), b(x), 0.06, 0.26, {});
    const n = Math.round((G - g) / 0.24);
    for (let k = 1; k < n; k++) {
      const t = k / n;
      const p = a(0).lerp(b(0), t);
      kit.box('oldplank', x0 + 0.03, p.y - 0.02, p.z - 0.11, x1 - 0.03, p.y + 0.02, p.z + 0.11, { colour: [0.9, 0.88, 0.86] });
    }
    // a hand rail on the open side
    kit.tube('oldplank', [V(x0 - 0.03, g + 0.95, gz - run), V(x0 - 0.03, G + 0.9, gz)], 0.025, 5, {});
    kit.beam('oldplank', V(x0 - 0.03, G - 0.05, gz), V(x0 - 0.03, G + 0.92, gz), 0.06, 0.06, {});
    kit.beam('oldplank', V(x0 - 0.03, g, gz - run), V(x0 - 0.03, g + 0.97, gz - run), 0.06, 0.06, {});
  }
  return { roof };
}

export const SHED = { hw: 2.7, hl: 5.4, wallTop: 2.95, pitch: 0.4 };

/** The cart shed: open along one side (-x), boarded on the other three, under a roof of corrugated fibre cement. */
export function buildShed(kit, rand, GY = FLAT) {
  const { hw, hl, wallTop, pitch } = SHED;
  const roof = gableRoof(kit, hw, -hl, hl, { wallTop, pitch, sideOver: 0.75, endOver: 0.55, finish: 'eternit', sag: 0.03 }, rand);
  const low = Math.min(GY(-hw, -hl), GY(hw, hl), GY(-hw, hl), GY(hw, -hl));
  kit.solid(() => {
    // a low footing of concrete under the boarded walls
    kit.box('concrete', hw - 0.12, low - 0.4, -hl, hw + 0.06, 0.32, hl, { skip: '-y' });
    for (const g of [-1, 1]) kit.box('concrete', -hw + 0.2, low - 0.4, Math.min(g * hl, g * (hl - 0.16)), hw, 0.32, Math.max(g * hl, g * (hl - 0.16)), { skip: '-y' });
    new WallPlan(kit, 'boards', frame(V(hw, 0, 0), V(0, 0, -1)), [[-hl, 0.32], [hl, 0.32], [hl, wallTop - 0.08], [-hl, wallTop - 0.08]], { depth: 0.04 }).build();
    kit.poly('boards', [V(hw - 0.03, 0.32, -hl), V(hw - 0.03, 0.32, hl), V(hw - 0.03, wallTop - 0.08, hl), V(hw - 0.03, wallTop - 0.08, -hl)], { colour: [0.7, 0.68, 0.66] });
    for (const g of [-1, 1]) {
      const f = frame(V(0, 0, g * hl), V(g, 0, 0));
      const outline = [[-hw, 0.32], [hw, 0.32], [hw, wallTop - 0.08], [0, roof.ridge - 0.14], [-hw, wallTop - 0.08]];
      new WallPlan(kit, 'boards', f, outline, { depth: 0.04 }).build();
      const inner = outline.map(([x, y]) => V(g * x, y, g * (hl - 0.03)));
      kit.poly('boards', inner.reverse(), { colour: [0.7, 0.68, 0.66], uAxis: V(1, 0, 0) });
    }
    // trodden earth inside
    kit.polyOut('mud', [V(-hw - 0.5, GY(-hw - 0.5, -hl) + 0.02, -hl), V(hw, 0.03, -hl), V(hw, 0.03, hl), V(-hw - 0.5, GY(-hw - 0.5, hl) + 0.02, hl)], V(0, -5, 0), { colour: [1.1, 1.05, 0.98] });
  });
  // posts along the open side, on stones, with a beam over them and braces
  const zs = [-hl + 0.1, -hl / 3, hl / 3, hl - 0.1];
  for (const z of zs) {
    const g = GY(-hw, z);
    kit.box('stone', -hw - 0.17, g - 0.3, z - 0.17, -hw + 0.17, g + 0.16, z + 0.17, { skip: '-y', tile: 1.2 });
    kit.beam('beam', V(-hw, g + 0.16, z), V(-hw, wallTop - 0.2, z), 0.17, 0.17, {});
    for (const d of [-1, 1]) {
      if ((z < -hl + 0.2 && d < 0) || (z > hl - 0.2 && d > 0)) continue;
      kit.beam('beam', V(-hw, wallTop - 1.0, z), V(-hw, wallTop - 0.3, z + d * 0.75), 0.1, 0.1, {});
    }
    // the tie beams across
    kit.beam('beam', V(-hw - 0.1, wallTop - 0.1, z), V(hw, wallTop - 0.1, z), 0.14, 0.18, {});
  }
  kit.beam('beam', V(-hw, wallTop - 0.3, -hl - 0.2), V(-hw, wallTop - 0.3, hl + 0.2), 0.16, 0.2, {});
  kit.beam('beam', V(hw - 0.05, wallTop - 0.3, -hl - 0.2), V(hw - 0.05, wallTop - 0.3, hl + 0.2), 0.14, 0.2, {});
  for (const z of zs) kit.beam('beam', V(hw - 0.1, 0.32, z), V(hw - 0.1, wallTop - 0.4, z), 0.12, 0.12, {});
  return { roof };
}

/** A small barn out in the fields: hay above, a few beasts below in a bad summer. */
export function buildFieldBarn(kit, rand, GY = FLAT, { hw = 2.9, hl = 3.8, wallTop = 3.3, pitch = 0.72, finish = 'tiles', lean = true } = {}) {
  const roof = gableRoof(kit, hw, -hl, hl, { wallTop, pitch, sideOver: 0.95, endOver: 0.8, finish, sag: 0.11 }, rand);
  const low = Math.min(GY(-hw, -hl), GY(hw, hl), GY(-hw, hl), GY(hw, -hl));
  const foot = Math.max(GY(-hw, -hl), GY(hw, hl), GY(-hw, hl), GY(hw, -hl)) + 0.45;
  kit.solid(() => {
    kit.box('rubble', -hw - 0.08, low - 0.5, -hl - 0.08, hw + 0.08, foot, hl + 0.08, { skip: '-y' });
    for (const s of [-1, 1]) {
      const side = new WallPlan(kit, 'boards', frame(V(s * hw, 0, 0), V(0, 0, -s)), [[-hl, foot], [hl, foot], [hl, wallTop - 0.1], [-hl, wallTop - 0.1]], { depth: 0.05 });
      if (s > 0) side.door(1.4 * -s, foot, 1.05, 1.85, { kind: 'plank', finish: 'boards', colour: [0.9, 0.88, 0.86], rand, casingWidth: 0.1, threshold: false, depth: 0.05 });
      side.build();
    }
    for (const g of [-1, 1]) {
      const wall = new WallPlan(kit, 'boards', frame(V(0, 0, g * hl), V(g, 0, 0)), [[-hw, foot], [hw, foot], [hw, wallTop - 0.1], [0, roof.ridge - 0.2], [-hw, wallTop - 0.1]], { depth: 0.05 });
      if (g < 0) wall.door(0, foot, 2.3, 2.3, { kind: 'double', finish: 'boards', colour: [0.86, 0.84, 0.82], rand, casingWidth: 0.12, threshold: false, depth: 0.05 });
      else wall.door(0, wallTop + 0.1, 1.0, 1.2, { kind: 'plank', finish: 'boards', rand, casingWidth: 0.08, threshold: false, depth: 0.05 });
      wall.build();
    }
  });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) kit.box('beam', sx * hw - 0.08 + sx * 0.02, foot, sz * hl - 0.08 + sz * 0.02, sx * hw + 0.08 + sx * 0.02, wallTop - 0.1, sz * hl + 0.08 + sz * 0.02, { turn: true, skip: '-y+y' });
    kit.box('beam', sx * hw - 0.09, wallTop - 0.3, -hl - 0.3, sx * hw + 0.09, wallTop - 0.12, hl + 0.3, {});
  }
  if (lean) {
    // a lean-to of posts and a few sheets of tin against one side, for the hay rake and a trough
    const x1 = -hw - 2.1;
    for (const z of [-hl + 0.3, 0, hl - 0.3]) {
      kit.beam('greywood', V(x1, GY(x1, z) - 0.1, z), V(x1, 2.05, z), 0.12, 0.12, {});
      kit.beam('greywood', V(x1 - 0.2, 2.1, z), V(-hw, 2.72, z), 0.08, 0.12, {});
    }
    kit.solid(() => {
      const a = V(x1 - 0.3, 2.13, -hl + 0.1);
      const b = V(-hw, 2.86, -hl + 0.1);
      const c = V(-hw, 2.86, hl - 0.1);
      const d = V(x1 - 0.3, 2.13, hl - 0.1);
      kit.poly('eternit', [a, d, c, b], { uAxis: V(0, 0, 1), colour: [0.92, 0.9, 0.86] });
      kit.poly('eternit', [a, b, c, d], { uAxis: V(0, 0, 1), colour: [0.5, 0.5, 0.5] });
    });
  }
  return { roof, foot };
}

