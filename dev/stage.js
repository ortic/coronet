// A stage for the development viewers: the game's own sky, sun, shadows and camera
// processing around whatever is put on it, so that things look here as they will in the game.
//
//   const stage = await makeStage(canvas);          then stage.scene.add(...), stage.start()
//
// The view comes from the URL:
//   ?az=35&el=10&dist=7&fov=35&tx=0&ty=0.65&tz=0    orbit around a target (az = 0 looks along -z at it)
//   ?cx=..&cy=..&cz=..                              or a camera position outright
//   &sky=fair|veiled|evening  &sun=<degrees>        which sky, and where its sun stands (clockwise from -z)
//   &exp=1 &tm=film|aces|neutral &ao=0 &ground=asphalt|grass|none &live=1 (keep drawing)
import { THREE } from '../src/three.js';
import { installAtmosphere, SUN_DIRECTION, SUN_COLOUR, SUN, ATMOSPHERE_UNIFORMS } from '../src/render/atmosphere.js';
import { installShadows, SunShadows } from '../src/render/shadows.js';
import { extendMaterial } from '../src/render/extend.js';
import { Pipeline } from '../src/render/pipeline.js';
import { Sky, loadSky, SKIES } from '../src/world/sky.js';
import { makeDetailTexture } from '../src/world/textures.js';

export const query = new URLSearchParams(location.search);
export const num = (k, d) => (query.has(k) ? Number(query.get(k)) : d);

export async function makeStage(canvas, { shadowRadius = [6, 40] } = {}) {
  installAtmosphere();
  installShadows();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(1);
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x9db4cc, 0.00016);
  ATMOSPHERE_UNIFORMS.uCloudNoise.value = makeDetailTexture(256);

  const name = SKIES[query.get('sky')] ? query.get('sky') : 'fair';
  const data = await loadSky(name, { big: !query.has('smallsky'), maxTextureSize: renderer.capabilities.maxTextureSize });
  if (query.has('sun')) data.azimuth = num('sun', data.azimuth);
  const sky = new Sky();
  sky.set(data);
  scene.add(sky.mesh);
  scene.environment = sky.bakeEnvironment(renderer);

  const shadows = new SunShadows(scene);
  shadows.set(shadowRadius.map((radius) => ({ size: 2048, radius, depth: 400 })));
  shadows.setSun(SUN_DIRECTION, SUN_COLOUR, SUN.intensity, data.softness);

  // something to stand on
  const kind = query.get('ground') || 'asphalt';
  if (kind !== 'none') {
    const colour = kind === 'grass' ? 0x33421c : 0x35353a;
    const ground = new THREE.Mesh(new THREE.CircleGeometry(900, 96), extendMaterial(new THREE.MeshStandardMaterial({ color: colour, roughness: 0.92 }), {}, 'stage-ground'));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = 520; // the height the haze is tuned for
    ground.receiveShadow = true;
    scene.add(ground);
  }
  // everything of interest stands in this group, on the ground
  const floor = new THREE.Group();
  floor.position.y = 520;
  scene.add(floor);

  const camera = new THREE.PerspectiveCamera(num('fov', 35), innerWidth / innerHeight, 0.05, 9000);
  const az = (num('az', 35) * Math.PI) / 180;
  const el = (num('el', 10) * Math.PI) / 180;
  const dist = num('dist', 7.5);
  const target = new THREE.Vector3(num('tx', 0), num('ty', 0.65), num('tz', 0));
  camera.position.set(Math.sin(az) * Math.cos(el) * dist, Math.sin(el) * dist, Math.cos(az) * Math.cos(el) * dist).add(target);
  if (query.has('cx')) camera.position.set(num('cx', 0), num('cy', 1), num('cz', 5));
  camera.position.y += 520;
  target.y += 520;
  camera.lookAt(target);

  const pipeline = new Pipeline(renderer, scene, camera, {
    samples: num('samples', 4),
    ao: query.get('ao') !== '0',
    exposure: num('exp', 1) * data.exposure,
    toneMap: query.get('tm') || 'film',
    speedBlur: false,
    debug: query.get('debug'),
  });

  const stage = { renderer, scene, floor, camera, target, pipeline, shadows, sky, data, frames: 0, onFrame: null };
  stage.start = () => {
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      if (stage.onFrame) stage.onFrame(dt, now / 1000);
      shadows.update(camera);
      pipeline.render(dt, now / 1000, 0);
      if (++stage.frames === 3) window.__ready = true;
      if (stage.frames < 4 || query.has('live')) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  window.stage = stage;
  return stage;
}
