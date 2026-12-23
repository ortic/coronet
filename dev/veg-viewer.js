// Development viewer for the plants, on the shared stage (see stage.js for the view parameters).
//   veg.html?set=one&tree=lime&second=1      one tree (lime, beech, apple, spruce, spruceEdge, bush, shrub)
//   veg.html?set=row                         one of each kind, 16 m apart along x
//   veg.html?set=wood&size=70                a block of forest, 70 m square, with a clearing-side edge
//   &lod=near|far|picture                    show one version of the models everywhere
//   &range=85                                the distance at which pictures take over
//   &shadow=14,80                            radii of the sun's shadow maps
//   &scale=1 &t=3 (time, s, for the wind)
import { makeStage, query as q, num } from './stage.js';
import { GROUND_UNIFORMS } from '../src/world/ground.js';
import { Forest } from '../src/world/forest.js';
import { MODELS } from '../src/world/veg-trees.js';
import { rng } from '../src/world/noise.js';

const radii = (q.get('shadow') || '14,80').split(',').map(Number);
const stage = await makeStage(document.getElementById('c'), { shadowRadius: radii });
GROUND_UNIFORMS.uShadowReach.value = stage.shadows.reach;

const GROUND = 520;
const world = {
  heightfield: { heightAt: () => GROUND },
  fields: { wood: () => -1, yard: () => 99, at: (x, z, f) => Object.assign(f, { type: 0, edge: 50 }) },
  road: { nearest: () => null },
  shadows: stage.shadows,
};

const modelOf = (name, second) => {
  const first = MODELS.findIndex(([species]) => species === name);
  const other = MODELS.findIndex(([species], i) => species === name && i > first);
  return second && other >= 0 ? other : first;
};

const set = q.get('set') || 'one';
const trees = [];
if (set === 'one') {
  trees.push({ x: 0, z: 0, model: modelOf(q.get('tree') || 'lime', q.has('second')), scale: num('scale', 1), turn: num('turn', 0.1) });
} else if (set === 'row') {
  ['lime', 'beech', 'apple', 'spruce', 'spruceEdge', 'bush', 'shrub'].forEach((name, i) => {
    trees.push({ x: (i - 3) * 16, z: 0, model: modelOf(name, q.has('second')), scale: 1, turn: 0.13 * i });
  });
} else if (set === 'wood') {
  // forest to the north (-z) of the origin, its edge along z = 0
  const rand = rng(7);
  const size = num('size', 70);
  for (let gz = -size; gz < 0; gz += 6.8) {
    for (let gx = -size / 2; gx < size / 2; gx += 6.8) {
      const x = gx + rand() * 6.8;
      const z = gz + rand() * 6.8;
      const depth = Math.min(-z, x + size / 2, size / 2 - x, z + size);
      const interior = Math.min(Math.max((depth - 3) / 14, 0), 1);
      const out = -z < 20 ? [0, 1] : x < 0 ? [-1, 0] : [1, 0];
      const edge = depth < 7;
      let model;
      if (edge && rand() < 0.4) model = modelOf(rand() < 0.5 ? 'bush' : 'shrub');
      else if (rand() < 0.6) model = modelOf(edge ? 'spruceEdge' : 'spruce', rand() < 0.5);
      else model = modelOf('beech', rand() < 0.5);
      trees.push({ x, z, model, scale: 0.8 + rand() * 0.4, interior, out });
    }
  }
}

const forest = new Forest(world, stage.renderer, trees, { wild: false, lod: q.get('lod') });
await forest.ready;
forest.setRange(num('range', 85));
stage.scene.add(forest.group);
window.forest = forest;

let time = num('t', 3);
stage.onFrame = (dt) => {
  if (q.has('live')) time += dt;
  forest.update(stage.camera, time);
};
stage.start();
console.log('triangles per model (near, far, shadow): ' + forest.kit.models.map((m, i) => `${MODELS[i][0]} ${m.triangles.join('/')}`).join(', '));
console.log(`pictures: ${forest.kit.impostors.width} x ${forest.kit.impostors.height} at ${forest.kit.impostors.ppm} px/m`);
