// Solid things the car can run into: tree trunks, buildings, fences, bales.
// The car is treated as a rectangle seen from above.
import { THREE } from '../three.js';

const _f = new THREE.Vector3();
const _l = new THREE.Vector3();
const _c = new THREE.Vector3();
const _p = new THREE.Vector3();
const _n = new THREE.Vector3();

export class Collisions {
  constructor(world) {
    this.world = world;
    this.boxes = [];
    this.circles = [];
    this.at = new THREE.Vector2(1e9, 1e9);
    this.hits = 0;
  }

  /** Collect what is close to (x, z); cheap enough to do whenever the car has moved a few metres. */
  gather(x, z) {
    if (Math.hypot(x - this.at.x, z - this.at.y) < 4) return;
    this.at.set(x, z);
    this.boxes.length = 0;
    this.circles.length = 0;
    for (const c of this.world.colliders || []) {
      const reach = (c.type === 'circle' ? c.r : Math.hypot(c.hx, c.hz)) + 9;
      if ((c.x - x) ** 2 + (c.z - z) ** 2 > reach * reach) continue;
      if (c.type === 'circle') this.circles.push(c);
      else {
        if (c.cos === undefined) {
          c.cos = Math.cos(c.rot || 0);
          c.sin = Math.sin(c.rot || 0);
        }
        this.boxes.push(c);
      }
    }
    this.world.forest.trunksNear(x, z, (t) => {
      if (t.variant >= 8 || !(t.trunk > 0.05)) return; // bushes give way
      if ((t.x - x) ** 2 + (t.z - z) ** 2 < 144) this.circles.push({ x: t.x, z: t.z, r: Math.max(t.trunk * 0.9, 0.12), h: 5, y: t.y });
    });
  }

  /** Test the car against everything nearby and push it out; called every physics step. */
  collide(v) {
    if (!this.boxes.length && !this.circles.length) return;
    // the car's axes on the ground plane
    _f.set(0, 0, 1).applyQuaternion(v.quaternion);
    _l.set(1, 0, 0).applyQuaternion(v.quaternion);
    if (Math.abs(_l.y) > 0.8) return; // on its side: the ground contact code deals with that
    const fl = Math.hypot(_f.x, _f.z) || 1;
    const fx = _f.x / fl;
    const fz = _f.z / fl;
    const lx = fz;
    const lz = -fx; // left = forward turned a quarter
    _c.copy(v.position).addScaledVector(_f, v.centreZ);
    const hx = v.half.x;
    const hz = v.half.y;
    const groundY = v.position.y - 0.56;

    for (const c of this.circles) {
      if (c.y !== undefined ? groundY > c.y + c.h : false) continue;
      const dx = c.x - _c.x;
      const dz = c.z - _c.z;
      // the obstacle's centre in the car's frame
      const u = dx * lx + dz * lz;
      const w = dx * fx + dz * fz;
      const cu = Math.max(-hx, Math.min(hx, u));
      const cw = Math.max(-hz, Math.min(hz, w));
      let nu = u - cu;
      let nw = w - cw;
      let d = Math.hypot(nu, nw);
      let depth;
      if (d > c.r) continue;
      if (d < 1e-4) {
        // centre inside the car: leave by the nearest side
        const eu = hx - Math.abs(u);
        const ew = hz - Math.abs(w);
        if (eu < ew) {
          nu = Math.sign(u) || 1;
          nw = 0;
          depth = eu + c.r;
        } else {
          nu = 0;
          nw = Math.sign(w) || 1;
          depth = ew + c.r;
        }
      } else {
        nu /= d;
        nw /= d;
        depth = c.r - d;
      }
      // contact point on the car, normal pointing from the obstacle to the car
      _p.set(_c.x + lx * cu + fx * cw, v.position.y, _c.z + lz * cu + fz * cw);
      _n.set(-(lx * nu + fx * nw), 0, -(lz * nu + fz * nw));
      v.hit(_p, _n, Math.min(depth, 0.5));
      this.hits++;
    }

    for (const b of this.boxes) {
      if (b.y !== undefined && groundY > b.y + b.h) continue;
      // corners and edge mid-points of the car against the box
      let best = 0;
      let bx = 0;
      let bz = 0;
      let bnx = 0;
      let bnz = 0;
      for (let i = 0; i < 12; i++) {
        const u = i < 4 ? (i & 1 ? hx : -hx) : i < 8 ? (i & 1 ? hx : -hx) : i & 1 ? hx * 0.5 : -hx * 0.5;
        const w = i < 4 ? (i & 2 ? hz : -hz) : i < 8 ? (i & 2 ? hz * 0.33 : -hz * 0.33) : i & 2 ? hz : -hz;
        const px = _c.x + lx * u + fx * w;
        const pz = _c.z + lz * u + fz * w;
        // into the box's frame
        const rx = px - b.x;
        const rz = pz - b.z;
        const qx = rx * b.cos - rz * b.sin;
        const qz = rx * b.sin + rz * b.cos;
        const ex = b.hx - Math.abs(qx);
        const ez = b.hz - Math.abs(qz);
        if (ex <= 0 || ez <= 0) continue;
        const depth = Math.min(ex, ez);
        if (depth > best) {
          best = depth;
          bx = px;
          bz = pz;
          // normal in the box's frame, then back to the world
          const nxq = ex < ez ? Math.sign(qx) || 1 : 0;
          const nzq = ex < ez ? 0 : Math.sign(qz) || 1;
          bnx = nxq * b.cos + nzq * b.sin;
          bnz = -nxq * b.sin + nzq * b.cos;
        }
      }
      // and the box's corners against the car (thin fences, wall ends)
      for (let i = 0; i < 4; i++) {
        const qx = i & 1 ? b.hx : -b.hx;
        const qz = i & 2 ? b.hz : -b.hz;
        const px = b.x + qx * b.cos + qz * b.sin;
        const pz = b.z - qx * b.sin + qz * b.cos;
        const dx = px - _c.x;
        const dz = pz - _c.z;
        const u = dx * lx + dz * lz;
        const w = dx * fx + dz * fz;
        const eu = hx - Math.abs(u);
        const ew = hz - Math.abs(w);
        if (eu <= 0 || ew <= 0) continue;
        const depth = Math.min(eu, ew);
        if (depth > best) {
          best = depth;
          bx = px;
          bz = pz;
          // push the car away from the corner through its nearest side
          const nu = eu < ew ? -(Math.sign(u) || 1) : 0;
          const nw = eu < ew ? 0 : -(Math.sign(w) || 1);
          bnx = lx * nu + fx * nw;
          bnz = lz * nu + fz * nw;
        }
      }
      if (best > 0) {
        _p.set(bx, v.position.y, bz);
        _n.set(bnx, 0, bnz);
        v.hit(_p, _n, Math.min(best, 0.5));
        this.hits++;
      }
    }
  }
}
