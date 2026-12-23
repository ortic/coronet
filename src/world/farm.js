// The farm at the start line: the old house, a granary on stone piers, a barn
// with its ramp, the cart shed, the fountain in the yard, a kitchen garden, and
// what lies about a place where people work; then everything people have put
// along the road and out in the fields (props-road.js).
import { Kit, V } from './buildkit.js';
import { loadFarmMaterials, loadOcclusion, FARM_UNIFORMS } from './buildtex.js';
import { buildFarmhouse, HOUSE, roofTop } from './farmhouse.js';
import { buildBarn, buildGranary, buildShed, BARN, SHED } from './build-barns.js';
import * as yard from './props-yard.js';
import { layRoadside } from './props-road.js';
import { Wires } from './wires.js';
import { rng } from './noise.js';

// Where things stand (world coordinates; the road runs along x = -750).
export const SITE = {
  house: { x: -776, z: 178 }, // middle of the front gable, which faces -z
  granary: { x: -797.5, z: 162.5, turn: -2.1 }, // its front looks across the yard towards the road
  barn: { x: -796.5, z: 196 },
  shed: { x: -781, z: 214, turn: -Math.PI / 2 }, // open towards the back of the house
  fountain: { x: -763.5, z: 167.5, turn: 0.25 },
  garden: { x0: -765.2, x1: -757.4, z0: 181.5, z1: 194.5 },
  dung: { x: -763.4, z: 198.4 },
  linden: { x: -761.5, z: 204 },
  // small barns out in the fields
  barns: [
    { x: -812, z: -82, turn: 0.5 },
    { x: -690, z: -130, turn: -0.4, opt: { finish: 'eternit', pitch: 0.6, lean: false } },
    { x: -700, z: 400, turn: 1.2 },
    // a neighbour's barn and stable far off to the south-west, their roofs among the orchard's trees
    { x: -852, z: 432, turn: 0.3, opt: { hw: 4.6, hl: 7.5, wallTop: 4.4, pitch: 0.82, lean: false } },
    { x: -884, z: 452, turn: 1.9, opt: { hw: 3.5, hl: 5.2, wallTop: 3.6, pitch: 0.8 } },
  ],
};

const UP = V(0, 1, 0);
const STRETCH = 420; // metres: size of the squares the roadside is drawn in

/**
 * Lay out the whole farm as geometry in `kit`. Nothing here needs a browser, so the
 * tool that bakes the sky's visibility can run it too (tools/farm/bake-occlusion.mjs).
 * options.only: a single part (house, barn, granary, shed, yard, roadside).
 * @returns { colliders, trees, clear, info }
 */
