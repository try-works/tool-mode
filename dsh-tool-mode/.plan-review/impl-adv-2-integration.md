# Impl ADV-2 — host integration / packaging / reachability (task-120)

Reviewer: core-runtime. Read-only: no source edits, no suites run. Working tree at 2026-11-22 ~13:30;
M1 changes present uncommitted (including the describe-attribution fix).
Inputs: implementation as found, `docs/decision-model-implementation-plan.md` (M1 line 694), requirements
report R18/R19/R20/R22, current package/manifest/build outputs.

**Counts: 2 BLOCKER, 3 MAJOR, 2 MINOR.**

---

## BLOCKER-1 — extension-laya is still 1.0.4, not the M1 target 2.0.0; it cannot be published as the M1 release.

**Plan ref:** M1 line 694 — “extension-laya 2.0.0; local contract versions 2.0.0”.
**Code:** `packages/extension-laya/package.json:3` `"version": "1.0.4"`; `tool-mode.extension.json:4` `"version": "1.0.4"`, while the local contracts are now 2.0.0 (`tool-mode.extension.json:50,68,77`).
**Attack/impact:** the release step is “publish extension-laya 2.0.0”; npm cannot publish a new artifact under 1.0.4 (already the installed/published identity per M0: source 1.0.4, deployed 1.0.3), so the M1 release is blocked outright. If it were forced through as another 1.0.x, the package version would still contradict the 2.0.0 contract change, so an operator could not tell a compatible install from the breaking one.
**Fix:** bump `packages/extension-laya/package.json` and `tool-mode.extension.json` to `2.0.0` (and any lock/verification fixtures that pin the extension version), then re-pack and verify 2.0.0 is the tarball identity.

## BLOCKER-2 — `config/` is not in the package `files`; the reviewed-thresholds loader can never load a shipped config.

**Plan/req ref:** R19 (reviewed margin gate) and R22 (reviewed trust margin); plan O7 (“no default margin”).
**Code:** `packages/extension-laya/package.json:11–18` lists `tool-mode.extension.json, lib, models.lock.json, schema, vendor, README.md, skills` — **no `config`**. `packages/extension-laya/src/decision-thresholds.ts:18` defaults to `new URL('../config/decision-thresholds.json', import.meta.url)` (in the built `lib/`, that is `<package>/config/decision-thresholds.json`), and `:86` reads it on provider creation.
**Verified:** `npm pack --dry-run` for extension-laya lists `lib/decision-thresholds.js` and the schemas but **no `config/` path**; the committed `config/decision-thresholds.json` is therefore absent from the installed package. `index.ts:238` calls `loadDecisionThresholds()`, so every installed copy reports `THRESHOLDS_UNREADABLE`; even after the operator reviews the committed file it is not shipped, so R19/R22 stay permanently BLOCKED in the field.
**Fix:** add `"config"` to `files` (and add a pack verification asserting `config/decision-thresholds.json` is in the tarball); keep the “proposed” status so the loader still refuses until reviewed.

---

## MAJOR-1 — `tool_mode_describe` reports `contractVersion: null` for the extension-local 2.0.0 contracts, so a caller cannot pin the version it is being served.

**Plan ref:** M1 line 694 (local contract versions 2.0.0) and the M1 describe-attribution acceptance.
**Code:** the attribution precedence fix is present (`packages/dsh-tool-mode/src/discovery-control.ts:165–179` prefers `deps.toolContracts()` for extension-owned names), but the composition root still stores no version: `packages/dsh-tool-mode/src/index.ts:5910` `toolContracts.set(tool.name, { contract: tool.contractId, contractVersion: null })` although the manifest tool declares `contractVersion: "2.0.0"` (`packages/extension-laya/tool-mode.extension.json:68`). The RED/GREEN test for this task asserts `null` (`packages/dsh-tool-mode/tests/describe-extension-contract.test.ts`), i.e. it codifies the gap.
**Impact:** after M1, list/describe say the contract is `@try-works/extension-laya/decision_test` but version `null`; an artifact or client cannot distinguish the breaking 2.0.0 payload from the old 1.0.0 one, which defeats the version-pinning reason DEC-04/R18 changed the shape.
**Fix:** pass the declared version at publication — `contractVersion: tool.contractVersion ?? null` (the manifest tool carries it; fall back to null only when absent) — and update the describe test to assert `2.0.0`; then re-run the attribution test.

## MAJOR-2 — the describe-attribution fix lives in `@try-works/dsh-tool-mode`, but M1 bumps only the extension; the installed host keeps the wrong attribution.

**Plan ref:** M1 line 694 releases `extension-laya 2.0.0`; the fix is host code in `packages/dsh-tool-mode/src/discovery-control.ts` (tool-mode `0.5.119`, unchanged).
**Impact:** the M1 gate can pass the repo attribution test while the live host (0.5.119) continues reporting the built-in `decision.test`; the plan does not include a tool-mode release in M1, so the M0 defect is fixed only in the working tree. That is a release-wiring gap, not a test gap.
**Fix:** either bump/publish `@try-works/dsh-tool-mode` with the M1 release (e.g. 0.5.120) and make the release checklist install it, or state explicitly that M1 is repo-only and the live attribution fix lands in the next host release before any contract change is deployed.

