import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, useGLTF } from '@react-three/drei';
import { Mesh, type Group } from 'three';
import { SlowClock, ZUp } from './FieldScene';
import type { Graphics } from './settings';
import { finish, smooth } from './smooth';
import { PolishedFloor, StudioLamp, StudioLight } from './Studio';

/** One turn in 40 s. */
const SPIN = (2 * Math.PI) / 40; // rad/s

/**
 * One robot's CAD in the studio, standing on the page: the canvas is see-through. Unless it spins it only redraws when
 * something changes, so several can share a page.
 */
export function CadView(props: {
  url: string;
  name: string;
  turnable?: boolean;
  /** Turns slowly by itself, unless the computer is set to show less motion. */
  spin?: boolean;
  graphics?: Graphics;
  /** It stands on a polished floor. Low graphics leaves it out. */
  floor?: boolean;
}) {
  const low = props.graphics === 'low';
  const spin = props.spin && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  // off the screen it stands still, so scrolling past the others stays smooth
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(true);
  useEffect(() => {
    const watch = new IntersectionObserver((e) => setSeen(e.at(-1)!.isIntersecting));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  return (
    <div ref={box} className="cad-view">
      <Canvas
        camera={{ position: [0.98, 0.5, 0.98], fov: 27, near: 0.01, far: 10 }}
        dpr={low ? 0.75 : [1, props.turnable ? 2 : 1.5]}
        shadows={low ? false : 'percentage'}
        frameloop={spin && seen && !low ? 'always' : 'demand'}
        onCreated={({ camera }) => camera.lookAt(0, 0.15, 0)}
        resize={{ offsetSize: true }} // the picker scales it, which must not change the picture
        role="img"
        aria-label={`3D view of ${props.name}`}
      >
        {spin && seen && low && <SlowClock fps={30} />}
        <StudioLight />
        <StudioLamp shadow={!low} />
        {props.floor && !low && <PolishedFloor />}
        <Suspense fallback={null}>
          <Turntable on={spin}>
            <ZUp>
              <Model url={props.url} low={low} />
            </ZUp>
          </Turntable>
        </Suspense>
        {props.turnable && (
          <OrbitControls
            target={[0, 0.15, 0]}
            minDistance={0.2}
            maxDistance={3}
            maxPolarAngle={Math.PI / 2 - 0.02}
          />
        )}
      </Canvas>
    </div>
  );
}

function Turntable({ on, children }: { on?: boolean; children: ReactNode }) {
  const group = useRef<Group>(null);
  useFrame((_, seconds) => {
    if (on && group.current) group.current.rotation.y += seconds * SPIN;
  });
  return <group ref={group}>{children}</group>;
}

function Model({ url, low }: { url: string; low: boolean }) {
  const { scene } = useGLTF(url);
  const copy = useMemo(() => {
    if (!low) smooth(scene);
    finish(scene);
    const own = scene.clone(true);
    own.traverse((o) => {
      if (o instanceof Mesh) o.castShadow = o.receiveShadow = true;
    });
    return own;
  }, [scene, low]);
  return <primitive object={copy} />;
}
