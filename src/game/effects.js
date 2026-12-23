// Traces the tires leave: black marks on the asphalt, smoke and dust in the air.
import { THREE } from '../three.js';
import { extendMaterial } from '../render/extend.js';
import { ATMOSPHERE_UNIFORMS, SUN, SUN_COLOUR, SUN_DIRECTION } from '../render/atmosphere.js';

const _l = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

export class SkidMarks {
  constructor(quads = 4000) {
    this.max = quads;
    this.next = 0;
    this.positions = new Float32Array(quads * 12);
    this.colours = new Float32Array(quads * 16);
    const normals = new Float32Array(quads * 12);
    for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
    const index = new Uint32Array(quads * 6);
    for (let i = 0; i < quads; i++) index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.colours, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    const material = extendMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.8,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
      {},
      'skid',
    );
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 1;
    this.wheels = [0, 1, 2, 3].map(() => ({ on: false, l: new THREE.Vector3(), r: new THREE.Vector3(), p: new THREE.Vector3(), a: 0 }));
  }

  /**
   * @param i         wheel
   * @param contact   where the tire touches (world)
   * @param normal    ground normal
   * @param travel    unit vector of the tire's motion over the ground
   * @param strength  0 = no mark
   * @param tone      grey level of the mark
   */
  track(i, contact, normal, travel, strength, tone = 0.03) {
    const w = this.wheels[i];
    if (strength <= 0.02) {
      w.on = false;
      return;
    }
    if (w.on) {
      const d = w.p.distanceTo(contact);
      if (d < 0.14) return;
      if (d > 3) w.on = false;
    }
    _l.crossVectors(normal, travel).normalize().multiplyScalar(0.098);
    _a.copy(contact).addScaledVector(normal, 0.018).add(_l);
    _b.copy(contact).addScaledVector(normal, 0.018).sub(_l);
    const alpha = Math.min(strength, 0.85);
    if (w.on) {
      const o = this.next * 12;
      const c = this.next * 16;
      const P = this.positions;
      const C = this.colours;
      P.set([w.l.x, w.l.y, w.l.z, w.r.x, w.r.y, w.r.z, _b.x, _b.y, _b.z, _a.x, _a.y, _a.z], o);
      C.set([tone, tone, tone, w.a, tone, tone, tone, w.a, tone, tone, tone, alpha, tone, tone, tone, alpha], c);
      this.next = (this.next + 1) % this.max;
      this.dirty = true;
    }
    w.l.copy(_a);
    w.r.copy(_b);
    w.p.copy(contact);
    w.a = alpha;
    w.on = true;
  }

  flush() {
    if (!this.dirty) return;
    this.dirty = false;
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.color.needsUpdate = true;
  }

  clear() {
    this.positions.fill(0);
    this.colours.fill(0);
    this.dirty = true;
    for (const w of this.wheels) w.on = false;
  }
}

