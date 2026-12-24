// The referee against manual TU12 §10, on the shipped field and staging.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { migrateRobot } from '@bossingyourbot/protocol';
import { DriveSim, initPhysics, type PieceDef } from './sim.js';
import { robotMass } from './robotMass.js';
import { Match, matchClock, overlapsRect, snapToWall, startProblems, turnAtWall } from './match.js';

const pub = fileURLToPath(new URL('../../../apps/web/public/', import.meta.url));
const read = (f: string) => JSON.parse(readFileSync(pub + f, 'utf8'));
const robot = migrateRobot(read('samples/gobilda-mecanum-starterbot/robot.json'));
const field = read('fields/biobuzz/collision.json').meshes;
const pieces: PieceDef[] = read('fields/biobuzz/pieces.json').pieces;
const WALL = { x: -1.586, y: 0, heading: 0 };

beforeAll(() => initPhysics());

const start = (at = WALL) => {
  const sim = new DriveSim(robot, robotMass(robot), at, field, pieces);
  const match = new Match(sim, 'red');
  const run = (seconds: number) => {
    for (let i = 0; i < seconds * 240; i++) {
      sim.step();
      match.update();
    }
    return match.state();
  };
  /** Jumps the match clock without simulating the time in between. */
  const skipTo = (t: number) => {
    sim.t = t;
    return run(0.1);
  };
  return { sim, match, run, skipTo };
};
const loose = pieces.flatMap((p, i) =>
  p.kind === 'pollen' && p.p[2] < 0.036 && Math.abs(p.p[1]) > 1.74 ? [i] : [],
);
const entered = (sim: DriveSim, color: string) =>
  pieces.filter((p, i) => p.stock && p.color === color && Math.abs(sim.piecePosition(i)[0]) < 1.79).length;

describe('match clock (Table 9-1, §10.4)', () => {
  it.each([
    [0, 'auto', 150],
    [29.9, 'auto', 120.1],
    [30, 'transition', 8],
    [38, 'teleop', 120],
    [98, 'teleop', 60],
    [158, 'settling', 0],
  ])('%d s in: %s, timer %d', (t, period, clock) => {
    expect(matchClock(t).period).toBe(period);
    expect(matchClock(t).clock).toBeCloseTo(clock, 5);
  });
});

it('overlapsRect needs a real overlap, also for a turned robot', () => {
  const diamond = [
    [0, 1],
    [-1, 0],
    [0, -1],
    [1, 0],
  ] as const;
  expect(overlapsRect(diamond, { x0: 0.4, x1: 2, y0: 0.4, y1: 2 })).toBe(true);
  expect(overlapsRect(diamond, { x0: 0.6, x1: 2, y0: 0.6, y1: 2 })).toBe(false); // bounding boxes overlap, shapes do not
});

describe('start position (G304)', () => {
  const at = (x: number, y: number, deg = 0) => ({ x, y, heading: (deg * Math.PI) / 180 });
  const problems = (p: ReturnType<typeof at>, a: 'red' | 'blue' = 'red') =>
    startProblems(robot.collider, p, a, pieces);

  it('accepts the default start, and the mirrored one for blue', () => {
    expect(problems(WALL)).toEqual([]);
    expect(problems(at(1.586, 0, 180), 'blue')).toEqual([]);
  });

  it.each([
    [at(-1.2, 0), /touch the field wall/],
    [at(-1.7, 0), /inside the field/],
    [at(-1.586, 0.9), /LOADING ZONE/],
    [at(-1.586, -0.5), /FLOWER/],
    [at(0.1, -1.564), /red side/],
    [at(-1.586, -1.56), /POLLEN/], // on top of the GARDEN's
    [at(-0.6, 0), /HIVE stand/],
  ])('%o is refused', (p, why) => expect(problems(p).join(' ')).toMatch(why));

  it('snapToWall turns a near miss into a legal start, at any angle, and leaves the open field alone', () => {
    for (const deg of [0, 45, 90, 135, 180, 270])
      for (const x of [-1.9, -1.55]) {
        const p = snapToWall(robot.collider, at(x, 0, deg));
        if (x === -1.9) expect(problems(p)).toEqual([]);
        expect(problems(p)).not.toContain('Keep the whole robot inside the field.');
      }
    expect(snapToWall(robot.collider, at(-1, 0.2, 45))).toEqual(at(-1, 0.2, 45));
  });

  it('a robot at the wall stays there through a full turn', () => {
    let p = snapToWall(robot.collider, at(-0.7, -1.6));
    for (let i = 0; i < 8; i++) {
      p = turnAtWall(robot.collider, p, Math.PI / 4);
      expect(problems(p)).toEqual([]);
    }
  });

  it('pre-loads start on the robot wherever it is put', () => {
    const pre: PieceDef = {
      kind: 'pollen',
      color: 'yellow',
      r: 0.0355,
      p: [0.08, -0.05, 0.07],
      onRobot: true,
    };
    const sim = new DriveSim(robot, robotMass(robot), WALL, [], [pre]);
    expect(sim.piecePosition(0)[0]).toBeCloseTo(-1.506, 3);
    sim.reset(-1, 1, Math.PI / 2);
    sim.resetPieces();
    const [x, y, z] = sim.piecePosition(0);
    expect([x, y, z].map((v) => +v.toFixed(3))).toEqual([-0.95, 1.08, 0.07]);
  });
});

