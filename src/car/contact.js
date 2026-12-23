// The darkness under a car: little skylight finds its way beneath it. The sun's
// shadow is cast by the shadow map; this adds the soft gloom that anchors the
// car to the road.
import { THREE } from '../three.js';

const _c = new THREE.Vector3();

export class ContactShadow {
  constructor() {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    this.material = new THREE.ShaderMaterial({
      uniforms: { uStrength: { value: 0.62 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: `
        varying vec2 vUv;
        uniform float uStrength;
        void main() {
          // rounded outline of the car's plan, fading outwards
          vec2 h = vec2( 0.66, 0.84 );
          vec2 q = abs( vUv ) - h + 0.2;
          float d = min( max( q.x, q.y ), 0.0 ) + length( max( q, 0.0 ) ) - 0.2;
          float k = 1.0 - smoothstep( -0.22, 0.16, d );
          gl_FragColor = vec4( vec3( 1.0 - uStrength * k * k ), 1.0 );
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.SrcColorFactor,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.scale.set(3.1, 1, 6.7);
    this.mesh.renderOrder = 1;
    this.mesh.frustumCulled = false;
  }

  update(vehicle) {
    let n = 0;
    _c.set(0, 0, 0);
    let gap = 0;
    for (const w of vehicle.wheels) {
      if (!w.onGround) continue;
      _c.add(w.contact);
      n++;
    }
    if (n < 2) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;
    _c.multiplyScalar(1 / n);
    // centre it under the body rather than between whichever wheels happen to touch
    const p = vehicle.renderPosition;
    gap = Math.max(0, p.y - _c.y);
    this.mesh.position.set(p.x, _c.y + 0.03, p.z);
    this.mesh.quaternion.copy(vehicle.renderQuaternion);
    this.mesh.translateZ(-0.2);
    this.material.uniforms.uStrength.value = 0.62 * Math.max(0, 1 - gap * 1.6);
  }
}
