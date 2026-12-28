import { Suspense, useEffect, useMemo, type ReactNode } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { Grid, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { smooth } from './smooth';
import { StudioLight } from './Studio';
import type { Theme } from './theme/themes';
import type { Graphics } from './settings';

// BIOBUZZ manual §9.2: 144 in × 144 in field of 36 tiles, each 24 in. Stored in metres (SI everywhere).
const IN = 0.0254;
export const FIELD = 144 * IN; // 3.6576 m
const TILE = 24 * IN; // 0.6096 m
const TILE_THICK = 0.59 * IN;
/** Perimeter rails from the field CAD (same numbers as the physics walls). */
const WALL_INNER = 1.793;
const WALL_H = 0.296;

/**
 * The simulation is Z-up (x forward, y left). Three.js is Y-up, so everything in sim coordinates goes inside
 * <ZUp>: rotating −90° about X maps sim (x, y, z) to three (x, z, −y). This is the only frame conversion.
 */
export function ZUp({ children }: { children: ReactNode }) {
  return <group rotation={[-Math.PI / 2, 0, 0]}>{children}</group>;
}

export function FieldScene({
  theme,
  graphics,
  fieldUrl,
  hidden,
  children,
}: {
  theme: Theme;
  graphics: Graphics;
  /** Official field model (build-field.ts). Without it a plain tile field is drawn. */
  fieldUrl?: string;
  /** Another page covers it, so it need not be drawn. */
  hidden?: boolean;
  children?: ReactNode;
}) {
  const s = theme.scene;
  const low = graphics === 'low';
  return (
    <Canvas
      key={graphics} // antialiasing can only be chosen when the canvas is made
      camera={{ position: [3.2, 3.0, 3.2], fov: 45, near: 0.01, far: 100 }}
      dpr={low ? 0.75 : [1, 2]}
      gl={{ antialias: !low }}
      shadows={low ? false : 'percentage'}
      frameloop={hidden ? 'never' : low ? 'demand' : 'always'}
      aria-label="3D view of the FTC field and robot"
    >
      {low && <SlowClock fps={30} />}
      <color attach="background" args={[s.background]} />
      <fog attach="fog" args={[s.background, 7, 16]} />
      <hemisphereLight args={['#ffffff', s.background, 0.35]} />
      <StudioLight intensity={0.55} />
      <directionalLight
        position={[2.5, 6, 2]}
        intensity={1.5}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-normalBias={0.01}
        shadow-radius={5}
      >
        {/* just the field */}
        <orthographicCamera attach="shadow-camera" args={[-2.8, 2.8, 2.8, -2.8, 2, 11]} />
      </directionalLight>

      <ZUp>
        <mesh position={[0, 0, -TILE_THICK - 0.005]}>
          <circleGeometry args={[20, 48]} />
          <meshBasicMaterial color={s.surround} toneMapped={false} />
        </mesh>
        {fieldUrl ? (
          <Suspense fallback={<PlainField theme={theme} />}>
            <FieldModel url={fieldUrl} />
          </Suspense>
        ) : (
          <PlainField theme={theme} />
        )}
        {children}
      </ZUp>
      {/* Grid lives in Three's own XZ plane (the sim floor); only for the plain field — the CAD tiles have seams. */}
      {!fieldUrl && (
        <Grid
          position={[0, 0.001, 0]}
          args={[FIELD, FIELD]}
          cellSize={TILE}
          cellThickness={1}
          cellColor={s.grid}
          sectionSize={TILE * 3}
          sectionThickness={1.5}
          sectionColor={s.gridMajor}
          fadeDistance={30}
          infiniteGrid={false}
        />
      )}
    </Canvas>
  );
}

/** Draws at a fixed, low rate instead of on every screen refresh. */
export function SlowClock({ fps }: { fps: number }) {
  const invalidate = useThree((t) => t.invalidate);
  useEffect(() => {
    const id = setInterval(() => invalidate(), 1000 / fps);
    return () => clearInterval(id);
  }, [fps, invalidate]);
  return null;
}

/** The BIOBUZZ field from its official CAD: already Z-up, metres, centred, red alliance at −x. */
function FieldModel({ url }: { url: string }) {
  const gltf = useGLTF(url);
  useMemo(() => shade(gltf.scene), [gltf.scene]);
  return <primitive object={gltf.scene} />;
}

/** Round parts look round, and solid ones throw a shadow; see-through walls do not. */
export function shade(scene: THREE.Object3D) {
  smooth(scene);
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.receiveShadow = true;
    o.castShadow = ![o.material].flat().some((m: THREE.Material) => m.transparent);
  });
}

function PlainField({ theme }: { theme: Theme }) {
  const s = theme.scene;
  return (
    <>
      <mesh position={[0, 0, -TILE_THICK / 2]} receiveShadow>
        <boxGeometry args={[FIELD, FIELD, TILE_THICK]} />
        <meshStandardMaterial color={s.floor} roughness={0.95} />
      </mesh>
      {/* Perimeter walls (see-through so the robot stays visible) */}
      {[
        [WALL_INNER + 0.025, 0, 0.05, 2 * WALL_INNER + 0.1],
        [-WALL_INNER - 0.025, 0, 0.05, 2 * WALL_INNER + 0.1],
        [0, WALL_INNER + 0.025, 2 * WALL_INNER, 0.05],
        [0, -WALL_INNER - 0.025, 2 * WALL_INNER, 0.05],
      ].map(([x, y, w, d], i) => (
        <mesh key={i} position={[x!, y!, WALL_H / 2]}>
          <boxGeometry args={[w!, d!, WALL_H]} />
          <meshStandardMaterial color={s.grid} transparent opacity={0.25} />
        </mesh>
      ))}
      {/* Alliance sides: red on columns A–C (−x), blue on D–F (+x) (manual G304.A). */}
      <mesh position={[-FIELD / 2 - 0.06, 0, 0.01]}>
        <boxGeometry args={[0.04, FIELD, 0.02]} />
        <meshStandardMaterial color={s.allianceRed} />
      </mesh>
      <mesh position={[FIELD / 2 + 0.06, 0, 0.01]}>
        <boxGeometry args={[0.04, FIELD, 0.02]} />
        <meshStandardMaterial color={s.allianceBlue} />
      </mesh>
    </>
  );
}
