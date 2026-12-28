import { useEffect, useMemo, useRef, useState } from 'react';
import { migrateRobot, type Robot } from '@bossingyourbot/protocol';
import {
  robotMass,
  snapToWall,
  overlapProblems,
  startProblems,
  turnAtWall,
  type HardwareMatch,
  type MassSummary,
  type PieceDef,
  type Pose,
  type RobotShell,
  type StaticMesh,
} from '@bossingyourbot/physics';
import { FieldScene } from './FieldScene';
import { CameraRig, RobotView, type CameraMode, type Pose2 } from './RobotView';
import { PiecesView } from './PiecesView';
import { HivesView } from './HivesView';
import { Home } from './Home';
import { RobotPicker } from './RobotPicker';
import { UpdateDialog, useUpdate } from './update';
import { ControlDeck } from './ControlDeck';
import { Scoreboard } from './Scoreboard';
import { PlacementView } from './PlacementView';
import { NEUTRAL } from './input/gamepad';
import { useMatchSounds } from './useMatchSounds';
import { applyTheme } from './theme/themes';
import { loadSettings, saveSettings, type Settings } from './settings';
import { CityDialog } from './CityDialog';
import { SettingsMenu } from './SettingsMenu';
import { TeamCodePanel } from './TeamCodePanel';
import { loadChoice, loadNames, matchStep, saveChoice, saveNames, teamCode, useTeamCode } from './teamCode';
import { useSlowComputer } from './useSlowComputer';
import { useBackend } from './useBackend';
import { importedRobots } from './importedRobots';
import { bindingsFor, controlPresses, loadBindings, saveBindings, type Bindings } from './input/bindings';
import { glbUrl, robots as builtIn, type SampleRobot } from './robots';
import { START, startFor, useSim } from './sim/useSim';
import { useDriverInput } from './input/useDriverInput';
import { LAUNCHER_TARGET_VELOCITY } from './sim/gobildaTeleop';

const FIELD_DIR = 'fields/biobuzz/';
const CAMERAS: Record<string, CameraMode> = {
  Digit1: 'chase',
  Digit2: 'top',
  Digit3: 'driver',
  Digit4: 'orbit',
};

