# Physics model

How BossingYourBot turns motor power into robot motion, every shortcut we took, and every number we could not confirm.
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
  triangle-mesh colliders for the frame, flowers and hives, simplified from the official BIOBUZZ CAD to within 5 mm (FLOWERs 1 mm)
  (`packages/cad-import/scripts/build-field.ts`, about 34k triangles). The middle of the frame is open up to the
  hive bottoms (0.81 m), so robots can drive under it from the ±y sides. The 5.5 cm sheet-metal foot bars at x = ±0.6 m
  block it from the ±x sides, because the robot box cannot climb (pitch locked).
- HIVEs pivot on a revolute joint at 1.1165 m with stops at the CAD pose and 60° past it (hive.ts). Bi-stable because the centre of mass is 2.4 cm above the pivot (UNVERIFIED, 3 kg): tuned so 11 of 12 rows of the tip table hold (hive.test.ts); 4 NECTAR + 1 POLLEN tips one POLLEN early. The app draws each HIVE from its own model (hive-blue.glb, hive-red.glb) turned by the sim's tilt; R puts both back.

## Game pieces (POLLEN, NECTAR)

- Rapier balls, placed where the field CAD has them (`pieces.json`): 7.1 cm POLLEN, 9.1 cm NECTAR (manual §9.8).
  Pieces outside the perimeter wait there unsimulated: the human players' NECTAR until it is entered, and the other robots'
  pre-load POLLEN for good.
- Real balls: hollow polyethylene (Gopher ResisDent) with 26 holes and a 2 mm wall. The app draws the CAD's own ball
  (`balls.glb`, build-balls.ts) and turns it with the physics. Mass 22 g / 37 g, inertia 0.613 m r² (a solid ball is 0.4).
- Air drag (Cd 0.5) and, on the tiles, rolling resistance of 3% of the weight. Spin does not curve the flight (no Magnus force).
- Bounce uses the larger restitution of the two surfaces. Rapier's default average with the field's 0 halved it.
- Balls the CAD sinks into the foam tiles start resting on the floor instead. R puts every piece back.
- With a ball-handling shell (`shell.json`) balls meet the robot through soft-squash contacts and its rollers (below);
  without one they meet its collider box.

## Mechanisms: rollers, windmill and the soft-squash shell (`rollers.ts`, `softShell.ts`)

POLLEN and NECTAR are hollow polyethylene balls and goBILDA's intake squashes them, which rigid Rapier contacts cannot
do. So every ball ↔ robot touch is computed by BossingYourBot before each Rapier step and applied as impulses to both bodies:

- **Shell**: the robot's body parts (no wheels, no rollers) as one triangle mesh in the body frame, filed in a 2 cm grid.
  Each face a ball overlaps pushes back with a spring on the overlap (10 000 N/m) and Coulomb friction 0.3. Simplified to
  3 mm, except ramp G under the launcher (0.5 mm), which runs one ball diameter from the wheel.
- **Trapped balls** (`stopAgainst`): when the robot has squashed a ball by 20% of its radius (a guess) with a wall or field
  part right behind it, the robot stops, backing off at 0.2 m/s at most. The spring cannot do this with a 22 g ball: the
  frame ran over it, and the ball stuck inside and pushed the robot along. The open back ends of the side channels are
  capped in `shell.json`. Check with `scripts/stuck-balls.ts`: 136 wall rams, no ball stuck, no creep, no kick over 0.3 m/s.
- **Rollers** (`robot.rollers`): a spinning compliant cylinder. Normal force is a spring on how far the ball presses
  into the tread; the tangential impulse makes tread and ball surface move together this step, capped at μ·N·dt.
  `grip: paddle` (GripForce Gecko fins) pushes the ball bodily at its centre instead of only spinning it. The roller
  spins under its motor or servo as torque = A·power − B·ω (back-EMF implicit), loaded by the ball contacts.
- **Windmill** (`Roller.blades`): four flat 96 × 40 mm polycarbonate blades on the hub of an upside-down 25-2 servo
  (assembly guide STEPS 58-59), each 22 mm off the axle. Blade contacts are spring + friction like the shell, moving
  with the blade.
- **Contact normal force** (`softNormal`): spring plus damping at ratio 0.5, both solved backward-Euler on the
  end-of-step overlap. Stable at any stiffness, exactly k·overlap for a ball held squashed, and never removes more than
  the closing speed. An explicit damper pumped energy into a ball pinched between the launcher wheel and ramp G (35 m/s
  balls); an explicit spring went unstable above ~3000 N/m, which capped the launcher's pinch.
- **Launcher**: REV velocity control as power = (P·error + F·target)/32767 in ticks/s with goBILDA's PIDF (40, 0, 0,
  12.5); 1250 ticks/s on the 6000 RPM motor = 280 rad/s.
