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
// The list of companies that raised money and have open jobs: how old it is, and what the filters show.
// Days are written 2026-12-29 and counted in the reader's own calendar.
const OLD_AFTER = 90;
const STALE_AFTER = 14;
const daysSince = (day, today) => Math.round((Date.parse(today) - Date.parse(day)) / 864e5);
const isOld = (raisedOn, today) => daysSince(raisedOn, today) > OLD_AFTER;
const isStale = (checkedOn, today) => daysSince(checkedOn, today) > STALE_AFTER;

/** Which rows to show, in which order. A row is { name, cities, work, date, jobs }. */
const choose = (rows, { city = '', work = '', sort = 'date' }) => rows
  .filter((r) => (!city || r.cities.includes(city)) && (!work || r.work.includes(work)))
  .sort((a, b) => (sort === 'jobs' ? b.jobs - a.jobs : 0) || b.date.localeCompare(a.date) || b.name.localeCompare(a.name));

const sayCount = (shown, all) => (shown === all ? `${all} companies` : `${shown} of ${all} companies`);

const byId = (id) => document.getElementById(id);
const list = byId('raised'), form = byId('pick'), city = byId('city'), work = byId('work'), sort = byId('sort');
const now = new Date();
const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
const rows = [...list.children].map((li) => ({
  li, name: li.querySelector('.r-n').textContent, date: li.dataset.date, jobs: +li.dataset.jobs,
  cities: li.dataset.cities.split('|'), work: li.dataset.work.split('|'),
}));

// The page may be read long after it was made, so its age is worked out again here.
byId('stale').hidden = !isStale(form.dataset.checked, today);
for (const r of rows) r.li.querySelector('.r-old').hidden = !isOld(r.date, today);

const more = firstOnes(list, 10, (n) => `Show all ${n} companies`);
const show = () => {
  const some = choose(rows, { city: city.value, work: work.value, sort: sort.value });
  for (const r of rows) r.li.hidden = !some.includes(r);
  list.append(...some.map((r) => r.li));
  byId('count').textContent = sayCount(some.length, rows.length);
  byId('clear').hidden = !city.value && !work.value;
  byId('none').hidden = some.length > 0;
  more(some.map((r) => r.li));
};
form.addEventListener('change', show);
form.addEventListener('submit', (e) => e.preventDefault());
byId('clear').addEventListener('click', () => { city.value = ''; work.value = ''; show(); city.focus(); });
// A browser may put back what was chosen before.
show();
})();
