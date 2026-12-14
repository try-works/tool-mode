# ADV-2 — implementation-feasibility attack on the decision-model plan (R18–R27)

Reviewer: alchemy-v2. Date: 2026-11-22. Read-only. Stance: the plan is wrong until proven otherwise; nothing
below accepts a plan statement as evidence.

Inputs actually opened: plan `docs/decision-model-implementation-plan.md` (L1–372, 540 lines total),
`packages/tool-mode-contracts/src/registry.ts` (302 lines), `packages/dsh-tool-mode/src/bindings.ts` (L230–320),
`packages/dsh-tool-mode/src/extension-dispatch.ts` (L78–132), `packages/extension-laya/tool-mode.extension.json`
(160 lines, L1–76), `packages/tool-mode-extension-sdk/src/manifest.ts` (grep), `src/worker.ts` (grep),
`research/sources/repo/2026-11-22-e50-routing-and-catalog-adoption.md` (46 lines, full),
`research/artifacts/workflow-learning/runlog.jsonl` (L190–195), `research/reports/…requirements.md` (grep only).

**Not examined (time-box):** plan §4–§12 (sequencing, verification matrix, live-probe protocol, **§8 release/versioning**,
§11 open decisions), the requirements report's R18/R21/R22 revision diff, spec DEC-04/05/06/08 text, E48/E49 notes,
the cold-start-design report, `library-digest.ts` (only line 210 via grep), `on-device-surface.ts` (line 9 via grep),
`tool_mode_tools`/`tool_mode_workflows` schemas, `artifact-usage.ts`, `extension-laya/src/*`.

---

## BLOCKER 1 — R19's M0 prerequisite is unbuildable: the six E50a prompts do not exist

Plan (L146–148): "**M0 prerequisite:** capture the six E50a prompts' full probability vectors from the running model
(the linked evidence has only the 3/6 accuracy line) … Without that capture the R19 replay has no fixture and the
requirement is BLOCKED."

