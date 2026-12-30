/* The hiring page. Without it every idea, resume and row is on the page. $, $$ and still come from site.js */
(() => {
  // What the team decides, what stands beside the name after it, and what the app then tells the person.
  const STAGES = {
    new: ['New', 'Your application is with the hiring team.'],
    short: ['Shortlisted', 'The hiring team shortlisted your application.'],
    talk: ['Interview', 'The hiring team would like to interview you. Pick a time that suits you.'],
    offer: ['Offer', 'You have an offer. See the pay and the terms, then accept, ask or decline.'],
    no: ['Closed', 'The hiring team is not moving forward with your application.'],
  };
  const turns = $$('.turn'), at = {}, notes = {}, put = document.createElement.bind(document), next = $('#nextP');
  const first = (id) => $(`#${id}`).dataset.name.split(' ')[0];
  let now = turns[0].id;
  turns.forEach((t) => {
    const li = put('li'), b = put('button'), face = put('i'), name = put('b'), idea = put('span'), state = put('em');
    face.textContent = t.dataset.name.split(' ').map((w) => w[0]).join(''); name.textContent = t.dataset.name; idea.textContent = $('.front h3', t).textContent;
    face.setAttribute('aria-hidden', 'true'); b.type = 'button'; b.append(face, name, state, idea); li.append(b); $('#who').append(li);
    b.addEventListener('click', () => open(t.id)); notes[t.id] = b; at[t.id] = 'new';
    $('.turn-b button', t).addEventListener('click', () => { t.classList.toggle('over'); paint(); });
  });
  const waiting = () => turns.map((t) => t.id).filter((id) => at[id] === 'new');
  function paint() {
    turns.forEach((t) => {
      const b = notes[t.id]; t.classList.toggle('now', t.id === now);
      b.setAttribute('aria-pressed', t.id === now); b.dataset.at = at[t.id]; $('em', b).textContent = STAGES[at[t.id]][0];
      $('.turn-b button', t).textContent = t.classList.contains('over') ? 'Back to the idea' : 'Turn over for the resume';
    });
    const left = waiting(), done = at[now] !== 'new', after = left[0];
    $('#readH').textContent = $(`#${now}`).classList.contains('over') ? 'Then the resume' : 'Read the idea';
    $$('#moves button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.to === at[now]));
    $('#hearsWho').textContent = done ? `${first(now)} now reads` : `${first(now)} reads this until you decide`; $('#hears').textContent = STAGES[at[now]][1];
    $('.hears').classList.toggle('on', done);
    next.hidden = !done || !after; if (after) next.textContent = `Next: ${first(after)}’s idea`;
    $('#tallyP').textContent = left.length ? `${turns.length - left.length} of ${turns.length} answered` : 'All four have an answer. Nobody is left waiting.';
  }
  function open(who) { now = who; paint(); }
  next.addEventListener('click', () => { open(waiting()[0]); notes[now].focus({ preventScroll: true }); if (innerWidth <= 1000) $('.reader').scrollIntoView({ block: 'start', behavior: still ? 'instant' : 'smooth' }); });
  $$('#moves button').forEach((b) => b.addEventListener('click', () => { at[now] = b.dataset.to; paint(); })); paint();

  /* two side by side; choosing a third lets the first go */
  const picks = $$('#picks button'); let two = ['ishita', 'rhea'];
  const show = () => { picks.forEach((b) => b.setAttribute('aria-pressed', two.includes(b.dataset.who))); $$('#cmp [data-who]').forEach((c) => { c.hidden = !two.includes(c.dataset.who); }); };
  picks.forEach((b) => b.addEventListener('click', () => { if (!two.includes(b.dataset.who)) { two = [two[1], b.dataset.who]; show(); } })); show();
  $$('.marks').forEach((m) => $$('button', m).forEach((b, i, all) => b.addEventListener('click', () => all.forEach((o, k) => { o.classList.toggle('in', k <= i); o.setAttribute('aria-pressed', k === i); }))));

  $('#askF').addEventListener('change', () => $('#asks').replaceChildren(...$$('#askF input:checked').map((i) => Object.assign(put('li'), { textContent: i.value }))));

  /* a name appears only when both have said yes */
  const go = $('#foundGo'), say = $('#foundSay'); let step = 0;
  go.addEventListener('click', () => {
    if (step === 1) return;
    if (step === 2) { step = 0; $('#foundHid').hidden = false; $('#foundName').hidden = true; go.textContent = 'Ask to talk'; say.textContent = 'The name is hidden. So is where this person works now.'; return; }
    step = 1; go.textContent = 'Asked'; go.setAttribute('aria-busy', 'true'); say.textContent = 'Your company and the role were shown to them. Waiting for a yes or a no.';
    setTimeout(() => { step = 2; go.removeAttribute('aria-busy'); go.textContent = 'Start again'; $('#foundHid').hidden = true; $('#foundName').hidden = false; say.textContent = 'They said yes. Now you both see a name.'; }, still ? 600 : 1500);
  });
})();
