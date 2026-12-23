// Small pieces of artwork drawn at start-up: number plates, the R/T emblem and
// the instrument faces. Everything is drawn with canvas 2D, so there are no image files.
import { THREE } from '../three.js';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function texture(c, { srgb = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** White plate with black characters and a thin border. */
export function plateTexture(text, w, h) {
  const [c, g] = canvas(w, h);
  g.fillStyle = '#f2f2ee';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#161616';
  g.lineWidth = Math.max(2, h * 0.03);
  g.strokeRect(g.lineWidth, g.lineWidth, w - 2 * g.lineWidth, h - 2 * g.lineWidth);
  g.fillStyle = '#121212';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const lines = text.split('\n');
  const size = (h / lines.length) * 0.74;
  g.font = `700 ${size}px "DIN Alternate", "Arial Narrow", Arial, sans-serif`;
  lines.forEach((line, i) => g.fillText(line, w / 2, (h * (i + 0.54)) / lines.length, w * 0.88));
  return texture(c);
}

/** The R/T emblem: red letters on a dark field in a bright frame. Alpha outside. */
export function badgeTexture() {
  // (free-standing letters, as on the car in the photo: red enamel in a bright cast edge; the
  // material cuts away what is left clear here)
  const [c, g] = canvas(420, 200);
  g.clearRect(0, 0, 420, 200);
  g.font = 'italic 900 158px "Arial Black", Impact, Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = 26;
  g.strokeStyle = '#e6e9eb';
  g.strokeText('R/T', 206, 104);
  g.lineWidth = 5;
  g.strokeStyle = '#3a0607';
  g.strokeText('R/T', 206, 104);
  g.fillStyle = '#c4161a';
  g.fillText('R/T', 206, 104);
  return texture(c);
}

function dial(g, size, { min, max, majorStep, minorStep, label, unit, redFrom }) {
  const c = size / 2;
  const START = (-225 * Math.PI) / 180;
  const SWEEP = (270 * Math.PI) / 180;
  const angle = (v) => START + ((v - min) / (max - min)) * SWEEP;
  g.fillStyle = '#0b0b0c';
  g.beginPath();
  g.arc(c, c, c, 0, Math.PI * 2);
  g.fill();
  if (redFrom !== undefined) {
    g.strokeStyle = '#b3201c';
    g.lineWidth = size * 0.035;
    g.beginPath();
    g.arc(c, c, c * 0.87, angle(redFrom), angle(max));
    g.stroke();
  }
  g.strokeStyle = '#efe9da';
  g.fillStyle = '#efe9da';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let v = min; v <= max + 1e-6; v += minorStep) {
    const major = Math.abs(v / majorStep - Math.round(v / majorStep)) < 1e-6;
    const a = angle(v);
    g.lineWidth = size * (major ? 0.014 : 0.007);
    g.beginPath();
    g.moveTo(c + Math.cos(a) * c * 0.9, c + Math.sin(a) * c * 0.9);
    g.lineTo(c + Math.cos(a) * c * (major ? 0.76 : 0.82), c + Math.sin(a) * c * (major ? 0.76 : 0.82));
    g.stroke();
    if (major) {
      g.font = `600 ${size * 0.1}px "Helvetica Neue", Arial, sans-serif`;
      g.fillText(String(label ? label(v) : v), c + Math.cos(a) * c * 0.6, c + Math.sin(a) * c * 0.6);
    }
  }
  g.font = `600 ${size * 0.075}px "Helvetica Neue", Arial, sans-serif`;
  g.fillText(unit, c, c * 1.52);
}

/** Angles used by the needles, shared with the textures above. */
export const DIAL = { start: -225, sweep: 270 };

export function speedoTexture(metric) {
  const [c, g] = canvas(512, 512);
  dial(g, 512, metric ? { min: 0, max: 240, majorStep: 40, minorStep: 10, unit: 'km/h' } : { min: 0, max: 150, majorStep: 30, minorStep: 10, unit: 'MPH' });
  return texture(c);
}

export function tachTexture() {
  const [c, g] = canvas(512, 512);
  dial(g, 512, { min: 0, max: 8, majorStep: 1, minorStep: 0.5, unit: 'RPM x1000', redFrom: 5.5 });
  return texture(c);
}

export function smallGaugeTexture() {
  const [c, g] = canvas(128, 128);
  dial(g, 128, { min: 0, max: 4, majorStep: 2, minorStep: 1, unit: '', label: (v) => ['E', '', 'F'][v / 2] });
  return texture(c);
}