describe('scoring (Table 10-2)', () => {
  it('the untouched field scores its staged GARDEN and CELL pieces, the same for both sides', () => {
    const s = start().run(4); // long enough for a badly staged ball to roll away
    for (const a of ['red', 'blue'] as const)
      expect(s.score[a]).toMatchObject({
        garden: 4,
        cell: 6,
        hiveTips: 0,
        leave: 0,
        teleopPark: 0,
        total: 10,
      });
  });

  it('LEAVE and AUTO PARK are fixed when AUTO ends; TELEOP PARK is separate', () => {
    const { sim, match, run, skipTo } = start();
    sim.reset(-1.5, 0.9, 0); // in the red LOADING ZONE, clear of the wall
    expect(run(0.1).score.red).toMatchObject({ leave: 3, autoPark: 5 });
    expect(skipTo(31).period).toBe('transition');
    expect(match.robotEnabled).toBe(false);
    sim.reset(0, -1.2, 0);
    expect(skipTo(40).score.red).toMatchObject({ leave: 3, autoPark: 5, teleopPark: 0 });
    expect(match.robotEnabled).toBe(true);
    sim.reset(-1.5, 0.9, 0);
    expect(run(0.1).score.red.teleopPark).toBe(5);
    expect(match.state().score.blue).toMatchObject({ leave: 0, autoPark: 0, teleopPark: 0 });
  });

  it.each([
    ['blue', 'red', 1],
    ['red', 'blue', -1],
  ] as const)(
    'a %s TIP scores 20, empties the CELL and brings in exactly one NECTAR',
    (tips, other, s180) => {
      const { sim, run } = start();
      const xs = [0.2, 0.42, 0.3, 0.14];
      loose.slice(0, 4).forEach((piece, k) => {
        sim.placePiece(piece, [s180 * xs[k]!, s180 * 0.445, 1.75]); // the CELL that is up, on top of its 3 NECTAR
        run(0.6);
      });
      const s = run(4);
      expect(s.score[tips]).toMatchObject({ tips: 1, hiveTips: 20, cell: 0 });
      expect(s.score[other].tips).toBe(0);
      expect(entered(sim, tips)).toBe(1);
      expect(entered(sim, other)).toBe(0);
    },
    60_000,
  );

  it('the last minute lets every NECTAR in, on the tiles of its own LOADING ZONE', () => {
    const { sim, run, skipTo } = start();
    skipTo(97);
    expect(entered(sim, 'red')).toBe(0);
    skipTo(98);
    run(1.5);
    pieces.forEach((p, i) => {
      const [x, y] = sim.piecePosition(i);
      if (!p.stock || Math.abs(x) > 1.79) return;
      const s = p.color === 'red' ? 1 : -1;
      expect(x * s).toBeLessThan(-1.45);
      expect(y * s).toBeGreaterThan(0.55);
      expect(y * s).toBeLessThan(1.25);
    });
    expect(entered(sim, 'red')).toBeGreaterThanOrEqual(2);
    // as many as fit; the fifth waits for space
    run(4);
    expect(entered(sim, 'red')).toBeGreaterThanOrEqual(4);
  }, 60_000);

  it('a FLOWER pays 2 per piece to the top NECTAR and 5 to the bottom one', () => {
    const { sim, run, skipTo } = start();
    skipTo(100);
    const at = (z: number) => [-0.594, 1.728, z] as [number, number, number];
    const [red, blue] = ['red', 'blue'].map((c) => pieces.findIndex((p) => p.color === c && !p.stock));
    sim.placePiece(blue!, at(0.345));
    sim.placePiece(red!, at(0.44));
    const s = run(0.5);
    expect(s.score.blue.flowerBottom).toBe(5);
    expect(s.score.red.flowerBottom).toBe(0);
    expect(s.score.blue.flowerOwned).toBe(0);
    expect(s.score.red.flowerOwned).toBeGreaterThanOrEqual(8); // both NECTAR and the staged POLLEN above the middle ring
  }, 30_000);

  it('ends once everything rests, then the score stays fixed', () => {
    const { sim, run, skipTo } = start();
    expect(skipTo(158).period).not.toBe('teleop');
    const end = run(11);
    expect(end.period).toBe('final');
    sim.reset(-1.5, 0.9, 0);
    expect(run(0.5)).toEqual(end);
  }, 60_000);
});
