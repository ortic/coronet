// The plant pictures of the game (assets/veg, made by tools/veg): atlases of photographed twigs,
// boughs and small plants with their coverage and normals, and tiling bark.
import { THREE } from '../three.js';
import { loadJson, loadPixels, loadTexture } from '../render/assets.js';

let index = null;
const atlases = new Map();
const barks = new Map();

const vegIndex = () => (index ||= loadJson('veg/veg.json'));

/**
 * Smaller copies of a picture with coverage, down to one pixel.
 * Colours are averaged by coverage (what is not there has no say), and the coverage of each copy
 * is scaled so that as much of it passes the cut-off as in the full picture: foliage keeps its
 * density in the distance instead of thinning away. Where the copies get too coarse to show
 * single leaves, their edges are roughened, so that a twig far away ends in a leafy fringe and
 * not in a smooth blob.
 */
function mipmaps(data, size) {
  const levels = [{ data, width: size, height: size }];
  let wanted = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] >= 128) wanted++;
  wanted /= data.length / 4;
  let src = data;
  let level = 0;
  for (let s = size >> 1; s >= 1; s >>= 1) {
    level++;
    const dst = new Uint8Array(s * s * 4);
    const w = s * 2;
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;
        let pr = 0;
        let pg = 0;
        let pb = 0;
        for (let k = 0; k < 4; k++) {
          const i = ((y * 2 + (k >> 1)) * w + x * 2 + (k & 1)) * 4;
          const al = src[i + 3];
          r += src[i] * al;
          g += src[i + 1] * al;
          b += src[i + 2] * al;
          a += al;
          pr += src[i];
          pg += src[i + 1];
          pb += src[i + 2];
        }
        const o = (y * s + x) * 4;
        if (a > 0) {
          dst[o] = r / a;
          dst[o + 1] = g / a;
          dst[o + 2] = b / a;
        } else {
          dst[o] = pr / 4;
          dst[o + 1] = pg / 4;
          dst[o + 2] = pb / 4;
        }
        dst[o + 3] = a / 4;
      }
    }
    src = dst;
    // what is shown of this copy (the next one is made from the plain averages)
    const out = new Uint8Array(dst);
    if (wanted > 0.002 && s > 2) {
      const hist = new Uint32Array(256);
      for (let i = 3; i < dst.length; i += 4) hist[dst[i]]++;
      // the coverage value above which `wanted` of the pixels lie
      let need = wanted * s * s;
      let cut = 255;
      for (; cut > 1; cut--) {
        need -= hist[cut];
        if (need <= 0) break;
      }
      const k = Math.min(128 / Math.max(cut, 1), 4);
      const rough = level < 3 ? 0 : level === 3 ? 56 : level === 4 ? 100 : 128;
      for (let i = 3, n = 0; i < out.length; i += 4, n++) {
        let h = Math.imul(n ^ (level * 0x9e3779b1), 0x85ebca6b);
        h ^= h >>> 13;
        h = Math.imul(h, 0xc2b2ae35);
        h ^= h >>> 16;
        const v = out[i] * k + (((h >>> 0) / 4294967296) - 0.5) * rough;
        out[i] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
    }
    levels.push({ data: out, width: s, height: s });
  }
  return levels;
}

/**
 * One of the atlases: 'leaf' (twigs and boughs of the trees) or 'cover' (plants of the ground).
 * Returns { map (colour with coverage), normal (x, y of the surface normal; blue: how much light
 * passes through), size, tiles: { name: { u0, v0, u1, v1, w, h (metres), ox, oy (the point it grows
 * from, metres from its lower left corner), mean: [r, g, b] } } }.
 * Texture rows run from the top of the picture: v = 0 is its upper edge.
 */
export async function loadVegAtlas(name, { anisotropy = 8 } = {}) {
  if (atlases.has(name)) return atlases.get(name);
  const promise = (async () => {
    const meta = (await vegIndex())[name];
    const [colour, cover, normal] = await Promise.all([
      loadPixels(`veg/${name}_c.jpg`),
      loadPixels(`veg/${name}_a.png`),
      loadTexture(`veg/${name}_n.jpg`, { repeat: false, anisotropy }),
    ]);
    const size = colour.width;
    const data = new Uint8Array(colour.data.buffer.slice(0));
    for (let i = 0; i < size * size; i++) data[i * 4 + 3] = cover.data[i * 4];
    const map = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    map.mipmaps = mipmaps(data, size);
    map.generateMipmaps = false;
    map.colorSpace = THREE.SRGBColorSpace;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.magFilter = THREE.LinearFilter;
    map.anisotropy = anisotropy;
    map.needsUpdate = true;
    normal.flipY = false;
    normal.needsUpdate = true;
    const tiles = {};
    for (const [key, t] of Object.entries(meta.tiles)) {
      tiles[key] = {
        u0: t.x / size,
        v0: t.y / size,
        u1: (t.x + t.w) / size,
        v1: (t.y + t.h) / size,
        w: t.mw,
        h: t.mh,
        ox: t.ox,
        oy: t.oy,
        mean: t.mean,
      };
    }
    return { map, normal, size, tiles };
  })();
  atlases.set(name, promise);
  return promise;
}

/** Bark of 'lime', 'beech', 'apple' or 'spruce': { map, normalMap, mean: [r, g, b] }, tiling. */
export async function loadBark(name, { anisotropy = 8 } = {}) {
  if (barks.has(name)) return barks.get(name);
  const promise = (async () => {
    const meta = (await vegIndex()).bark[name];
    const [map, normalMap] = await Promise.all([
      loadTexture(`veg/bark_${name}_c.jpg`, { srgb: true, anisotropy }),
      loadTexture(`veg/bark_${name}_n.jpg`, { anisotropy }),
    ]);
    return { map, normalMap, mean: meta.mean };
  })();
  barks.set(name, promise);
  return promise;
}
