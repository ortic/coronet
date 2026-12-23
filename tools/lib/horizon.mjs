// Takes trees, houses and ground out of a photographed sky.
//
// A sky-only picture has sky down to its horizon. An ordinary panorama has things standing in front
// of it. Here each column of the picture is followed from above until the first pixel that is not
// sky; from a little above that edge downwards the column is filled with the sky's colour at the
// edge, which melts into the mean of its wider surroundings towards the horizon (so a cloud cut by
// the edge does not hang down as a curtain).
//
// What is sky is told by colour and by comparing with the sky further up in the same column. Blue is
// sky (the blue under a white cloud is much darker than the cloud, and still sky), unless it is
// darker than any sky in the untouched part of the picture, or both darker and less blue than the
// sky above it: branches against the sky and foliage in shade are bluish too, but less so than the
// sky. Trees and roofs are much darker than the sky above them without being blue, or green, or
// brown and darker.
// The sun and its glare are left out of the comparison: brightness counts only up to three times
// the level at which the sky's brightest tenth begins. The fill keeps the glare under the sun (or
// the sun's surroundings would get a step where the edge runs close below it), but not the disc.

const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/**
 * `data`: the picture, three floats a pixel, row 0 at the zenith, `W` wide and `H` high (W = 2 H).
 * `upTo`: how high above the horizon things reach at most, in degrees; above that nothing is touched.
 * Changes `data` in place and returns the edge found: its height in degrees for every column (0 where the
 * sky is free down to the horizon).
 */
