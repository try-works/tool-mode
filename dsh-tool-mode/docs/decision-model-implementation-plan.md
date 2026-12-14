# Decision-model, routing, cold-start and Laya shadow-mode implementation plan (R18–R27)

Status: PLAN — not started. Baseline (re-verified: listener PID 2392, started 2026-11-22T09:27:03; profile pins
0.5.119): `@try-works/dsh-tool-mode` 0.5.119 installed; the session's system prompt carries the 0.5.119 capability
section (observed in-session; re-check on restart). `@try-works/extension-laya` 1.0.4, `@try-works/tool-mode-contracts`
current. See the baseline-evidence paragraph in section 4.

Source: `research/reports/2026-11-22-decision-model-requirements.md`, REVISION 2026-11-22 10:16 — it now carries
R18–R27 and the adversarial-audit corrections (R18 acceptance = a 100-item set that must be BUILT; R21's acceptance = 60 items in one call under 120 s;
R22 acceptance = a NEW labelled decision set, explicitly NOT E49). Linked evidence read: prior-art report, E48/E49/E50
notes, E40, `runlog.jsonl`, `reviews.jsonl`, the adversarial-review verdict, the cold-start design, spec
DEC-04/05/06/08. E48/E49/E50b are n=2 pilots with rates withheld; this plan treats them as directional evidence,
not proof. Every current-state claim is taken from that evidence or verified in this checkout; nothing here is a
measured result.

## 0. Rules of engagement

- TDD only: red test (or mutation) → minimum implementation → focused green → adjacent suites → full suite →
  typecheck → build/evidence → verification → release. No test is written after the fact to bless a change.
- Run statuses are PASS / FAIL / BLOCKED / NOT_RUN. A live probe that cannot run (missing assets, no restart
  yet) is BLOCKED or NOT_RUN, never PASS. `planned` in section 10 is a PLAN-TIME label for work not started; it is
  never a run result.
- No threshold is tuned on the acceptance set: thresholds are reviewed configuration committed before the run.
- No live host restart by the agent; the operator restarts. Until then, live evidence is NOT_RUN.
- Do not regress R8/R11/R13/R14/R15/R16/R17, the E48/E49 clause behaviour, or the operator decision that no
  model tool is demoted from the capability surface.

## 0b. Linked evidence read (what changes the plan)

| Source | Bearing on this plan |
|---|---|
| `2026-11-22-decision-model-requirements.md` (rev 10:16) | R18–R27 and the priority order; R18 acceptance is the 100-item BUILT set (ECE < 0.1) or the field gone; R22 acceptance is a NEW labelled decision set, NOT E49; R23 keeps three tiers with R19-gated Laya at tier 2 |
| `reports/2026-11-22-decision-model-prior-art.md` | JEV contract: calibrated mass, margin >= 0.10 ON ITS OWN SCALE, stated scope, batching; RouteLLM: learn the router from preference data, not raw uses; "the valuable signal is the INVARIANT, not the label list" |
| `sources/repo/2026-11-22-e48-decision-rule-clause.md` | rule clause 2/2 at 20/20 vs failure list 0/2 at 16/20; clause grammar `[Verify: ...] [Rule: ...]` |
| `sources/repo/2026-11-22-e49-triage.md` | reliability triage 2/2 vs verify-all 0/2; 9 confident / 51 tentative rows. E49 did NOT claim the 9 were correct; E40 (a different experiment) found all 9 WRONG rows tentative. `[Flag: trust confident, check tentative]` |
| `sources/repo/2026-11-22-e50-routing-and-catalog-adoption.md` | Laya routing 3/6 and Needle 1/6 — **routing via on-device models is falsified**; text_rerank adopted 2/2 once named in the digest (the payoff-band mechanism R16 relies on) |
| `sources/repo/2026-11-21-e40-efficiency-tournament.md` | batched per-item route is ~8x cheaper in calls; reliability flag was a perfect triage signal there (artifact flag, not Laya mass) |
| `research/artifacts/workflow-learning/runlog.jsonl` | per-run evidence incl. the near-uniform Laya calibration entry (0.5277 correct, 0.52 wrong) and a recorded RETRACTION of a fabricated E49-B1 entry — the reason this plan records every probe and never pre-writes a result |
| `reports/2026-11-22-cold-start-design.md` + R26/R27 | day-one value must be structural (catalog + deterministic router + synthesized rule); learned layer defers; shadow mode records (prediction, verified outcome) per band until graduation |
| `reports/2026-11-22-adversarial-review-verdict.md` + `reviews.jsonl` | R22 acceptance was untestable and is re-anchored; R18/R20/R21 edited; E48/E49 are n=2 pilots; the fabricated E49-B1 entry was retracted |
| Spec DEC-04/05/06/08 (`docs/tool-mode/specs/Tool_Mode_DSH_Implementation_Spec_v1.2.md`) | DEC-04: "Disabling a confidence field is better than mislabeling it" — explicit support for R18(b); DEC-06 already defines `probabilityKind:'model_probability'` and `status` vocabulary to reuse; DEC-08 sets the calibration/reporting duties |

Three consequences are folded into the cards below: R19/R22 must not copy JEV's 0.10 onto Laya's uncalibrated
near-uniform mass; R23 is implemented as written (three tiers, tier 2 = R19-gated Laya) with E50 as a gate on
tier 2, not a silent substitution; and R26/R27 are now P0 scope.

## 0c. Adversarial review dispositions (2026-11-22)

Four independent adversarial reviewers attacked this plan by angle (evidence/overclaim, implementation feasibility,
verifiability/experimental design, rollout/compatibility/security). Reports: `.plan-review/adv-1-evidence.md` (1
BLOCKER/2 MAJOR/6 MINOR), `adv-2-feasibility.md` (2/5/3), `adv-3-verifiability.md` (2/8/4),
`adv-4-rollout.md` (2/5/4). Lead adjudication:

| Finding | Disposition | Where fixed |
|---|---|---|
| B-A1: R27 acceptance pre-writes "measured accuracy below threshold" and drops the report's unmeasured ~25% | ACCEPTED | R27 acceptance now says EXPECTED/measure; unit proves graduation logic, live only records behavior |
| B-A2/B-A3: the six E50a prompts and their vectors do not exist anywhere (only a 3/6 line) | ACCEPTED | M0 now pre-registers NEW task-shape and margin dev/held-out sets; "E50a replay" removed |
| B-A4: abstainMargin/trustMargin have no delivery path (no configurationSchema in the extension) | ACCEPTED | R19/R22 now name a committed `config/decision-thresholds.json` + manifest configuration seam |
| B-A5: R22 exact set equality is only satisfiable by fitting the threshold on the acceptance set | ACCEPTED | R22 uses a pre-registered tolerance on a HELD-OUT set; the threshold is fitted on a separate dev set |
| B-A6: R23 uses the same 6 prompts as red test and acceptance; tier 1 alone can pass | ACCEPTED | Dev/held-out split; acceptance on held-out only; tier-2 contribution reported separately |
| B-A7: 2.0.0 standard contract is not version-safe (registry keys by name; dispatch matches version exactly) | ACCEPTED | Standard `decision.choose` bump is now CONDITIONAL on the M0 surface inventory; default is local-only v2 |
| B-A8: R27 has no verified-outcome channel or ledger spec, so cannot compute graduation | ACCEPTED | R27 records verified outcomes via R24; ledger path/schema/scope/retention specified; graduation proved in unit |
| B-A9: R24 verify is model self-attestation on scope-less global rows | ACCEPTED | Attribution + scope key added; digest labels it caller-reported; operator/CLI gate named |
| M-A10: R19 threshold fitted on the set it is accepted on | ACCEPTED | Dev/held-out split for the threshold; acceptance set untouched |
| M-A11: R21 receipt-count cannot observe failure; no manifest edits; 120 s path unclear | ACCEPTED | Failure arm + manifest rows/schemas + Code-Mode-path timing added |
| M-A12: R25 ground truth written after raw outputs are visible | ACCEPTED | Expected files written blind, before baseline outputs are opened |
| M-A13: M4/M5 omit the confinement evidence re-record | ACCEPTED | Added to both milestone gates |
| M-A14: release/rollback not executable (contracts package version, atomic install, kill switches) | ACCEPTED | §8 rewritten with atomic install gate, package bumps, kill switches, extension rollback |
| M-A15: report priority list omits R26/R27 while their headings say P0 | ACCEPTED | O10 records the inconsistency; R26/R27 status is "P0 as headed, unlisted" until amended |
| M-A16: "9 confident rows all correct" splices E40 onto E49; E48 wording; missing 0.5445; R18 "BUILT" | ACCEPTED | §0b and R18/R22 text corrected; E48 restated; 0.5445 added |
| M-A17: R26(5) "abstain -> solver" vs R27 "shadow predicts" is contradictory | ACCEPTED | Shadow result is explicitly `shadow:true` + routing abstains; R26(5) interpreted as the ROUTED decision |
| M-A18: R24's route seam is not an exported helper | ACCEPTED | Wording corrected: extract/refactor the existing caveat route logic |
| Minors (naming, wording, budgets) | ACCEPTED where cited in the cards; the rest are recorded here | R18/R19/R21/R26/R27 cards |

Deferred (recorded, not claimed): R26/R27 remain dependency-late (O9/O10); R23 may still end BLOCKED if its
held-out acceptance fails (O3); no live probe has been run.

## 0d. Upstream plan audit (2026-11-22)

An external audit of this plan against R18-R27 (research/reports/2026-11-22-plan-audit.md) found the plan faithful
and stricter than the requirements, with three gaps in SPECIFYING heuristics, not in requirement coverage. All
three are adopted here:

1. **Synthesized-rule mapping (R26)** is now a closed, versioned registry with an explicit shape -> invariant ->
   truth-condition table (section 2a, "Synthesized-rule registry"). A bare counts object without a total yields
   NO rule; JSON Schema is not used to infer arithmetic.
2. **R27 graduation trust chain** is now explicit: rule-verified outcomes are the only basis for graduation;
   caller-reported R24 marks are a labelled fallback that can never graduate a band alone (section 2a, R27).
3. **R23 tier-1 patterns** are now a committed, reviewed, versioned mapping file with precedence and an initial
   cue table in the R23 card; tier-1 contribution is inspectable instead of implicit.