Evidence:
- `research/sources/repo/2026-11-22-e50-routing-and-catalog-adoption.md` is 46 lines. It records a table row
  "Laya decision_choose | 3/6 (50%)" (L10), two illustrative misroutes ("chose 'decision_test' for a lang-count
  task, 'lang_detect' for image-describe", L10) and the conclusion "task-shape routing via Laya or Needle is
  FALSIFIED" (L13). **No prompt text, no per-item route, no probability vector.**
- `research/artifacts/workflow-learning/runlog.jsonl` L192 (`E50a-routing-calibration`): fields are
  `layaRoutingAccuracy:"3/6 (50%)"`, `needleRoutingAccuracy`, `conclusion`, `toolFamilyCalibration`. **No prompts.**

Consequence: R19's replay acceptance (L168–170) is "captured E50a probability vectors as fixtures → the three
misroutes become abstentions". You cannot capture vectors for prompts whose text was never recorded, and prompts
re-authored after reading the conclusion are not "the three misroutes" — they are new fixtures fitted to the
expected answer, which is the exact failure mode D6 and the runlog's retracted E49-B1 entry were about. The plan
therefore cannot reach R19's M0 gate as written, and it names no other source for the vectors.

Cascade, all of it P0/P1: R23 tier 2 is "enabled only when R19's reviewed threshold exists" (L248) and its
acceptance forbids being satisfied by tier 1 or by the solver (L249–250, L266–267) → R23 cannot be satisfied, it can
only be BLOCKED; R27 depends on R19 margins (L368) → also BLOCKED. Three of the plan's P0/P1 requirements deadlock
on one missing artifact.

Fix the plan must specify: re-derive the six prompts from a *fresh* capture run (a probe that calls `decision_test`
/`decision_choose` over a recorded prompt list and writes the returned probability rows), commit the prompt list
BEFORE the run, and re-state R19's acceptance as "the NEW captured set's misroutes become abstentions". Anything
citing "E50a's three misroutes" as a replay fixture is unfounded.

## BLOCKER 2 — `abstainMargin`/`trustMargin` have no delivery path, and the plan calls it "configuration"

Plan: "configuration `abstainMargin` plus its REQUIRED reviewed provenance `abstainMarginReviewedAt`. No default is
invented." (L140–143); "`trustMargin` is REVIEWED configuration with `trustMarginReviewedAt`" (L219); "Abstention
uses the REVIEWED config (O7)" (L200). The plan never says manifest, host config, or default — the question asked.

Evidence:
- The only extension configuration seam in the SDK is a manifest field:
  `packages/tool-mode-extension-sdk/src/manifest.ts:56 readonly configurationSchema?: string`, validated as
  `"configurationSchema": { "type": "string", "pattern": "^\./" }` (`author-kit/schemas/extension-manifest.schema.json:69`,
  `packages/tool-mode-extension-sdk/schema/extension-manifest-1.1.0.schema.json:69`), and the worker receives
  `readonly configuration?: Readonly<JsonObject>` (`src/worker.ts:174`, also `:284`).
- `packages/extension-laya/tool-mode.extension.json` (160 lines; keys read: `protocolVersion, id, version,
  license, activation, runtimeApi, compatibility, execution, permissions, models, tools`) declares **no
  `configurationSchema`**. Today the extension has no configuration surface at all.

So R19/R22 need, and the plan does not name: (a) a new `schemas/config.json` + `configurationSchema` entry in
extension-laya's manifest, (b) the host-side wiring that resolves the operator's reviewed values into that
`configuration` object at activation, (c) where `abstainMarginReviewedAt` is *stored and read* — the plan puts the
gate in a "pure `marginGate(probabilities, threshold)`" (L140), and a pure function cannot refuse an unreviewed
threshold (L163 "an unreviewed threshold is refused and R19 is BLOCKED") without the provenance being passed in.
(d) R21 says "the batch does not accept a caller-supplied threshold" (L200) — true only if the batch reads the same
host-supplied configuration, which is the thing that does not exist.

Severity is BLOCKER rather than MAJOR because R19, R22 and R21 all declare their acceptance in terms of a reviewed
threshold that has no channel to the code, and the plan's own test list assumes the channel exists.

## MAJOR 1 — the 2.0.0 contract bump cannot coexist with the installed implementation; the plan says "move together"

Plan D2 (L73–77): "Contract `decision.choose` 1.0.0 → 2.0.0 and the extension-local contracts on the changed tools
1.0.0 → 2.0.0; manifest `contractVersion`, implementation ids, SDK validation and the JEV adapter move together."

Two repo facts make "move together" insufficient:

1. **The registry cannot hold two versions of one contract.** `packages/tool-mode-contracts/src/registry.ts:207,212`
   store validators as `inputValidators.set(contract.contract, …)` / `outputValidators.set(contract.contract, …)`
   — keyed by contract **name**, no version in the key; `assertValidOutput` (L241–247) looks up by name. A process
   that has both 1.0.0 and 2.0.0 registered validates every implementation's result against whichever registered
   last. The "versioned, not silently changed" promise is not enforceable by the current registry.
2. **Implementation dispatch matches the version by exact string.** `packages/dsh-tool-mode/src/extension-dispatch.ts:111–112`:
   `candidate.contractId === tool.contractId && candidate.contractVersion === tool.contractVersion`; on mismatch the
   tool is refused as `no-implementation` with "declares contract X, which no implementation serves" (L122–129). There
   is **no semver range, no compatibility window, no fallback** anywhere in the host (the only `contractVersion`
   comparison found in `packages/dsh-tool-mode/src` is this line).
3. The installed artifact declares the old version: `packages/extension-laya/tool-mode.extension.json:50`
   (`contractVersion: "1.0.0"` for `decision_choose_local`) and `:59` (`"1.0.0"` for standard `decision_choose`).

The plan also says (L74–75) "This is a CONTRACT version bump, distinct from package versions (the contracts package
itself is at 0.1.1; extension-laya at 1.0.4; tool-mode at 0.5.119)". That is the trap: a host release can ship
`decision.choose` 2.0.0 while the operator still has extension-laya 1.0.4 installed, and the two version worlds are
matched by exact equality. The plan names no ordering rule, no "extension must publish first", no dual-version
window. `§8 Release, versioning and rollback` was **not read** — if it already sequences extension-publish → host-release
and forbids a host that registers 2.0.0 while 1.0.0 is installed, this collapses to MINOR; if it does not, this is a
BLOCKER, because it ships a host that refuses or mis-validates a currently-callable tool (`decision_choose` is
registered now).

## MAJOR 2 — R21's "one receipt" acceptance is unobservable for the failure it most needs to detect

Plan (L201–202): "Limits: <=100 items, one tool call/receipt, N internal model calls, results in input order;
atomic (any item fails → the call fails, no partial rows)." Live acceptance (L212–214): the probe "records the
top-level receipt count (must be 1), all 60 rows".

