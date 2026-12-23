// Plants the trees and draws them. Each tree is one of a dozen models (veg-trees.js):
//   close by       the model with its twigs
//   further off    the same skeleton with whole boughs on cards
//   beyond that    a picture of the model that turns to the camera, lit like the model
// The versions change places gradually. Shadows are cast by the middle version (and by the
// pictures, turned to the sun), so that woods shade themselves and the land as far as the sun's
// shadow maps reach; beyond that the trees of a wood are shaded by where they stand in it.
import { THREE } from '../three.js';
import { SUN_DIRECTION } from '../render/atmosphere.js';
import { loadTreeKit, V, TREE_UNIFORMS, DEEP_SOONER } from './veg-trees.js';
import { WORLD, START_NEAR } from './layout.js';
import { FIELD } from './fields.js';
import { rng, makeNoise } from './noise.js';

const CELL = 384; // metres; the pictures are drawn in batches of this size
const GRID = Math.ceil(WORLD.size / CELL);
const BAND = 8; // metres over which the two versions of a model change places
const CAPACITY = [192, 640, 160, 1024]; // trees of one model at once: close, further off, casting shadows close by and further off
// how much further than others some kinds are shown with all their twigs (by model): the big limes most
const NEAR_REACH = [1.45, 1.45, 1, 1, 0.9, 0.9, 1, 1, 0.75, 0.75, 1, 1];

// --- planting -----------------------------------------------------------------------------------

