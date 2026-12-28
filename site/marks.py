"""Extra marks for the .md files in site/content, used by build.py.

  ```mail name                    a mail to copy: its subject, its words, a copy button for each.
  Subject: words                  [Words in brackets] are shown as the parts to change.

  Hi [name],
  ```
  @src(key)                       the source of the sentence before it, with the day it was checked
  @sources                        every source the page used, as a list; put it last
  @resume(key)                    a full sample resume from logic/resumes.json, with its files
  @filled(key)                    a table or a mail made by the tools themselves: see logic/filled.mjs
  @pay(12)                        monthly in-hand pay for a CTC of 12 lakh, from the same file
"""
import datetime, html, json, os, re
HERE = os.path.dirname(os.path.abspath(__file__))
esc = lambda words: html.escape(words, quote=False)
def load(*path):
    with open(os.path.join(HERE, *path), encoding='utf-8') as f: return json.load(f)
SOURCES = load('logic', 'sources.json')
RESUMES = load('logic', 'resumes.json')
FILLED = load('logic', 'filled.json')
def day(iso, short=False):
    d = datetime.date.fromisoformat(iso)
    return f'{d.day} {d:%b %Y}' if short else f'{d.day} {d:%B %Y}'

def gaps(words): return re.sub(r'\[([^\]]+)\]', r'<mark>[\1]</mark>', esc(words))
def paragraphs(words): return ''.join('<p>' + gaps(p).replace('\n', '<br>') + '</p>' for p in re.split(r'\n\s*\n', words.strip()))
def copy(to, label): return f'<button class="btn line js-only" type="button" data-copy="#{to}">{label}</button>'
def mail(name, subject, body):
    top = f'<div class="mail-s"><p><span>Subject</span> <b id="{name}-s">{gaps(subject)}</b></p>{copy(name + "-s", "Copy subject")}</div>' if subject else ''
    return f'<div class="mail">{top}<div class="mail-b" id="{name}-b">{paragraphs(body)}</div>{copy(name + "-b", "Copy mail" if subject else "Copy")}</div>'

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
    files = f'<p class="files"><a class="btn line" href="/files/{key}.docx" download>Word file</a><a class="btn line" href="/files/{key}.pdf" download>PDF</a><span>A sample of an invented person. Replace every line with your own.</span></p>'
    return f'<div class="cv" role="group" aria-label="Sample resume: {esc(r["label"])}"><p class="cv-n">{esc(r["name"])}</p><p class="cv-c">{esc(r["contact"])}</p>{"".join(section(s) for s in r["sections"])}</div>{files}'

class Marks:
    def __init__(self): self.kept, self.used = [], []
    def keep(self, words, block=True):
        self.kept.append(words)
        return f'<!--m{len(self.kept) - 1}-->' if block else f'@@m{len(self.kept) - 1}@@'
    def source(self, key):
        if key not in SOURCES: raise SystemExit(f'The site was not built. No source is called "{key}" in site/logic/sources.json.')
        if key not in self.used: self.used.append(key)
        s = SOURCES[key]
        return self.keep(f'<small class="src">(<a href="{html.escape(s["url"])}">{esc(s["short"])}</a>, checked {day(s["checked"], True)})</small>', False)
    def start(self, words):
        def written(m):
            subject, _, body = m[2].partition('\n') if m[2].startswith('Subject:') else ('', '', m[2])
            return self.keep(mail(m[1], subject.removeprefix('Subject:').strip(), body))
        words = re.sub(r'^```mail (\S+)\n(.*?)\n```$', written, words, flags=re.S | re.M)
        words = re.sub(r'@src\(([\w-]+)\)', lambda m: self.source(m[1]), words)
        words = re.sub(r'^@resume\(([\w-]+)\)$', lambda m: self.keep(resume(m[1])), words, flags=re.M)
        words = re.sub(r'^@filled\(([\w-]+)\)$', lambda m: self.keep(filled(m[1])), words, flags=re.M)
        words = re.sub(r'@pay\((\d+)\)', lambda m: FILLED['inHand'][m[1]], words)
        return re.sub(r'^@sources$', lambda m: self.keep('<ul class="sources">' + ''.join(
            f'<li><a href="{html.escape(SOURCES[k]["url"])}">{esc(SOURCES[k]["name"])}</a><span>Checked {day(SOURCES[k]["checked"])}</span></li>' for k in self.used) + '</ul>'), words, flags=re.M)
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
