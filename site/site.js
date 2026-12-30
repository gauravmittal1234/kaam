/* Rolish public site: small, dependency-free. Nothing typed leaves the page, except what is sent
   with the early-access and the leave-the-list forms. Every page reads in full without this file. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
document.documentElement.classList.add('js');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* the menu on a phone is a full sheet; "Resources" closes when you leave it */
const nav = $('.nav'), menu = $('.menu'), more = $('.more');
const openMenu = on => { nav.classList.toggle('opened', on); menu.setAttribute('aria-expanded', on); document.documentElement.style.overflow = on ? 'hidden' : ''; };
menu.addEventListener('click', () => openMenu(!nav.classList.contains('opened')));
$('#links').addEventListener('click', e => { if (e.target.closest('a')) openMenu(false); });
matchMedia('(min-width: 901px)').addEventListener('change', () => openMenu(false));
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (nav.classList.contains('opened')) { openMenu(false); menu.focus(); } else if (more?.open) { more.open = false; $('summary', more).focus(); }
});
document.addEventListener('click', e => { if (more?.open && !more.contains(e.target) && innerWidth > 900) more.open = false; });

/* the sample page: a number shows its source. Without this file it is an ordinary link to it */
$$('.ref').forEach(a => {
  const to = $(a.getAttribute('href'));
  const show = on => { $$('.notes li, .ref').forEach(e => e.classList.remove('lit', 'on')); if (on) { to.classList.add('lit'); a.classList.add('on'); } };
  a.addEventListener('mouseenter', () => show(true)); a.addEventListener('focus', () => show(true));
  a.addEventListener('click', e => { e.preventDefault(); show(true); const r = to.getBoundingClientRect(); if (r.top < 80 || r.bottom > innerHeight) to.scrollIntoView({ block: 'center', behavior: still ? 'instant' : 'smooth' }); to.focus({ preventScroll: true }); });
});

/* the sample email. Without this file it is shown as already sent */
const mailer = $('#mailer');
if (mailer) {
  const go = $('#go'), said = $('#sent-said'), steps = $$('.after li', mailer); let timers = [];
  const reset = () => { timers.forEach(clearTimeout); timers = []; steps.forEach(s => s.classList.remove('on')); go.textContent = 'Send'; said.textContent = ''; mailer.classList.remove('sent'); };
  mailer.classList.add('armed');
  go.addEventListener('click', () => {
    if (go.textContent !== 'Send') return reset();
    go.textContent = 'Start again'; mailer.classList.add('sent');
    steps.forEach((s, i) => timers.push(setTimeout(() => s.classList.add('on'), still ? 0 : i * 700)));
    said.textContent = 'The sample email was sent, the page was opened, and the hiring manager replied: Can we talk on Thursday at 3?';
    if (innerWidth <= 900) $('.after', mailer).scrollIntoView({ block: 'nearest', behavior: still ? 'instant' : 'smooth' });
  });
}

/* hiring: the sentence writes the card a candidate sees. What pay is counted by follows the kind of work */
const say = $('#say');
if (say) {
  const paint = () => $$('[data-d]', say).forEach(f => { $(`[data-pv="${f.dataset.d}"]`).textContent = f.value[0].toUpperCase() + f.value.slice(1); });
  const pay = $('#pay'), rates = $$('option', pay);
  const follow = () => { const fit = rates.filter(o => o.dataset.for === $('[data-d=type]', say).value); if (!fit.includes(pay.selectedOptions[0])) { pay.replaceChildren(...fit); pay.selectedIndex = 0; } };
  say.addEventListener('input', () => { follow(); paint(); }); pay.replaceChildren(...rates.filter(o => o.dataset.for === $('[data-d=type]', say).value)); pay.selectedIndex = 0; paint();
}
$$('.stages button').forEach((b, _, all) => b.addEventListener('click', () => { all.forEach(o => o.setAttribute('aria-pressed', o === b)); $('#hears').textContent = b.dataset.say; }));

/* words to copy, on guides and tools */
$$('[data-copy]').forEach(b => {
  const label = b.textContent;
  b.addEventListener('click', async () => {
    const from = $(b.dataset.copy), text = from.value ?? from.innerText;
    try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } catch { getSelection().selectAllChildren(from); b.textContent = 'Selected. Press copy'; }
    setTimeout(() => { b.textContent = label; }, 2500);
  });
});

