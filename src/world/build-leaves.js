// The small plants about the farm: geraniums on the galleries, what grows in the
// garden, weeds along the walls. They are cut-out cards; the pictures on them are
// painted here, on a canvas, when the game starts.
import { THREE } from '../three.js';
import { rng } from './noise.js';

const SIZE = 1024; // width of the atlas
const HEIGHT = 1280;
const cell = (x, y, w, h) => [(x + 3) / SIZE, (y + h - 3) / HEIGHT, (x + w - 3) / SIZE, (y + 3) / HEIGHT];

/** Where each picture lies in the atlas: [u0, v0, u1, v1] from the bottom left to the top right of it. */
export const LEAF = {
  geranium: cell(0, 0, 256, 512),
  geraniumPink: cell(256, 0, 256, 512),
  trail: cell(512, 0, 256, 512),
  trailPink: cell(768, 0, 256, 512),
  foliage: cell(0, 512, 256, 256),
  lettuce: cell(256, 512, 256, 256),
  cabbage: cell(512, 512, 256, 256),
  flowers: cell(768, 512, 256, 256),
  leek: cell(0, 768, 256, 256),
  beans: cell(256, 768, 256, 256),
  sunflower: cell(512, 768, 256, 256),
  weeds: cell(768, 768, 256, 256),
  // the faces of the road signs live here too: cut-outs like the leaves
  signBendRight: cell(0, 1024, 256, 256),
  signBendLeft: cell(256, 1024, 256, 256),
  signLimit: cell(512, 1024, 256, 256),
  signDanger: cell(768, 1024, 256, 256),
};

const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;

/** A roundish, scalloped leaf (geranium, mallow). */
function roundLeaf(c, r, x, y, size, rot, hue, light) {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.beginPath();
  const lobes = 5 + Math.floor(r() * 3);
  for (let k = 0; k <= 40; k++) {
    const a = (k / 40) * Math.PI * 2;
    const notch = Math.max(0, 1 - Math.abs(a - Math.PI / 2) / 0.35); // where the stalk joins
    const rad = size * (0.86 + 0.12 * Math.cos(a * lobes)) * (1 - 0.55 * notch);
    c[k ? 'lineTo' : 'moveTo'](Math.cos(a) * rad, Math.sin(a) * rad * 0.92);
  }
  c.closePath();
  const g = c.createRadialGradient(0, size * 0.2, size * 0.1, 0, 0, size);
  g.addColorStop(0, hsl(hue, 52, light + 7));
  g.addColorStop(0.55, hsl(hue + 4, 55, light - 2));
  g.addColorStop(1, hsl(hue + 8, 50, light - 9));
  c.fillStyle = g;
  c.fill();
  c.strokeStyle = hsl(hue + 10, 45, light - 16, 0.7);
  c.lineWidth = Math.max(1, size * 0.05);
  c.stroke();
  // veins fanning out from the stalk
  c.strokeStyle = hsl(hue - 6, 45, light + 14, 0.45);
  c.lineWidth = Math.max(0.7, size * 0.035);
  for (let k = 0; k < 5; k++) {
    const a = -Math.PI / 2 + (k - 2) * 0.55;
    c.beginPath();
    c.moveTo(0, size * 0.3);
    c.lineTo(Math.cos(a) * size * 0.75, size * 0.3 + Math.sin(a) * size * 1.0);
    c.stroke();
  }
  c.restore();
}

/** A pointed leaf (beans, weeds, most garden plants). */
function longLeaf(c, x, y, len, wid, rot, hue, light, sat = 50) {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.beginPath();
  c.moveTo(0, 0);
  c.bezierCurveTo(wid, -len * 0.25, wid * 0.8, -len * 0.75, 0, -len);
  c.bezierCurveTo(-wid * 0.8, -len * 0.75, -wid, -len * 0.25, 0, 0);
  const g = c.createLinearGradient(-wid, 0, wid, 0);
  g.addColorStop(0, hsl(hue + 6, sat, light - 6));
  g.addColorStop(0.5, hsl(hue, sat + 4, light + 3));
  g.addColorStop(1, hsl(hue + 4, sat, light - 3));
  c.fillStyle = g;
  c.fill();
  c.strokeStyle = hsl(hue - 8, sat - 10, light + 16, 0.5);
  c.lineWidth = Math.max(0.7, wid * 0.08);
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(0, -len * 0.92);
  c.stroke();
  c.restore();
}

