// What is wrong with a robot.json that parses, in words a team can act on. The import and the labelling tool both ask.
import { motors, servos } from '@bossingyourbot/parts-library';
import type { Robot, Vec3 } from '@bossingyourbot/protocol';

const unit = (v: Vec3) => Math.abs(Math.hypot(...v) - 1) < 0.01;

export function robotProblems(robot: Robot): string[] {
  const out: string[] = [];
  const say = (text: string) => void (out.includes(text) || out.push(text));
  const { joints, actuators, rollers, controls, grabs, mechanisms } = robot;
  const jointIds = new Set(joints.map((j) => j.id));
  const byId = new Map(actuators.map((a) => [a.id, a]));
  const known = (id: string | undefined, what: string) => {
    if (id !== undefined && !jointIds.has(id))
      say(`${what} is on a moving part that does not exist (${id}).`);
  };

  for (const list of [joints, actuators, rollers, controls, grabs]) {
    const seen = new Set<string>();
    for (const { id } of list) {
      if (seen.has(id)) say(`Two things are both called "${id}".`);
      seen.add(id);
    }
  }
  for (const a of actuators) {
    const models: { id: string }[] = a.kind === 'motor' ? motors : servos;
    if (!models.some((m) => m.id === a.model))
      say(`This version of BossingYourBot does not know the ${a.kind} "${a.model}". Try updating the app.`);
  }
  if (!robot.parts.some((p) => p.mass.value > 0)) say('The robot has no weight.');

  const drive = mechanisms.find((m) => m.type === 'drivetrain');
  if (!drive) say('The robot has no drivetrain.');
  for (const w of drive?.wheels ?? []) {
    if (byId.get(w.actuatorId)?.kind !== 'motor') say(`Wheel ${w.id} has no motor.`);
    if (w.transmissionId && !robot.transmissions.some((t) => t.id === w.transmissionId))
      say(`Wheel ${w.id} has no gearing (${w.transmissionId}).`);
    if (!unit(w.forward)) say(`Wheel ${w.id} has no rolling direction.`);
    if (!w.steering) {
      if (drive!.kind === 'swerve') say(`Wheel ${w.id} has no steering.`);
      continue;
    }
    if (!joints.find((j) => j.id === w.steering!.jointId)?.limits)
      say(`Wheel ${w.id} has no steering joint.`);
    if (byId.get(w.steering.actuatorId)?.kind !== 'servo') say(`Wheel ${w.id} has no steering servo.`);
  }

  const parentOf = (id: string) => {
    const j = joints.find((x) => x.id === id);
    return j && joints.find((x) => x.child === j.parent)?.id;
  };
  for (const j of joints) {
    if (!unit(j.axis)) say(`${j.id} has no direction to move in.`);
    if (j.drive && !byId.has(j.drive.actuatorId)) say(`${j.id} has no motor or servo.`);
    if (j.drive && !j.limits) say(`${j.id} has no limits.`);
    if (j.limits && j.limits.value[0] > j.limits.value[1]) say(`${j.id} has its limits the wrong way round.`);
    let up = parentOf(j.id);
    for (let n = 0; up && n <= joints.length; n++) {
      if (n === joints.length) say(`${j.id} is attached to itself.`);
      up = parentOf(up);
    }
  }
  for (const r of rollers) {
    known(r.jointId, r.name);
    if (r.actuatorId !== undefined && !byId.has(r.actuatorId)) say(`${r.name} has no motor or servo.`);
    if (!unit(r.axis)) say(`${r.name} has no axle direction.`);
  }
  for (const g of grabs) known(g.jointId, g.name);
  for (const c of controls) {
    const { action } = c;
    if (action.type === 'power')
      for (const id of Object.keys(action.powers))
        if (!byId.has(id)) say(`The control ${c.name} runs a motor that does not exist (${id}).`);
    const moved = action.type === 'goto' ? action.joints : action.type === 'grab' ? action.fingers : {};
    for (const id of Object.keys(moved)) {
      known(id, `The control ${c.name}`);
      if (jointIds.has(id) && !joints.find((j) => j.id === id)!.drive)
        say(`The control ${c.name} moves ${id}, which has no motor or servo.`);
    }
    if (action.type === 'grab' && !grabs.some((g) => g.id === action.grabId))
      say(`The control ${c.name} grabs with a claw that does not exist (${action.grabId}).`);
  }
  return out;
}
