#!/usr/bin/env python3
"""Builds the static public site. Run: python3 site/build.py  (writes the .html files next to it)
Look at it with: cd site && python3 -m http.server 3105   (links start at the root, so open it that way)

The first pages (home, hiring, how it works, pricing, start, insiders) each have their own styles and script in
logic/pages/<name>.css and .js, written out to /parts/. The words of home and hiring are in logic/pages/<name>.html,
and the examples in pitches.json (real jobs, example people) and people.json. What everybody shares is site.css and site.js.

By default the site is the one for PRIVATE TESTING: it has no form, collects nothing, and its
action is to sign in. Set these for a place other than a developer's machine:

  ROLISH_APP_URL         where the app is: the sign-in button goes there
  SITE_URL               where the site itself is served; adds canonical links, the picture shown
                         when a link is shared, structured data, robots.txt and sitemap.xml
  ROLISH_SITE_OUT        a folder to write the whole site to, instead of here

  ROLISH_SIGNUPS=open    puts the early-access form on the site. It collects names and addresses, so
                         the build STOPS unless COMPANY_LEGAL_NAME (the registered name),
                         PRIVACY_CONTACT_EMAIL (a mailbox somebody reads) and, for a public place,
                         SITE_URL are set and the notice is no longer a draft. Give the app the same
                         values: it refuses a form whose notice is not word for word its own.
  INVITE_REQUESTS_ENABLED=1
                         turns "Invited? Sign in" into "Ask for an invite" on every page. The button
                         leads to /invite in the app, which needs the same setting. The site itself
                         still has no form. Without it no page offers a list that is not there.
  JOB_PAGES_ENABLED=1    links to the pages about open jobs, which the app draws at /open-jobs and which
                         need the same setting there. See docs/JOB_PAGES.md.
  ROLISH_PRICES_OPEN=0   takes the prices and the counts of app/src/modules/plans/plans.ts off the price
                         page and the pages that compare. They show without a setting.
  ROLISH_FOUNDING_OFFER=1
                         shows the offer to the first 100 companies on the price page.
  ROLISH_POLICIES=final  publishes the legal pages and links them in the footer. The build STOPS
                         unless every setting in POLICY_NEEDS below is set. Do this only when the
                         open points in docs/LEGAL_NOTES.md are settled.
  ROLISH_POLICIES=private
                         publishes the privacy page alone, linked in the footer. It needs no other
                         setting: its contact is the support address, it names no company, and where
                         the words lead to the complaints page they give the support address.

No page ever shows a gap or a note to ourselves: a line whose setting is missing is left out.

ADDING A CONTENT PAGE (a guide, a free tool, a gallery). Nothing in this file changes.

  1. Write one file in site/content/. Its place there is its address:
         content/tools.html                      ->  /tools/                       (a hub)
         content/tools/notice-period.html        ->  /tools/notice-period/
         content/guides/mail-to-hr-for-job.md    ->  /guides/mail-to-hr-for-job/
     A page in a folder needs the hub of that folder. The hub lists its pages by itself, as cards.
     A page may stand under another hub with "hub: /resume-templates/", as /resume/product-manager/ does.
  2. Start it with a comment of settings, then the page. A guide:

         <!--
         kind: guide
         title: Notice period mail to HR: 4 samples to copy     (60 letters at most)
         description: What the page answers, in one sentence.   (155 at most)
         h1: Notice period mail to HR
         name: Notice period mail                               (short: breadcrumb, cards, footer)
         intro: The answer, in one or two sentences, before anything else.
         card: One line for its card on the hub.
         published: 2027-01-05
         checked: 2027-01-05                                    (shown on the page, and the sitemap's date)
         related: /tools/notice-period/, /guides/current-and-expected-ctc/
         -->
         ## Resigning, with the full notice
         Words, **bold**, [a link](/tools/notice-period/) and [a source](https://example.gov.in).
         - a list line
         | A table | needs a head |
         |---|---|
         | and | rows |

     Change `checked` only on a day somebody checked the page. `.md` files take the marks above, ###,
     1. lists, > for a note, and any block of HTML after an empty line; `.html` files are HTML throughout. Each
     "## " becomes a line in "On this page" by itself.

     A tool is the same with `kind: tool`. What stands before the first <h2> is the tool, in a panel of
     its own at the full width; the explanation follows it. It must say something without scripts:

         <!-- kind: tool ... -->
         <div class="tool">
           <form class="tool-in" data-tool> <div class="field"><label for="d">Resignation date</label><input id="d" type="date"></div> </form>
           <div class="tool-out" aria-live="polite"> <p class="out-l">Last working day</p><p class="out" id="last">Friday, 5 March 2027</p> </div>
         </div>
         <h2>How we count</h2> ...

     A hub is `kind: hub`: the cards come first, then whatever the file says. "cards: no" leaves the cards
     out. Its pages stand in the order of their "order: 1", and a card can show a piece of its page:
     "piece: mail resign", "piece: words phone low" (mails by their names), "piece: cv", "piece: table" or
     "piece: idea". The hub shows pieces only when every one of its pages has one.
      "menu: no" keeps a hub out of the header. A line <!--cards--> puts the cards there instead, with
     what stands above it before them. Those cards show the page's "peek: label | a small piece of its
     result" (or "peek: chart"), stand by "order: 1", and leave out the page named in the hub's "top:", whose
     tool is the one above them.

     A page that compares Rolish with another product is `kind: compare`, content/compare/<name>.md. Its
     facts, prices, sources and dates stand in logic/compare/<name>.json: see the marks in marks.py. The
     build stops if one has no source or no date.
     A page that is a list is `kind: list`: it stands at the top, has no hub, and is linked from the footer.
     What comes before the first "## " is the list, at the full width. Today there is one, @raised.
  3. A script goes beside the page under the same name (content/tools/notice-period.js) and is loaded on
     that page alone. Files to download go in content/files/ and are served from /files/.
     Ready to use: .field, .pair, .tool, .out, .note, .sample (words to copy: give it an id, and a
     <button class="btn line js-only" type="button" data-copy="#id">Copy</button>), .table, .cards.
     More marks for .md files (a mail to copy, a source with its date, a sample resume) are at the top of
     marks.py. A page's script may start with  import { rupees } from '../../logic/money.mjs';  The build
     puts those functions into the page's own file. Their tests: node --test site/logic/*.test.mjs
  4. Build. It STOPS on a missing setting, a title that is too long, or a link that leads nowhere.

The header, breadcrumb, canonical link, structured data, footer, "Resources" menu and sitemap follow.
No style attributes and no inline scripts anywhere: the site is written to pass a strict policy.
"""
import datetime, hashlib, html as html_escape, json, math, os, re, shutil, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE); sys.dont_write_bytecode = True
import marks, plans
from logic.pages import pages
API = (os.environ.get('ROLISH_APP_URL') or 'http://localhost:3100').rstrip('/')
LEGAL_NAME = os.environ.get('COMPANY_LEGAL_NAME', '').strip()
CONTACT = os.environ.get('PRIVACY_CONTACT_EMAIL', '').strip()
# Where anybody can write to Rolish. Shown on every page, so it must be a mailbox somebody reads. It is not
# PRIVACY_CONTACT_EMAIL: that one also decides whether the forms and the legal pages may be built.
SUPPORT = os.environ.get('ROLISH_SUPPORT_EMAIL', '').strip() or 'support@rolish.in'
MAIL = f'<a class="mail-to" href="mailto:{html_escape.escape(SUPPORT)}">{html_escape.escape(SUPPORT)}</a>'
SITE = os.environ.get('SITE_URL', '').strip().rstrip('/')
IS_LOCAL = re.match(r'http://(localhost|127\.0\.0\.1)(:\d+)?$', API) is not None
IS_PRIVATE = os.environ.get('ROLISH_SIGNUPS') != 'open'
# "Ask for an invite": a page of the app, so this site stays without a form.
HAS_INVITES = IS_PRIVATE and os.environ.get('INVITE_REQUESTS_ENABLED') == '1'
POLICIES = os.environ.get('ROLISH_POLICIES', '').strip()
if POLICIES not in ('', 'final', 'private'): sys.exit('The site was not built. ROLISH_POLICIES is "final", "private" or not set.')
IS_FINAL, IS_PRIVACY_ONLY = POLICIES == 'final', POLICIES == 'private'
# What the legal pages need, by the name each has in site/policies/*.md.
POLICY = {'legalName': LEGAL_NAME, 'contact': CONTACT, **{key: os.environ.get(name, '').strip() for key, name in {
    'address': 'COMPANY_ADDRESS', 'companyId': 'COMPANY_REGISTRATION', 'officer': 'GRIEVANCE_OFFICER',
    'designation': 'GRIEVANCE_DESIGNATION', 'phone': 'GRIEVANCE_PHONE', 'answerDays': 'PRIVACY_ANSWER_DAYS',
    'refundDays': 'REFUND_DAYS'}.items()}}
# The privacy page by itself says where to write, and does not say who runs Rolish, even where a name is set.
if IS_PRIVACY_ONLY: POLICY = {key: '' for key in POLICY} | {'contact': SUPPORT}
POLICY_NEEDS = ('legalName', 'contact', 'address', 'companyId', 'officer', 'designation', 'answerDays')
def stop(what, missing):
    if missing: sys.exit(f'The site was not built. {what} needs: {", ".join(missing)}. See the top of site/build.py.')
OUT = os.path.abspath(os.environ.get('ROLISH_SITE_OUT') or HERE)
if OUT != HERE:
    os.makedirs(OUT, exist_ok=True)
    for name in ('site.css', 'site.js'): shutil.copy(os.path.join(HERE, name), OUT)
    shutil.copytree(os.path.join(HERE, 'img'), os.path.join(OUT, 'img'), dirs_exist_ok=True)

esc = html_escape.escape
def read(*path):
    with open(os.path.join(HERE, *path), encoding='utf-8') as f: return f.read()
WRITTEN = []
def write(name, words):
    if name.endswith('.html'): WRITTEN.append(name)
    os.makedirs(os.path.dirname(os.path.join(OUT, name)), exist_ok=True)
    with open(os.path.join(OUT, name), 'w', encoding='utf-8') as f: f.write(words)
def remove(name):
    if os.path.exists(os.path.join(OUT, name)): os.remove(os.path.join(OUT, name))
# The address of a file changes when its words do, so a browser may keep it for good.
def stamp(words): return hashlib.sha256(words.encode('utf-8')).hexdigest()[:8]
def every_page():
    """Every address a visitor may have meant, for the page that says there is none."""
    ours = [('/hiring.html', 'Hiring teams', 'Post a role and read ideas first'), ('/trust.html', 'How it works', 'What Rolish does, and where you decide'), ('/pricing.html', 'Pricing', 'Free today, and what a pass adds'), ('/insiders.html', 'Insiders', 'People you know at companies that are hiring'), ('/start.html', 'Private testing' if IS_PRIVATE else 'Early access', 'Who can use Rolish today')]
    return ours + [(p['address'], p['name'], p['card']) for p in CONTENT.values()]
def part(name):
    """The style and the script of one page, from site/logic/pages. Each is a file of its own, so no page carries another's."""
    out = {}
    for kind in ('css', 'js'):
        if not os.path.exists(os.path.join(HERE, 'logic', 'pages', f'{name}.{kind}')): continue
        words = read('logic', 'pages', f'{name}.{kind}')
        if kind == 'js': words = marks.script(words.replace('/*PITCHES*/null', json.dumps(pages.PITCHES, ensure_ascii=False, separators=(',', ':'))).replace('/*PLANS*/null', plans.data()).replace('/*PRACTICE*/null', read('logic', 'practice.json').strip()).replace('/*PAGES*/null', json.dumps(every_page(), ensure_ascii=False, separators=(',', ':')) if '/*PAGES*/' in words else 'null'))
        write(f'parts/{name}.{kind}', words); out[kind] = f'/parts/{name}.{kind}?v={stamp(words)}'
    return out
CSS, JS = f'/site.css?v={stamp(read("site.css"))}', f'/site.js?v={stamp(read("site.js"))}'

# The DRAFT notice. One source for this site and the app: see src/modules/waitlist/notice.ts,
# which makes the version in the same way.
NOTICE = json.loads(read('..', 'app', 'src', 'modules', 'waitlist', 'notice.json'))
def fill(words): return words.replace('{legalName}', LEGAL_NAME).replace('{contact}', CONTACT)
ITEMS = [(heading, fill(words)) for heading, words in NOTICE['items']]
AGREE = fill(NOTICE['agree'])
if not IS_PRIVATE:
    stop('A site with a form', [name for name, value in [('COMPANY_LEGAL_NAME', LEGAL_NAME), ('PRIVACY_CONTACT_EMAIL', CONTACT), ('SITE_URL', SITE or IS_LOCAL)] if not value]
         + ([] if IS_LOCAL or not NOTICE['version'].startswith('draft') else ['a notice a lawyer has approved (app/src/modules/waitlist/notice.json is still a draft)']))
if IS_FINAL: stop('A site with legal pages', [key for key in POLICY_NEEDS if not POLICY[key]])
NOTICE_VERSION = NOTICE['version'] + '.' + hashlib.sha256(
    '\n'.join([part for item in ITEMS for part in item] + [AGREE]).encode('utf-8')).hexdigest()[:12]

