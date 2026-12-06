# SimBot

A free Windows desktop simulator for FIRST Tech Challenge robots, by BossBotix (FTC #33829).
Status: **Milestone 3 in progress (mechanisms)**. You can drive the goBILDA Starter Bot (mecanum) around the BIOBUZZ
field with a gamepad or the keyboard, pick up POLLEN with its intake and shoot them with its launcher, using goBILDA's
own TeleOp controls. It starts with 4 pre-loaded POLLEN in its hopper (G304). HIVEs tip when enough game pieces land in the up CELL (R resets them). No scoring, match timer or team code yet.

## Controls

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
| O                    | Debug overlays (collider, centre of mass, wheel forces)        |
| R                    | Reset robot and game pieces                                    |
| H                    | Show / hide the controls panel                                 |

How the physics works and which numbers are guesses: `docs/PHYSICS_MODEL.md`. How the robot and field models are
built from CAD: `docs/samples/README.md`.

Local only: no accounts, no cloud, no telemetry, no network calls. The code lives on this PC only and is never pushed anywhere.

## Run it

Needs Node.js (v22 or newer). From `C:\GitHub\simbot` in a terminal:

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
