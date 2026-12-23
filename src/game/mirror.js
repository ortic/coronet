// What the interior mirror shows: the road behind the car, drawn once more from
// where the mirror hangs and laid onto its glass. Only worth the work while the
// view is the driver's own.
import { THREE } from '../three.js';

const ACROSS = 30; // degrees the mirror takes in from side to side

export class RearMirror {
  /**
   * @param car       the CarVisual: its body carries the mirror's eye, its nodes say where the glass hangs
   * @param material  the material of the glass; the picture becomes its map
   * @param width     pixels across the picture
   */
  constructor(renderer, scene, car, material, width = 512) {
    this.renderer = renderer;
    this.scene = scene;
    this.material = material;
    const node = (car.nodes && car.nodes.mirror) || { position: [0, 1.23, 0.44], aspect: 5 };
    this.aspect = node.aspect;
    const up = (2 * Math.atan(Math.tan((ACROSS * Math.PI) / 360) / this.aspect) * 180) / Math.PI;
    this.camera = new THREE.PerspectiveCamera(up, this.aspect, 0.08, 6000);
    this.camera.position.fromArray(node.position);
    // a camera looks down its own -z, which in the car is straight back; tipped a little towards the road
    this.camera.rotation.set(-0.035, 0, 0);
    car.body.add(this.camera);
    this.glass = car.body.getObjectByName('mirror_glass');
    this.target = null;
    this.frame = 0;
    this.every = 1;
    this.setSize(width);
  }

  /** Pixels across; `every` draws the picture only on every so-manieth call. */
  setSize(width, every = 1) {
    this.every = every;
    if (this.target && this.target.width === width) return;
    if (this.target) this.target.dispose();
    this.target = new THREE.WebGLRenderTarget(width, Math.max(8, Math.round(width / this.aspect)), { type: THREE.HalfFloatType, samples: 4, depthBuffer: true });
    this.target.texture.name = 'mirror';
    this.material.map = this.target.texture;
    this.material.needsUpdate = true;
    // until the first picture is taken: the grey of a sky
    const r = this.renderer;
    const current = r.getRenderTarget();
    const colour = r.getClearColor(new THREE.Color());
    const alpha = r.getClearAlpha();
    r.setRenderTarget(this.target);
    r.setClearColor(0x56606a, 1);
    r.clear();
    r.setClearColor(colour, alpha);
    r.setRenderTarget(current);
    this.frame = 0;
  }

  /** Take the picture. `hidden`: what is left out of it. */
  update(hidden = []) {
    if (this.frame++ % this.every) return;
    const r = this.renderer;
    // the glass cannot show itself, and may not be read while it is being drawn on
    const out = this.glass ? [this.glass, ...hidden] : hidden;
    const was = out.map((o) => o.visible);
    out.forEach((o) => (o.visible = false));
    const auto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false; // the shadows of the main view will do
    const current = r.getRenderTarget();
    r.setRenderTarget(this.target);
    r.clear();
    r.render(this.scene, this.camera);
    r.setRenderTarget(current);
    r.shadowMap.autoUpdate = auto;
    out.forEach((o, i) => (o.visible = was[i]));
  }

  dispose() {
    if (this.target) this.target.dispose();
    this.camera.removeFromParent();
  }
}
