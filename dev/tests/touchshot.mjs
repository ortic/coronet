// Screenshots of the game as a phone sees it (touch, small screen), driving by touch.
import { openBrowser } from './browser.mjs';
const out = process.argv[2] || './shots/touch_';
const browser = await openBrowser();
const errors = [];
let n = 0;
for (const [w, h] of [[844, 390], [390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') { const t = m.text(); if (!/GPU stall|favicon|404|CONTEXT_LOST|Context/.test(t)) errors.push(t.slice(0, 300)); } });
  page.on('pageerror', (e) => errors.push('[pageerror] ' + String(e).slice(0, 400)));
  await page.goto(process.argv[3] || 'http://localhost:8137/index.html?quality=low');
  await page.waitForFunction('window.__ready', null, { timeout: 300000 });
  await page.waitForTimeout(1300); // (until the loading screen has faded from the title)
  await page.screenshot({ path: `${out}${++n}.png` });
  await page.tap('#start');
  const frames = async (k) => { const f = await page.evaluate(() => window.__frames); await page.waitForFunction((x) => window.__frames >= x, f + k, { timeout: 600000 }); };
  await frames(45);
  // hold the gas pedal by touch
  const gas = await page.locator('[data-hold="throttle"]').boundingBox();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: gas.x + gas.width / 2, y: gas.y + gas.height / 2, id: 1 }] });
  await frames(30);
  const s = await page.evaluate(() => ({ state: window.game.state(), speed: +(window.game.vehicle.speed * 3.6).toFixed(1), touch: document.body.classList.contains('touch'), ctx: window.game.audio.ctx && window.game.audio.ctx.state }));
  console.log(`${w}x${h}`, JSON.stringify(s));
  await page.screenshot({ path: `${out}${++n}.png` });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await ctx.close();
}
console.log('errors:', errors.length ? [...new Set(errors)].join('\n') : 'none');
await browser.close();
