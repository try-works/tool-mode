# Requirements-coverage audit — decision-model plan (R18–R25)

**Target:** `docs/decision-model-implementation-plan.md` at `D:\DEV\tool-mode\dsh-tool-mode`
(391 lines; status PLAN, not started). **Audit basis:** the requirements report
`2026-11-22-decision-model-requirements.md` (R18–R25), prior-art report, E48/E49/E50 notes,
E40 note, the linked `runlog.jsonl` entries, and spec DEC-04/05/06/08. I read the full plan;
I did not edit it or any other file. No live model run is claimed in this audit.

**Bottom line:** 5 MUST-FIX, 6 SHOULD-FIX. The plan is evidence-aware and explicitly disclaims
measured results, but it does not yet cover R22 and R23 as written, and R19 cannot reach its
P0 acceptance with the plan's current threshold/fixture state. R20 and R25 plan coverage are
sound; R18/R21/R24 are close but need the listed corrections.

## 1. MUST-FIX

### MF-1 (R22) — the acceptance fixture is the set R22 explicitly forbids

- **Plan:** `docs/decision-model-implementation-plan.md:186` — "Acceptance: replay on the
  E49 greeting fixture; live probe repeats it." The same choice appears at :322 ("R22 (E49):
  greeting set") and in traceability at :368 ("E49 replay").
- **Requirement violated:** `2026-11-22-decision-model-requirements.md:69` — "On a NEW
  labelled decision set (not E49, which is the language set with a binary flag), the
  low-margin rows are exactly the rows the solver must re-check... The set and margin
  definition must be specified before this is testable."
