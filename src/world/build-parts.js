// Parts the farm's buildings are put together from: walls with openings, windows
// with their sashes, bars, casings and shutters, doors, gallery railings, flower
// boxes, the edges, ridges and gutters of roofs, stacks of firewood.
import { THREE } from '../three.js';
import { V } from './buildkit.js';
import { LEAF } from './build-leaves.js';

const UP = V(0, 1, 0);

/** A plane to build on: origin, the directions right and up in it, and its normal n = right x up (out of it). */
export function frame(o, r, u = UP) {
  const right = r.clone().normalize();
  const up = u.clone().normalize();
  const n = V(0, 0, 0).crossVectors(right, up).normalize();
  const at = (x, y, d = 0) => o.clone().addScaledVector(right, x).addScaledVector(up, y).addScaledVector(n, d);
  return { o, r: right, u: up, n, at, sub: (x, y, d = 0) => frame(at(x, y, d), right, up) };
}

/**
 * A board lying on a frame: from (x0, y0) to (x1, y1) in the plane, from depth d0 (back,
 * not drawn unless opt.back) to d1 (front). The grain runs along its longer side.
 * opt.skip: sides to leave out, l r t b.
 */
export function board(kit, name, f, x0, y0, x1, y1, d0, d1, opt = {}) {
  const grainX = opt.grain ? opt.grain === 'x' : x1 - x0 >= y1 - y0;
  const alongU = !kit.finish(name).grainV; // which way the grain lies in the finish's picture
  const o = { ...opt, uAxis: grainX === alongU ? f.r : f.u, origin: f.at(x0, y0, d1), u0: kit.rand(), v0: kit.rand() };
  const P = (x, y, d) => f.at(x, y, d);
  const skip = opt.skip || '';
  kit.poly(name, [P(x0, y0, d1), P(x1, y0, d1), P(x1, y1, d1), P(x0, y1, d1)], o);
  if (!skip.includes('l')) kit.poly(name, [P(x0, y0, d0), P(x0, y0, d1), P(x0, y1, d1), P(x0, y1, d0)], o);
  if (!skip.includes('r')) kit.poly(name, [P(x1, y0, d1), P(x1, y0, d0), P(x1, y1, d0), P(x1, y1, d1)], o);
  if (!skip.includes('t')) kit.poly(name, [P(x0, y1, d1), P(x1, y1, d1), P(x1, y1, d0), P(x0, y1, d0)], o);
  if (!skip.includes('b')) kit.poly(name, [P(x0, y0, d0), P(x1, y0, d0), P(x1, y0, d1), P(x0, y0, d1)], o);
  if (opt.back) kit.poly(name, [P(x1, y0, d0), P(x0, y0, d0), P(x0, y1, d0), P(x1, y1, d0)], o);
}

// ---------------------------------------------------------------------------------------------
// windows
// ---------------------------------------------------------------------------------------------

/** One leaf of a shutter lying open against the wall. f.o: its lower corner at the hinge side... lower left. */
export function shutterLeaf(kit, f, w, h, { kind = 'louvre', colour = [1, 1, 1], hingeLeft = true, finish = 'shutter', rand = Math.random } = {}) {
  const d0 = 0.012;
  const d1 = 0.044;
  const fade = 0.82 + rand() * 0.3;
  const col = [colour[0] * fade, colour[1] * fade, colour[2] * (fade * 0.96)];
  if (kind === 'louvre') {
    const st = 0.055;
    board(kit, finish, f, 0, 0, st, h, d0, d1, { colour: col });
    board(kit, finish, f, w - st, 0, w, h, d0, d1, { colour: col });
    const rails = [0, h * 0.5 - 0.03, h - 0.06];
    for (const y of rails) board(kit, finish, f, st, y, w - st, y + 0.06, d0, d1, { colour: col, skip: 'lr' });
    // backing, so that nothing shows between the slats
    kit.poly(finish, [f.at(st, 0, d0 + 0.004), f.at(w - st, 0, d0 + 0.004), f.at(w - st, h, d0 + 0.004), f.at(st, h, d0 + 0.004)], { colour: [col[0] * 0.25, col[1] * 0.25, col[2] * 0.25] });
    for (let p = 0; p < 2; p++) {
      const ya = rails[p] + 0.06;
      const yb = rails[p + 1];
      const n = Math.max(2, Math.round((yb - ya) / 0.042));
      const pitch = (yb - ya) / n;
      for (let i = 0; i < n; i++) {
        const y = ya + i * pitch;
        // each slat leans out at the bottom and sheds the rain
        const a = f.at(st, y - 0.004, d1 - 0.004);
        const b = f.at(w - st, y - 0.004, d1 - 0.004);
        const c = f.at(w - st, y + pitch * 1.05, d0 + 0.008);
        const d = f.at(st, y + pitch * 1.05, d0 + 0.008);
        kit.poly(finish, [a, b, c, d], { colour: col, uAxis: f.r });
        kit.poly(finish, [b, a, d, c], { colour: [col[0] * 0.55, col[1] * 0.55, col[2] * 0.55], uAxis: f.r });
      }
    }
  } else {
    // boards on battens
    const n = Math.max(2, Math.round(w / 0.16));
    for (let i = 0; i < n; i++) {
      const s = 0.9 + rand() * 0.2;
      board(kit, finish, f, (i * w) / n + 0.002, 0, ((i + 1) * w) / n - 0.002, h, d0, d1 - 0.01, { colour: [col[0] * s, col[1] * s, col[2] * s], grain: 'y', skip: i === 0 ? 'r' : i === n - 1 ? 'l' : 'lr' });
    }
    for (const y of [h * 0.16, h * 0.78]) board(kit, finish, f, 0.02, y, w - 0.02, y + 0.07, d1 - 0.01, d1 + 0.012, { colour: [col[0] * 0.9, col[1] * 0.9, col[2] * 0.9] });
  }
  // strap hinges and the catch that holds the leaf open
  for (const y of [h * 0.17, h * 0.8]) {
    const x0 = hingeLeft ? -0.015 : w * 0.45;
    const x1 = hingeLeft ? w * 0.55 : w + 0.015;
    board(kit, 'iron', f, x0, y - 0.014, x1, y + 0.014, d1, d1 + 0.006, { skip: '' });
  }
  const cx = hingeLeft ? w - 0.05 : 0.05;
  board(kit, 'iron', f, cx - 0.012, -0.05, cx + 0.012, 0.03, 0, d1 + 0.012, {});
}

