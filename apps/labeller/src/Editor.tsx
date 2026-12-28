import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PAD_BUTTONS, type Control } from '@bossingyourbot/protocol';
import {
  AXES,
  boxOf,
  boxToBody,
  centre,
  frameOf,
  labelProblems,
  limitsOf,
  nearestModel,
  partsInside,
  perRad,
  suggestControls,
  suggestWheels,
  topSpeed,
  wheelDiameter,
  type Drive,
  type GrabLabel,
  type Labels,
  type MovingLabel,
  type PartBox,
  type RollerLabel,
  type WheelLabel,
} from '../../../packages/cad-import/src/label';
import { findMotor, findServo, servos } from '@bossingyourbot/parts-library';
import { BUTTON_NAME } from '../../web/src/input/bindings';
import { api } from './api';
import { Check, DirectionFields, DriveFields, Num, Pick, Text } from './fields';
import { COLOURS, View } from './View';

const DRIVES = [
  ['mecanum', 'Mecanum'],
  ['traction', 'Tank (traction or 6 wheels)'],
  ['omni', 'Omni wheels, straight'],
  ['xdrive', 'X-drive (omni at 45°)'],
  ['swerve', 'Swerve'],
] as const;
const FRONTS = AXES.map((a) => [a, `CAD ${a.replace('-', '−')}`] as const);
const DEFAULT_MOTOR = 'gobilda-5203-2402-0019';

/** The first id of this kind that is free. */
function fresh(prefix: string, used: { id: string }[]) {
  for (let n = 1; ; n++) if (!used.some((u) => u.id === `${prefix}${n}`)) return `${prefix}${n}`;
}

