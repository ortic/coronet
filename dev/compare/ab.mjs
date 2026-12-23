// What one thing costs, measured inside one page by switching it on and off in turn, so that whatever else loads
// the graphics card falls on both states alike.
//   ON="<js>" OFF="<js>" node ab.mjs <url>     env: W, H (1920x1080), ROUNDS (14), MS (350), CDP (http://127.0.0.1:9334)
// Prints the time one frame takes in each state (the middle and the best of the rounds) and the difference.
import { chromium } from 'playwright-core';
const W = Number(process.env.W || 1920), H = Number(process.env.H || 1080);
const rounds = Number(process.env.ROUNDS || 14), span = Number(process.env.MS || 350);
const browser = await chromium.connectOverCDP(process.env.CDP || 'http://127.0.0.1:9334');
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
for (const url of process.argv.slice(2)) {
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));
  await page.goto(url);
  await page.waitForFunction('window.__ready === true', null, { timeout: 120000 });
  await page.waitForTimeout(2500);
  const r = await page.evaluate(async ([on, off, rounds, span]) => {
    const gl = game.renderer.getContext();
    const run = { on: new Function(on), off: new Function(off) };
    const ms = async () => {
      await new Promise((res) => setTimeout(res, 120));
      gl.finish();
      const f0 = window.__frames, t0 = performance.now();
      await new Promise((res) => setTimeout(res, span));
      gl.finish();
      return (performance.now() - t0) / Math.max(window.__frames - f0, 1);
    };
    const out = { on: [], off: [] };
    for (let i = 0; i < rounds; i++) {
      for (const k of i % 2 ? ['on', 'off'] : ['off', 'on']) { run[k](); out[k].push(await ms()); }
    }
    run.on();
    const mid = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
    const paired = out.on.map((v, i) => v - out.off[i]);
    return { on: mid(out.on), off: mid(out.off), bestOn: Math.min(...out.on), bestOff: Math.min(...out.off), diff: mid(paired) };
  }, [process.env.ON || '', process.env.OFF || '', rounds, span]);
  console.log(`on ${r.on.toFixed(2)} ms (best ${r.bestOn.toFixed(2)})  off ${r.off.toFixed(2)} ms (best ${r.bestOff.toFixed(2)})  middle of the paired differences ${r.diff >= 0 ? '+' : ''}${r.diff.toFixed(2)} ms  ${url.replace(/^.*\?/, '?')}`);
  await page.close();
}
await context.close();
await browser.close();
