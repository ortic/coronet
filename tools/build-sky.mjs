// Turns a photographed sky (an equirectangular Radiance .hdr picture) into what the game loads:
//
//   assets/sky/<name>_8k.jpg, _4k.jpg   the upper half of the sky, up to `range` in brightness
//   assets/sky/<name>_x.jpg             what is brighter than that (around the sun), at a quarter of the size
//   assets/sky/<name>.json              where the sun stands, how strong its light and the sky's light are,
//                                        the colour of the haze at the horizon
//
// The sun's disc itself is taken out of the pictures: the game lights the scene with a lamp of the
// same strength and draws the disc itself.
//
//   node tools/build-sky.mjs <picture.hdr> <name> [cloud shadow strength 0..1] [ground up to: degrees]
//
// The picture is expected to be sky down to its horizon ("pure sky"). An ordinary panorama can be
// used too: give as the last value how high trees, houses and ground reach into its sky at most, and
// they are taken out first (tools/lib/horizon.mjs; look at the result with tools/sky-look.mjs before
// building). For a trial that leaves assets/ alone, set SKY_OUT to another folder.
//
// The skies used are from polyhaven.com (CC0). Needs python3 with Pillow for writing the JPEGs.
import { readHDR } from './lib/hdr.mjs';
import { clearHorizon } from './lib/horizon.mjs';
import { writeFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const [source, name, cloudShadow = '0.7', ground = '0'] = process.argv.slice(2);
if (!source || !name) {
  console.error('usage: node tools/build-sky.mjs <picture.hdr> <name> [cloud shadow strength] [ground up to: degrees]');
  process.exit(1);
}
const out = process.env.SKY_OUT || join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'sky');
mkdirSync(out, { recursive: true });

const { width: W, height: H, data } = readHDR(source);
if (W !== 2 * H) throw new Error('The picture must be twice as wide as it is high');
if (Number(ground) > 0) {
  const edge = clearHorizon(data, W, H, Number(ground));
  const highest = edge.reduce((a, b) => Math.max(a, b), 0);
  const mean = edge.reduce((a, b) => a + b, 0) / W;
  console.log(`trees and ground taken out below an edge that is ${mean.toFixed(1)}° high in the mean and ${highest.toFixed(1)}° at its highest`);
}
const HALF = H / 2;
const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const deg = Math.PI / 180;
// direction of a pixel: azimuth turns clockwise seen from above, row 0 is the zenith
const elevationOf = (y) => (0.5 - (y + 0.5) / H) * Math.PI;
const azimuthOf = (x) => ((x + 0.5) / W) * 2 * Math.PI;
const direction = (az, el) => [Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)];

// --- the sun ----------------------------------------------------------------------------------
let peak = 0;
let px = 0;
let py = 0;
for (let y = 0; y < HALF; y++) {
  for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    const l = lum(data[o], data[o + 1], data[o + 2]);
    if (l > peak) {
      peak = l;
      px = x;
      py = y;
    }
  }
}
// centre of the disc: the weighted middle of everything nearly as bright as the brightest pixel
const sunDir = [0, 0, 0];
{
  const reach = Math.ceil((1.2 * deg * W) / (2 * Math.PI) / Math.max(Math.cos(elevationOf(py)), 0.2));
  for (let y = Math.max(0, py - reach); y <= Math.min(HALF - 1, py + reach); y++) {
    for (let dx = -reach; dx <= reach; dx++) {
      const x = (px + dx + W) % W;
      const o = (y * W + x) * 3;
      const l = lum(data[o], data[o + 1], data[o + 2]);
      if (l < peak * 0.2) continue;
      const d = direction(azimuthOf(x), elevationOf(y));
      const w = l * Math.cos(elevationOf(y));
      for (let c = 0; c < 3; c++) sunDir[c] += d[c] * w;
    }
  }
  const n = Math.hypot(...sunDir);
  for (let c = 0; c < 3; c++) sunDir[c] /= n;
}
const sunElevation = Math.asin(sunDir[1]);
const sunAzimuth = Math.atan2(sunDir[0], -sunDir[2]);

// --- brightness ranges ------------------------------------------------------------------------
// `range`: what the main picture holds; nearly all of the sky lies below it
const sample = [];
for (let y = 0; y < HALF; y += 4) {
  for (let x = 0; x < W; x += 4) {
    const o = (y * W + x) * 3;
    sample.push(Math.max(data[o], data[o + 1], data[o + 2]));
  }
}
sample.sort((a, b) => a - b);
const range = Math.max(1, Math.ceil(sample[Math.floor(sample.length * 0.985)] * 4) / 4);
const cap = range * 7; // brighter than this, close to the sun, is the sun
const excessRange = cap - range;

