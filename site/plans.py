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
FREE_PITCHES = next(f['free'] for f in FEATURES if f['key'] == 'pitch')

# On a card: what one of each is, and many. The counts there are what a period holds in all.
WORDS = {'pitch': ('pitch', 'pitches'), 'prep': ('interview prepared', 'interviews prepared'), 'practice_answer': ('answer practised', 'answers practised'), 'linkedin_rewrite': ('LinkedIn rewrite', 'LinkedIn rewrites'),
         'role_post': ('role posted', 'roles posted'), 'people_invite': ('invitation to a candidate', 'invitations to candidates'), 'scorecard_role': ('role with a scorecard', 'roles with a scorecard')}
def word(f, n): return WORDS.get(f['key'], (f['one'], f['many']))[0 if n == 1 else 1]
TODAY = {'candidate': ['Jobs matched to your profile', 'A case study, an email and a resume for each pitch', 'Sending from your own Gmail, and replies in one place', 'Thirty types of resume, and a web resume', 'Interview preparation, and help with an offer'],
         'hiring': ['Posting roles, matched to people they fit', 'Each candidate’s idea, email and resume', 'People side by side, with your team’s marks', 'Messages, interviews and offers', 'Your whole team, with no price for each person']}
LATER = {'candidate': ['More pitches', 'More interview preparations', 'More practice answers', 'More LinkedIn rewrites'], 'hiring': ['More new roles', 'More invitations to candidates', 'More roles with a scorecard']}
TICK = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'

def _card(c, i, title, price, term, lead, button, items):
    return f"""<li class="px-c {c}" data-i="{i}"><h2>{title}</h2><p class="px-p">{price}</p><p class="px-t">{term}</p>{button}{lead}<ul>{"".join(f"<li>{x}</li>" for x in items)}</ul></li><!--c-->"""

def cards(audience, free_button, pass_button):
    """The plans side by side. With the prices closed: what is free, and what a pass will add. pass_button is made for a number of days."""
    tick = lambda items: [f'{TICK}<span>{x}</span>' for x in items]
    if not PRICES_OPEN:
        return ('<ul class="px-cs two">' + _card('', 0, 'Free', '₹0', 'With no end date', '', free_button, tick(TODAY[audience]))
            + _card('best', 1, 'A pass, later', 'No price yet', 'A free plan stays. Prices come before anybody is asked to pay', '', '', tick(LATER[audience] + ['One payment, which never renews'])) + '</ul>')
    features, (short, long) = side(audience); main, rest = features[0], features[1:]
    k, free = main['key'], main['free']; a, b = short['extras'][k], long['extras'][k]
    lead = lambda n, when, note: f'<p class="px-l"><b>{n} {word(main, n)}</b> {when}<small>{note}</small></p>'
    def line(f, times, extra):
        n = f['free'] * times + extra
        return f'{TICK}<span{f' data-extra="{extra}"' if extra else ""}><b>{n}</b> {word(f, n)}</span>'
    items = lambda times, plan: [line(f, times, plan['extras'].get(f['key'], 0) if plan else 0) for f in rest]
    tabs = ''.join(f'<button type="button" data-plan="{i}" aria-pressed="{"true" if i == 0 else "false"}"><span>{n}</span><b>{rupees(p)}</b></button>' for i, (n, p) in enumerate([('Free', 0), (f'{short["days"]} days', short['price']), (f'{long["days"]} days', long['price'])]))
    return (f'<div class="px-tabs js-only" role="group" aria-label="Choose a plan">{tabs}</div><ul class="px-cs">'
        + _card('', 0, 'Free', rupees(0), 'With no end date', lead(free, 'a month', 'They start again every month'), free_button, items(1, None))
        + _card('', 1, short['name'], rupees(short['price']), 'Paid once', lead(free + a, f'in {short["days"]} days', f'{free} free, and {a} from the pass'), pass_button(short['days']), items(1, short))
        + _card('best', 2, long['name'], rupees(long['price']), f'Paid once. {rupees(round(long["price"] / 3))} a month', lead(3 * free + b, f'in {long["days"]} days', f'{3 * free} free, and {b} from the pass'), pass_button(long['days']), items(3, long))
        + '</ul>')

