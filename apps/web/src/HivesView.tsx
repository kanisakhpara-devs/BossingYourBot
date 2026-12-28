import { Suspense, useMemo, useRef, type MutableRefObject } from 'react';
import { shade } from './FieldScene';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import type * as THREE from 'three';
import { hivePivot, type StaticMesh } from '@bossingyourbot/physics';
import type { Snaps } from './sim/useSim';

/**
 * The tipping HIVEs (build-field.ts writes hive-blue.glb and hive-red.glb in world coordinates). Each turns about
 * its physics pivot by the tilt the worker reports, in the same order as the HIVE collision meshes.
 */
export function HivesView({
  dir,
  meshes,
  snapsRef,
}: {
  dir: string;
  meshes: StaticMesh[];
  snapsRef: MutableRefObject<Snaps>;
}) {
  const hives = useMemo(
    () =>
      meshes
        .filter((m) => /Hive/.test(m.name))
        .map((m) => ({
          ...hivePivot(m.positions),
          url: `${dir}hive-${/Red/.test(m.name) ? 'red' : 'blue'}.glb`,
        })),
    [dir, meshes],
  );
  return (
    <Suspense fallback={null}>
      {hives.map((h, i) => (
        <Hive key={h.url} index={i} url={h.url} pivot={h.pivot} snapsRef={snapsRef} />
      ))}
    </Suspense>
  );
}

function Hive({
  index,
  url,
  pivot,
  snapsRef,
}: {
  index: number;
  url: string;
  pivot: [number, number, number];
  snapsRef: MutableRefObject<Snaps>;
}) {
  const gltf = useGLTF(url);
  useMemo(() => shade(gltf.scene), [gltf.scene]);
  const turn = useRef<THREE.Group>(null);
  useFrame(() => {
    const { prev, last } = snapsRef.current;
    const b = last?.state.hives?.[index];
    if (b === undefined || !turn.current) return;
    const a = prev?.state.hives?.[index] ?? b;
    const t = prev
      ? Math.min(Math.max((performance.now() - last!.at) / Math.max(last!.at - prev.at, 1), 0), 1)
      : 1;
    turn.current.rotation.x = a + (b - a) * t;
  });
  return (
    <group position={pivot}>
      <group ref={turn}>
        <primitive object={gltf.scene} position={[-pivot[0], -pivot[1], -pivot[2]]} />
      </group>
    </group>
  );
}
