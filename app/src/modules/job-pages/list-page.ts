import { getCompanyPage, type WhatItDoes } from '@/modules/company-pages';
import type { CompanyRecord } from '@/modules/companies';
import { getConfig } from '@/lib/config';
import { countBy, factsOf, YEARS, type JobFacts } from './facts';
import { count, html, isoDay, listed, longDay, many, type Html } from './html';
import { ALL_KINDS, kindOfSlug } from './kinds';
import { cityNamed, closedOn, pagePath, pathOf, ROOT, type ListPage, type Pages } from './pages';
import {
  bars,
  byCompany,
  jobGroups,
  mark,
  openedCard,
  openForText,
  payText,
  readOn,
  remoteText,
  searchForm,
} from './parts';
import { crumbData, crumbs, siteUrl, type PageOf } from './shell';
import type { PageCompany, PageJob, Snapshot } from './snapshot';
import { hasSomebodyHere } from './people';

/** The page of a kind of work, a city, the two together, or a company. */

export function headingOf(page: ListPage): string {
  if (page.type === 'company') return `Jobs at ${page.company.name} in India`;
  if (page.type === 'city') return `Jobs in ${page.city.name}`;
  return page.type === 'pair'
    ? `${page.kind.name} jobs in ${page.city.name}`
    : `${page.kind.name} jobs in India`;
}

function trailOf(page: ListPage): [string, string][] {
  const root: [string, string] = [ROOT, 'Open jobs'];
  if (page.type === 'company') return [root, [pagePath(page), page.company.name]];
  if (page.type === 'city') return [root, [pagePath(page), page.city.name]];
  const kind: [string, string] = [pathOf.kind(page.kind), page.kind.name];
  return page.type === 'pair' ? [root, kind, [pagePath(page), page.city.name]] : [root, kind];
}

/** In the place of a city: a job that can be done from anywhere in India. */
export const REMOTE = 'remote';

/** Every city with an open job, also one with too few for a page of its own. */
export const choices = ({ open }: Snapshot) => ({
  kinds: ALL_KINDS.map((kind): [string, string] => [kind.slug, kind.name]),
  cities: [
    ...(open.some((job) => job.isRemote) ? [[REMOTE, 'Remote in India'] as [string, string]] : []),
    ...countBy(open.flatMap((job) => job.cities)).flatMap(({ name }): [string, string][] => {
      const city = cityNamed(name);
      return city ? [[city.slug, city.name]] : [];
    }),
  ],
  years: YEARS.map((band): [string, string] => [band.slug, band.name]),
});

const countOf = (page: ListPage, facts: JobFacts): string =>
  `${many(facts.jobs, 'open job')}${page.type === 'company' ? '' : ` at ${many(facts.companies.length, 'company', 'companies')}`}.`;

/** One sentence with the numbers somebody would quote: also what a search result shows. */
function sentenceOf(page: ListPage, facts: JobFacts): string {
  const week =
    facts.thisWeek > 0
      ? `${count(facts.thisWeek)} opened in the last seven days.`
      : 'None opened in the last seven days.';
  return `${countOf(page, facts)} ${week}`;
}

const MANY_DOTS = 130;

/** A line that speaks to the applicant is about the job's comforts, and one about
 * its culture says nothing of what the company does. */
const isAboutCompany = (does: WhatItDoes | null | undefined): does is WhatItDoes =>
  !!does &&
  !/\byou(r|’re|'re)?\b|\b(culture|inclusi|belong|diversity|equal (employment|opportunit))/i.test(
    does.text,
  );

async function saysOf(
  id: number,
  now: Date,
): Promise<{ does: WhatItDoes; record: CompanyRecord } | null> {
  const page = await getCompanyPage(id, { now });
  return page && isAboutCompany(page.does) ? { does: page.does, record: page.company } : null;
}

/** Whose words they are, and where they can be read. */
function sourceOf(does: WhatItDoes, jobs: PageJob[]): Html {
  const id = Number(/^\/matches\/(\d+)$/.exec(does.url ?? '')?.[1]);
  // Never the app's own page for the job: the company's posting is where the words stand.
  const to = id ? jobs.find((job) => job.id === id)?.applyUrl : does.isOutside ? does.url : null;
  return html`${to ? html`<a href="${to}" rel="noopener nofollow">${does.from}</a>` : does.from}${does.at && `, read ${longDay(does.at.getTime())}`}`;
}

