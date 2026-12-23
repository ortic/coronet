// Prints whether the headless Edge on a port was started muted: node cmdline.mjs [port]
import { chromium } from 'playwright-core';
const port = process.argv[2] || 9333;
const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
const page = await browser.contexts()[0].newPage();
await page.goto('edge://version');
const line = await page.evaluate(() => document.getElementById('command_line')?.textContent || document.body.innerText);
console.log(port, /--mute-audio/.test(line) ? 'muted (--mute-audio is on its command line)' : 'NOT muted', '| headless:', /--headless/.test(line));
await page.close();
await browser.close();
