(() => {
// What a search needs, week by week, and the least that covers it. The counts and prices come from
// app/src/modules/plans/plans.ts through ../plans.py. Free ones are used first, and start again every
// four weeks. A pass starts in the week something runs short, and runs for its whole weeks.
function drawWeeks(features, need, weeks, passes) {
  const out = Object.fromEntries(features.map((f) => [f.key, []])), free = {}, waiting = [...passes], running = [], starts = [];
  for (let week = 0; week < weeks; week++) {
    if (week % 4 === 0) for (const f of features) free[f.key] = f.free;
    for (const f of features) out[f.key].push(Array.from({ length: need[f.key] ?? 0 }, () => {
      if (free[f.key] > 0) { free[f.key]--; return 'free'; }
      let pass = running.find((p) => week < p.until && p.left[f.key] > 0);
      if (!pass && waiting.length) {
        const p = waiting.shift(); starts.push(week + 1);
        running.push(pass = { until: week + Math.floor(p.days / 7), left: { ...p.extras } });
      }
      if (!pass || !(pass.left[f.key] > 0)) return 'none';
      pass.left[f.key]--; return 'pass';
    }));
  }
  return { drawn: out, starts };
}

/** Nothing, one short pass, two short ones in turn, or the long one: the cheapest that leaves nothing short. */
function leastFor({ features, plans }, need, weeks) {
  const [short, long] = plans;
  const tries = [[], [short], [short, short], [long]].map((passes) => ({ passes, price: passes.reduce((n, p) => n + p.price, 0) })).sort((a, b) => a.price - b.price);
  let last;
  for (const { passes, price } of tries) {
    const { drawn, starts } = drawWeeks(features, need, weeks, passes);
    const parts = features.map((f) => {
      const all = drawn[f.key].flat(), n = (kind) => all.filter((x) => x === kind).length;
      return { key: f.key, total: all.length, free: n('free'), pass: n('pass'), none: n('none'), weeks: drawn[f.key] };
    });
    last = { passes, price, parts, starts, short: parts.some((p) => p.none > 0) };
    if (!last.short) return last;
  }
  return last;
}
// Rupees the Indian way: 12,34,567. Shared by the pages and by the build.
function groupIndian(n) {
  const whole = Math.round(Math.abs(n)).toString();
  const last = whole.slice(-3);
  const rest = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return (Math.round(n) < 0 ? '-' : '') + (rest ? rest + ',' : '') + last;
}
function rupees(n) {
  const text = groupIndian(n);
  return text.startsWith('-') ? '-₹' + text.slice(1) : '₹' + text;
}
/** "₹12 lakh", "₹1.5 crore": the way people say it. */
function inWords(n) {
  const tidy = (x) => String(Math.round(x * 100) / 100);
  if (n >= 1e7) return `₹${tidy(n / 1e7)} crore`;
  if (n >= 1e5) return `₹${tidy(n / 1e5)} lakh`;
  return rupees(n);
}
/** Reads what a person types: "12,00,000", "₹ 12 lakh", "12.5L", "1.2 cr", "80k". Null when it is not an amount. */
function readRupees(text) {
  const m = String(text ?? '').trim().toLowerCase().replace(/[₹,\s]|rs\.?|inr/g, '')
    .match(/^(\d+(?:\.\d+)?|\.\d+)(lakhs?|lacs?|lpa|l|crores?|cr|k|thousand)?$/);
  if (!m) return null;
  const unit = m[2] || '';
  const times = unit.startsWith('l') ? 1e5 : unit.startsWith('c') ? 1e7 : unit ? 1e3 : 1;
  return Math.round(Number(m[1]) * times);
}
/* The price page: which side is shown, and the least that covers a week. $, $$ come from site.js */
const PLANS = {"candidate":{"features":[{"key":"pitch","audience":"candidate","label":"Pitches","one":"pitch","many":"pitches","about":"An idea page, an email and a resume for one job","free":5},{"key":"prep","audience":"candidate","label":"Interview preparations","one":"preparation","many":"preparations","about":"The company, likely questions and your own answers","free":2},{"key":"practice_answer","audience":"candidate","label":"Practice answers","one":"practice answer","many":"practice answers","about":"Answer aloud or in writing, and hear what to change","free":20},{"key":"linkedin_rewrite","audience":"candidate","label":"LinkedIn rewrites","one":"LinkedIn rewrite","many":"LinkedIn rewrites","about":"Headline, about and job lines from your own facts","free":1}],"plans":[{"key":"candidate-30","audience":"candidate","name":"30-day pass","days":30,"price":999,"extras":{"pitch":12,"prep":5,"practice_answer":40,"linkedin_rewrite":4}},{"key":"candidate-90","audience":"candidate","name":"90-day pass","days":90,"price":2499,"extras":{"pitch":33,"prep":14,"practice_answer":110,"linkedin_rewrite":11}}]},"hiring":{"features":[{"key":"role_post","audience":"hiring","label":"New roles","one":"new role","many":"new roles","about":"Posted on Rolish and matched to people it fits","free":5},{"key":"people_invite","audience":"hiring","label":"Invitations","one":"invitation","many":"invitations","about":"Ask somebody who chose to be found if they want to talk","free":10},{"key":"scorecard_role","audience":"hiring","label":"Roles with a scorecard","one":"role with a scorecard","many":"roles with a scorecard","about":"One shared scorecard, and candidates side by side","free":2}],"plans":[{"key":"hiring-30","audience":"hiring","name":"30-day team pass","days":30,"price":2999,"extras":{"role_post":15,"people_invite":60,"scorecard_role":15}},{"key":"hiring-90","audience":"hiring","name":"90-day team pass","days":90,"price":7499,"extras":{"role_post":45,"people_invite":200,"scorecard_role":45}}]}};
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
    $('.px-a', box).textContent = best.short ? 'This is more than a pass holds' : !n ? 'Free is enough'
      : n > 1 ? `Take two ${first.name}es, ${rupees(best.price)}, in weeks ${best.starts.join(' and ')}` : `Take the ${first.name}, ${rupees(best.price)}, in week ${best.starts[0]}`;
    const gone = best.parts.filter((p) => p.none).map((p) => named(plan.features.find((f) => f.key === p.key), p.none));
    $('.px-ap', box).textContent = !best.parts.some((p) => p.total) ? 'You pay nothing.'
      : best.short ? `Even the ${first.name} leaves you short of ${gone.join(' and ')}. Fewer, better ones may do more for you.`
      : !n ? 'You pay nothing. A pass would add nothing you need here.'
      : `${n > 1 ? 'That is the first week when something free runs out, and again after the first pass has ended.' : 'That is the first week when something free runs out.'} Nothing renews.`;
    const main = best.parts[0], grid = $('.px-w', box), tall = Math.max(...main.weeks.map((w) => w.length), 4);
    grid.style.setProperty('--n', weeks); grid.style.setProperty('--h', `${Math.floor(210 / tall) - 4}px`);
    grid.replaceChildren(...main.weeks.map((week, w) => { const d = make('div', ''); d.append(make('span', '', w + 1), ...week.map((x) => make('i', { free: '', pass: 'px-x', none: 'px-no' }[x]))); return d; }));
    $('.px-kn', box).hidden = !main.none;
    $('.px-parts', box).replaceChildren(...best.parts.filter((p) => p.key in need).map((p) => {
      const li = make('li', ''), f = plan.features.find((x) => x.key === p.key);
      li.append(make('b', '', named(f, p.total)), make('span', '', [p.free && `${p.free} free`, p.pass && `${p.pass} from the pass`, p.none && `${p.none} short`].filter(Boolean).join(', ') || 'None needed')); return li;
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
})();
