// Usage: node shot.mjs <out.png> <url> [width height] [extraWaitMs]
// Several shots: node shot.mjs --multi out_prefix url1 url2 ...
import { chromium } from 'playwright-core';
const exe = process.env.CHROME || process.env.HOME + '/.cache/ms-playwright/chromium-1254/chrome-linux-arm64/chrome';
const args = process.argv.slice(2);
const sw = process.env.SW === '1';
const browser = await chromium.launch({
  executablePath: exe,
  headless: true,
  args: sw
    ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
    : ['--use-angle=vulkan', '--enable-features=Vulkan', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-vulkan-surface'],
});
const W = Number(process.env.W || 1280), H = Number(process.env.H || 720);
const wait = Number(process.env.WAIT || 0);
async function shot(out, url) {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('console', (m) => { if (process.env.LOG || m.type() === 'error' || m.type() === 'warning') console.log(`[${m.type()}]`, m.text().slice(0, 600)); });
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 800)));
  const t = Date.now();
  await page.goto(url);
  try { await page.waitForFunction('window.__ready === true', null, { timeout: Number(process.env.TIMEOUT || 120000) }); }
  catch (e) { console.log('ready timeout'); }
  if (wait) await page.waitForTimeout(wait);
  await page.screenshot({ path: out });
  console.log(out, (Date.now() - t) + 'ms');
  await page.close();
}
if (args[0] === '--multi') {
  const prefix = args[1];
  for (let i = 2; i < args.length; i++) await shot(`${prefix}${i - 1}.png`, args[i]);
} else {
  await shot(args[0], args[1]);
}
await browser.close();
