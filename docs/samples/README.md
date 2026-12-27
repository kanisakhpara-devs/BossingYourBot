# CAD sources

These files are kept in the folder but **not in git** (too big, and re-downloadable). See `.gitignore`.

| File | What | Source | Got |
|---|---|---|---|
| `docs/game/biobuzz/am-5850 BIOBUZZ.step` (35 MB, STEP AP242) | Official BIOBUZZ playing field, assembly `am-5850 BIOBUZZ`, Level of Detail = High Quality, 1 in tape | Onshape public doc https://cad.onshape.com/documents/a355e772e3d24813de7852ee/w/f106353168f1f92100b81259/e/95d1e1e442b4138cccaf2d73 → Export → STEP | 2026-12-05 |
| `docs/game/biobuzz/BIOBUZZ_Competition_Manual_TU12.pdf` | Competition Manual, Team Update 12 | FIRST | 2026-12-05 |
| `docs/samples/gobilda-mecanum-starterbot-2026/3200-2627-0004.zip` (70 MB; contains a 420 MB STEP) | goBILDA FTC StarterBot with Mecanum Wheels (2026-2027), kit 3200-2627-0004 | https://www.gobilda.com/ftc-starterbot-with-mecanum-wheels-resource-guide-2026-2027/ → CAD (https://www.gobilda.com/content/step_files/3200-2627-0004.zip) | 2026-12-05 |
| `docs/samples/concept-bot-1/bot.json` (45 MB, meshes in mm) | Concept Bot 1: an example robot, real goBILDA CAD plus custom printed parts. The two REV hubs are plain stand-ins | Exported from its 3D Builds design with that tool's `--built` option. Not in the repo | 2026-12-25 |
| `docs/samples/concept-bot-2/bot.json` (21 MB, meshes in mm) | Concept Bot 2: as above. The SWYFT drive modules, wheels and REV hubs are stand-ins, with the module's shape guessed | As above | 2026-12-26 |
| `docs/samples/concept-bot-3/bot.json` (24 MB, meshes in mm) | Concept Bot 3: as above. The servos, colour sensors and REV hubs are stand-ins; the swerve modules are its own design | As above | 2026-12-26 |

Redistribution: both FIRST's field CAD and goBILDA's CAD may be redistributed (2026-12-05).

## Rebuilding the app assets

The app only needs the small files in `apps/web/public/` (committed). To rebuild them from the CAD, run from `packages/cad-import` (each `tsx` command is `npx tsx --conditions=source`, with `NODE_OPTIONS=--max-old-space-size=8192`; big outputs go to `.cache/`, which git ignores):

| Step | Command | Time |
|---|---|---|
| Field STEP → GLB | `scripts/step-to-glb.ts "<field>.step" ../../.cache/field/biobuzz-full.glb` | ~2 min |
| Field app assets (field.glb, collision.json, pieces.json) | `scripts/build-field.ts ../../.cache/field/biobuzz-full.glb ../../apps/web/public/fields/biobuzz` (`VISUAL_ERROR_MM`, `COLLISION_ERROR_MM`) | ~1 min |
| Starter Bot STEP → batches | `scripts/step-batches.ts ../../.cache/starterbot/3200-2627-0004.step ../../.cache/starterbot/b25 25` | ~3 min |
| Assemblies only (shared by every batch) | write it with `pruneStep(e, n => !assemblyNames(e).has(n))`, then step-to-glb it to `.cache/starterbot/asm-only.glb` | ~3 min |
| Each batch → GLB | `scripts/step-to-glb.ts .../b25/batch-NN.step .../b25/batch-NN.glb` (10 batches, two at a time is fine) | ~4 min each |
| Merge | `scripts/merge-glb.ts ../../.cache/starterbot/starterbot-full.glb ../../.cache/starterbot/asm-only.glb ../../.cache/starterbot/b25/batch-*.glb` | ~1 min |
| Robot app assets (robot.glb, robot.json, shell.json) | `scripts/build-sample-robot.ts ../../.cache/starterbot/starterbot-full.glb ../../apps/web/public/samples/gobilda-mecanum-starterbot` (`VISUAL_ERROR_MM`, `MIN_SIZE`, `FRONT`, `SHELL_ERROR_MM`, `SIGN_INTAKE`/`SIGN_CORNER`/`SIGN_WINDMILL`/`SIGN_LAUNCHER`) | ~2 min |
| Concept Bot 1, 2 or 3 app assets (robot.glb, robot.json) | `scripts/build-concept-bot.ts ../../docs/samples/concept-bot-1/bot.json ../../apps/web/public/samples/concept-bot-1` (`VISUAL_ERROR_MM`, `MIN_SIZE_MM`) | ~5 s |
| Concept Bot 1, 2 or 3 kit (kit.json, prints.zip, cut.zip, parts.csv) | `scripts/build-robot-kit.ts ../../docs/samples/concept-bot-1/bot.json ../../apps/web/public/samples/concept-bot-1`. How each part is made comes from `made.json` beside bot.json, and what to buy from `scripts/robot-kits.ts`. `cut/` beside bot.json holds the workshop's STEP and DXF files: after a CAD change, export them again from 3D Builds (`--step` with `--body`, and `--dxf` with the `soft_edges` lines taken out), named like the ones there. `split.json` (`--built`) holds parts drawn again in pieces for small printers | ~5 s |

Why batches: the starter bot STEP is 420 MB because it models every screw and bearing. OpenCascade (occt-import-js) silently produces meshes with no triangles when a file is too big for its 2 GB WebAssembly memory, so the robot is converted in pieces and merged.
