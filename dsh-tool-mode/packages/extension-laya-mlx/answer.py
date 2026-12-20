import sys, os, json
dirp = os.environ.get('LAYA_MLX_DIR', '/Users/erik/DEV/laya-mlx')
sys.path.insert(0, dirp)
from laya import load, predict
_m, _t = load(os.path.join(dirp, 'typed-decisions'))
req = json.load(sys.stdin)
text = req['text']
predicate = req['predicate']
a = predict(_m, _t, text, {'q': {'type': 'choice', 'instructions': predicate, 'criteria': {'yes': 'the statement is true', 'no': 'the statement is false'}}})['answers']['q']
print(json.dumps({'probabilities': {k: float(v) for k, v in a['probabilities'].items()}, 'answer': a['choice']}))