The audit also recorded two corrections it applied to the requirements (the E50a fixture and the missing R26/R27
priority line), both already reflected in this plan (O10 and the pre-registered sets).

## 1. Scope and ownership

| Area | Package | What changes |
|---|---|---|
| Decision tools (Laya) | `packages/extension-laya` | R18 confidence, R19 margin abstention, R20 scope, R21 batch, R22 margins |
| Decision contracts | `packages/tool-mode-contracts` | `decision.choose` v2 fields; honesty metadata; standard contract tests |
| JEV standard adapter | `packages/dsh-tool-mode/src/jev.ts` | standard `decision.choose` payload follows the contract |
| Routing | `packages/dsh-tool-mode` | R23 task-router module + digest/pre-step wiring |
| Ranking | `packages/dsh-tool-mode` | R24 preference recording + digest ranking |
| Cold start | `packages/dsh-tool-mode` (NEW `cold-start-digest.ts`) | R26 structural fallback: catalog + routing hint + synthesized rule; no-usage wording; capability fallback ranking |
| Shadow warm-up | `packages/dsh-tool-mode` (NEW shadow ledger + router hooks) | R27 per-band shadow recording and graduation; never affects a served answer |
| Speech/vision proof | `packages/extension-desert-ant-voz` / `harness-vision` / `extension-mirage` | R25 probes and any defect they surface |

Out of scope: re-training Laya, changing the pinned checkpoint, changing Needle/EmbeddingGemma contracts,
and any claim about real-model accuracy without a recorded live run.

Design of record for the two P0 additions: **section 2a** covers the cold-start layers/rules (R26) and the
Laya shadow-mode mechanics, band taxonomy, graduation and ledger (R27).

## 2. Cross-cutting design decisions

- **D1 — no confidence field on the decision surfaces this release changes.** The numeric `confidence` on the
  extension-local `decision_test`/`choose`/`score` is removed (R18 option b). The standard `decision.choose`
  1.0.0 string bucket moves to v2 ONLY if the M0 surface inventory shows the live tool serves it. NOTE (technical
  audit): the standard 1.0.0 `decision.choose`/`decision.test`
  declare a STRING ENUM confidence (standard.ts), not a number, and `decision.score` declares none; the legacy
  standard `decision.test`/`decision.score` contracts are OUT of this release and are excluded from the family-scan
  test, which covers the three local contracts + standard choose v2. Raw per-option mass stays, named
  `probabilityKind:'model_probability'` (DEC-06); a new `margin` (top-minus-runner-up) is the triage signal, never a
  probability. R18(b)'s "only decision + scope flag" is reconciled in O8.
- **D2 — contract versions are versioned, and the standard bump is conditional.** The extension-local contracts on
  the changed tools go 1.0.0 → 2.0.0; the standard `decision.choose` goes 1.0.0 → 2.0.0 ONLY if the M0 inventory
  shows the live tool serves it (then manifest `contractVersion`, implementation ids, SDK validation and the JEV
  adapter move together, coupled-install gate). The registry keys validators by contract NAME and dispatch matches
  the version exactly, so v1/v2 cannot coexist: a standard bump is an atomic release, never a dual-version window.
  This is a CONTRACT version bump, distinct from package versions (contracts package 0.1.1; extension-laya 1.0.4;
  tool-mode 0.5.119). The legacy standard `decision.test`/`decision.score` stay 1.0.0 (D1).
- **D3 — abstention is a first-class result on every changed surface.** Local tools (and standard
  `decision.choose` v2, if it ships) carry `abstained: boolean`, a nullable choice, `scope` and `margin`. A margin below the reviewed threshold returns
  `abstained:true` with no choice; out-of-scope returns `abstained:true`, `scope:'out-of-scope'`. Callers escalate;
  they never pick anyway.
- **D4 — R23 is implemented as written.** Three tiers: deterministic heuristic, R19-gated Laya, solver. Its
  output replaces the fixed "Use X" line (a `replace` mode). E50's Laya 3/6 is a reason to GATE tier 2 behind its
  acceptance, not to substitute a different tier. If tier 1 + tier 2-with-abstention cannot reach >=5/6 with zero
  wrong routes, R23 is BLOCKED and an amendment is requested (O3); the solver is tier 3, not a silent replacement.
- **D5 — preference evidence is explicit and attributed.** R24 records a verification outcome through a named
  action when the solver has verified an artifact's output against its rule/source or overridden it; never inferred
  from prose. The record is CALLER-REPORTED (the tools are model-visible), carries caller identity and scope, and
  the digest labels it "caller-verified". Rate = `verifiedCorrect / (verifiedCorrect + overridden)` PER SCOPE;
  unverified uses are excluded from the rate.
- **D6 — no fabricated calibration.** R18(a) is deferred until the report's 100-item labelled judgment set is BUILT
  and measured; the existing harness has 6 examples and `maxCalibrationError: 0.4`, which cannot support "ECE < 0.1".
- **D7 — cold start is structural (R26).** Day-one digest = catalog-by-capability (R16) + a deterministic routing
  hint (R23 tier 1) + a decision rule synthesized from the output-schema invariant; no "Use X", no "0 uses,
  0 failures", no bundled artifacts; ranking falls back to capability preference at zero uses.
- **D8 — shadow before live (R27).** On an ungraduated band Laya still predicts but the prediction never affects
  the served answer; (prediction, verified outcome, outcomeKind) is recorded, with RULE-VERIFIED outcomes the only
  graduation basis and caller-reported marks a labelled fallback; a band graduates only at >=100 rule-verified
  samples AND a reviewed accuracy threshold, then routes only the confident subset.

## 2a. Cold-start design (R26) and Laya shadow mode (R27)

This section is the design of record for the two P0 requirements that carry day-one value and the warm-up
path. It expands R26/R27 below; the cards hold the acceptance and red tests, this section holds the mechanics.
Source: research/reports/2026-11-22-cold-start-design.md (and its R27 refinement) and the requirements report
R26/R27.

### Cold-start principle

The plugin must be useful with NO authored artifacts, no uses, no preference data and no calibration labels.
Day-one value comes only from the STRUCTURAL layer (ships with the code); the LEARNED layer (artifacts, uses,
preferences, calibration) DEFERS and bootstraps from the installing user's own sessions. Nothing learned is
claimed before it exists, and no author's artifacts or another user's data are shipped.

### The three layers

**Layer 0 - structural (ships, works day one).**
- Catalog on-device tools by capability (already shipped in 0.5.117/R16): the on-device capability line.
- A deterministic task-shape routing hint (R23 tier 1 only): keyword/pattern families, no data needed.
- A decision rule SYNTHESIZED from a closed named-shape registry (see "Synthesized-rule registry" below): the
  shape selects an invariant with a machine-checkable truth condition (counts_total, rows_per_input, schema_valid,
  labels_in_enum, probability_sum_one). Rendered as "Rule: ..." in the digest, so E48's invariant is present on
  day one and only the failure list grows with usage.
