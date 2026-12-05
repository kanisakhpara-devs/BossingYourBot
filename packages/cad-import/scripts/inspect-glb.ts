// Prints each top-level node of a GLB with its world bounding box (metres), to find wheels and axes.
// Usage: tsx --conditions=source scripts/inspect-glb.ts <file.glb> [filter]
import { NodeIO, type Node } from '@gltf-transform/core';
import { getBounds } from '@gltf-transform/core';

const [file, filter] = process.argv.slice(2);
if (!file) throw new Error('usage: inspect-glb <file.glb> [filter]');
const doc = await new NodeIO().read(file);
const scene = doc.getRoot().listScenes()[0]!;
const fmt = (v: number[]) => v.map((x) => x.toFixed(3)).join(', ');
const rows: string[] = [];
const visit = (n: Node, depth: number) => {
  const b = getBounds(n);
  if (!filter || n.getName().includes(filter))
    rows.push(`${'  '.repeat(depth)}${n.getName()}  min[${fmt(b.min)}] max[${fmt(b.max)}]`);
  if (depth < Number(process.env.DEPTH ?? 1)) n.listChildren().forEach((c) => visit(c, depth + 1));
};
scene.listChildren().forEach((n) => visit(n, 0));
console.log(rows.join('\n'));
console.log('scene bounds', getBounds(scene));
