// The car as a machine: a rigid body on four sprung wheels, tires that grip
// and slide, and the drive train of a 1967 Coronet R/T: the 440 Magnum V8,
// a TorqueFlite three-speed automatic with its torque converter, and a
// limited-slip rear axle. Units are SI throughout.
//
// Car axes: x to the car's left, y up, z forward. The body frame used here has
// its origin at the centre of gravity.
import { THREE } from '../three.js';
import { makeNoise } from '../world/noise.js';

const G = 9.81;
const DT = 1 / 400;

export const SPEC = {
  mass: 1720,
  // centre of gravity in the model's frame (origin on the road between the axles)
  cg: new THREE.Vector3(0, 0.56, 0.178),
  inertia: new THREE.Vector3(3700, 3950, 760), // about x (pitch), y (yaw), z (roll)
  // per corner: front, rear
  spring: [22800, 21200], // N/m at the wheel
  damperBump: [1500, 1250], // N s/m
  damperRebound: [2700, 2300],
  antiRoll: [15000, 4500], // N/m of difference between the two sides
  bump: 0.105, // travel up from the design position
  droop: 0.125, // travel down
  wheelInertia: 1.25,
  brakeTorque: [1650, 900], // per wheel at full pedal
  handbrakeTorque: 1500,
  steerLock: (36 * Math.PI) / 180,
  steerRatio: 15.7,
  dragArea: 1.16, // Cd x A, m2
  liftFront: 0.3,
  finalDrive: 3.23,
  gears: [2.45, 1.45, 1.0],
  reverse: -2.2,
  driveEfficiency: 0.9,
  engineInertia: 0.3,
  turbineInertia: 0.06,
  idle: 680,
  // net torque with the throttle wide open, [rpm, N m]
  torque: [
    [0, 200], [500, 360], [1000, 440], [1500, 492], [2000, 526], [2500, 546], [3000, 553], [3500, 545],
    [4000, 520], [4600, 472], [5000, 405], [5300, 335], [5600, 235], [5900, 110], [6200, 0],
  ],
  converter: 0.00998, // N m per (rad/s)^2 at stall
  stallRatio: 2.0,
};

// How each surface treats a tire: grip, slip at which it peaks, rolling drag, bumpiness (m).
const SURFACES = [
  { name: 'asphalt', mu: 0.92, kPeak: 0.11, aPeak: 0.15, roll: 0.013, rough: 0.0, loose: 0 },
  { name: 'verge', mu: 0.6, kPeak: 0.2, aPeak: 0.22, roll: 0.06, rough: 0.012, loose: 0.6 },
  { name: 'grass', mu: 0.55, kPeak: 0.22, aPeak: 0.24, roll: 0.075, rough: 0.02, loose: 0.5 },
  { name: 'stubble', mu: 0.56, kPeak: 0.22, aPeak: 0.24, roll: 0.07, rough: 0.024, loose: 0.8 },
  { name: 'soil', mu: 0.5, kPeak: 0.3, aPeak: 0.28, roll: 0.16, rough: 0.04, loose: 1 },
  { name: 'gravel', mu: 0.62, kPeak: 0.24, aPeak: 0.22, roll: 0.035, rough: 0.008, loose: 1 },
  { name: 'forest', mu: 0.5, kPeak: 0.25, aPeak: 0.25, roll: 0.1, rough: 0.035, loose: 0.7 },
];

const TIRE_B = 1.88;
const TIRE_C = 1.45;

function torqueAt(rpm) {
  const t = SPEC.torque;
  if (rpm <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++) {
    if (rpm <= t[i][0]) {
      const k = (rpm - t[i - 1][0]) / (t[i][0] - t[i - 1][0]);
      return t[i - 1][1] + (t[i][1] - t[i - 1][1]) * k;
    }
  }
  return 0;
}

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _g = {};

