import { useRef } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import { FIELD } from './FieldScene';

/** An invisible sheet over the field (inside <ZUp>): dragging on it reports the point under the mouse, sim metres. */
export function PlacementView({ onMove }: { onMove: (x: number, y: number) => void }) {
  const dragging = useRef(false);
  // events arrive in Three's world frame: sim (x, y) is (x, −z), see <ZUp>
  const move = (e: ThreeEvent<PointerEvent>) => onMove(e.point.x, -e.point.z);
  return (
    <mesh
      onPointerDown={(e) => {
        (e.target as Element).setPointerCapture(e.pointerId);
        dragging.current = true;
        move(e);
      }}
      onPointerMove={(e) => {
        if (dragging.current) move(e);
      }}
      onPointerUp={() => {
        dragging.current = false;
      }}
    >
      <planeGeometry args={[FIELD * 1.5, FIELD * 1.5]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  );
}