# ------------------------------------------------------------------ marks used in .md files
def inline(words):
    words = re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', esc(words, quote=False))
    words = re.sub(r'\[([^\]]+)\]\((https://[^)\s]+|/[^)\s]*|#[^)\s]+)\)', r'<a href="\2">\1</a>', words)
    return re.sub(r'\[([^\]]+)\]\(([a-z]+\.html)\)', r'<a href="/\2">\1</a>', words)

def marked(words):
    """The few marks of Markdown we use, as HTML. See the top of this file."""
    out = []
    def sort(line): return ('head' if re.match(r'#{2,4} ', line) else 'table' if line.startswith('|') else 'ul' if line.startswith('- ')
                            else 'ol' if re.match(r'\d+\. ', line) else 'note' if line.startswith('> ') else 'words')
    for block in (b.strip() for b in re.split(r'\n\s*\n', words)):
        if not block: continue
        if block.startswith('<'): out.append(block); continue
        runs = []
        for line in (line.strip() for line in block.split('\n')):
            if runs and runs[-1][0] == sort(line) != 'head': runs[-1][1].append(line)
            else: runs.append((sort(line), [line]))
        for kind, lines in runs:
            if kind == 'head': level, text = lines[0].split(' ', 1); out.append(f'<h{len(level)}>{inline(text)}</h{len(level)}>')
            elif kind == 'table':
                rows = [[inline(cell.strip()) for cell in line.strip('|').split('|')] for line in lines]
                out.append('<div class="table" tabindex="0"><table><thead><tr>' + ''.join(f'<th scope="col">{c}</th>' for c in rows[0]) + '</tr></thead><tbody>'
                           + ''.join('<tr>' + ''.join(f'<td>{c}</td>' for c in row) + '</tr>' for row in rows[2:]) + '</tbody></table></div>')
            elif kind == 'ul': out.append('<ul>' + ''.join(f'<li>{inline(line[2:])}</li>' for line in lines) + '</ul>')
            elif kind == 'ol': out.append('<ol>' + ''.join(f'<li>{inline(line.split(" ", 1)[1])}</li>' for line in lines) + '</ol>')
            elif kind == 'note': out.append(f'<p class="note">{inline(" ".join(line[2:] for line in lines))}</p>')
            else: out.append(f'<p>{inline(" ".join(lines))}</p>')
    return '\n'.join(out)

# ------------------------------------------------------------------ the content pages, read first: the menu and footer list them
KINDS = ('hub', 'guide', 'tool', 'compare', 'list')
NEEDS = ('kind', 'title', 'description', 'h1', 'name', 'intro', 'card', 'published', 'checked')
def content_page(path):
    where = os.path.relpath(path, os.path.join(HERE, 'content')).replace(os.sep, '/')
    head = re.match(r'\s*<!--\s*\n(.*?)\n\s*-->', read('content', where), re.S)
    if not head: sys.exit(f'The site was not built. content/{where} must start with a comment of settings. See the top of site/build.py.')
    p = {k.strip(): v.strip() for k, v in (line.split(':', 1) for line in head[1].split('\n') if ':' in line)}
    p['address'] = '/' + where.rsplit('.', 1)[0] + '/'
    body = read('content', where)[head.end():].strip()
    if where.endswith('.md'): m = marks.Marks(where[len('compare/'):-3] if where.startswith('compare/') else None); body = m.finish(marked(m.start(body)))
    p['body'] = body
    # The day on the list is the day in its data, never one typed by hand.
    if p.get('kind') == 'list': p['checked'] = marks.RAISED_CHECKED
    script = path.rsplit('.', 1)[0] + '.js'
    p['script'] = script if os.path.exists(script) else None
    p['related'] = [a.strip() for a in p.get('related', '').split(',') if a.strip()]
    stop(f'content/{where}', [k for k in NEEDS if not p.get(k)]
         + ([] if p.get('kind') in KINDS else [f'a kind that is one of {", ".join(KINDS)}'])
         + ([f'a title of 60 letters at most (it has {len(p["title"])})'] if len(p.get('title', '')) > 60 else [])
         + ([f'a description of 155 letters at most (it has {len(p["description"])})'] if len(p.get('description', '')) > 155 else []))
    for key in ('published', 'checked'): datetime.date.fromisoformat(p[key])
    return p
CONTENT = {}
for folder, _, names in sorted(os.walk(os.path.join(HERE, 'content'))):
    if os.path.relpath(folder, os.path.join(HERE, 'content')).split(os.sep)[0] == 'files': continue
    for name in sorted(names):
        if name.endswith(('.md', '.html')) and name != 'README.md':
            found = content_page(os.path.join(folder, name)); CONTENT[found['address']] = found
in_order = lambda pages: sorted(pages, key=lambda p: int(p.get('order', 99)))
HUBS = in_order(p for p in CONTENT.values() if p['kind'] == 'hub')
def parent(p):
    if p.get('hub'): return CONTENT.get(p['hub']) or sys.exit(f'The site was not built. {p["address"]} asks for the hub {p["hub"]}, which is not in site/content.')
    up = p['address'].rstrip('/').rsplit('/', 1)[0] + '/'
    return CONTENT.get(up) if up != '/' else None
def children(hub): return in_order(p for p in CONTENT.values() if parent(p) is hub)
for p in CONTENT.values():
    if p['address'].count('/') > 2 and not parent(p): sys.exit(f'The site was not built. {p["address"]} needs its hub: content{p["address"].rstrip("/").rsplit("/", 1)[0]}.html')

# ------------------------------------------------------------------ the shell every page shares
I = {
 'check': '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
 'right': '<path d="M5 12h14M13 6l6 6-6 6"/>',
 'down': '<path d="M6 9l6 6 6-6"/>',
 'menu': '<path d="M4 8h16M4 16h16"/>',
 'x': '<path d="M6 6l12 12M18 6L6 18"/>',
}
def ic(n, c=''): return f'<svg class="ic {c}" viewBox="0 0 24 24" aria-hidden="true">{I[n]}</svg>'
def day(iso): d = datetime.date.fromisoformat(iso); return f'{d.day} {d:%B %Y}'

# ------------------------------------------------------------------ job pages: everything about them is here
# The app draws them at /open-jobs (docs/JOB_PAGES.md) between the header and the footer of shell.html, which is
# written at the end of this file. No link leads there while they are off.
HAS_JOBS = os.environ.get('JOB_PAGES_ENABLED') == '1'
JOB_NAV = [('/open-jobs', 'Open jobs')] if HAS_JOBS else []
JOB_FOOT = '<a href="/open-jobs">Open jobs in India</a><a href="/open-jobs/report">Monthly hiring report</a>' if HAS_JOBS else ''
JOB_LINE = '<a href="/open-jobs">See the jobs open in India today</a>, read from companies’ own job boards.<br>' if HAS_JOBS else ''
JOB_HOME = '<div class="wrap jobs-l"><p class="quiet"><a href="/open-jobs">See the jobs open in India today</a>, by kind of work, city and company, read from the companies’ own job boards. No account needed.</p></div>' if HAS_JOBS else ''
def job_shell():
    page('/open-jobs/shell.html', '%TITLE%', '%DESC%', '<!--BODY-->')
    with open(os.path.join(OUT, 'open-jobs/shell.html'), encoding='utf-8') as f: words = f.read()
    words = re.sub(r'\n?<meta (?:property="og:|name="twitter:|name="robots")[^>]*>', '', words)
    words = words.replace('</head>', '<!--HEAD--></head>', 1).replace('<a href="/open-jobs">Open jobs</a>', '<a href="/open-jobs" aria-current="true">Open jobs</a>')
    write('open-jobs/shell.html', words.replace('Built in India.</span></p>', 'Built in India.</span><span>Jobs come from the companies’ own public postings.</span></p>'))

NAV = [('/', 'Job seekers'), ('/hiring.html', 'Hiring teams'), *JOB_NAV, ('/trust.html', 'How it works'), ('/pricing.html', 'Pricing')]
POLICY_PAGES = [('privacy', 'Privacy'), ('terms', 'Terms'), ('refunds', 'Refunds'), ('grievance', 'Complaints')]
PUBLISHED = POLICY_PAGES if IS_FINAL else POLICY_PAGES[:1] if IS_PRIVACY_ONLY else []
SIGN_IN = f'{API}/sign-in'
# The same page with Hiring already chosen.
SIGN_IN_HIRING = SIGN_IN + '?as=hiring'
INVITE, INVITE_HIRING = f'{API}/invite', f'{API}/invite?as=hiring'
# address -> the day its words last changed. Filled by page(); it becomes the sitemap.
LISTED = {}

def data(*things):
    """Structured data: only what is true and stands on the page."""
    return '\n<script type="application/ld+json">' + json.dumps({'@context': 'https://schema.org', '@graph': list(things)}, ensure_ascii=False).replace('<', '\\u003c') + '</script>'

def crumbs(trail):
    """trail: (address, name) from the top; the last one is this page."""
    if not trail: return ''
    items = ''.join(f'<li><a href="{a}">{esc(n)}</a></li>' for a, n in [('/', 'Home'), *trail[:-1]])
    return f'<nav class="crumbs" aria-label="Breadcrumb"><ol>{items}<li aria-current="page">{esc(trail[-1][1])}</li></ol></nav>'

def cards(pages):
    return '<ul class="cards">' + ''.join(f'<li><a href="{p["address"]}"><h3>{esc(p["name"])}</h3><p>{esc(p["card"])}</p></a></li>' for p in pages) + '</ul>' if pages else ''

def piece(p):
    """A real piece of a guide, for its card: `piece: kind name` in its settings. It is cut from the guide itself, so the two cannot differ."""
    kind, _, name = p['piece'].partition(' ')
    def cut(pattern):
        found = re.search(pattern, p['body'], re.S)
        return re.sub(r'</?a\b[^>]*>', '', found[1]) if found else sys.exit(f'The site was not built. {p["address"]} has no "{p["piece"]}" to show on its card.')
    if kind == 'idea': return f'<div class="bit paper">{re.sub("<(/?)h4>", r"<\1b>", cut(r"""<div class="idea">(.*?)</div>"""))}</div>'
    if kind == 'mail': return f'<div class="bit bit-m"><p class="bit-s">{cut(rf"""id="{name}-s">(.*?)</b>""")}</p>{cut(rf"""id="{name}-b">(.*?)</div>""")}</div>'
    if kind == 'words': return '<div class="bit bit-w">' + ''.join(f'<div>{cut(rf"""id="{n}-b">(.*?)</div>""")}</div>' for n in name.split()) + '</div>'
    if kind == 'cv': return f'<div class="bit bit-c">{re.sub("<(/?)h4>", r"<\1b>", cut(r"""<div class="cv"[^>]*>(.*?)</div>"""))}</div>'
    if kind == 'table': return f'<div class="bit bit-t"><table>{cut(r"<table>(.*?)</table>")}</table></div>'
    sys.exit(f'The site was not built. {p["address"]} asks for a piece of the kind "{kind}".')
def shown_cards(pages):
    """Cards that show what is inside. The link is the name; the piece is there to be seen, so it is not read out twice."""
    return '<ul class="cards bits">' + ''.join(f'<li><div class="bit-f" aria-hidden="true">{piece(p)}</div><h2><a href="{p["address"]}">{esc(p["name"])}</a></h2><p>{esc(p["card"])}</p></li>' for p in pages) + '</ul>'
CHART = read('logic', 'peek-chart.svg').strip()
def results(pages, tag='h3'):
    """The cards of the tools, each with a small piece of what it gives."""
    def peek(p):
        if not p.get('peek'): return ''
        if p['peek'] == 'chart': return f'<div class="peek">{CHART}</div>'
        label, _, words = p['peek'].partition('|')
        return f'<div class="peek"><span>{esc(label.strip())}</span><b>{esc(words.strip())}</b></div>'
    return '<ul class="cards with-peek">' + ''.join(f'<li><a href="{p["address"]}">{peek(p)}<{tag}>{esc(p["name"])}</{tag}><p>{esc(p["card"])}</p></a></li>' for p in pages) + '</ul>'

