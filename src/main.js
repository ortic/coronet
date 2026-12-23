// Sunday Drive: the game itself. Builds the world and the car, then runs the
// loop that reads the controls, moves the car, and draws and sounds the result.
import { THREE } from './three.js';
import { installAtmosphere } from './render/atmosphere.js';
import { installShadows } from './render/shadows.js';
import { extendMaterial } from './render/extend.js';
import { Pipeline } from './render/pipeline.js';
import { World } from './world/world.js';
import { loadCarAsset } from './car/loader.js';
import { createCarMaterials, GROUND_MIRROR } from './car/materials.js';
import { speedoTexture } from './car/decals.js';
import { CarVisual } from './car/car.js';
import { Vehicle, SPEC } from './sim/vehicle.js';
import { Input } from './game/input.js';
import { Cameras } from './game/cameras.js';
import { GameAudio } from './game/audio.js';
import { Hud, formatTime } from './game/hud.js';
import { TireEffects } from './game/effects.js';
import { Collisions } from './game/collide.js';
import { Reflections } from './game/reflections.js';
import { RearMirror } from './game/mirror.js';
import { ContactShadow } from './car/contact.js';

const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// --- settings that are remembered between visits -------------------------------------------------
const STORE = 'sunday-drive-v1';
const settings = { quality: null, metric: true, assists: true, volume: 0.8, best: null, sky: 'fair' };
try {
  Object.assign(settings, JSON.parse(localStorage.getItem(STORE) || '{}'));
} catch {
  /* private mode: nothing is remembered */
}
const save = () => {
  try {
    localStorage.setItem(STORE, JSON.stringify(settings));
  } catch {
    /* ignore */
  }
};

// How much picture each setting buys. `shadow`: the sun's shadow maps from the nearest out
// (size in texels, radius in metres, depth in metres, `every`: redrawn only after moving that share of the radius).
// `reflect`: size of the picture of the surroundings that chrome and paint mirror, `reflectEvery`: one side of it is
// redrawn every so many frames (chrome that mirrors nothing reads as grey plastic, so even "low" keeps a small, slow one).
const QUALITY = {
  low: { ratio: 1, pixels: 1280 * 720, samples: 0, bloom: false, blur: false, ao: false, bigSky: false, grass: 0.3, pebbles: 0, trees: 55, reflect: 128, reflectEvery: 6, mirror: [256, 2],
    shadow: [{ size: 1024, radius: 45, depth: 800 }] },
  medium: { ratio: 1, pixels: 1600 * 900, samples: 2, bloom: true, blur: true, ao: 'half', bigSky: false, grass: 0.6, pebbles: 0.6, trees: 70, reflect: 256, mirror: [384, 1],
    shadow: [{ size: 2048, radius: 22, depth: 800 }, { size: 2048, radius: 150, depth: 1200, every: 0.1 }] },
  high: { ratio: 1.5, pixels: 2200 * 1240, samples: 4, bloom: true, blur: true, ao: true, bigSky: true, grass: 1, pebbles: 1, trees: 85, reflect: 512, mirror: [512, 1],
    shadow: [{ size: 2048, radius: 14, depth: 800 }, { size: 2048, radius: 80, depth: 800 }, { size: 2048, radius: 560, depth: 3000, every: 0.12 }] },
  ultra: { ratio: 2, pixels: 2880 * 1620, samples: 4, bloom: true, blur: true, ao: true, bigSky: true, grass: 1.35, pebbles: 1.3, trees: 120, reflect: 1024, mirror: [768, 1],
    shadow: [{ size: 4096, radius: 16, depth: 800 }, { size: 4096, radius: 110, depth: 800 }, { size: 2048, radius: 640, depth: 3000, every: 0.1 }] },
};
const ORDER = ['low', 'medium', 'high', 'ultra'];
const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
let quality = query.get('quality') || settings.quality || (coarse ? 'medium' : 'high');
if (!QUALITY[quality]) quality = 'high';
let qualityChosen = !!(query.get('quality') || settings.quality);

// --- page elements -------------------------------------------------------------------------------
const el = {
  loading: $('loading'),
  bar: $('bar').firstElementChild,
  step: $('step'),
  fail: $('fail'),
  title: $('title'),
  hud: $('hud'),
  pause: $('pause'),
  settings: $('settings'),
  slot: $('settings-slot'),
  start: $('start'),
};
function fail(message) {
  el.fail.hidden = false;
  el.fail.textContent = message;
  el.step.hidden = true;
  $('bar').hidden = true;
}

