// three.js, loaded once for the whole game and handed on as `THREE`.
//
// Played from this folder (node serve.mjs, or under Node for the tests in dev/tests) it is the
// copy in vendor/; anywhere else it comes from the CDN. Add ?cdn to the address to try the CDN
// from a local server. Every module of the game imports it from here, so there is one instance
// and no import map to keep in step.
const VERSION = '0.170.0';
const CDN = `https://cdn.jsdelivr.net/npm/three@${VERSION}/build/three.module.js`;

const page = typeof location === 'undefined' ? null : location;
const local =
  !page ||
  (!/[?&]cdn\b/.test(page.search) && (/^(localhost$|127\.0\.0\.1$|\[::1\]$|10\.|192\.168\.)/.test(page.hostname) || page.hostname.endsWith('.local')));

export const THREE = await import(local ? new URL('../vendor/three/build/three.module.js', import.meta.url).href : CDN);
