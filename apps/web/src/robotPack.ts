// A robot zip: robot.json, robot.glb and usually shell.json. The labelling tool writes them; teams import them.
import { unzipSync } from 'three/examples/jsm/libs/fflate.module.js';
import { migrateRobot, type Robot } from '@bossingyourbot/protocol';
import { robotProblems, type RobotShell } from '@bossingyourbot/physics';

export interface RobotPack {
  robot: Robot;
  glb: Uint8Array<ArrayBuffer>;
  shell?: RobotShell;
}

const FILES = ['robot.json', 'robot.glb', 'shell.json'];
/** Far above any real robot, but small enough that a broken or hostile zip cannot fill the memory. */
const MOST_BYTES = 150e6;

const text = (b: Uint8Array) => new TextDecoder().decode(b);

export function readPack(zip: Uint8Array): RobotPack {
  let files: Record<string, Uint8Array>;
  let total = 0;
  try {
    files = unzipSync(zip, {
      // Windows and Mac put the files in a folder when someone zips them again, and Mac adds its own
      filter: (f) => {
        if (/__MACOSX/.test(f.name) || !FILES.includes(f.name.split('/').pop()!)) return false;
        total += f.originalSize;
        if (total > MOST_BYTES) throw new RangeError();
        return true;
      },
    });
  } catch (e) {
    throw new Error(
      e instanceof RangeError
        ? 'This robot is too big to open.'
        : 'This is not a zip file, or it is damaged. Try downloading it again.',
      { cause: e },
    );
  }
  const get = (name: string) => Object.entries(files).find(([path]) => path.split('/').pop() === name)?.[1];
  const [json, glb, sh] = FILES.map(get);
  if (!json || !glb)
    throw new Error(
      'This zip is not a BossingYourBot robot. Pick the one BossBotix sent you, without unzipping it.',
    );
  if (text(glb.subarray(0, 4)) !== 'glTF') throw new Error('The 3D model in this zip is damaged.');

  let robot: Robot;
  try {
    robot = migrateRobot(JSON.parse(text(json)));
  } catch {
    throw new Error('This version of BossingYourBot cannot read this robot. Update the app, then try again.');
  }
  const problems = robotProblems(robot);
  if (problems.length) throw new Error(problems.slice(0, 3).join(' '));
  return { robot, glb: glb.slice(), shell: sh && readShell(sh, robot) };
}

function readShell(bytes: Uint8Array, robot: Robot): RobotShell {
  try {
    const { positions, indices, links } = JSON.parse(text(bytes)) as RobotShell;
    for (const m of [{ positions, indices }, ...(links ?? [])])
      if (
        !m.positions.every(Number.isFinite) ||
        !m.indices.every((i) => Number.isInteger(i) && i >= 0 && i < m.positions.length / 3)
      )
        throw new Error();
    if (links?.some((l) => !robot.joints.some((j) => j.id === l.joint))) throw new Error();
    return { positions, indices, links };
  } catch {
    throw new Error('The collision shape in this zip is damaged.');
  }
}