/** A head of small five-petalled flowers (geranium). */
function umbel(c, r, x, y, size, hue, sat, light) {
  const n = 9 + Math.floor(r() * 8);
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * size;
    const fx = x + Math.cos(a) * d;
    const fy = y + Math.sin(a) * d * 0.8;
    const fs = size * (0.3 + r() * 0.16);
    const l = light + (r() - 0.5) * 14;
    for (let p = 0; p < 5; p++) {
      const pa = (p / 5) * Math.PI * 2 + a;
      c.beginPath();
      c.ellipse(fx + Math.cos(pa) * fs * 0.55, fy + Math.sin(pa) * fs * 0.55, fs * 0.5, fs * 0.36, pa, 0, Math.PI * 2);
      c.fillStyle = hsl(hue + (r() - 0.5) * 8, sat, l);
      c.fill();
    }
    c.beginPath();
    c.arc(fx, fy, fs * 0.16, 0, Math.PI * 2);
    c.fillStyle = hsl(hue + 8, sat - 20, l - 18);
    c.fill();
  }
}

function clip(c, x, y, w, h, fn) {
  c.save();
  c.beginPath();
  c.rect(x + 5, y + 5, w - 10, h - 10);
  c.clip();
  c.translate(x, y);
  fn();
  c.restore();
}

/** A plant standing in a box: a mound of leaves in the lower part, heads of flowers on stalks above it. */
function geranium(c, r, hue, sat, light) {
  // stalks first, they end up behind the leaves
  const heads = [];
  for (let i = 0; i < 7; i++) {
    const x = 40 + r() * 176;
    const y = 60 + r() * 190;
    heads.push([x, y]);
    c.strokeStyle = hsl(95, 40, 30);
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(128 + (x - 128) * 0.35, 420);
    c.quadraticCurveTo(x, 330, x, y);
    c.stroke();
  }
  for (let layer = 0; layer < 3; layer++) {
    for (let i = 0; i < 26; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r());
      const x = 128 + Math.cos(a) * d * 108;
      const y = 380 + Math.sin(a) * d * 118 - layer * 8;
      if (y > 500 || y < 230) continue;
      roundLeaf(c, r, x, y, 20 + r() * 15, (r() - 0.5) * 2.4, 98 + r() * 18, 22 + layer * 5 + r() * 8);
    }
  }
  for (const [x, y] of heads) umbel(c, r, x, y, 24 + r() * 14, hue, sat, light);
  // a few heads low down among the leaves as well
  for (let i = 0; i < 4; i++) umbel(c, r, 50 + r() * 156, 300 + r() * 120, 18 + r() * 10, hue, sat, light - 4);
}

/** Trails hanging down from the top edge: leaves and flowers thinning out towards the ends. */
function trail(c, r, hue, sat, light) {
  // strands of leaves, thick at the top where they leave the box
  const heads = [];
  for (let s = 0; s < 11; s++) {
    const x = 22 + (s / 10) * 212 + (r() - 0.5) * 18;
    const len = 230 + r() * 260;
    const sway = (r() - 0.5) * 60;
    for (let t = 0; t < len; t += 11 + r() * 6) {
      const f = t / len;
      const px = x + Math.sin(f * 3 + s) * 14 + sway * f;
      const py = 6 + t;
      if (py > 498) break;
      roundLeaf(c, r, px + (r() - 0.5) * 28, py, (21 - f * 8) * (0.8 + r() * 0.5), (r() - 0.5) * 3, 98 + r() * 18, 20 + r() * 14);
      if (r() < 0.085 && py < 470) heads.push([px + (r() - 0.5) * 20, py + 6, 26 + r() * 14 - f * 8]);
    }
  }
  // few flower heads, but big ones: from across the yard they must still read as red in green
  for (const [x, y, size] of heads) umbel(c, r, x, y, size, hue, sat, light);
}

function foliage(c, r) {
  for (let i = 0; i < 70; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * 112;
    roundLeaf(c, r, 128 + Math.cos(a) * d, 132 + Math.sin(a) * d, 16 + r() * 13, (r() - 0.5) * 3, 96 + r() * 22, 20 + r() * 16);
  }
}

