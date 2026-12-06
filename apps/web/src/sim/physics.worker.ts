// Physics runs here at 240 Hz so the render thread never stalls it. The loop catches up in fixed steps
// (accumulator) and posts one snapshot per tick; the renderer interpolates between snapshots.
import {
  DriveSim,
  drivePowers,
  fieldToRobot,
  initPhysics,
  PHYSICS_HZ,
  type DriveCommand,
} from '@simbot/physics';
import type { Drivetrain } from '@simbot/protocol';
import type { FromWorker, ToWorker } from './messages';

const post = (m: FromWorker) => postMessage(m);
const DT = 1 / PHYSICS_HZ;
const MAX_CATCHUP = 0.1; // s; after a long stall (tab hidden) drop time instead of fast-forwarding

let sim: DriveSim | undefined;
let cmd: DriveCommand = { forward: 0, left: 0, turn: 0 };
let fieldCentric = false;
let paused = false;
let last = performance.now();
let acc = 0;
let steps = 0;
let stepsWindowStart = last;
let stepsPerSecond = 0;
let lastPost = 0;

function tick() {
  const now = performance.now();
  acc = Math.min(acc + (now - last) / 1000, MAX_CATCHUP);
  last = now;
  if (!sim || paused) return void (acc = 0);
  const dt = sim.robot.mechanisms.find((m): m is Drivetrain => m.type === 'drivetrain')!;
  while (acc >= DT) {
    const c = fieldCentric ? fieldToRobot(cmd, sim.state().heading) : cmd;
    sim.setPowers(drivePowers(dt, sim.robot.actuators, c));
    sim.step();
    acc -= DT;
    steps++;
  }
  if (now - stepsWindowStart >= 1000) {
    stepsPerSecond = (steps * 1000) / (now - stepsWindowStart);
    steps = 0;
    stepsWindowStart = now;
  }
  if (now - lastPost < 1000 / 60) return; // physics at 240 Hz, snapshots at ~60 Hz
  lastPost = now;
  post({ type: 'state', state: sim.state(), stepsPerSecond });
}

onmessage = async (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  try {
    switch (m.type) {
      case 'load':
        await initPhysics();
        sim?.free();
        sim = new DriveSim(m.robot, m.mass, m.start, m.field, m.pieces);
        post({ type: 'ready' });
        break;
      case 'drive':
        cmd = m.cmd;
        fieldCentric = m.fieldCentric;
        break;
      case 'reset':
        sim?.reset(m.start.x, m.start.y, m.start.heading);
        sim?.resetPieces();
        break;
      case 'pause':
        paused = m.paused;
        break;
    }
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};

// shortcut: setInterval(4 ms) is jittery on Windows (~1-16 ms); the accumulator keeps sim time exact anyway.
setInterval(tick, 4);
