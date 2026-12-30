/* The first page. Everything it shows is on the page without it. $, $$ and still come from site.js */
import { rupees } from '../../logic/money.mjs';
import { inHand } from '../../logic/salary.mjs';
import { factsOf } from '../../logic/facts.mjs';
import { isOld } from '../../logic/jobs.mjs';

const DATA = /*PITCHES*/null;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/* ---- the desk: a page made from a resume and a job post, with a thread from each fact to its line */
const papers = $('#papers'), sheet = $('#sheet'), threads = $('#threads'), refs = $$('.ref', sheet), postLine = $('#postLine');
const lines = () => $$('#facts li, #facts2 li');
let now = factsOf(DATA, 'product', 'razorpay'), used = lines()[now.line], run = 0;
const cut = new Set();
let isPlaying = false;

function route(from, to, cls = '') {
  const box = papers.getBoundingClientRect(), a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  const isLeft = b.left < a.left, isNarrow = box.width < 700;
  const x1 = (isNarrow ? a.left + a.width / 2 : isLeft ? a.left : a.right) - box.left, y1 = (isNarrow ? a.bottom : a.top + a.height / 2) - box.top;
  const x2 = isNarrow ? b.right - 8 - box.left : (isLeft ? b.right : b.left) - box.left, y2 = b.top + b.height / 2 - box.top;
  const pull = isNarrow ? 0 : Math.max(60, Math.abs(x2 - x1) * .5), side = isLeft ? -1 : 1, edge = box.width - 5;
  const d = isNarrow ? `M${x1} ${y1}C${x1} ${y1 + 30} ${edge} ${y1 + 30} ${edge} ${(y1 + y2) / 2}S${edge} ${y2} ${x2} ${y2}` : `M${x1} ${y1}C${x1 + side * pull} ${y1} ${x2 - side * pull} ${y2} ${x2} ${y2}`;
  return `<path class="${cls}" d="${d}"/><circle cx="${x2}" cy="${y2}" r="5.5"/>`;
}
function tie(isDrawn) {
  if (isPlaying) return;
  const ties = [[refs[0], postLine, 'ed1'], [refs[1], used, 'ed3']];
  threads.innerHTML = ties.map(([a, b, id]) => cut.has(id) ? '' : `<g>${route(a, b)}</g>`).join('');
  threads.classList.toggle('draw', Boolean(isDrawn) && !still);
  if (isDrawn && !still) $$('path', threads).forEach((p) => { const n = p.getTotalLength(); p.style.setProperty('--len', n); p.style.strokeDasharray = n; });
}
function mark() { lines().forEach((l) => l.classList.toggle('used', l === used)); }

function put(work, company, isPlayed) {
  now = factsOf(DATA, work, company);
  $$('[data-f]').forEach((s) => { s.textContent = now[s.dataset.f]; });
  used = lines()[now.line]; cut.clear(); mark(); if (wide.matches) underline();
  refs.forEach((r) => r.classList.remove('off')); $('#unsure').hidden = true;
  if (isPlayed) play(work, company); else tie();
}
async function play() {
  const mine = ++run;
  $('#deskSaid').textContent = `A new page: ${now.title}. One fact comes from the job post, and one from the resume. The line ${now.cut} was taken out.`;
  if (still) return tie();
  threads.innerHTML = ''; isPlaying = true;
  $$('.slip', papers).forEach((s) => { s.classList.remove('swap'); void s.offsetWidth; s.classList.add('swap'); });
  sheet.classList.remove('fresh'); void sheet.offsetWidth;
  $$('h3, h4, p:not(.unsure)', sheet).forEach((e, i) => { e.classList.add('wr'); e.style.setProperty('--d', `${120 + i * 90}ms`); });
  sheet.classList.add('fresh');
  await wait(950); if (mine === run) { isPlaying = false; tie(true); }
}
$$('#choose input').forEach((i) => i.addEventListener('change', () => { const f = $('#choose'); put(f.elements.work.value, f.elements.company.value, true); }));
$('#choose').addEventListener('submit', (e) => e.preventDefault());
$('#choose').reset();
mark(); tie();
document.fonts?.ready.then(() => tie(true));

