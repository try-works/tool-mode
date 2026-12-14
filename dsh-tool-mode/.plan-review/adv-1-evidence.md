# Adversarial review — evidence and overclaim attack (adv-1)

Reviewer: effect-v4 (teammate). Task: task-103. Date: 2026-11-22.
Scope: \`docs/decision-model-implementation-plan.md\` (actual **540** lines, not the 447 stated in the brief), against
\`D:\DEV\tool-mode-internal\research\reports\2026-11-22-decision-model-requirements.md\` (mtime 2026-11-22 10:16:33),
the E40/E48/E49/E50 notes, \`runlog.jsonl\`, \`reviews.jsonl\`, the spec DEC-04/05/06/08, and code seams in this checkout.
Read-only; no suites or model probes run. Numbers below are quoted from the files, not from the plan.

## Findings

### BLOCKER-1 — R27 acceptance pre-writes a MEASUREMENT the plan itself marks BLOCKED, and drops the report's basis
- Plan 362–365: "**Acceptance (live, fresh install):** the greeting-nuance band stays shadow (**measured accuracy
  below threshold**) and routing remains deterministic/solver; the trivial-factual band graduates only after the
  sample floor ...".
- Report R27 line 195: "Laya stays shadow (**its ~25% shadow accuracy** never clears the threshold)".
- Evidence: \`runlog.jsonl\` contains **no shadow-mode rows at all**; the report's ~25% is derived from E47 (report
  line 43: "1/6 and 2/6"), i.e. a **pre-shadow expectation**, not a shadow measurement. The plan's own traceability
  row (line 500) says R27 is "BLOCKED on R19/R24/R26", and its rules (lines 20–23) forbid writing a run result before
  it runs.
- Verdict: the acceptance sentence asserts a measured quantity with no measurement, and silently drops the report's
  ~25% figure plus its derivation. This is the exact failure mode the plan cites (line 38: the fabricated E49-B1 entry
  retracted in the ledger): a result written before it ran. A probe reviewer could tick R27 as "measured below
  threshold" without a single recorded shadow sample. Fix: cite "~25% (E47-derived expectation, not a shadow
  measurement; see report line 195)" and make the acceptance "no shadow sample clears the threshold after N samples",
  status NOT_RUN.

### MAJOR-1 — "9 confident rows all correct" splices E40's finding onto E49's counts
- Plan 35: "reliability triage 2/2 vs verify-all 0/2; **9 confident rows all correct**, 51 tentative rows held the
  ambiguity" — and plan 220–221: "**E40/E49 measured** the flag's value on the ARTIFACT's reliability (**9 confident
  rows all correct**, 51 tentative rows held the ambiguity)".
- E49 note lines 21–22: "51/60 rows were tentative (**only 9 confident**), so 'verify tentative' still verified 85% of
  rows." The note never says the 9 confident rows were correct.
- E40 note line 29: "**all 9 wrong rows were 'tentative'**, all 'confident' rows were right" — a different experiment,
  where 9 is the count of WRONG rows, not confident rows.
- Verdict: the plan takes E49's "9 confident" count and E40's "confident rows were right" property and reports them as
  one measured fact by "E40/E49". E49's note contains no confident-row correctness assertion; the closest support is
  indirect (B arms reached 20/20 while trusting confident rows), which the note itself flags as confounded (lines
  26–29: arm B's instruction was "itself a decision signal"). MAJOR, not fatal: R22 is still gated behind a NEW set,
  so the design conclusion stands, but the stated evidence does not.

### MAJOR-2 — R26/R27 contradict each other on cold start, and report R26(5) is silently dropped
- Report R26(5) lines 135–137: "the calibration / learner stays in warm-up (**100% abstain -> solver**) until the R18
  100-item floor is met, and **that abstain-to-solver default is the correct, safe, privacy-clean cold-start state**."
- Plan D7/R26 (lines 91–93, 323–345) never carries the "100% abstain" clause; plan D8/R27 (lines 94–96) instead has
  Laya "still predict[ing]" at cold start in shadow mode.
- Plan R26 acceptance (line 344) still says "a decision model call **abstains** rather than guessing".
- Verdict: at cold start the plan requires both "abstains" (R26 acceptance) and "still predicts" (R27/D8), and it never
  states what the decision tool RETURNS to a caller in shadow mode. The report's requirement (5) is replaced without
  the word "supersedes". MAJOR: an implementer cannot satisfy both sentences, and a verifier can pass R26 while the
  tool returns a shadow prediction. Note the plan's own R26 acceptance also drops the report's final clause "**no
  claimed calibration**" (report line 141) — see MINOR-4.

### MINOR-1 — R18 acceptance is self-contradictory as written
- Plan 134–135: "a 100-item labelled judgment set, **BUILT (it does not exist)**, binned ECE < 0.1".
- Report 26: "(which **must be BUILT** — **it does not exist yet**)".
- Verdict: "BUILT (it does not exist)" reads as both done and absent. The report's phrasing is unambiguous.

### MINOR-2 — E48 numbers paraphrased into a misleading construct
- Plan 34: "rule clause 2/2 at 20/20 vs failure list **0/2 at 16/20**".
- Report 11: "2/2 runs at 20/20; a failure-list clause: **0/2 runs at 20/20 (both scored 16/20)**".
- Verdict: the plan's "0/2 at 16/20" can be read as "0/2 success at 16/20 accuracy". The underlying numbers
  (A1/A2 16/20, B1/B2 20/20, per E48 note) are right; the construction is not the report's.

### MINOR-3 — "decision_test" denotes two different surfaces in one document
- Plan 68: "the standard 1.0.0 \`decision.choose\`/\`decision.test\` declare a **STRING ENUM** confidence
  (standard.ts), not a number".
- Plan 151: "The runlog calibration entry records **\`decision_test\` = yes with confidence 0.5277** ... and 0.52".
- Verified: \`tool-mode-contracts/src/contracts/standard.ts:342,375\` declare the string enum; the numeric confidence
  belongs to the extension-local schema \`extension-laya/schema/decision-test.output.json:8\` (number 0..1,
  required). The runlog entry (line 197) is real and correct: 0.5277/yes/2+2, 0.5445/no/sky-green, 0.5252/yes/water,
  0.52/no/Bonjour-WRONG.
- Verdict: the numeric values are sound but the plan never names which \`decision_test\` produced them, so a reader
  holding D1 in mind reads a contradiction. Also: the plan omits the 4th value (0.5445, correct, margin 0.089), which
  would strengthen its own "0.10 abstains even correct answers" argument.

### MINOR-4 — R26 acceptance drops "no claimed calibration"
- Report 141: "No '0 uses, 0 failures' evidence text, no rank-by-zero, **no claimed calibration**."
- Plan 345: "No '0 uses, 0 failures', no rank-by-zero, no bundled artifacts." The "no claimed calibration" clause is
  gone; D6 states the intent elsewhere, but the acceptance row (the thing a verifier checks) lost it.

### MINOR-5 — R24's "private helper" does not correspond to a single named helper
- Plan 274–275: "exposing the existing R11 route computation (**today a private helper in
  \`library-digest.ts\`**) through a public wrapper".
- Read: \`library-digest.ts\` derives the aggregate route inside \`aggregateCaveat\`/\`aggregateSupporting\`
  (comments "R11" at lines 51–59); there is no standalone reusable route helper to wrap. "Private helper" overstates
  readiness of the seam; it is a refactor, not an export. MINOR.

### MINOR-6 — plan length / citation precision
- Brief says the plan is 447 lines; the file is 540 (read in full). Input is stale; noted, not a plan defect.
- Plan 245 says the existing router key is \`adoption.digest, index.ts:929\`; verified correct (index.ts line 929 is
  \`digest: z.boolean().default(true)\` inside the adoption object).

## Attempted attacks that FAILED (evidence supports the plan)
- "E48/E49/E50b are n=2 pilots": report 9 ("n=2 per arm throughout E48/E49/E50b - rates are WITHHELD"), E48 note 3
  ("n=2 per arm"), E49 note 3 ("n=2 each"). Survives.
- "Needle 1/6" is not in the report summary: E50 note line 11 ("Needle structured_extract (enum schema) | 1/6 (17%) |
  returned null on 5 of 6"). Survives.
- "~8x cheaper in calls": E40 note line 20 ("~8x cheaper in calls and ~2x faster in wall time"). Survives.
- "JEV_CONVERSION_VERSION ... is currently 1.0.0": jev.ts:14. Survives.
- DEC-04 quote: spec 1288 exact ("Disabling a confidence field is better than mislabeling it"). DEC-06 status/
  probabilityKind: spec 1296–1313. DEC-08 duties: spec 1321. Survives.
- standard decision.choose/test string-enum confidence and decision.score declaring none: standard.ts 342/375/405–417.
  Survives.
- R25 fixtures exist: all four Test-Path true. Survives (sizes not checked).
- R22 margin definition: report 69 demands it, plan 227–228 fixes p_top1−p_top2 and |p_yes−p_no|. Survives.
- R19 acceptance (0 wrong routes, >=3 abstentions): report 37; plan 168–169. Survives.
- R23 >=5/6 + abstain: report 81–82; plan 265's "zero wrong routes" is equivalent to "abstain (not misroute)".
  Survives.
- R21 60 items/one call/<120s: report 59; plan 205–214. Survives.
- R18/R19 arithmetic: |2·0.5277−1| = 0.0554 and |2·0.52−1| = 0.04 (runlog 197). Survives.
- Retraction of E49-B1: runlog line 189. Survives.
- R27 graduation N: report 191 ("N per R18's 100-item floor"), plan 95 ("≥100 samples"). Survives.

## Unexamined / not verifiable in this time-box
- Not read: prior-art report, adversarial-review verdict, cold-start design, escalator analysis, E45/E46/E47/E50b
  notes, tasks-G.json; spec DEC-05; R24's "207-use aggregate" claim; R20's E47 (1/6, 2/6) note; R25 fixture contents/
  sizes; R21's 1.6 s/24×/70 ms numbers; D6's "6 examples" (maxCalibrationError 0.4 confirmed at evaluation.ts:57;
  example count not); plan lines 40–296 were read but not every citation traced; package versions (contracts 0.1.1,
  extension-laya 1.0.4, tool-mode 0.5.119) not re-verified.
- The plan's live baseline (listener PID 2392, start 09:27:03) is unverifiable from files; the plan itself says it is
  not recorded as an artifact (lines 390–391).
