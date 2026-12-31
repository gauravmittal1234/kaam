import { getConfig } from '@/lib/config';
import { moneyInWords } from '@/lib/rupees';
import { openedByWeek, type Count, type JobFacts } from './facts';
import { count, html, longDay, many, monthName, isoDay, share, shortDay, type Html } from './html';
import { pathOf, ROOT, type Pages } from './pages';
import type { PageCompany, PageJob, Snapshot } from './snapshot';

/** The pieces several pages are put together from. */

/** Where "write a case study" leads: the app, which keeps the job through sign-in. */
export const caseStudyUrl = (id: number): string => `${getConfig().appUrl}/matches/${id}`;

const OUT = html`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">
  <path d="M7 17 17 7M9 7h8v8" />
</svg>`;

export function mark(company: Pick<PageCompany, 'name' | 'logo'>, size = 40): Html {
  return company.logo
    ? html`<img
        class="oj-mark"
        src="${company.logo}"
        alt=""
        width="${size}"
        height="${size}"
        loading="lazy"
      />`
    : html`<span class="oj-mark" aria-hidden="true">${company.name.slice(0, 1)}</span>`;
}

const yearsText = (years: number) =>
  years === 0 ? 'No experience needed' : years === 1 ? '1 year or more' : `${years} years or more`;

export function jobRow(job: PageJob, now: number, isCompanySaid = false): Html {
  const about = [
    isCompanySaid ? job.companyName : null,
    [...job.cities, ...(job.isRemote ? ['Remote in India'] : [])].join(', ') || 'India',
    job.yearsMin === null ? null : yearsText(job.yearsMin),
    job.isPayStated && job.pay ? moneyInWords(job.pay) : null,
  ].filter((words) => words !== null);
  const own = job.isPostedHere ? pathOf.job(job.id, job.title) : null;
  const to = own ?? job.applyUrl;
  return html`<li class="oj-job" id="job-${job.id}">
    <div class="oj-what">
      <h4>
        ${to ? html`<a href="${to}" ${!own && html` rel="noopener nofollow"`}>${job.title}</a>` : job.title}
      </h4>
      <p>${about.join(' · ')}</p>
      <p class="oj-day">
        Opened
        ${shortDay(job.openedAt, now)}${job.skills.length > 0 && html`. Asks for ${job.skills.slice(0, 4).join(', ')}`}
      </p>
    </div>
    <p class="oj-do">
      ${
        own
          ? html`<a href="${own}">See the job</a>`
          : job.applyUrl &&
            html`<a
              href="${job.applyUrl}"
              rel="noopener nofollow"
              aria-label="Apply at the company: ${job.title}, ${job.companyName}"
              >Apply at the company${OUT}</a
            >`
      }<a
        class="oj-study"
        href="${caseStudyUrl(job.id)}"
        rel="nofollow"
        aria-label="Write a case study for this job: ${job.title}, ${job.companyName}"
        >Write a case study<span> for this job</span></a
      >
    </p>
  </li>`;
}

/** Shown of each group before the rest is asked for: enough to see what a company looks for. */
const SHOWN = 3;
/** Groups that stand open. The others are a line each, one press from their jobs. */
const OPEN_GROUPS = 3;
/** Of those lines, how many before the rest of them is one press away too. */
const LINES = 6;

/** Jobs under one heading, the newest first, the rest one press away and always on the page. */
export function jobRows(jobs: PageJob[], now: number, isCompanySaid = false): Html {
  const rest = jobs.slice(SHOWN);
  return html`<ul class="oj-jobs">
      ${jobs.slice(0, SHOWN).map((job) => jobRow(job, now, isCompanySaid))}
    </ul>
    ${
      rest.length > 0 &&
      html`<details class="oj-rest">
        <summary>${many(rest.length, 'more job')}</summary>
        <ul class="oj-jobs">
          ${rest.map((job) => jobRow(job, now, isCompanySaid))}
        </ul>
      </details>`
    }`;
}

export interface JobGroup {
  /** What stands before the name, such as a logo. */
  mark?: Html;
  name: string;
  /** The page about it, when there is one. */
  to?: string | null;
  jobs: PageJob[];
  isCompanySaid?: boolean;
}

