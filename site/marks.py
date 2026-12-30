"""Extra marks for the .md files in site/content, used by build.py.

  ```mail name                    a mail to copy: its subject, its words, a copy button for each.
  Subject: words                  [Words in brackets] are shown as the parts to change.

  Hi [name],
  ```
  @src(key)                       the source of the sentence before it, with the day it was checked
  @sources                        every source the page used, as a list; put it last
  @resume(key)                    a full sample resume from logic/resumes.json, with its files
  @filled(key)                    a table or a mail made by the tools themselves: see logic/filled.mjs
  @gallery                        the thirty types of resume with their files, from logic/templates.json
  @sample(product-manager)        a full sample resume for a role, from the same file, with pictures and files
  ```fix                          weak line | the question to ask | strong line; the strong line must be in the sample
  - Weak | Question | Strong
  ```
  @questions                      the bank of interview questions, by kind of work, from logic/questions.json
  @pay(12)                        monthly in-hand pay for a CTC of 12 lakh, from the same file

For the pages that compare Rolish with others. What we say about a product stands once, in
logic/compare/<name>.json, each fact with its source and the day it was checked. On the page of a
product, content/compare/<name>.md, a fact is called by its name; elsewhere by name.fact:

  @f(price) or @f(naukri.price)   the fact, with the number of its source
  @steps(s1,s2) @facts(a,b)       facts as a numbered list, and as a plain list
  @paths                          the steps of that product beside those of Rolish, drawn, and what the company gets
  @versus                         the table of that product beside Rolish, from "rows"
  @hub(india)                     the table of every product in a group
  @open                           who we are, that Rolish is not open, and that we are not connected
  ```choose                       two lists side by side; a line that is not "- ..." starts a list
  @sources                        lists these sources too, by number
The build stops on a fact with no source or no date, and on money written in the page itself.

For the list of companies that raised money and have open jobs (docs/RAISED_LIST.md):

  @raised                         the list, from logic/raised.json, newest first, with its filters
The build stops on a company with a missing link, date or job. It does NOT stop because the list is old,
since that would hold up every other page: the page says that it is old instead.
"""
import collections, datetime, html, json, os, re
import plans
HERE = os.path.dirname(os.path.abspath(__file__))
esc = lambda words: html.escape(words, quote=False)
def load(*path):
    with open(os.path.join(HERE, *path), encoding='utf-8') as f: return json.load(f)
SOURCES = load('logic', 'sources.json')
RESUMES = load('logic', 'resumes.json')
FILLED = load('logic', 'filled.json')
TEMPLATES = load('logic', 'templates.json')
GROUPS = ('india', 'global', 'apply', 'outreach', 'resume', 'ours')
MONEY = re.compile(r'(₹|US\$|\$|Rs\.?)\s?\d')
def faults(slug, p):
    """What is missing in the data of one product. A fact nobody can check does not go on the site."""
    out = [f'no "{k}"' for k in ('name', 'group', 'order', 'page', 'site', 'sources', 'facts', 'rows') if k not in p]
    if out: return out
    if p['group'] not in GROUPS: out.append(f'the group "{p["group"]}"')
    # A day of room for the dates: a server on UTC is behind India.
    for key, s in p['sources'].items():
        if not s.get('name'): out.append(f'source "{key}" has no name')
        if not str(s.get('url', '')).startswith('/' if slug == 'rolish' else 'https://'): out.append(f'source "{key}" has no address')
        try:
            if datetime.date.fromisoformat(s.get('checked', '')) > datetime.date.today() + datetime.timedelta(1): out.append(f'source "{key}" was checked on a day to come')
        except ValueError: out.append(f'source "{key}" has no date')
    for key, f in p['facts'].items():
        if not f.get('say', '').strip(): out.append(f'fact "{key}" is empty')
        if f.get('source') not in p['sources']: out.append(f'fact "{key}" has no source')
    out += [f'no fact "{key}", which the big table needs' for key in ('what', 'suits', 'price', 'runs') if key not in p['facts']]
    for row in p['rows']:
        if row['them'] not in p['facts']: out.append(f'row "{row["label"]}" asks for the fact "{row["them"]}"')
        if row['us'] not in COMPARE.get('rolish', p)['facts']: out.append(f'row "{row["label"]}" asks for the Rolish fact "{row["us"]}"')
    return out
COMPARE = {name[:-5]: load('logic', 'compare', name) for name in sorted(os.listdir(os.path.join(HERE, 'logic', 'compare'))) if name.endswith('.json')}
# Our own prices show only when they are open: a fact may have other words for then. See plans.py.
for _fact in COMPARE['rolish']['facts'].values():
    _words = _fact.pop('open', '')
    if _words and plans.PRICES_OPEN: _fact['say'] = re.sub(r'\{([\w-]+)\}', lambda m: plans.rupees(next(p['price'] for p in plans.PLANS if p['key'] == m[1])), _words)
