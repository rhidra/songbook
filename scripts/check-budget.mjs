// Enforces the spec's budget: app JS ≤ 200 KB gzip, excluding the lazy alphaTab chunks.
import { readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
const dir = 'dist/assets';
let total = 0;
for (const f of readdirSync(dir)) {
  if (!f.endsWith('.js') || /alphaTab|alphatab|workbox/i.test(f)) continue;
  total += gzipSync(readFileSync(`${dir}/${f}`)).length;
}
const kb = total / 1024;
console.log(`App JS gzip (excl. alphaTab): ${kb.toFixed(1)} KB (budget 200 KB)`);
if (kb > 200) process.exit(1);
