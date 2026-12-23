// Pictures of a launch from rest: node launch.mjs <out folder> <prefix> <url>   env: W, H, N, HOLD (key held), CAM
import { chromium } from 'playwright-core';
const [dir, prefix, url] = process.argv.slice(2);
const W = Number(process.env.W || 1280), H = Number(process.env.H || 720);
const browser = await chromium.connectOverCDP(process.env.CDP || 'http://127.0.0.1:9333');
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const page = await context.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 400)));
page.on('console', (m) => { if (m.type() === 'error') console.log('[error]', m.text().slice(0, 300)); });
await page.goto(url);
await page.waitForFunction('window.__ready === true', null, { timeout: 150000 });
await page.waitForTimeout(4500);
await page.screenshot({ path: `${dir}/${prefix}_idle.png` });
await page.keyboard.down(process.env.HOLD || 'ArrowUp');
const n = Number(process.env.N || 4);
for (let i = 0; i < n; i++) {
  await page.waitForTimeout(Number(process.env.GAP || 250));
  await page.screenshot({ path: `${dir}/${prefix}_${i}.png` });
  console.log(i, await page.evaluate('JSON.stringify({kmh: Math.round(game.vehicle.speed * 3.6), rpm: Math.round(game.vehicle.rpm)})'));
}
await page.keyboard.up(process.env.HOLD || 'ArrowUp');
await context.close();
await browser.close();