for _slug, _p in COMPARE.items():
    if faults(_slug, _p): raise SystemExit(f'The site was not built. site/logic/compare/{_slug}.json: ' + '; '.join(faults(_slug, _p)))

def day(iso, short=False):
    d = datetime.date.fromisoformat(iso)
    return f'{d.day} {d:%b %Y}' if short else f'{d.day} {d:%B %Y}'

# ------------------------------------------------------------------ companies that raised money and have open jobs
WORK = {'engineering': 'Software and data', 'design': 'Product and design', 'sales': 'Sales and marketing', 'finance': 'Finance, risk and legal',
        'operations': 'Operations, support and people', 'hardware': 'Hardware, factory and lab', 'health': 'Nursing and health care'}
BOARDS = ('keka', 'greenhouse', 'lever', 'ashby', 'page', 'hand')
OLD_AFTER, STALE_AFTER = 90, 14   # days: a round, and a check of the list. The same as in logic/raised.mjs.
def raised_faults(c, today=None):
    """What is missing or wrong in one company of logic/raised.json."""
    today = today or datetime.date.today()
    out = [f'no "{k}"' for k in ('name', 'what', 'place', 'cities', 'work', 'round', 'amount', 'date', 'news', 'careers', 'board', 'jobs', 'seen', 'titles') if not c.get(k)]
    if out: return out
    days = {'date': c['date'], 'seen': c['seen'], **{f'news {i}': n.get('checked', '') for i, n in enumerate(c['news'], 1)}}
    for key, iso in days.items():
        try:
            if datetime.date.fromisoformat(iso) > today + datetime.timedelta(1): out.append(f'"{key}" is a day to come')
        except (TypeError, ValueError): out.append(f'"{key}" is not a day')
    if any(not n.get('name') or not str(n.get('url', '')).startswith('https://') for n in c['news']): out.append('a news report with no name or address')
    if not c['careers'].startswith('https://'): out.append('no address for its jobs')
    if c['board'].get('type') not in BOARDS: out.append(f'the board "{c["board"].get("type")}"')
    if c['board'].get('type') in BOARDS[:4] and not re.fullmatch(r'[\w.-]+', c['board'].get('slug', '')): out.append('a board with no name of its own')
    if type(c['jobs']) is not int or c['jobs'] < 1: out.append('no open job')
    elif not min(2, c['jobs']) <= len(c['titles']) <= 3: out.append('two or three job titles are needed')
    out += [f'the kind of work "{w}"' for w in c['work'] if w not in WORK]
    words = ' '.join([c['name'], c['what'], c['place'], c['round'], c['amount'], c.get('note', ''), *c['cities'], *c['titles']])
    if '\u2014' in words: out.append('a long dash')
    if '@' in words or re.search(r'\d[\d\s-]{8,}\d', words): out.append('what looks like an email address or a phone number')
    if c['amount'] in ('Reports differ',) and len(c['news']) < 2: out.append('two reports are needed to say that reports differ')
    return out
RAISED = load('logic', 'raised.json')
for _c in RAISED:
    if raised_faults(_c): raise SystemExit(f'The site was not built. site/logic/raised.json, {_c.get("name", "a company with no name")}: ' + '; '.join(raised_faults(_c)))
if len({c['name'].lower() for c in RAISED}) < len(RAISED): raise SystemExit('The site was not built. site/logic/raised.json has a company twice.')
# The page is only as fresh as the company nobody has looked at for longest.
RAISED_CHECKED = min(c['seen'] for c in RAISED)
def tint(name):
    """The colour the app gives a company that has no logo: tintFor in app/src/components/ui/Avatar.tsx."""
    total = 7
    for letter in name: total = (total * 31 + ord(letter)) % 9973
    return total % 7
