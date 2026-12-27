#!/usr/bin/env python3
"""Builds the static public site. Run: python3 site/build.py  (writes the .html files next to it)

By default the site is the one for PRIVATE TESTING: it has no form, collects nothing, and its
action is to sign in. Set these for a place other than a developer's machine:

  ROLISH_APP_URL         where the app is: the sign-in button goes there
  SITE_URL               where the site itself is served; adds canonical links, the picture shown
                         when a link is shared, robots.txt and sitemap.xml
  ROLISH_SITE_OUT        a folder to write the whole site to, instead of here

  ROLISH_SIGNUPS=open    puts the early-access form on the site. It collects names and addresses, so
                         the build STOPS unless COMPANY_LEGAL_NAME (the registered name),
                         PRIVACY_CONTACT_EMAIL (a mailbox somebody reads) and, for a public place,
                         SITE_URL are set and the notice is no longer a draft. Give the app the same
                         values: it refuses a form whose notice is not word for word its own.
  ROLISH_POLICIES=final  publishes the legal pages and links them in the footer. The build STOPS
                         unless every setting in POLICY_NEEDS below is set. Do this only when a
                         lawyer has approved the words: see docs/LEGAL_NOTES.md.

No page ever shows a gap or a note to ourselves: a line whose setting is missing is left out.
"""
import hashlib, html as html_escape, json, os, re, shutil, sys
HERE = os.path.dirname(os.path.abspath(__file__))
API = (os.environ.get('ROLISH_APP_URL') or 'http://localhost:3100').rstrip('/')
LEGAL_NAME = os.environ.get('COMPANY_LEGAL_NAME', '').strip()
CONTACT = os.environ.get('PRIVACY_CONTACT_EMAIL', '').strip()
SITE = os.environ.get('SITE_URL', '').strip().rstrip('/')
IS_LOCAL = re.match(r'http://(localhost|127\.0\.0\.1)(:\d+)?$', API) is not None
IS_PRIVATE = os.environ.get('ROLISH_SIGNUPS') != 'open'
IS_FINAL = os.environ.get('ROLISH_POLICIES') == 'final'
# What the legal pages need, by the name each has in site/policies/*.md.
POLICY = {'legalName': LEGAL_NAME, 'contact': CONTACT, **{key: os.environ.get(name, '').strip() for key, name in {
    'address': 'COMPANY_ADDRESS', 'companyId': 'COMPANY_REGISTRATION', 'officer': 'GRIEVANCE_OFFICER',
    'designation': 'GRIEVANCE_DESIGNATION', 'phone': 'GRIEVANCE_PHONE', 'answerDays': 'PRIVACY_ANSWER_DAYS',
    'refundDays': 'REFUND_DAYS'}.items()}}
POLICY_NEEDS = ('legalName', 'contact', 'address', 'companyId', 'officer', 'designation', 'answerDays')
def stop(what, missing):
    if missing: sys.exit(f'The site was not built. {what} needs: {", ".join(missing)}. See the top of site/build.py.')
OUT = os.path.abspath(os.environ.get('ROLISH_SITE_OUT') or HERE)
if OUT != HERE:
    os.makedirs(OUT, exist_ok=True)
    for name in ('site.css', 'site.js'): shutil.copy(os.path.join(HERE, name), OUT)
    shutil.copytree(os.path.join(HERE, 'img'), os.path.join(OUT, 'img'), dirs_exist_ok=True)

esc = html_escape.escape
def write(name, words):
    with open(os.path.join(OUT, name), 'w', encoding='utf-8') as f: f.write(words)
def remove(name):
    if os.path.exists(os.path.join(OUT, name)): os.remove(os.path.join(OUT, name))

# The DRAFT notice. One source for this site and the app: see src/modules/waitlist/notice.ts,
# which makes the version in the same way.
with open(os.path.join(HERE, '..', 'app', 'src', 'modules', 'waitlist', 'notice.json'), encoding='utf-8') as f:
    NOTICE = json.load(f)
def fill(words): return words.replace('{legalName}', LEGAL_NAME).replace('{contact}', CONTACT)
ITEMS = [(heading, fill(words)) for heading, words in NOTICE['items']]
AGREE = fill(NOTICE['agree'])
if not IS_PRIVATE:
    stop('A site with a form', [name for name, value in [('COMPANY_LEGAL_NAME', LEGAL_NAME), ('PRIVACY_CONTACT_EMAIL', CONTACT), ('SITE_URL', SITE or IS_LOCAL)] if not value]
         + ([] if IS_LOCAL or not NOTICE['version'].startswith('draft') else ['a notice a lawyer has approved (app/src/modules/waitlist/notice.json is still a draft)']))
if IS_FINAL: stop('A site with legal pages', [key for key in POLICY_NEEDS if not POLICY[key]])
NOTICE_VERSION = NOTICE['version'] + '.' + hashlib.sha256(
    '\n'.join([part for item in ITEMS for part in item] + [AGREE]).encode('utf-8')).hexdigest()[:12]

def notice_block():
    rows = ''.join(f'<dt>{esc(heading)}</dt><dd>{esc(words)}</dd>' for heading, words in ITEMS)
    return f'<details class="notice"><summary><span>We use your details only to keep your place on the list and to email you about it.</span> <u>Read the full notice</u></summary><h2>{esc(NOTICE["title"])}</h2><dl>{rows}</dl></details>'

# A field people do not see. A program that fills in every field gives itself away.
TRAP = '<div class="trap" aria-hidden="true"><label>Leave this empty <input name="website" tabindex="-1" autocomplete="off"></label></div>'

def sent_block(text):
    return f'''<div class="done" id="sent" hidden><h2 class="big" tabindex="-1">Check your email<span id="sentName"></span>.</h2><p class="lede">{text}</p><p class="fine">Nothing after a few minutes? Look in spam, then ask for it again. One address gets at most three emails a day from this form.</p><p class="problem" id="againProblem" role="alert" hidden></p><div class="again"><button class="btn line" type="button" id="again">Send it again</button><button class="btn line" type="button" id="other">Use another address</button></div></div>'''