/* a line that was changed is no longer backed by its source, and says so */
$$('.ed', sheet).forEach((e) => {
  e.contentEditable = 'plaintext-only'; if (e.contentEditable !== 'plaintext-only') e.contentEditable = 'true';
  e.setAttribute('role', 'textbox'); e.setAttribute('aria-label', e.closest('p').previousElementSibling.textContent); e.spellcheck = false;
  e.addEventListener('input', () => { cut.add(e.id); $('#unsure').hidden = false; ({ ed1: refs[0], ed3: refs[1] })[e.id]?.classList.add('off'); if (e.id === 'ed3') used.classList.remove('used'); tie(); });
  e.addEventListener('keydown', (k) => { if (k.key === 'Enter') { k.preventDefault(); e.blur(); } });
});
refs.forEach((r, i) => {
  const line = () => (i ? used : postLine), hot = (on) => line().classList.toggle('hot', on);
  r.addEventListener('mouseenter', () => hot(true)); r.addEventListener('mouseleave', () => hot(false)); r.addEventListener('focus', () => hot(true)); r.addEventListener('blur', () => hot(false));
  r.addEventListener('click', (e) => { e.preventDefault(); const b = line().getBoundingClientRect(); if (b.bottom > innerHeight || b.top < 80) line().scrollIntoView({ block: 'center', behavior: still ? 'instant' : 'smooth' }); });
});

/* ---- the case study opens like a leaflet, once, when it comes into view */
const fold = $('#fold');
if (!still && innerWidth > 1000 && fold.getBoundingClientRect().top > innerHeight) {
  fold.classList.add('shut');
  const open = new IntersectionObserver(([e]) => { if (e.isIntersecting) { fold.classList.remove('shut'); open.disconnect(); } }, { rootMargin: '0px 0px -38% 0px' });
  open.observe(fold);
}

/* ---- one sheet of paper, followed to the offer. On a phone each step keeps its own picture */
const story = $('#story'), stage = $('#stage'), beats = $$('.beats > li', story), scenes = beats.map((b) => $('.scene', b)), wide = matchMedia('(min-width: 1001px) and (min-height: 600px)'), pin = $('.pin', story);
let at = 0;
const mover = $('#mover'), underline = () => {
  // The line in the job post is the first shape of the sheet: it lies exactly under those words.
  const p = $('.s-why p', scenes[0]); let x = 0, y = 0;
  for (let e = p; e && e !== stage; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; }
  const set = (name, v) => mover.style.setProperty(name, `${v}px`);
  set('--ux', x - scenes[0].offsetWidth / 2); set('--uy', y - scenes[0].offsetHeight / 2); set('--uw', p.offsetWidth); set('--uh', p.offsetHeight);
};
// While it is held, each heading is a button: scroll to the step, or press it.
const steps = beats.map((b, i) => {
  const h = $('h3', b), p = $('p', b), words = h.textContent, step = document.createElement('button'), more = document.createElement('div');
  step.type = 'button'; step.className = 'step'; step.textContent = words; more.className = 'more'; p.before(more); more.append(p); step.addEventListener('click', () => jump(i));
  return { h, step, words };
});
const span = () => story.offsetHeight - pin.offsetHeight, topOf = () => pin.parentElement.getBoundingClientRect().top - parseFloat(getComputedStyle(pin).top);
const jump = (i) => (wide.matches ? scrollTo({ top: scrollY + topOf() + span() * (i + .5) / 6, behavior: still ? 'instant' : 'smooth' }) : beats[i].scrollIntoView({ block: 'center', behavior: still ? 'instant' : 'smooth' }));
const go = (n) => { at = n; story.dataset.at = n + 1; beats.forEach((b, i) => { b.classList.toggle('now', i === n); steps[i].step.setAttribute('aria-expanded', i === n); }); scenes.forEach((s, i) => { s.classList.toggle('now', i === n); }); };
const place = () => {
  story.classList.toggle('live', wide.matches); story.closest('section').classList.toggle('pinned', wide.matches);
  steps.forEach(({ h, step, words }) => h.replaceChildren(wide.matches ? step : words)); scenes.forEach((s, i) => (wide.matches ? stage : beats[i]).append(s));
  if (wide.matches) { underline(); follow(); }
};
const follow = () => { if (!wide.matches) return; const n = Math.max(0, Math.min(5, Math.floor(-topOf() / span() * 6))); if (n !== at || !story.dataset.at) go(n); };
addEventListener('scroll', follow, { passive: true }); wide.addEventListener('change', place); place(); document.fonts?.ready.then(() => wide.matches && underline());

