# Decision-model (R18–R27) operator handoff

State: 2026-11-23. Code and releases are complete; ONLY the operator-gated acceptance steps remain.
The operator has restarted the host and enabled extension-laya 2.1.0; R21's live 60-item probe PASSED. The agent never restarts the host.

## What is already done

- Published: `@try-works/extension-laya@2.1.0`, `@try-works/tool-mode-recipes@0.1.1`, and `@try-works/dsh-tool-mode@0.7.6`
  (0.7.6 fixes the R26 digest being appended as a fake user turn).
- Host 0.7.6 is **installed from the registry and RUNNING** (PID 18652, started 22:24; profile dependency 0.7.6; previous dir backed up as `.bak-0.7.5`).
- Extension 2.1.0 is **installed and ACTIVE** (store records 1.0.1–1.0.3 plus 2.1.0; 49 tools registered, including all seven extension decision tools and the three host decision tools).
- Full `npm test` (0.7.5 tree + digest fix): **4230 pass, 0 fail, 25 skipped**; host suite green; confinement evidence re-recorded for 0.7.6.

## 1. Operator review (agent cannot do this)

The exact fields, current values and checks are in
`docs/decision-model-operator-review-package.md`. In short, edit and sign these
committed files, then re-run `npm run verification`:

- `packages/extension-laya/config/decision-thresholds.json` — set `status:"reviewed"`,
  `abstainMargin`/`trustMargin`/coverage values, and both `*ReviewedAt` timestamps.
- `packages/extension-laya/config/shadow-graduation.json` — set `status:"reviewed"`,
  `graduationThreshold` and `graduationThresholdReviewedAt`.
- `packages/dsh-tool-mode/config/task-shape-patterns.json` — set `status:"reviewed"`, `version >= 1`, `reviewedAt`.
- `verification/fixtures/decision-model/r22/{dev,heldout}.json` — add `reviewedAt`, `reviewer`, `blind:true`
  and captured vectors/answers; keep the files' labels unchanged.
- `verification/fixtures/decision-model/task-shape.{dev,heldout}.json` — same provenance + captured rows.
- R25: write `verification/fixtures/decision-model/*.expected.json` blind (reviewedAt, reviewer, blind:true,
  expected text/lines) BEFORE opening `speech-vision-baseline.json`.

Do not mark files reviewed without the corresponding human check; an unreviewed file keeps R19/R22/R23/R25/R27 BLOCKED by design.

## 2. Restart the host (operator only)

The agent must not restart it. Boot the web profile again (same command used normally for this GUI), e.g.
`node --import tsx/esm apps/cli/src/bin.ts web --no-open` from the DSH checkout, detached; verify the new PID
and `http://127.0.0.1:3080`. This loads **0.7.6**, whose only behavior change is that the first-turn digest is
now a system message rather than a fake user turn.

## 3. Extension-laya 2.1.0 (DONE)

2.1.0 is installed and **active**; the decision tools advertise contracts 2.1.0
(`decision_test`/`decision_choose_local`/`decision_score`) and batch 1.1.0 (`decision_batch`). Nothing further
to install unless a newer version is published.

## 4. Live probes (record PASS/FAIL/BLOCKED honestly)

- R19/R22: reviewed config + replay `evaluateR19Replay`/`evaluateR22Replay` over reviewed+blind fixtures;
  expect a real REPLAYED verdict, not BLOCKED.
- R21: **PASS (live)**: one 60-item `decision_batch` call returned 60 ordered rows in 14.687 s; the empty-prompt
  failure arm was refused with zero rows. The snapshot probe remains BLOCKED on the shared asset cache; see
  `verification/results/decision-model/R21.json`.
- R23: tier-1 hint with the reviewed pattern file; tier-2 E50a measurement.
- R25: `node scripts/probe-speech-vision.mjs` then
  `node scripts/compare-speech-vision.mjs --min-overlap <reviewed bar>`; expected files must be blind.
- R26: prompt-embedded structural digest on a fresh profile (catalog + hint + "no usage yet", one directive).
  The first-turn injection bug is fixed (system message); after the restart, a new session must show no fake user turn.
- R27: enable `adoption.shadow`, call a decision tool, assert `shadow:true`/null answer and that the served
  answer came from the solver; record a caller-reported outcome via `record-shadow-outcome`. Rule-verified rows
  still need the machine-check channel; do not claim graduation.

## 5. Final gates

`npm run verify:release`, `npm test`, and archive outputs under `verification/results/decision-model/`.
The release gate currently exits 1 on eight **pre-existing external** requirements (TypeSafe Jev key, human
license/permission records, licensed corpora, live harness), not on R18–R27 code.
