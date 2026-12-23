// A photographed sky (an equirectangular Radiance .hdr picture) as a picture to look at: its upper
// half and the 14 degrees below the horizon, with a simple tone curve. Shows what kind of clouds a
// candidate has and how high trees and houses reach into its sky.
//
//   node tools/sky-look.mjs <picture.hdr> <out.ppm> [exposure, default 1.6] [ground up to: degrees]
//
// With the last value, trees, houses and ground are taken out first, as build-sky.mjs does when it
// is given the same value: the way to see what that step makes of a picture.
// (.ppm opens in most picture viewers; python3 with Pillow turns it into a .png.)
import { readHDR } from './lib/hdr.mjs';
import { clearHorizon } from './lib/horizon.mjs';
import { writeFileSync } from 'node:fs';

const [file, out, exposure = '1.6', ground = '0'] = process.argv.slice(2);
if (!file || !out) {
  console.error('usage: node tools/sky-look.mjs <picture.hdr> <out.ppm> [exposure] [ground up to: degrees]');
  process.exit(1);
}
const { width: W, height: H, data } = readHDR(file);
if (Number(ground) > 0) {
  const edge = clearHorizon(data, W, H, Number(ground));
  const highest = edge.reduce((a, b) => Math.max(a, b), 0);
  const mean = edge.reduce((a, b) => a + b, 0) / W;
  console.log(`taken out below an edge that is ${mean.toFixed(1)}° high in the mean and ${highest.toFixed(1)}° at its highest`);
}
const rows = Math.round(H * 0.58);
const bytes = Buffer.alloc(W * rows * 3);
const e = Number(exposure);
for (let i = 0; i < bytes.length; i++) {
  const v = data[i] * e;
  bytes[i] = Math.round(255 * Math.pow(v / (1 + v), 1 / 2.2));
}
writeFileSync(out, Buffer.concat([Buffer.from(`P6\n${W} ${rows}\n255\n`), bytes]));
console.log(`${out}: ${W}x${rows}, the horizon is at row ${H / 2}`);
