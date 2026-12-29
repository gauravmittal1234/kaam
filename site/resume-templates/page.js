(() => {
// A long list shows its first few, and the rest at one press. Without scripts all of it stands on the page.
/** How many of a list to show. One or two left over are not worth a button. */
const cut = (count, first, isAll) => (isAll || count <= first + 2 ? count : first);

/** Puts one button after the list. Call what comes back with the items that suit, in order. */
function firstOnes(list, first, say) {
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'btn line more-b';
  list.after(button);
  let isAll = false, items = [];
  const draw = () => {
    const n = cut(items.length, first, isAll);
    items.forEach((item, i) => item.classList.toggle('later', i >= n));
    button.hidden = n === items.length;
    button.textContent = say(items.length);
  };
  button.addEventListener('click', () => {
    const next = items[cut(items.length, first, false)];
    isAll = true; draw();
    next.tabIndex = -1; next.focus({ preventScroll: true });
  });
  return (some) => { items = some; draw(); };
}
// The choice above the resume templates: which ones suit it, best first, and how that is said.
/** The ids to show for a choice, in order. No choice, or one that is not known, shows all in their own order. */
const suited = (all, choices, choice) => choices.find((c) => c.id === choice)?.best.filter((id) => all.includes(id)) ?? all;
const sayShown = (shown, all) => (shown === all ? `${all} types` : `${shown} of ${all} types, best first.`);
// The choices this page had before the thirty types. A link kept from then opens the nearest story.
const BEFORE = { switch: 'change', sales: 'numbers', product: 'numbers', business: 'steady', tech: 'making', design: 'making', lead: 'leading' };
/** The choice that a link asks for: "#for-sales" gives "numbers". */
const askedFor = (hash) => { const id = hash.replace(/^#for-/, ''); return hash === id ? null : BEFORE[id] ?? id; };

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
})();