// --- take the sun out, measure the light ------------------------------------------------------
const sunIrradiance = [0, 0, 0]; // on a surface facing the sun
const skyIrradiance = [0, 0, 0]; // on level ground, from the sky without the sun
const cosSun = Math.cos(6 * deg);
const dOmega0 = (Math.PI / H) * ((2 * Math.PI) / W);
for (let y = 0; y < HALF; y++) {
  const el = elevationOf(y);
  const dO = dOmega0 * Math.cos(el);
  const sinEl = Math.sin(el);
  for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    const d = direction(azimuthOf(x), el);
    const near = d[0] * sunDir[0] + d[1] * sunDir[1] + d[2] * sunDir[2] > cosSun;
    // scale a too-bright pixel down as a whole, so that it keeps its colour
    const m = Math.max(data[o], data[o + 1], data[o + 2]);
    const k = m > cap ? cap / m : 1;
    for (let c = 0; c < 3; c++) {
      const v = data[o + c];
      const kept = v * k;
      if (near) sunIrradiance[c] += (v - kept) * dO;
      data[o + c] = kept;
      skyIrradiance[c] += kept * dO * sinEl;
    }
  }
}

// --- haze: the colour of the sky just above the horizon, by direction relative to the sun -----
function ring(from, to, lowEl, highEl) {
  const s = [0, 0, 0];
  let n = 0;
  for (let y = 0; y < HALF; y++) {
    const el = elevationOf(y) / deg;
    if (el < lowEl || el > highEl) continue;
    for (let x = 0; x < W; x += 2) {
      let rel = Math.abs((azimuthOf(x) - sunAzimuth) / deg) % 360;
      if (rel > 180) rel = 360 - rel;
      if (rel < from || rel > to) continue;
      const o = (y * W + x) * 3;
      // medians would be better against single clouds; the mean of a clamped value is close enough
      for (let c = 0; c < 3; c++) s[c] += Math.min(data[o + c], range);
      n++;
    }
  }
  return s.map((v) => v / n);
}
const haze = { toward: ring(0, 18, 1.5, 5), side: ring(70, 110, 1.5, 5), away: ring(150, 180, 1.5, 5) };
const zenith = ring(0, 180, 60, 90);

// --- write the pictures -----------------------------------------------------------------------
const encode = (v, r) => Math.round(255 * Math.pow(Math.min(Math.max(v / r, 0), 1), 1 / 2.2));
function writePicture(file, w, h, at) {
  const bytes = Buffer.alloc(w * h * 3);
  const px3 = [0, 0, 0];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      at(x, y, px3);
      const o = (y * w + x) * 3;
      bytes[o] = px3[0];
      bytes[o + 1] = px3[1];
      bytes[o + 2] = px3[2];
    }
  }
  const ppm = `${file}.ppm`;
  writeFileSync(ppm, Buffer.concat([Buffer.from(`P6\n${w} ${h}\n255\n`), bytes]));
  execFileSync('python3', ['-I', '-c', 'import sys\nfrom PIL import Image\nImage.open(sys.argv[1]).save(sys.argv[2], quality=int(sys.argv[3]), subsampling=0, optimize=True)', ppm, file, '90']);
  unlinkSync(ppm);
}
// mean of a block of pixels, in linear light
function block(x0, y0, n, base, outRgb) {
  let r = 0;
  let g = 0;
  let b = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const o = ((y0 + j) * W + x0 + i) * 3;
      if (base) {
        r += Math.min(data[o], range);
        g += Math.min(data[o + 1], range);
        b += Math.min(data[o + 2], range);
      } else {
        r += Math.max(data[o] - range, 0);
        g += Math.max(data[o + 1] - range, 0);
        b += Math.max(data[o + 2] - range, 0);
      }
    }
  }
  const k = 1 / (n * n);
  outRgb[0] = r * k;
  outRgb[1] = g * k;
  outRgb[2] = b * k;
}
const tmp = [0, 0, 0];
const sizes = [];
for (const [label, target] of [['8k', 8192], ['4k', 4096]]) {
  if (W < target) continue;
  const n = W / target;
  sizes.push(label);
  writePicture(join(out, `${name}_${label}.jpg`), target, target / 4, (x, y, o) => {
    block(x * n, y * n, n, true, tmp);
    for (let c = 0; c < 3; c++) o[c] = encode(tmp[c], range);
  });
}
{
  const target = Math.min(2048, W / 4);
  const n = W / target;
  writePicture(join(out, `${name}_x.jpg`), target, target / 4, (x, y, o) => {
    block(x * n, y * n, n, false, tmp);
    for (let c = 0; c < 3; c++) o[c] = encode(tmp[c], excessRange);
  });
}

const round = (a, p = 4) => a.map((v) => Number(v.toFixed(p)));
const meta = {
  name,
  sizes,
  range,
  excessRange,
  // where the sun stands in the picture: its column as a fraction of the width, and its height in degrees
  sunU: Number((((sunAzimuth / (2 * Math.PI)) % 1 + 1) % 1).toFixed(5)),
  sunElevation: Number((sunElevation / deg).toFixed(2)),
  sunIrradiance: round(sunIrradiance),
  skyIrradiance: round(skyIrradiance),
  haze: { toward: round(haze.toward), side: round(haze.side), away: round(haze.away) },
  zenith: round(zenith),
  cloudShadow: Number(cloudShadow),
};
writeFileSync(join(out, `${name}.json`), `${JSON.stringify(meta, null, 2)}\n`);
console.log(JSON.stringify(meta));
console.log(`sun: peak ${peak.toFixed(0)}, light ${lum(...sunIrradiance).toFixed(2)}; sky light on the ground ${lum(...skyIrradiance).toFixed(2)}`);
