// By how much must a surface's albedo change so that its picture value goes from `ours` to `target`?
// usage: node match.mjs <exposure> <contrast> name=ours_r,ours_g,ours_b:target_r,target_g,target_b ...
import { display, scene } from './look.mjs';
const [e, c, ...rest] = process.argv.slice(2);
for (const a of rest) {
  const [name, v] = a.split('=');
  const [o, t] = v.split(':').map((x) => x.split(',').map(Number));
  const f = o.map((ov, i) => scene(t[i], +e, 's', +c) / scene(ov, +e, 's', +c));
  console.log(name, f.map((x) => +x.toFixed(3)).join(' '));
}
