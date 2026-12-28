// Turns a converted CAD file into separate, light parts the labelling tool can select.
import { Document, getBounds, type mat4 } from '@gltf-transform/core';
import { dedup, prune, transformMesh, weld } from '@gltf-transform/functions';
import type { PartBox } from './label.js';
import { simplifyAbsolute, stripNormals } from './mesh.js';

/** Parts smaller than this (box diagonal, m) are screws and nuts: invisible at sim scale. */
const MIN_SIZE = 0.012;

export async function splitParts(doc: Document) {
  const root = doc.getRoot();
  const scene = root.getDefaultScene() ?? root.listScenes()[0]!;
  const found: {
    name: string;
    node: ReturnType<typeof root.listNodes>[number];
    world: mat4;
    box: ReturnType<typeof getBounds>;
  }[] = [];
  let dropped = 0;
  const visit = (node: (typeof found)[number]['node'], path: string) => {
    const name = node.getName();
    // the part's own name, or the nearest assembly's when the CAD gave none
    const label = name && name !== 'undefined' && name !== 'unlinked' ? name : path;
    if (node.getMesh()) {
      const b = getBounds(node);
      if (Math.hypot(...b.max.map((v, i) => v - b.min[i]!)) >= MIN_SIZE)
        found.push({ name: label, node, world: node.getWorldMatrix(), box: b });
      else dropped++;
    }
    node.listChildren().forEach((c) => visit(c, label));
  };
  scene.listChildren().forEach((n) => visit(n, 'Part'));

  const flat = doc.createScene('parts');
  for (const [i, { node, world }] of found.entries()) {
    const mesh = node.getMesh()!.clone();
    for (const p of mesh.listPrimitives()) mesh.removePrimitive(p).addPrimitive(p.clone());
    transformMesh(mesh, world);
    flat.addChild(doc.createNode(String(i)).setMesh(mesh));
  }
  root.setDefaultScene(flat);
  scene.dispose();
  for (const { node } of found) node.dispose();
  await doc.transform(
    prune(),
    stripNormals,
    weld(),
    (d: Document) => simplifyAbsolute(d, 0.0005),
    dedup(),
    prune(),
  );

  const parts: PartBox[] = flat.listChildren().map((n, i) => {
    // simplified away to nothing: its size from before that
    const now = getBounds(n);
    const b = now.min.every(Number.isFinite) ? now : found[i]!.box;
    return { name: found[i]!.name, min: [...b.min] as PartBox['min'], max: [...b.max] as PartBox['max'] };
  });
  return { doc, parts, dropped };
}
