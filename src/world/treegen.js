// Grows the trees: a trunk with limbs and branches, and foliage as cards that carry photographed
// twigs (close by) or whole boughs (further off). The pictures come from the leaf atlas
// (veg-assets.js); this file only decides where the wood goes and where the cards hang.
//
// Every tree is built three times over the same skeleton:
//   near   small sprays and twigs on the outside of each bough over a few large, dim bough cards inside
//   far    bough cards only, and the main wood
//   cast   a few large cards inside the crown and the trunk: what throws the tree's shadow
// so that they can be swapped for each other without the crown changing shape.
//
// Vertex data of the foliage: position, normal (the way the crown as a whole faces there, for
// lighting it as a volume), uv (into the leaf atlas) and aLeaf = (how open to the sky, a random
// number per card, how far along the card from its foot to its tip, metres below the tree's top).
// The wood has the same data, with uv running around and along it.
import { THREE } from '../three.js';
import { rng } from './noise.js';

class Builder {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.uv = [];
    this.leaf = [];
    this.card = [];
    this.idx = [];
    this.turned = false;
    this.reach = 0;
  }

  vertex(p, n, u, v, a, b, c) {
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(n[0], n[1], n[2]);
    this.uv.push(u, v);
    this.leaf.push(a, b, c);
    this.card.push(0, 0, 0);
    return this.pos.length / 3 - 1;
  }

  /**
   * A spray that turns its face to whoever looks at it (further version): its four corners all lie
   * at its foot, and carry how far from it they belong (aCard); the shader spreads them out.
   * `tip`: the way the spray points in the crown, for the light at its far end.
   */
  spray(tile, base, scale, vary, shade, volume) {
    const n = volume(base);
    const foot = shade(base);
    const tip = shade([base[0] + n[0] * tile.h * scale * 0.7, base[1] + n[1] * tile.h * scale * 0.7, base[2] + n[2] * tile.h * scale * 0.7]);
    const ids = [];
    for (const [fx, fy] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const id = this.vertex(base, n, tile.u0 + (tile.u1 - tile.u0) * fx, tile.v1 + (tile.v0 - tile.v1) * fy, fy ? tip : foot, vary, fy);
      const lx = (fx * tile.w - tile.ox) * scale;
      const ly = (fy * tile.h - tile.oy) * scale;
      this.card[id * 3] = lx;
      this.card[id * 3 + 1] = ly;
      this.card[id * 3 + 2] = 1;
      this.reach = Math.max(this.reach, Math.hypot(lx, ly));
      ids.push(id);
    }
    this.idx.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
    this.turned = true;
  }

  get triangles() {
    return this.idx.length / 3;
  }

  /** Highest point and widest reach from the trunk's foot. */
  extent(into = { height: 0, radius: 0 }) {
    const p = this.pos;
    const c = this.card;
    for (let i = 0; i < p.length; i += 3) {
      const m = c[i + 2] > 0.5 ? Math.hypot(c[i], c[i + 1]) * 0.7 : 0;
      if (p[i + 1] + m > into.height) into.height = p[i + 1] + m;
      const r = Math.hypot(p[i], p[i + 2]) + m;
      if (r > into.radius) into.radius = r;
    }
    return into;
  }

  /** `top`: height of the tree this belongs to. */
  geometry(top) {
    const g = new THREE.BufferGeometry();
    const n = this.pos.length / 3;
    const leaf = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      leaf[i * 4] = this.leaf[i * 3];
      leaf[i * 4 + 1] = this.leaf[i * 3 + 1];
      leaf[i * 4 + 2] = this.leaf[i * 3 + 2];
      leaf[i * 4 + 3] = Math.max(top - this.pos[i * 3 + 1], 0);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(leaf, 4));
    if (this.turned) g.setAttribute('aCard', new THREE.Float32BufferAttribute(this.card, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    g.boundingSphere.radius += this.reach;
    return g;
  }
}

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const sstep = (a, b, x) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};
const UP = [0, 1, 0];

function randomUnit(rand) {
  const z = rand() * 2 - 1;
  const a = rand() * Math.PI * 2;
  const r = Math.sqrt(1 - z * z);
  return [r * Math.cos(a), z, r * Math.sin(a)];
}

/** A vector at right angles to `a`, near `hint`. */
function perpendicular(a, hint) {
  let n = sub(hint, mul(a, dot(hint, a)));
  if (len(n) < 1e-4) n = cross(a, Math.abs(a[1]) > 0.9 ? [1, 0, 0] : UP);
  return norm(n);
}

const BARK_TILE = 1.2; // metres of trunk one copy of the bark picture covers

