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
- HIVEs are fixed in their starting tilt for now; tipping is a later milestone.

## Game pieces (POLLEN, NECTAR)

- Rapier balls, placed where the field CAD has them (`pieces.json`): 7.1 cm POLLEN, 9.1 cm NECTAR (manual §9.8).
  Only pieces inside the perimeter are simulated. The human player's stock outside it (NECTAR trays, 5 POLLEN per
  alliance) is drawn as part of the field and cannot move yet.
- Balls the CAD sinks into the foam tiles start resting on the floor instead. R puts every piece back.
- The robot pushes balls with its collider box. Intakes and launchers come with mechanisms (later milestone).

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
| Driver-station camera position | 1.6 m eye height behind the −x wall | Guess | Field drawings / manual §9 |