def page(address, title, desc, body, changed='', trail=(), schema=(), head='', script='', share='/img/og.png', kind='website', own=''):
    """One page. `own` names its files in site/logic/pages. `address` is '/', '/name.html' or '/folder/name/'. `changed` is the day its words last
    changed; a page with none is kept out of search engines and out of the sitemap."""
    here = ' aria-current="page"'
    files = part(own) if own else {}
    links = ''.join(f'<a href="{a}"{here if a == address else ""}>{l}</a>' for a, l in NAV)
    if HUBS:
        links += (f'<details class="more"><summary>Resources{ic("down")}</summary><div>'
                  + ''.join(f'<a href="{h["address"]}"{here if h["address"] == address else ""}><b>{esc(h["name"])}</b><span>{esc(h["card"])}</span></a>' for h in HUBS) + '</div></details>')
    is_hiring = address == '/hiring.html'
    cta, cta_label = (((INVITE_HIRING if is_hiring else INVITE), 'Ask for an invite') if HAS_INVITES
                      else ((SIGN_IN_HIRING if is_hiring else SIGN_IN), 'Invited? Sign in') if IS_PRIVATE else ('/start.html', 'Get early access'))
    more = (f'<a href="{SIGN_IN}">Sign in</a>' if HAS_INVITES else '') if IS_PRIVATE else '<a href="/leave.html">Leave the list</a>'
    more += ''.join(f'<a href="/{name}.html">{label}</a>' for name, label in PUBLISHED)
    # The address of the notice stands here too, when it is set and is another one: see SUPPORT and CONTACT above.
    if CONTACT and CONTACT != SUPPORT: more += f'<a href="mailto:{esc(CONTACT)}">{esc(CONTACT)}</a>'
    # Every hub by name, so a new one adds one line. A phone shows only these; a wide screen has room for some of their pages.
    resources, column = '', lambda title, pages, c='': f'<div{c}><h2>{title}</h2>' + ''.join(f'<a href="{p["address"]}">{esc(p["name"])}</a>' for p in pages) + '</div>'
    if HUBS:
        resources = column('Resources', [*HUBS, *(p for p in CONTENT.values() if p['kind'] == 'list')]) + ''.join(column(esc(h['name']), children(h)[:5], ' class="big-only"') for h in [h for h in HUBS if h.get('cards') != 'no' and children(h)][:2])
    if not changed: head += '\n<meta name="robots" content="noindex">'
    if SITE:
        full = esc(SITE + address)
        if changed:
            LISTED[address] = changed
            head += f'\n<link rel="canonical" href="{full}">'
        head += f'''
<meta property="og:url" content="{full}">
<meta property="og:image" content="{esc(SITE + share)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">'''
        things = list(schema)
        if trail: things.append({'@type': 'BreadcrumbList', 'itemListElement': [
            {'@type': 'ListItem', 'position': i, 'name': n, **({'item': SITE + a} if a != address else {})} for i, (a, n) in enumerate([('/', 'Home'), *trail], 1)]})
        if things and changed: head += data(*things)
    title, desc = esc(title), esc(desc)
    write(address.lstrip('/') + ('index.html' if address.endswith('/') else ''), f'''<!DOCTYPE html>
<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="{desc}">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
<meta property="og:type" content="{kind}">
<meta property="og:site_name" content="Rolish">
<meta name="theme-color" content="#FFFFFF">
<link rel="icon" href="/img/icon.svg" type="image/svg+xml">
<link rel="icon" href="/img/icon-96.png" sizes="96x96" type="image/png">
<link rel="apple-touch-icon" href="/img/icon-180.png">
<link rel="preload" href="/img/fonts/figtree.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{CSS}">{f'<link rel="stylesheet" href="{files["css"]}">' if 'css' in files else ''}
<script src="{JS}" defer></script>{f'<script src="{files["js"]}" defer></script>' if 'js' in files else ''}{f'<script src="{script}" defer></script>' if script else ''}{head}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="nav">
  <div class="wrap nav-in">
    <a class="brand" href="/"><img src="/img/logo.svg" alt="Rolish home" width="120" height="26"></a>
    <nav class="links" id="links" aria-label="Main">{links}</nav>
    <a class="btn small" href="{cta}">{cta_label}</a>
    <button class="menu js-only" type="button" aria-label="Menu" aria-controls="links" aria-expanded="false">{ic('menu', 'open')}{ic('x', 'shut')}</button>
  </div>
</header>
<noscript><nav class="plain" aria-label="Pages">{links}</nav></noscript>
<main id="main" tabindex="-1">
{body}
</main>
<footer>
  <div class="wrap">
    <div class="foot-g">
      <div class="foot-b"><a class="brand" href="/"><img src="/img/logo-white.svg" alt="Rolish home" width="120" height="26"></a><p class="big-only">Helps people in India apply for jobs with an idea, not just a resume.</p></div>
      <div><h2>Rolish</h2><a href="/">Job seekers</a><a href="/hiring.html">Hiring teams</a><a href="/insiders.html">Insiders</a><a href="/pricing.html">Pricing</a>{JOB_FOOT}</div>
      {resources}<div><h2>Trust</h2><a href="/trust.html">How it works</a><a href="/trust.html#data">Your data</a><a href="/start.html">{'Private testing' if IS_PRIVATE else 'Early access'}</a>{more}<a href="mailto:{esc(SUPPORT)}">{esc(SUPPORT)}</a></div>
    </div>
    <p class="legal"><span>© 2026 Rolish. Built in India.</span></p>
  </div>
</footer>
</body>
</html>
''')

# ------------------------------------------------------------------ layouts for content pages
QUIET = '<p class="quiet">' + JOB_LINE + 'Rolish helps people in India apply for jobs with an idea, not just a resume. It is in private testing. <a href="/">See how it works</a><br>Found a wrong fact, or a question we did not answer? Write to ' + MAIL + '</p>'
def with_contents(body):
    """Gives each h2 an address, and makes the list that stands beside the words."""
    heads = []
    def name(m):
        given = re.search(r'\bid="([^"]+)"', m[1])
        slug = given[1] if given else re.sub(r'[^a-z0-9]+', '-', html_escape.unescape(re.sub(r'<[^>]+>', '', m[2])).lower()).strip('-')
        heads.append((slug, re.sub(r'<[^>]+>', '', m[2])))
        return m[0] if given else f'<h2 id="{slug}"{m[1]}>{m[2]}</h2>'
    body = re.sub(r'<h2([^>]*)>(.*?)</h2>', name, body, flags=re.S)
    toc = ''.join(f'<li><a href="#{s}">{h}</a></li>' for s, h in heads)
    return body, f'<nav class="toc" aria-label="On this page"><details><summary>On this page</summary><ol>{toc}</ol></details></nav>' if len(heads) > 2 else ''

def reading(body, after=''):
    body, toc = with_contents(body)
    kind = '' if toc else ' plain'
    if toc and 'class="table vs' in body: kind = ' broad'  # a comparison takes the room beside the words
    return f'<div class="wrap reading{kind}">{toc}<article class="prose">{body}{after}</article></div>'

def content(p):
    up = parent(p)
    trail = [(p['address'], p['name'])] if not up else [(up['address'], up['name']), (p['address'], p['name'])]
    checked = '' if p['kind'] == 'hub' and p.get('cards') != 'no' else f'<p class="checked">Last checked <time datetime="{p["checked"]}">{day(p["checked"])}</time>{". We make Rolish, one of the two on this page." if p["kind"] == "compare" else ""}</p>'
    top = f'<div class="wrap page-h">{crumbs(trail)}<h1>{esc(p["h1"])}</h1><p class="lede">{inline(p["intro"])}</p>{checked}</div>'
    unknown = [a for a in p['related'] if a not in CONTENT]
    if unknown: sys.exit(f'The site was not built. {p["address"]} says it is related to {", ".join(unknown)}, which is not in site/content.')
    more = f'<section class="wrap kin-s"><h2>Read next</h2>{cards([CONTENT[a] for a in p["related"]])}</section>' if p['related'] else ''
    schema = []
    if p['kind'] == 'hub':
        first, marked_here, after = p['body'].partition('<!--cards-->')
        # "cards: no" is for a hub whose own words list its pages, at the full width.
        body = (f'{top}<div class="wrap">{first}{results(sorted((c for c in children(p) if c["address"] != p.get("top")), key=lambda c: c.get("order", "9")), "h2")}</div><div class="hub-after">{reading(after, QUIET)}</div>' if marked_here
                else f'{top}<div class="wrap prose wide">{with_contents(p["body"])[0]}</div>' if p.get('cards') == 'no'
                else f'{top}<div class="wrap">{(shown_cards if all(c.get("piece") for c in children(p)) else cards)(children(p))}</div>' + (reading(p['body']) if p['body'] else '')) + ('' if marked_here else f'<div class="wrap">{QUIET}</div>')
    else:
        # A tool stands before the first heading, at the full width.
        cut = re.search(r'<h2' if p['kind'] == 'tool' else r'<h2>', p['body']) if p['kind'] in ('tool', 'list') else None
        tool, words = (p['body'][:cut.start()], p['body'][cut.start():]) if cut else ((p['body'], '') if p['kind'] == 'tool' else ('', p['body']))
        body = top + (f'<div class="wrap">{tool}</div>' if tool else '') + (reading(words, QUIET) if words else '') + more
    if p['kind'] == 'guide': schema = [{'@type': 'Article', 'headline': p['h1'], 'datePublished': p['published'], 'dateModified': p['checked'], 'inLanguage': 'en-IN',
        'image': SITE + p.get('share', '/img/og.png'), 'mainEntityOfPage': SITE + p['address'], 'publisher': {'@type': 'Organization', '@id': SITE + '/#org', 'name': 'Rolish', 'url': SITE + '/'}}]
    if p['kind'] == 'tool': schema = [{'@type': 'WebApplication', 'name': p['name'], 'url': SITE + p['address'], 'description': p['description'], 'applicationCategory': 'BusinessApplication',
        'operatingSystem': 'Any', 'offers': {'@type': 'Offer', 'price': 0, 'priceCurrency': 'INR'}}]
    script = ''
    if p['script']:
        with open(p['script'], encoding='utf-8') as f: words = marks.script(f.read())
        write(p['address'].lstrip('/') + 'page.js', words); script = f'{p["address"]}page.js?v={stamp(words)}'
    page(p['address'], p['title'], p['description'], body, changed=p['checked'], trail=trail, schema=schema, script=script,
         share=p.get('share', '/img/og.png'), kind='article' if p['kind'] == 'guide' else 'website')

if os.path.isdir(os.path.join(HERE, 'content', 'files')): shutil.copytree(os.path.join(HERE, 'content', 'files'), os.path.join(OUT, 'files'), dirs_exist_ok=True)

# ------------------------------------------------------------------ pieces the pages below share
# The day the words of each page last changed. Set it by hand when you change them; the sitemap tells it
# to search engines, so it must be true.
CHANGED = {'home': '2026-12-30', 'hiring': '2026-12-30', 'trust': '2026-12-30', 'pricing': '2026-12-30', 'policies': '2026-12-30', 'privacy': '2026-12-30'}

def picture(name, alt, sizes, small=None, below=700, eager=False, c=''):
    """A picture from site/img, at its true shape so nothing moves as it loads. `small` is another crop for phones."""
    def shape(file):
        with open(os.path.join(HERE, 'img', file), 'rb') as f: b = f.read(30)
        return (int.from_bytes(b[26:28], 'little') & 0x3fff, int.from_bytes(b[28:30], 'little') & 0x3fff) if b[12:16] == b'VP8 ' else sys.exit(f'{file} is not a plain WebP')
    big = f'{name}-1240.webp' if os.path.exists(os.path.join(HERE, 'img', f'{name}-1240.webp')) else f'{name}.webp'
    w, h = shape(big)
    sets = f' srcset="/img/{name}-760.webp 760w, /img/{big} 1240w" sizes="{sizes}"' if big != f'{name}.webp' else ''
    source = ''
    if small:
        sw, sh = shape(small + '.webp'); source = f'<source media="(max-width: {below}px)" srcset="/img/{small}.webp" width="{sw}" height="{sh}">'
    load = 'fetchpriority="high"' if eager else 'loading="lazy" decoding="async"'
    img = f'<img src="/img/{big}"{sets} width="{w}" height="{h}" alt="{esc(alt)}" {load}>'
    return f'<picture{f" class={c}" if c else ""}>{source}{img}</picture>'

def shown(picture_html, caption, c=''):
    return f'<figure class="shot {c}">{picture_html}<figcaption>{caption}</figcaption></figure>'

def act(label='Get early access', to='/start.html', more='', more_label=''):
    """The action of a page once sign-ups are open. See door() for while they are not."""
    second = f'<a class="btn line" href="{more}">{more_label}</a>' if more else ''
    return f'<div class="cta"><a class="btn" href="{to}">{label}</a>{second}</div>'
def door(c='', hiring=False):
    """While Rolish is private: the way in there really is today, and never one that is not."""
    to, label = ((INVITE_HIRING if hiring else INVITE), 'Ask for an invite') if HAS_INVITES else ((SIGN_IN_HIRING if hiring else SIGN_IN), 'Invited? Sign in')
    # Beside another button, a phone leaves it out: the header has the same one.
    return f'<a class="btn {c}{" big-only" if c == "line" else ""}" href="{to}">{label}</a>'
STAGE = 'private testing' if IS_PRIVATE else 'early access'
OPENS = 'In private testing, by invitation. Free today.' if IS_PRIVATE else 'Opening in small groups. Free during early access, and no card is asked for.'

def facts(items, c='', level=3):
    return f'<ul class="facts {c}">' + ''.join(f'<li><h{level}>{h}</h{level}><p>{p}</p></li>' for h, p in items) + '</ul>'
def rows(items):
    return '<dl class="rows">' + ''.join(f'<div><dt>{h}</dt><dd>{p}</dd></div>' for h, p in items) + '</dl>'
def questions(items):
    """The short answer stands beside the question, so nobody has to open anything to be answered. What opens is the rest of it."""
    return '<div class="faq short">' + ''.join(f'<details><summary><span>{q}<em>{short}</em></span>{ic("down")}</summary><p>{a}</p></details>' for q, short, a in items) + '</div>'
def head(h, p='', c=''): return f'<div class="head {c}"><h2>{h}</h2>{f"<p>{p}</p>" if p else ""}</div>'
def hero(h, lede, below, photo='', caption=''):
    """The top of a page: large words on the left, what to do about them on the right, the thing itself under both."""
    shot = f'<div class="wrap"><figure class="top-f">{photo}{f"<figcaption>{caption}</figcaption>" if caption else ""}</figure></div>' if photo else ''
    return f'<section class="top"><div class="wrap"><h1>{h}</h1><div class="top-w"><p class="lede">{lede}</p>{below}</div></div>{shot}</section>'

