// What the years have done to the road, drawn once into a texture that the road's shader
// reads: cracks that wander and fork, cracks sealed with tar, repairs let into the surface,
// and the net of fine cracks where the wheel tracks have broken up.
//
// The texture lies on the road like a carpet, WEAR.width metres across (centred on the centre
// line) and WEAR.length metres along, and repeats along the road; the shader turns every other
// repeat around and hides parts of each, so that no two stretches look alike. Nothing in it
// crosses the seam between two repeats. What it holds are distances, not pictures, so that a
// crack stays a sharp, thin line however close the camera comes:
//   r: distance to the nearest open crack        (0..1 = 0..WEAR.crack metres)
//   g: distance to the nearest sealed crack      (0..1 = 0..WEAR.seal metres)
//   b: repairs: 0.5 on their outline, more inside (0..1 = -WEAR.patch..WEAR.patch metres)
//   a: distance to the nearest fine crack of a broken-up area (0..1 = 0..WEAR.net metres)
import { THREE } from '../three.js';
import { rng } from './noise.js';

export const WEAR = { width: 8, length: 32, crack: 0.08, seal: 0.1, patch: 0.25, net: 0.05 };

/**
 * One crack as a polyline [x, y, thin]: it sets out from (x, y) in direction `heading` (radians,
 * 0 = across the road, towards the left edge), wanders, kinks around stones, and now and then
 * sends out a branch (returned after it in the list). `thin` (0..1) makes a stretch finer than
 * the shader would draw it: cracks taper towards their ends.
 */
function crack(rand, x, y, heading, length, opt = {}, out = [], depth = 0) {
  const { wander = 0.2, drift = 0.05, kink = 0.75, branch = 0.35, thin = 0 } = opt;
  const pts = [[x, y, thin + 0.3]];
  let a = heading;
  let base = heading;
  let gone = 0;
  let nextKink = 0.1 + rand() * 0.4;
  let nextBranch = 0.4 + rand() / Math.max(branch, 1e-3);
  while (gone < length) {
    const l = 0.022 + rand() * 0.04;
    base += (rand() - 0.5) * 2 * drift + (heading - base) * 0.02;
    a += (rand() - 0.5) * 2 * wander + (base - a) * 0.16;
    if (gone > nextKink) {
      a += (rand() < 0.5 ? -1 : 1) * (0.35 + rand() * 0.65) * kink;
      nextKink = gone + 0.08 + rand() * 0.5;
    }
    x += Math.cos(a) * l;
    y += Math.sin(a) * l;
    gone += l;
    // thinner towards both ends
    const end = Math.min(gone, length - gone) / Math.min(0.5, length * 0.3);
    pts.push([x, y, thin + 0.3 * Math.max(0, 1 - end)]);
    if (depth < 2 && gone > nextBranch && gone < length * 0.92) {
      const side = rand() < 0.5 ? -1 : 1;
      crack(rand, x, y, a + side * (0.5 + rand() * 0.8), (0.15 + rand() * 0.45) * Math.min(length - gone, 2.6) + 0.15,
        { ...opt, thin: thin + 0.06 + rand() * 0.08, branch: branch * 0.6 }, out, depth + 1);
      nextBranch = gone + (0.5 + rand() * 1.5) / Math.max(branch, 1e-3);
    }
  }
  out.push(pts);
  return out;
}

/** Write the distance to a polyline into `buf` (kept where something nearer is already there). */
function stroke(buf, W, H, ppm, pts, range) {
  const R = Math.ceil(range * ppm) + 1;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = (pts[i][0] + WEAR.width / 2) * ppm;
    const ay = pts[i][1] * ppm;
    const bx = (pts[i + 1][0] + WEAR.width / 2) * ppm;
    const by = pts[i + 1][1] * ppm;
    const thin = (pts[i][2] + pts[i + 1][2]) * 0.5 * 0.35;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - R));
    const x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx) + R));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - R));
    const y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by) + R));
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy || 1e-9;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5 - ax;
        const py = y + 0.5 - ay;
        const t = Math.min(1, Math.max(0, (px * dx + py * dy) / l2));
        const d = Math.hypot(px - dx * t, py - dy * t) / ppm / range + thin;
        const o = x + y * W;
        if (d < buf[o]) buf[o] = d;
      }
    }
  }
}

