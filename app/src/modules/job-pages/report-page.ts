import { count, html, isoDay, listed, longDay, many, monthName, share, type Html } from './html';
import { kindOfSlug } from './kinds';
import { pathOf, ROOT, type Pages } from './pages';
import { bars } from './parts';
import type { HiringReport, ReportFacts } from './report';
import { crumbData, crumbs, siteUrl, type PageOf } from './shell';

/** One month's report. Each heading is a finding that can be quoted as it stands. */

export const reportTitle = (month: string): string =>
  `What India’s product companies are hiring for, ${monthName(month)}`;

/** One square a job, the ones that state pay in marigold: 1,171 squares drawn with two patterns. */
function squares(facts: ReportFacts): Html {
  const [across, size] = [60, 16];
  const rows = Math.ceil(facts.jobs / across);
  const full = Math.floor(facts.jobs / across);
  const rest = facts.jobs - full * across;
  const box = (id: string, className: string) =>
    html`<pattern id="${id}" width="${size}" height="${size}" patternUnits="userSpaceOnUse"
      ><rect class="${className}" width="12" height="12" rx="3"
    /></pattern>`;
  return html`<svg
    class="oj-squares"
    viewBox="0 0 ${across * size} ${rows * size}"
    role="img"
    aria-label="${count(facts.payStated)} of ${count(facts.jobs)} squares are filled"
  >
    <defs>${box('oj-no', 'no')}</defs>
    <rect fill="url(#oj-no)" width="${across * size}" height="${full * size}" />
    ${rest > 0 && html`<rect fill="url(#oj-no)" y="${full * size}" width="${rest * size}" height="${size}" />`}
    ${Array.from({ length: Math.min(facts.payStated, across * 3) }, (_, index) => html`<rect class="yes" x="${(index % across) * size}" y="${Math.floor(index / across) * size}" width="12" height="12" rx="3" />`)}
  </svg>`;
}

type Finding = 'kind' | 'city' | 'years' | 'skill' | 'pay';
/** Null where the month had too little to say it. */
export function findings(facts: ReportFacts): Record<Finding, string | null> {
  const [kind, city, skill] = [facts.kinds[0], facts.cities[0], facts.skills.top[0]];
  const middle = facts.years.median === null ? null : Math.round(facts.years.median);
  const of = (part: number) => share(part, facts.jobs);
  return {
    kind: kind
      ? `${of(kind.count)} of the open jobs are for ${kindOfSlug(kind.slug)?.people ?? kind.name}`
      : null,
    city: city ? `${of(city.count)} of the jobs are in ${city.name}` : null,
    years:
      middle === null
        ? null
        : `Half of the postings that say ask for ${middle} years of experience or more`,
    skill: skill
      ? `${skill.name} is the skill named most, in ${count(skill.count)} of ${count(facts.skills.named)} postings`
      : null,
    pay:
      facts.payStated === 0
        ? `None of the ${count(facts.jobs)} postings says what the job pays`
        : `Only ${count(facts.payStated)} of ${count(facts.jobs)} postings ${facts.payStated === 1 ? 'says' : 'say'} what the job pays`,
  };
}

