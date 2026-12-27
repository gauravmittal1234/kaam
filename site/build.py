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
    return f'''<div class="done" id="sent" hidden><span class="dot" aria-hidden="true"></span><h2 tabindex="-1" style="font-size:36px;line-height:42px">Check your email.</h2><p class="lede">{text}</p><p class="fine">Nothing after a few minutes? Look in spam, then ask for it again. One address gets at most three emails a day from this form.</p><p class="problem" id="againProblem" role="alert" hidden></p><div class="again"><button class="btn g" type="button" id="again">Send it again</button><button class="btn g" type="button" id="other">Use another address</button></div></div>'''

I = {
 'check': '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
 'right': '<path d="M5 12h14M13 6l6 6-6 6"/>',
 'mail': '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 7l8.5 6 8.5-6"/>',
 'li': '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 10v6M8 7.5v.01M12 16v-3.5a2 2 0 014 0V16M12 10v6"/>',
 'wa': '<path d="M4 20l1.4-4.2A8 8 0 1112 20a8 8 0 01-3.7-.9L4 20z"/>',
 'shield': '<path d="M12 3l7 3v5.5c0 4.2-2.9 7.6-7 9-4.1-1.4-7-4.8-7-9V6l7-3z"/><path d="M9 12l2 2 4-4.5"/>',
 'star': '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8L12 3.5z"/>',
 'cal': '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
 'menu': '<path d="M4 7h16M4 12h16M4 17h16"/>',
 'x': '<path d="M6 6l12 12M18 6L6 18"/>',
 'clock': '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
}
def ic(n, c=''): return f'<svg class="ic {c}" viewBox="0 0 24 24" aria-hidden="true">{I[n]}</svg>'
def av(n, c=''): return f'<img class="av {c}" src="img/{n}.jpg" alt="" width="96" height="96" loading="lazy">'
def logo(t, bg): return f'<span class="logo" style="background:{bg}" aria-hidden="true">{t}</span>'
# Four steps: sent, replied, interview, offer.
def meter(n, c=''): return '<span class="meter %s" aria-hidden="true">%s</span>' % (c, ''.join('<i class="%s"></i>' % ('on' if i < n else 'now' if i == n else '') for i in range(4)))

NAV = [('index.html', 'For candidates'), ('hiring.html', 'For hiring teams'), ('insiders.html', 'Insiders'), ('trust.html', 'How we work'), ('pricing.html', 'Pricing')]

def page(file, title, desc, body, cta='start.html', cta_label='Get early access', head='', is_public=True):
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
<meta property="og:image:alt" content="Rolish. Stop applying. Start pitching.">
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
<link rel="stylesheet" href="site.css">{head}
</head>
<body>
<a class="skip" href="{"404.html" if file == "404.html" else ""}#main">Skip to content</a>
<header class="nav dark">
  <div class="nav-in">
    <a class="brand" href="index.html" aria-label="Rolish home"><i></i>Rolish</a>
    <nav class="links" id="links" aria-label="Main">{links}</nav>
    <span class="sp"></span>
    <a class="btn m sm" href="{cta}">{cta_label}</a>
    <button class="menu" aria-label="Menu" aria-controls="links" aria-expanded="false">{ic('menu')}</button>
  </div>
</header>
<main id="main" tabindex="-1">
{body}
</main>
<footer>
  <div class="wrap">
    <div class="foot-g">
      <div><a class="brand" href="index.html"><i></i>Rolish</a><p style="max-width:30ch">Hiring that starts with an idea, not a form. Built in India.</p></div>
      <div><h4>Candidates</h4><a href="index.html">How it works</a><a href="insiders.html">Insiders</a><a href="pricing.html">Pricing</a><a href="start.html">{start}</a></div>
      <div><h4>Hiring teams</h4><a href="hiring.html">How it works</a><a href="pricing.html">Pricing</a></div>
      <div><h4>Rolish</h4><a href="trust.html">How we work</a><a href="insiders.html#become">Become an insider</a>{leave}{contact}</div>
    </div>
    <div class="legal"><span>© 2026 Rolish</span><span>People and companies shown in product examples are illustrative.</span></div>
  </div>
