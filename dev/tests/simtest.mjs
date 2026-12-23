// Headless check of the car's behaviour on the real road and terrain:
//   node simtest.mjs [rest|accel|brake|reverse|lap|top|all]
import * as THREE from '../../vendor/three/build/three.module.js';
import { Road } from '../../src/world/road.js';
import { Heightfield } from '../../src/world/heightfield.js';
import { ROAD_POINTS, makeTerrainFunction, START_NEAR } from '../../src/world/layout.js';
import { World } from '../../src/world/world.js';
import { Vehicle, SPEC } from '../../src/sim/vehicle.js';
import { readFileSync } from 'node:fs';

const dim = JSON.parse(readFileSync(new URL('../../assets/coronet.json', import.meta.url), 'utf8')).dim;
const ground = makeTerrainFunction();
const road = new Road(ROAD_POINTS, ground);
const hf = new Heightfield(); hf.build(ground, road);
const world = Object.create(World.prototype);
world.road = road; world.heightfield = hf; world.fieldInfo = new Uint8Array(4); world.fieldInfoSize = 1;
world.surfaceKind = () => 2;
world.startS = road.nearest(...START_NEAR).s;
export { world, road, dim, THREE, Vehicle, SPEC };

const test = process.argv[1].includes("simtest") ? (process.argv[2] || "all") : "none";
const car = new Vehicle(world, dim);
const pose = world.startPose();
const run = (t, c, each) => { const n = Math.round(t * 60); for (let i = 0; i < n; i++) { car.update(1 / 60, typeof c === 'function' ? c(i / 60) : c); each && each(i / 60); } };
const kmh = () => (car.speed * 3.6).toFixed(1);

