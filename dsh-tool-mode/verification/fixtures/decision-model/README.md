# Decision-model fixtures — draft-unreviewed

**Status: draft-unreviewed.** These files are M0 draft fixtures authored for operator review.
They are **not** reviewed, **not** approved for acceptance, and contain **no model outputs**,
**no probability/margin observations**, and **no calibration labels**. Do not use them for a
threshold fit, an acceptance run, or any claim until the operator reviews them line by line
and records the review separately.

## Files

| File | Rows | Role |
|---|---:|---|
| `task-shape.dev.json` | 6 | Development task-shape prompts for R19/R23 tuning and coverage review. |
| `task-shape.heldout.json` | 6 | Held-out task-shape prompts; acceptance only, never tuning. |
| `r22/dev.json` | 20 | Development decision rows for `trustMargin` fitting. |
| `r22/heldout.json` | 20 | Held-out decision rows; acceptance only. |

Every JSON row carries `reviewStatus: "draft-unreviewed"`; each file carries the same status.
No file carries a review date, reviewer identity, or any verification/approval claim.

## Construction

### Task-shape sets (R19/R23)

The families are the plan's R23 tier-1 families
(`docs/decision-model-implementation-plan.md`, R23 pattern table): language, extraction,
rerank, embedding, transcription, vision, judgment and planning. The prompts are newly
authored for this M0 set; the E50a prompt text does not exist in the linked evidence and was
not reused.

- `task-shape.dev.json` covers language, extraction, rerank, vision, judgment and planning.
- `task-shape.heldout.json` covers language, extraction, rerank, embedding, transcription
  and one deliberate out-of-scope greeting case (expected family `null`,
  `truth.shouldAbstain: true`) because R20 says greeting yes/no per string is out of scope.
- The two halves share family names but contain different prompts; no prompt or expected
  family is copied between them. A row's `truth` repeats the expected family in a
  machine-readable object and records `shouldAbstain`; the `reason` on the held-out
  greeting row cites R20 only.
- These are **draft truth labels**, not model results. The operator may change a prompt or
  truth during review; that change is the review, not a measurement.

### R22 decision sets

R22 requires a NEW labelled decision set; E49 is a language set with an artifact reliability
flag and is **not** used here. Each half has 20 rows (40 total), covering three decision
kinds:

- `binary`: prompt plus `options: ["yes","no"]` and a draft expected answer;
- `choose`: prompt plus 2-3 options and a draft expected answer;
- `score`: prompt plus ordered levels (`{id, description}`) and a draft expected level id.

Rows marked `must-recheck` are the ambiguous, homograph, insufficient-context or
preference/trade-off cases; rows marked `trust` are clear cases. These are **draft labels**
authored for review, not labels observed from a model. The fixed margin definition (plan
R22) is `p_top1 - p_top2` for k-way and `|p_yes - p_no|` for binary; it is recorded here as
a definition only — no margin values or model probabilities are present in these files.

## Split and no-tuning rule

- The split is fixed by file: `*.dev.json` is the development half; `*.heldout.json` is
  the acceptance half.
- Thresholds are fitted/chosen on the dev half only. The held-out half is never used to
  choose, adjust, relabel or re-rank a threshold or a label. No row may move between halves
  after a model output is observed.
- The held-out task-shape half includes the R20 out-of-scope greeting row so the pre-registered
  abstain subset is explicit rather than inferred from a model result.

## Blind-label protocol

1. The labeler drafts labels from the prompt and, where applicable, options/levels only.
2. The labeler does not see any model output, decision payload, probability, margin,
   calibration result, threshold, or R19/R22 replay result while drafting.
3. Draft labels are frozen in these files before any probe; they are not revised after a
   model output is observed. If a label is wrong, the operator records that during review
   with a rationale, rather than silently editing it after seeing model behaviour.
4. The operator reviews both halves line by line, verifies the family/answer/label against
   the prompt and options/levels, confirms the dev/held-out split and the absence of leaked
   model data, and records the review outcome separately.
5. Until that review, `status` and every row's `reviewStatus` remain `"draft-unreviewed"`;
   R19/R22/R23 remain blocked on M0 per the plan.

## Review checklist (line by line)

- [ ] Every task-shape prompt has exactly one intended family and a matching `truth`.
- [ ] The held-out greeting row is intentionally out of scope and `shouldAbstain: true`.
- [ ] No task-shape prompt leaks the expected family name back into the prompt.
- [ ] Every R22 row has a prompt, exactly one of `options` or `levels`, and a
      `draftExpectedAnswer` that is one of the options/levels.
- [ ] Every `must-recheck` row has an ambiguity/homograph/insufficiency/preference reason.
- [ ] No row contains a model output, probability, margin, threshold, calibration result,
      reviewer identity, or review date.
- [ ] The dev and held-out halves are disjoint in prompts and the held-out half was not
      used to fit anything.
- [ ] Only after the operator signs off: record the review in the agreed separate review
      record and change the status there; this draft remains the pre-review snapshot.

## Review status

**draft-unreviewed — operator review pending.** These files are not evidence of accuracy,
margin separation, calibration, or routing. They cannot satisfy R19/R22/R23 until the
operator reviews them and a separate review record states the outcome.