# The site is written to pass a strict security policy: no style attributes, no inline scripts,
# nothing asked of another server. Widths that move are set by site.js.
I = {
 'check': '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
 'minus': '<path d="M6 12h12"/>',
 'right': '<path d="M5 12h14M13 6l6 6-6 6"/>',
 'down': '<path d="M12 5v14M6 13l6 6 6-6"/>',
 'mail': '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 7l8.5 6 8.5-6"/>',
 'page': '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
 'menu': '<path d="M4 8h16M4 16h16"/>',
 'x': '<path d="M6 6l12 12M18 6L6 18"/>',
}
def ic(n, c=''): return f'<svg class="ic {c}" viewBox="0 0 24 24" aria-hidden="true">{I[n]}</svg>'
def logo(t, tone): return f'<span class="logo t{tone}" aria-hidden="true">{t}</span>'
def ini(name, tone, c=''): return f'<span class="ini t{tone} {c}" aria-hidden="true">{"".join(w[0] for w in name.split()[:2])}</span>'

# The pictures are made, not photographs of anyone: nobody in them is a customer, and no page says so.
# Each comes in a wide and, where the phone needs its own crop, a tall one.
def photo(name, w, h, tall=None, eager=False, cap=''):
    sizes = [1280, 1920] + ([2560] if name == 'read' else [])
    wide = ', '.join(f'img/{name}-{s}.webp {s}w' for s in sizes)
    small = f'<source media="(max-width: 760px)" srcset="img/{name}-tall-800.webp" width="800" height="{tall}">' if tall else ''
    load = 'fetchpriority="high"' if eager else 'loading="lazy" decoding="async"'
    img = f'{small}<img src="img/{name}-1280.webp" srcset="{wide}" sizes="100vw" width="{w}" height="{h}" alt="" {load}>'
    return f'<div class="photo"><picture>{img}</picture><p class="cap">{cap}</p></div>' if cap else f'<picture class="photo">{img}</picture>'

NAV = [('index.html', 'For candidates'), ('hiring.html', 'For hiring teams'), ('insiders.html', 'Insiders'), ('trust.html', 'How we work'), ('pricing.html', 'Pricing')]

def page(file, title, desc, body, cta='start.html', cta_label='Get early access', head='', is_public=True, top='dark'):
    """`top` is what lies under the menu before the page is scrolled: dark, marigold or light."""
    cur = ' aria-current="page"'
    # The page for a wrong address is shown at any address, so its links start at the top.
    base = '<base href="/">' if file == '404.html' else ''
    links = ''.join('<a href="%s"%s>%s</a>' % (h, cur if h == file else '', l) for h, l in NAV)
    # No address until a mailbox really exists: see PRIVACY_CONTACT_EMAIL above.
    if IS_PRIVATE: cta, cta_label = SIGN_IN, 'Invited? Sign in'
    start = 'Private testing' if IS_PRIVATE else 'Get early access'
    more = '' if IS_PRIVATE else '<a href="start.html?as=insider">Become an insider</a><a href="leave.html">Leave the list</a>'
    if IS_FINAL: more += ''.join(f'<a href="{name}.html">{label}</a>' for name, label in POLICY_PAGES)
    if SITE and is_public:
        address = esc(SITE + '/' + ('' if file == 'index.html' else file))
        head += f'''
<link rel="canonical" href="{address}">
<meta property="og:url" content="{address}">
<meta property="og:image" content="{esc(SITE)}/img/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Rolish. Stop applying. Start pitching. A man reads one yellow page beside a tall tower of white paper.">
<meta name="twitter:card" content="summary_large_image">'''
    title, desc = esc(title), esc(desc)
    contact = f'<a href="mailto:{esc(CONTACT)}">{esc(CONTACT)}</a>' if CONTACT else ''
    html = f'''<!DOCTYPE html>
<html lang="en-IN">
<head>
<meta charset="utf-8">{base}
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="{desc}">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
<meta property="og:type" content="website">
<meta name="theme-color" content="#12142B">
<meta property="og:site_name" content="Rolish">
<link rel="icon" href="img/icon.svg" type="image/svg+xml">
<link rel="icon" href="img/icon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="img/icon-180.png">
<link rel="preload" href="img/fonts/inter.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="site.css">
<script src="site.js" defer></script>{head}
</head>
<body>
<a class="skip" href="{"404.html" if file == "404.html" else ""}#main">Skip to content</a>
<header class="nav on-{top}">
  <div class="nav-in">
    <a class="brand" href="index.html" aria-label="Rolish home"><i></i>Rolish</a>
    <nav class="links" id="links" aria-label="Main">{links}<span class="menu-b"><b>The next page is yours.</b><a class="btn ink" href="{cta}">{cta_label}</a></span></nav>
    <a class="btn small" href="{cta}">{cta_label}</a>
    <button class="menu" type="button" aria-label="Menu" aria-controls="links" aria-expanded="false">{ic('menu', 'open')}{ic('x', 'shut')}</button>
  </div>
</header>
<main id="main" tabindex="-1">
{body}
</main>
<footer>
  <div class="wrap">
    <div class="foot-g">
      <div class="foot-b"><a class="brand" href="index.html"><i></i>Rolish</a><p>Hiring that starts with an idea, not a form. Built in India.</p></div>
      <div><h2>Candidates</h2><a href="index.html">How it works</a><a href="insiders.html">Insiders</a><a href="pricing.html">Pricing</a><a href="start.html">{start}</a></div>
      <div><h2>Hiring teams</h2><a href="hiring.html">How it works</a><a href="pricing.html">Pricing</a></div>
      <div><h2>Rolish</h2><a href="trust.html">How we work</a>{more}{contact}</div>
    </div>
    <p class="legal"><span>© 2026 Rolish</span><span>People and companies shown in product examples are made up. The people in the pictures are not customers.</span></p>
  </div>
</footer>
</body>
</html>
'''
    write(file, html)

# ------------------------------------------------------------------ words that depend on the state
STAGE = 'private testing' if IS_PRIVATE else 'early access'
SIGN_IN = f'{API}/sign-in'
def act(label='Get early access', to='start.html', more='', more_label='', kind='mar'):
    """The action of a page. While Rolish is private there is no list to join, only a door for the invited."""
    if IS_PRIVATE: to, label = SIGN_IN, 'Invited? Sign in'
    second = f'<a class="btn line" href="{more}">{more_label}</a>' if more else ''
    return f'<div class="cta"><a class="btn {kind}" href="{to}">{label}</a>{second}</div>'
