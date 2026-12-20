# extension-laya-mlx — Laya typed-decisions on Apple silicon (MLX)

A separate MLX extension for macOS. Exposes the standard `decision.test` contract
(yes/no judgment over supplied text) through the third-party MLX 8-bit conversion of the
Laya typed-decisions checkpoint (`cavi-ai/laya-MLX-8bit`).

- Model: cavi-ai/laya-MLX-8bit `typed-decisions/` (8-bit MLX conversion; NOT the pinned ONNX
  export the `extension-laya` package uses).
- Backend: Python helper `answer.py` via the model's own `predict` API: state = text,
  question = predicate, choice criteria {yes: 'the statement is true', no: 'the statement is false'}.
- Environment: `LAYA_MLX_PYTHON` (default /Users/erik/DEV/python312/bin/python3) and
  `LAYA_MLX_DIR` (default /Users/erik/DEV/laya-mlx). Requires mlx 0.33.0 + mlx-embeddings 0.1.0.
- Verdict = yes>=no; confidence from the top-two margin: confident >=0.72 (the reviewed
  trustMargin), likely >=0.3, else tentative.
- Verified on darwin-arm64 (Node 24.24.0): decision_test('I love this product', 'Is this
  statement positive?') -> verdict false, confidence likely, evidence yes 0.152 / no 0.848.

- decision_choose smoke (darwin-arm64): decision 'Which is a fruit: banana, hammer or stone?', options [banana,hammer,stone] -> chosen 0 (banana), confidence tentative, margin 0.0919.

- decision_score smoke: criterion 'How positive is this statement?' options [I love this product, The update is fine] -> scores 5.32 / 4.91 (expected value over 0..10 levels).
