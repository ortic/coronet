// Loose stones on the road's shoulders: the gravel that the traffic has thrown
// out of the lanes, lying on the dirt between the asphalt and the grass. They
// are real little bodies, so they catch the low sun and throw shadows. Only the
// stretch of road around the camera is ever laid out.
import { THREE } from '../three.js';
import { extendMaterial } from '../render/extend.js';
import { ROAD } from './layout.js';
import { rng } from './noise.js';

const CHUNK = 8; // metres of road per batch
const REACH = 24; // stones are drawn up to this far away, and shrink to nothing before it

// far ones shrink away instead of popping out
const SHRINK = `
  #ifdef USE_INSTANCING
    vec3 stoneAt = ( modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
    transformed *= 1.0 - smoothstep( ${(REACH * 0.6).toFixed(1)}, ${(REACH * 0.96).toFixed(1)}, distance( stoneAt, cameraPosition ) );
  #endif`;

/** A rounded lump: a deformed, smooth-shaded ball of `detail` subdivisions. */
function lump(detail, seed) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  const rand = rng(seed);
  const moved = new Map(); // corners shared between faces must move together
  const v = new THREE.Vector3();
  const key = (x, y, z) => `${Math.round(x * 500)},${Math.round(y * 500)},${Math.round(z * 500)}`;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = key(v.x, v.y, v.z);
    if (!moved.has(k)) {
      const r = 0.8 + rand() * 0.36;
      moved.set(k, [v.x * r, v.y * r * 0.94, v.z * r]);
    }
    const m = moved.get(k);
    p.setXYZ(i, m[0], m[1], m[2]);
  }
  // smooth normals: the mean of the faces around each corner
  const sums = new Map();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    n.subVectors(b, a).cross(c.sub(a));
    for (let k = 0; k < 3; k++) {
      v.fromBufferAttribute(p, i + k);
      const id = key(v.x, v.y, v.z);
      const s = sums.get(id) || [0, 0, 0];
      s[0] += n.x;
      s[1] += n.y;
      s[2] += n.z;
      sums.set(id, s);
    }
  }
  const normal = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const s = sums.get(key(v.x, v.y, v.z));
    n.set(s[0], s[1], s[2]).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  g.deleteAttribute('uv');
  return g;
}