/** A tube along points [{ p, r }], `sides` around. `shade(p)`: how open to the sky the wood is there. */
function tube(b, points, sides, shade) {
  let prevRing = null;
  let ref = Math.abs(points[1].p[1] - points[0].p[1]) > 0.9 * len(sub(points[1].p, points[0].p)) ? [1, 0, 0] : UP;
  let along = 0;
  const around = Math.max(1, Math.round((points[0].r * 2 * Math.PI) / BARK_TILE));
  for (let i = 0; i < points.length; i++) {
    const a = points[Math.max(i - 1, 0)].p;
    const c = points[Math.min(i + 1, points.length - 1)].p;
    const dir = norm(sub(c, a));
    const u = norm(cross(ref, dir));
    const v = cross(dir, u);
    ref = v;
    if (i > 0) along += len(sub(points[i].p, points[i - 1].p));
    const ring = [];
    const s = shade(points[i].p);
    for (let k = 0; k <= sides; k++) {
      const ang = (k / sides) * Math.PI * 2;
      const n = add(mul(u, Math.cos(ang)), mul(v, Math.sin(ang)));
      ring.push(b.vertex(add(points[i].p, mul(n, points[i].r)), n, (k / sides) * around, along / BARK_TILE, s, 0, 0));
    }
    if (prevRing) {
      for (let k = 0; k < sides; k++) b.idx.push(prevRing[k], ring[k], prevRing[k + 1], prevRing[k + 1], ring[k], ring[k + 1]);
    }
    prevRing = ring;
  }
}

/** A curved limb from a to c, bulging towards `via`. */
function limb(b, a, via, c, r0, r1, segments, sides, shade) {
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    pts.push({ p: lerp3(lerp3(a, via, t), lerp3(via, c, t), t), r: r0 + (r1 - r0) * Math.pow(t, 0.8) });
  }
  tube(b, pts, sides, shade);
}

/**
 * One foliage card. The picture `tile` grows from `base`: its x runs along `xDir`, its y along
 * `yDir` (both unit vectors, at right angles). sx, sy: metres per metre of the picture.
 * shade(p) and volume(p) give the openness to the sky and the crown's facing at a corner.
 */
function card(b, tile, base, xDir, yDir, sx, sy, vary, shade, volume) {
  const ids = [];
  for (const [fx, fy] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    const lx = (fx * tile.w - tile.ox) * sx;
    const ly = (fy * tile.h - tile.oy) * sy;
    const p = [base[0] + xDir[0] * lx + yDir[0] * ly, base[1] + xDir[1] * lx + yDir[1] * ly, base[2] + xDir[2] * lx + yDir[2] * ly];
    const id = b.vertex(p, volume(p), tile.u0 + (tile.u1 - tile.u0) * fx, tile.v1 + (tile.v0 - tile.v1) * fy, shade(p), vary, fy);
    b.card[id * 3] = fx - 0.5;
    b.card[id * 3 + 1] = fy - 0.5;
    ids.push(id);
  }
  b.idx.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
}

/** A card growing along `axis`, its face turned towards `face` as far as the axis allows. */
function twig(b, tile, base, axis, face, scale, vary, shade, volume) {
  const n = perpendicular(axis, face);
  card(b, tile, base, cross(axis, n), axis, scale, scale, vary, shade, volume);
}

/** Wrap up what was built: geometry of the three versions and the tree's measurements. */
function finish(near, far, cast, trunkRadius, bark) {
  const size = { height: 0, radius: 0 };
  for (const b of [near.leaves, near.bark, far.leaves, far.bark]) b.extent(size);
  near.leaves.turned = far.leaves.turned = true; // the leaves' materials read aCard
  const geo = (set) => ({ leaves: set.leaves.geometry(size.height), bark: set.bark.geometry(size.height) });
  const count = (set) => set.leaves.triangles + set.bark.triangles;
  return {
    near: geo(near),
    far: geo(far),
    cast: geo(cast),
    height: size.height,
    radius: size.radius,
    trunkRadius,
    bark,
    triangles: [count(near), count(far), count(cast)],
  };
}

// --- broad-leaved trees --------------------------------------------------------------------------

