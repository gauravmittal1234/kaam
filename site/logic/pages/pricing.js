/* The price page: which side is shown, and the least that covers a week. $, $$ come from site.js */
import { leastFor } from '../../logic/plans.mjs';
import { rupees } from '../../logic/money.mjs';
const PLANS = /*PLANS*/null;
const buttons = $$('.p-who button'), sides = $$('.p-side');
const show = (id) => {
  buttons.forEach((b) => b.setAttribute('aria-pressed', b.dataset.to === id));
  $('.px').dataset.side = id;
  sides.forEach((s) => s.toggleAttribute('data-off', s.dataset.id !== id));
};
buttons.forEach((b) => b.addEventListener('click', () => { show(b.dataset.to); history.replaceState(null, '', `#${b.dataset.to}`); }));
const asked = () => { const id = location.hash.slice(1); if (sides.some((s) => s.dataset.id === id)) show(id); };
addEventListener('hashchange', asked); asked();

// A phone shows one plan at a time.
$$('.px-plans').forEach((box) => {
  const tabs = $$('.px-tabs button', box), cards = $$('.px-c', box);
  const pick = (i) => { tabs.forEach((b) => b.setAttribute('aria-pressed', b.dataset.plan === i)); cards.forEach((c) => c.toggleAttribute('data-now', c.dataset.i === i)); };
  tabs.forEach((b) => b.addEventListener('click', () => pick(b.dataset.plan))); if (tabs.length) pick('0');
});
const make = (tag, c, words = '') => Object.assign(document.createElement(tag), { className: c, textContent: words });
if (PLANS) $$('.px-need').forEach((box) => {
  const plan = PLANS[box.dataset.side], bars = $$('[data-need]', box), span = $('[data-weeks]', box);
  const named = (f, n) => `${n} ${n === 1 ? f.one : f.many}`;
  const draw = () => {
    const need = Object.fromEntries(bars.map((b) => [b.dataset.need, +b.value])), weeks = +span.value;
    [...bars, span].forEach((b) => { b.previousElementSibling.textContent = b.value; b.style.setProperty('--f', (b.value - b.min) / (b.max - b.min)); });
    const best = leastFor(plan, need, weeks), n = best.passes.length, first = best.passes[0] && { name: best.passes[0].name.replace('-', '-\u2060') };
    $('.px-r', box).classList.toggle('is-pass', n > 0 && !best.short);
    $('.px-a', box).textContent = best.short ? 'More than a pass holds' : !n ? 'The free plan' : `${n > 1 ? `Two ${first.name}es` : `The ${first.name}`}, ${rupees(best.price)}`;
    const gone = best.parts.filter((p) => p.none).map((p) => named(plan.features.find((f) => f.key === p.key), p.none));
    $('.px-ap', box).textContent = best.short ? `You would be short of ${gone.join(' and ')}. Fewer, better ones may do more for you.`
      : !n ? 'You pay nothing, and a pass would add nothing you need here.'
      : n > 1 ? `Start the first in week ${best.starts[0]} and the second in week ${best.starts[1]}. Nothing renews.` : `Start it in week ${best.starts[0]}, when something free runs out. Nothing renews.`;
    $('.px-parts', box).replaceChildren(...best.parts.filter((p) => p.key in need && p.total).map((p) => {
      const li = make('li', ''), f = plan.features.find((x) => x.key === p.key), meter = make('i', 'px-bar');
      for (const [k, c] of [['free', ''], ['pass', 'px-x'], ['none', 'px-no']]) if (p[k]) { const part = make('u', c); part.style.setProperty('flex-grow', p[k]); meter.append(part); }
      li.append(make('b', '', named(f, p.total)), make('span', '', [p.free && `${p.free} free`, p.pass && `${p.pass} from the pass`, p.none && `${p.none} short`].filter(Boolean).join(', ')), meter); return li;
    }));
  };
  [...bars, span].forEach((b) => b.addEventListener('input', draw)); draw();
});
/* A week of five days. Each day has a place for everything the limits allow, and fills evenly */
if ($('#days')) {
  const KINDS = [['p', 'd-pi', 10], ['i', 'd-in', 5], ['r', 'd-re', 10]], bins = $$('#days .day-b'), say = $('#weekSay');
  bins.forEach((bin) => KINDS.forEach(([, c, max]) => { for (let i = 0; i < max; i++) bin.append(Object.assign(document.createElement('i'), { className: c })); }));
  const show = () => {
    const n = {}, on = (k, d) => Math.floor(n[k] / 5) + (d < n[k] % 5 ? 1 : 0);
    KINDS.forEach(([k, c, max]) => {
      n[k] = +$(`#w-${k}`).value; $(`#n-${k}`).textContent = n[k];
      bins.forEach((bin, d) => $$(`.${c}`, bin).forEach((e, i) => e.classList.toggle('on', i >= max - on(k, d))));
    });
    // Monday always holds the most: what does not divide by five goes to the first days.
    say.replaceChildren(Object.assign(document.createElement('b'), { textContent: 'Your busiest day: ' }), `${on('p', 0)} of 10 drafts, ${on('i', 0)} of 5 preparations, ${on('p', 0) + on('r', 0)} of 20 emails. ${n.p > 25 ? 'It fits, though a few good ideas may do more for you than many quick ones.' : 'It fits, with room to think.'}`);
  };
  KINDS.forEach(([k]) => $(`#w-${k}`).addEventListener('input', show)); show();
}
