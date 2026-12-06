# Physics model

How SimBot turns motor power into robot motion, every shortcut we took, and every number we could not confirm.
Code: `packages/physics`. Tests: `packages/physics/src/physics.test.ts`.

## Frames and units

- SI everywhere: m, kg, s, rad, N, N·m. Inches and pounds only appear in the UI (`formatSI`) and in comments.
- World frame: Z up, origin at the field centre on the floor. Red alliance side (columns A–C) is −x, blue is +x.
- Robot body frame: x forward, y left, z up, origin on the floor under the robot's centre (FTC / ROS convention).
- Three.js is Y-up. The renderer puts all sim content inside one `<ZUp>` group (−90° about X), so sim (x, y, z)
  shows at Three (x, z, −y). That is the only place frames are converted.

## Timing

- Physics runs in a Web Worker at a fixed 240 Hz (`PHYSICS_HZ`). The worker catches up in fixed steps using an
  accumulator and drops time after a stall longer than 0.1 s (for example a hidden tab) instead of fast-forwarding.
- The worker posts a snapshot about 60 times a second. The renderer draws between the last two snapshots, so the
  robot moves smoothly even when the worker's timer is jittery (Windows timers are ±a few ms).

## Motor (`motor.ts`)

Brushed DC motor, linear torque-speed curve, at the gearmotor output shaft:

    τ = τ_stall · (V_applied / V_nominal − ω / ω_free)

- `V_applied = power × battery`. Battery is 12 V for now (sag comes later).
- BRAKE with power 0 shorts the windings (V = 0): the motor resists motion with the back-EMF term. This is why
  a goBILDA robot stops hard when you let go of the stick.
- FLOAT with power 0 gives zero torque: the robot coasts on roller friction.
- Current = `I_stall × |V/V_nom − ω/ω_free|`. Free current and gearbox losses inside the motor are ignored.
- Motor specs come from `packages/parts-library`, each with its source URL.

## Wheels (`wheel.ts`)

Rollers are not simulated as bodies. Each wheel is a rule that takes motor torque and the floor-contact velocity
and returns a ground force. It is quasi-static: no wheel inertia.

For a wheel whose spinning direction is `f` and whose rollers sit at angle α:

- Pushing direction `n = rotate(f, α)`. Free (rolling) direction is perpendicular to `n`.
- Wheel speed from the contact velocity: `ω = (v · n) / (r cos α)`.
- Pushing force from wheel torque: `F_n = τ / (r cos α)`, clamped to ±μN (wheel slips past that).
  For mecanum (α = ±45°) this gives the familiar result: forward force τ/r plus an equal sideways force.
- Along the free direction: rolling resistance `−μ_roll · N · tanh(v_free / 0.02 m/s)`.
- Traction wheels (α = 0, no free direction): sideways grip is stiff damping capped at μN.

Mecanum roller angles in the robot model: front-left and back-right −45°, front-right and back-left +45° (the usual
X pattern seen from above). On the left side the motor is mirrored, so positive motor power spins the wheel
backwards; the robot model says so (`forward = −x`), and team code sets those motors to REVERSE, exactly like on
the real robot.

## Robot body (`sim.ts`)

- Rapier rigid body with a box collider (`robot.collider`) that rests on the floor with zero friction. Wheels are
  not colliders: all driving force comes from the wheel model, applied with `addForceAtPoint` at each wheel.
- Mass, centre of mass and inertia come from the robot's parts (`robotMass`), using the parallel-axis theorem.
- Field: the floor (friction 0.6 so balls roll; the robot box still slides because its Min combine rule makes its
  friction 0), four perimeter wall boxes whose inner faces sit on the CAD rails (±1.793 m, 0.296 m tall), and
  triangle-mesh colliders for the frame, flowers and hives, simplified from the official BIOBUZZ CAD to within 5 mm
  (`packages/cad-import/scripts/build-field.ts`, about 15k triangles). The middle of the frame is open up to the
  hive bottoms (0.81 m), so robots can drive under it from the ±y sides. The 5.5 cm sheet-metal foot bars at x = ±0.6 m
  block it from the ±x sides, because the robot box cannot climb (pitch locked).
