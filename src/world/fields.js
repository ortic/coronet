// The patchwork of farmland: which crop grows where. Fields are the cells of a
// jittered grid (a Voronoi diagram); woods and the farmyard are drawn over them.
import { WORLD, FARM, WOODS, NEAR_EXTENT, makeOutside } from './layout.js';
import { hash2, makeNoise, smoothstep, clamp } from './noise.js';

export const FIELD = { MEADOW: 0, STUBBLE: 1, PLOWED: 2, CLOVER: 3, WOOD: 4, YARD: 5, PASTURE: 6 };

// Ground colours (sRGB 0..255): what the land looks like from far away.
const COLOURS = {
  [FIELD.MEADOW]: [88, 114, 48],
  [FIELD.STUBBLE]: [132, 112, 56],
  [FIELD.PLOWED]: [82, 71, 62],
  [FIELD.CLOVER]: [66, 100, 46],
  [FIELD.WOOD]: [44, 52, 30],
  [FIELD.YARD]: [124, 112, 93],
  [FIELD.PASTURE]: [100, 122, 54],
};

// How much grass grows on each (0..1).
const GRASS = {
  [FIELD.MEADOW]: 1,
  [FIELD.STUBBLE]: 1,
  [FIELD.PLOWED]: 0,
  [FIELD.CLOVER]: 1,
  [FIELD.WOOD]: 0.25,
  [FIELD.YARD]: 0,
  [FIELD.PASTURE]: 1,
};

const CELL = 185;

export class Fields {
  constructor() {
    this.noise = makeNoise(WORLD.seed + 7);
    this.outside = makeOutside();
    this.strips = new Map(); // per field: the width of its strips, or 0 (see at())
  }

  /** Signed "woodness": > 0 inside a wood, with a ragged edge. */
  wood(x, z) {
    const { fbm } = this.noise;
    const ragged = fbm(x / 60, z / 60, 3) * 0.22;
    let w = -1;
    for (const [cx, cz, rx, rz, rot] of WOODS) {
      const c = Math.cos(rot);
      const s = Math.sin(rot);
      const dx = x - cx;
      const dz = z - cz;
      const u = (dx * c + dz * s) / rx;
      const v = (-dx * s + dz * c) / rz;
      w = Math.max(w, 1 - Math.hypot(u, v) + ragged);
    }
    // the hills around the valley are wooded, with clearings
    const r = Math.hypot(x, z);
    if (r > 1600) {
      const hills = smoothstep(1650, 2150, r) * (0.55 + fbm(x / 500 + 9, z / 500, 2)) - 0.42;
      w = Math.max(w, hills + ragged);
    }
    return w;
  }

  /** Signed distance to the farmyard's outline (negative inside). */
  yard(x, z) {
    const r = 9;
    const fx = Math.abs(x - FARM.x) - FARM.yardHalf[0] + r;
    const fz = Math.abs(z - FARM.z) - FARM.yardHalf[1] + r;
    return Math.min(Math.max(fx, fz), 0) + Math.hypot(Math.max(fx, 0), Math.max(fz, 0)) - r;
  }

