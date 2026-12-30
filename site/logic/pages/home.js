/* The first page. Everything it shows is on the page without it. $, $$ and still come from site.js */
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

new ResizeObserver(() => { tie(); if (wide.matches) underline(); }).observe(papers);

/* ---- every open job is a dot. Sorted by company, city or kind of work, the same dots move to their new place */
(() => {
  const board = $('#jobs'), day = board.dataset.counted, list = $('#names'), source = $('#dotsData');
  if (!day) return;
  if (isOld(day)) { $('h2', board).textContent = board.dataset.plain; $$('.ct', board).forEach((e) => e.remove()); $('#boardSay').remove(); $('.dt-b', board)?.remove(); return; }
  if (!source) return;
  const { places, works, byCompany } = JSON.parse(source.textContent);
  const at = (s, i) => s.toLowerCase().charCodeAt(i) - 97, NAMES = { company: byCompany.map((c) => c.name), place: places, work: works };
  const dots = byCompany.flatMap((c, company) => Array.from({ length: c.jobs }, (_, i) => {
    const two = c.dots.slice(i * 2, i * 2 + 2);
    return { company, place: at(two, 0), work: at(two, 1), isNew: two[0] < 'a', x: 0, y: 0, fx: 0, fy: 0, tx: 0, ty: 0, dx: 0, dy: 0, wait: Math.random() * 320 };
  }));
  const field = document.createElement('div'), canvas = document.createElement('canvas'), groups = document.createElement('ul'), say = document.createElement('p'), key = document.createElement('p');
  field.className = 'dt-f'; groups.className = 'dt-g'; say.className = 'dt-s'; key.className = 'dt-k'; say.setAttribute('role', 'status'); canvas.setAttribute('aria-hidden', 'true');
  key.textContent = `Posted in the week to ${new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', timeZone: 'UTC' })}`;
  field.append(canvas, groups); list.replaceWith(field); const foot = document.createElement('div'); foot.className = 'dt-n'; foot.append(say, key); field.after(foot);
  let by = 'company', held = null, over = null, frame = 0, began = 0, mouse = null, W = 0, H = 0, step = 9, was = 9, isShown = still;
  const DUR = 900, ease = (t) => 1 - (1 - t) ** 4, isNarrow = () => innerWidth < 700;
  // A phone shows the first eleven companies, and the rest as one group.
  const most = () => (by === 'company' && isNarrow() ? 11 : 99), groupOf = (d, dim = by) => (dim === by ? Math.min(d[dim], most()) : d[dim]);
  const isIn = (d, f) => !f || (f.rest ? d[f.dim] >= f.i : d[f.dim] === f.i);
  const nameOf = (f) => (f.rest ? `${byCompany.length - f.i} more companies` : NAMES[f.dim][f.i]);
  const top = (some, dim) => { const n = new Map(); some.forEach((d) => n.set(d[dim], (n.get(d[dim]) || 0) + 1)); return [...n].sort((a, b) => b[1] - a[1]).filter(([i]) => !/^Other/.test(NAMES[dim][i])).slice(0, 2).map(([i, c]) => `${c} ${dim === 'work' ? 'in ' + NAMES.work[i].replace(/^(?!HR|Data and AI)./, (l) => l.toLowerCase()) : dim === 'place' && !/^Remote/.test(NAMES.place[i]) ? 'in ' + NAMES.place[i] : dim === 'place' ? 'remote' : 'at ' + NAMES.company[i]}`); };
  const tell = () => {
    const f = over || held;
    if (!f) { say.textContent = 'Each dot is one open job. Pick a group, then sort again to see where its jobs go.'; return; }
    const some = dots.filter((d) => isIn(d, f)), two = ['place', 'work', 'company'].filter((d) => d !== f.dim).slice(0, 2);
    say.innerHTML = '<b></b><span></span>'; say.firstChild.textContent = `${nameOf(f)}: ${some.length} open job${some.length === 1 ? '' : 's'}.`; say.lastChild.textContent = ` ${[...top(some, two[0]), ...top(some, two[1]).slice(0, 1)].join(', ')}.`;
  };
  const paint = () => {
    const c = canvas.getContext('2d'), now = performance.now(), f = over || held, grown = ease(still ? 1 : Math.max(0, Math.min(1, (now - began) / DUR))), r = (was + (step - was) * grown) * .36; let isMoving = false;
    c.clearRect(0, 0, W, H);
    for (const d of dots) {
      const t = still ? 1 : Math.max(0, Math.min(1, (now - began - d.wait) / DUR)); if (t < 1) isMoving = true;
      const k = ease(t); d.x = d.fx + (d.tx - d.fx) * k; d.y = d.fy + (d.ty - d.fy) * k;
      // The dots make room for the pointer.
      let px = 0, py = 0; if (mouse && !still) { const mx = d.x - mouse.x, my = d.y - mouse.y, far = Math.hypot(mx, my); if (far < 46 && far > 0) { const push = (46 - far) * .42; px = mx / far * push; py = my / far * push; } }
      d.dx += (px - d.dx) * .2; d.dy += (py - d.dy) * .2; if (Math.abs(px - d.dx) + Math.abs(py - d.dy) > .15) isMoving = true;
      d.lit = isIn(d, f); if (!d.lit) dot(c, d, r, '#D5D7EC');
    }
    for (const d of dots) if (d.lit) dot(c, d, d.isNew ? r * 1.25 : r, d.isNew ? '#FFB020' : '#3B3FD8');
    frame = isMoving ? requestAnimationFrame(paint) : 0;
  };
  const dot = (c, d, r, colour) => { c.fillStyle = colour; c.beginPath(); c.arc(d.x + d.dx, d.y + d.dy, r, 0, 7); c.fill(); };
  const draw = () => { if (!frame) frame = requestAnimationFrame(paint); };
  const label = () => { [...groups.children].forEach((li, i) => {
    const f = held && held.dim !== by ? held : null, n = +li.dataset.n, mine = f ? dots.filter((d) => groupOf(d) === i && isIn(d, f)).length : n;
    li.classList.toggle('none', mine === 0); $('span', li).textContent = f ? `${mine} of ${n}` : n;
    $('button', li).setAttribute('aria-pressed', Boolean(held && held.dim === by && held.i === i));
  }); };
  // The page lays the groups out as words with room above them; the dots then fill that room.
  const lay = (isMoved) => {
    const room = field.clientWidth; was = step; step = isNarrow() ? (by === 'company' ? 6.6 : 7.4) : by === 'company' ? 9 : Math.min(11.2, room / 112); const count = []; dots.forEach((d) => { const g = groupOf(d); count[g] = (count[g] || 0) + 1; });
    groups.dataset.by = by; groups.replaceChildren(...count.map((n, i) => {
      const li = document.createElement('li'), b = document.createElement('button'), name = document.createElement('b'), many = document.createElement('span'), f = { dim: by, i, rest: i === most() && by === 'company' };
      li.dataset.n = n; li.style.setProperty('--d', `${Math.ceil(2 * step * .56 * Math.sqrt(n) + step)}px`); b.type = 'button'; name.textContent = nameOf(f); b.append(name, ' ', many); li.append(b);
      b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { over = f; tell(); draw(); } }); b.addEventListener('pointerleave', () => { over = null; tell(); draw(); });
      b.addEventListener('click', () => { held = held && held.dim === f.dim && held.i === f.i ? null : f; over = null; label(); tell(); draw(); });
      return li;
    }));
    label();
    const box = field.getBoundingClientRect(), ratio = Math.min(2, devicePixelRatio || 1); W = box.width; H = box.height; canvas.width = Math.round(W * ratio); canvas.height = Math.round(H * ratio); canvas.getContext('2d').setTransform(ratio, 0, 0, ratio, 0, 0);
    const mid = [...groups.children].map((li) => { const b = $('button', li).getBoundingClientRect(), d = parseFloat(li.style.getPropertyValue('--d')); return { x: b.left - box.left + b.width / 2, y: b.top - box.top - d / 2 - 2 }; }), nth = [];
    dots.forEach((d) => {
      const g = groupOf(d), n = nth[g] = (nth[g] ?? -1) + 1, m = mid[g], far = step * .56 * Math.sqrt(n + .5), turn = n * 2.399963;
      d.fx = d.x; d.fy = d.y; d.tx = m.x + Math.cos(turn) * far; d.ty = m.y + Math.sin(turn) * far; if (!isMoved) { d.fx = d.tx; d.fy = d.ty; }
    });
    began = isMoved ? performance.now() : -1e6; draw();
  };
  const buttons = $$('.dt-b button', board);
  buttons.forEach((b) => b.addEventListener('click', () => { if (by === b.dataset.by) return; by = b.dataset.by; over = null; buttons.forEach((x) => x.setAttribute('aria-pressed', x === b)); lay(true); tell(); }));
  field.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; const b = field.getBoundingClientRect(); mouse = { x: e.clientX - b.left, y: e.clientY - b.top }; draw(); });
  field.addEventListener('pointerleave', () => { mouse = null; draw(); });
  board.classList.add('live-b'); lay(false); tell();
  let wide = innerWidth; addEventListener('resize', () => { if (innerWidth === wide) return; wide = innerWidth; held = null; lay(false); tell(); }); document.fonts?.ready.then(() => { if (isShown) lay(false); });
  if (still) return;
  // They come in from all over the field, once, when it is first seen.
  const scatter = () => { dots.forEach((d) => { d.x = d.fx = d.tx = Math.random() * W; d.y = d.fy = d.ty = Math.random() * H; }); draw(); }; document.fonts?.ready.then(() => { if (!isShown) { lay(false); scatter(); } }); scatter();
  new IntersectionObserver(([e], watch) => { if (!e.isIntersecting) return; watch.disconnect(); isShown = true; lay(true); }, { threshold: .3 }).observe(field);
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
