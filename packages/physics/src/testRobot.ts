// A plain 4-wheel mecanum robot for tests (geometry close to the goBILDA Starter Bot, values not sourced).
import type { Robot } from '@bossingyourbot/protocol';

const est = <T>(value: T) => ({ value, origin: 'estimated' as const });

export function testMecanum(): Robot {
  const wx = 0.168;
  const wy = 0.18;
  const wheel = (id: string, x: number, y: number, alpha: number) => ({
    id,
    partIds: [],
    position: [x, y, 0] as [number, number, number],
    // left-side motors are mirrored: positive shaft spins the wheel backwards (team code sets them REVERSE)
    forward: [y > 0 ? -1 : 1, 0, 0] as [number, number, number],
    radius: est(0.052),
    rollerAngle: alpha,
    actuatorId: id,
  });
  const motor = (id: string, left: boolean) => ({
    id,
    kind: 'motor' as const,
    model: 'gobilda-5203-2402-0019',
    hwName: id,
    direction: left ? ('REVERSE' as const) : ('FORWARD' as const),
    zeroPower: 'BRAKE' as const,
  });
  return {
    schemaVersion: 1,
    id: 'test-mecanum',
    name: 'Test mecanum',
    notes: '',
    source: { kind: 'sample', ref: 'test', importedAt: '2026-12-05' },
    parts: [],
    groups: [{ id: 'chassis', name: 'Chassis', partIds: [] }],
    joints: [],
    rollers: [],
    controls: [],
    grabs: [],
    preload: [],
    actuators: [
      motor('frontLeft', true),
      motor('frontRight', false),
      motor('backLeft', true),
      motor('backRight', false),
    ],
    transmissions: [],
    mechanisms: [
      {
        id: 'drive',
        name: 'Drivetrain',
        partIds: [],
        source: 'manual',
        type: 'drivetrain',
        kind: 'mecanum',
        wheels: [
          wheel('frontLeft', wx, wy, -Math.PI / 4),
          wheel('frontRight', wx, -wy, Math.PI / 4),
          wheel('backLeft', -wx, wy, Math.PI / 4),
          wheel('backRight', -wx, -wy, -Math.PI / 4),
        ],
        friction: est(0.9),
        rollerFriction: est(0.02),
      },
    ],
    sensors: [],
    collider: { halfExtents: [0.2, 0.2, 0.05], center: [0, 0, 0.05] },
  };
}
