// Renders the plant pictures of the game in a headless browser (see bake.js for what is drawn):
//
//   node tools/veg/bake.mjs <cache> <out> [name filter]
//
//   <cache>   the folder tools/veg/fetch.py downloads into (one sub-folder per polyhaven.com asset)
//   <out>     gets <name>.c.rgba, <name>.n.rgba (raw RGBA bytes, rows from the top) and manifest.json
//
// The page is served by the game's own static server (node serve.mjs 8137, or SERVER=http://...);
// the downloaded files reach it through a route of the browser, so they never enter the project.
// Needs playwright-core and a Chromium: PLAYWRIGHT=<folder of the playwright-core package>,
// CHROME=<executable>.
import { createRequire } from 'node:module';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, normalize } from 'node:path';

const [cache, out, filter] = process.argv.slice(2);
if (!cache || !out) {
  console.error('usage: node tools/veg/bake.mjs <cache> <out> [name filter]');
  process.exit(1);
}
const require = createRequire(join(process.env.PLAYWRIGHT || process.cwd(), 'x.js'));
const { chromium } = require(process.env.PLAYWRIGHT ? process.env.PLAYWRIGHT : 'playwright-core');
const server = process.env.SERVER || 'http://localhost:8137';
const exe = process.env.CHROME || `${process.env.HOME}/.cache/ms-playwright/chromium-1254/chrome-linux-arm64/chrome`;

await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: exe,
  headless: true,
  args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-vulkan-surface'],
});
const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
page.on('console', (m) => console.log(`[${m.type()}]`, m.text().slice(0, 800)));
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 1200)));
const types = { '.jpg': 'image/jpeg', '.png': 'image/png', '.gltf': 'application/json', '.json': 'application/json', '.bin': 'application/octet-stream' };
await page.route('**/veg-cache/**', async (route) => {
  const rel = normalize(decodeURIComponent(new URL(route.request().url()).pathname.split('/veg-cache/')[1]));
  if (rel.startsWith('..')) return route.abort();
  try {
    const body = await readFile(join(cache, rel));
    await route.fulfill({ body, contentType: types[rel.slice(rel.lastIndexOf('.'))] || 'application/octet-stream' });
  } catch {
    await route.fulfill({ status: 404, body: 'missing' });
  }
});
await page.goto(`${server}/tools/veg/bake.html`);
await page.waitForFunction('window.bakeReady === true', null, { timeout: 120000 });
const names = await page.evaluate('window.bakeJobs()');
const manifestPath = join(out, 'manifest.json');
const manifest = existsSync(manifestPath) ? JSON.parse(await readFile(manifestPath, 'utf8')) : {};
for (const name of names) {
  if (filter && !new RegExp(filter).test(name)) continue;
  const t = Date.now();
  let r;
  try {
    r = await page.evaluate((n) => window.bake(n), name);
  } catch (e) {
    console.log('FAILED', name, String(e).slice(0, 600));
    continue;
  }
  await writeFile(join(out, `${name}.c.rgba`), Buffer.from(r.c, 'base64'));
  await writeFile(join(out, `${name}.n.rgba`), Buffer.from(r.n, 'base64'));
  manifest[name] = r.meta;
  console.log(name, `${r.meta.w}x${r.meta.h}`, `${(r.meta.w / r.meta.ppm).toFixed(2)} x ${(r.meta.h / r.meta.ppm).toFixed(2)} m`, r.meta.note || '', `${Date.now() - t} ms`);
}
await writeFile(manifestPath, JSON.stringify(manifest, null, 1));
await browser.close();
