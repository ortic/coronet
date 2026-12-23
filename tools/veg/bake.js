// Draws the plant pictures the game ships with, from photographed leaves, needles and small plant
// models of polyhaven.com (CC0). Run by bake.mjs in a headless browser; pack.py then puts the
// pictures into the atlases under assets/veg/.
//
// Two kinds of picture come out of here, each as colour + coverage and as surface normals:
//
//   twigs and boughs   photographed leaves (or needle sprays) set on twigs that are grown here,
//                      seen square on. The trees of the game carry these as their foliage cards.
//   plants             the small polyhaven plant models, seen from the side, for the ground cover.
//
// Colours are written unlit; the game lights the cards itself with the normals stored beside them.
import { THREE } from '../../src/three.js';

const CACHE = '/veg-cache/';
const rad = (d) => (d * Math.PI) / 180;

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const renderer = new THREE.WebGLRenderer({ canvas: document.createElement('canvas'), antialias: false, alpha: true });
renderer.setPixelRatio(1);
renderer.setClearColor(0x000000, 0);

// --- pictures ------------------------------------------------------------------------------------

async function image(path) {
  const img = new Image();
  img.src = CACHE + path;
  await img.decode();
  return img;
}

function pixelsOf(img) {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, c.width, c.height);
}

const atlases = new Map();
/** Colour and coverage pictures as one texture (rows from the top, as glTF addresses them). */
async function atlas(diffuse, alpha, erase = []) {
  const key = `${diffuse}|${alpha}`;
  if (atlases.has(key)) return atlases.get(key);
  const d = pixelsOf(await image(diffuse));
  const data = new Uint8Array(d.data);
  if (alpha) {
    const a = pixelsOf(await image(alpha));
    if (a.width !== d.width) throw new Error(`size of ${alpha}`);
    for (let i = 0; i < d.width * d.height; i++) data[i * 4 + 3] = a.data[i * 4];
  }
  for (const [x0, y0, x1, y1] of erase) {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data[(y * d.width + x) * 4 + 3] = 0;
  }
  if (alpha) spreadColour(data, d.width, d.height);
  const t = new THREE.DataTexture(data, d.width, d.height, THREE.RGBAFormat);
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  const r = { texture: t, w: d.width, h: d.height };
  atlases.set(key, r);
  return r;
}

/**
 * The rim of a photographed leaf carries some of the backdrop it was photographed against, and what
 * lies outside its outline is whatever the atlas was padded with. Both show as a pale seam once the
 * picture is drawn small. So: take the colours well inside the outline as true and spread them
 * outwards, over the rim and beyond.
 */
function spreadColour(data, w, h, inset = 3, reach = 14) {
  // how deep inside its shape each pixel lies: 0 outside, 1 on the rim, up to inset + 1
  const depth = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) depth[i] = data[i * 4 + 3] > 200 ? 1 : 0;
  for (let level = 1; level <= inset; level++) {
    const deeper = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (depth[i] === level && depth[i - 1] >= level && depth[i + 1] >= level && depth[i - w] >= level && depth[i + w] >= level) deeper.push(i);
      }
    }
    for (const i of deeper) depth[i] = level + 1;
  }
  const around = (i) => [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1];
  const take = (i, from) => {
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (const j of around(i)) {
      if (from(j)) {
        r += data[j * 4];
        g += data[j * 4 + 1];
        b += data[j * 4 + 2];
        n++;
      }
    }
    if (!n) return false;
    data[i * 4] = r / n;
    data[i * 4 + 1] = g / n;
    data[i * 4 + 2] = b / n;
    return true;
  };
  // from the inside outwards: each ring takes the colour of the ring inside it (a shape too thin
  // to have that many rings keeps the colours of its middle)
  for (let level = inset; level >= 1; level--) {
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (depth[i] === level) take(i, (j) => depth[j] > level);
      }
    }
  }
  // and on over the surroundings
  let ok = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) ok[i] = depth[i] ? 1 : 0;
  for (let pass = 0; pass < reach; pass++) {
    const next = new Uint8Array(ok);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (!ok[i] && take(i, (j) => ok[j])) next[i] = 1;
      }
    }
    ok = next;
  }
}

const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
white.needsUpdate = true;

// --- materials: one shader, three outputs --------------------------------------------------------

const SHARED = { uMode: { value: 0 }, uDepth: { value: new THREE.Vector2(0, 1) }, uHeight: { value: new THREE.Vector2(0, 1) } };

/**
 * thin   how much light the thing lets through (leaves 1, wood and fruit 0); goes out with the normals
 * occl   how much darker the parts furthest from the viewer are drawn (things behind others get less sky)
 * low    how much darker the parts nearest the ground are drawn
 * sat    colour saturation, tint: colour factor
 */