# One real pitch, large enough to read. The people are examples, and no company is named.
_CASES = {
 'candidate': ('Aarav Mehta', 'for the hiring manager', 'Spend the first two weeks with ten businesses, before writing a roadmap',
   'This role starts with meeting customers first-hand.', 'Sit with ten businesses while they set up a payment method. Write down each place they stop, and rank those by how often they come up.',
   ['Rank the stops', 'Fix the first', 'Compare'], 'More businesses finish the set-up without asking for help.', '<mark>I ran weekly calls with 30 customers</mark>, and chose what to build from them.'),
 'hiring': ('Ishita Rao', '6 years in product', 'Let a new shop take its first payment before the paperwork is done',
   'Your help page says a new shop can sell only after four documents are approved.', 'Let it take up to ₹10,000 while the documents are checked. I would agree that limit with your risk team before anything is built.',
   ['Agree the limit', 'Try 50 shops', 'Open to all'], 'Days from joining to the first payment, and money lost to fraud.', '<mark>I moved a first sale from nine days to three</mark> at my last company.'),
}
def case(audience):
    who, what, title, seen, first, plan, know, before = _CASES[audience]
    steps = ''.join(f'<li><b>{x}</b><span>Day {d}</span></li>' for x, d in zip(plan, (30, 60, 90)))
    return f"""<article class="px-case"><p class="px-by"><span><b>{who}</b>, {what}</span><span class="eg">Example</span></p><h3>{title}</h3>
      <h4>What I noticed</h4><p>{seen}</p><h4>What I would do first</h4><p>{first}</p><ol>{steps}</ol><h4>How I will know it worked</h4><p>{know}</p><h4>What I have done before</h4><p>{before}</p></article>"""
_resume = lambda who, job, lines: f"""<div class="px-doc"><h3 class="px-tag">The resume</h3><p class="px-n">{who}</p><p>{job}</p>{"".join(f"<h4>{h}</h4><p>{x}</p>" for h, x in lines)}</div>"""
def show(audience):
    """The section under the plans: what one of the counted things is."""
    if audience == 'candidate':
        head = ('This is one pitch', 'Rolish drafts all three from your own work, for one job. You change what you like, and you send it.')
        left = _resume('Aarav Mehta', 'Product manager, 6 years', [('Lending start-up', '<mark>Ran weekly calls with 30 customers</mark>'), ('Online bookshop', 'Launched a new way to join, used by 40,000 people')])
        right = """<div class="px-doc"><h3 class="px-tag">The email</h3><p class="px-to"><span>To</span> Hiring manager</p><p class="px-to"><span>Subject</span> <b>An idea for the payments role</b></p><p>Hello,</p><p>Your post says this role starts with meeting customers. I wrote down how I would spend the first two weeks.</p><p>Could we talk for 20 minutes?</p><p>Aarav</p></div>"""
    else:
        head = ('This is what each applicant sends', 'An idea for your team first, and the resume second. Your team marks both on one scorecard.')
        left = _resume('Ishita Rao', 'Product manager, 6 years', [('Payments start-up', '<mark>First sale in three days, not nine</mark>'), ('Grocery app', 'Led the team for new customers, five people')])
        dots = lambda n: f'<i class="px-dots" role="img" aria-label="{n} of 4">' + ''.join(f'<i{" class=on" if j < n else ""}></i>' for j in range(4)) + '</i>'
        right = '<div class="px-doc"><h3 class="px-tag">Your scorecard</h3><p class="px-n">Two of your team marked</p>' + ''.join(f'<p class="px-mark"><span>{l}</span>{dots(n)}</p>' for l, n in [('Knows our kind of shop', 4), ('Has done it before', 3), ('Explains it clearly', 4)]) + '<h4>A note</h4><p>Ask how the limit was chosen.</p></div>'
    return f"""<section class="px-show"><div class="wrap"><div class="bighead"><h2>{head[0]}</h2><p>{head[1]}</p></div><div class="px-desk">{left}<div class="px-mid"><h3 class="px-tag">The case study</h3>{case(audience)}</div>{right}</div></div></section>"""

