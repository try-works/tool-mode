# IMPL-ADV-1 — contract/schema fidelity review (R18/R19/R20/R22)

**Snapshot:** working tree of D:/DEV/tool-mode/dsh-tool-mode at HEAD 9a33949 plus the in-flight M1 changes (uncommitted; extension-laya package/manifest now 2.0.0, config included in package.json). Read-only review: no code edits, no full suites. I read the actual implementation and ran focused probes; the extension tests below were run only to see what they do/do not cover (18/18 passed).

**Counts:** BLOCKER 2 · MAJOR 4 · MINOR 4.

## BLOCKER

### B1 — R20 scope boundary is false for common arithmetic/date/generation prompts

- **Requirement / plan:** R20 in 2026-11-22-decision-model-requirements.md:44-48: "explicitly NOT for generation, arithmetic, dates, multi-hop reasoning, or linguistic nuance"; plan docs/decision-model-implementation-plan.md:407-408,415-416,420-421 requires those excluded classes to be out of scope. The shipped local descriptions claim exactly that (packages/extension-laya/tool-mode.extension.json:51,69,78; schema descriptions in schema/decision-{test,choose,score}.output.json:3).
- **Code:** src/scope.ts:28-61 only matches narrow forms: arithmetic requires a "what is/calculate/..." prefix plus two operands or a full-string expression; dates require "what date/what day/..."; generation is anchored to the start or limited noun lists. Production passes the whole prompt as BOTH arguments: src/index.ts:396 (scopeOf(prompt, prompt)) and the batch path src/index.ts:213.
- **Observed (tsx probe on the current files):**
  - scopeOf('Is 2+2=4?', 'Is 2+2=4?') → **in-scope**
  - scopeOf('Is 2026-11-22 a Sunday?', ...) → **in-scope**
  - scopeOf('Please translate hello into French.', ...) → **in-scope**
  - scopeOf('What is 12 * 7?', ...) → out-of-scope (the tested form)
- **Impact:** the tools answer classes their contract says are refused; the R20 claim is false for ordinary arithmetic/date/generation phrasings. The tests only exercise the narrow forms (tests/decision-scope.test.ts:111-126), so they stay green.
- **Exact fix:** extend the detectors to question forms that carry the class without the narrow prefixes (arithmetic expressions/yes-no equation questions, date predicates such as "is <date> a <weekday>", "today's date"/"how many days", generation verbs such as "translate/write/draft" in direct imperatives anywhere in the prompt), or use a structured scope classifier. Add production-path tests for the failing examples above, not only scopeOf.

### B2 — R19 reviewed threshold is not echoed in the local decision payload

- **Requirement / plan:** R19 red test docs/decision-model-implementation-plan.md:391 — "the threshold is echoed in the payload so the caller can audit it"; R19 requirement requirements.md:33-35.
- **Code:** src/pure.ts:62-75 declares marginThreshold (documented as R22 trust margin) but **no abstain threshold field**; applyMarginGate (src/pure.ts:173-181) changes only answer/abstained/reliability. decision-{test,choose,score}.output.json have no threshold property (the only threshold-like field is marginThreshold, described as R22 trust margin at e.g. schema/decision-test.output.json:42-49). src/index.ts:478-480 passes the reviewed threshold into the gate but never returns it.
- **Test-only evidence:** the "echoing the threshold" test (tests/decision-margin-abstention.test.ts:148-189) asserts marginGate(...).threshold from the pure helper and applyMarginGate's null answer; it never asserts a production payload field. The pure gate does echo it, but the production contract does not.
- **Impact:** R19's auditability acceptance cannot hold for the real local tools; the batch tool's top-level threshold is not a substitute for the single-decision payload.
- **Exact fix:** add an abstainMargin (or threshold) field to LocalDecisionPayload and the three local schemas, set it in applyMarginGate (including the non-abstaining case), and add a provider-level test that the returned payload carries the reviewed value. Keep marginThreshold distinct as the R22 trust value.

## MAJOR

### M1 — R20 false-positive guard is test-only; production cannot supply a separate predicate

