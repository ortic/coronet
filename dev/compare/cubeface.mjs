// Read the faces of the car's reflection cube and save them as PNGs (tone mapped roughly).
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
const [url, out] = process.argv.slice(2);
const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const ctx = browser.contexts()[0] || (await browser.newContext());
const page = await ctx.newPage();
await page.setViewportSize({ width: 1280, height: 720 });
await page.goto(url);
await page.waitForFunction('window.__ready === true', null, { timeout: 120000 });
await page.waitForTimeout(2500);
const faces = await page.evaluate(async () => {
  const r = game.reflections;
  const n = r.target.width;
  const res = [];
  const half = (h) => { const e = (h >> 10) & 31, m = h & 1023, s = h & 32768 ? -1 : 1; return s * (e === 0 ? m * 2 ** -24 : e === 31 ? Infinity : (1 + m / 1024) * 2 ** (e - 15)); };
  for (let f = 0; f < 6; f++) {
    const buf = new Uint16Array(n * n * 4);
    game.renderer.readRenderTargetPixels(r.target, 0, 0, n, n, buf, f);
    const c = document.createElement('canvas'); c.width = n; c.height = n;
    const g = c.getContext('2d'); const img = g.createImageData(n, n);
    for (let i = 0; i < n * n; i++) for (let k = 0; k < 3; k++) { const v = half(buf[i * 4 + k]); img.data[i * 4 + k] = 255 * Math.pow(Math.min(1, v / (1 + v) * 1.6), 1 / 2.2); }
    for (let i = 0; i < n * n; i++) img.data[i * 4 + 3] = 255;
    g.putImageData(img, 0, 0);
    res.push(c.toDataURL('image/png'));
  }
  return res;
});
faces.forEach((d, i) => writeFileSync(`${out}_${i}.png`, Buffer.from(d.split(',')[1], 'base64')));
await page.close();
await browser.close();
console.log('saved', faces.length);
