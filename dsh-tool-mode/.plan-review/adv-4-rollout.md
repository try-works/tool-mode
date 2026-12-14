# ADV-4 — rollout / compatibility / security attack on the decision-model plan

Reviewer: core-runtime (independent adversarial pass, read-only). Date: 2026-11-22.
Plan reviewed: `docs/decision-model-implementation-plan.md` (540 lines as found; the brief said 447 — the file is longer, so line numbers below are from the 540-line file).
Requirement source: `D:\DEV\tool-mode-internal\research\reports\2026-11-22-decision-model-requirements.md` (rev 2026-11-22 10:16).
Checkout: `D:\DEV\tool-mode\dsh-tool-mode` at 0.5.119 (`packages/dsh-tool-mode/package.json`).
Stance: the plan is wrong until proved otherwise. A plan statement is not evidence; repo file:line is evidence.
No suite or model probe was run (by rule); no source file was edited.

Counts: **2 BLOCKER, 5 MAJOR, 4 MINOR.**

---

## BLOCKER-1 — The 2.0.0 contract break is not version-safe at the dispatch seam; installed 1.0.0 callers break.

**Plan quote (L73–77):** “contract versions are versioned, not silently changed. Contract `decision.choose` 1.0.0 → 2.0.0 … manifest `contractVersion`, implementation ids, SDK validation and the JEV adapter move together.” **Plan L467–468:** “keep the v1 contract definitions and extension version available until the v2 line is proven live.”

**Evidence that the host cannot do what the plan says:**
- `packages/tool-mode-contracts/src/contracts/standard.ts:324–328` holds exactly ONE `decision.choose` definition (1.0.0); a bump replaces that array entry, there is no parallel v1/v2 registry.
- `packages/dsh-tool-mode/src/index.ts:5969` matches an extension contribution by CONTRACT ID ONLY (`STANDARD_CONTRACTS.find(candidate => candidate.contract === contribution.contractId)`) and registers it against `contract` (the single standard entry). `contribution.contractVersion` is never compared. The receipt/describe version comes from that one entry: `index.ts:5997`, `toolContracts.set(toolName, { contractVersion: contract.version })`.
- The installed extension declares 1.0.0 implementations: `packages/extension-laya/tool-mode.extension.json:58–59` (`decision.choose`, `contractVersion: "1.0.0"`), also 67–68 (`decision_test`), 76–77 (`decision_score`), 85–86, 94–95, 104–105.

**Attack:** install/publish only `@try-works/tool-mode-contracts` with the 2.0.0 schemas (publish order says contracts first, L460) while extension-laya is still 1.0.4 (registry lag or an aborted release). The host registers the 1.0.0 implementation against the 2.0.0 contract; output validation rejects the old payload; every `decision_choose`/`decision_test`/`decision_score` call fails. The same happens in reverse on a partial rollback (tool-mode/contracts pinned back while extension-laya 2.0.0 remains). Stored agent workflows and agent-written programs call the SAME DSH tool names and read the removed `confidence` bucket — they receive `undefined` or validation failure with no adapter, no deprecation window and no feature flag.

**Why “keep the v1 definitions” does not save it:** nothing in the package/registration keeps a v1 entry addressable; the plan gives no dual registration key (e.g. `decision.choose@1` vs `@2`), no old-extension fallback, and no “refuse to serve a mismatched contributionVersion” rule. The claim “versioned, not silently changed” is false at the only seam that matters.

**Needed before M1:** host-side enforcement of `contribution.contractVersion` against the registered contract version, explicit support for serving both versions during a migration window (or a hard refusal of the old extension with a clear message), and a caller-compatibility decision for stored workflows/agents that consume `confidence`. This is release-blocking, not a documentation fix.

---

## BLOCKER-2 — R27 cannot compute its own graduation from the record it defines, and its privacy/scope is unimplemented.

**Plan quote (L349–353):** “a bounded shadow ledger + hooks … record `{band, prediction, decisionRulePassed, at}` only when a verified outcome exists (the solver answer that passed the rule/human ground truth, NOT the raw solver answer). Graduation per band: >=100 shadow samples AND accuracy >= a reviewed threshold.”
**Plan test (L356–358):** “<100 samples cannot graduate; meeting both conditions graduates only that band”; **L359–360:** “shadow samples stay in the workspace/session scope; no cross-session or cross-workspace read.”

