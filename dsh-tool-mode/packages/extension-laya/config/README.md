# decision-thresholds.json — PROPOSED, not reviewed

This file is a **proposal only**: `status` is `"proposed"` and every `*ReviewedAt` field is
`null`. No threshold value has been chosen here, and none may be inferred from it.

## Loader contract (required)

The loader MUST refuse the file — return R19/R22 BLOCKED with the reason, never a default —
when any of the following holds:

- `status !== "reviewed"`;
- `abstainMarginReviewedAt === null` or `abstainMargin === null`;
- `trustMarginReviewedAt === null` or `trustMargin === null`;
- `coverageBudget === null`.

A refusal must name the missing field(s) and must not substitute JEV's 0.10 or any other
constant (plan O7; the reviewed value is fitted only after the M0 E50a vector capture and the
R22 blind-label set exist).

