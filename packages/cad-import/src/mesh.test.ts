import { describe, expect, it } from 'vitest';
import { Document } from '@gltf-transform/core';
import { simplifyAbsolute } from './mesh.js';

/** A 1 m square grid with 2 mm bumps: the bumps survive a 0.5 mm limit and vanish under a 5 mm one. */
function bumpyPlane() {
  const doc = new Document();
  const n = 40;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++)
      pos.push(i / n, j / n, 0.002 * Math.sin((i * Math.PI) / 4) * Math.sin((j * Math.PI) / 4));
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i;
      idx.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1);
    }
  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(pos)))
    .setIndices(doc.createAccessor().setArray(new Uint32Array(idx)));
  doc.createMesh().addPrimitive(prim);
  return { doc, tris: () => prim.getIndices()!.getCount() / 3 };
}

describe('simplifyAbsolute', () => {
  it('keeps features bigger than the limit, in metres, whatever the mesh size', async () => {
    const fine = bumpyPlane();
    await simplifyAbsolute(fine.doc, 0.0005);
    expect(fine.tris()).toBeGreaterThan(500);
    const coarse = bumpyPlane();
    await simplifyAbsolute(coarse.doc, 0.005);
    expect(coarse.tris()).toBeLessThan(100);
  });
});
