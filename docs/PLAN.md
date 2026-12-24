# BossingYourBot plan

Status: approved with changes, 2026-12-05 (answers in `docs/QUESTIONS.md`, which wins where it differs from this file: goBILDA Starter Bot as sample robot, no start presets, automatic NECTAR, BossBotix default theme). Nothing is built yet. Section numbers like "§7.1" point at the project brief.

## 1. The honest headline

The brief has 16 milestones and a one-month target. At a realistic pace for one student plus me, that month covers milestones 1 to about 6 (a robot imported, driven with real-feeling physics on a BIOBUZZ field). The simulated SDK, Pedro Pathing, match mode, recording, STEP/STL and packaging are each one to two weeks of work on their own, and the SDK long tail never fully ends. I would rather say that now than in week three.

What I propose instead of cutting scope: **reorder so the app is impressive and usable as early as possible**, and keep the full scope as the roadmap. Section 3 shows the order.

## 2. Things in the brief the manual (TU12) contradicts

These change what we build. Answers needed (see QUESTIONS at the end).

| Brief says | Manual TU12 says | Effect |
|---|---|---|
| Pollen are "about 3 inches" | POLLEN ≈ 2.8 in (7.1 cm), yellow polyethylene (am-5851). Also **NECTAR** ≈ 3.6 in (9.1 cm), red and blue (am-5852). 40 POLLEN, 8 red + 8 blue NECTAR per match (§9.8). | Two game piece types, not one. Mass is not in the manual: needs weighing or the AndyMark page. |
| "Official start positions from the manual" | There are none. G304 gives *rules*: own alliance side (columns A–C red, D–F blue), touching the perimeter wall, not in the LOADING ZONE, not touching a FLOWER, inside the 18 in cube, touching exactly 4 pre-load POLLEN. Figure 11-1 shows examples only. | I propose: a few named presets copied from Figure 11-1 plus a G304 validator that checks any placement live. |
| Match: auto, transition, TeleOp "with the endgame" | 30 s AUTO, 8 s transition, 2:00 TELEOP. No named endgame. Cues at 1:00 ("FLOWER ownership unlocked", NECTAR into FLOWERS allowed, G410) and 0:20 (train whistle) (Table 9-1). | Match flow uses these exact times and cues. |
| Starting size limit (check manual) | R102: 18 × 18 × 18 in cube at start. R105: after start, stays within 18 × 24 × 29 in relative to start. R104: no weight limit. | Validation panel checks both. |
| Single robot only | Game is 2v2. HIVE TIPS unlock NECTAR delivered by a HUMAN PLAYER through the LOADING ZONE (G426/G427). Before 1:00, one NECTAR per TIP; after 1:00, all remaining. | Need a simulated human player that drops NECTAR into the LOADING ZONE on request. RPs (SWARM 16 pts, POLLINATOR 4/7 TIPS) are shown for one robot only, which is half an alliance. |

Also important for physics: the **HIVE is a bi-stable tipping structure** on a pivot 43.95 in up. It tips when "enough" elements land in the up-facing CELL. The manual does not say how many: that comes from the field CAD's geometry and mass. I will model it as a real revolute joint with the CELL masses from the CAD, and calibrate against video if you have any.

## 3. Proposed build order (changed from §19)

The change: get a **hand-made sample robot driving on a field before Onshape**, because (a) that is the "impressive in five minutes" path, (b) it de-risks physics, which everything depends on, and (c) the Onshape OAuth questions need your input and an Onshape app registration that may take days.

| # | Milestone | Brief # | Demo at the end |
|---|---|---|---|
| 1 | Skeleton: monorepo, git, Vite+React, Node backend, Electron shell, empty 3D floor, theme tokens (1 theme), lint/typecheck/test | 1 | App opens in browser and Electron, shows a floor |
| 2 | Robot model schema + **sample robot** (built in code from parts-library primitives, mecanum, no CAD) + drivetrain physics + built-in drive (gamepad/keyboard) + cameras + debug overlays | 3 (part), 4 | Drive a mecanum robot with a controller |
| 3 | Onshape research report (you choose an option), then Onshape import, mates, mass props, geometry, part tree, cache | 2 | Your robot from a public Onshape link appears in 3D |
| 4 | Mechanism Editor: manual assignment, hardware names, validation, undo/redo | 3 | Assign the drivetrain on your robot by hand, drive it |
| 5 | BIOBUZZ field + POLLEN + NECTAR + HIVE tip physics + start presets + G304 validator + free placement | 6 (part) | Your robot on the real field, pushing pollen |
| 6 | Simulated SDK + Java bridge: compile TeamCode folder, OpMode list, TeleOp drives robot, telemetry, encoders, run modes, IMU, odometry, Pinpoint, auto recompile | 7 | Sample mecanum TeleOp (Java) drives the sim robot |
| 7 | Mechanisms: shooter, intake, lift, arm, claw physics | 6 (part) | Launch pollen into a CELL and tip the HIVE |
| 8 | Rule-based detection v1 | 5 | Import → mechanisms found with reasons |
| 9 | Match mode + scoring + sounds + path trail | 8 | Full 2:38 match with live score |
| 10 | Pedro Pathing, then Road Runner 1.0 | 9 | BossBotix's real auto runs |
| 11 | Live tuning + variants | 10 | |
| 12 | Recording: replays, CSV, MP4 (incl. 9:16) | 11 | |
| 13 | GitHub link input | 12 | |
| 14 | STEP, then STL | 13 | |
| 15 | 6 themes, Low/Normal graphics, units | 14 | |
| 16 | DECODE field | 15 | |
| 17 | Packaging, installer, README, getting-started | 16 | |