function material(map, { thin = 1, occl = 0, low = 0, sat = 1, tint = [1, 1, 1], cut = 0.5 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...SHARED,
      uMap: { value: map },
      uThin: { value: thin },
      uOccl: { value: occl },
      uLow: { value: low },
      uSat: { value: sat },
      uTint: { value: new THREE.Vector3(...tint) },
      uCut: { value: cut },
    },
    side: THREE.DoubleSide,
    blending: THREE.NoBlending,
    vertexShader: `
      attribute vec3 color;
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vCol;
      varying float vDepth;
      varying float vH;
      void main() {
        vUv = uv;
        vN = normalMatrix * normal;
        vCol = color;
        vec4 mv = modelViewMatrix * vec4( position, 1.0 );
        vDepth = - mv.z;
        vH = ( modelMatrix * vec4( position, 1.0 ) ).y;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform int uMode;
      uniform vec2 uDepth;
      uniform vec2 uHeight;
      uniform float uThin;
      uniform float uOccl;
      uniform float uLow;
      uniform float uSat;
      uniform float uCut;
      uniform vec3 uTint;
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vCol;
      varying float vDepth;
      varying float vH;
      void main() {
        vec4 t = texture2D( uMap, vUv );
        if ( t.a < uCut ) discard;
        vec3 n = normalize( vN );
        if ( ! gl_FrontFacing ) n = - n;
        if ( n.z < 0.0 ) n = - n;
        float near = 1.0 - clamp( ( vDepth - uDepth.x ) / ( uDepth.y - uDepth.x ), 0.0, 1.0 );
        float high = clamp( ( vH - uHeight.x ) / ( uHeight.y - uHeight.x ), 0.0, 1.0 );
        if ( uMode == 0 ) {
          vec3 c = t.rgb * vCol * uTint;
          float l = dot( c, vec3( 0.3, 0.6, 0.1 ) );
          c = mix( vec3( l ), c, uSat );
          c *= mix( 1.0 - uOccl, 1.0, near ) * mix( 1.0 - uLow, 1.0, smoothstep( 0.0, 0.7, high ) );
          gl_FragColor = vec4( clamp( c, 0.0, 1.0 ), 1.0 );
        } else {
          gl_FragColor = vec4( n.xy * 0.5 + 0.5, uThin, 1.0 );
        }
      }`,
  });
}

// --- geometry ------------------------------------------------------------------------------------

class Mesher {
  constructor() {
    this.p = [];
    this.n = [];
    this.uv = [];
    this.c = [];
    this.i = [];
  }

  /** A grid of rows × cols points given as [x, y, z, u, v]; normals from the faces. */
  grid(points, rows, cols, colour) {
    const base = this.p.length / 3;
    const nrm = new Float32Array(points.length * 3);
    const tri = (a, b, c) => {
      const A = points[a];
      const B = points[b];
      const C = points[c];
      const ux = B[0] - A[0];
      const uy = B[1] - A[1];
      const uz = B[2] - A[2];
      const vx = C[0] - A[0];
      const vy = C[1] - A[1];
      const vz = C[2] - A[2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      for (const k of [a, b, c]) {
        nrm[k * 3] += nx;
        nrm[k * 3 + 1] += ny;
        nrm[k * 3 + 2] += nz;
      }
      this.i.push(base + a, base + b, base + c);
    };
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = r * cols + c;
        tri(a, a + 1, a + cols + 1);
        tri(a, a + cols + 1, a + cols);
      }
    }
    points.forEach((q, k) => {
      const l = Math.hypot(nrm[k * 3], nrm[k * 3 + 1], nrm[k * 3 + 2]) || 1;
      this.p.push(q[0], q[1], q[2]);
      this.n.push(nrm[k * 3] / l, nrm[k * 3 + 1] / l, nrm[k * 3 + 2] / l);
      this.uv.push(q[3], q[4]);
      this.c.push(colour[0], colour[1], colour[2]);
    });
  }

  mesh(mat) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    const m = new THREE.Mesh(g, mat);
    m.frustumCulled = false;
    return m;
  }
}

/**
 * One photographed leaf (or needle spray) on its stalk.
 *   spr      { box: [x0, y0, x1, y1], base: [x, y], tip: [x, y] } in pixels of the atlas
 *   at       where the stalk is fixed; dir: the way the leaf points, in the picture plane (0 = up, + = right)
 *   pitch    tips the leaf out of the picture plane, roll turns it about its own axis (radians)
 *   fold     how far the two halves stand up from the midrib, curl: how far the tip hangs
 *   widen    makes the leaf broader than it was photographed
 */
function leaf(M, A, spr, { at, dir, pitch = 0, roll = 0, length, fold = 0, curl = 0, colour = [1, 1, 1], mirror = false, widen = 1 }) {
  const [x0, y0, x1, y1] = spr.box;
  const ex0 = spr.tip[0] - spr.base[0];
  const ey0 = spr.tip[1] - spr.base[1];
  const sl = Math.hypot(ex0, ey0);
  const ay = [ex0 / sl, ey0 / sl]; // along the leaf, in atlas pixels
  const ax = [-ay[1], ay[0]];
  const s = length / sl;
  const cols = 4;
  const rows = 5;
  const sd = Math.sin(dir);
  const cd = Math.cos(dir);
  const sp = Math.sin(pitch);
  const cp = Math.cos(pitch);
  const sr = Math.sin(roll);
  const cr = Math.cos(roll);
  const pts = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const gx = x0 + ((x1 - x0) * c) / (cols - 1);
      const gy = y1 + ((y0 - y1) * r) / (rows - 1);
      const rx = gx - spr.base[0];
      const ry = gy - spr.base[1];
      let X = (rx * ax[0] + ry * ax[1]) * s * widen * (mirror ? -1 : 1);
      let Y = (rx * ay[0] + ry * ay[1]) * s;
      let Z = fold * Math.abs(X) - (curl * Y * Y) / length;
      // roll about the leaf's axis, pitch about the cross axis, then turn in the plane
      const X1 = X * cr + Z * sr;
      const Z1 = -X * sr + Z * cr;
      const Y2 = Y * cp - Z1 * sp;
      const Z2 = Y * sp + Z1 * cp;
      X = X1 * cd + Y2 * sd;
      Y = -X1 * sd + Y2 * cd;
      Z = Z2;
      pts.push([at[0] + X, at[1] + Y, at[2] + Z, gx / A.w, gy / A.h]);
    }
  }
  // keep the faces counter-clockwise as seen from the front whatever the sprite's handedness
  M.grid(pts, rows, cols, colour);
}

