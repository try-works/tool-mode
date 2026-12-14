# IMPL status audit — R18-R27 claims vs actual code/tests/evidence

**Scope:** decision-model work only. Read-only audit of the working tree at
D:/DEV/tool-mode/dsh-tool-mode (HEAD 9a33949 plus in-flight changes). No code edits; no full suite.
Focused tests were run where cheap: 56 R24/R26/R27 tests and 33 R19/R20/R21/R22 tests passed.
Evidence/version checks used the status JSON, README, release-install.json, the current manifest,
the installed host, and the npm registry.

**Counts:** BLOCKER 3 · MAJOR 3 · MINOR 2.

## BLOCKER

### B1 — R24 is declared PASS while its acceptance probe is NOT_RUN

- **Claim:** verification/results/decision-model/R24.json:4 says
  "PASS (unit + wiring); seeded live acceptance probe NOT_RUN"; README.md:15 says
  "PASS (unit + wiring)".
- **Plan/requirement:** plan docs/decision-model-implementation-plan.md:578-579 defines acceptance:
  "after N recorded uses with verifications, the digest's primary artifact is the one with the
  highest verified-correct rate ...; the cheapest verifiable route is present regardless of rank."
  A seeded live probe is the only claim in R24.json:21.
- **Evidence:** R24.json itself records the acceptance probe as NOT_RUN. The cited tests
  (R24.json:12-15) are unit/wiring tests; focused runs pass (56 tests across R24/R26/R27), but
  none performs N recorded uses through the mounted digest and measures the ranked artifact.
  The README table therefore presents requirement-level PASS without acceptance evidence.
- **Exact fix:** change R24.json and the README row to
  "PARTIAL (unit + wiring; acceptance NOT_RUN)" or "BLOCKED (acceptance)" until the seeded probe
  is executed and recorded. Do not use PASS for R24 while R24.json:21 says NOT_RUN.

### B2 — R26 is declared PASS while the live acceptance path is NOT_RUN

- **Claim:** verification/results/decision-model/R26.json:4 says
  "PASS (unit + fresh-install structural probe)"; README.md:21 repeats it.
- **Plan/requirement:** plan:636-641 defines acceptance as a LIVE fresh-install probe: isolated
  profile/home, empty authoring store, one neutral task; the digest must carry the catalog line +
  routing hint, the routed decision must abstain to the solver, the solver must complete the task,
  and auto-keep must record the first artifact. It ends "Status: NOT_RUN until release+restart."
- **Evidence:** cold-start-probe.json:12-13 explicitly says the probe measured only
  buildOnDeviceCapabilityIndex -> buildColdStartDigest plus the R23 loader;
  "notMeasured: the prompt-embedded section (needs a live Agent turn); this probe does not claim it."
  The probe checks (cold-start-probe.json:21-38) are function-level, not the live neutral-task path.
  R26.json:23-24 admits warm/used-store behavior is only unit-covered, but that is not the missing
  acceptance arm.
- **Exact fix:** change R26 to "PARTIAL (unit + structural probe) / BLOCKED (live acceptance)"
  until a fresh-install prompt-embedded probe is recorded; keep the structural probe PASS as a
  separate, qualified result.

### B3 — Release-gate confinement evidence is stale and contradicts the documented version

- **Claim:** README.md:31 says "Confinement evidence re-recorded for tool-mode 0.6.0";
  docs/decision-model-operator-handoff.md:13 says "confinement evidence current for 0.7.2".
- **Evidence:** verification/ptc-confinement-evidence.json:6 records
  "packageVersion": "0.5.96" and generatedAt 2026-11-19; it is not 0.6.0 and not 0.7.2.
  The current host package is 0.7.2 (packages/dsh-tool-mode/package.json; installed profile package)
  and release-install.json records 0.7.2. No confinement record for 0.6.0 or 0.7.2 exists in the tree.
