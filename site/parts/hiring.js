/* The hiring page. Without it every idea, resume and row is on the page. $, $$ and still come from site.js */
(() => {
  const STAGES = [
    ['new', 'New', 'Your application is with the hiring team.'],
    ['short', 'Shortlisted', 'The hiring team shortlisted your application.'],
    ['talk', 'Interview', 'The hiring team would like to interview you. Pick a time that suits you.'],
    ['offer', 'Offer', 'You have an offer. See the pay and the terms, then accept, ask or decline.'],
    ['no', 'Not moving forward', 'The hiring team is not moving forward with your application.'],
  ];
  const turns = $$('.turn'), lanes = $('#lanes'), at = {}, notes = {};
  let now = turns[0].id;
  const put = document.createElement.bind(document);
  STAGES.forEach(([id, name]) => {
    const lane = put('section'), h = put('h3'), ul = put('ul');
    lane.className = `lane ${id}`; h.textContent = name; lane.append(h, ul); lanes.append(lane);
    lane.addEventListener('dragover', (e) => { e.preventDefault(); lane.classList.add('over'); });
    lane.addEventListener('dragleave', () => lane.classList.remove('over'));
    lane.addEventListener('drop', (e) => { e.preventDefault(); lane.classList.remove('over'); const who = e.dataTransfer.getData('text/plain'); if (notes[who]) { open(who); move(id); } });
  });
  const listOf = (id) => $(`.lane.${id} ul`, lanes);
  turns.forEach((t) => {
    const li = put('li'), b = put('button'), name = put('b'), idea = put('span');
    name.textContent = t.dataset.name; idea.textContent = $('.front h3', t).textContent; b.type = 'button'; b.className = 'note-b'; b.draggable = true; b.append(name, idea); li.append(b);
    b.addEventListener('click', () => { open(t.id); if (innerWidth <= 1000) t.scrollIntoView({ block: 'start', behavior: still ? 'instant' : 'smooth' }); });
    b.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.effectAllowed = 'move'; });
    notes[t.id] = li; at[t.id] = 'new'; listOf('new').append(li);
    $('.turn-b button', t).addEventListener('click', (e) => { const on = t.classList.toggle('over'); e.target.textContent = on ? 'Back to the idea' : 'Turn over for the resume'; });
  });
  const paint = () => {
    turns.forEach((t) => { t.classList.toggle('now', t.id === now); $('button', notes[t.id]).setAttribute('aria-pressed', t.id === now); });
    $$('#moves button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.to === at[now]));
    $('#hearsWho').textContent = `What ${$(`#${now}`).dataset.name.split(' ')[0]} reads`; $('#hears').textContent = STAGES.find(([id]) => id === at[now])[2];
  };
  function open(who) { now = who; paint(); }
  function move(to) {
    if (at[now] === to) return;
    // Every note goes from where it was to where it is, so the eye can follow.
    const were = Object.fromEntries(Object.entries(notes).map(([k, n]) => [k, n.getBoundingClientRect()]));
    at[now] = to; listOf(to).append(notes[now]);
    if (!still) Object.entries(notes).forEach(([k, n]) => { const a = were[k], b = n.getBoundingClientRect(); if (a.top !== b.top || a.left !== b.left) n.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.2,.8,.2,1)' }); });
    paint();
  }
  $$('#moves button').forEach((b) => b.addEventListener('click', () => move(b.dataset.to))); paint();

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