Evidence: receipts are written only after output validation succeeds —
`bindings.ts:299–302`: "EXT-35: the receipt is emitted once the call SUCCEEDED. A receipt for a call that failed
validation would claim provenance for a result nobody received". A batch that fails atomically therefore emits
**zero** receipts (as it should), so "receipt count must be 1" cannot distinguish "the batch never ran", "the batch
failed", and "the harness dropped the receipt" — the exact three states the probe exists to separate. The acceptance
must add a *failure* arm asserted by the tool's own error, not by receipt count.

Also unaddressed on R21: the 120 s Code Mode deadline the plan sets as the PASS bar (L213–214) has no per-item cost
budget. A 60-item Laya batch is 60 sequential decodes at a 192-token head budget each; the plan gives no measured
per-item wall time, and the only 120 000 ms ceiling I found is for *custom* tools
(`custom-tools/schema.ts:282` "must be an integer between 1000 and 120000"), not for extension tools. "PASS only
under the 120 s Code Mode deadline" is therefore an unfalsified guess about throughput, not a plan.

## MAJOR 3 — R21 "additive 1.0.0" omits every manifest edit that makes a new tool callable

Plan (L197): "New tool `decision_batch` (extension-local contract 1.0.0, additive)". The seams it lists are the
contract, the pure gate, and tests. What actually makes a declared tool callable in this repo is the manifest pair:
`tools[]` entry (with `contractId`/`contractVersion`/`inputSchema`/`outputSchema` file paths — see
`extension-laya/tool-mode.extension.json:45–63`) **plus** a matching `implementations[]` entry, because
`resolveImplementation` requires `candidate.contractId === tool.contractId && candidate.contractVersion ===
tool.contractVersion` (`extension-dispatch.ts:111–112`) or refuses with `no-implementation`. The plan names no
manifest edit, no `schema/decision-batch.{input,output}.json`, and no implementation row, yet its own acceptance is
a live 60-item call through the host. This is the seam where a v2 change silently degrades to "declared but not
callable" — and the failure surfaces as an unrelated-looking `no-implementation` refusal.

## MAJOR 4 — R24 `verify` on `tool_mode_tools` makes the model the verifier the plan says it is not

Plan: "a new `verify` action on `tool_mode_tools`/`tool_mode_workflows` with `outcome:'correct'|'overridden'`"
(L273); "**The plan does NOT infer this from prose or a self-report.**" (L277–278); "recording is scope-checked,
bounded, durable" (L288).

