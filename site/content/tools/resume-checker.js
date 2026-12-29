import { blankProblem, isBlank, lineOf, MOST_LETTERS, putLine, readResume } from '../../logic/missing.mjs';
import { resumeRules } from '../../logic/resumerules.mjs';
import { copyWords, el, reveal } from '../../logic/dom.mjs';
import { byId, complain } from '../../logic/form.mjs';

const SAMPLE = `Priya Sharma
Pune

WORK EXPERIENCE
Customer Support Lead, Sample Retail, 2021 to Present
• Responsible for managing the support team for the Pune centre
• Handled customer queries on call and chat
• Reduced reply time by writing saved answers
• Trained new joiners on the ticket tool

Support Associate, Example Foods, 2018 to 2021
• Answered customer calls in Hindi and Marathi
• Wrote the return steps that all shifts still use

EDUCATION
B.Com, a college in Pune`;

const box = byId('resume'), out = byId('ask'), example = [...out.childNodes], said = byId('said');
const tell = (words) => { said.textContent = ''; setTimeout(() => { said.textContent = words; }, 60); };
let found = null, at = 0, done = [];

const secrets = () => found.secrets.length > 0 && el('p', { class: 'note' }, el('b', {}, 'Take this out: '), `${found.secrets.map((w) => w.replace(/^Your/, 'your').replace(/^A /, 'a ')).join(', ')}. It plays no part in hiring, and a resume travels far.`);
const show = (...parts) => { out.replaceChildren(...parts.flat().filter(Boolean)); };
const next = () => { at += 1; paint(true); };

function ending() {
  const n = found.questions.length;
  if (!found.lines) return show(
    el('p', { class: 'out', tabindex: '-1' }, 'No lines about work found'),
    el('p', { class: 'out-n' }, 'Paste the part with your jobs or projects, and what you did in each. Lines that begin with what you did work best, such as “Managed the store in Pune”.'), secrets());
  const have = `${found.withNumber} of the ${found.lines} ${found.lines === 1 ? 'line' : 'lines'} we read ${found.withNumber === 1 ? 'has' : 'have'} a number.`;
  if (!n) return show(
    el('p', { class: 'out', tabindex: '-1' }, 'Nothing to ask'),
    el('p', { class: 'out-n' }, `${have} We found no line where a missing fact stands out. That is not a promise that the resume is ready: ask a person to read it too.`), secrets());
  const copy = el('button', { class: 'btn', type: 'button', onclick: () => copyWords(copy, box.value) }, 'Copy my whole text');
  return show(
    el('p', { class: 'out', tabindex: '-1' }, done.length ? `${done.length} ${done.length === 1 ? 'line' : 'lines'} finished` : 'That was the last question'),
    done.length > 0 && el('ul', { class: 'finished' }, done.map((line) => el('li', {}, line))),
    el('p', { class: 'out-n' }, done.length ? 'They are in your text. Copy it back into your resume, and be ready to talk about each number.' : 'Nothing was changed. Come back when you have found a number.'),
    secrets(),
    el('div', { class: 'acts' }, done.length > 0 && copy, el('button', { class: 'btn line', type: 'button', onclick: () => read(true) }, 'Read my text again')));
}

