// Labels from the tool → a robot that drives the right way, and a zip the app can read.
import { beforeAll, describe, expect, it } from 'vitest';
import { Document, NodeIO } from '@gltf-transform/core';
import { unzipSync } from 'three/examples/jsm/libs/fflate.module.js';
import type { Vec3 } from '@bossingyourbot/protocol';
import { DriveSim, drivePowers, initPhysics, robotMass, robotProblems } from '@bossingyourbot/physics';
import {
  buildRobot,
  DRIVES,
  emptyLabels,
  labelProblems,
  suggestControls,
  suggestWheels,
  type Labels,
  type PartBox,
} from './label.js';
import { buildPack } from './pack.js';

beforeAll(() => initPhysics());

const box = (name: string, c: Vec3, half: Vec3): PartBox => ({
  name,
  min: c.map((v, i) => v - half[i]!) as Vec3,
  max: c.map((v, i) => v + half[i]!) as Vec3,
});
/** A robot drawn with its front along CAD −y and its floor at z = 1, like a CAD that is not centred. */
const parts: PartBox[] = [
  box('frame', [2, 0, 1.1], [0.15, 0.2, 0.03]),
  ...[-1, 1].flatMap((x) =>
    [-1, 1].flatMap((y) => [
      box('3625-0001-0104', [2 + x * 0.2, y * 0.15, 1.052], [0.016, 0.048, 0.048]),
      box('Tyre', [2 + x * 0.2, y * 0.15, 1.052], [0.016, 0.05, 0.05]),
    ]),
  ),
  box('lift', [2, 0.1, 1.2], [0.02, 0.02, 0.1]),
  box('claw', [2, 0.05, 1.3], [0.02, 0.02, 0.02]),
  box('roller', [2, -0.19, 1.09], [0.1, 0.024, 0.024]),
];
const motor = (hwName: string, reversed = false) => ({
  model: 'gobilda-5203-2402-0019',
  hwName,
  reversed,
  ratio: 1,
});

function labels(drive: Labels['drive'] = 'mecanum'): Labels {
  return {
    ...emptyLabels('test', 'Test'),
    front: '-y',
    drive,
    mass: 10,
    wheels: suggestWheels(parts).map((ids, i) => ({
      id: `w${i}`,
      parts: ids,
      diameter: 0.104,
      motor: motor(`m${i}`, i % 2 === 0),
      steer: { parts: [], servo: { ...motor(`s${i}`), model: 'axon-mini-mk2' } },
    })),
  };
}