/* long pages: the part being read is marked in the contents. They start closed, so nothing moves on a phone; beside the words there is room, so they open */
const toc = $('.toc');
if (toc) {
  if (matchMedia('(min-width: 1001px)').matches) $('details', toc).open = true;
  const parts = $$('.prose h2'), marks = $$('a', toc), mark = () => { const i = Math.max(0, parts.findLastIndex(s => s.getBoundingClientRect().top < 200)); marks.forEach((a, k) => a.classList.toggle('at', k === i)); };
  addEventListener('scroll', mark, { passive: true }); mark();
}

/* early access form: the words follow who you are */
const form = $('#join');
if (form) {
  const as = new URLSearchParams(location.search).get('as');
  if (['hiring', 'insider'].includes(as)) { const r = $(`#as-${as}`); if (r) r.checked = true; }
  const T_ALL = { candidate: ['Get early access.', 'We are opening Rolish in small groups. Tell us who you are and we will write to you when your group opens.', [['Upload your resume', 'Check what Rolish read from it'], ['Say what you want', 'Role, place, company stage and minimum pay'], ['Pick a job and read your first pitch', 'Edit it, skip it or send it']]],
      hiring: ['Ask for hiring access.', 'Tell us where you work and we will write to you when hiring teams are let in. Posting is free during early access.', [['Check your work email', 'So candidates know you work there'], ['Post the role', 'Who you need, where, the work and the pay'], ['Read ideas and answer', 'Offer times, write back or move people on']]],
      insider: ['Become an insider.', 'Tell us where you work and we will write to you when insider sessions open.', [['Check your work email', 'So candidates know you work there'], ['Set your hours', 'You choose when you are free'], ['Talk to candidates', 'Once sessions open. Paid for your time, never for a referral']]] };
  const swap = () => { const v = form.as.value, T = T_ALL[v]; $('#roleL').textContent = v === 'hiring' ? 'Company' : v === 'insider' ? 'Where you work' : 'Role you want next'; $('#role').placeholder = v === 'candidate' ? 'Product Manager' : 'Company name';
    $('#joinH').textContent = T[0]; $('#joinL').textContent = T[1]; document.title = T[0].replace('.', '') + ' · Rolish'; $('#joinB span').textContent = { candidate: 'Join early access', hiring: 'Ask for hiring access', insider: 'Apply as an insider' }[v];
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
    $('#sentTo').textContent = f.email.value.trim(); const you = f.elements.name?.value.trim().split(/\s+/)[0].slice(0, 24); $('#sentName').textContent = you ? `, ${you}` : ''; f.closest('.join').classList.add('is-sent'); f.hidden = true; scrollTo({ top: 0, behavior: 'instant' }); if ($('#joinH')) { $('#joinH').hidden = true; $('#joinL').hidden = true; }
    sent.hidden = false; $('h2', sent).focus(); rest();
  });
  again.addEventListener('click', async () => { say($('#againProblem'), ''); again.disabled = true; again.textContent = 'Sending…'; const problem = await post(); if (problem) { say($('#againProblem'), problem); again.disabled = false; again.textContent = 'Send it again'; } else rest(); });
  $('#other').addEventListener('click', () => { sent.hidden = true; f.hidden = false; f.closest('.join').classList.remove('is-sent'); if ($('#joinH')) { $('#joinH').hidden = false; $('#joinL').hidden = false; } f.email.value = ''; f.email.focus(); });
  $$('[required]', f).forEach(i => i.addEventListener('input', () => bad(i, false)));
});

// A link to a source opens the part it stands in. Newer browsers do this by themselves.
const reveal = () => { const to = location.hash.length > 1 && document.getElementById(location.hash.slice(1)), part = to && to.closest('details:not([open])'); if (part) { part.open = true; to.scrollIntoView({ block: 'center' }); } };
addEventListener('hashchange', reveal); reveal();

