#!/usr/bin/env python3
"""Builds the static public site. Run: python3 site/build.py  (writes the .html files next to it)

With nothing set it makes the pages for a developer's machine: the committed ones. For any other
place set these, and give the app the same values (SITE_URL is the address the site is served at):

  ROLISH_APP_URL         where the app is, for the early-access form
  COMPANY_LEGAL_NAME     printed in the notice beside the form
  PRIVACY_CONTACT_EMAIL  printed in the notice and the footer; a mailbox somebody reads
  ROLISH_SITE_OUT        a folder to write the whole site to, instead of here

The app refuses a form whose notice is not word for word the one it would print itself.
"""
import hashlib, html as html_escape, json, os, re, shutil
HERE = os.path.dirname(os.path.abspath(__file__))
API = (os.environ.get('ROLISH_APP_URL') or 'http://localhost:3100').rstrip('/')
LEGAL_NAME = os.environ.get('COMPANY_LEGAL_NAME', '').strip()
CONTACT = os.environ.get('PRIVACY_CONTACT_EMAIL', '').strip()
OUT = os.path.abspath(os.environ.get('ROLISH_SITE_OUT') or HERE)
if OUT != HERE:
    os.makedirs(OUT, exist_ok=True)
    for name in ('site.css', 'site.js'): shutil.copy(os.path.join(HERE, name), OUT)
    shutil.copytree(os.path.join(HERE, 'img'), os.path.join(OUT, 'img'), dirs_exist_ok=True)

esc = html_escape.escape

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
def meter(n, c=''): return '<span class="meter %s" aria-hidden="true">%s</span>' % (c, ''.join('<i class="%s"></i>' % ('on' if i < n else 'now' if i == n else '') for i in range(5)))

NAV = [('index.html', 'For candidates'), ('hiring.html', 'For hiring teams'), ('insiders.html', 'Insiders'), ('trust.html', 'How we work'), ('pricing.html', 'Pricing')]

def page(file, title, desc, body, cta='start.html', cta_label='Get early access', head=''):
    cur = ' aria-current="page"'
    links = ''.join('<a href="%s"%s>%s</a>' % (h, cur if h == file else '', l) for h, l in NAV)
    # No address until a mailbox really exists: see PRIVACY_CONTACT_EMAIL above.
    contact = f'<a href="mailto:{esc(CONTACT)}">{esc(CONTACT)}</a>' if CONTACT else ''
    html = f'''<!DOCTYPE html>
<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="{desc}">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
<meta property="og:type" content="website">
<meta name="theme-color" content="#12142B">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="site.css">{head}
</head>
<body>
<header class="nav dark">
  <div class="nav-in">
    <a class="brand" href="index.html" aria-label="Rolish home"><i></i>Rolish</a>
    <nav class="links" id="links" aria-label="Main">{links}</nav>
    <span class="sp"></span>
    <a class="btn m sm" href="{cta}">{cta_label}</a>
    <button class="menu" aria-label="Menu" aria-controls="links" aria-expanded="false">{ic('menu')}</button>
  </div>
</header>
<main>
{body}
</main>
<footer>
  <div class="wrap">
    <div class="foot-g">
      <div><a class="brand" href="index.html"><i></i>Rolish</a><p style="max-width:30ch">Hiring that starts with an idea, not a form. Built in India.</p></div>
      <div><h4>Candidates</h4><a href="index.html">How it works</a><a href="insiders.html">Insiders</a><a href="pricing.html">Pricing</a><a href="start.html">Get early access</a></div>
      <div><h4>Hiring teams</h4><a href="hiring.html">Post a role</a><a href="pricing.html">Pricing</a><a href="start.html?as=hiring">Talk to us</a></div>
      <div><h4>Rolish</h4><a href="trust.html">How we work</a><a href="insiders.html#become">Become an insider</a><a href="leave.html">Leave the list</a>{contact}</div>
    </div>
    <div class="legal"><span>© 2026 Rolish</span><span>People and companies shown in product examples are illustrative.</span></div>
  </div>
</footer>
<script src="site.js"></script>
</body>
</html>
'''
    with open(os.path.join(OUT, file), 'w', encoding='utf-8') as out: out.write(html)

def close(h, sub, href='start.html', label='Get early access', quiet=False):
    return f'''<section class="close{' quiet' if quiet else ''}"><div class="wrap"><div class="row"><div><h2>{h}</h2><p class="lede" style="color:var(--ink);margin-top:16px">{sub}</p></div><a class="btn" href="{href}">{label}{ic('right', 's')}</a></div></div></section>'''

