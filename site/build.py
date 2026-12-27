#!/usr/bin/env python3
"""Builds the static public site. Run: python3 site/build.py  (writes the .html files next to it)

With nothing set it makes the pages for a developer's machine: the committed ones. For any other
place set these, and give the app the same values (SITE_URL is the address the site is served at):

  ROLISH_APP_URL         where the app is, for the early-access form
  COMPANY_LEGAL_NAME     printed in the notice beside the form
  PRIVACY_CONTACT_EMAIL  printed in the notice and the footer; a mailbox somebody reads
  SITE_URL               where the site itself is served; adds canonical links, the picture shown
                         when a link is shared, robots.txt and sitemap.xml
  ROLISH_SITE_OUT        a folder to write the whole site to, instead of here

With an app that is not on this machine and either the name or the mailbox missing, the site is
built for PRIVATE TESTING: it has no form, collects nothing and says that sign-ups open soon.

The app refuses a form whose notice is not word for word the one it would print itself.
"""
import hashlib, html as html_escape, json, os, re, shutil
HERE = os.path.dirname(os.path.abspath(__file__))
API = (os.environ.get('ROLISH_APP_URL') or 'http://localhost:3100').rstrip('/')
LEGAL_NAME = os.environ.get('COMPANY_LEGAL_NAME', '').strip()
CONTACT = os.environ.get('PRIVACY_CONTACT_EMAIL', '').strip()
SITE = os.environ.get('SITE_URL', '').strip().rstrip('/')
IS_LOCAL = re.match(r'http://(localhost|127\.0\.0\.1)(:\d+)?$', API) is not None
IS_PRIVATE = not IS_LOCAL and not (LEGAL_NAME and CONTACT)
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
def fill(words):
    return (words.replace('{legalName}', LEGAL_NAME or '[company’s legal name: not set]')
                 .replace('{contact}', CONTACT or '[contact address: not set]'))
ITEMS = [(heading, fill(words)) for heading, words in NOTICE['items']]
AGREE = fill(NOTICE['agree'])
NOTICE_VERSION = NOTICE['version'] + '.' + hashlib.sha256(
    '\n'.join([part for item in ITEMS for part in item] + [AGREE]).encode('utf-8')).hexdigest()[:12]

def notice_block():
    rows = ''.join(f'<dt>{esc(heading)}</dt><dd>{esc(words)}</dd>' for heading, words in ITEMS)
    draft = '<p class="fine">Draft wording. A lawyer has not reviewed it yet.</p>' if NOTICE['version'].startswith('draft') else ''
    return f'<section class="notice" aria-labelledby="noticeH"><h2 id="noticeH">{esc(NOTICE["title"])}</h2><dl>{rows}</dl>{draft}</section>'

# A field people do not see. A program that fills in every field gives itself away.
TRAP = '<div class="trap" aria-hidden="true"><label>Leave this empty <input name="website" tabindex="-1" autocomplete="off"></label></div>'

def sent_block(text):
    return f'''<div class="done" id="sent" hidden><span class="dot" aria-hidden="true"></span><h2 tabindex="-1">Check your email.</h2><p class="lede">{text}</p><p class="fine">Nothing after a few minutes? Look in spam, then ask for it again. One address gets at most three emails a day from this form.</p><p class="problem" id="againProblem" role="alert" hidden></p><div class="again"><button class="btn line" type="button" id="again">Send it again</button><button class="btn line" type="button" id="other">Use another address</button></div></div>'''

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
PLANE = '<svg class="plane" viewBox="0 0 40 40" aria-hidden="true"><path d="M3 17L37 3 24 37l-6-15z"/></svg>'

# The pictures are made, not photographs of anyone: nobody in them is a customer, and no page says so.
# Each comes in a wide and, where the phone needs its own crop, a tall one.
def photo(name, w, h, tall=None, eager=False, c=''):
    sizes = [1280, 1920] + ([2560] if name == 'read' else [])
    wide = ', '.join(f'img/{name}-{s}.webp {s}w' for s in sizes)
    small = f'<source media="(max-width: 760px)" srcset="img/{name}-tall-800.webp" width="800" height="{tall}">' if tall else ''
    load = 'fetchpriority="high"' if eager else 'loading="lazy" decoding="async"'
    return f'<picture class="photo {c}">{small}<img src="img/{name}-1280.webp" srcset="{wide}" sizes="100vw" width="{w}" height="{h}" alt="" {load}></picture>'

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
    leave = '' if IS_PRIVATE else '<a href="leave.html">Leave the list</a>'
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
    <nav class="links" id="links" aria-label="Main">{links}</nav>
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
      <div><h2>Rolish</h2><a href="trust.html">How we work</a><a href="insiders.html#become">Become an insider</a>{leave}{contact}</div>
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
OPENS = 'In private testing, by invitation. Sign-ups open soon.' if IS_PRIVATE else 'Opening in small groups, for people looking for work in India.'