/** A head of lettuce or cabbage seen from above: leaves wrapped round a heart. */
function rosette(c, r, hue, light, sat) {
  for (let ring = 5; ring >= 0; ring--) {
    const n = 5 + ring * 2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + ring * 0.7 + r() * 0.3;
      const d = ring * 19;
      const s = 30 + ring * 5 + r() * 8;
      const x = 128 + Math.cos(a) * d;
      const y = 128 + Math.sin(a) * d;
      c.save();
      c.translate(x, y);
      c.rotate(a + Math.PI / 2);
      c.beginPath();
      c.ellipse(0, 0, s * 0.82, s, 0, 0, Math.PI * 2);
      const g = c.createRadialGradient(0, s * 0.4, 2, 0, 0, s);
      const l = light + (5 - ring) * 5 + r() * 6;
      g.addColorStop(0, hsl(hue - 4, sat, l + 6));
      g.addColorStop(1, hsl(hue + 6, sat, l - 8));
      c.fillStyle = g;
      c.fill();
      c.strokeStyle = hsl(hue + 8, sat - 8, l - 16, 0.6);
      c.lineWidth = 1.5;
      c.stroke();
      c.strokeStyle = hsl(hue - 10, sat - 15, l + 16, 0.5);
      c.beginPath();
      c.moveTo(0, s * 0.8);
      c.lineTo(0, -s * 0.7);
      c.stroke();
      c.restore();
    }
  }
}

/** Upright blades from a point at the bottom (leeks, onions, irises). */
function blades(c, r, hue, light) {
  for (let i = 0; i < 20; i++) {
    const lean = (r() - 0.5) * 1.5;
    const len = 150 + r() * 95;
    const x0 = 128 + (r() - 0.5) * 50;
    c.beginPath();
    c.moveTo(x0 - 6, 252);
    c.quadraticCurveTo(x0 + lean * 30, 252 - len * 0.6, x0 + lean * 90, 252 - len);
    c.quadraticCurveTo(x0 + lean * 30 + 9, 252 - len * 0.55, x0 + 6, 252);
    c.fillStyle = hsl(hue + r() * 14, 38 + r() * 14, light + r() * 14);
    c.fill();
  }
}

/** Leaves up a pole, with a few pods (runner beans); also does for any climber. */
function climber(c, r) {
  c.strokeStyle = hsl(30, 25, 30);
  c.lineWidth = 5;
  c.beginPath();
  c.moveTo(128, 254);
  c.lineTo(128, 6);
  c.stroke();
  for (let i = 0; i < 46; i++) {
    const y = 14 + r() * 236;
    const spread = 30 + (y / 250) * 62;
    const x = 128 + (r() - 0.5) * 2 * spread;
    longLeaf(c, x, y, 30 + r() * 20, 16 + r() * 8, (r() - 0.5) * 2.6 + Math.PI, 100 + r() * 16, 24 + r() * 14);
    if (r() < 0.16) {
      c.fillStyle = hsl(4, 80, 45);
      c.beginPath();
      c.arc(x + 6, y - 6, 4.5, 0, 6.3);
      c.fill();
    }
  }
}

/** Cottage flowers in a clump: stalks with daisies, marigolds and such. */
function flowers(c, r) {
  const kinds = [
    [48, 92, 52], // yellow
    [28, 92, 50], // orange
    [330, 60, 62], // pink
    [0, 0, 93], // white
    [275, 45, 52], // violet
    [355, 80, 44], // red
  ];
  for (let i = 0; i < 30; i++) longLeaf(c, 128 + (r() - 0.5) * 190, 250, 70 + r() * 90, 8 + r() * 7, (r() - 0.5) * 1.0, 96 + r() * 20, 24 + r() * 12);
  for (let i = 0; i < 24; i++) {
    const x = 26 + r() * 204;
    const y = 22 + r() * 150;
    c.strokeStyle = hsl(100, 40, 28);
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(128 + (x - 128) * 0.5, 250);
    c.quadraticCurveTo(x, 200, x, y);
    c.stroke();
    const [h, s, l] = kinds[Math.floor(r() * kinds.length)];
    const rad = 8 + r() * 7;
    const petals = 8 + Math.floor(r() * 6);
    for (let p = 0; p < petals; p++) {
      const a = (p / petals) * Math.PI * 2;
      c.beginPath();
      c.ellipse(x + Math.cos(a) * rad * 0.62, y + Math.sin(a) * rad * 0.62, rad * 0.5, rad * 0.22, a, 0, Math.PI * 2);
      c.fillStyle = hsl(h, s, l + (r() - 0.5) * 10);
      c.fill();
    }
    c.beginPath();
    c.arc(x, y, rad * 0.3, 0, Math.PI * 2);
    c.fillStyle = h === 48 || h === 28 ? hsl(30, 70, 28) : hsl(48, 90, 50);
    c.fill();
  }
}

