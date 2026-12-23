// Bakes how much of the sky every place in the farmyard sees, into a volume the
// farm's materials read (assets/farm/occlusion.png + occlusion.json). It makes
// the shade under eaves and galleries and inside the open shed, for any sky.
//
//   node tools/farm/bake-occlusion.mjs [cell size in metres, default 0.25]
//
// The farm is laid out exactly as the game does it (src/world/farm.js), the solid
// parts are turned into voxels, and from every free voxel rays are sent over the
// upper hemisphere: the share that gets out is what is stored.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { layOut } from './lay.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const cell = Number(process.argv[2]) || 0.25;
const t0 = performance.now();
const { kit, world } = await layOut({ solids: true });
const tri = kit.solids;

// the box the volume fills: the yard, from under the ground to above the ridges
const min = [-806, 518.6, 154];
const max = [-752, 532.6, 222];
const nx = Math.round((max[0] - min[0]) / cell);
const ny = Math.round((max[1] - min[1]) / cell);
const nz = Math.round((max[2] - min[2]) / cell);
const at = (x, y, z) => x + nx * (y + ny * z);
const solid = new Uint8Array(nx * ny * nz);

// --- the land
for (let z = 0; z < nz; z++) {
  for (let x = 0; x < nx; x++) {
    const g = world.heightfield.heightAt(min[0] + (x + 0.5) * cell, min[2] + (z + 0.5) * cell);
    const top = Math.min(ny, Math.floor((g - min[1]) / cell + 0.5));
    for (let y = 0; y < top; y++) solid[at(x, y, z)] = 1;
  }
}
// --- the buildings: every voxel a solid triangle passes through
let used = 0;
for (let i = 0; i < tri.length; i += 9) {
  const a = [(tri[i] - min[0]) / cell, (tri[i + 1] - min[1]) / cell, (tri[i + 2] - min[2]) / cell];
  const b = [(tri[i + 3] - min[0]) / cell, (tri[i + 4] - min[1]) / cell, (tri[i + 5] - min[2]) / cell];
  const c = [(tri[i + 6] - min[0]) / cell, (tri[i + 7] - min[1]) / cell, (tri[i + 8] - min[2]) / cell];
  const lo = [0, 1, 2].map((k) => Math.min(a[k], b[k], c[k]));
  const hi = [0, 1, 2].map((k) => Math.max(a[k], b[k], c[k]));
  if (hi[0] < 0 || hi[1] < 0 || hi[2] < 0 || lo[0] > nx || lo[1] > ny || lo[2] > nz) continue;
  used++;
  const ab = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const ac = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
  const n = Math.max(1, Math.ceil(Math.max(ab, ac) * 3.2));
  for (let u = 0; u <= n; u++) {
    for (let v = 0; v <= n - u; v++) {
      const s = u / n;
      const t = v / n;
      const x = Math.floor(a[0] + (b[0] - a[0]) * s + (c[0] - a[0]) * t);
      const y = Math.floor(a[1] + (b[1] - a[1]) * s + (c[1] - a[1]) * t);
      const z = Math.floor(a[2] + (b[2] - a[2]) * s + (c[2] - a[2]) * t);
      if (x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz) solid[at(x, y, z)] = 1;
    }
  }
}
console.log(`${nx} x ${ny} x ${nz} voxels of ${cell} m, ${used} of ${tri.length / 9} solid triangles inside, ${(performance.now() - t0).toFixed(0)} ms`);

// --- what is outside: everything the open air reaches from above
const outside = new Uint8Array(nx * ny * nz);
{
  const stack = [];
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) if (!solid[at(x, ny - 1, z)]) stack.push(at(x, ny - 1, z));
  for (const i of stack) outside[i] = 1;
  while (stack.length) {
    const i = stack.pop();
    const x = i % nx;
    const y = Math.floor(i / nx) % ny;
    const z = Math.floor(i / (nx * ny));
    const tryAt = (j) => {
      if (!solid[j] && !outside[j]) {
        outside[j] = 1;
        stack.push(j);
      }
    };
    if (x > 0) tryAt(i - 1);
    if (x < nx - 1) tryAt(i + 1);
    if (y > 0) tryAt(i - nx);
    if (y < ny - 1) tryAt(i + nx);
    if (z > 0) tryAt(i - nx * ny);
    if (z < nz - 1) tryAt(i + nx * ny);
  }
}

// --- only places near something solid can be shaded: mark them (within about 4 m, coarsely)
const R = Math.ceil(4 / cell);
const near = new Uint8Array(nx * ny * nz);
{
  // columns that have anything standing on the land
  const stands = new Uint8Array(nx * nz);
  for (let z = 0; z < nz; z++) {
    for (let x = 0; x < nx; x++) {
      const g = world.heightfield.heightAt(min[0] + (x + 0.5) * cell, min[2] + (z + 0.5) * cell);
      const first = Math.min(ny, Math.floor((g - min[1]) / cell + 0.5) + 1);
      for (let y = first; y < ny; y++) {
        if (solid[at(x, y, z)]) {
          stands[x + nx * z] = 1;
          break;
        }
      }
    }
  }
  const wide = new Uint8Array(nx * nz);
  for (let z = 0; z < nz; z++) {
    for (let x = 0; x < nx; x++) {
      if (!stands[x + nx * z]) continue;
      for (let dz = -R; dz <= R; dz++) {
        for (let dx = -R; dx <= R; dx++) {
          const xx = x + dx;
          const zz = z + dz;
          if (xx >= 0 && zz >= 0 && xx < nx && zz < nz) wide[xx + nx * zz] = 1;
        }
      }
    }
  }
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) if (wide[x + nx * z]) for (let y = 0; y < ny; y++) near[at(x, y, z)] = 1;
}

