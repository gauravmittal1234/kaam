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
    if (phone.matches) { const w = box.width, y = card.b; d = `M${w - 70} ${y + 1}C${w - 20} ${y + 120} ${w * .5} ${y + 190} ${w * .3} ${y + 118}S${w * .32} ${y + 18} ${w * .5} ${y + 62}S${w * .68} ${y + 92} ${w * .8} ${y + 88}`; }
    else { const s = at(steps[1]), x = at($('.after', stage)).l - Math.min(86, box.width * .06), y = s.t + 14, g = x - card.r; d = `M${b.r + 1} ${b.y}C${card.r + g * .5} ${b.y + 40} ${card.r + g * 1.05} ${b.y - 30} ${card.r + g * .62} ${(b.y + y) / 2 + 10}S${card.r + g * .1} ${y - 90} ${x} ${y}`; }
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
      if (t > .6) { on(0); go.textContent = 'Sent'; }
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
  const paint = () => {
    const v = +floor.value; fill(floor); $('#floorV').textContent = lakh(v);
    const moving = cards.filter(c => (+c.dataset.hi < v) !== (c.parentNode === aside));
    if (!moving.length) return;
    const from = new Map(cards.map(c => [c, c.getBoundingClientRect()]));
    cards.forEach(c => (+c.dataset.hi < v ? aside : keep).append(c));
    $('#outN').textContent = aside.children.length;
    if (!still) cards.forEach(c => { const a = from.get(c), b = c.getBoundingClientRect(), y = a.top - b.top; if (y) c.animate([{ transform: `translateY(${y}px)`, zIndex: 1 }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.16,1,.3,1)' }); });
  };
  floor.addEventListener('input', paint); paint();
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
