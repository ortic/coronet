// Loading pictures that ship with the game (assets/…).
import { THREE } from '../three.js';

const BASE = new URL('../../assets/', import.meta.url);

/** Address of a file below assets/. */
export const assetUrl = (path) => new URL(path, BASE).href;

/**
 * Fetch a file below assets/ and read it with `read(response)`. A connection that drops for a moment
 * is tried again; a file that is not there is not.
 */
async function fetchFile(path, read, tries = 3) {
  let error;
  for (let attempt = 0; attempt < tries; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 500 * attempt));
    try {
      const response = await fetch(assetUrl(path));
      if (response.ok) return await read(response);
      error = new Error(`Could not load ${path}: ${response.status}`);
      if (response.status >= 400 && response.status < 500) break;
    } catch (e) {
      error = new Error(`Could not load ${path}: ${e && e.message ? e.message : e}`);
    }
  }
  throw error;
}

/**
 * A picture as an <img> element, fully decoded. Its bytes are fetched like any other file and
 * handed to the element as a blob: that way the picture always counts as the page's own, and
 * may be read back from a canvas or given to WebGL even where the page runs in a sandboxed frame.
 */
export async function loadImage(path) {
  const url = URL.createObjectURL(await fetchFile(path, (response) => response.blob()));
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  try {
    try {
      await img.decode();
    } catch {
      // some browsers refuse decode() for very large pictures but load them all the same
      if (!img.complete || !img.naturalWidth) {
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = () => reject(new Error(`Could not read ${path}`));
        });
      }
    }
  } finally {
    // the decoded picture stays; the address is not needed again
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  if (!img.naturalWidth) throw new Error(`Could not read ${path}`);
  return img;
}

/** A JSON file below assets/. */
export async function loadJson(path) {
  return fetchFile(path, (response) => response.json());
}

/**
 * A picture as a texture.
 *   srgb        colours (true) or plain numbers such as normals and roughness (false)
 *   repeat      tile it (true) or clamp it at the edges
 *   maxSize     scale it down to at most this many pixels on its longer side
 */
export async function loadTexture(path, { srgb = false, repeat = true, anisotropy = 8, mipmaps = true, maxSize = 0 } = {}) {
  let image = await loadImage(path);
  if (maxSize && Math.max(image.naturalWidth, image.naturalHeight) > maxSize) {
    const k = maxSize / Math.max(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.naturalWidth * k);
    canvas.height = Math.round(image.naturalHeight * k);
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    image = canvas;
  }
  const t = new THREE.Texture(image);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.generateMipmaps = mipmaps;
  t.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

/** The pixels of a picture, RGBA bytes, rows from the top. */
export async function loadPixels(path, size = 0) {
  const image = await loadImage(path);
  const canvas = document.createElement('canvas');
  canvas.width = size || image.naturalWidth;
  canvas.height = size || image.naturalHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/**
 * Several pictures of the same size as the layers of one array texture.
 * Rows are stored from the bottom, as three.js expects of textures.
 */
export async function loadTextureArray(paths, { srgb = false, size = 1024, anisotropy = 8 } = {}) {
  const data = new Uint8Array(size * size * 4 * paths.length);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const images = await Promise.all(paths.map((path) => loadImage(path)));
  for (let i = 0; i < paths.length; i++) {
    const image = images[i];
    ctx.save();
    ctx.translate(0, size);
    ctx.scale(1, -1);
    ctx.drawImage(image, 0, 0, size, size);
    ctx.restore();
    data.set(ctx.getImageData(0, 0, size, size).data, i * size * size * 4);
  }
  const t = new THREE.DataArrayTexture(data, size, size, paths.length);
  t.format = THREE.RGBAFormat;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}
