// Draws the land. A quadtree picks coarse tiles far away and fine ones close
// by; every tile is a grid of 32 x 32 quads cut out of the height field.
import { THREE } from '../three.js';
import { extendMaterial } from '../render/extend.js';
import { GROUND_GLSL, GROUND_UNIFORMS } from './ground.js';
import { Heightfield } from './heightfield.js';
import { WORLD } from './layout.js';

const GRID = 32; // quads along one side of a tile
const ROOT = 512; // cells covered by a root tile
const RING = (GRID + 1) * (GRID + 1);

function makeIndex() {
  const idx = [];
  const at = (i, j) => i + j * (GRID + 1);
  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      // split along the same diagonal the height queries use
      idx.push(at(i, j), at(i, j + 1), at(i + 1, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1));
    }
  }
  // skirts: every border vertex has a twin hanging below it
  const border = [];
  for (let i = 0; i <= GRID; i++) border.push(at(i, 0));
  for (let j = 1; j <= GRID; j++) border.push(at(GRID, j));
  for (let i = GRID - 1; i >= 0; i--) border.push(at(i, GRID));
  for (let j = GRID - 1; j >= 1; j--) border.push(at(0, j));
  for (let k = 0; k < border.length; k++) {
    const a = border[k];
    const b = border[(k + 1) % border.length];
    const a2 = RING + k;
    const b2 = RING + ((k + 1) % border.length);
    idx.push(a, b, a2, b, b2, a2);
  }
  return { index: new THREE.BufferAttribute(new Uint16Array(idx), 1), border };
}

const TERRAIN = {
  uniforms: { ...GROUND_UNIFORMS, uTerrainNormal: { value: null } },
  vertexPars: 'varying vec3 vWPos;',
  vertexMain: 'vWPos = position;',
  fragmentPars: `
    varying vec3 vWPos;
    uniform sampler2D uTerrainNormal;
    ${GROUND_GLSL}
    Ground ground;`,
  fragmentColor: `
    ground = groundAt( vWPos, length( vViewPosition ) );
    diffuseColor.rgb = ground.albedo;`,
  fragmentSurface: 'roughnessFactor = ground.rough;',
  fragmentNormal: `
    {
      vec2 nxz = ( texture2D( uTerrainNormal, vWPos.xz / ${WORLD.size.toFixed(1)} + 0.5 ).rg * 2.0 - 1.0 ) / ${Heightfield.NORMAL_SCALE.toFixed(2)};
      vec3 nW = vec3( nxz.x, sqrt( max( 1.0 - dot( nxz, nxz ), 0.0 ) ), nxz.y );
      nW = normalize( nW + vec3( ground.tilt.x, 0.0, ground.tilt.y ) );
      normal = normalize( ( viewMatrix * vec4( nW, 0.0 ) ).xyz );
    }`,
  fragmentMaterial: `
    material.specularColor = vec3( 0.022 );
    material.specularF90 = 0.5;`,
};

export class Terrain {
  /**
   * @param heightfield  Heightfield
   * @param normalMap    texture from heightfield.normalTexture()
   */
  constructor(heightfield, normalMap) {
    this.hf = heightfield;
    this.group = new THREE.Group();
    this.group.name = 'terrain';
    TERRAIN.uniforms.uTerrainNormal.value = normalMap;
    this.material = extendMaterial(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide }), TERRAIN, 'terrain');
    this.material.userData.normalMap = normalMap;
    const { index, border } = makeIndex();
    this.index = index;
    this.border = border;
    this.tiles = new Map();
    this.frame = 0;
    this.detail = 1.25; // a tile is split when the camera is closer than detail x its size
    this.selected = [];
  }

  /** Build (or fetch) the mesh of the tile at cell (x0, z0) covering `size` cells. */
  tile(x0, z0, size) {
    const key = (x0 * 2048 + z0) * 16 + Math.log2(size / GRID);
    let t = this.tiles.get(key);
    if (t) return t;
    const { hf } = this;
    const stride = size / GRID;
    const pos = new Float32Array((RING + this.border.length) * 3);
    let lo = Infinity;
    let hi = -Infinity;
    for (let j = 0; j <= GRID; j++) {
      for (let i = 0; i <= GRID; i++) {
        const ci = x0 + i * stride;
        const cj = z0 + j * stride;
        const h = hf.data[ci + cj * hf.n];
        const o = (i + j * (GRID + 1)) * 3;
        pos[o] = ci * hf.cell - hf.half;
        pos[o + 1] = h;
        pos[o + 2] = cj * hf.cell - hf.half;
        if (h < lo) lo = h;
        if (h > hi) hi = h;
      }
    }
    const drop = stride * hf.cell * 0.35 + 0.5;
    for (let k = 0; k < this.border.length; k++) {
      const o = this.border[k] * 3;
      const p = (RING + k) * 3;
      pos[p] = pos[o];
      pos[p + 1] = pos[o + 1] - drop;
      pos[p + 2] = pos[o + 2];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    // The shader takes its normals from a texture; the attribute is still read by three.js, which moves
    // the point a shadow is looked up at along the vertex normal: a normal of zero length makes that
    // point undefined, and the land then shows no shadow of anything standing on it. So: straight up.
    const upright = new Float32Array(pos.length);
    for (let k = 1; k < upright.length; k += 3) upright[k] = 1;
    g.setAttribute('normal', new THREE.BufferAttribute(upright, 3));
    g.setIndex(this.index);
    const w = size * hf.cell;
    const cx = x0 * hf.cell - hf.half + w / 2;
    const cz = z0 * hf.cell - hf.half + w / 2;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, (lo + hi) / 2, cz), Math.hypot(w / 2, w / 2, (hi - lo) / 2 + drop));
    const mesh = new THREE.Mesh(g, this.material);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.visible = false;
    this.group.add(mesh);
    t = { mesh, lo, hi, cx, cz, w, used: 0 };
    this.tiles.set(key, t);
    return t;
  }

  select(x0, z0, size, cam) {
    const t = this.tile(x0, z0, size);
    if (size > GRID) {
      const dx = Math.max(Math.abs(cam.x - t.cx) - t.w / 2, 0);
      const dz = Math.max(Math.abs(cam.z - t.cz) - t.w / 2, 0);
      const dy = Math.max(t.lo - cam.y, cam.y - t.hi, 0);
      if (Math.hypot(dx, dy, dz) < t.w * this.detail) {
        const h = size / 2;
        this.select(x0, z0, h, cam);
        this.select(x0 + h, z0, h, cam);
        this.select(x0, z0 + h, h, cam);
        this.select(x0 + h, z0 + h, h, cam);
        return;
      }
    }
    t.used = this.frame;
    this.selected.push(t);
  }

  /** Choose the tiles to draw for a camera position. */
  update(cam) {
    this.frame++;
    for (const t of this.selected) t.mesh.visible = false;
    this.selected.length = 0;
    const roots = (this.hf.n - 1) / ROOT;
    for (let j = 0; j < roots; j++) for (let i = 0; i < roots; i++) this.select(i * ROOT, j * ROOT, ROOT, cam);
    for (const t of this.selected) t.mesh.visible = true;
    // forget tiles that have not been needed for a while
    if (this.frame % 240 === 0 && this.tiles.size > 700) {
      for (const [key, t] of this.tiles) {
        if (this.frame - t.used > 600) {
          this.group.remove(t.mesh);
          t.mesh.geometry.dispose();
          this.tiles.delete(key);
        }
      }
    }
  }
}