OPENS = 'In private testing, by invitation. It opens to everyone later.' if IS_PRIVATE else 'Opening in small groups. Free during early access.'
POLICY_PAGES = [('privacy', 'Privacy'), ('terms', 'Terms'), ('refunds', 'Refunds'), ('grievance', 'Complaints')]

def statements(items, c=''):
    return f'<section class="checks {c}"><div class="wrap"><ul>' + ''.join(f'<li><h2>{h}</h2><p>{p}</p></li>' for h, p in items) + '</ul></div></section>'

def close(h, sub='', href='start.html', label='Get early access', tone=''):
    """The end of a page. The photograph of the empty chair closes only the landing page; others close in colour."""
    if IS_PRIVATE: sub = 'Rolish is in private testing with a few invited people. It opens to everyone later.'
    more = ('trust.html', 'How we work')
    door = f'<div class="cta"><a class="btn {"ink" if tone == "mar" else "mar"}" href="start.html">About private testing</a><a class="btn line" href="{SIGN_IN}">Invited? Sign in</a></div>'
    words = f'<div class="wrap"><h2 class="big">{h}</h2><p class="lede">{sub}</p>{door if IS_PRIVATE else act(label, href, *more, kind="ink" if tone == "mar" else "mar")}</div>'
    return f'<section class="end {tone}">{words}</section>' if tone else f'<section class="next">{photo("next", 1920, 1072, 800)}{words}</section>'

# The app's job card: title, company, pay, one verdict, one reason.
def job(title, where, pay, verdict, reason, letter, tone, extra='', good=True, press=''):
    return f'''<div class="jc"{extra}><span class="mark m{tone}" aria-hidden="true">{letter}</span><div class="jc-t"><h3>{f'<button type="button" aria-pressed="false" data-idea="{press}">{title}</button>' if press else title}</h3><p>{where}</p></div><p class="jc-pay"><b>{pay}</b> a year</p><span class="fit{"" if good else " ok"}">{verdict}</span><p class="jc-why">{ic("check")}<span>{reason}</span></p></div>'''

# Everything a product example shows must be something the app does today. See docs/DECISIONS.md.
# ------------------------------------------------------------------ candidates
def ref(n): return f'<a class="ref" href="#src{n}" aria-label="Source {n}">{n}</a>'
def source(n, where, words): return f'<p class="source" id="src{n}"><b>{n}</b><span><strong>{where}</strong> {words}</span></p>'
SHEET = f'''<section class="sheet" id="how"><div class="wrap">
  <h2 class="sheet-h">This is the page.</h2>
  <article class="paper" aria-label="A sample case study">
    <header><span>{logo('L', 1)}<span><b>Product Manager, Payments</b>Lumen Pay, Bengaluru</span></span><span class="by"><b>Aarav Mehta</b>for Priya Nair, Head of Product</span></header>
    <h3 class="paper-h">Retry a failed autopay on salary day, not the next morning.</h3>
    <div class="cols">
      <div><h4>What I noticed</h4><p>This role owns how Lumen Pay retries failed autopay for small merchants.{ref(1)}</p>{source(1, 'Their job post', '“You will own how we retry failed monthly payments for small merchants.”')}</div>
      <div><h4>What I would do first</h4><p>When the account was short, wait for the payer’s usual salary day. Test it on one group of merchants for two weeks.</p><p class="source plain"><span><strong>Your idea</strong> Every word is yours to change.</span></p></div>
      <div><h4>What I have done before</h4><p>At Kite Lending I cut failed monthly payments from 18% to 12%.{ref(2)}</p>{source(2, 'Your profile', '“Cut failed monthly payments from 18% to 12%.”')}</div>
    </div>
  </article>
  <div class="sheet-f"><p class="lede">Rolish writes it from your profile, the job post and the company’s own website. It goes out with a short email and a resume cut for the role.</p><p class="made-up">A sample. Aarav, Priya and the companies are made up.</p></div>
</div></section>'''

CLAIMS = [('Runs payments growth at Kite Lending', 'Your profile', 'Current job', True), ('Cut failed payments from 18% to 12%', 'Your profile', 'Kite Lending, second line', True), ('Schools are their next autopay launch', 'Lumen Pay’s website', 'About page', True), ('Led a team of 40', 'Nowhere in your profile', 'Taken out of the draft', False)]
RECEIPTS = f'''<section class="receipts"><div class="wrap">
  <div class="stack"><h2 class="big">No source, no claim.</h2><p class="lede">Hiring managers can smell a made-up line. So each fact in your pitch keeps a note of where it came from, and a fact about you with no source is taken out.</p></div>
  <ul>{''.join(f'<li class="{"" if ok else "gone"}" data-in><span class="claim"><{"span" if ok else "s"}>{words}</{"span" if ok else "s"}></span><span class="from">{ic("check" if ok else "x")}<span><b>{where}</b>{line}</span></span></li>' for words, where, line, ok in CLAIMS)}</ul>
</div></section>'''

SEND = f'''<section class="send" id="send"><div class="wrap">
  <div class="stack"><h2>Nothing leaves<br>until you press send.</h2><p class="lede">It goes from your own Gmail to the people you chose. Try it: this one is only a sample.</p></div>
  <div class="stage" id="stage">
    <div class="ui compose" role="group" aria-label="A sample pitch email">
      <dl><dt>From</dt><dd>Aarav Mehta, your Gmail</dd><dt>To</dt><dd><b>Priya Nair</b> Head of Product, Lumen Pay</dd></dl>
      <div class="mail"><h3>An idea for your failed autopay</h3>
        <p>Hi Priya,</p><p>At Kite Lending I cut failed monthly payments from 18% to 12%.<sup>1</sup> Your post says this role owns the same problem for small merchants.<sup>2</sup></p>
        <p>I would change one thing first: retry on salary day. The page is attached. Could we talk for 20 minutes?</p><p>Aarav</p></div>
      <div class="ui-f"><small id="goS">2 of 2 facts have a source</small><button class="ubtn js-only" type="button" id="go">Send email</button></div>
    </div>
    <svg class="flight" aria-hidden="true"><path class="ghost"/><path class="trail"/><g class="leaf"><path class="half a"/><path class="half b"/><g class="print"><path class="hd" d="M-36-44H22M-36-34H34M-36-24H8"/><path class="tx" d="M-36-6H-16M-36 2H-14M-36 10H-18M-10-6H10M-10 2H12M-10 10H8M16-6H36M16 2H34M16 10H36M-36 40H-16M-10 40H10M16 40H36"/></g></g></svg>
    <ol class="after">
      <li><b>Sent</b><span>Monday, 9:10 am</span></li>
      <li><b>Your page was opened</b><span>Monday, 4:32 pm. Rolish counts visits, not who made them.</span></li>
      <li class="reply"><b>Priya replied</b><span class="ui">“Thanks, Aarav. I read the page. Can we talk on Thursday at 3?”</span></li>
    </ol>
    <p class="say-it" role="status" id="sendSaid"></p>
  </div>
</div></section>'''