/** What the postings ask for, which no list of jobs says. */
function asks(page: ListPage, facts: JobFacts, pages: Pages): Html {
  const { years, skills } = facts;
  const withKind = (name: string) => {
    const kind = ALL_KINDS.find((each) => each.slug === name)!;
    const pair = page.type === 'city' ? pathOf.pair(kind, page.city) : pathOf.kind(kind);
    return { name: kind.name, to: pages.all.has(pair) ? pair : null };
  };
  const inCity = (name: string) => {
    const city = cityNamed(name);
    if (!city) return null;
    const to = page.type === 'kind' ? pathOf.pair(page.kind, city) : pathOf.city(city);
    return pages.all.has(to) ? to : null;
  };
  const top = skills.top.filter((skill) => skill.count > 1).slice(0, 8);
  return html`<div class="oj-asks">
    ${
      page.type === 'city' &&
      facts.kinds.length > 1 &&
      html`<section>
        <h3>The work</h3>
        ${bars(
          facts.kinds.slice(0, 8).map((row) => ({ count: row.count, ...withKind(row.name) })),
          'jobs',
        )}
      </section>`
    }
    ${
      years.said > 0 &&
      html`<section>
        <h3>Years of experience</h3>
        ${bars(years.bands, 'jobs')}
        <p>
          Read in ${count(years.said)} of the ${count(facts.jobs)}
          postings${years.median !== null && years.said >= 8 && `. The middle one asks for ${many(Math.round(years.median), 'year')}`}.
        </p>
      </section>`
    }
    ${
      top.length > 2 &&
      html`<section>
        <h3>Skills named most</h3>
        ${bars(top, 'postings')}
        <p>Out of the ${count(skills.named)} postings that name any.</p>
      </section>`
    }
    ${
      (page.type === 'company' || page.type === 'kind') &&
      facts.cities.length > 1 &&
      html`<section>
        <h3>Where</h3>
        ${bars(
          facts.cities.slice(0, 6).map((row) => ({ ...row, to: inCity(row.name) })),
          'jobs',
        )}
        <p>A job open in two cities counts in both.</p>
      </section>`
    }
    <section>
      <h3>Pay</h3>
      <p>${payText(facts)}</p>
    </section>
    <section>
      <h3>Remote</h3>
      <p>${remoteText(facts)}</p>
    </section>
    <section>
      <h3>How long they stay open</h3>
      <p>${openForText(facts)}</p>
    </section>
  </div>`;
}

const FACT_NAMES = [
  ['industry', 'Field'],
  ['fundingStage', 'Stage'],
  ['sizeBand', 'People'],
  ['hqLocation', 'Head office'],
] as const;

async function aboutCompany(
  company: PageCompany,
  jobs: PageJob[],
  now: Date,
): Promise<{ words: Html; website: string | null }> {
  const [page, isHere] = await Promise.all([
    getCompanyPage(company.id, { now }),
    hasSomebodyHere(company.id),
  ]);
  const facts = FACT_NAMES.flatMap(([key, name]) => {
    const fact = page?.company.facts[key];
    // A fact whose source nobody can open is not shown.
    return fact?.value && fact.source?.url
      ? [{ name, value: fact.value, source: fact.source }]
      : [];
  });
  const website = page?.company.websiteDomain ?? null;
  const isBoard = jobs.some((job) => !job.isPostedHere);
  return {
    website,
    words: html`<div class="oj-about">
      ${
        page &&
        isAboutCompany(page.does) &&
        html`<figure class="oj-said">
          <blockquote>${page.does.text}</blockquote>
          <figcaption>${sourceOf(page.does, jobs)}</figcaption>
        </figure>`
      }
      ${
        facts.length > 0 &&
        html`<dl class="oj-known">
          ${facts.map(
            ({ name, value, source }) =>
              html`<div>
                <dt>${name}</dt>
                <dd>
                  ${value}${source && html`<small>${source.url ? html`<a href="${source.url}" rel="noopener nofollow">${source.text ?? 'Source'}</a>` : source.text}${source.checkedOn && `, ${source.checkedOn}`}</small>`}
                </dd>
              </div>`,
          )}
          ${
            website &&
            html`<div>
              <dt>Website</dt>
              <dd><a href="https://${website}" rel="noopener nofollow">${website}</a></dd>
            </div>`
          }
        </dl>`
      }
      <p class="oj-plain">
        ${isBoard && `These jobs come from ${company.name}’s own public job board. ${company.name} did not ask us to show them and does not work with Rolish for that. `}${
          isHere
            ? `Somebody with a checked work email at ${company.name} uses Rolish to hire.`
            : `Nobody from ${company.name} is on Rolish yet.`
        }${facts.length === 0 && website && html` Their website is <a href="https://${website}" rel="noopener nofollow">${website}</a>.`}
      </p>
    </div>`,
  };
}