function sunflower(c, r) {
  const petals = 26;
  for (let ring = 0; ring < 2; ring++) {
    for (let p = 0; p < petals; p++) {
      const a = ((p + ring * 0.5) / petals) * Math.PI * 2;
      const len = 112 - ring * 16 + r() * 10;
      c.save();
      c.translate(128, 128);
      c.rotate(a);
      c.beginPath();
      c.moveTo(0, -40);
      c.quadraticCurveTo(15, -80, 0, -len);
      c.quadraticCurveTo(-15, -80, 0, -40);
      c.fillStyle = hsl(44 + r() * 6, 95, 48 + ring * 6 + r() * 6);
      c.fill();
      c.restore();
    }
  }
  const g = c.createRadialGradient(128, 128, 4, 128, 128, 56);
  g.addColorStop(0, hsl(34, 50, 16));
  g.addColorStop(0.7, hsl(28, 60, 22));
  g.addColorStop(1, hsl(36, 70, 30));
  c.fillStyle = g;
  c.beginPath();
  c.arc(128, 128, 56, 0, Math.PI * 2);
  c.fill();
  for (let i = 0; i < 500; i++) {
    const a = i * 2.39996;
    const d = Math.sqrt(i / 500) * 53;
    c.fillStyle = hsl(30, 40, 10 + r() * 14, 0.8);
    c.fillRect(128 + Math.cos(a) * d - 1, 128 + Math.sin(a) * d - 1, 2.4, 2.4);
  }
}

function weeds(c, r) {
  for (let i = 0; i < 46; i++) {
    const x0 = 128 + (r() - 0.5) * 200;
    const lean = (r() - 0.5) * 0.9;
    const len = 70 + r() * 150;
    c.strokeStyle = hsl(78 + r() * 30, 36 + r() * 16, 24 + r() * 18);
    c.lineWidth = 2 + r() * 2.5;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(x0, 254);
    c.quadraticCurveTo(x0 + lean * 30, 254 - len * 0.6, x0 + lean * 90, 254 - len);
    c.stroke();
  }
  // nettles and dock in between
  for (let i = 0; i < 26; i++) longLeaf(c, 128 + (r() - 0.5) * 180, 250 - r() * 120, 34 + r() * 30, 13 + r() * 8, (r() - 0.5) * 2.2, 92 + r() * 20, 22 + r() * 12);
}

/** A warning sign of the European kind: a red-rimmed white triangle with a black mark. */
function warning(c, mark) {
  const tri = (inset, fill) => {
    c.beginPath();
    c.moveTo(128, 18 + inset * 2);
    c.lineTo(242 - inset * 1.75, 230 - inset);
    c.lineTo(14 + inset * 1.75, 230 - inset);
    c.closePath();
    c.fillStyle = fill;
    c.strokeStyle = fill;
    c.lineWidth = 16;
    c.lineJoin = 'round';
    c.fill();
    c.stroke();
  };
  tri(0, '#f4f2ea');
  tri(5, '#b8141c');
  tri(27, '#f4f2ea');
  c.strokeStyle = c.fillStyle = '#141414';
  c.lineCap = 'butt';
  c.lineJoin = 'miter';
  if (mark === '!') {
    c.beginPath();
    c.moveTo(118, 92);
    c.lineTo(138, 92);
    c.lineTo(133, 170);
    c.lineTo(123, 170);
    c.closePath();
    c.fill();
    c.beginPath();
    c.arc(128, 192, 11, 0, Math.PI * 2);
    c.fill();
    return;
  }
  // a bend: the road goes up, then off to one side
  const s = mark === 'right' ? 1 : -1;
  c.lineWidth = 17;
  c.beginPath();
  c.moveTo(128 - s * 14, 206);
  c.lineTo(128 - s * 14, 168);
  c.quadraticCurveTo(128 - s * 14, 134, 128 + s * 16, 118);
  c.stroke();
  c.beginPath();
  c.moveTo(128 + s * 40, 106);
  c.lineTo(128 + s * 8, 98);
  c.lineTo(128 + s * 20, 136);
  c.closePath();
  c.fill();
}

