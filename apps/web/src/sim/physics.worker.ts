// Physics runs here at 240 Hz so the render thread never stalls it. The loop catches up in fixed steps
// (accumulator) and posts one snapshot per tick; the renderer interpolates between snapshots.
import {
  DriveSim,
  drivePowers,
  fieldToRobot,
  Hub,
  initPhysics,
  Match,
  PHYSICS_HZ,
  type DriveCommand,
  type HardwareMatch,
} from '@bossingyourbot/physics';
import type { ClientMessage, Drivetrain, HubCommand, ServerMessage } from '@bossingyourbot/protocol';
import type { FromWorker, ToWorker } from './messages';
import { NEUTRAL, type FtcGamepad } from '../input/gamepad';
import { gobildaTeleop, LAUNCHER_PIDF, LAUNCHER_TARGET_VELOCITY } from './gobildaTeleop';

const post = (m: FromWorker) => postMessage(m);
const DT = 1 / PHYSICS_HZ;
const MAX_CATCHUP = 0.1; // s; after a long stall (tab hidden) drop time instead of fast-forwarding

let sim: DriveSim | undefined;
/** Undefined while practising. */
let match: Match | undefined;
const STOP: DriveCommand = { forward: 0, left: 0, turn: 0 };
let cmd = STOP;
let pad: FtcGamepad = NEUTRAL;
let pressed: ReadonlySet<string> = new Set();
let fieldCentric = false;
let launcherTarget = LAUNCHER_TARGET_VELOCITY;
/** hardwareMap name → actuator id, for the mechanism code */
let hw: Record<string, string> = {};
let paused = false;
/** Between a team's code and the motors, while it is on (teamCode.ts). */
let hub: Hub | undefined;
let chosenNames: HardwareMatch = {};
/** The backend only sends what changed, so a new hub starts from this. */
let lastCommand: HubCommand | undefined;
/** Straight to the backend, as going through the page would add its frame rate to every motor command. */
let link: WebSocket | undefined;
let lastSense = 0;
let last = performance.now();
let acc = 0;
let steps = 0;
let stepsWindowStart = last;
let stepsPerSecond = 0;
let lastPost = 0;

function makeHub() {
  hub = link && sim ? new Hub(sim) : undefined;
  hub?.choose(chosenNames);
  if (lastCommand && hub?.set(lastCommand)) post({ type: 'teamUses', uses: hub.uses() });
}

function connect() {
  const { protocol, host } = self.location;
  const ws = new WebSocket(`${protocol === 'https:' ? 'wss' : 'ws'}://${host}/ws`);
  link = ws;
  lastCommand = undefined;
  makeHub();
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data)) as ServerMessage;
    if (m.type !== 'team.command') return;
    lastCommand = m.command;
    if (hub?.set(m.command)) post({ type: 'teamUses', uses: hub.uses() });
  };
  // the page says that the backend is gone; this one just tries again
  ws.onclose = () => link === ws && setTimeout(() => link === ws && connect(), 2000);
}

function tellCode(now: number, pad: FtcGamepad) {
  if (!hub || link?.readyState !== WebSocket.OPEN || now - lastSense < 8) return;
  lastSense = now;
  const sense = hub.sense({ ...pad });
  link.send(JSON.stringify({ type: 'team.sense', sense } satisfies ClientMessage));
}

/**
 * Runs goBILDA's TeleOp mechanism code every physics step (so its "feed once the launcher is at speed" check sees
 * the encoder as the robot would). Robots without goBILDA's hardware names just get nothing here.
 */
function mechanismPowers(s: DriveSim, gamepad1: FtcGamepad): Record<string, number> {
  if (s.carousel || s.labelled) return {}; // they run their own motors (setCarousel, setPressed)
  const launcher = hw.launcher;
  const out = gobildaTeleop(gamepad1, launcher ? s.getVelocity(launcher) : 0, launcherTarget);
  if (launcher) s.setVelocity(launcher, out.launcherVelocity, LAUNCHER_PIDF);
  const powers: Record<string, number> = {};
  for (const [name, p] of Object.entries(out.powers)) {
    const id = hw[name];
    if (id) powers[id] = p;
  }
  return powers;
}

