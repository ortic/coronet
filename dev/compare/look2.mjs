import { display, scene } from './look.mjs';
const L = { shadowOpen: scene(38, 0.8, 's', 1.4), shadowDeep: scene(16, 0.8, 's', 1.4), asphalt: scene(131, 0.8, 's', 1.4), sky: scene(154, 0.8, 's', 1.4), cloud: scene(176, 0.8, 's', 1.4), flank: scene(185, 0.8, 's', 1.4), grass: scene(103, 0.8, 's', 1.4), hills: scene(141, 0.8, 's', 1.4) };
console.log(Object.fromEntries(Object.entries(L).map(([k, v]) => [k, +v.toFixed(3)])));
for (const [look, c, e] of [['s', 1.4, 0.8], ['s', 1.6, 0.8], ['s', 1.8, 0.8], ['s', 1.6, 0.75], ['s', 1.8, 0.75], ['s', 2.0, 0.78]]) console.log(look, c, e, JSON.stringify(Object.fromEntries(Object.entries(L).map(([k, v]) => [k, display(v, e, look, c)]))));
