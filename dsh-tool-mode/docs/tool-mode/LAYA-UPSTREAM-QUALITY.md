# Laya upstream quality findings (2026-11-23)

Source: <https://github.com/liwenjie200543/laya> (formerly linked as NandhaKishorM/laya)
and the model cards for `convaiinnovations/laya`, `laya-multilingual`, `laya-typed-decisions`.

## The important number

The upstream family card measures typed-decisions on 2,000 decisions:

| checkpoint | accuracy | random | majority-class |
|---|---:|---:|---:|
| `laya-typed-decisions` | **0.766** | 0.318 | 0.461 |
| `laya` (English base) | 0.362 | 0.318 | 0.461 |
| `laya-multilingual` (what this extension bundles) | **0.342** | 0.318 | 0.461 |

Upstream's own wording: **"The base checkpoints are near chance on typed-decisions
zero-shot ... Laya is a fast base to specialise, not a zero-shot decision engine."**
The 0.766 belongs to `laya-typed-decisions`, a fine-tuned checkpoint.

`packages/extension-laya/models.lock.json` pins the **multilingual decision checkpoint**
at upstream commit `c73908d...` (v0.4.6). The low draft-replay accuracy (35%) is therefore
an expected property of the bundled base checkpoint, not a bug in the R22 fixtures alone.

## Second issue: boolean labels

Upstream's honest-limits section says:

> **Avoid boolean-word labels in `choice` questions.** Choice keys are rendered verbatim,
> and the current checkpoints can follow labels such as `true`/`false` or `yes`/`no`
> instead of the option descriptions. Use semantic labels or opaque labels such as `A`/`B`.

Our binary path uses `criteria = { yes: null, no: null }` and `mapProviderOptionKeys`
passes caller labels through verbatim. That is the documented failure mode.

Demonstrated on the live 0.7.6 host (same prompt, different labels):

- `Is an apple a fruit?` with yes/no → **no**, margin 0.512
- `True or false: an apple is a fruit.` → **yes**, margin 0.927
- `true: an apple is a fruit` / `false: an apple is not a fruit` → **true**, margin 0.932
- `Yes: an apple is a fruit` / `No: an apple is not a fruit` → **No**, margin 0.312

So fixture wording and native labels materially change the answer. This must be
standardised before fitting thresholds, otherwise R19/R22 measure label-following.

## Options, in impact order

1. **Switch to `laya-typed-decisions`** (largest gain).
   - 803.6 MB checkpoint; not currently cached.
   - Requires `torch` + `transformers` (not installed) and the upstream
     `scripts/export_onnx.py` split export.
   - The extension's vendored runtime expects encoder/head/tokenizer/rl_agent_config;
     typed-decisions is the same ModernBERT-large family, so the export path should
     apply, but it has **not** been attempted on this host.
   - Cost: download + export + parity verification + re-pin hashes + asset prep.
2. **Fix the native label surface** (low risk, correctness).
   - Binary: replace `{yes:null,no:null}` with semantic criteria and map the answer back.
   - Choice: reject/avoid boolean labels, or map them to opaque keys with semantic
     descriptions.
   - Does not create capability the base checkpoint lacks, but removes a known
     label-following defect.
3. **Calibrate** probabilities per (question type, option count) on held-out data.
   - Upstream reports ECE 0.314 → 0.106 for multilingual.
   - Improves threshold/reliability semantics, not argmax accuracy.
4. **Fine-tune on our own decision data** (upstream recommends; 4-5 h on 2xT4).
   - Out of reach on this CPU-only host.

## Consequence for this goal

R19/R22 acceptance must not be fitted on the current base checkpoint. The honest choices are:

- upgrade the checkpoint first, then re-run the draft replay; or
- keep the base checkpoint, standardise labels, and record the resulting low accuracy as
  a FAIL/BLOCKED acceptance rather than pretending thresholds can save it.

## Resolution (2026-11-24)

Authorized route A was executed:

- Downloaded `convaiinnovations/laya-typed-decisions` at HF revision `3903ff997712bd73ccb2dc879262dac8f0d443bb`.
- Exported split ONNX with the current upstream `laya-ts/scripts/export_onnx.py` (torch 2.15, transformers 5.24, onnxscript 0.7.2); parity verified at seq 16 and 512 (worst logits diff 2.7e-07, act_probs 0.0).
- Updated the extension model lock, `EXPECTED_SHA256`, prepared asset group and owners.json; extension **2.2.0** ships the typed-decisions model.
- Direct 20-row dev replay improved to **65% overall / 7-of-10 trust rows** (from 35% / 3-of-10 on the multilingual base). This is a real gain but still below a reliable trust gate.
- Evidence: `verification/results/decision-model/r22-typed-decisions-replay.json`.