</footer>
<script src="site.js"></script>
</body>
</html>
'''
    write(file, html)

# ------------------------------------------------------------------ words that depend on the state
STAGE = 'private testing' if IS_PRIVATE else 'early access'
SIGN_IN = f'{API}/sign-in'
def join(label='Get early access', to='start.html', kind='m'):
    """The main button of a page. While Rolish is private there is no list to join."""
    if IS_PRIVATE: to, label = 'start.html', 'About private testing'
    return f'<a class="btn {kind}" href="{to}">{label}{ic("right", "s")}</a>'
def hero_buttons(label, to, more, more_label):
    if IS_PRIVATE:
        return f'<div class="cta"><a class="btn m" href="{more}">{more_label}</a><a class="btn g" href="{SIGN_IN}">Invited? Sign in</a></div>'
    return f'<div class="cta">{join(label, to)}<a class="btn g" href="{more}">{more_label}</a></div>'

def close(h, sub, href='start.html', label='Get early access', quiet=False, art=None):
    if IS_PRIVATE: sub = 'Rolish is in private testing with a few invited people. Sign-ups open soon.'
    # The same drawn pictures as in the app (app/src/components/ui/art). They add no words.
    picture = f'<img class="art" src="img/art-{art[0]}.webp" alt="" width="{art[1]}" height="{art[2]}" loading="lazy">' if art else ''
    return f'''<section class="close{' quiet' if quiet else ''}"><div class="wrap"><div class="row"><div><h2>{h}</h2><p class="lede">{sub}</p>{join(label, href, '') if art else ''}</div>{picture if art else join(label, href, '')}</div></div></section>'''

def ini(name, bg, fg, c=''): return f'<span class="ini {c}" style="background:{bg};color:{fg}" aria-hidden="true">{"".join(w[0] for w in name.split()[:2])}</span>'
TONES = [('#E7E9FB', '#2A2EA8'), ('#DDF1E6', '#0B5E3A'), ('#FFF1D6', '#6B4400'), ('#F9E3E0', '#8C2017'), ('#E2E4EC', '#3A3D55')]
def step(n): return f'<span class="chip i step">{n}</span>'

# Everything a product example shows must be something the app does today. See docs/DECISIONS.md.
# ------------------------------------------------------------------ candidates
PITCH = f'''<div class="stack">
<div class="ui" role="group" aria-label="A sample pitch">
  <div class="ui-h">{av('priya')}<div style="flex:1;min-width:0"><b>Priya Nair</b><small>Head of Product, Lumen Pay · hiring a Product Manager, Payments</small></div></div>
  <div class="ui-b mail">
    <p style="font-weight:600">An idea for your failed UPI mandates</p>
    <p>Hi Priya, I <span class="claim" tabindex="0">run payments growth at Kite Lending<sup>1</sup><span class="src"><b>Your profile · Current job</b>Product Manager, Payments Growth at Kite Lending</span></span>, where we <span class="claim" tabindex="0">cut failed mandates by a third<sup>2</sup><span class="src"><b>Your profile · Kite Lending</b>Cut failed UPI mandates from 18% to 12%</span></span>.</p>
    <p><span class="claim" tabindex="0">This role owns mandate retries for small merchants<sup>3</sup><span class="src"><b>Lumen Pay’s job post</b>You will own how we retry failed mandates for small merchants</span></span>. I would change one thing first, and test it for two weeks.</p>
    <p>A one-page case study and my resume are attached. Could we talk for 20 minutes?</p>
    <div class="chips"><span class="chip">Case study · 1 page</span><span class="chip">Resume for this role</span><span class="chip g">{ic('shield')}3 of 3 claims backed</span></div>
  </div>
  <div class="ui-f" id="sendfoot"><small>Nothing goes out until you press send.</small><span class="sp"></span><button class="ubtn p" id="send">Send email</button></div>
</div>
<div class="ui float" id="track">
  <div class="ui-b" style="display:grid;gap:10px">
    <div style="display:flex;align-items:center;gap:10px">{meter(-1)}<small id="tracklabel" style="font-weight:600;color:var(--ink)">Press send to follow it</small></div>
    <div id="reply" hidden style="display:flex;gap:10px;align-items:flex-start">{av('priya', 'sm')}<span style="font-size:13px;line-height:18px">“Thanks, Aarav. I read the case study. Can we talk Thursday at 3?”</span></div>
  </div>
</div>
</div>'''

MATCH = [('Product Manager, Payments', 'Lumen Pay · Bengaluru · Series B', '₹38–46 L', 46, 'L', '#3B3FD8'), ('Product Manager, Growth', 'Opal Cloud · Bengaluru · Large company', '₹42–52 L', 52, 'O', '#2264C2'), ('Product Manager, Claims', 'Harbor Insure · Remote · Large company', '₹40–48 L', 48, 'H', '#0E3A5C'), ('Senior PM, Marketplace', 'Rivet Freight · Hyderabad · Series A', '₹32–40 L', 40, 'R', '#1F2937'), ('Product Manager', 'Brightloop · Bengaluru · Series A', 'Pay not stated', 999, 'B', '#8F5E14')]
MATCHES = f'''<div class="ui">
  <div class="ui-h"><b id="matchN" style="flex:1" aria-live="polite">5 for you</b><small>Your minimum fixed pay</small><b class="num" id="floorV" style="font-size:14px;min-width:44px;text-align:right">₹28 L</b></div>
  <div class="ui-b" style="padding-top:10px;padding-bottom:10px;border-bottom:1px solid var(--line)"><input type="range" id="floor" min="20" max="56" step="1" value="28" aria-label="Minimum fixed pay in lakh"></div>
  <div id="matches">{''.join(f'<div class="urow" data-hi="{hi}">{logo(t, bg)}<span class="bd"><b>{r}</b><span>{m}</span></span><span class="pay num{"" if hi < 999 else " none"}">{p}</span></div>' for r, m, p, hi, t, bg in MATCH)}</div>
  <div class="ui-f"><small id="outN">Only you ever see your minimum.</small></div>
</div>'''

INBOX = f'''<div class="ui">
  <div class="ui-h"><b style="flex:1">Messages</b><small>2 to answer</small></div>
  <div class="urow">{av('sneha')}<span class="bd"><b>Sneha Pillai · Harbor Insure</b><span>“I liked the case study. Can we talk for 20 minutes this week?”</span></span><span class="chip a hide-s">Wants a call</span></div>
  <div class="urow">{av('rohit')}<span class="bd"><b>Rohit Shah · Cinder Labs</b><span>“Thanks for reaching out. What is your notice period?”</span></span><span class="chip a hide-s">Interested</span></div>
  <div class="urow">{av('priya')}<span class="bd"><b>Priya Nair · Lumen Pay</b><span>Interview booked · Thursday, 3:30 pm</span></span>{meter(2)}</div>
  <div class="urow">{av('arjun')}<span class="bd"><b>Arjun Bhatt · Rivet Freight</b><span>2 page views · 1 follow-up planned</span></span>{meter(0)}</div>