def raised(today=None):
    today = today or datetime.date.today()
    age = lambda iso: (today - datetime.date.fromisoformat(iso)).days
    def row(c):
        when = lambda iso: f'<time datetime="{iso}">{day(iso, True)}</time>'
        reports = ''.join(f'<a href="{html.escape(n["url"])}"><span class="sr">{esc(c["name"])} in </span>{esc(n["name"])}</a>' for n in c['news'])
        money = {'Reports differ': 'Raised, but reports differ', 'Not made public': 'Raised, amount not public'}.get(c['amount'])
        got = f'<b>{money}</b>' if money else f'{"Borrowed" if c["round"] == "Loan" else "Raised"} <b>{esc(c["amount"][0].lower() + c["amount"][1:])}</b>'
        note = f'<p class="r-m">{esc(c["note"])}</p>' if c.get('note') else ''
        one = c['jobs'] == 1
        return (f'<li data-cities="{html.escape("|".join(c["cities"]))}" data-work="{"|".join(c["work"])}" data-date="{c["date"]}" data-jobs="{c["jobs"]}">'
                f'<div class="r-w"><i class="mk mk-{tint(c["name"])}" aria-hidden="true">{esc(c["name"][0].upper())}</i><div><h2 class="r-n">{esc(c["name"])}</h2><p class="r-m">{esc(c["place"])}</p><p>{esc(c["what"])}</p></div></div>'
                f'<div class="r-g"><p>{got}</p><p>{esc(c["round"])}, {when(c["date"])}</p>'
                f'<p class="r-old"{"" if age(c["date"]) > OLD_AFTER else " hidden"}>More than {OLD_AFTER} days ago</p>{note}</div>'
                f'<div><p><b>{c["jobs"]} open job{"" if one else "s"}</b> in India, seen {when(c["seen"])}</p><ul class="r-t">{"".join(f"<li>{esc(t)}</li>" for t in c["titles"])}</ul></div>'
                f'<div class="r-l"><a class="btn line" href="{html.escape(c["careers"])}">See the job{"" if one else "s"}<span class="sr"> at {esc(c["name"])}</span></a><p><span class="r-m">News</span>{reports}</p></div></li>')
    count = lambda key: collections.Counter(v for c in RAISED for v in c[key])
    last = ('Across India', 'Remote')
    cities = sorted(count('cities').items(), key=lambda x: (x[0] in last, -x[1], x[0]))
    work = [(k, count('work')[k]) for k in WORK if count('work')[k]]
    choose = lambda name, label, first, options: f'<div class="field"><label for="{name}">{label}</label><select id="{name}"><option value="">{first}</option>{options}</select></div>'
    return (f'<p class="note r-stale" id="stale"{"" if age(RAISED_CHECKED) > STALE_AFTER else " hidden"}><b>This list is getting old.</b> We last checked it on {day(RAISED_CHECKED)}. Jobs may have closed since then, so trust each company’s own page.</p>'
            f'<form class="r-f js-only" id="pick" data-checked="{RAISED_CHECKED}">'
            + choose('city', 'City of the job', 'Any city', ''.join(f'<option value="{html.escape(k)}">{esc(k)} ({n})</option>' for k, n in cities))
            + choose('work', 'Kind of work', 'Any kind', ''.join(f'<option value="{k}">{esc(WORK[k])} ({n})</option>' for k, n in work))
            + '<div class="field"><label for="sort">Order</label><select id="sort"><option value="date">Newest funding first</option><option value="jobs">Most open jobs first</option></select></div></form>'
            f'<div class="r-c"><p id="count" role="status">{len(RAISED)} companies</p><button class="r-clear" id="clear" type="button" hidden>Clear filters</button></div>'
            f'<ul class="raised" id="raised">{"".join(row(c) for c in sorted(RAISED, key=lambda c: (c["date"], c["name"]), reverse=True))}</ul>'
            '<p class="note" id="none" hidden>No company on this list matches both. Try any city, or any kind of work.</p>')

def gaps(words): return re.sub(r'\[([^\]]+)\]', r'<mark>[\1]</mark>', esc(words))
def paragraphs(words): return ''.join('<p>' + gaps(p).replace('\n', '<br>') + '</p>' for p in re.split(r'\n\s*\n', words.strip()))
def copy(to, label): return f'<button class="btn line js-only" type="button" data-copy="#{to}">{label}</button>'
def mail(name, subject, body):
    top = f'<div class="letter-s"><p><span>Subject</span> <b id="{name}-s">{gaps(subject)}</b></p>{copy(name + "-s", "Copy subject")}</div>' if subject else ''
    return f'<div class="letter">{top}<div class="letter-b" id="{name}-b">{paragraphs(body)}</div>{copy(name + "-b", "Copy mail" if subject else "Copy")}</div>'

def table(heads, rows, last=False):
    cells = lambda row: ''.join(f'<th scope="row">{esc(c)}</th>' if i == 0 else f'<td>{esc(c)}</td>' for i, c in enumerate(row))
    body = ''.join(f'<tr{" class=sum" if last and i == len(rows) - 1 else ""}>{cells(row)}</tr>' for i, row in enumerate(rows))
    return f'<div class="table nums"><table><thead><tr>{"".join(f"<th scope=col>{esc(h)}</th>" for h in heads)}</tr></thead><tbody>{body}</tbody></table></div>'

def filled(key):
    if key == 'salary': return table(['CTC a year', 'In-hand a month, PF on ₹25,000 limit', 'In-hand a month, PF on full basic', 'Income tax a year (first case)'], FILLED[key])
    if key == 'breakdown': return table(['CTC of ₹15 lakh', 'A month', 'A year'], FILLED[key], last=True)
    if key == 'notice': return table(['Notice', 'Last day, counting from the next day', 'Last day, if the day you resign is day 1'], FILLED[key])
    m = FILLED['noticeMail'] if key == 'notice-mail' else FILLED['followUps'][key]
    return mail('f-' + key, m['subject'], m['body'])

