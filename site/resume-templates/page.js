(() => {
// The choice above the resume templates: which ones suit it, best first, and how that is said.
/** The ids to show for a choice, in order. No choice, or one that is not known, shows all in their own order. */
const suited = (all, choices, choice) => choices.find((c) => c.id === choice)?.best.filter((id) => all.includes(id)) ?? all;
const sayShown = (shown, all) => (shown === all ? `${all} templates` : `${shown} of ${all} templates, best first`);

// The style sheet hides what does not suit, with or without this script. This adds the order and the count.
const list = document.getElementById('templates'), shown = document.getElementById('shown'), choices = [...document.querySelectorAll('.g-c input')];
const cards = new Map([...list.children].map((li) => [li.dataset.id, li])), all = [...cards.keys()];
const best = JSON.parse(list.dataset.best);

const show = () => {
  const some = suited(all, best, choices.find((c) => c.checked)?.value);
  list.append(...[...some, ...all.filter((id) => !some.includes(id))].map((id) => cards.get(id)));
  shown.textContent = sayShown(some.length, all.length);
};
document.querySelector('.g-c').addEventListener('change', show);
// A link from another page can ask for a choice: /resume-templates/#for-sales
const asked = () => { const one = choices.find((c) => `#${c.id}` === location.hash); if (one) { one.checked = true; show(); } };
addEventListener('hashchange', asked);
show(); asked();
})();
