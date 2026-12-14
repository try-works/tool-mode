# Technical accuracy audit - docs/decision-model-implementation-plan.md

Audit date: 2026-11-22. Method: read-only inspection of D:/DEV/tool-mode/dsh-tool-mode plus the linked research checkout D:/DEV/tool-mode-internal. No plan or source file was edited; no suite was run. Plan line numbers are from the audited revision; claim text is quoted because the plan will be rewritten.

---

## 1. MUST-FIX

### M1. The R25 baseline probe script does not exist and is not marked NEW
- Plan line 247: "Baseline (M0, no release): scripts/probe-speech-vision.mjs calls ...".
- Evidence: the scripts/ directory has no probe-speech-vision.mjs (it has probe-fix-requirements.mjs, probe-adoption-0.5.103.mjs, qualify-voz-corpus.mjs, etc.); the plan never marks this file NEW.
- Correction: mark it NEW and add "create scripts/probe-speech-vision.mjs" as an M0 deliverable, or name the existing script that already performs the calls.

### M2. The 0.05-margin arithmetic is backwards
- Plan lines 113-115: "decision_test = yes with confidence 0.5277 on '2+2=4', 0.5252 on 'water is wet', and 0.52 on a WRONG greeting judgment. A 0.10 top-two gate would abstain those correct answers too (binary margins ~0.05); a 0.05 gate would pass the wrong one."
- Evidence: D:/DEV/tool-mode-internal/research/artifacts/workflow-learning/runlog.jsonl:197 records exactly those confidences. For a binary decision the top-two margin is |2c-1|: 0.5277 -> 0.0554, 0.5252 -> 0.0504, 0.52 -> 0.04. A 0.05 gate ABSTAINS the wrong 0.52 answer (0.04 < 0.05); it does not pass it. A 0.10 gate abstains the two correct answers, as the plan says.
- Correction: write "a 0.05 gate would abstain the wrong 0.52 answer too (margin 0.04), but that is a 0.01 margin on one checkpoint and four rows; 0.10 abstains the correct answers (0.0554/0.0504), so neither is a reviewed floor." Keep the reviewed-dev-set requirement.

### M3. Standard-contract confidence is an enum, not numeric; the family-removal test has no v2 seam for decision.test
- Plan lines 52-53: "The numeric confidence on decision_test/choose/score is removed"; line 96: "no decision contract declares a confidence field (scan the family)"; line 83: only "decision.choose 2.0.0 = {chosen, scope, margin, reason}"; lines 79-80: only the extension-local decision-{test,choose,score}.output.json files.
- Evidence: packages/tool-mode-contracts/src/contracts/standard.ts:342 and :375 declare confidence as { type: 'string', enum: ['confident','likely','tentative'] } for decision.choose and decision.test; standard decision.score has no confidence (:405-417). The numeric fields are extension-local: packages/extension-laya/schema/decision-test.output.json:8, decision-choose.output.json:8, decision-score.output.json:8; the standard choose schema decision-choose-standard.output.json:8 also carries the enum and is not in the seam list.
- Consequence: the planned family-scan test cannot go green as scoped - standard decision.test stays 1.0.0 with an enum confidence, and decision-choose-standard.output.json is untouched.
- Correction: state the mixed reality ("numeric on extension-local outputs; enum on standard decision.choose/decision.test; none on standard decision.score"); add standard decision.test v2 and decision-choose-standard.output.json to the seams, or narrow the red test to the extension-local contracts only.

### M4. The JEV conversion version is 1.0.0, not "kept at 2.0.0"
- Plan lines 84-85: "dsh-tool-mode/src/jev.ts: remove the confidence bucket mapping; add scope/margin; keep the versioned conversion constant at 2.0.0."
- Evidence: packages/dsh-tool-mode/src/jev.ts:14 is export const JEV_CONVERSION_VERSION = '1.0.0'; the JEV adapter contract is contract: 'decision.choose.jev', version: '1.0.0' at :421; JevChoiceResult.confidence is the bucket at :30-35.
- Correction: say "bump JEV_CONVERSION_VERSION and the decision.choose.jev contract from 1.0.0 to 2.0.0" (or explain why the conversion stays at 1.0.0 under a 2.0.0 standard contract).

