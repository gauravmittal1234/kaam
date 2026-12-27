/* Rolish public site: small, dependency-free interactions. Nothing typed leaves the page,
   except what is sent with the early-access and the leave-the-list forms. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

document.documentElement.classList.add('js');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const lakh = n => '₹' + (Math.round(n * 10) / 10) + ' lakh';
/* the filled part of a slider */
const fill = r => r.style.setProperty('--at', (r.value - r.min) / (r.max - r.min) * 100 + '%');

/* the menu: clear over the first picture, solid once the page moves; a full sheet on a phone */
const nav = $('.nav'), menu = $('.menu');
const stick = () => nav.classList.toggle('stuck', scrollY > 24);
addEventListener('scroll', stick, { passive: true }); stick();
const openMenu = on => { nav.classList.toggle('opened', on); menu.setAttribute('aria-expanded', on); document.documentElement.style.overflow = on ? 'hidden' : ''; };
menu.addEventListener('click', () => openMenu(!nav.classList.contains('opened')));
$('#links').addEventListener('click', e => { if (e.target.closest('a')) openMenu(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('opened')) { openMenu(false); menu.focus(); } });
matchMedia('(min-width: 1001px)').addEventListener('change', () => openMenu(false));

/* the marker is drawn under each claim, and the made-up one is struck out, as they come into view */
if (!still && 'IntersectionObserver' in window) {
  const eye = new IntersectionObserver(all => all.forEach(e => { if (e.isIntersecting) { e.target.classList.remove('pre'); eye.unobserve(e.target); } }), { rootMargin: '0px 0px -18% 0px' });
  $$('[data-in]').forEach(el => { if (el.getBoundingClientRect().top > innerHeight) { el.classList.add('pre'); eye.observe(el); } });
}

/* a small number on the page lights up its source, in place */
$$('.ref').forEach(a => a.addEventListener('click', e => { e.preventDefault(); $$('.source').forEach(s => s.classList.toggle('lit', '#' + s.id === a.getAttribute('href') && !s.classList.contains('lit'))); }));

/* The first picture and the page are one movement. As you scroll, the marigold page leaves the hiring
   manager's hands, turns flat and grows into the big sheet; scrolling back returns it. Nothing in the
   layout moves: the sheet always has its place, and only its transform follows the scroll position,
   on the browser's own scroll timeline where there is one. With reduced motion none of this runs. */
