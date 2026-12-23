// The map: where the road runs, where the farm stands, where the woods are.
// Distances in metres. x points east, z points south, so "north" is -z.
import { makeNoise, smoothstep } from './noise.js';

export const WORLD = {
  size: 6144, // side length of the square terrain
  cell: 4, // spacing of the height grid
  seed: 1967,
};

export const ROAD = {
  halfWidth: 3.2, // asphalt, two lanes
  shoulder: 4.4, // outer edge of the level verge
  skirt: 7.5, // where the road's grassy bank ends (it dives under the land before that)
  skirtDrop: 1.25, // how far the bank falls from the verge to its outer edge
  bedDrop: 0.3, // how far the land lies below the verge
  edge: 8.5, // from here on the land eases back to its natural shape
  sampleStep: 2,
};

// Control points of the circuit, driven in this order (clockwise seen from above).
export const ROAD_POINTS = [
  [-750, 560],
  [-750, 260],
  [-750, -40],
  [-750, -340],
  [-705, -640],
  [-500, -880],
  [-180, -950],
  [140, -850],
  [380, -930],
  [640, -860],
  [800, -640],
  [850, -420],
  [770, -300],
  [640, -330],
  [520, -250],
  [420, -60],
  [470, 180],
  [590, 400],
  [520, 650],
  [300, 860],
  [-60, 950],
  [-420, 900],
  [-680, 770],
];

// The farm stands on the west side of the long straight. `x`, `z` is the centre
// of its yard, which reaches from the buildings to the edge of the road.
export const FARM = {
  x: -779,
  z: 187,
  yardHalf: [25.5, 32], // half extents of the yard (x, z)
};

// The start/finish line crosses the straight here, some eighty metres past the farm: far enough for the
// opening picture to show the car free in the landscape (calm hills behind its windows, the farmhouse small
// beyond its tail), and just short of the field tree, which would otherwise stand dark in a sky meant to be open.
export const START_NEAR = [-750, 66];

// Size of the detailed maps (colours, road distance) around the centre of the world.
export const NEAR_EXTENT = 2560;

// Woods: ellipses [x, z, radiusX, radiusZ, rotation].
export const WOODS = [
  [760, -480, 330, 300, 0.3],
  [520, 120, 190, 330, -0.2],
  [-330, -720, 260, 150, 0.35],
  [-1050, -150, 180, 420, 0.1],
  [60, 300, 210, 170, 0.6],
  [-300, 1180, 420, 150, -0.1],
  [1150, 500, 260, 380, 0.2],
];

/**
 * How far a point lies outside the circuit (metres from the polygon of its control points; 0 inside it).
 * The road itself swings up to some twenty metres off that polygon in its bends.
 */
export function makeOutside() {
  const n = ROAD_POINTS.length;
  const seg = ROAD_POINTS.map((a, i) => {
    const b = ROAD_POINTS[(i + 1) % n];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    return [a[0], a[1], dx, dz, 1 / (dx * dx + dz * dz)];
  });
  return (x, z) => {
    let best = Infinity;
    let inside = false;
    for (let i = 0; i < n; i++) {
      const [ax, az, dx, dz, inv] = seg[i];
      const px = x - ax;
      const pz = z - az;
      const t = Math.min(1, Math.max(0, (px * dx + pz * dz) * inv));
      const ex = px - dx * t;
      const ez = pz - dz * t;
      const d = ex * ex + ez * ez;
      if (d < best) best = d;
      // (a ray towards +x crosses this side)
      if (az > z !== az + dz > z && x < ax + (dx * (z - az)) / dz) inside = !inside;
    }
    return inside ? 0 : Math.sqrt(best);
  };
}

// The land outside the circuit begins to roll this far from it: nearer, and inside it, it is the
// valley floor the road was laid out on. (The road's own heights depend on nothing further out.)
const FOOT_FROM = 130;
const FOOT_FULL = 780;

/** Raw shape of the land, before the road is cut into it. */
export function makeTerrainFunction() {
  const { fbm } = makeNoise(WORLD.seed);
  const outside = makeOutside();
  return (x, z) => {
    // broad rolling farmland
    let h = 14 * fbm(x / 950, z / 950, 3) + 3.2 * fbm(x / 240 + 40, z / 240, 3) + 0.3 * fbm(x / 37, z / 37 + 11, 2);
    // the hill the eastern part of the road climbs
    const dx = (x - 790) / 560;
    const dz = (z + 420) / 520;
    h += 46 * Math.exp(-(dx * dx + dz * dz));
    // gentle dip towards a brook in the south-west
    const bx = (x + 250) / 700;
    const bz = (z - 700) / 500;
    h -= 9 * Math.exp(-(bx * bx + bz * bz));
    const r = Math.hypot(x, z);
    // around the valley the farmland rises in broad, rounded hills, field upon field
    const out = r > 1900 ? FOOT_FULL : outside(x, z);
    if (out > FOOT_FROM) {
      const foot = smoothstep(FOOT_FROM, FOOT_FULL, out);
      h += foot * (26 + 150 * Math.max(-0.1, fbm(x / 520 - 11.3, z / 520 + 4.1, 2)));
    }
    // wooded hills all around close the horizon
    const ring = smoothstep(1500, 2950, r);
    h += ring * (150 + 130 * fbm(x / 1300 + 3, z / 1300 - 7, 3)) + ring * ring * 60 * Math.abs(fbm(x / 420, z / 420, 3));
    return h + 520; // metres above sea level, for flavour
  };
}