// height, crownR, fork, trunkR: least and most, metres.
// A crown is a handful of great boughs, each a mass of foliage of its own that stands out of the crown's
// outline or back from it; each bough is a few lumps, and each lump carries the twigs. That is what gives
// a crown its bays and gaps, and light and shade at every size.
// boughs: how many; boughR: their radius as a share of the crown's; per: lumps on each; lumpR: a lump's
// radius as a share of its bough's; span: how far down the crown the boughs reach (1 = to its middle,
// 2 = to its underside); peak: where the crown is widest (-1 its underside, 1 its top); lobe: how much
// its outline bulges and falls back; gaps: the share of lumps that are missing; squash: how flat the
// lumps are; wide: how much further the lower boughs reach than the upper ones; droop: how much the
// twigs hang; twigs: twig cards on a lump of the usual size (close by), twigScale, sprayScale: their size
// against the picture; farShare, farSize: the share of them the further version keeps, and how much
// larger; inner: bough cards inside each lump (both versions); shoots: the share of twigs that grow out
// of their lump instead of lying on it.
const SPECIES = {
  // a big lime standing free: a broad dome, dense to the ground side
  lime: {
    height: [15, 20], crownR: [5.6, 7.2], fork: [2.6, 3.6], trunkR: [0.36, 0.5],
    boughs: 10, boughR: 0.43, per: 4, lumpR: 0.56, span: 1.5, squash: 0.74, wide: 0.14, droop: 0.5, peak: -0.28, lobe: 0.2, gaps: 0.08,
    twigs: 108, twigScale: 0.56, sprayScale: 0.31, farShare: 0.42, farSize: 1.35, inner: 2, tiles: 'lime', bark: 'lime', rise: 0.1,
  },
  // a beech grown tall inside the forest: a long clean trunk, the crown high up in flat layers
  beech: {
    height: [22, 28], crownR: [4.2, 5.4], fork: [9, 13], trunkR: [0.3, 0.42],
    boughs: 8, boughR: 0.5, per: 3, lumpR: 0.6, span: 1.45, squash: 0.55, wide: 0, droop: 0.2, peak: 0.05, lobe: 0.2, gaps: 0.08,
    twigs: 118, twigScale: 0.6, sprayScale: 0.33, farShare: 0.42, farSize: 1.35, inner: 2, tiles: 'beech', bark: 'beech', rise: 0.16,
  },
  // an old standard apple tree: short trunk, wide open crown
  apple: {
    height: [5.2, 6.6], crownR: [2.5, 3.2], fork: [1.6, 1.9], trunkR: [0.13, 0.18],
    boughs: 6, boughR: 0.5, per: 3, lumpR: 0.6, span: 1.5, squash: 0.72, wide: 0.12, droop: 0.45, peak: -0.1, lobe: 0.26, gaps: 0.12,
    twigs: 78, twigScale: 0.66, sprayScale: 0.41, farShare: 0.45, farSize: 1.35, inner: 2, tiles: 'apple', bark: 'apple', rise: 0.04,
  },
  // hazel: many stems from the ground, leaves down to it; its leaves are seen from close by, so the
  // twigs are as large as they grow
  bush: {
    height: [3.2, 4.6], crownR: [1.9, 2.6], fork: [0.25, 0.4], trunkR: [0.05, 0.07],
    boughs: 6, boughR: 0.5, per: 3, lumpR: 0.6, span: 1.85, squash: 0.9, wide: 0.1, droop: 0.3, peak: -0.35, lobe: 0.26, gaps: 0,
    twigs: 40, shoots: 0.45, twigScale: 0.95, sprayScale: 0.5, farShare: 0.5, farSize: 1.3, inner: 1, tiles: 'lime', bark: 'apple', rise: 0.02, stems: true,
  },
  // a hedge shrub with smaller leaves: a thicket, wider than high
  shrub: {
    height: [2.2, 3.2], crownR: [1.8, 2.5], fork: [0.15, 0.25], trunkR: [0.04, 0.06],
    boughs: 7, boughR: 0.48, per: 3, lumpR: 0.6, span: 1.85, squash: 0.95, wide: 0.1, droop: 0.2, peak: -0.4, lobe: 0.3, gaps: 0,
    twigs: 40, shoots: 0.4, twigScale: 0.8, sprayScale: 0.42, farShare: 0.5, farSize: 1.3, inner: 1, tiles: 'beech', bark: 'apple', rise: 0.02, stems: true,
  },
};

