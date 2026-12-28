// STEP → glTF using OpenCascade (occt-import-js, WASM). Used by the sample-robot build script now,
// and by the STEP import milestone later (inside a Web Worker).
import { Document, type Node as GltfNode } from '@gltf-transform/core';

/** The subset of occt-import-js's result we use. */
export interface OcctMesh {
  name: string;
  color?: [number, number, number];
  attributes: { position: { array: number[] }; normal?: { array: number[] } };
  index: { array: number[] };
}
export interface OcctNode {
  name: string;
  meshes: number[];
  children: OcctNode[];
}
export interface OcctResult {
  success: boolean;
  root: OcctNode;
  meshes: OcctMesh[];
}

export interface StepReadOptions {
  /** Chord tolerance as a fraction of each shape's bounding box. Bigger = fewer triangles. */
  linearDeflection?: number;
  angularDeflection?: number;
  /** Chord tolerance in metres instead. Use for assemblies: one unbounded shape makes the ratio meaningless. */
  absoluteDeflection?: number;
}

type OcctModule = { ReadStepFile(data: Uint8Array, params: object | null): OcctResult };

export async function readStep(data: Uint8Array, opts: StepReadOptions = {}): Promise<OcctResult> {
  // occt-import-js ships as CommonJS without types.
  const factory = (await import('occt-import-js')).default as unknown as () => Promise<OcctModule>;
  const occt = await factory();
  const res = occt.ReadStepFile(data, {
    linearUnit: 'meter',
    ...(opts.absoluteDeflection
      ? { linearDeflectionType: 'absolute_value', linearDeflection: opts.absoluteDeflection }
      : { linearDeflectionType: 'bounding_box_ratio', linearDeflection: opts.linearDeflection ?? 0.002 }),
    angularDeflection: opts.angularDeflection ?? 0.5,
  });
  if (!res.success) throw new Error('OpenCascade could not read this STEP file.');
  return res;
}

/**
 * Builds a glTF document mirroring the STEP assembly tree. Node names are the STEP part/assembly names,
 * so later steps can find parts by name (e.g. goBILDA SKUs). Positions are already in assembly space.
 */
export function occtToGltf(res: OcctResult): Document {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene('step');
  const materials = new Map<string, ReturnType<Document['createMaterial']>>();

  const material = (c: [number, number, number] | undefined) => {
    const rgb = c ?? [0.6, 0.6, 0.6];
    const key = rgb.map((v) => v.toFixed(3)).join(',');
    let m = materials.get(key);
    if (!m) {
      m = doc
        .createMaterial(key)
        .setBaseColorFactor([rgb[0], rgb[1], rgb[2], 1])
        .setMetallicFactor(0.1)
        .setRoughnessFactor(0.7);
      materials.set(key, m);
    }
    return m;
  };

  const used = new Set<number>();
  const visit = (n: OcctNode): GltfNode => {
    const node = doc.createNode(n.name);
    for (const mi of n.meshes) {
      used.add(mi);
      const src = res.meshes[mi];
      if (!src || src.attributes.position.array.length === 0) continue;
      // Some meshes come back without an index buffer: their vertices are already in triangle order.
      const idx = src.index?.array?.length
        ? src.index.array
        : Array.from({ length: src.attributes.position.array.length / 3 }, (_, i) => i);
      const prim = doc
        .createPrimitive()
        .setAttribute(
          'POSITION',
          doc
            .createAccessor()
            .setType('VEC3')
            .setArray(new Float32Array(src.attributes.position.array))
            .setBuffer(buffer),
        )
        .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(idx)).setBuffer(buffer))
        .setMaterial(material(src.color));
      if (src.attributes.normal) {
        prim.setAttribute(
          'NORMAL',
          doc
            .createAccessor()
            .setType('VEC3')
            .setArray(new Float32Array(src.attributes.normal.array))
            .setBuffer(buffer),
        );
      }
      node.addChild(doc.createNode(src.name).setMesh(doc.createMesh(src.name).addPrimitive(prim)));
    }
    for (const c of n.children) node.addChild(visit(c));
    return node;
  };
  const root = visit(res.root);
  // Some exports (e.g. the goBILDA Starter Bot) give an assembly tree with no mesh links; keep those meshes
  // anyway, named by their own STEP names, under an 'unlinked' node.
  const unlinked = res.meshes.map((_, i) => i).filter((i) => !used.has(i));
  if (unlinked.length) root.addChild(visit({ name: 'unlinked', meshes: unlinked, children: [] }));
  scene.addChild(root);
  return doc;
}

/**
 * OpenCascade says nothing when it runs out of memory: the shapes it did not get to just come back empty. A few empty ones
 * are normal (sketches, construction surfaces); more than that means that parts of the robot would be missing.
 */
export function checkShapes(res: OcctResult) {
  const empty = res.meshes.filter((m) => !m.index?.array?.length).length;
  if (empty * 20 > res.meshes.length)
    throw new Error(
      `${empty} of ${res.meshes.length} shapes came out empty, so there was not enough memory for this file. Close other programs and try again, or take detailed parts such as screws out of the CAD.`,
    );
}
