// One way into a browser for the play tests.
// By default the Edge that dev/compare/edge.sh keeps running (real graphics card, remote-control port 9333,
// another address with CDP=...); with LOCAL=1 a Chromium of our own, drawing in software (slow).
import { chromium } from 'playwright-core';

export async function openBrowser(extraArgs = []) {
  if (process.env.LOCAL) {
    const exe = process.env.CHROME || process.env.HOME + '/.cache/ms-playwright/chromium-1254/chrome-linux-arm64/chrome';
    const browser = await chromium.launch({
      executablePath: exe,
      headless: true,
      args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-vulkan-surface', ...extraArgs],
    });
    return browser;
  }
  // (closing a browser reached this way only ends our own contexts and the connection; Edge itself keeps running)
  return chromium.connectOverCDP(process.env.CDP || 'http://127.0.0.1:9333');
}

/** A page of its own (own context, so nothing is left behind in the shared browser). */
export async function openPage(browser, options = {}) {
  const context = await browser.newContext(options);
  return context.newPage();
}