function plant(world, extra, wild = true) {
  const started = performance.now();
  const rand = rng(4242);
  const { fbm } = makeNoise(909);
  const trees = [];
  const q = {};
  const f = {};
  // `kind` names a pair of models; one of the two is picked unless `exact`
  // (`dice`: where the random numbers come from, for what was added later: see the hedges below)
  const put = (x, z, kind, scale, { interior = 0, out = null, exact = false } = {}, dice = rand) => {
    const model = exact ? kind : kind + (dice() < 0.5 ? 1 : 0);
    const turn = dice();
    // bushes stay bushes: grown to twice their size they were trees with leaves as large as plates
    // (those named exactly, the farm's among them, come with the size they are to have)
    if (!exact && kind === V.BUSH) scale = Math.min(0.72 + (scale - 0.7) * 0.5, 1.25);
    trees.push({
      x,
      z,
      y: world.heightfield.heightAt(x, z),
      model,
      variant: model < 10 ? model : model - 4, // what the collision code knows the kinds by
      scale,
      turn,
      cos: Math.cos(turn * Math.PI * 2),
      sin: Math.sin(turn * Math.PI * 2),
      tint: dice(),
      interior,
      ox: out ? out[0] * (1 - interior) : 0,
      oz: out ? out[1] * (1 - interior) : 0,
    });
  };
  const sstep = (a, b, v) => Math.min(Math.max((v - a) / (b - a), 0), 1);
  const roadDistance = (x, z) => (world.road.nearest(x, z, q) ? q.dist : 99);
  // places the farm keeps clear (its barns in the fields)
  const kept = (world.farm && world.farm.clear) || [];
  const taken = (x, z, margin) => kept.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + margin);
  // where the drive begins the telephone and power lines run beside the road: no crowns in them
  const start = world.startPose ? world.startPose().position : null;
  const nearYard = (x, z) => world.fields.yard(x, z) < 6;
  // the way out of the wood: down the slope of its "woodness"
  const wayOut = (x, z, w) => {
    const gx = world.fields.wood(x + 7, z) - w;
    const gz = world.fields.wood(x, z + 7) - w;
    const l = Math.hypot(gx, gz) || 1;
    return [-gx / l, -gz / l];
  };

  if (wild) {
    // woods, tree by tree
    const inner = 1700;
    const forest = (x0, x1, z0, z1, spacing, far) => {
      for (let gz = z0; gz < z1; gz += spacing) {
        for (let gx = x0; gx < x1; gx += spacing) {
          const x = gx + rand() * spacing;
          const z = gz + rand() * spacing;
          const r = Math.max(Math.abs(x), Math.abs(z));
          if (far ? r < inner : r >= inner) continue;
          const w = world.fields.wood(x, z);
          if (w <= 0.012) continue;
          let out = wayOut(x, z, w);
          if (!far) {
            const rd = roadDistance(x, z);
            if (rd < 9.5 || nearYard(x, z) || taken(x, z, 3)) continue;
            const mix = fbm(x / 170, z / 170, 2);
            const edge = w < 0.055 || rd < 22;
            const inside = Math.min(sstep(0.02, 0.1, w), sstep(11, 26, rd));
            if (rd < 26) {
              // where the road cuts through, the way out is towards it
              const dx = world.road.x[q.i] - x;
              const dz = world.road.z[q.i] - z;
              const l = Math.hypot(dx, dz) || 1;
              out = [dx / l, dz / l];
            }
            const o = { interior: inside, out };
            if (rd < 13 || (edge && rand() < 0.5)) {
              put(x, z, V.BUSH, 0.8 + rand() * 0.7, { interior: inside * 0.5, out });
            } else if (edge && rand() < 0.4) {
              put(x, z, V.LIME, 0.55 + rand() * 0.3, o);
            } else if (rand() < 0.5 + mix * 2.2) {
              // bare-trunked spruce inside the forest, boughs down to the ground at its edge
              put(x, z, (edge ? V.SPRUCE + 1 : V.SPRUCE) + (rand() < 0.5 ? 4 : 0), 0.8 + rand() * 0.4, { ...o, exact: true });
            } else {
              put(x, z, V.BEECH, 0.8 + rand() * 0.35, o);
            }
          } else {
            const mix = fbm(x / 400, z / 400, 2);
            const inside = sstep(0.02, 0.1, w);
            const spruce = rand() < 0.55 + mix * 2;
            const kind = spruce ? (inside < 0.5 ? V.SPRUCE + 1 : V.SPRUCE) + (rand() < 0.5 ? 4 : 0) : V.BEECH + (rand() < 0.5 ? 1 : 0);
            put(x, z, kind, 1.0 + rand() * 0.45, { interior: inside, out, exact: true });
          }
        }
      }
    };
    forest(-inner, inner, -inner, inner, 6.8, false);
    const half = WORLD.size / 2;
    forest(-half, half, -half, half, 11, true);

    // Outside the woods: hedgerows and rows of trees along some of the fields' borders, a loose row
    // beside the road here and there, single trees and small groups in the fields. All of them keep
    // clear of the road and of the farm, which plants its own.
    const hedges = makeNoise(515).fbm;
    const open = (x, z, clear, yard) => {
      world.fields.at(x, z, f);
      if (f.type === FIELD.WOOD || f.type === FIELD.YARD) return false;
      return world.fields.yard(x, z) >= yard && roadDistance(x, z) >= clear && !taken(x, z, 4);
    };
    const border = (x0, x1, z0, z1, step, width, skip) => {
      for (let gz = z0; gz < z1; gz += step) {
        for (let gx = x0; gx < x1; gx += step) {
          const x = gx + rand() * step;
          const z = gz + rand() * step;
          if (skip && Math.max(Math.abs(x), Math.abs(z)) < skip) continue;
          // stretches of border with something growing on them, a few hundred metres long
          const h = hedges(x / 240 + 31, z / 240 - 17, 2);
          if (h < -0.03) continue;
          world.fields.at(x, z, f);
          if (f.type === FIELD.WOOD || f.type === FIELD.YARD || f.edge > width) continue;
          if (world.fields.yard(x, z) < 60 || roadDistance(x, z) < 12 || taken(x, z, 4)) continue;
          // a row of trees, a hedge with trees in it, or bushes only
          const kind = hedges(x / 420 - 9, z / 420 + 55, 2);
          const pick = rand();
          if (kind > 0.06) {
            if (pick < 0.5) put(x, z, V.LIME, 0.7 + rand() * 0.45);
            else if (pick < 0.62) put(x, z, V.BUSH, 0.8 + rand() * 0.6);
          } else if (kind > -0.05) {
            if (pick < 0.5) put(x, z, V.BUSH, 0.9 + rand() * 0.9);
            else if (pick < 0.8) put(x, z, V.LIME, 0.4 + rand() * 0.3);
            else if (pick < 0.9) put(x, z, V.LIME, 0.75 + rand() * 0.4);
          } else if (pick < 0.7) put(x, z, V.BUSH, 0.8 + rand() * 1.0);
        }
      }
    };
    border(-inner, inner, -inner, inner, 7, 2.4, 0);
    border(-half, half, -half, half, 14, 4.5, inner);

    // beside the road
    const road = world.road;
    if (road.x && road.length) {
      const spacing = road.length / road.x.length;
      const every = Math.max(Math.round(15 / spacing), 1);
      for (let i = 0; i < road.x.length; i += every) {
        const along = i * spacing;
        const here = hedges(along / 330 + 3.3, 71.7, 2);
        if (here < 0.03 || rand() < 0.25) continue;
        const j = (i + 1) % road.x.length;
        const tx = road.x[j] - road.x[i];
        const tz = road.z[j] - road.z[i];
        const l = Math.hypot(tx, tz) || 1;
        // one side per stretch, now and then both
        const side = hedges(along / 330 + 40.1, 12.3, 2) > 0 ? 1 : -1;
        for (const sgn of here > 0.12 ? [side, -side] : [side]) {
          if (start && Math.hypot(road.x[i] - start.x, road.z[i] - start.z) < 140) continue;
          const off = sgn * (13.5 + rand() * 2.5);
          const x = road.x[i] - (tz / l) * off + (tx / l) * (rand() - 0.5) * 4;
          const z = road.z[i] + (tx / l) * off + (tz / l) * (rand() - 0.5) * 4;
          if (!open(x, z, 13, 45)) continue;
          if (rand() < 0.72) put(x, z, V.LIME, 0.72 + rand() * 0.4);
          else put(x, z, V.APPLE, 0.95 + rand() * 0.3);
        }
      }
    }

    // single trees and small groups in the fields
    const single = (tries, span, share, skip) => {
      for (let i = 0; i < tries; i++) {
        const x = (rand() - 0.5) * span;
        const z = (rand() - 0.5) * span;
        if (rand() > share || (skip && Math.max(Math.abs(x), Math.abs(z)) < skip)) continue;
        if (!open(x, z, 12, 90)) continue;
        const pick = rand();
        const kind = pick < 0.6 ? V.LIME : pick < 0.85 ? V.APPLE : V.BUSH;
        const big = kind === V.LIME ? 0.75 + rand() * 0.5 : 0.9 + rand() * 0.35;
        put(x, z, kind, big);
        // company
        const more = rand() < 0.4 ? 1 + Math.floor(rand() * 3) : 0;
        for (let k = 0; k < more; k++) {
          const a = rand() * 6.283;
          const d = 5 + rand() * 9;
          const cx = x + Math.cos(a) * d;
          const cz = z + Math.sin(a) * d;
          if (open(cx, cz, 12, 90)) put(cx, cz, rand() < 0.35 ? V.BUSH : kind, big * (0.6 + rand() * 0.45));
        }
      }
    };
    single(2600, 2 * 1450, 0.08, 0);
    single(9000, WORLD.size, 0.05, 1450);
  }

  for (const t of extra) {
    const model = t.model ?? V[t.species] + (t.second ? 1 : 0);
    put(t.x, t.z, model, t.scale ?? 1, { interior: t.interior ?? 0, out: t.out ?? null, exact: true });
    if (t.turn !== undefined) {
      const tree = trees[trees.length - 1];
      tree.turn = t.turn;
      tree.cos = Math.cos(t.turn * Math.PI * 2);
      tree.sin = Math.sin(t.turn * Math.PI * 2);
    }
  }
  // More hedges: bushes behind the fences along stretches of the road, and along more of the fields'
  // borders. They were added after everything above and throw their own dice, so that no tree planted
  // before them stands anywhere else than it did; and they are bushes only, which stop no car.
  if (wild) {
    const dice = rng(9091);
    const hedges = makeNoise(515).fbm;
    const road = world.road;
    // (the start as it is known here: `start` above is asked for before the world has set it)
    const begin = { x: START_NEAR[0], z: START_NEAR[1] };
    const free = (x, z, clear) => {
      world.fields.at(x, z, f);
      if (f.type === FIELD.WOOD || f.type === FIELD.YARD) return false;
      return world.fields.yard(x, z) >= 50 && roadDistance(x, z) >= clear && !taken(x, z, 4);
    };
    if (road.x && road.length) {
      const spacing = road.length / road.x.length;
      const every = Math.max(Math.round(3.2 / spacing), 1);
      for (let i = 0; i < road.x.length; i += every) {
        const along = i * spacing;
        const j = (i + 1) % road.x.length;
        const tx = road.x[j] - road.x[i];
        const tz = road.z[j] - road.z[i];
        const l = Math.hypot(tx, tz) || 1;
        for (const side of [1, -1]) {
          // a hedge runs for a hundred metres or two, then the view is open again
          const here = hedges(along / 190 + (side > 0 ? 17.3 : 61.9), 33.3 + side * 9.1, 2);
          const gap = dice() < 0.14;
          const off = side * (10.0 + dice() * 1.3);
          const shift = (dice() - 0.5) * 2;
          const size = dice();
          const tall = dice() < 0.22;
          const thin = dice();
          if (here < 0.13 || gap) continue;
          if (Math.hypot(road.x[i] - begin.x, road.z[i] - begin.z) < 170) continue;
          const x = road.x[i] - (tz / l) * off + (tx / l) * shift;
          const z = road.z[i] + (tx / l) * off + (tz / l) * shift;
          // (thinner towards the ends of a stretch)
          if (!free(x, z, 9.6) || thin > (here - 0.13) * 14 + 0.35) continue;
          // low shrubs for the most part, a hazel standing out of them now and then
          put(x, z, tall ? V.BUSH : V.BUSH + 1, tall ? 0.86 + size * 0.3 : 0.6 + size * 0.42, { exact: true }, dice);
        }
      }
      // and where there is no hedge, a low shrub has come up in the fence now and then: hawthorn or
      // sloe that the mower cannot reach, knee-high to head-high, often two or three together
      const fence = rng(9092);
      const stride = Math.max(Math.round(7 / spacing), 1);
      for (let i = 0; i < road.x.length; i += stride) {
        const j = (i + 1) % road.x.length;
        const tx = road.x[j] - road.x[i];
        const tz = road.z[j] - road.z[i];
        const l = Math.hypot(tx, tz) || 1;
        for (const side of [1, -1]) {
          const here = hedges((i * spacing) / 190 + (side > 0 ? 17.3 : 61.9), 33.3 + side * 9.1, 2);
          const chance = fence();
          const company = 1 + Math.floor(fence() * 2.6);
          const at = (fence() - 0.5) * 6;
          const sizes = [fence(), fence(), fence()];
          const gaps = [fence(), fence(), fence()];
          if (chance > 0.2 || here >= 0.1) continue;
          if (Math.hypot(road.x[i] - begin.x, road.z[i] - begin.z) < 30) continue;
          let along = at;
          for (let k = 0; k < company; k++) {
            const off = side * (8.35 + gaps[k] * 0.5);
            const x = road.x[i] - (tz / l) * off + (tx / l) * along;
            const z = road.z[i] + (tx / l) * off + (tz / l) * along;
            const scale = (k === 0 ? 0.36 : 0.26) + sizes[k] * 0.22;
            if (free(x, z, 8.2)) put(x, z, V.BUSH + 1, scale, { exact: true }, fence);
            along += 0.9 + gaps[k] * 1.3;
          }
        }
      }
      // The start, as the title's camera sees it (from the verge, across the road and the car's nose):
      // one such clump in the fence over there, to the right of the car.
      {
        const q0 = {};
        if (road.nearest(begin.x, begin.z, q0)) {
          const i = q0.i;
          const j = (i + 1) % road.x.length;
          const tx = road.x[j] - road.x[i];
          const tz = road.z[j] - road.z[i];
          const l = Math.hypot(tx, tz) || 1;
          // (the car stands to the right of the centre line as the road runs; the clump is on its left)
          for (const [across, along, scale] of [[8.65, -0.7, 0.43], [8.45, -1.9, 0.28]]) {
            const x = road.x[i] - (tz / l) * -across + (tx / l) * along;
            const z = road.z[i] + (tx / l) * -across + (tz / l) * along;
            put(x, z, V.BUSH + 1, scale, { exact: true }, fence);
          }
        }
      }
    }
    const inner = 1700;
    const half = WORLD.size / 2;
    const border = (x0, x1, z0, z1, step, width, skip) => {
      for (let gz = z0; gz < z1; gz += step) {
        for (let gx = x0; gx < x1; gx += step) {
          const x = gx + dice() * step;
          const z = gz + dice() * step;
          const pick = dice();
          const scale = 0.8 + dice() * 1.0;
          if (skip && Math.max(Math.abs(x), Math.abs(z)) < skip) continue;
          const h = hedges(x / 260 + 77.7, z / 260 + 5.3, 2);
          if (h < 0.04) continue;
          world.fields.at(x, z, f);
          if (f.type === FIELD.WOOD || f.type === FIELD.YARD || f.edge > width) continue;
          if (world.fields.yard(x, z) < 60 || roadDistance(x, z) < 12 || taken(x, z, 4)) continue;
          if (Math.hypot(x - begin.x, z - begin.z) < 60) continue;
          if (pick < 0.8) put(x, z, V.BUSH, scale, {}, dice);
        }
      }
    };
    border(-inner, inner, -inner, inner, 4.5, 2.2, 0);
    border(-half, half, -half, half, 12, 4.5, inner);
  }
  plant.ms = Math.round(performance.now() - started);
  return trees;
}

