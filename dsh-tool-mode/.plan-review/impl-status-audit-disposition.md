# Status audit — dispositions (2026-11-22)

Audit: .plan-review/impl-status-audit.md (3 BLOCKER / 3 MAJOR / 2 MINOR).

| Finding | Disposition |
|---|---|
| B1 R24 PASS while probe NOT_RUN | FIXED: R24 status is now PARTIAL (unit + wiring); acceptance probe explicitly NOT_RUN |
| B2 R26 PASS while live acceptance NOT_RUN | FIXED: R26 status is now PARTIAL (unit + structural probe); live neutral-task acceptance NOT_RUN |
| B3 stale confinement evidence | FIXED: re-recorded 0.7.2 at BOTH verification/ptc-confinement-evidence.json and packages/dsh-tool-mode/verification/ptc-confinement-evidence.json; README cites both |
| M1 unsupported full-suite counts / contradiction | FIXED: exact 0.7.2 runs archived under verification/results/decision-model/logs/ (full-npm-test, host-suite); README cites the logs and no longer says the full run was not claimed |
| M2 missing green logs | FIXED: green/m1d-r19-margin.log, m1e-r22-margin.log, m2-r21-batch.log, m5-r24-r27-focused.log captured; status arrays updated |
| M3 stale versions | FIXED: R18 now records 2.0.0 baseline -> 2.1.0; README packaging 2.1.0; plan version note marks 0.6.0/0.7.x historical and current 0.7.2/2.1.0 |
| m1 preference-ranking core unwired | FIXED: production adoption-digest-ranking now imports `compareVerifiedOutcomes` from preference-ranking; shared comparator tests added (red first). `rankToolsByPreference` remains a tested list-level API but the module is no longer zero-caller |
| m2 R18/R20 unit-only | KEPT QUALIFIED: both stay unit-only; no acceptance promotion |

No live probe, restart, or operator review was performed. R19/R21/R22/R23/R24/R25/R26/R27 remain BLOCKED/PARTIAL exactly as stated.