# title, where, pay, highest pay, verdict, one reason, letter, tone. Verdicts read as in the app.
ROLES = [
 ('Product Manager, Payments', '<b>Lumen Pay</b>&nbsp;· Bengaluru&nbsp;· 2d ago', '₹38 to 46 lakh', 46, '<b>95</b> Strong fit', 'Mentions 5 of your skills, payments and pricing first', 'L', 1, True),
 ('Product Manager, Growth', '<b>Opal Cloud</b>&nbsp;· Bengaluru&nbsp;· 1d ago', '₹42 to 52 lakh', 52, '<b>85</b> Strong fit', 'Mentions 3 of your skills, SQL and experiments first', 'O', 2, True),
 ('Senior PM, Marketplace', '<b>Rivet Freight</b>&nbsp;· Hyderabad&nbsp;· 5d ago', '₹32 to 40 lakh', 40, '<b>72</b> Good fit', 'Series A, a stage you prefer', 'R', 3, False),
]
FLOOR = 42
# What a page for each of these roles could open with.
IDEAS = {'L': ('Lumen Pay', 'Retry a failed autopay on salary day.', 'Your 18% to 12% at Kite Lending backs it.'),
 'O': ('Opal Cloud', 'Start the trial when the first file is shared, not at sign-up.', 'Running payments growth at Kite Lending backs it.'),
 'R': ('Rivet Freight', 'Pay the driver on the day the load is delivered.', 'Running payments growth at Kite Lending backs it.')}
def role_card(r): return job(r[0], r[1], r[2], r[4], r[5], r[6], r[7], f' data-hi="{r[3]}"', r[8], r[6])
MATCH = f'''<section class="match"><div class="wrap">
  <div class="match-t"><h2>Find the few worth a page.</h2><p class="lede">Rolish reads companies’ public job boards and holds every open role against your profile. Press one to see the idea it could lead to.</p>
    <div class="floor"><label for="floor">Minimum fixed pay</label><output id="floorV" for="floor">₹{FLOOR} lakh</output><input type="range" id="floor" min="28" max="54" step="1" value="{FLOOR}"><small>Only you ever see this number.</small></div></div>
  <div class="ideas" id="ideas" aria-live="polite">{''.join(f'<div class="idea{" on" if k == "L" else ""}" data-for="{k}"><p>Your page could start here</p><h3>{idea}</h3><p>{why}{" <a href=#how>Read it in full</a>" if k == "L" else ""}</p></div>' for k, (who, idea, why) in IDEAS.items())}</div>
  <div class="deck"><div class="jobs" id="jobs">{''.join(role_card(r) for r in ROLES if r[3] >= FLOOR)}</div>
    <div class="aside" id="outBox"><h3>Set aside <span id="outN" aria-live="polite">1</span></h3><p>Pays less than your minimum. Still there if you want it.</p><div class="jobs" id="aside">{''.join(role_card(r) for r in ROLES if r[3] < FLOOR)}</div></div></div>
</div></section>'''

def cite(*n): return ''.join(f'<sup>{i}</sup>' for i in n)
PREP = f'''<section class="ready" id="prepare">{photo('prep', 1920, 1072, 1069)}<div class="wrap">
  <div class="ready-h"><h2>Walk in knowing<br>what they’ll ask.</h2><p class="lede">Rolish reads up on the company, puts a source beside each fact, and writes the questions you are likely to get from your own resume.</p></div>
  <div class="ui prep" id="prep">
    <div class="tabs" role="tablist" aria-label="Parts of a sample preparation"><button type="button" role="tab" id="t-q" aria-controls="p-q">They may ask</button><button type="button" role="tab" id="t-co" aria-controls="p-co">The company</button><button type="button" role="tab" id="t-ask" aria-controls="p-ask">You could ask</button></div>
    <div class="panes">
      <div class="pane" role="tabpanel" id="p-q" aria-labelledby="t-q">
        <h3>“You cut failed payments from 18% to 12%. How much of that was your change, and how do you know?”</h3>
        <p class="basis">From your resume: “Cut failed monthly payments from 18% to 12%”</p>
        <dl><dt>How to answer</dt><dd>Say what you changed, what else moved in the same weeks, and how you told the two apart.</dd><dt>The trap</dt><dd>Taking credit for the whole drop.</dd></dl>
      </div>
      <div class="pane" role="tabpanel" id="p-co" aria-labelledby="t-co">
        <h3>Autopay for schools comes next, and it depends on fewer failed payments.{cite(1)}</h3>
        <p class="basis">What the company says about itself</p>
        <dl><dt>Reported</dt><dd>Most revenue comes from settlement fees paid by small merchants.{cite(2)}</dd><dt>Sources</dt><dd>1 Company blog. 2 Annual filing.</dd></dl>
      </div>
      <div class="pane" role="tabpanel" id="p-ask" aria-labelledby="t-ask">
        <h3>“Autopay for schools depends on fewer failed payments. Who owns that number today?”</h3>
        <p class="basis">For the hiring manager, from what the company says</p>
        <dl><dt>Good sign</dt><dd>They name one person and the current figure.</dd><dt>Warning sign</dt><dd>Three teams, and nobody is sure.</dd></dl>
      </div>
    </div>
  </div>
</div></section>'''