const sheet = $('.opening .paper');
if (sheet && matchMedia('(prefers-reduced-motion: no-preference) and (scripting: enabled)').matches) {
  const opening = $('.opening'), box = $('.hero .photo'), narrow = matchMedia('(max-width: 760px)');
  /* in shares of each photograph: the page's four corners, and the part with his hands */
  const SHOT = {
    wide: { size: [2752, 1536], page: [[.7046, .5209], [.7364, .5052], [.7893, .617], [.7624, .6158]], hands: [.68532, .47656, .125, .17188] },
    tall: { size: [1792, 2400], page: [[.5081, .6197], [.5646, .6076], [.6607, .6921], [.6142, .691]], hands: [.49107, .59375, .18973, .11458] },
  };
  const layer = (name, where) => { const i = new Image(); i.alt = ''; i.className = 'hold'; i.dataset.name = name; i.style.opacity = 0; where.append(i); return i; };
  /* his hands once the page is gone, laid over the photograph; and the fingers that are in front of the page */
  const empty = layer('empty', box), fingers = layer('hold', opening);
  /* while the page is still small and blank it is drawn as a plain shape: a browser smooths the edges of a shape, not those of a large sheet shrunk to a tenth */
  const blank = document.createElement('div'); blank.className = 'blank-page'; opening.append(blank);
  let running = [], range = [0, 1];
  const timed = 'ScrollTimeline' in window && 'rangeStart' in Animation.prototype;
  /* the matrix that puts a w by h sheet onto four corners */
  const onto = (w, h, [a, b, c, d]) => {
    const dx1 = b[0] - c[0], dx2 = d[0] - c[0], dx3 = a[0] - b[0] + c[0] - d[0], dy1 = b[1] - c[1], dy2 = d[1] - c[1], dy3 = a[1] - b[1] + c[1] - d[1], n = dx1 * dy2 - dx2 * dy1;
    const g = (dx3 * dy2 - dx2 * dy3) / n, k = (dx1 * dy3 - dx3 * dy1) / n;
    return `matrix3d(${[(b[0] - a[0] + g * b[0]) / w, (b[1] - a[1] + g * b[1]) / w, 0, g / w, (d[0] - a[0] + k * d[0]) / h, (d[1] - a[1] + k * d[1]) / h, 0, k / h, 0, 0, 1, 0, a[0], a[1], 0, 1].map(v => +v.toFixed(9)).join()})`;
  };
  const ease = t => t * t * (3 - 2 * t), SWAP = .26;
  const follow = () => { if (!timed) running.forEach(a => { a.currentTime = Math.min(1, Math.max(0, (scrollY - range[0]) / (range[1] - range[0]))) * 1000; }); };
  const build = () => {
    running.forEach(a => a.cancel()); running = [];
    const kind = narrow.matches ? 'tall' : 'wide', shot = SHOT[kind], o = opening.getBoundingClientRect(), p = box.getBoundingClientRect(), s = sheet.getBoundingClientRect();
    const k = Math.max(p.width / shot.size[0], p.height / shot.size[1]), W = shot.size[0] * k, H = shot.size[1] * k;
    /* the photograph is cropped from its bottom right corner */
    const x0 = p.right - W, y0 = p.bottom - H, [l, t, w, h] = shot.hands;
    [[empty, p], [fingers, o]].forEach(([i, from]) => { const src = `img/${i.dataset.name}-${kind}.webp`; if (i.getAttribute('src') !== src) i.src = src; Object.assign(i.style, { left: x0 + l * W - from.left + 'px', top: y0 + t * H - from.top + 'px', width: w * W + 'px', height: h * H + 'px' }); });
    const held = shot.page.map(([x, y]) => [x0 + x * W - s.left, y0 + y * H - s.top]), w1 = s.width, full = s.height;
    /* a long narrow sheet flies as a page of ordinary shape, and lets down the rest of its length as it arrives */
    const isLong = full > w1 * 1.4, page = isLong ? $('.source', sheet).getBoundingClientRect().top - s.top - 12 : full, tall = t => isLong ? page + (full - page) * ease(Math.min(1, Math.max(0, (t - .68) / .3))) : full;
    const top = s.top + scrollY, hand = y0 + shot.page[0][1] * H + scrollY;
    /* from the moment the hands are well in view, until the sheet stands under the menu */
    const end = top - nav.offsetHeight - 82, start = Math.max(4, Math.min(hand - innerHeight * .62, end - innerHeight * .45));
    range = [start, end];
    /* a frame for every pixel scrolled, each held until the next: between two perspectives a browser takes a crooked path */
    const frames = [], shapes = [], N = Math.max(1, Math.round(end - start));
    for (let n = 0; n <= N; n++) {
      const t = n / N, far = ease(Math.min(1, Math.max(0, (t - .03) / .97))), lift = Math.sin(Math.PI * Math.min(1, Math.max(0, t - .03) * 1.15)) * innerHeight * .1;
      /* the far edge of the page leads and the near edge follows: that is what turns it flat */
      const high = tall(t), flat = [[0, 0], [w1, 0], [w1, high], [0, high]], at = held.map((c, i) => { const e = i < 2 ? far ** 1.12 : far ** .94; return [c[0] + (flat[i][0] - c[0]) * e, c[1] + (flat[i][1] - c[1]) * e - lift]; });
      const cut = isLong ? { clipPath: n === N ? 'inset(0 -200px -200px)' : `inset(0 ${-Math.round(200 * Math.max(0, t - .8) / .2)}px ${high < full ? full - high : -200}px)` } : {};
      frames.push({ transform: n === N ? 'matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)' : onto(w1, high, at), ...cut, offset: t, easing: 'steps(1, end)' });
      if (t <= SWAP + .08) shapes.push(at);
    }
    /* the plain shape is given its own box round every place it passes */
    const xs = shapes.flat().map(c => c[0]), ys = shapes.flat().map(c => c[1]), left = Math.min(...xs) - 2, up = Math.min(...ys) - 2;
    Object.assign(blank.style, { left: s.left - o.left + left + 'px', top: s.top - o.top + up + 'px', width: Math.max(...xs) - left + 2 + 'px', height: Math.max(...ys) - up + 2 + 'px' });
    const drawn = shapes.map((at, n) => ({ clipPath: `polygon(${at.map(c => `${(c[0] - left).toFixed(2)}px ${(c[1] - up).toFixed(2)}px`).join()})`, offset: n / N }));
    drawn.push({ ...drawn.at(-1), offset: 1 });
    const run = (el, keys) => { const a = el.animate(keys, timed ? { fill: 'both', timeline: new ScrollTimeline({ source: document.documentElement }), rangeStart: `${start}px`, rangeEnd: `${end}px` } : { fill: 'both', duration: 1000 }); if (!timed) a.pause(); running.push(a); };
    const show = (el, from, to) => run(el, [{ opacity: 0 }, { opacity: 0, offset: from }, { opacity: 1, offset: to }, { opacity: 1 }]);
    run(sheet, frames); run(sheet, [{ opacity: 0 }, { opacity: 0, offset: SWAP }, { opacity: 1, offset: SWAP + .05 }, { opacity: 1 }]);
    run(blank, drawn); run(blank, [{ opacity: 0 }, { opacity: 1, offset: .018 }, { opacity: 1, offset: SWAP + .05 }, { opacity: 0, offset: SWAP + .07 }, { opacity: 0 }]);
    run(empty, [{ opacity: 0 }, { opacity: 0, offset: .015 }, { opacity: 1, offset: .028 }, { opacity: 1 }]);
    run(fingers, [{ opacity: 0 }, { opacity: 1, offset: .015 }, { opacity: 1, offset: .04 }, { opacity: 0, offset: .065 }, { opacity: 0 }]);
    run($('.cap'), [{ opacity: 1 }, { opacity: 0, offset: .1 }, { opacity: 0 }]);
    show($('.sheet-h'), .84, .97);
    /* the words are printed on it from the top down as it opens */
    [[$('header', sheet), .36, .56], [$('.paper-h', sheet), .3, .5], [$('.cols', sheet), .46, .7]].forEach(a => show(...a));
    follow();
  };
  /* measured again when a width changes, not when a phone's address bar comes and goes */
  let wide = 0; const again = () => { if (innerWidth === wide && !timed) return; wide = innerWidth; build(); };
  build(); wide = innerWidth;
  document.fonts?.ready.then(build);
  addEventListener('resize', () => { if (innerWidth !== wide) again(); });
  /* on paper there is no scrolling: the page is simply there */
  addEventListener('beforeprint', () => { running.forEach(a => a.cancel()); }); addEventListener('afterprint', build);
  /* "Read the page" plays the whole movement at a pace the eye can follow. Any touch, wheel or key gives the scroll back */
  $('.hero a[href="#how"]').addEventListener('click', e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    const from = scrollY, to = $('#how').getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop), stop = new AbortController(), began = performance.now(), STEP = 1400;
    ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(k => addEventListener(k, () => stop.abort(), { passive: true, signal: stop.signal }));
    const move = now => {
      if (stop.signal.aborted) return;
      const t = Math.min(1, Math.max(0, (now - began) / STEP));
      scrollTo({ top: from + (to - from) * (.5 - Math.cos(Math.PI * t) / 2), behavior: 'instant' });
      if (t < 1) return requestAnimationFrame(move);
      stop.abort(); location.hash = 'how';
    };
    requestAnimationFrame(move);
  });
  if (!timed) { let due = false; addEventListener('scroll', () => { if (due) return; due = true; requestAnimationFrame(() => { due = false; follow(); }); }, { passive: true }); }
}

