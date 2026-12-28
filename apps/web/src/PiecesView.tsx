import { Suspense, useLayoutEffect, useMemo, useRef, type MutableRefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { PieceDef } from '@bossingyourbot/physics';
import type { Snaps } from './sim/useSim';

/** Real game-piece colours (manual §9.8), not theme colours: drivers look for these on the field. */
const COLOURS: Record<PieceDef['color'], string> = { yellow: '#f2c200', red: '#d42a2a', blue: '#1f5fd1' };

/** POLLEN and NECTAR balls, one instanced mesh per colour + size, moved from the physics snapshots. */
export function PiecesView({
  pieces,
  snapsRef,
  url,
}: {
  pieces: PieceDef[];
  snapsRef: MutableRefObject<Snaps>;
  /** balls.glb (build-balls.ts): the real balls with their holes. Plain spheres without it. */
  url?: string;
}) {
  const groups = useMemo(() => {
    const by = new Map<string, Group>();
    pieces.forEach((p, i) => {
      const key = `${p.color}/${p.kind}`;
      const g = by.get(key) ?? { kind: p.kind, color: p.color, r: p.r, index: [] };
      g.index.push(i);
      by.set(key, g);
    });
    return [...by.values()];
  }, [pieces]);
  return (
    <Suspense fallback={null}>
      {groups.map((g) => {
        const props = { ...g, pieces, snapsRef };
        const key = `${g.color}/${g.kind}`;
        return url ? <CadBalls key={key} url={url} {...props} /> : <Balls key={key} {...props} />;
      })}
    </Suspense>
  );
}

interface Group {
  kind: PieceDef['kind'];
  color: PieceDef['color'];
  r: number;
  index: number[];
}
type BallsProps = Group & { pieces: PieceDef[]; snapsRef: MutableRefObject<Snaps> };

function CadBalls({ url, ...props }: BallsProps & { url: string }) {
  const ball = useGLTF(url).nodes[props.kind] as THREE.Mesh;
  return <Balls {...props} geometry={ball.geometry} />;
}

const ONE = new THREE.Vector3(1, 1, 1);

function Balls({
  color,
  r,
  index,
  pieces,
  snapsRef,
  geometry,
}: BallsProps & { geometry?: THREE.BufferGeometry }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const [m, at, turn, to] = useMemo(
    () => [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Quaternion()],
    [],
  );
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
    const turns = last.state.pieceTurns;
    const before = prev?.state.pieceTurns ?? turns;
    index.forEach((i, k) => {
      const x = (j: number) => o[3 * i + j]! + (q[3 * i + j]! - o[3 * i + j]!) * a;
      turn.fromArray(before, 4 * i).slerp(to.fromArray(turns, 4 * i), a);
      im.setMatrixAt(k, m.compose(at.set(x(0), x(1), x(2)), turn, ONE));
    });
    im.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[geometry, undefined, index.length]} frustumCulled={false} castShadow>
      {!geometry && <sphereGeometry args={[r, 24, 16]} />}
      <meshStandardMaterial color={COLOURS[color]} roughness={0.6} />
    </instancedMesh>
  );
}