describe('labels to robot', () => {
  it('finds four whole wheels, tyres included', () => {
    expect(suggestWheels(parts).map((ids) => ids.length)).toEqual([2, 2, 2, 2]);
  });

  it.each(DRIVES)('%s drives forward, sideways if it can, and turns left', (drive) => {
    const { robot } = buildRobot(labels(drive), parts, '2026-12-27');
    expect(robotProblems(robot)).toEqual([]);
    const move = (cmd: { forward: number; left: number; turn: number }, seconds = 1) => {
      const sim = new DriveSim(robot, robotMass(robot));
      const dt = robot.mechanisms.find((m) => m.type === 'drivetrain')!;
      for (let i = 0; i < 240 * seconds; i++) {
        sim.setPowers(drivePowers(dt, robot.actuators, cmd));
        sim.step();
      }
      const s = sim.state();
      return { x: s.p[0], y: s.p[1], heading: s.heading };
    };
    const f = move({ forward: 0.5, left: 0, turn: 0 });
    expect(f.x).toBeGreaterThan(0.2);
    expect(Math.abs(f.y)).toBeLessThan(0.02);
    const turned = move({ forward: 0, left: 0, turn: 0.5 }, 0.5).heading; // a full second would pass 180°
    expect(turned).toBeGreaterThan(0.2);
    const side = move({ forward: 0, left: 0.5, turn: 0 }).y;
    if (drive === 'traction' || drive === 'omni') expect(Math.abs(side)).toBeLessThan(0.05);
    else expect(side).toBeGreaterThan(0.15);
  });

  it('turns lift, claw and intake labels into a zip with matching nodes', async () => {
    const [lift, claw, roller] = [9, 10, 11];
    const l = labels();
    const moving = {
      on: 'chassis',
      direction: { along: 'up' as const, tilt: 0 },
      axle: [2, 0, 1.3] as Vec3,
      min: 0,
      motors: 2,
      pulley: 0.04,
      stages: 2,
      mass: 1,
    };
    l.moving = [
      {
        ...moving,
        id: 'moving1',
        name: 'Lift',
        kind: 'slide',
        parts: [lift],
        max: 0.3,
        motor: motor('lift', true),
      },
      {
        ...moving,
        id: 'moving2',
        name: 'Claw',
        kind: 'turn',
        on: 'moving1',
        parts: [claw],
        max: 90,
        motor: motor('claw'),
      },
    ];
    l.rollers = [
      {
        id: 'roller1',
        name: 'Intake',
        on: 'chassis',
        parts: [roller],
        direction: { along: 'left', tilt: 0 },
        use: 'intake',
        motor: motor('intake'),
        flip: false,
      },
    ];
    l.grabs = [
      { id: 'grab1', name: 'Claw', on: 'moving1', center: [2, 0, 1.3], radius: 0.06, takes: ['pollen'] },
    ];
    l.controls = suggestControls(l);
    l.preload = [[2, 0, 1.3]];

    const doc = new Document();
    const scene = doc.createScene();
    const buffer = doc.createBuffer();
    parts.forEach((p, i) => {
      const position = doc
        .createAccessor()
        .setType('VEC3')
        .setArray(new Float32Array([...p.min, ...p.max, p.min[0], p.max[1], p.min[2]]))
        .setBuffer(buffer);
      const indices = doc
        .createAccessor()
        .setArray(new Uint32Array([0, 1, 2]))
        .setBuffer(buffer);
      const prim = doc.createPrimitive().setAttribute('POSITION', position).setIndices(indices);
      scene.addChild(doc.createNode(String(i)).setMesh(doc.createMesh().addPrimitive(prim)));
    });
    const files = unzipSync(await buildPack(await new NodeIO().writeBinary(doc), parts, l, '2026-12-27'));
    const robot = JSON.parse(new TextDecoder().decode(files['robot.json']));

    const at = Object.fromEntries(
      (await new NodeIO().readBinary(files['robot.glb']!))
        .getRoot()
        .listNodes()
        .map((n) => [n.getName(), n.getWorldTranslation()]),
    );
    // CAD −y is forward, and CAD +x is then the robot's left
    const near = (name: string, want: Vec3) =>
      at[name]!.forEach((v, i) => expect(v, `${name} ${i}`).toBeCloseTo(want[i]!, 4));
    near('joint:moving1', [-0.1, 0, 0.2]);
    near('joint:moving2', [0, 0, 0.3]);
    near('roller:roller1', [0.19, 0, 0.09]);
    expect(robot.preload).toEqual([[0, 0, 0.3]]);
    expect(robot.grabs[0].center).toEqual([0, 0, 0.3]);
    // half the pulley, shared by two stages; the code's REVERSE is taken out again
    expect(robot.joints[0].drive.perRad).toBeCloseTo(-0.01);
    expect(robot.controls.map((c: { id: string }) => c.id)).toContain('grab1Grab');
    expect(
      JSON.parse(new TextDecoder().decode(files['shell.json'])).links.map((x: { joint: string }) => x.joint),
    ).toEqual(['moving1', 'moving2']);
  });

  it('says what is still missing', () => {
    const l = labels();
    l.wheels[0]!.motor.hwName = '';
    l.wheels[1]!.parts = [];
    expect(labelProblems(l, parts)).toEqual([
      'Wheel 1: enter the motor’s name in the team’s code.',
      'Wheel 2 has no parts.',
    ]);
  });
});
