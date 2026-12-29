/* The price page: which side is shown, and the least that covers a week. $, $$ come from site.js */
import { leastFor } from '../../logic/plans.mjs';
import { rupees } from '../../logic/money.mjs';
const PLANS = /*PLANS*/null;
const buttons = $$('.p-who button'), sides = $$('.p-side');
const show = (id) => {
  buttons.forEach((b) => b.setAttribute('aria-pressed', b.dataset.to === id));
  sides.forEach((s) => s.toggleAttribute('data-off', s.dataset.id !== id));
};
buttons.forEach((b) => b.addEventListener('click', () => { show(b.dataset.to); history.replaceState(null, '', `#${b.dataset.to}`); }));
const asked = () => { const id = location.hash.slice(1); if (sides.some((s) => s.dataset.id === id)) show(id); };
addEventListener('hashchange', asked); asked();

const make = (tag, c, words = '') => Object.assign(document.createElement(tag), { className: c, textContent: words });
$$('.p-need').forEach((box) => {
  const plan = PLANS[box.dataset.side], bars = $$('[data-need]', box), span = $('[data-weeks]', box);
  const named = (f, n) => `${n} ${n === 1 ? f.one : f.many}`;
  const draw = () => {
    const need = Object.fromEntries(bars.map((b) => [b.dataset.need, +b.value])), weeks = +span.value;
    [...bars, span].forEach((b) => { b.previousElementSibling.textContent = b.value; });
    const best = leastFor(plan, need, weeks), n = best.passes.length, first = best.passes[0], used = best.parts.filter((p) => p.total);
    $('.p-ans-t', box).textContent = best.short ? 'More than one pass holds' : !n ? 'Free is enough' : `${n > 1 ? `Two ${first.name}es` : first.name}, ${rupees(best.price)}`;
    const gone = best.parts.filter((p) => p.none).map((p) => named(plan.features.find((f) => f.key === p.key), p.none));
    $('.p-ans-p', box).textContent = !used.length ? 'You pay nothing, and what is free each month stays there.'
      : best.short ? `Even with the ${first.name}, this leaves you short of ${gone.join(' and ')}. Fewer, better ones may do more for you.`
      : !n ? 'You pay nothing. A pass would not give you anything you need here.'
      : `Free runs out first. ${n > 1 ? 'Take the second only when the first has ended.' : 'Take the pass then, not before.'} Nothing renews.`;
    const main = best.parts[0];
    const tall = Math.max(...main.weeks.map((week) => week.length), 1), wks = $('.p-wks', box);
    wks.style.setProperty('--n', weeks); wks.style.setProperty('--h', `${Math.min(40, Math.floor(170 / tall) - 4)}px`);
    wks.replaceChildren(...main.weeks.map((week, w) => { const d = make('div', ''); d.append(make('span', '', w + 1)); d.append(...week.map((x) => make('i', { free: 'p-fr', pass: 'p-pa', none: 'p-no' }[x]))); return d; }));
    $('.p-parts', box).replaceChildren(...best.parts.filter((p) => p.key in need).map((p) => {
      const li = make('li', ''), f = plan.features.find((x) => x.key === p.key);
      li.append(make('b', '', named(f, p.total)), make('span', '', [p.free && `${p.free} free`, p.pass && `${p.pass} from the pass`, p.none && `${p.none} short`].filter(Boolean).join(', ') || 'None needed')); return li;
    }));
  };
  [...bars, span].forEach((b) => b.addEventListener('input', draw)); draw();
});
