"""The price page. What is free, what a pass adds and what it costs are read from the app's own list,
app/src/modules/plans/plans.ts, so the page cannot say something else. The prices of others are in
logic/prices.json, each from a page of the seller. Our own prices show unless ROLISH_PRICES_OPEN=0, and
the founding offer only with ROLISH_FOUNDING_OFFER=1: nobody has agreed to it."""
import json, os, re
HERE = os.path.dirname(os.path.abspath(__file__))
def _read(*parts):
    with open(os.path.join(HERE, *parts), encoding='utf-8') as f: return f.read()
_TS = _read('..', 'app', 'src', 'modules', 'plans', 'plans.ts')
PRICES_OPEN = os.environ.get('ROLISH_PRICES_OPEN') != '0'
HAS_OFFER = os.environ.get('ROLISH_FOUNDING_OFFER') == '1'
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
def data(): return json.dumps({a: dict(zip(('features', 'plans'), side(a))) for a in ('candidate', 'hiring')}, ensure_ascii=False, separators=(',', ':')) if PRICES_OPEN else 'null'

# The plain name of each thing on a card: one, and many.
WORDS = {'prep': ('interview preparation', 'interview preparations'), 'scorecard_role': ('role with a shared scorecard', 'roles with a shared scorecard'), 'people_invite': ('invitation to a candidate', 'invitations to candidates'), 'role_post': ('new role', 'new roles')}
def name(f, n): return WORDS.get(f['key'], (f['one'], f['many']))[0 if n == 1 else 1]
FOR = {'candidate': ('For a few good applications a month', 'For one month of serious searching', 'For a whole job search'),
       'hiring': ('For a team that hires now and then', 'For one busy month', 'For a steady stream of roles')}
ALSO = {'candidate': 'Every resume template, your web resume, replies and offers', 'hiring': 'Every applicant, message, interview and offer, for your whole team'}
WHAT = {'candidate': 'A pitch is a case study, an email and a resume, made for one job.', 'hiring': 'Everybody who applies sends an idea for the work, an email and a resume.'}
TODAY = {'candidate': ['Jobs matched to your profile, and a search of all of them', 'A case study, an email and a resume for each pitch', 'Sending from your own Gmail, and replies in one place', 'Thirty types of resume, a review, and a web resume', 'Interview preparation, practice, and help with an offer'],
         'hiring': ['Posting roles, matched to people they fit', 'Each candidate’s idea, email and resume', 'People side by side, with your team’s marks', 'Messages, interviews and offers', 'Your whole team, with no price for each person']}
LATER = {'candidate': ['More pitches', 'More interview preparations', 'More practice answers', 'More LinkedIn rewrites'], 'hiring': ['More new roles', 'More invitations to candidates', 'More roles with a shared scorecard']}

def _card(c, title, who, price, term, note, lead, items, unit, button):
    return f'''<li class="pc {c}"><div class="pc-h"><h2>{title}</h2>{note}</div><p class="pc-w">{who}</p><p class="pc-p">{price}</p><p class="pc-t">{term}</p>
      <div class="pc-b">{button}</div><p class="pc-l">{lead}</p><ul>{"".join(f"<li>{TICK}<span>{x}</span></li>" for x in items)}</ul>{f'<p class="pc-u">{unit}</p>' if unit else ""}</li>'''
TICK = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'

