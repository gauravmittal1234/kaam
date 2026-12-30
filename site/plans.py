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

# On a card: what one of each is, and many. The counts there are what a period holds in all.
WORDS = {'pitch': ('pitch', 'pitches'), 'prep': ('interview prepared', 'interviews prepared'), 'practice_answer': ('answer practised', 'answers practised'), 'linkedin_rewrite': ('LinkedIn rewrite', 'LinkedIn rewrites'),
         'role_post': ('role posted', 'roles posted'), 'people_invite': ('invitation to a candidate', 'invitations to candidates'), 'scorecard_role': ('role with a scorecard', 'roles with a scorecard')}
def word(f, n): return WORDS.get(f['key'], (f['one'], f['many']))[0 if n == 1 else 1]
TODAY = {'candidate': ['Jobs matched to your profile', 'A case study, an email and a resume for each pitch', 'Sending from your own Gmail, and replies in one place', 'Thirty types of resume, and a web resume', 'Interview preparation, and help with an offer'],
         'hiring': ['Posting roles, matched to people they fit', 'Each candidate’s idea, email and resume', 'People side by side, with your team’s marks', 'Messages, interviews and offers', 'Your whole team, with no price for each person']}
LATER = {'candidate': ['More pitches', 'More interview preparations', 'More practice answers', 'More LinkedIn rewrites'], 'hiring': ['More new roles', 'More invitations to candidates', 'More roles with a scorecard']}
TICK = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'

def _month(free, more, name=''):
    """One month as small pages, five to a row. The white row is free, the coloured rows come from the pass."""
    return f'<span class="px-m">{"<i></i>" * free}{"<i class='px-x'></i>" * more}{f"<em>{name}</em>" if name else ""}</span>'
def _card(c, i, tray, title, price, term, button, items):
    return f"""<li class="px-c {c}" data-i="{i}">{tray}<div class="px-b"><h2>{title}</h2><p class="px-p">{price}</p><p class="px-t">{term}</p>{button}<ul>{"".join(f"<li>{x}</li>" for x in items)}</ul></div></li><!--c-->"""

