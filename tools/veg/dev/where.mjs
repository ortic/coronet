// prints places along the road with the kinds of field on either side (from dev/world.html)
import { createRequire } from 'module';
const require = createRequire('/tmp/claude-1000/s/516366384246/scratchpad/dev/');
const { chromium } = require('playwright-core');
const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1254/chrome-linux-arm64/chrome';
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-vulkan-surface'] });
const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
page.on('console', (m) => { if (m.type() === 'error') console.log('[error]', m.text().slice(0, 600)); });
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 800)));
await page.goto('http://localhost:8137/dev/world.html?skip=farm,forest,grass');
await page.waitForFunction('window.__ready === true', null, { timeout: 400000 });
const out = await page.evaluate(`(() => {
  const r = world.road, n = r.x.length, f = {}, res = [];
  for (let k = 0; k < 40; k++) {
    const i = Math.floor(k * n / 40), j = (i + 3) % n;
    const tx = r.x[j] - r.x[i], tz = r.z[j] - r.z[i], l = Math.hypot(tx, tz);
    const side = (s) => { world.fields.at(r.x[i] - tz / l * 30 * s, r.z[i] + tx / l * 30 * s, f); return f.type; };
    res.push([i, Math.round(r.x[i]), Math.round(world.heightfield.heightAt(r.x[i], r.z[i]) * 10) / 10, Math.round(r.z[i]), Math.round(tx / l * 100) / 100, Math.round(tz / l * 100) / 100, side(1), side(-1)].join(' '));
  }
  return res.join('\\n') + '\\nsamples ' + n + ' length ' + Math.round(r.length);
})()`);
console.log(out);
await browser.close();
