// Like bench.mjs, but for a machine on which other programs use the graphics card at the same time: the frame rate
// is taken over many short windows and the best and the middle one are printed (the best is what the game would
// do if it had the card to itself).   node bench2.mjs <url> ...   env: W, H, WINDOWS (30), MS (350), CDP
import { chromium } from 'playwright-core';
const W = Number(process.env.W || 1920), H = Number(process.env.H || 1080);
const windows = Number(process.env.WINDOWS || 30), ms = Number(process.env.MS || 350);
const browser = await chromium.connectOverCDP(process.env.CDP || 'http://127.0.0.1:9334');
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
let index = -1;
for (const url of process.argv.slice(2)) {
  index++;
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));
  await page.goto(url);
  await page.waitForFunction('window.__ready === true', null, { timeout: 120000 });
  await page.waitForTimeout(2500);
  // EVAL: an expression run in the page first; `{i}` in it stands for the number of the address (0, 1, ...)
  if (process.env.EVAL) { console.log(JSON.stringify(await page.evaluate(process.env.EVAL.replaceAll('{i}', String(index))))); await page.waitForTimeout(800); }
  const r = await page.evaluate(async ([n, ms]) => {
    const gl = game.renderer.getContext();
    const out = [];
    for (let i = 0; i < n; i++) {
      gl.finish();
      const f0 = window.__frames, t0 = performance.now();
      await new Promise((res) => setTimeout(res, ms));
      gl.finish();
      out.push((window.__frames - f0) / ((performance.now() - t0) / 1000));
    }
    out.sort((a, b) => a - b);
    return { best: out[out.length - 2], mid: out[out.length >> 1], worst: out[1], calls: game.stats.calls, tris: game.stats.triangles, buffer: `${gl.drawingBufferWidth}x${gl.drawingBufferHeight}` };
  }, [windows, ms]);
  console.log(`best ${r.best.toFixed(0)} fps (${(1000 / r.best).toFixed(1)} ms)  middle ${r.mid.toFixed(0)}  worst ${r.worst.toFixed(0)}  ${r.calls} calls  ${(r.tris / 1e6).toFixed(2)} M tris  ${r.buffer}  ${url.replace(/^.*\?/, '?')}`);
  await page.close();
}
await context.close();
await browser.close();