export class Pebbles {
  /** @param world  the World (road, height of the ground) */
  constructor(world) {
    this.world = world;
    this.group = new THREE.Group();
    this.group.name = 'pebbles';
    this.density = 1;
    this.chunks = new Map();
    // crushed gravel is all edges and faces; the stones cleared off the fields are rounded
    this.shapes = [lump(0, 11), lump(1, 12)]; // twenty faces each; the few big ones eighty
    const ext = { vertexMain: SHRINK, fragmentMaterial: 'material.specularColor = vec3( 0.03 );' };
    this.materials = [
      extendMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, metalness: 0, flatShading: true }), ext, 'pebble-chips'),
      extendMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0, flatShading: true }), ext, 'pebble-cobbles'),
    ];
    // What throws the shadow is a smaller stone sunk a little into the ground: the soft-edged shadow
    // filter would otherwise find every stone standing in its own shade.
    this.depthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    this.depthMaterial.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed = transformed * 0.74 - vec3( 0.0, 0.34, 0.0 );
        ${SHRINK}`,
      );
    };
    this.depthMaterial.customProgramCacheKey = () => 'pebble-depth';
    this._q = {};
    this._m = new THREE.Matrix4();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._r = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._c = new THREE.Color();
  }

  /** 0 = none; 1 = as many as look right from the driver's seat. */
  setDensity(k) {
    if (k === this.density) return;
    this.density = k;
    for (const c of [...this.chunks.keys()]) this.drop(c);
  }

  drop(index) {
    for (const mesh of this.chunks.get(index)) {
      this.group.remove(mesh);
      mesh.dispose();
    }
    this.chunks.delete(index);
  }

  /** Lay out the stones of one stretch of road. The same stretch always gets the same stones. */
  build(index) {
    const { world } = this;
    const road = world.road;
    const rand = rng(9001 + index * 7919);
    const s0 = index * CHUNK;
    const length = Math.min(CHUNK, road.length - s0); // the last stretch of the lap is a short one
    const count = Math.round(length * 120 * this.density);
    const small = [];
    const large = [];
    const p = {};
    for (let i = 0; i < count; i++) {
      road.pointAt(s0 + rand() * length, p);
      const side = rand() < 0.5 ? -1 : 1;
      const where = rand();
      let a; // metres from the centre line
      let size; // half the stone's length
      let crumb = false; // a piece broken off the asphalt's edge
      if (where < 0.13) {
        // strays on the edge of the asphalt: small ones only
        a = ROAD.halfWidth - 0.04 - rand() * rand() * 0.6;
        size = 0.004 + rand() * 0.007;
      } else if (where < 0.95) {
        // the shoulder itself: most lie against the asphalt, where the wheels throw them
        a = ROAD.halfWidth + 0.02 + Math.pow(rand(), 1.7) * 0.95;
        const r = rand();
        size = r < 0.3 ? 0.005 + rand() * 0.007 : r < 0.82 ? 0.011 + rand() * 0.011 : r < 0.985 ? 0.022 + rand() * 0.016 : 0.04 + rand() * 0.022;
        crumb = a < ROAD.halfWidth + 0.3 && rand() < 0.2;
      } else {
        // thrown into the grass, and the bigger ones that were cleared off the field
        a = ROAD.halfWidth + 0.9 + rand() * 1.3;
        size = rand() < 0.85 ? 0.006 + rand() * 0.012 : 0.022 + rand() * 0.022;
      }
      const x = p.x + p.tz * side * a;
      const z = p.z - p.tx * side * a;
      const flat = crumb ? 0.3 + rand() * 0.25 : 0.32 + rand() * 0.38;
      const y = world.heightAt(x, z) + size * flat * (0.25 + rand() * 0.3);
      // limestone gravel: pale greys and beiges, a few dark ones, all dusty
      const kind = rand();
      const tone = crumb ? 0.08 + rand() * 0.06 : kind < 0.06 ? 0.16 + rand() * 0.08 : kind < 0.45 ? 0.25 + rand() * 0.14 : 0.36 + rand() * 0.24;
      const warm = rand() * (kind < 0.45 ? 1 : 0.55);
      const stone = {
        x, y, z, size, flat,
        long: 0.75 + rand() * 0.7,
        yaw: rand() * Math.PI * 2,
        tip: (rand() - 0.5) * 0.5,
        roll: (rand() - 0.5) * 0.5,
        r: tone * (1.0 + 0.12 * warm), g: tone * (0.88 + 0.02 * warm), b: tone * (0.72 - 0.18 * warm),
      };
      (size > 0.03 ? large : small).push(stone);
    }
    const meshes = [small, large].map((stones, k) => {
      const mesh = new THREE.InstancedMesh(this.shapes[k], this.materials[k], Math.max(1, stones.length));
      mesh.customDepthMaterial = this.depthMaterial;
      // only the sharpest of the sun's shadow maps can hold a stone's shadow: the others are spared the work
      mesh.onBeforeShadow = (renderer, object, camera, shadowCamera) => {
        if (shadowCamera.right - shadowCamera.left > 64) {
          mesh.userData.count = mesh.count;
          mesh.count = 0;
        }
      };
      mesh.onAfterShadow = () => {
        if (mesh.userData.count !== undefined) {
          mesh.count = mesh.userData.count;
          mesh.userData.count = undefined;
        }
      };
      mesh.count = stones.length;
      stones.forEach((st, i) => {
        this._e.set(st.tip, st.yaw, st.roll, 'YXZ');
        this._r.setFromEuler(this._e);
        this._m.compose(this._p.set(st.x, st.y, st.z), this._r, this._s.set(st.size * st.long, st.size * st.flat, st.size));
        mesh.setMatrixAt(i, this._m);
        mesh.setColorAt(i, this._c.setRGB(st.r, st.g, st.b));
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = `pebbles ${index}`;
      this.group.add(mesh);
      return mesh;
    });
    this.chunks.set(index, meshes);
  }

  /** Keep the stretch of road around the camera stocked. */
  update(camera) {
    if (this.density <= 0) return;
    const road = this.world.road;
    const q = this._q;
    const c = camera.position;
    const wanted = new Set();
    if (road.nearest(c.x, c.z, q) && q.dist < REACH + 8 && c.y - this.world.heightAt(c.x, c.z) < 30) {
      const total = Math.ceil(road.length / CHUNK);
      const span = Math.ceil(REACH / CHUNK) - 1; // (beyond that, all are too far to be seen, wherever in its stretch the camera is)
      const here = Math.floor(q.s / CHUNK);
      for (let k = -span; k <= span; k++) wanted.add((((here + k) % total) + total) % total);
    }
    for (const index of this.chunks.keys()) if (!wanted.has(index)) this.drop(index);
    for (const index of wanted) if (!this.chunks.has(index)) this.build(index);
  }
}