**Evidence / contradiction:**
- Requirement report R27 (L186–193) says the pair recorded is `(shadow prediction, verified outcome)` and graduation accuracy is “measured against verified outcomes”. The plan’s record has `decisionRulePassed` (a boolean about the artifact’s rule) and NO verified outcome/label; accuracy against truth cannot be computed from `{band, prediction, decisionRulePassed, at}`. A shadow sample can therefore never be scored, so the acceptance at L364–366 (“measured accuracy below threshold”, “accuracy >= threshold”) is impossible as specified.
- The ledger is only described as “bounded”; no file path, schema, document version, scope key, writer, reader, retention bound, TTL or purge is defined anywhere (scope table L57 says “NEW shadow ledger + router hooks”, no module seam). A “bounded” store with no bound is not a design.
- L359–360 requires no cross-session read, while graduation at L352 is per BAND and requires >=100 samples — a per-session ledger cannot aggregate band accuracy, and a global ledger necessarily reads across sessions/workspaces. The plan never says whether bands are global, per workspace, or per root; the test and the graduation rule cannot both hold.

**Privacy angle (the brief’s R27 concern):** because the verified outcome is not recorded, the privacy claim is untestable; if it is added later (needed for accuracy) it is exactly the “solver answer that passed ground truth” — user content — with no retention/deletion/scope rule in the plan. “No cross-session read” is asserted by a test that the design does not support.

**Needed before M5:** define the shadow ledger row (including the verified outcome/verifier identity), its scope+key, document version/migration, retention/TTL/purge, and the graduation aggregation domain; then make the privacy test and the graduation test consistent. As written R27 is unimplementable and its P0 acceptance unattainable.

---

## MAJOR-1 — R24’s `verify` action is unauthenticated self-attestation, and the usage rows have no scope.

**Plan quote (L86–88):** “R24 records a verification outcome through a named action when the solver has verified … never inferred from prose or a self-report.” **L272–274:** “a new `verify` action on `tool_mode_tools`/`tool_mode_workflows` with `outcome:'correct'|'overridden'`”. **L288:** test “recording is scope-checked”.

**Evidence:**
- `tool_mode_tools`/`tool_mode_workflows` are ordinary model-callable tools (`packages/dsh-tool-mode/src/authoring-surface.ts:383`, `:654`). `EXCLUDED_BINDINGS` (`src/ptc-authority.ts`) only blocks PROGRAM binding; it does not gate direct model calls, and unlike `model_tools` there is no `managementGrant` check on these tools. Any session/model can call `verify outcome:'correct'` for any artifact it can resolve.
- No verifier identity, receipt/runId binding, artifact-output sample or nonce is required by the plan’s action; “verified” is whatever the caller claims, so the ranking signal R24 trusts is exactly the self-report D5 says it never infers.
- The storage the plan extends has NO scope: `packages/dsh-tool-mode/src/artifact-usage.ts:6` “one compacted row per (name, digest)”, document `version: 1` (`:89`), no issue/scope key. A promoted copy of the same artifact in another workspace shares (name,digest), so one workspace’s verification changes every workspace’s ranking/digest. The L288 test cannot pass without a store-schema change the plan does not specify.
- One verification gives rate 1.0 (`verifiedCorrect/(verifiedCorrect+overridden)`, L279–281); the plan’s own test says a 10-use/9-verified artifact outranks a 100-use/0-verified one (L284–285) — so a single self-mark dominates a long, unverified history. No minimum sample, confidence interval, or per-verifier cap exists.

**Impact:** a model can inflate its own artifact (or a deliberately promoted one) to the top of every workspace’s digest; the “preference” signal is attackable and cross-workspace contaminating.
**Fix:** scope-qualify usage rows (or keep a separate verification ledger keyed by scope+artifact+digest), require a verifiable claim (runId/receipt + sample rows/rule result), and cap/floor the rate (e.g. minimum verifications, Wilson/CI or shrinkage) before ordering.

