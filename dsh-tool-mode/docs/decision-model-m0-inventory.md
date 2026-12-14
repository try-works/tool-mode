# Decision-model M0.1 surface inventory and baseline

Status: recorded baseline. Task: M0.1 (task-108). No model probes were run; every value below has the command/source in its row or section.
Audit host: D:/DEV/tool-mode/dsh-tool-mode checkout plus the live DSH web profile at C:/Users/erikb/.dsh/profiles/web.

## 1. Live host and listener

| Fact | Value | Source |
|---|---|---|
| Listener | 127.0.0.1:3080 | Get-NetTCPConnection -LocalPort 3080 -State Listen |
| PID | 2392 | same command, OwningProcess |
| Process | node | Get-Process -Id 2392 |
| Start time | 2026-11-22T09:27:03.2759043+08:00 | Get-Process StartTime |
| Command line | node  --import tsx/esm apps/cli/src/bin.ts web --no-open | Get-CimInstance Win32_Process |
| Catalog revision | 17 | tool_mode_describe result catalogRevision |

## 2. Installed versions

| Package | Installed version | Evidence |
|---|---|---|
| @try-works/dsh-tool-mode | 0.5.119 | C:/Users/erikb/.dsh/profiles/web/node_modules/@try-works/dsh-tool-mode/package.json; profile pin 0.5.119 in C:/Users/erikb/.dsh/profiles/web/package.json |
| @try-works/tool-mode-contracts | 0.1.1 | C:/Users/erikb/.dsh/profiles/web/node_modules/@try-works/dsh-tool-mode/node_modules/@try-works/tool-mode-contracts/package.json |
| @try-works/tool-mode-extension-sdk | 0.1.5 | C:/Users/erikb/.dsh/profiles/web/node_modules/@try-works/dsh-tool-mode/node_modules/@try-works/tool-mode-extension-sdk/package.json |
| @try-works/extension-laya (deployed) | 1.0.1, 1.0.2, 1.0.3 (latest 1.0.3) | C:/Users/erikb/.dsh/profiles/web/extensions/extensions/@try-works/extension-laya/<version>; lock entries at C:/Users/erikb/.dsh/profiles/web/extensions/extensions.lock.json |
| @try-works/extension-laya (source package) | 1.0.4 | D:/DEV/dsh-model-as-tool/node_modules/@try-works/extension-laya/package.json; NOT present in the profile lock/deployment store |

Extension state: {"installation":"installed","desiredActivation":"active","observedActivation":"active","ownerPid":2392,"readiness":{"laya":"prepared-cold"}} (C:/Users/erikb/.dsh/profiles/web/extensions/profiles/default/state.json).

IMPORTANT: the source package is 1.0.4, but the profile deployment store and lock contain only 1.0.1, 1.0.2 and 1.0.3. The live descriptions match the 1.0.3 manifest for all three tools. The exact active-version pointer is UNVERIFIED because state.activeVersions is empty; 1.0.3 is inferred.

## 3. Live decision tools (tool_mode_describe)

| Tool | Discovery contract | Kind | Input required | Output required | scoreKind / calibrated |
|---|---|---|---|---|---|
| decision_choose | decision.choose@1.0.0 | extension | prompt, options | chosen, confidence, calibrated, probabilities, abstained | vendor-reported-confidence / calibrated=false |
| decision_test | decision.test@1.0.0 | extension | prompt | decision, confidence, calibrated, probabilities, abstained | vendor-reported-confidence / calibrated=false |
| decision_score | decision.score@1.0.0 | extension | prompt, levels | score, confidence, calibrated, probabilities, abstained | bounded-scale-0-10 / calibrated=false |

The discovery rows report the STANDARD contracts (decision.choose/decision.test/decision.score @1.0.0). The deployed 1.0.3 manifest instead declares extension-local ids:

- decision_choose: contractId @try-works/extension-laya/decision_choose@1.0.0; description match to live = true
- decision_test: contractId @try-works/extension-laya/decision_test@1.0.0; description match to live = true
- decision_score: contractId @try-works/extension-laya/decision_score@1.0.0; description match to live = true

The live output schemas are the extension-local ones (decision_choose: chosen label, numeric confidence, answer_confidence; decision_test: decision label, numeric confidence; decision_score: score label, numeric confidence). The standard contract definitions in packages/tool-mode-contracts/src/contracts/standard.ts are different: decision.choose 1.0.0 requires chosen integer + string enum confidence + reason (lines 324-355); decision.test 1.0.0 requires verdict + string enum confidence + evidence (357-388); decision.score 1.0.0 requires scores[] only (390-427).

Conclusion for M0: the live payloads serve the extension-local 1.0.3 shapes while the discovery surface attributes them to standard decision.*@1.0.0. The source 1.0.4 manifest maps decision_choose to decision.choose@1.0.0, but 1.0.4 is not deployed. This attribution/payload mismatch is recorded for R18 planning; it is not resolved here.

## 4. Contract registry facts (standard.ts)

- decision.choose version 1.0.0 at packages/tool-mode-contracts/src/contracts/standard.ts:327; toolName decision_choose; output chosen integer, confidence enum confident/likely/tentative, reason; semantics scoreKind vendor-reported-confidence, calibrated false.
- decision.test version 1.0.0 at :360; output verdict boolean, confidence enum, evidence; semantics vendor-reported-confidence, calibrated false.
- decision.score version 1.0.0 at :393; output scores[] {index, score}; semantics bounded-scale-0-10, calibrated false.

## 5. Runlog calibration facts

Source: D:/DEV/tool-mode-internal/research/artifacts/workflow-learning/runlog.jsonl:197 (event E45-laya-trivial, RETRO-LOG).

| Prompt | Answer | Confidence | Correct |
|---|---|---|---|
| Is 2+2 equal to 4? | yes | 0.5277 | true |
| Is the sky green? | no | 0.5445 | true |
| Is water wet? | yes | 0.5252 | true |
| Is Bonjour a French greeting? | no | 0.52 | false |

Same source line: decision_choose on a Swedish greeting returned 'Dobry' (Czech), WRONG.

## 6. Machine-readable baseline

Written to verification/results/decision-model/baseline.json with the same facts, plus the raw runlog line, deployed manifest tools, lock entries and listener object. It is the input for R19/R22 threshold work and must be treated as OBSERVED baseline, not tuned acceptance data.

## 7. UNVERIFIED

- Exact active extension-laya version pointer (state.activeVersions is empty); 1.0.3 is inferred from the deployment store and exact live-description match.
- model_tools action describe for model id 'laya' returned 'unknown model laya'; the 18 catalog model ids contain no laya entry. The extension is not represented as a catalog model row.
- No model probes were run; no accuracy or behavioral claim beyond the recorded discovery rows is made.

## 8. Reproduction commands

- Listener/PID/start: Get-NetTCPConnection -LocalPort 3080 -State Listen; Get-Process -Id <PID>; Get-CimInstance Win32_Process.
- Live contracts: tool_mode_describe({tools:['decision_choose','decision_test','decision_score']}).
- Versions: read the package.json files listed in section 2; read C:/Users/erikb/.dsh/profiles/web/extensions/extensions.lock.json.
- Runlog facts: read line 197 of D:/DEV/tool-mode-internal/research/artifacts/workflow-learning/runlog.jsonl.