class Wheel {
  constructor(x, y, z, front) {
    this.rest = new THREE.Vector3(x, y, z); // wheel centre at the design ride height, body frame
    this.front = front;
    this.axle = front ? 0 : 1;
    this.s = 0; // how far the wheel hangs below its design position (m)
    this.omega = 0; // spin, rad/s
    this.angle = 0; // accumulated spin, for drawing
    this.steer = 0;
    this.load = 0;
    this.onGround = false;
    this.surface = 0;
    this.slipRatio = 0;
    this.slipAngle = 0;
    this.skid = 0; // 0..1+, how hard the tire is sliding
    this.contact = new THREE.Vector3();
    this.normal = new THREE.Vector3(0, 1, 0);
    this.fx = 0;
    this.fy = 0;
    this.vx = 0;
    this.spring = 0;
    this.brakeScale = 1;
  }
}

export class Vehicle {
  /**
   * @param world  something with groundAt(x, z, out) -> { y, kind } and optionally collide(vehicle)
   * @param dim    dimensions from the car model (axle positions, track, tire radius)
   */
  constructor(world, dim) {
    this.world = world;
    this.dim = dim;
    this.R = dim.tireR;
    const cg = SPEC.cg;
    this.wheels = [
      new Wheel(dim.halfTrackF, dim.tireR - cg.y, dim.axleF - cg.z, true),
      new Wheel(-dim.halfTrackF, dim.tireR - cg.y, dim.axleF - cg.z, true),
      new Wheel(dim.halfTrackR, dim.tireR - cg.y, dim.axleR - cg.z, false),
      new Wheel(-dim.halfTrackR, dim.tireR - cg.y, dim.axleR - cg.z, false),
    ];
    // spring preload: what each corner carries when the car stands level
    const wb = dim.axleF - dim.axleR;
    const frontShare = (cg.z - dim.axleR) / wb;
    this.staticLoad = [(SPEC.mass * G * frontShare) / 2, (SPEC.mass * G * (1 - frontShare)) / 2];

    this.position = new THREE.Vector3(); // centre of gravity
    this.quaternion = new THREE.Quaternion();
    this.velocity = new THREE.Vector3();
    this.angular = new THREE.Vector3(); // world frame
    this.prevPosition = new THREE.Vector3();
    this.prevQuaternion = new THREE.Quaternion();
    this.renderPosition = new THREE.Vector3(); // the model's origin, interpolated for drawing
    this.renderQuaternion = new THREE.Quaternion();

    this.rpm = SPEC.idle;
    this.engineOmega = (SPEC.idle * Math.PI) / 30;
    this.gear = 1; // 1..3
    this.selector = 'P'; // P, R, N, D
    this.shiftTimer = 0;
    this.ratio = SPEC.gears[0]; // blends from the old gear to the new one while shifting
    this.throttle = 0; // what the engine actually gets
    this.steer = 0; // at the road wheels, rad, positive = left
    this.speed = 0; // forward, m/s
    this.accumulator = 0;
    this.assists = true;
    this.held = true; // standing still with the brakes holding
    this.tcCut = 1;
    this.engineTorque = 0;
    this.impact = 0; // strength of the latest knock, for sound and camera
    this.gForce = new THREE.Vector3();
    this.noise = makeNoise(31);
    this.time = 0;
    this.airTime = 0;

    // points of the body that can touch the ground
    this.hull = [];
    for (const x of [-0.93, 0.93]) {
      for (const z of [2.25, 1.1, -0.2, -1.5, -2.6]) {
        this.hull.push(new THREE.Vector3(x, 0.3 - cg.y, z - cg.z));
        this.hull.push(new THREE.Vector3(x * 0.92, 0.82 - cg.y, z - cg.z));
      }
      for (const z of [0.55, -1.25]) this.hull.push(new THREE.Vector3(x * 0.68, 1.36 - cg.y, z - cg.z));
    }
    // footprint for collisions with trees and walls (body frame, plan view)
    this.half = new THREE.Vector2(0.97, 2.52);
    this.centreZ = -0.2 - cg.z;
  }

