// Development viewer for the car model, on the shared stage (see stage.js for the URL parameters):
//   car.html?az=35&el=10&dist=7&fov=35&ty=0.65&tz=0   &hide=name,name  &steer=0.3  &head=1 &tail=1 &brake=1  &wire=1
import { THREE } from '../src/three.js';
import { loadCarAsset } from '../src/car/loader.js';
import { createCarMaterials } from '../src/car/materials.js';
import { CarVisual } from '../src/car/car.js';
import { extendMaterial } from '../src/render/extend.js';
import { makeStage, query as q, num } from './stage.js';
import { Reflections } from '../src/game/reflections.js';

const stage = await makeStage(document.getElementById('c'));
const scene = stage.floor;

const materials = await createCarMaterials();
for (const m of Object.values(materials)) if (!(m.defines && 'USE_ATMOSPHERE' in m.defines)) extendMaterial(m, {}, 'car');
window.materials = materials;

loadCarAsset(q.get('asset') || '../assets/coronet.json').then((asset) => {
  const hide = (q.get('hide') || '').split(',');
  asset.meshes = asset.meshes.filter((m) => !hide.includes(m.name) && !hide.includes(m.material));
  const car = new CarVisual(asset, materials);
  window.car = car;
  scene.add(car.group);
  if (q.has('steer')) {
    car.setWheel(0, asset.dim.tireR, num('steer', 0), 0);
    car.setWheel(1, asset.dim.tireR, num('steer', 0), 0);
  }
  car.setLamps({ head: num('head', 0), tail: num('tail', 0), brake: num('brake', 0) });
  // the same mirror of the surroundings as in the game
  if (q.get('reflect') !== '0') {
    const reflections = new Reflections(stage.renderer, stage.scene, 256);
    for (const m of Object.values(materials)) {
      if (!('envMap' in m) || m.isMeshBasicMaterial) continue;
      m.envMap = reflections.texture;
      m.needsUpdate = true;
    }
    const focus = new THREE.Vector3(0, 520.75, 0);
    stage.onFrame = () => reflections.update(focus, [car.group], stage.sky);
  }
  if (q.has('wire')) car.group.traverse((o) => { if (o.isMesh) o.material = new THREE.MeshBasicMaterial({ color: 0x223344, wireframe: true }); });
  stage.start();
});