export function clearHorizon(data, W, H, upTo) {
  const HALF = H / 2;
  const perDeg = H / 180;
  const top = Math.max(1, Math.floor(HALF - upTo * perDeg));
  const lead = Math.max(2, Math.ceil(3 * perDeg));

  // the ceiling: brighter than this is the sun's glare
  const sample = [];
  for (let y = 0; y < HALF; y += 2) {
    for (let x = 0; x < W; x += 2) {
      const o = (y * W + x) * 3;
      sample.push(lum(data[o], data[o + 1], data[o + 2]));
    }
  }
  sample.sort((a, b) => a - b);
  const ceiling = 3 * sample[Math.floor(sample.length * 0.9)];
  // the floor: darker than this is no sky (well under the darkest sky above `top`, where nothing stands in front of it)
  const above = [];
  for (let y = 0; y < top; y += 2) {
    for (let x = 0; x < W; x += 2) {
      const o = (y * W + x) * 3;
      above.push(lum(data[o], data[o + 1], data[o + 2]));
    }
  }
  above.sort((a, b) => a - b);
  const floor = 0.6 * above[Math.floor(above.length * 0.02)];

  // --- the edge, column by column ---------------------------------------------------------------
  const edge = new Float32Array(W).fill(HALF);
  for (let x = 0; x < W; x++) {
    // the sky above: the mean brightness of the three degrees over `top`
    let ref = 0;
    let n = 0;
    for (let y = Math.max(0, top - lead); y < top; y++) {
      const o = (y * W + x) * 3;
      ref += Math.min(lum(data[o], data[o + 1], data[o + 2]), ceiling);
      n++;
    }
    ref /= n;
    // ... and how blue it is there (blue over red)
    let refBlue = 0;
    for (let y = Math.max(0, top - lead); y < top; y++) {
      const o = (y * W + x) * 3;
      refBlue += data[o + 2] / Math.max(data[o], 1e-6);
    }
    refBlue /= n;
    for (let y = top; y < HALF; y++) {
      const o = (y * W + x) * 3;
      const r = data[o];
      const g = data[o + 1];
      const b = data[o + 2];
      const l = Math.min(lum(r, g, b), ceiling);
      const blue = b > 1.2 * r;
      const dark = l < 0.36 * ref;
      const green = g > 1.07 * b && g > 0.95 * r && l < 1.5 * ref && l < 0.6 * ceiling;
      const brown = r > 1.12 * b && l < 0.8 * ref;
      const blueness = b / Math.max(r, 1e-6);
      const paler = l < 0.55 * ref && blueness < 0.8 * refBlue;
      if (l < floor || paler || (!blue && (dark || green || brown))) {
        edge[x] = y;
        break;
      }
      // the comparison follows the sky downwards
      ref = ref * 0.8 + l * 0.2;
      refBlue = refBlue * 0.8 + blueness * 0.2;
    }
  }

  // --- tidy the edge: the highest thing within a degree and a half either side, smoothed, a little higher ----
  const reach = Math.max(1, Math.round(1.5 * perDeg));
  const high = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    let m = HALF;
    for (let d = -reach; d <= reach; d++) m = Math.min(m, edge[(x + d + W) % W]);
    high[x] = m;
  }
  const soft = Math.max(1, Math.round(1 * perDeg));
  const margin = 0.8 * perDeg;
  const cut = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    let s = 0;
    for (let d = -soft; d <= soft; d++) s += high[(x + d + W) % W];
    const mean = s / (2 * soft + 1);
    // where the sky is free down to the horizon (also in the neighbourhood) nothing is cut
    cut[x] = mean >= HALF - 0.5 ? HALF : Math.max(1, Math.min(high[x], mean) - margin);
  }

  // --- the sky's colour just above the edge: for the column itself, and for its wide surroundings ---------------
  const band = Math.max(2, Math.round(1.5 * perDeg));
  const own = new Float32Array(W * 3);
  for (let x = 0; x < W; x++) {
    const y1 = Math.floor(cut[x]);
    const y0 = Math.max(0, y1 - band);
    let n = 0;
    for (let y = y0; y < y1; y++) {
      const o = (y * W + x) * 3;
      // (the sun's disc is scaled down as a whole, so that it keeps its colour)
      const l = lum(data[o], data[o + 1], data[o + 2]);
      const k = l > 8 * ceiling ? (8 * ceiling) / l : 1;
      own[x * 3] += data[o] * k;
      own[x * 3 + 1] += data[o + 1] * k;
      own[x * 3 + 2] += data[o + 2] * k;
      n++;
    }
    for (let c = 0; c < 3; c++) own[x * 3 + c] /= Math.max(n, 1);
  }
  const blurred = (source, degrees) => {
    const half = Math.max(1, Math.round(degrees * perDeg));
    const result = new Float32Array(W * 3);
    // a running sum round the circle
    for (let c = 0; c < 3; c++) {
      let s = 0;
      for (let d = -half; d <= half; d++) s += source[((d + W) % W) * 3 + c];
      for (let x = 0; x < W; x++) {
        result[x * 3 + c] = s / (2 * half + 1);
        s += source[((x + half + 1) % W) * 3 + c] - source[((x - half + W) % W) * 3 + c];
      }
    }
    return result;
  };
  const near = blurred(own, 1.5);
  const wide = blurred(own, 14);

  // --- fill ---------------------------------------------------------------------------------------------------
  const smooth = (t) => t * t * (3 - 2 * t);
  for (let x = 0; x < W; x++) {
    const y0 = Math.floor(cut[x]);
    if (y0 >= HALF) continue;
    const blend = Math.max(2, Math.round(0.6 * perDeg)); // the picture runs into the fill over this many rows
    for (let y = y0; y < HALF; y++) {
      const t = (y - y0) / Math.max(HALF - y0, 1);
      const toWide = smooth(Math.min(t / 0.7, 1));
      const lift = 1 + 0.1 * t; // the sky pales a little towards the horizon
      const keep = Math.max(0, 1 - (y - y0) / blend);
      const o = (y * W + x) * 3;
      for (let c = 0; c < 3; c++) {
        const fill = (near[x * 3 + c] * (1 - toWide) + wide[x * 3 + c] * toWide) * lift;
        data[o + c] = data[o + c] * keep + fill * (1 - keep);
      }
    }
  }

  const degrees = new Float32Array(W);
  for (let x = 0; x < W; x++) degrees[x] = (HALF - cut[x]) / perDeg;
  return degrees;
}
