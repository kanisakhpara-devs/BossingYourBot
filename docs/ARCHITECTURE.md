# BossingYourBot architecture

Status: draft for approval, 2026-12-05. §5 (Java bridge) needs your explicit OK before M6 (brief §11).

## 1. Processes

```
┌──────────────────────── Electron app (or a browser on localhost in dev) ────────────────────────┐
│                                                                                                  │
│  Renderer (React UI, Three.js)  ◄──SharedArrayBuffer / postMessage──►  Physics Worker (Rapier)   │
│        │  WebSocket (JSON)                                                   │ WebSocket (binary) │
└────────┼─────────────────────────────────────────────────────────────────────┼───────────────────┘
         ▼                                                                     ▼
   Backend (Node, utilityProcess in Electron, plain `node` in dev) — 127.0.0.1 only
     files · Onshape · git · watcher · javac · JVM lifecycle · ffmpeg · bridge router
         │  TCP 127.0.0.1 (length-prefixed frames)
         ▼
   Team JVM (bundled JDK 17): sim-sdk.jar + libraries + compiled TeamCode, one OpMode
```

**Why the backend is a separate process, not Electron main.** The backend runs the same code in dev (`node packages/backend`) and in the app, so what you test in the browser is what ships. A crash in javac handling or ffmpeg cannot take the window down. Electron's `utilityProcess` gives a Node process without a second Node install.

**Why the physics worker talks to the backend directly.** Motor commands from Java must reach physics, and sensor readings must go back, at 100+ Hz. Routing that through React would add frame-rate jitter. So: JVM ⇄ backend ⇄ physics worker, and the UI only receives snapshots for drawing and telemetry for display.

## 2. Packages

| Package | Owns | Depends on |
|---|---|---|
| `protocol` | All message types (TS) + binary codecs; mirrored by hand in `sim-sdk/.../bridge` with a shared test vector file | – |
| `parts-library` | JSON of FTC parts with source notes; lookup by name/SKU regex | – |
| `cad-import` | Onshape, STEP, STL → `Robot`; mesh decimation; convex hulls | protocol, parts-library |
| `detection` | Rules → candidate mechanisms; merge engine | protocol, parts-library |
| `physics` | Worker entry, Rapier world, motor/wheel/servo/mechanism models, sensors, game pieces | protocol, field |
| `field` | Season folders (data), field loader, scoring engine, G304 validator | protocol |
| `recording` | Replay format, CSV writer, frame capture for ffmpeg | protocol |
| `backend` | HTTP/WS server, project storage, Onshape client, git, watcher, compiler, JVM runner, bridge | all of the above (types only for physics) |
| `apps/web` | UI | protocol, physics (worker), field, recording |
| `apps/desktop` | Electron shell, safeStorage, installer | backend, web build |
| `sim-sdk` (Java) | Simulated FTC SDK + bridge client | – |

## 3. Robot model (`robot.json`, schema v1)

All values SI. Every measured value is a `Sourced<T>` so the UI can show its origin badge.

```ts
type Origin = 'cad' | 'estimated' | 'library' | 'edited';
type Sourced<T> = { value: T; origin: Origin; note?: string };
type Vec3 = [number, number, number];             // metres
type Quat = [number, number, number, number];     // x, y, z, w
type Pose = { p: Vec3; q: Quat };
type Mat3 = [number, number, number, number, number, number]; // inertia: Ixx Iyy Izz Ixy Ixz Iyz, kg·m²

interface Robot {
  schemaVersion: 1;
  id: string; name: string; notes: string;
  source: { kind: 'onshape' | 'step' | 'stl' | 'sample'; ref: string; importedAt: string };
  parts: Part[];
  groups: RigidGroup[];        // one Rapier body each
  joints: Joint[];
  actuators: Actuator[];
  transmissions: Transmission[];
  mechanisms: Mechanism[];
  sensors: Sensor[];
  startConfig: { jointPositions: Record<string, number> };
}

interface Part {
  id: string;                  // stable: Onshape partId+occurrence path when available
  name: string; cadName: string;
  vendor?: { vendor: string; sku: string; libraryId?: string };
  mesh: string;                // path in project cache (glb)
  collider?: string;           // convex hull(s) file; absent = not a collider
  mass: Sourced<number>; com: Sourced<Vec3>; inertia: Sourced<Mat3>;
  material: string;            // friction preset id
  groupId: string;
  pose: Pose;                  // relative to its group
}

interface RigidGroup { id: string; name: string; partIds: string[]; pose: Pose; }
// group mass props are derived (parallel axis theorem), never stored, so they cannot go stale.

interface Joint {
  id: string; kind: 'revolute' | 'prismatic' | 'fixed';
  parent: string; child: string;   // group ids
  origin: Vec3; axis: Vec3;        // in parent frame
  limits?: Sourced<[number, number]>;
  source: 'onshape-mate' | 'manual' | 'detection';
}

interface Transmission {
  id: string; from: string;        // actuator id or a previous transmission id
  to: { joint: string } | { wheel: string } | { spool: string };
  stages: { kind: 'gear' | 'belt' | 'chain' | 'direct'; ratio: number; efficiency: number }[];
}

type Actuator =
  | { id: string; kind: 'motor'; model: string; hwName: string; direction: 'FORWARD' | 'REVERSE'; port?: string }
  | { id: string; kind: 'servo'; model: string; hwName: string; mode: 'standard' | 'continuous'; rangeRad: number; pwm: [number, number] };

interface Mechanism {
  id: string; type: 'drivetrain' | 'shooter' | 'lift' | 'arm' | 'intake' | 'claw';
  partIds: string[]; jointIds: string[]; actuatorIds: string[]; transmissionIds: string[];
  params: Record<string, Sourced<number | string>>;   // per type, schema per type in code
  source: 'auto' | 'manual';
  detection?: { confidence: number; reason: string; rule: string };
}

type Sensor =
  | { id: string; kind: 'imu'; hwName: string; pose: Pose; logo: HubDir; usb: HubDir }
  | { id: string; kind: 'odoPod'; encoderOf: string; pose: Pose; wheelDiameter: number; ticksPerRev: number; reversed: boolean }
  | { id: string; kind: 'pinpoint'; hwName: string; xOffset: number; yOffset: number; ticksPerMm: number; xReversed: boolean; yReversed: boolean };
type HubDir = 'UP' | 'DOWN' | 'FORWARD' | 'BACKWARD' | 'LEFT' | 'RIGHT';
```