### M5. R22 acceptance replays E49, which the source requirement explicitly excludes
- Plan lines 182-183: "trusting confident rows costs no accuracy on the fixture set (replay: confident rows' expected answers agree; tentative rows are exactly the E49 must-recheck rows)"; line 186: "Acceptance: replay on the E49 greeting fixture; live probe repeats it."
- Plan self-contradiction: lines 176-178 already say E40/E49 measured the ARTIFACT's reliability, "not on Laya's raw mass". E49 is the language set with a binary artifact flag.
- Source requirement: D:/DEV/tool-mode-internal/research/reports/2026-11-22-decision-model-requirements.md:69 says "On a NEW labelled decision set (not E49, which is the language set with a binary flag) ...".
- Correction: define a new reviewed Laya-margin decision set (labels, margin definition, expected low-margin rows) for R22 and keep E49 only as contrast. If the set does not exist, mark R22 BLOCKED rather than "replay E49".

---

## 2. SHOULD-FIX

### S1. adoption.router is a new config key but is not marked NEW and has no config-schema seam
- Plan line 194: "Implement packages/dsh-tool-mode/src/task-router.ts (pure) plus the adoption.router config block."
- Evidence: packages/dsh-tool-mode/src/index.ts:927-937 defines the adoption object with saveOffer, digest, digestMode, prewarmAfterEnable, maxRepeats, experimentArm, autoKeep, autoDraft, draftTtlMs; there is no router key. adoption.digest exists at :929.
- Correction: label adoption.router NEW, add "extend Config schema at src/index.ts ~927" to R23 seams, and state adoption.digest is existing.

### S2. src/task-router.ts is new but not marked NEW
- Plan lines 193-194: "Implement packages/dsh-tool-mode/src/task-router.ts (pure)".
- Evidence: packages/dsh-tool-mode/src/ has no task-router.ts. The plan marks extension-laya/src/scope.ts as "new" (line 137) and decision_batch as "New tool" (line 155), so this omission is inconsistent.
- Correction: add "(NEW)" to task-router.ts.

