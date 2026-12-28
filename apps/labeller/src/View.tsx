import { Suspense, useEffect, useMemo } from 'react';
import { Canvas, type ThreeEvent } from '@react-three/fiber';
import { ContactShadows, Line, OrbitControls, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import {
  boxOf,
  boxToBody,
  centre,
  directionOf,
  frameOf,
  toBody,
} from '../../../packages/cad-import/src/label';
import type { Labels, PartBox } from '../../../packages/cad-import/src/label';
import { ZUp } from '../../web/src/FieldScene';
import { finish, smooth } from '../../web/src/smooth';
import { StudioLight } from '../../web/src/Studio';

/** What a part is marked as, by colour. */
export const COLOURS = {
  selected: '#FFD23F',
  wheel: '#3FA7FF',
  steering: '#7C6CFF',
  moving: '#FF7A45',
  roller: '#35D07F',
};
const paint = Object.fromEntries(
  Object.entries(COLOURS).map(([k, color]) => [
    k,
    new THREE.MeshStandardMaterial({ color, roughness: 0.42 }),
  ]),
) as Record<keyof typeof COLOURS, THREE.MeshStandardMaterial>;

export interface ViewProps {
  url: string;
  parts: PartBox[];
  labels: Labels;
  selected: ReadonlySet<number>;
  hidden: ReadonlySet<number>;
  /** Where the sliders have moved the lifts and arms: m or rad. */
  pose: Record<string, number>;
  onPick: (part: number | undefined, add: boolean) => void;
}

export function View(props: ViewProps) {
  return (
    <Canvas
      camera={{ position: [0.8, 0.6, 0.8], fov: 35, near: 0.01, far: 20 }}
      frameloop="demand"
      onPointerMissed={(e) => e.type === 'click' && props.onPick(undefined, e.ctrlKey || e.shiftKey)}
      role="img"
      aria-label="3D view of the robot"
    >
      <StudioLight />
      <directionalLight position={[2, 4, 1]} intensity={1.1} />
      <ZUp>
        <Suspense fallback={null}>
          <Robot {...props} />
        </Suspense>
        <gridHelper args={[1.2, 12, '#3A6B53', '#1E4031']} rotation-x={Math.PI / 2} />
        {/* the robot's front */}
        <Line
          points={[
            [0.3, 0, 0.002],
            [0.5, 0, 0.002],
            [0.46, 0.03, 0.002],
            [0.5, 0, 0.002],
            [0.46, -0.03, 0.002],
          ]}
          color="#FFD23F"
          lineWidth={4}
        />
      </ZUp>
      <ContactShadows scale={1.3} far={0.5} blur={1.6} opacity={0.7} resolution={512} />
      <OrbitControls target={[0, 0.2, 0]} minDistance={0.05} maxDistance={4} />
    </Canvas>
  );
}

/** Body-frame movement of each lift or arm for the sliders, its carriers included. */
function movements(labels: Labels, frame: ReturnType<typeof frameOf>, pose: Record<string, number>) {
  const own = new Map(
    labels.moving.map((m) => {
      const v = pose[m.id] ?? 0;
      const dir = new THREE.Vector3(...directionOf(m.direction));
      const M = new THREE.Matrix4();
      if (m.kind === 'slide') return [m.id, M.makeTranslation(dir.multiplyScalar(v))];
      const at = new THREE.Vector3(...toBody(frame, m.axle));
      M.makeTranslation(at)
        .multiply(new THREE.Matrix4().makeRotationAxis(dir, v))
        .multiply(new THREE.Matrix4().makeTranslation(at.negate()));
      return [m.id, M];
    }),
  );
  const full = (id: string, depth = 0): THREE.Matrix4 => {
    const m = labels.moving.find((x) => x.id === id);
    if (!m || depth > labels.moving.length) return new THREE.Matrix4();
    return full(m.on, depth + 1).multiply(own.get(id)!);
  };
  return full;
}

function Robot({ url, parts, labels, selected, hidden, pose, onPick }: ViewProps) {
  const loaded = useGLTF(url).scene;
  const { scene, nodes } = useMemo(() => {
    smooth(loaded);
    finish(loaded);
    const scene = loaded.clone(true);
    const out: { o: THREE.Object3D; meshes: { mesh: THREE.Mesh; own: THREE.Material }[] }[] = [];
    for (const o of scene.children) {
      const meshes: (typeof out)[number]['meshes'] = [];
      o.traverse((m) => {
        if (m instanceof THREE.Mesh) meshes.push({ mesh: m, own: m.material as THREE.Material });
      });
      o.matrixAutoUpdate = false;
      out[Number(o.userData.name)] = { o, meshes };
    }
    return { scene, nodes: out };
  }, [loaded]);

  const frame = useMemo(() => frameOf(labels, parts), [labels, parts]);
  const toBodyM = useMemo(() => {
    const [f, l, u] = frame.axes;
    const o = toBody(frame, [0, 0, 0]);
    return new THREE.Matrix4().set(...f, o[0], ...l, o[1], ...u, o[2], 0, 0, 0, 1);
  }, [frame]);

  useEffect(() => {
    const kind = new Map<number, keyof typeof COLOURS>();
    const on = new Map<number, string>();
    for (const w of labels.wheels) {
      for (const p of w.steer?.parts ?? []) kind.set(p, 'steering');
      for (const p of w.parts) kind.set(p, 'wheel');
    }
    const mark = (ids: number[], k: keyof typeof COLOURS, joint: string) =>
      ids.forEach((p) => {
        kind.set(p, k);
        on.set(p, joint);
      });
    for (const m of labels.moving) mark(m.parts, 'moving', m.id);
    for (const r of labels.rollers) mark(r.parts, 'roller', r.on);
    const move = movements(labels, frame, pose);
    const back = toBodyM.clone().invert();
    nodes.forEach(({ o, meshes }, i) => {
      o.visible = !hidden.has(i);
      const k = selected.has(i) ? 'selected' : kind.get(i);
      for (const m of meshes) m.mesh.material = k ? paint[k] : m.own;
      const joint = on.get(i);
      if (joint) o.matrix.copy(back).multiply(move(joint)).multiply(toBodyM);
      else o.matrix.identity();
      o.matrixWorldNeedsUpdate = true;
    });
  }, [nodes, labels, frame, toBodyM, selected, hidden, pose]);

  const pick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 4) return; // that was turning the view
    for (const hit of e.intersections) {
      let o: THREE.Object3D | null = hit.object;
      while (o && o.parent !== scene) o = o.parent;
      if (o?.visible) return onPick(Number(o.userData.name), e.ctrlKey || e.metaKey || e.shiftKey);
    }
  };
  const box = boxOf(parts.map((p) => boxToBody(frame, p)));
  const reach = box ? Math.max(...box.max.map((v, i) => v - box.min[i]!)) : 0.4;
  return (
    <group>
      <group matrixAutoUpdate={false} matrix={toBodyM}>
        <primitive object={scene} onClick={pick} />
        {labels.grabs.map((g) => (
          <mesh key={g.id} position={g.center} raycast={() => null}>
            <sphereGeometry args={[g.radius, 20, 14]} />
            <meshBasicMaterial color={COLOURS.moving} wireframe />
          </mesh>
        ))}
        {labels.preload.map((p, i) => (
          <mesh key={i} position={p} raycast={() => null}>
            <sphereGeometry args={[0.0355, 24, 16]} />
            <meshStandardMaterial color="#F2C230" />
          </mesh>
        ))}
      </group>
      {[
        ...labels.moving
          .filter((m) => m.kind === 'turn')
          .map((m) => ({
            id: m.id,
            at: toBody(frame, m.axle),
            direction: m.direction,
            colour: COLOURS.moving,
          })),
        ...labels.rollers.map((r) => ({
          id: r.id,
          at: toBody(
            frame,
            centre(boxOf(r.parts.map((i) => parts[i]!)) ?? { min: [0, 0, 0], max: [0, 0, 0] }),
          ),
          direction: r.direction,
          colour: COLOURS.roller,
        })),
      ].map(({ id, at, direction, colour }) => {
        const d = directionOf(direction).map((v) => v * reach * 0.4);
        return (
          <Line
            key={id}
            points={[at.map((v, i) => v - d[i]!) as never, at.map((v, i) => v + d[i]!) as never]}
            color={colour}
            lineWidth={2}
            depthTest={false}
          />
        );
      })}
    </group>
  );
}