/** A speed limit: black figures in a red ring. */
function limit(c, figures) {
  c.beginPath();
  c.arc(128, 128, 116, 0, Math.PI * 2);
  c.fillStyle = '#f4f2ea';
  c.fill();
  c.beginPath();
  c.arc(128, 128, 99, 0, Math.PI * 2);
  c.strokeStyle = '#b8141c';
  c.lineWidth = 27;
  c.stroke();
  c.fillStyle = '#141414';
  c.font = 'bold 104px Arial, Helvetica, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(figures, 128, 136);
}

/** Paint the atlas. Returns a texture (rows from the top, as LEAF counts them). */
export function makeLeafAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = HEIGHT;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  const r = rng(77);
  clip(c, 0, 0, 256, 512, () => geranium(c, r, 357, 86, 42));
  clip(c, 256, 0, 256, 512, () => geranium(c, r, 338, 70, 62));
  clip(c, 512, 0, 256, 512, () => trail(c, r, 357, 86, 42));
  clip(c, 768, 0, 256, 512, () => trail(c, r, 338, 70, 62));
  clip(c, 0, 512, 256, 256, () => foliage(c, r));
  clip(c, 256, 512, 256, 256, () => rosette(c, r, 88, 32, 55));
  clip(c, 512, 512, 256, 256, () => rosette(c, r, 150, 26, 22));
  clip(c, 768, 512, 256, 256, () => flowers(c, r));
  clip(c, 0, 768, 256, 256, () => blades(c, r, 110, 24));
  clip(c, 256, 768, 256, 256, () => climber(c, r));
  clip(c, 512, 768, 256, 256, () => sunflower(c, r));
  clip(c, 768, 768, 256, 256, () => weeds(c, r));
  clip(c, 0, 1024, 256, 256, () => warning(c, 'right'));
  clip(c, 256, 1024, 256, 256, () => warning(c, 'left'));
  clip(c, 512, 1024, 256, 256, () => limit(c, '60'));
  clip(c, 768, 1024, 256, 256, () => warning(c, '!'));

  // Colour must not stop where the picture does, or every leaf gets a dark rim:
  // spread it outwards into the transparent pixels.
  const img = c.getImageData(0, 0, SIZE, HEIGHT);
  const d = img.data;
  let known = new Uint8Array(SIZE * HEIGHT);
  for (let i = 0; i < SIZE * HEIGHT; i++) {
    const a = d[i * 4 + 3];
    if (a > 8) {
      known[i] = 1;
      d[i * 4 + 3] = a > 110 ? 255 : a; // canvas edges are soft; cards want them firm
    }
  }
  for (let pass = 0; pass < 6; pass++) {
    const next = known.slice();
    for (let y = 1; y < HEIGHT - 1; y++) {
      for (let x = 1; x < SIZE - 1; x++) {
        const i = x + y * SIZE;
        if (known[i]) continue;
        let n = 0;
        let rr = 0;
        let gg = 0;
        let bb = 0;
        for (const j of [i - 1, i + 1, i - SIZE, i + SIZE]) {
          if (!known[j]) continue;
          rr += d[j * 4];
          gg += d[j * 4 + 1];
          bb += d[j * 4 + 2];
          n++;
        }
        if (!n) continue;
        d[i * 4] = rr / n;
        d[i * 4 + 1] = gg / n;
        d[i * 4 + 2] = bb / n;
        next[i] = 1;
      }
    }
    known = next;
  }
  for (let i = 0; i < SIZE * HEIGHT; i++) {
    if (!known[i]) {
      d[i * 4] = 40;
      d[i * 4 + 1] = 70;
      d[i * 4 + 2] = 28;
    }
  }
  const t = new THREE.DataTexture(new Uint8Array(d.buffer), SIZE, HEIGHT, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  t.userData.canvas = canvas;
  return t;
}