def cards(audience, free_button, pass_button):
    """The plans side by side. With the prices closed: what is free today, and what a pass will add."""
    if not PRICES_OPEN:
        return ('<ul class="pcs two">' + _card('p-best', 'Free today', 'Everything Rolish does, while it is being tested', '₹0', 'No card is asked for', '', 'You get', TODAY[audience], '', pass_button)
            + _card('p-later', 'A pass, later', {'candidate': 'For a month when you apply a lot', 'hiring': 'For a month when you hire a lot'}[audience], 'Not for sale yet', 'Prices come before anybody is asked to pay', '', 'A free plan stays, and a pass adds', LATER[audience] + ['One payment, which never renews by itself'], '', free_button) + '</ul>')
    features, (short, long) = side(audience); main = features[0]; k = main['key']
    b = lambda n, f, more='': f'<b>{n}</b> {more}{name(f, n)}'
    adds = lambda p: [b(p['extras'][f['key']], f, 'more ') for f in features if p['extras'].get(f['key'])]
    each = lambda p: rupees(round(p['price'] / p['extras'][k]))
    unit = lambda p, less='': f'<b>{each(p)}</b> for each added {main["one"]}{less}'
    return ('<ul class="pcs">'
        + _card('', 'Free', FOR[audience][0], rupees(0), 'Every month, with no end date', '', 'Each month', [b(f['free'], f) for f in features] + [ALSO[audience]], '', free_button)
        + _card('', short['name'], FOR[audience][1], rupees(short['price']), f'Paid once, {short["days"]} days', '', 'Everything in Free, and', adds(short), unit(short), pass_button)
        + _card('p-best', long['name'], FOR[audience][2], rupees(long['price']), f'Paid once, {long["days"]} days', f'<p class="pc-s">{rupees(3 * short["price"] - long["price"])} less than three single passes</p>', 'Everything in Free, and', adds(long), unit(long, f', not {each(short)}'), pass_button)
        + '</ul>')

ASKS = {  # what the bars ask: the most in one week, and where each starts
 'pitch': ('Pitches in a week', 12, 1), 'prep': ('Interviews to prepare for', 5, 0), 'practice_answer': ('Practice answers', 30, 3),
 'role_post': ('New roles in a week', 8, 1), 'people_invite': ('Invitations to people', 30, 2), 'scorecard_role': ('Roles with a scorecard', 8, 0),
}
def need(audience, title, words):
    features, _ = side(audience)
    bars = ''.join(f'<li><label for="n-{f["key"]}">{ASKS[f["key"]][0]}</label><output id="o-{f["key"]}" for="n-{f["key"]}">{ASKS[f["key"]][2]}</output><input id="n-{f["key"]}" data-need="{f["key"]}" type="range" min="0" max="{ASKS[f["key"]][1]}" value="{ASKS[f["key"]][2]}"></li>' for f in features if f['key'] in ASKS)
    free = ', '.join(f'{f["free"]} {f["one"] if f["free"] == 1 else f["many"]}' for f in features)
    return f'''<section class="p-need" data-side="{audience}"><div class="wrap p-need-w"><div><h2>{title}</h2><p>{words}</p>
      <ul class="p-bars js-only">{bars}<li class="p-bar-w"><label for="w-{audience}">For how many weeks</label><output id="ow-{audience}" for="w-{audience}">4</output><input id="w-{audience}" data-weeks type="range" min="1" max="12" value="4"></li></ul></div>
      <div class="p-ans"><div role="status"><p class="p-ans-t">Free is enough</p><p class="p-ans-p">If a month holds no more than {free}.</p></div>
      <div class="p-wks js-only" aria-hidden="true"></div><ul class="p-parts js-only"></ul></div></div></section>'''

def always(audience): return ''.join(f'<li><h3>{t}</h3><p>{x}</p></li>' for t, x in _always(audience))

def refund(): return re.search(r"REFUND_LINE =\s*'(.*?)';", _TS, re.S)[1]
def beside(day):
    """What the others ask for, each from a page of the seller."""
    _, (short, _) = side('candidate')
    rows = OTHERS['seekers'] + [{'name': 'Rolish', 'price': rupees(short['price']), 'for': f'{short["days"]} days', 'what': 'Pitches, interview preparation and practice', 'us': True}]
    return '<ul class="beside">' + ''.join(f'''<li{' class="p-mine"' if r.get('us') else ''}><h3>{r['name']}</h3><p>{r['what']}{f' <a href="{r["url"]}" rel="noopener">{r["page"]}</a>' if r.get('url') else ''}</p><b>{r['price']}</b><span>{r['for']}</span></li>''' for r in rows) + f'</ul><p class="from">Read on the sellers’ own pages on {day(OTHERS["read"])}. Prices change, so look again before you pay.</p>'