/* send the sample pitch: the page folds, flies along one line and is opened. One clock draws the
   page, the line behind it and the steps, so they cannot fall out of step. Without this script
   the email is shown as already sent */
const stage = $('#stage');
if (stage) {
  const answer = $('.reply .ui', stage), words = answer.textContent, go = $('#go'), note = $('#goS'), said = $('#sendSaid'), steps = $$('.after li', stage);
  const sky = $('.flight', stage), ghost = $('.ghost', sky), trail = $('.trail', sky), leaf = $('.leaf', sky), halves = $$('.half', sky), print = $('.print', sky);
  const phone = matchMedia('(max-width: 760px)');
  let length = 0, isFlying = false;
  /* the line, from the button to beside "opened", in the stage's own pixels */
  const route = () => {
    const box = stage.getBoundingClientRect(), at = el => { const r = el.getBoundingClientRect(); return { l: r.left - box.left, r: r.right - box.left, t: r.top - box.top, b: r.bottom - box.top, y: (r.top + r.bottom) / 2 - box.top }; };
    const b = at(go), card = at($('.compose', stage)); let d;
    if (phone.matches) { const w = box.width, y = card.b; d = `M${w - 62} ${y + 62}C${w - 40} ${y + 150} ${w * .5} ${y + 190} ${w * .3} ${y + 118}S${w * .32} ${y + 18} ${w * .5} ${y + 62}S${w * .68} ${y + 92} ${w * .8} ${y + 88}`; }
    else { const s = at(steps[1]), x = at($('.after', stage)).l - Math.min(86, box.width * .06), y = s.t + 14, g = x - card.r; d = `M${card.r + 48} ${b.y}C${card.r + g * .7} ${b.y + 40} ${card.r + g * 1.05} ${b.y - 30} ${card.r + g * .62} ${(b.y + y) / 2 + 10}S${card.r + g * .3} ${y - 90} ${x} ${y}`; }
    ghost.setAttribute('d', d); trail.setAttribute('d', d); length = trail.getTotalLength(); trail.style.strokeDasharray = `${length} ${length}`;
  };
  const FLAT = [[[0, -60], [-46, -60], [-46, 60], [0, 60]], [[0, -60], [46, -60], [46, 60], [0, 60]]], DART = [[[0, -50], [-9, -14], [-38, 42], [0, 26]], [[0, -50], [9, -14], [38, 42], [0, 26]]];
  /* far: 0 to 1 along the line. fold: 0 a page, 1 a paper plane. size: 0 to 1 */
  const draw = (far, fold, size) => {
    const p = trail.getPointAtLength(far * length), q = trail.getPointAtLength(Math.min(length, far * length + 2)), o = trail.getPointAtLength(Math.max(0, far * length - 2));
    const turn = (Math.atan2(q.y - o.y, q.x - o.x) * 180 / Math.PI + 90) * fold + 5 * (1 - fold);
    trail.style.strokeDashoffset = length * (1 - far);
    leaf.setAttribute('transform', `translate(${p.x} ${p.y}) rotate(${turn}) scale(${size * (phone.matches ? .8 : 1)})`);
    halves.forEach((h, i) => h.setAttribute('d', 'M' + FLAT[i].map((v, k) => v.map((n, j) => n + (DART[i][k][j] - n) * fold).join(' ')).join('L') + 'Z'));
    print.style.opacity = Math.max(0, 1 - fold * 2.5);
  };
  const part = (t, a, b) => { const v = Math.min(1, Math.max(0, (t - a) / (b - a))); return v * v * (3 - 2 * v); };
  const on = i => steps[i].classList.add('on');
  const arm = () => { stage.classList.add('armed'); steps.forEach(s => s.classList.remove('on')); answer.textContent = 'Their answer lands here, and Rolish tells you.'; go.textContent = 'Send email'; note.textContent = '2 of 2 facts have a source'; said.textContent = ''; route(); };
  const land = () => { draw(1, 0, 1); on(0); on(1); on(2); answer.textContent = words; isFlying = false; go.removeAttribute('aria-disabled'); go.textContent = 'Start again'; note.textContent = 'An idea for your failed autopay, to Priya Nair'; said.textContent = 'The sample email was sent, the page was opened, and Priya replied: Can we talk on Thursday at 3?'; };
  arm();
  addEventListener('resize', () => { route(); if (!isFlying && !stage.classList.contains('armed')) draw(1, 0, 1); });
  go.addEventListener('click', () => {
    if (isFlying) return;
    if (!stage.classList.contains('armed')) return arm();
    stage.classList.remove('armed'); isFlying = true; go.setAttribute('aria-disabled', true); go.textContent = 'Sending'; note.textContent = 'An idea for your failed autopay, to Priya Nair';
    route();
    if (phone.matches) stage.scrollIntoView({ block: 'start', behavior: still ? 'instant' : 'smooth' });
    if (still) return land();
    const began = performance.now();
    const tick = now => {
      const t = (now - began) / 1000;
      draw(part(t, .55, 2.35), part(t, .3, .8) * (1 - part(t, 2.2, 2.7)), part(t, 0, .4));
      if (t > .95) { on(0); go.textContent = 'Sent'; }
      if (t > 2.45) on(1);
      if (t < 3.6) requestAnimationFrame(tick); else land();
    };
    requestAnimationFrame(tick);
  });
}