# The yellow page, drawn small. It stands for the page a candidate sends, and for nothing else.
LEAF = '<svg class="leaf" viewBox="0 0 40 50" aria-hidden="true"><path class="leaf-p" d="M0 0h40v50H0z"/><path d="M7 11h17M7 20h26M7 28h26M7 36h15"/></svg>'

# What anyone can use on this site today, with no account: address, and the words of its link.
FREE = [('/resume-templates/', 'No resume yet', 'Start from a ready template', 'Thirty types of work', 'Word and PDF, no login'),
        ('/tools/resume-checker/', 'Resume is ready', 'Find the numbers it leaves out', None, None), ('/tools/interview-questions/', 'Interview coming up', 'See what they are likely to ask', None, None),
        ('/tools/follow-up-email/', 'No reply since the interview', 'Write the follow-up', None, None), ('/tools/in-hand-salary-calculator/', 'Got an offer', 'See the pay that reaches your bank', None, None),
        ('/tools/before-you-resign/', 'About to resign', 'Get your dates and dues right', None, None)]
def free_links():
    """By where the reader is today, which they know, and not by the name of a tool, which they do not. Each card shows a piece of what comes out."""
    def one(to, when, what, label, piece):
        if label is None: label, _, piece = CONTENT[to]['peek'].partition('|')
        return f'<li><a href="{to}"><span class="hv-w">{when}</span><b>{what}</b><span class="hv-p"><i>{esc(label.strip())}</i><em>{esc(piece.strip())}</em></span></a></li>'
    return '<ol class="have">' + ''.join(one(*f) for f in FREE) + '</ol>'

def ends(kind='seeker'):
    """The end of a page: the next step for the reader of that page, not the same words everywhere."""
    see = '<a class="btn" href="/#sample">See a sample page</a>'
    if IS_PRIVATE and kind in ('seeker', 'trust', 'pricing', 'insiders'):
        wait = ('Rolish is in private testing. Ask for an invite, and we write to you when there is a place.' if HAS_INVITES
                else 'Pick where you are today. Each tool opens straight away, with no account.')
        if kind == 'pricing': return f'<section class="end"><div class="wrap"><div class="end-w"><div><h2>Start with what is open</h2><p>{wait if HAS_INVITES else "Rolish is in private testing. The free tools are open to everyone."}</p></div></div><div class="cta"><a class="btn" href="/tools/">See the free tools</a>{door("line")}</div></div></section>'
        return f'''<section class="end free-s"><div class="wrap"><div class="end-w"><div><h2>Start with a free tool</h2><p>{wait}</p></div></div><div class="cta">{door("" if HAS_INVITES else "line")}</div>{free_links()}</div></section>'''
    h, p, b = {
      'seeker': ('Try Rolish', 'Join the list. We write to you when your group opens.', '<a class="btn" href="/start.html">Get early access</a>'),
      'hiring': (('Hire with Rolish', 'Tell us you are hiring, and we write to you when there is a place.' if HAS_INVITES else 'Rolish is in private testing with invited teams. If you were invited, sign in with your work email. Your company is reviewed before the first application can arrive.',
                  door(hiring=True) + '<a class="btn line" href="/trust.html#teams">How teams are checked</a>') if IS_PRIVATE
           else ('Hire with Rolish', 'Tell us where you work. We write to you when hiring teams are let in.', '<a class="btn" href="/start.html?as=hiring">Ask for hiring access</a>')),
      'trust': ('Now see what it writes', 'A case study for one job, with the place each fact came from.', see),
      'pricing': ('Know what you are getting', 'What Rolish does by itself, what waits for you, and what it never does.', '<a class="btn" href="/trust.html">See how it works</a>'),
      'insiders': ('Know someone there? Bring an idea', 'A case study about their team’s work gives your friend something worth passing on.', see),
    }[kind]
    return f'<section class="end"><div class="wrap"><div class="end-w"><div><h2>{h}</h2><p>{p}</p></div></div><div class="cta">{b}</div></div></section>'

# Everything a product example shows must be something the app does today. See docs/DECISIONS.md.
# ------------------------------------------------------------------ job seekers
LINES = '<svg viewBox="0 0 200 84" aria-hidden="true"><path d="M0 6h118M0 26h200M0 46h200M0 66h146"/></svg>'
def ref(n, at='src'): return f'<a class="ref" href="#{at}{n}" aria-label="Source {n}">{n}</a>'
def sheet(who, to, title, parts, c='', label='A sample page'):
    """The yellow page itself, in words that can be read and selected."""
    return f'<article class="paper {c}" aria-label="{label}"><header><b>{who}</b><span>{to}</span></header><h3>{title}</h3>' + ''.join(f'<h4>{h}</h4><p>{p}</p>' for h, p in parts) + '</article>'
DATA = {
 'gmail': ('Your Gmail', 'Google’s permission covers all your email, because it offers nothing narrower for reading replies. Rolish opens only the conversations it started for you. Disconnect at any time, and the replies it read are deleted.'),
 'pay': ('What you earn', 'Kept apart from your profile, with the least you would accept. No hiring team sees either, and no AI model is given them.'),
 'resume': ('Your resume', 'Claude, an AI model made by Anthropic, reads it to find roles and write drafts. Anthropic does not train its models on it.'),
 'linkedin': ('Your LinkedIn', 'Rolish never signs in to it. It writes a message, and you send it. If you upload your connections file, the email addresses in it are dropped.'),
}
# Google's permission is wider than what Rolish does with it. The picture shows the difference.
INBOX = '''<figure class="inbox"><div role="img" aria-label="An inbox of six emails. Google’s permission covers all six. Rolish opens one: the reply from a hiring manager to an idea it sent for you."><p>Your inbox</p><ul><li><i></i><i></i></li><li><i></i><i></i></li><li class="open"><b>Hiring manager</b><span>Re: One idea for the role</span></li><li><i></i><i></i></li><li><i></i><i></i></li><li><i></i><i></i></li></ul></div>
  <figcaption><span class="k all">Google’s permission</span><span class="k one">Rolish opens</span></figcaption></figure>'''
def who_part():
    return f'''<section id="who"><div class="wrap split">
  {head('Who is behind Rolish')}
  <div class="say"><p>Rolish is independent and built in India. It is in {STAGE} with {'invited people' if IS_PRIVATE else 'small groups of people'}.</p>
  <p>Write to us at {MAIL}.</p></div>
</div></section>'''

FAQ = [
 ('Where do the jobs come from?', 'Companies’ own job boards.', 'A few dozen companies, most of them in technology. Companies can also post on Rolish, and you can add a job you found yourself. Each job shows what it needs beside what you have done.'),
 ('Is this mass emailing?', 'No. One job, one email, people you chose.', 'Each email is about one job or one company, and goes only after you read it. Through Rolish, one person gets at most one new pitch a week, whoever is sending, and a shared careers inbox at most ten a day.'),
 ('How does it know who to write to?', 'From the job post first.', 'It starts with the name or address in the job post, or a careers address on the company’s own website. If those name nobody, it may ask Hunter, a service that finds work addresses. You see who it is, why, and where the address came from before anything goes. It never makes up a name.'),
 ('Will my current employer find out?', 'Not from Rolish, unless you write to them.', 'It writes only to the people you approve, about jobs you chose. It never posts about your search, and hiring teams can find you only if you turn that on. It starts off.'),
 ('Who is behind Rolish?', 'It is independent, and built in India.', f'Rolish is in {STAGE}. Write to us at {MAIL}.'),
 ('What if the AI gets me wrong?', 'You read every word before it goes.', 'A second check compares each claim about you with your profile and removes what it cannot back. It can still make mistakes, so change or cut any line.'),
]
# ------------------------------------------------------------------ the first page. Its words are in logic/pages/home.html
def radios(name, items):
    return '<div>' + ''.join(f'<label><input type="radio" name="{name}" value="{v}"{" checked" if i == 0 else ""}><span>{l}</span></label>' for i, (v, l) in enumerate(items)) + '</div>'
# name, on now, words when on, words when off
YOURS = [
 ('Read replies to what I sent', True, 'Rolish opens only the conversations it started for you, and nothing else in your Gmail.', 'Rolish is disconnected from Gmail. The replies it had read are deleted.'),
 ('Send me jobs on weekday mornings', True, 'Up to three that fit you. On a day with nothing new, no email comes.', 'No email. The jobs are still there when you open Rolish.'),
 ('Let hiring teams find me', False, 'Teams see your work, not your name. The name shows only when both sides say yes.', 'Nobody can search for you. Every account starts this way.'),
]
# name, what is true, what is said when somebody tries
NEVER_ON = [
 ('Send without asking me', 'No email, follow-up or reply leaves without your yes.', 'It does not move. An email leaves only when you press Send, each time.'),
 ('Show a hiring team what I earn', 'Your pay is kept apart, and no AI model is given it.', 'It does not move. Hiring teams have no place where it could show.'),
 ('Sign in to my LinkedIn', 'Rolish never asks for that password.', 'It does not move. You send every LinkedIn message yourself.'),
 ('Apply to hundreds of jobs for me', 'One job, one case study, one person you chose.', 'It does not move. One person gets at most one new pitch a week through Rolish, whoever is sending.'),
]
def switches():
    return (''.join(f'<li><button class="swt" type="button" role="switch" aria-checked="{"true" if on else "false"}" aria-labelledby="sw{i}" aria-describedby="sd{i}" data-on="{esc(yes)}" data-off="{esc(no)}" disabled></button><div><b id="sw{i}">{name}</b><p id="sd{i}" aria-live="polite">{yes if on else no}</p></div></li>' for i, (name, on, yes, no) in enumerate(YOURS))
          + ''.join(f'<li><button class="swt never" type="button" role="switch" aria-checked="false" aria-labelledby="sn{i}" aria-describedby="nd{i}" data-no="{esc(tried)}" disabled><i></i></button><div><b id="sn{i}">{name}</b><p id="nd{i}" aria-live="polite">{true}</p></div></li>' for i, (name, true, tried) in enumerate(NEVER_ON)))
# The resumes to turn through on the home page, on paper and on the web: change logic/looks.json and nothing else.
with open(os.path.join(HERE, 'logic', 'looks.json'), encoding='utf-8') as f: LOOKS = json.load(f)
def looks(kind):
    return ''.join(f'<label><input type="radio" name="look" value="{esc(l["name"])}"{" checked" if kind == "paper" and i == 0 else ""}><span>{esc(l["name"])}<small>{esc(l["who"])}</small></span></label>' for i, l in enumerate(LOOKS[kind]))
def rack():
    def one(kind, l):
        words = f'A resume of the type {l["name"]}, for {l["who"]}' if kind == 'paper' else f'A resume on the web in the {l["name"]} design, made for {l["who"]}'
        small = l['file'] + '-m' if os.path.exists(os.path.join(HERE, 'img', l['file'] + '-m.webp')) else None
        return f'<figure{" class=w" if kind == "web" else ""} data-l="{esc(l["name"])}">{picture(l["file"], words, "", small)}</figure>'
    return ''.join(one(kind, l) for kind in ('paper', 'web') for l in LOOKS[kind])
def wave():
    """A drawing of somebody speaking, the first two thirds of it already said."""
    tall = [round(10 + 46 * abs(math.sin(i * 1.7) * math.sin(i * .37 + .6)) + (i * 7 % 9)) for i in range(72)]
    return '<svg viewBox="0 0 572 72" preserveAspectRatio="none">' + ''.join(f'<rect{"" if i < 47 else " class=later-w"} x="{i * 8}" y="{36 - h / 2:g}" width="4" height="{h}" rx="2"/>' for i, h in enumerate(tall)) + '</svg>'
# The companies whose open jobs Rolish reads, set as type. The count is in logic/jobs.json, made by logic/make-jobs.ts.
# They are not customers, so the page says that in plain words beside them, and never shows a logo.
JOBS_FILE = os.environ.get('ROLISH_JOBS_FILE') or os.path.join(HERE, 'logic', 'jobs.json')
JOBS_KEEP_DAYS = 21   # the same as in logic/jobs.mjs, which applies it again when the page is opened
JOBS_NAMES = ['Paytm', 'Okta', 'MongoDB', 'Zscaler', 'Meesho', 'Databricks', 'Stripe', 'InMobi', 'Razorpay', 'GitLab', 'CRED', 'OpenAI', 'Snowflake', 'Groww']
JOBS_PLAIN = 'Open jobs in India, read from companies’ own job pages'
def jobs_count():
    """The count, or None when there is no file, or it is too old to show."""
    if not os.path.exists(JOBS_FILE): return None
    with open(JOBS_FILE, encoding='utf-8') as f: d = json.load(f)
    if sum(c['jobs'] for c in d['byCompany']) != d['jobs'] or len(d['byCompany']) != d['companies']: raise SystemExit('logic/jobs.json does not add up')
    d['isOld'] = (datetime.date.today() - datetime.date.fromisoformat(d['counted'])).days > JOBS_KEEP_DAYS
    return d