- Ranking fallback to capability preference (perItem > aggregate) when every use count is zero.
- Evidence wording "no usage yet", never "0 uses, 0 failures" (the latter reads as a failure signal).
- No empty "Use X" line and no bundled starter artifacts (a starter set would leak the author's data).

**Layer 1 - bootstrap (the first sessions).**
- Auto-keep (R7, already shipped) turns the solver's first verified runs into artifacts.
- R24 records caller-reported verification samples (correct/overridden) per scope.
- No calibration is claimed below the R18 100-item floor.

**Layer 2 - learned (engages only above threshold).**
- R27 shadow predictions accumulate (prediction, verified outcome, outcomeKind) rows per band.
- A band graduates only at >=100 RULE-VERIFIED samples AND rule-verified accuracy >= the reviewed threshold;
  caller-reported rows are reported but cannot graduate a band. Then R19's margin gate routes only the confident
  subset, and everything else still escalates to the solver.

### Cold-start rules mapped to implementation and tests

| Design rule | Implementation seam | Test/evidence |
|---|---|---|
| Digest = catalog line + deterministic routing hint, not an empty Use line | NEW packages/dsh-tool-mode/src/cold-start-digest.ts; library-digest empty branch; R23 tier-1 hint | cold-start-digest.test.ts |
| Evidence says "no usage yet", never "0 uses, 0 failures" | digest evidence renderer | cold-start-digest.test.ts (string assertion) |
| Ranking falls back to capability preference at zero uses (perItem > aggregate) | adoption-digest-ranking.ts | cold-start digest ranking test |
| Decision rule synthesized from the output-schema invariant | NEW synthesized-rule module; digest "Rule:" rendering | synthesized-rule.test.ts |
| Warm-up: no calibration claimed; routed decision abstains -> solver | R26 acceptance; R19 threshold gate; R27 shadow | cold-start live probe; R19/R27 tests |
| No bundled artifacts / no author data | empty-store construction; no fixture artifacts in the digest | cold-start probe asserts no starter artifact |

Privacy: the structural layer is local; the learned layer comes only from the installing user's sessions; the
shadow ledger is workspace+root-session scoped and is not read across scopes.

### Synthesized-rule registry (R26)

JSON Schema alone does NOT imply arithmetic or uniqueness invariants: a schema can say the output has a counts
object, not that its values sum to a sibling total. So R26 does not "derive" invariants from schema. It uses a
CLOSED, VERSIONED registry of NAMED SHAPES, each with an explicit truth condition evaluated on (input, output) by
the host. The registry is code (NEW packages/dsh-tool-mode/src/artifact-invariant.ts, INVARIANT_REGISTRY_VERSION
1) and its table is unit-tested one shape at a time.

| Shape predicate (on the DECLARED output schema plus declared flags) | Rule id | Truth condition (machine-checked) |
|---|---|---|
| required counts is an object of integers AND required total is an integer | counts_total | sum of counts values equals total (exact integer equality) |
| perItem:true (R11) OR required array rows/items AND the input's first array field | rows_per_input | output row count equals the length of the first array input; every row is a non-null object |
| any declared output schema | schema_valid | the output passes the host's schema validator for that schema |
| a label property (top level or row item) declares enum | labels_in_enum | every label is a member of the declared enum; all rows distinct when uniqueItems/uniqueLabels is declared |
| probabilities is an array/object whose items declare 0..1 bounds AND the shape is explicitly recognized | probability_sum_one | the probabilities sum to 1 within 1e-6 |

Rules for the registry itself:
- A bare counts object WITHOUT a paired total gets NO rule. No shape matches -> NO rule is rendered (omit, never
  guess). A schema with an unrecognized shape is not a failure; it simply has no synthesized invariant.
- Each rule has id, describe() (the invariant text for the digest) and check(input, output) (the truth condition).
  The rendered "Rule: ..." is bounded by the clause budget and prefers the invariant over the failure list (E48).
- The registry version is committed and asserted by tests; adding a shape is a reviewed code change with its own
  truth-table row, not an inference.
- Author-declared invariants (an explicit artifact metadata field) are a possible future extension, OUT of scope
  for this release; until then only the named shapes above are used.

### Laya shadow mode (R27)

**Why.** The R26 default - abstain and escalate to the solver - is SAFE but DATA-STARVED: an abstention produces
no (prediction, truth) pair, so nothing can measure whether the decision model would have been right. Shadow
mode makes the warm-up data-generating without putting a weak model in the served path.

**Semantics.**
- Laya still runs and returns a result on every decision call, but the result is marked **shadow:true**.
- The router treats a shadow result as ABSTAINED: the served answer is the deterministic route or the solver.
  A shadow prediction NEVER changes a served answer, by construction, on every row - not just in one probe.
- A row is recorded only when a VERIFIED OUTCOME exists, and the outcome's KIND is explicit:
  **rule-verified** (preferred) when the R26 synthesized-rule registry has a rule for the artifact's shape and the
  solver answer passes that rule's machine-checkable truth condition; otherwise **caller-reported** (R24), which is
  labelled as such and is NOT machine truth. The raw solver answer is never an outcome. Graduation accuracy uses
  rule-verified outcomes ONLY; a caller-reported mark can be recorded for reporting but can never, by itself,
  graduate a band (this closes the self-attestation/gaming path the plan already disclaims in R24).
- Shadow mode is PER BAND, not global: the trivial-factual band may graduate while the greeting-nuance band
  stays shadow forever, which is the correct outcome rather than a failure.

**Band definition.** band = the R23 task family + the R20 scope class (for example language:in-scope,
judgment:out-of-scope). The taxonomy is fixed in code and documented; an unknown family/scope produces no band
and no shadow row, so the ledger cannot invent categories.

**Graduation.** A band goes live only when ALL hold: >=100 RULE-VERIFIED shadow samples on that band (the
sample floor counts only the trustworthy kind), rule-verified accuracy >= the reviewed threshold stored in
committed config/shadow-graduation.json with graduationThresholdReviewedAt, and the threshold is reviewed. An
unreviewed threshold keeps the band in shadow and marks graduation BLOCKED (no invented default). A band with
caller-reported samples but fewer than 100 rule-verified samples stays shadow: the graduation record reports both
counts, and the caller-reported count is never used as the accuracy denominator. In live mode, R19's margin gate
still routes unsure cases to the solver: graduation means "route the confident subset", never all-or-nothing.

**Ledger.** NEW .dsh/tool-mode/shadow/<scopeKey>.json, document version 1; scope key = workspace key + root
session (same resolution as artifacts); bounded (default max 2000 rows, evict oldest); row
{band, prediction, shadow:true, at, verifiedOutcome?, outcomeKind:'rule-verified'|'caller-reported'}. A
missing/corrupt ledger turns shadow OFF, logs, and
leaves the served route unchanged (fail-safe, never fail-open). The learner is read-only during a turn,
updated asynchronously and versioned.

**Cost and failure isolation.** The shadow call runs under the same timeout budget as the served decision; if
the decision tool is unavailable, no row is written and the served answer is unchanged. Shadow failures never
surface as task failures. The feature is kill-switched by adoption.shadow (default false) and each band can be
held back individually.

**Prerequisites and sequencing.** R27 depends on R19 (margins for live mode), R24 (the verified-outcome channel)
and R26 (the structural fallback that keeps day one safe). It is P0 by value but scheduled after those
dependencies (O9); until they exist it is BLOCKED, not shipped as if proven.

**Acceptance.** Unit invariants prove: ungraduated band never changes the served route; rows only with verified
outcomes; <100 samples cannot graduate; both conditions graduate only that band; unreviewed threshold keeps
shadow; ledger scoped and bounded. The live fresh-install probe MEASURES and records each band's shadow
accuracy and asserts no served answer changed; it does not assume "below threshold" and does not claim a
percentage. Below 100 samples, graduation is NOT_RUN.

## 2b. Implementation conventions — Effect-first

Standing operator preference (2026-11-22): implement in Effect when possible or applicable. In this plan that is
a rule about HOW a seam is written, not a requirement to rewrite packages that do not use Effect today.

### Applicability map (checked at 0.5.119)

| Package | Effect today? | Convention |
|---|---|---|
| packages/tool-mode-runtime-core, tool-mode-runtime-dsh, tool-mode-runtime-litert, tool-mode-runtime-onnx | YES (effect dependency; covered by npm run lint:effect) | Effect-first for any new code: Context.Service/Reference, Layer.effect or Layer.fromBuild, Schema for config, Schema.TaggedError yielded directly, Effect.gen, Effect.tryPromise for async I/O, acquireRelease for resources, Effect.runPromise / TestClock in tests. Effect v4 style. |
| packages/dsh-tool-mode | NO (Cordis plugin, plain TS) | Do not add Effect silently. Keep the new pure cores plain functions: ranking/preference math, cold-start rule synthesis, shadow graduation math, digest rendering. The extension-side margin/scope mappers are plain TS too. Isolate I/O in small modules. If a component genuinely becomes a long-lived service, raise an ADR and add Effect in this package only. |
| packages/extension-laya | NO (managed-process extension, vendored plain-TS runtime) | Plain TS, sync config load with validation, typed errors as small classes. No Effect dependency for R18-R22. |
| packages/tool-mode-contracts | NO (schema/contract data) | Plain data + validators; never Effect. |

### Consequences for this plan

- The pure decision logic is written effect-free on purpose: it is deterministic, cheap to test, and can be
  lifted into an Effect service later without a rewrite.
- The shadow ledger and cold-start digest are I/O at the edges; if they are later hosted in runtime-core or an
  Effect host service, the wrapper is a Layer with typed errors and a scoped file handle, calling the SAME pure
  core. That is the only planned Effect entry point.
- Extension configuration (decision-thresholds.json) is a plain validated read; it does not need Effect Schema
  today, but the validation function is written so an Effect Schema version can replace it without changing the
  call sites.
- Tests: plain packages use node:test; if Effect code is introduced, use the Effect test conventions
  (it.effect / Effect.runPromise, explicit import) — never a module mock (anti-slop also flags that).
- Lint: when a change touches an Effect package run npm run lint:effect; otherwise run anti_slop_lint on the
  changed files and record an unavailable tool honestly.

## 3. Requirement cards

### R18 (P0) — calibrated confidence or no confidence

**Decision: option (b) now; option (a) deferred (D1, D6).** DEC-04 states the principle explicitly:
"Disabling a confidence field is better than mislabeling it." The runlog's calibration entry shows why
the field is misleading here: 0.5277 (correct), 0.5252 (correct), 0.52 (wrong) are indistinguishable.

Seams:
- `extension-laya/schema/decision-{test,choose,score}.output.json`: drop `confidence` and `calibrated`;
  drop `answer_confidence` from `decision-choose` (the only schema that declares it); require `scope`,
  `abstained`, `probabilities`, `probabilityKind`, `margin`.
- `extension-laya/src/index.ts`: the three local payload builders; `typed-decision.ts` adapters;
  `pure.ts` standard choose; `tool-mode.extension.json` descriptions + versions.
- Standard `decision.choose`: 2.0.0 (`{chosen: integer|null, abstained, scope, margin, reason}`) ONLY if the M0
  surface inventory shows the live `decision_choose` serves the standard contract; otherwise the standard contract
  stays 1.0.0 and the local contracts are the v2 surfaces. The legacy standard `decision.test`/`decision.score`
  stay 1.0.0 either way (recorded out-of-scope; their string-enum confidence is unchanged).
- `dsh-tool-mode/src/jev.ts`: if (and only if) standard v2 ships, remove the bucket mapping, add scope/margin/
  abstention and BUMP `JEV_CONVERSION_VERSION` 1.0.0 → 2.0.0; otherwise no JEV change.

Red tests (write first):
- `packages/extension-laya/tests/decision-v2-contract.test.ts`
  - `decision_test v2 returns no numeric confidence` — assert payload has no `confidence`/`calibrated` and
    validates against the 2.0.0 schema.
  - `decision_choose v2 maps the chosen label and no confidence bucket`.
  - `decision_score v2 maps the level label and carries no confidence`.
  - `every decision payload keeps raw model_probability rows`.
- `packages/tool-mode-contracts/tests/decision-v2-contracts.test.ts`
  - `decision.choose 2.0.0 omits the confidence bucket, requires scope and accepts an abstained result`.
  - `the three changed local contracts declare no confidence field` (scan: local test/choose/score + standard
    choose v2 only; the legacy standard decision.test/decision.score 1.0.0 are excluded and recorded as such).
- `packages/dsh-tool-mode/tests/jev-standard-v2.test.ts` — standard choose output conforms; unknown choice
  still refuses; no bucket invented.

Mutation check: re-add `confidence` to one schema or payload → the contract test goes red.

Acceptance evidence: unit proof that the field is gone (R18's "or the field is removed" arm). The (a) arm — a
100-item labelled judgment set, which does not exist yet and must be BUILT, binned ECE < 0.1 — is NOT_RUN and
BLOCKED until the set exists; no ECE number may appear before then.

### R19 (P0) — margin-gated abstention

Seams: a pure `marginGate(probabilities, threshold)` in `extension-laya/src/pure.ts`, called by choose and batch.
The threshold and its provenance are a COMMITTED, REVIEWED config file NEW
`packages/extension-laya/config/decision-thresholds.json` (`{abstainMargin, abstainMarginReviewedAt, trustMargin,
trustMarginReviewedAt, coverageBudget}`), loaded at activation and exposed on the extension context; the manifest
adds NEW `configurationSchema: "./schema/configuration.json"` if runtime overrides are later wanted, but the
reviewed values ship in the package so no unreviewed default can be injected. A pure gate cannot refuse an
unreviewed threshold, so the loader refuses a file missing `…ReviewedAt` and the extension activation fails closed
with a named error. No default threshold is invented.

M0 prerequisite: the E50a prompt TEXT DOES NOT EXIST in any linked artifact (the note/runlog carry only a 3/6 line
and two illustrative misroutes), so R19 does not "replay E50a". M0 PRE-REGISTERS a NEW task-shape prompt set
(6 dev + 6 held-out, committed with truth before any model call), records each prompt's full decision payload via a
PROBE (tool results, not receipts — receipts record identity, not payloads), fits `abstainMargin` on the DEV half
only, and freezes it with `abstainMarginReviewedAt` before the held-out half is run. The held-out set is the
acceptance set; the dev set is never used for acceptance. Without the committed sets/threshold, R19 is BLOCKED.

Evidence that a copied 0.10 would be wrong here: Laya's mass is near-uniform even when correct. The
runlog calibration entry records `decision_test` = yes with confidence 0.5277 on "Is 2+2 equal to 4?", 0.5252
on "Is water wet?" and 0.5445 on "Is the sky green?" (all correct), plus 0.52 on a WRONG greeting judgment.
(The live numeric `decision_test` is the extension-local surface; the standard 1.0.0 `decision.test` uses a string
bucket. The M0 inventory pins which surface is live.) For a binary question, margin = |2p-1|: 0.5277 -> 0.0554,
0.5252 -> 0.0496, 0.5445 -> 0.089 and the 0.52 wrong answer -> 0.04, so a 0.10 gate abstains ALL FOUR. That is the
supported consequence. (An earlier draft also claimed "a 0.05 gate would pass the wrong one"; that is wrong —
0.05 would abstain it — and the claim is removed.) The threshold must be fitted on the captured, reviewed dev set
and its coverage cost measured; otherwise the gate replaces wrong answers with no answers at a cost nobody measured.

Red tests (`packages/extension-laya/tests/decision-margin-abstention.test.ts`):
- `choose abstains when the top-two margin is below the review threshold` (near-uniform fake probabilities).
- `choose answers when the margin clears the threshold`.
- `abstention returns a null choice and abstained:true, never a low-margin pick`.
- `decision_test abstains on |p_yes - p_no| below the threshold`.
- `a thresholds file without ReviewedAt fails activation closed` and R19 is BLOCKED (no borrowed JEV constant,
  no silent ungated default).
- `the threshold is echoed in the payload so the caller can audit it`.
- `abstention does not lose more correct answers than the reviewed coverage budget allows` (replay with a
  recorded threshold; if the budget is absent, this test is BLOCKED, not skipped-with-a-pass).

Acceptance (held-out only): on the PRE-REGISTERED held-out task-shape set, with the threshold fitted on the DEV
half and frozen, EVERY pre-registered wrong-route case abstains (0 wrong routes) and at least the pre-registered
ambiguous subset abstains; correct answers lost to abstention stay within the reviewed coverage budget. The dev set
is never used for acceptance. A threshold fitted on the held-out set is a review failure, not a pass. Live
execution re-runs the held-out set after release+restart; the unit replay asserts the gate logic, not a new
measurement.

Mutation: remove the gate → the near-uniform test returns a pick and goes red.

### R20 (P0) — scope boundary in the contract

Seams: a pure `scopeOf(text, predicate)` in a new `extension-laya/src/scope.ts`; descriptions in the
manifest and contracts carry the JEV-style boundary (bounded judgment over supplied text; not generation,
arithmetic, dates, multi-hop reasoning, semantic/linguistic nuance); output `scope`.

Detection is deliberately conservative: only direct question patterns for the excluded classes fire, so a
document that merely CONTAINS "thank you" is still in scope.

Red tests (`packages/extension-laya/tests/decision-scope.test.ts`):
- `a greeting/thanks judgment is out of scope, not a coin flip` (the R20 acceptance sentence).
- `arithmetic, date, multi-hop and generation requests are out of scope`.
- `a document containing excluded words but a bounded predicate stays in scope` (false-positive guard).
- `out-of-scope returns abstained:true, a null answer, and scope:'out-of-scope'`.
- `descriptions state the boundary` (manifest/schema text assertion).

Acceptance: `decision_test` on "is this word a greeting" returns out-of-scope/abstained, not a coin-flip
answer; the false-positive guard still passes a document that merely contains excluded words.

Mutation: disable the scope gate → the greeting test returns a verdict and goes red.

### R21 (P1) — native batching

New tool `decision_batch` (extension-local contract 1.0.0, additive):
`{kind:'test'|'choose'|'score', items:[{id?, prompt, options?, levels?}]}` →
`{rows:[{id, decision?/chosen?/score?, scope, abstained, margin, reliability}], probabilityKind, threshold}`.
Abstention uses the REVIEWED config (O7); the batch does not accept a caller-supplied threshold, so a
caller cannot invent a gate. Limits: <=100 items, one tool call/receipt, N internal model calls, results
in input order; atomic (any item fails → the call fails, no partial rows).

Seams (manifest, without these the tool is declared but not callable — dispatch requires an exact
contractId+contractVersion match): NEW `schema/decision-batch.input.json` and
`schema/decision-batch.output.json`; a NEW `tools[]` entry (`name: decision_batch`, contractId, version,
input/output schema paths) and a matching NEW `implementations[]` row in `tool-mode.extension.json`; the
extension-local contract 1.0.0 in code; plus the pure batch mapper and the reviewed-threshold loader.

Red tests (`packages/extension-laya/tests/decision-batch.test.ts`):
- `60 yes/no items produce 60 ordered rows in one tool result` (fake engine counts N invocations, one result).
- `per-row ids are echoed and margins are present`.
- `one low-margin row abstains without affecting its neighbours`.
- `a bad row fails the whole call (no partial batch)`.
- `the batch schema refuses >100 items`.
- `a failing row produces the named error, zero rows, and no top-level receipt` (failure arm).
- `one top-level composition receipt is recorded, with nested per-row receipts` (R12 semantics).

Acceptance: unit proves one-call/N-rows. The live arm is a probe, NOT_RUN until release+restart:
NEW `scripts/probe-decision-batch.mjs` sends 60 yes/no judgments in ONE `decision_batch` call through the CODE MODE
path (`tool_mode_run` binding `decision_batch`, not a direct call) and records: exactly ONE top-level composition
receipt, the per-row nested receipts (R12 semantics; "one call, N rows" means one top-level call, not one receipt
row), all 60 rows, elapsed wall and per-item budget. Failure arm: an invalid row must produce the named error, zero
rows, and NO top-level receipt (receipts exist only on success, so receipt-count alone cannot detect failure).
PASS only under the 120 s Code Mode deadline measured on that wrapper path; a missing script/rows is BLOCKED.

### R22 (P1) — per-item margin emission

Seams: `reliability = margin >= trustMargin ? 'confident' : 'tentative'` in the same pure gate; emitted per
batch row and on single decisions; `trustMargin` is REVIEWED configuration with `trustMarginReviewedAt`, never
an invented default (same rule as R19). The evidence is split: E49 recorded 9 confident / 51 tentative rows and
did NOT state that the 9 were correct; E40 (a different experiment) recorded that all 9 WRONG rows were tentative
and all confident rows were right. The decision margin must earn its own separation on the NEW set; the artifact
flag is not evidence for Laya's margin.

M0 prerequisite: build a NEW labelled decision set (R22's acceptance explicitly excludes E49, which is a language
set with a binary artifact flag). Under NEW `verification/fixtures/decision-model/r22/`: >=40 rows with prompt,
options/levels, a human-verified answer, and a human label `must-recheck` vs `trust` (ambiguous/homograph rows are
the must-recheck rows), reviewed before any margin is observed. Margin definition is fixed: `p_top1 - p_top2` for
k-way; `|p_yes - p_no|` for binary.

Red tests (`packages/extension-laya/tests/decision-margin-abstention.test.ts` + a replay fixture test):
- `high-margin rows are confident, low-margin rows are tentative` (fake rows).
- `on the held-out half, tentative contains every must-recheck row and at most K trust rows` (pre-registered
  tolerance; replay).
- `trusting confident rows costs no accuracy on the new set` (replay).
- `margin is the top-two gap, not the top probability`.
- `the must-recheck label comes from the human set, not from the tool's own output`.
- `on the held-out half, tentative contains every must-recheck row and at most K trust rows` (pre-registered
  tolerance; a dev-fit threshold is used, never refit on held-out).
- `the label file records blind:true and the reviewer did not see margins` (documented check; otherwise BLOCKED).

Acceptance (held-out, tolerance pre-registered): the NEW set is split into a dev half (for `trustMargin`) and a
held-out half (acceptance). On the held-out half, the tentative set must CONTAIN every `must-recheck` row and may
contain at most K `trust` rows, where K is a pre-registered tolerance (for example <=20% of trust rows), and
trusting the confident rows costs no accuracy. "Exactly equal" is NOT the acceptance: with margins in a ~0.015
band, exact set equality is only satisfiable by fitting the threshold to the label vector, which violates the
no-tuning rule. The labels are written blind (the labeler does not see margins or model outputs); if blindness is
not documented, R22 is BLOCKED. E49 remains a separate regression test for the artifact reliability flag. Until
the set exists (M0), R22 is BLOCKED. The live probe repeats the held-out replay; it is a re-execution, not new
evidence.

### R23 (P1) — tiered task-shape router

Implemented as R23 states, in order: (1) deterministic shape heuristic; (2) the R19 margin-gated Laya
(R18/R19/R20 applied); (3) the solver as the final router. The router output is a tool-family hint that REPLACES
the fixed "Use X" line. New pure module `packages/dsh-tool-mode/src/task-router.ts` (NEW) + new config block
`adoption.router` (NEW; the existing key is `adoption.digest`, index.ts:929).

**Tier-1 pattern registry (committed and versioned).** The deterministic tier is not an implicit heuristic: its
mapping lives in NEW packages/dsh-tool-mode/config/task-shape-patterns.json with {version, reviewedAt, rules[]}.
Each rule is {id, family, cues:[regex], negatives:[regex]}; rules are ordered by specificity (most specific first);
the FIRST matching rule wins; a rule requires at least one cue match and no negative match; zero matches or two
rules at equal specificity produce NO family (abstain). The file is reviewed before M4 like the thresholds, and
every change bumps the version/reviewedAt. Initial mapping (final regexes committed in the file, not invented in
review):

| Family | Positive cues (examples) | Negative cues |
|---|---|---|
| language | count(s) per language; language of each; how many languages; detect (the) language | translate; greeting |
| extraction | extract .* (into|as) JSON; fields .* schema; parse .* into (a )?(record|object) | summarize; rank |
| rerank | rank .* by relevance; top-k; most relevant; reorder .* relevance | extract; transcribe |
| embedding | embed; cosine similarity; cluster; near-duplicate; semantic search | OCR; transcribe |
| transcription | transcribe; speech-to-text; audio .* (to|into) text | describe the image; extract |
| vision | describe (the )?image; what is in (this|the) image; screenshot; OCR | transcribe; rank |
| judgment | is (this|it) .* (yes|no); classify each; decide whether | greeting; thanks; translate |
| planning | plan the tool calls; propose tool calls | describe the image; transcribe |

The report's own task-shape examples are the dev cases; the held-out set is separate. The acceptance records tier
1's decisions/abstentions per prompt from this file, so "tier 1 alone" can be audited.

E50 evidence is a GATE, not a redesign: Laya classified task shape 3/6 and Needle 1/6, and Laya's mass is
near-uniform, so tier 2 is expected to abstain on the ambiguous cases. Tier 2 is enabled only when R19's reviewed
threshold exists; tier 1 decides what it can; everything else falls through to tier 3 (the solver), which is the
requirement's own third tier. No silent substitution of the required tier 2.

Output: `{family, tier, margin?, rationale}`; digest line `Task shape: <family> — try <tool> first.`

Red tests:
- `packages/dsh-tool-mode/tests/task-router.test.ts` — the DEV task-shape prompts route correctly or abstain; an
  unrelated prompt yields no family; tier 1 never guesses from one ambiguous word; each rule in the committed
  pattern file has a positive and a negative case; zero/ambiguous matches abstain; the file's version is asserted.
- `packages/dsh-tool-mode/tests/task-router-tier2.test.ts` — a fake R19-gated judge decides above threshold,
  abstains below it and falls to tier 3; a judge failure abstains, never breaks prompt assembly.
- `packages/dsh-tool-mode/tests/task-router-digest.test.ts` — replace mode renders exactly one directive (no
  router line beside a "Use X" line); off mode leaves the digest unchanged; the R14 directive is restored when the
  router abstains.
- `packages/dsh-tool-mode/tests/task-router-gate.test.ts` — tier 2 cannot run without the reviewed R19 threshold;
  an unreviewed gate falls through and cannot be counted toward acceptance.

Acceptance (held-out only): the M0 set is split into 6 dev / 6 held-out task-shape prompts (kept separate from the
unit fixtures). On the HELD-OUT half, tier-1 + tier-2-with-abstention routes >=5/6 correctly with zero wrong
routes before tier 3. Report tier 2's contribution separately (decisions/abstentions); if tier 1 alone meets the
bar, that is recorded as "tier 2 contributed nothing on this set" — not hidden, and not a substitute design. If the
held-out acceptance fails, R23 is BLOCKED with the measurement and an amendment request (O3); it is never marked
satisfied by dev-set results or a substituted tier.

### R24 (P2) — rank by verified preference

Seams: `artifact-usage.ts` rows gain `verifiedCorrect`, `overridden`, `lastVerifiedAt`, `verifiedBy`,
`verificationScope` (document version 2; reader accepts version 1 with zeros; the row is keyed per
(name, digest, scopeKey) so one workspace's marks cannot change another's ranking); `recordVerification()`; a new
`record-verification` action on `tool_mode_tools`/`tool_mode_workflows` with
`outcome:'correct'|'overridden'`, `verifiedBy` (caller identity/kind) and the caller's scope. Because those tools are
MODEL-VISIBLE, the record is explicitly CALLER-REPORTED: it is not machine truth. The action is refused when no
caller identity/scope is available, and any operator/CLI-only variant is a separate surface (named in the card).
The digest must label the evidence "caller-verified" so it is never read as an independent check.
`adoption-digest-ranking.ts` preference key; digest gains `Cheapest verification: <route>` by refactoring the
existing R11 route logic (today inside the caveat/supporting helpers in `library-digest.ts`, not an exported
helper) into a public wrapper.

Recording trigger (SF-4): the action is called when the solver has verified an artifact's output against the
artifact's stated rule/source (per-item rows checked) or overridden it. The plan does NOT infer this from prose.
Rate = `verifiedCorrect / (verifiedCorrect + overridden)` PER SCOPE; unverified uses are excluded from the rate
and only order rows with no verifications. O4 is resolved to the recommended arm: prefer verified rate, then R14
evidence; every eligible artifact stays listed.

Red tests:
- `packages/dsh-tool-mode/tests/preference-ranking.test.ts` — a 10-use/9-verified artifact outranks a
  100-use/0-verified one; recency breaks equal rates; zero-verification rows keep R14 order; a row with a
  worse verified rate does not win on raw uses.
- `packages/dsh-tool-mode/tests/artifact-verification-record.test.ts` — recording is scope-checked, attributed
  (caller identity required), bounded, durable, and a version-1 document upgrades without data loss; a mark in
  scope A does not change scope B's rate; the digest labels the evidence "caller-verified".
- `packages/dsh-tool-mode/tests/digest-cheapest-route.test.ts` — the cheapest route is surfaced for the top
  artifact regardless of which artifact ranks first.

Acceptance: after N recorded uses with verifications, the digest's primary artifact is the one with the highest
verified-correct rate, not the highest raw count; the cheapest verifiable route is present regardless of rank.

Note (D5): this changes ORDERING only; every eligible artifact stays listed, consistent with the
"no tool demoted" rule. The annotation fallback (a `Preferred: X` line with unchanged ordering) remains available
if the operator rejects O4's recommended arm.

### R25 (P0) — speech and vision on real fixtures

Fixtures (verified present): `D:\DEV\dsh-temp\english-16k.wav` (108 KB), `D:\DEV\dsh-model-as-tool\.tmp-real-corpus\imf-spoken-word.wav`
(2.3 MB), `D:\DEV\describe-probe.jpg`, `D:\DEV\dsh-context-analysis\docs\context-command.png`.

Steps:
1. **Baseline (M0, no release):** NEW `scripts/probe-speech-vision.mjs` (not present today) calls
   `stt_transcribe` on both audio files and `describe_image`/`mirage_describe`/`mirage_ocr` on both images; writes
   NEW `verification/results/decision-model/speech-vision-baseline.json` with statuses and raw outputs. Until the
   script and directory exist, R25 is BLOCKED.
2. **Ground truth (BLIND):** operator reviews a short expected phrase/label set per fixture into
   `verification/fixtures/decision-model/*.expected.json` (`reviewedAt`, reviewer, `blind: true`) BEFORE the
   acceptance run AND WITHOUT seeing the baseline outputs: the M0 baseline file is stored sealed (checksum in the
   record) and is not opened for ground truth; the reviewer listens/reads the source independently. The probe
   compares token overlap/expected labels; no blind expected file → status BLOCKED.
3. **Acceptance probe:** same calls on the released build; non-empty + expected-content match; adoption is a
   separate neutral-solver probe (section 5).
4. **Defects:** any failure gets its own red test in the owning package first (e.g. a WAV header case in
   `extension-desert-ant-voz/tests`), then the fix.

Red tests (only for defects; the probe itself is not a test): `packages/extension-desert-ant-voz/tests/*fixture*`
for audio edge cases the probe surfaces; `packages/harness-vision/tests/*fixture*` for image content.

Acceptance: adoption >=1/2 per family with receipts naming the tool; correctness against the BLIND reviewed
ground truth (`blind:true` recorded before baseline outputs were opened); otherwise the status is FAIL, not
"weak". If the expected files were written after the outputs were visible, R25 is BLOCKED, not PASS.

### R26 (P0) — cold start: the structural layer carries day one

Design of record: **section 2a** (cold-start principle, Layers 0-2, the rule-to-test table, privacy). Seams:
- NEW `packages/dsh-tool-mode/src/cold-start-digest.ts`: when the caller-visible artifact set is empty, emit the
  catalog-by-capability line (R16 already provides it) + a deterministic routing hint (R23 tier 1) + the
  synthesized rule; never an empty "Use X" line and never a starter artifact set.
- `adoption-digest-ranking.ts`: at all-zero uses, capability preference (perItem > aggregate) is the fallback
  order, not rank-by-zero.
- Evidence text: "no usage yet" — never "0 uses, 0 failures".
- Synthesized decision rule: resolve the artifact's declared shape through the CLOSED, VERSIONED registry in
  section 2a (counts_total, rows_per_input, schema_valid, labels_in_enum, probability_sum_one), render the matching
  invariant as `Rule: ...`, and OMIT rather than guess when no shape matches. JSON Schema is never used to infer an
  arithmetic invariant.

Red tests:
- `packages/dsh-tool-mode/tests/cold-start-digest.test.ts` — empty authoring store → the digest has the catalog
  line + routing hint, not empty; no "Use " directive; no "0 uses, 0 failures"; a declared aggregate artifact gets
  the synthesized rule; a perItem artifact outranks an aggregate at zero uses.
- `packages/dsh-tool-mode/tests/synthesized-rule.test.ts` — a truth table with one row per registry shape:
  counts_total, rows_per_input, schema_valid, labels_in_enum, probability_sum_one, each with a passing and a
  failing output; a BARE counts object without a paired total yields NO rule; an unknown shape yields no invented
  rule; the registry version is asserted; the rendered Rule fits the clause budget.
- Wiring: `systemPrompt` assembly with an empty store contains the structural text and never throws.

Acceptance (live): fresh-install probe with a REPRODUCIBLE setup — isolated profile/home, empty authoring store,
default config (no restored drafts/offers, no inherited artifacts), auto-keep enabled — runs one neutral task. Pass:
the digest has the catalog line + routing hint, the ROUTED decision is abstain->solver (shadow predictions may
still be produced per R27), the solver completes the task, auto-keep records the first artifact. No "0 uses,
0 failures", no rank-by-zero, no bundled artifacts, and no claimed calibration. Status: NOT_RUN until
release+restart.

### R27 (P0) — shadow-mode warm-up, per band

Design of record: **section 2a** (why shadow, semantics, band taxonomy, graduation, ledger, failure isolation,
acceptance). Seams: a bounded shadow ledger + hooks in `task-router.ts`:
- Ledger: NEW `.dsh/tool-mode/shadow/<scopeKey>.json`, document version 1, bounded rows
  (default max 2000, evict oldest), scope key = workspace key + root session (same resolution as artifacts).
- Band: a stable key composed of the R23 task family + the R20 scope class, e.g. `language:in-scope`,
  `judgment:out-of-scope`; membership is the router's family+scope for that turn. The taxonomy is fixed in code and
  documented; an unknown family/scope yields no band and no shadow row.
- Row: `{band, prediction, shadow:true, at, verifiedOutcome?, outcomeKind:'rule-verified'|'caller-reported'}`.
  The outcome is attached only when a verified outcome exists for the same run/artifact; `outcomeKind` says which
  signal produced it. RULE-VERIFIED (the R26 registry rule passed on the solver answer) is preferred; R24
  CALLER-REPORTED is a labelled fallback, never machine truth.
- Graduation: per band, >=100 RULE-VERIFIED samples AND rule-verified accuracy >= a REVIEWED threshold in
  committed `config/shadow-graduation.json` with `graduationThresholdReviewedAt`. Caller-reported samples are
  recorded and reported but are NOT in the accuracy denominator and can never graduate a band alone. An unreviewed
  threshold returns the band to shadow and marks graduation BLOCKED (no invented default).
- In shadow, the model result is returned with `shadow:true`; the ROUTER treats it as abstained, so the served
  answer is the deterministic/solver route. Learner is read-only during a turn, updated async, versioned.

This also resolves the R26(5)/R27 contradiction: R26's "decision model abstains" means the ROUTED decision is
abstain->solver; R27 adds that the model still produces a `shadow:true` prediction that is recorded.

Red tests:
- `packages/dsh-tool-mode/tests/shadow-mode.test.ts` — an ungraduated band's prediction never changes the served
  route; a shadow row is recorded only with a verified outcome; <100 RULE-VERIFIED samples cannot graduate;
  caller-reported-only samples (any number) cannot graduate; both conditions graduate only that band; a graduated
  band still abstains on low margin; an unreviewed graduation threshold leaves the band shadow and is BLOCKED;
  a rule-verified outcome overrides a conflicting caller-reported mark for the same row.
- `packages/dsh-tool-mode/tests/shadow-privacy.test.ts` — the ledger is written and read only within the same
  workspace+root-session scope key; a cross-scope read returns nothing; eviction is bounded.
- Ledger invariant: every row carries `shadow:true`, and the router's served-answer path never reads the ledger
  (asserted by an integration test over a recorded run, not by one sample).
- Extension side: `decision_test` gains nothing new; shadow orchestration lives in tool-mode, so the extension
  contract stays R18-compatible.

Acceptance: the GRADUATION LOGIC is proven by the unit invariants above (rule-verified sample floor, reviewed
threshold, per-band, low-margin abstention, caller-reported exclusion). The live fresh-install probe MEASURES and
records the bands' rule-verified shadow accuracy and asserts no served answer changed; it does NOT assume "below
threshold" or claim a percentage. If fewer than 100 RULE-VERIFIED samples exist, graduation is NOT_RUN, not PASS.
NOT_RUN until release+restart.

Sequencing: R27 depends on R19 (margins), R26's synthesized-rule registry (rule-verified outcomes) and R24's
caller-reported fallback, plus R26's structural fallback. Its P0 priority is recorded, but it cannot be proven
before those dependencies; it is scheduled last and marked BLOCKED until they exist (O9).

## 4. Sequencing and milestones

| Milestone | Content | Version(s) | Gate before release |
|---|---|---|---|
| M0 | Surface inventory (which contract the live decision tools serve); PRE-REGISTERED NEW task-shape set (6 dev + 6 held-out) and margin dev/held-out decision sets (the E50a prompts do not exist); committed reviewed thresholds + coverage budget + graduation threshold + R23 pattern file v1; R25 baseline; R26 cold-start baseline | none | prompts/sets/patterns + review records committed BEFORE any probing; no code |
| M1 | describe-attribution TDD fix + R18(b) + R20 + R19 + R22 — one extension release | extension-laya 2.0.0; local contract versions 2.0.0; tool-mode 0.5.120 for the describe fix; standard decision.choose 2.0.0 NOT needed per M0 inventory (local-only) | contract/extension/full suites; attribution test; R19 dev-fit/held-out replay; R22 held-out replay |
| M2 | R21 batch + live 60-item probe | extension-laya 2.0.0 (R21 is additive and ships in the SAME combined 2.0.0 release — no separate 2.1.0 was cut) | batch tests; probe script validated; live probe NOT_RUN until install+restart |
| M3 | R25 acceptance (P0) | none (probe) | release installed + restart; blind ground truth + probe + adoption |
| M4 | R23 three-tier router + R26 cold-start digest | tool-mode 0.6.0 | router/cold-start tests; pattern file reviewed + invariant registry truth table; held-out R23 acceptance or BLOCKED + amendment; CONFINEMENT EVIDENCE RE-RECORDED |
| M5 | R24 preference ranking + R27 shadow mode | tool-mode 0.7.0 | preference/shadow tests; rule-verified graduation trust chain (caller-reported cannot graduate); CONFINEMENT EVIDENCE RE-RECORDED; live probes; rollback rehearsal |

Order note: M0 must precede M1 because the E50a prompt text does not exist in any linked artifact — the task-shape
and margin sets are NEW, pre-registered fixtures, and the thresholds are fitted on their DEV halves only. P0 R25
acceptance (M3) deliberately precedes P2 R24 (M5); it runs after the M2 release + restart. R26's structural fallback
uses R23 tier 1 ONLY, so it does not depend on tier 2's acceptance; R27 is last by dependency despite P0 value
(O9). Contract bumps are conditional (D2): local-only by default, standard decision.choose only if the M0 inventory
shows the live tool serves it; a conditional standard bump forces the coupled-install gate in section 8.

### M0 findings (2026-11-22, recorded in docs/decision-model-m0-inventory.md and verification/results/decision-model/baseline.json)

- Live host: PID 2392, started 2026-11-22T09:27:03; tool-mode 0.5.119; contracts 0.1.1; SDK 0.1.5; catalog revision 17.
- Deployed extension-laya is 1.0.3 (1.0.1/1.0.2/1.0.3 in the store; the source package is 1.0.4 but NOT deployed).
  The exact active-version pointer is UNVERIFIED (state.activeVersions empty); verify the installed version before any
  restart.
- The live decision_* tools are the EXTENSION-LOCAL contracts (label + numeric confidence payloads), not the built-in
  standard contracts. tool_mode_describe currently reports the built-in decision.choose/test/score@1.0.0 because a
  name-keyed host fact map wins over the extension's declared contract ids. That is a discovery-attribution defect:
  M1 adds a TDD fix (extension-declared contract facts win for extension tools) before any contract change.
- Consequence for D2/O2: at this deployment the standard decision.choose v2 is NOT needed; M1 changes the local
  contracts only. A standard v2 remains conditional on a future deployment that actually serves standard
  decision_choose.

### M1/M2 implementation status (2026-11-22)

- Describe attribution + contract-version reporting fixed in tool-mode 0.5.120 (historical). The released
  M4/M5 lineage is now host **0.7.2** and extension **2.1.0** (see the Release state section); 0.6.0/0.7.0/0.7.1
  were intermediate releases superseded by the current one. The old 2.0.0/0.6.0 status notes below are historical.
- extension-laya 2.0.0: local contracts v2 (no confidence; margin/scope/probabilityKind/abstainMargin;
  marginThreshold/reliability), R20 scope gate (incl. arithmetic equations, ISO dates, polite generation),
  R19 reviewed-threshold loader + gate (BLOCKED on the proposed config by design), R22 replay BLOCKED on
  draft-unreviewed fixtures, R21 decision_batch (schemas/manifest/implementation).
- Packaging: both packages ship `config/`; extension package and manifest agree on 2.0.0; packaging tests pin it.
- Evidence: host suite 2271 pass / 0 fail / 7 skipped; all-package typecheck 0; build ext+host 0; confinement
  evidence re-recorded; per-requirement status artifacts in verification/results/decision-model/.
- NOT done: operator review of thresholds/fixtures (R19/R22 BLOCKED), live probes (no install/restart), and
  M3–M5 (R23–R27).

### M4/M5 core status (2026-11-22)

- **R23:** reviewed-only pattern loader, deterministic first-match classifier (abstains on ambiguity), tier 2
  only with an injected R19-gated judge, tier 3 no hint; `adoption.router` off|replace emits one directive.
  Acceptance BLOCKED: committed pattern file is PROPOSED and the tier-2 E50a gate has not run.
- **R26:** closed five-shape invariant registry (v1) + structural cold-start digest (catalog + routing hint +
  at most one Rule; "no usage yet"; no starter artifacts) + zero-usage perItem>plain>aggregate ranking;
  integrated. Fresh-install structural probe **PASS** (16/16 checks; function-level, prompt-embedded section
  still needs an operator restart).
- **R22:** replay now measures the confident-row accuracy cost (`expectedAnswer`/`actualAnswer`/`correct`,
  all-or-none over trust rows, `R22_PARTIAL_ACCURACY` when partial, `accuracyChecked`/`confidentCorrect`/
  `confidentTotal`/`confidentAccuracyCostOk`). The real replay stays BLOCKED on draft-unreviewed fixtures.
- **R24:** WIRED. artifact-usage document v2 (verifiedCorrect/overridden/lastVerifiedAt/verifiedBy/
  verificationScope; per-(name,digest,scopeKey); v1 upgrade), `recordVerification`, model-visible
  `record-verification` labelled caller-reported, verified-rate-first ranking with R14 tie-break, digest
  `Caller-verified: X of Y` + `Cheapest verification: <route>`; the R3 pointer stays the final line. Seeded
  live acceptance probe NOT_RUN.
- **R27:** shadow ledger (fixed band taxonomy, verified-outcome rows only, bounded 2000, scope key,
  corrupt=disabled) + per-band graduation (>=100 rule-verified AND reviewed threshold) + router shadow hooks
  + **served-path withholding**: local contracts gain optional `shadow` (2.1.0); the host wraps
  `decision_test`/`decision_choose_local`/`decision_score` when `adoption.shadow` is enabled and the band is
  ungraduated, returning `shadow:true`, a null answer, `abstained:true`, with probabilities preserved. Ledger
  row recording still needs a verified-outcome correlation (no call-time outcome); live probe NOT_RUN.
  A **declared-schema guard** (0.7.1) prevents the host adding `shadow` to an older extension's payload, and a
  mounted-host integration test proves the withheld shape through the real publication/dispatch path (canned
  provider; no live inference claimed). A `record-shadow-outcome` action writes CALLER-REPORTED rows per scope
  (refuses a `rule-verified` claim; corrupt ledgers are never overwritten). Rule-verified rows still need a
  machine-check/correlation channel, so caller-reported rows can be reported but never graduate a band.
- **R19:** replay/coverage harness added (reviewed+blind provenance, captured vectors, reviewed budget);
  the real fixture replay stays BLOCKED while the task-shape fixtures are draft-unreviewed.
- **R25:** baseline probe attempted: **BLOCKED** with 0 model calls (voz/mirage owned by live PID 2392;
  harness-vision absent from the temp store). No correctness/adoption claim.
- Evidence: host suite **2312 pass / 0 fail / 7 skipped** (2319 tests); package typecheck 0; builds 0;
  confinement evidence re-recorded; focused M4/M5 suites 49/49.

### M3 comparison status (2026-11-22)

- `scripts/compare-speech-vision.mjs` + `scripts/lib/speech-vision-compare.mjs` implement the blind
  expected-vs-observed comparison: operator `*.expected.json` with parseable `reviewedAt`, non-empty
  `reviewer`, `blind:true`; a required `--min-overlap` (no default); token F1 for transcripts/descriptions,
  line containment for OCR; BLOCKED on a missing/non-PASS baseline, missing expected files, bad provenance or
  an absent threshold; FAIL only below threshold. 9 unit tests + mutation.
- Real run: **BLOCKED** — the baseline probe recorded 0 model calls (live host owns voz/mirage; harness-vision
  absent from the temp store) and no blind expected files exist. No correctness or adoption claim.

### Release state (2026-11-22)

- Published: **@try-works/extension-laya@2.1.0** and **@try-works/dsh-tool-mode@0.7.3** (0.7.3 wires the
  shared verified-rate comparator into production ranking; earlier patches added the schema guard and
  caller-reported outcome channel; npm user `try-working`; integrities in
  `verification/results/decision-model/release-install.json`).
- Host **0.7.3 installed from the registry on disk** in the web profile (tarball integrity verified, previous
  directory backed up, profile dependency updated) and **restarted 2026-11-23** (new PID 33924).
- Extension **2.1.0 published but NOT installed** (store still has 1.0.1-1.0.3). The offline CLI has no installer
  attached, the running host owns the store, and the GUI is 401 to the agent; the operator must install it
  through Settings → Extensions.
- **Host restart: DONE 2026-11-23.** **Live probes: BLOCKED** on extension 2.1.0 (decision tools are still the
  old 1.0.0 contracts). R19/R22/R23/R25/R26/R27 acceptance additionally needs operator review.

Baseline evidence: before any probe, record the listener PID + start time and the installed package versions.
Independently re-verified at plan time: listener PID 2392 started 2026-11-22T09:27:03; the profile pins
`@try-works/dsh-tool-mode` 0.5.119. The claim that the live prompt carries the 0.5.119 capability line is observed
in-session, not recorded as an artifact. Store all of it in `verification/results/decision-model/baseline.json` and
re-check on restart; a missing record makes live probes BLOCKED.

## 5. TDD protocol (per requirement)

1. Write the red test(s) named in the card; run the focused command and capture the failing output.
2. Append the episode to `verification/tdd-red-evidence.md` (command, test ids, observed failure).
3. Implement the minimum seam; focused tests green.
4. Mutation check: revert one guard/field → the new test must fail; restore.
5. Adjacent suites for the touched package; then `npm test`.
6. Typecheck (`npm run typecheck`), build (`npm run build`), `anti_slop_lint` on the changed files; if an
   Effect package is touched, also `npm run lint:effect` (see section 2b).
7. `npm run verification` (regenerates artifacts) and the verification chain (section 6).
8. Only then bump/version, publish, install, restart, probe.

Test placement: contracts tests in `packages/tool-mode-contracts/tests`; extension behaviour in
`packages/extension-laya/tests`; host/digest/router in `packages/dsh-tool-mode/tests`. All suites use
isolated temp state (the probe-isolation guard enforces it mechanically).

## 6. Verification matrix and commands

| Layer | Command | What it proves |
|---|---|---|
| Focused | `npx tsx --test packages/extension-laya/tests/decision-*.test.ts` | the new behaviour |
| Contracts | `npm run test:contracts` | schema/contract compatibility + registration |
| Extensions | `npm run test:extensions` | every extension still validates |
| Host | `npm run test:integration:dsh`; focused: `npx tsx --test packages/dsh-tool-mode/tests/task-router*.test.ts packages/dsh-tool-mode/tests/cold-start*.test.ts packages/dsh-tool-mode/tests/shadow-*.test.ts packages/dsh-tool-mode/tests/preference-*.test.ts` | digest/router/authoring/cold-start/shadow integration |
| Full | `npm test` | all suites (record counts) |
| Types | `npm run typecheck` | all packages |
| Build | `npm run build` | all packages compile |
| Evidence | `node scripts/record-confinement-evidence.mjs --out packages/dsh-tool-mode/verification/ptc-confinement-evidence.json` | required after ANY tool-mode version bump |
| Artifacts | `npm run verification` then `npm run verify:built`, `npm run verify:docs`, `npm run verify:verification`, `npm run verify:manifests` | generated docs/indexes current |
| Packed | `npm run verify:packed` | clean-project install still works |
| Release gate | `npm run verify:release` | recorded gate; must be green before publishing |
| Lint | `anti_slop_lint` per changed file | low-evidence patterns; record "unavailable" honestly if oxlint is absent |

Status evidence for each requirement goes to NEW `verification/results/decision-model/<id>.json` as
`{requirement, tests, status, evidence, recordedAt}`; the summary table updates in
`verification/results/decision-model/README.md`. These are run records, not prose claims.

## 7. Live probe protocol

Prerequisite: the released packages installed from the REGISTRY into the web profile, the operator has
restarted, and the listener PID/start time is recorded (a restart claim is verified, never assumed).

- **R18/R19 (NEW held-out task-shape set):** the E50a prompts do not exist; M0 pre-registers a new 6 dev + 6
  held-out set. The live probe runs the HELD-OUT half with the real model, recording chosen/abstained/margin per
  prompt; pass = 0 wrong routes, the pre-registered ambiguous subset abstains, and the reviewed coverage budget is
  met. The dev half is never used for passing.
- **R22 (NEW held-out set):** replay the M0 held-out half with the frozen threshold; pass = tentative CONTAINS all
  must-recheck rows, at most the pre-registered K trust rows are tentative, and confident rows cost no accuracy.
  E49 is NOT used for R22.
- **R21:** one `decision_batch` call with 60 items through the CODE MODE wrapper; record exactly one top-level
  composition receipt + nested per-row receipts, all 60 rows, elapsed wall and per-item budget; run the failure arm
  (named error, zero rows, no top-level receipt). PASS only under the 120 s Code Mode deadline on that path.
- **R23 (NEW held-out set):** tier-1-only and tier-1+tier-2 runs on the 6 HELD-OUT task-shape prompts; record the
  committed pattern file's version/reviewedAt and the per-prompt rule id that fired; check the routed family matches
  the actual tool call; pass >=5/6 correct with zero wrong routes; report tier 2's contribution separately;
  otherwise BLOCKED + amendment request (O3).
- **R25 adoption:** n=2 fresh solvers per family, neutral prompt naming only the fixture path and task; no
  tool named; adoption read from `model_tools action:'receipts'`; correctness against reviewed ground truth;
  no edits between runs.
- **R24:** seed two artifacts with different verified rates; use `record-verification` with caller identity and
  scope; confirm the digest's primary artifact, the "caller-verified" label, and the cheapest-route line; confirm a
  second scope does not inherit the marks.
- **R26:** reproducible fresh install (isolated profile/home, empty authoring store, default config): the digest
  renders the catalog line + routing hint, no "Use X", no "0 uses, 0 failures"; a declared artifact shape gets its
  synthesized Rule from the registry (and an unrecognized shape gets none); the ROUTED decision is
  abstain->solver (shadow predictions may still be produced); the solver completes the task; auto-keep records the
  first artifact; no calibration is claimed.
- **R27:** fresh install: shadow rows are recorded per band with `shadow:true`, `outcomeKind` and verified outcomes
  where available, and none changes the served answer; rule-verified accuracy is MEASURED and recorded, not
  assumed; caller-reported counts are reported separately and excluded from the denominator; a band graduates only
  at >=100 RULE-VERIFIED samples + reviewed threshold; otherwise graduation is NOT_RUN/BLOCKED.

Every probe writes a JSON artifact with `{status, command, fixtures, expected, observed, recordedAt}` and
leaves BLOCKED/NOT_RUN when a prerequisite is missing.

## 8. Release, versioning and rollback

- Versions: contracts PACKAGE 0.1.1 → 0.2.0 IF the conditional standard v2 ships (tool-mode bundles it, so the
  host must be rebuilt); extension-laya 2.0.0 (M1) → 2.1.0 (M2); tool-mode 0.6.0 (M4) → 0.7.0 (M5). A contract
  version (2.0.0) is not a package version; do not conflate them.
- Atomic-install gate (adversarial finding: the registry keys validators by contract name and dispatch matches
  the version EXACTLY, so v1 and v2 cannot coexist): publish contracts → extension-laya → tool-mode; verify each
  tarball HEAD; install ALL of them into the profile; verify the installed `package.json` versions and the
  extension's `contractVersion`; ONLY THEN the operator restarts. If any piece is missing or mismatched, DO NOT
  restart — the old host keeps working. A new host with an old extension is fail-closed (`no-implementation` for
  the standard tool), never silently mis-validated. There is no dual-version window; the earlier draft's "keep v1
  definitions" was wrong and is removed.
- Registry propagation is verified by polling `npm view <pkg>@<version> version` AND a HEAD on the tarball before
  `pnpm install`; install only from the registry. Record the resolved integrity/hash, not just the version.
- Profile pins move together: profile `package.json` + profile `pnpm-workspace.yaml` `minimumReleaseAgeExclude`
  (both are PROFILE-side, not in this checkout).
- Tool-mode version bump closes the Code Mode gate: re-record confinement evidence BEFORE the host suite (M4/M5
  gates above) and before `prepublishOnly`, otherwise mass failures/refusals are a gate artifact.
- Kill switches (documented defaults): `adoption.router.mode: 'off'`, `adoption.shadow: false`,
  `adoption.preference.verify: false`; each feature is enabled only after its milestone acceptance. A failed probe
  flips its switch off without a code rollback.
- Rollback (rehearsed once before M1 ships): reinstall the PREVIOUS contracts/extension-laya/tool-mode pins, verify
  the installed versions, restart, and run a smoke decision call; record the rehearsal in
  `verification/results/decision-model/rollback.json`. The old extension 1.0.4 must be part of the rollback set;
  a tool-mode rollback alone is insufficient when the contract version changed.

## 9. Regression guardrails

Run and report: `digest-r11-r13`, `r14-r15`, `on-device-surface`, `describe-per-item`,
`offer-session-key`, `receipts-caller-session`, `library-digest`, `adoption-directive-digest`,
`digest-dead-route`, plus the full host suite.

Structural guard (R26): with an empty authoring store, `systemPrompt` assembly still contains the catalog line
and never contains "0 uses, 0 failures" or a rank-by-zero ordering; the on-device capability index still renders
every registered class (the no-demotion rule).

New clause-grammar regression (E48/E49 are shipped behaviour, currently untested as a composed clause):
`packages/dsh-tool-mode/tests/digest-clause-grammar.test.ts` — an author verification of the form
`Verify: ... Rule: ... Flag: trust confident, check tentative` renders VERBATIM, in order, without
truncating the Rule or Flag part inside the 240-character budget; a clause that exceeds the budget keeps
the Rule (the invariant) in preference to the failure list. This is additive: it must not change the
digest's line count, the R8 aggregate caveat, or the R13 evidence wording.

## 10. Traceability

| Req | P | Red test(s) | Unit evidence | Live evidence | Status at plan time |
|---|---|---|---|---|---|
| R18 | P0 | decision-v2-contract, decision-v2-contracts, jev-standard-v2 | field absence | 100-item ECE: NOT_RUN (set must be built) | planned |
| R19 | P0 | decision-margin-abstention | NEW dev/held-out replay | held-out probe | BLOCKED on M0 sets/reviewed threshold |
| R20 | P0 | decision-scope | greeting/negative cases | none needed | planned |
| R21 | P1 | decision-batch | one call, N rows + failure arm | 60-item / 120 s Code Mode probe | planned; live NOT_RUN |
| R22 | P1 | decision-margin-abstention replay | NEW dev/held-out sets | held-out probe | BLOCKED on M0 sets |
| R23 | P1 | task-router, task-router-tier2, task-router-digest, task-router-gate | NEW 6 dev + 6 held-out | held-out run | planned; may end BLOCKED + amendment |
| R24 | P2 | preference-ranking, artifact-verification-record, digest-cheapest-route | ranking/migration | seeded probe | planned |
| R25 | P0 | fixture tests only for defects | run + non-empty | ground truth + adoption | planned (M0 baseline) |
| R26 | P0 | cold-start-digest, synthesized-rule | registry truth table + empty-store assembly | fresh-install probe | planned |
| R27 | P0 | shadow-mode, shadow-privacy | rule-verified graduation logic + trust chain | fresh-install shadow probe (measured) | BLOCKED on R19/R24/R26 |

## 11. Open decisions (need operator sign-off before M1)

- **O1 — R18 arm.** Confirm (b) remove the confidence field now; (a) only after the report's 100-item labelled
  judgment set is BUILT and binned ECE < 0.1 is measured. (Recommended: yes.)
- **O2 — standard `decision.choose` (conditional).** The M0 surface inventory first determines which contract the
  live `decision_choose` serves. If it serves the standard contract, it goes to 2.0.0 with `abstained` + nullable
  chosen (affects JEV) and triggers the coupled-release/atomic-install gate; if it is the extension-local surface,
  the standard contract stays 1.0.0 and is recorded out-of-scope. M0 inventory (2026-11-22) RESOLVED this: the live
  tools are extension-local (1.0.3), so this release is local-only; the describe-attribution defect is fixed in M1.
  (Recommended: conditional; resolved to local-only.)
- **O3 — R23.** Confirm R23 is implemented AS WRITTEN (three tiers, tier 2 = R19-gated Laya) and tier 2 is gated
  behind the >=5/6 acceptance. If it fails, R23 is BLOCKED and an amendment is requested; no silent substitution
  of tier 2. (Recommended: yes.)
- **O4 — R24 ordering.** Preference-rate ordering with evidence tie-break; all artifacts stay listed. Fallback:
  a `Preferred` annotation with unchanged ordering. (Recommended: preference ordering, now resolved.)
- **O5 — batch atomicity.** Confirm atomic v1 (any row fails → whole call fails). (Recommended: yes.)
- **O6 — R25 ground-truth review.** Confirm the operator reviews expected transcripts/labels before the
  acceptance run; otherwise R25 stays BLOCKED rather than accepting the model's own output as truth.
- **O7 — margin thresholds.** Confirm that no margin/trust threshold ships without reviewed provenance
  (`abstainMarginReviewedAt`, `trustMarginReviewedAt`). If the M0 capture/review is missing, R19/R22 are BLOCKED
  (not silently ungated). Shipping JEV's 0.10 would abstain correct Laya answers (margins 0.0554 on this
  checkpoint) and would be a fabricated calibration. (Recommended: require review.)
- **O8 — R18(b) "only decision + scope flag" vs DEC-06 raw mass.** Confirm the interpretation: no confidence
  field; keep `probabilityKind:'model_probability'` raw mass and `margin` because R19/R22 require them; neither is
  called a confidence. (Recommended: yes; otherwise R18(b) removes R19/R22's input.)
- **O9 — R27 sequencing.** R27 is P0 but depends on R19/R24/R26; accept last-milestone scheduling and record the
  dependency, or re-scope a thin shadow recorder earlier with the graduation gate deferred. (Recommended: accept
  the dependency and record it.)
- **O10 — report priority inconsistency.** The report's R26/R27 headings say P0, but its "Priority order" list still
  P0 = R18/R19/R20/R25 only. This plan treats R26/R27 as "P0 as headed, unlisted" and schedules them by dependency;
  confirm or amend the report's priority list before M4. (Recommended: treat the headings as authoritative and amend
  the list.)
- **O11 — config delivery.** Confirm the reviewed thresholds live in the committed
  `packages/extension-laya/config/decision-thresholds.json` (reviewed values shipped with the package) rather than
  operator runtime overrides; if runtime overrides are required, the manifest `configurationSchema` path and its
  provenance check must be designed first. (Recommended: committed file.)
- **O12 — R27 production seam (new, 2026-11-22).** The host pre-step is synchronous and decision tools are
  model-invoked, so the implemented router-level shadow hooks cannot by themselves run a judge or mark a served
  decision. Two options: (a) a decision-dispatch wrapper in the host plus an **additive `shadow` field** on the local
  decision contracts (2.1.0), withholding the answer and correlating a verified outcome later through R24/R26 before
  any ledger row; or (b) keep router-level invariants only and defer the served path to a dedicated 0.7.0. The
  working tree now implements (a)'s served-path withholding (local contracts 2.1.0 optional `shadow`; host wrapper
  withholds the answer and marks shadow for enabled/ungraduated bands). What remains is the verified-outcome
  correlation that writes a ledger row; no row is written at call time, so no fabricated outcome. Live probe still
  needs the operator restart.