def close(h='The next page<br>is yours.', sub='', href='start.html', label='Get early access'):
    if IS_PRIVATE: sub = 'Rolish is in private testing with a few invited people. Sign-ups open soon.'
    more = ('start.html', 'About private testing') if IS_PRIVATE else ('trust.html', 'How we work')
    return f'''<section class="next">{photo('next', 1920, 1072, 800)}<div class="wrap"><h2 class="big">{h}</h2><p class="lede">{sub}</p>{act(label, href, *more)}</div></section>'''

# Everything a product example shows must be something the app does today. See docs/DECISIONS.md.
# ------------------------------------------------------------------ candidates
def source(n, where, words): return f'<p class="source"><b>{n}</b><span><strong>{where}</strong> {words}</span></p>'
SHEET = f'''<section class="sheet" id="how"><div class="wrap">
  <article class="paper" aria-label="A sample case study">
    <header><span>{logo('L', 1)}<span><b>Product Manager, Payments</b>Lumen Pay, Bengaluru</span></span><span class="by"><b>Aarav Mehta</b>for Priya Nair, Head of Product</span></header>
    <h2>Retry a failed autopay on salary day, not the next morning.</h2>
    <div class="cols">
      <div><h3>What I noticed</h3><p>This role owns how Lumen Pay retries failed autopay for small merchants.<sup>1</sup></p>{source(1, 'Their job post', '“You will own how we retry failed mandates for small merchants.”')}</div>
      <div><h3>What I would do first</h3><p>Sort failures by reason. When the account was short, wait for the payer’s usual salary day. Test it on one group of merchants for two weeks.</p><p class="source plain"><span><strong>Your idea</strong> Every word is yours to change.</span></p></div>
      <div><h3>What I have done before</h3><p>At Kite Lending I cut failed mandates from 18% to 12%.<sup>2</sup></p>{source(2, 'Your profile', '“Cut failed UPI mandates from 18% to 12%.”')}</div>
    </div>
  </article>
  <div class="sheet-f">
    <h2>This is the page.</h2>
    <div><p class="lede">One idea, for one team. Rolish writes it from your profile, the job post and the company’s own website. It goes out with a short email and a resume cut for the role.</p>
    <p class="made-up">A sample. Aarav, Priya and the companies are made up.</p></div>
  </div>
</div></section>'''

CLAIMS = [('Runs payments growth at Kite Lending', 'Your profile', 'Current job', True), ('Cut failed mandates from 18% to 12%', 'Your profile', 'Kite Lending, second line', True), ('Schools are their next autopay launch', 'Lumen Pay’s website', 'About page', True), ('Led a team of 40', 'Nowhere in your profile', 'Taken out of the draft', False)]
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
        <p>Hi Priya,</p><p>At Kite Lending I cut failed mandates from 18% to 12%.<sup>1</sup> Your post says this role owns the same problem for small merchants.<sup>2</sup></p>
        <p>I would change one thing first: retry on salary day. The one-page case study is attached. Could we talk for 20 minutes?</p><p>Aarav</p></div>
      <div class="ui-f"><small>2 of 2 facts have a source</small><button class="ubtn" type="button" id="go">Send email</button></div>
    </div>
    <div class="flight" aria-hidden="true"><svg class="way" viewBox="0 0 400 300" preserveAspectRatio="none"><path class="ghost" d="M0 236C90 250 120 90 210 130S330 150 400 60"/></svg><svg class="way paint" viewBox="0 0 400 300" preserveAspectRatio="none"><path class="trail" d="M0 236C90 250 120 90 210 130S330 150 400 60"/></svg>{PLANE}</div>
    <ol class="after">
      <li><b>Sent</b><span>Monday, 9:10 am</span></li>
      <li><b>Your page was opened</b><span>Monday, 4:32 pm. Rolish counts visits, not who made them.</span></li>
      <li class="reply"><b>Priya replied</b><span class="ui">“Thanks, Aarav. I read the case study. Can we talk on Thursday at 3?”</span></li>
    </ol>
    <p class="say-it" role="status" id="sendSaid"></p>
  </div>
  <div class="trio">
    <p><b>No answer?</b> A follow-up to the next person is drafted. It waits for your yes, and a reply cancels it.</p>
    <p><b>On LinkedIn or WhatsApp?</b> Rolish gets the message ready. You send it from your own account.</p>
    <p><b>Not a mass mailer.</b> One address gets at most one new pitch a week through Rolish, whoever is sending.</p>
  </div>