# ------------------------------------------------------------------ candidates
PITCH = f'''<div class="stack">
<div class="ui" aria-label="A sample pitch">
  <div class="ui-h">{av('priya')}<div style="flex:1;min-width:0"><b>Priya Nair</b><small>Head of Product, Lumen Pay · hiring a Product Manager, Payments</small></div></div>
  <div class="ui-b mail">
    <p style="font-weight:600">An idea for your failed UPI mandates</p>
    <p>Hi Priya, I <span class="claim" tabindex="0">run payments growth at Kite Lending<sup>1</sup><span class="src"><b>Resume · Current role</b>Product Manager, Payments Growth at Kite Lending</span></span>, where we <span class="claim" tabindex="0">cut failed mandates by a third<sup>2</sup><span class="src"><b>Resume · Best result</b>Cut failed UPI mandates from 18% to 12%</span></span>.</p>
    <p>I looked at how Lumen Pay retries failed mandates for small merchants and wrote up one change, with a two-week test.</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:16px"><span class="chip">Case study · 2 pages</span><span class="chip">Resume</span><span class="chip">Voice intro · 0:42</span><span class="chip g">{ic('shield')}Every claim sourced</span></div>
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

MATCH = [('Product Manager, Payments', 'Lumen Pay · Bengaluru · Series B', '38–46', 46, 'L', '#3B3FD8'), ('Product Manager, Growth', 'Opal Cloud · Bengaluru · Large company', '42–52', 52, 'O', '#2E7BE6'), ('Product Manager, Claims', 'Harbor Insure · Remote · Large company', '40–48', 48, 'H', '#0E3A5C'), ('Senior PM, Marketplace', 'Rivet Freight · Hyderabad · Series A', '32–40', 40, 'R', '#1F2937'), ('Product Manager', 'Brightloop · Bengaluru · Series A', '28–34', 34, 'B', '#B7791F')]
MATCHES = f'''<div class="ui">
  <div class="ui-h"><b id="matchN" style="flex:1">5 matches</b><small>Minimum fixed pay</small><b class="num" id="floorV" style="font-size:14px;min-width:44px;text-align:right">₹28 L</b></div>
  <div class="ui-b" style="padding-top:10px;padding-bottom:10px;border-bottom:1px solid var(--line)"><input type="range" id="floor" min="20" max="56" step="1" value="28" aria-label="Minimum fixed pay in lakh"></div>
  <div id="matches">{''.join(f'<div class="urow" data-hi="{hi}">{logo(t, bg)}<span class="bd"><b>{r}</b><span>{m}</span></span><span class="pay num">₹{p} L</span></div>' for r, m, p, hi, t, bg in MATCH)}</div>
  <div class="ui-b" id="nomatch" hidden style="color:var(--mute)">Nothing pays that much yet. Lower the floor to see roles.</div>
</div>'''

INBOX = f'''<div class="ui">
  <div class="ui-h"><b style="flex:1">Messages</b><small>2 to reply</small></div>
  <div class="urow">{av('sneha')}<span class="bd"><b>Sneha Pillai · Harbor Insure</b><span>“I liked the case study. Can we talk for 20 minutes this week?”</span></span><span class="chip a hide-s">Wants a call</span></div>
  <div class="urow">{av('rohit')}<span class="bd"><b>Rohit Shah · Cinder Labs</b><span>“Thanks for reaching out. What is your notice period?”</span></span><span class="chip a hide-s">Asked a question</span></div>
  <div class="urow">{av('priya')}<span class="bd"><b>Priya Nair · Lumen Pay</b><span>Call booked · 18 Dec, 3:30 pm</span></span>{meter(3)}</div>
  <div class="urow">{av('arjun')}<span class="bd"><b>Arjun Bhatt · Rivet Freight</b><span>Opened twice · follow-up goes out 19 Dec</span></span>{meter(1)}</div>
</div>'''

OFFER = f'''<div class="ui">
  <div class="ui-h">{logo('T', '#B4233C')}<div style="flex:1"><b>Tessel Health offer</b><small>Product Manager · reply by 19 Dec</small></div></div>
  <div class="ui-b" style="display:grid;gap:14px">
    <div style="display:flex;align-items:flex-end;gap:14px;flex-wrap:wrap"><div><small>First-year cash, offered</small><div class="num" style="font:700 28px/34px var(--disp)">₹39.6 L</div></div><div><small>With your ask</small><div class="num" id="cash" style="font:700 28px/34px var(--disp);color:var(--ind)">₹47.1 L</div></div><span class="chip g num" id="delta" style="margin-bottom:5px">+₹7.5 L</span></div>
    <div><div style="display:flex;justify-content:space-between"><small>Your ask for fixed pay</small><b class="num" id="askV" style="color:var(--ind)">₹41 L</b></div><input type="range" id="ask" min="36.5" max="50" step="0.5" value="41" aria-label="Your ask for fixed pay in lakh"><div style="display:flex;justify-content:space-between"><small>₹36 L offered</small><small>similar roles ₹37–44 L</small><small>₹50 L</small></div></div>
    <p id="counter" style="font-size:14px;line-height:22px;color:var(--ink2);padding-top:12px;border-top:1px solid var(--line)"></p>
    <p id="askNote" hidden style="font-size:13px;line-height:18px;color:#8A5A00">Above what similar roles pay. Lead with your best result when you send this.</p>
  </div>
