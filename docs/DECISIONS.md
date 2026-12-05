# Decisions log

| Date | Decision | Alternatives | Reason |
|---|---|---|---|
| 2026-12-05 | Backend runs as an Electron `utilityProcess`, same code as the dev `node` server | Backend inside Electron main | Dev and app run identical code; a backend crash does not kill the window. |
| 2026-12-05 | Physics worker connects to the backend directly over WebSocket for the Java bridge | Route through the React UI thread | Keeps 100+ Hz command/sensor traffic off the render thread. |
| 2026-12-05 | Hub-side motor loops (RUN_USING_ENCODER, RUN_TO_POSITION) run in the physics worker | Implement them in sim-sdk Java | On real hardware they run in hub firmware at the hub's rate, independent of team loop rate. |
| 2026-12-05 | Rigid-group mass properties are derived, never stored | Store them in robot.json | Cannot go stale when a part's mass is edited. |
| 2026-12-05 | Sample robot (goBILDA FTC Starter Bot, from goBILDA STEP, converted once at dev time) + drivetrain physics before Onshape import. Approved. | Brief §19 order | Earliest impressive demo; de-risks physics; Onshape needs decisions first. |
| 2026-12-05 | Start positions = live G304 validator + free placement only (Kanishq) | Presets from Figure 11-1 | The manual has no fixed positions, only rules (G304). |
| 2026-12-05 | HIVE tip = real pivot physics tuned to Kanishq's calibration table (QUESTIONS.md) | Fixed ball-count threshold | The table shows ball position matters (7.67–8.68 pollen-equivalents). |
| 2026-12-05 | Default project folder outside Documents (e.g. %LOCALAPPDATA%\SimBot\projects) | Documents\SimBot | Documents is often OneDrive-synced; caches would upload hundreds of MB. |
| 2026-12-05 | Git is local history only: no remote, never push | No git | Kanishq: "no pushing anything". |
