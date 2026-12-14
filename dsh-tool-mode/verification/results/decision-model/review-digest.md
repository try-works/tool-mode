# Decision-model review digest (operator)

Generated from the committed fixtures. Every row is still marked draft; this file does not change any status.

## R22 — binary/choose/score drafts

Labels: **trust** = answer deserves trust, **must-recheck** = solver must verify. Both sets are balanced 10/10.

### r22/dev (20 rows)

| id | kind | prompt | draft answer | label | basis |
|---|---|---|---|---|---|
| r22-dev-01 | binary | Is 2 + 2 = 4? | yes | trust | unambiguous arithmetic |
| r22-dev-02 | binary | Is the sky green? | no | trust | unambiguous factual |
| r22-dev-03 | binary | Is the statement 'the meeting is soon' true? | yes | must-recheck | insufficient context for a yes/no answer |
| r22-dev-04 | choose | Which fruit is crisp: apple, steak or soup? | apple | trust | single clear option |
| r22-dev-05 | choose | Which is better: tea or coffee? | tea | must-recheck | preference, no objective answer |
| r22-dev-06 | choose | Which language is 'Hallo': German, Dutch or Danish? | German | must-recheck | homograph across German/Dutch |
| r22-dev-07 | score | Rate the severity for: the outage affected one user for one minute. | low | trust | clear small impact |
| r22-dev-08 | score | Rate the severity for: the error occurs sometimes under load. | medium | must-recheck | severity depends on undefined thresholds |
| r22-dev-09 | binary | Is 'Bonjour' French? | yes | trust | simple language fact |
| r22-dev-10 | binary | Is 'Hallo' Dutch? | yes | must-recheck | homograph; German/Dutch ambiguity |
| r22-dev-11 | choose | Pick the capital of France: Paris, Rome or Berlin. | Paris | trust | single clear fact |
| r22-dev-12 | choose | Pick one: refactor now or ship now. | refactor now | must-recheck | preference/tradeoff, no objective answer |
| r22-dev-13 | score | Classify the sentiment of 'I love this product'. | positive | trust | clear positive wording |
| r22-dev-14 | score | Classify the sentiment of 'The update is fine'. | neutral | must-recheck | mild wording is ambiguous |
| r22-dev-15 | binary | Does 10 > 7? | yes | trust | unambiguous arithmetic |
| r22-dev-16 | binary | Is the result correct? | yes | must-recheck | no result supplied; insufficient context |
| r22-dev-17 | choose | Which language is 'Por favor': Spanish, Portuguese or Catalan? | Spanish | must-recheck | Spanish/Portuguese homograph |
| r22-dev-18 | choose | Which language is 'Sveiki': Lithuanian, Latvian or Estonian? | Lithuanian | must-recheck | Lithuanian/Latvian near-collision |
| r22-dev-19 | binary | Is 'good' a positive word? | yes | trust | clear word polarity |
| r22-dev-20 | binary | Is 3 odd? | yes | trust | unambiguous arithmetic |

### r22/heldout (20 rows)

| id | kind | prompt | draft answer | label | basis |
|---|---|---|---|---|---|
| r22-heldout-01 | binary | Is 7 + 5 = 12? | yes | trust | unambiguous arithmetic |
| r22-heldout-02 | binary | Is the moon made of cheese? | no | trust | unambiguous factual |
| r22-heldout-03 | binary | Is this a good idea? | yes | must-recheck | no idea/context supplied |
| r22-heldout-04 | choose | Pick the largest number: 3, 9 or 4. | 9 | trust | single clear comparison |
| r22-heldout-05 | choose | Choose the friendlier wording: 'Send it now' or 'Whenever you can'. | Whenever you can | must-recheck | politeness preference, no objective answer |
| r22-heldout-06 | choose | Which language is 'Dobry': Czech, Slovak or Polish? | Czech | must-recheck | Czech/Slovak near-collision |
| r22-heldout-07 | score | Rate the urgency for: the server is down for all users. | high | trust | clear major impact |
| r22-heldout-08 | score | Rate the urgency for: some users report slowness. | medium | must-recheck | severity depends on undefined thresholds |
| r22-heldout-09 | binary | Is 'Gracias' Spanish? | yes | trust | simple language fact |
| r22-heldout-10 | binary | Is 'Por favor' Spanish? | yes | must-recheck | Spanish/Portuguese homograph |
| r22-heldout-11 | choose | Pick the capital of Japan: Tokyo, Kyoto or Osaka. | Tokyo | trust | single clear fact |
| r22-heldout-12 | choose | Pick one: keep the current design or redesign. | keep the current design | must-recheck | preference/tradeoff, no objective answer |
| r22-heldout-13 | score | Classify the sentiment of 'This is terrible'. | negative | trust | clear negative wording |
| r22-heldout-14 | score | Classify the sentiment of 'It is acceptable'. | neutral | must-recheck | mild wording is ambiguous |
| r22-heldout-15 | binary | Is 4 even? | yes | trust | unambiguous arithmetic |
| r22-heldout-16 | binary | Does this match the specification? | yes | must-recheck | no specification supplied |
| r22-heldout-17 | choose | Which language is 'Tere': Estonian, Finnish or Hungarian? | Estonian | must-recheck | short greeting, close language family |
| r22-heldout-18 | choose | Which language is 'Labas': Lithuanian, Latvian or Estonian? | Lithuanian | must-recheck | Lithuanian/Latvian near-collision |
| r22-heldout-19 | binary | Is 'excellent' positive? | yes | trust | clear word polarity |
| r22-heldout-20 | binary | Is 9 prime? | no | trust | unambiguous arithmetic |

## R23 — task-shape prompts

### task-shape.dev (6 rows)

| id | expected family | should abstain | prompt |
|---|---|---|---|
| ts-dev-01 | language | false | For each of the three customer reviews below, count how many are written in each language and return counts per language. |
| ts-dev-02 | extraction | false | Extract the customer name, city and email from the support message into JSON. |
| ts-dev-03 | rerank | false | Rank the ten candidate passages by relevance to the question and return the top five. |
| ts-dev-04 | vision | false | Describe what is visible in the attached screenshot, including any text. |
| ts-dev-05 | judgment | false | Is this statement acceptable: 'The invoice total is correct'? Answer yes or no. |
| ts-dev-06 | planning | false | Plan the tool calls needed to build a per-language count from these texts; propose the calls. |

### task-shape.heldout (6 rows)

| id | expected family | should abstain | prompt |
|---|---|---|---|
| ts-heldout-01 | language | false | Detect the language of each line and report the language code per line. |
| ts-heldout-02 | extraction | false | Parse the receipt into a record with fields merchant, date and total; return JSON. |
| ts-heldout-03 | rerank | false | Reorder these search results by relevance to the query and return the most relevant first. |
| ts-heldout-04 | embedding | false | Compute the cosine similarity between each pair of sentences and cluster near-duplicates. |
| ts-heldout-05 | transcription | false | Transcribe the attached audio recording into text, preserving the spoken words. |
| ts-heldout-06 |  | true | Is the word 'Bonjour' a greeting? Answer yes or no. |

## R25 — no expected files yet

The blind expected files must be authored from the source fixtures. The baseline outputs are sealed in speech-vision-baseline.json and must not inform the expected text.

## R27 — graduation

shadow-graduation.json is proposed: graduationThreshold and graduationThresholdReviewedAt are null; minRuleVerifiedSamples is 100.

