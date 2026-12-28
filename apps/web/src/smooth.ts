import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Faces that meet at less than this are one round surface; more is an edge. */
const CREASE = 0.6; // rad, about 34°

const done = new WeakSet<THREE.Object3D>();

/**
 * Our models carry no normals, to keep them small, so every flat face shows and a tube looks like a polygon. This works
 * the normals out, once per model: about 0.4 s for the biggest robot.
 */
export function smooth(scene: THREE.Object3D) {
  if (done.has(scene)) return;
  done.add(scene);
  const geometries = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !(o.geometry instanceof THREE.BufferGeometry)) return;
    const from = o.geometry;
    if (from.hasAttribute('normal')) return;
    let to = geometries.get(from);
    if (!to) geometries.set(from, (to = toCreasedNormals(from, CREASE)));
    o.geometry = to;
    for (const m of [o.material].flat())
      if (m instanceof THREE.MeshStandardMaterial) {
        m.flatShading = false;
        m.needsUpdate = true;
      }
  });
}

/**
 * The CAD gives every part the same dull plastic, whatever it is, so its colour decides: greys are aluminium and steel,
 * near-black is rubber and hard plastic, white is satin plastic, and real colours are painted.
 */
export function finishOf(c: { r: number; g: number; b: number }): { metalness: number; roughness: number } {
  const [low, high] = [Math.min(c.r, c.g, c.b), Math.max(c.r, c.g, c.b)];
  if (high < 0.07) return { metalness: 0, roughness: 0.55 };
  if (high - low > 0.25 * high) return { metalness: 0.15, roughness: 0.34 };
  if (low > 0.8) return { metalness: 0, roughness: 0.4 };
  return { metalness: 0.75, roughness: 0.38 };
}

/** For robots only: on the field, the grey is foam. */
export function finish(scene: THREE.Object3D) {
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    for (const m of [o.material].flat())
      if (m instanceof THREE.MeshStandardMaterial && !m.transparent) Object.assign(m, finishOf(m.color));
  });
}
