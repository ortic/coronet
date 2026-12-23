// Puts the landscape together and answers the questions the rest of the game
// asks about it: how high is the ground here, what is it made of, where is the road.
import { THREE } from '../three.js';
import { ATMOSPHERE_UNIFORMS, SUN_DIRECTION, SUN_COLOUR, SUN, advanceClouds } from '../render/atmosphere.js';
import { SunShadows } from '../render/shadows.js';
import { ROAD, ROAD_POINTS, START_NEAR, NEAR_EXTENT, makeTerrainFunction } from './layout.js';
import { Road } from './road.js';
import { Heightfield } from './heightfield.js';
import { Fields, FIELD } from './fields.js';
import { makeDetailTexture, makeMapTexture, makeRoadDistanceTexture } from './textures.js';
import { GROUND_UNIFORMS, loadGround } from './ground.js';
import { Terrain } from './terrain.js';
import { buildRoadMeshes } from './roadmesh.js';
import { Sky, loadSky, SKIES } from './sky.js';
import { Birds } from './birds.js';
import { Pebbles } from './pebbles.js';

/** What the wheels can stand on. */
export const SURFACE = { ASPHALT: 0, VERGE: 1, GRASS: 2, STUBBLE: 3, SOIL: 4, GRAVEL: 5, FOREST: 6 };

const SURFACE_OF_FIELD = {
  [FIELD.MEADOW]: SURFACE.GRASS,
  [FIELD.STUBBLE]: SURFACE.STUBBLE,
  [FIELD.PLOWED]: SURFACE.SOIL,
  [FIELD.CLOVER]: SURFACE.GRASS,
  [FIELD.WOOD]: SURFACE.FOREST,
  [FIELD.YARD]: SURFACE.GRAVEL,
  [FIELD.PASTURE]: SURFACE.GRASS,
};