/** A strip of wood along points [x, y, z, width], rounded by its normals. */
function wood(M, pts, colour) {
  if (pts.length < 2) return;
  const out = [];
  for (let k = 0; k < pts.length; k++) {
    const a = pts[Math.max(k - 1, 0)];
    const b = pts[Math.min(k + 1, pts.length - 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    const px = -dy / l;
    const py = dx / l;
    const w = pts[k][3] / 2;
    for (const e of [-1, 0, 1]) out.push([pts[k][0] + px * w * e, pts[k][1] + py * w * e, pts[k][2] + (e === 0 ? w * 0.9 : 0), 0.5, 0.5]);
  }
  M.grid(out, pts.length, 3, colour);
}

/**
 * Grow a shoot in the picture plane: wood, leaves to both sides, side shoots while `level` > 0.
 * P: see the recipes below.
 */
function shoot(G, P, rand, x, y, z, ang, len, level, width) {
  const ds = 0.01;
  const n = Math.max(3, Math.round(len / ds));
  let side = rand() < 0.5 ? 1 : -1;
  let lside = rand() < 0.5 ? 1 : -1;
  let s = 0;
  let nextSide = P.sideGap * (P.sideStart ?? 0.8) * (0.7 + 0.6 * rand());
  let nextLeaf = P.leafGap * (level > 0 ? P.bare ?? 2 : 0.6) * (0.6 + 0.8 * rand());
  const bend = (rand() - 0.5) * 2 * rad(P.bend ?? 14);
  const pts = [];
  const pick = () => {
    let r = rand() * P.sprites.reduce((a, b) => a + (b.weight ?? 1), 0);
    for (const sp of P.sprites) {
      r -= sp.weight ?? 1;
      if (r <= 0) return sp;
    }
    return P.sprites[0];
  };
  const tintOf = () => {
    const v = 1 + (rand() - 0.5) * 2 * (P.vary ?? 0.12);
    const j = (rand() - 0.5) * 2 * (P.hue ?? 0.08);
    return [P.tint[0] * v * (1 + j), P.tint[1] * v, P.tint[2] * v * (1 - j * 1.5)];
  };
  const put = (t, a, scale = 1) => {
    const L = (P.leaf[0] + rand() * (P.leaf[1] - P.leaf[0])) * (1 - (P.taper ?? 0.25) * t) * scale;
    leaf(G.leaves, G.atlas, pick(), {
      at: [x, y, z + (rand() - 0.5) * (P.zSpread ?? 0.03)],
      dir: a,
      pitch: rad((P.pitchBias ?? 0) + (rand() - 0.5) * 2 * (P.pitch ?? 25)),
      roll: rad((rand() - 0.5) * 2 * (P.roll ?? 25)),
      length: L,
      fold: (P.fold ?? 0.15) * (0.4 + 1.2 * rand()),
      curl: (P.curl ?? 0.25) * rand(),
      colour: tintOf(),
      mirror: rand() < 0.5,
      widen: P.widen ?? 1,
    });
  };
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push([x, y, z, width * (1 - 0.7 * t)]);
    if (i === n) break;
    ang += bend / n + (rand() - 0.5) * rad(P.wobble ?? 2.5);
    x += Math.sin(ang) * ds;
    y += Math.cos(ang) * ds;
    s += ds;
    if (level > 0 && s >= nextSide && t < (P.sideEnd ?? 0.88)) {
      const a = ang + side * rad(P.sideAngle[0] + rand() * (P.sideAngle[1] - P.sideAngle[0]));
      const l = len * P.sideLen * (1 - (P.sideTaper ?? 0.6) * t) * (0.7 + 0.6 * rand());
      shoot(G, P, rand, x, y, z + (rand() - 0.5) * (P.zSpread ?? 0.03), a, l, level - 1, width * (1 - 0.7 * t) * 0.65);
      side = -side;
      nextSide += P.sideGap * (0.7 + 0.6 * rand()) * (level > 1 ? P.sideGap2 ?? 1 : 1);
    }
    if (s >= nextLeaf) {
      const count = 1 + Math.floor(rand() * (P.cluster ?? 1));
      for (let k = 0; k < count; k++) {
        const a = ang + lside * rad(P.leafAngle[0] + rand() * (P.leafAngle[1] - P.leafAngle[0])) * (k === 0 ? 1 : 0.3 + rand());
        put(t, a);
        if (P.pairs) put(t, ang - lside * rad(P.leafAngle[0] + rand() * (P.leafAngle[1] - P.leafAngle[0])));
      }
      if (P.top && rand() < P.top) put(t, ang + (rand() - 0.5) * 0.5, 0.8);
      lside = -lside;
      nextLeaf += P.leafGap * (0.75 + 0.5 * rand());
    }
  }
  put(1, ang + (rand() - 0.5) * 0.3, P.endScale ?? 1);
  if (P.fruit && level === 0 && rand() < P.fruit.chance) {
    const k = Math.floor(rand() * (n - 2)) + 1;
    fruit(G, P.fruit, rand, pts[k]);
  }
  wood(G.wood, pts, P.woodColour);
}

/** An apple hanging from a twig: a small ball. */
function fruit(G, F, rand, at) {
  const r = F.size * (0.8 + 0.4 * rand());
  const c = [at[0] + (rand() - 0.5) * 0.03, at[1] - r * 0.6, at[2] + (rand() - 0.2) * 0.03];
  const rows = 7;
  const cols = 9;
  const pts = [];
  const blush = rand();
  for (let i = 0; i < rows; i++) {
    const th = (i / (rows - 1)) * Math.PI;
    for (let j = 0; j < cols; j++) {
      const ph = (j / (cols - 1)) * Math.PI * 2;
      pts.push([c[0] + r * Math.sin(th) * Math.cos(ph), c[1] + r * Math.cos(th), c[2] + r * Math.sin(th) * Math.sin(ph), 0.5, 0.5]);
    }
  }
  const col = [F.colour[0] * (0.85 + 0.3 * blush), F.colour[1] * (1.25 - 0.5 * blush), F.colour[2]];
  G.fruit.grid(pts, rows, cols, col);
}

// --- drawing a card ------------------------------------------------------------------------------

const scene = new THREE.Scene();

/**
 * Draw what is in `scene` as seen along -toward. Returns the two pictures and where they sit:
 *   meta { w, h, ppm (pixels per metre), ox, oy (the pivot, metres from the lower left corner) }
 */
async function shot({ right = [1, 0, 0], up = [0, 1, 0], toward = [0, 0, 1], ppm, pivot = [0, 0, 0], margin = 0.012, clipBelow = null, symmetric = false }) {
  const R = new THREE.Vector3(...right).normalize();
  const U = new THREE.Vector3(...up).normalize();
  const T = new THREE.Vector3(...toward).normalize();
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  let loH = Infinity;
  let hiH = -Infinity;
  const v = new THREE.Vector3();
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const p = o.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
      loH = Math.min(loH, v.y);
      hiH = Math.max(hiH, v.y);
      const q = [v.dot(R), v.dot(U), v.dot(T)];
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], q[k]);
        hi[k] = Math.max(hi[k], q[k]);
      }
    }
  });
  const P = new THREE.Vector3(...pivot);
  const px = P.dot(R);
  const py = P.dot(U);
  if (clipBelow !== null) lo[1] = Math.max(lo[1], py - clipBelow);
  if (symmetric) {
    const e = Math.max(px - lo[0], hi[0] - px);
    lo[0] = px - e;
    hi[0] = px + e;
  }
  lo[0] -= margin;
  lo[1] -= margin;
  hi[0] += margin;
  hi[1] += margin;
  const w = Math.min(4096, Math.ceil((hi[0] - lo[0]) * ppm));
  const h = Math.min(4096, Math.ceil((hi[1] - lo[1]) * ppm));
  const cam = new THREE.OrthographicCamera(lo[0], hi[0], hi[1], lo[1], 0.01, hi[2] - lo[2] + 2);
  // the camera's own axes are right, up and toward: its matrix is those three columns
  const m = new THREE.Matrix4().makeBasis(R, U, T);
  cam.quaternion.setFromRotationMatrix(m);
  cam.position.copy(T).multiplyScalar(hi[2] + 1);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  SHARED.uDepth.value.set(1, hi[2] - lo[2] + 1);
  SHARED.uHeight.value.set(Math.max(loH, 0), hiH);
  const rt = new THREE.WebGLRenderTarget(w, h, { samples: 4, depthBuffer: true });
  const read = (mode) => {
    SHARED.uMode.value = mode;
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, cam);
    const buf = new Uint8Array(w * h * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, w, h, buf);
    renderer.setRenderTarget(null);
    const flipped = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) flipped.set(buf.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    return flipped;
  };
  const c = read(0);
  const nrm = read(1);
  rt.dispose();
  const b64 = (bytes) =>
    new Promise((resolve) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result.slice(fr.result.indexOf(',') + 1));
      fr.readAsDataURL(new Blob([bytes]));
    });
  return { meta: { w, h, ppm, ox: px - lo[0], oy: py - lo[1] }, c: await b64(c), n: await b64(nrm) };
}