/**
 * A window set into an opening. f.o is the opening's lower left corner on the face of the wall.
 * opt: cols (casements), rows (panes above one another in each), depth of the reveal,
 *      shutters: 0 none, -1 left, 1 right, 2 both; shutterKind; casing: false for a bare hole;
 *      frameFinish ('paint'), sillFinish
 */
export function windowUnit(kit, f, w, h, opt = {}) {
  const { cols = 2, rows = 3, depth = 0.1, shutters = 0, shutterKind = 'louvre', casing = true, rand = Math.random } = opt;
  const paint = opt.frameFinish || 'paint';
  const tone = 0.9 + rand() * 0.14;
  const pc = [tone, tone, tone * 0.98];
  const dg = -depth + 0.012; // glass
  const ds = -depth + 0.04; // face of the sashes
  // the glass: uv counts panes; their number rides along as roughness and metalness (see buildtex.js)
  kit.poly('glass', [f.at(0, 0, dg), f.at(w, 0, dg), f.at(w, h, dg), f.at(0, h, dg)], {
    tile: [w / cols, h / rows],
    origin: f.at(0, 0, dg),
    uAxis: f.r,
    u0: 0,
    v0: 0,
    rough: (cols * 16) / 255,
    metal: (rows * 16) / 255,
    colour: opt.glassColour,
  });
  // sashes: a frame round the opening, meeting stiles between casements, bars between panes
  const st = Math.min(0.045, w * 0.09);
  board(kit, paint, f, 0, 0, st, h, dg, ds, { colour: pc, skip: 'ltb' });
  board(kit, paint, f, w - st, 0, w, h, dg, ds, { colour: pc, skip: 'rtb' });
  board(kit, paint, f, st, h - st, w - st, h, dg, ds, { colour: pc, skip: 'lrt' });
  board(kit, paint, f, st, 0, w - st, st * 1.2, dg, ds, { colour: pc, skip: 'lrb' });
  for (let c = 1; c < cols; c++) board(kit, paint, f, (c * w) / cols - st * 0.75, st, (c * w) / cols + st * 0.75, h - st, dg, ds + 0.006, { colour: pc, skip: 'tb' });
  for (let c = 0; c < cols; c++) {
    const xa = c === 0 ? st : (c * w) / cols + st * 0.75;
    const xb = c === cols - 1 ? w - st : ((c + 1) * w) / cols - st * 0.75;
    for (let r = 1; r < rows; r++) board(kit, paint, f, xa, (r * h) / rows - 0.011, xb, (r * h) / rows + 0.011, dg, ds - 0.008, { colour: pc, skip: 'lr' });
  }
  if (casing) {
    const cw = opt.casingWidth ?? 0.065;
    const cf = opt.casingFinish || paint;
    const cc = opt.casingColour || pc;
    board(kit, cf, f, -cw, 0, 0, h, 0, 0.022, { colour: cc, skip: 'tb' });
    board(kit, cf, f, w, 0, w + cw, h, 0, 0.022, { colour: cc, skip: 'tb' });
    // head with its little drip board
    board(kit, cf, f, -cw - 0.015, h, w + cw + 0.015, h + cw * 1.2, 0, 0.03, { colour: cc });
    board(kit, cf, f, -cw - 0.035, h + cw * 1.2, w + cw + 0.035, h + cw * 1.2 + 0.022, 0, 0.065, { colour: cc });
    // sill, jutting out to throw the water clear
    board(kit, opt.sillFinish || cf, f, -cw - 0.03, -0.05, w + cw + 0.03, 0, -depth, 0.07, { colour: cc });
  } else if (opt.sill !== false) {
    board(kit, opt.sillFinish || 'timber', f, -0.04, -0.05, w + 0.04, 0, -depth, 0.045, {});
  }
  if (shutters) {
    const cw = casing ? (opt.casingWidth ?? 0.065) : 0;
    const sw = opt.shutterWidth ?? w / 2;
    const so = { kind: shutterKind, colour: opt.shutterColour, rand, finish: opt.shutterFinish };
    if (shutters === 2 || shutters === -1) shutterLeaf(kit, f.sub(-cw - sw - 0.012, 0.005), sw, h - 0.01, { ...so, hingeLeft: false });
    if (shutters === 2 || shutters === 1) shutterLeaf(kit, f.sub(w + cw + 0.012, 0.005), sw, h - 0.01, { ...so, hingeLeft: true });
  }
}