if (test === 'all' || test === 'rest') {
  car.reset(pose.position, pose.heading);
  run(3, {});
  const y0 = car.renderPosition.y - pose.position.y;
  console.log('REST: body origin above road', y0.toFixed(4), 'wheel s', car.wheels.map((w) => w.s.toFixed(4)).join(' '), 'loads', car.wheels.map((w) => w.load.toFixed(0)).join(' '), 'speed', kmh(), 'selector', car.selector);
}
const flat = { groundAt: (x, z, o) => { o.y = 0; o.kind = 0; return o; } };
const runOn = (c, t, ctl, each) => { const n = Math.round(t * 60); for (let i = 0; i < n; i++) { c.update(1 / 60, typeof ctl === 'function' ? ctl(i / 60) : ctl); each && each(i / 60); } };
if (test === 'all' || test === 'accel') {
  for (const assists of [true, false]) {
    const c = new Vehicle(flat, dim); c.reset(new THREE.Vector3(0, 0, 0), 0); c.assists = assists;
    runOn(c, 1, {});
    let t60 = null, t100 = null, t160 = null, quarter = null; let log = ''; let maxPitch = 0;
    runOn(c, 40, { throttle: 1 }, (t) => {
      const v = c.speed * 3.6;
      if (!t60 && v >= 60) t60 = t; if (!t100 && v >= 100) t100 = t; if (!t160 && v >= 160) t160 = t;
      if (!quarter && c.position.z >= 402.3) quarter = [t, v];
      maxPitch = Math.max(maxPitch, Math.asin(new THREE.Vector3(0, 0, 1).applyQuaternion(c.quaternion).y) * 57.3);
      if ([0.5, 1, 2, 3, 5, 8, 12, 20, 30, 39.9].some((x) => Math.abs(t - x) < 0.009)) log += ` t${t.toFixed(1)}: ${v.toFixed(0)}km/h g${c.gear} ${c.rpm.toFixed(0)}rpm slip${c.wheels[2].slipRatio.toFixed(2)} x${c.position.x.toFixed(1)} |`;
    });
    console.log(`ACCEL assists=${assists}: 0-60 ${t60?.toFixed(2)} 0-100 ${t100?.toFixed(2)} 0-160 ${t160?.toFixed(2)} quarter ${quarter?.[0].toFixed(2)}s @ ${quarter?.[1].toFixed(0)} km/h, squat ${maxPitch.toFixed(1)} deg`);
    console.log('  ', log);
  }
}
if (test === 'all' || test === 'brake') {
  for (const assists of [true, false]) {
    const c = new Vehicle(flat, dim); c.reset(new THREE.Vector3(0, 0, 0), 0); c.assists = true;
    runOn(c, 9.5, { throttle: 1 }); c.assists = assists;
    const v0 = c.speed; const p0 = c.position.clone(); let t = 0; let dive = 0;
    runOn(c, 8, { brake: 1 }, (tt) => { if (c.speed > 0.3) t = tt; dive = Math.min(dive, Math.asin(new THREE.Vector3(0, 0, 1).applyQuaternion(c.quaternion).y) * 57.3); });
    console.log(`BRAKE assists=${assists}: from ${(v0 * 3.6).toFixed(0)} km/h in ${c.position.distanceTo(p0).toFixed(1)} m, ${t.toFixed(2)} s, avg ${(v0 / t / 9.81).toFixed(2)} g, dive ${dive.toFixed(1)} deg; after: ${(c.speed * 3.6).toFixed(1)} km/h selector ${c.selector} x ${c.position.x.toFixed(2)}`);
  }
  // letting it roll: lift off at 100 km/h and coast
  const c = new Vehicle(flat, dim); c.reset(new THREE.Vector3(0, 0, 0), 0);
  runOn(c, 30, (t) => ({ throttle: c.speed < 27.8 ? 1 : 0 }));
  const v1 = c.speed; runOn(c, 10, {});
  console.log(`COAST: from ${(v1 * 3.6).toFixed(0)} to ${(c.speed * 3.6).toFixed(0)} km/h in 10 s, gear ${c.gear}, rpm ${c.rpm.toFixed(0)}; idle creep test:`);
  const d = new Vehicle(flat, dim); d.reset(new THREE.Vector3(0, 0, 0), 0); runOn(d, 0.5, { throttle: 0.3 }); runOn(d, 12, {});
  console.log(`   creep settles at ${(d.speed * 3.6).toFixed(1)} km/h, rpm ${d.rpm.toFixed(0)}`);
}
if (test === 'all' || test === 'reverse') {
  car.reset(pose.position, pose.heading);
  run(1, {});
  run(4, { brake: 1 });
  console.log('REVERSE: after 4 s of the brake key from rest:', kmh(), 'km/h selector', car.selector);
  run(3, { throttle: 1 });
  console.log('   then 3 s throttle:', kmh(), 'km/h selector', car.selector);
}
if (test === 'all' || test === 'lap') {
  // a simple driver: aims at a point ahead on the right lane, slows for bends
  for (const grip of [0.5, 0.68]) {
    car.reset(pose.position, pose.heading); car.assists = true;
    let maxV = 0, off = 0, t = 0, lapStart = null, lapTime = null, prog = 0, lastS = null; const q = {};
    const trace = []; let worst = 0;
    for (let i = 0; i < 60 * 420 && !lapTime; i++) {
      t = i / 60;
      const n = road.nearest(car.position.x, car.position.z, q);
      if (!n) { console.log('LAP: lost the road at', t.toFixed(1), car.position.x.toFixed(0), car.position.z.toFixed(0)); break; }
      const look = 7 + Math.abs(car.speed) * 0.5;
      const p = road.pointAt(n.s + look, {});
      const tx = p.x + p.tz * -1.6, tz = p.z - p.tx * -1.6;
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(car.quaternion); const left = new THREE.Vector3(1, 0, 0).applyQuaternion(car.quaternion);
      const dx = tx - car.position.x, dz = tz - car.position.z;
      const ang = Math.atan2(dx * left.x + dz * left.z, dx * fwd.x + dz * fwd.z);
      let vmax = 58;
      for (let d = 0; d < 260; d += 6) { const r = road.pointAt(n.s + d, {}); const c = Math.abs(road.at(road.curvature, r.i, r.t)); const vc = Math.sqrt(grip * 9.81 / Math.max(c, 1e-4)); vmax = Math.min(vmax, Math.sqrt(vc * vc + 2 * 3.6 * Math.max(d - 8, 0))); }
      const c = { steer: Math.max(-1, Math.min(1, ang * 2.4)), throttle: car.speed < vmax - 0.5 ? Math.min(1, (vmax - car.speed) * 0.4) : 0, brake: car.speed > vmax + 1 ? Math.min(1, (car.speed - vmax) * 0.3) : 0, analog: true };
      car.update(1 / 60, c);
      maxV = Math.max(maxV, car.speed); if (Math.abs(n.d) > 3.2) off++; worst = Math.max(worst, Math.abs(n.d + 1.6));
      if (lastS !== null) { let ds = n.s - lastS; if (ds < -road.length / 2) ds += road.length; if (ds > road.length / 2) ds -= road.length; prog += ds; }
      lastS = n.s;
      if (prog >= road.length && !lapTime) lapTime = t;
      if (i % 900 === 0) trace.push(`${t.toFixed(0)}s s=${n.s.toFixed(0)} ${kmh()}km/h d=${n.d.toFixed(1)}`);
    }
    console.log(`LAP (driver cornering at ${grip} g): ${lapTime ? lapTime.toFixed(1) + ' s' : 'not finished'}, max ${(maxV * 3.6).toFixed(0)} km/h, frames off the asphalt ${off}, worst deviation from the lane ${worst.toFixed(1)} m`);
    console.log('   ', trace.join(' | '));
  }
}
if (test === 'all' || test === 'top') {
  car.reset(pose.position, pose.heading);
  // flat out on an endless flat plane
  const flat = { groundAt: (x, z, o) => { o.y = 0; o.kind = 0; return o; } };
  const c2 = new Vehicle(flat, dim); c2.reset(new THREE.Vector3(0, 0, 0), 0);
  for (let i = 0; i < 60 * 90; i++) c2.update(1 / 60, { throttle: 1 });
  console.log('TOP SPEED on the flat:', (c2.speed * 3.6).toFixed(1), 'km/h at', c2.rpm.toFixed(0), 'rpm gear', c2.gear);
  // steady-state cornering: skidpad
  const c3 = new Vehicle(flat, dim); c3.reset(new THREE.Vector3(0, 0, 0), 0);
  let maxLat = 0;
  for (let i = 0; i < 60 * 40; i++) { const t = i / 60; c3.update(1 / 60, { throttle: c3.speed < 12 + t * 0.6 ? 0.6 : 0.1, steer: 0.5, analog: true }); if (t > 5) maxLat = Math.max(maxLat, Math.abs(c3.gForce.x)); }
  console.log('SKIDPAD: peak lateral', maxLat.toFixed(2), 'g; roll angle', (Math.asin(new THREE.Vector3(1, 0, 0).applyQuaternion(c3.quaternion).y) * 57.3).toFixed(1), 'deg at', (c3.speed * 3.6).toFixed(0), 'km/h');
}
