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

The app opens here, with the robot you drove last. Drag it to turn it. Press **Drive** to practise or **Play a match**, then pick a robot. **Home**, at the top left while driving, brings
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

## Robots to build

**Robots to build** on the home page shows the three concept bots. Each has a page with its CAD, print and cutting files, parts list and
estimated cost. Nobody has built any of them, so read the known problems on its page first. A `~` marks a guessed price: a real
workshop quote could be several times more.

## Themes and slower computers

**Display**, at the top right, has seven themes and a low graphics mode. BossingYourBot turns low graphics on by itself when a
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
| Checks                            | `npm run typecheck`, `npm run lint`, `npm test` | all must pass                                                 |
| Desktop smoke test                | `npm run smoke:desktop`                         | saves `apps/desktop/smoke-desktop.png` and quits              |

Do not run `npm run dev` and `npm run dev:desktop` at the same time: both use backend port 47820.

The first desktop start downloads Electron (about 100 MB, once).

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
packages/backend  Node server on 127.0.0.1: health, WebSocket; later files, Onshape, Java
packages/protocol message types shared by everything
docs/             how the physics works, wiring for Concept Bot 3, and where the CAD comes from
```