</div>'''

def cite(*n): return ''.join(f'<sup>{i}</sup>' for i in n)
PREP = f'''<div class="ui prep" id="prep">
  <div class="ui-h">{logo('L', '#3B3FD8')}<div style="flex:1;min-width:0"><b>Product Manager, Payments</b><small>Lumen Pay · interview on Thursday, 3:30 pm</small></div></div>
  <div class="tabs" role="tablist" aria-label="Parts of a sample preparation"><button role="tab" id="t-co" aria-controls="p-co">The company</button><button role="tab" id="t-q" aria-controls="p-q">Questions to expect</button><button role="tab" id="t-ask" aria-controls="p-ask">Questions to ask</button></div>
  <div class="panes">
    <div class="pane" role="tabpanel" id="p-co" aria-labelledby="t-co">
      <div class="fact"><span class="chip g">Reported</span><p>Most of its revenue comes from settlement fees paid by small merchants.{cite(1)}</p></div>
      <div class="fact"><span class="chip i">Company says</span><p>UPI autopay for schools is the next launch, and it depends on fewer failed mandates.{cite(2)}</p></div>
      <div class="fact"><span class="chip">Press</span><p>A new head of risk joined from a large bank this year.{cite(3)}</p></div>
      <p class="srcs"><b>Sources</b> <span>1 Annual filing</span> <span>2 Company blog</span> <span>3 News report</span></p>
    </div>
    <div class="pane" role="tabpanel" id="p-q" aria-labelledby="t-q">
      <p class="q">“You cut failed mandates from 18% to 12%. How much of that was your change, and how do you know?”</p>
      <p class="basis">Your resume: “Cut failed UPI mandates from 18% to 12%”</p>
      <div class="fact"><span class="chip a">How to answer</span><p>Say what you changed, what else moved in the same weeks, and how you told the two apart.</p></div>
      <div class="fact"><span class="chip">The trap</span><p>Taking credit for the whole drop.</p></div>
    </div>
    <div class="pane" role="tabpanel" id="p-ask" aria-labelledby="t-ask">
      <p class="q">“Autopay for schools depends on fewer failed mandates. Who owns that number today?”</p>
      <p class="basis">For the hiring manager · from what the company says{cite(2)}</p>
      <div class="fact"><span class="chip g">Good sign</span><p>They name one person and the current figure.</p></div>
      <div class="fact"><span class="chip a">Warning sign</span><p>Three teams, and nobody is sure.</p></div>
    </div>
  </div>
</div>'''

OFFER = f'''<div class="ui">
  <div class="ui-h">{logo('T', '#B4233C')}<div style="flex:1"><b>Tessel Health offer</b><small>Product Manager · answer by Friday</small></div></div>
  <div class="ui-b" style="display:grid;gap:14px">
    <div style="display:flex;align-items:flex-end;gap:14px;flex-wrap:wrap"><div><small>First year on paper, offered</small><div class="num" style="font:600 28px/34px var(--disp)">₹39.6 L</div></div><div><small>With your ask</small><div class="num" id="cash" style="font:600 28px/34px var(--disp);color:var(--ind)">₹47.1 L</div></div><span class="chip g num" id="delta" style="margin-bottom:5px">+₹7.5 L</span></div>
    <div><div style="display:flex;justify-content:space-between"><small>Your ask for fixed pay</small><b class="num" id="askV" style="color:var(--ind)">₹41 L</b></div><input type="range" id="ask" min="36.5" max="50" step="0.5" value="41" aria-label="Your ask for fixed pay in lakh"><div style="display:flex;justify-content:space-between;gap:8px"><small>₹36 L offered</small><small>similar postings ₹37–44 L</small><small>₹50 L</small></div></div>
    <p id="counter" style="font-size:14px;line-height:22px;color:var(--ink2);padding-top:12px;border-top:1px solid var(--line)"></p>
    <p id="askNote" hidden style="font-size:13px;line-height:18px;color:var(--mar-text)">Above what similar open roles state.</p>
  </div>
</div>'''

INS = [('Karthik', 'Engineering Manager, Lumen Pay', 'The team'), ('Ananya', 'Senior PM, Opal Cloud', 'Interview process'), ('Vikram', 'Product Lead, Rivet Freight', 'What the role is like'), ('Neha', 'Design Manager, Kettle Commerce', 'A look at your profile'), ('Imran', 'Staff Engineer, Harbor Insure', 'Interview practice')]
RESUME = f'''<div class="ui rez"><div class="ui-h"><b style="flex:1">Your resume</b><span class="chip g">Saved</span></div>
      <div class="sheets" aria-hidden="true"><span class="sh c1"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span><span class="sh c2 on"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span><span class="sh c3"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span><span class="sh c4"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span></div>
      <div class="urow"><span class="bd"><b>Modern</b><span>Or Classic, Compact, Impact</span></span><span class="chip i">PDF</span><span class="chip i">Word</span></div>
      <div class="urow"><span class="bd"><b>Your page</b><span>Not published yet. Only you can see it.</span></span></div></div>'''

def insiders(n): return f'''<div class="ui"><div class="ui-h"><b style="flex:1">Insiders</b><span class="chip a">{ic('clock')}Not open yet</span></div>{''.join(f'<div class="urow">{ini(name, *TONES[i % 5])}<span class="bd"><b>{name}</b><span>{role}</span></span><span class="chip hide-s">{topic}</span></div>' for i, (name, role, topic) in enumerate(INS[:n]))}</div>'''

FAQ = [
 ('What access to my Gmail does Rolish need?', 'Two permissions: to send, and to read. Google offers nothing narrower for reading replies, so its screen will say that Rolish can read all your email. Rolish opens only the conversations it started for you. You can disconnect at any time, and that deletes the replies we read.'),
 ('Will my current employer find out?', 'Rolish writes only to the people you approve, about jobs you chose. It never posts anything publicly, and hiring teams cannot search for candidates. They see you only when you send them a pitch or apply.'),
 ('Is this AI spam?', 'No. AI writes the draft from your profile, the job post and public pages about the company, and a second check removes claims about you that your profile does not back. You read it and send it. Through Rolish, one address gets at most one new pitch a week, whoever is sending.'),
 ('How does Rolish know who to write to?', 'If the job post names the hiring manager or gives a careers address, Rolish picks it up. If not, it tells you who to look for at a company of that size, and you add the person and their address. It does not look up or guess email addresses.'),
 ('Who sees what I earn?', 'Only you. What you earn now and the least you would accept are never shown to a hiring team and never given to an AI model.'),
 ('What does it cost?', f'Nothing during {STAGE}, for candidates and for hiring teams.'),
]

page('index.html', 'Rolish · Stop applying. Start pitching.',
     'Rolish finds roles that fit you and writes a one-page idea for each team, with every claim traced to your profile. You read it, choose who gets it, and send it from your own Gmail.',
f'''<section class="hero dark"><div class="wrap hero-g">
  <div>
    <h1>Stop applying.<br><em>Start pitching.</em></h1>
    <p class="lede">Rolish finds roles that fit you and writes a one-page idea for the work each team needs done. You read it, choose who gets it, and press send.</p>
    {hero_buttons('Get early access', 'start.html', '#how', 'See how it works')}
    <div class="facts"><span>{ic('mail', 's')}Sent from your own Gmail</span><span>{ic('shield', 's')}Claims traced to your profile</span><span>{ic('check', 's')}Free during {STAGE}</span></div>
  </div>
  {PITCH}
