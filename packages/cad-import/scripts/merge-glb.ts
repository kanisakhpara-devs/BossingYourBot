// Joins the GLBs that step-batches.ts + step-to-glb.ts produced into one. Every batch also carries the geometry
// of the assemblies themselves (shared.glb converts that alone), so meshes that match one in shared.glb are
// dropped from the batches and shared.glb is added once. All meshes are already in assembly space.
// Usage: tsx --conditions=source scripts/merge-glb.ts <out.glb> <shared.glb> <batch.glb>...
import { NodeIO, type Document, type Mesh } from '@gltf-transform/core';
import { mergeDocuments, prune, unpartition } from '@gltf-transform/functions';

const [output, shared, ...batches] = process.argv.slice(2);
if (!output || !shared || !batches.length)
  throw new Error('usage: merge-glb <out.glb> <shared.glb> <batch.glb>...');
const io = new NodeIO();

/** Vertex count + first vertex: enough to recognise the same triangulated shape converted twice. */
const signature = (m: Mesh) =>
  m
    .listPrimitives()
    .map((p) => {
      const pos = p.getAttribute('POSITION');
      return pos ? `${pos.getCount()}:${pos.getElement(0, [0, 0, 0]).map((v) => v.toFixed(5))}` : '';
    })
    .join('|');

const base = await io.read(shared);
const known = new Set(base.getRoot().listMeshes().map(signature));
const sceneOf = (d: Document) => d.getRoot().getDefaultScene() ?? d.getRoot().listScenes()[0]!;
const target = sceneOf(base);
for (const file of batches) {
  const doc = await io.read(file);
  let dropped = 0;
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (mesh && known.has(signature(mesh))) {
      node.setMesh(null);
      dropped++;
    }
  }
  await doc.transform(prune());
  const map = mergeDocuments(base, doc);
  // mergeDocuments copies scenes; move the batch's root nodes under the shared scene.
  for (const scene of doc.getRoot().listScenes()) {
    const copy = map.get(scene) as typeof target;
    for (const child of copy.listChildren()) target.addChild(child);
    copy.dispose();
  }
  console.log(`${file}: ${doc.getRoot().listMeshes().length} meshes added, ${dropped} shared dropped`);
}
await base.transform(unpartition(), prune());
await io.write(output, base);
console.log(`wrote ${output}: ${base.getRoot().listMeshes().length} meshes`);