- HIVEs pivot on a revolute joint at 1.1165 m with stops at the CAD pose and 60° past it (hive.ts). Bi-stable because the centre of mass is 6.5 cm above the pivot (UNVERIFIED, 3 kg): tuned so 11 of 12 rows of the tip table hold (hive.test.ts); 4 NECTAR + 1 POLLEN tips one POLLEN early. The app draws each HIVE from its own model (hive-blue.glb, hive-red.glb) turned by the sim's tilt; R puts both back.

## Game pieces (POLLEN, NECTAR)

- Rapier balls, placed where the field CAD has them (`pieces.json`): 7.1 cm POLLEN, 9.1 cm NECTAR (manual §9.8).
  Only pieces inside the perimeter are simulated. The human player's stock outside it (NECTAR trays, 5 POLLEN per
  alliance) is drawn as part of the field and cannot move yet.
- Balls the CAD sinks into the foam tiles start resting on the floor instead. R puts every piece back.
- With a ball-handling shell (`shell.json`) balls meet the robot through soft-squash contacts and its rollers (below);
  without one they meet its collider box.

## Mechanisms: rollers, windmill and the soft-squash shell (`rollers.ts`, `softShell.ts`)

POLLEN and NECTAR are hollow polyethylene balls and goBILDA's intake squashes them, which rigid Rapier contacts cannot
do. So every ball ↔ robot touch is computed by SimBot before each Rapier step and applied as impulses to both bodies:

- **Shell**: the robot's body parts (no wheels, no rollers) as one triangle mesh in the body frame, filed in a 2 cm grid.
  Each face a ball overlaps pushes back with a spring on the overlap (1500 N/m) and Coulomb friction 0.3. Simplified to
  3 mm, except ramp G under the launcher (0.5 mm), which runs one ball diameter from the wheel.
- **Rollers** (`robot.rollers`): a spinning compliant cylinder. Normal force is a spring on how far the ball presses
  into the tread; the tangential impulse makes tread and ball surface move together this step, capped at μ·N·dt.
  `grip: paddle` (GripForce Gecko fins) pushes the ball bodily at its centre instead of only spinning it. The roller
  spins under its motor or servo as torque = A·power − B·ω (back-EMF implicit), loaded by the ball contacts.
- **Windmill** (`Roller.blades`): four flat 96 × 40 mm polycarbonate blades on the hub of an upside-down 25-2 servo
  (assembly guide STEPS 58-59), each 22 mm off the axle. Blade contacts are spring + friction like the shell, moving
  with the blade.
- **Damping** of every contact is ratio 0.5 and implicit (`softNormal`); the spring is explicit. An explicit damper
  this stiff on a 50 g ball pinched between the launcher wheel and ramp G pumped energy in (balls left at 35 m/s).
- **Launcher**: REV velocity control as power = (P·error + F·target)/32767 in ticks/s with goBILDA's PIDF (40, 0, 0,
  12.5); 1250 ticks/s on the 6000 RPM motor = 280 rad/s.
- Path, as tested in `mechanisms.test.ts`: the intake lifts a POLLEN off the tiles into the hopper, the windmill
  sweeps it back under the launcher wheel, and the wheel drags it up ramp G and throws it out of the back, steeply up
  (about 5 m/s, 1.1 m high). The Starter Bot carries balls; the windmill-to-wheel handoff needs the 2 mm squeeze below.

## Shortcuts (each is also a `shortcut:` comment in the code)

| Shortcut | Effect | When to upgrade |
| --- | --- | --- |
| Field collision meshes simplified to 5 mm (`COLLISION_ERROR_MM`) | Surfaces can be off by up to 5 mm | If a tight squeeze matters, rebuild with a smaller value |
| Ball rolling resistance is angular damping 0.6 | Balls slow down roughly, not like real foam-on-plastic rolling | Roll-out test: roll a ball at a known speed and measure the distance |
| Human-player stock is scenery | Stock pieces can't be picked up or knocked over | HUMAN PLAYER milestone |
| Pitch and roll are locked | Robot cannot tip, wheelie or ride up on things | When we add ramps, game-piece pushing or defence |
| Normal force split equally across wheels | Weight transfer under acceleration is ignored | When acceleration or turning near traction limits matters |
| Products of inertia dropped | Off-axis mass (a heavy arm to one side) is slightly wrong | When mechanisms swing big masses |
| No wheel inertia | Wheels respond instantly to torque | Only if spin-up feel matters |
| Battery fixed at 12 V | No voltage sag under load | Battery model in a later milestone |
| Traction-wheel side grip is a damping guess | Tank drives may slide sideways a bit wrong | When someone imports a tank drive |
| Worker timer is `setInterval(4 ms)` | Uneven timer, but the accumulator keeps sim time exact | Not needed unless frame pacing shows it |