- **Impact:** the release/handoff material claims a gate artifact that does not describe the
  released bits. This is a false release claim, not a formatting issue.
- **Exact fix:** rebuild the release and run the release-evidence command
  (npm run release:evidence or the documented equivalent) for 0.7.2; verify the recorded
  packageVersion/generatedAt and commit it. Until then, change README.md:31 and
  operator-handoff.md:13 to "confinement evidence is 0.5.96 and does not cover this release"
  and do not call it current.

## MAJOR

### M1 — The gate-evidence block claims unsupported full-suite counts and contradicts itself

- **Claim:** README.md:27 says host suite 2333 pass / 0 fail / 7 skipped (2340 tests);
  README.md:28 says full npm test 4225 pass / 0 fail / 25 skipped (4250 tests, ~13 min).
  docs/decision-model-operator-handoff.md:13 repeats "Full npm test 4250/4225 pass".
- **Contradiction/evidence:** README.md:35 in the same section says
  "Not claimed: full npm test (the all-package run timed out earlier; targeted gates used)".
  No recorded 2026-11-22 log or history entry contains 2333/2340 or 4225/4250;
  verification/runs/history.json ends with generic 309-PASS entries from 2026-11-20, and
  verification/logs/verify.log is an old 0.1.0 run. The counts therefore have no reproducible
  evidence and one sentence explicitly disclaims the full run.
- **Impact:** the status README is the release/acceptance summary; contradictory unsupported
  counts make the PASS claims unauditable.
- **Exact fix:** delete the counts and the "Full npm test" claim or rerun the two commands and
  archive their exact stdout under verification/results/decision-model/ with date/commit; make
  README.md:28 and README.md:35 agree. Update operator-handoff.md:13 the same way.

### M2 — Cited green evidence files are missing; several "all green" claims have only red logs

- **Missing files cited by status JSON:**
  - R19.json:17 cites green/m1d-r19-margin.log — absent.
  - R21.json:14 cites green/m2-r21-batch.log — absent.
  - R22.json:17 cites green/m1e-r22-margin.log — absent.
  - R18.json:15-16 and R20.json:13-14 are present in green/; green/ contains only
    m1a-describe-attribution.log, m1b-r18-v2.log and m1c-r20-scope.log.
- **Other statuses:** R24.json:17-19, R26.json:19-21 and R27.json:20-25 cite only red logs;
  README.md:33 nevertheless says "Focused M4/M5 cores ... all green".
- **Coverage:** I ran the focused R24/R26/R27 tests (56 pass) and R19/R20/R21/R22 tests
  (33 pass), so the test claims are plausible, but the status evidence still points at files
  that do not exist. A reader cannot reproduce the claimed green run from the status artifact.
- **Exact fix:** add the missing green logs (or replace the evidence arrays with the exact
  commands and recorded outputs), then update README.md:33/36. Do not call a suite green on a
  red-only evidence list.

### M3 — Stale version/status claims in the status JSON, README, and plan

- **R18:** R18.json:6 says the local contracts are 2.0.0; the current manifest
  (packages/extension-laya/tool-mode.extension.json) declares local decision_test/
  decision_choose_local/decision_score at 2.1.0 (decision_batch 1.1.0), and
  packages/extension-laya/package.json is 2.1.0.
- **README:** README.md:32 says "Packaging: extension-laya 2.0.0 (package = manifest)" while
  README.md:20 correctly says 2.1.0 was published and the current package/manifest are 2.1.0.
- **Plan status:** docs/decision-model-implementation-plan.md:723-724 records
  "host 0.6.0 ... extension 2.0.0"; current host package is 0.7.2 and extension is 2.1.0.
  release-install.json:6-15 records both release versions.
- **Exact fix:** update R18's 2.0.0 references to the 2.1.0 contract/package lineage (or state
  "2.0.0 baseline, now 2.1.0"), update README.md:32, and refresh the plan's M1/M2 status block
  to 2.1.0/0.7.2 or mark it historical with dates.