ASKS = {  # what the bars ask: the most in one week, and where each starts
 'pitch': ('Pitches in a week', 12, 1), 'prep': ('Interviews to prepare for', 5, 0), 'practice_answer': ('Practice answers', 30, 3),
 'role_post': ('New roles in a week', 8, 1), 'people_invite': ('Invitations to people', 30, 2), 'scorecard_role': ('Roles with a scorecard', 8, 0),
}
def need(audience, title):
    features, _ = side(audience)
    def bar(id, label, low, high, value, data):
        return f'<li><label for="{id}">{label}</label><output for="{id}">{value}</output><input id="{id}" {data} type="range" min="{low}" max="{high}" value="{value}"></li>'
    bars = ''.join(bar(f'n-{f["key"]}', ASKS[f['key']][0], 0, ASKS[f['key']][1], ASKS[f['key']][2], f'data-need="{f["key"]}"') for f in features if f['key'] in ASKS)
    free = ', '.join(f'{f["free"]} {f["one"] if f["free"] == 1 else f["many"]}' for f in features)
    main = features[0]
    return f"""<section class="px-need" data-side="{audience}"><div class="wrap"><div class="bighead"><h2>{title}</h2><p class="js-only">Move the bars. We tell you the least that covers it, and that is often the free plan.</p></div>
      <div class="px-ng"><ul class="px-bars js-only">{bars}{bar(f"w-{audience}", "For how many weeks", 1, 12, 4, "data-weeks")}</ul>
      <div class="px-r" role="status"><p class="px-rk">You need</p><p class="px-a">The free plan</p><p class="px-ap">If a month holds no more than {free}.</p><ul class="px-parts"></ul></div></div></div></section>"""

# A small drawing for each thing that stays free, in the order of ALWAYS_FREE.
_DRAWN = {'candidate': ['<path d="M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z"/>', '<circle cx="11" cy="11" r="6"/><path d="M16 16l4 4"/>', '<path d="M6 3h9l4 4v14H6zM10 12h6M10 16h6"/>', '<path d="M3 6h18v13H3zM3 7l9 7 9-7"/>', '<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4"/>', '<circle cx="9" cy="9" r="3.5"/><path d="M3 20c0-4 3-6 6-6s6 2 6 6M16 6a3.5 3.5 0 0 1 0 6.500M18 14.500c2 .8 3 2.800 3 5.500"/>'],
          'hiring': ['<path d="M6 3h9l4 4v14H6zM10 12h6M10 16h6"/>', '<path d="M4 5h16v11H11l-4 4v-4H4z"/>', '<path d="M3 8h18v12H3zM9 8V5h6v3M3 13h18"/>', '<circle cx="9" cy="9" r="3.5"/><path d="M3 20c0-4 3-6 6-6s6 2 6 6M16 6a3.500 3.500 0 0 1 0 6.500M18 14.500c2 .8 3 2.800 3 5.500"/>']}
def always(audience): return ''.join(f'<li><svg viewBox="0 0 24 24" aria-hidden="true">{d}</svg><div><h3>{t}</h3><p>{x}</p></div></li>' for (t, x), d in zip(_always(audience), _DRAWN[audience]))

def refund(): return re.search(r"REFUND_LINE =\s*'(.*?)';", _TS, re.S)[1]
def beside(day):
    """What the others ask for, each from a page of the seller."""
    _, (short, _) = side('candidate')
    rows = [{'name': 'Rolish', 'price': rupees(short['price']), 'for': f'{short["days"]} days', 'what': 'Pitches, interview preparation and practice.', 'us': True}] + OTHERS['seekers']
    row = lambda r: f"""<li{' class="ours"' if r.get('us') else ''}><h3>{r['name']}</h3><p>{r['what']}</p><p class="px-ov"><b>{r['price']}</b> <span>for {r['for']}</span></p>{f'<a class="go" href="{r["url"]}" rel="noopener">{r["page"]}</a>' if r.get('url') else '<span class="px-us">This page</span>'}</li>"""
    return f'<ul class="px-o">{"".join(map(row, rows))}</ul><p class="px-from">Read on the sellers’ own pages on {day(OTHERS["read"])}. Prices change, so look again before you pay.</p>'