---

## MAJOR-2 — M4/M5 milestone gates omit the confinement re-record, although the plan says a tool-mode bump closes Code Mode.

**Plan quote (L465–466):** “Tool-mode version bump closes the Code Mode gate: re-record confinement evidence before running the host suite (otherwise mass failures are a gate artifact, not a code defect).” **L420** puts the evidence command in the verification matrix.
**Milestone gates (L374–381):** M4 “tool-mode 0.6.0” gate = “router/cold-start tests; E50a acceptance or BLOCKED + amendment”; M5 “tool-mode 0.7.0” gate = “preference/shadow tests; live probes”. Neither gate includes the evidence step.

**Evidence/attack:** `packages/dsh-tool-mode/package.json` `prepublishOnly` is `npm run build && npm run check:confinement`, so a STALE publish is blocked (attempted attack fails — see failed list). But the failure mode the plan itself names happens BEFORE publish: the host/full suite and the R21 live probe (L211–214: one 60-item call under the 120 s Code Mode deadline) run with a closed gate after each tool-mode bump, so M4/M5 “gate” commands would fail or be BLOCKED for an instrumentation reason. The plan records the rule but does not put it in the milestone gate, and §5’s step order (build → verification → bump/publish, L400–403) does not say when the version-keyed evidence is recorded relative to the bump.

**Fix:** add “record + check confinement evidence for the new tool-mode version” as an explicit gate item for every milestone that bumps `@try-works/dsh-tool-mode` (M4, M5, and any R27 hotfix), before host suite/probes; treat it as PASS/FAIL, not prose.

---

## MAJOR-3 — The publish/install/rollback procedure is not executable, and there is no runtime kill switch.

**Plan quote (L458–468):** “Publish order: contracts → extension-laya → dsh-tool-mode. Install order the same; one restart after all packages are installed. Registry propagation is verified by polling `npm view …` AND a HEAD on the tarball … Profile pins move together: `package.json` dependency + `pnpm-workspace.yaml` `minimumReleaseAgeExclude`. … Rollback: pin the previous versions, `pnpm install`, operator restart; keep the v1 contract definitions and extension version available until the v2 line is proven live.”

**Gaps:**
1. **Contracts package version is missing.** Milestone table L374–381 lists “contract versions 2.0.0; extension-laya 2.0.0” for M1 but never a `@try-works/tool-mode-contracts` PACKAGE version (currently 0.1.1, `packages/tool-mode-contracts/package.json`). `npm publish` requires a semver bump; the plan gives no version and no semver policy for a package that ships breaking contract schemas. `dsh-tool-mode` also BUNDLES that package (`packages/dsh-tool-mode/package.json`: dependency `^0.1.0`, `bundledDependencies`), so tool-mode must be rebuilt/re-bundled after the contracts publish; the plan never orders that.
2. **Install is assumed atomic.** “One restart after all packages are installed” is operator discipline, not a check. During the window (or a crashed/aborted install) an old host serves the new extension — BLOCKER-1 makes that a hard break, not a degrade.
3. **Rollback is untested and incomplete.** No pinned-install verification, no rehearsal, no post-rollback Code Mode gate check; it does not say rollback must include extension-laya 1.0.4 (leaving 2.0.0 produces the reverse mismatch), and “keep the v1 definitions available” has no implementation (BLOCKER-1).
4. **No kill switch/feature flag.** `adoption.router` is “NEW” (L244–245) but no schema/default/off semantics are specified (only a test name “off mode leaves the digest unchanged”, L260); R26 is unconditional on an empty store; R27 has no enable/disable; R24’s `verify` action is always present. The only mitigation is a full version rollback plus an operator restart, so a misbehaving router/shadow/verify cannot be disabled in place.

**Fix:** name the contracts package version/bump policy, add a step “rebuild tool-mode against the published contracts tarball”, make the three-install+restart sequence a checked script with a version manifest, specify a complete rollback matrix (all three packages + evidence/gate check) and a tested kill switch for router/shadow/verify (defaults off or operator-gated).

---

## MAJOR-4 — Operator-only prerequisites the plan assumes are not gates.

