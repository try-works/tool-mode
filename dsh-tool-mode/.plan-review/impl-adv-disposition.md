# Implementation adversarial review — dispositions

Reviewers: contracts (task-119), integration (task-120), TDD (task-121). Reports in .plan-review/impl-adv-*.md.
This file records what was fixed, rejected with reason, or deferred (with a task id). Working tree only.

## Integration findings
| Finding | Disposition |
|---|---|
| B1 extension version 1.0.4 vs 2.0.0 | FIXED: package.json + manifest 2.0.0; packaging test asserts one identity |
| B2 config/ not in files | FIXED: "config" added to extension-laya and dsh-tool-mode files; packaging tests assert it |
| M1 describe contractVersion null | FIXED: host reads the installed manifest tool's version; test asserts 2.0.0 |
| M2 describe fix not in a host release | FIXED: tool-mode bumped 0.5.120; confinement evidence re-recorded for 0.5.120 |
| M3 stale lib lacks batch | FIXED: rebuilt extension and host lib after R21 |
| m1 evaluation.ts zero-caller | DEFERRED: task-125 (wire or stop shipping) |
| m2 ext-matrix coverage | PARTIAL: v2 fixtures updated; local/typed/batch rows DEFERRED task-125 |

## Contracts findings
| Finding | Disposition |
|---|---|
| B1 scope false negatives (arithmetic equation, ISO date, polite generation) | FIXED: patterns broadened; regression tests added |
| B2 reviewed abstainMargin not echoed in payload/schema | FIXED: abstainMargin added to payload + three local schemas + batch rows; tests added |
| M1 false-positive guard test-only | FIXED: greeting/thanks patterns narrowed (a/an + greeting); "Is this thank you note positive?" stays in scope |
| M2 coverage/replay not wired | DEFERRED: task-123 (evaluateR19Replay + fixtures + coverage) |
| M3 R22 replay lacks confident-row accuracy | DEFERRED: task-124 |
| M4 abstained with non-null answer / batch hardcodes false | FIXED: null answer forces abstained + clears reliability; batch derives from payload; tests added |
| m1 schemas optional marginThreshold/reliability | FIXED: required in three local schemas and batch rows |
| m2 replay blind protocol | FIXED: reviewedAt must parse, blind:true and reviewer required; test added |
| m3 manifest limits 16 vs 32/10 | FIXED: descriptions now 32 options / 10 levels |
| m4 ReviewedAt accepts any string | FIXED: Date.parse required |

## TDD findings
| Finding | Disposition |
|---|---|
| B1 standard decision.choose/JEV still confidence | REJECTED as a defect for this deployment: M0 inventory proved the live tools are extension-local; plan O2 resolved local-only. Standard/JEV stay 1.0.0 and are recorded out-of-scope in R18 status |
| B2 R19 "ships ungated" | BY DESIGN: proposed config must leave the gate BLOCKED; payload now echoes abstainMargin only from a reviewed config and the provider exposes margin-gate-blocked. Live acceptance remains BLOCKED |
| M1 no per-requirement status artifacts | FIXED: verification/results/decision-model/R18..R27.json + README |
| M2 red logs lacked green captures | FIXED: green/ logs for m1a..m2 (Lead re-runs) |
| M3 R21 live probe absent | FIXED: scripts/probe-decision-batch.mjs (+ --check); live result still NOT_RUN |
| M4 M1a no mutation/post-fix evidence | PENDING: append mutation after the suite (Lead) |

No finding was "fixed" by weakening a test: out-of-scope edits to laya-decision/typed-decision were additive manifest-list updates.
