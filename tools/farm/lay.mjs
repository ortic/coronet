// Lays the farm out without a browser: node tools/farm/lay.mjs [part]
// Prints what was built (triangles per mesh, colliders, trees); used to try changes quickly
// and by bake-occlusion.mjs, which needs the same geometry.
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const at = (p) => path.join(root, p);

/** The farm's geometry on the real land. `solids`: collect the triangles of everything solid. */
export async function layOut({ only = null, solids = false, flat = false } = {}) {
  const { Kit } = await import(at('src/world/buildkit.js'));
  const { makeFinishes } = await import(at('src/world/buildtex.js'));
  const { layFarm, SITE } = await import(at('src/world/farm.js'));
  const { Heightfield } = await import(at('src/world/heightfield.js'));
  const { Road } = await import(at('src/world/road.js'));
  const { Fields } = await import(at('src/world/fields.js'));
  const { ROAD, ROAD_POINTS, makeTerrainFunction } = await import(at('src/world/layout.js'));
  const ground = flat ? () => 0 : makeTerrainFunction();
  const road = new Road(ROAD_POINTS, ground);
  const heightfield = flat ? { heightAt: () => 0 } : new Heightfield();
  if (!flat) heightfield.build(ground, road);
  // the visible ground, as World.groundAt has it: the land, or the road and its verge where they lie higher
  const q = {};
  const heightAt = (x, z) => {
    let y = heightfield.heightAt(x, z);
    if (!flat && road.nearest(x, z, q) && Math.abs(q.d) < ROAD.skirt) y = Math.max(y, Heightfield.roadTop(road, q));
    return y;
  };
  const world = { heightfield, heightAt, fields: new Fields(), road };
  const kit = new Kit(makeFinishes());
  if (solids) kit.solids = [];
  const made = layFarm(kit, world, { only });
  return { kit, world, SITE, ...made };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const t0 = performance.now();
  const { kit, world, colliders, trees, info } = await layOut({ only: process.argv[2] || null, flat: process.argv.includes('--flat') });
  console.log(`${kit.triangles} triangles, ${colliders.length} colliders, ${trees.length} trees, ${(performance.now() - t0).toFixed(0)} ms`);
  console.log(JSON.stringify(info));
  const { layPosts } = await import(at('src/world/roadside.js'));
  const { Kit } = await import(at('src/world/buildkit.js'));
  const { makeFinishes } = await import(at('src/world/buildtex.js'));
  const k2 = new Kit(makeFinishes());
  console.log(`${layPosts(k2, world)} marker posts, ${k2.triangles} triangles`);
}
