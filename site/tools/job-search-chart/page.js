(() => {
// "Your search in one picture": four counts to a flow chart. No average is used anywhere: we have none for India.
const STEPS = ['applied', 'replied', 'interviews', 'offers'];
const MOST = 9999;
const count = (n, one, many) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;

/**
 * Reads the four boxes. `faults` has a kind word for each box that cannot be right, and `fix` the number that
 * would make it possible: one offer needs one interview, and one interview needs one reply.
 */
function readCounts(typed) {
  const n = {}, faults = {};
  for (const step of STEPS) {
    const text = String(typed[step] ?? '').trim().replaceAll(',', '');
    if (text === '') { n[step] = step === 'applied' ? null : 0; if (step === 'applied') faults[step] = { say: 'Type how many jobs you applied to.' }; }
    else if (!/^\d+$/.test(text)) { n[step] = null; faults[step] = { say: 'Type a whole number, like 12.' }; }
    else if (+text > MOST) { n[step] = null; faults[step] = { say: 'The picture has room for up to 9,999.' }; }
    else n[step] = +text;
  }
  if (Object.keys(faults).length) return { faults };
  if (n.applied === 0) return { faults: { applied: { say: 'Start with one application, then come back.' } } };
  const need = (step, least, words) => { if (!faults[step] && n[step] < least) faults[step] = { say: words, fix: least }; };
  if (n.offers > n.interviews) need('interviews', n.offers, `Each offer comes after an interview, so this is at least ${n.offers}. Count companies, not rounds.`);
  if (n.interviews > n.replied) need('replied', n.interviews, `Each interview begins with a reply, so this is at least ${n.interviews}. Count companies, not mails.`);
  if (n.replied > n.applied) need('applied', n.replied, `You cannot hear from more companies than you wrote to. Count those who found you too, so this is at least ${n.replied}.`);
  return Object.keys(faults).length ? { faults } : { counts: n, faults };
}

/** Where people fell out: nobody replied, a reply but no interview, an interview but no offer. */
const lost = (c) => ({ reply: c.applied - c.replied, interview: c.replied - c.interviews, offer: c.interviews - c.offers });

/** One honest line about the weak step, from these numbers alone, and where to go next. */
function weakStep(c) {
  const l = lost(c), won = c.offers > 0 ? (c.offers === 1 ? 'You have an offer, and one is enough. ' : `You have ${count(c.offers, 'offer', 'offers')}. `) : '';
  if (c.applied < 10 && !c.offers) return { step: null, say: `${count(c.applied, 'application is', 'applications are')} too few to name a weak step. Come back at ten.` };
  if (c.replied === 0) return { step: 'reply', say: `No replies from ${count(c.applied, 'application', 'applications')}. Change what you send before you send more.` };
  // With an offer in hand the interviews did their work, unless there were a great many of them.
  const tries = [['reply', c.applied, l.reply, 10], ['interview', c.replied, l.interview, 4], ['offer', c.interviews, l.offer, c.offers ? 10 : 4]]
    .filter(([, of, gone, least]) => of >= least && gone > 0)
    .map(([step, of, gone]) => ({ step, of, gone, share: gone / of }));
  const worst = tries.sort((a, b) => b.share - a.share)[0];
  if (!worst) return { step: null, say: won ? `${won}No step stands out as the weak one.` : 'No step stands out as the weak one yet.' };
  const { step, of, gone } = worst, all = gone === of ? 'none' : gone.toLocaleString('en-IN');
  const fact = {
    reply: `${gone.toLocaleString('en-IN')} of ${count(of, 'application', 'applications')} got no reply.`,
    interview: `${all} of the ${count(of, 'reply', 'replies')} ${gone === of ? 'led' : 'did not lead'} to an interview.`,
    offer: `${all} of the ${count(of, 'interview', 'interviews')} ${gone === of ? 'led' : 'did not lead'} to an offer.`,
  }[step];
  if (won) return { step, say: `${won}If you search again, look at ${{ reply: 'the first step', interview: 'what comes after the reply', offer: 'the interview' }[step]}: ${fact}` };
  return { step, say: {
    reply: `The weak step is the first one: ${fact} Send fewer, and make each one about that job.`,
    interview: `The weak step comes after the reply: ${fact} Look at what you write back, and how soon.`,
    offer: `The weak step is the interview: ${fact} Practise the questions you found hardest.`,
  }[step] };
}

/** The words under the picture's title, and for people who cannot see it. */
const inShort = (c, time = '') => `${c.offers ? `${count(c.offers, 'offer', 'offers')} from ${count(c.applied, 'application', 'applications')}` : `${count(c.applied, 'application', 'applications')} so far`}${time ? `, ${time}` : ''}`;
const inWordsOf = (c) => { const l = lost(c); return `Flow chart. ${count(c.applied, 'application', 'applications')}: ${count(c.replied, 'reply', 'replies')}, ${l.reply.toLocaleString('en-IN')} with no reply. ${count(c.interviews, 'interview', 'interviews')}, ${l.interview.toLocaleString('en-IN')} with a reply and no interview. ${count(c.offers, 'offer', 'offers')}, ${l.offer.toLocaleString('en-IN')} interviewed with no offer.`; };

/**
 * Where everything stands in a picture `size` wide and high. Widths are true to the counts; only a
 * count too thin to be seen is drawn at `thin`. Plain numbers, so the drawing can be tested without a screen.
 */
const PICTURE = { size: 1080, top: 372, tall: 470, bar: 22, gap: 40, thin: 5, columns: [64, 330, 596, 846] };
function layOut(c, p = PICTURE) {
  const l = lost(c), unit = p.tall / c.applied, tallOf = (n) => n === 0 ? 0 : Math.max(p.thin, n * unit);
  const kept = [c.applied, c.replied, c.interviews, c.offers], gone = [l.reply, l.interview, l.offer], bars = [], flows = [];
  const names = [['Applied', 'Applied'], ['Reply', 'Replies'], ['Interview', 'Interviews'], ['Offer', 'Offers']], out = ['No reply', 'No interview', 'No offer'];
  kept.forEach((n, i) => bars.push({ kind: i === 3 ? 'offer' : 'kept', n, name: names[i][n === 1 ? 0 : 1], x: p.columns[i], y: p.top, h: tallOf(n) }));
  gone.forEach((n, i) => {
    const from = bars[i], next = kept[i + 1], x = p.columns[i + 1], thick = tallOf(n), start = from.x + p.bar;
    if (next > 0) flows.push({ kind: i === 2 ? 'offer' : 'kept', x1: start, y1: p.top, h1: Math.min(from.h, next * unit), x2: x, y2: p.top, h2: tallOf(next) });
    if (n === 0) return;
    const y = p.top + tallOf(next) + (next ? p.gap : p.gap / 2);
    bars.push({ kind: 'lost', n, name: out[i], x, y, h: thick });
    flows.push({ kind: 'lost', x1: start, y1: p.top + (from.h * next) / kept[i], h1: (from.h * n) / kept[i], x2: x, y2: y, h2: thick });
  });
  return { bars, flows };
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

const tell = announcer(byId('said')), canvas = byId('picture'), pen = canvas.getContext('2d');
const INK = '#12142B', MUTE = '#5B5F74';
const BAR = { kept: '#3B3FD8', lost: '#8A8EA3', offer: '#FFB020' };
const FLOW = { kept: '#C9CBF5', lost: '#E3E5ED', offer: '#FFE3AE' };
const font = (size, weight = 400) => `${weight} ${size}px Inter, system-ui, sans-serif`;
let counts = null, isTouched = false;

function words(text, x, y, size, { weight = 400, colour = INK, most = 940, align = 'left' } = {}) {
  pen.textAlign = align; pen.fillStyle = colour; pen.font = font(size, weight);
  // Long words are set smaller, never cut.
  while (pen.measureText(text).width > most && size > 20) { size -= 2; pen.font = font(size, weight); }
  pen.fillText(text, x, y);
}
function draw() {
  const { size, bar } = PICTURE, { bars, flows } = layOut(counts);
  pen.fillStyle = '#FFFFFF'; pen.fillRect(0, 0, size, size);
  pen.letterSpacing = '-1.4px';
  words('My job search', 64, 132, 68, { weight: 600 });
  pen.letterSpacing = '0px';
  words(inShort(counts, byId('time').value.trim()), 64, 192, 40, { colour: MUTE });
  for (const f of flows) {
    const mid = (f.x1 + f.x2) / 2;
    pen.fillStyle = FLOW[f.kind];
    pen.beginPath(); pen.moveTo(f.x1, f.y1);
    pen.bezierCurveTo(mid, f.y1, mid, f.y2, f.x2, f.y2); pen.lineTo(f.x2, f.y2 + f.h2);
    pen.bezierCurveTo(mid, f.y2 + f.h2, mid, f.y1 + f.h1, f.x1, f.y1 + f.h1);
    pen.closePath(); pen.fill();
  }
  for (const b of bars) {
    pen.fillStyle = BAR[b.kind];
    pen.fillRect(b.x, b.y, bar, b.h || 3);
    const n = b.n.toLocaleString('en-IN');
    if (b.kind === 'lost') { words(n, b.x + bar + 14, b.y + 36, 46, { weight: 600, colour: MUTE, most: 190 }); words(b.name, b.x + bar + 14, b.y + 80, 36, { colour: MUTE, most: 210 }); }
    else { words(n, b.x, PICTURE.top - 74, 64, { weight: 600, most: 170 }); words(b.name, b.x, PICTURE.top - 24, 38, { most: 210 }); }
  }
  pen.fillStyle = '#E3E5ED'; pen.fillRect(64, 990, size - 128, 2);
  words('rolish.in/tools', size - 64, 1042, 32, { colour: MUTE, align: 'right' });
  words('Count of companies', 64, 1042, 32, { colour: MUTE });
}

const NEXT = { reply: ['/guides/email-hiring-manager/', 'How to email a hiring manager'], interview: ['/guides/current-and-expected-ctc/', 'What to say about pay and notice'], offer: ['/tools/interview-questions/', 'Practise one likely question'] };
function work() {
  const { counts: read, faults } = readCounts(Object.fromEntries(STEPS.map((s) => [s, byId(s).value])));
  for (const step of STEPS) {
    const fault = faults[step], input = byId(step);
    complain(input, fault?.say ?? '');
    if (fault?.fix) byId(`${step}E`).append(' ', el('button', { type: 'button', class: 'fix', onclick: () => { input.value = fault.fix; work(); input.focus(); } }, `Make it ${fault.fix.toLocaleString('en-IN')}`));
  }
  const ok = Boolean(read);
  for (const id of ['save', 'copy', 'share']) byId(id).disabled = !ok;
  canvas.classList.toggle('waits', !ok);
  byId('weakTo').hidden = !ok;
  if (!ok) { byId('weak').textContent = 'Check the marked box first.'; byId('pictureN').textContent = 'The picture waits until the numbers fit together.'; byId('pictureN').hidden = false; tell('Check the marked box.'); return; }
  counts = read; draw();
  const { step, say } = weakStep(counts);
  byId('weak').textContent = say;
  byId('weakTo').hidden = !step;
  if (step) byId('weakTo').replaceChildren(el('a', { href: NEXT[step][0] }, NEXT[step][1]));
  canvas.setAttribute('aria-label', inWordsOf(counts));
  byId('pictureN').textContent = isTouched ? '' : 'These are sample numbers. Type your own.'; byId('pictureN').hidden = isTouched;
  if (isTouched) tell(`Picture updated. ${say}`);
}

const picture = () => new Promise((give, fail) => { canvas.toBlob((blob) => (blob ? give(blob) : fail(new Error('no picture'))), 'image/png'); });
const flash = (button, text) => { const label = button.dataset.label ??= button.textContent; button.textContent = text; setTimeout(() => { button.textContent = label; }, 2500); };
byId('save').addEventListener('click', async (e) => {
  const button = e.currentTarget;
  try {
    const a = el('a', { href: URL.createObjectURL(await picture()), download: 'my-job-search.png' });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); flash(button, 'Downloaded');
  } catch { flash(button, 'Could not save it'); }
});
byId('copy').addEventListener('click', async (e) => {
  const button = e.currentTarget;
  // The picture is handed over as a promise: Safari allows a copy only inside the press itself.
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture() })]); flash(button, 'Copied'); } catch { flash(button, 'Use Download instead'); }
});
const file = async () => new File([await picture()], 'my-job-search.png', { type: 'image/png' });
if (navigator.canShare?.({ files: [new File([''], 'a.png', { type: 'image/png' })] })) {
  byId('share').hidden = false;
  byId('share').addEventListener('click', async () => { try { await navigator.share({ files: [await file()] }); } catch { /* the person closed it */ } });
}

const form = document.querySelector('#search form');
form.addEventListener('input', () => { isTouched = true; work(); });
form.addEventListener('submit', (e) => { e.preventDefault(); work(); });
// The sample goes when a box is chosen, so nobody mixes it with their own numbers by mistake.
form.addEventListener('focusin', (e) => { if (e.target.matches('.big-in')) e.target.select(); });
addEventListener('pageshow', (e) => { if (e.persisted) work(); });
work();
// Drawn again once our letters have arrived.
Promise.all([document.fonts.load('600 60px Inter'), document.fonts.load('400 34px Inter')]).then(() => { if (counts) draw(); }, () => {});
})();
