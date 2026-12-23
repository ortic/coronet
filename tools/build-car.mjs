// Builds assets/coronet.json: every mesh of the 1967 Coronet R/T.
// Run with:  node tools/build-car.mjs                 (final quality)
//            node tools/build-car.mjs --draft          (coarser grid, for shape work)
//            node tools/build-car.mjs --out <file>     (write somewhere else)
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { AssetWriter } from './lib/pack.mjs';
import * as S from './coronet/shape.mjs';
import { buildSkin, buildEnd, buildLining, buildGlass, buildWell } from './coronet/body.mjs';
import { buildWheel } from './coronet/wheel.mjs';
import { buildExterior, anchors } from './coronet/exterior.mjs';
import { buildInterior, interiorNodes } from './coronet/interior.mjs';

const args = process.argv.slice(2);
const draft = args.includes('--draft');
const outArg = args.indexOf('--out');
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outFile = outArg >= 0 ? path.resolve(args[outArg + 1]) : path.join(root, 'assets', 'coronet.json');
const t0 = Date.now();
const log = (s) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${s}`);

const out = new AssetWriter();
const skin = buildSkin(draft ? 0.6 : 1);
const ends = [buildEnd(true, skin.A), buildEnd(false, skin.A)];
for (const e of ends) skin.paint.append(e.paint);
out.add('body_paint', 'paint', skin.paint.geo(), 'body', { mirror: true });
out.add('cavity', 'blackTrim', ends[0].dark.append(ends[1].dark).geo(), 'body', { mirror: true });
const shell = buildLining(skin.A, skin.B);
out.add('body_lining', 'lining', shell.lining.geo(), 'body', { mirror: true });
out.add('window_frames', 'garnish', shell.walls.geo(), 'body', { mirror: true });
out.add('glass', 'glass', buildGlass().geo(), 'body', { mirror: true });
skin.floor.append(buildWell(S.DIM.archF)).append(buildWell(S.DIM.archR));
log('lining, glass, wheel houses');
const exterior = buildExterior({ front: ends[0], rear: ends[1] }, log);
// painted add-ons go into their own mesh; the rest by material
for (const part of exterior) out.add(part.name, part.material, part.geo, part.node);
log('exterior');
for (const part of buildInterior()) out.add(part.name, part.material, part.geo, part.node, { mirror: part.mirror });
log('interior');
out.add('body_floor', 'underbody', skin.floor.geo(), 'body', { mirror: true });
log(`skin: ${skin.paint.idx.length / 3 + skin.floor.idx.length / 3} triangles a side`);

for (const part of buildWheel()) out.add(part.name, part.material, part.geo, part.node);

out.extra.dim = S.DIM;
out.extra.nodes = interiorNodes();
out.extra.anchors = anchors(ends[0], ends[1]);
const bytes = out.write(outFile);
log(`wrote ${outFile}: ${out.meshes.length} meshes, ${out.triangles} triangles, ${(bytes / 1e6).toFixed(2)} MB of vertex data`);