- Path, as tested in `mechanisms.test.ts`: the intake lifts a POLLEN off the tiles into the hopper, the windmill
  sweeps it back under the launcher wheel, and the wheel drags it up ramp G and throws it out of the back, steeply up
  (about 3.7 m/s at 1250 ticks/s). The Starter Bot carries balls; the windmill-to-wheel handoff needs the 2 mm squeeze below.

## Concept Bot 1's ball path (`carousel.ts`)

- **Joints** (carousel, gate, turret, hood, four lift stages, cradle) have the axes and limits of its CAD and move at
  their servo's or motor's speed through the CAD's gears. They are not physics bodies: a raised lift hits nothing.
- **Inside the robot** a ball follows the CAD's path and touches nothing, so it never jams or slips, and its weight is not
  added to the robot's. It becomes a normal ball again when it leaves, with the robot's own velocity added.
- **Shot**: the ball leaves at half the flywheel's surface speed (UNVERIFIED), along the hood's end, and slows the flywheel
  by the momentum it takes. The robot aims at the middle of the up CELL's mouth with drag included, and refuses shots
  that would hit the CELL's lip from below.
- **FLOWER**: the raised lift with the cradle tipped is 0.723 m tall in the CAD (limit 0.7365 m, R105) and the ball falls in under normal physics.
- Measured 2026-12-26 with `scripts/try-carousel.ts`: 66 of 68 shots stayed in the empty CELL from 17 spots; all 24
  FLOWER drops scored. With the match's NECTAR staged, 143 of 144 went in and each of 36 volleys of 4 tipped the HIVE.
- In the CAD a POLLEN in a pocket sits about 7 mm below the feed rollers' reach. The sim lifts it anyway; a real build
  would need larger rollers or a raised pocket floor.

## Concept Bot 2's ball path (`ramp.ts`)