// --- rays over the upper hemisphere
const RAYS = 72;
const dirs = [];
for (let i = 0; i < RAYS; i++) {
  const y = (i + 0.5) / RAYS; // even in solid angle
  const r = Math.sqrt(1 - y * y);
  const a = i * 2.399963229728653;
  dirs.push([Math.cos(a) * r, y, Math.sin(a) * r]);
}
const REACH = 14 / cell; // what stands farther off than this no longer counts
function escapes(x0, y0, z0, d) {
  // walk the voxels the ray passes through
  let x = Math.floor(x0);
  let y = Math.floor(y0);
  let z = Math.floor(z0);
  const sx = d[0] > 0 ? 1 : -1;
  const sy = 1;
  const sz = d[2] > 0 ? 1 : -1;
  const ix = Math.abs(d[0]) > 1e-9 ? 1 / Math.abs(d[0]) : 1e30;
  const iy = d[1] > 1e-9 ? 1 / d[1] : 1e30;
  const iz = Math.abs(d[2]) > 1e-9 ? 1 / Math.abs(d[2]) : 1e30;
  let tx = (d[0] > 0 ? x + 1 - x0 : x0 - x) * ix;
  let ty = (y + 1 - y0) * iy;
  let tz = (d[2] > 0 ? z + 1 - z0 : z0 - z) * iz;
  for (;;) {
    let t;
    if (tx < ty && tx < tz) {
      x += sx;
      t = tx;
      tx += ix;
    } else if (ty < tz) {
      y += sy;
      t = ty;
      ty += iy;
    } else {
      z += sz;
      t = tz;
      tz += iz;
    }
    if (x < 0 || z < 0 || x >= nx || y >= ny || z >= nz || t > REACH) return 1;
    if (solid[x + nx * (y + ny * z)]) return 0;
  }
}
const sky = new Float32Array(nx * ny * nz).fill(1);
let traced = 0;
for (let z = 0; z < nz; z++) {
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      const i = at(x, y, z);
      if (!outside[i] || !near[i]) continue;
      let n = 0;
      for (const d of dirs) n += escapes(x + 0.5, y + 0.5, z + 0.5, d);
      sky[i] = n / RAYS;
      traced++;
    }
  }
}
console.log(`${traced} voxels traced, ${(performance.now() - t0).toFixed(0)} ms`);

// --- smooth a little (among free voxels only), then let the values grow into what is solid,
//     so that a look-up close to a wall is not darkened by the wall's own voxels
const known = new Uint8Array(outside);
{
  const out = new Float32Array(sky);
  for (let z = 1; z < nz - 1; z++) {
    for (let y = 1; y < ny - 1; y++) {
      for (let x = 1; x < nx - 1; x++) {
        const i = at(x, y, z);
        if (!known[i] || !near[i]) continue;
        let s = sky[i] * 2;
        let w = 2;
        for (const j of [i - 1, i + 1, i - nx, i + nx, i - nx * ny, i + nx * ny]) {
          if (known[j]) {
            s += sky[j];
            w++;
          }
        }
        out[i] = s / w;
      }
    }
  }
  sky.set(out);
}
for (let pass = 0; pass < 4; pass++) {
  const next = new Uint8Array(known);
  for (let z = 1; z < nz - 1; z++) {
    for (let y = 1; y < ny - 1; y++) {
      for (let x = 1; x < nx - 1; x++) {
        const i = at(x, y, z);
        if (known[i]) continue;
        let s = 0;
        let w = 0;
        for (const j of [i - 1, i + 1, i - nx, i + nx, i - nx * ny, i + nx * ny]) {
          if (known[j]) {
            s += sky[j];
            w++;
          }
        }
        if (w) {
          sky[i] = s / w;
          next[i] = 1;
        }
      }
    }
  }
  known.set(next);
}
for (let i = 0; i < sky.length; i++) if (!known[i]) sky[i] = 0.5;

// --- write it: the slices of equal height side by side, as one grey picture
const columns = Math.ceil(Math.sqrt((ny * nz) / nx));
const rows = Math.ceil(ny / columns);
const W = columns * nx;
const H = rows * nz;
const raw = Buffer.alloc((W + 1) * H);
for (let y = 0; y < ny; y++) {
  const ox = (y % columns) * nx;
  const oz = Math.floor(y / columns) * nz;
  for (let z = 0; z < nz; z++) {
    for (let x = 0; x < nx; x++) raw[(oz + z) * (W + 1) + 1 + ox + x] = Math.round(Math.min(1, sky[at(x, y, z)]) * 255);
  }
}
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(body) >>> 0);
  return Buffer.concat([len, body, crc]);
};
const head = Buffer.alloc(13);
head.writeUInt32BE(W, 0);
head.writeUInt32BE(H, 4);
head[8] = 8; // bits
head[9] = 0; // grey
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
fs.writeFileSync(path.join(root, 'assets/farm/occlusion.png'), png);
fs.writeFileSync(path.join(root, 'assets/farm/occlusion.json'), JSON.stringify({ size: [nx, ny, nz], cell, min, columns }) + '\n');
console.log(`assets/farm/occlusion.png ${W} x ${H}, ${(png.length / 1024).toFixed(0)} KB, ${(performance.now() - t0).toFixed(0)} ms`);