  /** Put the car on the ground at a point, facing `heading` (rotation about y; 0 = +z). */
  reset(point, heading) {
    this.quaternion.setFromAxisAngle(_v1.set(0, 1, 0), heading);
    // tilt to the ground under it
    const e = 1.2;
    const f = _v2.set(Math.sin(heading), 0, Math.cos(heading));
    const l = _v3.set(Math.cos(heading), 0, -Math.sin(heading));
    const h = (dx, dz) => this.world.groundAt(point.x + dx, point.z + dz, _g).y;
    const pitch = Math.atan2(h(f.x * e, f.z * e) - h(-f.x * e, -f.z * e), 2 * e);
    const roll = Math.atan2(h(l.x * e, l.z * e) - h(-l.x * e, -l.z * e), 2 * e);
    _q.setFromAxisAngle(l, -pitch);
    this.quaternion.premultiply(_q);
    _q.setFromAxisAngle(f, roll);
    this.quaternion.premultiply(_q);
    const cg = _v4.copy(SPEC.cg).applyQuaternion(this.quaternion);
    this.position.set(point.x, h(0, 0) + 0.01, point.z).add(cg);
    this.velocity.set(0, 0, 0);
    this.angular.set(0, 0, 0);
    for (const w of this.wheels) {
      w.omega = 0;
      w.s = 0;
      w.skid = 0;
    }
    this.engineOmega = (SPEC.idle * Math.PI) / 30;
    this.gear = 1;
    this.ratio = SPEC.gears[0];
    this.shiftTimer = 0;
    this.steer = 0;
    this.held = true;
    this.prevPosition.copy(this.position);
    this.prevQuaternion.copy(this.quaternion);
    this.accumulator = 0;
    this.syncRender(1);
  }

  /**
   * Advance by a frame.
   * controls: { throttle 0..1, brake 0..1, steer -1..1 (positive = left), handbrake 0..1, analog: bool }
   */
  update(frameDt, controls) {
    this.accumulator += Math.min(frameDt, 0.1);
    this.impact *= Math.exp(-frameDt * 6);
    while (this.accumulator >= DT) {
      this.prevPosition.copy(this.position);
      this.prevQuaternion.copy(this.quaternion);
      this.step(DT, controls);
      this.accumulator -= DT;
    }
    this.syncRender(this.accumulator / DT);
  }

  syncRender(alpha) {
    this.renderQuaternion.copy(this.prevQuaternion).slerp(this.quaternion, alpha);
    this.renderPosition.copy(this.prevPosition).lerp(this.position, alpha);
    _v1.copy(SPEC.cg).applyQuaternion(this.renderQuaternion);
    this.renderPosition.sub(_v1);
  }

  /** The driver's wishes become pedal, selector and steering positions. */
  drive(dt, c) {
    let throttle = clamp(c.throttle || 0, 0, 1);
    let brake = clamp(c.brake || 0, 0, 1);
    const forward = this.speed;
    // The brake doubles as reverse once the car stands still: press it again (or keep it
    // down for a moment) and the selector goes to R; the throttle then brings back D.
    const still = Math.abs(forward) < 0.4;
    this.stillTimer = still ? (this.stillTimer || 0) + dt : 0;
    const back = this.selector === 'R' ? throttle : brake; // the pedal that asks for the other direction
    const ahead = this.selector === 'R' ? brake : throttle;
    const fresh = back > 0.1 && !(this.backWas > 0.1);
    this.backWas = back;
    this.backHeld = still && back > 0.1 && ahead < 0.05 ? (this.backHeld || 0) + dt : 0;
    if (still && ahead < 0.05 && ((fresh && this.stillTimer > 0.12) || this.backHeld > (this.selector === 'R' ? 0.3 : 0.7))) {
      this.selector = this.selector === 'R' ? 'D' : 'R';
      this.backHeld = 0;
      this.backWas = 1;
    } else if (this.selector !== 'D' && this.selector !== 'R' && throttle > 0.02) this.selector = 'D';
    if (this.selector === 'R') {
      const t = throttle;
      throttle = brake;
      brake = t;
    }
    this.pedalThrottle = throttle;
    this.pedalBrake = brake;
    this.handbrake = clamp(c.handbrake || 0, 0, 1);

    // steering: the faster the car, the less lock is useful; keys are eased in and out
    const v = Math.abs(forward);
    const wb = this.dim.axleF - this.dim.axleR;
    const useful = Math.atan((wb * 1.15 * G) / Math.max(v * v, 1)) + 0.1;
    const lock = Math.min(SPEC.steerLock, useful);
    const target = clamp(c.steer || 0, -1, 1) * lock;
    if (c.analog) {
      this.steer += (target - this.steer) * Math.min(1, dt * 14);
    } else {
      const returning = Math.abs(target) < Math.abs(this.steer) || target * this.steer < 0;
      const rate = (returning ? 2.6 : 1.5) * Math.max(lock, 0.12) * (1 + 1.2 * Math.exp(-v / 12));
      this.steer += clamp(target - this.steer, -rate * dt, rate * dt);
    }
  }