const tabs = $$('.tabs button'), ways = tabs.map((t) => $(`#${t.getAttribute('aria-controls')}`)), send = $('#go');
const show = (n, isFocused) => { tabs.forEach((t, i) => { t.setAttribute('aria-selected', i === n); t.tabIndex = i === n ? 0 : -1; ways[i].hidden = i !== n; }); if (isFocused) tabs[n].focus(); send.textContent = n === 0 ? 'Send' : 'Copy'; send.previousElementSibling.textContent = n === 0 ? 'Nothing is sent from this page.' : 'You send this one yourself.'; };
tabs.forEach((t, i) => { t.addEventListener('click', () => show(i)); t.addEventListener('keydown', (e) => { const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (step) { e.preventDefault(); show((i + step + tabs.length) % tabs.length, true); } }); });
show(0);
send.addEventListener('click', async () => {
  if (send.textContent === 'Copy') { try { await navigator.clipboard.writeText($$('p:not(.w-n)', ways.find((w) => !w.hidden)).map((p) => p.innerText).join('\n\n')); send.textContent = 'Copied'; } catch { send.textContent = 'Could not copy'; } setTimeout(() => { send.textContent = 'Copy'; }, 2000); return; }
  if (send.textContent !== 'Send') return;
  send.textContent = 'Sent';
  await wait(still ? 0 : 450);
  jump(3);
  setTimeout(() => { send.textContent = 'Send'; }, 2500);
});

/* ---- the check: the tool itself, fetched as it comes near, and two lanes that show what leaves the page */
const check = $('#check'), box = $('#resume'), lanes = $('#lanes'), canvas = $('#lanesC');
let near = false;
new IntersectionObserver(([e], self) => { if (e.isIntersecting) { self.disconnect(); near = true; const s = document.createElement('script'); s.src = check.dataset.tool; document.head.append(s); } }, { rootMargin: '900px' }).observe(check);
if (window.PerformanceObserver) {
  const keys = [], asks = []; let began = 0, frame = 0, seen = false;
  lanes.hidden = false;
  const draw = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight, r = devicePixelRatio || 1, t = performance.now(), c = canvas.getContext('2d'), narrow = w < 700;
    if (canvas.width !== Math.round(w * r)) { canvas.width = Math.round(w * r); canvas.height = Math.round(h * r); }
    c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, w, h); c.lineWidth = 2; c.lineJoin = 'round';
    const span = 9000, lane = (y, times, colour) => {
      c.beginPath(); c.strokeStyle = colour; c.moveTo(0, y);
      times.filter((k) => t - k < span).forEach((k, i) => { const x = w - (t - k) / span * w, up = 12 + (k * 7.3 % 13); c.lineTo(x - 5, y); c.lineTo(x - 1.5, y - up); c.lineTo(x + 2, y + up * .45); c.lineTo(x + 5, y); });
      c.lineTo(w, y); c.stroke();
    };
    lane(narrow ? 54 : 58, keys, '#FFB020'); lane(narrow ? 134 : 128, asks, '#9EA2FF');
    frame = seen && !still && keys.length && t - keys.at(-1) < span ? requestAnimationFrame(draw) : 0;
  };
  const start = () => { if (!frame) frame = requestAnimationFrame(draw); };
  const say = () => { $('#asked').textContent = asks.length; };
  const typed = () => { const t = performance.now(); if (!began) began = t; keys.push(t); if (keys.length > 200) keys.shift(); start(); };
  box.addEventListener('input', typed); check.addEventListener('click', (e) => { if (e.target.closest('button')) typed(); }); check.addEventListener('input', (e) => { if (e.target !== box) typed(); });
  new PerformanceObserver((all) => { all.getEntries().forEach((e) => { if (began && e.startTime > began) asks.push(e.startTime); }); say(); start(); }).observe({ type: 'resource' });
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) start(); }).observe(canvas); new ResizeObserver(start).observe(canvas); say();
}