/* matches: the minimum moves a role to the pile below, and back */
const floor = $('#floor');
if (floor) {
  const keep = $('#jobs'), aside = $('#aside'), cards = $$('.jc', floor.closest('.match'));
  /* the section keeps the height of its tallest state, so nothing below it moves with the slider */
  const deck = keep.parentNode, box = $('#outBox'), ideas = $('#ideas'), narrow = matchMedia('(max-width: 1000px)');
  /* on a narrow screen the idea opens right under the card that was pressed; on a wide one it has its own place */
  const seat = () => { ideas.classList.toggle('none', !$('.jc [aria-pressed=true]', deck)); if (narrow.matches) $('.jc:has([aria-pressed=true])', deck)?.after(ideas); else if (ideas.parentNode !== deck.parentNode) deck.after(ideas); };
  const sort = v => { const out = cards.filter(c => +c.dataset.hi < v).length; cards.forEach(c => (+c.dataset.hi < v ? aside : keep).append(c)); $('#outN').textContent = out; box.hidden = !out; seat(); };
  /* a role that has just been set aside takes its idea with it: the best one still in the list is shown instead */
  const choose = () => { const on = cards.find(c => $('[aria-pressed=true]', c)); if (!on || on.parentNode === aside) { const next = cards.find(c => c.parentNode === keep); pick(next && $('button', next)); } };
  const measure = () => { deck.style.minHeight = ''; const tall = [28, 42, 50, 54].map(v => { sort(v); return deck.offsetHeight; }); sort(+floor.value); deck.style.minHeight = Math.max(...tall) + 'px'; };
  /* pressing a card shows the idea its page could start with */
  const pick = b => { cards.forEach(c => { const o = $('button', c); o.setAttribute('aria-pressed', o === b); }); $$('.idea').forEach(i => i.classList.toggle('on', i.dataset.for === b?.dataset.idea)); seat(); };
  cards.forEach(c => $('button', c).addEventListener('click', e => pick(e.currentTarget))); pick($('button', cards[0]));
  const paint = () => {
    const v = +floor.value; fill(floor); $('#floorV').textContent = lakh(v);
    const moving = cards.filter(c => (+c.dataset.hi < v) !== (c.parentNode === aside));
    if (!moving.length) return;
    const from = new Map(cards.map(c => [c, c.getBoundingClientRect()]));
    sort(v); choose();
    if (!still) cards.forEach(c => { const a = from.get(c), b = c.getBoundingClientRect(), y = a.top - b.top; if (y) c.animate([{ transform: `translateY(${y}px)`, zIndex: 1 }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.16,1,.3,1)' }); });
  };
  floor.addEventListener('input', paint); paint(); measure(); document.fonts?.ready.then(measure); let was = innerWidth; addEventListener('resize', () => { if (innerWidth === was) return; was = innerWidth; measure(); });
}

/* interview preparation: three parts in tabs */
const prep = $('#prep');
if (prep) {
  const tabs = $$('[role=tab]', prep);
  const open = tab => tabs.forEach(t => { const on = t === tab; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; $('#' + t.getAttribute('aria-controls')).classList.toggle('on', on); });
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => open(t));
    t.addEventListener('keydown', e => { const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key]; if (to === undefined) return; e.preventDefault(); const next = tabs[(to + tabs.length) % tabs.length]; open(next); next.focus(); });
  });
  prep.classList.add('on'); open(tabs[0]);
}

