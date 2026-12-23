// The ground cover of the game: see veg-cover.js. This is the part the world knows: it loads the
// plants' pictures and keeps the interface the old blades of grass had.
import { THREE } from '../three.js';
import { loadVegAtlas } from './veg-assets.js';
import { Cover } from './veg-cover.js';

export class Grass {
  /**
   * @param world    World (height field, terrain, shadows)
   * @param density  0..1.35, scales the number of plants
   */
  constructor(world, density = 1) {
    this.world = world;
    this.density = density;
    this.group = new THREE.Group();
    this.group.name = 'grass';
    this.cover = null;
    /** Resolves when the pictures are loaded and the plants stand. */
    this.ready = loadVegAtlas('cover', { anisotropy: 4 }).then((atlas) => {
      this.cover = new Cover(world, atlas, this.density);
      this.group.add(this.cover.group);
      this.group.visible = this.density > 0;
    });
  }

  setDensity(d) {
    this.density = d;
    this.group.visible = d > 0;
    if (this.cover) this.cover.setDensity(d);
  }

  /** @param car optional { x, z, heading } of the car, which flattens what it stands on */
  update(camera, time, car) {
    if (this.cover) this.cover.update(camera, time, car);
  }
}
