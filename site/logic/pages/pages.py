"""The pieces the first pages are made of. The words stand in the .html files beside this one:
  {{name}} is a piece made by site/build.py, {name} is a fact of the sample (pitches.json).
A fact is put in a <span data-f="name">, so home.js can change it when the visitor chooses another."""
import html, json, os, re
HERE = os.path.dirname(os.path.abspath(__file__))
def read(name):
    with open(os.path.join(HERE, name), encoding='utf-8') as f: return f.read()
PITCHES = json.loads(read('pitches.json'))

def low(words): return words[0].lower() + words[1:]
def facts(work, company):
    """The same names home.js makes. The two are compared by pages.test.mjs."""
    p, c, x = PITCHES['people'][work], PITCHES['companies'][company], PITCHES['pitches'][f'{work}.{company}']
    return {'who': p['who'], 'whoFirst': p['who'].split()[0], 'job': p['job'], 'was0': p['was'][0], 'was1': p['was'][1],
            'l0': p['lines'][0], 'l1': p['lines'][1], 'l2': p['lines'][2], 'fact': p['lines'][x['line']], 'skills': p['skills'], 'cut': p['cut'],
            'company': c['name'], 'letter': c['name'][0], 'what': c['what'], 'to': c['to'], 'toFirst': c['to'].split()[0],
            'role': x['role'], 'post': x['post'], 'title': x['title'], 'titleLow': low(x['title']), 'noticed': x['noticed'], 'first': x['first'], 'before': x['before'],
            'o1': x['opts'][0][0], 'o1w': x['opts'][0][1], 'o2': x['opts'][1][0], 'o2w': x['opts'][1][1], 'pick': x['pick'][0], 'why': x['pick'][1],
            'p1': x['plan'][0], 'p2': x['plan'][1], 'p3': x['plan'][2], 'measure': x['measure'], 'guard': x['guard'], 'q': x['q']}

def fill(name, pieces, sample=None):
    words = read(name)
    words = re.sub(r'\{\{(\w+)\}\}', lambda m: pieces[m[1]], words)
    if sample: words = re.sub(r'\{(\w+)\}', lambda m: f'<span data-f="{m[1]}">{html.escape(sample[m[1]], quote=False)}</span>' if m[1] in sample else m[0], words)
    return words