ASK = '''<section class="ask"><div class="wrap">
  <div class="two"><h2>Know what<br>to ask for.</h2><p class="lede">Put your offer beside what similar open roles state. Rolish drafts the message, and you send it.</p></div>
  <output class="huge" id="askV" for="ask">₹41 lakh</output>
  <div class="scale"><label for="ask">Your ask for fixed pay. Move it.</label><input type="range" id="ask" min="36" max="50" step="0.5" value="41"><div class="marks" aria-hidden="true"><i></i><span>₹36 lakh offered</span><span>Similar roles: ₹37 to 44 lakh</span></div></div>
  <div class="ask-b"><p id="askS">₹5 lakh above the offer, and inside what similar roles state.</p><p class="draft-line" id="counter">“I would like to ask for fixed pay of ₹41 lakh and a joining bonus of ₹2 lakh to cover my notice buy-out.”</p></div>
</div></section>'''

NEVER = f'''<section class="never"><div class="wrap">
  <h2 class="big">Never.</h2>
  <ul><li>Show a hiring team what you earn, or the least you would take.</li><li>Sign in to your LinkedIn or WhatsApp.</li><li>Post about your job search, or let hiring teams search for you.</li><li>Sell a referral.</li></ul>
  <a class="tlink" href="trust.html">What we do, and what stays with you{ic('right')}</a>
</div></section>'''

FAQ = [
 ('What access to my Gmail does Rolish need?', 'Two permissions: to send, and to read. Google offers nothing narrower for reading replies, so its screen will say that Rolish can read all your email. Rolish opens only the conversations it started for you. You can disconnect at any time, and that deletes the replies we read.'),
 ('Will my current employer find out?', 'Rolish writes only to the people you approve, about jobs you chose. It never posts anything publicly, and hiring teams cannot search for candidates. They see you only when you send them a pitch or apply.'),
 ('Is this AI spam?', 'No. AI writes the draft from your profile, the job post and public pages about the company, and a second check removes claims about you that your profile does not back. You read it and send it. Through Rolish, one address gets at most one new pitch a week, whoever is sending.'),
 ('How does Rolish know who to write to?', 'It uses the name or address in the job post, or a careers address printed on the company’s own website. If it finds nobody, it tells you who to look for at a company of that size, and you add them. It never makes up a name, and it shows where each address came from.'),
 ('Who sees what I earn?', 'Only you. What you earn now and the least you would accept are never shown to a hiring team and never given to an AI model.'),
]
FAQS = f'''<section class="faq-s" id="faq"><div class="wrap"><h2>Fair<br>questions.</h2><div class="faq">{''.join(f'<details{" open" if i == 0 else ""}><summary>{q}</summary><p>{a}</p></details>' for i, (q, a) in enumerate(FAQ))}</div></div></section>'''

page('index.html', 'Rolish · Stop applying. Start pitching.',
     'Rolish finds roles that fit you and writes a one-page idea for each team, with every claim traced to your profile. You read it, choose who gets it, and send it from your own Gmail.',
f'''<div class="opening">
<section class="hero">{photo('read', 1920, 1072, 1071, eager=True, cap='The hiring manager,<br>reading yours')}<div class="wrap">
  <p class="who">For people looking for work in India</p>
  <h1>Stop applying.<br>Start pitching.</h1>
  <p class="lede">Everyone sends a resume. Send one page with an idea for that team, backed by your own work. Rolish finds the role and writes it with you.</p>
  <div class="cta"><a class="btn mar" href="#how">Read the page</a>{'<a class="btn line" href="' + SIGN_IN + '">Invited? Sign in</a>' if IS_PRIVATE else '<a class="btn line" href="start.html">Get early access</a>'}</div>
  <p class="opens">{OPENS}</p>
</div></section>
{SHEET}
</div>
{RECEIPTS}
{SEND}
{MATCH}
{PREP}
{ASK}
{NEVER}
<section class="band"><a href="hiring.html"><span class="band-t"><span class="h">Hiring? Read the idea before the resume.</span><span class="go">For hiring teams{ic('right')}</span></span>{photo('one', 1920, 1072)}</a></section>
{FAQS}
''' + close('The next page<br>is yours.', 'Early access opens in small groups, for people looking for work in India.'))