- **Plan / requirement:** R20 :410-411,416,421: "a document that merely CONTAINS 'thank you' is still in scope"; acceptance includes the false-positive guard.
- **Code:** local inputs have only prompt (schema/decision-test.input.json:5-8; choose/score likewise), and production calls scopeOf(prompt, prompt) (src/index.ts:396, batch :213). The guard test calls the helper directly with a separate document and predicate (tests/decision-scope.test.ts:136-139), a path production never has.
- **Observed:** scopeOf('Is this thank you note positive?', 'Is this thank you note positive?') → **out-of-scope**, although this is a bounded sentiment judgment containing the phrase.
- **Impact:** the advertised guard is not implemented in any real tool path; legitimate bounded questions can be refused, and the test proves only the helper.
- **Exact fix:** either add a separate state/predicate input to the local tools (and pass scopeOf(state, predicate) in production), or change the detector to analyze only the question/predicate portion of the prompt and not quoted content. Add a provider-level test that a document containing "thank you" with a bounded question stays in scope.

### M2 — R19 coverage/replay is not wired to the M0 task-shape set

- **Plan / requirement:** plan R19 acceptance :395-399 requires a dev/held-out replay with the coverage budget; M1 milestone :694 lists "R19 dev-fit/held-out replay".
- **Code/evidence:** loadDecisionThresholds parses coverageBudget (src/decision-thresholds.ts:30,128,144), but the provider only reads margins (src/index.ts:240-243,335-338); the only coverage implementation is the pure helper coverageBudgetFailure (src/pure.ts:215-235), exercised with synthetic rows by tests/decision-margin-abstention.test.ts:191-202. No test/script reads verification/fixtures/decision-model/task-shape.{dev,heldout}.json (grep confirms they are referenced only by the plan/fixture README).
- **Impact:** the M1 R19 acceptance cannot be executed; coverage is a helper with no acceptance run, and the reviewed threshold cannot be shown to meet its budget.
- **Exact fix:** add an R19 replay harness/test that reads the committed task-shape dev/heldout fixtures, fits on dev, freezes the threshold, runs coverageBudgetFailure on the held-out rows, and asserts the reviewed budget; wire it into the M1 verification gate; keep it BLOCKED while the fixtures/threshold are unreviewed.

### M3 — R22 replay cannot test the required accuracy cost

- **Plan / requirement:** plan R22 acceptance :483-486: "trusting the confident rows costs no accuracy"; requirement R22 :65-68.
- **Code:** R22ReplayRow only has kind/label/probabilities (src/pure.ts:237-244); evaluateR22Replay computes only containment of must-recheck labels and the tolerance on tentative trust rows (src/pure.ts:322-339). The fixture rows contain a draftExpectedAnswer but the replay never reads it, and there is no captured model answer/correctness field.
- **Impact:** even after operator review, the R22 replay cannot verify the acceptance clause about confident-row accuracy; it can only check label/margin containment.
- **Exact fix:** add captured expected/actual answers and a correctness flag to the reviewed R22 rows and assert that all confident rows are correct (or report the accuracy cost); make a missing answer/correctness field BLOCK rather than silently ignoring it.

### M4 — R22 abstention/reliability semantics are inconsistent in the payload builder and batch

- **Plan / requirement:** R22 plan :459-461 (reliability per item, reviewed trust margin) and schema descriptions: reliability is null "when ... the answer is withheld" (schema/decision-test.output.json:51-61, choose/score equivalents).
- **Code:** buildLocalDecisionPayload (src/pure.ts:112-135) only nulls the answer for scope==='out-of-scope' and only nulls reliability for out-of-scope or no trust margin. A caller passing abstained:true, answer:'yes', trustMargin:0.1 gets abstained:true with a non-null answer and **reliability:'confident'**. The batch path hardcodes abstained:false at src/index.ts:214-220, so a null answer from the item mapper can be returned as abstained:false.
- **Observed:** probe buildLocalDecisionPayload({kind:'test',answer:'yes',probabilities:{yes:0.9,no:0.1},abstained:true,trustMargin:0.1}) returns decision:'yes', abstained:true, reliability:'confident'.
- **Impact:** consumers using abstained/reliability can trust a withheld answer; R22's "reliability only for answered rows" contract is false at the boundary. (R21 batch is partial, but this is an actual implemented path and the builder bug is independent of batch.)
- **Exact fix:** set abstained = outOfScope || input.abstained || input.answer === null, null the answer when abstained, and null reliability whenever abstained. In the batch mapper pass the real abstention state instead of false. Add tests for abstained+high margin and batch null-answer rows.

## MINOR

### m1 — local schemas do not require R22's marginThreshold/reliability

- **Code:** schema/decision-test.output.json:6-13 (and choose/score) require answer/probabilities/probabilityKind/margin/scope/abstained but **not** marginThreshold or reliability; both are declared optional. schema/decision-batch.output.json:17-24 requires reliability but not marginThreshold.
- **Why:** production always emits both, and R22 makes them contract fields; the schema currently accepts an R22 row with no reliability field, and tests only assert the properties exist (tests/decision-margin-abstention.test.ts:289-323).
- **Fix:** add marginThreshold and reliability to the local required arrays (and marginThreshold to the batch row required array), with the null/blocked shape allowed.