</div></section>'''

# role, company, place, stage, pay, highest pay, letter, tone, why it matches, what is missing
ROLES = [
 ('Product Manager, Payments', 'Lumen Pay', 'Bengaluru', 'Series B', '₹38 to 46 lakh', 46, 'L', 1, ['The title is close to one you asked for.', 'Mentions 5 of your skills: SQL, Pricing, Payments, User research, Experiment design.', 'In Bengaluru, one of your places.', 'The posted pay reaches your minimum.'], 'it asks for A/B testing, which is not in your profile.'),
 ('Product Manager, Growth', 'Opal Cloud', 'Bengaluru', 'Large company', '₹42 to 52 lakh', 52, 'O', 2, ['The title is close to one you asked for.', 'Mentions 3 of your skills: SQL, Pricing, Experiment design.', 'In Bengaluru, one of your places.', 'The posted pay reaches your minimum.'], 'it is a large company, and you prefer Series A to C.'),
 ('Product Manager, Claims', 'Harbor Insure', 'Remote in India', 'Large company', '₹40 to 48 lakh', 48, 'H', 4, ['The title is close to one you asked for.', 'Mentions 2 of your skills: SQL, User research.', 'Remote, which you said is fine.', 'The posted pay reaches your minimum.'], 'insurance is not an industry you picked.'),
 ('Senior PM, Marketplace', 'Rivet Freight', 'Hyderabad', 'Series A', '₹32 to 40 lakh', 40, 'R', 3, ['One level above the role you asked for.', 'Mentions 3 of your skills: Pricing, SQL, User research.', 'Series A, a stage you prefer.', 'The posted pay reaches your minimum.'], 'it is in Hyderabad, which is not one of your places.'),
]
MATCH = f'''<section class="match"><div class="wrap">
  <div class="match-t"><h2>Find the few worth a page.</h2><p class="lede">Rolish reads companies’ public job boards and holds every open role against your profile. You see why each one fits, and what is missing.</p>
    <div class="floor"><label for="floor">Minimum fixed pay</label><output id="floorV" for="floor">₹28 lakh</output><input type="range" id="floor" min="20" max="56" step="1" value="28"><small id="outN" aria-live="polite">Only you ever see this number.</small></div></div>
  <div class="ui roles">{''.join(f"""<div class="role{' open' if i == 0 else ''}" data-hi="{r[5]}">
      <h3><button type="button" aria-expanded="true" aria-controls="why{i}">{logo(r[6], r[7])}<span><b>{r[0]}</b><span>{r[1]}&nbsp;· {r[2]}&nbsp;· {r[3]}</span></span><span class="pay">{r[4]}</span></button></h3>
      <div class="why" id="why{i}"><ul>{''.join(f"<li>{ic('check')}{w}</li>" for w in r[8])}<li class="miss">{ic('minus')}<span><b>Missing:</b> {r[9]}</span></li></ul></div>
    </div>""" for i, r in enumerate(ROLES))}</div>
</div></section>'''

def cite(*n): return ''.join(f'<sup>{i}</sup>' for i in n)
PREP = f'''<section class="ready" id="prepare">{photo('prep', 1920, 1072, 1069)}<div class="wrap">
  <div class="ready-h"><h2>Walk in knowing<br>what they’ll ask.</h2><p class="lede">Rolish reads up on the company, puts a source beside each fact, and writes the questions you are likely to get from your own resume.</p></div>
  <div class="ui prep" id="prep">
    <div class="tabs" role="tablist" aria-label="Parts of a sample preparation"><button type="button" role="tab" id="t-q" aria-controls="p-q">They may ask</button><button type="button" role="tab" id="t-co" aria-controls="p-co">The company</button><button type="button" role="tab" id="t-ask" aria-controls="p-ask">You could ask</button></div>
    <div class="panes">
      <div class="pane" role="tabpanel" id="p-q" aria-labelledby="t-q">
        <h3>“You cut failed mandates from 18% to 12%. How much of that was your change, and how do you know?”</h3>
        <p class="basis">From your resume: “Cut failed UPI mandates from 18% to 12%”</p>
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

# The same published averages as the app: app/src/modules/funnel/rates.ts (business roles).
PLAN = f'''<section class="figures"><div class="wrap">
  <div class="fig"><h2>Know<br>your odds.</h2>
    <p>Most applications end in silence, and nobody tells you how many it takes. Rolish shows where you stand and what your pace is likely to bring.</p>
    <output class="huge" id="planV" for="pace">3 a month</output><p class="under" id="planS">likely interviews, at 20 applications a week. An offer in about 4 months.</p>
    <label for="pace">Applications a week</label><input type="range" id="pace" min="4" max="40" step="1" value="20">
    <p class="fine">Usual for product roles, worldwide: about 1 in 28 applications reaches an interview (Ashby, Recruiter Productivity report). An average of ordinary applications, not a promise. We know of no figure for pitches.</p></div>
  <div class="fig"><h2>Know what<br>to ask for.</h2>
    <p>Put your offer beside what similar open roles state. Say what you want and why, and Rolish drafts the message. You send it.</p>
    <output class="huge" id="askV" for="ask">₹41 lakh</output><p class="under" id="askS">fixed, against ₹36 lakh offered. Similar roles state ₹37 to 44 lakh.</p>
    <label for="ask">Your ask for fixed pay</label><input type="range" id="ask" min="36" max="50" step="0.5" value="41">
    <p class="draft-line" id="counter">“I would like to ask for fixed pay of ₹41 lakh and a joining bonus of ₹2 lakh to cover my notice buy-out.”</p></div>
</div></section>'''