def board():
    d = jobs_count(); has = bool(d) and not d['isOld']
    size = lambda n: next(i for i, least in enumerate((100, 50, 30, 15, 0), 1) if n >= least)
    every = d['byCompany'] if d else [{'name': n, 'jobs': 0} for n in JOBS_NAMES]
    names = ''.join(f'<li class="z{size(c["jobs"]) if d else 3}"><span class="co">{esc(c["name"])}' + (f'<span class="ct"><span class="sr">, </span>{c["jobs"]}<span class="ct-w"> open jobs</span></span>' if has else '') + '</span></li>' for c in every)
    title, day, extra = JOBS_PLAIN, '', ''
    if has:
        title = f'Over {d["jobs"] // 100 * 100:,} open jobs in India, read from {d["companies"]} companies’ own job pages'
        day = datetime.date.fromisoformat(d['counted']); day = f'{day.day} {day:%B %Y}'
        extra = f'<p class="bd-d" id="boardSay">Counted on {day}, with remote jobs open to India.' + (f' {d["newThisWeek"]} were posted in the week before, by the companies’ own dates.' if d['newThisWeek'] else '') + '</p>'
    # One dot for each job. The names below are the whole section without a script; the script draws the dots and sorts them.
    draw = ('<div class="dt-b js-only"><p id="dotsBy">Sort them by</p><div role="group" aria-labelledby="dotsBy">' + ''.join(f'<button type="button" data-by="{k}" aria-pressed="{"true" if k == "company" else "false"}">{l}</button>' for k, l in [('company', 'Company'), ('place', 'City'), ('work', 'Kind of work')])
            + '</div></div>') if has and d.get('places') else ''
    data = f'<script type="application/json" id="dotsData">{json.dumps({k: d[k] for k in ("places", "works", "byCompany")}, ensure_ascii=False, separators=(",", ":"))}</script>' if draw else ''
    return (f'<section class="board" id="jobs"' + (f' data-counted="{d["counted"]}" data-plain="{JOBS_PLAIN}"' if has else '') + f'><div class="wrap"><div class="dt-h"><h2>{title}</h2>{draw}</div>'
            f'<ul class="names" id="names">{names}</ul>{data}<div class="bd-n">{extra}<p class="not-ours">These companies are not customers or partners of Rolish, and Rolish is not affiliated with them. It reads the jobs they publish. You write to them yourself.</p></div></div></section>')
# Each of these can be tried or read on the spot. The link goes to the proof.
# Each has a small drawing of the thing itself, which says nothing the words do not.
CHECKED = [
 ('Nothing is sent until you press Send', '/trust.html#waits', 'See the screen it waits on', '<span class="p-mail"><i>To: the hiring manager</i><u></u><u></u><u></u><b>Send</b><em>Waiting for you</em></span>'),
 ('Each claim it drafts about you is traced to your resume or profile', '#sample', 'Follow the lines on a sample', '<span class="p-tie"><i>Ran weekly calls with 30 customers</i><svg viewBox="0 0 90 60"><path d="M4 14C46 14 44 46 82 46"/><circle cx="84" cy="46" r="5"/></svg><i>Your resume, line 3</i></span>'),
 ('The resume check makes 0 internet requests', '#check', 'Try it and watch the counter', '<span class="p-zero"><b>0</b><i>requests while you type</i></span>'),
 ('You can delete your account and your data', '/trust.html#leaving', 'Read what goes, and when', '<span class="p-del"><i>Resume</i><i>Pitches</i><i>Replies</i></span>'),
 ('The free tools ask for no account', '/tools/', 'Open one now', '<span class="p-door"><i>Email</i><i>Password</i></span>'),
]
CHECKED_HIRING = [
 ('A person at Rolish reviews each company before it receives an application', '#checks', 'See what is checked', ''),
 ('Everyone who posts or reads proves a work email, again every 90 days', '/trust.html#teams', 'Read how', ''),
 ('Each application opens with the idea, and the resume is behind it', '#ideas', 'Turn one over', ''),
]
def proofs(title, items, c=''):
    return f'<section class="proof{c}" id="proof"><div class="wrap"><h2>{title}</h2><ul>' + ''.join(f'<li><a href="{to}">{f"""<span class="p-pic" aria-hidden="true">{pic}</span>""" if pic else ""}<b>{what}</b><span class="go">{see}</span></a></li>' for what, to, see, pic in items) + '</ul></div></section>'
# A practice question with a clock. Three from the app's own bank, with its own good lengths: see logic/practice.test.mjs.
PRACTICE = json.loads(read('logic', 'practice.json'))
# What stands around a pitch in the app. Each was read in app/src/modules before it was written here: market, company-pages, doors, resumes/linkedin, debrief.
ALSO = [
 ('Your market', 'Change the role, the city or your years, and see how many open jobs fit. It also shows which one skill would open more of them.'),
 ('Company pages', 'The open jobs by team, what the postings ask for, and the pay they state.'),
 ('The same case, sent another way', 'Shaped for LinkedIn, WhatsApp, a cover letter, or the questions in a company’s own form. You send it.'),
 ('Your LinkedIn, rewritten', 'A headline, an About section and lines for each job, from your own resume. Set them beside what you have now, and paste what you like.'),
 ('After the interview', 'Note what they asked and what you promised. A thank-you mail is put together from your own notes.'),
]
def home():
    sample = pages.facts('product', 'razorpay')
    words = pages.fill('home.html', {
      'seen': day(pages.PITCHES['seen']), 'door': door(), 'opens': OPENS, 'board': board(), 'proofs': proofs('Five things you can check yourself', CHECKED),
      'works': radios('work', [(k, p['label']) for k, p in pages.PITCHES['people'].items()]), 'companies': radios('company', [(k, c['label']) for k, c in pages.PITCHES['companies'].items()]),
      'ways': ''.join(f'<button type="button" role="tab" id="t-{k}" aria-controls="way-{k}" aria-selected="{"true" if i == 0 else "false"}">{l}</button>' for i, (k, l) in enumerate([('email', 'Email'), ('linkedin', 'LinkedIn'), ('whatsapp', 'WhatsApp'), ('letter', 'Cover letter')])),
      'pr_q': PRACTICE[0]['q'], 'pr_len': PRACTICE[0]['say'], 'pr_needs': ''.join(f'<li><label><input type="checkbox" class="js-only"><span>{n}</span></label></li>' for n in PRACTICE[0]['needs']), 'also': rows(ALSO),
      'wave': wave(), 'switches': switches(), 'papers': looks('paper'), 'webs': looks('web'), 'rack': rack(), 'faq': questions(FAQ)}, sample)
    tool = part_tool('/tools/resume-checker/')
    return words.replace('id="check"', f'id="check" data-tool="{tool}"') + JOB_HOME + ends()
def part_tool(address):
    """A tool of site/content used on another page: the address of its own script."""
    with open(CONTENT[address]['script'], encoding='utf-8') as f: words = marks.script(f.read())
    return f'{address}page.js?v={stamp(words)}'
ORG = {'@type': 'Organization', '@id': SITE + '/#org', 'name': 'Rolish', 'url': SITE + '/', 'logo': SITE + '/img/icon-180.png', 'description': 'A job-hunting platform for people looking for work in India.',
       'contactPoint': {'@type': 'ContactPoint', 'contactType': 'customer support', 'email': SUPPORT}}
WEB = {'@type': 'WebSite', '@id': SITE + '/#site', 'name': 'Rolish', 'url': SITE + '/', 'inLanguage': 'en-IN', 'publisher': {'@id': SITE + '/#org'}}

page('/', 'Rolish: find jobs in India and pitch the hiring manager',
     'Rolish finds jobs that fit you, drafts a case study of how you would do the work, and sends it from your own Gmail after you approve it.',
 home(), changed=CHANGED['home'], schema=[ORG, WEB], own='home')

# ------------------------------------------------------------------ hiring
# What pay is counted by follows the kind of work, as in the app: posted-pay.ts and roles.ts.
PAYS = {'full time': ['₹18 to 22 lakh a year', '₹26 to 32 lakh a year', '₹40 to 50 lakh a year'],
        'on contract for 3 months': ['₹1,50,000 to 1,80,000 a month', '₹8,000 to 10,000 a day'],
        'for a one-off project': ['₹2,50,000 to 3,00,000 for the project', '₹9,000 a day']}
PEOPLE = json.loads(pages.read('people.json'))
SCORED = ['Knows our kind of shop', 'Has done it before', 'Explains it clearly']
def hiring():
    choice = lambda key, label, options: f'<select data-d="{key}" aria-label="{label}">' + ''.join(f'<option>{o}</option>' for o in options) + '</select>'
    say = ('I need a ' + choice('who', 'Role', ['Product Designer', 'Product Manager', 'Backend Engineer', 'Content Writer']) + ' ' + choice('type', 'Kind of work', list(PAYS)) + ', '
           + choice('place', 'Place', ['remote in India', 'on site in Bengaluru', 'hybrid in Bengaluru']) + ', with ' + choice('years', 'Experience', ['3 to 6 years', '1 to 3 years', '6 to 10 years']) + ' of experience, for '
           + '<select data-d="pay" id="pay" aria-label="Pay">' + ''.join(f'<option data-for="{t}">{p}</option>' for t, ps in PAYS.items() for p in ps) + '</select>, to '
           + choice('problem', 'The work', ['make refunds simple', 'help small shops get paid on time', 'rebuild the sign-up']) + '.')
    person = lambda p: f'''<article class="turn{" now" if p is PEOPLE[0] else ""}" id="{p['id']}" data-name="{p['name']}" aria-label="{p['name']}"><div class="turn-in">
      <div class="face front"><header><b>{p['name']}</b><span>{p['city']}</span></header><h3>{p['title']}</h3><h4>What I noticed</h4><p>{p['noticed']}</p><h4>What I would do first</h4><p>{p['first']}</p><h4>What I have done before</h4><p>{p['before']}</p></div>
      <div class="face back"><header><b>The resume</b><span>Notice: {p['notice']}</span></header><h3>{p['name']}</h3><p>{p['job']}</p><ul>{"".join(f"<li>{l}</li>" for l in p['lines'])}</ul><h4>Have you worked on payments before?</h4><p>{p['answer']}</p></div></div>
      <div class="turn-b js-only"><button class="btn" type="button">Turn over for the resume</button><span>{p['job']}</span></div></article>'''
    cell = lambda key, c='': lambda p: f'<td data-who="{p["id"]}"{c}>{p[key]}</td>'
    marks_of = lambda what: lambda p: f'<td data-who="{p["id"]}"><div class="marks js-only" role="group" aria-label="{what}: {p["name"]}">' + ''.join(f'<button type="button" aria-label="{n} of 4" aria-pressed="false">{n}</button>' for n in range(1, 5)) + '</div><noscript>Marked from 1 to 4 by each of you</noscript></td>'
    rows_of = [('The idea', cell('title', ' class="big"')), ('First step', cell('first')), ('Done before', cell('before')), ('Payments before?', cell('answer')), ('Notice', cell('notice')), *((w, marks_of(w)) for w in SCORED)]
    compare = '<thead><tr><th scope="col"><span class="sr">What</span></th>' + ''.join(f'<th scope="col" data-who="{p["id"]}">{p["name"]}</th>' for p in PEOPLE) + '</tr></thead><tbody>' + ''.join(f'<tr><th scope="row">{h}</th>{"".join(make(p) for p in PEOPLE)}</tr>' for h, make in rows_of) + '</tbody>'
    try_it = '<a class="btn line" href="#role">Try posting a role</a>'
    cta = f'<div class="cta">{door(hiring=True)}{try_it}</div>' if IS_PRIVATE else act('Ask for hiring access', '/start.html?as=hiring', '#role', 'Try posting a role')
    return pages.fill('hiring.html', {'proofs': proofs('Three things that hold for every team', CHECKED_HIRING, ' light'), 'cta': cta, 'free': f'Free during {STAGE}. <a href="/pricing.html#hiring-teams">{"See the prices for later" if plans.PRICES_OPEN else "What a pass will add later"}</a>.', 'people': ''.join(map(person, PEOPLE)), 'say': say, 'compare': compare,
      'moves': ''.join(f'<button type="button" data-to="{k}" aria-pressed="false">{l}</button>' for k, l in [('short', 'Shortlist'), ('talk', 'Interview'), ('offer', 'Offer'), ('no', 'Not moving forward')]),
      'picks': ''.join(f'<button type="button" data-who="{p["id"]}" aria-pressed="false">{p["name"]}</button>' for p in PEOPLE),
      'asks': ''.join(f'<label><input type="checkbox" value="{q}"{" checked" if i == 0 else ""}><span>{q}</span></label>' for i, q in enumerate(['Have you worked on payments before?', 'How soon could you start?', 'Can you visit shops twice a month?']))}) + ends('hiring').replace('</p></div></div>', f'</p><p>A question first? Write to {MAIL}.</p></div></div>', 1)
page('/hiring.html', 'Hire from ideas, not a pile of resumes | Rolish',
     'Post a role. Candidates reply with a short email and a case study of the work, so you see how they think before the first call.',
     hiring(), changed=CHANGED['hiring'], trail=[('/hiring.html', 'Hiring teams')], own='hiring')

