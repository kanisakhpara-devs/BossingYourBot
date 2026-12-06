// Mesh clean-up shared by the field and robot build scripts.
import type { Document } from '@gltf-transform/core';
import { simplifyPrimitive } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

/**
 * OpenCascade gives every CAD face its own vertices (normals differ along edges), so faces share no vertices and
 * the simplifier must keep every face edge. Dropping normals lets weld() join faces; three.js then flat-shades.
 */
export function stripNormals(doc: Document) {
  for (const m of doc.getRoot().listMeshes())
    for (const p of m.listPrimitives()) p.setAttribute('NORMAL', null);
}

/**
 * Simplifies every mesh to at most `maxError` metres of surface deviation. meshoptimizer's own error is a fraction
 * of each mesh's size, which flattens long thin parts (a 3% error on a 20 cm shaft is 6 mm) and short bars on
 * big assemblies (a 5 cm foot bar inside the 1.3 m HIVE frame), so the fraction is set per mesh here.
 */
export async function simplifyAbsolute(doc: Document, maxError: number) {
  await MeshoptSimplifier.ready;
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION');
      if (!pos || !prim.getIndices()) continue;
      const min = pos.getMin([0, 0, 0]);
      const max = pos.getMax([0, 0, 0]);
      const size = Math.max(...max.map((v, i) => v - min[i]!));
      if (size > 0)
        simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: 0, error: maxError / size });
    }
}