function broadleaf(S, rand, tiles) {
  const near = { leaves: new Builder(), bark: new Builder() };
  const far = { leaves: new Builder(), bark: new Builder() };
  const cast = { leaves: new Builder(), bark: new Builder() };
  const pick = ([a, b]) => a + (b - a) * rand();
  const H = pick(S.height);
  const R = pick(S.crownR);
  const fork = pick(S.fork);
  const trunkR = pick(S.trunkR);
  const leanX = (rand() - 0.5) * H * 0.06;
  const leanZ = (rand() - 0.5) * H * 0.06;
  const crownH = (H - fork) / 2; // vertical radius of the crown
  const centre = [leanX, fork + crownH * 1.02, leanZ];
  const twigTiles = [1, 2, 3].map((i) => tiles[`${S.tiles}_twig${i}`]);
  const boughTiles = [1, 2].map((i) => tiles[`${S.tiles}_bough${i}`]);

  // the crown's outline: widest at `peak`, rounder above it than below
  const peak = S.peak ?? -0.2;
  const outline = (t) => {
    const d = t >= peak ? (t - peak) / (1 - peak) : (t - peak) / (1 + peak);
    return Math.sqrt(Math.max(1 - d * d, 0));
  };
  // no crown is round: it bulges on two or three sides, differently high up and low down
  const lobe = S.lobe ?? 0.2;
  const lobeA = rand() * 6.28;
  const lobeB = rand() * 6.28;
  const lobeC = rand() * 6.28;
  const bulge = (a, y) => 1 + lobe * (0.6 * Math.sin(a + lobeA) + 0.5 * Math.sin(a * 2 + lobeB + y * 1.7) + 0.35 * Math.sin(a * 3 + lobeC - y * 2.1));
  // the great boughs, spread over the crown from the top down, and the lumps of each
  const flat = 0.5 + 0.5 * S.squash; // a bough is flatter than round, though less so than its lumps
  const size = Math.sqrt(R * crownH); // of a tall crown the boughs are larger than its width alone would say
  const boughs = [];
  const lumps = [];
  const turn0 = rand() * 6.28;
  for (let i = 0; i < S.boughs; i++) {
    const y = 1 - ((i + 0.5) / S.boughs) * S.span;
    const a = turn0 + i * 2.39996 + (rand() - 0.5) * 0.7;
    const r = outline(y);
    // lower boughs of a free-standing tree are the larger ones and reach further out
    const br = size * S.boughR * (0.76 + rand() * 0.48) * (1 + 0.25 * Math.min(Math.max(0.2 - y, 0), 0.8));
    const wide = 1 + S.wide * Math.max(0.3 - y, 0);
    // single boughs stand out or back
    const reach = Math.min(Math.max(bulge(a, y) * (0.84 + rand() * 0.3), 0.6), 1.3);
    const sx = Math.cos(a) * r * R * wide * reach;
    const sy = y * crownH * reach;
    const sz = Math.sin(a) * r * R * wide * reach;
    // the bough lies in the crown's surface, a quarter of it standing proud
    const l = Math.hypot(sx, sy, sz) || 1;
    const k = Math.max(1 - (0.75 * br) / l, 0.1);
    const bough = { c: [centre[0] + sx * k, centre[1] + sy * k, centre[2] + sz * k], r: br, out: norm([sx / R, sy / crownH, sz / R]) };
    boughs.push(bough);
    // its lumps: over the side of it that looks out of the crown
    const u = perpendicular(bough.out, randomUnit(rand));
    const v = cross(bough.out, u);
    const n = S.per + (rand() < 0.4 ? 1 : 0);
    const turn = rand() * 6.28;
    for (let j = 0; j < n; j++) {
      const ct = 1 - ((j + 0.35 + rand() * 0.3) / n) * 1.3;
      const st = Math.sqrt(Math.max(1 - ct * ct, 0));
      const w = turn + j * 2.39996 + (rand() - 0.5) * 0.5;
      const d = norm(add(mul(bough.out, ct), add(mul(u, st * Math.cos(w)), mul(v, st * Math.sin(w)))));
      const lr = br * S.lumpR * (0.72 + rand() * 0.56);
      // here and there one is missing: the sky shows through, or the dim inside of the crown
      if (j > 0 && rand() < (S.gaps ?? 0)) continue;
      const off = br - lr * 0.45;
      lumps.push({ c: [bough.c[0] + d[0] * off, bough.c[1] + d[1] * off * flat, bough.c[2] + d[2] * off], r: lr, out: norm(add(mul(d, 0.7), mul(bough.out, 0.5))), bough });
    }
    // and its dim middle
    lumps.push({ c: bough.c, r: br * (S.stems ? 0.5 : 0.62), out: bough.out, bough, core: true });
  }
  // the dim inside of the crown, which shows through the gaps between the boughs
  const cores = S.stems ? 1 : 3;
  for (let i = 0; i < cores; i++) {
    const t = cores === 1 ? 0.5 : i / (cores - 1);
    lumps.push({ c: [centre[0] + (rand() - 0.5) * R * 0.3, centre[1] + (t - 0.45) * crownH * 0.9, centre[2] + (rand() - 0.5) * R * 0.3], r: R * 0.36, out: UP, core: true });
  }

  // how open to the sky a point of the crown is: dim deep inside a lump, on the side of a bough that
  // looks into the crown, under a bough, inside the crown, underneath it
  const inCrown = (p) => Math.min(len([(p[0] - centre[0]) / R, (p[1] - centre[1]) / crownH, (p[2] - centre[2]) / R]), 1.3);
  const shadeIn = (lump) => (p) => {
    const d = len([(p[0] - lump.c[0]) / lump.r, (p[1] - lump.c[1]) / (lump.r * S.squash), (p[2] - lump.c[2]) / lump.r]);
    const under = sstep(-1.0, 0.3, (p[1] - lump.c[1]) / (lump.r * S.squash));
    const low = sstep(-1.1, 0.2, (p[1] - centre[1]) / crownH);
    let s = (0.62 + 0.38 * sstep(0.3, 1.0, d)) * (0.56 + 0.44 * sstep(0.4, 0.95, inCrown(p))) * (0.72 + 0.28 * under) * (0.8 + 0.2 * low) * (lump.core ? 0.7 : 1);
    const g = lump.bough;
    if (g) {
      const q = sub(p, g.c);
      s *= (0.66 + 0.34 * sstep(-0.35, 0.75, dot(q, g.out) / g.r)) * (0.8 + 0.2 * sstep(-0.9, 0.1, q[1] / (g.r * flat)));
    }
    return s;
  };
  // the way the crown faces at a point: out of the crown as a whole, out of its bough, a little out of the lump
  const outOfCrown = (p) => norm([(p[0] - centre[0]) / R, (p[1] - centre[1]) / crownH, (p[2] - centre[2]) / R]);
  const volumeIn = (lump) => (p) => {
    let n = add(mul(norm(sub(p, lump.c)), lump.core ? 0.2 : 0.42), mul(outOfCrown(p), lump.bough ? 0.5 : 0.75));
    if (lump.bough) n = add(n, mul(norm(sub(p, lump.bough.c)), 0.5));
    return norm(add(n, [0, 0.1, 0]));
  };
  const woodShade = (p) => (p[1] < fork ? 0.8 : 0.3 + 0.4 * sstep(0.5, 1.2, inCrown(p)));

  // trunk with a flared foot, carrying on into the crown as a leader
  const top = [centre[0], centre[1] + crownH * 0.4, centre[2]];
  const trunkAt = (y) => {
    const t = Math.min(y / top[1], 1);
    return [leanX * t * t, y, leanZ * t * t];
  };
  const trunkRadiusAt = (y) => {
    const flare = 1 + 0.8 * Math.exp(-y / (trunkR * 1.5));
    const taper = y < fork ? 1 - 0.2 * (y / fork) : 0.8 * (1 - 0.88 * ((y - fork) / (top[1] - fork)));
    return trunkR * flare * taper;
  };
  const trunkPoints = (segs) => {
    const pts = [];
    const wob = rand() * 6;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      // more rings near the foot, where the trunk flares
      const y = top[1] * (t * t * 0.55 + t * 0.45);
      const p = trunkAt(y);
      p[0] += Math.sin(t * 5 + wob) * trunkR * 0.25 * t;
      if (i === 0) p[1] -= 0.35;
      pts.push({ p, r: trunkRadiusAt(y) });
    }
    return pts;
  };
  // where the wood of a lump comes from: the nearest of the limbs' ends, or the leader
  const feeds = [];
  if (S.stems) {
    // a shrub: stems fanning out from the stool
    for (const lump of lumps) {
      if (lump.core) continue;
      const from = [(rand() - 0.5) * 0.4, -0.1, (rand() - 0.5) * 0.4];
      const d = sub(lump.c, from);
      const via = add(from, [d[0] * 0.2, d[1] * 0.75, d[2] * 0.2]);
      const r0 = trunkR * (0.8 + rand() * 0.5);
      limb(near.bark, from, via, lump.c, r0, 0.012, 5, 5, woodShade);
      limb(far.bark, from, via, lump.c, r0 * 1.2, 0.02, 3, 3, woodShade);
    }
  } else {
    tube(near.bark, trunkPoints(10), 12, woodShade);
    tube(far.bark, trunkPoints(6), 7, woodShade);
    tube(cast.bark, trunkPoints(4), 5, woodShade);
    for (let i = 0; i <= 3; i++) feeds.push({ p: trunkAt(fork + (top[1] - fork) * (0.3 + 0.23 * i)), r: trunkRadiusAt(fork + (top[1] - fork) * (0.3 + 0.23 * i)) });
    // a great limb to every bough: the lower ones leave the trunk at its fork, the upper ones the leader
    const within = [];
    for (const bough of boughs) {
      const h = Math.min(Math.max((bough.c[1] - fork) / (top[1] - fork), 0), 1);
      const y0 = fork + (top[1] - fork) * Math.min(Math.max((h - 0.5) * 1.1 + (rand() - 0.5) * 0.08, 0.02), 0.85);
      const from = trunkAt(y0);
      const end = bough.c;
      const d = sub(end, from);
      const via = add(from, [d[0] * 0.4, d[1] * 0.7 + len(d) * S.rise, d[2] * 0.4]);
      const r0 = Math.min(trunkR * (0.5 - 0.2 * h) * (0.85 + rand() * 0.3), trunkRadiusAt(y0) * 0.75);
      limb(near.bark, from, via, end, r0, r0 * 0.3, 7, 7, woodShade);
      limb(far.bark, from, via, end, r0, r0 * 0.3, 4, 5, woodShade);
      limb(cast.bark, from, via, end, r0, r0 * 0.3, 2, 3, woodShade);
      const mid = lerp3(lerp3(from, via, 0.62), lerp3(via, end, 0.62), 0.62);
      feeds.push({ p: end, r: r0 * 0.3 }, { p: mid, r: r0 * 0.55 });
      // a limb carries leaves on its way out too: a lump within the crown, which hides most of the wood
      if (h > 0.25 || rand() < 0.6) within.push({ c: [mid[0], mid[1] + bough.r * 0.25, mid[2]], r: bough.r * (0.5 + rand() * 0.2), out: norm(add(bough.out, [0, 0.6, 0])), within: true });
    }
    lumps.push(...within);
    // and from them a branch into every lump
    for (const lump of lumps) {
      if (lump.core) continue;
      let best = feeds[0];
      let bestD = Infinity;
      for (const f of feeds) {
        const d = len(sub(lump.c, f.p)) + (f.p[1] > lump.c[1] ? 2 : 0);
        if (d < bestD) {
          bestD = d;
          best = f;
        }
      }
      const d = sub(lump.c, best.p);
      const via = add(best.p, [d[0] * 0.45, d[1] * 0.6 + len(d) * 0.12, d[2] * 0.45]);
      const tip = add(lump.c, mul(lump.out, lump.r * 0.35));
      const r0 = Math.min(best.r * 0.8, 0.04 + lump.r * 0.02);
      limb(near.bark, best.p, via, tip, r0, 0.012, 5, 5, woodShade);
      if (lump.c[1] < centre[1]) limb(far.bark, best.p, via, tip, r0 * 1.15, 0.02, 2, 3, woodShade);
    }
  }

  // foliage
  for (const lump of lumps) {
    const shade = shadeIn(lump);
    const volume = volumeIn(lump);
    const at = (d, f) => [lump.c[0] + d[0] * lump.r * f, lump.c[1] + d[1] * lump.r * f * S.squash, lump.c[2] + d[2] * lump.r * f];
    const low = lump.c[1] < centre[1];
    // a direction out of the lump, where it can be seen: not into the crown
    const outward = () => {
      for (let tries = 0; tries < 16; tries++) {
        const d = randomUnit(rand);
        if (lump.core || dot(d, lump.out) > -0.2 - rand() * 0.3) return d;
      }
      return lump.out;
    };
    // a card on the lump's surface, facing out, its twig running across the surface (and hanging a little)
    const surface = (targets, tile, f, size, tilt, hang) => {
      const shadowOnly = targets[0][0] === cast.leaves;
      let d = shadowOnly ? randomUnit(rand) : outward();
      // fewer leaves hang under a bough than stand on it
      if (!shadowOnly && d[1] < -0.45 && rand() < 0.5) d = outward();
      const p = at(d, f);
      const face = norm(add(d, mul(randomUnit(rand), tilt)));
      const axis = perpendicular(face, add(add(randomUnit(rand), [0, -hang * (low ? 1.4 : 0.8), 0]), mul(lump.out, 0.3)));
      const v = rand();
      for (const [b, k] of targets) {
        const s = (size * k) / tile.h;
        // the card's middle on the spot
        const base = sub(p, mul(axis, (tile.h * 0.5 - tile.oy) * s));
        twig(b, tile, base, axis, face, s, v, shade, volume);
      }
    };

    // a twig growing out of the lump: seen from the side it stands against the sky leaf by leaf, which is
    // what frays the outline of a bough
    const shoot = (targets, tile, f, size) => {
      const d = outward();
      const foot = at(d, f);
      const axis = norm(add(add(d, mul(randomUnit(rand), 0.6)), [0, 0.3 - S.droop * (low ? 0.9 : 0.5), 0]));
      const face = randomUnit(rand);
      const v = rand();
      for (const [b, k] of targets) twig(b, tile, foot, axis, face, (size * k) / tile.h, v, shade, volume);
    };

    // large cards through the lump: they close it and stay dim behind the twigs
    const inner = S.inner + (lump.core ? 3 : 0);
    for (let i = 0; i < inner; i++) {
      const d = randomUnit(rand);
      const tile = boughTiles[Math.floor(rand() * 2)];
      const axis = norm(add(d, [0, 0.25, 0]));
      const face = randomUnit(rand);
      const s = (lump.r * (lump.core && !S.stems ? 1.25 : 1.05)) / tile.h;
      const base = sub(at(d, 0.05), mul(axis, tile.h * s * 0.35));
      const v = rand();
      twig(near.leaves, tile, base, axis, face, s, v, shade, volume);
      twig(far.leaves, tile, base, axis, face, s, v, shade, volume);
      if (i < 2) twig(cast.leaves, tile, base, axis, face, s, v, shade, volume);
    }
    if (lump.core) continue;
    // the shadow comes from a few large cards well inside the lump, so that they never shade its outside
    for (let i = 0; i < 4; i++) surface([[cast.leaves, 1]], boughTiles[Math.floor(rand() * 2)], 0.2 + rand() * 0.25, lump.r * 1.2, 1.2, 0);
    // The outside: sprays (pictures of boughs used small: many small leaves) and single twigs (fewer,
    // larger leaves), most of them at the surface of the lump, some deeper. Larger lumps carry more.
    // The further version keeps a share of the same cards, each a little larger.
    const shoots = lump.within ? 0 : S.shoots ?? 0.2;
    const count = Math.round(S.twigs * (lump.within ? 0.5 : 1) * (lump.r / (size * S.boughR * S.lumpR)) ** 2);
    for (let i = 0; i < count; i++) {
      const targets = rand() < S.farShare ? [[near.leaves, 1], [far.leaves, S.farSize]] : [[near.leaves, 1]];
      const deep = rand();
      const f = 1.06 - 0.55 * deep * deep;
      // small at the outside, where single sprays stand against the sky; larger within, where they close the bough
      const grown = 1 + 0.5 * deep * deep;
      if (rand() < shoots) {
        // (twigs only: a whole bough's picture standing on end would be a tree on the tree)
        const tile = twigTiles[Math.floor(rand() * 3)];
        shoot(targets, tile, f - 0.3, tile.h * S.twigScale * (0.9 + rand() * 0.5));
      } else if (rand() < 0.62) {
        const tile = boughTiles[Math.floor(rand() * 2)];
        surface(targets, tile, f, tile.h * S.sprayScale * grown * (0.8 + rand() * 0.45), 0.6, S.droop);
      } else {
        const tile = twigTiles[Math.floor(rand() * 3)];
        surface(targets, tile, f + 0.03, tile.h * S.twigScale * grown * (0.85 + rand() * 0.4), 0.6, S.droop);
      }
    }
  }
  return finish(near, far, cast, trunkR * 1.2, S.bark);
}