# ------------------------------------------------------------------ insiders. Its talks are not open, so search engines are not sent here.
# The jobs are real, from pitches.json. Nobody is named beside a real company: these are kinds of people a reader may know.
KNOW_JOBS = [(k, pages.PITCHES['companies'][k]['name'], pages.PITCHES['pitches'][f'product.{k}']['role'], c) for k, c in (('razorpay', ''), ('sarvam', ' mk-2'), ('paytm', ' mk-5'))]
KNOW = [('razorpay', 'A friend from college', 'Works at Razorpay'), ('sarvam', 'Someone you met at an event', 'Works at Sarvam AI'), ('razorpay', 'An old teammate', 'Works at Razorpay'), ('x', 'Your first manager', 'Works somewhere else'), ('x', 'A neighbour', 'Works somewhere else'), ('razorpay', 'A cousin’s friend', 'Works at Razorpay')]
# The file LinkedIn gives you, and what is taken from it.
FILE = '<figure class="file"><div role="img" aria-label="A sample connections file with four columns. First name, company and position are read. The column of email addresses is struck out."><table aria-hidden="true"><thead><tr><th>Name</th><th class="x">Email address</th><th>Company</th><th>Position</th></tr></thead><tbody>' + ''.join(f'<tr><td>{n}</td><td class="x"><i></i></td><td>{c}</td><td>{p}</td></tr>' for n, c, p in [('Farah Qureshi', 'A payments company', 'Designer'), ('Kabir Anand', 'A payments company', 'Engineer'), ('Joel D’Souza', 'A group of clinics', 'Data analyst'), ('Imran Ali', 'A food supplier', 'Sales')]) + '</tbody></table></div><figcaption><span class="eg">Example</span>The email column is dropped.</figcaption></figure>'
def steps(items): return '<ol class="file-s">' + ''.join(f'<li><h3>{h}</h3><p>{p}</p></li>' for h, p in items) + '</ol>'
page('/insiders.html', 'People you know at companies that are hiring | Rolish',
     'See which of your own connections work at a company with an open job, and talk to other candidates in small groups.',
 hero('Someone you know may already work there',
   'Rolish sets the people you know beside the jobs that are open. In Groups, candidates share jobs and answer each other. Nobody here sells a referral.',
   '<div class="cta"><a class="btn" href="#connections">See how it works</a>' + (door('line') if IS_PRIVATE else '<a class="btn line" href="/start.html">Get early access</a>') + '</div>')
 + f'''<section class="know" id="connections"><div class="wrap"><div class="know-g" id="know"><svg aria-hidden="true"></svg>
  <div><h2>Open jobs that fit you</h2><div class="jobs-k">{''.join(f'<button type="button" data-at="{k}" aria-pressed="false"><i class="mk{c}" aria-hidden="true">{n[0]}</i><span><b>{j}</b><small>{n}</small></span></button>' for k, n, j, c in KNOW_JOBS)}</div></div>
  <div><h2>People you already know</h2><ul class="folk">{''.join(f'<li data-at="{k}"><b>{n}</b><span>{w}</span></li>' for k, n, w in KNOW)}</ul></div></div>
  <p class="know-n"><span id="knowSay" role="status">Each person stands beside the job at their company.</span> <span class="fine"><span class="eg">Example</span>Real jobs, open on {day(pages.PITCHES['seen'])}. Rolish has no tie to these companies.</span></p></div></section>
<section><div class="wrap"><div class="bighead"><h2>Your own connections, beside the job</h2><p>A person inside can tell you how the team works. First you need to see that you know them.</p></div>
  <div class="file-w">{FILE}{steps([('Ask LinkedIn for your file', 'LinkedIn lets you download a list of your connections. It can take up to two days to arrive. Rolish never signs in to LinkedIn.'), ('Upload it', 'It is read once and not kept. Email addresses in it are dropped.'), ('See who you know', 'They stand beside each open job at their company. Only you see them, and you can delete them all.')])}</div>
</div></section>
<section class="tint" id="note"><div class="wrap split">
  <div>{head('A note that you send yourself')}<p>Pick a person, and Rolish fills in a short note. Ask for advice, or ask if they would refer you.</p><p>Change any word, copy it and send it on LinkedIn. Rolish does not write to your connections.</p></div>
  <div class="mail" role="group" aria-label="A sample note"><p class="mail-t"><span class="eg">Example</span>Your note to a friend</p><div class="mail-b"><p>Hi, hope you are well. I am looking at a job at Razorpay: Product Manager II - Payment Methods. Could I ask you two or three questions about the team and how it works? Ten minutes is plenty.</p></div><div class="mail-f"><span>Rolish sends nothing. You paste it and press send.</span></div></div>
</div></section>
<section id="groups"><div class="wrap split">
  <div>{head('Groups for people who are also looking')}
  {rows([('Share a job', 'One that is not right for you may be right for someone else.'), ('Ask what you would not ask in public', 'How others explained a gap, or what a second round was like.'), ('Choose your name', 'Members see the name you pick, and nothing else about you.'), ('Open, or by invitation', 'Start a group for anyone looking, or only for people you send a link.'), ('No hiring teams', 'A hiring account cannot open a group. Anyone looking for work can join an open one, so leave out what must stay private.')])}</div>
  {shown(picture('s-circle', 'A group. One member shares a job, and another asks how to explain a six month gap', '', small='s-group'), '<span class="eg">Example</span>From the app.')}
</div></section>
<section class="tint" id="sessions"><div class="wrap">{head('Later: a paid talk with someone who works there', 'Not open yet. Today nobody can be booked, and nobody is paid.')}
  <div class="ask-w"><div><h3>Fine to ask</h3><ul><li>How does the team decide what to work on?</li><li>What is the role like on an ordinary day?</li><li>How do your interviews run?</li></ul></div><div class="no"><h3>Not for sale</h3><ul><li><s>Will you refer me if I pay?</s></li><li><s>Can you get me an interview?</s></li><li><s>Which questions will they ask me?</s></li></ul></div></div><p class="ask-n">A talk is 20 or 45 minutes, and you pay for the time only. An insider is someone with a checked work email, whose employer allows it. No company secrets, and no recording.</p>{'' if IS_PRIVATE else '<p class="more-l"><a href="/start.html?as=insider">Become an insider</a></p>'}</div></section>
<section><div class="wrap split">{head('Questions people ask', f'Yours is not here? Write to {MAIL}.')}{questions([
   ('Will Rolish message my connections?', 'No, never.', 'You choose whom to write to, and you send the note yourself.'),
   ('Can I pay for a referral?', 'No.', 'If someone refers you, it is free and their own choice.'),
   ('What if I know nobody there?', 'Write to the hiring manager, with an idea.', 'That is what the rest of Rolish is for.')])}</div></section>''' + ends('insiders'), trail=[('/insiders.html', 'Insiders')], own='insiders')

# ------------------------------------------------------------------ how it works, and what happens to data
# Everything that leaves passes this screen, so the page about trust shows it.
APPROVE = lambda: shown(picture('s-approve', 'A pitch in the app, before it is sent. It says who gets it, then the email to read and edit, with the case study and the resume beside it, and a button to send it.', '', small='s-approve-m'), '<span class="eg">Example</span>From the app.')
DOES = [
 ('fits', 'Finds roles', 'From the public job boards of a few dozen companies, mostly in technology. A job site lists far more. Roles that do not suit you are set aside, where you can still see them.'),
 ('paste', 'Works on what you found', 'Paste any job. Or name a company that has posted nothing, and the work you would do there. That pitch goes by email only, and says that no job was posted. Rolish must be able to read the company’s website.'),
 ('draft', 'Writes the first draft', 'Only from the profile you confirmed, the job post and public pages. Each fact shows its source. A claim about you that it cannot back is removed.'),
 ('ask', 'Prepares you for interviews', 'It reads up on the company, with a source beside each fact, and writes questions from your own resume.'),
 ('reply', 'Watches for replies', 'A reply stops every follow-up. Visits to your page are counted, never who made them. The email carries no tracking.'),
]
# What each part looks like, drawn small. The words beside it say the same.
DRAWN = {
 'fits': '<p class="d-r"><span>They need</span><mark>Retry failed payments</mark></p><p class="d-r"><span>You did</span><mark>Cut failures to 12%</mark></p>',
 'paste': '<p class="d-in">Paste a job, or name a company<i></i></p>',
 'draft': '<p class="d-p">I cut failed payments from 18% to 12%.<sup>1</sup></p><p class="d-c"><sup>1</sup> Your resume, line 1</p>',
 'ask': '<p class="d-q">Which change did most of it?</p><p class="d-c">From line 1 of your resume</p>',
 'reply': '<p class="d-l on">They replied</p><p class="d-l"><s>Follow-up on Friday</s></p>',
 'pay': '<p class="d-pay"><b>₹</b><i></i><i></i><i></i></p><p class="d-c">Locked, away from your profile</p>',
 'resume': '<p class="d-doc"><i></i><i></i><i></i><i></i></p><p class="d-c">Read for you. Not for training</p>',
 'linkedin': '<p class="d-row">Farah Qureshi<i></i></p><p class="d-row">Kabir Anand<i></i></p><p class="d-row">Ritu Das<i></i></p>',
}
def drawn(k): return f'<div class="drawn dr-{k}" aria-hidden="true">{DRAWN[k]}</div>'
WAITS = [
 ('Every email', 'You choose who gets it and approve the final words. Follow-ups and replies too.'),
 ('Every WhatsApp message', 'It opens with the words filled in, to a number you type. The number stays in your browser.'),
 ('Every change', 'A line you edit is marked “not checked” until you ask for a check. You can go back to an earlier version.'),
]
NEVER = [
 ('Send to all', 'Sends anything without you', 'No application, follow-up or reply goes to a company until you approve it.'),
 ('Connect LinkedIn password', 'Signs in to your LinkedIn', 'It never asks for that password. You send every message there yourself.'),
 ('Share my pay', 'Shows what you earn', 'Not to a hiring team, and not to an AI model. Nor the least you would accept.'),
 ('Email the whole company', 'Floods an inbox', 'One person gets at most one new pitch a week through Rolish, whoever is sending. A shared careers inbox, at most ten a day.'),
 ('Copy my voice', 'Copies your voice', 'It can play an introduction you recorded. It never makes speech in your voice.'),
]
SHARED = [
 ('The company you apply to', 'Your name, email, page, resume and voice introduction, if you recorded one. You are told before you send. If they use Rolish, everyone there whose work email is checked can read it.'),
 ('Anthropic', 'Its AI, Claude, reads your resume and writes drafts. It keeps what it is sent for up to 30 days, longer if a safety check flags it, and does not train its models on it.'),
 ('Google', 'Sends your emails, if you connect it. When interview notes open, Google’s Gemini will write down recorded calls, and is asked not to store them.'),
 ('Hunter', 'May be asked for work addresses at a company. It gets the company and the department, and nothing about you.'),
 ('The services Rolish runs on', 'The app and its database are in Mumbai, with Amazon Web Services and Supabase. Resend, in the United States, sends the sign-in codes.'),
]
PATH = [('Rolish', 'Finds a role that fits, and shows why'), ('You', 'Pick it, or skip it'), ('Rolish', 'Drafts the case study, the email and the resume'), ('You', 'Read them, change them and choose who gets them'), ('You', 'Press Send'), ('Rolish', 'Shows you the reply, and drafts yours')]
WHO_DOES = '<section class="turns-s" id="turns"><div class="wrap">' + f'<div class="bighead"><h2>Whose turn is it?</h2><p>White is Rolish. Yellow is you. Nothing passes a yellow step by itself.</p></div>' + '<ol class="turns-l">' + ''.join(f'<li{" class=mine" if who == "You" else ""}><b>{who}</b>{does}</li>' for who, does in PATH) + '</ol></div></section>'
# The map. What it is called, the way it takes, who never gets it, the words at each place, a line to remember, and the rest.
MAP = [
 ('My resume', 'you>us us>claude us>company', '', {'us': 'Keeps it for you', 'claude': 'Reads it and writes drafts', 'company': 'Gets it when you press Send'}, 'Read by an AI. Sent only by you.', 'Claude, made by Anthropic, reads it to find roles and write drafts. Anthropic does not train its models on it. A company gets it when you apply there, and not before.'),
 ('What I earn', 'you>us', 'claude company google hunter resend', {'us': 'Locked away from your profile'}, 'It stops here.', 'What you earn, and the least you would accept, are kept apart. No hiring team sees them, and no AI model is given them.'),
 ('My Gmail', 'you>us us>google', 'company hunter', {'google': 'Its permission covers all your email', 'us': 'Opens only what it started'}, 'A wide permission. A narrow use.', 'Google offers nothing narrower for reading replies. Rolish opens only the conversations it started for you. Disconnect at any time, and the replies it read are deleted.'),
 ('An email I approve', 'you>us us>google us>company', 'hunter resend', {'us': 'Waits for your yes', 'google': 'Sends it, from your Gmail', 'company': 'Gets the case study, the email and the resume'}, 'It waits for you, every time.', 'You choose who gets it, read the final words and press Send. A follow-up and a reply wait in the same way. There is no tracking in the email.'),
 ('Who to write to', 'us>hunter', 'company', {'hunter': 'Asked for a work address', 'us': 'Names a company and a department'}, 'A question about them, not about you.', 'If the job post and the company’s website name nobody, Rolish may ask Hunter for a work address. It gives the company and the department, and nothing about you.'),
 ('My LinkedIn file', 'you>us', 'company google hunter resend claude', {'us': 'Reads it once, keeps no file'}, 'Yours, and nobody else’s.', 'You download the file from LinkedIn and upload it. Email addresses in it are dropped. Only you see who you know, and you can delete them all. Rolish never signs in to LinkedIn.'),
 ('Me, when I leave', 'you>us', '', {'us': 'Erased within about a day'}, 'Gone, with a list of what stays.', 'Your profile, resumes, pitches and notes go within about a day, and from backups within 15 days more. Your name and email address stay sealed for 180 days, because Indian law asks for it. Emails you sent are in other people’s inboxes.'),
]
def the_map():
    node = lambda k, name, what, c='': f'<div class="node {c}" data-n="{k}"><b>{name}</b><span>{what}</span></div>'
    return f'''<section class="map-s js-only" id="map-s"><div class="wrap map-w"><div class="bighead"><h2>Follow one thing</h2><p>Choose something of yours, and see where it goes and where it stops.</p></div>
  <div class="things" role="group" aria-label="Something of yours">{"".join(f"<button type='button' aria-pressed='{'true' if i == 0 else 'false'}' data-way='{way}' data-shut='{shut}' data-said='{esc(json.dumps(said, ensure_ascii=False))}' data-head='{esc(head_)}' data-words='{esc(words)}'>{name}</button>" for i, (name, way, shut, said, head_, words) in enumerate(MAP))}</div>
  <div class="map" id="map"><svg aria-hidden="true"></svg>{node("you", "You", "On your phone or computer")}{node("us", "Rolish", "The app and its database are in Mumbai", "n-us")}<div class="others-n">{node("company", "A company", "The one you apply to")}{node("claude", "Anthropic", "Makes Claude, the AI")}{node("google", "Google", "Your Gmail")}{node("hunter", "Hunter", "Finds work addresses")}{node("resend", "Resend", "Sends your sign-in codes")}</div></div>
  <div class="map-t" aria-live="polite"><h3 id="mapH"></h3><p id="mapP"></p></div></div></section>'''
