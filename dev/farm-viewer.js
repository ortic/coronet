// Development viewer for the farm, on the shared stage (see stage.js for the camera and sky parameters):
//   farm.html?part=farm        the whole yard as the game builds it, on flat ground (default)
//   farm.html?part=swatches    one board of every finish
//   farm.html?part=<name>      a single thing: house, barn, granary, shed, fountain, ... (see PARTS in farm.js)
//   &at=x,z                    what the camera's target is measured from, in farm coordinates (default: the house)
//   &size=512                  pixels of the texture arrays     &noocc=1  without the baked sky visibility
import { THREE } from '../src/three.js';
import { makeStage, query as q, num } from './stage.js';
import { Kit, V } from '../src/world/buildkit.js';
import { loadFarmMaterials, loadOcclusion, FARM_UNIFORMS } from '../src/world/buildtex.js';

const log = document.getElementById('log');
const part = q.get('part') || 'farm';
const t0 = performance.now();

if (part === 'atlas') {
  // the painted leaves and flowers, flat, on a ground that shows what is cut away
  const { makeLeafAtlas } = await import('../src/world/build-leaves.js');
  const canvas = makeLeafAtlas().userData.canvas;
  document.getElementById('c').remove();
  canvas.style.cssText = 'height:100vh;background:repeating-conic-gradient(#888 0% 25%, #666 0% 50%) 0 0/32px 32px';
  document.body.appendChild(canvas);
  log.remove();
  window.__ready = true;
  await new Promise(() => {});
}
const stage = await makeStage(document.getElementById('c'), { shadowRadius: [num('sr0', 14), num('sr1', 70)] });

if (part === 'swatches') {
  const { finishes, materials } = await loadFarmMaterials({ size: num('size', 1024) });
  const kit = new Kit(finishes);
  const names = Object.keys(finishes).filter((n) => (finishes[n].mesh || 'surface') === 'surface');
  kit.place(0, 0, 0, 0, () => {
    names.forEach((name, i) => {
      const x = (i % 8) * 2.3 - 8;
      const z = -Math.floor(i / 8) * 3.2;
      kit.box(name, x, 0, z, x + 2, 2, z + 0.3, {});
      kit.lathe(name, x + 1, 2, z + 0.15, [[0.3, 0], [0.3, 0.5], [0.18, 0.7]], 16, {});
      kit.beam(name, V(x + 0.2, 0.1, z - 0.8), V(x + 1.8, 0.1, z - 0.8), 0.2, 0.2, {});
    });
  });
  stage.floor.add(kit.build(materials));
  log.textContent = names.join(' ');
} else {
  const { buildFarm, SITE } = await import('../src/world/farm.js');
  const at = (q.get('at') || `${SITE.house.x},${SITE.house.z}`).split(',').map(Number);
  // a world that is flat, with the few things the farm asks of it
  const { Fields } = await import('../src/world/fields.js');
  const { Road } = await import('../src/world/road.js');
  const { ROAD_POINTS } = await import('../src/world/layout.js');
  const flat = () => 0;
  const world = {
    renderer: stage.renderer,
    heightfield: { heightAt: flat },
    heightAt: flat,
    fields: new Fields(),
    road: new Road(ROAD_POINTS, flat),
    viewer: true,
  };
  const farm = await buildFarm(world, { only: part === 'farm' ? null : part, size: num('size', 1024), occlusion: false });
  const holder = new THREE.Group();
  holder.position.set(-at[0], 0, -at[1]);
  holder.add(farm.group);
  stage.floor.add(holder);
  if (!q.has('noocc')) await loadOcclusion(new THREE.Vector3(-at[0], -0.17, -at[1])); // baked on the real land, which lies about 0.17 m above the stage's floor here
  window.farm = farm;
  let tris = 0;
  let meshes = 0;
  farm.group.traverse((o) => {
    if (o.isMesh) {
      meshes++;
      tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1);
    }
  });
  log.textContent = `${part}: ${meshes} meshes, ${Math.round(tris)} triangles, ${farm.colliders.length} colliders, built in ${(performance.now() - t0).toFixed(0)} ms`;
  console.log(log.textContent);
}
if (q.has('nolog')) log.remove();
stage.onFrame = (dt, t) => {
  FARM_UNIFORMS.uFarmTime.value = t;
};
stage.start();
