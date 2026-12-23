// A keyboard driver: only full left, full right or straight; throttle and brake on or off.
import { world, road, dim, THREE, Vehicle } from './simtest.mjs';
const car = new Vehicle(world, dim);
const pose = world.startPose();
for (const [label, grip, assists] of [['gentle', 0.3, true], ['brisk', 0.45, true], ['brisk, aids off', 0.42, false]]) {
  car.reset(pose.position, pose.heading); car.assists = assists;
  let off = 0, worst = 0, prog = 0, lastS = null, lap = null, maxV = 0, spins = 0; const q = {};
  let steerKey = 0, hold = 0;
  for (let i = 0; i < 60 * 500 && !lap; i++) {
    const t = i / 60;
    const n = road.nearest(car.position.x, car.position.z, q);
    if (!n) { console.log(label, 'lost the road at', t.toFixed(1)); break; }
    const look = 9 + Math.abs(car.speed) * 0.55;
    const p = road.pointAt(n.s + look, {});
    const tx = p.x + p.tz * -1.6, tz = p.z - p.tx * -1.6;
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(car.quaternion), l = new THREE.Vector3(1, 0, 0).applyQuaternion(car.quaternion);
    const dx = tx - car.position.x, dz = tz - car.position.z;
    const ang = Math.atan2(dx * l.x + dz * l.z, dx * f.x + dz * f.z);
    // a human taps the key: decide every 0.1 s, compare the wanted angle with what the wheels do now
    if (i % 6 === 0) { const want = ang * 1.1; const err = want - car.steer; steerKey = err > 0.012 ? 1 : err < -0.012 ? -1 : 0; }
    let vmax = 50;
    for (let d = 0; d < 260; d += 6) { const r = road.pointAt(n.s + d, {}); const c = Math.abs(road.at(road.curvature, r.i, r.t)); const vc = Math.sqrt(grip * 9.81 / Math.max(c, 1e-4)); vmax = Math.min(vmax, Math.sqrt(vc * vc + 2 * 3.0 * Math.max(d - 10, 0))); }
    const c = { steer: steerKey, throttle: car.speed < vmax - 1 ? 1 : 0, brake: car.speed > vmax + 2 ? 1 : 0 };
    car.update(1 / 60, c);
    maxV = Math.max(maxV, car.speed); if (Math.abs(n.d) > 3.2) off++; worst = Math.max(worst, Math.abs(n.d + 1.6));
    const along = f.x * road.tx[n.i] + f.z * road.tz[n.i]; if (along < 0) spins++;
    if (lastS !== null) { let ds = n.s - lastS; if (ds < -road.length / 2) ds += road.length; if (ds > road.length / 2) ds -= road.length; prog += ds; }
    lastS = n.s; if (prog >= road.length) lap = t;
  }
  console.log(`KEYBOARD ${label}: lap ${lap ? lap.toFixed(1) + ' s' : 'not finished (' + prog.toFixed(0) + ' m)'}, top ${(maxV * 3.6).toFixed(0)} km/h, frames off asphalt ${off}, worst lane error ${worst.toFixed(1)} m, frames facing backwards ${spins}`);
}
// burnout on grass with the aids off: does the car get going?
{
  const grass = { groundAt: (x, z, o) => { o.y = 0; o.kind = 2; return o; } };
  for (const assists of [false, true]) {
    const c = new Vehicle(grass, dim); c.reset(new THREE.Vector3(0, 0, 0), 0); c.assists = assists; let log = '';
    for (let i = 0; i < 60 * 12; i++) { c.update(1 / 60, { throttle: 1 }); if (i % 120 === 119) log += ` ${(i / 60).toFixed(0)}s: ${(c.velocity.length() * 3.6).toFixed(0)}km/h fwd ${(c.speed * 3.6).toFixed(0)} g${c.gear} ${c.rpm.toFixed(0)}rpm yaw ${(Math.atan2(new THREE.Vector3(0, 0, 1).applyQuaternion(c.quaternion).x, new THREE.Vector3(0, 0, 1).applyQuaternion(c.quaternion).z) * 57.3).toFixed(0)}° |`; }
    console.log(`GRASS full throttle, aids ${assists ? 'on' : 'off'}:`, log);
  }
}