</div>'''

page('index.html', 'Rolish · Stop applying. Start pitching.',
     'Rolish finds roles that fit you, writes a short idea for each company\'s real problem, and sends it to the person who is hiring, from your own email. You approve every one.',
f'''<section class="hero dark"><div class="wrap hero-g">
  <div>
    <h1>Stop applying.<br><em>Start pitching.</em></h1>
    <p class="lede">Rolish finds roles that fit you, writes a two-page idea for each company’s real problem, and sends it to the person who is hiring. You read it first. You press send.</p>
    <div class="cta"><a class="btn m" href="start.html">Get early access{ic('right', 's')}</a><a class="btn g" href="#how">See how it works</a></div>
    <div class="facts"><span>{ic('mail', 's')}Sent from your own Gmail</span><span>{ic('shield', 's')}Every claim traced to your resume</span><span>{ic('check', 's')}Free during early access</span></div>
  </div>
  {PITCH}
</div></section>

<section class="dark" style="padding-top:24px"><div class="wrap">
  <div class="head"><h2>An application goes into a portal. A pitch goes to a person.</h2></div>
  <div class="vs">
    <div><h3>Applying</h3><ol>
      <li><time>Day 1</time><span>Fill the same form for the fortieth time.</span></li>
      <li><time>Day 2</time><span>Your resume joins a few hundred others.</span></li>
      <li><time>Day 30</time><span>No reply. You never learn who read it.</span></li></ol></div>
    <div><h3>Pitching with Rolish</h3><ol>
      <li><time>Day 1</time><span><b>Sent</b> to the hiring manager, with your idea for their problem.</span>{meter(1)}</li>
      <li><time>Day 2</time><span><b>Opened.</b> You see it the moment they read it.</span>{meter(2)}</li>
      <li><time>Day 4</time><span><b>Replied.</b> A real conversation, in your inbox.</span>{meter(3)}</li></ol></div>
  </div>
</div></section>

<section id="how" class="light"><div class="wrap">
  <div class="head"><h2>Five jobs you were doing by hand. Rolish does them, and shows its work.</h2><p class="lede">Try the examples below. Drag the sliders.</p></div>
  <div class="split"><div><h3>It finds the roles worth your time</h3><p>Tell Rolish the role, the kind of company and the least you will accept. It reads openings across company career pages and keeps only the ones that fit, with the fixed pay shown up front.</p><ul class="ticks"><li>{ic('check')}Pay range on every role</li><li>{ic('check')}Filtered by stage, city and remote</li></ul></div>{MATCHES}</div>
  <div class="split flip"><div><h3>It writes the pitch, and proves every line</h3><p>For each company Rolish drafts a short case study on a problem they actually have, and an email that introduces it. Each claim about you links back to a line in your resume. If you edit the text, Rolish tells you which lines it can no longer vouch for.</p><a class="tlink" href="trust.html">How sourcing works{ic('right', 's')}</a></div>
    <div class="ui"><div class="ui-h"><b style="flex:1">Sources</b><span class="chip g">{ic('shield')}3 of 3 claims sourced</span></div>
      <div class="urow"><span class="chip a" style="width:24px;padding:0;justify-content:center">1</span><span class="bd"><b>Payments growth at Kite Lending</b><span>Resume · Current role</span></span></div>
      <div class="urow"><span class="chip a" style="width:24px;padding:0;justify-content:center">2</span><span class="bd"><b>Failed mandates down by a third</b><span>Resume · Best result</span></span></div>
      <div class="urow"><span class="chip a" style="width:24px;padding:0;justify-content:center">3</span><span class="bd"><b>Open role, posted 12 days ago</b><span>Lumen Pay careers page</span></span></div></div></div>
  <div class="split"><div><h3>It reaches the person, the right way on each channel</h3><p>Rolish finds who is hiring for the role and sends your pitch from your own Gmail. On LinkedIn it writes the note and opens their profile, and you press send. WhatsApp is never used cold.</p></div><div class="ui"><div class="ui-h"><b style="flex:1">Pitch to Priya Nair</b><small>3 channels, 3 rules</small></div>
      <div class="urow">{ic('mail')}<span class="bd"><b>Email</b><span>From your Gmail, after you approve</span></span><span class="chip g">Rolish sends</span></div>
      <div class="urow">{ic('li')}<span class="bd"><b>LinkedIn</b><span>Note written, her profile opened</span></span><span class="chip i">You press send</span></div>
      <div class="urow">{ic('wa')}<span class="bd"><b>WhatsApp</b><span>A link in your email she can tap</span></span><span class="chip">Never sent cold</span></div></div></div>
  <div class="split flip"><div><h3>It keeps every conversation moving</h3><p>Opens, replies and calls land in one list, each with its step: sent, opened, replied, call, offer. When someone offers times, you pick one and the call is booked.</p></div>
    {INBOX}</div>
  <div class="split"><div><h3>It helps you ask for more, with numbers</h3><p>When an offer arrives, Rolish lays out fixed pay, variable, joining bonus and ESOP against what similar roles pay, and writes the counter as you move the slider.</p><ul class="ticks"><li>{ic('check')}First-year cash, worked out for you</li><li>{ic('check')}The ESOP questions people forget to ask</li></ul></div>{OFFER}</div>