  step(dt, controls) {
    this.time += dt;
    const S = SPEC;
    const q = this.quaternion;
    const right = _v1; // scratch
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const left = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    void right;
    this.speed = this.velocity.dot(fwd);
    this.drive(dt, controls);

    const force = new THREE.Vector3(0, -S.mass * G, 0);
    const torque = new THREE.Vector3();
    const addForce = (f, at) => {
      force.add(f);
      torque.add(_v4.copy(at).sub(this.position).cross(f));
    };

    // --- air -----------------------------------------------------------------------------------
    const sp = this.velocity.length();
    force.addScaledVector(this.velocity, -0.5 * 1.2 * S.dragArea * sp);
    if (this.speed > 5) {
      const lift = 0.5 * 1.2 * S.liftFront * this.speed * this.speed;
      addForce(_v2.copy(up).multiplyScalar(lift), _v3.copy(this.wheels[0].rest).setX(0).applyQuaternion(q).add(this.position));
    }

    // --- suspension: where is each wheel, how hard does it press --------------------------------
    const wheels = this.wheels;
    let grounded = 0;
    for (const w of wheels) {
      const design = _v2.copy(w.rest).applyQuaternion(q).add(this.position);
      this.world.groundAt(design.x, design.z, _g);
      let gy = _g.y;
      const kind = _g.kind;
      const surf = SURFACES[kind] || SURFACES[2];
      // ground normal from two more samples
      const e = 0.3;
      const hx = this.world.groundAt(design.x + e, design.z, _g).y;
      const hz = this.world.groundAt(design.x, design.z + e, _g).y;
      w.normal.set(gy - hx, e, gy - hz).normalize();
      if (surf.rough > 0) gy += surf.rough * this.noise.noise(design.x * 1.7, design.z * 1.7) + surf.rough * 0.5 * this.noise.noise(design.x * 5.3 + 9, design.z * 5.3);
      const un = up.dot(w.normal);
      let s = S.droop;
      w.onGround = false;
      if (un > 0.25) {
        // distance from the wheel centre (at design height) to the ground plane, less the tire
        const d = (design.y - gy) * w.normal.y - this.R;
        s = d / un;
        if (s < S.droop) w.onGround = true;
        else s = S.droop;
      }
      const prev = w.s;
      w.s = Math.max(s, -S.bump - 0.06);
      w.surface = kind;
      w.surf = surf;
      if (w.onGround) {
        grounded++;
        const a = w.axle;
        // spring, measured from the design position where it carries the static load
        let f = this.staticLoad[a] - S.spring[a] * w.s;
        if (w.s < -S.bump) f += 160000 * (-S.bump - w.s);
        const rate = (prev - w.s) / dt; // > 0 while compressing
        const damp = rate > 0 ? S.damperBump[a] * rate : S.damperRebound[a] * rate;
        f += clamp(damp, -this.staticLoad[a] * 1.5, this.staticLoad[a] * 2.5);
        w.spring = f;
      } else w.spring = 0;
    }
    // anti-roll bars
    for (const [a, b] of [
      [0, 1],
      [2, 3],
    ]) {
      const wa = wheels[a];
      const wb = wheels[b];
      const t = S.antiRoll[wa.axle] * (wb.s - wa.s);
      if (wa.onGround) wa.spring += t;
      if (wb.onGround) wb.spring -= t;
    }
    this.airTime = grounded === 0 ? this.airTime + dt : 0;

    // --- drive train -----------------------------------------------------------------------------
    const inGear = this.selector === 'D' || this.selector === 'R';
    const targetRatio = this.selector === 'R' ? S.reverse : S.gears[this.gear - 1];
    if (this.shiftTimer > 0) {
      this.shiftTimer -= dt;
      this.ratio += (targetRatio - this.ratio) * Math.min(1, dt / Math.max(this.shiftTimer, dt));
    } else this.ratio = targetRatio;
    const total = this.ratio * S.finalDrive;
    const rl = wheels[2];
    const rr = wheels[3];
    const turbine = ((rl.omega + rr.omega) / 2) * total; // rad/s, positive in the engine's direction
    let we = this.engineOmega;
    this.rpm = (we * 30) / Math.PI;

    // traction control (only with the assists on): ease off when the rear tires spin up
    let throttle = this.pedalThrottle;
    if (this.assists && inGear) {
      const spin = Math.max(rl.slipRatio, rr.slipRatio) * Math.sign(total);
      const want = clamp(1 - (spin - 0.1) / 0.16, 0.06, 1);
      this.tcCut += (want - this.tcCut) * Math.min(1, dt * 14);
      throttle *= this.tcCut;
    } else this.tcCut = 1;
    // idle governor keeps the engine turning when the foot is off
    const idleFeed = clamp((S.idle + 60 - this.rpm) / 300, 0, 0.5) + 0.03;
    // a foot goes down on the pedal quickly but not instantly; it comes off at once
    const want = Math.max(throttle, 0);
    this.throttle += (want - this.throttle) * Math.min(1, dt * (want > this.throttle ? 7 : 20));
    const feed = Math.max(this.throttle, idleFeed);
    const full = torqueAt(this.rpm);
    const closed = -(16 + this.rpm * 0.0125);
    let te = full * feed + closed * (1 - feed);
    this.engineTorque = te;

    let pump = 0;
    let turbineTorque = 0;
    if (inGear) {
      const wt = turbine;
      if (wt < we) {
        const nu = Math.max(wt, 0) / Math.max(we, 1);
        pump = S.converter * we * we * (1 - nu * nu);
        if (wt < 0) pump = S.converter * we * we; // rolling the wrong way: full stall
        turbineTorque = pump * (1 + (S.stallRatio - 1) * Math.max(1 - nu / 0.86, 0));
      } else {
        // overrun: the wheels turn the engine
        pump = -S.converter * 0.5 * (wt * wt - we * we);
        turbineTorque = pump;
      }
    }
    we += ((te - pump) / S.engineInertia) * dt;
    if (we < 30) we = 30;
    this.engineOmega = we;
    const axleTorque = turbineTorque * total * S.driveEfficiency;

    // automatic shifting by road speed and throttle
    if (this.selector === 'D' && this.shiftTimer <= 0) {
      // the governor reads the output shaft, so spinning wheels shift up too
      const kmh = Math.abs((rl.omega + rr.omega) / 2) * this.R * 3.6;
      const t = this.pedalThrottle;
      const up12 = 16 + 62 * t * t;
      const up23 = 34 + 98 * t * t;
      const down21 = t > 0.85 ? 48 : 10 + 6 * t;
      const down32 = t > 0.85 ? 112 : 24 + 14 * t;
      let g = this.gear;
      if (g === 1 && kmh > up12) g = 2;
      else if (g === 2 && kmh > up23) g = 3;
      else if (g === 3 && kmh < down32) g = 2;
      else if (g === 2 && kmh < down21) g = 1;
      if (g !== this.gear) {
        this.gear = g;
        this.shiftTimer = 0.32;
      }
    } else if (this.selector !== 'D') this.gear = 1;

    // limited-slip differential: a clutch pack that resists a difference in wheel speed
    const lock = clamp(260 * (rl.omega - rr.omega), -(90 + 0.38 * Math.abs(axleTorque)), 90 + 0.38 * Math.abs(axleTorque));
    const drive = [0, 0, axleTorque / 2 - lock, axleTorque / 2 + lock];
    const driveInertia = inGear ? 0.5 * S.turbineInertia * total * total : 0;

    // --- tires -----------------------------------------------------------------------------------
    const braking = this.pedalBrake;
    for (let i = 0; i < 4; i++) {
      const w = wheels[i];
      // Ackermann: the inner wheel turns a little more
      if (w.front) {
        const sgn = w.rest.x > 0 ? 1 : -1;
        w.steer = this.steer * (1 + 0.16 * sgn * Math.sin(this.steer));
      }
      let brakeT = braking * S.brakeTorque[w.axle] + (w.front ? 0 : this.handbrake * S.handbrakeTorque);
      const inertia = S.wheelInertia + (w.front ? 0 : driveInertia);
      if (!w.onGround) {
        w.load = 0;
        w.fx = w.fy = 0;
        w.skid *= 0.9;
        w.slipRatio = 0;
        // spins freely against brake and drive
        let om = w.omega + ((drive[i] || 0) / inertia) * dt;
        const db = (brakeT / inertia) * dt;
        om = Math.abs(om) <= db ? 0 : om - Math.sign(om) * db;
        w.omega = om;
        w.angle += w.omega * dt;
        continue;
      }
      const N = Math.max(w.spring, 0);
      w.load = N;
      const centre = _v2.copy(w.rest).addScaledVector(_v3.set(0, 1, 0), -w.s).applyQuaternion(q).add(this.position);
      const contact = w.contact.copy(centre).addScaledVector(w.normal, -this.R);
      const n = w.normal;
      // wheel heading on the ground plane
      const c = Math.cos(w.steer);
      const sn = Math.sin(w.steer);
      const wf = new THREE.Vector3().copy(fwd).multiplyScalar(c).addScaledVector(left, sn);
      wf.addScaledVector(n, -wf.dot(n)).normalize();
      const wl = new THREE.Vector3().crossVectors(wf, n).negate(); // to the left
      const vel = _v3.copy(contact).sub(this.position);
      vel.crossVectors(this.angular, vel).add(this.velocity);
      const vx = vel.dot(wf);
      const vy = vel.dot(wl);
      w.vx = vx;
      const surf = w.surf;
      const mu = surf.mu * clamp(1 - 0.1 * (N / 4300 - 1), 0.72, 1.1);
      const vref = Math.max(Math.abs(vx), 2.2);
      const tanA = vy / vref;
      const tire = (omega) => {
        const kappa = (omega * this.R - vx) / vref;
        const sx = kappa / surf.kPeak;
        const sy = tanA / surf.aPeak;
        const rho = Math.hypot(sx, sy);
        if (rho < 1e-6) return [0, 0, 0, kappa];
        const g = Math.sin(TIRE_C * Math.atan(TIRE_B * rho));
        const F = mu * N * g;
        return [(F * sx) / rho, (-F * sy) / rho, rho, kappa];
      };

      // anti-lock (assists): release a wheel that is about to lock
      if (this.assists && brakeT > 0 && Math.abs(vx) > 3) {
        const k = (w.omega * this.R - vx) / vref;
        w.brakeScale += ((k * Math.sign(vx) < -0.16 ? 0.25 : 1) - w.brakeScale) * Math.min(1, dt * 40);
        brakeT *= w.brakeScale;
      } else w.brakeScale = 1;

      // rolling resistance fades out at a crawl so the car can come to rest
      const rollF = -surf.roll * N * clamp(vx / 0.6, -1, 1);
      // The wheel's own motion is stiff: near rolling, a tire answers a change of wheel speed far
      // faster than one time step. Its new speed is therefore solved for, not stepped to:
      //   I (om - omega) / dt = T - Fx(om) R - brake
      // `lack` is the torque still missing at a candidate speed; it rises steadily with om.
      const T = drive[i] || 0;
      const R = this.R;
      const k = inertia / dt;
      const sy0 = tanA / surf.aPeak;
      const peak = mu * N;
      const lack = (om) => {
        const sx = (om * R - vx) / vref / surf.kPeak;
        const rho0 = Math.hypot(sx, sy0);
        const fxAt = rho0 < 1e-6 ? 0 : (peak * Math.sin(TIRE_C * Math.atan(TIRE_B * rho0)) * sx) / rho0;
        return k * (om - w.omega) - T + fxAt * R;
      };
      const solve = (extra) => {
        // the answer lies within what drive, brake and the most the tire can do would change
        const span = (Math.abs(T) + Math.abs(extra) + peak * R * 1.02) / k + 1e-6;
        let lo = w.omega - span;
        let hi = w.omega + span;
        for (let it = 0; it < 18; it++) {
          const mid = 0.5 * (lo + hi);
          if (lack(mid) + extra > 0) hi = mid;
          else lo = mid;
        }
        return 0.5 * (lo + hi);
      };
      // the transmission's parking pawl locks the driven wheels
      if (!w.front && this.selector === 'P') brakeT += 5200;
      let om;
      if (brakeT > 0) {
        // brakes are friction: they hold a wheel they can hold, and oppose one they cannot
        const l0 = lack(0);
        if (Math.abs(l0) <= brakeT) om = 0;
        else om = l0 < 0 ? Math.max(solve(brakeT), 0) : Math.min(solve(-brakeT), 0);
      } else om = solve(0);
      w.omega = om;
      w.angle += om * dt;
      const [fx, fy, rho, kappa] = tire(om);
      w.fx = fx;
      w.fy = fy;
      w.slipRatio = kappa;
      w.slipAngle = Math.atan2(vy, Math.abs(vx) + 0.5);
      const sliding = clamp((rho - 0.85) / 1.1, 0, 1.5) * clamp(Math.hypot(om * this.R - vx, vy) / 4, 0, 1);
      w.skid += (sliding * clamp(N / 3500, 0, 1.3) - w.skid) * Math.min(1, dt * 25);

      const f = _v4.copy(n).multiplyScalar(N).addScaledVector(wf, fx + rollF).addScaledVector(wl, fy);
      force.add(f);
      // the force acts at the contact patch; roll centre effects are folded in by applying
      // part of the lateral force higher up, which tames the roll of this simple suspension
      torque.add(_v3.copy(contact).addScaledVector(n, 0.09).sub(this.position).cross(f));
    }

    // --- the body touching the ground (roll-overs, hard landings) -------------------------------
    for (const p of this.hull) {
      const wp = _v2.copy(p).applyQuaternion(q).add(this.position);
      const gy = this.world.groundAt(wp.x, wp.z, _g).y;
      const depth = gy - wp.y;
      if (depth <= 0) continue;
      const vel = _v3.copy(wp).sub(this.position);
      vel.crossVectors(this.angular, vel).add(this.velocity);
      const vn = vel.y;
      let fn = 120000 * depth - 9000 * vn;
      if (fn <= 0) continue;
      fn = Math.min(fn, 90000);
      const f = _v4.set(0, fn, 0);
      const vt = Math.hypot(vel.x, vel.z);
      if (vt > 0.05) {
        const k = (-0.55 * fn) / vt;
        f.x = vel.x * k;
        f.z = vel.z * k;
      }
      addForce(f, wp);
      if (-vn > 1.5) this.impact = Math.max(this.impact, clamp(-vn / 8, 0, 1));
    }

    // --- holding still -----------------------------------------------------------------------------
    // (the body may still be rocking on its springs: that does not count as moving)
    const slow = this.velocity.x * this.velocity.x + this.velocity.z * this.velocity.z < 0.01 && this.angular.y * this.angular.y < 0.004;
    const braked = this.selector === 'P' || this.pedalBrake > 0.3 || this.handbrake > 0.5 || (this.held && this.pedalThrottle < 0.02);
    if (slow && braked && grounded >= 3) {
      this.heldTimer = (this.heldTimer || 0) + dt;
      if (this.heldTimer > 0.4) this.held = true;
    } else {
      this.heldTimer = 0;
      if (this.pedalThrottle > 0.02 || !slow) this.held = false;
    }
    if (this.held && grounded >= 3) {
      // parked: only let the body settle on its springs
      this.velocity.x = 0;
      this.velocity.z = 0;
      this.angular.y = 0;
      force.x = 0;
      force.z = 0;
      torque.y = 0;
      for (const w of wheels) w.omega = 0;
    }

    // --- integrate -------------------------------------------------------------------------------
    const before = _v2.copy(this.velocity);
    this.velocity.addScaledVector(force, dt / S.mass);
    // angular: work in the body frame where the inertia is diagonal
    const inv = _q.copy(q).invert();
    const wb = _v3.copy(this.angular).applyQuaternion(inv);
    const tb = _v4.copy(torque).applyQuaternion(inv);
    const I = S.inertia;
    const ax = (tb.x - (I.z - I.y) * wb.y * wb.z) / I.x;
    const ay = (tb.y - (I.x - I.z) * wb.z * wb.x) / I.y;
    const az = (tb.z - (I.y - I.x) * wb.x * wb.y) / I.z;
    wb.x += ax * dt;
    wb.y += ay * dt;
    wb.z += az * dt;
    this.angular.copy(wb).applyQuaternion(q);
    this.position.addScaledVector(this.velocity, dt);
    const wl2 = this.angular.length();
    if (wl2 > 1e-9) {
      _q.setFromAxisAngle(_v4.copy(this.angular).multiplyScalar(1 / wl2), wl2 * dt);
      q.premultiply(_q).normalize();
    }
    // what the occupants feel, in g, body frame (x left, z forward)
    const acc = _v4.copy(this.velocity).sub(before).multiplyScalar(1 / (dt * G));
    acc.applyQuaternion(inv);
    this.gForce.lerp(acc, Math.min(1, dt * 12));

    if (this.world.collide) this.world.collide(this);
  }

