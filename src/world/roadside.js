// The marker posts along the road: white, a black band near the top with a
// reflector in it, one every fifty metres on both sides and closer in the bends.
// (Everything else along the road - fences, poles, signs - is in props-road.js
// and is built with the farm.)
import { Kit, V } from './buildkit.js';
import { loadFarmMaterials } from './buildtex.js';
import { rng } from './noise.js';

/** Lay the posts out as geometry (no browser needed). */
export function layPosts(kit, world) {
  const road = world.road;
  const rand = rng(404);
  const p = {};
  const q = {};
  let count = 0;
  for (let s = 25; s < road.length - 10; s += 25) {
    road.pointAt(s, p);
    // on the straights every other one is left out
    road.pointAt(Math.min(s + 40, road.length - 1), q);
    const bend = Math.abs(p.tx * q.tz - p.tz * q.tx);
    if (bend < 0.12 && (s - 25) % 50 !== 0) continue;
    for (const side of [-1, 1]) {
      const x = p.x + p.tz * side * 3.95;
      const z = p.z - p.tx * side * 3.95;
      if (world.fields.yard(x, z) < 3) continue; // the farmyard opens onto the road here
      const y = world.heightAt(x, z) - 0.02;
      kit.tilted(x, y, z, (rand() - 0.5) * 0.07, Math.atan2(p.tx, p.tz) + (rand() - 0.5) * 0.08, (rand() - 0.5) * 0.09, () => {
        const tone = 1.5 + rand() * 0.25;
        kit.box('paint', -0.06, -0.3, -0.04, 0.06, 0.74, 0.04, { skip: '-y+y', colour: [tone, tone, tone * 0.98] });
        kit.box('rubber', -0.06, 0.74, -0.04, 0.06, 0.92, 0.04, { skip: '-y+y' });
        kit.box('paint', -0.06, 0.92, -0.04, 0.06, 1.0, 0.04, { skip: '-y', colour: [tone, tone, tone * 0.98] });
        // the reflectors look both ways along the road
        for (const f of [-1, 1]) {
          const pts = [V(-0.028, 0.78, f * 0.0415), V(0.028, 0.78, f * 0.0415), V(0.028, 0.88, f * 0.0415), V(-0.028, 0.88, f * 0.0415)];
          kit.poly('alu', f > 0 ? pts : pts.reverse(), { colour: side * f > 0 ? [1.9, 1.9, 1.9] : [1.9, 1.5, 0.9], rough: 0.25 });
        }
      });
      count++;
    }
  }
  return count;
}

/** @returns an Object3D with all the posts */
export async function buildPosts(world) {
  const { finishes, materials } = await loadFarmMaterials();
  const kit = new Kit(finishes);
  kit.groundAt = (x, z) => world.heightAt(x, z);
  const count = layPosts(kit, world);
  const group = kit.build(materials);
  group.name = 'posts';
  group.userData.count = count;
  return group;
}
