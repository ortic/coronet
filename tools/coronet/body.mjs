// The body shell: the lofted surface of shape.mjs cut open for wheels and windows,
// the rims at both ends, the glass, the inside of the roof and the wheel houses.
import { trimmedGrid, bucketSoup, Soup, gridSoup, creasedGridSoup, borderEdges, add, sub, mul, madd, dot, cross, unit, len, lerp3, dist, perp, roll, conic } from '../lib/surf.mjs';
import * as S from './shape.mjs';

const { SEG, DIM } = S;
const segOf = (t) => Math.min(Math.floor(t), 10);

/** Which openings apply where on the loft; negative = the surface stays. */
function keep(p, t) {
  const seg = segOf(t);
  if (seg <= SEG.SIDE) return -S.archOpening(p);
  if (seg >= SEG.FOOT && seg <= SEG.WALL) return -S.sideOpening(p[2], p[1]);
  if (seg >= SEG.RAIL) return -S.topOpening(p);
  return -1;
}

/** How far a point of the body side lies under the shoulder edge (for the painted stripes). */
function stripeAt(r) {
  const seg = segOf(r.t);
  if (seg > SEG.PEAK) return 0.2;
  const z = r.p[2];
  return -Math.hypot(r.p[0] - S.peakX(z), r.p[1] - S.shoulderY(z));
}

/**
 * The left half of the outer skin.
 * @returns {{paint: Soup, floor: Soup, grid: object}}
 */
export function buildSkin(scale = 1) {
  const A = S.rowParams(scale);
  const B = S.stationParams(scale);
  const grid = trimmedGrid({
    A,
    B,
    pos: S.bodyPos,
    full: (t, s) => ({ p: S.bodyPos(t, s), n: S.bodyNormal(t, s), t, s }),
    keep,
    group: (i) => (A[i] < 1 ? 'floor' : 'paint'),
  });
  const paint = bucketSoup(grid.verts, grid.buckets.paint, ['ao', 'stripe'], (r) => ({ ao: 1, stripe: stripeAt(r) }));
  const floor = bucketSoup(grid.verts, grid.buckets.floor, ['ao'], () => ({ ao: 1 }));
  return { paint, floor, A, B };
}

// ---- the two ends -----------------------------------------------------------------
// The loft stops at a rim: up the tip of the fender and along the leading edge of
// the hood (or the same at the tail). From there the metal rolls over into a flat
// face a few centimetres wide, behind which the grille (or the tail panel) sits
// back in a cavity.

export const END = {
  front: { blade: 0.022, lip: 0.02, lipBow: 0.008, panY: 0.586, depth: 0.085, backLean: 0.05 },
  rear: { blade: 0.026, lip: 0.036, lipBow: 0.006, panY: 0.672, depth: 0.04, backLean: -0.03 },
};

/**
 * @returns {{paint: Soup, dark: Soup, mouth: number[][], back: (y:number)=>number, panY: number}}
 *   mouth: the edge of the cavity from the pan up the side and along the top to the
 *   centre line (left half), back(y): z of the cavity's floor.
 */
