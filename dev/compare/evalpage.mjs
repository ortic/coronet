// usage: node evalpage.mjs <url> <js expression evaluated in the page once window.__ready or the title shows>
import { chromium } from 'playwright-core';
const [url, expr] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1254/chrome-linux-arm64/chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: Number(process.env.W || 480), height: Number(process.env.H || 270) } });
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));
page.on('console', (m) => { if (m.type() === 'error') console.log('[error]', m.text().slice(0, 300)); });
await page.goto(url);
await page.waitForFunction(() => window.game && window.game.world, null, { timeout: Number(process.env.TIMEOUT || 900000) });
await page.waitForTimeout(3000);
console.log(JSON.stringify(await page.evaluate(expr)));
if (process.env.SHOT) { await page.waitForTimeout(Number(process.env.WAIT || 4000)); await page.screenshot({ path: process.env.SHOT, timeout: 240000 }); }
await browser.close();