  /**
   * What is at (x, z). Writes into `out`: type, rnd (0..1 per field), angle (row
   * direction, radians), edge (rough distance to the field's border, metres),
   * strip (distance to the next strip of the same field, where it lies in strips: see below;
   * else Infinity), wood (signed woodness).
   */
  at(x, z, out = {}) {
    const yard = this.yard(x, z);
    out.wood = -1;
    out.strip = Infinity;
    if (yard < 0) {
      out.type = FIELD.YARD;
      out.rnd = 0.5;
      out.angle = 0;
      out.edge = -yard;
      return out;
    }
    const gx = Math.floor(x / CELL);
    const gz = Math.floor(z / CELL);
    let d1 = Infinity;
    let d2 = Infinity;
    let bx = 0;
    let bz = 0;
    for (let j = gz - 1; j <= gz + 1; j++) {
      for (let i = gx - 1; i <= gx + 1; i++) {
        const sx = (i + 0.2 + 0.6 * hash2(i, j, 1)) * CELL;
        const sz = (j + 0.2 + 0.6 * hash2(i, j, 2)) * CELL;
        const d = (x - sx) * (x - sx) + (z - sz) * (z - sz);
        if (d < d1) {
          d2 = d1;
          d1 = d;
          bx = i;
          bz = j;
        } else if (d < d2) d2 = d;
      }
    }
    out.rnd = hash2(bx, bz, 3);
    out.angle = hash2(bx, bz, 4) * Math.PI;
    out.edge = (Math.sqrt(d2) - Math.sqrt(d1)) * 0.5;
    const w = (out.wood = this.wood(x, z));
    if (w > 0) {
      out.type = FIELD.WOOD;
      out.edge = Math.min(out.edge, w * 150);
      return out;
    }
    out.edge = Math.min(out.edge, yard);
    // The fields at the farm are set: meadow with the orchard on its own side of the
    // road, a harvested field across it.
    const sx = (bx + 0.2 + 0.6 * hash2(bx, bz, 1)) * CELL;
    const sz = (bz + 0.2 + 0.6 * hash2(bx, bz, 2)) * CELL;
    const fromFarm = Math.hypot(sx - FARM.x, sz - FARM.z);
    if (fromFarm < 260) {
      const across = sx > FARM.x + FARM.yardHalf[0] + 4;
      out.type = across ? FIELD.STUBBLE : FIELD.MEADOW;
      if (across) out.rnd = 0.55 + 0.2 * out.rnd;
      else out.rnd = 0.3 + 0.3 * out.rnd;
      return out;
    }
    let pick = hash2(bx, bz, 5);
    // On the hills outside the circuit the land was never thrown together into large fields: it lies
    // in long strips, each farmer's with its own crop, along the way the plough goes.
    const key = bx * 4096 + bz;
    let width = this.strips.get(key);
    if (width === undefined) {
      width = this.outside(sx, sz) > 230 ? 34 + 44 * hash2(bx, bz, 6) : 0;
      this.strips.set(key, width);
    }
    if (width > 0) {
      const across = (-x * Math.sin(out.angle) + z * Math.cos(out.angle)) / width;
      const k = Math.floor(across);
      pick = hash2(bx * 31 + k, bz * 17 - k * 7, 5);
      out.rnd = hash2(bx * 31 + k, bz * 17 - k * 7, 3);
      out.strip = (0.5 - Math.abs(across - k - 0.5)) * width;
    }
    out.type =
      pick < 0.3 ? FIELD.MEADOW : pick < 0.58 ? FIELD.STUBBLE : pick < 0.68 ? FIELD.PLOWED : pick < 0.82 ? FIELD.CLOVER : FIELD.PASTURE;
    return out;
  }

  /**
   * Rasterise a square of the map for the shaders.
   * colour: RGBA8, rgb = ground colour (sRGB), a = how much grass grows
   * info:   RGBA8, r = type * 32, g = row angle, b = per-field random, a = distance to the border (0..25 m)
   * With `far` the alpha of colour carries the woodness instead (0.5 = edge of the wood).
   */
  bake(size, extent, far = false) {
    const colour = new Uint8Array(size * size * 4);
    const info = far ? null : new Uint8Array(size * size * 4);
    const f = {};
    const scale = extent / size;
    const { fbm } = this.noise;
    const m = COLOURS[FIELD.MEADOW];
    for (let j = 0; j < size; j++) {
      const z = (j + 0.5) * scale - extent / 2;
      for (let i = 0; i < size; i++) {
        const x = (i + 0.5) * scale - extent / 2;
        this.at(x, z, f);
        const c = COLOURS[f.type];
        // every field has its own tint
        const tint = 0.88 + 0.24 * f.rnd + (far ? 0 : 0.08 * fbm(x / 90, z / 90, 2));
        // field borders: a strip of rough grass
        const edge = Math.min(f.edge, f.strip);
        const border = f.type === FIELD.WOOD || f.type === FIELD.YARD ? 0 : 1 - smoothstep(1.2, 3.6, edge);
        const o = (i + j * size) * 4;
        colour[o] = Math.min(255, (c[0] + (m[0] * 0.9 - c[0]) * border) * tint);
        colour[o + 1] = Math.min(255, (c[1] + (m[1] * 0.9 - c[1]) * border) * tint);
        colour[o + 2] = Math.min(255, (c[2] + (m[2] * 0.9 - c[2]) * border) * tint);
        if (far) {
          colour[o + 3] = clamp(127.5 + f.wood * 600, 0, 255);
        } else {
          colour[o + 3] = 255 * Math.max(GRASS[f.type], border);
          info[o] = f.type * 32;
          info[o + 1] = (f.angle / Math.PI) * 255;
          info[o + 2] = f.rnd * 255;
          info[o + 3] = clamp((edge / 25) * 255, 0, 255);
        }
      }
    }
    return { colour, info, size, extent };
  }

  bakeNear(size = 2048) {
    return this.bake(size, NEAR_EXTENT, false);
  }

  bakeFar(size = 1024) {
    return this.bake(size, WORLD.size, true);
  }
}
