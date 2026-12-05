# SimBot

A free Windows desktop simulator for FIRST Tech Challenge robots, by BossBotix (FTC #33829).
Status: **Milestone 1 (skeleton)**. It opens an app that shows an empty FTC field floor. Nothing to drive yet.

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
