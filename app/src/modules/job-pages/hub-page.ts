import { factsOf } from './facts';
import { count, html, isoDay, many, monthName, type Html } from './html';
import { choices, method, studyNote } from './list-page';
import { pathOf, ROOT, type Pages } from './pages';
import { jobRow, mark, openedColumns, readOn, searchForm } from './parts';
import { crumbData, crumbs, siteUrl, type PageOf } from './shell';
import type { Snapshot } from './snapshot';

/** The first page: every open job, by kind of work, city and company. */

const CITIES_SHOWN = 5;

/** Kinds of work down, cities across. A number is a link where it has a page of its own. */
function table(snapshot: Snapshot, pages: Pages): Html {
  const cities = pages.cities.slice(0, CITIES_SHOWN);
  const cell = (path: string, jobs: number, words: string, search: string) =>
    jobs === 0
      ? html`<span aria-label="none">0</span>`
      : pages.all.has(path)
        ? html`<a
            class="${jobs >= 100 ? 'h3' : jobs >= 30 ? 'h2' : 'h1'}"
            href="${path}"
            aria-label="${words}: ${many(jobs, 'job')}"
            >${count(jobs)}</a
          >`
        : html`<a
            class="few"
            href="${ROOT}/search?${search}"
            rel="nofollow"
            aria-label="${words}: ${many(jobs, 'job')}"
            >${count(jobs)}</a
          >`;
  return html`<div class="oj-table">
    <table>
      <thead>
        <tr>
          <th scope="col">Kind of work</th>
          <th scope="col">India</th>
          ${cities.map(({ city }) => html`<th scope="col"><a href="${pathOf.city(city)}">${city.name}</a></th>`)}
        </tr>
      </thead>
      <tbody>
        ${pages.kinds.map(({ kind, jobs }) => {
          return html`<tr>
            <th scope="row"><a href="${pathOf.kind(kind)}">${kind.name}</a></th>
            <td>${count(jobs.length)}</td>
            ${cities.map(
              ({ city }) =>
                html`<td>
                  ${cell(
                    pathOf.pair(kind, city),
                    jobs.filter((job) => job.cities.includes(city.name)).length,
                    `${kind.name} jobs in ${city.name}`,
                    `kind=${kind.slug}&city=${city.slug}`,
                  )}
                </td>`,
            )}
          </tr>`;
        })}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">All open jobs</th>
          <td>${count(snapshot.open.length)}</td>
          ${cities.map(({ jobs }) => html`<td>${count(jobs.length)}</td>`)}
        </tr>
      </tfoot>
    </table>
  </div>`;
}

export function hubPage(
  snapshot: Snapshot,
  pages: Pages,
  now: Date,
  report: { month: string } | null,
): PageOf {
  const at = now.getTime();
  const facts = factsOf(snapshot.open, snapshot.closed, at);
  const trail: [string, string][] = [[ROOT, 'Open jobs']];
  const companies = many(facts.companies.length, 'company', 'companies');
  const newest = snapshot.open.slice(0, 40).filter((job, index, all) => {
    // One each, so that one company's busy day does not fill the list.
    return all.findIndex((each) => each.companyId === job.companyId) === index;
  });
  const isSameDay =
    snapshot.readFrom !== null &&
    snapshot.readTo !== null &&
    isoDay(snapshot.readFrom) === isoDay(snapshot.readTo);
  const body = html`<div class="oj oj-hub">
    <header class="oj-top">
      <div class="wrap">
        ${crumbs(trail)}
        <div class="oj-title"><h1>Open jobs in India today</h1></div>
        <p class="lede">
          ${many(facts.jobs, 'job')} at ${companies}, each with a link to the company’s own posting.
        </p>
        <p class="oj-read">
          Read from the companies’ own job boards ${isSameDay ? 'on ' : ''}${readOn(snapshot)}.
        </p>
        <p class="oj-new">
          <b>${count(facts.thisWeek)}</b> <span>opened in the last seven days</span>
        </p>
        ${searchForm({}, choices(snapshot), 'What are you looking for?')}
      </div>
    </header>
    <section class="oj-sec">
      <div class="wrap">
        <h2>By kind of work and city</h2>
        ${table(snapshot, pages)}
        <p class="oj-small oj-wide">
          Press a number to see those jobs. A job open in two cities counts in both. The filled
          numbers have a page with who is hiring and what the postings ask for: that takes at least
          10 jobs at three companies.
        </p>
      </div>
    </section>
    <section class="oj-sec oj-two">
      <div class="wrap">
        <div>
          <h2>Newest</h2>
          <ul class="oj-jobs">
            ${newest.slice(0, 6).map((job) => jobRow(job, at, true))}
          </ul>
        </div>
        <div>
          <figure class="oj-draw">
            <figcaption>
              <h2>When they opened <small>Open jobs, by week</small></h2>
              <span class="oj-key">The last seven days</span>
            </figcaption>
            ${openedColumns(snapshot.open, at)}
          </figure>
          ${report && html`<p class="oj-rep"><a href="${pathOf.report(report.month)}">What India’s product companies are hiring for, ${monthName(report.month)}</a><br />Our monthly count of these jobs, free to quote.</p>`}
        </div>
      </div>
    </section>
    <section class="oj-sec">
      <div class="wrap">
        <h2>By company</h2>
        <ul class="oj-cos">
          ${pages.companies.map(
            ({ company, jobs }) =>
              html`<li>
                <a href="${pathOf.company(company)}"
                  >${mark(company)}<span
                    ><b>${company.name}</b><small>${many(jobs.length, 'job')}</small></span
                  ></a
                >
              </li>`,
          )}
        </ul>
      </div>
    </section>
    ${studyNote()}
    ${method(
      snapshot,
      snapshot.open.some((job) => job.isPostedHere),
    )}
  </div>`;
  return {
    title: 'Open jobs in India today, by work, city and company | Rolish',
    description: `${many(facts.jobs, 'open job')} in India at ${companies}, read from their own job boards. See who is hiring, what they ask for, and apply at the company.`,
    path: ROOT,
    isListed: true,
    picture: `${ROOT}/files/share.png`,
    structured: [
      {
        '@type': 'CollectionPage',
        name: 'Open jobs in India',
        url: `${siteUrl()}${ROOT}`,
        inLanguage: 'en-IN',
      },
      crumbData(trail),
    ],
    body,
  };
}
