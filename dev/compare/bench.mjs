// How fast does the game draw? Counts frames over a few seconds in a browser started without a frame-rate limit
// (see the second Edge in WEITER.md: --disable-gpu-vsync --disable-frame-rate-limit, remote-control port 9334).
//   node bench.mjs <url> [<url> ...]      env: W, H (1920x1080), DPR (1), SECONDS (4), CDP (http://127.0.0.1:9334)
// Prints frames per second, the time one frame takes, draw calls and triangles. gl.finish() is called once
// before and after, so that the graphics card's own queue does not flatter the number.
import { chromium } from 'playwright-core';
const W = Number(process.env.W || 1920), H = Number(process.env.H || 1080), DPR = Number(process.env.DPR || 1);
const seconds = Number(process.env.SECONDS || 4);
const browser = await chromium.connectOverCDP(process.env.CDP || 'http://127.0.0.1:9334');
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
for (const url of process.argv.slice(2)) {
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));
  await page.goto(url);
  await page.waitForFunction('window.__ready === true', null, { timeout: 120000 });
  await page.waitForTimeout(2500);
  const r = await page.evaluate(async (ms) => {
    const gl = game.renderer.getContext();
    gl.finish();
    const f0 = window.__frames, t0 = performance.now();
    await new Promise((res) => setTimeout(res, ms));
    gl.finish();
    const f1 = window.__frames, t1 = performance.now();
    return { fps: (f1 - f0) / ((t1 - t0) / 1000), calls: game.stats.calls, tris: game.stats.triangles, cpu: game.stats.ms, buffer: `${gl.drawingBufferWidth}x${gl.drawingBufferHeight}` };
  }, seconds * 1000);
  console.log(`${r.fps.toFixed(1)} fps  ${(1000 / r.fps).toFixed(2)} ms  cpu ${r.cpu.toFixed(1)} ms  ${r.calls} calls  ${(r.tris / 1e6).toFixed(2)} M tris  ${r.buffer}  ${url.replace(/^.*\?/, '?')}`);
  await page.close();
}
await context.close();
await browser.close();
