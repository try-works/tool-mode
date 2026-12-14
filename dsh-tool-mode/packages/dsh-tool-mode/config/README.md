# task-shape-patterns.json — PROPOSED, not reviewed

This file is a **proposal only**: `version` is `0`, `reviewedAt` is `null`, `status` is
`"proposed"`. The rules translate the plan section 2a cue table's examples into regex strings;
the plan calls the final regexes a committed, reviewed file, so these are drafts to be reviewed
before M4, not an accepted mapping.

## Loader contract (required)

The loader MUST refuse to route on this file — abstain to tier 3 and record the reason — when:

- `status !== "reviewed"`;
- `reviewedAt === null`;
- `version === 0`.

## Matching rules as drafted

- Rules are ordered most specific first; the FIRST rule with at least one cue match and no
  negative match wins; zero matches or two equally specific matches produce NO family.
- Cues and negatives are regular expressions, compiled case-insensitively (`new RegExp(cue, 'i')`).
  This flag is part of the proposed loader contract and is not yet reviewed.
- Every change must bump `version` and `reviewedAt`.

## Rule ids

| id | family |
|---|---|
| planning-tool-calls | planning |
| extraction-json | extraction |
| transcription-audio | transcription |
| vision-image | vision |
| embedding-similarity | embedding |
| rerank-relevance | rerank |
| language-counts | language |
| judgment-binary | judgment |

