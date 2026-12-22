# Decision-model plan-audit closure notes (R23 tier-1 mapping, synthesized-rule invariants, R27 trust chain)

Recorded 2026-12-22 as the written closure of the three plan-audit gaps named in research/reports/2026-11-22-plan-audit.md. Everything here restates committed code/config.

## 1. R23 tier-1 keyword -> family mapping

Source: packages/dsh-tool-mode/config/task-shape-patterns.json (version 1, status reviewed, reviewedAt 2026-12-20T22:58:02.683Z). Each rule is matched as a regular expression against the prompt; a rule's family is the tier-1 answer. Rules in file order:

| # | rule id | family | cue regexes | negative regexes |
|---|---|---|---|---|
| 1 | planning-tool-calls | **planning** | `\bplan\b[^.\n]{0,20}\btool calls\b`<br>`\bpropose\b[^.\n]{0,20}\btool calls\b` | `\bdescribe the image\b`<br>`\btranscrib` |
| 2 | extraction-json | **extraction** | `\bextract\b[^.\n]{0,60}\b(into|as)\b[^.\n]{0,20}\bjson\b`<br>`\bfields?\b[^.\n]{0,40}\bschema\b`<br>`\bparse\b[^.\n]{0,40}\binto\b[^.\n]{0,20}\b(record|object)\b` | `\bsummariz`<br>`\brank\b` |
| 3 | transcription-audio | **transcription** | `\btranscrib(e|ing|ption)?\b`<br>`\bspeech[- ]to[- ]text\b`<br>`\baudio\b[^.\n]{0,30}\b(to|into)\b[^.\n]{0,10}\btext\b` | `\bdescribe the image\b`<br>`\bextract\b` |
| 4 | vision-image | **vision** | `\bdescribe (the )?image\b`<br>`\bwhat is in (this|the) image\b`<br>`\bscreenshot\b`<br>`\bOCR\b` | `\btranscrib`<br>`\brank\b` |
| 5 | embedding-similarity | **embedding** | `\bembed(ding)?\b`<br>`\bcosine similarity\b`<br>`\bcluster(ing)?\b`<br>`\bnear-?duplicate\b`<br>`\bsemantic search\b` | `\bOCR\b`<br>`\btranscrib` |
| 6 | rerank-relevance | **rerank** | `\brank\b[^.\n]{0,40}\bby\b[^.\n]{0,20}\brelevance\b`<br>`\btop-?k\b`<br>`\bmost relevant\b`<br>`\breorder\b[^.\n]{0,30}\brelevance\b` | `\bextract\b`<br>`\btranscrib` |
| 7 | language-counts | **language** | `\bcount(s|ing)?\b[^.\n]{0,40}\bper\b[^.\n]{0,20}\blanguage`<br>`\blanguage\b[^.\n]{0,20}\bof each\b`<br>`\bhow many\b[^.\n]{0,20}\blanguages?\b`<br>`\bdetect\b[^.\n]{0,20}\blanguage\b` | `\btranslate\b`<br>`\bgreeting\b` |
| 8 | judgment-binary | **judgment** | `\bis (this|it)\b[^.\n]{0,40}\b(yes|no)\b`<br>`\bclassify each\b`<br>`\bdecide whether\b`<br>`\banswer yes or no\b` | `\bgreeting\b`<br>`\bthanks?\b`<br>`\btranslate\b` |

- Families (8): planning, extraction, transcription, vision, embedding, rerank, language, judgment.
- A negative regex on the matched rule excludes the match; this is the complete tier-1 keyword->family table (config v1).
- A prompt matching no rule falls through with no tier-1 family (no default guess).

## 2. Synthesized-rule schema-shape -> invariant truth conditions

Source: packages/dsh-tool-mode/src/artifact-invariant.ts (INVARIANT_REGISTRY_VERSION 1, closed registry, no schema inference). Resolution order:

1. **counts_total** - output requires counts (object) and total (integer). Truth condition: every count is an integer and the counts sum exactly to total.
2. **rows_per_input** - output has a rows array (required or perItem:true) and the input schema has one array field. Truth condition: one output row per input item (same length), each row a non-null object.
3. **schema_valid** - fallback when no specific shape applies: the output must satisfy the declared schema (only when the schema declares no counts property).
4. **labels_in_enum** - a declared label enum (top-level label or rows[].label). Truth condition: every label is one of the declared labels; with uniqueItems/uniqueLabels set, labels must also be distinct.
5. **probability_sum_one** - a declared probabilities field. Truth condition: every probability is in [0,1] and they sum to 1 within 1e-6.

- R26 rule: a counts-shaped declaration WITHOUT the paired total gets NO rule (returns undefined, never schema_valid).
- The resolved invariant id + describe() text is the machine-checkable truth condition recorded with the artifact.

## 3. R27 graduation trust chain

Source: packages/dsh-tool-mode/src/shadow-graduation.ts.

- Graduation is computed from rule-verified samples only: accuracy = ruleVerifiedCorrect / ruleVerifiedSamples (null when there are no rule-verified samples).
- Caller-reported outcomes (R24) are carried as callerReportedSamples / callerReportedCorrect and always labelled callerReportedLabelled: true; they are never the denominator of the graduation accuracy.
- A band graduates only when the rule-verified accuracy is at least the REVIEWED threshold loaded from shadow-graduation.json (graduationThreshold, graduationThresholdReviewedAt). A missing/unreviewed config is BLOCKED; insufficient samples are NOT_RUN (SHADOW_SAMPLE_FLOOR).
- Preference order: a machine-checkable synthesized rule (invariant) is the evidence of record; a caller's own report of success can only annotate it.

## Status of the three gaps

- Gap 1 (schema-shape -> invariant truth conditions): enumerated above; 5 shapes and the R26 omission rule.
- Gap 2 (R27 trust chain): stated above; rule-verified samples are the denominator, caller-reported R24 only labelled.
- Gap 3 (R23 tier-1 keyword -> family mapping): all 8 rules/families/cues enumerated above from the reviewed config.
