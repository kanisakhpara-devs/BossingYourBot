import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'three/examples/jsm/libs/fflate.module.js';
import { readFileSync } from 'node:fs';
import { bindingsFor, pressedControls } from './input/bindings';
import { NEUTRAL } from './input/gamepad';
import { readPack } from './robotPack';

const json = JSON.parse(
  readFileSync('apps/web/public/samples/gobilda-mecanum-starterbot/robot.json', 'utf8'),
);
const glb = strToU8('glTF....');
const zip = (robot: unknown, more: Record<string, Uint8Array> = {}, folder = '') =>
  zipSync({ [`${folder}robot.json`]: strToU8(JSON.stringify(robot)), [`${folder}robot.glb`]: glb, ...more });

describe('robot zips', () => {
  it('reads a good one, also when it was zipped again inside a folder', () => {
    expect(readPack(zip(json)).robot.id).toBe(json.id);
    const mac = { '__MACOSX/My robot/robot.json': strToU8('x') };
    expect(readPack(zip(json, mac, 'My robot/')).robot.id).toBe(json.id);
  });

  it('explains what is wrong with a bad one', () => {
    expect(() => readPack(strToU8('not a zip'))).toThrow(/not a zip file/);
    expect(() => readPack(zipSync({ 'a.txt': strToU8('a') }))).toThrow(/not a BossingYourBot robot/);
    expect(() => readPack(zip({ ...json, schemaVersion: 99 }))).toThrow(/Update the app/);
    const other = { ...json, actuators: json.actuators.map((a: object) => ({ ...a, model: 'new-motor' })) };
    expect(() => readPack(zip(other))).toThrow(/does not know the motor "new-motor"/);
    const shell = { positions: [0, 0, 0], indices: [0, 0, 5] };
    expect(() => readPack(zip(json, { 'shell.json': strToU8(JSON.stringify(shell)) }))).toThrow(
      /collision shape/,
    );
  });

  it('a control answers to its own button and key, or the ones the driver chose', () => {
    const controls = [
      { id: 'up', name: 'Up', button: 'dpad_up' as const, action: { type: 'goto' as const, joints: {} } },
    ];
    const held = (saved: Parameters<typeof bindingsFor>[1], key: string, dpad_up = false) =>
      pressedControls(bindingsFor(controls, saved), { ...NEUTRAL, dpad_up }, new Set([key]));
    expect(held({}, 'ArrowUp')).toEqual(['up']);
    expect(held({}, '', true)).toEqual(['up']);
    const saved = { up: { button: 'a' as const, key: 'KeyP' } };
    expect(held(saved, 'KeyP')).toEqual(['up']);
    expect(held(saved, 'ArrowUp', true)).toEqual([]);
  });
});