function clearScene() {
  for (const o of [...scene.children]) {
    scene.remove(o);
    o.geometry?.dispose();
  }
}

// --- the photographed leaves ---------------------------------------------------------------------

// box, stalk end and tip of each leaf in the 2k atlas (see sprites.py)
const HEART = {
  diffuse: 'shrub_03/textures/shrub_03_diff_2k.jpg',
  alpha: 'shrub_03/shrub_03_alpha_2k.png',
  sprites: [
    { box: [62, 630, 638, 1331], base: [389, 1325], tip: [340, 636] },
    { box: [978, 1230, 1534, 1937], base: [1278, 1931], tip: [1208, 1236] },
    { box: [110, 76, 542, 623], base: [343, 617], tip: [287, 82], weight: 0.35 },
    { box: [102, 1374, 496, 1858], base: [402, 1852], tip: [230, 1380], weight: 0.35 },
    { box: [650, 241, 1048, 721], base: [915, 715], tip: [778, 247] },
  ],
};
const OVAL = {
  diffuse: 'shrub_04/textures/shrub_04_diff_2k.jpg',
  alpha: 'shrub_04/shrub_04_alpha_2k.png',
  sprites: [
    { box: [482, 1307, 672, 1880], base: [614, 1874], tip: [585, 1313] },
    { box: [770, 1427, 980, 1903], base: [926, 1897], tip: [862, 1433] },
    { box: [1084, 151, 1250, 673], base: [1172, 667], tip: [1120, 157] },
    { box: [268, 199, 458, 660], base: [278, 654], tip: [435, 205] },
    { box: [1130, 1396, 1302, 1807], base: [1252, 1801], tip: [1172, 1402] },
    { box: [1246, 786, 1418, 1197], base: [1368, 1191], tip: [1287, 792], weight: 0.3 },
  ],
};
const NEEDLES = {
  diffuse: 'fir_tree_01/fir_tree_01_twig_diff_2k.jpg',
  alpha: 'fir_tree_01/fir_tree_01_twig_alpha_2k.png',
  erase: [[1840, 1463, 2048, 1760]], // a stick that reaches into the box of a spray
  sprites: [
    { box: [626, 814, 1320, 1593], base: [988, 1587], tip: [1015, 820] },
    { box: [1300, 920, 1950, 1705], base: [1617, 1696], tip: [1722, 926] },
    { box: [1338, 100, 1920, 760], base: [1655, 754], tip: [1711, 106] },
    { box: [388, 90, 852, 643], base: [626, 637], tip: [592, 96] },
    { box: [1012, 526, 1292, 823], base: [1108, 817], tip: [1043, 532], weight: 0.6 },
    { box: [1106, 196, 1206, 473], base: [1144, 467], tip: [1122, 202], weight: 0.6 },
  ],
};

