# Independent verification — decision-model plan (R18–R27)

**Verifier:** independent agent (fresh context, read-only). **Date:** 2026-11-22 ~10:5x +08:00.
**Artifact verified:** `docs/decision-model-implementation-plan.md`, 531 lines, the revision that answers
`D:\DEV\tool-mode-internal\research\reports\2026-11-22-decision-model-requirements.md` rev 2026-11-22 10:16.
**Method:** every check below was re-derived from the plan text, the requirements text, and the repository/host
itself. `.plan-review/requirements-audit.md` and `.plan-review/technical-audit.md` were present but were **not**
used as proof; nothing here rests on them.

## Overall verdict: **PASS**

9 checks, **9 PASS / 0 FAIL**. No MUST-FIX defect. Three MINOR defects are listed at the end; none blocks M0 or M1.

| # | Check | Verdict | Evidence (plan line:quote, or file:line) |
|---|---|---|---|
| 1 | Coverage: every R18–R27 has behaviour, seam, RED tests, acceptance, priority | **PASS** | All ten cards carry a priority in the heading (L98 R18 P0 … L339 R27 P0), a "Seams:" block, a "Red tests" list, and an acceptance/evidence statement: R18 L132-134; R19 L166-168; R21 L206-209; R22 L232-233; R23 L260-262; R25 L312-313; R26 L335-337; R27 L356-358. R20 (L172-189) and R24 (L264-289) state acceptance only through their red-test cases plus the §10 unit-evidence cells (L484 "greeting/negative cases"; L488 "ranking/migration") — see MINOR-2. Requirements all exist: R18–R27 at requirements.md L18, L28, L40, L51, L61, L71, L84, L96, L124, L179. |
| 2 | R22 acceptance uses a NEW labelled set (not E49) + set construction + margin definition | **PASS** | L219-223: "build a NEW labelled decision set (R22's acceptance explicitly excludes E49…)" under NEW `verification/fixtures/decision-model/r22/`: ">=40 rows with prompt, options/levels, a human-verified answer, and a human label `must-recheck` vs `trust`… reviewed before any margin is observed. Margin definition is fixed: `p_top1 - p_top2` for k-way; `|p_yes - p_no|` for binary." L232: "replay on the NEW set only; E49 remains a separate regression test". Matches requirements.md L69 ("The set and margin definition must be specified before this is testable"). |
| 3 | R23 as written: three tiers, R19-gated Laya at tier 2, replace mode; E50 is a gate | **PASS** | L237-240: "(1) deterministic shape heuristic; (2) the R19 margin-gated Laya (R18/R19/R20 applied); (3) the solver as the final router. The router output is a tool-family hint that REPLACES the fixed 'Use X' line." L242-245: "E50 evidence is a GATE, not a redesign… Tier 2 is enabled only when R19's reviewed threshold exists… No silent substitution of the required tier 2." Mirrors requirements.md L76-82 word-for-word in substance. No competing tier (no Needle tier) appears anywhere in the plan. |
| 4 | R18(b) + DEC-06 reconciliation explicit; standard `decision.choose` v2 has abstained + nullable chosen | **PASS** | L63-70 D1: confidence removed; "Raw per-option mass stays, named `probabilityKind:'model_probability'` (DEC-06); a new `margin`… is the triage signal, never a probability"; reconciliation deferred to O8 L511-513. L110-111: "`decision.choose` 2.0.0 = `{chosen: integer|null, abstained: boolean, scope, margin, reason}` (abstention requires the nullable choice)". Independently confirmed in the checkout: `packages/tool-mode-contracts/src/contracts/standard.ts:324-348` is **1.0.0** with `chosen: {type:'integer', minimum:0}` (non-nullable) and `confidence: {type:'string', enum:['confident','likely','tentative']}` — so D1's "STRING ENUM confidence, not a number" and the need for a nullable chosen are both factually correct. |
| 5 | No fabricated numbers/thresholds/statuses; exact runlog quotes | **PASS** | Every `0.10` is JEV's own scale or an explicit warning, never a default: L31 "margin >= 0.10 ON ITS OWN SCALE", L41 "must not copy JEV's 0.10 onto Laya's uncalibrated mass", L142, L148-151, L509. No `0.15` anywhere. Thresholds require reviewed provenance (L139-141 `abstainMarginReviewedAt`; L214-215 `trustMarginReviewedAt`; L507-510 O7). Statuses at plan time are planned/BLOCKED/NOT_RUN (L482-491); L313 "otherwise the status is FAIL, not 'weak'". Quotes verified against `runlog.jsonl` line 197: "Is 2+2 equal to 4?' -> yes (0.5277); … 'Is water wet?' -> yes (0.5252) … 'Is Bonjour a French greeting?' -> no (0.52) WRONG" — the plan's L149-151 uses exactly those strings and numbers, and the derived margins (0.5277→0.0554, 0.52→0.04) are arithmetically correct. The plan also self-retracts an earlier wrong claim (L150-154) rather than hiding it. |
| 6 | Every referenced npm script and local path exists, or is explicitly marked NEW | **PASS** | Scripts all present in root `package.json`: `test`, `test:contracts`, `test:extensions`, `test:integration:dsh`, `typecheck`, `build`, `verification`, `verify:built`, `verify:docs`, `verify:verification`, `verify:manifests`, `verify:packed`, `verify:release`. Seam files present: `extension-laya/src/{index,pure,typed-decision}.ts`, `extension-laya/schema/decision-{test,choose,score}.output.json`, `tool-mode-contracts/src/contracts/standard.ts`, `dsh-tool-mode/src/{jev,artifact-usage,adoption-digest-ranking,library-digest}.ts`, `verification/tdd-red-evidence.md`, `scripts/record-confinement-evidence.mjs`. Fixtures present at the stated sizes: `english-16k.wav` 108,010 B, `imf-spoken-word.wav` 2,336,934 B, `describe-probe.jpg` 4,393 B, `context-command.png` 30,543 B (L293-294 claims 108 KB / 2.3 MB / 4.4 KB / 30 KB). All six NEW-marked items are genuinely absent today: `task-router.ts`, `cold-start-digest.ts`, `probe-speech-vision.mjs`, `probe-decision-batch.mjs`, `verification/results/decision-model/`, `verification/fixtures/decision-model/r22/`. The `adoption.digest` pointer (L240 "index.ts:929") is accurate: `src/index.ts:929` is `digest: z.boolean().default(true)` inside `adoption: z.object({...})` (L927), and the block has no `router` key, so `adoption.router` is correctly labelled NEW. |
| 7 | Verification/TDD steps executable | **PASS** | §5 L387-394 is an ordered protocol (red test → ledger → minimum seam → mutation → adjacent → full → typecheck/build/lint → verification → bump/publish/install/restart/probe). §6 L402-415 maps twelve layers to commands that all exist (verified in check 6), including the confinement command at L411 `node scripts/record-confinement-evidence.mjs --out packages/dsh-tool-mode/verification/ptc-confinement-evidence.json` (script exists). Live-probe prerequisites are explicit at L423-424 (registry install + operator restart + recorded listener PID, "a restart claim is verified, never assumed"). Statuses: see MINOR-1. |
| 8 | No contradictions | **PASS** | Tier 2 is Laya consistently (L80-83, L242-245) and nowhere else. Ordering is stated and consistent with the milestone table: L376-377 "P0 R25 acceptance (M3) deliberately precedes P2 R24 (M5)", matching L368-373 (M3 R25; M5 R24+R27). R26 and R27 both present (L315, L339; requirements L124, L179) and both P0. Baseline paragraph present (L380-383). Milestones M0–M5 are consistent with each card's stated gate (L368-373) and with R27 scheduled last by dependency (L360-362, O9 L514-516). |
| 9 | Does not claim the unverified live baseline; records PID/version to re-check | **PASS** | L380-383: "(technical audit: UNVERIFIED in-checkout): before any probe, record the listener PID + start time and the installed package versions. At plan time: listener PID 2392 started 2026-11-22T09:27:03; profile pins `@try-works/dsh-tool-mode` 0.5.119… Re-verify and store this in `verification/results/decision-model/baseline.json`; a missing record makes live probes BLOCKED." I re-verified both independently: the listener on 3080 is **PID 2392, started 2026-11-22T09:27:03**, and the profile package.json reads **0.5.119**. The recorded evidence is therefore accurate; see MINOR-3 for the header/§4 wording tension. |