def cards(audience, free_button, pass_button):
    """The plans side by side. With the prices closed: what is free today, and what a pass will add."""
    tick = lambda items: [f'{TICK}<span>{x}</span>' for x in items]
    if not PRICES_OPEN:
        return ('<ul class="px-cs two">' + _card('big', 0, '', 'Free today', '₹0', 'Everything Rolish does, while it is being tested', pass_button, tick(TODAY[audience]))
            + _card('soon', 1, '', 'A pass, later', 'No price yet', 'A free plan stays. Prices come before anybody is asked to pay', free_button, tick(LATER[audience] + ['One payment, which never renews'])) + '</ul>')
    features, (short, long) = side(audience); main, rest = features[0], features[1:]
    k, free = main['key'], main['free']; a, b = short['extras'][k], long['extras'][k]
    spread = [b // 3 + (i < b % 3) for i in range(3)]
    def tray(n, months, words, note):
        return f"""<div class="px-y"><div class="px-ms" aria-hidden="true">{months}</div><p><b>{n}</b> <span>{word(main, n)} {words}</span><small>{note}</small></p></div>"""
    def line(f, times, extra):
        n = f['free'] * times + extra
        return f'<span{f' data-extra="{extra}"' if extra else ""}><b>{n}</b> {word(f, n)}</span>'
    items = lambda times, plan: [line(f, times, plan['extras'].get(f['key'], 0) if plan else 0) for f in rest]
    tabs = ''.join(f'<button type="button" data-plan="{i}" aria-pressed="{"true" if i == 0 else "false"}"><span>{n}</span><b>{rupees(p)}</b></button>' for i, (n, p) in enumerate([('Free', 0), (f'{short["days"]} days', short['price']), (f'{long["days"]} days', long['price'])]))
    return (f'<div class="px-tabs js-only" role="group" aria-label="Choose a plan">{tabs}</div><ul class="px-cs">'
        + _card('', 0, tray(free, _month(free, 0), 'a month', 'All free'), 'Free', rupees(0), 'Every month, with no end date', free_button, items(1, None))
        + _card('mid', 1, tray(free + a, _month(free, a), f'in {short["days"]} days', f'{free} free, and {a} from the pass'), short['name'], rupees(short['price']), f'Paid once, {short["days"]} days', pass_button, items(1, short))
        + _card('big', 2, tray(3 * free + b, ''.join(_month(free, n, f'Month {i + 1}') for i, n in enumerate(spread)), f'in {long["days"]} days', f'{3 * free} free, and {b} from the pass'), long['name'], rupees(long['price']), f'Paid once, {long["days"]} days. {rupees(round(long["price"] / 3))} a month', pass_button, items(3, long))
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
    return f"""<section class="px-show"><div class="wrap"><div class="px-h"><h2>{head[0]}</h2><p>{head[1]}</p></div><div class="px-desk">{left}<div class="px-mid"><h3 class="px-tag">The case study</h3>{case(audience)}</div>{right}</div></div></section>"""

ASKS = {  # what the bars ask: the most in one week, and where each starts
 'pitch': ('Pitches in a week', 12, 1), 'prep': ('Interviews to prepare for', 5, 0), 'practice_answer': ('Practice answers', 30, 3),
 'role_post': ('New roles in a week', 8, 1), 'people_invite': ('Invitations to people', 30, 2), 'scorecard_role': ('Roles with a scorecard', 8, 0),
}
def need(audience, title):
    features, _ = side(audience)
    def bar(id, label, low, high, value, data):
        step = (high - low) / 4 if (high - low) % 4 == 0 else (high - low) / 3 if (high - low) % 3 == 0 else 1
        marks = ''.join(f'<i>{int(low + step * j)}</i>' for j in range(int((high - low) / step) + 1)) if low == 0 else '<i>1</i><i>12</i>'
        return f'<li><label for="{id}">{label}</label><output for="{id}">{value}</output><input id="{id}" {data} type="range" min="{low}" max="{high}" value="{value}"><span class="px-ticks" aria-hidden="true">{marks}</span></li>'
    bars = ''.join(bar(f'n-{f["key"]}', ASKS[f['key']][0], 0, ASKS[f['key']][1], ASKS[f['key']][2], f'data-need="{f["key"]}"') for f in features if f['key'] in ASKS)
    free = ', '.join(f'{f["free"]} {f["one"] if f["free"] == 1 else f["many"]}' for f in features)
    main = features[0]
    return f"""<section class="px-need" data-side="{audience}"><div class="wrap"><h2>{title}</h2>
      <div role="status"><p class="px-a">Free is enough</p><p class="px-ap">If a month holds no more than {free}.</p></div>
      <div class="px-ng js-only"><ul class="px-bars">{bars}{bar(f"w-{audience}", "For how many weeks", 1, 12, 4, "data-weeks")}</ul>
      <div class="px-r"><p class="px-key"><span><i></i>Free</span><span><i class="px-x"></i>From the pass</span><span class="px-kn"><i class="px-no"></i>Not covered</span></p><div class="px-w" aria-hidden="true"></div><p class="px-wl">Weeks. Each block is one {main["one"]}.</p><ul class="px-parts"></ul></div></div></div></section>"""

# A small drawing for each thing that stays free, in the order of ALWAYS_FREE.
_DRAWN = {'candidate': ['<path d="M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z"/>', '<circle cx="11" cy="11" r="6"/><path d="M16 16l4 4"/>', '<path d="M6 3h9l4 4v14H6zM10 12h6M10 16h6"/>', '<path d="M3 6h18v13H3zM3 7l9 7 9-7"/>', '<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4"/>', '<circle cx="9" cy="9" r="3.5"/><path d="M3 20c0-4 3-6 6-6s6 2 6 6M16 6a3.5 3.5 0 0 1 0 6.500M18 14.500c2 .8 3 2.800 3 5.500"/>'],
          'hiring': ['<path d="M6 3h9l4 4v14H6zM10 12h6M10 16h6"/>', '<path d="M4 5h16v11H11l-4 4v-4H4z"/>', '<path d="M3 8h18v12H3zM9 8V5h6v3M3 13h18"/>', '<circle cx="9" cy="9" r="3.5"/><path d="M3 20c0-4 3-6 6-6s6 2 6 6M16 6a3.500 3.500 0 0 1 0 6.500M18 14.500c2 .8 3 2.800 3 5.500"/>']}
def always(audience): return ''.join(f'<li><svg viewBox="0 0 24 24" aria-hidden="true">{d}</svg><div><h3>{t}</h3><p>{x}</p></div></li>' for (t, x), d in zip(_always(audience), _DRAWN[audience]))

def refund(): return re.search(r"REFUND_LINE =\s*'(.*?)';", _TS, re.S)[1]
def beside(day):
    """What the others ask for, each from a page of the seller."""
    _, (short, _) = side('candidate')
    rows = [{'name': 'Rolish', 'price': rupees(short['price']), 'for': f'{short["days"]} days', 'what': 'Pitches, interview preparation and practice.', 'us': True}] + OTHERS['seekers']
    return '<ul class="px-o">' + ''.join(f"""<li{' class="ours"' if r.get('us') else ''}><h3>{r['name']}</h3><p>{r['what']}{f' <a href="{r["url"]}" rel="noopener">{r["page"]}</a>' if r.get('url') else ''}</p><b>{r['price']}</b><span>{r['for']}</span></li>""" for r in rows) + f'</ul><p class="px-from">Read on the sellers’ own pages on {day(OTHERS["read"])}. Prices change, so look again before you pay.</p>'
