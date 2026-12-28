// What a REV hub does between a team's code and its motors: run modes, encoders and their resets. The code says what it wants at
// its own pace; the hub's control loops run here, every physics step, as they do inside the hub on a robot.
import { findMotor } from '@bossingyourbot/parts-library';
import type { HubCommand, HubSense, MotorCommand, Robot } from '@bossingyourbot/protocol';
import type { CarouselCommand } from './ballPath.js';
import { matchHardware, type HardwareKind, type HardwareMatch } from './hardwareNames.js';
import type { DriveSim } from './sim.js';

/** What the SDK takes as a motor's top speed for its velocity modes (MotorConfigurationType). */
const ACHIEVABLE = 0.85;
/** The hub's full output, in the units of its PIDF coefficients. */
const FULL = 32767;
/** ASSUMPTION: how often the hub adds to the I term, Hz. REV does not say. */
const HUB_HZ = 50;

interface Encoder {
  resets: number;
  /** Shaft angle where it counts from, rad. */
  zero: number;
  /** Shaft angle a step ago, and the speed since, rad and rad/s. */
  angle: number;
  speed: number;
  sum: number;
  lastError: number;
}

export interface HardwareUse {
  name: string;
  kind: HardwareKind;
  /** hwNames of what it moves on this robot; empty when it moves nothing. */
  to: string[];
}

export class Hub {
  private command: HubCommand = { m: {}, s: {}, c: {} };
  private match: HardwareMatch = {};
  private chosen: HardwareMatch = {};
  private readonly encoders = new Map<string, Encoder>();
  /** The powers of the last step, by actuator id. */
  private last: Record<string, number> = {};
  private readonly robot: Robot;

  constructor(private readonly sim: DriveSim) {
    this.robot = sim.robot;
  }

  /** What the driver picked for some of the names, over what matchHardware thinks. */
  choose(chosen: HardwareMatch) {
    this.chosen = chosen;
    this.match = {};
    this.set(this.command); // code that stands still sends nothing new
  }

  /** Returns true when the code uses names it did not use before. */
  set(command: HubCommand): boolean {
    this.command = command;
    const names = this.names();
    const known = Object.keys(this.match);
    if (known.length === Object.keys(names).length && known.every((n) => n in names)) return false;
    const picked = Object.fromEntries(Object.entries(this.chosen).filter(([n]) => n in names));
    const rest = Object.fromEntries(Object.entries(names).filter(([n]) => !(n in picked)));
    this.match = { ...matchHardware(rest, this.robot), ...picked };
    return true;
  }

  private names(): Record<string, HardwareKind> {
    const { m, s, c } = this.command;
    const all = (o: object, kind: HardwareKind) => Object.keys(o).map((n) => [n, kind] as const);
    return Object.fromEntries([...all(m, 'motor'), ...all(s, 'servo'), ...all(c, 'servo')]);
  }

  uses(): HardwareUse[] {
    const hwName = (id: string) => this.robot.actuators.find((a) => a.id === id)?.hwName ?? id;
    return Object.entries(this.names()).map(([name, kind]) => ({
      name,
      kind,
      to: (this.match[name] ?? []).map(hwName),
    }));
  }

  private motorOf(name: string) {
    const a = this.robot.actuators.find((x) => x.id === this.match[name]?.[0]);
    // a name that moves nothing still turns a motor somewhere, or code that waits for it would wait forever
    const m = findMotor(a?.kind === 'motor' ? a.model : 'gobilda-5203-2402-0019');
    return { perRad: m.countsPerRev.value / (2 * Math.PI), top: m.freeSpeed.value };
  }

  private encoder(name: string, cmd: MotorCommand): Encoder {
    let e = this.encoders.get(name);
    if (!e) {
      const angle = this.sim.shaftAngle(this.match[name]?.[0]) ?? 0;
      this.encoders.set(
        name,
        (e = { resets: cmd.resets, zero: angle, angle, speed: 0, sum: 0, lastError: 0 }),
      );
    }
    if (e.resets !== cmd.resets) {
      e.resets = cmd.resets;
      e.zero = e.angle;
      e.sum = 0;
    }
    return e;
  }

