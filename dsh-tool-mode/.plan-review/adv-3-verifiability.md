# ADV-3 — verifiability / experimental-design attack (R18–R27)

Scope: plan `docs/decision-model-implementation-plan.md` (540 lines at review time; brief said 447),
requirements report `research/reports/2026-11-22-decision-model-requirements.md` (rev 2026-11-22 10:16),
E50/E45-runlog evidence, adversarial verdict, spec DEC-04/05/06/08, plus the contract source for one claim.
Read-only; no suites or model probes run. **Partial**: R24 and most of DEC-05, the E48/E49 notes and
`reviews.jsonl` were not examined (marked at the end).

Counts: **2 BLOCKER, 8 MAJOR, 4 MINOR.** Every finding quotes the plan line and the evidence.

## BLOCKER

### B1 — R22's acceptance is a set-equality claim that can only pass by tuning on the acceptance set

The plan forbids exactly what its own R22 acceptance requires:

- Plan:23 `No threshold is tuned on the acceptance set: thresholds are reviewed configuration committed before the run.`
- Plan:227-228 `the new set ... reviewed before any margin is observed`; Plan:237 `Acceptance: replay on the NEW set only`.
- Plan:232 `the must-recheck rows from the new set are exactly the tentative rows` (replay).

`tentative` is defined as `margin >= trustMargin ? 'confident' : 'tentative'` (Plan:218). Exact equality over 40
hand-labelled rows therefore holds only for the threshold value that happens to reproduce that label vector — i.e.
the threshold is fitted to the acceptance set. With Laya's near-uniform mass the pressure is worse: the plan's own
margins for binary probes are 0.0554 and 0.04 (Plan:152-153), so the threshold must sit inside a ~0.015 band to split
anything, and the split it makes is the fit.

This is the second time R22 has been re-anchored to an untestable form. The verdict records the first:
`adversarial-review-verdict.md:15-16` — *"One untestable acceptance fixed (MAJOR): R22's acceptance referenced an
"E49 greeting set" and a Laya "margin" that do not exist. Re-anchored to a new labelled decision set, to be built."*
The report moved the anchor (report:69) but kept `exactly`; the plan inherited it. Neither document specifies the
**procedure** that makes review-before-observation real: who labels, with what instructions, blinded to what, how
`must-recheck` is defined without reference to margin, in what order files are written, or how the label file is
sealed. DEC-08 states the duty (`Set thresholds in reviewed evaluation configuration before observing the held-out
outputs`), and the plan has no held-out set — the same rows are reviewed and accepted on.

Stricter test: split the built set by a committed hash (dev half for threshold fitting, held-out half for
acceptance); pre-register `trustMargin` + `trustMarginReviewedAt` before any margin is computed; accept an
inequality with a contingency table, e.g. tentative precision and recall each >= 0.8 with a stated CI, or
`P(must-recheck | tentative) >= 0.8` on >=40 held-out rows, and record the number of confident rows that were
wrong. Delete `exactly`.

### B2 — R23's acceptance can pass on tier 1 alone and is written against its own acceptance set