NEVER = f'''<section class="never"><div class="wrap">
  <h2 class="big">Never.</h2>
  <ul><li>Send a word you have not approved.</li><li>Show a hiring team what you earn, or the least you would take.</li><li>Sign in to your LinkedIn or WhatsApp.</li><li>Post about your job search, or let hiring teams search for you.</li><li>Sell a referral.</li></ul>
  <a class="tlink" href="trust.html">What we do, and what stays with you{ic('right')}</a>
</div></section>'''

def mini(c): return f'''<span class="rz {c}"><b>Aarav Mehta</b><i>Product Manager, Payments. Bengaluru</i><u>Experience</u><em>Product Manager, Payments Growth</em><i>Kite Lending. 2022 to now</i><i>Cut failed UPI mandates from 18% to 12%.</i><i>Ran the pricing test for small lenders.</i><em>Product Analyst</em><i>Paperboat Systems. 2018 to 2021</i><i>Built the weekly merchant health report.</i><u>Skills</u><i>SQL, Pricing, Payments, User research</i><u>Education</u><i>B.Tech, Computer Science</i></span>'''
MORE = f'''<section class="more" id="more"><div class="wrap">
  <div class="fan" aria-hidden="true">{mini('r1')}{mini('r2')}{mini('r3')}</div>
  <div><h2>And the rest of<br>the job hunt.</h2>
  <dl>
    <div><dt>Resume</dt><dd>Four designs, as a PDF or a Word file. Hide the lines that do not matter.</dd></div>
    <div><dt>Web resume</dt><dd>A page with your own link. Your phone and email stay off it unless you tick them.</dd></div>
    <div><dt>People you know</dt><dd>Upload your LinkedIn connections file and see who works where you are looking.</dd></div>
    <div><dt>Groups</dt><dd>Share roles and talk offers through with friends. Hiring accounts cannot join.</dd></div>
    <div><dt>Your own AI</dt><dd>Connect Claude, or another assistant that supports MCP. It can prepare drafts. It cannot send.</dd></div>
    <div class="soon"><dt>Not out yet</dt><dd>Notes from calls you record, and <a href="insiders.html">time with someone who works there</a>.</dd></div>
  </dl></div>
</div></section>'''

FAQ = [
 ('What access to my Gmail does Rolish need?', 'Two permissions: to send, and to read. Google offers nothing narrower for reading replies, so its screen will say that Rolish can read all your email. Rolish opens only the conversations it started for you. You can disconnect at any time, and that deletes the replies we read.'),
 ('Will my current employer find out?', 'Rolish writes only to the people you approve, about jobs you chose. It never posts anything publicly, and hiring teams cannot search for candidates. They see you only when you send them a pitch or apply.'),
 ('Is this AI spam?', 'No. AI writes the draft from your profile, the job post and public pages about the company, and a second check removes claims about you that your profile does not back. You read it and send it. Through Rolish, one address gets at most one new pitch a week, whoever is sending.'),
 ('How does Rolish know who to write to?', 'It uses the name or address in the job post, or a careers address printed on the company’s own website. If it finds nobody, it tells you who to look for at a company of that size, and you add them. It never makes up a name, and it shows where each address came from.'),
 ('Who sees what I earn?', 'Only you. What you earn now and the least you would accept are never shown to a hiring team and never given to an AI model.'),
 ('What does it cost?', f'Nothing during {STAGE}, for candidates and for hiring teams.'),
]
FAQS = f'''<section class="faq-s" id="faq"><div class="wrap"><h2>Fair<br>questions.</h2><div class="faq">{''.join(f'<details><summary>{q}</summary><p>{a}</p></details>' for q, a in FAQ)}</div></div></section>'''