export function layFarm(kit, world, options = {}) {
  const rand = rng(1848);
  const colliders = [];
  const clear = []; // circles nothing should be planted in: { x, z, r }
  const G = (x, z) => world.heightAt(x, z); // the land, or the road's verge where that lies higher
  const want = (name) => !options.only || options.only === name;
  kit.groundAt = G;

  // put a thing down at (x, z), turned, on the land; fn gets the land's height around it in its own frame
  const site = (x, z, turn, lift, fn) => {
    const y = G(x, z) + lift;
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    kit.place(x, y, z, turn, () => fn((lx, lz) => G(x + lx * c + lz * s, z - lx * s + lz * c) - y, y));
  };
  // a box to bump into, given in the frame of a thing placed with site()
  const solid = (x, z, turn, lx, lz, hx, hz, h) => {
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    colliders.push({ type: 'box', x: x + lx * c + lz * s, z: z - lx * s + lz * c, hx, hz, rot: turn, h });
  };

  const house = SITE.house;
  const houseLift = (G(house.x, house.z + 4) + G(house.x, house.z + 12)) / 2 - G(house.x, house.z);
  let roofStand = null;

  if (want('house')) {
    site(house.x, house.z, 0, houseLift, (gy) => buildFarmhouse(kit, 5, gy));
    solid(house.x, house.z, 0, 0, HOUSE.L / 2 - 0.6, HOUSE.W / 2 + 1.3, HOUSE.L / 2 + 0.8, 9);
  }
  if (want('barn')) {
    const { x, z } = SITE.barn;
    site(x, z, 0, 0, (gy) => buildBarn(kit, rng(31), gy));
    solid(x, z, 0, 0, 0, BARN.hw + 0.1, BARN.hl + 0.1, 7);
    solid(x, z, 0, 0, -BARN.hl - 4.6, 2.35, 4.6, 2.2); // the ramp, where it is high enough to stop a car
  }
  if (want('granary')) {
    const { x, z, turn } = SITE.granary;
    site(x, z, turn, 0.02, (gy) => buildGranary(kit, rng(32), gy));
    solid(x, z, turn, 0, -0.42, 3.2, 3.1, 5);
    solid(x, z, turn, -2.45, -4.5, 0.5, 1.05, 2);
  }
  if (want('shed')) {
    const { x, z, turn } = SITE.shed;
    site(x, z, turn, 0.03, (gy) => buildShed(kit, rng(33), gy));
    // the boarded sides only: the open front can be driven into
    solid(x, z, turn, SHED.hw - 0.05, 0, 0.14, SHED.hl, 3);
    for (const g of [-1, 1]) solid(x, z, turn, 0.1, g * (SHED.hl - 0.05), SHED.hw - 0.1, 0.14, 3);
    for (const lz of [-SHED.hl + 0.1, -SHED.hl / 3, SHED.hl / 3, SHED.hl - 0.1]) {
      const c = Math.cos(turn);
      const s2 = Math.sin(turn);
      colliders.push({ type: 'circle', x: x - SHED.hw * c + lz * s2, z: z + SHED.hw * s2 + lz * c, r: 0.14, h: 3 });
    }
  }

  if (want('yard')) {
    const r = rng(77);
    // --- on and about the house
    site(house.x, house.z, 0, houseLift, (gy, y0) => {
      yard.wallLamp(kit, V(-1.0, 2.52, -0.11), V(0, 0, -1), 0.42);
      yard.wallLamp(kit, V(HOUSE.W / 2 + 0.02, 2.75, 20.3), V(1, 0, 0), 0.5);
      for (const s of [-1, 1]) {
        yard.flowerPot(kit, s * 0.96, HOUSE.base, -0.72, r, 1.1);
        yard.flowerPot(kit, HOUSE.W / 2 + 0.42, HOUSE.base, 5 + s * 0.62, r);
      }
      yard.flowerPot(kit, -3.6, gy(-3.6, -0.5), -0.45, r, 1.25);
      yard.leaningTools(kit, V(-HOUSE.W / 2 - 0.04, gy(-HOUSE.W / 2 - 0.3, 10.55), 10.55), V(-1, 0, 0), r);
      yard.tub(kit, 7.98, gy(7.98, HOUSE.L + 0.5), HOUSE.L + 0.5, 0.33, 0.88); // the rain barrel under the downpipe
      yard.churn(kit, 8.35, gy(8.35, 16.9), 16.9, r);
      yard.churn(kit, 8.78, gy(8.78, 16.95), 16.95, r, 0.9);
      yard.bucket(kit, 8.5, gy(8.5, 17.35), 17.35, r);
      // the stand on the roof where the power comes in
      const sx = 3.0;
      const sz = 2.6;
      const ry = roofTop(sx, sz);
      kit.tube('steel', [V(sx, ry - 0.4, sz), V(sx, ry + 1.95, sz)], 0.032, 7, { colour: [0.7, 0.72, 0.74] });
      kit.lathe('zinc', sx, ry - 0.06, sz, [[0.16, 0], [0.045, 0.22]], 8, {});
      kit.beam('steel', V(sx - 0.42, ry + 1.75, sz), V(sx + 0.42, ry + 1.75, sz), 0.04, 0.04, {});
      kit.tube('steel', [V(sx, ry + 1.5, sz), V(sx, roofTop(sx, sz + 1.9) + 0.03, sz + 1.9)], 0.008, 4, {});
      roofStand = [];
      for (const k of [-0.34, 0.34]) {
        kit.lathe('enamel', sx + k, ry + 1.77, sz, [[0.03, 0], [0.042, 0.02], [0.036, 0.05], [0.045, 0.07], [0.03, 0.1], [0.001, 0.105]], 8, { colour: [1.6, 1.6, 1.5] });
        roofStand.push(V(house.x + sx + k, y0 + ry + 1.86, house.z + sz));
      }
    });
    // cobbles before the front and along the kitchen side
    yard.pavement(kit, 'cobble', house.x - 9.8, house.z - 6.4, house.x + 9.8, house.z + 0.4, G, r, { colour: [1.1, 1.08, 1.04] });
    yard.pavement(kit, 'cobble', house.x + 7.4, house.z + 0.4, house.x + 10.7, house.z + 10.2, G, r, { colour: [1.1, 1.08, 1.04] });

    // --- the fountain
    {
      const { x, z, turn } = SITE.fountain;
      yard.pavement(kit, 'cobble', x - 3.4, z - 2.4, x + 3.4, z + 2.7, G, r, { colour: [1.0, 1.0, 0.98] });
      site(x, z, turn, 0.03, () => yard.fountain(kit, r));
      solid(x, z, turn, 0, 0.12, 1.72, 0.8, 0.9);
      yard.bucket(kit, x + 1.3, G(x + 1.3, z - 1.05) + 0.03, z - 1.05, r);
      yard.wateringCan(kit, x - 2.2, G(x - 2.2, z - 0.9) + 0.03, z - 0.9, 1.1);
      yard.tub(kit, x + 2.35, G(x + 2.35, z + 1.0) + 0.03, z + 1.0);
    }

    // --- the kitchen garden
    {
      const g = SITE.garden;
      yard.garden(kit, g, G, rng(21));
      colliders.push({ type: 'box', x: (g.x0 + g.x1) / 2, z: (g.z0 + g.z1) / 2, hx: (g.x1 - g.x0) / 2 + 0.1, hz: (g.z1 - g.z0) / 2 + 0.1, rot: 0, h: 1.0 });
      yard.wateringCan(kit, g.x0 - 0.5, G(g.x0 - 0.5, g.z0 + 3.4), g.z0 + 3.4, 2.4, [0.8, 0.8, 0.82]);
    }

    // --- the dung heap before the stable, and the barrow
    {
      const { x, z } = SITE.dung;
      site(x, z, Math.PI / 2, 0, () => yard.dungHeap(kit, r));
      solid(x, z, Math.PI / 2, 0, 0, 2.3, 1.8, 1.1);
      site(x - 3.1, z + 3.3, 2.3, 0, () => yard.wheelbarrow(kit));
    }

    // --- churns on their stand by the road
    site(-756.3, 177.6, Math.PI / 2, 0, () => yard.milkStand(kit, r));
    solid(-756.3, 177.6, Math.PI / 2, 0, 0, 0.9, 0.42, 1.3);

    // --- in and about the cart shed
    {
      const { x, z, turn } = SITE.shed;
      site(x, z, turn, 0.03, () => {
        kit.place(0.25, 0, 1.7, 0.05, () => yard.hayWagon(kit));
        kit.place(-0.3, 0, -3.7, 1.3, () => yard.handCart(kit));
        yard.ladder(kit, V(SHED.hw - 0.12, 2.2, -5.0), V(SHED.hw - 0.12, 2.26, -0.8), UP);
        yard.leaningTools(kit, V(1.2, 0.02, -SHED.hl + 0.2), V(0, 0, 1), r);
        // straw for the winter's bedding
        for (let level = 0; level < 3; level++) {
          for (let i = 0; i < 4 - level; i++) {
            for (let j = 0; j < 2; j++) yard.strawBale(kit, 1.75 + j * 0.5 + (r() - 0.5) * 0.04, 0.02 + level * 0.36, -4.6 + i * 0.93 + level * 0.3, Math.PI / 2 + (r() - 0.5) * 0.06, r);
          }
        }
      });
      solid(x, z, turn, 0.25, 1.7, 1.05, 2.3, 1.5);
    }

    // --- where the firewood is split
    site(-787.4, 181.8, 0.4, 0, () => yard.choppingPlace(kit, r));
    colliders.push({ type: 'circle', x: -787.4, z: 181.8, r: 0.3, h: 0.5 });

    // --- about the barn
    {
      const { x, z } = SITE.barn;
      site(x, z, 0, 0, (gy) => {
        yard.wallLamp(kit, V(BARN.hw + 0.02, 2.5, -2.3), V(1, 0, 0), 0.5);
        yard.ladder(kit, V(BARN.hw + 1.35, gy(BARN.hw + 1.35, 6.4), 6.4), V(BARN.hw + 0.08, 4.5, 6.4), V(0, 0, 1));
        // straw stacked under the eaves on the far side
        for (let level = 0; level < 3; level++) {
          for (let i = 0; i < 6 - level; i++) yard.strawBale(kit, -BARN.hw - 0.33, gy(-BARN.hw - 0.33, 0) + 0.02 + level * 0.36, -3.4 + i * 0.93 + level * 0.45, Math.PI / 2 + (r() - 0.5) * 0.05, r);
        }
        yard.churn(kit, BARN.hw + 0.4, gy(BARN.hw + 0.4, -4.1), -4.1, r);
        yard.bucket(kit, BARN.hw + 0.45, gy(BARN.hw + 0.45, 1.7), 1.7, r);
      });
      solid(x, z, 0, -BARN.hw - 0.33, -1.1, 0.26, 2.9, 1.1);
      yard.pavement(kit, 'concrete', x + BARN.hw + 0.02, z - BARN.hl + 0.4, x + BARN.hw + 1.7, z + BARN.hl - 0.4, G, r, { cell: 1.7, ragged: 0.08, lift: 0.045 });
    }

    // --- washing on the line, a bench under the lime tree
    yard.washingLine(kit, { x: -772.3, z: 209.3 }, { x: -764.6, z: 208.2 }, G, r);
    colliders.push({ type: 'circle', x: -772.3, z: 209.3, r: 0.09, h: 2 }, { type: 'circle', x: -764.6, z: 208.2, r: 0.09, h: 2 });
    site(-759.9, 205.5, -Math.PI / 2, 0, () => yard.bench(kit, 1.7, r));
    solid(-759.9, 205.5, -Math.PI / 2, 0, 0.05, 0.9, 0.32, 0.9);
  }

  // trees that belong to the farm: the lime by the house and the orchard
  const trees = [{ x: SITE.linden.x, z: SITE.linden.z, species: 'LIME', scale: 1.22 }];
  for (let z = 234; z < 300; z += 10.5) {
    for (let x = -862; x < -764; x += 10.5) {
      if (rand() < 0.14) continue;
      trees.push({ x: x + (rand() - 0.5) * 3, z: z + (rand() - 0.5) * 3, species: 'APPLE', scale: 0.9 + rand() * 0.3, second: rand() < 0.5 });
    }
  }
  trees.push({ x: -802, z: 172, species: 'APPLE', scale: 1.15 }, { x: -770.5, z: 214.5, species: 'BUSH', scale: 0.9 }, { x: -790.5, z: 207, species: 'BUSH', scale: 1.1, second: true });

  let info = {};
  if (want('roadside')) info = layRoadside(kit, world, { colliders, trees, clear, rand: rng(7), roofStand, barns: SITE.barns, kitAt: options.kitAt, wires: options.wires });
  return { colliders, trees, clear, info };
}

