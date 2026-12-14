# ADV-3 — TDD / evidence-integrity audit (M1 + partial M2)

Scope: `verification/results/decision-model/red/m1a..m1e`, `m2-r21-batch.log`; the tests they name;
the out-of-scope test edits; status honesty. Read-only except this file. No full suite run. Focused
tests were run (allowed) to verify current green. Counts: **2 BLOCKER, 4 MAJOR, 3 MINOR.**

## Current green (re-measured by me, 2026-11-22)

```
npx tsx --test <each file>   all exit 0, no skips:
  describe-extension-contract.test.ts        2/2
  extension-laya decision-v2-contract.test.ts 2/2
  decision-scope.test.ts                     5/5
  decision-margin-abstention.test.ts        11/11
  decision-batch.test.ts                     6/6
  skipped 0, todo 0 in every file; no .skip/.only/todo( in the decision tests
```

## BLOCKER

### B1 — R18 is false on the standard/JEV surface: `decision.choose` is still 1.0.0 WITH a confidence field

Plan §2 D2 (plan:74-77) requires `decision.choose` 1.0.0 -> 2.0.0 "and the JEV adapter move together";
O2 (plan:506-507) confirms it; the plan's own anchor for the claim is that the field is gone.

Evidence in the checkout:

- `packages/tool-mode-contracts/src/contracts/standard.ts:324-348` — `decision.choose` is still
  `version: '1.0.0'`, declares `confidence: { type: 'string', enum: ['confident','likely','tentative'] }`,
  required list `['chosen','confidence','reason']`, `scoreKind: 'vendor-reported-confidence'`.
- `packages/dsh-tool-mode/src/jev.ts:14` — `export const JEV_CONVERSION_VERSION = '1.0.0'` (plan:115-116
  requires 2.0.0).
- `packages/extension-laya/src/index.ts:457-462` — the standard path still calls
  `standardChooseFromNative(..., Number(answer.confidence ?? answer.answer_confidence ?? 0))`, i.e. it
  still consumes a confidence number and returns the 1.0.0 shape.

So the extension-local v2 tests pass while the standard tool `decision_choose` (and JEV conversion) still
emit and consume `confidence`. M1 as recorded is therefore not R18(b) across the surfaces the plan names.

Exact fix: bump `decision.choose` to 2.0.0 (`{chosen: integer|null, abstained: boolean, scope, margin, reason}`,
no `confidence`), bump `JEV_CONVERSION_VERSION` to 2.0.0, update `jev.ts`/`standardChooseFromNative` and the
jev tests, and make the v2 family-scan test cover standard choose v2. If this is deliberately deferred, record
R18 as PARTIAL with the standard surface named and reopen O2 — do not record R18 as done.

### B2 — R19 is UNGATED in production: a PROPOSED config silently yields an answer

Plan R19 (plan:140-144) and its red test (plan:163) say an unreviewed threshold must be refused /
BLOCKED, never silently ungated. The invoke path does the opposite:

- `packages/extension-laya/src/index.ts:478-480` (test), `:505-507` (score), `:531-532` (choose):
  `const gated = thresholdsOutcome.status === 'reviewed' ? applyMarginGate(payload, ...) : payload`

The committed config is `status: 'proposed'` with null margins
(`packages/extension-laya/config/decision-thresholds.json`), so **every live decision returns `payload`
with `abstained:false`, no gate, no margin**. The requirement's failure mode — a quiet ungated answer —
is exactly what ships.

Why the tests do not catch it: the focused file tests the LOADER refusal and `applyMarginGate` in isolation,
plus a provider-inspection status; it never drives `invoke` with the committed PROPOSED config and asserts no
answer. This is the named "passes while the requirement fails" test:
`decision-margin-abstention.test.ts` — `refuses the committed PROPOSED config with a named error`.

Exact fix: in the three branches, when `status !== 'reviewed'` return a blocked payload (`abstained:true`,
`chosen:null`/`answer:null`, `scope:'gate-unreviewed'`, margin null) or throw the loader's named error; add an
invoke-level test that loads the committed config and asserts `abstained === true` (not just the loader's
refusal).

## MAJOR

### M1 — No per-requirement status artifacts exist, so status honesty cannot be audited