page('index.html', 'Rolish · Stop applying. Start pitching.',
     'Rolish finds roles that fit you and writes a one-page idea for each team, with every claim traced to your profile. You read it, choose who gets it, and send it from your own Gmail.',
f'''<div class="opening">
<section class="hero">{photo('read', 1920, 1072, 1071, eager=True)}<div class="wrap">
  <h1>Stop applying.<br>Start pitching.</h1>
  <p class="lede">Everyone sends a resume. Send one page with an idea for that team, backed by your own work. Rolish finds the role and writes it with you.</p>
  {act('Get early access', 'start.html', '#how', 'Read the page')}
  <p class="opens">{OPENS}</p>
</div></section>
{SHEET}
</div>
{RECEIPTS}
{SEND}
{MATCH}
{PREP}
{PLAN}
{NEVER}
{MORE}
<section class="band"><a href="hiring.html"><span class="wrap"><span class="h">Hiring? Read the idea before the resume.</span><span class="go">For hiring teams{ic('right')}</span></span></a></section>
{FAQS}
''' + close(sub='Early access opens in small groups, for people looking for work in India.'))

# ------------------------------------------------------------------ hiring
page('hiring.html', 'Rolish for hiring teams · Read ideas, not resumes',
     'Post a role. Candidates answer with a short email and a one-page idea for the work. You see how they think before you spend a minute on a call.',
f'''<section class="grid-hero"><div class="wrap"><h1>Read ideas,<br>not resumes.</h1><div><p class="lede">Post a role. Each candidate answers with one page on how they would do the work. You see how they think before you spend a minute on a call.</p>
  {act('Post your first role', 'start.html?as=hiring', '#role', 'Write a sample role')}</div></div>{photo('one', 1920, 1072, eager=True)}</section>

<section class="applicant"><div class="wrap">
  <div class="two"><h2>The idea<br>comes first.</h2><p class="lede">This is how an applicant opens. Their idea for your work is on top, then what they have done. The resume waits its turn.</p></div>
  <div class="ui app">
    <div class="app-h">{ini('Sana Iyer', 3, 'xl')}<div><h3>Sana Iyer</h3><p>Product Manager, Payments · Bengaluru</p></div><span class="chip a">New</span></div>
    <div class="app-g"><div>
      <p class="q">A flat fee for small payments, so small shops stop paying the most.</p>
      <h4>What I would do first</h4><p>Try a flat fee in place of a percentage, for new sign-ups only, and watch the margin by merchant size for four weeks.</p>
      <h4>What I have done before</h4><p>Ran the pricing test that moved annual plans from 18% to 27% of new sign-ups.</p>
      <p class="under-line">Everything Sana chose to share: case study, email, resume. Rolish shows you nothing else about them.</p></div>
      <div class="acts" aria-hidden="true"><span class="ubtn">Plan interview</span><span class="ubtn o">Reply</span><span class="ubtn o">Make an offer</span><p>Private notes stay with your team.</p></div></div>
  </div>
  <p class="made-up">A sample. Sana is made up.</p>
</div></section>

<section class="write-role" id="role"><div class="wrap">
  <h2>Say who you need.</h2>
  <div id="say"><p class="say">I need a <select data-d="who" aria-label="Role"><option>Product Designer</option><option>Product Manager</option><option>Backend Engineer</option><option>Content Writer</option></select> <select data-d="type" aria-label="Kind of work"><option>full time</option><option>on contract for 3 months</option><option>for a one-off project</option></select>, <select data-d="place" aria-label="Place"><option>remote in India</option><option>on site in Bengaluru</option><option>hybrid in Bengaluru</option></select>, with <select data-d="years" aria-label="Experience"><option>3 to 6 years</option><option>1 to 3 years</option><option>6 to 10 years</option></select> behind them. We can pay <input data-d="pay" value="₹18 to 22 lakh a year" aria-label="Pay">. The work: <input data-d="problem" value="make refunds simple" aria-label="The work, in a line">.</p></div>
  <div class="ui post"><div class="why-h">{logo('L', 1)}<div><h3 data-pv="who">Product Designer</h3><p>Lumen Pay · posted on Rolish</p></div></div>
    <dl class="kv"><div><dt>Kind of work</dt><dd data-pv="type">Full time</dd></div><div><dt>Where</dt><dd data-pv="place">Remote in India</dd></div><div><dt>Experience</dt><dd data-pv="years">3 to 6 years</dd></div><div><dt>Pay</dt><dd data-pv="pay">₹18 to 22 lakh a year</dd></div><div class="full"><dt>The work</dt><dd data-pv="problem">Make refunds simple</dd></div></dl></div>
  <p class="made-up">Change the sentence and see the role as candidates do. The real form asks for the same things, skills and a description.</p>
</div></section>

<section class="moves"><div class="wrap">
  <div class="two"><h2>Decide once.<br>They hear at once.</h2><p class="lede">Nobody should have to guess. Move someone forward, or decide not to, and Rolish tells them in plain, neutral words.</p></div>
  <div class="tell"><div class="stages" role="group" aria-label="Stage of a sample application">{''.join(f'<button type="button" data-say="{s}" aria-pressed="{"true" if i == 0 else "false"}">{l}</button>' for i, (l, s) in enumerate([('Shortlisted', 'The hiring team shortlisted your application.'), ('Interview', 'The hiring team would like to interview you. Pick a time that suits you.'), ('Offer', 'You have an offer. See the pay and the terms, then accept, ask or decline.'), ('Not moving forward', 'The hiring team is not moving forward with your application.')]))}</div>
    <p class="hears"><small>What Dev reads</small><span id="hears" aria-live="polite">“The hiring team shortlisted your application.”</span></p></div>
  <div class="trio"><p><b>Interviews.</b> Offer up to five times. They pick one, and it is booked.</p><p><b>Messages.</b> Write to a candidate in Rolish, and keep private notes for your team.</p><p><b>Offers.</b> Send the pay and the terms written out, in figures.</p></div>
</div></section>

<section class="rules"><div class="wrap"><h2>What we check.<br>What we don’t.</h2>
  <dl><div><dt>You work there</dt><dd>We check the work email of everyone who posts a role or reads an application, and again every 90 days.</dd></div><div><dt>Your company is real</dt><dd>A person at Rolish reviews each company before it can receive applications.</dd></div><div><dt>Who a candidate is</dt><dd>We do not check identity or past employers. Do that yourself, as you would anywhere.</dd></div><div><dt>What a candidate earns</dt><dd>We never show it, or the least they would accept.</dd></div></dl></div></section>
''' + close('Post the role.<br>Meet the ideas.', 'Free to post during early access.', 'start.html?as=hiring', 'Post your first role'),
     cta='start.html?as=hiring', cta_label='Post a role')