**Variants** (live tuning) are stored as a JSON patch list against the original: `variants/<name>.json`. The original `robot.json` is never rewritten by tuning.

**Migrations**: `migrate(raw): Robot` walks `schemaVersion` up one step at a time; each step has a fixture test.

Project folder:

```
<project>/robot.json  variants/  cache/meshes/*.glb  cache/colliders/*.bin  cache/onshape/  code/  build/  replays/
```

## 4. Physics loop and timing model

Motor, wheel and body models, frames (Z-up, x forward, y left), every shortcut and every UNVERIFIED value: see [PHYSICS_MODEL.md](PHYSICS_MODEL.md).

- Rapier fixed step 1/240 s (1/120 in Low mode). The worker runs steps to keep up with wall-clock time; if it falls behind by more than 100 ms it drops time and shows "physics behind real time".
- Each step: read the latest actuator commands → motor model → wheel forces / joint motor torques → step → update sensors.
- The worker posts a state snapshot at 60 Hz; the renderer interpolates between the last two.
- Sensors are sampled every step but **published to Java at a hub-like rate**. Real Control Hub bulk reads take a few ms per I²C/hub transaction; I will model a configurable read latency (default 3 ms per bulk read, `UNVERIFIED`, to be measured on BossBotix's hub) rather than guess a single number.
- Encoder velocity mimics the hub: reported in ticks/s, updated at the hub's velocity window (value to be confirmed from SDK/firmware docs in M6, marked `UNVERIFIED` until then).

## 5. Java bridge (needs approval)

### 5.1 How team code runs
1. Backend collects `TeamCode/src/main/java/**/*.java`.
2. `javac --release 17 -cp sim-sdk.jar;libs/* -d build/classes` with the bundled JDK. Errors parsed into `{file, line, col, message}`.
3. Backend scans class files (ASM-free: a tiny constant-pool reader in TS) for `@TeleOp`, `@Autonomous`, `@Disabled`, reading `name`, `group`, `preselectTeleOp`.
4. Run: `java -cp sim-sdk.jar;libs/*;build/classes com.bossbotix.bossingyourbot.Runner --port N --opmode <class>`.
5. STOP: send `stop` lifecycle; `LinearOpMode` gets `isStopRequested()=true` and its thread is interrupted, like the real SDK. If the JVM has not exited in 1 s, the backend kills it (`taskkill /T /F`). Infinite loops cannot freeze BossingYourBot because the JVM is a separate process.

### 5.2 Messages
Frames: 4-byte little-endian length + payload. Payload starts as JSON (debuggable); M6 measures loop rate and switches the hot messages (`cmd`, `sense`) to a fixed binary layout if JSON costs more than ~1 ms per loop.

Java → sim:
- `hello {sdkVersion, opmode}`
- `cmd {seq, motors:[{hw, power?, velocity?, mode, targetPos?, tolerance?, zpb, dir, pidf?}], servos:[{hw, pos? , power?, pwmEnabled}], resets:[hw]}` — sent whenever team code calls a setter, coalesced per bulk cycle.
- `telemetry {lines:[...], dashboard?:{...}}`
- `log {level, tag, msg}`

Sim → Java:
- `config {devices:[{hw, type}]}` — at INIT, builds the HardwareMap.
- `sense {seq, t, motors:[{hw, pos, vel, currentA}], imu:{yaw, pitch, roll, wx, wy, wz}, pinpoint:{x, y, h, vx, vy, vh, status}, voltage}` — at hub rate.
- `gamepad {g1:{...}, g2:{...}}` — on change and at 50 Hz.
- `lifecycle {phase: 'init' | 'start' | 'stop'}`

### 5.3 Where SDK behaviour lives
Run modes (`RUN_USING_ENCODER` velocity PID, `RUN_TO_POSITION` P-controller to target with default coefficients) run **in the physics worker**, not in Java. Reason: the real hub firmware runs those loops at its own rate, not team code's rate. So Java sends mode + target, and the worker runs the hub-side controller every physics step at a hub-like rate. Defaults (PIDF coefficients, tolerance = 5 ticks) to be confirmed against the SDK in M6 and documented in PHYSICS_MODEL.md.

### 5.4 Timing modes
- **Real time** (default): JVM runs free; the sim runs at wall-clock. Loop rate shown ("loop: 92 Hz").
- **Lock-step** (stretch): each `cmd` advances the sim by exactly the elapsed SDK clock; `ElapsedTime` and `sleep` use sim time. Repeatable runs for tests.

## 6. Data flow summary

Import → `robot.json` + cache → (detection proposes, editor edits) → physics worker builds the world → drive (built-in, Java TeleOp, Java Auto) → scoring engine reads sensor volumes → recorder taps snapshots → replays, CSV, MP4.