export class World {
  /**
   * Build the world step by step. `step(label)` is awaited between the slow
   * parts so the page can show progress.
   */
  /** `options`: { sky: name of the sky to put up, bigSky: use the large picture of it, groundSize: pixels of the ground materials, anisotropy } */
  static async create(renderer, report = async () => {}, options = {}) {
    const w = new World();
    // how long each part took to build (ms), for whoever wants to know: world.timing
    w.timing = {};
    let last = null;
    let since = performance.now();
    const step = async (label) => {
      const now = performance.now();
      if (last) w.timing[last] = Math.round((w.timing[last] || 0) + now - since);
      last = label;
      await report(label);
      since = performance.now();
    };
    w.renderer = renderer;
    w.scene = new THREE.Scene();
    w.sunAzimuth = options.sunAzimuth;
    // `options.skip` leaves parts of the world out (for looking at the others on their own);
    // the code of the parts wanted is fetched while the land is being shaped
    const skip = new Set(options.skip || []);
    const part = (name, file) => (skip.has(name) ? null : import(file));
    const parts = {
      grass: part('grass', './grass.js'),
      posts: part('posts', './roadside.js'),
      farm: part('farm', './farm.js'),
      forest: part('forest', './forest.js'),
    };
    for (const p of Object.values(parts)) if (p) p.catch(() => {}); // reported where it is awaited
    // the scanned ground materials are fetched meanwhile, too
    const groundMaterials = loadGround({ size: options.groundSize || 1024, anisotropy: Math.min(options.anisotropy || 8, renderer.capabilities.getMaxAnisotropy()) });
    groundMaterials.catch(() => {});

    await step('Laying out the road');
    const ground = makeTerrainFunction();
    w.road = new Road(ROAD_POINTS, ground);

    await step('Shaping the land');
    w.heightfield = new Heightfield();
    w.heightfield.build(ground, w.road);

    await step('Sowing the fields');
    w.fields = new Fields();
    const near = w.fields.bakeNear(2048);
    await step('Sowing the fields');
    const far = w.fields.bakeFar(1024);
    w.fieldInfo = near.info;
    w.fieldInfoSize = near.size;

    await step('Painting the ground');
    const detail = makeDetailTexture(512);
    ATMOSPHERE_UNIFORMS.uCloudNoise.value = detail;
    GROUND_UNIFORMS.uDetail.value = detail;
    GROUND_UNIFORMS.uMapNear.value = makeMapTexture(near.colour, near.size, { srgb: true });
    GROUND_UNIFORMS.uMapInfo.value = makeMapTexture(near.info, near.size, { nearest: true });
    GROUND_UNIFORMS.uMapFar.value = makeMapTexture(far.colour, far.size, { srgb: true });
    w.roadDistance = makeRoadDistanceTexture(w.road, { size: 2048, extent: NEAR_EXTENT, range: 24 });
    GROUND_UNIFORMS.uRoadDist.value = w.roadDistance.texture;
    w.detail = detail;
    await groundMaterials;

    w.terrain = new Terrain(w.heightfield, w.heightfield.normalTexture(THREE));
    w.scene.add(w.terrain.group);
    w.roadMesh = buildRoadMeshes(w.road);
    w.scene.add(w.roadMesh);

    const nothing = () => ({ group: new THREE.Group(), update() {}, setDensity() {}, setRange() {}, trunksNear() {} });

    await step('Growing the grass');
    w.grass = parts.grass ? new (await parts.grass).Grass(w, 1) : nothing();
    if (w.grass.ready) await w.grass.ready;
    w.scene.add(w.grass.group);

    w.posts = parts.posts ? await (await parts.posts).buildPosts(w) : new THREE.Group();
    w.scene.add(w.posts);

    await step('Raising the farm');
    w.farm = parts.farm ? await (await parts.farm).buildFarm(w) : { group: new THREE.Group(), colliders: [], trees: [] };
    w.scene.add(w.farm.group);
    w.colliders = w.farm.colliders;

    await step('Planting the trees');
    w.forest = parts.forest ? new (await parts.forest).Forest(w, renderer, w.farm.trees) : nothing();
    if (w.forest.ready) await w.forest.ready;
    w.scene.add(w.forest.group);

    await step('Hanging up the sky');
    w.sky = new Sky();
    w.scene.add(w.sky.mesh);
    w.scene.fog = new THREE.FogExp2(0x9db4cc, 0.00016);
    w.shadows = new SunShadows(w.scene);
    w.setShadowQuality([{ size: 2048, radius: 16, depth: 800 }, { size: 2048, radius: 90, depth: 800 }, { size: 2048, radius: 600, depth: 3000, every: 0.12 }]);
    await w.setSky(SKIES[options.sky] ? options.sky : 'fair', options.bigSky !== false);

    w.timing[last] = Math.round((w.timing[last] || 0) + performance.now() - since);
    const start = w.road.nearest(START_NEAR[0], START_NEAR[1], {});
    w.startS = start.s;
    w.pebbles = new Pebbles(w);
    w.scene.add(w.pebbles.group);
    if (!skip.has('birds')) {
      w.birds = new Birds(w);
      w.scene.add(w.birds.mesh);
      w.birds.uniforms.uHazeDensity.value = w.scene.fog.density;
      w.lightBirds();
    }
    return w;
  }

  /** Put up one of the SKIES; sun, haze and the light from the sky follow it. */
  async setSky(name, big = true) {
    const sky = await loadSky(name, { big, maxTextureSize: this.renderer.capabilities.maxTextureSize });
    if (Number.isFinite(this.sunAzimuth)) sky.azimuth = this.sunAzimuth; // for trying out other suns
    this.sky.set(sky);
    if (this.scene.environment) this.scene.environment.dispose();
    this.scene.environment = this.sky.bakeEnvironment(this.renderer);
    this.scene.environmentIntensity = 1;
    this.shadows.setSun(SUN_DIRECTION, SUN_COLOUR, SUN.intensity, sky.softness);
    this.skyName = name;
    this.exposure = sky.exposure;
    this.scene.fog.density = sky.haze || 0.00016;
    if (this.birds) this.birds.uniforms.uHazeDensity.value = this.scene.fog.density;
    this.lightBirds();
  }