// ---------------------------------------------------------------------------------------------
// doors
// ---------------------------------------------------------------------------------------------

/** A leaf of upright boards with battens and braces on its face. f.o: lower left corner, at the face of the leaf. */
function plankLeaf(kit, f, w, h, { finish = 'darkboards', colour = [1, 1, 1], rand = Math.random, hingeLeft = true, braces = true, hinges = true, handle = true } = {}) {
  const n = Math.max(2, Math.round(w / 0.17));
  for (let i = 0; i < n; i++) {
    const s = 0.88 + rand() * 0.24;
    board(kit, finish, f, (i * w) / n + 0.0025, 0, ((i + 1) * w) / n - 0.0025, h, -0.04, -0.008 + rand() * 0.006, { colour: [colour[0] * s, colour[1] * s, colour[2] * s], grain: 'y', skip: 'lr' });
  }
  const bc = [colour[0] * 0.82, colour[1] * 0.82, colour[2] * 0.82];
  if (braces) {
    const ys = h > 2.6 ? [h * 0.1, h * 0.5, h * 0.9] : [h * 0.14, h * 0.86];
    for (const y of ys) board(kit, finish, f, 0.03, y - 0.065, w - 0.03, y + 0.065, 0, 0.03, { colour: bc });
    for (let k = 0; k < ys.length - 1; k++) {
      const a = f.at(hingeLeft ? 0.07 : w - 0.07, ys[k] + 0.065, 0.015);
      const b = f.at(hingeLeft ? w - 0.07 : 0.07, ys[k + 1] - 0.065, 0.015);
      kit.beam(finish, a, b, 0.12, 0.03, { colour: bc, up: f.n, open: true, skip: 'b' });
    }
  }
  if (hinges) {
    const ys = h > 2.6 ? [h * 0.1, h * 0.5, h * 0.9] : [h * 0.14, h * 0.86];
    for (const y of ys) {
      const x0 = hingeLeft ? -0.02 : w + 0.02;
      const len = (hingeLeft ? 1 : -1) * Math.min(w * 0.7, 0.9);
      board(kit, 'iron', f, Math.min(x0, x0 + len), y - 0.024, Math.max(x0, x0 + len), y + 0.024, 0.03, 0.038, {});
    }
  }
  if (handle) {
    const x = hingeLeft ? w - 0.09 : 0.09;
    board(kit, 'iron', f, x - 0.025, h * 0.42, x + 0.025, h * 0.42 + 0.2, 0, 0.012, {});
    kit.tube('iron', [f.at(x, h * 0.42 + 0.03, 0.012), f.at(x, h * 0.42 + 0.03, 0.06), f.at(x, h * 0.42 + 0.16, 0.06), f.at(x, h * 0.42 + 0.16, 0.012)], 0.009, 5, {});
  }
}

/** A framed door with fielded panels (the front door). f.o: lower left corner at the face of the leaf. */
function panelLeaf(kit, f, w, h, { colour = [1, 1, 1], finish = 'gloss', rand = Math.random } = {}) {
  void rand;
  board(kit, finish, f, 0, 0, w, h, -0.04, 0, { colour: [colour[0] * 0.8, colour[1] * 0.8, colour[2] * 0.8], grain: 'y' });
  const st = 0.115;
  const rails = [0, h * 0.2, h * 0.56, h - st];
  board(kit, finish, f, 0, 0, st, h, 0, 0.018, { colour });
  board(kit, finish, f, w - st, 0, w, h, 0, 0.018, { colour });
  board(kit, finish, f, w / 2 - st * 0.45, 0, w / 2 + st * 0.45, h, 0, 0.018, { colour });
  for (const y of rails) board(kit, finish, f, st, y, w - st, y + st, 0, 0.018, { colour, skip: 'lr' });
  // raised fields in the panels
  for (let k = 0; k < rails.length - 1; k++) {
    for (const [xa, xb] of [
      [st, w / 2 - st * 0.45],
      [w / 2 + st * 0.45, w - st],
    ]) {
      const ya = rails[k] + st;
      const yb = rails[k + 1];
      if (yb - ya < 0.12) continue;
      board(kit, finish, f, xa + 0.035, ya + 0.035, xb - 0.035, yb - 0.035, 0, 0.012, { colour: [colour[0] * 1.08, colour[1] * 1.08, colour[2] * 1.08] });
    }
  }
  // handle and lock plate
  board(kit, 'iron', f, w - st * 0.5 - 0.022, h * 0.42, w - st * 0.5 + 0.022, h * 0.42 + 0.19, 0.018, 0.026, {});
  kit.tube('steel', [f.at(w - st * 0.5, h * 0.42 + 0.15, 0.026), f.at(w - st * 0.5, h * 0.42 + 0.15, 0.07), f.at(w - st * 0.5 - 0.11, h * 0.42 + 0.15, 0.07)], 0.009, 5, {});
}