</div></section>

<section class="dark after-hero"><div class="wrap">
  <div class="head"><h2>An application goes into a portal. A pitch goes to a person.</h2></div>
  <div class="vs">
    <div><h3>Applying</h3><ol>
      <li><b>First</b><span>Fill in the same form again.</span></li>
      <li><b>Then</b><span>Your resume joins the pile.</span></li>
      <li><b>After</b><span>Silence. You never learn who read it.</span></li></ol></div>
    <div><h3>Pitching with Rolish</h3><ol>
      <li><b>First</b><span>Your idea for their work goes to the people you chose.</span></li>
      <li><b>Then</b><span>You see when the page your pitch links to is viewed.</span></li>
      <li><b>After</b><span>No answer? A note to the next person is drafted for you to approve. A reply stops the rest.</span></li></ol></div>
  </div>
</div></section>

<section id="how" class="light"><div class="wrap">
  <div class="head"><h2>Seven jobs you were doing by hand. Rolish does them, and shows its work.</h2><p class="lede">Try the examples below. Drag the sliders, open the tabs.</p></div>
  <div class="split"><div><h3>It finds the roles worth your time</h3><p>Tell Rolish the role, the place and the least you will accept. It reads companies’ public job boards and compares every open role with your profile. Each match comes with its reasons, and roles that miss something you asked for are set aside, never hidden.</p><ul class="ticks"><li>{ic('check')}Posted pay shown whenever the company states it</li><li>{ic('check')}Filter by city, remote, company stage and size</li></ul></div>{MATCHES}</div>
  <div class="split flip"><div><h3>It writes the pitch, and backs every claim</h3><p>For each role you pick, Rolish drafts a short email, a one-page case study and a resume for that job. Each claim about you links to a line in your profile, and what cannot be backed is taken out. If you edit the text, the lines you changed are marked “not checked” until you ask for a new check.</p><a class="tlink" href="trust.html">How we work{ic('right', 's')}</a></div>
    <div class="ui"><div class="ui-h"><b style="flex:1">Where each claim comes from</b><span class="chip g">{ic('shield')}3 of 3</span></div>
      <div class="urow"><span class="chip a step">1</span><span class="bd"><b>Payments growth at Kite Lending</b><span>Your profile · Current job</span></span></div>
      <div class="urow"><span class="chip a step">2</span><span class="bd"><b>Failed mandates down by a third</b><span>Your profile · “from 18% to 12%”</span></span></div>
      <div class="urow"><span class="chip a step">3</span><span class="bd"><b>The role owns mandate retries</b><span>Lumen Pay’s job post</span></span></div></div></div>
  <div class="split" id="prepare"><div><h3>It gets you ready for the interview</h3><p>Rolish reads up on the company on the web and puts a source beside every fact. Then it writes the questions you are likely to get, from your own resume and the job, with how to answer them. And sharp ones to ask back.</p><ul class="ticks"><li>{ic('check')}What is going on at the company, and where that was said</li><li>{ic('check')}Your gaps named plainly, with an honest way to handle each</li><li>{ic('check')}Estimates and cases for the role, worked through</li></ul></div>{PREP}</div>
  <div class="split flip"><div><h3>It goes to people, the right way on each channel</h3><p>If the job post names the hiring manager or a careers address, Rolish fills it in. If not, it tells you who to look for and you add them. The email goes from your own Gmail. For LinkedIn and WhatsApp, Rolish gets a message ready and you send it there yourself.</p></div><div class="ui"><div class="ui-h"><b style="flex:1">Your pitch to Lumen Pay</b><small>Three ways to reach them</small></div>
      <div class="urow">{ic('mail')}<span class="bd"><b>Email</b><span>From your Gmail, after you approve</span></span><span class="chip g">Rolish sends</span></div>
      <div class="urow">{ic('li')}<span class="bd"><b>LinkedIn</b><span>Message copied, LinkedIn opened</span></span><span class="chip i">You send</span></div>
      <div class="urow">{ic('wa')}<span class="bd"><b>WhatsApp</b><span>Message filled in, to a number you type</span></span><span class="chip i">You send</span></div></div></div>
  <div class="split"><div><h3>It keeps every conversation moving</h3><p>Replies to your pitches and messages from hiring teams land in one place, sorted by what they need from you. Rolish drafts an answer when you want one, and you approve it. When a hiring team on Rolish offers times, you pick one and the interview is booked.</p></div>
    {INBOX}</div>
  <div class="split flip"><div><h3>It helps you answer an offer</h3><p>Rolish adds up the first year on paper and sets the fixed pay against what similar open roles state. If too few of them state pay, it says so. Tell it what you want and why, and it drafts the message. You send it.</p><ul class="ticks"><li>{ic('check')}The ESOP questions people forget to ask</li><li>{ic('check')}Only figures you typed, or that a posting states</li></ul></div>{OFFER}</div>
  <div class="split"><div><h3>One resume, four designs, and a page of your own</h3><p>Upload the resume you have, or bring in your LinkedIn download. Pick a design, hide the lines that do not matter, and take it away as a PDF or a Word file. You can also publish it as a web page with its own link. Nothing is public until you press publish.</p><ul class="ticks"><li>{ic('check')}Your phone and email stay off the page unless you tick them</li><li>{ic('check')}Take the page down whenever you like</li></ul></div>
    {RESUME}</div>
</div></section>

