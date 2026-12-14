# Decision-model requirement status (R18–R27)

Statuses describe the WORKING TREE, not a release. Review disposition: `.plan-review/impl-adv-disposition.md`.

| Req | Status | Summary |
|---|---|---|
| R18 | PASS unit (local 2.1.0) / out-of-scope (standard-JEV) | local field removal + additive shadow marker verified; standard/JEV deliberately stay 1.0.0 by the M0 inventory |
| R19 | BLOCKED (live acceptance) | reviewed-threshold loader + gate + `abstainMargin` echo + replay/coverage harness implemented; committed config PROPOSED, so the gate and the real replay stay BLOCKED by design |
| R20 | PASS unit | scope gate now covers arithmetic equations, ISO dates and polite generation; greeting/thanks narrowed so a "thank you note" bounded judgment stays in scope |
| R21 | PASS (live) | 60 items in ONE live `decision_batch` call: 60 ordered rows, all with numeric margin, 14.687 s (<120 s); empty-prompt failure arm refused with zero rows. The snapshot probe harness is BLOCKED on the prepared-asset cache (recorded in `decision-batch-probe.json`), not on batch behavior |
| R22 | BLOCKED (acceptance) | margin/reliability + blind replay implemented; fixtures draft-unreviewed. Draft replay: 35% base, 45% semantic labels (2.1.2), **65% / trust 7/10 with typed-decisions 2.2.0**; still no reliable trust gate |
| R23 | PARTIAL (unit) / BLOCKED (acceptance) | tiered router + digest replace implemented (11 focused tests); pattern file PROPOSED, tier-2 E50a gate not run |
| R24 | PASS (seeded) | seeded probe records 10 uses/90% verified vs 100 uses/0 verified through the real store: the verified-rate row ranks first, both rows remain, cheapest route present. Live-host record-verification path not exercised |
| R26 | PARTIAL (unit + structural probe) | cold-start digest/registry/ranking; function-level probe PASS, but the plan's live fresh-install neutral-task acceptance (prompt-embedded digest + auto-keep) is NOT_RUN |
| R27 | PARTIAL (served path + caller-reported rows) | contracts 2.1.0; withholding + schema guard; ledger/graduation/router hooks; caller-reported outcome action writes scoped rows; rule-verified rows and live probe NOT_RUN |
| R25 | BLOCKED (live) | probe: 0 calls (voz/mirage owned by the live host, harness-vision absent from the temp store); blind comparison CLI implemented and correctly BLOCKED (baseline BLOCKED, no expected files) |

## Release state (updated 2026-11-23)

- Published: **@try-works/extension-laya@2.2.0** (typed-decisions checkpoint), **@try-works/tool-mode-recipes@0.1.1**, **@try-works/dsh-tool-mode@0.7.5**, and **0.7.6**; 2.1.1/2.1.2 superseded. npm user `try-working`; integrities in `release-install.json`.
- Host **0.7.6 installed and RUNNING** (PID 18652, started 22:24; bundled deps verified; profile dependency 0.7.6; backup 0.7.5). The installed lib contains `createSystemMessage(text)` for the digest.
- **Laya 2.1.0 ACTIVE** under 0.7.6 (ownerPid 18652), all seven decision tools including `decision_batch`; `decision_test` contract 2.1.0. **2.1.1 is installed but inactive pending a restart.**
- **Checkpoint finding:** the bundled multilingual base is near chance zero-shot (0.342 vs 0.461 majority); upstream's fine-tuned `laya-typed-decisions` reaches 0.766 but is not exported here. See `docs/tool-mode/LAYA-UPSTREAM-QUALITY.md`.
- **Prompt-injection fix:** the first-turn R26 digest was appended as a user message, so new sessions showed a fabricated user turn. It is now a **system** message (red/green logs under `red/r26-digest-system-role.log` and `green/r26-digest-system-role.log`).
- **Update path implemented:** `availableVersion`/`updateAvailable` in the extension state, update buttons in both extension and unified-model rows, and an `update` lifecycle action (deactivate → install → prepare → re-activate). The model row now also shows `installed vX`. Backend + focused tests pass; the UI bundle is regenerated.
- **Live probes: R21 PASS** (60 rows in 14.687 s on 0.7.5 with atomic failure arm; rerun on 0.7.6: 60 rows in 10.960 s). R19/R22/R23/R25/R26/R27 remain BLOCKED/PARTIAL on reviewed configs, pattern files and blind fixtures.

## Gate evidence (2026-11-23, working tree)

- Full `npm test` (all packages, 0.7.6 tree): **4230 pass / 0 fail / 25 skipped** (4255 tests).
- Host typecheck: exit 0. `build:host` and `npm run verification`: exit 0.
- Confinement evidence re-recorded for tool-mode **0.7.6** at BOTH
  `verification/ptc-confinement-evidence.json` and
  `packages/dsh-tool-mode/verification/ptc-confinement-evidence.json`; `npm run verification` regenerated.
- Release gate: **309 of 317 PASS**, 8 blocked on pre-existing external requirements; exits 1 by design.
- Packaging: extension-laya **2.1.0** (package = manifest), both packages ship `config/`; host 0.7.6 ships bundled runtime deps.
- Focused M4/M5/R19 suites are green with captured logs in `green/` (R19/R22 margin, R21 batch, R24/R26/R27
  focused). R24's seeded acceptance passed; its live-host `record-verification` action is still unexercised.
- Not claimed: any operator-reviewed threshold/fixture, R24 live-host acceptance, R26 live fresh-install
  acceptance, R25/R27 live probes, or rule-verified shadow graduation.

Red logs: `red/`; green re-runs: `green/`; baseline: `baseline.json`.