/**
 * A door set into an opening. f.o: lower left corner of the opening on the face of the wall.
 * opt.kind: 'panel' | 'plank' | 'double' | 'split'; depth of the reveal; colour; finish.
 */
export function doorUnit(kit, f, w, h, opt = {}) {
  const { kind = 'plank', depth = 0.12, rand = Math.random, casing = true } = opt;
  const leaf = f.sub(0, 0, -depth + 0.045);
  if (casing) {
    const cf = opt.casingFinish || 'beam';
    const cw = opt.casingWidth ?? 0.13;
    board(kit, cf, f, -cw, 0, 0, h, 0, 0.03, { grain: 'y', skip: 'b' });
    board(kit, cf, f, w, 0, w + cw, h, 0, 0.03, { grain: 'y', skip: 'b' });
    board(kit, cf, f, -cw - 0.05, h, w + cw + 0.05, h + cw * 1.15, 0, 0.04, {});
  }
  if (kind === 'panel') panelLeaf(kit, leaf, w, h, { colour: opt.colour, finish: opt.finish || 'gloss', rand });
  else if (kind === 'double') {
    plankLeaf(kit, leaf.sub(0, 0.02), w / 2 - 0.006, h - 0.03, { finish: opt.finish, colour: opt.colour, rand, hingeLeft: true, handle: false });
    plankLeaf(kit, leaf.sub(w / 2 + 0.006, 0.02), w / 2 - 0.006, h - 0.03, { finish: opt.finish, colour: opt.colour, rand, hingeLeft: false, handle: false });
    // the bar that keeps the two leaves shut
    board(kit, 'iron', leaf, w / 2 - 0.3, h * 0.48, w / 2 + 0.3, h * 0.48 + 0.05, 0.03, 0.042, {});
    kit.poly('dark', [f.at(0, 0, -depth + 0.004), f.at(w, 0, -depth + 0.004), f.at(w, h, -depth + 0.004), f.at(0, h, -depth + 0.004)], {});
  } else if (kind === 'split') {
    // stable door in two halves
    const mid = h * 0.52;
    plankLeaf(kit, leaf.sub(0, 0.015), w, mid - 0.02, { finish: opt.finish, colour: opt.colour, rand, braces: true, handle: false });
    plankLeaf(kit, leaf.sub(0, mid + 0.005), w, h - mid - 0.01, { finish: opt.finish, colour: opt.colour, rand, braces: true });
    kit.poly('dark', [f.at(0, 0, -depth + 0.004), f.at(w, 0, -depth + 0.004), f.at(w, h, -depth + 0.004), f.at(0, h, -depth + 0.004)], {});
  } else {
    plankLeaf(kit, leaf.sub(0, 0.015), w, h - 0.02, { finish: opt.finish, colour: opt.colour, rand, hingeLeft: opt.hingeLeft !== false });
    kit.poly('dark', [f.at(0, 0, -depth + 0.004), f.at(w, 0, -depth + 0.004), f.at(w, h, -depth + 0.004), f.at(0, h, -depth + 0.004)], {});
  }
  if (opt.threshold !== false) board(kit, opt.thresholdFinish || 'stone', f, -0.06, -0.07, w + 0.06, 0, -depth, 0.1, { tile: 1.2 });
}

// ---------------------------------------------------------------------------------------------
// walls
// ---------------------------------------------------------------------------------------------

/**
 * A wall that is planned first and built at the end: windows and doors are noted with
 * their place, the wall is then cut round them and each is set into its opening.
 * Coordinates are in the wall's frame: x to the right seen from outside, y up.
 */
export class WallPlan {
  constructor(kit, finish, f, outline, opt = {}) {
    this.kit = kit;
    this.finish = finish;
    this.f = f;
    this.outline = outline;
    this.opt = opt;
    this.depth = opt.depth ?? 0.1;
    this.openings = [];
    this.fittings = [];
  }

  /** A window whose sill is at height y and whose middle is at x. */
  window(x, y, w, h, opt = {}) {
    this.openings.push([x - w / 2, y, x + w / 2, y + h]);
    this.fittings.push(() => windowUnit(this.kit, this.f.sub(x - w / 2, y), w, h, { depth: this.depth, ...opt }));
    return this;
  }

  /** A door whose threshold is at height y and whose middle is at x. */
  door(x, y, w, h, opt = {}) {
    const depth = opt.depth ?? Math.max(this.depth, 0.12);
    this.openings.push([x - w / 2, y, x + w / 2, y + h, depth]);
    this.fittings.push(() => doorUnit(this.kit, this.f.sub(x - w / 2, y), w, h, { ...opt, depth }));
    return this;
  }

  /** A bare opening, dark behind. */
  hole(x0, y0, x1, y1, depth = this.depth) {
    this.openings.push([x0, y0, x1, y1, depth]);
    this.fittings.push(() => this.kit.poly('dark', [this.f.at(x0, y0, -depth), this.f.at(x1, y0, -depth), this.f.at(x1, y1, -depth), this.f.at(x0, y1, -depth)], {}));
    return this;
  }

