"""Checks the list of companies that raised money and have open jobs. How to use it: docs/RAISED_LIST.md

  python3 site/check_raised.py                    look, and say what a person has to do. Changes nothing.
  python3 site/check_raised.py --write            the same, and put the job boards' new counts in logic/raised.json
  python3 site/check_raised.py --write Glance     only the companies named
  python3 site/check_raised.py --seen Zouk 4      a person counted 4 open jobs in India on Zouk's page today

It never builds, commits, pushes or publishes. It asks one address at a time, waits between them, and
does not open what a site's robots.txt keeps from programs: those are left for a person.
"""
import collections, datetime, html, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request, urllib.robotparser
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.dont_write_bytecode = True
import marks
FILE = os.path.join(marks.HERE, 'logic', 'raised.json')
AGENT = 'page-check/1.0'
GUID = re.compile(r'[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}')
CITIES = ('bengaluru|bangalore|mumbai|delhi|gurugram|gurgaon|noida|hyderabad|chennai|pune|kolkata|ahmedabad|jaipur|kochi|coimbatore|indore|chandigarh')
IN_INDIA = re.compile(rf'\b(india|{CITIES})\b', re.I)
NOT_A_JOB = re.compile(r'talent (network|pool|community)|general application|open application', re.I)
# The first that fits wins, so "Sales Engineer" is sales and "Hardware Engineer" is hardware.
KINDS = [(k, re.compile(p, re.I)) for k, p in (
    ('health', r'nurse|phlebotom|pharmac|doctor|physician|\bward\b|optometr'),
    ('sales', r'sales|account (exec|manager)|marketing|business development|growth|brand|content|social media|partnership|copywriter|seo\b|sdr\b|gtm'),
    ('finance', r'financ|account(ant|s)|tax|audit|legal|complian|risk|credit|collection|investment|treasury|company secretary|fp&a'),
    ('design', r'product manager|product owner|product analyst|design(er| lead)|\bux\b|\bui\b'),
    ('hardware', r'hardware|mechanical|electrical|electronics|embedded|fpga|vlsi|production|plant|chemist|\blab\b|r&d|process engineer|manufactur'),
    ('engineering', r'engineer|developer|\bsde\b|\bsdet\b|\bqa\b|data|scientist|devops|software|architect|full.?stack|machine learning|\bai\b|tech lead|test'),
    ('operations', r'operation|support|customer|\bhr\b|human resource|recruit|talent|admin|project|program|supply|procure|logistic|warehouse|office|people'))]

def kinds(titles):
    """The kinds of work on a board: every kind with at least one job, in the order of the page's filter."""
    found = collections.Counter(next((k for k, p in KINDS if p.search(t)), None) for t in titles)
    return [k for k in marks.WORK if found[k]]

def in_india(country, place):
    """Only a job that says it is in India counts. A blank is not a yes."""
    if country: return country.strip().lower() in ('india', 'in', 'ind')
    return bool(IN_INDIA.search(place or ''))

def read_board(kind, answer):
    """The titles of the jobs in India in what a job board sent."""
    if kind == 'keka': jobs = [(j.get('title'), any(in_india(l.get('countryName'), l.get('name') or l.get('city')) for l in j.get('jobLocations') or [])) for j in answer]
    elif kind == 'greenhouse': jobs = [(j.get('title'), in_india('', (j.get('location') or {}).get('name'))) for j in answer['jobs']]
    elif kind == 'lever': jobs = [(j.get('text'), in_india(j.get('country'), (j.get('categories') or {}).get('location'))) for j in answer]
    elif kind == 'ashby': jobs = [(j.get('title'), any(in_india(((l.get('address') or {}).get('postalAddress') or {}).get('addressCountry'), l.get('location')) for l in [j, *(j.get('secondaryLocations') or [])])) for j in answer['jobs'] if j.get('isListed', True)]
    else: raise ValueError(kind)
    return [' '.join(t.split()) for t, here in jobs if t and here and not NOT_A_JOB.search(t)]

def plain(page):
    """The words of a page, without its marks, in small letters."""
    words = re.sub(r'<(script|style)\b.*?</\1>', ' ', page, flags=re.S | re.I)
    return ' '.join(html.unescape(re.sub(r'<[^>]+>', ' ', words)).split()).lower()

def missing(titles, there):
    """The titles that are no longer there. `there` is a list of titles, or the words of a page."""
    if isinstance(there, str): return [t for t in titles if ' '.join(t.split()).lower() not in there]
    have = [t.lower() for t in there]
    return [t for t in titles if not any(t.lower() in h for h in have)]

def renew(c, titles, today):
    """The company with what its board says now. A title that has gone gives way to one that is there."""
    keep = [t for t in c['titles'] if not missing([t], titles)]
    for t in titles:
        if len(keep) >= min(3, len(titles)): break
        if t not in keep and '\u2014' not in t: keep.append(t)
    return {**c, 'jobs': len(titles), 'seen': today.isoformat(), 'titles': keep[:3], 'work': kinds(titles) or c['work']}

