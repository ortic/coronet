// Second play-through: keyboard start, handbrake slide on asphalt (marks + smoke), lamps, look back, horn, mute, hud.
import { openBrowser, openPage } from './browser.mjs';
const out = process.argv[2] || './shots/p2_';
const base = process.argv[3] || 'http://localhost:8137/index.html?quality=low';
const browser = await openBrowser();
const errors = [];
const watch = (page) => {
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') { const t = m.text(); if (!/GPU stall|favicon|404|CONTEXT_LOST|Context/.test(t)) errors.push(`[${m.type()}] ${t.slice(0, 300)}`); } });
  page.on('pageerror', (e) => errors.push('[pageerror] ' + String(e).slice(0, 500)));
};
const t0 = Date.now();
const stamp = () => ((Date.now() - t0) / 1000).toFixed(0) + 's';
const st = (page) => page.evaluate(() => { const g = window.game, v = g.vehicle; return { state: g.state(), speed: +(v.speed * 3.6).toFixed(1), rpm: Math.round(v.rpm), sel: v.selector, ctx: g.audio.ctx && g.audio.ctx.state, ready: g.audio.ready, cam: g.cameras.mode, skid: v.wheels.map((w) => +w.skid.toFixed(2)).join(','), frames: window.__frames, muted: g.audio.muted }; });
const frames = async (page, n) => { const f = await page.evaluate(() => window.__frames); await page.waitForFunction((x) => window.__frames >= x, f + n, { timeout: 600000 }); };

// 1. start from the keyboard (no click at all): sound must come on because the key press is a gesture
{
  const page = await openPage(browser, { viewport: { width: 1280, height: 720 } }); watch(page);
  await page.goto(base);
  await page.waitForSelector('#title:not([hidden])', { timeout: 240000 });
  await page.waitForFunction('window.__ready', null, { timeout: 240000 });
  await page.keyboard.press('Enter');
  await frames(page, 8);
  console.log(stamp(), 'started with Enter:', JSON.stringify(await st(page)));
  await page.keyboard.press('KeyM');
  await frames(page, 2);
  console.log(stamp(), 'after M:', JSON.stringify(await st(page)));
  await page.keyboard.down('KeyH'); await frames(page, 3); await page.keyboard.up('KeyH');
  await page.keyboard.press('KeyL');
  await page.keyboard.press('KeyC'); await frames(page, 2); await page.keyboard.press('KeyC'); await frames(page, 2); await page.keyboard.press('KeyC');
  await frames(page, 40);
  console.log(stamp(), 'cockpit:', JSON.stringify(await st(page)));
  await page.keyboard.down('KeyA'); await frames(page, 14);
  await page.screenshot({ path: out + '1.png' });
  await page.keyboard.up('KeyA');
  await page.close();
}
// 2. autopilot up to speed, then a handbrake slide by keyboard
{
  const page = await openPage(browser, { viewport: { width: 1280, height: 720 } }); watch(page);
  await page.goto(base + '&autostart=1&warp=16');
  await page.waitForFunction('window.__ready', null, { timeout: 400000 });
  console.log(stamp(), 'warped:', JSON.stringify(await st(page)));
  await page.keyboard.down('Space'); await page.keyboard.down('KeyA');
  await frames(page, 16);
  console.log(stamp(), 'sliding:', JSON.stringify(await st(page)));
  await page.screenshot({ path: out + '2.png' });
  await frames(page, 14);
  await page.keyboard.up('Space'); await page.keyboard.up('KeyA');
  await page.keyboard.press('KeyL');
  await frames(page, 14);
  console.log(stamp(), 'after slide:', JSON.stringify(await st(page)));
  await page.screenshot({ path: out + '3.png' });
  await page.keyboard.down('KeyB'); await frames(page, 6);
  await page.screenshot({ path: out + '4.png' });
  await page.keyboard.up('KeyB');
  await page.keyboard.press('KeyU'); await frames(page, 4);
  await page.screenshot({ path: out + '5.png' });
  await page.close();
}
console.log('errors:', errors.length ? '\n' + [...new Set(errors)].join('\n') : 'none');
await browser.close();
