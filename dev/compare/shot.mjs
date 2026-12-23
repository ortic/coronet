// Pictures of the game or of a viewer page, taken in a browser without a window.
//   node shot.mjs <out.png> <url>
//   node shot.mjs --multi <out prefix> <url1> <url2> ...        -> <prefix>1.png, <prefix>2.png ...
//   node shot.mjs --set <out folder> name1=<url1> name2=<url2>  -> <folder>/name1.png ...
// env: W, H (1280x720), DPR (1), WAIT (ms after the page says it is ready), TIMEOUT, LOG=1 (page console),
//      CDP (address of a running browser's remote-control port; default http://127.0.0.1:9333, which is where
//      dev/compare/edge.sh starts Windows Edge: it draws on the real graphics card),
//      LOCAL=1 (start the Chromium of playwright here instead; it draws in software, minutes per picture)
import { chromium } from 'playwright-core';
const args = process.argv.slice(2);
const W = Number(process.env.W || 1280), H = Number(process.env.H || 720), DPR = Number(process.env.DPR || 1);
const wait = Number(process.env.WAIT || 0);
let browser;
if (process.env.LOCAL === '1') {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || process.env.HOME + '/.cache/ms-playwright/chromium-1254/chrome-linux-arm64/chrome',
    headless: true,
    args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-vulkan-surface'],
  });
} else {
  browser = await chromium.connectOverCDP(process.env.CDP || 'http://127.0.0.1:9333');
}
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
async function shot(out, url, name) {
  const page = await context.newPage();
  page.on('console', (m) => { if (process.env.LOG || m.type() === 'error' || m.type() === 'warning') console.log(`[${m.type()}]`, m.text().slice(0, 600)); });
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 800)));
  const t = Date.now();
  // (the machine's network sometimes changes under the browser, which fails whatever is being fetched: try again then)
  for (let attempt = 1; attempt <= 4; attempt++) {
    let failed = false;
    const onFail = (e) => { if (/Failed to fetch|NETWORK_CHANGED/.test(String(e))) failed = true; };
    page.on('pageerror', onFail);
    const onConsole = (m) => { if (m.type() === 'error' && /NETWORK_CHANGED|Failed to fetch dynamically/.test(m.text())) failed = true; };
    page.on('console', onConsole);
    try { await page.goto(url); } catch (e) { failed = true; }
    let ready = false;
    const limit = Date.now() + Number(process.env.TIMEOUT || 150000);
    while (!ready && !failed && Date.now() < limit) {
      try { await page.waitForFunction('window.__ready === true', null, { timeout: 2000 }); ready = true; } catch (e) {}
    }
    page.off('pageerror', onFail);
    page.off('console', onConsole);
    if (ready) break;
    console.log(failed ? `network trouble, attempt ${attempt}` : 'ready timeout');
    if (!failed) break;
    await page.waitForTimeout(1500);
  }
  if (wait) await page.waitForTimeout(wait);
  // EVAL: an expression run in the page before the picture is taken (WAIT2 ms are given for it to show, default 700);
  // `{name}` in it stands for the picture's name with --set
  if (process.env.EVAL) {
    try { console.log(JSON.stringify(await page.evaluate(process.env.EVAL.replaceAll('{name}', name || '')))); } catch (e) { console.log('[eval]', String(e).slice(0, 400)); }
    await page.waitForTimeout(Number(process.env.WAIT2 || 700));
  }
  try { const st = await page.evaluate('window.game ? JSON.stringify({ms: Math.round(game.stats.ms * 10) / 10, calls: game.stats.calls, tris: game.stats.triangles, frames: window.__frames}) : ""'); if (st) console.log(st); } catch (e) {}
  await page.screenshot({ path: out, timeout: Number(process.env.SHOT_TIMEOUT || 240000) });
  console.log(out, (Date.now() - t) + 'ms');
  await page.close();
}
if (args[0] === '--multi') {
  const prefix = args[1];
  for (let i = 2; i < args.length; i++) await shot(`${prefix}${i - 1}.png`, args[i]);
} else if (args[0] === '--set') {
  for (const a of args.slice(2)) {
    const k = a.indexOf('=');
    await shot(`${args[1]}/${a.slice(0, k)}.png`, a.slice(k + 1), a.slice(0, k));
  }
} else {
  await shot(args[0], args[1]);
}
await context.close();
await browser.close();
