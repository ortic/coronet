// Where the picture is taken from: behind the car, from the hood, from the
// driver's seat, and the low three-quarter view of the photograph that the
// game opens with.
import { THREE } from '../three.js';

export const CAMERA_MODES = ['chase', 'far', 'hood', 'cockpit'];
const NAMES = { chase: 'Chase', far: 'Far chase', hood: 'Hood', cockpit: 'Driver' };

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const ease = (k) => k * k * k * (k * (k * 6 - 15) + 10);
const UP = new THREE.Vector3(0, 1, 0);
const _fwd = new THREE.Vector3();
const _pos = new THREE.Vector3();
const _look = new THREE.Vector3();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const TURN = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI);

// The opening picture: close off the right front corner, a metre up, through a fairly wide lens that looks a
// little down: the nose looms large with the flank running away behind it, the road leaves to the left
// past the farm, and the land lies under a tall sky. (Set against the target picture with guide lines: where
// the car's tail, front corner and nose end stand in the frame, its roof and wheels, and the horizon.)
const TITLE = { position: new THREE.Vector3(-2.3, 1.0, 4.2), look: new THREE.Vector3(0.1, 0.45, 0.7), fov: 53 };

export class Cameras {
  constructor(camera, world, nodes) {
    this.camera = camera;
    this.world = world;
    this.index = 0;
    this.eye = new THREE.Vector3().fromArray(nodes.driverEye ? nodes.driverEye.position : [0.37, 1.155, -0.2]);
    this.yaw = 0;
    this.slope = 0;
    this.orbit = { yaw: 0, pitch: 0, zoom: 1, idle: 9, hold: false };
    this.headYaw = 0;
    this.q = new THREE.Quaternion();
    this.lean = new THREE.Vector3();
    this.transition = null;
    this.time = 0;
    this.title = true;
    this.titleView = TITLE; // (where the opening picture is taken from; exposed so that it can be tried out from the console)
    this.kick = 0;
  }

  get mode() {
    return CAMERA_MODES[this.index];
  }

  get label() {
    return NAMES[this.mode];
  }

  next() {
    this.index = (this.index + 1) % CAMERA_MODES.length;
    this.orbit.yaw = this.orbit.pitch = 0;
    this.first = true;
  }

  set(mode) {
    const i = CAMERA_MODES.indexOf(mode);
    if (i >= 0) this.index = i;
    this.first = true;
  }

  /** Drag to look around: angles in radians. */
  drag(dx, dy) {
    this.orbit.yaw = wrap(this.orbit.yaw - dx);
    this.orbit.pitch = clamp(this.orbit.pitch + dy, -0.45, 1.1);
    this.orbit.idle = 0;
  }

  zoom(f) {
    this.orbit.zoom = clamp(this.orbit.zoom * f, 0.55, 2.6);
  }

  /** Leave the title view for the driving camera, swinging round the car's right side. */
  leaveTitle(seconds = 3.2) {
    this.title = false;
    this.transition = { t: 0, duration: seconds };
    this.first = true;
  }

  backToTitle() {
    this.title = true;
    this.transition = null;
  }

