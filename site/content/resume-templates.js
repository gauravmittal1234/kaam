import { firstOnes } from '../logic/more.mjs';
import { askedFor, sayShown, suited } from '../logic/templates.mjs';

// The style sheet hides what does not suit, with or without this script. This adds the order and the count.
const list = document.getElementById('templates'), shown = document.getElementById('shown'), choices = [...document.querySelectorAll('.g-c input')];
const cards = new Map([...list.children].map((li) => [li.dataset.id, li])), all = [...cards.keys()];
const best = JSON.parse(list.dataset.best);

// On a phone each one takes most of a screen.
const more = matchMedia('(max-width: 700px)').matches ? firstOnes(list, 6, (n) => `Show all ${n} types`) : null;

const show = () => {
  const some = suited(all, best, choices.find((c) => c.checked)?.value);
  list.append(...[...some, ...all.filter((id) => !some.includes(id))].map((id) => cards.get(id)));
  shown.textContent = sayShown(some.length, all.length);
  more?.(some.map((id) => cards.get(id)));
};
document.querySelector('.g-c').addEventListener('change', show);
// A link from another page can ask for a choice: /resume-templates/#for-first
const asked = () => { const one = choices.find((c) => c.value === askedFor(location.hash)); if (one) { one.checked = true; show(); } };
addEventListener('hashchange', asked);
show(); asked();
