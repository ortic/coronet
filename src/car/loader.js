// Loads assets/coronet.json (written by tools/build-car.mjs) into three.js geometries.
import { THREE } from '../three.js';

const ARRAYS = {
  f32: [Float32Array, false],
  i16n: [Int16Array, true],
  u8n: [Uint8Array, true],
  u16: [Uint16Array, false],
  u32: [Uint32Array, false],
};

function decodeBase64(text) {
  const bin = atob(text);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

function attribute(buffer, d) {
  const [Type, normalized] = ARRAYS[d.t];
  return new THREE.BufferAttribute(new Type(buffer, d.o, d.n * d.c), d.c, normalized);
}

// A symmetric part is stored as its left half: append the same vertices with x
// turned round, and the triangles with their winding reversed.
function mirrored(source) {
  const count = source.attributes.position.count;
  const geometry = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(source.attributes)) {
    const array = new a.array.constructor(a.array.length * 2);
    array.set(a.array);
    array.set(a.array, a.array.length);
    if (name === 'position' || name === 'normal') {
      for (let i = a.array.length; i < array.length; i += a.itemSize) array[i] = -array[i];
    }
    geometry.setAttribute(name, new THREE.BufferAttribute(array, a.itemSize, a.normalized));
  }
  const src = source.index.array;
  const index = new (count * 2 > 65535 ? Uint32Array : Uint16Array)(src.length * 2);
  index.set(src);
  for (let i = 0; i < src.length; i += 3) {
    index[src.length + i] = src[i] + count;
    index[src.length + i + 1] = src[i + 2] + count;
    index[src.length + i + 2] = src[i + 1] + count;
  }
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return geometry;
}

/**
 * @returns {Promise<{dim: object, meshes: Array<{name, material, node, geometry}>}>}
 */
export async function loadCarAsset(url, onProgress) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url}: ${response.status}`);
  // Read as a stream so a progress bar can show bytes received.
  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    if (onProgress) onProgress(received);
  }
  const json = JSON.parse(await new Blob(chunks).text());
  const buffer = decodeBase64(json.data);
  const meshes = json.meshes.map((m) => {
    let geometry = new THREE.BufferGeometry();
    for (const [name, d] of Object.entries(m.attrs)) geometry.setAttribute(name, attribute(buffer, d));
    geometry.setIndex(attribute(buffer, m.index));
    if (m.mirror) geometry = mirrored(geometry);
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    return { name: m.name, material: m.material, node: m.node, geometry };
  });
  return { dim: json.dim, nodes: json.nodes || {}, anchors: json.anchors || {}, meshes };
}