## 12. References (external evidence root: D:\DEV\tool-mode-internal\)

- Requirements report (rev 2026-11-22 10:16): `research\reports\2026-11-22-decision-model-requirements.md`
- Prior art: `research\reports\2026-11-22-decision-model-prior-art.md`
- Upstream plan audit (2026-11-22): `research\reports\2026-11-22-plan-audit.md` (three enumerations adopted)
- Cold-start design: `research\reports\2026-11-22-cold-start-design.md`
- Adversarial verdict: `research\reports\2026-11-22-adversarial-review-verdict.md`
- Escalator analysis: `research\analysis\2026-11-22-laya-escalator-analysis.md`
- Ledgers/fixtures: `research\artifacts\workflow-learning\runlog.jsonl`, `reviews.jsonl`, `tasks-G.json`
- E40/E48/E49/E50 notes: `research\sources\repo\2026-11-21-e40-efficiency-tournament.md`,
  `2026-11-22-e48-decision-rule-clause.md`, `2026-11-22-e49-triage.md`, `2026-11-22-e50-routing-and-catalog-adoption.md`
- Spec decisions: `docs/tool-mode/specs/Tool_Mode_DSH_Implementation_Spec_v1.2.md` (DEC-04/05/06/08)
- In-repo contract/extension seams: `packages/tool-mode-contracts/src/contracts/standard.ts`,
  `packages/extension-laya/`, `packages/dsh-tool-mode/src/jev.ts`, `artifact-usage.ts`,
  `adoption-digest-ranking.ts`, `library-digest.ts`, `index.ts`