  /**
   * Push the car out of an obstacle and take the knock.
   * @param point   world position of the contact
   * @param normal  unit vector from the obstacle towards the car (level)
   * @param depth   how far the car has got into it
   */
  hit(point, normal, depth) {
    this.position.addScaledVector(normal, depth * 0.9);
    const r = _v2.copy(point).sub(this.position);
    r.y = clamp(r.y, -0.15, 0.25); // knocks land near the height of the centre of gravity
    const vel = _v3.crossVectors(this.angular, r).add(this.velocity);
    const vn = vel.dot(normal);
    if (vn >= 0) return;
    const inv = _q.copy(this.quaternion).invert();
    const I = SPEC.inertia;
    const angularTerm = (dir) => {
      const rb = new THREE.Vector3().crossVectors(r, dir).applyQuaternion(inv);
      rb.set(rb.x / I.x, rb.y / I.y, rb.z / I.z).applyQuaternion(this.quaternion);
      return new THREE.Vector3().crossVectors(rb, r).dot(dir);
    };
    const apply = (dir, j) => {
      this.velocity.addScaledVector(dir, j / SPEC.mass);
      const rb = new THREE.Vector3().crossVectors(r, dir).multiplyScalar(j).applyQuaternion(inv);
      rb.set(rb.x / I.x, rb.y / I.y, rb.z / I.z).applyQuaternion(this.quaternion);
      this.angular.add(rb);
    };
    const jn = (-(1 + 0.18) * vn) / (1 / SPEC.mass + angularTerm(normal));
    apply(normal, jn);
    // scraping along the obstacle
    const tangent = new THREE.Vector3().copy(vel).addScaledVector(normal, -vn);
    tangent.y = 0;
    const vt = tangent.length();
    if (vt > 0.01) {
      tangent.multiplyScalar(1 / vt);
      const jt = Math.min(0.35 * jn, vt / (1 / SPEC.mass + angularTerm(tangent)));
      apply(tangent, -jt);
    }
    this.impact = Math.max(this.impact, clamp(-vn / 12, 0, 1));
    this.held = false;
  }
}

export { SURFACES, torqueAt };