## MINOR

### m1 — Some R24 unit tests exercise a module production does not import

- **Claim:** R24.json:12-16 lists preference-ranking.test.ts among the tests supporting
  "PASS (unit + wiring)".
- **Evidence:** the first eight tests in packages/dsh-tool-mode/tests/preference-ranking.test.ts
  import ../src/preference-ranking.ts; no production file imports preference-ranking.ts (the
  production digest uses rankAdoptionCandidates from adoption-digest-ranking.ts). The same test
  file does have three digest-wiring tests at lines 145-187 against the production ranking module,
  and those pass. The status count therefore overstates the production-path coverage.
- **Fix:** either wire the pure preference-ranking module into the digest, or move/remove the
  unused-core tests and cite the digest-wiring tests explicitly; do not present all 16 as
  production wiring evidence.

### m2 — R18/R20 are unit-only claims and should stay visibly qualified

- **R18:** R18.json:4 correctly says "PASS (unit, local surface) / NOT_RUN (standard-JEV arm)";
  the standard/JEV arm is deliberately out-of-scope per plan:329-332, so no overclaim is counted.
- **R20:** R20.json:4 says "PASS (unit)", but R20.json:16-18 admits the production call shape is
  scopeOf(prompt,prompt) and there is no separate document/predicate API. The plan acceptance
  (plan:420-421) includes the false-positive guard on a supplied document; the green test at
  decision-scope.test.ts:143-147 exercises the helper directly, not a production decision call.
  The unit status is defensible only while it stays explicitly "unit"; do not promote it to
  acceptance/PASS without a production-path test.
- **Fix:** keep both qualified as unit-only in README.md/R18/R20 and avoid describing them as
  requirement-complete. If R20 is to be promoted, add a production test/API for the separate
  document/predicate guard.

## Per-requirement verdicts (including claims that held)

| Req | Claim | Audit verdict |
|---|---|---|
| R18 | PASS unit/local; standard-JEV NOT_RUN | Honest qualification; status version 2.0.0 is stale (M3). |
| R19 | BLOCKED (live acceptance) | Honest: proposed config, loader BLOCKED, replay BLOCKED; missing green log (M2). |
| R20 | PASS unit | Unit-only; acceptance false-positive guard not run through production (m2). |
| R21 | PARTIAL; live probe NOT_RUN | Honest; status JSON explicitly records the probe as not run; missing green log (M2). |
| R22 | BLOCKED (acceptance) | Honest: draft fixtures, blind/provenance required; missing green log (M2). |
| R23 | PARTIAL (unit) / BLOCKED acceptance | Honest: proposed pattern file, tier-2 gate not run. |
| R24 | PASS (unit + wiring); live probe NOT_RUN | Overclaim: PASS without acceptance (B1); unwired pure tests (m1). |
| R25 | BLOCKED (live) | Honest: baseline/comparison BLOCKED, no expected files. |
| R26 | PASS (unit + structural probe) | Overclaim: live acceptance NOT_RUN and probe not prompt-embedded (B2). |
| R27 | PARTIAL (served path + caller-reported) | Honest: canned integration, no live inference, rule-verified channel NOT_RUN. |

## Version/registry checks that held

- Current package and manifest agree: extension-laya 2.1.0, host 0.7.2.
- Registry view for @try-works/extension-laya@2.1.0 and @try-works/dsh-tool-mode@0.7.2 matches
  the release-install integrities.
- Installed host on disk is 0.7.2 and the profile dependency is 0.7.2.
- Extension 2.1.0 is published but NOT installed (store contains 1.0.1/1.0.2/1.0.3);
  running host PID 2392/listener 3080 is still present, so the "restart NOT_RUN" qualification
  is consistent with the evidence.

## What I did not run

No full suite, no live host restart, no live probe, no operator review. The focused test runs above
are development evidence only; they do not convert any operator-gated requirement to PASS.