export function Editor(props: { id: string; parts: PartBox[]; labels: Labels; close: () => void }) {
  const { id, parts } = props;
  const [labels, setLabels] = useState(props.labels);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [hidden, setHidden] = useState<ReadonlySet<number>>(new Set());
  const [pose, setPose] = useState<Record<string, number>>({});
  const [search, setSearch] = useState('');
  const [refused, setRefused] = useState<string[]>([]);
  const [status, setStatus] = useState<{ text: string; bad?: boolean }>();

  const latest = useRef(labels);
  const saved = useRef(labels);
  const save = async () => {
    const now = latest.current;
    if (now === saved.current) return;
    await api(`${id}/labels.json`, { method: 'PUT', body: JSON.stringify(now) });
    saved.current = now;
  };
  useEffect(() => {
    latest.current = labels;
    const t = setTimeout(
      () => void save().catch((e: Error) => setStatus({ text: `Not saved: ${e.message}`, bad: true })),
      500,
    );
    return () => clearTimeout(t);
  });

  const set = (l: Partial<Labels>) => setLabels((old) => ({ ...old, ...l }));
  const picked = [...selected];
  const frame = useMemo(() => frameOf(labels, parts), [labels, parts]);
  const problems = useMemo(() => labelProblems(labels, parts), [labels, parts]);
  const middle = (ids: number[]) => centre(boxOf(ids.map((i) => parts[i]!))!);
  const bodyBox = (ids: number[]) => boxOf(ids.map((i) => boxToBody(frame, parts[i]!)))!;

  const wheel = (ids: number[], wheels: WheelLabel[]): WheelLabel => {
    const c = centre(bodyBox(ids));
    const hwName = `${c[0] > 0 ? 'front' : 'back'}${c[1] > 0 ? 'Left' : 'Right'}`;
    return {
      id: fresh('wheel', wheels),
      parts: ids,
      diameter: wheelDiameter(parts, ids),
      motor: {
        model: nearestModel(parts, ids, 'motor') ?? DEFAULT_MOTOR,
        hwName: wheels.some((w) => w.motor.hwName === hwName) ? '' : hwName,
        reversed: c[1] > 0,
        ratio: 1,
      },
    };
  };
  const addWheels = (groups: number[][]) =>
    setLabels((old) => ({
      ...old,
      wheels: groups.reduce((ws, ids) => [...ws, wheel(ids, ws)], old.wheels),
    }));
  const suggested = useMemo(() => suggestWheels(parts), [parts]);
  const offered = suggested.filter(
    (ids) =>
      !refused.includes(ids.join()) && !ids.some((i) => labels.wheels.some((w) => w.parts.includes(i))),
  );
  const drive = (hwName: string): Drive => ({
    model: nearestModel(parts, picked, 'motor') ?? DEFAULT_MOTOR,
    hwName,
    reversed: false,
    ratio: 1,
  });
  const addMoving = () =>
    set({
      moving: [
        ...labels.moving,
        {
          id: fresh('moving', labels.moving),
          name: `Moving part ${labels.moving.length + 1}`,
          kind: 'slide',
          on: 'chassis',
          parts: picked,
          direction: { along: 'up', tilt: 0 },
          axle: middle(picked),
          min: 0,
          max: 0,
          motor: drive(''),
          motors: 1,
          pulley: 0.038,
          stages: 1,
          mass: 0.5,
        },
      ],
    });
  const addRoller = () => {
    // a roller is longest along its axle; a wheel is thinnest along it
    const b = bodyBox(picked);
    const s = b.max.map((v, i) => v - b.min[i]!);
    const order = [0, 1, 2].sort((p, q) => s[p]! - s[q]!);
    const round = s[order[2]!]! / s[order[1]!]! < 1.3; // two equal sides: a wheel
    const k = round ? order[0]! : order[2]!;
    set({
      rollers: [
        ...labels.rollers,
        {
          id: fresh('roller', labels.rollers),
          name: `Roller ${labels.rollers.length + 1}`,
          on: 'chassis',
          parts: picked,
          direction: { along: (['front', 'left', 'up'] as const)[k]!, tilt: 0 },
          use: 'intake',
          motor: drive(''),
          flip: false,
        },
      ],
    });
  };

  const inBox = () => setSelected(new Set(partsInside(parts, picked).filter((i) => !hidden.has(i))));
  const sameName = () => {
    const names = new Set(picked.map((i) => parts[i]!.name));
    setSelected(new Set(parts.flatMap((p, i) => (names.has(p.name) ? [i] : []))));
  };
  const find = () => {
    const q = search.trim().toLowerCase();
    if (q) setSelected(new Set(parts.flatMap((p, i) => (p.name.toLowerCase().includes(q) ? [i] : []))));
  };
  const zip = async () => {
    setStatus({ text: 'Making the zip…' });
    try {
      await save();
      const blob = await (await api(`${id}/zip`, { method: 'POST' })).blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${id}.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
      setStatus({
        text: `${id}.zip is in your downloads. Import it in the app and drive it before you send it.`,
      });
    } catch (e) {
      setStatus({ text: (e as Error).message, bad: true });
    }
  };

  /** Removes one thing from a list, after asking. */
  const without = <T extends { id: string }>(list: T[], x: T, name: string) =>
    confirm(`Remove ${name}?`) ? list.filter((y) => y !== x) : list;
  const swap = <T extends { id: string }>(list: T[], next: T) =>
    list.map((x) => (x.id === next.id ? next : x));
  const partsRow = (ids: number[], onChange: (ids: number[]) => void) => (
    <div className="lab-row">
      <button type="button" onClick={() => setSelected(new Set(ids))}>
        Show {ids.length} {ids.length === 1 ? 'part' : 'parts'}
      </button>
      <button type="button" disabled={!picked.length} onClick={() => onChange(picked)}>
        Use the selected parts instead
      </button>
    </div>
  );
  const mounts = (not?: string) => [
    ['chassis', 'The chassis'] as const,
    ...labels.moving.filter((m) => m.id !== not).map((m) => [m.id, m.name] as const),
  ];
  const speed = topSpeed(labels);

  return (
    <main className="lab">
      <div className="lab-view stage">
        <View
          url={`/api/${id}/parts.glb`}
          parts={parts}
          labels={labels}
          selected={selected}
          hidden={hidden}
          pose={pose}
          onPick={(part, add) =>
            setSelected((old) => {
              if (part === undefined) return add ? old : new Set();
              const next = new Set(add ? old : []);
              if (add && old.has(part)) next.delete(part);
              else next.add(part);
              return next;
            })
          }
        />
        <div className="lab-tools">
          <form
            className="lab-row"
            onSubmit={(e) => {
              e.preventDefault();
              find();
            }}
          >
            <input
              aria-label="Find parts by name"
              placeholder="Find parts by name"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button>Find</button>
          </form>
          <div className="lab-row">
            <button type="button" disabled={!picked.length} onClick={inBox}>
              Add everything inside
            </button>
            <button type="button" disabled={!picked.length} onClick={sameName}>
              Select the same parts
            </button>
            <button
              type="button"
              disabled={!picked.length}
              onClick={() => {
                setHidden(new Set([...hidden, ...picked]));
                setSelected(new Set());
              }}
            >
              Hide
            </button>
            <button
              type="button"
              disabled={!picked.length}
              onClick={() => setHidden(new Set(parts.flatMap((_, i) => (selected.has(i) ? [] : [i]))))}
            >
              Hide the rest
            </button>
            <button type="button" disabled={!hidden.size} onClick={() => setHidden(new Set())}>
              Show all
            </button>
          </div>
          <p className="hint" role="status">
            {picked.length
              ? `${picked.length} selected: ${[...new Set(picked.map((i) => parts[i]!.name))].slice(0, 3).join(', ')}`
              : 'Click a part to select it. Ctrl+click adds more. Drag turns the view.'}
          </p>
        </div>
        <ul className="lab-key">
          {Object.entries(COLOURS).map(([k, c]) => (
            <li key={k}>
              <i style={{ background: c }} /> {k[0]!.toUpperCase() + k.slice(1)}
            </li>
          ))}
          <li>
            <i style={{ background: '#FFD23F' }} /> Arrow on the floor: front
          </li>
        </ul>
      </div>

      <div className="lab-panel">
        <div className="lab-row">
          <button
            type="button"
            className="back"
            onClick={() =>
              void save().then(props.close, (e: Error) =>
                setStatus({ text: `Not saved: ${e.message}`, bad: true }),
              )
            }
          >
            All robots
          </button>
          <span className="hint">Saves by itself</span>
        </div>

        <Section title="1. Robot">
          <Text label="Name the team sees" value={labels.name} onChange={(name) => set({ name })} />
          <Text label="Short description" value={labels.notes} onChange={(notes) => set({ notes })} />
          <Num
            label="Weight with battery (kg)"
            value={labels.mass}
            onChange={(mass) => set({ mass })}
            min={0}
          />
          <Pick label="Up is" value={labels.up} options={FRONTS} onChange={(up) => set({ up })} />
          <Pick label="Front is" value={labels.front} options={FRONTS} onChange={(front) => set({ front })} />
        </Section>

        <Section title="2. Wheels">
          <Pick
            label="Drivetrain"
            value={labels.drive}
            options={DRIVES}
            onChange={(d) => set({ drive: d })}
          />
          {offered.length > 0 && (
            <div className="lab-card">
              <b>These look like wheels. Check each one.</b>
              {offered.map((ids) => (
                <div className="lab-row" key={ids.join()}>
                  <button type="button" onClick={() => setSelected(new Set(ids))}>
                    Show
                  </button>
                  <button type="button" className="main-button" onClick={() => addWheels([ids])}>
                    It’s a wheel
                  </button>
                  <button type="button" onClick={() => setRefused([...refused, ids.join()])}>
                    It isn’t
                  </button>
                </div>
              ))}
            </div>
          )}
          {labels.wheels.map((w, i) => {
            const change = (x: Partial<WheelLabel>) => set({ wheels: swap(labels.wheels, { ...w, ...x }) });
            return (
              <Card
                key={w.id}
                title={`Wheel ${i + 1}${w.motor.hwName ? `: ${w.motor.hwName}` : ''}`}
                onRemove={() => set({ wheels: without(labels.wheels, w, `wheel ${i + 1}`) })}
              >
                {partsRow(w.parts, (p) => change({ parts: p }))}
                <Num
                  label="Diameter (mm)"
                  value={w.diameter}
                  scale={1000}
                  onChange={(diameter) => change({ diameter })}
                  min={0}
                />
                <DriveFields kind="motor" drive={w.motor} onChange={(motor) => change({ motor })} />
                {i === 0 && labels.wheels.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      set({
                        wheels: labels.wheels.map((x) => ({
                          ...x,
                          diameter: w.diameter,
                          motor: { ...x.motor, model: w.motor.model, ratio: w.motor.ratio },
                        })),
                      })
                    }
                  >
                    Same size, motor and gearing on every wheel
                  </button>
                )}
                {labels.drive === 'swerve' &&
                  (w.steer ? (
                    <>
                      <b>Steering</b>
                      {partsRow(w.steer.parts, (p) => change({ steer: { ...w.steer!, parts: p } }))}
                      <DriveFields
                        kind="servo"
                        drive={w.steer.servo}
                        onChange={(servo) => change({ steer: { ...w.steer!, servo } })}
                      />
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={!picked.length}
                      onClick={() =>
                        change({
                          steer: {
                            parts: picked.filter((p) => !w.parts.includes(p)),
                            servo: {
                              model: nearestModel(parts, picked, 'servo') ?? servos[0]!.id,
                              hwName: w.motor.hwName && `${w.motor.hwName}Steer`,
                              reversed: false,
                              ratio: 1,
                            },
                          },
                        })
                      }
                    >
                      The selected parts turn with this wheel
                    </button>
                  ))}
              </Card>
            );
          })}
          <button type="button" disabled={!picked.length} onClick={() => addWheels([picked])}>
            The selected parts are one wheel
          </button>
          {speed !== undefined && (
            <p className="hint">
              Top speed on paper: {speed.toFixed(2)} m/s. Check it against what the team said.
            </p>
          )}
        </Section>

        <Section title="3. Lifts, arms and claws">
          {labels.moving.map((m) => (
            <Moving
              key={m.id}
              m={m}
              pose={pose[m.id] ?? 0}
              onPose={(v) => setPose({ ...pose, [m.id]: v })}
              onChange={(next) => set({ moving: swap(labels.moving, next) })}
              onRemove={() => set({ moving: without(labels.moving, m, m.name) })}
              mounts={mounts(m.id)}
              partsRow={partsRow(m.parts, (p) => set({ moving: swap(labels.moving, { ...m, parts: p }) }))}
              onAxle={picked.length ? () => middle(picked) : undefined}
            />
          ))}
          <button type="button" disabled={!picked.length} onClick={addMoving}>
            The selected parts move together
          </button>
        </Section>

        <Section title="4. Intake rollers and launcher wheels">
          {labels.rollers.map((r) => (
            <Roller
              key={r.id}
              r={r}
              onChange={(next) => set({ rollers: swap(labels.rollers, next) })}
              onRemove={() => set({ rollers: without(labels.rollers, r, r.name) })}
              mounts={mounts()}
              partsRow={partsRow(r.parts, (p) => set({ rollers: swap(labels.rollers, { ...r, parts: p }) }))}
              newDrive={drive('')}
            />
          ))}
          <button type="button" disabled={!picked.length} onClick={addRoller}>
            The selected parts spin as one roller
          </button>
        </Section>

        <Section title="5. Where it grabs balls">
          {labels.grabs.map((g) => {
            const change = (x: Partial<GrabLabel>) => set({ grabs: swap(labels.grabs, { ...g, ...x }) });
            const takes = (kind: 'pollen' | 'nectar', yes: boolean) =>
              change({ takes: yes ? [...g.takes, kind] : g.takes.filter((t) => t !== kind) });
            return (
              <Card
                key={g.id}
                title={g.name}
                onRemove={() => set({ grabs: without(labels.grabs, g, g.name) })}
              >
                <Text label="Name" value={g.name} onChange={(name) => change({ name })} />
                <Pick label="Mounted on" value={g.on} options={mounts()} onChange={(on) => change({ on })} />
                <Num
                  label="Reach from its middle (mm)"
                  value={g.radius}
                  scale={1000}
                  onChange={(radius) => change({ radius })}
                  min={1}
                />
                <Check
                  label="Takes POLLEN"
                  value={g.takes.includes('pollen')}
                  onChange={(v) => takes('pollen', v)}
                />
                <Check
                  label="Takes NECTAR"
                  value={g.takes.includes('nectar')}
                  onChange={(v) => takes('nectar', v)}
                />
                <button
                  type="button"
                  disabled={!picked.length}
                  onClick={() => change({ center: middle(picked) })}
                >
                  Move to the middle of the selected parts
                </button>
              </Card>
            );
          })}
          <button
            type="button"
            disabled={!picked.length}
            onClick={() =>
              set({
                grabs: [
                  ...labels.grabs,
                  {
                    id: fresh('grab', labels.grabs),
                    name: 'Claw',
                    on: labels.moving.find((m) => picked.some((p) => m.parts.includes(p)))?.id ?? 'chassis',
                    center: middle(picked),
                    radius: 0.06,
                    takes: ['pollen', 'nectar'],
                  },
                ],
              })
            }
          >
            It grabs in the middle of the selected parts
          </button>
        </Section>

        <Section title="6. Balls it starts with">
          {labels.preload.map((p, i) => (
            <div className="lab-row" key={i}>
              Ball {i + 1}
              {(['x', 'y', 'z'] as const).map((axis, k) => (
                <Num
                  key={axis}
                  label={`CAD ${axis} (mm)`}
                  value={p[k]!}
                  scale={1000}
                  onChange={(v) =>
                    set({
                      preload: labels.preload.map((q, j) =>
                        j === i ? (q.map((old, n) => (n === k ? v : old)) as typeof p) : q,
                      ),
                    })
                  }
                />
              ))}
              <button
                type="button"
                onClick={() => set({ preload: labels.preload.filter((_, j) => j !== i) })}
              >
                Remove
              </button>
            </div>
          ))}
          <button
            type="button"
            disabled={!picked.length || labels.preload.length >= 4}
            onClick={() => set({ preload: [...labels.preload, middle(picked)] })}
          >
            Put a ball in the middle of the selected parts
          </button>
          <p className="hint">Without one, the robot starts empty.</p>
        </Section>

        <Section title="7. Controls">
          <Controls labels={labels} pose={pose} onChange={(controls) => set({ controls })} />
        </Section>

        <Section title="8. Make the zip">
          {problems.length > 0 && (
            <ul className="lab-problems">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
          <button
            type="button"
            className="main-button"
            disabled={problems.length > 0}
            onClick={() => void zip()}
          >
            Make the zip
          </button>
          {status && (
            <p className={status.bad ? 'notice notice-problem' : 'hint'} role="status">
              {status.text}
            </p>
          )}
        </Section>
      </div>
    </main>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="lab-section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function Card(props: { title: string; onRemove: () => void; children: ReactNode }) {
  return (
    <details className="lab-card">
      <summary>{props.title}</summary>
      {props.children}
      <button type="button" onClick={props.onRemove}>
        Remove {props.title}
      </button>
    </details>
  );
}

function Moving(props: {
  m: MovingLabel;
  pose: number;
  onPose: (v: number) => void;
  onChange: (m: MovingLabel) => void;
  onRemove: () => void;
  mounts: readonly (readonly [string, string])[];
  partsRow: ReactNode;
  onAxle?: () => MovingLabel['axle'];
}) {
  const { m } = props;
  const set = (x: Partial<MovingLabel>) => props.onChange({ ...m, ...x });
  const [lo, hi] = limitsOf(m);
  const slide = m.kind === 'slide';
  const servo = servos.some((s) => s.id === m.motor.model);
  const motor = servo ? findServo(m.motor.model) : findMotor(m.motor.model);
  const free = motor.freeSpeed.value * Math.abs(perRad(m));
  return (
    <Card title={m.name} onRemove={props.onRemove}>
      <Text label="Name" value={m.name} onChange={(name) => set({ name })} />
      {props.partsRow}
      <Pick
        label="It"
        value={m.kind}
        options={[
          ['slide', 'slides (lift, extension)'],
          ['turn', 'turns (arm, wrist, claw finger)'],
        ]}
        onChange={(kind) => set({ kind, direction: { along: kind === 'slide' ? 'up' : 'left', tilt: 0 } })}
      />
      <Pick label="Mounted on" value={m.on} options={props.mounts} onChange={(on) => set({ on })} />
      <DirectionFields
        label={slide ? 'It slides' : 'Its axle points'}
        value={m.direction}
        onChange={(direction) => set({ direction })}
      />
      {!slide && (
        <button type="button" disabled={!props.onAxle} onClick={() => set({ axle: props.onAxle!() })}>
          Its axle goes through the middle of the selected parts
        </button>
      )}
      <Num
        label={slide ? 'Lowest, from the CAD position (mm)' : 'Lowest, from the CAD position (°)'}
        value={m.min}
        scale={slide ? 1000 : 1}
        onChange={(min) => set({ min })}
      />
      <Num
        label={slide ? 'Highest, from the CAD position (mm)' : 'Highest, from the CAD position (°)'}
        value={m.max}
        scale={slide ? 1000 : 1}
        onChange={(max) => set({ max })}
      />
      {lo !== hi && (
        <label className="lab-try">
          Try it:{' '}
          {slide ? `${(props.pose * 1000).toFixed(0)} mm` : `${((props.pose * 180) / Math.PI).toFixed(0)}°`}
          <input
            type="range"
            min={lo}
            max={hi}
            step={(hi - lo) / 200}
            value={Math.min(Math.max(props.pose, lo), hi)}
            onChange={(e) => props.onPose(e.target.valueAsNumber)}
          />
        </label>
      )}
      <DriveFields kind="both" drive={m.motor} onChange={(d) => set({ motor: d })} />
      <Num
        label="Motors working together on it"
        value={m.motors}
        step={1}
        min={1}
        onChange={(n) => set({ motors: n })}
      />
      {slide && (
        <>
          <Num
            label="Pulley or spool diameter (mm)"
            value={m.pulley}
            scale={1000}
            min={0}
            onChange={(pulley) => set({ pulley })}
          />
          <Num
            label="Pulley travel ÷ lift travel (1 if the string moves as far as the lift)"
            value={m.stages}
            min={1}
            onChange={(stages) => set({ stages })}
          />
        </>
      )}
      <Num
        label="Weight it lifts, itself included (kg)"
        value={m.mass}
        min={0}
        onChange={(mass) => set({ mass })}
      />
      <p className="hint">
        Without load: {slide ? `${free.toFixed(2)} m/s` : `${((free * 180) / Math.PI).toFixed(0)}° a second`}
        {hi > lo && free > 0 && `, end to end in ${((hi - lo) / free).toFixed(1)} s`}. Check it against the
        team’s video.
      </p>
    </Card>
  );
}

/** What full power does to the side of a roller you would look at. */
const TURNS = {
  left: ['Its top goes forward', 'Its top goes backward'],
  up: ['Its front goes left', 'Its front goes right'],
  front: ['Its top goes right', 'Its top goes left'],
} as const;

function Roller(props: {
  r: RollerLabel;
  onChange: (r: RollerLabel) => void;
  onRemove: () => void;
  mounts: readonly (readonly [string, string])[];
  partsRow: ReactNode;
  newDrive: Drive;
}) {
  const { r } = props;
  const set = (x: Partial<RollerLabel>) => props.onChange({ ...r, ...x });
  const [plain, flipped] = TURNS[r.direction.along];
  return (
    <Card title={r.name} onRemove={props.onRemove}>
      <Text label="Name" value={r.name} onChange={(name) => set({ name })} />
      {props.partsRow}
      <Pick
        label="It is"
        value={r.use}
        options={[
          ['intake', 'an intake (soft wheels or flaps)'],
          ['roller', 'a plain roller or belt drum'],
          ['launcher', 'a launcher wheel'],
        ]}
        onChange={(use) => set({ use })}
      />
      <Pick label="Mounted on" value={r.on} options={props.mounts} onChange={(on) => set({ on })} />
      <DirectionFields
        label="Its axle points"
        value={r.direction}
        onChange={(direction) => set({ direction })}
      />
      <Check
        label="A motor or servo turns it"
        value={r.motor !== undefined}
        onChange={(yes) => set({ motor: yes ? props.newDrive : undefined })}
      />
      {r.motor && (
        <>
          <DriveFields kind="both" drive={r.motor} onChange={(motor) => set({ motor })} />
          <Pick
            label="At full power in their code"
            value={r.flip ? 'flip' : 'plain'}
            options={[
              ['plain', plain],
              ['flip', flipped],
            ]}
            onChange={(v) => set({ flip: v === 'flip' })}
          />
        </>
      )}
    </Card>
  );
}

function Controls(props: { labels: Labels; pose: Record<string, number>; onChange: (c: Control[]) => void }) {
  const { labels, onChange } = props;
  const { controls, moving } = labels;
  const drives = [...moving.map((m) => m.motor), ...labels.rollers.flatMap((r) => r.motor ?? [])];
  const names = [...new Set(drives.map((d) => d.hwName).filter(Boolean))];
  const add = (action: Control['action'], name: string) =>
    onChange([...controls, { id: fresh('control', controls), name, button: 'a', action }]);
  /** Joint positions are stored in m or rad and typed in mm or degrees. */
  const scale = (id: string) => (moving.find((m) => m.id === id)?.kind === 'slide' ? 1000 : 180 / Math.PI);
  const unit = (id: string) => (moving.find((m) => m.id === id)?.kind === 'slide' ? 'mm' : '°');
  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (!controls.length || confirm('Replace every control with new suggestions?'))
            onChange(suggestControls(labels));
        }}
      >
        Suggest controls
      </button>
      {controls.map((c) => {
        const change = (x: Partial<Control>) => onChange(swapControl(controls, { ...c, ...x }));
        const { action } = c;
        return (
          <Card
            key={c.id}
            title={`${BUTTON_NAME[c.button]}: ${c.name}`}
            onRemove={() => onChange(controls.filter((x) => x !== c))}
          >
            <Text label="Name the driver sees" value={c.name} onChange={(name) => change({ name })} />
            <Pick
              label="Button"
              value={c.button}
              options={PAD_BUTTONS.map((b) => [b, BUTTON_NAME[b]] as const)}
              onChange={(button) => change({ button })}
            />
            {action.type === 'power' && (
              <>
                {names.map((n) => (
                  <Num
                    key={n}
                    label={`Power of ${n} (−1 to 1, 0 leaves it alone)`}
                    value={action.powers[n] ?? 0}
                    onChange={(v) => {
                      const rest = omit(action.powers, n);
                      const p = Math.min(Math.max(v, -1), 1);
                      change({ action: { ...action, powers: p ? { ...rest, [n]: p } : rest } });
                    }}
                  />
                ))}
                <Check
                  label="Stays on until it is pressed again"
                  value={action.toggle}
                  onChange={(toggle) => change({ action: { ...action, toggle } })}
                />
              </>
            )}
            {action.type === 'goto' && (
              <>
                {Object.entries(action.joints).map(([id, v]) => (
                  <Num
                    key={id}
                    label={`${moving.find((m) => m.id === id)?.name ?? id} (${unit(id)})`}
                    value={v}
                    scale={scale(id)}
                    onChange={(x) => change({ action: { ...action, joints: { ...action.joints, [id]: x } } })}
                  />
                ))}
                <button
                  type="button"
                  onClick={() => change({ action: { ...action, joints: posed(labels, props.pose) } })}
                >
                  Use where the sliders are now
                </button>
              </>
            )}
            {action.type === 'grab' && (
              <>
                <Pick
                  label="Grabs with"
                  value={action.grabId}
                  options={labels.grabs.map((g) => [g.id, g.name] as const)}
                  onChange={(grabId) => change({ action: { ...action, grabId } })}
                />
                {moving.map((m) => {
                  const f = action.fingers[m.id];
                  const rest = omit(action.fingers, m.id);
                  const fingers = (v?: [number, number]) =>
                    change({ action: { ...action, fingers: v ? { ...rest, [m.id]: v } : rest } });
                  return (
                    <div key={m.id}>
                      <Check
                        label={`${m.name} opens and closes with it`}
                        value={f !== undefined}
                        onChange={(yes) => fingers(yes ? limitsOf(m) : undefined)}
                      />
                      {f && (
                        <>
                          <Num
                            label={`Open (${unit(m.id)})`}
                            value={f[0]}
                            scale={scale(m.id)}
                            onChange={(v) => fingers([v, f[1]])}
                          />
                          <Num
                            label={`Closed (${unit(m.id)})`}
                            value={f[1]}
                            scale={scale(m.id)}
                            onChange={(v) => fingers([f[0], v])}
                          />
                        </>
                      )}
                    </div>
                  );
                })}
              </>
            )}
          </Card>
        );
      })}
      <div className="lab-row">
        <button
          type="button"
          disabled={!names.length}
          onClick={() => add({ type: 'power', powers: {}, toggle: false }, 'Run a motor')}
        >
          Add: run motors
        </button>
        <button
          type="button"
          disabled={!moving.length}
          onClick={() => add({ type: 'goto', joints: posed(labels, props.pose) }, 'Go to a position')}
        >
          Add: go where the sliders are
        </button>
        <button
          type="button"
          disabled={!labels.grabs.length}
          onClick={() => add({ type: 'grab', grabId: labels.grabs[0]!.id, fingers: {} }, 'Grab or drop')}
        >
          Add: grab
        </button>
      </div>
    </>
  );
}

const omit = <T,>(from: Record<string, T>, key: string) =>
  Object.fromEntries(Object.entries(from).filter(([k]) => k !== key));
const swapControl = (list: Control[], c: Control) => list.map((x) => (x.id === c.id ? c : x));
const posed = (labels: Labels, pose: Record<string, number>) =>
  Object.fromEntries(labels.moving.map((m) => [m.id, pose[m.id] ?? 0]));
