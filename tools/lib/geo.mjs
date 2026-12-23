// Helpers for building explicit geometry (wheels, bumpers, trim, interior)
// with three.js in Node.
import * as THREE from '../../vendor/three/build/three.module.js';
import { mergeGeometries, mergeVertices, toCreasedNormals } from '../../vendor/three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from '../../vendor/three/addons/geometries/RoundedBoxGeometry.js';

export { THREE };
export const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

/** Convert a three.js geometry to the plain arrays the asset writer takes. */
export function toArrays(geometry) {
  let g = geometry;
  if (!g.index) g = mergeVertices(g, 1e-5);
  if (!g.attributes.normal) g.computeVertexNormals();
  const out = {
    positions: g.attributes.position.array,
    normals: g.attributes.normal.array,
    indices: g.index.array,
  };
  if (g.attributes.uv) out.uvs = g.attributes.uv.array;
  if (g.attributes.ao) out.ao = g.attributes.ao.array;
  return out;
}

/** Merge geometries; attributes not shared by all of them are dropped. */
export function merge(list) {
  const names = Object.keys(list[0].attributes).filter((n) => list.every((g) => g.attributes[n]));
  const clean = list.map((g) => {
    const c = g.index ? g.toNonIndexed() : g.clone();
    for (const n of Object.keys(c.attributes)) if (!names.includes(n)) c.deleteAttribute(n);
    return c;
  });
  return mergeVertices(mergeGeometries(clean), 1e-5);
}

/** Move / rotate / scale a geometry in place. rot is [x, y, z] Euler angles in radians. */
export function place(g, { pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], order = 'XYZ' } = {}) {
  const m = new THREE.Matrix4().compose(
    V3(...pos),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], order)),
    V3(...scale),
  );
  g.applyMatrix4(m);
  return g;
}

/** Mirror across x = 0 (returns a new geometry with corrected winding). */
export function mirrored(g) {
  const c = g.clone();
  c.applyMatrix4(new THREE.Matrix4().makeScale(-1, 1, 1));
  if (c.index) {
    const a = c.index.array;
    for (let i = 0; i < a.length; i += 3) {
      const t = a[i + 1];
      a[i + 1] = a[i + 2];
      a[i + 2] = t;
    }
  } else {
    for (const name of Object.keys(c.attributes)) {
      const at = c.attributes[name];
      const n = at.itemSize;
      const a = at.array;
      for (let i = 0; i < a.length; i += 3 * n) {
        for (let k = 0; k < n; k++) {
          const t = a[i + n + k];
          a[i + n + k] = a[i + 2 * n + k];
          a[i + 2 * n + k] = t;
        }
      }
    }
  }
  return c;
}

/** Both sides of a part that exists on the left (+x). */
export const bothSides = (g) => merge([g, mirrored(g)]);

/** Give smooth shading except across edges sharper than `angle` degrees. */
export function creased(g, angle = 35) {
  const c = toCreasedNormals(g, (angle * Math.PI) / 180);
  return mergeVertices(c, 1e-5);
}

export const box = (w, h, d, r = 0, seg = 3) =>
  r > 0 ? new RoundedBoxGeometry(w, h, d, seg, r) : new THREE.BoxGeometry(w, h, d);

/** Solid of revolution around the x axis. profile: [[axial, radius], ...] */
export function latheX(profile, segments = 64, creaseAngle = 0) {
  const g = new THREE.LatheGeometry(profile.map(([a, r]) => new THREE.Vector2(r, a)), segments);
  g.rotateZ(-Math.PI / 2);
  return creaseAngle ? creased(g, creaseAngle) : g;
}

/** Solid of revolution around the z axis. profile: [[axial, radius], ...] */
export function latheZ(profile, segments = 48, creaseAngle = 0) {
  const g = new THREE.LatheGeometry(profile.map(([a, r]) => new THREE.Vector2(r, a)), segments);
  g.rotateX(Math.PI / 2);
  return creaseAngle ? creased(g, creaseAngle) : g;
}

/**
 * Sweep a 2D profile along a path.
 * path:    [{ p: Vector3, u: Vector3, v: Vector3 }, ...] position and the two unit axes of the profile plane
 * profile: [[u, v], ...]
 */