### m2 — R22's blind-label precondition is not enforced

- **Code:** reviewedForReplay (src/pure.ts:276-281) only checks reviewStatus==='reviewed' and a non-empty reviewedAt; it never requires the plan's blind:true/reviewer record (plan R22 :481,488). The committed fixture README describes the blind protocol but the fixture documents have no blind field.
- **Fix:** require blind:true and a reviewer/reviewedAt provenance in the replay input, and mark a reviewed fixture without it BLOCKED.

### m3 — manifest descriptions over/under-state the option/level limits

- tool-mode.extension.json:51 says decision_choose_local accepts "up to 16 options"; its input schema caps at 32 (schema/decision-choose.input.json:11) and MAX_OPTIONS=32 (src/pure.ts:15).
- tool-mode.extension.json:78 says decision_score accepts "up to 16 levels/options"; its input schema caps at 10 (schema/decision-score.input.json:11) and MAX_SCORE_LEVELS=10 (src/pure.ts:16).
- **Why:** contract descriptions are the model-facing claim; they disagree with the accepted input domain.
- **Fix:** align the descriptions with the schemas/code (or change the caps deliberately and update both).

### m4 — threshold provenance is any non-empty string, not a reviewed timestamp

- **Code:** src/decision-thresholds.ts:67-70 accepts any non-empty abstainMarginReviewedAt/trustMarginReviewedAt; the loader never checks ISO/date form. A file with abstainMarginReviewedAt:"yes" passes provenance and activates the gate.
- **Why:** DEC-04 requires versioned/tested thresholds and the plan calls these reviewed timestamps; accepting arbitrary prose weakens the review gate.
- **Fix:** validate parseable ISO timestamps (and ideally reviewer identity/version) before returning status:'reviewed'; add a test for a non-timestamp value.

## Attacks that failed (behaviour that did hold)

- **R18 local v2 surface:** decision_test, decision_choose_local, decision_score payloads and schemas carry no confidence/calibrated/answer_confidence; the focused decision-v2-contract tests pass 18/18 and the required core fields (probabilities, probabilityKind, margin, scope, abstained) are present.
- **Unreviewed threshold:** the committed config/decision-thresholds.json is status:"proposed"/null; loadDecisionThresholds returns THRESHOLDS_NOT_REVIEWED and the provider exposes margin-gate-blocked; no default 0.10 is substituted.
- **Gate only when reviewed:** the provider takes trustMargin/abstainMargin only from a reviewed outcome (src/index.ts:240-243,335-338,478-480,505-507,531-533); when blocked it applies no margin gate. The production reviewed branch itself is not exercised by the tests (see M2), but the branch logic is present.
- **R20 greeting acceptance:** scopeOf('Is this word a greeting?','Is this word a greeting?') is out-of-scope and buildLocalDecisionPayload with out-of-scope yields null answer, abstained:true; the local descriptions state the JEV boundary.
- **R22 blocked replay:** the committed r22 fixtures are draft-unreviewed; the replay test returns BLOCKED/R22_FIXTURES_NOT_REVIEWED and does not claim a pass (tests/decision-margin-abstention.test.ts:326-340).
- **R22 reliability without reviewed trust:** buildLocalDecisionPayload yields marginThreshold:null/reliability:null without a trustMargin, and the committed config is blocked.
- **Packaging/version (current tree):** packages/extension-laya/package.json is 2.0.0 and includes config in files; tool-mode.extension.json is 2.0.0. (These were corrected in the in-flight work; an earlier snapshot had 1.0.4 and no config, but the current files pass this attack.)
- **Standard decision.choose still v1:** the manifest keeps canonical standard choose at 1.0.0 with confidence; this is explicitly local-only in the plan (§D2/M1, M0 inventory), so it is recorded as out-of-scope rather than a finding against M1.

## Verification commands

- Focused tests: npx tsx --test packages/extension-laya/tests/decision-v2-contract.test.ts packages/extension-laya/tests/decision-scope.test.ts packages/extension-laya/tests/decision-margin-abstention.test.ts → 18 tests, 18 pass.
- Probes: npx tsx -e imports of src/pure.ts/src/scope.ts for the payload/gate/scope outputs quoted above.
- No full suite, build or live model call was run.