// --- renderer ------------------------------------------------------------------------------------
installAtmosphere();
installShadows();
const canvas = $('view');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  if (!renderer.capabilities.isWebGL2) throw new Error('WebGL 2 is missing');
  // the picture is worked out in high dynamic range before it is toned for the screen
  const gl = renderer.getContext();
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('No floating point render targets');
} catch (e) {
  fail('This game draws with WebGL 2, which this browser or device does not offer. A current Chrome, Edge, Firefox or Safari on a computer with a graphics card will run it.');
  throw e;
}
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // the maps hold plain depth; the filtering is our own (render/shadows.js)
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight, false);

const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 9000);

// --- build everything ----------------------------------------------------------------------------
const STEPS = 11;
let stepNo = 0;
const progress = async (label) => {
  stepNo++;
  el.bar.style.width = `${Math.min(100, (stepNo / STEPS) * 100)}%`;
  el.step.textContent = label;
  // let the page paint before the next slow piece of work
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
};

let world;
let car;
let vehicle;
try {
  await progress('Fetching the car');
  // (a connection that drops for a moment is no reason to give up: ask again)
  const patiently = async (load, tries = 3) => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await load();
      } catch (e) {
        if (attempt >= tries) throw e;
        await new Promise((r) => setTimeout(r, 600 * attempt));
      }
    }
  };
  const assetPromise = patiently(() => loadCarAsset(new URL('../assets/coronet.json', import.meta.url).href));
  assetPromise.catch(() => {}); // reported where it is awaited
  world = await World.create(renderer, progress, {
    sky: query.get('sky') || settings.sky,
    bigSky: QUALITY[quality].bigSky,
    groundSize: quality === 'low' ? 512 : 1024,
    anisotropy: quality === 'low' ? 4 : 16,
    skip: (query.get('skip') || '').split(','),
    sunAzimuth: query.has('sun') ? Number(query.get('sun')) : undefined,
  });
  await progress('Rolling the car out of the barn');
  const asset = await assetPromise;
  const materials = await createCarMaterials({ metric: settings.metric });
  // every part of the car takes part in haze and cloud shadows
  for (const m of Object.values(materials)) if (!(m.defines && 'USE_ATMOSPHERE' in m.defines)) extendMaterial(m, {}, 'car');
  // The car rides along with the camera, so the blur of travel leaves it alone: its parts mark
  // themselves in the picture's alpha. Glass and other see-through parts leave the mark of what
  // lies behind them as it is: the cabin stays sharp and the land seen through two panes streaks.
  for (const m of Object.values(materials)) {
    if (!m.defines) continue;
    if (!m.transparent) m.defines.RIDES_ALONG = '';
    else {
      if (m.blending === THREE.NormalBlending) {
        m.blending = THREE.CustomBlending;
        m.blendSrc = m.premultipliedAlpha ? THREE.OneFactor : THREE.SrcAlphaFactor;
        m.blendDst = THREE.OneMinusSrcAlphaFactor;
      }
      if (m.blending === THREE.CustomBlending) {
        m.blendSrcAlpha = THREE.ZeroFactor;
        m.blendDstAlpha = THREE.OneFactor;
      }
    }
  }
  car = new CarVisual(asset, materials);
  world.scene.add(car.group);
  vehicle = new Vehicle(world, asset.dim);
} catch (e) {
  console.error(e);
  fail(`The game could not be put together: ${e.message || e}`);
  throw e;
}
const scene = world.scene;
world.road.startIndex = Math.round(world.startS / world.road.step) % world.road.count;

const collisions = new Collisions(world);
world.collide = (v) => collisions.collide(v);
const input = new Input();
const audio = new GameAudio();
audio.volume = settings.volume;
const cameras = new Cameras(camera, world, car.nodes);
if (query.get('cam')) cameras.set(query.get('cam'));
const effects = new TireEffects(scene);
const contact = new ContactShadow();
scene.add(contact.mesh);
const hud = new Hud(el.hud, world.road, { metric: settings.metric });
input.bindTouch(document.body);
let reflections = null;
let pipeline = null;
// the interior mirror: what it shows is drawn only while the view is the driver's own
const mirror = new RearMirror(renderer, scene, car, car.materials.mirrorGlass, 256);