</div></section>

<section class="tinted"><div class="wrap split">
  <div><h2>Talk to someone who already works there.</h2><p class="lede" style="margin-top:20px">Book 20 minutes with a verified employee before your call. You pay after the session. Referrals are never for sale.</p><a class="tlink" href="insiders.html" style="margin-top:24px">Meet the insiders{ic('right', 's')}</a></div>
  <div class="ui"><div class="urow">{av('karthik', 'lg')}<span class="bd"><b>Karthik Reddy</b><span>Engineering Manager, Lumen Pay · 4 yrs</span></span><span class="pay num hide-s" style="font-weight:500">20 Dec</span><a class="ubtn" href="insiders.html">Join to book</a></div>
    <div class="urow">{av('ananya', 'lg')}<span class="bd"><b>Ananya Sen</b><span>Senior PM, Opal Cloud · 2 yrs</span></span><span class="pay num hide-s" style="font-weight:500">18 Dec</span><a class="ubtn" href="insiders.html">Join to book</a></div>
    <div class="urow">{av('vikram', 'lg')}<span class="bd"><b>Vikram Sethi</b><span>Product Lead, Rivet Freight · 3 yrs</span></span><span class="pay num hide-s" style="font-weight:500">21 Dec</span><a class="ubtn" href="insiders.html">Join to book</a></div></div>
</div></section>
<section class="light" id="more"><div class="wrap">
  <h2 style="max-width:18ch">The people you know, and the tools you already use.</h2>
  <div class="tri">
    <div class="tri-c"><div class="ui flat"><div class="urow"><span class="ini" style="background:#E7E9FB;color:#2A2EA8">KM</span><span class="bd"><b>Karan Malhotra</b><span>Eng Manager, Lumen Pay</span></span><span class="chip i">Works there</span></div><div class="urow"><span class="ini" style="background:#DDF1E6;color:#0B5E3A">RT</span><span class="bd"><b>Ritu Talwar</b><span>Head of Talent, Opal Cloud</span></span><span class="chip">Can refer</span></div></div>
      <h3>Find who you already know</h3><p>Upload your LinkedIn connections file. Rolish shows who works at the companies you are pitching and who can refer you, and drafts a note for each. You send it.</p></div>
    <div class="tri-c"><div class="ui flat"><div class="ui-b" style="display:grid;gap:10px"><small>PMs between jobs · Bengaluru · 14 members</small><p class="msg"><b>Neha</b> Offer check: ₹36 L fixed, 10% variable, Series B. Fair?</p><p class="msg"><b>Arjun</b> Low for Series B. I would ask for 40.</p></div></div>
      <h3>Hunt with a group</h3><p>Start a group with friends or batchmates. Share a role, ask for feedback on a pitch, or check an offer with the company name hidden. Hiring teams cannot see groups.</p></div>
    <div class="tri-c"><div class="ui flat"><div class="ui-b" style="display:grid;gap:10px"><small>In your own AI assistant</small><p class="msg you">Which of my matches pay above ₹35 L and have someone I know?</p><p class="msg">Three do. Lumen Pay is the strongest: you know Karan there. Want a draft?</p></div></div>
      <h3>Use it from your own AI</h3><p>Connect Rolish to Claude, ChatGPT or any assistant that supports MCP. It can read your matches and prepare drafts. Sending still needs your approval in Rolish.</p></div>
  </div>
