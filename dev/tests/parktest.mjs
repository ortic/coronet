import { world, dim, THREE, Vehicle } from './simtest.mjs';
const c = new Vehicle(world, dim);
const pose = world.roadPose(world.startS, -1.6);
c.reset(pose.position, pose.heading);
c.selector = 'P';
const idle = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };
for (const dt of [1 / 60, 0.1]) {
  c.reset(pose.position, pose.heading); c.selector = 'P';
  for (let i = 0; i < 80; i++) {
    c.update(dt, idle);
    if (i % 10 === 9) console.log(`dt ${dt.toFixed(3)} t=${((i + 1) * dt).toFixed(1)} speed ${(c.speed * 3.6).toFixed(2)} km/h sel ${c.selector} held ${c.held} skid ${c.wheels.map((w) => w.skid.toFixed(2)).join(',')} omega ${c.wheels.map((w) => w.omega.toFixed(2)).join(',')} vx ${c.wheels.map((w) => (w.vx || 0).toFixed(2)).join(',')} y ${c.position.y.toFixed(3)}`);
  }
}
