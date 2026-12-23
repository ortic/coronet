// Procedural textures shared by the ground materials.
import { THREE } from '../three.js';
import { rng } from './noise.js';

/** Tileable value noise: `period` lattice cells across the tile. */
function tileNoise(size, period, seed) {
  const r = rng(seed);
  const lattice = new Float32Array(period * period);
  for (let i = 0; i < lattice.length; i++) lattice[i] = r();
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const fy = (y / size) * period;
    const y0 = Math.floor(fy);
    const ty = fy - y0;
    const sy = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * period;
      const x0 = Math.floor(fx);
      const tx = fx - x0;
      const sx = tx * tx * (3 - 2 * tx);
      const a = lattice[(x0 % period) + (y0 % period) * period];
      const b = lattice[((x0 + 1) % period) + (y0 % period) * period];
      const c = lattice[(x0 % period) + ((y0 + 1) % period) * period];
      const d = lattice[((x0 + 1) % period) + ((y0 + 1) % period) * period];
      out[x + y * size] = a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    }
  }
  return out;
}

/** Tileable fractal noise, 0..1. */
function tileFbm(size, basePeriod, octaves, seed) {
  const out = new Float32Array(size * size);
  let amp = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    const n = tileNoise(size, basePeriod << o, seed + o * 31);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
    norm += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= norm;
  return out;
}

/**
 * Four independent tileable noises in the channels of one texture:
 *   r: soft clumps, g: broad patches, b: fine grain, a: speckle (sparse bright dots)
 */
export function makeDetailTexture(size = 512) {
  const r = tileFbm(size, 4, 5, 11);
  const g = tileFbm(size, 2, 4, 23);
  const b = tileFbm(size, 32, 3, 37);
  const rand = rng(99);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = r[i] * 255;
    data[i * 4 + 1] = g[i] * 255;
    data[i * 4 + 2] = b[i] * 255;
    const s = rand();
    data[i * 4 + 3] = s > 0.93 ? 255 : s > 0.8 ? 150 : s * 110;
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Wrap raw RGBA bytes as a texture stretched over the whole map. */
export function makeMapTexture(data, size, { srgb = false, nearest = false } = {}) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.minFilter = nearest ? THREE.NearestFilter : THREE.LinearMipmapLinearFilter;
  t.magFilter = nearest ? THREE.NearestFilter : THREE.LinearFilter;
  t.generateMipmaps = !nearest;
  t.needsUpdate = true;
  return t;
}

/**
 * Distance to the road's centre line as a texture (0..1 = 0..range metres),
 * so shaders can tell pavement, verge and field apart.
 */
export function makeRoadDistanceTexture(road, { size = 2048, extent = 2560, range = 24 } = {}) {
  const data = new Uint8Array(size * size).fill(255);
  const scale = size / extent;
  const reach = Math.ceil(range * scale) + 1;
  const sub = 4; // points per road sample, so the distance is smooth along the road
  for (let i = 0; i < road.count; i++) {
    const j = (i + 1) % road.count;
    for (let k = 0; k < sub; k++) {
      const t = k / sub;
      const cx = (road.x[i] + (road.x[j] - road.x[i]) * t + extent / 2) * scale;
      const cz = (road.z[i] + (road.z[j] - road.z[i]) * t + extent / 2) * scale;
      const x0 = Math.max(0, Math.floor(cx - reach));
      const x1 = Math.min(size - 1, Math.ceil(cx + reach));
      const z0 = Math.max(0, Math.floor(cz - reach));
      const z1 = Math.min(size - 1, Math.ceil(cz + reach));
      for (let z = z0; z <= z1; z++) {
        const dz = z + 0.5 - cz;
        for (let x = x0; x <= x1; x++) {
          const dx = x + 0.5 - cx;
          const v = (Math.sqrt(dx * dx + dz * dz) / scale / range) * 255;
          const o = x + z * size;
          if (v < data[o]) data[o] = v;
        }
      }
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RedFormat);
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return { texture: t, extent, range };
}