- **Why it is not acceptable:** E49 is the artifact reliability flag on a language set, not
  a per-decision margin. The plan itself says this at :176-178 ("E40/E49 measured the flag's
  value on the ARTIFACT's reliability ... not on Laya's raw mass") and then still uses E49
  for R22 acceptance. The R22 acceptance is therefore untestable in the form written (the
  adversarial review ledger already flags exactly this: `reviews.jsonl:3`, "R22 acceptance
  untestable as written (calls E49 a 'greeting set' and a binary reliability flag a
  'margin')").
- **Exact correction:** define a NEW labelled decision set before M1, specify the margin
  definition and how low/high-margin rows are labelled, and make R22's acceptance replay run
  on that set. Keep E49 only as a separate regression test for the artifact reliability flag.

### MF-2 (R23) — the plan replaces the required three-tier router with an unapproved design

- **Plan:** `:190-202` — "Correction from the linked evidence (E50a): Laya and Needle are
  NOT routers"; tier 2 becomes "the SOLVER classifies its own task shape"; tier 3 is "no
  hint; the current digest is unchanged"; "A Laya-routing tier is explicitly out of scope".
  The red test at :214-215 then asserts "no code path calls `decision_choose`/`decision_test`
  to route" — the opposite of R23's tier 2.
- **Requirement violated:** `2026-11-22-decision-model-requirements.md:76-82` requires, in
  order: (1) deterministic shape heuristic; (2) "the R19 margin-gated Laya (R18/R19/R20
  applied)"; (3) the solver as the final router; acceptance: tier-1 + tier-2-with-abstention
  route >=5/6 correctly, before tier 3. Plan :217 instead gates on "tier-1 tests reach the
  E50a bar ON THEIR OWN", while :192 itself says tier 1 does not cover all six; that is an
  internal contradiction and cannot satisfy the required acceptance.
- **Additional mismatch:** plan D4 (`:61-63`) ships the router as an additive hint first and
  makes "replace" a separate measured decision, while R23:78-79 says the router output "is a
  tool-family hint that replaces the fixed 'Use X' line."
- **Evidence status:** the plan's evidence reading is right that E50a falsifies Laya/Needle
  as routers (`2026-11-22-e50-routing-and-catalog-adoption.md:6-14`; runlog :192). That is a
  reason to AMEND R23, not to silently substitute tier 2. O3 (`:379-381`) is only an open
  operator question; it is not a requirements change.
- **Exact correction:** either implement R23's three tiers and acceptance as written, or
  first obtain and record a formal requirements change to R23 (new tier definitions and
  acceptance), then update O3 and the traceability row. Until then R23 must be marked
  not-covered, not "planned" as if the requirement were satisfied.

### MF-3 (R19) — the gate is off by default and the plan has no reviewed threshold/dev set

- **Plan:** `:107-110` — "an unconfigured or unreviewed threshold means the gate is OFF";
  `:115-117` — "The threshold must be fitted on a captured, reviewed dev set"; `:124-125`
  requires an "unreviewed threshold is refused"; O7 (`:388-391`) says no margin/trust
  threshold ships without reviewed provenance, "even if that means R19/R22 stay gated off in
  the first release".
- **Requirement violated:** `2026-11-22-decision-model-requirements.md:32-38` (P0): the
  threshold is picked after R18's calibration and the acceptance is "the 3 misroutes become
  abstentions (0 wrong routes, >=3 abstentions)". A P0 requirement cannot be delivered by a
  gate that ships off and has no review record.
- **Design conflict:** the plan chooses R18 option (b) (remove confidence, `:74-76`) and
  defers calibration, so "pick a threshold after R18's calibration" has no calibration input.
  The plan must either (a) run R18(a)'s calibration first to produce the reviewed threshold,
  or (b) explicitly record a requirements change from R19's "after R18 calibration" wording.
  Merely saying "reviewed provenance" is not a threshold-selection method.
- **Exact correction:** add a concrete M0/M1 task that produces the reviewed dev set and the
  committed threshold, including the coverage budget required at :126-131; make the gate
  ON for the R19 acceptance replay; or mark R19 BLOCKED with the requirement conflict stated.

### MF-4 (R19) — the required replay fixture does not exist in the linked evidence

- **Plan:** `:129` — "Replay acceptance (unit): captured E50a probability vectors as
  fixtures -> the three misroutes become abstentions ...".
- **Evidence:** the only linked E50a record is a result line with routing accuracy
  (`runlog.jsonl:192`: "layaRoutingAccuracy":"3/6 (50%)", needle 1/6); there are no
  per-prompt probability vectors in the requirements note, E50 note, or runlog. The plan
  does not add an M0 capture step for them; M0 only says "baseline probes ... current
  decision payloads" (`:267`), which is not the same fixture.
- **Exact correction:** add an M0 capture of the six E50a prompts and each decision model's
  full probability vector (plus the reviewed coverage budget), or mark the R19 replay
  BLOCKED and remove it from the M1 gate until captured. Do not list a replay against a
  fixture that the evidence does not contain.

### MF-5 (R18/R19) — standard `decision.choose` v2 drops the abstention field that R19 requires

- **Plan:** `:83` — "standard `decision.choose` 2.0.0 = `{chosen, scope, margin, reason}`".
  But D3 says "A margin below the reviewed threshold returns `abstained:true` with a null
  choice" (`:58-60`), and the R19 red test requires "abstention returns a null choice and
  `abstained:true`" (`:122`).
- **Requirement violated:** `2026-11-22-decision-model-requirements.md:33-35` — "`decision_choose`
  returns `abstained:true` (and no chosen option) when ...".
- **Exact correction:** include `abstained: boolean` (and the null-choice semantics) in the
  standard v2 contract, update the JEV adapter mapping, and add a contract test that a gated
  abstention validates. The current standard shape cannot express R19's required result.

## 2. SHOULD-FIX

### SF-1 (R18) — R18(b)'s "only decision plus a binary scope flag" conflicts with keeping raw probabilities

- **Plan:** D1 (`:52-54`) keeps "Raw per-option mass ... named `probabilityKind:
  'model_probability'`" and a numeric `margin`; seam `:79-80` requires `probabilities` and
  `margin`; standard v2 `:83` keeps `margin` but drops `probabilities`.
- **Requirement:** `2026-11-22-decision-model-requirements.md:23-24` says option (b) returns
  "only the decision plus a binary 'within scope / out of scope' flag." DEC-06
  (`Tool_Mode_DSH_Implementation_Spec_v1.2.md:1292-1317`) instead requires
  `probabilityKind:'model_probability'` **and** a probability distribution on the dedicated
  tools. The plan has not acknowledged or reconciled this direct conflict.
- **Why it matters:** the acceptance is ambiguous: a reader can reject the plan for keeping
  numbers, or reject it for dropping DEC-06 fields. It also makes D1's "one honesty model"
  false across the standard/extension contracts.
- **Correction:** record an explicit requirements/spec reconciliation: either R18's "only"
  is amended to permit DEC-06's `probabilities`/`probabilityKind` (and the plan cites it), or
  the decision outputs drop raw mass and DEC-06 is separately addressed. Add a contract test
  asserting the chosen field set.

### SF-2 (R19) — an unmeasured counterfactual is stated as fact

- **Plan:** `:114-117` — "A 0.10 top-two gate would abstain those correct answers too
  (binary margins ~0.05); a 0.05 gate would pass the wrong one."
- **Evidence:** the runlog entry cited (`runlog.jsonl:197`) records confidence values
  0.5277, 0.5252, 0.52, not full probability vectors. If 0.52 is the chosen probability of
  the wrong binary answer, its top-two margin is `|2×0.52−1| = 0.04`, so a 0.05 gate would
  abstain, not pass, the wrong answer. The plan gives no vector that supports the second
  clause.
- **Why it matters:** it is used to reject JEV's 0.10 and justify a no-default policy. The
  first clause is supportable; the second is an unmeasured/incorrect claim in a plan that
  otherwise pledges no fabricated results (`:6-7`).
- **Correction:** remove the 0.05 clause or provide the captured binary vector and the exact
  margin computation; state only what the confidence entries support.

### SF-3 (R21) — the required live acceptance (60 items under 120 s) has no protocol

- **Plan:** `:169-170` — "the 120 s Code Mode deadline claim needs a live probe (NOT_RUN
  until then)" but section 7 (`:314-333`) lists R18/R19, R22, R23, R25 and R24, **not
  R21**; traceability at :367 says "60-item call" with no command.
- **Requirement:** `2026-11-22-decision-model-requirements.md:56-59` — one call, N rows,
  receipts one call, and "60 yes/no judgments complete in one call under the 120 s Code Mode
  deadline."
- **Correction:** add an R21 live probe with the six/e.g. 60-item fixture, call/receipt
  count, elapsed time and deadline result; otherwise R21's acceptance status is BLOCKED, not
  merely "needs a probe."

### SF-4 (R24) — explicit `verify` action is not wired to ordinary verification, and the rate is undefined

- **Plan:** D5 (`:64-65`) says preference evidence is explicit, "never inferred from prose or
  a solver's self-report"; the seams (`:222-225`) add `recordVerification()` and a `verify`
  action, but no integration point says who calls it after an ordinary verification.
- **Requirement:** `2026-11-22-decision-model-requirements.md:89-90` — "Record a preference
  sample each time a solver uses an artifact and its output is subsequently verified correct
  (or overridden)." A manual action alone will not collect "each time"; the plan needs the
  R8/R11 verification outcome to feed it (or explicitly require the solver to call verify and
  test that flow).
- The plan also does not define the preference rate denominator for `verifiedCorrect`,
  `overridden` and unverified uses (`:224,228`), and leaves ordering as open O4 (`:382-384`).
  Acceptance cannot be exact until that formula and O4 are decided.
- **Correction:** specify the recording trigger and formula, resolve O4, and add a test that a
  normal verification/override produces one preference sample without extra prose.

### SF-5 (R22/R19) — "reviewed coverage budget" is required but no producer is planned

- **Plan:** `:126-127` requires "abstention does not lose more correct answers than the
  reviewed coverage budget allows" and says the test is BLOCKED if the budget is absent; the
  budget appears nowhere in M0/M1 or section 7.
- **Why it matters:** the R19/R22 acceptance cannot be evaluated or the gate cannot be
  reviewed without it; the plan's own BLOCKED rule would leave R19/R22 without a pass.
- **Correction:** make the coverage budget a reviewed M0 artifact alongside the threshold and
  the new decision set (MF-1/MF-3), or mark both requirements BLOCKED.

### SF-6 (R25/priority) — P0 R25 acceptance is scheduled after P2 R24

- **Plan:** milestones `:265-272` put R24 (P2) in M4 and R25 acceptance in M5; requirements
  priority order (`2026-11-22-decision-model-requirements.md:115-119`) puts R25 in P0 and R24
  in P2. The baseline probe is early (M0), but the acceptance/evidence that proves the P0
  band is gated behind the P2 ranking work.
- **Correction:** either move R25 acceptance before M4/R24, or state and get approval for the
  sequencing exception; do not let a P2 release gate the P0 proof.

## 3. VERIFIED-OK

### Coverage matrix (plan-level)

| Req | Priority | Required behaviour | Plan card / acceptance | Coverage |
|---|---|---|---|---|
| R18 | P0 | calibrated confidence or no numeric confidence | option (b), no ECE claim, live NOT_RUN (:74-76, :102-103) | **Partial** — confidence removal is planned; raw-mass/standard-contract conflict (SF-1/MF-5) |
| R19 | P0 | margin-gated abstention; E50a 3 misroutes -> abstentions | margin gate, threshold review, replay (:105-133) | **Blocked/Partial** — gate off, no dev set/vectors, standard contract lacks abstained (MF-3/4/5) |
| R20 | P0 | scope boundary + out-of-scope greeting | scopeOf, descriptions, greeting/false-positive tests (:135-151) | **OK plan-level** — required tests and acceptance present |
| R21 | P1 | batched N decisions, one call, 60/120 s | decision_batch, 60-item unit, live NOT_RUN (:153-170) | **Partial** — live acceptance protocol missing (SF-3) |
| R22 | P1 | per-row margin on a NEW decision set | margin/reliability, E49 replay (:172-186) | **Fail** — explicitly uses forbidden E49 set (MF-1); no new set/margin definition |
| R23 | P1 | three tiers incl. margin-gated Laya; solver final; tier1+2 >=5/6 | two-tier solver tier, no Laya, hint-first (:188-218) | **Fail / requirements change** — not R23 as written (MF-2) |
| R24 | P2 | preference rate ranking + cheapest route | fields/verify action/ranking/cheapest-route tests (:220-238) | **Partial** — recording trigger/formula/O4 unresolved (SF-4) |
| R25 | P0 | speech/vision fixtures, adoption >=1/2, ground truth | M0 baseline, reviewed truth, acceptance probe, adoption protocol (:240-261, :326-328) | **OK plan-level**; sequencing note (SF-6) |

### Checks that passed

- **No measured PASS claims.** The plan states "Every current-state claim ... is taken from
  that report or verified in this checkout; nothing here is a measured result" (:6-7), uses
  Status PASS/FAIL/BLOCKED/NOT_RUN (:13-14), and traceability marks every row "planned"
  (:362-371). It explicitly marks R19/R22 thresholds NOT_RUN/blocked rather than green
  (:126-131, :169-170). I found no claimed proprietary measurement; the only unmeasured
  quantitative claim is SF-2.
- **Linked evidence is read correctly on the headline facts.** E48 rule 2/2 at 20/20 vs failure
  list 0/2 at 16/20 (:26) matches `2026-11-22-e48-decision-rule-clause.md:5-12`; E49
  reliability 2/2 vs verify-all 0/2 with 9 confident/all-correct and 51 tentative (:27)
  matches `...-e49-triage.md:7-11,21-24` and runlog :186-191; E50 Laya 3/6 and Needle 1/6
  and "on-device models are executors, not routers" (:28) matches
  `...-e50-routing-and-catalog-adoption.md:6-14` and runlog :192; E40 ~8x call saving and
  the reliability flag (:29) matches `...-e40-efficiency-tournament.md:8-13,29-30`.
- **The fabricated E49-B1 retraction is explicitly used as a reason to record evidence, not
  hidden** (:30), matching runlog :188-191.
- **DEC-04/06/08 alignment where used.** The plan quotes DEC-04 "Disabling a confidence field
  is better than mislabeling it" (:31; spec :1288), reuses DEC-06's `probabilityKind:
  'model_probability'` and status vocabulary (:31, :79-80; spec :1292-1317), and does not
  claim ECE from the six-example harness (:66-68; `extension-laya/src/evaluation.ts:51-57`
  confirms `maxCalibrationError: 0.4`, and :65-113 contains 6 held-out examples).
- **R20 plan coverage.** The required scope contract (bounded judgment; not generation,
  arithmetic, dates, multi-hop, linguistic nuance) is in the card (:137-139), the acceptance
  test for "is this word a greeting" is named (:145), false-positive guard and description
  assertions are present (:147-149), and the priority is P0. No coverage defect found.
- **R25 fixtures.** All four cited fixture paths exist on this machine with non-zero sizes:
  `D:\DEV\dsh-temp\english-16k.wav` (108010 B), `D:\DEV\dsh-model-as-tool\.tmp-real-corpus\imf-spoken-word.wav`
  (2336934 B), `D:\DEV\describe-probe.jpg` (4393 B), `D:\DEV\dsh-context-analysis\docs\context-command.png`
  (30543 B). The plan's baseline/reviewed-ground-truth/adoption protocol (:246-260, :326-328)
  matches R25's required steps; only the sequencing note (SF-6) remains.
- **Priorities and titles.** All R18–R25 card headings carry the requirement priorities
  (P0/P0/P0/P1/P1/P1/P2/P0) and the plan's source list points at the correct linked files
  (the task's E40 path was under `reports/`, but the actual file is
  `sources/repo/2026-11-21-e40-efficiency-tournament.md`, which the plan correctly cites).
- **No invented probes.** The plan's live probes are explicitly future/NOT_RUN and section 7
  lists the prerequisites; this audit ran no model probes and reports none.

### Counts

- **MUST-FIX: 5** (MF-1..MF-5)
- **SHOULD-FIX: 6** (SF-1..SF-6)