But `tool_mode_tools` is a **model-visible tool** (it is in the live tool list this session's prompt enumerates).
Adding `verify` to it hands the solving model the pen: the model records its own verification, which is precisely
the self-report L277–278 disclaims, and `D5` "never inferred from prose or a self-report" (L87–88) becomes false the
moment the action ships. Nothing in the plan names the gate: the repo's authority seam is
`authorizeTool(host.grant, contract.toolName)` + `createInvocationAuthority(host.grant, host.callerKind)`
(`bindings.ts:279–280`), i.e. caller-kind/grant discrimination exists but the plan does not say "operator/CLI only",
does not name `callerKind`, and does not say which scope the record lands in (artifact-usage document v2 is per-scope;
"scope-checked" is asserted, not designed). This is the "who may call it at what scope" question, unanswered.

## MAJOR 5 — R26/R27 are promoted to P0 on top of P2 dependencies and an undefined "band"

Plan: R26 and R27 are P0 (L323, L347) and "R27 depends on R19 (margins), R24's verified-outcome channel and R26's
structural fallback … marked BLOCKED until they exist (O9)" (L368–370). R24 is **P2** (L269). A P0 requirement whose
only verified-outcome channel is a P2 requirement that itself needs the unanswered action/scope design (MAJOR 4) is
not schedulable as P0; either R24 is promoted or R27 is demoted.

Further, "per band" is never defined. R27 records `{band, prediction, decisionRulePassed, at}` (L350) and graduates
"per band" at ">=100 shadow samples AND accuracy >= a reviewed threshold" (L352), and its acceptance names two bands
("greeting-nuance", "trivial-factual", L364–366). The only taxonomy the repo has is R23's families (L252
`{family, tier, margin?, rationale}`) — "band" is a second, undeclared partition, and 100 samples per band cannot be
reached from a 6-prompt set or a 40-row set (R22's new set, L225). Storage is equally unnamed: no ledger file, no
schema, no bound, no pruning, only "bounded shadow ledger" (L349) and "workspace/session scope" (L359–360); the only
durable store the plan touches is `artifact-usage.ts` (document version 2, L271). "Learner is read-only during a
turn, updated async, versioned" (L353) is unimplementable as stated in a synchronous `systemPrompt` assembly path
(L341) without naming the write-behind mechanism. R27 is a design sketch, not a feasible P0 card.

## MINOR 1 — R26's "never an empty 'Use X' line" may be fixing a non-defect, and its test can pass vacuously

Plan (L326–328): "when the caller-visible artifact set is empty, emit … never an empty 'Use X' line"; test
"empty authoring store → the digest has the catalog line + routing hint, not empty; no 'Use ' directive" (L336–337).
The repo's digest contract is "Exactly one line is imperative: `Use <callableName> — <purpose>`"
(`library-digest.ts:210`), while the on-device section "deliberately carries no `Use ...` line: the artifact
directive must" (`on-device-surface.ts:9`). Whether an *empty* store emits a bare `Use ` today, or emits nothing, was
not read — if it emits nothing, the R26 test asserts the absence of a string that is never produced. It also does not
state the interaction with R14 ranking: R26 says "ranking falls back to capability preference at zero uses" (L92–93),
but R14's directive is described as "the R14 directive is restored when the router abstains" only for R23
(L260–261). Pin the empty-store digest *bytes* in the test, not the absence of a token.

## MINOR 2 — R19's own arithmetic is right, and the plan already fixed its earlier error

Checked: `|2p−1|` for 0.5277 = 0.0554 and for 0.52 = 0.04 (L152–153), so the 0.10 gate abstains both — the
statement is arithmetically correct, and the plan explicitly retracts the earlier "0.05 would pass the wrong one"
claim (L154–155). No finding. (Attempted attack that failed.)

## MINOR 3 — R22's set size cannot support its own acceptance

"≥40 rows … a human label `must-recheck` vs `trust`" (L225–226) and the acceptance "the must-recheck rows from the
new set are exactly the tentative rows" (L232) + "trusting confident rows costs no accuracy" (L233). At 40 rows, the
"exactly" claim has essentially no power: a single label disagreement falsifies it, and the plan gives no tolerance,
no binning, and no rule for what happens when it fails by one row. State the tolerance (e.g. ≥90% agreement, zero
trusted-wrong) or the requirement cannot be green except by luck.

---

## Attempted attacks that failed (so they are not re-tried)

1. **"Local contract v2 collides with the registry."** False. `assertValidContract` requires
   `^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$` (`registry.ts:170`), and extension-laya's local ids are
   `@try-works/extension-laya/decision_test` (`tool-mode.extension.json:67`) — they are manifest-declared and
   validated through `compileSchema`/`assertAgainstSchema`, not the registry maps. The collision is confined to the
   standard `decision.choose` (MAJOR 1).
2. **"The configuration seam does not exist."** False — `configurationSchema` is real and the worker already receives
   `configuration` (BLOCKER 2 is about the plan not naming it, not about impossibility).
3. **"marginGate cannot implement R19 at all."** False at the pure-function level: `Decision` is a plain array and
   top-two margin is computable in `pure.ts`; the infeasibility is the threshold's provenance and delivery, not the
   arithmetic.
4. **"R21 one-call/N-rows is impossible in Code Mode."** Not established. One tool call returning N rows is the
   ordinary shape of a tool result; the unproven part is throughput (MAJOR 2), not the call model.

## Unexamined / NOT_RUN

- `§8 Release, versioning and rollback` — decides whether MAJOR 1 is MAJOR or BLOCKER.
- Requirements-report revision diff (R18/R21/R22 at 10:16) — the plan's claims about what changed are unverified.
- Spec DEC-04/05/06/08 verbatim — the plan's DEC-04 quotation and DEC-06 `probabilityKind` reuse are accepted
  only as plan statements here.
- `library-digest.ts` empty-store behaviour; `on-device-surface.ts` assembly; `tool_mode_tools``/`tool-mode_workflows`
  action schemas; `artifact-usage.ts`; `extension-laya/src/*` (the three payload builders and `typed-decision.ts`).
- No suites, probes or hosts were run (per review rules). Every claim above is from files read in this session.
