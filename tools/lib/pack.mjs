// Writes a set of meshes into one JSON file: a small directory plus all vertex
// data as one base64 block. Plain text, so it can be hosted anywhere.
import { writeFileSync } from 'node:fs';

const TYPES = {
  f32: (a) => Float32Array.from(a),
  i16n: (a) => Int16Array.from(a, (v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767)),
  u8n: (a) => Uint8Array.from(a, (v) => Math.round(Math.max(0, Math.min(1, v)) * 255)),
  u16: (a) => Uint16Array.from(a),
  u32: (a) => Uint32Array.from(a),
};

export class AssetWriter {
  constructor() {
    this.chunks = [];
    this.size = 0;
    this.meshes = [];
    this.extra = {};
  }

  put(array, type, itemSize) {
    const typed = TYPES[type](array);
    const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
    const pad = (4 - (this.size % 4)) % 4;
    if (pad) this.chunks.push(new Uint8Array(pad));
    const offset = this.size + pad;
    this.chunks.push(bytes);
    this.size = offset + bytes.length;
    return { o: offset, n: typed.length / itemSize, c: itemSize, t: type };
  }

  /**
   * @param name     unique mesh name
   * @param material material key, resolved by the game
   * @param geo      { positions, normals, indices, uvs?, ao? }
   * @param node     name of the moving part this mesh belongs to (default: the body)
   * @param mirror   the mesh is the left half of a part that is symmetric about x = 0
   */
  add(name, material, geo, node = 'body', { mirror = false } = {}) {
    const count = geo.positions.length / 3;
    const attrs = { position: this.put(geo.positions, 'f32', 3), normal: this.put(geo.normals, 'i16n', 3) };
    if (geo.uvs) attrs.uv = this.put(geo.uvs, 'f32', 2);
    if (geo.ao) attrs.ao = this.put(geo.ao, 'u8n', 1);
    if (geo.stripe) attrs.stripe = this.put(geo.stripe, 'f32', 1);
    const index = this.put(geo.indices, count > 65535 ? 'u32' : 'u16', 1);
    const mesh = { name, material, node, attrs, index };
    // a mesh marked like this is one half of a symmetric part: the loader adds the other
    if (mirror) mesh.mirror = true;
    this.meshes.push(mesh);
    this.triangles = (this.triangles || 0) + (geo.indices.length / 3) * (mirror ? 2 : 1);
    return count;
  }

  write(path) {
    const all = Buffer.concat(this.chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength)));
    const json = { format: 1, ...this.extra, meshes: this.meshes, data: all.toString('base64') };
    writeFileSync(path, JSON.stringify(json));
    return all.length;
  }
}