// How each kind of twig grows. Lengths in metres, angles in degrees.
//   leaf        length of a leaf from stalk end to tip, least and most
//   leafGap     distance between leaves along a shoot; leafAngle: how far they stand off it
//   sideGap     distance between side shoots; sideLen: their length as a share of the parent's
const RECIPES = {
  lime: {
    source: HEART,
    tint: [0.62, 0.8, 0.62],
    sat: 0.92,
    woodColour: [0.3, 0.24, 0.17],
    leaf: [0.085, 0.125],
    leafGap: 0.04,
    leafAngle: [50, 80],
    pitch: 26,
    roll: 30,
    fold: 0.1,
    curl: 0.3,
    sideGap: 0.075,
    sideAngle: [38, 58],
    sideLen: 0.5,
    zSpread: 0.035,
    bend: 18,
  },
  beech: {
    source: OVAL,
    tint: [0.78, 1.0, 0.6],
    sat: 1.15,
    woodColour: [0.3, 0.27, 0.24],
    leaf: [0.075, 0.105],
    leafGap: 0.034,
    leafAngle: [48, 64],
    pitch: 14,
    roll: 16,
    fold: 0.12,
    curl: 0.12,
    sideGap: 0.07,
    sideAngle: [32, 46],
    sideLen: 0.55,
    zSpread: 0.02,
    bend: 10,
    widen: 1.5,
  },
  apple: {
    source: OVAL,
    tint: [0.66, 0.88, 0.56],
    sat: 1.0,
    woodColour: [0.26, 0.2, 0.16],
    leaf: [0.07, 0.1],
    leafGap: 0.03,
    leafAngle: [35, 75],
    cluster: 2,
    top: 0.35,
    pitch: 34,
    roll: 38,
    fold: 0.2,
    curl: 0.25,
    sideGap: 0.09,
    sideAngle: [35, 65],
    sideLen: 0.42,
    zSpread: 0.045,
    bend: 26,
    widen: 1.45,
    fruit: { chance: 0.3, size: 0.034, colour: [0.72, 0.36, 0.16] },
  },
  hazel: {
    source: HEART,
    tint: [0.5, 0.74, 0.46],
    sat: 0.95,
    woodColour: [0.28, 0.22, 0.17],
    leaf: [0.08, 0.115],
    leafGap: 0.05,
    leafAngle: [45, 80],
    pitch: 30,
    roll: 30,
    fold: 0.14,
    curl: 0.3,
    sideGap: 0.1,
    sideAngle: [35, 60],
    sideLen: 0.5,
    zSpread: 0.04,
    bend: 22,
  },
  spruce: {
    source: NEEDLES,
    tint: [0.62, 0.74, 0.62],
    sat: 0.85,
    vary: 0.1,
    hue: 0.04,
    woodColour: [0.3, 0.2, 0.12],
    leaf: [0.15, 0.24],
    leafGap: 0.036,
    leafAngle: [38, 56],
    top: 0.55,
    pitch: 12,
    roll: 14,
    fold: 0,
    curl: 0.1,
    taper: 0.45,
    sideGap: 0.085,
    sideAngle: [48, 62],
    sideLen: 0.42,
    sideTaper: 0.8,
    zSpread: 0.025,
    bend: 6,
    wobble: 1,
    bare: 1,
  },
};

async function growCard(P, seed, { length, level, ppm, width = 0.006, hang = false }) {
  clearScene();
  const A = await atlas(P.source.diffuse, P.source.alpha, P.source.erase);
  const G = { atlas: A, leaves: new Mesher(), wood: new Mesher(), fruit: new Mesher() };
  const rand = rng(seed);
  const Q = { ...P, sprites: P.source.sprites };
  if (hang) {
    // a bough seen from the side: the branch runs along the top, its sprays hang from it
    Q.leafAngle = [70, 110];
    Q.pairs = false;
    hangingShoot(G, Q, rand, length, width);
  } else {
    shoot(G, Q, rand, 0, 0, 0, (rand() - 0.5) * 0.12, length, level, width);
  }
  scene.add(G.leaves.mesh(material(A.texture, { thin: 1, sat: P.sat ?? 1 })));
  scene.add(G.wood.mesh(material(white, { thin: 0 })));
  if (G.fruit.p.length) scene.add(G.fruit.mesh(material(white, { thin: 0 })));
  const r = await shot({ ppm, pivot: [0, 0, 0] });
  r.meta.note = `${G.leaves.i.length / 3 / 24} leaves`;
  return r;
}

