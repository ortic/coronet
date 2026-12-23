// Drives the car into a wall, a fence end-on, a tree and a bale; checks it is stopped and stays sane.
import { dim, THREE, Vehicle } from './simtest.mjs';
import { Collisions } from '../../src/game/collide.js';
const flat = { groundAt: (x, z, o) => { o.y = 0; o.kind = 0; return o; }, colliders: [], forest: { trunksNear() {} } };
const cases = [
  ['wall square on at 60 km/h', [{ type: 'box', x: 0, z: 60, hx: 8, hz: 3, rot: 0, h: 8 }], 0, 0, 0.55],
  ['wall at a slant, 90 km/h', [{ type: 'box', x: 0, z: 80, hx: 20, hz: 3, rot: 0.6, h: 8 }], 0, 0, 1],
  ['tree trunk off-centre, 80 km/h', [{ type: 'circle', x: 0.6, z: 70, r: 0.35, h: 5 }], 0, 0, 0.8],
  ['fence across the road (thin box), 120 km/h', [{ type: 'box', x: 0, z: 150, hx: 6, hz: 0.08, rot: 0.2, h: 1.1 }], 0, 0, 1],
  ['bale, glancing, 50 km/h', [{ type: 'circle', x: 1.5, z: 40, r: 0.8, h: 1.3 }], 0, 0, 0.5],
];
for (const [label, list, x, z, throttleTime] of cases) {
  flat.colliders = list;
  const col = new Collisions(flat); flat.collide = (v) => col.collide(v);
  const c = new Vehicle(flat, dim); c.reset(new THREE.Vector3(x, 0, z), 0);
  let vHit = 0, maxImpact = 0, through = false, nan = false, maxY = 0, minUp = 1;
  for (let i = 0; i < 60 * 14; i++) {
    const t = i / 60;
    col.gather(c.position.x, c.position.z);
    const before = c.speed;
    c.update(1 / 60, { throttle: t < 14 * throttleTime && col.hits === 0 ? 1 : 0, brake: col.hits > 0 ? 0.3 : 0 });
    if (col.hits > 0 && !vHit) vHit = before;
    maxImpact = Math.max(maxImpact, c.impact);
    if (!Number.isFinite(c.position.x + c.position.y + c.position.z + c.velocity.x)) nan = true;
    maxY = Math.max(maxY, c.position.y);
    minUp = Math.min(minUp, new THREE.Vector3(0, 1, 0).applyQuaternion(c.quaternion).y);
    for (const o of list) { // is the car's centre inside the obstacle?
      const dx = c.position.x - o.x, dz = c.position.z - o.z;
      if (o.type === 'circle' ? Math.hypot(dx, dz) < o.r * 0.5 : (() => { const cs = Math.cos(o.rot), sn = Math.sin(o.rot); const qx = dx * cs - dz * sn, qz = dx * sn + dz * cs; return Math.abs(qx) < o.hx && Math.abs(qz) < o.hz - 0.5; })()) through = true;
    }
  }
  const past = list[0].type === 'box' && list[0].hz < 1 ? c.position.z > list[0].z + 3 : false;
  console.log(`${label}: hit at ${(vHit * 3.6).toFixed(0)} km/h, contacts ${col.hits}, impact ${maxImpact.toFixed(2)}, ends at (${c.position.x.toFixed(1)}, ${c.position.z.toFixed(1)}) speed ${(c.speed * 3.6).toFixed(1)} km/h, max height ${maxY.toFixed(2)}, min upright ${minUp.toFixed(2)}${through ? ' INSIDE OBSTACLE' : ''}${past ? ' WENT THROUGH' : ''}${nan ? ' NaN!' : ''}`);
}