</div></section>
<section class="light" id="faq"><div class="wrap faq-g"><h2>Questions people ask first.</h2><div class="faq"><details><summary>What access to my Gmail does Rolish need?</summary><p>Permission to send the pitches you approve and to see replies to them. You grant it through Google’s own sign-in screen and can remove it at any time from your Google account.</p></details><details><summary>Will my current employer find out?</summary><p>Rolish sends only to the people you approve, one pitch at a time. It never posts anything publicly and never contacts a company you have not chosen.</p></details><details><summary>Is this AI spam?</summary><p>No. Each pitch is written for one company’s problem, uses only facts from your resume, and waits for you to read and send it. Rolish is built for a few careful pitches a week, not hundreds.</p></details><details><summary>How does Rolish find the right person?</summary><p>From public sources such as the company’s careers page and team pages. If it cannot find a work address it is confident in, it tells you and does not guess.</p></details><details><summary>How many pitches will I send a week?</summary><p>A handful. Rolish drafts a few at a time so you can read each one properly, and you decide which go out.</p></details><details><summary>What does it cost?</summary><p>Rolish is free for candidates and hiring teams during early access. Insider sessions are paid per session, after the session.</p></details></div></div></section>
''' + close('Your next role starts with one good email.', 'Early access opens in groups, starting with product, design and engineering roles in India.'))

# ------------------------------------------------------------------ hiring
page('hiring.html', 'Rolish for hiring teams · Read ideas, not resumes',
     'Post a role as one sentence and the problem you need solved. Candidates answer with a two-page idea. You reply to every one in a click.',
f'''<section class="sub-hero dark"><div class="wrap hero-g">
  <div><h1>Read ideas,<br><em>not resumes.</em></h1><p class="lede">Post a role as one sentence and the problem you need solved. Candidates answer with a two-page idea for it. You see how they think before you spend a minute on a call.</p>
    <div class="cta"><a class="btn m" href="start.html?as=hiring">Post your first role{ic('right', 's')}</a><a class="btn g" href="#role">Try the role form</a></div></div>
  <div class="ui"><div class="ui-h">{av('sana', 'lg')}<div style="flex:1;min-width:0"><b>Sana Iyer</b><small>Senior PM, payments gateway · 8 yrs in product</small></div><span class="ubtn p">Set up a call</span></div>
    <div class="ui-b" style="display:grid;gap:12px"><div><small>Her idea for your problem</small><p style="font:700 18px/24px var(--disp);letter-spacing:-.01em;margin-top:2px">A pricing change for settlement fees on small-ticket payments</p></div>
      <p style="font-size:14px;line-height:22px;color:var(--ink2)">A flat fee below ₹200 in place of a percentage, with a margin model by merchant size and a four-week test on new sign-ups only.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><span class="chip">Case study · 2 pages</span><span class="chip">Voice intro · 0:40</span><span class="chip g">{ic('shield')}Identity and employer verified</span></div></div>
    <div class="ui-f"><small>Expects ₹48–52 L · your budget ₹38–46 L</small><span class="sp"></span><span class="chip a">₹2 L above budget</span></div></div>
</div></section>

<section id="role" class="light"><div class="wrap">
  <div class="head"><h2>A role is one sentence and one problem.</h2><p class="lede">No twelve-field form. Fill the sentence and candidates see exactly this.</p></div>
  <div class="split" style="align-items:start">
    <div id="say"><p class="say">I need a <select data-d="who" aria-label="Role"><option>Product Designer</option><option>Product Manager</option><option>Backend Engineer</option><option>Content Writer</option></select> <select data-d="type" aria-label="Type"><option>full time</option><option>on contract for 3 months</option><option>for a one-off project</option></select>, working <select data-d="place" aria-label="Place"><option>remotely</option><option>in Bengaluru</option><option>hybrid in Bengaluru</option></select>, who has <input data-d="must" value="shipped fintech dashboards" aria-label="Must have">. We can pay <input data-d="pay" value="₹18–22 L a year" aria-label="Pay">, and we reply to every pitch <select data-d="reply" aria-label="Reply window"><option>within 3 days</option><option>within 2 days</option><option>within 5 days</option></select>.</p>
      <div class="field" style="margin-top:28px;max-width:520px"><label for="prob">The problem candidates pitch on</label><input id="prob" data-d="problem" value="Merchants cannot find yesterday’s settlements on our dashboard."></div></div>
    <div class="ui"><div class="ui-h">{logo('L', '#3B3FD8')}<div style="flex:1;min-width:0"><b data-pv="who">Product Designer</b><small>Lumen Pay · candidates will see this</small></div></div>
      <div class="ui-b"><dl class="kv"><dt>Type</dt><dd data-pv="type"></dd><dt>Where</dt><dd data-pv="place"></dd><dt>Must have</dt><dd data-pv="must"></dd><dt>Pay</dt><dd data-pv="pay"></dd><dt>Pitch on</dt><dd data-pv="problem"></dd><dt>You reply</dt><dd data-pv="reply"></dd></dl></div></div>
  </div>
</div></section>