Plan:265 — `Acceptance: on the 6-task E50a set, tier-1 + tier-2-with-abstention route >=5/6 correctly with zero
wrong routes, before tier 3.` The plan also expects tier 2 to abstain (Plan:247-249: *"Laya's mass is near-uniform,
so tier 2 is expected to abstain on the ambiguous cases"*). If tier 2 abstains, `tier-1 + tier-2-with-abstention`
**is tier 1**, so the >=5/6 is a tier-1 measurement wearing a three-tier label. E50 is why: `E50 ...:10` —
`Laya decision_choose | 3/6 (50%) | low confidence, chose "decision_test" for a lang-count task...`

Two further defects make the number uninterpretable:

1. **Contamination.** The same six prompts are the red test (Plan:255 `the 6 E50a prompts route correctly or
   abstain`) and the acceptance set (Plan:265). Tier-1 heuristics written until that test is green are fitted to the
   acceptance set; the plan's only guard against that is the word "deterministic".
2. **No statistical floor.** Six items with zero-wrong-route is a pass/fail with no CI, on a pilot the plan itself
   calls directional (Plan:12: `E48/E49/E50b are n=2 pilots ... directional evidence, not proof`). One item is
   16.7% of the estimate.

Stricter test: record the deciding tier per row (`tier1|tier2|tier3`) in the acceptance artifact; if tier 2 decides
fewer than 2 rows, report `tier2: NOT_MEASURED` and keep R23 BLOCKED — tier-1 success cannot satisfy a three-tier
requirement. Use a held-out set (or >=12 prompts with <=1 wrong route and a Wilson interval) and state that the
tier-1 patterns were written without seeing the acceptance prompts.

## MAJOR

### M1 — R19's threshold is fitted on the six vectors it is accepted on; the replay cannot fail

Plan:146-148 — `capture the six E50a prompts' full probability vectors ... review a threshold and a coverage budget
against them`; Plan:168-170 — `Replay acceptance (unit): captured E50a probability vectors as fixtures → the three
misroutes become abstentions ... AND correct answers lost to abstention stay within the reviewed coverage budget.`
Fitting and acceptance happen on the same six points, which is the Plan:23 prohibition in the unit arm. Any
threshold between the largest correct margin and the smallest misroute margin passes; that is arithmetic, not
evidence about new calls. The "reviewed coverage budget" has no number, no derivation and no owner field (contrast
`abstainMarginReviewedAt`, Plan:141). The plan does not say whether the captured vectors are deterministic — if
the engine samples, a replay fixture is not a model result at all.

Stricter: capture >=20 prompts on a disjoint dev set, fit threshold + numeric coverage budget there, then replay
the six E50a prompts untouched once; report the coverage table (correct kept/lost) and the gate's own selective
accuracy. If the engine is stochastic, record temperature/seed or run the live arm only.

### M2 — R27's "band" has no definition, so "per-band" evidence cannot be measured

Plan:349 `a bounded shadow ledger + hooks in task-router.ts: on an ungraduated band...`; Plan:352 `Graduation per
band`; Plan:364-365 names `the greeting-nuance band` and `the trivial-factual band`. Nothing maps a task to a band:
no taxonomy, no key function, no membership record. The acceptance therefore cannot say which band a shadow row
belongs to, and two runs can disagree while both claim the paragraph. Compare the precision of R19's config keys
(Plan:141 `abstainMarginReviewedAt`) — R27 has no `graduationThresholdReviewedAt` and no threshold value.

Stricter: define band = the family emitted by tier 1 (Plan:252 `{family, tier, margin?, rationale}`), persist `band`
on every shadow row, and pin the graduation threshold as reviewed config with provenance. Acceptance names the band
key it measured, not a prose label.

### M3 — "No shadow prediction ever changed a served answer" is a universal negative asserted, not tested

Plan:366 — `no shadow prediction ever changes a served answer`; the unit test (Plan:356) checks one fake turn.
A finite probe cannot prove a universal negative; the plan's live protocol (Plan:452-453) says `shadow predictions
are recorded per band and none changes the served answer` — i.e. it observes one run and generalises.
Stricter: make the ledger record `{band, prediction, servedRoute, deterministicRoute, verifiedOutcome}` and assert
the invariant over **every** recorded row in the artifact: `servedRoute === deterministicRoute || band.graduated`.
A single mismatch fails; the probe writes the count of rows checked. That is falsifiable and cumulative.

### M4 — R26/R27's "fresh install, empty authoring store" is not reproducible, and R26's abstention may be
unsatisfiable on a genuinely fresh install

Plan:449 — `R26: fresh install with an empty authoring store`; Plan:451 — `the decision model abstains`. No DSH_HOME/
profile path, no teardown/restore of the operator's library, no statement of `adoption.autoDraft` or hostedCode gate
state, and no statement of where the reviewed R19 threshold lives. R19 says an unreviewed threshold is refused
(Plan:142-144, Plan:163 `an unreviewed threshold is refused and R19 is BLOCKED`). On a fresh install with no reviewed
config, the decision call is refused before it can abstain — the two acceptance statements collide unless the
reviewed threshold ships in the package. The plan never says it does.

Stricter: name the fresh home (`E:/tmp/dsh-exp-*`), the exact config (`autoDraft`, `hostedCode`, `abstainMargin` +
`ReviewedAt`), and whether M0's config is committed into the package or the profile; state the restore step. Define
R26's abstention as `abstained:true OR refusal-with-action`, and record which occurred.

### M5 — R21's 120 s is not a property of the path the probe measures; the receipt count is underspecified

Plan:212-214 — the probe `sends 60 yes/no judgments in ONE decision_batch call through the host and records the
top-level receipt count (must be 1) ... PASS only under the 120 s Code Mode deadline.` If the probe calls
`decision_batch` directly, the Code Mode deadline does not govern that call: a direct call with a longer host
timeout can take 200 s and still be recorded as PASS by any elapsed check that only compares to 120. The plan also
never sources the "120 s" clamp. And `top-level receipt count` is ambiguous because model_tools receipts include
nested per-call rows (the receipts surface exposes `callId` on nested rows).

Stricter: run the batch **through** `tool_mode_run` so the 120 s (or the actual configured) deadline is the one
enforced; PASS = 60 rows, 1 outer receipt, host-recorded `elapsedMs` < the deadline, on a warm second call; define
precisely which receipt family is counted and what nested rows are expected.

### M6 — R25's ground truth is reviewed after the baseline outputs are visible, so correctness is not blind

Plan:305-311 — step 1 baseline `calls stt_transcribe ... describe_image/mirage_describe/mirage_ocr ... writes
speech-vision-baseline.json with statuses and raw outputs`; step 2 `operator reviews a short expected phrase/label
set per fixture ... BEFORE the acceptance run`. "Before the acceptance run" is not before the baseline: the operator
writes the expected file after seeing raw model output, which is the classic expectation leak. Adoption (Plan:320)
is then read from the same n=2 runs that produce correctness, so the two are not independent.

Stricter: hash-commit the expected files (or have a second reviewer) **before** the baseline writes raw output;
count adoption from first-call receipts only; report adoption and correctness as separate columns with the
fixture-commit hash in the artifact.

### M7 — R22's "live probe" is the replay repeated; it adds no new observation

Plan:238 — `A live probe repeats the replay after restart.` A replay of committed fixtures on the released build is
the same unit arithmetic re-executed; it cannot detect a threshold that only separates the fixture. Compare Plan's
traceability table (Plan:489-500), which correctly separates Unit and Live columns — R22's Live entry is the
replay, so the separation is nominal. Either label it REPLAY or use prompts outside the committed set.

### M8 — R27's graduation acceptance is infeasible as a live event in the stated probe

Plan:364-366 — `the trivial-factual band graduates only after the sample floor and threshold, then routes only
confident cases`. The floor is 100 samples (Plan:352) on an ungraduated band, and the probe is a fresh install
(Plan:452). Nothing in the plan produces 100 verified outcomes in that session; the acceptance is either vacuous
(a conditional that is never exercised) or impossible. State which. Stricter: make graduation a unit-level
invariant with synthetic ledger injection, and mark the live arm `graduation: NOT_RUN` until a long-running
fixture exists.

## MINOR

1. **Mutation coverage is missing for R21–R27.** Mutation checks exist only for R18 (Plan:132), R19 (Plan:172) and
   R20 (Plan:193); §5 step 4 (Plan:399) requires one per requirement. Add at least: delete the ledger write (shadow
   test must fail), swap `margin` to `p_top1` (R22 test must fail), drop the tier-1 hint (digest test must fail).
2. **R18's "field gone" is scoped, not global.** The family scan excludes the legacy standard `decision.test`/
   `decision.score` 1.0.0 (Plan:69, Plan:76), which still declare a string confidence enum — verified at
   `packages/tool-mode-contracts/src/contracts/standard.ts:342,375`. The traceability row (Plan:491) says "field
   absence" without that qualifier; state the exclusion in the acceptance artifact.
3. **DEC-04's threshold duties are only half met.** Spec:1288 requires thresholds *"versioned and tested for
   selective accuracy/coverage"*; R19 has `abstainMarginReviewedAt` (a date) but no threshold version id and no
   selective-accuracy/coverage report in its card. Add `abstainMarginVersion` and the coverage table M1 asks for.
4. **R26's synthesized rule has no truth test.** Plan:332-333 derives `Rule: ...` from the output schema, and the
   only test is that the clause renders verbatim (Plan:481-485). A false synthesized rule would render faithfully.
   Add a test that the rule is evaluated against the fixture output (e.g. `sum(counts) === total` holds) before it
   is rendered.

## Attempted attacks that failed (the plan held)

- **DEC-04 quote is real.** Plan:102-103 quotes *"Disabling a confidence field is better than mislabeling it"*; the
  sentence is verbatim at spec:1288. Not fabricated.
- **D1's technical-audit claim is accurate.** Plan:67 says the standard 1.0.0 `decision.choose`/`test` declare a
  STRING enum confidence, not a number; verified at `standard.ts:342` (`confidence: { type: 'string', enum: [...] }`)
  and `:375`. The reconciliation in O8 is not hand-waving.
- **E50 is reported honestly.** Plan:36 says `Laya routing 3/6`; the source says `Laya decision_choose | 3/6 (50%)`
  (`2026-11-22-e50...md:10`) and both documents call on-device routing falsified/too weak. No inflation.
- **Runlog figures are real and the margin arithmetic is right.** `runlog.jsonl:197` has 0.5277/0.5252/0.52;
  |2*0.5277-1| = 0.0554 and |2*0.52-1| = 0.04, matching Plan:152-153, and the plan explicitly retracts the earlier
  "0.05 would pass the wrong one" claim.
- **Replay and live are separated in the traceability table** (Plan:489-500) — the conflation in M7 is limited to
  R22's live arm, not the plan-wide framing.
- **The plan refuses JEV's 0.10** (Plan:150-156, O7 at Plan:516-519), consistent with spec:1288's "no universal
  magic confidence constant". This is the strongest part of the plan's calibration honesty.

## Not examined (time-boxed)

- R24 (preference ranking) card and its tests.
- E48/E49 source notes beyond the clause strings quoted in the plan; `reviews.jsonl`; the prior-art report's
  JEV/RouteLLM details; the cold-start design document body.
- Spec DEC-05 in full, and the baseline claims (listener PID 2392, installed 0.5.119) were not re-derived from the
  running host — plan:388-391 records them as observed-in-session, and this review did not restart or probe.
- R25 fixture existence: a Test-Path check was attempted and its output was not captured; treat "verified present"
  (Plan:301) as unverified by me.