// Smoke and dust: soft lumps that are thrown off the tyre, slow down in the air, then rise, swell and
// drift off with the breeze. Each is drawn as a ball of haze lit by the sun from its side and by the sky
// all round, with billows cut into it by a noise picture, so that a trail of them reads as one cloud.
export class Particles {
  constructor(max = 1100) {
    this.max = max;
    this.next = 0;
    this.time = 0;
    const g = new THREE.BufferGeometry();
    const attr = (n) => new THREE.BufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', attr(3));
    g.setAttribute('aVel', attr(3));
    g.setAttribute('aLife', attr(3)); // birth, life, size
    g.setAttribute('aColour', attr(4));
    this.geometry = g;
    for (let i = 0; i < max; i++) g.attributes.aLife.setXYZ(i, -100, 1, 0);
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uScale: { value: 600 },
        uNoise: ATMOSPHERE_UNIFORMS.uCloudNoise,
        uSunView: { value: new THREE.Vector3(0, 1, 0) },
        uSun: { value: new THREE.Vector3(1, 1, 1) },
        uSky: { value: new THREE.Vector3(0.4, 0.45, 0.6) },
        uWind: { value: new THREE.Vector3(0.7, 0, 0.45) },
      },
      vertexShader: `
        attribute vec3 aVel;
        attribute vec3 aLife;
        attribute vec4 aColour;
        uniform float uTime;
        uniform float uScale;
        uniform vec3 uWind;
        varying vec4 vColour;
        varying vec3 vSeed;
        void main() {
          float age = uTime - aLife.x;
          float k = clamp( age / aLife.y, 0.0, 1.0 );
          float seed = fract( sin( aLife.x * 91.7 + position.x * 13.1 + position.z * 7.7 ) * 43758.5 );
          // thrown off the tire, slowed by the air, then rising and carried along by the breeze
          vec3 p = position + aVel * ( 1.0 - exp( -age * 1.8 ) ) / 1.8;
          p.y += ( 0.35 + 0.5 * seed ) * age;
          p += uWind * age * smoothstep( 0.0, 0.8, age );
          p.xz += 0.22 * k * vec2( sin( age * 2.1 + seed * 40.0 ), cos( age * 1.7 + seed * 23.0 ) );
          vec4 mv = modelViewMatrix * vec4( p, 1.0 );
          gl_Position = projectionMatrix * mv;
          float size = aLife.z * ( 1.0 + 4.5 * sqrt( k ) );
          // measured against the picture at its near side: what stands inside the cloud is veiled by it
          vec4 front = projectionMatrix * vec4( mv.xy, min( mv.z + 0.3 * size, -0.3 ), 1.0 );
          gl_Position.z = front.z / front.w * gl_Position.w;
          gl_PointSize = ( age < 0.0 || k >= 1.0 ) ? 0.0 : min( uScale * size / max( -mv.z, 0.3 ), 1000.0 );
          vColour = vec4( aColour.rgb, aColour.a * ( 1.0 - k ) * ( 1.0 - k ) * smoothstep( 0.0, 0.08, k ) );
          vSeed = vec3( seed * 6.2831853, fract( seed * 17.0 ), fract( seed * 29.0 ) );
        }`,
      fragmentShader: `
        uniform sampler2D uNoise;
        uniform vec3 uSunView;
        uniform vec3 uSun;
        uniform vec3 uSky;
        varying vec4 vColour;
        varying vec3 vSeed;
        void main() {
          vec2 q = gl_PointCoord * 2.0 - 1.0;
          float r2 = dot( q, q );
          if ( r2 >= 1.0 ) discard;
          // billows: each lump takes its own piece of the noise, turned its own way
          float c = cos( vSeed.x ), s = sin( vSeed.x );
          vec2 uv = mat2( c, -s, s, c ) * q * 0.075 + vSeed.yz;
          vec3 n = texture2D( uNoise, uv ).rgb;
          float billow = smoothstep( 0.28, 0.72, n.r * 0.7 + n.g * 0.3 );
          float fall = 1.0 - r2;
          float a = smoothstep( 0.05, 0.95, fall * ( 0.25 + 1.3 * billow ) - 0.06 );
          // lit as a lumpy ball
          vec3 normal = normalize( vec3( q.x, -q.y, sqrt( fall ) ) + vec3( n.r - 0.5, n.g - 0.5, 0.0 ) * 1.2 );
          float lit = clamp( dot( normal, uSunView ) * 0.5 + 0.5, 0.0, 1.0 );
          vec3 light = uSun * ( 0.25 + 0.75 * lit ) + uSky * ( 0.6 + 0.4 * normal.y );
          a *= vColour.a;
          gl_FragColor = vec4( vColour.rgb * light * a, a );
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  /** @param r,g,b  what the stuff is made of (how much light it throws back); a: how dense the lump starts out */
  spawn(p, vx, vy, vz, life, size, r, g, b, a) {
    const i = this.next;
    this.next = (i + 1) % this.max;
    const at = this.geometry.attributes;
    at.position.setXYZ(i, p.x, p.y, p.z);
    at.aVel.setXYZ(i, vx, vy, vz);
    at.aLife.setXYZ(i, this.time, life, size);
    at.aColour.setXYZW(i, r, g, b, a);
    this.dirty = true;
  }

  update(dt, camera, viewportHeight) {
    this.time += dt;
    const u = this.material.uniforms;
    u.uTime.value = this.time;
    u.uScale.value = viewportHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
    // the light of the hour: sun and sky as a matt white surface would throw them back
    u.uSunView.value.copy(SUN_DIRECTION).transformDirection(camera.matrixWorldInverse);
    u.uSun.value.set(SUN_COLOUR.r, SUN_COLOUR.g, SUN_COLOUR.b).multiplyScalar(SUN.intensity / Math.PI);
    u.uSky.value.set(SUN.sky.r, SUN.sky.g, SUN.sky.b).multiplyScalar(1 / Math.PI);
    if (this.dirty) {
      this.dirty = false;
      const at = this.geometry.attributes;
      at.position.needsUpdate = at.aVel.needsUpdate = at.aLife.needsUpdate = at.aColour.needsUpdate = true;
    }
  }
}

// What each kind of ground throws up: [r, g, b] of its dust and how much of it there is.
const DUST = [
  null,
  [0.5, 0.44, 0.34, 0.5],
  [0.42, 0.4, 0.3, 0.25],
  [0.62, 0.52, 0.36, 0.7],
  [0.44, 0.34, 0.25, 0.8],
  [0.62, 0.6, 0.56, 1],
  [0.4, 0.33, 0.25, 0.5],
];

/** Ties the car's wheels to marks and particles. */
export class TireEffects {
  constructor(scene) {
    this.marks = new SkidMarks();
    this.particles = new Particles();
    scene.add(this.marks.mesh, this.particles.points);
    this.acc = [0, 0, 0, 0];
    this.haze = [0, 0, 0, 0];
    this.puff = 0;
    this.revs = 0;
  }

  /**
   * What comes out of the tailpipes: next to nothing from a warm engine that idles, a grey breath each time it is
   * opened up from low revs (the rich mixture of a big carburettor), gone as soon as the car's own wind takes it.
   * @param pipes  the ends of the pipes in the car's own measure, [x, y, z] each
   */
  exhaust(dt, vehicle, pipes, running) {
    const v = vehicle.velocity;
    const speed = Math.hypot(v.x, v.z);
    // how suddenly the engine is being asked for more: that, not the load itself, makes the smoke
    const rising = Math.max(0, (vehicle.rpm - this.revs) / Math.max(dt, 1e-3)) / 2500;
    this.revs = vehicle.rpm;
    if (!running || !pipes || speed > 24) return;
    const push = Math.min(1, rising) * (vehicle.throttle || 0);
    this.puff += dt * (1.6 + 22 * push) * (1 - speed / 24);
    while (this.puff >= 1) {
      this.puff -= 1;
      for (const pipe of pipes) {
        _a.set(pipe[0], pipe[1], pipe[2] - 0.04).applyQuaternion(vehicle.renderQuaternion).add(vehicle.renderPosition);
        _b.set((Math.random() - 0.5) * 0.25, 0.05 + Math.random() * 0.15, -(0.9 + push * 2.2 + Math.random() * 0.5)).applyQuaternion(vehicle.renderQuaternion);
        this.particles.spawn(_a, _b.x + v.x * 0.5, _b.y, _b.z + v.z * 0.5, 0.7 + Math.random() * 0.5 + push * 0.5, 0.045 + Math.random() * 0.02 + push * 0.03, 0.5, 0.5, 0.52, 0.035 + push * 0.1);
      }
    }
  }

  update(dt, vehicle, camera, viewportHeight) {
    const travel = _a;
    vehicle.wheels.forEach((w, i) => {
      if (!w.onGround) {
        this.marks.track(i, w.contact, w.normal, travel, 0);
        return;
      }
      // how the contact patch moves over the ground
      const v = vehicle.velocity;
      const speed = Math.hypot(v.x, v.z);
      if (speed > 0.5) travel.set(v.x / speed, 0, v.z / speed);
      else travel.set(0, 0, 1).applyQuaternion(vehicle.quaternion);
      const tv = new THREE.Vector3().copy(travel);
      const slipSpeed = Math.abs(w.omega * vehicle.R - w.vx) + Math.abs(Math.sin(w.slipAngle)) * speed;
      const asphalt = w.surface === 0;
      if (asphalt) {
        this.marks.track(i, w.contact, w.normal, tv, w.skid > 0.2 ? (w.skid - 0.2) * 1.1 : 0, 0.02);
        // a dry road is never quite clean: at speed the tires, the driven ones most, lift a breath of dust off it,
        // which the car's wake drags along for a moment before it is left behind
        if (speed > 14 && w.skid < 0.45) {
          this.haze[i] += dt * Math.min(16, (speed - 14) * 0.6) * (i >= 2 ? 1 : 0.4);
          while (this.haze[i] >= 1) {
            this.haze[i] -= 1;
            this.particles.spawn(
              w.contact,
              v.x * 0.8 + (Math.random() - 0.5) * 1.4,
              0.2 + Math.random() * 0.5,
              v.z * 0.8 + (Math.random() - 0.5) * 1.4,
              0.5 + Math.random() * 0.45,
              0.22 + Math.random() * 0.14,
              0.5,
              0.44,
              0.36,
              0.17,
            );
          }
        }
        // smoke off a tire that is sliding hard
        if (w.skid > 0.45 && slipSpeed > 3) {
          this.acc[i] += dt * Math.min(36, 9 * w.skid * slipSpeed * 0.4);
          while (this.acc[i] >= 1) {
            this.acc[i] -= 1;
            const back = -Math.sign(w.omega * vehicle.R - w.vx || 1) * 0.8;
            this.particles.spawn(
              w.contact,
              tv.x * back + (Math.random() - 0.5) * 1.0 + v.x * 0.25,
              0.7 + Math.random() * 0.9,
              tv.z * back + (Math.random() - 0.5) * 1.0 + v.z * 0.25,
              2.2 + Math.random() * 1.8,
              0.3 + Math.random() * 0.2,
              0.62,
              0.62,
              0.64,
              Math.min(0.36, 0.14 + w.skid * 0.12),
            );
          }
        }
      } else {
        const d = DUST[w.surface] || DUST[2];
        // ruts pressed into soft ground, darker where the tire digs
        this.marks.track(i, w.contact, w.normal, tv, speed > 1 ? Math.min(0.5, 0.2 + w.skid * 0.5) * (w.surface === 5 ? 0.45 : 0.75) : 0, w.surface === 5 ? 0.16 : 0.05);
        const amount = d[3] * (Math.min(speed, 40) * 0.5 + slipSpeed * 2.2);
        if (amount > 2) {
          this.acc[i] += dt * Math.min(30, amount * 0.6);
          while (this.acc[i] >= 1) {
            this.acc[i] -= 1;
            const k = 0.9 + Math.random() * 0.25;
            this.particles.spawn(
              w.contact,
              v.x * 0.3 - tv.x * slipSpeed * 0.15 + (Math.random() - 0.5) * 1.5,
              0.6 + Math.random() * 1.2 + slipSpeed * 0.05,
              v.z * 0.3 - tv.z * slipSpeed * 0.15 + (Math.random() - 0.5) * 1.5,
              1.8 + Math.random() * 1.8,
              0.3 + Math.random() * 0.22,
              d[0] * k * 1.15,
              d[1] * k * 1.15,
              d[2] * k * 1.15,
              Math.min(0.22, 0.05 + amount * 0.006),
            );
          }
        }
      }
    });
    this.marks.flush();
    this.particles.update(dt, camera, viewportHeight);
  }
}