  build() {
    // reveals as deep as each fitting needs: the wall is cut once per depth
    const byDepth = new Map();
    for (const o of this.openings) {
      const d = o[4] ?? this.depth;
      if (!byDepth.has(d)) byDepth.set(d, []);
      byDepth.get(d).push(o);
    }
    const all = this.openings.map((o) => o.slice(0, 4));
    for (const [x0, y0, x1, y1] of all) this.kit.blind([this.f.at(x0, y0), this.f.at(x1, y0), this.f.at(x1, y1), this.f.at(x0, y1)]);
    this.kit.wall(this.finish, this.f.o, this.f.r, this.f.u, this.outline, all, 0, this.opt);
    const reveal = this.opt.reveal || this.finish;
    const ro = { ...this.opt, colour: this.opt.revealColour || this.opt.colour };
    for (const [depth, list] of byDepth) {
      for (const [x0, y0, x1, y1] of list) {
        const at = (x, y, d = 0) => this.f.at(x, y, -d);
        this.kit.poly(reveal, [at(x0, y0), at(x0, y0, depth), at(x0, y1, depth), at(x0, y1)], ro);
        this.kit.poly(reveal, [at(x1, y1), at(x1, y1, depth), at(x1, y0, depth), at(x1, y0)], ro);
        this.kit.poly(reveal, [at(x1, y0), at(x1, y0, depth), at(x0, y0, depth), at(x0, y0)], ro);
        this.kit.poly(reveal, [at(x0, y1), at(x0, y1, depth), at(x1, y1, depth), at(x1, y1)], ro);
      }
    }
    for (const fit of this.fittings) fit();
  }
}

// ---------------------------------------------------------------------------------------------
// galleries
// ---------------------------------------------------------------------------------------------

// Half the outline of a sawn baluster board: [half width, height] as fractions.
const BALUSTER = [
  [1.0, 0.0],
  [1.0, 0.1],
  [0.42, 0.2],
  [0.42, 0.3],
  [1.0, 0.46],
  [0.5, 0.66],
  [0.36, 0.78],
  [1.0, 0.9],
  [1.0, 1.0],
];

/**
 * Railing of sawn boards between two rails, from a to b (level). `out` points away from the
 * building (the boards' good side).
 */
export function balustrade(kit, a, b, height, rand, { finish = 'timber', out = null, colour = [1, 1, 1], spacing = 0.145, plain = false } = {}) {
  const d = V(0, 0, 0).subVectors(b, a);
  const len = d.length();
  if (len < 0.05) return;
  d.normalize();
  const o = out || V(0, 0, 0).crossVectors(d, UP).normalize();
  const f = frame(a, d, UP);
  const flip = f.n.dot(o) < 0; // the frame's normal may look inwards; either way both faces are drawn
  void flip;
  kit.beam(finish, a.clone().addScaledVector(UP, 0.09), b.clone().addScaledVector(UP, 0.09), 0.065, 0.08, { colour });
  kit.beam(finish, a.clone().addScaledVector(UP, height), b.clone().addScaledVector(UP, height), 0.1, 0.065, { colour });
  const n = Math.max(1, Math.round(len / spacing));
  const bw = (len / n) * 0.8;
  const h0 = 0.13;
  const h1 = height - 0.03;
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n) * len;
    const s = 0.82 + rand() * 0.32;
    const c = [colour[0] * s, colour[1] * s, colour[2] * s];
    if (plain) {
      board(kit, finish, f, x - bw / 2, h0, x + bw / 2, h1, -0.012, 0.012, { colour: c, grain: 'y', back: true, skip: 'tb' });
      continue;
    }
    const pts = [];
    for (const [w, t] of BALUSTER) pts.push([x + (bw / 2) * w, h0 + (h1 - h0) * t]);
    for (let k = BALUSTER.length - 1; k >= 0; k--) pts.push([x - (bw / 2) * BALUSTER[k][0], h0 + (h1 - h0) * BALUSTER[k][1]]);
    kit.shape(finish, f.at(0, 0, 0.012), f.r, f.u, pts, 0.024, { colour: c, rim: false, turn: true });
  }
}

/**
 * A box of geraniums along the line a to b; `out` points away from the building.
 * opt.hanging: let them trail down over the box; opt.pink: a box of the pink sort now and then.
 */