const startPose = world.startPose();
vehicle.reset(startPose.position, startPose.heading);
vehicle.assists = settings.assists;

function applyQuality(name) {
  quality = name;
  const p = QUALITY[name];
  let ratio = Math.min(window.devicePixelRatio || 1, p.ratio);
  const px = innerWidth * innerHeight * ratio * ratio;
  if (px > p.pixels) ratio *= Math.sqrt(p.pixels / px);
  renderer.setPixelRatio(ratio);
  renderer.setSize(innerWidth, innerHeight, false);
  if (pipeline) pipeline.dispose();
  // (`&ao=0` switches the shading of nooks off, `&ao=half` works it out at half the picture's size, `&ao=full` at all of it)
  const occlusion = { 0: false, half: 'half', full: true }[query.get('ao')] ?? p.ao;
  pipeline = new Pipeline(renderer, scene, camera, { samples: p.samples, bloom: p.bloom && query.get('bloom') !== '0', speedBlur: p.blur, lens: p.bloom && query.get('lens') !== '0', smooth: query.get('aa') !== '0', ao: occlusion, exposure: (Number(query.get('exp')) || 1) * world.exposure, toneMap: query.get('tm') || 'film', debug: query.get('debug'), contrast: Number(query.get('con')) || 1.35, saturation: Number(query.get('sat')) || 1.12 });
  world.setShadowQuality(p.shadow);
  world.grass.setDensity(p.grass);
  world.pebbles.setDensity((query.get('skip') || '').split(',').includes('pebbles') ? 0 : p.pebbles);
  world.forest.setRange(p.trees);
  if (reflections && (!p.reflect || reflections.size !== p.reflect)) {
    reflections.dispose();
    reflections = null;
  }
  if (p.reflect && !reflections) {
    reflections = new Reflections(renderer, scene, p.reflect);
    reflections.size = p.reflect;
  }
  // (where no pass shades the nooks, the car's materials are told, so that grille and lamp bowls can shade themselves)
  const nooks = !!occlusion;
  for (const m of Object.values(car.materials)) {
    if (m.defines) {
      if (nooks) delete m.defines.NO_AO_PASS;
      else m.defines.NO_AO_PASS = '';
      m.needsUpdate = true;
    }
    if (!('envMap' in m) || m.isMeshBasicMaterial) continue; // (the mirror's glass shows a picture of its own)
    m.envMap = reflections ? reflections.texture : null;
    m.needsUpdate = true;
  }
  mirror.setSize(...p.mirror);
  $('quality').value = name;
}

function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  applyQuality(quality);
  hud.resize();
}

// --- state ---------------------------------------------------------------------------------------
let state = 'title'; // title, driving, paused
let engineOn = false;
let flare = 0;
let lights = false;
let hudHidden = false;
const lap = { number: 0, time: 0, last: null, best: settings.best, progress: 0, lastS: null, valid: true, wrong: 0 };
const near = {};
let upside = 0;
let stuckToast = 0;
const perf = { t: 0, frames: 0, long: 0 };
const fixedView = query.get('view') ? query.get('view').split(',').map(Number) : null;
let warp = Number(query.get('warp')) || 0; // seconds of driving done before the first picture (for tests)

function resetToRoad(message) {
  const s = lap.lastS ?? world.startS;
  const pose = world.roadPose(s, -1.6);
  vehicle.reset(pose.position, pose.heading);
  vehicle.selector = 'D';
  collisions.at.set(1e9, 1e9);
  cameras.first = true;
  if (message) hud.toast(message);
}

function backToStart() {
  vehicle.reset(startPose.position, startPose.heading);
  vehicle.selector = 'P';
  Object.assign(lap, { number: 0, time: 0, progress: 0, lastS: null, valid: true, wrong: 0 });
  effects.marks.clear();
  collisions.at.set(1e9, 1e9);
  cameras.first = true;
}

