import { useEffect, useState } from 'react';
import { migrateRobot, type Robot } from '@bossingyourbot/protocol';
import { robotMass } from '@bossingyourbot/physics';
import type { SampleRobot } from './robots';

const DRIVES: Record<string, string> = {
  mecanum: 'Mecanum',
  omni: 'Omni',
  traction: 'Tank',
  xdrive: 'X-drive',
  swerve: 'Swerve',
};

/** What a robot's own data says about it, as [value, label]. ~ is an estimate, as in the parts lists. */
export function specsOf(robot: Robot): [string, string][] {
  const drive = robot.mechanisms.find((m) => m.type === 'drivetrain');
  const size = robot.collider.halfExtents.map((h) => Math.round(h * 200)); // half, in metres
  return [
    ...(drive ? [[DRIVES[drive.kind] ?? drive.kind, 'Drive'] as [string, string]] : []),
    [`~${robotMass(robot).mass.toFixed(1)} kg`, 'Weight'],
    [`${size.join(' × ')} cm`, 'Size'],
  ];
}

const read = new Map<string, Promise<Robot>>();
function load(dir: string): Promise<Robot> {
  const known = read.get(dir);
  if (known) return known;
  const loading = fetch(`${dir}robot.json`)
    .then((r) => r.json())
    .then(migrateRobot);
  read.set(dir, loading);
  loading.catch(() => read.delete(dir)); // so it is tried again next time
  return loading;
}

/** Undefined until they are read, or if they cannot be: the page is fine without them. */
export function useSpecs(r: SampleRobot): [string, string][] | undefined {
  const [found, setFound] = useState<{ of: string; specs: [string, string][] }>();
  useEffect(() => {
    let current = true;
    (r.imported ? Promise.resolve(r.imported.robot) : load(r.dir)).then(
      (robot) => current && setFound({ of: r.id, specs: specsOf(robot) }),
      () => {},
    );
    return () => {
      current = false;
    };
  }, [r]);
  return found?.of === r.id ? found.specs : undefined;
}