<section class="tinted"><div class="wrap">
  <div class="split"><div class="ui"><div class="ui-h">{av('dev')}<div style="flex:1;min-width:0"><b>Pass on Dev Varma</b><small>One click. He hears back today.</small></div></div>
      <div class="ui-b" style="display:grid;gap:12px"><div style="display:flex;gap:8px;flex-wrap:wrap"><span class="chip i">Needs more experience</span><span class="chip">Different skills</span><span class="chip">Above our budget</span></div>
        <p style="font-size:14px;line-height:22px;color:var(--ink2)">Hi Dev, thank you for the work you put into this. We are looking for someone with more years in payments for this role. I would be glad to hear from you for future roles.</p></div>
      <div class="ui-f"><small>You can edit the note before it goes.</small><span class="sp"></span><span class="ubtn p">Pass and send note</span></div></div>
    <div><h2>Every candidate gets an answer. That is the deal.</h2><p class="lede" style="margin-top:20px">You choose a reply window when you post. Candidates see whether you keep it. Passing takes one click and sends a short, decent note you can edit.</p>
      <ul class="ticks"><li>{ic('check')}Offer call times, ask a question, or pass</li><li>{ic('check')}Pay expectation shown against your budget</li><li>{ic('check')}Identity and employer verified before you read</li></ul></div></div>
  <div class="split flip"><div class="ui"><div class="ui-h"><b style="flex:1">Product Manager, Payments</b><small>3 to reply · 24 answered</small></div>
      <div class="urow">{av('sana')}<span class="bd"><b>Sana Iyer</b><span>Senior PM, payments gateway</span></span><span class="chip a">Above budget</span></div>
      <div class="urow">{av('dev')}<span class="bd"><b>Dev Varma</b><span>Product analyst, neobank</span></span><small>Reply by 19 Dec</small></div>
      <div class="urow">{av('meera')}<span class="bd"><b>Meera Joshi</b><span>PM, logistics company</span></span><small>Reply by 20 Dec</small></div>
      <div class="urow">{av('aarav')}<span class="bd"><b>Aarav Mehta</b><span>PM, Kite Lending</span></span><span class="chip g">{ic('cal')}Call 18 Dec</span></div></div>
    <div><h3>A shortlist you can read in ten minutes</h3><p>Each person arrives as an idea, two proof points and what they expect to be paid. No keyword-stuffed resumes, no hundred-tab review.</p><a class="tlink" href="trust.html">What Rolish checks before you see someone{ic('right', 's')}</a></div></div>
</div></section>
''' + close('Post the problem. Meet the people who can solve it.', 'Free to post during early access.', 'start.html?as=hiring', 'Post your first role'),
     cta='start.html?as=hiring', cta_label='Post a role')

# ------------------------------------------------------------------ insiders
INS = [('karthik', 'Karthik Reddy', 'Engineering Manager, Lumen Pay · 4 yrs', '4.9', '20 Dec, 11 am'), ('ananya', 'Ananya Sen', 'Senior PM, Opal Cloud · 2 yrs', '4.8', '18 Dec, 7 pm'), ('vikram', 'Vikram Sethi', 'Product Lead, Rivet Freight · 3 yrs', '4.7', '21 Dec, 10 am'), ('neha', 'Neha Kapoor', 'Design Manager, Kettle Commerce · 5 yrs', '4.9', '19 Dec, 8 pm'), ('imran', 'Imran Qureshi', 'Staff Engineer, Harbor Insure · 6 yrs', '4.6', '20 Dec, 4 pm'), ('tanvi', 'Tanvi Kulkarni', 'Product Manager, Northwind Mobility · 2 yrs', '4.8', '21 Dec, 6 pm')]
page('insiders.html', 'Rolish Insiders · Ask someone who works there',
     'Book 20 or 45 minutes with a verified employee at the company you are pitching. Pay after the session. Referrals are never sold.',
f'''<section class="sub-hero dark"><div class="wrap hero-g">
  <div><h1>Ask someone<br><em>who works there.</em></h1><p class="lede">Before the call that matters, spend 20 minutes with a verified employee of that company. Learn how the team works, what the interview is really like, and whether you want the job.</p>
    <div class="cta"><a class="btn m" href="start.html">Get early access{ic('right', 's')}</a><a class="btn g" href="#become">Become an insider</a></div>
    <div class="facts"><span>{ic('shield', 's')}Employment verified</span><span>{ic('check', 's')}Pay after the session</span><span>{ic('x', 's')}Referrals never sold</span></div></div>
  <div class="ui">{''.join(f'<div class="urow">{av(i)}<span class="bd"><b>{n}</b><span>{r}</span></span><span class="pay num hide-s" style="font-weight:500;width:auto">{t}</span><a class="ubtn" href="start.html">Join to book</a></div>' for i, n, r, s, t in INS[:5])}</div>
</div></section>