def resume(key):
    r = RESUMES[key]
    def section(s):
        rows = []
        for item in s['items']:
            if isinstance(item, str): rows.append(f'<li>{esc(item)}</li>'); continue
            if rows and rows[-1].startswith('<li>'): pass
            head = f'<p class="cv-h"><b>{esc(item["what"])}</b><span>{esc(item.get("when", ""))}</span></p>' + (f'<p class="cv-w">{esc(item["where"])}</p>' if item.get('where') else '')
            rows.append(head + (f'<ul>{"".join(f"<li>{esc(l)}</li>" for l in item["lines"])}</ul>' if item.get('lines') else ''))
        inner = ''.join(rows)
        return f'<h4>{esc(s["title"])}</h4>' + (f'<ul>{inner}</ul>' if isinstance(s['items'][0], str) and len(s['items']) > 1 else f'<p>{esc(s["items"][0])}</p>' if isinstance(s['items'][0], str) else inner)
    files = f'<p class="files"><a class="btn line" href="/files/{key}.docx" download>Word file</a><a class="btn line" href="/files/{key}.pdf" download>PDF</a><span>An example. Replace every line with your own.</span></p>'
    return f'<div class="cv" role="group" aria-label="Sample resume: {esc(r["label"])}"><p class="cv-n">{esc(r["name"])}</p><p class="cv-c">{esc(r["contact"])}</p>{"".join(section(s) for s in r["sections"])}</div>{files}'

def webp(name):
    with open(os.path.join(HERE, 'img', 'templates', name + '.webp'), 'rb') as f: b = f.read(30)
    if b[12:16] != b'VP8 ': raise SystemExit(f'The site was not built. {name}.webp is not a plain WebP.')
    return int.from_bytes(b[26:28], 'little') & 0x3fff, int.from_bytes(b[28:30], 'little') & 0x3fff
def template_files(path, name):
    """The two buttons. Word first, since that is the one to type in."""
    def one(kind, end):
        if not os.path.exists(os.path.join(HERE, 'content', 'files', f'{path}.{end}')): raise SystemExit(f'The site was not built. content/files/{path}.{end} is missing: see logic/make-templates.ts.')
        return f'<a class="btn line" href="/files/{path}.{end}" download="{esc(name)}.{end}">{kind}<span class="sr">, {esc(name)}</span></a>'
    return f'<p class="g-f">{one("Word", "docx")}{one("PDF", "pdf")}</p>'
# The names of the types in the app, and which are one plain column there: a test compares both with its code.
NAMES = {'classic': 'Classic', 'harvard': 'Campus classic', 'sidebar': 'Side column', 'timeline': 'Timeline', 'combination': 'Results, then jobs', 'targeted': 'Made for one job',
         'skills': 'By skill', 'returner': 'Coming back', 'defence': 'Leaving the services', 'starter': 'First steps', 'campus': 'Placement', 'bschool': 'Business school grid',
         'metrics': 'Big numbers', 'scorecard': 'Targets and results', 'charts': 'Drawn', 'stories': 'Three or four stories', 'projects': 'Project list', 'freelance': 'For hire',
         'engineer': 'Engineer', 'columns': 'Two columns', 'portfolio': 'Portfolio cover', 'leader': 'For a board', 'biography': 'Biography', 'academic': 'Academic CV',
         'licence': 'Licence first', 'biodata': 'Government bio-data', 'european': 'European CV', 'gulf': 'Gulf CV', 'handbill': 'One-page flyer', 'letter': 'Letter and resume'}
PLAIN = ('classic', 'harvard', 'engineer', 'gulf', 'letter')
def pages(path):
    with open(os.path.join(HERE, 'content', 'files', path + '.pdf'), 'rb') as f: return len(re.findall(rb'/Type /Page\b(?!s)', f.read()))