## MAJOR-3 — the manifest advertises `decision_batch` (R21), but the built `lib` has no batch branch; a 2.0.0 pack from the current tree ships a declared-but-unimplemented tool.

**Plan ref:** R21 is explicitly PARTIAL (task-118 running); the manifest is already ahead of the code.
**Code:** `tool-mode.extension.json:102–104,154–156` declares the `decision_batch` tool/implementation; `src/index.ts:331` has the `laya-onnx-decision-batch` branch, but the built `lib/index.js` (mtime 13:06, before the 13:29 source edit) contains **no** `runDecisionBatch`/batch symbol (grep: no match); `lib/index.d.ts` likewise has no batch export. Dispatch would resolve the declared implementation and then fail inside the shipped provider.
**Impact:** a 2.0.0 tarball built without a rebuild would register `decision_batch` as callable and fail at invoke; if the batch stays partial, the R21 tool must not be in the M1 release manifest.
**Fix:** land task-118 (batch mapper + provider branch + tests), rebuild `lib`, and add a pack test that every manifest tool has a built implementation; until then remove `decision_batch` from the manifest (or keep the release gated on R21).

---

## MINOR-1 — `evaluation.ts` is a shipped zero-caller module (test-only import).

**Evidence:** `packages/extension-laya/src/evaluation.ts:2,41` (DEC-08 evaluation utilities) is imported only by `packages/extension-laya/tests/evaluation.test.ts:18`; no `src/` module imports it, yet `files: ["lib"]` ships `lib/evaluation.js`/`.d.ts`.
**Fix:** either wire it into the review/acceptance pipeline (it is the DEC-08 evaluation surface) or move it out of the shipped package (tests/scripts) so the package does not carry a dead, possibly stale evaluation contract.

## MINOR-2 — the ext-matrix does not cover the v2 local tools or the new batch tool, so its validators cannot catch the M1/R21 shape regressions it is meant to guard.

**Evidence:** `packages/dsh-tool-mode/tests/ext-matrix-fixtures.test.ts:62–65` expects 3 entries for extension-laya; `scripts/lib/ext-matrix-outputs.mjs:214–246` covers only `decision_choose` (standard), `decision_test`, `decision_score`. The modified v2 outputs for test/score are consistent with the updated schemas, but `decision_choose_local`, the typed pair, and `decision_batch` have no matrix rows, so a missing margin/removed-confidence regression in those tools passes the matrix.
**Fix:** add matrix entries (or an assertion that every manifest tool has a validated row) for the local choose/typed/batch contracts; keep the standard `decision.choose` row at 1.0.0.

---

## R21 partial state (not counted as a defect beyond MAJOR-3)

Source has the batch types, validation, `runDecisionBatch`, provider branch (`src/index.ts:331`), and the two batch schemas; the manifest declares the tool/implementation. What is missing at review time: the built `lib` does not contain the batch code (MAJOR-3), and task-118 is still running. R23–R27 configs (`packages/dsh-tool-mode/config/task-shape-patterns.json`, `packages/extension-laya/config/shadow-graduation.json`) exist as PROPOSED with **no production loader/caller** (`grep task-shape-patterns` in `src/` finds nothing) — intentional unimplemented scope, but note the same packaging trap as BLOCKER-2: `packages/dsh-tool-mode/package.json` `files` also omits `config`.

---

## Attacks that FAILED (no finding)

1. **Exact contract-version dispatch is broken.** `packages/dsh-tool-mode/src/extension-dispatch.ts:112` matches `candidate.contractId === tool.contractId && candidate.contractVersion === tool.contractVersion`; the manifest tools and implementations agree (2.0.0 local, 1.0.0 standard/batch) → dispatch resolves the intended implementation. No fallback-by-name found.
2. **The new M1 modules are absent from the built lib.** `lib/pure.js` carries `applyMarginGate`/`standardChooseFromNative`/`probabilityKind`, `lib/index.js` imports them, and `lib/decision-thresholds.js` exists; M1 (not R21) is built.
3. **The loader path is wrong for a packaged install.** `../config` from `lib/decision-thresholds.js` resolves to `<package>/config`, which is correct — the failure is packaging (BLOCKER-2), not the URL.
4. **R19/R22 “blocked” is a defect.** The loader refuses the PROPOSED file with a named `THRESHOLDS_NOT_REVIEWED` and invents no margin (plan O7); that is the specified behaviour, not a bug.
5. **ext-matrix v2 outputs are stale.** The `decision_test`/`decision_score` rows were updated to require margin/probabilityKind/no-confidence and the schemas match (`scripts/lib/ext-matrix-outputs.mjs:228–246`); the gap is coverage (MINOR-2), not wrong expectations for the covered rows.
6. **Describe attribution fix does not prefer extension facts.** `discovery-control.ts:165–179` now selects `deps.toolContracts()` first for `ownedExtensionToolNames`, falling back to host facts; the ID is correct (version gap is MAJOR-1).
7. **Standard `decision.choose` must be bumped to 2.0.0.** M0 says the live surface is local-only and the standard contract remains 1.0.0 (manifest:59); no standard v2 dispatch is required for M1.

## Unexamined

Live host/version, registry state (whether 1.0.4 is already published), full test/verify suites, the R21 task-118 result, and the R23–R27 implementations (intentionally absent). No files were modified except this report.
