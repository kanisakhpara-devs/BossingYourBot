import { expect, it } from 'vitest';
import * as THREE from 'three';
import { finishOf, smooth } from './smooth';

const bare = (g: THREE.BufferGeometry) => g.deleteAttribute('normal');

it('rounds a tube, keeps the edges of a box, and leaves a model it has done alone', () => {
  const material = new THREE.MeshStandardMaterial({ flatShading: true });
  const tube = new THREE.Mesh(bare(new THREE.CylinderGeometry(1, 1, 1, 24, 1, true)), material);
  const box = new THREE.Mesh(bare(new THREE.BoxGeometry(1, 1, 1)), material);
  const scene = new THREE.Group().add(tube, box);
  smooth(scene);
  const p = tube.geometry.getAttribute('position');
  const n = tube.geometry.getAttribute('normal');
  for (let i = 0; i < n.count; i++) expect(n.getX(i) * p.getX(i) + n.getZ(i) * p.getZ(i)).toBeCloseTo(1, 2); // straight out from the axle
  const b = box.geometry.getAttribute('normal');
  for (let i = 0; i < b.count; i++)
    expect(Math.max(Math.abs(b.getX(i)), Math.abs(b.getY(i)), Math.abs(b.getZ(i)))).toBeCloseTo(1, 5);
  expect(material.flatShading).toBe(false);
  const once = tube.geometry;
  smooth(scene);
  expect(tube.geometry).toBe(once);
});

it('makes aluminium metal, and rubber, paint and white plastic not', () => {
  const metal = (hex: string) => finishOf(new THREE.Color(hex)).metalness > 0.5;
  expect(['#b4bac1', '#c9ced3', '#7f7f7f'].map(metal)).toEqual([true, true, true]);
  expect(['#1b1b1b', '#1f7a4a', '#f5b82e', '#e2562b', '#f6f6f3'].map(metal)).toEqual(Array(5).fill(false));
});