function paint(moved) {
  const q = found.questions[at];
  if (!q) { ending(); }
  else {
    let options = q.options, chosen = 0, values = {}, wordless = false;
    const line = el('p', { class: 'new-line' }), wrong = el('p', { class: 'err-l', id: 'gapE' }), choice = el('div', { class: 'choice', role: 'group', 'aria-label': 'Ways to say it' });
    const parts = () => options[chosen].parts;
    // Only a gap that was filled wrongly is spoken of while typing. An empty one is left in peace.
    const check = (isFinal) => {
      const bad = blankProblem(parts(), values), speak = bad && (isFinal || !bad.isEmpty);
      wrong.textContent = speak ? bad.text : '';
      line.querySelectorAll('input').forEach((i) => { const on = Boolean(speak && i.dataset.id === bad.id); i.classList.toggle('bad', on); if (on) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid'); });
      if (isFinal && bad) line.querySelector(`[data-id="${bad.id}"]`)?.focus();
      return !bad;
    };
    const units = () => line.querySelectorAll('[data-of]').forEach((s) => { const u = parts()[+s.dataset.at]; s.textContent = values[u.of]?.trim() === '1' ? u.one : u.many; });
    const paintLine = () => {
      line.replaceChildren(...parts().map((p, i) => typeof p === 'string' ? p : isBlank(p)
        ? el('input', { class: p.kind === 'number' ? 'gap' : 'gap words', 'data-id': p.id, 'aria-label': p.label, 'aria-describedby': 'gapE', autocomplete: 'off', inputmode: p.kind === 'number' ? 'decimal' : 'text', maxlength: p.kind === 'number' ? '12' : '60', placeholder: p.kind === 'number' ? '' : p.label,
          oninput: (e) => { values[p.id] = e.target.value; units(); check(false); }, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); put(); } } })
        : el('span', { 'data-of': p.of, 'data-at': i }, p.many)));
      wrong.textContent = options[chosen].note ?? '';
      wrong.classList.toggle('is-note', Boolean(options[chosen].note));
    };
    const paintChoice = () => choice.replaceChildren(...options.map((o, i) => el('button', { type: 'button', 'aria-pressed': String(i === chosen), onclick: () => { chosen = i; values = {}; [...choice.children].forEach((b, k) => b.setAttribute('aria-pressed', String(k === i))); paintLine(); } }, o.label)));
    const finished = () => { wrong.classList.remove('is-note'); return check(true) ? lineOf(parts(), values) : null; };
    const put = () => {
      const words = finished();
      if (!words) return;
      const text = putLine(box.value, q.raw, words, q.start);
      if (text === null) { wrong.textContent = 'This line has changed in your text. Copy the new line, or read your text again.'; return; }
      box.value = text; done.push(words); next();
    };
    const copy = el('button', { class: 'btn line', type: 'button', onclick: () => { const words = finished(); if (words) copyWords(copy, words); } }, 'Copy line');
    const without = q.without?.length > 0 && el('button', { class: 'plain-b', type: 'button', onclick: () => { wordless = !wordless; options = wordless ? q.without : q.options; chosen = 0; values = {}; title.textContent = wordless ? 'Then say it with words' : q.title; why.textContent = wordless ? 'Pick one. It should be true and short.' : q.why; without.textContent = wordless ? 'I do have a number' : 'I have no number'; paintChoice(); paintLine(); } }, 'I have no number');
    const quote = q.mark ? [el('mark', {}, q.quote.slice(0, q.mark[1])), q.quote.slice(q.mark[1])] : [q.quote];
    const title = el('p', { class: 'out', tabindex: '-1' }, q.title), why = el('p', { class: 'out-n' }, q.why);
    const count = found.questions.length;
    show(el('p', { class: 'out-l' }, count === 1 ? 'One question' : `Question ${at + 1} of ${count}`),
      el('p', { class: 'your' }, el('span', {}, 'Your line says'), quote), title, why, options.length > 1 && choice, line, wrong,
      el('div', { class: 'acts' }, el('button', { class: 'btn', type: 'button', onclick: put }, 'Put it in my text'), copy),
      el('p', { class: 'more-b' }, without, el('button', { class: 'plain-b', type: 'button', onclick: next }, at + 1 < count ? 'Skip to the next' : 'Skip')), secrets());
    paintChoice(); paintLine();
  }
  const head = out.querySelector('.out');
  if (moved) { reveal(out); head.focus({ preventScroll: true }); }
}

function read(isAsked) {
  const text = box.value;
  const problem = !text.trim() ? 'Paste your resume, or one line of it.' : text.length > MOST_LETTERS ? 'This is far longer than a resume. Paste only the part about your work.' : '';
  if (problem) { if (isAsked) { complain(box, problem); box.focus(); } found = null; out.replaceChildren(...example); return; }
  complain(box, '');
  found = readResume(text); at = 0; done = [];
  found.questions.forEach((q) => { q.raw = text.slice(q.start, q.end); });
  paint(true);
  tell(found.questions.length ? `${found.questions.length} ${found.questions.length === 1 ? 'question' : 'questions'} about your lines.` : 'No questions.');
}

if (!resumeRules) {
  complain(box, 'This tool needs a newer browser. The table further down has the same questions, to use by hand.');
  byId('read').disabled = byId('try-sample').disabled = true;
} else {
  document.querySelector('#missing form').addEventListener('submit', (e) => { e.preventDefault(); read(true); });
  box.addEventListener('paste', () => { if (!box.value.trim()) setTimeout(() => read(true)); });
  box.addEventListener('input', () => { complain(box, ''); if (!box.value.trim()) { found = null; out.replaceChildren(...example); } });
  byId('try-sample').addEventListener('click', () => { box.value = SAMPLE; read(true); });
}