Plan:426-428 requires `verification/results/decision-model/<id>.json` (`{requirement, tests, status,
evidence, recordedAt}`) and a README summary. The directory contains only `baseline.json` and the seven
`red/*.log` files (globbed). R19 BLOCKED and R22 BLOCKED exist only as prose in log headers; **R21 PARTIAL
is recorded nowhere**. Fix: write `R18.json`..`R22.json` with the real statuses (R18: PARTIAL or FAIL until
B1 is closed; R19: BLOCKED on the proposed config; R20: PASS with tests; R21: PARTIAL, no live probe; R22:
BLOCKED, draft-unreviewed fixtures) plus `README.md`.

### M2 — The red->green chain is claim-only: no green run is recorded after restore

All six logs record the RED and a mutation result, then state "restored ... focused suite green again" without
a captured run. I re-ran them (all green, counts above), but the artifact does not carry the green step the
plan's TDD protocol (plan:396-399) requires. Fix: append a `GREEN` block with command + pass/fail counts to
each log (or a `green/` directory), recorded at the time it was measured.

### M3 — R21 looks done while its live arm does not exist

Plan R21 (plan:211-214) requires NEW `scripts/probe-decision-batch.mjs`; "a missing script/row count is
BLOCKED, not PASS". `scripts/*decision*` glob returns nothing. Yet `decision-batch.test.ts` passes 6/6 and
`tool-mode.extension.json` carries `decision_batch`, so the surface reads as complete. Fix: add the probe and
record R21 as PARTIAL/BLOCKED (unit green, live NOT_RUN) until it runs post-restart.

### M4 — M1a has no mutation and no post-fix evidence

`m1a-describe-attribution.log` ends with "Expected after the fix" — no recorded green and no mutation check
(plan §5 step 4 requires one per requirement; m1b..m2 each have one). The current test passes 2/2, but the
fix's own falsification step is missing. Fix: mutate `discovery-control.ts` back to the host-map-first order and
record the red, then restore.

## MINOR

1. **Out-of-scope test edits are additive, not weakening — but undocumented.**
   `packages/extension-laya/tests/laya-decision.test.ts:128-135` and `typed-decision.test.ts:51-77` add
   `decision_batch` to exact `deepEqual` lists and bump `implementations.length` 6->7. Assertions are not
   weakened (still exact lists), but the edits belong to M2 and no log records them. Add a line to m2.
2. **m2's mutation only fails the schema-cap test.** The 100->1000 change catches `the input schema refuses
   >100 items`; there is no mutation for the atomic/no-partial-rows path. Add one (drop a bad row instead of
   failing the call -> the atomicity test must go red).
3. **`standard-real.test.ts` was not modified** (git diff empty) — good — but the plan's v2 family scan
   (plan:126-128) does not cover the standard choose contract, so B1 would stay invisible. Extend the scan to
   standard `decision.choose`.

## Attacks that failed (the evidence held)

- **No skipped/weakened tests.** `.skip/.only/todo(` scan across the decision tests and describe test: none;
  every reported count is real and matches the logs (2, 2, 5, 11, 6).
- **Out-of-scope diffs do not weaken assertions.** Both edits only extend exact expected lists and lengths;
  no assertion was deleted or relaxed. The standard-real.test.ts was untouched.
- **Mutation claims are plausible from the source diff.** Re-adding confidence fails the v2 schema test;
  disabling scope withholding fails 2; gate disable fails 2; always-'confident' fails 2; batch limit 1000
  fails 1. I did not re-run them (cheap to do: same commands), but each failure is consistent with the code
  I read, and the current green run confirms the restored state.
- **R22 status is honest where it exists.** Fixtures carry `reviewStatus: 'draft-unreviewed'` and nothing
  sets `reviewedAt` (`verification/fixtures/decision-model/README.md:18,79`), and the replay test asserts
  BLOCKED rather than passing.
- **No fabricated PASS.** No artifact claims a full `npm test` pass; indeed no status artifact exists at all
  (that absence is M1, not a fabrication).
- **R19 loader refusal is real** (`src/decision-thresholds.ts:4-7` documents and refuses proposed/null
  provenance); the defect is only that `index.ts` ignores the blocked outcome (B2).

## Not examined

- Full `npm test` (prohibited by the task); no host/integration suite was run.
- R20 boundary content beyond its tests; describe-attribution internals beyond the red log's cited
  `discovery-control.ts:166`.
- R23-R27 (not implemented by design; not treated as defects).
