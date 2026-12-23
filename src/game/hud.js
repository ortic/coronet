// Instruments and information on screen: speedometer and rev counter in the
// style of the car's own dials, lap times, a map of the road.

const TAU = Math.PI * 2;
const START = (135 * Math.PI) / 180;
const SWEEP = (270 * Math.PI) / 180;
const CREAM = '#efe7d2';

export function formatTime(seconds) {
  if (seconds == null || !Number.isFinite(seconds)) return '–:––.–––';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(3)}`;
}

function drawFace(g, cx, cy, r, o) {
  // bright bezel
  const bez = g.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  bez.addColorStop(0, '#f4f5f6');
  bez.addColorStop(0.35, '#8d9298');
  bez.addColorStop(0.55, '#e9ecee');
  bez.addColorStop(1, '#5c6066');
  g.fillStyle = bez;
  g.beginPath();
  g.arc(cx, cy, r, 0, TAU);
  g.fill();
  g.fillStyle = '#17181a';
  g.beginPath();
  g.arc(cx, cy, r * 0.945, 0, TAU);
  g.fill();
  const face = g.createRadialGradient(cx, cy - r * 0.3, r * 0.1, cx, cy, r * 0.93);
  face.addColorStop(0, '#1b1c1e');
  face.addColorStop(1, '#070708');
  g.fillStyle = face;
  g.beginPath();
  g.arc(cx, cy, r * 0.91, 0, TAU);
  g.fill();
  const angle = (v) => START + ((v - o.min) / (o.max - o.min)) * SWEEP;
  if (o.redFrom !== undefined) {
    g.strokeStyle = '#c0261f';
    g.lineWidth = r * 0.05;
    g.beginPath();
    g.arc(cx, cy, r * 0.83, angle(o.redFrom), angle(o.max));
    g.stroke();
  }
  g.strokeStyle = CREAM;
  g.fillStyle = CREAM;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineCap = 'butt';
  for (let v = o.min; v <= o.max + 1e-6; v += o.minor) {
    const major = Math.abs(v / o.major - Math.round(v / o.major)) < 1e-6;
    const a = angle(v);
    g.lineWidth = r * (major ? 0.026 : 0.012);
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * r * 0.86, cy + Math.sin(a) * r * 0.86);
    g.lineTo(cx + Math.cos(a) * r * (major ? 0.72 : 0.79), cy + Math.sin(a) * r * (major ? 0.72 : 0.79));
    g.stroke();
    if (major) {
      g.font = `600 ${r * o.font}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
      g.fillText(String(o.label ? o.label(v) : v), cx + Math.cos(a) * r * 0.56, cy + Math.sin(a) * r * 0.56);
    }
  }
  g.font = `600 ${r * 0.105}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  g.fillStyle = 'rgba(239,231,210,0.7)';
  g.fillText(o.unit, cx, cy - r * 0.3);
}

function drawNeedle(g, cx, cy, r, k) {
  const a = START + Math.max(0, Math.min(1.03, k)) * SWEEP;
  g.save();
  g.translate(cx, cy);
  g.rotate(a);
  g.shadowColor = 'rgba(0,0,0,0.6)';
  g.shadowBlur = r * 0.05;
  g.shadowOffsetY = r * 0.03;
  g.fillStyle = '#ff5a1e';
  g.beginPath();
  g.moveTo(-r * 0.2, -r * 0.03);
  g.lineTo(r * 0.8, -r * 0.008);
  g.lineTo(r * 0.8, r * 0.008);
  g.lineTo(-r * 0.2, r * 0.03);
  g.closePath();
  g.fill();
  g.restore();
  g.fillStyle = '#101011';
  g.beginPath();
  g.arc(cx, cy, r * 0.11, 0, TAU);
  g.fill();
  g.fillStyle = '#3a3b3e';
  g.beginPath();
  g.arc(cx, cy, r * 0.045, 0, TAU);
  g.fill();
}

export class Hud {
  constructor(root, road, { metric = true } = {}) {
    this.root = root;
    this.road = road;
    this.metric = metric;
    const $ = (id) => root.querySelector(id);
    this.gauges = $('#gauges');
    this.map = $('#map');
    this.lapNo = $('#lap-no');
    this.lapTime = $('#lap-time');
    this.lapLast = $('#lap-last');
    this.lapBest = $('#lap-best');
    this.toastEl = $('#toast');
    this.camEl = $('#cam-label');
    this.gearEl = $('#gear-label');
    this.inside = false;
    this.toastTimer = 0;
    this.shown = {};
    this.resize();
  }

  setMetric(metric) {
    this.metric = metric;
    this.buildFaces();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr;
    for (const c of [this.gauges, this.map]) {
      const r = c.getBoundingClientRect();
      const w = Math.max(1, Math.round((r.width || c.clientWidth || 300) * dpr));
      const h = Math.max(1, Math.round((r.height || c.clientHeight || 150) * dpr));
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
    }
    this.buildFaces();
    this.buildMap();
  }

  buildFaces() {
    const w = this.gauges.width;
    const h = this.gauges.height;
    const c = (this.faces = document.createElement('canvas'));
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    // rev counter on the left, a little smaller; speedometer on the right
    const R = h * 0.47;
    const r = h * 0.37;
    this.speedo = { x: w - R - h * 0.03, y: h * 0.5, r: R };
    this.tach = { x: this.speedo.x - R - r * 0.86, y: h - r - h * 0.03, r };
    drawFace(g, this.tach.x, this.tach.y, r, { min: 0, max: 7, major: 1, minor: 0.5, unit: 'RPM ×1000', redFrom: 5.5, font: 0.2 });
    drawFace(
      g,
      this.speedo.x,
      this.speedo.y,
      R,
      this.metric ? { min: 0, max: 240, major: 40, minor: 10, unit: 'km/h', font: 0.15 } : { min: 0, max: 150, major: 30, minor: 10, unit: 'MPH', font: 0.15 },
    );
  }

  buildMap() {
    const road = this.road;
    const n = this.map.width;
    const c = (this.mapBase = document.createElement('canvas'));
    c.width = c.height = n;
    const g = c.getContext('2d');
    let x0 = 1e9;
    let x1 = -1e9;
    let z0 = 1e9;
    let z1 = -1e9;
    for (let i = 0; i < road.count; i++) {
      x0 = Math.min(x0, road.x[i]);
      x1 = Math.max(x1, road.x[i]);
      z0 = Math.min(z0, road.z[i]);
      z1 = Math.max(z1, road.z[i]);
    }
    const pad = n * 0.1;
    const scale = (n - 2 * pad) / Math.max(x1 - x0, z1 - z0);
    const ox = n / 2 - ((x0 + x1) / 2) * scale;
    const oz = n / 2 - ((z0 + z1) / 2) * scale;
    this.mapXform = { scale, ox, oz };
    const path = () => {
      g.beginPath();
      for (let i = 0; i < road.count; i += 2) {
        const x = road.x[i] * scale + ox;
        const y = road.z[i] * scale + oz;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.closePath();
    };
    g.lineJoin = 'round';
    path();
    g.strokeStyle = 'rgba(0,0,0,0.55)';
    g.lineWidth = n * 0.05;
    g.stroke();
    path();
    g.strokeStyle = 'rgba(245,240,225,0.95)';
    g.lineWidth = n * 0.022;
    g.stroke();
    // start line
    const s = road.startIndex || 0;
    const sx = road.x[s] * scale + ox;
    const sy = road.z[s] * scale + oz;
    g.strokeStyle = '#ff5a1e';
    g.lineWidth = n * 0.022;
    g.beginPath();
    g.moveTo(sx - road.tz[s] * n * 0.05, sy + road.tx[s] * n * 0.05);
    g.lineTo(sx + road.tz[s] * n * 0.05, sy - road.tx[s] * n * 0.05);
    g.stroke();
  }

  toast(text, seconds = 2.6) {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('show');
    this.toastTimer = seconds;
  }

  setText(el, key, value) {
    if (this.shown[key] !== value) {
      this.shown[key] = value;
      el.textContent = value;
    }
  }

  /**
   * @param s { speed (m/s), rpm, gear, selector, lap, time, last, best, x, z, heading, camera, inside }
   *   inside: the view is the driver's own, with the car's instruments before him
   */
  update(dt, s) {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastEl.classList.remove('show');
    }
    this.setText(this.lapNo, 'lap', s.lap > 0 ? `LAP ${s.lap}` : 'READY');
    this.setText(this.lapTime, 'time', formatTime(s.lap > 0 ? s.time : 0).slice(0, -2));
    this.setText(this.lapLast, 'last', formatTime(s.last));
    this.setText(this.lapBest, 'best', formatTime(s.best));
    this.setText(this.camEl, 'cam', s.camera || '');

    // From the driver's seat the dashboard shows speed and revs: the dials drawn over the picture
    // would only say it twice. What the dashboard does not show, the gear, is left as a word.
    const inside = !!s.inside;
    if (inside !== this.inside) {
      this.inside = inside;
      this.gauges.classList.toggle('away', inside);
      if (this.gearEl) this.gearEl.classList.toggle('show', inside);
    }
    const gearName = s.selector === 'D' ? `D · ${['1st', '2nd', '3rd'][s.gear - 1] || ''}` : s.selector || '';
    if (this.gearEl) this.setText(this.gearEl, 'gearName', inside ? gearName : '');
    if (!inside) this.drawDials(s);
    this.drawMap(s);
  }

  drawDials(s) {
    const g = this.gauges.getContext('2d');
    const w = this.gauges.width;
    const h = this.gauges.height;
    g.clearRect(0, 0, w, h);
    g.drawImage(this.faces, 0, 0);
    const shown = Math.abs(s.speed) * (this.metric ? 3.6 : 2.23694);
    const sp = this.speedo;
    const ta = this.tach;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = CREAM;
    g.font = `600 ${sp.r * 0.2}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
    g.fillText(String(Math.round(shown)), sp.x, sp.y + sp.r * 0.44);
    // selector quadrant under the rev counter's centre
    const letters = ['P', 'R', 'N', 'D'];
    g.font = `700 ${ta.r * 0.17}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
    letters.forEach((ch, i) => {
      const on = s.selector === ch;
      g.fillStyle = on ? '#ff7a3a' : 'rgba(239,231,210,0.35)';
      g.fillText(ch, ta.x + (i - 1.5) * ta.r * 0.19, ta.y + ta.r * 0.3);
    });
    if (s.selector === 'D') {
      g.fillStyle = 'rgba(239,231,210,0.8)';
      g.font = `600 ${ta.r * 0.13}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
      g.fillText(['1st', '2nd', '3rd'][s.gear - 1] || '', ta.x, ta.y + ta.r * 0.52);
    }
    drawNeedle(g, ta.x, ta.y, ta.r, s.rpm / 7000);
    drawNeedle(g, sp.x, sp.y, sp.r, shown / (this.metric ? 240 : 150));
  }

  drawMap(s) {
    const m = this.map.getContext('2d');
    const n = this.map.width;
    m.clearRect(0, 0, n, n);
    m.drawImage(this.mapBase, 0, 0);
    const t = this.mapXform;
    const px = s.x * t.scale + t.ox;
    const py = s.z * t.scale + t.oz;
    m.save();
    m.translate(px, py);
    m.rotate(Math.atan2(Math.cos(s.heading), Math.sin(s.heading)) + Math.PI / 2);
    m.fillStyle = '#ffd23a';
    m.strokeStyle = 'rgba(0,0,0,0.7)';
    m.lineWidth = n * 0.012;
    m.beginPath();
    m.moveTo(0, -n * 0.055);
    m.lineTo(n * 0.036, n * 0.04);
    m.lineTo(0, n * 0.022);
    m.lineTo(-n * 0.036, n * 0.04);
    m.closePath();
    m.stroke();
    m.fill();
    m.restore();
  }
}