  /**
   * @param pose      { position, quaternion } of the car model
   * @param vehicle   the simulated car (speed, velocity, steer, gForce, impact)
   * @param opts      { lookBack, look: {x, y}, free: bool (paused: keep the orbit) }
   */
  update(dt, pose, vehicle, opts = {}) {
    const cam = this.camera;
    this.time += dt;
    const q = pose.quaternion;
    _fwd.set(0, 0, 1).applyQuaternion(q);
    const heading = Math.atan2(_fwd.x, _fwd.z);
    const vel = vehicle.velocity;
    const vh = Math.hypot(vel.x, vel.z);
    const o = this.orbit;

    // the right stick looks around; a drag is forgotten after a moment of driving
    if (opts.look && (opts.look.x || opts.look.y)) {
      o.yaw = wrap(-opts.look.x * 2.4);
      o.pitch = -opts.look.y * 0.5;
      o.idle = 1.2;
    }
    o.idle += dt;
    if (!opts.free && !o.hold && o.idle > 1.6 && vh > 2) {
      const k = Math.exp(-dt * 3);
      o.yaw *= k;
      o.pitch *= k;
    }
    this.kick = Math.max(this.kick * Math.exp(-dt * 9), vehicle.impact || 0);

    let fov = 52;
    const mode = this.mode;
    const titleLocal = (v, out) => out.copy(v).applyAxisAngle(UP, heading).add(pose.position);

    if (this.title) {
      // hand-held: the view breathes a little
      _v.copy(TITLE.position);
      _v.x += Math.sin(this.time * 0.37) * 0.035;
      _v.y += Math.sin(this.time * 0.53 + 1) * 0.014;
      titleLocal(_v, _pos);
      titleLocal(TITLE.look, _look);
      cam.position.copy(_pos);
      cam.up.copy(UP);
      cam.lookAt(_look);
      this.setFov(TITLE.fov);
      this.yaw = heading;
      return;
    }

    if (mode === 'chase' || mode === 'far' || this.transition) {
      const far = mode === 'far';
      // follow where the car is going as much as where it points
      let target = heading;
      if (vh > 4 && vehicle.speed > 0) {
        const slip = clamp(wrap(Math.atan2(vel.x, vel.z) - heading), -0.6, 0.6);
        target = heading + slip * 0.4 * clamp((vh - 4) / 8, 0, 1);
      }
      if (this.first) {
        this.yaw = target;
        this.slope = _fwd.y;
      }
      this.yaw += wrap(target - this.yaw) * (1 - Math.exp(-dt * (3.2 + Math.min(vh, 40) * 0.07)));
      this.slope += (_fwd.y - this.slope) * (1 - Math.exp(-dt * 2.2));
      const dist = (far ? 10.5 : 6.3) * o.zoom + Math.min(vh, 60) * 0.022;
      const height = far ? 3.5 : 2.05;
      const yaw = this.yaw + o.yaw + (opts.lookBack ? Math.PI : 0);
      const r = Math.hypot(dist, height - 1);
      const elev = clamp(Math.atan2(height - 1, dist) + o.pitch - this.slope * 0.75, -0.12, 1.35);
      const centre = _v.copy(pose.position);
      centre.y += 1.0;
      _pos.set(centre.x - Math.sin(yaw) * Math.cos(elev) * r, centre.y + Math.sin(elev) * r, centre.z - Math.cos(yaw) * Math.cos(elev) * r);
      const lead = opts.lookBack || Math.abs(o.yaw) > 0.3 ? 0 : 1.5;
      _look.set(centre.x + Math.sin(this.yaw) * lead, centre.y + 0.22 + this.slope * 1.2, centre.z + Math.cos(this.yaw) * lead);
      fov = 52 + clamp(vh / 55, 0, 1) * 12;
    }

    if (this.transition) {
      const tr = this.transition;
      tr.t += dt;
      const k = ease(clamp(tr.t / tr.duration, 0, 1));
      // go round the car: interpolate angle, distance and height about it
      const c = Math.cos(-heading);
      const s = Math.sin(-heading);
      const rx = _pos.x - pose.position.x;
      const rz = _pos.z - pose.position.z;
      const lx = rx * c + rz * s;
      const lz = -rx * s + rz * c;
      const a0 = Math.atan2(TITLE.position.x, TITLE.position.z);
      const a1 = Math.atan2(lx, lz);
      const r0 = Math.hypot(TITLE.position.x, TITLE.position.z);
      const r1 = Math.hypot(lx, lz);
      const a = a0 + wrap(a1 - a0) * k;
      const r = r0 + (r1 - r0) * k + Math.sin(k * Math.PI) * 1.2;
      const y = TITLE.position.y + (_pos.y - pose.position.y - TITLE.position.y) * k + Math.sin(k * Math.PI) * 0.5;
      const wa = a + heading;
      _pos.set(pose.position.x + Math.sin(wa) * r, pose.position.y + y, pose.position.z + Math.cos(wa) * r);
      titleLocal(TITLE.look, _v);
      _look.lerpVectors(_v, _look, k);
      fov = TITLE.fov + (fov - TITLE.fov) * k;
      if (tr.t >= tr.duration) {
        this.transition = null;
        // carry on in the chosen view without a jump
        this.first = mode !== 'chase' && mode !== 'far';
      }
      this.place(_pos, _look, fov);
      return;
    }

    if (mode === 'chase' || mode === 'far') {
      this.first = false;
      this.place(_pos, _look, fov);
      return;
    }

    // views fixed to the car
    const cockpit = mode === 'cockpit';
    const local = cockpit ? _v.copy(this.eye) : _v.set(0, 1.4, 0.72);
    if (cockpit) {
      // the driver's head is pressed about by the car's movements and turns into the bend
      const g = vehicle.gForce;
      _look.set(clamp(-g.x * 0.035, -0.06, 0.06), clamp(-(g.y - 1) * 0.012, -0.03, 0.03), clamp(-g.z * 0.05, -0.08, 0.06));
      this.lean.lerp(_look, 1 - Math.exp(-dt * 6));
      local.add(this.lean);
      this.headYaw += (vehicle.steer * 0.55 * clamp(vh / 12, 0, 1) - this.headYaw) * (1 - Math.exp(-dt * 4));
    } else this.headYaw = 0;
    _pos.copy(local).applyQuaternion(q).add(pose.position);
    const yawLook = this.headYaw + o.yaw + (opts.lookBack ? Math.PI : 0);
    _q.copy(q).multiply(TURN);
    _q2.setFromAxisAngle(UP, yawLook);
    _q.multiply(_q2);
    _q2.setFromAxisAngle(_v.set(1, 0, 0), clamp(-o.pitch, -0.6, 0.5) - (cockpit ? 0.05 : 0.065));
    _q.multiply(_q2);
    if (this.first) this.q.copy(_q);
    this.first = false;
    this.q.slerp(_q, 1 - Math.exp(-dt * 22));
    cam.position.copy(_pos);
    if (this.kick > 0.02) cam.position.y += Math.sin(this.time * 61) * 0.02 * this.kick;
    cam.quaternion.copy(this.q);
    this.setFov((cockpit ? 55 : 58) + clamp(vh / 55, 0, 1) * (cockpit ? 5 : 7));
  }

  place(pos, look, fov) {
    const cam = this.camera;
    // never under the ground
    const gy = this.world.heightAt(pos.x, pos.z) + 0.35;
    if (pos.y < gy) pos.y = gy;
    if (this.kick > 0.02) {
      pos.y += Math.sin(this.time * 57) * 0.05 * this.kick;
      pos.x += Math.sin(this.time * 43) * 0.04 * this.kick;
    }
    cam.position.copy(pos);
    _m.lookAt(pos, look, UP);
    cam.quaternion.setFromRotationMatrix(_m);
    this.setFov(fov);
  }

  setFov(fov) {
    const cam = this.camera;
    // keep the horizontal view on tall screens
    const f = cam.aspect < 1.2 ? 2 * Math.atan(Math.tan((fov * Math.PI) / 360) * (1.2 / cam.aspect)) * (180 / Math.PI) : fov;
    if (Math.abs(cam.fov - f) > 0.01) {
      cam.fov = Math.min(f, 100);
      cam.updateProjectionMatrix();
    }
  }
}