/** The first groups with their newest jobs, the others closed: a phone shows all of them at once. */
export function jobGroups(groups: JobGroup[], now: number): Html {
  const most = groups.length <= OPEN_GROUPS + 1 ? groups.length : OPEN_GROUPS;
  const title = ({ mark: sign, name, to }: JobGroup, isLinked: boolean) =>
    html`${sign}<span>${to && isLinked ? html`<a href="${to}">${name}</a>` : name}</span>`;
  const fold = (group: JobGroup) =>
    html`<details class="oj-fold">
      <summary>
        <h3>${title(group, false)}<small>${many(group.jobs.length, 'job')}</small></h3>
      </summary>
      <ul class="oj-jobs">
        ${group.jobs.map((job) => jobRow(job, now, group.isCompanySaid))}
      </ul>
      ${group.to && html`<p class="oj-all"><a href="${group.to}">All about ${group.name}</a></p>`}
    </details>`;
  const lines = groups.slice(most);
  const shown = lines.length <= LINES + 1 ? lines.length : LINES;
  return html`${groups.slice(0, most).map(
    (group) =>
      html`<section class="oj-group">
        <h3>${title(group, true)}<small>${many(group.jobs.length, 'job')}</small></h3>
        ${jobRows(group.jobs, now, group.isCompanySaid)}
      </section>`,
  )}${
    lines.length > 0 &&
    html`<div class="oj-folds">
      ${lines.slice(0, shown).map(fold)}${
        shown < lines.length &&
        html`<details class="oj-rest">
          <summary>Show ${count(lines.length - shown)} more</summary>
          ${lines.slice(shown).map(fold)}
        </details>`
      }
    </div>`
  }`;
}

export function byCompany(jobs: PageJob[], snapshot: Snapshot, pages: Pages, now: number): Html {
  const groups = new Map<number, PageJob[]>();
  for (const job of jobs) groups.set(job.companyId, [...(groups.get(job.companyId) ?? []), job]);
  const ordered = [...groups].sort(
    ([, a], [, b]) => b.length - a.length || a[0]!.companyName.localeCompare(b[0]!.companyName),
  );
  const large = ordered.filter(([, own]) => own.length > 2);
  const small = ordered.filter(([, own]) => own.length <= 2);
  const rest: JobGroup[] =
    small.length === 0
      ? []
      : [
          {
            name:
              large.length > 0
                ? `${many(small.length, 'more company', 'more companies')}, one or two jobs each`
                : 'One or two jobs each',
            jobs: small.flatMap(([, own]) => own),
            isCompanySaid: true,
          },
        ];
  return jobGroups(
    [
      ...large.map(([id, own]): JobGroup => {
        const company = snapshot.companies.get(id)!;
        const to = pathOf.company(company);
        return {
          mark: mark(company),
          name: company.name,
          to: pages.all.has(to) ? to : null,
          jobs: own,
        };
      }),
      ...rest,
    ],
    now,
  );
}

/** Bars of one colour, each with its number. The words are the table: nothing is only drawn. */
export function bars(rows: (Count & { to?: string | null })[], unit: string, most?: number): Html {
  const top = most ?? Math.max(1, ...rows.map((row) => row.count));
  return html`<dl class="oj-bars">
    ${rows.map(
      (row) =>
        html`<div>
          <dt>${row.to ? html`<a href="${row.to}">${row.name}</a>` : row.name}</dt>
          <dd>
            <svg class="oj-bar" aria-hidden="true">
              <rect
                width="${Math.round((row.count / top) * 1000) / 10}%"
                height="100%"
                rx="4"
              /></svg
            ><b>${count(row.count)}<span class="oj-hear"> ${unit}</span></b>
          </dd>
        </div>`,
    )}
  </dl>`;
}

const MONTHS_DRAWN = 6;

/**
 * Every open job as a dot in the month it opened, the last seven days in the strong colour. Each
 * dot leads to its job. The numbers beside the rows say the same, so the dots are left out for
 * anybody who listens to the page.
 */
