// Package B: what each part costs, measured inside one page by switching it on and off in turn (several
// times each way, best window of each), so that the load of the other jobs on this machine falls on both alike.
//   node b_toggle.mjs <url> [<url> ...]      env: W, H (1920x1080), CDP (http://127.0.0.1:9334), ONLY (comma list of toggles)
import { chromium } from 'playwright-core';
const W = Number(process.env.W || 1920), H = Number(process.env.H || 1080);
const browser = await chromium.connectOverCDP(process.env.CDP || 'http://127.0.0.1:9334');
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
for (const url of process.argv.slice(2)) {
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));
  await page.goto(url);
  await page.waitForFunction('window.__ready === true', null, { timeout: 120000 });
  await page.waitForTimeout(2500);
  const r = await page.evaluate(async (only) => {
    const gl = game.renderer.getContext();
    const w = game.world;
    const ms = async (span) => {
      gl.finish();
      const f0 = window.__frames, t0 = performance.now();
      await new Promise((res) => setTimeout(res, span));
      gl.finish();
      return (performance.now() - t0) / Math.max(window.__frames - f0, 1);
    };
    const land = w.terrain.group.children;
    const cover = w.grass.cover.layers.map((l) => l.mesh);
    const coverCasters = cover.filter((m) => m.castShadow);
    const casters = [], receivers = [];
    w.forest.group.traverse((o) => { if (o.isMesh && o.castShadow) casters.push(o); if (o.isMesh && o.receiveShadow) receivers.push(o); });
    const toggles = {
      landShadow: (on) => land.forEach((m) => { m.receiveShadow = on; }),
      coverVisible: (on) => { w.grass.group.visible = on; },
      coverReceive: (on) => cover.forEach((m) => { m.receiveShadow = on; }),
      coverCast: (on) => coverCasters.forEach((m) => { m.castShadow = on; }),
      forestVisible: (on) => { w.forest.group.visible = on; },
      forestCast: (on) => casters.forEach((m) => { m.castShadow = on; }),
      forestReceive: (on) => receivers.forEach((m) => { m.receiveShadow = on; }),
    };
    const out = { start: +(await ms(1000)).toFixed(1) };
    for (const [name, set] of Object.entries(toggles)) {
      if (only && !only.includes(name)) continue;
      let a = 1e9, b = 1e9;
      for (let i = 0; i < 5; i++) {
        set(true); await ms(100); a = Math.min(a, await ms(400));
        set(false); await ms(100); b = Math.min(b, await ms(400));
      }
      set(true);
      out[name] = `${a.toFixed(1)} ms on, ${b.toFixed(1)} ms off: costs ${(a - b).toFixed(1)} ms`;
    }
    out.end = +(await ms(1000)).toFixed(1);
    out.counts = JSON.stringify({ casters: casters.length, receivers: receivers.length, cover: cover.length, coverCasters: coverCasters.length });
    return out;
  }, process.env.ONLY ? process.env.ONLY.split(',') : null);
  console.log(url.replace(/^.*\?/, '?'));
  for (const [k, v] of Object.entries(r)) console.log('  ', k, v);
  await page.close();
}
await context.close();
await browser.close();