### S3. R25 result/fixture directories do not exist and are not marked NEW
- Plan lines 249 and 251: writes verification/results/decision-model/speech-vision-baseline.json and operator writes verification/fixtures/decision-model/*.expected.json; the status README is verification/results/decision-model/README.md.
- Evidence: verification/ contains only results/release.json; verification/results/decision-model and verification/fixtures are absent.
- Correction: mark the directories NEW and add their creation to M0.

### S4. R26 (P0 cold-start) is absent from the plan
- Plan: title/scope is "R18-R25"; all cards stop at R25.
- Evidence: the source report defines R26 as P0 at D:/DEV/tool-mode-internal/research/reports/2026-11-22-decision-model-requirements.md:124, and the priority table includes it. The plan never says it is deferred.
- Correction: add an explicit out-of-scope note for R26, or a card; do not leave a P0 requirement silently missing.

### S5. Runlog probes are quoted inexactly
- Plan lines 113-114 quote prompts as "2+2=4" and "water is wet".
- Evidence: runlog.jsonl:197 records "Is 2+2 equal to 4?" and "Is water wet?".
- Correction: quote the exact probe strings or mark them as paraphrases.

### S6. "ECCE" is not the metric named elsewhere
- Plan line 67: "cannot support 'ECCE < 0.1'".
- Evidence: the plan's own R18 acceptance says "binned expected calibration error (ECE)"; the source requirement also says ECE; evaluation.ts names the field calibrationError.
- Correction: use ECE consistently.

### S7. "contracts 2.0.0" is ambiguous against the contracts package version
- Plan line 269: M1 "Version(s): contracts 2.0.0, extension-laya 2.0.0".
- Evidence: packages/tool-mode-contracts/package.json:3 is version 0.1.1; decision.choose is contract version 1.0.0 (standard.ts:327). "contracts 2.0.0" reads as a package bump the plan does not describe.
- Correction: say "contract version 2.0.0 (decision.choose/decision.test), package version unchanged" (or state the intended package bump).

### S8. pnpm-workspace.yaml is profile-side and is not qualified
- Plan section 8: "Profile pins move together: package.json dependency + pnpm-workspace.yaml minimumReleaseAgeExclude."
- Evidence: no pnpm-workspace.yaml or pnpm-lock.yaml exists in the repo; the profile behaviour is documented in D:/DEV/dsh-model-as-tool/docs/PUBLISHING.md:127-141 ("the profile's minimumReleaseAgeExclude").
- Correction: qualify it as the DSH web profile's file, with the profile path.

### S9. answer_confidence is listed for three schemas but only one has it
- Plan lines 79-80: drop confidence, calibrated, answer_confidence from decision-{test,choose,score}.output.json.
- Evidence: answer_confidence occurs only in decision-choose.output.json:10; decision-test.output.json and decision-score.output.json do not declare it.
- Correction: say "drop answer_confidence from decision-choose.output.json" (harmless, but avoids a no-op edit claim).

### S10. verificationRoute() is private, not an exported seam
- Plan line 226: "digest gains Cheapest verification: <route> from the existing R11 verificationRoute()."
- Evidence: packages/dsh-tool-mode/src/library-digest.ts:158 is function verificationRoute(...), no export; R11 perItem is at :58 and the helper is used at :147.
- Correction: say "the private verificationRoute() inside library-digest.ts" or export it if R24 code lives outside that module.

### S11. Linked-evidence paths are not repo-relative
- Plan lines 20-31 and header line 2 reference research/reports/..., reports/..., sources/repo/..., research/artifacts/workflow-learning/runlog.jsonl.
- Evidence: none of those paths exist under D:/DEV/tool-mode/dsh-tool-mode; all exist under D:/DEV/tool-mode-internal/ (e.g. research/reports/2026-11-22-decision-model-requirements.md, research/artifacts/workflow-learning/runlog.jsonl).
- Correction: state the evidence root (D:/DEV/tool-mode-internal/) once in the header, or use root-qualified paths.

---

## 3. VERIFIED-OK

- Plan file exists: docs/decision-model-implementation-plan.md (27,533 bytes); sections 0-11 read.
- Referenced packages/files exist: packages/extension-laya/{src/index.ts,src/pure.ts,src/typed-decision.ts,src/evaluation.ts,schema/*.output.json,tool-mode.extension.json,tests/}; packages/tool-mode-contracts/src/contracts/standard.ts; packages/dsh-tool-mode/src/{jev.ts,artifact-usage.ts,adoption-digest-ranking.ts,library-digest.ts,index.ts}; packages/harness-vision; packages/extension-desert-ant-voz; packages/extension-mirage. extension-laya/src/scope.ts is correctly marked new and absent.
- decision.choose is version 1.0.0: standard.ts:327; manifest standard tool contractVersion 1.0.0 at packages/extension-laya/tool-mode.extension.json:59. The plan's "1.0.0 -> 2.0.0" claim is accurate; the mismatch is the family coverage in M3.
- Standard contract DOES declare an enum confidence: standard.ts:342 (decision.choose) and :375 (decision.test), enum ['confident','likely','tentative']; standard decision.score has none (:405-417). This is the source of truth for M3.
- Eval harness is 6 fixtures and maxCalibrationError 0.4: packages/extension-laya/src/evaluation.ts:65-113 has exactly six HELD_OUT_EXAMPLES; REVIEWED_THRESHOLDS.maxCalibrationError = 0.4 at :57.
- extension-laya is 1.0.4: packages/extension-laya/package.json:3 and tool-mode.extension.json:4.
- 0.5.119 is the package version: packages/dsh-tool-mode/package.json:3; verification/RELEASE-REPORT.md:15 lists it under installed package identities. The "RUNNING / restarted 09:27 / live prompt" part is not verified (see UNVERIFIED).
- verificationRoute() exists: private helper at library-digest.ts:158, used at :147, with R11 perItem at :58 (see S10 for the export caveat).
- Config keys: adoption.digest exists in the Config schema at src/index.ts:929; adoption.router does not (see S1).
- R11 perItem exists: declared in packages/dsh-tool-mode/src/authoring-surface.ts:690 ("R11: declare that the program supports input.perItem = true..."), consumed by library-digest.ts:58/158-166, and exercised by packages/dsh-tool-mode/tests/describe-per-item.test.ts.
- Digest/pre-step seams exist: tool-mode:on-device prompt section around src/index.ts:4202-4350; agent/pre-step hook at :4374; adoption schema at :927.
- artifact-usage document is version 1 with the stated row fields: artifact-usage.ts:42-56 (uses/failures/sessions/sessionTotal/lastAt/failureClasses/receiptIds) and version: 1 at :89/93/164/203; verifiedCorrect/overridden/lastVerifiedAt are absent (the plan correctly frames them as additions).
- R14 ranking fields exist: adoption-digest-ranking.ts:22-51 (uses, failures, sessions, lastUsedAt, unverified, verification); compare order at :78-99.
- R25 fixtures are present at the stated sizes: D:/DEV/dsh-temp/english-16k.wav 108,010 bytes; D:/DEV/dsh-model-as-tool/.tmp-real-corpus/imf-spoken-word.wav 2,336,934 bytes; D:/DEV/describe-probe.jpg 4,393 bytes; D:/DEV/dsh-context-analysis/docs/context-command.png 30,543 bytes.
- Commands/scripts exist: root package.json defines test, test:contracts, test:extensions, test:integration:dsh, typecheck, build, verification, verify:built, verify:docs, verify:verification, verify:manifests, verify:packed, verify:release. scripts/record-confinement-evidence.mjs exists and accepts --out (line 26); its target packages/dsh-tool-mode/verification/ptc-confinement-evidence.json exists.
- Focused test glob works on this checkout: npx tsx --test "packages/extension-laya/tests/evaluation*.test.ts" ran 4 tests / 4 pass (Node v24.11.0, npm 11.6.1), so the decision-*.test.ts command form is viable.
- Section 9 guardrail suites exist under packages/dsh-tool-mode/tests/: digest-r11-r13.test.ts, r14-r15.test.ts, on-device-surface.test.ts, describe-per-item.test.ts, offer-session-key.test.ts, receipts-caller-session.test.ts, library-digest.test.ts, adoption-directive-digest.test.ts, digest-dead-route.test.ts.
- Linked evidence numbers match the external reports: E48 rule 2/2 at 20/20 vs list 0/2 at 16/20 (sources/repo/2026-11-22-e48-decision-rule-clause.md); E49 2/2 vs 0/2 and 9 confident / 51 tentative (...e49-triage.md); E50 Laya 3/6, Needle 1/6 (...e50-routing-and-catalog-adoption.md); E40 ~8x cheaper calls (...e40-efficiency-tournament.md); JEV margin 0.10 and RouteLLM preference (reports/2026-11-22-decision-model-prior-art.md). These are read from the recorded reports, not newly measured.
- Clause-grammar claim: no existing test in packages/dsh-tool-mode matches [Flag:, trust confident, or [Rule: (grep returned no matches), so the plan's "currently untested as a composed clause" is consistent.
- DEC quotes: docs/tool-mode/specs/Tool_Mode_DSH_Implementation_Spec_v1.2.md:1288 contains "Disabling a confidence field is better than mislabeling it" (DEC-04); :1292-1313 defines status "answered" | "abstained", probabilityKind "model_probability" and the score distribution (DEC-06).

---

## 4. UNVERIFIED

- Live host state: "@try-works/dsh-tool-mode 0.5.119 installed and RUNNING (host restarted 2026-11-22 09:27; the live prompt carries the full 0.5.119 capability index)" (plan lines 3-4). The checkout proves the package version and an installed-identity table, but contains no listener PID/start-time artifact and no prompt snapshot; the plan's own section 7 (line 318) says "a restart claim is verified, never assumed". Mark this operator-reported or attach a live-baseline artifact.
- External measurements: the E48/E49/E50/E40 numbers were read from the linked reports and runlog, not re-run. No live probe was executed for this audit.
- Release/install mechanics: registry propagation, profile install, and the npm run verification chain were not executed in this audit.