/** Under a heading that says the rest: "Cities", "Bengaluru". */
const nameOf = (page: ListPage): string =>
  page.type === 'company'
    ? page.company.name
    : page.type === 'city'
      ? page.city.name
      : page.kind.name;

/** Pages near this one, by the words people use for them. */
function near(page: ListPage, pages: Pages): Html {
  const link = (to: ListPage) =>
    html`<li>
      <a href="${pagePath(to)}"
        >${to.type === 'pair' && page.type === 'kind' ? to.city.name : nameOf(to)}</a
      >
      <span>${count(to.jobs.length)}</span>
    </li>`;
  const block = (title: string, all: ListPage[]) =>
    all.length > 0 &&
    html`<div>
      <h2>${title}</h2>
      <ul>
        ${all.slice(0, 10).map(link)}
      </ul>
    </div>`;
  const others = (all: ListPage[]) => all.filter((each) => pagePath(each) !== pagePath(page));
  const ids = new Set(page.jobs.map((job) => job.companyId));
  return html`<nav class="oj-near" aria-label="More open jobs">
    <div class="wrap">
      ${
        page.type === 'kind' &&
        block(
          'By city',
          pages.pairs.filter((each) => each.kind.slug === page.kind.slug),
        )
      }
      ${
        page.type === 'city' &&
        block(
          `By work in ${page.city.name}`,
          pages.pairs.filter((each) => each.city.slug === page.city.slug),
        )
      }
      ${page.type === 'pair' && block(`Other work in ${page.city.name}`, others(pages.pairs.filter((each) => each.city.slug === page.city.slug)))}
      ${
        page.type !== 'company' &&
        block(
          'Companies',
          pages.companies.filter((each) => ids.has(each.company.id)),
        )
      }
      ${page.type === 'company' && block('Other companies', others(pages.companies))}
      ${block('Kinds of work', others(pages.kinds))} ${block('Cities', others(pages.cities))}
    </div>
  </nav>`;
}

export function method(snapshot: Snapshot, isPosted: boolean): Html {
  return html`<section class="oj-how">
    <div class="wrap">
      <h2>Where this comes from</h2>
      <p>
        We read the public job boards of
        ${count(new Set(snapshot.open.filter((job) => !job.isPostedHere).map((job) => job.companyId)).size)}
        companies that hire in India, last ${readOn(snapshot)}. We chose the companies, so this is
        not every job in the country. A job is listed until its company takes it down. The
        experience and the skills are read from each posting by fixed rules, which can miss what a
        posting says in an unusual
        way.${isPosted && ' A few jobs were posted on Rolish by the company itself.'} See a mistake?
        Write to <a href="mailto:support@rolish.in">support@rolish.in</a>.
      </p>
    </div>
  </section>`;
}