function updateLap(dt) {
  const road = world.road;
  const n = road.nearest(vehicle.position.x, vehicle.position.z, near);
  if (n) {
    if (lap.lastS !== null) {
      let ds = n.s - lap.lastS;
      if (ds < -road.length / 2) ds += road.length;
      if (ds > road.length / 2) ds -= road.length;
      if (Math.abs(ds) > 60) lap.valid = false; // a short cut across the fields
      lap.progress += ds;
    } else lap.progress = n.s - world.startS;
    lap.lastS = n.s;
    // facing against the direction of the lap?
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(vehicle.quaternion);
    const along = f.x * road.tx[n.i] + f.z * road.tz[n.i];
    lap.wrong = along < -0.5 && vehicle.speed > 5 ? lap.wrong + dt : 0;
    if (lap.wrong > 2.5) {
      hud.toast('Wrong way');
      lap.wrong = 0;
    }
  }
  if (lap.number === 0) {
    if (Math.abs(vehicle.speed) > 0.6) {
      lap.number = 1;
      lap.time = 0;
    }
    return;
  }
  lap.time += dt;
  if (lap.progress >= road.length) {
    lap.progress -= road.length;
    if (lap.valid) {
      lap.last = lap.time;
      const record = lap.best == null || lap.time < lap.best;
      if (record) {
        lap.best = lap.time;
        settings.best = lap.time;
        save();
      }
      const medal = lap.time <= 160 ? 'gold' : lap.time <= 175 ? 'silver' : lap.time <= 195 ? 'bronze' : '';
      hud.toast(`${record ? 'Best lap' : 'Lap'} ${formatTime(lap.time)}${medal ? ` · ${medal}` : ''}`, 4.5);
    } else hud.toast('Lap not counted: short cut', 4);
    lap.number++;
    lap.time = 0;
    lap.valid = true;
  } else if (lap.progress < -30) lap.progress = -30;
}

// A driver for demonstrations and tests: follows the right-hand lane.
function autopilot() {
  const road = world.road;
  const n = road.nearest(vehicle.position.x, vehicle.position.z, near);
  if (!n) return { throttle: 0, brake: 1, steer: 0 };
  const look = 7 + Math.abs(vehicle.speed) * 0.5;
  const p = road.pointAt(n.s + look, {});
  const tx = p.x + p.tz * -1.6;
  const tz = p.z - p.tx * -1.6;
  const f = new THREE.Vector3(0, 0, 1).applyQuaternion(vehicle.quaternion);
  const l = new THREE.Vector3(1, 0, 0).applyQuaternion(vehicle.quaternion);
  const dx = tx - vehicle.position.x;
  const dz = tz - vehicle.position.z;
  const ang = Math.atan2(dx * l.x + dz * l.z, dx * f.x + dz * f.z);
  let vmax = Number(query.get('demo')) > 1 ? Number(query.get('demo')) / 3.6 : 33;
  for (let d = 0; d < 220; d += 6) {
    const r = road.pointAt(n.s + d, {});
    const c = Math.abs(road.at(road.curvature, r.i, r.t));
    const vc = Math.sqrt((0.5 * 9.81) / Math.max(c, 1e-4));
    vmax = Math.min(vmax, Math.sqrt(vc * vc + 2 * 3.4 * Math.max(d - 8, 0)));
  }
  return {
    steer: clamp(ang * 2.4, -1, 1),
    throttle: vehicle.speed < vmax - 0.5 ? Math.min(1, (vmax - vehicle.speed) * 0.4) : 0,
    brake: vehicle.speed > vmax + 1 ? Math.min(1, (vehicle.speed - vmax) * 0.3) : 0,
    handbrake: 0,
    analog: true,
  };
}

// --- starting, pausing ---------------------------------------------------------------------------
async function start() {
  if (state !== 'title') return;
  state = 'driving';
  el.title.classList.add('leaving');
  setTimeout(() => (el.title.hidden = true), 800);
  el.hud.hidden = false;
  requestAnimationFrame(() => el.hud.classList.remove('off'));
  hud.resize();
  cameras.leaveTitle(query.has('autostart') ? 0.01 : 3.4);
  canvas.focus({ preventScroll: true });
  let wait = 0.2;
  try {
    await audio.start();
    wait = audio.crank();
  } catch {
    /* silent */
  }
  setTimeout(() => {
    engineOn = true;
    flare = 1;
  }, wait * 1000);
}