<section class="tinted" id="more"><div class="wrap">
  <div class="head"><h2>The people you know, and the tools you already use.</h2></div>
  <div class="quad">
    <div class="tri-c"><div class="ui flat"><div class="urow">{ini('Karan Malhotra', *TONES[0])}<span class="bd"><b>Karan Malhotra</b><span>Engineering Manager</span></span><span class="chip i">At Lumen Pay</span></div><div class="urow">{ini('Ritu Talwar', *TONES[1])}<span class="bd"><b>Ritu Talwar</b><span>Head of Talent</span></span><span class="chip i">At Opal Cloud</span></div></div>
      <h3>Find who you already know</h3><p>Upload your LinkedIn connections file. Rolish shows who works at the companies you are looking at, and writes a short note asking for advice or a referral. You send it.</p></div>
    <div class="tri-c"><div class="ui flat"><div class="ui-b" style="display:grid;gap:10px"><div class="note"><time>12:40</time><span><b>They asked</b> how you would test a change on small merchants first.</span></div><div class="note"><time>31:05</time><span><b>Next step</b> A case round with the design lead next week.</span></div></div></div>
      <h3>Coming: notes from the call</h3><p>Our browser extension is not out yet. With it you tell the others, record the call, and get what was asked, what you said and what happens next, each with its moment in the transcript. The sound is deleted once it is written up.</p></div>
    <div class="tri-c"><div class="ui flat"><div class="ui-b" style="display:grid;gap:10px"><small>PMs between jobs · Bengaluru</small><p class="msg"><b>Neha K.</b> ₹36 L fixed, 10% variable, Series B. Fair?</p><p class="msg"><b>Arjun B.</b> I would ask for 40, and about the ESOP.</p></div></div>
      <h3>Hunt with a group</h3><p>Start a group with friends or batchmates. Share a role, ask for feedback on a pitch or talk an offer through. Hiring accounts cannot join or see groups.</p></div>
    <div class="tri-c"><div class="ui flat"><div class="ui-b" style="display:grid;gap:10px"><small>In your own AI assistant</small><p class="msg you">Which of my matches say what they pay?</p><p class="msg">Three do. Lumen Pay states ₹38–46 L. Shall I start a pitch for it?</p></div></div>
      <h3>Use it from your own AI</h3><p>Connect Rolish to Claude, or another assistant that supports MCP. It can read your matches and prepare drafts. It cannot send: that stays with you, in Rolish.</p></div>
  </div>
</div></section>

<section class="light"><div class="wrap split">
  <div><h2>Coming: talk to someone who works there.</h2><p class="lede" style="margin-top:20px">Insider sessions are not open yet. When they are, you will be able to book time with someone whose work email we have checked. Referrals are never for sale.</p><a class="tlink" href="insiders.html" style="margin-top:24px">How insiders will work{ic('right', 's')}</a></div>
  {insiders(3)}
</div></section>
<section class="light faq-s" id="faq"><div class="wrap faq-g"><h2>Questions people ask first.</h2><div class="faq">{''.join(f'<details><summary>{q}</summary><p>{a}</p></details>' for q, a in FAQ)}</div></div></section>
''' + close('Your next role starts with one good email.', 'Early access opens in small groups, for people looking for work in India.', art=('messages', 640, 522)))

# ------------------------------------------------------------------ hiring
page('hiring.html', 'Rolish for hiring teams · Read ideas, not resumes',
     'Post a role. Candidates answer with a short email and a one-page idea for the work. You see how they think before you spend a minute on a call.',
f'''<section class="sub-hero dark"><div class="wrap hero-g">
  <div><h1>Read ideas,<br><em>not resumes.</em></h1><p class="lede">Post a role. Candidates answer with a short email and a one-page idea for the work you need done. You see how they think before you spend a minute on a call.</p>
    {hero_buttons('Post your first role', 'start.html?as=hiring', '#role', 'Try a sample role')}</div>
  <div class="ui"><div class="ui-h">{ini('Sana Iyer', *TONES[0], 'lg')}<div style="flex:1;min-width:0"><b>Sana Iyer</b><small>Product Manager, Payments · applied through Rolish</small></div><span class="chip a">New</span></div>
    <div class="ui-b" style="display:grid;gap:12px"><div><small>Case study</small><p style="font:600 18px/24px var(--disp);letter-spacing:-.01em;margin-top:2px">A pricing change for settlement fees on small payments</p></div>
      <p style="font-size:14px;line-height:22px;color:var(--ink2)">I would try a flat fee on small payments in place of a percentage, for new sign-ups only, and watch the margin by merchant size for four weeks.</p>
      <div class="chips"><span class="chip">Email</span><span class="chip">Case study · 1 page</span><span class="chip">Resume for this role</span><span class="chip">Voice intro · 0:40</span></div></div>
    <div class="ui-f"><small>What Sana chose to send you</small><span class="sp"></span><span class="ubtn p">Offer times</span></div></div>
</div></section>

<section id="role" class="light"><div class="wrap">
  <div class="head"><h2>Say who you need. Rolish shows it to the people it fits.</h2><p class="lede">Change the sentence and see the role as candidates do. The real form asks for the same things and a description.</p></div>
  <div class="split" style="align-items:start">
    <div id="say"><p class="say">I need a <select data-d="who" aria-label="Role"><option>Product Designer</option><option>Product Manager</option><option>Backend Engineer</option><option>Content Writer</option></select> <select data-d="type" aria-label="Kind of work"><option>full time</option><option>on contract for 3 months</option><option>for a one-off project</option></select>, working <select data-d="place" aria-label="Place"><option>remotely in India</option><option>on site in Bengaluru</option><option>hybrid in Bengaluru</option></select>, with <select data-d="years" aria-label="Experience"><option>3 to 6 years</option><option>1 to 3 years</option><option>6 to 10 years</option></select> behind them, who knows <input data-d="must" value="Figma, design systems" aria-label="Skills">. We can pay <input data-d="pay" value="₹18–22 L a year" aria-label="Pay">.</p>
      <div class="field" style="margin-top:28px;max-width:520px"><label for="prob">The work, in a line</label><input id="prob" data-d="problem" value="Help merchants find yesterday’s settlements."></div></div>
    <div class="ui"><div class="ui-h">{logo('L', '#3B3FD8')}<div style="flex:1;min-width:0"><b data-pv="who">Product Designer</b><small>Lumen Pay · posted on Rolish</small></div></div>
      <div class="ui-b"><dl class="kv"><dt>Kind of work</dt><dd data-pv="type">Full time</dd><dt>Where</dt><dd data-pv="place">Remotely in India</dd><dt>Experience</dt><dd data-pv="years">3 to 6 years</dd><dt>Skills</dt><dd data-pv="must">Figma, design systems</dd><dt>Pay</dt><dd data-pv="pay">₹18–22 L a year</dd><dt>The work</dt><dd data-pv="problem">Help merchants find yesterday’s settlements.</dd></dl></div></div>
  </div>