**Plan quotes:** L24 “No live host restart by the agent; the operator restarts.” L432 “released packages installed from the REGISTRY into the web profile, the operator has restarted”; L376 M0 gate “fixtures + review records committed; no code”; L502–525 “Open decisions (need operator sign-off before M1)”; L464 “`pnpm-workspace.yaml` `minimumReleaseAgeExclude`”.

**Gaps/evidence:**
- O1–O9 sign-off is a prose prerequisite (“need operator sign-off before M1”) with no checked-in artifact or command that fails M1 if absent. The milestone table does not reference the sign-off at all.
- M0’s “review records committed” does not name paths, formats, reviewers or a check; R19/R22 thresholds (`abstainMarginReviewedAt`, `trustMarginReviewedAt`), the R22 NEW labelled set, and R25 ground truth are operator-authored files whose absence the plan only records as BLOCKED prose.
- The profile pin files are not named concretely: the plan says `package.json` + `pnpm-workspace.yaml`, but no such workspace file exists in the checkout (glob found none under `D:\DEV\tool-mode\dsh-tool-mode`); the profile lives outside the repo and the plan never gives its path or an install/restart command.
- No per-release baseline: L388–392 records a plan-time listener PID/start time; M3/M4/M5 probes each need a fresh verified PID/version record, but the gates do not require recording it (only “probe after install”).

**Impact:** release can start with unsigned O1–O9, missing review files, or a stale baseline, and still claim a milestone gate passed; the operator restart is the single point of failure with no checklist.
**Fix:** add a checked-in review manifest (path, hash, reviewer, date, decision id) and a gate script that fails M1/M2/M5 without it; name exact profile files and the restart command; require a per-milestone baseline JSON (PID, start time, installed versions) before any live probe.

---

## MAJOR-5 — P0 priority/sequencing contradicts the source report and lets P0 requirements be blocked by P1/P2.

**Plan L45:** “and R26/R27 are now P0 scope.”
**Report priority order (L115–119):** “P0: R18, R19, R20, R25. P1: R21, R22, R23. P2: R24.” R26/R27 are not in that list (their section headings say P0 at report L124/L179, so the report itself is inconsistent — but the plan silently picks the headings and asserts “now P0” without recording the amendment or operator sign-off).
**Plan L384–386:** “R26 ships with R23 because the routing hint is its second half.” **L265–267:** R23 may end “BLOCKED + amendment request.” → a P0 R26 (M4) is blocked by a P1 whose own acceptance may be waived to BLOCKED.
**Plan L368–370:** “R27 depends on R19, R24’s verified-outcome channel and R26’s structural fallback … scheduled last and marked BLOCKED until they exist.” R24 is P2 (L119), and R27 is P0 (L347) — a P0 cannot ship before a P2 by plan construction, and M1/M2/M3 gates can release without any R26/R27 evidence. O9 (L523–525) offers only “accept the dependency” as a recommendation, not a signed decision.

**Impact:** the “P0” label is not a release constraint; a release can ship the P1/P2 line while both P0 cold-start capabilities are blocked, or hold P0 behind a P1 that is allowed to fail. This also fails the plan’s own §0 “do not regress … no model tool demoted” only indirectly (capability surface is intact), but the sequencing claim is unsupported.

**Fix:** reconcile the plan’s priority labels with the report’s priority list explicitly (and get O9 signed), or schedule a thin R26/R27 P0 slice earlier; make the milestone gate state which P0 items must be PASS (not BLOCKED) for that release.

---

## MINOR-1 — Registry propagation check has no integrity/cache verification.
Plan L462–463 polls `npm view <pkg>@<version>` and a HEAD on the tarball, then installs from the registry. It does not compare the expected tarball integrity/digest of the built artifact, does not force a fresh cache/metadata read, and does not record `dist.integrity`. A cached pnpm metadata read or a registry CDN edge can still serve the previous metadata; version immutability limits, but does not remove, the risk. Add `npm view <pkg>@<version> dist.integrity` + `pnpm add --prefer-online`/`--force` and record it.

