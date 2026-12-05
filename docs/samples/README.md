# CAD sources

These files are kept in the folder but **not in git** (too big, and re-downloadable). See `.gitignore`.

| File | What | Source | Got |
|---|---|---|---|
| `docs/game/biobuzz/am-5850 BIOBUZZ.step` (35 MB, STEP AP242) | Official BIOBUZZ playing field, assembly `am-5850 BIOBUZZ`, Level of Detail = High Quality, 1 in tape | Onshape public doc https://cad.onshape.com/documents/a355e772e3d24813de7852ee/w/f106353168f1f92100b81259/e/95d1e1e442b4138cccaf2d73 → Export → STEP | 2026-12-05 |
| `docs/game/biobuzz/BIOBUZZ_Competition_Manual_TU12.pdf` | Competition Manual, Team Update 12 | Kanishq | 2026-12-05 |
| `docs/samples/gobilda-mecanum-starterbot-2026/3200-2627-0004.zip` (70 MB; contains a 420 MB STEP) | goBILDA FTC StarterBot with Mecanum Wheels (2026-2027), kit 3200-2627-0004 | https://www.gobilda.com/ftc-starterbot-with-mecanum-wheels-resource-guide-2026-2027/ → CAD (https://www.gobilda.com/content/step_files/3200-2627-0004.zip) | 2026-12-05 |

Redistribution: Kanishq confirmed both FIRST's field CAD and goBILDA's CAD may be redistributed (2026-12-05).

Note: the starter bot STEP is 420 MB because it models every screw and bearing. SimBot will convert it once at dev time (occt-import-js), decimate it, and keep only the small result for the app.
