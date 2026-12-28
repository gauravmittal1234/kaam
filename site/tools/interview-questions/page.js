(() => {
// "The question they are likely to ask you": picks from a written bank by the words of a job post. The bank is
// questions.json. It stands on the page itself, so it can be read without scripts, and the page reads it from there.
const escape = (word) => word.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
/** "retention" finds that word alone; "forecast*" finds every word that begins with it. */
const seek = (word) => new RegExp(`(^|[^a-z0-9])(${escape(word).replace(/\*$/, '[a-z]*')})(?![a-z0-9])`, 'i');
const flat = (text) => text.replace(/\s+/g, ' ').trim();

/** The few words around a match, so the reader sees where in the post it came from. */
function around(post, word, side = 28) {
  for (const raw of post.replace(/([a-z)][.;])\s/g, '$1\n').split('\n')) {
    const line = flat(raw).replace(/^[^\p{L}\d]+/u, ''), m = seek(word).exec(line);
    if (!m) continue;
    const at = m.index + m[1].length, end = at + m[2].length;
    let from = Math.max(0, at - side), to = Math.min(line.length, end + side);
    if (from > 0) from = line.indexOf(' ', from) + 1 || from;
    if (from > at) from = at;
    if (to < line.length) to = Math.max(end, line.lastIndexOf(' ', to));
    return { before: (from > 0 ? '…' : '') + line.slice(from, at), word: line.slice(at, end), after: line.slice(end, to).replace(/[\s,;:.]+$/, '') + (to < line.length ? '…' : '') };
  }
  return null;
}

/** Questions that suit any work. They are shown when the kind is not known, and say that they are general. */
const GENERAL = 'general';
/** Work we have no questions for. A post with one of these for a title is not read as something near it. */
const OTHERS = ['driver', 'chef', 'cook', 'lawyer', 'advocate', 'legal', 'electrician', 'plumber', 'security guard', 'pilot', 'cabin crew', 'civil engineer', 'mechanical engineer', 'electrical engineer', 'site engineer', 'interior designer', 'fashion designer', 'journalist', 'receptionist', 'housekeeping', 'trainer', 'translator', 'architect'];

const says = (title, name) => seek(name).test(title) || seek(`${name}s`).test(title);

/** The kind of work a post is about, or null when we cannot tell. The title, in the first two lines, counts for most. */
function kindOf(post, bank) {
  const kinds = bank.filter((k) => k.kind !== GENERAL), text = flat(post);
  // A title is short: up to the first full stop, and the second line only when it is a short one.
  const [first = '', second = ''] = post.split('\n').map(flat).filter(Boolean).map((l) => l.split(/(?<=\w{4})[.;|] /)[0].slice(0, 90));
  for (const title of [first, second.length <= 60 ? second : '']) {
    const named = kinds.map((k) => ({ kind: k.kind, size: Math.max(0, ...k.titles.filter((name) => says(title, name)).map((name) => name.length)) })).sort((a, b) => b.size - a.size);
    if (named[0].size) return named[0].size > named[1].size || points(named[0].kind) >= points(named[1].kind) ? named[0].kind : named[1].kind;
    if (OTHERS.some((name) => says(title, name))) return null;
  }
  // No title we know: only many words of one kind, and clearly more than of the next, are enough.
  const [best, next] = kinds.map((k) => ({ kind: k.kind, has: points(k.kind) })).sort((a, b) => b.has - a.has);
  return best.has >= 8 && best.has - next.has >= 3 ? best.kind : null;
  function points(kind) {
    const k = kinds.find((one) => one.kind === kind);
    return [...new Set([...k.titles, ...k.questions.flatMap((q) => q.words)])].filter((word) => seek(word).test(text)).length;
  }
}

/** Whether something reads like a job post: a few different words, and some that every English post has. */
function isPost(text) {
  const words = new Set(text.toLowerCase().match(/[a-z]{2,}/g) ?? []);
  return words.size >= 6 && ['the', 'and', 'to', 'of', 'for', 'in', 'with', 'you', 'we', 'our', 'will', 'or', 'at'].some((w) => words.has(w));
}

/**
 * Every question for a kind of work, the likeliest first. A question whose words are in the post comes before
 * one that is asked in most interviews of that kind, and says which words chose it.
 */
function rank(post, kind, bank) {
  const { questions } = bank.find((k) => k.kind === kind), text = flat(post ?? '');
  return questions.map((item, at) => {
    const found = text ? item.words.filter((word) => seek(word).test(text)) : [];
    // A long, particular word says more than a short, common one.
    return { ...item, at, found, points: found.reduce((sum, word) => sum + 1 + Math.min(word.length, 14) / 14, 0) };
  }).sort((a, b) => b.points - a.points || a.at - b.at)
    .map((item) => ({ ...item, because: item.found.length ? around(post, [...item.found].sort((a, b) => b.length - a.length)[0]) : null }));
}
// A small way to build a piece of a page from a script. Words always go in as text, never as HTML.
function el(tag, more = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(more)) {
    if (value === undefined || value === false) continue;
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}
/** Copies words and says so on the button for a moment. */
const copyWords = async (button, words) => {
  const label = button.dataset.label ??= button.textContent;
  try { await navigator.clipboard.writeText(words); button.textContent = 'Copied'; } catch { button.textContent = 'Could not copy'; }
  setTimeout(() => { button.textContent = label; }, 2500);
};
/** On a phone the answer is under the form. Brings it into view when it is out of sight. */
function reveal(box) {
  const { top } = box.getBoundingClientRect();
  if (top > innerHeight * 0.55 || top < 0) box.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}
// Small helpers for the forms of the tools. Nothing here is sent or saved.
const byId = (id) => document.getElementById(id);
function complain(input, words) {
  const field = input.closest('.field'), box = byId(`${input.id}E`);
  field.classList.toggle('bad', Boolean(words));
  if (words) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
  if (box) box.textContent = words || '';
  return !words;
}
/** Reads the result out once typing has stopped, not at every key. */
function announcer(box, wait = 900) {
  let timer, last = '';
  return (words) => { clearTimeout(timer); timer = setTimeout(() => { if (words !== last) box.textContent = last = words; }, wait); };
}
/** Puts words into a box; [words in brackets] are marked as the parts to change. */
function putWords(box, text) {
  const parts = (line) => line.split(/(\[[^\]]+\])/).filter(Boolean).map((part) => {
    if (!/^\[.+\]$/.test(part)) return document.createTextNode(part);
    const mark = document.createElement('mark'); mark.textContent = part; return mark;
  });
  if (box.classList.contains('letter-b')) {
    box.replaceChildren(...text.split('\n\n').map((para) => {
      const p = document.createElement('p');
      para.split('\n').forEach((line, i) => { if (i) p.append(document.createElement('br')); p.append(...parts(line)); });
      return p;
    }));
  } else box.replaceChildren(...parts(text));
}
function printTool() {
  const root = document.documentElement;
  root.classList.add('print-tool');
  addEventListener('afterprint', () => root.classList.remove('print-tool'), { once: true });
  print();
}
function todayHere() {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

// The bank stands on the page, for people without scripts. It is read from there and not sent twice.
const bank = [...document.querySelectorAll('.bank')].map((d) => ({
  kind: d.dataset.kind, titles: d.dataset.titles.split('|'), name: d.querySelector('summary').firstChild.textContent.trim(),
  questions: [...d.querySelectorAll('.bank-q')].map((q) => ({ q: q.querySelector('h3').textContent, why: q.querySelector('p').textContent, needs: [...q.querySelectorAll('li')].map((l) => l.textContent), words: q.dataset.words.split('|').filter(Boolean) })),
}));
const post = byId('post'), select = byId('kind'), said = byId('said');
let list = [], at = 0, isChosen = false;
const nameOf = (kind) => bank.find((k) => k.kind === kind).name;
const inLine = (name) => name === 'HR' ? name : name[0].toLowerCase() + name.slice(1);

function paint() {
  const item = list[at];
  const isGeneral = select.value === GENERAL;
  byId('help').hidden = false;
  byId('nth').textContent = `${isGeneral ? 'A general question, for any work' : `A likely question for ${inLine(nameOf(select.value))}`}, ${at + 1} of ${list.length}`;
  byId('q').textContent = item.q;
  byId('why').textContent = item.why;
  byId('needs').replaceChildren(...item.needs.map((n) => el('li', {}, n)));
  const because = byId('because');
  because.hidden = isGeneral || !post.value.trim();
  if (item.because) because.replaceChildren('Your post says “', item.because.before, el('mark', {}, item.because.word), item.because.after, '”');
  else because.textContent = 'Not from a word in your post. It suits most interviews for this work.';
  byId('another').textContent = at + 1 < list.length ? 'Another question' : 'Back to the first';
}
/** What was pasted is no job post, and no kind of work was chosen: ask for one, and show no question. */
function ask() {
  list = [];
  byId('nth').textContent = 'No question yet';
  byId('q').textContent = 'Paste a job post, or choose a kind of work.';
  byId('help').hidden = true;
}
function choose() {
  const text = post.value.trim(), read = text ? kindOf(text, bank) : null, hint = byId('kindH');
  if (!text) isChosen = false;
  if (!isChosen) select.value = read ?? GENERAL;
  hint.textContent = !text || isChosen ? '' : read ? `We read this post as ${inLine(nameOf(read))}. Change it if that is wrong.` : isPost(text) ? 'We could not tell the kind of work, so these are general questions. Choose yours here if you see it.' : 'This does not read like a job post. Paste the whole post, in English, or choose here.';
  if (text && !read && !isChosen && !isPost(text)) return ask();
  const before = list[0]?.q, was = select.dataset.now;
  list = rank(text, select.value, bank);
  if (list[0].q !== before || was !== select.value) at = 0;
  select.dataset.now = select.value;
  paint();
}
let timer;
post.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(choose, 250); });
select.addEventListener('change', () => { isChosen = true; choose(); });
document.querySelector('#likely form').addEventListener('submit', (e) => e.preventDefault());
byId('another').addEventListener('click', () => { at = (at + 1) % list.length; paint(); said.textContent = list[at].q; if (byId('nth').getBoundingClientRect().top < 70) byId('card').scrollIntoView({ block: 'start' }); });
byId('copy').addEventListener('click', (e) => copyWords(e.currentTarget, list[at].q));
addEventListener('pageshow', (e) => { if (e.persisted) choose(); });
choose();
})();
