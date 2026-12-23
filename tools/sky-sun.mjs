// Where the sun stands in a photographed sky (an equirectangular Radiance .hdr picture), and how
// bright it is against the sky: the first thing to know about a candidate for a new sky. The
// smallest version of a picture (1k) is enough.
//
//   node tools/sky-sun.mjs <picture.hdr> ...
import { readHDR } from './lib/hdr.mjs';

for (const file of process.argv.slice(2)) {
  const { width: W, height: H, data } = readHDR(file);
  const lum = (o) => 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2];
  let peak = 0;
  let px = 0;
  let py = 0;
  for (let y = 0; y < H / 2; y++) {
    for (let x = 0; x < W; x++) {
      const l = lum((y * W + x) * 3);
      if (l > peak) {
        peak = l;
        px = x;
        py = y;
      }
    }
  }
  // the sky itself: the brightness in the middle of all its pixels, and where its brightest tenth begins
  const all = [];
  for (let y = 0; y < H / 2; y += 2) for (let x = 0; x < W; x += 2) all.push(lum((y * W + x) * 3));
  all.sort((a, b) => a - b);
  const elevation = (0.5 - (py + 0.5) / H) * 180;
  console.log(
    `${file.split('/').pop().padEnd(34)} ${W}x${H}  sun ${elevation.toFixed(1)}° high at u=${(px / W).toFixed(3)}, peak ${peak.toFixed(0)};` +
      `  sky: middle ${all[all.length >> 1].toFixed(3)}, brightest tenth above ${all[Math.floor(all.length * 0.9)].toFixed(3)}`,
  );
}
