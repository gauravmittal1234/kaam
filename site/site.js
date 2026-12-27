/* Rolish public site: small, dependency-free interactions. Nothing typed leaves the page,
   except what is sent with the early-access and the leave-the-list forms. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const L = n => '₹' + (Math.round(n * 10) / 10) + ' L';

/* mobile menu */
const menu = $('.menu'), links = $('.links');
if (menu) menu.addEventListener('click', () => { const o = links.classList.toggle('open'); menu.setAttribute('aria-expanded', o); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && links.classList.contains('open')) { links.classList.remove('open'); menu.setAttribute('aria-expanded', false); menu.focus(); } });

/* hero: send the sample pitch and watch it move */
const send = $('#send');
if (send) {
  const foot = $('#sendfoot'), meter = $$('#track .meter i'), label = $('#tracklabel'), idle = foot.innerHTML;
  const STEPS = ['Sent', 'Sent · page viewed once', 'Replied'], AT = [0, 0, 1];
  const setMeter = n => { const at = n < 0 ? -1 : AT[n]; meter.forEach((m, i) => m.className = i < at ? 'on' : i === at ? 'now' : ''); label.textContent = n < 0 ? 'Press send to follow it' : STEPS[n]; };
  let run = 0;
  const play = () => {
    const id = ++run, ch = ['Email sent', 'Case study page live', 'LinkedIn message ready']; let i = 0;
    const paint = () => foot.innerHTML = `<div class="sendp" role="status">${ch.map((c, k) => `<span class="${k < i ? 'ok' : k === i ? 'go' : ''}"><i></i>${c}</span>`).join('')}</div>`;
    const tick = () => { if (id !== run) return; paint(); if (i++ < ch.length) return setTimeout(tick, 520);
      setMeter(0); setTimeout(() => id === run && setMeter(1), 900); setTimeout(() => { if (id !== run) return; setMeter(2); $('#reply').hidden = false;
        foot.innerHTML = `<span class="chip g">Email sent to Priya Nair</span><span class="sp"></span><button class="ubtn" id="again">Replay</button>`;
        $('#again').addEventListener('click', () => { run++; $('#reply').hidden = true; setMeter(-1); foot.innerHTML = idle; $('#send').addEventListener('click', play); $('#send').focus(); }); $('#again').focus({ preventScroll: true }); }, 1900); };
    tick();
  };
  send.addEventListener('click', play);
}

/* matches: the pay floor filters the list as you drag */
const floor = $('#floor');
if (floor) {
  const paint = () => { const v = +floor.value; let n = 0; $$('#matches .urow').forEach(r => { const on = +r.dataset.hi >= v; r.classList.toggle('out', !on); n += on; }); $('#floorV').textContent = L(v); $('#matchN').textContent = n + ' for you'; const out = $$('#matches .out').length; $('#outN').textContent = out ? `${out} outside your preferences. Set aside, not hidden.` : 'Only you ever see your minimum.'; };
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

/* offer: drag the ask, see first-year cash */
const ask = $('#ask');
if (ask) {
  const paint = () => { const f = +ask.value, cash = f * 1.1 + 2; $('#askV').textContent = L(f); $('#cash').textContent = L(cash); $('#delta').textContent = '+' + L(cash - 39.6); $('#counter').textContent = `I would like to ask for fixed pay of ${L(f)} and a joining bonus of ₹2 L to cover my notice buy-out.`; $('#askNote').hidden = f <= 44; };
  ask.addEventListener('input', paint); paint();
}

/* hiring: the role sentence writes the preview */
const say = $('#say');
if (say) {
  const paint = () => $$('[data-d]', say).forEach(f => { const t = $(`[data-pv="${f.dataset.d}"]`); if (t) t.textContent = f.value.trim() ? f.value[0].toUpperCase() + f.value.slice(1) : '–'; });
  say.addEventListener('input', paint); paint();
}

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
    $$('#steps .urow').forEach((r, i) => { $('b', r).textContent = T[2][i][0]; $('.bd span', r).textContent = T[2][i][1]; }); };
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