export function buildEnd(front, A) {
  const e = front ? S.FRONT : S.REAR;
  const spec = front ? END.front : END.rear;
  const dir = front ? 1 : -1;
  const sEnd = e.to;
  const rim = [];
  let last = null;
  for (const t of A) {
    const p = S.bodyPos(t, sEnd);
    if (last && dist(p, last) < 1e-7) continue; // rows that coincide where there is no wall
    last = p;
    const a = S.bodyPos(t, sEnd - dir * 1e-3);
    rim.push({ t, p, n: S.bodyNormal(t, sEnd), f: unit(sub(p, a)), seg: segOf(t) });
  }
  const refY = S.shoulderY(sEnd);
  const refX = S.peakX(sEnd);
  const lean = unit([0, -1, -dir * e.lean]); // down the face
  // height of the top edge of the cavity
  const lipY = (x) => refY + (front ? 0.002 : 0.0) - e.rollTop - spec.lip + spec.lipBow * (1 - (x / refX) ** 2);
  const yTop = lipY(refX);
  // the corner of the cavity's mouth
  let cornerRow = rim.find((r) => r.seg >= SEG.SIDE && r.p[1] >= yTop);
  const rollOf = (r) => e.rollSide + (e.rollTop - e.rollSide) * (r.p[0] < refX - 0.004 && r.p[1] > refY - 0.03 ? Math.min(1, (refX - 0.004 - r.p[0]) / 0.066) ** 2 * (3 - 2 * Math.min(1, (refX - 0.004 - r.p[0]) / 0.066)) : 0);
  const inward = (r) => perp([-1, 0, 0], r.f);
  const down = (r) => perp(lean, r.f);
  const M = madd(madd(cornerRow.p, cornerRow.f, e.rollSide), inward(cornerRow), spec.blade);
  M[1] = yTop;

  const NR = 5;
  const profiles = [];
  const mouth = [];
  const firstNormals = [];
  let k0 = -1;
  rim.forEach((r, k) => {
    if (r.seg < SEG.SIDE || r.p[1] < spec.panY) return;
    if (k0 < 0) k0 = k;
    let target;
    let rr = rollOf(r);
    if (r.seg === SEG.SIDE && r.p[1] < yTop) target = madd(madd(r.p, r.f, rr), inward(r), spec.blade);
    else if (r.p[0] > M[0]) target = M;
    else {
      const d = down(r);
      const start = madd(r.p, r.f, rr);
      target = madd(start, d, (start[1] - lipY(r.p[0])) / -d[1]);
    }
    // roll over the edge, then straight across the face
    let corner = madd(r.p, r.f, rr);
    let w = unit(sub(target, corner));
    for (let i = 0; i < 2; i++) {
      const half = Math.acos(Math.max(-1, Math.min(1, dot(r.f, w)))) / 2;
      corner = madd(r.p, r.f, rr * Math.tan(half));
      w = unit(sub(target, corner));
    }
    const pts = roll(r.p, r.f, w, rr, NR);
    pts.push(target);
    profiles.push(pts);
    firstNormals.push(r.n);
    if (!(mouth.length && dist(mouth[mouth.length - 1], target) < 1e-6)) mouth.push(target);
  });
  // rows[i][j]: i along the profile, j along the rim
  const rows = [];
  for (let i = 0; i <= NR + 1; i++) rows.push(profiles.map((p) => p[i]));
  // which way round? the first row must agree with the body
  const test = gridSoup(rows.slice(0, 2));
  const mid = Math.floor(profiles.length / 3);
  const flip = dot([test.nrm[mid * 3], test.nrm[mid * 3 + 1], test.nrm[mid * 3 + 2]], firstNormals[mid]) < 0;
  const paint = gridSoup(rows, { flip, first: firstNormals, names: ['ao', 'stripe'], attrs: () => ({ ao: 1, stripe: 0.2 }) });

  // below the cavity: a plain wall across the car, mostly hidden by the bumper
  const low = rim.slice(0, k0 + 1);
  const centre = [0, low[low.length - 1].p[1], low[low.length - 1].p[2]];
  const wall = new Soup(['ao', 'stripe']);
  const nw = [0, 0, dir];
  // (its upper edge shows as the painted strip between grille and bumper)
  const c = wall.vert(centre, nw, { ao: 0.95, stripe: 0.2 });
  const ids = low.map((r) => wall.vert(r.p, nw, { ao: front ? 0.4 + 0.55 * Math.min(1, Math.max(0, (r.p[1] - 0.45) / 0.1)) : 0.5 + 0.45 * Math.min(1, Math.max(0, (r.p[1] - 0.56) / 0.09)), stripe: 0.2 }));
  for (let k = 0; k + 1 < ids.length; k++) {
    if (front) wall.tri(c, ids[k], ids[k + 1]);
    else wall.tri(c, ids[k + 1], ids[k]);
  }
  paint.append(wall);

  // the cavity: its sides and ceiling run back from the mouth, the pan closes it below
  const back = (y) => sEnd - dir * spec.depth + dir * spec.backLean * (y - spec.panY) - dir * (front ? 0.0 : 0);
  const panY = mouth[0][1];
  const loop = [[0, panY, mouth[0][2]], ...mouth];
  const lastM = mouth[mouth.length - 1];
  if (lastM[0] > 1e-6) loop.push([0, lastM[1], lastM[2]]);
  const inner = loop.map((p) => [p[0], p[1], back(p[1]) - dir * 0.012]);
  const cav = gridSoup([loop, inner], { names: ['ao'], attrs: (i) => ({ ao: i ? 0.25 : 0.6 }) });
  // facing into the cavity: away from the mouth's outside
  const probe = Math.floor(loop.length / 2);
  const outwardGuess = [cav.nrm[probe * 3], cav.nrm[probe * 3 + 1], cav.nrm[probe * 3 + 2]];
  const towardCentre = sub([0, (panY + yTop) / 2, loop[probe][2]], loop[probe]);
  if (dot(outwardGuess, towardCentre) < 0) cav.flip();
  // and its floor, cut to the outline of the walls: a plain rectangle would stick its upper
  // corner out through the fender, which leans in under the shoulder
  {
    const n = [0, 0, dir];
    const yc = (panY + yTop) / 2;
    const hub = cav.vert([0, yc, back(yc) - dir * 0.012], n, { ao: 0.25 });
    const ids = inner.map((p) => cav.vert(p, n, { ao: 0.25 }));
    for (let k = 0; k + 1 < ids.length; k++) {
      if (front) cav.tri(hub, ids[k], ids[k + 1]);
      else cav.tri(hub, ids[k + 1], ids[k]);
    }
  }
  return { paint, dark: cav, mouth, back, panY, yTop, corner: M, lipY };
}