/* the offer: the ask writes the message */
const ask = $('#ask');
if (ask) {
  const paint = () => {
    fill(ask); const f = +ask.value, more = f - 36; $('#askV').textContent = lakh(f);
    $('#askS').textContent = more === 0 ? 'What they offered. Similar roles state more.' : `${lakh(more)} above the offer, ${f > 44 ? 'and above what similar roles state. Have a reason ready.' : f < 37 ? 'and still below what similar roles state.' : 'and inside what similar roles state.'}`;
    $('#counter').textContent = `“I would like to ask for ${more ? `fixed pay of ${lakh(f)} and ` : ''}a joining bonus of ₹2 lakh to cover my notice buy-out.”`;
  };
  ask.addEventListener('input', paint); paint();
}

/* hiring: the role sentence writes the card a candidate sees */
const say = $('#say');
if (say) {
  const words = f => (f.matches('select') ? f.value : f.textContent).replace(/\s+/g, ' ').trim();
  const paint = () => $$('[data-d]', say).forEach(f => { const v = words(f); $(`[data-pv="${f.dataset.d}"]`).textContent = v ? v[0].toUpperCase() + v.slice(1) : 'Not said yet'; });
  /* the blanks take plain words, on one line, up to a length */
  $$('.blank', say).forEach(b => {
    const room = () => b.dataset.max - b.textContent.length + String(getSelection()).length;
    const put = t => { const w = t.replace(/\s+/g, ' ').slice(0, Math.max(0, room())); if (w) document.execCommand('insertText', false, w); };
    b.addEventListener('beforeinput', e => { if (/^insert(Paragraph|LineBreak)$/.test(e.inputType) || (e.inputType === 'insertText' && room() < (e.data || '').length)) e.preventDefault(); });
    b.addEventListener('paste', e => { e.preventDefault(); put(e.clipboardData.getData('text/plain')); });
    b.addEventListener('drop', e => e.preventDefault());
    b.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); b.blur(); } });
  });
  let isTouched = false;
  say.addEventListener('input', () => { isTouched = true; paint(); }); say.addEventListener('focusin', () => { isTouched = true; }); paint();
  /* one word changes by itself, once, to show that they all can */
  if (!still && 'IntersectionObserver' in window) new IntersectionObserver((all, eye) => { if (!all[0].isIntersecting) return; eye.disconnect(); setTimeout(() => { if (isTouched) return; const f = $('[data-d=place]', say); f.selectedIndex = 1; f.classList.add('turned'); paint(); }, 1100); }, { threshold: .9 }).observe(say);
}
/* buttons that each say one thing: a stage and what the candidate reads, an action and what follows */
const oneOf = (buttons, out, mark = w => w) => buttons.forEach(b => b.addEventListener('click', () => { buttons.forEach(o => o.setAttribute('aria-pressed', o === b)); $(out).textContent = mark(b.dataset.say); }));
oneOf($$('.stages button'), '#hears', w => `“${w}”`);
oneOf($$('.acts button'), '#actSay');

