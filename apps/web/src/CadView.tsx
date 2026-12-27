import { Suspense, useMemo, useRef, type ReactNode } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, useGLTF } from '@react-three/drei';
import type { Group } from 'three';
import { SlowClock, ZUp } from './FieldScene';
import type { Graphics } from './settings';
import type { Theme } from './theme/themes';

/** One turn in 20 s. */
const SPIN = (2 * Math.PI) / 20; // rad/s

/** One robot's CAD by itself. Unless it spins it only redraws when something changes, so several can share a page. */
export function CadView(props: {
  url: string;
  name: string;
  theme: Theme;
  turnable?: boolean;
  /** Turns slowly by itself, unless the computer is set to show less motion. */
  spin?: boolean;
  graphics?: Graphics;
}) {
  const low = props.graphics === 'low';
  const spin = props.spin && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const background = props.theme.scene.background;
  return (
    <Canvas
      camera={{ position: [0.75, 0.6, 0.75], fov: 35, near: 0.01, far: 10 }}
      dpr={low ? 0.75 : [1, 2]}
      frameloop={spin && !low ? 'always' : 'demand'}
      onCreated={({ camera }) => camera.lookAt(0, 0.2, 0)}
      role="img"
      aria-label={`3D view of ${props.name}`}
    >
      {spin && low && <SlowClock fps={30} />}
      <color attach="background" args={[background]} />
      <hemisphereLight args={['#ffffff', background, 1.4]} />
      <directionalLight position={[3, 6, 2]} intensity={1.6} />
      <Suspense fallback={null}>
        <Turntable on={spin}>
          <ZUp>
            <Model url={props.url} />
          </ZUp>
        </Turntable>
      </Suspense>
      {props.turnable && <OrbitControls target={[0, 0.2, 0]} minDistance={0.2} maxDistance={3} />}
    </Canvas>
  );
}

function Turntable({ on, children }: { on?: boolean; children: ReactNode }) {
  const group = useRef<Group>(null);
  useFrame((_, seconds) => {
    if (on && group.current) group.current.rotation.y += seconds * SPIN;
  });
  return <group ref={group}>{children}</group>;
}

function Model({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  const copy = useMemo(() => scene.clone(true), [scene]);
  return <primitive object={copy} />;
}
