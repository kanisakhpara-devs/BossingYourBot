import { useEffect, useRef, useState } from 'react';
import { migrateRobot, type Robot } from '@simbot/protocol';
import {
  robotMass,
  type MassSummary,
  type PieceDef,
  type RobotShell,
  type StaticMesh,
} from '@simbot/physics';
import { FieldScene } from './FieldScene';
import { CameraRig, RobotView, type CameraMode, type Pose2 } from './RobotView';
import { PiecesView } from './PiecesView';
import { HivesView } from './HivesView';
import { defaultTheme } from './theme/themes';
import { useBackend } from './useBackend';
import { START, useSim } from './sim/useSim';
import { useDriverInput } from './input/useDriverInput';
import { LAUNCHER_TARGET_VELOCITY, minVelocity } from './sim/gobildaTeleop';

const SAMPLE = 'samples/gobilda-mecanum-starterbot/';
const FIELD_DIR = 'fields/biobuzz/';
/**
 * G304: a robot starts touching exactly 4 pre-load POLLEN. Where the Starter Bot's hopper holds them (body frame),
 * from where four balls settle in the sim; R puts them back.
 */
const PRELOAD: [number, number, number][] = [
  [0.083, -0.056, 0.071],
  [-0.008, -0.011, 0.074],
  [0.029, 0.049, 0.081],
  [0.089, 0.013, 0.078],
];
const preloads = (): PieceDef[] =>
  PRELOAD.map(([x, y, z]) => ({
    kind: 'pollen',
    color: 'yellow',
    r: 0.0355,
    p: [
      START.x + x * Math.cos(START.heading) - y * Math.sin(START.heading),
      START.y + x * Math.sin(START.heading) + y * Math.cos(START.heading),
      z,
    ],
  }));
const CAMERAS: Record<string, CameraMode> = {
  Digit1: 'chase',
  Digit2: 'top',
  Digit3: 'driver',
  Digit4: 'orbit',
};