export function reportPage(
  report: HiringReport,
  months: { month: string }[],
  pages: Pages,
): PageOf {
  const { month, facts } = report;
  const path = pathOf.report(month);
  const title = reportTitle(month);
  const counted = longDay(report.countedAt.getTime());
  const says = findings(facts);
  const linked = (path: string) => (pages.all.has(path) ? path : null);
  const others = months.filter((each) => each.month !== month);
  const top = facts.kinds.slice(0, 12);
  const trail: [string, string][] = [
    [ROOT, 'Open jobs'],
    [path, `Hiring report, ${monthName(month)}`],
  ];
  const cite = `Rolish, “${title}”, counted on ${counted}. ${siteUrl()}${path}`;
  const finding = (heading: string | null | undefined, chart: Html, words: Html) =>
    heading &&
    html`<section class="oj-find-s">
      <div>
        <h2>${heading}</h2>
        <p>${words}</p>
      </div>
      ${chart}
    </section>`;
  const body = html`<article class="oj oj-report">
    <header class="oj-top">
      <div class="wrap">
        ${crumbs(trail)}
        <div class="oj-title"><h1>${title}</h1></div>
        <p class="lede">
          ${many(facts.jobs, 'open job')} in India at ${count(facts.companies.length)} companies,
          counted on ${counted} from what their own public job boards say.
          ${count(facts.openedIn30Days)} of them opened in the 30 days before.
        </p>
        <p class="oj-go">
          <a class="btn line" href="${path}.csv" download>All numbers (CSV)</a
          ><a class="oj-more" href="#quote">Quote this report</a>
        </p>
      </div>
    </header>
    <div class="wrap">
      ${finding(
        says.kind,
        bars(
          top.map((row) => ({ ...row, to: linked(`${ROOT}/${row.slug}`) })),
          'jobs',
        ),
        html`Each job is counted once, under the first kind of work its title names.
        ${count(facts.kinds.slice(top.length).reduce((sum, row) => sum + row.count, 0) + facts.otherKinds)}
        jobs are in smaller groups or in none.`,
      )}
      ${finding(
        says.city,
        bars(
          facts.cities.slice(0, 7).map((row) => {
            const page = pages.cities.find((each) => each.city.name === row.name);
            return { ...row, to: page ? pathOf.city(page.city) : null };
          }),
          'jobs',
        ),
        html`A job open in two cities counts in both. ${count(facts.remote)}
        ${facts.remote === 1 ? 'job' : 'jobs'} (${share(facts.remote, facts.jobs)}) can be done
        remotely from anywhere in India.`,
      )}
      ${finding(
        says.years,
        bars(facts.years.bands, 'jobs'),
        html`We read the first number of years in each posting. ${count(facts.years.said)} of the
        ${count(facts.jobs)} postings give one.`,
      )}
      ${finding(
        says.skill,
        bars(facts.skills.top.slice(0, 12), 'postings'),
        html`Counted once for each posting that names the skill. ${count(facts.skills.named)}
        postings name at least one from our list.`,
      )}
      <section class="oj-find-s">
        <div>
          <h2>What each kind of work asks for</h2>
          <p>Skills that at least one posting in five names, the first three.</p>
        </div>
        <dl class="oj-known">
          ${facts.kinds
            .filter((row) => row.skills.length > 0 && row.count >= 20)
            .slice(0, 10)
            .map(
              (row) =>
                html`<div>
                  <dt>${row.name}</dt>
                  <dd>${listed(row.skills)}</dd>
                </div>`,
            )}
        </dl>
      </section>
      ${finding(
        says.pay,
        html`<figure class="oj-sq">
          ${squares(facts)}
          <figcaption>
            One square is one open job. <span class="oj-key pay">States pay</span>
          </figcaption>
        </figure>`,
        html`That is ${share(facts.payStated, facts.jobs)}. A posting counts when it gives an
        amount, in any currency.`,
      )}
      <section class="oj-find-s">
        <div>
          <h2>The ${count(facts.companies.length)} companies</h2>
          <p>By open jobs in India on the day of the count.</p>
        </div>
        <ul class="oj-names">
          ${facts.companies.map((row) => {
            const page = pages.companies.find((each) => each.company.name === row.name);
            return html`<li>
              ${page ? html`<a href="${pathOf.company(page.company)}">${row.name}</a>` : row.name}
              <span>${count(row.count)}</span>
            </li>`;
          })}
        </ul>
      </section>
      <section class="oj-find-s">
        <div><h2>How we counted, and what it cannot say</h2></div>
        <div class="oj-method">
          <p>
            We read the public job boards of these companies
            ${isoDay(facts.readFrom) === isoDay(facts.readTo) ? 'on' : 'between'}
            ${isoDay(facts.readFrom) === isoDay(facts.readTo) ? longDay(facts.readTo) : `${longDay(facts.readFrom)} and ${longDay(facts.readTo)}`}
            and counted the jobs open in India or open to people working from India. The same job
            posted twice counts once.
          </p>
          <p>
            We chose the companies: software, internet and finance companies with a public job board
            and jobs in India. They are not a sample of all employers, and a company with many jobs
            moves the totals: ${facts.companies[0]!.name} alone has
            ${share(facts.companies[0]!.count, facts.jobs)} of them.
          </p>
          <p>
            Kinds of work come from job titles, and years and skills from the text, by fixed rules.
            No person and no AI read the postings, so some are counted wrongly. A posting can also
            stay up after a job is filled.
          </p>
          <p>
            The numbers on this page were counted once and stay as they are. The links lead to what
            is open today.
          </p>
        </div>
      </section>
      <section class="oj-find-s" id="quote">
        <div>
          <h2>Quote this report</h2>
          <p>Use any number or chart, and please link to this page.</p>
        </div>
        <div class="oj-method">
          <p class="oj-cite" id="cite">${cite}</p>
          <p><button class="btn line js-only" type="button" data-copy="#cite">Copy</button></p>
          <p>
            Questions about the numbers: <a href="mailto:support@rolish.in">support@rolish.in</a>
          </p>
        </div>
      </section>
      ${
        others.length > 0 &&
        html`<section class="oj-find-s">
          <div><h2>Other months</h2></div>
          <ul class="oj-names">
            ${others.map((each) => html`<li><a href="${pathOf.report(each.month)}">${monthName(each.month)}</a></li>`)}
          </ul>
        </section>`
      }
    </div>
  </article>`;
  const url = `${siteUrl()}${path}`;
  return {
    title: `${title} | Rolish`,
    description: `${[says.kind, says.city].filter(Boolean).join('. ')}. Counted from ${count(facts.companies.length)} companies’ own job boards on ${counted}.`,
    path,
    isListed: true,
    picture: `${ROOT}/files/share/report/${month}.png`,
    structured: [
      {
        '@type': 'Dataset',
        name: title,
        description: `Counts of ${many(facts.jobs, 'open job')} in India at ${count(facts.companies.length)} software, internet and finance companies on ${counted}, by kind of work, city, years of experience, skill and company.`,
        url,
        creator: { '@type': 'Organization', name: 'Rolish', url: `${siteUrl()}/` },
        temporalCoverage: isoDay(report.countedAt.getTime()),
        spatialCoverage: 'India',
        isAccessibleForFree: true,
        measurementTechnique: 'Count of postings on the companies’ public job boards',
        variableMeasured: 'Number of open jobs',
        distribution: [
          { '@type': 'DataDownload', encodingFormat: 'text/csv', contentUrl: `${url}.csv` },
        ],
      },
      crumbData(trail),
    ],
    body,
  };
}
