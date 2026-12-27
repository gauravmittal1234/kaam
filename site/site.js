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

/* send the sample pitch and watch it arrive. Without this script it is shown as already sent */
const stage = $('#stage');
if (stage) {
  const answer = $('.reply .ui', stage), words = answer.textContent, go = $('#go'), said = $('#sendSaid'), steps = $$('.after li', stage), wait = ms => new Promise(r => setTimeout(r, still ? 0 : ms));
  const arm = () => { stage.classList.add('armed'); stage.classList.remove('fly'); steps.forEach(s => s.classList.remove('on')); answer.textContent = 'Their answer lands here, and Rolish tells you.'; go.textContent = 'Send email'; said.textContent = ''; };
  arm();
  /* each step wakes by itself: the rest stay as they were before sending */
  const wake = i => { steps[i].classList.add('on'); };
  go.addEventListener('click', async () => {
    if (go.getAttribute('aria-disabled') === 'true') return;
    if (!stage.classList.contains('armed')) return arm();
    go.setAttribute('aria-disabled', true); go.textContent = 'Sending…';
    stage.classList.add('fly');
    await wait(1450); wake(0); go.textContent = 'Sent';
    await wait(1000); wake(1);
    await wait(1200); answer.textContent = words; wake(2);
    stage.classList.remove('armed', 'fly'); go.removeAttribute('aria-disabled'); go.textContent = 'Start again';
    said.textContent = 'The sample email was sent, the page was opened, and Priya replied: Can we talk on Thursday at 3?';
  });
}

/* matches: a role shows its reasons, and the minimum sets roles aside */
const floor = $('#floor');
if (floor) {
  const roles = $$('.role'), show = (r, on) => { r.classList.toggle('open', on); $('button', r).setAttribute('aria-expanded', on); };
  roles.forEach((r, i) => { show(r, i === 0); $('button', r).addEventListener('click', () => { const on = !r.classList.contains('open'); roles.forEach(o => show(o, o === r && on)); }); });
  const paint = () => { const v = +floor.value; fill(floor); let out = 0; roles.forEach(r => { const is = +r.dataset.hi < v; r.classList.toggle('out', is); out += is; }); $('#floorV').textContent = lakh(v); $('#outN').textContent = out ? `${out} below it. Set aside, not hidden.` : 'Only you ever see this number.'; };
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

/* the pace: the same sums as the app, on the same published averages (app/src/modules/funnel/rates.ts) */
const pace = $('#pace');
if (pace) {
  const paint = () => {
    fill(pace); const month = pace.value * 52 / 12, talks = month * .036, months = 1 / (talks * .073);
    const n = Math.max(1, Math.round(talks)), wait = Math.max(1, Math.round(months));
    $('#planV').textContent = `${n} a month`;
    $('#planS').textContent = `likely interview${n === 1 ? '' : 's'}, at ${pace.value} applications a week. An offer in about ${wait} month${wait === 1 ? '' : 's'}.`;
  };
  pace.addEventListener('input', paint); paint();
}

/* the offer: the ask writes the message */
const ask = $('#ask');
if (ask) {
  const paint = () => { fill(ask); const f = +ask.value; $('#askV').textContent = lakh(f); $('#askS').textContent = f > 44 ? 'fixed. Above what similar open roles state, ₹37 to 44 lakh.' : f === 36 ? 'fixed, as offered. Similar roles state ₹37 to 44 lakh.' : 'fixed, against ₹36 lakh offered. Similar roles state ₹37 to 44 lakh.'; $('#counter').textContent = `“I would like to ask for ${f === 36 ? '' : `fixed pay of ${lakh(f)} and `}a joining bonus of ₹2 lakh to cover my notice buy-out.”`; };
  ask.addEventListener('input', paint); paint();
}

/* hiring: the role sentence writes the post; a stage writes what the candidate reads */
const say = $('#say');
if (say) {
  const paint = () => $$('[data-d]', say).forEach(f => { const t = $(`[data-pv="${f.dataset.d}"]`), v = f.value.trim(); if (t) t.textContent = v ? v[0].toUpperCase() + v.slice(1) : 'Not said yet'; });
  say.addEventListener('input', paint); paint();
}
const stages = $$('.stages button');
stages.forEach(b => b.addEventListener('click', () => { stages.forEach(o => o.setAttribute('aria-pressed', o === b)); $('#hears').textContent = `“${b.dataset.say}”`; }));

/* early access form: the words follow who you are */
const form = $('#join');
if (form) {
  const as = new URLSearchParams(location.search).get('as');
  if (['hiring', 'insider'].includes(as)) { const r = $(`#as-${as}`); if (r) r.checked = true; }
  const T_ALL = { candidate: ['Get early access.', 'We are opening Rolish in small groups. Tell us who you are and we will write to you when your group opens.', [['Upload your resume', 'Check what Rolish read from it'], ['Say what you want', 'Role, place, company stage and minimum pay'], ['Pick a role and read your first pitch', 'Edit it, skip it or send it']]],
      hiring: ['Post your first role.', 'Tell us where you work and we will write to you when hiring teams are let in. Posting is free during early access.', [['Check your work email', 'So candidates know you work there'], ['Post the role', 'Who you need, where, the work and the pay'], ['Read ideas and answer', 'Offer times, write back or move people on']]],
      insider: ['Become an insider.', 'Tell us where you work and we will write to you when insider sessions open.', [['Check your work email', 'So candidates know you work there'], ['Set your hours', 'You choose when you are free'], ['Talk to candidates', 'Once sessions open. Paid for your time, never for a referral']]] };
  const swap = () => { const v = form.as.value, T = T_ALL[v]; $('#roleL').textContent = v === 'hiring' ? 'Company' : v === 'insider' ? 'Where you work' : 'Role you want next'; $('#role').placeholder = v === 'candidate' ? 'Product Manager' : 'Lumen Pay';
    $('#joinH').textContent = T[0]; $('#joinL').textContent = T[1]; document.title = T[0].replace('.', '') + ' · Rolish'; $('#joinB span').textContent = { candidate: 'Join early access', hiring: 'Request hiring access', insider: 'Apply as an insider' }[v];
    $$('#steps li').forEach((r, i) => { $('b', r).textContent = T[2][i][0]; $('span', r).textContent = T[2][i][1]; }); };
  $$('input[name=as]', form).forEach(r => r.addEventListener('change', swap)); swap();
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
    $('#sentTo').textContent = f.email.value.trim(); f.hidden = true; if ($('#joinH')) { $('#joinH').hidden = true; $('#joinL').hidden = true; }
    sent.hidden = false; $('h2', sent).focus(); rest();
  });
  again.addEventListener('click', async () => { say($('#againProblem'), ''); again.disabled = true; again.textContent = 'Sending…'; const problem = await post(); if (problem) { say($('#againProblem'), problem); again.disabled = false; again.textContent = 'Send it again'; } else rest(); });
  $('#other').addEventListener('click', () => { sent.hidden = true; f.hidden = false; if ($('#joinH')) { $('#joinH').hidden = false; $('#joinL').hidden = false; } f.email.value = ''; f.email.focus(); });
  $$('[required]', f).forEach(i => i.addEventListener('input', () => bad(i, false)));
});