</div></section>

<section class="tinted"><div class="wrap">
  <div class="split"><div class="ui"><div class="ui-h">{ini('Dev Varma', *TONES[1])}<div style="flex:1;min-width:0"><b>Dev Varma</b><small>Where does this application stand?</small></div></div>
      <div class="ui-b" style="display:grid;gap:14px"><div class="chips"><span class="chip">New</span><span class="chip i">Shortlisted</span><span class="chip">Interview</span><span class="chip">Offer</span><span class="chip">Hired</span><span class="chip">Not moving forward</span></div>
        <div><small>What Dev reads</small><p style="font-size:15px;line-height:22px;margin-top:4px;color:var(--ink)">“The hiring team shortlisted your application.”</p></div></div>
      <div class="ui-f"><small>Your private notes are never shared.</small></div></div>
    <div><h2>One click, and the candidate knows.</h2><p class="lede" style="margin-top:20px">Move someone forward, or decide not to, and Rolish tells them in neutral words.</p>
      <ul class="ticks"><li>{ic('check')}Offer up to five interview times, and they pick one</li><li>{ic('check')}Message candidates and keep private notes for your team</li><li>{ic('check')}Send an offer with the pay and the terms written out</li></ul></div></div>
  <div class="split flip"><div class="ui"><div class="ui-h"><b style="flex:1">Product Manager, Payments</b><small>4 applications</small></div>
      <div class="urow">{ini('Sana Iyer', *TONES[0])}<span class="bd"><b>Sana Iyer</b><span>Applied through Rolish · today</span></span><span class="chip a">New</span></div>
      <div class="urow">{ini('Dev Varma', *TONES[1])}<span class="bd"><b>Dev Varma</b><span>Pitched by email · Monday</span></span><span class="chip i">Shortlisted</span></div>
      <div class="urow">{ini('Meera Joshi', *TONES[2])}<span class="bd"><b>Meera Joshi</b><span>Applied through Rolish · Monday</span></span><span class="chip i">Shortlisted</span></div>
      <div class="urow">{ini('Aarav Mehta', *TONES[3])}<span class="bd"><b>Aarav Mehta</b><span>Pitched by email · last week</span></span><span class="chip g">Interview</span></div></div>
    <div><h3>Everyone arrives with an idea</h3><p>You get the email, the case study and a resume written for your role, exactly as the candidate approved them. Rolish shows you nothing else about them, and never what they earn or would accept.</p><a class="tlink" href="trust.html#teams">What Rolish checks, and what it does not{ic('right', 's')}</a></div></div>
</div></section>
''' + close('Post the role. Meet the people with ideas for it.', 'Free to post during early access.', 'start.html?as=hiring', 'Post your first role', art=('resume', 597, 560)),
     cta='start.html?as=hiring', cta_label='Post a role')

# ------------------------------------------------------------------ insiders
page('insiders.html', 'Rolish Insiders · Ask someone who works there',
     'Insider sessions are not open yet. When they are, you will be able to book time with someone who works at the company, with their work email checked. Referrals are never sold.',
f'''<section class="sub-hero dark"><div class="wrap hero-g">
  <div><h1>Ask someone<br><em>who works there.</em></h1><p class="lede">Insider sessions are not open yet. When they are, you will be able to book 20 or 45 minutes with someone at the company, and ask how the team works, how the interviews run and whether you would like the job.</p>
    {hero_buttons('Get early access', 'start.html', '#become', 'Become an insider')}
    <div class="facts"><span>{ic('clock', 's')}Not open yet</span><span>{ic('shield', 's')}Work email checked</span><span>{ic('x', 's')}Referrals never sold</span></div></div>
  {insiders(5)}
</div></section>

<section class="light"><div class="wrap">
  <div class="head"><h2>Four rules that keep it honest.</h2></div>
  <table class="tbl"><thead><tr><th>Rule</th><th>What it means for you</th><th>Why</th></tr></thead><tbody>
    <tr><td>You pay for time</td><td data-l="What it means">A session is 20 or 45 minutes. You will see the price and the refund rules before you book.</td><td data-l="Why">You know the cost before you commit.</td></tr>
    <tr><td>No referral for money</td><td data-l="What it means">An insider may refer you if they want to. They are <b>never paid for it</b> through Rolish.</td><td data-l="Why">A bought referral is worth nothing to the company, and soon to you.</td></tr>
    <tr><td>No secrets</td><td data-l="What it means">Insiders agree not to share confidential information or interview questions. You agree not to ask.</td><td data-l="Why">Nobody should risk a job to help you get one.</td></tr>
    <tr><td>First names only</td><td data-l="What it means">You see an insider’s first name, role and company. They see your first name.</td><td data-l="Why">What people do with their own time is not their employer’s news.</td></tr>
  </tbody></table>
</div></section>