/** A repair: a patch of newer asphalt with rounded corners and an uneven outline. */
function patch(buf, W, H, ppm, rand, cx, cy, hw, hh, turn, rough = 0.1, power = 9) {
  const harmonics = [3, 5, 7, 11].map((k) => [k, rand() * 6.283, (rand() * rough) / Math.sqrt(k / 3)]);
  const R = Math.hypot(hw, hh) * 1.3 + WEAR.patch;
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  const x0 = Math.max(0, Math.floor((cx - R + WEAR.width / 2) * ppm));
  const x1 = Math.min(W - 1, Math.ceil((cx + R + WEAR.width / 2) * ppm));
  const y0 = Math.max(0, Math.floor((cy - R) * ppm));
  const y1 = Math.min(H - 1, Math.ceil((cy + R) * ppm));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const wx = (x + 0.5) / ppm - WEAR.width / 2 - cx;
      const wy = (y + 0.5) / ppm - cy;
      const lx = wx * c + wy * s;
      const ly = -wx * s + wy * c;
      const r = Math.hypot(lx, ly);
      const th = Math.atan2(ly, lx);
      // a rectangle cut out with the saw, its corners rounded (a superellipse), its outline wavering a little
      let edge = Math.pow(Math.pow(Math.abs(Math.cos(th)) / hw, power) + Math.pow(Math.abs(Math.sin(th)) / hh, power), -1 / power);
      let wave = 1;
      for (const [k, ph, amp] of harmonics) wave += Math.sin(th * k + ph) * amp;
      edge *= wave;
      // (distance along the ray from the centre: near enough to the true distance for an outline)
      const v = 0.5 + (edge - r) / (2 * WEAR.patch);
      const o = x + y * W;
      if (v > buf[o]) buf[o] = Math.min(1, v);
    }
  }
}

/** A broken-up area: a net of fine cracks (the borders of scattered cells), fading out at its rim. */
function net(buf, W, H, ppm, rand, cx, cy, rx, ry, cell) {
  const seed = Math.floor(rand() * 1e6);
  const hash = (i, j, k) => {
    let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed + k, 2147483647)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const x0 = Math.max(0, Math.floor((cx - rx + WEAR.width / 2) * ppm));
  const x1 = Math.min(W - 1, Math.ceil((cx + rx + WEAR.width / 2) * ppm));
  const y0 = Math.max(0, Math.floor((cy - ry) * ppm));
  const y1 = Math.min(H - 1, Math.ceil((cy + ry) * ppm));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const wx = (x + 0.5) / ppm - WEAR.width / 2;
      const wy = (y + 0.5) / ppm;
      const rim = Math.hypot((wx - cx) / rx, (wy - cy) / ry);
      if (rim >= 1) continue;
      const gx = Math.floor(wx / cell);
      const gy = Math.floor(wy / cell);
      let d1 = 9;
      let d2 = 9;
      for (let j = gy - 1; j <= gy + 1; j++) {
        for (let i = gx - 1; i <= gx + 1; i++) {
          const d = Math.hypot(wx - (i + 0.15 + 0.7 * hash(i, j, 1)) * cell, wy - (j + 0.15 + 0.7 * hash(i, j, 2)) * cell);
          if (d < d1) {
            d2 = d1;
            d1 = d;
          } else if (d < d2) d2 = d;
        }
      }
      // (half the difference of the two nearest centres' distances is about the distance to the border between them)
      const fade = Math.max(0, (rim - 0.55) / 0.45);
      const v = ((d2 - d1) * 0.5) / WEAR.net + fade * fade * 0.6;
      const o = x + y * W;
      if (v < buf[o]) buf[o] = v;
    }
  }
}

/**
 * Draw the damage. `scale`: 1 = 512 x 2048 pixels (1.6 cm to the pixel), 0.5 for weak machines.
 * The stretch around y = 8..18 m is the one the game shows at the start line (see roadmesh.js).
 */