## MINOR-2 — R26 artifact ordering lacks the “all artifacts stay listed” disclaimer.
R26’s test says “a perItem artifact outranks an aggregate at zero uses” (L338) but, unlike R24 (L295 “every eligible artifact stays listed”), it never states that the ordering is not a removal. The operator’s no-demotion sentence (L25–26) is scoped to model tools, not artifacts, so the ambiguity is one reading away from violating the operator’s intent. One sentence + test assertion (both rows still listed) closes it.

## MINOR-3 — R26 synthesized Rule is not budgeted with the R8 caveat/clause grammar.
The plan requires a composed clause (`Verify/Rule/Flag`) to survive within 240 chars (L480–485) and separately requires the cold-start synthesized `Rule:` (L332–333). No test budgets the synthesized rule + R8 aggregate caveat + R13 evidence together; the “keep the Rule (the invariant)” rule can be violated by truncation in exactly the cold-start case the plan cares about.

## MINOR-4 — Live-probe profile/restart prerequisite is under-specified per milestone.
L432 names the web profile only; M2’s R21 60-item probe and M3–M5 probes each require a released install + restart, but the plan does not name the disposable headless profile (if used), the exact restart/verify command, or the per-release baseline record; only the plan-time baseline exists (L388–392). Gate each probe on a recorded PID/start/version file for that release.

---

## Attempted attacks that FAILED (no finding)

1. **Registry lag alone breaks install order.** The plan requires `npm view` + tarball HEAD before install and installs from the registry, not a local tarball (L460–463). npm versions are immutable; the residual risk is integrity/cache (MINOR-1), not a silent old-version install.
2. **Stale confinement evidence reaches publish.** `packages/dsh-tool-mode/package.json` `prepublishOnly` = `npm run build && npm run check:confinement`, and the plan’s release gate runs `verify:release`; a stale artifact blocks publication. The real gap is the pre-publish milestone gate (MAJOR-2), not a missing publish guard.
3. **R18(b) “removing confidence” violates DEC-04 or the report.** Spec DEC-04 (L1288) explicitly says “Disabling a confidence field is better than mislabeling it”, and report R18 acceptance (L26) allows “or the field is gone”. The option-b decision is legitimate — this attack fails.
4. **R21 batch is a breaking contract change.** R21 is a NEW tool (`decision_batch`) with its own extension-local 1.0.0 contract (L197–202); existing callers/tools are untouched. No break found in the plan text.
5. **R26 demotes a model tool from the capability surface.** R26 changes the digest directive/ranking, not R16’s capability index; the structural guard (L476–478) and R16 keep every registered class. The no-demotion rule is scoped to model tools, so this attack fails as written (artifact-ordering ambiguity is MINOR-2).
6. **Rollback necessarily reopens Code Mode or leaves stale evidence.** The old pinned package carries its own version-keyed confinement artifact and `check:confinement` validates against the package version; I found no evidence that rollback would be gate-blocked. Not claimed as a bug (also not proven — no rehearsal exists; see MAJOR-3).

---

## Unexamined / limits of this review

- Not read in full: `2026-11-22-decision-model-prior-art.md`, `2026-11-22-cold-start-design.md`, `2026-11-22-adversarial-review-verdict.md`, the raw `runlog.jsonl`/`reviews.jsonl` entries, and the E48/E49/E50/E40 notes (used only through the plan’s quotations and the report’s summaries); spec DEC-05/06 prose was not read beyond its heading.
- No live registry state, npm lag, or profile pin file was inspected (the referenced `pnpm-workspace.yaml` is not present in this checkout); installation/rollback claims are reasoned from the repo/plan, not observed.
- Installed agents, stored workflows and non-Laya extensions were not inventoried beyond `extension-laya`’s manifest; other contractVersion consumers may exist.
- No suite, model probe, build or registry mutation was run, per the read-only brief.

**Bottom line:** the plan’s versioning story (D2) and its R27 record are the two blockers: the host ignores `contractVersion` and has no multi-version path, and R27 cannot measure the graduation it promises while its ledger/privacy is undefined. The release procedure, confinement gate placement, operator prerequisites, and P0 sequencing are the five majors; none is a documentation nit — each can produce a failed acceptance or a broken release window.
