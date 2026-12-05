# Answered questions (2026-12-05)

| # | Question | Kanishq's answer |
|---|---|---|
| 1 | Build order | Sample robot first, and it is the **goBILDA FTC Starter Bot** from goBILDA's real CAD (not hand-made). |
| 2 | Start positions | **Rule checker only** (G304 validator + free placement with snapping). No presets. |
| 3 | Human player NECTAR | **Automatic only**, per the rules (1 per TIP; all remaining at 1:00). |
| 4 | HIVE tip threshold | Calibration table below. |
| 5 | goBILDA CAD licence | Redistribution allowed. |
| 6 | Field CAD | Official Onshape doc: https://cad.onshape.com/documents/a355e772e3d24813de7852ee/w/f106353168f1f92100b81259/e/95d1e1e442b4138cccaf2d73 — distribution allowed. Exported as STEP into `docs/game/biobuzz/`. |
| 7 | Git | Local only. **Never push, never create a remote, never publish or ship anything.** Code lives in `C:\GitHub\simbot`. |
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
