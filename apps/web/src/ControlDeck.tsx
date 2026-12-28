import { useEffect, useState, type ComponentProps, type ReactNode, type RefObject } from 'react';
import { LabelledControls } from './LabelledControls';
import { NEUTRAL, type FtcGamepad } from './input/gamepad';
import { minVelocity } from './sim/gobildaTeleop';
import type { CarouselState } from '@bossingyourbot/physics';
import type { CameraMode } from './RobotView';

const CAMERAS: CameraMode[] = ['chase', 'top', 'driver', 'orbit'];
/** Full scale of the launcher gauge: about the motor's unloaded top speed, ticks/s. */
const GAUGE_MAX = 2800;
const gauge = (v: number) => Math.min(Math.max(v / GAUGE_MAX, 0), 1);

/** gamepad1 as state, so the deck can light up. Only the component that uses this re-renders, not the 3D view. */
function useLivePad(ref: RefObject<FtcGamepad>): FtcGamepad {
  const [pad, setPad] = useState(NEUTRAL);
  useEffect(() => {
    let id = 0;
    const tick = () => {
      const next = ref.current;
      setPad((old) =>
        (Object.keys(next) as (keyof FtcGamepad)[]).some((k) => next[k] !== old[k]) ? next : old,
      );
      id = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(id);
  }, [ref]);
  return pad;
}

function Key({ on, wide, children }: { on?: boolean; wide?: boolean; children: ReactNode }) {
  return <kbd className={`key${on ? ' key-on' : ''}${wide ? ' key-wide' : ''}`}>{children}</kbd>;
}

function Stick({ x, y, label }: { x: number; y: number; label: string }) {
  return (
    <div className="stick">
      <div className="stick-well">
        <div
          className={`stick-cap${x || y ? ' stick-on' : ''}`}
          style={{ transform: `translate(${x * 14}px, ${y * 14}px)` }}
        />
      </div>
      {label}
    </div>
  );
}

/** What the driver is pressing right now: the keyboard, or the sticks once a gamepad is plugged in. */
function DriverInput({
  padRef,
  gamepad,
  mechanisms,
  labelled,
  carousel,
}: {
  padRef: RefObject<FtcGamepad>;
  gamepad: boolean;
  mechanisms: boolean;
  labelled?: ComponentProps<typeof LabelledControls>;
  carousel?: CarouselState;
}) {
  const p = useLivePad(padRef);
  return (
    <>
      <section className="drive" aria-label="Driving controls">
        {gamepad ? (
          <div className="sticks">
            <Stick x={p.left_stick_x} y={p.left_stick_y} label="Drive" />
            <Stick x={p.right_stick_x} y={p.right_stick_y} label="Turn" />
          </div>
        ) : (
          <>
            <div className="cluster">
              <Key on={p.right_stick_x < 0}>Q</Key>
              <Key on={p.left_stick_y < 0}>W</Key>
              <Key on={p.right_stick_x > 0}>E</Key>
              <Key on={p.left_stick_x < 0}>A</Key>
              <Key on={p.left_stick_y > 0}>S</Key>
              <Key on={p.left_stick_x > 0}>D</Key>
            </div>
            <p className="hint">
              WASD to drive
              <br />Q and E to turn
              <br />
              Shift to go slow
            </p>
          </>
        )}
      </section>
      {labelled && <LabelledControls {...labelled} />}
      {!labelled && !mechanisms && (
        <p className="hint drive-only">
          You can only drive this robot. Its intake and launcher do not work yet.
        </p>
      )}
      <section
        className="actions"
        aria-label="Mechanism controls"
        hidden={labelled !== undefined || !mechanisms}
      >
        <div className={p.right_trigger ? 'action live' : 'action'}>
          <Key on={p.right_trigger > 0}>{gamepad ? 'RT' : 'J'}</Key> Intake
        </div>
        <div className={p.left_trigger ? 'action live' : 'action'}>
          <Key on={p.left_trigger > 0}>{gamepad ? 'LT' : 'K'}</Key> Outtake
        </div>
        <div className={p.right_bumper ? 'action live' : 'action'}>
          <Key on={p.right_bumper} wide={!gamepad}>
            {gamepad ? 'RB' : 'Space'}
          </Key>
          Hold to shoot
        </div>
        {carousel?.places && (
          <div className={p.left_bumper ? 'action live' : 'action'}>
            <Key on={p.left_bumper}>{gamepad ? 'LB' : 'L'}</Key> Hold to place in a FLOWER
          </div>
        )}
      </section>
    </>
  );
}

function Launcher({
  velocity,
  target,
  onStep,
  carousel,
}: {
  velocity: number;
  target: number;
  /** Absent when the robot picks its own launcher speed. */
  onStep?: (direction: 1 | -1) => void;
  carousel?: CarouselState;
}) {
  const v = Math.max(0, Math.round(velocity));
  const feeding = target > 0 && v > minVelocity(target);
  const load =
    carousel && `Holding ${carousel.held} of 4${carousel.nectar ? `, ${carousel.nectar} NECTAR` : ''}`;
  const state = carousel
    ? carousel.status || 'Ready'
    : feeding
      ? 'At speed, feeding'
      : v > 50
        ? 'Spinning'
        : target < 1700
          ? 'Set about 1750 to reach the HIVE'
          : 'Ready';
  return (
    <section className={feeding ? 'panel launcher live' : 'panel launcher'} aria-label="Launcher">
      <h2>
        Launcher <span>{load}</span>
      </h2>
      <p className="launcher-state" role="status">
        {state}
      </p>
      <div className="launcher-row">
        <span>
          <output className="speed" aria-live="off">
            {v}
          </output>{' '}
          <span className="hint">ticks/s</span>
        </span>
        {onStep && (
          <div className="target">
            <button
              type="button"
              onClick={() => onStep(-1)}
              aria-label="Lower launcher target"
              title="Lower target ( [ )"
            >
              −
            </button>
            <span>
              <b>{target}</b> target
            </span>
            <button
              type="button"
              onClick={() => onStep(1)}
              aria-label="Raise launcher target"
              title="Raise target ( ] )"
            >
              +
            </button>
          </div>
        )}
      </div>
      <div className="gauge" aria-hidden>
        <div className="gauge-fill" style={{ transform: `scaleX(${gauge(v)})` }} />
        <div className="gauge-target" hidden={!target} style={{ left: `${gauge(target) * 100}%` }} />
      </div>
    </section>
  );
}

export function ControlDeck(props: {
  padRef: RefObject<FtcGamepad>;
  gamepad: boolean;
  /** False for a robot whose intake and launcher are not simulated. */
  mechanisms: boolean;
  /** An imported robot brings its own controls. */
  labelled?: ComponentProps<typeof LabelledControls>;
  launcher?: { velocity: number; target: number; onStep?: (direction: 1 | -1) => void };
  carousel?: CarouselState;
  camera: CameraMode;
  onCamera: (mode: CameraMode) => void;
  fieldCentric: boolean;
  onFieldCentric: (on: boolean) => void;
  overlays: boolean;
  onOverlays: () => void;
  onHide: () => void;
  /** The team code panel, in the place of the app's own controls. */
  team?: ReactNode;
}) {
  return (
    <div className="hud">
      {props.team ?? (
        <div className="panel hud-drive">
          <DriverInput
            padRef={props.padRef}
            gamepad={props.gamepad}
            mechanisms={props.mechanisms}
            labelled={props.labelled}
            carousel={props.carousel}
          />
        </div>
      )}
      <section className="panel hud-view" aria-label="View and driving mode">
        <h2>Camera</h2>
        <div className="choice cameras" role="group" aria-label="Camera">
          {CAMERAS.map((mode, i) => (
            <button
              key={mode}
              type="button"
              aria-pressed={props.camera === mode}
              onClick={() => props.onCamera(mode)}
            >
              {mode[0]!.toUpperCase() + mode.slice(1)} <Key>{i + 1}</Key>
            </button>
          ))}
        </div>
        <h2>
          Forward is <Key>G</Key>
        </h2>
        <div className="choice" role="group" aria-label="Forward is">
          <button
            type="button"
            aria-pressed={!props.fieldCentric}
            onClick={() => props.onFieldCentric(false)}
            title="Robot-centric: forward is the way the robot faces"
          >
            Robot
          </button>
          <button
            type="button"
            aria-pressed={props.fieldCentric}
            onClick={() => props.onFieldCentric(true)}
            title="Field-centric: forward is always the same way on the field"
          >
            Field
          </button>
        </div>
        <div className="commands">
          <button type="button" aria-pressed={props.overlays} onClick={props.onOverlays}>
            Forces <Key>O</Key>
          </button>
          <button type="button" onClick={props.onHide}>
            Hide <Key>H</Key>
          </button>
        </div>
      </section>
      {props.launcher && !props.team && <Launcher {...props.launcher} carousel={props.carousel} />}
    </div>
  );
}