## Reality check (test)

Theoretical top speed of the Starter Bot (wheel radius 0.052 m measured from its CAD, wheels at ±0.132 m × ±0.207 m) = free speed × wheel radius = 32.67 rad/s × 0.052 m ≈ 1.70 m/s.
The sim reaches 1.686 m/s at full power (test robot and the Starter Bot sample, both 10 kg) (within 1%; the test allows 10%). Real robots are a
little slower because of friction we only estimate. **Please time the real robot over 2 tiles at full power** and
we will tune `rollerFriction` to match.

## UNVERIFIED values (please check)

| Value | Used | Where it comes from | How to check |
| --- | --- | --- | --- |
| Tile-to-roller friction μ (pushing direction) | 0.9 (estimated) | Typical rubber-on-foam guess | Push the robot sideways with a scale until it slides |
| Roller rolling resistance | 0.02 × weight (estimated) | Guess | Coast-down test: let it roll in FLOAT and measure the stop distance |
| goBILDA GripForce 104 mm mecanum wheel mass | 0.25 kg | Guess; goBILDA lists the set, not one wheel | Weigh one wheel |
| Robot total mass | 10 kg, as a solid box the size of the robot | Guess | Weigh the robot |
| Which side of the Starter Bot is the front | CAD −y | Assumption | Look at the real robot |
| POLLEN / NECTAR mass | 50 g / 90 g | Guess; manual gives sizes only | Weigh one of each |
| Ball bounce (restitution) and friction | 0.4 / 0.5 | Guess | Drop a ball on a tile from 1 m and measure the bounce height (restitution ≈ √(h/1 m)) |
| POLLEN squash stiffness against the robot | 1500 N/m, friction 0.3 | Guess | Press a ball onto a kitchen scale with a ruler beside it |
| Launcher squeeze | contact radius 50 mm (tread 48 mm + 2 mm) | Tuned: with CAD sizes ramp G is exactly one 71 mm ball from the wheel, and G is hand-bent | Measure the real gap between wheel and ramp G, and a POLLEN's diameter |
| Intake fin push limit | 14 × the squash force | Tuned so POLLEN go in off the floor | Film the intake picking up a ball |
| Intake roller tube stiffness | 300 N/m | Tuned | Same |
| Roller inertias, tread stiffnesses | see `robot.json` notes | Guess | Not needed unless spin-up feel is off |
| Windmill direction | positive power sweeps balls back to the launcher | Chosen so goBILDA's code feeds; the servo hangs upside down | Run the windmill at +power on the real robot |
| Continuous-servo free speed | 25-2: 40 RPM, 25-3: 90 RPM (4.8 V ratings) | goBILDA specs at 4.8 V; the hub supplies ~5 V | Time a turn |
| REV velocity-loop scaling | (P·error + F·target)/32767 | How teams tune F; REV does not publish the firmware loop | Compare spin-up with the real launcher |
| Driver-station camera position | 1.6 m eye height behind the −x wall | Guess | Field drawings / manual §9 |

### Launcher shot (2026-12-06)

- Spun-up shots leave at about 5 m/s and 63–78° (scripts/feed-stats.ts), peaking ~1.5 m: short of the HIVE CELLs (1.5–1.7 m openings). Above ~1750 ticks/s the exit speed stops rising: the limit is the pinch force, which the explicit contact springs cap near 3000 N/m at 240 Hz (stiffer ones go unstable and fling). A stiffer, stable launcher contact (substepped or implicit) is the next step; real numbers (QUESTIONS 13–15, 18) decide how far it should go.
- About 1 in 8 balls misses the windmill blade and circles in the hopper, firing one or more turns late (or not within 2.5 s).