function setPaused(on) {
  if (on && state === 'driving') {
    state = 'paused';
    el.slot.appendChild(el.settings);
    el.pause.hidden = false;
    cameras.orbit.hold = true;
    audio.setHorn(false);
    audio.suspend(true);
  } else if (!on && state === 'paused') {
    state = 'driving';
    el.pause.hidden = true;
    cameras.orbit.hold = false;
    cameras.orbit.idle = 0;
    audio.suspend(false);
    canvas.focus({ preventScroll: true });
  }
}

el.start.addEventListener('click', start);
// keys that start the game do so inside their own event, which is when browsers allow sound to begin
window.addEventListener('keydown', (e) => {
  if (state === 'title' && !el.title.hidden && !e.repeat) {
    const t = e.target;
    const plain = t === document.body || t === el.start || t === canvas;
    const field = t && /INPUT|SELECT|TEXTAREA/.test(t.tagName);
    if ((plain && (e.code === 'Enter' || e.code === 'Space')) || (!field && (e.code === 'KeyW' || e.code === 'ArrowUp'))) start();
  }
  if (state === 'driving' && audio.ctx && audio.ctx.state === 'suspended') audio.ctx.resume().catch(() => {});
});
window.addEventListener('pointerdown', () => {
  if (state === 'driving' && audio.ctx && audio.ctx.state === 'suspended') audio.ctx.resume().catch(() => {});
});
// the whole screen, where the page is allowed to take it; a refusal changes nothing
{
  const button = $('full');
  if (!document.fullscreenEnabled || !document.documentElement.requestFullscreen) button.hidden = true;
  button.addEventListener('click', () => {
    try {
      const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
      if (p && p.catch) p.catch(() => {});
    } catch {
      /* not available here */
    }
    canvas.focus({ preventScroll: true });
  });
}
$('resume').addEventListener('click', () => setPaused(false));
$('restart').addEventListener('click', () => {
  backToStart();
  setPaused(false);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) setPaused(true);
});

// settings controls
const seg = (id, value, onChange) => {
  const root = $(id);
  const show = (v) => root.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
  show(value);
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    show(b.dataset.v);
    onChange(b.dataset.v);
  });
};
$('quality').addEventListener('change', (e) => {
  qualityChosen = true;
  settings.quality = e.target.value;
  save();
  applyQuality(e.target.value);
  e.target.blur();
});
{
  // another sky: the pictures are fetched, then sun, haze and exposure follow
  const select = $('sky');
  select.value = world.skyName;
  let busy = false;
  select.addEventListener('change', async (e) => {
    e.target.blur();
    if (busy) return;
    busy = true;
    const name = e.target.value;
    try {
      await world.setSky(name, QUALITY[quality].bigSky);
      settings.sky = name;
      save();
      applyQuality(quality);
    } catch (err) {
      console.error(err);
      select.value = world.skyName;
    }
    busy = false;
  });
}
seg('units', settings.metric ? 'metric' : 'imperial', (v) => {
  settings.metric = v === 'metric';
  save();
  hud.setMetric(settings.metric);
  const m = car.materials.gaugeSpeed;
  m.map.dispose();
  m.map = m.emissiveMap = speedoTexture(settings.metric);
});
seg('assists', settings.assists ? 'on' : 'off', (v) => {
  settings.assists = v === 'on';
  vehicle.assists = settings.assists;
  save();
});
$('volume').value = settings.volume;
$('volume').addEventListener('input', (e) => {
  settings.volume = Number(e.target.value);
  audio.setVolume(settings.volume);
  save();
});

// looking around with the mouse or a finger
{
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' && !document.body.classList.contains('touch')) {
      // a finger on the screen: bring up the pedals, and redraw the instruments where they now sit
      document.body.classList.add('touch');
      requestAnimationFrame(() => hud.resize());
    }
    if (state === 'title') return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* fine */
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    cameras.drag((e.clientX - drag.x) * 0.006, (e.clientY - drag.y) * 0.004);
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
  const end = (e) => {
    if (drag && drag.id === e.pointerId) drag = null;
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    cameras.zoom(Math.exp(e.deltaY * 0.0012));
  }, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
}
if (coarse) document.body.classList.add('touch');
{
  let pending = 0;
  window.addEventListener('resize', () => {
    clearTimeout(pending);
    pending = setTimeout(resize, 120);
  });
}