# ------------------------------------------------------------------ insiders
page('insiders.html', 'Rolish Insiders · Ask someone who works there',
     'Insider sessions are not open yet. When they are, you will be able to book time with someone who works at the company, with their work email checked. Referrals are never sold.',
f'''<section class="talk">{photo('insider', 1920, 1072, 800, eager=True)}<div class="wrap"><h1>Ask someone<br>who works there.</h1>
  <div><p class="lede"><b>Not open yet.</b> When it is, you will book 20 or 45 minutes with someone at the company, and ask what the team is like and how its interviews run.</p>
  {act('Get early access', 'start.html', '#become', 'Become an insider')}</div></div></section>

<section class="rules"><div class="wrap"><h2>Four rules<br>keep it honest.</h2>
  <dl><div><dt>You pay for time</dt><dd>You will see the price and the refund rules before you book.</dd></div>
  <div><dt>No referral for money</dt><dd>An insider may refer you if they want to. They are never paid for it through Rolish. A bought referral is worth nothing.</dd></div>
  <div><dt>No secrets</dt><dd>Insiders agree not to share confidential information or interview questions. You agree not to ask.</dd></div>
  <div><dt>First names only</dt><dd>You see an insider’s first name, role and company. They see your first name.</dd></div></dl></div></section>

<section class="become" id="become"><div class="wrap">
  <div><h2>Know your<br>company well?</h2><p class="lede">Once sessions open, you set your own hours, talk to candidates on a call and are paid for your time. We check where you work with a code to your work email, and again every 90 days.</p>
    {act('Apply to be an insider', 'start.html?as=insider', kind='ink')}</div>
  <div class="ui week"><div class="why-h">{ini('Karthik', 2)}<div><h3>Karthik’s week</h3><p>Engineering Manager, Lumen Pay. How it will look</p></div></div>
    <ul><li><b>Thu 11:00</b><span>How the interviews run<small>20 minutes</small></span><em class="chip a">Booked</em></li><li><b>Thu 4:00</b><span>Interview practice<small>45 minutes</small></span><em class="chip a">Booked</em></li><li><b>Sat 10:00</b><span>Open time<small>You choose when</small></span><em class="chip">Free</em></li></ul>
    <p class="under-line">Hiring accounts cannot see that you are an insider. You never have to refer anyone.</p></div>
</div></section>
''' + close('Walk in knowing<br>the room.', 'Join the list and we will write to you when your group opens.'))

