// The ground as a grid of heights: the natural terrain with the road bed and
// the farmyard worked into it. The same grid feeds the terrain mesh, the grass
// and the car's suspension, so they always agree.
import { WORLD, ROAD, FARM } from './layout.js';
import { Road } from './road.js';
import { clamp, lerp, smoothstep } from './noise.js';

export class Heightfield {
  constructor() {
    this.size = WORLD.size;
    this.cell = WORLD.cell;
    this.half = WORLD.size / 2;
    this.n = WORLD.size / WORLD.cell + 1;
    this.data = new Float32Array(this.n * this.n);
  }

  /**
   * @param ground  (x, z) => natural height
   * @param road    Road
   */
  build(ground, road) {
    const { n, cell, half, data } = this;
    const q = {};
    // The yard lies level with the road beside it and follows the road's gentle grade.
    const z0 = FARM.z - FARM.yardHalf[1] - 44;
    const span = 2 * FARM.yardHalf[1] + 88;
    const profile = new Float32Array(Math.ceil(span / 2) + 1);
    for (let k = 0; k < profile.length; k++) {
      const near = road.nearest(FARM.x + FARM.yardHalf[0], z0 + k * 2, {});
      profile[k] = road.at(road.y, near.i, near.t) - 0.16;
    }
    this.yardHeight = (z) => {
      const f = clamp((z - z0) / 2, 0, profile.length - 1.001);
      const k = Math.floor(f);
      return profile[k] + (profile[k + 1] - profile[k]) * (f - k);
    };
    for (let j = 0; j < n; j++) {
      const z = j * cell - half;
      for (let i = 0; i < n; i++) {
        const x = i * cell - half;
        let h = ground(x, z);
        const fx = Math.max(Math.abs(x - FARM.x) - FARM.yardHalf[0], 0);
        const fz = Math.max(Math.abs(z - FARM.z) - FARM.yardHalf[1], 0);
        const fd = Math.hypot(fx, fz);
        if (fd < 40) h = lerp(this.yardHeight(z), h, smoothstep(0, 40, fd));
        // road bed
        if (road.nearest(x, z, q) && q.dist < 36) {
          h = lerp(h, Heightfield.bed(road, q), Road.influence(q.dist));
        }
        data[i + j * n] = h;
      }
    }
  }

  /** Height the land is drawn towards next to and under the road. */
  static bed(road, q) {
    const a = Math.abs(q.d);
    const inner = road.surface(q.i, q.t, clamp(q.d, -ROAD.shoulder, ROAD.shoulder));
    // The land stays below the road so it never shows through, and falls away
    // a little further out like a shallow ditch.
    return inner - ROAD.bedDrop - 0.075 * clamp(a - ROAD.shoulder, 0, 4);
  }

  /**
   * Height of the road's own surface including its grassy bank, or -Infinity
   * where the road does not cover the land. q: result of road.nearest().
   */
  static roadTop(road, q) {
    const a = Math.abs(q.d);
    if (a > ROAD.skirt) return -Infinity;
    const s = q.d < 0 ? -1 : 1;
    if (a <= ROAD.shoulder) return road.surface(q.i, q.t, q.d);
    const k = (a - ROAD.shoulder) / (ROAD.skirt - ROAD.shoulder);
    return road.surface(q.i, q.t, s * ROAD.shoulder) - ROAD.skirtDrop * k;
  }

  /** Height at (x, z), interpolated exactly like the terrain mesh's triangles. */
  heightAt(x, z) {
    const { n, cell, half, data } = this;
    const fx = clamp((x + half) / cell, 0, n - 1.0001);
    const fz = clamp((z + half) / cell, 0, n - 1.0001);
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const u = fx - i;
    const v = fz - j;
    const k = i + j * n;
    const h00 = data[k];
    const h10 = data[k + 1];
    const h01 = data[k + n];
    const h11 = data[k + n + 1];
    return u + v <= 1 ? h00 + u * (h10 - h00) + v * (h01 - h00) : h11 + (1 - u) * (h01 - h11) + (1 - v) * (h10 - h11);
  }

  /** Smooth surface normal at (x, z); writes into out[0..2]. */
  normalAt(x, z, out) {
    const e = this.cell * 0.5;
    const dx = this.heightAt(x + e, z) - this.heightAt(x - e, z);
    const dz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    const l = Math.hypot(dx, 2 * e, dz);
    out[0] = -dx / l;
    out[1] = (2 * e) / l;
    out[2] = -dz / l;
    return out;
  }

  /** Heights as a float texture (one texel per grid point), for the vertex shaders. */
  heightTexture(THREE) {
    const t = new THREE.DataTexture(this.data, this.n, this.n, THREE.RedFormat, THREE.FloatType);
    t.minFilter = t.magFilter = THREE.NearestFilter;
    t.needsUpdate = true;
    return t;
  }

  /** Surface normals as a texture: (x, z) components, scaled by NORMAL_SCALE, in two bytes. */
  normalTexture(THREE) {
    const { n, cell, data } = this;
    const m = n - 1;
    const out = new Uint8Array(m * m * 2);
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < m; i++) {
        // texel centre sits in the middle of a grid cell
        const k = i + j * n;
        const dx = (data[k + 1] + data[k + n + 1] - data[k] - data[k + n]) * 0.5;
        const dz = (data[k + n] + data[k + n + 1] - data[k] - data[k + 1]) * 0.5;
        const l = Math.hypot(dx, cell, dz);
        const o = (i + j * m) * 2;
        out[o] = clamp(Math.round((-dx / l) * Heightfield.NORMAL_SCALE * 127.5 + 127.5), 0, 255);
        out[o + 1] = clamp(Math.round((-dz / l) * Heightfield.NORMAL_SCALE * 127.5 + 127.5), 0, 255);
      }
    }
    const t = new THREE.DataTexture(out, m, m, THREE.RGFormat);
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  }
}

Heightfield.NORMAL_SCALE = 1.6;
