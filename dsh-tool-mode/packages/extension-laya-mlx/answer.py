import sys, os, json
dirp = os.environ.get('LAYA_MLX_DIR', '/Users/erik/DEV/laya-mlx')
sys.path.insert(0, dirp)
from laya import load, predict
_m, _t = load(os.path.join(dirp, 'typed-decisions'))
req = json.load(sys.stdin)
task = req.get('task', 'test')
if task == 'test':
    q = {'type': 'choice', 'instructions': req['question'], 'criteria': {'yes': 'the statement is true', 'no': 'the statement is false'}}
elif task == 'choose':
    q = {'type': 'choice', 'instructions': req['question'], 'criteria': req['options']}
else:
    q = {'type': 'score', 'instructions': req['question'], 'criteria': req['levels']}
a = predict(_m, _t, req['state'], {'q': q})['answers']['q']
print(json.dumps({'probabilities': {k: float(v) for k, v in a['probabilities'].items()}, 'answer': a.get('choice')}))