/* how we work: approving and sending are two presses */
const approve = $('#approve');
if (approve) {
  const line = $('p span', approve), press = $('button', approve), SAY = [[line.textContent, press.textContent], ['Approved. Nothing has been sent yet. Change one word and you will be asked again.', 'Send'], ['Sent from your own Gmail. This one is a sample, so nothing left this page.', 'Start again']]; let at = 0;
  press.addEventListener('click', () => { at = (at + 1) % 3; line.textContent = SAY[at][0]; press.textContent = SAY[at][1]; approve.classList.toggle('done-it', at === 2); });
}

/* legal pages: the part being read is marked in the contents. On a phone the contents start closed */
const toc = $('.toc');
if (toc) {
  if (matchMedia('(max-width: 1000px)').matches) $('details', toc).open = false;
  const parts = $$('.law section'), mark = () => { const i = Math.max(0, parts.findLastIndex(s => s.getBoundingClientRect().top < 200)); $$('a', toc).forEach((a, k) => a.classList.toggle('at', k === i)); };
  addEventListener('scroll', mark, { passive: true }); mark();
}

/* early access form: the words follow who you are */
const form = $('#join');
if (form) {
  const as = new URLSearchParams(location.search).get('as');
  if (['hiring', 'insider'].includes(as)) { const r = $(`#as-${as}`); if (r) r.checked = true; }
  const T_ALL = { candidate: ['Get early access.', 'We are opening Rolish in small groups. Tell us who you are and we will write to you when your group opens.', [['Upload your resume', 'Check what Rolish read from it'], ['Say what you want', 'Role, place, company stage and minimum pay'], ['Pick a role and read your first pitch', 'Edit it, skip it or send it']]],
      hiring: ['Ask for hiring access.', 'Tell us where you work and we will write to you when hiring teams are let in. Posting is free during early access.', [['Check your work email', 'So candidates know you work there'], ['Post the role', 'Who you need, where, the work and the pay'], ['Read ideas and answer', 'Offer times, write back or move people on']]],
      insider: ['Become an insider.', 'Tell us where you work and we will write to you when insider sessions open.', [['Check your work email', 'So candidates know you work there'], ['Set your hours', 'You choose when you are free'], ['Talk to candidates', 'Once sessions open. Paid for your time, never for a referral']]] };
  const swap = () => { const v = form.as.value, T = T_ALL[v]; $('#roleL').textContent = v === 'hiring' ? 'Company' : v === 'insider' ? 'Where you work' : 'Role you want next'; $('#role').placeholder = v === 'candidate' ? 'Product Manager' : 'Lumen Pay';
    $('#joinH').textContent = T[0]; $('#joinL').textContent = T[1]; document.title = T[0].replace('.', '') + ' · Rolish'; $('#joinB span').textContent = { candidate: 'Join early access', hiring: 'Ask for hiring access', insider: 'Apply as an insider' }[v];
    $$('#steps li').forEach((r, i) => { $('b', r).textContent = T[2][i][0]; $('span', r).textContent = T[2][i][1]; }); };
  $$('input[name=as]', form).forEach(r => r.addEventListener('change', swap)); swap();
  const own = () => { $('#yourName').textContent = $('#name').value.trim().split(/\s+/)[0].slice(0, 24) || 'you'; };
  $('#name').addEventListener('input', own); own();
}