// ---- the roof from inside, and the thickness of the window frames ---------------------

export const liningThickness = (z) => Math.max(0.012, Math.min(0.03, 0.6 * (0.022 + 0.058 * sstepLin(0.62, 0.3, z) - 0.045 * sstepLin(-0.95, -1.3, z))));
function sstepLin(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * The glasshouse as a shell with thickness: its inner face (headlining, pillars)
 * and the walls of the window openings that join it to the outer skin.
 */
export function buildLining(A, B) {
  const rows = A.filter((t) => t >= SEG.WALL);
  const stations = B.filter((s) => s > -1.9 && s < 1.0);
  const base = (p, t) => (segOf(t) <= SEG.WALL ? S.beltY(p[2]) + 0.004 - p[1] : S.tubTop(p[0], p[2]) + 0.012 - p[1]);
  const grid = trimmedGrid({
    A: rows,
    B: stations,
    pos: S.bodyPos,
    full: (t, s) => ({ p: S.bodyPos(t, s), n: S.bodyNormal(t, s), t, s }),
    keep: (p, t) => Math.max(keep(p, t), base(p, t)),
  });
  const idx = grid.buckets.all;
  const inner = (r) => madd(r.p, r.n, -liningThickness(r.p[2]));
  const lining = new Soup(['ao']);
  const map = new Map();
  const at = (i) => {
    let k = map.get(i);
    if (k === undefined) {
      const r = grid.verts[i];
      k = lining.vert(inner(r), mul(r.n, -1), { ao: 1 });
      map.set(i, k);
    }
    return k;
  };
  for (let t = 0; t < idx.length; t += 3) lining.tri(at(idx[t]), at(idx[t + 2]), at(idx[t + 1]));

  // walls of the openings
  const walls = new Soup(['ao']);
  const edges = borderEdges(idx).filter(([a, b]) => {
    const ra = grid.verts[a];
    const rb = grid.verts[b];
    const m = lerp3(ra.p, rb.p, 0.5);
    return Math.abs(keep(m, (ra.t + rb.t) / 2)) < 3e-3;
  });
  const wn = new Map();
  for (const [a, b] of edges) {
    const ra = grid.verts[a];
    const rb = grid.verts[b];
    const n = unit(cross(sub(rb.p, ra.p), lerp3(ra.n, rb.n, 0.5)));
    for (const v of [a, b]) {
      const acc = wn.get(v) || [0, 0, 0];
      wn.set(v, add(acc, n));
    }
  }
  const outerId = new Map();
  const innerId = new Map();
  const wv = (v, inside) => {
    const m = inside ? innerId : outerId;
    let k = m.get(v);
    if (k === undefined) {
      const r = grid.verts[v];
      k = walls.vert(inside ? inner(r) : r.p, unit(wn.get(v)), { ao: inside ? 0.55 : 0.9 });
      m.set(v, k);
    }
    return k;
  };
  for (const [a, b] of edges) walls.quad(wv(a, false), wv(a, true), wv(b, true), wv(b, false));
  return { lining, walls };
}

// ---- glass ----------------------------------------------------------------------------

function heightField(f, x, z, e = 1e-4) {
  // unit normal of y = f(x, z), pointing up
  const dx = (f(x + e, z) - f(x - e, z)) / (2 * e);
  const dz = (f(x, z + e) - f(x, z - e)) / (2 * e);
  return unit([-dx, 1, -dz]);
}

export function wallNormal(y, z, e = 1e-4) {
  const dy = (S.wallX(y + e, z) - S.wallX(y - e, z)) / (2 * e);
  const dz = (S.wallX(y, z + e) - S.wallX(y, z - e)) / (2 * e);
  return unit([1, -dy, -dz]);
}

function lin(a, b, n) {
  const out = [];
  for (let i = 0; i <= n; i++) out.push(a + ((b - a) * i) / n);
  return out;
}

/** Side glass of the left side, windshield and rear window (left halves). */
export function buildGlass() {
  const inset = DIM.glassInset;
  const margin = 0.012;
  const glass = new Soup();
  // side window: one pane for door and quarter glass
  {
    const grid = trimmedGrid({
      A: lin(0.9, 1.34, 22),
      B: lin(-1.3, 0.88, 72),
      pos: (y, z) => [S.wallX(y, z), y, z],
      full: (y, z) => {
        const n = wallNormal(y, z);
        return { p: madd([S.wallX(y, z), y, z], n, -inset), n };
      },
      keep: (p) => S.sideOpening(p[2], p[1]) - margin,
    });
    // rows are y, stations z: dP/dy x dP/dz points to +x, outwards
    glass.append(bucketSoup(grid.verts, grid.buckets.all));
  }
  const pane = (f, z0, z1, nz) => {
    const grid = trimmedGrid({
      A: lin(0, 0.84, 30),
      B: lin(z0, z1, nz),
      pos: (x, z) => [x, f(x, z), z],
      full: (x, z) => {
        const n = heightField(f, x, z);
        return { p: madd([x, f(x, z), z], n, -inset), n };
      },
      keep: (p) => S.topOpening(p) - margin,
    });
    // dP/dx x dP/dz points down: turn it over
    glass.append(bucketSoup(grid.verts, grid.buckets.all, [], null, { flip: true }).flip());
  };
  pane(S.windshieldY, 0.45, 1.0, 30);
  pane(S.backlightY, -1.82, -1.1, 30);
  return glass;
}

// ---- wheel houses -----------------------------------------------------------------------

/** The dark tub behind one wheel opening of the left side. */
export function buildWell(arch) {
  const R = arch.r;
  const N = 56;
  const inner = arch.inner ?? DIM.wellInner;
  // from where the opening meets the sill at the back, over the top, to the front
  const angle = (k) => (-22 + (224 * k) / N) * (Math.PI / 180);
  const profiles = [];
  for (let k = 0; k <= N; k++) {
    const a = angle(k);
    const cy = Math.sin(a);
    const cz = Math.cos(a);
    // never below the floor of the body
    const at = (r, x) => {
      const z = arch.z + r * cz;
      return [x, Math.max(arch.y + r * cy, S.bottomY(z) + 0.004), z];
    };
    // the edge of the opening may lie lower than the house behind it (the rear one does)
    const E = S.archRadius(arch, a);
    const ys = Math.max(arch.y + E * cy, S.bottomY(arch.z + E * cz) + 0.03);
    const xs = S.sideX(ys, arch.z + E * cz);
    const lift = 0.055 * Math.max(0, cy) ** 0.7 + 0.004;
    const house = Math.max(E, R) + lift;
    profiles.push([
      at(E + 0.003, xs + 0.0008),
      at(E - 0.004, xs - 0.003),
      at(E - 0.004, xs - 0.028),
      at(house, xs - 0.03),
      at(house, inner),
      at(R * 0.5, inner),
      at(0.001, inner),
    ]);
  }
  const rows = [];
  for (let i = 0; i < 7; i++) rows.push(profiles.map((p) => p[i]));
  const shade = [0.8, 0.6, 0.45, 0.3, 0.22, 0.3, 0.4];
  const soup = creasedGridSoup(rows, [1, 2, 3, 4], { names: ['ao'], attrs: (i) => ({ ao: shade[i] }) });
  // seen from the wheel: the liner must face the axle
  let liner = null;
  // find a vertex of the liner strip (row 3..4) to test orientation
  for (let v = 0; v < soup.count; v++) {
    const y = soup.pos[v * 3 + 1];
    const x = soup.pos[v * 3];
    if (Math.abs(x - 0.7) < 0.1 && y > arch.y + R) {
      liner = v;
      break;
    }
  }
  if (liner !== null && soup.nrm[liner * 3 + 1] > 0) soup.flip();
  return soup;
}