export function flowerBox(kit, a, b, out, rand, { hanging = true, lush = 1, brackets = true } = {}) {
  const len = a.distanceTo(b);
  if (len < 0.2) return;
  // a frame whose normal is `out`: x runs along the box, d = 0 is its outer face
  const r = V(0, 0, 0).crossVectors(UP, out).normalize();
  const start = V(0, 0, 0).subVectors(b, a).dot(r) > 0 ? a : b;
  const g = frame(start.clone().addScaledVector(out, 0.22), r, UP);
  board(kit, 'oldplank', g, 0, 0, len, 0.17, -0.18, 0, { back: true, colour: [0.8, 0.74, 0.68] });
  kit.poly('soil', [g.at(0.02, 0.15, -0.02), g.at(len - 0.02, 0.15, -0.02), g.at(len - 0.02, 0.15, -0.16), g.at(0.02, 0.15, -0.16)], {});
  if (brackets) {
    for (let x = 0.25; x < len; x += 1.1) board(kit, 'iron', g, x - 0.012, -0.03, x + 0.012, 0, -0.22, 0.01, {});
  }
  const pink = rand() < 0.18;
  const n = Math.max(1, Math.round((len / 0.2) * lush));
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.2 + rand() * 0.6) / n) * len;
    const mid = g.at(x, 0.14, -0.09);
    const s = 0.85 + rand() * 0.4;
    const hgt = 0.36 * s;
    const wid = 0.3 * s;
    const cell = pink && rand() < 0.7 ? LEAF.geraniumPink : rand() < 0.15 ? LEAF.foliage : LEAF.geranium;
    const turn = rand() * Math.PI;
    const tone = 0.85 + rand() * 0.3;
    const col = [tone, tone, tone];
    // two crossed cards standing in the box
    for (let k = 0; k < 2; k++) {
      const ang = turn + (k * Math.PI) / 2;
      const w2 = V(Math.cos(ang), 0, Math.sin(ang)).multiplyScalar(wid / 2);
      const lean = out.clone().multiplyScalar(0.05 + rand() * 0.06);
      kit.card('leaf', mid.clone().sub(w2), mid.clone().add(w2), mid.clone().add(w2).add(lean).addScaledVector(UP, hgt), mid.clone().sub(w2).add(lean).addScaledVector(UP, hgt), cell, { colour: col, normal: UP });
    }
    if (hanging && rand() < 0.85) {
      // a trail hanging down over the front of the box
      const half = g.r.clone().multiplyScalar(0.14 * s);
      const drop = 0.32 + rand() * 0.34;
      const top = g.at(x, 0.2, -0.03);
      const bottom = g.at(x, 0.2 - drop, 0.05 + rand() * 0.05);
      kit.card('leaf', bottom.clone().sub(half), bottom.clone().add(half), top.clone().add(half), top.clone().sub(half), pink ? LEAF.trailPink : LEAF.trail, { colour: col, normal: out.clone().add(UP).normalize() });
    }
  }
}

// ---------------------------------------------------------------------------------------------
// roofs
// ---------------------------------------------------------------------------------------------

/**
 * The ends of the lowest tiles along an eave: from a to b along the edge of the roof,
 * `down` the direction of the fall there (unit), `normal` the roof's.
 */
export function tileEdge(kit, a, b, down, normal, rand, { width = 0.168, finish = 'tiles', lap = 0.075 } = {}) {
  const e = V(0, 0, 0).subVectors(b, a);
  const len = e.length();
  const n = Math.max(1, Math.round(len / width));
  e.normalize();
  for (let layer = 0; layer < 2; layer++) {
    for (let i = 0; i < n + layer; i++) {
      const t0 = Math.max(0, (i - layer * 0.5) / n);
      const t1 = Math.min(1, (i + 1 - layer * 0.5) / n);
      if (t1 - t0 < 0.2 / n) continue;
      const mid = a.clone().addScaledVector(e, ((t0 + t1) / 2) * len);
      const lift = layer === 0 ? 0.012 + rand() * 0.007 : -0.012;
      const out = (layer === 0 ? lap : lap - 0.03) + (rand() - 0.5) * 0.012;
      const p0 = mid.clone().addScaledVector(down, -0.1).addScaledVector(normal, lift);
      const p1 = mid.clone().addScaledVector(down, out).addScaledVector(normal, lift - 0.004);
      const s = 0.8 + rand() * 0.35;
      kit.beam(finish, p0, p1, (t1 - t0) * len - 0.007, 0.019, { up: normal, cap0: false, cap1: true, skip: layer === 0 ? 'rl' : 'rlt', colour: [s, s, s], tile: 0.5 });
    }
  }
}

/** Half-round tiles along a ridge or a hip, each lapping over the next, from a (top) to b. */
export function ridgeTiles(kit, a, b, rand, { length = 0.36, radius = 0.105, finish = 'tiles', lift = 0.02 } = {}) {
  const d = V(0, 0, 0).subVectors(b, a);
  const len = d.length();
  const n = Math.max(1, Math.round(len / length));
  d.normalize();
  for (let i = 0; i < n; i++) {
    const p0 = a.clone().addScaledVector(d, (i / n) * len - 0.02);
    const p1 = a.clone().addScaledVector(d, ((i + 1) / n) * len + 0.015);
    p0.y += lift + 0.012;
    p1.y += lift - 0.008;
    const s = 0.75 + rand() * 0.35;
    kit.log(finish, p0, p1, radius * 0.93, 8, { r0: radius * 1.06, colour: [s, s * 0.97, s * 0.95], tile: 0.6, cap: true });
  }
}

/**
 * The stepped edge of the tiles along a verge (the sloping edge at a gable): from a (top)
 * to b (bottom), with the roof's normal, and `side` pointing out past the edge.
 */