export async function listPage(
  page: ListPage,
  snapshot: Snapshot,
  pages: Pages,
  now: Date,
): Promise<PageOf> {
  const at = now.getTime();
  const { jobs } = page;
  const facts = factsOf(jobs, closedOn(page, snapshot.closed), at);
  const heading = headingOf(page);
  const trail = trailOf(page);
  const company = page.type === 'company' ? page.company : null;
  const about = company ? await aboutCompany(company, jobs, now) : null;
  const says = company
    ? []
    : (
        await Promise.all(
          facts.companies
            .slice(0, 6)
            .map(async (each) => ({ ...each, says: await saysOf(each.id, now) })),
        )
      )
        .flatMap(({ says: found, ...each }) => (found ? [{ ...each, does: found.does }] : []))
        .slice(0, 3);
  const sentence = sentenceOf(page, facts);
  const known = page.type !== 'company' && page.city?.alsoKnownAs;
  const search = searchForm(
    {
      ...(page.type === 'company'
        ? { company: page.company.slug }
        : { kind: page.kind?.slug ?? '', city: page.city?.slug ?? '' }),
    },
    choices(snapshot),
    company ? `Search jobs at ${company.name}` : 'Search these jobs',
  );
  const top = facts.companies.slice(0, 3).map((each) => each.name);
  const skills = facts.skills.top.slice(0, 3).map((skill) => skill.name);

  const body = html`<div class="oj ${company ? 'oj-company' : 'oj-work'}">
    <header class="oj-top">
      <div class="wrap">
        ${crumbs(trail)}
        <div class="oj-title">
          ${company && mark(company, 56)}
          <h1>${heading}</h1>
        </div>
        <p class="lede">${countOf(page, facts)}${known && ` ${known} is the same city.`}</p>
        <p class="oj-read">
          ${snapshot.readTo !== null && `Read from the companies’ own job boards ${isoDay(snapshot.readFrom!) === isoDay(snapshot.readTo) ? 'on ' : ''}${readOn(snapshot)}.`}
        </p>
        <p class="oj-go">
          <a class="btn" href="#jobs">See the jobs</a
          ><a class="btn line" href="#asks">What they ask for</a>
        </p>
        ${openedCard(jobs, at, facts.thisWeek, jobs.length <= MANY_DOTS)}
      </div>
    </header>
    ${about && html`<div class="wrap">${about.words}</div>`}
    <div class="wrap oj-main">
      <section class="oj-list" id="jobs">
        <h2>${company ? 'What they hire for' : 'The jobs, by company'}</h2>
        ${jobs.length > 14 && search}
        ${company ? byKind(jobs, at) : byCompany(jobs, snapshot, pages, at)}
      </section>
      <aside id="asks" aria-label="What the postings ask for">
        <h2>
          What ${company ? 'the postings' : jobs.length === facts.jobs ? 'they' : 'these'} ask for
        </h2>
        ${asks(page, facts, pages)}
        ${
          says.length > 0 &&
          html`<section class="oj-say">
            <h3>What the companies say they do</h3>
            ${says.map(
              (each) =>
                html`<figure class="oj-said">
                  <blockquote>${each.does.text}</blockquote>
                  <figcaption>
                    ${each.name}.
                    ${sourceOf(
                      each.does,
                      snapshot.open.filter((job) => job.companyId === each.id),
                    )}
                  </figcaption>
                </figure>`,
            )}
          </section>`
        }
      </aside>
    </div>
    ${studyNote()} ${near(page, pages)}
    ${method(
      snapshot,
      jobs.some((job) => job.isPostedHere),
    )}
  </div>`;

  const path = pagePath(page);
  const site = siteUrl();
  return {
    title: `${heading}${known ? ` (${known})` : ''}: ${count(jobs.length)} open | Rolish`,
    description: `${sentence} ${
      company
        ? `${skills.length === 3 ? `Asks most for ${listed(skills)}. ` : ''}From its own job board, with a link to each posting.`
        : `Most at ${listed(top)}.${skills.length === 3 ? ` Asked for most: ${listed(skills)}.` : ''}`
    }`,
    path,
    isListed: true,
    picture: `${ROOT}/files/share${path.slice(ROOT.length)}.png`,
    structured: [
      {
        '@type': 'CollectionPage',
        name: heading,
        url: `${site}${path}`,
        inLanguage: 'en-IN',
        isPartOf: { '@type': 'WebSite', name: 'Rolish', url: `${site}/` },
      },
      crumbData(trail),
    ],
    body,
  };
}

/** The jobs of one company under the kinds of work they are. */
function byKind(jobs: PageJob[], now: number): Html {
  const groups = new Map<string, PageJob[]>();
  for (const job of jobs) groups.set(job.kind ?? '', [...(groups.get(job.kind ?? '') ?? []), job]);
  const other = groups.get('') ?? [];
  groups.delete('');
  const ordered = [...groups].sort(([, x], [, y]) => y.length - x.length);
  // Kinds of one or two jobs share a line, as small companies do on the other pages.
  const large = ordered.filter(([, own]) => own.length > 2);
  const small = ordered.filter(([, own]) => own.length <= 2);
  const together = small.flatMap(([, own]) => own);
  return jobGroups(
    [
      ...large.map(([slug, own]) => ({ name: kindOfSlug(slug)!.name, jobs: own })),
      ...(together.length > 0
        ? [
            {
              name: `${many(small.length, `${large.length > 0 ? 'more ' : ''}kind`, `${large.length > 0 ? 'more ' : ''}kinds`)} of work, one or two jobs each`,
              jobs: together,
            },
          ]
        : []),
      ...(other.length > 0 ? [{ name: 'Other work', jobs: other }] : []),
    ],
    now,
  );
}

/** What Rolish adds to a list of jobs: said once, where the list ends. */
export function studyNote(): Html {
  return html`<section class="oj-note">
    <div class="wrap">
      <div>
        <h2>Send an idea with your application</h2>
        <p>
          Pick one of these jobs and Rolish helps you write a short case study for it: a problem the
          company has, and what you would do about it. You check it, and it goes with your
          application.${getConfig().invitedEmails !== null && ' Rolish is in private testing, so you need an invite to sign in.'}
        </p>
      </div>
      <p><a class="btn line" href="/">See how it works</a></p>
    </div>
  </section>`;
}