def gallery():
    """All of them stand on the page. The choice is a set of radio buttons that the style sheet reads, so it works with no script."""
    low = lambda words: esc(words if words[1].isupper() else words[0].lower() + words[1:]).removesuffix('.')
    def card(i, t):
        key = t['id']; w, h = webp(key); name = NAMES[key]; isPlain = key in PLAIN; count = pages('templates/' + key)
        kinds = ' '.join(c['id'] for c in TEMPLATES['choices'] if key in c['best'])
        load = 'decoding="async"' if i < 4 else 'loading="lazy" decoding="async"'
        layout = 'Safe for online forms' if isPlain else 'Best sent to a person'
        return (f'<li data-id="{key}" data-for="{kinds}"><a class="g-p" data-large="{name}" data-does="{esc(t["does"])}" data-pages="{count}" href="/files/templates/{key}.pdf"><img src="/img/templates/{key}.webp" width="{w}" height="{h}" alt="Open {name} large. {esc(t["shows"])}" {load}><span class="g-o" aria-hidden="true">See it large</span></a>'
                f'<h2 class="g-n">{name}</h2><div class="g-i"><p class="g-w">{esc(t["suits"])}</p><p class="g-no"><b>Skip it if</b> {low(t["skip"])}.</p></div><p class="g-l{" is-ok" if isPlain else ""}">{layout}</p>'
                f'{template_files("templates/" + key, name + " resume template")}</li>')
    pick = lambda i, label, on='': f'<label><input type="radio" name="for" value="{i}" id="for-{i}"{on}><span>{esc(label)}</span></label>'
    tip = lambda i, words: f'<span data-tip="{i}">{esc(words)}</span>'
    return (f'<div class="g"><fieldset class="g-c"><legend>Which story is yours?</legend><div>{pick("all", "All", " checked")}{"".join(pick(c["id"], c["label"]) for c in TEMPLATES["choices"])}</div></fieldset>'
            f'<p class="g-s"><b class="js-only" id="shown" role="status">{len(TEMPLATES["templates"])} types</b> <span class="g-t">{tip("all", "Pick the one that sounds like you, and fewer will be left.")}{"".join(tip(c["id"], c["tip"]) for c in TEMPLATES["choices"])}</span></p>'
            f'<ul class="g-all" id="templates" data-best="{html.escape(json.dumps([{"id": c["id"], "best": c["best"]} for c in TEMPLATES["choices"]]))}">{"".join(card(i, t) for i, t in enumerate(TEMPLATES["templates"]))}</ul></div>')

MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split()
def sample(key):
    role = TEMPLATES['roles'][key]; p = TEMPLATES['people'][role['person']]
    def month(m): return f'{MONTHS[int(m[5:]) - 1]} {m[:4]}' if m else 'present'
    def entry(what, when, where, lines=()): return (f'<p class="cv-h"><b>{esc(what)}</b><span>{esc(when)}</span></p><p class="cv-w">{esc(where)}</p>' + (f'<ul>{"".join(f"<li>{esc(l)}</li>" for l in lines)}</ul>' if lines else ''))
    parts = [('Summary', f'<p>{esc(p["summary"])}</p>'),
             ('Experience', ''.join(entry(j['title'], f'{month(j["start"])} to {month(j["end"])}', f'{j["company"]}, {j["location"]}', j['lines']) for j in p['jobs'])),
             ('Education', ''.join(entry(', '.join(filter(None, (e['degree'], e['field']))), f'{e["start"]} to {e["end"]}', e['place']) for e in p['education'])),
             ('Skills', f'<p>{esc(", ".join(p["skills"]))}</p>')] + ([('Languages', f'<p>{esc("; ".join(p["languages"]))}</p>')] if p.get('languages') else [])
    contact = ' | '.join(filter(None, (p['city'], p['phone'], p['email'], p.get('link'))))
    def shot(f):
        w, h = webp(f'{key}-{f}'); shows = next(t for t in TEMPLATES['templates'] if t['id'] == f)
        return f'<li><a class="g-p" data-large="{NAMES[f]}" href="/files/roles/{key}-{f}.pdf"><img src="/img/templates/{key}-{f}.webp" width="{w}" height="{h}" alt="Open the {esc(role["label"])} resume in the {NAMES[f]} template, large" decoding="async"><span class="g-o" aria-hidden="true">See it large</span></a><h3 class="g-n">{NAMES[f]}</h3>{template_files(f"roles/{key}-{f}", role["label"].capitalize() + " resume, " + NAMES[f])}</li>'
    return (f'<ul class="g-two">{"".join(map(shot, role["files"]))}</ul><p class="g-note">No login. {esc(p["name"])} is an example. Replace every line with your own.</p>'
            f'<details class="bank as-text"><summary>Read it as text <span>to copy a line</span></summary><div class="cv" role="group" aria-label="Sample resume: {esc(role["label"])}"><p class="cv-n">{esc(p["name"])}</p><p class="cv-c">{esc(p["headline"])}</p><p class="cv-c">{esc(contact)}</p>{"".join(f"<h4>{h}</h4>{words}" for h, words in parts)}</div></details>')
SAID = {line for p in TEMPLATES['people'].values() for j in p['jobs'] for line in j['lines']}
def fixes(words):
    def one(line):
        weak, ask, strong = (part.strip() for part in line[2:].split('|'))
        if strong not in SAID: raise SystemExit(f'The site was not built. A strong line is not in any sample: "{strong}".')
        return f'<li><p class="t-w"><span>Weak</span>{esc(weak)}</p><p class="t-q"><span>Ask yourself</span>{esc(ask)}</p><p class="t-s"><span>Strong</span>{esc(strong)}</p></li>'
    return f'<ul class="turns">{"".join(one(l.strip()) for l in words.split(chr(10)) if l.strip())}</ul>'