# ------------------------------------------------------------------ hiring
page('hiring.html', 'Rolish for hiring teams · Read ideas, not resumes',
     'Post a role. Candidates answer with a short email and a one-page idea for the work. You see how they think before you spend a minute on a call.',
f'''<section class="grid-hero"><div class="wrap"><h1>Read ideas,<br>not resumes.</h1><div><p class="lede">Post a role. Each candidate answers with one page on how they would do the work. You see how they think before you spend a minute on a call.</p>
  {act('Ask for hiring access', 'start.html?as=hiring', '#role', 'Write a sample role')}</div></div>{photo('one', 1920, 1072, eager=True)}</section>

<section class="applicant"><div class="wrap">
  <div class="two"><h2>The idea<br>comes first.</h2><p class="lede">This is how an applicant opens. Their idea for your work is on top, then what they have done. The resume waits its turn.</p></div>
  <div class="ui app">
    <div class="app-h">{ini('Sana Iyer', 3, 'xl')}<div><h3>Sana Iyer</h3><p>Product Manager, Payments · Bengaluru</p></div><span class="chip a">New</span></div>
    <div class="app-g"><div>
      <p class="q">A flat fee for small payments, so small shops stop paying the most.</p>
      <h4>What I would do first</h4><p>Try a flat fee in place of a percentage, for new sign-ups only, and watch the margin by merchant size for four weeks.</p>
      <h4>What I have done before</h4><p>Ran the pricing test that moved annual plans from 18% to 27% of new sign-ups.</p>
      <p class="under-line">Everything Sana chose to share: case study, email, resume. Rolish shows you nothing else about them.</p></div>
      <div class="acts" role="group" aria-label="What you can do next">{''.join(f'<button type="button" class="ubtn o" data-say="{w}" aria-pressed="{"true" if i == 0 else "false"}">{l}</button>' for i, (l, w) in enumerate([('Plan interview', 'Offer Sana up to five times. They pick one, and it is booked.'), ('Reply', 'Write to Sana in Rolish. Private notes stay with your team.'), ('Make an offer', 'Send the pay and the terms in figures. Sana can accept, ask or decline.')]))}<p id="actSay" role="status">Offer Sana up to five times. They pick one, and it is booked.</p></div></div>
  </div>
  <p class="made-up">A sample. Sana is made up.</p>
</div></section>

<section class="write-role" id="role"><div class="wrap">
  <h2>Say who you need.</h2>
  <div id="say"><p class="say">I need a <select data-d="who" aria-label="Role"><option>Product Designer</option><option>Product Manager</option><option>Backend Engineer</option><option>Content Writer</option></select> <select data-d="type" aria-label="Kind of work"><option>full time</option><option>on contract for 3 months</option><option>for a one-off project</option></select>, <select data-d="place" aria-label="Place"><option>remote in India</option><option>on site in Bengaluru</option><option>hybrid in Bengaluru</option></select>, with <select data-d="years" aria-label="Experience"><option>3 to 6 years</option><option>1 to 3 years</option><option>6 to 10 years</option></select> behind them. We can pay <span class="blank" data-d="pay" data-max="40" role="textbox" aria-label="Pay for a year" contenteditable="true" spellcheck="false">₹18 to 22 lakh</span>. The work is to <span class="blank" data-d="problem" data-max="90" role="textbox" aria-label="The work, in a line" contenteditable="true" spellcheck="false">make refunds simple</span></p></div>
  <div class="posted"><p class="posted-l">What candidates see</p>
  <div class="jc big"><span class="mark m1" aria-hidden="true">L</span><div class="jc-t"><h3 data-pv="who">Product Designer</h3><p><b>Lumen Pay</b>&nbsp;· <span data-pv="place">Remote in India</span>&nbsp;· Today</p></div><p class="jc-pay"><b data-pv="pay">₹18 to 22 lakh</b> a year</p><span class="fit ok" data-pv="type">Full time</span><p class="jc-why">{ic('check')}<span><span data-pv="problem">Make refunds simple</span>. <span data-pv="years">3 to 6 years</span> of experience.</span></p></div></div>
  <p class="made-up">A sample. The real form asks for the same things, skills and a description.</p>
</div></section>

<section class="moves"><div class="wrap">
  <div class="two"><h2>Decide once.<br>They hear at once.</h2><p class="lede">Nobody should have to guess. Move someone forward, or decide not to, and Rolish tells them in plain, neutral words.</p></div>
  <div class="tell"><div class="stages" role="group" aria-label="Stage of a sample application">{''.join(f'<button type="button" data-say="{s}" aria-pressed="{"true" if i == 0 else "false"}">{l}</button>' for i, (l, s) in enumerate([('Shortlisted', 'The hiring team shortlisted your application.'), ('Interview', 'The hiring team would like to interview you. Pick a time that suits you.'), ('Offer', 'You have an offer. See the pay and the terms, then accept, ask or decline.'), ('Not moving forward', 'The hiring team is not moving forward with your application.')]))}</div>
    <p class="hears"><small>What Dev reads</small><span id="hears" aria-live="polite">“The hiring team shortlisted your application.”</span></p></div>
</div></section>

{statements([('We check that you work there.', 'With a code to your work email, for everyone who posts a role or reads an application. Again every 90 days.'), ('A person reviews your company.', 'Before it can receive a single application.'), ('We do not vouch for candidates.', 'We do not check identity or past employers. Do that yourself, as you would anywhere.')])}
''' + close('Post the role.<br>Meet the ideas.', 'Free to post during early access.', 'start.html?as=hiring', 'Ask for hiring access', tone='mar'),
     cta='start.html?as=hiring', cta_label='Ask for access')

# ------------------------------------------------------------------ insiders
page('insiders.html', 'Rolish Insiders · Ask someone who works there',
     'Insider sessions are not open yet. When they are, you will be able to book time with someone who works at the company, with their work email checked. Referrals are never sold.',
f'''<section class="talk">{photo('insider', 1920, 1072, 800, eager=True)}<div class="wrap"><h1>Ask someone<br>who works there.</h1>
  <div><p class="lede"><b>Not open yet.</b> When it is, you will book 20 or 45 minutes with someone at the company. You pay for their time, never for a referral.</p>
  {'<div class="cta"><a class="btn mar" href="index.html">See what is open today</a></div>' if IS_PRIVATE else act('Tell me when it opens', 'start.html', 'start.html?as=insider', 'Become an insider')}</div></div></section>
''')

