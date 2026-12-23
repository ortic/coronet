// Life in the air: buzzards turning in the thermals over the fields, and crows
// working the stubble. They are silhouettes against the sky, flown entirely by
// the vertex shader.
import { THREE } from '../three.js';
import { ATMOSPHERE_GLSL, ATMOSPHERE_UNIFORMS } from '../render/atmosphere.js';
import { rng } from './noise.js';

/**
 * A bird seen from below, wings spread: x across the wings (-0.5 .. 0.5), z forward, in wingspans.
 * `wing` runs from 0 at the body to 1 at the wing tip: it says how far a point follows the wing beat.
 */
function birdGeometry() {
  const pos = [];
  const wing = [];
  const tri = (a, b, c) => {
    for (const p of [a, b, c]) {
      pos.push(p[0], 0, p[1]);
      wing.push(p[2] || 0);
    }
  };
  const quad = (a, b, c, d) => {
    tri(a, b, c);
    tri(a, c, d);
  };
  // body and head
  quad([0, 0.17], [0.035, 0.09], [0, -0.13], [-0.035, 0.09]);
  // tail, fanned
  quad([0.025, -0.09], [0.085, -0.27], [0, -0.3], [0, -0.1]);
  quad([-0.025, -0.09], [0, -0.1], [0, -0.3], [-0.085, -0.27]);
  for (const s of [1, -1]) {
    // inner wing, hand, and the spread "fingers" at the tip
    quad([0.03 * s, 0.1, 0.02], [0.24 * s, 0.13, 0.48], [0.24 * s, -0.085, 0.48], [0.03 * s, -0.08, 0.02]);
    quad([0.24 * s, 0.13, 0.48], [0.43 * s, 0.085, 0.86], [0.41 * s, -0.07, 0.82], [0.24 * s, -0.085, 0.48]);
    tri([0.43 * s, 0.085, 0.86], [0.5 * s, 0.045, 1], [0.44 * s, 0.01, 0.88]);
    tri([0.44 * s, 0.01, 0.88], [0.49 * s, -0.02, 0.98], [0.43 * s, -0.035, 0.86]);
    tri([0.43 * s, -0.035, 0.86], [0.465 * s, -0.075, 0.93], [0.41 * s, -0.07, 0.82]);
    tri([0.43 * s, 0.085, 0.86], [0.44 * s, 0.01, 0.88], [0.41 * s, -0.07, 0.82]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('wing', new THREE.Float32BufferAttribute(wing, 1));
  return g;
}

const VERTEX = `
  attribute float wing;
  attribute vec4 aCentre;  // where it circles (x, height, z), radius
  attribute vec4 aFlight;  // turns per second (sign: which way round), phase, wingspan, wing beats per second (0: it soars)
  uniform float uTime;
  varying vec3 vWorld;
  varying float vShade;
  void main() {
    float phase = aFlight.y;
    float angle = phase + uTime * aFlight.x * 6.2831853;
    float turn = sign( aFlight.x );
    // the circle wanders and breathes, so that no two rounds are alike
    vec3 centre = aCentre.xyz + vec3( sin( uTime * 0.031 + phase * 2.0 ), 0.0, cos( uTime * 0.023 + phase ) ) * aCentre.w * 0.6;
    float radius = aCentre.w * ( 1.0 + 0.25 * sin( uTime * 0.11 + phase * 3.0 ) );
    vec3 at = centre + vec3( cos( angle ), 0.0, sin( angle ) ) * radius;
    at.y += sin( uTime * 0.17 + phase * 5.0 ) * aCentre.w * 0.12;
    vec3 fwd = vec3( - sin( angle ), 0.0, cos( angle ) ) * turn;
    vec3 right = vec3( - fwd.z, 0.0, fwd.x );
    // banked into the turn: the tighter the circle, the steeper
    float bank = turn * clamp( 9.0 / aCentre.w, 0.12, 0.5 );
    vec3 up = vec3( 0.0, cos( bank ), 0.0 ) + right * sin( bank );
    right = right * cos( bank ) - vec3( 0.0, sin( bank ), 0.0 );
    vec3 p = position;
    float beats = aFlight.w;
    if ( beats > 0.0 ) {
      // flap, with glides in between
      float gliding = smoothstep( 0.55, 0.8, sin( uTime * 0.37 + phase * 9.0 ) );
      float beat = sin( uTime * beats * 6.2831853 + phase * 7.0 ) * ( 1.0 - gliding );
      p.y += wing * wing * ( 0.34 * beat + 0.05 );
      p.x *= 1.0 - 0.16 * wing * abs( beat );
    } else {
      // soaring: wings held in a shallow V, their tips feeling the air
      p.y += wing * 0.07 + wing * wing * 0.03 * sin( uTime * 1.3 + phase * 4.0 );
    }
    float span = aFlight.z;
    vec3 world = at + ( right * p.x + up * p.y + fwd * p.z ) * span;
    vWorld = world;
    vShade = 0.75 + 0.5 * wing;
    gl_Position = projectionMatrix * viewMatrix * vec4( world, 1.0 );
  }`;

const FRAGMENT = `
  ${ATMOSPHERE_GLSL}
  uniform vec3 uLight;
  uniform float uHazeDensity;
  varying vec3 vWorld;
  varying float vShade;
  void main() {
    vec3 col = vec3( 0.05, 0.043, 0.036 ) * uLight * vShade;
    vec3 rel = vWorld - cameraPosition;
    float dist = length( rel );
    col = mix( col, hazeColor( rel / dist ), hazeAmount( dist, rel.y / dist, cameraPosition.y, uHazeDensity ) );
    gl_FragColor = vec4( col, 1.0 );
  }`;

export class Birds {
  /** @param world  the World (for the lie of the land and the road) */
  constructor(world) {
    const rand = rng(4711);
    const centre = [];
    const flight = [];
    const add = (x, z, height, radius, span, beats) => {
      centre.push(x, world.heightAt(x, z) + height, z, radius);
      const seconds = (2 * Math.PI * radius) / (beats ? 9.5 : 11.5); // a round at their flying speed (m/s)
      flight.push((rand() < 0.5 ? -1 : 1) / seconds, rand() * 6.283, span, beats);
    };
    const road = world.road;
    // pairs of buzzards over the open land beside the road, here and there along the lap
    for (let i = 0; i < 5; i++) {
      const p = road.pointAt((i + 0.35) * (road.length / 5), {});
      const side = i % 2 ? 1 : -1;
      const x = p.x + p.tz * side * (90 + rand() * 110);
      const z = p.z - p.tx * side * (90 + rand() * 110);
      const n = 1 + Math.round(rand() * 1.4);
      for (let k = 0; k < n; k++) add(x + (rand() - 0.5) * 40, z + (rand() - 0.5) * 40, 70 + rand() * 80, 38 + rand() * 40, 1.25, 0);
    }
    // crows low over the stubble across the road from the farm, and at two more places
    const start = road.pointAt(world.startS || 0, {});
    // (behind the car as it waits at the start, where the opening picture looks)
    const flocks = [[start.x - start.tz * 16 - start.tx * 115, start.z + start.tx * 16 - start.tz * 115, 10]];
    for (const f of [0.31, 0.68]) {
      const p = road.pointAt(f * road.length, {});
      flocks.push([p.x + p.tz * 60, p.z - p.tx * 60, 5]);
    }
    for (const [x, z, n] of flocks) {
      for (let k = 0; k < n; k++) add(x + (rand() - 0.5) * 60, z + (rand() - 0.5) * 60, 7 + rand() * 22, 12 + rand() * 22, 0.92, 3.2 + rand() * 0.8);
    }

    const geometry = new THREE.InstancedBufferGeometry().copy(birdGeometry());
    geometry.setAttribute('aCentre', new THREE.InstancedBufferAttribute(new Float32Array(centre), 4));
    geometry.setAttribute('aFlight', new THREE.InstancedBufferAttribute(new Float32Array(flight), 4));
    geometry.instanceCount = centre.length / 4;
    this.uniforms = {
      ...ATMOSPHERE_UNIFORMS,
      uTime: { value: 0 },
      uLight: { value: new THREE.Vector3(1, 1, 1) },
      uHazeDensity: { value: 0.00016 },
    };
    const material = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'birds';
    this.count = geometry.instanceCount;
  }

  /** `light`: what falls on them, sun and sky together (THREE.Vector3 or Color-like r, g, b). */
  setLight(r, g, b) {
    this.uniforms.uLight.value.set(r, g, b);
  }

  update(time) {
    this.uniforms.uTime.value = time;
  }
}