  /** The birds are lit by hand: mostly from below, by what the land throws back, and by the sky. */
  lightBirds() {
    if (!this.birds) return;
    const k = (SUN.intensity * 0.4) / Math.PI;
    this.birds.setLight(SUN_COLOUR.r * k + SUN.sky.r / Math.PI, SUN_COLOUR.g * k + SUN.sky.g / Math.PI, SUN_COLOUR.b * k + SUN.sky.b / Math.PI);
  }

  /** The sun's shadow maps, from the nearest out: [{ size, radius, depth, every }] (see SunShadows). */
  setShadowQuality(levels) {
    this.shadows.set(levels);
    GROUND_UNIFORMS.uShadowReach.value = this.shadows.reach;
  }

  /**
   * Height and kind of the ground at (x, z). Writes y and kind into `out`.
   * The road and its banks lie on top of the land.
   */
  groundAt(x, z, out) {
    let y = this.heightfield.heightAt(x, z);
    let kind = -1;
    const q = this._q || (this._q = {});
    if (this.road.nearest(x, z, q)) {
      const a = Math.abs(q.d);
      if (a < ROAD.skirt) {
        const top = Heightfield.roadTop(this.road, q);
        if (top > y) {
          y = top;
          kind = a < ROAD.halfWidth ? SURFACE.ASPHALT : SURFACE.VERGE;
        }
      }
    }
    if (kind < 0) kind = this.surfaceKind(x, z);
    out.y = y;
    out.kind = kind;
    return out;
  }

  /** Just the height. */
  heightAt(x, z) {
    return this.groundAt(x, z, this._g || (this._g = {})).y;
  }

  /** Kind of field at (x, z), from the baked map. */
  surfaceKind(x, z) {
    const n = this.fieldInfoSize;
    const i = Math.floor((x / NEAR_EXTENT + 0.5) * n);
    const j = Math.floor((z / NEAR_EXTENT + 0.5) * n);
    if (i < 0 || j < 0 || i >= n || j >= n) return SURFACE.GRASS;
    return SURFACE_OF_FIELD[Math.round(this.fieldInfo[(i + j * n) * 4] / 32)] ?? SURFACE.GRASS;
  }

  /** Surface normal at (x, z) into out (THREE.Vector3). */
  normalAt(x, z, out) {
    const e = 0.35;
    const dx = this.heightAt(x + e, z) - this.heightAt(x - e, z);
    const dz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    return out.set(-dx, 2 * e, -dz).normalize();
  }

  /**
   * A pose on the road: `s` metres along the lap, `lateral` metres left of the centre line.
   * Returns position (on the surface) and heading (rotation about y).
   */
  roadPose(s, lateral = 0) {
    const p = this.road.pointAt(s, {});
    const x = p.x + p.tz * lateral;
    const z = p.z - p.tx * lateral;
    return { position: new THREE.Vector3(x, this.heightAt(x, z), z), heading: Math.atan2(p.tx, p.tz) };
  }

  /** Where the car waits at the start: in the right-hand lane, on the line. */
  startPose() {
    return this.roadPose(this.startS, -1.6);
  }

  /** Per-frame upkeep. `focus` is the point the shadows should surround. */
  update(camera, focus, dt, car) {
    advanceClouds(dt);
    this.time = (this.time || 0) + dt;
    this.grass.update(camera, this.time, car);
    this.forest.update(camera, this.time);
    this.terrain.update(camera.position);
    if (this.birds) this.birds.update(this.time);
    this.pebbles.update(camera);
    this.shadows.update(camera);
  }
}