// --- the loop ------------------------------------------------------------------------------------
const pose = { position: vehicle.renderPosition, quaternion: vehicle.renderQuaternion };
const focus = new THREE.Vector3();
const focus2 = new THREE.Vector3();
const heading = new THREE.Vector3();
const headingAt = new THREE.Vector2(0.5, 0.5);
const carInfo = { x: 0, z: 0, heading: 0 };
const fwd = new THREE.Vector3();
const up = new THREE.Vector3();
const drawSize = new THREE.Vector2();
let last = performance.now();
let frames = 0;
const idle = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };

renderer.info.autoReset = false;
const stats = { calls: 0, triangles: 0, ms: 0 };

function frame(now) {
  requestAnimationFrame(frame);
  renderer.info.reset();
  const raw = (now - last) / 1000;
  last = now;
  const dt = Math.min(raw, 0.1);
  const controls = input.read();

  // buttons that act once
  if (input.tapped('pause')) setPaused(state === 'driving');
  if (input.tapped('confirm')) {
    if (state === 'title') start();
    else if (state === 'paused') setPaused(false);
  }
  if (input.tapped('camera') && state !== 'title') {
    cameras.next();
    hud.toast(`${cameras.label} view`, 1.4);
  }
  if (input.tapped('reset') && state === 'driving') resetToRoad('Back on the road');
  if (input.tapped('lights')) lights = !lights;
  if (input.tapped('mute')) {
    audio.setMuted(!audio.muted);
    hud.toast(audio.muted ? 'Sound off' : 'Sound on', 1.4);
  }
  if (input.tapped('hud')) {
    hudHidden = !hudHidden;
    el.hud.classList.toggle('off', hudHidden);
    el.pause.style.opacity = hudHidden ? 0 : 1;
  }

  // the car
  if (state === 'driving') {
    if (warp > 0) {
      engineOn = true;
      for (let i = 0; i < warp * 60; i++) {
        collisions.gather(vehicle.position.x, vehicle.position.z);
        vehicle.update(1 / 60, autopilot());
        updateLap(1 / 60);
        effects.update(1 / 60, vehicle, camera, 720);
      }
      warp = 0;
      cameras.first = true;
    }
    const c = query.has('demo') ? autopilot() : controls;
    if (!engineOn) c.throttle = 0;
    collisions.gather(vehicle.position.x, vehicle.position.z);
    vehicle.update(dt, c);
    updateLap(dt);
    audio.setHorn(controls.horn);
    // on its roof, or off the map
    up.set(0, 1, 0).applyQuaternion(vehicle.quaternion);
    upside = up.y < 0.25 && vehicle.velocity.lengthSq() < 4 ? upside + dt : 0;
    if (upside > 2.2) {
      upside = 0;
      resetToRoad('Back on the road');
    }
    if (Math.max(Math.abs(vehicle.position.x), Math.abs(vehicle.position.z)) > 2900) resetToRoad('That is far enough');
    if (!world.road.nearest(vehicle.position.x, vehicle.position.z, near)) {
      stuckToast += dt;
      if (stuckToast > 25) {
        stuckToast = 0;
        hud.toast('R brings you back to the road', 3);
      }
    } else stuckToast = 0;
  } else if (state === 'title') vehicle.update(dt, idle);

  // the model follows the simulation
  car.group.position.copy(vehicle.renderPosition);
  car.group.quaternion.copy(vehicle.renderQuaternion);
  vehicle.wheels.forEach((w, i) => car.setWheel(i, vehicle.R - w.s, w.steer, w.angle));
  car.setSteeringWheel(vehicle.steer * SPEC.steerRatio);
  flare *= Math.exp(-dt * 2.2);
  const rpm = engineOn ? vehicle.rpm + flare * 900 : 0;
  car.setNeedle('needleSpeed', (Math.abs(vehicle.speed) * (settings.metric ? 3.6 / 240 : 2.23694 / 150)));
  car.setNeedle('needleTach', rpm / 8000);
  car.setLamps({ head: lights ? 1 : 0, tail: lights ? 1 : 0, brake: state !== 'title' && vehicle.pedalBrake > 0.05 ? 1 : 0, reverse: vehicle.selector === 'R' ? 1 : 0 });

  contact.update(vehicle);
  // the road under the car as a plane, and where its picture of the surroundings was taken: its plating
  // mirrors the road where a ray lands on it (see GROUND_MIRROR in the materials)
  if (reflections) {
    const at = vehicle.renderPosition;
    const roadY = contact.mesh.visible ? contact.mesh.position.y - 0.03 : at.y;
    fwd.set(0, 1, 0).applyQuaternion(vehicle.renderQuaternion);
    GROUND_MIRROR.uGroundPlane.value.set(fwd.x, fwd.y, fwd.z, -(fwd.x * at.x + fwd.y * roadY + fwd.z * at.z));
    GROUND_MIRROR.uMirrorCentre.value.copy(reflections.centre);
  } else GROUND_MIRROR.uGroundPlane.value.set(0, 0, 0, 0);
  fwd.set(0, 0, 1).applyQuaternion(vehicle.renderQuaternion);
  carInfo.x = vehicle.renderPosition.x;
  carInfo.z = vehicle.renderPosition.z;
  carInfo.heading = Math.atan2(fwd.x, fwd.z);
  cameras.update(dt, pose, vehicle, { lookBack: controls.lookBack, look: input.look, free: state === 'paused' });
  // whoever looks out through the driver's own eyes sees no driver: his arms would only be in the way
  const inside = cameras.mode === 'cockpit' && !cameras.title && !cameras.transition;
  car.driver.visible = !inside;
  if (fixedView) {
    // a fixed viewpoint, for looking at the picture: ?view=x,y,z,tx,ty,tz[,fov[,absolute[,above ground]]]:
    // relative to the car unless the eighth number is 1; heights above the ground there if the ninth is 1
    const v = fixedView;
    const o = v[7] ? focus.set(0, 0, 0) : focus.copy(vehicle.renderPosition);
    if (v[8]) {
      camera.position.set(o.x + v[0], world.heightAt(o.x + v[0], o.z + v[2]) + v[1], o.z + v[2]);
      camera.lookAt(o.x + v[3], world.heightAt(o.x + v[3], o.z + v[5]) + v[4], o.z + v[5]);
    } else {
      camera.position.set(o.x + v[0], o.y + v[1], o.z + v[2]);
      camera.lookAt(o.x + v[3], o.y + v[4], o.z + v[5]);
    }
    if (v[6]) {
      camera.fov = v[6];
      camera.updateProjectionMatrix();
    }
  }
  focus.copy(vehicle.renderPosition);
  world.update(camera, focus, state === 'paused' ? 0 : dt, carInfo);

  renderer.getDrawingBufferSize(drawSize);
  if (state === 'driving') {
    effects.exhaust(dt, vehicle, car.anchors && car.anchors.exhausts, engineOn);
    effects.update(dt, vehicle, camera, drawSize.y);
  } else effects.particles.update(0, camera, drawSize.y);

  // sound
  let skid = 0;
  let slide = 0;
  let loose = 0;
  let grounded = 0;
  for (const w of vehicle.wheels) {
    if (!w.onGround) continue;
    grounded++;
    const l = w.surf ? w.surf.loose : 0;
    loose += l;
    if (l < 0.3) skid = Math.max(skid, w.skid);
    else slide = Math.max(slide, w.skid);
  }
  audio.update(dt, {
    rpm: Math.max(rpm, 300),
    load: engineOn ? clamp(vehicle.throttle * 1.05, 0, 1) : 0,
    running: engineOn,
    speed: vehicle.speed,
    skid,
    slide,
    loose: grounded ? loose / grounded : 0,
    grounded: grounded / 4,
    impact: vehicle.impact,
    inside: cameras.mode === 'cockpit' && !cameras.title,
  });

  hud.update(dt, {
    speed: vehicle.speed,
    rpm,
    gear: vehicle.gear,
    selector: vehicle.selector,
    lap: lap.number,
    time: lap.time,
    last: lap.last,
    best: lap.best,
    x: carInfo.x,
    z: carInfo.z,
    heading: carInfo.heading,
    camera: cameras.title ? '' : cameras.label,
    inside,
  });

  // picture
  if (inside) mirror.update();
  if (reflections && frames % (QUALITY[quality].reflectEvery || 1) === 0) {
    focus.y += 0.75;
    reflections.update(focus, [car.group, world.grass.group, effects.particles.points, contact.mesh], world.sky);
  }
  // the blur of travel: the shutter stays open for half the time of a picture at sixty a second
  let motion = 0;
  if (state === 'driving' && !fixedView) {
    motion = Math.hypot(vehicle.velocity.x, vehicle.velocity.y, vehicle.velocity.z) / 120;
    // where the camera is heading (or, looking back, coming from): the point the streaks run from
    heading.copy(vehicle.velocity).normalize().multiplyScalar(200);
    if (heading.dot(camera.getWorldDirection(focus2)) < 0) heading.negate();
    heading.add(camera.position).project(camera);
    headingAt.set(clamp(heading.x * 0.5 + 0.5, -1, 2), clamp(heading.y * 0.5 + 0.5, -1, 2));
    if (motion < 0.02) motion = 0;
  }
  pipeline.render(dt, now / 1000, motion, headingAt);

  // step the picture down if the machine cannot keep up
  if (state === 'driving' && !qualityChosen) {
    // a single long frame (a tab coming back, a shader being built) says nothing about the machine;
    // a run of them does
    if (raw < 0.25) {
      perf.long = 0;
      perf.t += raw;
      perf.frames++;
    } else if (++perf.long > 3) {
      perf.t += Math.min(raw, 1);
      perf.frames++;
    }
    if (perf.t > 3.5) {
      const fps = perf.frames / perf.t;
      perf.t = perf.frames = 0;
      const i = ORDER.indexOf(quality);
      if (fps < 27 && i > 0) {
        applyQuality(ORDER[i - 1]);
        hud.toast(`Picture set to ${ORDER[i - 1]} for smoother driving`, 3.5);
      }
    }
  }
  stats.calls = renderer.info.render.calls;
  stats.triangles = renderer.info.render.triangles;
  stats.ms = performance.now() - now;
  window.__frames = ++frames;
  if (frames === 6) window.__ready = true;
}