  /** The power the hub puts on a motor now, -1 to 1, the way the shaft turns. */
  private output(name: string, cmd: MotorCommand, e: Encoder, dt: number): number {
    const { perRad, top } = this.motorOf(name);
    if (cmd.mode === 'STOP_AND_RESET_ENCODER') return 0;
    if (cmd.mode === 'RUN_WITHOUT_ENCODER') return cmd.p;
    const most = top * perRad * ACHIEVABLE;
    let want = cmd.v ?? cmd.p * most;
    if (cmd.mode === 'RUN_TO_POSITION') {
      const limit = Math.abs(want);
      const off = cmd.g - (e.angle - e.zero) * perRad;
      want = Math.min(Math.max(cmd.kp * off, -limit), limit);
    }
    const error = want - e.speed * perRad;
    const [p, i, d, f] = cmd.k;
    if (i) e.sum = Math.min(Math.max(e.sum + error * dt * HUB_HZ, -FULL / i), FULL / i);
    const raw = p * error + i * e.sum + (d * (error - e.lastError)) / (dt * HUB_HZ) + f * want;
    e.lastError = error;
    // it brakes by itself at a standstill, instead of whining
    if (want === 0 && Math.abs(e.speed) < 0.05) return 0;
    return Math.min(Math.max(raw / FULL, -1), 1);
  }

  /** One physics step, before the simulation's own. `enabled`: false between the periods of a match. */
  step(enabled: boolean) {
    const { sim } = this;
    const powers: Record<string, number> = {};
    const goals: Record<string, number> = {};
    /** The sim wants powers as code sets them, so before the motor's direction. */
    const push = (id: string, shaft: number) => {
      const a = this.robot.actuators.find((x) => x.id === id);
      powers[id] = shaft * (a?.direction === 'REVERSE' ? -1 : 1);
    };
    for (const [name, cmd] of Object.entries(this.command.m)) {
      const ids = this.match[name] ?? [];
      const e = this.encoder(name, cmd);
      const real = sim.shaftAngle(ids[0]);
      const out = enabled ? this.output(name, cmd, e, sim.dt) : 0;
      const angle =
        real ??
        e.angle + (e.speed + (out * this.motorOf(name).top - e.speed) * Math.min(sim.dt / 0.1, 1)) * sim.dt;
      e.speed = (angle - e.angle) / sim.dt;
      e.angle = angle;
      for (const id of ids) {
        push(id, out);
        sim.setZeroPower(id, cmd.brake ? 'BRAKE' : 'FLOAT');
      }
    }
    for (const [name, power] of Object.entries(this.command.c))
      for (const id of this.match[name] ?? []) push(id, enabled ? power : 0);
    for (const [name, at] of Object.entries(this.command.s)) {
      if (at === null) continue;
      for (const id of this.match[name] ?? []) {
        const joint = this.robot.joints.find((j) => j.drive?.actuatorId === id);
        // shortcut: 0 and 1 are the ends of what it moves; the real ends depend on how the horn was put on
        if (joint?.limits)
          goals[joint.id] = joint.limits.value[0] + at * (joint.limits.value[1] - joint.limits.value[0]);
        else push(id, enabled ? at * 2 - 1 : 0);
      }
    }
    this.last = powers;
    sim.setTeam({ powers, goals: enabled ? goals : {} });
  }

  /**
   * The concept bots move their balls in code of their own (ballPath.ts), so a team's code cannot run each of their motors:
   * turning the intake takes balls in, and a launcher that turns shoots.
   */
  ballCommand(): CarouselCommand {
    const most = (...hwNames: string[]) =>
      this.robot.actuators
        .filter((a) => hwNames.includes(a.hwName))
        .map((a) => this.last[a.id] ?? 0)
        .reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);
    return {
      intake: most('intake', 'rampFront', 'rampBack'),
      shoot: most('launcher', 'launcher2') > 0.1,
      place: false,
    };
  }

  sense(pad: HubSense['g']): HubSense {
    const s = this.sim.state();
    return {
      m: Object.fromEntries(
        [...this.encoders]
          .filter(([name]) => name in this.command.m)
          .map(([name, e]) => {
            const { perRad } = this.motorOf(name);
            return [name, [(e.angle - e.zero) * perRad, e.speed * perRad, e.resets]];
          }),
      ),
      p: [s.p[0], s.p[1], s.heading, s.v[0], s.v[1], s.omegaZ],
      b: this.sim.battery,
      g: pad,
    };
  }
}
