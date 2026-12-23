// Lists what the artifact is made of and splits it into batches for publish_files.
// usage: node publist.mjs <project folder> [max MiB per batch]
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
const root = process.argv[2];
const maxBytes = (Number(process.argv[3]) || 40) * 1024 * 1024;
const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p);
    else files.push({ as: relative(root, p), path: p, size: st.size });
  }
};
files.push({ as: 'index.html', path: join(root, 'index.html'), size: statSync(join(root, 'index.html')).size });
walk(join(root, 'src'));
walk(join(root, 'assets'));
const batches = [[]];
let sum = 0;
for (const f of files) {
  if (sum + f.size > maxBytes || batches[batches.length - 1].length >= 200) {
    batches.push([]);
    sum = 0;
  }
  batches[batches.length - 1].push(f);
  sum += f.size;
}
let total = 0;
batches.forEach((b, i) => {
  const bytes = b.reduce((a, f) => a + f.size, 0);
  total += bytes;
  console.log(`batch ${i + 1}: ${b.length} files, ${(bytes / 1048576).toFixed(1)} MiB`);
  writeFileSync(`${process.argv[4] || '.'}/batch${i + 1}.json`, JSON.stringify(b.map(({ as, path }) => ({ as, path }))));
});
console.log(`${files.length} files, ${(total / 1048576).toFixed(1)} MiB in all; largest:`);
for (const f of [...files].sort((a, b) => b.size - a.size).slice(0, 8)) console.log(`  ${(f.size / 1048576).toFixed(2)} MiB ${f.as}`);
writeFileSync(`${process.argv[4] || '.'}/all.txt`, files.map((f) => f.as).join('\n') + '\n');
