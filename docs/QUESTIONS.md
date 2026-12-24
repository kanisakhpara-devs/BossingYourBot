# Answered questions (2026-12-05)

| # | Question | Kanishq's answer |
|---|---|---|
| 1 | Build order | Sample robot first, and it is the **goBILDA FTC Starter Bot** from goBILDA's real CAD (not hand-made). |
| 2 | Start positions | **Rule checker only** (G304 validator + free placement with snapping). No presets. |
| 3 | Human player NECTAR | **Automatic only**, per the rules (1 per TIP; all remaining at 1:00). |
| 4 | HIVE tip threshold | Calibration table below. |
| 5 | goBILDA CAD licence | Redistribution allowed. |
| 6 | Field CAD | Official Onshape doc: https://cad.onshape.com/documents/a355e772e3d24813de7852ee/w/f106353168f1f92100b81259/e/95d1e1e442b4138cccaf2d73 — distribution allowed. Exported as STEP into `docs/game/biobuzz/`. |
| 7 | Git | Local only. **Never push, never create a remote, never publish or ship anything.** Code lives in `C:\GitHub\BossingYourBot`. **Superseded 2026-12-24:** the repo is now on GitHub (kanisakhpara-devs/BossingYourBot). |
| 8 | SDK / library versions | Latest FTC SDK and latest Pedro Pathing (and Road Runner 1.0). |
| 9 | Default theme | **BossBotix** (green and gold). |
| 10 | Java bridge (ARCHITECTURE §5) | **Approved**: hub-side motor loops run in the physics worker. |
| 11 | Onshape OAuth app | Kanishq registers it when I give click-by-click steps in Milestone 3. |
| 12 | Storage | Never store anything under Documents (OneDrive). Default project folder outside OneDrive. |

## HIVE tip calibration (from Kanishq)

Combinations that just tip a HIVE:

| NECTAR | POLLEN | Note |
|---|---|---|
| 0 | 8 | minimum all-pollen tip; 7 pollen stays up |
| 1 | 6 | ≈ 7.67 pollen-equivalents |
| 2 | 5 | ≈ 8.34 pollen-equivalents |
| 3 | 3 | confirmed calibration threshold; 3 nectar + 2 pollen stays up |
| 4 | 2 | ≈ 8.68 pollen-equivalents |
| 5 | 0 | minimum all-nectar tip; ≈ 8.35 pollen-equivalents |

Implied: 1 NECTAR ≈ 1.67 POLLEN by tipping effect. The thresholds are not a single constant in pollen-equivalents (7.67 to 8.68), so ball position in the CELL matters. Model: real HIVE revolute joint with CAD masses, balls as rigid bodies resting in the CELL, damper as a stop; tune masses/friction until every row above tips and the "stays up" cases don't. These six rows become a regression test.

## Open questions (2026-12-06, mechanisms)

| # | Question | Why it matters |
|---|---|---|
| 13 | What does one POLLEN weigh, and what is its diameter with calipers? (The manual says ≈ 2.8 in; the sim uses 7.1 cm and 50 g.) | Shot speed and the windmill-to-launcher handoff depend on both. |
| 14 | On the real Starter Bot, how big is the gap between the launcher wheel and the curved plate (ramp G) under it? | The sim needs a 2 mm squeeze there to launch; CAD gives none. |
| 15 | How far and how high does the real robot shoot at 1250 ticks/s? | To tune squeeze and friction; the sim throws about 5 m/s, 1.1 m high, landing ~1.7 m behind. |
| 16 | The CAD shows a 312 RPM (0019) motor on the launcher, but the kit includes the 1:1 conversion kit (5105-0208-0019) and goBILDA's code expects ~2700 RPM. The sim uses 6000 RPM 1:1. Confirm? | Launcher speed. |
| 17 | goBILDA's example adds 0.5 to the intake while feeding, but after the intake's setPower calls, so it never reaches the motors. Does your team code fix that? | The sim matches the example as written. |
| 18 | Can the real Starter Bot at 1250 ticks/s put a POLLEN into a HIVE CELL? From how far? | In the sim it peaks ~1.1 m; it needs ~1700 to clear the CELLs. If the real one scores at 1250, the ball is lighter than 50 g (Q13) or the wheel heavier. |