class Web:
    def __init__(self, wait=1.0): self.wait, self.rules = wait, {}
    def get(self, url):
        time.sleep(self.wait)
        ask = urllib.request.Request(url, headers={'User-Agent': AGENT})
        with urllib.request.urlopen(ask, timeout=30) as r: return r.read(6_000_000).decode('utf-8', 'replace')
    def allowed(self, url):
        base = '{0.scheme}://{0.netloc}'.format(urllib.parse.urlsplit(url))
        if base not in self.rules:
            rules = urllib.robotparser.RobotFileParser()
            try: rules.parse(self.get(base + '/robots.txt').splitlines())
            except urllib.error.HTTPError as e: rules.disallow_all = e.code in (401, 403, 429) or e.code >= 500; rules.allow_all = not rules.disallow_all
            except Exception: rules.disallow_all = True
            self.rules[base] = rules
        return self.rules[base].can_fetch(AGENT, url)
    def page(self, url):
        """(words, trouble). One of them is empty."""
        if not self.allowed(url): return '', 'the site does not let programs read it'
        try: return self.get(url), ''
        except urllib.error.HTTPError as e: return '', 'the page is gone' if e.code in (404, 410) else f'the site answered {e.code}'
        except Exception as e: return '', f'no answer ({type(e).__name__})'
    def board(self, board):
        kind, slug = board['type'], board['slug']
        if kind == 'keka':
            home = f'https://{slug}.keka.com/careers/'
            words, trouble = self.page(home)
            if trouble: raise OSError(trouble)
            for key in dict.fromkeys(GUID.findall(words)):
                try: return json.loads(self.get(f'{home}api/embedjobs/default/active/{key}'))
                except (urllib.error.HTTPError, ValueError): continue
            raise OSError('no list of jobs on its Keka page')
        where = {'greenhouse': f'https://boards-api.greenhouse.io/v1/boards/{slug}/jobs', 'lever': f'https://api.lever.co/v0/postings/{slug}?mode=json',
                 'ashby': f'https://api.ashbyhq.com/posting-api/job-board/{slug}'}[kind]
        words, trouble = self.page(where)
        if trouble: raise OSError(trouble)
        return json.loads(words)

def check(c, web, today):
    """(the company as it is now, what a person has to look at)"""
    todo, now = [], c
    age = (today - datetime.date.fromisoformat(c['date'])).days
    if age > marks.OLD_AFTER: todo.append(f'raised {age} days ago: take it off the list')
    kind = c['board']['type']
    if kind in marks.BOARDS[:4]:
        try: titles = read_board(kind, web.board(c['board']))
        except Exception as e: todo.append(f'could not read its job board ({e}): open {c["careers"]}')
        else:
            if not titles: todo.append(f'no open job in India on its board: open {c["careers"]}, and take it off if that is so')
            else:
                gone = missing(c['titles'], titles); now = renew(c, titles, today)
                if gone: todo.append(f'not on its board for India any more: {"; ".join(gone)}. Now shown: {"; ".join(now["titles"])}')
                if abs(len(titles) - c['jobs']) > max(5, c['jobs'] // 2): todo.append(f'a big change: {c["jobs"]} jobs before, {len(titles)} now')
    else:
        words, trouble = web.page(c['careers'])
        gone = [] if trouble or kind == 'hand' else missing(c['titles'], plain(words))
        if trouble: todo.append(f'{trouble}: open {c["careers"]}')
        if gone: todo.append('not found on its page any more: ' + '; '.join(gone))
        todo.append(f'count its open jobs in India by hand (was {c["jobs"]}): {c["careers"]}\n      then: python3 site/check_raised.py --seen "{c["name"]}" NUMBER')
    news = []
    for n in c['news']:
        _, trouble = web.page(n['url'])
        if trouble: todo.append(f'news link, {n["name"]}: {trouble}: open {n["url"]}')
        news.append(n if trouble else {**n, 'checked': today.isoformat()})
    return {**now, 'news': news}, todo

def save(companies):
    for c in companies:
        if marks.raised_faults(c): sys.exit(f'Nothing was saved. {c["name"]}: ' + '; '.join(marks.raised_faults(c)))
    with open(FILE, 'w', encoding='utf-8') as f: json.dump(companies, f, ensure_ascii=False, indent=1); f.write('\n')

def main(words):
    today = datetime.date.today()
    with open(FILE, encoding='utf-8') as f: companies = json.load(f)
    at = {c['name'].lower(): i for i, c in enumerate(companies)}
    if words[:1] == ['--seen']:
        if len(words) != 3 or words[1].lower() not in at or not words[2].isdigit(): sys.exit('Write it like this: python3 site/check_raised.py --seen "Zouk" 4   (the name as in site/logic/raised.json)')
        c = companies[at[words[1].lower()]]
        if words[2] == '0': sys.exit(f'{c["name"]} has no open job, so take it out of site/logic/raised.json.')
        c.update(jobs=int(words[2]), seen=today.isoformat()); save(companies)
        print(f'{c["name"]}: {c["jobs"]} open jobs, seen {c["seen"]}. Its titles are still: {"; ".join(c["titles"])}'); return 0
    write, names = '--write' in words, [w.lower() for w in words if not w.startswith('--')]
    if [w for w in words if w.startswith('--') and w != '--write'] or [n for n in names if n not in at]: sys.exit(__doc__)
    web, some = Web(), 0
    for i, c in enumerate(companies):
        if names and c['name'].lower() not in names: continue
        now, todo = check(c, web, today)
        change = '' if now['jobs'] == c['jobs'] else f' (was {c["jobs"]})'
        print(f'{"LOOK" if todo else "ok  "}  {c["name"]}: {now["jobs"]} open in India{change}, seen {now["seen"]}', flush=True)
        for t in todo: print('    - ' + t, flush=True)
        some += bool(todo)
        if write: companies[i] = now
    if write: save(companies)
    oldest = min(c['seen'] for c in companies)
    print(f'\n{some} to look at. The page will say it was last checked on {marks.day(oldest)}.'
          + (' Saved in site/logic/raised.json: read the change with git diff before you commit it.' if write else ' Nothing was changed.'))
    return 1 if some else 0

if __name__ == '__main__': sys.exit(main(sys.argv[1:]))