export function sweep(path, profile, { closedPath = false, closedProfile = false, creaseAngle = 40, caps = false } = {}) {
  const np = path.length;
  const nq = profile.length;
  const pos = [];
  const uv = [];
  let dist = 0;
  for (let i = 0; i < np; i++) {
    const { p, u, v } = path[i];
    if (i > 0) dist += p.distanceTo(path[i - 1].p);
    for (let j = 0; j < nq; j++) {
      const [a, b] = profile[j];
      pos.push(p.x + u.x * a + v.x * b, p.y + u.y * a + v.y * b, p.z + u.z * a + v.z * b);
      uv.push(dist, j / (nq - 1));
    }
  }
  const idx = [];
  const ni = closedPath ? np : np - 1;
  const nj = closedProfile ? nq : nq - 1;
  for (let i = 0; i < ni; i++) {
    const i2 = (i + 1) % np;
    for (let j = 0; j < nj; j++) {
      const j2 = (j + 1) % nq;
      const a = i * nq + j;
      const b = i2 * nq + j;
      const c = i2 * nq + j2;
      const d = i * nq + j2;
      idx.push(a, b, d, b, c, d);
    }
  }
  if (caps && !closedPath) {
    // fan caps over the profile at both ends
    for (const end of [0, np - 1]) {
      const base = pos.length / 3;
      let cx = 0;
      let cy = 0;
      let cz = 0;
      for (let j = 0; j < nq; j++) {
        cx += pos[(end * nq + j) * 3];
        cy += pos[(end * nq + j) * 3 + 1];
        cz += pos[(end * nq + j) * 3 + 2];
      }
      pos.push(cx / nq, cy / nq, cz / nq);
      uv.push(0, 0);
      for (let j = 0; j < nq; j++) {
        const j2 = (j + 1) % nq;
        if (end === 0) idx.push(base, end * nq + j, end * nq + j2);
        else idx.push(base, end * nq + j2, end * nq + j);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return creased(g, creaseAngle);
}

/** Flip triangle winding if the sweep turned out inside-out; `outward(p)` gives a point's outward direction. */
export function faceOutward(g, outward) {
  const p = g.attributes.position;
  const n = g.attributes.normal;
  let score = 0;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (let i = 0; i < p.count; i += Math.max(1, Math.floor(p.count / 200))) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(n, i);
    score += b.dot(outward(a));
  }
  if (score < 0) {
    const idx = g.index.array;
    for (let i = 0; i < idx.length; i += 3) {
      const t = idx[i + 1];
      idx[i + 1] = idx[i + 2];
      idx[i + 2] = t;
    }
    for (let i = 0; i < n.array.length; i++) n.array[i] = -n.array[i];
  }
  return g;
}

/** Open polyline in the xz plane with rounded corners. pts: [[x, z], ...] */
export function roundedPolyline(pts, radius, step = 0.02) {
  const out = [];
  const P = pts.map(([x, z]) => new THREE.Vector2(x, z));
  out.push(P[0].clone());
  for (let i = 1; i < P.length - 1; i++) {
    const a = P[i - 1];
    const b = P[i];
    const c = P[i + 1];
    const d1 = a.clone().sub(b).normalize();
    const d2 = c.clone().sub(b).normalize();
    const half = Math.acos(THREE.MathUtils.clamp(d1.dot(d2), -1, 1)) / 2;
    const cut = radius / Math.tan(half);
    const start = b.clone().addScaledVector(d1, cut);
    const end = b.clone().addScaledVector(d2, cut);
    const centre = b.clone().addScaledVector(d1.clone().add(d2).normalize(), radius / Math.sin(half));
    const a0 = Math.atan2(start.y - centre.y, start.x - centre.x);
    let a1 = Math.atan2(end.y - centre.y, end.x - centre.x);
    let da = a1 - a0;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    const n = Math.max(3, Math.ceil((Math.abs(da) * radius) / step));
    for (let k = 0; k <= n; k++) {
      const ang = a0 + (da * k) / n;
      out.push(new THREE.Vector2(centre.x + Math.cos(ang) * radius, centre.y + Math.sin(ang) * radius));
    }
  }
  out.push(P[P.length - 1].clone());
  // subdivide the straight runs so that later bending stays smooth
  const dense = [out[0]];
  for (let i = 1; i < out.length; i++) {
    const a = out[i - 1];
    const b = out[i];
    const n = Math.max(1, Math.ceil(a.distanceTo(b) / (step * 3)));
    for (let k = 1; k <= n; k++) dense.push(a.clone().lerp(b, k / n));
  }
  return dense;
}

/**
 * Skin a surface over a list of rings (each an array of Vector3 of equal length).
 */
export function loft(rings, { closedRing = false, creaseAngle = 40 } = {}) {
  const n = rings[0].length;
  const pos = [];
  const uv = [];
  rings.forEach((ring, i) => {
    ring.forEach((p, j) => {
      pos.push(p.x, p.y, p.z);
      uv.push(i / (rings.length - 1), j / (n - 1));
    });
  });
  const idx = [];
  const nj = closedRing ? n : n - 1;
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < nj; j++) {
      const j2 = (j + 1) % n;
      const a = i * n + j;
      const b = (i + 1) * n + j;
      const c = (i + 1) * n + j2;
      const d = i * n + j2;
      idx.push(a, b, d, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return creased(g, creaseAngle);
}
