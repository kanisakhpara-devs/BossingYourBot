# SimBot

A free Windows desktop simulator for FIRST Tech Challenge robots, by BossBotix (FTC #33829).
Status: **Milestone 3 in progress (mechanisms)**. You can drive the goBILDA Starter Bot (mecanum) around the BIOBUZZ
field with a gamepad or the keyboard, pick up POLLEN with its intake and shoot them with its launcher, using goBILDA's
own TeleOp controls. It starts with 4 pre-loaded POLLEN in its hopper (G304). HIVEs tip when enough game pieces land in the up CELL (R resets them). No scoring, match timer or team code yet.

## Try it (no coding needed)

1. Install **Node.js** from https://nodejs.org. Pick the **LTS** version and keep the default options.
2. Download SimBot: on the [GitHub page](https://github.com/kanisakhpara-devs/BossingYourBot), click the green
   **Code** button, then **Download ZIP**.
3. Unzip it: right-click the ZIP, then **Extract All**.
4. Open the unzipped folder until you can see `package.json`. Click the address bar at the top of the window, type
   `cmd` and press Enter. A black window opens. (On a Mac, open Terminal, type `cd `, drag the folder in and press
   Enter.)
5. Type this and press Enter. It needs internet, is only needed the first time, and can take a few minutes:

   ```
   npm install
   ```

6. Start SimBot:

   ```
   npm start
   ```

7. Wait for `[backend] listening on http://127.0.0.1:8000`. Then open your browser and go to
   **http://localhost:8000**
8. Drive with **W A S D**, turn with **Q E**, hold **J** to pick up balls and hold **Space** to shoot. All the controls
   are listed below.

Keep the black window open while you use SimBot. To stop, click it and press **Ctrl + C**. Next time, do step 4, then
steps 6 and 7.

**If something goes wrong**

- `npm is not recognized`: install Node.js (step 1), then close the black window and open a new one.
- `Could not read package.json`: you are in the wrong folder. Go back to step 4.
- `EADDRINUSE`: port 8000 is already in use. SimBot may already be running in another window.
- The page does not load: check that the black window is still open and shows the "listening" line.

## Controls

The panel along the bottom shows these too: keys light up while you hold them, and it switches to sticks when you plug
in a gamepad. The camera, driving mode, launcher target and reset can also be clicked.

| Input                | Does                                                           |
| -------------------- | -------------------------------------------------------------- |
| Left stick / W A S D | Drive and strafe                                               |
| Right stick / Q E    | Turn                                                           |
| Shift                | Slow (keyboard)                                                |
| Right trigger / J    | Intake                                                         |
| Left trigger / K     | Outtake (intake in reverse)                                    |
| Right bumper / Space | Hold: spin up the launcher; the windmill feeds within 50 ticks/s of the target |
| [ ]                  | Launcher target −/+ 50 ticks/s (goBILDA ships 1250; ~1750 lobs into the blue up CELL from ~1.5 m off its +y side) |
| G                    | Robot-centric / field-centric                                  |
| 1 2 3 4              | Chase, top, driver, orbit camera                               |
| O                    | Forces view (collider, centre of mass, wheel forces)           |
| R                    | Reset robot and game pieces                                    |
| H                    | Show / hide the controls panel                                 |

How the physics works and which numbers are guesses: `docs/PHYSICS_MODEL.md`. How the robot and field models are
built from CAD: `docs/samples/README.md`.

SimBot runs only on your computer: no accounts, no cloud, no telemetry.

## Development

Needs Node.js (v22.13 or newer). From the project folder in a terminal:

```powershell
npm install
```

| What                              | Command                                         | Then                                             |
| --------------------------------- | ----------------------------------------------- | ------------------------------------------------ |
| Browser (fastest for development) | `npm run dev`                                   | open http://127.0.0.1:5173                       |
| Desktop app, live reload          | `npm run dev:desktop`                           | a SimBot window opens                            |
| Desktop app, like the real thing  | `npm run start:desktop`                         | builds everything, opens the window              |
| Checks                            | `npm run typecheck`, `npm run lint`, `npm test` | all must pass                                    |
| Desktop smoke test                | `npm run smoke:desktop`                         | saves `apps/desktop/smoke-desktop.png` and quits |

Do not run `npm run dev` and `npm run dev:desktop` at the same time: both use backend port 47820.

The first desktop start downloads Electron (about 100 MB, once).

## Layout

```
apps/web          React + Three.js UI
apps/desktop      Electron shell: window + starts the backend
packages/backend  Node server on 127.0.0.1: health, WebSocket; later files, Onshape, Java
packages/protocol message types shared by everything
docs/             PLAN, ARCHITECTURE, DECISIONS, QUESTIONS, game manual and CAD
```