// --- the forest ---------------------------------------------------------------------------------

const _frustum = new THREE.Frustum();
const _m = new THREE.Matrix4();
const _sphere = new THREE.Sphere();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class Forest {
  /**
   * @param world  World (heights, fields, road; its `shadows` are looked up while drawing)
   * @param extra  hand-placed trees: [{ x, z, species: 'LIME' | 'BEECH' | 'APPLE' | 'SPRUCE' | 'BUSH', scale, second }]
   *               (`second` picks the other of the species' two models)
   * @param options { wild: false leaves out everything but `extra`; lod: 'near' | 'far' | 'picture' shows one version everywhere }
   * `ready` resolves once the pictures are loaded and the trees stand.
   */
  constructor(world, renderer, extra = [], options = {}) {
    this.world = world;
    this.group = new THREE.Group();
    this.group.name = 'forest';
    this.range = 85;
    this.force = options.lod || null;
    this.trees = plant(world, extra, options.wild !== false);
    this.plantMs = plant.ms;
    this.trunkGrid = new Map();
    this.last = new THREE.Vector3(1e9, 0, 1e9);
    this.sun = new THREE.Vector3();
    this.candidates = [];
    this.sets = [];
    this.geomMaps = 0;
    this.smallMap = 0;
    this.stats = { near: 0, far: 0, shadow: 0 };
    this.setRange(this.range);
    this.ready = loadTreeKit(renderer).then((kit) => this.build(kit));
  }

  build(kit) {
    this.kit = kit;
    const trees = this.trees;
    const models = kit.models;
    for (const t of trees) {
      const m = models[t.model];
      t.height = m.height * t.scale;
      t.reach = Math.hypot(m.radius, m.height / 2) * t.scale; // radius of a sphere around its middle that holds it
    }

    // the pictures, in batches
    const quad = new THREE.BufferGeometry();
    quad.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    quad.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
    quad.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    quad.setIndex([0, 1, 2, 0, 2, 3]);
    const cells = new Map();
    const half = WORLD.size / 2;
    const clampCell = (v) => Math.min(Math.max(Math.floor((v + half) / CELL), 0), GRID - 1);
    trees.forEach((t, i) => {
      const key = clampCell(t.x) + clampCell(t.z) * GRID;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(i);
    });
    this.cells = cells;
    const restore = () => {
      TREE_UNIFORMS.uLod.value.x = this.lodStart;
    };
    for (const [key, list] of cells) {
      const a = new Float32Array(list.length * 4);
      const b = new Uint8Array(list.length * 4);
      const c = new Int8Array(list.length * 2);
      let lo = Infinity;
      let hi = -Infinity;
      let reach = 0;
      list.forEach((ti, k) => {
        const t = trees[ti];
        a.set([t.x, t.y, t.z, t.scale], k * 4);
        b.set([t.turn * 255, t.model, t.tint * 255, t.interior * 255], k * 4);
        c.set([Math.round(t.ox * 127), Math.round(t.oz * 127)], k * 2);
        lo = Math.min(lo, t.y);
        hi = Math.max(hi, t.y + t.height);
        reach = Math.max(reach, t.reach);
      });
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', quad.attributes.position);
      g.setAttribute('normal', quad.attributes.normal);
      g.setAttribute('uv', quad.attributes.uv);
      g.setIndex(quad.index);
      g.setAttribute('aTree', new THREE.InstancedBufferAttribute(a, 4));
      g.setAttribute('aTreeB', new THREE.InstancedBufferAttribute(b, 4, true));
      g.setAttribute('aTreeC', new THREE.InstancedBufferAttribute(c, 2, true));
      g.instanceCount = list.length;
      const cx = ((key % GRID) + 0.5) * CELL - half;
      const cz = (Math.floor(key / GRID) + 0.5) * CELL - half;
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, (lo + hi) / 2, cz), Math.hypot(CELL * 0.71, (hi - lo) / 2) + reach);
      const mesh = new THREE.Mesh(g, kit.impostors.material);
      mesh.customDepthMaterial = kit.impostors.depthMaterial;
      mesh.matrixAutoUpdate = false;
      mesh.castShadow = true;
      // A picture stands in the plane of its own shadow (which is turned to the sun), so the shadow maps
      // would darken half of it; it guesses its shade itself (selfShade and woodLight in veg-trees.js).
      // (Until now this was `true` and worked only because the quad's normal of zero length made the
      // shadow lookup undefined on the graphics cards tried; said plainly it does not depend on that.)
      mesh.receiveShadow = false;
      // other views than the main one (the car's mirror image of the world) get pictures only
      mesh.onBeforeRender = (renderer, scene, camera) => {
        this.noteTarget(renderer);
        if (camera !== this.camera) TREE_UNIFORMS.uLod.value.x = -1e4;
      };
      mesh.onAfterRender = restore;
      this.group.add(mesh);
    }

    // the models: per model its two versions, and for the shadows the further one (in the map around
    // the camera) and a plainer one (in the wider maps)
    this.sets = models.map((model, i) => {
      const make = (lod, capacity, shadow) => {
        const geo = lod === 2 ? model.cast : lod ? model.far : model.near;
        const leaves = new THREE.InstancedMesh(geo.leaves, kit.leafMaterial(i, Math.min(lod, 1)), capacity);
        const bark = new THREE.InstancedMesh(geo.bark, kit.barkMaterial(i), capacity);
        const set = { leaves, bark, count: 0, capacity };
        bark.instanceMatrix = leaves.instanceMatrix;
        leaves.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        if (shadow) {
          leaves.customDepthMaterial = lod === 1 ? kit.leafDepthTurn : kit.leafDepth;
          bark.customDepthMaterial = kit.barkDepth;
        } else {
          // what the shaders need to know of each tree; both parts read the same numbers
          set.inst = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
          set.out = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
          set.inst.setUsage(THREE.DynamicDrawUsage);
          set.out.setUsage(THREE.DynamicDrawUsage);
        }
        for (const m of [leaves, bark]) {
          m.count = 0;
          m.visible = false;
          m.frustumCulled = false;
          m.castShadow = shadow;
          m.receiveShadow = true;
          m.matrixAutoUpdate = false;
          if (shadow) {
            // drawn into the shadow maps only: as many as the map in question needs
            m.onBeforeShadow = (renderer, object, camera, shadowCamera) => {
              m.count = this.shadowCount(set, shadowCamera, lod === 1);
            };
            m.onBeforeRender = () => {
              m.count = 0;
            };
          } else {
            m.onBeforeRender = (renderer, scene, camera) => {
              this.noteTarget(renderer);
              m.count = camera === this.camera ? set.count : 0;
            };
          }
          this.group.add(m);
        }
        return set;
      };
      const near = make(0, CAPACITY[0], false);
      const far = make(1, CAPACITY[1], false);
      const fine = make(1, CAPACITY[2], true);
      const shadow = make(2, CAPACITY[3], true);
      // the per-tree numbers live on the geometry; the shadow version shares the further one's and does not read them
      for (const [set, geo] of [[near, model.near], [far, model.far]]) {
        for (const g of [geo.leaves, geo.bark]) {
          g.setAttribute('aInst', set.inst);
          g.setAttribute('aOut', set.out);
        }
      }
      return { near, far, fine, shadow, nearReach: NEAR_REACH[i] ?? 1 };
    });

    // for collisions: trunks in a coarse grid
    trees.forEach((t, i) => {
      if (t.model === V.BUSH || t.model === V.BUSH + 1) return;
      if (Math.max(Math.abs(t.x), Math.abs(t.z)) > 1750) return;
      t.trunk = models[t.model].trunkRadius * t.scale;
      const key = Math.floor(t.x / 16) * 4096 + Math.floor(t.z / 16);
      if (!this.trunkGrid.has(key)) this.trunkGrid.set(key, []);
      this.trunkGrid.get(key).push(i);
    });
    this.setRange(this.range);
    return this;
  }

  /** Is the picture being drawn multisampled? Cross-fades are smoother then. */
  noteTarget(renderer) {
    const target = renderer.getRenderTarget();
    TREE_UNIFORMS.uMsaa.value = target && target.samples > 0 ? 1 : 0;
  }

  /** How far away models are drawn before the pictures take over. */
  setRange(metres) {
    this.range = metres;
    this.nearEnd = Math.min(Math.max(metres * 0.42, 24), 52);
    if (this.force === 'near') this.nearEnd = metres;
    if (this.force === 'far') this.nearEnd = 0;
    this.lodStart = this.force === 'picture' ? -1e4 : metres;
    TREE_UNIFORMS.uLod.value.set(this.lodStart, 12);
    this.last.set(1e9, 0, 1e9);
  }

  /** Call fn(tree) for every trunk near (x, z). */
  trunksNear(x, z, fn) {
    const cx = Math.floor(x / 16);
    const cz = Math.floor(z / 16);
    for (let j = cz - 1; j <= cz + 1; j++) {
      for (let i = cx - 1; i <= cx + 1; i++) {
        const list = this.trunkGrid.get(i * 4096 + j);
        if (list) for (const k of list) fn(this.trees[k]);
      }
    }
  }

  /** How many of a model's shadow casters the map of `shadowCamera` needs; `fine`: of the better version. */
  shadowCount(set, shadowCamera, fine) {
    const r = shadowCamera.right;
    if (r > this.geomMaps) return 0;
    const small = r <= this.smallMap;
    return fine === small ? set.count : 0;
  }

  /** Write tree `t` as instance `n` of a mesh. */
  static place(mesh, n, t) {
    const a = mesh.instanceMatrix.array;
    const o = n * 16;
    const s = t.scale;
    a[o] = s * t.cos;
    a[o + 1] = 0;
    a[o + 2] = -s * t.sin;
    a[o + 3] = 0;
    a[o + 4] = 0;
    a[o + 5] = s;
    a[o + 6] = 0;
    a[o + 7] = 0;
    a[o + 8] = s * t.sin;
    a[o + 9] = 0;
    a[o + 10] = s * t.cos;
    a[o + 11] = 0;
    a[o + 12] = t.x;
    a[o + 13] = t.y;
    a[o + 14] = t.z;
    a[o + 15] = 1;
  }

  /** The trees around the camera, and of those the ones that cast shadows as models. */
  gather(cam) {
    const reach = this.force === 'picture' ? 0 : this.range + 14;
    const half = WORLD.size / 2;
    const list = this.candidates;
    list.length = 0;
    const c0x = Math.max(Math.floor((cam.x - reach + half) / CELL), 0);
    const c1x = Math.min(Math.floor((cam.x + reach + half) / CELL), GRID - 1);
    const c0z = Math.max(Math.floor((cam.z - reach + half) / CELL), 0);
    const c1z = Math.min(Math.floor((cam.z + reach + half) / CELL), GRID - 1);
    for (let cz = c0z; cz <= c1z; cz++) {
      for (let cx = c0x; cx <= c1x; cx++) {
        const cell = this.cells.get(cx + cz * GRID);
        if (!cell) continue;
        for (const ti of cell) {
          const t = this.trees[ti];
          const dx = t.x - cam.x;
          const dz = t.z - cam.z;
          if (dx * dx + dz * dz < reach * reach) list.push(t);
        }
      }
    }

    // Which shadow maps hold the models: those drawn every frame, and slower ones if they are not much
    // larger than the models' range. The smallest map needs only the trees that can shade its patch.
    const levels = (this.world.shadows && this.world.shadows.levels) || [];
    let geomMaps = 0;
    let smallMap = 0;
    let n = 0;
    for (const l of levels) {
      if (l.every && l.radius > this.range * 2.5) continue;
      geomMaps = Math.max(geomMaps, l.radius);
      if (n++ === 0) smallMap = l.radius;
    }
    if (n < 2) smallMap = 0;
    this.geomMaps = geomMaps + 1;
    this.smallMap = smallMap + 0.5;
    TREE_UNIFORMS.uGeomMaps.value = this.geomMaps;
    TREE_UNIFORMS.uCoarse.value = n < 2 ? 1 : 0;
    // the patch of the smallest map lies up to 0.62 of its radius ahead of the camera
    const box = smallMap * 1.62 + 8;
    _right.crossVectors(UP, SUN_DIRECTION).normalize();
    _up.crossVectors(SUN_DIRECTION, _right).normalize();
    for (const s of this.sets) s.shadow.count = s.fine.count = 0;
    const range = this.range + 8;
    for (const t of list) {
      const dx = t.x - cam.x;
      const dy = t.y + t.height / 2 - cam.y;
      const dz = t.z - cam.z;
      const r = range * (1 - DEEP_SOONER * t.interior);
      if (dx * dx + dz * dz > r * r) continue;
      const sets = this.sets[t.model];
      if (sets.shadow.count < sets.shadow.capacity) Forest.place(sets.shadow.leaves, sets.shadow.count++, t);
      const first = smallMap > 0 && Math.abs(dx * _right.x + dy * _right.y + dz * _right.z) < box + t.reach && Math.abs(dx * _up.x + dy * _up.y + dz * _up.z) < box + t.reach;
      if (first && sets.fine.count < sets.fine.capacity) Forest.place(sets.fine.leaves, sets.fine.count++, t);
    }
    let total = 0;
    for (const s of this.sets) {
      for (const set of [s.fine, s.shadow]) {
        total += set.count;
        set.leaves.instanceMatrix.needsUpdate = true;
        set.leaves.visible = set.bark.visible = set.count > 0;
      }
    }
    this.stats.shadow = total;
  }

  update(camera, time) {
    TREE_UNIFORMS.uTime.value = time;
    if (!this.kit) return;
    const cam = camera.position;
    this.camera = camera;
    TREE_UNIFORMS.uEye.value.copy(cam);
    const levels = this.world.shadows ? this.world.shadows.levels : null;
    if (Math.hypot(cam.x - this.last.x, cam.z - this.last.z) > 5 || this.sun.distanceToSquared(SUN_DIRECTION) > 1e-6 || levels !== this.levels) {
      this.last.copy(cam);
      this.sun.copy(SUN_DIRECTION);
      this.levels = levels;
      this.gather(cam);
    }

    // of the trees around, the ones in view: which version, and how much of it
    camera.updateMatrixWorld();
    _m.copy(camera.matrixWorld).invert();
    _frustum.setFromProjectionMatrix(_m.premultiply(camera.projectionMatrix));
    for (const s of this.sets) s.near.count = s.far.count = 0;
    const { range, nearEnd, force } = this;
    const lodBand = TREE_UNIFORMS.uLod.value.y;
    const smooth = (a, b, v) => {
      const k = Math.min(Math.max((v - a) / (b - a), 0), 1);
      return k * k * (3 - 2 * k);
    };
    const write = (set, t, fade) => {
      const n = set.count;
      if (n >= set.capacity) return;
      Forest.place(set.leaves, n, t);
      const a = set.inst.array;
      a[n * 4] = t.interior;
      a[n * 4 + 1] = t.tint;
      a[n * 4 + 2] = 0;
      a[n * 4 + 3] = fade;
      set.out.array[n * 2] = t.ox;
      set.out.array[n * 2 + 1] = t.oz;
      set.count = n + 1;
    };
    for (const t of this.candidates) {
      const dx = t.x - cam.x;
      const dy = t.y - cam.y;
      const dz = t.z - cam.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d >= range && !force) continue;
      _sphere.center.set(t.x, t.y + t.height / 2, t.z);
      _sphere.radius = t.reach;
      if (!_frustum.intersectsSphere(_sphere)) continue;
      const set = this.sets[t.model];
      // one version is whole while the other comes or goes, so that nothing shows through in between
      if (force) write(force === 'near' ? set.near : set.far, t, 1);
      else {
        const reach = range * (1 - DEEP_SOONER * t.interior);
        if (d > reach) continue;
        const end = Math.min(nearEnd * set.nearReach * (1 - 0.4 * t.interior), reach - lodBand);
        if (d < end) write(set.near, t, 1 - smooth(end - BAND / 2, end, d));
        if (d > end - BAND) write(set.far, t, Math.min(smooth(end - BAND, end - BAND / 2, d), 1 - smooth(reach - lodBand / 2, reach, d)));
      }
    }
    let near = 0;
    let far = 0;
    for (const s of this.sets) {
      for (const set of [s.near, s.far]) {
        set.leaves.visible = set.bark.visible = set.count > 0;
        if (!set.count) continue;
        set.leaves.instanceMatrix.needsUpdate = true;
        set.inst.needsUpdate = true;
        set.out.needsUpdate = true;
      }
      near += s.near.count;
      far += s.far.count;
    }
    this.stats.near = near;
    this.stats.far = far;
  }
}
