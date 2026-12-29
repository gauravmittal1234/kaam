"""The price page. What is free, what a pass adds and what it costs are read from the app's own list,
app/src/modules/plans/plans.ts, so the page cannot say something else. The prices of others are in
logic/prices.json, and come from docs/research/17-pricing.md."""
import json, os, re
HERE = os.path.dirname(os.path.abspath(__file__))
def _read(*parts):
    with open(os.path.join(HERE, *parts), encoding='utf-8') as f: return f.read()
_TS = _read('..', 'app', 'src', 'modules', 'plans', 'plans.ts')
OTHERS = json.loads(_read('logic', 'prices.json'))

def _list(name):
    found = re.search(rf'export const {name}\b[^=]*= \[\n(.*?)\n\];', _TS, re.S)
    if not found: raise SystemExit(f'plans.ts has no list called {name}. See site/plans.py.')
    return re.findall(r'^  \{\n(.*?)^  \},', found[1], re.S | re.M)
def _get(block, key):
    found = re.search(rf"^    {key}:\s*(?:'((?:[^'\\]|\\.)*)'|([\d_]+|true|false))", block, re.M)
    if not found: raise SystemExit(f'plans.ts: "{key}" cannot be read. See site/plans.py.')
    return found[1].replace("\\'", '’') if found[1] is not None else found[2]
def _number(words): return int(words.replace('_', ''))

FEATURES = [{'key': _get(b, 'key'), 'audience': _get(b, 'audience'), 'label': _get(b, 'label'), 'one': _get(b, 'one'), 'many': _get(b, 'many'),
             'about': _get(b, 'about'), 'free': _number(_get(b, 'freePerMonth'))} for b in _list('FEATURES') if _get(b, 'isReady') == 'true']
PLANS = [{'key': _get(b, 'key'), 'audience': _get(b, 'audience'), 'name': _get(b, 'name'), 'days': _number(_get(b, 'days')), 'price': _number(_get(b, 'pricePaise')) // 100,
          'extras': {k: _number(n) for k, n in re.findall(r'(\w+): ([\d_]+)', re.search(r'extras: \{(.*?)\}', b, re.S)[1])}} for b in _list('PLANS')]
def _always(audience):
    part = re.search(rf'ALWAYS_FREE.*?\n  {audience}: \[\n(.*?)\n  \],', _TS, re.S)[1]
    return re.findall(r"title: '(.*?)',\s*text: '(.*?)'", part, re.S)

def rupees(n): return '₹' + re.sub(r'(?<=\d)(?=(\d\d)+\d{3}$)|(?<=\d)(?=\d{3}$)', ',', str(n))
def side(audience):
    features = [f for f in FEATURES if f['audience'] == audience]
    plans = sorted((p for p in PLANS if p['audience'] == audience), key=lambda p: p['days'])
    if [p['days'] for p in plans] != [30, 90]: raise SystemExit('The price page draws a 30-day and a 90-day pass. plans.ts has others: change site/plans.py.')
    return features, plans
def count(f, n, more=''): return f'<b>{n}</b> {more}{f["one"] if n == 1 else f["many"]}'
def data(): return json.dumps({a: dict(zip(('features', 'plans'), side(a))) for a in ('candidate', 'hiring')}, ensure_ascii=False, separators=(',', ':'))

def _row(name, price, when, months, first, words, note, c):
    marks = ''.join('<div>' + '<i class="p-fr"></i>' * first + '<i class="p-pa"></i>' * n + '</div>' for n in months)
    return f'''<li class="p-plan {c}"><div class="p-plan-n"><h3>{name}</h3><p class="p-price">{rupees(price)}</p><p>{when}</p></div>
      <div class="p-plan-b"><div class="p-months" aria-hidden="true">{marks}</div><ul class="p-adds">{''.join(f"<li>{w}</li>" for w in words)}</ul><p class="p-plan-s">{note}</p></div></li>'''