export function vergeTiles(kit, a, b, normal, side, rand, { course = 0.165, finish = 'tiles' } = {}) {
  const d = V(0, 0, 0).subVectors(b, a);
  const len = d.length();
  const n = Math.max(1, Math.round(len / course));
  d.normalize();
  for (let i = 0; i < n; i++) {
    const p0 = a.clone().addScaledVector(d, (i / n) * len).addScaledVector(side, 0.02).addScaledVector(normal, 0.03);
    const p1 = a.clone().addScaledVector(d, ((i + 1.25) / n) * len).addScaledVector(side, 0.02).addScaledVector(normal, 0.012);
    const s = 0.8 + rand() * 0.3;
    kit.beam(finish, p0, p1, 0.16, 0.02, { up: normal, colour: [s, s, s], cap0: false, tile: 0.5 });
  }
}

/** A half-round gutter from a to b on iron hooks, hung `drop` below the points given. */
export function gutter(kit, a, b, { radius = 0.062, finish = 'zinc' } = {}) {
  const d = V(0, 0, 0).subVectors(b, a);
  const len = d.length();
  d.normalize();
  const side = V(0, 0, 0).crossVectors(UP, d).normalize();
  const rows = [];
  const steps = Math.max(2, Math.round(len / 2.5));
  for (let j = 0; j <= 6; j++) {
    const ang = Math.PI + (j / 6) * Math.PI; // the lower half of a circle
    const row = [];
    for (let i = 0; i <= steps; i++) {
      row.push(a.clone().addScaledVector(d, (i / steps) * len).addScaledVector(side, Math.cos(ang) * radius).addScaledVector(UP, Math.sin(ang) * radius));
    }
    rows.push(row);
  }
  kit.sheet(finish, rows, { colour: [0.4, 0.4, 0.4] }); // the inside, grimy
  kit.sheet(finish, rows.map((r) => r.slice().reverse()), {});
  for (let x = 0.3; x < len; x += 0.92) {
    const p = a.clone().addScaledVector(d, x);
    kit.tube('iron', [p.clone().addScaledVector(side, -radius - 0.004), p.clone().addScaledVector(side, -radius * 0.7).addScaledVector(UP, -radius * 0.75), p.clone().addScaledVector(UP, -radius - 0.004), p.clone().addScaledVector(side, radius * 0.7).addScaledVector(UP, -radius * 0.75), p.clone().addScaledVector(side, radius + 0.004)], 0.007, 4, {});
  }
}

/**
 * A roof of two slopes over a box x in [-hw, hw], z in [z0, z1], ridge along z, with all
 * that shows at its edges. Returns the height of the ridge.
 * o: { wallTop, pitch, sideOver, endOver, finish ('tiles' | 'eternit'), rafters, sag }
 */
export function gableRoof(kit, hw, z0, z1, o, rand) {
  const { wallTop, pitch, sideOver = 0.9, endOver = 0.8, finish = 'tiles', under = 'beam', sag = 0.03 } = o;
  const T = finish === 'tiles' ? 0.085 : 0.05;
  const ridge = wallTop + hw * pitch;
  const ex = hw + sideOver;
  const za = z0 - endOver;
  const zb = z1 + endOver;
  const len = zb - za;
  const dip = (x, z) => -sag * (1 - ((2 * (z - za)) / len - 1) ** 2) * (1 - 0.5 * Math.abs(x) / ex) + 0.012 * Math.sin(z * 1.9 + x);
  const top = (x, z) => ridge - Math.abs(x) * pitch + dip(x, z);
  const slope = Math.hypot(1, pitch);
  const nz = Math.max(2, Math.round(len / 1.2));
  const nx = Math.max(2, Math.round(ex / 1.1));
  kit.solid(() => {
    for (const s of [-1, 1]) {
      const rows = [];
      const below = [];
      for (let j = 0; j <= nx; j++) {
        const x = (s * ex * j) / nx;
        const row = [];
        const row2 = [];
        for (let i = 0; i <= nz; i++) {
          const z = s > 0 ? za + (len * i) / nz : zb - (len * i) / nz;
          row.push(V(x, top(x, z), z));
          row2.push(V(x, top(x, z) - T, z));
        }
        rows.push(row);
        below.push(row2.reverse());
      }
      kit.sheet(finish, rows, { uv: (i, j, p) => [p.z * s, -Math.abs(p.x) * slope] });
      kit.sheet(under, below, { uv: (i, j, p) => [p.z, Math.abs(p.x) * slope], colour: [0.75, 0.72, 0.7] });
    }
  });
  for (const s of [-1, 1]) {
    const normal = V(s * pitch, 1, 0).normalize();
    const down = V(s, -pitch, 0).normalize();
    // eaves: the board under the tiles' edge, and the tile ends themselves
    const ea = V(s * ex, top(s * ex, za), za);
    const eb = V(s * ex, top(s * ex, zb), zb);
    kit.polyOut(under, [ea, eb, eb.clone().add(V(0, -T, 0)), ea.clone().add(V(0, -T, 0))], V(0, wallTop, (z0 + z1) / 2), { colour: [0.7, 0.66, 0.62] });
    if (finish === 'tiles') tileEdge(kit, s > 0 ? ea : eb, s > 0 ? eb : ea, down, normal, rand);
    // verges: barge boards, and the stepped ends of the tile courses
    for (const [z, out] of [
      [za, -1],
      [zb, 1],
    ]) {
      const a = V(0, top(0, z), z);
      const b = V(s * ex, top(s * ex, z), z);
      kit.beam(under, a.clone().add(V(0, -T / 2 - 0.05, out * 0.012)), b.clone().add(V(0, -T / 2 - 0.05, out * 0.012)), 0.028, T + 0.13, { colour: [0.78, 0.74, 0.7] });
      if (finish === 'tiles') vergeTiles(kit, a, b, normal, V(0, 0, out), rand);
    }
    // rafters under the overhang
    if (o.rafters !== false) {
      for (let z = za + 0.25; z < zb - 0.1; z += 0.95) {
        const xa = hw - 0.25;
        const xb = ex - 0.04;
        kit.beam('beam', V(s * xa, top(xa, z) - T - 0.075, z), V(s * xb, top(xb, z) - T - 0.075, z), 0.1, 0.14, { cap0: false });
      }
    }
  }
  if (finish === 'tiles') ridgeTiles(kit, V(0, top(0, za) + 0.005, za - 0.02), V(0, top(0, zb) + 0.005, zb + 0.02), rand, { lift: 0.0 });
  else kit.beam('zinc', V(0, top(0, za) + 0.02, za), V(0, top(0, zb) + 0.02, zb), 0.36, 0.05, {});
  return { ridge, top, T, ex, za, zb };
}