function stepOnce(s: DriveSim) {
  s.step();
  match?.update();
  acc -= DT;
  steps++;
}

function tick() {
  const now = performance.now();
  acc = Math.min(acc + (now - last) / 1000, MAX_CATCHUP);
  last = now;
  if (!sim) return void (acc = 0);
  if (paused) acc = 0; // hold still, but keep showing where a reset puts the robot
  const dt = sim.robot.mechanisms.find((m): m is Drivetrain => m.type === 'drivetrain')!;
  while (acc >= DT) {
    const enabled = match?.robotEnabled ?? true;
    if (hub) {
      hub.step(enabled);
      sim.setCarousel(enabled ? hub.ballCommand() : undefined);
      stepOnce(sim);
      continue;
    }
    const wanted = enabled ? cmd : STOP;
    sim.setCarousel(
      enabled
        ? { intake: pad.right_trigger - pad.left_trigger, shoot: pad.right_bumper, place: pad.left_bumper }
        : undefined,
    );
    sim.setPressed(enabled ? pressed : undefined);
    const c =
      (enabled ? sim.carousel?.drive : undefined) ??
      (fieldCentric ? fieldToRobot(wanted, sim.state().heading) : wanted);
    const turn = (enabled ? sim.carousel?.turn : undefined) ?? c.turn;
    sim.setPowers({
      ...drivePowers(dt, sim.robot.actuators, { ...c, turn }),
      ...mechanismPowers(sim, enabled ? pad : NEUTRAL),
    });
    stepOnce(sim);
  }
  tellCode(now, pad);
  if (now - stepsWindowStart >= 1000) {
    stepsPerSecond = (steps * 1000) / (now - stepsWindowStart);
    steps = 0;
    stepsWindowStart = now;
  }
  if (now - lastPost < 1000 / 60) return; // physics at 240 Hz, snapshots at ~60 Hz
  lastPost = now;
  post({ type: 'state', state: sim.state(), stepsPerSecond, match: match?.state() });
}

onmessage = async (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  try {
    switch (m.type) {
      case 'load':
        await initPhysics();
        sim?.free();
        match = undefined;
        sim = new DriveSim(m.robot, m.mass, m.start, m.field, m.pieces, m.shell);
        makeHub();
        hw = Object.fromEntries(m.robot.actuators.map((a) => [a.hwName, a.id]));
        post({ type: 'ready' });
        break;
      case 'drive':
        cmd = m.cmd;
        pad = m.pad;
        pressed = new Set(m.pressed);
        fieldCentric = m.fieldCentric;
        break;
      case 'reset':
      case 'startMatch':
        sim?.reset(m.start.x, m.start.y, m.start.heading);
        sim?.resetPieces();
        match = sim && m.type === 'startMatch' ? new Match(sim, 'red') : undefined;
        break;
      case 'team':
        if (m.on === !!link) break;
        if (m.on) connect();
        else {
          const old = link;
          link = undefined;
          old?.close();
          hub = undefined;
          lastCommand = undefined;
          sim?.setTeam(undefined);
        }
        break;
      case 'teamNames':
        chosenNames = m.chosen;
        hub?.choose(chosenNames);
        if (hub) post({ type: 'teamUses', uses: hub.uses() });
        break;
      case 'pause':
        paused = m.paused;
        break;
      case 'launcherTarget':
        launcherTarget = m.ticksPerSecond;
        break;
    }
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};

// shortcut: setInterval(4 ms) is jittery on Windows (~1-16 ms); the accumulator keeps sim time exact anyway.
setInterval(tick, 4);