def chart(audience):
    """Three months of each plan, one mark for each pitch or role."""
    features, (short, long) = side(audience); main = features[0]
    each = lambda p: f'{rupees(round(p["price"] / p["extras"][main["key"]]))} for each {main["one"]} it adds, if you use all {p["extras"][main["key"]]}. The rest comes with it.'
    adds = lambda p: [count(f, p['extras'][f['key']], 'more ') for f in features if p['extras'].get(f['key'])]
    n, extra = main['free'], long['extras'][main['key']]
    spread = [extra // 3 + (i < extra % 3) for i in range(3)]
    return (f'<div class="p-chart {audience}"><div class="p-chart-h" aria-hidden="true"><span>Month 1</span><span>Month 2</span><span>Month 3</span></div><ul>'
        + _row('Free', 0, 'With no end date', [0, 0, 0], n, [count(f, f['free']) for f in features], 'Every month, and it starts again on the first.', 'p0')
        + _row(short['name'], short['price'], 'Paid once', [short['extras'][main['key']], 0, 0], n, adds(short), each(short), 'p1')
        + _row(long['name'], long['price'], 'Paid once', spread, n, adds(long), each(long), 'p2')
        + f'</ul><p class="p-chart-k"><span><i class="p-fr"></i>Free {main["many"]}, each month</span><span><i class="p-pa"></i>Added by the pass, to use on any of its days</span></p></div>')

ASKS = {  # what the bars ask: the most in one week, and where each starts
 'pitch': ('Pitches in a week', 12, 1), 'prep': ('Interviews to prepare for', 5, 0), 'practice_answer': ('Practice answers', 30, 3),
 'role_post': ('New roles in a week', 8, 1), 'people_invite': ('Invitations to people', 30, 2), 'scorecard_role': ('Roles with a scorecard', 8, 0),
}
def need(audience, title, words):
    features, _ = side(audience)
    bars = ''.join(f'<li><label for="n-{f["key"]}">{ASKS[f["key"]][0]}</label><output id="o-{f["key"]}" for="n-{f["key"]}">{ASKS[f["key"]][2]}</output><input id="n-{f["key"]}" data-need="{f["key"]}" type="range" min="0" max="{ASKS[f["key"]][1]}" value="{ASKS[f["key"]][2]}"></li>' for f in features if f['key'] in ASKS)
    free = ', '.join(count(f, f['free']).replace('<b>', '').replace('</b>', '') for f in features)
    return f'''<section class="p-need" data-side="{audience}"><div class="wrap p-need-w"><div><h2>{title}</h2><p>{words}</p>
      <ul class="p-bars js-only">{bars}<li class="p-bar-w"><label for="w-{audience}">For how many weeks</label><output id="ow-{audience}" for="w-{audience}">4</output><input id="w-{audience}" data-weeks type="range" min="1" max="12" value="4"></li></ul></div>
      <div class="p-ans"><div role="status"><p class="p-ans-t">Free is enough</p><p class="p-ans-p">If a month holds no more than {free}.</p></div>
      <div class="p-wks js-only" aria-hidden="true"></div><ul class="p-parts js-only"></ul></div></div></section>'''

def always(audience): return ''.join(f'<li><h3>{t}</h3><p>{x}</p></li>' for t, x in _always(audience))

def _source(names): return ', '.join(f'<a href="{OTHERS["sources"][n]["url"]}" rel="noopener">{OTHERS["sources"][n]["name"]}</a>' if OTHERS['sources'][n].get('url') else OTHERS['sources'][n]['name'] for n in names)
def beside(day):
    """What a month costs elsewhere. A bar is an SVG, since a style in the page is not allowed."""
    _, (short, _) = side('candidate')
    rows = sorted(OTHERS['seekers'] + [{'name': 'Rolish', 'from': short['price'], 'to': short['price'], 'what': 'The 30-day pass, paid once', 'us': True}], key=lambda r: (r['to'], r['name'] != 'Rolish'))
    most = max(r['to'] for r in rows)
    return '<ul class="p-beside">' + ''.join(f'''<li{' class="p-us"' if r.get('us') else ''}><h3>{r['name']}</h3><p>{r['what']}</p><svg aria-hidden="true"><rect width="{100 * r['to'] / most:.1f}%" height="100%" rx="4"/><rect width="{100 * r['from'] / most:.1f}%" height="100%" rx="4"/></svg><b>{rupees(r['from'])}{f" to {rupees(r['to'])}" if r['to'] != r['from'] else ''}</b></li>''' for r in rows) + f'</ul><p class="p-from">Read on {day(OTHERS["read"])}. Backdoor’s price is from {_source(["backdoor"])}. The others are from {_source(["gravity"])}, which sells a job tool too.</p>'
def beside_hiring(day):
    features, (short, _) = side('hiring')
    rows = OTHERS['hiring'][:-1] + [{'name': 'Rolish', 'price': rupees(short['price']), 'what': f'{short["extras"]["role_post"]} roles over 30 days, on top of {features[0]["free"]} free each month', 'us': True}] + OTHERS['hiring'][-1:]
    return '<ul class="p-beside p-two">' + ''.join(f'''<li{' class="p-us"' if r.get('us') else ''}><h3>{r['name']}</h3><p>{r['what']}</p><b>{r['price']}</b></li>''' for r in rows) + f'</ul><p class="p-from">Read on {day(OTHERS["read"])}, on {_source(["flexiple", "productgrowth", "betterteam"])}, not on the sellers’ own pages. Ask them for today’s price.</p>'
