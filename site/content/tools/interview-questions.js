import { GENERAL, isPost, kindOf, rank } from '../../logic/questions.mjs';
import { copyWords, el } from '../../logic/dom.mjs';
import { byId } from '../../logic/form.mjs';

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
