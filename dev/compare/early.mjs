// What the page shows while it loads: node early.mjs <out folder> <url>
import { chromium } from 'playwright-core';
const [dir, url] = process.argv.slice(2);
const browser = await chromium.connectOverCDP(process.env.CDP || 'http://127.0.0.1:9333');
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const page = await context.newPage();
// a slow line, so that the loading screen can be seen
const cdp = await context.newCDPSession(page);
await cdp.send('Network.enable');
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: 2.5e6, uploadThroughput: 1e6 });
await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
const t0 = Date.now();
page.goto(url).catch(() => {});
for (const [i, t] of [[0, 600], [1, 2500], [2, 6000], [3, 12000]]) {
  await page.waitForTimeout(t - (Date.now() - t0));
  await page.screenshot({ path: `${dir}/early${i}.png` });
  console.log(i, Date.now() - t0, await page.evaluate('window.__ready === true'));
}
await context.close();
await browser.close();
