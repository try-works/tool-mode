# Decision-model operator review package (R18–R27)

> **APPLIED 2026-12-20** — operator `erik`, reviewedAt `2026-12-20T22:58:02.683Z`:
> abstainMargin 0.9, trustMargin 0.9, coverageBudget 7; graduationThreshold 0.9; R22 and
> task-shape fixtures approved (`blind: true`); R25 baseline-only (acceptance stays
> BLOCKED — no expected files). Record: `verification/results/decision-model/operator-review-2026-12-20.json`.
> Outcomes: the thresholds loader returns reviewed; the R22/R19 replays are still BLOCKED
> (`R22_NO_CAPTURED_VECTORS` / `R19_NO_CAPTURED_VECTORS`); the gate is active at 0.9.
> Follow-up 2026-12-21: R22 held-out replay was run with vectors captured from `cavi-ai/laya-MLX-8bit` on
 > macOS → REPLAYED, acceptance NOT met. Capture iterated to the runtime-faithful question shape (state = prompt):
 > dev 15/20, heldout 14/20; at trustMargin 0.9 toleranceExceeded (10/10 trust tentative).
 > trustMargin re-optimized on the DEV-only sweep: 0.9 → 0.54 (trustMarginReviewedAt 2026-12-20T23:16:48.000Z).
 > At 0.54 the held-out replay: tentativeContainsMustRecheck FALSE, toleranceExceeded TRUE (6/10 vs 2),
 > confidentCorrect 4/4 — acceptance still NOT met. R19 task-shape replay is still BLOCKED.
>

State: 2026-11-23, host 0.7.6 is running. To review without editing files, open
`verification/results/decision-model/review-form.html`, fill it, and paste the generated
JSON into chat. A row-by-row extraction of every draft fixture is in
`verification/results/decision-model/review-digest.md`. This page lists exactly what a
HUMAN must review. Do not mark a file reviewed without the check named
here; an unreviewed file keeps its requirement BLOCKED by design.

## Already closed without operator review

- **R21 PASS**: one live `decision_batch` call, 60 ordered rows, 14.687 s, empty-prompt
  failure arm refused with zero rows. (Snapshot probe remains BLOCKED on the
  prepared-assets cache; that is a harness limitation, not a batch failure.)
- **R24 PASS (seeded)**: `scripts/probe-preference-ranking.mjs` records 10 uses/90%
  verified vs 100 uses/0 verified through the real store; the verified-rate row ranks
  first, both rows stay listed, and the cheapest route is present. The live-host
  `record-verification` action is not exercised.
- **R26 prompt bug fixed**: the first-turn digest is now a system message, not a fake
  user turn; red/green logs are in `red/r26-digest-system-role.log` and
  `green/r26-digest-system-role.log`. The live fresh-install acceptance is still NOT_RUN.

## 1. R19 — reviewed abstain/trust thresholds

File: `packages/extension-laya/config/decision-thresholds.json`

Current state (by design, fails closed):

```json
{ "abstainMargin": null, "abstainMarginReviewedAt": null,
  "trustMargin": null, "trustMarginReviewedAt": null,
  "coverageBudget": null, "status": "proposed" }
```

Reviewer must:

1. Read `verification/results/decision-model/R19.json` and the dev replay/evaluation
   procedure it names.
2. Fit `abstainMargin`, `trustMargin` and `coverageBudget` on the DEV set only
   (`verification/fixtures/decision-model/r22/dev.json`, still draft-unreviewed).
3. Set both `*ReviewedAt` timestamps and `status: "reviewed"`.
4. Re-run the R19 focused/replay tests and `npm run verification`.

Do not copy a held-out result into the config.

## 2. R22 — blind fixtures

Files:

- `verification/fixtures/decision-model/r22/dev.json`
- `verification/fixtures/decision-model/r22/heldout.json`

Current: `status: "draft-unreviewed"`, `reviewedAt: null`, `reviewer: null`,
`blind: null`.

Reviewer must capture the vectors/answers, set `reviewedAt`, `reviewer`,
`blind: true`, and keep labels unchanged. The held-out file must not be used to fit
thresholds.

## 3. R23 — task-shape pattern file

File: `packages/dsh-tool-mode/config/task-shape-patterns.json`

Current: `version: 0`, `reviewedAt: null`, `status: "proposed"`.

Reviewer must check each rule's cues/negatives against the pre-registered dev prompts,
set `version >= 1`, `reviewedAt`, and `status: "reviewed"`. The tier-2 E50a
measurement then becomes runnable.

## 4. R25 — blind speech/vision ground truth

Files to author (none exist yet, by design):

- `verification/fixtures/decision-model/*.expected.json`

Reviewer must write the expected text/labels from the SOURCE fixtures, blind to
`speech-vision-baseline.json`: `reviewedAt`, `reviewer`, `blind: true`, expected
content. Then run:

```
node scripts/probe-speech-vision.mjs
node scripts/compare-speech-vision.mjs --min-overlap <reviewed bar>
```

No expected file, or a non-PASS baseline, leaves R25 BLOCKED; the comparison never
supplies its own threshold.

## 5. R27 — shadow graduation

File: `packages/extension-laya/config/shadow-graduation.json`

Current: `status: "proposed"`, `graduationThreshold: null`,
`graduationThresholdReviewedAt: null`, `minRuleVerifiedSamples: 100`.

Reviewer must set the graduation threshold and its reviewed timestamp, and confirm the
minimum rule-verified sample count. Caller-reported rows alone cannot graduate a band.
Then enable `adoption.shadow`, call a decision tool, and record the live shadow probe
(expect `shadow:true`, null answer, solver route). Rule-verified live rows remain
unavailable until a machine-check channel exists.

## 6. After the 0.7.6 restart

Verify a new session contains the tool catalog as context, NOT as a user message. Then
re-run:

```
npm test
npm run verify:release
```

`verify:release` is expected to exit 1 on the eight pre-existing external requirements
(TypeSafe Jev key, human licence/permission records, licensed corpora, live harness),
not on R18–R27 code.
