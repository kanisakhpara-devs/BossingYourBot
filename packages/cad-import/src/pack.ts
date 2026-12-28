// Labels + parts.glb → the zip a team imports. Runs in Node (the labelling tool's server).
import { Document, NodeIO, type Material } from '@gltf-transform/core';
import { zipSync, strToU8 } from 'three/examples/jsm/libs/fflate.module.js';
import type { Vec3 } from '@bossingyourbot/protocol';
import { robotProblems, type RobotShell } from '@bossingyourbot/physics';
import { buildRobot, toBody, type Labels, type PartBox } from './label.js';
import { simplifyAbsolute } from './mesh.js';

/** Collision shapes are coarser than the picture (3 mm) and skip parts under 2 cm, as on the Starter Bot. */
const SHELL_ERROR = 0.003;
const SHELL_MIN = 0.02;

interface Soup {
  positions: number[];
  indices: number[];
}

/** Every triangle of the given parts, moved into the body frame and then relative to `origin`. */
function gather(doc: Document, ids: number[], move: (p: Vec3) => Vec3) {
  const nodes = (doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]!).listChildren();
  const out = new Map<Material | null, Soup>();
  const v: Vec3 = [0, 0, 0];
  for (const id of ids)
    for (const prim of nodes[id]?.getMesh()?.listPrimitives() ?? []) {
      const pos = prim.getAttribute('POSITION');
      const idx = prim.getIndices();
      if (!pos || !idx) continue;
      const soup = out.get(prim.getMaterial()) ?? { positions: [], indices: [] };
      out.set(prim.getMaterial(), soup);
      const base = soup.positions.length / 3;
      for (let i = 0; i < pos.getCount(); i++) soup.positions.push(...move(pos.getElement(i, v) as Vec3));
      for (let i = 0; i < idx.getCount(); i++) soup.indices.push(base + idx.getScalar(i));
    }
  return out;
}

export async function buildPack(partsGlb: Uint8Array, parts: PartBox[], labels: Labels, today: string) {
  const { robot, frame, nodes } = buildRobot(labels, parts, today);
  const problems = robotProblems(robot);
  if (problems.length) throw new Error(problems.join('\n'));
  const io = new NodeIO();
  const src = await io.readBinary(partsGlb);

  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene(robot.id);
  const made = new Map<string, ReturnType<Document['createNode']>>();
  const colours = new Map<string, Material>();
  for (const n of nodes) {
    const node = doc.createNode(n.name);
    made.set(n.name, node);
    const mesh = doc.createMesh(n.name);
    const soups = gather(src, n.parts, (p) => toBody(frame, p).map((v, i) => v - n.origin[i]!) as Vec3);
    for (const [material, { positions, indices }] of soups) {
      const colour = material?.getBaseColorFactor() ?? [0.6, 0.6, 0.6, 1];
      const key = colour.join();
      const m =
        colours.get(key) ??
        doc.createMaterial().setBaseColorFactor(colour).setMetallicFactor(0.1).setRoughnessFactor(0.7);
      colours.set(key, m);
      mesh.addPrimitive(
        doc
          .createPrimitive()
          .setMaterial(m)
          .setAttribute(
            'POSITION',
            doc.createAccessor().setType('VEC3').setArray(new Float32Array(positions)).setBuffer(buffer),
          )
          .setIndices(
            doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(indices)).setBuffer(buffer),
          ),
      );
    }
    if (mesh.listPrimitives().length) node.setMesh(mesh);
  }
  // each node sits at its origin relative to its parent's
  for (const n of nodes) {
    const parent = nodes.find((x) => x.name === n.parent);
    made.get(n.name)!.setTranslation(n.origin.map((v, i) => v - (parent?.origin[i] ?? 0)) as Vec3);
    if (parent) made.get(parent.name)!.addChild(made.get(n.name)!);
    else scene.addChild(made.get(n.name)!);
  }

  await simplifyAbsolute(src, SHELL_ERROR);
  const solid = (ids: number[]): Soup => {
    const big = ids.filter(
      (i) => Math.hypot(...parts[i]!.max.map((v, k) => v - parts[i]!.min[k]!)) >= SHELL_MIN,
    );
    const all: Soup = { positions: [], indices: [] };
    for (const s of gather(src, big, (p) => toBody(frame, p)).values()) {
      const base = all.positions.length / 3;
      for (const v of s.positions) all.positions.push(Math.round(v * 1e4) / 1e4);
      for (const i of s.indices) all.indices.push(base + i);
    }
    return all;
  };
  // wheels roll on the floor and rollers have their own soft contact, so neither is in the shape balls bounce off
  const shell: RobotShell = {
    ...solid(nodes.find((n) => n.name === 'body')!.parts),
    links: nodes
      .filter((n) => n.name.startsWith('joint:') && !n.name.startsWith('joint:steer'))
      .map((n) => ({ joint: n.name.slice(6), ...solid(n.parts) }))
      .filter((l) => l.indices.length),
  };
  return zipSync(
    {
      'robot.json': strToU8(JSON.stringify(robot, null, 2)),
      'robot.glb': await io.writeBinary(doc),
      'shell.json': strToU8(JSON.stringify(shell)),
    },
    { level: 6 },
  );
}