## Independent re-verification performed (not taken from the plan)

| Fact | Where I checked | Result |
|---|---|---|
| Listener PID + start time | `Get-NetTCPConnection -State Listen -LocalPort 3080` → `Win32_Process` | PID **2392**, 2026-11-22T09:27:03 (matches L381) |
| Profile pin | `…\.dsh\profiles\web\node_modules\@try-works\dsh-tool-mode\package.json` | **0.5.119** (matches L382) |
| Standard `decision.choose` current shape | `tool-mode-contracts/src/contracts/standard.ts:324-348` | 1.0.0; string-enum `confidence`; non-nullable `chosen` (confirms D1/D2) |
| `adoption.digest` key location | `dsh-tool-mode/src/index.ts:927-933` | `digest: z.boolean().default(true)` at L929 (confirms L240/L929) |
| Runlog calibration quotes | `runlog.jsonl` line 197 | 0.5277 / 0.5252 / 0.52 WRONG, exact prompt strings (confirms L149-151) |
| Fixture existence and sizes | `Test-Path` + `Length` on all four | all four exist; sizes match the stated KB figures |
| Eleven referenced repo paths | `Test-Path` | all present |
| Six NEW-marked paths | `Test-Path` | all absent, so the NEW labels are honest |

## Remaining defects — all three CLOSED (see "MINOR fixes re-check" at the end)

**No MUST-FIX defects.** The plan is internally consistent and its evidence statements are true as far as I could
check them independently. Three MINOR defects, none of which blocks M0/M1:

