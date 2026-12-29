import { firstOnes } from '../logic/more.mjs';
import { choose, isOld, isStale, sayCount } from '../logic/raised.mjs';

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