page('/trust.html', 'How Rolish works: what it does and what it never does',
     'Email goes out only after you approve it, from your own Gmail. Claims are traced to your profile. Your pay is never shown to a hiring team.',
 f'''<div class="wrap page-h">{crumbs([('/trust.html', 'How it works')])}<h1>How Rolish works, and where you decide</h1><p class="lede">Rolish does the reading and the first draft. Anything that reaches another person waits for you.</p>
 <nav class="jump" aria-label="On this page"><a href="#map-s">Follow one thing</a><a href="#does">What it does</a><a href="#waits">What waits for you</a><a href="#never">What it never does</a><a href="#data">Your data</a><a href="#teams">Hiring teams</a></nav></div>'''.replace('<nav class="jump"', '<nav class="jump js-jump"') + the_map() + WHO_DOES
 + f'''<section id="does"><div class="wrap">{head('What it does')}<ol class="does">{''.join(f'<li><h3>{h}</h3><p>{p}</p>{drawn(k)}</li>' for k, h, p in DOES)}</ol></div></section>'''
 + f'''<section class="waits" id="waits"><div class="wrap waits-g"><div>{head('What waits for you')}<dl>{''.join(f'<div><dt>{h}</dt><dd>{p}</dd></div>' for h, p in WAITS)}</dl></div><div id="approve">{APPROVE()}<p class="waits-n">Approving fixes the words. A second press, on Send, makes it leave.</p></div></div></section>'''
 + f'''<section class="never" id="never"><div class="wrap">{head('What it never does', 'Five buttons you will not find in Rolish.')}<ul>{''.join(f'<li><s aria-hidden="true">{b}</s><h3>{h}</h3><p>{p}</p></li>' for b, h, p in NEVER)}</ul></div></section>'''
 + f'''<section id="data"><div class="wrap"><div class="bighead"><h2>What happens to your data</h2><p>Rolish does not sell it, or use it for advertising.</p></div>
  <div class="mail-d">{INBOX}<div><h3>{DATA['gmail'][0]}</h3><p>{DATA['gmail'][1]}</p></div></div>
  <ul class="kept">{''.join(f'<li>{drawn(k)}<h3>{DATA[k][0]}</h3><p>{DATA[k][1]}</p></li>' for k in ('pay', 'resume', 'linkedin'))}</ul></div></section>
<section class="tint" id="leaving"><div class="wrap"><div class="bighead"><h2>If you leave</h2><p>Delete your account, and this is what goes and when. The screen lists it all before you confirm.</p></div>
  <ol class="gone-t"><li><b>About a day</b><p>Your profile, resumes, pitches and notes are erased.</p></li><li><b>15 days more</b><p>They are gone from the backups too.</p></li><li><b>180 days</b><p>Your name and email address stay sealed until then, because Indian law asks for it. Group posts of yours that were reported or removed stay out of sight as long.</p></li></ol>
  <p class="gone-n"><b>What stays longer.</b> Emails you sent, which are in other people’s inboxes. A report you made, until it is decided. Payment and session records, without your name.</p>
  <div class="faq others"><details><summary>Who else receives your data{ic("down")}</summary>{rows(SHARED)}</details></div></div></section>'''
 + f'''<section id="teams"><div class="wrap">{head('How hiring teams are checked')}<ol class="gates"><li><b>Work email</b><p>Everyone who posts a role or reads an application proves it with a code, and again every 90 days.</p></li><li><b>Company</b><p>A person at Rolish reviews each company before it can receive applications.</p></li><li class="not"><b>Not checked</b><p>Rolish does not check a candidate’s identity or past employers. Hiring teams should do that themselves.</p></li></ol></div></section>'''
 + who_part().replace('<section id="who">', '<section class="tint" id="who">') + ends('trust'), changed=CHANGED['trust'], trail=[('/trust.html', 'How it works')], own='trust')

# ------------------------------------------------------------------ pricing
# Counts and prices come from the app's own list, and and ROLISH_PRICES_OPEN=0 takes them off. See plans.py.
def way(hiring=False):
    return door(hiring=hiring) if IS_PRIVATE else f'<a class="btn" href="/start.html{"?as=hiring" if hiring else ""}">{"Ask for hiring access" if hiring else "Get early access"}</a>'
FREE_WAY = {'candidate': '<a class="btn" href="/tools/">Use the free tools</a>', 'hiring': '<a class="btn" href="/guides/job-description-format/">Write a job post</a>'}
def faq_prices():
    is_open = plans.PRICES_OPEN
    return questions([
  ('Will I be charged when plans open?', 'No.', 'Rolish holds no card details from you. You pay only if you choose a pass, and a free plan stays.'),
  *([] if is_open else [('What will change on Free?', 'Each month will have a number.', 'Today there are only daily limits. When plans open, Free will hold a number of pitches, preparations and new roles for each month. The numbers will be here with the prices, before anybody is asked to pay.')]),
  ('Does a pass renew by itself?', 'Never.', 'You pay once. It ends on its last day, and you are back on Free with everything you made still there.'),
  ('Can I get my money back?', 'Yes, all of it, within 7 days, if nothing from the pass was used.', 'After that, or if you used some of it, ask anyway. A person at Rolish reads it and answers.'),
  *([('Do interviews on Rolish use up my preparations?', 'No.', 'An interview that is in your calendar on Rolish can always be prepared for. It is never counted.')] if is_open else []),
  ('Is there a limit for one day?', 'Yes, the same for everyone.', 'Up to 10 drafts, 5 preparations and 20 emails a day, so nobody’s inbox is flooded through Rolish. A team can post up to 20 new roles a day.'),
  ('Can anybody pay to be first?', 'No.', 'A candidate cannot buy a place in a list, and a hiring team never pays to be answered first.'),
  ('Will Rolish ever ask me to pay for a job?', 'Never.', 'A pass pays for tools, not for a job. An honest employer does not ask for money to hire you. If someone asks in the name of Rolish, do not pay.')]).replace('<details>', '<details open>', 1)
_long = next(p for p in plans.PLANS if p['key'] == 'hiring-90')
ASK_OFFER = f'mailto:{esc(SUPPORT)}?subject=Founding%20offer%20for%20our%20company'
OFFER = f'''<section class="px-deal"><div class="wrap"><div class="deal-h"><h2>The first 100 companies pay nothing for 6 months</h2><a class="btn" href="{ASK_OFFER}">Ask for it by email</a></div><div class="deal-g">
  <div><h3>You get</h3><ul>{f"<li><b>The {_long['name']}, twice</b>, one after the other</li><li><b>Worth {plans.rupees(2 * _long['price'])}</b>, for ₹0</li>" if plans.PRICES_OPEN else "<li><b>The largest team pass</b>, for 6 months</li><li><b>₹0</b>, and no card is asked for</li>"}</ul></div>
  <div><h3>You give</h3><ul><li><b>An answer to every applicant</b> within 5 working days</li><li><b>Permission to name you</b> as a company that hires on Rolish</li></ul></div></div>
  <p class="end-p">Write to {esc(SUPPORT)} with your company’s name and website. The 6 months start when plans open. After them you are on Free, and nothing is charged.</p></div></section>''' if plans.HAS_OFFER else ''
# The daily limits, as a week of five days: name, words, where the bar starts, five days at the limit, what it means.
WEEK = [('p', 'd-pi', 'pitches', 12, 50, 'Up to 10 drafts a day. Each is a case study, an email and a resume for one job.'),
        ('i', 'd-in', 'interviews to prepare for', 4, 25, 'Up to 5 a day. Questions from your own resume, and what is public about the company.'),
        ('r', 'd-re', 'follow-ups and replies', 14, 50, 'Up to 20 emails a day, and your pitches count towards the 20.')]
def week():
    return f'''<section id="limits"><div class="wrap">
  <div class="bighead"><h2>Plan your week. Today it costs ₹0</h2><p>There are daily limits, the same for everyone. <span class="js-only">Move the bars, and see how your week fills.</span></p></div>
  <div class="week"><ul class="lim">{''.join(f'<li><label for="w-{k}"><b><i class="key {c}" aria-hidden="true"></i><output class="js-only" id="n-{k}" for="w-{k}">{n}</output> {l}</b></label><input class="js-only" id="w-{k}" type="range" min="0" max="{m}" value="{n}"><p>{p}</p></li>' for k, c, l, n, m, p in WEEK)}</ul>
  <div class="days js-only" id="days" aria-hidden="true">{''.join(f'<div class="day"><div class="day-b"></div><b>{d}</b></div>' for d in ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'])}</div></div>
  <p class="week-s js-only" id="weekSay" role="status"></p></div></section>'''
TRY = '<section class="px-need"><div class="wrap px-try"><div><h2>Try the hiring side now</h2><p class="px-a">Read four applications. Write a role in one sentence</p><p class="px-ap">They are examples, and no account is needed.</p></div><a class="btn" href="/hiring.html">Try it</a></div></section>'
def price_side(audience, name, id, off=''):
    is_hiring = audience == 'hiring'
    ask = plans.need(audience, 'What does your hiring need?' if is_hiring else 'What does my week need?') if plans.PRICES_OPEN else TRY if is_hiring else week()
    others = f'''<section class="px-others"><div class="wrap"><div class="px-h"><h2>What others charge</h2><p>They do different work, so read what each one does before you compare.</p></div>{plans.beside(day)}</div></section>''' if plans.PRICES_OPEN and not is_hiring else ''
    return f'''<div class="p-side" data-id="{id}"{off}><div class="off-h"><div class="wrap"><span id="{id}"></span><h2>{name}</h2></div></div>
<section class="px-plans"><div class="wrap">{plans.cards(audience, FREE_WAY[audience] if plans.PRICES_OPEN else f'<a class="btn" href="#{id}-free">See what stays free</a>', way(is_hiring))}</div></section>
{OFFER if is_hiring else ''}{plans.show(audience)}{ask}{others}<section class="px-free" id="{id}-free"><div class="wrap"><h2>What stays free</h2><ul>{plans.always(audience)}</ul></div></section></div>'''
_top = ({'title': 'Rolish pricing: free today, and what a pass will cost', 'h1': '<span data-for="job-seekers">Free to start.</span><span data-for="hiring-teams">Free to post.</span><br>Pay once for more', 'lede': 'Everything is free today. Passes are not on sale yet.',
         'desc': 'Rolish is free today. When plans open, a free plan stays, and a pass is paid once: from {} for job seekers and {} for hiring teams. Nothing renews.'.format(*(plans.rupees(min(p['price'] for p in plans.PLANS if p['audience'] == a)) for a in ('candidate', 'hiring')))} if plans.PRICES_OPEN
   else {'title': f'Rolish pricing: free during {STAGE}', 'h1': 'Free today,<br>for both sides', 'lede': f'Rolish is in {STAGE}, and everything in it is free.',
         'desc': f'Rolish is free for job seekers and hiring teams during {STAGE}. What you get today, what a pass will add later, and what stays free.'})
page('/pricing.html', _top['title'], _top['desc'],
 f'''<div class="px" data-side="job-seekers"><div class="px-field" aria-hidden="true"></div>
<div class="wrap px-top">{crumbs([('/pricing.html', 'Pricing')])}<h1>{_top['h1']}</h1><div class="px-s"><div class="p-who js-only" role="group" aria-label="Show prices for"><button type="button" data-to="job-seekers" aria-pressed="true">Job seekers</button><button type="button" data-to="hiring-teams" aria-pressed="false">Hiring teams</button></div><p>{_top['lede']}</p></div></div>
{price_side('candidate', 'Job seekers', 'job-seekers')}
{price_side('hiring', 'Hiring teams', 'hiring-teams', ' data-off')}</div>
<section class="px-faq"><div class="wrap split"><div class="px-h"><h2>Plain answers</h2><p>Another question? Write to {MAIL}.</p><p class="px-back"><b>7 days</b>to ask for all of your money back, if you used nothing from the pass.</p></div>{faq_prices()}</div></section>
<section class="px-last"><div class="wrap"><h2>Start with what is open</h2><p>Rolish is in {STAGE}. The free tools are open to everyone.</p><div class="cta"><a class="btn" href="/tools/">See the free tools</a>{way().replace('class="btn', 'class="btn line', 1)}</div></div></section>
''', changed=CHANGED['pricing'], trail=[('/pricing.html', 'Pricing')], own='pricing')

