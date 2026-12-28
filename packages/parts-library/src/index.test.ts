import { describe, expect, it } from 'vitest';
import { motors, unverifiedSpecs, wheels } from './index.js';

describe('parts library', () => {
  it('has a source for every numeric spec', () => {
    for (const part of [...motors, ...wheels]) {
      for (const v of Object.values(part)) {
        if (v && typeof v === 'object' && 'value' in v && typeof v.value === 'number') {
          expect((v as { source: string }).source.length).toBeGreaterThan(10);
        }
      }
    }
  });
  it('encoder counts are the counts per motor rev x gear ratio', () => {
    // every motor has 28 at the motor, except REV's Core Hex with 4
    for (const m of motors)
      expect(m.countsPerRev.value).toBeCloseTo((m.id === 'rev-core-hex' ? 4 : 28) * m.gearRatio.value, 0);
  });
  it('lists unverified values', () => {
    expect(unverifiedSpecs()).toContain('goBILDA GripForce Mecanum Wheel, 104 mm, 40A rollers: mass');
  });
});
