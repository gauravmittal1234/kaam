import { plainWords } from '@/modules/job-search/catalogue';
import { INDIA_NAMES } from '@/modules/roles/location';
import { yearsBand, YEARS } from './facts';
import { count, html, many } from './html';
import { kindOfSlug } from './kinds';
import { choices, method, REMOTE } from './list-page';
import { CITIES, pagePath, ROOT, type Pages } from './pages';
import { jobRow, searchForm } from './parts';
import { crumbs, type PageOf } from './shell';
import type { PageJob, Snapshot } from './snapshot';

/** What somebody typed and chose. Search engines are kept out: every answer is a page of its own. */

export interface Asked {
  q: string;
  kind: string;
  city: string;
  years: string;
  company: string;
  page: number;
}

const AT_ONCE = 30;

export function readAsked(query: URLSearchParams): Asked {
  const text = (name: string) => (query.get(name) ?? '').trim().slice(0, 80);
  const page = Number(query.get('page'));
  return {
    q: text('q'),
    kind: text('kind'),
    city: text('city'),
    years: text('years'),
    company: text('company'),
    page: Number.isInteger(page) && page > 1 && page < 1000 ? page : 1,
  };
}

/** The longer ones first: "navi mumbai" before "mumbai". */
const NAMES = INDIA_NAMES.toSorted(([a], [b]) => b.length - a.length);

/** What was typed, with the cities in it by the name we keep: "gurugram" is Delhi NCR. */
function readWords(typed: string): {
  words: string[];
  places: { words: string[]; city: string }[];
} {
  let left = `${plainWords(typed)} `;
  const places: { words: string[]; city: string }[] = [];
  for (const [name, city] of NAMES) {
    if (!left.includes(` ${name} `)) continue;
    left = left.replace(` ${name} `, ' ');
    places.push({ words: name.split(' '), city });
  }
  return { words: left.split(' ').filter(Boolean), places };
}

export function searchJobs(open: PageJob[], asked: Asked, snapshot: Snapshot): PageJob[] {
  // Every word starts a word of the title, the team, the company, the place or a skill.
  const { words, places } = readWords(asked.q);
  const city = CITIES.find((each) => each.slug === asked.city)?.name;
  const band = YEARS.find((each) => each.slug === asked.years);
  const company = snapshot.bySlug.get(asked.company)?.id;
  return open.filter((job) => {
    if (asked.kind && job.kind !== asked.kind) return false;
    if (asked.city === REMOTE) {
      if (!job.isRemote) return false;
    } else if (asked.city && (!city || !job.cities.includes(city))) return false;
    if (asked.company && job.companyId !== company) return false;
    if (band && yearsBand(job.yearsMin) !== band) return false;
    const has = `${job.words}${plainWords(job.skills.join(' '))}`;
    const hasAll = (all: string[]) => all.every((word) => has.includes(` ${word}`));
    return (
      hasAll(words) &&
      places.every((place) => job.cities.includes(place.city) || hasAll(place.words))
    );
  });
}

export function searchPage(asked: Asked, snapshot: Snapshot, pages: Pages, now: Date): PageOf {
  const at = now.getTime();
  const found = searchJobs(snapshot.open, asked, snapshot);
  const last = Math.max(1, Math.ceil(found.length / AT_ONCE));
  const page = Math.min(asked.page, last);
  const shown = found.slice((page - 1) * AT_ONCE, page * AT_ONCE);
  const kind = kindOfSlug(asked.kind);
  const city = CITIES.find((each) => each.slug === asked.city);
  const company = snapshot.bySlug.get(asked.company);
  const to = (number: number) => {
    const query = new URLSearchParams(
      Object.entries({ ...asked, page: number > 1 ? String(number) : '' }).filter(
        (pair): pair is [string, string] => typeof pair[1] === 'string' && pair[1] !== '',
      ),
    );
    return `${ROOT}/search?${query}`;
  };
  const about = [
    asked.q && `“${asked.q}”`,
    kind?.name,
    city && `in ${city.name}`,
    asked.city === REMOTE && 'remote in India',
    company && `at ${company.name}`,
    YEARS.find((band) => band.slug === asked.years)?.name.toLowerCase(),
  ]
    .filter(Boolean)
    .join(', ');
  // The page with the same jobs and more about them, when there is one.
  const same = kind
    ? asked.city !== REMOTE && pages.all.get(`${ROOT}/${kind.slug}${city ? `/${city.slug}` : ''}`)
    : city && pages.all.get(`${ROOT}/in/${city.slug}`);
  const body = html`<div class="oj oj-search">
    <header class="oj-top">
      <div class="wrap">
        ${crumbs([
          [ROOT, 'Open jobs'],
          [`${ROOT}/search`, 'Search'],
        ])}
        <div class="oj-title">
          <h1>
            ${found.length === 0 ? 'No open jobs like that today' : many(found.length, 'open job')}
          </h1>
        </div>
        ${about && html`<p class="lede">${about}</p>`}
        ${searchForm(asked, choices(snapshot), 'What are you looking for?')}
      </div>
    </header>
    <div class="wrap oj-found">
      ${
        found.length === 0
          ? html`<p>
              Try fewer words, or leave the city or the experience open.
              <a href="${ROOT}">See all ${count(snapshot.open.length)} open jobs</a>
            </p>`
          : html`${same && !asked.q && html`<p><a href="${pagePath(same)}">Who is hiring for these, and what they ask for</a></p>`}
              <ul class="oj-jobs">
                ${shown.map((job) => jobRow(job, at, true))}
              </ul>
              ${last > 1 && html`<nav class="oj-pages" aria-label="Pages of results">${page > 1 && html`<a class="btn line" href="${to(page - 1)}" rel="nofollow">Newer</a>`}<span>Page ${page} of ${last}</span>${page < last && html`<a class="btn line" href="${to(page + 1)}" rel="nofollow">Older</a>`}</nav>`}`
      }
    </div>
    ${method(snapshot, false)}
  </div>`;
  return {
    title: 'Search open jobs in India | Rolish',
    description: 'Search the open jobs we read from companies’ own job boards.',
    path: `${ROOT}/search`,
    isListed: false,
    body,
  };
}