// ---------------------------------------------------------------------------------------------
// what stands about
// ---------------------------------------------------------------------------------------------

/**
 * Firewood stacked against a wall: split logs seen end on. The stack fills the box
 * x in [0, length], y in [0, height] of the frame f and is `depth` thick (towards -n).
 */
export function woodStack(kit, f, length, height, depth, rand) {
  kit.solid(() => {
    kit.poly('dark', [f.at(0, 0, -0.07), f.at(length, 0, -0.07), f.at(length, height - 0.05, -0.07), f.at(0, height - 0.05, -0.07)], {});
  });
  let y = 0;
  const tops = [];
  while (y < height - 0.03) {
    const rowH = 0.085 + rand() * 0.05;
    let x = rand() * 0.04;
    while (x < length - 0.03) {
      const w = Math.min(0.07 + rand() * 0.075, length - x);
      const cx = x + w / 2;
      const cy = y + rowH / 2;
      const d = -rand() * 0.06;
      // an end with three to five corners
      const corners = 3 + Math.floor(rand() * 3);
      const pts = [];
      const a0 = rand() * 6.28;
      for (let k = 0; k < corners; k++) {
        const a = a0 + (k / corners) * 6.283 + (rand() - 0.5) * 0.5;
        pts.push(f.at(cx + Math.cos(a) * w * 0.52, cy + Math.sin(a) * rowH * 0.56, d));
      }
      const fresh = rand();
      const s = 0.7 + rand() * 0.5;
      const col = fresh < 0.25 ? [1.0 * s, 0.9 * s, 0.7 * s] : fresh < 0.8 ? [0.78 * s, 0.7 * s, 0.6 * s] : [0.55 * s, 0.52 * s, 0.5 * s];
      kit.poly('plank', pts, { colour: col, tile: 0.35 });
      // a little of its side, so that the ends stand out from one another
      for (let k = 0; k < corners; k++) {
        const p = pts[k];
        const q = pts[(k + 1) % corners];
        if (q.y - p.y > -0.01 && k % 2 === 0) continue;
        const back = f.n.clone().multiplyScalar(-0.05);
        kit.poly('bark', [q, p, p.clone().add(back), q.clone().add(back)], { colour: [col[0] * 0.5, col[1] * 0.5, col[2] * 0.5], tile: 0.5 });
      }
      x += w + 0.004;
    }
    y += rowH + 0.003;
    tops.push(y);
  }
  // the top of the stack and its two ends: logs lying side by side
  const top = y;
  for (let x = 0.05; x < length; x += 0.11 + rand() * 0.05) {
    const r = 0.04 + rand() * 0.02;
    kit.log('bark', f.at(x, top - r * 0.6, -depth), f.at(x, top - r * 0.6, -0.01 - rand() * 0.05), r, 5, { tile: 0.6, capFinish: 'plank', colour: [0.9, 0.85, 0.8] });
  }
  for (const x of [0.03, length - 0.03]) {
    for (let yy = 0.05; yy < top - 0.08; yy += 0.1) {
      const r = 0.042 + rand() * 0.015;
      kit.log('bark', f.at(x, yy, -depth), f.at(x, yy, -0.02 - rand() * 0.04), r, 5, { tile: 0.6, capFinish: 'plank', colour: [0.9, 0.85, 0.8] });
    }
  }
}

/**
 * Stone steps down from a door. f is the wall's frame with its origin in the middle of the
 * threshold; the steps go out along f.n, each `rise` lower than the one before.
 */
export function steps(kit, f, width, rise, count, { tread = 0.3, finish = 'stone', landing = 0.5 } = {}) {
  const total = count * rise + 0.35;
  kit.solid(() => {
    for (let k = 0; k < count; k++) {
      const d0 = k === 0 ? -0.02 : landing + (k - 1) * tread;
      const d1 = landing + k * tread;
      board(kit, finish, f, -width / 2, -total, width / 2, -k * rise - 0.02, d0, d1, { skip: 'b', tile: 1.3 });
    }
  });
}

void THREE;