// --- spruce --------------------------------------------------------------------------------------

function spruce(rand, tiles, skirted) {
  const near = { leaves: new Builder(), bark: new Builder() };
  const far = { leaves: new Builder(), bark: new Builder() };
  const cast = { leaves: new Builder(), bark: new Builder() };
  const H = 24 + rand() * 9;
  const R = (skirted ? 4.1 : 3.7) + rand() * 1.0;
  const trunkR = 0.26 + rand() * 0.12;
  // inside the forest the lower trunk is bare; at its edge the boughs reach the ground
  const bare = skirted ? 0.9 + rand() * 0.8 : H * (0.3 + rand() * 0.14);
  const boughs = [tiles.spruce_bough1, tiles.spruce_bough2];
  const hangs = [tiles.spruce_hang1, tiles.spruce_hang2];
  const twigs = [tiles.spruce_twig1, tiles.spruce_twig2];
  const any = (list) => list[Math.floor(rand() * list.length)];
  const reachAt = (y) => {
    const t = Math.min(Math.max((y - bare) / (H - bare), 0), 1);
    return R * Math.pow(1 - t, 0.85) * (0.55 + 0.45 * sstep(0, 0.2, t)) + 0.25;
  };
  const shade = (p) => {
    const rho = Math.hypot(p[0], p[2]) / reachAt(p[1]);
    const t = Math.min(Math.max((p[1] - bare) / (H - bare), 0), 1);
    return (0.3 + 0.7 * sstep(0.15, 0.9, rho)) * (0.66 + 0.34 * t);
  };
  const volume = (p) => norm([p[0], Math.hypot(p[0], p[2]) * 0.45 + 0.15, p[2]]);
  const woodShade = (p) => (p[1] < bare ? 0.75 : 0.35);

  const trunkPoints = (segs) => {
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const y = t * H * 0.98;
      pts.push({ p: [0, y - (i === 0 ? 0.35 : 0), 0], r: trunkR * (1 + 0.6 * Math.exp(-y / (trunkR * 1.5))) * (1 - 0.94 * t) + 0.012 });
    }
    return pts;
  };
  tube(near.bark, trunkPoints(10), 10, woodShade);
  tube(far.bark, trunkPoints(5), 6, woodShade);
  tube(cast.bark, trunkPoints(3), 4, woodShade);
  // dead stubs on the bare trunk of a forest tree
  if (!skirted) {
    for (let y = 2.2 + rand() * 2; y < bare - 0.5; y += 0.5 + rand() * 1.3) {
      const a = rand() * Math.PI * 2;
      const o = [Math.cos(a), 0, Math.sin(a)];
      const l = 0.4 + rand() * 1.1;
      const from = mul(o, trunkR * 0.5);
      from[1] = y;
      limb(near.bark, from, add(from, [o[0] * l * 0.5, -0.02, o[2] * l * 0.5]), add(from, [o[0] * l, -l * 0.3, o[2] * l]), 0.025, 0.008, 2, 3, woodShade);
    }
  }

  // a curtain of hanging twigs: the picture's upper edge runs along xDir from `from`
  const curtain = (b, from, xDir, wide, deep, centred) => {
    const tile = any(hangs);
    const sx = wide / tile.w;
    const base = centred ? sub(from, mul(xDir, (tile.w * 0.5 - tile.ox) * sx)) : from;
    card(b, tile, base, xDir, UP, sx, deep / tile.h, rand(), shade, volume);
  };

  // boughs in whorls
  let y = bare;
  let whorl = 0;
  while (y < H - 0.8) {
    const t = (y - bare) / (H - bare);
    const count = t > 0.85 ? 4 : 5 + (rand() < 0.5 ? 1 : 0);
    const phase = whorl * 0.9 + rand();
    for (let k = 0; k < count; k++) {
      const a = phase + (k / count) * Math.PI * 2 + (rand() - 0.5) * 0.4;
      const o = [Math.cos(a), 0, Math.sin(a)];
      const side = [-o[2], 0, o[0]];
      const L = reachAt(y) * (0.82 + rand() * 0.34);
      // the bough leaves the trunk rising (near the top) or level, sags under its weight and lifts its tip
      const rise = Math.tan(-0.22 + 0.95 * Math.pow(t, 1.3));
      const sag = 0.42 - 0.3 * t + rand() * 0.1;
      const lift = 0.16 + 0.1 * rand();
      const at = (s) => [o[0] * L * s, y + L * (s * rise - sag * s * s + lift * s * s * s), o[2] * L * s];
      const tangent = (s) => norm(sub(at(s + 0.04), at(s - 0.04)));
      const chord = norm(sub(at(1), at(0.06)));
      const level = norm([chord[0], chord[1] * 0.5, chord[2]]);
      if (t < 0.93) {
        limb(near.bark, at(0.02), at(0.5), at(0.97), 0.02 + L * 0.008, 0.005, 3, 3, woodShade);
        if (L > 2.4 && k % 2 === 0) limb(far.bark, at(0.02), at(0.5), at(0.97), 0.03 + L * 0.008, 0.01, 2, 3, woodShade);
      }
      const roll = (rand() - 0.5) * 0.7;
      const faceUp = norm(add(add(UP, mul(o, 0.25)), mul(side, roll)));
      // the spray of the bough itself; further off one card, close by two and twigs to both sides
      {
        const tile = any(boughs);
        twig(far.leaves, tile, at(0.05), chord, faceUp, (L * 1.08) / tile.h, rand(), shade, volume);
        // the shadow: every other bough, a little short, so that it does not shade the boughs seen
        if ((k + whorl) % 2 === 0) twig(cast.leaves, tile, at(0.02), chord, UP, (L * 0.95) / tile.h, 0, shade, volume);
        const tileA = any(boughs);
        const tileB = any(boughs);
        twig(near.leaves, tileA, at(0.04), tangent(0.3), faceUp, (L * 0.66) / tileA.h, rand(), shade, volume);
        twig(near.leaves, tileB, at(0.42), tangent(0.75), faceUp, (L * 0.64) / tileB.h, rand(), shade, volume);
        if (L > 0.9) {
          for (const sgn of [-1, 1]) {
            for (let j = 0; j < 2; j++) {
              const s = 0.25 + (j + rand()) * 0.3;
              const tw = any(twigs);
              const axis = norm(add(add(mul(tangent(s), 0.5), mul(side, sgn * 0.85)), [0, -0.2, 0]));
              twig(near.leaves, tw, at(s), axis, add(UP, mul(side, sgn * 0.35)), (Math.min(L * 0.4, 1.5) * (0.8 + rand() * 0.4)) / tw.h, rand(), shade, volume);
            }
          }
        }
      }
      // the twigs hanging from it: a curtain along the bough and one across it
      if (L > 1.0 && t < 0.9) {
        const deep = Math.min(L * 0.55, 1.9) * (0.75 + rand() * 0.5);
        const s = 0.5 + rand() * 0.3;
        const across = at(s);
        across[1] += 0.1;
        const alongFar = (k + whorl) % 2 === 0;
        if (alongFar) curtain(far.leaves, at(0.12), level, L * 0.92, deep, false);
        else curtain(far.leaves, across, side, L * (1.15 - 0.4 * s), deep, true);
        curtain(near.leaves, at(0.12), level, L * 0.92, deep, false);
        curtain(near.leaves, across, side, L * (1.15 - 0.4 * s), deep * (0.8 + rand() * 0.3), true);
        // and single ones, close by
        for (let j = 0; j < 3; j++) {
          const sj = 0.3 + rand() * 0.65;
          const tw = any(twigs);
          const p = at(sj);
          const axis = norm([o[0] * 0.25 + (rand() - 0.5) * 0.5, -1, o[2] * 0.25 + (rand() - 0.5) * 0.5]);
          twig(near.leaves, tw, p, axis, add(mul(o, 0.8), mul(side, rand() - 0.5)), (Math.min(deep * 0.9, 1.2) * (0.7 + rand() * 0.5)) / tw.h, rand(), shade, volume);
        }
      }
    }
    y += (0.6 + rand() * 0.3) * (1 - 0.45 * t) + 0.12;
    whorl++;
  }
  // the leading shoot
  // (a slender point: two narrow cards crossed, standing straight, and a few short twigs rising around its foot)
  const turnTop = rand() * 3;
  for (let k = 0; k < 2; k++) {
    const a = k * 1.571 + turnTop;
    const o = [Math.cos(a), 0, Math.sin(a)];
    const tw = twigs[k % 2];
    for (const b of [near.leaves, far.leaves]) card(b, tw, [0, H - 1.9, 0], o, UP, 0.5 / tw.w, 2.0 / tw.h, rand(), shade, volume);
  }
  for (let k = 0; k < 5; k++) {
    const a = k * 1.257 + turnTop;
    const o = [Math.cos(a), 0, Math.sin(a)];
    const tw = twigs[k % 2];
    const axis = norm(add(mul(o, 0.8), [0, 0.75, 0]));
    const from = [0, H - 1.5 - (k % 2) * 0.45, 0];
    const size = (0.55 + (k % 2) * 0.3) / tw.h;
    twig(near.leaves, tw, from, axis, UP, size, rand(), shade, volume);
    if (k % 2 === 0) twig(far.leaves, tw, from, axis, UP, size * 1.2, rand(), shade, volume);
  }
  return finish(near, far, cast, trunkR * 1.2, 'spruce');
}

/**
 * Grow one tree: 'lime', 'beech', 'apple', 'bush', 'shrub', 'spruce' or 'spruceEdge'.
 * `tiles`: the pictures of the leaf atlas (veg-assets.js).
 * `vary`: for a broad-leaved tree, measures that differ from its kind's (see SPECIES).
 * Returns { near, far, cast: { leaves, bark } (BufferGeometry), height, radius, trunkRadius,
 * bark (which bark it wears), triangles: [near, far, cast] }.
 * Geometry stands on y = 0 with the trunk at the origin.
 */
export function generateTree(species, seed, tiles, vary = null) {
  const rand = rng(seed);
  if (species === 'spruce') return spruce(rand, tiles, false);
  if (species === 'spruceEdge') return spruce(rand, tiles, true);
  return broadleaf(vary ? { ...SPECIES[species], ...vary } : SPECIES[species], rand, tiles);
}