/* a resume template, large. Without this file the picture is a link to the PDF, and it still is with Ctrl or a middle press */
const larges = $$('a[data-large]');
if (larges.length && window.HTMLDialogElement) {
  const box = document.createElement('dialog'); box.className = 'large'; box.setAttribute('aria-labelledby', 'large-n');
  box.innerHTML = '<div class="large-h"><h2 id="large-n" aria-live="polite"></h2><button class="btn line large-go" type="button">Back</button><button class="btn line large-go" type="button">Next</button><button class="btn line" type="button">Close</button></div><div class="large-p" tabindex="0" role="group" aria-label="The resume, large"><img alt=""></div><div class="large-i"></div>';
  document.body.append(box);
  const page = $('.large-p', box), img = $('img', box), info = $('.large-i', box), [back, next, shut] = $$('button', box);
  let now;
  const show = a => {
    now = a; const small = $('img', a), card = a.closest('li'), add = (name, words) => { const p = document.createElement('p'); p.className = name; p.textContent = words; info.append(p); };
    // The small picture stands until the large one is here.
    img.width = small.getAttribute('width'); img.height = small.getAttribute('height'); img.src = small.currentSrc || small.src;
    const large = new Image(); large.onload = () => { if (now === a) img.src = large.src; }; large.src = small.src.replace('.webp', '-large.webp');
    img.alt = small.alt.replace(/^Open (.*?),? large\.?/, 'A resume: $1.');
    $('h2', box).textContent = a.dataset.large; info.replaceChildren(); box.classList.toggle('is-one', !a.dataset.does);
    if (a.dataset.does) {
      add('large-d', a.dataset.does);
      info.append(...$$('.g-l,.g-i,.g-f', card).map(part => part.cloneNode(true)));
      if (a.dataset.pages > 1) add('large-c', `The PDF has ${a.dataset.pages} pages. This is the first.`);
    }
    page.scrollTop = 0;
  };
  // Through the ones the choice has left, in the order they stand.
  const step = by => { const some = larges.filter(a => a.offsetParent).sort((a, b) => a.compareDocumentPosition(b) & 4 ? -1 : 1); show(some[(some.indexOf(now) + by + some.length) % some.length]); };
  larges.forEach(a => a.addEventListener('click', e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    e.preventDefault(); document.documentElement.classList.add('held'); show(a); box.showModal();
  }));
  back.addEventListener('click', () => step(-1)); next.addEventListener('click', () => step(1)); shut.addEventListener('click', () => box.close());
  box.addEventListener('keydown', e => { if (now.dataset.does && !e.altKey && !e.metaKey && !e.ctrlKey) { if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); } });
  box.addEventListener('click', e => { if (e.target === box) box.close(); });
  box.addEventListener('close', () => { document.documentElement.classList.remove('held'); now?.focus(); });
}

/* a tool on a phone: its answer stands at the foot while the form is in view and the answer itself is not */
const tool = $('.tool'), result = tool && $('.tool-out .out[id]', tool);
if (result && window.IntersectionObserver) {
  const bar = document.createElement('a'), label = document.createElement('span'), value = document.createElement('b'), box = result.closest('.tool-out'), form = $('.tool-in', tool);
  box.id ||= 'answer'; bar.className = 'ans'; bar.href = `#${box.id}`; bar.append(label, value); document.body.append(bar);
  // Two answers side by side, as with two offers, are both said.
  const all = () => $$('.out', result.closest('.heads') ?? box).filter(o => o === result || (result.closest('.heads') && !o.closest('[hidden]') && o.textContent));
  const say = () => {
    const shown = all();
    label.textContent = shown.map(o => o.previousElementSibling?.textContent ?? 'Answer').join(' · ');
    value.textContent = shown.map(o => o.textContent).join(' · ');
  };
  new MutationObserver(say).observe(box, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['hidden'] }); say();
  const seen = new Map();
  const look = new IntersectionObserver(all => {
    all.forEach(e => seen.set(e.target, e));
    const out = seen.get(result);
    bar.classList.toggle('on', !!seen.get(form)?.isIntersecting && !out?.isIntersecting && out?.boundingClientRect.top > 0);
  }, { rootMargin: '0px 0px -72px 0px' });
  look.observe(form); look.observe(result);
}
