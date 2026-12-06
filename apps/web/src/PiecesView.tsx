import { useLayoutEffect, useMemo, useRef, type MutableRefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { PieceDef } from '@simbot/physics';
import type { Snaps } from './sim/useSim';

/** Real game-piece colours (manual §9.8), not theme colours: drivers look for these on the field. */
const COLOURS: Record<PieceDef['color'], string> = { yellow: '#f2c200', red: '#d42a2a', blue: '#1f5fd1' };

/** POLLEN and NECTAR balls, one instanced mesh per colour + size, moved from the physics snapshots. */
export function PiecesView({ pieces, snapsRef }: { pieces: PieceDef[]; snapsRef: MutableRefObject<Snaps> }) {
  const groups = useMemo(() => {
    const by = new Map<string, { color: PieceDef['color']; r: number; index: number[] }>();
    pieces.forEach((p, i) => {
      const key = `${p.color}/${p.kind}`;
      const g = by.get(key) ?? { color: p.color, r: p.r, index: [] };
      g.index.push(i);
      by.set(key, g);
    });
    return [...by.values()];
  }, [pieces]);
  return (
    <>
      {groups.map((g) => (
        <Balls key={`${g.color}${g.r}`} {...g} pieces={pieces} snapsRef={snapsRef} />
      ))}
    </>
  );
}

function Balls({
  color,
  r,
  index,
  pieces,
  snapsRef,
}: {
  color: PieceDef['color'];
  r: number;
  index: number[];
  pieces: PieceDef[];
  snapsRef: MutableRefObject<Snaps>;
}) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const m = useMemo(() => new THREE.Matrix4(), []);
  // Until the worker sends its first snapshot, show the balls where the CAD has them.
  useLayoutEffect(() => {
    index.forEach((i, k) => mesh.current?.setMatrixAt(k, m.makeTranslation(...pieces[i]!.p)));
    if (mesh.current) mesh.current.instanceMatrix.needsUpdate = true;
  }, [index, pieces, m]);
  useFrame(() => {
    const { prev, last } = snapsRef.current;
    const im = mesh.current;
    if (!last || !im || last.state.pieces.length < pieces.length * 3) return;
    const a = prev
      ? Math.min(Math.max((performance.now() - last.at) / Math.max(last.at - prev.at, 1), 0), 1)
      : 1;
    const q = last.state.pieces;
    const o = prev?.state.pieces ?? q;
    index.forEach((i, k) => {
      const at = (j: number) => o[3 * i + j]! + (q[3 * i + j]! - o[3 * i + j]!) * a;
      im.setMatrixAt(k, m.makeTranslation(at(0), at(1), at(2)));
    });
    im.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, index.length]} frustumCulled={false}>
      <sphereGeometry args={[r, 24, 16]} />
      <meshStandardMaterial color={COLOURS[color]} roughness={0.6} />
    </instancedMesh>
  );
}
