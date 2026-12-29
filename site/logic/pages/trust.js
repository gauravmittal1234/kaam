/* The map of what happens to each thing. Everything it says stands again, in full, further down the page */
(() => {
  const map = $('#map'), svg = $('svg', map), node = (k) => $(`[data-n="${k}"]`, map), things = $$('.things button'), words = $$('.node span', map).map((s) => [s, s.textContent]);
  let now = things[0];
  const line = (from, to, cls, i) => {
    const r = map.getBoundingClientRect(), a = node(from).getBoundingClientRect(), b = node(to).getBoundingClientRect(), on = a.left < b.left;
    const x1 = (on ? a.right : a.left) - r.left, x2 = (on ? b.left : b.right) - r.left, y = (n) => n.top + n.height / 2 - r.top, y1 = y(a), y2 = y(b), m = (x1 + x2) / 2;
    return `<path class="${cls}" data-i="${i}" d="M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}"/>${cls === 'lit' ? `<circle cx="${x2}" cy="${y2}" r="6"/>` : ''}`;
  };
  const draw = (isNew) => {
    const way = now.dataset.way.split(' ').map((w) => w.split('>')), shut = now.dataset.shut.split(' ').filter(Boolean), said = JSON.parse(now.dataset.said);
    const used = new Set(way.flat()), rest = ['company', 'claude', 'google', 'hunter', 'resend'];
    svg.innerHTML = line('you', 'us', 'off', 0) + rest.map((k) => line('us', k, 'off', 0)).join('') + way.map(([a, b], i) => line(a, b, 'lit', i)).join('');
    $$('.lit', svg).forEach((p) => { p.style.setProperty('--len', p.getTotalLength()); p.style.setProperty('--d', isNew && !still ? `${p.dataset.i * .35}s` : '0s'); if (!isNew) p.style.animation = 'none'; });
    words.forEach(([s, was]) => { const n = s.closest('.node'), k = n.dataset.n; n.classList.toggle('at', used.has(k)); n.classList.toggle('shut', shut.includes(k)); s.textContent = said[k] ?? (shut.includes(k) ? 'Never gets it' : was); });
  };
  const choose = (b) => { now = b; things.forEach((t) => t.setAttribute('aria-pressed', t === b)); $('#mapH').textContent = b.dataset.head; $('#mapP').textContent = b.dataset.words; draw(true); };
  things.forEach((b) => b.addEventListener('click', () => choose(b))); choose(now);
  new ResizeObserver(() => draw(false)).observe(map); document.fonts?.ready.then(() => draw(false));
})();