<section class="tinted" id="become"><div class="wrap split">
  <div class="ui"><div class="ui-h">{ini('Karthik', *TONES[0])}<div style="flex:1;min-width:0"><b>A week as an insider</b><small>Karthik · Lumen Pay · how it will look</small></div><span class="chip g">{ic('shield')}Work email checked</span></div>
    <div class="urow">{ic('cal')}<span class="bd"><b>Thursday, 11:00 am</b><span>How the interview process runs · 20 min</span></span><span class="chip a">Booked</span></div>
    <div class="urow">{ic('cal')}<span class="bd"><b>Thursday, 4:00 pm</b><span>Interview practice · 45 min</span></span><span class="chip a">Booked</span></div>
    <div class="urow">{ic('clock')}<span class="bd"><b>Saturday, 10:00 am</b><span>Open time</span></span><span class="chip">Free</span></div></div>
  <div><h2>Know your company well? Be an insider.</h2><p class="lede" style="margin-top:20px">Once sessions open, you set your own hours, talk to candidates on a call, and are paid for your time. We check where you work with a code to your work email, and again every 90 days.</p>
    <ul class="ticks"><li>{ic('check')}You choose when you are free</li><li>{ic('check')}You never have to refer anyone</li><li>{ic('check')}Hiring accounts cannot see that you are an insider</li></ul>
    <div class="cta">{join('Apply to be an insider', 'start.html?as=insider', 'i')}</div></div>
</div></section>
''' + close('Walk into the interview already knowing the room.', 'Join the list and we will write to you when your group opens.', art=('interview', 640, 220)))

# ------------------------------------------------------------------ trust
page('trust.html', 'How Rolish works · What we automate and what we never do',
     'Email goes out after you approve it. LinkedIn and WhatsApp messages are sent by you. Claims in a pitch are traced to your profile, and your pay is never shown to a hiring team.',
f'''<section class="sub-hero dark"><div class="wrap hero-g"><div><h1 style="font-size:clamp(38px,4.6vw,64px)">What Rolish does on its own, <em>and what it never does.</em></h1><p class="lede">Careless automation gets job seekers blocked, ignored or embarrassed. These are the lines we drew.</p></div>
  <div class="ui"><div class="ui-h"><b style="flex:1">Applications</b><small>Each one approved by you</small></div>
    <div class="urow">{logo('L', '#3B3FD8')}<span class="bd"><b>Lumen Pay</b><span>Interview · Thursday, 3:30 pm</span></span>{meter(2)}</div>
    <div class="urow">{logo('H', '#0E3A5C')}<span class="bd"><b>Harbor Insure</b><span>Replied · follow-ups stopped</span></span>{meter(1)}</div>
    <div class="urow">{logo('R', '#1F2937')}<span class="bd"><b>Rivet Freight</b><span>Sent · 2 page views</span></span>{meter(0)}</div></div></div></section>

<section class="light"><div class="wrap">
  <table class="tbl"><thead><tr><th>Where</th><th>What Rolish does</th><th>What stays with you</th></tr></thead><tbody>
    <tr><td>Email</td><td data-l="What Rolish does">Sends your pitch <b>from your own Gmail</b>, with the case study and resume attached and a link to a page that shows the case study and, if you add one, your voice intro. Drafts follow-ups. Counts visits to that page, never who made them, and puts no tracking in the email.</td><td data-l="What stays with you">You choose who gets it and approve every email, follow-ups too. You can skip any follow-up, and a reply stops them all.</td></tr>
    <tr><td>LinkedIn</td><td data-l="What Rolish does">Writes a short message, copies it and opens LinkedIn.</td><td data-l="What stays with you">You send it. Rolish <span class="never">never</span> signs in as you or sends on its own, because that gets accounts restricted.</td></tr>
    <tr><td>WhatsApp</td><td data-l="What Rolish does">Opens WhatsApp with the message filled in, to a number you type. The number stays in your browser.</td><td data-l="What stays with you">You send it. Rolish <span class="never">never</span> messages anyone on WhatsApp.</td></tr>
    <tr><td>Your facts</td><td data-l="What Rolish does">Writes about you only from the profile you confirmed, and shows the source of each claim. A claim it cannot back is removed from its draft.</td><td data-l="What stays with you">If you edit a pitch, changed lines are marked “not checked” until you ask for a check. You can go back to any earlier version.</td></tr>
    <tr><td>Your pay</td><td data-l="What Rolish does">Uses your minimum to set roles aside, and to tell you whether an offer reaches it.</td><td data-l="What stays with you">What you earn and the least you would accept are <span class="never">never</span> shown to a hiring team or given to an AI model.</td></tr>
    <tr><td>Your voice</td><td data-l="What Rolish does">Plays the voice intro you recorded, if you add it to a pitch.</td><td data-l="What stays with you">Rolish <span class="never">never</span> generates speech in your voice.</td></tr>
    <tr><td>Interviews</td><td data-l="What Rolish does">Researches the company and shows its sources. Coming with our browser extension: notes from a call you record, which quote the transcript. The sound is deleted once it is written up.</td><td data-l="What stays with you">You start each recording, once you have told the others, or you record only your own voice. Rolish does not score you or them.</td></tr>
    <tr id="teams"><td>Hiring teams</td><td data-l="What Rolish does">Checks the work email of everyone who posts a role or reads an application, and again every 90 days. A person at Rolish reviews each company a hiring team adds before it can receive applications.</td><td data-l="What stays with you">We do <b>not</b> check a candidate’s identity or past employers. Hiring teams should do that themselves, as they would anywhere.</td></tr>
    <tr><td>Referrals</td><td data-l="What Rolish does">Shows who you already know at a company. Insider sessions are not open yet.</td><td data-l="What stays with you">Referrals are <span class="never">never</span> sold through Rolish.</td></tr>
  </tbody></table>
</div></section>

<section class="tinted"><div class="wrap split">
  <div><h2>Why we send fewer, better messages.</h2></div><div><p class="lede">A hiring manager can tell a mass message in one line. So through Rolish, one address gets at most one new pitch a week, whoever is sending, and nothing goes out that you have not read.</p><a class="tlink" href="index.html#faq" style="margin-top:20px">Questions people ask first{ic('right', 's')}</a></div>