export function makeWearTexture({ scale = 1, seed = 1967 } = {}) {
  const W = Math.round(512 * scale);
  const H = W * (WEAR.length / WEAR.width);
  const ppm = W / WEAR.width;
  const rand = rng(seed);
  const open = new Float32Array(W * H).fill(1);
  const sealed = new Float32Array(W * H).fill(1);
  const patches = new Float32Array(W * H).fill(0);
  const nets = new Float32Array(W * H).fill(1);
  const ACROSS = 0; // heading towards the left edge
  const ALONG = Math.PI / 2; // heading the way the lap is driven
  const draw = (buf, range, list) => {
    for (const pts of list) stroke(buf, W, H, ppm, pts, range);
  };

  // --- the stretch at the start line: seen from a metre above the ground, so it is laid out by hand.
  // (The car stands at y = 14 in the right-hand lane, x = -1.6, its nose towards +y; the opening
  // picture is taken from the right-hand shoulder at y = 19, looking back at it.)
  // a pothole mended long ago in front of the car, and the crack that has since run up to it and on
  patch(patches, W, H, ppm, rand, -0.9, 17.45, 0.52, 0.3, 0.16, 0.07);
  draw(open, WEAR.crack, crack(rand, -0.35, 17.75, -2.64, 2.5, { branch: 0.6, wander: 0.22 }));
  draw(open, WEAR.crack, crack(rand, -0.3, 17.95, 0.45, 2.4, { branch: 0.7, wander: 0.24 }));
  draw(open, WEAR.crack, crack(rand, 1.3, 16.2, 1.9, 1.3, { branch: 0.9, thin: 0.06 }));
  // a long crack along the left lane, forking; one right across the road and through the edge line
  draw(open, WEAR.crack, crack(rand, 1.35, 6.4, ALONG + 0.05, 8.2, { branch: 0.45, drift: 0.04 }));
  draw(open, WEAR.crack, crack(rand, -3.35, 12.4, ACROSS + 0.1, 5.9, { branch: 0.5, wander: 0.24 }));
  draw(open, WEAR.crack, crack(rand, 3.3, 10.2, Math.PI + 0.25, 2.3, { branch: 0.6 }));
  // cracks along the right-hand edge, where the surface breaks away, and one through the edge line
  draw(open, WEAR.crack, crack(rand, -2.72, 8.2, ALONG - 0.03, 3.4, { branch: 0.9, kink: 0.9 }));
  draw(open, WEAR.crack, crack(rand, -2.5, 14.2, ALONG + 0.06, 2.6, { branch: 0.9, kink: 0.9 }));
  draw(open, WEAR.crack, crack(rand, -3.3, 16.6, ACROSS + 0.35, 1.9, { branch: 0.9 }));
  // behind the car the right-hand wheel track has started to break up
  net(nets, W, H, ppm, rand, -2.3, 7.4, 0.7, 1.9, 0.17);
  // --- the rest of the repeat
  draw(open, WEAR.crack, crack(rand, 0.2, 2.6, ACROSS - 0.08, 3.2, { branch: 0.4 }));
  draw(open, WEAR.crack, crack(rand, -3.3, 23.7, ACROSS + 0.05, 6.5, { branch: 0.35 }));
  draw(open, WEAR.crack, crack(rand, -3.3, 28.4, ACROSS - 0.12, 2.9, { branch: 0.5 }));
  draw(open, WEAR.crack, crack(rand, -1.1, 19.6, ALONG - 0.04, 9.8, { branch: 0.4, drift: 0.045 }));
  draw(open, WEAR.crack, crack(rand, 0.05, 1.4, ALONG, 5.4, { branch: 0.15, wander: 0.1, kink: 0.4 })); // the joint between the two lanes
  draw(open, WEAR.crack, crack(rand, -2.8, 20.4, 0.95, 5.6, { branch: 0.5 }));
  draw(open, WEAR.crack, crack(rand, 2.75, 24.0, ALONG + 0.04, 4.2, { branch: 0.9, kink: 0.9 }));
  draw(open, WEAR.crack, crack(rand, 2.2, 3.4, ALONG - 0.3, 2.8, { branch: 0.7 }));
  net(nets, W, H, ppm, rand, 0.85, 27.6, 0.7, 2.2, 0.15);
  net(nets, W, H, ppm, rand, -0.9, 5.3, 0.6, 1.5, 0.2);
  net(nets, W, H, ppm, rand, 2.45, 20.3, 0.55, 1.3, 0.13);
  // a trench cut across half the road for a pipe, and another mended pothole
  patch(patches, W, H, ppm, rand, -1.65, 26.3, 1.5, 0.42, 0.04, 0.025, 14);
  patch(patches, W, H, ppm, rand, -0.9, 3.9, 0.5, 0.7, -0.1, 0.06);
  // cracks that the road men have poured tar into
  draw(sealed, WEAR.seal, crack(rand, 2.3, 19.2, ALONG + 0.03, 11.2, { branch: 0.25, wander: 0.16, kink: 0.55 }));
  draw(sealed, WEAR.seal, crack(rand, -3.2, 21.6, ACROSS + 0.12, 6.2, { branch: 0.3, wander: 0.16, kink: 0.55 }));
  draw(sealed, WEAR.seal, crack(rand, -1.9, 1.6, ALONG + 0.1, 6.5, { branch: 0.3, wander: 0.16, kink: 0.55 }));
  draw(sealed, WEAR.seal, crack(rand, 3.2, 6.4, Math.PI - 0.1, 4.4, { branch: 0.3, wander: 0.16, kink: 0.55 }));

  // nothing may touch the seam between two repeats, nor run off the sides
  const data = new Uint8Array(W * H * 4);
  const margin = Math.round(0.5 * ppm);
  for (let y = 0; y < H; y++) {
    const clear = y < margin || y >= H - margin;
    for (let x = 0; x < W; x++) {
      const o = x + y * W;
      data[o * 4] = clear ? 255 : Math.min(255, open[o] * 255);
      data[o * 4 + 1] = clear ? 255 : Math.min(255, sealed[o] * 255);
      data[o * 4 + 2] = clear ? 0 : patches[o] * 255;
      data[o * 4 + 3] = clear ? 255 : Math.min(255, nets[o] * 255);
    }
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 16;
  t.needsUpdate = true;
  return t;
}
