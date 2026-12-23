// Says which graphics card the browser started by edge.sh draws with (vendor, renderer, WebGL version):
//   node cdptest.mjs      env: CDP (http://127.0.0.1:9333)
import { chromium } from 'playwright-core';
const browser = await chromium.connectOverCDP(process.env.CDP || 'http://127.0.0.1:9333');
const ctx = browser.contexts()[0] || await browser.newContext();
const page = await ctx.newPage();
await page.setViewportSize({ width: 1280, height: 720 });
await page.goto('about:blank');
const r = await page.evaluate(() => {
  const c = document.createElement('canvas');
  const gl = c.getContext('webgl2');
  if (!gl) return 'no webgl2';
  const e = gl.getExtension('WEBGL_debug_renderer_info');
  return (e ? gl.getParameter(e.UNMASKED_VENDOR_WEBGL) + ' | ' + gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'no ext') + ' | ' + gl.getParameter(gl.VERSION) + ' | dpr ' + devicePixelRatio + ' | ' + innerWidth + 'x' + innerHeight;
});
console.log(r);
await page.close();
await browser.close();
