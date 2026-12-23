// The visible car: takes the meshes from the asset file, gives them materials
// and arranges the moving parts (wheels, steering wheel, instrument needles).
import { THREE } from '../three.js';
import { DIAL } from './decals.js';

const TRANSPARENT = new Set(['glass', 'headlamp']);
// Meshes whose baked-occlusion attribute is missing fall back to plain versions.
const PLAIN = { underbody: 'underbodyPlain' };
const EYE = new THREE.Vector3();

export class CarVisual {
  /**
   * @param asset      result of loadCarAsset()
   * @param materials  result of createCarMaterials()
   */
  constructor(asset, materials) {
    this.dim = asset.dim;
    this.anchors = asset.anchors;
    this.nodes = asset.nodes;
    this.materials = materials;
    this.group = new THREE.Group();
    this.group.name = 'coronet';
    this.body = new THREE.Group();
    this.group.add(this.body);

    const byNode = new Map();
    for (const m of asset.meshes) {
      if (!byNode.has(m.node)) byNode.set(m.node, []);
      byNode.get(m.node).push(m);
    }
    const build = (list, parent) => {
      for (const m of list || []) {
        const mesh = this.mesh(m);
        parent.add(mesh);
        // The window glass is drawn twice: first what it takes from the light that passes through it
        // (its tint), then what it mirrors, laid on top (see windowGlass in materials.js).
        if (m.material === 'glass' && this.materials.glassTint) {
          const tint = new THREE.Mesh(m.geometry, this.materials.glassTint);
          tint.name = `${m.name}_tint`;
          tint.castShadow = false;
          tint.receiveShadow = false;
          tint.renderOrder = 2;
          mesh.renderOrder = 3;
          parent.add(tint);
          // Seen from outside, the pane takes its place in the depth picture: the pass that shades
          // nooks and corners works from depth alone and would otherwise find the seats and door
          // trim behind the glass and stamp their folds onto the sky the pane mirrors. From a seat
          // it must not: there the depth behind the windscreen is the land, which the blur of
          // speed measures its distances by.
          mesh.onBeforeRender = (renderer, scene, camera) => {
            EYE.setFromMatrixPosition(camera.matrixWorld);
            mesh.worldToLocal(EYE);
            const seated = Math.abs(EYE.x) < 0.8 && EYE.y > 0.3 && EYE.y < 1.42 && EYE.z > -1.75 && EYE.z < 0.92;
            mesh.material.depthWrite = !seated;
          };
        }
      }
    };
    build(byNode.get('body'), this.body);

    // the figure at the wheel: a group of its own, so that a camera inside the car can hide it
    this.driver = new THREE.Group();
    this.driver.name = 'driver';
    this.body.add(this.driver);
    build(byNode.get('driver'), this.driver);

    // steering wheel: its own z axis runs along the column
    this.steeringWheel = new THREE.Group();
    {
      const n = asset.nodes.steeringWheel;
      const holder = new THREE.Group();
      holder.position.fromArray(n.position);
      holder.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3().fromArray(n.axis));
      holder.add(this.steeringWheel);
      this.body.add(holder);
      build(byNode.get('steeringWheel'), this.steeringWheel);
      // its materials light themselves by where they are in the cabin: they must be told
      this.steeringHolder = holder;
      this.steeringFrame = materials.wood && materials.wood.userData.cabinLocal;
      this.setSteeringWheel(0);
    }

    this.needles = {};
    for (const name of ['needleSpeed', 'needleTach']) {
      const n = asset.nodes[name];
      const holder = new THREE.Group();
      holder.position.fromArray(n.position);
      holder.rotation.y = n.yaw;
      const needle = new THREE.Group();
      holder.add(needle);
      this.body.add(holder);
      build(byNode.get(name), needle);
      this.needles[name] = needle;
    }
    this.setNeedle('needleSpeed', 0);
    this.setNeedle('needleTach', 0);

    // wheels: FL, FR, RL, RR. `hub` steers and rides the suspension, `spin` rolls.
    const d = asset.dim;
    this.wheels = [
      [d.halfTrackF, d.axleF],
      [-d.halfTrackF, d.axleF],
      [d.halfTrackR, d.axleR],
      [-d.halfTrackR, d.axleR],
    ].map(([x, z]) => {
      const hub = new THREE.Group();
      hub.position.set(x, d.tireR, z);
      const spin = new THREE.Group();
      const side = new THREE.Group();
      if (x < 0) side.rotation.y = Math.PI;
      build(byNode.get('wheel'), side);
      spin.add(side);
      hub.add(spin);
      this.group.add(hub);
      return { hub, spin, restX: x, restZ: z };
    });
  }

  mesh(m) {
    let key = m.material;
    if (!m.geometry.attributes.ao && PLAIN[key]) key = PLAIN[key];
    let material = this.materials[key];
    if (!material) {
      console.warn(`No material "${m.material}" for mesh ${m.name}`);
      material = new THREE.MeshStandardMaterial({ color: 0xff00ff });
    }
    const mesh = new THREE.Mesh(m.geometry, material);
    mesh.name = m.name;
    const see = TRANSPARENT.has(m.material);
    mesh.castShadow = !see;
    mesh.receiveShadow = !see;
    if (see) mesh.renderOrder = 2;
    return mesh;
  }

  /** value in 0..1 of the dial's range. */
  setNeedle(name, value) {
    const v = Math.max(0, Math.min(1.04, value));
    // the needle mesh points up; dial angles are measured clockwise from 3 o'clock on the texture
    this.needles[name].rotation.z = -((DIAL.start + v * DIAL.sweep + 90) * Math.PI) / 180;
  }

  /**
   * @param i       wheel index (FL, FR, RL, RR)
   * @param height  centre height above the chassis origin plane
   * @param steer   steering angle in radians (positive = left)
   * @param roll    rolling angle in radians
   */
  setWheel(i, height, steer, roll) {
    const w = this.wheels[i];
    w.hub.position.y = height;
    w.hub.rotation.y = steer;
    w.spin.rotation.x = roll;
  }

  setSteeringWheel(angle) {
    this.steeringWheel.rotation.z = angle;
    if (this.steeringFrame) {
      this.steeringHolder.updateMatrix();
      this.steeringWheel.updateMatrix();
      this.steeringFrame.value.multiplyMatrices(this.steeringHolder.matrix, this.steeringWheel.matrix);
    }
  }

  /** Lamp states: each 0..1 except brake which adds to the tail lamps. */
  setLamps({ head = 0, tail = 0, brake = 0, reverse = 0 }) {
    const m = this.materials;
    m.lampGlow.emissiveIntensity = head * 60;
    m.headlamp.emissiveIntensity = head * 28; // (the lens is clear: little of this is seen)
    m.reflector.emissiveIntensity = head * 5;
    m.lampRed.emissiveIntensity = tail * 0.5 + brake * 4;
    m.lampWhite.emissiveIntensity = reverse * 3;
  }
}
