import { useMemo } from 'react';
import { Environment, Lightformer, MeshReflectorMaterial } from '@react-three/drei';
import * as THREE from 'three';

/**
 * A dark photo studio, for the metal and paint to reflect: a big soft box overhead, a tall strip each side to draw the
 * edges, and a warm one behind. Drawn once from these shapes, so nothing is downloaded.
 */
export function StudioLight({ intensity = 1 }: { intensity?: number }) {
  return (
    <Environment resolution={512} frames={1} environmentIntensity={intensity}>
      <color attach="background" args={['#3b4347']} />
      <Lightformer intensity={4.2} position={[0, 5, 0.5]} rotation-x={Math.PI / 2} scale={[5, 3, 1]} />
      <Lightformer intensity={5} position={[-5, 1.8, 1.5]} rotation-y={Math.PI / 2} scale={[1.4, 4, 1]} />
      <Lightformer intensity={3.6} position={[5, 1.6, 2]} rotation-y={-Math.PI / 2} scale={[0.9, 4, 1]} />
      <Lightformer intensity={1.8} position={[2, 1.2, 6]} rotation-y={Math.PI} scale={[4, 1.2, 1]} />
      <Lightformer intensity={4} color="#ffdfa6" position={[0, 2.2, -5]} scale={[7, 0.6, 1]} />
    </Environment>
  );
}

/**
 * The lamp over the robot. Its shadows are worked out again for every picture, so they stay where the lamp puts them
 * while the robot turns: on the floor, and from one part of the robot onto another.
 */
export function StudioLamp({ shadow }: { shadow: boolean }) {
  return (
    <>
      <directionalLight
        position={[1.1, 3, 0.5]}
        intensity={1.8}
        castShadow={shadow}
        shadow-mapSize={[2048, 2048]}
        shadow-normalBias={0.004}
        shadow-radius={2.5}
      >
        {/* just the robot */}
        <orthographicCamera attach="shadow-camera" args={[-0.55, 0.55, 0.55, -0.55, 1.5, 4.5]} />
      </directionalLight>
      {shadow && (
        // drawn before the reflection, which shines over a shadow as it does on a real floor
        <mesh rotation-x={-Math.PI / 2} position-y={-0.003} renderOrder={-2} receiveShadow>
          <planeGeometry args={[4, 4]} />
          <shadowMaterial opacity={0.6} depthWrite={false} />
        </mesh>
      )}
    </>
  );
}

/**
 * Polished floor under a robot. It only adds the light that it reflects, so the page shows through and there is no edge
 * to see. It draws the robot a second time.
 */
export function PolishedFloor() {
  const fade = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const c = canvas.getContext('2d')!;
    const g = c.createRadialGradient(128, 128, 30, 128, 128, 128);
    g.addColorStop(0, '#fff');
    g.addColorStop(1, '#000');
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(canvas);
  }, []);
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={-0.002} renderOrder={-1}>
      <planeGeometry args={[1.5, 1.5]} />
      <MeshReflectorMaterial
        alphaMap={fade}
        transparent
        depthWrite={false}
        blending={THREE.CustomBlending}
        blendSrc={THREE.SrcAlphaFactor}
        blendDst={THREE.OneFactor}
        blendSrcAlpha={THREE.ZeroFactor}
        blendDstAlpha={THREE.OneFactor}
        roughness={1}
        metalness={1} // so with nothing to reflect it is black, and adds nothing
        mirror={1}
        blur={[120, 40]}
        mixBlur={0.7}
        mixStrength={0.5}
        resolution={1024}
      />
    </mesh>
  );
}