/** The side view of a conifer bough: sprays hanging from a branch that runs to the right. */
function hangingShoot(G, P, rand, length, width) {
  const ds = 0.01;
  const n = Math.round(length / ds);
  let x = 0;
  let y = 0;
  let ang = rad(90);
  const pts = [];
  let next = 0.05;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push([x, y, 0, width * (1 - 0.7 * t)]);
    ang += (rand() - 0.5) * rad(1.2) - rad(10) / n;
    x += Math.sin(ang) * ds;
    y += Math.cos(ang) * ds;
    if (i * ds >= next) {
      // a hanging branchlet, itself set with sprays
      const hl = length * (0.16 + 0.3 * Math.sin(Math.PI * Math.min(t * 1.15, 1)) + 0.06 * rand());
      shoot(G, { ...P, leafAngle: [35, 60], bend: 18, sideGap: 0.09, sideLen: 0.5, sideAngle: [20, 40] }, rand, x, y, (rand() - 0.5) * 0.05, rad(180 + (rand() - 0.5) * 34), hl, 1, width * 0.5);
      next += 0.05 + 0.05 * rand();
    }
  }
  wood(G.wood, pts, P.woodColour);
}

// --- the plant models ----------------------------------------------------------------------------

const models = new Map();
async function gltf(asset, file) {
  if (models.has(asset)) return models.get(asset);
  const base = `${CACHE}${asset}/`;
  const g = await (await fetch(base + file)).json();
  const bin = await (await fetch(base + g.buffers[0].uri)).arrayBuffer();
  const sizes = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const kinds = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array, 5121: Uint8Array };
  const acc = (i) => {
    const a = g.accessors[i];
    const bv = g.bufferViews[a.bufferView];
    const n = sizes[a.type];
    const T = kinds[a.componentType];
    const off = (bv.byteOffset || 0) + (a.byteOffset || 0);
    if (bv.byteStride && bv.byteStride !== n * T.BYTES_PER_ELEMENT) throw new Error('interleaved buffers are not handled');
    return { array: new T(bin.slice(off, off + a.count * n * T.BYTES_PER_ELEMENT)), n };
  };
  const nodes = {};
  for (const node of g.nodes) {
    if (node.mesh === undefined) continue;
    const parts = g.meshes[node.mesh].primitives.map((p) => {
      const geo = new THREE.BufferGeometry();
      const pos = acc(p.attributes.POSITION);
      geo.setAttribute('position', new THREE.BufferAttribute(pos.array, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(acc(p.attributes.NORMAL).array, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(acc(p.attributes.TEXCOORD_0).array, 2));
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.array.length).fill(1), 3));
      geo.setIndex(new THREE.BufferAttribute(acc(p.indices).array, 1));
      return geo;
    });
    nodes[node.name] = parts;
  }
  models.set(asset, nodes);
  return nodes;
}

/**
 * Plant models from the side.
 *   parts  [{ asset, node, x, z, turn, scale, alpha, tint }]: which model stands where
 *   el     how far above the horizon the viewer stands (degrees), az: from which side
 */
async function plantCard({ parts, el = 12, az = 0, ppm, sat = 1, tint = [1, 1, 1], occl = 0.3, low = 0.35, cut = 0.55, clipBelow = 0.01, thin = 1 }) {
  clearScene();
  let tris = 0;
  const mats = new Map();
  for (const part of parts) {
    const { asset, node, x = 0, z = 0, turn = 0, scale = 1 } = part;
    const nodes = await gltf(asset, `${asset}_2k.gltf`);
    const key = `${asset}|${part.tint || ''}|${part.diffuse || ''}`;
    if (!mats.has(key)) {
      const A = await atlas(part.diffuse || `${asset}/textures/${asset}_diff_2k.jpg`, part.alpha || `${asset}/${asset}_alpha_2k.png`);
      const t = part.tint || [1, 1, 1];
      mats.set(key, material(A.texture, { thin, occl, low, sat, tint: [tint[0] * t[0], tint[1] * t[1], tint[2] * t[2]], cut }));
    }
    if (!nodes[node]) throw new Error(`no node ${node} in ${asset}: ${Object.keys(nodes).join(' ')}`);
    for (const geo of nodes[node]) {
      const m = new THREE.Mesh(geo, mats.get(key));
      m.position.set(x, 0, z);
      m.rotation.y = turn;
      m.scale.setScalar(scale);
      m.frustumCulled = false;
      scene.add(m);
      tris += geo.index.count / 3;
    }
  }
  const e = rad(el);
  const a = rad(az);
  const r = await shot({
    right: [Math.cos(a), 0, -Math.sin(a)],
    up: [-Math.sin(e) * Math.sin(a), Math.cos(e), -Math.sin(e) * Math.cos(a)],
    toward: [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)],
    ppm,
    clipBelow,
  });
  for (const o of [...scene.children]) scene.remove(o); // the models' geometry is kept for other views
  r.meta.note = `${tris} triangles`;
  return r;
}