# ------------------------------------------------------------------ trust
N = '<b class="no">never</b>'
WAYS = [
 ('Email', 'Sends your pitch <b>from your own Gmail</b>, with the case study and resume attached and a link to a page that shows the case study and, if you add one, your voice intro. Drafts follow-ups. Counts visits to that page, never who made them, and puts no tracking in the email.', 'You choose who gets it and approve every email, follow-ups too. You can skip any follow-up, and a reply stops them all.'),
 ('LinkedIn', 'Writes a short message, copies it and opens LinkedIn.', f'You send it. Rolish {N} signs in as you or sends on its own, because that gets accounts restricted.'),
 ('WhatsApp', 'Opens WhatsApp with the message filled in, to a number you type. The number stays in your browser.', f'You send it. Rolish {N} messages anyone on WhatsApp.'),
 ('Your facts', 'Writes about you only from the profile you confirmed, and shows the source of each claim. A claim it cannot back is removed from its draft.', 'If you edit a pitch, changed lines are marked “not checked” until you ask for a check. You can go back to any earlier version.'),
 ('Your pay', 'Uses your minimum to set roles aside, and to tell you whether an offer reaches it.', f'What you earn and the least you would accept are {N} shown to a hiring team or given to an AI model.'),
 ('Your voice', 'Plays the voice intro you recorded, if you add it to a pitch.', f'Rolish {N} generates speech in your voice.'),
 ('Interviews', 'Researches the company and shows its sources. Coming with our browser extension: notes from a call you record, which quote the transcript. The sound is deleted once it is written up.', 'You start each recording, once you have told the others, or you record only your own voice. Rolish does not score you or them.'),
 ('Hiring teams', 'Checks the work email of everyone who posts a role or reads an application, and again every 90 days. A person at Rolish reviews each company a hiring team adds before it can receive applications.', 'We do <b>not</b> check a candidate’s identity or past employers. Hiring teams should do that themselves, as they would anywhere.'),
 ('Referrals', 'Shows who you already know at a company. Insider sessions are not open yet.', f'Referrals are {N} sold through Rolish.'),
]
page('trust.html', 'How Rolish works · What we automate and what we never do',
     'Email goes out after you approve it. LinkedIn and WhatsApp messages are sent by you. Claims in a pitch are traced to your profile, and your pay is never shown to a hiring team.',
f'''<section class="type-hero"><div class="wrap"><h1>It works for you.<br>Never without you.</h1><p class="lede">Careless automation gets job seekers blocked, ignored or embarrassed. These are the lines we drew.</p>
  <div class="ui approve" role="img" aria-label="A sample from Rolish: the bar where you approve a pitch"><p><b>To Priya Nair</b>You approve the words exactly as written. Nothing is sent until you press Send.</p><span class="ubtn">Approve this pitch</span></div></div></section>

<section class="ways"><div class="wrap">
  <table><thead><tr><th scope="col">Where</th><th scope="col">What Rolish does</th><th scope="col">What stays with you</th></tr></thead><tbody>
  {''.join(f'<tr{" id=teams" if a == "Hiring teams" else ""}><th scope="row">{a}</th><td data-l="What Rolish does">{b}</td><td data-l="What stays with you">{c}</td></tr>' for a, b, c in WAYS)}
  </tbody></table>
</div></section>

<section class="fewer"><div class="wrap"><h2 class="big">Fewer messages.<br>Better ones.</h2><p class="lede">A hiring manager can tell a mass message in one line. So through Rolish, one address gets at most one new pitch a week, whoever is sending, and nothing goes out that you have not read.</p><a class="tlink" href="index.html#faq">Questions people ask first{ic('right')}</a></div></section>
''' + close(sub='Join the list. We write to you when your group opens.'))

# ------------------------------------------------------------------ pricing
page('pricing.html', 'Rolish pricing',
     f'Rolish is free for candidates and hiring teams during {STAGE}.',
f'''<section class="zero"><div class="wrap"><p class="nil" aria-hidden="true">₹0</p><div><h1>Free during {STAGE}.</h1><p class="lede">For candidates and for hiring teams. There are no paid plans.</p>{act(kind='ink')}</div></div></section>

<section class="rules prices"><div class="wrap"><h2>What is<br>included.</h2>
  <dl><div><dt>Candidates</dt><dd>Matched roles, a pitch with a case study and resume for each, sending from your Gmail, reply tracking, interview preparation, and help answering an offer. Daily limits keep our AI costs in check.</dd></div>
  <div><dt>Hiring teams</dt><dd>Post roles, read pitches, message candidates, book interviews and send offers.</dd></div>
  <div class="soon"><dt>Insider sessions</dt><dd>Not open yet. 20 or 45 minutes with someone who works at the company. You will see the price before you book.</dd></div></dl></div></section>
''' + close(sub='Join the list. We write to you when your group opens.'), top='marigold')

