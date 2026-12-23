// usage: node ev.mjs <url> <js expression> — evaluates in the page (through the running Edge) once the game is ready
import { chromium } from 'playwright-core';
const [url, expr] = process.argv.slice(2);
const browser = await chromium.connectOverCDP(process.env.CDP || 'http://127.0.0.1:9333');
const context = browser.contexts()[0] || (await browser.newContext());
const page = await context.newPage();
await page.setViewportSize({ width: Number(process.env.W || 1280), height: Number(process.env.H || 720) });
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ready, null, { timeout: Number(process.env.TIMEOUT || 120000) });
  await page.waitForTimeout(Number(process.env.WAIT || 500));
  console.log(JSON.stringify(await page.evaluate(expr)));
} finally { await page.close(); }
process.exit(0);