// --- a new version of the page arriving mid-drive -------------------------------------------------
// The host may reload the page under the driver. What is worth keeping is where the car was and
// the lap it was on; the drive then resumes from the kerb there instead of from the farm.
{
  const hot = window.claude && window.claude.hot;
  const resume = (d) => {
    try {
      if (!d || d.v !== 1 || !Number.isFinite(d.s) || state !== 'title') return;
      const s = ((d.s % world.road.length) + world.road.length) % world.road.length;
      const at = world.roadPose(s, -1.6);
      vehicle.reset(at.position, at.heading);
      vehicle.selector = 'P';
      Object.assign(lap, {
        number: Math.max(0, Math.floor(Number(d.lap) || 0)),
        time: Math.max(0, Number(d.time) || 0),
        last: Number.isFinite(d.last) ? d.last : lap.last,
        progress: Number(d.progress) || 0,
        lastS: s,
        valid: d.valid !== false,
        wrong: 0,
      });
      collisions.at.set(1e9, 1e9);
      cameras.first = true;
    } catch {
      /* start from the farm instead */
    }
  };
  try {
    if (hot && hot.snapshot) {
      hot.snapshot(() =>
        state === 'title' || lap.lastS === null
          ? {}
          : { v: 1, s: lap.lastS, lap: lap.number, time: lap.time, last: lap.last, progress: lap.progress, valid: lap.valid },
      );
    }
    if (hot && hot.ready) hot.ready(resume);
    else if (hot && hot.data) resume(hot.data);
  } catch {
    /* no hand-over here */
  }
}

// --- go ------------------------------------------------------------------------------------------
await progress('Polishing the chrome');
resize();
cameras.update(0.016, pose, vehicle, {});
world.update(camera, vehicle.renderPosition, 0, carInfo);
try {
  renderer.compile(scene, camera);
} catch {
  /* compiled on first use instead */
}
window.game = { world, vehicle, car, cameras, audio, lap, settings, stats, renderer, get pipeline() { return pipeline; }, get reflections() { return reflections; }, state: () => state, start, applyQuality, hud };
el.title.hidden = false;
if (query.has('clean')) document.body.classList.add('clean'); // nothing but the picture, for looking at it
el.loading.classList.add('done');
setTimeout(() => (el.loading.hidden = true), 950);
el.start.focus({ preventScroll: true });
requestAnimationFrame(frame);
if (query.has('autostart')) start();