# ------------------------------------------------------------------ start. Its forms and ids are used by site.js and app/e2e/waitlist.spec.ts
def notice_block():
    items = ''.join(f'<dt>{esc(heading)}</dt><dd>{esc(words)}</dd>' for heading, words in ITEMS)
    return f'<details class="notice"><summary><span>We use your details only to keep your place on the list and to email you about it.</span> <u>Read the full notice</u></summary><h2>{esc(NOTICE["title"])}</h2><dl>{items}</dl></details>'
# A field people do not see. A program that fills in every field gives itself away.
TRAP = '<div class="trap" aria-hidden="true"><label>Leave this empty <input name="website" tabindex="-1" autocomplete="off"></label></div>'
def sent_block(text):
    return f'''<div class="done" id="sent" hidden><h2 tabindex="-1">Check your email<span id="sentName"></span>.</h2><p class="lede">{text}</p><p class="fine">Nothing after a few minutes? Look in spam, then ask for it again. One address gets at most three emails a day from this form.</p><p class="problem" id="againProblem" role="alert" hidden></p><div class="again"><button class="btn line" type="button" id="again">Send it again</button><button class="btn line" type="button" id="other">Use another address</button></div></div>'''
FIRST = [('Upload your resume', 'Check what Rolish read from it'), ('Say what you want', 'Role, place, company stage and minimum pay'), ('Pick a job and read your first pitch', 'Edit it, skip it or send it')]
STEPS = f'''<ol class="steps" id="steps">{''.join(f'<li><b>{a}</b><span>{b}</span></li>' for a, b in FIRST)}</ol>'''
# What works today, as the road it is. A solid stop works; a hollow one does not yet.
def lane(name, stops, more, c=''): return f'<li class="lane {c}"><h3>{name}</h3><ol>' + ''.join(f'<li>{x}</li>' for x in stops) + f'</ol>{more}</li>'
LANES = '<ul class="lanes-w">' + lane('For job seekers', ['Jobs that fit, with the reasons', 'A case study, an email and a resume', 'Sent from your Gmail, after your yes', 'Replies, with a draft answer', 'Practice interviews', 'Help with the offer'], '<p class="more-l"><a href="/#sample">See a sample page</a></p>') \
      + lane('For hiring teams', ['Your company is reviewed', 'You post a role', 'The idea first, then the resume', 'Messages', 'Interviews', 'Offers'], '<p class="more-l"><a href="/hiring.html">See what a team gets</a></p>') \
      + lane('Not open yet', ['Paid talks with someone who works there', 'Notes from recorded interview calls'], '', 'off') + '</ul>'
if IS_PRIVATE:
    page('/start.html', 'Rolish is in private testing', 'Who can use Rolish today, how to sign in if you were invited, and what the first visit is like.',
     hero('Rolish is in private testing',
       ('A few invited people use the app today, and more are let in a few at a time. You can ask for an invite. Until then, a good part of this site works for anyone.' if HAS_INVITES
        else 'A few invited people use the app today. The free tools are open to everyone, with no account and no email address.'), '')
     + f'''<section class="me-s"><div class="wrap me"><div class="me-t js-only" role="tablist" aria-label="Which is you?" aria-orientation="vertical">{''.join(f'<button type="button" role="tab" id="t-{k}" aria-controls="{k}" aria-selected="{"true" if i == 0 else "false"}">{l}</button>' for i, (k, l) in enumerate([('not-yet', 'I have no invitation'), ('invited', 'I was invited'), ('hire', 'I am hiring')]))}</div>
  <div><div class="me-p" id="not-yet" role="tabpanel" aria-labelledby="t-not-yet"><h2>{'Ask, and use these meanwhile' if HAS_INVITES else 'Use these meanwhile'}</h2><p>{'Leave your address in the app, and we write to you when there is a place. Asking does not open an account.' if HAS_INVITES else 'There is no list to join today. The free tools below ask for no name and no email, and what you type stays in your browser.'}</p><div class="cta">{f'<a class="btn" href="{INVITE}">Ask for an invite</a>' if HAS_INVITES else ''}<a class="btn{' line' if HAS_INVITES else ''}" href="#now">See the free tools</a></div></div>
  <div class="me-p" id="invited" role="tabpanel" aria-labelledby="t-invited"><h2>Sign in with the address you were invited at</h2><p>Rolish sends a code to it, and there is no password.</p>{STEPS}<div class="cta"><a class="btn" href="{SIGN_IN}">{'Invited? Sign in' if HAS_INVITES else 'Sign in'}</a></div></div>
  <div class="me-p" id="hire" role="tabpanel" aria-labelledby="t-hire"><h2>Your company is reviewed first</h2><p>{'Tell us you are hiring, and we write to you when there is a place.' if HAS_INVITES else 'Rolish is in private testing with invited teams. If you were invited, sign in with your work email.'} A person at Rolish looks at your company before the first application can arrive.</p><div class="cta">{f'<a class="btn" href="{INVITE_HIRING}">Ask for an invite</a>' if HAS_INVITES else f'<a class="btn" href="{SIGN_IN_HIRING}">Sign in as a hiring team</a>'}<a class="btn line" href="/hiring.html">See what a team gets</a></div></div></div></div></section>
<section id="now"><div class="wrap">{head('Use these now, with no account', 'What you type into a tool stays in your browser. Nothing asks for your name or email.')}
  {results([CONTENT['/resume-templates/'] | {'peek': 'Word and PDF, no login | Resume templates', 'card': 'For freshers, tech, sales, design and more'}, *children(CONTENT['/tools/'])])}</div></section>
<section class="tint"><div class="wrap">{head('What works in the app today')}
  {LANES}</div></section>
<section><div class="wrap split">{head('Questions people ask', f'Yours is not here? Write to {MAIL}.')}{questions([
   ('When will it open to everyone?', 'There is no date yet.', 'When it opens, it opens on this page.'),
   ('Can I join a list?', 'Yes. Ask for an invite.' if HAS_INVITES else 'Not yet.', ('We write to you when there is a place. Asking does not open an account, and every email has a link that deletes your address.' if HAS_INVITES else 'There is no list today, and this website does not ask for your name or email.')),
   ('What does it cost?', 'Nothing during private testing.', 'That holds for job seekers and for hiring teams, and no card is asked for.'),
   ('Someone offered me an invite for money. Is it real?', 'No.', 'An invite is never sold. Do not pay, and do not share a code that Rolish sent you.')])}</div></section>''', own='start')
else:
    page('/start.html', 'Get early access to Rolish',
     'Join Rolish early access as a job seeker, a hiring team or an insider.',
f'''<section class="join"><div class="wrap split">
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
      <button class="btn" type="submit" id="joinB"><span>Join early access</span></button>
    </form>
    {sent_block('Look for our email to <b id="sentTo"></b>, open the link in it and press the button there. You are not on the list until you do, and we delete the request after 2 days.')}
  </div>
  <aside class="tile"><h2>Once you are in</h2>{STEPS}</aside>
</div></section>
''')
# ------------------------------------------------------------------ leave
# Nothing to leave while there is no list: no page, and none left over from before.
if IS_PRIVATE:
    remove('leave.html')
else:
    page('/leave.html', 'Leave the Rolish early-access list',
     'Leave the early-access list and have your details deleted.',
f'''<section class="join"><div class="wrap"><div>
    <h1>Leave the list.</h1>
    <p class="lede">Every email from us has a link for this. If you cannot find one, give your address here and we will send you a new one. Pressing the button on the page it opens deletes your entry.</p>
    <form class="form" id="leave" action="{API}/api/waitlist/leave" method="post" data-post>
      <div class="field"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" inputmode="email" maxlength="320" required aria-describedby="emailE"><div class="err" id="emailE">Enter an email like name@company.com.</div></div>
      {TRAP}
      <p class="problem" id="problem" role="alert" hidden></p>
      <button class="btn" type="submit"><span>Send me the link</span></button>
    </form>
    {sent_block('If <b id="sentTo"></b> is on the list, a link is on its way to it. Your entry is deleted when you open the link and press the button there.')}
</div></div></section>
''')
# ------------------------------------------------------------------ the pages of site/content, after our own in the sitemap
for p in CONTENT.values(): content(p)
# ------------------------------------------------------------------ wrong address
page('/404.html', 'Page not found | Rolish', 'There is no page at this address.',
 hero('There is no page here', f'The address may be mistyped, or the page may have moved. If a link of ours brought you here, please write to {MAIL}.',
   '<div class="cta"><a class="btn" href="/">I am looking for work</a><a class="btn line" href="/hiring.html">I am hiring</a></div>')
 + f'<section class="near" id="near" hidden><div class="wrap" id="nearL"></div></section>'
 + f'<section class="end free-s"><div class="wrap"><div class="end-w"><div><h2>Or start with a free tool</h2></div></div>{free_links()}</div></section>', own='lost')

# ------------------------------------------------------------------ legal pages
# site/policies/*.md hold the words, docs/LEGAL_NOTES.md what is still open. Until those are settled,
# they are built only on a developer's machine, and no page links to them.
# In the .md files: "> " is the plain summary of a section, and [[words with a {setting}]] are left
# out, whole, while that setting is missing.
def settle(words):
    def keep(m):
        keys = re.findall(r'\{(\w+)\}', m[1])
        return m[1] if all(POLICY[key] for key in keys) else ''
    words = re.sub(r'\[\[(.+?)\]\]', keep, words, flags=re.S)
    words = re.sub(r'\{(\w+)\}', lambda m: POLICY[m[1]] or sys.exit(f'{m[0]} must stand inside [[ ]] in site/policies'), words)
    return '\n'.join(line.rstrip() for line in words.split('\n') if line.strip() not in ('', '-') or not line)

def alone(words):
    """The privacy page with no page beside it: "use the [grievance page](grievance.html)" becomes "write to" and our address."""
    words = re.sub(r'\b(U|u)se (?:the|our) \[[^\]]+\]\(grievance\.html\)', lambda m: ('Write' if m[1] == 'U' else 'write') + ' to ' + SUPPORT, words)
    left = re.search(r'\[[^\]]+\]\((?:grievance|terms|refunds)\.html\)', words)
    if left: sys.exit(f'The site was not built. site/policies/privacy.md leads to a page that ROLISH_POLICIES=private does not publish: {left[0]}. Write it as "use the [grievance page](grievance.html)", or leave the link out.')
    return words

def policy(name, label):
    words = settle(read('policies', name + '.md'))
    title, rest = (alone(words) if IS_PRIVACY_ONLY else words).removeprefix('# ').split('\n', 1)
    at = rest.find('\n## ')
    lede, law = marked(rest[:at]).replace("<p>", '<p class="lede">', 1), marked(rest[at:])
    if IS_PRIVACY_ONLY: lede, law = lede.replace(SUPPORT, MAIL), law.replace(SUPPORT, MAIL)
    others = ''.join(f'<a href="/{n}.html"{" aria-current=page" if n == name else ""}>{l}</a>' for n, l in POLICY_PAGES)
    kin = '' if IS_PRIVACY_ONLY else f'<nav class="kin" aria-label="Legal pages">{others}</nav>'
    page(f'/{name}.html', f'{title} | Rolish', f'The Rolish {title.lower()}, with a plain summary of each part.',
         f'<div class="wrap page-h">{kin}<h1>{esc(title)}</h1>{lede}</div>{reading(law)}',
         changed=CHANGED['policies'] if IS_FINAL else CHANGED['privacy'] if IS_PRIVACY_ONLY else '')

for name, label in POLICY_PAGES:
    if (name, label) in PUBLISHED or (IS_LOCAL and not IS_PRIVACY_ONLY): policy(name, label)
    else: remove(name + '.html')

if HAS_JOBS: job_shell()
else: remove('open-jobs/shell.html')
# ------------------------------------------------------------------ search engines, and links that lead nowhere
if SITE:
    write('robots.txt', f'User-agent: *\nAllow: /\n' + ('Disallow: /open-jobs/search\n' if HAS_JOBS else '') + f'\nSitemap: {SITE}/sitemap.xml\n' + (f'Sitemap: {SITE}/open-jobs/sitemap.xml\n' if HAS_JOBS else ''))
    write('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
          + ''.join(f'  <url><loc>{esc(SITE + a)}</loc><lastmod>{d}</lastmod></url>\n' for a, d in LISTED.items()) + '</urlset>\n')
else:
    remove('robots.txt'); remove('sitemap.xml')
for name in WRITTEN:
    with open(os.path.join(OUT, name), encoding='utf-8') as f: words = f.read()
    for link in set(re.findall(r'(?:href|src)="(/[^"]*|#[^"]+)"', words)):
        if HAS_JOBS and link.startswith('/open-jobs'): continue  # drawn by the app
        to, _, part = link.partition('#'); to = to.partition('?')[0] or '/' + name
        file = os.path.join(OUT, to.lstrip('/') + ('index.html' if to.endswith('/') else ''))
        if not os.path.isfile(file): sys.exit(f'The site is not right. {name} links to {link}, and there is no such page.')
        if part and file.endswith('.html'):
            with open(file, encoding='utf-8') as f:
                if f'id="{part}"' not in f.read(): sys.exit(f'The site is not right. {name} links to {link}, and that page has no such part.')
print('built', WRITTEN)
