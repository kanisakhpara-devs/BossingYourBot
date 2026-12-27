// Dev harness: how often a concept bot's shots go in the HIVE from a grid of spots, its FLOWER drops, and shots
// while it drives past the HIVE (Concept Bot 3).
// Usage: tsx --conditions=source scripts/try-carousel.ts hive|flower|moving [concept-bot-2 [nectar]]
import { readFileSync } from 'node:fs';
import { migrateRobot, type Drivetrain } from '@bossingyourbot/protocol';
import { DriveSim, drivePowers, FLOWERS, initPhysics, robotMass, type PieceDef } from '../src/index.js';

const dir = new URL('../../../apps/web/public/', import.meta.url);
const read = (f: string) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
const robot = migrateRobot(read(`samples/${process.argv[3] ?? 'concept-bot-1'}/robot.json`));
const drive = robot.mechanisms.find((m): m is Drivetrain => m.type === 'drivetrain')!;
const field = read('fields/biobuzz/collision.json').meshes;
const staged = read('fields/biobuzz/pieces.json').pieces as PieceDef[];
await initPhysics();

const load = (kind: 'pollen' | 'nectar', n: number): PieceDef[] =>
  Array.from({ length: n }, () => ({
    kind,
    color: kind === 'nectar' ? 'red' : 'yellow',
    p: [0, 0, 0.1],
    r: kind === 'nectar' ? 0.0458 : 0.0355,
    onRobot: true,
  }));

const REST = { forward: 0, left: 0, turn: 0 };
/** One step with the robot steering itself where it wants to, as the app does. */
const step = (sim: DriveSim, go = REST) => {
  const c = sim.carousel!.drive ?? go;
  sim.setPowers(drivePowers(drive, robot.actuators, { ...c, turn: sim.carousel!.turn ?? c.turn }));
  sim.step();
};
let [hits, shots] = [0, 0];
if (process.argv[2] === 'hive')
  for (const y of [-0.8, -1.0, -1.2, -1.4, -1.55])
    for (const x of [-1.2, -0.9, -0.6, -0.32, 0, 0.2, 1.2]) {
      const sim = new DriveSim(
        robot,
        robotMass(robot),
        { x, y, heading: Math.PI / 2 },
        field,
        load(process.argv[4] === 'nectar' ? 'nectar' : 'pollen', 4),
      );
      sim.setCarousel({ intake: 0, shoot: true, place: false });
      let last = '';
      let t = 0;
      for (; t < 240 * 12 && sim.state().carousel!.held; t++) {
        step(sim);
        last = sim.state().carousel!.status;
      }
      sim.setPowers({});
      const time = t / 240;
      for (let i = 0; i < 480; i++) sim.step();
      const p = sim.state().pieces;
      const fired = 4 - sim.state().carousel!.held;
      const inside = [0, 1, 2, 3].filter((i) => p[3 * i + 2]! > 1.1).length;
      hits += inside;
      shots += fired;
      console.log(`x ${x} y ${y}: ${inside} of ${fired} in, ${time.toFixed(1)} s ${fired < 4 ? last : ''}`);
      sim.free();
    }
if (process.argv[2] === 'moving')
  for (const y of [-1.2, -1.45])
    for (const way of [1, -1])
      for (const [forward, left] of [
        [0.4, 0],
        [0.8, 0],
        [0, 0.6],
      ] as const) {
        const sim = new DriveSim(
          robot,
          robotMass(robot),
          { x: -0.32 - way * 1.1, y, heading: left ? Math.PI / 2 : 0 },
          field,
          load(process.argv[4] === 'nectar' ? 'nectar' : 'pollen', 4),
        );
        sim.setCarousel({ intake: 0, shoot: false, place: false });
        for (let i = 0; i < 480; i++) step(sim); // spins up first
        sim.setCarousel({ intake: 0, shoot: true, place: false });
        const go = { forward: way * forward, left: -way * left, turn: 0 };
        let [fast, before] = [0, 4];
        for (let i = 0; i < 240 * 4 && way * (sim.pose().x + 0.32) < 1.1; i++) {
          step(sim, go);
          const { held } = sim.state().carousel!;
          if (held < before) fast = Math.max(fast, sim.robotSpeed());
          before = held;
        }
        const fired = 4 - sim.state().carousel!.held;
        sim.setCarousel({ intake: 0, shoot: false, place: false });
        for (let i = 0; i < 480; i++) step(sim);
        const p = sim.state().pieces;
        const inside = [0, 1, 2, 3].filter((i) => p[3 * i + 2]! > 1.1).length;
        hits += inside;
        shots += fired;
        console.log(`y ${y} ${JSON.stringify(go)}: ${inside} of ${fired} in, up to ${fast.toFixed(2)} m/s`);
        sim.free();
      }
if (process.argv[2] !== 'flower') console.log(`HIVE: ${hits} of ${shots}\n`);

if (process.argv[2] === 'flower')
  for (const kind of ['nectar', 'pollen'] as const)
    for (const [f, [fx, fy]] of FLOWERS.entries())
      for (const [off, twist] of [
        [0, 0],
        [0.25, 0.6],
        [-0.25, -2.5],
      ] as const) {
        const n = Math.abs(fx) > Math.abs(fy) ? [-Math.sign(fx), 0] : [0, -Math.sign(fy)];
        const start = {
          x: fx + 0.6 * n[0]! - off * n[1]!,
          y: fy + 0.6 * n[1]! + off * n[0]!,
          heading: Math.atan2(n[1]!, n[0]!) + twist,
        };
        const sim = new DriveSim(robot, robotMass(robot), start, field, [
          ...load(kind, 1),
          ...staged.filter((p) => !p.stock && Math.hypot(p.p[0] - fx, p.p[1] - fy) < 0.1),
        ]);
        sim.setCarousel({ intake: 0, shoot: false, place: true });
        let t = 0;
        let last = '';
        for (; t < 240 * 15 && sim.state().carousel!.held; t++) {
          step(sim);
          last = sim.state().carousel!.status;
        }
        sim.setPowers({});
        const at = sim.state();
        for (let i = 0; i < 360; i++) sim.step();
        const [x, y, z] = sim.piecePosition(0);
        const r = sim.pieces[0]!.r;
        const ok = Math.hypot(x - fx, y - fy) < 0.06 && z + r > 0.13 && z - r < 0.51;
        console.log(
          `${kind} FLOWER ${f} off ${off} twist ${twist}: ${ok ? 'IN' : 'MISSED'} ${(t / 240).toFixed(1)} s, rests ${Math.hypot(x - fx, y - fy).toFixed(3)} m off at z ${z.toFixed(3)}; robot ${Math.hypot(at.p[0] - fx, at.p[1] - fy).toFixed(3)} m away ${ok ? '' : last}`,
        );
        sim.free();
      }