<section class="light"><div class="wrap">
  <div class="head"><h2>Three rules that keep it honest.</h2></div>
  <table class="tbl"><thead><tr><th>Rule</th><th>What it means for you</th><th>Why</th></tr></thead><tbody>
    <tr><td>You pay for time</td><td data-l="What it means">A profile review is 20 minutes. A mock interview is 45. The price is shown before you book.</td><td data-l="Why">You know the cost before you commit.</td></tr>
    <tr><td>You pay after</td><td data-l="What it means">Nothing is charged until the session has happened.</td><td data-l="Why">A no-show costs you nothing.</td></tr>
    <tr><td>No referral for money</td><td data-l="What it means">An insider may refer you if they want to. They are <b>never paid for it</b> through Rolish.</td><td data-l="Why">A bought referral is worth nothing to the company, and soon to you.</td></tr>
  </tbody></table>
</div></section>

<section class="tinted" id="become"><div class="wrap split">
  <div class="ui"><div class="ui-h">{av('karthik')}<div style="flex:1;min-width:0"><b>Your week as an insider</b><small>Karthik Reddy · Lumen Pay</small></div><span class="chip g">{ic('shield')}Verified</span></div>
    <div class="urow">{ic('cal')}<span class="bd"><b>20 Dec, 11:00 am</b><span>Profile review · 20 min · video</span></span><span class="chip a">Booked</span></div>
    <div class="urow">{ic('cal')}<span class="bd"><b>20 Dec, 4:00 pm</b><span>Mock interview · 45 min · video</span></span><span class="chip a">Booked</span></div>
    <div class="urow">{ic('clock')}<span class="bd"><b>21 Dec, 10:00 am</b><span>Open slot</span></span><span class="chip">Free</span></div></div>
  <div><h2>Know your company well? Be an insider.</h2><p class="lede" style="margin-top:20px">Set your own hours, take sessions on video, and get paid for each one. We verify where you work once, with your work email.</p>
    <ul class="ticks"><li>{ic('check')}You choose when you are free</li><li>{ic('check')}You never have to refer anyone</li><li>{ic('check')}Your employer’s confidential work stays off limits</li></ul>
    <div class="cta"><a class="btn i" href="start.html?as=insider">Apply to be an insider</a></div></div>
</div></section>
''' + close('Walk into the interview already knowing the room.', 'Insider sessions open with early access.'))

# ------------------------------------------------------------------ trust
page('trust.html', 'How Rolish works · What we automate and what we never do',
     'Email is sent for you after you approve. LinkedIn is drafted for you and sent by you. WhatsApp is never used cold. Every claim in a pitch is traced to your resume.',
f'''<section class="sub-hero dark"><div class="wrap hero-g"><div><h1 style="font-size:clamp(38px,4.6vw,64px)">What Rolish does on its own, <em>and what it never does.</em></h1><p class="lede">Automation in job hunting gets people blocked, ignored or embarrassed. These are the lines we drew, channel by channel.</p></div>
  <div class="ui"><div class="ui-h"><b style="flex:1">This week</b><small>3 pitches, each approved by you</small></div>
    <div class="urow">{logo('L', '#3B3FD8')}<span class="bd"><b>Lumen Pay</b><span>Step 4 of 5 · Call booked</span></span>{meter(3)}</div>
    <div class="urow">{logo('H', '#0E3A5C')}<span class="bd"><b>Harbor Insure</b><span>Step 3 of 5 · Replied</span></span>{meter(2)}</div>
    <div class="urow">{logo('R', '#1F2937')}<span class="bd"><b>Rivet Freight</b><span>Step 2 of 5 · Opened</span></span>{meter(1)}</div></div></div></section>

<section class="light"><div class="wrap">
  <table class="tbl"><thead><tr><th>Where</th><th>What Rolish does</th><th>What stays with you</th></tr></thead><tbody>
    <tr><td>Email</td><td data-l="Rolish">Finds the hiring manager’s work address and sends your pitch <b>from your own Gmail</b>, with the case study, resume and voice intro attached. Follows up once if there is no reply.</td><td data-l="You">You read and approve every pitch before it goes. One click stops any follow-up.</td></tr>
    <tr><td>LinkedIn</td><td data-l="Rolish">Writes a note under 300 characters and opens the person’s profile.</td><td data-l="You">You press send. Rolish <span class="never">never</span> logs in as you or sends on its own, because that gets accounts restricted.</td></tr>
    <tr><td>WhatsApp</td><td data-l="Rolish">Adds a link in your email that the hiring manager can tap to message you.</td><td data-l="You">Rolish <span class="never">never</span> messages anyone on WhatsApp who has not tapped that link.</td></tr>
    <tr><td>Your facts</td><td data-l="Rolish">Builds every pitch only from your resume and LinkedIn, and shows the source of each claim beside it.</td><td data-l="You">If you edit a pitch, changed lines are marked “not checked” until you confirm them. You can restore the sourced version.</td></tr>
    <tr><td>Your voice</td><td data-l="Rolish">Uses the voice intro you record.</td><td data-l="You">Rolish <span class="never">never</span> generates speech in your voice without a recording and your consent for that pitch.</td></tr>
    <tr><td>Referrals</td><td data-l="Rolish">Lets you book time with verified employees.</td><td data-l="You">Referrals are <span class="never">never</span> sold. Insiders are paid for their time only.</td></tr>
    <tr><td>Hiring teams</td><td data-l="Rolish">Verifies each candidate’s identity and employer before a pitch is shown.</td><td data-l="You">Teams commit to a reply window. Candidates see whether it is kept.</td></tr>
  </tbody></table>