</div></section>
''' + close('See it on your own resume.', 'Join the list. We write to you when your group opens.', quiet=True))

# ------------------------------------------------------------------ pricing
page('pricing.html', 'Rolish pricing',
     f'Rolish is free for candidates and hiring teams during {STAGE}.',
f'''<section class="sub-hero dark"><div class="wrap"><h1 style="max-width:13ch">Free while we are in <em>{STAGE}.</em></h1><p class="lede">Candidates and hiring teams pay nothing. There are no paid plans.</p></div></section>

<section class="light"><div class="wrap">
  <table class="tbl"><thead><tr><th>For</th><th>What you get</th><th>Price today</th></tr></thead><tbody>
    <tr><td>Candidates</td><td data-l="What you get">Matched roles, pitches with a case study and resume for each, sending from your Gmail, reply tracking, interview preparation, and help answering an offer. Daily limits keep our AI costs in check.</td><td data-l="Price today"><b>Free</b></td></tr>
    <tr><td>Hiring teams</td><td data-l="What you get">Post roles, read pitches, message candidates, book interviews and send offers.</td><td data-l="Price today"><b>Free</b></td></tr>
    <tr><td>Insider sessions</td><td data-l="What you get">20 or 45 minutes with someone who works at the company.</td><td data-l="Price today"><b>Not open yet.</b> You will see the price before you book.</td></tr>
  </tbody></table>
</div></section>
''' + close('Start with one pitch.', 'Join the list. We write to you when your group opens.', quiet=True))

# ------------------------------------------------------------------ start
STEPS = f'''<div class="ui" id="steps"><div class="ui-h"><b style="flex:1">What happens once you are in</b></div>
    <div class="urow">{step(1)}<span class="bd"><b>Upload your resume</b><span>Check what Rolish read from it</span></span></div>
    <div class="urow">{step(2)}<span class="bd"><b>Say what you want</b><span>Role, place, company stage and minimum pay</span></span></div>
    <div class="urow">{step(3)}<span class="bd"><b>Pick a role and read your first pitch</b><span>Edit it, skip it or send it</span></span></div></div>'''
if IS_PRIVATE:
    page('start.html', 'Rolish is in private testing', 'Rolish is in private testing. Sign-ups open soon.',
f'''<section class="light start"><div class="wrap split" style="align-items:start">
  <div>
    <h1>Rolish is in private testing.</h1>
    <p class="lede" style="margin-top:20px">Sign-ups open soon, on this page. Until then only people we have invited can use Rolish, and we are not collecting names or emails here.</p>
    <div class="cta"><a class="btn i" href="{SIGN_IN}">I was invited: sign in{ic('right', 's')}</a><a class="btn g" href="index.html#how">See how it works</a></div>
    <p class="fine" style="margin-top:20px;max-width:46ch">Sign in with the email address you were invited at. We send a code to it, and there is no password.</p>
  </div>
  {STEPS}
</div></section>
''')
else:
    page('start.html', 'Get early access to Rolish',
     'Join Rolish early access as a candidate, a hiring team or an insider.',
f'''<section class="light start"><div class="wrap split" style="align-items:start">
  <div>
    <h1 id="joinH">Get early access.</h1>
    <p class="lede" id="joinL" style="margin-top:20px">We are opening Rolish in small groups. Tell us who you are and we will write to you when your group opens.</p>
    <form class="form" id="join" action="{API}/api/waitlist" method="post" data-post style="margin-top:36px">
      <div class="field"><label id="asL">I am</label><div class="pick" role="radiogroup" aria-labelledby="asL" style="grid-template-columns:repeat(3,1fr)">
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
      <button class="btn m" type="submit" id="joinB"><span>Join early access</span>{ic('right', 's')}</button>
    </form>
    {sent_block('Look for our email to <b id="sentTo"></b>, open the link in it and press the button there. You are not on the list until you do, and we delete the request after 2 days.')}
  </div>
  {STEPS}
</div></section>
''')
# ------------------------------------------------------------------ leave
# Nothing to leave while there is no list: no page, and none left over from before.
if IS_PRIVATE:
    remove('leave.html')
else:
    page('leave.html', 'Leave the Rolish early-access list',
     'Leave the early-access list and have your details deleted.',
f'''<section class="light" style="padding:72px 0 112px"><div class="wrap">
    <h1 style="font-size:clamp(40px,4.6vw,64px)">Leave the list.</h1>
    <p class="lede" style="margin-top:20px;max-width:52ch">Every email from us has a link for this. If you cannot find one, give your address here and we will send you a new one. Pressing the button on the page it opens deletes your entry.</p>
    <form class="form" id="leave" action="{API}/api/waitlist/leave" method="post" data-post style="margin-top:36px">
      <div class="field"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" inputmode="email" maxlength="320" required aria-describedby="emailE"><div class="err" id="emailE">Enter an email like name@company.com.</div></div>
      {TRAP}
      <p class="problem" id="problem" role="alert" hidden></p>
      <button class="btn i" type="submit"><span>Send me the link</span></button>
    </form>
    {sent_block('If <b id="sentTo"></b> is on the list, a link is on its way to it. Your entry is deleted when you open the link and press the button there.')}
</div></section>
''')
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
    page(name + '.html', f'{title} (draft) | Rolish', f'Draft of the Rolish {title.lower()}.', f'''<section class="light policy"><div class="wrap">
    <p class="draft" role="note"><b>Draft, not in force.</b> A lawyer has not reviewed this. Marked parts are still to be decided.</p>
    <h1>{esc(title)}</h1>
    {"".join(parts)}
</div></section>
''', head='<meta name="robots" content="noindex, nofollow">', is_public=False)

for name in ('privacy', 'terms', 'refunds', 'grievance'):
    if DRAFTS_ONLY_HERE: policy(name)
    else: remove(name + '.html')
# ------------------------------------------------------------------ wrong address, search engines
page('404.html', 'Page not found · Rolish', 'There is no page at this address.', f'''<section class="light start"><div class="wrap">
    <h1>There is no page here.</h1>
    <p class="lede" style="margin-top:20px">The address may be mistyped, or the page may have moved.</p>
    <div class="cta"><a class="btn i" href="index.html">Go to the home page</a></div>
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