/* ---- switches: some are yours, some are built not to move */
$$('.swt').forEach((s) => {
  const words = s.closest('li').querySelector('p'); s.disabled = false;
  s.addEventListener('click', () => {
    if (s.classList.contains('never')) { s.classList.remove('no'); void s.offsetWidth; s.classList.add('no'); words.classList.add('said-no'); words.textContent = s.dataset.no; return; }
    const on = s.getAttribute('aria-checked') !== 'true'; s.setAttribute('aria-checked', on); words.textContent = on ? s.dataset.on : s.dataset.off;
  });
});

/* ---- resumes: the chosen one comes to the front, the rest wait behind it */
const looks = $$('#wear input'), sheets = $$('#rack figure');
const wear = () => { const n = looks.findIndex((i) => i.checked); sheets.forEach((f, i) => { const k = i - n, far = Math.min(3, Math.abs(k)), side = Math.sign(k), set = (a, v) => f.style.setProperty(a, v); set('--dx', side * far * (innerWidth < 700 ? 9 : side < 0 ? 11 : 27)); set('--dy', far * 1.5); set('--dr', side * far * 2.4); set('--ds', 1 - far * .07); set('--dz', 20 - Math.abs(k)); set('--db', 1 - far * .05); f.setAttribute('aria-hidden', k !== 0); }); };
looks.forEach((i) => i.addEventListener('change', wear)); sheets.forEach((f, i) => f.addEventListener('click', () => { looks[i].checked = true; wear(); })); wear();

/* ---- pay */
const pay = $('#ctc'), bar = $('#bar');
const count = () => {
  const lakhs = +pay.value, p = inHand({ ctc: lakhs * 100000, professionalTax: 2500 }), parts = [p.month, (p.employerPf + p.employeePf + p.gratuity) / 12, (p.tax.total + p.professionalTax) / 12];
  $('#ctcSay').textContent = `₹${lakhs} lakh`; pay.setAttribute('aria-valuetext', `₹${lakhs} lakh a year, ${rupees(p.month)} in hand a month`);
  $('#hand').textContent = rupees(p.month); parts.forEach((v, i) => { $(`#k${i + 1}`).textContent = rupees(v); bar.children[i].style.setProperty('--f', Math.max(.2, v / parts[0] * 100)); });
};
pay.addEventListener('input', count); $('#payF').addEventListener('submit', (e) => e.preventDefault()); count();
new ResizeObserver(() => { tie(); if (wide.matches) underline(); }).observe(papers);

