// Development viewer for the landscape.
//   world.html?cam=x,y,z&look=x,y,z&fov=45          free camera (y is height above the ground at x,z)
//   world.html?view=title                           the title view at the start line
//   &sky=fair|veiled|evening &skip=farm,forest,grass,posts &tm=film|agx|aces|neutral &exp=1 &nocar=1 &t=120 (cloud time, s) &live=1
import { THREE } from '../src/three.js';
import { installAtmosphere, advanceClouds } from '../src/render/atmosphere.js';
import { installShadows } from '../src/render/shadows.js';
import { Pipeline } from '../src/render/pipeline.js';
import { World } from '../src/world/world.js';
import { loadCarAsset } from '../src/car/loader.js';
import { createCarMaterials } from '../src/car/materials.js';
import { CarVisual } from '../src/car/car.js';

const q = new URLSearchParams(location.search);
const num = (k, d) => (q.has(k) ? Number(q.get(k)) : d);
const vec = (k, d) => (q.has(k) ? q.get(k).split(',').map(Number) : d);
const log = document.getElementById('log');

installAtmosphere();
installShadows();
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NoToneMapping;

const t0 = performance.now();
const world = await World.create(
  renderer,
  async (label) => {
    log.textContent = label;
    await new Promise((r) => setTimeout(r, 0));
  },
  { sky: q.get('sky') || 'fair', skip: (q.get('skip') || '').split(',') },
);
window.world = world;
const scene = world.scene;
const camera = new THREE.PerspectiveCamera(num('fov', 45), innerWidth / innerHeight, 0.1, 9000);

const start = world.startPose();
let car = null;
if (!q.has('nocar')) {
  const asset = await loadCarAsset('../assets/coronet.json');
  car = new CarVisual(asset, await createCarMaterials());
  car.group.position.copy(start.position);
  car.group.rotation.y = start.heading;
  scene.add(car.group);
  window.car = car;
}

const focus = start.position.clone();
if (q.get('view') === 'title' || !q.has('cam')) {
  // the photograph's viewpoint: low, off the car's right front corner
  const local = new THREE.Vector3(-2.3, 0.86, 5.3).applyAxisAngle(new THREE.Vector3(0, 1, 0), start.heading);
  camera.position.copy(start.position).add(local);
  const look = new THREE.Vector3(0.15, 0.62, 0.6).applyAxisAngle(new THREE.Vector3(0, 1, 0), start.heading).add(start.position);
  camera.fov = num('fov', 40);
  camera.lookAt(look);
} else {
  const c = vec('cam');
  const l = vec('look', [c[0], 0, c[2] - 100]);
  camera.position.set(c[0], world.heightAt(c[0], c[2]) + c[1], c[2]);
  camera.lookAt(l[0], world.heightAt(l[0], l[2]) + l[1], l[2]);
  focus.copy(camera.position);
}
camera.updateProjectionMatrix();

advanceClouds(num('t', 0));
const pipeline = new Pipeline(renderer, scene, camera, { toneMap: q.get('tm') || 'film', exposure: num('exp', 1) * world.exposure, samples: num('aa', 4), bloom: !q.has('nobloom'), ao: !q.has('noao') });
log.textContent = `built in ${(performance.now() - t0).toFixed(0)} ms`;
if (q.has('nolog')) log.remove();

let frames = 0;
let last = performance.now();
function tick() {
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  world.update(camera, focus, q.has('live') ? dt : 0);
  pipeline.render(dt, now / 1000, 0);
  if (++frames === 4) {
    window.__ready = true;
    const i = renderer.info;
    console.log(`calls ${i.render.calls} tris ${i.render.triangles} geometries ${i.memory.geometries} textures ${i.memory.textures}`);
  }
  if (frames < 5 || q.has('live')) requestAnimationFrame(tick);
}
tick();