/* the two forms that send something to the app. Without this script they post as plain forms */
$$('form[data-post]').forEach(f => {
  const button = $('button[type=submit]', f), words = $('span', button), sent = $('#sent'), again = $('#again');
  const say = (el, text) => { el.textContent = text; el.hidden = !text; };
  const bad = (el, on) => { el.closest('.field').classList.toggle('bad', on); el.setAttribute('aria-invalid', on); };
  /* our own messages beside each field, instead of the browser's bubbles */
  f.noValidate = true;
  const isGood = el => el.type === 'checkbox' ? el.checked : el.type === 'email' ? /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(el.value.trim()) : el.value.trim().length > 1;
  const post = async () => {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 20000);
    try {
      const answer = await fetch(f.action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(f))), credentials: 'omit', signal: stop.signal });
      if (answer.ok) return '';
      const { error } = await answer.json().catch(() => ({}));
      return typeof error === 'string' ? error : 'Something went wrong. Try again.';
    } catch { return 'We could not reach Rolish. Check your connection and try again.'; }
    finally { clearTimeout(timer); }
  };
  const rest = () => { let left = 60; again.disabled = true; const tick = () => { if (left === 0) { clearInterval(timer); again.disabled = false; again.textContent = 'Send it again'; return; } again.textContent = `Send it again in ${left--} s`; }; const timer = setInterval(tick, 1000); tick(); };
  let isBusy = false;
  f.addEventListener('submit', async e => {
    e.preventDefault();
    if (isBusy) return;
    const wrong = $$('[required]', f).filter(el => { const on = !isGood(el); bad(el, on); return on; });
    if (wrong.length) return wrong[0].focus();
    const label = words.textContent; isBusy = true; words.textContent = 'Sending…'; button.setAttribute('aria-busy', true); say($('#problem'), '');
    const problem = await post();
    isBusy = false; words.textContent = label; button.removeAttribute('aria-busy');
    if (problem) return say($('#problem'), problem);
    $('#sentTo').textContent = f.email.value.trim(); const you = $('#yourName')?.textContent; $('#sentName').textContent = you && you !== 'you' ? `, ${you}` : ''; f.closest('.join').classList.add('is-sent'); f.hidden = true; scrollTo({ top: 0, behavior: 'instant' }); if ($('#joinH')) { $('#joinH').hidden = true; $('#joinL').hidden = true; }
    sent.hidden = false; $('h2', sent).focus(); rest();
  });
  again.addEventListener('click', async () => { say($('#againProblem'), ''); again.disabled = true; again.textContent = 'Sending…'; const problem = await post(); if (problem) { say($('#againProblem'), problem); again.disabled = false; again.textContent = 'Send it again'; } else rest(); });
  $('#other').addEventListener('click', () => { sent.hidden = true; f.hidden = false; f.closest('.join').classList.remove('is-sent'); if ($('#joinH')) { $('#joinH').hidden = false; $('#joinL').hidden = false; } f.email.value = ''; f.email.focus(); });
  $$('[required]', f).forEach(i => i.addEventListener('input', () => bad(i, false)));
});