export function App() {
  const backend = useBackend();
  const [settings, setSettings] = useState(loadSettings);
  useEffect(() => {
    applyTheme(settings.theme);
    saveSettings(settings);
  }, [settings]);
  const [robot, setRobot] = useState<{ robot: Robot; mass: MassSummary; glb?: string; shell?: RobotShell }>();
  const [cadField, setField] = useState<{ meshes: StaticMesh[]; pieces: PieceDef[]; glb?: string }>();
  /** Undefined until the storage has been read. */
  const [imported, setImported] = useState<SampleRobot[]>();
  useEffect(() => {
    importedRobots().then(setImported, () => setImported([])); // blocked storage: just the built-in ones
  }, []);
  const robots = useMemo(() => [...builtIn, ...(imported ?? [])], [imported]);
  const sample = robots.find((r) => r.id === settings.robot) ?? builtIn[0];
  /** The robot driven last may be an imported one that is still being read. */
  const waiting = !imported && settings.robot !== undefined && sample.id !== settings.robot;
  const field = useMemo(
    () =>
      cadField && {
        ...cadField,
        pieces: [
          ...cadField.pieces,
          ...sample.preload.map((p): PieceDef => ({
            kind: 'pollen',
            color: 'yellow',
            r: 0.0355,
            p,
            onRobot: true,
          })),
        ],
      },
    [cadField, sample],
  );
  const [loadError, setLoadError] = useState<string>();
  const [camera, setCamera] = useState<CameraMode>(settings.camera);
  const [overlays, setOverlays] = useState(false);
  const [fieldCentric, setFieldCentric] = useState(false);
  const [deck, setDeck] = useState(true);
  /** The team's own code drives. */
  const [team, setTeam] = useState(false);
  const code = useTeamCode();
  const [choice, setChoice] = useState(loadChoice);
  const [names, setNames] = useState<{ of: string; map: HardwareMatch }>();
  /** A match waits for its auto to be ready. */
  const [arming, setArming] = useState(false);
  const triedTeleop = useRef(false);
  const [home, setHome] = useState(true);
  /** The robot picker is open, on the way from the home page to one of these. */
  const [picking, setPicking] = useState<'drive' | 'match'>();
  const matchWaits = useRef(false);
  const update = useUpdate();
  const [opened, setOpened] = useState(false);
  const [waitedForUpdate, setWaited] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setWaited(true), 6000); // offline, the check goes on for much longer
    return () => clearTimeout(id);
  }, []);
  const [launcherTarget, setLauncherTarget] = useState(LAUNCHER_TARGET_VELOCITY);
  const target = useRef(LAUNCHER_TARGET_VELOCITY);
  const pose = useRef<Pose2>({ ...START });
  const sim = useSim(robot?.robot, robot?.mass, field, robot?.shell);
  // Dev only: lets automated checks read the physics state without relying on screenshots.
  const snapsRef = sim.snaps;
  useEffect(() => {
    if (import.meta.env.DEV) (globalThis as { __bossingyourbot?: unknown }).__bossingyourbot = snapsRef;
  }, [snapsRef]);
  const fc = useRef(fieldCentric);
  useEffect(() => {
    fc.current = fieldCentric;
  }, [fieldCentric]);
  /** Where the robot starts, and the camera to go back to while the driver is choosing that spot. */
  const [start, setStart] = useState<Pose>(START);
  const [placing, setPlacing] = useState<CameraMode>();
  const [savedBindings, setSavedBindings] = useState<{ of: string; map: Partial<Bindings> }>();
  const bindings = useMemo(
    () =>
      bindingsFor(
        robot?.robot.controls ?? [],
        savedBindings?.of === sample.id ? savedBindings.map : loadBindings(sample.id),
      ),
    [robot, savedBindings, sample.id],
  );
  const bind = (map: Partial<Bindings> | undefined) => {
    saveBindings(sample.id, map);
    setSavedBindings({ of: sample.id, map: map ?? {} });
  };
  const [presses] = useState(controlPresses);
  const input = useDriverInput((cmd, pad, raw) =>
    sim.send(
      placing || home
        ? {
            type: 'drive',
            cmd: { forward: 0, left: 0, turn: 0 },
            pad: NEUTRAL,
            pressed: [],
            fieldCentric: false,
          }
        : {
            type: 'drive',
            cmd,
            pad,
            pressed: presses(bindings, raw.pad, raw.keys),
            fieldCentric: fc.current,
          },
    ),
  );

  useEffect(() => {
    if (waiting) return;
    let current = true; // false once the driver has picked another robot
    const show = (r: Robot, glb: string | undefined, shell: RobotShell | undefined) => {
      setRobot({ robot: r, mass: robotMass(r), glb, shell });
      setStart(startFor(r));
      // a swerve goes any way it likes, so "away from me" is easier than "the robot's front"; G still switches
      setFieldCentric(r.mechanisms.some((m) => m.type === 'drivetrain' && m.kind === 'swerve'));
    };
    if (sample.imported) return show(sample.imported.robot, sample.imported.glb, sample.imported.shell);
    (async () => {
      const res = await fetch(`${sample.dir}robot.json`);
      if (!res.ok) throw new Error(`robot.json: HTTP ${res.status}`);
      const r = migrateRobot(await res.json());
      const glb = await fetch(`${sample.dir}robot.glb`, { method: 'HEAD' });
      // optional: without a shell, game pieces meet the robot's collision box instead
      const sh = await fetch(`${sample.dir}shell.json`);
      const shell = isJson(sh) ? ((await sh.json()) as RobotShell) : undefined;
      if (!current) return;
      show(r, isGlb(glb) ? glbUrl(sample) : undefined, shell);
    })().catch((e: unknown) => {
      if (current) setLoadError(e instanceof Error ? e.message : String(e));
    });
    return () => {
      current = false;
    };
  }, [sample, waiting]);
  useEffect(() => {
    // The CAD field is optional: without it BossingYourBot draws a plain field and keeps only the perimeter walls.
    (async () => {
      const col = await fetch(`${FIELD_DIR}collision.json`);
      const meshes = isJson(col) ? ((await col.json()) as { meshes: StaticMesh[] }).meshes : [];
      const pc = await fetch(`${FIELD_DIR}pieces.json`);
      const pieces = isJson(pc) ? ((await pc.json()) as { pieces: PieceDef[] }).pieces : [];
      const glb = await fetch(`${FIELD_DIR}field.glb`, { method: 'HEAD' });
      setField({ meshes, pieces, glb: isGlb(glb) ? `${FIELD_DIR}field.glb` : undefined });
    })().catch(() => setField({ meshes: [], pieces: [] }));
  }, []);

  const loaded = sim.status.ready || loadError !== undefined || sim.status.error !== undefined;
  if (!opened && loaded && (update?.state !== 'checking' || waitedForUpdate)) setOpened(true);

  const slow = useSlowComputer(sim.status.ready && !settings.graphics && !home);
  const graphics = settings.graphics ?? (slow ? 'low' : 'normal');

  const match = sim.status.match;
  const matchRunning = match !== undefined && match.period !== 'final';
  useMatchSounds(match, settings.sound);
  const problems = robot ? startProblems(robot.robot.collider, start, 'red', field?.pieces) : [];
  // practice can start anywhere the robot fits
  const stuck = robot ? overlapProblems(robot.robot.collider, start, field?.pieces).length > 0 : false;
  const reset = () => sim.send({ type: 'reset', start });
  /** Every robot gets a fresh field and goBILDA's launcher target. */
  const chooseRobot = (id: string) => {
    if (placing) setCamera(placing);
    setPlacing(undefined);
    setRobot(undefined);
    setLoadError(undefined);
    target.current = LAUNCHER_TARGET_VELOCITY;
    setLauncherTarget(LAUNCHER_TARGET_VELOCITY);
    setSettings((s) => ({ ...s, robot: id }));
  };
  const place = (p: Pose) => {
    setStart(p);
    sim.send({ type: 'reset', start: p });
  };
  const moveTo = (x: number, y: number) =>
    robot && place(snapToWall(robot.robot.collider, { ...start, x, y }));
  const beginPlacing = () => {
    setPlacing(camera);
    setCamera('top');
    reset();
    sim.send({ type: 'pause', paused: true }); // so nothing is flung while the robot is dragged over it
  };
  const endPlacing = () => {
    if (placing) setCamera(placing);
    setPlacing(undefined);
    sim.send({ type: 'pause', paused: false });
  };
  const canRun = team && code.project === 'ready';
  const ownAuto = canRun && code.opModes.some((o) => o.id === choice.auto) ? choice.auto : undefined;
  const startMatch = () => {
    if (problems.length || arming) return;
    endPlacing();
    triedTeleop.current = false;
    if (ownAuto && code.running === 'no') {
      reset(); // before its Init: that is when it reads where the robot stands
      teamCode.init(ownAuto, (ready) => {
        setArming(false);
        if (!ready) return; // the panel says why
        sim.send({ type: 'startMatch', start });
        teamCode.start();
      });
      return setArming(true);
    }
    if (canRun) teamCode.stop();
    sim.send({ type: 'startMatch', start });
  };
  const leaveMatch = () => {
    setArming(false);
    if (team) teamCode.stop();
    reset();
  };
  /** The field, and a match, wait while the driver is on the home page. */
  const goHome = () => {
    if (placing) endPlacing();
    if (team) teamCode.stop(); // a program cannot be paused
    triedTeleop.current = false;
    sim.send({ type: 'pause', paused: true });
    setHome(true);
  };
  const leaveHome = () => {
    sim.send({ type: 'pause', paused: false });
    setHome(false);
  };
  const pickRobot = (id: string) => {
    if (id !== sample.id) chooseRobot(id);
    matchWaits.current = picking === 'match';
    setPicking(undefined);
    leaveHome();
  };
  // a match from the home page starts once its robot has loaded; if it may not start, the scoreboard says why
  useEffect(() => {
    if (!matchWaits.current || !robot || !sim.status.ready) return;
    matchWaits.current = false;
    startMatch();
  });
  const codeNames = useMemo(
    () => (names?.of === sample.id ? names.map : loadNames(sample.id)),
    [names, sample.id],
  );
  const { ready } = sim.status;
  const { send: toSim } = sim;
  const toSimRef = useRef(toSim);
  useEffect(() => {
    toSimRef.current = toSim;
  });
  useEffect(() => {
    if (!ready) return;
    toSimRef.current({ type: 'teamNames', chosen: codeNames });
    toSimRef.current({ type: 'team', on: team });
  }, [ready, team, codeNames]);
  // a match goes on from the auto to the TeleOp by itself
  const period = match?.period;
  useEffect(() => {
    if (arming || !canRun || !period || home) return;
    const step = matchStep(period, code, choice, triedTeleop.current);
    if (step === 'stop') teamCode.stop();
    else if (step === 'start') teamCode.start();
    else if (step === 'init-teleop' && choice.teleop) {
      triedTeleop.current = true;
      teamCode.init(choice.teleop);
    }
  }, [arming, canRun, code, period, choice, home]);
  const toggleTeam = () => {
    if (team) teamCode.stop();
    else if (choice.path && code.project === 'closed') teamCode.open(choice.path);
    setTeam(!team);
    setDeck(true);
  };
  const stepTarget = (direction: 1 | -1) => {
    // goBILDA's 6000 RPM launcher motor tops out near 2800 ticks/s unloaded
    const t = Math.min(Math.max(target.current + direction * 50, 500), 2600);
    target.current = t;
    setLauncherTarget(t);
    sim.send({ type: 'launcherTarget', ticksPerSecond: t });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (home || e.repeat || (e.target instanceof HTMLElement && e.target.closest('input,textarea,select')))
        return;
      const turn = { KeyQ: 1, KeyE: -1 }[e.code];
      const nudge = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.code];
      if (placing && turn && robot)
        return place(turnAtWall(robot.robot.collider, start, (turn * Math.PI) / 4));
      if (placing && nudge) return moveTo(start.x + nudge[0]! * 0.1, start.y + nudge[1]! * 0.1);
      const cam = CAMERAS[e.code];
      if (cam) setCamera(cam);
      else if (e.code === 'KeyO') setOverlays((v) => !v);
      else if (e.code === 'KeyG') setFieldCentric((v) => !v);
      else if (e.code === 'KeyH') setDeck((v) => !v);
      else if (e.code === 'KeyR') reset();
      else if (e.code === 'KeyM') (match && match.period !== 'final' ? leaveMatch : startMatch)();
      else if (e.code === 'BracketLeft') stepTarget(-1);
      else if (e.code === 'BracketRight') stepTarget(1);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  const changeSettings = (s: Settings) => {
    if (s.camera !== settings.camera) (placing ? setPlacing : setCamera)(s.camera);
    setSettings(s);
  };
  const settingsMenu = <SettingsMenu settings={settings} graphics={graphics} onChange={changeSettings} />;
  return (
    <div className="app">
      <CityDialog />
      {!home && (
        <header className="bar">
          <div className="bar-left">
            <button type="button" onClick={goHome}>
              Home
            </button>
            <label>
              Robot
              <select
                value={sample.id}
                onChange={(e) => {
                  e.target.blur(); // or the driving keys would pick robots
                  chooseRobot(e.target.value);
                }}
              >
                {robots.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {sim.status.ready && (
            <Scoreboard
              match={match}
              problems={problems}
              placing={placing !== undefined}
              stuck={stuck}
              onStart={startMatch}
              code={arming ? 'arming' : ownAuto ? 'auto' : undefined}
              onLeave={leaveMatch}
              onPlace={beginPlacing}
              onPlaced={endPlacing}
            />
          )}
          <div className="bar-right">
            <button type="button" aria-pressed={team} onClick={toggleTeam}>
              Team code
            </button>
            <button type="button" onClick={reset}>
              Reset <kbd className="key">R</kbd>
            </button>
            {settingsMenu}
          </div>
        </header>
      )}
      <main className="viewport">
        <FieldScene theme={settings.theme} graphics={graphics} fieldUrl={field?.glb} hidden={home}>
          {robot && (
            <RobotView
              key={robot.robot.id}
              robot={robot.robot}
              mass={robot.mass}
              glbUrl={robot.glb}
              snapsRef={sim.snaps}
              poseRef={pose}
              overlays={overlays}
              low={graphics === 'low'}
            />
          )}
          {field && (
            <PiecesView
              pieces={field.pieces}
              snapsRef={sim.snaps}
              url={field.glb && `${FIELD_DIR}balls.glb`}
            />
          )}
          {field?.glb && <HivesView dir={FIELD_DIR} meshes={field.meshes} snapsRef={sim.snaps} />}
          {placing && <PlacementView onMove={moveTo} />}
          {/* Camera work is in Three's world frame, so being inside <ZUp> does not affect it. */}
          <CameraRig mode={camera} poseRef={pose} backwards={sim.status.carousel?.backwards} />
        </FieldScene>
        {opened && !loaded && (
          <div className="loading stage" role="status">
            <span className="loading-line" />
            Loading the robot and field
          </div>
        )}
        <div className={home ? 'notices notices-home' : 'notices'}>
          {loadError && (
            <div className="notice notice-problem" role="alert">
              The robot could not be loaded ({loadError}). Check that the window where you ran npm start is
              still open, then refresh this page.
            </div>
          )}
          {sim.status.error && (
            <div className="notice notice-problem" role="alert">
              The physics stopped: {sim.status.error}. Refresh this page to start again.
            </div>
          )}
          {backend.state === 'offline' && (
            <div className="notice notice-problem" role="alert">
              The BossingYourBot server has stopped. You can keep driving, but this page will not reload until
              you start it again.
            </div>
          )}
          {slow && !settings.graphics && (
            <div className="notice">
              BossingYourBot was running slowly, so it switched to low graphics. You can change this under
              Settings.
            </div>
          )}
          {overlays && robot && (
            <div className="notice">
              {robot.robot.name}, {robot.mass.mass.toFixed(1)} kg (estimated). Physics runs at{' '}
              {sim.status.stepsPerSecond.toFixed(0)} Hz.
            </div>
          )}
        </div>
        {!home && !deck && !placing && (
          <button type="button" className="panel show-deck" onClick={() => setDeck(true)}>
            Show controls <kbd className="key">H</kbd>
          </button>
        )}
        {!home && deck && !placing && (
          <ControlDeck
            padRef={input.pad}
            gamepad={input.padName !== undefined}
            mechanisms={!robot || robot.robot.rollers.length > 0}
            launcher={
              !sample.imported && robot?.robot.actuators.some((x) => x.hwName === 'launcher')
                ? {
                    velocity: sim.status.motorVelocity.launcher ?? 0,
                    target: sim.status.carousel?.target ?? launcherTarget,
                    // the concept bots work out their own launcher speed
                    onStep: sim.status.carousel ? undefined : stepTarget,
                  }
                : undefined
            }
            labelled={
              robot && sample.imported
                ? {
                    controls: robot.robot.controls,
                    bindings,
                    onBind: (id, b) => bind({ ...bindings, [id]: b }),
                    onReset: () => bind(undefined),
                    rawRef: input.raw,
                    gamepad: input.padName !== undefined,
                    state: sim.status.labelled,
                  }
                : undefined
            }
            carousel={sim.status.carousel}
            camera={camera}
            onCamera={setCamera}
            fieldCentric={fieldCentric}
            onFieldCentric={setFieldCentric}
            overlays={overlays}
            onOverlays={() => setOverlays((v) => !v)}
            onHide={() => setDeck(false)}
            team={
              team ? (
                <TeamCodePanel
                  choice={choice}
                  onChoice={(c) => {
                    setChoice(c);
                    saveChoice(c);
                  }}
                  robot={robot?.robot}
                  uses={sim.status.uses ?? []}
                  names={codeNames}
                  onNames={(map) => {
                    setNames({ of: sample.id, map });
                    saveNames(sample.id, map);
                  }}
                  inMatch={arming || matchRunning}
                />
              ) : undefined
            }
          />
        )}
      </main>
      {opened && home && !picking && (
        <Home
          robot={sample}
          floor={settings.theme.mode === 'dark'}
          graphics={graphics}
          version={update?.version}
          matchRunning={matchRunning}
          onDrive={matchRunning ? leaveHome : () => setPicking('drive')}
          onMatch={() => setPicking('match')}
        >
          {settingsMenu}
        </Home>
      )}
      {!opened && (
        <div className="opening stage" role="status">
          <span className="opening-logo">
            <img src="bossbotix.svg" alt="" />
          </span>
          <b>BossingYourBot</b>
          <span className="loading-line" />
          <span>{update?.state === 'checking' ? 'Checking for updates' : 'Getting the field ready'}</span>
        </div>
      )}
      {opened && home && !picking && !matchRunning && update?.next && <UpdateDialog status={update} />}
      {picking && (
        <RobotPicker
          robots={robots}
          onRobots={(change) => setImported((old) => change(old ?? []))}
          forMatch={picking === 'match'}
          graphics={graphics}
          onPick={pickRobot}
          onBack={() => setPicking(undefined)}
        />
      )}
    </div>
  );
}

// Dev and the backend answer unknown paths with index.html (200), so "ok" alone does not mean the file exists.
const isGlb = (r: Response) => r.ok && !(r.headers.get('content-type') ?? '').includes('text/html');
const isJson = (r: Response) => r.ok && (r.headers.get('content-type') ?? '').includes('json');
