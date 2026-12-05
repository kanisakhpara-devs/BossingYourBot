import { Canvas } from '@react-three/fiber';
import { Grid, OrbitControls } from '@react-three/drei';
import type { Theme } from './theme/themes';

// BIOBUZZ manual §9.2: 144 in × 144 in field of 36 tiles, each 24 in. Stored in metres (SI everywhere).
const IN = 0.0254;
const FIELD = 144 * IN; // 3.6576 m
const TILE = 24 * IN; // 0.6096 m
const TILE_THICK = 0.59 * IN;

// Three.js is Y-up: the field floor lies in the XZ plane, Y points to the ceiling.
export function FieldScene({ theme }: { theme: Theme }) {
  const s = theme.scene;
  return (
    <Canvas
      camera={{ position: [3.2, 3.0, 3.2], fov: 45, near: 0.01, far: 100 }}
      dpr={[1, 2]}
      aria-label="3D view of an empty FTC field floor"
    >
      <color attach="background" args={[s.background]} />
      <hemisphereLight args={['#ffffff', s.background, 0.9]} />
      <directionalLight position={[3, 6, 2]} intensity={1.2} />

      {/* Foam tile floor */}
      <mesh position={[0, -TILE_THICK / 2, 0]}>
        <boxGeometry args={[FIELD, TILE_THICK, FIELD]} />
        <meshStandardMaterial color={s.floor} roughness={0.95} />
      </mesh>

      {/* Tile seams every 24 in; major lines every 3 tiles mark the red/blue halves */}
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

      {/* Alliance sides: red on columns A–C, blue on D–F (manual G304.A). Thin edge strips for orientation. */}
      <mesh position={[-FIELD / 2 - 0.02, 0.01, 0]}>
        <boxGeometry args={[0.04, 0.02, FIELD]} />
        <meshStandardMaterial color={s.allianceRed} />
      </mesh>
      <mesh position={[FIELD / 2 + 0.02, 0.01, 0]}>
        <boxGeometry args={[0.04, 0.02, FIELD]} />
        <meshStandardMaterial color={s.allianceBlue} />
      </mesh>

      <OrbitControls makeDefault target={[0, 0, 0]} maxPolarAngle={Math.PI / 2 - 0.05} />
    </Canvas>
  );
}