# ------------------------------------------------------------------ trust
SIGNS = {'': 'M8 50H90M56 16l34 34-34 34', 'mar': 'M32 12V88M68 12V88', 'ink': 'M16 16l68 68M84 16L16 84'}
LINES = [
 ('It does the legwork.', 'So that you do not have to.', '', [
  ('Reads the job boards', 'Rolish holds every open role on companies’ public job boards against your profile. Roles below your minimum pay are set aside, where you can still see them.'),
  ('Writes the first draft', 'Only from the profile you confirmed, the job post and public pages. It shows the source of each claim. A claim about you that it cannot back is removed.'),
  ('Studies the company', 'For your interview preparation, with a source beside each fact.'),
  ('Watches for a reply', 'A reply stops every follow-up. Rolish counts visits to your page, never who made them, and puts no tracking in the email.'),
  ('Checks the hiring team', 'The work email of everyone who posts a role or reads an application, again every 90 days. A person at Rolish reviews each company before it can receive applications. We do <b>not</b> check a candidate’s identity or past employers: hiring teams should do that themselves.')]),
 ('It waits for you.', 'Nothing below happens without your press.', 'mar', [
  ('Every email', 'It goes from your own Gmail, with the case study and resume attached. You choose who gets it and approve each one, follow-ups too.'),
  ('Every LinkedIn message', 'Rolish writes it, copies it and opens LinkedIn. You send it.'),
  ('Every WhatsApp message', 'Rolish opens WhatsApp with the message filled in, to a number you type. The number stays in your browser.'),
  ('Every change you make', 'Lines you edit are marked “not checked” until you ask for a check. You can go back to any earlier version.')]),
 ('It never does this.', 'Not even if it would work.', 'ink', [
  ('Sign in as you', 'Not to LinkedIn and not to WhatsApp. That gets accounts restricted.'),
  ('Show what you earn', 'What you earn and the least you would accept are never shown to a hiring team, and never given to an AI model.'),
  ('Speak in your voice', 'Rolish can play the voice intro you recorded, if you add it. It never makes speech in your voice.'),
  ('Flood an inbox', 'Through Rolish, one address gets at most one new pitch a week, whoever is sending.'),
  ('Sell a referral', 'It shows who you already know at a company. That is all.')]),
]
page('trust.html', 'How Rolish works · What we automate and what we never do',
     'Email goes out after you approve it. LinkedIn and WhatsApp messages are sent by you. Claims in a pitch are traced to your profile, and your pay is never shown to a hiring team.',
f'''<section class="type-hero"><div class="wrap"><h1>It works for you.<br>Never without you.</h1><p class="lede">Careless automation gets job seekers blocked, ignored or embarrassed. These are the lines we drew.</p>
  <div class="ui approve" id="approve" role="group" aria-label="A sample: approving a pitch"><p role="status"><b>To Priya Nair</b><span>You approve the words exactly as written. Nothing is sent until you press Send.</span></p><button class="ubtn js-only" type="button">Approve this pitch</button></div></div></section>
{''.join(f"""<section class="lines {c}"><div class="wrap"><div><svg class="sign" viewBox="0 0 100 100" aria-hidden="true"><path d="{SIGNS[c]}"/></svg><h2>{h}</h2><p class="lede">{p}</p></div><div class="faq">{''.join(f'<details{" id=teams" if "hiring team" in q else ""}{" open" if i == 0 else ""}><summary>{q}</summary><p>{a}</p></details>' for i, (q, a) in enumerate(rows))}</div></div></section>""" for h, p, c, rows in LINES)}
''' + close('Read every word.<br>Then press send.', 'Join the list. We write to you when your group opens.', tone='ind'))

# ------------------------------------------------------------------ pricing
page('pricing.html', 'Rolish pricing',
     f'Rolish is free for candidates and hiring teams during {STAGE}.',
f'''<section class="zero"><div class="wrap"><p class="nil" aria-hidden="true">₹0</p><div><h1>Free during {STAGE}.</h1><p class="lede">For candidates and for hiring teams. There are no paid plans.</p>{act(kind='ink')}</div></div></section>

{statements([('Candidates get all of it.', 'Matched roles, a case study and resume for each pitch, sending from your Gmail, reply tracking, interview preparation and help with an offer. Each day: up to 10 pitch drafts, 20 emails and 5 interview preparations.'), ('So do hiring teams.', 'Post roles, read pitches, message candidates, book interviews and send offers. Up to 20 new roles a day.')])}
''' + close('Nothing to pay.<br>One page to send.', 'Join the list. We write to you when your group opens.', tone='ind'), top='marigold')

# ------------------------------------------------------------------ start
FIRST = [('Upload your resume', 'Check what Rolish read from it'), ('Say what you want', 'Role, place, company stage and minimum pay'), ('Pick a role and read your first pitch', 'Edit it, skip it or send it')]
STEPS = f'''<ol class="steps" id="steps">{''.join(f'<li><b>{a}</b><span>{b}</span></li>' for a, b in FIRST)}</ol>'''
if IS_PRIVATE:
    page('start.html', 'Rolish is in private testing', 'Rolish is in private testing. It opens to everyone later.',
f'''<section class="next door in">{photo('door', 1920, 1072, 898, eager=True)}<div class="wrap">
    <h1 class="big">Invited?<br>Come in.</h1>
    <p class="lede">Sign in with the email address you were invited at. We send a code to it, and there is no password.</p>
    <div class="cta"><a class="btn mar" href="{SIGN_IN}">Sign in</a><a class="btn line" href="#testing">What is private testing?</a></div>
</div></section>
<div id="testing">{statements([('It is by invitation.', 'A few people we have invited are using Rolish before it opens to everyone.'), ('What you send is real.', 'An email goes from your own Gmail to a real person. Nothing goes until you have read it, approved it and pressed Send.'), ('It is free.', 'For candidates and for hiring teams. There are no paid plans.')])}</div>
<section class="inside"><div class="wrap"><div><h2>Your first<br>visit.</h2></div>{STEPS}</div></section>
<section class="end ind"><div class="wrap"><h2 class="big">No invitation yet?</h2><p class="lede">There is no list to join today, and this website does not ask for your name or email. When sign-ups open, they open on this page.</p><div class="cta"><a class="btn mar" href="index.html">See how Rolish works</a></div></div></section>
''')
else:
    page('start.html', 'Get early access to Rolish',
     'Join Rolish early access as a candidate, a hiring team or an insider.',
f'''<section class="join two-up"><div class="wrap">
  <div>
    <h1 id="joinH">Get early access.</h1>
    <p class="lede" id="joinL">We are opening Rolish in small groups. Tell us who you are and we will write to you when your group opens.</p>
    <form class="form" id="join" action="{API}/api/waitlist" method="post" data-post>
      <div class="field"><span class="lab" id="asL">I am</span><div class="pick" role="radiogroup" aria-labelledby="asL">
        <span><input type="radio" name="as" id="as-candidate" value="candidate" checked><label for="as-candidate">Job seeker</label></span>
        <span><input type="radio" name="as" id="as-hiring" value="hiring"><label for="as-hiring">Hiring</label></span>
        <span><input type="radio" name="as" id="as-insider" value="insider"><label for="as-insider">Insider</label></span></div></div>
      <div class="pair"><div class="field"><label for="name">Full name</label><input id="name" name="name" autocomplete="name" minlength="2" maxlength="120" required aria-describedby="nameE"><div class="err" id="nameE">Enter your name.</div></div>
      <div class="field"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" inputmode="email" maxlength="320" required aria-describedby="emailE"><div class="err" id="emailE">Enter an email like name@company.com.</div></div></div>
      <div class="field"><label for="role"><span id="roleL">Role you want next, or your company</span> (optional)</label><input id="role" name="role" maxlength="120"></div>
      {TRAP}
      <input type="hidden" name="notice" value="{NOTICE_VERSION}">
      {notice_block()}
      <div class="field"><label class="tick"><input type="checkbox" name="agree" value="yes" required aria-describedby="agreeE"><span>{esc(AGREE)}</span></label><div class="err" id="agreeE">Tick the box to join.</div></div>
      <p class="problem" id="problem" role="alert" hidden></p>
      <button class="btn ink" type="submit" id="joinB"><span>Join early access</span></button>
    </form>
    {sent_block('Look for our email to <b id="sentTo"></b>, open the link in it and press the button there. You are not on the list until you do, and we delete the request after 2 days.')}
  </div>
  <aside class="yours"><p class="yours-n" aria-hidden="true"><small>This page is for</small><span id="yourName">you</span></p><h2>Once you are in</h2>{STEPS}</aside>
</div></section>
''', top='light')
# ------------------------------------------------------------------ leave
# Nothing to leave while there is no list: no page, and none left over from before.
if IS_PRIVATE:
    remove('leave.html')