</div></section>

<section class="tinted"><div class="wrap split">
  <div><h2>Why sending fewer, better messages wins.</h2></div><div><p class="lede">A hiring manager can tell a mass message in one line. Rolish is built to send a small number of pitches that each took real thought, to the one person who should read them.</p><a class="tlink" href="index.html#faq" style="margin-top:20px">Questions people ask first{ic('right', 's')}</a></div>
</div></section>
''' + close('See it on your own resume.', 'Join the list. We write to you when your group opens.', quiet=True))

# ------------------------------------------------------------------ pricing
page('pricing.html', 'Rolish pricing',
     'Free for candidates and hiring teams during early access. Insider sessions are paid per session, after the session.',
f'''<section class="sub-hero dark"><div class="wrap"><h1 style="max-width:13ch">Free while we are in <em>early access.</em></h1><p class="lede" style="margin-top:28px">You pay only for time with an insider, and only after the session.</p></div></section>

<section class="light"><div class="wrap">
  <table class="tbl"><thead><tr><th>For</th><th>What you get</th><th>Price in early access</th></tr></thead><tbody>
    <tr><td>Candidates</td><td data-l="What you get">Matched roles, a pitch and case study for each, sending by email, LinkedIn drafts, reply tracking and offer help.</td><td data-l="Price"><b>Free</b></td></tr>
    <tr><td>Insider sessions</td><td data-l="What you get">Profile review, 20 minutes. Mock interview, 45 minutes. With a verified employee of the company.</td><td data-l="Price"><b>From ₹600</b> for 20 minutes and <b>₹1,500</b> for 45, paid after the session</td></tr>
    <tr><td>Hiring teams</td><td data-l="What you get">Post roles, read pitches, reply, book calls. Verified candidates only.</td><td data-l="Price"><b>Free</b> to post</td></tr>
  </tbody></table>
  <p class="fine" style="margin-top:24px;max-width:70ch">Prices after early access will be published here before anything changes, and nobody is moved to a paid plan without choosing one.</p>
</div></section>
''' + close('Start with one pitch.', 'Join the list. We write to you when your group opens.', quiet=True))

# ------------------------------------------------------------------ start
page('start.html', 'Get early access to Rolish',
     'Join Rolish early access as a candidate, a hiring team or an insider.',
f'''<section class="light" style="padding:72px 0 112px"><div class="wrap split" style="align-items:start">
  <div>
    <h1 id="joinH" style="font-size:clamp(40px,4.6vw,64px)">Get early access.</h1>
    <p class="lede" id="joinL" style="margin-top:20px">We are opening Rolish in small groups so every pitch gets care. Tell us who you are and we will write to you when your group opens.</p>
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
  <div class="ui" id="steps"><div class="ui-h"><b style="flex:1">What happens next</b></div>
    <div class="urow"><span class="chip i" style="width:24px;padding:0;justify-content:center">1</span><span class="bd"><b>Upload your resume</b><span>Rolish reads it and shows you what it understood</span></span></div>
    <div class="urow"><span class="chip i" style="width:24px;padding:0;justify-content:center">2</span><span class="bd"><b>Say what you want</b><span>Role, company stage, city and minimum pay</span></span></div>
    <div class="urow"><span class="chip i" style="width:24px;padding:0;justify-content:center">3</span><span class="bd"><b>Read your first three pitches</b><span>Edit, skip or send. Nothing goes out on its own</span></span></div></div>
</div></section>
''')
# ------------------------------------------------------------------ leave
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
DRAFTS_ONLY_HERE = re.match(r'http://(localhost|127\.0\.0\.1)(:\d+)?$', API) is not None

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
''', head='<meta name="robots" content="noindex, nofollow">')

for name in ('privacy', 'terms', 'refunds', 'grievance'):
    if DRAFTS_ONLY_HERE: policy(name)
    elif os.path.exists(os.path.join(OUT, name + '.html')): os.remove(os.path.join(OUT, name + '.html'))
print('built', [f for f in sorted(os.listdir(OUT)) if f.endswith('.html')])