def questions():
    """The whole bank, closed by kind. The page's script reads it from here, so it stands in one place."""
    def one(q): return f'<div class="bank-q" data-words="{html.escape("|".join(q["words"]))}"><h3>{esc(q["q"])}</h3><p>{esc(q["why"])}</p><ul>{"".join(f"<li>{esc(n)}</li>" for n in q["needs"])}</ul></div>'
    return ''.join(f'<details class="bank" data-kind="{k["kind"]}" data-titles="{html.escape("|".join(k["titles"]))}"><summary><b>{esc(k["name"])}</b><small>{esc(k["questions"][0]["q"])}</small> <span>{len(k["questions"])} questions</span></summary>{"".join(map(one, k["questions"]))}</details>' for k in load('logic', 'questions.json'))

class Marks:
    def __init__(self, product=None): self.kept, self.used, self.cited, self.product = [], [], [], product
    def fact(self, name):
        """A fact as it stands in the data, and the number of its source. The day it was checked stands at the top of the page and beside the source."""
        slug, _, key = name.strip().rpartition('.')
        slug = slug or self.product
        if key not in COMPARE.get(slug, {'facts': {}})['facts']: raise SystemExit(f'The site was not built. No fact is called "{name}" in site/logic/compare/{slug}.json.')
        f = COMPARE[slug]['facts'][key]
        if (slug, f['source']) not in self.cited: self.cited.append((slug, f['source']))
        n = self.cited.index((slug, f['source'])) + 1
        end = '' if f['say'][-1] in '.?!' else '.'
        return f'{esc(f["say"])}{end}<sup class="cite"><a href="#source-{n}" aria-label="Source {n}">{n}</a></sup>'
    def paths(self):
        """The two ways, step by step, and what lands at the end of each. Every word is a fact with a source."""
        p = COMPARE[self.product]
        gets = next((r['them'] for r in p['rows'] if r['label'] in ('What the company gets', 'What they receive', 'What the employer reads', 'What the startup gets')), None)
        steps = lambda keys: '<ol>' + ''.join(f'<li>{self.fact(k)}</li>' for k in keys) + '</ol>'
        lands = lambda kind, papers, key: f'<div class="lands {kind}"><div class="papers-d" aria-hidden="true">{papers}</div><p><b>What the company gets</b>{self.fact(key)}</p></div>'
        one = '<i class="pa"><u></u><u></u><u></u></i>'
        return (f'<div class="ways"><div class="way-t"><h3>{esc(p["name"])}</h3>{steps(["s1", "s2", "s3", "s4"])}{lands("them", one, gets) if gets else ""}</div>'
                f'<div class="way-r"><h3>Rolish</h3>{steps([f"rolish.s{n}" for n in range(1, 6)])}{lands("us", one + one + "<i class=pa><u></u><u></u><u></u><u></u></i>", "rolish.send") if gets else ""}</div></div>')
    def versus(self):
        """The five rows that decide it, then the others in a part that opens."""
        p = COMPARE[self.product]
        FIRST = ('Price', 'Price for you', 'Open to you today', 'Who it suits', 'What the company gets', 'What they receive', 'What the employer reads', 'What the startup gets', 'Jobs', 'Your say')
        top = [p['rows'][0], *sorted((r for r in p['rows'][1:] if r['label'] in FIRST), key=lambda r: FIRST.index(r['label']))][:5]
        rest = [r for r in p['rows'] if r not in top]
        def grid(some):
            rows = ''.join(f'<tr role="row"><th scope="row" role="rowheader">{esc(r["label"])}</th><td role="cell" data-of="{esc(p["name"])}">{self.fact(r["them"])}</td><td role="cell" data-of="Rolish">{self.fact("rolish." + r["us"])}</td></tr>' for r in some)
            return f'<div class="table vs"><table role="table"><thead role="rowgroup"><tr role="row"><td role="cell"></td><th scope="col" role="columnheader">{esc(p["name"])}</th><th scope="col" role="columnheader">Rolish</th></tr></thead><tbody role="rowgroup">{rows}</tbody></table></div>'
        return grid(top) + (f'<details class="bank vs-more"><summary>More differences <span>{len(rest)} rows</span></summary>{grid(rest)}</details>' if rest else '')
    def hub(self, group):
        def name(slug, p): return f'<a href="{f"/compare/{slug}/" if p["page"] else html.escape(p["site"])}">{esc(p["name"])}</a>'
        ones = sorted(((slug, p) for slug, p in COMPARE.items() if p['group'] == group), key=lambda x: x[1]['order'])
        # A phone shows the name, whom it suits and the price; the other two stand again in a part that opens, with no script.
        def cells(slug):
            say = {key: self.fact(f'{slug}.{key}') for key in ('what', 'suits', 'price', 'runs')}
            cell = lambda label, key, c='': f'<td role="cell"{c} data-of="{label}">{say[key]}</td>'
            fold = f'<td role="cell" class="near"><details><summary>What it is<span class="sr">: {esc(COMPARE[slug]["name"])}</span></summary><p>{say["what"]}</p><p>Runs on: {say["runs"]}</p></details></td>'
            return fold + cell('What it is', 'what', ' class="far"') + cell('Who it suits', 'suits') + cell('Price', 'price') + cell('Where it runs', 'runs', ' class="far"')
        rows = ''.join(f'<tr role="row"><th scope="row" role="rowheader">{name(slug, p)}</th>{cells(slug)}</tr>' for slug, p in ones)
        return f'<div class="table all"><table role="table"><thead role="rowgroup"><tr role="row">{"".join(f"""<th scope="col" role="columnheader">{h}</th>""" for h in ("Name", "What it is", "Who it suits", "Price", "Where it runs"))}</tr></thead><tbody role="rowgroup">{rows}</tbody></table></div>'
    def pick(self, words):
        """What the reader wants, and the one place to begin. A line is: what they want | links."""
        link = lambda w: re.sub(r'\[([^\]]+)\]\(([^)]+)\)', r'<a href="\2">\1</a>', esc(w.strip()))
        return '<dl class="pick-u">' + ''.join(f'<div><dt>{esc(l.split("|")[0].strip())}</dt><dd>{link(l.split("|")[1])}</dd></div>' for l in words.split('\n') if l.strip()) + '</dl>'
    def open(self):
        who = f' We are not connected to {esc(COMPARE[self.product]["name"])}.' if self.product else ' We are not connected to any of the others.'
        return f'<p class="ours-n"><b>Rolish is ours,</b> so read this page with that in mind. Every fact has a source.{who}</p>'
    def why(self):
        """Why Rolish and not this one: a sentence, the three facts on each side that show it, and what the other does better."""
        p = COMPARE[self.product]; w = p['why']; name = esc(p['name'])
        rows = [next(r for r in p['rows'] if r['label'] == label) for label in w['rows']]
        side = lambda key: ''.join(f'<li><span>{esc(r["label"])}</span>{self.fact(r["them"] if key == "them" else "rolish." + r["us"])}</li>' for r in rows)
        return (f'<section class="whyus" aria-labelledby="why"><h2 id="why">{esc(w["head"])}</h2><div class="why-g"><div class="why-t"><h3>{name}</h3><ul>{side("them")}</ul></div>'
                f'<div class="why-r"><h3>Rolish</h3><ul>{side("us")}</ul></div></div><p class="why-k"><b>In fairness:</b> {esc(w["keep"])}</p></section>')
    def whys(self):
        """One card for each company with a page: the reason in a sentence, and one fact from each side."""
        def card(slug, p):
            r = next(r for r in p['rows'] if r['label'] == p['why']['rows'][0]); say = lambda f: esc(f['say'].split('. ')[0].rstrip('.'))
            return (f'<li data-g="{p["group"]}"><a href="/compare/{slug}/"><span class="wy-n">Rolish or {esc(p["name"])}</span><b>{esc(p["why"]["head"])}</b><span class="wy-v"><span><i>{esc(p["name"])}</i>{say(p["facts"][r["them"]])}</span>'
                    f'<span class="us"><i>Rolish</i>{say(COMPARE["rolish"]["facts"][r["us"]])}</span></span></a></li>')
        order = ('india', 'global', 'outreach', 'apply', 'resume')
        ones = sorted(((s, p) for s, p in COMPARE.items() if p['page']), key=lambda x: (order.index(x[1]['group']), x[1]['order']))
        return f'<ul class="whys">{"".join(card(s, p) for s, p in ones)}</ul>'
    def choose(self, words):
        lists = []
        for line in filter(None, (l.strip() for l in words.split('\n'))):
            if line.startswith('- '): lists[-1][1].append(line[2:])
            else: lists.append((line, []))
        return '<div class="either">' + ''.join(f'<div><h3>{esc(h)}</h3><ul>{"".join(f"<li>{esc(l)}</li>" for l in ls)}</ul></div>' for h, ls in lists) + '</div>'
    def keep(self, words, block=True):
        self.kept.append(words)
        return f'<!--m{len(self.kept) - 1}-->' if block else f'@@m{len(self.kept) - 1}@@'
    def source(self, key):
        if key not in SOURCES: raise SystemExit(f'The site was not built. No source is called "{key}" in site/logic/sources.json.')
        if key not in self.used: self.used.append(key)
        s = SOURCES[key]
        return self.keep(f'<small class="src">(<a href="{html.escape(s["url"])}">{esc(s["short"])}</a>, checked {day(s["checked"], True)})</small>', False)
    def start(self, words):
        asked = words
        def written(m):
            subject, _, body = m[2].partition('\n') if m[2].startswith('Subject:') else ('', '', m[2])
            return self.keep(mail(m[1], subject.removeprefix('Subject:').strip(), body))
        if (self.product or '@f(' in words or '@hub(' in words) and MONEY.search(words): raise SystemExit(f'The site was not built. A page that compares has a price in its own words: "{MONEY.search(words)[0]}". Put it in site/logic/compare.')
        words = re.sub(r'^```choose\n(.*?)\n```$', lambda m: self.keep(self.choose(m[1])), words, flags=re.S | re.M)
        words = re.sub(r'^```fix\n(.*?)\n```$', lambda m: self.keep(fixes(m[1])), words, flags=re.S | re.M)
        words = re.sub(r'^```pick\n(.*?)\n```$', lambda m: self.keep(self.pick(m[1])), words, flags=re.S | re.M)
        words = re.sub(r'^@gallery$', lambda m: self.keep(gallery()), words, flags=re.M)
        words = re.sub(r'^@sample\(([\w-]+)\)$', lambda m: self.keep(sample(m[1])), words, flags=re.M)
        words = re.sub(r'^@open$', lambda m: self.keep(self.open()), words, flags=re.M)
        words = re.sub(r'^@why$', lambda m: self.keep(self.why()), words, flags=re.M)
        words = re.sub(r'^@whys$', lambda m: self.keep(self.whys()), words, flags=re.M)
        words = re.sub(r'^@raised$', lambda m: self.keep(raised()), words, flags=re.M)
        words = re.sub(r'^@paths$', lambda m: self.keep(self.paths()), words, flags=re.M)
        words = re.sub(r'^@versus$', lambda m: self.keep(self.versus()), words, flags=re.M)
        words = re.sub(r'^@hub\((\w+)\)$', lambda m: self.keep(self.hub(m[1])), words, flags=re.M)
        for mark, tag in (('steps', 'ol'), ('facts', 'ul')):
            words = re.sub(rf'^@{mark}\(([\w.,\s-]+)\)$', lambda m: self.keep(f'<{tag}>' + ''.join(f'<li>{self.fact(k)}</li>' for k in m[1].split(',')) + f'</{tag}>'), words, flags=re.M)
        words = re.sub(r'@f\(([\w.-]+)\)', lambda m: self.keep(self.fact(m[1]), False), words)
        words = re.sub(r'^```mail (\S+)\n(.*?)\n```$', written, words, flags=re.S | re.M)
        words = re.sub(r'@src\(([\w-]+)\)', lambda m: self.source(m[1]), words)
        words = re.sub(r'^@resume\(([\w-]+)\)$', lambda m: self.keep(resume(m[1])), words, flags=re.M)
        words = re.sub(r'@filled\(([\w-]+)\)', lambda m: self.keep(filled(m[1])), words)
        words = re.sub(r'^@questions$', lambda m: self.keep(questions()), words, flags=re.M)
        words = re.sub(r'@pay\((\d+)\)', lambda m: FILLED['inHand'][m[1]], words)
        # The hub has so many that they stand in a part that opens. A link to one of them opens it: see site.js.
        def folded(html): return f'<details class="bank all-src"><summary>All {len(self.cited)} sources <span>with dates</span></summary>{html}</details>' if '@hub(' in asked or self.product else html
        return re.sub(r'^@sources$', lambda m: self.keep(folded('<ul class="sources">' + ''.join(
            f'<li><a href="{html.escape(SOURCES[k]["url"])}">{esc(SOURCES[k]["name"])}</a><span>Checked {day(SOURCES[k]["checked"])}</span></li>' for k in self.used) + '</ul>' if self.used else '<ol class="sources">' + ''.join(
            f'<li id="source-{n}"><a href="{html.escape(COMPARE[p]["sources"][k]["url"])}">{esc(COMPARE[p]["sources"][k]["name"])}</a> <span>Checked {day(COMPARE[p]["sources"][k]["checked"])}</span></li>' for n, (p, k) in enumerate(self.cited, 1)) + '</ol>')), words, flags=re.M)
    def finish(self, words): return re.sub(r'<!--m(\d+)-->|@@m(\d+)@@', lambda m: self.kept[int(m[1] or m[2])], words)

def script(words):
    """A page's script may take functions from site/logic. They are put in front of it, so the browser fetches one file."""
    taken = []
    def take(where):
        if where in taken: return ''
        with open(os.path.join(HERE, 'logic', where), encoding='utf-8') as f: text = f.read()
        before = ''.join(take(name) for name in re.findall(r"^import .* from '\./([\w.]+)';$", text, re.M))
        taken.append(where)
        return before + re.sub(r'^export (?=const|function)', '', re.sub(r"^import .*\n", '', text, flags=re.M), flags=re.M)
    names = re.findall(r"^import .* from '(?:\.\./)+logic/([\w.]+)';$", words, re.M)
    if not names: return words
    front = ''.join(take(name) for name in names)
    return '(() => {\n' + front + re.sub(r"^import .*\n", '', words, flags=re.M) + '})();\n'