/** Many plants side by side: a strip of meadow, a patch of clover. `pick(rand)` returns a part without its place. */
function strip(seed, { width, depth, count, pick, ...view }) {
  const rand = rng(seed);
  const parts = [];
  for (let i = 0; i < count; i++) {
    // thinner towards both ends, so that the card has no cut edges
    const u = (i + 0.5) / count + (rand() - 0.5) / count;
    const x = (u - 0.5) * width;
    const part = pick(rand, Math.abs(u - 0.5) * 2);
    if (!part) continue;
    parts.push({ ...part, x: x + (part.x || 0), z: (rand() - 0.5) * depth, turn: rand() * Math.PI * 2 });
  }
  return plantCard({ parts, ...view });
}

// cut straw and dry blades (the "dry" colours of the grass model)
const STRAW = {
  diffuse: 'grass_medium_02/grass_medium_02_dry_diff_2k.jpg',
  alpha: 'grass_medium_02/grass_medium_02_alpha_2k.png',
  stalks: [{ box: [1626, 532, 1744, 1268], base: [1650, 1262], tip: [1724, 540] }],
  blades: [
    { box: [736, 472, 834, 1488], base: [752, 1482], tip: [808, 480] },
    { box: [576, 1876, 1594, 1984], base: [1588, 1946], tip: [582, 1950] },
    { box: [1372, 344, 1700, 1836], base: [1404, 1826], tip: [1392, 500] },
  ],
};

/** Stubble: the cut stalks of one stretch of a drill row, with a little straw lying about. */
async function stubbleCard(seed, { width, stalks, ppm, lying = 2 }) {
  clearScene();
  const A = await atlas(STRAW.diffuse, STRAW.alpha);
  const M = new Mesher();
  const rand = rng(seed);
  for (let i = 0; i < stalks; i++) {
    const x = (rand() - 0.5) * width * (0.5 + 0.5 * rand());
    const v = 0.8 + 0.35 * rand();
    leaf(M, A, STRAW.stalks[0], {
      at: [x, -0.004, (rand() - 0.5) * 0.04],
      dir: rad((rand() - 0.5) * 26),
      pitch: rad((rand() - 0.5) * 36),
      roll: rad((rand() - 0.5) * 120),
      length: (0.105 + 0.04 * rand()) * (rand() < 0.12 ? 0.6 : 1),
      fold: 0.5,
      colour: [v, v * (0.97 + 0.05 * rand()), v * (0.86 + 0.1 * rand())],
      mirror: rand() < 0.5,
      widen: 0.8,
    });
  }
  for (let i = 0; i < lying; i++) {
    const side = rand() < 0.5 ? 1 : -1;
    const v = 0.85 + 0.25 * rand();
    const pale = rand() < 0.7;
    leaf(M, A, pale ? STRAW.stalks[0] : STRAW.blades[0], {
      at: [(rand() - 0.5) * width * 0.8, 0.004 + 0.014 * rand(), (rand() - 0.5) * 0.04],
      dir: rad(side * (70 + rand() * 30)),
      pitch: rad((rand() - 0.5) * 30),
      roll: rad((rand() - 0.5) * 60),
      length: 0.1 + 0.16 * rand(),
      colour: pale ? [v * 0.9, v * 0.86, v * 0.74] : [v * 1.5, v * 1.4, v * 1.2],
      mirror: rand() < 0.5,
      widen: pale ? 0.7 : 1,
    });
  }
  scene.add(M.mesh(material(A.texture, { thin: 0.4, low: 0.3, cut: 0.5 })));
  const r = await shot({ ppm, pivot: [0, 0, 0], clipBelow: 0.004 });
  r.meta.note = `${stalks} stalks`;
  return r;
}

// --- what to draw --------------------------------------------------------------------------------

const JOBS = {};
const twig = (name, recipe, seed, opts) => {
  JOBS[name] = () => growCard(RECIPES[recipe], seed, opts);
};
for (const [name, len, lenBough] of [
  ['lime', 0.62, 1.7],
  ['beech', 0.66, 1.8],
  ['apple', 0.5, 1.3],
]) {
  twig(`${name}_twig1`, name, 11, { length: len, level: 1, ppm: 1400 });
  twig(`${name}_twig2`, name, 23, { length: len * 0.9, level: 1, ppm: 1400 });
  twig(`${name}_twig3`, name, 37, { length: len * 1.1, level: 1, ppm: 1400 });
  twig(`${name}_bough1`, name, 41, { length: lenBough, level: 2, ppm: 600, width: 0.014 });
  twig(`${name}_bough2`, name, 59, { length: lenBough * 0.9, level: 2, ppm: 600, width: 0.014 });
}
twig('spruce_twig1', 'spruce', 5, { length: 0.8, level: 1, ppm: 1100, width: 0.008 });
twig('spruce_twig2', 'spruce', 9, { length: 0.7, level: 1, ppm: 1100, width: 0.008 });
twig('spruce_bough1', 'spruce', 13, { length: 1.9, level: 2, ppm: 520, width: 0.016 });
twig('spruce_bough2', 'spruce', 21, { length: 1.7, level: 2, ppm: 520, width: 0.016 });
twig('spruce_hang1', 'spruce', 31, { length: 1.6, level: 1, ppm: 600, width: 0.014, hang: true });
twig('spruce_hang2', 'spruce', 47, { length: 1.3, level: 1, ppm: 600, width: 0.014, hang: true });