1. **MINOR-1 (status vocabulary).** §0 L19 declares "Statuses are PASS / FAIL / BLOCKED / NOT_RUN", but the §10
   traceability column "Status at plan time" uses `planned` (L482, L483, L484, L485, L487, L488, L489, L490) and
   `planned; live NOT_RUN` (L485-487). *Fix:* write `NOT_RUN (planned)` in that column, or add `planned` to the
   declared vocabulary and say it is a plan-time state, not a run result.
2. **MINOR-2 (missing explicit acceptance).** R20 (L172-189) and R24 (L264-289) have no "Acceptance:" line; their
   acceptance is expressed only as red-test cases plus §10 unit-evidence cells (L484, L488). R20's acceptance sentence
   is referenced inside a test name (L182 "the R20 acceptance sentence"), which is thinner than the other cards.
   *Fix:* add one Acceptance line per card (for R20, the requirement's own sentence at requirements.md L49; for R24,
   requirements.md L93-94).
3. **MINOR-3 (baseline epistemic status).** The header L3-5 states as fact that 0.5.119 is "installed and RUNNING
   (host restarted 2026-11-22 09:27; the live prompt carries the full 0.5.119 capability index)", while §4 L380
   calls the same baseline "(technical audit: UNVERIFIED in-checkout)". Both are defensible but the same claim carries
   two different statuses. *Fix:* cite the verification (PID 2392 / 0.5.119, as I independently confirmed) in the
   header, or hedge the header to match §4.

## What I did not verify (stated rather than implied)

- I did not execute any suite, build or probe: the plan is unimplemented (status "PLAN — not started"), so there is
  no code to run. Checks 1-9 are plan-vs-requirements-vs-repo checks, not execution results.
- I verified that the listener PID/start and the profile pin match the plan. I did **not** verify the claim that "the
  live prompt carries the full 0.5.119 capability index" — that is a prompt-content claim I cannot inspect from here,
  and it remains the only unverified assertion carried in the header (see MINOR-3).
- I did not use the two prior audit files in `.plan-review/` as evidence, and I did not treat the E48/E49/E50 notes as
  proof of anything: they are n=2 pilots, which the plan itself says (L11-12) and which my check 5 relied on only for
  the exact quoted numbers.

## MINOR fixes re-check (follow-up, 2026-11-22)

Scope: the three MINOR defects only, re-checked against the revised plan. Nothing else was re-audited, and the plan
was not edited. Line numbers in the defect list ABOVE refer to the pre-fix revision; the evidence below cites the
current revision.

| Defect | Status | Evidence in the revised plan |
|---|---|---|
| MINOR-1 — status vocabulary | **CLOSED** | §0 L20-22: "Run statuses are PASS / FAIL / BLOCKED / NOT_RUN. A live probe that cannot run … is BLOCKED or NOT_RUN, never PASS. `planned` in section 10 is a PLAN-TIME label for work not started; it is never a run result." |
| MINOR-2 — R20/R24 lacked an explicit acceptance | **CLOSED** | R20 L190-191: "Acceptance: `decision_test` on 'is this word a greeting' returns out-of-scope/abstained, not a coin-flip answer; the false-positive guard still passes a document that merely contains excluded words." R24 L292-293: "Acceptance: after N recorded uses with verifications, the digest's primary artifact is the one with the highest verified-correct rate, not the highest raw count; the cheapest verifiable route is present regardless of rank." Both match the requirements (requirements.md L49, L93-94). |
| MINOR-3 — baseline epistemic status | **CLOSED** | Header L3-6: "Baseline (re-verified: listener PID 2392, started 2026-11-22T09:27:03; profile pins 0.5.119) … the session's system prompt carries the 0.5.119 capability section (observed in-session; re-check on restart). See the baseline-evidence paragraph in section 4." §4 L388-392: "Independently re-verified at plan time: listener PID 2392 started 2026-11-22T09:27:03; the profile pins … The claim that the live prompt carries the 0.5.119 capability line is observed in-session, not recorded as an artifact. Store all of it in `verification/results/decision-model/baseline.json` and re-check on restart." The word `UNVERIFIED` no longer appears anywhere in the plan (grep: 0 hits). |

**Effect on the verdict: unchanged — PASS, 9/9 checks, no open defects.**

Two notes on how the fixes work, so a future reader does not misread them:

- MINOR-1 was resolved by **defining** the label, not by changing the §10 cells: L491, L493, L494, L496, L497, L498
  and L499 still read `planned` (and `planned; …`). That is internally consistent now because §0 L21-22 defines it as
  a plan-time label. A reader of §10 alone still needs §0 first; no further action needed.
- MINOR-3 now honestly labels the one claim I could not verify: the prompt-content assertion is "observed in-session,
  not recorded as an artifact". The PID/version half I had already verified independently (PID 2392 at
  2026-11-22T09:27:03; profile 0.5.119), and the plan now cites it as re-verified rather than unverified.