/* ---- the companies whose jobs are read: a count for each name, or no figures at all when the count is old */
(() => {
  const board = $('#jobs'), day = board.dataset.counted, names = $$('#names li'), say = $('#boardSay');
  if (!day) return;
  if (isOld(day)) { $('h2', board).textContent = board.dataset.plain; $$('.ct', board).forEach((e) => e.remove()); say.remove(); return; }
  // One stop for the keyboard, then the arrow keys.
  const buttons = names.map((li, i) => { const b = Object.assign(document.createElement('button'), { type: 'button', className: 'co', tabIndex: i ? -1 : 0 }); b.append(...li.firstChild.childNodes); li.replaceChildren(b); return b; });
  let isTouched = false;
  const show = (i) => { names.forEach((li, n) => li.classList.toggle('on', n === i)); board.classList.toggle('one', i >= 0);
    // Near the right edge the count sits inside the name's end, so it is never cut.
    if (i >= 0) { const li = names[i]; li.classList.remove('flip'); li.classList.toggle('flip', $('.ct', li).getBoundingClientRect().right > innerWidth - 8); } };
  const mine = (i) => { isTouched = true; show(i); };
  board.classList.add('live-b');
  buttons.forEach((b, i) => {
    b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') mine(i); });
    b.addEventListener('focus', () => mine(i)); b.addEventListener('click', () => mine(i));
    b.addEventListener('keydown', (e) => {
      const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: buttons.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault(); const next = buttons[(to + buttons.length) % buttons.length]; b.tabIndex = -1; next.tabIndex = 0; next.focus();
    });
  });
  $('#names').addEventListener('pointerleave', () => { if (!$('#names').contains(document.activeElement)) show(-1); });
  $('#names').addEventListener('focusout', (e) => { if (!$('#names').contains(e.relatedTarget)) show(-1); });
  if (still) return;
  // Once, when it comes into view, a marker passes over the first few names. Under five seconds, and it stops when touched.
  new IntersectionObserver(async ([seen], watch) => {
    if (!seen.isIntersecting) return;
    watch.disconnect();
    for (const i of [0, 1, 4, 7, 8, -1]) { if (isTouched) return; show(i); await wait(800); }
  }, { threshold: .6 }).observe($('#names'));
})();

/* ---- a practice question on a clock. Nothing listens: it counts seconds, and the good lengths are the app's own */
(() => {
  const ALL = /*PRACTICE*/null, MOST = 180, clock = $('#prT'), band = $('#prB'), say = $('#prS'), go = $('#prGo'), list = $('#prN');
  let n = 0, began = 0, timer = 0, spent = 0;
  const face = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const draw = (s) => { clock.textContent = face(s); band.style.setProperty('--at', Math.min(1, s / MOST)); };
  const left = () => $$('input', list).filter((i) => !i.checked).map((i) => i.nextElementSibling.textContent);
  const verdict = () => {
    const { from, to } = ALL[n], long = spent < from ? 'Short.' : spent > to ? 'Long.' : 'A good length.', miss = left();
    say.innerHTML = `<span class="sr">${face(spent)}. </span>${long} This one takes ${ALL[n].say}. ${miss.length === 3 ? 'Tick what you got in.' : miss.length ? `Next time, add: ${miss[0]}.` : 'And you got all three in.'}`;
  };
  const stop = (isSaid = true) => { clearInterval(timer); timer = 0; go.textContent = 'Start again'; if (isSaid) verdict(); };
  const start = () => {
    $$('input', list).forEach((i) => { i.checked = false; }); began = Date.now(); spent = 0; draw(0); go.textContent = 'Stop'; say.textContent = 'Go. Say it aloud, to the end.';
    timer = setInterval(() => { spent = Math.min(MOST, (Date.now() - began) / 1000); draw(spent); if (spent >= MOST) stop(); }, still ? 1000 : 100);
  };
  go.addEventListener('click', () => { if (timer) { spent = Math.min(MOST, (Date.now() - began) / 1000); draw(spent); stop(); } else start(); });
  list.addEventListener('change', () => { if (!timer && spent) verdict(); });
  const put = () => {
    const { q, from, to, needs } = ALL[n]; clearInterval(timer); timer = 0; spent = 0; draw(0); go.textContent = 'Start the clock'; $('#prQ').textContent = q;
    band.style.setProperty('--a', `${from / MOST * 100}%`); band.style.setProperty('--w', `${(to - from) / MOST * 100}%`);
    $$('li', list).forEach((li, i) => { $('span', li).textContent = needs[i]; $('input', li).checked = false; });
    say.textContent = `A good answer to this one takes ${ALL[n].say}.`;
  };
  $('#prNext').addEventListener('click', () => { n = (n + 1) % ALL.length; put(); }); put();
})();
