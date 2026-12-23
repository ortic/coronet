// Wires: the strands of the fences and the lines on their poles.
//
// A wire is thinner than a pixel from a few metres away. Drawn as the thin tube it is, it breaks
// up into dashes wherever the picture has no multisampling, and sparkles when the camera moves.
// So wires are drawn as ribbons that turn to the eye and never get narrower than about a pixel and
// a third: beyond the distance where a wire would, it keeps that width on the screen and thins out
// in opacity instead. That is what a wire against the sky does in a photograph: a faint line, but
// one line.
import { THREE } from '../three.js';
import { extendMaterial } from '../render/extend.js';
import { SUN } from '../render/atmosphere.js';

const WIRE = {
  uniforms: {
    uWireHeight: { value: 720 }, // pixels from top to bottom of the picture being drawn
    uWireLight: { value: 0.8 }, // what a matt thing sends back of the day's light (wires are not lit one by one)
  },
  vertexPars: `
    attribute vec3 aTangent;
    attribute vec2 aWire; // x: which edge of the ribbon (-1, 1); y: the wire's radius in metres
    uniform float uWireHeight;
    varying float vWireAlpha;`,
  vertexMain: `
    {
      // (the wires are laid out in world coordinates: the mesh is never moved)
      vec3 toEye = cameraPosition - transformed;
      float wireDist = length( toEye );
      vec3 wireSide = cross( aTangent, toEye );
      wireSide /= max( length( wireSide ), 1e-5 );
      // the metres one pixel covers at this distance
      float wirePixel = wireDist * 2.0 / ( projectionMatrix[ 1 ][ 1 ] * uWireHeight );
      float wireRadius = max( aWire.y, 0.65 * wirePixel );
      vWireAlpha = aWire.y / wireRadius;
      transformed += wireSide * ( aWire.x * wireRadius );
    }`,
  fragmentPars: `
    uniform float uWireLight;
    varying float vWireAlpha;`,
  fragmentColor: `
    diffuseColor.rgb *= uWireLight;
    diffuseColor.a *= vWireAlpha;`,
};

/** Collects wires while the roadside is laid out, then makes one mesh of them all. */
export class Wires {
  constructor() {
    this.lines = [];
    this.points = 0;
  }

  /**
   * A wire through `pts` (Vector3, world coordinates).
   * @param r       its radius in metres
   * @param colour  [r, g, b], linear: what it looks like in daylight
   */
  add(pts, r, colour = [0.05, 0.05, 0.055]) {
    if (pts.length < 2) return;
    this.lines.push({ pts, r, colour });
    this.points += pts.length;
  }

  get triangles() {
    return (this.points - this.lines.length) * 2;
  }

  /** @returns a mesh of all the wires, or null if there are none */
  build() {
    if (!this.lines.length) return null;
    const n = this.points;
    const position = new Float32Array(n * 6);
    const tangent = new Float32Array(n * 6);
    const wire = new Float32Array(n * 4);
    const colour = new Float32Array(n * 6);
    const index = new Uint32Array((n - this.lines.length) * 6);
    const t = new THREE.Vector3();
    let v = 0; // vertex pairs written
    let i = 0;
    for (const { pts, r, colour: c } of this.lines) {
      for (let k = 0; k < pts.length; k++) {
        const p = pts[k];
        t.subVectors(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(k - 1, 0)]).normalize();
        for (let side = 0; side < 2; side++) {
          const o = v * 2 + side;
          position.set([p.x, p.y, p.z], o * 3);
          tangent.set([t.x, t.y, t.z], o * 3);
          wire.set([side * 2 - 1, r], o * 2);
          colour.set(c, o * 3);
        }
        if (k > 0) {
          const a = (v - 1) * 2;
          index.set([a, a + 1, a + 2, a + 2, a + 1, a + 3], i);
          i += 6;
        }
        v++;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    g.setAttribute('aTangent', new THREE.BufferAttribute(tangent, 3));
    g.setAttribute('aWire', new THREE.BufferAttribute(wire, 2));
    g.setAttribute('color', new THREE.BufferAttribute(colour, 3));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.computeBoundingSphere();
    const material = extendMaterial(
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        // the picture's alpha is left as it is: the pipeline keeps a note of its own there
        blending: THREE.CustomBlending,
        blendSrc: THREE.SrcAlphaFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
      }),
      WIRE,
      'wires',
    );
    const mesh = new THREE.Mesh(g, material);
    mesh.name = 'wires';
    mesh.renderOrder = -1; // before the car's glass and the dust: they lie in front of nearly all wires
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    const size = new THREE.Vector2();
    mesh.onBeforeRender = (renderer) => {
      const target = renderer.getRenderTarget();
      WIRE.uniforms.uWireHeight.value = target ? target.height : renderer.getDrawingBufferSize(size).y;
      WIRE.uniforms.uWireLight.value = (0.45 * SUN.intensity + 0.1 * (SUN.sky.r + SUN.sky.g + SUN.sky.b)) / Math.PI;
    };
    return mesh;
  }
}
