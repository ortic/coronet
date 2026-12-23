// Reports how much the game draws per frame at each picture setting.
import { chromium } from 'playwright-core';
const exe = process.env.CHROME || process.env.HOME + '/.cache/ms-playwright/chromium-1254/chrome-linux-arm64/chrome';
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-vulkan-surface'] });
for (const q of (process.argv[2] || 'low,high').split(',')) {
  for (const warp of [2, 75]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e).slice(0, 300)));
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push(m.text().slice(0, 300)); });
    await page.goto(`http://localhost:8080/index.html?quality=${q}&autostart=1&demo=1&warp=${warp}`);
    await page.waitForFunction('window.__frames > 12', null, { timeout: 400000 });
    const s = await page.evaluate(() => { const g = window.game; const i = g.renderer.info; return { ...g.stats, geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs.length, speed: +(g.vehicle.speed * 3.6).toFixed(0) }; });
    console.log(q, 'warp', warp, JSON.stringify(s), errs.length ? 'ERRORS ' + errs.join(' | ') : '');
    await page.close();
  }
}
await browser.close();
