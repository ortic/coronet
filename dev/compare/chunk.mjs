// Prints one shader chunk of three.js as it stands in the build: node chunk.mjs <three.module.js> <chunk name>
// (for example: node dev/compare/chunk.mjs vendor/three/build/three.module.js envmap_physical_pars_fragment)
import { readFileSync } from 'node:fs';
const s = readFileSync(process.argv[2], 'utf8');
const name = process.argv[3];
const at = s.indexOf(`var ${name} = "`);
const start = s.indexOf('"', at);
let end = start + 1;
while (s[end] !== '"' || s[end - 1] === '\\') end++;
console.log(JSON.parse(s.slice(start, end + 1)));
