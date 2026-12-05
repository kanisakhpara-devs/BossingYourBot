# Decisions log

| Date | Decision | Alternatives | Reason |
|---|---|---|---|
| 2026-12-05 | Backend runs as an Electron `utilityProcess`, same code as the dev `node` server | Backend inside Electron main | Dev and app run identical code; a backend crash does not kill the window. |
| 2026-12-05 | Physics worker connects to the backend directly over WebSocket for the Java bridge | Route through the React UI thread | Keeps 100+ Hz command/sensor traffic off the render thread. |
| 2026-12-05 | Hub-side motor loops (RUN_USING_ENCODER, RUN_TO_POSITION) run in the physics worker | Implement them in sim-sdk Java | On real hardware they run in hub firmware at the hub's rate, independent of team loop rate. |
| 2026-12-05 | Rigid-group mass properties are derived, never stored | Store them in robot.json | Cannot go stale when a part's mass is edited. |
| 2026-12-05 | Proposed: sample robot + drivetrain physics before Onshape import (pending Kanishq's OK) | Brief §19 order | Earliest impressive demo; de-risks physics; Onshape needs decisions first. |
| 2026-12-05 | Start positions = Figure 11-1 presets + live G304 validator | Fixed "official" positions | The manual has no fixed positions, only rules (G304). |
