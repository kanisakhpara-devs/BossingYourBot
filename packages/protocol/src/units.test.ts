import { describe, expect, it } from 'vitest';
import { formatSI, inToM, kgcmToNm, mToIn, rpmToRadS } from './units.js';

describe('units', () => {
  it('converts the numbers FTC teams use', () => {
    expect(inToM(144)).toBeCloseTo(3.6576, 6); // field width
    expect(mToIn(0.104)).toBeCloseTo(4.094, 3); // 104 mm wheel
    expect(kgcmToNm(24.3)).toBeCloseTo(2.383, 3); // goBILDA 312 RPM stall torque
    expect(rpmToRadS(312)).toBeCloseTo(32.67, 2);
  });
  it('formats for display in both systems', () => {
    expect(formatSI(1.7, 'speed', 'metric')).toBe('1.70 m/s');
    expect(formatSI(1.7, 'speed', 'imperial')).toBe('5.58 ft/s');
    expect(formatSI(0.104, 'length', 'metric', 0)).toBe('104 mm');
    expect(formatSI(2.383, 'torque', 'imperial', 1)).toBe('21.1 in·lb');
    expect(formatSI(10, 'mass', 'imperial', 1)).toBe('22.0 lb');
  });
});
