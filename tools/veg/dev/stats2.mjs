// Usage: node stats2.mjs <url>...   triangles per frame drawn for the forest and the ground cover (main passes, shadow passes)
import { createRequire } from 'module';
const require = createRequire('/tmp/claude-1000/s/516366384246/scratchpad/dev/');
const { chromium } = require('playwright-core');
const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1254/chrome-linux-arm64/chrome';
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-vulkan-surface'] });
for (const url of process.argv.slice(2)) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  page.on('console', (m) => { if (m.type() === 'error') console.log('[error]', m.text().slice(0, 400)); });
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 800)));
  await page.goto(url);
  await page.waitForFunction('window.__ready === true', null, { timeout: 500000 });
  await page.waitForTimeout(3000);
  await page.evaluate(`(() => {
    const acc = { frames: 0, forest: { main: 0, shadow: 0 }, cover: { main: 0, shadow: 0 } };
    const tris = (o) => {
      const g = o.geometry;
      const n = (g.index ? g.index.count : g.attributes.position.count) / 3;
      const inst = o.isInstancedMesh ? o.count : g.isInstancedBufferGeometry ? Math.min(g.instanceCount, g._maxInstanceCount ?? Infinity) : 1;
      return n * inst;
    };
    const hook = (root, key) => root.traverse((o) => {
      if (!o.isMesh) return;
      const ar = o.onAfterRender, as = o.onAfterShadow;
      o.onAfterRender = function (...a) { acc[key].main += tris(o); return ar.apply(this, a); };
      o.onAfterShadow = function (...a) { acc[key].shadow += tris(o); return as.apply(this, a); };
    });
    hook(game.world.forest.group, 'forest');
    hook(game.world.grass.group, 'cover');
    const cover = game.world.grass.cover, up = cover.update;
    cover.update = function (...a) { acc.frames++; return up.apply(this, a); };
    window.__acc = acc;
  })()`);
  await page.waitForTimeout(Number(process.env.WAIT || 12000));
  const out = await page.evaluate(`(() => { const a = window.__acc, f = Math.max(a.frames, 1); const r = (v) => Math.round(v / f / 1000); return JSON.stringify({ frames: a.frames, forestMain: r(a.forest.main), forestShadow: r(a.forest.shadow), coverMain: r(a.cover.main), coverShadow: r(a.cover.shadow), frameTotal: Math.round(game.stats.triangles / 1000), models: game.world.forest.stats }); })()`);
  console.log(url.split('?')[1], out);
  await page.close();
}
await browser.close();
