// Which motor or servo of the robot each name in a team's code means. Their code was written for their robot, so on another one
// the names differ; the driver can correct what this gets wrong.
import type { Drivetrain, Robot } from '@bossingyourbot/protocol';

export type HardwareKind = 'motor' | 'servo';
/** Name in the code → actuator ids. Two for a side of a robot whose code has one motor on each side. None if nothing fits. */
export type HardwareMatch = Record<string, string[]>;

/** Words for the same thing. */
const SAME = [
  /shoot|launch|flywheel|fly/,
  /intake|collect|sweep/,
  /lift|slide|elevat|extend|extension|viper/,
  /arm|pivot|shoulder|wrist/,
  /claw|grip|grab|finger/,
  /feed|transfer|kick|windmill|index|ramp|push/,
  /turret/,
];
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Front or back, left or right, as far as a drive motor's name says so. */
function corner(name: string): { front?: boolean; left?: boolean } {
  const s = plain(name).replace(/(drive|motor|wheel|mtr|dc|chassis|\d)+/g, '');
  const short = /^([fbr])([lr])$|^([lr])([fbr])$/.exec(s);
  if (short) {
    const [end, side] = short[1] ? [short[1], short[2]] : [short[4], short[3]];
    return { front: end === 'f', left: side === 'l' };
  }
  const front = /front|fwd/.test(s) ? true : /back|rear/.test(s) ? false : undefined;
  const left = /left/.test(s) ? true : /right/.test(s) ? false : undefined;
  return { front, left };
}

export function matchHardware(names: Record<string, HardwareKind>, robot: Robot): HardwareMatch {
  const out: HardwareMatch = {};
  const taken = new Set<string>();
  const give = (name: string, ids: string[]) => {
    out[name] = ids;
    ids.forEach((id) => taken.add(id));
  };
  const free = (kind: HardwareKind) => robot.actuators.filter((a) => a.kind === kind && !taken.has(a.id));
  const left = () => Object.entries(names).filter(([n]) => !out[n]);

  for (const [name, kind] of left()) {
    const same = free(kind).find((a) => plain(a.hwName) === plain(name));
    if (same) give(name, [same.id]);
  }
  const wheels = robot.mechanisms.find((m): m is Drivetrain => m.type === 'drivetrain')?.wheels ?? [];
  for (const [name, kind] of left()) {
    if (kind !== 'motor' || SAME.some((w) => w.test(name.toLowerCase()))) continue;
    const { front, left: onLeft } = corner(name);
    if (onLeft === undefined) continue;
    const ids = wheels
      .filter((w) => w.position[1] > 0 === onLeft && (front === undefined || w.position[0] > 0 === front))
      .map((w) => w.actuatorId)
      .filter((id) => !taken.has(id));
    if (ids.length) give(name, ids);
  }
  for (const [name, kind] of left()) {
    const group = SAME.find((w) => w.test(name.toLowerCase()));
    const like = group && free(kind).find((a) => group.test(a.hwName.toLowerCase()));
    out[name] = [];
    if (like) give(name, [like.id]);
  }
  return out;
}