What it shares with Concept Bot 1 (paths without contacts, launch speed, aiming at the CELL's mouth) is in `ballPath.ts`.

- **Path**: intake → belt that rolls balls up a 31° ramp → gate → twin flywheels → out of the back at 65°. Balls queue behind
  each other, POLLEN and NECTAR mixed, and roll at half the speed of the wheel or belt that drives them.
- **Sprung parts** (six floor sections, launch plate, floating intake) move out of a NECTAR's way as far as the CAD's geometry
  needs. That is only for show: nothing in the sim pushes back.
- **Aim**: the angle is fixed, so the robot turns its whole body and picks the flywheel speed for the ball that is next.
- **Flywheels**: two motors on one shaft are two rollers, each with half the wheels and half of every ball's push back.
- **Where it can shoot from**: a ball that still climbs too steeply when it gets to the CELL hits the outer lip. Measured by
  shooting from 0.17 to 0.2 m grids: POLLEN goes in up to 0.7 m of climb per metre toward the CELL, NECTAR up to 0.6, and from
  at most 2 m to the side per metre in front. Outside that the robot refuses and says to back away.
- Measured 2026-12-26 with `scripts/try-carousel.ts hive concept-bot-2` into the empty CELL: 52 of 52 POLLEN stayed in
  from 13 spots, and 39 of 40 NECTAR from 10. In the app, 4 POLLEN on top of the staged NECTAR tipped the HIVE.
- In a simple top-view model outside this sim, two POLLEN that arrive side by side can still jam its real intake when
  friction is high. The app never shows that.

## Concept Bot 3's swerve and ball path (`sim.ts`, `twinRamp.ts`)

- **Swerve**: each wheel is a traction wheel that its servo turns, at the servo's own speed. It points along its corner's wanted
  velocity or the opposite way, whichever is nearer and within the servo's ±180°, and its motor eases off by the cosine of
  what is left to turn. Drive and side grip share one friction limit.
- **Path**: an intake and a two-ball ramp at each end, driven by one motor → up between the two ramp belts, over the peak where the
  ramps meet → round one heavy flywheel on a turret (±170°) with a moving hood (28° to 62° above level). Two gates decide
  which end feeds. POLLEN is shot first.
- **Flywheel gearing**: 2:1 down from a 6000 RPM motor, for safety: the fastest ball it can throw is about 7.5 m/s. The robot
  refuses shots that need more than 7.1.
- **Shooting while driving**: the ball keeps the robot's velocity, so the turret aims beside the CELL by that velocity times
  the flight time, 60 times a second, until the ball leaves. The sim knows the robot's exact place and speed; a real robot only
  estimates them.
- **FLOWER**: the turret rolls a ball into the lift's tray, and the robot turns its left side to the FLOWER by itself. The tray
  goes up all the way (its lip ends about 1 cm above the FLOWER's rim) and tips over 2 s.
- **Not modelled**: the belt that rubs on the balls waiting at the other end while one is fed, and what the lift's weight does up high.
- Measured 2026-12-26 with `scripts/try-carousel.ts` into the empty CELL: standing, 71 of 72 POLLEN and 72 of 72 NECTAR from 18
  spots; driving past at 0.7 to 2 m/s, 23 of 26 POLLEN and 22 of 26 NECTAR; 24 of 24 FLOWER drops. Four shots take 2 s.
  Those are so good because the sim's shots have no scatter of their own.

## Imported robots (`labelled.ts`)

A robot from a zip has no code of its own: everything comes from its `robot.json`.

- **Lifts, arms and claw fingers** move at `motor free speed × travel per radian × (power − load ÷ stall force)`. The load is gravity on what it
  lifts, worked out again each step from how the joint stands, so an arm is slowest when it is level. Without power they hold still.
- **Going to a set position** runs at full power until it arrives. Limits stop everything.
- **Balls** meet moving parts through the same soft contacts as the rest of the robot, with the speed of the part at that point.
- **Grabbing** takes the nearest loose ball whose middle is inside the marked zone. It then moves with the claw and pushes nothing
  until it is let go, with the speed the claw has at that moment.
- **Rollers** are the Starter Bot's: same stiffness, friction and inertia, whatever they are made of.

## Match and scoring (`match.ts`)

The referee runs in the physics worker on sim time. Rules and points are manual TU12 §9-§11; zone and volume sizes are
measured from the field CAD. Tests: `match.test.ts`.

- **Live score** = what the field would score if it were assessed right now, so it starts at 10-10 (4 GARDEN POLLEN and
  3 NECTAR in the up CELL for each side). LEAVE and AUTO PARK lock when AUTO ends. The final score locks once
  everything rests, or 10 s after the end.
- **TIP**: counted when a HIVE comes within 3° of its other damper.
- **In a CELL / FLOWER**: the piece's centre is inside the CELL, or part of the ball is between a FLOWER's middle and
  top rings (z 0.13 to 0.51 m).
- **NECTAR**: each human player sets down one per TIP and the rest from 1:00, on free tiles in its LOADING ZONE. When
  the zone is full it waits.
- **Not modelled**: fouls (so NECTAR in a FLOWER before 1:00 is not punished, G410), and the SWARM, WIN and TIE ranking
  points, which need partner and opponent robots.

## Shortcuts (each is also a `shortcut:` comment in the code)

| Shortcut | Effect | When to upgrade |
| --- | --- | --- |
| Field collision meshes simplified to 5 mm (`COLLISION_ERROR_MM`) | Surfaces can be off by up to 5 mm | If a tight squeeze matters, rebuild with a smaller value |
| Balls inside the concept bots follow a path, without contacts | It never jams, slips or drops a ball | When jams matter, or a real one is built |
| Ball rolling resistance is angular damping 0.6 | Balls slow down roughly, not like real foam-on-plastic rolling | Roll-out test: roll a ball at a known speed and measure the distance |
| The other three robots' pre-loaded POLLEN is scenery | 12 of the 40 POLLEN are not in play | When BossingYourBot has more than one robot |
| Pitch and roll are locked | Robot cannot tip, wheelie or ride up on things | When we add ramps, game-piece pushing or defence |
| Normal force split equally across wheels | Weight transfer under acceleration is ignored | When acceleration or turning near traction limits matters |
| Products of inertia dropped | Off-axis mass (a heavy arm to one side) is slightly wrong | When mechanisms swing big masses |
| No wheel inertia | Wheels respond instantly to torque | Only if spin-up feel matters |
| Lifts and arms have no inertia and do not push the robot (`labelled.ts`) | They start and stop at once, and a high lift does not make it tip | When tipping or hanging matters |
| Lifts and arms pass through the field | A raised arm goes through a wall or HIVE | Same |
| Battery fixed at 12 V | No voltage sag under load | Battery model in a later milestone |
| Traction-wheel side grip is a damping guess | Tank and swerve drives may slide sideways a bit wrong | When someone imports a tank drive |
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
| Concept bots' launch speed | half the flywheel's surface speed | Usual for a wheel against a fixed hood | Film a shot of a real one |
| Concept Bot 1 lift speed | 0.31 m/s per stage | 80% of the 312 RPM motor's free speed on a 12 mm spool | Nothing to time: it has not been built |
| Concept Bot 1 mass | 11.7 kg | CAD volumes + listed motor and servo masses + 1 kg guessed for parts without one | Nothing to weigh: it has not been built |
| Concept Bot 2 mass | 14.0 kg | CAD volumes + SWYFT's, goBILDA's listed masses + 1 kg guessed for parts without one | Nothing to weigh: it has not been built |
| SWYFT Drive V2 (86 mm) torque and stall current | 18.7 kg·cm at the wheel, 9.2 A | SWYFT's 1.47 kg·cm motor × 12.7 with no gear losses; they list 9.2 A as "max current" | Compare a real module's top speed: they list 6.4 ft/s (1.95 m/s) |
| Concept Bot 3 mass | 18.6 kg | CAD volumes with printed parts solid + listed motor, servo and battery masses + 1 kg guessed for parts without one | Nothing to weigh: it has not been built |
| Concept Bot 3 swerve gears | 95% efficient for each of 2 pairs | Guess | Compare a real module's top speed and pushing force |
| Concept Bot 3 flywheel inertia | 0.0014 kg·m² | Worked out by hand from its CAD, without the motor's rotor | Time its spin-up |
| Concept Bot 3 lift speed | 0.4 m/s | Planned with its CAD, for a 435 RPM motor | Nothing to time: it has not been built |
| Imported robots' rollers | the Starter Bot's stiffness, friction and inertia | Guess; every team's intake is different | Film the intake and compare |
| Imported robots' centre of mass | the middle of the chassis's box | Guess | Balance the robot on a bar |
| AndyMark NeveRest and some servo values | see `unverified` in `packages/parts-library/src/index.ts` | Their pages could not be read, or leave them out | Ask AndyMark, or time one |
| POLLEN / NECTAR mass | 22 g / 37 g | The maker's 5 in ball (71 g, AndyMark listing) scaled by area; CAD plastic volume gives 20 g / 39 g | Weigh one of each |
| Rolling resistance and air drag | 3% of weight, Cd 0.5 | Guess; a plain sphere's drag | Roll a ball at a known speed and measure how far it goes |
| Ball bounce (restitution) and friction | 0.4 / 0.5 | Guess | Drop a ball on a tile from 1 m and measure the bounce height (restitution ≈ √(h/1 m)) |
| POLLEN squash stiffness against the robot | 10 000 N/m (10 N/mm), friction 0.3 | Guess; at 1500 N/m the ball gave way against ramp G and a faster launcher did not throw faster | Press a ball onto a kitchen scale with a ruler beside it |
| Launcher tread stiffness | 15 000 N/m | Guess | Same, pressing the ball onto the launcher wheel |
| Launcher squeeze | contact radius 50 mm (tread 48 mm + 2 mm) | Tuned: with CAD sizes ramp G is exactly one 71 mm ball from the wheel, and G is hand-bent | Measure the real gap between wheel and ramp G, and a POLLEN's diameter |
| Intake fin push limit | 14 × the squash force | Tuned so POLLEN go in off the floor | Film the intake picking up a ball |
| Intake roller tube stiffness | 300 N/m | Tuned | Same |
| Roller inertias, tread stiffnesses | see `robot.json` notes | Guess | Not needed unless spin-up feel is off |
| Windmill direction | positive power sweeps balls back to the launcher | Chosen so goBILDA's code feeds; the servo hangs upside down | Run the windmill at +power on the real robot |
| Continuous-servo free speed | 25-2: 40 RPM, 25-3: 90 RPM (4.8 V ratings) | goBILDA specs at 4.8 V; the hub supplies ~5 V | Time a turn |
| REV velocity-loop scaling | (P·error + F·target)/32767 | How teams tune F; REV does not publish the firmware loop | Compare spin-up with the real launcher |
| Driver-station camera position | 1.6 m eye height behind the −x wall | Guess | Field drawings / manual §9 |

### Launcher shot (2026-12-06)

- Update 2026-12-24, 22 g balls, 60 shots each: about 4.4 m/s at 1250 ticks/s, 6.0 at 1750, 7.2 at 2600, on average 67–77° up. 55 to 60 of 60 fire within 5 s. The numbers below are from the old 50 g guess; the scoring spots have not been measured again.

- Exit speed (measured at 0.45 m, scripts/feed-stats.ts, 12 jittered balls): ~3.7 m/s at 1250 ticks/s, ~5.4 at 1750, ~7 at 2600, at 57–75°. It now rises with wheel speed: the contacts are implicit and stiff (10 N/mm ball, 15 N/mm tread). Before, a soft ball gave way against ramp G and shots stalled at ~5 m/s.
- Scoring (scripts/try-score.ts): the up CELL is a V trough along x, 11 cm wide (y 0.39–0.5) with a taller inner wall. The steep shot skims over it when fired along the trough, and the FLOWER and perimeter leave no room to stand back far enough. Fired across it from the +y side at ~1.4–1.6 m out, the inner wall stops the ball: at 1700–1800 ticks/s, 9 of 27 spots within ±0.13 m of (0.33, 1.5) score. Which spots score is chaotic (it flips on a 10⁻¹⁶ change, mostly through the feed), so no unit test pins one.
- A POLLEN often misses the windmill blade and circles the hopper, firing a turn or more late (about 1 in 3 take over 2.5 s).
