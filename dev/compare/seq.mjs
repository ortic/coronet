// A run of pictures of one page: node seq.mjs <out folder> <prefix> <url>   env: W, H, WAIT, N (pictures), GAP (ms between), EVAL
import { chromium } from 'playwright-core';
const [dir, prefix, url] = process.argv.slice(2);
const W = Number(process.env.W || 1280), H = Number(process.env.H || 720);
const browser = await chromium.connectOverCDP(process.env.CDP || 'http://127.0.0.1:9333');
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const page = await context.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 400)));
await page.goto(url);
await page.waitForFunction('window.__ready === true', null, { timeout: 150000 });
await page.waitForTimeout(Number(process.env.WAIT || 1500));
if (process.env.EVAL) { console.log(JSON.stringify(await page.evaluate(process.env.EVAL))); await page.waitForTimeout(600); }
const n = Number(process.env.N || 4), gap = Number(process.env.GAP || 300);
for (let i = 0; i < n; i++) {
  await page.screenshot({ path: `${dir}/${prefix}${i}.png` });
  await page.waitForTimeout(gap);
}
console.log('frames', await page.evaluate('window.__frames'));
await context.close();
await browser.close();