else:
    page('leave.html', 'Leave the Rolish early-access list',
     'Leave the early-access list and have your details deleted.',
f'''<section class="join"><div class="wrap"><div>
    <h1>Leave the list.</h1>
    <p class="lede">Every email from us has a link for this. If you cannot find one, give your address here and we will send you a new one. Pressing the button on the page it opens deletes your entry.</p>
    <form class="form" id="leave" action="{API}/api/waitlist/leave" method="post" data-post>
      <div class="field"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" inputmode="email" maxlength="320" required aria-describedby="emailE"><div class="err" id="emailE">Enter an email like name@company.com.</div></div>
      {TRAP}
      <p class="problem" id="problem" role="alert" hidden></p>
      <button class="btn ink" type="submit"><span>Send me the link</span></button>
    </form>
    {sent_block('If <b id="sentTo"></b> is on the list, a link is on its way to it. Your entry is deleted when you open the link and press the button there.')}
</div></div></section>
''', top='light')
# ------------------------------------------------------------------ policy drafts
# site/policies/*.md hold the words, docs/LEGAL_NOTES.md what is still open. Until a lawyer has
# approved them they are built only on a developer's machine, and no page links to them.
# In the .md files: "> " is the plain summary of a section, and [[words with a {setting}]] are left
# out, whole, while that setting is missing.
def settle(words):
    def keep(m):
        keys = re.findall(r'\{(\w+)\}', m[1])
        return m[1] if all(POLICY[key] for key in keys) else ''
    words = re.sub(r'\[\[(.+?)\]\]', keep, words, flags=re.S)
    words = re.sub(r'\{(\w+)\}', lambda m: POLICY[m[1]] or sys.exit(f'{m[0]} must stand inside [[ ]] in site/policies'), words)
    return '\n'.join(line.rstrip() for line in words.split('\n') if line.strip() not in ('', '-') or not line)

def inline(words):
    words = re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', esc(words, quote=False))
    return re.sub(r'\[([^\]]+)\]\((https://[^)\s]+|[a-z]+\.html)\)', r'<a href="\2">\1</a>', words)

def policy(name, label):
    with open(os.path.join(HERE, 'policies', name + '.md'), encoding='utf-8') as f:
        blocks = [block.strip() for block in settle(f.read()).split('\n\n') if block.strip()]
    title, heads, parts, intro = blocks[0].removeprefix('# '), [], [], []
    for block in blocks[1:]:
        into = parts if heads else intro
        if block.startswith('## '):
            heads.append(block[3:]); parts.append(f'{"</section>" if len(heads) > 1 else ""}<section id="s{len(heads)}"><h2>{inline(block[3:])}</h2>')
        elif block.startswith('> '): into.append(f'<p class="short">{inline(block[2:])}</p>')
        elif block.startswith('- '): into.append('<ul>' + ''.join(f'<li>{inline(line[2:])}</li>' for line in block.split('\n')) + '</ul>')
        else: into.append(f'<p>{inline(block)}</p>')
    toc = ''.join(f'<li><a href="#s{i}">{inline(h)}</a></li>' for i, h in enumerate(heads, 1))
    others = ''.join(f'<a href="{n}.html"{" aria-current=page" if n == name else ""}>{l}</a>' for n, l in POLICY_PAGES)
    page(name + '.html', f'{title} · Rolish', f'The Rolish {title.lower()}, with a plain summary of each part.', f'''<section class="policy-h"><div class="wrap"><nav class="kin" aria-label="Legal pages">{others}</nav><h1>{esc(title)}</h1>{"".join(intro)}</div></section>
<div class="policy"><div class="wrap"><nav class="toc" aria-label="On this page"><details open><summary>On this page</summary><ol>{toc}</ol></details></nav>
<div class="law">{"".join(parts)}</section></div></div></div>
''', head='' if IS_FINAL else '<meta name="robots" content="noindex, nofollow">', is_public=IS_FINAL, top='marigold')

for name, label in POLICY_PAGES:
    if IS_FINAL or IS_LOCAL: policy(name, label)
    else: remove(name + '.html')
# ------------------------------------------------------------------ wrong address, search engines
page('404.html', 'Page not found · Rolish', 'There is no page at this address.', f'''<section class="next door">{photo('next', 1920, 1072, 800, eager=True)}<div class="wrap">
    <h1 class="big">Nothing on<br>this page.</h1>
    <p class="lede">The address may be mistyped, or the page may have moved.</p>
    <div class="cta"><a class="btn mar" href="index.html">I am looking for work</a><a class="btn line" href="hiring.html">I am hiring</a></div>
</div></section>
''', head='<meta name="robots" content="noindex">', is_public=False)

PUBLIC = ['', *(name for name, _ in NAV[1:]), 'start.html', *([name + '.html' for name, _ in POLICY_PAGES] if IS_FINAL else [])]
if SITE:
    write('robots.txt', f'User-agent: *\nAllow: /\n\nSitemap: {SITE}/sitemap.xml\n')
    write('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
          + ''.join(f'  <url><loc>{esc(SITE)}/{name}</loc></url>\n' for name in PUBLIC) + '</urlset>\n')
else:
    remove('robots.txt'); remove('sitemap.xml')
print('built', [f for f in sorted(os.listdir(OUT)) if f.endswith('.html')])