/**
 * Build the farm and all that stands along the road. `options`: size (pixels of the scanned
 * surfaces, 1024 or 512), only (a single part, for the viewer), occlusion (false: do not load
 * the baked sky visibility).
 * @returns { group, colliders, trees, clear }
 */
export async function buildFarm(world, options = {}) {
  const { finishes, materials } = await loadFarmMaterials({ size: options.size || 1024 });
  const kit = new Kit(finishes);
  // the roadside is built in stretches of its own, so that what is far away need not be drawn
  const stretches = new Map();
  const kitAt = (x, z) => {
    const key = `${Math.floor(x / STRETCH)},${Math.floor(z / STRETCH)}`;
    if (!stretches.has(key)) {
      const k = new Kit(finishes);
      k.groundAt = kit.groundAt;
      stretches.set(key, k);
    }
    return stretches.get(key);
  };
  // the strands of the fences and the lines on the poles are one mesh of their own (see wires.js)
  const wires = new Wires();
  const { colliders, trees, clear, info } = layFarm(kit, world, { ...options, kitAt, wires });
  const group = kit.build(materials);
  group.name = 'farm';
  let triangles = kit.triangles + wires.triangles;
  const strands = wires.build();
  if (strands) group.add(strands);
  for (const k of stretches.values()) {
    group.add(k.build(materials));
    triangles += k.triangles;
  }
  if (options.occlusion !== false) await loadOcclusion();
  // the fountain runs by the clock
  group.traverse((o) => {
    if (o.isMesh && o.material.userData.animated) {
      o.onBeforeRender = () => {
        FARM_UNIFORMS.uFarmTime.value = (performance.now() / 1000) % 3600;
      };
    }
  });
  return { group, colliders, trees, clear, info, triangles };
}