Detection moves after mechanisms physics because detecting a shooter is pointless until a shooter can simulate. If you want the brief's original order, say so and I'll follow it.

**Rough effort** (one student + me, focused days): M1 2, M2 5, M3 6, M4 5, M5 5, M6 8, M7 5, M8 4, M9 4, M10 6+, M11 3, M12 5, M13 2, M14 4, M15 3, M16 2, M17 3. Total ≈ 72 focused days. These are guesses until M2 is done; I will re-estimate then with real numbers.

## 4. Milestones broken into tasks

### M1 Skeleton (DONE 2026-12-05)
Built as listed below. Versions: Node 26, TypeScript 6, Vite 8, React 19, Three 0.187, Electron 45, Vitest 5. 18 tests. Electron's own download happens on first launch.
- npm workspaces monorepo (layout of brief §5), strict TS, ESLint + Prettier, Vitest.
- `apps/web`: Vite + React + react-three-fiber + drei; one screen with a floor grid and orbit camera.
- `packages/backend`: Node HTTP + WebSocket server on 127.0.0.1, `/health`.
- `apps/desktop`: Electron main starts the backend as a `utilityProcess`, loads the built web app (or the Vite URL in dev).
- `packages/protocol`: first message types, shared by web and backend.
- Theme tokens: CSS variables + a `sceneTheme` object read by the 3D view. One theme.
- `.gitignore` for node_modules, dist, project caches, `*.token`, `.env`.
- Scripts: `npm run dev`, `dev:desktop`, `lint`, `typecheck`, `test`.

**Process (from 2026-12-06):** every milestone is developed and verified in the browser. Electron is not built or smoke-tested again until the packaging step (see DECISIONS.md).

### M2 Robot model, sample robot, drivetrain, built-in drive (DONE 2026-12-05)
Built as listed below, with two changes: the sample robot is the real goBILDA Starter Bot from its STEP (not a box), and the BIOBUZZ field from its official CAD is in the scene with collisions. 45 tests. Physics: `docs/PHYSICS_MODEL.md`. Not done from this list: Pinpoint in the parts library (moves to M5 with sensors); gamepad tested with the keyboard only (no physical F310/DS4/DualSense here).
- `Robot` schema v1 (ARCHITECTURE §3) as TS types + zod validation + migration hook.
- Unit helpers: SI internally, display conversion functions with tests.
- `parts-library` seed: goBILDA 5203 Yellow Jacket ratios, REV HD Hex, goBILDA mecanum 104 mm, Pinpoint. Every number with a source URL; unknown → `UNVERIFIED`.
- Sample robot generated in code (box chassis, 4 mecanum wheels, 4 motors).
- Physics worker: Rapier world at 240 Hz fixed step, snapshot to UI, render interpolation.
- DC motor model + wheel force model (mecanum/omni/traction) with unit tests, and a reality-check test (top speed within 10% of theory).
- Gamepad API mapping (F310 XInput, DS4, DualSense) + keyboard fallback + cheat sheet.
- Cameras: chase, top-down, driver, orbit. Debug overlays: colliders, CoM, wheel forces.

### M3 Onshape
- Research report first (OAuth for native apps, public-doc access), you pick an option. Then: URL parser, API client with backoff, assembly + mates + mass properties + metadata, geometry export (glTF vs STEP compared, choice logged), decimation + convex hulls, project-folder cache, progress UI, error states, re-import with id matching.

### M4 Mechanism Editor
- Part tree ↔ viewer selection sync, hover/box select, isolate/hide.
- Rigid groups (combine mass properties with parallel axis theorem, tested).
- Manual drivetrain assignment, joint picking, actuator + transmission + hardware name.
- Origin badges, validation panel (names missing/duplicate, no actuator, no mass, R102/R105 size), undo/redo (command stack).

### M5 BIOBUZZ field
- Field from official CAD: display mesh + simplified colliders. HIVE frame, 2 HIVES on revolute joints with dampers, 4 FLOWERS, perimeter, tiles.
- POLLEN and NECTAR as spheres with tunable restitution/friction.
- Staging per §10.3.1 (16 in FLOWERS, 4 per GARDEN, 4 pre-load, 3 NECTAR per up-CELL, 5 in each alliance area).
- Start presets + G304 validator, free placement with tile/45° snapping.
- Season-as-data folder format (`packages/field/seasons/biobuzz/`).

