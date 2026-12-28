# BossingYourBot

A free Windows desktop simulator for FIRST Tech Challenge robots, by BossBotix (FTC #33829).
Status: **match mode works**. You can drive the goBILDA Starter Bot (mecanum) around the BIOBUZZ
field with a gamepad or the keyboard, pick up POLLEN with its intake and shoot them with its launcher, using goBILDA's
own TeleOp controls. It starts with 4 pre-loaded POLLEN in its hopper (G304). HIVEs tip when enough game pieces land in the up CELL (R resets them). Press M for a full 2:38 match with
the timer, sounds and live score. No team code yet, so you drive in AUTO too.

## Try it (no coding needed)

**With the installer (Windows):** download it from https://bossingyourbot.bossbotix.org and double-click `BossingYourBot-Setup.exe`. It installs itself,
opens, and puts an icon on your desktop. Windows may say it protected your PC, because BossingYourBot is not signed:
click **More info**, then **Run anyway**.

It keeps itself up to date: at every start it checks GitHub for a newer version, downloads only the parts that changed, and
installs them when you close it. If an update needs the whole app again, it asks first. Version 0.1.0 cannot do this yet:
install the next version by hand once.

**From GitHub:**

1. Install **Node.js** from https://nodejs.org. Pick the **LTS** version and keep the default options.
2. Download BossingYourBot: on the [GitHub page](https://github.com/kanisakhpara-devs/BossingYourBot), click the green
   **Code** button, then **Download ZIP**.
3. Unzip it: right-click the ZIP, then **Extract All**.
4. Open the unzipped folder until you can see `package.json`. Click the address bar at the top of the window, type
   `cmd` and press Enter. A black window opens. (On a Mac, open Terminal, type `cd `, drag the folder in and press
   Enter.)
5. Type this and press Enter. It needs internet, is only needed the first time, and can take a few minutes:

   ```
   npm install
   ```

6. Start BossingYourBot:

   ```
   npm start
   ```

7. Wait for `[backend] listening on http://127.0.0.1:8000`. Then open your browser and go to
   **http://localhost:8000**
8. Drive with **W A S D**, turn with **Q E**, hold **J** to pick up balls and hold **Space** to shoot. All the controls
   are listed below.

Keep the black window open while you use BossingYourBot. To stop, click it and press **Ctrl + C**. Next time, do step 4, then
steps 6 and 7.

**If something goes wrong**

- `npm is not recognized`: install Node.js (step 1), then close the black window and open a new one.
- `Could not read package.json`: you are in the wrong folder. Go back to step 4.
- `EADDRINUSE`: port 8000 is already in use. BossingYourBot may already be running in another window.
- The page does not load: check that the black window is still open and shows the "listening" line.

## The home page

The app opens here, with the robot you drove last. Drag it to turn it. Press **Drive** to practice or **Play a match**, then pick a robot. **Home**, at the top left while driving, brings
you back; a match waits, paused. The installed app also shows its version here. When a new version
is out, the app says so as it opens, with what changed. Press **Restart and update**, or just close the app and it installs by itself.

## Choosing a robot

Pick one after you press **Drive** or **Play a match**, or under **Robot** at the top left while driving. Changing it resets the field.

- **goBILDA Starter Bot**: drives, picks up POLLEN and shoots.
- **Concept Bot 1**: an example robot, never built or tested. It holds 4 balls.
  - **J** (right trigger) takes balls in, **K** (left trigger) puts them back out of the front.
  - Hold **Space** (right bumper) to shoot POLLEN. It aims and picks the speed itself; stop on the open side of your
    HIVE, about 1 m back or more. The launcher panel says what to change if it cannot shoot.
  - Hold **L** (left bumper) near a FLOWER to place a ball in it. The robot steers itself into line, and places NECTAR
    first. NECTAR is too big for its launcher.
- **Concept Bot 2**: a simpler, tougher example robot, also never built. It holds 4 balls.
  - **J** and **K** work as on Concept Bot 1. Its intake floats, so it takes POLLEN and NECTAR.
  - Hold **Space** (right bumper) to shoot either one. It shoots out of its back, so it turns itself round to aim, and the
    chase camera swings to its front so you can watch. It needs more room than Concept Bot 1: stay near the edge of the field.
  - It cannot place in FLOWERs.
- **Concept Bot 3**: the most capable of the three, also never built. It holds 4 balls, two at each end.
  - It drives on swerve modules, as fast sideways as ahead, and starts in field-centric mode. **G** switches.
  - **J** and **K** work the intakes at its front and its back together.
  - Hold **Space** (right bumper) to shoot POLLEN or NECTAR. Its turret aims by itself, also while you drive.
  - Hold **L** (left bumper) near a FLOWER to place a ball in it, NECTAR first.

### Your own robot

BossBotix can turn your team's CAD into a robot you can drive here, for free. [Send us a link to it](https://docs.google.com/forms/d/e/1FAIpQLSfWrxjhaDLEODdjJ6Bbrwezm_HoSPl906-cLCGZR7yW_IxtYw/viewform). You get a zip: press **Drive**, then the big plus, and
pick it without unzipping it. The robot stays on that computer until you press **Remove**. Importing a newer zip of the same
robot replaces it.

The panel at the bottom left lists what your robot can do. Click a control, then press the key or gamepad button you want
for it. **Reset controls** brings back the ones it came with.

## Your own code

Press **Team code** while driving and pick your FTC project, the folder you open in Android Studio. Your autos and TeleOps show up
by the names in your code. Press **Init**, then **Start**, as on the Driver Station. Your telemetry shows in the panel. Save a file
and the project compiles again by itself; mistakes show the file and line.

In a match, the auto you picked runs for the first 30 seconds, then your TeleOp takes over.

- **You need** Android Studio on the same computer (BossingYourBot uses its Java) and internet the first time you open a project, to
  get FIRST's SDK and libraries such as Pedro Pathing. Projects on SDK 11 and 12 have been tried.
- **Names.** Your code asks for motors by name. BossingYourBot matches the names it can; check them under **Motors and servos** and pick the
  others yourself.
- **Start where your auto starts.** Use **Move start position** first, or the robot drives the right path from the wrong place.
- **What answers:** motors with their encoders and run modes, servos, the hub's IMU, the battery and the goBILDA Pinpoint.
- **Not yet:** Kotlin, Blocks and OnBot Java. A camera does not work, and a Limelight never sees anything.
- Code for mecanum wheels cannot drive Concept Bot 3, which has swerve.
- Your code runs with full access to your computer, the same as any program. Only open projects you trust.

A path that works here still needs tuning on the real robot.

## Robots to build

**Robots to build** on the home page shows the three concept bots. Each has a page with its CAD, print and cutting files, parts list and
estimated cost. Nobody has built any of them, so read the known problems on its page first. A `~` marks a guessed price: a real
workshop quote could be several times more.

## Themes and slower computers

**Settings**, at the top right, has seven themes, a low graphics mode, the match sounds and the camera to start with. BossingYourBot turns low graphics on by itself when a
computer cannot keep up.

## Starting a match

Press **M**. To begin somewhere else, click **Move start position** and drag the robot (or use the arrow keys; Q and E turn
it 45°). BossingYourBot tells you if the spot breaks rule G304, and a match only starts from a legal one.

## Controls

The panels over the field show these too: keys light up while you hold them, and they switch to sticks when you plug
in a gamepad. The camera, driving mode, launcher target and reset can also be clicked.

| Input                | Does                                                                                                              |
| -------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Left stick / W A S D | Drive and strafe                                                                                                  |
| Right stick / Q E    | Turn                                                                                                              |
| Shift                | Slow (keyboard)                                                                                                   |
| Right trigger / J    | Intake                                                                                                            |
| Left trigger / K     | Outtake (intake in reverse)                                                                                       |
| Right bumper / Space | Hold: spin up the launcher; the windmill feeds within 50 ticks/s of the target                                    |
| [ ]                  | Launcher target −/+ 50 ticks/s (goBILDA ships 1250; ~1750 lobs into the blue up CELL from ~1.5 m off its +y side) |
| G                    | Robot-centric / field-centric                                                                                     |
| 1 2 3 4              | Chase, top, driver, orbit camera                                                                                  |
| O                    | Forces view (collider, centre of mass, wheel forces)                                                              |
| M                    | Start or stop a match                                                                                             |
| R                    | Reset robot and game pieces (this also stops a match)                                                             |
| H                    | Show / hide the controls panels                                                                                   |

How the physics works and which numbers are guesses: `docs/PHYSICS_MODEL.md`. How the robot and field models are
built from CAD: `docs/samples/README.md`.

BossingYourBot runs only on your computer: no accounts, no cloud, no telemetry. The installed app contacts GitHub, to
check for updates. The download page, or the app if you had it before the page asked, also asks once which city you live
in, for the pins on BossBotix's outreach map (bossbotix.org/outreach). It is anonymous: only the city you type is sent.

## Development

Needs Node.js (v22.13 or newer). From the project folder in a terminal:

```powershell
npm install
```

| What                              | Command                                         | Then                                                          |
| --------------------------------- | ----------------------------------------------- | ------------------------------------------------------------- |
| Browser (fastest for development) | `npm run dev`                                   | open http://127.0.0.1:5173                                    |
| Desktop app, live reload          | `npm run dev:desktop`                           | a BossingYourBot window opens                                 |
| Desktop app, like the real thing  | `npm run start:desktop`                         | builds everything, opens the window                           |
| Bossing Dev, a separate app       | `npm run dev-app` (close Bossing Dev first)     | run `apps/desktop/build/dev/win-unpacked/Bossing Dev.exe`     |
| Windows installer                 | `npm run installer`                             | makes `apps/desktop/build/installer/BossingYourBot-Setup.exe` |
| Labelling tool                    | `npm run label`                                 | turns a team's CAD into a robot zip, see below                |
| Checks                            | `npm run typecheck`, `npm run lint`, `npm test` | all must pass                                                 |
| Desktop smoke test                | `npm run smoke:desktop`                         | saves `apps/desktop/smoke-desktop.png` and quits              |

Do not run `npm run dev` and `npm run dev:desktop` at the same time: both use backend port 47820.

The first desktop start downloads Electron (about 100 MB, once).

## Turning a team's CAD into a robot zip

`npm run label` opens the labelling tool in your browser. It is for BossBotix only and is not in the app people download. What to
ask a team for is in `docs/REQUEST_FORM.md`.

1. **Add a STEP file.** From Onshape: right-click the assembly's tab, Export, STEP. A small robot takes under a minute, a very
   big one can take 10 minutes or more.
2. **Set the name, the weight, and which way is up and front.** The yellow arrow on the floor points to the front.
3. **Wheels.** Press **Show** on each suggestion and check it before you press **It's a wheel**. For wheels it does not know, click the
   parts yourself; **Add everything inside** picks up tyres and hubs.
4. **Lifts, arms, claws, rollers.** Select the parts, press the button for what they do, then fill in the card. Drag **Try it** to
   see it move. Motors are guessed from the closest one in the CAD, so check each against the team's answers.
5. **Controls.** Press **Suggest controls** and check them. Teams can change them in the app.
6. **Make the zip**, import it in the app and drive it before you send it.

Everything is saved as you go in `.cache/labeller/`, which git ignores. The first page shows when each team's CAD has to be deleted.

## Releasing a new version

First rewrite `patch-notes.txt`: its first line is `BossingYourBot` and the new number, the rest is what changed. The app shows it
with the update, and the release stops if the number is not the tag's. Commit it, then:

Push a tag with a higher number, such as `v0.2.0`. GitHub tests the code, builds the installer and publishes it, and
installed apps pick it up at their next start. The tag sets the version. Every release needs its `.exe`, `.blockmap` and
`latest.yml`; the updater compares block maps to download only what changed, so keep the old releases too.

## Layout

```
apps/web          React + Three.js UI
apps/desktop      Electron shell: window + starts the backend
apps/labeller     the labelling tool (`npm run label`), only for BossBotix
packages/backend  Node server on 127.0.0.1: health, WebSocket; runs team code (its Java is in `java/`)
packages/protocol message types and the robot format, shared by everything
packages/physics  the simulation
packages/parts-library  motors, servos and wheels with their sources
packages/cad-import     STEP to 3D models and robot zips
docs/             how the physics works, wiring for Concept Bot 3, and where the CAD comes from
```
