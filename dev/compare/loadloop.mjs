// Loads the game again and again and reports every load that fails or logs an error.
//   node loadloop.mjs <times> <url> [<url> ...]     env: W, H, CDP (http://127.0.0.1:9333)
import { chromium } from 'playwright-core';
const times = Number(process.argv[2] || 10);
const urls = process.argv.slice(3);
const browser = await chromium.connectOverCDP(process.env.CDP || 'http://127.0.0.1:9333');
const context = await browser.newContext({ viewport: { width: Number(process.env.W || 1280), height: Number(process.env.H || 720) }, deviceScaleFactor: 1 });
let bad = 0, n = 0;
for (let i = 0; i < times; i++) {
  for (const url of urls) {
    n++;
    const page = await context.newPage();
    const notes = [];
    page.on('pageerror', (e) => notes.push('[pageerror] ' + (e.stack || String(e)).slice(0, 900)));
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') { const t = m.text(); if (!/GPU stall|favicon/.test(t)) notes.push(`[${m.type()}] ` + t.slice(0, 900)); } });
    const t0 = Date.now();
    await page.goto(url);
    const how = await Promise.race([
      page.waitForFunction('window.__ready === true', null, { timeout: 150000 }).then(() => 'ready'),
      page.waitForFunction(() => { const f = document.getElementById('fail'); return f && !f.hidden; }, null, { timeout: 150000 }).then(() => 'FAILED'),
    ]).catch((e) => 'TIMEOUT ' + String(e).slice(0, 100));
    await page.waitForTimeout(700);
    const fail = await page.evaluate(() => { const f = document.getElementById('fail'); return f && !f.hidden ? f.textContent : ''; });
    if (how !== 'ready' || fail || notes.length) {
      bad++;
      console.log(`#${n} ${how} ${((Date.now() - t0) / 1000).toFixed(1)} s  ${url.replace(/^.*\?/, '?')}\n   ${fail}\n   ${notes.join('\n   ')}`);
    }
    await page.close();
  }
}
console.log(`${n} loads, ${bad} with a failure or an error line`);
await context.close();
await browser.close();