### M6 Simulated SDK + bridge
- ARCHITECTURE §5 must be approved first (brief §11).
- `sim-sdk` Java project: OpMode lifecycle, HardwareMap, DcMotor(Ex), Servo, CRServo, IMU, Gamepad, Telemetry, ElapsedTime, Range, VoltageSensor, LynxModule, Pinpoint, android.util.Log stub. JUnit tests per brief §20.
- Compile service: find sources, `javac` with bundled JDK, parse errors, scan annotations, scan hardware names.
- JVM runner with STOP + hard-kill timeout. TCP bridge. Driver Station panel. File watcher + debounce.

**Done 2026-12-24.** Not from this list: rolling friction is still a guess, and a season is not yet a data folder (that comes
with the DECODE field, M16).

### M9 Match mode (DONE 2026-12-24, except the path trail)
Timer, periods, scoring, automatic NECTAR, sounds and results. See PHYSICS_MODEL.md § Match and scoring.

### M15 Themes and low graphics, M17 Installer (DONE 2026-12-24)
Six themes (final colours in `themes.ts`; section 6 below has the first proposal), low graphics with an automatic speed check, and a one-click
Windows installer without Node. Not done: metric/inch units, code signing, automatic updates.

### M7–M17
Broken into tasks when we reach them; the brief already lists their contents well. I will not plan them in detail now because M2–M6 will change them.

## 5. Risks

1. **Timeline** (above). Mitigation: reorder, re-estimate after M2, cut list ready.
2. **SDK compatibility long tail.** Pedro Pathing and Road Runner compile against real SDK classes, and also pull in FTC Dashboard, `com.acmerobotics` and Kotlin stdlib. Each missing class is a compile error. Mitigation: SDK_COVERAGE.md checklist; compile Pedro's own jar against sim-sdk early in M6 as a canary, before M10.
3. **Pedro/Road Runner depend on real-time loop behaviour.** Their followers are tuned for ~50–200 Hz loops with real latency. A different loop rate or bridge latency will make paths drift. Mitigation: measured loop rate shown, configurable latency, lock-step mode.
4. **Onshape**: OAuth for a desktop app and public-document access may both need credentials we cannot safely ship. Research in M3 before coding.
5. **Physics realism vs speed.** 500-part robots must collapse to ~10 rigid bodies with convex colliders. Mecanum by force model, not rollers. HIVE tip threshold needs calibration.
6. **Game element mass and HIVE tip behaviour** are not in the manual. Need real measurements or AndyMark data.
7. **Installer size.** Bundled JDK 17 (~45 MB compressed jlink'd, ~180 MB full) + ffmpeg (~70 MB) + Electron (~90 MB). A jlink-trimmed JRE plus `javac` module keeps it near 250 MB total. Fine for USB/download, bad on slow school Wi-Fi.
8. **Old laptops.** Rapier WASM at 240 Hz in a worker plus Three.js on integrated graphics. Mitigation: Low mode drops physics to 120 Hz and render to 30 fps; benchmark on first launch.
9. **Trademarks and assets.** "BIOBUZZ", "FIRST", field CAD and match audio belong to FIRST. Shipping the field CAD inside a free app may need permission. Question below.

## 6. Proposed six themes

Hex values are my proposals; WCAG AA contrast is checked by a script in M1 (a theme that fails does not ship). You pick the default.

| Name | Mode | Background | Surface | Text | Accent | Accent 2 | 3D bg / grid |
|---|---|---|---|---|---|---|---|
| **BossBotix** (recoloured 2026-12-24) | dark | #143C2A | #0D2B1E | #F4F1E3 | #4DB872 (green) | #F5B82E (gold) | #1D4634 / #46524A |
| Graphite | dark | #121417 | #1C1F24 | #E6E8EB | #4C9AFF | #FFB547 | #0F1114 / #2A2F36 |
| Midnight Field | dark | #0B1020 | #141B30 | #E4E9F5 | #E5484D (red alliance) | #3E8BFF (blue alliance) | #080C18 / #1E2846 |
| Night Shift | dark, low-glare | #161311 | #211C19 | #EDE3D6 | #F08A3C | #8FBF6A | #120F0D / #33291F |
| Classroom | light, high contrast for projectors | #FFFFFF | #F2F4F7 | #101418 | #1F6FEB | #B54708 | #F7F9FB / #C9D1DB |
| Paper | light, warm | #FBF8F2 | #F1ECE2 | #1E1B16 | #1E7A3E | #9A6A00 | #F6F1E7 / #D6CDBE |

Default recommendation: **BossBotix**, since it is your outreach tool and the brand should be the first thing teams see.

## 7. Open questions

Kept in one list in the chat message that came with this plan, and copied into `docs/QUESTIONS.md` with your answers once you reply.