const plant = (name, asset, node, opts) => {
  JOBS[name] = () => plantCard({ parts: [{ asset, node, alpha: opts.alpha }], ...opts });
};
const G1 = 'grass_medium_01';
for (const v of ['small_a', 'small_b', 'mid_a', 'mid_b', 'mid_c', 'large_a', 'large_b', 'large_c', 'tall_a', 'tall_b', 'tall_c']) {
  plant(`grass_${v}`, G1, `${G1}_${v}_LOD0`, { ppm: 2400, el: 8 });
}
for (const v of ['a', 'b', 'c', 'e']) plant(`dandelion_${v}`, 'dandelion_01', `dandelion_01_${v}_LOD0`, { ppm: 2800, el: 18 });
for (const v of ['a', 'c', 'd']) plant(`celandine_${v}`, 'celandine_01', `celandine_01_${v}_LOD0`, { ppm: 2400, el: 18 });
for (const v of ['tall_a', 'tall_b']) plant(`nettle_${v}`, 'nettle_plant', `nettle_plant_${v}_LOD0`, { ppm: 4000, el: 8 });
for (const v of ['a', 'b']) plant(`dock_${v}`, 'weed_plant_02', `weed_plant_02_${v}_LOD0`, { ppm: 2400, el: 28 });
for (const v of ['a', 'b', 'c', 'd']) plant(`fern_${v}`, 'fern_02', `fern_02_${v}`, { ppm: 900, el: 16 });
for (const v of ['a', 'b']) plant(`herb_${v}`, 'shrub_03', `shrub_03_${v}`, { ppm: 2000, el: 8 });
for (const v of ['03', '05']) {
  plant(`periwinkle_${v}`, 'periwinkle_plant', `periwinkle_plant_${v}_LOD0`, { alpha: 'periwinkle_plant/periwinkle_plant_opacity_2k.png', ppm: 2000, el: 10 });
}
plant('heliophila', 'flower_heliophila', 'flower_heliophila_small', { ppm: 2000, el: 10 });

// strips of meadow for the middle distance: a row of tufts, some with seed heads and flowers
const tuft = (rand, scale = 1) => {
  const kinds = ['large_a', 'large_b', 'large_c', 'mid_a', 'mid_b', 'mid_c', 'small_a'];
  return { asset: G1, node: `${G1}_${kinds[Math.floor(rand() * kinds.length)]}_LOD0`, scale: scale * (0.9 + 0.5 * rand()) };
};
const stalk = (rand, scale = 1) => ({ asset: G1, node: `${G1}_tall_${'abc'[Math.floor(rand() * 3)]}_LOD0`, scale: scale * (0.9 + 0.4 * rand()) });
JOBS.sward_a = () => strip(3, { width: 1.15, depth: 0.3, count: 15, ppm: 900, el: 8, pick: (r, e) => (r() < e * e ? null : r() < 0.16 ? stalk(r) : tuft(r)) });
JOBS.sward_b = () => strip(8, { width: 1.15, depth: 0.3, count: 17, ppm: 900, el: 8, pick: (r, e) => (r() < e * e * e ? null : r() < 0.3 ? stalk(r, 1.15) : tuft(r, 1.1)) });
JOBS.sward_c = () =>
  strip(14, {
    width: 1.15,
    depth: 0.3,
    count: 15,
    ppm: 900,
    el: 8,
    pick: (r, e) => (r() < e * e ? null : r() < 0.2 ? { asset: 'dandelion_01', node: `dandelion_01_${'abc'[Math.floor(r() * 3)]}_LOD0`, scale: 1.15 } : tuft(r)),
  });
// the unmown fringe along roads, fences and field borders: the same grasses grown tall
JOBS.fringe_a = () => strip(21, { width: 1.1, depth: 0.25, count: 12, ppm: 700, el: 6, pick: (r, e) => (r() < e * e ? null : r() < 0.55 ? stalk(r, 2.1) : tuft(r, 1.9)) });
JOBS.fringe_b = () => strip(27, { width: 1.1, depth: 0.25, count: 11, ppm: 700, el: 6, pick: (r, e) => (r() < e * e ? null : r() < 0.7 ? stalk(r, 2.4) : tuft(r, 1.7)) });
// clover: the wood sorrel's three-fold leaves, close together
const SORREL = 'shrub_sorrel_01';
const cloverPatch = (seed, flowers) =>
  strip(seed, {
    width: 0.34,
    depth: 0.16,
    count: 16,
    ppm: 2600,
    el: 24,
    tint: [0.86, 1.0, 0.8],
    pick: (r) => ({ asset: SORREL, node: `${SORREL}_${r() < flowers ? 'ad'[Math.floor(r() * 2)] : 'bcef'[Math.floor(r() * 4)]}`, scale: 1.25 + 0.5 * r() }),
  });
JOBS.clover_a = () => cloverPatch(5, 0.12);
JOBS.clover_b = () => cloverPatch(9, 0.3);
JOBS.stubble_a = () => stubbleCard(3, { width: 0.2, stalks: 15, ppm: 2600 });
JOBS.stubble_b = () => stubbleCard(7, { width: 0.2, stalks: 12, ppm: 2600, lying: 3 });
JOBS.stubble_c = () => stubbleCard(12, { width: 0.2, stalks: 18, ppm: 2600, lying: 1 });
JOBS.stubble_row = () => stubbleCard(19, { width: 1.1, stalks: 80, ppm: 1000, lying: 7 });

window.bakeJobs = () => Object.keys(JOBS);
window.bake = (name) => JOBS[name]();
window.bakeNodes = async (asset, file) => Object.keys(await gltf(asset, file || `${asset}_2k.gltf`));
window.bakeReady = true;
