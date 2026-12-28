import { expect, it } from 'vitest';
import { checkShapes, type OcctMesh, type OcctResult } from './step.js';

const mesh = (triangles: number): OcctMesh => ({
  name: 'part',
  attributes: { position: { array: [0, 0, 0] } },
  index: { array: Array<number>(triangles * 3).fill(0) },
});
const result = (full: number, empty: number) =>
  ({
    meshes: [...Array.from({ length: full }, () => mesh(1)), ...Array.from({ length: empty }, () => mesh(0))],
  }) as OcctResult;

it('notices when a file ran out of memory, but not a few empty shapes', () => {
  expect(() => checkShapes(result(100, 0))).not.toThrow();
  expect(() => checkShapes(result(100, 3))).not.toThrow();
  expect(() => checkShapes(result(0, 40))).toThrow('40 of 40 shapes came out empty');
  expect(() => checkShapes(result(50, 50))).toThrow('not enough memory');
});
