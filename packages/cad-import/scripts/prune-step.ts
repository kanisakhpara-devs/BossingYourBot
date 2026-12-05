// Usage:
//   tsx --conditions=source scripts/prune-step.ts <in.step> --stats            heaviest parts first
//   tsx --conditions=source scripts/prune-step.ts <in.step> <out.step> <regex> drop parts whose name matches
import { readFile, writeFile } from 'node:fs/promises';
import { parseStep, partStats, pruneStep } from '../src/stepPrune.js';

const [input, out, pattern] = process.argv.slice(2);
if (!input || !out) throw new Error('usage: prune-step <in.step> (--stats | <out.step> <regex>)');
const t0 = Date.now();
const e = parseStep(await readFile(input, 'latin1'));
console.log(`parsed ${e.ids.length} entities in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
if (out === '--stats') {
  const byName = new Map<string, { n: number; bytes: number; entities: number }>();
  for (const s of partStats(e)) {
    const r = byName.get(s.name) ?? { n: 0, bytes: 0, entities: 0 };
    byName.set(s.name, { n: r.n + 1, bytes: r.bytes + s.bytes, entities: r.entities + s.entities });
  }
  const rows = [...byName].sort((a, b) => b[1].bytes - a[1].bytes);
  const total = rows.reduce((s, [, r]) => s + r.bytes, 0);
  console.log(`total geometry ${(total / 1e6).toFixed(0)} MB over ${rows.length} part names`);
  for (const [name, r] of rows.slice(0, 60))
    console.log(`${(r.bytes / 1e6).toFixed(1).padStart(7)} MB  ×${r.n}  ${name}`);
} else {
  const re = new RegExp(pattern ?? '^$');
  const r = pruneStep(e, (name) => re.test(name));
  await writeFile(out, r.text, 'latin1');
  console.log(
    `dropped ${r.droppedProducts.length} products (${[...new Set(r.droppedProducts)].join(', ')}); kept ${r.keptEntities}/${r.totalEntities} entities; wrote ${(r.text.length / 1e6).toFixed(0)} MB`,
  );
}
