// What the chrome and the paint mirror: the real surroundings of the car,
// rendered into a cube map one face per frame.
import { THREE } from '../three.js';

export class Reflections {
  constructor(renderer, scene, size = 256) {
    this.renderer = renderer;
    this.scene = scene;
    this.target = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false, depthBuffer: true });
    this.camera = new THREE.CubeCamera(0.5, 5000, this.target);
    this.face = -1;
    this.enabled = true;
    this.position = new THREE.Vector3();
    // where the picture that the materials now see was taken from (the one in the making is a few frames ahead)
    this.centre = new THREE.Vector3();
  }

  get texture() {
    return this.target.texture;
  }

  /**
   * @param position  centre of the reflection (the middle of the car)
   * @param hidden    objects left out (the car itself, grass, particles)
   */
  update(position, hidden, sky) {
    if (!this.enabled) return;
    const r = this.renderer;
    if (sky) sky.uniforms.uBake.value = 2;
    const was = hidden.map((o) => o.visible);
    hidden.forEach((o) => (o.visible = false));
    const auto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false; // the shadows of the main view will do
    const current = r.getRenderTarget();
    if (this.face < 0) {
      // first time: all six faces at once
      this.camera.position.copy(position);
      this.camera.update(r, this.scene);
      this.face = 0;
      this.position.copy(position);
      this.centre.copy(position);
      this.target.texture.needsPMREMUpdate = true;
    } else {
      if (this.face === 0) {
        this.position.copy(position);
        this.camera.position.copy(position);
        this.camera.updateMatrixWorld(true);
      }
      r.setRenderTarget(this.target, this.face, 0);
      r.render(this.scene, this.camera.children[this.face]);
      this.face++;
      if (this.face === 6) {
        this.face = 0;
        this.centre.copy(this.position);
        this.target.texture.needsPMREMUpdate = true;
      }
    }
    if (sky) sky.uniforms.uBake.value = 0;
    r.setRenderTarget(current);
    r.shadowMap.autoUpdate = auto;
    hidden.forEach((o, i) => (o.visible = was[i]));
  }

  dispose() {
    this.target.dispose();
  }
}
