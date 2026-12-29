#!/usr/bin/env python3
"""Builds the static public site. Run: python3 site/build.py  (writes the .html files next to it)
Look at it with: cd site && python3 -m http.server 3105   (links start at the root, so open it that way)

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
  ROLISH_POLICIES=final  publishes the legal pages and links them in the footer. The build STOPS
                         unless every setting in POLICY_NEEDS below is set. Do this only when a
                         lawyer has approved the words: see docs/LEGAL_NOTES.md.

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
import datetime, hashlib, html as html_escape, json, os, re, shutil, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE); sys.dont_write_bytecode = True
import marks
API = (os.environ.get('ROLISH_APP_URL') or 'http://localhost:3100').rstrip('/')
LEGAL_NAME = os.environ.get('COMPANY_LEGAL_NAME', '').strip()
CONTACT = os.environ.get('PRIVACY_CONTACT_EMAIL', '').strip()
SITE = os.environ.get('SITE_URL', '').strip().rstrip('/')
IS_LOCAL = re.match(r'http://(localhost|127\.0\.0\.1)(:\d+)?$', API) is not None
IS_PRIVATE = os.environ.get('ROLISH_SIGNUPS') != 'open'
# "Ask for an invite": a page of the app, so this site stays without a form.
HAS_INVITES = IS_PRIVATE and os.environ.get('INVITE_REQUESTS_ENABLED') == '1'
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

NAV = [('/', 'Job seekers'), ('/hiring.html', 'Hiring teams'), ('/trust.html', 'How it works'), ('/pricing.html', 'Pricing')]
POLICY_PAGES = [('privacy', 'Privacy'), ('terms', 'Terms'), ('refunds', 'Refunds'), ('grievance', 'Complaints')]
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
def results(pages):
    """The cards of the tools, each with a small piece of what it gives."""
    def peek(p):
        if not p.get('peek'): return ''
        if p['peek'] == 'chart': return f'<div class="peek">{CHART}</div>'
        label, _, words = p['peek'].partition('|')
        return f'<div class="peek"><span>{esc(label.strip())}</span><b>{esc(words.strip())}</b></div>'
    return '<ul class="cards with-peek">' + ''.join(f'<li><a href="{p["address"]}">{peek(p)}<h3>{esc(p["name"])}</h3><p>{esc(p["card"])}</p></a></li>' for p in pages) + '</ul>'

def page(address, title, desc, body, changed='', trail=(), schema=(), head='', script='', share='/img/og.png', kind='website'):
    """One page. `address` is '/', '/name.html' or '/folder/name/'. `changed` is the day its words last
    changed; a page with none is kept out of search engines and out of the sitemap."""
    here = ' aria-current="page"'
    links = ''.join(f'<a href="{a}"{here if a == address else ""}>{l}</a>' for a, l in NAV)
    if HUBS:
        links += (f'<details class="more"><summary>Resources{ic("down")}</summary><div>'
                  + ''.join(f'<a href="{h["address"]}"{here if h["address"] == address else ""}><b>{esc(h["name"])}</b><span>{esc(h["card"])}</span></a>' for h in HUBS) + '</div></details>')
    is_hiring = address == '/hiring.html'
    cta, cta_label = (((INVITE_HIRING if is_hiring else INVITE), 'Ask for an invite') if HAS_INVITES
                      else ((SIGN_IN_HIRING if is_hiring else SIGN_IN), 'Invited? Sign in') if IS_PRIVATE else ('/start.html', 'Get early access'))
    more = (f'<a href="{SIGN_IN}">Sign in</a>' if HAS_INVITES else '') if IS_PRIVATE else '<a href="/leave.html">Leave the list</a>'
    if IS_FINAL: more += ''.join(f'<a href="/{name}.html">{label}</a>' for name, label in POLICY_PAGES)
    # No address until a mailbox really exists: see PRIVACY_CONTACT_EMAIL above.
    if CONTACT: more += f'<a href="mailto:{esc(CONTACT)}">{esc(CONTACT)}</a>'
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
<link rel="preload" href="/img/fonts/inter.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{CSS}">
<script src="{JS}" defer></script>{f'<script src="{script}" defer></script>' if script else ''}{head}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="nav">
  <div class="wrap nav-in">
    <a class="brand" href="/" aria-label="Rolish home"><i></i>Rolish</a>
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
      <div class="foot-b"><a class="brand" href="/"><i></i>Rolish</a><p class="big-only">Helps people in India apply for jobs with an idea, not just a resume.</p></div>
      <div><h2>Rolish</h2><a href="/">Job seekers</a><a href="/hiring.html">Hiring teams</a><a href="/insiders.html">Insiders</a><a href="/pricing.html">Pricing</a></div>
      {resources}<div><h2>Trust</h2><a href="/trust.html">How it works</a><a href="/trust.html#data">Your data</a><a href="/start.html">{'Private testing' if IS_PRIVATE else 'Early access'}</a>{more}</div>
    </div>
    <p class="legal"><span>© 2026 Rolish. Built in India.</span><span>People and companies in the product examples are made up.</span></p>
  </div>
</footer>
</body>
</html>
''')

# ------------------------------------------------------------------ layouts for content pages
QUIET = '<p class="quiet">Rolish helps people in India apply for jobs with an idea, not just a resume. It is in private testing. <a href="/">See how it works</a></p>'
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
    return f'<div class="wrap reading{"" if toc else " plain"}">{toc}<article class="prose">{body}{after}</article></div>'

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
        body = (f'{top}<div class="wrap">{first}{results(sorted((c for c in children(p) if c["address"] != p.get("top")), key=lambda c: c.get("order", "9")))}</div><div class="hub-after">{reading(after, QUIET)}</div>' if marked_here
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
CHANGED = {'home': '2026-12-29', 'hiring': '2026-12-29', 'trust': '2026-12-29', 'pricing': '2026-12-29', 'policies': '2026-12-27'}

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
    return '<div class="faq">' + ''.join(f'<details><summary>{q}{ic("down")}</summary><p>{a}</p></details>' for q, a in items) + '</div>'
def head(h, p='', c=''): return f'<div class="head {c}"><h2>{h}</h2>{f"<p>{p}</p>" if p else ""}</div>'
def hero(h, lede, below, photo='', caption=''):
    """The top of a page: the words, and under them the product itself. No picture of a person who does not exist."""
    shot = f'<figure>{photo}{f"<figcaption>{caption}</figcaption>" if caption else ""}</figure>' if photo else ''
    return f'<section class="hero{"" if photo else " bare"}"><div class="wrap"><div class="hero-w"><h1>{h}</h1><div><p class="lede">{lede}</p>{below}</div></div>{shot}</div></section>'

# The yellow page, drawn small. It stands for the page a candidate sends, and for nothing else.
LEAF = '<svg class="leaf" viewBox="0 0 40 50" aria-hidden="true"><path class="leaf-p" d="M0 0h40v50H0z"/><path d="M7 11h17M7 20h26M7 28h26M7 36h15"/></svg>'

# What anyone can use on this site today, with no account: address, and the words of its link.
FREE = [('/resume-templates/', 'Resume templates', 'Fourteen, in Word and PDF'), ('/tools/resume-checker/', 'Resume checker', 'Finds the lines with a number missing'),
        ('/tools/interview-questions/', 'Interview questions', 'Drawn from the job post you paste'), ('/tools/in-hand-salary-calculator/', 'In-hand salary', 'CTC to monthly pay, two offers compared')]
def free_links(): return '<ul class="free">' + ''.join(f'<li><a href="{to}"><b>{name}</b><span>{what}</span></a></li>' for to, name, what in FREE) + '</ul>'

def ends(kind='seeker'):
    """The end of a page: the next step for the reader of that page, not the same words everywhere."""
    see = '<a class="btn" href="/#sample">See a sample page</a>'
    if IS_PRIVATE and kind in ('seeker', 'trust', 'pricing', 'insiders'):
        wait = ('Rolish is in private testing. Ask for an invite, and we write to you when there is a place.' if HAS_INVITES
                else 'New people are not taken yet: Rolish is in private testing. These need no account and no email address.')
        return f'''<section class="end free-s"><div class="wrap"><div class="end-w"><div><h2>Use these today</h2><p>{wait}</p></div></div><div class="cta">{door("" if HAS_INVITES else "line")}</div>{free_links()}</div></section>'''
    h, p, b = {
      'seeker': ('Try Rolish', 'Join the list. We write to you when your group opens.', '<a class="btn" href="/start.html">Get early access</a>'),
      'hiring': (('Hire with Rolish', 'Tell us you are hiring, and we write to you when there is a place.' if HAS_INVITES else 'Rolish is in private testing, and new hiring teams are not taken yet. If you were invited, sign in with your work email. Your company is reviewed before the first application can arrive.',
                  door(hiring=True) + '<a class="btn line" href="/trust.html#teams">How teams are checked</a>') if IS_PRIVATE
           else ('Hire with Rolish', 'Tell us where you work. We write to you when hiring teams are let in.', '<a class="btn" href="/start.html?as=hiring">Ask for hiring access</a>')),
      'trust': ('Now see what it writes', 'One page for one job, with the place each fact came from.', see),
      'pricing': ('Know what you are getting', 'What Rolish does by itself, what waits for you, and what it never does.', '<a class="btn" href="/trust.html">See how it works</a>'),
      'insiders': ('Know someone there? Bring an idea', 'A page about their team’s work gives your friend something worth passing on.', see),
    }[kind]
    return f'<section class="end"><div class="wrap"><div class="end-w">{LEAF}<div><h2>{h}</h2><p>{p}</p></div></div><div class="cta">{b}</div></div></section>'

# Everything a product example shows must be something the app does today. See docs/DECISIONS.md.
# ------------------------------------------------------------------ job seekers
def ref(n, at='src'): return f'<a class="ref" href="#{at}{n}" aria-label="Source {n}">{n}</a>'
def sheet(who, to, title, parts, c='', label='A sample page'):
    """The yellow page itself, in words that can be read and selected."""
    return f'<article class="paper {c}" aria-label="{label}"><header><b>{who}</b><span>{to}</span></header><h3>{title}</h3>' + ''.join(f'<h4>{h}</h4><p>{p}</p>' for h, p in parts) + '</article>'
SOURCES = [
 (1, 'Their job post', '“You will own how we retry failed monthly payments for small merchants.”'),
 (2, 'Aarav’s profile', '“Cut failed monthly payments from 18% to 12%.”'),
]
def row(name, c=''): return f'<li{f" class={c}" if c else ""}><i></i><span>{name}</span><em>Resume.pdf</em></li>'
LINES = '<svg viewBox="0 0 200 84" aria-hidden="true"><path d="M0 6h118M0 26h200M0 46h200M0 66h146"/></svg>'
WAYS = f'''<section id="ways"><div class="wrap">
  {head('Send a page about their work, with your resume behind it', 'The same job, the same person, two ways to arrive.')}
  <div class="ways">
    <figure><div class="way" role="img" aria-label="A long list of applicants. Each one is a name and a resume, and one of them is Aarav Mehta."><p class="way-t">Applicants</p><ul class="pile">{row('') * 2}{row('Aarav Mehta', 'me')}{row('') * 4}</ul></div>
      <figcaption><b>The usual way</b>Your resume joins a list of resumes.</figcaption></figure>
    <figure><div class="way ours" role="img" aria-label="An email to Priya Nair, Head of Product, with one yellow page. Its title is: Retry a failed autopay on salary day."><p class="way-t">To Priya Nair<span>, Head of Product</span></p><div class="way-s"><b>Retry a failed autopay on salary day</b>{LINES}</div></div>
      <figcaption><b>With Rolish</b>One page about their work. Your resume goes with it.</figcaption></figure>
  </div>
</div></section>'''
SAMPLE = f'''<section class="sample-s" id="sample"><div class="wrap">
  {head('The page they open', 'Rolish’s AI drafts it from your profile, the job post and the company’s website. You check it, change it and make it yours.')}
  <div class="desk">
    {sheet('Aarav Mehta', 'For Priya Nair<span class="big-only">, Head of Product</span>, Lumen Pay', 'Retry a failed autopay on salary day, not the next morning', [
      ('What I noticed', f'This role owns how Lumen Pay retries failed autopay for small merchants.{ref(1)}'),
      ('What I would do first', 'When the account was short, wait for the payer’s usual salary day. Test it on one group of merchants for two weeks.'),
      ('What I have done before', f'At Kite Lending I cut failed monthly payments from 18% to 12%.{ref(2)}')])}
    <div class="notes">
      <h3>You see where each fact came from</h3>
      <ol>{''.join(f'<li id="src{n}" tabindex="-1"><b>{n}</b><div><strong>{where}</strong><p>{words}</p></div></li>' for n, where, words in SOURCES)}</ol>
      <div class="cut"><s>Led a team of 40</s><p>Not in Aarav’s profile, so Rolish took it out.</p></div>
      <p class="fine">Aarav, Priya and the companies are made up. In the app, this page is called a case study.</p>
    </div>
  </div>
</div></section>'''

JOBS = f'''<section><div class="wrap split">
  <div>{head('See why a job fits before you spend an evening on it')}<p>Rolish reads the public job boards of a few dozen companies, most of them in technology, and puts what each role needs beside what you have done.<span class="big-only"> Roles that pay less than your minimum are set aside.</span></p></div>
  {shown(picture('s-why', 'A card called Why you. On the left, three things the job needs. On the right, the line in the profile that answers each one.', '', small='s-why-m'), 'From the app, with a made-up candidate.')}
</div></section>'''

WHY = [
 (1, 'It opens with proof', 'A result with numbers, taken from his profile.'),
 (2, 'It is about their work', 'The problem comes from their own job post.'),
 (3, 'It asks for one small thing', 'Twenty minutes. Easy to say yes to.'),
]
def said(n, words): return f'<mark class="said">{words}<sup>{n}</sup></mark>'
SEND = f'''<section class="tint" id="send"><div class="wrap">
  {head('The same person, two emails', 'Rolish drafts the second kind. Change any word, choose who gets it, and press Send.')}
  <div class="mailer" id="mailer">
    <div class="weak">
      <div class="mail" role="group" aria-label="A weak email"><p class="mail-t">Could go to any company</p>
        <div class="mail-b"><p><b>Application for Product Manager</b></p><p>Dear Hiring Manager, I am writing to express my keen interest in the role at your esteemed company.<span class="big-only"> I am a hard-working team player with a proven record.</span> Kindly find my resume attached.</p></div></div>
      <ol class="why" aria-label="Why the other email is better">{''.join(f'<li><b>{n}</b><div><strong>{h}</strong><p>{p}</p></div></li>' for n, h, p in WHY)}</ol>
    </div>
    <div class="better">
      <div class="mail" role="group" aria-label="A better email"><p class="mail-t">Could only go to Priya</p>
        <div class="mail-b"><p><b>An idea for your failed autopay</b></p><p>Hi Priya,</p><p>{said(1, 'At Kite Lending I cut failed monthly payments from 18% to 12%.')} {said(2, 'Your post says this role owns the same problem')} for small merchants.</p><p>I would change one thing first: retry on salary day. I wrote one page on how. {said(3, 'Could we talk for 20 minutes?')}</p><p>Aarav</p>
          <p class="mail-l">{LEAF}<span>Attached: the page and the resume. The page is also online: <u>app.rolish.in/p/…</u></span></p></div>
        <div class="mail-f"><span>A sample. No email is sent.</span><button class="btn js-only" type="button" id="go">Send</button></div>
      </div>
      <ol class="after" id="after">
        <li><b>Sent</b><span>Monday, 9:10 am</span></li>
        <li><b>The page was opened</b><span>4:32 pm. Rolish counts visits, not who made them.</span></li>
        <li><b>Priya replied</b><span>“Thanks, Aarav. Can we talk on Thursday at 3?”</span></li>
      </ol>
      <p class="sr" role="status" id="sent-said"></p>
    </div>
  </div>
</div></section>'''

# The six shown of the fourteen: file, name in the app, whom it suits, what it does.
TEMPLATES = [
 ('metrics', 'Metrics', 'Product', 'Three large figures across the top, each with its story.'),
 ('engineer', 'Engineer', 'Tech and data', 'Skills come first, sorted into languages, tools and data.'),
 ('studio', 'Studio', 'Design', 'A full colour side with your name, contact and skills.'),
 ('consulting', 'Consulting', 'Business', 'Employer first, the shape consulting firms expect.'),
 ('leader', 'Leader', 'Leadership', 'A statement, then selected results, then the career.'),
 ('classic', 'Classic', 'Online forms', 'One column, plain headings. The safest for company websites.'),
]
WEBS = [('w-print', 'Block print', 'Tanvi, a designer'), ('w-tiles', 'Tiles', 'Asha, a product manager'), ('w-editor', 'Code editor', 'Rohit, an engineer')]
RESUME = f'''<section id="resume"><div class="wrap">
  {head('A resume that suits the job you want', 'One press changes the template, not your words. Download it as PDF or Word.')}
  <div class="tpl">
    <fieldset><legend>Six of the fourteen templates</legend>{''.join(f'<label><input type="radio" name="tpl" value="{f}"{" checked" if i == 0 else ""}><span><b>{who}</b><small>{name}</small></span></label>' for i, (f, name, who, note) in enumerate(TEMPLATES))}</fieldset>
    <div class="tpl-v">{''.join(f'<figure data-t="{f}">{picture("t-" + f, f"A resume in the {name} template", "", small=f"t-{f}-m")}<figcaption>{note}</figcaption></figure>' for f, name, who, note in TEMPLATES)}</div>
  </div>
  <div class="line-s"><div><h3>A review that points at the line</h3><p>It shows the exact words that are weak, and asks for the number that is missing. It never invents one.</p></div>
    <div class="line-r"><p><mark>Responsible for</mark> managing a team of engineers</p><ul><li>Starts with a weak phrase. Try: “Managed a team of engineers”.</li><li>How many people?</li></ul></div></div>
</div></section>
<section id="web"><div class="wrap split web-s">
  <div>{head('Or a resume with its own address')}<p>Eight designs, one link. Search engines cannot list it unless you allow it.<span class="big-only"> You can take it down whenever you like.</span></p><p class="fine big-only">Real designs, as they look on a phone. The people are made up.</p></div>
  <div class="webs" tabindex="0" role="group" aria-label="Three web resumes">{''.join(f'<figure>{picture(f, f"A web resume in the {name} design: {who}", "", small=f + "-m")}</figure>' for f, name, who in WEBS)}</div>
</div></section>'''

LATER = f'''<section id="prepare"><div class="wrap split">
  <div>{head('Ready for the interview, and for the offer')}
  {rows([('Practise their questions', 'Drawn from your own resume and the company’s public pages.'), ('Know what to ask for', 'Move a bar to the pay you want, and Rolish writes the message.')])}</div>
  {shown(picture('s-questions-m', 'Two questions to practise, drawn from a resume', '', small='s-questions-m2'), 'From the app, with a made-up candidate.', 'slim')}
</div></section>'''

DATA = {
 'gmail': ('Your Gmail', 'Google will say that Rolish can read all your email, because it offers nothing narrower for reading replies. Rolish opens only the conversations it started for you. Disconnect at any time, and the replies it read are deleted.'),
 'pay': ('What you earn', 'Kept apart from your profile. Never shown to a hiring team and never given to an AI model. The same is true of the least you would accept.'),
 'resume': ('Your resume', 'Read by Claude, an AI model made by Anthropic, to find roles and write drafts. Anthropic does not train its models on it.'),
 'linkedin': ('Your LinkedIn', 'Rolish never signs in to it. It can write a message and open LinkedIn, and you send it. You can upload the connections file LinkedIn gives you, and email addresses in it are dropped.'),
 'leaving': ('Leaving', 'Delete your account and your profile, resumes, pitches and notes are erased within about a day, and from backups within 15 days more. The screen lists everything that goes and everything that stays before you confirm.'),
 'stays': ('What stays when you leave', 'Your name and email address, sealed for 180 days, because Indian law asks for it. Emails you already sent, which are in other people’s inboxes. Group posts of yours that were reported or removed, out of sight for 180 days. A report you made, until it is decided. Payment and session records, without your name.'),
}
def told(*names): return [DATA[n] for n in names]
# Google's permission is wider than what Rolish does with it. The picture shows the difference.
INBOX = '''<figure class="inbox"><div role="img" aria-label="An inbox of six emails. Google’s permission covers all six. Rolish opens one: the reply from Priya Nair to an idea it sent for you."><p>Your inbox</p><ul><li><i></i><i></i></li><li><i></i><i></i></li><li class="open"><b>Priya Nair</b><span>Re: An idea for your failed autopay</span></li><li><i></i><i></i></li><li><i></i><i></i></li><li><i></i><i></i></li></ul></div>
  <figcaption><span class="k all">Google’s permission</span><span class="k one">Rolish opens</span></figcaption></figure>'''
def who_part():
    return f'''<section id="who"><div class="wrap split">
  {head('Who is behind Rolish')}
  <div class="say"><p>Rolish is independent and built in India. It is in {STAGE} with {'invited people' if IS_PRIVATE else 'small groups of people'}.</p>
  <p>There are no customer stories, ratings or user counts on this site, because there are none to show yet. Every person and company in the examples is made up.</p></div>
</div></section>'''

FAQ = [
 ('Is this mass emailing?', 'No. Each email is about one job or one company, and goes to people you chose, after you read it. Through Rolish, one address gets at most one new pitch a week, whoever is sending.'),
 ('How does it know who to write to?', 'It starts with the name or address in the job post, or a careers address on the company’s own website. If those name nobody, it may ask Hunter, a service that finds work addresses. You see who it is, why, and where the address came from before anything goes. It never makes up a name.'),
 ('Will my current employer find out?', 'Rolish writes only to the people you approve, about jobs you chose. It never posts about your search, and hiring teams cannot search for candidates.'),
 ('Who is behind Rolish?', f'It is independent and built in India, and it is in {STAGE}. There are no customer stories, ratings or user counts here, because there are none to show yet.'),
 ('What if the AI gets me wrong?', 'A second check compares each claim about you with your profile and removes what it cannot back. It can still make mistakes, which is why you read every word before you send.'),
]
ORG = {'@type': 'Organization', '@id': SITE + '/#org', 'name': 'Rolish', 'url': SITE + '/', 'logo': SITE + '/img/icon-180.png', 'description': 'A job-hunting platform for people looking for work in India.'}
WEB = {'@type': 'WebSite', '@id': SITE + '/#site', 'name': 'Rolish', 'url': SITE + '/', 'inLanguage': 'en-IN', 'publisher': {'@id': SITE + '/#org'}}

page('/', 'Rolish: find jobs in India and pitch the hiring manager',
     'Rolish finds jobs that fit you, helps you write one page on how you would do the work, and sends it from your own Gmail after you approve it.',
 hero('Apply with an idea, not just a resume',
   'Rolish finds jobs in India that fit you. Its AI drafts one page on how you would do the work. You check and change every word, then send it from your own Gmail.',
   f'<div class="cta"><a class="btn" href="#sample">See a sample page</a>' + (door('line') if IS_PRIVATE else '<a class="btn line" href="/start.html">Get early access</a>') + f'</div><p class="fine">{OPENS}</p>',
   picture('s-jobs', 'The Jobs page of the app. On the left, open jobs, each with its pay and how well it fits. On the right, one job, and what it needs beside what the person has done.', '', small='s-jobs-m', eager=True),
   'The Jobs page, from the app. The person, the companies and the jobs are made up.')
 + WAYS + SAMPLE + SEND + JOBS + RESUME + LATER
 + f'<section class="tint" id="data"><div class="wrap split"><div>{head("What Rolish can see, and what it opens")}{INBOX}</div><div>{rows([("Your Gmail", "Google’s permission covers all your email, because it offers nothing narrower for reading replies. Rolish opens only the conversations it started for you."), ("What you earn", "Never shown to a hiring team, and never given to an AI model.")])}<p class="more-l"><a href="/trust.html#data">Everything else about your data</a></p></div></div></section>'
 + f'<section id="faq"><div class="wrap split">{head("Questions people ask")}{questions(FAQ)}</div></section>'
 + ends(), changed=CHANGED['home'], schema=[ORG, WEB])

# ------------------------------------------------------------------ hiring
# What pay is counted by follows the kind of work, as in the app: posted-pay.ts and roles.ts.
PAYS = {'full time': ['₹18 to 22 lakh a year', '₹26 to 32 lakh a year', '₹40 to 50 lakh a year'],
        'on contract for 3 months': ['₹1,50,000 to 1,80,000 a month', '₹8,000 to 10,000 a day'],
        'for a one-off project': ['₹2,50,000 to 3,00,000 for the project', '₹9,000 a day']}
page('/hiring.html', 'Hire from ideas, not a pile of resumes | Rolish',
     'Post a role. Candidates reply with a short email and a one-page idea for the work, so you see how they think before the first call.',
 hero('See how someone thinks before you call them',
   'Post a role. Each candidate answers with one page on how they would do the work. You read the idea first and the resume second.',
   ('<div class="cta"><a class="btn" href="#role">Try posting a role</a>' + door('line', hiring=True) + '</div>' if IS_PRIVATE and not HAS_INVITES
    else '<div class="cta">' + door(hiring=True) + '<a class="btn line" href="#role">Try posting a role</a></div>' if IS_PRIVATE else act('Ask for hiring access', '/start.html?as=hiring', '#role', 'Try posting a role'))
   + '<ul class="ticks">' + ''.join(f'<li>{ic("check")}{x}</li>' for x in ['The idea, the email and the resume of each person, on one screen', 'Shortlist, message and book interviews from there', f'Free during {STAGE}']) + '</ul>',
   picture('s-people', 'The Applicants page of the app. On the left, the people who applied, each with an idea for the job. On the right, one person’s page: what they noticed and what they would do first.', '', small='s-people-m', eager=True),
   'The Applicants page, from the app. The people and the company are made up.')
 + f'''<section class="tint" id="ideas"><div class="wrap">{head('Read the idea before the resume', 'Your list shows what each person would do. Open one, and it is about your company. It was drafted with Rolish’s AI from their own profile, then checked and sent by them.')}
  <div class="desk hire">
    <div class="shot-l">{picture('s-list', 'The list of applicants. Under each name is their idea for the job, and what is waiting for you', '')}<p class="fine">The list, from the app. The app calls the page a case study.</p></div>
    <div>{sheet('Ishita Rao', 'For Senior Product Manager, Checkout, at Lumen Pay', 'Let a new shop take its first payment before it finishes the paperwork', [
      ('What I noticed', f'Your help page says a new shop waits until four documents are approved before its first payment.{ref(1, "read")}'),
      ('What I would do first', 'Let it take up to ₹10,000 while the documents are checked. I would agree that limit with your risk team before anything is built.'),
      ('What I have done before', 'I moved a new merchant’s first sale from nine days after sign-up to three.')])}
      <div class="notes under"><ol><li id="read1" tabindex="-1"><b>1</b><div><strong>Lumen Pay help page</strong><p>“You can accept payments once all four documents are approved.”</p></div></li></ol><p class="fine">The page at the link a candidate sends shows where facts about your company were read. Everyone here is made up.</p></div></div>
  </div></div></section>
<section id="role"><div class="wrap split wide-r">
  <div>{head('Post a role in a few lines')}<p>Say who you need, the pay and the work itself. Change the words, and see what candidates will see.</p><p class="fine">A sample. The real form also asks for skills and a description.</p></div>
  <div>
    <p class="say-role" id="say">I need a <select data-d="who" aria-label="Role"><option>Product Designer</option><option>Product Manager</option><option>Backend Engineer</option><option>Content Writer</option></select> <select data-d="type" aria-label="Kind of work"><option>full time</option><option>on contract for 3 months</option><option>for a one-off project</option></select>, <select data-d="place" aria-label="Place"><option>remote in India</option><option>on site in Bengaluru</option><option>hybrid in Bengaluru</option></select>, with <select data-d="years" aria-label="Experience"><option>3 to 6 years</option><option>1 to 3 years</option><option>6 to 10 years</option></select> of experience, for <select data-d="pay" id="pay" aria-label="Pay">{''.join(f'<option data-for="{t}">{p}</option>' for t, ps in PAYS.items() for p in ps)}</select>, to <select data-d="problem" aria-label="The work"><option>make refunds simple</option><option>help small shops get paid on time</option><option>rebuild the sign-up</option></select>.</p>
    <div class="card-job"><span class="mark" aria-hidden="true">L</span><div><h3 data-pv="who">Product Designer</h3><p>Lumen Pay · <span data-pv="place">Remote in India</span></p><p class="pay" data-pv="pay">₹18 to 22 lakh a year</p><p><span data-pv="problem">Make refunds simple</span>. <span data-pv="type">Full time</span>, <span data-pv="years">3 to 6 years</span>.</p></div></div>
  </div>
</div></section>
<section class="tint"><div class="wrap split wide-r">
  <div>{head('Candidates know where they stand')}<p>Move someone forward, or decide not to, and Rolish tells them at once in plain words.</p></div>
  <div class="tell"><div class="stages" role="group" aria-label="Stage of a sample application">{''.join(f'<button type="button" data-say="{s}" aria-pressed="{"true" if i == 0 else "false"}">{l}</button>' for i, (l, s) in enumerate([('Shortlisted', 'The hiring team shortlisted your application.'), ('Interview', 'The hiring team would like to interview you. Pick a time that suits you.'), ('Offer', 'You have an offer. See the pay and the terms, then accept, ask or decline.'), ('Not moving forward', 'The hiring team is not moving forward with your application.')]))}</div>
    <p class="hears"><small>What the candidate reads</small><span id="hears" aria-live="polite">The hiring team shortlisted your application.</span></p></div>
</div></section>
<section id="checks"><div class="wrap">{head('What Rolish checks, and what it does not')}{facts([('Your work email', 'A code goes to the work address of everyone who posts a role or reads an application, and again every 90 days.'), ('Your company', 'A person at Rolish reviews it before it can receive a single application.'), ('Not the candidate', 'Rolish does not check identity or past employers. Please do that yourself, as you would anywhere.')], 'three-f')}</div></section>
''' + ends('hiring'), changed=CHANGED['hiring'], trail=[('/hiring.html', 'Hiring teams')])

# ------------------------------------------------------------------ insiders. Its talks are not open, so search engines are not sent here.
page('/insiders.html', 'People you know at companies that are hiring | Rolish',
     'See which of your own connections work at a company with an open job, and talk to other candidates in small groups.',
 hero('Someone you know may already work there',
   'Rolish sets the people you know beside the jobs that are open. In Groups, candidates share jobs and answer each other. Nobody here sells a referral.',
   '<div class="cta"><a class="btn" href="#connections">See how it works</a>' + (door('line') if IS_PRIVATE else '<a class="btn line" href="/start.html">Get early access</a>') + '</div>',
   picture('s-network', 'Two companies with open jobs. Beside each, the people you know there, each with a button to write a note', '', small='s-know', eager=True),
   'From the app. The people and companies are made up.')
 + f'''<section class="first" id="connections"><div class="wrap">{head('Your own connections, beside the job', 'A person inside can tell you how the team works. First you need to see that you know them.')}
  {facts([('Ask LinkedIn for your file', 'LinkedIn lets you download a list of your connections. It can take up to two days to arrive. Rolish never signs in to LinkedIn.'), ('Upload it', 'It is read once and not kept. Email addresses in it are dropped.'), ('See who you know', 'They stand beside each open job at their company. Only you see them, and you can delete them all.')], 'three-f')}
</div></section>
<section class="tint" id="note"><div class="wrap split">
  <div>{head('A note that you send yourself')}<p>Pick a person, and Rolish fills in a short note. Ask for advice, or ask if they would refer you.</p><p>Change any word, copy it and send it on LinkedIn. Rolish does not write to your connections.</p></div>
  <div class="mail" role="group" aria-label="A sample note"><p class="mail-t">Your note to Farah</p><div class="mail-b"><p>Hi Farah, hope you are well. I am looking at the Senior Product Manager, Checkout role at Tidewater Pay. Could I ask you two or three questions about the team and how it works? Ten minutes is plenty.</p></div><div class="mail-f"><span>Rolish sends nothing. You paste it and press send.</span></div></div>
</div></section>
<section id="groups"><div class="wrap split">
  <div>{head('Groups for people who are also looking')}
  {rows([('Share a job', 'One that is not right for you may be right for someone else.'), ('Ask what you would not ask in public', 'How others explained a gap, or what a second round was like.'), ('Choose your name', 'Members see the name you pick, and nothing else about you.'), ('Open, or by invitation', 'Start a group for anyone looking, or only for people you send a link.'), ('No hiring teams', 'A hiring account cannot open a group. Anyone looking for work can join an open one, so leave out what must stay private.')])}</div>
  {shown(picture('s-circle', 'A group. One member shares a job, and another asks how to explain a six month gap', '', small='s-group'), 'From the app. The people and companies are made up.')}
</div></section>
<section class="tint" id="sessions"><div class="wrap">{head('Later: a paid talk with someone who works there', 'Not open yet. Today nobody can be booked, and nobody is paid.')}
  {facts([('What you could ask', 'How the team works, what the role is like, or how their interviews run. A talk is 20 or 45 minutes.'), ('What money will not buy', 'A referral, an interview or a job. You pay for time. An insider may not sell or promise any of the three.'), ('Who could be an insider', 'Someone with a checked work email, whose employer allows it. No company secrets, no interview questions, no recording.')], 'three-f')}{'' if IS_PRIVATE else '<p class="more-l"><a href="/start.html?as=insider">Become an insider</a></p>'}</div></section>
<section><div class="wrap split">{head('Questions people ask')}{questions([
   ('Will Rolish message my connections?', 'No. It never contacts them. You choose whom to write to, and you send the note yourself.'),
   ('Can I pay for a referral?', 'No. If someone refers you, it is free and their own choice.'),
   ('What if I know nobody there?', 'Then write to the hiring manager with an idea. That is what the rest of Rolish is for.')])}</div></section>''' + ends('insiders'), trail=[('/insiders.html', 'Insiders')])

# ------------------------------------------------------------------ how it works, and what happens to data
# Everything that leaves passes this screen, so the page about trust shows it.
APPROVE = lambda: shown(picture('s-approve', 'A pitch in the app, before it is sent. It says who gets it, then the email to read and edit, with the case study and the resume beside it, and a button to send it.', '', small='s-approve-m'), 'From the app, with a made-up job.')
DOES = [
 ('Finds roles', 'It reads the public job boards of a few dozen companies, most of them in technology, and sets each role against your profile. A job site lists far more. Roles that do not suit you are set aside, where you can still see them.'),
 ('Works on what you found', 'Paste a job from anywhere else. Or name a company that has posted nothing, and the work you would do there. Rolish must be able to read the company’s website. That pitch goes by email only, and the email says that no job was posted. You approve every word.'),
 ('Writes the first draft', 'Only from the profile you confirmed, the job post and public pages. Each fact shows its source, and a claim about you that it cannot back is removed.'),
 ('Prepares you for interviews', 'It reads up on the company, with a source beside each fact, and writes questions from your own resume.'),
 ('Watches for replies', 'A reply stops every follow-up. Rolish counts visits to your page, never who made them, and puts no tracking in the email.'),
]
WAITS = [
 ('Every email', 'You choose who gets it and approve the final words, follow-ups and replies too.'),
 ('Every WhatsApp message', 'Rolish opens WhatsApp with the words filled in, to a number you type. The number stays in your browser.'),
 ('Every change', 'Lines you edit are marked “not checked” until you ask for a check. You can go back to an earlier version.'),
]
NEVER = [
 ('Sends anything without you', 'No application, follow-up or reply goes to a company until you approve it.'),
 ('Signs in to your LinkedIn', 'It never asks for that password. You send every LinkedIn message yourself.'),
 ('Shows what you earn', 'Not to a hiring team, and not to an AI model. The same is true of the least you would accept.'),
 ('Floods an inbox', 'Through Rolish, one address gets at most one new pitch a week, whoever is sending.'),
 ('Copies your voice', 'It can play an introduction you recorded. It never makes speech in your voice.'),
]
SHARED = [
 ('The company you apply to', 'Your name, email, page, resume and voice introduction, if you recorded one. You are told before you send. If they use Rolish, everyone there whose work email is checked can read it.'),
 ('Anthropic', 'Its AI, Claude, reads your resume and writes drafts. It keeps what it is sent for up to 30 days, longer if a safety check flags it, and does not train its models on it.'),
 ('Google', 'Sends your emails, if you connect it. When interview notes open, Google’s Gemini will write down recorded calls, and is asked not to store them.'),
 ('Hunter', 'May be asked for work addresses at a company. It gets the company and the department, and nothing about you.'),
 ('The services Rolish runs on', 'The app and its database are in Mumbai, with Amazon Web Services and Supabase. Resend, in the United States, sends the sign-in codes.'),
]
PATH = [('Rolish', 'Finds a role that fits, and shows why'), ('You', 'Pick it, or skip it'), ('Rolish', 'Drafts the page, the email and the resume'), ('You', 'Read them, change them and choose who gets them'), ('You', 'Press Send'), ('Rolish', 'Shows you the reply, and drafts yours')]
WHO_DOES = '<section class="first lanes" aria-label="Who does what, from a role to a reply"><div class="wrap"><ol class="path">' + ''.join(f'<li{" class=mine" if who == "You" else ""}><b>{who}</b><span>{does}</span></li>' for who, does in PATH) + '</ol></div></section>'
page('/trust.html', 'How Rolish works: what it does and what it never does',
     'Email goes out only after you approve it, from your own Gmail. Claims are traced to your profile. Your pay is never shown to a hiring team.',
 f'''<div class="wrap page-h">{crumbs([('/trust.html', 'How it works')])}<h1>How Rolish works, and where you decide</h1><p class="lede">Rolish does the reading and the first draft. Anything that reaches another person waits for you.</p>
 <nav class="jump" aria-label="On this page"><a href="#does">What it does</a><a href="#waits">What waits for you</a><a href="#never">What it never does</a><a href="#data">Your data</a><a href="#teams">Hiring teams</a></nav></div>''' + WHO_DOES
 + f'''<section class="tint" id="approve"><div class="wrap split wide-r"><div>{head('The screen every pitch waits on')}<p>First, who it goes to, and what Rolish does not know about them. Then the email, the page and the resume, each open to change.</p><p>Approving fixes the words. A second press, on Send, is what makes it leave.</p></div>{APPROVE()}</div></section>'''
 + f'''<section class="sides"><div class="wrap">{''.join(f'<div id="{i}"><h2>{h}</h2>{rows(items)}</div>' for i, h, items in [('does', 'What it does', DOES), ('waits', 'What waits for you', WAITS), ('never', 'What it never does', NEVER)])}</div></section>'''
 + f'''<section class="tint" id="data"><div class="wrap split"><div>{head('What happens to your data', 'Rolish does not sell it, or use it for advertising.')}{INBOX}</div><div>{rows(told('gmail', 'pay', 'resume', 'linkedin', 'leaving', 'stays'))}<div class="faq others"><details><summary>Who else receives it{ic("down")}</summary>{rows(SHARED)}</details></div></div></div></section>'''
 + f'''<section id="teams"><div class="wrap">{head('How hiring teams are checked')}{facts([('Work email', 'Everyone who posts a role or reads an application proves it with a code, and again every 90 days.'), ('Company', 'A person at Rolish reviews each company before it can receive applications.'), ('What is not checked', 'Rolish does not check a candidate’s identity or past employers. Hiring teams should do that themselves.')], 'three-f')}</div></section>'''
 + who_part().replace('<section id="who">', '<section class="tint" id="who">') + ends('trust'), changed=CHANGED['trust'], trail=[('/trust.html', 'How it works')])

# ------------------------------------------------------------------ pricing
page('/pricing.html', f'Rolish pricing: free during {STAGE}',
     f'Rolish is free for candidates and hiring teams during {STAGE}. There are no paid plans today.',
 f'''<div class="wrap page-h">{crumbs([('/pricing.html', 'Pricing')])}<h1>Free during {STAGE}</h1><p class="lede">For job seekers and for hiring teams. There are no paid plans, and no card is asked for.</p></div>
<section class="first"><div class="wrap plans three-p">
  <div class="plan"><div class="plan-p" role="img" aria-label="An email, a resume, and on top of them one yellow page called: Retry a failed autopay on salary day"><i></i><i></i><div class="way-s"><b>Retry a failed autopay on salary day</b>{LINES}</div></div>
    <h2>Job seekers</h2><p class="price">₹0</p><ul>{''.join(f'<li>{ic("check")}{x}</li>' for x in ['Jobs matched to your profile', 'A page, email and resume for each pitch', 'Fourteen resume templates, a review and a web resume', 'Sending from your own Gmail, and replies in one place', 'Interview preparation and help with an offer'])}</ul></div>
  <div class="plan"><div class="plan-p list">{picture('s-list', 'The list of applicants in the app, each with an idea for the job', '')}</div>
    <h2>Hiring teams</h2><p class="price">₹0</p><ul>{''.join(f'<li>{ic("check")}{x}</li>' for x in ['Post up to 20 new roles a day', 'Read each candidate’s idea, email and resume', 'Message candidates and book interviews', 'Send offers', 'Share the work with your team'])}</ul></div>
  <div class="plan"><div class="plan-p sum" role="img" aria-label="The salary calculator: a CTC of ₹15 lakh is about ₹1,08,599 a month"><p><span>CTC of ₹15 lakh</span><b>₹1,08,599</b><span>in hand, a month</span></p></div>
    <h2>Anyone, with no account</h2><p class="price">₹0</p><ul>{''.join(f'<li>{ic("check")}<a href="{to}">{x}</a></li>' for to, x in [('/resume-templates/', 'Fourteen resume templates, in Word and PDF'), ('/tools/resume-checker/', 'A resume checker that gives no score'), ('/tools/interview-questions/', 'Interview questions from a job post'), ('/tools/in-hand-salary-calculator/', 'In-hand salary and offer calculator'), ('/tools/', 'Every free tool')])}</ul></div>
</div></section>
<section class="tint" id="limits"><div class="wrap">{head('What a job seeker can do in a day')}
  <ul class="caps">{''.join(f'<li><b>{n}</b><h3>{h}</h3><span class="tally{c}" aria-hidden="true">{"<i></i>" * n}</span><p>{p}</p></li>' for n, h, p, c in [
    (10, 'pitch drafts', 'Each is a page, an email and a resume for one job.', ' leafs'),
    (5, 'interview preparations', 'Questions from your own resume, and what is public about the company.', ''),
    (20, 'emails', 'Follow-ups and replies count towards the 20.', '')])}</ul>
  <p class="note caps-n"><b>One address gets one new pitch a week,</b> whoever is sending, so nobody’s inbox is flooded through Rolish. Replies in a conversation are not held back by this.</p></div></section>
<section><div class="wrap split">{head('What could cost money later')}{rows([
  ('After testing', 'No price has been set. Rolish holds no card details from you, so nothing can be charged without asking you first.'),
  ('Insider sessions', 'These will be paid for, one session at a time, when they open. They are not open yet.')])}</div></section>
<section class="tint"><div class="wrap split">{head('Questions about money')}{questions([
  ('Does this turn into a paid plan by itself?', 'No. There is no trial and no card on file, so there is nothing to forget to cancel.'),
  ('Do hiring teams pay to see me?', 'No. They pay nothing today, and they cannot search for candidates. A team sees you only when you apply to it.'),
  ('Can I pay to be shown first?', 'No. Nothing on Rolish is sold today, and that includes a place in a list.'),
  ('Will Rolish ever ask me to pay for a job?', 'No. An honest employer does not ask for money to hire you. If someone asks in the name of Rolish, do not pay.')])}</div></section>
''' + ends('pricing').replace('<section class="end free-s">', '<section class="end">').replace(free_links(), ''), changed=CHANGED['pricing'], trail=[('/pricing.html', 'Pricing')])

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
if IS_PRIVATE:
    page('/start.html', 'Rolish is in private testing', 'Who can use Rolish today, how to sign in if you were invited, and what the first visit is like.',
     hero('Rolish is in private testing',
       ('A few invited people use the app today, and more are let in a few at a time. You can ask for an invite. Until then, a good part of this site works for anyone.' if HAS_INVITES
        else 'A few invited people use the app today, and <b>new people are not taken yet</b>. A good part of this site works for anyone, though, with no account and no email address.'),
       (f'<div class="cta"><a class="btn" href="{INVITE}">Ask for an invite</a><a class="btn line" href="{SIGN_IN}">Invited? Sign in</a></div>' if HAS_INVITES
        else f'<div class="cta"><a class="btn" href="#now">See what you can use now</a>{door("line")}</div>'))
     + f'''<section class="tint" id="now"><div class="wrap">{head('Use these now, with no account', 'What you type into a tool stays in your browser. Nothing asks for your name or email.')}
  {results([CONTENT['/resume-templates/'] | {'peek': 'Word and PDF, no login | Fourteen resume templates', 'card': 'For freshers, tech, sales, design and more'}, *children(CONTENT['/tools/'])])}</div></section>
<section><div class="wrap">{head('What works in the app today')}
  <div class="works"><div><h3>For job seekers</h3><ul class="ticks">{''.join(f'<li>{ic("check")}{x}</li>' for x in ['Jobs in India set against your resume, with the reasons', 'A page, an email and a resume drafted for one job, for you to change', 'Sending from your own Gmail, after you approve', 'Replies, interview practice and help with an offer'])}</ul><p class="more-l"><a href="/#sample">See a sample page</a></p></div>
  <div><h3>For hiring teams</h3><ul class="ticks">{''.join(f'<li>{ic("check")}{x}</li>' for x in ['Posting a role, once your company is reviewed', 'Reading each person’s idea before the resume', 'Messages, interviews and offers in one place'])}</ul><p class="more-l"><a href="/hiring.html">See what a team gets</a></p></div>
  <div><h3>Not open yet</h3><ul class="ticks off"><li>{ic("x")}Paid talks with someone who works at a company</li><li>{ic("x")}Notes from recorded interview calls</li></ul></div></div></div></section>
<section class="tint" id="invited"><div class="wrap split first-v"><div>{head('If you were invited', 'Sign in with the address you were invited at. Rolish sends a code to it, and there is no password.')}{STEPS}</div>
  {sheet('Before you press Send', 'Three things to ask yourself', 'Read it once as the person who will get it', [('Is every fact about me true?', 'The AI can make mistakes. You are the one who knows.'), ('Is this the right person?', 'Rolish shows who they are, and where the address came from.'), ('Does it sound like me?', 'Change any word. It is your name at the end.')], label='Before you press Send')}</div></section>
<section><div class="wrap split">{head('Questions people ask')}{questions([
   ('When will it open to everyone?', 'There is no date to give you. When it opens, it opens on this page.'),
   ('Can I join a list?', ('Yes. Ask for an invite, and we write to you when there is a place. Asking does not open an account, and every email has a link that deletes your address.' if HAS_INVITES else 'Not yet. There is no list today, and this website does not ask for your name or email.')),
   ('What does it cost?', 'Nothing during private testing, for job seekers and for hiring teams. No card is asked for.'),
   ('Someone offered me an invite for money. Is it real?', 'No. An invite is never sold. Do not pay, and do not share a code that Rolish sent you.')])}</div></section>''')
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
 hero('There is no page here', 'The address may be mistyped, or the page may have moved.',
   '<div class="cta"><a class="btn" href="/">I am looking for work</a><a class="btn line" href="/hiring.html">I am hiring</a></div>')
 + f'<section class="end free-s"><div class="wrap"><div class="end-w"><div><h2>Or use one of these</h2></div></div>{free_links()}</div></section>')

# ------------------------------------------------------------------ legal pages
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

def policy(name, label):
    title, rest = settle(read('policies', name + '.md')).removeprefix('# ').split('\n', 1)
    at = rest.find('\n## ')
    intro, law = marked(rest[:at]), marked(rest[at:])
    others = ''.join(f'<a href="/{n}.html"{" aria-current=page" if n == name else ""}>{l}</a>' for n, l in POLICY_PAGES)
    page(f'/{name}.html', f'{title} | Rolish', f'The Rolish {title.lower()}, with a plain summary of each part.',
         f'<div class="wrap page-h"><nav class="kin" aria-label="Legal pages">{others}</nav><h1>{esc(title)}</h1>{intro}</div>{reading(law)}',
         changed=CHANGED['policies'] if IS_FINAL else '')

for name, label in POLICY_PAGES:
    if IS_FINAL or IS_LOCAL: policy(name, label)
    else: remove(name + '.html')

# ------------------------------------------------------------------ search engines, and links that lead nowhere
if SITE:
    write('robots.txt', f'User-agent: *\nAllow: /\n\nSitemap: {SITE}/sitemap.xml\n')
    write('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
          + ''.join(f'  <url><loc>{esc(SITE + a)}</loc><lastmod>{d}</lastmod></url>\n' for a, d in LISTED.items()) + '</urlset>\n')
else:
    remove('robots.txt'); remove('sitemap.xml')
for name in WRITTEN:
    with open(os.path.join(OUT, name), encoding='utf-8') as f: words = f.read()
    for link in set(re.findall(r'(?:href|src)="(/[^"]*|#[^"]+)"', words)):
        to, _, part = link.partition('#'); to = to.partition('?')[0] or '/' + name
        file = os.path.join(OUT, to.lstrip('/') + ('index.html' if to.endswith('/') else ''))
        if not os.path.isfile(file): sys.exit(f'The site is not right. {name} links to {link}, and there is no such page.')
        if part and file.endswith('.html'):
            with open(file, encoding='utf-8') as f:
                if f'id="{part}"' not in f.read(): sys.exit(f'The site is not right. {name} links to {link}, and that page has no such part.')
print('built', WRITTEN)