export function openedDots(jobs: PageJob[], now: number): Html {
  const months = new Map<string, PageJob[]>();
  for (const job of jobs) {
    const month = isoDay(job.openedAt).slice(0, 7);
    months.set(month, [...(months.get(month) ?? []), job]);
  }
  const today = isoDay(now).slice(0, 7);
  const drawn = Array.from({ length: MONTHS_DRAWN }, (_, back) => {
    const at = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1 - back;
    return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, '0')}`;
  });
  const before = [...months].filter(([month]) => month < drawn.at(-1)!).flatMap(([, own]) => own);
  const row = (name: string, own: PageJob[]) =>
    html`<li>
      <span class="oj-mon">${name}</span
      ><span class="oj-dots" aria-hidden="true"
        >${own.map(
          (job) =>
            html`<a
              href="#job-${job.id}"
              tabindex="-1"
              title="${job.title}, ${job.companyName}, ${shortDay(job.openedAt, now)}"
              ${now - job.openedAt < 7 * 86_400_000 && html` class="new"`}
            ></a>`,
        )}</span
      ><b>${own.length}<span class="oj-hear"> opened</span></b>
    </li>`;
  return html`<ul class="oj-when">
    ${drawn.map((month) =>
      row(monthName(month).split(' ')[0]!, months.get(month) ?? []),
    )}${before.length > 0 && row('Earlier', before)}
  </ul>`;
}

const WEEKS_DRAWN = 10;

/** The same for hundreds of jobs: a column for each seven days, the last seven in marigold. */
export function openedColumns(jobs: PageJob[], now: number): Html {
  const { weeks, before } = openedByWeek(jobs, now, WEEKS_DRAWN);
  const top = Math.max(1, ...weeks.map((week) => week.jobs.length));
  return html`<ol class="oj-weeks">
      ${weeks.map((week, index) => {
        const height = Math.max(week.jobs.length > 0 ? 2 : 0, (week.jobs.length / top) * 100);
        const words = `Seven days from ${shortDay(week.from, now)}: ${many(week.jobs.length, 'job')}`;
        return html`<li title="${words}" ${index === weeks.length - 1 && html` class="new"`}>
          <span class="oj-hear">${words}</span><b aria-hidden="true">${week.jobs.length}</b
          ><svg aria-hidden="true">
            <rect width="100%" y="${100 - height}%" height="${height}%" rx="4" /></svg
          ><small aria-hidden="true">${index % 3 === 0 ? shortDay(week.from, now) : ''}</small>
        </li>`;
      })}
    </ol>
    ${before.length > 0 && html`<p class="oj-before"><b>${count(before.length)}</b> opened earlier, before ${shortDay(weeks[0]!.from, now)}</p>`}`;
}

/** The drawing in the head of a page: how many are new, in large, and when all of them opened. */
export function openedCard(jobs: PageJob[], now: number, thisWeek: number, isDots: boolean): Html {
  return html`<figure class="oj-chart">
    <figcaption>
      <p class="oj-new"><b>${count(thisWeek)}</b> <span>opened in the last seven days</span></p>
    </figcaption>
    <div class="oj-draw">
      <h2>
        When they opened <small>${isDots ? 'One dot is one open job' : 'Open jobs, by week'}</small>
      </h2>
      ${isDots ? openedDots(jobs, now) : openedColumns(jobs, now)}
    </div>
  </figure>`;
}

/** "How long they stay open", as far as we have seen. */
export function openForText(facts: JobFacts): Html {
  return html`Half of them have been open for ${many(facts.openFor ?? 0, 'day')} or
  longer.${
    facts.closesAfter
      ? ` Of the ${count(facts.closesAfter.of)} that closed in the last 12 weeks, half closed within ${many(facts.closesAfter.days, 'day')}.`
      : ''
  }`;
}

export function payText(facts: JobFacts): string {
  if (facts.payStated === 0) return `None of the ${count(facts.jobs)} postings says what it pays.`;
  return `${count(facts.payStated)} of the ${count(facts.jobs)} postings ${facts.payStated === 1 ? 'says' : 'say'} what the job pays (${share(facts.payStated, facts.jobs)}).`;
}

export function remoteText(facts: JobFacts): string {
  if (facts.remote === 0) return 'None is open to people working remotely from anywhere in India.';
  return `${count(facts.remote)} of ${count(facts.jobs)} can be done remotely from India (${share(facts.remote, facts.jobs)}).`;
}

/** What every list says about where its jobs come from. */
export function readOn(snapshot: Snapshot): string {
  const { readFrom: from, readTo: to } = snapshot;
  if (from === null || to === null) return '';
  return isoDay(from) === isoDay(to)
    ? longDay(to)
    : `between ${shortDay(from, to)} and ${longDay(to)}`;
}

export function searchForm(
  chosen: { q?: string; kind?: string; city?: string; years?: string; company?: string },
  options: { kinds: [string, string][]; cities: [string, string][]; years: [string, string][] },
  label: string,
): Html {
  const pick = (name: string, title: string, all: string, rows: [string, string][], now?: string) =>
    html`<div class="field">
      <label for="oj-${name}">${title}</label
      ><select id="oj-${name}" name="${name}">
        <option value="">${all}</option>
        ${rows.map(([value, words]) => html`<option value="${value}" ${value === now && html` selected`}>${words}</option>`)}
      </select>
    </div>`;
  return html`<form class="oj-find" action="${ROOT}/search" method="get" role="search">
    <div class="field oj-q">
      <label for="oj-q">${label}</label
      ><input
        id="oj-q"
        name="q"
        type="search"
        maxlength="80"
        value="${chosen.q ?? ''}"
        placeholder="Title, skill or company"
        autocomplete="off"
      />
    </div>
    ${pick('kind', 'Kind of work', 'Any kind', options.kinds, chosen.kind)}
    ${pick('city', 'Where', 'Anywhere in India', options.cities, chosen.city)}
    ${pick('years', 'Your experience', 'Any', options.years, chosen.years)}
    ${chosen.company && html`<input type="hidden" name="company" value="${chosen.company}" />`}
    <button class="btn" type="submit">Find jobs</button>
  </form>`;
}
