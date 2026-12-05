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
  it('encoder counts match goBILDA formula (28 counts per motor rev x gear ratio)', () => {
    for (const m of motors) expect(m.countsPerRev.value).toBeCloseTo(28 * m.gearRatio.value, 0);
  });
  it('lists unverified values', () => {
    expect(unverifiedSpecs()).toContain('goBILDA GripForce Mecanum Wheel, 104 mm, 40A rollers: mass');
  });
});