export function App() {
  const backend = useBackend();
  const theme = defaultTheme;
  const [robot, setRobot] = useState<{ robot: Robot; mass: MassSummary; glb?: string; shell?: RobotShell }>();
  const [field, setField] = useState<{ meshes: StaticMesh[]; pieces: PieceDef[]; glb?: string }>();
  const [loadError, setLoadError] = useState<string>();
  const [camera, setCamera] = useState<CameraMode>('chase');
  const [overlays, setOverlays] = useState(false);
  const [fieldCentric, setFieldCentric] = useState(false);
  const [help, setHelp] = useState(true);
  const [launcherTarget, setLauncherTarget] = useState(LAUNCHER_TARGET_VELOCITY);
  const target = useRef(LAUNCHER_TARGET_VELOCITY);
  const pose = useRef<Pose2>({ ...START });
  const sim = useSim(robot?.robot, robot?.mass, field, robot?.shell);
  // Dev only: lets automated checks read the physics state without relying on screenshots.
  const snapsRef = sim.snaps;
  useEffect(() => {
    if (import.meta.env.DEV) (globalThis as { __simbot?: unknown }).__simbot = snapsRef;
  }, [snapsRef]);
  const fc = useRef(fieldCentric);
  useEffect(() => {
    fc.current = fieldCentric;
  }, [fieldCentric]);
  const input = useDriverInput((cmd, pad) => sim.send({ type: 'drive', cmd, pad, fieldCentric: fc.current }));

  useEffect(() => {
    (async () => {
      const res = await fetch(`${SAMPLE}robot.json`);
      if (!res.ok) throw new Error(`robot.json: HTTP ${res.status}`);
      const r = migrateRobot(await res.json());
      const glb = await fetch(`${SAMPLE}robot.glb`, { method: 'HEAD' });
      // optional: without a shell, game pieces meet the robot's collision box instead
      const sh = await fetch(`${SAMPLE}shell.json`);
      const shell = isJson(sh) ? ((await sh.json()) as RobotShell) : undefined;
      setRobot({ robot: r, mass: robotMass(r), glb: isGlb(glb) ? `${SAMPLE}robot.glb` : undefined, shell });
    })().catch((e: unknown) => setLoadError(e instanceof Error ? e.message : String(e)));
    // The CAD field is optional: without it SimBot draws a plain field and keeps only the perimeter walls.
    (async () => {
      const col = await fetch(`${FIELD_DIR}collision.json`);
      const meshes = isJson(col) ? ((await col.json()) as { meshes: StaticMesh[] }).meshes : [];
      const pc = await fetch(`${FIELD_DIR}pieces.json`);
      const pieces = isJson(pc) ? ((await pc.json()) as { pieces: PieceDef[] }).pieces : [];
      const glb = await fetch(`${FIELD_DIR}field.glb`, { method: 'HEAD' });
      setField({
        meshes,
        pieces: [...pieces, ...preloads()],
        glb: isGlb(glb) ? `${FIELD_DIR}field.glb` : undefined,
      });
    })().catch(() => setField({ meshes: [], pieces: preloads() }));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || (e.target instanceof HTMLElement && e.target.closest('input,textarea,select'))) return;
      const cam = CAMERAS[e.code];
      if (cam) setCamera(cam);
      else if (e.code === 'KeyO') setOverlays((v) => !v);
      else if (e.code === 'KeyG') setFieldCentric((v) => !v);
      else if (e.code === 'KeyH') setHelp((v) => !v);
      else if (e.code === 'KeyR') sim.send({ type: 'reset', start: START });
      else if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
        // goBILDA's 6000 RPM launcher motor tops out near 2800 ticks/s unloaded
        const t = Math.min(Math.max(target.current + (e.code === 'BracketRight' ? 50 : -50), 500), 2600);
        target.current = t;
        setLauncherTarget(t);
        sim.send({ type: 'launcherTarget', ticksPerSecond: t });
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [sim]);

  const label =
    backend.state === 'connected'
      ? `Backend connected · v${backend.version}${backend.rttMs !== undefined ? ` · ${backend.rttMs.toFixed(1)} ms` : ''}`
      : backend.state === 'offline'
        ? 'Backend offline, retrying…'
        : 'Connecting to backend…';

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo" aria-hidden>
            ◆
          </span>
          <span className="title">SimBot</span>
          <span className="by">by BossBotix · FTC #33829</span>
        </div>
        <div className={`status status-${backend.state}`} role="status">
          <span className="dot" aria-hidden />
          {label}
        </div>
      </header>
      <main className="viewport">
        <FieldScene theme={theme} fieldUrl={field?.glb}>
          {robot && (
            <RobotView
              robot={robot.robot}
              mass={robot.mass}
              glbUrl={robot.glb}
              snapsRef={sim.snaps}
              poseRef={pose}
              overlays={overlays}
            />
          )}
          {field && <PiecesView pieces={field.pieces} snapsRef={sim.snaps} />}
          {field?.glb && <HivesView dir={FIELD_DIR} meshes={field.meshes} snapsRef={sim.snaps} />}
          {/* Camera work is in Three's world frame, so being inside <ZUp> does not affect it. */}
          <CameraRig mode={camera} poseRef={pose} />
        </FieldScene>
        <div className="hud" aria-live="polite">
          <div>{robot ? robot.robot.name : (loadError ?? 'Loading robot…')}</div>
          {robot && (
            <div className="muted">
              {robot.mass.mass.toFixed(1)} kg (estimated) · physics {sim.status.stepsPerSecond.toFixed(0)} Hz
              · {fieldCentric ? 'field-centric' : 'robot-centric'} · camera {camera}
            </div>
          )}
          {robot?.robot.actuators.some((x) => x.hwName === 'launcher') && (
            <div className="muted">
              Launcher {(sim.status.motorVelocity.launcher ?? 0).toFixed(0)} / {launcherTarget} ticks/s
              {(sim.status.motorVelocity.launcher ?? 0) > minVelocity(launcherTarget) ? ' · at speed, feeding' : ''}
            </div>
          )}
          <div className="muted">
            {input.padName ? `Gamepad: ${input.padName}` : 'No gamepad: using keyboard'}
          </div>
          {sim.status.error && <div className="error">Physics error: {sim.status.error}</div>}
        </div>
        {help && (
          <aside className="help" aria-label="Controls">
            <h2>Controls</h2>
            <dl>
              <dt>Left stick / W A S D</dt>
              <dd>Drive and strafe</dd>
              <dt>Right stick / Q E</dt>
              <dd>Turn</dd>
              <dt>Shift</dt>
              <dd>Slow (keyboard)</dd>
              <dt>Right trigger / J</dt>
              <dd>Intake</dd>
              <dt>Left trigger / K</dt>
              <dd>Outtake (reverse intake)</dd>
              <dt>Right bumper / Space (hold)</dt>
              <dd>Spin up the launcher; the windmill feeds once it is within 50 ticks/s of the target</dd>
              <dt>[ ]</dt>
              <dd>Launcher target −/+ 50 ticks/s (goBILDA ships 1250; ~1750 lobs into the blue up CELL from ~1.5 m off its +y side)</dd>
              <dt>G</dt>
              <dd>Robot- / field-centric</dd>
              <dt>1 2 3 4</dt>
              <dd>Chase, top, driver, orbit camera</dd>
              <dt>O</dt>
              <dd>Debug overlays (collider, centre of mass, wheel forces)</dd>
              <dt>R</dt>
              <dd>Reset robot and game pieces</dd>
              <dt>H</dt>
              <dd>Hide this</dd>
            </dl>
          </aside>
        )}
      </main>
    </div>
  );
}

// Dev and the backend answer unknown paths with index.html (200), so "ok" alone does not mean the file exists.
const isGlb = (r: Response) => r.ok && !(r.headers.get('content-type') ?? '').includes('text/html');
const isJson = (r: Response) => r.ok && (r.headers.get('content-type') ?? '').includes('json');