# ------------------------------------------------------------------ start
FIRST = [('Upload your resume', 'Check what Rolish read from it'), ('Say what you want', 'Role, place, company stage and minimum pay'), ('Pick a role and read your first pitch', 'Edit it, skip it or send it')]
STEPS = f'''<div class="steps" id="steps"><h2>Once you are in</h2><ol>{''.join(f'<li><b>{a}</b><span>{b}</span></li>' for a, b in FIRST)}</ol></div>'''
if IS_PRIVATE:
    page('start.html', 'Rolish is in private testing', 'Rolish is in private testing. Sign-ups open soon.',
f'''<section class="next door">{photo('next', 1920, 1072, 800, eager=True)}<div class="wrap">
    <h1 class="big">Invited?<br>Come in.</h1>
    <p class="lede">Sign in with the email address you were invited at. We send a code to it, and there is no password.</p>
    <div class="cta"><a class="btn mar" href="{SIGN_IN}">Sign in</a><a class="btn line" href="index.html#how">See how it works</a></div>
</div></section>
<section class="not-yet"><div class="wrap"><div><h2>No invitation yet?</h2><p class="lede">Rolish is in private testing. Sign-ups open soon, on this page. Until then only people we have invited can use it, and we are not collecting names or emails here.</p></div>{STEPS}</div></section>
''')
else:
    page('start.html', 'Get early access to Rolish',
     'Join Rolish early access as a candidate, a hiring team or an insider.',
f'''<section class="join"><div class="wrap">
  <div>
    <h1 id="joinH">Get early access.</h1>
    <p class="lede" id="joinL">We are opening Rolish in small groups. Tell us who you are and we will write to you when your group opens.</p>
    <form class="form" id="join" action="{API}/api/waitlist" method="post" data-post>
      <div class="field"><span class="lab" id="asL">I am</span><div class="pick" role="radiogroup" aria-labelledby="asL">
        <span><input type="radio" name="as" id="as-candidate" value="candidate" checked><label for="as-candidate">Job seeker</label></span>
        <span><input type="radio" name="as" id="as-hiring" value="hiring"><label for="as-hiring">Hiring</label></span>
        <span><input type="radio" name="as" id="as-insider" value="insider"><label for="as-insider">Insider</label></span></div></div>
      <div class="field"><label for="name">Full name</label><input id="name" name="name" autocomplete="name" minlength="2" maxlength="120" required aria-describedby="nameE"><div class="err" id="nameE">Enter your name.</div></div>
      <div class="field"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" inputmode="email" maxlength="320" required aria-describedby="emailE"><div class="err" id="emailE">Enter an email like name@company.com.</div></div>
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
  {STEPS}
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
# DRAFTS for a lawyer: site/policies/*.md. They are not legal text and nobody has approved them, so
# they are built only for this machine, no page links to them, and each says what it is. Once
# approved: fill in every [bracket], drop DRAFTS_ONLY_HERE and the banner, and link them in the footer.
DRAFTS_ONLY_HERE = IS_LOCAL

def inline(words):
    words = esc(fill(words), quote=False)
    words = re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', words)
    words = re.sub(r'\[([^\]]+)\]\((https://[^)\s]+|[a-z]+\.html)\)', r'<a href="\2">\1</a>', words)
    return re.sub(r'(?<!\w)\[([^\]<]+)\](?!\()', r'<mark>[\1]</mark>', words)

def policy(name):
    with open(os.path.join(HERE, 'policies', name + '.md'), encoding='utf-8') as f:
        blocks = [block.strip() for block in f.read().split('\n\n') if block.strip()]
    title, parts = blocks[0].removeprefix('# '), []
    for block in blocks[1:]:
        if block.startswith('## '): parts.append(f'<h2>{inline(block[3:])}</h2>')
        elif block.startswith('- '): parts.append('<ul>' + ''.join(f'<li>{inline(line[2:])}</li>' for line in block.split('\n')) + '</ul>')
        else: parts.append(f'<p>{inline(block)}</p>')
    page(name + '.html', f'{title} (draft) | Rolish', f'Draft of the Rolish {title.lower()}.', f'''<section class="policy"><div class="wrap">
    <p class="draft" role="note"><b>Draft, not in force.</b> A lawyer has not reviewed this. Marked parts are still to be decided.</p>
    <h1>{esc(title)}</h1>
    {"".join(parts)}
</div></section>
''', head='<meta name="robots" content="noindex, nofollow">', is_public=False, top='light')

for name in ('privacy', 'terms', 'refunds', 'grievance'):
    if DRAFTS_ONLY_HERE: policy(name)
    else: remove(name + '.html')
# ------------------------------------------------------------------ wrong address, search engines
page('404.html', 'Page not found · Rolish', 'There is no page at this address.', f'''<section class="next door">{photo('next', 1920, 1072, 800, eager=True)}<div class="wrap">
    <h1 class="big">Nothing on<br>this page.</h1>
    <p class="lede">The address may be mistyped, or the page may have moved.</p>
    <div class="cta"><a class="btn mar" href="index.html">Go to the home page</a></div>
</div></section>
''', head='<meta name="robots" content="noindex">', is_public=False)

PUBLIC = ['', *(name for name, _ in NAV[1:]), 'start.html']
if SITE:
    write('robots.txt', f'User-agent: *\nAllow: /\n\nSitemap: {SITE}/sitemap.xml\n')
    write('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
          + ''.join(f'  <url><loc>{esc(SITE)}/{name}</loc></url>\n' for name in PUBLIC) + '</urlset>\n')
else:
    remove('robots.txt'); remove('sitemap.xml')
print('built', [f for f in sorted(os.listdir(OUT)) if f.endswith('.html')])
